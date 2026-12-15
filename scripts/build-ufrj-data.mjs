import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Gera os dados normalizados da UFRJ (curricula/*.json + subjects/<PREFIXO>.json + university.json)
 * a partir do cache baixado por `npm run sync:ufrj:fetch` (scripts/fetch-ufrj-siga.mjs).
 *
 * - NUNCA sobrescreve `subjects.json` (catalogo curado a mao, carregado de imediato) nem `curricula/ufrj-eel.json`.
 * - Disciplinas novas vao para `subjects/<PREFIXO>.json` (carregadas sob demanda junto com o curso).
 */
const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CACHE_DIR = path.join(ROOT_DIR, '.cache', 'ufrj-siga');
const DIST_DIR = path.join(CACHE_DIR, 'distribuicoes');
const OUT_DIR = path.join(ROOT_DIR, 'src', 'data', 'universities', 'ufrj');
const CURR_OUT = path.join(OUT_DIR, 'curricula');
const SHARD_OUT = path.join(OUT_DIR, 'subjects');
const PROTECTED_CURRICULA = new Set(['ufrj-eel']);

if (!fs.existsSync(path.join(CACHE_DIR, 'manifest.json'))) {
  console.error('Cache nao encontrado. Rode antes: npm run sync:ufrj:fetch');
  process.exit(1);
}

fs.mkdirSync(CURR_OUT, { recursive: true });
fs.rmSync(SHARD_OUT, { recursive: true, force: true });
fs.mkdirSync(SHARD_OUT, { recursive: true });
// Remove curriculos gerados antes (exceto os protegidos/curados a mao)
for (const f of fs.readdirSync(CURR_OUT)) {
  if (!f.endsWith('.json')) continue;
  if (PROTECTED_CURRICULA.has(f.replace(/\.json$/, ''))) continue;
  fs.rmSync(path.join(CURR_OUT, f));
}

const manifest = JSON.parse(fs.readFileSync(path.join(CACHE_DIR, 'manifest.json'), 'utf8'));
const existingSubjects = JSON.parse(fs.readFileSync(path.join(OUT_DIR, 'subjects.json'), 'utf8'));
const existingUniversity = JSON.parse(fs.readFileSync(path.join(OUT_DIR, 'university.json'), 'utf8'));
const existingEel = JSON.parse(fs.readFileSync(path.join(CURR_OUT, 'ufrj-eel.json'), 'utf8'));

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
    .replace(/&agrave;/g, 'à').replace(/&Agrave;/g, 'À')
    .replace(/&uuml;/g, 'ü').replace(/&Uuml;/g, 'Ü')
    .replace(/&ccedil;/g, 'ç').replace(/&Ccedil;/g, 'Ç')
    .replace(/&ordm;/g, 'º').replace(/&ordf;/g, 'ª')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function slugify(str) {
  return str
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
}

function computeCreditsTuple(totalCrRaw, chTheoryRaw, chPracticeRaw) {
  const total = Math.max(0, Math.round(parseFloat(totalCrRaw) || 0));
  const chT = Math.max(0, parseFloat(chTheoryRaw) || 0);
  const chP = Math.max(0, parseFloat(chPracticeRaw) || 0);
  if (total === 0) return [0, 0, 0];
  // UFRJ rule: 15h theory = 1 cr, 30h practice = 1 cr
  let tCr = Math.round(chT / 15);
  let pCr = Math.round(chP / 30);
  if (tCr + pCr === total) return [total, tCr, pCr];
  if (chP === 0 && chT > 0) return [total, total, 0];
  if (chT === 0 && chP > 0) return [total, 0, total];
  if (tCr + pCr > 0) {
    // Scale proportionally to match total
    const scaledT = Math.min(total, Math.max(0, Math.round((tCr / (tCr + pCr)) * total)));
    return [total, scaledT, total - scaledT];
  }
  return [total, total, 0];
}

function parseSectionTables(html) {
  // Split by each cellspacingTable inside lineBorder
  const blocks = html.split(/<table\s+class="cellspacingTable"\s*>/i).slice(1);
  return blocks;
}

function parseDistributionHtml(entry, html) {
  const titleM = html.match(/<b\s+style="font-size:\s*15pt">([^<]+)/i);
  const headerTitle = titleM ? decodeHtml(titleM[1]) : entry.listName;

  const sitM = html.match(/Situa(?:ç|&ccedil;)(?:ã|&atilde;)o:\s*<\/strong><\/nobr><\/td><td[^>]*>(?:<nobr>)?([^<]+)/i);
  const status = sitM ? decodeHtml(sitM[1]) : 'Desconhecido';

  const modM = html.match(/Modalidade:<\/b><\/td><td[^>]*>([^<]+)/i);
  const modality = modM ? decodeHtml(modM[1]) : 'Presencial';

  const locM = html.match(/Localiza(?:ç|&ccedil;)(?:ã|&atilde;)o:<\/strong><\/td><td[^>]*>([^<]+)/i);
  const location = locM ? decodeHtml(locM[1]) : '';

  const denomM = html.match(/Denomina(?:ç|&ccedil;)(?:ã|&atilde;)o Oficial:<\/strong><\/td><td[^>]*>([^<]+)/i);
  const officialName = denomM ? decodeHtml(denomM[1]) : entry.listName;

  const recDurM = html.match(/Dura(?:ç|&ccedil;)(?:ã|&atilde;)o recomendada na UFRJ:<\/strong><\/td><td[^>]*>(\d+)/i);
  const recommendedDuration = recDurM ? parseInt(recDurM[1], 10) : 0;

  const maxDurM = html.match(/Prazo m(?:á|&aacute;)ximo de integraliza(?:ç|&ccedil;)(?:ã|&atilde;)o na UFRJ:<\/b><\/td><td[^>]*>(\d+)/i);
  const maxIntegralization = maxDurM ? parseInt(maxDurM[1], 10) : 0;

  // Total credits from summary table
  const totalCrM = html.match(/<b>Total<\/b><\/td>\s*<td[^>]*><b>([\d.]+)<\/b>/i);
  const officialTotalCredits = totalCrM ? Math.round(parseFloat(totalCrM[1])) : 0;

  // Header classification
  let headerType = 'Curso';
  if (/^Básico de Graduação/i.test(headerTitle)) headerType = 'Básico';
  else if (/^Núcleo Comum/i.test(headerTitle)) headerType = 'Núcleo Comum';
  else if (/^Ênfase de Graduação/i.test(headerTitle)) headerType = 'Ênfase';
  else if (/^Habilitação/i.test(headerTitle)) headerType = 'Habilitação';
  else if (/^Opção de Graduação/i.test(headerTitle)) headerType = 'Opção';

  const blocks = parseSectionTables(html);

  const mandatory = [];
  const electiveSlots = [];
  const optatives = [];
  const equivMap = new Map(); // code -> Array<string[]> (all equivalences for prereq resolution)
  const curriculumEquiv1to1 = new Map(); // code -> Set<string> (strict 1-to-1 course-level equivalences for OR class pool)

  function addCurriculumEquiv(target, replacementCode) {
    const t = target.trim().toUpperCase();
    const r = replacementCode.trim().toUpperCase();
    if (!t || !r || t === r) return;
    if (!curriculumEquiv1to1.has(t)) curriculumEquiv1to1.set(t, new Set());
    curriculumEquiv1to1.get(t).add(r);
  }

  function addEquiv(target, replacementCodes) {
    const t = target.trim().toUpperCase();
    const reps = replacementCodes.map((x) => x.trim().toUpperCase()).filter((x) => x && x !== t);
    if (!t || reps.length === 0) return;
    if (!equivMap.has(t)) equivMap.set(t, []);
    const key = reps.join('+');
    if (!equivMap.get(t).some((arr) => arr.join('+') === key)) {
      equivMap.get(t).push(reps);
    }
    if (reps.length === 1) {
      const r = reps[0];
      if (!equivMap.has(r)) equivMap.set(r, []);
      if (!equivMap.get(r).some((arr) => arr.length === 1 && arr[0] === t)) {
        equivMap.get(r).push([t]);
      }
    }
  }

  // Parse equivalence tables at bottom
  for (const blk of blocks) {
    if (/Equa(?:ç|&ccedil;)(?:õ|&otilde;)es de Equival|Equival(?:ê|&ecirc;)ncias por C(?:ó|&oacute;)digo Anterior/i.test(blk)) {
      const trRe = /<tr[^>]*>([\s\S]*?)<\/tr>/gi;
      let trM;
      let lastLeft = '';
      while ((trM = trRe.exec(blk)) !== null) {
        const tds = [...trM[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map((x) => decodeHtml(x[1]));
        if (tds.length === 4 && tds[2] === '=') {
          // Strip "( Discipline Name )" before matching codes so words like "Algebra" or "Linear" never match!
          const leftClean = tds[1].replace(/\([^)]*\)/g, ' ');
          const rightClean = tds[3].replace(/\([^)]*\)/g, ' ');
          const leftCodeM = leftClean.match(/\b([A-Z]{2,4}[A-Z0-9]*\d[A-Z0-9]*)\b/);
          const rightCodes = [...rightClean.matchAll(/\b([A-Z]{2,4}[A-Z0-9]*\d[A-Z0-9]*)\b/g)].map((x) => x[1]);
          if (leftCodeM) lastLeft = leftCodeM[1];
          if (lastLeft && rightCodes.length > 0) {
            addEquiv(lastLeft, rightCodes);
            if (rightCodes.length === 1) {
              addCurriculumEquiv(lastLeft, rightCodes[0]);
            }
          }
        }
      }
    }
  }

  let maxPeriodFound = 0;

  for (const blk of blocks) {
    const firstTrM = blk.match(/<tr\s+class="tableTitle"[^>]*>([\s\S]*?)<\/tr>/i);
    if (!firstTrM) continue;
    const sectionTitle = decodeHtml(firstTrM[1]);

    const periodM = sectionTitle.match(/^(\d+)º\s*Período$/i);
    const isRestrita = /Escolha Restrita/i.test(sectionTitle);
    const isCondicionada = /Escolha Condicionada/i.test(sectionTitle);

    if (!periodM && !isRestrita && !isCondicionada) continue;

    const periodNum = periodM ? parseInt(periodM[1], 10) : 0;
    if (periodNum > maxPeriodFound) maxPeriodFound = periodNum;

    // Extract rows
    const trRe = /<tr\s+class="tableBodyBlue[12]"[^>]*>([\s\S]*?)<\/tr>/gi;
    let trM;
    let slotCounterInPeriod = 0;
    while ((trM = trRe.exec(blk)) !== null) {
      const rowHtml = trM[1];
      const tds = [...rowHtml.matchAll(/<td([^>]*)>([\s\S]*?)<\/td>/gi)];
      if (tds.length < 5) continue;

      // Case A: Elective slot row inside a period (<td colspan="2">)
      if (periodNum > 0 && /colspan="2"/i.test(tds[0][1])) {
        const label = decodeHtml(tds[0][2]);
        const crVal = parseFloat(decodeHtml(tds[1][2])) || 0;
        const chT = parseFloat(decodeHtml(tds[2][2])) || 0;
        const chP = parseFloat(decodeHtml(tds[3][2])) || 0;
        if (crVal <= 0) continue; // Ignore 0-credit ACE/extension placeholders in flowchart

        slotCounterInPeriod++;
        let cat = 'condicionada';
        let prefix = 'OPT-COND';
        let prettyName = `Optativa Condicionada (${periodNum}º Per.)`;
        if (/Livre Escolha/i.test(label)) {
          cat = 'livre';
          prefix = 'OPT-LIV';
          prettyName = `Optativa Livre Escolha (${periodNum}º Per.)`;
        } else if (/\(Grupo/i.test(label)) {
          cat = 'restrita';
          prefix = 'OPT-REST';
          const grpM = label.match(/\((Grupo[^)]+)\)/i);
          const grpLabel = grpM ? grpM[1].replace(/^Grupo\s*:?\s*/i, 'Grupo ').trim() : 'Restrita';
          prettyName = `Optativa ${grpLabel} (${periodNum}º Per.)`;
        }

        const slotCode = slotCounterInPeriod === 1
          ? `${prefix}-P${periodNum}`
          : `${prefix}-P${periodNum}-${slotCounterInPeriod}`;

        electiveSlots.push({
          code: slotCode,
          name: prettyName,
          credits: computeCreditsTuple(crVal, chT, chP),
          recommendedPeriod: periodNum,
          category: cat,
          isElectiveSlot: true,
        });
        continue;
      }

      // Case B: Regular subject row (7 tds: code, name, cr, chT, chP, chE, reqs)
      if (tds.length < 7) continue;
      const codeRaw = decodeHtml(tds[0][2]).toUpperCase();
      if (!/^[A-Z0-9]{4,10}$/.test(codeRaw)) continue;

      const name = decodeHtml(tds[1][2]);
      const crRaw = decodeHtml(tds[2][2]);
      const chTRaw = decodeHtml(tds[3][2]);
      const chPRaw = decodeHtml(tds[4][2]);
      const reqCellHtml = tds[6][2];

      // Parse reqs + inline equivalences
      const reqParts = reqCellHtml.split(/<br\s*\/?>/i);
      const mainReqText = decodeHtml(reqParts[0] || '');
      const rawPrereqs = [];
      const rawCoreqs = [];

      const reqTokenRe = /([A-Z]{2,4}[A-Z0-9]{2,4})\s*\(([PC])\)/gi;
      let rtm;
      while ((rtm = reqTokenRe.exec(mainReqText)) !== null) {
        const rCode = rtm[1].toUpperCase();
        const rType = rtm[2].toUpperCase();
        if (rCode === codeRaw) continue;
        if (rType === 'P') rawPrereqs.push(rCode);
        else rawCoreqs.push(rCode);
      }

      // Inline equivalences like "MAC118 = MAE111", "EEL356 = MAC248", or "EEL330 = FIM230 + FIN231"
      for (let i = 1; i < reqParts.length; i++) {
        const eqLine = decodeHtml(reqParts[i]);
        const eqM = eqLine.match(/^([A-Z]{2,4}[A-Z0-9]*\d[A-Z0-9]*)\s*=\s*(.+)$/);
        if (eqM) {
          const rhsCodes = [...eqM[2].matchAll(/\b([A-Z]{2,4}[A-Z0-9]*\d[A-Z0-9]*)\b/g)].map((x) => x[1]);
          if (rhsCodes.length > 0) {
            addEquiv(eqM[1], rhsCodes);
            if (rhsCodes.length === 1) {
              addCurriculumEquiv(eqM[1], rhsCodes[0]);
            }
          }
        }
      }

      const item = {
        code: codeRaw,
        name,
        credits: computeCreditsTuple(crRaw, chTRaw, chPRaw),
        recommendedPeriod: periodNum,
        category: periodNum > 0 ? 'obrigatoria' : (isRestrita ? 'restrita' : 'condicionada'),
        rawPrereqs: [...new Set(rawPrereqs)],
        rawCoreqs: [...new Set(rawCoreqs)],
      };

      if (periodNum > 0) mandatory.push(item);
      else optatives.push(item);
    }
  }

  // Deduplicate mandatory by code (keep earliest period)
  const mandatoryByCode = new Map();
  for (const item of mandatory) {
    if (!mandatoryByCode.has(item.code)) {
      mandatoryByCode.set(item.code, item);
    }
  }
  const uniqueMandatory = [...mandatoryByCode.values()];

  // Deduplicate optatives (exclude codes already mandatory)
  const optativeByCode = new Map();
  const totalPeriods = Math.max(recommendedDuration || 0, maxPeriodFound || 0, 1);
  const optPeriod = Math.min(Math.max(1, totalPeriods - 2), 6);
  for (const item of optatives) {
    if (mandatoryByCode.has(item.code)) continue;
    if (!optativeByCode.has(item.code)) {
      optativeByCode.set(item.code, { ...item, recommendedPeriod: optPeriod });
    }
  }
  const uniqueOptatives = [...optativeByCode.values()];

  const allCourseCodes = new Set([
    ...mandatoryByCode.keys(),
    ...optativeByCode.keys(),
  ]);

  let resolvedViaEquivCount = 0;
  let droppedExternalReqCount = 0;

  function resolveReqList(list, selfCode) {
    const out = [];
    const seen = new Set();
    for (const r of list) {
      if (r === selfCode) continue;
      let targets = null;
      if (allCourseCodes.has(r)) {
        targets = [r];
      } else {
        const eqGroups = equivMap.get(r);
        if (eqGroups) {
          // Prefer a group where ALL codes are mandatory (and none is selfCode)
          for (const grp of eqGroups) {
            if (grp.every((cand) => mandatoryByCode.has(cand) && cand !== selfCode)) {
              targets = grp;
              break;
            }
          }
          // Fallback: all codes exist in curriculum (mandatory or optative)
          if (!targets) {
            for (const grp of eqGroups) {
              if (grp.every((cand) => allCourseCodes.has(cand) && cand !== selfCode)) {
                targets = grp;
                break;
              }
            }
          }
        }
        if (targets) resolvedViaEquivCount++;
        else droppedExternalReqCount++;
      }
      if (targets) {
        for (const t of targets) {
          if (!seen.has(t)) {
            seen.add(t);
            out.push(t);
          }
        }
      }
    }
    return out;
  }

  const resolvedMandatory = uniqueMandatory.map((c) => ({
    ...c,
    prerequisites: resolveReqList(c.rawPrereqs, c.code),
    corequisites: resolveReqList(c.rawCoreqs, c.code),
  }));

  const resolvedOptatives = uniqueOptatives.map((c) => ({
    ...c,
    prerequisites: resolveReqList(c.rawPrereqs, c.code),
    corequisites: resolveReqList(c.rawCoreqs, c.code),
  }));

  // Cycle detection on prerequisites graph
  const adj = new Map();
  for (const c of [...resolvedMandatory, ...resolvedOptatives]) {
    adj.set(c.code, c.prerequisites);
  }
  const color = new Map(); // 0=unvisited, 1=visiting, 2=done
  const cycles = [];
  function dfs(node, trail) {
    color.set(node, 1);
    for (const dep of adj.get(node) || []) {
      if (color.get(dep) === 1) {
        cycles.push([...trail, node, dep]);
      } else if (!color.get(dep)) {
        dfs(dep, [...trail, node]);
      }
    }
    color.set(node, 2);
  }
  for (const code of adj.keys()) {
    if (!color.get(code)) dfs(code, []);
  }

  // If any cycle exists, break back-edge cleanly (rare SIGA legacy quirk)
  const brokenCycleEdges = [];
  if (cycles.length > 0) {
    const periodMap = new Map(resolvedMandatory.map((c) => [c.code, c.recommendedPeriod]));
    for (const cyc of cycles) {
      const a = cyc[cyc.length - 2];
      const b = cyc[cyc.length - 1];
      const itemA = resolvedMandatory.find((c) => c.code === a) || resolvedOptatives.find((c) => c.code === a);
      if (itemA) {
        itemA.prerequisites = itemA.prerequisites.filter((x) => x !== b);
        brokenCycleEdges.push(`${a} -/-> ${b} (periods ${periodMap.get(a)}/${periodMap.get(b)})`);
      }
    }
  }

  const computedCredits =
    resolvedMandatory.reduce((s, c) => s + c.credits[0], 0) +
    electiveSlots.reduce((s, c) => s + c.credits[0], 0);

  return {
    sigaOid: entry.sigaOid,
    sigaCode: entry.sigaCode,
    listName: entry.listName,
    officialName,
    headerTitle,
    headerType,
    location,
    modality,
    status,
    vigency: entry.vigency,
    totalPeriods,
    maxIntegralization,
    officialTotalCredits: officialTotalCredits || computedCredits,
    computedCredits,
    mandatory: resolvedMandatory,
    electiveSlots,
    optatives: resolvedOptatives,
    curriculumEquiv1to1,
    stats: {
      mandatoryCount: resolvedMandatory.length,
      electiveSlotCount: electiveSlots.length,
      optativeCount: resolvedOptatives.length,
      resolvedViaEquivCount,
      droppedExternalReqCount,
      cyclesFound: cycles.length,
      brokenCycleEdges,
    },
  };
}


// ───────────────────────────── Execucao ─────────────────────────────

const parsedAll = manifest.map((entry) => {
  const html = fs.readFileSync(path.join(DIST_DIR, entry.distFile), 'utf8');
  return parseDistributionHtml(entry, html);
});

const excluded = { deactivating: [], zeroMandatory: [], basicOrCommon: [], duplicates: [] };
let candidates = [];

for (const c of parsedAll) {
  if (c.status !== 'Ativo') {
    excluded.deactivating.push(c);
    continue;
  }
  if (c.stats.mandatoryCount === 0) {
    excluded.zeroMandatory.push(c);
    continue;
  }
  // Ciclos basicos / nucleos comuns (< 6 periodos ou marcados explicitamente)
  if (c.totalPeriods < 6 || /\(Básico\)|\(Núcleo Comum\)/i.test(c.listName)) {
    excluded.basicOrCommon.push(c);
    continue;
  }
  candidates.push(c);
}

function prettifyCourseName(rawName) {
  return rawName
    .replace(/\s*-\s*M$/i, ' (Macaé)')
    .replace(/\s*-\s*X$/i, ' (Duque de Caxias)')
    .replace(/\s*-\s*Cid Univ$/i, ' (Cidade Universitária)')
    .replace(/\s*\(NC\)$/i, '')
    .trim();
}

function locationLabel(location) {
  if (!location) return '';
  if (/^if\s*\/\s*poli/i.test(location)) return 'Cidade Universitária';
  return location.split('/')[0].trim().slice(0, 28);
}

const pretty = candidates.map((c) => prettifyCourseName(c.listName));
const freq = new Map();
for (const n of pretty) freq.set(n, (freq.get(n) || 0) + 1);
candidates.forEach((c, idx) => {
  let name = pretty[idx];
  c.baseName = name;
  if (freq.get(name) > 1) {
    if (/Xerém|Duque de Caxias/i.test(c.location)) name = `${name} (Duque de Caxias)`;
    else if (/Macaé/i.test(c.location)) name = `${name} (Macaé)`;
    else if (/Praia Vermelha/i.test(c.location)) name = `${name} (Praia Vermelha)`;
    else if (c.location) name = `${name} (${locationLabel(c.location)})`;
  }
  c.displayName = name;
});

// Dedup: mesmo nome final => mantem a vigencia mais recente (empate: mais obrigatorias)
function vigencyStart(v) {
  const m = String(v).match(/(\d{4})\/(\d)/);
  return m ? Number(m[1]) * 10 + Number(m[2]) : 0;
}
const byName = new Map();
for (const c of candidates) {
  const prev = byName.get(c.displayName);
  if (!prev) {
    byName.set(c.displayName, c);
    continue;
  }
  const better =
    vigencyStart(c.vigency) > vigencyStart(prev.vigency) ||
    (vigencyStart(c.vigency) === vigencyStart(prev.vigency) &&
      c.stats.mandatoryCount > prev.stats.mandatoryCount);
  if (better) {
    excluded.duplicates.push(prev);
    byName.set(c.displayName, c);
  } else {
    excluded.duplicates.push(c);
  }
}
const validCourses = [...byName.values()];

// Se apos o dedup o nome base ficou unico, remove o sufixo de desambiguacao
const baseFreq = new Map();
for (const c of validCourses) baseFreq.set(c.baseName, (baseFreq.get(c.baseName) || 0) + 1);
for (const c of validCourses) {
  if (baseFreq.get(c.baseName) === 1) c.displayName = c.baseName;
}

// IDs estaveis
const EEL_OID = 'AD403453-92A4-F799-108D-AD9C754FD6A7';
const usedIds = new Set(['ufrj-eel']);
const subjectsToShard = {};
const universityCourses = [];
let curriculaBytes = 0;

validCourses.sort((a, b) => a.displayName.localeCompare(b.displayName, 'pt-BR'));

for (const c of validCourses) {
  let id;
  if (c.sigaOid === EEL_OID) {
    id = 'ufrj-eel';
  } else {
    const base = `ufrj-${slugify(c.displayName)}`;
    id = base;
    let n = 2;
    while (usedIds.has(id)) id = `${base}-${n++}`;
    usedIds.add(id);
  }

  for (const s of [...c.mandatory, ...c.optatives]) {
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
    const eqFor = (code) => {
      const set = c.curriculumEquiv1to1.get(code);
      return set && set.size > 0 ? { equivalentCodes: [...set].sort() } : {};
    };
    const curriculum = [
      ...c.mandatory.map((m) => ({
        courseCode: m.code,
        recommendedPeriod: m.recommendedPeriod,
        category: 'obrigatoria',
        prerequisites: m.prerequisites,
        corequisites: m.corequisites,
        ...eqFor(m.code),
      })),
      ...c.electiveSlots.map((slot) => ({
        courseCode: slot.code,
        recommendedPeriod: slot.recommendedPeriod,
        category: slot.category,
        prerequisites: [],
        corequisites: [],
        isElectiveSlot: true,
        creditsOverride: slot.credits,
        nameOverride: slot.name,
      })),
      ...c.optatives.map((o) => ({
        courseCode: o.code,
        recommendedPeriod: o.recommendedPeriod,
        category: o.category,
        prerequisites: o.prerequisites,
        corequisites: o.corequisites,
        ...eqFor(o.code),
      })),
    ];
    const def = {
      id,
      sigaOid: c.sigaOid,
      name: c.displayName,
      shortName: `${c.displayName} (UFRJ)`,
      totalPeriods: c.totalPeriods,
      totalCredits: c.officialTotalCredits,
      maxCreditsPerTerm: 32,
      description: `${c.location ? `${c.location} · ` : ''}${c.modality} · Currículo ${c.vigency.replace(' a 9999/9', '+')}.`,
      curriculum,
    };
    const text = JSON.stringify(def);
    curriculaBytes += Buffer.byteLength(text);
    fs.writeFileSync(path.join(CURR_OUT, `${id}.json`), text + '\n', 'utf8');
  } else if (id === 'ufrj-eel') {
    // Enrich curated ufrj-eel.json ONLY with official 1-to-1 equivalentCodes from SIGA (preserving all manual prereqs/slots)
    const updatedEel = {
      ...existingEel,
      curriculum: existingEel.curriculum.map((ref) => {
        const set = c.curriculumEquiv1to1.get(ref.courseCode);
        if (!set || set.size === 0) return ref;
        return { ...ref, equivalentCodes: [...set].sort() };
      }),
    };
    fs.writeFileSync(path.join(CURR_OUT, 'ufrj-eel.json'), JSON.stringify(updatedEel, null, 2) + '\n', 'utf8');
  }

  const eelEntry = existingUniversity.courses.find((x) => x.id === 'ufrj-eel');
  universityCourses.push(
    id === 'ufrj-eel' && eelEntry
      ? eelEntry
      : {
          id,
          name: c.displayName,
          shortName: `${c.displayName} (UFRJ)`,
          sigaOid: c.sigaOid,
          totalPeriods: c.totalPeriods,
          totalCredits: c.officialTotalCredits,
          curriculumFile: `curricula/${id}.json`,
        }
  );
}

// Garante que o curso curado a mao esteja sempre presente
if (!universityCourses.some((x) => x.id === 'ufrj-eel')) {
  const eelEntry = existingUniversity.courses.find((x) => x.id === 'ufrj-eel');
  if (eelEntry) universityCourses.unshift(eelEntry);
}

// Shards de disciplinas por prefixo de 3 letras (carregados sob demanda)
const shards = {};
for (const code of Object.keys(subjectsToShard).sort()) {
  const prefix = code.slice(0, 3).replace(/[^A-Z0-9]/g, '_');
  (shards[prefix] ||= {})[code] = subjectsToShard[code];
}
let shardBytes = 0;
for (const [prefix, map] of Object.entries(shards)) {
  const text = JSON.stringify(map);
  shardBytes += Buffer.byteLength(text);
  fs.writeFileSync(path.join(SHARD_OUT, `${prefix}.json`), text + '\n', 'utf8');
}

const universityJson = {
  ...existingUniversity,
  courses: universityCourses,
};
fs.writeFileSync(path.join(OUT_DIR, 'university.json'), JSON.stringify(universityJson, null, 2) + '\n', 'utf8');

// Benchmark contra o curso curado a mao
const autoEel = parsedAll.find((c) => c.sigaOid === EEL_OID);
const manualMand = new Set(existingEel.curriculum.filter((x) => x.category === 'obrigatoria').map((x) => x.courseCode));
const autoMand = new Set(autoEel.mandatory.map((x) => x.code));

console.log(
  JSON.stringify(
    {
      siga: parsedAll.length,
      publicados: universityCourses.length,
      excluidos: {
        emDesativacao: excluded.deactivating.length,
        ciclosBasicos: excluded.basicOrCommon.map((c) => c.listName),
        semObrigatorias: excluded.zeroMandatory.map((c) => c.listName),
        duplicados: excluded.duplicates.map((c) => `${c.displayName} (${c.vigency})`),
      },
      disciplinasNovasEmShards: Object.keys(subjectsToShard).length,
      shards: Object.keys(shards).length,
      curriculosKB: +(curriculaBytes / 1024).toFixed(0),
      shardsKB: +(shardBytes / 1024).toFixed(0),
      benchmarkEel: {
        obrigatoriasCurado: manualMand.size,
        obrigatoriasAuto: autoMand.size,
        faltandoNoAuto: [...manualMand].filter((x) => !autoMand.has(x)),
        sobrandoNoAuto: [...autoMand].filter((x) => !manualMand.has(x)),
      },
    },
    null,
    2
  )
);
