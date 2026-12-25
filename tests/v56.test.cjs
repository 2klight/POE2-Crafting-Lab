// 5.6.0 — socketables from game data, rune by build, build archetypes, "advice is wrong" report, Market Valuation logic.
//   node tests/v56.test.cjs   ·   PCL_SNAPSHOT=./src/data-snapshot.js node tests/v56.test.cjs
const assert = require('node:assert/strict');
const path = require('node:path');
globalThis.PCL = {};
if (process.env.PCL_SNAPSHOT) require(path.resolve(process.env.PCL_SNAPSHOT));
for (const m of ['i18n-dict.js', 'i18n.js', 'data-icons.js', 'data.js', 'knowledge.js', 'parser.js', 'state.js', 'catalyst.js', 'emulator.js', 'calc.js', 'omens.js', 'quality.js', 'validator.js', 'engine.js', 'advisor.js', 'prices.js', 'pricecheck.js', 'feedback.js', 'valuation.js'])
  require(path.join(__dirname, '..', 'src', m));
const { Parser, Engine, Advisor, Data, Quality, PriceCheck: PC, Feedback, Valuation } = globalThis.PCL;
let passed = 0, failed = 0, skipped = 0;
const imported = !!process.env.PCL_SNAPSHOT;
const test = (name, fn, needsData) => {
  if (needsData && !imported) { skipped++; return; }
  try { fn(); passed++; console.log('PASS ' + name); } catch (e) { failed++; console.log('FAIL ' + name + '\n     ' + String(e.message).split('\n').slice(0, 4).join('\n     ')); }
};
const item = (cls, base, mods, extra) => Parser.parse('Item Class: ' + cls + '\nRarity: Rare\nTest Item\n' + base + '\n--------\n' + (extra || '') + 'Item Level: 81\n--------\n' + mods.join('\n'));
const runeOf = an => { const p = an.strategies[an.recommended]; return p.steps.find(s => s.kind === 'rune'); };
const BODY = ['+125 to maximum Life', '+37% to Cold Resistance'];

test('V56-SOCK-1 socketables per class from augments.json: armour / martial / caster / none on jewellery', () => {
  const body = Data.socketablesFor('Body Armours'), sword = Data.socketablesFor('Two Hand Swords'), wand = Data.socketablesFor('Wands');
  assert.equal(body.find(x => x.id === 'greater_iron_rune').text[0], '18% increased Armour, Evasion and Energy Shield');
  assert.equal(sword.find(x => x.id === 'greater_iron_rune').text[0], '18% increased Physical Damage');
  assert.equal(wand.find(x => x.id === 'greater_iron_rune').text[0], '50% increased Spell Damage');
  assert.equal(Data.socketablesFor('Rings').length, 0);
  assert.ok(body.some(x => x.category === 'Body Armour'), 'class-specific categories are matched');
  assert.match(body.find(x => x.id === 'greater_iron_rune').icon, /^https:\/\/cdn\.poe2db\.tw\/image\/Art\/2DItems\/Currency\/Runes\//);
  assert.match(Data.currency('greater_iron_rune').icon, /^https:\/\//, 'snapshot currency icons are absolute URLs');
}, true);

test('V56-SOCK-2 importer 1.3.0 keeps socketable effects in the snapshot', () => {
  const snap = globalThis.PCL.DataSnapshot;
  assert.equal(snap.importer, '1.3.0');
  const withFx = snap.currencies.filter(c => c.augment);
  assert.ok(withFx.length > 300, String(withFx.length));
  assert.ok(withFx.every(c => Array.isArray(c.augment.effects) && c.augment.effects.length));
}, true);

test('V56-RUNE-1 rune by build: Iron by default (user rule), element for elemental attacks, Leadership for minions', () => {
  const sword = item('Two Hand Swords', 'Corroded Blade', ['Adds 10 to 20 Fire Damage', '+20% to Critical Damage Bonus']);
  assert.equal(runeOf(Engine.evaluate(sword)).rune.name, 'Greater Iron Rune', 'auto keeps Iron even with a fire mod');
  assert.equal(runeOf(Engine.evaluate(sword, { build: 'attack_ele' })).rune.name, 'Greater Desert Rune');
  assert.equal(runeOf(Engine.evaluate(sword, { build: 'minion' })).rune.name, 'Greater Rune of Leadership');
  const body = runeOf(Engine.evaluate(item('Body Armours', 'Rusted Cuirass', BODY), { purpose: 'life' }));
  assert.equal(body.rune.name, 'Greater Iron Rune');
  assert.equal(body.alternatives[0].name, 'Perfect Iron Rune', 'the stronger tier is offered first');
  assert.ok(body.alternatives.some(a => a.name === 'Greater Body Rune'));
  const wand = runeOf(Engine.evaluate(item('Wands', 'Withered Wand', ['+3 to Level of all Spell Skills']), { build: 'caster' }));
  assert.equal(wand.effect, '50% increased Spell Damage');
}, true);

test('V56-RUNE-2 without imported data the built-in Greater Iron Rune is used', () => {
  if (imported) return;
  const r = runeOf(Engine.evaluate(item('Body Armours', 'Rusted Cuirass', BODY)));
  assert.equal(r.rune.name, 'Greater Iron Rune'); assert.equal(r.fromData, false);
});

test('V56-RUNE-3 advisor names the chosen rune and the build', () => {
  const an = Engine.evaluate(item('Two Hand Swords', 'Corroded Blade', ['Adds 10 to 20 Fire Damage']), { build: 'minion' });
  const d = Advisor.describeStep(runeOf(an), an);
  assert.match(d.title, /Rune of Leadership/); assert.ok(d.alternatives.length >= 3);
}, true);

test('V56-BUILD-1 build archetype only raises weights the class already has', () => {
  const ring = Quality.profileFor('Rings', 'unknown', 'attack_phys'), base = Quality.profileFor('Rings', 'unknown', 'auto');
  for (const side of ['prefix', 'suffix']) assert.deepEqual(Object.keys(ring[side]).sort(), Object.keys(base[side]).sort());
  if (base.suffix.speed_attack !== undefined) assert.ok(ring.suffix.speed_attack >= 80);
  assert.equal(Quality.profileFor('Rings', 'unknown', 'nonsense').build, 'auto');
  assert.deepEqual(Object.keys(Quality.BUILDS), ['auto', 'attack_phys', 'attack_ele', 'caster', 'minion']);
});

test('V56-BUILD-2 build reaches the plan result and the Essence choice (no damage mod yet)', () => {
  const an = Engine.evaluate(item('Two Hand Swords', 'Corroded Blade', []), { build: 'attack_phys' });
  assert.equal(an.build, 'attack_phys');
});

test('V56-FB-1 report: versions, settings, item text, plan, verdicts, comment; issue URL is bounded and uses the form', () => {
  const raw = 'Item Class: Body Armours\nRarity: Rare\nTest Item\nRusted Cuirass\n--------\nItem Level: 81\n--------\n' + BODY.join('\n');
  const an = Engine.evaluate(Parser.parse(raw), { build: 'caster', purpose: 'es' });
  const r = Feedback.build({ an, raw, comment: 'Essence of Haste here is wrong\nshould be physical', app: { version: '5.6.0' }, data: { snapshot: 's1' }, describe: (s, a) => Advisor.describeStep(s, a) });
  assert.equal(r.format, 'poe2-crafting-lab/feedback'); assert.equal(r.settings.build, 'caster'); assert.equal(r.settings.purpose, 'es');
  assert.equal(r.item.raw, raw); assert.ok(r.plan.length > 0 && r.plan[0].title); assert.equal(r.verdicts.length, 2);
  const u = Feedback.issueUrl(r);
  assert.ok(u.startsWith('https://github.com/2klight/POE2-Crafting-Lab/issues/new?template=wrong-advice.yml'));
  assert.ok(u.length <= Feedback.MAX_URL);
  const big = Feedback.issueUrl(Object.assign({}, r, { item: Object.assign({}, r.item, { raw: 'x'.repeat(20000) }), comment: 'y'.repeat(9000) }));
  assert.ok(big.length <= Feedback.MAX_URL, 'long reports are cut in the URL (the file keeps everything)');
  // 7.9.1: GitHub answers "something went wrong" when /login?return_to=<link> gets longer than ≈ 6000 characters; Windows opens at most 2083
  for (const c of ['Порада неправильна, цей мод треба залишити. '.repeat(90), '😀'.repeat(900), '%&#+ "<>'.repeat(300), '']) for (const t of [raw, 'Зброя 😀\n'.repeat(400), '']) { const z = Feedback.issue(Object.assign({}, r, { comment: c, item: Object.assign({}, r.item, { raw: t }) })); assert.ok(z.url.length <= 2000 && ('https://github.com/login?return_to=' + encodeURIComponent(z.url)).length < 4500, z.url.length + ''); const q = new URL(z.url).searchParams; assert.ok(q.get('comment') && q.get('item')); assert.ok(!/\ufffd/.test(z.url + q.get('comment') + q.get('item') + q.get('title'))); if (c.length > 800) assert.equal(z.cut, true); if (z.cut) assert.equal(q.get('attachments'), 'Ctrl+V'); }
  const full = Feedback.reportText(Object.assign({}, r, { comment: 'y'.repeat(4000) })); assert.ok(full.includes('y'.repeat(4000)) && full.includes(raw.split('\n')[1]));
  assert.match(Feedback.fileName(r), /^poe2-advice-Rusted-Cuirass-\d{4}-\d\d-\d\d-\d\d-\d\d-\d\d\.json$/);
});

test('V56-MV-1 finished-item target: one "any of" group per planned side + category, good-tier minimums, REPLACE mods dropped', () => {
  const an = Engine.evaluate(item('Body Armours', 'Rusted Cuirass', BODY, 'Armour: 500\n--------\n'));
  const t = Valuation.targetItem(an);
  assert.ok(t && t.groups.length >= 1 && !t.unresolved.length);
  const planned = an.strategies[an.recommended].final.planned.filter(p => p.category);
  assert.equal(t.groups.reduce((n, g) => n + g.count, 0), planned.filter(p => p.category !== 'defence' && p.category !== 'spirit').length, 'every planned slot is in the search (duplicates are not collapsed)'); // 6.2.1: a planned Spirit is priced as the usual result, a defence mod
  assert.ok(t.properties && t.properties.some(x => /^Armour: \d+$/.test(x)), 'planned defence is searched as the finished Armour (6.1.1)');
  for (const g of t.groups) {
    assert.ok(g.options.length >= g.count);
    for (const o of g.options) {
      const fam = an.pool.families.find(f => f.id === o.family);
      assert.equal(fam.category, g.category); assert.equal(fam.side, g.side);
      assert.equal(o.tier, Valuation.goodTier(fam, 81).tier);
      assert.ok(!/#/.test(o.line));
    }
    assert.ok(!g.options.some(o => an.item.mods.some(m => m.family === o.family)), 'families already on the item are not offered again');
  }
}, true);

test('V56-MV-4 target groups become trade "count" filters; a group without enough stats is reported, not guessed', () => {
  const idx = PC.statIndex({ result: [{ id: 'explicit', entries: [{ id: 'explicit.fire', text: '+#% to Fire Resistance' }, { id: 'explicit.cold', text: '+#% to Cold Resistance' }, { id: 'explicit.life', text: '+# to maximum Life' }] }] });
  const q = PC.buildQuery({ itemClass: 'Rings', baseType: 'Iron Ring', mods: [{ lines: ['+60 to maximum Life'], side: 'Prefix' }],
    groups: [{ side: 'Suffix', category: 'res', count: 2, options: [{ line: '+30% to Fire Resistance' }, { line: '+30% to Cold Resistance' }, { line: '+30% to Chaos Resistance' }] },
             { side: 'Suffix', category: 'x', count: 1, options: [{ line: '+10% to Nothing' }] }] }, idx);
  const cnt = q.query.query.stats.filter(g => g.type === 'count');
  assert.equal(cnt.length, 1); assert.equal(cnt[0].value.min, 2); assert.deepEqual(cnt[0].filters.map(f => [f.id, f.value.min]), [['explicit.fire', 30], ['explicit.cold', 30]]);
  assert.equal(q.groupsSkipped.length, 1);
});

test('V56-MV-5 listing age: stale listings left out when enough fresh ones remain; small samples flagged', () => {
  const now = Date.parse('2026-12-19T12:00:00Z'), d = n => new Date(now - n * 86400000).toISOString();
  const book = { chaosPerDivine: 100, byName: {} };
  const L = (a, age) => ({ amount: a, currency: 'chaos', indexed: d(age) });
  globalThis.PCL.Prices = Object.assign(globalThis.PCL.Prices || {}, { lookup: (b, n) => n === 'Chaos Orb' ? { chaos: 1 } : null });
  const r = PC.summarize([L(1, 30), L(10, 1), L(12, 2), L(14, 3)], book, null, { now });
  assert.equal(r.staleDropped, 1); assert.equal(r.sample, 3); assert.equal(r.estimateChaos, 12); assert.ok(!r.lowSample);
  const r2 = PC.summarize([L(1, 30), L(10, 1)], book, null, { now });
  assert.equal(r2.staleDropped, 0, 'too few fresh listings: all are kept'); assert.ok(r2.lowSample);
});

test('V56-GOAL-1 build goals, not 6/6: a sword with % phys, flat phys, +3 skills and attack speed is done; free slots optional', () => {
  const sw = Parser.parse('Item Class: Two Hand Swords\nRarity: Rare\nT\nCorroded Longsword\n--------\nItem Level: 81\n--------\n155% increased Physical Damage\nAdds 40 to 70 Physical Damage\n+3 to Level of all Melee Skills\n16% increased Attack Speed');
  const an = Engine.evaluate(sw, { build: 'attack_phys', fillAll: false }); // 5.6.2: "stop at the build goals" is an option
  assert.equal(an.completion.grade, 'GOALS_MET');
  for (const k of ['safe', 'optimal', 'high']) assert.ok(!an.strategies[k].steps.some(s => !s.optional), k + ': no mandatory step after the goals');
  assert.ok(an.strategies[an.recommended].notes.some(n => n.code === 'goals_met'));
  assert.ok(PC.isFinished(an), 'ready for the price check with open slots');
  const all = Engine.evaluate(sw, { build: 'attack_phys' });
  assert.ok(all.strategies[all.recommended].steps.some(s => !s.optional), 'default (fill every slot) keeps adding');
}, true);

test('V56-GOAL-2 an item short of its goals keeps a plan; it stops once the plan reaches them', () => {
  const an = Engine.evaluate(item('Body Armours', 'Rusted Cuirass', BODY, 'Armour: 500\n--------\n'), { fillAll: false });
  assert.notEqual(an.completion.grade, 'GOALS_MET');
  const p = an.strategies[an.recommended];
  assert.ok(p.steps.some(s => !s.optional) && p.reachesFull && p.goalMet);
  assert.ok(p.final.count < p.final.max || p.full);
  assert.ok(!PC.isFinished(an));
}, true);

test('V56-MV-2 synthetic lines are searched with their own value as the minimum (no 90 %)', () => {
  const idx = PC.statIndex({ result: [{ id: 'explicit', entries: [{ id: 'explicit.stat_ar', text: '+# to Armour (Local)' }, { id: 'explicit.stat_life', text: '+# to maximum Life' }] }] });
  const q = PC.buildQuery({ itemClass: 'Body Armours', baseType: 'Rusted Cuirass', mods: [{ lines: ['+222 to Armour'], exact: true, side: 'Prefix' }, { lines: ['+125 to maximum Life'], side: 'Prefix' }] }, idx);
  const by = Object.fromEntries(q.used.map(u => [u.id, u.min]));
  assert.equal(by['explicit.stat_ar'], 222); assert.equal(q.buckets.find(b => b.id === 'life').min, 112);
});

test('V56-MV-3 verdicts: buy / sell / craft with break-even passes / unknown — never from missing numbers', () => {
  assert.equal(Valuation.verdict({ now: 10, target: 50, pass: 80 }).code, 'buy');
  assert.equal(Valuation.verdict({ now: 100, target: 110, pass: 30 }).code, 'sell');
  const c = Valuation.verdict({ now: 20, target: 200, pass: 30, randomSteps: 2 });
  assert.equal(c.code, 'craft'); assert.equal(c.passes, 6);
  assert.equal(Valuation.verdict({ now: 20, target: 200, pass: 30, randomSteps: 0 }).passes, null);
  assert.deepEqual(Valuation.verdict({ now: 20, target: null, pass: 30 }).missing, ['target']);
  assert.deepEqual(Valuation.verdict({ now: 20, target: 100, pass: null }).missing, ['pass']);
  // 5.6.1: an unknown current price is never 0 — sell / craft need it; "buy" does not
  assert.deepEqual(Valuation.verdict({ now: null, target: 200, pass: 30, randomSteps: 1 }).missing, ['now']);
  assert.deepEqual(Valuation.verdict({ now: undefined, target: 35, pass: 30 }).missing, ['now']);
  assert.equal(Valuation.verdict({ now: null, target: 20, pass: 30 }).code, 'buy');
});

test('V562-RES-1 user rule: resistances beat attributes — an attribute Suffix is junk on belts / armour / jewellery while an elemental resistance is missing', () => {
  const belt = Parser.parse('Item Class: Belts\nRarity: Rare\nT\nHeavy Belt\n--------\nItem Level: 81\n--------\n+100 to maximum Life\n+19 to Strength\n+40% to Cold Resistance\n+35% to Fire Resistance');
  const an = Engine.evaluate(belt);
  const q = an.quality.find(x => /Strength/.test(an.item.mods[x.index].lines[0]));
  assert.equal(q.rec, 'REPLACE'); assert.ok(q.factors.resistRule.includes('res_lightning'));
  const p = an.strategies.optimal.steps;
  const fm = p.find(s => s.kind === 'forgemark');
  assert.ok(fm && !fm.optional && fm.removes.index === q.index, 'junk attribute → Forgemark (mandatory step)');
  assert.ok(p.some(s => s.kind === 'reforge' && s.components.some(c => c.id === 'conquerors_reforging_bench')), "→ Varric's Reforging Bench");
  for (const k of ['optimal', 'high']) assert.ok(!an.strategies[k].steps.some(s => s.method === 'whittling' || (s.options || []).some(o => o.method === 'whittling')), 'no Whittling on a cheap item');
  for (const c of ['Belts', 'Rings', 'Amulets', 'Helmets']) { const pr = Data.profileFor(c).suffix; for (const r of ['res_fire', 'res_cold', 'res_lightning']) assert.ok(pr[r] > pr.attribute, c + ': ' + r + ' outweighs attributes'); }
  const three = Engine.evaluate(Parser.parse('Item Class: Belts\nRarity: Rare\nT\nHeavy Belt\n--------\nItem Level: 81\n--------\n+100 to maximum Life\n+40% to Lightning Resistance\n+40% to Cold Resistance\n+35% to Fire Resistance'));
  assert.ok(!three.quality.some(x => x.factors && x.factors.resistRule), 'all three resistances present → the rule does not apply');
}, true);

console.log('\n' + passed + '/' + (passed + failed) + ' v5.6 checks passed' + (skipped ? ' (' + skipped + ' need the imported snapshot)' : ''));
process.exit(failed ? 1 : 0);
