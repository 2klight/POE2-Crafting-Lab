#!/usr/bin/env node
// Offline import of a PoE2 data bundle (ZIP or folder) → validated, versioned snapshot.
//   node scripts/import-poe2-data.mjs path/to/poe2-data-bundle.zip
// On success: data/snapshots/<id>/{snapshot.json, report.json, report.md}, data/current.json, src/data-snapshot.js
// On failure: data/import-failed/<time>/report.*, exit code 1; the previous snapshot stays active.
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';
const require = createRequire(import.meta.url);
const Importer = require('../lib/importer.cjs');
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const input = process.argv[2];
if (!input) { console.error('usage: node scripts/import-poe2-data.mjs <bundle.zip | folder>'); process.exit(2); }
const res = Importer.runImport({ input: resolve(input), dataDir: join(root, 'data'), srcOut: join(root, 'src', 'data-snapshot.js') });
const r = res.report;
console.log('Import ' + r.status + ' · dataset ' + (r.dataset.dataset_version || '—') + ' (index.json: ' + (r.dataset.index_version || '—') + ')');
if (r.counts && r.counts.basesTotal !== undefined) {
  const c = r.counts;
  console.log('bases: ' + c.basesTotal + ' total · ' + c.basesNonUnique + ' non-unique released · ' + c.basesCraftable + ' with pool · ' + c.basesEmptyPool + ' empty pool · ' + c.basesUniqueOnly + ' unique-only excluded');
  console.log('mods: ' + c.modsTotal + ' · pools: ' + c.poolsCompiled + ' · families without text: ' + c.familiesNoText + ' · without category: ' + c.familiesNoCategory);
}
for (const f of r.fatal) console.log('FATAL  ' + f);
for (const w of r.warnings) console.log('WARN   ' + w);
console.log(res.ok ? 'Snapshot ' + res.snapshotId + ' → ' + res.snapshotDir + '\nRun `node build.mjs` to embed it into the app.' : 'Report: ' + res.reportDir + ' — the previous snapshot (if any) stays active.');
process.exit(res.ok ? 0 : 1);
