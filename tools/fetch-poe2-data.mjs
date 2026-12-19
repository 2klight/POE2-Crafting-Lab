#!/usr/bin/env node
// PoE2 Crafting Lab — data bundle downloader. Run this on a machine WITH internet (Node.js 18+):
//   node fetch-poe2-data.mjs
// It downloads the public RePoE PoE2 static export (GitHub Pages, no API), writes manifest.json with
// sha256 + sizes, and packs poe2-data-bundle.zip in the layout the offline importer expects:
//   data/import/repoe/*.json, data/import/manifest.json
// Nothing is scraped from private endpoints. PoE2DB / Craft of Exile captures are optional and are added
// by hand into data/import/poe2db/raw-cache/ and data/import/craftofexile/ before zipping (see README).
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { execSync } from 'node:child_process';

const BASE = 'https://repoe-fork.github.io/poe2/';
const REQUIRED = ['index.json', 'base_items.json', 'mods.json', 'mods_by_base.json', 'augments.json', 'item_classes.json', 'tags.json', 'tag_details.json', 'stats_by_file.json', 'cost_types.json'];
const CORE = ['index.json', 'base_items.json', 'mods.json', 'item_classes.json']; // others are optional cross-checks
const OUT = 'poe2-data-bundle';
const dir = join(OUT, 'data', 'import', 'repoe');
mkdirSync(dir, { recursive: true });
mkdirSync(join(OUT, 'data', 'import', 'poe2db', 'raw-cache'), { recursive: true });
mkdirSync(join(OUT, 'data', 'import', 'craftofexile'), { recursive: true });

const sleep = ms => new Promise(r => setTimeout(r, ms));
async function get(name) {
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const res = await fetch(BASE + name, { headers: { 'User-Agent': 'poe2-crafting-lab-data-fetch (offline import bundle)' } });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const buf = Buffer.from(await res.arrayBuffer());
      JSON.parse(buf.toString('utf8')); // must be valid JSON
      return buf;
    } catch (e) { if (attempt === 3) throw new Error(name + ': ' + e.message); await sleep(1500 * attempt); }
  }
}

const files = [];
const index = JSON.parse((await get('index.json')).toString('utf8'));
// Also take every stat-translation file the export lists (needed to turn stat ids into in-game text).
const listed = JSON.stringify(index).match(/[\w\/.-]*translation[\w\/.-]*\.json/gi) || [];
const wanted = [...new Set(REQUIRED.concat(listed))];
let version = index.version || index.poe2_version || index.game_version || null;
if (!version) { const m = JSON.stringify(index).match(/\d+\.\d+\.\d+(?:\.\d+)*/); version = m ? m[0] : null; }
for (const name of wanted) {
  process.stdout.write('download ' + name + ' … ');
  let buf;
  try { buf = await get(name); } catch (e) { if (CORE.includes(name)) throw e; console.log('пропущен (необязательный): ' + e.message); continue; }
  const target = join(dir, name);
  mkdirSync(join(target, '..'), { recursive: true });
  writeFileSync(target, buf);
  files.push({ source_name: 'RePoE PoE2 export', source_url: BASE + name, file_name: 'repoe/' + name, file_size: buf.length, sha256: createHash('sha256').update(buf).digest('hex'), source_patch: version, schema_version: 'repoe-poe2' });
  console.log(Math.round(buf.length / 1024) + ' KB');
  await sleep(400); // conservative rate
}
const extra = [];
for (const sub of ['poe2db/raw-cache', 'craftofexile']) {
  const p = join(OUT, 'data', 'import', sub);
  for (const f of existsSync(p) ? readdirSync(p) : []) { const fp = join(p, f); if (statSync(fp).isFile()) extra.push(sub + '/' + f); }
}
const manifest = {
  game: 'poe2', dataset_version: version, downloaded_at: new Date().toISOString(), tool: 'fetch-poe2-data.mjs 1',
  completeness_status: 'repoe-complete' + (extra.length ? '+extras' : ''), files, optional_files_not_hashed: extra
};
writeFileSync(join(OUT, 'data', 'import', 'manifest.json'), JSON.stringify(manifest, null, 2));
console.log('\nmanifest.json written · dataset_version ' + version + ' · ' + files.length + ' files');
try {
  execSync(process.platform === 'win32' ? 'tar -a -c -f ..\\poe2-data-bundle.zip data' : 'zip -qr ../poe2-data-bundle.zip data', { cwd: OUT, stdio: 'inherit' });
  console.log('Готово: poe2-data-bundle.zip — пришлите этот файл в чат.');
} catch (e) {
  console.log('Не удалось запаковать автоматически. Запакуйте папку ' + OUT + '/data в ZIP вручную и пришлите его.');
}
