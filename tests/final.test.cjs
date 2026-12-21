// Final Short TZ tests: random outcomes (Greater can put both mods on one side), exact P+S target check,
// no invented probability, KEEP of good mods, no automatic Forgemark/Abyss, justified Life Regen replacement,
// compact plan descriptions and re-paste state updates.
// Usage: node tests/final.test.cjs
const assert = require('node:assert/strict');
const path = require('node:path');
globalThis.PCL = {};
for (const m of ['i18n-dict.js', 'i18n.js', 'data.js', 'parser.js', 'state.js', 'emulator.js', 'calc.js', 'omens.js', 'quality.js', 'engine.js', 'advisor.js', 'tools.js', 'methods.js']) {
  try { require(path.join(__dirname, '..', 'src', m)); } catch (e) { if (e.code !== 'MODULE_NOT_FOUND') throw e; }
}
const { Parser, State, Engine, Advisor, Omens } = globalThis.PCL;

let passed = 0, failed = 0;
const test = (name, fn) => { try { fn(); passed++; console.log('PASS ' + name); } catch (e) { failed++; console.log('FAIL ' + name + '\n     ' + (e.stack || e.message).split('\n').slice(0, 4).join('\n     ')); } };
const item = (rarity, mods, opts = {}) => Parser.parse('Item Class: ' + (opts.cls || 'Boots') + '\nRarity: ' + rarity + '\nTest Name\n' + (opts.base || 'Faithful Leggings') +
  '\n--------\nItem Level: ' + (opts.ilvl || 81) + '\n--------\n' + mods.join('\n'));
const MS = '30% increased Movement Speed', LIFE = '+125 to maximum Life', COLD = '+37% to Cold Resistance', FIRE = '+33% to Fire Resistance',
  LIGHT = '+38% to Lightning Resistance', INC = '85% increased Armour and Energy Shield', REGEN = '3 Life Regeneration per second', STR = '+14 to Strength';
const route = id => Omens.ROUTES.find(r => r.id === id);
// Target: Life (Prefix) + Lightning Resistance (Suffix).
const NEEDS = { Prefix: { life: 1 }, Suffix: { lightning_res: 1 } };
const PCT = /\d+(?:[.,]\d+)?\s?%/;

test('1. Greater Exaltation can put both mods on one side — the search sees it and does not call it guaranteed', () => {
  const st = { free: { Prefix: 2, Suffix: 2 }, needs: NEEDS };
  const pats = Omens.sidePatterns(st, route('gr'));
  assert.ok(pats.some(p => p.Prefix === 2 && p.Suffix === 0 && p.unmet.Suffix === 1 && p.wasted === 1), 'P+2 / S+0 leaves the Suffix target without a mod');
  assert.ok(pats.some(p => p.Prefix === 0 && p.Suffix === 2), 'S+2 is possible too');
  const sr = Omens.search(st);
  const gr = sr.ranked.find(r => r.id === 'gr');
  assert.ok(gr.sameSideRisk && !gr.guaranteedSides, 'Greater + Exalted is not a guaranteed P+S');
  const best = sr.best;
  assert.ok(!best.sameSideRisk && best.sidesControlled, 'chosen route controls the sides: ' + best.id);
  assert.ok(sr.ranked.indexOf(best) < sr.ranked.indexOf(gr), 'a side-controlling route ranks above the risky Greater');
});

test('1b. The plan step for a risky Greater is marked random, with same-side risk, branches and a next safe step for each', () => {
  // free P2 S1, Greater forced by the cost mode is not needed: check the branch model directly and on the advisor text.
  const br = Engine.exaltBranches({ Prefix: 2, Suffix: 1 }, { Prefix: { life: 1 }, Suffix: { lightning_res: 1 } }, { adds: 2, side: null }, 1);
  const types = br.map(b => b.type);
  assert.deepEqual(types, ['desired', 'partial', 'bad']);
  assert.deepEqual(br.find(b => b.type === 'bad').sides, ['Suffix'], 'a miss on the only free Suffix blocks the Suffix target');
  const full = Engine.exaltBranches({ Prefix: 1, Suffix: 1 }, { Prefix: { life: 1 }, Suffix: { lightning_res: 1 } }, { adds: 2, side: null }, 1);
  assert.ok(full.some(b => b.type === 'dead_end'), 'filling every free slot at once can end the craft');
  const an = Engine.evaluate(item('Rare', [MS, COLD]));
  const ex = an.strategies.optimal.steps.find(s => s.kind === 'exalt');
  assert.ok(ex.random && ex.branches.length >= 2);
  const d = Advisor.describeStep(ex, an);
  assert.ok(d.random && d.branches.every(b => b.text.length > 20), 'every branch names what to do next');
  assert.ok(!/Prefix \+ Suffix\)/.test(d.title), 'title does not promise one Prefix and one Suffix: ' + d.title);
  assert.match(d.title, /Попытка/);
});

test('2. One Prefix + one Suffix target is checked as that exact combination', () => {
  const st = { free: { Prefix: 2, Suffix: 2 }, needs: NEEDS };
  for (const id of ['gr', 'ex_ex', 'sin_dex', 'dex_dex']) {
    const pats = Omens.sidePatterns(st, route(id));
    const exact = pats.filter(p => p.Prefix === 1 && p.Suffix === 1);
    if (id === 'sin_dex') assert.deepEqual(pats.map(p => [p.Prefix, p.Suffix]), [[1, 1]], 'Sinistral + Dextral: exactly one per side');
    if (id === 'dex_dex') assert.equal(exact.length, 0, 'two Dextral adds can never give P+S');
    if (id === 'gr' || id === 'ex_ex') assert.ok(exact.length === 1 && pats.length === 3, id + ': P+S is one of three side layouts');
  }
  // Free P1 S1 with Greater: both adds are forced one per side — no side Omen needed.
  const forced = Omens.sidePatterns({ free: { Prefix: 1, Suffix: 1 }, needs: NEEDS }, route('gr'));
  assert.deepEqual(forced.map(p => [p.Prefix, p.Suffix]), [[1, 1]]);
});

test('3. No invented probability: odds stay unknown and the step texts carry no percentage', () => {
  for (const mods of [[MS, COLD], [MS, LIFE, COLD], [MS, LIFE, INC, COLD, FIRE, REGEN]]) {
    const an = Engine.evaluate(item('Rare', mods));
    for (const k of ['safe', 'optimal', 'high']) for (const st of an.strategies[k].steps) {
      if (st.odds) { assert.equal(st.odds.status, 'unknown'); assert.equal(st.odds.probability, undefined); }
      const d = Advisor.describeStep(st, an);
      for (const t of [d.short, d.exact, d.condition, ...(d.patterns || []), ...(d.branches || []).map(b => b.text)].filter(Boolean)) assert.ok(!PCT.test(t), k + '/' + st.kind + ': ' + t);
      if (st.kind === 'exalt') assert.match(d.exact, /неизвестна/);
    }
  }
});

test('4. Good Movement Speed and Resistances are KEEP; Life Regeneration is the replacement candidate', () => {
  const it = item('Rare', [MS, LIFE, INC, COLD, FIRE, REGEN]);
  const an = Engine.evaluate(it);
  const rec = re => an.quality.find(q => re.test(it.mods[q.index].text)).rec;
  assert.equal(rec(/Movement Speed/), 'KEEP'); assert.equal(rec(/Cold Resistance/), 'KEEP'); assert.equal(rec(/Fire Resistance/), 'KEEP');
  assert.ok(['REPLACE', 'CONDITIONAL'].includes(rec(/Regeneration/)));
  for (const k of ['safe', 'optimal', 'high']) for (const st of an.strategies[k].steps) {
    if (st.removes) assert.ok(!/Movement Speed|Resistance/.test(it.mods[st.removes.index].text), k + ' never targets a KEEP mod for removal');
    if (st.kind === 'forgemark') assert.ok(/Regeneration/.test(it.mods[st.removes.index].text));
  }
});

test('5. Forgemark in Safe only for junk (5.8.0); in Optimal only for junk mods (5.6.2 user rule); Abyss in Optimal only as a compared route that adds to a free slot', () => {
  // (Optimal Craft TZ supersedes "no Abyss in Optimal": Abyss is analysed for every compatible item and used when it wins.)
  const cases = [[MS, LIFE, INC, COLD, FIRE, REGEN], [MS, LIFE, INC, COLD, FIRE, STR], [MS, LIFE, COLD, FIRE, LIGHT], [MS, LIFE, INC, COLD]];
  for (const mods of cases) {
    const an = Engine.evaluate(item('Rare', mods));
    const safe = an.strategies.safe.steps.filter(s => !s.optional).map(s => s.kind);
    assert.ok(!safe.some(x => ['desecrate', 'abyss_replace', 'reveal', 'upgrade'].includes(x)), 'safe: ' + safe.join(','));
    // 5.8.0 user rule: junk is never kept — Safe also uses the bench, and only for junk mods
    for (const f of an.strategies.safe.steps.filter(s => s.kind === 'forgemark')) assert.ok((an.quality.find(x => x.index === f.removes.index) || {}).factors.junk, 'safe forgemark only for junk');
    const o = an.strategies.optimal; const req = o.steps.filter(s => !s.optional);
    // 5.6.2 user rule: Optimal sends junk mods (REPLACE) to Varric's Reforging Bench — only those, and always via Reforging
    assert.ok(!req.some(s => ['abyss_replace', 'upgrade'].includes(s.kind)), 'optimal: ' + req.map(s => s.kind).join(','));
    for (const f of req.filter(s => s.kind === 'forgemark')) { assert.equal((an.quality.find(x => x.index === f.removes.index) || {}).rec, 'REPLACE'); assert.ok(req.some(s => s.kind === 'reforge')); }
    for (const d of req.filter(s => s.kind === 'desecrate')) { assert.deepEqual(d.atRisk, []); assert.equal(d.removes, null); assert.ok(d.abyssTargets > 0); assert.ok(o.abyss.decision.used); }
    assert.ok(o.abyss && o.abyss.decision && o.abyss.decision.code, 'Abyss decision recorded');
  }
});

test('6. Life Regeneration replacement: bench first (5.6.2); without the bench a choice with reasons, mods at risk and randomness per method', () => {
  const plain = Engine.evaluate(item('Rare', [MS, LIFE, INC, COLD, FIRE, REGEN]));
  const fmk = plain.strategies.optimal.steps.find(s => s.kind === 'forgemark');
  assert.ok(fmk && /Regeneration/.test(plain.item.mods[fmk.removes.index].text), 'junk Regeneration → Forgemark');
  const it = item('Rare', [MS + ' (fractured)', LIFE, INC, COLD, FIRE, REGEN]); // a Fractured mod: no Forgemark possible
  const an = Engine.evaluate(it);
  const ro = an.strategies.optimal.steps.find(s => s.kind === 'replace_options');
  assert.ok(ro, 'a replacement decision step exists');
  assert.ok(/Regeneration/.test(it.mods[ro.removes.index].text));
  assert.ok(ro.decision && ro.random);
  const methods = ro.options.map(o => o.method);
  assert.ok(methods.includes('annul_exalt'), 'ordinary-currency option is always compared: ' + methods.join(','));
  if (methods.includes('forgemark')) {
    const fm = ro.options.find(o => o.method === 'forgemark');
    assert.equal(fm.removal, 'exact'); assert.equal(fm.result, 'random_fractured'); assert.ok(fm.permanent && fm.newMechanic);
  }
  for (const o of ro.options.filter(o => o.removal === 'random')) assert.ok(o.keepersAtRisk >= 1, o.method + ' names the KEEP mods at risk');
  const d = Advisor.describeStep(ro, an);
  assert.match(d.reason, /заменяемый/); assert.match(d.reason, /KEEP/);
  assert.match(d.risk, /ни один способ не гарантирует/);
  assert.ok(d.options.length === ro.options.length && d.options.every(o => o.text.length > 30));
  assert.ok(d.options.some(o => /Fractured — навсегда/.test(o.text)) || !methods.includes('forgemark'), 'Forgemark option states that the result is random and permanent');
});

test('7. Plan descriptions are short on the card; details are separate', () => {
  const an = Engine.evaluate(item('Rare', [MS, COLD]));
  for (const st of an.strategies.optimal.steps) {
    const d = Advisor.describeStep(st, an);
    assert.ok(d.short && d.short.length <= 60, 'short risk: ' + d.short);
    assert.ok(d.action.length <= 160, 'action is one line: ' + d.action);
    assert.ok(d.reason.length > d.short.length, 'the long reason lives in details');
  }
  const steps = an.strategies.optimal.steps.filter(s => !s.optional);
  const firstRandom = steps.findIndex(s => s.random);
  steps.forEach((s, i) => { if (i > firstRandom && firstRandom >= 0) assert.ok(s.conditional, 'step after a random step is conditional'); });
});

test('8. Re-paste: new revision, counts and Craft Progress follow the new item', () => {
  const m = new Map(); const storage = { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) };
  const st = State.createStore({ storage });
  const H = 'Item Class: Boots\nRarity: Rare\nKraken Track\nFaithful Leggings\n--------\nItem Level: 81\n--------\n';
  st.commit(H + MS + '\n' + COLD); const a = st.current(); const anA = Engine.evaluate(a.item);
  const res = st.commit(H + MS + '\n' + LIFE + '\n' + COLD); const b = st.current(); const anB = Engine.evaluate(b.item);
  assert.equal(res.status, 'new'); assert.equal(b.seq, a.seq + 1);
  assert.equal(anA.capacity.current, 2); assert.equal(anB.capacity.current, 3);
  assert.equal(anB.capacity.freePrefixes, anA.capacity.freePrefixes - 1);
  assert.equal(anB.strategies.optimal.steps[0].before.count, 3, 'the plan restarts from the pasted state');
  const d = Advisor.diff(a.item, anA.strategies.optimal, b.item);
  assert.equal(d.added.length, 1); assert.match(d.added[0], /Life/);
});

console.log('\n' + passed + '/' + (passed + failed) + ' final-TZ tests passed');
process.exit(failed ? 1 : 0);
