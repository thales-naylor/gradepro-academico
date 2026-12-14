import type { BlockedSlot, ClassOffer, DayOfWeek, DifficultyLevel, TimeSlot } from '../types';
import { DAY_ORDER, formatDuration, formatMinutes } from './semesterUtils';

export function slotsOverlap(
  a: Pick<TimeSlot, 'day' | 'startMinutes' | 'endMinutes'>,
  b: Pick<TimeSlot, 'day' | 'startMinutes' | 'endMinutes'>
): boolean {
  return a.day === b.day && a.startMinutes < b.endMinutes && b.startMinutes < a.endMinutes;
}

export function offersConflict(a: ClassOffer, b: ClassOffer): boolean {
  for (const sa of a.slots) {
    for (const sb of b.slots) {
      if (slotsOverlap(sa, sb)) return true;
    }
  }
  return false;
}

export function offerConflictsWithBlocked(
  offer: ClassOffer,
  blockedSlots: BlockedSlot[]
): boolean {
  for (const sa of offer.slots) {
    for (const blk of blockedSlots) {
      if (slotsOverlap(sa, blk)) return true;
    }
  }
  return false;
}

/**
 * Returns all blocked slots effective for a given termCode:
 * - Global blocks that apply to all terms (termCodes empty/undefined) or include termCode
 * - Legacy per-semester blockedSlots (if any), deduplicated by id
 */
export function getEffectiveBlockedSlotsForTerm(
  termCode: string,
  globalBlockedSlots: BlockedSlot[] = [],
  semesterBlockedSlots: BlockedSlot[] = []
): BlockedSlot[] {
  const result: BlockedSlot[] = [];
  const seen = new Set<string>();

  for (const b of globalBlockedSlots) {
    const applies =
      !b.termCodes || b.termCodes.length === 0 || b.termCodes.includes(termCode);
    if (!applies) continue;
    if (seen.has(b.id)) continue;
    seen.add(b.id);
    result.push(b);
  }

  for (const b of semesterBlockedSlots) {
    if (seen.has(b.id)) continue;
    seen.add(b.id);
    result.push(b);
  }

  return result;
}

/**
 * Returns the effective difficulty for a class offer:
 * uses offer.difficultyOverride (per-class/professor) if set,
 * otherwise falls back to the general course difficulty (default 3).
 */
export function getEffectiveOfferDifficulty(
  offer: ClassOffer,
  difficultyByCourse?: Map<string, number>
): number {
  if (
    typeof offer.difficultyOverride === 'number' &&
    Number.isFinite(offer.difficultyOverride)
  ) {
    return offer.difficultyOverride;
  }
  return difficultyByCourse?.get(offer.courseCode) ?? 3;
}

function roundOneDecimal(n: number): number {
  return Math.round(n * 10) / 10;
}

function formatStarsCompact(n: number): string {
  const r = roundOneDecimal(n);
  return Number.isInteger(r) ? String(r) : r.toFixed(1);
}

export interface ScheduleConflict {
  type: 'course_vs_course' | 'course_vs_blocked';
  day: DayOfWeek;
  overlapStart: number;
  overlapEnd: number;
  courseCodeA: string;
  offerNameA: string;
  slotIdA: string;
  courseCodeB?: string;
  offerNameB?: string;
  slotIdB?: string;
  blockedId?: string;
  blockedLabel?: string;
}

export interface ConflictDetectionResult {
  conflicts: ScheduleConflict[];
  conflictingSlotIds: Set<string>;
  conflictingBlockedIds: Set<string>;
}

export function detectScheduleConflicts(
  selectedOffers: { courseCode: string; offer: ClassOffer }[],
  blockedSlots: BlockedSlot[]
): ConflictDetectionResult {
  const conflicts: ScheduleConflict[] = [];
  const conflictingSlotIds = new Set<string>();
  const conflictingBlockedIds = new Set<string>();

  for (let i = 0; i < selectedOffers.length; i++) {
    const a = selectedOffers[i];
    // vs blocked
    for (const sa of a.offer.slots) {
      for (const blk of blockedSlots) {
        if (slotsOverlap(sa, blk)) {
          conflictingSlotIds.add(sa.id);
          conflictingBlockedIds.add(blk.id);
          conflicts.push({
            type: 'course_vs_blocked',
            day: sa.day,
            overlapStart: Math.max(sa.startMinutes, blk.startMinutes),
            overlapEnd: Math.min(sa.endMinutes, blk.endMinutes),
            courseCodeA: a.courseCode,
            offerNameA: a.offer.name,
            slotIdA: sa.id,
            blockedId: blk.id,
            blockedLabel: blk.label,
          });
        }
      }
    }

    // vs other offers
    for (let j = i + 1; j < selectedOffers.length; j++) {
      const b = selectedOffers[j];
      for (const sa of a.offer.slots) {
        for (const sb of b.offer.slots) {
          if (slotsOverlap(sa, sb)) {
            conflictingSlotIds.add(sa.id);
            conflictingSlotIds.add(sb.id);
            conflicts.push({
              type: 'course_vs_course',
              day: sa.day,
              overlapStart: Math.max(sa.startMinutes, sb.startMinutes),
              overlapEnd: Math.min(sa.endMinutes, sb.endMinutes),
              courseCodeA: a.courseCode,
              offerNameA: a.offer.name,
              slotIdA: sa.id,
              courseCodeB: b.courseCode,
              offerNameB: b.offer.name,
              slotIdB: sb.id,
            });
          }
        }
      }
    }
  }

  return { conflicts, conflictingSlotIds, conflictingBlockedIds };
}

export interface ScheduleMetrics {
  courseCount: number;
  daysCount: number;
  gapMinutes: number;
  totalClassMinutes: number;
  totalDifficulty: number;
  averageDifficulty: number;
  hardCoursesCount: number;
}

export function computeScheduleMetrics(
  offers: ClassOffer[],
  difficultyByCourse?: Map<string, number>
): ScheduleMetrics {
  const slotsByDay = new Map<DayOfWeek, TimeSlot[]>();
  let totalClassMinutes = 0;
  let totalDifficultyRaw = 0;
  let hardCoursesCount = 0;

  for (const offer of offers) {
    const diff = getEffectiveOfferDifficulty(offer, difficultyByCourse);
    totalDifficultyRaw += diff;
    if (diff >= 4) hardCoursesCount++;

    for (const slot of offer.slots) {
      totalClassMinutes += Math.max(0, slot.endMinutes - slot.startMinutes);
      if (!slotsByDay.has(slot.day)) slotsByDay.set(slot.day, []);
      slotsByDay.get(slot.day)!.push(slot);
    }
  }

  const totalDifficulty = roundOneDecimal(totalDifficultyRaw);
  const averageDifficulty =
    offers.length > 0 ? roundOneDecimal(totalDifficultyRaw / offers.length) : 0;

  let gapMinutes = 0;
  for (const day of DAY_ORDER) {
    const daySlots = slotsByDay.get(day);
    if (!daySlots || daySlots.length <= 1) continue;
    const sorted = [...daySlots].sort((a, b) => a.startMinutes - b.startMinutes);
    let maxEnd = sorted[0].endMinutes;
    for (let i = 1; i < sorted.length; i++) {
      if (sorted[i].startMinutes > maxEnd) {
        gapMinutes += sorted[i].startMinutes - maxEnd;
      }
      if (sorted[i].endMinutes > maxEnd) {
        maxEnd = sorted[i].endMinutes;
      }
    }
  }

  return {
    courseCount: offers.length,
    daysCount: slotsByDay.size,
    gapMinutes,
    totalClassMinutes,
    totalDifficulty,
    averageDifficulty,
    hardCoursesCount,
  };
}

export type CandidatePriority = 'required' | 'optional';

export interface SolverCandidate {
  courseCode: string;
  priority: CandidatePriority;
  difficulty?: DifficultyLevel;
}

export interface SolverPreferences {
  respectBlockedSlots: boolean;
  minimizeGaps: boolean;
  minimizeDays: boolean;
  mode: 'zero_conflicts' | 'max_courses';
  maxResults?: number;
  balanceDifficulty?: boolean;
  maxHardCourses?: number | null;
  maxTotalDifficulty?: number | null;
  targetMaxCourses?: number | null;
  sortByDifficulty?: boolean;
}

export interface SolverInput {
  candidates: SolverCandidate[];
  classOffers: ClassOffer[];
  blockedSlots: BlockedSlot[];
  preferences: SolverPreferences;
}

export interface SolverAssignment {
  courseCode: string;
  offer: ClassOffer;
}

export interface SolverSolution {
  id: string;
  assignments: SolverAssignment[];
  droppedCourses: string[];
  metrics: ScheduleMetrics;
  score: number;
  explanation: string;
}

export interface BottleneckInfo {
  courseCode: string;
  reason: string;
  conflictCount: number;
}

export interface SolverResult {
  solutions: SolverSolution[];
  bottlenecks: BottleneckInfo[];
  statesExplored: number;
  truncated: boolean;
}

function scoreSolution(
  assignments: SolverAssignment[],
  requiredSet: Set<string>,
  difficultyByCourse: Map<string, number>,
  preferences: SolverPreferences
): { score: number; metrics: ScheduleMetrics } {
  const offers = assignments.map((a) => a.offer);
  const metrics = computeScheduleMetrics(offers, difficultyByCourse);

  let requiredFitted = 0;
  let optionalFitted = 0;
  for (const a of assignments) {
    if (requiredSet.has(a.courseCode)) requiredFitted++;
    else optionalFitted++;
  }

  // Primary: fit all required courses, then maximize total courses (especially required)
  let score = requiredFitted * 100_000 + optionalFitted * 10_000;

  // Secondary: minimize days & minimize idle gaps
  if (preferences.minimizeDays) {
    score -= metrics.daysCount * 400;
  } else {
    score -= metrics.daysCount * 20;
  }

  if (preferences.minimizeGaps) {
    score -= Math.round(metrics.gapMinutes * 3);
  } else {
    score -= Math.round(metrics.gapMinutes * 0.2);
  }

  return { score, metrics };
}

function compareSolutions(
  a: SolverSolution,
  b: SolverSolution,
  requiredSet: Set<string>,
  sortByDifficulty: boolean
): number {
  const reqA = a.assignments.filter((x) => requiredSet.has(x.courseCode)).length;
  const reqB = b.assignments.filter((x) => requiredSet.has(x.courseCode)).length;
  if (reqA !== reqB) return reqB - reqA;

  const optA = a.assignments.length - reqA;
  const optB = b.assignments.length - reqB;
  if (optA !== optB) return optB - optA;

  if (sortByDifficulty) {
    if (a.metrics.averageDifficulty !== b.metrics.averageDifficulty) {
      return a.metrics.averageDifficulty - b.metrics.averageDifficulty;
    }
    if (a.metrics.totalDifficulty !== b.metrics.totalDifficulty) {
      return a.metrics.totalDifficulty - b.metrics.totalDifficulty;
    }
    if (a.metrics.hardCoursesCount !== b.metrics.hardCoursesCount) {
      return a.metrics.hardCoursesCount - b.metrics.hardCoursesCount;
    }
    return b.score - a.score;
  }

  if (b.score !== a.score) return b.score - a.score;
  return a.metrics.averageDifficulty - b.metrics.averageDifficulty;
}

function buildExplanation(metrics: ScheduleMetrics, droppedCount: number): string {
  const parts: string[] = [];
  parts.push(`${metrics.courseCount} ${metrics.courseCount === 1 ? 'matéria' : 'matérias'}`);
  parts.push(
    `média ${metrics.averageDifficulty.toFixed(1)}★ (${formatStarsCompact(metrics.totalDifficulty)}★)`
  );
  parts.push(`${metrics.daysCount} ${metrics.daysCount === 1 ? 'dia' : 'dias'}`);
  parts.push(
    metrics.gapMinutes === 0 ? 'sem janelas' : `${formatDuration(metrics.gapMinutes)} de janela`
  );
  parts.push('0 choques');
  if (droppedCount > 0) {
    parts.push(`${droppedCount} fora`);
  }
  return parts.join(' · ');
}

function analyzeBottlenecks(
  candidates: SolverCandidate[],
  offersByCourse: Map<string, ClassOffer[]>,
  filteredOffersByCourse: Map<string, ClassOffer[]>,
  blockedSlots: BlockedSlot[],
  respectBlocked: boolean,
  solutions: SolverSolution[]
): BottleneckInfo[] {
  const bottlenecks: BottleneckInfo[] = [];

  for (const cand of candidates) {
    const rawOffers = offersByCourse.get(cand.courseCode) ?? [];
    if (rawOffers.length === 0) {
      bottlenecks.push({
        courseCode: cand.courseCode,
        reason: 'Nenhuma turma ativa cadastrada para esta disciplina.',
        conflictCount: 99,
      });
      continue;
    }

    const validOffers = filteredOffersByCourse.get(cand.courseCode) ?? [];
    if (respectBlocked && validOffers.length === 0 && blockedSlots.length > 0) {
      bottlenecks.push({
        courseCode: cand.courseCode,
        reason: 'Todas as turmas ativas colidem com seus horários bloqueados.',
        conflictCount: rawOffers.length,
      });
      continue;
    }

    // Count pairwise conflicts against all other candidates' valid offers
    let conflictCount = 0;
    const conflictingWith = new Set<string>();
    for (const other of candidates) {
      if (other.courseCode === cand.courseCode) continue;
      const otherOffers = filteredOffersByCourse.get(other.courseCode) ?? [];
      if (otherOffers.length === 0) continue;

      const allPairsCollide = validOffers.every((vo) =>
        otherOffers.every((oo) => offersConflict(vo, oo))
      );
      if (allPairsCollide) {
        conflictCount++;
        conflictingWith.add(other.courseCode);
      }
    }

    const frequentlyDropped =
      solutions.length > 0 &&
      solutions.every((sol) => sol.droppedCourses.includes(cand.courseCode));

    if (conflictCount > 0 || frequentlyDropped) {
      const peers = Array.from(conflictingWith).slice(0, 3).join(', ');
      bottlenecks.push({
        courseCode: cand.courseCode,
        reason:
          conflictCount > 0
            ? `Choque inevitável com: ${peers}${conflictingWith.size > 3 ? '...' : ''}.`
            : 'Ficou fora das combinações ótimas por limitação de encaixe com outras turmas.',
        conflictCount: Math.max(conflictCount, frequentlyDropped ? 1 : 0),
      });
    }
  }

  return bottlenecks.sort((a, b) => b.conflictCount - a.conflictCount);
}

export function solveSchedules(input: SolverInput): SolverResult {
  const { candidates, classOffers, blockedSlots, preferences } = input;
  const maxResults = preferences.maxResults ?? 25;
  const sortByDifficulty = preferences.sortByDifficulty ?? true;
  const maxStatesExplored = 60_000;

  const difficultyByCourse = new Map<string, number>();
  for (const cand of candidates) {
    difficultyByCourse.set(cand.courseCode, cand.difficulty ?? 3);
  }

  const offersByCourse = new Map<string, ClassOffer[]>();
  const filteredOffersByCourse = new Map<string, ClassOffer[]>();

  for (const cand of candidates) {
    const active = classOffers.filter(
      (o) => o.courseCode === cand.courseCode && o.active && o.slots.length > 0
    );
    offersByCourse.set(cand.courseCode, active);

    const valid = preferences.respectBlockedSlots
      ? active.filter((o) => !offerConflictsWithBlocked(o, blockedSlots))
      : active;

    // Sort offers easiest-first so branch-and-bound visits easier professors/classes first
    const sortedValid = [...valid].sort(
      (a, b) =>
        getEffectiveOfferDifficulty(a, difficultyByCourse) -
        getEffectiveOfferDifficulty(b, difficultyByCourse)
    );
    filteredOffersByCourse.set(cand.courseCode, sortedValid);
  }

  const requiredSet = new Set(
    candidates.filter((c) => c.priority === 'required').map((c) => c.courseCode)
  );

  // Order candidates using MRV: required first, then fewest valid offers, then easiest first
  const ordered = [...candidates].sort((a, b) => {
    if (a.priority !== b.priority) {
      return a.priority === 'required' ? -1 : 1;
    }
    const lenA = filteredOffersByCourse.get(a.courseCode)?.length ?? 0;
    const lenB = filteredOffersByCourse.get(b.courseCode)?.length ?? 0;
    if (lenA !== lenB) return lenA - lenB;
    return (a.difficulty ?? 3) - (b.difficulty ?? 3);
  });

  // Quick infeasibility check for zero_conflicts when a required course has 0 valid offers
  const hasMissingRequiredOffer = ordered.some(
    (c) =>
      c.priority === 'required' &&
      (filteredOffersByCourse.get(c.courseCode)?.length ?? 0) === 0
  );

  if (preferences.mode === 'zero_conflicts' && hasMissingRequiredOffer) {
    return {
      solutions: [],
      bottlenecks: analyzeBottlenecks(
        candidates,
        offersByCourse,
        filteredOffersByCourse,
        blockedSlots,
        preferences.respectBlockedSlots,
        []
      ),
      statesExplored: 1,
      truncated: false,
    };
  }

  // Precompute suffix upper bounds for branch-and-bound pruning
  const suffixMaxRequired: number[] = new Array(ordered.length + 1).fill(0);
  const suffixMaxOptional: number[] = new Array(ordered.length + 1).fill(0);
  for (let i = ordered.length - 1; i >= 0; i--) {
    const hasOffers = (filteredOffersByCourse.get(ordered[i].courseCode)?.length ?? 0) > 0 ? 1 : 0;
    suffixMaxRequired[i] =
      suffixMaxRequired[i + 1] + (ordered[i].priority === 'required' ? hasOffers : 0);
    suffixMaxOptional[i] =
      suffixMaxOptional[i + 1] + (ordered[i].priority === 'optional' ? hasOffers : 0);
  }

  // Precompute offer-to-offer compatibility bit/set for fast conflict checks
  const conflictMap = new Map<string, Set<string>>();
  const allValidOffers = ordered.flatMap(
    (c) => filteredOffersByCourse.get(c.courseCode) ?? []
  );
  for (let i = 0; i < allValidOffers.length; i++) {
    const a = allValidOffers[i];
    if (!conflictMap.has(a.id)) conflictMap.set(a.id, new Set());
    for (let j = i + 1; j < allValidOffers.length; j++) {
      const b = allValidOffers[j];
      if (!conflictMap.has(b.id)) conflictMap.set(b.id, new Set());
      if (offersConflict(a, b)) {
        conflictMap.get(a.id)!.add(b.id);
        conflictMap.get(b.id)!.add(a.id);
      }
    }
  }

  let statesExplored = 0;
  let truncated = false;
  let bestRequiredCount = 0;

  const collected: SolverSolution[] = [];
  const currentAssignments: SolverAssignment[] = [];
  const currentDropped: string[] = [];

  function recordSolution() {
    if (currentAssignments.length === 0) return;
    const { score, metrics } = scoreSolution(
      currentAssignments,
      requiredSet,
      difficultyByCourse,
      preferences
    );
    const reqFitted = currentAssignments.filter((a) =>
      requiredSet.has(a.courseCode)
    ).length;

    if (reqFitted > bestRequiredCount) bestRequiredCount = reqFitted;

    collected.push({
      id: `sol-${collected.length + 1}`,
      assignments: currentAssignments.map((a) => ({ ...a })),
      droppedCourses: [...currentDropped],
      metrics,
      score,
      explanation: buildExplanation(metrics, currentDropped.length),
    });

    // Keep top bounded buffer sorted with the active ranking strategy
    if (collected.length > maxResults * 6) {
      collected.sort((a, b) => compareSolutions(a, b, requiredSet, sortByDifficulty));
      collected.length = maxResults * 3;
    }
  }

  function backtrack(
    idx: number,
    reqCount: number,
    optCount: number,
    currentTotalDiff: number,
    currentHardCount: number
  ) {
    if (statesExplored >= maxStatesExplored) {
      truncated = true;
      return;
    }
    statesExplored++;

    // Branch-and-bound pruning on required count
    if (reqCount + suffixMaxRequired[idx] < bestRequiredCount) {
      return;
    }

    if (idx === ordered.length) {
      recordSolution();
      return;
    }

    const cand = ordered[idx];
    const offers = filteredOffersByCourse.get(cand.courseCode) ?? [];

    const underCourseCap =
      preferences.targetMaxCourses == null ||
      currentAssignments.length < preferences.targetMaxCourses;

    const enforceBalanceForCand =
      Boolean(preferences.balanceDifficulty) &&
      (cand.priority === 'optional' || preferences.mode === 'max_courses');

    // Try each non-conflicting offer if constraints permit (evaluated per-offer to honor difficultyOverride!)
    if (underCourseCap) {
      for (const offer of offers) {
        const offerDiff = getEffectiveOfferDifficulty(offer, difficultyByCourse);

        const exceedsHardCap =
          enforceBalanceForCand &&
          preferences.maxHardCourses != null &&
          offerDiff >= 4 &&
          currentHardCount + 1 > preferences.maxHardCourses;

        const exceedsTotalDiffCap =
          enforceBalanceForCand &&
          preferences.maxTotalDifficulty != null &&
          roundOneDecimal(currentTotalDiff + offerDiff) > preferences.maxTotalDifficulty;

        if (exceedsHardCap || exceedsTotalDiffCap) continue;

        const conflictsWithOffer = conflictMap.get(offer.id);
        let hasCollision = false;
        if (conflictsWithOffer) {
          for (const chosen of currentAssignments) {
            if (conflictsWithOffer.has(chosen.offer.id)) {
              hasCollision = true;
              break;
            }
          }
        }
        if (hasCollision) continue;

        currentAssignments.push({ courseCode: cand.courseCode, offer });
        backtrack(
          idx + 1,
          reqCount + (cand.priority === 'required' ? 1 : 0),
          optCount + (cand.priority === 'optional' ? 1 : 0),
          roundOneDecimal(currentTotalDiff + offerDiff),
          currentHardCount + (offerDiff >= 4 ? 1 : 0)
        );
        currentAssignments.pop();

        if (truncated) return;
      }
    }

    // Can we skip this course?
    const canSkip =
      cand.priority === 'optional' || preferences.mode === 'max_courses';
    if (canSkip) {
      currentDropped.push(cand.courseCode);
      backtrack(idx + 1, reqCount, optCount, currentTotalDiff, currentHardCount);
      currentDropped.pop();
    }
  }

  backtrack(0, 0, 0, 0, 0);

  // Deduplicate by exact assignment set & sort by priority + difficulty/score
  const seenKeys = new Set<string>();
  const sorted = collected
    .sort((a, b) => compareSolutions(a, b, requiredSet, sortByDifficulty))
    .filter((sol) => {
      const key = sol.assignments
        .map((a) => `${a.courseCode}:${a.offer.id}`)
        .sort()
        .join('|');
      if (seenKeys.has(key)) return false;
      seenKeys.add(key);
      return true;
    })
    .slice(0, maxResults)
    .map((sol, idx) => ({ ...sol, id: `sol-${idx + 1}` }));

  // In max_courses mode, filter out strictly inferior partial solutions if full required count was achieved
  const maxCoursesCount =
    sorted.length > 0 ? Math.max(...sorted.map((s) => s.assignments.length)) : 0;
  const finalSolutions =
    preferences.mode === 'max_courses' && sorted.length > 0
      ? sorted.filter(
          (s) =>
            s.assignments.filter((a) => requiredSet.has(a.courseCode)).length ===
              bestRequiredCount && s.assignments.length >= Math.max(1, maxCoursesCount - 1)
        )
      : sorted;

  const needsBottlenecks =
    finalSolutions.length === 0 ||
    finalSolutions.some((s) => s.droppedCourses.length > 0);

  const bottlenecks = needsBottlenecks
    ? analyzeBottlenecks(
        candidates,
        offersByCourse,
        filteredOffersByCourse,
        blockedSlots,
        preferences.respectBlockedSlots,
        finalSolutions
      )
    : [];

  return {
    solutions: finalSolutions,
    bottlenecks,
    statesExplored,
    truncated,
  };
}

export function formatSlotSummary(slot: TimeSlot): string {
  return `${slot.day} ${formatMinutes(slot.startMinutes)}–${formatMinutes(slot.endMinutes)}`;
}
