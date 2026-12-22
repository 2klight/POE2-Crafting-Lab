// Master TZ v2 — the 12 mandatory regression tests (section 13). Run with built-in data and with the imported
// snapshot:  node tests/master.test.cjs   ·   PCL_SNAPSHOT=./src/data-snapshot.js node tests/master.test.cjs
const assert = require('node:assert/strict');
const path = require('node:path');
globalThis.PCL = {};
for (const m of ['i18n-dict.js', 'i18n.js', 'data.js', 'parser.js', 'state.js', 'emulator.js', 'calc.js', 'omens.js', 'quality.js', 'engine.js', 'advisor.js', 'prices.js', 'optimizer.js', 'methods.js']) require(path.join(__dirname, '..', 'src', m));
const { Parser, Engine, Omens, Emulator, Advisor, Optimizer, State, Data } = globalThis.PCL;
let passed = 0, failed = 0, skipped = 0;
const results = [];
const test = (name, fn) => { try { const r = fn(); if (r === 'skip') { skipped++; results.push([name, 'SKIP']); console.log('SKIP ' + name); } else { passed++; results.push([name, 'PASS']); console.log('PASS ' + name); } } catch (e) { failed++; results.push([name, 'FAIL']); console.log('FAIL ' + name + '\n     ' + (e.stack || e.message).split('\n').slice(0, 4).join('\n     ')); } };
const imported = !!process.env.PCL_SNAPSHOT;
const item = (mods, o = {}) => Parser.parse('Item Class: ' + (o.cls || 'Boots') + '\nRarity: ' + (o.rarity || 'Rare') + '\nT\n' + (o.base || 'Faithful Leggings') + '\n--------\nItem Level: ' + (o.ilvl || 81) + '\n--------\n' + mods.join('\n'));
const MS = '30% increased Movement Speed', LIFE = '+125 to maximum Life', COLD = '+37% to Cold Resistance', FIRE = '+33% to Fire Resistance', LIGHT = '+38% to Lightning Resistance',
  REGEN = '3 Life Regeneration per second', INC = '85% increased Armour and Energy Shield', STR = '+14 to Strength';

test('1. Omen of Whittling: lowest modifier level (not lowest tier); ties listed; Chaos adds a random mod; target not promised', () => {
  // modifier level comes from the data: whichever mod has the lowest one is the only legal Whittling removal
  // 5.6.2 user rule: Whittling is offered only when Varric's bench is unavailable (here: a Fractured mod) and the item
  // is worth ≥ 15 Divine
  const it = item([MS, LIFE + ' (fractured)', INC, COLD, FIRE, STR]); const an = Engine.evaluate(it, { itemValueDivine: 20 });
  assert.ok(!['optimal', 'high'].some(k => Engine.evaluate(it).strategies[k].steps.some(s => s.method === 'whittling' || (s.options || []).some(o => o.method === 'whittling'))), 'no price → no Whittling');
  const lvls = it.mods.map(m => (m.fractured ? Infinity : m.modLevel));
  assert.ok(it.mods.every(m => typeof m.modLevel === 'number'), 'modifier levels parsed: ' + lvls);
  const low = Math.min(...lvls);
  const all = [an.strategies.optimal, an.strategies.high].flatMap(p => p.steps.flatMap(s => s.kind === 'replace' && s.method === 'whittling' ? [s] : (s.options || []).filter(o => o.method === 'whittling').map(o => Object.assign({ candidates: o.candidates, option: o }, s))));
  assert.ok(all.length, 'a Whittling candidate is offered for this item');
  for (const w of all) {
    assert.ok(w.candidates.every(i => it.mods[i].modLevel === low), 'every Whittling candidate has the lowest modifier level');
    assert.deepEqual(w.candidates.slice().sort(), lvls.map((v, i) => v === low ? i : -1).filter(i => i >= 0).sort(), 'all tied mods are listed');
  }
  // tier ≠ level: the lowest TIER number is not necessarily the Whittling target
  const tierLow = it.mods.reduce((a, m, i) => (m.tier > it.mods[a].tier ? i : a), 0);
  if (it.mods[tierLow].modLevel !== low) assert.ok(!all[0].candidates.includes(tierLow));
  // text never promises the target
  const step = an.strategies.high.steps.find(s => s.kind === 'replace' && s.method === 'whittling') || an.strategies.optimal.steps.find(s => s.kind === 'replace_options');
  const d = Advisor.describeStep(step, an);
  assert.match(d.title, /случайный мод/); assert.ok(!/→ (Lightning|Fire|Cold) Resistance$/.test(d.title), d.title);
  if (step.kind === 'replace') { assert.match(d.expected, /случайный мод/); assert.match(d.expected, /не гарантирован/); }
  // emulator: Whittling + Chaos really removes a lowest-level mod and adds a random one
  const r = Emulator.apply(it, 'chaos', { omens: ['omen-whittling'] }, Emulator.rng(5));
  assert.ok(r.ok && r.removed.length === 1 && r.removed[0].modLevel === low);
});

test('2. Greater Exaltation, target Life Prefix + Lightning Suffix: branches, side blocking, no guarantee', () => {
  const sr = Omens.search({ free: { Prefix: 2, Suffix: 2 }, needs: { Prefix: { life: 1 }, Suffix: { lightning_res: 1 } } });
  const gr = sr.ranked.find(r => r.id === 'gr');
  assert.deepEqual(gr.patterns.map(p => [p.Prefix, p.Suffix]).sort(), [[0, 2], [1, 1], [2, 0]]);
  assert.ok(gr.sameSideRisk && !gr.guaranteedSides);
  assert.ok(['gr_dex', 'gr_sin', 'sin_dex'].some(id => sr.ranked.find(r => r.id === id)), 'controlling Omens compared');
  const st = Engine.evaluate(item([MS, COLD])).strategies.safe.steps.find(s => s.kind === 'exalt');
  const d = Advisor.describeStep(st, Engine.evaluate(item([MS, COLD])));
  assert.match(d.title, /Попытка/); assert.match(d.exact, /неизвестна/);
});

test('3. Omen optimizer: Greater alone / Greater + Dextral / Greater + Sinistral / separate operations; no useless Omen', () => {
  const sr = Omens.search({ free: { Prefix: 1, Suffix: 1 }, needs: { Prefix: { life: 1 }, Suffix: { lightning_res: 1 } } });
  const ids = sr.ranked.map(r => r.id);
  for (const id of ['gr', 'gr_dex', 'gr_sin', 'sin_dex', 'ex_ex']) assert.ok(ids.includes(id), id);
  assert.equal(sr.best.id, 'gr', 'P1 S1 free: Greater alone already lands one per side');
  assert.ok(sr.ranked.filter(r => /dex|sin/.test(r.id) && r.id.startsWith('gr')).every(r => !r.feasible || r.redundant || sr.ranked.indexOf(r) > 0), 'side Omen with Greater is not chosen when it adds nothing');
});

test('4. Essence optimizer compares every applicable Essence, including Opulence (no automatic Resistance)', () => {
  const magic = item([MS], { rarity: 'Magic' });
  const es = Engine.evaluate(magic, { purpose: 'mf' }).strategies.optimal.steps.find(s => s.kind === 'essence');
  assert.ok(es && es.essenceCompare.length >= 3, 'comparison list');
  if (!imported) return;
  assert.ok(es.essenceCompare.some(e => /Opulence/.test(e.name)), 'Opulence compared');
  assert.equal(es.essence.category, 'rarity', 'Magic Find: Rarity (Opulence) wins');
  const def = Engine.evaluate(magic).strategies.optimal.steps.find(s => s.kind === 'essence');
  assert.ok(def.essenceCompare.some(e => /Opulence/.test(e.name) && !e.ok), 'default purpose: Opulence listed with its reason');
});

test('5. Catalysts: 26 entries, classes, modifier tags, quality replacement, Catalysing Exaltation coefficient estimated (7.1.0)', () => {
  const cats = Optimizer.catalysts();
  assert.equal(cats.length, 26); assert.equal(cats.filter(c => c.refined).length, 13);
  assert.ok(cats.filter(c => !c.refined).every(c => c.classes.join() === 'Rings,Amulets'));
  assert.ok(cats.filter(c => c.refined).every(c => c.classes.join() === 'Jewels'));
  assert.equal(Optimizer.catalystAdvice(Engine.evaluate(item([MS, COLD]))).supported, false, 'not offered for Boots');
  assert.equal(Optimizer.catalystAdvice(Engine.evaluate(item(['+30 to maximum Life'], { cls: 'Belts', base: 'Rawhide Belt' }))).supported, false, 'not offered for Belts');
  if (!imported) return;
  assert.ok(cats.every(c => c.inData && c.replacesQuality), 'all 26 in the game data, each replaces other quality types');
  const ring = Parser.parse('Item Class: Rings\nRarity: Rare\nT\nIron Ring\n--------\nQuality (Life Modifiers): +20% (augmented)\n--------\nItem Level: 81\n--------\n+80 to maximum Life\n+37% to Cold Resistance\n+33% to Fire Resistance');
  const ca = Optimizer.catalystAdvice(Engine.evaluate(ring));
  assert.ok(ca.supported && ca.best); assert.equal(ca.currentQuality.tag, 'life');
  assert.ok(ca.rows.find(r => r.tag === 'cold').matched.length >= 1 && ca.rows.find(r => r.tag === 'life').matched.length >= 1);
  assert.equal(ca.catalysing.coefficient, 5); assert.equal(ca.catalysing.withGreater, 'estimated');
});

test('6. Forgemark / Abyss: the chosen unwanted mod gets the marker; the Fractured / revealed result stays random', () => {
  const it = item([MS, LIFE, INC, COLD, FIRE, REGEN]);
  const an = Engine.evaluate(it);
  const fm = an.strategies.high.steps.find(s => s.kind === 'forgemark');
  if (fm) {
    const regenIdx = it.mods.findIndex(m => /Regeneration/.test(m.text));
    const r = Emulator.apply(it, 'forgemark', { material: fm.material.id, target: fm.removes.index }, Emulator.rng(2));
    assert.ok(r.ok); assert.equal(fm.removes.index, regenIdx); assert.equal(r.item.mods[regenIdx].marker, 'forgemark');
    const d = Advisor.describeStep(fm, an); assert.ok(!/гарантир(ует|овано) .*Resistance/.test(d.expected + d.reason));
  }
  const ro = an.strategies.optimal.steps.find(s => s.kind === 'replace_options') || Engine.evaluate(item([MS + ' (fractured)', LIFE, INC, COLD, FIRE, REGEN])).strategies.optimal.steps.find(s => s.kind === 'replace_options');
  for (const o of ro.options) assert.ok(['random', 'random_fractured', 'choice_of_3', 'guaranteed'].includes(o.result));
  const f = ro.options.find(o => o.method === 'forgemark'); if (f) { assert.equal(f.removal, 'exact'); assert.equal(f.result, 'random_fractured'); }
});

test('7. Craft cost only: resources in Chaos per step, no market value of the item, no profit promise', () => {
  const an = Engine.evaluate(item([MS, COLD]));
  const c = globalThis.PCL.Prices.planCost(an.strategies.safe, null, { exalted: 1, 'greater-exalted': 3 }, {});
  assert.ok(c.steps.length > 0); assert.ok(!('profit' in c) && !('itemValue' in c));
  assert.equal(globalThis.PCL.Market, undefined, 'Market Valuation module removed'); assert.equal(Optimizer.valuation, undefined);
});

test('8. Missing resource prices → unknown, never 0 and never invented', () => {
  const c = globalThis.PCL.Prices.planCost(Engine.evaluate(item([MS, COLD])).strategies.safe, null, {}, {});
  assert.equal(c.complete, false); assert.ok(c.unknown.length > 0); assert.equal(c.expected, null);
});

test('9. Item update: Crafted Suffix paste refreshes Current Item, mods, Progress and Plan', () => {
  const m = new Map(); const st = State.createStore({ storage: { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) } });
  const H = 'Item Class: Boots\nRarity: Rare\nKraken Track\nFaithful Leggings\n--------\nItem Level: 81\n--------\n';
  const A = H + '{ Prefix Modifier "Cheetah\'s" (Tier: 2) — Speed }\n30% increased Movement Speed\n{ Suffix Modifier "of the Ice" (Tier: 2) — Elemental, Cold, Resistance }\n+37(36-40)% to Cold Resistance';
  const B = A + '\n{ Crafted Suffix Modifier "of the Volcano" (Tier: 3) — Elemental, Fire, Resistance }\n+32(31-35)% to Fire Resistance';
  st.commit(A); const a = Engine.evaluate(st.current().item); st.commit(B); const cur = st.current(); const b = Engine.evaluate(cur.item);
  assert.equal(cur.item.counts.explicit, 3); assert.equal(cur.item.counts.suffixes, 2); assert.equal(cur.item.stateCounts.crafted, 1);
  assert.equal(b.capacity.current, 3); assert.notEqual(a.capacity.current, b.capacity.current);
  assert.equal(b.strategies.optimal.steps[0].before.count, 3);
});

test('10. Greater / Perfect never drop the target mod from the pool; only on a good item; reason recorded', () => {
  for (const mods of [[MS, COLD], [MS, LIFE, COLD, FIRE], [MS, LIFE, COLD]]) {
    const an = Engine.evaluate(item(mods));
    for (const k of ['safe', 'optimal', 'high']) for (const st of an.strategies[k].steps.filter(s => s.orb)) {
      const ch = st.orb.rows.find(r => r.id === st.orb.chosen);
      assert.equal(ch.lost.length, 0, k + ' ' + st.kind);
      if (k !== 'high' && st.orb.chosen !== st.orb.rows[0].id) assert.ok(st.orb.gate.ok, 'Greater/Perfect only on a good item');
      assert.ok(st.orb.why);
    }
  }
});

test('11. Every item class: plan within its own capacity, or blocked with a reason', () => {
  if (!imported) return 'skip';
  const snap = globalThis.PCL.DataSnapshot;
  const classes = [...new Set(snap.bases.map(b => b.itemClass))];
  assert.ok(classes.length >= 30);
  for (const cls of classes) {
    const b = snap.bases.find(x => x.itemClass === cls);
    const an = Engine.evaluate(Parser.parse('Item Class: ' + cls + '\nRarity: Normal\n' + b.name + '\n--------\nItem Level: 80\n--------\n'));
    if (!an.canPlan) { assert.ok(an.blocked.length && an.blocked[0].text, cls + ' blocked without reason'); continue; }
    const cap = Data.capacityFor(cls, 'Rare');
    const last = an.strategies.optimal.steps.filter(s => !s.optional).pop();
    assert.ok(last.after.prefixes <= cap.maxPrefixes && last.after.suffixes <= cap.maxSuffixes, cls + ' exceeds capacity');
    if (cls === 'Jewels') assert.equal(cap.maxPrefixes + cap.maxSuffixes, 4, 'Jewels use their own capacity');
  }
});

test('12. Random failure: the new plan is built from the actual item, not the old recipe', () => {
  const it = item([MS, COLD]);
  const old = Engine.evaluate(it).strategies.optimal;
  const r = Emulator.apply(it, 'exalt', { omens: ['omen-greater-exaltation'] }, Emulator.rng(9));
  assert.ok(r.ok);
  const fresh = Engine.evaluate(r.item).strategies.optimal;
  assert.equal(fresh.steps[0].before.count, r.item.counts.explicit);
  assert.notEqual(JSON.stringify(fresh.steps.map(s => s.before.count)), JSON.stringify(old.steps.map(s => s.before.count)));
});

test('Decision Trace: actions with passed/failed preconditions, routes, criteria, branches, probability status, costs', () => {
  const an = Engine.evaluate(item([MS, COLD]));
  const t = Optimizer.trace(an, {});
  assert.ok(t.considered.length > 20 && t.considered.some(x => x.passed) && t.considered.some(x => !x.passed && x.reason));
  assert.ok(t.routes && t.routes.length >= 1 && t.criteria);
  assert.ok(t.steps.every(s => s.probability && s.probability.status === 'unknown' || !s.random));
  assert.ok(t.steps.filter(s => s.random).every(s => s.branches.every(b => b.probability === 'unknown')));
});

test('In-app self-test passes', () => { const r = Optimizer.selfTest(); assert.ok(r.every(x => x.pass), JSON.stringify(r.filter(x => !x.pass))); });

console.log('\n' + passed + '/' + (passed + failed) + ' master regression tests passed' + (skipped ? ' (' + skipped + ' skipped without imported data)' : ''));
if (process.env.PCL_RESULTS) require('fs').writeFileSync(process.env.PCL_RESULTS, JSON.stringify(results));
process.exit(failed ? 1 : 0);
