import type { ClassOffer, Course, CourseCredits, CourseStatus, TimeSlot } from '../../types';
import { parseQuickSlots } from '../../utils/slotParser';
import type {
  CurriculumDefinition,
  ResolveCurriculumOptions,
  ResolvedCurriculum,
  UniversityMetadata,
  UniversityOfferRecord,
  UniversitySubject,
  UniversitySubjectsMap,
} from './types';

// Auto-discover normalized university JSON files at build/test time (works in Vite, Vitest & singlefile portable build)
const universityModules = import.meta.glob<UniversityMetadata>('./*/university.json', {
  eager: true,
  import: 'default',
});
const subjectsModules = import.meta.glob<UniversitySubjectsMap>('./*/subjects.json', {
  eager: true,
  import: 'default',
});
const curriculaModules = import.meta.glob<CurriculumDefinition>('./*/curricula/*.json', {
  eager: true,
  import: 'default',
});
const offersModules = import.meta.glob<UniversityOfferRecord[]>('./*/offers/*.json', {
  eager: true,
  import: 'default',
});

function clampDifficultyRaw(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 3;
  const snapped = Math.round(value * 2) / 2;
  if (snapped < 0.5) return 0.5;
  if (snapped > 5) return 5;
  return snapped;
}

function normalizeSubjectCredits(
  raw: UniversitySubject['credits'] | [number, number, number] | undefined
): CourseCredits {
  if (Array.isArray(raw)) {
    const theory = Math.max(0, Number(raw[1]) || 0);
    const practice = Math.max(0, Number(raw[2]) || 0);
    const total = Math.max(0, Number(raw[0]) || theory + practice);
    return { total, theory, practice };
  }
  if (raw && typeof raw === 'object') {
    const theory = Math.max(0, Number(raw.theory) || 0);
    const practice = Math.max(0, Number(raw.practice) || 0);
    const total = Math.max(0, Number(raw.total) || theory + practice);
    return { total, theory, practice };
  }
  return { total: 4, theory: 4, practice: 0 };
}

function termToDisplayLabel(term: string): string {
  return term.replace('-', '.');
}

function resolveOfferSlots(record: UniversityOfferRecord): TimeSlot[] {
  if (typeof record.schedule === 'string' && record.schedule.trim()) {
    const parsed = parseQuickSlots(record.schedule);
    return parsed.slots.map((s, idx) => ({
      ...s,
      id: `${record.id}-s${idx + 1}`,
    }));
  }
  if (Array.isArray(record.slots)) {
    return record.slots.map((s, idx) => ({
      ...s,
      id: s.id || `${record.id}-s${idx + 1}`,
    }));
  }
  return [];
}

/**
 * Deduplicates raw university offers by (courseCode, name), preserving the first occurrence.
 */
export function deduplicateOffers(offers: UniversityOfferRecord[]): UniversityOfferRecord[] {
  const seen = new Set<string>();
  const result: UniversityOfferRecord[] = [];
  for (const off of offers) {
    const key = `${off.courseCode.trim().toUpperCase()}::${off.name.trim().toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(off);
  }
  return result;
}

export function listUniversities(): UniversityMetadata[] {
  return Object.values(universityModules);
}

export function getUniversity(universityId: string): UniversityMetadata | null {
  const direct = universityModules[`./${universityId}/university.json`];
  if (direct) return direct;
  return Object.values(universityModules).find((u) => u.id === universityId) ?? null;
}

export function getUniversitySubjects(universityId: string): UniversitySubjectsMap {
  return subjectsModules[`./${universityId}/subjects.json`] ?? {};
}

export function getUniversityOffers(
  universityId: string,
  term?: string
): UniversityOfferRecord[] {
  const uni = getUniversity(universityId);
  const resolvedTerm = term ?? uni?.currentTerm;
  if (!resolvedTerm) return [];
  const raw = offersModules[`./${universityId}/offers/${resolvedTerm}.json`];
  if (!Array.isArray(raw)) return [];
  return deduplicateOffers(raw);
}

export function getCurriculumDefinition(
  universityId: string,
  courseId: string
): CurriculumDefinition | null {
  const direct = curriculaModules[`./${universityId}/curricula/${courseId}.json`];
  if (direct) return direct;

  // Fallback: match by id or legacyCatalogId inside this university folder
  const prefix = `./${universityId}/curricula/`;
  for (const [path, def] of Object.entries(curriculaModules)) {
    if (!path.startsWith(prefix)) continue;
    if (def.id === courseId || def.legacyCatalogId === courseId) return def;
  }
  return null;
}

/**
 * Pure join function: combines university metadata, universal subjects catalog,
 * a course curriculum definition, and a term's deduplicated class offers into
 * a complete UI-ready ResolvedCurriculum (CourseCatalog).
 */
export function resolveCurriculumFromRawData(
  university: UniversityMetadata,
  subjects: UniversitySubjectsMap,
  curriculumDef: CurriculumDefinition,
  rawOffers: UniversityOfferRecord[],
  term: string,
  options?: ResolveCurriculumOptions
): ResolvedCurriculum {
  const startBlank = options?.startBlank ?? false;

  const courses: Course[] = curriculumDef.curriculum.map((ref) => {
    const code = ref.courseCode.trim().toUpperCase();
    const subject = subjects[code];
    const credits = normalizeSubjectCredits(ref.creditsOverride ?? subject?.credits);
    const difficulty = clampDifficultyRaw(
      ref.defaultDifficultyOverride ?? subject?.defaultDifficulty ?? 3
    );

    let status: CourseStatus = 'pendente';
    if (options?.statusResolver) {
      status = options.statusResolver(ref);
    } else if (!startBlank && curriculumDef.defaultCurrentPeriod && curriculumDef.defaultCurrentPeriod > 1) {
      if (ref.recommendedPeriod < curriculumDef.defaultCurrentPeriod) {
        status = 'concluida';
      } else if (ref.recommendedPeriod === curriculumDef.defaultCurrentPeriod) {
        status = 'cursando';
      }
    }

    const isElectiveSlot =
      ref.isElectiveSlot ?? subject?.isElectiveSlot ?? (code.startsWith('OPT-') ? true : undefined);

    return {
      id: code,
      code,
      name: subject?.name ?? code,
      recommendedPeriod: ref.recommendedPeriod,
      credits,
      category: ref.category,
      prerequisites: [...ref.prerequisites],
      corequisites: [...ref.corequisites],
      minCreditsRequired: ref.minCreditsRequired,
      status,
      difficulty,
      ...(isElectiveSlot ? { isElectiveSlot: true } : {}),
    };
  });

  const courseCodeSet = new Set(courses.map((c) => c.code));
  const dedupedOffers = deduplicateOffers(rawOffers);
  const legacyOfferIdMap: Record<string, string> = {};
  const classOffers: ClassOffer[] = [];

  for (const rec of dedupedOffers) {
    const code = rec.courseCode.trim().toUpperCase();
    if (!courseCodeSet.has(code)) continue;

    const slots = resolveOfferSlots(rec);
    if (slots.length === 0) continue;

    if (rec.legacyId) {
      legacyOfferIdMap[rec.legacyId] = rec.id;
    }

    const offer: ClassOffer = {
      id: rec.id,
      courseCode: code,
      name: rec.name.trim(),
      active: rec.active !== false,
      slots,
    };

    if (typeof rec.professor === 'string' && rec.professor.trim()) {
      offer.professor = rec.professor.trim();
    }
    if (typeof rec.notes === 'string' && rec.notes.trim()) {
      offer.notes = rec.notes.trim();
    }
    if (typeof rec.difficultyOverride === 'number' && Number.isFinite(rec.difficultyOverride)) {
      offer.difficultyOverride = clampDifficultyRaw(rec.difficultyOverride);
    }

    classOffers.push(offer);
  }

  const computedTotalCredits = courses.reduce((sum, c) => sum + c.credits.total, 0);
  const maxPeriod = Math.max(
    curriculumDef.totalPeriods || 8,
    ...courses.map((c) => c.recommendedPeriod || 1),
    1
  );

  return {
    id: curriculumDef.id,
    legacyCatalogId: curriculumDef.legacyCatalogId,
    universityId: university.id,
    term,
    sigaOid: curriculumDef.sigaOid,
    name: curriculumDef.name,
    shortName: curriculumDef.shortName ?? `${curriculumDef.name} (${university.shortName})`,
    institution: university.shortName,
    totalPeriods: maxPeriod,
    totalCredits: curriculumDef.totalCredits ?? computedTotalCredits,
    description: curriculumDef.description,
    isBuiltIn: true,
    courses,
    classOffers,
    legacyOfferIdMap,
    defaultSettings: {
      currentPeriod: startBlank ? 1 : (curriculumDef.defaultCurrentPeriod ?? 1),
      currentSemesterLabel: university.currentTermLabel ?? termToDisplayLabel(term),
      maxCreditsWarning: university.defaultCreditsWarning ?? 26,
      maxCreditsLimit: curriculumDef.maxCreditsPerTerm ?? university.maxCreditsPerTerm ?? 32,
    },
  };
}

/**
 * Resolves a full course curriculum by joining:
 *   universities/<universityId>/university.json
 * + universities/<universityId>/subjects.json
 * + universities/<universityId>/curricula/<courseId>.json
 * + universities/<universityId>/offers/<term>.json
 */
export function resolveCurriculum(
  universityId: string,
  courseId: string,
  term?: string,
  options?: ResolveCurriculumOptions
): ResolvedCurriculum {
  const university = getUniversity(universityId);
  if (!university) {
    throw new Error(`Universidade não encontrada: "${universityId}"`);
  }

  const curriculumDef = getCurriculumDefinition(universityId, courseId);
  if (!curriculumDef) {
    throw new Error(
      `Grade curricular não encontrada para curso "${courseId}" em "${universityId}"`
    );
  }

  const resolvedTerm = term ?? university.currentTerm;
  const subjects = getUniversitySubjects(universityId);
  const offers = getUniversityOffers(universityId, resolvedTerm);

  return resolveCurriculumFromRawData(
    university,
    subjects,
    curriculumDef,
    offers,
    resolvedTerm,
    options
  );
}

/**
 * Resolves every built-in course registered across all universities.
 */
export function resolveAllBuiltInCatalogs(): ResolvedCurriculum[] {
  const all: ResolvedCurriculum[] = [];
  for (const uni of listUniversities()) {
    for (const entry of uni.courses) {
      const def = getCurriculumDefinition(uni.id, entry.id);
      if (!def) continue;
      all.push(resolveCurriculum(uni.id, entry.id, uni.currentTerm));
    }
  }
  return all;
}

/**
 * Finds a built-in resolved curriculum by canonical id (e.g. "ufrj-eel")
 * or legacy catalog id (e.g. "ufrj-eng-eletronica").
 */
export function findBuiltInCurriculumById(catalogId: string): ResolvedCurriculum | null {
  for (const uni of listUniversities()) {
    const def = getCurriculumDefinition(uni.id, catalogId);
    if (def) {
      return resolveCurriculum(uni.id, def.id, uni.currentTerm);
    }
  }
  return null;
}

/**
 * Returns a flat map of every legacy offer ID -> canonical offer ID across built-in universities.
 */
export function getGlobalLegacyOfferIdMap(): Record<string, string> {
  const merged: Record<string, string> = {};
  for (const cat of resolveAllBuiltInCatalogs()) {
    Object.assign(merged, cat.legacyOfferIdMap);
  }
  return merged;
}
