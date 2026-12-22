// Crafting Method Registry / Coverage tests. Run with built-in data, and with imported data via PCL_SNAPSHOT.
const assert = require('node:assert/strict');
globalThis.PCL = {};
for (const m of ['data', 'parser', 'state', 'emulator', 'calc', 'omens', 'odds', 'quality', 'engine', 'advisor', 'tools', 'methods']) require('../src/' + m + '.js');
const { Data, Parser, Methods } = globalThis.PCL;
let passed = 0, failed = 0;
const test = (n, fn) => { try { fn(); passed++; console.log('PASS ' + n); } catch (e) { failed++; console.log('FAIL ' + n + '\n     ' + (e.stack || e.message).split('\n').slice(0, 3).join('\n     ')); } };
const H = r => 'Item Class: Boots\nRarity: ' + r + '\n' + (r === 'Normal' ? '' : 'Kraken Track\n') + 'Faithful Leggings\n--------\nItem Level: 81\n--------\n';
const MAGIC = 'Item Class: Boots\nRarity: Magic\nCheetah\'s Faithful Leggings of the Ice\n--------\nItem Level: 81\n--------\n30% increased Movement Speed\n+37% to Cold Resistance';
const FULL = H('Rare') + ['30% increased Movement Speed', '+125 to maximum Life', '85% increased Armour and Energy Shield', '+37% to Cold Resistance', '+33% to Fire Resistance', '+38% to Lightning Resistance'].join('\n');
const cov = t => Methods.coverage(Parser.parse(t));
const find = (c, name) => { for (const b of Methods.BUCKETS) { const r = c.buckets[b].find(x => x.method.name === name); if (r) return Object.assign({ bucket: b }, r); } return null; };
console.log('data: ' + (Data.SNAPSHOT ? 'imported ' + Data.SNAPSHOT.id : 'built-in'));

test('TEST 8 — every catalogue method is classified; every rejection has a reason', () => {
  const c = cov(MAGIC);
  assert.equal(Methods.BUCKETS.reduce((t, b) => t + c.counts[b], 0), c.total);
  for (const b of Methods.BUCKETS.filter(x => x !== 'applicable')) for (const r of c.buckets[b]) assert.ok(r.reason && r.reason.length > 3, r.method.name);
  for (const k of ['orb', 'essence', 'omen', 'bone', 'forge']) assert.ok(c.kinds[k] && c.kinds[k].total > 0, k);
});
test('Full Magic item: no Augmentation (capacity), Regal + Essences applicable, Exalted rejected by rarity', () => {
  const c = cov(MAGIC);
  assert.equal(find(c, 'Orb of Augmentation').bucket, 'capacity'); assert.equal(find(c, 'Regal Orb').bucket, 'applicable');
  assert.equal(find(c, 'Exalted Orb').bucket, 'rarity'); assert.ok(c.buckets.applicable.some(r => r.method.kind === 'essence'));
  assert.equal(find(c, 'Greater Essence of Thawing').bucket, 'group', 'Cold Resistance already present');
});
test('Full Rare 6/6: Exalted rejected for capacity; Chaos, Annulment, Fracturing, Forgemark applicable; Greater Exaltation needs two slots', () => {
  const c = cov(FULL);
  assert.equal(find(c, 'Exalted Orb').bucket, 'capacity'); assert.equal(find(c, 'Omen of Greater Exaltation').bucket, 'capacity');
  for (const n of ['Chaos Orb', 'Orb of Annulment', 'Fracturing Orb', 'Incurable Hide']) assert.equal(find(c, n).bucket, 'applicable', n);
  assert.equal(find(c, 'Sanguine Iron').bucket, 'class'); assert.equal(find(c, 'Preserved Jawbone').bucket, 'class'); assert.equal(find(c, 'Gnawed Rib').bucket, 'itemLevel');
});
test('Divine Orb is applicable only as optional; Vaal Orb and property methods are never recommended', () => {
  const c = cov(FULL);
  assert.ok(/Необязательно/.test(find(c, 'Divine Orb').reason));
  assert.equal(find(c, 'Vaal Orb').bucket, 'unknown');
});
test('Imported data: PoE1 leftovers and non-crafting Omens are excluded with a reason', () => {
  if (!Data.SNAPSHOT) return;
  const c = cov(FULL);
  assert.equal(find(c, 'Chromatic Orb').bucket, 'patch'); assert.equal(find(c, 'Exalted Shard').bucket, 'patch');
  assert.equal(find(c, 'Omen of Resurgence').bucket, 'patch'); assert.equal(find(c, 'Orb of Chance').bucket, 'patch');
  const essUnknown = c.buckets.unknown.filter(r => r.method.kind === 'essence');
  assert.ok(essUnknown.every(r => r.reason.length > 10), 'Essences without a usable outcome are listed with a reason, not dropped');
  if (Data.SNAPSHOT.essences) assert.ok(essUnknown.some(r => /Infinite/.test(r.method.name)), 'Essence of the Infinite (choice of three attributes) is not guessed');
  assert.equal(Data.SNAPSHOT.currencies.filter(x => x.kind === 'essence').length, c.kinds.essence.total, 'every imported Essence is in the registry');
});
test('Desecration rejected when a Desecrated mod already exists; Corrupted blocks every affix method', () => {
  const des = Parser.parse(H('Rare') + '{ Desecrated Suffix Modifier "of the Ice" (Tier: 2) — Elemental, Cold, Resistance }\n+37% to Cold Resistance\n30% increased Movement Speed');
  assert.equal(find(Methods.coverage(des), 'Preserved Rib').bucket, 'flags');
  const cor = Parser.parse(FULL + '\n--------\nCorrupted');
  const c = Methods.coverage(cor);
  assert.equal(c.counts.applicable, 0, c.buckets.applicable.map(r => r.method.name).join(','));
});
test('Imported PoE2DB Essence outcomes: Body on Boots is Life, Hysteria on Boots is Movement Speed, every record traceable', () => {
  if (!Data.SNAPSHOT || !Data.SNAPSHOT.essences) return;
  const body = Data.ESSENCES.find(e => e.name === 'Essence of the Body' && e.byClass.Boots);
  assert.deepEqual(body.byClass.Boots, [80, 99]); assert.equal(body.side, 'Prefix'); assert.equal(body.family, 'life_flat');
  const hy = Data.ESSENCES.find(e => e.name === 'Essence of Hysteria' && e.byClass.Boots);
  assert.equal(hy.on, 'Rare'); assert.equal(hy.family, 'movement_speed');
  for (const e of Data.ESSENCES.filter(x => x.source === 'poe2db_essence_page')) { assert.ok(e.provenance.page.startsWith('https://poe2db.tw/us/')); assert.ok(Object.values(e.provenance.modIds).every(Boolean)); assert.ok(['Prefix', 'Suffix'].includes(e.side)); }
  const ids = Data.ESSENCES.map(e => e.id); assert.equal(new Set(ids).size, ids.length, 'unique ids');
});
test('Essence-only modifier is rolled from its own text (not from the base pool)', () => {
  if (!Data.SNAPSHOT || !Data.SNAPSHOT.essences) return;
  const e = Data.ESSENCES.find(x => x.essenceOnly && x.on === 'Magic' && x.byClass.Boots);
  if (!e) return;
  const it = Parser.parse(MAGIC.replace('+37% to Cold Resistance', '+20 to Strength'));
  const r = globalThis.PCL.Emulator.apply(it, 'essence', { essence: e.id }, () => 0.5);
  assert.ok(r.ok, r.reason); const m = r.added[0]; assert.ok(m.crafted && !/#/.test(m.text) && m.values.length === (e.rangesByClass.Boots || []).length, m.text);
});
console.log('\n' + passed + '/' + (passed + failed) + ' method-registry tests passed');
process.exitCode = failed ? 1 : 0;
