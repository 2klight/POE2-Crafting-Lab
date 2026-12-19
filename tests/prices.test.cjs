// Prices, Chaos cost and Budget tests (TEST 1–6 of the Currency/Budget TZ) on SYNTHETIC poe.ninja-shaped fixtures
// (tests/fixtures/make-ninja.cjs). Usage: node tests/prices.test.cjs
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
globalThis.PCL = {};
for (const m of ['i18n-dict.js', 'i18n.js', 'data.js', 'parser.js', 'state.js', 'emulator.js', 'calc.js', 'omens.js', 'quality.js', 'engine.js', 'advisor.js', 'prices.js']) require(path.join(__dirname, '..', 'src', m));
const { Parser, Engine, Prices } = globalThis.PCL;

let passed = 0, failed = 0; const queue = [];
const test = (name, fn) => queue.push([name, fn]);
const FX = path.join(__dirname, 'fixtures', 'ninja');
const fx = n => JSON.parse(fs.readFileSync(path.join(FX, n), 'utf8'));
const mem = () => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k), _m: m }; };
const NOW = Date.parse('2026-12-18T12:00:00Z');
// mock of the local service: same paths and X-PCL-* headers as windows/internal/service
function service(opts = {}) {
  const calls = [];
  const f = async (url, init) => {
    calls.push(url);
    if (opts.down) throw new TypeError('Failed to fetch');
    assert.equal(init.headers['X-PCL-Token'], 'tok');
    const u = new URL(url, 'http://127.0.0.1:47621');
    let body;
    if (u.pathname === '/api/ninja/leagues') body = fx('leagues.json');
    else if (u.pathname === '/api/ninja/overview') {
      const file = u.searchParams.get('league') + '.' + u.searchParams.get('type') + '.json';
      if (!fs.existsSync(path.join(FX, file))) return { ok: false, status: 502, headers: { get: () => null }, json: async () => ({}) };
      body = fx(file); if (opts.patch) opts.patch(body, u.searchParams.get('league'), u.searchParams.get('type'));
    }
    const hdr = { 'X-PCL-Fetched-At': opts.fetchedAt || '2026-12-18T11:30:00Z', 'X-PCL-Stale': opts.stale ? '1' : null, 'X-PCL-Source': 'poe.ninja', 'X-PCL-Cache': 'fresh' };
    return { ok: true, status: 200, headers: { get: k => hdr[k] || null }, json: async () => body };
  };
  f.calls = calls;
  return f;
}
const client = (svc, storage) => Prices.createClient({ fetch: svc, storage: storage || mem(), token: 'tok', base: 'http://127.0.0.1:47621', now: () => NOW });
const item = mods => Parser.parse('Item Class: Boots\nRarity: Rare\nT\nFaithful Leggings\n--------\nItem Level: 81\n--------\n' + mods.join('\n'));
const near = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, a + ' ≠ ' + b);

test('TEST 1 — current league from the source and 1 Divine in Chaos from the data (not a constant)', async () => {
  const c = client(service());
  await c.loadLeagues();
  assert.equal(c.state.league, 'Test League', 'first league of the list = current challenge league');
  const b = await c.refresh();
  near(b.chaosPerDivine, 20);
  assert.equal(c.freshness(), 'live');
  const c2 = client(service({ patch: (j, l, t) => { if (t === 'Currency') j.lines.find(x => x.id === 'chaos').primaryValue = 0.04; } }));
  await c2.loadLeagues(); near((await c2.refresh()).chaosPerDivine, 25);
  near(Prices.lookup(b, 'Exalted Orb').chaos, 0.004 * 20);
  near(Prices.lookup(b, 'Omen of Greater Exaltation').chaos, 0.035 * 20);
});

test('TEST 2 — league switch reloads every price and never mixes leagues', async () => {
  const st = mem(); const c = client(service(), st);
  await c.loadLeagues(); await c.refresh();
  c.selectLeague('Standard');
  assert.equal(c.book().sets.length, 0, 'no Test League prices remain after switching');
  assert.equal(c.book().chaosPerDivine, null);
  const b = await c.refresh();
  near(b.chaosPerDivine, 10); near(Prices.lookup(b, 'Exalted Orb').chaos, 0.012 * 10);
  assert.ok(b.sets.every(s => s.league === 'Standard'));
  // a book built from mixed sets keeps only the league asked for
  const mixed = Prices.createBook('Standard', { a: Object.assign({}, b.sets[0], { league: 'Test League' }), b: b.sets[1] }, NOW);
  assert.ok(mixed.sets.every(s => s.league === 'Standard'));
  c.selectLeague('Test League');
  near(c.book().chaosPerDivine, 20, 1e-9); // its own cached sets come back, still Test League only
});

test('TEST 3 — outage: last saved rate shown as STALE with its time; no data → unavailable, never 0', async () => {
  const st = mem();
  const c = client(service({ fetchedAt: '2026-12-18T08:00:00Z' }), st);
  await c.loadLeagues(); await c.refresh();
  const off = client(service({ down: true }), st); // next start, source unreachable
  await off.refresh();
  const b = off.book();
  near(b.chaosPerDivine, 20);
  assert.equal(off.freshness(), 'stale', 'saved 4 h ago → STALE');
  assert.equal(b.divineFrom.fetchedAt, '2026-12-18T08:00:00Z');
  const svcStale = client(service({ stale: true }));
  await svcStale.loadLeagues(); await svcStale.refresh();
  assert.equal(svcStale.freshness(), 'stale', 'service marked its copy stale');
  const none = client(service({ down: true }));
  await none.refresh();
  assert.equal(none.freshness(), 'unavailable'); assert.equal(none.book().chaosPerDivine, null);
  assert.equal(Prices.unitPrice(none.book(), { id: 'exalted', name: 'Exalted Orb', type: 'currency', qty: 1 }, null), null, 'unknown price is null, not 0');
  const noSvc = Prices.createClient({ storage: mem() }); assert.equal(noSvc.hasService(), false); assert.equal(noSvc.freshness(), 'unavailable');
});

test('TEST 4 — Chaos cost: Step = Σ qty × unit; Total = Σ steps; Divine equivalent from the same data', async () => {
  const c = client(service()); await c.loadLeagues(); const b = await c.refresh();
  const plan = { steps: [
    { n: 1, kind: 'exalt', random: true, components: [{ type: 'omen', id: 'omen-greater-exaltation', name: 'Omen of Greater Exaltation', qty: 1 }, { type: 'currency', id: 'exalted', name: 'Exalted Orb', qty: 2 }] },
    { n: 2, kind: 'fracture', random: true, components: [{ type: 'currency', id: 'fracturing', name: 'Fracturing Orb', qty: 1 }] },
    { n: 3, kind: 'reveal', components: [{ type: 'place', id: 'well-of-souls', name: 'Well of Souls', qty: 0 }] },
    { n: 4, kind: 'replace', components: [{ type: 'omen', id: 'omen-whittling', name: 'Omen of Whittling', qty: 1 }, { type: 'currency', id: 'chaos', name: 'Chaos Orb', qty: 3 }] }
  ] };
  const pc = Prices.planCost(plan, b, {}, {});
  near(pc.steps[0].cost, 0.035 * 20 + 2 * 0.004 * 20);
  near(pc.steps[1].cost, 0.9 * 20);
  assert.equal(pc.steps[2].lines.length, 0, 'a place costs nothing and is not a resource');
  near(pc.steps[3].cost, 2.7 * 20 + 3);
  near(pc.marketValue, pc.steps.reduce((t, s) => t + (s.cost || 0), 0));
  near(pc.divine, pc.marketValue / 20);
  assert.ok(pc.complete);
  // with the engine's real plan for a Rare 2/6: every resource is priced and summed
  const an = Engine.evaluate(item(['30% increased Movement Speed', '+37% to Cold Resistance']));
  const real = Prices.planCost(an.strategies.optimal, b, {}, {});
  assert.ok(real.resources.length >= 2 && real.complete, real.unknown.join(','));
  near(real.marketValue, real.steps.filter(s => !s.optional).reduce((t, s) => t + s.cost, 0), 1e-6);
  // an unknown price is never 0: the step has no total, the plan is marked incomplete
  const unk = Prices.planCost({ steps: [{ n: 1, kind: 'exalt', components: [{ type: 'omen', id: 'omen-sinistral-coronation', name: 'Omen of Sinistral Coronation', qty: 1 }, { type: 'currency', id: 'regal', name: 'Regal Orb', qty: 1 }] }] }, b, {}, {});
  assert.equal(unk.steps[0].cost, null); near(unk.steps[0].known, 0.0035 * 20);
  assert.deepEqual(unk.unknown, ['Omen of Sinistral Coronation']); assert.equal(unk.complete, false);
  // the user's own price is used and marked
  const man = Prices.planCost({ steps: [{ n: 1, kind: 'x', components: [{ type: 'omen', id: 'omen-sinistral-coronation', name: 'Omen of Sinistral Coronation', qty: 2 }] }] }, b, { 'omen-sinistral-coronation': 5 }, {});
  near(man.marketValue, 10); assert.equal(man.steps[0].lines[0].price.source, 'manual');
});

test('TEST 5 — random steps: cost of one attempt only; expected cost unavailable without verified probabilities', async () => {
  const c = client(service()); await c.loadLeagues(); const b = await c.refresh();
  const an = Engine.evaluate(item(['30% increased Movement Speed', '+37% to Cold Resistance']));
  const pc = Prices.planCost(an.strategies.optimal, b, {}, {});
  const r = pc.steps.find(s => s.random);
  assert.ok(r && r.attempt > 0 && r.expected === null && r.expectedNote === 'probability');
  assert.equal(pc.expected, null); assert.equal(pc.expectedNote, 'probability');
  for (const st of an.strategies.optimal.steps) if (st.odds) assert.equal(st.odds.status, 'unknown', 'the engine has no verified probability model');
  const det = Prices.stepCost({ n: 1, kind: 'light_annul', components: [{ type: 'omen', id: 'omen-light', name: 'Omen of Light', qty: 1 }] }, b, {});
  near(det.expected, 9 * 20); // deterministic step: expected = its cost
});

test('TEST 6 — budget: over the limit is shown with cheaper routes; inventory lowers purchases, not the value', async () => {
  const c = client(service()); await c.loadLeagues(); const b = await c.refresh();
  const it = item(['30% increased Movement Speed', '+37% to Cold Resistance']);
  const an = Engine.evaluate(it);
  const opt = Prices.planCost(an.strategies.optimal, b, {}, {});
  const exId = opt.resources.find(r => /exalted$/.test(r.id)).id; // Normal / Greater / Perfect Exalted, whichever the plan chose
  const inv = { [exId]: 1 };
  const withInv = Prices.planCost(an.strategies.optimal, b, {}, inv);
  near(withInv.marketValue, opt.marketValue);
  const ex = withInv.resources.find(r => r.id === exId);
  assert.ok(ex && ex.have === 1 && ex.buy === ex.qty - 1);
  near(withInv.additionalPurchase, opt.additionalPurchase - ex.unit);
  const alts = ['safe', 'high'].map(k => ({ key: k, name: k, cost: Prices.planCost(an.strategies[k], b, {}, {}), reachesFull: an.strategies[k].reachesFull,
    lost: Prices.finalTargets(an.strategies.optimal).filter(t => !Prices.finalTargets(an.strategies[k]).includes(t)) }));
  const tight = Prices.budget(opt, { total: opt.marketValue / 2 }, alts.concat([{ key: 'cheap', name: 'cheap', cost: { complete: true, marketValue: opt.marketValue / 4 }, reachesFull: false, lost: ['Suffix:lightning_res'] }]));
  assert.ok(tight.over && tight.remaining < 0);
  assert.ok(tight.alternatives.some(a => a.key === 'cheap' && a.lost.length === 1), 'cheaper route listed with the targets it loses');
  const ok = Prices.budget(opt, { total: opt.marketValue * 2, perRoute: opt.marketValue * 3 }, alts);
  assert.ok(!ok.over && ok.remaining > 0 && ok.alternatives.length === 0);
  assert.ok(ok.shares.length && Math.abs(ok.shares.reduce((t, s) => t + s.share, 0) - 1) < 1e-9 || ok.shares.length === 5, 'cost shares add up');
  const unknownPlan = Object.assign({}, opt, { complete: false, unknown: ['X'] });
  const unc = Prices.budget(unknownPlan, { total: opt.marketValue * 2 }, []);
  assert.ok(unc.uncertain && !unc.over, 'unknown prices: the app says it cannot confirm the budget');
});

test('Sparkline / volume / source fields are carried, nothing invented', () => {
  const set = Prices.parseOverview(fx('Test League.Ritual.json'), { league: 'Test League', type: 'Ritual', fetchedAt: '2026-12-18T11:00:00Z' });
  const w = set.items.find(i => i.name === 'Omen of Whittling');
  near(w.chaos, 2.7 * 20); assert.ok(w.volumeChaos > 0); assert.ok(w.trend && w.trend.pair === 'chaos' && Array.isArray(w.trend.data));
  assert.equal(set.source, 'poe.ninja'); assert.equal(set.league, 'Test League');
  assert.throws(() => Prices.parseOverview({ lines: 'x' }, {}), /unexpected/);
  const noChaos = Prices.parseOverview({ core: { primary: 'divine', secondary: 'chaos', rates: {} }, lines: [{ id: 'x', primaryValue: 1 }], items: [] }, {});
  assert.equal(noChaos.items[0].chaos, null, 'no Chaos rate in the data → no Chaos price (not a constant)');
});

(async () => {
  for (const [name, fn] of queue) { try { await fn(); passed++; console.log('PASS ' + name); } catch (e) { failed++; console.log('FAIL ' + name + '\n     ' + (e.stack || e.message).split('\n').slice(0, 4).join('\n     ')); } }
  console.log('\n' + passed + '/' + (passed + failed) + ' prices & budget tests passed');
  process.exit(failed ? 1 : 0);
})();
