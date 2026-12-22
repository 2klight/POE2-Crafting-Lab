// 7.0.3 — a dear orb waits for the item's price; the plan says from which item price it pays.
const assert = require('node:assert/strict'), path = require('node:path');
const real = !!process.env.PCL_SNAPSHOT; globalThis.PCL = {};
if (real) require(path.resolve(process.env.PCL_SNAPSHOT));
for (const m of ['data', 'knowledge', 'parser', 'state', 'catalyst', 'emulator', 'calc', 'omens', 'odds', 'quality', 'validator', 'engine', 'advisor', 'prices', 'profit']) require('../src/' + m + '.js');
const { Parser, Engine, Advisor } = globalThis.PCL;
let ok = 0, bad = 0;
const test = (n, f) => { try { f(); ok++; console.log('PASS ' + n); } catch (e) { bad++; console.log('FAIL ' + n + '\n     ' + e.message.split('\n').slice(0, 3).join('\n     ')); } };
// league prices of 2026-12-22, Chaos
const P = { exalted: 0.09, 'greater-exalted': 0.66, 'perfect-exalted': 60, regal: 0.07, 'greater-regal': 0.2, 'perfect-regal': 2.1, chaos: 1, 'greater-chaos': 2.9, 'perfect-chaos': 82, transmute: 0.02, augment: 0.02, 'greater-transmute': 0.07, 'perfect-transmute': 1.8, 'greater-augment': 0.05, 'perfect-augment': 5.3 };
const I = (mods, c = 'Boots', b = 'Faithful Leggings', l = 81) => Parser.parse(`Item Class: ${c}\nRarity: Rare\nTest\n${b}\n--------\nItem Level: ${l}\n--------\n${mods.join('\n')}`);
const MS = '30% increased Movement Speed', LF = '+125 to maximum Life', CD = '+37% to Cold Resistance', FR = '+39% to Fire Resistance', LT = '+36% to Lightning Resistance';
const ITEMS = [I([MS, LT, '+31 to Intelligence']), I([MS, LF, CD]), I([MS, CD, FR])];
if (real) ITEMS.push(I(['+119 to maximum Life', FR, '+35% to Lightning Resistance'], 'Rings', 'Sapphire Ring', 80), I(['96% increased Energy Shield', '+41% to Fire Resistance', '+35% to Cold Resistance'], 'Helmets', 'Ancestral Tiara', 82));
const ev = (it, v, prices = P) => Engine.evaluate(it, { optimizerMode: 'auto', prices, itemValueChaos: v });
const orbs = p => p.steps.filter(s => !s.optional && s.orb);
test('V703-1 item price unknown → no orb dearer than 5 Chaos in the Optimal and Safe plans', () => {
  let n = 0; for (const it of ITEMS) for (const k of ['optimal', 'safe']) for (const s of orbs(ev(it).strategies[k])) { n++; const c = s.orb.rows.find(r => r.id === s.orb.chosen); assert.ok(!(P[c.id] > 5), it.baseType + ' ' + k + ' ' + c.id); }
  assert.ok(n >= 3, 'steps seen: ' + n);
});
test('V703-2 the skipped orb states its price and the item price from which it pays; at that price the plan does take it', () => {
  let seen = 0;
  for (const it of ITEMS) { const an = ev(it), s = orbs(an.strategies.optimal)[0]; const r = s && s.orb.rows.find(x => x.why === 'value_unknown'); if (!r) continue; seen++;
    const text = Advisor.describeStep(s, an).orbWhy; assert.match(text, new RegExp(' ' + Math.round(P[r.id]) + ' Chaos')); assert.ok(!/undefined|NaN|null/.test(text), text);
    if (r.paysFrom === null) continue;
    const at = v => { const x = orbs(ev(it, v).strategies.optimal)[0].orb; return x.rows.find(y => y.id === r.id); };
    assert.equal(at(r.paysFrom * 1.02 + 1).usable, true, 'above ' + r.paysFrom); assert.equal(at(Math.max(0, r.paysFrom * 0.98 - 1)).why, 'too_expensive', 'below ' + r.paysFrom); }
  if (real) assert.ok(seen >= 1, 'no item with a skipped orb');
});
test('V703-3 cheap better orbs stay, a cheap market keeps Perfect, without prices nothing changes, High Investment may spend', () => {
  const cheap = Object.assign({}, P, { 'perfect-exalted': 3 });
  for (const it of ITEMS) { for (const s of orbs(ev(it, undefined, cheap).strategies.optimal)) assert.ok(!s.orb.rows.some(r => r.why === 'value_unknown' && cheap[r.id] <= 5));
    const none = Engine.evaluate(it, {}), auto = Engine.evaluate(it, { optimizerMode: 'auto', prices: null }); assert.deepEqual(orbs(auto.strategies.optimal).map(s => s.orb.chosen), orbs(none.strategies.optimal).map(s => s.orb.chosen));
    for (const s of orbs(ev(it).strategies.high)) assert.ok(!s.orb.rows.some(r => r.why === 'value_unknown')); }
});
console.log(`\nv703: ${ok} passed, ${bad} failed`); if (bad) process.exit(1);
