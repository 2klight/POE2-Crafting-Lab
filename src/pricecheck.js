/*
 * Price check of a FINISHED item on the official PoE 2 trade site (5.3.0, enabled at the user's request).
 *
 * Works only in the desktop app: the local service (windows/internal/service/trade.go) makes one search + one fetch,
 * obeys GGG's rate-limit headers and never sends cookies or a login. The web version has no service and says so.
 *
 * Here (no network, testable in Node):
 *   - statIndex(statsJson)        trade stat list → lookup by normalised text ("+# to maximum Life"), Local variants;
 *   - buildQuery(item, index)     the item's explicit lines (incl. fractured / desecrated / crafted) → trade filters with
 *                                 min = 90 % of the rolled value (averages for "Adds # to #"); unmatched lines are listed;
 *   - summarize(listings, book)   asking prices → estimate in Chaos / Divine through the poe.ninja book of the SAME
 *                                 league; a currency without a price stays in its own currency, never counted as 0;
 *   - isFinished(an)              Rare, every affix slot used, no mandatory plan step left (final socket step allowed).
 */
(function (root) {
  'use strict';
  const PCL = root.PCL = root.PCL || {};
  const _T = s => (globalThis.PCL && globalThis.PCL.I18N ? globalThis.PCL.I18N.T(s) : s);

  const LINE_TAG = /\s*\((implicit|rune|enchant|enchanted|fractured|desecrated|crafted|augmented|unscalable value)\)\s*$/i;
  const WEAPON_OR_ARMOUR = /^(One Hand|Two Hand|Bows|Crossbows|Quarterstaves|Warstaves|Staves|Wands|Sceptres|Spears|Flails|Daggers|Claws|Talismans|Body Armours|Helmets|Gloves|Boots|Shields|Tower Shields|Targes|Crest Shields|Bucklers|Foci|Quivers)/;
  const SKIP_GROUPS = new Set(['pseudo', 'implicit', 'enchant', 'rune', 'skill', 'sanctum']);
  // Fallback names when the trade site's own currency list (/api/trade2/data/static) is unavailable.
  const CURRENCY_FALLBACK = { exalted: 'Exalted Orb', divine: 'Divine Orb', chaos: 'Chaos Orb', alch: 'Orb of Alchemy', regal: 'Regal Orb', vaal: 'Vaal Orb', annul: 'Orb of Annulment', mirror: 'Mirror of Kalandra' };

  /** "+125(115-129) to maximum Life (fractured)" → "+# to maximum life" */
  function normText(line) {
    return String(line || '').replace(LINE_TAG, '').replace(/\(\s*-?\d+(?:\.\d+)?\s*-\s*-?\d+(?:\.\d+)?\s*\)/g, '')
      .replace(/\[([^\]|]+)\|([^\]]+)\]/g, '$2').replace(/\[([^\]]+)\]/g, '$1')
      .replace(/\d+(?:\.\d+)?/g, '#').replace(/\s+/g, ' ').trim().toLowerCase();
  }
  function lineValues(line) {
    return (String(line || '').replace(LINE_TAG, '').replace(/\(\s*-?\d+(?:\.\d+)?\s*-\s*-?\d+(?:\.\d+)?\s*\)/g, '').match(/-?\d+(?:\.\d+)?/g) || []).map(Number);
  }

  function statIndex(json) {
    const byText = new Map();
    const groups = (json && json.result) || [];
    for (const g of groups) {
      const gid = String(g.id || '').toLowerCase();
      if (SKIP_GROUPS.has(gid)) continue;
      for (const e of g.entries || []) {
        if (!e || !e.id || !e.text) continue;
        const local = /\(local\)\s*$/i.test(e.text);
        const key = normText(e.text.replace(/\s*\(local\)\s*$/i, ''));
        if (!byText.has(key)) byText.set(key, []);
        byText.get(key).push({ id: e.id, group: gid, local });
      }
    }
    return { byText, size: byText.size };
  }

  function currencyNames(json) {
    const out = Object.assign({}, CURRENCY_FALLBACK);
    for (const g of (json && json.result) || []) for (const e of g.entries || []) if (e && e.id && e.text) out[e.id] = e.text;
    return out;
  }

  function pickStat(cands, mod, weaponOrArmour) {
    const pref = mod.fractured ? 'fractured' : mod.desecrated ? 'desecrated' : mod.crafted ? 'crafted' : 'explicit';
    const order = [pref, 'explicit'];
    const pool = c => cands.filter(x => x.group === c);
    for (const g of order) {
      const p = pool(g); if (!p.length) continue;
      return (weaponOrArmour ? p.find(x => x.local) : p.find(x => !x.local)) || p[0];
    }
    return null;
  }

  function minFor(vals, text) {
    if (!vals.length) return null;
    const v = /adds # to #/.test(text) && vals.length >= 2 ? (vals[0] + vals[1]) / 2 : vals[0];
    if (!(v > 0)) return null; // "reduced" values and zero: no value filter
    if (v <= 5 && Number.isInteger(v)) return v; // skill levels, small flat values: exact
    const m = v * 0.9;
    return Number.isInteger(v) ? Math.floor(m) : Math.floor(m * 10) / 10;
  }

  /** Synthetic target lines (Market Valuation): the value IS the minimum ("Adds # to #": the average). */
  function exactMin(vals, text) {
    if (!vals.length) return null;
    const v = /adds # to #/.test(text) && vals.length >= 2 ? (vals[0] + vals[1]) / 2 : vals[0];
    return v > 0 ? v : null;
  }

  /** Item → trade query. Returns { query, used: [{ line, id, min }], skipped: [line], strict } */
  function buildQuery(item, index, opts) {
    const o = opts || {};
    const cls = (PCL.Data && PCL.Data.normalizeClass ? PCL.Data.normalizeClass(item.itemClass) : item.itemClass) || '';
    const wa = WEAPON_OR_ARMOUR.test(cls);
    const used = [], skipped = [];
    for (const m of item.mods || []) {
      if (m.implicit || m.unrevealed || m.marker) continue;
      for (const line of m.lines || [m.text]) {
        const key = normText(line);
        const cands = index.byText.get(key);
        const st = cands ? pickStat(cands, m, wa) : null;
        if (!st) { skipped.push(line); continue; }
        if (used.some(u => u.id === st.id)) continue;
        const min = m.exact ? exactMin(lineValues(line), key) : minFor(lineValues(line), key);
        used.push({ line, id: st.id, min, side: m.side });
      }
    }
    const filters = used.map(u => Object.assign({ id: u.id, disabled: false }, u.min !== null ? { value: { min: u.min } } : {}));
    const relaxed = !!o.relaxed && filters.length >= 3;
    const stats = filters.length ? [relaxed ? { type: 'count', value: { min: filters.length - 1 }, filters } : { type: 'and', filters }] : [];
    const query = { query: { status: { option: o.status || 'securable' }, type: item.baseType, stats, filters: { type_filters: { filters: { rarity: { option: 'nonunique' } } } } }, sort: { price: 'asc' } };
    return { query, used, skipped, relaxed };
  }

  const median = a => { const s = a.slice().sort((x, y) => x - y), n = s.length; return n ? (n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2) : null; };
  const round = (v, d) => { const p = Math.pow(10, d); return Math.round(v * p) / p; };

  /** Asking prices → estimate. book = poe.ninja book of the league (may be null). */
  function summarize(listings, book, names) {
    const nm = names || CURRENCY_FALLBACK;
    const conv = [], raw = {};
    for (const l of listings || []) {
      if (!(l.amount > 0) || !l.currency) continue;
      const name = nm[l.currency] || l.currency;
      const e = book && PCL.Prices ? PCL.Prices.lookup(book, name) : null;
      if (e && e.chaos > 0) conv.push(l.amount * e.chaos);
      else (raw[name] = raw[name] || []).push(l.amount);
    }
    const out = { count: (listings || []).length, converted: conv.length, unconverted: raw, estimateChaos: null, lowChaos: null, highChaos: null, estimateDivine: null, chaosPerDivine: book ? book.chaosPerDivine || null : null };
    if (conv.length) {
      const cheap = conv.sort((a, b) => a - b).slice(0, 5); // the cheapest asking prices; one price-fixer cannot move a median of five
      out.estimateChaos = round(median(cheap), 1); out.lowChaos = round(cheap[0], 1); out.highChaos = round(cheap[cheap.length - 1], 1);
      if (out.chaosPerDivine) out.estimateDivine = round(out.estimateChaos / out.chaosPerDivine, 2);
    } else {
      const best = Object.entries(raw).sort((a, b) => b[1].length - a[1].length)[0];
      if (best) out.estimateRaw = { currency: best[0], amount: round(median(best[1].sort((a, b) => a - b).slice(0, 5)), 2), n: best[1].length };
    }
    return out;
  }

  /** Finished = Rare, all affix slots used, no unrevealed mod, no mandatory step left in the recommended plan. */
  function isFinished(an) {
    if (!an || !an.item || an.item.rarity !== 'Rare' || !an.capacity) return false;
    const c = an.capacity;
    if (c.maxPrefixes === null || c.maxPrefixes === undefined || c.prefixes < c.maxPrefixes || c.suffixes < c.maxSuffixes) return false;
    if ((an.item.mods || []).some(m => m.unrevealed || m.marker)) return false;
    const plan = an.strategies ? an.strategies[an.recommended] : null;
    return !(plan && plan.steps.some(s => !s.optional));
  }

  function chooseLeague(tradeLeagues, ninjaLeague) {
    const list = ((tradeLeagues && tradeLeagues.result) || []).filter(l => l && l.id && (!l.realm || l.realm === 'poe2'));
    const want = String(ninjaLeague || '').toLowerCase();
    const hit = want && list.find(l => String(l.id).toLowerCase() === want || String(l.text || '').toLowerCase() === want);
    return hit ? hit.id : list.length ? list[0].id : null;
  }

  /** The same search opened on the trade site itself (its page accepts the query as ?q=), for the player to look at. */
  function manualUrl(league, body) {
    return 'https://www.pathofexile.com/trade2/search/poe2/' + encodeURIComponent(league) + '?q=' + encodeURIComponent(JSON.stringify({ query: body.query, sort: body.sort }));
  }

  /** Service client: one price check per item fingerprint per session (the service also caches for 10 min). */
  function createClient(opts) {
    const o = opts || {};
    const fetchFn = o.fetch || (typeof fetch !== 'undefined' ? fetch.bind(root) : null);
    const token = o.token || null, base = o.base || '';
    const memo = new Map();
    let stats = null, names = null, leagues = null;
    async function call(path, init) {
      if (!token || !fetchFn) throw Object.assign(new Error('no-service'), { code: 'no-service' });
      const res = await fetchFn(base + path, Object.assign({ cache: 'no-store' }, init, { headers: Object.assign({ 'X-PCL-Token': token }, init && init.headers) }));
      let json = null; try { json = await res.json(); } catch (e) { /* empty body */ }
      if (!res.ok) throw Object.assign(new Error((json && (json.message || json.error)) || 'HTTP ' + res.status), { code: res.status === 429 ? 'rate_limited' : 'http', status: res.status, retryAfter: json && json.retryAfter, upstream: json && json.status });
      return json;
    }
    async function check(item, ctx) {
      const key = (ctx.fingerprint || '') + '|' + (ctx.ninjaLeague || '');
      if (!ctx.force && memo.has(key)) return memo.get(key);
      const p = (async () => {
        if (!stats) stats = statIndex(await call('/api/trade/stats'));
        if (!names) { try { names = currencyNames(await call('/api/trade/static')); } catch (e) { names = Object.assign({}, CURRENCY_FALLBACK); } }
        if (!leagues) leagues = await call('/api/trade/leagues');
        const league = chooseLeague(leagues, ctx.ninjaLeague);
        if (!league) throw Object.assign(new Error('no league'), { code: 'no-league' });
        let status = 'securable'; // PoE 2 trade: instant buyout listings (asking prices you can actually buy at)
        let q = buildQuery(item, stats, { status });
        if (!q.used.length) throw Object.assign(new Error('no stats matched'), { code: 'no-match', skipped: q.skipped });
        const post = async body => {
          try { return await call('/api/trade/price', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ league, query: body.query, fetch: 10 }) }); }
          catch (e) { e.searchUrl = manualUrl(league, body.query); throw e; }
        };
        let r;
        try { r = await post(q); }
        catch (e) { // the trade site refused the status option: one retry with "online"
          if (e.code !== 'http' || !/status|option|invalid query/i.test(e.message)) throw e;
          status = 'online'; q = buildQuery(item, stats, { status }); r = await post(q);
        }
        if (!r.total && q.used.length >= 3) { q = buildQuery(item, stats, { relaxed: true, status }); r = await post(q); } // nothing that strict: allow one mod to differ
        return { searchUrl: manualUrl(league, q.query), league, total: r.total, url: r.url, listings: r.listings || [], fetchedAt: r.fetchedAt, cached: !!r.cached, used: q.used, skipped: q.skipped, relaxed: q.relaxed, names };
      })();
      memo.set(key, p);
      p.catch(() => memo.delete(key)); // errors are not remembered: the next action may try again
      return p;
    }
    return { available: !!token, check, _state: () => ({ stats: !!stats, leagues: !!leagues }) };
  }

  const PriceCheck = { normText, lineValues, statIndex, currencyNames, buildQuery, summarize, isFinished, chooseLeague, createClient, manualUrl, CURRENCY_FALLBACK };
  PCL.PriceCheck = PriceCheck;
  if (typeof module !== 'undefined' && module.exports) module.exports = PriceCheck;
})(typeof globalThis !== 'undefined' ? globalThis : this);
