/*
 * "What to craft today" (7.0.0): which bought Magic base is worth finishing, by which route, and what the base may cost.
 *
 *   start    a Magic base with one or two key mods of a top tier (STARTS) — the thing the player buys;
 *   route    how it becomes Rare (Essence or Regal), which Exalted Orbs fill it, whether the last slot is desecrated. The search tries
 *            the choices one factor at a time and keeps the most profitable route;
 *   outcome  every route is played on the real mod pool with the COMMUNITY weights of odds.js. A finished item is priced by the dearest
 *            measured search it satisfies; below the cheapest search it counts as 0. A hopeless item is dropped, as a player would;
 *   price    asking prices from the trade check of "What sells" (the player's own, else the built-in pack of the same league);
 *   cost     poe.ninja prices of what was really spent.
 * Everything here is an estimate: GGG publishes no weights, and asking prices are not sales. Undocumented weights are run at both ends of
 * their range, so results are ranges and the buying limit uses the lower end. A missing price is null, never 0.
 */
(function (root) {
  'use strict';
  const PCL = root.PCL = root.PCL || {};
  const { Data, Parser, Engine, Prices, PriceCheck: PC, ClassValue: CV, Odds } = PCL;
  const ILVL = 82, MAX_AGE = 14 * 864e5, RUNS = 8000, TRY = 2500;
  const PHYS = '165% increased Physical Damage', RES = '+42% to Fire Resistance';
  const STARTS = {
    body_es: [['105% increased Energy Shield'], ['105% increased Energy Shield', RES], ['+58 to Spirit']], body_ev: [['105% increased Evasion Rating'], ['105% increased Evasion Rating', RES], ['+58 to Spirit']],
    helmet: [['95% increased Energy Shield'], ['95% increased Energy Shield', RES], ['95% increased Energy Shield', '+2 to Level of all Minion Skills']],
    gloves: [['Adds 25 to 40 Fire damage to Attacks'], ['Adds 25 to 40 Fire damage to Attacks', '+2 to Level of all Melee Skills']],
    boots: [['35% increased Movement Speed'], ['35% increased Movement Speed', RES]], shield: [['+150 to maximum Life'], ['+150 to maximum Life', RES]],
    focus: [['+1 to Level of all Spell Skills']], belt: [[RES], ['+150 to maximum Life', RES]], ring_attack: [['Adds 25 to 40 Fire damage to Attacks'], ['Adds 25 to 40 Fire damage to Attacks', RES]],
    ring_caster: [['36% increased Cold Damage'], ['36% increased Cold Damage', '19% increased Cast Speed']], amulet: [['+3 to Level of all Projectile Skills'], ['+3 to Level of all Projectile Skills', '+48 to Spirit']],
    quiver: [['Adds 13 to 24 Physical Damage to Attacks']], wand: [['+3 to Level of all Spell Skills']], staff: [['+4 to Level of all Spell Skills']], sceptre: [['+4 to Level of all Minion Skills']]
  };
  const startsOf = d => STARTS[d.id] || [[PHYS]];
  const startText = (d, lines) => 'Item Class: ' + d.cls + '\nRarity: Magic\n' + d.base + '\n--------\nItem Level: ' + ILVL + '\n--------\n' + lines.join('\n');
  const parsed = new Map();
  /** The start item and its pool, or null when a line is not a mod of this base. */
  function itemOf(d, k) {
    const key = d.id + '|' + k; if (parsed.has(key)) return parsed.get(key);
    let r = null; try { const lines = startsOf(d)[k], item = Parser.parse(startText(d, lines)), pool = Data.poolFor ? Data.poolFor(item) : Engine.evaluate(item).pool; if (pool && item.mods.length === lines.length && item.mods.every(m => m.family && m.side)) r = { item, pool }; } catch (e) { r = null; }
    parsed.set(key, r); return r;
  }
  /** The trade search for a start item: Magic, item level, its mods at the low end of their tiers, the other side free. */
  function startSpec(d, k, maxPrice) {
    const p = itemOf(d, k); if (!p) return null;
    const mods = p.item.mods.map((m, i) => {
      const f = p.pool.families.find(x => x.id === m.family), t = f && f.tiers.find(x => x.tier === m.tier); let n = 0;
      const lines = t ? f.text.map(s => s.replace(/#/g, () => String((t.ranges[n++] || [0])[0]))) : m.lines;
      return { index: i, lines, text: lines.join(' / '), side: m.side, exact: true };
    });
    const free = mods.length > 1 ? null : mods[0].side === 'Prefix' ? 'Suffix' : 'Prefix';
    return { itemClass: d.cls === 'Shields' ? 'Tower Shields' : d.cls, tradeCategory: /^(Rings|Amulets|Belts|Quivers)$/.test(d.cls) ? d.tradeCategory : null, baseType: d.base, rarity: 'Magic', rarityOption: 'magic', ilvlMin: ILVL, emptySide: free, maxPrice: maxPrice || null, flags: {}, properties: [], mods };
  }

  // ------------------------------------------------------------------ measured prices
  /** { r (judged), source: 'own' | 'pack', at } or null. */
  function pricesOf(d, own, league, now) {
    const t = now || Date.now();
    if (own && (!league || !own.league || own.league === league)) { const r0 = own.classes[d.id], r = r0 && t - r0.at < MAX_AGE ? CV.judge(d, r0) : null; if (r && r.base.chaos !== null && r.base.sample >= 3) return { r, source: 'own', at: r.at }; }
    const P = PCL.TradePack, c = P && (!league || P.league === league) && P.classes[d.id]; if (!c) return null;
    const x = a => ({ chaos: a[0], total: a[1], sample: Math.min(10, a[1]) }), rec = { at: Date.parse(P.at), rev: d.rev || 1, base: x(c.base), claims: {} };
    for (const k in c.claims) rec.claims[k] = x(c.claims[k]);
    return { r: CV.judge(d, rec), source: 'pack', at: rec.at };
  }

  // ------------------------------------------------------------------ an item as numbers
  const FLAT = /^adds # to # (fire|cold|lightning) damage to attacks$/, scaled = v => (v <= 5 && Number.isInteger(v) ? v : v * 0.9);
  const BK = PC.BUCKETS.filter(b => !b.attr), FIX = ['inc', 'es', 'ev', 'ar', 'pinc', 'pflat', 'as', 'fire', 'cold', 'lightning'].concat(BK.map(b => 'b:' + b.id));
  /** What one mod line adds: [[dimension, multiplier]]; the value is the number of the line ("Adds # to #": the average). */
  function dimsOf(key, one) {
    const out = [];
    if (/^#% increased (armour|evasion|energy shield)/.test(key)) out.push(['inc', 1]);
    const fl = /^# to (?:maximum )?(armour|evasion rating|energy shield)$/.exec(key); if (fl) out.push([{ armour: 'ar', 'evasion rating': 'ev', 'energy shield': 'es' }[fl[1]], 1]);
    if (key === '#% increased physical damage') out.push(['pinc', 1]);
    if (key === 'adds # to # physical damage') out.push(['pflat', 1]);
    if (key === '#% increased attack speed') out.push(['as', 1]);
    const f = FLAT.exec(key); if (f) out.push([f[1], 1]);
    for (const b of BK) { const p = b.parts.find(([re]) => re.test(key)); if (p) out.push(['b:' + b.id, p[1]]); }
    if (one.has(key)) out.push(['o:' + key, 1]);
    return out;
  }
  function compile(d, claim) {
    const spec = CV.specOf(d, claim), eq = PC.equipmentOf(spec, spec.itemClass), need = { eq: {}, sum: {}, one: {}, flat: [] };
    for (const k of Object.keys(eq)) need.eq[k] = eq[k] * 0.9;
    for (const m of spec.mods) for (const l of m.lines) {
      const key = PC.normText(l), v = PC.lineValues(l), avg = /adds # to #/.test(key) ? (v[0] + v[1]) / 2 : v[0] || 0, bs = BK.filter(b => b.parts.some(([re]) => re.test(key)));
      if (bs.length) for (const b of bs) need.sum['b:' + b.id] = (need.sum['b:' + b.id] || 0) + avg * b.parts.find(([re]) => re.test(key))[1];
      else if (FLAT.test(key)) need.flat.push(avg * 0.9); else need.one[key] = scaled(avg);
    }
    for (const k in need.sum) need.sum[k] *= 0.9;
    need.flat.sort((a, b) => b - a); return need;
  }
  /** Everything the runs need for one type: dimensions, families with weights by minimum level, price tiers (dearest first). */
  function model(d, p, tiers) {
    const one = new Set(tiers.flatMap(t => Object.keys(t.need.one))), dim = FIX.concat([...one].map(k => 'o:' + k)), at = Object.fromEntries(dim.map((x, i) => [x, i]));
    const st = (Data.ITEM_BASES[d.base] || {}).base_stats || {}, mid = k => (st[k] ? (st[k].min + st[k].max) / 2 : 0);
    const fam = f => {
      const lines = f.text.map(t => ({ dims: dimsOf(PC.normText(t.replace(/#/g, '1')), one).map(([k, m]) => [at[k], m]), n: (t.match(/#/g) || []).length }));
      return { id: f.id, group: f.group || null, side: f.side, lines, tiers: f.tiers.filter(t => t.ilvl <= ILVL).map((t, i) => ({ lvl: t.ilvl, ranges: t.ranges, w: Odds.weight(f, f.tiers.indexOf(t), d.cls), i })) };
    };
    const fams = p.pool.families.map(fam), special = ((p.pool.specialFamilies && p.pool.specialFamilies.desecrated) || []).map(fam);
    const T = tiers.map(t => ({ t, eq: Object.entries(t.need.eq), sum: Object.entries(t.need.sum).map(([k, v]) => [at[k], v]), one: Object.entries(t.need.one).map(([k, v]) => [at['o:' + k], v]), flat: t.need.flat }));
    const base = { es: mid('energy_shield'), ev: mid('evasion'), ar: mid('armour'), phys: st.physical_damage_max ? (st.physical_damage_min + st.physical_damage_max) / 2 : 0, aps: st.attack_time ? 1000 / st.attack_time : 0 };
    const eqv = (x, k) => k === 'pdps' ? (base.phys + x[5]) * (100 + x[4]) / 100 * 1.2 * base.aps * (100 + x[6]) / 100 : base[k] ? (base[k] + x[k === 'es' ? 1 : k === 'ev' ? 2 : 3]) * (100 + x[0]) / 100 * 1.2 : 0;
    const fit = (x, r) => { for (const [k, v] of r.eq) if (eqv(x, k) < v) return false; for (const [i, v] of r.sum) if (x[i] < v) return false; for (const [i, v] of r.one) if (x[i] < v) return false; if (r.flat.length) { const h = [x[7], x[8], x[9]].sort((a, b) => b - a); for (let i = 0; i < r.flat.length; i++) if (!(h[i] >= r.flat[i])) return false; } return true; };
    /** 0…1: how much of the cheapest search the item already has. */
    const last = T[T.length - 1], near = x => { let s = 0, n = 0; for (const [k, v] of last.eq) { s += Math.min(1, eqv(x, k) / v) * 2; n += 2; } for (const [i, v] of last.sum.concat(last.one)) { s += Math.min(1, x[i] / v); n += 1; } if (last.flat.length) { const h = [x[7], x[8], x[9]].sort((a, b) => b - a); last.flat.forEach((v, i) => { s += Math.min(1, h[i] / v); n += 1; }); } return n ? s / n : 1; };
    return { d, p, T, fams, special, n: dim.length, near, price: x => { for (let i = 0; i < T.length; i++) if (fit(x, T[i])) return i; return -1; }, by: new Map(fams.concat(special).map(f => [f.id, f])) };
  }
  const rng = seed => { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
  const addLines = (x, f, ranges, rnd) => { let k = 0; for (const l of f.lines) { let v = 0; for (let j = 0; j < l.n; j++) { const r = ranges[k++] || [0, 0]; v += r[0] + rnd() * ((r[1] === undefined ? r[0] : r[1]) - r[0]); } if (l.n > 1) v /= l.n; for (const [i, m] of l.dims) x[i] += v * m; } };

  // ------------------------------------------------------------------ routes
  const EX = ['exalted', 'greater-exalted', 'perfect-exalted'], RG = ['regal', 'greater-regal', 'perfect-regal'], AU = [null, 'augment', 'greater-augment', 'perfect-augment'];
  const lvl = id => { const c = Data.currency(id); return (c && c.minModLevel) || 0; };
  const bonesFor = cls => { const kind = /^(Rings|Amulets|Belts)$/.test(cls) ? 'collarbone' : /^(Body Armours|Helmets|Gloves|Boots|Shields|Foci)$/.test(cls) && !/^(Shields|Foci)$/.test(cls) ? 'rib' : /^(Shields)$/.test(cls) ? 'rib' : 'jawbone'; return ['preserved-' + kind, 'ancient-' + kind].filter(id => { const b = Data.bone(id); return b && b.usable !== false; }); };
  /** The choices of a start item. Only items with a known price are offered to the search. */
  function choices(d, k, price) {
    const p = itemOf(d, k), have = new Set(p.item.mods.map(m => m.family)), grp = new Set(p.item.mods.map(m => m.group)), cost = id => price(id);
    const ess = (Data.ESSENCES || []).filter(e => e.on === 'Magic' && e.grade === 'greater' && e.byClass && e.byClass[d.cls] && !have.has(e.family) && !(p.pool.families.find(f => f.id === e.family) && grp.has(p.pool.families.find(f => f.id === e.family).group)) && cost(e.id) !== null);
    const known = a => a.filter(x => x === null || cost(x) !== null);
    return { rare: ess.map(e => e.id).concat(known(RG)), aug: p.item.mods.length > 1 ? [null] : known(AU), ex: known(EX), side: [null].concat(known(['omen-sinistral-exaltation', 'omen-dextral-exaltation'])), bone: [null].concat(known(bonesFor(d.cls))), rune: socketsOf(d.cls) && cost(RUNE.orb) !== null && cost(RUNE.rune) !== null };
  }
  /** Iron Runes count in the trade site's defence search: +18% per socket of armour, as in the app's own final step. */
  const RUNE = { orb: 'artificer_s_orb', rune: 'greater_iron_rune', inc: 18 }, socketsOf = cls => (cls === 'Body Armours' ? 2 : /^(Helmets|Gloves|Boots|Shields)$/.test(cls) ? 1 : 0);
  const isRegal = id => RG.includes(id);
  /** The route as countable components — for the cost and for the text. */
  function partsOf(r, k, d) {
    const n = itemOf(d, k).item.mods.length + (r.aug ? 1 : 0) + 1, free = 6 - n - (r.bone ? 1 : 0), out = [];
    if (r.aug) out.push({ kind: 'augment', ids: [r.aug], qty: 1 });
    out.push({ kind: isRegal(r.rare) ? 'regal' : 'essence', ids: [r.rare], qty: 1 });
    if (r.side && free > 0) out.push({ kind: 'exalt', ids: [r.side, r.ex], qty: 1, side: /sinistral/.test(r.side) ? 'Prefix' : 'Suffix' });
    if (free - (r.side ? 1 : 0) > 0) out.push({ kind: 'exalt', ids: [r.ex], qty: free - (r.side ? 1 : 0) });
    if (r.bone) out.push({ kind: 'desecrate', ids: [r.bone], qty: 1 });
    if (r.rune) out.push({ kind: 'rune', ids: [RUNE.orb, RUNE.rune], qty: socketsOf(d.cls) });
    return out;
  }

  /** Plays one route. hiW: which end of the undocumented weights (null = middle). stop: table of worthless states from a first pass. */
  function play(M, k, r, price, runs, seed, hiW) {
    const { d, T } = M, start = M.p.item.mods, x0 = new Float64Array(M.n), rnd0 = rng(1);
    for (const m of start) { const f = M.by.get(m.family), t = (M.p.pool.families.find(z => z.id === m.family) || {}).tiers.find(z => z.tier === m.tier); addLines(x0, f, t.ranges.map(z => [z[0], z[0]]), rnd0); } // the lowest roll of the tier: that is what the search finds
    const W = w => hiW === null ? (w[0] + w[1]) / 2 : w[hiW ? 1 : 0];
    const list = {}; const at = min => list[min] = list[min] || M.fams.map(f => { const ts = f.tiers.filter(t => t.lvl >= min); return { f, ts, w: ts.reduce((a, t) => a + W(t.w), 0) }; }).filter(e => e.w > 0);
    const parts = partsOf(r, k, d), ops = []; for (const p of parts) for (let i = 0; i < p.qty; i++) ops.push({ kind: p.kind, id: p.ids[p.ids.length - 1], side: p.side || null, cost: p.ids.reduce((a, id) => a + price(id), 0) });
    const left = ops.map((o, i) => ops.slice(i).reduce((a, z) => a + z.cost, 0));
    const ess = !isRegal(r.rare) ? Data.essence(r.rare) : null, ef = ess && M.by.get(ess.family), er = ess && ((ess.rangesByClass && ess.rangesByClass[d.cls]) || [ess.byClass[d.cls]]);
    const pass = (n, s, table, learn) => {
      const rnd = rng(s), hit = new Array(T.length + 1).fill(0), spentAll = []; let gain = 0, spent = 0;
      for (let q = 0; q < n; q++) {
        const x = Float64Array.from(x0), ids = new Set(start.map(m => m.family)), gr = new Set(start.map(m => m.group).filter(Boolean)); let P = start.filter(m => m.side === 'Prefix').length, S = start.length - P, cap = 1, cost = 0, dead = false; const seen = [];
        const put = (f, ranges) => { ids.add(f.id); if (f.group) gr.add(f.group); if (f.side === 'Prefix') P++; else S++; addLines(x, f, ranges, rnd); };
        const clash = f => ids.has(f.id) || (f.group && gr.has(f.group));
        const add = (only, min) => {
          const okP = P < cap && only !== 'Suffix', okS = S < cap && only !== 'Prefix'; let tot = 0; const l = at(min); for (const e of l) if ((e.f.side === 'Prefix' ? okP : okS) && !clash(e.f)) tot += e.w; if (!tot) return;
          let z = rnd() * tot; for (const e of l) if ((e.f.side === 'Prefix' ? okP : okS) && !clash(e.f)) { z -= e.w; if (z <= 0) { let y = rnd() * e.w; for (const t of e.ts) { y -= W(t.w); if (y <= 0) { put(e.f, t.ranges); return; } } put(e.f, e.ts[e.ts.length - 1].ranges); return; } }
        };
        for (let i = 0; i < ops.length; i++) {
          const o = ops[i];
          if (i && o.kind !== 'rune' || i && ops[i - 1].kind !== 'rune') { const key = i + '|' + Math.min(9, Math.floor(M.near(x) * 10)) + '|' + P + '|' + S; if (table) { const c = table.get(key); if (c && c[1] >= 80 && c[0] / c[1] <= left[i]) { dead = true; break; } } else seen.push(key); }
          cost += o.cost;
          if (o.kind === 'augment') add(null, lvl(o.id));
          else if (o.kind === 'regal') { cap = 3; add(null, lvl(o.id)); }
          else if (o.kind === 'essence') { cap = 3; if (ef && !clash(ef)) put(ef, er); }
          else if (o.kind === 'exalt') add(o.side, lvl(o.id));
          else if (o.kind === 'rune') x[0] += RUNE.inc;
          else if (o.kind === 'desecrate') {
            const side = P < 3 && S < 3 ? (rnd() < 0.5 ? 'Prefix' : 'Suffix') : P < 3 ? 'Prefix' : 'Suffix', min = (Data.bone(o.id) || {}).minModLevel || 0, fs = M.fams.concat(M.special).filter(f => f.side === side && !clash(f) && f.tiers.some(t => t.lvl >= min)); let best = null;
            for (let j = 0; j < 3 && fs.length; j++) { const f = fs.splice(Math.floor(rnd() * fs.length), 1)[0], ts = f.tiers.filter(t => t.lvl >= min), t = ts[Math.floor(rnd() * ts.length)], y = Float64Array.from(x); addLines(y, f, t.ranges, rnd); const yr = r.rune ? Float64Array.from(y) : y; if (r.rune) yr[0] += RUNE.inc * socketsOf(d.cls); const v = M.price(yr), z = v < 0 ? 0 : T[v].t.chaos; if (!best || z > best.z) best = { z, y }; }
            if (best) x.set(best.y);
          }
        }
        const v = dead ? -1 : M.price(x), z = v < 0 ? 0 : T[v].t.chaos; hit[v < 0 ? T.length : v]++; gain += z; spent += cost; spentAll.push(z - cost); if (learn) for (const key of seen) { const c = learn.get(key) || [0, 0]; c[0] += z; c[1]++; learn.set(key, c); }
      }
      return { ev: gain / n, cost: spent / n, net: (gain - spent) / n, hit: hit.map(h => h / n), nets: spentAll };
    };
    const learn = new Map(); pass(runs, seed + 77, null, learn);
    return pass(runs, seed, learn, null);
  }
  /** Best route of one start item: every factor in turn, twice, with the same random numbers for a fair comparison. */
  function search(M, k, price) {
    const c = choices(M.d, k, price); if (!c.rare.length || !c.ex.length) return null;
    let r = { rare: c.rare[0], aug: c.aug[0], ex: c.ex[Math.min(1, c.ex.length - 1)], side: null, bone: c.bone[c.bone.length > 1 ? 1 : 0], rune: c.rune }, best = play(M, k, r, price, TRY, 5, null).net;
    for (let sweep = 0; sweep < 2; sweep++) { let moved = false; for (const f of ['rare', 'ex', 'side', 'bone', 'aug']) for (const v of c[f]) { if (v === r[f]) continue; const t = Object.assign({}, r, { [f]: v }), n = play(M, k, t, price, TRY, 5, null).net; if (n > best + 1e-9) { best = n; r = t; moved = true; } } if (!moved) break; }
    return r;
  }

  /**
   * One item type. o: { book, manual, own (stored trade check), league, now, basePrices: { 'helmet|0': Chaos } }.
   * state: ok · no-price (not checked on the trade) · no-currency (no poe.ninja prices) · no-odds (caster weapons: nobody measured Prefix weights) · no-plan.
   */
  function evaluate(d, o) {
    const out = { id: d.id, state: 'ok', source: null, at: null, normal: null, best: null, options: [], pick: null };
    const m = pricesOf(d, o.own, o.league, o.now); if (!m) { out.state = 'no-price'; return out; }
    out.source = m.source; out.at = m.at; out.normal = m.r.base.chaos;
    const tiers = [{ id: 'base', label: d.profileLabel, chaos: m.r.base.chaos, need: compile(d, null) }];
    for (const cl of d.claims) { const x = m.r.claims[cl.id]; if (x && x.chaos > m.r.base.chaos && x.sample >= 3) tiers.push({ id: cl.id, label: cl.label, chaos: x.chaos, need: compile(d, cl) }); }
    tiers.sort((a, b) => b.chaos - a.chaos); if (tiers[0].id !== 'base') out.best = { label: tiers[0].label, chaos: tiers[0].chaos };
    if (/^(Wands|Staves|Sceptres|Foci)$/.test(d.cls)) { out.state = 'no-odds'; return out; }
    const memo = new Map(), price = id => { if (!memo.has(id)) { const r = Data.currency(id) || Data.omen(id) || Data.essence(id) || Data.bone(id), u = r && o.book && o.book.sets.length ? Prices.unitPrice(o.book, { id, name: r.name, type: 'currency', qty: 1 }, o.manual) : null; memo.set(id, u ? u.chaos : null); } return memo.get(id); };
    if (price('exalted') === null) { out.state = 'no-currency'; return out; }
    startsOf(d).forEach((lines, k) => {
      const p = itemOf(d, k); if (!p) return;
      const M = model(d, p, tiers), route = search(M, k, price); if (!route) return;
      const a = play(M, k, route, price, RUNS, 9, false), b = play(M, k, route, price, RUNS, 9, true), low = a.net <= b.net ? a : b, high = low === a ? b : a;
      const key = d.id + '|' + k, typed = o.basePrices && o.basePrices[key], meas = m.r.starts && m.r.starts[k], base = typed && typeof typed.chaos === 'number' ? typed.chaos : meas && meas.chaos !== null && meas.sample >= 3 ? meas.chaos : null;
      out.options.push({ k, lines, route, noRune: !route.rune && socketsOf(d.cls) > 0, parts: partsOf(route, k, d), cost: low.cost, ev: { lo: low.ev, hi: high.ev }, limit: Math.max(0, low.net), base, baseFrom: typed ? 'typed' : base !== null ? 'trade' : null,
        profit: { lo: low.net - (base || 0), hi: high.net - (base || 0), beforeBase: base === null }, pays: low.nets.filter(z => z > (base || 0)).length / RUNS,
        outcomes: tiers.map((t, i) => ({ label: t.label, chaos: t.chaos, share: low.hit[i] })).concat([{ label: null, chaos: 0, share: low.hit[tiers.length] }]) });
    });
    if (!out.options.length) { out.state = 'no-plan'; return out; }
    for (const q of out.options) q.risk = q.limit <= 0 ? 'loss' : q.pays >= 0.5 ? 'low' : q.pays >= 0.2 ? 'mid' : 'high';
    const mid = q => q.profit.lo + q.profit.hi, known = out.options.filter(q => q.base !== null).sort((a, b) => mid(b) - mid(a)), simple = out.options.filter(q => q.limit > 0);
    // a known base price decides; else the base that leaves the most room, else the best of the bad
    out.pick = known.length && known[0].profit.lo > 0 ? known[0].k : simple.length ? simple.sort((a, b) => b.limit - a.limit)[0].k : out.options.slice().sort((a, b) => mid(b) - mid(a))[0].k;
    return out;
  }
  const picked = r => r.options.find(q => q.k === r.pick) || null;
  const score = r => { const q = picked(r); return q ? (q.limit > 0 ? 1e6 : 0) + (q.profit.beforeBase ? q.limit / 2 : (q.profit.lo + q.profit.hi) / 2) : r.state === 'no-price' ? -2e6 : -1e6; }; // an unknown base price: half of the room is assumed to go to the seller — for the order only
  const order = rows => rows.slice().sort((a, b) => score(b) - score(a));
  function rank(o, onRow) { const rows = []; for (const d of CV.CLASSES) { rows.push(evaluate(d, o)); if (onRow) onRow(rows.length, CV.CLASSES.length); } return order(rows); }
  PCL.Radar = { STARTS, ILVL, startsOf, startText, itemOf, startSpec, pricesOf, compile, model, play, search, partsOf, choices, evaluate, picked, order, rank };
  if (typeof module !== 'undefined' && module.exports) module.exports = PCL.Radar;
})(typeof globalThis !== 'undefined' ? globalThis : this);
