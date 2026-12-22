/*
 * PoE2 Crafting Lab — market prices (poe.ninja Currency Exchange, through the app's local service) and crafting cost.
 *
 * Source: the documented public endpoints https://poe.ninja/docs/api
 *   GET /poe2/api/economy/leagues                                   → [{ id, name }], first = current challenge league
 *   GET /poe2/api/economy/exchange/current/overview?league=&type=   → { core: { primary, secondary, rates, items }, lines: [...], items: [...] }
 * lines[].primaryValue is the price in core.primary (divine); 1 Divine in Chaos is taken from the data, never hard-coded.
 * Every price set keeps its source, league, type and fetch time. Sets of different leagues are never mixed.
 * Unknown prices stay unknown (null) — never 0.
 */
(function (root) {
  'use strict';
  const PCL = root.PCL = root.PCL || {};
  const _T = s => (globalThis.PCL && globalThis.PCL.I18N ? globalThis.PCL.I18N.T(s) : s);

  // Types the docs list for PoE 2. The ones a crafting plan uses are loaded first; the rest on demand in the Monitor.
  const TYPES = ['Currency', 'Ritual', 'Essences', 'Abyss', 'Forgemarks', 'Fragments', 'SoulCores', 'Runes', 'Idols', 'UncutGems', 'LineageSupportGems', 'Expedition', 'Delirium', 'Breach', 'Verisium'];
  const CRAFT_TYPES = ['Currency', 'Ritual', 'Essences', 'Abyss', 'Forgemarks', 'Breach', 'Runes'];
  const TYPE_LABEL = { Ritual: 'Omens', Abyss: 'Abyssal Bones', Delirium: 'Liquid Emotions', Breach: 'Catalysts', LineageSupportGems: 'Lineage Gems', Forgemarks: 'Forgemarks & Bloodmarks', UncutGems: 'Uncut Gems', SoulCores: 'Soul Cores' };
  const STALE_AFTER_MS = 2 * 3600e3; // poe.ninja refreshes PoE 2 roughly hourly: two missed refreshes = stale
  const REFRESH_MS = 15 * 60e3;      // the page never asks more often; the service additionally caches 10 min per URL

  const normName = s => String(s || '').toLowerCase().replace(/[’'`]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
  const num = v => (typeof v === 'number' && isFinite(v) ? v : null);

  /** One overview response → a price set (all values converted to Chaos with the rate inside the same response). */
  function parseOverview(json, meta) {
    const m = meta || {};
    if (!json || typeof json !== 'object' || !Array.isArray(json.lines) || !json.core || typeof json.core.primary !== 'string') throw new Error('unexpected overview format');
    const core = json.core;
    const names = new Map();
    for (const it of [].concat(json.items || [], core.items || [])) if (it && it.id && !names.has(it.id)) names.set(it.id, it);
    const lineOf = id => json.lines.find(l => l && l.id === id);
    // Chaos per 1 primary unit: 1 when chaos is primary; else from the chaos line, else from core.rates.chaos.
    let chaosPerPrimary = null;
    if (core.primary === 'chaos') chaosPerPrimary = 1;
    else {
      const cl = lineOf('chaos');
      if (cl && num(cl.primaryValue) > 0) chaosPerPrimary = 1 / cl.primaryValue;
      else if (core.rates && num(core.rates.chaos) > 0) chaosPerPrimary = core.rates.chaos;
    }
    const items = [];
    for (const l of json.lines) {
      if (!l || !l.id) continue;
      const pv = num(l.primaryValue);
      const info = names.get(l.id) || {};
      const sp = l.sparkline && typeof l.sparkline === 'object' ? l.sparkline : null;
      items.push({
        id: l.id, name: info.name || l.id, image: info.image || null, category: info.category || m.type || null,
        primaryValue: pv, chaos: pv !== null && chaosPerPrimary ? pv * chaosPerPrimary : null,
        volumeChaos: num(l.volumePrimaryValue) !== null && chaosPerPrimary ? l.volumePrimaryValue * chaosPerPrimary : null,
        pair: l.maxVolumeCurrency || null, pairRate: num(l.maxVolumeRate),
        // poe.ninja sparkline: recent samples for the pair with the highest volume; shown as the source's own trend, labelled with that pair
        trend: sp && num(sp.totalChange) !== null ? { totalChange: sp.totalChange, data: Array.isArray(sp.data) ? sp.data.map(v => num(v)) : [], pair: l.maxVolumeCurrency || null } : null
      });
    }
    return {
      source: m.source || 'poe.ninja', league: m.league || null, type: m.type || null, fetchedAt: m.fetchedAt || null, stale: !!m.stale, cache: m.cache || null,
      primary: core.primary, secondary: core.secondary || null, chaosPerPrimary, items
    };
  }

  /** A book is the set of price sets of ONE league. */
  function createBook(league, sets, now) {
    const t = now || Date.now();
    const own = Object.values(sets || {}).filter(s => s && s.league === league);
    const byName = new Map(), byId = new Map();
    for (const s of own) for (const it of s.items) {
      const e = Object.assign({}, it, { type: s.type, fetchedAt: s.fetchedAt, source: s.source, league: s.league, stale: s.stale || (s.fetchedAt && t - Date.parse(s.fetchedAt) > STALE_AFTER_MS) });
      const k = normName(it.name);
      if (!byName.has(k) || s.type === 'Currency') byName.set(k, e);
      byId.set(it.id, e);
    }
    const cur = own.find(s => s.type === 'Currency');
    const div = cur && cur.items.find(i => i.id === 'divine');
    const times = own.map(s => s.fetchedAt).filter(Boolean).sort();
    return {
      league, sets: own, byName, byId,
      chaosPerDivine: div && div.chaos ? div.chaos : null,
      divineFrom: cur ? { source: cur.source, fetchedAt: cur.fetchedAt, stale: cur.stale || (cur.fetchedAt && t - Date.parse(cur.fetchedAt) > STALE_AFTER_MS) } : null,
      oldest: times[0] || null, newest: times[times.length - 1] || null,
      stale: own.some(s => s.stale || (s.fetchedAt && t - Date.parse(s.fetchedAt) > STALE_AFTER_MS))
    };
  }

  function lookup(book, name) { return book ? book.byName.get(normName(name)) || null : null; }

  /** Name of one plan component (currency / omen / essence / bone / forge material). */
  function componentName(c) { return c && (c.name || c.id); }

  /** Unit price in Chaos: the user's own price wins (marked manual), else the market. null = unknown. */
  function unitPrice(book, comp, manual) {
    if (!comp || comp.type === 'place') return { chaos: 0, source: 'none', free: true };
    if (manual && typeof manual[comp.id] === 'number' && isFinite(manual[comp.id]) && manual[comp.id] >= 0) return { chaos: manual[comp.id], source: 'manual' };
    if (comp.id === 'chaos') return book && book.byId.has('chaos') ? { chaos: 1, source: 'definition', fetchedAt: book.byId.get('chaos').fetchedAt } : { chaos: 1, source: 'definition' };
    const e = lookup(book, componentName(comp));
    if (!e || e.chaos === null) return null;
    return { chaos: e.chaos, source: e.source, league: e.league, fetchedAt: e.fetchedAt, stale: e.stale, type: e.type };
  }

  const round = (v, d) => { const p = Math.pow(10, d === undefined ? 2 : d); return Math.round(v * p) / p; };

  /**
   * Cost of one step. Step Cost = Σ quantity × unit price (Chaos). A step with any unknown price has no total (cost = null),
   * only the known part. Random steps: this is the cost of ONE attempt; the expected cost needs verified probabilities.
   */
  function stepCost(step, book, manual) {
    const lines = [];
    for (const c of step.components || []) {
      if (c.type === 'place' || !c.qty) continue;
      const u = unitPrice(book, c, manual);
      lines.push({ id: c.id, name: c.name, type: c.type, qty: c.qty, unit: u ? u.chaos : null, cost: u ? u.chaos * c.qty : null, price: u });
    }
    const unknown = lines.filter(l => l.cost === null);
    const known = lines.filter(l => l.cost !== null).reduce((t, l) => t + l.cost, 0);
    const random = !!step.random;
    return {
      lines, known, unknown: unknown.map(l => l.name), cost: unknown.length ? null : known, random,
      attempt: unknown.length ? null : known,
      expected: random ? null : (unknown.length ? null : known),
      expectedNote: random ? 'probability' : null
    };
  }

  /** Whole plan: per-step costs, totals, Divine equivalent, market value vs purchases still needed with the inventory. */
  function planCost(plan, book, manual, inventory) {
    const steps = (plan && plan.steps || []).map(st => Object.assign({ n: st.n, kind: st.kind, optional: !!st.optional, conditional: !!st.conditional }, stepCost(st, book, manual)));
    const req = steps.filter(s => !s.optional);
    const need = new Map();
    for (const s of req) for (const l of s.lines) { const r = need.get(l.id) || { id: l.id, name: l.name, type: l.type, qty: 0, unit: l.unit, price: l.price }; r.qty += l.qty; need.set(l.id, r); }
    const inv = inventory || {};
    const resources = [...need.values()].map(r => {
      const have = Math.max(0, Number(inv[r.id]) || 0);
      const buy = Math.max(0, r.qty - have);
      return Object.assign(r, { have, buy, value: r.unit === null ? null : r.unit * r.qty, purchase: r.unit === null ? (buy ? null : 0) : r.unit * buy });
    });
    const unknown = resources.filter(r => r.unit === null);
    const market = resources.filter(r => r.value !== null).reduce((t, r) => t + r.value, 0);
    const purchase = resources.filter(r => r.purchase !== null).reduce((t, r) => t + r.purchase, 0);
    const purchaseUnknown = resources.filter(r => r.purchase === null).map(r => r.name);
    const randomSteps = req.filter(s => s.random).length;
    const cpd = book && book.chaosPerDivine;
    return {
      steps, resources,
      marketValue: market, complete: unknown.length === 0, unknown: unknown.map(r => r.name),
      additionalPurchase: purchase, purchaseComplete: purchaseUnknown.length === 0, purchaseUnknown,
      divine: cpd ? market / cpd : null, chaosPerDivine: cpd || null,
      randomSteps, expected: randomSteps ? null : (unknown.length ? null : market),
      expectedNote: randomSteps ? 'probability' : null,
      league: book ? book.league : null, stale: book ? book.stale : null, oldest: book ? book.oldest : null, newest: book ? book.newest : null
    };
  }

  /** Planned final categories of a strategy (what the item ends with). */
  function finalTargets(plan) {
    const req = (plan && plan.steps || []).filter(s => !s.optional);
    const last = req[req.length - 1];
    const planned = last && last.after && last.after.planned ? last.after.planned : [];
    return planned.filter(p => p.category && !p.filler).map(p => p.side + ':' + p.category);
  }

  /**
   * Budget check. limits: { total, perRoute } in Chaos (either may be empty). Owned currency still counts at market value
   * (it is spent); the additional purchase is shown separately. Alternatives are other strategies that fit, with the
   * targets they would lose — targets are never changed automatically.
   */
  function budget(cost, limits, alts) {
    const L = limits || {};
    const lim = [num(L.total), num(L.perRoute)].filter(v => v !== null && v > 0);
    const limit = lim.length ? Math.min(...lim) : null;
    const res = { limit, spend: cost.marketValue, complete: cost.complete, remaining: null, over: false, uncertain: false, shares: [], alternatives: [] };
    const total = cost.marketValue;
    res.shares = cost.resources.filter(r => r.value !== null && total > 0).map(r => ({ name: r.name, id: r.id, value: r.value, share: r.value / total })).sort((a, b) => b.value - a.value).slice(0, 5);
    res.stepShares = cost.steps.filter(s => !s.optional && s.cost !== null && total > 0).map(s => ({ n: s.n, kind: s.kind, value: s.cost, share: s.cost / total })).sort((a, b) => b.value - a.value).slice(0, 3);
    if (limit === null) return res;
    res.remaining = limit - total;
    res.over = total > limit;               // already over on the known part
    res.uncertain = !cost.complete && !res.over; // unknown prices: cannot confirm it fits
    if (res.over || res.uncertain) {
      for (const a of alts || []) {
        if (!a.cost.complete || a.cost.marketValue > limit) continue;
        res.alternatives.push({ key: a.key, name: a.name, cost: a.cost.marketValue, reachesFull: a.reachesFull, lost: a.lost || [] });
      }
      res.alternatives.sort((x, y) => x.lost.length - y.lost.length || x.cost - y.cost);
    }
    return res;
  }

  // ------------------------------------------------------------------ service client (fetch + local cache)

  function createClient(opts) {
    const o = opts || {};
    const store = o.storage || null;
    const now = o.now || (() => Date.now());
    const fetchFn = o.fetch || (typeof fetch !== 'undefined' ? fetch.bind(root) : null);
    const base = o.base || '';
    const token = o.token || null;
    const read = k => { try { return store ? JSON.parse(store.getItem(k) || 'null') : null; } catch (e) { return null; } };
    const write = (k, v) => { try { if (store) store.setItem(k, JSON.stringify(v)); } catch (e) { /* quota: keep in memory */ } };
    const K = { league: 'pcl-price-league', leagues: 'pcl-price-leagues-v1', cache: l => 'pcl-price-cache-v1:' + l, hist: l => 'pcl-price-hist-v1:' + l };
    const state = { leagues: (read(K.leagues) || {}).list || [], league: read(K.league) || null, sets: {}, status: token ? 'idle' : 'no-service', error: null, lastAttempt: null };
    const listeners = new Set();
    const emit = () => listeners.forEach(f => { try { f(); } catch (e) { /* listener error */ } });

    async function getJSON(path) {
      if (!token || !fetchFn) throw Object.assign(new Error('no-service'), { code: 'no-service' });
      const res = await fetchFn(base + path, { headers: { 'X-PCL-Token': token }, cache: 'no-store' });
      if (!res.ok) throw Object.assign(new Error('HTTP ' + res.status), { code: 'http' });
      const h = k => (res.headers && res.headers.get ? res.headers.get(k) : null);
      return { json: await res.json(), fetchedAt: h('X-PCL-Fetched-At'), stale: h('X-PCL-Stale') === '1', cache: h('X-PCL-Cache'), source: h('X-PCL-Source') || 'poe.ninja' };
    }
    function loadCached(league) {
      const c = read(K.cache(league));
      state.sets = {};
      if (c && c.sets) for (const [t, s] of Object.entries(c.sets)) if (s && s.league === league) state.sets[t] = Object.assign({}, s, { fromCache: true });
    }
    function saveCache() { if (state.league) write(K.cache(state.league), { sets: state.sets, savedAt: new Date(now()).toISOString() }); }
    function recordHistory(book) {
      if (!book || !book.chaosPerDivine || !book.divineFrom || !book.divineFrom.fetchedAt) return;
      const h = read(K.hist(book.league)) || [];
      const t = Date.parse(book.divineFrom.fetchedAt);
      if (!h.length || t - h[h.length - 1][0] >= 30 * 60e3) { h.push([t, book.chaosPerDivine]); write(K.hist(book.league), h.slice(-400)); }
    }
    if (state.league) loadCached(state.league);

    const api = {
      TYPES, CRAFT_TYPES,
      get state() { return state; },
      hasService: () => !!token,
      onChange(f) { listeners.add(f); return () => listeners.delete(f); },
      book() { return createBook(state.league, state.sets, now()); },
      /** 24 h change of 1 Divine in Chaos from this app's own stored samples (20–28 h old), else null. */
      change24h() {
        const b = api.book(); if (!b.chaosPerDivine || !b.divineFrom) return null;
        const h = read(K.hist(state.league)) || []; const t = Date.parse(b.divineFrom.fetchedAt);
        const old = h.filter(([ts]) => t - ts >= 20 * 3600e3 && t - ts <= 28 * 3600e3).sort((a, c) => Math.abs(t - a[0] - 864e5) - Math.abs(t - c[0] - 864e5))[0];
        return old ? { from: old[1], to: b.chaosPerDivine, pct: (b.chaosPerDivine / old[1] - 1) * 100, at: new Date(old[0]).toISOString() } : null;
      },
      async loadLeagues() {
        try {
          const r = await getJSON('/api/ninja/leagues');
          if (!Array.isArray(r.json)) throw new Error('unexpected league list');
          state.leagues = r.json.filter(l => l && l.id).map((l, i) => ({ id: l.id, name: l.name || l.id, current: i === 0 }));
          write(K.leagues, { list: state.leagues, fetchedAt: r.fetchedAt });
        } catch (e) { state.error = e.code === 'no-service' ? null : e.message; }
        if (!state.league && state.leagues.length) api.selectLeague(state.leagues[0].id, true);
        emit();
        return state.leagues;
      },
      /** Switching league drops every price of the previous league from memory (no mixing). */
      selectLeague(id, quiet) {
        if (!id || id === state.league) return;
        state.league = id; write(K.league, id);
        loadCached(id);
        if (!quiet) emit();
      },
      async refresh(types) {
        if (!state.league) await api.loadLeagues();
        if (!state.league) { state.status = token ? 'error' : 'no-service'; emit(); return api.book(); }
        const league = state.league;
        state.status = 'loading'; state.lastAttempt = new Date(now()).toISOString(); emit();
        let failed = 0;
        for (const type of types || CRAFT_TYPES) {
          try {
            const r = await getJSON('/api/ninja/overview?league=' + encodeURIComponent(league) + '&type=' + encodeURIComponent(type));
            if (state.league !== league) return api.book(); // league switched meanwhile: drop this response
            state.sets[type] = parseOverview(r.json, { league, type, fetchedAt: r.fetchedAt, stale: r.stale, cache: r.cache, source: r.source });
          } catch (e) { failed++; state.error = e.code === 'no-service' ? null : e.message; if (e.code === 'no-service') break; }
        }
        saveCache();
        const b = api.book();
        recordHistory(b);
        state.status = !token ? 'no-service' : failed && !Object.keys(state.sets).length ? 'error' : failed ? 'partial' : 'ok';
        emit();
        return b;
      },
      /** live | stale | unavailable for the header indicator. */
      freshness() {
        const b = api.book();
        if (!b.chaosPerDivine) return 'unavailable';
        return b.divineFrom && b.divineFrom.stale ? 'stale' : 'live';
      },
      REFRESH_MS
    };
    return api;
  }

  const Prices = { TYPES, CRAFT_TYPES, TYPE_LABEL, STALE_AFTER_MS, REFRESH_MS, normName, parseOverview, createBook, lookup, unitPrice, stepCost, planCost, finalTargets, budget, createClient, round };
  PCL.Prices = Prices;
  if (typeof module !== 'undefined' && module.exports) module.exports = Prices;
})(typeof globalThis !== 'undefined' ? globalThis : this);
