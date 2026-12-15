import type {
  AppSettings,
  AutoBalanceConfig,
  BlockedSlot,
  ClassOffer,
  Course,
  DayCondensationBias,
  DayOfWeek,
  PlannedSemester,
  Scenario,
} from '../types';
import { computeCriticalPath, getUnlockCounts } from './dependencyGraph';
import { resolveCoursesForBalancing } from './electives';
import {
  computeScheduleMetrics,
  getEffectiveBlockedSlotsForTerm,
  getEffectiveOfferDifficulty,
  offerConflictsWithBlocked,
  offersConflict,
} from './scheduleSolver';
import { nextTermCode, uid } from './semesterUtils';

export type AutoBalanceScopeMode =
  | 'respect_pinned'
  | 'from_semester'
  | 'selected_semesters'
  | 'scratch';

export interface AutoBalanceOptions extends Partial<AutoBalanceConfig> {
  scenarioName?: string;
  classOffers?: ClassOffer[];
  blockedSlots?: BlockedSlot[];
  /** Course standard duration in periods (used to compute default jubilamento = 2 * totalPeriods) */
  catalogTotalPeriods?: number;
  /** Existing scenario to preserve locked semesters & pinned courses from */
  baseScenario?: Scenario;
  /** How to scope the auto-balance against baseScenario (default: 'respect_pinned' when baseScenario is given, else 'scratch') */
  scopeMode?: AutoBalanceScopeMode;
  /** Used with scopeMode === 'from_semester': semesters before this index stay untouched */
  startFromSemesterIndex?: number;
  /** Used with scopeMode === 'selected_semesters': only these semester IDs are rebalanced */
  selectedSemesterIds?: string[];
}

export interface JubilamentoInfo {
  maxCoursePeriods: number;
  remainingSemesters: number;
  deadlineTermCode: string;
}

export interface PlanGraduationImpact {
  minimumSemesters: number;
  minimumTermCode: string | null;
  projectedSemesters: number;
  projectedTermCode: string | null;
  delaySemesters: number;
  /** Pending courses currently unscheduled in the scenario (not yet placed in any semester) */
  unscheduledPendingCount: number;
  /** Critical-path courses eligible in the first planned semester that were skipped */
  skippedCriticalCodes: string[];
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
  /** Soft rules that had to be relaxed in order to hit targetGraduationTerm or jubilamento */
  relaxedRules: string[];
  /** Whether targetGraduationTerm / jubilamento deadline was successfully met */
  metTargetGraduation: boolean;
  /** Whether the resulting plan exceeds the jubilamento period ceiling */
  exceedsJubilamento: boolean;
}

export interface GraduationOption {
  termCode: string;
  semestersCount: number;
  isMinimum: boolean;
  isJubilamento?: boolean;
}

/**
 * Computes the jubilamento ceiling:
 * defaults to 2 * catalogTotalPeriods (e.g., 20 periods for a 10-period degree),
 * editable via settings.maxCoursePeriods.
 */
export function getJubilamentoInfo(
  settings: AppSettings,
  catalogTotalPeriods = 10
): JubilamentoInfo {
  const defaultMax = Math.max(2, (catalogTotalPeriods || 10) * 2);
  const maxCoursePeriods = Math.max(
    settings.currentPeriod + 1,
    settings.maxCoursePeriods ?? defaultMax
  );
  const remainingSemesters = Math.max(1, maxCoursePeriods - settings.currentPeriod);
  let term = nextTermCode(settings.currentSemesterLabel);
  for (let i = 1; i < remainingSemesters; i++) {
    term = nextTermCode(term);
  }
  return {
    maxCoursePeriods,
    remainingSemesters,
    deadlineTermCode: term,
  };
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
    respectSchedules: true,
    respectBlockedSlots: saved.respectBlockedSlots ?? true,
    dayCondensationBias: saved.dayCondensationBias ?? 'moderate',
    workloadCurve: saved.workloadCurve ?? 'balanced',
    targetGraduationTerm:
      saved.targetGraduationTerm === undefined ? null : saved.targetGraduationTerm,
  };
}

/**
 * Computes the theoretical minimum number of future semesters needed to finish all
 * pending courses, based strictly on pending prerequisite chains and the institutional credit cap.
 */
export function computeMinFutureSemesters(
  courses: Course[],
  maxCreditsPerSemester = 32,
  requiredElectivesCount?: number
): number {
  const activeCourses = resolveCoursesForBalancing(courses, requiredElectivesCount);
  const pending = activeCourses.filter((c) => c.status === 'pendente');
  if (pending.length === 0) return 0;

  const pendingOnlyCrit = computeCriticalPath(pending);
  const totalPendingCredits = pending.reduce((sum, c) => sum + c.credits.total, 0);
  const minByCredits =
    maxCreditsPerSemester > 0
      ? Math.ceil(totalPendingCredits / Math.max(8, maxCreditsPerSemester))
      : 1;

  return Math.max(pendingOnlyCrit.length, minByCredits, 1);
}

/**
 * Builds selectable maximum graduation terms starting from the minimum feasible term
 * up to the jubilamento ceiling (default 2 * catalogTotalPeriods).
 */
export function getAvailableGraduationTargets(
  courses: Course[],
  settings: AppSettings,
  maxCreditsPerSemester?: number,
  extraOptions = 8,
  catalogTotalPeriods = 10
): GraduationOption[] {
  const cap = maxCreditsPerSemester ?? settings.maxCreditsLimit ?? 32;
  const minSems = computeMinFutureSemesters(
    courses,
    cap,
    settings.requiredElectivesCount
  );
  if (minSems <= 0) return [];

  const jub = getJubilamentoInfo(settings, catalogTotalPeriods);
  const maxSelectable = Math.max(
    minSems,
    Math.min(jub.remainingSemesters, minSems + extraOptions)
  );

  const options: GraduationOption[] = [];
  let term = nextTermCode(settings.currentSemesterLabel);
  for (let i = 1; i <= maxSelectable; i++) {
    if (i >= minSems) {
      options.push({
        termCode: term,
        semestersCount: i,
        isMinimum: i === minSems,
        isJubilamento: i === jub.remainingSemesters,
      });
    }
    term = nextTermCode(term);
  }
  return options;
}

/**
 * Counts how many future semesters lie from nextTermCode(currentSemesterLabel) to targetTermCode (inclusive).
 * Returns null if targetTermCode is invalid or before the first future term.
 */
export function countSemestersUntilTerm(
  currentSemesterLabel: string,
  targetTermCode: string
): number | null {
  const clean = targetTermCode.trim();
  if (!clean) return null;
  let term = nextTermCode(currentSemesterLabel);
  for (let i = 1; i <= 24; i++) {
    if (term === clean) return i;
    term = nextTermCode(term);
  }
  return null;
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
  dayCondensationBias: DayCondensationBias = 'moderate',
  blockedSlots: BlockedSlot[] = [],
  fixedOffersByCourse?: Map<string, ClassOffer>
): Map<string, ClassOffer> | null {
  const getCandidatesFor = (code: string): ClassOffer[] => {
    const fixed = fixedOffersByCourse?.get(code);
    if (fixed) return [fixed];
    return activeOffersByCourse.get(code) ?? [];
  };

  const withOffers = courseCodes
    .filter((code) => getCandidatesFor(code).length > 0)
    .sort((a, b) => getCandidatesFor(a).length - getCandidatesFor(b).length);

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
    const isFixed = Boolean(fixedOffersByCourse?.has(code));
    const offers = getCandidatesFor(code);

    for (const offer of offers) {
      if (!isFixed && blockedSlots.length > 0 && offerConflictsWithBlocked(offer, blockedSlots)) {
        continue;
      }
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

interface SingleRunOptions {
  courses: Course[];
  settings: AppSettings;
  config: AutoBalanceConfig;
  classOffers: ClassOffer[];
  blockedSlots: BlockedSlot[];
  scenarioName: string;
  baseScenario?: Scenario;
  scopeMode: AutoBalanceScopeMode;
  startFromSemesterIndex?: number;
  selectedSemesterIds?: string[];
  forcedTargetSemesters?: number | null;
  ignoreDifficultyCap?: boolean;
}

function runSingleBalancePass(params: SingleRunOptions): Omit<
  AutoBalanceResult,
  'relaxedRules' | 'metTargetGraduation' | 'exceedsJubilamento'
> {
  const {
    courses,
    settings,
    config,
    classOffers,
    blockedSlots,
    scenarioName,
    baseScenario,
    scopeMode,
    startFromSemesterIndex = 0,
    selectedSemesterIds = [],
    forcedTargetSemesters,
    ignoreDifficultyCap = false,
  } = params;

  const pending = courses.filter((c) => c.status === 'pendente');
  const maxCredits =
    config.maxCreditsPerSemester > 0 ? Math.max(4, config.maxCreditsPerSemester) : Number.POSITIVE_INFINITY;
  const maxCourses = Math.max(1, config.maxCoursesPerSemester);
  const respectSchedules = classOffers.length > 0;
  const firstTerm = nextTermCode(settings.currentSemesterLabel);

  if (pending.length === 0) {
    return {
      scenario: {
        id: uid('scenario-bal'),
        name: scenarioName,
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
  const offersById = new Map(classOffers.map((o) => [o.id, o]));
  const difficultyByCourse = new Map(courses.map((c) => [c.code, c.difficulty]));

  const useBase = Boolean(baseScenario) && scopeMode !== 'scratch';
  const baseSemesters = useBase && baseScenario ? baseScenario.semesters : [];
  const selectedSemIdSet = new Set(selectedSemesterIds);

  const isSemesterFullyLocked = (idx: number): boolean => {
    const baseSem = baseSemesters[idx];
    if (!baseSem) return false;
    if (scopeMode === 'from_semester') {
      return idx < startFromSemesterIndex || Boolean(baseSem.locked);
    }
    if (scopeMode === 'selected_semesters') {
      return !selectedSemIdSet.has(baseSem.id) || Boolean(baseSem.locked);
    }
    return Boolean(baseSem.locked);
  };

  // Reserve courses that are explicitly locked or pinned in a specific semester index
  // so earlier semesters never steal/duplicate them.
  const reservedSemesterByCourse = new Map<string, number>();
  for (let i = 0; i < baseSemesters.length; i++) {
    const sem = baseSemesters[i];
    const locked = isSemesterFullyLocked(i);
    for (const sel of sem.selectedCourses) {
      if (locked || sel.pinned) {
        if (!reservedSemesterByCourse.has(sel.courseCode)) {
          reservedSemesterByCourse.set(sel.courseCode, i);
        }
      }
    }
  }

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
  const pendingCrit = computeCriticalPath(pending);
  const unlocks = getUnlockCounts(courses);

  const totalPendingDiff = pending.reduce((sum, c) => sum + getMinCourseDiff(c), 0);
  const totalPendingCredits = pending.reduce((sum, c) => sum + c.credits.total, 0);
  const softCreditWarning = settings.maxCreditsWarning ?? 26;

  const naturalEstimatedSemesters = Math.max(
    pendingCrit.length,
    Math.ceil(pending.length / maxCourses),
    Math.ceil(totalPendingCredits / Math.max(16, maxCredits)),
    1
  );
  const estimatedSemesters =
    forcedTargetSemesters && forcedTargetSemesters > 0
      ? forcedTargetSemesters
      : naturalEstimatedSemesters;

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
  const maxSemestersGuard =
    scopeMode === 'selected_semesters' && baseSemesters.length > 0
      ? baseSemesters.length
      : 24;

  for (
    let s = 0;
    s < maxSemestersGuard &&
    (remaining.size > 0 || s < baseSemesters.length);
    s++
  ) {
    const baseSem = baseSemesters[s];
    if (baseSem) {
      term = baseSem.termCode;
      periodNum = baseSem.periodNumber;
    }

    // Fully locked or out-of-scope semester: preserve untouched!
    if (baseSem && isSemesterFullyLocked(s)) {
      const preservedCourses = baseSem.selectedCourses.map((sel) => ({ ...sel }));
      let lockedDiff = 0;
      for (const sel of preservedCourses) {
        const c = byCode.get(sel.courseCode);
        const off = sel.classOfferId ? offersById.get(sel.classOfferId) : undefined;
        if (off) assignedOffersCount++;
        lockedDiff += off
          ? getEffectiveOfferDifficulty(off, difficultyByCourse)
          : c?.difficulty ?? 3;
        if (remaining.has(sel.courseCode)) {
          remaining.delete(sel.courseCode);
          completed.add(sel.courseCode);
          if (c) creditsAccum += c.credits.total;
        }
      }
      semesters.push({
        ...baseSem,
        selectedCourses: preservedCourses,
        blockedSlots: baseSem.blockedSlots.map((b) => ({ ...b })),
      });
      semesterDifficultyTotals.push(Math.round(lockedDiff * 10) / 10);
      term = nextTermCode(term);
      periodNum++;
      continue;
    }

    if (remaining.size === 0 && !baseSem) break;

    const progressRatio =
      estimatedSemesters <= 1 ? 0 : Math.min(1, s / Math.max(1, estimatedSemesters - 1));

    // When forcing a tight graduation target, dynamically calculate remaining avg needed
    const remainingSemestersBudget =
      forcedTargetSemesters && forcedTargetSemesters > s
        ? forcedTargetSemesters - s
        : null;

    let semTargetDiff = targetDiff;
    let semMaxCourses = maxCourses;
    if (remainingSemestersBudget != null) {
      const remDiff = Array.from(remaining).reduce(
        (acc, code) => acc + getMinCourseDiff(byCode.get(code)!),
        0
      );
      const neededAvgDiff = Math.ceil((remDiff / remainingSemestersBudget) * 2) / 2;
      semTargetDiff = Math.max(semTargetDiff, neededAvgDiff);
      const neededAvgCourses = Math.ceil(remaining.size / remainingSemestersBudget);
      semMaxCourses = Math.max(semMaxCourses, neededAvgCourses);
    }

    if (config.workloadCurve === 'front_loaded') {
      const mult = 1.18 - 0.36 * progressRatio;
      semTargetDiff = Math.max(4, Math.round(semTargetDiff * mult * 2) / 2);
      if (progressRatio >= 0.65 && semMaxCourses >= 4 && !remainingSemestersBudget) {
        semMaxCourses = Math.max(2, semMaxCourses - 1);
      }
    } else if (config.workloadCurve === 'strong_front_loaded') {
      const mult = 1.35 - 0.7 * progressRatio;
      semTargetDiff = Math.max(3, Math.round(semTargetDiff * mult * 2) / 2);
      if (!remainingSemestersBudget) {
        if (progressRatio >= 0.7) {
          semMaxCourses = Math.max(2, semMaxCourses - 2);
        } else if (progressRatio >= 0.45 && semMaxCourses >= 4) {
          semMaxCourses = Math.max(2, semMaxCourses - 1);
        }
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
        const reservedIdx = reservedSemesterByCourse.get(c.code);
        if (reservedIdx !== undefined && reservedIdx > s) return false;
        if (!isPrereqMet(c)) return false;
        return c.corequisites.every((co) => {
          const coCourse = byCode.get(co);
          if (!coCourse || completed.has(co)) return true;
          const coReservedIdx = reservedSemesterByCourse.get(co);
          if (coReservedIdx !== undefined && coReservedIdx > s) return false;
          return isPrereqMet(coCourse);
        });
      });

    const chosen: Course[] = [];
    const chosenCodes = new Set<string>();
    const pinnedCodesInSem = new Set<string>();
    const fixedOffersByCourse = new Map<string, ClassOffer>();
    let currentAssignments = new Map<string, ClassOffer>();
    let semCredits = 0;
    let semDiff = 0;

    // Pre-seed courses pinned by the user into this semester
    if (baseSem) {
      for (const sel of baseSem.selectedCourses) {
        if (!sel.pinned) continue;
        const c = byCode.get(sel.courseCode);
        if (!c || chosenCodes.has(c.code)) continue;
        if (!remaining.has(c.code) && c.status !== 'pendente') continue;
        chosen.push(c);
        chosenCodes.add(c.code);
        pinnedCodesInSem.add(c.code);
        semCredits += c.credits.total;
        const fixedOff = sel.classOfferId ? offersById.get(sel.classOfferId) : undefined;
        if (fixedOff) {
          fixedOffersByCourse.set(c.code, fixedOff);
          currentAssignments.set(c.code, fixedOff);
        }
      }
      if (chosen.length > 0) {
        const rawPinnedDiff = chosen.reduce((sum, c) => {
          const off = currentAssignments.get(c.code);
          return sum + (off ? getEffectiveOfferDifficulty(off, difficultyByCourse) : c.difficulty);
        }, 0);
        semDiff = Math.round(rawPinnedDiff * 10) / 10;
      }
    }

    if (eligible.length === 0 && chosen.length === 0) {
      if (baseSem) {
        semesters.push({
          ...baseSem,
          selectedCourses: [],
          blockedSlots: baseSem.blockedSlots.map((b) => ({ ...b })),
        });
        semesterDifficultyTotals.push(0);
        term = nextTermCode(term);
        periodNum++;
        continue;
      }
      break;
    }

    const urgencyScore = (c: Course): number => {
      const depth = crit.depthByCode.get(c.code) ?? 1;
      const unlockCount = unlocks.get(c.code) ?? 0;
      let score = -c.recommendedPeriod * periodOrderWeight;

      if (config.prioritizeCriticalPath || forcedTargetSemesters != null) {
        score += depth * 120 + unlockCount * 8;
      } else {
        score += unlockCount * 4;
      }

      if (config.lowPriorityNoUnlock && unlockCount === 0) {
        score -= 180;
      }
      return score;
    };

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

    const termBlocked =
      respectSchedules && config.respectBlockedSlots && (blockedSlots.length > 0 || (baseSem?.blockedSlots.length ?? 0) > 0)
        ? getEffectiveBlockedSlotsForTerm(term, blockedSlots, baseSem?.blockedSlots ?? [])
        : [];

    // Ensure pinned courses without a fixed offer also get assigned conflict-free offers when possible
    if (respectSchedules && chosen.length > 0) {
      const solvedPinned = findConflictFreeAssignment(
        chosen.map((x) => x.code),
        activeOffersByCourse,
        difficultyByCourse,
        config.dayCondensationBias,
        termBlocked,
        fixedOffersByCourse
      );
      if (solvedPinned) {
        currentAssignments = solvedPinned;
        semDiff = computeBundleEffectiveDiff(chosen, currentAssignments);
      }
    }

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

      if (strictSoftRules && chosen.length > 0 && violatesAvoidPairs(nextChosen)) {
        return false;
      }

      let nextAssignments = currentAssignments;
      if (respectSchedules && enforceScheduleCheck) {
        const solved = findConflictFreeAssignment(
          nextChosen.map((x) => x.code),
          activeOffersByCourse,
          difficultyByCourse,
          config.dayCondensationBias,
          termBlocked,
          fixedOffersByCourse
        );
        if (!solved) return false;
        nextAssignments = solved;
      }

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

      const nextDiff = computeBundleEffectiveDiff(nextChosen, nextAssignments);
      const diffSlack = config.targetDifficultyPerSemester != null ? 0.5 : 1.5;
      if (
        !ignoreDifficultyCap &&
        strictSoftRules &&
        chosen.length > 0 &&
        nextDiff > semTargetDiff + diffSlack
      ) {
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

    // Pass 1: schedule urgent/critical courses first
    if (config.prioritizeCriticalPath || forcedTargetSemesters != null) {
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

    // Pass 2: fill remaining capacity
    let progress = true;
    while (progress && chosen.length < semMaxCourses) {
      progress = false;
      const available = pool.filter((c) => !chosenCodes.has(c.code));
      if (available.length === 0) break;

      const remainingDiffBudget = Math.max(0.5, semTargetDiff - semDiff);
      const hardAlready = chosen.filter(
        (c) => getEffectiveDiffForCourse(c, currentAssignments) >= config.hardCourseThreshold
      ).length;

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
          if (termBlocked.length > 0 && offerConflictsWithBlocked(off, termBlocked)) {
            continue;
          }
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
          config.maxHardCoursesPerSemester != null &&
          hardAlready >= config.maxHardCoursesPerSemester &&
          diffA >= config.hardCourseThreshold
            ? 80
            : 0;
        const softHardPenaltyB =
          config.maxHardCoursesPerSemester != null &&
          hardAlready >= config.maxHardCoursesPerSemester &&
          diffB >= config.hardCourseThreshold
            ? 80
            : 0;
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

    if (chosen.length === 0 && pool.length > 0) {
      // First try every candidate with full schedule + blocked-slot check
      for (const cand of pool) {
        if (tryAddWithCoreqs(cand, false, true)) break;
      }
      // If nothing fits an empty semester only because of personal blocked slots,
      // try placing a single course respecting course-vs-course schedules (never creating class clashes)
      if (chosen.length === 0) {
        if (respectSchedules && termBlocked.length > 0) {
          for (const cand of pool) {
            const bundle: Course[] = [cand];
            for (const coCode of cand.corequisites) {
              if (!completed.has(coCode)) {
                const co = byCode.get(coCode);
                if (co && remaining.has(coCode)) bundle.push(co);
              }
            }
            const solvedNoBlocks = findConflictFreeAssignment(
              bundle.map((x) => x.code),
              activeOffersByCourse,
              difficultyByCourse,
              config.dayCondensationBias,
              [],
              fixedOffersByCourse
            );
            if (solvedNoBlocks) {
              for (const item of bundle) {
                chosen.push(item);
                chosenCodes.add(item.code);
                semCredits += item.credits.total;
              }
              currentAssignments = solvedNoBlocks;
              semDiff = computeBundleEffectiveDiff(chosen, currentAssignments);
              break;
            }
          }
        }
        // Final anti-infinite-loop guard (e.g. mandatory coreqs with no compatible offer pair):
        // place without assigning clashing offers
        if (chosen.length === 0) {
          tryAddWithCoreqs(pool[0], false, false);
        }
      }
    }

    if (chosen.length === 0 && !baseSem) break;

    const selectedCourses = chosen.map((c) => {
      const assigned = currentAssignments.get(c.code) ?? fixedOffersByCourse.get(c.code);
      if (assigned) assignedOffersCount++;
      const isPinned = pinnedCodesInSem.has(c.code);
      return {
        courseCode: c.code,
        classOfferId: assigned?.id ?? null,
        ...(isPinned ? { pinned: true } : {}),
      };
    });

    semesters.push({
      id: baseSem?.id ?? uid('sem-bal'),
      termCode: term,
      periodNumber: periodNum,
      label: baseSem?.label ?? `${term} (${periodNum}º Período)`,
      selectedCourses,
      blockedSlots: baseSem ? baseSem.blockedSlots.map((b) => ({ ...b })) : [],
      ...(baseSem?.locked ? { locked: true } : {}),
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

  // Automatically remove trailing empty unlocked semesters (e.g. when shortening graduation
  // from 2030.2 to 2029.2 against an existing scenario).
  if (scopeMode !== 'selected_semesters') {
    while (
      semesters.length > 1 &&
      semesters[semesters.length - 1].selectedCourses.length === 0 &&
      !semesters[semesters.length - 1].locked
    ) {
      semesters.pop();
      semesterDifficultyTotals.pop();
    }
  }

  return {
    scenario: {
      id: uid('scenario-bal'),
      name: scenarioName,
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

/**
 * Generates a balanced multi-semester scenario for all pending courses.
 * When `targetGraduationTerm` is set, progressively relaxes soft constraints
 * (difficulty cap, max hard courses, max courses, avoid-pairs, and finally schedule clashes
 * if unavoidable) so the requested graduation term is achieved whenever mathematically feasible.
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
    // Class schedule conflict avoidance is an unbreakable hard constraint in the auto-balancer
    respectSchedules: true,
    respectBlockedSlots: options?.respectBlockedSlots ?? baseConfig.respectBlockedSlots,
    dayCondensationBias: options?.dayCondensationBias ?? baseConfig.dayCondensationBias,
    workloadCurve: options?.workloadCurve ?? baseConfig.workloadCurve,
    targetGraduationTerm:
      options?.targetGraduationTerm !== undefined
        ? options.targetGraduationTerm
        : baseConfig.targetGraduationTerm,
  };

  const classOffers = options?.classOffers ?? [];
  const blockedSlots = options?.blockedSlots ?? settings.blockedSlots ?? [];
  const scenarioName = options?.scenarioName ?? 'Plano Auto-Balanceado';
  const baseScenario = options?.baseScenario;
  const scopeMode: AutoBalanceScopeMode =
    options?.scopeMode ?? (baseScenario ? 'respect_pinned' : 'scratch');
  const startFromSemesterIndex = options?.startFromSemesterIndex ?? 0;
  const selectedSemesterIds = options?.selectedSemesterIds ?? [];

  // Exclude unselected catalog electives (except auto-picking up to requiredElectivesCount)
  // and deduplicate generic elective slots when real electives were already chosen.
  const activeOfferCourseSet = new Set(
    classOffers.filter((o) => o.active && o.slots.length > 0).map((o) => o.courseCode)
  );
  const effectiveCourses = resolveCoursesForBalancing(
    courses,
    settings.requiredElectivesCount,
    activeOfferCourseSet
  );

  const jubInfo = getJubilamentoInfo(settings, options?.catalogTotalPeriods ?? 10);
  const requestedMaxSemesters =
    config.targetGraduationTerm === 'minimum'
      ? Math.max(1, computeMinFutureSemesters(effectiveCourses, config.maxCreditsPerSemester))
      : config.targetGraduationTerm
        ? countSemestersUntilTerm(settings.currentSemesterLabel, config.targetGraduationTerm)
        : null;

  // Target graduation acts STRICTLY as an UPPER BOUND (maximum desired deadline),
  // also bounded by the jubilamento ceiling. If respecting all user rules naturally
  // finishes EARLIER, we keep the earlier completion and never stretch it!
  const effectiveMaxSemesters =
    requestedMaxSemesters != null
      ? Math.min(requestedMaxSemesters, jubInfo.remainingSemesters)
      : jubInfo.remainingSemesters;

  const countNonEmptySemesters = (s: Scenario): number => {
    let last = 0;
    s.semesters.forEach((sem, i) => {
      if (sem.selectedCourses.length > 0) last = i + 1;
    });
    return last;
  };

  // Attempt 0: Strict user preferences, NEVER artificially stretched to a later deadline!
  const firstRun = runSingleBalancePass({
    courses: effectiveCourses,
    settings,
    config,
    classOffers,
    blockedSlots,
    scenarioName,
    baseScenario,
    scopeMode,
    startFromSemesterIndex,
    selectedSemesterIds,
    forcedTargetSemesters: null,
  });

  const firstLen = countNonEmptySemesters(firstRun.scenario);
  if (
    scopeMode === 'selected_semesters' ||
    (firstRun.unscheduledCodes.length === 0 && firstLen <= effectiveMaxSemesters)
  ) {
    return {
      ...firstRun,
      relaxedRules: [],
      metTargetGraduation: true,
      exceedsJubilamento: firstLen > jubInfo.remainingSemesters,
    };
  }

  // Only reached when strict rules exceed the chosen maximum deadline (or jubilamento):
  // progressively relax soft rules (difficulty cap, max hard courses, max courses, avoid-pairs,
  // personal blocked slots) — NEVER class-vs-class schedule conflicts!
  const stages: {
    label: string;
    patch: Partial<AutoBalanceConfig>;
    ignoreDifficultyCap?: boolean;
  }[] = [
    {
      label: 'meta de estrelas (★) e condensação de dias',
      patch: {
        targetDifficultyPerSemester: null,
        dayCondensationBias: 'none',
        prioritizeCriticalPath: true,
      },
      ignoreDifficultyCap: true,
    },
    {
      label: 'limite de matérias difíceis simultâneas e máx. de matérias/semestre',
      patch: {
        targetDifficultyPerSemester: null,
        dayCondensationBias: 'none',
        prioritizeCriticalPath: true,
        maxHardCoursesPerSemester: null,
        maxCoursesPerSemester: Math.max(config.maxCoursesPerSemester + 3, 10),
      },
      ignoreDifficultyCap: true,
    },
    {
      label: 'pares "não fazer juntas"',
      patch: {
        targetDifficultyPerSemester: null,
        dayCondensationBias: 'none',
        prioritizeCriticalPath: true,
        maxHardCoursesPerSemester: null,
        maxCoursesPerSemester: Math.max(config.maxCoursesPerSemester + 3, 10),
        avoidPairs: [],
      },
      ignoreDifficultyCap: true,
    },
    ...(config.respectBlockedSlots && blockedSlots.length > 0
      ? [
          {
            label: 'bloqueios pessoais de horário',
            patch: {
              targetDifficultyPerSemester: null,
              dayCondensationBias: 'none' as DayCondensationBias,
              prioritizeCriticalPath: true,
              maxHardCoursesPerSemester: null,
              maxCoursesPerSemester: Math.max(config.maxCoursesPerSemester + 3, 10),
              avoidPairs: [] as [string, string][],
              respectBlockedSlots: false,
            },
            ignoreDifficultyCap: true,
          },
        ]
      : []),
  ];

  let bestRun = firstRun;
  let bestLen = firstLen;
  let bestRelaxed: string[] = [];
  const accumulatedRelaxed: string[] = [];

  for (const stage of stages) {
    accumulatedRelaxed.push(stage.label);
    const relaxedConfig: AutoBalanceConfig = {
      ...config,
      ...stage.patch,
    };
    const attempt = runSingleBalancePass({
      courses: effectiveCourses,
      settings,
      config: relaxedConfig,
      classOffers,
      blockedSlots,
      scenarioName,
      baseScenario,
      scopeMode,
      startFromSemesterIndex,
      selectedSemesterIds,
      forcedTargetSemesters: effectiveMaxSemesters,
      ignoreDifficultyCap: stage.ignoreDifficultyCap,
    });

    const attemptLen = countNonEmptySemesters(attempt.scenario);
    if (
      attempt.unscheduledCodes.length <= bestRun.unscheduledCodes.length &&
      attemptLen < bestLen
    ) {
      bestRun = attempt;
      bestLen = attemptLen;
      bestRelaxed = [...accumulatedRelaxed];
    }

    if (
      attempt.unscheduledCodes.length === 0 &&
      attemptLen <= effectiveMaxSemesters
    ) {
      return {
        ...attempt,
        relaxedRules: [...accumulatedRelaxed],
        metTargetGraduation: true,
        exceedsJubilamento: attemptLen > jubInfo.remainingSemesters,
      };
    }
  }

  return {
    ...bestRun,
    relaxedRules: bestRelaxed,
    metTargetGraduation:
      bestRun.unscheduledCodes.length === 0 &&
      bestLen <= effectiveMaxSemesters,
    exceedsJubilamento: bestLen > jubInfo.remainingSemesters,
  };
}

/**
 * Evaluates whether the user's current planned/locked semesters delay graduation
 * compared to the theoretical minimum (based on prerequisites + institutional credit cap).
 * Even if the user has only filled 1–2 upcoming semesters, this simulates finishing the rest
 * as fast as possible to immediately warn if their near-term plan adds +1 or more semesters.
 */
export function evaluatePlanGraduationImpact(
  courses: Course[],
  scenario: Scenario,
  settings: AppSettings
): PlanGraduationImpact {
  const effectiveCourses = resolveCoursesForBalancing(
    courses,
    settings.requiredElectivesCount
  );
  const pending = effectiveCourses.filter((c) => c.status === 'pendente');
  const maxCap = settings.maxCreditsLimit ?? 32;

  if (pending.length === 0) {
    return {
      minimumSemesters: 0,
      minimumTermCode: settings.currentSemesterLabel,
      projectedSemesters: 0,
      projectedTermCode: settings.currentSemesterLabel,
      delaySemesters: 0,
      unscheduledPendingCount: 0,
      skippedCriticalCodes: [],
    };
  }

  const minimumSemesters = computeMinFutureSemesters(
    effectiveCourses,
    maxCap,
    settings.requiredElectivesCount
  );
  let minTerm = nextTermCode(settings.currentSemesterLabel);
  for (let i = 1; i < minimumSemesters; i++) {
    minTerm = nextTermCode(minTerm);
  }

  // Count how many pending courses are already placed in scenario
  const scheduledSet = new Set<string>();
  let lastNonEmptyIdx = -1;
  scenario.semesters.forEach((sem, idx) => {
    if (sem.selectedCourses.length > 0 || sem.locked) {
      lastNonEmptyIdx = idx;
    }
    for (const sel of sem.selectedCourses) {
      scheduledSet.add(sel.courseCode);
    }
  });
  const unscheduledPendingCount = pending.filter((c) => !scheduledSet.has(c.code)).length;

  // If the user hasn't placed any courses yet, projected === minimum
  if (lastNonEmptyIdx === -1) {
    return {
      minimumSemesters,
      minimumTermCode: minTerm,
      projectedSemesters: minimumSemesters,
      projectedTermCode: minTerm,
      delaySemesters: 0,
      unscheduledPendingCount,
      skippedCriticalCodes: [],
    };
  }

  // Freeze all semesters up through lastNonEmptyIdx (reflecting the user's actual choices so far)
  // and simulate finishing all remaining pending courses as fast as legally possible (prereqs + credit cap).
  const trimmedBase: Scenario = {
    ...scenario,
    semesters: scenario.semesters.slice(0, lastNonEmptyIdx + 1).map((s) => ({
      ...s,
      locked: true,
    })),
  };

  const fastCompletion = generateBalancedScenario(courses, settings, {
    baseScenario: trimmedBase,
    scopeMode: 'from_semester',
    startFromSemesterIndex: lastNonEmptyIdx + 1,
    maxCreditsPerSemester: maxCap,
    maxCoursesPerSemester: 12,
    targetDifficultyPerSemester: 999,
    maxHardCoursesPerSemester: null,
    avoidPairs: [],
    prioritizeCriticalPath: true,
    lowPriorityNoUnlock: false,
    respectSchedules: false,
    respectBlockedSlots: false,
    dayCondensationBias: 'none',
    workloadCurve: 'balanced',
    targetGraduationTerm: null,
  });

  // Find last non-empty semester in fastCompletion
  let projectedSemesters = 0;
  let projectedTermCode: string | null = minTerm;
  for (let i = 0; i < fastCompletion.scenario.semesters.length; i++) {
    if (fastCompletion.scenario.semesters[i].selectedCourses.length > 0) {
      projectedSemesters = i + 1;
      projectedTermCode = fastCompletion.scenario.semesters[i].termCode;
    }
  }
  projectedSemesters = Math.max(projectedSemesters, minimumSemesters);

  const delaySemesters = Math.max(0, projectedSemesters - minimumSemesters);

  // Identify critical-path courses eligible right now that were NOT included in the first semester
  const skippedCriticalCodes: string[] = [];
  if (delaySemesters > 0 && scenario.semesters[0]) {
    const completedNow = new Set(
      courses
        .filter((c) => c.status === 'concluida' || c.status === 'cursando')
        .map((c) => c.code)
    );
    const byCode = new Map(courses.map((c) => [c.code, c]));
    const firstSemCodes = new Set(
      scenario.semesters[0].selectedCourses.map((s) => s.courseCode)
    );
    const pendingCrit = computeCriticalPath(pending);
    for (const code of pendingCrit.criticalSet) {
      if (firstSemCodes.has(code)) continue;
      const c = byCode.get(code);
      if (!c) continue;
      const eligibleNow = c.prerequisites.every(
        (p) => !byCode.has(p) || completedNow.has(p)
      );
      if (eligibleNow) skippedCriticalCodes.push(code);
    }
  }

  return {
    minimumSemesters,
    minimumTermCode: minTerm,
    projectedSemesters,
    projectedTermCode,
    delaySemesters,
    unscheduledPendingCount,
    skippedCriticalCodes,
  };
}
