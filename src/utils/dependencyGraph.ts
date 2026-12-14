import type {
  AppSettings,
  Course,
  CourseCategory,
  PlannedSemester,
  Scenario,
} from '../types';
import { getFlowchartActiveCourses } from './electives';
import { nextTermCode } from './semesterUtils';

export interface AncestorResult {
  directPrereqs: string[];
  directCoreqs: string[];
  allAncestors: Set<string>;
}

export interface DescendantResult {
  directDependents: string[];
  allDependents: Set<string>;
}

export function getAncestors(code: string, courses: Course[]): AncestorResult {
  const byCode = new Map(courses.map((c) => [c.code, c]));
  const target = byCode.get(code);
  const directPrereqs = target ? [...target.prerequisites] : [];
  const directCoreqs = target ? [...target.corequisites] : [];
  const allAncestors = new Set<string>();

  const queue = [...directPrereqs, ...directCoreqs];
  while (queue.length > 0) {
    const cur = queue.shift()!;
    if (cur === code || allAncestors.has(cur)) continue;
    allAncestors.add(cur);
    const node = byCode.get(cur);
    if (node) {
      for (const p of node.prerequisites) {
        if (!allAncestors.has(p)) queue.push(p);
      }
      for (const co of node.corequisites) {
        if (!allAncestors.has(co)) queue.push(co);
      }
    }
  }

  return { directPrereqs, directCoreqs, allAncestors };
}

export function getDescendants(code: string, courses: Course[]): DescendantResult {
  const directDependents: string[] = [];
  const adj = new Map<string, string[]>();

  for (const c of courses) {
    for (const p of c.prerequisites) {
      if (!adj.has(p)) adj.set(p, []);
      adj.get(p)!.push(c.code);
      if (p === code) directDependents.push(c.code);
    }
    for (const co of c.corequisites) {
      if (!adj.has(co)) adj.set(co, []);
      adj.get(co)!.push(c.code);
      if (co === code && !directDependents.includes(c.code)) {
        directDependents.push(c.code);
      }
    }
  }

  const allDependents = new Set<string>();
  const queue = [...(adj.get(code) ?? [])];
  while (queue.length > 0) {
    const cur = queue.shift()!;
    if (cur === code || allDependents.has(cur)) continue;
    allDependents.add(cur);
    for (const nxt of adj.get(cur) ?? []) {
      if (!allDependents.has(nxt)) queue.push(nxt);
    }
  }

  return { directDependents, allDependents };
}

export function getUnlockCounts(courses: Course[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const c of courses) {
    counts.set(c.code, getDescendants(c.code, courses).allDependents.size);
  }
  return counts;
}

export interface CriticalPathResult {
  length: number;
  path: string[];
  criticalSet: Set<string>;
  depthByCode: Map<string, number>;
}

/**
 * Computes longest remaining prerequisite chain among courses with status !== 'concluida'.
 * Strict prerequisites add +1 semester depth; corequisites can be taken in the same semester (+0).
 * Cycle-safe via visiting set.
 */
export function computeCriticalPath(courses: Course[]): CriticalPathResult {
  const byCode = new Map(courses.map((c) => [c.code, c]));
  const remaining = courses.filter((c) => c.status !== 'concluida');
  const remainingSet = new Set(remaining.map((c) => c.code));

  const memo = new Map<string, { depth: number; next: string | null }>();
  const visiting = new Set<string>();

  // Build reverse adjacency for remaining prerequisite/corequisite edges
  const prereqDependents = new Map<string, string[]>();
  const coreqDependents = new Map<string, string[]>();
  for (const c of remaining) {
    for (const p of c.prerequisites) {
      if (remainingSet.has(p)) {
        if (!prereqDependents.has(p)) prereqDependents.set(p, []);
        prereqDependents.get(p)!.push(c.code);
      }
    }
    for (const co of c.corequisites) {
      if (remainingSet.has(co)) {
        if (!coreqDependents.has(co)) coreqDependents.set(co, []);
        coreqDependents.get(co)!.push(c.code);
      }
    }
  }

  function dfs(code: string): { depth: number; next: string | null } {
    if (memo.has(code)) return memo.get(code)!;
    if (visiting.has(code)) return { depth: 1, next: null };
    visiting.add(code);

    let bestDepth = 1;
    let bestNext: string | null = null;

    for (const dep of prereqDependents.get(code) ?? []) {
      const sub = dfs(dep);
      if (sub.depth + 1 > bestDepth) {
        bestDepth = sub.depth + 1;
        bestNext = dep;
      }
    }

    for (const dep of coreqDependents.get(code) ?? []) {
      const sub = dfs(dep);
      if (sub.depth > bestDepth) {
        bestDepth = sub.depth;
        bestNext = dep;
      }
    }

    visiting.delete(code);
    const res = { depth: bestDepth, next: bestNext };
    memo.set(code, res);
    return res;
  }

  let maxDepth = 0;
  let startNodes: string[] = [];
  const depthByCode = new Map<string, number>();

  for (const c of remaining) {
    const res = dfs(c.code);
    depthByCode.set(c.code, res.depth);
    if (res.depth > maxDepth) {
      maxDepth = res.depth;
      startNodes = [c.code];
    } else if (res.depth === maxDepth) {
      startNodes.push(c.code);
    }
  }

  const criticalSet = new Set<string>();
  const path: string[] = [];

  if (maxDepth > 0 && startNodes.length > 0) {
    // Trace primary path from first max startNode
    let cur: string | null = startNodes[0];
    const seen = new Set<string>();
    while (cur && !seen.has(cur)) {
      seen.add(cur);
      path.push(cur);
      cur = memo.get(cur)?.next ?? null;
    }

    // Also include all nodes belonging to any max-length chain
    function markAllOptimal(node: string, seenOptimal: Set<string>) {
      if (seenOptimal.has(node)) return;
      seenOptimal.add(node);
      criticalSet.add(node);
      const nodeDepth = memo.get(node)?.depth ?? 1;
      for (const dep of prereqDependents.get(node) ?? []) {
        if ((memo.get(dep)?.depth ?? 1) + 1 === nodeDepth) {
          markAllOptimal(dep, seenOptimal);
        }
      }
      for (const dep of coreqDependents.get(node) ?? []) {
        if ((memo.get(dep)?.depth ?? 1) === nodeDepth) {
          markAllOptimal(dep, seenOptimal);
        }
      }
    }
    const seenOptimal = new Set<string>();
    for (const s of startNodes) {
      markAllOptimal(s, seenOptimal);
    }
  }

  // Ensure every node in byCode has a sensible check
  void byCode;

  return { length: maxDepth, path, criticalSet, depthByCode };
}

export type FlowchartVisualState =
  | 'concluida'
  | 'cursando'
  | 'planejada'
  | 'liberada'
  | 'bloqueada';

export interface FlowchartCourseEvaluation {
  visualState: FlowchartVisualState;
  plannedTerm?: string;
  missingPrereqs: string[];
  inProgressPrereqs: string[];
  missingCredits: number;
}

export function getCompletedCreditsTotal(courses: Course[]): number {
  return courses
    .filter((c) => c.status === 'concluida')
    .reduce((sum, c) => sum + c.credits.total, 0);
}

export function evaluateFlowchartCourse(
  course: Course,
  courses: Course[],
  plannedTermByCode: Map<string, string>
): FlowchartCourseEvaluation {
  const byCode = new Map(courses.map((c) => [c.code, c]));
  const completedCredits = getCompletedCreditsTotal(courses);

  const missingPrereqs: string[] = [];
  const inProgressPrereqs: string[] = [];

  for (const pCode of course.prerequisites) {
    const p = byCode.get(pCode);
    if (!p) continue;
    if (p.status === 'pendente') {
      missingPrereqs.push(pCode);
    } else if (p.status === 'cursando') {
      inProgressPrereqs.push(pCode);
    }
  }

  const missingCredits =
    course.minCreditsRequired && completedCredits < course.minCreditsRequired
      ? course.minCreditsRequired - completedCredits
      : 0;

  if (course.status === 'concluida') {
    return {
      visualState: 'concluida',
      missingPrereqs,
      inProgressPrereqs,
      missingCredits,
    };
  }
  if (course.status === 'cursando') {
    return {
      visualState: 'cursando',
      missingPrereqs,
      inProgressPrereqs,
      missingCredits,
    };
  }

  const plannedTerm = plannedTermByCode.get(course.code);
  if (plannedTerm) {
    return {
      visualState: 'planejada',
      plannedTerm,
      missingPrereqs,
      inProgressPrereqs,
      missingCredits,
    };
  }

  const isBlocked =
    missingPrereqs.length > 0 || inProgressPrereqs.length > 0 || missingCredits > 0;

  return {
    visualState: isBlocked ? 'bloqueada' : 'liberada',
    missingPrereqs,
    inProgressPrereqs,
    missingCredits,
  };
}

export type ValidationIssueType =
  | 'missing_prereq'
  | 'missing_coreq'
  | 'missing_credits'
  | 'duplicate'
  | 'already_completed';

export interface CourseValidationIssue {
  type: ValidationIssueType;
  relatedCode?: string;
  message: string;
}

export interface TimelineValidationResult {
  issuesBySemesterAndCourse: Map<string, Map<string, CourseValidationIssue[]>>;
  totalIssues: number;
  plannedSemesterIndexByCode: Map<string, number>;
}

export function validateScenarioTimeline(
  courses: Course[],
  scenario: Scenario
): TimelineValidationResult {
  const byCode = new Map(courses.map((c) => [c.code, c]));
  const issuesBySemesterAndCourse = new Map<string, Map<string, CourseValidationIssue[]>>();
  const plannedSemesterIndexByCode = new Map<string, number>();

  // Record first planned semester index per course
  scenario.semesters.forEach((sem, idx) => {
    for (const sel of sem.selectedCourses) {
      if (!plannedSemesterIndexByCode.has(sel.courseCode)) {
        plannedSemesterIndexByCode.set(sel.courseCode, idx);
      }
    }
  });

  let cumulativeCredits = courses
    .filter((c) => c.status === 'concluida' || c.status === 'cursando')
    .reduce((sum, c) => sum + c.credits.total, 0);

  const completedBefore = new Set<string>(
    courses.filter((c) => c.status === 'concluida').map((c) => c.code)
  );
  const currentlyTaking = new Set<string>(
    courses.filter((c) => c.status === 'cursando').map((c) => c.code)
  );
  const seenInEarlierSemesters = new Set<string>();
  let totalIssues = 0;

  scenario.semesters.forEach((sem, semIdx) => {
    const semIssues = new Map<string, CourseValidationIssue[]>();
    const codesInThisSem = new Set(sem.selectedCourses.map((s) => s.courseCode));

    for (const sel of sem.selectedCourses) {
      const course = byCode.get(sel.courseCode);
      if (!course) continue;
      const list: CourseValidationIssue[] = [];

      if (course.status === 'concluida' || course.status === 'cursando') {
        list.push({
          type: 'already_completed',
          message:
            course.status === 'concluida'
              ? 'Disciplina já marcada como concluída'
              : 'Disciplina já está em andamento no período atual',
        });
      }

      if (seenInEarlierSemesters.has(course.code)) {
        list.push({
          type: 'duplicate',
          message: 'Disciplina já planejada em um semestre anterior',
        });
      }

      // Check prerequisites
      for (const pCode of course.prerequisites) {
        const isDone = completedBefore.has(pCode);
        const isCursandoForFirstFuture = semIdx === 0 && currentlyTaking.has(pCode);
        const isCursandoLater = semIdx > 0 && currentlyTaking.has(pCode);
        const isInEarlierPlanned = seenInEarlierSemesters.has(pCode);

        if (!isDone && !isCursandoForFirstFuture && !isCursandoLater && !isInEarlierPlanned) {
          list.push({
            type: 'missing_prereq',
            relatedCode: pCode,
            message: `Pré-requisito pendente: ${pCode}`,
          });
        }
      }

      // Check corequisites: concluded, cursando, earlier semester, OR same semester
      for (const coCode of course.corequisites) {
        const isDone = completedBefore.has(coCode);
        const isCursando = currentlyTaking.has(coCode);
        const isInEarlierPlanned = seenInEarlierSemesters.has(coCode);
        const isInSameSem = codesInThisSem.has(coCode);

        if (!isDone && !isCursando && !isInEarlierPlanned && !isInSameSem) {
          list.push({
            type: 'missing_coreq',
            relatedCode: coCode,
            message: `Co-requisito ausente neste semestre: ${coCode}`,
          });
        }
      }

      if (course.minCreditsRequired && cumulativeCredits < course.minCreditsRequired) {
        list.push({
          type: 'missing_credits',
          message: `Requer ${course.minCreditsRequired} créditos acumulados (atual: ${cumulativeCredits})`,
        });
      }

      if (list.length > 0) {
        semIssues.set(course.code, list);
        totalIssues += list.length;
      }
    }

    issuesBySemesterAndCourse.set(sem.id, semIssues);

    for (const sel of sem.selectedCourses) {
      const course = byCode.get(sel.courseCode);
      if (course && !seenInEarlierSemesters.has(course.code)) {
        seenInEarlierSemesters.add(course.code);
        if (course.status === 'pendente') {
          cumulativeCredits += course.credits.total;
        }
      }
    }
  });

  return {
    issuesBySemesterAndCourse,
    totalIssues,
    plannedSemesterIndexByCode,
  };
}

export type EligibilityStatus = 'eligible' | 'needs_coreq' | 'blocked';

export interface CourseSemesterEligibility {
  status: EligibilityStatus;
  missingPrereqs: string[];
  missingCoreqs: string[];
  missingCredits: number;
}

export function getCourseEligibilityForSemester(
  course: Course,
  semesterIndex: number,
  courses: Course[],
  scenario: Scenario
): CourseSemesterEligibility {
  const completed = new Set(
    courses.filter((c) => c.status === 'concluida').map((c) => c.code)
  );
  const cursando = new Set(
    courses.filter((c) => c.status === 'cursando').map((c) => c.code)
  );

  const earlierPlanned = new Set<string>();
  let creditsAccum = courses
    .filter((c) => c.status === 'concluida' || c.status === 'cursando')
    .reduce((s, c) => s + c.credits.total, 0);

  const byCode = new Map(courses.map((c) => [c.code, c]));

  for (let i = 0; i < semesterIndex; i++) {
    const sem = scenario.semesters[i];
    if (!sem) continue;
    for (const sel of sem.selectedCourses) {
      if (!earlierPlanned.has(sel.courseCode)) {
        earlierPlanned.add(sel.courseCode);
        const c = byCode.get(sel.courseCode);
        if (c && c.status === 'pendente') {
          creditsAccum += c.credits.total;
        }
      }
    }
  }

  const sameSem = new Set(
    (scenario.semesters[semesterIndex]?.selectedCourses ?? []).map((s) => s.courseCode)
  );

  const missingPrereqs = course.prerequisites.filter(
    (p) => !completed.has(p) && !cursando.has(p) && !earlierPlanned.has(p)
  );
  const missingCoreqs = course.corequisites.filter(
    (co) => !completed.has(co) && !cursando.has(co) && !earlierPlanned.has(co) && !sameSem.has(co)
  );
  const missingCredits =
    course.minCreditsRequired && creditsAccum < course.minCreditsRequired
      ? course.minCreditsRequired - creditsAccum
      : 0;

  if (missingPrereqs.length > 0 || missingCredits > 0) {
    return { status: 'blocked', missingPrereqs, missingCoreqs, missingCredits };
  }
  if (missingCoreqs.length > 0) {
    return { status: 'needs_coreq', missingPrereqs, missingCoreqs, missingCredits };
  }
  return { status: 'eligible', missingPrereqs, missingCoreqs, missingCredits };
}

export interface BrokenImpactItem {
  semesterIndex: number;
  semesterLabel: string;
  courseCode: string;
  courseName: string;
  reasons: string[];
}

export interface PostponeSimulationResult {
  nextScenario: Scenario;
  newlyBroken: BrokenImpactItem[];
  oldGraduationTerm: string;
  newGraduationTerm: string;
}

export function simulatePostponeCourse(
  scenario: Scenario,
  fromSemesterIndex: number,
  courseCode: string,
  courses: Course[],
  settings: AppSettings
): PostponeSimulationResult {
  const beforeValidation = validateScenarioTimeline(courses, scenario);
  const oldForecast = computeGraduationForecast(courses, scenario, settings);

  const nextSemesters: PlannedSemester[] = scenario.semesters.map((s) => ({
    ...s,
    selectedCourses: s.selectedCourses.map((c) => ({ ...c })),
    blockedSlots: s.blockedSlots.map((b) => ({ ...b })),
  }));

  const targetSem = nextSemesters[fromSemesterIndex];
  if (!targetSem) {
    return {
      nextScenario: scenario,
      newlyBroken: [],
      oldGraduationTerm: oldForecast.graduationTerm,
      newGraduationTerm: oldForecast.graduationTerm,
    };
  }

  // Remove from source semester
  const removedItem = targetSem.selectedCourses.find((c) => c.courseCode === courseCode);
  targetSem.selectedCourses = targetSem.selectedCourses.filter(
    (c) => c.courseCode !== courseCode
  );

  // Ensure destination semester exists
  const destIndex = fromSemesterIndex + 1;
  if (!nextSemesters[destIndex]) {
    const last = nextSemesters[nextSemesters.length - 1];
    const nextTerm = last ? nextTermCode(last.termCode) : nextTermCode(settings.currentSemesterLabel);
    const nextPeriod = last ? last.periodNumber + 1 : settings.currentPeriod + 1;
    nextSemesters.push({
      id: `sem-auto-${Date.now().toString(36)}`,
      termCode: nextTerm,
      periodNumber: nextPeriod,
      label: `${nextTerm} (${nextPeriod}º Período)`,
      selectedCourses: [],
      blockedSlots: [],
    });
  }

  // Add to destination semester if not already present there
  if (!nextSemesters[destIndex].selectedCourses.some((c) => c.courseCode === courseCode)) {
    nextSemesters[destIndex].selectedCourses.push({
      courseCode,
      classOfferId: removedItem?.classOfferId ?? null,
    });
  }

  const nextScenario: Scenario = {
    ...scenario,
    semesters: nextSemesters,
  };

  const afterValidation = validateScenarioTimeline(courses, nextScenario);
  const newForecast = computeGraduationForecast(courses, nextScenario, settings);
  const byCode = new Map(courses.map((c) => [c.code, c]));

  const newlyBroken: BrokenImpactItem[] = [];

  nextScenario.semesters.forEach((sem, idx) => {
    const afterMap = afterValidation.issuesBySemesterAndCourse.get(sem.id);
    const beforeMap = beforeValidation.issuesBySemesterAndCourse.get(sem.id);
    if (!afterMap) return;

    for (const [cCode, afterIssues] of afterMap.entries()) {
      const beforeMsgs = new Set((beforeMap?.get(cCode) ?? []).map((i) => i.message));
      const newMsgs = afterIssues
        .filter((i) => !beforeMsgs.has(i.message))
        .map((i) => i.message);

      if (newMsgs.length > 0) {
        newlyBroken.push({
          semesterIndex: idx,
          semesterLabel: sem.label,
          courseCode: cCode,
          courseName: byCode.get(cCode)?.name ?? cCode,
          reasons: newMsgs,
        });
      }
    }
  });

  return {
    nextScenario,
    newlyBroken,
    oldGraduationTerm: oldForecast.graduationTerm,
    newGraduationTerm: newForecast.graduationTerm,
  };
}

export interface GraduationForecast {
  graduationTerm: string;
  remainingSemesters: number;
  unallocatedCount: number;
  criticalPathLength: number;
}

export function computeGraduationForecast(
  courses: Course[],
  scenario: Scenario,
  settings: AppSettings
): GraduationForecast {
  const activeCourses = getFlowchartActiveCourses(courses);
  const crit = computeCriticalPath(activeCourses);
  const pendingCodes = new Set(
    activeCourses.filter((c) => c.status === 'pendente').map((c) => c.code)
  );
  const plannedCodes = new Set<string>();

  let lastNonEmptyIndex = -1;
  scenario.semesters.forEach((sem, idx) => {
    const hasPending = sem.selectedCourses.some((s) => pendingCodes.has(s.courseCode));
    if (hasPending || sem.selectedCourses.length > 0) {
      lastNonEmptyIndex = idx;
    }
    for (const s of sem.selectedCourses) {
      plannedCodes.add(s.courseCode);
    }
  });

  let unallocatedCount = 0;
  for (const code of pendingCodes) {
    if (!plannedCodes.has(code)) unallocatedCount++;
  }

  let graduationTerm = settings.currentSemesterLabel;
  let remainingSemesters = 0;

  if (lastNonEmptyIndex >= 0) {
    graduationTerm = scenario.semesters[lastNonEmptyIndex].termCode;
    remainingSemesters = lastNonEmptyIndex + 1;
  } else if (pendingCodes.size === 0) {
    graduationTerm = settings.currentSemesterLabel;
    remainingSemesters = 0;
  }

  return {
    graduationTerm,
    remainingSemesters,
    unallocatedCount,
    criticalPathLength: crit.length,
  };
}

export interface CategoryCreditSummary {
  total: number;
  completed: number;
  inProgress: number;
  planned: number;
}

export interface CreditSummary {
  overall: CategoryCreditSummary;
  byCategory: Record<CourseCategory, CategoryCreditSummary>;
}

export function computeCreditSummary(
  courses: Course[],
  plannedCodes: Set<string> = new Set()
): CreditSummary {
  const activeCourses = getFlowchartActiveCourses(courses);
  const empty = (): CategoryCreditSummary => ({
    total: 0,
    completed: 0,
    inProgress: 0,
    planned: 0,
  });

  const overall = empty();
  const byCategory: Record<CourseCategory, CategoryCreditSummary> = {
    obrigatoria: empty(),
    restrita: empty(),
    condicionada: empty(),
    livre: empty(),
  };

  for (const c of activeCourses) {
    const cr = c.credits.total;
    overall.total += cr;
    byCategory[c.category].total += cr;

    if (c.status === 'concluida') {
      overall.completed += cr;
      byCategory[c.category].completed += cr;
    } else if (c.status === 'cursando') {
      overall.inProgress += cr;
      byCategory[c.category].inProgress += cr;
    } else if (plannedCodes.has(c.code)) {
      overall.planned += cr;
      byCategory[c.category].planned += cr;
    }
  }

  return { overall, byCategory };
}
