// 6.1.0 — sharper assessment: trade value of mods, one-build bonus, defence, community odds, payback, Fracturing alternative, guides.
const assert = require('node:assert/strict'), path = require('path');
globalThis.PCL = {};
const snap = process.env.PCL_SNAPSHOT; let passed = 0, failed = 0, total = 0;
if (snap) require(path.resolve(snap));
for (const m of ['i18n-dict', 'i18n', 'data', 'knowledge', 'parser', 'state', 'catalyst', 'emulator', 'calc', 'omens', 'odds', 'quality', 'validator', 'engine', 'advisor', 'prices', 'pricecheck', 'profit', 'classvalue', 'guides']) require('../src/' + m + '.js');
const { Parser, Engine, Profit, Quality } = PCL, LG = Profit.Ledger;
const test = (n, fn, real) => { if (real && !snap) return; total++; try { fn(); passed++; console.log('PASS ' + n); } catch (e) { failed++; console.log('FAIL ' + n + '\n     ' + String(e.message).split('\n').slice(0, 6).join('\n     ')); } };
const I = (c, r, b, m) => Parser.parse('Item Class: ' + c + '\nRarity: ' + r + '\nT\n' + b + '\n--------\nItem Level: 82\n--------\n' + m.join('\n'));
const ev = (it, o) => Engine.evaluate(it, Object.assign({ strategy: 'optimal' }, o));
const inv = it => Profit.invest(ev(it));
const { Odds, Data, Guides } = PCL, B = 'Sandsworn Sandals';
const near = (a, b, m) => assert.ok(Math.abs(a - b) < 1e-9, m || a + ' ≠ ' + b);

test('V61-O-1 odds module: documented weights only, otherwise a range; Reveal options equally likely; text', () => {
  const fam = (text, side, n) => ({ id: text, side, text: [text], tiers: Array.from({ length: n }, (_, i) => ({ tier: i + 1, ilvl: 80 - i * 5 })) });
  const ms = fam('#% increased Movement Speed', 'Prefix', 4), un = fam('Something nobody measured #', 'Prefix', 4);
  assert.deepEqual(Odds.weight(ms, 0, 'Boots'), [1000, 1000]); assert.deepEqual(Odds.weight(un, 0, 'Boots'), [200, 1000]);
  assert.deepEqual([0, 1, 5].map(i => Odds.weight(fam('#% increased Physical Damage', 'Prefix', 8), i, 'Bows')[0]), [25, 50, 1000]);
  const p = Odds.single([ms, un], { itemClass: 'Boots', ilvl: 100, hit: (f, t) => f === ms && t.tier === 1 });
  near(p.lo, 1000 / 8000); near(p.hi, 1000 / 4800);
  assert.equal(Odds.single([un], { itemClass: 'Wands', hit: () => true }), null); // caster prefixes have no measured weights
  assert.equal(Odds.single([], { itemClass: 'Boots', hit: () => true }), null);
  assert.deepEqual(Odds.single([un], { itemClass: 'Boots', hit: () => false }), { lo: 0, hi: 0 });
  near(Odds.any({ lo: 0.1, hi: 0.5 }, 2).hi, 0.75); assert.equal(Odds.any(null, 2), null);
  assert.ok(Odds.reveal([ms, un], { hit: () => true }).equal); assert.equal(Odds.text(null), null); assert.match(Odds.text({ lo: 0.08, hi: 0.14 }), /8–14%/);
});
test('V61-O-2 the pools reproduce the sums of the source article (documented families): Evasion boots suffixes 53 550 and 10 350, mace % Physical 3 775', () => {
  const sum = (p, side, min, re) => p.families.filter(f => f.side === side && Odds.pattern(f, p.itemClass) && (!re || re.test(f.text.join(' / ')))).reduce((a, f) => a + f.tiers.reduce((x, t, i) => x + (t.ilvl >= min && t.ilvl <= 82 ? Odds.weight(f, i, p.itemClass)[0] : 0), 0), 0);
  const pools = Object.values(Data.POOLS), boots = pools.filter(p => p.itemClass === 'Boots').map(p => sum(p, 'Suffix', 0) + '/' + sum(p, 'Suffix', 70));
  assert.ok(boots.includes('53550/10350'), boots.join(' ')); assert.ok(pools.filter(p => /Mace/.test(p.itemClass)).every(p => sum(p, 'Prefix', 0, /^#% increased Physical Damage$/) === 3775));
}, true);
test('V61-P-1 payback: cost ÷ chance; no price or no chance → no number; above the whole possible gain → does not pay', () => {
  const p = Profit.payback(20, { lo: 0.1, hi: 0.2 }, 150); near(p.lo, 100); near(p.hi, 200); assert.equal(p.pays, true);
  assert.equal(Profit.payback(20, { lo: 0.1, hi: 0.2 }, 90).pays, false); assert.equal(Profit.payback(20, { lo: 0.1, hi: 0.2 }).pays, null);
  assert.equal(Profit.payback(null, { lo: 0.1, hi: 0.2 }), null); assert.equal(Profit.payback(20, null), null); assert.equal(Profit.payback(20, { lo: 0, hi: 0 }), null);
});
test('V61-V-1 mods buyers pay for are kept: +Minion on a helmet, +Melee on gloves; the plan never forges them away', () => {
  for (const [c, b, m] of [['Helmets', 'Ancestral Tiara', ['+2 to Level of all Minion Skills', '90% increased Energy Shield', '+40% to Fire Resistance']], ['Gloves', 'Vaal Gloves', ['+2 to Level of all Melee Skills', '14% increased Attack Speed', '+40% to Cold Resistance']]]) {
    const an = ev(I(c, 'Rare', b, m)), q = an.quality.find(x => x.index === 0), v = Profit.invest(an);
    assert.equal(q.rec, 'KEEP', c); assert.ok(v.grade === 'A' || v.grade === 'B', c + ' ' + v.grade);
    assert.ok(!an.strategies.optimal.steps.some(s => (s.marks || []).some(x => x.index === 0)), c + ': not marked');
  }
}, true);
test('V61-V-2 the trade value needs a good tier: a bottom-tier roll of a paid mod gives nothing', () => {
  const an = ev(I('Gloves', 'Rare', 'Vaal Gloves', ['5% increased Attack Speed', '+40% to Cold Resistance'])); assert.ok(!an.mods[0].valued);
  assert.equal(Data.tradeValue('Boots', ['+2 to Level of all Minion Skills']), 0); assert.ok(Data.tradeValue('Helmets', ['+2 to Level of all Minion Skills']) >= 90);
}, true);
test('V61-S-1 mods for one build raise the grade, attack and spell lines together lower it', () => {
  const r = lines => ({ strong: lines.map((line, index) => ({ line, index })), ok: [] });
  assert.equal(Profit.synergy(r(['+2 to Level of all Melee Skills', '14% increased Attack Speed'])).score, 1);
  assert.equal(Profit.synergy(r(['30% increased Cast Speed', '14% increased Attack Speed'])).score, -1);
  assert.equal(Profit.synergy(r(['+40% to Cold Resistance', '+100 to maximum Life'])).score, 0);
});
test('V61-D-1 defence counts only when the item text has it', () => {
  const head = 'Item Class: Helmets\nRarity: Rare\nT\nAncestral Tiara\n--------\n', tail = 'Item Level: 82\n--------\n+40% to Fire Resistance';
  const a = Profit.defenceShare(Parser.parse(head + 'Quality: +20% (augmented)\nEnergy Shield: 560 (augmented)\n--------\n' + tail)); assert.ok(a && a.share > 0.85 && a.share < 0.95, JSON.stringify(a));
  assert.equal(Profit.defenceShare(Parser.parse(head + tail)), null); assert.equal(Profit.defenceShare(I('Rings', 'Rare', 'Gold Ring', ['+40% to Cold Resistance'])), null);
});
test('V61-C-1 every random step has a sane chance and names what a miss means; the reforge counts only the marked side', () => {
  let n = 0;
  for (const it of [I('Boots', 'Rare', B, ['35% increased Movement Speed', '+42% to Fire Resistance', '10 Life Regeneration per second']), I('Two Hand Swords', 'Rare', 'Corroded Longsword', ['165% increased Physical Damage', '+4 to Level of all Melee Skills', '20% increased Attack Speed'])]) {
    const an = ev(it);
    for (const s of an.strategies.optimal.steps) { const c = Profit.checkpoint(s, an); if (!c) continue; assert.ok(c.miss); if (s.kind === 'reforge') assert.ok(c.hits.every(h => h.side === 'Suffix')); if (c.chance) { n++; assert.ok(c.chance.lo >= 0 && c.chance.lo <= c.chance.hi && c.chance.hi <= 1, s.kind); } }
  }
  assert.ok(n >= 3, 'chances: ' + n);
}, true);
test('V61-F-1 one T1 among weak mods: Fracturing alternative 1 in N; not on a corrupted or fractured item', () => {
  const m = ['35% increased Movement Speed', '+7% to Fire Resistance', '+15 to maximum Mana', '+6 to Strength'];
  const v = Profit.invest(ev(I('Boots', 'Rare', B, m))); if (v.grade === 'C' || v.grade === 'D') { assert.ok(v.alt); assert.equal(v.alt.n, 4); assert.match(v.alt.line, /Movement Speed/); } else assert.fail('grade ' + v.grade);
  assert.ok(!Profit.invest(ev(I('Boots', 'Rare', B, m.slice(0, 3)))).alt);
  assert.ok(!Profit.invest(ev(I('Boots', 'Rare', B, [m[0] + ' (fractured)'].concat(m.slice(1))))).alt);
}, true);
test('V61-H-1 hybrid lines belong to the stat buyers pay for', () => {
  const an = ev(I('Two Hand Swords', 'Rare', 'Corroded Longsword', ['20% increased Attack Speed']));
  const f = an.pool.families.find(x => x.text.join(' / ') === '#% increased Physical Damage / +# to Accuracy Rating'); assert.equal(f.category, 'damage');
}, true);
test('V61-G-1 new guides: checked date, https source, both languages, own steps', () => {
  for (const id of ['cc-mod-weights', 'cc-reforging', 'pc-fracturing-orb', 'pbcc-video-index', 'mob-pro']) {
    const g = Guides.GUIDES.find(x => x.id === id); assert.ok(g, id); assert.match(g.url, /^https:/); assert.equal(g.checked, '2026-12-22'); assert.ok(g.sum.uk && g.sum.en);
    for (const s of g.steps || []) for (const l of ['uk', 'en']) assert.ok(Array.isArray(s[l]) && s[l].length === 2 && s[l].every(x => x.length > 2), id);
    if (g.learn) assert.ok(Array.isArray(g.learn.uk) && Array.isArray(g.learn.en), id);
  }
});

console.log(passed + '/' + total + ' v6.1 checks passed'); if (failed) process.exit(1);
