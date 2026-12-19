import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Baixa (com cache em .cache/usp) e gera os dados normalizados da USP a partir do JupiterWeb público:
 *   jupColegiadoLista?tipo=D                         -> unidades
 *   jupCursoLista?codcg=<U>&tipo=N                   -> cursos da unidade
 *   listarGradeCurricular?codcg&codcur&codhab&tipo=N -> grade (obrigatórias, optativas eletivas/livres, requisitos)
 *   obterTurma?sgldis=<COD>                          -> turmas (código AAAAS + turma, horários, professores)
 *
 * Uso: npm run sync:usp -- --ano 2027 --semestre 1
 * Turmas só são baixadas para disciplinas que aparecem em alguma grade (a USP tem dezenas de milhares).
 */
const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CACHE_DIR = path.join(ROOT_DIR, '.cache', 'usp');
const OUT_DIR = path.join(ROOT_DIR, 'src', 'data', 'universities', 'usp');
const BASE = 'https://uspdigital.usp.br/jupiterweb/';
const UA = 'GradePro-Academico-Sync/1.0 (student academic planner)';

const argValue = (name, fallback) => {
  const i = process.argv.indexOf(name);
  return i > -1 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
};
const YEAR = argValue('--ano', '2027');
const SEM = argValue('--semestre', '1');
const TERM = `${YEAR}-${SEM}`;
const DAYS = { seg: 'SEG', ter: 'TER', qua: 'QUA', qui: 'QUI', sex: 'SEX', sab: 'SAB', 'sáb': 'SAB' };
const ENTITIES = {
  aacute: 'á', eacute: 'é', iacute: 'í', oacute: 'ó', uacute: 'ú', Aacute: 'Á', Eacute: 'É', Iacute: 'Í',
  Oacute: 'Ó', Uacute: 'Ú', ccedil: 'ç', Ccedil: 'Ç', atilde: 'ã', Atilde: 'Ã', otilde: 'õ', Otilde: 'Õ',
  acirc: 'â', Acirc: 'Â', ecirc: 'ê', Ecirc: 'Ê', ocirc: 'ô', Ocirc: 'Ô', agrave: 'à', nbsp: ' ', ordm: 'º',
  ordf: 'ª', amp: '&', quot: '"',
};
function tokens(html) {
  return String(html || '')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<[^>]+>/g, ' | ')
    .replace(/&([a-zA-Z]+);/g, (m, e) => ENTITIES[e] ?? m)
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .split('|')
    .map((t) => t.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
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
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function cachedFetch(url, cacheName) {
  const file = path.join(CACHE_DIR, cacheName);
  if (fs.existsSync(file)) return fs.readFileSync(file, 'latin1');
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(BASE + url, { headers: { 'User-Agent': UA } });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const buf = Buffer.from(await res.arrayBuffer());
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, buf);
      await sleep(250);
      return buf.toString('latin1');
    } catch (err) {
      if (attempt >= 5) throw new Error(`${url}: ${err.message}`);
      await sleep(/429|503/.test(err.message) ? 30000 * attempt : 2000 * attempt);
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

const CODE_RE = /^[A-Z0-9]{3}\d{4}$/;

/** Grade: blocos "Disciplinas Obrigatórias" / "Disciplinas Optativas Eletivas" / "Disciplinas Optativas Livres". */
function parseGrade(html) {
  const t = tokens(html);
  const idealPeriods = Number(t[t.indexOf('Ideal') + 1]?.match(/^(\d+) semestres/)?.[1] || 0);
  let optCredits = [...t.join(' | ').matchAll(/Créditos em optativas ([^:]+): (\d+)/g)].map((m) => ({ label: m[1].trim(), credits: Number(m[2]) }));
  if (!optCredits.length) {
    // Sem o texto explicativo: usa a tabela de carga horária (crédito-aula = 15h, crédito-trabalho = 30h)
    for (const label of ['Optativa Livre', 'Optativa Eletiva']) {
      const i = t.indexOf(label);
      if (i < 0 || !/^\d+$/.test(t[i + 1] || '') || !/^\d+$/.test(t[i + 2] || '')) continue;
      const credits = Math.round(Number(t[i + 1]) / 15 + Number(t[i + 2]) / 30);
      if (credits > 0) optCredits.push({ label: label.replace('Optativa ', '') + 's', credits });
    }
  }
  const entries = [];
  let section = null;
  let period = 0;
  let current = null;
  for (let i = 0; i < t.length; i++) {
    const x = t[i];
    if (x === 'Disciplinas Obrigatórias') section = 'obrigatoria';
    else if (x === 'Disciplinas Optativas Eletivas') section = 'restrita';
    else if (x === 'Disciplinas Optativas Livres') section = 'livre';
    if (!section) continue;
    const pm = x.match(/^(\d+)º Período Ideal$/);
    if (pm) {
      period = Number(pm[1]);
      continue;
    }
    if (CODE_RE.test(x) && t[i + 1] && /^\d+$/.test(t[i + 2] || '') && /^\d+$/.test(t[i + 3] || '')) {
      current = {
        code: x,
        name: t[i + 1],
        credits: Number(t[i + 2]) + Number(t[i + 3]),
        period: period || 1,
        category: section,
        reqGroups: [[]],
      };
      entries.push(current);
      i += 3;
      continue;
    }
    if (!current) continue;
    const rm = x.match(/^([A-Z0-9]{3}\d{4}) - /);
    if (rm && t[i + 1] === 'Requisito') current.reqGroups[current.reqGroups.length - 1].push(rm[1]);
    else if (x === 'ou') current.reqGroups.push([]);
  }
  for (const e of entries) {
    // Requisitos alternativos ("ou"): fica a maior alternativa toda dentro da grade; senão, o comum a todas
    const groups = e.reqGroups.filter((g) => g.length);
    const inGrade = new Set(entries.map((x) => x.code));
    const inside = groups.filter((g) => g.every((c) => inGrade.has(c))).sort((a, b) => b.length - a.length);
    e.prerequisites = inside[0] ?? (groups.length ? groups[0].filter((c) => groups.every((g) => g.includes(c))) : []);
    delete e.reqGroups;
  }
  return { idealPeriods, optCredits, entries };
}

/** Turmas do período: código AAAAS + turma (ex. 2027141), linhas "ter | 08:00 | 09:40 | (R) Prof". */
function parseTurmas(html, termPrefix) {
  const t = tokens(html);
  const turmas = [];
  let cur = null;
  for (let i = 0; i < t.length; i++) {
    if (t[i] === 'Código da Turma:') {
      const code = t[i + 1] || '';
      cur = code.startsWith(termPrefix) ? { turma: code.slice(termPrefix.length), slots: [], profs: [], tipo: '', vagas: 0 } : null;
      if (cur) turmas.push(cur);
      continue;
    }
    if (!cur) continue;
    if (t[i] === 'Tipo da Turma:') cur.tipo = t[i + 1] || '';
    const day = DAYS[t[i]];
    if (day && /^\d{2}:\d{2}$/.test(t[i + 1] || '') && /^\d{2}:\d{2}$/.test(t[i + 2] || '')) {
      cur.slots.push(`${day} ${t[i + 1]}-${t[i + 2]}`);
      const prof = t[i + 3] || '';
      if (/^\(.\) /.test(prof)) cur.profs.push(prof.replace(/^\(.\) /, ''));
      i += 2;
    }
    if (t[i] === 'Matriculados' && /^\d+$/.test(t[i + 2] || '')) cur.vagas = Number(t[i + 2]);
  }
  for (const x of turmas) {
    x.slots = [...new Set(x.slots)];
    x.profs = [...new Set(x.profs)];
  }
  return turmas;
}

// ================= main =================
fs.mkdirSync(CACHE_DIR, { recursive: true });
const unitsHtml = await cachedFetch('jupColegiadoLista?tipo=D', 'units.html');
const units = [...new Set([...unitsHtml.matchAll(/jupColegiadoMenu\.jsp\?codcg=(\d+)/g)].map((m) => m[1]))];
const courseLinks = [];
for (const cg of units) {
  const html = await cachedFetch(`jupCursoLista?codcg=${cg}&tipo=N`, `cursos/${cg}.html`);
  // linha: link da grade + coluna "Período" (integral, noturno, diurno...)
  for (const m of html.matchAll(/<A HREF="listarGradeCurricular\?codcg=(\d+)&codcur=(\d+)&codhab=(\d+)&tipo=N"[^>]*>\s*([^<]+?)\s*<\/a>[\s\S]*?<td[^>]*>([\s\S]*?)<\/td>/gi)) {
    courseLinks.push({ cg: m[1], cur: m[2], hab: m[3], name: tokens(m[4]).join(' '), turno: tokens(m[5]).join(' ') });
  }
}
const unitNames = new Map([...unitsHtml.matchAll(/codcg=(\d+)&tipo=D&nomclg=([^"]+)"/g)].map((m) => [m[1], decodeURIComponent(m[2].replace(/\+/g, ' ')) ]));
console.log(`[USP] ${units.length} unidades, ${courseLinks.length} cursos/habilitações`);

let n = 0;
const grades = await pool(courseLinks, 2, async (c) => {
  const html = await cachedFetch(
    `listarGradeCurricular?codcg=${c.cg}&codcur=${c.cur}&codhab=${c.hab}&tipo=N`,
    `grades/${c.cur}-${c.hab}.html`
  );
  if (++n % 50 === 0) console.log(`  grades ${n}/${courseLinks.length}`);
  return { ...c, ...parseGrade(html) };
});

const subjects = {};
for (const g of grades) {
  for (const e of g.entries) {
    if (!subjects[e.code]) subjects[e.code] = { code: e.code, name: e.name, credits: [e.credits, e.credits, 0], defaultDifficulty: 3 };
  }
}
const codes = Object.keys(subjects).sort();
console.log(`[USP] ${codes.length} disciplinas nas grades; baixando turmas ${TERM}`);
n = 0;
const termPrefix = `${YEAR}${SEM}`;
const turmasByCode = {};
await pool(codes, 3, async (code) => {
  const html = await cachedFetch(`obterTurma?sgldis=${code}`, `turmas/${code}.html`);
  turmasByCode[code] = parseTurmas(html, termPrefix);
  if (++n % 500 === 0) console.log(`  turmas ${n}/${codes.length}`);
});

// Currículos
const CURR_OUT = path.join(OUT_DIR, 'curricula');
fs.rmSync(CURR_OUT, { recursive: true, force: true });
fs.mkdirSync(CURR_OUT, { recursive: true });
const universityCourses = [];
const usedIds = new Set();
const skipped = [];
for (const g of grades) {
  const obrig = g.entries.filter((e) => e.category === 'obrigatoria');
  if (obrig.length < 5 || !g.idealPeriods) {
    skipped.push(`${g.cur}-${g.hab}`);
    continue;
  }
  const unit = unitNames.get(g.cg) || '';
  // sigla pelas iniciais: "Faculdade de Filosofia, Ciências e Letras de Ribeirão Preto" -> FFCLRP
  const shortUnit = unit.match(/\(([^)]+)\)/)?.[1] ?? unit.split(/[\s,-]+/).filter((w) => /^[A-ZÁÉÍÓÚÂÊÔÃÕÇ]/.test(w)).map((w) => w[0]).join('');
  let id = `usp-${g.cur}-${g.hab}-${slugify(g.name)}`.slice(0, 80);
  while (usedIds.has(id)) id += '-x';
  usedIds.add(id);
  const totalPeriods = g.idealPeriods;
  const inGrade = new Set(g.entries.map((e) => e.code));
  const seen = new Set();
  const refs = [];
  for (const e of g.entries) {
    if (seen.has(e.code)) continue;
    seen.add(e.code);
    refs.push({
      courseCode: e.code,
      recommendedPeriod: Math.min(e.period, totalPeriods),
      category: e.category,
      prerequisites: e.prerequisites.filter((p) => inGrade.has(p) && p !== e.code),
      corequisites: [],
    });
  }
  // Slots genéricos de optativas: blocos de ~4 créditos espalhados nos períodos com menos obrigatórias
  const load = Array.from({ length: totalPeriods + 1 }, () => 0);
  for (const e of obrig) load[Math.min(e.period, totalPeriods)] += e.credits;
  let slotN = 0;
  for (const opt of g.optCredits) {
    let left = opt.credits;
    while (left > 0) {
      const cr = Math.min(4, left);
      left -= cr;
      let best = Math.ceil(totalPeriods / 2);
      for (let p = best; p <= totalPeriods; p++) if (load[p] < load[best]) best = p;
      load[best] += cr;
      refs.push({
        courseCode: `OPT-USP-P${best}-${++slotN}`,
        recommendedPeriod: best,
        category: /livre/i.test(opt.label) ? 'livre' : 'restrita',
        prerequisites: [],
        corequisites: [],
        isElectiveSlot: true,
        creditsOverride: [cr, cr, 0],
        nameOverride: `Optativa (${opt.label})`,
      });
    }
  }
  const totalCredits = obrig.reduce((s, e) => s + e.credits, 0) + g.optCredits.reduce((s, o) => s + o.credits, 0);
  // mesmo curso em turnos diferentes (ex. Direito diurno/noturno): o turno entra no nome
  const twin = grades.some((o) => o !== g && o.cg === g.cg && o.name === g.name);
  const name = twin && g.turno ? `${g.name} - ${g.turno}` : g.name;
  const def = {
    id,
    name,
    shortName: `${name} (USP${shortUnit ? ' · ' + shortUnit : ''})`,
    totalPeriods,
    totalCredits,
    maxCreditsPerTerm: null,
    description: `${unit} — JupiterWeb (curso ${g.cur}, habilitação ${g.hab}).`,
    curriculum: refs,
  };
  fs.writeFileSync(path.join(CURR_OUT, `${id}.json`), JSON.stringify(def) + '\n', 'utf8');
  universityCourses.push({ id, name: shortUnit ? `${name} (${shortUnit})` : name, shortName: def.shortName, totalPeriods, totalCredits, curriculumFile: `curricula/${id}.json` });
}
// Ainda repetidos (habilitações com o mesmo nome e turno): o código do curso diferencia
const nameCount = {};
for (const c of universityCourses) nameCount[c.name] = (nameCount[c.name] || 0) + 1;
for (const c of universityCourses) if (nameCount[c.name] > 1) c.name += ` [${c.id.split('-').slice(1, 3).join('-')}]`;
universityCourses.sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));

// Turmas
const offers = [];
for (const code of codes) {
  for (const t of turmasByCode[code] || []) {
    if (!t.slots.length) continue;
    offers.push({
      id: `usp-${TERM}-${code}-${t.turma}`.toLowerCase(),
      courseCode: code,
      name: `Turma ${t.turma}`,
      ...(t.profs.length ? { professor: t.profs.join(', ') } : {}),
      schedule: t.slots.join(', '),
      notes: [t.tipo, t.vagas ? `Vagas: ${t.vagas}` : ''].filter(Boolean).join(' · '),
    });
  }
}

// Grava
const SHARD_OUT = path.join(OUT_DIR, 'subjects');
const OFFERS_OUT = path.join(OUT_DIR, 'offers');
fs.rmSync(SHARD_OUT, { recursive: true, force: true });
fs.rmSync(OFFERS_OUT, { recursive: true, force: true });
fs.mkdirSync(SHARD_OUT, { recursive: true });
fs.mkdirSync(OFFERS_OUT, { recursive: true });
const shards = {};
for (const code of codes) (shards[code.slice(0, 3)] ||= {})[code] = subjects[code];
for (const [prefix, map] of Object.entries(shards)) {
  fs.writeFileSync(path.join(SHARD_OUT, `${prefix}.json`), JSON.stringify(map) + '\n', 'utf8');
}
fs.writeFileSync(path.join(OUT_DIR, 'subjects.json'), '{}\n', 'utf8');
fs.writeFileSync(path.join(OFFERS_OUT, `${TERM}.json`), JSON.stringify(offers) + '\n', 'utf8');
fs.writeFileSync(
  path.join(OUT_DIR, 'university.json'),
  JSON.stringify(
    {
      id: 'usp',
      name: 'Universidade de São Paulo',
      shortName: 'USP',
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
console.log(JSON.stringify({ courses: universityCourses.length, skipped: skipped.length, subjects: codes.length, offers: offers.length, term: TERM }, null, 2));
