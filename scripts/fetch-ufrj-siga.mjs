import fs from 'node:fs';
import path from 'node:path';

import { fileURLToPath } from 'node:url';

/**
 * Baixa (com cache local em .cache/ufrj-siga) as distribuicoes curriculares publicas de GRADUACAO do SIGA/UFRJ.
 * Uso: npm run sync:ufrj:fetch   (depois: npm run sync:ufrj:build)
 * Respeita o servidor: 6 requisicoes em paralelo, User-Agent identificado, nenhuma area logada.
 */
const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PROBE_DIR = path.join(ROOT_DIR, '.cache', 'ufrj-siga');
const WRAP_DIR = path.join(PROBE_DIR, 'wrappers');
const DIST_DIR = path.join(PROBE_DIR, 'distribuicoes');
const BASE_URL = 'https://siga.ufrj.br/sira/repositorio-curriculo/';

fs.mkdirSync(WRAP_DIR, { recursive: true });
fs.mkdirSync(DIST_DIR, { recursive: true });

const FETCH_HEADERS = { 'User-Agent': 'GradePro-Academico-Sync/1.0 (student academic planner)' };

// Descobre o arquivo da lista "Graduacao" a partir do combo de niveis (sempre fresco)
const comboRes = await fetch(BASE_URL + 'comboListaCursos.html', { headers: FETCH_HEADERS });
const comboHtml = new TextDecoder('latin1').decode(await comboRes.arrayBuffer());
const gradMatch = comboHtml.match(/value="([A-F0-9-]+\.html)">Gradua(?:ç|&ccedil;)(?:ã|&atilde;)o</i);
if (!gradMatch) throw new Error('Lista de Graduacao nao encontrada no SIGA (layout mudou?)');
const listHtml = await (async () => {
  const res = await fetch(BASE_URL + gradMatch[1], { headers: FETCH_HEADERS });
  if (!res.ok) throw new Error(`HTTP ${res.status} na lista de graduacao`);
  return new TextDecoder('latin1').decode(await res.arrayBuffer());
})();
const rowRegex = /<tr\s+class="(tableTitleBlue|tableBodyBlue2)">\s*<td\s+class="(identacao1|identacao2)">([\s\S]*?)<\/td>\s*<td\s+align="center">([\s\S]*?)<\/td>\s*<\/tr>/gi;

const entries = [];
let m;
while ((m = rowRegex.exec(listHtml)) !== null) {
  const level = m[2] === 'identacao1' ? 'main' : 'sub';
  const nameCell = m[3];
  const verCell = m[4];
  const codeMatch = nameCell.match(/title="([^"]+)"/i);
  const sigaCode = codeMatch ? codeMatch[1].trim() : '';
  const listName = nameCell.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

  const versions = [];
  const linkRegex = /mainPage=\/repositorio-curriculo\/([A-F0-9-]+\.html)['"]\)\">([^<]+)<\/a>/gi;
  let lm;
  while ((lm = linkRegex.exec(verCell)) !== null) {
    versions.push({ wrapperFile: lm[1], period: lm[2].trim() });
  }
  const active = versions.filter((v) => v.period.includes('9999'));
  if (active.length === 0) continue;

  entries.push({
    level,
    sigaCode,
    listName,
    vigency: active[active.length - 1].period,
    wrapperFile: active[active.length - 1].wrapperFile,
  });
}

console.log(`Found ${entries.length} active graduation entries to fetch.`);

async function fetchLatin1(url, retries = 3) {
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      const res = await fetch(url, { headers: FETCH_HEADERS });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const buf = await res.arrayBuffer();
      return new TextDecoder('latin1').decode(buf);
    } catch (err) {
      if (attempt === retries) throw err;
      await new Promise((r) => setTimeout(r, 400 * attempt));
    }
  }
}

async function runPool(items, concurrency, worker) {
  let idx = 0;
  let done = 0;
  const errors = [];
  async function next() {
    while (idx < items.length) {
      const cur = items[idx++];
      try {
        await worker(cur);
      } catch (err) {
        errors.push({ item: cur.listName, code: cur.sigaCode, error: err.message });
      }
      done++;
      if (done % 40 === 0 || done === items.length) {
        console.log(`Progress: ${done}/${items.length} (errors: ${errors.length})`);
      }
    }
  }
  await Promise.all(Array.from({ length: concurrency }, next));
  return errors;
}

const manifest = [];
const errors = await runPool(entries, 6, async (entry) => {
  const wrapPath = path.join(WRAP_DIR, entry.wrapperFile);
  let wrapHtml;
  if (fs.existsSync(wrapPath)) {
    wrapHtml = fs.readFileSync(wrapPath, 'utf8');
  } else {
    wrapHtml = await fetchLatin1(BASE_URL + entry.wrapperFile);
    fs.writeFileSync(wrapPath, wrapHtml, 'utf8');
  }

  const distMatch = wrapHtml.match(/src="distribuicoes\/([A-F0-9-]+\.html)"/i);
  if (!distMatch) {
    throw new Error(`No distribuicoes link in wrapper ${entry.wrapperFile}`);
  }
  const distFile = distMatch[1];
  const sigaOid = distFile.replace(/\.html$/i, '');
  const distPath = path.join(DIST_DIR, distFile);

  if (!fs.existsSync(distPath)) {
    const distHtml = await fetchLatin1(BASE_URL + 'distribuicoes/' + distFile);
    fs.writeFileSync(distPath, distHtml, 'utf8');
  }

  manifest.push({
    ...entry,
    sigaOid,
    distFile,
  });
});

manifest.sort((a, b) => a.listName.localeCompare(b.listName, 'pt-BR'));
fs.writeFileSync(path.join(PROBE_DIR, 'manifest.json'), JSON.stringify(manifest, null, 2), 'utf8');
console.log(`Done! Manifest entries: ${manifest.length}, Errors: ${errors.length}`);
if (errors.length > 0) {
  console.log('Errors:', JSON.stringify(errors, null, 2));
}
