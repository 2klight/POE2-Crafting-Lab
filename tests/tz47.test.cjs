// Currency/Budget/AutoDB TZ — TEST 7 (KEEP / REPLACE), TEST 8 (methods compared) and TEST 10 (regression checklist).
// Runs on the imported data snapshot (PCL_SNAPSHOT) when given, else on the built-in data.
// Usage: PCL_SNAPSHOT=./src/data-snapshot.js node tests/tz47.test.cjs
const assert = require('node:assert/strict');
const path = require('node:path');
globalThis.PCL = {};
for (const m of ['i18n-dict.js', 'i18n.js', 'data.js', 'parser.js', 'state.js', 'emulator.js', 'calc.js', 'omens.js', 'quality.js', 'engine.js', 'advisor.js', 'methods.js']) require(path.join(__dirname, '..', 'src', m));
const { Parser, Engine, Methods, Data, Advisor, State } = globalThis.PCL;
let passed = 0, failed = 0, skipped = 0;
const test = (name, fn) => { try { const r = fn(); if (r === 'skip') { skipped++; console.log('SKIP ' + name); } else { passed++; console.log('PASS ' + name); } } catch (e) { failed++; console.log('FAIL ' + name + '\n     ' + (e.stack || e.message).split('\n').slice(0, 4).join('\n     ')); } };
const imported = !!process.env.PCL_SNAPSHOT;
const parse = (cls, base, mods) => Parser.parse('Item Class: ' + cls + '\nRarity: Rare\nT\n' + base + '\n--------\nItem Level: 81\n--------\n' + mods.join('\n'));
const LIFE = '+125 to maximum Life', COLD = '+37% to Cold Resistance', FIRE = '+33% to Fire Resistance', REGEN = '3 Life Regeneration per second', MS = '30% increased Movement Speed', INC = '85% increased Armour and Energy Shield';

test('TEST 7 — armour: Resistances KEEP, Life Regeneration a REPLACE candidate (not removed automatically), Maximum Life is a separate Prefix', () => {
  const cases = [['Boots', 'Faithful Leggings', [MS, LIFE, INC, COLD, FIRE, REGEN]]];
  if (imported) cases.push(['Body Armours', 'Iron Cuirass', [LIFE, '80% increased Armour', COLD, FIRE, REGEN]]);
  for (const [cls, base, mods] of cases) {
    const it = parse(cls, base, mods); const an = Engine.evaluate(it);
    const q = re => an.quality.find(x => re.test(it.mods[x.index].text));
    assert.equal(q(/Cold Resistance/).rec, 'KEEP', cls); assert.equal(q(/Fire Resistance/).rec, 'KEEP', cls);
    assert.ok(['REPLACE', 'CONDITIONAL'].includes(q(/Regeneration/).rec), cls);
    const life = it.mods.find(m => /maximum Life/.test(m.text)), regen = it.mods.find(m => /Regeneration/.test(m.text));
    assert.equal(life.side, 'Prefix'); assert.equal(regen.side, 'Suffix', 'Life is a Prefix, Regeneration a Suffix — they never compete for one slot');
    // 6.1.1 (user): on a body armour a middle-tier flat Life that holds a Prefix the defence needs goes to the bench
    if (cls === 'Body Armours') assert.ok(q(/maximum Life/).factors.blocksTarget, cls); else assert.notEqual(q(/maximum Life/).rec, 'REPLACE', 'Maximum Life is not treated like Life Regeneration');
    assert.ok(!/Regeneration/.test(q(/maximum Life/).reasons.join(' ')), 'Life reason does not talk about regeneration');
    for (const k of ['safe', 'optimal']) for (const st of an.strategies[k].steps) if (st.removes && !st.optional) assert.ok(!(cls === 'Body Armours' ? /Resistance|Armour/ : /Resistance|Movement|maximum Life|Armour/).test(it.mods[st.removes.index].text), k + ' never removes a KEEP mod');
    const ro = an.strategies.optimal.steps.find(s => s.kind === 'replace_options');
    if (ro) { assert.ok(ro.optional || ro.decision); assert.ok(/Regeneration/.test(it.mods[ro.removes.index].text)); }
  }
});

test('TEST 7b — Armour stat ids are defence, not damage (root cause of wrong REPLACE on armour bases)', () => {
  if (!imported) return 'skip';
  const it = parse('Body Armours', 'Iron Cuirass', [LIFE, '80% increased Armour', COLD]);
  const an = Engine.evaluate(it);
  assert.equal(an.mods.find(m => m.index === 1).category, 'defence');
  assert.equal(an.quality.find(x => x.index === 1).rec, 'KEEP');
  const C = require(path.join(__dirname, '..', 'src', 'importer-core.js'));
  assert.equal(C.categoryOf(['local_physical_damage_reduction_rating_+%']), 'defence');
  assert.equal(C.categoryOf(['local_minimum_added_physical_damage', 'local_maximum_added_physical_damage']), 'damage');
});

test('TEST 8 — methods are compared, not the first available one', () => {
  // adding: every Omen route is compared (Greater + side Omen vs sequential), Abyss listed as an alternative
  const it = parse('Boots', 'Faithful Leggings', [MS, COLD]); const an = Engine.evaluate(it);
  const ex = an.strategies.optimal.steps.find(s => s.kind === 'exalt');
  const rows = ex.omenSearch.rows.map(r => r.id);
  for (const id of ['gr', 'gr_dex', 'gr_sin', 'ex_ex', 'sin_dex', 'dex']) assert.ok(rows.includes(id), 'route ' + id + ' compared');
  assert.ok(ex.patterns && ex.branches, 'side layouts and outcome branches computed');
  // replacing: ordinary and 1.0 methods side by side, with what each removes
  // 5.6.2: with the bench available junk goes to Forgemark; the comparison of methods is shown when the bench is not (a Fractured mod)
  const full = parse('Boots', 'Faithful Leggings', [MS + ' (fractured)', LIFE, INC, COLD, FIRE, REGEN]); const af = Engine.evaluate(full);
  const ro = af.strategies.optimal.steps.find(s => s.kind === 'replace_options');
  const m = ro.options.map(o => o.method);
  assert.ok(m.length >= 2 && m.includes('annul_exalt') && m.includes('abyss_replace') && !m.includes('whittling'), m.join(',')); // Whittling only for an item worth ≥ 15 Divine
  assert.ok(ro.options.every(o => o.removal && o.result), 'each option states removal and result');
  // eligibility of every Orb / Essence / Omen / Bone / Forge material is evaluated with a reason
  const cov = Methods.coverage(full);
  for (const k of ['orb', 'essence', 'omen', 'bone', 'forge']) assert.ok(cov.kinds[k] && cov.kinds[k].total > 0, 'kind ' + k);
  assert.ok(Object.values(cov.buckets).flat().every(r => r.method && (r.bucket === 'applicable' || r.reason !== undefined)));
});

test('TEST 10 — regression: Crafted "of the Volcano" parsed once, re-paste updates Current Item, Greater/Dextral, no Divine, 3+3 target', () => {
  const H = 'Item Class: Boots\nRarity: Rare\nKraken Track\nFaithful Leggings\n--------\nItem Level: 81\n--------\n';
  const BEFORE = H + '{ Prefix Modifier "Cheetah\'s" (Tier: 2) — Speed }\n30% increased Movement Speed\n{ Suffix Modifier "of the Ice" (Tier: 2) — Elemental, Cold, Resistance }\n+37(36-40)% to Cold Resistance';
  const AFTER = BEFORE + '\n{ Crafted Suffix Modifier "of the Volcano" (Tier: 3) — Elemental, Fire, Resistance }\n+32(31-35)% to Fire Resistance';
  const it = Parser.parse(AFTER);
  assert.equal(it.counts.explicit, 3); assert.equal(it.counts.suffixes, 2); assert.equal(it.stateCounts.crafted, 1, 'crafted suffix counted once');
  const m = new Map(); const st = State.createStore({ storage: { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) } });
  st.commit(BEFORE); const r = st.commit(AFTER); assert.equal(r.status, 'new'); assert.equal(st.current().item.counts.explicit, 3);
  const an = Engine.evaluate(it);
  assert.ok(an.strategies.optimal.steps.every(s => !s.components.some(c => c.id === 'divine')), 'no Divine in the plan');
  assert.equal(an.capacity.max, 6); assert.equal(an.capacity.maxPrefixes, 3); assert.equal(an.capacity.maxSuffixes, 3);
  // Greater + Dextral when two Suffixes are needed and Prefixes are still open
  const s2 = Engine.evaluate(parse('Boots', 'Faithful Leggings', [MS, LIFE])).strategies.optimal.steps.find(s => s.kind === 'exalt');
  assert.ok(s2.omenSearch.rows.some(r => r.id === 'gr_dex'));
  // Optimal: Forgemark only for junk mods (5.6.2 user rule); Abyss only as a compared route that fills a free slot (Optimal Craft TZ)
  for (const mods of [[MS, LIFE, INC, COLD, FIRE, REGEN], [MS, LIFE, COLD, FIRE]]) { const an2 = Engine.evaluate(parse('Boots', 'Faithful Leggings', mods)), o = an2.strategies.optimal;
    assert.ok(!o.steps.some(s => !s.optional && s.kind === 'abyss_replace'));
    assert.ok(o.steps.filter(s => s.kind === 'forgemark').every(f => (an2.quality.find(x => x.index === f.removes.index) || {}).rec === 'REPLACE')); assert.ok(o.steps.filter(s => s.kind === 'desecrate').every(d => !d.atRisk.length)); }
});

console.log('\n' + passed + '/' + (passed + failed) + ' TZ 4.7 tests passed' + (skipped ? ' (' + skipped + ' skipped without imported data)' : ''));
process.exit(failed ? 1 : 0);
