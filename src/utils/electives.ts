import type { Course, CourseCategory } from '../types';

/**
 * Returns true if a course is an optional catalog elective that the student has NOT
 * selected yet (and hasn't already completed or enrolled in).
 *
 * These courses belong in the Electives Catalog drawer rather than cluttering
 * the main Flowchart or forcing the auto-balancer to schedule 50+ optional subjects.
 */
export function isUnselectedCatalogElective(course: Course): boolean {
  return (
    course.category !== 'obrigatoria' &&
    !course.isElectiveSlot &&
    !course.inStudentPlan &&
    course.status === 'pendente'
  );
}

/**
 * Returns courses that should appear in the student's active Flowchart & credit summary:
 * - All mandatory courses (obrigatoria)
 * - All generic elective placeholder slots (isElectiveSlot === true)
 * - Any real optional/elective course the student explicitly picked (inStudentPlan)
 *   or already completed / is taking
 */
export function getFlowchartActiveCourses(courses: Course[]): Course[] {
  return courses.filter((c) => !isUnselectedCatalogElective(c));
}

/**
 * Returns all real optional/elective courses offered in the catalog (excluding generic slots).
 */
export function getCatalogElectives(courses: Course[]): Course[] {
  return courses.filter((c) => c.category !== 'obrigatoria' && !c.isElectiveSlot);
}

/**
 * Returns generic elective placeholder slots (e.g. OPT-RG1-8 "Escolha Restrita").
 */
export function getGenericElectiveSlots(courses: Course[]): Course[] {
  return courses.filter((c) => Boolean(c.isElectiveSlot));
}

/**
 * Builds the effective course list for the Auto-Balancer:
 * 1. Includes all mandatory courses + student-selected/completed/enrolled electives.
 * 2. Deduplicates generic elective slots: if the student already picked/took K real
 *    electives of category C, suppresses K pending generic slots of category C so the
 *    student isn't scheduled double electives.
 * 3. If `requiredElectivesCount` is set (useful for imported courses that list real
 *    electives without generic placeholder slots), picks the best remaining catalog
 *    electives up to the quota (acting like interchangeable options, preferring eligible
 *    courses with active offers and lower difficulty).
 */
export function resolveCoursesForBalancing(
  allCourses: Course[],
  requiredElectivesCount?: number,
  coursesWithActiveOffers?: Set<string>
): Course[] {
  const mandatory = allCourses.filter((c) => c.category === 'obrigatoria');
  const genericSlots = getGenericElectiveSlots(allCourses);
  const catalogElectives = getCatalogElectives(allCourses);

  const selectedOrDoneElectives = catalogElectives.filter(
    (c) => c.inStudentPlan || c.status !== 'pendente'
  );
  const unselectedPool = catalogElectives.filter(
    (c) =>
      !c.inStudentPlan &&
      c.status === 'pendente' &&
      !c.name.toLowerCase().includes('(desativada)')
  );

  // Count how many real electives are already chosen/done per category
  const chosenByCat = new Map<CourseCategory, number>();
  for (const c of selectedOrDoneElectives) {
    chosenByCat.set(c.category, (chosenByCat.get(c.category) ?? 0) + 1);
  }

  // Keep generic slots that aren't already satisfied by chosen real electives of the same category
  const remainingGenericSlots: Course[] = [];
  const consumedByCat = new Map<CourseCategory, number>();
  const sortedGeneric = [...genericSlots].sort(
    (a, b) => a.recommendedPeriod - b.recommendedPeriod || a.code.localeCompare(b.code)
  );
  for (const slot of sortedGeneric) {
    if (slot.status !== 'pendente') {
      remainingGenericSlots.push(slot);
      continue;
    }
    const chosenCount = chosenByCat.get(slot.category) ?? 0;
    const consumed = consumedByCat.get(slot.category) ?? 0;
    if (consumed < chosenCount) {
      consumedByCat.set(slot.category, consumed + 1);
      continue; // Superseded by a real chosen elective of the same category!
    }
    remainingGenericSlots.push(slot);
  }

  // If the student wants X total electives (via requiredElectivesCount) and hasn't picked all X yet,
  // auto-pick the best candidates from the unselected catalog pool.
  const autoPickedElectives: Course[] = [];
  const targetTotal = Math.max(0, Math.round(requiredElectivesCount ?? 0));
  const currentElectiveCoverage =
    selectedOrDoneElectives.length + remainingGenericSlots.length;
  const extraNeeded = Math.max(0, targetTotal - currentElectiveCoverage);

  if (extraNeeded > 0 && unselectedPool.length > 0) {
    const activeCodes = new Set([
      ...mandatory.map((c) => c.code),
      ...selectedOrDoneElectives.map((c) => c.code),
    ]);

    const rankedPool = [...unselectedPool].sort((a, b) => {
      // Prefer courses whose prerequisites are within the active course set
      const aPrereqsFeasible = a.prerequisites.every((p) => activeCodes.has(p)) ? 1 : 0;
      const bPrereqsFeasible = b.prerequisites.every((p) => activeCodes.has(p)) ? 1 : 0;
      if (bPrereqsFeasible !== aPrereqsFeasible) return bPrereqsFeasible - aPrereqsFeasible;

      // Prefer courses that have active class offers so schedules can be built cleanly
      const aHasOffer = coursesWithActiveOffers?.has(a.code) ? 1 : 0;
      const bHasOffer = coursesWithActiveOffers?.has(b.code) ? 1 : 0;
      if (bHasOffer !== aHasOffer) return bHasOffer - aHasOffer;

      // Prefer lower difficulty & fewer prerequisites
      if (a.difficulty !== b.difficulty) return a.difficulty - b.difficulty;
      if (a.prerequisites.length !== b.prerequisites.length) {
        return a.prerequisites.length - b.prerequisites.length;
      }
      return a.recommendedPeriod - b.recommendedPeriod || a.code.localeCompare(b.code);
    });

    for (const candidate of rankedPool.slice(0, extraNeeded)) {
      autoPickedElectives.push(candidate);
    }
  }

  return [
    ...mandatory,
    ...selectedOrDoneElectives,
    ...remainingGenericSlots,
    ...autoPickedElectives,
  ];
}
