// v4 tests — Omen Optimizer (Phase 1). Further phases append their own sections below.
// Usage: node tests/v4.test.cjs
const assert = require('node:assert/strict');
const path = require('node:path');
globalThis.PCL = {};
const MODS = ['data.js', 'parser.js', 'state.js', 'emulator.js', 'calc.js', 'omens.js', 'quality.js', 'engine.js', 'advisor.js', 'tools.js'];
for (const m of MODS) { try { require(path.join(__dirname, '..', 'src', m)); } catch (e) { if (e.code !== 'MODULE_NOT_FOUND') throw e; } }
const { Data, Parser, Engine, Advisor, Emulator, Omens } = globalThis.PCL;

let passed = 0, failed = 0;
const sections = {};
let current = 'misc';
const section = n => { current = n; sections[n] = sections[n] || { p: 0, f: 0 }; console.log('\n== ' + n); };
const test = (name, fn) => {
  sections[current] = sections[current] || { p: 0, f: 0 };
  try { fn(); passed++; sections[current].p++; console.log('PASS ' + name); }
  catch (e) { failed++; sections[current].f++; console.log('FAIL ' + name + '\n     ' + (e.stack || e.message).split('\n').slice(0, 3).join('\n     ')); }
};

const item = (rarity, mods, opts = {}) => Parser.parse('Item Class: ' + (opts.cls || 'Boots') + '\nRarity: ' + rarity + '\n' + (rarity === 'Normal' ? '' : 'Test Name\n') + (opts.base || 'Faithful Leggings') +
  '\n--------\nItem Level: ' + (opts.ilvl || 81) + '\n--------\n' + mods.join('\n'));
const MS = '30% increased Movement Speed', LIFE = '+125 to maximum Life', MANA = '+95 to maximum Mana', COLD = '+37% to Cold Resistance', FIRE = '+33% to Fire Resistance',
  LIGHT = '+38% to Lightning Resistance', STR = '+14 to Strength', INC = '85% increased Armour and Energy Shield', REGEN = '3 Life Regeneration per second', INT = '+25 to Intelligence';

const searchFor = (it, needs, opts = {}) => { const an = Engine.evaluate(it); return Omens.search(Omens.inputFromItem(it, an, Object.assign({ needs }, opts))); };
const row = (sr, id) => sr.ranked.find(r => r.id === id);
const sideOmens = r => r.ops.flatMap(o => o.omens).filter(id => /sinistral|dextral/.test(id));

section('PHASE 1 — OMEN OPTIMIZER');

test('TEST A — two free Suffixes, goal two Suffixes: engine compares Greater+Dextral, Dextral→Exalted, Greater alone', () => {
  // Prefixes 2/3 (one free), Suffixes 1/3 (two free). Only Suffix targets are wanted.
  const sr = searchFor(item('Rare', [MS, LIFE, COLD]), { Prefix: {}, Suffix: { res_fire: 1, res_lightning: 1 } });
  const gd = row(sr, 'gr_dex'), dx = row(sr, 'dex_ex'), g = row(sr, 'gr');
  for (const r of [gd, dx, g]) assert.ok(r && r.feasible && r.model, r && r.id + ' evaluated');
  assert.equal(sr.best.id, 'gr_dex', 'Greater + Dextral + one Exalted is the best route');
  assert.ok(gd.guaranteedSides && gd.resources.nOrbs === 1 && gd.resources.nOmens === 2 && gd.adds === 2);
  assert.equal(g.guaranteedSides, false, 'Greater alone does not guarantee two Suffixes while a Prefix is open');
  assert.equal(dx.guaranteedSides, false, 'the second plain Exalted may land on the Prefix');
  assert.ok(row(sr, 'dex_dex').guaranteedSides && row(sr, 'dex_dex').resources.total > gd.resources.total, 'two Dextral+Exalted costs more resources than Greater+Dextral');
  assert.ok(Math.abs(gd.model.pSideOk - 1) < 1e-9, 'model confirms both adds land on Suffix');
});
test('TEST B — two allowed free slots, side not important → Greater + one Exalted, no side Omen', () => {
  // P: MS, LIFE (1 free, defence wanted) · S: COLD, FIRE (1 free, lightning wanted)
  const it = item('Rare', [MS, LIFE, COLD, FIRE]);
  const an = Engine.evaluate(it, { fillAll: true }); // 5.6.1: 4 useful mods meet the build goals; this checks the fill machinery
  const sr = Omens.search(Omens.inputFromItem(it, an, {}));
  assert.equal(sr.best.id, 'gr'); assert.equal(sideOmens(sr.best).length, 0, 'no Dextral/Sinistral wasted');
  // Optimal compares complete routes (an Abyss route may win); the ordinary-currency route is the one checked here (Safe = ordinary only).
  const step = an.strategies.safe.steps.find(s => s.kind === 'exalt');
  assert.ok(step.components.some(c => c.id === 'omen-greater-exaltation'));
  assert.ok(!step.components.some(c => /sinistral|dextral/.test(c.id)));
  assert.equal(step.adds, 2); assert.deepEqual(step.sides.slice().sort(), ['Prefix', 'Suffix'], 'one per side (forced)');
});
test('Omen: Greater alone — Prefixes full, two Suffix targets', () => {
  const sr = searchFor(item('Rare', [MS, LIFE, INC, COLD]), null);
  assert.equal(sr.best.id, 'gr'); assert.ok(row(sr, 'gr_dex').redundant, 'Dextral is redundant when Prefixes are full');
});
test('Omen: Greater + Dextral (Mobalytics example) — two Suffixes on the emulator', () => {
  const it = item('Rare', [MS, LIFE, COLD]);
  for (let seed = 1; seed <= 30; seed++) {
    const r = Emulator.apply(it, 'exalt', { omens: ['omen-greater-exaltation', 'omen-dextral-exaltation'] }, Emulator.rng(seed));
    assert.ok(r.ok); assert.equal(r.added.length, 2); assert.ok(r.added.every(m => m.side === 'Suffix'));
  }
});
test('Omen: Greater + Sinistral — two Prefixes, marked as inferred (no explicit source example)', () => {
  const sr = searchFor(item('Rare', [MS, COLD]), { Prefix: { life: 1, defence: 1 }, Suffix: {} });
  assert.equal(sr.best.id, 'gr_sin'); assert.ok(sr.best.inferred);
});
test('Omen: Dextral alone — one Suffix wanted, Prefix open without target', () => {
  const sr = searchFor(item('Rare', [MS, LIFE, COLD, FIRE]), { Prefix: {}, Suffix: { res_lightning: 1 } });
  assert.equal(sr.best.id, 'dex'); assert.equal(row(sr, 'gr_dex').feasible, false, 'Greater needs two Suffix slots');
});
test('Omen: Sinistral alone — one Prefix wanted, Suffix open without target', () => {
  const sr = searchFor(item('Rare', [MS, LIFE, COLD, FIRE]), { Prefix: { defence: 1 }, Suffix: {} });
  assert.equal(sr.best.id, 'sin');
});
test('Omen: two free Prefixes only (Suffixes full) → Greater, Sinistral redundant', () => {
  const sr = searchFor(item('Rare', [MS, COLD, FIRE, LIGHT]), null);
  assert.equal(sr.best.id, 'gr'); assert.ok(row(sr, 'gr_sin').redundant); assert.ok(row(sr, 'sin').redundant);
});
test('Omen: two free Suffixes only (Prefixes full) → Greater, not two separate Exalted', () => {
  const sr = searchFor(item('Rare', [MS, LIFE, INC, COLD]), null);
  assert.equal(sr.best.id, 'gr'); assert.ok(row(sr, 'ex_ex').resources.ops > sr.best.resources.ops);
});
test('Omen: one free Prefix and one free Suffix, both wanted → Greater (forced one per side)', () => {
  const sr = searchFor(item('Rare', [MS, LIFE, COLD, FIRE]), null);
  assert.equal(sr.best.id, 'gr'); assert.ok(sr.best.guaranteedSides);
});
test('Omen: only one free slot → Greater not used (undocumented), plain Exalted', () => {
  const sr = searchFor(item('Rare', [MS, LIFE, INC, COLD, FIRE]), null);
  assert.equal(sr.best.id, 'ex'); assert.equal(row(sr, 'gr').feasible, false); assert.ok(row(sr, 'gr').issues[0].includes('двух'));
  assert.ok(row(sr, 'dex').redundant, 'Dextral wasted: Prefixes are full');
  const r = Emulator.apply(item('Rare', [MS, LIFE, INC, COLD, FIRE]), 'exalt', { omens: ['omen-greater-exaltation'] }, Emulator.rng(3));
  assert.equal(r.ok, false); assert.ok(r.undocumented);
});
test('Omen: not enough slots (6/6) → no Exalted route at all', () => {
  const sr = searchFor(item('Rare', [MS, LIFE, INC, COLD, FIRE, LIGHT]), null);
  assert.equal(sr.best, null); assert.ok(sr.ranked.every(r => !r.feasible));
});
test('Omen: incompatible Modifier Groups — fewer eligible groups than adds → Greater infeasible', () => {
  const fams = { Prefix: [], Suffix: [{ id: 'fire_res', group: 'fire_res', category: 'res_fire', tiers: 8 }] };
  const sr = Omens.search({ free: { Prefix: 0, Suffix: 2 }, needs: { Prefix: {}, Suffix: { res_fire: 1 } }, fams });
  assert.equal(row(sr, 'gr').feasible, false); assert.ok(row(sr, 'gr').issues.some(t => /групп/.test(t)));
  assert.equal(sr.best.id, 'ex');
});
test('Omen: Greater not used when only one target is missing (second mod would take a target-less slot)', () => {
  const sr = searchFor(item('Rare', [MS, LIFE, COLD]), { Prefix: {}, Suffix: { res_fire: 1 } });
  assert.notEqual(sr.best.id, 'gr_dex'); assert.notEqual(sr.best.id, 'gr'); assert.equal(sr.best.id, 'dex');
});
test('Cost-Aware: with prices the cheapest per expected useful mod wins; without prices no "cheaper" claim', () => {
  const it = item('Rare', [MS, LIFE, COLD]); const an = Engine.evaluate(it);
  const needs = { Prefix: {}, Suffix: { res_fire: 1, res_lightning: 1 } };
  const none = Omens.search(Omens.inputFromItem(it, an, { needs, mode: 'cost' }));
  assert.equal(none.mode, 'resource'); assert.ok(none.costNote);
  const prices = { exalted: 1, 'omen-dextral-exaltation': 16, 'omen-greater-exaltation': 500, 'omen-sinistral-exaltation': 8 };
  const sr = Omens.search(Omens.inputFromItem(it, an, { needs, mode: 'cost', prices }));
  assert.equal(sr.mode, 'cost'); assert.ok(['dex', 'dex_dex'].includes(sr.best.id), 'expensive Greater → Dextral+Exalted is cheaper per useful mod (got ' + sr.best.id + ')');
  const cheap = Omens.search(Omens.inputFromItem(it, an, { needs, mode: 'cost', prices: Object.assign({}, prices, { 'omen-greater-exaltation': 2 }) }));
  assert.equal(cheap.best.id, 'gr_dex');
});
test('Planner: no redundant side Omen and no repeated Exalted where one Greater fills both slots', () => {
  for (const mods of [[MS, LIFE, INC, COLD], [MS, COLD, FIRE, LIGHT], [MS, LIFE, COLD, FIRE]]) {
    const an = Engine.evaluate(item('Rare', mods));
    for (const k of ['safe', 'optimal', 'high']) for (const s of an.strategies[k].steps.filter(x => x.kind === 'exalt')) {
      const so = s.components.find(c => /sinistral-exaltation|dextral-exaltation/.test(c.id));
      if (so) assert.ok(!s.forcedSide, 'side omen only when both sides are open');
      assert.ok(s.omenSearch && s.omenSearch.rows.length >= 10, 'every Exalted step carries the compared routes');
    }
  }
});

section('PHASE 2 — MODIFIER QUALITY ANALYZER');
const { Quality } = globalThis.PCL;
const q = (an, family) => an.quality.find(x => an.item.mods[x.index].family === family);

test('TEST C — low value modifier: Fire/Cold/MS KEEP, low Life Regeneration REPLACE, Forgemark checked with random Fractured result', () => {
  const it = item('Rare', [MS, COLD, FIRE, REGEN]);
  const an = Engine.evaluate(it);
  assert.equal(q(an, 'fire_res').rec, 'KEEP'); assert.equal(q(an, 'cold_res').rec, 'KEEP'); assert.equal(q(an, 'movement_speed').rec, 'KEEP');
  const rg = q(an, 'life_regen'); assert.equal(rg.rec, 'REPLACE'); assert.ok(rg.reasons[0].includes('Life Regeneration'));
  const rep = Quality.replacementOptions(it, an, rg.index);
  const fm = rep.options.find(o => o.id === 'forgemark:incurable-hide');
  assert.ok(fm && !fm.blocked && fm.targeted); assert.ok(fm.outcomes.rows.length > 1 && fm.pUseful > 0 && fm.pUseful < 1, 'result is random, not guaranteed');
  assert.ok(fm.notes.some(n => /Fractured/.test(n))); assert.ok(fm.outcomes.unwanted.length > 0, 'unwanted outcomes are listed');
  assert.equal(rep.gameProbability, 'unknown');
});
test('No automatic removal of everything outside the main priority list', () => {
  // Suffix side not full → nothing competes for slots → utility mods are NEUTRAL/CONDITIONAL, not REPLACE
  const an = Engine.evaluate(item('Rare', [MS, COLD, STR]));
  // 5.6.2 user rule: resistances beat attributes — Strength is junk while a resistance is missing (not "everything else")
  assert.equal(q(an, 'strength').rec, 'REPLACE'); assert.ok(q(an, 'strength').factors.resistRule);
  // 5.7.0 user rule: Stun Threshold is one of the worst mods — junk on any gear, whatever the slot situation
  { const st = q(Engine.evaluate(item('Rare', [MS, COLD, '+150 to Stun Threshold'])), 'stun_threshold'); assert.equal(st.rec, 'REPLACE'); assert.equal(st.factors.junk, 'stun_threshold'); }
  // only the junk Strength is removed, and only at the bench (exact, never a random removal)
  const st = an.strategies.optimal.steps.filter(s => s.removes);
  assert.ok(st.every(s => s.kind === 'forgemark' && q(an, 'strength').index === s.removes.index), st.map(s => s.kind).join(','));
  // with a full Suffix side and missing resistances the same mods compete for the slot → REPLACE
  const full = Engine.evaluate(item('Rare', [MS, COLD, '+150 to Stun Threshold', STR]));
  assert.equal(q(full, 'strength').rec, 'REPLACE'); assert.ok(q(full, 'strength').factors.competition);
});
test('TEST D — Life build: good Maximum Life is never junk (KEEP on Life build, CONDITIONAL when build unknown)', () => {
  const it = item('Rare', [MS, LIFE, INC, COLD, FIRE, LIGHT]);
  assert.equal(q(Engine.evaluate(it, { purpose: 'life' }), 'life_flat').rec, 'KEEP');
  assert.equal(q(Engine.evaluate(it), 'life_flat').rec, 'CONDITIONAL');
  assert.notEqual(q(Engine.evaluate(it, { purpose: 'es' }), 'life_flat').rec, 'KEEP');
});
test('Maximum Life vs Life Regeneration are different categories with different defaults', () => {
  const an = Engine.evaluate(item('Rare', [MS, LIFE, COLD, REGEN]));
  assert.equal(q(an, 'life_flat').factors.category, 'life'); assert.equal(q(an, 'life_regen').factors.category, 'regen');
  assert.notEqual(q(an, 'life_flat').rec, 'REPLACE'); assert.equal(q(an, 'life_regen').rec, 'REPLACE');
});
test('TEST E — Regeneration build: Life Regeneration is not removed automatically', () => {
  const it = item('Rare', [MS, LIFE, INC, COLD, FIRE, REGEN]);
  const an = Engine.evaluate(it, { purpose: 'regen' });
  assert.notEqual(q(an, 'life_regen').rec, 'REPLACE');
  for (const k of ['safe', 'optimal', 'high']) assert.ok(!an.strategies[k].steps.some(s => s.removes && it.mods[s.removes.index] && it.mods[s.removes.index].family === 'life_regen'));
  // the default profile replaces it
  const def = Engine.evaluate(it);
  assert.ok(def.strategies.optimal.steps.some(s => s.removes && it.mods[s.removes.index].family === 'life_regen'));
});
test('TEST F — Forgemark replacement route: Incurable Hide → Greater Forgemark → Varric\'s Reforging Bench → Fractured', () => {
  const it = item('Rare', [MS, LIFE, INC, COLD, FIRE, REGEN]);
  const an = Engine.evaluate(it);
  const idx = it.mods.findIndex(m => m.family === 'life_regen');
  const rep = Quality.replacementOptions(it, an, idx);
  const fm = rep.options.find(o => o.id === 'forgemark:incurable-hide');
  assert.ok(fm.outcomes.rows.every(r => r.side === 'Suffix'));
  assert.ok(fm.name.includes('Greater Forgemark') && fm.outcomes.rows.length > 0);
  let fr = Emulator.apply(it, 'forgemark', { material: 'incurable-hide', target: idx }, Emulator.rng(5));
  assert.ok(fr.ok && fr.item.mods.some(m => m.marker === 'forgemark' && m.minModLevel === 35));
  const rf = Emulator.apply(fr.item, 'reforge', {}, Emulator.rng(5));
  assert.ok(rf.ok); const nm = rf.reforged[0].to; assert.ok(nm.fractured && nm.side === 'Suffix' && nm.modLevel >= 35);
  assert.ok(rep.verdict.length > 20 && !/гарантир(ует|ованно) замен/.test(rep.verdict.replace('не гарантирована', '')));
});
test('KEEP / REPLACE overrides and LOCKED: optimizer avoids destroying a LOCKED mod, confirmation when unavoidable', () => {
  const it = item('Rare', [MS, LIFE, INC, COLD, FIRE, REGEN]);
  const iMana = it.mods.findIndex(m => m.family === 'life_regen');
  const an = Engine.evaluate(it, { labels: { [iMana]: 'KEEP' } });
  assert.equal(an.quality.find(x => x.index === iMana).rec, 'KEEP'); assert.ok(an.quality.find(x => x.index === iMana).reasons[0].includes('вручную'));
  // lock Fire; mark Cold as REPLACE → a random Suffix removal could hit the locked Fire
  const iFire = it.mods.findIndex(m => m.family === 'fire_res'), iCold = it.mods.findIndex(m => m.family === 'cold_res');
  const it2 = item('Rare', [MS, LIFE, INC, COLD, FIRE, '+20% to Chaos Resistance'], { ilvl: 81 });
  const iF2 = it2.mods.findIndex(m => m.family === 'fire_res'), iC2 = it2.mods.findIndex(m => m.family === 'cold_res');
  const an2 = Engine.evaluate(it2, { labels: { [iF2]: 'LOCKED', [iC2]: 'REPLACE' } });
  assert.ok(an2.quality.find(x => x.index === iF2).locked);
  for (const k of ['optimal', 'high']) for (const st of an2.strategies[k].steps) {
    if (st.removes) assert.notEqual(st.removes.index, iF2, 'never targets the LOCKED mod');
    if (st.atRisk && st.atRisk.some(m => m.index === iF2)) assert.ok(st.requiresConfirm, 'confirmation required when a LOCKED mod is at risk');
  }
  assert.ok(iFire >= 0 && iCold >= 0);
});
test('Weapons do not use armour priorities', () => {
  assert.equal(Quality.roleOf('res_fire', 'Two Hand Maces', 'unknown'), 'replace');
  assert.equal(Quality.roleOf('damage', 'Two Hand Maces', 'unknown'), 'keep');
  assert.equal(Quality.roleOf('damage', 'Boots', 'unknown'), 'replace');
  assert.equal(Quality.roleOf('res_fire', 'Boots', 'unknown'), 'keep');
});
test('Resistance is not judged useless from other gear when character data is absent', () => {
  const an = Engine.evaluate(item('Rare', [MS, COLD, FIRE, LIGHT]));
  for (const f of ['fire_res', 'cold_res', 'lightning_res']) assert.notEqual(q(an, f).rec, 'REPLACE');
});

section('PHASES 3–8 — CRAFTING TOOLS (logic)');
const { Tools, Calc, State } = globalThis.PCL;
const MAGIC = 'Item Class: Boots\nRarity: Magic\nCheetah\'s Faithful Leggings of the Ice\n--------\nItem Level: 81\n--------\n' + MS + '\n' + COLD;

test('TEST G — AI Crafting Coach shows exactly one next action and recalculates after a new paste', () => {
  const it = item('Rare', [MS, LIFE, COLD, FIRE]);
  const an = Engine.evaluate(it, { strategy: 'safe', fillAll: true }); // ordinary-currency route; "fill every slot" (4 useful mods already meet the goals)
  const v = Tools.coach({ an });
  assert.equal(v.status, 'ok'); assert.ok(v.main && v.main.title && v.main.components.length); assert.equal(v.stepNo, 1);
  assert.ok(v.main.components.some(c => c.id === 'omen-greater-exaltation'), 'Coach uses the optimized omen combination');
  assert.ok(v.why.length >= 2 && v.why.some(t => /Сравнение Omens/.test(t)));
  // paste: the step worked as planned (+2 mods) → next step differs
  const after = item('Rare', [MS, LIFE, INC, COLD, FIRE, LIGHT]);
  const chk = Tools.coachCheck(an, an.recommended, after);
  assert.equal(chk.status, 'as_planned');
  const v2 = Tools.coach({ an: chk.newAn });
  assert.notEqual(v2.main ? v2.main.title : v2.status, v.main.title);
});
test('Coach failure handling: off-target / losses analysed, recovery and continue-vs-restart compared', () => {
  const it = item('Rare', [MS, LIFE, INC, COLD, FIRE, REGEN]);
  const an = Engine.evaluate(it);
  const step = an.strategies.optimal.steps[0]; // Final TZ: a full item's replacement is an optional decision step, not an automatic one
  // simulate a bad outcome: Fire (KEEP) lost, a junk mod appeared
  const bad = item('Rare', [MS, LIFE, INC, COLD, REGEN, '+14 to Strength']);
  const chk = Tools.coachCheck(an, 'optimal', bad);
  assert.ok(['unexpected', 'off_target'].includes(chk.status), chk.status);
  assert.ok(chk.valuableLost.some(l => /Fire/.test(l.text)));
  assert.ok(chk.recovery.length === 3 && chk.compare && chk.compare.continue && chk.compare.restart);
  assert.ok(['continue', 'restart'].includes(chk.compare.recommend)); assert.ok(chk.explain.length > 40);
  assert.ok(step);
});
test('TEST H — What-If compares several routes, each on its own copy; the real item is not modified', () => {
  const it = item('Rare', [MS, LIFE, REGEN]);
  const before = JSON.stringify(Emulator.serialize(it));
  const an = Engine.evaluate(it);
  const routes = Tools.presetRoutes(it, an);
  assert.ok(routes.length >= 3, 'got ' + routes.map(r => r.name).join(' | '));
  const names = routes.map(r => r.name).join(' | ');
  assert.ok(/Greater \+ Exalted/.test(names) && /Greater \+ Dextral/.test(names) && /Reforging/.test(names), names);
  const res = routes.map(r => Tools.runWhatIf(it, an, r, { trials: 400, seed: 7 }));
  assert.equal(JSON.stringify(Emulator.serialize(it)), before, 'Current Item untouched');
  for (const r of res) { assert.equal(r.trials, 400); assert.equal(r.gameProbability, 'unknown'); assert.ok(r.pRoute !== null && r.appear.length); }
  const fm = res.find(r => /Reforging/.test(r.route));
  assert.ok(fm.pFractJunk > 0, 'Forgemark route shows the risk of a junk Fractured result');
  assert.equal(fm.lost.find(l => /Regeneration/.test(l.mod)).p, 1, 'the chosen mod is always removed');
  assert.equal(fm.pLostKeep, 0, 'Forgemark never touches KEEP mods');
  const cmp = Tools.compareWhatIf(res); assert.ok(cmp && /Monte Carlo/.test(cmp.text));
  // same seed → same numbers
  assert.deepEqual(Tools.runWhatIf(it, an, routes[0], { trials: 200, seed: 3 }).appear, Tools.runWhatIf(it, an, routes[0], { trials: 200, seed: 3 }).appear);
});
test('TEST I — Batch Simulator: identical results for the same seed, also when stopped and continued', () => {
  const it = Parser.parse(MAGIC); const an = Engine.evaluate(it, { fillAll: true }); // the long 6/6 route gives a varied sample
  const cfg = Tools.batchConfig(it, an, 'route:optimal', { seed: 12345, runs: 600 });
  const one = Tools.batchSummary(Tools.batchRun(it, Tools.batchState(cfg), 600));
  const st = Tools.batchState(Tools.batchConfig(it, an, 'route:optimal', { seed: 12345, runs: 600 }));
  Tools.batchRun(it, st, 137); Tools.batchRun(it, st, 250); Tools.batchRun(it, st, 1000); // stop / continue in uneven chunks
  const two = Tools.batchSummary(st);
  for (const k of ['successRate', 'full66', 'avgAttempts', 'medianAttempts']) assert.equal(two[k], one[k], k);
  assert.deepEqual(two.targetAffixes.hist, one.targetAffixes.hist); assert.deepEqual(two.best, one.best); assert.deepEqual(two.worst, one.worst);
  const other = Tools.batchSummary(Tools.batchRun(it, Tools.batchState(Tools.batchConfig(it, an, 'route:optimal', { seed: 999, runs: 600 })), 600));
  assert.notDeepEqual(other.targetAffixes.hist, one.targetAffixes.hist, 'another seed gives another sample');
  assert.equal(one.exact.p, null); assert.ok(/Monte Carlo/.test(one.monteCarlo.note)); assert.ok(one.ci95[0] <= one.successRate && one.successRate <= one.ci95[1]);
  assert.ok(one.medianAttempts !== null && one.best.mods.length && one.worst.mods.length);
});
test('Batch uses the same engine as the plan (adaptive mode re-plans with Engine.evaluate)', () => {
  const it = Parser.parse(MAGIC); const an = Engine.evaluate(it);
  const cfg = Tools.batchConfig(it, an, 'plan:optimal', { seed: 1, runs: 30 });
  assert.equal(cfg.mode, 'adaptive'); assert.equal(cfg.strategy, 'optimal');
  const s = Tools.batchSummary(Tools.batchRun(it, Tools.batchState(cfg), 30));
  assert.equal(s.runs, 30); assert.ok(s.family.label);
  const wr = Tools.presetRoutes(item('Rare', [MS, LIFE, COLD, REGEN]), Engine.evaluate(item('Rare', [MS, LIFE, COLD, REGEN])));
  const fmc = Tools.batchConfig(item('Rare', [MS, LIFE, COLD, REGEN]), Engine.evaluate(item('Rare', [MS, LIFE, COLD, REGEN])), { kind: 'whatif', route: wr.find(r => /Reforging/.test(r.name)) }, { seed: 1, runs: 50 });
  assert.equal(fmc.family.id, 'forgemark');
});
test('TEST J — Abyss Mod Finder: bone by item class, item level and pool', () => {
  const r81 = Tools.abyssFind({ itemClass: 'Boots', baseType: 'Faithful Leggings', itemLevel: 81, side: 'Suffix', family: 'fire_res' });
  assert.equal(r81.recommendedBone.id, 'preserved-rib'); assert.ok(r81.bones.find(b => b.id === 'gnawed-rib').ok === false, 'Gnawed only up to iLvl 64');
  assert.ok(r81.bones.filter(b => b.ok).every(b => /rib/.test(b.id)), 'only Ribs for armour');
  assert.ok(r81.mods.every(m => m.side === 'Suffix') && r81.mods.find(m => m.family === 'fire_res').desired);
  assert.ok(r81.odds.pIn3 > 0 && r81.odds.pIn3 < 1 && r81.odds.pEchoes > r81.odds.pIn3);
  const r60 = Tools.abyssFind({ itemClass: 'Boots', baseType: 'Faithful Leggings', itemLevel: 60 });
  assert.equal(r60.recommendedBone.id, 'gnawed-rib');
  const anc = Tools.abyssFind({ itemClass: 'Boots', baseType: 'Faithful Leggings', itemLevel: 81, grade: 'ancient', side: 'Suffix' });
  assert.equal(anc.recommendedBone.id, 'ancient-rib'); assert.ok(anc.mods.flatMap(m => m.tiers).filter(t => t.reachable).every(t => t.ilvl >= 40));
  const ring = Tools.abyssFind({ itemClass: 'Rings', itemLevel: 80 });
  assert.ok(ring.bones.filter(b => b.ok).every(b => /collarbone/.test(b.id)));
  assert.equal(ring.poolLoaded, Object.values(Data.POOLS).some(p => p.itemClass === 'Rings'), 'pool shown only if really loaded');
  const wpn = Tools.abyssFind({ itemClass: 'Weapons', itemLevel: 80 }); assert.ok(wpn.bones.filter(b => b.ok).every(b => /jawbone/.test(b.id)));
  // real item: other side full → Necromancy not needed; existing desecrated → Light suggested
  const it = item('Rare', [MS, LIFE, INC, COLD]);
  const res = Tools.abyssFind({ itemClass: 'Boots', baseType: 'Faithful Leggings', itemLevel: 81, side: 'Suffix', item: it });
  assert.equal(res.omens.find(o => /necromancy/.test(o.id)).use, false);
  assert.ok(res.well.rules.some(t => /выдумывает/.test(t)));
});
test('TEST K — Modifier Explorer: search by base, tier and requirements; card shows how to get', () => {
  const all = Tools.explore({ baseType: 'Faithful Leggings' });
  const flPool = Data.pool(Data.ITEM_BASES['Faithful Leggings'].pool);
  assert.equal(all.rows.filter(r => r.loaded).length, flPool.families.length);
  const res = Tools.explore({ baseType: 'Faithful Leggings', tags: ['resistance'], side: 'Suffix' });
  assert.deepEqual(res.rows.map(r => r.family).sort(), ['chaos_res', 'cold_res', 'fire_res', 'lightning_res']);
  const t1 = Tools.explore({ baseType: 'Faithful Leggings', tier: 1, itemLevel: 70 });
  assert.ok(!t1.rows.some(r => r.family === 'fire_res'), 'Fire T1 needs iLvl 82');
  assert.ok(Tools.explore({ q: 'movement' }).rows.some(r => r.family === 'movement_speed'));
  const bfCount = Object.values(Data.POOLS).reduce((t, p) => t + ((p.specialFamilies && p.specialFamilies.bloodforged) || []).length, 0);
  assert.equal(Tools.explore({ bloodforged: true }).rows.length > 0, bfCount > 0, 'Bloodforged rows only from loaded data');
  assert.ok(Tools.explore({ crafted: true, baseType: 'Faithful Leggings' }).rows.some(r => r.family === 'life_flat'));
  const card = Tools.modCard(Data.ITEM_BASES['Faithful Leggings'].pool + ':fire_res', { itemLevel: 81 });
  assert.equal(card.tiers.length, 8); assert.ok(card.tiers[0].ilvl === 82 && !card.tiers[0].atIlvl);
  assert.ok(/Unknown/.test(card.spawnWeight)); assert.ok(card.compatibleBases.includes('Faithful Leggings'));
  const methods = card.howToGet.map(h => h.method);
  for (const m of ['Regular Currency', 'Omen-assisted Craft', 'Essence', 'Desecration (Abyss)', 'Forgemark / Reforging']) assert.ok(methods.includes(m), m);
  assert.equal(card.howToGet.find(h => h.method === 'Bloodforged').available, false, 'unavailable method is not shown as working');
  assert.ok(card.source.url && card.version === Data.GAME_VERSION);
});
test('TEST L — Craft Plan Export: full plan with icons, warnings, database version, date; JSON / HTML / PDF', () => {
  const it = item('Rare', [MS, LIFE, INC, COLD, FIRE, REGEN]);
  const an = Engine.evaluate(it);
  const st = State.createStore({ storage: { getItem() { return null; }, setItem() {}, removeItem() {} } });
  const rev = st.commit(Parser.toString ? '' : '').revision || null;
  const x = Tools.exportPlan({ an, rev, strategy: 'optimal', now: '2026-12-18T12:00:00Z' });
  for (const k of ['item', 'target', 'sidePlan', 'steps', 'resources', 'omens', 'bones', 'forgemarks', 'bench', 'risks', 'alternatives', 'probability', 'database', 'createdAt', 'warnings']) assert.ok(k in x, k);
  assert.ok(x.item.baseType && x.item.itemLevel && x.item.mods.length === 6);
  assert.ok(x.steps.length && x.steps.every(s => s.components.length));
  assert.ok(x.resources.some(r => r.icon), 'currency icons included');
  assert.ok(x.warnings.some(w => /случайный/.test(w)), 'random-result warning');
  assert.equal(x.database.game, Data.GAME_VERSION);
  const html = Tools.planHTML(x);
  for (const s of ['Item Overview', 'Current Modifiers', 'Target Modifiers', 'Crafting Steps', 'Resources', 'Risks', 'Alternatives', 'Probability Information', 'Database Version', 'Дата создания плана', '<img']) assert.ok(html.includes(s), s);
  assert.ok(JSON.parse(JSON.stringify(x)).steps.length === x.steps.length);
  // PDF writer: valid header, xref and trailer around an embedded JPEG
  const jpeg = new Uint8Array([0xFF, 0xD8, 0xFF, 0xD9]);
  const pdf = Tools.pdfFromJpegs([{ bytes: jpeg, width: 10, height: 14 }, { bytes: jpeg, width: 10, height: 14 }]);
  const txt = Buffer.from(pdf).toString('latin1');
  assert.ok(txt.startsWith('%PDF-1.4') && txt.includes('/Count 2') && txt.trim().endsWith('%%EOF'));
  const xref = Number(txt.match(/startxref\n(\d+)/)[1]); assert.equal(txt.slice(xref, xref + 4), 'xref');
  const offs = [...txt.slice(xref).matchAll(/(\d{10}) 00000 n/g)].map(m => Number(m[1]));
  offs.forEach((o, i) => assert.equal(txt.slice(o, o + String(i + 1).length + 6), (i + 1) + ' 0 obj', 'object offset ' + (i + 1)));
});

module.exports = { test, section, item, sections, done: () => { console.log('\n' + passed + '/' + (passed + failed) + ' v4 tests passed'); process.exitCode = failed ? 1 : 0; }, MODS, MODS_LINES: { MS, LIFE, MANA, COLD, FIRE, LIGHT, STR, INC, REGEN, INT } };
if (require.main === module) {
  let extra = null; try { extra = require('./v4-tools.part.cjs'); } catch (e) { if (e.code !== 'MODULE_NOT_FOUND') throw e; }
  if (extra) extra(module.exports);
  module.exports.done();
}
