// Optimal Craft rework — Tests A–F (Greater / Perfect choice, Abyss analysis, whole-route comparison, recalculation).
// Usage: node tests/optimal.test.cjs   ·   PCL_SNAPSHOT=./src/data-snapshot.js node tests/optimal.test.cjs
const assert = require('node:assert/strict');
const path = require('node:path');
globalThis.PCL = {};
for (const m of ['i18n-dict.js', 'i18n.js', 'data.js', 'parser.js', 'state.js', 'emulator.js', 'calc.js', 'omens.js', 'quality.js', 'engine.js', 'advisor.js']) require(path.join(__dirname, '..', 'src', m));
const { Parser, Engine, Omens, Data, Emulator, Advisor } = globalThis.PCL;
let passed = 0, failed = 0;
const test = (name, fn) => { try { fn(); passed++; console.log('PASS ' + name); } catch (e) { failed++; console.log('FAIL ' + name + '\n     ' + (e.stack || e.message).split('\n').slice(0, 4).join('\n     ')); } };
const item = (mods, opts = {}) => Parser.parse('Item Class: ' + (opts.cls || 'Boots') + '\nRarity: ' + (opts.rarity || 'Rare') + '\nT\n' + (opts.base || 'Faithful Leggings') + '\n--------\nItem Level: ' + (opts.ilvl || 81) + '\n--------\n' + mods.join('\n'));
const MS = '30% increased Movement Speed', LIFE = '+125 to maximum Life', COLD = '+37% to Cold Resistance', FIRE = '+33% to Fire Resistance', LIGHT = '+38% to Lightning Resistance',
  INC = '85% increased Armour and Energy Shield', REGEN = '3 Life Regeneration per second';
// synthetic pool for rule tests: category 'low' only has tiers below level 35, 'high' reaches 80
const fam = (id, side, cat, levels) => ({ id, side, category: cat, group: id, tiers: levels.map((l, i) => ({ tier: i + 1, ilvl: l, mod_id: id + l })) });
const POOL = { families: [fam('lowP', 'Prefix', 'low', [1, 12, 24, 30]), fam('hiP', 'Prefix', 'high', [1, 20, 40, 60, 80]), fam('otherP', 'Prefix', 'other', [1, 50, 75]),
  fam('hiS', 'Suffix', 'high2', [5, 36, 55, 70]), fam('fillS', 'Suffix', 'fill', [2, 40])], specialFamilies: { desecrated: [] } };
const ctxOf = (o) => Object.assign({ itemClass: 'Boots', pool: POOL, profile: null, target: { Prefix: [], Suffix: [] }, ilvl: 81, optimizer: { mode: 'resource', prices: null } }, o);
const emptyState = { rarity: 'Rare', P: [], S: [], unknown: 0 };

test('A — two free Prefixes, targets one Prefix + one Suffix: no blind slam that can fill both Prefixes; both sides and blocking risk computed', () => {
  // model level: free P2 S2, needs P1 + S1 → Greater + Exalted can put both mods on Prefix and leave the Suffix target without a mod
  const sr = Omens.search({ free: { Prefix: 2, Suffix: 2 }, needs: { Prefix: { life: 1 }, Suffix: { lightning_res: 1 } } });
  const gr = sr.ranked.find(r => r.id === 'gr');
  assert.ok(gr.sameSideRisk && gr.patterns.some(p => p.Prefix === 2 && p.unmet.Suffix === 1));
  assert.ok(!sr.best.sameSideRisk, 'chosen route: ' + sr.best.id);
  // plan level: every Optimal add step on an item with two free Prefixes carries side layouts and outcome branches, never same-side risk
  for (const mods of [[MS, COLD, FIRE], [MS, COLD], [MS, LIFE, COLD]]) {
    const o = Engine.evaluate(item(mods)).strategies.optimal;
    for (const st of o.steps.filter(x => x.kind === 'exalt')) { assert.ok(!st.sameSideRisk, mods.join('|')); assert.ok(st.patterns && st.patterns.length && st.branches && st.branches.length); }
    assert.ok(o.routes.every(r => r.chosen ? !r.metrics.sideBlock : true));
  }
});

test('B — Exalted vs Greater vs Perfect: minimum Modifier Level from the data and target availability decide', () => {
  const tiers = Data.orbTiers('exalted').map(c => [c.id, c.minModLevel || 0]);
  assert.deepEqual(tiers.map(t => t[0]), ['exalted', 'greater-exalted', 'perfect-exalted']);
  assert.ok(tiers[1][1] > 0 && tiers[2][1] > tiers[1][1], 'levels from the game data: ' + JSON.stringify(tiers));
  // a needed mod that only exists below the Greater level → the normal Exalted is kept, with the reason
  const lose = Engine.orbChoice(ctxOf(), { rarity: 'Rare', P: [{ existing: true, family: 'otherP', category: 'other', verdict: 'core', tier: 1 }], S: [{ existing: true, family: 'hiS', category: 'high2', quality: 'KEEP', tier: 2 }], unknown: 0 }, 'exalted', ['Prefix'], ['low']);
  assert.equal(lose.chosen, 'exalted'); assert.equal(lose.why, 'loses_target');
  assert.deepEqual(lose.rows[1].lost, ['low']);
  // Master TZ v2: Greater / Perfect are not automatic — on a weak item the normal version is kept (gate), on a good item
  // (most valuable mods T1–T3) the highest version that keeps every target and does not lower the target share is chosen
  const weak = Engine.orbChoice(ctxOf(), emptyState, 'exalted', ['Prefix'], ['high']);
  assert.equal(weak.chosen, 'exalted'); assert.equal(weak.why, 'gate_low_quality');
  const good = { rarity: 'Rare', P: [{ existing: true, family: 'otherP', category: 'other', verdict: 'core', tier: 1 }], S: [{ existing: true, family: 'hiS', category: 'high2', quality: 'KEEP', tier: 2 }], unknown: 0 };
  const keep = Engine.orbChoice(ctxOf(), good, 'exalted', ['Prefix'], ['high']);
  assert.ok(keep.gate.ok); assert.notEqual(keep.chosen, 'exalted'); assert.equal(keep.rows.find(r => r.id === keep.chosen).why, 'narrower_pool');
  // with market prices: a much more expensive Greater loses to the normal one
  const dear = Engine.orbChoice(ctxOf({ optimizer: { prices: { exalted: 1, 'greater-exalted': 50, 'perfect-exalted': 500 } } }), good, 'exalted', ['Prefix'], ['high']);
  assert.equal(dear.chosen, 'exalted'); assert.equal(dear.why, 'too_expensive');
  // Item Level below the minimum level → not usable
  const low = Engine.orbChoice(ctxOf({ ilvl: 30 }), good, 'exalted', ['Prefix'], ['high']);
  assert.equal(low.chosen, 'exalted'); assert.ok(low.rows.slice(1).every(r => r.why === 'ilvl'));
  // the same check runs for Transmutation, Augmentation, Regal and Chaos
  for (const base of ['transmute', 'augment', 'regal', 'chaos']) { const c = Engine.orbChoice(ctxOf(), emptyState, base, ['Suffix'], ['high2']); assert.equal(c.rows.length, 3, base); }
  // on a real item the plan step records the comparison and a readable reason; nothing promises a tier or a mod
  const st = Engine.evaluate(item([MS, COLD])).strategies.safe.steps.find(s => s.kind === 'exalt');
  assert.ok(st.orb && st.orb.rows.length === 3);
  assert.ok(st.components.some(c => c.id === st.orb.chosen));
  const why = Advisor.orbWhy(st.orb, { item: { itemLevel: 81 } });
  assert.ok(why.length > 20 && !/гарантир/.test(why.replace(/не гарантир/g, '')), why);
});

test('C — suitable Rare: Abyss candidate analysed (bone, pools, slots, omens, Reveal) and compared with the ordinary route', () => {
  const an = Engine.evaluate(item([MS, COLD]));
  const o = an.strategies.optimal;
  assert.ok(o.abyss.compatible && o.abyss.bone && o.abyss.sides.length === 2 && o.abyss.omens.length && o.abyss.reveal.options === 3);
  assert.ok(o.abyss.sides.every(s => typeof s.candidates === 'number' && typeof s.targets === 'number' && s.effect));
  const ids = o.routes.map(r => r.id);
  assert.ok(ids.includes('ordinary'), ids.join(','));
  assert.ok(o.routes.length >= 2 || o.abyss.decision.code !== 'better_control', 'an Abyss route is built when Abyss is applicable');
  assert.ok(Advisor.routeSummary(o).abyss.length > 10);
  // Magic items: Abyss is reported as available after Regal (Desecration needs a Rare)
  const mag = Engine.evaluate(item([MS], { rarity: 'Magic' })).strategies.optimal;
  assert.ok(mag.abyss.reasons.includes('after_regal') || mag.abyss.decision.code === 'after_regal' || mag.steps.some(s => s.kind === 'desecrate'));
});

test('D — valuable KEEP mods: no random-removal Abyss; Forgemark only on the junk mod (5.6.2), never on a KEEP mod', () => {
  const it = item([MS, LIFE, INC, COLD, FIRE, REGEN]);
  const an = Engine.evaluate(it);
  const o = an.strategies.optimal;
  assert.ok(!o.steps.some(s => !s.optional && s.kind === 'abyss_replace'));
  for (const f of o.steps.filter(s => s.kind === 'forgemark')) { const q = an.quality.find(x => x.index === f.removes.index); assert.equal(q.rec, 'REPLACE'); assert.deepEqual(f.atRisk, []); }
  assert.ok(o.abyss.sides.every(s => s.effect === 'removes_random'), 'a full item: Bone would remove a random mod');
  assert.ok(o.abyss.sides.some(s => s.keepersAtRisk > 0), 'the KEEP mods at risk are counted');
  assert.equal(o.abyss.decision.used, false);
  const ro = o.steps.find(s => s.kind === 'replace_options');
  if (ro) for (const opt of ro.options.filter(x => x.removal === 'random')) assert.ok(opt.keepersAtRisk >= 1, opt.method);
});

test('E — Abyss pool without the needed mods is never the best route', () => {
  const ctx = ctxOf({ target: { Prefix: [{ category: 'nothere', kind: 'want' }], Suffix: [] }, profile: { prefix: { nothere: 100 }, suffix: {} } });
  const a = Engine.abyssAnalysis(ctx, { rarity: 'Rare', P: [{ existing: true, category: 'high', family: 'hiP' }], S: [{ existing: true, category: 'high2', family: 'hiS' }], unknown: 0 });
  assert.equal(a.status, 'rejected'); assert.ok(a.reasons.includes('no_target'), JSON.stringify(a.reasons));
  // property on real items: whenever Optimal uses Abyss, its desecrated pool holds a missing target and nothing is removed
  const sets = [[MS, COLD], [MS, LIFE, COLD], [MS, COLD, FIRE], [MS, LIFE, COLD, FIRE], [MS, LIFE, COLD, FIRE, LIGHT], [LIFE, COLD], [MS], [COLD, FIRE, LIGHT]];
  for (const mods of sets) {
    const o = Engine.evaluate(item(mods)).strategies.optimal;
    for (const d of o.steps.filter(s => s.kind === 'desecrate')) { assert.ok(d.abyssTargets > 0, mods.join('|')); assert.deepEqual(d.atRisk, []); }
    const rev = o.steps.find(s => s.kind === 'reveal'); if (rev) assert.ok(rev.odds.targets > 0 && rev.odds.desecratedPool);
  }
});

test('F — after a random result the plan is rebuilt from the actual item', () => {
  const it = item([MS, COLD]);
  const an = Engine.evaluate(it);
  const res = Emulator.apply(it, 'exalt', {}, Emulator.rng(11)); // one random Exalted result in the emulator
  assert.ok(res.ok && res.item.counts.explicit === 3);
  const an2 = Engine.evaluate(res.item);
  const o2 = an2.strategies.optimal;
  assert.equal(o2.steps[0].before.count, 3, 'new plan starts from the real 3-mod item');
  assert.notEqual(JSON.stringify(o2.steps.map(s => [s.kind, s.before.count])), JSON.stringify(an.strategies.optimal.steps.map(s => [s.kind, s.before.count])));
  assert.ok(o2.routes.length >= 1 && o2.abyss, 'routes and the Abyss analysis are recomputed too');
});

test('Optimal compares whole sequences and explains the choice', () => {
  const o = Engine.evaluate(item([MS, LIFE, COLD, FIRE])).strategies.optimal;
  assert.ok(o.routes.length >= 1 && o.routes.filter(r => r.chosen).length === 1);
  for (const r of o.routes) for (const k of ['keepRisk', 'sideBlock', 'reachesFull', 'plannedTargets', 'blindAdds', 'choiceSteps', 'resources']) assert.ok(k in r.metrics, k);
  const sorted = o.routes.slice().map(r => ({ metrics: r.metrics })).sort(Engine.compareRoutes);
  assert.deepEqual(sorted[0].metrics, o.routes[0].metrics, 'chosen = best by the comparison');
  const sum = Advisor.routeSummary(o); assert.ok(sum.routes.length === o.routes.length && sum.abyss);
  if (o.routes.length > 1) assert.ok(o.alternative && sum.alternative, 'a fallback route is named');
});

console.log('\n' + passed + '/' + (passed + failed) + ' Optimal Craft tests passed');
process.exit(failed ? 1 : 0);
