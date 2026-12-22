/* PoE2 Crafting Lab — CALCULATOR + SIMULATOR
 * Requirement groups follow Craft of Exile's documented semantics:
 *   AND  — all requirements (or "X of Y") must match; tier/value use ">=" (tier X or better).
 *   OR   — each OR group is an entirely separate valid success option.
 *   NOT  — success fails if any requirement matches; tier/value use "<=".
 * Result kinds are never mixed: exact | estimated | simulation | unknown.
 */
(function (root) {
  'use strict';
  const _T = s => (globalThis.PCL && globalThis.PCL.I18N ? globalThis.PCL.I18N.T(s) : s);
  const PCL = root.PCL = root.PCL || {};
  const Data = PCL.Data || (typeof require !== 'undefined' ? require('./data.js') : null);
  const Emulator = PCL.Emulator || (typeof require !== 'undefined' ? require('./emulator.js') : null);
  const Engine = () => PCL.Engine || (typeof require !== 'undefined' ? require('./engine.js') : null);

  // ------------------------------------------------------------------ requirements
  function matchReq(item, req, mode) {
    const cmpTier = (t) => req.tier === undefined || req.tier === null ? true : t !== null && (mode === 'NOT' ? t >= req.tier : t <= req.tier);
    const cmpVal = (v) => req.value === undefined || req.value === null ? true : v !== undefined && (mode === 'NOT' ? v <= req.value : v >= req.value);
    switch (req.kind) {
      case 'mod': return item.mods.some(m => !m.unrevealed && (req.family ? m.family === req.family : true) && (req.category ? m.category === req.category : true) && (!req.side || m.side === req.side) && cmpTier(m.tier) && cmpVal(m.values[0]) && (req.desecrated === undefined || !!m.desecrated === req.desecrated) && (req.fractured === undefined || !!m.fractured === req.fractured));
      case 'meta': {
        const c = item.counts, cap = Data.capacityFor(item.itemClass, item.rarity) || { maxPrefixes: 0, maxSuffixes: 0, max: 0 };
        const v = { affixes: c.explicit, prefixes: c.prefixes, suffixes: c.suffixes, openAffixes: cap.max - c.explicit, openPrefixes: cap.maxPrefixes - c.prefixes, openSuffixes: cap.maxSuffixes - c.suffixes }[req.key];
        return req.op === '<=' ? v <= req.value : req.op === '==' ? v === req.value : v >= req.value;
      }
      case 'flag': {
        const v = { desecrated: item.desecration.present, unrevealed: item.desecration.unrevealed.length > 0, fractured: item.mods.some(m => m.fractured), corrupted: item.flags.corrupted }[req.flag];
        return !!v === (req.value !== false);
      }
      case 'rarity': return item.rarity === req.value;
      case 'itemLevel': return (item.itemLevel || 0) >= req.value;
      default: return false;
    }
  }
  function groupMatches(item, g) {
    const hits = g.reqs.filter(r => matchReqExt(item, r, g.type)).length;
    if (g.type === 'NOT') return hits > 0;
    const need = g.count ? g.count : g.reqs.length;
    return hits >= need;
  }
  function evaluate(item, setup) {
    const groups = setup.groups || [];
    if (groups.filter(g => g.type === 'NOT').some(g => groupMatches(item, g))) return false;
    const ands = groups.filter(g => g.type === 'AND'), ors = groups.filter(g => g.type === 'OR');
    if (ors.some(g => groupMatches(item, g))) return true;
    if (!ands.length) return false;
    return ands.every(g => groupMatches(item, g));
  }
  function validate(setup) {
    const errs = [];
    if (!setup || !Array.isArray(setup.groups) || !setup.groups.length) errs.push(_T('Нет ни одной группы требований.'));
    else {
      if (!setup.groups.some(g => g.type !== 'NOT')) errs.push(_T('Нужна хотя бы одна группа AND или OR.'));
      setup.groups.forEach((g, i) => { if (!['AND', 'OR', 'NOT'].includes(g.type)) errs.push(_T('Группа ') + (i + 1) + _T(': тип ') + g.type + _T(' не поддерживается.')); if (!g.reqs || !g.reqs.length) errs.push(_T('Группа ') + (i + 1) + _T(' пуста.')); if (g.count && g.count > g.reqs.length) errs.push(_T('Группа ') + (i + 1) + _T(': X больше Y.')); });
    }
    return errs;
  }

  /** Default goal = the engine's 6/6 target (every target slot filled by its category). */
  function goalFromTarget(an) {
    const reqs = [];
    for (const side of ['Prefix', 'Suffix']) for (const s of an.target[side]) if (s.category && s.kind !== 'open' && s.kind !== 'filler') reqs.push({ kind: 'mod', category: s.category, side, label: (Data.CATEGORY_LABELS[s.category] || s.category) + ' (' + side + ')' });
    // two slots of the same category need two different families: count them per category
    const byCat = {};
    for (const r of reqs) { const k = r.side + ':' + r.category; byCat[k] = (byCat[k] || 0) + 1; }
    const uniq = []; const seen = new Set();
    for (const r of reqs) { const k = r.side + ':' + r.category; if (seen.has(k)) continue; seen.add(k); uniq.push(Object.assign({}, r, { atLeast: byCat[k] })); }
    const rareCap = Data.capacityFor(an.item.itemClass, 'Rare');
    if (!an.fillAll) {
      // 5.6.1: the default goal is the build goal (Engine.goalCheck) — main mods present and enough useful mods —
      // not every slot; "Fill every slot" keeps the 6/6 goal below.
      const max = rareCap ? rareCap.max : 6;
      const main = uniq.filter(r => an.target[r.side].some(t => t.category === r.category && t.weight >= 100));
      const need = Math.min(max, Math.max(main.length + 1, Math.ceil(max * 2 / 3)));
      return { name: _T('Цели билда по профилю'), groups: [
        { type: 'AND', reqs: main.map(r => Object.assign({}, r, { atLeast: 1 })) },
        { type: 'AND', reqs: [{ kind: 'rarity', value: 'Rare' }, { kind: 'usefulCount', cats: uniq.map(r => r.side + ':' + r.category), n: need, label: _T('Полезных модов: не меньше ') + need }] }
      ] };
    }
    return { name: _T('Цель 6/6 по профилю'), groups: [
      { type: 'AND', reqs: uniq.map(r => r.atLeast > 1 ? Object.assign({ kind: 'modCount', n: r.atLeast }, r) : r) },
      { type: 'AND', reqs: [{ kind: 'rarity', value: 'Rare' }, { kind: 'meta', key: 'affixes', op: '>=', value: rareCap ? rareCap.max : 6, label: _T('Все слоты заполнены') }] }
    ] };
  }
  // modCount: N distinct mods of a category on a side
  const _match = matchReq;
  function matchReqExt(item, req, mode) {
    if (req.kind === 'usefulCount') return item.mods.filter(m => !m.unrevealed && m.category && req.cats.includes(m.side + ':' + m.category)).length >= req.n;
    if (req.kind === 'modCount') return item.mods.filter(m => !m.unrevealed && m.category === req.category && (!req.side || m.side === req.side)).length >= req.n;
    return _match(item, req, mode);
  }

  // ------------------------------------------------------------------ single-action calculator
  function confidenceTries(p, conf) { if (!(p > 0)) return null; if (p >= 1) return 1; return Math.ceil(Math.log(1 - conf) / Math.log(1 - p)); }

  /** Probability that ONE application of an action yields a success. */
  function calculate(item, action, setup, opts = {}) {
    const steps = [];
    const progress = s => { steps.push(s); if (opts.onProgress) opts.onProgress(s); };
    progress('Initializing');
    progress('Validating Requirements');
    const errs = validate(setup);
    if (errs.length) return { kind: 'error', errors: errs, steps };
    const chk = Emulator.check(item, action.op, action.params || {});
    if (!chk.ok) return { kind: chk.noHandler ? 'no-handler' : 'invalid', reason: chk.noHandler ? 'No handler for crafting this method: ' + chk.reason : chk.reason, steps };
    progress('Generating Possible Outcomes');
    const det = deterministic(item, action);
    if (det) {
      const res = Emulator.apply(item, action.op, action.params, Emulator.rng(1));
      const ok = res.ok && evaluate(res.item, setup);
      progress('Computing Probabilities'); progress('Calculating Expected Cost'); progress('Completed');
      return finalize({ kind: 'exact', p: ok ? 1 : 0, basis: _T('Детерминированная операция: исход не случаен.'), steps, action });
    }
    // Random operation: real odds need verified weights, which PoE2 does not publish.
    progress('Computing Probabilities');
    const n = opts.trials || 20000;
    const r = Emulator.rng(opts.seed || 12345);
    let ok = 0, valid = 0;
    for (let i = 0; i < n; i++) {
      const res = Emulator.apply(item, action.op, action.params, r);
      if (!res.ok) { if (res.noHandler) return { kind: 'no-handler', reason: 'No handler for crafting this method: ' + res.reason, steps }; continue; }
      valid++; if (evaluate(res.item, setup)) ok++;
    }
    progress('Calculating Expected Cost'); progress('Completed');
    const p = valid ? ok / valid : 0;
    return finalize({ kind: 'unknown', p: null, model: { kind: 'simulation', p, trials: valid, basis: Data.WEIGHT_MODEL.note }, basis: _T('Spawn weights PoE 2 не опубликованы — игровая вероятность Unknown.'), steps, action });
  }
  function deterministic(item, action) {
    if (action.op === 'essence') { const e = Data.essence(action.params.essence); return e && e.on === 'Magic'; }
    if (action.op === 'annul' && (action.params.omens || []).includes('omen-light')) return item.mods.filter(m => m.desecrated && !m.fractured).length === 1;
    if (action.op === 'annul') { const side = (action.params.omens || []).find(o => /annulment/.test(o)); if (side) { const s = /sinistral/.test(side) ? 'Prefix' : 'Suffix'; return item.mods.filter(m => m.side === s && !m.fractured).length === 1; } }
    return false;
  }
  function finalize(res) {
    const p = res.kind === 'exact' ? res.p : res.model ? res.model.p : null;
    if (p !== null && p > 0) {
      res.tries = { expected: Math.ceil(1 / p), c50: confidenceTries(p, 0.5), c90: confidenceTries(p, 0.9), c99: confidenceTries(p, 0.99) };
    }
    return res;
  }

  // ------------------------------------------------------------------ simulator
  /** Route graph: steps[{id, action:{op,params}|null, routes:[{when:'always'|setup, to:stepId|'END'|'RESTART'}], onNoRoute:'restart'|'loop'|'end'}] */
  function routeFromPlan(plan, an) {
    const steps = [];
    const goal = goalFromTarget(an);
    const gradeOf = id => /^perfect-/.test(id) ? 'perfect' : /^greater-/.test(id) ? 'greater' : null;
    const toAction = st => {
      const omens = st.components.filter(c => c.type === 'omen').map(c => c.id);
      const cur = st.components.find(c => c.type !== 'omen' && c.type !== 'catalyst') || st.components[0];
      switch (st.kind) {
        case 'transmute': return { op: 'transmute', params: { grade: gradeOf(cur.id) } };
        case 'augment': return { op: 'augment', params: { grade: gradeOf(cur.id) } };
        case 'regal': return { op: 'regal', params: { omens, grade: gradeOf(cur.id) } };
        case 'essence': case 'essence_rare': return { op: 'essence', params: { essence: st.essence ? st.essence.id : cur.id, omens } };
        case 'astrid': return { op: 'astrid', params: {} };
        case 'catalyst': return { op: 'catalyst', params: { catalyst: st.catalyst } };
        case 'exalt': return { op: 'exalt', params: { grade: /perfect/.test(cur.id) ? 'perfect' : /greater/.test(cur.id) ? 'greater' : null, omens } };
        case 'replace': return st.method === 'hysteria' ? { op: 'essence', params: { essence: 'essence-hysteria', omens } } : { op: 'chaos', params: { omens, grade: gradeOf((st.components.find(c => c.type === 'currency') || {}).id || '') } };
        case 'annul_targeted': case 'light_annul': return { op: 'annul', params: { omens } };
        case 'desecrate': case 'abyss_replace': return { op: 'desecrate', params: { bone: cur.id, omens } };
        case 'reveal': return { op: 'reveal', params: { omens, autoReroll: omens.includes('omen-abyssal-echoes') } };
        case 'fracture': return { op: 'fracture', params: {} };
        case 'forgemark': return { op: 'forgemark', params: { material: st.material.id, target: st.removes ? st.removes.index : null } };
        case 'reforge': return { op: 'reforge', params: {} };
        case 'upgrade': return { op: 'forgemark', params: { material: st.material.id, target: st.target } };
        default: return null;
      }
    };
    // the quality of a steered Exalted Orb is an operation of its own
    plan.steps.filter(s => !s.optional && s.kind !== 'restart').flatMap(s => { const c = s.kind === 'exalt' && (s.components || []).find(x => x.type === 'catalyst'); return c ? [{ kind: 'catalyst', catalyst: c.id, components: [c] }, s] : [s]; }).forEach((st, i, arr) => {
      const a = toAction(st);
      steps.push({ id: 's' + (i + 1), label: st.kind, action: a, routes: [{ when: goal, to: 'END' }, { when: 'always', to: i + 1 < arr.length ? 's' + (i + 2) : 'END' }], onNoRoute: 'end' });
    });
    return { start: steps.length ? 's1' : null, steps, goal };
  }

  /**
   * One crafting attempt on a copy of the item — the single code path shared by Simulator, Batch Simulator and What-If.
   * cfg.mode: 'adaptive' (re-plan with the engine after every action) | 'route' (fixed graph). stats is optional.
   */
  function runOnce(startItem, cfg, r, stats) {
    stats = stats || { stepStats: {} };
    const maxActions = cfg.maxActions || 40;
    const goal = cfg.goal;
    let item = startItem, actions = 0, used = [], success = false, reason = 'limit';
    const invalid = [];
  if (cfg.mode === 'adaptive') {
    while (actions < maxActions) {
      if (goal && evaluate(item, goal)) { success = true; reason = 'goal'; break; }
      const an = Engine().evaluate(item, { strategy: cfg.strategy || 'optimal', noAbyssCache: true });
      const plan = an.strategies && an.strategies[cfg.strategy || an.recommended];
      const step = plan && plan.steps.find(s => !s.optional && s.kind !== 'restart');
      if (!step) { reason = plan && plan.steps.some(s => s.kind === 'restart') ? 'restart' : 'no-step'; break; }
      const a = routeFromPlan({ steps: [step] }, an).steps[0].action;
      if (!a) { reason = 'no-action'; break; }
      const res = Emulator.apply(item, a.op, a.params, r);
      const key = step.kind;
      stats.stepStats[key] = stats.stepStats[key] || { runs: 0, ok: 0 };
      stats.stepStats[key].runs++;
      if (!res.ok) { if (res.noHandler) { stats.noHandler = res.reason; reason = 'no-handler'; } else reason = 'invalid:' + res.reason; break; }
      stats.stepStats[key].ok++;
      item = res.item; used = used.concat(res.used || []); actions++;
    }
    if (!success && goal && evaluate(item, goal)) success = true;
  } else {
    const g = cfg.route; let cur = g.start;
    while (cur && cur !== 'END' && actions < maxActions) {
      const st = g.steps.find(s => s.id === cur); if (!st) { reason = 'bad-route'; break; }
      stats.stepStats[st.id] = stats.stepStats[st.id] || { runs: 0, ok: 0, label: st.label };
      stats.stepStats[st.id].runs++;
      if (st.action) {
        const res = Emulator.apply(item, st.action.op, st.action.params, r);
        if (!res.ok) { if (res.noHandler) { stats.noHandler = res.reason; reason = 'no-handler'; break; } invalid.push(st.label + ': ' + res.reason); }
        else { item = res.item; used = used.concat(res.used || []); actions++; stats.stepStats[st.id].ok++; }
      }
      const route = st.routes.find(rt => rt.when === 'always' || evaluate(item, rt.when));
      if (!route) { if (st.onNoRoute === 'loop') continue; if (st.onNoRoute === 'restart') { item = startItem; cur = g.start; continue; } break; }
      if (route.to === 'RESTART') { item = startItem; cur = g.start; continue; }
      cur = route.to;
    }
    success = goal ? evaluate(item, goal) : cur === 'END';
  }
    return { item, actions, used, success, reason, invalid, noHandler: stats.noHandler || null };
  }

  function costOf(used, prices) { let c = 0; for (const id of used) c += (prices && prices[id]) || 0; return c; }

  /**
   * Run a simulation. mode: 'route' (fixed graph) | 'adaptive' (re-plan with the engine after every action).
   * limit: {runs} or {successes}. Emits progress via onProgress({runs, successes}).
   */
  function simulate(startItem, cfg) {
    const r = Emulator.rng(cfg.seed);
    const maxRuns = (cfg.limit && cfg.limit.runs) || 2000, wantSucc = cfg.limit && cfg.limit.successes;
    const maxActions = cfg.maxActions || 40;
    const goal = cfg.goal;
    const stats = { runs: 0, successes: 0, actions: 0, actionsOnSuccess: 0, currency: {}, cost: 0, stepStats: {}, modDistribution: {}, samples: [], failures: {}, lastStates: [], noHandler: null };
    const t0 = Date.now();
    while (stats.runs < maxRuns && (!wantSucc || stats.successes < wantSucc)) {
      const one = runOnce(startItem, cfg, r, stats);
      const item = one.item, actions = one.actions, used = one.used, success = one.success, reason = one.reason;
      stats.runs++; stats.actions += actions;
      for (const u of used) stats.currency[u] = (stats.currency[u] || 0) + 1;
      stats.cost += costOf(used, cfg.prices);
      if (success) {
        stats.successes++; stats.actionsOnSuccess += actions;
        if (stats.samples.length < 3) stats.samples.push(item.mods.map(m => (m.side ? m.side[0] : '?') + ' ' + m.lines.join(' / ') + (m.tier ? ' T' + m.tier : '') + (m.desecrated ? ' [D]' : '')));
      } else stats.failures[reason.split(':')[0]] = (stats.failures[reason.split(':')[0]] || 0) + 1;
      for (const m of item.mods) if (m.family) stats.modDistribution[m.family] = (stats.modDistribution[m.family] || 0) + 1;
      if (stats.lastStates.length < 1 || stats.runs === maxRuns) stats.lastStates = [item.mods.map(m => m.lines.join(' / '))];
      if (cfg.onProgress && stats.runs % (cfg.progressEvery || 100) === 0) cfg.onProgress({ runs: stats.runs, successes: stats.successes });
      if (stats.noHandler) break;
    }
    stats.ms = Date.now() - t0;
    stats.rate = stats.runs ? stats.successes / stats.runs : 0;
    stats.avgActions = stats.runs ? stats.actions / stats.runs : 0;
    stats.avgCurrency = Object.fromEntries(Object.entries(stats.currency).map(([k, v]) => [k, v / Math.max(1, stats.runs)]));
    stats.perSuccess = stats.successes ? Object.fromEntries(Object.entries(stats.currency).map(([k, v]) => [k, v / stats.successes])) : null;
    stats.kind = 'simulation';
    stats.basis = Data.WEIGHT_MODEL.note;
    return stats;
  }

  const Calc = { evaluate, matchReq: matchReqExt, validate, goalFromTarget, calculate, simulate, routeFromPlan, confidenceTries, runOnce, costOf };
  PCL.Calc = Calc;
  if (typeof module !== 'undefined' && module.exports) module.exports = Calc;
})(typeof globalThis !== 'undefined' ? globalThis : this);
