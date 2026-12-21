// 5.8.0 — market price searched like a buyer (Weighted Sum buckets, equipment filters, junk left out); regeneration is
// junk and is always replaced; mini overlay and tutorial wiring.
//   node tests/v58.test.cjs   ·   PCL_SNAPSHOT=./src/data-snapshot.js node tests/v58.test.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
globalThis.PCL = {};
if (process.env.PCL_SNAPSHOT) require(path.resolve(process.env.PCL_SNAPSHOT));
for (const m of ['i18n-dict.js', 'i18n.js', 'data-icons.js', 'data.js', 'knowledge.js', 'parser.js', 'state.js', 'catalyst.js', 'emulator.js', 'calc.js', 'omens.js', 'quality.js', 'validator.js', 'engine.js', 'advisor.js', 'prices.js', 'pricecheck.js', 'valuation.js', 'swaptest.js'])
  require(path.join(__dirname, '..', 'src', m));
const { Parser, Engine, PriceCheck: PC } = globalThis.PCL;
let passed = 0, failed = 0, skipped = 0;
const imported = !!process.env.PCL_SNAPSHOT;
const pending = [];
const test = (name, fn, needsData) => {
  if (needsData && !imported) { skipped++; return; }
  pending.push((async () => { try { await fn(); passed++; console.log('PASS ' + name); } catch (e) { failed++; console.log('FAIL ' + name + '\n     ' + String(e.message).split('\n').slice(0, 4).join('\n     ')); } })());
};
const item = (cls, base, mods, extra) => Parser.parse('Item Class: ' + cls + '\nRarity: Rare\nTest Item\n' + base + '\n--------\n' + (extra || '') + 'Item Level: 82\n--------\n' + mods.join('\n'));
const q = (an, re) => an.quality.find(x => re.test(an.item.mods[x.index].lines.join(' / ')));
const SRC = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

const ENTRIES = g => [
  ['fire', '+#% to Fire Resistance'], ['cold', '+#% to Cold Resistance'], ['light', '+#% to Lightning Resistance'],
  ['fc', '+#% to Fire and Cold Resistances'], ['all', '+#% to all Elemental Resistances'], ['chaos', '+#% to Chaos Resistance'],
  ['str', '+# to Strength'], ['dex', '+# to Dexterity'], ['allattr', '+# to all Attributes'],
  ['life', '+# to maximum Life'], ['mana', '+# to maximum Mana'], ['ar_l', '+# to Armour (Local)'], ['ar', '+# to Armour'],
  ['phys_l', 'Adds # to # Physical Damage (Local)'], ['ias_l', '#% increased Attack Speed (Local)'], ['ms', '#% increased Movement Speed'],
  ['req', '#% reduced Attribute Requirements']].map(([id, text]) => ({ id: g + '.' + id, text }));
const STATS = { result: ['explicit', 'fractured', 'desecrated', 'crafted', 'pseudo'].map(g => ({ id: g, label: g, entries: ENTRIES(g) })) };
const idx = PC.statIndex(STATS);
const weights = q => q.query.query.stats.filter(g => g.type === 'weight');

test('V58-B-1 user example: three resistances adding up to 100 are ONE Weighted Sum ≥ 90 over every resistance stat, not three separate lines', () => {
  const it = item('Belts', 'Heavy Belt', ['+110 to maximum Life', '+40% to Fire Resistance', '+35% to Cold Resistance', '+25% to Lightning Resistance']);
  const r = PC.buildQuery(it, idx);
  const res = weights(r).find(g => g.filters.some(f => /\.fire$/.test(f.id)));
  assert.ok(res, 'a resistance Weighted Sum'); assert.equal(res.value.min, 90);
  const w = id => (res.filters.find(f => f.id === id) || { value: {} }).value.weight;
  assert.equal(w('explicit.fire'), 1); assert.equal(w('explicit.fc'), 2); assert.equal(w('explicit.all'), 3);
  for (const g of ['explicit', 'fractured', 'desecrated', 'crafted']) assert.equal(w(g + '.light'), 1, g + ' variant counts too');
  assert.ok(!res.filters.some(f => /^pseudo\./.test(f.id) || /chaos/.test(f.id)), 'no pseudo, chaos is not elemental');
  assert.ok(!r.query.query.stats.some(g => g.type === 'and' && g.filters.some(f => /resist|fire|cold|light/.test(f.id))), 'no per-resistance filter left');
  assert.equal(r.summary.find(x => /сопротивлений/.test(x.label)).total, 100);
});

test('V58-B-2 "all elemental" counts 3×, a double resistance 2×; attributes the same; life and mana are their own sums', () => {
  const it = item('Amulets', 'Gold Amulet', ['+15% to all Elemental Resistances', '+20% to Fire and Cold Resistances', '+12 to all Attributes', '+30 to Strength', '+60 to maximum Mana']);
  const r = PC.buildQuery(it, idx), by = Object.fromEntries(r.buckets.map(b => [b.id, b]));
  assert.equal(by.res_ele.total, 85); assert.equal(by.res_ele.min, 76);
  assert.equal(by.attr.total, 66); assert.equal(by.attr.min, 59);
  assert.equal(by.mana.total, 60); assert.equal(by.mana.min, 54);
  assert.equal(weights(r).length, 3);
});

test('V58-B-3 junk mods are left out of the search; the relaxed search lowers every minimum to 80% and drops nothing', () => {
  const it = item('Gloves', 'Stocky Mitts', ['+100 to maximum Life', '30% reduced Attribute Requirements', '+40% to Cold Resistance']);
  const junk = new Set(['30% reduced Attribute Requirements']);
  const r = PC.buildQuery(it, idx, { junk });
  assert.deepEqual(r.junkLeft, ['30% reduced Attribute Requirements']);
  assert.ok(!JSON.stringify(r.query).includes('.req'));
  const rel = PC.buildQuery(it, idx, { junk, relaxed: true });
  assert.equal(rel.used.length, r.used.length);
  assert.deepEqual(rel.buckets.map(b => [b.id, b.min]), [['res_ele', 32], ['life', 80]]);
});

test('V58-B-4 armour and weapons: the item\'s own Armour / DPS become equipment filters and the local lines that make them are not searched twice', () => {
  const ar = item('Body Armours', 'Rusted Cuirass', ['+120 to Armour', '+100 to maximum Life'], 'Armour: 520 (augmented)\n--------\n');
  const r = PC.buildQuery(ar, idx);
  assert.deepEqual(r.query.query.filters.equipment_filters.filters, { ar: { min: 468 } });
  assert.ok(!r.used.some(u => /ar_l$/.test(u.id)), 'local Armour line covered by the Armour filter');
  const wp = item('Two Hand Maces', 'Felled Greatclub', ['Adds 20 to 40 Physical Damage', '10% increased Attack Speed', '+25% to Cold Resistance'],
    'Physical Damage: 60-120 (augmented)\nCritical Hit Chance: 5.00%\nAttacks per Second: 1.10 (augmented)\n--------\n');
  const w = PC.buildQuery(wp, idx);
  assert.equal(w.equipment.pdps.min, Math.floor(90 * 1.1 * 0.9));
  assert.ok(!w.used.some(u => /phys_l|ias_l/.test(u.id)), 'damage lines are inside the DPS');
  assert.ok(w.buckets.some(b => b.id === 'res_ele'));
  const noEq = PC.buildQuery(ar, idx, { equipment: false });
  assert.ok(!noEq.query.query.filters.equipment_filters && noEq.used.some(u => /ar_l$/.test(u.id)), 'without equipment filters the local line is searched again');
  const legacy = PC.buildQuery(ar, idx, { legacy: true });
  assert.equal(weights(legacy).length, 0); assert.ok(legacy.used.some(u => u.id === 'explicit.life'), 'legacy = per-line search');
});

test('V58-B-5 client: a refused Weighted Sum query falls back to the per-line search once; other errors are not retried', async () => {
  const sent = [];
  const ok = j => ({ ok: true, status: 200, json: async () => j });
  const mk = mode => async (url, init) => {
    if (url.endsWith('/api/trade/stats')) return ok(STATS);
    if (url.endsWith('/api/trade/static')) return ok({ result: [] });
    if (url.endsWith('/api/trade/leagues')) return ok({ result: [{ id: 'L', realm: 'poe2', text: 'L' }] });
    const b = JSON.parse(init.body); const hasW = b.query.query.stats.some(g => g.type === 'weight'); sent.push(hasW ? 'weight' : 'lines');
    if (mode === 'refuse' && hasW) return { ok: false, status: 502, json: async () => ({ error: 'upstream', status: 400, message: 'Invalid query' }) };
    if (mode === 'down') return { ok: false, status: 502, json: async () => ({ error: 'upstream', status: 503, message: 'Service Unavailable' }) };
    return ok({ total: 3, url: 'u', listings: [{ amount: 1, currency: 'divine' }] });
  };
  const it = item('Belts', 'Heavy Belt', ['+110 to maximum Life', '+40% to Fire Resistance', '+35% to Cold Resistance']);
  const r = await PC.createClient({ token: 't', fetch: mk('refuse') }).check(it, { fingerprint: 'x', ninjaLeague: 'L' });
  assert.deepEqual(sent, ['weight', 'lines']); assert.equal(r.buckets.length, 0);
  sent.length = 0;
  await assert.rejects(PC.createClient({ token: 't', fetch: mk('down') }).check(it, { fingerprint: 'y', ninjaLeague: 'L' }));
  assert.deepEqual(sent, ['weight'], 'a service error is not retried');
});

test('V58-J-1 regeneration is junk for every build and purpose; the plan sends it to the bench even with nothing missing', () => {
  const rings = ['+60 to maximum Life', '+40% to Cold Resistance', '+38% to Fire Resistance', '+35% to Lightning Resistance', '30% increased Mana Regeneration Rate'];
  for (const build of ['auto', 'caster']) {
    const an = Engine.evaluate(item('Rings', 'Iron Ring', rings), { build });
    assert.equal(q(an, /Mana Regeneration/).factors.junk, 'mana_regen', build);
  }
  const boots = ['30% increased Movement Speed', '+100 to maximum Life', '+40% to Cold Resistance', '+38% to Fire Resistance', '12 Life Regeneration per second'];
  for (const purpose of ['unknown', 'regen']) {
    const an = Engine.evaluate(item('Boots', 'Iron Greaves', boots, 'Armour: 200\n--------\n'), { purpose });
    const rg = q(an, /Life Regeneration/);
    assert.equal(rg.factors.junk, 'life_regen', purpose); assert.equal(rg.rec, 'REPLACE');
    for (const k of ['safe', 'optimal', 'high']) {
      const st = an.strategies[k].steps;
      assert.ok(st.some(s => s.kind === 'forgemark' && s.removes && s.removes.index === rg.index) && st.some(s => s.kind === 'reforge'), k + ': junk → Forgemark → Reforging');
    }
  }
}, true);

test('V58-O-1 mini overlay: opt-in setting, ✕ hides it through the service, the overlay page never writes the main history', () => {
  const ui = SRC('src/ui.js'), set = SRC('src/settings-ui.js'), svc = SRC('windows/internal/service/service.go'), lau = SRC('windows/launcher/main.go'), wh = SRC('windows/internal/win/hotkey.go');
  assert.match(set, /overlay: false/, 'off by default');
  assert.match(ui, /BroadcastChannel\('pcl-items'\)/); assert.match(ui, /id="cpClose"|cpClose/); assert.match(ui, /\/api\/overlay\/hide/);
  assert.match(ui, /setItem: \(\) => \{\}/, 'read-only store in the overlay');
  assert.match(svc, /\/api\/overlay\/hide/); assert.match(lau, /saveOverlayPos/); assert.match(wh, /func HideOverlay/);
});

test('V58-T-1 tutorial: menu button, every step has a translated title and text, the bundle includes it', () => {
  globalThis.PCL.I18N && globalThis.PCL.I18N.set && globalThis.PCL.I18N.set('en');
  require(path.join(__dirname, '..', 'src', 'tutorial.js'));
  const T = globalThis.PCL.Tutorial, D = globalThis.PCL.I18N_DICT;
  assert.ok(T && T.STEPS.length >= 8);
  for (const s of T.STEPS) { assert.ok(!/[А-я]/.test(s.title) || D[s.title], 'title ' + s.title); assert.ok(D[s.text], 'text ' + s.title); }
  assert.match(SRC('src/index.html'), /id="tourBtn"/); assert.match(SRC('src/i18n.js'), /'nav.tour'/); assert.match(SRC('build.mjs'), /tutorial\.js/);
});

test('V58-W-1 (5.8.1) wand: Omen of Sinistral Crystallisation + Perfect Essence of Sorcery replaces the single Prefix; martial weapons keep Dextral + Battle', () => {
  const Advisor = globalThis.PCL.Advisor;
  const w = Engine.evaluate(Parser.parse('Item Class: Wands\nRarity: Magic\nTest Wand\nAttuned Wand\n--------\nItem Level: 82\n--------\n29% increased Cast Speed'));
  const st = w.strategies.optimal.steps.find(x => x.kind === 'essence_rare');
  assert.ok(st, 'Perfect Essence step planned on a wand');
  assert.equal(st.side, 'Prefix'); assert.equal(st.components[0].id, 'omen-sinistral-crystallisation'); assert.match(st.essence.name, /Sorcery/);
  assert.ok(!w.strategies.safe.steps.some(x => x.kind === 'essence_rare'), 'not in Safe');
  assert.match(Advisor.describeStep(st, w).title, /Sinistral/);
  const sw = Engine.evaluate(Parser.parse('Item Class: Two Hand Swords\nRarity: Magic\nTest Sword\nCorroded Longsword\n--------\nItem Level: 82\n--------\n150% increased Physical Damage'));
  const ss = sw.strategies.optimal.steps.find(x => x.kind === 'essence_rare');
  assert.ok(ss, 'Perfect Essence of Battle planned on a sword'); assert.equal(ss.side, 'Suffix'); assert.equal(ss.components[0].id, 'omen-dextral-crystallisation'); assert.match(ss.essence.name, /Battle/);
  assert.match(sw.strategies.optimal.steps.find(x => x.kind === 'essence').components[0].id, /abrasion/, 'Magic → Rare Essence is physical (user rule)');
}, true);

test('V58-G-1 (5.8.1) profit guides: own category, every route with steps, economics marked as the source\'s, an app analysis and a real link', () => {
  require(path.join(__dirname, '..', 'src', 'guides.js'));
  const GU = globalThis.PCL.Guides, I = globalThis.PCL.I18N;
  assert.equal(GU.CATEGORIES[0], 'profit');
  const prof = GU.GUIDES.filter(g => g.cats.includes('profit'));
  assert.ok(prof.length >= 6, 'profit guides: ' + prof.length);
  for (const id of ['cc-profit-boots', 'cc-profit-wand', 'cc-weapons-1-0', 'bf-fracture-snipe', 'bf-fracture-mid', 'bf-reforge-finished', 'bf-sanctify-sceptre', 'mob-amulet-4spells', 'mythras-examples-1-0']) {
    const g = GU.GUIDES.find(x => x.id === id); assert.ok(g, id);
    assert.match(g.url, /^https:\/\/(conquestcapped\.com|bugfree\.gg|mobalytics\.gg|gamertagmythras\.com)\//, id);
    assert.ok(g.steps && g.steps.length >= 3 && g.steps.every(x => x.uk.length === 2 && x.en.length === 2), id + ' steps');
    for (const k of ['sum', 'economy', 'engine']) assert.ok(g[k] && g[k].uk && g[k].en, id + ' ' + k);
    assert.match(g.patch, /^1\.0/); assert.equal(g.checked, '2026-12-21');
  }
  if (I && I.UI) for (const k of ['g.cat.profit', 'g.labels.profit', 'g.economy', 'g.engine']) assert.ok(I.UI[k], k);
});

Promise.all(pending).then(() => {
  console.log('\n' + passed + '/' + (passed + failed) + ' v5.8 checks passed' + (skipped ? ' (' + skipped + ' need the imported snapshot)' : ''));
  process.exit(failed ? 1 : 0);
});
