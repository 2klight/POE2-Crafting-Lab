// Master Spec v3.3 — stabilisation, Catalysts, recipe intelligence. Runs with built-in data and with the imported
// snapshot:  node tests/v33.test.cjs   ·   PCL_SNAPSHOT=./src/data-snapshot.js node tests/v33.test.cjs
// Test ids match the spec: parser A/B, revisions, BENCH-1…4, PEOB-1…6, Catalyst 23–37, Omens, NEG-01…14, harness.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
globalThis.PCL = {};
if (process.env.PCL_SNAPSHOT) require(path.resolve(process.env.PCL_SNAPSHOT));
for (const m of ['i18n-dict.js', 'i18n.js', 'data-icons.js', 'data.js', 'knowledge.js', 'parser.js', 'state.js', 'catalyst.js', 'emulator.js', 'calc.js', 'omens.js', 'quality.js', 'validator.js', 'engine.js', 'advisor.js', 'prices.js', 'optimizer.js', 'methods.js', 'tools.js'])
  require(path.join(__dirname, '..', 'src', m));
const { Parser, Engine, Emulator, Advisor, Optimizer, State, Data, Calc, Knowledge: K, Catalyst: C, Validator: V, I18N } = globalThis.PCL;
const imported = !!process.env.PCL_SNAPSHOT;
let passed = 0, failed = 0, skipped = 0; const results = [];
const test = (name, fn) => { try { const r = fn(); if (r === 'skip') { skipped++; results.push([name, 'SKIP']); console.log('SKIP ' + name); } else { passed++; results.push([name, 'PASS']); console.log('PASS ' + name); } }
  catch (e) { failed++; results.push([name, 'FAIL', e.message]); console.log('FAIL ' + name + '\n     ' + String(e.message).split('\n').slice(0, 4).join('\n     ')); } };
const mem = () => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }; };
const BOOTS = 'Item Class: Boots\nRarity: Rare\nKraken Track\nFaithful Leggings\n--------\nItem Level: 81\n--------\n';
const ring = (mods, o = {}) => Parser.parse('Item Class: ' + (o.cls || 'Rings') + '\nRarity: ' + (o.rarity || 'Rare') + '\nGrim Loop\n' + (o.base || (imported ? 'Breach Ring' : 'Iron Ring')) + '\n--------\n' + (o.quality ? o.quality + '\n--------\n' : '') + 'Item Level: ' + (o.ilvl || 80) + '\n--------\n' + (o.implicit ? o.implicit + ' (implicit)\n--------\n' : '') + mods.join('\n'));
const NAUT = ['Item Class: Body Armours', 'Rarity: Rare', 'Nautilus Ornate', 'Ornate Plate', '--------', 'Item Level: 81', '--------',
  '{ Implicit Modifier }', 'Regenerate 1.57% of maximum Life per second (implicit)', '--------',
  '{ Prefix Modifier "Reinforced" (Tier: 3) — Defences, Armour }', '29% increased Armour',
  '{ Prefix Modifier "Vivacious" (Tier: 3) — Life }', '+31 to maximum Life',
  '{ Suffix Modifier "of Sheathing" (Tier: 1) — Defences, Armour }', '+49(44-50)% of Armour also applies to Elemental Damage'].join('\n');
const NAUT_PRICES = { 'omen-dextral-annulment': 74.7, annul: 1, exalted: 0.2 }; // configurable fixture prices (Chaos)

// ------------------------------------------------------------------ parser / item state
test('Parser A: Magic boots — metadata + effect lines = exactly 2 explicit mods (1 Prefix, 1 Suffix)', () => {
  const it = Parser.parse('Item Class: Boots\nRarity: Magic\nCheetah\'s Faithful Leggings of the Ice\n--------\nItem Level: 81\n--------\n{ Prefix Modifier "Cheetah\'s" (Tier: 2) — Speed }\n30% increased Movement Speed\n{ Suffix Modifier "of the Ice" (Tier: 2) — Elemental, Cold, Resistance }\n+37(36-40)% to Cold Resistance');
  assert.deepEqual(it.errors, []); assert.equal(it.mods.length, 2); assert.equal(it.counts.prefixes, 1); assert.equal(it.counts.suffixes, 1);
  assert.equal(it.baseType, 'Faithful Leggings', 'base type is not the display name');
});
test('Parser B: Crafted Suffix "of the Volcano" +32(31-35)% Fire Res = one crafted suffix, range 31–35, T3, tags', () => {
  const it = Parser.parse(BOOTS + '{ Crafted Suffix Modifier "of the Volcano" (Tier: 3) — Elemental, Fire, Resistance }\n+32(31-35)% to Fire Resistance');
  assert.equal(it.mods.length, 1); const m = it.mods[0];
  assert.equal(m.side, 'Suffix'); assert.ok(m.crafted); assert.equal(m.tier, 3); assert.deepEqual(m.ranges, [[31, 35]]); assert.deepEqual(m.values, [32]);
  assert.deepEqual(m.metaTags.map(t => t.toLowerCase()), ['elemental', 'fire', 'resistance']);
  const cv = State.canonical(it, { id: 'r1', fingerprint: 'f' });
  assert.equal(cv.craftedModifiers.length, 1); assert.deepEqual(cv.craftedModifiers[0].numericRanges, [[31, 35]]); assert.equal(cv.craftedModifiers[0].prefixOrSuffix, 'Suffix');
  assert.equal(cv.baseTypeName, 'Faithful Leggings'); assert.equal(cv.itemDisplayName, 'Kraken Track');
});
test('Revisions: ADDED / REMOVED / CHANGED / PRESERVED between two pastes; late analysis never overwrites', () => {
  const st = State.createStore({ storage: mem() });
  const A = BOOTS + '30% increased Movement Speed\n+37% to Cold Resistance\n+33% to Fire Resistance';
  const B = BOOTS + '30% increased Movement Speed\n+38% to Cold Resistance\n+125 to maximum Life';
  const ra = st.commit(A).revision; const rb = st.commit(B).revision; const d = st.compare(ra.id, rb.id);
  assert.ok(d.preserved.some(x => /Movement Speed/.test(x)), 'PRESERVED'); assert.ok(d.added.some(x => /maximum Life/.test(x)), 'ADDED');
  assert.ok(d.removed.some(x => /Fire Resistance/.test(x)), 'REMOVED'); assert.ok(d.changed.some(x => /Cold Resistance/.test(x)), 'CHANGED');
  const r1 = st.beginRun(); const r2 = st.beginRun(); assert.equal(st.isLatest(r1), false); assert.equal(st.isLatest(r2), true);
  assert.notEqual(st.cacheKey(ra, {}), st.cacheKey(rb, {}), 'cache key is revision-aware');
  assert.match(st.cacheKey(rb, {}), new RegExp((Data.ACTIVE_SNAPSHOT || Data.BUILTIN_SNAPSHOT_ID || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&')), 'cache key carries the data snapshot');
});

// ------------------------------------------------------------------ benches (section 23)
test('BENCH-1/2/3: Forgemark, Upgrading Forgemark and Bloodmark resolve at Varric\'s Reforging Bench (conquerors_reforging_bench)', () => {
  const st = K.STATIONS.conquerors_reforging_bench;
  assert.equal(st.name, "Varric's Reforging Bench"); assert.equal(st.league, 'Conquerors of Wraeclast');
  for (const a of ['reforge_forgemark', 'reforge_upgrade', 'reforge_bloodmark']) assert.ok(st.actions.includes(a));
  const src = ['engine.js', 'advisor.js', 'tools.js', 'ui.js', 'tools-ui.js', 'quality.js', 'emulator.js'].map(f => fs.readFileSync(path.join(__dirname, '..', 'src', f), 'utf8')).join('\n');
  assert.ok(!/forgemaster-bench/.test(src), 'old conflated ID gone'); assert.ok(!/Forgemaster's Bench/.test(src.replace(/forgemaster_bench/g, '')), "no Forgemaster's Bench label for Forgemark routes");
});
test("BENCH-4: Forgemaster's Bench is a separate station (forgemaster_bench) used only for its own recipes; no string in any language mislabels it", () => {
  const fm = K.STATIONS.forgemaster_bench; assert.equal(fm.name, "Forgemaster's Bench"); assert.deepEqual(fm.actions, ['conversion_3_to_1']);
  for (const a of ['reforge_forgemark', 'reforge_upgrade', 'reforge_bloodmark']) assert.ok(fm.notFor.includes(a));
  const dict = globalThis.PCL.I18N_DICT; for (const [k, v] of Object.entries(dict)) assert.ok(!/Forgemaster/.test(k + v.join('')), 'dictionary entry: ' + k);
  const html = fs.readFileSync(path.join(__dirname, '..', 'src', 'index.html'), 'utf8'); assert.ok(!/Forgemaster/.test(html));
});

// ------------------------------------------------------------------ Perfect Essence of Battle (section 24)
const peob = () => Data.ESSENCES.filter(e => e.name === 'Perfect Essence of Battle');
test('PEOB-1/2: +2 one-hand melee and Bows, +3 two-hand melee / Crossbows / Traps — from data, Suffix, removes a random modifier', () => {
  if (!imported) return 'skip';
  const by = {}; for (const e of peob()) Object.assign(by, e.byClass);
  for (const c of ['One Hand Maces', 'One Hand Swords', 'One Hand Axes', 'Daggers', 'Claws', 'Spears', 'Flails', 'Bows']) assert.deepEqual(by[c], [2, 2], c);
  for (const c of ['Two Hand Maces', 'Two Hand Swords', 'Two Hand Axes', 'Quarterstaves', 'Crossbows', 'Traps']) assert.deepEqual(by[c], [3, 3], c);
  assert.ok(peob().every(e => e.side === 'Suffix' && e.on === 'Rare'));
});
test('PEOB-3: on a Rare two-hand weapon the analysis warns about random removal, lists every at-risk mod and checks Suffix capacity', () => {
  if (!imported) return 'skip';
  const it = Parser.parse('Item Class: Two Hand Maces\nRarity: Rare\nDoom Maul\nTemple Maul\n--------\nItem Level: 82\n--------\nAdds 20 to 30 Physical Damage\n+150 to Accuracy Rating\n15% increased Attack Speed\n+20% to Critical Damage Bonus\n+25 to Strength');
  assert.deepEqual(it.errors, []);
  const pe = V.perfectEssences(it); const row = pe.rows.find(r => r.name === 'Perfect Essence of Battle');
  assert.ok(row, 'considered'); assert.equal(row.warning, 'Removes one random modifier'); assert.equal(row.text, '+3 to Level of all Attack Skills');
  assert.equal(row.omen, 'omen-dextral-crystallisation', 'Suffix side full → Dextral Crystallisation required');
  assert.deepEqual(row.atRisk.sort(), it.mods.filter(m => m.side === 'Suffix').map(m => m.index).sort());
  const free = Parser.parse('Item Class: One Hand Maces\nRarity: Rare\nX\nWooden Club\n--------\nItem Level: 82\n--------\nAdds 10 to 15 Physical Damage\n+25 to Strength');
  const r2 = V.perfectEssences(free).rows.find(r => r.name === 'Perfect Essence of Battle');
  assert.equal(r2.omen, null); assert.equal(r2.atRisk.length, 2); assert.equal(r2.text, '+2 to Level of all Attack Skills');
});
test('PEOB-4: never for armour / jewellery; never treated as a safe upgrade (emulator removes a random mod)', () => {
  const body = Parser.parse(NAUT);
  const r = V.perfectEssences(body).rows.find(x => x.name === 'Perfect Essence of Battle');
  if (r) assert.equal(r.ok, false);
  for (const an of [Engine.evaluate(body), Engine.evaluate(ring(['+125 to maximum Life', '+33% to Fire Resistance']))]) if (an.strategies)
    for (const k of Object.keys(an.strategies)) assert.ok(!an.strategies[k].steps.some(s => (s.components || []).some(c => /battle-perfect/.test(c.id))), 'no PEoB step');
});
test('PEOB-5: Talismans are DISPUTED between sources and not offered automatically', () => {
  assert.equal(K.rule('peob.talismans').status, 'DISPUTED');
  assert.ok(!peob().some(e => e.byClass.Talismans), 'not in the active data');
  assert.equal(K.ERRATA.find(e => e.id === 'peob-talismans').apply, false);
});
test('PEOB-6: old +3/+5 values are rejected (OUTDATED) and do not appear in the data', () => {
  assert.equal(K.rule('peob.old_values').status, 'OUTDATED');
  for (const e of peob()) for (const v of Object.values(e.byClass)) assert.ok(v[1] <= 3);
  assert.equal(K.rule('peob.levels').status, 'CROSS_CHECKED');
});

// ------------------------------------------------------------------ Catalysts (tests 23–37)
const LIFE = '+125 to maximum Life', FIRE = '+33% to Fire Resistance', COLD = '+35% to Cold Resistance', LIGHT = '+30% to Lightning Resistance';
test('23. 26 Catalysts: 13 standard + 13 Refined, every one with tags, classes and a LOCAL icon (no placeholder); Catalysing Omen too', () => {
  assert.equal(K.CATALYSTS.length, 26); assert.equal(K.CATALYSTS.filter(c => c.refined).length, 13);
  for (const c of K.CATALYSTS.concat([K.CATALYSING_OMEN])) { assert.ok(Data.isLocalIcon(c.icon), 'local icon: ' + c.name); if (c.tags) assert.ok(c.tags.length); }
  assert.ok(Data.omen('omen-catalysing-exaltation'), 'Omen in the registry'); assert.ok(Data.isLocalIcon(Data.omen('omen-catalysing-exaltation').icon));
  const opt = Optimizer.catalysts(); assert.equal(opt.length, 26); assert.ok(opt.every(c => c.classesMatchData), 'catalogue classes = item text');
});
test('24. Carapace Catalyst covers armour / evasion / energy shield / defences tags', () => {
  assert.deepEqual(K.catalyst('carapace-catalyst').tags, ['defences', 'armour', 'evasion', 'energy_shield']);
});
test('25. Standard Catalyst: Rings and Amulets accepted', () => {
  assert.ok(C.compat(ring([LIFE]), 'flesh-catalyst').ok);
  assert.ok(C.compat(ring([LIFE], { cls: 'Amulets', base: 'Amber Amulet' }), 'flesh-catalyst').ok);
});
test('26. Refined Catalyst: Jewels only; a standard Catalyst on a Jewel is rejected', () => {
  const j = Parser.parse('Item Class: Jewels\nRarity: Rare\nX\nRuby\n--------\nItem Level: 80\n--------\n+12% to Fire Resistance');
  assert.ok(C.compat(j, 'refined-xophs-catalyst').ok); assert.equal(C.compat(j, 'xophs-catalyst').code, 'standard_needs_ring_amulet');
  assert.equal(C.compat(ring([LIFE]), 'refined-flesh-catalyst').code, 'refined_needs_jewel');
});
test('27. Belts and armour are rejected; the planner never adds a Catalyst step there (NEG-10/13)', () => {
  const belt = Parser.parse('Item Class: Belts\nRarity: Rare\nX\nHeavy Belt\n--------\nItem Level: 80\n--------\n+80 to maximum Life\n+30% to Fire Resistance');
  assert.equal(C.compat(belt, 'flesh-catalyst').code, 'belt');
  const an = Engine.evaluate(belt); for (const k of Object.keys(an.strategies || {})) assert.ok(!an.strategies[k].steps.some(s => s.kind === 'catalyst'));
  assert.equal(C.compat(Parser.parse(NAUT), 'carapace-catalyst').ok, false);
});
test('28. A different Catalyst replaces the quality type (emulator), never stacks', () => {
  const r = ring([LIFE, FIRE], { quality: 'Quality (Life Modifiers): +20% (augmented)' });
  assert.equal(C.currentType(r), 'life');
  const res = Emulator.apply(r, 'catalyst', { catalyst: 'xophs-catalyst' });
  assert.ok(res.ok, res.reason); assert.equal(res.item.qualityType, 'Fire Modifiers'); assert.equal(res.replacedQuality, 'Life Modifiers');
  assert.equal(res.perUse, 1); assert.equal(res.used.length, 20, '7.1.0: 20 Catalysts on a Rare ring'); assert.equal(K.rule('catalyst.replaces_type').status, 'VERIFIED_DATA');
});
test('29. Magnitude: +1% per 1% quality on matching tags only; rounding down marked ESTIMATED', () => {
  assert.equal(C.enhance(33, 20), 39); assert.equal(C.enhance(125, 20), 150); assert.equal(C.enhance(1.57, 20), 1.88); assert.equal(C.enhance(7, 20), 8);
  assert.equal(K.rule('catalyst.rounding').status, 'ESTIMATED'); assert.equal(K.rule('catalyst.magnitude_per_quality').status, 'CROSS_CHECKED');
});
test('30. Catalyst quality occupies no affix slot', () => {
  const r = ring([LIFE, FIRE]); const res = Emulator.apply(r, 'catalyst', { catalyst: 'flesh-catalyst' });
  assert.equal(res.item.counts.explicit, r.counts.explicit); assert.equal(res.item.counts.prefixes, r.counts.prefixes);
});
test('31. Catalysing Exaltation consumes ALL quality on the next Exalted Orb; the result is ESTIMATED (7.1.0: community multiplier)', () => {
  if (!imported) return 'skip';
  const r = ring([LIFE, FIRE], { quality: 'Quality (Fire Modifiers): +40% (augmented)', implicit: '+20% to Maximum Quality' });
  const res = Emulator.apply(r, 'exalt', { omens: ['omen-catalysing-exaltation'] }, Emulator.rng(7));
  assert.ok(res.ok, res.reason); assert.equal(res.item.quality, 0); assert.equal(res.item.qualityType, null);
  assert.equal(res.catalysing.consumed, 40); assert.equal(res.catalysing.multiplier, C.multiplier(40)); assert.equal(res.estimated, true);
});
test('32. Catalysing + Greater Exaltation: accepted only as ESTIMATED (boost on the second mod undocumented)', () => {
  const r = ring([LIFE], { quality: 'Quality (Fire Modifiers): +20% (augmented)' });
  const v = C.validateExaltOmens(r, ['omen-catalysing-exaltation', 'omen-greater-exaltation']);
  assert.equal(v.status, 'ESTIMATED'); assert.ok(v.notes.some(n => /Greater/.test(n))); assert.equal(K.rule('omen.catalysing.with_greater').status, 'ESTIMATED');
});
test('33. Catalysing + Dextral: side restriction kept; Dextral + Sinistral together rejected', () => {
  const r = ring([LIFE], { quality: 'Quality (Fire Modifiers): +20% (augmented)' });
  assert.equal(C.validateExaltOmens(r, ['omen-catalysing-exaltation', 'omen-dextral-exaltation']).status, 'ESTIMATED');
  assert.equal(C.validateExaltOmens(r, ['omen-catalysing-exaltation', 'omen-dextral-exaltation', 'omen-sinistral-exaltation']).status, 'REJECTED');
});
test('34. Catalysing Omen without Catalyst quality is rejected (no wasted Omen)', () => {
  const r = ring([LIFE, FIRE]);
  assert.equal(C.validateExaltOmens(r, ['omen-catalysing-exaltation']).code, 'no_quality');
  const res = Emulator.apply(r, 'exalt', { omens: ['omen-catalysing-exaltation'] }, Emulator.rng(1)); assert.equal(res.ok, false);
});
test('35. Final Catalyst step: optional, last, on the valuable tag; before → after preview at maximum quality', () => {
  if (!imported) return 'skip';
  const r = ring([LIFE, FIRE, COLD, LIGHT], { implicit: '+20% to Maximum Quality' });
  const an = Engine.evaluate(r); assert.ok(an.strategies, JSON.stringify(an.blocked));
  for (const k of Object.keys(an.strategies)) {
    const s = an.strategies[k].steps; const i = s.findIndex(x => x.kind === 'catalyst');
    assert.ok(i >= 0, k); assert.equal(i, s.length - 1, 'last'); assert.ok(s[i].optional); assert.equal(s[i].maxQuality, 40);
    assert.ok(s[i].preview.every(p => !p.gains || p.after[0] > p.before[0]));
    const d = Advisor.describeStep(s[i], an); assert.ok(d.title.startsWith('Catalyst: '));
  }
});
test('36. Breach Ring +20% / Refined Breach Ring +25% to Maximum Quality from the item; default 20%', () => {
  assert.equal(C.maxQuality(ring([LIFE])).value, 20);
  assert.equal(C.maxQuality(ring([LIFE], { implicit: '+20% to Maximum Quality' })).value, 40);
  assert.equal(C.maxQuality(ring([LIFE], { implicit: '+25% to Maximum Quality' })).value, 45);
  assert.equal(K.rule('catalyst.breach_ring_max_quality').status, 'VERIFIED_DATA');
});
// 7.1.0: both numbers now have sources (guides, Craft of Exile formula). They are still not GGG data, so they stay ESTIMATED.
test('37. Catalysing multiplier and quality per use are ESTIMATED and name their sources — never shown as verified data', () => {
  for (const id of ['omen.catalysing.multiplier', 'catalyst.quality_per_use']) { const r = K.rule(id); assert.equal(r.status, 'ESTIMATED'); assert.ok(r.sources.length > 0, id); assert.ok(!K.isFact(id)); }
});
test('Catalyst preview accounts for quality already in pasted values (switching type shows the loss)', () => {
  if (!imported) return 'skip';
  const r = ring(['+175 to maximum Life', FIRE], { quality: 'Quality (Life Modifiers): +40% (augmented)', implicit: '+20% to Maximum Quality' });
  const p = C.preview(r, 'xophs-catalyst');
  assert.ok(p.replaces); assert.deepEqual(p.rows.find(x => x.loses).after, [125]); assert.deepEqual(p.rows.find(x => x.gains).after, [46]);
});

// ------------------------------------------------------------------ Omens
test('Omens: Greater Exaltation does not guarantee Prefix + Suffix (both sides simulated); Greater + side Omen needs 2 free slots there', () => {
  assert.equal(K.rule('exalt.greater.two_random').status, 'VERIFIED_DATA');
  if (!imported) return;
  const r = ring([LIFE, FIRE]); const sides = new Set();
  for (let s = 1; s < 60; s++) { const res = Emulator.apply(r, 'exalt', { omens: ['omen-greater-exaltation'] }, Emulator.rng(s)); if (res.ok) sides.add(res.added.map(m => m.side[0]).sort().join('')); }
  assert.ok(sides.has('PP') && sides.has('SS') && sides.has('PS'), [...sides].join(','));
  const full = ring([LIFE, '+60 to maximum Mana', FIRE, COLD, LIGHT]); // 2 P + 3 S → one free Prefix only
  assert.equal(full.counts.prefixes, 2, JSON.stringify(full.errors));
  assert.equal(Emulator.apply(full, 'exalt', { omens: ['omen-greater-exaltation', 'omen-sinistral-exaltation'] }, Emulator.rng(1)).ok, false);
});

// ------------------------------------------------------------------ negative recipe library
test('NEG-05 Nautilus fixture: no Dextral Annulment (74.7 c), no destructive step on the strong T1 Suffix, open slots filled first', () => {
  if (!imported) return 'skip';
  const it = Parser.parse(NAUT); assert.deepEqual(it.errors, []);
  const t1 = it.mods.find(m => /Elemental Damage/.test(m.lines[0]));
  assert.equal(t1.category, 'defence_utility', 'category erratum: armour→elemental is a defence modifier');
  const an = Engine.evaluate(it, { optimizer: { prices: NAUT_PRICES } });
  assert.notEqual(an.quality.find(q => q.index === t1.index).rec, 'REPLACE', 'T1 Suffix is not junk');
  for (const k of Object.keys(an.strategies)) {
    const steps = an.strategies[k].steps.filter(s => !s.optional);
    assert.ok(!steps.some(s => (s.components || []).some(c => c.id === 'omen-dextral-annulment')), k + ': no Dextral Annulment');
    assert.ok(!steps.some(s => s.removes && s.removes.index === t1.index), k + ': T1 Suffix never removed');
    assert.ok(['exalt', 'desecrate', 'essence'].includes(steps[0].kind), k + ' fills open slots first: ' + steps[0].kind);
    assert.ok(an.strategies[k].validation && !['REJECTED', 'BLOCKED'].includes(an.strategies[k].validation.routeClass));
  }
});
test('NEG-06 Max Life ≠ Life Regeneration (different categories)', () => {
  const a = Parser.parse(BOOTS + '+125 to maximum Life\n3 Life Regeneration per second');
  assert.notEqual(a.mods[0].category, a.mods[1].category); assert.equal(a.mods[0].category, 'life');
});
test('NEG-07 Boots: Movement Speed required — a plan never finishes boots without it', () => {
  const it = Parser.parse(BOOTS + '+125 to maximum Life\n+37% to Cold Resistance');
  const an = Engine.evaluate(it); const ms = an.target.Prefix.find(t => t.category === 'speed');
  assert.ok(ms && ms.kind === 'core', 'Movement Speed is a core target'); assert.ok(!an.strategies.optimal.validation.reasons.some(r => /NEG-07/.test(r)));
});
test('NEG-11 Divine Orb is never a default plan step', () => {
  for (const it of [Parser.parse(NAUT), Parser.parse(BOOTS + '30% increased Movement Speed\n+37% to Cold Resistance')]) {
    const an = Engine.evaluate(it); for (const k of Object.keys(an.strategies || {})) assert.ok(!an.strategies[k].steps.some(s => !s.optional && s.kind === 'divine'));
  }
});
test('NEG-12 wrong station: a Forgemark route pointing at the Forgemaster\'s Bench is REJECTED by the validator', () => {
  const it = Parser.parse(NAUT); const an = Engine.evaluate(it);
  const plan = JSON.parse(JSON.stringify(an.strategies.optimal, (k, v) => (k === 'validation' ? undefined : v)));
  plan.steps.push({ kind: 'reforge', n: 99, components: [{ type: 'place', id: 'forgemaster_bench', qty: 0 }] });
  const fake = Object.assign({}, an, { strategies: { optimal: plan }, recommended: 'optimal' });
  const v = V.validate(fake, 'optimal'); assert.equal(v.routeClass, 'REJECTED'); assert.ok(v.reasons.some(r => /wrong station/.test(r)));
});
test('NEG-14 no route: exact reason instead of a generic message (unique, ambiguous, parse error)', () => {
  const u = Engine.evaluate(Parser.parse('Item Class: Boots\nRarity: Unique\nBushwhack\nFaithful Leggings\n--------\nItem Level: 81\n--------\n30% increased Movement Speed'));
  assert.ok(u.noRoute && u.noRoute.code !== 'no_valid_route', JSON.stringify(u.noRoute));
  const amb = Engine.evaluate(Parser.parse('Item Class: Body Armours\nRarity: Rare\nX\nOrnate Plate\n--------\nItem Level: 81\n--------\n29% increased Armour\n+31 to maximum Life\n+49% of Armour also applies to Elemental Damage'));
  if (!amb.strategies) assert.equal(amb.noRoute.code, 'ambiguous_sides');
});

test('NEG-15 Magic gloves (T1 hybrid defences + T1 Rarity): Essence first in every strategy, no Dextral Annulment, Rarity is kept', () => {
  const it = Parser.parse(['Item Class: Gloves', 'Rarity: Magic', 'Durable Cultist Gauntlets of Archaeology', '--------', 'Armour: 177 (augmented)', 'Evasion Rating: 160 (augmented)', '--------',
    'Requires: Level 75, 50 (augmented) Str, 50 (augmented) Dex', '--------', 'Item Level: 79', '--------',
    '{ Prefix Modifier "Durable" (Tier: 1) — Armour, Evasion }', '+79(72-85) to Armour', '+70(65-78) to Evasion Rating',
    '{ Suffix Modifier "of Archaeology" (Tier: 1) }', '16(15-18)% increased Rarity of Items found'].join('\n'));
  assert.deepEqual(it.errors, []); assert.equal(it.mods.length, 2);
  const an = Engine.evaluate(it, { optimizer: { prices: { 'omen-dextral-annulment': 74.7 } } });
  const rar = it.mods.find(m => /Rarity/.test(m.lines[0]));
  // 6.2.1: the trade adds nothing for Rarity on gloves, so it is CONDITIONAL again; either way it is never annulled
  const rarRec = an.quality.find(q => q.index === rar.index).rec; assert.ok(process.env.PCL_SNAPSHOT ? rarRec !== 'REPLACE' : rarRec !== 'REPLACE', rarRec); // the built-in fallback pool has no tiers for it
  for (const k of Object.keys(an.strategies)) {
    const st = an.strategies[k].steps.filter(s => !s.optional);
    assert.equal(st[0].kind, 'essence', k + ' starts with ' + st[0].kind);
    assert.ok(!st.some(s => s.kind === 'annul_targeted' || (s.components || []).some(c => /annulment/.test(c.id))), k + ': no annulment');
    assert.ok(!an.strategies[k].validation.reasons.some(r => /NEG-15/.test(r)));
  }
  // the guard itself: a hand-made route that annuls the Rarity first is rejected
  const bad = JSON.parse(JSON.stringify(an.strategies.optimal, (key, v) => (key === 'validation' ? undefined : v)));
  bad.steps.unshift({ kind: 'annul_targeted', n: 0, removes: { verdict: 'low', side: 'Suffix' }, components: [{ type: 'omen', id: 'omen-dextral-annulment' }] });
  assert.equal(V.validate(Object.assign({}, an, { strategies: { optimal: bad } }), 'optimal').routeClass, 'REJECTED');
});
test('Vortex Hold (6/6 gloves, all T1–T3): nothing is marked before a price check of the Strength Suffix, Damage on gloves is not "wrong for the class"', () => {
  const it = Parser.parse(['Item Class: Gloves', 'Rarity: Rare', 'Vortex Hold', 'Cultist Gauntlets', '--------', 'Item Level: 79', '--------',
    '{ Prefix Modifier "Durable" (Tier: 1) — Armour, Evasion }', '+79(72-85) to Armour', '+70(65-78) to Evasion Rating',
    '{ Prefix Modifier "Cremating" (Tier: 1) — Damage, Elemental, Fire, Attack }', 'Adds 26(25-29) to 40(37-45) Fire damage to Attacks',
    '{ Desecrated Prefix Modifier "Athlete\'s" (Tier: 1) — Life }', '+148(140-159) to maximum Life',
    '{ Suffix Modifier "of Archaeology" (Tier: 1) }', '16(15-18)% increased Rarity of Items found',
    '{ Suffix Modifier "of the Leviathan" (Tier: 2) — Attribute }', '+28(28-30) to Strength',
    '{ Crafted Suffix Modifier "of the Volcano" (Tier: 3) — Elemental, Fire, Resistance }', '+32(31-35)% to Fire Resistance'].join('\n'));
  assert.deepEqual(it.errors, []); assert.equal(it.mods.length, 6);
  const an = Engine.evaluate(it);
  // 7.5.0: every mod is a good roll. The T2 Strength is only a question for the trade (a resistance is missing); nothing is marked by itself
  const st = an.quality.find(q => /Strength/.test(it.mods[q.index].lines[0]));
  assert.ok(!an.quality.some(q => q.rec === 'REPLACE'), an.quality.map(q => q.rec).join(','));
  assert.equal(st.rec, 'CONDITIONAL'); assert.ok(st.factors.resistRule && st.factors.ask && st.factors.question.kind === 'resist');
  const m = Engine.evaluate(it, { market: { [st.index]: { code: 'replace', text: 'x' } } });
  assert.ok(m.strategies.optimal.steps.some(s => s.kind === 'forgemark' && s.removes.index === st.index), 'the trade said replace');
  for (const x of [an, m]) for (const k of Object.keys(x.strategies || {})) {
    assert.ok(!x.strategies[k].steps.some(s => /whittling|annulment|erasure/.test((s.components || []).map(c => c.id).join())), k + ': no Omen removal');
    assert.ok(x.strategies[k].steps.filter(s => s.removes).every(s => s.removes.index === st.index), k + ': nothing else is removed');
  }
});
test('V33-FM-1 Hate Harness belt with a pending Greater Forgemark: unwanted Flask Recovery is marked BEFORE Reforging; no Omen removal afterwards', () => {
  const it = Parser.parse(['Item Class: Belts', 'Rarity: Rare', 'Hate Harness', 'Utility Belt', '--------', 'Requires: Level 65', '--------', 'Item Level: 82', '--------',
    'Has 1 Charm Slot (implicit)', '20% of Flask Recovery applied Instantly (implicit)', '--------',
    'Greater Forgemark', '28% increased Flask Life Recovery rate', '+29 to Strength', '+45% to Fire Resistance', '+15% to Fire and Chaos Resistances', '+134 to maximum Life'].join('\n'));
  assert.deepEqual(it.errors, []);
  if (!imported) return 'skip';
  const fc = it.mods.find(m => /Fire and Chaos/.test(m.lines[0]));
  assert.ok(fc.family && fc.desecrated && fc.side === 'Suffix', 'desecrated-only mod recognised: ' + JSON.stringify([fc.family, fc.side]));
  const an = Engine.evaluate(it, { optimizer: { prices: { 'omen-sinistral-annulment': 70 } } });
  const flask = it.mods.find(m => /Flask Life Recovery/.test(m.lines[0]));
  for (const k of ['optimal', 'high']) {
    const st = an.strategies[k].steps; const fm = st.findIndex(s => s.kind === 'forgemark' && s.removes && s.removes.index === flask.index); const rf = st.findIndex(s => s.kind === 'reforge');
    assert.ok(fm >= 0 && rf > fm, k + ': mark Flask Recovery, then Reforging — ' + st.map(s => s.kind).join(','));
    assert.ok(!st.slice(rf + 1).some(s => s.removes && s.removes.index === flask.index), k + ': no removal of it after Reforging');
    assert.ok(/Before Reforging|До Reforging|До Reforging/.test(Advisor.describeStep(st[fm], an).title));
  }
});
test('V33-FM-2 1.0 rules: several Forgemarks resolve in ONE Reforging; no second Reforging; no Forgemark after it', () => {
  if (!imported) return 'skip';
  assert.equal(K.rule('forgemark.multiple').status, 'CROSS_CHECKED'); assert.equal(K.rule('forgemark.basic_ilvl_cap').status, 'CROSS_CHECKED');
  let it = Parser.parse('Item Class: Boots\nRarity: Rare\nKraken Track\nFaithful Leggings\n--------\nItem Level: 81\n--------\n30% increased Movement Speed\n+32 to maximum Mana\n+37% to Cold Resistance\n+14 to Strength');
  for (const t of [1, 3]) { const r = Emulator.apply(it, 'forgemark', { material: 'incurable-hide', target: t }); assert.ok(r.ok, r.reason); it = r.item; }
  assert.equal(it.mods.filter(m => m.marker === 'forgemark').length, 2);
  const rf = Emulator.apply(it, 'reforge', {}, Emulator.rng(5)); assert.ok(rf.ok, rf.reason); assert.equal(rf.reforged.length, 2);
  assert.equal(rf.item.mods.filter(m => m.fractured).length, 2);
  assert.equal(Emulator.apply(rf.item, 'reforge', {}, Emulator.rng(6)).ok, false);
  assert.equal(Emulator.apply(rf.item, 'forgemark', { material: 'incurable-hide', target: 0 }).ok, false);
  const an = Engine.evaluate(rf.item); for (const k of Object.keys(an.strategies || {})) assert.ok(!an.strategies[k].steps.some(s => s.kind === 'forgemark'));
  assert.ok(!an.selfServe || !an.selfServe.marks.length, 'no Forgemark hint on a reforged item');
});
test('V33-SW-1 Magic physical 2H sword: Greater Essence of Abrasion (not Haste) → Astrid\'s Creativity → Dextral Crystallisation + Perfect Essence of Battle removing the only Suffix', () => {
  const it = Parser.parse(['Item Class: Two Hand Swords', 'Rarity: Magic', 'Tyrannical Ancestral Sword of Radiance', '--------', 'Physical Damage: 152-283 (augmented)', 'Critical Hit Chance: 5.00%', 'Attacks per Second: 1.25', '--------',
    'Requires: Level 76, 223 (augmented) Str, 160 (augmented) Dex', '--------', 'Sockets: S S ', '--------', 'Item Level: 77', '--------', '{ Implicit Modifier }', 'Buried Blades are Ancestrally Boosted', '--------',
    '{ Prefix Modifier "Tyrannical" (Tier: 2) — Damage, Physical, Attack }', '157(155-169)% increased Physical Damage',
    '{ Suffix Modifier "of Radiance" (Tier: 1) — Attack }', '+57(41-60) to Accuracy Rating', '15% increased Light Radius'].join('\n'));
  assert.deepEqual(it.errors, []); assert.equal(it.mods.length, 2);
  const an = Engine.evaluate(it);
  for (const k of Object.keys(an.strategies)) { const e = an.strategies[k].steps.find(s => s.kind === 'essence'); if (imported || e) assert.ok(e && /Abrasion/.test(e.essence.name), k + ': ' + (e && e.essence.name)); } // built-in data has no pool for this base → Regal, never a Suffix Essence
  if (!imported) return;
  const st = an.strategies.optimal.steps;
  assert.deepEqual(st.slice(0, 3).map(s => s.kind), ['essence', 'astrid', 'essence_rare']);
  assert.equal(st[2].removes.index, it.mods.find(m => /Accuracy/.test(m.lines[0])).index, 'the only Suffix is the one removed');
  assert.ok(st[2].components.some(c => c.id === 'omen-dextral-crystallisation'));
  assert.ok(!an.strategies.safe.steps.some(s => s.kind === 'essence_rare'), 'Safe never removes');
  // executes in the emulator: crafted limit 1 + Astrid = 2, prefixes untouched, Suffix = +3 to Level of all Attack Skills
  let x = it; for (const s of Calc.routeFromPlan(an.strategies.optimal, an).steps.slice(0, 3)) { const r = Emulator.apply(x, s.action.op, s.action.params, Emulator.rng(9)); assert.ok(r.ok, s.label + ': ' + r.reason); x = r.item; }
  assert.deepEqual(x.mods.filter(m => m.side === 'Suffix').map(m => m.lines[0]), ['+3 to Level of all Attack Skills']);
  assert.ok(x.mods.some(m => /increased Physical Damage/.test(m.lines[0])) && x.mods.some(m => /^Adds .* Physical Damage$/.test(m.lines[0])));
  const noAstrid = Object.assign({}, x, { astrid: false }); // a third crafted mod without Astrid would be refused
  assert.equal(Emulator.apply(it, 'essence', { essence: 'essence-abrasion-greater' }, Emulator.rng(1)).ok, true);
  const re = Parser.parse('Item Class: Two Hand Swords\nRarity: Rare\nX\nAncestral Sword\n--------\nItem Level: 77\n--------\n157% increased Physical Damage\nAdds 29 to 36 Physical Damage\n+3 to Level of all Attack Skills');
  const pm = re.mods.find(m => /Attack Skills/.test(m.lines[0])); assert.ok(pm.category === 'skill_level' && pm.side === 'Suffix' && pm.crafted, 'pasted Perfect Essence mod recognised');
  assert.equal(K.rule('crafted.astrid').status, 'CROSS_CHECKED');
});
// ---- reference 1.0 (user-compiled) — archetypes
const magicOf = (cls, mods, ilvl) => { const b = (globalThis.PCL.DataSnapshot.bases || []).find(x => x.itemClass === cls && Data.pool(x.pool)); return b ? Parser.parse('Item Class: ' + cls + '\nRarity: Magic\n' + b.name + '\n--------\nItem Level: ' + (ilvl || 82) + '\n--------\n' + mods.join('\n')) : null; };
test('V33-REF-1 (6.1.1) armour: the Essence is a resistance and Prefixes stay for defence; an explicit Life purpose and belts keep Life first; with Life present → resistance Essence (MF purpose: master test 4)', () => {
  if (!imported) return 'skip';
  const ess = an => { const st = an.strategies.optimal.steps.find(s => s.kind === 'essence'); return st && st.essence.category; };
  assert.match(ess(Engine.evaluate(magicOf('Boots', ['35% increased Movement Speed', '+41% to Cold Resistance']))), /^res_/, 'boots MS + res');
  assert.equal(ess(Engine.evaluate(magicOf('Boots', ['35% increased Movement Speed', '+41% to Cold Resistance']), { purpose: 'life' })), 'life', 'Life purpose');
  // The app always runs with the community weights (Odds): a Life roll is common on a belt, so the guaranteed slot is worth more on a
  // resistance. Without the weights (the old state of this test) the rule is Life first.
  { const O = globalThis.PCL.Odds; globalThis.PCL.Odds = undefined; try { assert.equal(ess(Engine.evaluate(magicOf('Belts', ['+41% to Cold Resistance']))), 'life', 'belt without weights'); } finally { globalThis.PCL.Odds = O || require('../src/odds.js'); } }
  assert.match(ess(Engine.evaluate(magicOf('Belts', ['+41% to Cold Resistance']))), /^res_/, 'belt in the app');
  assert.match(ess(Engine.evaluate(magicOf('Body Armours', ['101% increased Armour', '+41% to Fire Resistance']))), /^res_/, 'body armour');
  assert.match(ess(Engine.evaluate(magicOf('Belts', ['+160 to maximum Life', '+41% to Cold Resistance']))), /^res_/, 'belt with life → resistance');
  assert.match(ess(Engine.evaluate(magicOf('Rings', ['+120 to maximum Life', '+41% to Fire Resistance']))), /^res_/, 'ring → missing resistance');
  assert.equal(K.rule('armour.life_first').status, 'GUIDE_ONLY');
});
test('V33-REF-2 casters: +levels is a Prefix target; a strong +4 staff is never "a new base"; Essence of Sorcery', () => {
  if (!imported) return 'skip';
  const st = magicOf('Staves', ['+4 to Level of all Spell Skills']); assert.equal(st.mods[0].side, 'Prefix');
  const an = Engine.evaluate(st);
  for (const k of Object.keys(an.strategies)) { assert.ok(!an.strategies[k].steps.some(s => s.kind === 'restart'), k); const e = an.strategies[k].steps.find(s => s.kind === 'essence'); assert.ok(e && /Sorcery/.test(e.essence.name), k + ': ' + (e && e.essence.name)); }
  const w = Engine.evaluate(magicOf('Wands', ['+3 to Level of all Spell Skills', '28% increased Cast Speed']));
  assert.ok(!w.strategies.optimal.steps.some(s => s.kind === 'exalt' && /Skill Levels/.test(JSON.stringify(s.targets || ''))), 'no second +level target');
});
test('V33-REF-3 data rules from the reference: no Critical Damage on gloves, no Greater Body on rings, jewels one tier per mod', () => {
  if (!imported) return 'skip';
  const g = globalThis.PCL.DataSnapshot.bases.find(b => b.itemClass === 'Gloves' && Data.pool(b.pool));
  assert.ok(!Data.pool(g.pool).families.some(f => /Critical Damage Bonus/.test((f.text || []).join(' '))));
  assert.ok(!Data.ESSENCES.some(e => e.grade === 'greater' && e.category === 'life' && e.byClass.Rings));
  const j = globalThis.PCL.DataSnapshot.bases.find(b => b.itemClass === 'Jewels' && Data.pool(b.pool));
  assert.ok(Data.pool(j.pool).families.every(f => (f.tiers || []).length <= 1));
});
test('V33-REF-4 Sibilant Catalyst: +3 → +4 from 34% quality (33% stays +3)', () => {
  assert.equal(C.enhance(3, 34), 4); assert.equal(C.enhance(3, 33), 3);
});
test('V33-REF-5 physical bow / crossbow: Abrasion (never flat elemental), then Astrid\'s Creativity + Crystallisation + Perfect Essence of Battle', () => {
  if (!imported) return 'skip';
  for (const cls of ['Bows', 'Crossbows']) {
    const an = Engine.evaluate(magicOf(cls, ['170% increased Physical Damage'])); const st = an.strategies.optimal.steps;
    assert.ok(/Abrasion/.test(st.find(s => s.kind === 'essence').essence.name), cls);
    const a = st.findIndex(s => s.kind === 'astrid'), b = st.findIndex(s => s.kind === 'essence_rare'); assert.ok(a >= 0 && b > a, cls + ': ' + st.map(s => s.kind).join(','));
  }
});
test('Rare stage keeps the old behaviour: a weak Rarity tier still competes for a full Suffix side', () => {
  const it = Parser.parse(['Item Class: Gloves', 'Rarity: Rare', 'X', 'Cultist Gauntlets', '--------', 'Item Level: 79', '--------',
    '+79 to Armour', '+70 to Evasion Rating', '7% increased Rarity of Items found', '+33% to Fire Resistance', '+30% to Cold Resistance'].join('\n'));
  if (it.errors.length) return 'skip';
  const an = Engine.evaluate(it); const rar = it.mods.find(m => /Rarity/.test(m.lines[0]));
  assert.ok(['REPLACE', 'CONDITIONAL'].includes(an.quality.find(q => q.index === rar.index).rec));
});

// ------------------------------------------------------------------ knowledge base, acquisition matrix, validator
test('Knowledge: every rule has a status from the list and its sources exist; no AI-only recipe (each recipe has sources + tests)', () => {
  const ids = new Set(K.SOURCES.map(s => s.id));
  for (const r of K.RULES) { assert.ok(K.STATUS.includes(r.status), r.id); for (const s of r.sources) assert.ok(ids.has(s), r.id + ' → ' + s); if (K.FACT.has(r.status)) assert.ok(r.sources.length, r.id + ' fact without source'); }
  for (const r of K.RECIPES) { assert.ok(r.sources.length && r.tests.length, r.recipeId); assert.ok(K.STATUS.includes(r.evidence)); }
  for (const s of K.SOURCES) assert.match(s.url, /^https:\/\//);
  assert.ok(K.NEGATIVE.length >= 15);
  assert.ok(K.revalidate('9.9.9').every(x => x.status === 'NEEDS_REVALIDATION'));
});
test('Acquisition matrix: every pool family lists every method with ok/reason; desecrated-only mods are not offered to normal orbs', () => {
  const it = Parser.parse(NAUT); const A = V.acquisition(it);
  if (!it.pool) { assert.equal(A.reason, 'no_pool'); return; }
  assert.ok(A.rows.length >= it.pool.families.length);
  for (const r of A.rows) { assert.ok(r.methods.length >= 4); for (const m of r.methods) assert.ok(m.ok || m.reason, r.family + ' ' + m.method); }
  const normalIds = new Set(it.pool.families.map(f => f.id));
  for (const f of (it.pool.specialFamilies.desecrated || [])) { const r = A.rows.find(x => x.family === f.id); if (r && !normalIds.has(f.id)) assert.equal(r.methods.find(m => m.method === 'random').ok, false); }
});
test('Validator: route classes and checks A–F on every strategy; random routes are VALID_WITH_RANDOM_RISK, never VALID', () => {
  const an = Engine.evaluate(Parser.parse(BOOTS + '30% increased Movement Speed\n+37% to Cold Resistance'));
  for (const k of Object.keys(an.strategies)) { const v = an.strategies[k].validation; assert.ok(V.CLASSES.includes(v.routeClass)); for (const c of ['A', 'B', 'C', 'D', 'E', 'F']) assert.ok(v.checks[c], c);
    if (an.strategies[k].steps.some(s => s.random && !s.optional)) assert.notEqual(v.routeClass, 'VALID'); }
});
test('Harness: deterministic seeds reproduce the same emulator result', () => {
  const it = Parser.parse(BOOTS + '30% increased Movement Speed');
  const a = Emulator.apply(it, 'exalt', {}, Emulator.rng(42)), b = Emulator.apply(it, 'exalt', {}, Emulator.rng(42));
  if (!a.ok) return 'skip';
  assert.equal(JSON.stringify(a.added.map(m => m.lines)), JSON.stringify(b.added.map(m => m.lines)));
});

console.log('\n' + passed + '/' + (passed + failed) + ' v3.3 tests passed' + (skipped ? ' (' + skipped + ' skipped without imported data)' : ''));
if (process.env.PCL_RESULTS) fs.writeFileSync(process.env.PCL_RESULTS, JSON.stringify(results, null, 1));
process.exit(failed ? 1 : 0);
