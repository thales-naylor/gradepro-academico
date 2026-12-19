import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

/**
 * Gera os dados normalizados da UFF (curricula/*.json + subjects/<PREFIXO>.json + offers/2026-2.json + university.json)
 * a partir do cache baixado por `npm run sync:uff:fetch` (scripts/fetch-uff.mjs).
 *
 * - Parser de PDF 100% em Node puro (zero dependencias externas), usando coordenadas (x, y) do JasperReports do IdUFF.
 * - Preserva `subjects.json` (curado a mao) e `curricula/uff-nutricao.json` intactos.
 * - Disciplinas novas vao para `subjects/<PREFIXO>.json` (carregadas sob demanda junto com o curso).
 */
const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CACHE_DIR = path.join(ROOT_DIR, '.cache', 'uff');
const PDF_DIR = path.join(CACHE_DIR, 'pdfs');
const QH_DIR = path.join(CACHE_DIR, 'qh-20262');
const OUT_DIR = path.join(ROOT_DIR, 'src', 'data', 'universities', 'uff');
const CURR_OUT = path.join(OUT_DIR, 'curricula');
const SHARD_OUT = path.join(OUT_DIR, 'subjects');
const OFFERS_OUT = path.join(OUT_DIR, 'offers');
const PROTECTED_CURRICULA = new Set(['uff-nutricao']);

if (!fs.existsSync(path.join(CACHE_DIR, 'manifest.json'))) {
  console.error('Cache nao encontrado. Rode antes: npm run sync:uff:fetch');
  process.exit(1);
}

fs.mkdirSync(CURR_OUT, { recursive: true });
fs.rmSync(SHARD_OUT, { recursive: true, force: true });
fs.mkdirSync(SHARD_OUT, { recursive: true });
fs.mkdirSync(OFFERS_OUT, { recursive: true });

for (const f of fs.readdirSync(CURR_OUT)) {
  if (!f.endsWith('.json')) continue;
  if (PROTECTED_CURRICULA.has(f.replace(/\.json$/, ''))) continue;
  fs.rmSync(path.join(CURR_OUT, f));
}

const manifest = JSON.parse(fs.readFileSync(path.join(CACHE_DIR, 'manifest.json'), 'utf8'));
const existingSubjects = JSON.parse(fs.readFileSync(path.join(OUT_DIR, 'subjects.json'), 'utf8'));
const existingUniversity = JSON.parse(fs.readFileSync(path.join(OUT_DIR, 'university.json'), 'utf8'));
const existingOffers = fs.existsSync(path.join(OFFERS_OUT, '2026-2.json'))
  ? JSON.parse(fs.readFileSync(path.join(OFFERS_OUT, '2026-2.json'), 'utf8'))
  : [];

function slugify(str) {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
}

function titleCasePt(str) {
  const lowerWords = new Set(['de', 'da', 'do', 'das', 'dos', 'e', 'em', 'a', 'o', 'as', 'os', 'à', 'às', 'ao', 'aos', 'para', 'com', 'por', 'na', 'no', 'nas', 'nos']);
  const keepUpper = new Set(['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII', 'XIII', 'XIV', 'XV', 'TCC', 'UFF', 'EAD', 'TI', 'IA', 'SUS', 'LIBRAS']);
  return String(str || '')
    .trim()
    .replace(/\s+/g, ' ')
    .split(' ')
    .map((word, i) => {
      const clean = word.replace(/[().,:;/-]/g, '');
      if (keepUpper.has(clean.toUpperCase())) return word.toUpperCase();
      const low = word.toLowerCase();
      if (i > 0 && lowerWords.has(low)) return low;
      return low.replace(/(^|[-(/])([a-zà-öø-ÿ])/g, (_, sep, ch) => sep + ch.toUpperCase());
    })
    .join(' ');
}

function decodePdfLiteral(s) {
  let out = '';
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '\\' && i + 1 < s.length) {
      const next = s[i + 1];
      if (next === 'n') { out += '\n'; i++; }
      else if (next === 'r') { out += '\r'; i++; }
      else if (next === 't') { out += '\t'; i++; }
      else if (next === '(' || next === ')' || next === '\\') { out += next; i++; }
      else if (/[0-7]/.test(next)) {
        const oct = s.slice(i + 1, i + 4).match(/^[0-7]{1,3}/)[0];
        out += String.fromCharCode(parseInt(oct, 8));
        i += oct.length;
      } else { out += next; i++; }
    } else {
      out += s[i];
    }
  }
  return out;
}

function extractPdfPages(pdfPath) {
  const raw = fs.readFileSync(pdfPath).toString('latin1');
  const pages = [];
  const streamRe = /stream\r?\n([\s\S]*?)\r?\nendstream/g;
  let m;
  while ((m = streamRe.exec(raw)) !== null) {
    let dec;
    try {
      dec = zlib.inflateSync(Buffer.from(m[1], 'latin1')).toString('latin1');
    } catch {
      continue;
    }
    if (!dec.includes('BT')) continue;
    const items = [];
    // BT/ET so como operadores isolados: "METODOLOGIAS" contem "ET" e cortava o bloco antes do nome
    const btRe = /(?:^|\s)BT\s([\s\S]*?)\sET(?=\s|$)/g;
    let bm;
    while ((bm = btRe.exec(dec)) !== null) {
      const blk = bm[1];
      let x = 0;
      let y = 0;
      const tokenRe =
        /([\d.-]+)\s+([\d.-]+)\s+([\d.-]+)\s+([\d.-]+)\s+([\d.-]+)\s+([\d.-]+)\s+Tm|([\d.-]+)\s+([\d.-]+)\s+T[dD]|\(([^\\()]*(?:\\.[^\\()]*)*)\)\s*Tj|\[([\s\S]*?)\]\s*TJ/g;
      let tk;
      while ((tk = tokenRe.exec(blk)) !== null) {
        if (tk[1] !== undefined) {
          x = parseFloat(tk[5]);
          y = parseFloat(tk[6]);
        } else if (tk[7] !== undefined) {
          x += parseFloat(tk[7]);
          y += parseFloat(tk[8]);
        } else {
          let txt = '';
          if (tk[9] !== undefined) txt = decodePdfLiteral(tk[9]);
          else if (tk[10] !== undefined) {
            txt = [...tk[10].matchAll(/\(([^\\()]*(?:\\.[^\\()]*)*)\)/g)]
              .map((p) => decodePdfLiteral(p[1]))
              .join('');
          }
          if (txt.trim()) items.push({ x: Math.round(x), y: Math.round(y), text: txt.trim() });
        }
      }
    }
    if (items.length > 0) pages.push(items);
  }
  return pages;
}

function chToCredits(chT, chP, chEs, chTotal) {
  // UFF: 15h = 1 credito (ou 17h em alguns cursos de 17 semanas -> Math.round(ch / 15))
  const t = Math.round(chT / 15);
  const p = Math.round((chP + chEs) / 15);
  let total = Math.max(1, Math.round((chTotal || chT + chP + chEs) / 15));
  if (t + p === total) return [total, t, p];
  if (p === 0) return [total, total, 0];
  if (t === 0) return [total, 0, total];
  const scaledT = Math.min(total, Math.max(0, Math.round((t / (t + p)) * total)));
  return [total, scaledT, total - scaledT];
}

function parseUffPdf(meta, pdfPath) {
  const pages = extractPdfPages(pdfPath);
  if (pages.length === 0) return null;

  let totalPeriods = 8;
  let maxPeriods = 14;
  let totalHours = 0;
  let optHours = 0;
  let shift = meta.shift || '';
  let curCode = meta.curCode || '';

  // Header metadata from page 1
  for (const it of pages[0]) {
    const prevM = it.text.match(/PREVISTO\s*-\s*(\d+)/i);
    if (prevM) totalPeriods = parseInt(prevM[1], 10);
    const maxM = it.text.match(/M[ÁA]XIMO\s*-\s*(\d+)/i);
    if (maxM) maxPeriods = parseInt(maxM[1], 10);
    const totM = it.text.match(/Carga hor[áa]ria total:\s*(\d+)/i);
    if (totM) totalHours = parseInt(totM[1], 10);
    const optM = it.text.match(/\(O\)\s*Carga hor[áa]ria optativa:\s*(\d+)/i);
    if (optM) optHours = parseInt(optM[1], 10);
    const turM = it.text.match(/Turno:\s*(.+)/i);
    if (turM && !shift) shift = turM[1].trim();
  }

  let currentPeriod = 0; // 0 = optativas / sem periodo
  const courses = [];

  for (const page of pages) {
    // Ignore footer (y < 75) and page title header (y > 570)
    const body = page.filter((it) => it.y >= 75 && it.y <= 570);

    // Find period markers & section headers (including "Não periodizada (...)"!)
    const markers = body
      .filter(
        (it) =>
          it.x < 80 &&
          (/^\d+º\s*per[íi]odo$/i.test(it.text) ||
            /^N[ãa]o\s+periodizada|^Optativas|^Atividades|^Eletivas/i.test(it.text))
      )
      .sort((a, b) => b.y - a.y);

    // Find subject anchor rows: valid UFF discipline code at x < 70
    const anchors = body
      .filter((it) => it.x < 70 && /^[A-Z]{2,4}\d{4,6}$/.test(it.text))
      .sort((a, b) => b.y - a.y);

    // Also detect "Total de Carga Horária" lines so we don't bleed text across section boundaries
    const stops = body
      .filter((it) => it.x < 80 && /^Total de|^Código$/i.test(it.text))
      .map((it) => it.y);

    // Process markers & anchors in strict top-to-bottom order (so a period header at the bottom
    // of page N properly sets `currentPeriod` for the anchors at the top of page N+1!)
    const timeline = [
      ...markers.map((mk) => ({ kind: 'marker', y: mk.y, item: mk })),
      ...anchors.map((anc, idx) => ({ kind: 'anchor', y: anc.y, item: anc, anchorIdx: idx })),
    ].sort((a, b) => b.y - a.y || (a.kind === 'marker' ? -1 : 1));

    for (const ev of timeline) {
      if (ev.kind === 'marker') {
        const pm = ev.item.text.match(/^(\d+)º\s*per[íi]odo$/i);
        currentPeriod = pm ? parseInt(pm[1], 10) : 0;
        continue;
      }

      const i = ev.anchorIdx;
      const anc = ev.item;

      // Vertical band (Voronoi 1D) around anc.y
      let yTop = i > 0 ? (anchors[i - 1].y + anc.y) / 2 : anc.y + 18;
      let yBot = i + 1 < anchors.length ? (anc.y + anchors[i + 1].y) / 2 : anc.y - 18;
      // Clip band by any header/total/marker line
      for (const sy of [...stops, ...markers.map((mk) => mk.y)]) {
        if (sy > anc.y && sy < yTop) yTop = sy - 1;
        if (sy < anc.y && sy > yBot) yBot = sy + 1;
      }
      // Cap vertical spread to avoid picking unrelated text far away
      yTop = Math.min(yTop, anc.y + 24);
      yBot = Math.max(yBot, anc.y - 24);

      const band = body
        .filter((it) => it.y <= yTop && it.y >= yBot && it !== anc)
        .sort((a, b) => b.y - a.y || a.x - b.x);

      const nameParts = band.filter((it) => it.x >= 72 && it.x < 280).map((it) => it.text);
      const tipoItem = band.find((it) => it.x >= 280 && it.x < 312);
      const chtItem = band.find((it) => it.x >= 312 && it.x < 348 && /^\d+$/.test(it.text));
      const chpItem = band.find((it) => it.x >= 348 && it.x < 380 && /^\d+$/.test(it.text));
      const chesItem = band.find((it) => it.x >= 380 && it.x < 414 && /^\d+$/.test(it.text));
      const chtotItem = band.find((it) => it.x >= 414 && it.x < 458 && /^\d+$/.test(it.text));
      const prereqText = band.filter((it) => it.x >= 545 && it.x < 700).map((it) => it.text).join(' ');
      const coreqText = band.filter((it) => it.x >= 700).map((it) => it.text).join(' ');

      const rawName = nameParts.join(' ').replace(/\s+/g, ' ').trim();
      const tipo = (tipoItem?.text || '').toUpperCase();
      const chT = parseInt(chtItem?.text || '0', 10);
      const chP = parseInt(chpItem?.text || '0', 10);
      const chEs = parseInt(chesItem?.text || '0', 10);
      const chTot = parseInt(chtotItem?.text || '0', 10) || chT + chP + chEs;

      // Extract [1 - CODE] patterns from prereqs & coreqs
      const prereqs = [...new Set([...prereqText.matchAll(/\b([A-Z]{2,4}\d{4,6})\b/g)].map((x) => x[1]))].filter(
        (c) => c !== anc.text
      );
      const coreqs = [...new Set([...coreqText.matchAll(/\b([A-Z]{2,4}\d{4,6})\b/g)].map((x) => x[1]))].filter(
        (c) => c !== anc.text
      );

      let category = 'obrigatoria';
      if (tipo === 'O' || tipo === 'ON' || tipo === 'E') category = 'restrita';
      else if (tipo === 'EL' || tipo === 'OL' || tipo === 'AC') category = 'livre';
      else if (currentPeriod === 0) category = 'restrita';

      // Skip deactivated optatives so the catalog stays clean
      if (category !== 'obrigatoria' && /\(Desativada\)/i.test(rawName)) continue;

      courses.push({
        code: anc.text,
        name: rawName ? titleCasePt(rawName) : anc.text,
        credits: chToCredits(chT, chP, chEs, chTot),
        recommendedPeriod: currentPeriod > 0 ? currentPeriod : Math.min(Math.max(1, totalPeriods - 2), 6),
        category,
        prerequisites: prereqs,
        corequisites: coreqs,
      });
    }
  }

  // Deduplicate by code (prefer mandatory over optative)
  const byCode = new Map();
  for (const c of courses) {
    const prev = byCode.get(c.code);
    if (!prev || (prev.category !== 'obrigatoria' && c.category === 'obrigatoria')) {
      byCode.set(c.code, c);
    }
  }
  const unique = [...byCode.values()];
  const codeSet = new Set(unique.map((c) => c.code));

  // Keep only prerequisites/corequisites present in this curriculum + break any cycle
  for (const c of unique) {
    c.prerequisites = c.prerequisites.filter((p) => codeSet.has(p));
    c.corequisites = c.corequisites.filter((p) => codeSet.has(p));
  }

  // Cycle check (DFS)
  const adj = new Map(unique.map((c) => [c.code, c.prerequisites]));
  const color = new Map();
  let cyclesBroken = 0;
  function dfs(node) {
    color.set(node, 1);
    const nexts = adj.get(node) || [];
    for (let i = nexts.length - 1; i >= 0; i--) {
      const dep = nexts[i];
      if (color.get(dep) === 1) {
        nexts.splice(i, 1);
        cyclesBroken++;
      } else if (!color.get(dep)) {
        dfs(dep);
      }
    }
    color.set(node, 2);
  }
  for (const code of adj.keys()) {
    if (!color.get(code)) dfs(code);
  }

  const mandatoryCount = unique.filter((c) => c.category === 'obrigatoria').length;
  const maxPeriodFound = Math.max(
    totalPeriods,
    ...unique.filter((c) => c.category === 'obrigatoria').map((c) => c.recommendedPeriod),
    1
  );
  const totalCredits = totalHours > 0 ? Math.round(totalHours / 15) : unique.filter((c) => c.category === 'obrigatoria').reduce((s, c) => s + c.credits[0], 0);

  return {
    courseNum: meta.courseNum,
    rawOption: meta.courseOption,
    curCode,
    shift,
    totalPeriods: maxPeriodFound,
    maxPeriods,
    totalCredits,
    optHours,
    mandatoryCount,
    optativeCount: unique.length - mandatoryCount,
    cyclesBroken,
    courses: unique,
  };
}

// 1. Parse all cached PDFs
const parsed = [];
let skippedEmpty = 0;
for (const meta of manifest) {
  if (meta.status !== 'ok' || !meta.pdfFile) {
    skippedEmpty++;
    continue;
  }
  const pdfPath = path.join(PDF_DIR, meta.pdfFile);
  if (!fs.existsSync(pdfPath)) continue;
  const res = parseUffPdf(meta, pdfPath);
  if (!res || res.mandatoryCount < 5) {
    skippedEmpty++;
    continue;
  }
  parsed.push(res);
}

// 2. Clean display names & disambiguate duplicates
function cleanUffName(opt) {
  const withoutNum = opt.replace(/^\d+\s*-\s*/, '').trim();
  const formatted = withoutNum
    .replace(/\(\s*/g, ' (')
    .replace(/\s*\)/g, ')')
    .replace(/\s+/g, ' ')
    .trim();
  return titleCasePt(formatted);
}

const baseNames = parsed.map((p) => cleanUffName(p.rawOption));
const freq = new Map();
for (const n of baseNames) freq.set(n, (freq.get(n) || 0) + 1);
parsed.forEach((p, i) => {
  let name = baseNames[i];
  if (freq.get(name) > 1) {
    const extra = p.shift && p.shift !== '-' ? `${p.shift}` : `Cód. ${p.courseNum}`;
    name = `${name} (${extra})`;
  }
  p.displayName = name;
});
// If still duplicate (same name + same shift), append courseNum
const freq2 = new Map();
for (const p of parsed) freq2.set(p.displayName, (freq2.get(p.displayName) || 0) + 1);
for (const p of parsed) {
  if (freq2.get(p.displayName) > 1) {
    p.displayName = `${p.displayName} [${p.courseNum}]`;
  }
}

parsed.sort((a, b) => a.displayName.localeCompare(b.displayName, 'pt-BR'));

// 3. Generate curricula + subject shards
const usedIds = new Set(['uff-nutricao']);
const subjectsToShard = {};
const universityCourses = [];
const allOfferableCodes = new Set(Object.keys(existingSubjects));

for (const p of parsed) {
  const isNutricaoNiteroi = p.courseNum === '09';
  let id;
  if (isNutricaoNiteroi) {
    id = 'uff-nutricao';
  } else {
    const base = `uff-${slugify(p.displayName)}`;
    id = base;
    let n = 2;
    while (usedIds.has(id)) id = `${base}-${n++}`;
    usedIds.add(id);
  }

  for (const s of p.courses) {
    allOfferableCodes.add(s.code);
    // O PDF de um curso as vezes perde o nome (vira o codigo); outro curso pode trazer o nome certo
    if (subjectsToShard[s.code]?.name === s.code && s.name !== s.code) subjectsToShard[s.code].name = s.name;
    if (!existingSubjects[s.code] && !subjectsToShard[s.code]) {
      subjectsToShard[s.code] = {
        code: s.code,
        name: s.name,
        credits: s.credits,
        defaultDifficulty: 3,
      };
    }
  }

  if (!PROTECTED_CURRICULA.has(id)) {
    const def = {
      id,
      name: p.displayName,
      shortName: `${p.displayName} (UFF)`,
      totalPeriods: p.totalPeriods,
      totalCredits: p.totalCredits,
      maxCreditsPerTerm: null,
      description: `Currículo ${p.curCode}${p.shift ? ` · ${p.shift}` : ''} · Importado da Matriz Curricular oficial (IdUFF).`,
      curriculum: p.courses.map((c) => ({
        courseCode: c.code,
        recommendedPeriod: c.recommendedPeriod,
        category: c.category,
        prerequisites: c.prerequisites,
        corequisites: c.corequisites,
      })),
    };
    fs.writeFileSync(path.join(CURR_OUT, `${id}.json`), JSON.stringify(def) + '\n', 'utf8');
  }

  const existingNut = existingUniversity.courses.find((x) => x.id === 'uff-nutricao');
  universityCourses.push(
    id === 'uff-nutricao' && existingNut
      ? existingNut
      : {
          id,
          name: p.displayName,
          shortName: `${p.displayName} (UFF)`,
          totalPeriods: p.totalPeriods,
          totalCredits: p.totalCredits,
          curriculumFile: `curricula/${id}.json`,
        }
  );
}

// Nome ainda ausente no PDF (nameParts vazio): usa o nome do Quadro de Horarios, quando a disciplina tem turma
const qhNames = new Map();
if (fs.existsSync(QH_DIR)) {
  for (const file of fs.readdirSync(QH_DIR).filter((f) => f.endsWith('.json'))) {
    for (const row of JSON.parse(fs.readFileSync(path.join(QH_DIR, file), 'utf8')).rows || []) {
      const code = String(row.courseCode || '').toUpperCase();
      if (code && row.subjectName && !qhNames.has(code)) qhNames.set(code, titleCasePt(String(row.subjectName)));
    }
  }
}
let unnamed = 0;
for (const s of Object.values(subjectsToShard)) {
  if (s.name !== s.code) continue;
  if (qhNames.has(s.code)) s.name = qhNames.get(s.code);
  else unnamed++;
}
console.log(`[UFF] disciplinas ainda sem nome (sem turma no QH e sem nome no PDF): ${unnamed}`);

// Write subject shards by 3-char prefix
const shards = {};
for (const code of Object.keys(subjectsToShard).sort()) {
  const prefix = code.slice(0, 3).replace(/[^A-Z0-9]/g, '_');
  (shards[prefix] ||= {})[code] = subjectsToShard[code];
}
for (const [prefix, map] of Object.entries(shards)) {
  fs.writeFileSync(path.join(SHARD_OUT, `${prefix}.json`), JSON.stringify(map) + '\n', 'utf8');
}

// 4. Merge 2026.2 offers from Quadro de Horarios (preserving existing Nutrição offers!)
const DAY_LABELS = ['SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SAB'];
const offerByKey = new Map();
for (const off of existingOffers) {
  offerByKey.set(`${off.courseCode.toUpperCase()}::${off.name.toLowerCase()}`, off);
}

let qhOffersAdded = 0;
if (fs.existsSync(QH_DIR)) {
  for (const file of fs.readdirSync(QH_DIR).filter((f) => f.endsWith('.json'))) {
    const data = JSON.parse(fs.readFileSync(path.join(QH_DIR, file), 'utf8'));
    for (const row of data.rows || []) {
      const code = String(row.courseCode || '').toUpperCase();
      const turma = String(row.turma || '').trim();
      if (!code || !turma || !allOfferableCodes.has(code)) continue;
      const key = `${code}::${turma.toLowerCase()}`;
      if (offerByKey.has(key)) continue;

      const slotParts = [];
      (row.days || []).forEach((cell, dIdx) => {
        if (!cell) return;
        const times = [...cell.matchAll(/(\d{2}:\d{2})\s*-\s*(\d{2}:\d{2})/g)];
        for (const t of times) {
          slotParts.push(`${DAY_LABELS[dIdx]} ${t[1]}-${t[2]}`);
        }
      });
      if (slotParts.length === 0) continue;

      offerByKey.set(key, {
        id: `uff-2026-2-${code.toLowerCase()}-${slugify(turma) || 't1'}`,
        courseCode: code,
        name: turma,
        schedule: slotParts.join(', '),
      });
      qhOffersAdded++;
    }
  }
}

const mergedOffers = [...offerByKey.values()];
fs.writeFileSync(path.join(OFFERS_OUT, '2026-2.json'), JSON.stringify(mergedOffers) + '\n', 'utf8');

// 5. Update university.json
fs.writeFileSync(
  path.join(OUT_DIR, 'university.json'),
  JSON.stringify({ ...existingUniversity, courses: universityCourses }, null, 2) + '\n',
  'utf8'
);

console.log(
  JSON.stringify(
    {
      uffCoursesPublished: universityCourses.length,
      skippedEmpty,
      newSubjectsInShards: Object.keys(subjectsToShard).length,
      subjectShards: Object.keys(shards).length,
      offers20262Total: mergedOffers.length,
      offers20262AddedFromQH: qhOffersAdded,
      cyclesBrokenTotal: parsed.reduce((s, p) => s + p.cyclesBroken, 0),
      sample: parsed.slice(0, 8).map((p) => ({
        name: p.displayName,
        periods: p.totalPeriods,
        mandatory: p.mandatoryCount,
        optatives: p.optativeCount,
      })),
    },
    null,
    2
  )
);
