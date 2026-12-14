import type {
  AppSettings,
  AutoBalanceConfig,
  ClassOffer,
  Course,
  DayCondensationBias,
  DayOfWeek,
  PlannedSemester,
  Scenario,
} from '../types';
import { computeCriticalPath, getUnlockCounts } from './dependencyGraph';
import {
  computeScheduleMetrics,
  getEffectiveOfferDifficulty,
  offersConflict,
} from './scheduleSolver';
import { nextTermCode, uid } from './semesterUtils';

export interface AutoBalanceOptions extends Partial<AutoBalanceConfig> {
  scenarioName?: string;
  classOffers?: ClassOffer[];
}

export interface AutoBalanceResult {
  scenario: Scenario;
  scheduledCount: number;
  unscheduledCodes: string[];
  semesterDifficultyTotals: number[];
  assignedOffersCount: number;
  scheduleAware: boolean;
  effectiveTargetDifficulty: number;
  resolvedConfig: AutoBalanceConfig;
}

export function getDefaultAutoBalanceConfig(settings: AppSettings): AutoBalanceConfig {
  const saved = settings.autoBalanceConfig ?? {};
  return {
    maxCreditsPerSemester: saved.maxCreditsPerSemester ?? settings.maxCreditsLimit ?? 32,
    maxCoursesPerSemester: saved.maxCoursesPerSemester ?? 6,
    targetDifficultyPerSemester:
      saved.targetDifficultyPerSemester === undefined
        ? null
        : saved.targetDifficultyPerSemester,
    hardCourseThreshold: saved.hardCourseThreshold ?? 4,
    maxHardCoursesPerSemester:
      saved.maxHardCoursesPerSemester === undefined ? 2 : saved.maxHardCoursesPerSemester,
    avoidPairs: Array.isArray(saved.avoidPairs) ? saved.avoidPairs : [],
    prioritizeCriticalPath: saved.prioritizeCriticalPath ?? true,
    lowPriorityNoUnlock: saved.lowPriorityNoUnlock ?? true,
    respectRecommendedOrder: saved.respectRecommendedOrder ?? 'medium',
    respectSchedules: saved.respectSchedules ?? true,
    dayCondensationBias: saved.dayCondensationBias ?? 'moderate',
    workloadCurve: saved.workloadCurve ?? 'balanced',
  };
}

/**
 * Finds a zero-conflict offer assignment for the given course codes (among those with active offers).
 * Prefers lower total effective difficulty (honoring offer.difficultyOverride), fewer days (weighted by
 * dayCondensationBias), and fewer gaps. Returns null if no conflict-free schedule exists.
 */
export function findConflictFreeAssignment(
  courseCodes: string[],
  activeOffersByCourse: Map<string, ClassOffer[]>,
  difficultyByCourse: Map<string, number>,
  dayCondensationBias: DayCondensationBias = 'moderate'
): Map<string, ClassOffer> | null {
  const withOffers = courseCodes
    .filter((code) => (activeOffersByCourse.get(code)?.length ?? 0) > 0)
    .sort(
      (a, b) =>
        (activeOffersByCourse.get(a)?.length ?? 0) -
        (activeOffersByCourse.get(b)?.length ?? 0)
    );

  if (withOffers.length === 0) return new Map();

  const dayWeight =
    dayCondensationBias === 'strong' ? 650 : dayCondensationBias === 'moderate' ? 220 : 20;
  const gapWeight = dayCondensationBias === 'strong' ? 0.5 : 0.15;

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
      const rank =
        metrics.totalDifficulty * 1000 +
        metrics.daysCount * dayWeight +
        metrics.gapMinutes * gapWeight;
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
 * Generates a balanced multi-semester scenario for all pending courses using explicit,
 * user-configurable criteria:
 * - Prerequisites, corequisites, and minCreditsRequired
 * - Max credits, max courses, and target ★ difficulty per semester
 * - Hard-course cap (courses >= hardCourseThreshold) & explicit "avoid taking together" pairs
 * - Critical-path priority & low priority for zero-unlock courses ("não prendem nada")
 * - Schedule feasibility (0 conflicts) using active classOffers
 */
export function generateBalancedScenario(
  courses: Course[],
  settings: AppSettings,
  options?: AutoBalanceOptions
): AutoBalanceResult {
  const baseConfig = getDefaultAutoBalanceConfig(settings);
  const config: AutoBalanceConfig = {
    maxCreditsPerSemester: options?.maxCreditsPerSemester ?? baseConfig.maxCreditsPerSemester,
    maxCoursesPerSemester: options?.maxCoursesPerSemester ?? baseConfig.maxCoursesPerSemester,
    targetDifficultyPerSemester:
      options?.targetDifficultyPerSemester !== undefined
        ? options.targetDifficultyPerSemester
        : baseConfig.targetDifficultyPerSemester,
    hardCourseThreshold: options?.hardCourseThreshold ?? baseConfig.hardCourseThreshold,
    maxHardCoursesPerSemester:
      options?.maxHardCoursesPerSemester !== undefined
        ? options.maxHardCoursesPerSemester
        : baseConfig.maxHardCoursesPerSemester,
    avoidPairs: options?.avoidPairs ?? baseConfig.avoidPairs,
    prioritizeCriticalPath: options?.prioritizeCriticalPath ?? baseConfig.prioritizeCriticalPath,
    lowPriorityNoUnlock: options?.lowPriorityNoUnlock ?? baseConfig.lowPriorityNoUnlock,
    respectRecommendedOrder:
      options?.respectRecommendedOrder ?? baseConfig.respectRecommendedOrder,
    respectSchedules: options?.respectSchedules ?? baseConfig.respectSchedules,
    dayCondensationBias: options?.dayCondensationBias ?? baseConfig.dayCondensationBias,
    workloadCurve: options?.workloadCurve ?? baseConfig.workloadCurve,
  };

  const pending = courses.filter((c) => c.status === 'pendente');
  const maxCredits = Math.max(4, config.maxCreditsPerSemester);
  const maxCourses = Math.max(1, config.maxCoursesPerSemester);
  const classOffers = options?.classOffers ?? [];
  const respectSchedules = config.respectSchedules && classOffers.length > 0;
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
      effectiveTargetDifficulty: config.targetDifficultyPerSemester ?? 15,
      resolvedConfig: config,
    };
  }

  const byCode = new Map(courses.map((c) => [c.code, c]));
  const difficultyByCourse = new Map(courses.map((c) => [c.code, c.difficulty]));

  // Build symmetric avoid-pairs map
  const avoidMap = new Map<string, Set<string>>();
  for (const [rawA, rawB] of config.avoidPairs) {
    const a = rawA.trim().toUpperCase();
    const b = rawB.trim().toUpperCase();
    if (!a || !b || a === b) continue;
    if (!avoidMap.has(a)) avoidMap.set(a, new Set());
    if (!avoidMap.has(b)) avoidMap.set(b, new Set());
    avoidMap.get(a)!.add(b);
    avoidMap.get(b)!.add(a);
  }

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
  const softCreditWarning = settings.maxCreditsWarning ?? 26;
  const estimatedSemesters = Math.max(
    crit.length,
    Math.ceil(pending.length / maxCourses),
    Math.ceil(totalPendingCredits / Math.max(16, maxCredits)),
    1
  );
  const targetDiff =
    config.targetDifficultyPerSemester != null
      ? Math.max(2, config.targetDifficultyPerSemester)
      : Math.max(10, Math.round((totalPendingDiff / estimatedSemesters) * 2) / 2);

  const periodOrderWeight =
    config.respectRecommendedOrder === 'high'
      ? 14
      : config.respectRecommendedOrder === 'medium'
        ? 4
        : 1;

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
    // Progress ratio across remaining timeline: 0 = immediate next semester, 1 = final semesters
    const progressRatio =
      estimatedSemesters <= 1 ? 0 : Math.min(1, s / Math.max(1, estimatedSemesters - 1));

    // Dynamic per-semester difficulty target & course cap based on workloadCurve (internship taper)
    let semTargetDiff = targetDiff;
    let semMaxCourses = maxCourses;
    if (config.workloadCurve === 'front_loaded') {
      const mult = 1.18 - 0.36 * progressRatio; // +18% early -> -18% late
      semTargetDiff = Math.max(4, Math.round(targetDiff * mult * 2) / 2);
      if (progressRatio >= 0.65 && maxCourses >= 4) {
        semMaxCourses = Math.max(2, maxCourses - 1);
      }
    } else if (config.workloadCurve === 'strong_front_loaded') {
      const mult = 1.35 - 0.7 * progressRatio; // +35% early -> -35% late
      semTargetDiff = Math.max(3, Math.round(targetDiff * mult * 2) / 2);
      if (progressRatio >= 0.7) {
        semMaxCourses = Math.max(2, maxCourses - 2);
      } else if (progressRatio >= 0.45 && maxCourses >= 4) {
        semMaxCourses = Math.max(2, maxCourses - 1);
      }
    }

    const frontLoadDiffBias =
      config.workloadCurve === 'strong_front_loaded'
        ? 30
        : config.workloadCurve === 'front_loaded'
          ? 14
          : 0;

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

    const urgencyScore = (c: Course): number => {
      const depth = crit.depthByCode.get(c.code) ?? 1;
      const unlockCount = unlocks.get(c.code) ?? 0;
      let score = -c.recommendedPeriod * periodOrderWeight;

      if (config.prioritizeCriticalPath) {
        score += depth * 120 + unlockCount * 8;
      } else {
        score += unlockCount * 4;
      }

      if (config.lowPriorityNoUnlock && unlockCount === 0) {
        score -= 180;
      }
      return score;
    };

    const chosen: Course[] = [];
    const chosenCodes = new Set<string>();
    let currentAssignments = new Map<string, ClassOffer>();
    let semCredits = 0;
    let semDiff = 0;

    const pool = [...eligible].sort((a, b) => urgencyScore(b) - urgencyScore(a));

    const getEffectiveDiffForCourse = (
      c: Course,
      assignmentMap: Map<string, ClassOffer>
    ): number => {
      const off = assignmentMap.get(c.code);
      return off ? getEffectiveOfferDifficulty(off, difficultyByCourse) : c.difficulty;
    };

    const computeBundleEffectiveDiff = (
      allCourses: Course[],
      assignmentMap: Map<string, ClassOffer>
    ): number => {
      const raw = allCourses.reduce(
        (sum, c) => sum + getEffectiveDiffForCourse(c, assignmentMap),
        0
      );
      return Math.round(raw * 10) / 10;
    };

    const violatesAvoidPairs = (nextList: Course[]): boolean => {
      for (let i = 0; i < nextList.length; i++) {
        const forbidden = avoidMap.get(nextList[i].code);
        if (!forbidden) continue;
        for (let j = i + 1; j < nextList.length; j++) {
          if (forbidden.has(nextList[j].code)) return true;
        }
      }
      return false;
    };

    const tryAddWithCoreqs = (
      candidate: Course,
      strictSoftRules: boolean,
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
      if (chosen.length + bundle.length > semMaxCourses) return false;
      if (chosen.length > 0 && semCredits + addCredits > maxCredits) return false;

      const nextChosen = [...chosen, ...bundle];

      // Explicit "avoid taking together" pairs
      if (strictSoftRules && chosen.length > 0 && violatesAvoidPairs(nextChosen)) {
        return false;
      }

      let nextAssignments = currentAssignments;
      if (respectSchedules && enforceScheduleCheck) {
        const solved = findConflictFreeAssignment(
          nextChosen.map((x) => x.code),
          activeOffersByCourse,
          difficultyByCourse,
          config.dayCondensationBias
        );
        if (!solved) return false;
        nextAssignments = solved;
      }

      // Max hard courses check (evaluated on actual offer difficulty!)
      if (
        strictSoftRules &&
        chosen.length > 0 &&
        config.maxHardCoursesPerSemester != null
      ) {
        const hardCount = nextChosen.filter(
          (c) => getEffectiveDiffForCourse(c, nextAssignments) >= config.hardCourseThreshold
        ).length;
        if (hardCount > config.maxHardCoursesPerSemester) {
          return false;
        }
      }

      // Target ★ difficulty cap (dynamically tapered by workloadCurve)
      const nextDiff = computeBundleEffectiveDiff(nextChosen, nextAssignments);
      const diffSlack = config.targetDifficultyPerSemester != null ? 0.5 : 1.5;
      if (strictSoftRules && chosen.length > 0 && nextDiff > semTargetDiff + diffSlack) {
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

    // Pass 1: schedule urgent/critical courses first (if prioritizeCriticalPath is enabled)
    if (config.prioritizeCriticalPath) {
      const unlockingPool = config.lowPriorityNoUnlock
        ? pool.filter((c) => (unlocks.get(c.code) ?? 0) > 0)
        : pool;
      if (unlockingPool.length > 0) {
        const maxDepthNow = Math.max(
          ...unlockingPool.map((c) => crit.depthByCode.get(c.code) ?? 1)
        );
        for (const c of unlockingPool) {
          if ((crit.depthByCode.get(c.code) ?? 1) >= maxDepthNow && maxDepthNow >= 2) {
            tryAddWithCoreqs(c, true, true);
          }
        }
      }
    }

    // Pass 2: fill remaining capacity balancing difficulty ★, hard-course cap, avoidPairs, and priority
    let progress = true;
    while (progress && chosen.length < semMaxCourses) {
      progress = false;
      const available = pool.filter((c) => !chosenCodes.has(c.code));
      if (available.length === 0) break;

      const remainingDiffBudget = Math.max(0.5, semTargetDiff - semDiff);
      const hardAlready = chosen.filter(
        (c) => getEffectiveDiffForCourse(c, currentAssignments) >= config.hardCourseThreshold
      ).length;

      // Current weekdays occupied by already-assigned offers in this semester
      const occupiedDays = new Set<DayOfWeek>();
      if (respectSchedules && config.dayCondensationBias !== 'none') {
        for (const off of currentAssignments.values()) {
          for (const sl of off.slots) occupiedDays.add(sl.day);
        }
      }
      const condensationWeight =
        config.dayCondensationBias === 'strong'
          ? 48
          : config.dayCondensationBias === 'moderate'
            ? 20
            : 0;

      const minAddedDaysFor = (code: string): number => {
        if (condensationWeight === 0 || occupiedDays.size === 0) return 0;
        const offers = activeOffersByCourse.get(code);
        if (!offers || offers.length === 0) return 0;
        let bestAdded = Number.POSITIVE_INFINITY;
        for (const off of offers) {
          const newDays = new Set<DayOfWeek>();
          for (const sl of off.slots) {
            if (!occupiedDays.has(sl.day)) newDays.add(sl.day);
          }
          if (newDays.size < bestAdded) bestAdded = newDays.size;
        }
        return Number.isFinite(bestAdded) ? bestAdded : 0;
      };

      available.sort((a, b) => {
        const diffA = getMinCourseDiff(a);
        const diffB = getMinCourseDiff(b);
        const softHardPenaltyA =
          hardAlready >= (config.maxHardCoursesPerSemester ?? 2) &&
          diffA >= config.hardCourseThreshold
            ? 80
            : 0;
        const softHardPenaltyB =
          hardAlready >= (config.maxHardCoursesPerSemester ?? 2) &&
          diffB >= config.hardCourseThreshold
            ? 80
            : 0;
        // Credits warning (e.g. > 26 cr) is only a mild tie-breaker; difficulty ★ & course count dominate
        const softCreditPenaltyA = semCredits + a.credits.total > softCreditWarning ? 6 : 0;
        const softCreditPenaltyB = semCredits + b.credits.total > softCreditWarning ? 6 : 0;
        const dayPenaltyA = minAddedDaysFor(a.code) * condensationWeight;
        const dayPenaltyB = minAddedDaysFor(b.code) * condensationWeight;
        const penaltyA =
          softHardPenaltyA +
          softCreditPenaltyA +
          dayPenaltyA +
          Math.abs(diffA - Math.min(3.5, remainingDiffBudget)) * 12;
        const penaltyB =
          softHardPenaltyB +
          softCreditPenaltyB +
          dayPenaltyB +
          Math.abs(diffB - Math.min(3.5, remainingDiffBudget)) * 12;
        // Front-load curve: boost harder courses early (progressRatio ~ 0) and lighter courses late (progressRatio ~ 1)
        const curveBoostA = (1 - 2 * progressRatio) * diffA * frontLoadDiffBias;
        const curveBoostB = (1 - 2 * progressRatio) * diffB * frontLoadDiffBias;

        const scoreA = urgencyScore(a) * 0.45 + curveBoostA - penaltyA;
        const scoreB = urgencyScore(b) * 0.45 + curveBoostB - penaltyB;
        return scoreB - scoreA;
      });

      for (const cand of available) {
        if (tryAddWithCoreqs(cand, true, true)) {
          progress = true;
          break;
        }
      }
    }

    // Fallback: guarantee forward progress if semester is still empty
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
    effectiveTargetDifficulty: targetDiff,
    resolvedConfig: config,
  };
}
