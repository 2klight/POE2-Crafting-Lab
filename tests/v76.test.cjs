// 7.6.0 — a dear material is spent only on an item that carries it; Astrid's Creativity is recognised; patch 1.0.1 values.
//   PCL_SNAPSHOT=./src/data-snapshot.js node tests/v76.test.cjs
const assert = require('node:assert/strict'), path = require('node:path');
const real = !!process.env.PCL_SNAPSHOT; globalThis.PCL = {}; if (real) require(path.resolve(process.env.PCL_SNAPSHOT));
for (const m of ['data', 'knowledge', 'parser', 'state', 'catalyst', 'emulator', 'calc', 'omens', 'odds', 'bench', 'quality', 'validator', 'engine', 'advisor', 'prices', 'pricecheck', 'valuation', 'swaptest', 'profit', 'tools']) require('../src/' + m + '.js');
const { Parser, Engine, Advisor, Profit, Data, Odds } = globalThis.PCL;
let ok = 0, bad = 0, skip = 0;
const test = (n, f) => { if (!real) { skip++; return; } try { f(); ok++; console.log('PASS ' + n); } catch (e) { bad++; console.log('FAIL ' + n + '\n     ' + e.message.split('\n').slice(0, 4).join('\n     ')); } };
const I = (c, b, l, mods, extra) => Parser.parse(`Item Class: ${c}\nRarity: Rare\nTest\n${b}\n--------\nItem Level: ${l}\n--------\n${extra ? extra + '\n--------\n' : ''}${mods.join('\n')}`);
// league prices of 2026-12-24, Chaos
const P = { exalted: 0.08, 'greater-exalted': 0.5, 'perfect-exalted': 60, chaos: 1, divine: 24, 'incurable-hide': 6.9, 'sanguine-iron': 18, 'auric-gold': 15, 'preserved-collarbone': 3.5, 'preserved-jawbone': 0.5, 'preserved-rib': 0.5, astrid_s_creativity: 38, 'omen-greater-exaltation': 0.8, 'essence-abrasion-greater': 0.4 };
const plan = (it, v, k = 'optimal', prices = P) => Engine.evaluate(it, { optimizerMode: 'auto', prices, itemValueChaos: v }).strategies[k];
const marks = p => p.steps.filter(s => s.kind === 'forgemark');
const junkBoots = () => I('Boots', 'Faithful Leggings', 81, ['30% increased Movement Speed', '+25 to maximum Life', '+45 to maximum Mana', '+12% to Fire Resistance', '+38% to Cold Resistance', '+14 to Intelligence']);
const cls2h = () => Object.values(Data.ITEM_BASES).filter(b => b.item_class === 'Two Hand Swords').pop().name;

test('V76-1 the rune "Can have 1 additional Crafted Modifier" is recognised: the plan never asks for it twice', () => {
  const b = cls2h(), mods = ['+500 to Accuracy Rating', '20% increased Attack Speed', 'Adds 40 to 70 Physical Damage (crafted)'];
  const plain = I('Two Hand Swords', b, 82, mods), rune = I('Two Hand Swords', b, 82, mods, 'Can have 1 additional Crafted Modifier (rune)');
  assert.ok(!plain.astrid); assert.equal(rune.astrid, true);
  for (const k of ['optimal', 'high']) assert.ok(!Engine.evaluate(rune).strategies[k].steps.some(s => s.kind === 'astrid'), k);
});
test('V76-2 a cheap item: nothing dear is marked by itself; the marks stay as an option with the price they pay from', () => {
  for (const v of [undefined, 6]) {
    const p = plan(junkBoots(), v), m = marks(p); assert.ok(m.length >= 2, 'offered'); assert.ok(m.every(s => s.optional && s.dear), 'all optional'); assert.ok(!p.steps.some(s => s.kind === 'reforge' && !s.optional));
    const an = Engine.evaluate(junkBoots(), { optimizerMode: 'auto', prices: P, itemValueChaos: v }), d = Advisor.describeStep(m[0], an); assert.match(d.reason, /≈ 6\.9 Chaos/); assert.match(d.reason, /≈ 14 Chaos/); assert.ok(!/undefined|NaN|null/.test(d.title + d.action + d.reason));
    assert.match(d.reason, v === undefined ? /неизвестна/ : /продать как есть/);
  }
});
test('V76-2b the headline asks for the price first, and says "sell" once the price is known to be low', () => {
  const inv = v => Profit.invest(Engine.evaluate(junkBoots(), { optimizerMode: 'auto', prices: P, itemValueChaos: v }));
  const a = inv(undefined); assert.ok(['price', 'stop'].includes(a.code), a.code); if (a.code === 'price') assert.match(a.action, /28 Chaos.*14 Chaos/); assert.ok(['sell', 'stop'].includes(inv(6).code)); assert.ok(!/undefined|NaN/.test(a.title + a.action));
});
test('V76-3 the item carries the mark, prices are unknown, or the player chose High Investment: the bench works as before', () => {
  for (const p of [plan(junkBoots(), 40), Engine.evaluate(junkBoots()).strategies.optimal, plan(junkBoots(), undefined, 'high')]) { assert.ok(marks(p).filter(s => !s.optional).length >= 2); assert.ok(p.steps.some(s => s.kind === 'reforge')); }
  const cheap = Object.assign({}, P, { 'incurable-hide': 1 }); assert.ok(marks(plan(junkBoots(), undefined, 'optimal', cheap)).some(s => !s.optional), 'a cheap mark is not questioned');
});
test('V76-4 Astrid\'s Creativity only for a weapon that carries it; otherwise the plan says from which price', () => {
  const it = I('Two Hand Swords', cls2h(), 82, ['+500 to Accuracy Rating', '20% increased Attack Speed', 'Adds 40 to 70 Physical Damage (crafted)']);
  const poor = plan(it, 5), rich = plan(it, 400); assert.ok(!poor.steps.some(s => s.kind === 'astrid'));
  const n = poor.notes.find(x => x.code === 'astrid_price'); assert.ok(n && /114 Chaos/.test(n.text), n && n.text);
  if (Engine.evaluate(it).strategies.optimal.steps.some(s => s.kind === 'astrid')) assert.ok(rich.steps.some(s => s.kind === 'astrid'));
});
test('V76-5 patch 1.0.1: new tiers on rings and amulets, old rolls keep their tier, the odds follow', () => {
  const t = (c, b, m) => I(c, b, 82, [m]).mods[0].tier;
  assert.deepEqual(['28% increased Fire Damage', '19% increased Cold Damage', '15% increased Chaos Damage', '9% increased Fire Damage'].map(m => t('Rings', 'Sapphire Ring', m)), [3, 4, 5, 6]);
  assert.deepEqual(['47% increased Spell Damage', '41% increased Spell Damage', '34% increased Spell Damage', '10% increased Spell Damage'].map(m => t('Amulets', 'Gold Amulet', m)), [1, 2, 3, 6]);
  const f = id => Data.pool(Data.ITEM_BASES['Sapphire Ring'].pool).families.find(x => x.text.join() === id);
  assert.equal(f('#% increased Fire Damage').rate, 1.5); assert.equal(f('#% increased Cast Speed').rate, 1.25); assert.equal(Odds.weight(f('# Life Regeneration per second'), 0, 'Rings')[0], 160);
});
test('V76-6 marks on both sides: the chance counts both draws', () => {
  const an = Engine.evaluate(junkBoots()), r = an.strategies.optimal.steps.find(s => s.kind === 'reforge'); assert.equal(new Set(r.marks.map(m => m.side)).size, 2);
  const both = Profit.checkpoint(r, an), one = Profit.checkpoint(Object.assign({}, r, { marks: r.marks.filter(m => m.side === 'Suffix') }), an);
  assert.ok(both && both.chance && both.hits.length > one.hits.length); assert.ok(both.chance.hi >= one.chance.hi && both.chance.hi < 1);
});
test('V76-7 a Collarbone is not spent on a cheap ring; a good ring still gets it', () => {
  const ring = I('Rings', 'Sapphire Ring', 82, ['+110 to maximum Life', '+38% to Fire Resistance', '+36% to Lightning Resistance']);
  assert.ok(!plan(ring, 3).steps.some(s => s.kind === 'desecrate')); assert.ok(plan(ring, 200).steps.some(s => s.kind === 'desecrate')); assert.ok(Engine.evaluate(ring).strategies.optimal.steps.some(s => s.kind === 'desecrate'));
});
console.log(`\n${ok}/${ok + bad} v7.6 checks passed${skip ? ' (' + skip + ' need the imported snapshot)' : ''}`); if (bad) process.exit(1);
