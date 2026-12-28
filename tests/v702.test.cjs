// 7.0.2 — one Reforging per item: the open slots are filled before Varric's Reforging Bench, every unwanted mod is marked together.
const assert = require('node:assert/strict'), path = require('node:path');
const real = !!process.env.PCL_SNAPSHOT; globalThis.PCL = {};
if (real) require(path.resolve(process.env.PCL_SNAPSHOT));
for (const m of ['data', 'knowledge', 'parser', 'state', 'catalyst', 'emulator', 'calc', 'omens', 'odds', 'quality', 'validator', 'engine', 'advisor', 'prices', 'pricecheck', 'valuation', 'profit', 'tools']) require('../src/' + m + '.js');
const { Parser, Engine, Profit, Advisor, Tools, Emulator, Calc, Knowledge } = globalThis.PCL;
let ok = 0, bad = 0;
const test = (n, f) => { try { f(); ok++; console.log('PASS ' + n); } catch (e) { bad++; console.log('FAIL ' + n + '\n     ' + e.message.split('\n').slice(0, 3).join('\n     ')); } };
const I = (mods, c = 'Boots', b = 'Faithful Leggings', l = 81) => Parser.parse(`Item Class: ${c}\nRarity: Rare\nTest\n${b}\n--------\nItem Level: ${l}\n--------\n${mods.join('\n')}`);
const MS = '30% increased Movement Speed', INT = '+12 to Intelligence', LT = '+36% to Lightning Resistance', CD = '+38% to Cold Resistance', FR = '+39% to Fire Resistance', LF = '+125 to maximum Life';
const ITEMS = [[MS, INT, LT], [MS, INT], [MS, LF, INT, LT], [MS, LF, INT, LT, FR], [MS, LF, '+95 to maximum Mana', CD, FR, '+14 to Strength']].map(m => I(m));
if (real) ITEMS.push(I(['140% increased Physical Damage', '+12 to Strength', '20% increased Attack Speed'], 'Two Hand Swords', 'Ultra Greatsword', 80), I([FR, '+12 to Dexterity', '+60 to maximum Life'], 'Rings', 'Sapphire Ring', 80), I(['96% increased Energy Shield', '+41% to Fire Resistance', INT], 'Helmets', 'Ancestral Tiara', 82));
const each = f => { for (const it of ITEMS) for (const fillAll of [true, false]) { const an = Engine.evaluate(it, { fillAll }); if (an.strategies) for (const k of ['optimal', 'safe', 'high']) f(an.strategies[k].steps.filter(s => !s.optional), it, k, an); } };

test('V702-1 the bench never runs while the item has open slots, in every strategy and both filling modes', () => {
  let seen = 0;
  each((st, it, k) => st.forEach((s, i) => { if (!['forgemark', 'reforge'].includes(s.kind)) return; seen++; assert.equal(s.before.count, 6, it.baseType + ' ' + k + ' ' + st.map(x => x.kind)); assert.ok(!st.slice(i + 1).some(x => ['exalt', 'desecrate', 'essence_rare', 'replace'].includes(x.kind)), 'nothing is added after the bench: ' + st.map(x => x.kind)); }));
  assert.ok(seen > 10);
});
test('V702-2 one Reforging per plan; the misses of the filling are marked with the old junk', () => {
  each(st => assert.ok(st.filter(s => s.kind === 'reforge').length <= 1));
  const an = Engine.evaluate(I([MS, LF, INT, LT, '+14 to Strength', '+22 to maximum Mana'])), st = an.strategies.optimal.steps.filter(s => !s.optional);
  assert.ok(st.filter(s => s.kind === 'forgemark').length >= 2, st.map(s => s.kind).join()); assert.equal(st.filter(s => s.kind === 'reforge').length, 1);
  const a2 = Engine.evaluate(ITEMS[0]), f = a2.strategies.optimal.steps.find(s => s.kind === 'forgemark'); assert.match(Advisor.describeStep(f, a2).action, /перековка одна/);
});
// 8.0.0: a bone on an OPEN slot only adds (Knowledge forgemark.pending_risk), so it may fill a slot too; on a full item it would remove a random mod.
test('V702-3 a mark that is already on the item: the slots are filled first, only with steps that never remove a mod', () => {
  const adds = s => ['exalt', 'forgemark', 'reveal'].includes(s.kind) || (s.kind === 'desecrate' && s.mode === 'open' && s.before.count < s.before.max && !s.removes && !s.atRisk.length);
  const it = I([MS, 'Greater Forgemark', CD]); assert.equal(it.forge.forgemarks.length, 1);
  for (const fillAll of [true, false]) { const an = Engine.evaluate(it, { fillAll }); for (const k of ['optimal', 'safe', 'high']) { const st = an.strategies[k].steps.filter(s => !s.optional), r = st.findIndex(s => s.kind === 'reforge'); assert.ok(r > 0, k); assert.equal(st[r].before.count, 6); assert.ok(st.slice(0, r).every(adds), k + ' ' + st.map(s => s.kind)); } }
  const full = Engine.evaluate(I([MS, LF, 'Greater Forgemark', CD, FR, LT])); assert.equal(full.strategies.optimal.steps[0].kind, 'reforge');
});
test('V702-4 the advice after a miss does not send an unfinished item to the bench', () => {
  let n = 0; each((st, it, k, an) => { for (const s of st) { const c = Profit.checkpoint(s, an); if (!c || !['exalt', 'essence_rare'].includes(s.kind)) continue; if (s.after.count < s.after.max) { n++; assert.ok(!/Forgemark|уберите его через/.test(c.miss), c.miss); } } });
  if (real) assert.ok(n > 0); assert.equal(Knowledge.rule ? !!Knowledge.rule('forgemark.fill_first') : true, true);
});
test('V702-5 the emulator can run the whole plan: every step is legal and the bench gets a full item', () => {
  for (const it0 of ITEMS) for (let seed = 1; seed <= 6; seed++) { let it = it0; const r = Emulator.rng(seed); for (let n = 0; n < 14; n++) { const an = Engine.evaluate(it), s = an.strategies && an.strategies.optimal.steps.find(x => !x.optional), a = s && (Calc.routeFromPlan({ steps: [s] }, an).steps[0] || {}).action; if (!a) break; if (a.op === 'reforge' || (a.op === 'forgemark' && !s.freesBone)) assert.equal(it.mods.length, 6); const res = Emulator.apply(it, a.op, a.params, r); assert.ok(res.ok || res.noHandler, s.kind + ': ' + res.reason); if (!res.ok) break; it = res.item; } }
});
test('V702-6 the What-If route with a Forgemark fills the open slots first', () => {
  const an = Engine.evaluate(ITEMS[0]), r = Tools.presetRoutes(ITEMS[0], an).find(x => /Reforging/.test(x.name)); assert.ok(r); assert.equal(r.steps[0].op, 'exalt'); assert.equal(r.steps[r.steps.length - 1].op, 'reforge');
});
console.log('\n' + ok + '/' + (ok + bad) + ' v7.0.2 checks passed'); process.exit(bad ? 1 : 0);
