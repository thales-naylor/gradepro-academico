import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Baixa (com cache em .cache/puc-rio) e gera os dados normalizados da PUC-Rio
 * a partir das páginas públicas da Coordenação Central de Graduação (CCG):
 *   https://www.puc-rio.br/ensinopesq/ccg/cursos.html
 *
 * Também:
 *   - Grupos de optativas (ex.: CRE0712): lista de disciplinas via ementa.aspx?cd=<GRUPO>,
 *     gravadas no currículo como `restrita` (aparecem na gaveta de eletivas).
 *   - Turmas do período: CSV exportado da consulta pública "Horário das Disciplinas" da PUC
 *     (Nível: Graduação). Todas as disciplinas do CSV entram no catálogo da universidade,
 *     pois qualquer uma pode ser cursada como eletiva livre.
 *
 * Uso: npm run sync:puc -- --horarios "C:/caminho/HORARIO_DAS_DISCIPLINAS_<data>.csv"
 *      (o CSV fica em .cache/puc-rio/horarios.csv; sem o argumento, reaproveita o do cache)
 */
const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CACHE_DIR = path.join(ROOT_DIR, '.cache', 'puc-rio');
const OUT_DIR = path.join(ROOT_DIR, 'src', 'data', 'universities', 'puc-rio');
const CURR_OUT = path.join(OUT_DIR, 'curricula');
const SHARD_OUT = path.join(OUT_DIR, 'subjects');
const OFFERS_OUT = path.join(OUT_DIR, 'offers');

const BASE_CCG = 'https://www.puc-rio.br/ensinopesq/ccg/';
const UA = 'GradePro-Academico-Sync/1.0 (student academic planner)';

const GROUPS_CACHE = path.join(CACHE_DIR, 'grupos');
const HORARIOS_CACHE = path.join(CACHE_DIR, 'horarios.csv');
// Grupos sem lista fechada: eletivas livres / do departamento / de orientação (qualquer disciplina)
const OPEN_ELECTIVE_GROUPS = new Set(['ELL0900', 'ELU0900', 'ELO0900', 'ELD0900']);

fs.mkdirSync(CACHE_DIR, { recursive: true });
fs.mkdirSync(GROUPS_CACHE, { recursive: true });
const horariosArgIdx = process.argv.indexOf('--horarios');
if (horariosArgIdx > -1 && process.argv[horariosArgIdx + 1]) {
  fs.copyFileSync(process.argv[horariosArgIdx + 1], HORARIOS_CACHE);
}
fs.mkdirSync(CURR_OUT, { recursive: true });
fs.rmSync(SHARD_OUT, { recursive: true, force: true });
fs.mkdirSync(SHARD_OUT, { recursive: true });
fs.mkdirSync(OFFERS_OUT, { recursive: true });

function decodeHtml(str) {
  return String(str || '')
    .replace(/&atilde;/g, 'ã').replace(/&Atilde;/g, 'Ã')
    .replace(/&otilde;/g, 'õ').replace(/&Otilde;/g, 'Õ')
    .replace(/&aacute;/g, 'á').replace(/&Aacute;/g, 'Á')
    .replace(/&eacute;/g, 'é').replace(/&Eacute;/g, 'É')
    .replace(/&iacute;/g, 'í').replace(/&Iacute;/g, 'Í')
    .replace(/&oacute;/g, 'ó').replace(/&Oacute;/g, 'Ó')
    .replace(/&uacute;/g, 'ú').replace(/&Uacute;/g, 'Ú')
    .replace(/&acirc;/g, 'â').replace(/&Acirc;/g, 'Â')
    .replace(/&ecirc;/g, 'ê').replace(/&Ecirc;/g, 'Ê')
    .replace(/&ocirc;/g, 'ô').replace(/&Ocirc;/g, 'Ô')
    .replace(/&agrave;/g, 'à').replace(/&ccedil;/g, 'ç').replace(/&Ccedil;/g, 'Ç')
    .replace(/&ordm;/g, 'º').replace(/&ordf;/g, 'ª')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&')
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function slugify(str) {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
}

function maybeTitleCase(str) {
  const letters = str.replace(/[^A-Za-zÀ-ÖØ-öø-ÿ]/g, '');
  if (!letters) return str;
  const upperRatio = (letters.match(/[A-ZÀ-ÖØ-Þ]/g)?.length || 0) / letters.length;
  if (upperRatio < 0.75) return str; // Already mixed case
  const lowerWords = new Set(['de', 'da', 'do', 'das', 'dos', 'e', 'em', 'a', 'o', 'as', 'os', 'à', 'para', 'com', 'por', 'na', 'no']);
  const keepUpper = new Set(['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'TCC', 'IA', 'TI', 'PUC', 'CCS', 'CTC', 'CTCH', 'CCBS', 'OPT']);
  return str
    .split(' ')
    .map((w, i) => {
      const clean = w.replace(/[().,:;/-]/g, '');
      if (keepUpper.has(clean.toUpperCase())) return w.toUpperCase();
      const low = w.toLowerCase();
      if (i > 0 && lowerWords.has(low)) return low;
      return low.replace(/(^|[-(/])([a-zà-öø-ÿ])/g, (_, sep, ch) => sep + ch.toUpperCase());
    })
    .join(' ');
}

async function fetchHtml(url) {
  const res = await fetch(url, { headers: { 'User-Agent': UA }, redirect: 'follow' });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const buf = await res.arrayBuffer();
  const ct = res.headers.get('content-type') || '';
  const enc = /iso-8859-1|latin1/i.test(ct) ? 'latin1' : 'utf-8';
  return new TextDecoder(enc).decode(buf);
}

function parsePucCourseHtml(html) {
  const tables = [...html.matchAll(/<table[^>]*>([\s\S]*?)<\/table>/gi)];
  let best = null;
  for (const t of tables) {
    if (/1[º°]\s*PER[ÍI]ODO/i.test(decodeHtml(t[1]))) {
      best = t[1];
      break;
    }
  }
  if (!best) return null;

  const trs = [...best.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)];
  let currentPeriod = 0;
  const courses = [];
  const seenCodes = new Set();
  let slotSeq = 0;

  for (const tr of trs) {
    const cells = [...tr[1].matchAll(/<t[hd][^>]*>([\s\S]*?)<\/t[hd]>/gi)].map((c) => decodeHtml(c[1]));
    if (cells.length === 0) continue;

    const pm = cells.join(' ').match(/^(\d+)[º°]\s*PER[ÍI]ODO\b/i);
    if (pm) {
      currentPeriod = parseInt(pm[1], 10);
      continue;
    }
    if (currentPeriod === 0 || cells.length < 3) continue;

    const rawCode = cells[0].toUpperCase().replace(/\s+/g, '');
    const rawName = maybeTitleCase(cells[1]);
    const crVal = Math.round(parseFloat(cells[2].replace(',', '.')) || 0);

    if (/^(C[ÓO]DIGO|PER[ÍI]ODO|TOTAL|SUBTOTAL)/i.test(rawCode) || /^TOTAL/i.test(rawName)) continue;
    // Rodape das engenharias: "Carga Horaria de Extensao/Total" vem em horas, nao e disciplina
    if (/^carga\s+hor[áa]ria/i.test(cells[1].trim()) || /^carga\s+hor[áa]ria/i.test(cells[0].trim())) continue;
    if (!rawName || crVal <= 0) continue;

    const isValidCode = /^[A-Z]{2,4}\d{3,5}$/.test(rawCode);
    const isOptativeSlot =
      !isValidCode ||
      /^(OPT|ELET|ELV|LIV)/i.test(rawCode) ||
      /optativa|eletiva|livre escolha|n[úu]cleo|dom[íi]nio/i.test(rawName);

    let code = isValidCode ? rawCode : `OPT-PUC-P${currentPeriod}-${++slotSeq}`;
    if (seenCodes.has(code)) {
      if (isOptativeSlot) code = `${code}-P${currentPeriod}-${++slotSeq}`;
      else continue;
    }
    seenCodes.add(code);

    courses.push({
      code,
      name: rawName,
      credits: [crVal, crVal, 0],
      recommendedPeriod: currentPeriod,
      category: isOptativeSlot ? (/livre|eletiva/i.test(rawName) ? 'livre' : 'restrita') : 'obrigatoria',
      isElectiveSlot: isOptativeSlot || undefined,
    });
  }

  if (courses.length < 10) return null;
  return {
    totalPeriods: Math.max(...courses.map((c) => c.recommendedPeriod), 1),
    totalCredits: courses.reduce((s, c) => s + c.credits[0], 0),
    courses,
  };
}

/**
 * Lê o CSV (UTF-16, separador ";") da consulta "Horário das Disciplinas".
 * Colunas: Disciplina;Nome;Professor;Créd;Turma;Destino;Vag;Turno;Horário/Sala;...
 */
function parseHorariosCsv(buffer) {
  const text = buffer.toString('utf16le').replace(/^\uFEFF/, '');
  const lines = text.split(/\r?\n/);
  const termMatch = text.match(/Per[íi]odo:\s*(\d{4})(\d)/);
  const headerIdx = lines.findIndex((l) => l.trim().startsWith('Disciplina;'));
  if (!termMatch || headerIdx < 0) throw new Error('CSV de horários em formato inesperado');
  const rows = lines
    .slice(headerIdx + 1)
    .filter((l) => l.trim())
    .map((l) => l.split(';').map((s) => s.trim()))
    .filter((r) => /^[A-Z]{3}\d{4}$/.test(r[0]));
  return { term: `${termMatch[1]}-${termMatch[2]}`, rows };
}

/** "SEG 07-09   QUA 07-09" -> "SEG 07-09, QUA 07-09" (formato do parseQuickSlots). Sem horário fixo -> null. */
function csvScheduleToQuickSlots(raw) {
  const blocks = String(raw || '').match(/(SEG|TER|QUA|QUI|SEX|S[AÁ]B)\s+\d{1,2}-\d{1,2}/g);
  return blocks ? blocks.map((b) => b.replace(/\s+/, ' ')).join(', ') : null;
}

async function fetchGroupMembers(groupCode) {
  const cacheFile = path.join(GROUPS_CACHE, `${groupCode}.html`);
  let html;
  if (fs.existsSync(cacheFile)) {
    html = fs.readFileSync(cacheFile, 'utf8');
  } else {
    html = await fetchHtml(`https://www.puc-rio.br/ferramentas/ementas/ementa.aspx?cd=${groupCode}`);
    fs.writeFileSync(cacheFile, html, 'utf8');
    await new Promise((r) => setTimeout(r, 250)); // gentil com o servidor
  }
  const fieldset = html.match(/<fieldset id="grupoDisciplina">([\s\S]*?)<\/fieldset>/i);
  if (!fieldset) return [];
  return [...fieldset[1].matchAll(/<a[^>]*>([A-Z]{3}\d{4})<\/a>\s*<span>([\s\S]*?)<\/span>/gi)].map((m) => ({
    code: m[1],
    name: maybeTitleCase(decodeHtml(m[2])),
  }));
}

// 1. Fetch CCG course index
const indexCache = path.join(CACHE_DIR, 'cursos.html');
const indexHtml = fs.existsSync(indexCache)
  ? fs.readFileSync(indexCache, 'utf8')
  : await (async () => {
      const h = await fetchHtml(BASE_CCG + 'cursos.html');
      fs.writeFileSync(indexCache, h, 'utf8');
      return h;
    })();

const startIdx = indexHtml.indexOf('administracao.html');
const listSlice = startIdx > -1 ? indexHtml.slice(startIdx - 40) : indexHtml;
const rawLinks = [...listSlice.matchAll(/<a[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi)]
  .map((m) => ({
    href: m[1].trim(),
    name: decodeHtml(m[2]).replace(/\s*-\s*NOVO!?$/i, '').replace(/:$/, '').trim(),
  }))
  .filter(
    (x) =>
      x.name &&
      !x.href.startsWith('#') &&
      !x.href.startsWith('mailto:') &&
      !/dominios\.html|cbctc|engenharia\.html$|facebook|instagram|youtube|linkedin|twitter|contato|ouvidoria/i.test(
        x.href
      )
  );

// Deduplicate by resolved URL
const urlMap = new Map();
for (const item of rawLinks) {
  const fullUrl = new URL(item.href, BASE_CCG).href;
  if (!fullUrl.includes('puc-rio.br')) continue;
  if (!urlMap.has(fullUrl)) urlMap.set(fullUrl, { ...item, url: fullUrl });
}
const courseEntries = [...urlMap.values()];
console.log(`[PUC-Rio] Found ${courseEntries.length} candidate course pages.`);

// 2. Download all pages (concurrency 6, cached)
const fetched = [];
let idx = 0;
async function worker() {
  while (idx < courseEntries.length) {
    const entry = courseEntries[idx++];
    const slug = slugify(entry.name);
    const cacheFile = path.join(CACHE_DIR, `${slug}.html`);
    try {
      const html = fs.existsSync(cacheFile)
        ? fs.readFileSync(cacheFile, 'utf8')
        : await (async () => {
            const h = await fetchHtml(entry.url);
            fs.writeFileSync(cacheFile, h, 'utf8');
            return h;
          })();
      fetched.push({ ...entry, slug, html });
    } catch (err) {
      console.log(`  [skip] ${entry.name}: ${err.message}`);
    }
  }
}
await Promise.all(Array.from({ length: 6 }, worker));

// 3. Parse & generate normalized university files
for (const f of fs.readdirSync(CURR_OUT)) {
  if (f.endsWith('.json')) fs.rmSync(path.join(CURR_OUT, f));
}

const subjectsToShard = {};
const universityCourses = [];
const skipped = [];

// Turmas do período (CSV) — créditos/nomes do CSV valem para disciplinas fora das grades
const horarios = fs.existsSync(HORARIOS_CACHE)
  ? parseHorariosCsv(fs.readFileSync(HORARIOS_CACHE))
  : null;
const csvSubjects = {};
for (const r of horarios?.rows ?? []) {
  if (!csvSubjects[r[0]]) {
    csvSubjects[r[0]] = { name: maybeTitleCase(r[1]), credits: Math.max(0, parseInt(r[3], 10) || 0) };
  }
}
let groupMemberRefs = 0;
const fromCurriculum = new Set();

fetched.sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
const usedIds = new Set();

for (const item of fetched) {
  const parsed = parsePucCourseHtml(item.html);
  if (!parsed) {
    skipped.push(item.name);
    continue;
  }

  let id = `puc-rio-${item.slug}`;
  let n = 2;
  while (usedIds.has(id)) id = `puc-rio-${item.slug}-${n++}`;
  usedIds.add(id);

  for (const s of parsed.courses) {
    // Nome/créditos da grade oficial têm prioridade sobre os de grupos ou do CSV
    if (!s.isElectiveSlot && !fromCurriculum.has(s.code)) {
      fromCurriculum.add(s.code);
      subjectsToShard[s.code] = {
        code: s.code,
        name: s.name,
        credits: s.credits,
        defaultDifficulty: 3,
      };
    }
  }

  // Disciplinas de cada grupo de optativas viram eletivas reais (restritas) deste curso
  const memberRefs = [];
  const usedCodes = new Set(parsed.courses.map((c) => c.code));
  for (const slot of parsed.courses) {
    if (!slot.isElectiveSlot) continue;
    const groupCode = slot.code.replace(/-P\d+-\d+$/, '');
    if (!/^[A-Z]{3}\d{4}$/.test(groupCode) || OPEN_ELECTIVE_GROUPS.has(groupCode)) continue;
    for (const m of await fetchGroupMembers(groupCode)) {
      if (usedCodes.has(m.code)) continue;
      usedCodes.add(m.code);
      if (!subjectsToShard[m.code]) {
        const csv = csvSubjects[m.code];
        subjectsToShard[m.code] = {
          code: m.code,
          name: m.name,
          // shortcut: a página do grupo não traz créditos; sem turma no CSV assume 4 cr (o mais comum na PUC)
          credits: [csv?.credits || 4, csv?.credits || 4, 0],
          defaultDifficulty: 3,
        };
      }
      memberRefs.push({
        courseCode: m.code,
        recommendedPeriod: slot.recommendedPeriod,
        category: slot.category,
        prerequisites: [],
        corequisites: [],
      });
    }
  }
  groupMemberRefs += memberRefs.length;

  const def = {
    id,
    name: item.name,
    shortName: `${item.name} (PUC-Rio)`,
    totalPeriods: parsed.totalPeriods,
    totalCredits: parsed.totalCredits,
    maxCreditsPerTerm: null,
    description: 'Matriz curricular oficial (CCG · PUC-Rio).',
    curriculum: [
      ...parsed.courses.map((c) => ({
        courseCode: c.code,
        recommendedPeriod: c.recommendedPeriod,
        category: c.category,
        prerequisites: [],
        corequisites: [],
        ...(c.isElectiveSlot ? { isElectiveSlot: true, creditsOverride: c.credits, nameOverride: c.name } : {}),
      })),
      ...memberRefs,
    ],
  };

  fs.writeFileSync(path.join(CURR_OUT, `${id}.json`), JSON.stringify(def) + '\n', 'utf8');
  universityCourses.push({
    id,
    name: item.name,
    shortName: `${item.name} (PUC-Rio)`,
    totalPeriods: parsed.totalPeriods,
    totalCredits: parsed.totalCredits,
    curriculumFile: `curricula/${id}.json`,
  });
}

// Todas as disciplinas com turma no período entram no catálogo (eletiva livre = qualquer disciplina)
for (const [code, s] of Object.entries(csvSubjects)) {
  if (!subjectsToShard[code]) {
    subjectsToShard[code] = { code, name: s.name, credits: [s.credits, s.credits, 0], defaultDifficulty: 3 };
  }
}

// Turmas: 1 registro por disciplina+turma (o CSV repete a turma para cada destino de vagas)
const term = horarios?.term ?? '2026-2';
const offersByKey = new Map();
for (const r of horarios?.rows ?? []) {
  const [code, , professor, , turma, destino, vagas, , horario] = r;
  const schedule = csvScheduleToQuickSlots(horario);
  if (!schedule) continue; // sem horário fixo (projeto, TCC, estágio)
  const key = `${code}|${turma}`;
  const existing = offersByKey.get(key);
  if (existing) {
    existing.destinos.push(`${destino} ${vagas}`);
    continue;
  }
  offersByKey.set(key, {
    rec: {
      id: `puc-${term}-${code}-${turma}`.toLowerCase(),
      courseCode: code,
      name: `Turma ${turma}`,
      ...(professor ? { professor: maybeTitleCase(professor) } : {}),
      schedule,
    },
    destinos: [`${destino} ${vagas}`],
  });
}
const offers = [...offersByKey.values()].map(({ rec, destinos }) => ({
  ...rec,
  notes: `Vagas por destino: ${destinos.join(', ')}`,
}));

// Subject shards by 3-char prefix
const shards = {};
for (const code of Object.keys(subjectsToShard).sort()) {
  const prefix = code.slice(0, 3).replace(/[^A-Z0-9]/g, '_');
  (shards[prefix] ||= {})[code] = subjectsToShard[code];
}
for (const [prefix, map] of Object.entries(shards)) {
  fs.writeFileSync(path.join(SHARD_OUT, `${prefix}.json`), JSON.stringify(map) + '\n', 'utf8');
}

fs.writeFileSync(path.join(OUT_DIR, 'subjects.json'), '{}\n', 'utf8');
for (const f of fs.readdirSync(OFFERS_OUT)) {
  if (f.endsWith('.json')) fs.rmSync(path.join(OFFERS_OUT, f));
}
fs.writeFileSync(path.join(OFFERS_OUT, `${term}.json`), JSON.stringify(offers) + '\n', 'utf8');
fs.writeFileSync(
  path.join(OUT_DIR, 'university.json'),
  JSON.stringify(
    {
      id: 'puc-rio',
      name: 'Pontifícia Universidade Católica do Rio de Janeiro',
      shortName: 'PUC-Rio',
      currentTerm: term,
      currentTermLabel: term.replace('-', '.'),
      maxCreditsPerTerm: null,
      defaultCreditsWarning: 26,
      availableTerms: [term],
      courses: universityCourses,
    },
    null,
    2
  ) + '\n',
  'utf8'
);

console.log(
  JSON.stringify(
    {
      pucCoursesPublished: universityCourses.length,
      skippedNoPeriodTable: skipped,
      uniqueSubjectsInShards: Object.keys(subjectsToShard).length,
      optativeGroupMemberRefs: groupMemberRefs,
      term,
      offers: offers.length,
      subjectShards: Object.keys(shards).length,
    },
    null,
    2
  )
);
