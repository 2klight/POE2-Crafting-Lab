/*
 * PoE2 Crafting Lab — RECIPE VALIDATION ENGINE, MODIFIER ACQUISITION MATRIX, PERFECT ESSENCE ANALYSIS (spec v3.3 §29–37)
 *
 * validate(an, key)   — checks A–F on a built plan and gives one route class:
 *                       VALID · VALID_WITH_RANDOM_RISK · CONDITIONAL · ESTIMATED · BLOCKED · REJECTED
 *   A  item state      parse errors, ambiguity, corrupted / unique, current revision
 *   B  action legality every step kind is in the action registry and allowed for this class (Catalyst classes, benches)
 *   C  capacity/sides  final prefixes / suffixes within the Rare limits
 *   D  eligibility     planned target families exist in the pool at this item level; no group conflict
 *   E  evidence        each step's rule status (Knowledge): UNKNOWN / ESTIMATED never drive a "VALID" route
 *   F  negative rules  the negative recipe library (Divine as default, wrong bench, destructive step on a KEEP mod …)
 * acquisition(item)   — every method that can (or cannot, with the reason) put each pool family on this item
 * perfectEssences(an) — Perfect Essences usable on this Rare (Battle included): random removal risk, Suffix capacity,
 *                       Crystallisation requirement, conflict, disputed classes (Talismans)
 * noRoute(an)         — the exact reason when no plan exists (never a generic "No confirmed action")
 */
(function (root) {
  'use strict';
  const PCL = root.PCL = root.PCL || {};
  const req = n => (typeof require !== 'undefined' ? require('./' + n + '.js') : null);
  const K = () => PCL.Knowledge || req('knowledge');
  const D = () => PCL.Data || req('data');

  const CLASSES = ['VALID', 'VALID_WITH_RANDOM_RISK', 'CONDITIONAL', 'ESTIMATED', 'BLOCKED', 'REJECTED'];
  const RANK = Object.fromEntries(CLASSES.map((c, i) => [c, i]));
  const worst = (a, b) => (RANK[a] >= RANK[b] ? a : b);

  // Step kind → evidence rule (ids in Knowledge.RULES) or a fixed status for the orb basics
  const STEP_RULE = {
    transmute: 'VERIFIED_DATA', augment: 'VERIFIED_DATA', regal: 'VERIFIED_DATA', alchemy: 'VERIFIED_DATA', exalt: 'VERIFIED_DATA', essence: 'VERIFIED_DATA',
    replace: 'VERIFIED_DATA', annul_targeted: 'VERIFIED_DATA', light_annul: 'VERIFIED_DATA', fracture: 'VERIFIED_DATA', desecrate: 'CROSS_CHECKED', abyss_replace: 'CROSS_CHECKED',
    reveal: 'CROSS_CHECKED', forgemark: 'rule:bench.forgemark_station', reforge: 'rule:bench.forgemark_station', upgrade: 'rule:bench.forgemark_station',
    catalyst: 'rule:catalyst.magnitude_per_quality', rune: 'rule:socket.iron_rune_finish', replace_options: 'VERIFIED_DATA', restart: 'VERIFIED_DATA', divine: 'VERIFIED_DATA',
    essence_rare: 'rule:peob.effect', astrid: 'rule:crafted.astrid'
  };
  const statusOfStep = st => {
    const r = STEP_RULE[st.kind]; if (!r) return 'UNKNOWN';
    if (r.startsWith('rule:')) { const x = K().rule(r.slice(5)); return x ? x.status : 'UNKNOWN'; }
    if (st.kind === 'exalt' && (st.components || []).some(c => c.id === 'omen-catalysing-exaltation')) return 'ESTIMATED';
    return r;
  };
  const NON_FACT_OK = new Set(['GUIDE_ONLY']); // station naming only — the mechanics themselves are imported data

  // ------------------------------------------------------------------ PERFECT ESSENCES on a Rare
  function perfectEssences(item) {
    const Data = D(); const cls = Data.normalizeClass(item.itemClass);
    if (item.rarity !== 'Rare') return { applicable: false, reason: 'not_rare', rows: [] };
    const cap = Data.capacityFor(item.itemClass, 'Rare'); if (!cap) return { applicable: false, reason: 'capacity', rows: [] };
    const mods = (item.mods || []).filter(m => !m.unrevealed);
    const removable = mods.filter(m => !m.fractured);
    const rows = [];
    const byName = {};
    for (const e of Data.ESSENCES) if (e.on === 'Rare' && e.grade === 'perfect') (byName[e.name] = byName[e.name] || []).push(e);
    for (const [name, recs] of Object.entries(byName)) {
      const e = recs.find(x => x.byClass && x.byClass[cls]);
      const battle = name === 'Perfect Essence of Battle';
      if (!e) {
        if (battle && cls === 'Talismans') rows.push({ name, id: null, ok: false, code: 'disputed', status: K().rule('peob.talismans').status, reason: 'Talismans: sources disagree — not offered automatically' });
        else if (battle) rows.push({ name, id: null, ok: false, code: 'class', status: 'VERIFIED_DATA', reason: 'not for this item class (attack weapons only)' });
        continue;
      }
      const side = e.side; const sideFull = (side === 'Prefix' ? item.counts.prefixes >= cap.maxPrefixes : item.counts.suffixes >= cap.maxSuffixes);
      const conflict = mods.find(m => m.family && (m.family === e.family || (e.family && m.family.split('_')[0] === e.family) || (m.category && m.category === e.category && e.category === 'skill_level')));
      // When the essence's side is full the removal must hit that side: Omen of Dextral/Sinistral Crystallisation.
      const omen = sideFull ? (side === 'Suffix' ? 'omen-dextral-crystallisation' : 'omen-sinistral-crystallisation') : null;
      const pool = omen ? removable.filter(m => m.side === side) : removable;
      const value = e.byClass[cls];
      rows.push({ name, id: e.id, ok: !conflict && pool.length > 0, code: conflict ? 'group_conflict' : pool.length ? 'ok' : 'nothing_removable', side, value, modLevel: e.modLevel ? e.modLevel[cls] : null,
        text: (e.template || '').replace('#', value[0] === value[1] ? value[0] : value.join('–')), randomRemoval: true, omen, atRisk: pool.map(m => m.index), removalPool: pool.length,
        status: battle ? K().rule('peob.effect').status : 'VERIFIED_DATA', warning: 'Removes one random modifier', conflictWith: conflict ? conflict.index : null });
    }
    return { applicable: true, cls, rows };
  }

  // ------------------------------------------------------------------ ACQUISITION MATRIX
  function acquisition(item) {
    const Data = D(); const pool = item.pool; const cls = Data.normalizeClass(item.itemClass); const ilvl = item.itemLevel || 100;
    if (!pool) return { ok: false, reason: 'no_pool', rows: [], counts: {} };
    const ess = Data.ESSENCES.filter(e => e.byClass && e.byClass[cls]);
    const desec = new Set(((pool.specialFamilies || {}).desecrated || []).map(f => f.id));
    const blood = new Set(((pool.specialFamilies || {}).bloodforged || []).map(f => f.id));
    const forge = (Data.forgeFor ? Data.forgeFor(item.itemClass) : []).some(f => f.kind === 'forgemark');
    const bones = Data.bonesFor ? Data.bonesFor(item.itemClass, item.itemLevel).length > 0 : false;
    const present = new Set((item.mods || []).map(m => m.group).filter(Boolean));
    const fams = pool.families.concat(...Object.values(pool.specialFamilies || {}));
    const normalIds = new Set(pool.families.map(f => f.id));
    const counts = { families: 0, random: 0, essence: 0, desecration: 0, forgemark: 0, bloodforged: 0, none: 0 };
    const rows = [];
    for (const f of fams) {
      if (rows.some(r => r.family === f.id)) continue;
      counts.families++;
      const tiers = f.tiers || []; const reachable = tiers.filter(t => (t.ilvl || 0) <= ilvl);
      const normal = normalIds.has(f.id);
      const methods = [];
      const conflict = present.has(f.group) ? 'group already on the item' : null;
      // random orbs (Transmute / Augment / Regal / Alchemy / Exalted / Chaos) — normal pool only
      if (!normal) methods.push({ method: 'random', ok: false, reason: desec.has(f.id) ? 'desecrated-only modifier' : blood.has(f.id) ? 'bloodforged-only modifier' : 'not in the normal pool' });
      else if (!reachable.length) methods.push({ method: 'random', ok: false, reason: 'lowest tier needs item level ' + Math.min(...tiers.map(t => t.ilvl || 0)) });
      else methods.push({ method: 'random', ok: !conflict, reason: conflict, best: reachable.reduce((a, t) => (a && a.tier < t.tier ? a : t), null).tier });
      // essence
      const es = ess.filter(e => e.family && (e.family === f.id || e.family === f.group || (f.id && f.id.startsWith(e.family))));
      methods.push(es.length ? { method: 'essence', ok: !conflict, ids: es.map(e => e.id), reason: conflict } : { method: 'essence', ok: false, reason: 'no Essence guarantees it for this class' });
      // desecration
      methods.push(desec.has(f.id) ? { method: 'desecration', ok: bones && !conflict, reason: bones ? conflict : 'no Abyssal Bone for this class / item level' }
        : { method: 'desecration', ok: false, reason: 'not in the desecrated pool of this base' });
      // forgemark (random same-side replacement from the normal pool)
      methods.push(normal && forge && reachable.length ? { method: 'forgemark', ok: !conflict, random: true, reason: conflict } : { method: 'forgemark', ok: false, reason: forge ? 'not in the normal pool / item level' : 'no Forgemark material for this class' });
      // bloodforged
      if (blood.has(f.id)) methods.push({ method: 'bloodforged', ok: forge, reason: forge ? null : 'no Bloodvial for this class' });
      const any = methods.filter(m => m.ok);
      for (const m of any) counts[m.method] = (counts[m.method] || 0) + 1;
      if (!any.length) counts.none++;
      rows.push({ family: f.id, side: f.side, group: f.group, category: f.category, tags: f.tags || [], text: (f.text || []).join(' / '), methods, reachable: any.length > 0 });
    }
    return { ok: true, cls, ilvl, rows, counts };
  }

  // ------------------------------------------------------------------ ROUTE VALIDATION
  function validate(an, key) {
    const out = { routeClass: 'VALID', checks: {}, reasons: [], evidence: [] };
    const set = (id, ok, notes, cls) => { out.checks[id] = { ok, notes: notes || [] }; if (!ok && cls) out.routeClass = worst(out.routeClass, cls); };
    const item = an.item; const Data = D();
    // A — item state
    const aNotes = [];
    if (item.errors && item.errors.length) aNotes.push('parse errors: ' + item.errors.join('; '));
    if ((an.blocked || []).some(b => b.code === 'ambiguous')) aNotes.push('ambiguous affix sides — copy with Ctrl+Alt+C');
    if (item.flags && item.flags.corrupted && !an.revealOnly) aNotes.push('corrupted');
    if (item.rarity === 'Unique') aNotes.push('unique item — outside the normal workflow');
    set('A', !aNotes.length, aNotes, 'BLOCKED');
    const plan = an.strategies && an.strategies[key || an.recommended];
    if (!plan) { out.routeClass = worst(out.routeClass, 'BLOCKED'); out.reasons.push(noRoute(an)); return out; }
    const steps = plan.steps.filter(s => !s.optional);
    // B — action legality
    const bNotes = []; const cls = Data.normalizeClass(item.itemClass);
    for (const st of plan.steps) {
      if (!(st.kind in STEP_RULE)) bNotes.push('unknown action: ' + st.kind);
      if (st.kind === 'catalyst') { const c = PCL.Catalyst && PCL.Catalyst.compat(item, st.catalyst); if (!c || !c.ok) bNotes.push('catalyst not allowed: ' + (c ? c.code : 'engine')); }
      for (const c of st.components || []) if (c.type === 'place' && ['forgemark', 'reforge', 'upgrade'].includes(st.kind) && c.id !== 'conquerors_reforging_bench') bNotes.push('wrong station for ' + st.kind + ': ' + c.id);
    }
    set('B', !bNotes.length, bNotes, 'REJECTED');
    // C — capacity / sides
    const cap = Data.capacityFor(item.itemClass, 'Rare'); const f = plan.final || {};
    const cNotes = [];
    if (cap && (f.prefixes > cap.maxPrefixes || f.suffixes > cap.maxSuffixes)) cNotes.push('final state exceeds ' + cap.maxPrefixes + '+' + cap.maxSuffixes);
    set('C', !cNotes.length, cNotes, 'REJECTED');
    // D — eligibility of planned targets
    const dNotes = [];
    if (!an.pool) dNotes.push('modifier pool for this base is not loaded — outcomes cannot be checked');
    const groups = new Map();
    for (const m of item.mods || []) if (m.group) groups.set(m.group, (groups.get(m.group) || 0) + 1);
    for (const [g, n] of groups) if (n > 1) dNotes.push('group conflict on the item: ' + g);
    set('D', !dNotes.length, dNotes, an.pool ? 'REJECTED' : 'CONDITIONAL');
    // E — evidence per step
    for (const st of plan.steps) {
      const s = statusOfStep(st);
      out.evidence.push({ n: st.n, kind: st.kind, status: s, optional: !!st.optional });
      if (st.optional) continue;
      if (s === 'ESTIMATED') out.routeClass = worst(out.routeClass, 'ESTIMATED');
      else if (s === 'UNKNOWN' || s === 'DISPUTED' || s === 'OUTDATED' || s === 'REJECTED') out.routeClass = worst(out.routeClass, 'CONDITIONAL');
      else if (!K().FACT.has(s) && !NON_FACT_OK.has(s)) out.routeClass = worst(out.routeClass, 'CONDITIONAL');
    }
    out.checks.E = { ok: !out.evidence.some(e => !e.optional && ['ESTIMATED', 'UNKNOWN', 'DISPUTED'].includes(e.status)), notes: [] };
    // F — negative library
    const fNotes = [];
    // Divine is allowed only as the optional final polish of an item that needs nothing else (5.6.1), never as a plan step.
    if (steps.some(s => s.kind === 'divine' && (!s.optional || !s.polish || steps.some(x => !x.optional && x.kind !== 'divine')))) fNotes.push('NEG-11 Divine Orb as a plan step');
    // NEG-15: on a Magic item, never pay for a targeted removal before the Essence / Regal unless the mod is wrong for the class
    if (item.rarity === 'Magic') {
      const up = steps.findIndex(s => s.kind === 'essence' || s.kind === 'regal');
      steps.forEach((s, i) => { if (s.kind === 'annul_targeted' && (up < 0 || i < up) && s.removes && s.removes.verdict !== 'bad') fNotes.push('NEG-15 step ' + s.n + ' removes a non-harmful Magic modifier before the item becomes Rare'); });
    }
    const keep = new Set((an.quality || []).filter(q => q.rec === 'KEEP' || q.locked).map(q => q.index));
    for (const st of steps) {
      const victim = st.removes && st.removes.index !== undefined ? st.removes.index : null;
      if (victim !== null && keep.has(victim) && !st.requiresConfirm) fNotes.push('NEG-04/05 step ' + st.n + ' removes a KEEP modifier');
      if (st.kind === 'annul_targeted' && victim === null && (st.atRisk || []).some(m => keep.has(m.index)) && !st.requiresConfirm) fNotes.push('NEG-04 annulment may hit a KEEP modifier');
    }
    if (cls === 'Boots' && an.profile && !(item.mods || []).some(m => m.category === 'speed') && !([].concat((an.target || {}).Prefix || [], (an.target || {}).Suffix || [])).some(t => t.category === 'speed'))
      fNotes.push('NEG-07 boots target without Movement Speed');
    if (plan.steps.some(s => s.kind === 'catalyst') && cls === 'Belts') fNotes.push('NEG-10 catalyst on belts');
    set('F', !fNotes.length, fNotes, 'REJECTED');
    // random risk
    if (out.routeClass === 'VALID' && steps.some(s => s.random)) out.routeClass = 'VALID_WITH_RANDOM_RISK';
    for (const id of ['A', 'B', 'C', 'D', 'F']) for (const n of out.checks[id].notes) out.reasons.push(id + ': ' + n);
    return out;
  }

  /** Exact reason why no plan exists. */
  function noRoute(an) {
    const item = an.item || {};
    if (item.errors && item.errors.length) return { code: 'parse_error', text: 'item text could not be parsed: ' + item.errors[0] };
    const amb = (an.blocked || []).find(b => b.code === 'ambiguous'); if (amb) return { code: 'ambiguous_sides', text: 'affix sides are ambiguous — copy with Ctrl+Alt+C' };
    if (item.rarity === 'Unique') return { code: 'unique', text: 'unique items are not crafted in the normal workflow' };
    if (item.flags && item.flags.corrupted) return { code: 'corrupted', text: 'corrupted item cannot be modified' };
    if (!an.profile) return { code: 'no_profile', text: 'no crafting profile for this item class' };
    const hard = (an.blocked || []).find(b => !b.soft); if (hard) return { code: hard.code || 'blocked', text: hard.text };
    if (!an.pool) return { code: 'no_pool', text: 'modifier pool for this base is not in the active data' };
    if (an.completion && an.completion.grade === 'complete') return { code: 'complete', text: 'item already meets the target' };
    return { code: 'no_valid_route', text: 'every candidate route failed validation' };
  }

  /** Route ranking key (hard constraints first, then soft objectives) — used by tests and the report. */
  function rankKey(v, metrics) {
    return [RANK[v.routeClass], metrics ? metrics.keepRisk || 0 : 0, metrics ? -(metrics.plannedTargets || 0) : 0, metrics ? metrics.blindAdds || 0 : 0];
  }

  const Validator = { CLASSES, validate, noRoute, acquisition, perfectEssences, statusOfStep, rankKey };
  PCL.Validator = Validator;
  if (typeof module !== 'undefined' && module.exports) module.exports = Validator;
})(typeof globalThis !== 'undefined' ? globalThis : this);
