/* PoE2 Crafting Lab — OFFLINE DATA IMPORTER (Node only, no network, no npm packages).
 * Reads a local data bundle (data/import/… — RePoE PoE2 export + optional PoE2DB / Craft of Exile captures),
 * verifies the manifest (sha256, sizes), validates schemas, compiles per-base modifier pools in the exact
 * family/tier format the app engine uses, builds the currency / Essence / Omen catalogue, and writes a
 * machine-readable report. Publication is atomic: a failed or partial import never replaces the last valid
 * snapshot.
 *
 * Eligibility ≠ weight: datamined spawn_weights are used ONLY to decide whether a modifier can appear on a base
 * (first matching tag in order, weight > 0). They are never used as roll probabilities.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const Core = require('../src/importer-core.js');
const { REQUIRED_FILES, OPTIONAL_FILES, IMPORTER_VERSION, slug, hash, isObj, validateSchemas, compile, gates, buildReport, reportMarkdown, compactPools, trimBase,
  snapshotIdFor, assembleSnapshot, CAPACITY, CRAFTABLE, CLASS_MAP, parseText, spawnWeight, categoryOf, classifyCurrency, capacityFor } = Core;

// ---------------------------------------------------------------- helpers (file system)
const readJSON = p => JSON.parse(fs.readFileSync(p, 'utf8').replace(/^\uFEFF/, ''));
const sha256 = p => crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const buildTranslator = (files, problems) => Core.buildTranslator(files, problems, readJSON);


/** Locate data/import (or the folder that directly holds manifest.json + repoe/). */
function resolveImportDir(input) {
  const cands = [input, path.join(input, 'data', 'import'), path.join(input, 'import')];
  for (const c of cands) if (fs.existsSync(path.join(c, 'manifest.json')) || fs.existsSync(path.join(c, 'repoe'))) return c;
  // one wrapping folder (as produced by some unzip tools)
  if (fs.existsSync(input) && fs.statSync(input).isDirectory()) for (const d of fs.readdirSync(input)) {
    const sub = path.join(input, d);
    if (fs.statSync(sub).isDirectory()) { const r = cands.map(c => c.replace(input, sub)).find(c => fs.existsSync(path.join(c, 'manifest.json'))); if (r) return r; }
  }
  return null;
}

// ---------------------------------------------------------------- 1. manifest + files
function verifyBundle(dir, problems) {
  const manifestPath = path.join(dir, 'manifest.json');
  let manifest = null;
  if (!fs.existsSync(manifestPath)) problems.fatal.push('manifest.json отсутствует');
  else { try { manifest = readJSON(manifestPath); } catch (e) { problems.fatal.push('manifest.json: некорректный JSON (' + e.message + ')'); } }
  const files = {};
  for (const f of REQUIRED_FILES) {
    const p = path.join(dir, 'repoe', f);
    if (!fs.existsSync(p)) { problems.fatal.push('нет обязательного файла repoe/' + f); continue; }
    files[f] = p;
  }
  for (const f of OPTIONAL_FILES) { const p = path.join(dir, 'repoe', f); if (fs.existsSync(p)) files[f] = p; else problems.warnings.push('необязательный файл repoe/' + f + ' отсутствует — соответствующая сверка пропущена'); }
  // stat translations: any repoe/*translation*.json (optional but needed for text templates)
  const repoeDir = path.join(dir, 'repoe');
  const walk = d => fs.existsSync(d) ? fs.readdirSync(d).flatMap(n => { const p = path.join(d, n); return fs.statSync(p).isDirectory() ? walk(p) : [p]; }) : [];
  files.translations = walk(repoeDir).filter(p => /translation/i.test(path.basename(p)) && p.endsWith('.json'));
  const checked = [];
  if (manifest) {
    for (const k of ['game', 'dataset_version', 'downloaded_at', 'files']) if (!(k in manifest)) problems.fatal.push('manifest.json: нет поля ' + k);
    if (manifest.game && manifest.game !== 'poe2') problems.fatal.push('manifest.json: game = ' + manifest.game + ' (ожидается poe2)');
    for (const rec of manifest.files || []) {
      const p = path.join(dir, rec.file_name);
      if (!fs.existsSync(p)) { problems.fatal.push('manifest: файл не найден ' + rec.file_name); continue; }
      const size = fs.statSync(p).size, h = sha256(p);
      const ok = (!rec.file_size || rec.file_size === size) && (!rec.sha256 || rec.sha256.toLowerCase() === h);
      checked.push({ file: rec.file_name, size, sha256: h, ok, source_url: rec.source_url || null, source_patch: rec.source_patch || null });
      if (!ok) problems.fatal.push('manifest: контрольная сумма/размер не совпадает — ' + rec.file_name);
    }
    for (const f of REQUIRED_FILES) if (files[f] && !(manifest.files || []).some(r => r.file_name === 'repoe/' + f)) problems.warnings.push('repoe/' + f + ' не описан в manifest.json (нет sha256)');
  }
  return { manifest, files, checked };
}

/**
 * Full import. opts: { input, dataDir, srcOut (generated JS for the app), minimums, now }
 * Returns { ok, report, snapshotDir }.
 */
function runImport(opts) {
  const problems = { fatal: [], warnings: [] };
  let dir = opts.input;
  let tmp = null;
  if (/\.zip$/i.test(dir)) {
    tmp = fs.mkdtempSync(path.join(require('os').tmpdir(), 'poe2-import-'));
    const r = require('child_process').spawnSync('unzip', ['-q', '-o', dir, '-d', tmp]);
    if (r.status !== 0) { const py = require('child_process').spawnSync('python3', ['-I', '-c', 'import sys,zipfile;zipfile.ZipFile(sys.argv[1]).extractall(sys.argv[2])', dir, tmp]); if (py.status !== 0) problems.fatal.push('не удалось распаковать ZIP'); }
    dir = tmp;
  }
  const importDir = problems.fatal.length ? null : resolveImportDir(dir);
  if (!importDir && !problems.fatal.length) problems.fatal.push('не найдена папка data/import с manifest.json');
  let bundle = null, result = null, raw = null; const versionInfo = {};
  if (importDir) {
    bundle = verifyBundle(importDir, problems);
    if (bundle.manifest) Object.assign(versionInfo, { dataset_version: bundle.manifest.dataset_version, downloaded_at: bundle.manifest.downloaded_at, completeness_status: bundle.manifest.completeness_status });
    raw = {};
    for (const f of REQUIRED_FILES.concat(OPTIONAL_FILES)) if (bundle.files[f]) { try { raw[f.replace('.json', '')] = readJSON(bundle.files[f]); } catch (e) { problems.fatal.push(f + ': некорректный JSON (' + e.message + ')'); } }
    raw.translationFiles = bundle.files.translations;
    if (Array.isArray(raw.index) && raw.index[0] && raw.index[0].type === 'directory') {
      const set = new Set(); const walk = (n, p) => { for (const c of n.contents || []) { const q = p ? p + '/' + c.name : c.name; if (c.type === 'file') set.add(q); else walk(c, q); } };
      walk(raw.index[0], ''); raw.assetIndex = set;
    }
    if (raw.index) {
      const iv = isObj(raw.index) ? (raw.index.version || raw.index.poe2_version || raw.index.game_version || null) : null; // the export's index.json is a file listing without a version
      versionInfo.index_version = iv;
      if (iv && versionInfo.dataset_version && iv !== versionInfo.dataset_version) problems.warnings.push('версии расходятся: manifest ' + versionInfo.dataset_version + ' ↔ index.json ' + iv);
    }
    if (!problems.fatal.length) validateSchemas(raw, problems);
    if (!problems.fatal.length) { result = compile(raw, opts, problems); gates(result, opts, problems); }
  }
  // optional extras: PoE2DB raw-cache / Craft of Exile exports (recorded, not merged until their schema is mapped)
  const extras = {};
  if (importDir) for (const sub of ['poe2db/raw-cache', 'craftofexile']) {
    const p = path.join(importDir, sub);
    const list = fs.existsSync(p) ? fs.readdirSync(p).filter(n => n.endsWith('.json')) : [];
    if (list.length) {
      const keys = new Set(); let badJson = 0;
      for (const n of list.slice(0, 50)) { try { const j = readJSON(path.join(p, n)); Object.keys(isObj(j) ? j : { array: 1 }).forEach(k => keys.add(k)); } catch (e) { badJson++; } }
      extras[sub] = { files: list.length, topLevelKeys: [...keys].slice(0, 30), invalidJson: badJson, status: 'записано; сопоставление схемы ещё не выполнено — в пулы не смешивается' };
      problems.warnings.push(sub + ': ' + list.length + ' файлов получено, но их схема ещё не сопоставлена — данные не используются, пока не будет проверена структура');
    }
  }
  // PoE2DB public pages (saved locally by tools/fetch-poe2-extras.ps1): Essence outcomes; local icon files
  let essenceData = null, icons = null;
  if (importDir && result) {
    const X = require('./poe2db-extras.cjs');
    const ext = X.loadExtras(importDir);
    if (ext) {
      const inPool = new Set(Object.values(result.POOLS).flatMap(p => p.families.flatMap(f => f.tiers.map(t => t.mod_id))));
      const r = X.resolveEssences(ext.essences, raw.mods, parseText, categoryOf, inPool);
      essenceData = { source: ext.source, downloadedAt: ext.downloadedAt, pages: ext.pages, stats: r.stats, essences: r.essences };
      ext.warnings.forEach(w => problems.warnings.push('PoE2DB Essence: ' + w));
      if (r.stats.unmatched) problems.warnings.push('PoE2DB Essence: ' + r.stats.unmatched + ' исходов не сопоставлены с модом клиента — сторона и группа для них неизвестны');
      if (ext.currencyLevels) {
        let n = 0;
        for (const c of result.currencies) if (ext.currencyLevels[c.name] !== undefined) { c.minModLevel = ext.currencyLevels[c.name]; n++; }
        extras.currencyLevels = { status: 'Minimum Modifier Level: ' + n + ' валют (Greater / Perfect)', levels: ext.currencyLevels };
      }
      extras['poe2db/pages'] = { files: Object.keys(ext.pages).length, status: 'Essence: ' + r.stats.essences + ' шт., исходов ' + r.stats.outcomes + ' (точно ' + r.stats.exact + ', по шаблону ' + r.stats.template + ', без сопоставления ' + r.stats.unmatched + ')' };
    }
    const wanted = result.currencies.map(c => c.asset && c.asset.path).filter(Boolean);
    if (fs.existsSync(path.join(importDir, 'assets'))) {
      icons = X.loadAssets(importDir, [...new Set(wanted)]);
      extras.assets = { files: Object.keys(icons.icons).length, status: 'иконки валют: локально ' + Object.keys(icons.icons).length + ' из ' + new Set(wanted).size };
    }
  }
  if (result && !versionInfo.dataset_version && !versionInfo.index_version) problems.warnings.push('версия патча в файлах экспорта не указана — снимок помечен датой загрузки; версию игры нужно подтвердить отдельно');
  const report = buildReport({ bundle, result, problems, versionInfo, extras });
  if (essenceData) report.essenceOutcomes = essenceData.essences;
  const dataDir = opts.dataDir;
  fs.mkdirSync(dataDir, { recursive: true });
  const stamp = (opts.now || new Date().toISOString()).replace(/[:.]/g, '-');
  if (problems.fatal.length) {
    const failDir = path.join(dataDir, 'import-failed', stamp);
    fs.mkdirSync(failDir, { recursive: true });
    fs.writeFileSync(path.join(failDir, 'report.json'), JSON.stringify(report, null, 2));
    fs.writeFileSync(path.join(failDir, 'report.md'), reportMarkdown(report));
    if (tmp) fs.rmSync(tmp, { recursive: true, force: true });
    return { ok: false, report, reportDir: failDir };
  }
  // ---- publish atomically: write snapshot into a temp dir, rename, then switch the pointer
  const version = snapshotIdFor(versionInfo, bundle.checked);
  const snapDir = path.join(dataDir, 'snapshots', version);
  const tmpDir = snapDir + '.tmp-' + process.pid;
  fs.rmSync(tmpDir, { recursive: true, force: true }); fs.mkdirSync(tmpDir, { recursive: true });
  const snapshot = assembleSnapshot({ version, versionInfo, report, checked: bundle.checked, result, essenceData, icons });
  fs.writeFileSync(path.join(tmpDir, 'snapshot.json'), JSON.stringify(snapshot));
  fs.writeFileSync(path.join(tmpDir, 'report.json'), JSON.stringify(report, null, 2));
  fs.writeFileSync(path.join(tmpDir, 'report.md'), reportMarkdown(report));
  fs.rmSync(snapDir, { recursive: true, force: true });
  fs.renameSync(tmpDir, snapDir);
  const pointer = { snapshotId: version, path: path.relative(dataDir, snapDir), dataset: versionInfo, publishedAt: report.generated_at };
  fs.writeFileSync(path.join(dataDir, 'current.json.tmp'), JSON.stringify(pointer, null, 2));
  fs.renameSync(path.join(dataDir, 'current.json.tmp'), path.join(dataDir, 'current.json'));
  if (opts.srcOut) writeAppModule(snapshot, opts.srcOut);
  if (opts.srcOut && icons) writeIconsModule(icons.icons, path.join(path.dirname(opts.srcOut), 'data-icons.js'), version);
  if (tmp) fs.rmSync(tmp, { recursive: true, force: true });
  return { ok: true, report, snapshotDir: snapDir, snapshotId: version };
}
/** Generated browser module: registers the snapshot before data.js loads. */
function writeAppModule(snapshot, file) {
  const body = '/* GENERATED by scripts/import-poe2-data.mjs — do not edit. Snapshot ' + snapshot.snapshotId + ' */\n' +
    '(function (root) { var PCL = root.PCL = root.PCL || {}; PCL.DataSnapshot = ' + JSON.stringify(snapshot).replace(/</g, '\\u003c') + ';\n' +
    "if (typeof module !== 'undefined' && module.exports) module.exports = PCL.DataSnapshot; })(typeof globalThis !== 'undefined' ? globalThis : this);\n";
  fs.writeFileSync(file + '.tmp', body); fs.renameSync(file + '.tmp', file);
}
/** Local icons as data URIs (offline UI, no placeholder Orb icons). */
function writeIconsModule(icons, file, version) {
  const body = '/* GENERATED by scripts/import-poe2-data.mjs — local in-game icons for snapshot ' + version + ' */\n' +
    '(function (root) { var PCL = root.PCL = root.PCL || {}; PCL.Icons = ' + JSON.stringify(icons) + ';\n' +
    "if (typeof module !== 'undefined' && module.exports) module.exports = PCL.Icons; })(typeof globalThis !== 'undefined' ? globalThis : this);\n";
  fs.writeFileSync(file + '.tmp', body); fs.renameSync(file + '.tmp', file);
}
/** Re-generate the app module from the current pointer (used by build). */
function currentSnapshot(dataDir) {
  const p = path.join(dataDir, 'current.json');
  if (!fs.existsSync(p)) return null;
  const ptr = readJSON(p);
  const s = path.join(dataDir, ptr.path, 'snapshot.json');
  return fs.existsSync(s) ? readJSON(s) : null;
}

module.exports = { CRAFTABLE, parseText, OPTIONAL_FILES, runImport, verifyBundle, validateSchemas, compile, gates, spawnWeight, categoryOf, classifyCurrency, buildTranslator, writeAppModule, currentSnapshot, resolveImportDir, REQUIRED_FILES, CLASS_MAP, CAPACITY, IMPORTER_VERSION };
