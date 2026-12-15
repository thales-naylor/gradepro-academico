import type { AppState, Course, CourseCatalog, PlannedSemester, Scenario } from '../../types';
import { nextTermCode } from '../../utils/semesterUtils';
import {
  findBuiltInCurriculumById,
  isBuiltInCurriculumLoaded,
  loadBuiltInCurriculum,
  resolveAllBuiltInCatalogs,
} from '../universities/resolver';
import {
  CURRENT_OFFERS_SEED_VERSION,
  LEGACY_UFRJ_ENG_ELETRONICA_ID,
  UFRJ_ENG_ELETRONICA_ID,
  createUfrjEngEletronicaState,
} from './ufrj-eng-eletronica';

export const DEFAULT_CATALOG_ID = UFRJ_ENG_ELETRONICA_ID;
export const CUSTOM_CATALOGS_KEY = 'gradepro:custom-catalogs:v1';
export const ACTIVE_CATALOG_KEY = 'gradepro:active-catalog:v1';

/**
 * Normalizes legacy catalog IDs (e.g. "ufrj-eng-eletronica") to their canonical university curriculum ID ("ufrj-eel").
 */
export function normalizeCatalogId(catalogId?: string): string {
  if (!catalogId || catalogId === LEGACY_UFRJ_ENG_ELETRONICA_ID) {
    return DEFAULT_CATALOG_ID;
  }
  const builtIn = findBuiltInCurriculumById(catalogId);
  if (builtIn) return builtIn.id;
  return catalogId;
}

export function isDefaultCatalogId(catalogId?: string): boolean {
  return normalizeCatalogId(catalogId) === DEFAULT_CATALOG_ID;
}

export function getBuiltInCatalogs(): CourseCatalog[] {
  return resolveAllBuiltInCatalogs();
}

/**
 * Garante que a grade completa do curso oficial esteja em memoria (baixa 1 vez, sob demanda).
 * Cursos custom e o curso padrao resolvem imediatamente.
 */
export async function ensureCatalogLoaded(catalogId?: string): Promise<void> {
  if (!catalogId) return;
  const normalized = normalizeCatalogId(catalogId);
  if (isBuiltInCurriculumLoaded(normalized)) return;
  await loadBuiltInCurriculum(normalized);
}

/** Chamado antes de montar o app: carrega o curso que o usuario estava usando (se ainda nao estiver no bundle). */
export async function preloadActiveCatalog(): Promise<void> {
  try {
    const saved = localStorage.getItem(ACTIVE_CATALOG_KEY);
    if (saved) await ensureCatalogLoaded(saved);
  } catch {
    // Falha de rede/armazenamento: o app abre no curso padrao
  }
}

export function loadCustomCatalogs(): CourseCatalog[] {
  try {
    const raw = localStorage.getItem(CUSTOM_CATALOGS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (c): c is CourseCatalog =>
        Boolean(c) &&
        typeof c === 'object' &&
        typeof c.id === 'string' &&
        typeof c.name === 'string' &&
        Array.isArray(c.courses)
    );
  } catch {
    return [];
  }
}

export function saveCustomCatalogs(catalogs: CourseCatalog[]): void {
  try {
    localStorage.setItem(CUSTOM_CATALOGS_KEY, JSON.stringify(catalogs));
  } catch {
    // Ignore storage quota errors
  }
}

export function getAllCatalogs(): CourseCatalog[] {
  const builtIn = getBuiltInCatalogs();
  const builtInIds = new Set(builtIn.map((c) => c.id));
  const custom = loadCustomCatalogs().filter((c) => !builtInIds.has(c.id));
  return [...builtIn, ...custom];
}

export function getCatalogById(catalogId?: string): CourseCatalog {
  const normalized = normalizeCatalogId(catalogId);
  const all = getAllCatalogs();
  const found = all.find((c) => c.id === normalized);
  if (found) return found;
  return all[0];
}

export function getActiveCatalogId(): string {
  try {
    const saved = localStorage.getItem(ACTIVE_CATALOG_KEY);
    if (saved) {
      const normalized = normalizeCatalogId(saved);
      const all = getAllCatalogs();
      // Curso oficial ainda nao baixado (ex.: falha de rede no preload) -> volta ao curso padrao
      if (all.some((c) => c.id === normalized && !c.isStub)) return normalized;
    }
  } catch {
    // Ignore storage access error
  }
  return DEFAULT_CATALOG_ID;
}

export function setActiveCatalogId(catalogId: string): void {
  try {
    localStorage.setItem(ACTIVE_CATALOG_KEY, normalizeCatalogId(catalogId));
  } catch {
    // Ignore storage quota errors
  }
}

export function addCustomCatalog(catalog: CourseCatalog): CourseCatalog[] {
  const existing = loadCustomCatalogs().filter((c) => c.id !== catalog.id);
  const next = [...existing, { ...catalog, isBuiltIn: false }];
  saveCustomCatalogs(next);
  return getAllCatalogs();
}

export function deleteCustomCatalog(catalogId: string): CourseCatalog[] {
  const next = loadCustomCatalogs().filter((c) => c.id !== catalogId);
  saveCustomCatalogs(next);
  return getAllCatalogs();
}

function createGenericScenariosForCatalog(
  courses: Course[],
  totalPeriods: number,
  currentSemesterLabel: string,
  startBlank: boolean
): Scenario[] {
  const firstTerm = nextTermCode(currentSemesterLabel);
  if (startBlank || courses.length === 0) {
    return [
      {
        id: 'scenario-main',
        name: 'Plano Principal',
        semesters: [
          {
            id: 'sem-1',
            label: `${firstTerm} (1º Período)`,
            termCode: firstTerm,
            periodNumber: 1,
            selectedCourses: [],
            blockedSlots: [],
          },
        ],
      },
    ];
  }

  const maxPeriod = Math.max(
    totalPeriods,
    ...courses.map((c) => c.recommendedPeriod || 1)
  );
  const semesters: PlannedSemester[] = [];
  let term = firstTerm;
  for (let p = 1; p <= maxPeriod; p++) {
    const periodCourses = courses
      .filter(
        (c) =>
          c.recommendedPeriod === p &&
          c.status === 'pendente' &&
          (c.category === 'obrigatoria' || c.isElectiveSlot || c.inStudentPlan)
      )
      .map((c) => ({ courseCode: c.code, classOfferId: null }));
    if (periodCourses.length === 0 && semesters.length > 0) continue;
    semesters.push({
      id: `sem-main-${p}`,
      label: `${term} (${p}º Período)`,
      termCode: term,
      periodNumber: p,
      selectedCourses: periodCourses,
      blockedSlots: [],
    });
    term = nextTermCode(term);
  }

  if (semesters.length === 0) {
    semesters.push({
      id: 'sem-1',
      label: `${firstTerm} (1º Período)`,
      termCode: firstTerm,
      periodNumber: 1,
      selectedCourses: [],
      blockedSlots: [],
    });
  }

  return [
    {
      id: 'scenario-main',
      name: 'Plano Principal',
      semesters,
    },
  ];
}

export function createDefaultStateForCatalog(
  catalogId: string = DEFAULT_CATALOG_ID,
  startBlank = false
): AppState {
  const normalized = normalizeCatalogId(catalogId);
  if (normalized === UFRJ_ENG_ELETRONICA_ID) {
    return createUfrjEngEletronicaState(startBlank);
  }

  const catalog = getCatalogById(normalized);
  const courses = catalog.courses.map((c) => ({
    ...c,
    status: startBlank ? ('pendente' as const) : c.status,
  }));
  const classOffers = (catalog.classOffers ?? []).map((o) => ({
    ...o,
    slots: o.slots.map((s) => ({ ...s })),
  }));
  const currentSemesterLabel = catalog.defaultSettings?.currentSemesterLabel ?? '2026.2';
  const scenarios = createGenericScenariosForCatalog(
    courses,
    catalog.totalPeriods,
    currentSemesterLabel,
    startBlank
  );

  return {
    version: 1,
    catalogId: catalog.id,
    offersSeedVersion: CURRENT_OFFERS_SEED_VERSION,
    courses,
    classOffers,
    scenarios,
    activeScenarioId: scenarios[0].id,
    settings: {
      currentPeriod: startBlank ? 1 : (catalog.defaultSettings?.currentPeriod ?? 1),
      currentSemesterLabel,
      maxCreditsWarning: catalog.defaultSettings?.maxCreditsWarning ?? 26,
      maxCreditsLimit: catalog.defaultSettings?.maxCreditsLimit ?? 32,
      theme: 'dark',
      showSaturday: false,
    },
  };
}
