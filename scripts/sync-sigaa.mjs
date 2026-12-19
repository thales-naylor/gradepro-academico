import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Baixa (com cache em .cache/sigaa/<id>) e gera dados normalizados de universidades que usam o SIGAA,
 * só por páginas públicas (sem login):
 *   /sigaa/public/curso/lista.jsf?nivel=G      -> cursos de graduação (id do portal do curso)
 *   /sigaa/public/curso/curriculo.jsf?id=<id>  -> estruturas curriculares; POST "Relatório" da mais recente
 *                                                 (componentes por nível, obrigatória/optativa, carga horária)
 *   /sigaa/public/turmas/listar.jsf            -> POST por departamento + ano/período: turmas e horários
 *
 * Uso: npm run sync:sigaa -- unb ufba
 * Pré-requisitos: só no detalhe de cada componente (busca_componentes.jsf), baixado para as obrigatórias.
 * Limites conhecidos: créditos = carga horária / 15; optativas ficam sem pré-requisito.
 * Cada instalação do SIGAA muda um pouco (UFRN não mostra horário na lista pública; UFPE devolve vazio;
 * UFC tem formulário diferente): só entram aqui as instalações testadas.
 */
const INSTANCES = {
  unb: { id: 'unb', name: 'Universidade de Brasília', shortName: 'UnB', base: 'https://sigaa.unb.br', year: '2027', period: '1' },
  // 2027.1 ainda não publicado em 18/12/2026: usa 2026.2 como base até sair
  ufba: { id: 'ufba', name: 'Universidade Federal da Bahia', shortName: 'UFBA', base: 'https://sigaa.ufba.br', year: '2026', period: '2' },
};

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const UA = 'GradePro-Academico-Sync/1.0 (student academic planner)';
const DAY_MAP = { segunda: 'SEG', 'terça': 'TER', quarta: 'QUA', quinta: 'QUI', sexta: 'SEX', 'sábado': 'SAB' };
const ENTITIES = {
  aacute: 'á', eacute: 'é', iacute: 'í', oacute: 'ó', uacute: 'ú', Aacute: 'Á', Eacute: 'É', Iacute: 'Í',
  Oacute: 'Ó', Uacute: 'Ú', ccedil: 'ç', Ccedil: 'Ç', atilde: 'ã', Atilde: 'Ã', otilde: 'õ', Otilde: 'Õ',
  acirc: 'â', Acirc: 'Â', ecirc: 'ê', Ecirc: 'Ê', ocirc: 'ô', Ocirc: 'Ô', agrave: 'à', nbsp: ' ', ordm: 'º',
  ordf: 'ª', amp: '&', quot: '"', middot: '·', copy: '©',
};
const decode = (s) =>
  String(s || '')
    .replace(/&([a-zA-Z]+);/g, (m, e) => ENTITIES[e] ?? m)
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)));
const stripTags = (s) => decode(String(s || '').replace(/<script[\s\S]*?<\/script>/gi, '').replace(/<[^>]+>/g, ' | '));
const tokens = (html) => stripTags(html).split('|').map((t) => t.replace(/\s+/g, ' ').trim()).filter(Boolean);
const clean = (s) => stripTags(s).replace(/\|/g, ' ').replace(/\s+/g, ' ').trim();

const SMALL = new Set(['a', 'o', 'e', 'de', 'da', 'do', 'das', 'dos', 'em', 'na', 'no', 'nas', 'nos', 'para', 'com', 'por', 'ao', 'aos', 'à', 'às']);
const ROMAN = /^(i|ii|iii|iv|v|vi|vii|viii|ix|x|xi|xii)$/i;
function titleCase(str) {
  const s = String(str || '').trim();
  if (s !== s.toUpperCase()) return s;
  return s
    .toLowerCase()
    .split(/\s+/)
    .map((w, i) => (ROMAN.test(w) ? w.toUpperCase() : i > 0 && SMALL.has(w) ? w : w.charAt(0).toUpperCase() + w.slice(1)))
    .join(' ');
}
function slugify(str) {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const CODE = '[A-Z]{2,5}[A-Z0-9]{2,5}'; // UnB ADM0002, UFBA MATA01 / MAT013 / GMAT0036

class SigaaClient {
  constructor(base) {
    this.base = base;
    this.cookie = '';
  }
  async req(pathname, body) {
    for (let attempt = 1; ; attempt++) {
      try {
        const res = await fetch(this.base + pathname, {
          method: body ? 'POST' : 'GET',
          redirect: 'manual',
          headers: {
            'User-Agent': UA,
            Cookie: this.cookie,
            ...(body ? { 'Content-Type': 'application/x-www-form-urlencoded', Referer: this.base + pathname } : {}),
          },
          body,
        });
        for (const c of res.headers.getSetCookie()) {
          const [k] = c.split('=');
          this.cookie = [...this.cookie.split('; ').filter((x) => x && !x.startsWith(k + '=')), c.split(';')[0]].join('; ');
        }
        const html = Buffer.from(await res.arrayBuffer()).toString('latin1');
        await sleep(400);
        if (res.status === 302 && attempt < 3) {
          await this.req('/sigaa/public/home.jsf'); // sessão expirou: renova e tenta de novo
          continue;
        }
        if (res.status >= 400) throw new Error(`HTTP ${res.status}`);
        return html;
      } catch (err) {
        if (attempt >= 4) throw new Error(`${pathname}: ${err.message}`);
        await sleep(3000 * attempt);
      }
    }
  }
}

function cached(cacheDir, name, producer) {
  const file = path.join(cacheDir, name);
  if (fs.existsSync(file)) return Promise.resolve(fs.readFileSync(file, 'latin1'));
  return producer().then((html) => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, html, 'latin1');
    return html;
  });
}

/** Relatório da estrutura curricular: "1º Nível" ... + seção "Optativas". */
function parseCurriculumReport(html) {
  const t = tokens(html);
  const matriz = t[t.indexOf('Matriz Curricular:') + 1] || '';
  const optHours = Number((t[t.indexOf('Carga Horária Optativa Mínima:') + 1] || '').replace(/\D/g, '')) || 0;
  const entries = new Map();
  let level = 0;
  let inOptSection = false;
  let maxLevel = 0;
  const re = new RegExp(`^(${CODE}) - (.+) - (\\d+)h$`);
  for (let i = 0; i < t.length; i++) {
    const lm = t[i].match(/^(\d+)º Nível$/);
    if (lm) {
      level = Number(lm[1]);
      maxLevel = Math.max(maxLevel, level);
      inOptSection = false;
      continue;
    }
    if (t[i] === 'Optativas' && t[i + 1] === 'Estrutura Curricular') inOptSection = true;
    if (t[i] === 'Complementares') inOptSection = false;
    const m = t[i].match(re);
    if (!m) continue;
    const natureza = t[i + 1] || '';
    const obrig = /^Obrigat/i.test(natureza);
    const prev = entries.get(m[1]);
    const entry = {
      code: m[1],
      name: titleCase(m[2]),
      credits: Math.max(1, Math.round(Number(m[3]) / 15)),
      level: level && !inOptSection ? level : prev?.level ?? 0,
      obrig: obrig || prev?.obrig || false,
    };
    entries.set(m[1], entry);
  }
  return { matriz, optCredits: Math.round(optHours / 15), maxLevel, entries: [...entries.values()] };
}

/** Lista de turmas de um departamento: agrupador (disciplina) seguido das linhas de turma. */
function parseTurmas(html, termLabel) {
  const out = [];
  for (const chunk of html.split(/<tr\s+class="agrupador"/).slice(1)) {
    const title = clean((chunk.match(/<span class="tituloDisciplina">([\s\S]*?)<\/span>/) || [])[1] || '');
    const tm = title.match(new RegExp(`^(${CODE}) - (.+)$`));
    if (!tm) continue;
    for (const row of chunk.matchAll(/<tr class="linha(?:Par|Impar)[^"]*"[^>]*>([\s\S]*?)<\/tr>/g)) {
      const cells = [...row[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((c) => c[1]);
      const turma = clean(cells[0]);
      if (clean(cells[1]) !== termLabel) continue;
      const profs = clean(String(cells[2] || '').replace(/<br\s*\/?>/gi, ' ; '))
        .split(';')
        .map((p) => p.replace(/\(\d+h\)/g, '').trim())
        .filter(Boolean)
        .map(titleCase);
      const text = clean(row[1]);
      const byDay = {};
      for (const s of text.matchAll(/(Segunda|Terça|Quarta|Quinta|Sexta|Sábado)(?:-feira)?\s+(?:Horários\s+)?(\d{2}:\d{2})\s+às\s+(\d{2}:\d{2})/g)) {
        (byDay[DAY_MAP[s[1].toLowerCase()]] ||= []).push([s[2], s[3]]);
      }
      // UFBA lista hora a hora (14:50-15:45, 15:45-16:40): junta faixas contíguas do mesmo dia
      const slots = [];
      for (const [day, ranges] of Object.entries(byDay)) {
        const sorted = [...new Set(ranges.map((r) => r.join('-')))].map((r) => r.split('-')).sort((a, b) => a[0].localeCompare(b[0]));
        let cur = null;
        for (const [a, b] of sorted) {
          if (cur && a <= cur[1]) cur[1] = b > cur[1] ? b : cur[1];
          else {
            if (cur) slots.push(`${day} ${cur[0]}-${cur[1]}`);
            cur = [a, b];
          }
        }
        if (cur) slots.push(`${day} ${cur[0]}-${cur[1]}`);
      }
      out.push({ code: tm[1], name: titleCase(tm[2]), turma, profs: [...new Set(profs)], slots });
    }
  }
  return out;
}

/**
 * Expressão do SIGAA, ex. "( ( MAT0025 ) OU ( MAT0024 E MAT0031 ) )", em forma normal disjuntiva:
 * lista de alternativas, cada uma lista de códigos que precisam ser cursados juntos.
 */
function parseRequisiteExpression(expr) {
  const toks = String(expr || '').match(new RegExp(`\\(|\\)|\\bE\\b|\\bOU\\b|${CODE}`, 'g')) || [];
  let i = 0;
  const cross = (a, b) => a.flatMap((x) => b.map((y) => [...new Set([...x, ...y])])).slice(0, 64);
  function factor() {
    const t = toks[i++];
    if (t === '(') {
      const v = orExpr();
      if (toks[i] === ')') i++;
      return v;
    }
    return t && t !== ')' && t !== 'E' && t !== 'OU' ? [[t]] : [[]];
  }
  function andExpr() {
    let v = factor();
    while (toks[i] === 'E') {
      i++;
      v = cross(v, factor());
    }
    return v;
  }
  function orExpr() {
    let v = andExpr();
    while (toks[i] === 'OU') {
      i++;
      v = [...v, ...andExpr()];
    }
    return v;
  }
  if (!toks.length) return [];
  return orExpr().filter((alt) => alt.length);
}

/** Maior alternativa toda dentro da grade; senão, o que é comum a todas (dentro da grade). */
function pickAlternative(alts, inCurriculum) {
  if (!alts?.length) return [];
  const inside = alts.filter((a) => a.every((c) => inCurriculum.has(c))).sort((a, b) => b.length - a.length);
  if (inside.length) return inside[0];
  return alts[0].filter((c) => inCurriculum.has(c) && alts.every((a) => a.includes(c)));
}

async function fetchRequisites(client, cacheDir, needed, label) {
  const cacheFile = path.join(cacheDir, 'requisitos.json');
  const reqs = fs.existsSync(cacheFile) ? JSON.parse(fs.readFileSync(cacheFile, 'utf8')) : {};
  const missing = () => [...needed].filter((c) => !reqs[c]);
  if (!missing().length) return reqs;
  const page = '/sigaa/public/componentes/busca_componentes.jsf';
  const form = await client.req(page);
  const unitSel = form.slice(form.indexOf('form:unidades'), form.indexOf('</select>', form.indexOf('form:unidades')));
  const units = [...unitSel.matchAll(/<option value="(\d+)"/g)].map((m) => m[1]).filter((u) => u !== '0');
  console.log(`[${label}] pré-requisitos: ${missing().length} obrigatórias em ${units.length} unidades`);
  let done = 0;
  for (const unit of units) {
    if (!missing().length) break;
    const f = await client.req(page);
    const vs = f.match(/ViewState" value="([^"]*)"/)?.[1];
    if (!vs) continue;
    const list = await client.req(
      page,
      new URLSearchParams({ form: 'form', 'form:nivel': 'G', 'form:checkUnidade': 'on', 'form:unidades': unit, 'form:tipo': '0', 'form:btnBuscarComponentes': 'Buscar Componentes', 'javax.faces.ViewState': vs }).toString()
    );
    const listVs = list.match(/ViewState" value="([^"]*)"/)?.[1];
    // cada linha: código na 1a célula + link de detalhe (id do componente)
    const rows = [...list.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)]
      .map((m) => ({
        code: clean((m[1].match(/<td[^>]*>([\s\S]*?)<\/td>/) || [])[1] || ''),
        link: m[1].match(/'(formListagemComponentes:[^']+)':'formListagemComponentes:[^']+','id':'(\d+)','publico'/),
      }))
      .filter((r) => r.link && needed.has(r.code) && !reqs[r.code]);
    for (const r of rows) {
      const html = await client.req(
        page,
        new URLSearchParams({ formListagemComponentes: 'formListagemComponentes', [r.link[1]]: r.link[1], id: r.link[2], publico: 'public', 'javax.faces.ViewState': listVs }).toString()
      );
      const t = clean(html);
      const code = t.match(/Código: (\S+)/)?.[1];
      if (code !== r.code) break; // sessão/visão expirou: segue para a próxima unidade, o resto fica para outra execução
      reqs[code] = {
        pre: parseRequisiteExpression(t.match(/Pré-Requisitos: (.*?) Co-Requisitos/)?.[1]),
        co: parseRequisiteExpression(t.match(/Co-Requisitos: (.*?) Equivalências/)?.[1]),
      };
      if (++done % 200 === 0) {
        fs.writeFileSync(cacheFile, JSON.stringify(reqs), 'utf8');
        console.log(`  [${label}] requisitos ${done} (faltam ${missing().length})`);
      }
    }
  }
  const notFound = missing();
  // não aparecem na busca pública (componente inativo/renomeado): grava vazio para não varrer tudo de novo
  for (const c of notFound) reqs[c] = { pre: [], co: [], notFound: true };
  fs.mkdirSync(cacheDir, { recursive: true });
  fs.writeFileSync(cacheFile, JSON.stringify(reqs), 'utf8');
  console.log(`[${label}] requisitos: ${Object.keys(reqs).length - notFound.length} obtidos, ${notFound.length} não encontrados`);
  return reqs;
}

async function syncInstance(cfg) {
  const term = `${cfg.year}-${cfg.period}`;
  const termLabel = `${cfg.year}.${cfg.period}`;
  const cacheDir = path.join(ROOT_DIR, '.cache', 'sigaa', cfg.id);
  const outDir = path.join(ROOT_DIR, 'src', 'data', 'universities', cfg.id);
  const client = new SigaaClient(cfg.base);
  await client.req('/sigaa/public/home.jsf');

  // 1. Cursos
  const listHtml = await cached(cacheDir, 'cursos.html', () => client.req('/sigaa/public/curso/lista.jsf?nivel=G&aba=p-ensino'));
  const cursoIds = [...new Set([...listHtml.matchAll(/portal\.jsf\?id=(\d+)&(?:amp;)?lc=pt_BR&(?:amp;)?nivel=G/g)].map((m) => m[1]))];
  console.log(`[${cfg.shortName}] ${cursoIds.length} cursos`);

  // 2. Relatório da estrutura curricular mais recente (primeira da lista) de cada curso
  const reports = [];
  let n = 0;
  for (const cursoId of cursoIds) {
    const html = await cached(cacheDir, `curriculos/${cursoId}.html`, async () => {
      const page = await client.req(`/sigaa/public/curso/curriculo.jsf?lc=pt_BR&id=${cursoId}`);
      const vs = page.match(/ViewState" value="([^"]*)"/)?.[1];
      // a 1a estrutura da lista é a mais recente; dos 2 botões dela, o de número maior é o "Relatório"
      const btn = [...page.matchAll(/'(formCurriculosCurso:j_id_jsp_\d+_(\d+)[^']*)':'[^']*','id':'(\d+)'/g)];
      const reportBtn = btn.filter((b) => b[3] === btn[0]?.[3]).sort((a, b) => Number(b[2]) - Number(a[2]))[0];
      if (!vs || !reportBtn) return '';
      return client.req(
        '/sigaa/public/curso/curriculo.jsf',
        new URLSearchParams({ formCurriculosCurso: 'formCurriculosCurso', [reportBtn[1]]: reportBtn[1], id: reportBtn[3], 'javax.faces.ViewState': vs }).toString()
      );
    });
    if (html) reports.push({ cursoId, ...parseCurriculumReport(html) });
    if (++n % 25 === 0) console.log(`  [${cfg.shortName}] currículos ${n}/${cursoIds.length}`);
  }

  // 3. Turmas por departamento
  const formHtml = await client.req('/sigaa/public/turmas/listar.jsf');
  const deptSelect = formHtml.slice(formHtml.indexOf('formTurma:inputDepto'), formHtml.indexOf('</select>', formHtml.indexOf('formTurma:inputDepto')));
  const depts = [...deptSelect.matchAll(/<option value="(\d+)"[^>]*>([^<]*)/g)].filter((m) => m[1] !== '0').map((m) => ({ id: m[1], name: decode(m[2]).trim() }));
  console.log(`[${cfg.shortName}] ${depts.length} unidades/departamentos; turmas ${termLabel}`);
  const turmas = [];
  n = 0;
  for (const d of depts) {
    const html = await cached(cacheDir, `turmas-${term}/${d.id}.html`, async () => {
      const form = await client.req('/sigaa/public/turmas/listar.jsf');
      const vs = form.match(/ViewState" value="([^"]*)"/)?.[1];
      const btn = form.match(/name="(formTurma:[^"]+)" value="Buscar"/)?.[1];
      if (!vs || !btn) throw new Error('formulário de turmas mudou');
      return client.req(
        '/sigaa/public/turmas/listar.jsf',
        new URLSearchParams({
          formTurma: 'formTurma',
          'formTurma:inputNivel': 'G',
          'formTurma:inputDepto': d.id,
          'formTurma:inputAno': cfg.year,
          'formTurma:inputPeriodo': cfg.period,
          [btn]: 'Buscar',
          'javax.faces.ViewState': vs,
        }).toString()
      );
    });
    turmas.push(...parseTurmas(html, termLabel));
    if (++n % 25 === 0) console.log(`  [${cfg.shortName}] departamentos ${n}/${depts.length} (${turmas.length} turmas)`);
  }

  // 4. Disciplinas
  const subjects = {};
  const add = (code, name, credits) => {
    if (!subjects[code]) subjects[code] = { code, name, credits: [credits, credits, 0], defaultDifficulty: 3 };
  };
  for (const r of reports) for (const e of r.entries) add(e.code, e.name, e.credits);
  for (const t of turmas) add(t.code, t.name, 4); // shortcut: disciplina só vista em turma, sem carga horária: assume 4 cr

  // 4b. Pré-requisitos: só a página de detalhe de cada componente os mostra (a grade pública não).
  // Lista os componentes por unidade e abre o detalhe só das obrigatórias de alguma grade.
  const needed = new Set(reports.flatMap((r) => r.entries.filter((e) => e.obrig).map((e) => e.code)));
  const reqs = await fetchRequisites(client, cacheDir, needed, cfg.shortName);

  // 5. Currículos
  const currDir = path.join(outDir, 'curricula');
  fs.rmSync(currDir, { recursive: true, force: true });
  fs.mkdirSync(currDir, { recursive: true });
  const courses = [];
  const usedIds = new Set();
  for (const r of reports) {
    const obrig = r.entries.filter((e) => e.obrig && e.level);
    if (obrig.length < 5 || !r.maxLevel) continue;
    const [cursoNome, ...rest] = r.matriz.split(' - ');
    const baseName = titleCase(cursoNome.split('/')[0]);
    const detail = rest.filter((x) => !/^Presencial$/i.test(x)).map(titleCase).join(' · ');
    const name = detail ? `${baseName} (${detail})` : baseName;
    let id = `${cfg.id}-${slugify(name)}`;
    while (usedIds.has(id)) id += `-${r.cursoId}`;
    usedIds.add(id);
    const totalPeriods = r.maxLevel;
    const inCurriculum = new Set(r.entries.map((e) => e.code));
    const refs = r.entries.map((e) => ({
      courseCode: e.code,
      recommendedPeriod: e.level || Math.ceil(totalPeriods / 2),
      category: e.obrig ? 'obrigatoria' : 'restrita',
      prerequisites: pickAlternative(reqs[e.code]?.pre, inCurriculum).filter((c) => c !== e.code),
      corequisites: pickAlternative(reqs[e.code]?.co, inCurriculum).filter((c) => c !== e.code),
    }));
    const load = Array.from({ length: totalPeriods + 1 }, () => 0);
    for (const e of obrig) load[e.level] += e.credits;
    let left = r.optCredits;
    let k = 0;
    while (left > 0) {
      const cr = Math.min(4, left);
      left -= cr;
      let best = Math.ceil(totalPeriods / 2);
      for (let p = best; p <= totalPeriods; p++) if (load[p] < load[best]) best = p;
      load[best] += cr;
      refs.push({
        courseCode: `OPT-${cfg.shortName.toUpperCase()}-P${best}-${++k}`,
        recommendedPeriod: best,
        category: 'restrita',
        prerequisites: [],
        corequisites: [],
        isElectiveSlot: true,
        creditsOverride: [cr, cr, 0],
        nameOverride: 'Optativa',
      });
    }
    const totalCredits = obrig.reduce((s, e) => s + e.credits, 0) + r.optCredits;
    const def = {
      id,
      name,
      shortName: `${name} · ${cfg.shortName}`,
      totalPeriods,
      totalCredits,
      maxCreditsPerTerm: null,
      description: `SIGAA ${cfg.shortName}, estrutura curricular pública (${r.matriz}). Pré-requisitos das obrigatórias pelo detalhe público de cada componente.`,
      curriculum: refs,
    };
    fs.writeFileSync(path.join(currDir, `${id}.json`), JSON.stringify(def) + '\n', 'utf8');
    courses.push({ id, cursoId: r.cursoId, name, shortName: def.shortName, totalPeriods, totalCredits, curriculumFile: `curricula/${id}.json` });
  }
  // O SIGAA lista alguns cursos duplicados (mesmo nome, turno e campus): o id do portal diferencia
  const sameName = {};
  for (const c of courses) sameName[c.name] = (sameName[c.name] || 0) + 1;
  for (const c of courses) if (sameName[c.name] > 1) c.name += ` [${c.cursoId}]`;
  for (const c of courses) delete c.cursoId;
  courses.sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));

  // 6. Ofertas
  const offers = [];
  const seenOffer = new Set();
  for (const t of turmas) {
    if (!t.slots.length) continue;
    const id = `${cfg.id}-${term}-${t.code}-${t.turma}`.toLowerCase();
    if (seenOffer.has(id)) continue;
    seenOffer.add(id);
    offers.push({
      id,
      courseCode: t.code,
      name: `Turma ${t.turma}`,
      ...(t.profs.length ? { professor: t.profs.join(', ') } : {}),
      schedule: t.slots.join(', '),
    });
  }

  // 7. Grava
  const shardDir = path.join(outDir, 'subjects');
  const offersDir = path.join(outDir, 'offers');
  fs.rmSync(shardDir, { recursive: true, force: true });
  fs.rmSync(offersDir, { recursive: true, force: true });
  fs.mkdirSync(shardDir, { recursive: true });
  fs.mkdirSync(offersDir, { recursive: true });
  const shards = {};
  for (const code of Object.keys(subjects).sort()) (shards[code.slice(0, 3)] ||= {})[code] = subjects[code];
  for (const [p, map] of Object.entries(shards)) fs.writeFileSync(path.join(shardDir, `${p}.json`), JSON.stringify(map) + '\n', 'utf8');
  fs.writeFileSync(path.join(outDir, 'subjects.json'), '{}\n', 'utf8');
  fs.writeFileSync(path.join(offersDir, `${term}.json`), JSON.stringify(offers) + '\n', 'utf8');
  fs.writeFileSync(
    path.join(outDir, 'university.json'),
    JSON.stringify(
      {
        id: cfg.id,
        name: cfg.name,
        shortName: cfg.shortName,
        currentTerm: term,
        currentTermLabel: termLabel,
        maxCreditsPerTerm: null,
        defaultCreditsWarning: 30,
        availableTerms: [term],
        courses,
      },
      null,
      2
    ) + '\n',
    'utf8'
  );
  return { university: cfg.id, term, courses: courses.length, subjects: Object.keys(subjects).length, turmas: turmas.length, offers: offers.length };
}

const wanted = process.argv.slice(2).filter((a) => !a.startsWith('-'));
const targets = (wanted.length ? wanted : Object.keys(INSTANCES)).map((id) => {
  if (!INSTANCES[id]) throw new Error(`Instância desconhecida: ${id} (disponíveis: ${Object.keys(INSTANCES).join(', ')})`);
  return INSTANCES[id];
});
const results = await Promise.all(targets.map(syncInstance));
console.log(JSON.stringify(results, null, 2));
