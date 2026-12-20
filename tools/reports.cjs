// Generates the hand-over reports from the CURRENT code and data (nothing typed by hand):
//   DATA_COVERAGE.md, DECISION_TRACE.md (Greater Exaltation + Omen of Whittling examples)
// Usage: node tools/reports.cjs [outDir]
const fs = require('fs'), path = require('path');
process.env.PCL_SNAPSHOT = process.env.PCL_SNAPSHOT || path.join(__dirname, '..', 'src', 'data-snapshot.js');
globalThis.PCL = {};
for (const m of ['i18n-dict.js', 'i18n.js', 'data.js', 'parser.js', 'state.js', 'emulator.js', 'calc.js', 'omens.js', 'quality.js', 'engine.js', 'advisor.js', 'prices.js', 'optimizer.js', 'methods.js']) require(path.join(__dirname, '..', 'src', m));
const { Parser, Engine, Optimizer, Advisor } = globalThis.PCL;
const pkg = require('../package.json'); globalThis.PCL.BUILD = { appVersion: pkg.version };
const out = process.argv[2] || path.join(__dirname, '..', 'reports');
const c = Optimizer.coverageReport(null); const r = Optimizer.registryReport();
const L = [];
L.push('# Data Coverage Report — PoE2 Crafting Lab ' + pkg.version, '', 'Generated: ' + new Date().toISOString(), '',
  '| | |', '|---|---|', '| Data snapshot | ' + c.snapshot + ' (importer ' + c.importer + ', imported ' + c.importedAt + ') |', '| Item classes | ' + c.itemClasses + ' |', '| Non-unique base types with a pool | ' + c.bases + ' |',
  '| Modifier pools | ' + c.pools + ' |', '| Modifier families / tiers | ' + c.families + ' / ' + c.tiers + ' |',
  '| Families without tags / category / group / tier level / text | ' + c.missing.tags + ' / ' + c.missing.category + ' / ' + c.missing.group + ' / ' + c.missing.tierLevel + ' / ' + c.missing.text + ' |',
  '| Essences (PoE2DB outcomes) | ' + (c.essences ? c.essences.essences + ' essences, ' + c.essences.outcomes + ' outcomes, exact ' + c.essences.exact + ', unmatched ' + c.essences.unmatched : 'none') + ' |',
  '| Catalysts in the game data | ' + c.catalysts + ' |', '| Abyssal Bones / Forge materials (rules) | ' + c.bones + ' / ' + c.forge + ' |',
  '| Currency records by kind | ' + Object.entries(c.currencies).map(([k, v]) => k + ' ' + v).join(', ') + ' |',
  '| Spawn weights | ' + c.weights.provenance + ' — ' + c.weights.note + ' |', '');
L.push('## Coverage by item class', '', '| Class | Bases | With pool |', '|---|---|---|', ...c.byClass.map(x => '| ' + x.cls + ' | ' + x.bases + ' | ' + x.withPool + ' |'), '');
L.push('## Action Registry', '', 'Total actions: ' + r.total + ' (' + Object.entries(r.byKind).map(([k, v]) => k + ' ' + v).join(', ') + ').', '',
  '**Without a handler (' + r.noHandler.length + '):** ' + r.noHandler.join(', '), '', '**Omens without compatibility rules (' + r.omensNoRule.length + '):** ' + r.omensNoRule.join(', '), '',
  '**Without an icon (' + r.noIcon.length + '):** ' + (r.noIcon.join(', ') || '—'), '');
fs.writeFileSync(path.join(out, 'DATA_COVERAGE.md'), L.join('\n') + '\n');

const T = [];
const parse = mods => Parser.parse('Item Class: Boots\nRarity: Rare\nExample\nFaithful Leggings\n--------\nItem Level: 81\n--------\n' + mods.join('\n'));
const show = (title, an, filter) => {
  const t = Optimizer.trace(an, {});
  T.push('## ' + title, '', 'Item: ' + t.item.mods.map(m => (m.side || '?') + ' · ' + m.text + (m.tier ? ' T' + m.tier : '') + (m.modLevel !== null ? ' (lvl ' + m.modLevel + ')' : '')).join('; '), '',
    'Strategy: ' + t.strategy + ' · actions considered: ' + t.considered.length + ' (passed ' + t.considered.filter(x => x.passed).length + ', rejected ' + t.considered.filter(x => !x.passed).length + ')', '',
    'Rejected (sample): ' + t.considered.filter(x => !x.passed).slice(0, 8).map(x => x.name + ' — ' + x.bucket + (x.reason ? ': ' + x.reason : '')).join('; '), '',
    'Routes compared (criteria: ' + t.criteria + '):', ...(t.routes || []).map(rt => '- ' + rt.id + (rt.chosen ? ' **(chosen)**' : '') + ': ' + JSON.stringify(rt.metrics)), '',
    'Abyss: ' + (t.abyss ? t.abyss.decision.code + (t.abyss.decision.used ? ' (used)' : ' (not used)') : '—'), '');
  for (const s of t.steps.filter(filter)) {
    T.push('### Step ' + s.n + ' · ' + s.kind + (s.random ? ' · random' : '') + (s.conditional ? ' · conditional' : ''), '', 'Components: ' + s.components.join(' + '), '');
    if (s.omenRoutes) T.push('Omen routes:', ...s.omenRoutes.map(o => '- ' + o.id + ': feasible ' + o.feasible + ', redundant ' + o.redundant + ', sides guaranteed ' + o.guaranteedSides + ', same-side risk ' + o.sameSideRisk + (o.issues.length ? ' — ' + o.issues[0] : '')), '');
    if (s.sidePatterns) T.push('Side layouts: ' + s.sidePatterns.map(p => 'P+' + p.Prefix + '/S+' + p.Suffix + (p.wasted ? ' (extra mod on a side with no target)' : '')).join('; '), '');
    if (s.orb) T.push('Orb version: ' + s.orb.chosen + ' (' + s.orb.why + ') — ' + s.orb.rows.map(o => o.id + ' min ' + o.minLevel + ' targets ' + o.targets + '/' + o.total + ' ' + (o.usable ? 'usable' : o.why)).join('; '), '');
    if (s.whittling) T.push('Whittling candidates (lowest modifier level): ' + s.whittling.candidates.map(i => an.item.mods[i].lines.join(' / ') + ' (lvl ' + an.item.mods[i].modLevel + ')').join('; '), '');
    if (s.replaceOptions) T.push('Replacement options:', ...s.replaceOptions.map(o => '- ' + o.method + ': removal ' + o.removal + (o.candidates ? ' ' + JSON.stringify(o.candidates) : '') + ', result ' + o.result + ', KEEP at risk ' + o.keepersAtRisk), '');
    if (s.branches.length) T.push('Branches: ' + s.branches.map(b => b.type + ' [' + (b.sides || []).join('/') + '] p=' + b.probability).join('; '), '');
    T.push('Probability: ' + s.probability.status + (s.probability.total !== undefined ? ' (candidates ' + s.probability.targets + '/' + s.probability.total + ')' : ''), '');
  }
};
T.push('# Decision Trace — examples (PoE2 Crafting Lab ' + pkg.version + ')', '', 'Generated from the current engine and data snapshot. Probabilities stay "unknown": spawn weights are not published.', '');
show('A. Greater Exaltation — Boots with MS (Prefix) and Cold Resistance (Suffix), target 3+3', (() => { const an = Engine.evaluate(parse(['30% increased Movement Speed', '+37% to Cold Resistance']), { strategy: 'safe' }); return an; })(), s => s.kind === 'exalt');
{
  const Om = globalThis.PCL.Omens;
  const sr = Om.search({ free: { Prefix: 2, Suffix: 2 }, needs: { Prefix: { life: 1 }, Suffix: { lightning_res: 1 } } });
  T.push('## A2. Greater Exaltation — target exactly Life (Prefix) + Lightning Resistance (Suffix), free P2 / S2', '', 'Chosen route: **' + sr.best.id + '** (' + sr.best.label + ')', '', '| Route | feasible | sides guaranteed | same-side risk | side layouts |', '|---|---|---|---|---|',
    ...sr.ranked.map(x => '| ' + x.id + ' | ' + x.feasible + ' | ' + x.guaranteedSides + ' | ' + !!x.sameSideRisk + ' | ' + (x.patterns || []).map(p => 'P+' + p.Prefix + '/S+' + p.Suffix + (p.wasted ? ' (blocks: ' + (p.unmet.Prefix ? 'Prefix' : 'Suffix') + ' target left without a slot of that side)' : '')).join('; ') + ' |'),
    '', 'Greater Exaltation + Exalted adds two random mods: P+2/S+0 leaves the Lightning Resistance target without its Suffix roll and fills a Prefix with a non-target. No route promises the mod names; Dextral/Sinistral only control the side.', '');
}
show('B. Omen of Whittling + Chaos — full Boots with a low-value Strength suffix', Engine.evaluate(parse(['30% increased Movement Speed', '+125 to maximum Life', '85% increased Armour and Energy Shield', '+37% to Cold Resistance', '+33% to Fire Resistance', '+14 to Strength'])), s => s.kind === 'replace_options' || s.kind === 'replace');
fs.writeFileSync(path.join(out, 'DECISION_TRACE.md'), T.join('\n') + '\n');
console.log('written DATA_COVERAGE.md, DECISION_TRACE.md to ' + out);
