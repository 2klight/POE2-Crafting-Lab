// 7.1.0 — Catalysts on rings and amulets: how many, what they cost, when they steer an Exalted Orb.
const assert = require('node:assert/strict'), path = require('node:path');
const real = !!process.env.PCL_SNAPSHOT; globalThis.PCL = {};
if (real) require(path.resolve(process.env.PCL_SNAPSHOT));
for (const m of ['data', 'knowledge', 'parser', 'state', 'catalyst', 'emulator', 'calc', 'omens', 'odds', 'quality', 'validator', 'engine', 'advisor', 'prices', 'profit', 'optimizer', 'tools']) require('../src/' + m + '.js');
const { Parser, Engine, Advisor, Catalyst: C, Knowledge: K, Emulator, Odds, Profit, Tools, Calc } = globalThis.PCL;
let ok = 0, bad = 0, skip = 0;
const test = (n, f, needReal) => { if (needReal && !real) { skip++; return; } try { f(); ok++; console.log('PASS ' + n); } catch (e) { bad++; console.log('FAIL ' + n + '\n     ' + e.message.split('\n').slice(0, 4).join('\n     ')); } };
// league prices of 2026-12-22, Chaos (1 Chaos = 10.9 Exalted)
const X = 10.9, P = { exalted: 1 / X, 'greater-exalted': 0.66, 'perfect-exalted': 60, chaos: 1, divine: 27.7, transmute: 0.02, augment: 0.02, regal: 0.07, 'greater-regal': 0.2, 'perfect-regal': 2.1, 'preserved-collarbone': 7.3,
  'omen-catalysing-exaltation': 24.5 / X, 'omen-dextral-exaltation': 12 / X, 'omen-sinistral-exaltation': 12 / X, 'omen-greater-exaltation': 6.6 / X, 'omen-dextral-necromancy': 1, 'omen-sinistral-necromancy': 1,
  'reaver-catalyst': 94.4 / X, 'sibilant-catalyst': 38.9 / X, 'xophs-catalyst': 26 / X, 'eshs-catalyst': 17.4 / X, 'tuls-catalyst': 16.6 / X, 'chayulas-catalyst': 14.4 / X, 'skittering-catalyst': 11.1 / X, 'necrotic-catalyst': 9.5 / X, 'adaptive-catalyst': 7.7 / X, 'flesh-catalyst': 5.9 / X, 'uul-netols-catalyst': 5.4 / X, 'carapace-catalyst': 3.4 / X, 'neural-catalyst': 3.3 / X };
const I = (mods, c = 'Rings', b = 'Sapphire Ring', r = 'Rare', q = '') => Parser.parse(`Item Class: ${c}\nRarity: ${r}\n${r === 'Rare' ? 'Test\n' : ''}${b}\n${q ? '--------\n' + q + '\n' : ''}--------\nItem Level: 80\n--------\n${mods.join('\n')}`);
const RES = ['+119 to maximum Life', '+39% to Fire Resistance', '+35% to Lightning Resistance'], AM = ['+3 to Level of all Spell Skills', '+45 to Spirit', '40% increased maximum Energy Shield'];
const LIST = real ? [I(RES), I(['Adds 13 to 23 Physical Damage to Attacks', 'Adds 16 to 28 Fire damage to Attacks', '+36% to Lightning Resistance'], 'Rings', 'Gold Ring'), I(AM, 'Amulets', 'Solar Amulet'), I(['+110 to maximum Life', '+35% to Cold Resistance'], 'Rings', 'Ruby Ring', 'Magic'), I(['+36% to Cold Resistance', '+33% to Fire Resistance'], 'Amulets', 'Bloodstone Amulet')] : [];
const ev = (it, v, o) => Engine.evaluate(it, Object.assign({ optimizerMode: 'auto', prices: P, itemValueChaos: v }, o));
const steered = p => p.steps.filter(s => s.steer && s.steer.use), eco = p => { let c = 0, h = 0; for (const s of p.steps) { if (s.optional) continue; if (s.est) h += s.est.hits; for (const x of s.components || []) c += (P[x.id] || 0) * (x.qty || 0); } return { c, h }; };

test('V71-1 Catalysts needed: at most 20 on Magic and Rare (7.1.1: 1% each, sometimes 2%), 4 on Normal, 40 for a Breach Ring; quality already there counts', () => {
  assert.deepEqual([C.units('Rare', 0, 20), C.units('Magic', 0, 20), C.units('Normal', 0, 20), C.units('Rare', 0, 40), C.units('Rare', 13, 20), C.units('Rare', 20, 20)], [20, 20, 4, 40, 7, 0]);
});
test('V71-2 multiplier: ×1 without quality, ×5 at 20%, +0.12 per % above; rules are ESTIMATED and have sources', () => {
  assert.deepEqual([0, 10, 20, 40].map(C.multiplier).map(x => Math.round(x * 100) / 100), [1, 3, 5, 7.4]); assert.equal(K.rule('omen.catalysing.multiplier').status, 'ESTIMATED');
});
test('V71-3 a boost raises the chance of matching families only, and lowers the others', () => {
  const fam = LIST[0].pool.families.filter(f => f.side === 'Prefix'), o = tag => ({ itemClass: 'Rings', ilvl: 80, hit: f => (f.tags || []).includes(tag) });
  const b = { tags: ['physical'], mult: 5 }, a0 = Odds.single(fam, o('physical')), a1 = Odds.single(fam, Object.assign(o('physical'), { boost: b })), l0 = Odds.single(fam, o('life')), l1 = Odds.single(fam, Object.assign(o('life'), { boost: b }));
  assert.ok(a1.lo > a0.lo && a1.hi > a0.hi); assert.ok(l1.lo < l0.lo && l1.hi < l0.hi);
}, true);
test('V71-4 the plan with Catalysts is never worse than without them by (cost + item price) ÷ wanted mods', () => {
  let used = 0;
  for (const it of LIST) for (const v of [20, 50, 100, 300]) { const on = ev(it, v).strategies.optimal, off = Object.assign({}, P); for (const c of K.CATALYSTS) delete off[c.id]; const base = ev(it, v, { prices: off }).strategies.optimal, a = eco(on), b = eco(base);
    if (steered(on).length) used++; assert.ok((a.c + v) / a.h <= (b.c + v) / b.h * 1.001, it.baseType + ' ' + v + ': ' + JSON.stringify([a, b])); }
  assert.ok(used >= 5, 'steered plans seen: ' + used);
}, true);
test('V71-5 item price unknown: nothing dear is pushed, the option names the price it needs; from that price the plan takes it', () => {
  let seen = 0;
  for (const it of LIST) { const an = ev(it), p = an.strategies.optimal; if (steered(p).length) continue; const s = p.steps.find(x => x.steer); if (!s) continue; seen++;
    const d = Advisor.describeStep(s, an); assert.equal(d.steer.use, false); assert.ok(!/undefined|NaN|null/.test(d.steer.text + d.reason), d.steer.text); assert.match(d.steer.text, /Catalyst/);
    assert.ok(steered(ev(it, s.steer.paysFrom * 1.6 + 5).strategies.optimal).length, it.baseType + ' above ' + s.steer.paysFrom); assert.ok(!steered(ev(it, Math.max(0.5, s.steer.paysFrom * 0.8)).strategies.optimal).length, 'below'); }
  assert.ok(seen >= 2, 'hints seen: ' + seen);
}, true);
test('V71-6 (7.1.1) a Magic ring: no Catalyst before it is Rare — the quality goes on right before the steered Orb; quality already there is used', () => {
  const an = ev(LIST[3], 100), p = an.strategies.optimal, up = p.steps.findIndex(s => s.kind === 'essence' || s.kind === 'regal'), ex = steered(p)[0];
  assert.ok(up >= 0 && ex); assert.ok(!p.steps.slice(0, up + 1).some(s => (s.components || []).some(c => c.type === 'catalyst'))); assert.equal(ex.components[0].type, 'catalyst'); assert.equal(ex.components[0].qty, 20); assert.deepEqual(p.steps.map(s => s.n), p.steps.map((s, k) => k + 1));
  const d = Advisor.describeStep(ex, an); assert.match(d.action, /20%.*20 /); assert.match(d.failures[0], /1%.*2%/);
}, true);
test('V71-7 matching quality already on the ring is free: only the Omens and the Orb are paid', () => {
  const it = I(RES, 'Rings', 'Sapphire Ring', 'Rare', 'Quality (Physical Modifiers): +20% (augmented)'), s = steered(ev(it, 100).strategies.optimal)[0];
  assert.ok(s, 'steered'); assert.equal(s.steer.catalyst, 'uul-netols-catalyst'); assert.equal(s.steer.units, 0); assert.ok(!s.components.some(c => c.type === 'catalyst'));
}, true);
test('V71-8 no steering in the Safe plan, without prices, outside "auto", and never on other classes', () => {
  for (const it of LIST) { for (const o of [{ prices: null }, { optimizerMode: 'resource' }]) for (const k of ['optimal', 'high']) assert.equal(steered(ev(it, 300, o).strategies[k]).length, 0); assert.equal(steered(ev(it, 300).strategies.safe).length, 0); }
  const boots = Parser.parse('Item Class: Boots\nRarity: Rare\nT\nFaithful Leggings\n--------\nItem Level: 81\n--------\n30% increased Movement Speed\n+37% to Cold Resistance'); for (const k of ['optimal', 'high']) assert.ok(!ev(boots, 300).strategies[k].steps.some(s => s.steer));
}, true);
test('V71-9 the final Catalyst: 20 pieces, last, optional; +3 to skills alone is not a reason; never dearer than the item', () => {
  for (const it of LIST) for (const v of [undefined, 20, 300]) for (const k of ['optimal', 'high']) { const st = ev(it, v).strategies[k].steps, f = st.find(s => s.final && s.kind === 'catalyst'); if (!f) continue;
    assert.equal(f, st[st.length - 1]); assert.ok(f.optional); assert.equal(f.components[0].qty, 20); assert.ok(f.matched.length); for (const i of f.matched) { const r = f.preview.find(x => x.index === i); assert.notDeepEqual(r.before, r.after); }
    if (v) assert.ok(f.units * P[f.catalyst] <= v, f.catalyst + ' ' + v); }
  assert.ok(!C.finals(LIST[2], { prices: P }).some(x => x.id === 'sibilant-catalyst'));
}, true);
test('V71-10 +3 → +4 needs 34% quality, a plain amulet stops at 20%', () => { const b = C.skillBreakpoint(LIST[2]); assert.deepEqual([b.need, b.max, b.ok, b.catalyst], [34, 20, false, 'sibilant-catalyst']); }, true);
test('V71-11 Sovereign Alloy hint: from 90% resistances, with the sum before and after and what can be lost', () => {
  const it = I(['+119 to maximum Life', '+39% to Fire Resistance', '+35% to Lightning Resistance', '+38% to Cold Resistance']), a = C.alloy(it, { keep: [0] }); assert.deepEqual([a.now, a.lo, a.hi, a.lossOf, a.loss], [112, 133, 144, 4, 4]);
  assert.equal(C.alloy(I(RES), {}), null); const h = Advisor.jewelHints(ev(it, 100), P); assert.ok(h.some(x => x.code === 'alloy' && /112%/.test(x.text)));
}, true);
test('V71-12 the emulator hits as often as the plan says (steered step, 6000 tries)', () => {
  const an = ev(LIST[0], 100), p = an.strategies.optimal, s = steered(p)[0], chk = Profit.checkpoint(s, an), lim = new Map(chk.hits.map(h => [h.family, h.tier])), r = Emulator.rng(5); let n = 0; const N = 6000;
  const cat = Emulator.apply(LIST[0], 'catalyst', { catalyst: s.steer.catalyst }); assert.equal(cat.used.length, 20);
  for (let i = 0; i < N; i++) { const x = Emulator.apply(cat.item, 'exalt', { omens: s.steer.omens, grade: s.steer.orb === 'exalted' ? null : s.steer.orb.replace('-exalted', '') }, r); assert.ok(x.ok, x.reason); if (x.added.some(m => lim.has(m.family) && m.tier <= lim.get(m.family))) n++; }
  assert.ok(n / N > chk.chance.lo && n / N < chk.chance.hi, n / N + ' vs ' + JSON.stringify(chk.chance));
}, true);
test('V71-13 the route for the simulators holds the Catalyst as an operation of its own; What-If offers the plan and the variant', () => {
  const an = ev(LIST[0], 100), g = Calc.routeFromPlan(an.strategies.optimal, an).steps.filter(x => x.action).map(x => x.action.op); assert.deepEqual(g.slice(0, 2), ['catalyst', 'exalt']);
  const rs = Tools.presetRoutes(LIST[0], ev(LIST[0])); assert.ok(rs.some(r => r.steps[0].op === 'catalyst')); const w = Tools.runWhatIf(LIST[0], ev(LIST[0]), rs.find(r => r.steps[0].op === 'catalyst'), { trials: 50 }); assert.equal(w.used[rs.find(r => r.steps[0].op === 'catalyst').steps[0].params.catalyst], 20);
}, true);
test('V71-14 an amulet that shows Energy Shield does not count Armour or Evasion as a hit', () => { const an = ev(LIST[2], 100), rej = an.profile.reject; const f = an.pool.families.filter(x => x.category === 'defence'); assert.ok(f.some(x => rej(x)) && f.some(x => !rej(x))); }, true);
test('V71-15 the simulator agrees: with Catalysts one strong wanted mod is not dearer (3000 tries); a rejected mod is never "useful"', () => {
  const off = Object.assign({}, P); for (const c of K.CATALYSTS) delete off[c.id];
  const per = (it, prices, v) => { const an = ev(it, v, { prices }), g = Calc.routeFromPlan(an.strategies.optimal, an).steps.filter(x => x.action).map(x => ({ op: x.action.op, params: x.action.params })), w = Tools.runWhatIf(it, an, { id: 'A', name: 'x', steps: g }, { trials: 3000, seed: 3 }); return (Object.entries(w.used).reduce((t, [i, n]) => t + (P[i] || 0) * n, 0) + 300) / w.eGood; };
  for (const it of LIST.slice(0, 3)) { const a = per(it, off, undefined), b = per(it, P, 300); assert.ok(b <= a * 1.02, it.baseType + ': ' + a + ' → ' + b); }
}, true);
console.log(`\nv710: ${ok} passed, ${bad} failed, ${skip} skipped (need the imported data)`); if (bad) process.exit(1);
