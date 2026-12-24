// 5.7.0 — the worst mods are junk; mods "under question" are decided by a market check of the replacement.
//   node tests/v57.test.cjs   ·   PCL_SNAPSHOT=./src/data-snapshot.js node tests/v57.test.cjs
const assert = require('node:assert/strict');
const path = require('node:path');
globalThis.PCL = {};
if (process.env.PCL_SNAPSHOT) require(path.resolve(process.env.PCL_SNAPSHOT));
for (const m of ['i18n-dict.js', 'i18n.js', 'data-icons.js', 'data.js', 'knowledge.js', 'parser.js', 'state.js', 'catalyst.js', 'emulator.js', 'calc.js', 'omens.js', 'quality.js', 'validator.js', 'engine.js', 'advisor.js', 'prices.js', 'pricecheck.js', 'valuation.js', 'swaptest.js'])
  require(path.join(__dirname, '..', 'src', m));
const { Parser, Engine, Quality, PriceCheck: PC, SwapTest: ST } = globalThis.PCL;
let passed = 0, failed = 0, skipped = 0;
const imported = !!process.env.PCL_SNAPSHOT;
const test = (name, fn, needsData) => {
  if (needsData && !imported) { skipped++; return; }
  try { fn(); passed++; console.log('PASS ' + name); } catch (e) { failed++; console.log('FAIL ' + name + '\n     ' + String(e.message).split('\n').slice(0, 4).join('\n     ')); }
};
const item = (cls, base, mods, extra, ilvl) => Parser.parse('Item Class: ' + cls + '\nRarity: Rare\nTest Item\n' + base + '\n--------\n' + (extra || '') + 'Item Level: ' + (ilvl || 82) + '\n--------\n' + mods.join('\n'));
const q = (an, re) => an.quality.find(x => re.test(an.item.mods[x.index].lines.join(' / ')));
const BELT = ['+100 to maximum Life', '+80 to Armour', '+32 to Strength', '+40% to Cold Resistance', '+35% to Fire Resistance'];

test('V57-JUNK-1 the worst mods are junk on any gear, whatever their tier: attribute requirements, stun threshold, light radius, ailment duration on you', () => {
  const g = Engine.evaluate(Parser.parse(['Item Class: Gloves', 'Rarity: Rare', 'T', 'Cultist Gauntlets', '--------', 'Item Level: 82', '--------',
    '{ Prefix Modifier "Virile" (Tier: 2) }', '+125 to maximum Life',
    '{ Suffix Modifier "of the Worthy" (Tier: 1) }', '30% reduced Attribute Requirements',
    '{ Suffix Modifier "of the Ice" (Tier: 2) }', '+37% to Cold Resistance'].join('\n')));
  const ar = q(g, /Attribute Requirements/);
  assert.equal(ar.rec, 'REPLACE'); assert.equal(ar.factors.junk, 'attr_req'); assert.ok(!ar.factors.question, 'junk is never sent to the market check');
  for (const [line, id] of [['+150 to Stun Threshold', 'stun_threshold'], ['20% reduced Freeze Duration on you', 'ailment_on_you'], ['15% increased Light Radius', 'light_radius']]) {
    const an = Engine.evaluate(item('Helmets', 'Iron Hat', ['+100 to maximum Life', line, '+30% to Cold Resistance'], 'Armour: 300\n--------\n'));
    assert.equal(q(an, new RegExp(line.replace(/[+%]/g, '.').slice(4))).factors.junk, id, line);
  }
});

test('V57-JUNK-2 exceptions: hybrid mods with a real stat and Fractured only (regeneration is always junk since 5.8.0)', () => {
  const h = Engine.evaluate(item('Helmets', 'Iron Hat', ['+100 to maximum Life', '40% increased Armour', '+30 to Stun Threshold', '+30% to Cold Resistance'], 'Armour: 300\n--------\n'));
  // with the snapshot "40% increased Armour" + "+30 to Stun Threshold" is ONE hybrid mod — it carries a real stat, so not junk
  const hy = h.quality.find(x => h.item.mods[x.index].lines.length > 1 && /Stun Threshold/.test(h.item.mods[x.index].lines.join(' ')));
  if (hy) assert.ok(!hy.factors.junk, 'hybrid Armour / Stun Threshold is not junk');
  const mr = '30% increased Mana Regeneration Rate';
  const ring = cls => Engine.evaluate(item('Rings', 'Iron Ring', ['+60 to maximum Life', mr, '+30% to Cold Resistance']), { build: cls });
  assert.equal(q(ring('auto'), /Mana Regeneration/).factors.junk, 'mana_regen');
  assert.equal(q(ring('caster'), /Mana Regeneration/).factors.junk, 'mana_regen', '5.8.0: Mana Regeneration is junk for casters too');
  const rr = '20% increased Life Regeneration rate';
  const boots = p => Engine.evaluate(item('Boots', 'Faithful Leggings', ['30% increased Movement Speed', rr, '+30% to Cold Resistance']), { purpose: p });
  assert.equal(q(boots('unknown'), /Life Regeneration rate/).factors.junk, 'life_regen');
  assert.equal(q(boots('regen'), /Life Regeneration rate/).factors.junk, 'life_regen', '5.8.0: Life Regeneration is junk for every purpose');
  const fr = Engine.evaluate(item('Boots', 'Faithful Leggings', ['30% increased Movement Speed', '+150 to Stun Threshold (fractured)', '+30% to Cold Resistance']));
  assert.ok(!q(fr, /Stun Threshold/).factors.junk && q(fr, /Stun Threshold/).rec !== 'REPLACE', 'Fractured cannot be removed');
});

test('V57-Q-1 a strong attribute with a resistance missing is "under question": one candidate, resistance outcomes, without-the-mod item', () => {
  const an = Engine.evaluate(item('Belts', 'Heavy Belt', BELT));
  const s = q(an, /Strength/);
  assert.equal(s.factors.question.kind, 'resist'); assert.deepEqual(s.factors.question.good, ['res_lightning']);
  assert.equal(s.rec, 'CONDITIONAL', '7.5.0: a good roll waits for the price check'); assert.ok(s.factors.ask);
  const c = ST.candidates(an);
  assert.equal(c.length, 1); assert.equal(c[0].index, s.index);
  const v = ST.variants(an, c[0]);
  assert.equal(v.bad.mods.length, 4); assert.ok(!v.bad.mods.some(m => /Strength/.test(m.lines[0])));
  assert.ok(v.good && v.options.length >= 1 && v.options.every(o => /Lightning Resistance/.test(o.line) && !/#/.test(o.line)));
  const share = ST.poolShare(an, c[0]);
  assert.ok(share.good >= 1 && share.total > share.good);
  // 5.8.0: the good item raises the "total elemental resistance" Weighted Sum instead of a separate count group
  const idx = PC.statIndex({ result: [{ id: 'explicit', entries: [
    { id: 'explicit.life', text: '+# to maximum Life' }, { id: 'explicit.arm', text: '+# to Armour' }, { id: 'explicit.cold', text: '+#% to Cold Resistance' },
    { id: 'explicit.fire', text: '+#% to Fire Resistance' }, { id: 'explicit.light', text: '+#% to Lightning Resistance' }] }] });
  const qq = PC.buildQuery(v.good, idx);
  assert.equal(qq.query.query.stats.filter(g => g.type === 'count').length, 0);
  assert.equal(qq.groupsUsed[0].bucket, 'res_ele');
  const qb = PC.buildQuery(v.bad, idx), rb = qb.buckets.find(b => b.id === 'res_ele'), rg = qq.buckets.find(b => b.id === 'res_ele');
  assert.ok(rg.total > rb.total, 'good item asks for more total resistance');
  assert.ok(qq.query.query.stats.some(g => g.type === 'weight' && g.filters.some(f => f.id === 'explicit.light')));
}, true);

test('V57-Q-2 not under question: a weak attribute (plain junk by the resistance rule), junk mods, all resistances present; at most 2 candidates', () => {
  const weak = Engine.evaluate(item('Belts', 'Heavy Belt', ['+100 to maximum Life', '+80 to Armour', '+9 to Strength', '+40% to Cold Resistance', '+35% to Fire Resistance']));
  assert.equal(q(weak, /Strength/).rec, 'REPLACE'); assert.equal(ST.candidates(weak).length, 0);
  const full = Engine.evaluate(item('Belts', 'Heavy Belt', ['+100 to maximum Life', '+32 to Strength', '+40% to Cold Resistance', '+35% to Fire Resistance', '+30% to Lightning Resistance']));
  assert.ok(!q(full, /Strength/).factors.question);
  const ring = Engine.evaluate(item('Rings', 'Iron Ring', ['+60 to maximum Life', '+32 to Strength', '+31 to Intelligence', '+20 to Dexterity']));
  assert.ok(ST.candidates(ring).length <= ST.MAX_CANDIDATES);
}, true);

test('V57-V-1 break-even threshold and verdict bands; a missing price is never 0; a small sample never says "replace"', () => {
  const r = ST.verdict({ now: 100, good: 400, bad: 80, cost: 10 });
  assert.equal(r.code, 'replace'); assert.ok(Math.abs(r.threshold - 30 / 320) < 1e-9);
  assert.equal(ST.verdict({ now: 100, good: 200, bad: 50, cost: 10 }).code, 'risk');       // (10+50)/(100+50) = 40 %
  assert.equal(ST.verdict({ now: 100, good: 150, bad: 20, cost: 10 }).code, 'keep');       // (10+80)/(50+80) = 69 %
  const nb = ST.verdict({ now: 100, good: 105, bad: 90, cost: 10 });
  assert.equal(nb.code, 'keep'); assert.equal(nb.threshold, null, 'even the good outcome does not beat now + cost');
  assert.deepEqual(ST.verdict({ now: null, good: 300, bad: 90, cost: 5 }).missing, ['now']);
  assert.deepEqual(ST.verdict({ now: 100, good: undefined, bad: null }).missing, ['good', 'bad']);
  assert.equal(ST.verdict({ now: 100, good: 400, bad: 80, cost: 10, lowSample: true }).code, 'risk');
  const nc = ST.verdict({ now: 100, good: 400, bad: 100, cost: null });
  assert.equal(nc.costKnown, false); assert.equal(nc.code, 'replace');
});

test('V57-M-1 the market verdict drives the analysis and the plan: keep → KEEP (no bench), replace → bench, risk → the player decides', () => {
  const b = item('Belts', 'Heavy Belt', BELT);
  const s = q(Engine.evaluate(b), /Strength/);
  const run = code => Engine.evaluate(b, { market: { [s.index]: { code, text: 'тест' } } });
  const keep = run('keep'), rep = run('replace'), risk = run('risk');
  assert.equal(q(keep, /Strength/).rec, 'KEEP'); assert.ok(/^Рынок: /.test(q(keep, /Strength/).reasons[0]));
  assert.ok(!keep.strategies.optimal.steps.some(x => x.kind === 'forgemark' && x.removes.index === s.index));
  assert.equal(q(rep, /Strength/).rec, 'REPLACE');
  const fm = rep.strategies.optimal.steps.find(x => x.kind === 'forgemark' && x.removes.index === s.index && !x.optional);
  assert.ok(fm && fm.removes.index === s.index && rep.strategies.optimal.steps.some(x => x.kind === 'reforge'));
  assert.equal(q(risk, /Strength/).rec, 'CONDITIONAL'); assert.ok(!risk.strategies.optimal.steps.some(x => x.kind === 'forgemark' && !x.optional && x.removes.index === s.index));
  // verdicts only apply to mods under question; "unknown" changes nothing
  assert.equal(q(run('unknown'), /Strength/).rec, 'CONDITIONAL');
  assert.equal(q(Engine.evaluate(b, { market: { 0: { code: 'replace', text: 'x' } } }), /Life/).rec, q(Engine.evaluate(b), /Life/).rec);
}, true);

console.log('\n' + passed + '/' + (passed + failed) + ' v5.7 checks passed' + (skipped ? ' (' + skipped + ' need the imported snapshot)' : ''));
process.exit(failed ? 1 : 0);
