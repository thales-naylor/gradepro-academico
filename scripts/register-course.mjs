import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const VALID_CATEGORIES = new Set(['obrigatoria', 'restrita', 'condicionada', 'livre']);
const VALID_DAYS = new Set(['SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SAB']);

/**
 * Converts a string into a safe lowercase kebab-case slug (ASCII only).
 */
export function slugify(input, fallback = 'item') {
  const cleaned = String(input ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return cleaned || fallback;
}

function clampDifficulty(value, fallback = 3) {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  const snapped = Math.round(num * 2) / 2;
  if (snapped < 0.5) return 0.5;
  if (snapped > 5) return 5;
  return snapped;
}

function formatMinutesCompact(totalMinutes) {
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  const hh = String(h).padStart(2, '0');
  return m === 0 ? hh : `${hh}:${String(m).padStart(2, '0')}`;
}

export function formatSlotsToSchedule(slots) {
  if (!Array.isArray(slots) || slots.length === 0) return '';
  const parts = [];
  for (const s of slots) {
    if (!s || typeof s !== 'object') continue;
    const day = String(s.day ?? '').trim().toUpperCase();
    if (!VALID_DAYS.has(day)) continue;
    const start = Number(s.startMinutes);
    const end = Number(s.endMinutes);
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) continue;
    const suffix = s.type && String(s.type).trim() && String(s.type).trim() !== 'Teórica'
      ? ` (${String(s.type).trim()})`
      : '';
    parts.push(`${day} ${formatMinutesCompact(start)}-${formatMinutesCompact(end)}${suffix}`);
  }
  return parts.join(', ');
}

function normalizeCredits(raw) {
  if (Array.isArray(raw)) {
    const theory = Math.max(0, Number(raw[1]) || 0);
    const practice = Math.max(0, Number(raw[2]) || 0);
    const total = Math.max(0, Number(raw[0]) || theory + practice);
    return [total, theory, practice];
  }
  if (raw && typeof raw === 'object') {
    const theory = Math.max(0, Number(raw.theory) || 0);
    const practice = Math.max(0, Number(raw.practice) || 0);
    const total = Math.max(0, Number(raw.total) || theory + practice);
    return [total, theory, practice];
  }
  if (typeof raw === 'number' && Number.isFinite(raw) && raw >= 0) {
    return [raw, raw, 0];
  }
  return [4, 4, 0];
}

function normalizeCategory(raw) {
  const v = String(raw ?? '').trim().toLowerCase();
  if (VALID_CATEGORIES.has(v)) return v;
  if (v.includes('obrig')) return 'obrigatoria';
  if (v.includes('cond')) return 'condicionada';
  if (v.includes('livre') || v.includes('complem')) return 'livre';
  if (v.includes('restr') || v.includes('elet') || v.includes('opt')) return 'restrita';
  return 'obrigatoria';
}

function normalizeCodeArray(raw) {
  if (!Array.isArray(raw)) return [];
  const seen = new Set();
  const out = [];
  for (const item of raw) {
    const code = String(item ?? '').trim().toUpperCase();
    if (!code || seen.has(code)) continue;
    seen.add(code);
    out.push(code);
  }
  return out;
}

/**
 * Extracts GitHub user-attachment JSON links from an issue body, if any.
 */
export function extractAttachmentJsonUrls(text) {
  const urls = [];
  const regex = /https:\/\/github\.com\/user-attachments\/files\/\d+\/[^\s)\]"']+\.json/gi;
  let m;
  while ((m = regex.exec(String(text ?? ''))) !== null) {
    if (!urls.includes(m[0])) urls.push(m[0]);
  }
  return urls;
}

/**
 * Extracts a JSON payload from either raw JSON text or a Markdown GitHub Issue body
 * containing one or more fenced ```json ... ``` blocks.
 */
export function extractCourseJsonFromText(rawText) {
  const trimmed = String(rawText ?? '').trim();
  if (!trimmed) {
    return { ok: false, error: 'Conteúdo vazio. Cole o JSON do curso ou anexe um arquivo .json.' };
  }

  // 1. Try direct JSON parse
  try {
    const parsed = JSON.parse(trimmed);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return { ok: true, data: parsed };
    }
  } catch {
    // Fall through to markdown fenced block extraction
  }

  // 2. Scan fenced code blocks in markdown (preferring ```json blocks)
  const fenceRegex = /```(?:json)?\s*\r?\n([\s\S]*?)\r?\n```/gi;
  const candidates = [];
  let match;
  while ((match = fenceRegex.exec(trimmed)) !== null) {
    candidates.push(match[1].trim());
  }

  let lastParseError = null;
  for (const block of candidates) {
    if (!block) continue;
    try {
      const parsed = JSON.parse(block);
      if (
        parsed &&
        typeof parsed === 'object' &&
        !Array.isArray(parsed) &&
        (Array.isArray(parsed.courses) || Array.isArray(parsed.curriculum))
      ) {
        return { ok: true, data: parsed };
      }
    } catch (err) {
      lastParseError = err instanceof Error ? err.message : String(err);
    }
  }

  if (candidates.length > 0 && lastParseError) {
    return {
      ok: false,
      error: `Bloco JSON encontrado na issue, mas com erro de sintaxe: ${lastParseError}`,
    };
  }

  // 3. Fallback: extract bare JSON object pasted directly in Markdown without ``` fences
  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    const slice = trimmed.slice(firstBrace, lastBrace + 1);
    try {
      const parsed = JSON.parse(slice);
      if (
        parsed &&
        typeof parsed === 'object' &&
        !Array.isArray(parsed) &&
        (Array.isArray(parsed.courses) || Array.isArray(parsed.curriculum))
      ) {
        return { ok: true, data: parsed };
      }
    } catch (err) {
      return {
        ok: false,
        error: `JSON encontrado na descrição da issue, mas incompleto ou com erro de sintaxe: ${
          err instanceof Error ? err.message : String(err)
        }`,
      };
    }
  }

  return {
    ok: false,
    error:
      'Nenhum JSON de curso válido encontrado. Cole o JSON do curso na descrição da issue (com ou sem bloco ```json) ou anexe um arquivo .json.',
  };
}

/**
 * Validates and normalizes a submitted course JSON into the GradePro university schema.
 */
export function validateAndNormalizeSubmission(rawObj) {
  if (!rawObj || typeof rawObj !== 'object' || Array.isArray(rawObj)) {
    return { ok: false, error: 'O JSON precisa ser um objeto válido.' };
  }

  // Support both batch format ({ name, institution, courses, classOffers })
  // and normalized format ({ university, subjects, curriculum, offers })
  const isNormalizedInput = Array.isArray(rawObj.curriculum) && rawObj.subjects && typeof rawObj.subjects === 'object';

  let courseName = '';
  let institution = '';
  let universityFullName = '';
  let totalPeriodsInput = 8;
  let maxCreditsPerTerm = 32;
  let term = '2026-2';
  let sigaOid = undefined;
  let description = undefined;
  let explicitUniversityId = undefined;
  let explicitCourseId = undefined;
  let rawCourses = [];
  let rawOffers = [];

  if (isNormalizedInput) {
    const uni = rawObj.university && typeof rawObj.university === 'object' ? rawObj.university : {};
    courseName = String(rawObj.name ?? '').trim();
    institution = String(uni.shortName ?? rawObj.institution ?? uni.id ?? '').trim();
    universityFullName = String(uni.name ?? institution).trim();
    explicitUniversityId = uni.id ? slugify(uni.id) : undefined;
    explicitCourseId = rawObj.id ? slugify(rawObj.id) : undefined;
    totalPeriodsInput = Number(rawObj.totalPeriods) || 8;
    maxCreditsPerTerm = Number(rawObj.maxCreditsPerTerm ?? uni.maxCreditsPerTerm) || 32;
    term = String(rawObj.term ?? uni.currentTerm ?? '2026-2').trim().replace('.', '-');
    sigaOid = typeof rawObj.sigaOid === 'string' && rawObj.sigaOid.trim() ? rawObj.sigaOid.trim() : undefined;
    description = typeof rawObj.description === 'string' && rawObj.description.trim() ? rawObj.description.trim() : undefined;

    rawCourses = rawObj.curriculum.map((ref) => {
      const code = String(ref.courseCode ?? '').trim().toUpperCase();
      const subj = rawObj.subjects[code] ?? {};
      return {
        code,
        name: subj.name ?? code,
        recommendedPeriod: ref.recommendedPeriod,
        credits: ref.creditsOverride ?? subj.credits,
        category: ref.category,
        prerequisites: ref.prerequisites,
        corequisites: ref.corequisites,
        minCreditsRequired: ref.minCreditsRequired,
        difficulty: ref.defaultDifficultyOverride ?? subj.defaultDifficulty ?? 3,
        isElectiveSlot: ref.isElectiveSlot ?? subj.isElectiveSlot,
      };
    });
    rawOffers = Array.isArray(rawObj.offers) ? rawObj.offers : Array.isArray(rawObj.classOffers) ? rawObj.classOffers : [];
  } else {
    courseName = String(rawObj.name ?? '').trim();
    institution = String(rawObj.institution ?? '').trim();
    universityFullName = String(rawObj.universityName ?? institution).trim();
    explicitUniversityId = rawObj.universityId ? slugify(rawObj.universityId) : undefined;
    explicitCourseId = rawObj.courseId ? slugify(rawObj.courseId) : undefined;
    totalPeriodsInput = Number(rawObj.totalPeriods) || 8;
    maxCreditsPerTerm = Number(rawObj.maxCreditsPerTerm) || 32;
    term = String(rawObj.term ?? '2026-2').trim().replace('.', '-');
    sigaOid = typeof rawObj.sigaOid === 'string' && rawObj.sigaOid.trim() ? rawObj.sigaOid.trim() : undefined;
    description = typeof rawObj.description === 'string' && rawObj.description.trim() ? rawObj.description.trim() : undefined;
    rawCourses = Array.isArray(rawObj.courses) ? rawObj.courses : [];
    rawOffers = Array.isArray(rawObj.classOffers) ? rawObj.classOffers : Array.isArray(rawObj.offers) ? rawObj.offers : [];
  }

  if (!courseName) {
    return { ok: false, error: 'Campo obrigatório ausente: "name" (nome do curso).' };
  }
  if (!institution) {
    return { ok: false, error: 'Campo obrigatório ausente: "institution" (sigla da universidade, ex.: UFRJ, UFF, USP).' };
  }
  if (!Array.isArray(rawCourses) || rawCourses.length === 0) {
    return { ok: false, error: 'O curso precisa conter pelo menos 1 disciplina válida em "courses".' };
  }

  const universityId = explicitUniversityId || slugify(institution, 'universidade');
  const courseSlug = slugify(courseName, 'curso');
  const courseId = explicitCourseId || (courseSlug.startsWith(`${universityId}-`) ? courseSlug : `${universityId}-${courseSlug}`);

  const subjects = {};
  const curriculum = [];
  const seenCodes = new Set();
  const warnings = [];
  let skippedCourses = 0;

  for (const item of rawCourses) {
    if (!item || typeof item !== 'object') {
      skippedCourses++;
      continue;
    }
    const code = String(item.code ?? item.courseCode ?? '').trim().toUpperCase();
    const name = String(item.name ?? '').trim();
    if (!code || !name) {
      skippedCourses++;
      continue;
    }
    if (seenCodes.has(code)) {
      warnings.push(`Disciplina duplicada ignorada: ${code}`);
      continue;
    }
    seenCodes.add(code);

    const credits = normalizeCredits(item.credits);
    const defaultDifficulty = clampDifficulty(item.difficulty ?? item.defaultDifficulty, 3);
    const category = normalizeCategory(item.category);
    const recommendedPeriod = Math.max(1, Math.min(20, Math.round(Number(item.recommendedPeriod) || 1)));
    const prerequisites = normalizeCodeArray(item.prerequisites).filter((p) => p !== code);
    const corequisites = normalizeCodeArray(item.corequisites).filter((c) => c !== code);
    const isElectiveSlot = item.isElectiveSlot === true || code.startsWith('OPT-');

    const subjectEntry = {
      code,
      name,
      credits,
      defaultDifficulty,
    };
    if (isElectiveSlot) subjectEntry.isElectiveSlot = true;
    subjects[code] = subjectEntry;

    const ref = {
      courseCode: code,
      recommendedPeriod,
      category,
      prerequisites,
      corequisites,
    };
    if (typeof item.minCreditsRequired === 'number' && item.minCreditsRequired > 0) {
      ref.minCreditsRequired = Math.round(item.minCreditsRequired);
    }
    if (isElectiveSlot) {
      ref.isElectiveSlot = true;
    }
    curriculum.push(ref);
  }

  if (curriculum.length === 0) {
    return { ok: false, error: 'Nenhuma disciplina válida encontrada (cada item precisa de "code" e "name").' };
  }

  // Check dangling prerequisite references (warning only, non-blocking)
  let missingPrereqRefs = 0;
  for (const ref of curriculum) {
    for (const p of ref.prerequisites) {
      if (!seenCodes.has(p)) missingPrereqRefs++;
    }
  }
  if (missingPrereqRefs > 0) {
    warnings.push(`${missingPrereqRefs} referência(s) de pré-requisito apontam para códigos fora da matriz.`);
  }

  // Normalize offers
  const offers = [];
  const seenOfferKeys = new Set();
  let skippedOffers = 0;

  for (const off of rawOffers) {
    if (!off || typeof off !== 'object') {
      skippedOffers++;
      continue;
    }
    const courseCode = String(off.courseCode ?? '').trim().toUpperCase();
    const offerName = String(off.name ?? 'Turma Única').trim() || 'Turma Única';
    if (!courseCode || !seenCodes.has(courseCode)) {
      skippedOffers++;
      continue;
    }

    const scheduleStr =
      typeof off.schedule === 'string' && off.schedule.trim()
        ? off.schedule.trim()
        : formatSlotsToSchedule(off.slots);

    if (!scheduleStr) {
      skippedOffers++;
      continue;
    }

    const dedupeKey = `${courseCode}::${offerName.toLowerCase()}`;
    if (seenOfferKeys.has(dedupeKey)) continue;
    seenOfferKeys.add(dedupeKey);

    const offerId = `${universityId}-${term}-${slugify(courseCode)}-${slugify(offerName)}`;
    const record = {
      id: offerId,
      courseCode,
      name: offerName,
      professor: typeof off.professor === 'string' && off.professor.trim() ? off.professor.trim() : null,
      difficultyOverride:
        typeof off.difficultyOverride === 'number' && Number.isFinite(off.difficultyOverride)
          ? clampDifficulty(off.difficultyOverride)
          : null,
      schedule: scheduleStr,
    };
    if (typeof off.notes === 'string' && off.notes.trim()) {
      record.notes = off.notes.trim();
    }
    offers.push(record);
  }

  const mandatoryCourses = curriculum.filter((c) => c.category === 'obrigatoria' || c.isElectiveSlot);
  const catalogElectives = curriculum.filter((c) => c.category !== 'obrigatoria' && !c.isElectiveSlot);
  const deactivatedElectives = catalogElectives.filter((c) =>
    /desativad[ao]/i.test(subjects[c.courseCode]?.name ?? '')
  );

  const computedPeriods = Math.max(
    Math.round(totalPeriodsInput) || 8,
    ...mandatoryCourses.map((c) => c.recommendedPeriod),
    1
  );
  const mandatoryCredits = mandatoryCourses.reduce(
    (sum, c) => sum + (subjects[c.courseCode]?.credits[0] ?? 0),
    0
  );

  const shortName = `${courseName} (${institution.toUpperCase()})`;

  const curriculumDefinition = {
    id: courseId,
    ...(sigaOid ? { sigaOid } : {}),
    name: courseName,
    shortName,
    totalPeriods: computedPeriods,
    totalCredits: mandatoryCredits,
    maxCreditsPerTerm: Math.max(12, Math.min(60, Math.round(maxCreditsPerTerm))),
    defaultCurrentPeriod: 1,
    description:
      description ||
      `Matriz curricular de ${courseName} (${institution.toUpperCase()}) com ${mandatoryCourses.length} disciplinas obrigatórias${
        catalogElectives.length > 0 ? ` e ${catalogElectives.length} optativas no catálogo` : ''
      }.`,
    curriculum,
  };

  return {
    ok: true,
    data: {
      universityId,
      universityShortName: institution.toUpperCase(),
      universityFullName: universityFullName || institution.toUpperCase(),
      term,
      courseId,
      curriculumDefinition,
      subjects,
      offers,
      stats: {
        totalCourses: curriculum.length,
        mandatoryCount: mandatoryCourses.length,
        electiveCatalogCount: catalogElectives.length,
        deactivatedElectivesCount: deactivatedElectives.length,
        offersCount: offers.length,
        totalPeriods: computedPeriods,
        mandatoryCredits,
        skippedCourses,
        skippedOffers,
      },
      warnings,
    },
  };
}

/**
 * Formats a concise Markdown validation summary for GitHub Issue comments.
 */
export function formatValidationMarkdown(validationResult) {
  if (!validationResult.ok) {
    return [
      '### ❌ Erro ao validar submissão de curso',
      '',
      `> ${validationResult.error}`,
      '',
      'Corrija o JSON na descrição da issue (dentro de um bloco ` ```json ... ``` `) ou anexe um arquivo `.json` válido que o robô revalidará automaticamente.',
    ].join('\n');
  }

  const { data } = validationResult;
  const { stats, warnings } = data;
  const lines = [
    `### ✅ Curso validado: **${data.curriculumDefinition.name} (${data.universityShortName})**`,
    '',
    '| Campo | Valor |',
    '| --- | --- |',
    `| **Universidade** | \`${data.universityId}\` (${data.universityShortName}) |`,
    `| **ID do Curso** | \`${data.courseId}\` |`,
    `| **Período das Ofertas** | \`${data.term}\` |`,
    `| **Duração** | ${stats.totalPeriods} períodos (${stats.mandatoryCredits} cr obrigatórios) |`,
    `| **Disciplinas Obrigatórias** | ${stats.mandatoryCount} |`,
    `| **Catálogo de Optativas/Eletivas** | ${stats.electiveCatalogCount}${stats.deactivatedElectivesCount > 0 ? ` (${stats.deactivatedElectivesCount} marcadas como desativadas — ocultadas por padrão)` : ''} |`,
    `| **Turmas/Horários válidos** | ${stats.offersCount}${stats.skippedOffers > 0 ? ` (${stats.skippedOffers} ignorada(s) sem horário/código válido)` : ''} |`,
  ];

  if (warnings.length > 0) {
    lines.push('', '**Avisos:**');
    for (const w of warnings.slice(0, 8)) {
      lines.push(`- ⚠️ ${w}`);
    }
  }

  lines.push(
    '',
    '---',
    '**Para o administrador aprovar:**',
    '- Comente **`/approve`** para validar testes + build e **publicar direto na `main`** (entra automaticamente no site para todos).',
    '- Comente **`/approve-pr`** para abrir um **Pull Request** e revisar os arquivos antes de dar merge.',
    '- Para recusar, basta fechar esta issue.'
  );

  return lines.join('\n');
}

/**
 * Writes/merges the normalized university files into `src/data/universities/<universityId>/`.
 */
export function registerCourseIntoRepo(normalized, options = {}) {
  const universitiesDir =
    options.universitiesDir ??
    path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../src/data/universities');

  const uniDir = path.join(universitiesDir, normalized.universityId);
  const curriculaDir = path.join(uniDir, 'curricula');
  const offersDir = path.join(uniDir, 'offers');

  fs.mkdirSync(curriculaDir, { recursive: true });
  fs.mkdirSync(offersDir, { recursive: true });

  const universityPath = path.join(uniDir, 'university.json');
  const subjectsPath = path.join(uniDir, 'subjects.json');
  const curriculumPath = path.join(curriculaDir, `${normalized.courseId}.json`);
  const offersPath = path.join(offersDir, `${normalized.term}.json`);

  // 1. Merge university.json
  let universityMeta;
  if (fs.existsSync(universityPath)) {
    universityMeta = JSON.parse(fs.readFileSync(universityPath, 'utf8'));
  } else {
    universityMeta = {
      id: normalized.universityId,
      name: normalized.universityFullName,
      shortName: normalized.universityShortName,
      currentTerm: normalized.term,
      currentTermLabel: normalized.term.replace('-', '.'),
      maxCreditsPerTerm: normalized.curriculumDefinition.maxCreditsPerTerm ?? 32,
      defaultCreditsWarning: 26,
      availableTerms: [normalized.term],
      courses: [],
    };
  }

  if (!Array.isArray(universityMeta.availableTerms)) {
    universityMeta.availableTerms = [];
  }
  if (!universityMeta.availableTerms.includes(normalized.term)) {
    universityMeta.availableTerms.push(normalized.term);
  }
  if (!Array.isArray(universityMeta.courses)) {
    universityMeta.courses = [];
  }

  const courseIndexEntry = {
    id: normalized.courseId,
    name: normalized.curriculumDefinition.name,
    shortName: normalized.curriculumDefinition.shortName,
    ...(normalized.curriculumDefinition.sigaOid ? { sigaOid: normalized.curriculumDefinition.sigaOid } : {}),
    totalPeriods: normalized.curriculumDefinition.totalPeriods,
    totalCredits: normalized.curriculumDefinition.totalCredits,
    curriculumFile: `curricula/${normalized.courseId}.json`,
  };

  const existingIdx = universityMeta.courses.findIndex((c) => c.id === normalized.courseId);
  if (existingIdx >= 0) {
    universityMeta.courses[existingIdx] = courseIndexEntry;
  } else {
    universityMeta.courses.push(courseIndexEntry);
  }

  // 2. Merge subjects.json (preserve existing subjects from other courses in the same university)
  let subjectsMap = {};
  if (fs.existsSync(subjectsPath)) {
    subjectsMap = JSON.parse(fs.readFileSync(subjectsPath, 'utf8'));
  }
  for (const [code, subj] of Object.entries(normalized.subjects)) {
    subjectsMap[code] = subj;
  }

  // 3. Merge offers/<term>.json (replace existing offers for courses included in this submission, preserve others)
  let existingOffers = [];
  if (fs.existsSync(offersPath)) {
    const parsed = JSON.parse(fs.readFileSync(offersPath, 'utf8'));
    if (Array.isArray(parsed)) existingOffers = parsed;
  }

  const submittedOfferCourseCodes = new Set(normalized.offers.map((o) => o.courseCode));
  const preservedOffers = existingOffers.filter(
    (o) => !submittedOfferCourseCodes.has(String(o.courseCode ?? '').trim().toUpperCase())
  );
  const mergedOffers = [...preservedOffers, ...normalized.offers];

  // Write all 4 files cleanly formatted
  fs.writeFileSync(universityPath, `${JSON.stringify(universityMeta, null, 2)}\n`, 'utf8');
  fs.writeFileSync(subjectsPath, `${JSON.stringify(subjectsMap, null, 2)}\n`, 'utf8');
  fs.writeFileSync(curriculumPath, `${JSON.stringify(normalized.curriculumDefinition, null, 2)}\n`, 'utf8');
  fs.writeFileSync(offersPath, `${JSON.stringify(mergedOffers, null, 2)}\n`, 'utf8');

  return {
    writtenFiles: [universityPath, subjectsPath, curriculumPath, offersPath],
    universityId: normalized.universityId,
    courseId: normalized.courseId,
    term: normalized.term,
  };
}

async function readSourceText(args) {
  if (args.issueBodyFile) {
    const bodyText = fs.readFileSync(args.issueBodyFile, 'utf8');
    // First check if body directly contains JSON
    const direct = extractCourseJsonFromText(bodyText);
    if (direct.ok) return bodyText;

    // Otherwise check for a GitHub attachment .json file URL when allowed
    if (args.allowAttachments) {
      const urls = extractAttachmentJsonUrls(bodyText);
      if (urls.length > 0) {
        const res = await fetch(urls[0]);
        if (!res.ok) {
          throw new Error(`Falha ao baixar arquivo anexado (${res.status}): ${urls[0]}`);
        }
        return await res.text();
      }
    }
    return bodyText;
  }

  if (args.inputFile) {
    return fs.readFileSync(args.inputFile, 'utf8');
  }

  throw new Error('Informe o arquivo JSON: npm run register-course -- caminho/curso.json');
}

function parseCliArgs(argv) {
  const args = {
    inputFile: null,
    issueBodyFile: null,
    checkOnly: false,
    allowAttachments: false,
    summaryFile: null,
    metadataOut: null,
  };

  for (let i = 0; i < argv.length; i++) {
    const tok = argv[i];
    if (tok === '--check-only') {
      args.checkOnly = true;
    } else if (tok === '--allow-attachments') {
      args.allowAttachments = true;
    } else if (tok === '--from-issue-body') {
      args.issueBodyFile = argv[++i];
    } else if (tok === '--summary-file') {
      args.summaryFile = argv[++i];
    } else if (tok === '--metadata-out') {
      args.metadataOut = argv[++i];
    } else if (!tok.startsWith('--') && !args.inputFile) {
      args.inputFile = tok;
    }
  }
  return args;
}

async function runCli() {
  const args = parseCliArgs(process.argv.slice(2));
  try {
    const rawText = await readSourceText(args);
    const extracted = extractCourseJsonFromText(rawText);
    const result = extracted.ok
      ? validateAndNormalizeSubmission(extracted.data)
      : extracted;

    const markdown = formatValidationMarkdown(result);
    if (args.summaryFile) {
      fs.writeFileSync(args.summaryFile, `${markdown}\n`, 'utf8');
    }

    if (!result.ok) {
      console.error(result.error);
      process.exit(1);
    }

    if (args.metadataOut) {
      fs.writeFileSync(
        args.metadataOut,
        JSON.stringify(
          {
            universityId: result.data.universityId,
            universityShortName: result.data.universityShortName,
            courseId: result.data.courseId,
            courseName: result.data.curriculumDefinition.name,
            term: result.data.term,
            stats: result.data.stats,
          },
          null,
          2
        ),
        'utf8'
      );
    }

    if (args.checkOnly) {
      console.log(markdown);
      return;
    }

    const written = registerCourseIntoRepo(result.data);
    console.log(
      `✅ Curso "${result.data.curriculumDefinition.name} (${result.data.universityShortName})" registrado como ${written.courseId}!`
    );
    for (const file of written.writtenFiles) {
      console.log(`   - ${path.relative(process.cwd(), file)}`);
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (args.summaryFile) {
      fs.writeFileSync(
        args.summaryFile,
        formatValidationMarkdown({ ok: false, error: message }) + '\n',
        'utf8'
      );
    }
    console.error(`❌ ${message}`);
    process.exit(1);
  }
}

const isDirectExecution =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isDirectExecution) {
  runCli();
}
