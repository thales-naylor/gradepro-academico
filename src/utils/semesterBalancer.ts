import type { AppSettings, Course, PlannedSemester, Scenario } from '../types';
import { computeCriticalPath, getUnlockCounts } from './dependencyGraph';
import { nextTermCode, uid } from './semesterUtils';

export interface AutoBalanceOptions {
  maxCreditsPerSemester?: number;
  maxCoursesPerSemester?: number;
  targetDifficultyPerSemester?: number;
  scenarioName?: string;
}

export interface AutoBalanceResult {
  scenario: Scenario;
  scheduledCount: number;
  unscheduledCodes: string[];
  semesterDifficultyTotals: number[];
}

/**
 * Generates a balanced multi-semester scenario for all pending courses:
 * - Strictly respects prerequisites, corequisites, and minCreditsRequired.
 * - Prioritizes critical-path / high-unlock courses so graduation isn't delayed.
 * - Balances total ★ difficulty across semesters by mixing heavy & lighter courses.
 */
export function generateBalancedScenario(
  courses: Course[],
  settings: AppSettings,
  options?: AutoBalanceOptions
): AutoBalanceResult {
  const pending = courses.filter((c) => c.status === 'pendente');
  const maxCredits = options?.maxCreditsPerSemester ?? settings.maxCreditsWarning;
  const maxCourses = options?.maxCoursesPerSemester ?? 6;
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
    };
  }

  const byCode = new Map(courses.map((c) => [c.code, c]));
  const crit = computeCriticalPath(courses);
  const unlocks = getUnlockCounts(courses);

  const totalPendingDiff = pending.reduce((sum, c) => sum + c.difficulty, 0);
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

  let term = firstTerm;
  let periodNum = settings.currentPeriod + 1;
  const maxSemestersGuard = 20;

  for (let s = 0; s < maxSemestersGuard && remaining.size > 0; s++) {
    // Eligible courses whose strict prerequisites & credit minimums are met
    const isPrereqMet = (c: Course): boolean => {
      const prereqsOk = c.prerequisites.every((p) => !byCode.has(p) || completed.has(p));
      const creditsOk = !c.minCreditsRequired || creditsAccum >= c.minCreditsRequired;
      return prereqsOk && creditsOk;
    };

    const eligible = Array.from(remaining)
      .map((code) => byCode.get(code)!)
      .filter((c) => {
        if (!isPrereqMet(c)) return false;
        // Corequisites must either already be done OR also have their prereqs met so they can co-schedule
        return c.corequisites.every((co) => {
          const coCourse = byCode.get(co);
          if (!coCourse || completed.has(co)) return true;
          return isPrereqMet(coCourse);
        });
      });

    if (eligible.length === 0) break;

    // Sort eligible by urgency: critical-path depth desc, unlock count desc, recommendedPeriod asc
    const urgencyScore = (c: Course) =>
      (crit.depthByCode.get(c.code) ?? 1) * 100 +
      (unlocks.get(c.code) ?? 0) * 5 -
      c.recommendedPeriod * 2;

    const chosen: Course[] = [];
    const chosenCodes = new Set<string>();
    let semCredits = 0;
    let semDiff = 0;

    const pool = [...eligible].sort((a, b) => urgencyScore(b) - urgencyScore(a));

    const tryAddWithCoreqs = (candidate: Course, strictDiffLimit: boolean): boolean => {
      if (chosenCodes.has(candidate.code)) return false;

      // Gather candidate + any uncompleted/unchosen corequisites
      const bundle: Course[] = [candidate];
      for (const coCode of candidate.corequisites) {
        if (!completed.has(coCode) && !chosenCodes.has(coCode)) {
          const co = byCode.get(coCode);
          if (co && remaining.has(coCode)) bundle.push(co);
        }
      }

      const addCredits = bundle.reduce((sum, x) => sum + x.credits.total, 0);
      const addDiff = bundle.reduce((sum, x) => sum + x.difficulty, 0);

      if (chosen.length + bundle.length > maxCourses) return false;
      if (chosen.length > 0 && semCredits + addCredits > maxCredits) return false;
      if (strictDiffLimit && chosen.length > 0 && semDiff + addDiff > targetDiff + 1.5) {
        return false;
      }

      for (const item of bundle) {
        chosen.push(item);
        chosenCodes.add(item.code);
      }
      semCredits += addCredits;
      semDiff = Math.round((semDiff + addDiff) * 10) / 10;
      return true;
    };

    // Pass 1: schedule urgent/critical courses first
    const maxDepthNow = Math.max(...pool.map((c) => crit.depthByCode.get(c.code) ?? 1));
    for (const c of pool) {
      if ((crit.depthByCode.get(c.code) ?? 1) >= maxDepthNow && maxDepthNow >= 2) {
        tryAddWithCoreqs(c, true);
      }
    }

    // Pass 2: fill remaining capacity choosing the course that keeps difficulty closest to target
    // (alternating lighter/heavier courses instead of dumping all 5★ in one semester)
    let progress = true;
    while (progress && chosen.length < maxCourses) {
      progress = false;
      const available = pool.filter((c) => !chosenCodes.has(c.code));
      if (available.length === 0) break;

      const remainingDiffBudget = Math.max(0.5, targetDiff - semDiff);
      const hardAlready = chosen.filter((c) => c.difficulty >= 4).length;

      // Rank candidates balancing urgency + staying close to difficulty budget (and avoiding 3+ hard courses)
      available.sort((a, b) => {
        const penaltyA =
          (hardAlready >= 2 && a.difficulty >= 4 ? 50 : 0) +
          Math.abs(a.difficulty - Math.min(3.5, remainingDiffBudget)) * 12;
        const penaltyB =
          (hardAlready >= 2 && b.difficulty >= 4 ? 50 : 0) +
          Math.abs(b.difficulty - Math.min(3.5, remainingDiffBudget)) * 12;
        const scoreA = urgencyScore(a) * 0.35 - penaltyA;
        const scoreB = urgencyScore(b) * 0.35 - penaltyB;
        return scoreB - scoreA;
      });

      for (const cand of available) {
        if (tryAddWithCoreqs(cand, true)) {
          progress = true;
          break;
        }
      }
    }

    // Fallback: if nothing fit due to strict credit/diff cap on an empty semester, take the most urgent item
    if (chosen.length === 0) {
      tryAddWithCoreqs(pool[0], false);
    }

    if (chosen.length === 0) break;

    semesters.push({
      id: uid('sem-bal'),
      termCode: term,
      periodNumber: periodNum,
      label: `${term} (${periodNum}º Período)`,
      selectedCourses: chosen.map((c) => ({ courseCode: c.code, classOfferId: null })),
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
  };
}
