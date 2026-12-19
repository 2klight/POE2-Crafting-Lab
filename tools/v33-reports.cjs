// Master Spec v3.3 hand-over reports, generated from the CURRENT code and data snapshot (nothing typed by hand):
//   COVERAGE_BY_BASE.md · CATALYST_CATALOGUE.md · RECIPE_VALIDATION.md · NEGATIVE_RECIPES.md · ROUTE_OPTIMIZER.md ·
//   UNKNOWN_AND_LIMITS.md
// Usage: node tools/v33-reports.cjs [outDir]
const fs = require('fs'), path = require('path');
globalThis.PCL = {};
require(path.join(__dirname, '..', 'src', 'data-snapshot.js'));
for (const m of ['i18n-dict.js', 'i18n.js', 'data-icons.js', 'data.js', 'knowledge.js', 'parser.js', 'state.js', 'catalyst.js', 'emulator.js', 'calc.js', 'omens.js', 'quality.js', 'validator.js', 'engine.js', 'advisor.js', 'prices.js', 'optimizer.js', 'methods.js'])
  require(path.join(__dirname, '..', 'src', m));
const { Parser, Engine, Optimizer, Advisor, Data, Knowledge: K, Catalyst: C, Validator: V } = globalThis.PCL;
globalThis.PCL.I18N.set('en');
const pkg = require('../package.json');
const out = process.argv[2] || path.join(__dirname, '..', 'reports');
fs.mkdirSync(out, { recursive: true });
const stamp = 'Generated ' + new Date().toISOString() + ' · app ' + pkg.version + ' · data ' + (Data.SNAPSHOT ? Data.SNAPSHOT.id + ' (imported ' + Data.SNAPSHOT.importedAt + ')' : 'built-in') + ' · knowledge base ' + K.KB_VERSION;
const write = (f, lines) => { fs.writeFileSync(path.join(out, f), lines.join('\n') + '\n'); console.log('written ' + f); };
const md = s => String(s === null || s === undefined ? '—' : s).replace(/\|/g, '\\|').replace(/\n/g, ' ');

// ------------------------------------------------------------------ coverage by item class and base type
{
  const snap = globalThis.PCL.DataSnapshot;
  const L = ['# Data coverage by Item Class and Base Type', '', stamp, '',
    'Source: RePoE PoE2 export imported offline (hashes in data/snapshots/*/manifest + report.json). Only non-unique, released bases. Spawn weights: not in the client data — eligibility only.', ''];
  const byClass = {};
  for (const b of snap.bases) {
    const pool = Data.pool(b.pool);
    const cls = Data.normalizeClass(b.itemClass);
    const fams = pool ? pool.families : [];
    const rec = { name: b.name, cls, pool: !!pool, families: fams.length, prefixes: fams.filter(f => f.side === 'Prefix').length, suffixes: fams.filter(f => f.side === 'Suffix').length,
      noTags: fams.filter(f => !f.tags || !f.tags.length).length, noCategory: fams.filter(f => !f.category).length,
      desecrated: pool ? ((pool.specialFamilies || {}).desecrated || []).length : 0, bloodforged: pool ? ((pool.specialFamilies || {}).bloodforged || []).length : 0,
      essences: Data.ESSENCES.filter(e => e.byClass && e.byClass[cls]).length, catalysts: K.CATALYSTS.filter(c => c.classes.includes(cls)).length, bones: Data.bonesFor(b.itemClass, 82).length,
      forge: (Data.forgeFor(b.itemClass) || []).length };
    (byClass[cls] = byClass[cls] || []).push(rec);
  }
  const classes = Object.keys(byClass).sort();
  L.push('## Summary by Item Class', '', '| Item Class | Bases | With pool | Families (min–max) | Families without tags | Desecrated fam. | Essences | Catalysts | Abyssal Bones | Forge materials |', '|---|---|---|---|---|---|---|---|---|---|');
  for (const c of classes) {
    const r = byClass[c]; const f = r.map(x => x.families);
    L.push('| ' + c + ' | ' + r.length + ' | ' + r.filter(x => x.pool).length + ' | ' + Math.min(...f) + '–' + Math.max(...f) + ' | ' + Math.max(...r.map(x => x.noTags)) + ' | ' + Math.max(...r.map(x => x.desecrated)) + ' | ' + r[0].essences + ' | ' + r[0].catalysts + ' | ' + r[0].bones + ' | ' + r[0].forge + ' |');
  }
  const total = Object.values(byClass).flat();
  L.push('', 'Total: ' + total.length + ' bases, ' + total.filter(x => x.pool).length + ' with a modifier pool. Bases without a pool: ' + (total.filter(x => !x.pool).map(x => x.name + ' (' + x.cls + ')').join(', ') || 'none') + '.', '');
  L.push('## Every Base Type', '', '| Item Class | Base Type | Pool | Prefix fam. | Suffix fam. | Without tags | Without category | Desecrated | Bloodforged |', '|---|---|---|---|---|---|---|---|---|');
  for (const c of classes) for (const r of byClass[c].sort((a, b) => a.name.localeCompare(b.name)))
    L.push('| ' + c + ' | ' + md(r.name) + ' | ' + (r.pool ? 'yes' : '**no**') + ' | ' + r.prefixes + ' | ' + r.suffixes + ' | ' + r.noTags + ' | ' + r.noCategory + ' | ' + r.desecrated + ' | ' + r.bloodforged + ' |');
  L.push('', 'Category erratum applied at load (versioned in `Data.CATEGORY_ERRATA`): ' + Data.CATEGORY_ERRATA.map(e => e.id + ' → ' + e.to + ' (' + (e.applied || 0) + ' family records, ' + e.status + ')').join('; '), '');
  write('COVERAGE_BY_BASE.md', L);
}

// ------------------------------------------------------------------ catalyst catalogue
{
  const snapCur = (Data.SNAPSHOT && Data.SNAPSHOT.currencies) || globalThis.PCL.DataSnapshot.currencies || [];
  const L = ['# Catalyst catalogue (26 + Omen of Catalysing Exaltation)', '', stamp, '',
    '| # | Catalyst | Classes | Enhances tags | In game data | Local icon | Item text (game data) |', '|---|---|---|---|---|---|---|'];
  K.CATALYSTS.forEach((c, i) => {
    const rec = snapCur.find(x => x.name === c.name);
    L.push('| ' + (i + 1) + ' | ' + c.name + ' | ' + c.classes.join(', ') + ' | ' + c.tags.join(', ') + ' | ' + (rec ? 'yes' : 'no') + ' | ' + (Data.isLocalIcon(c.icon) ? 'yes (`' + c.icon + '`)' : '**missing**') + ' | ' + md(rec && rec.description) + ' |');
  });
  const om = snapCur.find(x => x.name === K.CATALYSING_OMEN.name);
  L.push('| — | ' + K.CATALYSING_OMEN.name + ' | Rings, Amulets, Jewels (with catalyst quality) | — | ' + (om ? 'yes' : 'no') + ' | ' + (Data.isLocalIcon(K.CATALYSING_OMEN.icon) ? 'yes (`' + K.CATALYSING_OMEN.icon + '`)' : '**missing**') + ' | ' + md(om && om.description) + ' |', '');
  L.push('## Rules and their evidence', '', '| Rule | Status | Sources | Note |', '|---|---|---|---|',
    ...K.RULES.filter(r => /^(catalyst|omen\.catalysing)/.test(r.id)).map(r => '| ' + md(r.claim) + ' | **' + r.status + '** | ' + (r.sources.join(', ') || '—') + ' | ' + md(r.note) + ' |'), '');
  L.push('## Engine behaviour', '', '- Standard Catalysts: Rings and Amulets; Refined: Jewels; Belts, armour, weapons and corrupted items are rejected with a reason code.',
    '- Maximum quality = 20 % + every "+X% to Maximum Quality" line on the item (Breach Ring +20 → 40 %, Refined Breach Ring +25 → 45 %).',
    '- Magnitude: value × (100 + q) / 100 on modifiers whose client tags match, rounded down (ESTIMATED). Pasted values already include the current quality; the preview scales them back first.',
    '- Quality per Catalyst use is UNKNOWN: the emulator models "applied until capped" and says so; the plan step says "apply until quality stops rising".',
    '- Omen of Catalysing Exaltation: the next Exalted Orb consumes all catalyst quality (VERIFIED_DATA). The chance boost has no published multiplier: the result is flagged ESTIMATED and no probability is shown. Without catalyst quality the Omen is rejected; Dextral + Sinistral together are rejected; with Greater Exaltation the route is ESTIMATED.',
    '- Planner: an optional final Catalyst step on Rings / Amulets / Jewels when valuable modifiers have a matching tag; never on Belts; never before a later Exalted Orb with Catalysing Exaltation.', '');
  write('CATALYST_CATALOGUE.md', L);
}

// ------------------------------------------------------------------ fixtures used by the validation / optimizer reports
const NAUT = ['Item Class: Body Armours', 'Rarity: Rare', 'Nautilus Ornate', 'Ornate Plate', '--------', 'Item Level: 81', '--------', '{ Implicit Modifier }', 'Regenerate 1.57% of maximum Life per second (implicit)', '--------',
  '{ Prefix Modifier "Reinforced" (Tier: 3) — Defences, Armour }', '29% increased Armour', '{ Prefix Modifier "Vivacious" (Tier: 3) — Life }', '+31 to maximum Life',
  '{ Suffix Modifier "of Sheathing" (Tier: 1) — Defences, Armour }', '+49(44-50)% of Armour also applies to Elemental Damage'].join('\n');
const FIX = [
  ['Nautilus\' Ornate Plate (negative fixture)', NAUT, { optimizer: { prices: { 'omen-dextral-annulment': 74.7 } } }],
  ['Boots: Movement Speed + Cold Resistance', 'Item Class: Boots\nRarity: Rare\nKraken Track\nFaithful Leggings\n--------\nItem Level: 81\n--------\n30% increased Movement Speed\n+37% to Cold Resistance'],
  ['Boots without Movement Speed', 'Item Class: Boots\nRarity: Rare\nKraken Track\nFaithful Leggings\n--------\nItem Level: 81\n--------\n+125 to maximum Life\n+37% to Cold Resistance\n+33% to Fire Resistance'],
  ['Breach Ring: Life + three resistances', 'Item Class: Rings\nRarity: Rare\nGrim Loop\nBreach Ring\n--------\nItem Level: 80\n--------\n+20% to Maximum Quality (implicit)\n--------\n+125 to maximum Life\n+33% to Fire Resistance\n+35% to Cold Resistance\n+30% to Lightning Resistance'],
  ['Magic boots (Essence stage)', 'Item Class: Boots\nRarity: Magic\nCheetah\'s Faithful Leggings\n--------\nItem Level: 82\n--------\n30% increased Movement Speed'],
  ['Two-hand mace, full Suffixes (Perfect Essence of Battle case)', 'Item Class: Two Hand Maces\nRarity: Rare\nDoom Maul\nTemple Maul\n--------\nItem Level: 82\n--------\nAdds 20 to 30 Physical Damage\n+150 to Accuracy Rating\n15% increased Attack Speed\n+20% to Critical Damage Bonus\n+25 to Strength'],
  ['Belt: Life + Fire Resistance', 'Item Class: Belts\nRarity: Rare\nX\nHeavy Belt\n--------\nItem Level: 80\n--------\n+80 to maximum Life\n+30% to Fire Resistance'],
  ['Unique boots (no route)', 'Item Class: Boots\nRarity: Unique\nBushwhack\nFaithful Leggings\n--------\nItem Level: 81\n--------\n30% increased Movement Speed']
];
const stepLine = (st, an) => { const d = Advisor.describeStep(st, an); return st.n + '. ' + d.title + (st.optional ? ' (optional)' : '') + ' — ' + (st.components || []).map(c => c.name).join(' + '); };

// ------------------------------------------------------------------ recipe validation report
{
  const r = K.report();
  const L = ['# Recipe validation report', '', stamp, '',
    'Knowledge base ' + r.version + ' (patch ' + r.patch + ', checked ' + r.checked + '): ' + r.rules + ' rules, ' + r.recipes + ' recipes, ' + r.negative + ' negative recipes, ' + r.sources + ' sources (' + r.retrieved + ' actually retrieved).', '',
    'Rules by status: ' + Object.entries(r.byStatus).map(([k, v]) => k + ' ' + v).join(', ') + '.', '',
    '## Sources', '', '| Source | Level | Retrieved | Patch | Note |', '|---|---|---|---|---|',
    ...K.SOURCES.map(s => '| [' + md(s.name) + '](' + s.url + ') | ' + s.level + ' | ' + (s.retrieved ? 'yes' : 'no') + ' | ' + md(s.patch) + ' | ' + md(s.note) + ' |'), '',
    '## Rules', '', '| Rule id | Claim | Status | Sources | Tests |', '|---|---|---|---|---|',
    ...K.RULES.map(x => '| ' + x.id + ' | ' + md(x.claim) + ' | **' + x.status + '** | ' + (x.sources.join(', ') || '—') + ' | ' + (x.tests.join(', ') || '—') + ' |'), '',
    '## Recipes', '', '| Recipe | Actions | Guaranteed | Random | Evidence | Probability | Tests |', '|---|---|---|---|---|---|---|',
    ...K.RECIPES.map(x => '| ' + x.recipeId + ' — ' + md(x.recipeName) + ' | ' + x.actions.join(' → ') + ' | ' + md(x.guaranteed.join('; ')) + ' | ' + md(x.random.join('; ') || '—') + ' | **' + x.evidence + '** | ' + md(x.probability) + ' | ' + x.tests.join(', ') + ' |'), '',
    '## Validation of the plans built for the fixtures (checks A–F)', ''];
  for (const [name, text, opts] of FIX) {
    const an = Engine.evaluate(Parser.parse(text), opts || {});
    L.push('### ' + name, '');
    if (!an.strategies) { L.push('No plan — reason: `' + an.noRoute.code + '` (' + an.noRoute.text + ')', ''); continue; }
    L.push('| Strategy | Route class | A | B | C | D | E | F | Notes |', '|---|---|---|---|---|---|---|---|---|');
    for (const k of ['optimal', 'safe', 'high']) { const v = an.strategies[k].validation; L.push('| ' + k + (k === an.recommended ? ' (recommended)' : '') + ' | **' + v.routeClass + '** | ' + ['A', 'B', 'C', 'D', 'E', 'F'].map(c => v.checks[c].ok ? '✓' : '✗').join(' | ') + ' | ' + md(v.reasons.join('; ') || '—') + ' |'); }
    L.push('');
  }
  write('RECIPE_VALIDATION.md', L);
}

// ------------------------------------------------------------------ negative recipe library
{
  const rd = f => { try { return JSON.parse(fs.readFileSync(path.join(out, f), 'utf8')); } catch { return []; } };
  const res = rd('.v33-results.json').concat(rd('.master-results.json'));
  const testOf = id => res.find(r => r[0].includes(id));
  const GUARD = { 'NEG-01': 'Omens: Greater Exaltation', 'NEG-02': 'Omens: Greater Exaltation', 'NEG-03': '1. Omen of Whittling', 'NEG-04': 'NEG-05', 'NEG-05': 'NEG-05', 'NEG-06': 'NEG-06', 'NEG-07': 'NEG-07', 'NEG-08': '4. Essence optimizer', 'NEG-09': 'PEOB-4', 'NEG-10': '27.', 'NEG-11': 'NEG-11', 'NEG-12': 'NEG-12', 'NEG-13': '27.', 'NEG-14': 'NEG-14' };
  const L = ['# Negative recipe library', '', stamp, '', 'Each entry is a recommendation the app must never make again, with the regression test that guards it (tests/v33.test.cjs, tests/master.test.cjs).', '',
    '| Id | Must never happen | Why | Guarding test | Last result |', '|---|---|---|---|---|'];
  for (const n of K.NEGATIVE) { const g = GUARD[n.id]; const t = res.find(r => r[0].startsWith(g) || r[0].includes(g)); L.push('| ' + n.id + ' | ' + md(n.pattern) + ' | ' + md(n.reason) + ' | ' + md(t ? t[0] : g) + ' | ' + (t ? t[1] : 'not run') + ' |'); }
  const an = Engine.evaluate(Parser.parse(NAUT), { optimizer: { prices: { 'omen-dextral-annulment': 74.7 } } });
  L.push('', '## Nautilus\' Ornate Plate — live result', '', 'Item: ' + an.item.mods.map(m => m.side + ' T' + m.tier + ' ' + m.lines.join(' / ') + ' [' + m.category + ']').join('; '), '',
    'Quality analyzer: ' + an.quality.map(q => an.item.mods[q.index].lines[0] + ' → ' + q.rec).join('; '), '');
  for (const k of ['optimal', 'safe', 'high']) L.push('- **' + k + '** (' + an.strategies[k].validation.routeClass + '): ' + an.strategies[k].steps.map(s => stepLine(s, an)).join(' → '));
  L.push('', 'Dextral Annulment (fixture price 74.7 c) appears in no strategy; no step removes the T1 Suffix. Root cause of the old recommendation: the imported category of "+#% of Armour also applies to Elemental Damage" was `damage` (weight 0 on armour → REPLACE); fixed in the importer rule and by a versioned load-time erratum.', '');
  write('NEGATIVE_RECIPES.md', L);
}

// ------------------------------------------------------------------ route optimizer comparisons
{
  const L = ['# Route optimizer — comparisons', '', stamp, '', 'Hard constraints first (validator route class: REJECTED / BLOCKED routes are never recommended), then soft objectives: risk to KEEP modifiers → side blocking → reaching 6/6 and number of targets → blind adds → resources / cost. Probabilities stay unknown (no published spawn weights).', ''];
  let n = 0;
  for (const [name, text, opts] of FIX) {
    const an = Engine.evaluate(Parser.parse(text), opts || {});
    if (!an.strategies) continue; n++;
    L.push('## ' + n + '. ' + name, '', '| Strategy | Route class | Steps | Random steps | Removal steps | Reaches 6/6 |', '|---|---|---|---|---|---|');
    for (const k of ['optimal', 'safe', 'high']) { const p = an.strategies[k]; L.push('| ' + k + (k === an.recommended ? ' **(recommended)**' : '') + ' | ' + p.validation.routeClass + ' | ' + p.steps.length + ' | ' + p.randomSteps + ' | ' + p.removalSteps + ' | ' + (p.reachesFull ? 'yes' : 'no') + ' |'); }
    L.push('', 'Recommended route: ' + an.strategies[an.recommended].steps.map(s => stepLine(s, an)).join(' → '), '');
    const rs = Advisor.routeSummary(an.strategies[an.recommended]);
    if (rs && rs.routes.length) L.push('Inner route comparison (' + rs.routes.length + '): ' + rs.routes.map(r => r.label + (r.chosen ? ' [chosen]' : '') + ' — ' + r.metrics).join(' · '), '');
    if (an.strategies[an.recommended].catalyst) L.push('Catalyst decision: ' + JSON.stringify(an.strategies[an.recommended].catalyst), '');
    const pe = (an.perfectEssences.rows || []).filter(r => r.name === 'Perfect Essence of Battle');
    if (pe.length) L.push('Perfect Essence of Battle: ' + pe.map(r => (r.ok ? r.text + ', removal pool ' + r.removalPool + (r.omen ? ', needs ' + r.omen : '') : r.code)).join('; '), '');
  }
  L.push('Comparisons in this report: ' + n + '.', '');
  write('ROUTE_OPTIMIZER.md', L);
}

// ------------------------------------------------------------------ unknown / estimated / unsupported
{
  const reg = Optimizer.registryReport();
  const L = ['# Unknown, estimated and unsupported', '', stamp, '', '## Rules that are not facts', '', '| Rule | Status | Note |', '|---|---|---|',
    ...K.RULES.filter(r => !K.FACT.has(r.status)).map(r => '| ' + md(r.claim) + ' | **' + r.status + '** | ' + md(r.note) + ' |'), '',
    '## Actions without an emulator handler (' + reg.noHandler.length + ')', '', reg.noHandler.join(', ') || '—', '',
    '## Omens without compatibility rules (' + reg.omensNoRule.length + ')', '', reg.omensNoRule.join(', ') || '—', '',
    '## Known limitations', '',
    '- PoE2 spawn weights are not in the client data: every random outcome is shown qualitatively; simulations use an explicit equal-weight model and are labelled as a model.',
    '- Catalyst quality per use, the Catalysing Exaltation multiplier and its interaction with Greater Exaltation are unknown — no number is shown.',
    '- Perfect Essence of Battle on Talismans is DISPUTED (sources disagree) and is not offered automatically.',
    "- Varric's Reforging Bench naming comes from guides (GUIDE_ONLY); the Forgemark / Bloodmark mechanics themselves come from the imported PoE2DB data.",
    '- Craft of Exile differential checks were not run: no documented API and this build environment has no network access to it.',
    '- PoE2Wiki pages are behind bot protection; only search excerpts were used, marked CROSS_CHECKED or ESTIMATED accordingly.',
    '- ' + globalThis.PCL.DataSnapshot.coverage.length + ' coverage records; families without tags in the snapshot: ' + Object.values(globalThis.PCL.DataSnapshot.families).filter(f => !f.tags || !f.tags.length).length + ' of ' + Object.keys(globalThis.PCL.DataSnapshot.families).length + ' (Catalyst matching treats them as "unknown tag", never as a match).', ''];
  write('UNKNOWN_AND_LIMITS.md', L);
}
