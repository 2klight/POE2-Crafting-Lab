// 6.1.1 — armour: Prefixes stay for defence (user report: Essence of the Body closed a Prefix).
const assert = require('node:assert/strict'), path = require('path');
globalThis.PCL = {};
const snap = process.env.PCL_SNAPSHOT; let passed = 0, failed = 0, total = 0;
if (snap) require(path.resolve(snap));
for (const m of ['i18n-dict', 'i18n', 'data', 'knowledge', 'parser', 'state', 'catalyst', 'emulator', 'calc', 'omens', 'odds', 'quality', 'validator', 'engine', 'advisor', 'prices', 'pricecheck', 'valuation', 'profit', 'classvalue', 'guides']) require('../src/' + m + '.js');
const { Parser, Engine, Profit, Quality } = PCL, LG = Profit.Ledger;
const test = (n, fn, real) => { if (real && !snap) return; total++; try { fn(); passed++; console.log('PASS ' + n); } catch (e) { failed++; console.log('FAIL ' + n + '\n     ' + String(e.message).split('\n').slice(0, 6).join('\n     ')); } };
const I = (c, r, b, m) => Parser.parse('Item Class: ' + c + '\nRarity: ' + r + '\nT\n' + b + '\n--------\nItem Level: 82\n--------\n' + m.join('\n'));
const ev = (it, o) => Engine.evaluate(it, Object.assign({ strategy: 'optimal' }, o));
const inv = it => Profit.invest(ev(it));
const { Odds, Data, Guides } = PCL, B = 'Sandsworn Sandals';
const near = (a, b, m) => assert.ok(Math.abs(a - b) < 1e-9, m || a + ' ≠ ' + b);

const M = (c, b, m) => Parser.parse('Item Class: ' + c + '\nRarity: Magic\n' + b + '\n--------\nItem Level: 82\n--------\n' + m.join('\n'));
const essence = an => Object.values(an.strategies).map(s => s.steps.find(x => x.kind === 'essence')).filter(Boolean).map(s => s.essence);
const cats = (an, sd) => an.target[sd].map(t => t.category).join(',');

test('V611-E-1 no Essence of the Body on any armour base type; Prefixes stay open; belts and the Life purpose are unchanged', () => {
  const cases = [['Body Armours', 'Vile Robe', '105% increased Energy Shield'], ['Body Armours', 'Slipstrike Vest', '105% increased Evasion Rating'], ['Body Armours', 'Warlord Cuirass', '105% increased Armour'], ['Body Armours', 'Sleek Jacket', '105% increased Evasion and Energy Shield'],
    ['Gloves', 'Massive Mitts', '95% increased Armour'], ['Boots', 'Drakeskin Boots', '35% increased Movement Speed'], ['Boots', 'Sekhema Sandals', '35% increased Movement Speed'], ['Helmets', 'Freebooter Cap', '95% increased Evasion Rating']];
  for (const [c, b, m] of cases) { const e = essence(ev(M(c, b, [m, '+42% to Fire Resistance']))); assert.ok(e.length, b); for (const x of e) { assert.equal(x.side, 'Suffix', b + ' ' + x.name); assert.match(x.category, /^(res_|rarity)/, b); /* 6.2.0: T1 Rarity on helmets */ } }
  assert.ok(essence(ev(M('Belts', 'Heavy Belt', ['+42% to Fire Resistance']))).every(x => /^res_/.test(x.category))); // 6.2.0: belts too — see V62-E-1
  assert.ok(essence(ev(M('Body Armours', 'Slipstrike Vest', ['105% increased Evasion Rating', '+42% to Fire Resistance']), { purpose: 'life' })).every(x => x.category === 'life'));
}, true);
test('V611-T-1 targets: three defence Prefixes on a body armour and on an Energy Shield base; Life keeps one random slot elsewhere', () => {
  assert.equal(cats(ev(M('Body Armours', 'Slipstrike Vest', ['+42% to Fire Resistance'])), 'Prefix'), 'spirit,defence,defence'); // 6.2.1: Spirit is the dearest Prefix of a body armour
  assert.equal(cats(ev(M('Helmets', 'Ancestral Tiara', ['+42% to Fire Resistance'])), 'Prefix'), 'defence,defence,defence');
  assert.equal(cats(ev(M('Helmets', 'Freebooter Cap', ['+42% to Fire Resistance'])), 'Prefix'), 'defence,defence,life');
  assert.equal(cats(ev(M('Boots', 'Sekhema Sandals', ['+42% to Fire Resistance'])), 'Prefix'), 'speed,defence,defence');
}, true);
test('V611-P-1 defence ceiling: computed from the base and its own tiers; Life in place of a defence Prefix costs over 20%', () => {
  const p = Profit.defencePotential(ev(M('Body Armours', 'Vile Robe', ['+42% to Cold Resistance']))); assert.equal(p.slots, 3);
  near(Math.round(p.full), Math.round((171 + 93.5 + 28) * (1 + 1.055 + 0.405) * 1.2)); assert.ok(p.loss > 0.2 && p.loss < 0.3, String(p.loss));
  assert.equal(Profit.defencePotential(ev(M('Belts', 'Heavy Belt', ['+42% to Cold Resistance']))), null);
  const d = Data.defenceOf({ energy_shield: { min: 100, max: 100 } }, ['+50 to maximum Energy Shield', '100% increased Energy Shield', '+40 to maximum Life', '+40% to Cold Resistance', '10% increased Rarity of Items found']);
  near(d.es, 360);
}, true);
test('V611-L-1 Life on armour: a middle roll that blocks defence is replaced, a T1 roll is not removed, an Energy Shield Magic base with Life is a cheap restart', () => {
  const rec = l => ev(I('Body Armours', 'Rare', 'Slipstrike Vest', ['105% increased Evasion Rating', '+42% to Cold Resistance', l])).quality.find(q => q.index === 2);
  assert.equal(rec('+130 to maximum Life').rec, 'REPLACE'); assert.notEqual(rec('+240 to maximum Life').rec, 'REPLACE');
  const v = inv(M('Body Armours', 'Vile Robe', ['+230 to maximum Life', '+42% to Cold Resistance'])); assert.equal(v.code, 'cheap'); assert.match(v.title, /Life/);
}, true);
test('V611-M-1 the finished armour is searched by its total defence, never left without a price because of three defence slots', () => {
  const an = ev(I('Body Armours', 'Rare', 'Vile Robe', ['105% increased Energy Shield', '+42% to Cold Resistance'])), t = PCL.Valuation.targetItem(an);
  assert.equal(t.unresolved.length, 0); assert.ok(!t.groups.some(g => g.category === 'defence')); assert.equal(t.quality, 20);
  const es = PCL.PriceCheck.equipmentOf(t, 'Body Armours').es, max = Profit.defencePotential(an).full; assert.ok(es > max * 0.7 && es <= max * 1.02, es + ' of ' + max);
}, true);
test('V611-C-1 hits on a body armour: defence, resistances and Spirit from T3 — no flat Life', () => {
  const an = ev(M('Body Armours', 'Vile Robe', ['105% increased Energy Shield', '+42% to Cold Resistance'])); let spirit = 0;
  for (const s of an.strategies.optimal.steps) { const c = Profit.checkpoint(s, an); if (!c) continue; assert.ok(!c.hits.some(h => /^\+\d+ to maximum Life$/.test(h.line)), s.kind); for (const h of c.hits) if (h.category === 'spirit') { spirit++; assert.ok(h.tier <= 3); } }
  assert.ok(spirit);
}, true);
test('V611-G-1 the body armour guide is listed with its source', () => { const g = Guides.GUIDES.find(x => x.id === 'gf-body-armour'); assert.ok(g && g.steps.length === 4 && /^https:/.test(g.url)); });

console.log(passed + '/' + total + ' v6.1.1 checks passed'); if (failed) process.exit(1);
