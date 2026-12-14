import {
  DEFAULT_CATALOG_ID,
  createDefaultStateForCatalog,
  getActiveCatalogId,
  getCatalogById,
} from '../data/catalogs';
import {
  CURRENT_OFFERS_SEED_VERSION,
  LEGACY_OFFER_REMAP,
  LEGACY_SEED_OFFER_IDS,
} from '../data/defaultCurriculum';
import type {
  AppState,
  ClassOffer,
  Course,
  DifficultyLevel,
  UserProfileBackupFile,
  UserProfileData,
} from '../types';

export const USER_PROFILE_KEY = 'gradepro:user-profile:v2';
export const USER_PROFILE_BACKUP_KEY = 'gradepro:user-profile:backup:v2';
export const CATALOG_META_KEY = 'gradepro:catalog-meta:v1';
export const STORAGE_KEY = 'grade-academica:state:v1';

export const USER_PROFILE_SCHEMA_VERSION = 2;

export function getProfileStorageKeys(catalogId: string = DEFAULT_CATALOG_ID): {
  primary: string;
  backup: string;
} {
  if (!catalogId || catalogId === DEFAULT_CATALOG_ID) {
    return {
      primary: USER_PROFILE_KEY,
      backup: USER_PROFILE_BACKUP_KEY,
    };
  }
  return {
    primary: `${USER_PROFILE_KEY}:${catalogId}`,
    backup: `${USER_PROFILE_BACKUP_KEY}:${catalogId}`,
  };
}

/**
 * Clamps difficulty to [0.5, 5.0] in 0.5 increments.
 */
export function clampDifficulty(value: unknown): DifficultyLevel {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 3;
  const snapped = Math.round(value * 2) / 2;
  if (snapped < 0.5) return 0.5;
  if (snapped > 5) return 5;
  return snapped;
}

export function clampOptionalDifficulty(value: unknown): DifficultyLevel | undefined {
  if (value === null || value === undefined || value === '') return undefined;
  if (typeof value !== 'number' || !Number.isFinite(value)) return undefined;
  return clampDifficulty(value);
}

export function formatDifficultyValue(value: number): string {
  const clean = Math.round(value * 10) / 10;
  return Number.isInteger(clean) ? String(clean) : clean.toFixed(1);
}

export function isValidAppState(data: unknown): data is AppState {
  if (!data || typeof data !== 'object') return false;
  const obj = data as Record<string, unknown>;
  if (!Array.isArray(obj.courses) || !Array.isArray(obj.classOffers) || !Array.isArray(obj.scenarios)) {
    return false;
  }
  if (!obj.settings || typeof obj.settings !== 'object') return false;
  if (obj.scenarios.length === 0) return false;
  return true;
}

export function isValidUserProfile(data: unknown): data is UserProfileData {
  if (!data || typeof data !== 'object') return false;
  const obj = data as Record<string, unknown>;
  if (typeof obj.schemaVersion !== 'number') return false;
  if (!obj.courseStatuses || typeof obj.courseStatuses !== 'object') return false;
  if (!Array.isArray(obj.scenarios) || obj.scenarios.length === 0) return false;
  if (!obj.settings || typeof obj.settings !== 'object') return false;
  return true;
}

function areArraysEqual(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

function hasCourseStructureChanged(cur: Course, base: Course): boolean {
  return (
    cur.name !== base.name ||
    cur.recommendedPeriod !== base.recommendedPeriod ||
    cur.credits.total !== base.credits.total ||
    cur.credits.theory !== base.credits.theory ||
    cur.credits.practice !== base.credits.practice ||
    cur.category !== base.category ||
    (cur.minCreditsRequired ?? undefined) !== (base.minCreditsRequired ?? undefined) ||
    Boolean(cur.isElectiveSlot) !== Boolean(base.isElectiveSlot) ||
    !areArraysEqual(cur.prerequisites, base.prerequisites) ||
    !areArraysEqual(cur.corequisites, base.corequisites)
  );
}

function serializeOfferForCompare(offer: ClassOffer): string {
  return JSON.stringify({
    courseCode: offer.courseCode,
    name: offer.name,
    professor: offer.professor ?? '',
    notes: offer.notes ?? '',
    difficultyOverride: offer.difficultyOverride ?? null,
    active: offer.active,
    slots: offer.slots.map((s) => ({
      day: s.day,
      startMinutes: s.startMinutes,
      endMinutes: s.endMinutes,
      type: s.type ?? 'Teórica',
    })),
  });
}

function normalizeOffer(offer: ClassOffer): ClassOffer {
  const clamped = clampOptionalDifficulty(offer.difficultyOverride);
  if (clamped === undefined) {
    if ('difficultyOverride' in offer) {
      const copy = { ...offer };
      delete copy.difficultyOverride;
      return copy;
    }
    return offer;
  }
  return { ...offer, difficultyOverride: clamped };
}

/**
 * Extracts only the user's personal memory (progress, difficulty stars, edits,
 * custom courses/offers, scenarios, and settings) so catalog/code updates
 * never overwrite user state.
 */
export function extractUserProfileFromState(state: AppState): UserProfileData {
  const catalogId = state.catalogId ?? DEFAULT_CATALOG_ID;
  const catalog = getCatalogById(catalogId);
  const defaultCourses = catalog.courses;
  const defaultCourseByCode = new Map(defaultCourses.map((c) => [c.code, c]));
  const currentCourseByCode = new Map(state.courses.map((c) => [c.code, c]));

  const courseStatuses: Record<string, Course['status']> = {};
  const courseDifficulties: Record<string, DifficultyLevel> = {};
  const courseOverrides: Record<string, Course> = {};
  const customCourses: Course[] = [];
  const deletedCourseCodes: string[] = [];

  for (const c of state.courses) {
    const diff = clampDifficulty(c.difficulty);
    courseStatuses[c.code] = c.status;
    courseDifficulties[c.code] = diff;

    const base = defaultCourseByCode.get(c.code);
    if (!base) {
      customCourses.push({ ...c, difficulty: diff });
    } else if (hasCourseStructureChanged(c, base)) {
      courseOverrides[c.code] = { ...c, difficulty: diff };
    }
  }

  for (const base of defaultCourses) {
    if (!currentCourseByCode.has(base.code)) {
      deletedCourseCodes.push(base.code);
    }
  }

  const legacyOfferSet = new Set<string>(
    catalogId === DEFAULT_CATALOG_ID ? LEGACY_SEED_OFFER_IDS : []
  );
  const defaultOffers = catalog.classOffers;
  const defaultOfferById = new Map(defaultOffers.map((o) => [o.id, o]));
  const currentOfferById = new Map(state.classOffers.map((o) => [o.id, o]));

  const classOfferOverrides: Record<string, ClassOffer> = {};
  const customClassOffers: ClassOffer[] = [];
  const deletedOfferIds: string[] = [];

  for (const rawOffer of state.classOffers) {
    const offer = normalizeOffer(rawOffer);
    if (legacyOfferSet.has(offer.id)) continue;
    const base = defaultOfferById.get(offer.id);
    if (!base) {
      customClassOffers.push(offer);
    } else if (serializeOfferForCompare(offer) !== serializeOfferForCompare(base)) {
      classOfferOverrides[offer.id] = offer;
    }
  }

  for (const base of defaultOffers) {
    if (!currentOfferById.has(base.id)) {
      deletedOfferIds.push(base.id);
    }
  }

  const hasActive = state.scenarios.some((s) => s.id === state.activeScenarioId);

  return {
    schemaVersion: USER_PROFILE_SCHEMA_VERSION,
    catalogId,
    updatedAt: new Date().toISOString(),
    courseStatuses,
    courseDifficulties,
    courseOverrides,
    customCourses,
    deletedCourseCodes,
    classOfferOverrides,
    customClassOffers,
    deletedOfferIds,
    scenarios: state.scenarios,
    activeScenarioId: hasActive ? state.activeScenarioId : state.scenarios[0].id,
    settings: state.settings,
  };
}

/**
 * Reconstructs live AppState by merging the latest default catalog
 * with the user's separated profile memory.
 */
export function hydrateAppStateFromProfile(profile: UserProfileData): AppState {
  const catalogId = profile.catalogId ?? DEFAULT_CATALOG_ID;
  const catalog = getCatalogById(catalogId);
  const defaultCourses = catalog.courses;
  const deletedCourses = new Set(profile.deletedCourseCodes ?? []);
  const overrides = profile.courseOverrides ?? {};
  const statuses = profile.courseStatuses ?? {};
  const difficulties = profile.courseDifficulties ?? {};

  const hydratedCatalogCourses: Course[] = [];
  const seenCourseCodes = new Set<string>();

  for (const base of defaultCourses) {
    if (deletedCourses.has(base.code)) continue;
    const override = overrides[base.code];
    const merged: Course = override
      ? {
          ...override,
          status: statuses[base.code] ?? override.status ?? base.status,
          difficulty: clampDifficulty(difficulties[base.code] ?? override.difficulty),
        }
      : {
          ...base,
          status: statuses[base.code] ?? base.status,
          difficulty: clampDifficulty(difficulties[base.code] ?? base.difficulty),
        };
    hydratedCatalogCourses.push(merged);
    seenCourseCodes.add(merged.code);
  }

  const customCourses = (profile.customCourses ?? [])
    .filter((c) => !seenCourseCodes.has(c.code))
    .map((c) => ({
      ...c,
      status: statuses[c.code] ?? c.status ?? 'pendente',
      difficulty: clampDifficulty(difficulties[c.code] ?? c.difficulty),
    }));

  const courses = [...hydratedCatalogCourses, ...customCourses];

  const legacyOfferSet = new Set<string>(
    catalogId === DEFAULT_CATALOG_ID ? LEGACY_SEED_OFFER_IDS : []
  );
  const defaultOffers = catalog.classOffers;
  const deletedOffers = new Set(profile.deletedOfferIds ?? []);
  const offerOverrides = profile.classOfferOverrides ?? {};

  const hydratedCatalogOffers: ClassOffer[] = [];
  const seenOfferIds = new Set<string>();

  for (const base of defaultOffers) {
    if (deletedOffers.has(base.id)) continue;
    const offer = normalizeOffer(offerOverrides[base.id] ?? base);
    hydratedCatalogOffers.push(offer);
    seenOfferIds.add(offer.id);
  }

  const customOffers = (profile.customClassOffers ?? [])
    .filter((o) => !legacyOfferSet.has(o.id) && !seenOfferIds.has(o.id))
    .map(normalizeOffer);

  const classOffers = [...hydratedCatalogOffers, ...customOffers];
  const validOfferIds = new Set(classOffers.map((o) => o.id));

  const scenarios = profile.scenarios.map((sc) => ({
    ...sc,
    semesters: sc.semesters.map((sem) => ({
      ...sem,
      selectedCourses: sem.selectedCourses.map((sel) => {
        if (!sel.classOfferId) return sel;
        if (legacyOfferSet.has(sel.classOfferId)) {
          const remapped = LEGACY_OFFER_REMAP[sel.classOfferId] ?? null;
          return {
            ...sel,
            classOfferId: remapped && validOfferIds.has(remapped) ? remapped : null,
          };
        }
        return sel;
      }),
    })),
  }));

  const hasActive = scenarios.some((s) => s.id === profile.activeScenarioId);

  return {
    version: 1,
    catalogId,
    offersSeedVersion: CURRENT_OFFERS_SEED_VERSION,
    courses,
    classOffers,
    scenarios,
    activeScenarioId: hasActive ? profile.activeScenarioId : scenarios[0].id,
    settings: profile.settings,
  };
}

/**
 * Safely migrates persisted AppState to CURRENT_OFFERS_SEED_VERSION in an idempotent way:
 * - Preserves all user courses (statuses, difficulty stars, edits, additions), scenarios, semesters, and custom offers.
 * - Removes only legacy v1 sample offers (LEGACY_SEED_OFFER_IDS).
 * - Merges in the 53 mural offers (skipping any whose id already exists).
 * - Remaps any scenario selectedCourses[].classOfferId referencing legacy v1 IDs.
 */
export function migrateAppState(state: AppState): AppState {
  const catalogId = state.catalogId ?? DEFAULT_CATALOG_ID;
  const catalog = getCatalogById(catalogId);
  const hasActive = state.scenarios.some((s) => s.id === state.activeScenarioId);
  const normalizedActiveId = hasActive ? state.activeScenarioId : state.scenarios[0].id;
  const normalizedCourses = state.courses.map((c) => ({
    ...c,
    difficulty: clampDifficulty(c.difficulty),
  }));

  if ((state.offersSeedVersion ?? 1) >= CURRENT_OFFERS_SEED_VERSION) {
    const needsDiffFix = state.courses.some(
      (c, idx) => c.difficulty !== normalizedCourses[idx].difficulty
    );
    if (normalizedActiveId === state.activeScenarioId && !needsDiffFix && state.catalogId) {
      return state;
    }
    return {
      ...state,
      catalogId,
      courses: normalizedCourses,
      activeScenarioId: normalizedActiveId,
    };
  }

  const legacySet = new Set<string>(
    catalogId === DEFAULT_CATALOG_ID ? LEGACY_SEED_OFFER_IDS : []
  );
  const preservedOffers = state.classOffers.filter((o) => !legacySet.has(o.id)).map(normalizeOffer);
  const existingIds = new Set(preservedOffers.map((o) => o.id));
  const muralOffers = catalog.classOffers.filter((o) => !existingIds.has(o.id));
  const mergedOffers = [...preservedOffers, ...muralOffers];

  const mergedOfferIds = new Set(mergedOffers.map((o) => o.id));

  const migratedScenarios = state.scenarios.map((sc) => ({
    ...sc,
    semesters: sc.semesters.map((sem) => ({
      ...sem,
      selectedCourses: sem.selectedCourses.map((sel) => {
        if (!sel.classOfferId || !legacySet.has(sel.classOfferId)) {
          return sel;
        }
        const mapped = LEGACY_OFFER_REMAP[sel.classOfferId] ?? null;
        return {
          ...sel,
          classOfferId: mapped && mergedOfferIds.has(mapped) ? mapped : null,
        };
      }),
    })),
  }));

  return {
    ...state,
    catalogId,
    offersSeedVersion: CURRENT_OFFERS_SEED_VERSION,
    courses: normalizedCourses,
    classOffers: mergedOffers,
    scenarios: migratedScenarios,
    activeScenarioId: normalizedActiveId,
  };
}

function tryReadUserProfile(key: string): UserProfileData | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (isValidUserProfile(parsed)) return parsed;
  } catch {
    // Ignore parse error and let caller fall back
  }
  return null;
}

function writeSeparatedStorage(profile: UserProfileData): void {
  const catalogId = profile.catalogId ?? DEFAULT_CATALOG_ID;
  const keys = getProfileStorageKeys(catalogId);
  const serialized = JSON.stringify(profile);
  localStorage.setItem(keys.primary, serialized);
  localStorage.setItem(keys.backup, serialized);
  localStorage.setItem(
    CATALOG_META_KEY,
    JSON.stringify({
      catalogId,
      catalogVersion: CURRENT_OFFERS_SEED_VERSION,
      lastSyncedAt: profile.updatedAt,
    })
  );
}

export function loadAppState(catalogId?: string): AppState {
  const targetCatalogId = catalogId ?? getActiveCatalogId();
  const keys = getProfileStorageKeys(targetCatalogId);

  // 1. Primary separated user profile
  const primaryProfile = tryReadUserProfile(keys.primary);
  if (primaryProfile) {
    return hydrateAppStateFromProfile({ ...primaryProfile, catalogId: targetCatalogId });
  }

  // 2. Shadow backup recovery if primary key was cleared or corrupted
  const backupProfile = tryReadUserProfile(keys.backup);
  if (backupProfile) {
    const normalized = { ...backupProfile, catalogId: targetCatalogId };
    try {
      localStorage.setItem(keys.primary, JSON.stringify(normalized));
    } catch {
      // Ignore quota errors
    }
    return hydrateAppStateFromProfile(normalized);
  }

  // 3. Automatic migration from legacy v1 full-state storage (default catalog only)
  if (targetCatalogId === DEFAULT_CATALOG_ID) {
    try {
      const legacyRaw = localStorage.getItem(STORAGE_KEY);
      if (legacyRaw) {
        const parsed = JSON.parse(legacyRaw);
        if (isValidAppState(parsed)) {
          const migrated = migrateAppState(parsed);
          const profile = extractUserProfileFromState(migrated);
          try {
            writeSeparatedStorage(profile);
          } catch {
            // Ignore quota errors
          }
          return hydrateAppStateFromProfile(profile);
        }
      }
    } catch {
      // Fallback to default seed on corrupt legacy storage
    }
  }

  return createDefaultStateForCatalog(targetCatalogId, false);
}

export function saveAppState(state: AppState): void {
  try {
    const profile = extractUserProfileFromState(state);
    writeSeparatedStorage(profile);
  } catch {
    // Ignore quota errors gracefully
  }
}

export function createBackupPayload(state: AppState): UserProfileBackupFile {
  return {
    format: 'gradepro-user-profile',
    schemaVersion: USER_PROFILE_SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    profile: extractUserProfileFromState(state),
  };
}

export function parseBackupPayload(data: unknown): AppState | null {
  if (!data || typeof data !== 'object') return null;
  const obj = data as Record<string, unknown>;

  if (obj.format === 'gradepro-user-profile' && isValidUserProfile(obj.profile)) {
    return hydrateAppStateFromProfile(obj.profile);
  }

  if (isValidUserProfile(data)) {
    return hydrateAppStateFromProfile(data);
  }

  if (isValidAppState(data)) {
    return migrateAppState(data);
  }

  return null;
}

export function clearCatalogOverridesKeepingUser(state: AppState): AppState {
  const profile = extractUserProfileFromState(state);
  const cleanedProfile: UserProfileData = {
    ...profile,
    courseOverrides: {},
    deletedCourseCodes: [],
    classOfferOverrides: {},
    deletedOfferIds: [],
  };
  return hydrateAppStateFromProfile(cleanedProfile);
}
