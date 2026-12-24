// 7.5.0 — Varric's Reforging Bench works once: the worst mods go there first and all together, a good roll only after a price check.
//   PCL_SNAPSHOT=./src/data-snapshot.js node tests/v75.test.cjs
const assert = require('node:assert/strict'), path = require('node:path');
const real = !!process.env.PCL_SNAPSHOT; globalThis.PCL = {}; if (real) require(path.resolve(process.env.PCL_SNAPSHOT));
for (const m of ['data', 'knowledge', 'parser', 'state', 'catalyst', 'emulator', 'calc', 'omens', 'odds', 'bench', 'quality', 'validator', 'engine', 'advisor', 'prices', 'pricecheck', 'valuation', 'swaptest', 'profit', 'tools']) require('../src/' + m + '.js');
const { Parser, Engine, Advisor, Bench, SwapTest, Quality } = globalThis.PCL;
let ok = 0, bad = 0, skip = 0;
const test = (n, f) => { if (!real) { skip++; return; } try { f(); ok++; console.log('PASS ' + n); } catch (e) { bad++; console.log('FAIL ' + n + '\n     ' + e.message.split('\n').slice(0, 4).join('\n     ')); } };
const I = (c, b, l, mods) => Parser.parse(`Item Class: ${c}\nRarity: Rare\nTest\n${b}\n--------\nItem Level: ${l}\n--------\n${mods.join('\n')}`);
const boots = mods => I('Boots', 'Faithful Leggings', 81, mods), MS = '30% increased Movement Speed', LIFE = '+125 to maximum Life', CD = '+38% to Cold Resistance', LT = '+36% to Lightning Resistance';
const steps = (it, o) => Engine.evaluate(it, o || {}).strategies.optimal.steps, marks = st => st.filter(s => s.kind === 'forgemark');
const line = (it, s) => it.mods[s.removes.index].lines.join(' / ');

test('V75-1 player report: +12% Fire Resistance is marked, the T1 Intelligence stays as a question for the trade', () => {
  const it = boots([MS, LIFE, '+45 to maximum Mana', '+12% to Fire Resistance', CD, '+31 to Intelligence']), st = steps(it), m = marks(st);
  assert.deepEqual(m.filter(s => !s.optional).map(s => line(it, s)), ['+45 to maximum Mana', '+12% to Fire Resistance']);
  const ask = m.filter(s => s.optional); assert.deepEqual(ask.map(s => line(it, s)), ['+31 to Intelligence']); assert.ok(ask[0].ask);
  assert.ok(st.findIndex(s => s.kind === 'reforge') > st.indexOf(ask[0]), 'the decision comes before the only Reforging');
  const an = Engine.evaluate(it), d = Advisor.describeStep(an.strategies.optimal.steps.find(s => s.ask), an); assert.match(d.action, /Сравнить цены/);
  assert.ok(SwapTest.candidates(an).some(c => /Intelligence/.test(c.line)));
});
test('V75-2 every bad mod goes to the one Reforging, not only as many as targets lack a slot', () => {
  const it = boots([MS, '+25 to maximum Life', '+45 to maximum Mana', '+12% to Fire Resistance', CD, LT]), st = steps(it);
  assert.deepEqual(marks(st).map(s => line(it, s)).sort(), ['+12% to Fire Resistance', '+25 to maximum Life', '+45 to maximum Mana']); assert.equal(st.filter(s => s.kind === 'reforge').length, 1);
});
test('V75-3 worst first; a good roll is never marked for its category', () => {
  const it = I('Helmets', 'Ancestral Tiara', 82, ['96% increased Energy Shield', '+20 to maximum Mana', '+31 to maximum Energy Shield', '+41% to Fire Resistance', '+9% to Lightning Resistance', '+33 to Intelligence']), m = marks(steps(it)).filter(s => !s.optional), v = m.map(s => s.bench.value);
  assert.ok(m.length >= 2); assert.deepEqual(v, v.slice().sort((a, b) => a - b)); assert.ok(!m.some(s => /96%|\+41%/.test(line(it, s))));
});
test('V75-4 after the bench nothing is removed with Omens: a mod left out was left on purpose', () => {
  for (const mods of [[MS, LIFE, '+45 to maximum Mana', '+12% to Fire Resistance', CD, '+31 to Intelligence'], [MS, LIFE, '+45 to maximum Mana', CD, LT, '+31 to Intelligence']]) for (const k of ['optimal', 'high']) {
    const st = Engine.evaluate(boots(mods)).strategies[k].steps, i = st.findIndex(s => s.kind === 'reforge'); assert.ok(i > 0, k); assert.ok(!st.slice(i + 1).some(s => s.removes || s.kind === 'replace_options'), k + ' ' + st.map(s => s.kind));
  }
});
test('V75-5 the trade decides: replace → a mandatory mark, keep → no mark at all', () => {
  const it = boots([MS, LIFE, '+45 to maximum Mana', '+12% to Fire Resistance', CD, '+31 to Intelligence']), run = code => marks(steps(it, { market: { 5: { code, text: 'x' } } })).find(s => s.removes.index === 5);
  assert.ok(run('replace') && !run('replace').optional); assert.equal(run('keep'), undefined);
});
test('V75-6 a pending mark: the other bad mods join it before the bench', () => {
  const it = boots([MS, LIFE, 'Greater Forgemark', '+12% to Fire Resistance', CD, LT]), st = steps(it).filter(s => !s.optional);
  assert.deepEqual(st.map(s => s.kind).slice(0, 2), ['forgemark', 'reforge']); assert.equal(line(it, st[0]), '+12% to Fire Resistance');
});
test('V75-7 a finished item is left alone; a player’s KEEP and a Fractured mod win over the estimate', () => {
  assert.equal(marks(steps(boots([MS, LIFE, '66% increased Armour and Energy Shield', '+39% to Fire Resistance', CD, LT]))).length, 0);
  const it = boots([MS, LIFE, '+45 to maximum Mana', '+12% to Fire Resistance', CD, LT]); assert.ok(!marks(steps(it, { labels: { 3: 'KEEP' } })).some(s => s.removes.index === 3));
  const fr = boots([MS + ' (fractured)', LIFE, '+45 to maximum Mana', '+12% to Fire Resistance', CD, LT]), a = Engine.evaluate(fr); assert.equal(marks(a.strategies.optimal.steps).length, 0); assert.ok(!a.quality.some(q => q.factors.weakRoll));
});
test('V75-8 the scale: value grows with the roll, a random mod lies between junk and a top roll', () => {
  const an = Engine.evaluate(boots([MS, LIFE, '+45 to maximum Mana', '+12% to Fire Resistance', CD, LT])), b = re => an.quality.find(q => re.test(an.item.mods[q.index].lines[0])).factors.bench;
  assert.ok(b(/Cold/).value > 60 && b(/Fire/).value < 20); assert.ok(b(/Fire/).expected > b(/Fire/).value && b(/Cold/).expected < b(/Cold/).value); assert.ok(b(/Fire/).better > 0 && b(/Fire/).better < 1);
  assert.ok(!Bench.pays(b(/Cold/)));
});
console.log('\n' + ok + '/' + (ok + bad) + ' v7.5 checks passed' + (skip ? ' (' + skip + ' need the imported snapshot)' : '')); process.exit(bad ? 1 : 0);
