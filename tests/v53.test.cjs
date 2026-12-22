// 5.3.0 — final socket step (Artificer's Orb + Greater Iron Rune) and trade price check (logic only; the network part is
// covered by windows/internal/service/trade_test.go). Runs with built-in data and with the imported snapshot:
//   node tests/v53.test.cjs   ·   PCL_SNAPSHOT=./src/data-snapshot.js node tests/v53.test.cjs
const assert = require('node:assert/strict');
const path = require('node:path');
globalThis.PCL = {};
if (process.env.PCL_SNAPSHOT) require(path.resolve(process.env.PCL_SNAPSHOT));
for (const m of ['i18n-dict.js', 'i18n.js', 'data-icons.js', 'data.js', 'knowledge.js', 'parser.js', 'state.js', 'catalyst.js', 'emulator.js', 'calc.js', 'omens.js', 'quality.js', 'validator.js', 'engine.js', 'advisor.js', 'prices.js', 'pricecheck.js'])
  require(path.join(__dirname, '..', 'src', m));
const { Parser, Engine, Advisor, Data, Prices, PriceCheck: PC, Knowledge: K } = globalThis.PCL;
let passed = 0, failed = 0;
const test = async (name, fn) => { try { await fn(); passed++; console.log('PASS ' + name); } catch (e) { failed++; console.log('FAIL ' + name + '\n     ' + String(e.message).split('\n').slice(0, 4).join('\n     ')); } };
const imported = !!process.env.PCL_SNAPSHOT;
const item = (cls, base, mods, extra) => Parser.parse('Item Class: ' + cls + '\nRarity: Rare\nTest Item\n' + base + '\n--------\n' + (extra || '') + 'Item Level: 81\n--------\n' + mods.join('\n'));
const BODY = ['+125(115-129) to maximum Life', '+37(36-40)% to Cold Resistance'];
const runeOf = an => { const p = an.strategies && an.strategies[an.recommended]; return p ? p.steps.find(s => s.kind === 'rune') : null; };

(async () => {
  await test('V53-RUNE-1 armour without sockets: Artificer\'s Orb + Greater Iron Rune is the last step, never mandatory', () => {
    const an = Engine.evaluate(item('Body Armours', 'Rusted Cuirass', BODY));
    const p = an.strategies[an.recommended], r = runeOf(an);
    assert.ok(r, 'rune step'); assert.equal(p.steps[p.steps.length - 1], r);
    assert.deepEqual(r.components.map(c => c.id), ['artificer_s_orb', 'greater_iron_rune']);
    assert.ok(r.optional && r.finishing && r.needsSocket);
    assert.match(r.effect, /18% increased Armour, Evasion and Energy Shield/);
    for (const k of ['safe', 'optimal', 'high']) assert.ok(an.strategies[k].steps.some(s => s.kind === 'rune'), k);
    // 6.2.0 (user report): a body armour has two sockets, so the step adds and fills both
    assert.deepEqual(r.components.map(c => c.qty), [2, 2]);
    assert.match(Advisor.describeStep(r, an).title, /2 × Artificer's Orb \+ 2 × Greater Iron Rune/);
  });
  await test('V53-RUNE-2 free socket: rune only; filled socket: no step', () => {
    const free = runeOf(Engine.evaluate(item('Body Armours', 'Rusted Cuirass', BODY, 'Sockets: S S \n--------\n')));
    assert.deepEqual(free.components.map(c => c.id), ['greater_iron_rune']); assert.equal(free.needsSocket, false); assert.equal(free.components[0].qty, 2);
    const one = runeOf(Engine.evaluate(item('Body Armours', 'Rusted Cuirass', BODY, 'Sockets: S \n--------\n')));
    assert.deepEqual(one.components.map(c => c.id + c.qty), ['artificer_s_orb1', 'greater_iron_rune2']);
    const full = Engine.evaluate(item('Body Armours', 'Rusted Cuirass', ['36% increased Armour, Evasion and Energy Shield (rune)', '--------'].concat(BODY), 'Sockets: S S \n--------\n')); // two equal runes = one line
    assert.equal(runeOf(full), undefined);
  });
  await test('V53-RUNE-3 weapons and casters get their own effect; rings, amulets, belts, sceptres, quivers get none', () => {
    const wand = runeOf(Engine.evaluate(item('Wands', imported ? 'Withered Wand' : 'Withered Wand', ['+3 to Level of all Spell Skills'])));
    assert.ok(wand); assert.match(wand.effect, /50% increased Spell Damage/);
    assert.equal(Data.RUNE_FINISH.groupFor('Two Hand Swords').effect, '18% increased Physical Damage');
    assert.equal(Data.RUNE_FINISH.groupFor('Crossbows').key, 'martial');
    assert.equal(Data.RUNE_FINISH.groupFor('Foci').key, 'armour');
    for (const c of ['Rings', 'Amulets', 'Belts', 'Sceptres', 'Quivers', 'Jewels']) assert.equal(Data.RUNE_FINISH.groupFor(c), null, c);
    assert.equal(runeOf(Engine.evaluate(item('Rings', imported ? 'Breach Ring' : 'Iron Ring', ['+80 to maximum Life']))), undefined);
  });
  await test('V53-RUNE-4 rule evidence + corrupted item gets no socket step', () => {
    const r = K.rule('socket.iron_rune_finish'); assert.equal(r.status, 'VERIFIED_DATA');
    const st = { steps: [], final: {} };
    Engine.runeStep(Object.assign(item('Body Armours', 'Rusted Cuirass', BODY), { flags: { corrupted: true } }), st);
    assert.equal(st.steps.length, 0);
    const sk = Data.RUNE_FINISH.sockets({ sockets: 'S S', runeMods: ['x'] }); assert.deepEqual(sk, { total: 2, filled: 1, free: 1 });
  });

  // ---------------------------------------------------------------- price check
  const STATS = { result: [
    { id: 'pseudo', label: 'Pseudo', entries: [{ id: 'pseudo.pseudo_total_life', text: '+# total maximum Life' }] },
    { id: 'explicit', label: 'Explicit', entries: [
      { id: 'explicit.stat_life', text: '+# to maximum Life' }, { id: 'explicit.stat_cold', text: '+#% to Cold Resistance' },
      { id: 'explicit.stat_armour_g', text: '+# to Armour' }, { id: 'explicit.stat_armour_l', text: '+# to Armour (Local)' },
      { id: 'explicit.stat_phys_l', text: 'Adds # to # Physical Damage (Local)' }, { id: 'explicit.stat_spell', text: '+# to Level of all Spell Skills' }] },
    { id: 'fractured', label: 'Fractured', entries: [{ id: 'fractured.stat_cold', text: '+#% to Cold Resistance' }] },
    { id: 'rune', label: 'Augment', entries: [{ id: 'rune.stat_x', text: '#% increased Armour, Evasion and Energy Shield' }] }] };
  const idx = PC.statIndex(STATS);

  await test('V53-PC-1 mods → trade filters: 90% minimums, fractured / Local preference, implicits and runes ignored', () => {
    const it = item('Body Armours', 'Rusted Cuirass', ['18% increased Armour, Evasion and Energy Shield (rune)', '--------', '+125(115-129) to maximum Life', '+37(36-40)% to Cold Resistance (fractured)', '+60 to Armour', 'Something Unknown 5']);
    const q = PC.buildQuery(it, idx);
    const by = Object.fromEntries(q.used.map(u => [u.id, u.min]));
    // 5.8.0: life and resistances are Weighted Sum buckets over every stat variant
    const W = q.query.query.stats.filter(g => g.type === 'weight');
    const life = q.buckets.find(b => b.id === 'life'), res = q.buckets.find(b => b.id === 'res_ele');
    assert.equal(life.min, 112); assert.equal(res.min, 33);
    assert.ok(W.some(g => g.value.min === 33 && g.filters.some(f => f.id === 'explicit.stat_cold')), 'resist sum by the explicit id (it also matches fractured mods on the site)');
    assert.equal(by['explicit.stat_armour_l'], 54, 'Local variant on armour');
    assert.deepEqual(q.skipped, ['Something Unknown 5']);
    assert.ok(!q.used.some(u => /^rune\./.test(u.id)));
    assert.equal(q.query.query.type, 'Rusted Cuirass');
    assert.equal(q.query.query.stats[0].type, 'and');
    assert.deepEqual(q.query.sort, { price: 'asc' });
    const rel = PC.buildQuery(it, idx, { relaxed: true });
    assert.equal(rel.used.length, q.used.length, 'relaxed keeps every stat');
    assert.equal(rel.buckets.find(b => b.id === 'life').min, 100, 'relaxed: 80 %');
  });
  await test('V53-PC-2 "Adds # to #" uses the average; small integers (skill levels) stay exact', () => {
    assert.equal(PC.normText('Adds 10(9-11) to 20 Physical Damage'), 'adds # to # physical damage');
    const w = item('Two Hand Swords', 'Corroded Blade', ['Adds 10 to 20 Physical Damage']);
    assert.equal(PC.buildQuery(w, idx).used[0].min, 13);
    assert.equal(PC.buildQuery(w, idx).used[0].id, 'explicit.stat_phys_l');
    const wd = item('Wands', 'Withered Wand', ['+3 to Level of all Spell Skills']);
    assert.equal(PC.buildQuery(wd, idx).used[0].min, 3);
  });
  await test('V53-PC-3 summary: Chaos / Divine through the league book; unknown currency is never 0', () => {
    const set = Prices.parseOverview({ core: { primary: 'chaos', rates: {} }, lines: [{ id: 'divine', primaryValue: 100 }, { id: 'exalted', primaryValue: 0.5 }], items: [{ id: 'divine', name: 'Divine Orb' }, { id: 'exalted', name: 'Exalted Orb' }] }, { league: 'L', type: 'Currency', fetchedAt: new Date().toISOString() });
    const book = Prices.createBook('L', { Currency: set });
    const s = PC.summarize([{ amount: 2, currency: 'divine' }, { amount: 300, currency: 'exalted' }, { amount: 3, currency: 'divine' }, { amount: 9, currency: 'weird' }], book, PC.CURRENCY_FALLBACK);
    if (book.chaosPerDivine) {
      assert.equal(s.converted, 3); assert.equal(s.lowChaos, 150); assert.equal(s.estimateChaos, 200); assert.equal(s.estimateDivine, 2);
      assert.deepEqual(s.unconverted, { weird: [9] });
    } else assert.ok(s.estimateChaos === null || s.estimateChaos > 0);
    const none = PC.summarize([{ amount: 5, currency: 'exalted' }], null, PC.CURRENCY_FALLBACK);
    assert.equal(none.estimateChaos, null); assert.equal(none.estimateRaw.currency, 'Exalted Orb'); assert.equal(none.estimateRaw.amount, 5);
    assert.equal(PC.summarize([], book).estimateChaos, null);
  });
  await test('V53-PC-4 finished = Rare, all slots used, no mandatory step (final socket step allowed)', () => {
    const six = ['+125 to maximum Life', '+60 to Armour', '20% increased Armour', '+37% to Cold Resistance', '+30% to Fire Resistance', '+25% to Lightning Resistance'];
    const an = { item: { rarity: 'Rare', mods: [] }, capacity: { prefixes: 3, suffixes: 3, maxPrefixes: 3, maxSuffixes: 3 }, recommended: 'optimal', strategies: { optimal: { steps: [{ kind: 'rune', optional: true, finishing: true }] } } };
    assert.equal(PC.isFinished(an), true);
    assert.equal(PC.isFinished(Object.assign({}, an, { strategies: { optimal: { steps: [{ kind: 'exalt' }] } } })), false);
    assert.equal(PC.isFinished(Object.assign({}, an, { capacity: { prefixes: 2, suffixes: 3, maxPrefixes: 3, maxSuffixes: 3 } })), false);
    assert.equal(PC.isFinished(Object.assign({}, an, { item: { rarity: 'Magic', mods: [] } })), false);
    const real = Engine.evaluate(item('Body Armours', 'Rusted Cuirass', six));
    assert.equal(typeof PC.isFinished(real), 'boolean');
  });
  await test('V53-PC-5 client: stats → league → search; nothing strict → one relaxed search; errors are not memoised', async () => {
    const calls = [];
    let totalFirst = 0;
    const fake = async (url, init) => {
      calls.push(url + (init && init.body ? ' ' + init.body : ''));
      const ok = j => ({ ok: true, status: 200, json: async () => j });
      if (url.endsWith('/api/trade/stats')) return ok(STATS);
      if (url.endsWith('/api/trade/static')) return ok({ result: [{ id: 'Currency', entries: [{ id: 'divine', text: 'Divine Orb' }] }] });
      if (url.endsWith('/api/trade/leagues')) return ok({ result: [{ id: 'Fate of the Vaal', realm: 'poe2', text: 'Fate of the Vaal' }, { id: 'Standard', realm: 'poe2', text: 'Standard' }] });
      if (url.endsWith('/api/trade/price')) { const b = JSON.parse(init.body); const relaxed = JSON.stringify(b.query.query.stats).includes('"min":100'); // life at 80 % (pseudo total or Weighted Sum)
        return ok(relaxed ? { total: 7, url: 'https://www.pathofexile.com/trade2/search/poe2/x/Q', listings: [{ amount: 1, currency: 'divine' }] } : { total: totalFirst, listings: [] }); }
      return { ok: false, status: 404, json: async () => ({}) };
    };
    const cl = PC.createClient({ token: 't', base: 'http://127.0.0.1:1', fetch: fake });
    const it = item('Body Armours', 'Rusted Cuirass', ['+125 to maximum Life', '+37% to Cold Resistance', '+60 to Armour']);
    const r = await cl.check(it, { fingerprint: 'fp1', ninjaLeague: 'Fate of the Vaal' });
    assert.equal(r.league, 'Fate of the Vaal'); assert.equal(r.relaxed, true); assert.equal(r.total, 7);
    assert.equal(calls.filter(c => c.includes('/api/trade/price')).length, 2);
    const again = await cl.check(it, { fingerprint: 'fp1', ninjaLeague: 'Fate of the Vaal' });
    assert.equal(again, r); assert.equal(calls.filter(c => c.includes('/api/trade/price')).length, 2, 'memoised per item');
    const bad = PC.createClient({ token: 't', fetch: async () => ({ ok: false, status: 429, json: async () => ({ error: 'rate_limited', retryAfter: 30 }) }) });
    await assert.rejects(bad.check(it, { fingerprint: 'fp2' }), e => e.code === 'rate_limited' && e.retryAfter === 30);
    const web = PC.createClient({});
    assert.equal(web.available, false);
    await assert.rejects(web.check(it, { fingerprint: 'x' }), e => e.code === 'no-service');
  });
  await test('V53-PC-6 league: same name as the poe.ninja league, else the first PoE 2 trade league', () => {
    const L = { result: [{ id: 'A', realm: 'poe2', text: 'A' }, { id: 'B', realm: 'poe2', text: 'B' }, { id: 'X', realm: 'pc', text: 'X' }] };
    assert.equal(PC.chooseLeague(L, 'b'), 'B'); assert.equal(PC.chooseLeague(L, 'X'), 'A'); assert.equal(PC.chooseLeague({ result: [] }, 'A'), null);
  });
  await test('V53-PC-7 status "securable" first; a refused status retries once with "online"; errors carry a link to the same search', async () => {
    const bodies = [];
    const ok = j => ({ ok: true, status: 200, json: async () => j });
    const mk = refuse => async (url, init) => {
      if (url.endsWith('/api/trade/stats')) return ok(STATS);
      if (url.endsWith('/api/trade/static')) return ok({ result: [] });
      if (url.endsWith('/api/trade/leagues')) return ok({ result: [{ id: 'Conquerors of Wraeclast', realm: 'poe2', text: 'Conquerors of Wraeclast' }] });
      const b = JSON.parse(init.body); bodies.push(b.query.query.status.option);
      if (refuse && b.query.query.status.option === 'securable') return { ok: false, status: 502, json: async () => ({ error: 'upstream', status: 400, message: 'Unknown status option' }) };
      if (refuse === 'always') return { ok: false, status: 502, json: async () => ({ error: 'upstream', status: 200, message: 'unexpected search response: {"x":1}' }) };
      return ok({ total: 2, url: 'u', listings: [{ amount: 1, currency: 'divine' }] });
    };
    const it = item('Body Armours', 'Rusted Cuirass', ['+125 to maximum Life', '+37% to Cold Resistance']);
    const r = await PC.createClient({ token: 't', fetch: mk(false) }).check(it, { fingerprint: 'a', ninjaLeague: 'Conquerors of Wraeclast' });
    assert.deepEqual(bodies, ['securable']); assert.match(r.searchUrl, /^https:\/\/www\.pathofexile\.com\/trade2\/search\/poe2\/Conquerors%20of%20Wraeclast\?q=/);
    bodies.length = 0;
    await PC.createClient({ token: 't', fetch: mk(true) }).check(it, { fingerprint: 'b' });
    assert.deepEqual(bodies, ['securable', 'online']);
    await assert.rejects(PC.createClient({ token: 't', fetch: mk('always') }).check(it, { fingerprint: 'c' }), e => /unexpected search response/.test(e.message) && /\?q=/.test(e.searchUrl));
    const q = JSON.parse(decodeURIComponent(r.searchUrl.split('?q=')[1]));
    assert.equal(q.query.type, 'Rusted Cuirass'); assert.ok(JSON.stringify(q.query.stats).includes('pseudo.pseudo_total_life') && JSON.stringify(q.query.stats).includes('stat_cold'), 'life (pseudo total) + cold (sum)');
  });
  console.log('\n' + passed + '/' + (passed + failed) + ' v5.3 checks passed');
  process.exit(failed ? 1 : 0);
})();
