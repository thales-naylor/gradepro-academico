import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_CATALOG_ID,
  addCustomCatalog,
  createDefaultStateForCatalog,
  getAllCatalogs,
} from '../../data/catalogs';
import { createDefaultCourses, createDefaultState } from '../../data/defaultCurriculum';
import type { BlockedSlot, ClassOffer } from '../../types';
import {
  generateAiDossierMarkdown,
  generateBatchImportPrompt,
  generateDifficultyCalibrationPrompt,
  generateNewCourseAiPrompt,
  parseAiPlanImport,
  parseBatchCatalogImport,
  parseDifficultiesImport,
} from '../aiExportImport';
import { computeCreditSummary, validateScenarioTimeline } from '../dependencyGraph';
import { getFlowchartActiveCourses, resolveCoursesForBalancing } from '../electives';
import {
  computeScheduleMetrics,
  detectScheduleConflicts,
  getEffectiveBlockedSlotsForTerm,
  solveSchedules,
} from '../scheduleSolver';
import {
  computeMinFutureSemesters,
  computeRecommendedFutureSemesters,
  evaluatePlanGraduationImpact,
  generateBalancedScenario,
  getAvailableGraduationTargets,
  getGraduationTargetPlan,
  getJubilamentoInfo,
} from '../semesterBalancer';
import { clampDifficulty, loadAppState, saveAppState } from '../storage';

function createMemoryStorage() {
  const store = new Map<string, string>();
  return {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      store.set(k, v);
    },
    removeItem: (k: string) => {
      store.delete(k);
    },
    clear: () => {
      store.clear();
    },
  };
}

describe('half-star difficulty & per-class override', () => {
  it('clamps difficulty to 0.5–5.0 in 0.5 increments', () => {
    expect(clampDifficulty(0)).toBe(0.5);
    expect(clampDifficulty(0.5)).toBe(0.5);
    expect(clampDifficulty(2.4)).toBe(2.5);
    expect(clampDifficulty(3.75)).toBe(4);
    expect(clampDifficulty(4.5)).toBe(4.5);
    expect(clampDifficulty(6)).toBe(5);
    expect(clampDifficulty(undefined)).toBe(3);
  });

  it('prefers easier professor/class offer via difficultyOverride in scheduleSolver', () => {
    const hardProf: ClassOffer = {
      id: 'off-hard',
      courseCode: 'MAT1',
      name: 'Turma A',
      professor: 'Prof. Difícil',
      difficultyOverride: 4.5,
      active: true,
      slots: [{ id: 's1', day: 'SEG', startMinutes: 480, endMinutes: 600, type: 'Teórica' }],
    };
    const easyProf: ClassOffer = {
      id: 'off-easy',
      courseCode: 'MAT1',
      name: 'Turma B',
      professor: 'Prof. Tranquilo',
      difficultyOverride: 2.0,
      active: true,
      slots: [{ id: 's2', day: 'TER', startMinutes: 480, endMinutes: 600, type: 'Teórica' }],
    };

    const metrics = computeScheduleMetrics([hardProf, easyProf]);
    expect(metrics.totalDifficulty).toBe(6.5);
    expect(metrics.hardCoursesCount).toBe(1);

    const res = solveSchedules({
      candidates: [{ courseCode: 'MAT1', priority: 'required', difficulty: 3.5 }],
      classOffers: [hardProf, easyProf],
      blockedSlots: [],
      preferences: {
        respectBlockedSlots: true,
        minimizeGaps: true,
        minimizeDays: true,
        mode: 'zero_conflicts',
        sortByDifficulty: true,
      },
    });

    expect(res.solutions[0].assignments[0].offer.id).toBe('off-easy');
    expect(res.solutions[0].metrics.totalDifficulty).toBe(2);
    expect(res.solutions[1].assignments[0].offer.id).toBe('off-hard');
    expect(res.solutions[1].metrics.totalDifficulty).toBe(4.5);
  });
});

describe('multi-course catalog isolation & FIM240 prereq update', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', createMemoryStorage());
  });

  it('has updated FIM240 prerequisites without MAC238', () => {
    const courses = createDefaultCourses(true);
    const fim240 = courses.find((c) => c.code === 'FIM240');
    expect(fim240?.prerequisites).toEqual(['FIM230']);
  });

  it('keeps user profiles isolated across different course catalogs', () => {
    const customCat = {
      id: 'custom-cc-ufrj',
      name: 'Ciência da Computação',
      shortName: 'CC (UFRJ)',
      institution: 'UFRJ',
      totalPeriods: 8,
      courses: [
        {
          id: 'ICP101',
          code: 'ICP101',
          name: 'Computação I',
          recommendedPeriod: 1,
          credits: { total: 4, theory: 4, practice: 0 },
          category: 'obrigatoria' as const,
          prerequisites: [],
          corequisites: [],
          status: 'pendente' as const,
          difficulty: 2.5,
        },
      ],
      classOffers: [],
    };
    addCustomCatalog(customCat);
    expect(getAllCatalogs().some((c) => c.id === 'custom-cc-ufrj')).toBe(true);

    const eelState = createDefaultState(false);
    eelState.courses = eelState.courses.map((c) =>
      c.code === 'EEL410' ? { ...c, difficulty: 4.5 } : c
    );
    saveAppState(eelState);

    const ccState = createDefaultStateForCatalog('custom-cc-ufrj', false);
    ccState.courses[0].status = 'concluida';
    saveAppState(ccState);

    const reloadedEel = loadAppState(DEFAULT_CATALOG_ID);
    const reloadedCc = loadAppState('custom-cc-ufrj');

    expect(reloadedEel.courses.find((c) => c.code === 'EEL410')?.difficulty).toBe(4.5);
    expect(reloadedCc.courses).toHaveLength(1);
    expect(reloadedCc.courses[0].status).toBe('concluida');
  });
});

describe('AI dossier export, AI plan import, batch SIGA import & auto-balancer', () => {
  it('generates markdown dossier and imports AI JSON plan safely', () => {
    const state = createDefaultState(false);
    const md = generateAiDossierMarkdown(state, state.scenarios[0]);
    expect(md).toContain('# Dossiê Acadêmico — GradePro');
    expect(md).toContain('gradepro-ai-plan');
    expect(md).toContain('EEL410');

    const aiJson = `\`\`\`json
    {
      "format": "gradepro-ai-plan",
      "scenarioName": "Plano Gemini",
      "semesters": [
        {
          "termCode": "2027.1",
          "periodNumber": 5,
          "courses": [
            { "courseCode": "EEL410", "classOfferId": "mural-eel410-el1" },
            { "courseCode": "EEL580", "offerName": "Turma Única" }
          ]
        }
      ]
    }
    \`\`\``;

    const imported = parseAiPlanImport(aiJson, state);
    expect(imported.ok).toBe(true);
    if (imported.ok) {
      expect(imported.scenario.name).toBe('Plano Gemini');
      // Also confirms legacy "mural-eel410-el1" auto-maps to canonical "ufrj-2026-2-eel410-el1"
      expect(imported.scenario.semesters[0].selectedCourses).toEqual([
        { courseCode: 'EEL410', classOfferId: 'ufrj-2026-2-eel410-el1' },
        { courseCode: 'EEL580', classOfferId: 'ufrj-2026-2-eel580-unica' },
      ]);
    }
  });

  it('parses batch SIGA/AI catalog JSON with quick text schedules', () => {
    const batch = parseBatchCatalogImport(
      JSON.stringify({
        courses: [
          { code: 'MAT999', name: 'Cálculo Avançado', recommendedPeriod: 3, credits: [4, 4, 0], difficulty: 4.5 },
        ],
        classOffers: [
          {
            courseCode: 'MAT999',
            name: 'Turma A',
            professor: 'Prof. Gauss',
            difficultyOverride: 3.5,
            schedule: 'TER 10-12, QUI 10-12',
          },
        ],
      })
    );
    expect(batch.ok).toBe(true);
    if (batch.ok) {
      expect(batch.data.courses[0].difficulty).toBe(4.5);
      expect(batch.data.classOffers[0].difficultyOverride).toBe(3.5);
      expect(batch.data.classOffers[0].slots).toHaveLength(2);
    }
  });

  it('auto-balances all pending courses with zero dependency issues AND zero schedule conflicts', () => {
    const state = createDefaultState(false);
    const result = generateBalancedScenario(state.courses, state.settings, {
      classOffers: state.classOffers,
      respectSchedules: true,
    });
    expect(result.unscheduledCodes).toHaveLength(0);
    expect(result.scenario.semesters.length).toBeGreaterThan(0);
    expect(result.scheduleAware).toBe(true);
    expect(result.assignedOffersCount).toBeGreaterThan(0);

    const validation = validateScenarioTimeline(state.courses, result.scenario);
    expect(validation.totalIssues).toBe(0);

    const offersById = new Map(state.classOffers.map((o) => [o.id, o]));
    for (const sem of result.scenario.semesters) {
      const assigned = sem.selectedCourses
        .filter((s) => Boolean(s.classOfferId))
        .map((s) => ({ courseCode: s.courseCode, offer: offersById.get(s.classOfferId!)! }));
      const conflicts = detectScheduleConflicts(assigned, sem.blockedSlots);
      expect(conflicts.conflicts).toHaveLength(0);
    }
  });

  it('separates two clashing courses into different semesters when respectSchedules is enabled', () => {
    const state = createDefaultState(true);
    const twoCourses = state.courses.slice(0, 2).map((c) => ({
      ...c,
      prerequisites: [],
      corequisites: [],
      status: 'pendente' as const,
    }));
    const clashingOffers: ClassOffer[] = [
      {
        id: 'clash-1',
        courseCode: twoCourses[0].code,
        name: 'T1',
        active: true,
        slots: [{ id: 's1', day: 'SEG', startMinutes: 480, endMinutes: 600, type: 'Teórica' }],
      },
      {
        id: 'clash-2',
        courseCode: twoCourses[1].code,
        name: 'T1',
        active: true,
        slots: [{ id: 's2', day: 'SEG', startMinutes: 480, endMinutes: 600, type: 'Teórica' }],
      },
    ];

    const result = generateBalancedScenario(twoCourses, state.settings, {
      classOffers: clashingOffers,
      respectSchedules: true,
    });

    expect(result.scenario.semesters).toHaveLength(2);
    expect(result.scenario.semesters[0].selectedCourses).toHaveLength(1);
    expect(result.scenario.semesters[1].selectedCourses).toHaveLength(1);
    expect(result.assignedOffersCount).toBe(2);

    // Even when targetGraduationTerm is 'minimum' (1 sem) and respectSchedules: false is passed,
    // the auto-balancer MUST NEVER ignore class schedule conflicts!
    const forcedMin = generateBalancedScenario(twoCourses, state.settings, {
      classOffers: clashingOffers,
      respectSchedules: false,
      targetGraduationTerm: 'minimum',
    });
    expect(forcedMin.scenario.semesters).toHaveLength(2);
    expect(forcedMin.metTargetGraduation).toBe(false);
    expect(forcedMin.relaxedRules.join(' ')).not.toContain('choques de turma');
  });

  it('generates difficulty calibration prompt and imports course + offer difficulties', () => {
    const state = createDefaultState(false);
    const prompt = generateDifficultyCalibrationPrompt(state);
    expect(prompt).toContain('gradepro-difficulties');
    expect(prompt).toContain('EEL410');

    const imported = parseDifficultiesImport(
      `\`\`\`json
      {
        "format": "gradepro-difficulties",
        "difficulties": { "EEL410": 4.4, "EEL580": 2.5 },
        "offerDifficulties": { "mural-eel410-el1": 3.5 }
      }
      \`\`\``,
      state
    );
    expect(imported.ok).toBe(true);
    if (imported.ok) {
      expect(imported.courseDifficulties.EEL410).toBe(4.5);
      expect(imported.courseDifficulties.EEL580).toBe(2.5);
      expect(imported.offerDifficulties['ufrj-2026-2-eel410-el1']).toBe(3.5);
    }
  });

  it('honors custom auto-balance criteria: avoidPairs, maxHardCoursesPerSemester, and lowPriorityNoUnlock', () => {
    const state = createDefaultState(true);
    const customCourses = [
      {
        id: 'A',
        code: 'A',
        name: 'Pesada A (destrava C)',
        recommendedPeriod: 1,
        credits: { total: 4, theory: 4, practice: 0 },
        category: 'obrigatoria' as const,
        prerequisites: [],
        corequisites: [],
        status: 'pendente' as const,
        difficulty: 5,
      },
      {
        id: 'B',
        code: 'B',
        name: 'Pesada B (destrava D)',
        recommendedPeriod: 1,
        credits: { total: 4, theory: 4, practice: 0 },
        category: 'obrigatoria' as const,
        prerequisites: [],
        corequisites: [],
        status: 'pendente' as const,
        difficulty: 4.5,
      },
      {
        id: 'C',
        code: 'C',
        name: 'Dependente de A',
        recommendedPeriod: 2,
        credits: { total: 4, theory: 4, practice: 0 },
        category: 'obrigatoria' as const,
        prerequisites: ['A'],
        corequisites: [],
        status: 'pendente' as const,
        difficulty: 2,
      },
      {
        id: 'D',
        code: 'D',
        name: 'Dependente de B',
        recommendedPeriod: 2,
        credits: { total: 4, theory: 4, practice: 0 },
        category: 'obrigatoria' as const,
        prerequisites: ['B'],
        corequisites: [],
        status: 'pendente' as const,
        difficulty: 2,
      },
      {
        id: 'FREE',
        code: 'FREE',
        name: 'Matéria que não prende nada',
        recommendedPeriod: 1,
        credits: { total: 4, theory: 4, practice: 0 },
        category: 'livre' as const,
        prerequisites: [],
        corequisites: [],
        status: 'pendente' as const,
        difficulty: 2,
      },
    ];

    // 1. Avoid pair [A, B] + max 1 hard course >= 4.5★ -> A and B must NEVER be in the same semester
    const res = generateBalancedScenario(customCourses, state.settings, {
      maxCoursesPerSemester: 2,
      hardCourseThreshold: 4.5,
      maxHardCoursesPerSemester: 1,
      avoidPairs: [['A', 'B']],
      prioritizeCriticalPath: true,
      lowPriorityNoUnlock: true,
      respectSchedules: false,
    });

    for (const sem of res.scenario.semesters) {
      const codes = new Set(sem.selectedCourses.map((s) => s.courseCode));
      expect(codes.has('A') && codes.has('B')).toBe(false);
    }

    // 2. With maxCourses=1 and lowPriorityNoUnlock=true, A/B (unlocks > 0) must come before FREE (unlocks === 0)
    const resLowPrio = generateBalancedScenario(customCourses, state.settings, {
      maxCoursesPerSemester: 1,
      prioritizeCriticalPath: true,
      lowPriorityNoUnlock: true,
      respectSchedules: false,
    });
    expect(resLowPrio.scenario.semesters[0].selectedCourses[0].courseCode).not.toBe('FREE');

    // 3. AI dossier exports saved avoidPairs & hard-course preferences
    const stateWithPrefs = {
      ...state,
      settings: {
        ...state.settings,
        autoBalanceConfig: {
          maxHardCoursesPerSemester: 1,
          hardCourseThreshold: 4.5,
          avoidPairs: [['EEL410', 'EEL535']] as [string, string][],
          lowPriorityNoUnlock: true,
        },
      },
    };
    const dossier = generateAiDossierMarkdown(stateWithPrefs, stateWithPrefs.scenarios[0]);
    expect(dossier).toContain('EEL410');
    expect(dossier).toContain('EEL535');
    expect(dossier).toContain('Não cursar juntas no mesmo semestre');
  });

  it('prefers grouping courses onto the same weekdays when dayCondensationBias is strong', () => {
    const state = createDefaultState(true);
    const threeCourses = [
      {
        id: 'BASE',
        code: 'BASE',
        name: 'Matéria Base (TER/QUI)',
        recommendedPeriod: 1,
        credits: { total: 4, theory: 4, practice: 0 },
        category: 'obrigatoria' as const,
        prerequisites: [],
        corequisites: [],
        status: 'pendente' as const,
        difficulty: 3,
      },
      {
        id: 'SPREAD',
        code: 'SPREAD',
        name: 'Matéria Espalhada (SEG/SEX)',
        recommendedPeriod: 1,
        credits: { total: 4, theory: 4, practice: 0 },
        category: 'obrigatoria' as const,
        prerequisites: [],
        corequisites: [],
        status: 'pendente' as const,
        difficulty: 3,
      },
      {
        id: 'COMPACT',
        code: 'COMPACT',
        name: 'Matéria Condensada (TER/QUI)',
        recommendedPeriod: 1,
        credits: { total: 4, theory: 4, practice: 0 },
        category: 'obrigatoria' as const,
        prerequisites: [],
        corequisites: [],
        status: 'pendente' as const,
        difficulty: 3,
      },
    ];
    const offers: ClassOffer[] = [
      {
        id: 'off-base',
        courseCode: 'BASE',
        name: 'T1',
        active: true,
        slots: [
          { id: 'b1', day: 'TER', startMinutes: 480, endMinutes: 600, type: 'Teórica' },
          { id: 'b2', day: 'QUI', startMinutes: 480, endMinutes: 600, type: 'Teórica' },
        ],
      },
      {
        id: 'off-spread',
        courseCode: 'SPREAD',
        name: 'T1',
        active: true,
        slots: [
          { id: 's1', day: 'SEG', startMinutes: 600, endMinutes: 720, type: 'Teórica' },
          { id: 's2', day: 'SEX', startMinutes: 600, endMinutes: 720, type: 'Teórica' },
        ],
      },
      {
        id: 'off-compact',
        courseCode: 'COMPACT',
        name: 'T1',
        active: true,
        slots: [
          { id: 'c1', day: 'TER', startMinutes: 600, endMinutes: 720, type: 'Teórica' },
          { id: 'c2', day: 'QUI', startMinutes: 600, endMinutes: 720, type: 'Teórica' },
        ],
      },
    ];

    const res = generateBalancedScenario(threeCourses, state.settings, {
      classOffers: offers,
      maxCoursesPerSemester: 2,
      respectSchedules: true,
      dayCondensationBias: 'strong',
      prioritizeCriticalPath: false,
      lowPriorityNoUnlock: false,
    });

    const firstSemCodes = res.scenario.semesters[0].selectedCourses.map((c) => c.courseCode).sort();
    expect(firstSemCodes).toEqual(['BASE', 'COMPACT']);
  });

  it('front-loads heavier courses early and leaves lighter load in final semesters for internships', () => {
    const state = createDefaultState(true);
    const mixedCourses = [
      { code: 'H1', diff: 5 },
      { code: 'H2', diff: 4.5 },
      { code: 'H3', diff: 4 },
      { code: 'M1', diff: 3 },
      { code: 'M2', diff: 3 },
      { code: 'L1', diff: 1.5 },
      { code: 'L2', diff: 1.5 },
      { code: 'L3', diff: 1 },
      { code: 'L4', diff: 1 },
    ].map((item) => ({
      id: item.code,
      code: item.code,
      name: item.code,
      recommendedPeriod: 1,
      credits: { total: 4, theory: 4, practice: 0 },
      category: 'obrigatoria' as const,
      prerequisites: [],
      corequisites: [],
      status: 'pendente' as const,
      difficulty: item.diff,
    }));

    const res = generateBalancedScenario(mixedCourses, state.settings, {
      maxCoursesPerSemester: 4,
      maxHardCoursesPerSemester: 3,
      workloadCurve: 'strong_front_loaded',
      respectSchedules: false,
      prioritizeCriticalPath: false,
      lowPriorityNoUnlock: false,
    });

    const totals = res.semesterDifficultyTotals;
    expect(totals.length).toBeGreaterThanOrEqual(3);
    expect(totals[0]).toBeGreaterThan(totals[totals.length - 1]);
  });

  it('forces targetGraduationTerm by progressively relaxing hard-course and course-count caps', () => {
    const state = createDefaultState(true);
    // 6 hard courses (5★ each), no prereqs, 4 cr each -> total 24 cr -> minimum 1 semester (<= 32 cr)
    const sixHard = ['H1', 'H2', 'H3', 'H4', 'H5', 'H6'].map((code) => ({
      id: code,
      code,
      name: code,
      recommendedPeriod: 1,
      credits: { total: 4, theory: 4, practice: 0 },
      category: 'obrigatoria' as const,
      prerequisites: [],
      corequisites: [],
      status: 'pendente' as const,
      difficulty: 5,
    }));

    const targets = getAvailableGraduationTargets(sixHard, state.settings, 32);
    expect(targets[0].semestersCount).toBe(1);
    expect(targets[0].isMinimum).toBe(true);

    // Without targetGraduationTerm, maxHardCoursesPerSemester=1 forces 6 semesters
    const relaxedOff = generateBalancedScenario(sixHard, state.settings, {
      maxCoursesPerSemester: 3,
      maxHardCoursesPerSemester: 1,
      hardCourseThreshold: 4,
      targetGraduationTerm: null,
      respectSchedules: false,
    });
    expect(relaxedOff.scenario.semesters.length).toBeGreaterThan(2);

    // Forcing graduation in 2 semesters relaxes maxHardCoursesPerSemester & maxCoursesPerSemester
    const forced = generateBalancedScenario(sixHard, state.settings, {
      maxCoursesPerSemester: 2,
      maxHardCoursesPerSemester: 1,
      hardCourseThreshold: 4,
      targetGraduationTerm: targets[1].termCode, // 2 semesters
      respectSchedules: false,
    });
    expect(forced.metTargetGraduation).toBe(true);
    expect(forced.scenario.semesters.length).toBeLessThanOrEqual(2);
    expect(forced.relaxedRules.length).toBeGreaterThan(0);
  });

  it('resolves global and multi-period blocked slots and respects them in auto-balancer', () => {
    const state = createDefaultState(true);
    const firstFutureTerm = '2026.2'; // currentSemesterLabel defaults to 2026.1 -> next is 2026.2
    const settings = {
      ...state.settings,
      currentSemesterLabel: '2026.1',
    };

    const blocks: BlockedSlot[] = [
      {
        id: 'blk-global-mon',
        day: 'SEG',
        startMinutes: 480,
        endMinutes: 720,
        label: '', // allowed without reason!
      },
      {
        id: 'blk-term-only-wed',
        day: 'QUA',
        startMinutes: 480,
        endMinutes: 600,
        label: 'Estágio',
        termCodes: [firstFutureTerm],
      },
    ];

    // Effective resolution per term
    const effFirst = getEffectiveBlockedSlotsForTerm(firstFutureTerm, blocks);
    expect(effFirst.map((b) => b.id)).toEqual(['blk-global-mon', 'blk-term-only-wed']);
    const effSecond = getEffectiveBlockedSlotsForTerm('2027.1', blocks);
    expect(effSecond.map((b) => b.id)).toEqual(['blk-global-mon']);

    const twoCourses = state.courses.slice(0, 2).map((c) => ({
      ...c,
      prerequisites: [],
      corequisites: [],
      status: 'pendente' as const,
      difficulty: 2,
    }));

    const offers: ClassOffer[] = [
      // Course 0 has two offers: T1 on blocked SEG morning, T2 on free TER morning
      {
        id: 'c0-mon-blocked',
        courseCode: twoCourses[0].code,
        name: 'T1',
        active: true,
        slots: [{ id: 's1', day: 'SEG', startMinutes: 480, endMinutes: 600 }],
      },
      {
        id: 'c0-tue-free',
        courseCode: twoCourses[0].code,
        name: 'T2',
        active: true,
        slots: [{ id: 's2', day: 'TER', startMinutes: 480, endMinutes: 600 }],
      },
      // Course 1 only has an offer on QUA morning (blocked ONLY in 2026.2, free in 2027.1)
      {
        id: 'c1-wed-only',
        courseCode: twoCourses[1].code,
        name: 'T1',
        active: true,
        slots: [{ id: 's3', day: 'QUA', startMinutes: 480, endMinutes: 600 }],
      },
    ];

    const res = generateBalancedScenario(twoCourses, { ...settings, blockedSlots: blocks }, {
      classOffers: offers,
      respectSchedules: true,
      respectBlockedSlots: true,
    });

    // 2026.2 should take Course 0 with T2 (skipping blocked SEG morning) and defer Course 1 to 2027.1
    expect(res.scenario.semesters).toHaveLength(2);
    const sem1 = res.scenario.semesters[0];
    const sem2 = res.scenario.semesters[1];
    expect(sem1.termCode).toBe('2026.2');
    expect(sem1.selectedCourses).toEqual([
      { courseCode: twoCourses[0].code, classOfferId: 'c0-tue-free' },
    ]);
    expect(sem2.termCode).toBe('2027.1');
    expect(sem2.selectedCourses).toEqual([
      { courseCode: twoCourses[1].code, classOfferId: 'c1-wed-only' },
    ]);

    // When respectBlockedSlots is false, both fit in 2026.2
    const ignored = generateBalancedScenario(twoCourses, { ...settings, blockedSlots: blocks }, {
      classOffers: offers,
      respectSchedules: true,
      respectBlockedSlots: false,
    });
    expect(ignored.scenario.semesters).toHaveLength(1);
    expect(ignored.scenario.semesters[0].selectedCourses).toHaveLength(2);
  });

  it('supports locked semesters, pinned courses (with fixed offer), partial scopes, and graduation delay detection', () => {
    const state = createDefaultState(true);
    const settings = { ...state.settings, currentSemesterLabel: '2026.1' };

    // Chain: A -> B -> C (min 3 semesters), plus independent D and E
    const fiveCourses = [
      { id: 'A', code: 'A', name: 'Critica 1', recommendedPeriod: 1, credits: { total: 4, theory: 4, practice: 0 }, category: 'obrigatoria' as const, prerequisites: [], corequisites: [], status: 'pendente' as const, difficulty: 3 },
      { id: 'B', code: 'B', name: 'Critica 2', recommendedPeriod: 2, credits: { total: 4, theory: 4, practice: 0 }, category: 'obrigatoria' as const, prerequisites: ['A'], corequisites: [], status: 'pendente' as const, difficulty: 3 },
      { id: 'C', code: 'C', name: 'Critica 3', recommendedPeriod: 3, credits: { total: 4, theory: 4, practice: 0 }, category: 'obrigatoria' as const, prerequisites: ['B'], corequisites: [], status: 'pendente' as const, difficulty: 3 },
      { id: 'D', code: 'D', name: 'Eletiva D', recommendedPeriod: 1, credits: { total: 4, theory: 4, practice: 0 }, category: 'obrigatoria' as const, prerequisites: [], corequisites: [], status: 'pendente' as const, difficulty: 2 },
      { id: 'E', code: 'E', name: 'Eletiva E', recommendedPeriod: 1, credits: { total: 4, theory: 4, practice: 0 }, category: 'obrigatoria' as const, prerequisites: [], corequisites: [], status: 'pendente' as const, difficulty: 2 },
    ];

    const offers: ClassOffer[] = [
      { id: 'off-d-mon', courseCode: 'D', name: 'T1', active: true, slots: [{ id: 's1', day: 'SEG', startMinutes: 480, endMinutes: 600 }] },
      { id: 'off-e-mon', courseCode: 'E', name: 'T1', active: true, slots: [{ id: 's2', day: 'SEG', startMinutes: 480, endMinutes: 600 }] },
      { id: 'off-e-tue', courseCode: 'E', name: 'T2', active: true, slots: [{ id: 's3', day: 'TER', startMinutes: 480, endMinutes: 600 }] },
    ];

    // 1. User pins D (with off-d-mon) in 2026.2; balancer must keep D+off-d-mon and pick off-e-tue for E (no clash!)
    const baseWithPin = {
      id: 'sc-1',
      name: 'Atual',
      semesters: [
        {
          id: 'sem-1',
          termCode: '2026.2',
          periodNumber: 2,
          label: '2026.2 (2º Período)',
          selectedCourses: [{ courseCode: 'D', classOfferId: 'off-d-mon', pinned: true }],
          blockedSlots: [],
        },
      ],
    };

    const balancedPin = generateBalancedScenario(fiveCourses, settings, {
      baseScenario: baseWithPin,
      scopeMode: 'respect_pinned',
      classOffers: offers,
      respectSchedules: true,
      maxCoursesPerSemester: 4,
    });

    const sem1Courses = balancedPin.scenario.semesters[0].selectedCourses;
    expect(sem1Courses.find((c) => c.courseCode === 'D')).toEqual({
      courseCode: 'D',
      classOfferId: 'off-d-mon',
      pinned: true,
    });
    const eInSem1 = sem1Courses.find((c) => c.courseCode === 'E');
    if (eInSem1) {
      expect(eInSem1.classOfferId).toBe('off-e-tue');
    }

    // 2. Graduation impact detector: user locks 2026.2 with ONLY D and E (skipping critical A!)
    const delayedScenario = {
      id: 'sc-delay',
      name: 'Sem Critica',
      semesters: [
        {
          id: 'sem-1',
          termCode: '2026.2',
          periodNumber: 2,
          label: '2026.2 (2º Período)',
          locked: true,
          selectedCourses: [
            { courseCode: 'D', classOfferId: null },
            { courseCode: 'E', classOfferId: null },
          ],
          blockedSlots: [],
        },
      ],
    };

    const impact = evaluatePlanGraduationImpact(fiveCourses, delayedScenario, settings);
    expect(impact.minimumSemesters).toBe(3);
    expect(impact.projectedSemesters).toBe(4);
    expect(impact.delaySemesters).toBe(1);
    expect(impact.skippedCriticalCodes).toContain('A');

    // 3. Partial scope 'selected_semesters': only fills sem-1, leaves sem-2 untouched
    const partialBase = {
      id: 'sc-part',
      name: 'Parcial',
      semesters: [
        {
          id: 'sem-1',
          termCode: '2026.2',
          periodNumber: 2,
          label: '2026.2 (2º Período)',
          selectedCourses: [],
          blockedSlots: [],
        },
        {
          id: 'sem-2',
          termCode: '2027.1',
          periodNumber: 3,
          label: '2027.1 (3º Período)',
          selectedCourses: [{ courseCode: 'E', classOfferId: null }],
          blockedSlots: [],
        },
      ],
    };

    const selectedOnly = generateBalancedScenario(fiveCourses, settings, {
      baseScenario: partialBase,
      scopeMode: 'selected_semesters',
      selectedSemesterIds: ['sem-1'],
      respectSchedules: false,
      maxCoursesPerSemester: 2,
    });
    expect(selectedOnly.scenario.semesters).toHaveLength(2);
    expect(selectedOnly.scenario.semesters[0].selectedCourses.length).toBeGreaterThan(0);
    expect(selectedOnly.scenario.semesters[1].selectedCourses).toEqual([
      { courseCode: 'E', classOfferId: null },
    ]);
  });

  it('treats targetGraduationTerm strictly as a max deadline (finishes earlier if rules allow), enforces jubilamento default 2x, and generates valid universal AI course prompt', () => {
    const state = createDefaultState(true);
    const settings = { ...state.settings, currentPeriod: 2, currentSemesterLabel: '2026.1' };

    // 4 easy courses with no prereqs -> naturally finishes in 1 semester (2026.2)
    const fourEasy = ['C1', 'C2', 'C3', 'C4'].map((code) => ({
      id: code,
      code,
      name: code,
      recommendedPeriod: 1,
      credits: { total: 4, theory: 4, practice: 0 },
      category: 'obrigatoria' as const,
      prerequisites: [],
      corequisites: [],
      status: 'pendente' as const,
      difficulty: 2,
    }));

    // Setting a generous max deadline (2030.2) must NOT stretch the plan past 2026.2!
    const generous = generateBalancedScenario(fourEasy, settings, {
      targetGraduationTerm: '2030.2',
      maxCoursesPerSemester: 6,
      respectSchedules: false,
    });
    expect(generous.scenario.semesters).toHaveLength(1);
    expect(generous.scenario.semesters[0].termCode).toBe('2026.2');
    expect(generous.relaxedRules).toHaveLength(0);
    expect(generous.exceedsJubilamento).toBe(false);

    // Default jubilamento = 2 * totalPeriods (e.g. 2 * 10 = 20 periods)
    const jubDefault = getJubilamentoInfo(settings, 10);
    expect(jubDefault.maxCoursePeriods).toBe(20);
    expect(jubDefault.remainingSemesters).toBe(18);

    // Custom editable jubilamento (e.g. 14 periods)
    const jubCustom = getJubilamentoInfo({ ...settings, maxCoursePeriods: 14 }, 10);
    expect(jubCustom.maxCoursePeriods).toBe(14);
    expect(jubCustom.remainingSemesters).toBe(12);

    // Universal AI prompt contains an example JSON that parses cleanly via parseBatchCatalogImport
    const prompt = generateNewCourseAiPrompt({
      name: 'Ciência da Computação',
      institution: 'USP',
      totalPeriods: 8,
    });
    expect(prompt).toContain('Ciência da Computação');
    expect(prompt).toContain('USP');
    const parsedExample = parseBatchCatalogImport(prompt);
    expect(parsedExample.ok).toBe(true);
    if (parsedExample.ok) {
      expect(parsedExample.data.courses.length).toBeGreaterThanOrEqual(2);
      expect(parsedExample.data.classOffers.length).toBeGreaterThanOrEqual(2);
    }

    // Automatically removes trailing empty unlocked semesters when shortening an existing plan
    const bloatedBase = {
      id: 'sc-bloated',
      name: 'Longo',
      semesters: ['2026.2', '2027.1', '2027.2', '2028.1', '2028.2'].map((term, i) => ({
        id: `sem-${i}`,
        termCode: term,
        periodNumber: i + 3,
        label: `${term} (${i + 3}º Período)`,
        selectedCourses: i < 4 ? [{ courseCode: fourEasy[i].code, classOfferId: null }] : [],
        blockedSlots: [],
      })),
    };

    const tightened = generateBalancedScenario(fourEasy, settings, {
      baseScenario: bloatedBase,
      scopeMode: 'respect_pinned',
      targetGraduationTerm: '2026.2',
      maxCoursesPerSemester: 6,
      respectSchedules: false,
    });
    expect(tightened.scenario.semesters).toHaveLength(1);
    expect(tightened.scenario.semesters[0].termCode).toBe('2026.2');
    expect(tightened.scenario.semesters[0].selectedCourses).toHaveLength(4);
  });

  it('keeps unselected catalog electives out of Flowchart & credits, skips (Desativada), and auto-picks up to requiredElectivesCount', () => {
    const state = createDefaultState(true);
    const settings = { ...state.settings, currentSemesterLabel: '2026.1' };

    const mockNutricao = [
      { id: 'OBR1', code: 'OBR1', name: 'Anatomia', recommendedPeriod: 1, credits: { total: 4, theory: 4, practice: 0 }, category: 'obrigatoria' as const, prerequisites: [], corequisites: [], status: 'pendente' as const, difficulty: 3 },
      { id: 'OBR2', code: 'OBR2', name: 'Fisiologia', recommendedPeriod: 2, credits: { total: 4, theory: 4, practice: 0 }, category: 'obrigatoria' as const, prerequisites: ['OBR1'], corequisites: [], status: 'pendente' as const, difficulty: 3 },
      // Unselected catalog electives (including deactivated and one with offer)
      { id: 'EL1', code: 'EL1', name: 'Fitoterapia', recommendedPeriod: 6, credits: { total: 4, theory: 4, practice: 0 }, category: 'restrita' as const, prerequisites: [], corequisites: [], status: 'pendente' as const, difficulty: 2.5 },
      { id: 'EL2', code: 'EL2', name: 'Agroecologia (Desativada)', recommendedPeriod: 6, credits: { total: 4, theory: 4, practice: 0 }, category: 'restrita' as const, prerequisites: [], corequisites: [], status: 'pendente' as const, difficulty: 2 },
      { id: 'EL3', code: 'EL3', name: 'Libras em Saúde', recommendedPeriod: 6, credits: { total: 2, theory: 2, practice: 0 }, category: 'restrita' as const, prerequisites: [], corequisites: [], status: 'pendente' as const, difficulty: 2, inStudentPlan: true },
      { id: 'EL4', code: 'EL4', name: 'Gastronomia', recommendedPeriod: 6, credits: { total: 4, theory: 4, practice: 0 }, category: 'restrita' as const, prerequisites: [], corequisites: [], status: 'pendente' as const, difficulty: 3.5 },
    ];

    // Flowchart active courses must ONLY include OBR1, OBR2, and student-chosen EL3 (NOT EL1, EL2, EL4!)
    const active = getFlowchartActiveCourses(mockNutricao);
    expect(active.map((c) => c.code)).toEqual(['OBR1', 'OBR2', 'EL3']);

    // Credit summary must ignore unselected catalog optatives (4 + 4 + 2 = 10 cr)
    const credits = computeCreditSummary(mockNutricao);
    expect(credits.overall.total).toBe(10);

    // When requiredElectivesCount = 2, balancer keeps EL3 + auto-picks EL1 (has active offer, skips Desativada EL2!)
    const offers: ClassOffer[] = [
      { id: 'off-el1', courseCode: 'EL1', name: 'T1', active: true, slots: [{ id: 's1', day: 'SEG', startMinutes: 540, endMinutes: 660 }] },
    ];
    const resolved = resolveCoursesForBalancing(mockNutricao, 2, new Set(['EL1']));
    expect(resolved.map((c) => c.code)).toEqual(['OBR1', 'OBR2', 'EL3', 'EL1']);

    const balanced = generateBalancedScenario(
      mockNutricao,
      { ...settings, requiredElectivesCount: 2 },
      { classOffers: offers, respectSchedules: true }
    );
    const allScheduled = balanced.scenario.semesters.flatMap((s) =>
      s.selectedCourses.map((c) => c.courseCode)
    );
    expect(allScheduled).toContain('OBR1');
    expect(allScheduled).toContain('OBR2');
    expect(allScheduled).toContain('EL3');
    expect(allScheduled).toContain('EL1');
    expect(allScheduled).not.toContain('EL2');
    expect(allScheduled).not.toContain('EL4');
  });

  it('prevents 1-semester illusions on unlimited-credit / no-prereq / 0-offer courses, supports Subvariacao A, locks acceleration without offers, and enforces weekly hours cap', () => {
    const baseState = createDefaultState(true);

    // Build an 8-period, 48-course (24 cr/period => 192 cr) curriculum with NO prereqs & NO credit cap (like PUC-Rio/UFF)
    const noPrereqCourses = Array.from({ length: 48 }, (_, i) => {
      const period = Math.floor(i / 6) + 1;
      const code = `ADM${String(i + 1).padStart(3, '0')}`;
      return {
        id: code,
        code,
        name: `Disciplina ${i + 1}`,
        recommendedPeriod: period,
        credits: { total: 4, theory: 4, practice: 0 },
        category: 'obrigatoria' as const,
        prerequisites: [],
        corequisites: [],
        status: 'pendente' as const,
        difficulty: 3,
      };
    });

    const unlimitedSettings = {
      ...baseState.settings,
      currentPeriod: 0,
      currentSemesterLabel: '2026.1',
      maxCreditsLimit: 0, // unlimited (UFF / PUC-Rio)
    };

    // 1. Minimum MUST NOT be 1 semester; physical credit + course cap applies!
    const minSems = computeMinFutureSemesters(noPrereqCourses, 0);
    expect(minSems).toBeGreaterThanOrEqual(6);

    // 2. Graduation target plan floors at recommended (8 sem) and blocks acceleration due to 0 offers
    const plan0Offers = getGraduationTargetPlan(noPrereqCourses, unlimitedSettings, {
      classOffers: [],
      catalogTotalPeriods: 8,
    });
    expect(plan0Offers.coverage.hasSufficientOffers).toBe(false);
    expect(plan0Offers.recommendedSemesters).toBe(8);
    expect(plan0Offers.normalFloorSemesters).toBe(8);
    expect(plan0Offers.canAccelerate).toBe(false);
    expect(plan0Offers.accelerationBlockedReason).toBe('low_offers');

    // Auto-balancing with target 'recommended' and no offers never dumps 10+ courses into a semester
    const balNoOffers = generateBalancedScenario(noPrereqCourses, unlimitedSettings, {
      catalogTotalPeriods: 8,
      targetGraduationTerm: 'recommended',
      maxCreditsPerSemester: 0,
      maxCoursesPerSemester: 6,
    });
    expect(balNoOffers.unscheduledCodes).toHaveLength(0);
    for (const sem of balNoOffers.scenario.semesters) {
      expect(sem.selectedCourses.length).toBeLessThanOrEqual(7);
    }

    // 3. Subvariacao A: student in period 1 (7 remaining) who already completed 12 extra courses (18 total done => 30 pending = 120cr / 24 avg = 5 sem)
    const aheadCourses = noPrereqCourses.map((c, idx) =>
      idx < 18 ? { ...c, status: 'concluida' as const } : c
    );
    const recAhead = computeRecommendedFutureSemesters(
      aheadCourses,
      { ...unlimitedSettings, currentPeriod: 1 },
      8
    );
    expect(recAhead).toBe(5);

    // 4. Delayed student: in period 6 (only 2 curriculum periods left), but 30 courses still pending -> delayed beyond recommended
    const recDelayedPlan = getGraduationTargetPlan(
      aheadCourses,
      { ...unlimitedSettings, currentPeriod: 6 },
      { catalogTotalPeriods: 8 }
    );
    expect(recDelayedPlan.recommendedSemesters).toBe(2);
    expect(recDelayedPlan.normalFloorSemesters).toBeGreaterThan(2);
    expect(recDelayedPlan.isDelayedBeyondRecommended).toBe(true);

    // 5. Offer coverage >= 70% + non-conflicting schedules unlocks acceleration AND enforces editable weekly hours cap
    const spacedCourses = Array.from({ length: 6 }, (_, i) => ({
      id: `HR${i + 1}`,
      code: `HR${i + 1}`,
      name: `Hora ${i + 1}`,
      recommendedPeriod: Math.floor(i / 2) + 1,
      credits: { total: 4, theory: 4, practice: 0 },
      category: 'obrigatoria' as const,
      prerequisites: [],
      corequisites: [],
      status: 'pendente' as const,
      difficulty: 2,
    }));
    // Each course = 10h/week on separate non-overlapping slots (6 courses = 60h/week total)
    const dayKeys = ['SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SAB'] as const;
    const hourOffers: ClassOffer[] = spacedCourses.map((c, idx) => ({
      id: `off-${c.code}`,
      courseCode: c.code,
      name: 'T1',
      active: true,
      slots: [
        {
          id: `sl-${c.code}`,
          day: dayKeys[idx],
          startMinutes: 480, // 08:00
          endMinutes: 1080, // 18:00 (10h/week each)
        },
      ],
    }));

    const accelPlan = getGraduationTargetPlan(
      spacedCourses,
      { ...unlimitedSettings, showSaturday: true },
      {
        classOffers: hourOffers,
        catalogTotalPeriods: 3,
        config: { maxCoursesPerSemester: 6, maxWeeklyHours: 40 },
      }
    );
    expect(accelPlan.coverage.hasSufficientOffers).toBe(true);
    expect(accelPlan.recommendedSemesters).toBe(3);
    // Physical cap of 40h/week allows max 4 courses (40h) in Sem 1 + 2 courses (20h) in Sem 2 => realMin = 2 (< 3)
    expect(accelPlan.realMinSemesters).toBe(2);
    expect(accelPlan.canAccelerate).toBe(true);

    // Balancing with maxWeeklyHours = 40 caps each semester at <= 4 courses (40h/wk), while 60h unlocks 1 semester
    const cap40 = generateBalancedScenario(spacedCourses, unlimitedSettings, {
      classOffers: hourOffers,
      maxCoursesPerSemester: 6,
      maxWeeklyHours: 40,
      targetGraduationTerm: 'minimum',
    });
    expect(cap40.scenario.semesters.length).toBeGreaterThanOrEqual(2);
    expect(cap40.scenario.semesters[0].selectedCourses.length).toBeLessThanOrEqual(4);

    const cap50OrMore = generateBalancedScenario(spacedCourses, unlimitedSettings, {
      classOffers: hourOffers,
      maxCoursesPerSemester: 6,
      maxWeeklyHours: 0, // unlimited weekly hours
      targetGraduationTerm: 'minimum',
    });
    expect(cap50OrMore.scenario.semesters).toHaveLength(1);
    expect(cap50OrMore.scenario.semesters[0].selectedCourses).toHaveLength(6);
  });

  it('generates instructive batch import prompt with active course codes and valid JSON example', () => {
    const state = createDefaultState(false);
    const catalog = getAllCatalogs()[0];
    const prompt = generateBatchImportPrompt(state, catalog);
    expect(prompt).toContain(catalog.name);
    expect(prompt).toContain('EEL410');
    expect(prompt).toContain('"classOffers"');

    const parsedExample = parseBatchCatalogImport(prompt);
    expect(parsedExample.ok).toBe(true);
    if (parsedExample.ok) {
      expect(parsedExample.data.courses.length).toBeGreaterThanOrEqual(1);
      expect(parsedExample.data.classOffers.length).toBeGreaterThanOrEqual(1);
    }
  });
});
