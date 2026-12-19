/*
 * PoE2 Crafting Lab — CATALYST ENGINE (spec v3.3, section 5–7)
 *
 * Rules come from PCL.Knowledge (each with its evidence status). Nothing here invents a number:
 *   · classes            standard → Rings/Amulets, Refined → Jewels (VERIFIED_DATA); Belts and everything else rejected
 *   · maximum quality    20 % default (CROSS_CHECKED) + "+X% to Maximum Quality" lines on the item (Breach Rings: VERIFIED_DATA)
 *   · magnitude          +1 % per 1 % quality on mods whose CLIENT tags match (CROSS_CHECKED); rounding down = ESTIMATED
 *   · replacement        another Catalyst replaces the quality type (VERIFIED_DATA)
 *   · quality per use    UNKNOWN — the emulator models the state "at maximum quality" and says so
 *   · Catalysing Omen    consumes ALL catalyst quality on the next Exalted Orb (VERIFIED_DATA); multiplier UNKNOWN
 */
(function (root) {
  'use strict';
  const PCL = root.PCL = root.PCL || {};
  const req = n => (typeof require !== 'undefined' ? require('./' + n + '.js') : null);
  const K = () => PCL.Knowledge || req('knowledge');
  const Data = () => PCL.Data || req('data');

  const JEWELLERY = ['Rings', 'Amulets'];
  const normClass = item => { const D = Data(); return D && D.normalizeClass ? D.normalizeClass(item.itemClass) : item.itemClass; };

  /** Can this Catalyst be applied to this item? {ok, code, reason, rule} */
  function compat(item, catId) {
    const c = K().catalyst(catId);
    if (!c) return { ok: false, code: 'unknown_catalyst', reason: 'Unknown Catalyst' };
    const cls = normClass(item);
    if (item.flags && item.flags.corrupted) return { ok: false, code: 'corrupted', reason: 'Corrupted item cannot be modified', rule: null };
    if (item.rarity === 'Unique') return { ok: false, code: 'unique', reason: 'Unique items are outside the normal workflow' };
    if (cls === 'Belts') return { ok: false, code: 'belt', reason: 'Catalysts do not apply to Belts', rule: c.rule };
    if (!c.classes.includes(cls)) return { ok: false, code: c.refined ? 'refined_needs_jewel' : 'standard_needs_ring_amulet', reason: c.refined ? 'Refined Catalysts apply to Jewels only' : 'Catalysts apply to Rings and Amulets only', rule: c.rule };
    return { ok: true, code: 'ok', rule: c.rule, catalyst: c };
  }

  /** Maximum quality from the item's own lines; default 20 %. */
  function maxQuality(item) {
    const lines = [].concat(item.implicits || [], (item.mods || []).flatMap(m => m.lines || []), item.enchants || [], item.runeMods || []).map(x => typeof x === 'string' ? x : (x && (x.text || (x.lines || []).join(' '))) || '');
    let extra = 0; const from = [];
    for (const l of lines) { const m = /\+(\d+)% to Maximum Quality/i.exec(l); if (m) { extra += Number(m[1]); from.push(l.trim()); } }
    return { value: 20 + extra, base: 20, extra, from, status: extra ? K().rule('catalyst.breach_ring_max_quality').status : K().rule('catalyst.default_max_quality').status };
  }

  /** Client modifier tags of a mod: pool family tags, else tags from Advanced Item Description; null = unknown. */
  function tagsOf(item, mod) {
    const fam = item.pool && mod.family ? (item.pool.families || []).find(f => f.id === mod.family) : null;
    if (fam && Array.isArray(fam.tags) && fam.tags.length) return fam.tags.map(t => String(t).toLowerCase());
    if (Array.isArray(mod.metaTags) && mod.metaTags.length) return mod.metaTags.map(t => String(t).toLowerCase().replace(/\s+/g, '_'));
    return null;
  }

  /** Which Catalyst type the current quality line names (null when not catalyst quality). */
  function currentType(item) {
    if (!item.qualityType) return null;
    const q = item.qualityType.toLowerCase();
    const c = K().CATALYSTS.find(x => !x.refined && q.includes(x.label.toLowerCase().split(/[ ,]/)[0].replace(/s$/, '')));
    return c ? c.typeKey : null;
  }

  /** Mods a Catalyst type would enhance. */
  function matching(item, catId) {
    const c = K().catalyst(catId); if (!c) return { matched: [], unknown: [] };
    const matched = [], unknown = [];
    for (const m of item.mods || []) {
      if (m.unrevealed || m.marker) continue;
      const t = tagsOf(item, m);
      if (!t) { unknown.push(m); continue; }
      if (t.some(x => c.tags.includes(x))) matched.push(m);
    }
    return { matched, unknown };
  }

  /** Enhanced value at quality q; rounding down to the displayed precision (ESTIMATED). */
  function enhance(v, q) {
    if (typeof v !== 'number') return v;
    const raw = v * (100 + q) / 100;
    if (Number.isInteger(v)) return Math.floor(raw + 1e-9);
    const dec = (String(v).split('.')[1] || '').length;
    const p = 10 ** dec; return Math.floor(raw * p + 1e-9) / p;
  }

  /**
   * Before/after for every affected mod at maximum quality. Values pasted from the game ALREADY include the current
   * catalyst quality, so mods of the current type are first scaled back (base ≈ value × 100 / (100 + q), ESTIMATED);
   * switching to another type therefore shows the loss on those mods too.
   */
  function preview(item, catId) {
    const ok = compat(item, catId); if (!ok.ok) return { ok: false, compat: ok };
    const max = maxQuality(item); const { matched, unknown } = matching(item, catId);
    const cur = currentType(item); const q = cur ? (item.quality || 0) : 0;
    const curCat = cur ? K().CATALYSTS.find(c => !c.refined && c.typeKey === cur) : null;
    const curSet = new Set(curCat && q ? matching(item, curCat.id).matched.map(m => m.index) : []);
    const newSet = new Set(matched.map(m => m.index));
    const rows = [];
    for (const m of item.mods || []) {
      if (!newSet.has(m.index) && !curSet.has(m.index)) continue;
      const base = m.values.map(v => typeof v === 'number' && curSet.has(m.index) ? v * 100 / (100 + q) : v);
      const after = base.map((v, i) => newSet.has(m.index) ? enhance(typeof m.values[i] === 'number' && Number.isInteger(m.values[i]) ? v : v, max.value) : (typeof v === 'number' ? enhance(v, 0) : v));
      rows.push({ index: m.index, text: m.lines.join(' / '), before: m.values.slice(), after, gains: newSet.has(m.index), loses: curSet.has(m.index) && !newSet.has(m.index), baseEstimated: curSet.has(m.index) });
    }
    return { ok: true, catalyst: ok.catalyst, quality: max, current: cur ? { type: cur, quality: q } : null, replaces: !!(cur && cur !== ok.catalyst.typeKey), rows, unknownTags: unknown.map(m => m.index),
      magnitudeStatus: K().rule('catalyst.magnitude_per_quality').status, roundingStatus: K().rule('catalyst.rounding').status, perUse: K().rule('catalyst.quality_per_use').status };
  }

  /**
   * Validate an Omen set together with Catalyst quality for ONE Exalted Orb.
   * Returns {status: VALID|CONDITIONAL|ESTIMATED|REJECTED, notes[]}.
   */
  function validateExaltOmens(item, omens) {
    const o = new Set(omens || []); const notes = [];
    if (!o.has('omen-catalysing-exaltation')) return { status: 'VALID', notes };
    if (!item.qualityType || !item.quality) return { status: 'REJECTED', code: 'no_quality', notes: ['Omen of Catalysing Exaltation needs Catalyst quality on the item'] };
    const ct = currentType(item);
    if (!ct) return { status: 'REJECTED', code: 'not_catalyst_quality', notes: ['quality is not Catalyst quality'] };
    let status = 'ESTIMATED'; notes.push('chance increase multiplier: UNKNOWN');
    if (o.has('omen-greater-exaltation')) { status = 'ESTIMATED'; notes.push('Catalysing + Greater: boost on the second modifier is not documented'); }
    if (o.has('omen-dextral-exaltation') && o.has('omen-sinistral-exaltation')) return { status: 'REJECTED', code: 'both_sides', notes: ['Dextral and Sinistral exclude each other'] };
    return { status, notes, consumes: { type: ct, quality: item.quality } };
  }

  /**
   * Catalyst strategy for the item in the current plan:
   *   apply_final  — finished item: catalyse the valuable matching mods (no later Exalt with Catalysing)
   *   before_exalt — open slot + target tag: Catalyst → Catalysing Omen → Exalted Orb (ESTIMATED), then reapply
   *   skip         — wrong class, no matching tag, or would be consumed
   */
  function strategy(item, ctx) {
    ctx = ctx || {};
    const cls = normClass(item);
    const pool = K().CATALYSTS.filter(c => c.classes.includes(cls));
    if (cls === 'Belts') return { action: 'skip', code: 'belt', reason: 'Catalysts do not apply to Belts' };
    if (!pool.length) return { action: 'skip', code: 'class', reason: 'class has no Catalysts' };
    if (item.flags && item.flags.corrupted) return { action: 'skip', code: 'corrupted', reason: 'corrupted' };
    const keep = new Set(ctx.keep || []);
    const scored = pool.map(c => {
      const { matched, unknown } = matching(item, c.id);
      const val = matched.filter(m => !keep.size || keep.has(m.index));
      const w = ctx.weights || {}; return { id: c.id, name: c.name, icon: c.icon, tags: c.tags, matched: matched.map(m => m.index), valuable: val.map(m => m.index), unknown: unknown.length, score: val.reduce((t, m) => t + (w[m.index] || 10), 0) * 10 + matched.length };
    }).sort((a, b) => b.score - a.score);
    const best = scored[0];
    const cur = currentType(item);
    const willExaltWithCatalysing = !!ctx.laterCatalysing;
    const finished = ctx.finished !== undefined ? ctx.finished : !(ctx.freeSlots > 0);
    if (!best || !best.valuable.length) return { action: 'skip', code: 'no_tag', reason: 'no valuable modifier has a matching tag', rows: scored };
    if (cur === K().catalyst(best.id).typeKey && item.quality >= maxQuality(item).value) return { action: 'skip', code: 'already', reason: 'already at maximum quality of this type', rows: scored, best };
    if (finished && !willExaltWithCatalysing) return { action: 'apply_final', best, rows: scored, status: K().rule('catalyst.magnitude_per_quality').status,
      replaces: item.qualityType && cur !== K().catalyst(best.id).typeKey ? item.qualityType : null };
    if (ctx.targetTag && ctx.freeSlots > 0 && item.rarity === 'Rare') {
      const t = pool.find(c => c.tags.includes(ctx.targetTag));
      if (t) return { action: 'before_exalt', catalyst: t.id, omen: K().CATALYSING_OMEN.id, status: 'ESTIMATED', rows: scored, best,
        note: 'all quality is consumed by the Exalted Orb — reapply the final Catalyst afterwards', reapply: best.id };
    }
    return { action: 'defer', code: 'not_finished', reason: 'apply after the last modifier-adding step', rows: scored, best };
  }

  const Catalyst = { compat, maxQuality, tagsOf, currentType, matching, enhance, preview, validateExaltOmens, strategy, JEWELLERY };
  PCL.Catalyst = Catalyst;
  if (typeof module !== 'undefined' && module.exports) module.exports = Catalyst;
})(typeof globalThis !== 'undefined' ? globalThis : this);
