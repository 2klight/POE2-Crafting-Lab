/* PoE2 Crafting Lab — CRAFTING TOOLS (pure logic for the six workspaces).
 * Coach · What-If · Batch · Abyss Mod Finder · Modifier Explorer · Craft Plan Export.
 * Every tool works on the same normalized item (Parser), the same versioned data (Data), the same calculation
 * engine (Engine / Emulator / Calc.runOnce) and the same interpreter (Advisor). There is no second mod database.
 * Probabilities: game probability is Unknown (PoE2 spawn weights are unpublished). Figures labelled "model" use
 * Data.WEIGHT_MODEL (community mod weights, 7.1.0); Monte Carlo figures are estimates of that model.
 */
(function (root) {
  'use strict';
  const _T = s => (globalThis.PCL && globalThis.PCL.I18N ? globalThis.PCL.I18N.T(s) : s);
  const PCL = root.PCL = root.PCL || {};
  const req = n => (typeof require !== 'undefined' ? require('./' + n + '.js') : null);
  const Data = PCL.Data || req('data');
  const Parser = PCL.Parser || req('parser');
  const Emulator = PCL.Emulator || req('emulator');
  const Calc = PCL.Calc || req('calc');
  const Omens = PCL.Omens || req('omens');
  const Quality = PCL.Quality || req('quality');
  const Engine = () => PCL.Engine || req('engine');
  const Advisor = () => PCL.Advisor || req('advisor');

  const SIDES = ['Prefix', 'Suffix'];
  const L = c => Data.CATEGORY_LABELS[c] || c || '—';
  const catOf = id => (PCL.Knowledge ? PCL.Knowledge.catalyst(id) : null); // Catalysts live in knowledge.js
  const nameOf = id => { const r = Data.currency(id) || Data.omen(id) || Data.essence(id) || Data.bone(id) || (Data.forgeMaterial && Data.forgeMaterial(id)) || (Data.ABYSS_OMENS || []).find(o => o.id === id); if (!r && catOf(id)) return catOf(id).name; return r ? r.name : id === 'conquerors_reforging_bench' ? "Varric's Reforging Bench" : id === 'well-of-souls' ? 'Well of Souls' : id; };
  const iconOf = id => { const r = Data.currency(id) || Data.omen(id) || Data.essence(id) || Data.bone(id) || (Data.forgeMaterial && Data.forgeMaterial(id)) || (Data.ABYSS_OMENS || []).find(o => o.id === id); return r ? r.icon || null : (catOf(id) || {}).icon || null; };
  const typeOf = id => /^omen-/.test(id) ? 'omen' : Data.bone(id) ? 'bone' : Data.essence(id) ? 'essence' : Data.forgeMaterial && Data.forgeMaterial(id) ? 'forge' : id === 'conquerors_reforging_bench' || id === 'well-of-souls' ? 'place' : 'currency';
  const modKey = m => [m.side, m.family || m.lines.join('|'), m.tier, (m.values || []).join(',')].join('#');
  const mix = (seed, i) => (Math.imul((seed >>> 0) ^ 0x9E3779B9, 2654435761) + Math.imul(i + 1, 40503) + i) >>> 0;
  const pctx = p => p === null || p === undefined ? '—' : (p * 100 < 0.1 && p > 0 ? '<0.1' : (Math.round(p * 1000) / 10).toString()) + '%';

  /** Strategy family of a set of used resource ids (5.2). */
  function strategyFamily(ids) {
    const set = new Set();
    for (const id of ids) {
      const t = typeOf(id);
      if (t === 'bone' || id === 'well-of-souls' || id === 'omen-abyssal-echoes' || /necromancy/.test(id)) set.add('Abyss');
      else if (t === 'forge' || id === 'conquerors_reforging_bench') set.add('Forgemark');
      else if (t === 'essence') set.add('Essence');
      else if (t === 'omen') set.add('Omen');
    }
    if (set.size > 1) return { id: 'combined', label: 'Combined Crafting Route', parts: [...set] };
    if (set.size === 1) { const p = [...set][0]; return { id: p.toLowerCase(), label: p + ' Crafting', parts: [p] }; }
    return { id: 'orb', label: 'Orb Crafting', parts: ['Orb'] };
  }

  // ======================================================================= EMULATOR STEP ↔ COMPONENTS
  /** Resources one emulator action consumes (for counting; mirrors what the plan shows). */
  function componentsOf(op, params = {}) {
    const omens = (params.omens || []).slice();
    const c = [];
    switch (op) {
      case 'exalt': c.push(...omens, params.grade === 'perfect' ? 'perfect-exalted' : params.grade === 'greater' ? 'greater-exalted' : 'exalted'); break;
      case 'catalyst': c.push(params.catalyst); break;
      case 'chaos': c.push(...omens, 'chaos'); break;
      case 'annul': c.push(...omens, 'annul'); break;
      case 'regal': c.push(...omens, 'regal'); break;
      case 'transmute': c.push(params.grade === 'greater' ? 'greater-transmute' : 'transmute'); break;
      case 'augment': c.push('augment'); break;
      case 'alchemy': c.push('alchemy'); break;
      case 'essence': c.push(...omens, params.essence); break;
      case 'desecrate': c.push(...omens, params.bone); break;
      case 'reveal': c.push(...omens, 'well-of-souls'); break;
      case 'forgemark': c.push(params.material); break;
      case 'reforge': c.push('conquerors_reforging_bench'); break;
      case 'fracture': c.push('fracturing'); break;
      case 'divine': c.push('divine'); break;
      default: break;
    }
    return c.filter(Boolean);
  }
  function stepLabel(op, params = {}) {
    const comps = componentsOf(op, params).map(nameOf);
    if (op === 'forgemark' && params.targetText) return comps.join(' + ') + ' → «' + params.targetText + '»';
    return comps.join(' + ') || op;
  }

  // ======================================================================= AI CRAFTING COACH
  /**
   * The one next action for the current item. ctx: { an, strategy, route (applied What-If route or null),
   * routePos, altIndex }. Returns everything the Coach window shows.
   */
  function coach(ctx) {
    const an = ctx.an, A = Advisor();
    if (!an) return { status: 'no-item' };
    const item = an.item;
    const view = { status: 'ok', item: summaryOf(an), target: targetSummary(an), revision: ctx.revision || null };
    if (!an.canPlan) { view.status = 'blocked'; view.blockers = (an.blocked || []).map(b => b.text || b.code); return view; }
    let plan = an.strategies[ctx.strategy || an.recommended];
    let steps = plan.steps.filter(s => !s.optional);
    let source = 'plan:' + plan.strategy;
    if (ctx.route && ctx.route.steps && ctx.route.steps.length) {
      const pos = ctx.routePos || 0;
      if (pos < ctx.route.steps.length) {
        const rs = ctx.route.steps[pos];
        view.routeStep = { n: pos + 1, total: ctx.route.steps.length, label: rs.label || stepLabel(rs.op, rs.params), op: rs.op, params: rs.params,
          components: componentsOf(rs.op, rs.params).map(id => ({ id, name: nameOf(id), icon: iconOf(id), type: typeOf(id), qty: 1 })) };
        source = 'route:' + ctx.route.name;
      }
    }
    view.source = source;
    if (!steps.length && !view.routeStep) { view.status = 'done'; view.message = an.completion ? an.completion.label : _T('Цель достигнута.'); return view; }
    const step = steps[0];
    const d = step ? A.describeStep(step, an) : null;
    view.total = steps.length; view.stepNo = 1;
    if (view.routeStep) {
      view.main = { title: view.routeStep.label, action: _T('Выполните шаг ') + view.routeStep.n + _T(' из ') + view.routeStep.total + _T(' выбранного маршрута «') + ctx.route.name + '».', components: view.routeStep.components,
        reason: ctx.route.reason || _T('Маршрут выбран в What-If Simulator и подтверждён вручную.'), expected: _T('Результат случайный — вставьте предмет после действия.'), risk: ctx.route.risk || _T('См. сравнение маршрутов в What-If.'), riskLevel: 'medium', confirm: false };
      view.total = view.routeStep.total; view.stepNo = view.routeStep.n;
    } else {
      view.main = { title: d.title, action: d.action, components: step.components.map(c => ({ id: c.id, name: c.name, icon: c.icon, type: c.type, qty: c.qty || 1 })), reason: d.reason, expected: d.expected,
        risk: d.risk || '—', riskLevel: d.riskLevel, odds: d.odds, confirm: !!d.confirm, kind: step.kind, random: !!(step.random || step.choice) };
    }
    view.qty = view.main.components.filter(c => c.type !== 'place').reduce((t, c) => t + (c.qty || 1), 0);
    // Alternatives: other strategies' first step, omen comparison, the advisor's own alternatives.
    const alts = [];
    if (d) for (const a of d.alternatives || []) alts.push({ kind: 'advisor', text: a });
    for (const k of ['safe', 'optimal', 'high']) {
      if (k === plan.strategy || !an.strategies[k]) continue;
      const s2 = an.strategies[k].steps.find(s => !s.optional);
      if (s2 && (!step || s2.kind !== step.kind || s2.components.map(c => c.id).join() !== step.components.map(c => c.id).join())) alts.push({ kind: 'strategy', strategy: k, text: (A.STRATEGY_META[k] ? A.STRATEGY_META[k].name : k) + ': ' + A.describeStep(s2, an).title + ' — ' + s2.components.map(c => c.name).join(' + ') });
    }
    if (step && step.omenSearch) for (const r of step.omenSearch.rows.filter(x => x.feasible && !x.redundant && x.id !== step.omenSearch.best).slice(0, 3))
      alts.push({ kind: 'omen', text: r.label + ' — ' + r.total + _T(' ресурс(а), ') + r.ops + _T(' применени') + (r.ops === 1 ? _T('е') : _T('я')) + (r.guaranteedSides ? '' : _T(', сторона не гарантирована')) });
    const seen = new Set();
    view.alternatives = alts.filter(a => { const k = a.text.replace(/[.\s]+$/, ''); if (seen.has(k)) return false; seen.add(k); return true; });
    const alts2 = view.alternatives;
    view.altIndex = alts2.length ? ((ctx.altIndex || 0) % alts2.length) : 0;
    view.why = whyText(step, d, an);
    view.sequence = steps.map(s => ({ n: s.n, title: A.describeStep(s, an).title, components: s.components.map(c => c.name).join(' + ') }));
    return view;
  }
  function whyText(step, d, an) {
    if (!step) return [];
    const out = [d.reason];
    if (step.omenSearch) {
      out.push(_T('Сравнение Omens (') + (step.omenSearch.mode === 'cost' ? _T('по ценам') : _T('по ресурсам')) + '): ' + step.omenSearch.rows.filter(r => r.feasible).slice(0, 4).map(r => r.label + ' = ' + r.total + _T(' рес./') + r.ops + _T(' прим.') + (r.guaranteedSides ? '' : _T(' (сторона не гарантирована)')) + (r.redundant ? _T(' (лишний Omen)') : '')).join('; ') + '.');
    }
    if (step.removes) {
      const q = (an.quality || []).find(x => x.index === step.removes.index);
      if (q) out.push(_T('Почему этот мод: ') + q.reasons.join(' '));
    }
    if (d.odds) out.push(_T('Шансы: ') + d.odds);
    out.push(_T('Игровая вероятность неизвестна: веса спавна PoE2 не опубликованы.'));
    return out;
  }
  function summaryOf(an) {
    const it = an.item;
    return { name: it.name || it.baseType, baseType: it.baseType, itemClass: it.itemClass, itemLevel: it.itemLevel, rarity: it.rarity,
      counts: { current: it.counts.explicit, max: it.counts.max, prefixes: it.counts.prefixes, suffixes: it.counts.suffixes, maxPrefixes: it.counts.maxPrefixes, maxSuffixes: it.counts.maxSuffixes },
      mods: it.mods.map((m, i) => ({ side: m.side, text: m.lines.join(' / '), tier: m.tier, quality: ((an.quality || []).find(q => q.index === i) || {}).rec || null, fractured: !!m.fractured, crafted: !!m.crafted, desecrated: !!m.desecrated, marker: m.marker || null })) };
  }
  function targetSummary(an) {
    const out = { Prefix: [], Suffix: [] };
    for (const s of SIDES) for (const t of an.target[s] || []) out[s].push({ category: t.category, label: t.category ? L(t.category) : _T('любой (необязательно)'), done: t.existing !== null && t.existing !== undefined, kind: t.kind });
    return out;
  }

  /**
   * After a paste: did the Coach's step work? prevRev/prevAn: state the step was planned on. newItem: parsed paste.
   * Returns status + losses + recovery + continue-vs-restart comparison (3.4).
   */
  function coachCheck(prevAn, prevPlanKey, newItem, opts = {}) {
    const A = Advisor(), E = Engine();
    const prevPlan = prevAn.strategies ? prevAn.strategies[prevPlanKey || prevAn.recommended] : null;
    const diff = A.diff(prevAn.item, prevPlan, newItem);
    const newAn = E.evaluate(newItem, opts.evalOpts || {});
    if (!diff.sameItem) return { status: 'new_item', diff, newAn };
    const exp = diff.expectation;
    const status = !diff.added.length && !diff.removed.length && !diff.changedAll.length && !diff.resolved.length ? 'no_change' : exp ? exp.verdict : 'unexpected';
    // losses: removed mods that were KEEP / LOCKED before
    const prevQ = prevAn.quality || [];
    const newKeys = new Set(newItem.mods.map(modKey));
    const losses = prevAn.item.mods.map((m, i) => ({ m, i })).filter(({ m }) => !newKeys.has(modKey(m)) && !m.marker && !m.unrevealed)
      .map(({ m, i }) => { const q = prevQ.find(x => x.index === i) || {}; return { text: m.lines.join(' / '), side: m.side, rec: q.rec || null, locked: !!q.locked, valuable: q.rec === 'KEEP' || !!q.locked }; });
    const valuableLost = losses.filter(l => l.valuable);
    const res = { status, diff, newAn, losses, valuableLost };
    if (status !== 'as_planned' && status !== 'no_change') {
      res.recovery = newAn.canPlan ? ['safe', 'optimal', 'high'].map(k => { const p = newAn.strategies[k]; const s = p.steps.find(x => !x.optional); return { strategy: k, first: s ? A.describeStep(s, newAn).title : _T('Шагов нет'), steps: p.steps.filter(x => !x.optional).length, reachesFull: p.reachesFull }; }) : [];
      res.compare = continueVsRestart(newItem, opts.evalOpts);
      res.explain = explainFailure(res);
    }
    return res;
  }
  function planCost(plan) {
    const t = {}; for (const s of plan.steps.filter(x => !x.optional)) for (const c of s.components) if (c.type !== 'place') t[c.id] = (t[c.id] || 0) + (c.qty || 1);
    return { resources: Object.values(t).reduce((a, b) => a + b, 0), byId: t, steps: plan.steps.filter(x => !x.optional).length, random: plan.steps.filter(x => x.random).length, reachesFull: plan.reachesFull };
  }
  /** Compare finishing the current item with starting over on a fresh Normal base of the same type. */
  function continueVsRestart(item, evalOpts = {}) {
    const E = Engine();
    const cont = E.evaluate(item, evalOpts);
    const fresh = item.baseType ? Parser.parse('Item Class: ' + (item.itemClassRaw || item.itemClass) + '\nRarity: Normal\n' + item.baseType + '\n--------\nItem Level: ' + (item.itemLevel || 1) + '\n--------\n') : null;
    const rest = fresh && !fresh.errors.length ? E.evaluate(fresh, evalOpts) : null;
    const key = an => an && an.canPlan ? an.strategies[an.recommended] : null;
    const c = key(cont), r = key(rest);
    const out = { continue: c ? planCost(c) : null, restart: r ? planCost(r) : null, keepers: (cont.quality || []).filter(q => q.rec === 'KEEP' || q.locked).length };
    if (out.continue && out.restart) {
      out.recommend = out.continue.reachesFull && (out.continue.resources <= out.restart.resources || out.keepers >= 2) ? 'continue' : !out.continue.reachesFull && out.restart.reachesFull ? 'restart' : out.continue.resources <= out.restart.resources ? 'continue' : 'restart';
      out.text = out.recommend === 'continue'
        ? _T('Продолжить: ') + out.continue.steps + _T(' шаг(ов), ') + out.continue.resources + _T(' ресурс(ов), сохраняются ') + out.keepers + _T(' ценных мод(а). Новая попытка с базы: ') + out.restart.steps + _T(' шаг(ов), ') + out.restart.resources + _T(' ресурс(ов) и все случайные шаги заново.')
        : _T('Новая попытка: план с чистой базы (') + out.restart.steps + _T(' шаг(ов), ') + out.restart.resources + _T(' ресурс(ов)) короче или надёжнее продолжения (') + out.continue.steps + _T(' шаг(ов), ') + out.continue.resources + _T(' ресурс(ов)') + (out.continue.reachesFull ? '' : _T(', цель не достигается')) + ').';
    } else if (out.continue) { out.recommend = 'continue'; out.text = _T('База для новой попытки не распознана — сравнение недоступно; продолжение: ') + out.continue.steps + _T(' шаг(ов).'); }
    return out;
  }
  function explainFailure(res) {
    const parts = [];
    if (res.status === 'off_target') parts.push(_T('Действие сработало, но выпал нецелевой мод: ') + (res.diff.expectation.offTarget || []).join('; ') + '.');
    if (res.status === 'unexpected') parts.push(_T('Результат не совпал с планом (число модов, стороны или редкость другие). Старый рецепт больше не применяется.'));
    if (res.valuableLost.length) parts.push(_T('Потеряны ценные моды: ') + res.valuableLost.map(l => l.text + (l.locked ? ' (LOCKED)' : '')).join('; ') + '.');
    else if (res.losses.length) parts.push(_T('Удалены: ') + res.losses.map(l => l.text).join('; ') + _T(' — ценных среди них нет.'));
    if (res.compare && res.compare.text) parts.push(res.compare.text);
    parts.push(_T('Следующий шаг пересчитан по реальному предмету.'));
    return parts.join(' ');
  }

  // ======================================================================= WHAT-IF SIMULATOR
  const step = (op, params, label) => ({ op, params: params || {}, label: label || stepLabel(op, params) });
  function omenRouteSteps(r, grade) {
    return r.ops.map(o => step('exalt', { omens: o.omens.slice(), grade: grade === 'normal' ? null : grade }));
  }
  /** Ready-made comparable routes for the current item (4.1). Each uses its own copy when run. */
  function presetRoutes(item, an) {
    const routes = [];
    const add = (name, steps, why) => { if (routes.length < 4 && steps.length) routes.push({ id: String.fromCharCode(65 + routes.length), name, steps, why }); };
    // 7.1.0: the plan on the main screen is a route of its own — the others are compared with it; on a ring or an amulet also the Catalyst variant it names
    const plan = an.strategies && an.strategies[an.recommended], jewel = PCL.Catalyst && PCL.Catalyst.JEWELLERY.includes(Data.normalizeClass(item.itemClass));
    if (jewel && item.rarity === 'Rare' && plan && an.canPlan) {
      const g = Calc.routeFromPlan(plan, an).steps.filter(s => s.action).map(s => step(s.action.op, s.action.params));
      add(_T('План с главного экрана'), g, _T('фиксированный маршрут стратегии'));
      const i = plan.steps.findIndex(s => s.steer && !s.steer.use), h = i >= 0 ? plan.steps[i].steer : null;
      if (h && g.length) { const at = g.findIndex(s => s.op === 'exalt'); add('Catalyst: ' + h.name, [step('catalyst', { catalyst: h.catalyst }), step('exalt', { omens: h.omens.slice(), grade: h.orb === 'exalted' ? null : h.orb.replace('-exalted', '') }), ...g.slice(at + 1)], _T('качество + Omen of Catalysing Exaltation')); }
    }
    if (item.rarity === 'Rare') {
      const inp = Omens.inputFromItem(item, an, {});
      const sr = inp ? Omens.search(inp) : null;
      if (sr && sr.best) {
        const want = ['gr', inp.free.Suffix >= inp.free.Prefix ? 'dex_ex' : 'sin_ex', inp.free.Suffix >= inp.free.Prefix ? 'gr_dex' : 'gr_sin'];
        for (const id of want) { const r = sr.ranked.find(x => x.id === id); if (r && r.feasible) add(r.label, omenRouteSteps(r, 'normal'), r.guaranteedSides ? _T('стороны гарантированы') : _T('сторона случайна')); }
        if (!routes.some(r => r.name === sr.best.label)) add(sr.best.label + _T(' (лучший по ресурсам)'), omenRouteSteps(sr.best, 'normal'), _T('рекомендация Omen Optimizer'));
      }
      // Forgemark on the worst REPLACE candidate
      const cand = (an.quality || []).filter(q => q.replaceable).sort((a, b) => (a.score || 0) - (b.score || 0))[0];
      const mats = (Data.FORGE_MATERIALS || []).filter(f => f.kind === 'forgemark' && Emulator.check(item, 'forgemark', { material: f.id, target: cand ? cand.index : null }).ok);
      const mat = mats.find(f => f.grade === 'greater') || mats[0];
      // one Reforging per item: the open slots are filled before the bench (7.0.2)
      const fill = sr && sr.best && inp.free.Prefix + inp.free.Suffix > 0 ? omenRouteSteps(sr.best, 'normal') : [];
      if (cand && mat) add((fill.length ? sr.best.label + ' + ' : '') + mat.name + ' + Reforging', [...fill, step('forgemark', { material: mat.id, target: cand.index, targetText: item.mods[cand.index].lines.join(' / ') }), step('reforge', {})], _T('точечное удаление «') + item.mods[cand.index].lines.join(' / ') + '»');
      if (!inp || !(inp.free.Prefix + inp.free.Suffix)) {
        if (cand) {
          const side = item.mods[cand.index].side;
          add((side === 'Prefix' ? 'Sinistral' : 'Dextral') + ' Erasure + Chaos', [step('chaos', { omens: [side === 'Prefix' ? 'omen-sinistral-erasure' : 'omen-dextral-erasure'] })], _T('случайное удаление на стороне ') + side);
          add('Whittling + Chaos', [step('chaos', { omens: ['omen-whittling'] })], _T('удаляет мод с минимальным уровнем'));
        }
      }
    } else if (an.canPlan) {
      for (const k of ['optimal', 'safe', 'high']) {
        const g = Calc.routeFromPlan(an.strategies[k], an);
        const steps = g.steps.filter(s => s.action).map(s => step(s.action.op, s.action.params));
        if (steps.length) add(_T('План ') + k, steps, _T('фиксированный маршрут стратегии'));
      }
    }
    return routes;
  }
  function graphOf(route) {
    const steps = route.steps.map((s, i) => ({ id: 's' + (i + 1), label: s.label || stepLabel(s.op, s.params), action: { op: s.op, params: s.params }, routes: [{ when: 'always', to: i + 1 < route.steps.length ? 's' + (i + 2) : 'END' }], onNoRoute: 'end' }));
    return { start: steps.length ? 's1' : null, steps };
  }
  /**
   * Run one What-If route many times on independent copies of the item. Never touches the real item.
   */
  function runWhatIf(item, an, route, opts = {}) {
    const trials = opts.trials || 2000, seed = opts.seed === undefined ? 1 : opts.seed;
    const goal = Calc.goalFromTarget(an);
    const needs = { Prefix: {}, Suffix: {} };
    for (const s of SIDES) for (const t of an.target[s] || []) if (t.category && (t.existing === null || t.existing === undefined) && t.kind !== 'open') needs[s][t.category] = (needs[s][t.category] || 0) + 1;
    const keepKeys = new Map();
    for (const q of an.quality || []) if (q.rec === 'KEEP' || q.locked) keepKeys.set(modKey(item.mods[q.index]), item.mods[q.index].lines.join(' / ') + (q.locked ? ' (LOCKED)' : ''));
    const origKeys = new Set(item.mods.map(modKey));
    const cfg = { mode: 'route', route: graphOf(route), goal: null, maxActions: route.steps.length + 2 };
    const out = { trials, seed, appear: {}, lost: {}, used: {}, pRoute: 0, pAllUseful: 0, pLostKeep: 0, eUseful: 0, eGood: 0, eAdded: 0, p66: 0, pJunk: 0, pFractJunk: 0, invalid: {}, noHandler: null, ops: 0,
      future: { freeSlots: 0, desecration: 0, forgemark: 0, essence: 0 } };
    // a wanted mod in the better half of the tiers this Item Level allows — the plan counts hits the same way (7.1.0)
    const byFam = new Map(((an.pool || {}).families || []).map(x => [x.id, x.tiers.filter(t => !item.itemLevel || t.ilvl <= item.itemLevel)]));
    // a mod the profile rejects ("increased Fire Damage" on an attack ring) shares the category but is not what the plan asks for
    const rej = an.profile && an.profile.reject, famOf = new Map(((an.pool || {}).families || []).concat((((an.pool || {}).specialFamilies || {}).desecrated) || []).map(x => [x.id, x])), junk = m => !!(rej && famOf.has(m.family) && rej(famOf.get(m.family)));
    const upper = m => { const l = byFam.get(m.family); if (!l || !l.length) return true; const k = l.findIndex(t => t.tier === m.tier); return k >= 0 && k < Math.max(1, Math.ceil(l.length / 2)); };
    for (let i = 0; i < trials; i++) {
      const r = Emulator.rng(mix(seed, i));
      const res = Calc.runOnce(item, cfg, r);
      if (res.noHandler) { out.noHandler = res.noHandler; break; }
      for (const v of res.invalid || []) out.invalid[v] = (out.invalid[v] || 0) + 1;
      const fin = res.item;
      out.ops += res.actions;
      for (const id of res.used) out.used[id] = (out.used[id] || 0) + 1;
      const added = fin.mods.filter(m => !origKeys.has(modKey(m)) && !m.marker && !m.unrevealed);
      const finKeys = new Set(fin.mods.map(modKey));
      const lost = item.mods.filter(m => !finKeys.has(modKey(m)));
      const nd = { Prefix: Object.assign({}, needs.Prefix), Suffix: Object.assign({}, needs.Suffix) };
      let useful = 0, good = 0, fractJunk = false;
      for (const m of added) {
        const k = (m.family && Data.TEXT[m.family] ? Data.TEXT[m.family].join(' / ') : m.lines.join(' / ')) + ' (' + (m.side || '?') + (m.fractured ? ', Fractured' : '') + ')';
        out.appear[k] = (out.appear[k] || 0) + 1;
        if (m.side && nd[m.side][m.category] > 0 && !junk(m)) { nd[m.side][m.category]--; useful++; if (upper(m)) good++; } else if (m.fractured) fractJunk = true;
      }
      // a mod "lost" only matters if the route removed it (forgemark replacements are intended)
      let lostKeep = false;
      for (const m of lost) { const t = m.lines.join(' / '); out.lost[t] = (out.lost[t] || 0) + 1; if (keepKeys.has(modKey(m))) lostKeep = true; }
      const allUseful = added.length > 0 && useful === added.length;
      out.eGood += good; out.eUseful += useful; out.eAdded += added.length;
      if (allUseful) out.pAllUseful++;
      if (lostKeep) out.pLostKeep++;
      if (added.length > useful) out.pJunk++;
      if (fractJunk) out.pFractJunk++;
      if (allUseful && !lostKeep && !(res.invalid || []).length) out.pRoute++;
      if (Calc.evaluate(fin, goal)) out.p66++;
      const cap = Data.capacityFor(fin.itemClass, fin.rarity);
      out.future.freeSlots += cap ? Math.max(0, cap.max - fin.counts.explicit) : 0;
      if (!fin.mods.some(m => m.desecrated || m.unrevealed) && fin.rarity === 'Rare') out.future.desecration++;
      if (!fin.mods.some(m => m.fractured) && !fin.reforged) out.future.forgemark++;
      if (!fin.mods.some(m => m.crafted)) out.future.essence++;
    }
    const n = out.noHandler ? 0 : trials;
    const f = v => n ? v / n : null;
    const planned = {};
    for (const s of route.steps) for (const id of componentsOf(s.op, s.params)) if (id !== 'well-of-souls' && id !== 'conquerors_reforging_bench') planned[id] = (planned[id] || 0) + 1;
    const fam = strategyFamily(Object.keys(planned).concat(route.steps.some(s => s.op === 'reforge') ? ['conquerors_reforging_bench'] : []));
    return {
      route: route.name, id: route.id, family: fam, kind: 'simulation', basis: Data.WEIGHT_MODEL.note, gameProbability: 'unknown', noHandler: out.noHandler,
      resources: { planned, orbs: Object.entries(planned).filter(([id]) => typeOf(id) === 'currency').reduce((t, [, q]) => t + q, 0), omens: Object.entries(planned).filter(([id]) => typeOf(id) === 'omen').reduce((t, [, q]) => t + q, 0),
        bonesForgemarks: Object.entries(planned).filter(([id]) => ['bone', 'forge'].includes(typeOf(id))).reduce((t, [, q]) => t + q, 0), essences: Object.entries(planned).filter(([id]) => typeOf(id) === 'essence').reduce((t, [, q]) => t + q, 0) },
      pRoute: f(out.pRoute), pAllUseful: f(out.pAllUseful), pLostKeep: f(out.pLostKeep), pJunk: f(out.pJunk), pFractJunk: f(out.pFractJunk), p66: f(out.p66),
      used: Object.fromEntries(Object.entries(out.used).map(([id, v]) => [id, f(v)])), eUseful: f(out.eUseful), eGood: f(out.eGood), eAdded: f(out.eAdded), avgOps: f(out.ops),
      appear: Object.entries(out.appear).map(([k, v]) => ({ mod: k, p: v / Math.max(1, n) })).sort((a, b) => b.p - a.p),
      lost: Object.entries(out.lost).map(([k, v]) => ({ mod: k, p: v / Math.max(1, n), keep: [...keepKeys.values()].includes(k) || [...keepKeys.values()].some(x => x.startsWith(k)) })).sort((a, b) => b.p - a.p),
      invalid: Object.entries(out.invalid).map(([k, v]) => ({ reason: k, p: v / Math.max(1, n) })),
      future: { freeSlots: f(out.future.freeSlots), desecration: f(out.future.desecration), forgemark: f(out.future.forgemark), essence: f(out.future.essence) },
      risk: riskLevel(f(out.pLostKeep), f(out.pJunk), f(out.pFractJunk)), trials: n, seed
    };
  }
  function riskLevel(lost, junk, fract) {
    if (lost === null) return 'unknown';
    if (lost > 0.2 || fract > 0.5) return 'high';
    if (lost > 0 || junk > 0.5 || fract > 0) return 'medium';
    return 'low';
  }
  /** o: { cost: r → Chaos of one attempt or null, stake: item price in Chaos }. With prices the best route is the cheapest per strong wanted mod: routes that add a different number of mods become comparable. */
  function compareWhatIf(results, o) {
    const ok = results.filter(r => !r.noHandler && r.trials);
    if (!ok.length) return null;
    const per = r => { const c = o && o.cost(r); return c === null || c === undefined || !(r.eGood > 0.005) ? null : (c + (o.stake || 0)) / r.eGood; };
    if (o && ok.every(r => o.cost(r) !== null) && ok.some(r => per(r) !== null)) {
      const b = ok.filter(r => per(r) !== null && (r.pLostKeep || 0) <= Math.min(...ok.map(x => x.pLostKeep || 0)) + 0.02).sort((x, y) => per(x) - per(y))[0];
      if (b) return { best: b.id, text: _T('Дешевле всего за один сильный нужный мод: ') + b.id + ' «' + b.route + '» — ' + (Math.round(per(b) * 10) / 10) + ' Chaos' + (o.stake ? _T(' вместе с ценой предмета') : _T(' без цены предмета')) + _T('. Это Monte Carlo по весам сообщества, а не игровая вероятность.') };
    }
    const score = r => (r.pRoute || 0) - 2 * (r.pLostKeep || 0) - 0.5 * (r.pFractJunk || 0);
    const best = ok.slice().sort((a, b) => score(b) - score(a) || (a.resources.orbs + a.resources.omens + a.resources.bonesForgemarks) - (b.resources.orbs + b.resources.omens + b.resources.bonesForgemarks))[0];
    return { best: best.id, text: _T('Модельная оценка: лучший маршрут — ') + best.id + ' «' + best.route + _T('» (нужный результат ') + pctx(best.pRoute) + _T(', потеря ценного мода ') + pctx(best.pLostKeep) + _T('). Это Monte Carlo по весам сообщества, а не игровая вероятность.') };
  }

  // ======================================================================= BATCH SIMULATOR
  /** Build the run configuration for a strategy id: 'plan:safe|optimal|high' (adaptive), 'route:<k>' (fixed plan), or a What-If route. */
  function batchConfig(item, an, strategy, opts = {}) {
    const goal = Calc.goalFromTarget(an);
    const base = { goal, seed: opts.seed >>> 0, runs: Math.max(1, Math.min(1000000, opts.runs || 1000)), maxActions: opts.maxActions || 40, prices: opts.prices || {} };
    let cfg, label, deterministic = false, ids = [];
    if (strategy && strategy.kind === 'whatif') {
      cfg = { mode: 'route', route: graphOf(strategy.route), maxActions: strategy.route.steps.length + 2 }; label = 'What-If ' + strategy.route.id + ': ' + strategy.route.name;
      ids = strategy.route.steps.flatMap(s => componentsOf(s.op, s.params));
    } else {
      const [mode, key] = String(strategy || 'plan:optimal').split(':');
      const plan = an.strategies && an.strategies[key];
      if (!plan) throw new Error(_T('Стратегия недоступна: ') + strategy);
      ids = plan.steps.flatMap(s => s.components.map(c => c.id));
      deterministic = plan.steps.filter(s => !s.optional).every(s => s.deterministic);
      if (mode === 'route') { cfg = { mode: 'route', route: Calc.routeFromPlan(plan, an) }; label = _T('Фиксированный маршрут ') + key; }
      else { cfg = { mode: 'adaptive', strategy: key }; label = _T('Адаптивно (') + key + _T('): план пересчитывается после каждого шага'); }
    }
    return Object.assign(base, cfg, { label, family: strategyFamily(ids), deterministic, strategyId: strategy && strategy.kind === 'whatif' ? 'whatif:' + strategy.route.id : strategy });
  }
  function batchState(cfg) {
    return { cfg, done: 0, successes: 0, full66: 0, reqHist: {}, actionHist: {}, currency: {}, cost: 0, actions: 0, best: null, worst: null, noHandler: null, invalidRuns: 0, failures: {}, ms: 0, version: Data.GAME_VERSION };
  }
  /** Process `count` more runs. Seeds are derived per run index → identical results however the work is split (stop / continue). */
  function batchRun(startItem, state, count, onProgress) {
    const cfg = state.cfg, goal = cfg.goal;
    const reqs = goal.groups[0].reqs;
    const end = Math.min(cfg.runs, state.done + count);
    const t0 = Date.now();
    const stats = { stepStats: {} };
    for (let i = state.done; i < end; i++) {
      const r = Emulator.rng(mix(cfg.seed, i));
      const one = Calc.runOnce(startItem, cfg, r, stats);
      if (one.noHandler) { state.noHandler = one.noHandler; break; }
      const fin = one.item;
      const hit = reqs.filter(q => Calc.matchReq(fin, q)).length;
      const ok = Calc.evaluate(fin, goal);
      const full = Calc.evaluate(fin, { groups: [goal.groups[1]] });
      state.done = i + 1;
      if (ok) state.successes++;
      if (full) state.full66++;
      if ((one.invalid || []).length) state.invalidRuns++;
      if (!ok) { const k = String(one.reason).split(':')[0]; state.failures[k] = (state.failures[k] || 0) + 1; }
      state.reqHist[hit] = (state.reqHist[hit] || 0) + 1;
      state.actionHist[one.actions] = (state.actionHist[one.actions] || 0) + 1;
      state.actions += one.actions;
      for (const u of one.used) state.currency[u] = (state.currency[u] || 0) + 1;
      state.cost += Calc.costOf(one.used, cfg.prices);
      const snap = () => ({ run: i, hit, actions: one.actions, success: ok, mods: fin.mods.map(m => (m.side ? m.side[0] : '?') + ' ' + m.lines.join(' / ') + (m.tier ? ' T' + m.tier : '') + (m.fractured ? ' [F]' : '') + (m.desecrated ? ' [D]' : '')) });
      if (!state.best || hit > state.best.hit || (hit === state.best.hit && one.actions < state.best.actions)) state.best = snap();
      if (!state.worst || hit < state.worst.hit || (hit === state.worst.hit && one.actions > state.worst.actions)) state.worst = snap();
      if (onProgress && (state.done % 250 === 0)) onProgress({ done: state.done, successes: state.successes, runs: cfg.runs });
    }
    state.ms += Date.now() - t0;
    return state;
  }
  function median(hist, n) {
    const keys = Object.keys(hist).map(Number).sort((a, b) => a - b);
    let acc = 0; for (const k of keys) { acc += hist[k]; if (acc >= n / 2) return k; } return null;
  }
  function batchSummary(state) {
    const n = state.done, cfg = state.cfg;
    const reqs = cfg.goal.groups[0].reqs.length;
    const rate = n ? state.successes / n : null;
    const se = n ? Math.sqrt(rate * (1 - rate) / n) : null;
    return {
      label: cfg.label, family: cfg.family, runs: n, of: cfg.runs, seed: cfg.seed, complete: n >= cfg.runs, ms: state.ms, noHandler: state.noHandler,
      successRate: rate, ci95: se === null ? null : [Math.max(0, rate - 1.96 * se), Math.min(1, rate + 1.96 * se)],
      targetAffixes: { required: reqs, avg: n ? Object.entries(state.reqHist).reduce((t, [k, v]) => t + k * v, 0) / n : null, hist: state.reqHist },
      full66: n ? state.full66 / n : null,
      avgAttempts: n ? state.actions / n : null, medianAttempts: n ? median(state.actionHist, n) : null, attemptHist: state.actionHist,
      avgCurrency: Object.fromEntries(Object.entries(state.currency).map(([k, v]) => [k, v / Math.max(1, n)])),
      avgCost: n && Object.keys(cfg.prices || {}).length ? state.cost / n : null,
      best: state.best, worst: state.worst, failures: state.failures, invalidRuns: state.invalidRuns,
      exact: cfg.deterministic ? { p: rate, note: _T('Все шаги детерминированы — результат точный.') } : { p: null, note: _T('Точная игровая вероятность недоступна: веса спавна PoE2 не опубликованы.') },
      monteCarlo: { p: rate, note: _T('Monte Carlo по весам сообщества (') + n + _T(' попыток, seed ') + cfg.seed + ').' },
      unknown: { note: _T('Игровая вероятность: Unknown.') }
    };
  }
  /** Rough throughput estimate (runs / second) measured on a short probe; used to warn before 1,000,000 runs. */
  function estimateTime(perRunMs, runs) { return perRunMs * runs / 1000; }

  // ======================================================================= ABYSS MOD FINDER
  /** P(the desired family is among `k` distinct options drawn by tier weight) — exact under the model. */
  function pInDraws(fams, targetId, k) {
    const total = fams.reduce((t, f) => t + f.w, 0);
    if (!total) return 0;
    const go = (avail, W, depth) => {
      if (depth === k || !avail.length) return 0;
      let p = 0;
      for (const f of avail) {
        const q = f.w / W;
        if (f.id === targetId) p += q;
        else p += q * go(avail.filter(x => x !== f), W - f.w, depth + 1);
      }
      return p;
    };
    return go(fams, total, 0);
  }
  function abyssFind(q) {
    const cls = q.itemClass;
    const ilvl = q.itemLevel || null;
    const base = q.baseType ? Data.ITEM_BASES[q.baseType] || null : null;
    const pool = base ? Data.pool(base.pool) : Object.values(Data.POOLS).find(p => p.itemClass === cls) || null;
    const it = q.item || null;
    const bones = (Data.BONES || []).map(b => {
      let ok = true, reason = '';
      if (!b.classes.includes(cls)) { ok = false; reason = _T('Не подходит для ') + cls + _T(' (только ') + b.classes.join(', ') + ').'; }
      else if (b.maxItemLevel && ilvl && ilvl > b.maxItemLevel) { ok = false; reason = _T('Только для предметов iLvl ≤ ') + b.maxItemLevel + '.'; }
      else if (q.grade && b.grade !== q.grade) { ok = false; reason = _T('Другой грейд.'); }
      return { id: b.id, name: b.name, grade: b.grade, icon: b.icon, minModLevel: b.minModLevel || 0, maxItemLevel: b.maxItemLevel || null, ok, reason };
    });
    const usable = bones.filter(b => b.ok);
    const stateIssues = [];
    if (it) {
      if (it.rarity !== 'Rare') stateIssues.push(_T('Desecration работает только на Rare (сейчас ') + it.rarity + ').');
      if (it.flags && it.flags.corrupted) stateIssues.push(_T('Corrupted — Desecration невозможна.'));
      if (it.mods.some(m => m.desecrated && m.family !== 'abyssal_mark')) stateIssues.push(_T('На предмете уже есть Desecrated-мод (один на предмет). Omen of Light + Annulment уберёт только его.'));
    }
    const sides = q.side ? [q.side] : SIDES;
    const present = new Set(it ? it.mods.map(m => m.group).filter(Boolean) : []);
    const rec = usable.find(b => b.grade === (q.grade || (ilvl && ilvl <= 64 ? 'gnawed' : 'preserved'))) || usable.find(b => b.grade === 'preserved') || usable[0] || null;
    const minLevel = rec ? rec.minModLevel : 0;
    const mods = [];
    const exclusive = new Set(((pool && pool.specialFamilies && pool.specialFamilies.desecrated) || []).map(f => f.id));
    if (pool) for (const f of pool.families.concat((pool.specialFamilies && pool.specialFamilies.desecrated) || [])) {
      if (!sides.includes(f.side)) continue;
      const tiers = f.tiers.map(t => ({ tier: t.tier, name: t.name, ilvl: t.ilvl, ranges: t.ranges, reachable: (!ilvl || t.ilvl <= ilvl) && t.ilvl >= minLevel && (!q.minTier || t.tier <= q.minTier) }));
      const blocked = present.has(f.group) ? _T('Группа уже на предмете') : null;
      mods.push({ family: f.id, side: f.side, category: f.category, label: (f.text || Data.TEXT[f.id] || [f.id]).join(' / ') + (exclusive.has(f.id) ? _T(' — только Desecration (') + (f.tiers[0] && f.tiers[0].name || '') + ')' : ''), exclusive: exclusive.has(f.id), tiers, reachable: tiers.some(t => t.reachable) && !blocked, blocked,
        bestReachable: (tiers.find(t => t.reachable) || {}).tier || null, desired: q.family ? f.id === q.family : q.category ? f.category === q.category : false });
    }
    // model odds for the desired family appearing among the three Reveal options
    let odds = null;
    const desired = mods.find(m => m.desired);
    if (desired && pool && rec) {
      const famsW = pool.families.concat((pool.specialFamilies && pool.specialFamilies.desecrated) || []).filter(f => f.side === desired.side && !present.has(f.group)).map(f => ({ id: f.id, w: f.tiers.filter(t => (!ilvl || t.ilvl <= ilvl) && t.ilvl >= minLevel).length })).filter(f => f.w > 0);
      const fw = famsW.find(f => f.id === desired.family);
      if (fw) {
        const okTiers = desired.tiers.filter(t => t.reachable).length;
        const pTier = fw.w ? okTiers / fw.w : 0;
        const p3 = pInDraws(famsW, desired.family, Data.DESECRATION.revealOptions) * pTier;
        odds = { pIn3: p3, pEchoes: 1 - Math.pow(1 - p3, 2), families: famsW.length, tierShare: pTier, basis: Data.WEIGHT_MODEL.note, game: 'unknown' };
      } else odds = { pIn3: 0, pEchoes: 0, families: famsW.length, note: _T('Нужный мод недоступен с этой костью/iLvl.') };
    }
    const bothOpen = it ? (() => { const c = Data.capacityFor(it.itemClass, 'Rare'); return c && it.counts.prefixes < c.maxPrefixes && it.counts.suffixes < c.maxSuffixes; })() : null;
    const omens = [];
    const side = q.side || (desired && desired.side) || null;
    if (side) omens.push({ id: side === 'Prefix' ? 'omen-sinistral-necromancy' : 'omen-dextral-necromancy', name: nameOf(side === 'Prefix' ? 'omen-sinistral-necromancy' : 'omen-dextral-necromancy'),
      use: bothOpen === null ? 'conditional' : bothOpen, reason: bothOpen === null ? _T('Нужен, если на другой стороне тоже есть свободный слот.') : bothOpen ? _T('Обе стороны открыты — без Omen мод может уйти на другую сторону.') : _T('Другая сторона заполнена — Desecration и так попадёт в ') + side + _T('; Omen лишний.') });
    if (odds) omens.push({ id: 'omen-abyssal-echoes', name: nameOf('omen-abyssal-echoes'), use: odds.pIn3 > 0 && odds.pIn3 < 0.5, reason: odds.pIn3 > 0 ? _T('Повторный набор из 3 вариантов: модельно ') + pctx(odds.pIn3) + ' → ' + pctx(odds.pEchoes) + '.' : _T('Нужного мода нет в пуле — Echoes не поможет.') });
    omens.push({ id: 'omen-light', name: nameOf('omen-light'), use: !!(it && it.mods.some(m => m.desecrated && !m.unrevealed)), reason: it && it.mods.some(m => m.desecrated && !m.unrevealed) ? _T('На предмете уже есть Desecrated-мод: Omen of Light + Annulment удалит только его, затем можно повторить.') : _T('Нужен только для повторной попытки, когда Desecrated-мод уже есть.') });
    for (const o of (Data.ABYSS_OMENS || []).filter(o => ['omen-sovereign', 'omen-liege', 'omen-blackblooded'].includes(o.id))) omens.push({ id: o.id, name: o.name, use: false, unavailable: true, reason: _T('Только оружие и бижутерия; эксклюзивные моды Личей не загружены — не предлагается.') });
    return {
      itemClass: cls, baseType: q.baseType || null, itemLevel: ilvl, poolLoaded: !!pool, pool: pool ? pool.label : null, bones, recommendedBone: rec, mods, desired: desired || null, odds, omens, stateIssues,
      well: { options: Data.DESECRATION.revealOptions, rules: [_T('Desecration добавляет Unrevealed-мод; его нужно раскрыть в Well of Souls.'), _T('Предлагается ') + Data.DESECRATION.revealOptions + _T(' варианта, выбирается один. С Omen of Abyssal Echoes — один повторный набор, можно выбрать из любого набора.'), _T('Если на предмете 6/6, перед добавлением удаляется случайный мод той же стороны.'), _T('Реальные варианты известны только в игре — приложение их не выдумывает.')] },
      exclusivesNote: exclusive.size ? _T('Включены ') + exclusive.size + _T(' Desecrated-эксклюзивов (Amanamu / Kurgal / Ulaman) из данных клиента игры.') : Data.DESECRATION.exclusivesLoaded ? null : _T('Эксклюзивные Desecrated-моды Amanamu / Kurgal / Ulaman не загружены — показан общий пул базы.'),
      basis: Data.WEIGHT_MODEL.note
    };
  }

  // ======================================================================= MODIFIER EXPLORER
  const TAG_FILTERS = {
    defence: c => c === 'defence' || c === 'defence_utility', resistance: c => /^res_/.test(c), life: c => c === 'life' || c === 'regen', mana: c => c === 'mana',
    movement: c => c === 'speed', attack_speed: c => c === 'speed_attack', crit: c => c === 'crit', elemental: (c, t) => c === 'damage' && /Fire|Cold|Lightning/i.test(t), physical: (c, t) => c === 'damage' && /Physical/i.test(t)
  };
  let _entries = null, _entriesKey = null;
  function allEntries() {
    const key = Object.keys(Data.POOLS).length + ':' + (Data.SNAPSHOT ? Data.SNAPSHOT.id : 'builtin');
    if (_entries && _entriesKey === key) return _entries;
    const rows = [];
    for (const [pid, pool] of Object.entries(Data.POOLS)) if (!(Data.SNAPSHOT && pool.source !== 'repoe')) for (const f of pool.families) rows.push({ key: pid + ':' + f.id, poolId: pid, pool, family: f, itemClass: pool.itemClass, side: f.side, category: f.category, group: f.group, text: (Data.TEXT[f.id] || [f.id]).join(' / '), tiers: f.tiers });
    const known = new Set(rows.map(r => r.family.id));
    for (const g of Data.GENERIC || []) if (!known.has(g.family)) rows.push({ key: 'generic:' + g.family, poolId: null, pool: null, family: { id: g.family, group: g.family, side: g.side, category: g.category, tiers: [] }, itemClass: null, side: g.side, category: g.category, group: g.family, text: g.family.replace(/_/g, ' '), tiers: [] });
    _entries = rows; _entriesKey = key;
    return rows;
  }
  function essencesFor(familyId, cls) { return (Data.ESSENCES || []).filter(e => e.family === familyId && (!cls || (e.byClass && e.byClass[cls]))); }
  function explore(f = {}) {
    const q = (f.q || '').trim().toLowerCase();
    let rows = allEntries();
    if (f.itemClass) rows = rows.filter(r => !r.itemClass || r.itemClass === f.itemClass);
    if (f.baseType) { const b = Data.ITEM_BASES[f.baseType]; rows = rows.filter(r => b ? r.poolId === b.pool : true); }
    if (f.side) rows = rows.filter(r => r.side === f.side);
    if (f.group) rows = rows.filter(r => r.group === f.group);
    if (q) rows = rows.filter(r => (r.text + ' ' + r.family.id + ' ' + L(r.category) + ' ' + r.tiers.map(t => t.name).join(' ')).toLowerCase().includes(q));
    if (f.tags && f.tags.length) rows = rows.filter(r => f.tags.some(t => TAG_FILTERS[t] && TAG_FILTERS[t](r.category, r.text)));
    if (f.itemLevel) rows = rows.filter(r => !r.tiers.length || r.tiers.some(t => t.ilvl <= f.itemLevel));
    if (f.tier) rows = rows.filter(r => r.tiers.some(t => t.tier === Number(f.tier) && (!f.itemLevel || t.ilvl <= f.itemLevel)));
    if (f.desecrated) rows = rows.filter(r => r.pool && (Data.BONES || []).some(b => b.classes.includes(r.itemClass)));
    if (f.fractured) rows = rows.filter(r => r.pool && (Data.FORGE_MATERIALS || []).some(m => m.kind === 'forgemark' && m.classes.includes(r.itemClass)));
    if (f.crafted) rows = rows.filter(r => essencesFor(r.family.id, r.itemClass).length);
    if (f.bloodforged) {
      const bf = [];
      for (const [pid, pool] of Object.entries(Data.POOLS)) for (const fam of (pool.specialFamilies && pool.specialFamilies.bloodforged) || []) if (!f.itemClass || pool.itemClass === f.itemClass) bf.push({ key: pid + ':bf:' + fam.id, poolId: pid, pool, family: fam, itemClass: pool.itemClass, side: fam.side, category: fam.category, group: fam.group, text: (fam.text || [fam.id]).join(' / '), tiers: fam.tiers });
      rows = bf;
    }
    // Without a base filter the same family repeats in every base pool of a class: show it once per class.
    if (!f.baseType) { const seen = new Set(); rows = rows.filter(r => { const k = (r.itemClass || '') + '|' + r.family.id + '|' + r.tiers.length; if (seen.has(k)) return false; seen.add(k); return true; }); }
    return {
      rows: rows.map(r => ({ key: r.key, family: r.family.id, side: r.side, category: r.category, categoryLabel: L(r.category), text: r.text, itemClass: r.itemClass, pool: r.pool ? r.pool.label : null,
        tiers: r.tiers.length, tiersAtIlvl: f.itemLevel ? r.tiers.filter(t => t.ilvl <= f.itemLevel).length : r.tiers.length, minIlvl: r.tiers.length ? Math.min(...r.tiers.map(t => t.ilvl)) : null, maxIlvl: r.tiers.length ? Math.max(...r.tiers.map(t => t.ilvl)) : null, loaded: !!r.pool })),
      note: f.bloodforged ? (rows.length ? _T('Bloodforged-моды (домен conquerors в данных клиента) — получаются только через Bloodvial + Reforging.') : _T('Bloodforged-пул в загруженных данных отсутствует.')) : null,
      coverage: Data.SNAPSHOT ? _T('Данные RePoE (клиент игры): ') + Data.SNAPSHOT.bases + _T(' баз, ') + Data.SNAPSHOT.pools + _T(' пулов, снимок ') + Data.SNAPSHOT.id + '.' : _T('Полные тиры загружены для: ') + Object.values(Data.POOLS).map(p => p.label).join(', ') + _T('. Остальные классы — только распознаваемые шаблоны (без тиров).')
    };
  }
  function modCard(key, ctx = {}) {
    let r = allEntries().find(x => x.key === key);
    if (!r && /:bf:/.test(key)) { const [pid, , fid] = key.split(':'); const pool = Data.POOLS[pid]; const fam = pool && ((pool.specialFamilies || {}).bloodforged || []).find(x => x.id === fid); if (fam) r = { key, poolId: pid, pool, family: fam, itemClass: pool.itemClass, side: fam.side, category: fam.category, group: fam.group, text: (fam.text || [fam.id]).join(' / '), tiers: fam.tiers, bloodforged: true }; }
    if (!r) return null;
    const cls = r.itemClass;
    const ilvl = ctx.itemLevel || null;
    const tiers = r.tiers.map(t => ({ tier: t.tier, name: t.name, ilvl: t.ilvl, ranges: t.ranges, atIlvl: !ilvl || t.ilvl <= ilvl }));
    const how = [];
    if (r.pool) {
      const grade = (min) => tiers.filter(t => t.ilvl >= min && t.atIlvl).map(t => 'T' + t.tier);
      how.push({ method: 'Regular Currency', available: true, detail: _T('Transmutation / Augmentation / Regal / Alchemy / Exalted / Chaos могут добавить мод случайно. Greater Exalted/Regal (уровень ≥35): ') + (grade(35).join(', ') || _T('нет тиров')) + '. Perfect (≥50): ' + (grade(50).join(', ') || _T('нет тиров')) + '.', components: ['exalted', 'greater-exalted', 'perfect-exalted', 'chaos', 'regal'] });
      how.push({ method: 'Omen-assisted Craft', available: true, detail: (r.side === 'Prefix' ? 'Omen of Sinistral Exaltation / Coronation' : 'Omen of Dextral Exaltation / Coronation') + _T(' направляют мод в ') + r.side + _T('; Omen of Greater Exaltation добавляет два мода за один Exalted Orb.'), components: [r.side === 'Prefix' ? 'omen-sinistral-exaltation' : 'omen-dextral-exaltation', 'omen-greater-exaltation'] });
      const ess = essencesFor(r.family.id, cls);
      how.push({ method: 'Essence', available: ess.length > 0, detail: ess.length ? ess.map(e => e.name + ' (' + e.byClass[cls].join('–') + ', ' + e.on + ')').join('; ') : _T('Для этого класса нет Essence с этим модом.'), components: ess.map(e => e.id) });
      const bones = (Data.BONES || []).filter(b => b.classes.includes(cls));
      how.push({ method: 'Desecration (Abyss)', available: bones.length > 0, detail: bones.length ? bones.map(b => b.name + (b.minModLevel ? _T(' (уровень ≥') + b.minModLevel + ')' : '') + (b.maxItemLevel ? ' (iLvl ≤' + b.maxItemLevel + ')' : '')).join(', ') + _T(' → Reveal в Well of Souls: мод может оказаться среди 3 вариантов (не гарантировано).') : _T('Нет кости для этого класса.'), components: bones.map(b => b.id) });
      const forge = (Data.FORGE_MATERIALS || []).filter(m => m.kind === 'forgemark' && m.classes.includes(cls));
      how.push({ method: 'Forgemark / Reforging', available: forge.length > 0, detail: forge.length ? forge.map(m => m.name + (m.minModLevel ? _T(' (уровень ≥') + m.minModLevel + ')' : '')).join(', ') + _T(' → случайный Fractured-мод той же стороны; этот мод возможен, но не гарантирован.') : _T('Нет материала для этого класса.'), components: forge.map(m => m.id) });
      how.push({ method: 'Bloodforged', available: false, detail: _T('Bloodforged-пул не опубликован — способ не подтверждён.'), components: [] });
    } else how.push({ method: '—', available: false, detail: _T('Пул этого класса не загружен: тиры, требования и способы получения неизвестны. Мод только распознаётся парсером.'), components: [] });
    const bases = r.pool ? Object.values(Data.ITEM_BASES).filter(b => b.pool === r.poolId).map(b => b.name) : [];
    const src = r.pool ? Data.SOURCES[r.pool.source] : null;
    return { key, title: r.text, family: r.family.id, side: r.side, category: r.category, categoryLabel: L(r.category), group: r.group, tags: [r.category, r.group, r.side].filter(Boolean),
      itemClass: cls, pool: r.pool ? r.pool.label : null, tiers, spawnWeight: r.pool && r.pool.weightsAvailable ? _T('см. источник') : _T('Не опубликован (Unknown)'), compatibleBases: bases, howToGet: how,
      source: src ? { name: src.name, url: src.url } : { name: _T('Шаблон распознавания парсера'), url: null }, version: Data.GAME_VERSION, snapshot: Data.DATA_SNAPSHOT };
  }

  // ======================================================================= CRAFT PLAN EXPORT
  function exportPlan(o) {
    const { an, rev } = o; const A = Advisor();
    const plan = o.plan || an.strategies[o.strategy || an.recommended];
    const it = an.item;
    const steps = [];
    const totals = {};
    const addTot = (id, qty) => { if (id === 'well-of-souls' || id === 'conquerors_reforging_bench') return; totals[id] = (totals[id] || 0) + qty; };
    if (o.route) {
      o.route.steps.forEach((s, i) => {
        const comps = componentsOf(s.op, s.params).map(id => ({ id, name: nameOf(id), icon: iconOf(id), type: typeOf(id), qty: 1 }));
        comps.forEach(c => addTot(c.id, 1));
        steps.push({ n: i + 1, title: s.label || stepLabel(s.op, s.params), action: s.label || stepLabel(s.op, s.params), components: comps, reason: o.route.why || _T('Маршрут из What-If Simulator.'), expected: _T('Случайный результат'), risk: '—', random: s.op !== 'forgemark', alternatives: [], probability: { kind: 'unknown', text: _T('Игровая вероятность неизвестна') } });
      });
    } else for (const s of plan.steps) {
      const d = A.describeStep(s, an);
      s.components.forEach(c => addTot(c.id, c.qty || 1));
      steps.push({ n: s.n, title: d.title, action: d.action, optional: !!s.optional, components: s.components.map(c => ({ id: c.id, name: c.name, icon: c.icon || iconOf(c.id), type: c.type, qty: c.qty || 1 })), reason: d.reason, expected: d.expected, risk: d.risk || '—', riskLevel: d.riskLevel,
        random: !s.deterministic, confirm: !!d.confirm, alternatives: d.alternatives || [],
        probability: s.deterministic ? { kind: 'deterministic', text: _T('Детерминированный шаг') } : { kind: 'unknown', text: (d.odds || _T('Игровая вероятность неизвестна')) + (s.omenSearch ? ' · Omen Optimizer: ' + s.omenSearch.rows.length + _T(' комбинаций сравнено') : '') } });
    }
    const resources = Object.entries(totals).map(([id, qty]) => ({ id, name: nameOf(id), icon: iconOf(id), type: typeOf(id), qty }));
    const byType = t => resources.filter(r => r.type === t);
    const random = steps.some(s => s.random);
    const tv = targetSummary(an);
    return {
      format: 'poe2-crafting-lab/plan', formatVersion: 1, app: 'PoE2 Crafting Lab', createdAt: o.now || new Date().toISOString(),
      database: { game: Data.GAME_VERSION, snapshot: Data.DATA_SNAPSHOT, dataset: o.dataset || Data.GAME_VERSION },
      revision: rev ? { id: rev.id, seq: rev.seq, fingerprint: rev.fingerprint } : null,
      strategy: o.route ? 'What-If: ' + o.route.name : (A.STRATEGY_META[plan.strategy] ? A.STRATEGY_META[plan.strategy].name : plan.strategy),
      item: { name: it.name, baseType: it.baseType, itemClass: it.itemClass, itemLevel: it.itemLevel, rarity: it.rarity, counts: { current: it.counts.explicit, max: it.counts.max, prefixes: it.counts.prefixes + '/' + it.counts.maxPrefixes, suffixes: it.counts.suffixes + '/' + it.counts.maxSuffixes },
        mods: it.mods.map((m, i) => ({ side: m.side, text: m.lines.join(' / '), tier: m.tier, quality: ((an.quality || []).find(q => q.index === i) || {}).rec || null, fractured: !!m.fractured, crafted: !!m.crafted, desecrated: !!m.desecrated })) },
      target: tv,
      sidePlan: plan ? { Prefix: (plan.final.prefixes || 0) + '/' + plan.final.maxPrefixes, Suffix: (plan.final.suffixes || 0) + '/' + plan.final.maxSuffixes, reachesFull: plan.reachesFull } : null,
      steps, resources,
      omens: byType('omen'), bones: byType('bone'), forgemarks: byType('forge'), bench: steps.some(s => s.components.some(c => c.id === 'conquerors_reforging_bench')),
      risks: steps.filter(s => s.risk && s.risk !== '—').map(s => _T('Шаг ') + s.n + ': ' + s.risk),
      alternatives: steps.flatMap(s => s.alternatives.map(a => _T('Шаг ') + s.n + ': ' + a)),
      probability: { game: _T('Unknown — веса спавна PoE2 не опубликованы.'), model: Data.WEIGHT_MODEL.note },
      warnings: (random ? [_T('Результат случайный: шаги со случайным исходом не гарантируют нужный мод. После каждого шага вставляйте предмет и пересчитывайте план.')] : []).concat(steps.some(s => s.confirm) ? [_T('Есть шаги, которые могут уничтожить LOCKED-мод — нужно подтверждение.')] : [])
    };
  }
  const h = s => String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const abbr = n => String(n || '?').replace(/^(Omen of( the)?|Orb of|Greater Essence of( the)?|Essence of( the)?)\s+/i, '').split(/\s+/).map(w => w[0]).join('').slice(0, 3).toUpperCase();
  function iconTag(c) { return '<span class="ic"><b>' + h(abbr(c.name)) + '</b>' + (c.icon ? '<img src="' + h(Data.iconSrc(c.icon)) + '" alt="" onload="this.previousSibling.style.visibility=\'hidden\'" onerror="this.remove()">' : '') + '</span>'; }
  function planHTML(x) {
    const css = 'body{font:14px/1.5 system-ui,Segoe UI,sans-serif;color:#1d1a16;max-width:860px;margin:24px auto;padding:0 18px}h1{font-size:22px;margin:0}h2{font-size:15px;margin:22px 0 8px;border-bottom:1px solid #d8cfc0;padding-bottom:4px;text-transform:uppercase;letter-spacing:.06em;color:#6b4e1e}' +
      '.meta{color:#6b6257;font-size:12px}.warn{border:1px solid #c58a1a;background:#fff6e2;padding:8px 12px;border-radius:6px;margin:12px 0}table{border-collapse:collapse;width:100%}td,th{border-bottom:1px solid #eee5d6;padding:5px 6px;text-align:left;vertical-align:top;font-size:13px}' +
      '.ic{position:relative;display:inline-flex;width:30px;height:30px;border-radius:6px;background:#2a2118;color:#e8c67a;font:700 10px system-ui;align-items:center;justify-content:center;margin-right:4px;vertical-align:middle}.ic img{position:absolute;inset:0;width:100%;height:100%;object-fit:contain}' +
      '.step{border:1px solid #e3d9c8;border-radius:8px;padding:10px 12px;margin:8px 0;break-inside:avoid}.step h3{margin:0 0 4px;font-size:15px}.tag{display:inline-block;font-size:11px;padding:1px 6px;border-radius:9px;background:#efe6d6;margin-left:6px}.rnd{background:#fde7c4}.det{background:#d9efd9}@media print{body{margin:0}}';
    const rows = (arr, cols) => '<table><tr>' + cols.map(c => '<th>' + h(c[0]) + '</th>').join('') + '</tr>' + arr.map(r => '<tr>' + cols.map(c => '<td>' + c[1](r) + '</td>').join('') + '</tr>').join('') + '</table>';
    return '<!DOCTYPE html><html lang="ru"><head><meta charset="utf-8"><title>' + h('Craft Plan — ' + (x.item.name || x.item.baseType)) + '</title><style>' + css + '</style></head><body>' +
      '<h1>Craft Plan — ' + h(x.item.name || x.item.baseType) + _T('</h1><div class="meta">PoE2 Crafting Lab · база данных PoE2 ') + h(x.database.game) + _T(' (снимок ') + h(x.database.snapshot) + _T(') · план создан ') + h(new Date(x.createdAt).toLocaleString((globalThis.PCL.I18N ? globalThis.PCL.I18N.locale() : undefined))) + (x.revision ? _T(' · ревизия #') + h(x.revision.seq) + ' (' + h(String(x.revision.fingerprint).slice(0, 10)) + ')' : '') + _T(' · стратегия: ') + h(x.strategy) + '</div>' +
      x.warnings.map(w => '<div class="warn">⚠ ' + h(w) + '</div>').join('') +
      '<h2>Item Overview</h2>' + rows([x.item], [['Base Type', r => h(r.baseType)], [_T('Класс'), r => h(r.itemClass)], ['Item Level', r => h(r.itemLevel)], [_T('Редкость'), r => h(r.rarity)], [_T('Моды'), r => h(r.counts.current + '/' + r.counts.max + ' · P ' + r.counts.prefixes + ' · S ' + r.counts.suffixes)]]) +
      '<h2>Current Modifiers</h2>' + rows(x.item.mods, [[_T('Сторона'), m => h(m.side)], [_T('Мод'), m => h(m.text) + (m.fractured ? ' <span class="tag">Fractured</span>' : '') + (m.crafted ? ' <span class="tag">Crafted</span>' : '') + (m.desecrated ? ' <span class="tag">Desecrated</span>' : '')], ['Tier', m => h(m.tier ? 'T' + m.tier : '—')], [_T('Оценка'), m => h(m.quality || '—')]]) +
      '<h2>Target Modifiers · Prefix / Suffix Plan</h2>' + rows(['Prefix', 'Suffix'].map(s => ({ s, t: x.target[s] })), [[_T('Сторона'), r => h(r.s) + (x.sidePlan ? _T(' (после плана ') + h(x.sidePlan[r.s]) + ')' : '')], [_T('Цели'), r => r.t.map(t => (t.done ? '✓ ' : '○ ') + h(t.label)).join('<br>')]]) +
      '<h2>Crafting Steps</h2>' + x.steps.map(s => '<div class="step"><h3>' + h(s.n + '. ' + s.title) + (s.random ? _T('<span class="tag rnd">случайный</span>') : _T('<span class="tag det">детерминированный</span>')) + (s.optional ? _T('<span class="tag">необязательный</span>') : '') + '</h3>' +
        '<div>' + s.components.map(c => iconTag(c) + h((c.qty > 1 ? c.qty + '× ' : '') + c.name)).join(' &nbsp; ') + '</div><div>' + h(s.action) + _T('</div><div class="meta">Зачем: ') + h(s.reason) + _T('</div><div class="meta">Ожидание: ') + h(s.expected) + _T(' · Риск: ') + h(s.risk) + _T('</div><div class="meta">Вероятность: ') + h(s.probability.text) + '</div>' +
        (s.alternatives.length ? _T('<div class="meta">Альтернативы: ') + h(s.alternatives.join(' | ')) + '</div>' : '') + '</div>').join('') +
      '<h2>Resources</h2>' + rows(x.resources, [['', r => iconTag(r)], [_T('Ресурс'), r => h(r.name)], [_T('Тип'), r => h(r.type)], [_T('Кол-во'), r => h(r.qty)]]) +
      (x.omens.length ? '<h2>Omens</h2>' + x.omens.map(r => iconTag(r) + h(r.qty + '× ' + r.name)).join('<br>') : '') +
      (x.bones.length ? '<h2>Abyss Bones</h2>' + x.bones.map(r => iconTag(r) + h(r.qty + '× ' + r.name)).join('<br>') : '') +
      (x.forgemarks.length || x.bench ? '<h2>Forgemarks · Varric\'s Reforging Bench</h2>' + x.forgemarks.map(r => iconTag(r) + h(r.qty + '× ' + r.name)).join('<br>') + (x.bench ? _T('<p>Reforging в Varric\'s Reforging Bench — результат Forgemark случайный и становится Fractured.</p>') : '') : '') +
      '<h2>Risks</h2>' + (x.risks.length ? '<ul>' + x.risks.map(r => '<li>' + h(r) + '</li>').join('') + '</ul>' : '<p>—</p>') +
      '<h2>Alternatives</h2>' + (x.alternatives.length ? '<ul>' + x.alternatives.map(r => '<li>' + h(r) + '</li>').join('') + '</ul>' : '<p>—</p>') +
      '<h2>Probability Information</h2><p>' + h(x.probability.game) + _T('</p><p class="meta">Модель приложения: ') + h(x.probability.model) + '</p>' +
      '<p class="meta">Database Version: PoE2 ' + h(x.database.game) + ' · ' + h(x.database.snapshot) + _T(' · Дата создания плана: ') + h(x.createdAt) + '</p></body></html>';
  }
  /** Plain-text lines for image/PDF rendering (canvas in the UI). */
  function planLines(x) {
    const L2 = [];
    L2.push({ t: 'Craft Plan — ' + (x.item.name || x.item.baseType), s: 'h1' });
    L2.push({ t: 'PoE2 ' + x.database.game + _T(' · снимок ') + x.database.snapshot + ' · ' + new Date(x.createdAt).toLocaleString((globalThis.PCL.I18N ? globalThis.PCL.I18N.locale() : undefined)) + ' · ' + x.strategy, s: 'meta' });
    for (const w of x.warnings) L2.push({ t: '⚠ ' + w, s: 'warn' });
    L2.push({ t: 'ITEM OVERVIEW', s: 'h2' });
    L2.push({ t: x.item.baseType + ' · ' + x.item.itemClass + ' · iLvl ' + x.item.itemLevel + ' · ' + x.item.rarity + ' · ' + x.item.counts.current + '/' + x.item.counts.max + ' (P ' + x.item.counts.prefixes + ', S ' + x.item.counts.suffixes + ')', s: 'p' });
    L2.push({ t: 'CURRENT MODIFIERS', s: 'h2' });
    for (const m of x.item.mods) L2.push({ t: (m.side || '?') + ' · ' + m.text + (m.tier ? ' · T' + m.tier : '') + (m.quality ? ' · ' + m.quality : '') + (m.fractured ? ' · Fractured' : '') + (m.crafted ? ' · Crafted' : '') + (m.desecrated ? ' · Desecrated' : ''), s: 'p' });
    L2.push({ t: 'TARGET MODIFIERS / PREFIX-SUFFIX PLAN', s: 'h2' });
    for (const s of SIDES) L2.push({ t: s + (x.sidePlan ? ' → ' + x.sidePlan[s] : '') + ': ' + x.target[s].map(t => (t.done ? '✓ ' : '○ ') + t.label).join(', '), s: 'p' });
    L2.push({ t: 'CRAFTING STEPS', s: 'h2' });
    for (const s of x.steps) {
      L2.push({ t: s.n + '. ' + s.title + (s.random ? _T('  [случайный]') : _T('  [детерминированный]')), s: 'h3', icons: s.components });
      L2.push({ t: s.components.map(c => (c.qty > 1 ? c.qty + '× ' : '') + c.name).join(' + '), s: 'p' });
      L2.push({ t: _T('Зачем: ') + s.reason, s: 'meta' });
      L2.push({ t: _T('Ожидание: ') + s.expected + _T(' · Риск: ') + s.risk, s: 'meta' });
      L2.push({ t: _T('Вероятность: ') + s.probability.text, s: 'meta' });
      if (s.alternatives.length) L2.push({ t: _T('Альтернативы: ') + s.alternatives.join(' | '), s: 'meta' });
    }
    L2.push({ t: 'RESOURCES', s: 'h2' });
    for (const r of x.resources) L2.push({ t: r.qty + '× ' + r.name + ' (' + r.type + ')', s: 'p', icons: [r] });
    L2.push({ t: 'RISKS', s: 'h2' }); for (const r of x.risks.length ? x.risks : ['—']) L2.push({ t: r, s: 'p' });
    L2.push({ t: 'ALTERNATIVES', s: 'h2' }); for (const r of x.alternatives.length ? x.alternatives : ['—']) L2.push({ t: r, s: 'p' });
    L2.push({ t: 'PROBABILITY INFORMATION', s: 'h2' }); L2.push({ t: x.probability.game, s: 'p' }); L2.push({ t: _T('Модель: ') + x.probability.model, s: 'meta' });
    L2.push({ t: 'Database Version: PoE2 ' + x.database.game + ' (' + x.database.snapshot + _T(') · Дата: ') + x.createdAt, s: 'meta' });
    return L2;
  }
  /** Minimal PDF writer: one JPEG image per A4 page (text is rendered to the image, so Cyrillic is exact). */
  function pdfFromJpegs(pages) {
    const enc = s => { const a = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) a[i] = s.charCodeAt(i) & 0xff; return a; };
    const parts = []; let len = 0; const offs = [];
    const push = b => { parts.push(b); len += b.length; };
    const obj = (n, body) => { offs[n] = len; push(enc(n + ' 0 obj\n')); for (const b of body) push(typeof b === 'string' ? enc(b) : b); push(enc('\nendobj\n')); };
    push(enc('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n'));
    const W = 595.28, H = 841.89;
    const n = pages.length;
    const kids = []; for (let i = 0; i < n; i++) kids.push((3 + i * 3) + ' 0 R');
    obj(1, ['<< /Type /Catalog /Pages 2 0 R >>']);
    obj(2, ['<< /Type /Pages /Count ' + n + ' /Kids [' + kids.join(' ') + '] >>']);
    pages.forEach((p, i) => {
      const po = 3 + i * 3, co = po + 1, io = po + 2;
      const scale = Math.min(W / p.width, H / p.height);
      const w = (p.width * scale).toFixed(2), hh = (p.height * scale).toFixed(2), y = (H - p.height * scale).toFixed(2);
      const content = 'q ' + w + ' 0 0 ' + hh + ' 0 ' + y + ' cm /Im0 Do Q';
      obj(po, ['<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + W + ' ' + H + '] /Resources << /XObject << /Im0 ' + io + ' 0 R >> >> /Contents ' + co + ' 0 R >>']);
      obj(co, ['<< /Length ' + content.length + ' >>\nstream\n' + content + '\nendstream']);
      obj(io, ['<< /Type /XObject /Subtype /Image /Width ' + p.width + ' /Height ' + p.height + ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ' + p.bytes.length + ' >>\nstream\n', p.bytes, '\nendstream']);
    });
    const total = 3 + n * 3;
    const xref = len;
    let x = 'xref\n0 ' + total + '\n0000000000 65535 f \n';
    for (let i = 1; i < total; i++) x += String(offs[i]).padStart(10, '0') + ' 00000 n \n';
    push(enc(x + 'trailer\n<< /Size ' + total + ' /Root 1 0 R >>\nstartxref\n' + xref + '\n%%EOF\n'));
    const out = new Uint8Array(len); let o = 0; for (const b of parts) { out.set(b, o); o += b.length; }
    return out;
  }

  const Tools = {
    coach, coachCheck, continueVsRestart, summaryOf, targetSummary,
    presetRoutes, runWhatIf, compareWhatIf, componentsOf, stepLabel, graphOf, strategyFamily,
    batchConfig, batchState, batchRun, batchSummary, estimateTime,
    abyssFind, pInDraws, explore, modCard, TAG_FILTERS,
    exportPlan, planHTML, planLines, pdfFromJpegs,
    nameOf, iconOf, typeOf, mix
  };
  PCL.Tools = Tools;
  if (typeof module !== 'undefined' && module.exports) module.exports = Tools;
})(typeof globalThis !== 'undefined' ? globalThis : this);
