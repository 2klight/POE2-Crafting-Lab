// 6.0.0 — crafting for profit: grade of the start item, checkpoints, spending order, blocking weak mods, craft journal.
const assert = require('node:assert/strict'), path = require('path');
globalThis.PCL = {};
const snap = process.env.PCL_SNAPSHOT; let passed = 0, failed = 0, total = 0;
if (snap) require(path.resolve(snap));
for (const m of ['i18n-dict', 'i18n', 'data', 'knowledge', 'parser', 'state', 'catalyst', 'emulator', 'calc', 'omens', 'odds', 'quality', 'validator', 'engine', 'advisor', 'prices', 'pricecheck', 'profit', 'classvalue']) require('../src/' + m + '.js');
const { Parser, Engine, Profit, Quality } = PCL, LG = Profit.Ledger;
const test = (n, fn, real) => { if (real && !snap) return; total++; try { fn(); passed++; console.log('PASS ' + n); } catch (e) { failed++; console.log('FAIL ' + n + '\n     ' + String(e.message).split('\n').slice(0, 6).join('\n     ')); } };
const I = (c, r, b, m) => Parser.parse('Item Class: ' + c + '\nRarity: ' + r + '\nT\n' + b + '\n--------\nItem Level: 82\n--------\n' + m.join('\n'));
const ev = (it, o) => Engine.evaluate(it, Object.assign({ strategy: 'optimal' }, o));
const inv = it => Profit.invest(ev(it));
const B = 'Sandsworn Sandals';

test('V60-I-1 boots with 10% movement speed: D, do not invest (the weak key mod blocks a good one)', () => {
  const v = inv(I('Boots', 'Rare', B, ['10% increased Movement Speed', '+12% to Fire Resistance', '+15 to maximum Mana']));
  assert.equal(v.grade, 'D'); assert.equal(v.code, 'stop');
}, true);
test('V60-I-2 boots with T1 speed and T1 resistance: worth it; without any speed the grade drops', () => {
  const v = inv(I('Boots', 'Rare', B, ['35% increased Movement Speed', '+42% to Fire Resistance', '10 Life Regeneration per second']));
  assert.ok(v.grade === 'A' || v.grade === 'B'); assert.equal(v.code, 'invest');
  const w = inv(I('Boots', 'Rare', B, ['+42% to Fire Resistance', '+41% to Cold Resistance', '+41% to Lightning Resistance']));
  assert.notEqual(w.grade, 'A');
}, true);
test('V60-I-3 Magic base: a strong mod → craft on, a weak one → take a new white base', () => {
  assert.equal(inv(I('Two Hand Swords', 'Magic', 'Corroded Longsword', ['165% increased Physical Damage'])).code, 'invest');
  assert.equal(inv(I('Boots', 'Magic', B, ['10% increased Movement Speed'])).code, 'try'); // 7.9.0: the Augmentation costs next to nothing
  assert.equal(inv(I('Boots', 'Magic', B, ['10% increased Movement Speed', '+12 to Strength'])).code, 'stop');
}, true);
test('V60-I-4 the sword with physical, flat physical, +skills and speed: ready to sell, no push to spend more', () => {
  const v = inv(I('Two Hand Swords', 'Rare', 'Corroded Longsword', ['165% increased Physical Damage', 'Adds 40 to 65 Physical Damage', '+4 to Level of all Melee Skills', '20% increased Attack Speed']));
  assert.equal(v.code, 'enough'); assert.equal(v.grade, 'A');
}, true);
test('V60-C-1 checkpoint names concrete hits of the step\'s side; elemental lines are not a hit on a physical sword', () => {
  const an = ev(I('Two Hand Swords', 'Rare', 'Corroded Longsword', ['165% increased Physical Damage', '+4 to Level of all Melee Skills', '20% increased Attack Speed']));
  const cps = an.strategies.optimal.steps.map(s => [s, Profit.checkpoint(s, an)]).filter(x => x[1]);
  assert.ok(cps.length);
  for (const [s, c] of cps) { assert.ok(c.miss); for (const h of c.hits) { assert.ok(!/#/.test(h.line)); if (s.side && s.kind !== 'exalt') assert.equal(h.side, s.side); assert.ok(!/(Fire|Cold|Lightning) Damage/.test(h.line), h.line); } }
}, true);
test('V60-C-2 Spirit is the first hit of a Prefix Desecration on a robe', () => {
  const an = ev(I('Body Armours', 'Rare', 'Vile Robe', ['+80 to maximum Energy Shield', '+35% to Cold Resistance', '+20% to Fire Resistance']));
  const st = an.strategies.optimal.steps.find(s => s.kind === 'desecrate' && s.side === 'Prefix'); assert.ok(st);
  assert.ok(/Spirit/.test(Profit.checkpoint(st, an).hits[0].line));
}, true);
test('V60-C-3 a mod group already on the item is never listed as a hit', () => {
  const it = I('Two Hand Swords', 'Rare', 'Corroded Longsword', ['165% increased Physical Damage', 'Adds 40 to 65 Physical Damage', '17% increased Attack Speed']), an = Engine.evaluate(it, {});
  const have = new Set(it.mods.map(m => m.family));
  for (const p of Object.values(an.strategies)) for (const s of p.steps) for (const h of (Profit.checkpoint(s, an) || { hits: [] }).hits) assert.ok(!have.has(h.family), h.line);
}, true);
test('V60-Q-1 a weak attribute that blocks a missing target goes to the bench, after the open slots are filled (7.0.2)', () => {
  const an = ev(I('Wands', 'Rare', 'Attuned Wand', ['+4 to Level of all Spell Skills', '25% increased Cast Speed', '+20 to Intelligence']));
  const q = an.quality.find(x => /Intelligence/.test(an.item.mods[x.index].lines[0]));
  assert.equal(q.rec, 'REPLACE'); assert.ok(q.factors.blocksTarget.length);
  const k = an.strategies.optimal.steps.map(s => s.kind); assert.ok(k.indexOf('exalt') >= 0 && k.indexOf('exalt') < k.indexOf('forgemark'), k.join());
}, true);
test('V60-E-1 a mod of unknown side holds a slot: the plan never ends above 6 mods', () => {
  const an = ev(I('Boots', 'Rare', B, ['30% increased Movement Speed', '+30% to Fire Resistance', '+15 to maximum Mana', 'Some Unknown Line 7', 'Another Unknown Line 9']));
  if (an.strategies) for (const s of Object.values(an.strategies)) assert.ok(s.final.count <= 6, s.final.count);
}, true);
test('V60-E-2 equal price: the route that risks less money before its random steps wins', () => {
  const step = (kind, id, random) => ({ kind, random, components: [{ id, qty: 1, type: 'currency' }], odds: { targets: 1 } });
  const P = { cheap: 1, dear: 50 }, m = steps => ({ metrics: Engine.routeMetrics({ steps, reachesFull: true, plannedTargets: 2 }, P) });
  const good = m([step('exalt', 'cheap', true), step('essence_rare', 'dear', false)]), bad = m([step('essence_rare', 'dear', false), step('exalt', 'cheap', true)]);
  assert.equal(good.metrics.exposure, 1); assert.equal(bad.metrics.exposure, 51); assert.ok(Engine.compareRoutes(good, bad) < 0);
});
test('V60-O-1 profit mode: an item worth a lot takes the better orb, a cheap one the plain orb', () => {
  const it = I('Boots', 'Rare', B, ['35% increased Movement Speed', '+42% to Fire Resistance', '+41% to Cold Resistance']);
  const P = { exalted: 0.08, 'greater-exalted': 0.4, 'perfect-exalted': 4 };
  const orb = v => ev(it, { optimizerMode: 'auto', prices: P, itemValueChaos: v }).strategies.optimal.steps.filter(s => s.kind === 'exalt').flatMap(s => s.components).filter(c => /exalted$/.test(c.id)).map(c => c.id)[0];
  assert.equal(orb(0.1), 'exalted'); assert.equal(orb(500), 'perfect-exalted'); assert.equal(orb(undefined), 'perfect-exalted', 'unknown value → the quality gate decides');
}, true);
test('V60-M-1 economics: a missing price stays unknown, never 0; cap, profit and passes from measured prices', () => {
  const cost = { complete: true, marketValue: 10, steps: [{ n: 1, cost: 4, known: 4 }, { n: 2, cost: 6, known: 6 }] };
  const e = Profit.economics({ cost, now: 20, target: 60 }); assert.equal(e.cap, 40); assert.equal(e.profit, 30); assert.equal(e.passes, 4); assert.deepEqual(e.steps.map(s => s.total), [4, 10]);
  const u = Profit.economics({ cost, now: null, target: 60 }); assert.equal(u.profit, null); assert.equal(u.cap, null);
  assert.equal(Profit.economics({ cost: { complete: false, marketValue: 4, steps: [] }, now: 1, target: 9 }).profit, null);
});
test('V60-L-1 journal: cost and hits recorded, sale → profit, scrapped → loss, open crafts are not profit', () => {
  const mem = {}, st = { getItem: k => mem[k] || null, setItem: (k, v) => { mem[k] = v; } };
  let d = LG.load(st);
  LG.record(d, { id: 'a', name: 'A', cls: 'Boots', kind: 'exalt', cost: 5, random: true, hit: true }); LG.record(d, { id: 'a', kind: 'reveal', cost: null, random: true, hit: false });
  LG.record(d, { id: 'b', name: 'B', cls: 'Rings', kind: 'exalt', cost: 7, random: true, hit: false }); LG.record(d, { id: 'c', name: 'C', cls: 'Belts', kind: 'essence', cost: 3 });
  LG.settle(d, 'a', { status: 'sold', sell: 50, buy: 10 }); LG.settle(d, 'b', { status: 'scrapped' }); LG.save(st, d); d = LG.load(st);
  const s = LG.summary(d); assert.equal(s.profit, 28); assert.equal(s.done, 2); assert.equal(s.open, 1); assert.equal(s.atWork, 3); assert.equal(s.wins, 1);
  assert.equal(d.crafts[0].unknown, 1); assert.deepEqual(s.hits.find(h => h.kind === 'exalt'), { kind: 'exalt', tries: 2, hits: 1, rate: 0.5 });
  assert.equal(LG.load({ getItem: () => '{broken' }).crafts.length, 0);
});
console.log(passed + '/' + total + ' v6.0 checks passed'); if (failed) process.exit(1);
