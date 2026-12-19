// Auto Database Update tests (TEST 9): staging build from RePoE files, schema / reference / checksum validation,
// changelog, Essence migration and refusal of broken or partial data. Uses the local RePoE bundle when present.
// Usage: node tests/dbupdate.test.cjs [bundleDir]
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const crypto = require('node:crypto');
globalThis.PCL = {};
for (const m of ['i18n-dict.js', 'i18n.js', 'importer-core.js', 'dbupdate.js']) require(path.join(__dirname, '..', 'src', m));
const { DBUpdate: DB, ImporterCore: Core } = globalThis.PCL;

let passed = 0, failed = 0, skipped = 0;
const test = (name, fn) => { try { const r = fn(); if (r === 'skip') { skipped++; console.log('SKIP ' + name); } else { passed++; console.log('PASS ' + name); } } catch (e) { failed++; console.log('FAIL ' + name + '\n     ' + (e.stack || e.message).split('\n').slice(0, 4).join('\n     ')); } };
const BUNDLE = process.argv[2] || process.env.PCL_BUNDLE || path.join(__dirname, '..', '..', 'bundle', 'data', 'import', 'repoe');
const SNAP = (() => { try { const cur = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'current.json'))); return JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', cur.path, 'snapshot.json'))); } catch (e) { return null; } })();
const have = fs.existsSync(path.join(BUNDLE, 'mods.json'));
const load = (mutate) => {
  const files = {};
  for (const f of Core.REQUIRED_FILES.concat(Core.OPTIONAL_FILES)) {
    const p = path.join(BUNDLE, f); if (!fs.existsSync(p)) continue;
    let text = fs.readFileSync(p, 'utf8');
    const sha = crypto.createHash('sha256').update(text).digest('hex');
    files[f] = { text, sha256: sha, size: Buffer.byteLength(text), verified: true };
  }
  if (mutate) mutate(files);
  return files;
};
let good = null;

test('Staging build from the RePoE export passes every check; same files → same data as the built-in snapshot', () => {
  if (!have) return 'skip';
  const r = DB.buildFromFiles(load(), SNAP, { downloadedAt: '2026-12-19T10:00:00Z' });
  assert.ok(r.ok, JSON.stringify(r.problems.fatal));
  assert.ok(r.validation.ok && r.validation.checks.every(c => c.ok));
  assert.ok(r.snapshot.validation.ok);
  good = r.snapshot;
  if (SNAP) {
    assert.equal(r.snapshot.snapshotId.split('-').pop(), SNAP.snapshotId.split('-').pop(), 'same files → same content hash in the id');
    assert.deepEqual(Object.keys(r.snapshot.pools), Object.keys(SNAP.pools));
    assert.equal(JSON.stringify(r.snapshot.families), JSON.stringify(SNAP.families), 'in-app build = offline importer build');
    const d = DB.diff(SNAP, r.snapshot);
    assert.equal(d.bases.added.length + d.bases.removed.length + d.families.added.length + d.families.removed.length + d.families.changed.length, 0);
    assert.match(DB.changelog(d)[0], /Изменений/);
    assert.ok(r.snapshot.essences && r.snapshot.essences.migration && r.snapshot.essences.migration.dropped === 0, 'Essence outcomes carried over (all mods still exist)');
  }
});

test('Changed data is detected and listed in a short changelog', () => {
  if (!have || !SNAP) return 'skip';
  const r = DB.buildFromFiles(load(files => {
    const mods = JSON.parse(files['mods.json'].text);
    const id = Object.keys(mods).find(k => /^IncreasedLife\d+$/.test(k) && mods[k].domain === 'item');
    mods[id].required_level += 1; // a tier level changes in the new patch
    files['mods.json'].text = JSON.stringify(mods);
    files['mods.json'].sha256 = crypto.createHash('sha256').update(files['mods.json'].text).digest('hex');
  }), SNAP, {});
  assert.ok(r.ok, JSON.stringify(r.problems.fatal));
  assert.notEqual(r.snapshot.snapshotId.split('-').pop(), SNAP.snapshotId.split('-').pop());
  const d = DB.diff(SNAP, r.snapshot);
  assert.ok(d.families.changed.some(t => /maximum Life/.test(t)), JSON.stringify(d.families.changed.slice(0, 5)));
  assert.ok(DB.changelog(d).some(l => /тиры/.test(l)));
  assert.deepEqual(DB.changedFiles(SNAP, [{ file: 'mods.json', sha256: r.snapshot.sources.repoe.files.find(f => f.file === 'repoe/mods.json').sha256 }, { file: 'index.json', sha256: SNAP.sources.repoe.files.find(f => f.file === 'repoe/index.json').sha256 }]), ['mods.json']);
});

test('Corrupted file (invalid JSON) → refused, no snapshot', () => {
  if (!have) return 'skip';
  const r = DB.buildFromFiles(load(f => { f['mods.json'].text = f['mods.json'].text.slice(0, 5000); }), SNAP, {});
  assert.equal(r.ok, false); assert.equal(r.snapshot, null); assert.ok(r.problems.fatal.some(p => /mods\.json/.test(p)));
});

test('Partial download (missing required file) → refused', () => {
  if (!have) return 'skip';
  const r = DB.buildFromFiles(load(f => { delete f['base_items.json']; }), SNAP, {});
  assert.equal(r.ok, false); assert.equal(r.snapshot, null); assert.ok(r.problems.fatal.some(p => /base_items/.test(p)));
});

test('Checksum mismatch between the service and the received file → refused', () => {
  if (!have) return 'skip';
  const r = DB.buildFromFiles(load(f => { f['item_classes.json'].verified = false; }), SNAP, {});
  assert.equal(r.ok, false); assert.ok(r.problems.fatal.some(p => /контрольная сумма/.test(p)));
});

test('Schema / count gates: a nearly empty mods.json never becomes a database', () => {
  if (!have) return 'skip';
  const r = DB.buildFromFiles(load(f => { const m = JSON.parse(f['mods.json'].text); const keep = Object.fromEntries(Object.entries(m).slice(0, 50)); f['mods.json'].text = JSON.stringify(keep); }), SNAP, {});
  assert.equal(r.ok, false); assert.ok(r.problems.fatal.some(p => /мало/.test(p)), JSON.stringify(r.problems.fatal));
});

test('Reference validation catches broken pools / bases / families', () => {
  const base = good || SNAP; if (!base) return 'skip';
  const broken = JSON.parse(JSON.stringify(base));
  broken.pools[Object.keys(broken.pools)[0]].families.push(999999);
  broken.bases[0].pool = 'no_such_pool';
  const v = DB.validateSnapshot(broken);
  assert.equal(v.ok, false);
  assert.ok(v.problems.some(p => /pools/.test(p)) && v.problems.some(p => /bases/.test(p)));
  const noSum = JSON.parse(JSON.stringify(base)); noSum.sources.repoe.files = noSum.sources.repoe.files.filter(f => f.file !== 'repoe/mods.json');
  assert.equal(DB.validateSnapshot(noSum).ok, false, 'required file without checksum');
});

test('Essence migration drops only outcomes whose mod disappeared', () => {
  if (!SNAP || !SNAP.essences) return 'skip';
  const next = JSON.parse(JSON.stringify(SNAP));
  const victim = SNAP.essences.essences.flatMap(e => e.outcomes).find(o => o.modId).modId;
  for (const f of next.families) f.tiers = f.tiers.filter(t => t[4] !== victim);
  const m = DB.migrateEssences(SNAP, next);
  assert.ok(m.dropped >= 1 && m.kept > 0);
  assert.ok(m.essences.essences.flatMap(e => e.outcomes).some(o => o.match === 'dropped-by-migration'));
});

console.log('\n' + passed + '/' + (passed + failed) + ' database-update tests passed' + (skipped ? ' (' + skipped + ' skipped: no RePoE bundle)' : ''));
process.exit(failed ? 1 : 0);
