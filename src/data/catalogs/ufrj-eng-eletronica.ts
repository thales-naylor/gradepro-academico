import type {
  AppState,
  ClassOffer,
  Course,
  CourseCatalog,
  PlannedSemester,
  Scenario,
} from '../../types';
import { resolveCurriculum } from '../universities/resolver';

export const UFRJ_UNIVERSITY_ID = 'ufrj';
export const UFRJ_CURRENT_TERM = '2026-2';
export const UFRJ_ENG_ELETRONICA_ID = 'ufrj-eel';
export const LEGACY_UFRJ_ENG_ELETRONICA_ID = 'ufrj-eng-eletronica';

export const CURRENT_OFFERS_SEED_VERSION = 3;

export const LEGACY_SEED_OFFER_IDS: readonly string[] = [
  'offer-eel410-a',
  'offer-eel410-b',
  'offer-eel525-a',
  'offer-eel525-b',
  'offer-eel555-a',
  'offer-eel555-b',
  'offer-eel535-a',
  'offer-eel535-b',
  'offer-eel580-a',
  'offer-eel580-b',
  'offer-eel580-c',
  'offer-eel640-a',
  'offer-eel630-a',
];

const RESOLVED_EEL_BASE = resolveCurriculum(
  UFRJ_UNIVERSITY_ID,
  UFRJ_ENG_ELETRONICA_ID,
  UFRJ_CURRENT_TERM
);

export const LEGACY_OFFER_REMAP: Record<string, string> = {
  // v1 sample IDs -> canonical v3 university term IDs
  'offer-eel410-a': 'ufrj-2026-2-eel410-el1',
  'offer-eel410-b': 'ufrj-2026-2-eel410-el2',
  'offer-eel525-a': 'ufrj-2026-2-eel525-unica',
  'offer-eel525-b': 'ufrj-2026-2-eel525-unica',
  'offer-eel555-a': 'ufrj-2026-2-eel555-unica',
  'offer-eel555-b': 'ufrj-2026-2-eel555-unica',
  'offer-eel535-a': 'ufrj-2026-2-eel535-unica',
  'offer-eel535-b': 'ufrj-2026-2-eel535-unica',
  'offer-eel580-a': 'ufrj-2026-2-eel580-unica',
  'offer-eel580-b': 'ufrj-2026-2-eel580-unica',
  'offer-eel580-c': 'ufrj-2026-2-eel580-unica',
  'offer-eel640-a': 'ufrj-2026-2-eel640-unica',
  'offer-eel630-a': 'ufrj-2026-2-eel630-unica',
  // v2 mural-* IDs -> canonical v3 university term IDs
  ...RESOLVED_EEL_BASE.legacyOfferIdMap,
};

export function createUfrjEngEletronicaCourses(startBlank = false): Course[] {
  return resolveCurriculum(UFRJ_UNIVERSITY_ID, UFRJ_ENG_ELETRONICA_ID, UFRJ_CURRENT_TERM, {
    startBlank,
  }).courses;
}

export function createUfrjEngEletronicaClassOffers(): ClassOffer[] {
  return resolveCurriculum(
    UFRJ_UNIVERSITY_ID,
    UFRJ_ENG_ELETRONICA_ID,
    UFRJ_CURRENT_TERM
  ).classOffers;
}

export function createUfrjEngEletronicaScenarios(courses: Course[], startBlank = false): Scenario[] {
  if (startBlank) {
    return [
      {
        id: 'scenario-main',
        name: 'Plano Principal',
        semesters: [
          {
            id: 'sem-1',
            label: '2027.1 (1º Período)',
            termCode: '2027.1',
            periodNumber: 1,
            selectedCourses: [],
            blockedSlots: [],
          },
        ],
      },
    ];
  }

  const terms: { termCode: string; periodNumber: number }[] = [
    { termCode: '2027.1', periodNumber: 5 },
    { termCode: '2027.2', periodNumber: 6 },
    { termCode: '2028.1', periodNumber: 7 },
    { termCode: '2028.2', periodNumber: 8 },
    { termCode: '2029.1', periodNumber: 9 },
    { termCode: '2029.2', periodNumber: 10 },
  ];

  const defaultOfferFor2027_1: Record<string, string> = {
    EEL410: 'ufrj-2026-2-eel410-el1',
    EEL525: 'ufrj-2026-2-eel525-unica',
    EEL555: 'ufrj-2026-2-eel555-unica',
    EEL535: 'ufrj-2026-2-eel535-unica',
    EEL580: 'ufrj-2026-2-eel580-unica',
  };

  const mainSemesters: PlannedSemester[] = terms.map((t) => ({
    id: `sem-main-${t.periodNumber}`,
    label: `${t.termCode} (${t.periodNumber}º Período)`,
    termCode: t.termCode,
    periodNumber: t.periodNumber,
    selectedCourses: courses
      .filter((c) => c.recommendedPeriod === t.periodNumber)
      .map((c) => ({
        courseCode: c.code,
        classOfferId: t.termCode === '2027.1' ? defaultOfferFor2027_1[c.code] ?? null : null,
      })),
    blockedSlots: [],
  }));

  const internshipSemesters: PlannedSemester[] = [
    {
      id: 'sem-est-5',
      label: '2027.1 (5º Período)',
      termCode: '2027.1',
      periodNumber: 5,
      selectedCourses: [
        { courseCode: 'EEL410', classOfferId: 'ufrj-2026-2-eel410-el1' },
        { courseCode: 'EEL525', classOfferId: 'ufrj-2026-2-eel525-unica' },
        { courseCode: 'EEL580', classOfferId: 'ufrj-2026-2-eel580-unica' },
      ],
      blockedSlots: [
        { id: 'blk-est-seg', day: 'SEG', startMinutes: 8 * 60, endMinutes: 12 * 60, label: 'Estágio (Manhã)' },
        { id: 'blk-est-qua', day: 'QUA', startMinutes: 8 * 60, endMinutes: 12 * 60, label: 'Estágio (Manhã)' },
        { id: 'blk-est-sex', day: 'SEX', startMinutes: 8 * 60, endMinutes: 12 * 60, label: 'Estágio (Manhã)' },
      ],
    },
    {
      id: 'sem-est-6',
      label: '2027.2 (6º Período)',
      termCode: '2027.2',
      periodNumber: 6,
      selectedCourses: [
        { courseCode: 'EEL535', classOfferId: null },
        { courseCode: 'EEL555', classOfferId: null },
        { courseCode: 'EEL515', classOfferId: null },
        { courseCode: 'EEL670', classOfferId: null },
      ],
      blockedSlots: [],
    },
    {
      id: 'sem-est-7',
      label: '2028.1 (7º Período)',
      termCode: '2028.1',
      periodNumber: 7,
      selectedCourses: [
        { courseCode: 'EEL660', classOfferId: null },
        { courseCode: 'EEL630', classOfferId: null },
        { courseCode: 'EEL640', classOfferId: null },
        { courseCode: 'EEL615', classOfferId: null },
      ],
      blockedSlots: [],
    },
    {
      id: 'sem-est-8',
      label: '2028.2 (8º Período)',
      termCode: '2028.2',
      periodNumber: 8,
      selectedCourses: [
        { courseCode: 'EELX00', classOfferId: null },
        { courseCode: 'EEL760', classOfferId: null },
        { courseCode: 'EEL740', classOfferId: null },
        { courseCode: 'EEL711', classOfferId: null },
        { courseCode: 'EEL770', classOfferId: null },
      ],
      blockedSlots: [],
    },
    {
      id: 'sem-est-9',
      label: '2029.1 (9º Período)',
      termCode: '2029.1',
      periodNumber: 9,
      selectedCourses: [
        { courseCode: 'EEL710', classOfferId: null },
        { courseCode: 'EEE387', classOfferId: null },
        { courseCode: 'OPT-COND-8', classOfferId: null },
        { courseCode: 'OPT-RG1-8', classOfferId: null },
      ],
      blockedSlots: [],
    },
    {
      id: 'sem-est-10',
      label: '2029.2 (10º Período)',
      termCode: '2029.2',
      periodNumber: 10,
      selectedCourses: [
        { courseCode: 'EEI312', classOfferId: null },
        { courseCode: 'OPT-RG1-9', classOfferId: null },
        { courseCode: 'OPT-COND-9', classOfferId: null },
        { courseCode: 'OPT-LIV-9', classOfferId: null },
      ],
      blockedSlots: [],
    },
    {
      id: 'sem-est-11',
      label: '2030.1 (11º Período)',
      termCode: '2030.1',
      periodNumber: 11,
      selectedCourses: [
        { courseCode: 'EEWX00', classOfferId: null },
        { courseCode: 'EEWU00', classOfferId: null },
        { courseCode: 'EEI321', classOfferId: null },
        { courseCode: 'OPT-COND-10', classOfferId: null },
        { courseCode: 'OPT-LIV-10', classOfferId: null },
      ],
      blockedSlots: [],
    },
  ];

  return [
    {
      id: 'scenario-main',
      name: 'Plano Principal',
      semesters: mainSemesters,
    },
    {
      id: 'scenario-internship',
      name: 'Plano com Estágio',
      semesters: internshipSemesters,
    },
  ];
}

export function createUfrjEngEletronicaState(startBlank = false): AppState {
  const resolved = resolveCurriculum(
    UFRJ_UNIVERSITY_ID,
    UFRJ_ENG_ELETRONICA_ID,
    UFRJ_CURRENT_TERM,
    { startBlank }
  );
  const scenarios = createUfrjEngEletronicaScenarios(resolved.courses, startBlank);

  return {
    version: 1,
    catalogId: resolved.id,
    offersSeedVersion: CURRENT_OFFERS_SEED_VERSION,
    courses: resolved.courses,
    classOffers: resolved.classOffers,
    scenarios,
    activeScenarioId: scenarios[0].id,
    settings: {
      currentPeriod: startBlank ? 1 : (resolved.defaultSettings?.currentPeriod ?? 4),
      currentSemesterLabel: resolved.defaultSettings?.currentSemesterLabel ?? '2026.2',
      maxCreditsWarning: resolved.defaultSettings?.maxCreditsWarning ?? 26,
      maxCreditsLimit: resolved.defaultSettings?.maxCreditsLimit ?? 32,
      theme: 'dark',
      showSaturday: false,
    },
  };
}

export function getUfrjEngEletronicaCatalog(): CourseCatalog {
  return resolveCurriculum(UFRJ_UNIVERSITY_ID, UFRJ_ENG_ELETRONICA_ID, UFRJ_CURRENT_TERM);
}
