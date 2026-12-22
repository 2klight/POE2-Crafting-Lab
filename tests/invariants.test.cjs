// INVARIANT SWEEP — the general answer to "every item shows a new variant of the same mistake".
// Instead of one fixture per reported item, items are GENERATED from the imported pools (every craftable class, several
// bases each, Magic and Rare, seeded and reproducible) and every plan is checked against rules that must hold for ALL
// items. A failure prints the generated item text so it becomes a fixture.
//   node tests/invariants.test.cjs            (needs the imported snapshot; PCL_SWEEP=N items per class, default 24)
const assert = require('node:assert/strict');
const path = require('node:path');
globalThis.PCL = {};
require(path.join(__dirname, '..', 'src', 'data-snapshot.js'));
for (const m of ['i18n-dict.js', 'i18n.js', 'data-icons.js', 'data.js', 'knowledge.js', 'parser.js', 'state.js', 'catalyst.js', 'emulator.js', 'calc.js', 'omens.js', 'quality.js', 'validator.js', 'engine.js', 'advisor.js'])
  require(path.join(__dirname, '..', 'src', m));
const { Parser, Engine, Emulator, Data, I18N } = globalThis.PCL;
I18N.set('en');
const PER_CLASS = Number(process.env.PCL_SWEEP || 60);
const CLASSES = ['Gloves', 'Boots', 'Helmets', 'Body Armours', 'Belts', 'Rings', 'Amulets', 'Foci', 'Bucklers', 'Quivers', 'One Hand Maces', 'Two Hand Swords', 'Bows', 'Crossbows', 'Wands', 'Staves', 'Spears', 'Quarterstaves', 'Jewels'];
const snap = globalThis.PCL.DataSnapshot;

const RULES = {
  'I1 strong tier never removed': 'no step (optional included) removes a mod whose tier is in the top quarter for its item level, unless the user marked it REPLACE, it is an attribute Suffix while a resistance is missing (5.6.2 user rule) or one of the worst mods (5.7.0 user rule), or the market check measured that replacing it pays',
  'I2 legal mod never "wrong for the class"': 'a mod that rolled on this base is never REPLACE for "does not suit this item class"',
  'I3 Magic: Essence/Regal before paid removal': 'no targeted removal of a non-harmful Magic mod before the item becomes Rare (NEG-15)',
  'I4 recommended route valid': 'the recommended strategy is never REJECTED or BLOCKED by the validator',
  'I5 no Divine by default': 'Divine Orb never appears as a mandatory step',
  'I6 good full item = no removal': 'a full Rare without REPLACE mods gets no removal step, only the self-serve hint',
  'I7 Whittling only on a REPLACE mod': 'Omen of Whittling is only used when the lowest-level mod is the one meant to go',
  'I8 no crash': 'parse → evaluate never throws',
  'I9 pending Forgemark: mark first, no Omen removal later': 'while a Forgemark is pending, a mod the analyzer wants gone is marked before the Reforging — never removed by an Omen / Chaos route after it',
  'I10 no Forgemark on a Fractured item': 'no Forgemark step once the item (or the planned state) has a Fractured modifier',
  'I11 attack weapon: Essence keeps room for Battle': 'on a class with Perfect Essence of Battle the Magic → Rare Essence is a Prefix (damage) Essence or none — never a Suffix Essence that competes with +# to Level of all Attack Skills',
  'I13 strong tier never restarted': 'a Magic item with a strong-tier mod is never sent back to "a new base"',
  'I14 Essence side': 'belts / amulets with Life still missing take the Life Essence; armour without an explicit purpose never spends a Prefix on a Life or defence Essence while an elemental resistance is missing (6.1.1)',
  'I15 physical weapon: physical Essence': 'a weapon with % increased Physical Damage never takes a flat Fire / Cold / Lightning Essence',
  'I17 final socket step': 'Artificer\'s Orb / Greater Iron Rune only on armour, martial weapons, wands and staves; always the last step; never mandatory; never on corrupted items',
  'I16 no Greater/Perfect orbs on single-tier pools': 'Jewels (one tier per family) never get Greater / Perfect Transmutation, Augmentation, Regal, Exalted or Chaos',
  'I12 crafted limit respected': 'Essence steps (crafted mods) never exceed 1 + the number of Astrid\'s Creativity steps before them'
};
const viol = Object.fromEntries(Object.keys(RULES).map(k => [k, []]));
const REMOVAL = new Set(['replace', 'annul_targeted', 'abyss_replace', 'light_annul', 'forgemark', 'replace_options']);
const textOf = it => ['Item Class: ' + it.itemClass, 'Rarity: ' + it.rarity, 'Generated', it.baseType, '--------', 'Item Level: ' + it.itemLevel, '--------', ...it.mods.map(m => '{ ' + m.side + ' Modifier (Tier: ' + m.tier + ')' + (m.fractured ? ' fractured' : '') + (m.marker ? ' ' + m.marker : '') + ' } ' + m.lines.join(' / '))].join('\n');

let items = 0, nPending = 0, nFractured = 0, nMagic = 0;
for (const cls of CLASSES) {
  const bases = snap.bases.filter(b => b.itemClass === cls && Data.pool(b.pool)).slice(0, 6);
  for (let k = 0; k < PER_CLASS && bases.length; k++) {
    const b = bases[k % bases.length]; const seed = 1000 * CLASSES.indexOf(cls) + k; const r = Emulator.rng(seed);
    let it = Parser.parse('Item Class: ' + cls + '\nRarity: Normal\n' + b.name + '\n--------\nItem Level: ' + (70 + (k % 13)) + '\n--------\n');
    if (it.errors.length || !it.pool) continue;
    const path_ = k % 3 === 0 ? ['transmute', 'augment'] : ['transmute', 'augment', 'regal', ...Array(k % 4).fill('exalt')];
    for (const op of path_) { const res = Emulator.apply(it, op, {}, r); if (res.ok) it = res.item; }
    // every 4th Rare of a class with Forgemark materials gets one pending Forgemark on a random mod
    const mats = Data.forgeFor(cls).filter(f => f.kind === 'forgemark');
    if (it.rarity === 'Rare' && mats.length && k % 4 === 1 && it.mods.length > 2) { const res = Emulator.apply(it, 'forgemark', { material: mats[0].id, target: Math.floor(r() * it.mods.length) }, r); if (res.ok) it = res.item; }
    if (it.rarity === 'Rare' && mats.length && k % 8 === 3) { const res = Emulator.apply(it, 'fracture', {}, r); if (res.ok) it = res.item; }
    items++; if (it.mods.some(m => m.marker)) nPending++; if (it.mods.some(m => m.fractured)) nFractured++; if (it.rarity === 'Magic') nMagic++;
    let an;
    try { an = Engine.evaluate(it); } catch (e) { viol['I8 no crash'].push(cls + ' ' + e.message + '\n' + textOf(it)); continue; }
    const q = i => (an.quality || []).find(x => x.index === i);
    for (const x of an.quality || []) if (x.rec === 'REPLACE' && /does not suit this item class|не подходит этому классу/.test(x.reasons.join(' ')) && it.mods[x.index].tier) viol['I2 legal mod never "wrong for the class"'].push(cls + ': ' + it.mods[x.index].lines[0]);
    if (!an.strategies) continue;
    for (const [key, st] of Object.entries(an.strategies)) {
      for (const s of st.steps) {
        const victims = [s.removes && s.removes.index, ...(s.options || []).map(o => o.removes && o.removes.index), s.victim && s.victim.index].filter(v => v !== undefined && v !== null);
        if (REMOVAL.has(s.kind)) for (const v of victims) { const qq = q(v); if (qq && qq.factors && qq.factors.strongTier && !qq.user && !qq.factors.resistRule && !qq.factors.junk && !(qq.factors.market && qq.factors.market.code === 'replace')) viol['I1 strong tier never removed'].push(cls + ' [' + key + '] ' + s.kind + ' removes T' + it.mods[v].tier + ' «' + it.mods[v].lines[0] + '»\n' + textOf(it)); }
        if (!s.optional && s.kind === 'divine') viol['I5 no Divine by default'].push(cls + ' [' + key + ']');
        if ((s.components || []).some(c => c.id === 'omen-whittling')) for (const v of victims) { const qq = q(v); if (!qq || qq.rec !== 'REPLACE') viol['I7 Whittling only on a REPLACE mod'].push(cls + ' [' + key + '] «' + it.mods[v].lines[0] + '» is ' + (qq && qq.rec)); }
      }
      const ri = st.steps.findIndex(x => x.kind === 'reforge');
      if (it.mods.some(m => m.marker) && ri >= 0) st.steps.slice(ri + 1).forEach(x => { const v = x.removes && x.removes.index; if (REMOVAL.has(x.kind) && x.kind !== 'forgemark' && v !== undefined && v !== null && it.mods[v] && !it.mods[v].desecrated && (q(v) || {}).rec === 'REPLACE') viol['I9 pending Forgemark: mark first, no Omen removal later'].push(cls + ' [' + key + '] ' + x.kind + ' «' + it.mods[v].lines[0] + '»\n' + textOf(it)); });
      if (it.mods.some(m => m.fractured) && st.steps.some(x => x.kind === 'forgemark')) viol['I10 no Forgemark on a Fractured item'].push(cls + ' [' + key + ']\n' + textOf(it));
      const hasPeob = Data.ESSENCES.some(e => e.name === 'Perfect Essence of Battle' && e.byClass && e.byClass[Data.normalizeClass(it.itemClass)]);
      const magEss = st.steps.find(x => x.kind === 'essence' && x.essence && x.essence.on === 'Magic');
      if (hasPeob && it.rarity === 'Magic' && magEss && magEss.essence.side === 'Suffix') viol['I11 attack weapon: Essence keeps room for Battle'].push(cls + ' [' + key + '] ' + magEss.essence.name + '\n' + textOf(it));
      { let crafted = it.mods.filter(m => m.crafted).length, limit = 1; for (const x of st.steps) { if (x.kind === 'astrid') limit++; if ((x.kind === 'essence' || x.kind === 'essence_rare') && !x.optional) { crafted++; if (crafted > limit) viol['I12 crafted limit respected'].push(cls + ' [' + key + '] step ' + x.n + '\n' + textOf(it)); } } }
      const strongMagic = it.rarity === 'Magic' && (an.quality || []).some(x => x.factors && x.factors.strongTier);
      if (strongMagic && st.steps.some(x => x.kind === 'restart')) viol['I13 strong tier never restarted'].push(cls + ' [' + key + ']\n' + textOf(it));
      const lifeEss = Data.ESSENCES.some(e => e.on === 'Magic' && e.category === 'life' && e.byClass && e.byClass[Data.normalizeClass(it.itemClass)]);
      if (it.rarity === 'Magic' && lifeEss && (/^(Belts|Amulets)$/.test(cls) || (!an.profile.defenceKind && /^(Crest Shields|Tower Shields|Targes|Bucklers)$/.test(cls))) && magEss && magEss.essence.category !== 'life' && !it.mods.some(m => m.category === 'life') && an.target.Prefix.some(t => t.category === 'life'))
        viol['I14 Essence side'].push(cls + ' [' + key + '] ' + magEss.essence.name + '\n' + textOf(it));
      if (it.rarity === 'Magic' && an.profile.defenceKind && magEss && magEss.essence.side === 'Prefix' && ['life', 'defence'].includes(magEss.essence.category) && an.target.Suffix.some(t => /^res_(fire|cold|lightning)$/.test(t.category) && !it.mods.some(m => m.category === t.category)) && it.mods.filter(m => m.side === 'Suffix').length < 3)
        viol['I14 Essence side'].push(cls + ' [' + key + '] ' + magEss.essence.name + '\n' + textOf(it));
      if (magEss && it.mods.some(m => /increased Physical Damage$/.test(m.lines[0])) && /Fire|Cold|Lightning/.test(magEss.essence.template || '') && magEss.essence.category === 'damage')
        viol['I15 physical weapon: physical Essence'].push(cls + ' [' + key + '] ' + magEss.essence.name);
      { const rs = st.steps.filter(x => x.kind === 'rune'); const g = Data.RUNE_FINISH.groupFor(Data.normalizeClass(cls));
        if (rs.length && (!g || rs.length > 1 || st.steps[st.steps.length - 1] !== rs[0] || !rs[0].optional || (it.flags && it.flags.corrupted))) viol['I17 final socket step'].push(cls + ' [' + key + ']'); }
      if (cls === 'Jewels' && st.steps.some(x => (x.components || []).some(c => /^(greater|perfect)-(transmute|augment|regal|exalted|chaos)$/.test(c.id)))) viol['I16 no Greater/Perfect orbs on single-tier pools'].push(cls + ' [' + key + ']');
      if ((st.validation.reasons || []).some(x => /NEG-15/.test(x))) viol['I3 Magic: Essence/Regal before paid removal'].push(cls + ' [' + key + ']\n' + textOf(it));
    }
    const rec = an.strategies[an.recommended];
    if (['REJECTED', 'BLOCKED'].includes(rec.validation.routeClass)) viol['I4 recommended route valid'].push(cls + ' ' + rec.validation.routeClass + ': ' + rec.validation.reasons.join('; ') + '\n' + textOf(it));
    const full = an.capacity && it.rarity === 'Rare' && an.capacity.prefixes >= an.capacity.maxPrefixes && an.capacity.suffixes >= an.capacity.maxSuffixes;
    if (full && !(an.quality || []).some(x => x.rec === 'REPLACE'))
      for (const [key, st] of Object.entries(an.strategies)) if (st.steps.some(s => REMOVAL.has(s.kind))) viol['I6 good full item = no removal'].push(cls + ' [' + key + ']\n' + textOf(it));
  }
}

let failed = 0;
for (const [k, list] of Object.entries(viol)) {
  if (list.length) { failed++; console.log('FAIL ' + k + ' — ' + RULES[k] + ' (' + list.length + ' cases)\n     ' + list.slice(0, 3).join('\n     ').split('\n').join('\n     ')); }
  else console.log('PASS ' + k + ' — ' + RULES[k]);
}
console.log('\n' + (Object.keys(RULES).length - failed) + '/' + Object.keys(RULES).length + ' invariants hold on ' + items + ' generated items (' + CLASSES.length + ' classes; ' + nMagic + ' Magic, ' + nPending + ' with a pending Forgemark, ' + nFractured + ' with a Fractured mod)');
process.exit(failed ? 1 : 0);
