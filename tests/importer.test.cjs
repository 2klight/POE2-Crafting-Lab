// Offline importer tests on a small bundle written in the RePoE PoE2 export schema.
// The fixture is synthetic (shape of the public export, not real game numbers): it checks the importer's rules,
// never the game data. Usage: node tests/importer.test.cjs
const assert = require('node:assert/strict');
const fs = require('fs'), path = require('path'), os = require('os'), crypto = require('crypto');
const Importer = require('../lib/importer.cjs');

let passed = 0, failed = 0;
const test = (name, fn) => { try { fn(); passed++; console.log('PASS ' + name); } catch (e) { failed++; console.log('FAIL ' + name + '\n     ' + (e.stack || e.message).split('\n').slice(0, 3).join('\n     ')); } };
const { fixture } = require('./fixtures-repoe.cjs');
const MIN = { bases: 2, mods: 5, pools: 2 };
const run = (input, dataDir, extra = {}) => Importer.runImport(Object.assign({ input, dataDir, minimums: MIN, srcOut: path.join(dataDir, 'data-snapshot.js') }, extra));

// ------------------------------------------------------------------ tests
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'poe2-data-'));
let ok;
test('Import of a complete bundle succeeds and publishes a versioned snapshot + report', () => {
  ok = run(fixture(), dataDir);
  assert.equal(ok.ok, true, JSON.stringify(ok.report.fatal));
  assert.ok(fs.existsSync(path.join(ok.snapshotDir, 'snapshot.json')) && fs.existsSync(path.join(ok.snapshotDir, 'report.md')));
  const ptr = JSON.parse(fs.readFileSync(path.join(dataDir, 'current.json'), 'utf8'));
  assert.equal(ptr.snapshotId, ok.snapshotId); assert.ok(/^1\.0\.0\.5\.3-/.test(ok.snapshotId));
  assert.equal(ok.report.dataset.dataset_version, '1.0.0.5.3');
});
const snap = () => JSON.parse(fs.readFileSync(path.join(ok.snapshotDir, 'snapshot.json'), 'utf8'));
// snapshot v2 is compact: pools reference a shared family table, tiers are [tier, name, ilvl, ranges, mod_id]
const fam = (s, i) => { const f = s.families[i]; return Object.assign({}, f, { tiers: f.tiers.map(t => ({ tier: t[0], name: t[1], ilvl: t[2], ranges: t[3], mod_id: t[4] })) }); };
const poolOf = (name, snapObj) => { const s = snapObj || snap(); const b = s.bases.find(x => x.name === name); if (!b) return null; const p = s.pools[b.pool];
  return Object.assign({}, p, { families: p.families.map(i => fam(s, i)), specialFamilies: Object.fromEntries(Object.entries(p.specialFamilies || {}).map(([k, l]) => [k, l.map(i => fam(s, i))])) }); };
test('Unique-only and unreleased bases are excluded; currencies are not gear bases', () => {
  const c = ok.report.counts;
  assert.equal(c.basesUniqueOnly, 1); assert.equal(c.basesUnreleased, 1);
  const names = snap().bases.map(b => b.name);
  assert.deepEqual(names.sort(), ['Crude Bow', 'Faithful Leggings', 'Iron Ring', 'Laced Boots']);
  assert.equal(c.modsUnique, 1);
});
test('Per-base pools: correct families, tiers ordered T1 = highest level, ranges, ilvl', () => {
  const p = poolOf('Faithful Leggings');
  const fire = p.families.find(f => f.group === 'FireResistance');
  assert.deepEqual(fire.tiers.map(t => [t.tier, t.name, t.ilvl]), [[1, 'of Tzteosh', 82], [2, 'of the Volcano', 60], [3, 'of the Whelpling', 1]]);
  assert.deepEqual(fire.tiers[1].ranges, [[31, 35]]); assert.equal(fire.category, 'res_fire'); assert.equal(fire.side, 'Suffix');
  assert.ok(p.families.some(f => f.group === 'MovementVelocity' && f.category === 'speed'));
  assert.ok(!p.families.some(f => f.group === 'LocalAttackSpeed'), 'bow mod not on boots');
});
test('Eligibility uses the FIRST matching spawn tag (order matters)', () => {
  assert.ok(!poolOf('Faithful Leggings').families.some(f => f.group === 'DexBootsOnly'));
  assert.ok(poolOf('Laced Boots').families.some(f => f.group === 'DexBootsOnly'));
});
test('Different defence variants get their own pools; rings do not get boot mods', () => {
  assert.notEqual(snap().bases.find(b => b.name === 'Faithful Leggings').pool, snap().bases.find(b => b.name === 'Laced Boots').pool);
  const ring = poolOf('Iron Ring');
  assert.ok(!ring.families.some(f => f.group === 'MovementVelocity') && ring.families.some(f => f.group === 'IncreasedLife'));
});
test('Special pools stay separate: Desecrated (Abyss) and Bloodforged pools; unique mods excluded', () => {
  const p = poolOf('Faithful Leggings');
  assert.ok(!p.families.some(f => f.tiers.some(t => ['DesecratedBootsUlaman', 'BloodBootsChill', 'UniqueThing', 'CorruptedBoots'].includes(t.mod_id))));
  assert.equal(p.specialFamilies.desecrated[0].tiers[0].mod_id, 'DesecratedBootsUlaman');
  assert.deepEqual(p.specialFamilies.bloodforged[0].text, ['Immune to Chill']); assert.deepEqual(p.specialFamilies.bloodforged[0].tiers[0].ranges, []);
  assert.ok(!poolOf('Iron Ring').specialFamilies.bloodforged, 'boot Bloodforged mods are not on rings');
  assert.equal(ok.report.counts.modsDesecrated, 1); assert.equal(ok.report.counts.modsBloodforged, 1); assert.equal(ok.report.counts.modsUnique, 1);
});
test('In-game text → template, regex and ranges (markup [Key|Text] stripped, fixed values, two-value lines)', () => {
  const p = poolOf('Faithful Leggings');
  const fire = p.families.find(f => f.group === 'FireResistance');
  assert.deepEqual(fire.text, ['+#% to Fire Resistance']); assert.ok(new RegExp(fire.lines[0], 'i').test('+37% to Fire Resistance'));
  const regen = p.families.find(f => f.group === 'LifeRegeneration'); assert.deepEqual(regen.tiers[0].ranges, [[2, 3]]); assert.equal(regen.category, 'regen');
  const req = p.families.find(f => f.group === 'ReducedAttributeRequirements'); assert.deepEqual(req.text, ['#% reduced Attribute Requirements']); assert.deepEqual(req.tiers[0].ranges, [[20, 20]]);
  const ms = p.families.find(f => f.group === 'MovementVelocity'); assert.deepEqual(ms.tiers.map(t => t.ranges), [[[30, 30]], [[10, 10]]]);
  const phys = poolOf('Crude Bow').families.find(f => f.group === 'LocalPhysicalDamage');
  assert.deepEqual(phys.text, ['Adds # to # Physical Damage']); assert.deepEqual(phys.tiers[0].ranges, [[1, 2], [4, 5]]); assert.equal(phys.category, 'damage');
  assert.deepEqual(Importer.parseText('-(25-15)% to all [ElementalDamage|Elemental] Resistances')[0], { template: '-#% to all Elemental Resistances', re: '^-(\\d+(?:\\.\\d+)?)% to all Elemental Resistances$', ranges: [[15, 25]] });
});
test('Catalogue: Essences by tier, Omens split into crafting / abyss / unclassified, bones and forge materials', () => {
  const cur = snap().currencies;
  const ess = cur.filter(c => c.kind === 'essence').map(c => c.sub).sort();
  assert.deepEqual(ess, ['greater', 'lesser', 'normal', 'perfect']);
  assert.equal(cur.find(c => c.name === 'Omen of Greater Exaltation').sub, 'crafting');
  assert.equal(cur.find(c => c.name === 'Omen of Dextral Necromancy').sub, 'abyss');
  assert.equal(cur.find(c => c.name === 'Omen of Resurgence').sub, 'non-crafting', 'game description decides: not a crafting Omen');
  assert.equal(cur.find(c => c.name === 'Omen of Recombination').sub, 'unclassified', 'no description → never offered as a crafting method');
  assert.ok(/Exalted Orb will add two random modifiers/.test(cur.find(c => c.name === 'Omen of Greater Exaltation').description), 'game text kept, markup stripped');
  assert.equal(cur.find(c => c.name === 'Preserved Rib').kind, 'bone'); assert.equal(cur.find(c => c.name === 'Incurable Hide').kind, 'forge');
  assert.equal(cur.find(c => c.name === 'Greater Exalted Orb').sub, 'greater');
  assert.ok(ok.report.essences.every(e => /не связан/.test(e.outcomes)), 'Essence outcomes are reported as a data gap, not invented');
  const ex = cur.find(c => c.name === 'Exalted Orb'); assert.equal(ex.asset.url, 'https://repoe-fork.github.io/poe2/Art/2DItems/Currency/CurrencyAddModToRare.webp', 'icon resolved through the export file listing');
  assert.equal(ok.report.counts.assetsResolvable, 1);
});
test('Coverage report by class + markdown', () => {
  const rows = ok.report.coverageByClass;
  assert.deepEqual(rows.map(r => r.appClass), ['Boots', 'Bows', 'Rings'], 'in-game class names from item_classes.json');
  assert.ok(rows.every(r => r.withPool === r.bases));
  assert.ok(/Покрытие по классам/.test(fs.readFileSync(path.join(ok.snapshotDir, 'report.md'), 'utf8')));
});
test('App integration: snapshot loads into Data; the parser reads a pasted ring and bow from imported pools', () => {
  const s = snap();
  delete require.cache[require.resolve('../src/data.js')]; delete require.cache[require.resolve('../src/parser.js')];
  globalThis.PCL = { DataSnapshot: s };
  const Data = require('../src/data.js'); const Parser = require('../src/parser.js');
  assert.ok(Data.SNAPSHOT && Data.SNAPSHOT.id === s.snapshotId);
  const ring = Parser.parse('Item Class: Rings\nRarity: Rare\nGrim Loop\nIron Ring\n--------\nItem Level: 70\n--------\n+125 to maximum Life\n+33% to Fire Resistance');
  assert.equal(ring.errors.length, 0, JSON.stringify(ring.errors)); assert.equal(ring.mods.length, 2);
  assert.deepEqual(ring.mods.map(m => [m.side, m.family, m.tier]), [['Prefix', 'life_flat', 1], ['Suffix', 'fire_res', 2]], 'app family ids kept where the in-game text matches');
  const bow = Parser.parse('Item Class: Bows\nRarity: Magic\nGlinting Crude Bow of Skill\n--------\nItem Level: 10\n--------\nAdds 2 to 5 Physical Damage\n6% increased Attack Speed');
  assert.equal(bow.mods.length, 2); assert.equal(bow.counts.prefixes, 1); assert.equal(bow.counts.suffixes, 1);
  assert.equal(bow.mods[0].tier, 1);
  delete globalThis.PCL.DataSnapshot; delete require.cache[require.resolve('../src/data.js')]; delete require.cache[require.resolve('../src/parser.js')];
});
test('Failure: missing required file → FAILED, nothing published, previous snapshot stays active', () => {
  const before = fs.readFileSync(path.join(dataDir, 'current.json'), 'utf8');
  const r = run(fixture({ omit: 'mods.json' }), dataDir);
  assert.equal(r.ok, false); assert.ok(r.report.fatal.some(f => /mods\.json/.test(f)));
  assert.equal(fs.readFileSync(path.join(dataDir, 'current.json'), 'utf8'), before);
  assert.ok(fs.existsSync(path.join(r.reportDir, 'report.json')));
});
test('Optional file missing (mods_by_base.json) → import still succeeds with a warning', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'poe2-data-'));
  const r = run(fixture({ omit: 'mods_by_base.json' }), d);
  assert.equal(r.ok, true, JSON.stringify(r.report.fatal)); assert.ok(r.report.warnings.some(w => /mods_by_base\.json отсутствует/.test(w)));
});
test('Failure: checksum mismatch is fatal', () => {
  const r = run(fixture({ corrupt: 'base_items.json' }), dataDir);
  assert.equal(r.ok, false); assert.ok(r.report.fatal.some(f => /контрольная сумма/.test(f)));
});
test('Failure: unexpectedly low counts never publish a partial database', () => {
  const r = Importer.runImport({ input: fixture(), dataDir, srcOut: path.join(dataDir, 'x.js') }); // default (real-data) minimums
  assert.equal(r.ok, false); assert.ok(r.report.fatal.some(f => /слишком мало/.test(f)));
  assert.ok(!fs.existsSync(path.join(dataDir, 'x.js')));
});
test('Failure: equipment class whose bases all have empty pools is fatal (schema/eligibility broken)', () => {
  const r = run(fixture({ mutate: f => { for (const m of Object.values(f['mods.json'])) m.spawn_weights = m.spawn_weights.map(x => x.tag === 'ring' ? { tag: 'ring', weight: 0 } : x); } }), dataDir);
  assert.equal(r.ok, false); assert.ok(r.report.fatal.some(f => /класс Ring/.test(f)));
});
test('Failure: broken schema (mods without spawn_weights) is fatal', () => {
  const r = run(fixture({ mutate: f => { delete f['mods.json'].FireResist1.spawn_weights; } }), dataDir);
  assert.equal(r.ok, false); assert.ok(r.report.fatal.some(f => /mods\.json/.test(f)));
});
test('Version conflict manifest ↔ index.json is logged; missing version is never invented', () => {
  const d2 = fs.mkdtempSync(path.join(os.tmpdir(), 'poe2-data-'));
  const r = run(fixture({ indexVersion: '1.0.0.5.2' }), d2);
  assert.ok(r.report.warnings.some(w => /версии расходятся/.test(w)));
  assert.ok(!ok.report.warnings.some(w => /версия патча/.test(w)), 'manifest carries a version');
});
test('mods_by_base.json in a recognised shape is cross-checked and discrepancies are logged', () => {
  const d3 = fs.mkdtempSync(path.join(os.tmpdir(), 'poe2-data-'));
  const mbb = { Rings: { 'ring,default': { bases: ['Metadata/Items/Rings/FourRing1'], mods: { prefix: { IncreasedLife: { IncreasedLife9: 54, IncreasedLife1: 1 }, MovementVelocity: { MovementVelocity5: 65 } }, suffix: { FireResistance: { FireResist8: 82, FireResist3: 60, FireResist1: 1 } }, corrupted: { CorruptedMove: { CorruptedBoots: 1 } } }, conditional_mods: null } } };
  const r = run(fixture({ modsByBase: mbb }), d3);
  assert.equal(r.ok, true, JSON.stringify(r.report.fatal));
  const d = r.report.discrepancies.find(x => x.base === 'Metadata/Items/Rings/FourRing1');
  assert.deepEqual(d.onlyInModsByBase, ['MovementVelocity5'], 'disagreement logged');
  const s2 = JSON.parse(fs.readFileSync(path.join(r.snapshotDir, 'snapshot.json'), 'utf8'));
  const ring = poolOf('Iron Ring', s2);
  assert.ok(ring.families.some(f => f.group === 'MovementVelocity'), 'mods_by_base is the membership source'); assert.deepEqual(ring.special.corrupted, ['CorruptedBoots']);
});
test('ZIP input works offline (unzip / python fallback)', () => {
  const src = fixture(); const zip = path.join(os.tmpdir(), 'bundle-' + process.pid + '.zip');
  require('child_process').execSync('cd ' + JSON.stringify(src) + ' && zip -qr ' + JSON.stringify(zip) + ' data');
  const d4 = fs.mkdtempSync(path.join(os.tmpdir(), 'poe2-data-'));
  const r = run(zip, d4); assert.equal(r.ok, true, JSON.stringify(r.report.fatal));
});

// ------------------------------------------------------------------ PoE2DB Essence page (offline parser)
const X = require('../lib/poe2db-extras.cjs');
const ESS_HTML = '<div id="Essence" class="tab-pane fade show active"><div class="row">' +
  '<div class="col"><div class="d-flex"><div class="flex-grow-1 ms-2"><a class="item_currency StackableCurrency" href="Essence_of_Test"><img src="https://cdn.poe2db.tw/image/Art/2DItems/Currency/Essence/TestEssence.webp" alt="x" height="16" />Essence of Test</a><div>' +
  '<div class="explicitMod">Upgrades a <span>Magic</span> item to a <span>Rare</span> item, adding a guaranteed modifier</div>' +
  '<div class="explicitMod"><span>Armour</span> or Belt: <span class=\'mod-value\'>+(30<span class="ndash">—</span>39)</span> to maximum Life</div>' +
  '<div class="explicitMod">Wand: (24<span class="ndash">—</span>26)% increased Unknown Stat</div></div></div></div></div>' +
  '</div></div><div id="Other" class="tab-pane fade">';
test('PoE2DB Essence page: name, icon, class groups and outcome text are read from saved HTML', () => {
  const e = X.parseEssences(ESS_HTML);
  assert.equal(e.length, 1); assert.equal(e[0].name, 'Essence of Test'); assert.equal(e[0].icon, 'Art/2DItems/Currency/Essence/TestEssence.webp');
  assert.equal(e[0].outcomes.length, 2); assert.equal(e[0].outcomes[0].text, '+(30-39) to maximum Life');
  assert.ok(e[0].outcomes[0].classes.includes('Boots') && e[0].outcomes[0].classes.includes('Belts') && !e[0].outcomes[0].classes.includes('Rings'));
});
test('PoE2DB Essence outcome is resolved to a client mod only on identical text and ranges; otherwise left unmatched', () => {
  const mods = { LifeA: { generation_type: 'prefix', domain: 'item', text: '+(30-39) to maximum [Life]', groups: ['IncreasedLife'], required_level: 11, stats: [{ id: 'base_maximum_life' }] },
    LifeB: { generation_type: 'prefix', domain: 'item', text: '+(40-49) to maximum Life', groups: ['IncreasedLife'], required_level: 16, stats: [{ id: 'base_maximum_life' }] } };
  const r = X.resolveEssences(X.parseEssences(ESS_HTML), mods, Importer.parseText, Importer.categoryOf, new Set(['LifeA']));
  const [life, unknown] = r.essences[0].outcomes;
  assert.equal(life.match, 'exact'); assert.equal(life.modId, 'LifeA'); assert.equal(life.side, 'Prefix'); assert.equal(life.essenceOnly, false);
  assert.equal(unknown.match, 'none'); assert.equal(unknown.side, null);
  assert.equal(r.essences[0].effect, 'upgrade');
});
console.log('\n' + passed + '/' + (passed + failed) + ' importer tests passed');
process.exitCode = failed ? 1 : 0;
