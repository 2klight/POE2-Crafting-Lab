/* PoE2 Crafting Lab — OMEN OPTIMIZER (Omen Combination Search for Exalted Orb steps).
 * Enumerates every valid combination of Exaltation Omens (and two-orb sequences) for the slots that are still
 * open, and compares them. Nothing here is a game probability: PoE2 spawn weights are not published, so the
 * "model" figures use the app's declared weight model (every eligible tier weight 1, see Data.WEIGHT_MODEL)
 * and are labelled as such. Rules (sources: Mobalytics omen guide, Brandon omens / finish-an-item, PoE2DB):
 *   - Sinistral / Dextral Exaltation: the next Exalted Orb adds only Prefixes / only Suffixes.
 *   - Greater Exaltation: the next Exalted Orb adds two random modifiers; sides are not guaranteed.
 *   - Greater + Dextral: two Suffixes (Mobalytics example). Greater + Sinistral: two Prefixes — symmetric
 *     reading, not shown by an explicit source example (confidence: inferred).
 *   - With fewer than two valid open slots the behaviour of Greater is not documented → treated as invalid.
 *   - A side Omen is pointless when the other side has no free slot (the orb can only go there anyway).
 */
(function (root) {
  'use strict';
  const _T = s => (globalThis.PCL && globalThis.PCL.I18N ? globalThis.PCL.I18N.T(s) : s);
  const PCL = root.PCL = root.PCL || {};
  const Data = PCL.Data || (typeof require !== 'undefined' ? require('./data.js') : null);

  const SIDES = ['Prefix', 'Suffix'];
  const SIDE_OMEN = { Prefix: 'omen-sinistral-exaltation', Suffix: 'omen-dextral-exaltation' };
  const GREATER = 'omen-greater-exaltation';
  const ORB = { normal: 'exalted', greater: 'greater-exalted', perfect: 'perfect-exalted' };
  const MIN_LEVEL = { normal: 0, greater: 35, perfect: 50 };

  // One operation = one Exalted Orb with a set of omens.
  const op = (omens, adds, side) => ({ omens, adds, side: side || null });
  // Every candidate route for one planning step. Two-orb sequences are compared against single-orb combos.
  const ROUTES = [
    { id: 'ex', label: 'Exalted Orb', ops: [op([], 1)] },
    { id: 'dex', label: 'Dextral + Exalted', ops: [op([SIDE_OMEN.Suffix], 1, 'Suffix')] },
    { id: 'sin', label: 'Sinistral + Exalted', ops: [op([SIDE_OMEN.Prefix], 1, 'Prefix')] },
    { id: 'gr', label: 'Greater + Exalted', ops: [op([GREATER], 2)] },
    { id: 'gr_dex', label: 'Greater + Dextral + Exalted', ops: [op([GREATER, SIDE_OMEN.Suffix], 2, 'Suffix')] },
    { id: 'gr_sin', label: 'Greater + Sinistral + Exalted', ops: [op([GREATER, SIDE_OMEN.Prefix], 2, 'Prefix')], inferred: true },
    { id: 'ex_ex', label: _T('Exalted, затем Exalted'), ops: [op([], 1), op([], 1)] },
    { id: 'dex_dex', label: _T('Dextral + Exalted, затем Dextral + Exalted'), ops: [op([SIDE_OMEN.Suffix], 1, 'Suffix'), op([SIDE_OMEN.Suffix], 1, 'Suffix')] },
    { id: 'sin_sin', label: _T('Sinistral + Exalted, затем Sinistral + Exalted'), ops: [op([SIDE_OMEN.Prefix], 1, 'Prefix'), op([SIDE_OMEN.Prefix], 1, 'Prefix')] },
    { id: 'dex_ex', label: _T('Dextral + Exalted, затем Exalted'), ops: [op([SIDE_OMEN.Suffix], 1, 'Suffix'), op([], 1)] },
    { id: 'sin_ex', label: _T('Sinistral + Exalted, затем Exalted'), ops: [op([SIDE_OMEN.Prefix], 1, 'Prefix'), op([], 1)] },
    { id: 'sin_dex', label: _T('Sinistral + Exalted, затем Dextral + Exalted'), ops: [op([SIDE_OMEN.Prefix], 1, 'Prefix'), op([SIDE_OMEN.Suffix], 1, 'Suffix')] }
  ];

  /**
   * Families that an Exalted Orb of the given grade can add, per side.
   * pool: Data pool; present: Set of groups already on the item; ilvl: item level.
   * Each family carries its eligible tier count = its weight under the equal-weight-per-tier model.
   */
  function eligibleFamilies(pool, present, ilvl, grade) {
    const rec = PCL.Data && PCL.Data.currency(ORB[grade || 'normal']);
    const min = rec && typeof rec.minModLevel === 'number' ? rec.minModLevel : MIN_LEVEL[grade || 'normal'] || 0; // from the game data when imported
    const out = { Prefix: [], Suffix: [] };
    if (!pool) return null;
    for (const f of pool.families) {
      if (present.has(f.group) || present.has(f.id)) continue;
      const tiers = f.tiers.filter(t => (!ilvl || t.ilvl <= ilvl) && t.ilvl >= min).length;
      if (tiers) out[f.side].push({ id: f.id, group: f.group, category: f.category, tiers });
    }
    return out;
  }

  /**
   * Exact enumeration of one route under the weight model.
   * state: { free:{Prefix,Suffix}, needs:{Prefix:{cat:n}, Suffix:{cat:n}}, fams:{Prefix:[...],Suffix:[...]} }
   * Returns P(every add useful), E[useful adds], P(a needed slot is taken by a non-target mod), P(every add lands
   * on a side that still needs a mod), and a per-family appearance map.
   */
  function enumerate(state, route) {
    const res = { pAll: 0, eUseful: 0, pSpoil: 0, pSide: 0, pInvalid: 0, outcomes: {} };
    const adds = [];
    route.ops.forEach((o, i) => { for (let k = 0; k < o.adds; k++) adds.push({ op: i, side: o.side }); });
    const walk = (k, p, free, needs, used, useful, spoiled, sideOk) => {
      if (k === adds.length) {
        if (useful === adds.length) res.pAll += p;
        res.eUseful += p * useful; if (spoiled) res.pSpoil += p; if (sideOk) res.pSide += p;
        return;
      }
      const a = adds[k];
      const sides = SIDES.filter(s => free[s] > 0 && (!a.side || a.side === s));
      const cands = [];
      for (const s of sides) for (const f of state.fams[s]) if (!used.has(f.group)) cands.push({ s, f });
      const W = cands.reduce((t, c) => t + c.f.tiers, 0);
      if (!W) { res.pInvalid += p; return; }
      for (const c of cands) {
        const q = p * c.f.tiers / W;
        const need = needs[c.s][c.f.category] || 0;
        const sideNeed = Object.values(needs[c.s]).reduce((t, v) => t + v, 0);
        const ok = need > 0;
        const nn = { Prefix: Object.assign({}, needs.Prefix), Suffix: Object.assign({}, needs.Suffix) };
        if (ok) nn[c.s][c.f.category] = need - 1;
        const nf = Object.assign({}, free); nf[c.s] -= 1;
        // A non-target mod spoils the item when it takes a slot that a target still needed.
        const spoil = !ok && nf[c.s] < sideNeed;
        res.outcomes[c.f.id] = (res.outcomes[c.f.id] || 0) + q;
        const u = new Set(used); u.add(c.f.group);
        walk(k + 1, q, nf, nn, u, useful + (ok ? 1 : 0), spoiled || spoil, sideOk && sideNeed > 0);
      }
    };
    walk(0, 1, state.free, state.needs, new Set(), 0, false, true);
    return res;
  }

  const count = o => Object.values(o).reduce((t, v) => t + v, 0);

  /**
   * Logical side allocation of a route, without any weights: every way its adds can be split between Prefix and
   * Suffix given the free slots and the side Omens. For each split: how many adds land on a side that still needs
   * a target, which needs stay unmet, and whether an add lands on a side that needs nothing (a non-target slot).
   */
  function sidePatterns(state, route) {
    const out = new Map();
    const walk = (i, k, free, placed) => {
      if (i === route.ops.length) {
        const key = 'P' + placed.Prefix + 'S' + placed.Suffix;
        if (!out.has(key)) {
          const need = { Prefix: count(state.needs.Prefix), Suffix: count(state.needs.Suffix) };
          const unmet = { Prefix: Math.max(0, need.Prefix - placed.Prefix), Suffix: Math.max(0, need.Suffix - placed.Suffix) };
          const extra = { Prefix: Math.max(0, placed.Prefix - need.Prefix), Suffix: Math.max(0, placed.Suffix - need.Suffix) };
          out.set(key, { Prefix: placed.Prefix, Suffix: placed.Suffix, unmet, extra, coversNeeds: !unmet.Prefix && !unmet.Suffix || (placed.Prefix + placed.Suffix) < (need.Prefix + need.Suffix) && !extra.Prefix && !extra.Suffix,
            sameSide: (placed.Prefix === 0 || placed.Suffix === 0) && placed.Prefix + placed.Suffix > 1, wasted: extra.Prefix + extra.Suffix });
        }
        return;
      }
      const o = route.ops[i];
      if (k === o.adds) return walk(i + 1, 0, free, placed);
      const sides = SIDES.filter(sd => free[sd] > 0 && (!o.side || o.side === sd));
      if (!sides.length) return walk(route.ops.length, 0, free, placed);
      for (const sd of sides) walk(i, k + 1, Object.assign({}, free, { [sd]: free[sd] - 1 }), Object.assign({}, placed, { [sd]: placed[sd] + 1 }));
    };
    walk(0, 0, Object.assign({}, state.free), { Prefix: 0, Suffix: 0 });
    return [...out.values()];
  }

  /** Structural checks that do not depend on the weight model. */
  function structure(state, route) {
    const free = Object.assign({}, state.free);
    const needLeft = { Prefix: count(state.needs.Prefix), Suffix: count(state.needs.Suffix) };
    const issues = [];
    let guaranteed = true, redundant = false, feasible = true;
    for (const o of route.ops) {
      const sides = SIDES.filter(s => free[s] > 0 && (!o.side || o.side === s));
      const slots = sides.reduce((t, s) => t + free[s], 0);
      const distinct = state.fams ? sides.reduce((t, s) => t + state.fams[s].length, 0) : Infinity;
      if (o.adds === 2 && slots < 2) { feasible = false; issues.push(_T('Greater Exaltation требует двух допустимых свободных слотов') + (o.side ? ' (' + o.side + ')' : '') + _T(' — с одним слотом поведение не задокументировано.')); }
      if (!slots) { feasible = false; issues.push(_T('Нет свободного ') + (o.side || _T('слота')) + '.'); }
      if (o.adds > distinct) { feasible = false; issues.push(_T('Недостаточно совместимых групп модов для ') + o.adds + _T(' добавлений (группы уже заняты).')); }
      if (o.side) {
        const other = o.side === 'Prefix' ? 'Suffix' : 'Prefix';
        if (free[other] === 0) { redundant = true; issues.push((o.side === 'Prefix' ? 'Sinistral' : 'Dextral') + _T(' Exaltation лишний: на другой стороне нет свободного слота, Exalted Orb и так добавит ') + o.side + '.'); }
      }
      // Does every add of this op land on a side that still needs a target?
      if (o.side) {
        if (needLeft[o.side] < o.adds) guaranteed = false;
        needLeft[o.side] = Math.max(0, needLeft[o.side] - o.adds); free[o.side] -= Math.min(o.adds, free[o.side]);
      } else {
        const open = SIDES.filter(s => free[s] > 0);
        // With one free slot on each side, two adds are forced one per side.
        if (o.adds === 2 && open.length === 2 && free.Prefix === 1 && free.Suffix === 1) {
          for (const s of open) { if (needLeft[s] < 1) guaranteed = false; needLeft[s] = Math.max(0, needLeft[s] - 1); free[s] -= 1; }
        } else {
          for (let k = 0; k < o.adds; k++) {
            const opn = SIDES.filter(s => free[s] > 0);
            if (opn.some(s => needLeft[s] < 1) || (o.adds === 2 && opn.length === 1 && needLeft[opn[0]] < 2 && k === 0)) guaranteed = false;
            // which side gets it is random — reduce the larger need for the projection
            const s = opn.sort((a, b) => needLeft[b] - needLeft[a])[0]; if (!s) break;
            needLeft[s] = Math.max(0, needLeft[s] - 1); free[s] -= 1;
          }
        }
      }
    }
    return { feasible, redundant, guaranteed, issues };
  }

  function resources(route, grade) {
    const omens = {}, orb = ORB[grade || 'normal'];
    for (const o of route.ops) for (const id of o.omens) omens[id] = (omens[id] || 0) + 1;
    const nOmens = count(omens), nOrbs = route.ops.length;
    return { omens, orb, nOmens, nOrbs, total: nOmens + nOrbs, ops: route.ops.length };
  }

  function priceOf(id, prices) { const v = prices && prices[id]; return typeof v === 'number' && isFinite(v) ? v : null; }

  /**
   * Compare every route for the current open slots.
   * input: { free, needs, fams, grade, mode:'resource'|'cost', prices, maxAdds }
   */
  function search(input) {
    const grade = input.grade || 'normal', mode = input.mode || 'resource';
    const needTotal = count(input.needs.Prefix) + count(input.needs.Suffix);
    const freeTotal = input.free.Prefix + input.free.Suffix;
    const results = ROUTES.map(route => {
      const st = structure(input, route);
      const res = resources(route, grade);
      const adds = route.ops.reduce((t, o) => t + o.adds, 0);
      const model = st.feasible && input.fams ? enumerate(input, route) : null;
      const usefulSlots = Math.min(adds, needTotal || adds);
      let cost = null, missingPrices = [];
      if (input.prices) {
        let c = 0;
        const lines = Object.entries(res.omens).concat([[res.orb, res.nOrbs]]);
        for (const [id, q] of lines) { const p = priceOf(id, input.prices); if (p === null) missingPrices.push(id); else c += p * q; }
        cost = missingPrices.length ? null : c;
      }
      return {
        id: route.id, label: route.label, inferred: !!route.inferred, ops: route.ops, adds,
        feasible: st.feasible, redundant: st.redundant, guaranteedSides: st.guaranteed, issues: st.issues,
        resources: res, perSlot: res.total / Math.max(1, usefulSlots), opsPerSlot: res.ops / Math.max(1, usefulSlots),
        fillsTwo: adds === 2 && st.feasible, overshoot: adds > Math.max(needTotal, 0) && adds > 1,
        model: model && { pAllUseful: model.pAll, expectedUseful: model.eUseful, pSpoil: model.pSpoil, pSideOk: model.pSide, outcomes: model.outcomes, invalid: model.pInvalid },
        cost, missingPrices, patterns: st.feasible ? sidePatterns(input, route) : [],
        costPerUseful: cost !== null && model && model.eUseful > 0 ? cost / model.eUseful : null
      };
    });
    // A route that adds more mods than there are targets left is only fine when the extra goes to an open (6/6) slot.
    // A route whose adds can all land on one side while the other side still needs a target does not control the sides.
    for (const r of results) { r.sameSideRisk = r.patterns.some(p => p.sameSide && (p.unmet.Prefix || p.unmet.Suffix) && p.wasted > 0); r.sidesControlled = r.patterns.length > 0 && r.patterns.every(p => !p.wasted); if (r.sameSideRisk) r.guaranteedSides = false; }
    for (const r of results) if (r.adds > needTotal && needTotal > 0 && r.adds > 1) { r.guaranteedSides = false; r.issues.push(_T('Второй мод займёт слот без цели — Greater/второй Exalted не нужен для одной недостающей характеристики.')); }
    const allPriced = results.filter(r => r.feasible).every(r => r.cost !== null);
    const effMode = mode === 'cost' && allPriced ? 'cost' : 'resource';
    const key = r => [r.feasible ? 0 : 1, r.redundant ? 1 : 0, r.guaranteedSides ? 0 : 1, r.overshoot ? 1 : 0,
      effMode === 'cost' ? (r.costPerUseful === null ? Infinity : r.costPerUseful) : r.perSlot, r.opsPerSlot, r.inferred ? 1 : 0, -(r.model ? r.model.expectedUseful : 0)];
    const cmp = (a, b) => { const ka = key(a), kb = key(b); for (let i = 0; i < ka.length; i++) if (ka[i] !== kb[i]) return ka[i] < kb[i] ? -1 : 1; return 0; };
    const ranked = results.slice().sort(cmp);
    const best = ranked.find(r => r.feasible && !r.redundant) || null;
    return {
      ranked, best, mode: effMode, requestedMode: mode,
      costNote: mode === 'cost' && !allPriced ? _T('Не у всех ресурсов указана цена — сравнение по количеству ресурсов; какой вариант дешевле, не утверждается.') : null,
      needTotal, freeTotal, grade, basis: Data.WEIGHT_MODEL ? Data.WEIGHT_MODEL.note : 'equal weight per tier',
      gameProbability: 'unknown'
    };
  }

  /** Build the search input from a real (parsed) item and the engine's target slots. */
  function inputFromItem(item, an, opts = {}) {
    const cap = Data.capacityFor(item.itemClass, item.rarity);
    if (!cap || item.rarity !== 'Rare') return null;
    const free = { Prefix: Math.max(0, cap.maxPrefixes - item.counts.prefixes), Suffix: Math.max(0, cap.maxSuffixes - item.counts.suffixes) };
    const present = new Set(item.mods.map(m => m.group).filter(Boolean));
    const fams = eligibleFamilies(item.pool, present, item.itemLevel, opts.grade);
    if (!fams) return null;
    const needs = { Prefix: {}, Suffix: {} };
    for (const side of SIDES) {
      const slots = (an.target[side] || []).filter(s => s.category && !s.existing && s.existing !== 0 && s.kind !== 'open');
      for (const s of slots) needs[side][s.category] = (needs[side][s.category] || 0) + 1;
      // never need more than the free slots on that side
      let over = count(needs[side]) - free[side];
      for (const k of Object.keys(needs[side]).reverse()) { while (over > 0 && needs[side][k] > 0) { needs[side][k]--; over--; } }
    }
    if (opts.needs) for (const side of SIDES) if (opts.needs[side]) needs[side] = Object.assign({}, opts.needs[side]);
    return { free, needs, fams, grade: opts.grade || 'normal', mode: opts.mode, prices: opts.prices };
  }

  function explain(r) {
    if (!r) return _T('Подходящей комбинации нет.');
    const parts = [r.label + ': ' + r.resources.total + _T(' ресурса(ов), ') + r.resources.ops + _T(' применени') + (r.resources.ops === 1 ? _T('е') : _T('я')) + _T(' валюты, добавляет ') + r.adds + '.'];
    if (r.guaranteedSides) parts.push(_T('Все добавленные моды попадут на стороны, где нужна цель.')); else parts.push(_T('Сторона добавленных модов не гарантирует цель.'));
    if (r.inferred) parts.push(_T('Greater + Sinistral: по симметрии с подтверждённым Greater + Dextral (явного примера в источниках нет).'));
    return parts.join(' ');
  }

  const Omens = { search, enumerate, structure, sidePatterns, eligibleFamilies, inputFromItem, explain, ROUTES, SIDE_OMEN, GREATER, ORB, MIN_LEVEL };
  PCL.Omens = Omens;
  if (typeof module !== 'undefined' && module.exports) module.exports = Omens;
})(typeof globalThis !== 'undefined' ? globalThis : this);
