// Unit tests for Parser, Data Engine, Calculation Engine and Advisor.
// Usage: node tests/engine.test.cjs
const assert = require('node:assert/strict');
const path = require('node:path');
globalThis.PCL = {};
for (const m of ['data.js', 'parser.js', 'state.js', 'emulator.js', 'calc.js', 'engine.js', 'advisor.js']) require(path.join(__dirname, '..', 'src', m));
const { Data, Parser, Engine, Advisor } = globalThis.PCL;

let passed = 0, failed = 0;
const test = (name, fn) => { try { fn(); passed++; console.log('PASS ' + name); } catch (e) { failed++; console.log('FAIL ' + name + '\n     ' + e.message); } };

const H = 'Item Class: Boots\n';
const item = (rarity, mods, opts = {}) => Parser.parse(
  (opts.cls ? 'Item Class: ' + opts.cls + '\n' : H) + 'Rarity: ' + rarity + '\n' + (rarity === 'Normal' ? '' : (opts.name || 'Test Name') + '\n') + (opts.base || 'Faithful Leggings') +
  '\n--------\nItem Level: ' + (opts.ilvl || 81) + '\n--------\n' + mods.join('\n') + (opts.tail ? '\n--------\n' + opts.tail : ''));
const ev = (it, o) => Engine.evaluate(it, o);
const plan = (it, k = 'optimal', o) => ev(it, o).strategies[k];
const kinds = p => p.steps.map(s => s.kind);
const allowed = (an, id) => an.eligibility.find(a => a.id === id).allowed;
const usesCurrency = (p, id) => p.steps.some(s => s.components.some(c => c.id === id));

const MS = '30% increased Movement Speed', LIFE = '+125 to maximum Life', MANA = '+95 to maximum Mana', COLD = '+37% to Cold Resistance', FIRE = '+33% to Fire Resistance',
  LIGHT = '+38% to Lightning Resistance', STR = '+14 to Strength', INC = '85% increased Armour and Energy Shield';

const REGRESSION = `Item Class: Boots
Rarity: Magic
Cheetah's Faithful Leggings of the Ice

Armour: 134
Energy Shield: 37

Item Level: 81

{ Prefix Modifier "Cheetah's" (Tier: 2) — Speed }

30% increased Movement Speed

{ Suffix Modifier "of the Ice" (Tier: 2) — Elemental, Cold, Resistance }

+37(36-40)% to Cold Resistance`;

// ------------------------------------------------------------ REGRESSION (user item)
test('REGRESSION: user boots parse — base, class, rarity, iLvl', () => {
  const it = Parser.parse(REGRESSION);
  assert.equal(it.itemClass, 'Boots'); assert.equal(it.baseType, 'Faithful Leggings'); assert.equal(it.baseConfidence, 'verified');
  assert.equal(it.rarity, 'Magic'); assert.equal(it.itemLevel, 81); assert.equal(it.format, 'advanced');
});
test('REGRESSION: exactly 2 explicit, 1 prefix, 1 suffix — never 4/2', () => {
  const it = Parser.parse(REGRESSION);
  assert.equal(it.counts.explicit, 2); assert.equal(it.counts.max, 2); assert.equal(it.counts.prefixes, 1); assert.equal(it.counts.suffixes, 1);
  assert.equal(it.counts.confidence, 'verified'); assert.deepEqual(it.errors, []);
});
test('REGRESSION: tiers and names', () => {
  const [a, b] = Parser.parse(REGRESSION).mods;
  assert.equal(a.side, 'Prefix'); assert.equal(a.affixName, "Cheetah's"); assert.equal(a.tier, 2); assert.equal(a.family, 'movement_speed');
  assert.equal(b.side, 'Suffix'); assert.equal(b.affixName, 'of the Ice'); assert.equal(b.tier, 2); assert.equal(b.values[0], 37); assert.deepEqual(b.ranges[0], [36, 40]);
});
test('REGRESSION: no Augmentation, no Annulment, no early Divine', () => {
  const an = ev(Parser.parse(REGRESSION));
  assert.equal(allowed(an, 'augment'), false); assert.equal(allowed(an, 'annul'), false); assert.equal(allowed(an, 'divine'), false);
  for (const k of ['safe', 'optimal', 'high']) {
    const p = an.strategies[k];
    assert.ok(!usesCurrency(p, 'augment') && !usesCurrency(p, 'annul'), k);
    assert.ok(!p.steps.some(s => s.kind === 'divine'), k + ': no Divine in plan');
  }
});
test('REGRESSION: full Magic → Rare plan reaching 6/6 with resistance suffixes ("Fill every slot" on)', () => {
  // 5.6.2: the full 6/6 route is the default again; "stop at the build goals" is an option
  const g = ev(Parser.parse(REGRESSION), { fillAll: false }).strategies.optimal;
  assert.ok(g.goalMet && g.final.count >= 4, 'option: stops at the goals');
  assert.ok(ev(Parser.parse(REGRESSION)).strategies.optimal.full, 'default: 6/6');
  const an = ev(Parser.parse(REGRESSION), { fillAll: true });
  const p = an.strategies[an.recommended];
  assert.equal(p.steps[0].kind, 'essence'); assert.equal(p.steps[0].after.rarity, 'Rare');
  assert.ok(p.reachesFull); assert.equal(p.final.count, 6); assert.equal(p.final.prefixes, 3); assert.equal(p.final.suffixes, 3);
  const sfx = an.target.Suffix.map(s => s.category).sort();
  assert.deepEqual(sfx, ['res_cold', 'res_fire', 'res_lightning']);
  const pfx = an.target.Prefix.map(s => s.category);
  assert.deepEqual(pfx, ['speed', 'defence', 'life']); // 6.1.1: defence first, Life only as a random roll
});
test('REGRESSION: preserves both valuable mods (core, best tier at iLvl 81)', () => {
  const an = ev(Parser.parse(REGRESSION));
  assert.ok(an.mods.every(m => m.verdict === 'core' && m.isBestAvailable && m.protected));
});
test('REGRESSION: iLvl 81 never promises 35% MS or 41–45% resistances', () => {
  const an = ev(Parser.parse(REGRESSION));
  const notes = Advisor.ilvlText(an).join(' ');
  assert.match(notes, /Hellion's \(35\) требует iLvl 82/); assert.match(notes, /\(41–45\) требует iLvl 82/);
  const fams = Engine.familiesFor(an.pool, 'Prefix', { ilvl: 81 });
  assert.equal(Engine.bestTier(fams.find(f => f.id === 'movement_speed'), 81).tier, 2);
  assert.equal(Engine.bestTier(an.pool.families.find(f => f.id === 'fire_res'), 81).ranges[0][1], 40);
});
test('REGRESSION: plain Ctrl+C of the same boots gives the same counts', () => {
  const it = Parser.parse("Item Class: Boots\nRarity: Magic\nCheetah's Faithful Leggings of the Ice\n--------\nItem Level: 81\n--------\n30% increased Movement Speed\n+37% to Cold Resistance");
  assert.equal(it.baseType, 'Faithful Leggings'); assert.equal(it.counts.explicit, 2); assert.equal(it.counts.prefixes, 1); assert.equal(it.counts.suffixes, 1); assert.equal(it.mods[1].tier, 2);
});

// ------------------------------------------------------------ 20 mandatory scenarios
test('01 Normal → Magic', () => {
  const an = ev(item('Normal', []));
  assert.equal(an.strategies.optimal.steps[0].kind, 'transmute'); assert.ok(allowed(an, 'transmute')); assert.ok(!allowed(an, 'augment'));
  assert.ok(an.strategies.optimal.reachesFull); assert.equal(an.completion.label, 'Need crafting');
});
test('02 Magic with one Prefix → Augmentation forced to Suffix', () => {
  const an = ev(item('Magic', [MS])); const s = an.strategies.optimal.steps[0];
  assert.ok(allowed(an, 'augment')); assert.equal(s.kind, 'augment'); assert.equal(s.forcedSide, 'Suffix');
});
test('03 Magic with one Suffix → Augmentation forced to Prefix', () => {
  const s = plan(item('Magic', [COLD])).steps[0]; assert.equal(s.kind, 'augment'); assert.equal(s.forcedSide, 'Prefix');
});
test('04 Magic with two modifiers: no Augmentation, Rare upgrade next', () => {
  const an = ev(item('Magic', [MS, COLD])); assert.ok(!allowed(an, 'augment')); assert.ok(allowed(an, 'regal'));
  assert.equal(an.strategies.optimal.steps[0].after.rarity, 'Rare');
});
test('05 Magic → Rare: Essence when the class has one, otherwise Regal', () => {
  const it = Parser.parse('Item Class: Rings\nRarity: Magic\nX\nAmethyst Ring\n--------\nItem Level: 82\n--------\n+80 to maximum Life\n+30% to Fire Resistance');
  const p = plan(it); assert.equal(p.steps[0].after.rarity, 'Rare');
  const ringEssences = Data.ESSENCES.filter(e => e.on === 'Magic' && e.byClass.Rings);
  if (!ringEssences.length) { // built-in data: no Essence record for Rings
    assert.equal(p.steps[0].kind, 'regal'); assert.ok(p.steps[0].components.some(c => /Coronation/.test(c.name)), 'side omen for Regal');
  } else { // imported PoE2DB outcomes: a Ring Essence that does not repeat Life or Fire Resistance
    assert.ok(['essence', 'regal'].includes(p.steps[0].kind));
    if (p.steps[0].kind === 'essence') { const e = p.steps[0].essence; assert.ok(e.byClass.Rings); assert.ok(!['life_flat', 'fire_res'].includes(e.family)); }
  }
});
test('06 Magic → Rare via matching Essence (class, rarity, group checked)', () => {
  const p = plan(item('Magic', [MS, COLD]));
  const e = p.steps[0].essence; assert.ok(e.byClass.Boots); assert.equal(e.on, 'Magic'); assert.notEqual(e.family, 'cold_res');
  const withLife = plan(item('Magic', [LIFE, COLD]));
  assert.notEqual(withLife.steps.find(s => s.kind === 'essence').essence.family, 'life_flat', 'no duplicate group');
});
test('07 Normal → Rare via Alchemy is valid but not the recommended route', () => {
  const an = ev(item('Normal', [])); assert.ok(allowed(an, 'alchemy'));
  assert.ok(!usesCurrency(an.strategies.optimal, 'alchemy'));
  assert.ok(!allowed(ev(item('Magic', [MS])), 'alchemy'));
});
test('08 Rare with 3 modifiers → 3 add steps to 6/6 (fill every slot)', () => {
  const p = plan(item('Rare', [MS, COLD, FIRE]), 'optimal', { fillAll: true });
  const adds = p.steps.filter(s => s.kind === 'exalt').reduce((n, s) => n + s.adds, 0) + p.steps.filter(s => s.kind === 'desecrate').length;
  assert.equal(adds, 3); assert.ok(p.reachesFull);
});
test('09 Rare with 4 modifiers → 2 adds (fill every slot)', () => {
  const p = plan(item('Rare', [MS, LIFE, COLD, FIRE]), 'optimal', { fillAll: true });
  // v4: Greater Exaltation may add both mods in one step — count added mods, not steps
  assert.equal(p.steps.filter(s => s.kind === 'exalt' || s.kind === 'desecrate').reduce((t, s) => t + (s.adds || 1), 0), 2); assert.ok(p.reachesFull);
});
test('10 Rare with 5 modifiers → One modifier remaining (fill every slot)', () => {
  const an = ev(item('Rare', [MS, LIFE, COLD, FIRE, LIGHT]), { fillAll: true });
  assert.equal(an.completion.label, 'One modifier remaining');
  // Optimal Craft TZ: the last Prefix slot is filled by the better of two complete routes — Exalted, or Abyss (Bone + Reveal, choice of 3)
  // when the desecrated pool holds a missing target. Either way it is the Prefix, and Abyss only adds (nothing is removed).
  const o = an.strategies.optimal;
  assert.equal(o.steps[0].side, 'Prefix'); assert.ok(['exalt', 'desecrate'].includes(o.steps[0].kind));
  assert.ok(o.routes.length >= 2 && o.routes.some(r => r.id === 'ordinary'), 'both routes compared');
  if (o.steps[0].kind === 'desecrate') { assert.equal(o.steps[1].kind, 'reveal'); assert.deepEqual(o.steps[0].atRisk, []); assert.ok(o.abyss.decision.used); }
  assert.equal(an.strategies.high.steps[0].kind, 'desecrate'); assert.equal(an.strategies.high.steps[1].kind, 'reveal', 'Desecration is followed by a separate Reveal step');
});
test('11 Rare with 6 modifiers → no Exalted, QUALITY/FULL completion', () => {
  const an = ev(item('Rare', [MS, LIFE, INC, COLD, FIRE, LIGHT]));
  assert.ok(!allowed(an, 'exalted')); assert.ok(['QUALITY', 'FULL'].includes(an.completion.grade), an.completion.grade);
  assert.ok(an.completion.checks.every(c => c.ok)); assert.ok(!an.strategies.optimal.steps.some(s => !s.optional));
});
test('12 Rare with full Prefixes → Exalted forced to Suffix, no side omen (v4: Greater fills both open Suffixes; fill every slot)', () => {
  const s = plan(item('Rare', [MS, LIFE, INC, COLD]), 'optimal', { fillAll: true }).steps[0];
  assert.equal(s.side, 'Suffix'); assert.ok(s.forcedSide);
  assert.ok(!s.components.some(c => /sinistral|dextral/.test(c.id)), 'side omen would be wasted: Prefixes are full');
  assert.ok(s.components.some(c => c.id === 'omen-greater-exaltation') && s.adds === 2, 'two Suffix targets missing, two Suffix slots open → Greater + one Exalted');
});
test('13 Rare with full Suffixes → Exalted forced to Prefix (fill every slot)', () => {
  const s = plan(item('Rare', [MS, COLD, FIRE, LIGHT]), 'optimal', { fillAll: true }).steps[0]; assert.equal(s.side, 'Prefix'); assert.ok(s.forcedSide);
});
test('14 Rare with bad modifier → Varric\'s Reforging Bench (Optimal / High), Safe keeps; Whittling only for an item worth ≥ 15 Divine', () => {
  const it = item('Rare', [MS, LIFE, INC, COLD, FIRE, STR]);
  const an = ev(it);
  assert.equal(an.completion.grade, 'BEST_AVAILABLE');
  // 5.6.2 user rule: junk mods always go to the bench — Forgemark on the junk mod, then the single Reforging
  for (const k of ['optimal', 'high']) {
    const st = an.strategies[k].steps, fm = st.find(s => s.kind === 'forgemark');
    assert.ok(fm && !fm.optional && it.mods[fm.removes.index].family === 'strength', k);
    assert.ok(st.some(s => s.kind === 'reforge' && s.components.some(c => c.id === 'conquerors_reforging_bench')), k + ': Varric\'s Reforging Bench');
    assert.ok(!st.some(s => s.method === 'whittling' || (s.options || []).some(o => o.method === 'whittling')), k + ': no Whittling');
  }
  assert.ok(!an.strategies.safe.steps.some(s => ['replace', 'forgemark'].includes(s.kind)));
  assert.ok(!an.strategies.optimal.steps.some(s => s.components.some(c => c.id === 'annul')), 'no blind Annulment');
  // bench unavailable (a Fractured mod): Whittling + Chaos only when the item is worth ≥ 15 Divine
  const fr = item('Rare', [MS + ' (fractured)', LIFE, INC, COLD, FIRE, STR]);
  const wh = o => ['optimal', 'high'].some(k => ev(fr, o).strategies[k].steps.some(s => s.method === 'whittling' || (s.options || []).some(x => x.method === 'whittling')));
  assert.ok(!wh({}) && !wh({ itemValueDivine: 10 }), 'cheap or unpriced → no Whittling');
  assert.ok(wh({ itemValueDivine: 20 }), 'worth 20 Divine → Whittling offered');
});
test('15 Fractured item: flag, never removed, no second Fracturing', () => {
  const it = item('Rare', [MS + ' (fractured)', MANA, LIFE, COLD, FIRE, STR]);
  assert.ok(it.mods[0].fractured); const an = ev(it);
  assert.ok(!allowed(an, 'fracturing'));
  for (const k of ['optimal', 'high']) for (const s of an.strategies[k].steps) if (s.removes) assert.notEqual(s.removes.index, 0);
});
test('16 Corrupted item: blocked, no plan, explained', () => {
  const an = ev(item('Rare', [MS, COLD], { tail: 'Corrupted' }));
  assert.ok(an.blocked.some(b => b.code === 'corrupted')); assert.equal(an.strategies, null); assert.equal(an.completion.grade, 'CAPACITY_LIMITED');
  assert.ok(an.eligibility.every(a => !a.allowed));
});
test('17 Desecrated item: flag, not fracturable, no second Desecration', () => {
  const it = item('Rare', [MS, LIFE, COLD, '+20% to Chaos Resistance (desecrated)']);
  assert.ok(it.mods[3].desecrated); const an = ev(it);
  assert.ok(!allowed(an, 'fracturing'), 'desecrated mods do not count toward 4');
  assert.ok(!an.strategies.optimal.steps.some(s => (s.alternatives || []).includes('desecrate_suffix')));
});
test('18 Modifier impossible at the item level → error, plan blocked', () => {
  const it = item('Magic', ['35% increased Movement Speed', COLD]);
  assert.ok(it.mods[0].ilvlConflict); assert.ok(it.errors.length); assert.equal(ev(it).strategies, null);
});
test('19 Unexpected random result → old recipe not continued', () => {
  const before = Parser.parse(REGRESSION); const an = ev(before);
  // 6.1.1: the planned Essence on armour is a resistance (Suffix) — a Life Prefix contradicts it
  const after = Parser.parse('Item Class: Boots\nRarity: Rare\nX\nFaithful Leggings\n--------\nItem Level: 81\n--------\n' + MS + '\n' + COLD + '\n' + LIFE);
  const d = Advisor.diff(before, an.strategies.optimal, after);
  assert.equal(d.expectation.verdict, 'unexpected');
  const re = ev(after); assert.ok(re.strategies.optimal.steps[0].kind === 'exalt');
});
test('20 Re-paste after craft → step recognised, remaining route rebuilt', () => {
  const before = Parser.parse(REGRESSION); const an = ev(before);
  const after = Parser.parse('Item Class: Boots\nRarity: Rare\nX\nFaithful Leggings\n--------\nItem Level: 81\n--------\n' + MS + '\n' + COLD + '\n' + FIRE);
  const d = Advisor.diff(before, an.strategies.optimal, after);
  assert.equal(d.expectation.verdict, 'as_planned'); assert.equal(d.rarityChange, 'Magic → Rare');
  const p = ev(after).strategies.optimal; assert.equal(p.steps[0].before.count, 3); assert.ok(p.reachesFull);
});

// ------------------------------------------------------------ parser robustness
test('Implicit, rune and enchant lines never take explicit slots', () => {
  const it = item('Rare', ['+10% to Fire Resistance (rune)', '5% increased Movement Speed (implicit)', MS, COLD]);
  assert.equal(it.counts.explicit, 2); assert.equal(it.runeMods.length, 1); assert.equal(it.implicits.length, 1);
});
test('Quality / properties are not counted as modifiers', () => {
  const it = Parser.parse('Item Class: Boots\nRarity: Rare\nX\nFaithful Leggings\n--------\nQuality: +20% (augmented)\nArmour: 160 (augmented)\n--------\nRequires: Level 65, 47 Str, 47 Int\n--------\nSockets: S S\n--------\nItem Level: 81\n--------\n' + MS);
  assert.equal(it.counts.explicit, 1); assert.equal(it.quality, 20); assert.equal(it.sockets, 'S S');
});
test('Hybrid modifier lines form ONE modifier (flat Armour + ES)', () => {
  const it = item('Rare', [MS, '+70 to Armour', '+20 to maximum Energy Shield', COLD]);
  assert.equal(it.counts.explicit, 3); assert.equal(it.mods[1].family, 'flat_ar_es'); assert.equal(it.counts.prefixes, 2);
});
test('Ambiguous hybrid split → flagged, plan asks for Ctrl+Alt+C', () => {
  const it = item('Rare', [MS, '35% increased Armour and Energy Shield', '+80 to Stun Threshold', COLD]);
  assert.equal(it.counts.confidence, 'ambiguous'); const an = ev(it);
  assert.ok(an.blocked.some(b => b.code === 'ambiguous')); assert.equal(an.strategies, null);
});
test('Conflicting modifier groups → error', () => {
  const it = Parser.parse('Item Class: Boots\nRarity: Rare\nX\nFaithful Leggings\n--------\nItem Level: 81\n--------\n{ Suffix Modifier "of the Ice" (Tier: 2) }\n+37% to Cold Resistance\n{ Suffix Modifier "of the Walrus" (Tier: 4) }\n+27% to Cold Resistance');
  assert.ok(it.mods.some(m => m.groupConflict)); assert.ok(it.errors.length);
});
test('Magic with more than 2 explicit lines → validation error, not silent', () => {
  const it = item('Magic', [MS, COLD, FIRE]); assert.ok(it.errors.some(e => /не может иметь 3/.test(e)));
});
test('Rare Jewel capacity comes from data (2+2), not hardcoded 6', () => {
  const cap = Data.capacityFor('Jewels', 'Rare'); assert.equal(cap.max, 4); assert.equal(cap.verified, false);
  assert.equal(Data.capacityFor('Boots', 'Rare').max, 6);
});
test('Unknown base (Helmet): sides Detected, plan still built, odds Unknown', () => {
  const it = Parser.parse('Item Class: Helmets\nRarity: Rare\nX\nSome Helm\n--------\nItem Level: 80\n--------\n+80 to maximum Life\n+30% to Fire Resistance');
  assert.equal(it.mods[0].sideConfidence, 'detected'); assert.equal(it.counts.confidence, 'detected');
  const an = ev(it); assert.ok(an.strategies.optimal.reachesFull); assert.equal(an.probability.status, 'unknown');
});
test('Corrupted lines / unidentified / missing header handled', () => {
  assert.ok(ev(item('Rare', [MS], { tail: 'Unidentified' })).blocked.some(b => b.code === 'unidentified'));
  assert.ok(Parser.parse('garbage text').errors.length >= 1);
});
test('Unsupported class (currency) is blocked', () => {
  const an = ev(Parser.parse('Item Class: Stackable Currency\nRarity: Currency\nExalted Orb'));
  assert.equal(an.strategies, null);
});

// ------------------------------------------------------------ engine rules
test('Exalted never offered without a free slot', () => {
  const an = ev(item('Rare', [MS, LIFE, INC, COLD, FIRE, LIGHT])); assert.ok(!allowed(an, 'exalted'));
  assert.ok(!allowed(ev(item('Magic', [MS])), 'exalted'));
});
test('Augmentation never offered on Rare', () => { assert.ok(!allowed(ev(item('Rare', [MS])), 'augment')); });
test('Annulment only with a concrete removal target', () => {
  assert.ok(!allowed(ev(item('Rare', [MS, COLD])), 'annul'));
  assert.ok(allowed(ev(item('Rare', [MS, MANA, COLD])), 'annul'));
});
test('Divine is never a mandatory plan step; only an optional final polish once nothing else is needed (5.6.1)', () => {
  assert.ok(!allowed(ev(item('Rare', [MS, '+101 to maximum Life'])), 'divine'));
  const an = ev(item('Rare', [MS, '+101 to maximum Life', INC, COLD, FIRE, LIGHT]), { itemValueDivine: 40 });
  assert.ok(allowed(an, 'divine'));
  for (const k of ['safe', 'optimal', 'high']) {
    const st = an.strategies[k].steps;
    for (const d of st.filter(s => s.kind === 'divine')) {
      assert.ok(d.optional && d.polish, 'divine only optional');
      assert.ok(!st.some(s => !s.optional), 'divine only when no mandatory step is left');
      assert.ok(d.targets.length && d.targets.every(i => an.mods.find(a => a.index === i).lowRoll), 'divine names the low rolls');
    }
  }
  // a 2-mod Rare never gets a Divine step: the goals are not met and Divine does not add mods
  for (const k of ['safe', 'optimal', 'high']) assert.ok(!ev(item('Rare', [MS, '+101 to maximum Life'])).strategies[k].steps.some(s => s.kind === 'divine'));
});
test('5.6.2 user rule: Divine Orb only for an item worth ≥ 15 Divine (its own trade price); never without a price', () => {
  const six = item('Rare', [MS, '+101 to maximum Life', INC, COLD, FIRE, LIGHT]);
  const has = o => ['safe', 'optimal', 'high'].some(k => ev(six, o).strategies[k].steps.some(s => s.kind === 'divine'));
  assert.equal(Engine.EXPENSIVE_DIVINE, 15);
  assert.ok(!has({}), 'no price → no Divine'); assert.ok(!has({ itemValueDivine: 14.9 }), 'cheap item → no Divine');
  if (ev(six).mods.some(a => a.lowRoll && (a.verdict === 'core' || a.verdict === 'target'))) assert.ok(has({ itemValueDivine: 15 }), 'worth 15 Divine → optional Divine');
});
test('Chaos modelled as PoE2 one-slot replace (removes 1, adds 1)', () => {
  const c = Data.currency('chaos'); assert.equal(c.removes, 1); assert.equal(c.adds, 1);
  const r = plan(item('Rare', [MS + ' (fractured)', LIFE, INC, COLD, FIRE, STR]), 'high', { itemValueDivine: 20 }).steps.find(s => s.kind === 'replace');
  assert.equal(r.before.count, r.after.count);
});
test('Probabilities are never invented: odds status always unknown, counts exact', () => {
  const p = plan(Parser.parse(REGRESSION), 'high', { fillAll: true }); // Abyss for the last slot is a High Investment step since the Final TZ
  for (const s of p.steps) if (s.odds) { assert.equal(s.odds.status, 'unknown'); assert.equal(s.odds.probability, undefined); }
  const ex = p.steps.find(s => s.kind === 'desecrate');
  // exact family counts on the desecrated side at the bone's minimum modifier level (v4: last open slot may be a Prefix)
  assert.ok(Number.isInteger(ex.odds.targets) && Number.isInteger(ex.odds.total) && ex.odds.targets <= ex.odds.total && ex.odds.total > 0);
  assert.equal(ex.odds.total, ex.odds.families.length);
});
test('Perfect Exalted floor (50) removes low families from the candidate pool', () => {
  const pool = Data.pool('boots_str_int');
  const ids = Engine.familiesFor(pool, 'Suffix', { ilvl: 81, minLevel: 50 }).map(f => f.id);
  assert.ok(!ids.includes('rarity')); assert.ok(!ids.includes('es_recharge')); assert.ok(ids.includes('lightning_res'));
});
test('Bad Magic with no value → new base instead of Annul/Chaos', () => {
  const it = item('Magic', ['+20 to maximum Mana', '10% increased Rarity of Items found']);
  const p = plan(it); assert.equal(p.steps[0].kind, 'restart'); assert.ok(!usesCurrency({ steps: [p.steps[0]] }, 'annul'));
});
test('Magic: valuable prefix + labelled bad suffix → targeted side Annulment', () => {
  const it = item('Magic', [MS, '+14 to Strength']);
  const p = plan(it, 'optimal', { labels: { 1: 'bad' } });
  assert.equal(p.steps[0].kind, 'annul_targeted'); assert.equal(p.steps[0].side, 'Suffix');
});
test('Every data record carries a source and version', () => {
  for (const c of Data.CURRENCIES) { assert.ok(Data.SOURCES[c.source], c.id); assert.equal(c.version, '1.0.0'); }
  for (const o of Data.OMENS) assert.ok(Data.SOURCES[o.source], o.id);
  for (const e of Data.ESSENCES) assert.ok(Data.SOURCES[e.source], e.id);
  for (const b of Object.values(Data.ITEM_BASES)) assert.ok(Data.SOURCES[b.source]);
});
test('Pool integrity: 41 prefix + 94 suffix tiers for Str/Int Boots (matches source)', () => {
  const pool = Data.pool('boots_str_int'); const n = s => pool.families.filter(f => f.side === s).reduce((a, f) => a + f.tiers.length, 0);
  assert.equal(n('Prefix'), 41); assert.equal(n('Suffix'), 94);
});
test('Advisor explains every step kind without throwing', () => {
  const cases = [Parser.parse(REGRESSION), item('Normal', []), item('Rare', [MS, LIFE, INC, COLD, FIRE, STR]), item('Rare', [MS, MANA, LIFE, COLD, FIRE, STR])];
  for (const it of cases) { const an = ev(it); for (const k of ['safe', 'optimal', 'high']) for (const s of an.strategies[k].steps) { const d = Advisor.describeStep(s, an); assert.ok(d.title && d.action && d.reason, s.kind); } }
});

console.log('\n' + passed + '/' + (passed + failed) + ' unit tests passed');
process.exit(failed ? 1 : 0);
