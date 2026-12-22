// 7.0.0 — what to craft today (radar.js), start screen numbers, overlay signal, value of mods, own colours.
'use strict';
const assert = require('node:assert'), fs = require('node:fs'), path = require('node:path');
globalThis.PCL = globalThis.PCL || {}; const real = !!process.env.PCL_SNAPSHOT;
if (real) require(path.resolve(process.env.PCL_SNAPSHOT));
for (const m of ['data', 'knowledge', 'parser', 'state', 'catalyst', 'emulator', 'calc', 'omens', 'odds', 'quality', 'validator', 'engine', 'advisor', 'prices', 'pricecheck', 'valuation', 'profit', 'classvalue', 'data-trade', 'radar', 'palette']) require('../src/' + m + '.js');
const PCL = globalThis.PCL, { Parser, Engine, Profit, Prices, PriceCheck: PC, ClassValue: CV, Radar, Palette } = PCL;
let ok = 0, bad = 0;
const test = (n, f, needReal) => { if (needReal && !real) { console.log('SKIP ' + n + ' (real data)'); return; } try { f(); ok++; console.log('PASS ' + n); } catch (e) { bad++; console.log('FAIL ' + n + '\n     ' + String(e.stack || e).split('\n').slice(0, 6).join('\n     ')); } };
const D = id => CV.CLASSES.find(x => x.id === id), I = (c, r, b, m) => Parser.parse('Item Class: ' + c + '\nRarity: ' + r + (r === 'Rare' ? '\nT\n' : '\n') + b + '\n--------\nItem Level: 82\n--------\n' + m.join('\n'));
const sets = (() => { const o = {}; for (const t of ['Currency', 'Ritual', 'Essences', 'Abyss', 'Forgemarks', 'Breach', 'Runes']) o[t] = Prices.parseOverview(JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'ninja', 'Test League.' + t + '.json'))), { league: 'T', type: t, fetchedAt: new Date().toISOString() }); return o; })();
const book = Prices.createBook('T', sets), L = PCL.TradePack.league, NOW = Date.parse('2026-12-23T00:00:00Z');
const css = fs.readFileSync(path.join(__dirname, '..', 'src', 'styles.css'), 'utf8');

test('V70-R-1 every type has start items that are real mods of its base, and every route ends with six mods', () => {
  for (const d of CV.CLASSES) Radar.startsOf(d).forEach((l, k) => {
    const p = Radar.itemOf(d, k); assert.ok(p, d.id + ' ' + l.join(' + ')); assert.equal(p.item.rarity, 'Magic');
    for (const s of ['Prefix', 'Suffix']) assert.ok(p.item.mods.filter(m => m.side === s).length <= 1, d.id);
    const parts = Radar.partsOf({ rare: 'regal', aug: l.length < 2 ? 'augment' : null, ex: 'exalted', side: null, bone: 'preserved-rib', rune: false }, k, d); assert.equal(l.length + parts.reduce((a, x) => a + x.qty, 0), 6, d.id);
  });
}, true);
test('V70-R-2 prices: the player\'s own fresh check wins, the pack is used only in its league, an old or foreign one never', () => {
  const d = D('helmet'), own = (at, lg) => ({ league: lg, classes: { helmet: { at, base: { chaos: 20, total: 50, sample: 9 }, claims: {} } } });
  assert.equal(Radar.pricesOf(d, null, L, NOW).source, 'pack'); assert.equal(Radar.pricesOf(d, null, 'Other', NOW), null);
  assert.equal(Radar.pricesOf(d, own(NOW - 864e5, L), L, NOW).r.base.chaos, 20); assert.equal(Radar.pricesOf(d, own(NOW - 20 * 864e5, L), L, NOW).source, 'pack'); assert.equal(Radar.pricesOf(d, own(NOW, 'Other'), L, NOW).source, 'pack');
  assert.equal(Radar.pricesOf(D('bow'), null, L, NOW), null);
});
const memo = {}, ev = (id, o) => { const k = !o && id; if (k && memo[k]) return memo[k]; const r = Radar.evaluate(D(id), Object.assign({ book, league: L, now: NOW }, o)); if (k) memo[k] = r; return r; };
test('V70-R-3 a missing price is never 0: no trade prices, no currency prices, caster weapons without measured odds', () => {
  assert.equal(ev('bow').state, 'no-price'); assert.equal(ev('bow').options.length, 0);
  const x = ev('belt', { book: Prices.createBook('T', {}) }); assert.equal(x.state, 'no-currency'); assert.equal(x.pick, null);
  const own = { league: L, classes: { wand: { at: NOW - 864e5, base: { chaos: 10, total: 50, sample: 9 }, claims: {} } } }; assert.equal(ev('wand', { own }).state, 'no-odds');
});
test('V70-R-4 the calculation adds up: chances sum to 1, the limit is the lower estimate, the same input gives the same answer', () => {
  const a = ev('belt'), b = ev('belt', {}); assert.deepEqual(a, b); assert.equal(a.state, 'ok');
  for (const q of a.options) { assert.ok(Math.abs(q.outcomes.reduce((t, x) => t + x.share, 0) - 1) < 1e-9); assert.ok(q.net.lo <= q.net.hi + 1e-9); assert.ok(Math.abs(q.limit - Math.max(0, q.net.lo)) < 1e-9); }
}, true);
const live = o => { const out = {}; for (const [k, v] of Object.entries(o)) out[k] = { chaos: v, total: 9, at: NOW }; return { now: NOW, live: out }; };
test('V701-B-1 a base without a known price is never recommended; a dear one is a loss, whatever the limit says', () => {
  const r = JSON.parse(JSON.stringify(ev('boots'))), q = k => r.options.find(x => x.k === k); assert.ok(q(1).limit > 1);
  Radar.settle(r, { now: NOW }); assert.equal(r.status, 'check'); assert.equal(Radar.picked(r).base, null);
  const all = {}; r.options.forEach(x => { all['boots|' + x.k] = 90; }); Radar.settle(r, live(all)); assert.equal(r.status, 'loss'); assert.equal(Radar.picked(r).base, 90); assert.ok(Radar.picked(r).profit.hi < 0); // the user's case: limit 8.6, real price 90
  Radar.settle(r, live(Object.assign(all, { 'boots|1': 1 }))); assert.equal(r.status, 'pays'); assert.equal(r.pick, 1); assert.ok(Math.abs(Radar.picked(r).profit.lo - (q(1).limit - 1)) < 1e-9);
  const old = live({ 'boots|1': 1 }); old.live['boots|1'].at = NOW - 13 * 3600e3; Radar.settle(r, old); assert.equal(r.status, 'check'); // yesterday's price is no price
}, true);
test('V701-B-2 nothing for sale is not "free": the base stays unknown unless it can be made', () => {
  const r = JSON.parse(JSON.stringify(ev('boots'))), l = { now: NOW, live: {} }; r.options.forEach(x => { l.live['boots|' + x.k] = { chaos: null, total: 0, at: NOW }; }); Radar.settle(r, l);
  assert.notEqual(r.status, 'pays'); assert.ok(r.options.every(x => x.base === null && !x.open)); assert.equal(r.status, 'loss');
}, true);
test('V701-B-3 rolling the base on white items: two mods cost far more than one, the cheaper way is taken, a typed price wins', () => {
  const r = JSON.parse(JSON.stringify(ev('boots'))); Radar.settle(r, live({ 'boots|w': 0.1, 'boots|1': 90 })); const one = r.options[0], two = r.options[1];
  assert.ok(one.own.chaos > 0 && two.own.chaos > one.own.chaos * 5, one.own.chaos + ' ' + two.own.chaos); assert.equal(two.baseFrom, two.own.chaos < 90 ? 'make' : 'buy'); assert.equal(two.base, Math.min(90, two.own.chaos)); assert.equal(one.baseFrom, 'make');
  Radar.settle(r, Object.assign(live({ 'boots|1': 90 }), { basePrices: { 'boots|1': { chaos: 2 } } })); assert.equal(r.options[1].base, 2); assert.equal(r.options[1].baseFrom, 'typed');
}, true);
test('V701-B-4 order: crafts that pay first, unknown bases next, losses last', () => {
  const mk = (id, f) => { const r = JSON.parse(JSON.stringify(ev(id))); Radar.settle(r, f); return r; }, all = v => { const x = {}; for (let k = 0; k < 5; k++) { x['boots|' + k] = v; x['belt|' + k] = v; } return x; };
  const o = Radar.order([mk('belt', live(all(90))), { id: 'bow', state: 'no-price', options: [] }, mk('boots', live(all(0.1)))]); assert.deepEqual(o.map(r => r.id), ['boots', 'belt', 'bow']); assert.equal(o[0].status, 'pays'); assert.equal(o[1].status, 'loss');
}, true);
test('V701-C-1 strong finished items: several claims in one search, their price reaches the ranking', () => {
  const d = D('boots'), cb = d.combos.find(x => x.id === 'ms+life+res'), sp = CV.specOf(d, cb); assert.deepEqual(sp.mods.map(m => m.text), ['35% increased Movement Speed', '+60% to Fire Resistance', '+110 to maximum Life', '+38% to Lightning Resistance']);
  for (const x of CV.CLASSES) { assert.ok(x.combos.length >= 1, x.id); for (const y of x.combos) assert.ok(y.all.every(Boolean) && !/undefined/.test(y.label.uk), x.id + ' ' + y.id); }
  const rec = Radar.packRecord(d, L); rec.at = NOW - 36e5; rec.combos[cb.id] = { chaos: 400, total: 20, sample: 9 }; rec.combos['ms+res'] = { chaos: 120, total: 90, sample: 9 };
  const a = ev('boots'), b = ev('boots', { own: { league: L, classes: { boots: rec } } }); assert.equal(a.full, false); assert.equal(b.full, true); assert.equal(b.best.chaos, 400); assert.ok(b.options[1].limit > a.options[1].limit * 1.5, a.options[1].limit + ' → ' + b.options[1].limit);
}, true);
test('V70-R-6 a finished item is priced only by searches it satisfies; more increased defence helps', () => {
  const d = D('helmet'), p = Radar.itemOf(d, 0), M = Radar.model(d, p, [{ id: 'base', chaos: 16, need: Radar.compile(d, null) }]), x = new Float64Array(M.n);
  assert.equal(M.price(x), -1); x[0] = 95 + 40; x[1] = 73; assert.equal(M.price(x), -1); // no resistance yet
  const at = 10 + PC.BUCKETS.filter(b => !b.attr).findIndex(b => b.id === 'res_ele'); x[at] = 40; assert.equal(M.price(x), 0); x[1] = 30; assert.equal(M.price(x), -1); x[0] += 60; assert.equal(M.price(x), 0);
}, true);
test('V70-R-7 cheaper currency never makes a craft worse', () => {
  const half = JSON.parse(JSON.stringify(sets)); for (const s of Object.values(half)) for (const i of s.items) if (i.id !== 'divine' && i.chaos !== null) i.chaos /= 2;
  const a = ev('belt').options[1].limit, b = ev('belt', { book: Prices.createBook('T', half) }).options[1].limit; assert.ok(b >= a - 0.15, a + ' → ' + b);
}, true);
test('V70-S-1 the base search: Magic, item level 82, low end of the tier, free other side, price limit in one currency', () => {
  const idx = PC.statIndex({ result: [{ id: 'pseudo', entries: [{ id: 'pseudo.empty_s', text: '# Empty Suffix Modifiers' }, { id: 'pseudo.empty_p', text: '# Empty Prefix Modifiers' }] }, { id: 'explicit', entries: [{ id: 'explicit.es', text: '#% increased Energy Shield' }, { id: 'explicit.es_l', text: '#% increased Energy Shield (Local)' }] }] });
  const q = PC.buildQuery(Radar.startSpec(D('helmet'), 0, { currency: 'chaos', amount: 5.2 }), idx, {}).query.query, f = q.filters;
  assert.equal(q.type, 'Ancestral Tiara'); assert.equal(f.type_filters.filters.rarity.option, 'magic'); assert.equal(f.type_filters.filters.ilvl.min, 82); assert.deepEqual(f.trade_filters.filters.price, { option: 'chaos', max: 5.2 });
  const s = q.stats.flatMap(g => g.filters); assert.equal(s.find(x => x.id === 'explicit.es_l').value.min, 92); assert.equal(s.find(x => x.id === 'pseudo.empty_s').value.min, 1); assert.ok(!s.some(x => x.id === 'pseudo.empty_p')); assert.ok(!f.equipment_filters);
  const two = PC.buildQuery(Radar.startSpec(D('helmet'), 1), idx, {}).query.query; assert.ok(!two.stats.flatMap(g => g.filters).some(x => /empty/.test(x.id))); assert.ok(!two.filters.trade_filters);
  const w = PC.buildQuery(Radar.startSpec(D('helmet'), 'w'), idx, {}).query.query; assert.equal(w.filters.type_filters.filters.rarity.option, 'normal'); assert.equal(w.stats.length, 0); assert.equal(f.misc_filters.filters.corrupted.option, 'false');
  assert.equal(PC.buildQuery(CV.specOf(D('helmet'), null), idx, {}).query.query.filters.type_filters.filters.rarity.option, 'nonunique');
}, true);
test('V70-G-1 one word for the overlay: measured prices win over the grade, closed items are sold, weak ones dropped', () => {
  const an = Engine.evaluate(I('Helmets', 'Rare', 'Ancestral Tiara', ['96% increased Energy Shield', '+66 to maximum Energy Shield', '+41% to Fire Resistance'])), code = m => Profit.signal(an, m).code;
  assert.equal(code(), 'craft'); assert.equal(code({ now: 50, target: 60, pass: 30 }), 'sell'); assert.equal(code({ now: 50, target: 160, pass: 30 }), 'craft'); assert.equal(code({ now: null, target: 160, pass: 30 }), 'craft');
  assert.equal(Profit.signal(Engine.evaluate(I('Boots', 'Rare', 'Sekhema Sandals', ['10% increased Movement Speed', '+12% to Fire Resistance', '+15 to maximum Mana']))).code, 'drop');
  assert.equal(Profit.signal(Engine.evaluate(I('Helmets', 'Rare', 'Ancestral Tiara', ['96% increased Energy Shield', '+41% to Fire Resistance', '--------', 'Corrupted']))).code, 'sell'); assert.equal(Profit.signal(null), null);
}, true);
test('V70-G-2 value of mods: strong ones make the price, REPLACE is junk, every mod has a word', () => {
  const w = Profit.worth(Engine.evaluate(I('Helmets', 'Rare', 'Ancestral Tiara', ['96% increased Energy Shield', '+45 to maximum Mana', '+41% to Fire Resistance', '12.4 Life Regeneration per second'])));
  assert.deepEqual([0, 1, 2, 3].map(i => w[i]), ['price', 'junk', 'price', 'junk']); assert.equal(Object.keys(w).length, 4);
}, true);
test('V70-L-1 profit of the last seven days uses the closing day of a craft', () => {
  const G = Profit.Ledger, now = new Date(2026, 11, 22, 12).getTime(), day = 864e5, d = { crafts: [{ id: 'a', status: 'sold', spent: 5, buy: 5, sell: 40, at: now - 30 * day, doneAt: now }, { id: 'b', status: 'scrap', spent: 7, buy: null, at: now - 2 * day }, { id: 'c', status: 'sold', spent: 1, sell: 99, at: now - 9 * day }, { id: 'd', status: 'open', spent: 3, at: now }], hits: {} };
  const r = G.recent(d, 7, now); assert.equal(r.count, 2); assert.equal(r.profit, 23); assert.equal(r.days[6], 30); assert.equal(r.days[4], -7);
  const c = G.settle(d, 'd', { status: 'sold', sell: 9 }); assert.ok(c.doneAt > 0); G.settle(d, 'd', { status: 'open' }); assert.equal(c.doneAt, 0);
});
test('V70-C-1 own colours cover every design token of styles.css', () => {
  const want = [...new Set(css.match(/--[agrbopn]\d\d(?=[:);,\s])/g))], have = Palette.tokens(null);
  assert.deepEqual(want.filter(x => !(x in have)), []); assert.ok(Object.values(have).every(Palette.isHex));
});
test('V70-C-2 the default colours give almost the default theme; a light background turns the ramp round', () => {
  const w = Object.fromEntries(/\[data-theme="workshop"\]\{([^}]*)\}/.exec(css)[1].split(';').map(x => x.split(':'))), t = Palette.tokens(Palette.PRESETS[0].c);
  for (const k of ['--n06', '--n10', '--n22', '--n56', '--n88', '--a14', '--a24', '--a60', '--a78']) { const a = Palette.rgb(w[k]), b = Palette.rgb(t[k]); assert.ok(a.every((v, i) => Math.abs(v - b[i]) <= 30), k + ' ' + w[k] + ' ' + t[k]); }
  const l = Palette.tokens(Palette.PRESETS.find(p => p.id === 'light').c); assert.ok(Palette.contrast(l['--n88'], l['--n06']) > 7 && Palette.contrast(l['--n62'], l['--n10']) > 3 && Palette.contrast(l['--o64'], l['--n06']) >= 4);
});
test('V70-C-3 unreadable colours are named and repaired; ready and random palettes are readable; codes survive a round trip', () => {
  const dim = Object.assign({}, Palette.PRESETS[0].c, { text: '#222222', accent: '#101010' }); assert.deepEqual(Palette.problems(dim).map(x => x.key).sort(), ['accent', 'text']); assert.deepEqual(Palette.problems(Palette.fix(dim)), []);
  for (const p of Palette.PRESETS) assert.deepEqual(Palette.problems(p.c), [], p.id);
  let n = 1; const rnd = () => { n = (n * 16807) % 2147483647; return n / 2147483647; }; for (let i = 0; i < 200; i++) assert.deepEqual(Palette.problems(Palette.random(rnd)), []);
  const c = Palette.PRESETS[3].c; assert.deepEqual(Palette.parse('my: ' + Palette.code(c)), c); assert.equal(Palette.parse('PCL-zzz'), null); assert.equal(Palette.normal({ accent: 'red;}' }).accent, Palette.PRESETS[0].c.accent);
});
console.log('\n' + ok + '/' + (ok + bad) + ' v7.0 checks passed'); process.exit(bad ? 1 : 0);
