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

// 5.8.4 — Abyss pick hints: concrete Desecrated mods for the side the Desecration lands on
const abyssItem = txt => Parser.parse(txt);
const picks = (it, o) => PCL.Engine.abyssPicks(PCL.Engine.evaluate(it, { strategy: 'optimal' }), o);
test('V58-AB-1 Unrevealed Suffix: only Suffix mods are hinted; the missing resistance is the best pick; regeneration is "skip"', () => {
  const it = abyssItem('Item Class: Body Armours\nRarity: Rare\nT\nVile Robe\n--------\nItem Level: 82\n--------\n+80 to maximum Energy Shield\n+35% to Cold Resistance\n+20% to Fire Resistance\nUnrevealed Desecrated Suffix');
  const p = picks(it);
  assert.equal(p.why, 'unrevealed'); assert.deepEqual(p.sides.map(s => s.side), ['Suffix']);
  const sd = p.sides[0];
  assert.ok(sd.best.length && /Lightning Resistance/.test(sd.best[0].text), 'lightning resistance first: ' + (sd.best[0] || {}).text);
  assert.ok(sd.rows.every(r => r.side === 'Suffix'));
  const regen = sd.rows.filter(r => /Life Regeneration/.test(r.text));
  assert.ok(regen.length && regen.every(r => r.rank === 'skip' && r.junk), 'regeneration is junk');
  assert.ok(!sd.best.concat(sd.good).some(r => /Cold Resistance$|Fire Resistance$/.test(r.text) && !/and/.test(r.text)), 'resistances already on the item are not offered again');
}, true);
test('V58-AB-2 planned side: a Prefix Desecration lists Prefix mods only (life / ES on a robe)', () => {
  const it = abyssItem('Item Class: Body Armours\nRarity: Rare\nT\nVile Robe\n--------\nItem Level: 82\n--------\n+80 to maximum Energy Shield\n+35% to Cold Resistance\n+20% to Fire Resistance');
  const p = picks(it, { side: 'Prefix' });
  assert.equal(p.why, 'plan'); assert.deepEqual(p.sides.map(s => s.side), ['Prefix']);
  assert.ok(p.sides[0].best.some(r => /maximum Life|Energy Shield/.test(r.text)) && /Spirit/.test(p.sides[0].best[0].text));
  const open = picks(it);
  assert.equal(open.why, 'open'); assert.deepEqual(open.sides.map(s => s.side), ['Prefix', 'Suffix'], 'both sides open → both listed');
}, true);
test('V58-AB-3 physical sword: elemental-only and conditional Desecrated prefixes are never "best"', () => {
  const it = abyssItem('Item Class: Two Hand Swords\nRarity: Rare\nT\nCorroded Longsword\n--------\nItem Level: 82\n--------\n150% increased Physical Damage\nAdds 20 to 35 Physical Damage\n+3 to Level of all Melee Skills\n20% increased Attack Speed');
  const sd = picks(it, { side: 'Prefix' }).sides[0];
  assert.ok(!sd.best.some(r => /Fire|Cold|Lightning|Elemental|while|Channelling|Ready Stance/.test(r.text)), sd.best.map(r => r.text).join(' | '));
  assert.ok(sd.good.some(r => r.offType) && sd.good.concat(sd.filler).some(r => r.conditional));
}, true);
test('V58-AB-4 Magic ring: hints wait for Regal and "+% to all Elemental Resistances" counts as a resistance', () => {
  const it = abyssItem('Item Class: Rings\nRarity: Magic\nT\nRuby Ring\n--------\nItem Level: 82\n--------\n+60 to maximum Life');
  const p = picks(it);
  assert.equal(p.why, 'after_regal');
  const suf = p.sides.find(s => s.side === 'Suffix');
  assert.ok(suf.best.some(r => /all Elemental Resistances/.test(r.text)));
}, true);
test('V58-AB-6 Spirit (user rule: T3+ Spirit is always the pick) — first on a robe and an amulet, kept as a core mod, never "skip"', () => {
  const robe = abyssItem('Item Class: Body Armours\nRarity: Rare\nT\nVile Robe\n--------\nItem Level: 82\n--------\n+80 to maximum Energy Shield\n+35% to Cold Resistance\n+20% to Fire Resistance');
  const sd = picks(robe, { side: 'Prefix' }).sides[0];
  assert.ok(/to Spirit$/.test(sd.best[0].text), 'Spirit is the first pick: ' + sd.best[0].text);
  assert.equal(sd.best[0].value, 'spirit'); assert.equal(sd.best[0].spiritMin, 51, 'T3 on body armour starts at 51');
  assert.ok(!sd.skip.concat(sd.low).some(r => /Spirit$/.test(r.text)));
  const amu = abyssItem('Item Class: Amulets\nRarity: Rare\nT\nGold Amulet\n--------\nItem Level: 82\n--------\n+80 to maximum Life\n+35% to Cold Resistance');
  const ap = picks(amu, { side: 'Prefix' }).sides[0];
  assert.ok(/to Spirit$/.test(ap.best[0].text), ap.best[0].text);
  const owned = abyssItem('Item Class: Body Armours\nRarity: Rare\nT\nVile Robe\n--------\nItem Level: 82\n--------\n+55 to Spirit\n+80 to maximum Energy Shield\n+35% to Cold Resistance');
  const an = PCL.Engine.evaluate(owned, { strategy: 'optimal' });
  const m = an.mods.find(x => /Spirit/.test(owned.mods[x.index].lines.join(' ')));
  assert.equal(m.verdict, 'core', 'an existing Spirit mod is core, never replaced');
}, true);
test('V58-AB-7 value tiers from the Desecrated tier list: skill levels / max res are S, utility is never "Не брать", junk is', () => {
  const V = PCL.Engine.ABYSS_VALUE, f = (text, category) => ({ text: [text], category, tiers: [] });
  const of = (t, c) => (V.find(v => v.test(f(t, c), t)) || {}).tier || null;
  assert.equal(of('+# to Level of all Skills', 'skill_level'), 'S');
  assert.equal(of('+#% to all maximum Resistances', null), 'S');
  assert.equal(of('+# to Spirit', 'spirit'), 'S');
  assert.equal(of('Gain #% of Damage as Extra Chaos Damage', 'damage'), 'A');
  assert.equal(of('#% increased Spirit Reservation Efficiency of Skills', 'spirit'), 'C', 'reservation efficiency is utility, not Spirit');
  const robe = abyssItem('Item Class: Body Armours\nRarity: Rare\nT\nVile Robe\n--------\nItem Level: 82\n--------\n+80 to maximum Energy Shield\n+35% to Cold Resistance\n+20% to Fire Resistance\nUnrevealed Desecrated Suffix');
  const sd = picks(robe).sides[0];
  assert.ok(sd.skip.every(r => r.junk), 'only junk is "skip"');
  assert.ok(sd.rows.filter(r => /Recouped|Reservation Efficiency|Critical Hit Chance against you/.test(r.text)).every(r => r.rank !== 'skip' && r.rank !== 'low'));
}, true);
test('V58-AB-5 the Abyss card, the Desecration step and the Reveal step show concrete mods for that side', () => {
  const ui = SRC('src/ui.js'), adv = SRC('src/advisor.js');
  assert.ok(/function picksHTML/.test(ui) && /Engine\.abyssPicks\(an/.test(ui) && /Что брать на Reveal/.test(ui));
  assert.ok(/abyssPickList\(an, step\)/.test(adv) && (adv.match(/abyssPickList\(an, step\)/g) || []).length >= 3);
  const it = abyssItem('Item Class: Body Armours\nRarity: Rare\nT\nVile Robe\n--------\nItem Level: 82\n--------\n+80 to maximum Energy Shield\n+35% to Cold Resistance\n+20% to Fire Resistance\nUnrevealed Desecrated Suffix');
  const an = PCL.Engine.evaluate(it, { strategy: 'optimal' });
  const st = an.strategies[an.recommended].steps.find(s => s.kind === 'reveal');
  assert.ok(st, 'reveal step');
  const d = PCL.Advisor.describeStep(st, an);
  assert.ok(/Lightning Resistance/.test(d.reason) && !/Prefix\)/.test(d.reason), d.reason);
}, true);

test('V58-B-1 user example: three resistances adding up to 100 are ONE Weighted Sum ≥ 90 over every resistance stat, not three separate lines', () => {
  const it = item('Belts', 'Heavy Belt', ['+110 to maximum Life', '+40% to Fire Resistance', '+35% to Cold Resistance', '+25% to Lightning Resistance']);
  const r = PC.buildQuery(it, idx);
  const res = weights(r).find(g => g.filters.some(f => /\.fire$/.test(f.id)));
  assert.ok(res, 'a resistance Weighted Sum'); assert.equal(res.value.min, 90);
  const w = id => (res.filters.find(f => f.id === id) || { value: {} }).value.weight;
  assert.equal(w('explicit.fire'), 1); assert.equal(w('explicit.fc'), 2); assert.equal(w('explicit.all'), 3);
  assert.equal(w('explicit.light'), 1);
  for (const g of ['fractured', 'desecrated', 'crafted']) assert.equal(w(g + '.light'), undefined, 'fallback Weighted Sum: explicit ids only (they match ' + g + ' mods on the site)');
  assert.ok(!res.filters.some(f => /^pseudo\./.test(f.id) || /chaos/.test(f.id)), 'no pseudo, chaos is not elemental');
  assert.ok(!r.query.query.stats.some(g => g.type === 'and' && g.filters.some(f => /resist|fire|cold|light/.test(f.id))), 'no per-resistance filter left');
  assert.equal(r.summary.find(x => /сопротивлений/.test(x.label)).total, 100);
});

test('V58-B-2 "all elemental" counts 3×, a double resistance 2×; attributes the same; life and mana are their own sums', () => {
  const it = item('Amulets', 'Gold Amulet', ['+15% to all Elemental Resistances', '+20% to Fire and Cold Resistances', '+12 to all Attributes', '+30 to Strength', '+60 to maximum Mana']);
  const r = PC.buildQuery(it, idx), by = Object.fromEntries(r.buckets.map(b => [b.id, b]));
  assert.equal(by.res_ele.total, 85); assert.equal(by.res_ele.min, 76);
  // 5.8.3: one total per attribute: Str 12 + 30 = 42; Dex 12 and Int 12 are below 30% of it → left out
  assert.equal(by.str.total, 42); assert.ok(!by.dex && !by.int && !by.attr_all);
  // without the site's pseudo totals (fallback Weighted Sum) Mana is its own sum …
  assert.equal(by.mana.total, 60);
  // … with them, as the site counts "total maximum Mana": + 2 × Intelligence (12 from all Attributes) → 84
  const live = PC.statIndex(JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'trade2-stats-live-subset.json'), 'utf8')));
  const lm = PC.buildQuery(it, live).buckets.find(b => b.id === 'mana'); assert.equal(lm.total, 84); assert.equal(lm.min, 75);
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
  assert.deepEqual(r.query.query.filters.equipment_filters.filters, { ar: { min: 561 } }, '520 at 0% quality → 624 at 20% → ≥ 561');
  assert.ok(!r.used.some(u => /ar_l$/.test(u.id)), 'local Armour line covered by the Armour filter');
  const wp = item('Two Hand Maces', 'Felled Greatclub', ['Adds 20 to 40 Physical Damage', '10% increased Attack Speed', '+25% to Cold Resistance'],
    'Physical Damage: 60-120 (augmented)\nCritical Hit Chance: 5.00%\nAttacks per Second: 1.10 (augmented)\n--------\n');
  const w = PC.buildQuery(wp, idx);
  assert.equal(w.equipment.pdps.min, Math.floor(Math.round(90 * 1.1 * 1.2 * 10) / 10 * 0.9), 'physical DPS at 20% quality');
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

test('V58-L-1 (5.8.2/5.8.3) live trade texts have no "+": the user\'s Vile Robe is searched by its resistance sums, chaos and ES at 20% quality — not by ES alone', () => {
  const live = PC.statIndex(JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'trade2-stats-live-subset.json'), 'utf8')));
  const ROBE = ['Item Class: Body Armours', 'Rarity: Rare', 'Doom Pelt', 'Vile Robe', '--------', 'Energy Shield: 510 (augmented)', '--------', 'Requires: Level 65, 116 (augmented) Int', '--------', 'Sockets: S S ', '--------', 'Item Level: 79', '--------',
    '36% increased Armour, Evasion and Energy Shield (rune)', '--------',
    '{ Fractured Prefix Modifier "Incandescent" (Tier: 2) — Energy Shield }', '+86(81-90) to maximum Energy Shield',
    '{ Prefix Modifier "Prior\'s" (Tier: 5) — Life, Energy Shield }', '18(14-20)% increased Energy Shield', '+15(11-19) to maximum Life',
    '{ Prefix Modifier "High Priest\'s" (Tier: 3) — Energy Shield }', '+20(17-20) to maximum Energy Shield', '30(27-32)% increased Energy Shield',
    '{ Suffix Modifier "of the Tempest" (Tier: 4) — Elemental, Lightning, Resistance }', '+27(26-30)% to Lightning Resistance',
    '{ Suffix Modifier "of the Yeti" (Tier: 5) — Elemental, Cold, Resistance }', '+23(21-25)% to Cold Resistance',
    '{ Desecrated Suffix Modifier "of Kurgal" (Tier: 1) — Elemental, Cold, Chaos, Resistance }', '+16(13-17)% to Cold and Chaos Resistances', '--------', 'Fractured Item'].join('\n');
  const it = Parser.parse(ROBE);
  const q = PC.buildQuery(it, live);
  const by = Object.fromEntries(q.buckets.map(b => [b.id, b]));
  assert.equal(by.res_ele.total, 66, 'lightning 27 + cold 23 + cold part of cold/chaos 16'); assert.equal(by.res_ele.min, 59);
  assert.equal(by.res_chaos.total, 16);
  // 5.8.3 user rules: the +15 Life of the "% ES + Life" hybrid is an add-on → not searched; ES at 20% quality
  assert.ok(!by.life, 'no Life filter from a hybrid add-on'); assert.deepEqual(q.addons, ['+15(11-19) to maximum Life']);
  assert.deepEqual(q.query.query.filters.equipment_filters.filters, { es: { min: 550 } }, '510 at 0% quality → 612 at 20% → ≥ 550');
  assert.deepEqual(q.skipped, [], 'every line found among the live stats');
  // the live site refuses ~40-filter Weighted Sums without a login ("Query is too complex"): its own pseudo totals are used
  assert.equal(q.query.query.stats.filter(g => g.type === 'weight').length, 0);
  const and = q.query.query.stats.find(g => g.type === 'and');
  const pf = Object.fromEntries(and.filters.filter(f => /^pseudo\./.test(f.id)).map(f => [f.id, f.value.min]));
  assert.deepEqual(pf, { 'pseudo.pseudo_total_elemental_resistance': 59, 'pseudo.pseudo_total_chaos_resistance': 14 });
  assert.ok(q.query.query.stats.reduce((n, g) => n + g.filters.length, 0) <= 10, 'a small query');
  assert.ok(!JSON.stringify(q.query).includes('rune.'));
  // every single line of a simple ring also resolves (the old "+" key missed them all)
  const ring = Parser.parse('Item Class: Rings\nRarity: Rare\nX\nIron Ring\n--------\nItem Level: 80\n--------\n+60 to maximum Life\n+32 to Strength\n+12% to all Elemental Resistances\n+20% to Fire and Cold Resistances');
  const rq = PC.buildQuery(ring, live);
  assert.deepEqual(rq.skipped, []); assert.deepEqual(Object.fromEntries(rq.buckets.map(b => [b.id, b.total])), { res_ele: 76, str: 32, life: 124 }, 'total Life = 60 + 2 × 32 Strength, as the site counts it');
  // a socketed resistance rune counts in the total, as on the trade site
  const rr = Parser.parse('Item Class: Boots\nRarity: Rare\nX\nRough Greaves\n--------\nArmour: 120\n--------\nSockets: S \n--------\nItem Level: 80\n--------\n+12% to Cold Resistance (rune)\n--------\n30% increased Movement Speed\n+30% to Fire Resistance');
  assert.equal(PC.buildQuery(rr, live).buckets.find(b => b.id === 'res_ele').total, 42);
});

test('V58-Q-1 (5.8.3) defences and physical DPS at 20% quality (1% more per point); 20%+ and corrupted items keep their value', () => {
  const live = PC.statIndex(JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'trade2-stats-live-subset.json'), 'utf8')));
  const body = (q, extra) => Parser.parse('Item Class: Body Armours\nRarity: Rare\nX\nVile Robe\n--------\n' + (q !== null ? 'Quality: +' + q + '% (augmented)\n' : '') + 'Energy Shield: 436\n--------\nItem Level: 80\n--------\n+30% to Fire Resistance' + (extra || ''));
  const es = it => PC.buildQuery(it, live).equipment.es.min;
  assert.equal(es(body(null)), Math.floor(Math.round(436 * 1.2) * 0.9));
  assert.equal(es(body(9)), Math.floor(Math.round(436 * 1.2 / 1.09) * 0.9));
  assert.equal(es(body(20)), Math.floor(436 * 0.9));
  const cor = body(5, '\n--------\nCorrupted'); assert.ok(cor.flags.corrupted);
  assert.equal(es(cor), Math.floor(436 * 0.9), 'a corrupted item cannot get more quality');
  assert.equal(PC.buildQuery(body(9), live).summary.find(x => x.label === 'Энергощит').q20.now, 436);
});

test('V58-H-1 (5.8.3) hybrid add-ons: the Life / Stun / Accuracy part of a defence or damage mod is not searched; a real Life mod is', () => {
  const live = PC.statIndex(JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'trade2-stats-live-subset.json'), 'utf8')));
  const it = Parser.parse(['Item Class: Body Armours', 'Rarity: Rare', 'X', 'Vile Robe', '--------', 'Energy Shield: 300', '--------', 'Item Level: 80', '--------',
    '{ Prefix Modifier "Prior\'s" (Tier: 5) — Life, Energy Shield }', '18% increased Energy Shield', '+15 to maximum Life',
    '{ Prefix Modifier "Virile" (Tier: 2) — Life }', '+120 to maximum Life', '+30% to Fire Resistance'].join('\n'));
  const q = PC.buildQuery(it, live);
  assert.deepEqual(q.addons, ['+15 to maximum Life']);
  assert.equal(q.buckets.find(b => b.id === 'life').total, 120, 'only the real Life mod (no Strength here)');
});

test('V58-A-1 (5.8.3) attributes: per-attribute totals, all three equal → "total to all Attributes"', () => {
  const live = PC.statIndex(JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'trade2-stats-live-subset.json'), 'utf8')));
  const ring = lines => PC.buildQuery(Parser.parse('Item Class: Rings\nRarity: Rare\nX\nIron Ring\n--------\nItem Level: 80\n--------\n' + lines.join('\n')), live);
  const a = ring(['+10 to all Attributes', '+30% to Fire Resistance']);
  assert.deepEqual(a.buckets.filter(b => /str|dex|int|attr_all/.test(b.id)).map(b => [b.id, b.total]), [['attr_all', 10]]);
  const b = ring(['+20 to Strength and Dexterity', '+25 to Intelligence']);
  assert.deepEqual(b.buckets.filter(x => /str|dex|int|attr_all/.test(x.id)).map(x => [x.id, x.total]), [['str', 20], ['dex', 20], ['int', 25]]);
  assert.ok(JSON.stringify(b.query).includes('pseudo.pseudo_total_intelligence'));
});

Promise.all(pending).then(() => {
  console.log('\n' + passed + '/' + (passed + failed) + ' v5.8 checks passed' + (skipped ? ' (' + skipped + ' need the imported snapshot)' : ''));
  process.exit(failed ? 1 : 0);
});
