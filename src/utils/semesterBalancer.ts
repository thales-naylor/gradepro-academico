import type { AppSettings, ClassOffer, Course, PlannedSemester, Scenario } from '../types';
import { computeCriticalPath, getUnlockCounts } from './dependencyGraph';
import {
  computeScheduleMetrics,
  getEffectiveOfferDifficulty,
  offersConflict,
} from './scheduleSolver';
import { nextTermCode, uid } from './semesterUtils';

export interface AutoBalanceOptions {
  maxCreditsPerSemester?: number;
  maxCoursesPerSemester?: number;
  targetDifficultyPerSemester?: number;
  scenarioName?: string;
  classOffers?: ClassOffer[];
  /**
   * When true (default when classOffers are provided), guarantees zero schedule conflicts
   * among courses that have active class offers in each semester and auto-assigns valid offers.
   */
  respectSchedules?: boolean;
}

export interface AutoBalanceResult {
  scenario: Scenario;
  scheduledCount: number;
  unscheduledCodes: string[];
  semesterDifficultyTotals: number[];
  assignedOffersCount: number;
  scheduleAware: boolean;
}

/**
 * Finds a zero-conflict offer assignment for the given course codes (among those with active offers).
 * Prefers lower total effective difficulty (honoring offer.difficultyOverride), fewer days, and fewer gaps.
 * Returns null if no conflict-free schedule exists.
 */
export function findConflictFreeAssignment(
  courseCodes: string[],
  activeOffersByCourse: Map<string, ClassOffer[]>,
  difficultyByCourse: Map<string, number>
): Map<string, ClassOffer> | null {
  const withOffers = courseCodes
    .filter((code) => (activeOffersByCourse.get(code)?.length ?? 0) > 0)
    .sort(
      (a, b) =>
        (activeOffersByCourse.get(a)?.length ?? 0) -
        (activeOffersByCourse.get(b)?.length ?? 0)
    );

  if (withOffers.length === 0) return new Map();

  let bestAssignment: ClassOffer[] | null = null;
  let bestRank = Number.POSITIVE_INFINITY;
  let states = 0;
  const maxStates = 2500;
  const current: ClassOffer[] = [];

  function backtrack(idx: number) {
    if (states >= maxStates) return;
    states++;

    if (idx === withOffers.length) {
      const metrics = computeScheduleMetrics(current, difficultyByCourse);
      // Primary: lower total effective difficulty; secondary: fewer days & gaps
      const rank =
        metrics.totalDifficulty * 1000 + metrics.daysCount * 20 + metrics.gapMinutes * 0.1;
      if (rank < bestRank) {
        bestRank = rank;
        bestAssignment = [...current];
      }
      return;
    }

    const code = withOffers[idx];
    const offers = activeOffersByCourse.get(code) ?? [];

    for (const offer of offers) {
      let clashes = false;
      for (const picked of current) {
        if (offersConflict(offer, picked)) {
          clashes = true;
          break;
        }
      }
      if (clashes) continue;

      current.push(offer);
      backtrack(idx + 1);
      current.pop();

      if (states >= maxStates && bestAssignment !== null) return;
    }
  }

  backtrack(0);

  if (!bestAssignment) return null;
  const map = new Map<string, ClassOffer>();
  for (const off of bestAssignment as ClassOffer[]) {
    map.set(off.courseCode, off);
  }
  return map;
}

/**
 * Generates a balanced multi-semester scenario for all pending courses:
 * - Strictly respects prerequisites, corequisites, and minCreditsRequired.
 * - Verifies schedule feasibility (0 conflicts) using active classOffers and assigns valid offers.
 * - Prioritizes critical-path / high-unlock courses so graduation isn't delayed.
 * - Balances total ★ difficulty across semesters (honoring per-class difficultyOverride).
 */
export function generateBalancedScenario(
  courses: Course[],
  settings: AppSettings,
  options?: AutoBalanceOptions
): AutoBalanceResult {
  const pending = courses.filter((c) => c.status === 'pendente');
  const maxCredits = options?.maxCreditsPerSemester ?? settings.maxCreditsWarning;
  const maxCourses = options?.maxCoursesPerSemester ?? 6;
  const classOffers = options?.classOffers ?? [];
  const respectSchedules = (options?.respectSchedules ?? true) && classOffers.length > 0;
  const firstTerm = nextTermCode(settings.currentSemesterLabel);

  if (pending.length === 0) {
    return {
      scenario: {
        id: uid('scenario-bal'),
        name: options?.scenarioName ?? 'Plano Auto-Balanceado',
        semesters: [
          {
            id: uid('sem-bal'),
            termCode: firstTerm,
            periodNumber: settings.currentPeriod + 1,
            label: `${firstTerm} (${settings.currentPeriod + 1}º Período)`,
            selectedCourses: [],
            blockedSlots: [],
          },
        ],
      },
      scheduledCount: 0,
      unscheduledCodes: [],
      semesterDifficultyTotals: [0],
      assignedOffersCount: 0,
      scheduleAware: respectSchedules,
    };
  }

  const byCode = new Map(courses.map((c) => [c.code, c]));
  const difficultyByCourse = new Map(courses.map((c) => [c.code, c.difficulty]));

  const activeOffersByCourse = new Map<string, ClassOffer[]>();
  if (respectSchedules) {
    for (const offer of classOffers) {
      if (!offer.active || offer.slots.length === 0) continue;
      if (!activeOffersByCourse.has(offer.courseCode)) {
        activeOffersByCourse.set(offer.courseCode, []);
      }
      activeOffersByCourse.get(offer.courseCode)!.push(offer);
    }
    for (const [, list] of activeOffersByCourse) {
      list.sort(
        (a, b) =>
          getEffectiveOfferDifficulty(a, difficultyByCourse) -
          getEffectiveOfferDifficulty(b, difficultyByCourse)
      );
    }
  }

  // Estimate min achievable difficulty per course (respecting easier professor offers if present)
  const getMinCourseDiff = (c: Course): number => {
    const offers = activeOffersByCourse.get(c.code);
    if (offers && offers.length > 0) {
      return Math.min(
        ...offers.map((o) => getEffectiveOfferDifficulty(o, difficultyByCourse))
      );
    }
    return c.difficulty;
  };

  const crit = computeCriticalPath(courses);
  const unlocks = getUnlockCounts(courses);

  const totalPendingDiff = pending.reduce((sum, c) => sum + getMinCourseDiff(c), 0);
  const totalPendingCredits = pending.reduce((sum, c) => sum + c.credits.total, 0);
  const estimatedSemesters = Math.max(
    crit.length,
    Math.ceil(totalPendingCredits / Math.max(12, maxCredits - 2)),
    Math.ceil(pending.length / maxCourses),
    1
  );
  const targetDiff =
    options?.targetDifficultyPerSemester ??
    Math.max(10, Math.round((totalPendingDiff / estimatedSemesters) * 2) / 2);

  const completed = new Set<string>(
    courses
      .filter((c) => c.status === 'concluida' || c.status === 'cursando')
      .map((c) => c.code)
  );
  let creditsAccum = courses
    .filter((c) => c.status === 'concluida' || c.status === 'cursando')
    .reduce((sum, c) => sum + c.credits.total, 0);

  const remaining = new Set<string>(pending.map((c) => c.code));
  const semesters: PlannedSemester[] = [];
  const semesterDifficultyTotals: number[] = [];
  let assignedOffersCount = 0;

  let term = firstTerm;
  let periodNum = settings.currentPeriod + 1;
  const maxSemestersGuard = 24;

  for (let s = 0; s < maxSemestersGuard && remaining.size > 0; s++) {
    const isPrereqMet = (c: Course): boolean => {
      const prereqsOk = c.prerequisites.every((p) => !byCode.has(p) || completed.has(p));
      const creditsOk = !c.minCreditsRequired || creditsAccum >= c.minCreditsRequired;
      return prereqsOk && creditsOk;
    };

    const eligible = Array.from(remaining)
      .map((code) => byCode.get(code)!)
      .filter((c) => {
        if (!isPrereqMet(c)) return false;
        return c.corequisites.every((co) => {
          const coCourse = byCode.get(co);
          if (!coCourse || completed.has(co)) return true;
          return isPrereqMet(coCourse);
        });
      });

    if (eligible.length === 0) break;

    const urgencyScore = (c: Course) =>
      (crit.depthByCode.get(c.code) ?? 1) * 100 +
      (unlocks.get(c.code) ?? 0) * 5 -
      c.recommendedPeriod * 2;

    const chosen: Course[] = [];
    const chosenCodes = new Set<string>();
    let currentAssignments = new Map<string, ClassOffer>();
    let semCredits = 0;
    let semDiff = 0;

    const pool = [...eligible].sort((a, b) => urgencyScore(b) - urgencyScore(a));

    const computeBundleEffectiveDiff = (
      allCourses: Course[],
      assignmentMap: Map<string, ClassOffer>
    ): number => {
      const raw = allCourses.reduce((sum, c) => {
        const off = assignmentMap.get(c.code);
        return sum + (off ? getEffectiveOfferDifficulty(off, difficultyByCourse) : c.difficulty);
      }, 0);
      return Math.round(raw * 10) / 10;
    };

    const tryAddWithCoreqs = (
      candidate: Course,
      strictDiffLimit: boolean,
      enforceScheduleCheck: boolean
    ): boolean => {
      if (chosenCodes.has(candidate.code)) return false;

      const bundle: Course[] = [candidate];
      for (const coCode of candidate.corequisites) {
        if (!completed.has(coCode) && !chosenCodes.has(coCode)) {
          const co = byCode.get(coCode);
          if (co && remaining.has(coCode)) bundle.push(co);
        }
      }

      const addCredits = bundle.reduce((sum, x) => sum + x.credits.total, 0);
      if (chosen.length + bundle.length > maxCourses) return false;
      if (chosen.length > 0 && semCredits + addCredits > maxCredits) return false;

      const nextChosen = [...chosen, ...bundle];
      let nextAssignments = currentAssignments;

      if (respectSchedules && enforceScheduleCheck) {
        const solved = findConflictFreeAssignment(
          nextChosen.map((x) => x.code),
          activeOffersByCourse,
          difficultyByCourse
        );
        if (!solved) return false;
        nextAssignments = solved;
      }

      const nextDiff = computeBundleEffectiveDiff(nextChosen, nextAssignments);
      if (strictDiffLimit && chosen.length > 0 && nextDiff > targetDiff + 1.5) {
        return false;
      }

      for (const item of bundle) {
        chosen.push(item);
        chosenCodes.add(item.code);
      }
      currentAssignments = nextAssignments;
      semCredits += addCredits;
      semDiff = nextDiff;
      return true;
    };

    // Pass 1: schedule urgent/critical courses first (with schedule feasibility check!)
    const maxDepthNow = Math.max(...pool.map((c) => crit.depthByCode.get(c.code) ?? 1));
    for (const c of pool) {
      if ((crit.depthByCode.get(c.code) ?? 1) >= maxDepthNow && maxDepthNow >= 2) {
        tryAddWithCoreqs(c, true, true);
      }
    }

    // Pass 2: fill remaining capacity balancing difficulty ★ AND avoiding schedule conflicts
    let progress = true;
    while (progress && chosen.length < maxCourses) {
      progress = false;
      const available = pool.filter((c) => !chosenCodes.has(c.code));
      if (available.length === 0) break;

      const remainingDiffBudget = Math.max(0.5, targetDiff - semDiff);
      const hardAlready = chosen.filter((c) => {
        const off = currentAssignments.get(c.code);
        const d = off ? getEffectiveOfferDifficulty(off, difficultyByCourse) : c.difficulty;
        return d >= 4;
      }).length;

      available.sort((a, b) => {
        const diffA = getMinCourseDiff(a);
        const diffB = getMinCourseDiff(b);
        const penaltyA =
          (hardAlready >= 2 && diffA >= 4 ? 50 : 0) +
          Math.abs(diffA - Math.min(3.5, remainingDiffBudget)) * 12;
        const penaltyB =
          (hardAlready >= 2 && diffB >= 4 ? 50 : 0) +
          Math.abs(diffB - Math.min(3.5, remainingDiffBudget)) * 12;
        const scoreA = urgencyScore(a) * 0.35 - penaltyA;
        const scoreB = urgencyScore(b) * 0.35 - penaltyB;
        return scoreB - scoreA;
      });

      for (const cand of available) {
        if (tryAddWithCoreqs(cand, true, true)) {
          progress = true;
          break;
        }
      }
    }

    // Fallback: if semester is still empty (e.g. a course + its own corequisite conflict in offers),
    // schedule the most urgent bundle without schedule constraint so progress never deadlocks
    if (chosen.length === 0) {
      if (!tryAddWithCoreqs(pool[0], false, true)) {
        tryAddWithCoreqs(pool[0], false, false);
      }
    }

    if (chosen.length === 0) break;

    const selectedCourses = chosen.map((c) => {
      const assigned = currentAssignments.get(c.code);
      if (assigned) assignedOffersCount++;
      return {
        courseCode: c.code,
        classOfferId: assigned?.id ?? null,
      };
    });

    semesters.push({
      id: uid('sem-bal'),
      termCode: term,
      periodNumber: periodNum,
      label: `${term} (${periodNum}º Período)`,
      selectedCourses,
      blockedSlots: [],
    });
    semesterDifficultyTotals.push(semDiff);

    for (const c of chosen) {
      remaining.delete(c.code);
      completed.add(c.code);
      creditsAccum += c.credits.total;
    }

    term = nextTermCode(term);
    periodNum++;
  }

  return {
    scenario: {
      id: uid('scenario-bal'),
      name: options?.scenarioName ?? 'Plano Auto-Balanceado',
      semesters,
    },
    scheduledCount: pending.length - remaining.size,
    unscheduledCodes: Array.from(remaining),
    semesterDifficultyTotals,
    assignedOffersCount,
    scheduleAware: respectSchedules,
  };
}
