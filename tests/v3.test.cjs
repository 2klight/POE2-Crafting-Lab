// v3 tests: Crafted modifiers + re-paste sync, Forgemarks, Upgrading Forgemarks, Bloodmarks, Varric's Reforging Bench (conquerors_reforging_bench).
// Usage: node tests/v3.test.cjs
const assert = require('node:assert/strict');
const path = require('node:path');
globalThis.PCL = {};
for (const m of ['data.js', 'parser.js', 'state.js', 'emulator.js', 'calc.js', 'engine.js', 'advisor.js']) require(path.join(__dirname, '..', 'src', m));
const { Data, Parser, State, Emulator: E, Engine, Advisor } = globalThis.PCL;

let passed = 0, failed = 0;
const test = (name, fn) => { try { fn(); passed++; console.log('PASS ' + name); } catch (e) { failed++; console.log('FAIL ' + name + '\n     ' + (e.stack || e.message).split('\n').slice(0, 3).join('\n     ')); } };
const mem = () => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }; };
const H = 'Item Class: Boots\nRarity: Rare\nKraken Track\nFaithful Leggings\n--------\nItem Level: 81\n--------\n';
const BEFORE = H + '{ Prefix Modifier "Cheetah\'s" (Tier: 2) — Speed }\n30% increased Movement Speed\n{ Suffix Modifier "of the Ice" (Tier: 2) — Elemental, Cold, Resistance }\n+37(36-40)% to Cold Resistance';
const CRAFTED = '{ Crafted Suffix Modifier "of the Volcano" (Tier: 3) — Elemental, Fire, Resistance }\n+32(31-35)% to Fire Resistance';
const AFTER = BEFORE + '\n' + CRAFTED;
const rare = mods => Parser.parse(H + mods.join('\n'));
const MS = '30% increased Movement Speed', LIFE = '+125 to maximum Life', MANA = '+95 to maximum Mana', COLD = '+37% to Cold Resistance', FIRE = '+33% to Fire Resistance', STR = '+14 to Strength', INC = '85% increased Armour and Energy Shield';

// ---------------------------------------------------------------- PHASE 1–3: crafted + sync
test('Parser: "Crafted Suffix Modifier" is ONE modifier: name, side, state, tier, value, range, tags', () => {
  const it = Parser.parse(AFTER);
  assert.equal(it.counts.explicit, 3); assert.equal(it.counts.suffixes, 2); assert.deepEqual(it.errors, []);
  const m = it.mods[2];
  assert.equal(m.affixName, 'of the Volcano'); assert.equal(m.side, 'Suffix'); assert.equal(m.crafted, true); assert.equal(m.tier, 3);
  assert.equal(m.values[0], 32); assert.deepEqual(m.ranges[0], [31, 35]); assert.equal(m.family, 'fire_res');
  assert.deepEqual(m.metaTags, ['Elemental', 'Fire', 'Resistance']);
  const r = m.record;
  for (const k of ['modifier_id', 'modifier_name', 'prefix_or_suffix', 'modifier_tier', 'numeric_value', 'numeric_min', 'numeric_max', 'modifier_tags', 'is_crafted', 'is_fractured', 'is_desecrated', 'is_implicit', 'is_locked', 'source_metadata']) assert.ok(k in r, k);
  assert.equal(r.is_crafted, true); assert.equal(r.numeric_min, 31); assert.equal(r.numeric_max, 35); assert.match(r.source_metadata, /Crafted Suffix Modifier/);
  assert.equal(it.stateCounts.crafted, 1);
});
test('Parser: every header state variant (Crafted/Fractured/Desecrated × Prefix/Suffix) is recognised', () => {
  const it = Parser.parse(H + [
    '{ Crafted Prefix Modifier "Virile" (Tier: 2) — Life }', LIFE,
    '{ Fractured Prefix Modifier "Cheetah\'s" (Tier: 2) — Speed }', MS,
    '{ Desecrated Prefix Modifier "Inspired" (Tier: 1) — Defences }', '95% increased Armour and Energy Shield',
    '{ Fractured Suffix Modifier "of the Ice" (Tier: 2) }', COLD,
    '{ Desecrated Suffix Modifier "of the Volcano" (Tier: 3) }', FIRE,
    '{ Suffix Modifier "of the Bear" (Tier: 6) }', STR].join('\n'));
  assert.equal(it.counts.explicit, 6); assert.equal(it.counts.prefixes, 3); assert.equal(it.counts.suffixes, 3);
  assert.deepEqual(it.mods.map(m => [m.crafted, m.fractured, m.desecrated].map(Number).join('')), ['100', '010', '001', '010', '001', '000']);
  assert.equal(it.stateCounts.crafted, 1); assert.equal(it.stateCounts.fractured, 2); assert.equal(it.stateCounts.desecrated, 2);
  assert.ok(it.mods[1].locked);
});
test('Crafted state is part of the fingerprint (the original bug: before/after had the same fingerprint)', () => {
  assert.notEqual(Parser.parse(BEFORE).fingerprint, Parser.parse(AFTER).fingerprint);
  assert.notEqual(Parser.parse(H + '{ Suffix Modifier "of the Volcano" (Tier: 3) }\n+32% to Fire Resistance').fingerprint, Parser.parse(H + '{ Crafted Suffix Modifier "of the Volcano" (Tier: 3) }\n+32% to Fire Resistance').fingerprint);
});
test('TEST 1 — Crafted Suffix re-paste: new revision, full item, ADDED/PRESERVED, new plan', () => {
  const st = State.createStore({ storage: mem() });
  st.commit(BEFORE); const a = st.current(); const anA = Engine.evaluate(a.item);
  const res = st.commit(AFTER); const b = st.current();
  assert.equal(res.status, 'new'); assert.equal(b.seq, 2);
  assert.equal(b.item.counts.explicit, 3); assert.equal(b.item.counts.prefixes, 1); assert.equal(b.item.counts.suffixes, 2); assert.equal(b.item.stateCounts.crafted, 1);
  const d = Advisor.diff(a.item, anA.strategies.optimal, b.item);
  assert.deepEqual(d.added, ['Crafted Suffix: +32(31-35)% to Fire Resistance (T3)']);
  assert.equal(d.preserved.length, 2); assert.deepEqual(d.removed, []);
  const anB = Engine.evaluate(b.item);
  assert.equal(anB.strategies.optimal.steps[0].before.count, 3, 'plan built from the new revision');
  const sig = an => JSON.stringify(an.strategies.optimal.steps.map(s => [s.kind, s.adds, s.before.count, s.sides]));
  assert.notEqual(sig(anA), sig(anB));
});
test('TEST 2 — added Prefix detected, free slots recalculated', () => {
  const a = Parser.parse(AFTER), b = Parser.parse(AFTER + '\n{ Prefix Modifier "Virile" (Tier: 2) — Life }\n' + LIFE);
  const d = Advisor.diff(a, null, b);
  assert.deepEqual(d.added, ['Prefix: +125 to maximum Life (T2)']);
  assert.equal(Engine.evaluate(b).capacity.freePrefixes, 1);
});
test('TEST 3 — removed modifier detected, old line not kept', () => {
  const a = Parser.parse(AFTER), b = Parser.parse(H + '{ Prefix Modifier "Cheetah\'s" (Tier: 2) }\n' + MS + '\n' + CRAFTED);
  const d = Advisor.diff(a, null, b);
  assert.equal(d.removed.length, 1); assert.match(d.removed[0], /Cold Resistance/); assert.ok(!b.mods.some(m => /Cold/.test(m.text)));
});
test('Diff: value / tier / state changes reported separately', () => {
  const a = Parser.parse(AFTER);
  assert.equal(Advisor.diff(a, null, Parser.parse(AFTER.replace('+32(31-35)%', '+35(31-35)%'))).changed.length, 1);
  assert.equal(Advisor.diff(a, null, Parser.parse(AFTER.replace('"of the Ice" (Tier: 2) — Elemental, Cold, Resistance }\n+37(36-40)%', '"of the Walrus" (Tier: 4) — Elemental, Cold, Resistance }\n+28(26-30)%'))).tierChanged.length, 1);
  assert.equal(Advisor.diff(a, null, Parser.parse(AFTER.replace('{ Prefix Modifier "Cheetah', '{ Fractured Prefix Modifier "Cheetah'))).stateChanged.length, 1);
});
test('TEST 4 — unexpected outcome → remaining plan rebuilt', () => {
  const a = Parser.parse(BEFORE); const an = Engine.evaluate(a);
  // v4: the plan's first step is Greater + Exalted (+2 mods); only one new mod is "unexpected"
  const b = rare([MS, COLD, MANA]);
  assert.equal(Advisor.diff(a, an.strategies.optimal, b).expectation.verdict, 'unexpected');
  assert.equal(Engine.evaluate(b).strategies.optimal.steps[0].before.count, 3);
});
test('Unknown header type never silently drops a line; text change without model change is reported', () => {
  const it = Parser.parse(BEFORE + '\n{ Weird Modifier "X" }\nsomething');
  assert.ok(it.unparsedLines.length === 1); assert.ok(it.warnings.some(w => /Не распознаны заголовки/.test(w)));
  const st = State.createStore({ storage: mem() });
  st.commit(BEFORE);
  const r = st.commit(BEFORE + '\n{ Weird Modifier "X" }\nsomething');
  assert.equal(r.status, 'unchanged-model'); assert.equal(r.unparsed.length, 1);
});
test('Parse error → paste rejected, previous revision stays current, failed paste kept in history', () => {
  const st = State.createStore({ storage: mem() });
  st.commit(BEFORE);
  const r = st.commit(H + '35% increased Movement Speed');
  assert.equal(r.status, 'rejected'); assert.equal(st.current().seq, 1); assert.ok(st.list().some(x => x.rejected));
});
test('Crafted limit (1) is separate from Prefix/Suffix limits', () => {
  const magic = Parser.parse("Item Class: Boots\nRarity: Magic\nCheetah's Faithful Leggings\n--------\nItem Level: 81\n--------\n" + MS + '\n' + COLD);
  const e1 = E.apply(magic, 'essence', { essence: 'essence-insulation-greater' }, E.rng(1));
  assert.ok(e1.ok); assert.ok(e1.added[0].crafted); assert.equal(e1.item.stateCounts.crafted, 1);
  const e2 = E.apply(e1.item, 'essence', { essence: 'essence-hysteria', omens: ['omen-sinistral-crystallisation'] }, E.rng(2));
  assert.ok(!e2.ok); assert.match(e2.reason, /Crafted/);
  const an = Engine.evaluate(e1.item);
  assert.ok(!an.eligibility.find(a => a.id === 'essence-hysteria').allowed);
  assert.ok(an.eligibility.find(a => a.id === 'exalted').allowed, 'exalted still allowed — slots are a separate limit');
  const crafted = Parser.parse(AFTER);
  for (const k of ['safe', 'optimal', 'high']) assert.ok(!Engine.evaluate(crafted).strategies[k].steps.some(s => s.kind === 'essence' || (s.components || []).some(c => /essence/.test(c.id) && c.id !== 'essence-abyss')));
});

// ---------------------------------------------------------------- PHASE 4: data
test('All 17 Forgemark / Upgrading / Bloodvial materials with class mapping, grade and source', () => {
  const ids = ['scarlet-hide', 'incurable-hide', 'undying-hide', 'crimson-iron', 'sanguine-iron', 'sovereign-iron', 'vermilion-gold', 'auric-gold', 'eternal-gold', 'raw-bloodstone', 'crimson-leather', 'crimson-copper', 'crimson-silver', 'bloodvial-of-eldra', 'bloodvial-of-komaki', 'bloodvial-of-rithva', 'bloodvial-of-sevira'];
  assert.deepEqual(Data.FORGE_MATERIALS.map(f => f.id), ids);
  const g = id => Data.forgeMaterial(id);
  assert.equal(g('incurable-hide').grade, 'greater'); assert.equal(g('incurable-hide').minModLevel, 35); assert.ok(g('incurable-hide').classes.includes('Belts'));
  assert.equal(g('sanguine-iron').grade, 'greater'); assert.deepEqual(g('sanguine-iron').classes, ['Weapons', 'Quivers']);
  assert.equal(g('undying-hide').minModLevel, 50); assert.equal(g('sovereign-iron').minModLevel, 50); assert.equal(g('eternal-gold').minModLevel, 50);
  assert.equal(g('scarlet-hide').minModLevel, 0);
  for (const id of ['crimson-leather', 'crimson-copper', 'crimson-silver']) { assert.equal(g(id).kind, 'upgrade'); assert.equal(g(id).maxItemLevel, 35); }
  assert.deepEqual(g('bloodvial-of-sevira').classes, ['Amulets', 'Belts']); assert.deepEqual(g('bloodvial-of-rithva').classes, ['Rings', 'Amulets']);
  for (const f of Data.FORGE_MATERIALS) { assert.ok(Data.SOURCES[f.source]); assert.equal(f.version, '1.0.0'); if (f.icon) assert.match(f.icon, /^https:\/\/assets\.metaroad\.gg\/.+\.webp$/); }
  assert.ok(Data.FORGE_RULES.reforgeBlockers.length === 3, 'restrictions live in the Data Engine');
});

// ---------------------------------------------------------------- PHASE 5–6: markers + bench
// 5.2.1: the removable Prefix must be a WEAK tier — a strong one (e.g. +95 Mana, T2) is CONDITIONAL under the tier floor
const boots6 = () => rare([MS, LIFE, '+32 to maximum Mana', COLD, FIRE, STR]);
test('TEST 6 — Incurable Hide on Rare Armour: Greater Forgemark, pending, Reforging ≥35 fractured from the pool', () => {
  const it = boots6();
  assert.ok(E.forgeCheck(it, { material: 'incurable-hide' }).ok);
  const m = E.apply(it, 'forgemark', { material: 'incurable-hide', target: 2 }, E.rng(1));
  assert.ok(m.ok); assert.equal(m.replaced[0].family, 'mana_flat');
  const mk = m.item.mods[2]; assert.equal(mk.marker, 'forgemark'); assert.equal(mk.grade, 'greater'); assert.equal(mk.side, 'Prefix');
  assert.equal(m.item.counts.explicit, 6); assert.equal(m.item.forge.pending, 1);
  const an = Engine.evaluate(m.item);
  // 1.0 (5.2.3): any number of Forgemarks, one Reforging — the other REPLACE mod (Strength T6) is marked first, then the bench.
  const st0 = an.strategies.optimal.steps;
  assert.equal(st0[0].kind, 'forgemark', 'next action: mark the other weak mod before Reforging'); assert.equal(m.item.mods[st0[0].removes.index].family, 'strength');
  assert.equal(st0[1].kind, 'reforge', 'then Reforging');
  const famIds = new Set(Data.pool('boots_str_int').families.map(f => f.id));
  for (let i = 0; i < 60; i++) {
    const r = E.apply(m.item, 'reforge', {}, E.rng(i));
    const x = r.reforged[0].to;
    assert.ok(x.fractured && x.modLevel >= 35 && famIds.has(x.family) && x.side === 'Prefix');
    assert.ok(!['movement_speed', 'life_flat'].includes(x.family), 'groups already on the item are excluded');
    assert.equal(r.item.forge.pending, 0); assert.equal(r.item.stateCounts.fractured, 1);
  }
});
test('TEST 7 — Undying Hide: Perfect Forgemark → modifier level ≥ 50', () => {
  const m = E.apply(boots6(), 'forgemark', { material: 'undying-hide', target: 5 }, E.rng(1)).item;
  for (let i = 0; i < 60; i++) assert.ok(E.apply(m, 'reforge', {}, E.rng(i)).reforged[0].to.modLevel >= 50);
});
test('TEST 5 — Sanguine Iron: weapon/quiver only; Greater Forgemark pending; no invented result without a weapon pool', () => {
  assert.match(E.forgeCheck(boots6(), { material: 'sanguine-iron' }).reason, /не подходит для Boots/);
  const bow = Parser.parse('Item Class: Bows\nRarity: Rare\nX\nShortbow\n--------\nItem Level: 80\n--------\n120% increased Physical Damage\nAdds 10 to 20 Physical Damage\n12% increased Attack Speed');
  const q = Parser.parse('Item Class: Quivers\nRarity: Rare\nX\nBroadhead Quiver\n--------\nItem Level: 80\n--------\n12% increased Attack Speed');
  for (const it of [bow, q]) {
    const m = E.apply(it, 'forgemark', { material: 'sanguine-iron', target: 0 }, E.rng(1));
    assert.ok(m.ok, m.reason); assert.equal(m.item.mods[0].marker, 'forgemark'); assert.equal(m.item.mods[0].grade, 'greater'); assert.equal(m.item.mods[0].minModLevel, 35);
    const r = E.apply(m.item, 'reforge', {}, E.rng(1));
    if (it.pool) { assert.ok(r.ok, r.reason); const nm = r.reforged[0].to; assert.ok(nm.fractured && nm.modLevel >= 35 && it.pool.families.some(f => f.id === nm.family), 'imported pool: real Fractured result, level ≥ 35'); }
    else { assert.ok(!r.ok && r.noHandler, 'pool not loaded → explicit No handler'); assert.equal(m.item.forge.pending, 1, 'markers are kept when Reforging cannot complete'); }
  }
});
test('TEST 8 — Upgrading Forgemark: iLvl ≤35, same modifier +1 tier after Reforging', () => {
  const low = Parser.parse('Item Class: Boots\nRarity: Rare\nX\nWeaver Leggings\n--------\nItem Level: 35\n--------\n15% increased Movement Speed\n+45 to maximum Life\n+18% to Cold Resistance');
  assert.match(E.forgeCheck(boots6(), { material: 'crimson-leather' }).reason, /81 > 35/);
  const u = E.apply(low, 'forgemark', { material: 'crimson-leather', target: 1 }, E.rng(1));
  assert.ok(u.ok); assert.equal(u.item.mods[1].marker, 'upgrade'); assert.equal(u.item.mods[1].family, 'life_flat', 'modifier is NOT replaced');
  const r = E.apply(u.item, 'reforge', {}, E.rng(2));
  assert.ok(r.ok); const m = r.item.mods[1];
  assert.equal(m.family, 'life_flat'); assert.equal(m.tier, 5); assert.ok(m.values[0] >= 60 && m.values[0] <= 79); assert.ok(!m.marker); assert.ok(!m.fractured);
  const t1 = Parser.parse('Item Class: Boots\nRarity: Rare\nX\nWeaver Leggings\n--------\nItem Level: 35\n--------\n10% increased Movement Speed');
  assert.ok(E.apply(t1, 'forgemark', { material: 'crimson-leather', target: 0 }, E.rng(1)).ok, 'T6 → T5 MS available at iLvl 35 (ilvl 16)');
  const capped = Parser.parse('Item Class: Boots\nRarity: Rare\nX\nWeaver Leggings\n--------\nItem Level: 35\n--------\n+18% to Cold Resistance');
  assert.ok(!E.forgeCheck(capped, { material: 'crimson-leather', target: 0 }).ok, 'next tier (iLvl 38) above item level → refused');
  assert.match(E.forgeCheck(low, { material: 'crimson-silver' }).reason, /не подходит/);
});
test('TEST 9 — Bloodvials: categories, suffix only, one per item, Bloodforged pool not invented', () => {
  const it = boots6();
  const amulet = Parser.parse('Item Class: Amulets\nRarity: Rare\nX\nJade Amulet\n--------\nItem Level: 80\n--------\n+80 to maximum Life\n+30% to Fire Resistance');
  const belt = Parser.parse('Item Class: Belts\nRarity: Rare\nX\nHeavy Belt\n--------\nItem Level: 80\n--------\n+80 to maximum Life\n+30% to Fire Resistance');
  const ring = Parser.parse('Item Class: Rings\nRarity: Rare\nX\nRuby Ring\n--------\nItem Level: 80\n--------\n+80 to maximum Life\n+30% to Fire Resistance');
  const bow = Parser.parse('Item Class: Bows\nRarity: Rare\nX\nShortbow\n--------\nItem Level: 80\n--------\n120% increased Physical Damage\n12% increased Attack Speed');
  const ok = (item, id) => E.forgeCheck(item, { material: id }).ok;
  assert.ok(ok(it, 'bloodvial-of-eldra')); assert.ok(!ok(it, 'bloodvial-of-komaki')); assert.ok(!ok(it, 'bloodvial-of-rithva')); assert.ok(!ok(it, 'bloodvial-of-sevira'));
  assert.ok(ok(bow, 'bloodvial-of-komaki')); assert.ok(!ok(bow, 'bloodvial-of-eldra'));
  assert.ok(ok(ring, 'bloodvial-of-rithva')); assert.ok(!ok(ring, 'bloodvial-of-sevira'));
  assert.ok(ok(amulet, 'bloodvial-of-rithva') && ok(amulet, 'bloodvial-of-sevira'));
  assert.ok(ok(belt, 'bloodvial-of-sevira') && !ok(belt, 'bloodvial-of-eldra'));
  assert.match(E.forgeCheck(it, { material: 'bloodvial-of-eldra', target: 0 }).reason, /только Suffix/);
  const b = E.apply(it, 'forgemark', { material: 'bloodvial-of-eldra', target: 5 }, E.rng(1));
  assert.ok(b.ok); assert.equal(b.item.mods[5].marker, 'bloodmark'); assert.equal(b.item.mods[5].side, 'Suffix');
  assert.match(E.forgeCheck(b.item, { material: 'bloodvial-of-eldra' }).reason, /только один/);
  const r = E.apply(b.item, 'reforge', {}, E.rng(1));
  const bf = it.pool && it.pool.specialFamilies && it.pool.specialFamilies.bloodforged;
  if (bf && bf.length) { assert.ok(r.ok, r.reason); const nm = r.reforged[0].to; assert.ok(nm.bloodforged && nm.side === 'Suffix' && bf.some(f => f.id === nm.family), 'imported Bloodforged pool'); }
  else { assert.ok(r.noHandler); assert.match(r.reason, /Bloodforged-пул/); }
  const pasted = Parser.parse(H + [MS, COLD, '{ Bloodforged Suffix Modifier "of Eldra" (Tier: 1) — Fire }', '+50% to Fire Resistance'].join('\n'));
  assert.ok(pasted.mods[2].bloodforged); assert.equal(pasted.stateCounts.bloodforged, 1);
  assert.ok(!E.forgeCheck(pasted, { material: 'bloodvial-of-eldra' }).ok);
});
test('TEST 10 — multiple Forgemarks before one Reforging; afterwards Forgemark is forbidden', () => {
  let it = boots6();
  assert.match(E.forgeCheck(it, { material: 'scarlet-hide' }).reason, /64/, 'a basic mark is refused above Item Level 64 (8.0.0)');
  it = E.apply(it, 'forgemark', { material: 'incurable-hide', target: 2 }, E.rng(1)).item;
  it = E.apply(it, 'forgemark', { material: 'incurable-hide', target: 5 }, E.rng(2)).item;
  it = E.apply(it, 'forgemark', { material: 'undying-hide', target: 4 }, E.rng(3)).item;
  assert.equal(it.forge.forgemarks.length, 3); assert.equal(it.counts.explicit, 6);
  const an = Engine.evaluate(it); const step = an.strategies.optimal.steps[0];
  assert.equal(step.kind, 'reforge'); assert.equal(step.marks.length, 3);
  const r = E.apply(it, 'reforge', {}, E.rng(4));
  assert.equal(r.reforged.length, 3); assert.equal(r.item.stateCounts.fractured, 3);
  assert.ok(r.item.mods.every(m => !m.marker)); assert.equal(new Set(r.item.mods.map(m => m.group)).size, 6, 'no duplicate groups');
  assert.equal(r.reforged.find(x => x.from.grade === 'perfect').to.modLevel >= 50, true);
  assert.ok(!E.forgeCheck(r.item, { material: 'incurable-hide' }).ok);
  const pastedAfter = Parser.parse(H + ['{ Fractured Prefix Modifier "Virile" (Tier: 2) }', LIFE, MS].join('\n'));
  assert.match(E.forgeCheck(pastedAfter, { material: 'incurable-hide' }).reason, /Fractured/);
});
test('TEST 11 — invalid Forgemark / Reforging cases are blocked with an explanation', () => {
  const corrupted = Parser.parse(H + MS + '\n--------\nCorrupted');
  assert.match(E.forgeCheck(corrupted, { material: 'scarlet-hide' }).reason, /Corrupted/);
  const mirrored = Parser.parse(H + MS + '\n--------\nMirrored');
  assert.match(E.forgeCheck(mirrored, { material: 'scarlet-hide' }).reason, /Mirrored/);
  const ring = Parser.parse('Item Class: Rings\nRarity: Rare\nX\nRuby Ring\n--------\nItem Level: 80\n--------\n+80 to maximum Life\n+20% to Maximum Quality (fractured)');
  assert.match(E.forgeCheck(ring, { material: 'vermilion-gold' }).reason, /Fractured/);
  const ringMarked = Object.assign({}, ring, { mods: ring.mods.map(m => Object.assign({}, m, { fractured: false })) });
  ringMarked.mods[0] = Object.assign({}, ringMarked.mods[0], { marker: 'forgemark', grade: 'normal' });
  assert.match(E.reforgeCheck(Parser.finalize(ringMarked)).reason, /Essence of the Breach/);
  const jewel = Parser.parse('Item Class: Jewels\nRarity: Rare\nX\nRuby\n--------\nItem Level: 80\n--------\n+12% to Fire Resistance\nPotent Liquid Contempt');
  const jm = E.apply(jewel, 'forgemark', { material: 'raw-bloodstone', target: 0 }, E.rng(1));
  assert.ok(jm.ok); assert.match(E.reforgeCheck(jm.item).reason, /Liquid Contempt/);
  const magicJewel = Parser.parse('Item Class: Jewels\nRarity: Magic\nX Ruby\n--------\nItem Level: 80\n--------\n+12% to Fire Resistance');
  assert.match(E.forgeCheck(magicJewel, { material: 'raw-bloodstone' }).reason, /только Rare/);
  assert.match(E.forgeCheck(boots6(), { material: 'vermilion-gold' }).reason, /не подходит/);
  assert.match(E.reforgeCheck(boots6()).reason, /нет Forgemark/);
});
test('Parser: pending markers in pasted text (Forgemark / Upgrading / Bloodmark) are detected', () => {
  const it = Parser.parse(H + [MS, 'Greater Forgemark', COLD, '+125 to maximum Life', 'Upgrading Forgemark', 'Bloodmark'].join('\n'));
  assert.equal(it.forge.forgemarks.length, 1); assert.equal(it.mods[it.forge.forgemarks[0]].grade, 'greater');
  assert.equal(it.forge.upgrades.length, 1); assert.equal(it.mods[it.forge.upgrades[0]].family, 'life_flat');
  assert.equal(it.forge.bloodmarks.length, 1); assert.equal(it.counts.explicit, 5, 'Upgrading Forgemark marks a mod, it is not a mod');
  // 7.0.2: one Reforging per item — the open slot is filled first, then every mark goes to the bench
  const an = Engine.evaluate(it), k = an.strategies.optimal.steps.map(s => s.kind); assert.equal(k[0], 'exalt'); assert.ok(k.includes('reforge'));
});

test('Re-paste after Reforging: verdict "as planned", marker reported as resolved (not removed)', () => {
  // no other removable mod on the item (a weak one would now be marked before the bench — see TEST 6)
  const LIGHT = '+38% to Lightning Resistance';
  const pending = Parser.parse(H + [MS, LIFE, 'Greater Forgemark', COLD, FIRE, LIGHT].join('\n'));
  const an = Engine.evaluate(pending);
  const after = Parser.parse(H + [MS, LIFE, '{ Fractured Prefix Modifier "Inculcated" (Tier: 3) }', '70% increased Armour and Energy Shield', COLD, FIRE, LIGHT].join('\n'));
  const d = Advisor.diff(pending, an.strategies.optimal, after);
  assert.equal(d.expectation.verdict, 'as_planned'); assert.deepEqual(d.removed, []); assert.equal(d.resolved.length, 1);
  assert.match(d.added[0], /^Fractured Prefix/);
});

// ---------------------------------------------------------------- PHASE 7: plan
test('Plan: junk mods → Forgemark + Reforging at Varric\'s bench (5.6.2 user rule), never on an item that is already Fractured', () => {
  const an = Engine.evaluate(boots6());
  // 5.6.2: Optimal and High both mark the junk mod and reforge (the user's rule); Safe never removes mods.
  for (const k of ['optimal', 'high']) { const st = an.strategies[k].steps; assert.ok(st.some(s => s.kind === 'forgemark' && !s.optional) && st.findIndex(s => s.kind === 'reforge') > st.findIndex(s => s.kind === 'forgemark'), k); }
  const o = an.strategies.high.steps;
  const fm = o.filter(s => s.kind === 'forgemark');
  assert.ok(fm.length >= 1); assert.ok(o.findIndex(s => s.kind === 'reforge') > o.findIndex(s => s.kind === 'forgemark'));
  assert.ok(!an.strategies.safe.steps.some(s => s.kind === 'forgemark'), 'Safe never forgemarks automatically');
  const frac = rare([MS + ' (fractured)', LIFE, MANA, COLD, FIRE, STR]);
  for (const k of ['optimal', 'high']) assert.ok(!Engine.evaluate(frac).strategies[k].steps.some(s => s.kind === 'forgemark'));
  assert.ok(!(Engine.evaluate(frac).strategies.optimal.steps.find(s => s.kind === 'replace_options') || { options: [] }).options.some(x => x.method === 'forgemark'), 'no Forgemark option on a Fractured item');
  const good = rare([MS, LIFE, INC, COLD, FIRE, '+38% to Lightning Resistance']);
  assert.ok(!Engine.evaluate(good).strategies.optimal.steps.some(s => s.kind === 'forgemark'), 'no Forgemark on a finished item');
  const d = Advisor.describeStep(fm[0], an); assert.match(d.reason, /ИМЕННО выбранный мод/);
});
test('Plan: Upgrading Forgemark suggested only as optional for iLvl ≤35', () => {
  const low = Parser.parse('Item Class: Boots\nRarity: Rare\nX\nWeaver Leggings\n--------\nItem Level: 35\n--------\n15% increased Movement Speed\n+45 to maximum Life\n+18% to Cold Resistance');
  const up = Engine.evaluate(low).strategies.optimal.steps.find(s => s.kind === 'upgrade');
  assert.ok(up && up.optional); assert.equal(up.material.id, 'crimson-leather');
  assert.ok(!Engine.evaluate(boots6()).strategies.optimal.steps.some(s => s.kind === 'upgrade'));
});
test('Simulator route maps Forgemark / Reforging steps to emulator operations', () => {
  const PCLc = globalThis.PCL.Calc; const an = Engine.evaluate(boots6());
  const route = PCLc.routeFromPlan(an.strategies.high, an);
  assert.ok(route.steps.some(s => s.action && s.action.op === 'forgemark') && route.steps.some(s => s.action && s.action.op === 'reforge'));
  const st = PCLc.simulate(boots6(), { mode: 'adaptive', goal: PCLc.goalFromTarget(an), limit: { runs: 60 }, seed: 5 });
  assert.equal(st.runs, 60); assert.ok(!st.noHandler, st.noHandler);
});

console.log('\n' + passed + '/' + (passed + failed) + ' v3 tests passed');
process.exit(failed ? 1 : 0);
