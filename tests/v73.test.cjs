// 7.3.0 — market search like a buyer's: any base of the class, main mods first, wider only when little is found;
// one listing per seller, bait left out, likeness of the found items, the player's own conditions.
//   node tests/v73.test.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
globalThis.PCL = {};
for (const m of ['i18n-dict.js', 'i18n.js', 'data-icons.js', 'data.js', 'knowledge.js', 'parser.js', 'state.js', 'catalyst.js', 'emulator.js', 'calc.js', 'omens.js', 'quality.js', 'validator.js', 'engine.js', 'advisor.js', 'prices.js', 'pricecheck.js', 'pricesearch.js'])
  require(path.join(__dirname, '..', 'src', m));
const { Parser, PriceCheck: PC, PriceSearch: PS } = globalThis.PCL;
let passed = 0, failed = 0; const queue = [];
const test = (name, fn) => queue.push([name, fn]);
const E = (id, text) => ({ id, text });
const STATS = { result: [
  { id: 'pseudo', entries: [E('pseudo.pseudo_total_elemental_resistance', '+#% total Elemental Resistance'), E('pseudo.pseudo_total_chaos_resistance', '+#% total to Chaos Resistance'), E('pseudo.pseudo_total_life', '+# total maximum Life'), E('pseudo.pseudo_total_strength', '+# total to Strength'), E('pseudo.pseudo_total_dexterity', '+# total to Dexterity')] },
  { id: 'explicit', entries: [E('explicit.life', '# to maximum Life'), E('explicit.fire', '#% to Fire Resistance'), E('explicit.cold', '#% to Cold Resistance'), E('explicit.dex', '# to Dexterity'), E('explicit.str', '# to Strength'), E('explicit.melee', '# to Level of all Melee Skills'), E('explicit.proj', '# to Level of all Projectile Skills'), E('explicit.spirit', '# to Spirit'), E('explicit.crit', '#% increased Critical Hit Chance'), E('explicit.ms', '#% increased Movement Speed'), E('explicit.rarity', '#% increased Rarity of Items found'),
    E('explicit.af', 'Adds # to # Fire damage to Attacks'), E('explicit.ac', 'Adds # to # Cold damage to Attacks'), E('explicit.al', 'Adds # to # Lightning damage to Attacks'), E('explicit.slow', '#% increased Slowing Potency of Debuffs on You'), E('explicit.dodge', '# metre to Dodge Roll distance')] }] };
const idx = PC.statIndex(STATS);
const I = (cls, base, mods, props, tail) => Parser.parse('Item Class: ' + cls + '\nRarity: Rare\nTest Item\n' + base + '\n--------\n' + (props ? props + '\n--------\n' : '') + 'Item Level: 82\n--------\n' + mods.join('\n') + (tail || ''));
const AMULET = () => I('Amulets', 'Gold Amulet', ['+3 to Level of all Melee Skills', '+45 to Spirit', '+110 to maximum Life', '35% increased Critical Hit Chance', '+38% to Fire Resistance', '+31 to Dexterity']);
const RING = () => I('Rings', 'Sapphire Ring', ['+100 to maximum Life', 'Adds 14 to 22 Cold damage to Attacks', 'Adds 13 to 27 Fire damage to Attacks', '+40% to Fire Resistance', '+35% to Cold Resistance']);
const by = (cs, id) => cs.conds.find(c => c.id === id);
const book = PCL.Prices && { chaosPerDivine: 20, sets: [] };

test('SEARCH-1 a line the site words the other way is found: reduced → increased with a negative value, metres → metre', () => {
  const r = PC.buildQuery(I('Boots', 'Faithful Leggings', ['30% reduced Slowing Potency of Debuffs on You', '+0.2 metres to Dodge Roll distance', '30% increased Movement Speed']), idx);
  assert.deepEqual(r.skipped, []);
  const f = r.query.query.stats[0].filters, slow = f.find(x => x.id === 'explicit.slow');
  assert.deepEqual(slow.value, { max: -27 }); assert.ok(f.some(x => x.id === 'explicit.dodge')); assert.deepEqual(f.find(x => x.id === 'explicit.ms').value, { min: 27 });
  const u = PC.buildQuery(I('Boots', 'Faithful Leggings', ['30% increased Nonsense']), idx); assert.equal(u.skipped.length, 1); // still says what it does not know
});
test('SEARCH-2 conditions: heaviest first, small attributes are shown but not searched; elemental attack damage is one sum', () => {
  const cs = PS.conditions(AMULET(), idx, {});
  assert.equal(cs.conds[0].id, 'explicit.melee'); assert.equal(by(cs, 'pseudo.pseudo_total_dexterity').on, false); assert.equal(cs.conds.filter(c => c.on).length, 5);
  const r = PS.conditions(RING(), idx, {}), pool = by(r, 'pool.ele_attack');
  assert.equal(pool.value, 38); assert.equal(pool.filters.length, 3); assert.equal(by(r, 'pseudo.pseudo_total_elemental_resistance').value, 75);
  assert.ok(PS.conditions(RING(), idx, { noPool: true }).conds.some(c => c.id === 'explicit.af'));
});
test('SEARCH-3 weapons: mixed damage → total DPS, one kind → that kind; armour: defence at 20% quality', () => {
  const w = PS.conditions(I('Bows', 'Gemini Bow', ['+3 to Level of all Projectile Skills'], 'Physical Damage: 100-200\nLightning Damage: 50-250\nAttacks per Second: 1.50'), idx, {});
  assert.deepEqual(w.conds.filter(c => c.kind === 'equip').map(c => [c.key, c.value]), [['dps', 495]]); // 225 × 1.2 + 225
  const p = PS.conditions(I('Bows', 'Gemini Bow', ['+3 to Level of all Projectile Skills'], 'Physical Damage: 100-200\nCold Damage: 5-10\nAttacks per Second: 1.50'), idx, {});
  assert.deepEqual(p.conds.filter(c => c.kind === 'equip').map(c => c.key), ['pdps']);
  const b = PS.conditions(I('Boots', 'Faithful Leggings', ['30% increased Movement Speed'], 'Energy Shield: 200'), idx, {}); assert.equal(by(b, 'eq.es').value, 240);
});
test('SEARCH-4 steps: everything at 90% → main three at 85% + all but one of the rest → main ones at 80%; skill levels never lowered', () => {
  const it = AMULET(), cs = PS.conditions(it, idx, {}), st = PS.steps(cs.conds), q = st.map(s => PS.toQuery(it, cs, s).query);
  assert.equal(st.length, 3);
  assert.equal(q[0].stats[0].filters.length, 5); assert.equal(q[1].stats[0].filters.length, 3); assert.equal(q[1].stats[1].type, 'count'); assert.equal(q[1].stats[1].value.min, 1); assert.equal(q[1].stats[1].filters.length, 2);
  assert.equal(q[2].stats.length, 1); assert.equal(q[2].stats[0].filters.length, 3);
  for (const x of q) assert.equal(x.stats[0].filters.find(f => f.id === 'explicit.melee').value.min, 3);
  assert.equal(q[0].type, undefined); assert.equal(q[0].filters.type_filters.filters.category.option, 'accessory.amulet'); assert.equal(q[0].filters.misc_filters.filters.corrupted.option, 'false');
  const ex = PS.toQuery(it, cs, st[0], { exactBase: true }).query; assert.equal(ex.type, 'Gold Amulet'); assert.equal(ex.filters.type_filters.filters.category, undefined);
  const c = I('Rings', 'Sapphire Ring', ['+100 to maximum Life', '+40% to Fire Resistance', '+31 to Dexterity'], null, '\n--------\nCorrupted'); assert.equal(PS.toQuery(c, PS.conditions(c, idx, {}), st[0]).query.filters.misc_filters, undefined);
});
test('SEARCH-5 a Unique is searched by name and base, its rolls only when the player ticks them', () => {
  const u = Parser.parse('Item Class: Belts\nRarity: Unique\nHeadhunter\nHeavy Belt\n--------\nItem Level: 82\n--------\n+50 to maximum Life\n+40 to Strength');
  const cs = PS.conditions(u, idx, {}), q = PS.toQuery(u, cs, PS.steps(cs.conds)[0]).query;
  assert.equal(q.name, 'Headhunter'); assert.equal(q.type, 'Heavy Belt'); assert.equal(q.filters.type_filters.filters.rarity.option, 'unique'); assert.deepEqual(q.stats, []); assert.equal(PS.steps(cs.conds).length, 1);
  assert.equal(PS.kindOf({ item: u }), 'unique'); assert.equal(PS.kindOf({ item: AMULET() }), 'rare');
});
test('SEARCH-6 likeness: the same mods → 100%, a missing main mod costs more than a missing small one, brackets of the site are read', () => {
  const cs = PS.conditions(AMULET(), idx, {}).conds, full = ['+3 to Level of all Melee Skills', '+45 to [Spirit|Spirit]', '+110 to maximum Life', '35% increased [Critical|Critical Hit Chance]', '+38% to [Resistances|Fire Resistance]', '+31 to [Dexterity|Dexterity]'];
  const s = m => PS.similarity({ mods: m, base: [] }, cs).value;
  assert.equal(Math.round(s(full) * 100), 100);
  const noMain = s(full.slice(1)), noDex = s(full.slice(0, 5)); assert.ok(noMain < noDex && noDex > 0.88 && noMain < 0.82, noMain + ' ' + noDex);
  assert.equal(PS.similarity({}, cs), null); // the site returned no mods: nothing is claimed
});
const L = (amount, o) => Object.assign({ amount, currency: 'chaos', step: 'A', sim: 1 }, o);
const est = (ls, o) => { const was = PCL.Prices.lookup; PCL.Prices.lookup = (b, n) => n === 'Chaos Orb' ? { chaos: 1 } : n === 'Divine Orb' ? { chaos: 20 } : null; try { return PS.estimate(Object.assign({ listings: ls, step: 'A', names: null }, o), book); } finally { PCL.Prices.lookup = was; } };
test('PRICE-1 one listing per seller; a single far-too-cheap listing is left out; range and trust', () => {
  const e = est([L(2, { seller: 'x' }), L(40, { seller: 'a' }), L(41, { seller: 'a' }), L(42, { seller: 'a' }), L(44, { seller: 'b' }), L(48, { seller: 'c' }), L(50, { seller: 'd' }), L(60, { seller: 'e' })]);
  assert.equal(e.sameSeller, 2); assert.equal(e.bait, 1); assert.equal(e.lowChaos, 40); assert.equal(e.highChaos, 60); assert.equal(e.estimateChaos, 48); assert.equal(e.sure, 'high'); assert.equal(e.atLeast, false);
  assert.equal(e.rows.length, 6); assert.equal(e.rows[0].bait, true);
  assert.equal(est([]).estimateChaos, null); assert.equal(est([]).sure, 'none');
});
test('PRICE-2 close copies set the price; a wider search speaks through the items most like this one and says "can be worth more"', () => {
  const e = est([L(100), L(110), L(120), L(5, { step: 'C', sim: 0.6 }), L(6, { step: 'C', sim: 0.6 })], { step: 'C' }); assert.equal(e.estimateChaos, 110); assert.equal(e.atLeast, false);
  const w = est([L(90, { sim: 0.95 }), L(20, { step: 'B', sim: 0.5 }), L(60, { step: 'B', sim: 0.85 }), L(70, { step: 'B', sim: 0.85 }), L(80, { step: 'B', sim: 0.8 })], { step: 'B' });
  assert.equal(w.lowChaos, 60); assert.equal(w.atLeast, true); assert.equal(w.sure, 'mid');
  const old = Date.now() - 20 * 86400000; const o = est([L(1, { indexed: new Date(old).toISOString() }), L(30), L(31), L(33)]); assert.equal(o.staleDropped, 1); assert.equal(o.lowChaos, 30);
});
/** Fake local service: answers searches from a queue of { total, listings } or { error }. */
function fake(answers) {
  const log = [];
  const fetchFn = async (url, init) => {
    const ok = j => ({ ok: true, status: 200, json: async () => j });
    if (/stats$/.test(url)) return ok(STATS); if (/static$/.test(url)) return ok({ result: [] }); if (/leagues$/.test(url)) return ok({ result: [{ id: 'L', realm: 'poe2' }] });
    const body = JSON.parse(init.body); log.push(body); const a = answers.length > 1 ? answers.shift() : answers[0];
    if (a.error) return { ok: false, status: a.code || 502, json: async () => ({ error: 'upstream', status: a.error, message: a.message, retryAfter: 9 }) };
    return ok({ total: a.total, url: 'u' + log.length, listings: a.listings || [] });
  };
  return { log, cl: PC.createClient({ token: 't', fetch: fetchFn }) };
}
test('CLIENT-1 enough found at once → one search; the answer is remembered per item', async () => {
  const f = fake([{ total: 9, listings: [L(5)] }]), it = AMULET();
  const r = await f.cl.price(it, { fingerprint: 'a' }); await f.cl.price(it, { fingerprint: 'a' });
  assert.equal(f.log.length, 1); assert.equal(r.step, 'A'); assert.equal(f.log[0].fetch, 20);
});
test('CLIENT-2 little found → wider, at most three searches; earlier finds stay and are not doubled', async () => {
  const f = fake([{ total: 1, listings: [L(50, { id: '1' })] }, { total: 2, listings: [L(20, { id: '2' }), L(50, { id: '1' })] }, { total: 3, listings: [L(10, { id: '3' })] }]), steps = [];
  const r = await f.cl.price(AMULET(), { fingerprint: 'b', onStep: s => steps.push(s) });
  assert.equal(f.log.length, 3); assert.deepEqual(steps, ['A', 'B', 'C']); assert.deepEqual(r.listings.map(l => [l.id, l.step]), [['1', 'A'], ['2', 'B'], ['3', 'C']]);
  const one = fake([{ total: 0 }]); await one.cl.price(AMULET(), { fingerprint: 'c', maxSteps: 1 }); assert.equal(one.log.length, 1);
});
test('CLIENT-3 rate limit in a wider search keeps what is found; in the first one it is reported with the manual search link', async () => {
  const f = fake([{ total: 1, listings: [L(50, { id: '1' })] }, { error: 429, code: 429 }]); const r = await f.cl.price(AMULET(), { fingerprint: 'd' });
  assert.equal(r.partial, 'rate_limited'); assert.equal(r.listings.length, 1); assert.equal(r.step, 'A');
  await assert.rejects(fake([{ error: 429, code: 429 }]).cl.price(AMULET(), { fingerprint: 'e' }), e => e.code === 'rate_limited' && /\?q=/.test(e.searchUrl));
});
test('CLIENT-4 a refused part is dropped once and remembered; an outage is not retried', async () => {
  const f = fake([{ error: 400, message: 'Unknown filter category' }, { total: 9, listings: [L(5)] }]);
  await f.cl.price(AMULET(), { fingerprint: 'f' }); assert.equal(f.log.length, 2); assert.equal(f.log[1].query.query.type, 'Gold Amulet');
  await f.cl.price(RING(), { fingerprint: 'g' }); assert.equal(f.log.length, 3); assert.equal(f.log[2].query.query.type, 'Sapphire Ring');
  const p = fake([{ error: 400, message: 'Query is too complex' }, { total: 9 }]); await p.cl.price(RING(), { fingerprint: 'h' }); assert.ok(!p.log[1].query.query.stats.some(g => g.type === 'weight')); assert.ok(p.log[1].query.query.filters.type_filters.filters.category);
  const d = fake([{ error: 503, message: 'Service Unavailable' }]); await assert.rejects(d.cl.price(AMULET(), { fingerprint: 'i' })); assert.equal(d.log.length, 1);
});
test('CLIENT-6 the site keeps refusing the new query → the 7.2 search answers; own conditions and Uniques report the refusal', async () => {
  const no = { error: 400, message: 'Invalid query' }, f = fake([no, no, no, { total: 9, listings: [L(5), L(6), L(7)] }]);
  const r = await f.cl.price(AMULET(), { fingerprint: 'k' }), last = f.log[f.log.length - 1].query.query;
  assert.equal(last.type, 'Gold Amulet'); assert.equal(r.listings.length, 3); const e = est(r.listings, r); assert.equal(e.estimateChaos, 6); assert.equal(e.atLeast, false);
  await assert.rejects(fake([no]).cl.price(AMULET(), { fingerprint: 'l', custom: { conds: {} } }), x => x.refused === true);
});
test('CLIENT-5 the player\'s own conditions: exactly these, one search, no widening', async () => {
  const f = fake([{ total: 0 }]);
  const conds = { 'explicit.melee': { on: true, min: 3 }, 'explicit.spirit': { on: false, min: null }, 'pseudo.pseudo_total_life': { on: false }, 'explicit.crit': { on: false }, 'pseudo.pseudo_total_elemental_resistance': { on: true, min: 10 }, 'pseudo.pseudo_total_dexterity': { on: true, min: 25 } };
  const r = await f.cl.price(AMULET(), { fingerprint: 'j', custom: { conds, exactBase: true } });
  assert.equal(f.log.length, 1); const q = f.log[0].query.query; assert.equal(q.type, 'Gold Amulet');
  assert.deepEqual(Object.fromEntries(q.stats[0].filters.map(x => [x.id, x.value.min])), { 'explicit.melee': 3, 'pseudo.pseudo_total_elemental_resistance': 10, 'pseudo.pseudo_total_dexterity': 25 }); assert.ok(r.custom);
});
(async () => { for (const [n, fn] of queue) { try { await fn(); passed++; console.log('PASS ' + n); } catch (e) { failed++; console.log('FAIL ' + n + '\n     ' + String(e.message).split('\n').slice(0, 6).join('\n     ')); } } console.log('\n' + passed + '/' + (passed + failed) + ' v7.3 checks passed'); process.exit(failed ? 1 : 0); })();
