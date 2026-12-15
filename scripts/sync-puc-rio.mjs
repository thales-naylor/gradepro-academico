import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Baixa (com cache em .cache/puc-rio) e gera os dados normalizados da PUC-Rio
 * a partir das páginas públicas da Coordenação Central de Graduação (CCG):
 *   https://www.puc-rio.br/ensinopesq/ccg/cursos.html
 *
 * Uso: npm run sync:puc
 */
const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CACHE_DIR = path.join(ROOT_DIR, '.cache', 'puc-rio');
const OUT_DIR = path.join(ROOT_DIR, 'src', 'data', 'universities', 'puc-rio');
const CURR_OUT = path.join(OUT_DIR, 'curricula');
const SHARD_OUT = path.join(OUT_DIR, 'subjects');
const OFFERS_OUT = path.join(OUT_DIR, 'offers');

const BASE_CCG = 'https://www.puc-rio.br/ensinopesq/ccg/';
const UA = 'GradePro-Academico-Sync/1.0 (student academic planner)';

fs.mkdirSync(CACHE_DIR, { recursive: true });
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
    if (!s.isElectiveSlot && !subjectsToShard[s.code]) {
      subjectsToShard[s.code] = {
        code: s.code,
        name: s.name,
        credits: s.credits,
        defaultDifficulty: 3,
      };
    }
  }

  const def = {
    id,
    name: item.name,
    shortName: `${item.name} (PUC-Rio)`,
    totalPeriods: parsed.totalPeriods,
    totalCredits: parsed.totalCredits,
    maxCreditsPerTerm: null,
    description: 'Matriz curricular oficial (CCG · PUC-Rio).',
    curriculum: parsed.courses.map((c) => ({
      courseCode: c.code,
      recommendedPeriod: c.recommendedPeriod,
      category: c.category,
      prerequisites: [],
      corequisites: [],
      ...(c.isElectiveSlot ? { isElectiveSlot: true, creditsOverride: c.credits, nameOverride: c.name } : {}),
    })),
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
fs.writeFileSync(path.join(OFFERS_OUT, '2026-2.json'), '[]\n', 'utf8');
fs.writeFileSync(
  path.join(OUT_DIR, 'university.json'),
  JSON.stringify(
    {
      id: 'puc-rio',
      name: 'Pontifícia Universidade Católica do Rio de Janeiro',
      shortName: 'PUC-Rio',
      currentTerm: '2026-2',
      currentTermLabel: '2026.2',
      maxCreditsPerTerm: null,
      defaultCreditsWarning: 26,
      availableTerms: ['2026-2'],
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
      subjectShards: Object.keys(shards).length,
    },
    null,
    2
  )
);
