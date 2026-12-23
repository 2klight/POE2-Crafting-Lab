/*
 * Market search like a buyer's (7.3.0) — the price of a real item, for the price card, Market Valuation and the replacement check.
 *
 * 5.x–7.2 asked the trade site for an almost exact copy: the same base, every mod, 90 % of every roll. Most items got no result
 * or two random ones. Now:
 *   conditions(item, index)  the item as a short list of what buyers search: sums (resistances, life …), defence or DPS at 20 %
 *                            quality, single mods; each with a weight. Small things (an attribute, mana) are listed but not searched;
 *   steps(conds)             A  everything at 90 %, any base of the same class;
 *                            B  the three main ones at 85 %, one of the others may be missing;
 *                            C  only the main ones at 80 %.
 *                            The next step runs only when the previous one found fewer than ENOUGH items: at most 3 searches;
 *   similarity(listing)      how close a found item is to this one, by the same conditions and weights;
 *   estimate(result, book)   one listing per seller, single far-too-cheap listings left out, a range and how sure it is.
 * The player may also choose the conditions himself (ctx.custom): then exactly these are searched, once.
 * No network here: the calls go through pricecheck.js createClient().price → the local service with GGG's rate limits.
 */
(function (root) {
  'use strict';
  const PCL = root.PCL = root.PCL || {};
  const PC = PCL.PriceCheck || (typeof require !== 'undefined' ? require('./pricecheck.js') : null);
  const _T = s => (root.PCL && root.PCL.I18N ? root.PCL.I18N.T(s) : s);

  const ENOUGH = 5, FETCH = 20, MINOR = 45, SHOW = 10;
  /** Item class → the trade site's category. A class that is not here (jewels: the base decides the mods) is searched by its base. */
  const CATEGORY = { Rings: 'accessory.ring', Amulets: 'accessory.amulet', Belts: 'accessory.belt', 'Body Armours': 'armour.chest', Helmets: 'armour.helmet', Gloves: 'armour.gloves', Boots: 'armour.boots',
    Shields: 'armour.shield', 'Tower Shields': 'armour.towershield', Targes: 'armour.targe', 'Crest Shields': 'armour.crestshield', Bucklers: 'armour.buckler', Foci: 'armour.focus', Quivers: 'armour.quiver',
    'One Hand Swords': 'weapon.onesword', 'Two Hand Swords': 'weapon.twosword', 'One Hand Axes': 'weapon.oneaxe', 'Two Hand Axes': 'weapon.twoaxe', 'One Hand Maces': 'weapon.onemace', 'Two Hand Maces': 'weapon.twomace',
    Daggers: 'weapon.dagger', Claws: 'weapon.claw', Spears: 'weapon.spear', Flails: 'weapon.flail', Quarterstaves: 'weapon.warstaff', Warstaves: 'weapon.warstaff', Bows: 'weapon.bow', Crossbows: 'weapon.crossbow',
    Talismans: 'weapon.talisman', Traps: 'weapon.trap', Wands: 'weapon.wand', Staves: 'weapon.staff', Sceptres: 'weapon.sceptre' };

  /** What buyers pay for, by the mod's text (0–100). Refined by the analysis score of the same mod when there is one. */
  const WEIGHTS = [[/to level of all .*skills?$/, 100], [/movement speed$/, 96], [/to spirit$|increased spirit$/, 90], [/^gain #% of .*damage as extra/, 85], [/rarity of items found/, 72], [/critical (hit chance|damage bonus|spell damage bonus)/, 72], [/(attack|cast) speed$/, 74],
    [/^adds # to # .*damage to attacks$/, 76], [/^# to maximum energy shield$|increased maximum energy shield$/, 62], [/increased .*damage$/, 66], [/deal #% increased damage/, 66], [/maximum (life|mana|energy shield)$/, 60], [/cooldown recovery|slowing potency|stun threshold/, 46],
    [/attribute requirements|light radius|thorns|regeneration|recoup|per enemy killed|flask|charm/, 20]];
  const SUM_WEIGHT = { res_ele: 60, res_chaos: 56, str: 34, dex: 34, int: 34, attr_all: 40, life: 78, mana: 36 };
  const EQ_LABEL = { ar: 'Броня', ev: 'Уклонение', es: 'Энергощит', ward: 'Runic Ward', pdps: 'Физ. DPS', edps: 'Стихийный DPS', dps: 'Общий DPS' };
  const ELE_ATTACK = /^adds # to # (fire|cold|lightning) damage to attacks$/;
  const patternWeight = key => { for (const [re, w] of WEIGHTS) if (re.test(key)) return w; return 48; };
  const clean = line => String(line).replace(PC.LINE_TAG, '').replace(/\(\s*-?\d+(?:\.\d+)?\s*-\s*-?\d+(?:\.\d+)?\s*\)/g, '');
  const small = v => v <= 5 && Number.isInteger(v); // skill levels: never lowered
  const cut = (v, share) => small(v) ? v : Number.isInteger(v) || v >= 50 ? Math.floor(v * share) : Math.floor(v * share * 10) / 10;

  /** Trade-relevant kind of the item: 'unique' | 'rare' | null (nothing to search for). */
  function kindOf(an) {
    const it = an && an.item; if (!it || (it.flags && it.flags.unidentified)) return null;
    if (it.rarity === 'Unique') return it.name && it.baseType ? 'unique' : null;
    if (it.rarity !== 'Rare' || (it.mods || []).some(m => m.unrevealed || m.marker)) return null;
    return (it.mods || []).filter(m => !m.implicit).length >= 3 ? 'rare' : null;
  }

  /** Analysis scores by mod line: the same mod is worth more on the right class and at a high tier. */
  function scoresOf(an) {
    const out = {};
    for (const q of (an && Array.isArray(an.quality) ? an.quality : [])) { const m = an.item.mods[q.index]; if (m && typeof q.score === 'number') for (const l of m.lines || []) out[PC.normText(l)] = Math.max(out[PC.normText(l)] || 0, q.score); }
    return out;
  }

  /**
   * Item → conditions [{ id, kind: 'stat' | 'pool' | 'equip', label, value, weight, on, … }], heaviest first.
   * o: junk (Set of lines left out), scores (scoresOf), noPool, noWard.
   */
  function conditions(item, index, o) {
    o = o || {};
    const cls = (PCL.Data && PCL.Data.normalizeClass ? PCL.Data.normalizeClass(item.itemClass) : item.itemClass) || '';
    const q = PC.buildQuery(item, index, { junk: o.junk || null });
    const out = [], sc = o.scores || {}, unique = item.rarity === 'Unique';
    const weigh = (key, base) => { const s = sc[key]; return Math.round(s === undefined ? base : base * 0.65 + s * 0.35); };
    // defence / DPS
    const eq = Object.assign({}, q.equipmentRaw);
    if (PC.WEAPON_CLASS.test(cls)) {
      const aps = parseFloat(PC.prop(item, /^Attacks per Second\s*:\s*/i)) || 0, chaos = PC.avgRanges(PC.prop(item, /^Chaos Damage\s*:\s*/i)) * aps;
      const total = (eq.pdps || 0) + (eq.edps || 0) + chaos, main = Math.max(eq.pdps || 0, eq.edps || 0);
      // a mixed weapon is bought for its total DPS; a pure one for its own kind
      if (total > 0 && main < total * 0.85) { for (const k of Object.keys(eq)) delete eq[k]; eq.dps = Math.round(total * 10) / 10; }
      else for (const k of ['pdps', 'edps']) if (eq[k] && eq[k] < total * 0.85) delete eq[k];
    } else if (PC.ARMOUR_CLASS.test(cls) && !o.noWard) { const w = parseFloat(PC.prop(item, /^(Runic )?Ward\s*:\s*/i)); if (w > 0) eq.ward = w; }
    const max = (PCL.Data && PCL.Data.DEFENCE_MAX && PCL.Data.DEFENCE_MAX[cls]) || null, qf = q.equipmentRaw._q || { now: 0, factor: 1 }, raw = q.equipmentRaw._raw || {};
    const share = k => max && max[k] ? Math.min(1, eq[k] / max[k]) : 0.8, topShare = Math.max(0, ...['ar', 'ev', 'es'].filter(k => eq[k]).map(share));
    for (const k of Object.keys(eq)) {
      const isDef = k === 'ar' || k === 'ev' || k === 'es';
      // the second defence of a hybrid base counts only when it is close to the first; a weak defence roll is not what the item is bought for
      const w = k === 'ward' ? 40 : isDef ? (share(k) < topShare * 0.6 ? 40 : Math.round(45 + 50 * share(k))) : 98;
      out.push({ id: 'eq.' + k, kind: 'equip', key: k, label: EQ_LABEL[k], value: eq[k], weight: w, q20: isDef && qf.factor !== 1 ? { now: raw[k], quality: qf.now } : null });
    }
    // sums
    for (const b of q.buckets) {
      const w = b.id === 'res_ele' ? Math.min(88, SUM_WEIGHT.res_ele + Math.round(b.total / 4)) : SUM_WEIGHT[b.id];
      const pseudo = (PC.BUCKETS.find(x => x.id === b.id) || {}).pseudo;
      if (b.via === 'pseudo') out.push({ id: pseudo, kind: 'stat', bucket: b.id, label: b.label, value: b.total, weight: w, note: b.note });
      else out.push({ id: 'sum.' + b.id, kind: 'pool', bucket: b.id, label: b.label, value: b.total, weight: w, filters: b.filters });
    }
    // single mods
    const singles = q.used.filter(u => !u.bucket);
    const ele = o.noPool ? [] : singles.filter(u => ELE_ATTACK.test(u.key) && u.value > 0);
    if (ele.length) {
      const ids = []; for (const el of ['fire', 'cold', 'lightning']) { const c = index.byText.get('adds # to # ' + el + ' damage to attacks'); const x = c && (c.find(y => y.group === 'explicit' && !y.local) || c[0]); if (x) ids.push(x.id); }
      const sum = Math.round(ele.reduce((a, u) => a + u.value, 0) * 10) / 10;
      out.push({ id: 'pool.ele_attack', kind: 'pool', pool: 'ele', label: 'Стихийный урон к атакам', value: sum, weight: Math.max(...ele.map(u => weigh(u.key, 80))), filters: ids.map(id => ({ id, disabled: false, value: { weight: 1 } })) });
    }
    for (const u of singles) {
      if (ele.includes(u)) continue;
      out.push({ id: u.id, kind: 'stat', key: u.key, label: clean(u.line), value: u.value, weight: weigh(u.key, patternWeight(u.key)), flip: !!u.flip, literal: true });
    }
    out.sort((a, b) => b.weight - a.weight);
    // small things are only shown; at least two (or all) conditions are searched. A Unique is found by its name: its rolls are the player's choice
    out.forEach((c, i) => { c.on = !unique && (c.weight >= MINOR || i < 2); });
    return { conds: out, skipped: q.skipped, junkLeft: q.junkLeft, addons: q.addons, groupStats: q.groupStats, groupsUsed: q.groupsUsed, groupsSkipped: q.groupsSkipped, cls };
  }

  /** The searches to try, each { must: [cond], some: { of: [cond], need }, share }. */
  function steps(conds) {
    const on = conds.filter(c => c.on), n = on.length;
    const A = { step: 'A', must: on, some: null, share: 0.9 };
    if (!n) return [A];
    if (n <= 3) return [A, { step: 'B', must: on, some: null, share: 0.8 }].concat(n === 3 ? [{ step: 'C', must: on.slice(0, 2), some: null, share: 0.8 }] : []);
    const must = on.slice(0, 3), rest = on.slice(3).filter(c => c.kind === 'stat');
    const some = rest.length >= 2 ? { of: rest, need: rest.length - 1 } : null;
    return [A, { step: 'B', must, some, share: 0.85 }, { step: 'C', must: on.slice(0, n >= 5 ? 3 : 2), some: null, share: 0.8 }];
  }

  const minOf = (c, share) => c.min !== undefined && c.min !== null ? c.min : c.value > 0 ? cut(c.value, share) : null;
  function toQuery(item, cs, st, o) {
    o = o || {};
    const and = [], stats = [], equipment = {};
    const f = c => { const m = minOf(c, st.share); return Object.assign({ id: c.id, disabled: false }, m === null ? {} : { value: c.flip ? { max: -m } : { min: m } }); };
    for (const c of st.must) {
      if (c.kind === 'equip') equipment[c.key] = { min: minOf(c, st.share) };
      else if (c.kind === 'pool') { if (c.filters.length) stats.push({ type: 'weight', value: { min: minOf(c, st.share) }, filters: c.filters }); }
      else and.push(f(c));
    }
    if (and.length) stats.unshift({ type: 'and', filters: and });
    if (st.some) stats.push({ type: 'count', value: { min: st.some.need }, filters: st.some.of.map(f) });
    for (const g of cs.groupStats || []) stats.push(g);
    const unique = item.rarity === 'Unique', cat = CATEGORY[cs.cls];
    const filters = { type_filters: { filters: { rarity: { option: unique ? 'unique' : 'nonunique' } } } };
    const byBase = unique || o.exactBase || o.noCategory || !cat;
    if (!byBase) filters.type_filters.filters.category = { option: cat };
    // a corrupted copy is cheaper: it does not set the price of a clean item (a corrupted item competes with both)
    if (!o.noMisc && !(item.flags && item.flags.corrupted)) filters.misc_filters = { filters: { corrupted: { option: 'false' } } };
    if (Object.keys(equipment).length && !o.noEquip) filters.equipment_filters = { filters: equipment };
    const q = Object.assign({ status: { option: o.status || 'securable' } }, unique ? { name: item.name } : {}, byBase ? { type: item.baseType } : {}, { stats, filters });
    return { query: q, sort: { price: 'asc' } };
  }

  /** The value of one condition on a listing (its mods and properties as the trade site returned them); undefined = not known. */
  function valueOn(l, c) {
    if (c.kind === 'equip') { const v = l.props && l.props[c.key]; return typeof v === 'number' ? v : undefined; }
    if (!l.mods) return undefined;
    const lines = l._n || (l._n = l.mods.map(m => ({ key: PC.normText(m), v: PC.lineValues(m), main: true })).concat((l.base || []).map(m => ({ key: PC.normText(m), v: PC.lineValues(m), main: false }))));
    const val = x => /adds # to #/.test(x.key) && x.v.length >= 2 ? (x.v[0] + x.v[1]) / 2 : x.v[0];
    if (c.bucket) {
      const sum = id => { const b = PC.BUCKETS.find(x => x.id === id); return lines.reduce((t, x) => { const p = b.parts.find(([re]) => re.test(x.key)); return t + (p && x.v[0] > 0 ? x.v[0] * p[1] : 0); }, 0); };
      const b = PC.BUCKETS.find(x => x.id === c.bucket); return sum(c.bucket) + (b.plus && c.kind === 'stat' ? sum(b.plus[0]) * b.plus[1] : 0);
    }
    if (c.pool === 'ele') return lines.reduce((t, x) => t + (ELE_ATTACK.test(x.key) ? val(x) : 0), 0);
    const alt = c.flip ? c.key.replace('reduced', 'increased') : null;
    const hit = lines.filter(x => x.main && (x.key === c.key || x.key === alt));
    if (!hit.length) return 0;
    if (!(c.value > 0)) return 1;
    return hit.reduce((t, x) => t + Math.abs(val(x) || 0), 0);
  }
  /** 0–1: how much of this item's worth the listing also has. A better roll does not add more than 1. Null when the site gave no mods. */
  function similarity(l, conds) {
    let sum = 0, all = 0; const missing = [];
    for (const c of conds) {
      const v = valueOn(l, c); if (v === undefined) continue;
      const r = c.value > 0 ? Math.min(1, v / c.value) : v ? 1 : 0; all += c.weight; sum += c.weight * r;
      if (r < 0.6) missing.push(c.id);
    }
    return all ? { value: sum / all, missing } : null;
  }

  function createSmart(io) {
    const memo = new Map();
    const off = { status: 'securable' }; // parts the site has refused this session
    /**
     * Price search of an item. ctx: fingerprint, ninjaLeague, force, junk, scores, maxSteps, custom { conds: { id: { on, min } }, exactBase }, onStep(step).
     * Result: { league, total, listings (with .sim), step, exhausted, conds, url, searchUrl, … }.
     */
    async function price(item, ctx) {
      const cu = ctx.custom || null;
      const key = (ctx.fingerprint || '') + '|' + (ctx.ninjaLeague || '') + '|' + (ctx.maxSteps || 3) + '|' + (cu ? JSON.stringify(cu) : '');
      if (!ctx.force && memo.has(key)) return memo.get(key);
      const p = run(item, ctx, cu).catch(async e => {
        // the site keeps refusing the new query: the search of 7.2 answers instead, so a price check never gets worse than it was
        if (!e.refused || cu || item.rarity === 'Unique' || !io.strict) throw e;
        const old = await io.strict(item, Object.assign({}, ctx, { fingerprint: key + '|strict', noRelax: ctx.maxSteps === 1 }));
        return Object.assign({}, old, { step: 'M', conds: [], searched: [], listings: old.listings.map(l => Object.assign({}, l, { step: 'M', sim: null, missing: [] })), partial: null });
      });
      memo.set(key, p); p.catch(() => memo.delete(key));
      return p;
    }
    async function run(item, ctx, cu) {
      const { index, names, league } = await io.lists(ctx.ninjaLeague);
      const make = () => {
        const cs = conditions(item, index, { junk: ctx.junk, scores: ctx.scores, noPool: off.noPool, noWard: off.noWard });
        if (cu) for (const c of cs.conds) { const x = cu.conds && cu.conds[c.id]; if (x) { c.on = !!x.on; if (typeof x.min === 'number' && isFinite(x.min)) c.min = x.min; } }
        return cs;
      };
      let cs = make();
      if (item.rarity !== 'Unique' && !cs.conds.some(c => c.on) && !(cs.groupStats || []).length) throw Object.assign(new Error('no stats matched'), { code: 'no-match', skipped: cs.skipped });
      const plan = () => cu ? [{ step: 'M', must: cs.conds.filter(c => c.on), some: null, share: 0.9 }] : steps(cs.conds).slice(0, ctx.maxSteps || 3);
      const build = st => toQuery(item, cs, st, Object.assign({}, off, { exactBase: !!(cu && cu.exactBase) }));
      const post = async st => {
        for (let tries = 0; ; tries++) {
          const body = build(st);
          try { return { r: await io.call('/api/trade/price', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ league, query: body, fetch: FETCH }) }), body }; }
          catch (e) {
            e.searchUrl = PC.manualUrl(league, body);
            const msg = String(e.message || '');
            if (e.code !== 'http' || !(e.upstream === 400 || /invalid|unknown|option|filter|query|complex|categor|status/i.test(msg))) throw e;
            e.refused = true; if (tries >= 3) throw e;
            // the site refused the query: drop the part its message names, else the newest one; remembered for this session
            const uses = { noWard: st.must.some(c => c.key === 'ward'), noPool: st.must.some(c => c.pool === 'ele'), noCategory: !!body.query.filters.type_filters.filters.category, noMisc: !!body.query.filters.misc_filters, noEquip: !!body.query.filters.equipment_filters };
            const named = /ward/i.test(msg) ? 'noWard' : /categor/i.test(msg) ? 'noCategory' : /complex|weight/i.test(msg) ? 'noPool' : /corrupt/i.test(msg) ? 'noMisc' : null;
            if (/status/i.test(msg) && off.status !== 'online') off.status = 'online';
            else { const k = named && uses[named] ? named : Object.keys(uses).find(x => uses[x]); if (!k) throw e; off[k] = true; }
            cs = make(); st = plan().find(x => x.step === st.step) || st;
          }
        }
      };
      const seen = new Map(), tried = [];
      let last = null, partial = null;
      for (let i = 0; i < plan().length; i++) {
        const st = plan()[i];
        if (ctx.onStep) { try { ctx.onStep(st.step); } catch (e) { /* display only */ } }
        let got;
        try { got = await post(st); } catch (e) { if (last) { partial = e; break; } throw e; } // what is already found stays
        const st2 = plan().find(x => x.step === st.step) || st;
        for (const l of got.r.listings || []) {
          const id = l.id || [l.seller, l.amount, l.currency, l.indexed].join('|') + (l.seller || l.indexed ? '' : seen.size); // the same listing comes back in a wider search
          if (!seen.has(id)) seen.set(id, Object.assign({}, l, { step: st.step }));
        }
        tried.push({ step: st.step, total: got.r.total });
        last = { r: got.r, body: got.body, st: st2 };
        if (got.r.total >= ENOUGH) break;
      }
      const listings = [...seen.values()].map(l => { const s = similarity(l, cs.conds); delete l._n; return Object.assign(l, { sim: s ? s.value : null, missing: s ? s.missing : [] }); });
      const eq = {}; if (!off.noEquip) for (const c of cs.conds) if (c.kind === 'equip') eq[c.key] = c.value;
      return { smart: true, league, step: last.st.step, share: last.st.share, tried, total: last.r.total, listings, url: last.r.url, searchUrl: PC.manualUrl(league, last.body), fetchedAt: last.r.fetchedAt, cached: !!last.r.cached,
        conds: cs.conds, searched: last.st.must.map(c => c.id).concat(last.st.some ? last.st.some.of.map(c => c.id) : []), someNeed: last.st.some ? { need: last.st.some.need, of: last.st.some.of.length } : null,
        exactBase: !last.body.query.filters.type_filters.filters.category, canCategory: !!CATEGORY[cs.cls] && item.rarity !== 'Unique', custom: cu, partial: partial ? partial.code || 'error' : null,
        skipped: cs.skipped, junkLeft: cs.junkLeft, addons: cs.addons, groupsUsed: cs.groupsUsed, groupsSkipped: cs.groupsSkipped, equipment: eq, names };
    }
    return { price, _off: off };
  }

  /**
   * Result → price. One listing per seller (his cheapest); listings older than STALE_DAYS only when nothing fresher is left;
   * a single listing far below the next ones is left out (a mistake or bait). The estimate is the median of the five cheapest that remain.
   * Asking prices, not sales. All fields of PriceCheck.summarize() are kept.
   */
  function estimate(r, book, opts) {
    const now = (opts && opts.now) || Date.now(), nm = r.names || PC.CURRENCY_FALLBACK;
    const age = l => { const t = l.indexed ? Date.parse(l.indexed) : NaN; return isFinite(t) ? Math.max(0, (now - t) / 86400000) : null; };
    const chaosOf = l => { const e = book && PCL.Prices ? PCL.Prices.lookup(book, nm[l.currency] || l.currency) : null; return e && e.chaos > 0 ? l.amount * e.chaos : null; };
    let rows = (r.listings || []).filter(l => l.amount > 0 && l.currency).map(l => ({ l, sim: l.sim, age: age(l), chaos: chaosOf(l), amount: l.amount, currency: nm[l.currency] || l.currency, corrupted: !!l.corrupted, base: l.base_type || '' }));
    const all = rows.length, bySeller = new Map();
    for (const x of rows) { const k = x.l.seller || Symbol('?'), o = bySeller.get(k); if (!o || (x.chaos !== null && (o.chaos === null || x.chaos < o.chaos))) bySeller.set(k, x); }
    rows = [...bySeller.values()]; const sameSeller = all - rows.length, sellers = rows.length;
    const fresh = rows.filter(x => x.age === null || x.age <= PC.STALE_DAYS), use = fresh.length >= PC.MIN_SAMPLE ? fresh : rows, stale = rows.length - use.length;
    // enough close copies → only they set the price; a wider search is used by the items most like this one
    const close = use.filter(x => x.l.step === 'A'), like = use.filter(x => x.sim === null || x.sim >= 0.75);
    let pick = r.custom || close.length === use.length ? use : close.length >= PC.MIN_SAMPLE ? close : like.length >= PC.MIN_SAMPLE ? like : use;
    let conv = pick.filter(x => x.chaos !== null).sort((a, b) => a.chaos - b.chaos);
    const bait = [];
    while (conv.length >= 4 && bait.length < 2 && conv[0].chaos < 0.5 * PC.median(conv.slice(1, 5).map(x => x.chaos))) bait.push(conv.shift());
    const cheap = conv.slice(0, 5), un = {}; for (const x of pick) if (x.chaos === null) (un[x.currency] = un[x.currency] || []).push(x.amount);
    const ages = pick.map(x => x.age).filter(x => x !== null), cd = book ? book.chaosPerDivine || null : null;
    const out = { count: all, converted: conv.length, unconverted: un, estimateChaos: null, lowChaos: null, highChaos: null, estimateDivine: null, chaosPerDivine: cd, staleDropped: stale, sample: pick.length - bait.length, lowSample: pick.length - bait.length < PC.MIN_SAMPLE,
      newestDays: ages.length ? Math.min(...ages) : null, oldestDays: ages.length ? Math.max(...ages) : null, sellers, sameSeller, bait: bait.length, sure: 'none', atLeast: false };
    if (cheap.length) {
      out.estimateChaos = PC.round(PC.median(cheap.map(x => x.chaos)), 1); out.lowChaos = PC.round(cheap[0].chaos, 1); out.highChaos = PC.round(cheap[cheap.length - 1].chaos, 1);
      if (cd) out.estimateDivine = PC.round(out.estimateChaos / cd, 2);
      const spread = out.highChaos / Math.max(0.01, out.lowChaos), exact = pick.every(x => x.l.step === 'A' || x.l.step === 'M');
      out.sure = exact && cheap.length >= 4 && spread <= 3 ? 'high' : cheap.length >= 3 && r.step !== 'C' && spread <= 5 ? 'mid' : 'low';
      // found items lack something this one has: it can cost more than they do
      out.atLeast = !exact && !r.custom;
    } else { const best = Object.entries(un).sort((a, b) => b[1].length - a[1].length)[0]; if (best) { out.estimateRaw = { currency: best[0], amount: PC.round(PC.median(best[1].slice().sort((a, b) => a - b).slice(0, 5)), 2), n: best[1].length }; out.sure = 'low'; } }
    const inPrice = new Set(cheap), isBait = new Set(bait);
    out.rows = rows.slice().sort((a, b) => (a.chaos === null) - (b.chaos === null) || a.chaos - b.chaos).map(x => ({ amount: x.amount, currency: x.currency, chaos: x.chaos, age: x.age, sim: x.sim, missing: x.l.missing || [], base: x.base, corrupted: x.corrupted, used: inPrice.has(x), bait: isBait.has(x) }));
    return out;
  }

  const PriceSearch = { ENOUGH, SHOW, CATEGORY, MINOR, kindOf, scoresOf, conditions, steps, toQuery, minOf, valueOn, similarity, createSmart, estimate };
  PCL.PriceSearch = PriceSearch;
  if (typeof module !== 'undefined' && module.exports) module.exports = PriceSearch;
})(typeof globalThis !== 'undefined' ? globalThis : this);
