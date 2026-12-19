import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Baixa (com cache em .cache/unicamp) e gera os dados normalizados da Unicamp a partir de páginas públicas da DAC:
 *   - Catálogo de cursos: https://www.dac.unicamp.br/sistemas/catalogos/grad/catalogo<ANO>/
 *       curriculo.html (núcleo comum + grupos de eletivas) e sugestao.html (disciplinas por semestre)
 *   - Caderno de horários: https://www.dac.unicamp.br/portal/caderno-de-horarios/<ANO>/<SEM>/S/G
 *       (todas as disciplinas oferecidas no período, com turmas, horários, docentes e pré-requisitos)
 *
 * Uso: npm run sync:unicamp -- --ano 2027 --semestre 1
 */
const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CACHE_DIR = path.join(ROOT_DIR, '.cache', 'unicamp');
const OUT_DIR = path.join(ROOT_DIR, 'src', 'data', 'universities', 'unicamp');
const UA = 'GradePro-Academico-Sync/1.0 (student academic planner)';

const argValue = (name, fallback) => {
  const i = process.argv.indexOf(name);
  return i > -1 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
};
const YEAR = argValue('--ano', '2027');
const SEM = argValue('--semestre', '1');
const TERM = `${YEAR}-${SEM}`;
const CATALOG_BASE = `https://www.dac.unicamp.br/sistemas/catalogos/grad/catalogo${YEAR}/`;
const CADERNO_BASE = `https://www.dac.unicamp.br/portal/caderno-de-horarios/${YEAR}/${SEM}/S/G`;

const DAYS = { Segunda: 'SEG', Terça: 'TER', Quarta: 'QUA', Quinta: 'QUI', Sexta: 'SEX', Sábado: 'SAB' };
const ENTITIES = {
  aacute: 'á', eacute: 'é', iacute: 'í', oacute: 'ó', uacute: 'ú', Aacute: 'Á', Eacute: 'É', Iacute: 'Í',
  Oacute: 'Ó', Uacute: 'Ú', ccedil: 'ç', Ccedil: 'Ç', atilde: 'ã', Atilde: 'Ã', otilde: 'õ', Otilde: 'Õ',
  acirc: 'â', Acirc: 'Â', ecirc: 'ê', Ecirc: 'Ê', ocirc: 'ô', Ocirc: 'Ô', agrave: 'à', nbsp: ' ', ordm: 'º',
  ordf: 'ª', amp: '&', quot: '"',
};

function text(html) {
  return String(html || '')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<[^>]+>/g, ' | ')
    .replace(/&([a-zA-Z]+);/g, (m, e) => ENTITIES[e] ?? m)
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/(\s*\|\s*)+/g, ' | ')
    .replace(/\s+/g, ' ')
    .trim();
}
const clean = (s) => text(s).replace(/\|/g, ' ').replace(/\s+/g, ' ').trim();
/** "F 128" -> "F128" (sem espaço, para casar currículo, caderno e shards) */
const normCode = (c) => c.replace(/\s+/g, '').toUpperCase();
const CODE_RE = /^[A-Z]{1,2} ?\d{3}$/;

function slugify(str) {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function cachedFetch(url, cacheName) {
  const file = path.join(CACHE_DIR, cacheName);
  if (fs.existsSync(file)) return fs.readFileSync(file, 'utf8');
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(url, { headers: { 'User-Agent': UA } });
      if (res.status === 404) return null;
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const html = await res.text();
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, html, 'utf8');
      await sleep(400); // gentil com o servidor (responde 429 com rajadas)
      return html;
    } catch (err) {
      if (attempt >= 5) throw new Error(`${url}: ${err.message}`);
      await sleep(/429/.test(err.message) ? 30000 * attempt : 1500 * attempt);
    }
  }
}
async function pool(items, limit, fn) {
  const out = [];
  let i = 0;
  await Promise.all(
    Array.from({ length: limit }, async () => {
      while (i < items.length) {
        const idx = i++;
        out[idx] = await fn(items[idx]);
      }
    })
  );
  return out;
}

// ---------- Catálogo (currículos) ----------
function parseCurriculo(html) {
  const tokens = text(html).split(' | ').map((t) => t.trim()).filter(Boolean);
  const title = tokens.find((t) => / - Currículo Pleno$/.test(t));
  const core = [];
  const elective = [];
  let section = null;
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (/^Núcleo Comum ao Curso/i.test(t)) section = 'core';
    else if (/^Disciplinas Eletivas$/i.test(t)) section = 'elective';
    else if (/^(Observação|Modalidade|Disciplinas Optativas)/i.test(t)) section = section === 'core' ? 'stop' : section;
    if (/^(Observação|CERTIFICADOS)/i.test(t)) break;
    if ((section === 'core' || section === 'elective') && CODE_RE.test(t) && /^\d+$/.test(tokens[i + 1] || '') && /^\d+$/.test(tokens[i + 2] || '')) {
      const entry = { code: normCode(t), credits: Number(tokens[i + 2]), name: tokens[i + 3] };
      (section === 'core' ? core : elective).push(entry);
      i += 3;
    }
  }
  return { title, core, elective };
}

function parseSugestao(html) {
  const tokens = text(html).split(' | ').map((t) => t.trim()).filter(Boolean);
  const periodOf = new Map();
  const electiveSlots = [];
  let period = 0;
  for (const t of tokens) {
    if (/^Observação/i.test(t) || (period > 0 && /^Modalidade/i.test(t))) break;
    const pm = t.match(/^(\d+)º Semestre/);
    if (pm) {
      // shortcut: cursos com várias modalidades repetem "1º Semestre..." para cada uma; fica só a primeira
      if (Number(pm[1]) <= period) break;
      period = Number(pm[1]);
      continue;
    }
    if (!period) continue;
    const em = t.match(/^(\d+) créditos eletivos/);
    if (em) electiveSlots.push({ period, credits: Number(em[1]) });
    const cm = t.match(/^([A-Z]{1,2} ?\d{3})(?: \(\d+\))?$/);
    if (cm && !periodOf.has(normCode(cm[1]))) periodOf.set(normCode(cm[1]), period);
  }
  return { periodOf, electiveSlots, totalPeriods: period };
}

// ---------- Caderno de horários (turmas) ----------
function parseDisciplinePage(html, code) {
  const h1 = clean((html.match(/<h1>([\s\S]*?)<\/h1>/i) || [])[1] || '');
  const name = h1.replace(new RegExp(`^${code}\\s*-\\s*`), '').replace(/\s*-\s*\d[SV]\/\d{4}.*$/, '').trim();
  const credits = Number((html.match(/Créditos:<\/b>\s*<span[^>]*>\s*(\d+)/) || [])[1] || 0);

  // Pré-requisitos: regra vigente (última da lista). Só AND simples; alternativas ("/") ficam de fora.
  const preLis = [...((html.match(/<ul class="prerequisitos">([\s\S]*?)<\/ul>/) || [])[1] || '').matchAll(/<mark>([\s\S]*?)<\/mark>/g)];
  const lastRule = preLis.length ? clean(preLis[preLis.length - 1][1]) : '';
  const prerequisites =
    lastRule && !lastRule.includes('/')
      ? [...new Set([...lastRule.matchAll(/[A-Z]{1,2} ?\d{3}/g)].map((m) => normCode(m[0])).filter((c) => !/^AA\d/.test(c)))]
      : [];

  const turmas = [];
  for (const block of html.split(/<div class="turma /).slice(1)) {
    const turma = clean((block.match(/Turma:\s*<span[^>]*>([\s\S]*?)<\/span>/) || [])[1] || '');
    const vagas = clean((block.match(/Vagas:\s*<span[^>]*>([\s\S]*?)<\/span>/) || [])[1] || '');
    const slots = [...block.matchAll(/<span class="diaSemana">([^<]*)<\/span>\s*<span class="horarios">([^<]*)<\/span>/g)]
      .map((m) => {
        const day = DAYS[m[1].trim()];
        const [start, end] = m[2].split('-').map((s) => s.trim());
        return day && start && end ? `${day} ${start}-${end}` : null;
      })
      .filter(Boolean);
    const docentes = [...((block.match(/<ul class="docentes[^"]*">([\s\S]*?)<\/ul>/) || [])[1] || '').matchAll(/<li>([\s\S]*?)<\/li>/g)]
      .map((m) => clean(m[1]))
      .filter(Boolean);
    const reservas = [...((block.match(/<ul class="reservas">([\s\S]*?)<\/ul>/) || [])[1] || '').matchAll(/<li>([\s\S]*?)<\/li>/g)]
      .map((m) => clean(m[1]))
      .filter(Boolean);
    if (turma) turmas.push({ turma, vagas, slots, docentes, reservas });
  }
  return { name, credits, prerequisites, turmas };
}

/**
 * Regra de pré-requisito do catálogo: "+" = E, " ou " / "/" = alternativas. Devolve a lista de alternativas
 * (cada uma, lista de códigos); "AA..." (requisitos especiais, ex. AA200) ficam de fora. Sem códigos -> [].
 */
function parsePrereqRule(rule) {
  const alts = String(rule)
    .split(/\s+ou\s+|\//i)
    .map((alt) => [...new Set([...alt.matchAll(/[A-Z]{1,2} ?\d{3}/g)].map((m) => normCode(m[0])).filter((c) => !/^AA\d/.test(c)))]);
  return alts.some((a) => a.length === 0) ? [] : alts;
}

/** Escolhe, para uma grade, a maior alternativa toda dentro dela; senão, o que é comum a todas (dentro da grade). */
function pickPrereqs(alts, inCurriculum) {
  if (!alts?.length) return [];
  const inside = alts.filter((a) => a.every((c) => inCurriculum.has(c))).sort((a, b) => b.length - a.length);
  if (inside.length) return inside[0];
  return alts[0].filter((c) => inCurriculum.has(c) && alts.every((a) => a.includes(c)));
}

function parseCatalogDisciplines(html) {
  const t = text(html).split(' | ').map((x) => x.trim()).filter(Boolean);
  const out = [];
  let cur = null;
  for (let i = 0; i < t.length; i++) {
    const hm = t[i].match(/^([A-Z]{1,2} ?\d{3}) - (.+)$/);
    if (hm && t[i + 1] === 'Coordenadoria') {
      cur = { code: normCode(hm[1]), name: hm[2].trim(), credits: 0, prerequisites: null };
      out.push(cur);
      continue;
    }
    if (!cur) continue;
    if (t[i] === 'Total de Créditos:' && /^\d+$/.test(t[i + 1] || '')) cur.credits = Number(t[i + 1]);
    if (t[i] === 'Pré-requisitos' && t[i + 1] && t[i + 1] !== 'Ementa') cur.prerequisites = parsePrereqRule(t[i + 1]);
  }
  return out;
}

// ================= main =================
fs.mkdirSync(CACHE_DIR, { recursive: true });

// 1. Catálogo
const indexHtml = await cachedFetch(CATALOG_BASE + 'index.html', `catalogo${YEAR}/index.html`);
// "25 - Artes Visuais - Integral": turno usado para diferenciar cursos com o mesmo nome
const turnoByCourse = new Map(
  [...indexHtml.matchAll(/class="rotulo-curso">\s*(\d+) - [^<]*? - ([^<-]+?)\s*<\/a>/g)].map((m) => [`${m[1]}g`, text(m[2])])
);
const courseCodes = [...new Set([...indexHtml.matchAll(/\.\/cursos\/(\d+g)\/curriculo\.html/g)].map((m) => m[1]))];
console.log(`[Unicamp] ${courseCodes.length} cursos no catálogo ${YEAR}`);
const catalog = await pool(courseCodes, 1, async (cg) => {
  const curriculo = await cachedFetch(`${CATALOG_BASE}cursos/${cg}/curriculo.html`, `catalogo${YEAR}/${cg}-curriculo.html`);
  const sugestao = await cachedFetch(`${CATALOG_BASE}cursos/${cg}/sugestao.html`, `catalogo${YEAR}/${cg}-sugestao.html`);
  return { cg, curriculo: curriculo && parseCurriculo(curriculo), sugestao: sugestao && parseSugestao(sugestao) };
});

// 2. Caderno de horários
const cadernoIndex = await cachedFetch(CADERNO_BASE, `caderno-${TERM}/index.html`);
const institutes = [...new Set([...cadernoIndex.matchAll(new RegExp(`${CADERNO_BASE}/([A-Z0-9]+)"`, 'g'))].map((m) => m[1]))];
const disciplineRefs = [];
for (const inst of institutes) {
  const html = await cachedFetch(`${CADERNO_BASE}/${inst}`, `caderno-${TERM}/${inst}.html`);
  for (const m of html.matchAll(new RegExp(`${CADERNO_BASE}/${inst}/([^"/]+)"`, 'g'))) {
    disciplineRefs.push({ inst, code: decodeURIComponent(m[1]) });
  }
}
const uniqueRefs = [...new Map(disciplineRefs.map((r) => [r.code, r])).values()];
console.log(`[Unicamp] ${institutes.length} unidades, ${uniqueRefs.length} disciplinas no caderno ${TERM}`);
let done = 0;
const disciplines = await pool(uniqueRefs, 2, async ({ inst, code }) => {
  const html = await cachedFetch(`${CADERNO_BASE}/${inst}/${encodeURIComponent(code)}`, `caderno-${TERM}/${inst}/${code.replace(/\s+/g, '_')}.html`);
  if (++done % 250 === 0) console.log(`  ... ${done}/${uniqueRefs.length}`);
  return html ? { code: normCode(code), ...parseDisciplinePage(html, code) } : null;
});

// 2b. Catálogo de disciplinas (disciplinas/<sigla>.html): pré-requisitos de TODAS as disciplinas, ofertadas ou não
const discIndex = await cachedFetch(CATALOG_BASE + 'disciplinas/index.html', `catalogo${YEAR}/disciplinas/index.html`);
const siglaPages = [...new Set([...discIndex.matchAll(/disciplinas\/([a-z0-9_]+)\.html/g)].map((m) => m[1]))].filter((s) => s !== 'index');
const catalogDisciplines = (
  await pool(siglaPages, 1, async (sigla) => {
    const html = await cachedFetch(`${CATALOG_BASE}disciplinas/${sigla}.html`, `catalogo${YEAR}/disciplinas/${sigla}.html`);
    return html ? parseCatalogDisciplines(html) : [];
  })
).flat();
console.log(`[Unicamp] ${catalogDisciplines.length} disciplinas no catálogo ${YEAR} (${siglaPages.length} siglas)`);

// 3. Disciplinas (shards)
const subjects = {};
const prereqsByCode = {};
const addSubject = (code, name, credits) => {
  if (!code || !name) return;
  if (!subjects[code]) subjects[code] = { code, name, credits: [credits, credits, 0], defaultDifficulty: 3 };
};
for (const d of disciplines.filter(Boolean)) {
  addSubject(d.code, d.name, d.credits);
  if (d.prerequisites.length) prereqsByCode[d.code] = [d.prerequisites];
}
// O catálogo vale para quem entra em YEAR e cobre também disciplinas fora do caderno: tem prioridade
for (const d of catalogDisciplines) {
  addSubject(d.code, d.name, d.credits);
  if (d.prerequisites) prereqsByCode[d.code] = d.prerequisites;
}
for (const c of catalog) {
  for (const s of [...(c.curriculo?.core ?? []), ...(c.curriculo?.elective ?? [])]) addSubject(s.code, s.name, s.credits);
}

// 4. Currículos
const CURR_OUT = path.join(OUT_DIR, 'curricula');
fs.rmSync(CURR_OUT, { recursive: true, force: true });
fs.mkdirSync(CURR_OUT, { recursive: true });
const universityCourses = [];
const skipped = [];
for (const { cg, curriculo, sugestao } of catalog) {
  if (!curriculo?.title || curriculo.core.length < 5 || !sugestao?.totalPeriods) {
    skipped.push(cg);
    continue;
  }
  const name = curriculo.title.replace(/^\d+\s*-\s*/, '').replace(/\s*-\s*Currículo Pleno$/, '').trim();
  const id = `unicamp-${cg.replace(/g$/, '')}-${slugify(name)}`;
  const totalPeriods = sugestao.totalPeriods;
  const coreCodes = new Set(curriculo.core.map((s) => s.code));
  const inCurriculum = new Set([...coreCodes, ...curriculo.elective.map((s) => s.code)]);
  // Pré-requisito fora da grade travaria a disciplina para sempre no app: mantém só os da própria grade
  const known = (alts) => pickPrereqs(alts, inCurriculum);
  const firstElectivePeriod = sugestao.electiveSlots[0]?.period ?? totalPeriods;

  const refs = [
    ...curriculo.core.map((s) => ({
      courseCode: s.code,
      recommendedPeriod: sugestao.periodOf.get(s.code) ?? totalPeriods,
      category: 'obrigatoria',
      prerequisites: known(prereqsByCode[s.code]).filter((p) => p !== s.code),
      corequisites: [],
    })),
    ...sugestao.electiveSlots.map((slot, i) => ({
      courseCode: `OPT-UNICAMP-P${slot.period}-${i + 1}`,
      recommendedPeriod: slot.period,
      category: 'restrita',
      prerequisites: [],
      corequisites: [],
      isElectiveSlot: true,
      creditsOverride: [slot.credits, slot.credits, 0],
      nameOverride: `${slot.credits} créditos eletivos`,
    })),
    ...[...new Map(curriculo.elective.filter((s) => !coreCodes.has(s.code)).map((s) => [s.code, s])).values()].map((s) => ({
      courseCode: s.code,
      recommendedPeriod: firstElectivePeriod,
      category: 'restrita',
      prerequisites: known(prereqsByCode[s.code]).filter((p) => p !== s.code),
      corequisites: [],
    })),
  ];
  const totalCredits =
    curriculo.core.reduce((sum, s) => sum + s.credits, 0) + sugestao.electiveSlots.reduce((sum, s) => sum + s.credits, 0);
  const def = {
    id,
    name,
    shortName: `${name} (Unicamp)`,
    totalPeriods,
    totalCredits,
    maxCreditsPerTerm: null,
    description: `Catálogo ${YEAR} (DAC · Unicamp), curso ${cg.toUpperCase()}.`,
    curriculum: refs,
  };
  fs.writeFileSync(path.join(CURR_OUT, `${id}.json`), JSON.stringify(def) + '\n', 'utf8');
  universityCourses.push({ id, name, shortName: def.shortName, totalPeriods, totalCredits, curriculumFile: `curricula/${id}.json` });
}
const sameName = {};
for (const c of universityCourses) sameName[c.name] = (sameName[c.name] || 0) + 1;
for (const c of universityCourses) {
  if (sameName[c.name] < 2) continue;
  const cg = c.id.split('-')[1] + 'g';
  c.name = `${c.name} (${turnoByCourse.get(cg) ?? 'curso ' + cg.toUpperCase()})`;
  c.shortName = `${c.name} (Unicamp)`;
}
universityCourses.sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));

// 5. Turmas
const offers = [];
for (const d of disciplines.filter(Boolean)) {
  for (const t of d.turmas) {
    if (t.slots.length === 0) continue; // sem horário (estágio, TCC, estudo dirigido)
    const reservas = t.reservas.map((r) => r.split(' - ')[0]).filter(Boolean);
    offers.push({
      id: `unicamp-${TERM}-${d.code}-${t.turma}`.toLowerCase(),
      courseCode: d.code,
      name: `Turma ${t.turma}`,
      ...(t.docentes.length ? { professor: t.docentes.join(', ') } : {}),
      schedule: t.slots.join(', '),
      notes: [t.vagas && `Vagas: ${t.vagas}`, reservas.length && `Reservada a cursos: ${reservas.join(', ')}`].filter(Boolean).join(' · '),
    });
  }
}

// 6. Grava
const SHARD_OUT = path.join(OUT_DIR, 'subjects');
const OFFERS_OUT = path.join(OUT_DIR, 'offers');
fs.rmSync(SHARD_OUT, { recursive: true, force: true });
fs.rmSync(OFFERS_OUT, { recursive: true, force: true });
fs.mkdirSync(SHARD_OUT, { recursive: true });
fs.mkdirSync(OFFERS_OUT, { recursive: true });
const shards = {};
for (const code of Object.keys(subjects).sort()) {
  (shards[code.slice(0, 3).replace(/[^A-Z0-9]/g, '_')] ||= {})[code] = subjects[code];
}
for (const [prefix, map] of Object.entries(shards)) {
  fs.writeFileSync(path.join(SHARD_OUT, `${prefix}.json`), JSON.stringify(map) + '\n', 'utf8');
}
fs.writeFileSync(path.join(OUT_DIR, 'subjects.json'), '{}\n', 'utf8');
fs.writeFileSync(path.join(OFFERS_OUT, `${TERM}.json`), JSON.stringify(offers) + '\n', 'utf8');
fs.writeFileSync(
  path.join(OUT_DIR, 'university.json'),
  JSON.stringify(
    {
      id: 'unicamp',
      name: 'Universidade Estadual de Campinas',
      shortName: 'Unicamp',
      currentTerm: TERM,
      currentTermLabel: TERM.replace('-', '.'),
      maxCreditsPerTerm: null,
      defaultCreditsWarning: 30,
      availableTerms: [TERM],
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
      courses: universityCourses.length,
      skippedCourses: skipped,
      subjects: Object.keys(subjects).length,
      offers: offers.length,
      term: TERM,
    },
    null,
    2
  )
);
