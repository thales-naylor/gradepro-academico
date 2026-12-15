import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Baixa (com cache local em .cache/uff):
 *   1. Matrizes curriculares publicas (PDF) de TODOS os cursos de graduacao via IdUFF (sem login, sem CAPTCHA).
 *   2. Turmas e horarios reais de 2026.2 via Quadro de Horarios da UFF (sem login, sem CAPTCHA).
 *
 * Uso: npm run sync:uff:fetch  (depois: npm run sync:uff:build)
 */
const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CACHE_DIR = path.join(ROOT_DIR, '.cache', 'uff');
const PDF_DIR = path.join(CACHE_DIR, 'pdfs');
const QH_DIR = path.join(CACHE_DIR, 'qh-20262');

fs.mkdirSync(PDF_DIR, { recursive: true });
fs.mkdirSync(QH_DIR, { recursive: true });

const BASE = 'https://app.uff.br';
const UA = 'GradePro-Academico-Sync/1.0 (student academic planner)';

function decodeEntities(str) {
  return str
    .replace(/&Atilde;/g, 'Ã').replace(/&atilde;/g, 'ã')
    .replace(/&Otilde;/g, 'Õ').replace(/&otilde;/g, 'õ')
    .replace(/&Aacute;/g, 'Á').replace(/&aacute;/g, 'á')
    .replace(/&Eacute;/g, 'É').replace(/&eacute;/g, 'é')
    .replace(/&Iacute;/g, 'Í').replace(/&iacute;/g, 'í')
    .replace(/&Oacute;/g, 'Ó').replace(/&oacute;/g, 'ó')
    .replace(/&Uacute;/g, 'Ú').replace(/&uacute;/g, 'ú')
    .replace(/&Acirc;/g, 'Â').replace(/&acirc;/g, 'â')
    .replace(/&Ecirc;/g, 'Ê').replace(/&ecirc;/g, 'ê')
    .replace(/&Ocirc;/g, 'Ô').replace(/&ocirc;/g, 'ô')
    .replace(/&Ccedil;/g, 'Ç').replace(/&ccedil;/g, 'ç')
    .replace(/&amp;/g, '&').replace(/&nbsp;/g, ' ')
    .trim();
}

async function openIdUffSession() {
  const res = await fetch(`${BASE}/iduff/consultaMatrizCurricular.uff`, {
    headers: { 'User-Agent': UA },
  });
  if (!res.ok) throw new Error(`IdUFF init HTTP ${res.status}`);
  const cookie = res.headers.getSetCookie?.().map((c) => c.split(';')[0]).join('; ') || '';
  const html = await res.text();
  const actionM = html.match(/action="([^"]+consultaMatrizCurricular\.uff[^"]*)"/i);
  const vsM = html.match(/name="javax\.faces\.ViewState"[^>]*value="([^"]+)"/i);
  const selectM = html.match(/<select[^>]+id="visualizarCurriculos:cboCursos"[^>]*>([\s\S]*?)<\/select>/i);
  const courses = [];
  if (selectM) {
    const optRe = /<option\s+value="([^"]+)"[^>]*>([^<]+)<\/option>/gi;
    let m;
    while ((m = optRe.exec(selectM[1])) !== null) {
      const val = decodeEntities(m[1]);
      if (val) courses.push(val);
    }
  }
  return {
    cookie,
    actionUrl: BASE + (actionM ? actionM[1] : '/iduff/consultaMatrizCurricular.uff'),
    viewState: vsM ? vsM[1] : 'j_id1',
    courses,
  };
}

async function fetchCourseCurriculumPdf(courseOption) {
  const codeMatch = courseOption.match(/^(\d+)\s*-/);
  const courseNum = codeMatch ? codeMatch[1] : courseOption.replace(/[^a-z0-9]+/gi, '_');
  const metaPath = path.join(PDF_DIR, `${courseNum}.meta.json`);
  const pdfPath = path.join(PDF_DIR, `${courseNum}.pdf`);

  if (fs.existsSync(pdfPath) && fs.existsSync(metaPath) && fs.statSync(pdfPath).size > 2000) {
    return JSON.parse(fs.readFileSync(metaPath, 'utf8'));
  }

  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const session = await openIdUffSession();
      const res2 = await fetch(session.actionUrl, {
        method: 'POST',
        headers: {
          'User-Agent': UA,
          'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
          Cookie: session.cookie,
        },
        body: new URLSearchParams({
          AJAXREQUEST: '_viewRoot',
          visualizarCurriculos: 'visualizarCurriculos',
          'visualizarCurriculos:cboCursos': courseOption,
          'javax.faces.ViewState': session.viewState,
          'visualizarCurriculos:j_id15': 'visualizarCurriculos:j_id15',
          ajaxSingle: 'visualizarCurriculos:cboCursos',
        }).toString(),
      });
      const html2 = await res2.text();
      const vs2 = html2.match(/name="javax\.faces\.ViewState"[^>]*value="([^"]+)"/i)?.[1] || session.viewState;

      // Parse rows in tabelaCurriculos to pick the newest curriculum code
      const btnRe = /name="(visualizarCurriculos:tabelaCurriculos:(\d+):btnGerenciarCurriculo2)"/gi;
      const buttons = [];
      let bm;
      while ((bm = btnRe.exec(html2)) !== null) {
        const rowIdx = Number(bm[2]);
        const curCodeM = html2.match(new RegExp(`tabelaCurriculos:${rowIdx}:j_id19">([^<]+)<`, 'i'));
        const shiftM = html2.match(new RegExp(`tabelaCurriculos:${rowIdx}:j_id22">([^<]+)<`, 'i'));
        const titleM = html2.match(new RegExp(`tabelaCurriculos:${rowIdx}:j_id25">([^<]+)<`, 'i'));
        buttons.push({
          btnName: bm[1],
          rowIdx,
          curCode: curCodeM ? curCodeM[1].trim() : String(rowIdx),
          shift: shiftM ? decodeEntities(shiftM[1]) : '',
          title: titleM ? decodeEntities(titleM[1]) : '',
        });
      }

      if (buttons.length === 0) {
        const meta = { courseOption, courseNum, status: 'empty', pdfFile: null };
        fs.writeFileSync(metaPath, JSON.stringify(meta, null, 2), 'utf8');
        return meta;
      }

      // Sort by curriculum code (numeric parts) descending -> pick newest active curriculum
      buttons.sort((a, b) => b.curCode.localeCompare(a.curCode, undefined, { numeric: true }));
      const chosen = buttons[0];

      const res3 = await fetch(session.actionUrl, {
        method: 'POST',
        headers: {
          'User-Agent': UA,
          'Content-Type': 'application/x-www-form-urlencoded',
          Cookie: session.cookie,
        },
        body: new URLSearchParams({
          visualizarCurriculos: 'visualizarCurriculos',
          'visualizarCurriculos:cboCursos': courseOption,
          [chosen.btnName]: 'Baixar Currículo',
          'javax.faces.ViewState': vs2,
        }).toString(),
      });
      const buf = Buffer.from(await res3.arrayBuffer());
      if (!buf.slice(0, 4).toString('utf8').startsWith('%PDF')) {
        throw new Error(`Expected PDF, got ${buf.slice(0, 32).toString('utf8')}`);
      }
      fs.writeFileSync(pdfPath, buf);
      const meta = {
        courseOption,
        courseNum,
        status: 'ok',
        curCode: chosen.curCode,
        shift: chosen.shift,
        title: chosen.title,
        pdfFile: `${courseNum}.pdf`,
        bytes: buf.length,
      };
      fs.writeFileSync(metaPath, JSON.stringify(meta, null, 2), 'utf8');
      return meta;
    } catch (err) {
      if (attempt === 3) {
        const meta = { courseOption, courseNum, status: 'error', error: err.message, pdfFile: null };
        fs.writeFileSync(metaPath, JSON.stringify(meta, null, 2), 'utf8');
        return meta;
      }
      await new Promise((r) => setTimeout(r, 800 * attempt));
    }
  }
}

async function fetchQuadroDeHorarios20262() {
  // Fetch the main QH page to get all course IDs, then fetch 2026.2 offers per course (with pagination)
  const homeRes = await fetch(`${BASE}/graduacao/quadrodehorarios/`, { headers: { 'User-Agent': UA } });
  const homeHtml = await homeRes.text();
  const selM = homeHtml.match(/<select[^>]+name="q\[vagas_turma_curso_idcurso_eq\]"[^>]*>([\s\S]*?)<\/select>/i);
  const courseIds = [];
  if (selM) {
    const optRe = /<option\s+value="(\d+)"[^>]*>([^<]+)<\/option>/gi;
    let m;
    while ((m = optRe.exec(selM[1])) !== null) {
      courseIds.push({ id: m[1], name: decodeEntities(m[2]) });
    }
  }
  console.log(`[QH 2026.2] Found ${courseIds.length} courses in Quadro de Horarios.`);

  let idx = 0;
  let done = 0;
  let totalPages = 0;
  async function worker() {
    while (idx < courseIds.length) {
      const c = courseIds[idx++];
      const outPath = path.join(QH_DIR, `course-${c.id}.json`);
      if (fs.existsSync(outPath)) {
        done++;
        continue;
      }
      const rows = [];
      for (let page = 1; page <= 12; page++) {
        const url = `${BASE}/graduacao/quadrodehorarios/?page=${page}&q%5Banosemestre_eq%5D=20262&q%5Bvagas_turma_curso_idcurso_eq%5D=${c.id}&q%5Bcurso_ferias_eq%5D=false`;
        try {
          const r = await fetch(url, { headers: { 'User-Agent': UA } });
          const html = await r.text();
          totalPages++;
          const tblM = html.match(/<table[^>]*>([\s\S]*?)<\/table>/i);
          if (!tblM) break;
          const trs = [...tblM[1].matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)];
          let addedThisPage = 0;
          for (const tr of trs) {
            const tds = [...tr[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map((x) =>
              decodeEntities(x[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim())
            );
            if (tds.length >= 11 && /^[A-Z]{2,4}\d{4,6}$/i.test(tds[0])) {
              rows.push({
                courseCode: tds[0].toUpperCase(),
                subjectName: tds[1],
                turma: tds[2],
                modality: tds[4],
                days: [tds[5], tds[6], tds[7], tds[8], tds[9], tds[10]], // Seg..Sab
              });
              addedThisPage++;
            }
          }
          if (addedThisPage === 0 || !html.includes(`page=${page + 1}`)) break;
        } catch {
          break;
        }
      }
      fs.writeFileSync(outPath, JSON.stringify({ id: c.id, name: c.name, rows }), 'utf8');
      done++;
      if (done % 25 === 0 || done === courseIds.length) {
        console.log(`[QH 2026.2] Progress: ${done}/${courseIds.length} courses (${totalPages} pages)`);
      }
    }
  }
  await Promise.all(Array.from({ length: 6 }, worker));
}

// Execute both in sequence (QH first = ~15s, then IdUFF PDFs with concurrency 6)
console.log('[UFF Sync] Step 1/2: Fetching Quadro de Horarios 2026.2...');
await fetchQuadroDeHorarios20262();

console.log('[UFF Sync] Step 2/2: Listing courses & downloading curriculum PDFs from IdUFF...');
const init = await openIdUffSession();
console.log(`[IdUFF] Found ${init.courses.length} graduation courses.`);

let pdfIdx = 0;
let pdfDone = 0;
const manifest = [];
async function pdfWorker() {
  while (pdfIdx < init.courses.length) {
    const opt = init.courses[pdfIdx++];
    const meta = await fetchCourseCurriculumPdf(opt);
    manifest.push(meta);
    pdfDone++;
    if (pdfDone % 15 === 0 || pdfDone === init.courses.length) {
      const okCount = manifest.filter((x) => x.status === 'ok').length;
      const errCount = manifest.filter((x) => x.status === 'error').length;
      console.log(`[IdUFF PDFs] Progress: ${pdfDone}/${init.courses.length} (ok=${okCount}, err=${errCount})`);
    }
  }
}
await Promise.all(Array.from({ length: 6 }, pdfWorker));

manifest.sort((a, b) => a.courseOption.localeCompare(b.courseOption, 'pt-BR'));
fs.writeFileSync(path.join(CACHE_DIR, 'manifest.json'), JSON.stringify(manifest, null, 2), 'utf8');
console.log(
  `[UFF Sync] DONE! ok=${manifest.filter((x) => x.status === 'ok').length}, empty=${manifest.filter((x) => x.status === 'empty').length}, err=${manifest.filter((x) => x.status === 'error').length}`
);
