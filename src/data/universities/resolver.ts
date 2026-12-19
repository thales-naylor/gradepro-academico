import type { ClassOffer, Course, CourseCredits, CourseStatus, TimeSlot } from '../../types';
import { parseQuickSlots } from '../../utils/slotParser';
import ufrjEelCurriculum from './ufrj/curricula/ufrj-eel.json';
import type {
  CurriculumDefinition,
  ResolveCurriculumOptions,
  ResolvedCurriculum,
  UniversityCourseIndexEntry,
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
// Catalogo "nucleo" de disciplinas (curado a mao) — sempre carregado de imediato.
const subjectsModules = import.meta.glob<UniversitySubjectsMap>('./*/subjects.json', {
  eager: true,
  import: 'default',
});
// Disciplinas extras separadas por prefixo (./ufrj/subjects/MAC.json) — carregadas sob demanda junto com o curso.
const subjectShardLoaders = import.meta.glob<UniversitySubjectsMap>('./*/subjects/*.json', {
  import: 'default',
});
// Curriculos: apenas o curso padrao (ufrj-eel, importado acima) entra no bundle inicial;
// todos os demais sao baixados sob demanda (1 arquivo por curso, so quando alguem escolhe o curso).
const lazyCurriculaLoaders = import.meta.glob<CurriculumDefinition>('./*/curricula/*.json', {
  import: 'default',
});
// Ofertas: so as da UFRJ (curso padrao) vao no bundle inicial; as demais universidades sao sob demanda.
const eagerOffersModules = import.meta.glob<UniversityOfferRecord[]>('./ufrj/offers/*.json', {
  eager: true,
  import: 'default',
});
const lazyOffersLoaders = import.meta.glob<UniversityOfferRecord[]>('./*/offers/*.json', {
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

/** Curriculos ja disponiveis em memoria (eager + baixados sob demanda), por caminho `./<uni>/curricula/<id>.json`. */
const loadedCurricula = new Map<string, CurriculumDefinition>([
  ['./ufrj/curricula/ufrj-eel.json', ufrjEelCurriculum as CurriculumDefinition],
]);
/** Disciplinas de shards ja baixados, por universidade. */
const loadedShardSubjects = new Map<string, UniversitySubjectsMap>();
const loadedShardKeys = new Set<string>();
/** Ofertas de turmas ja disponiveis em memoria (eager + baixadas sob demanda por universidade/semestre). */
const loadedOffers = new Map<string, UniversityOfferRecord[]>(Object.entries(eagerOffersModules));
const pendingLoads = new Map<string, Promise<ResolvedCurriculum | null>>();
const resolvedCatalogCache = new Map<string, ResolvedCurriculum>();

export function subjectShardPrefix(code: string): string {
  return code.slice(0, 3).toUpperCase().replace(/[^A-Z0-9]/g, '_');
}

export function getUniversitySubjects(universityId: string): UniversitySubjectsMap {
  const core = subjectsModules[`./${universityId}/subjects.json`] ?? {};
  const extra = loadedShardSubjects.get(universityId);
  return extra ? { ...extra, ...core } : core;
}

export function getUniversityOffers(
  universityId: string,
  term?: string
): UniversityOfferRecord[] {
  const uni = getUniversity(universityId);
  const resolvedTerm = term ?? uni?.currentTerm;
  if (!resolvedTerm) return [];
  const raw = loadedOffers.get(`./${universityId}/offers/${resolvedTerm}.json`);
  if (!Array.isArray(raw)) return [];
  return deduplicateOffers(raw);
}

/** Retorna a grade curricular se ja estiver em memoria (cursos sob demanda precisam de `loadBuiltInCurriculum` antes). */
export function getCurriculumDefinition(
  universityId: string,
  courseId: string
): CurriculumDefinition | null {
  const direct = loadedCurricula.get(`./${universityId}/curricula/${courseId}.json`);
  if (direct) return direct;

  // Fallback: match by id or legacyCatalogId inside this university folder
  const prefix = `./${universityId}/curricula/`;
  for (const [path, def] of loadedCurricula.entries()) {
    if (!path.startsWith(prefix)) continue;
    if (def.id === courseId || def.legacyCatalogId === courseId) return def;
  }
  return null;
}

/** Localiza um curso built-in apenas pelos metadados leves de university.json (sem baixar a grade). */
export function findBuiltInCourseEntry(
  catalogId: string
): { university: UniversityMetadata; entry: UniversityCourseIndexEntry } | null {
  for (const uni of listUniversities()) {
    const entry = uni.courses.find((c) => c.id === catalogId);
    if (entry) return { university: uni, entry };
  }
  return null;
}

function curriculumPath(universityId: string, courseId: string): string {
  return `./${universityId}/curricula/${courseId}.json`;
}

/** True se a grade do curso ja esta pronta para uso sincrono (nao precisa baixar nada). */
export function isBuiltInCurriculumLoaded(catalogId: string): boolean {
  const found = findBuiltInCourseEntry(catalogId);
  if (!found) return true; // nao e built-in (custom) -> nada a carregar
  return loadedCurricula.has(curriculumPath(found.university.id, found.entry.id));
}

async function ensureShardLoaded(universityId: string, shardPath: string): Promise<void> {
  if (loadedShardKeys.has(shardPath)) return;
  const shardLoader = subjectShardLoaders[shardPath];
  if (!shardLoader) return;
  const shard = await shardLoader();
  loadedShardKeys.add(shardPath);
  loadedShardSubjects.set(universityId, {
    ...(loadedShardSubjects.get(universityId) ?? {}),
    ...shard,
  });
}

async function ensureOffersLoaded(university: UniversityMetadata): Promise<void> {
  const offersPath = `./${university.id}/offers/${university.currentTerm}.json`;
  if (loadedOffers.has(offersPath)) return;
  const offLoader = lazyOffersLoaders[offersPath];
  if (!offLoader) return;
  const recs = await offLoader();
  if (Array.isArray(recs)) loadedOffers.set(offersPath, recs);
}

/**
 * Baixa o catalogo inteiro de disciplinas da universidade + as turmas do periodo atual.
 * Usado para incluir no fluxograma qualquer disciplina da universidade (eletiva livre).
 */
export async function loadUniversityWideCatalog(universityId: string): Promise<{
  subjects: UniversitySubjectsMap;
  offers: UniversityOfferRecord[];
} | null> {
  const university = getUniversity(universityId);
  if (!university) return null;
  const prefix = `./${university.id}/subjects/`;
  await Promise.all([
    ...Object.keys(subjectShardLoaders)
      .filter((p) => p.startsWith(prefix))
      .map((p) => ensureShardLoaded(university.id, p)),
    ensureOffersLoaded(university),
  ]);
  return {
    subjects: getUniversitySubjects(university.id),
    offers: getUniversityOffers(university.id),
  };
}

/**
 * Monta uma disciplina avulsa da universidade (categoria `livre`, ja incluida no plano do aluno)
 * com as turmas dela no periodo atual, reaproveitando o mesmo join do resolver.
 */
export function buildUniversityElective(
  universityId: string,
  courseCode: string,
  recommendedPeriod: number
): { course: Course; classOffers: ClassOffer[] } | null {
  const university = getUniversity(universityId);
  const code = courseCode.trim().toUpperCase();
  const subjects = getUniversitySubjects(universityId);
  if (!university || !subjects[code]) return null;
  const resolved = resolveCurriculumFromRawData(
    university,
    subjects,
    {
      id: `${universityId}-avulsa`,
      name: 'Disciplina avulsa',
      totalPeriods: Math.max(1, recommendedPeriod),
      curriculum: [
        { courseCode: code, recommendedPeriod, category: 'livre', prerequisites: [], corequisites: [] },
      ],
    },
    getUniversityOffers(universityId),
    university.currentTerm,
    { startBlank: true }
  );
  return {
    course: { ...resolved.courses[0], inStudentPlan: true },
    classOffers: resolved.classOffers,
  };
}

/** Versao leve de um curso built-in ainda nao baixado: so metadados (nome, periodos, creditos). */
function createCurriculumStub(
  university: UniversityMetadata,
  entry: UniversityCourseIndexEntry
): ResolvedCurriculum {
  return {
    id: entry.id,
    universityId: university.id,
    term: university.currentTerm,
    sigaOid: entry.sigaOid,
    name: entry.name,
    shortName: entry.shortName ?? `${entry.name} (${university.shortName})`,
    institution: university.shortName,
    totalPeriods: entry.totalPeriods,
    totalCredits: entry.totalCredits ?? 0,
    isBuiltIn: true,
    isStub: true,
    courses: [],
    classOffers: [],
    legacyOfferIdMap: {},
    defaultSettings: {
      currentPeriod: 1,
      currentSemesterLabel: university.currentTermLabel ?? termToDisplayLabel(university.currentTerm),
      maxCreditsWarning: university.defaultCreditsWarning ?? 26,
      maxCreditsLimit:
        university.maxCreditsPerTerm === null
          ? 0
          : (university.maxCreditsPerTerm ?? 32),
    },
  };
}

/**
 * Baixa (uma unica vez) a grade do curso + as disciplinas dele e devolve o catalogo completo.
 * Cursos que ja estao no bundle resolvem imediatamente.
 */
export function loadBuiltInCurriculum(catalogId: string): Promise<ResolvedCurriculum | null> {
  const found = findBuiltInCourseEntry(catalogId);
  if (!found) return Promise.resolve(null);
  const { university, entry } = found;
  const path = curriculumPath(university.id, entry.id);

  const existing = pendingLoads.get(path);
  if (existing) return existing;

  const job = (async () => {
    if (!loadedCurricula.has(path)) {
      const loader = lazyCurriculaLoaders[path];
      if (!loader) return null;
      const def = await loader();

      // Disciplinas do curso: baixa somente os shards (prefixos) que ele usa + ofertas do periodo da universidade
      const prefixes = new Set(def.curriculum.map((ref) => subjectShardPrefix(ref.courseCode)));
      await Promise.all([
        ...[...prefixes].map((prefix) =>
          ensureShardLoaded(university.id, `./${university.id}/subjects/${prefix}.json`)
        ),
        ensureOffersLoaded(university),
      ]);
      loadedCurricula.set(path, def);
      resolvedCatalogCache.delete(entry.id);
    }
    return resolveCachedCatalog(university, entry);
  })();

  pendingLoads.set(path, job);
  job.then(
    () => pendingLoads.delete(path),
    () => pendingLoads.delete(path)
  );
  return job;
}

function resolveCachedCatalog(
  university: UniversityMetadata,
  entry: UniversityCourseIndexEntry
): ResolvedCurriculum {
  const cached = resolvedCatalogCache.get(entry.id);
  if (cached) return cached;
  const loaded = loadedCurricula.has(curriculumPath(university.id, entry.id));
  const catalog = loaded
    ? resolveCurriculum(university.id, entry.id, university.currentTerm)
    : createCurriculumStub(university, entry);
  resolvedCatalogCache.set(entry.id, catalog);
  return catalog;
}

/**
 * Pure join function: combines university metadata, universal subjects catalog,
 * a course curriculum definition, and a term's deduplicated class offers into
 * a complete UI-ready ResolvedCurriculum (CourseCatalog).
 */
const ELECTIVE_SLOT_CHUNK_CREDITS = 4;

/**
 * Generic elective slots like "Eletivas livres - 28 cr" become ~4-credit pieces, because each
 * chosen elective discounts one whole slot and the balancer places a slot in a single semester.
 * The first piece keeps the original code; the others get ".2", ".3"... and inherit the saved
 * status of the original slot (see hydrateAppStateFromProfile).
 */
export function electiveSlotParentCode(course: Pick<Course, 'code' | 'isElectiveSlot'>): string {
  return course.isElectiveSlot ? course.code.replace(/\.\d+$/, '') : course.code;
}

export function splitLargeElectiveSlot(course: Course): Course[] {
  const total = course.credits.total;
  if (total <= 2 * ELECTIVE_SLOT_CHUNK_CREDITS) return [course];
  const pieces = Math.ceil(total / ELECTIVE_SLOT_CHUNK_CREDITS);
  return Array.from({ length: pieces }, (_, i) => {
    const cr = i < pieces - 1 ? ELECTIVE_SLOT_CHUNK_CREDITS : total - ELECTIVE_SLOT_CHUNK_CREDITS * (pieces - 1);
    const theory = Math.round((cr * course.credits.theory) / total);
    const code = i === 0 ? course.code : `${course.code}.${i + 1}`;
    return {
      ...course,
      id: code,
      code,
      name: `${course.name} (${i + 1}/${pieces})`,
      credits: { total: cr, theory, practice: cr - theory },
    };
  });
}

export function resolveCurriculumFromRawData(
  university: UniversityMetadata,
  subjects: UniversitySubjectsMap,
  curriculumDef: CurriculumDefinition,
  rawOffers: UniversityOfferRecord[],
  term: string,
  options?: ResolveCurriculumOptions
): ResolvedCurriculum {
  const startBlank = options?.startBlank ?? false;

  const courses: Course[] = curriculumDef.curriculum.flatMap((ref) => {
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

    const course: Course = {
      id: code,
      code,
      name: ref.nameOverride ?? subject?.name ?? code,
      recommendedPeriod: ref.recommendedPeriod,
      credits,
      category: ref.category,
      prerequisites: [...ref.prerequisites],
      corequisites: [...ref.corequisites],
      ...(ref.equivalentCodes && ref.equivalentCodes.length > 0
        ? { equivalentCodes: [...ref.equivalentCodes] }
        : {}),
      minCreditsRequired: ref.minCreditsRequired,
      status,
      difficulty,
      ...(isElectiveSlot ? { isElectiveSlot: true } : {}),
    };
    return isElectiveSlot ? splitLargeElectiveSlot(course) : [course];
  });

  const courseCodeSet = new Set(courses.map((c) => c.code));
  // Map equivalent discipline codes -> target course codes in this curriculum (1-to-1 OR pool)
  const equivToTargets = new Map<string, string[]>();
  for (const c of courses) {
    if (!c.equivalentCodes || c.equivalentCodes.length === 0) continue;
    for (const rawEq of c.equivalentCodes) {
      const eq = rawEq.trim().toUpperCase();
      if (!eq || eq === c.code) continue;
      const list = equivToTargets.get(eq) ?? [];
      if (!list.includes(c.code)) list.push(c.code);
      equivToTargets.set(eq, list);
    }
  }

  const dedupedOffers = deduplicateOffers(rawOffers);
  const legacyOfferIdMap: Record<string, string> = {};
  const classOffers: ClassOffer[] = [];
  const addedOfferIds = new Set<string>();

  for (const rec of dedupedOffers) {
    const code = rec.courseCode.trim().toUpperCase();
    const isDirect = courseCodeSet.has(code);
    const equivTargets = equivToTargets.get(code) ?? [];
    if (!isDirect && equivTargets.length === 0) continue;

    const slots = resolveOfferSlots(rec);
    if (slots.length === 0) continue;

    const pushOffer = (targetCode: string, isEquiv: boolean) => {
      const offerId = isEquiv ? `${rec.id}--eq-${targetCode.toLowerCase()}` : rec.id;
      if (addedOfferIds.has(offerId)) return;
      addedOfferIds.add(offerId);

      if (!isEquiv && rec.legacyId) {
        legacyOfferIdMap[rec.legacyId] = rec.id;
      }

      const offer: ClassOffer = {
        id: offerId,
        courseCode: targetCode,
        ...(isEquiv ? { sourceCourseCode: code } : {}),
        name: isEquiv ? `${rec.name.trim()} (Equiv. ${code})` : rec.name.trim(),
        active: rec.active !== false,
        slots: slots.map((s, idx) => ({ ...s, id: `${offerId}-s${idx + 1}` })),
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
    };

    if (isDirect) pushOffer(code, false);
    for (const targetCode of equivTargets) {
      pushOffer(targetCode, true);
    }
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
      maxCreditsLimit:
        curriculumDef.maxCreditsPerTerm === null
          ? 0
          : curriculumDef.maxCreditsPerTerm !== undefined
            ? curriculumDef.maxCreditsPerTerm
            : university.maxCreditsPerTerm === null
              ? 0
              : (university.maxCreditsPerTerm ?? 32),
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
      // Cursos ainda nao baixados aparecem como "stub" leve (nome/periodos/creditos)
      all.push(resolveCachedCatalog(uni, entry));
    }
  }
  return all;
}

/**
 * Finds a built-in resolved curriculum by canonical id (e.g. "ufrj-eel")
 * or legacy catalog id (e.g. "ufrj-eng-eletronica").
 */
export function findBuiltInCurriculumById(catalogId: string): ResolvedCurriculum | null {
  const direct = findBuiltInCourseEntry(catalogId);
  if (direct) return resolveCachedCatalog(direct.university, direct.entry);
  // Compatibilidade: id legado (ex.: "ufrj-eng-eletronica") das grades que ja estao em memoria
  for (const uni of listUniversities()) {
    const def = getCurriculumDefinition(uni.id, catalogId);
    if (def) return resolveCachedCatalog(uni, { id: def.id, name: def.name, totalPeriods: def.totalPeriods });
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
