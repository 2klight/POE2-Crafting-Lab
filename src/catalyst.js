/*
 * PoE2 Crafting Lab — CATALYST ENGINE (spec v3.3, section 5–7)
 *
 * Rules come from PCL.Knowledge (each with its evidence status). Nothing here invents a number:
 *   · classes            standard → Rings/Amulets, Refined → Jewels (VERIFIED_DATA); Belts and everything else rejected
 *   · maximum quality    20 % default (CROSS_CHECKED) + "+X% to Maximum Quality" lines on the item (Breach Rings: VERIFIED_DATA)
 *   · magnitude          +1 % per 1 % quality on mods whose CLIENT tags match (CROSS_CHECKED); rounding down = ESTIMATED
 *   · replacement        another Catalyst replaces the quality type (VERIFIED_DATA)
 *   · quality per use    1%, sometimes 2% (checked in the game by the user, 2026-12-22; the chance of 2% is unknown) — units() is the most
 *                        that can be needed; Normal 5% is from a guide
 *   · Catalysing Omen    consumes ALL catalyst quality on the next Exalted Orb (VERIFIED_DATA); multiplier() is the
 *                        Craft of Exile formula (ESTIMATED) — every chance built on it is labelled as an estimate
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

  // ------------------------------------------------------------------ 7.1.0: how many Catalysts, what they change, how they steer an Exalted Orb
  const PER_USE = { Normal: 5, Magic: 1, Rare: 1 };
  /** The most Catalysts needed to bring the quality from `from` to `max` at this rarity: a lucky use adds 2%, so it is often fewer. */
  const units = (rarity, from, max) => Math.max(0, Math.ceil((max - (from || 0)) / (PER_USE[rarity] || 1)));
  /** Weight multiplier of matching modifiers when the Omen consumes q% quality. */
  const multiplier = q => (q > 0 ? 1 + 0.2 * Math.min(q, 20) + 0.12 * Math.max(0, q - 20) : 1);
  /** Quality of this Catalyst type already on the item. */
  const owned = (item, catId) => { const c = K().catalyst(catId); return c && currentType(item) === c.typeKey ? item.quality || 0 : 0; };

  /**
   * Final Catalyst of a finished ring or amulet, dearest effect first. A mod counts only when its number really changes
   * (+3 to skills stays +3 at 20%). cost = Catalysts × price; null when the price is unknown.
   */
  function finals(item, o) {
    o = o || {}; const cls = normClass(item), max = maxQuality(item).value, w = o.weights || {}, keep = new Set(o.keep || []);
    return K().CATALYSTS.filter(c => c.classes.includes(cls)).map(c => {
      const pv = preview(item, c.id); if (!pv.ok) return null;
      const rows = pv.rows.filter(r => r.gains && (!keep.size || keep.has(r.index)) && r.after.some((v, i) => v !== r.before[i]));
      const lose = pv.rows.filter(r => r.loses && (!keep.size || keep.has(r.index)) && r.after.some((v, i) => v !== r.before[i]));
      const n = units(item.rarity, owned(item, c.id), max), p = o.prices && o.prices[c.id];
      return { id: c.id, name: c.name, icon: c.icon, tags: c.tags, matched: rows.map(r => r.index), rows, lose, units: n, max, score: rows.reduce((t, r) => t + (w[r.index] || 10), 0) - lose.reduce((t, r) => t + (w[r.index] || 10), 0),
        price: typeof p === 'number' ? p : null, cost: typeof p === 'number' ? p * n : null };
    }).filter(x => x && x.matched.length && x.units > 0 && x.score > 0).sort((a, b) => b.score - a.score || (a.cost === null ? 1 : 0) - (b.cost === null ? 1 : 0) || (a.cost || 0) - (b.cost || 0));
  }

  const ROUTES = [{ omens: [], adds: 1, side: null }, { omens: ['omen-dextral-exaltation'], adds: 1, side: 'Suffix' }, { omens: ['omen-sinistral-exaltation'], adds: 1, side: 'Prefix' },
    { omens: ['omen-greater-exaltation'], adds: 2, side: null }, { omens: ['omen-greater-exaltation', 'omen-dextral-exaltation'], adds: 2, side: 'Suffix' }, { omens: ['omen-greater-exaltation', 'omen-sinistral-exaltation'], adds: 2, side: 'Prefix' }];
  /**
   * Steered Exalted Orb: what one Orb gives with Catalyst quality + Omen of Catalysing Exaltation, for every Catalyst type that
   * still has a target in the pool, every side Omen / Greater combination and every Orb grade — next to the plain Orb.
   * Only measured here: the engine compares WHOLE plans, because a steered Orb also decides what is left for the bone.
   * o: { cls, families, free:{Prefix,Suffix}, needs:{Prefix:{cat:n},Suffix:{..}}, worth (same shape, 0–1: what the mod means for the
   *      item), taken:Set(groups), ilvl, rarity (when the quality is applied), quality:{type,q}, max, prices, grades:[{id,minLevel}],
   *      base:{omens,adds,side,orb,minLevel}, reject(f) }
   * → { base, options:[{catalyst,units,omens,orb,cost,hits,chance,…}], open }
   */
  function steer(o) {
    const O = PCL.Odds || req('odds'); if (!O || !o.families) return null;
    const pr = id => (o.prices && typeof o.prices[id] === 'number' ? o.prices[id] : null);
    const open = o.free.Prefix + o.free.Suffix, total = s => Object.values(o.needs[s] || {}).reduce((t, v) => t + v, 0); if (open < 1) return null;
    const fams = o.families.filter(f => !o.taken.has(f.group) && !o.taken.has(f.id));
    const good = f => o.needs[f.side] && o.needs[f.side][f.category] > 0 && !(o.reject && o.reject(f));
    const hit = (f, t) => { if (!good(f)) return false; const u = f.tiers.filter(x => !o.ilvl || x.ilvl <= o.ilvl); return u.indexOf(t) < Math.max(1, Math.ceil(u.length / 2)); };
    // one flat list of (tier, weights) — every option is a sum over it (same numbers as Odds.single, which is too slow for ~200 options)
    if (/^(Wands|Staves|Sceptres|Foci)$/.test(o.cls)) return null;
    const cells = [];
    for (const f of fams) f.tiers.forEach((t, i) => {
      if (o.ilvl && t.ilvl > o.ilvl) return; const w = O.weight(f, i, o.cls), h = hit(f, t);
      cells.push({ side: f.side, ilvl: t.ilvl, tags: f.tags || [], lo: w[0], hi: w[1], hit: h, cat: f.category, worth: h ? (o.worth && o.worth[f.side] && o.worth[f.side][f.category] !== undefined ? o.worth[f.side][f.category] : 1) : 0 });
    });
    const evalOne = (r, orb, cat, q) => {
      const sides = ['Prefix', 'Suffix'].filter(s => o.free[s] > 0 && (!r.side || r.side === s)), mult = cat ? multiplier(q) : 1;
      let hl = 0, hh = 0, ol = 0, oh = 0; const by = new Map();
      for (const c of cells) {
        if (c.ilvl < orb.minLevel || !sides.includes(c.side)) continue;
        const k = mult > 1 && c.tags.some(t => cat.tags.includes(t)) ? mult : 1, a = c.lo * k, b = c.hi * k;
        if (!c.hit) { ol += a; oh += b; continue; }
        hl += a; hh += b; const g = by.get(c.side + c.cat) || { a: 0, b: 0, w: c.worth }; g.a += a; g.b += b; by.set(c.side + c.cat, g);
      }
      if (hh + oh === 0) return null;
      const tl = hl + ol, th = hh + oh; let p = 0;
      for (const g of by.values()) p += g.w * (g.a / (g.a + (th - g.b)) + g.b / (g.b + (tl - g.a))) / 2;
      const s = hh ? { lo: hl / (hl + oh), hi: hh / (hh + ol) } : { lo: 0, hi: 0 };
      const want = sides.reduce((t, x) => t + Math.min(o.free[x], total(x)), 0), any = O.any(s, r.adds);
      return { hits: Math.min(r.adds * p, want >= r.adds ? r.adds : 1 - Math.pow(1 - p, r.adds)), chance: any };
    };
    const cost = ids => ids.reduce((t, [id, n]) => (t === null || pr(id) === null ? (n ? null : t) : t + pr(id) * n), 0);
    const b0 = evalOne(o.base, { minLevel: o.base.minLevel || 0 }, null, 0); if (!b0) return null;
    const base = Object.assign({ adds: o.base.adds, omens: o.base.omens.slice(), orb: o.base.orb, cost: cost(o.base.omens.map(x => [x, 1]).concat([[o.base.orb, 1]])) }, b0);
    const options = [];
    for (const c of K().CATALYSTS.filter(x => x.classes.includes(o.cls))) {
      if (!fams.some(f => good(f) && f.tiers.some(t => hit(f, t)) && (f.tags || []).some(t => c.tags.includes(t)))) continue; // this type has no target left in the pool
      const have = o.quality && o.quality.type === c.typeKey ? o.quality.q : 0, tries = [{ q: o.max, n: units(o.rarity, have, o.max) }]; if (have > 0 && have < o.max) tries.push({ q: have, n: 0 });
      for (const r of ROUTES) {
        const onSide = r.side ? o.free[r.side] : open; if (onSide < r.adds) continue;
        if (r.side && !o.free[r.side === 'Prefix' ? 'Suffix' : 'Prefix']) continue; // the other side is full: the side Omen adds nothing
        for (const g of o.grades) for (const t of tries) {
          const e = evalOne(r, g, c, t.q); if (!e || !(e.hits > 0)) continue;
          const omens = r.omens.concat([K().CATALYSING_OMEN.id]), cc = cost([[c.id, t.n], [g.id, 1]].concat(omens.map(x => [x, 1])));
          options.push(Object.assign({ catalyst: c.id, name: c.name, icon: c.icon, tags: c.tags, units: t.n, quality: t.q, mult: multiplier(t.q), omens, adds: r.adds, side: r.side, orb: g.id, minLevel: g.minLevel, cost: cc, catalystCost: pr(c.id) === null ? (t.n ? null : 0) : pr(c.id) * t.n }, e));
        }
      }
    }
    return { base, options, open };
  }
  /** The few options worth a whole plan: the best ones by (cost + v × share of the open slots) ÷ hits for a cheap, a middle and a dear item. */
  function shortlist(st, limit) {
    const priced = st.options.filter(x => x.cost !== null), out = [], seen = new Set(), key = x => x.catalyst + '|' + x.side + '|' + x.adds;
    for (const v of [0, 50, 300]) for (const x of priced.slice().sort((a, b) => (a.cost + v * a.adds / st.open) / a.hits - (b.cost + v * b.adds / st.open) / b.hits).slice(0, limit || 4)) if (!seen.has(key(x))) { seen.add(key(x)); out.push(x); }
    return out;
  }

  /**
   * Sovereign Alloy on jewellery: a guaranteed Prefix "20–30% increased Explicit Resistance Modifier magnitudes"; one random
   * modifier goes. With three Prefixes on the item it can only be a Prefix (the new one needs that side).
   */
  function alloy(item, o) {
    if (item.rarity !== 'Rare' || !/^(Rings|Amulets|Belts)$/.test(normClass(item)) || (item.flags && item.flags.corrupted) || (item.mods || []).some(m => m.crafted || m.unrevealed || m.marker)) return null;
    const res = m => { const t = (m.lines || []).join(' '); return /to all Elemental Resistances/.test(t) ? 3 : /Fire and Cold|Fire and Lightning|Cold and Lightning|and Chaos/.test(t) && /Resistance/.test(t) ? 2 : /to (Fire|Cold|Lightning|Chaos) Resistance/.test(t) ? 1 : 0; };
    const rs = item.mods.filter(m => res(m) && !m.fractured), sum = k => item.mods.filter(res).reduce((t, m) => t + res(m) * Math.floor((m.values[0] || 0) * k + 1e-9), 0), now = sum(1); if (now < 90) return null;
    const full = item.counts.prefixes >= 3, gone = item.mods.filter(m => !m.fractured && (!full || m.side === 'Prefix')), bad = gone.filter(m => res(m) || (o && o.keep || []).includes(m.index));
    const p = o && o.prices && o.prices[o.priceId || 'sovereign-alloy'];
    return { name: 'Sovereign Alloy', now, lo: sum(1.2), hi: sum(1.3), lossOf: gone.length, loss: bad.length, onlyPrefix: full, cost: typeof p === 'number' ? p : null };
  }
  /** "+3 to Level of all … Skills" on an amulet: the quality that turns it into +4, and whether the item can hold it. */
  function skillBreakpoint(item) {
    if (normClass(item) !== 'Amulets') return null;
    const m = (item.mods || []).find(x => /^\+\d+ to Level of all .*Skills$/.test((x.lines || [])[0] || '')); if (!m) return null;
    const c = K().CATALYSTS.find(x => !x.refined && (tagsOf(item, m) || []).some(t => x.tags.includes(t))); if (!c) return null;
    const v = m.values[0], cur = currentType(item) === c.typeKey ? item.quality || 0 : 0, base = cur ? Math.round(v * 100 / (100 + cur)) : v; if (!(base > 0)) return null;
    const need = Math.ceil(100 / base - 1e-9) , max = maxQuality(item).value; return { index: m.index, from: base, to: base + 1, need, max, ok: max >= need, reached: cur >= need, catalyst: c.id, name: c.name, units: units(item.rarity, cur, need) };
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

  const Catalyst = { compat, maxQuality, tagsOf, currentType, matching, enhance, preview, validateExaltOmens, strategy, PER_USE, units, multiplier, owned, finals, steer, shortlist, alloy, skillBreakpoint, JEWELLERY };
  PCL.Catalyst = Catalyst;
  if (typeof module !== 'undefined' && module.exports) module.exports = Catalyst;
})(typeof globalThis !== 'undefined' ? globalThis : this);
