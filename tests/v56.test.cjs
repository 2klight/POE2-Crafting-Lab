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
  assert.match(Feedback.fileName(r), /^poe2-advice-Rusted-Cuirass-\d{4}-\d\d-\d\d-\d\d-\d\d-\d\d\.json$/);
});

test('V56-MV-1 finished-item target: planned categories filled at the low end of a good tier; REPLACE mods dropped', () => {
  const an = Engine.evaluate(item('Body Armours', 'Rusted Cuirass', BODY, 'Armour: 500\n--------\n'));
  const t = Valuation.targetItem(an);
  assert.ok(t && t.added.length >= 1);
  for (const a of t.added) {
    assert.ok(a.exact && a.synthetic);
    const fam = an.pool.families.find(f => f.id === a.family);
    assert.equal(a.tier, Valuation.goodTier(fam, 81).tier);
    assert.ok(!/#/.test(a.lines.join(' ')));
  }
  assert.ok(!t.added.some(a => a.category === 'life'), 'existing Life is not added again');
}, true);

test('V56-MV-2 synthetic lines are searched with their own value as the minimum (no 90 %)', () => {
  const idx = PC.statIndex({ result: [{ id: 'explicit', entries: [{ id: 'explicit.stat_ar', text: '+# to Armour (Local)' }, { id: 'explicit.stat_life', text: '+# to maximum Life' }] }] });
  const q = PC.buildQuery({ itemClass: 'Body Armours', baseType: 'Rusted Cuirass', mods: [{ lines: ['+222 to Armour'], exact: true, side: 'Prefix' }, { lines: ['+125 to maximum Life'], side: 'Prefix' }] }, idx);
  const by = Object.fromEntries(q.used.map(u => [u.id, u.min]));
  assert.equal(by['explicit.stat_ar'], 222); assert.equal(by['explicit.stat_life'], 112);
});

test('V56-MV-3 verdicts: buy / sell / craft with break-even passes / unknown — never from missing numbers', () => {
  assert.equal(Valuation.verdict({ now: 10, target: 50, pass: 80 }).code, 'buy');
  assert.equal(Valuation.verdict({ now: 100, target: 110, pass: 30 }).code, 'sell');
  const c = Valuation.verdict({ now: 20, target: 200, pass: 30, randomSteps: 2 });
  assert.equal(c.code, 'craft'); assert.equal(c.passes, 6);
  assert.equal(Valuation.verdict({ now: 20, target: 200, pass: 30, randomSteps: 0 }).passes, null);
  assert.deepEqual(Valuation.verdict({ now: 20, target: null, pass: 30 }).missing, ['target']);
  assert.deepEqual(Valuation.verdict({ now: 20, target: 100, pass: null }).missing, ['pass']);
});

console.log('\n' + passed + '/' + (passed + failed) + ' v5.6 checks passed' + (skipped ? ' (' + skipped + ' need the imported snapshot)' : ''));
process.exit(failed ? 1 : 0);
