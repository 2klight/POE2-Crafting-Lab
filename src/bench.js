/*
 * PoE2 Crafting Lab — what to send to Varric's Reforging Bench (7.5.0)
 *
 * The bench works ONCE per item, and its result is a random Fractured mod that can never be changed. So the question is not
 * "is this mod in the profile" but "is a random mod here better than this one". Both sides are put on one scale:
 *   value(mod)  = profile weight of its category (0–100, or what the trade pays for it) × (its roll ÷ the best roll)^1.5
 *                 — a weak roll of a good mod is worth little: +12% Fire Resistance against +45% is 14% of its weight;
 *   expected    = the mean of the same value over everything the bench can put there: same side, not on the item yet,
 *                 modifier level from the Forgemark material, community mod weights (odds.js);
 *   gain        = expected − value. Positive: a mark pays on average. Negative: the mod is better than a random one — keep it.
 * It is an estimate on an own scale (GGG publishes no weights), used to ORDER the marks, worst first, and to leave decent mods
 * alone. Mods near the line are decided by the trade (swaptest.js), never by this number.
 */
(function (root) {
  'use strict';
  const PCL = root.PCL = root.PCL || {};
  const Data = PCL.Data || (typeof require !== 'undefined' ? require('./data.js') : null);
  const Odds = PCL.Odds || (typeof require !== 'undefined' ? require('./odds.js') : null);
  const PAYS = 3, SURE = 10, LOW = 20, DECENT = 30, CLOSE = 8, POWER = 1.5, BETTER = 15;

  /** Can this item still go to the bench at all? */
  function available(item) {
    if (!item || item.rarity !== 'Rare' || item.reforged || (item.flags && (item.flags.corrupted || item.flags.mirrored || item.flags.sanctified))) return false;
    return !item.mods.some(m => m.fractured) && Data.forgeFor(item.itemClass).some(f => f.kind === 'forgemark');
  }
  const worth = (weight, share) => weight * Math.pow(Math.max(0, Math.min(1, share)), POWER);
  const mid = r => (Math.abs(r[0]) + Math.abs(r[1])) / 2, top = r => Math.max(Math.abs(r[0]), Math.abs(r[1]));
  /** Roll against the best roll this item level allows, over all numbers of the mod: 0…1; null when nothing is known. */
  function share(fam, ilvl, tier, values) {
    const ts = (fam && fam.tiers || []).filter(t => !ilvl || t.ilvl <= ilvl), best = ts[0]; if (!best || !best.ranges || !best.ranges.length) return null;
    const t = tier && fam.tiers.find(x => x.tier === tier), rows = best.ranges.map((b, i) => { const v = values && values.length === best.ranges.length ? Math.abs(values[i]) : t && t.ranges && t.ranges[i] ? mid(t.ranges[i]) : null; return v === null || !top(b) ? null : Math.min(1, v / top(b)); }).filter(x => x !== null);
    return rows.length ? rows.reduce((a, b) => a + b, 0) / rows.length : null;
  }
  const sideKey = side => (side === 'Prefix' ? 'prefix' : 'suffix');
  /** The mean value of what the bench can give on this side. ctx: { pool, ilvl, itemClass, profile, minLevel, taken: Set of groups, junk(family) }. */
  function expected(ctx, side, than) {
    if (!ctx.pool || !ctx.profile || !Odds || (side === 'Prefix' && /^(Wands|Staves|Sceptres|Foci)$/.test(ctx.itemClass || ''))) return null; // caster prefixes have no measured weights
    let sum = 0, all = 0, up = 0; const rej = ctx.profile.reject;
    for (const f of ctx.pool.families) {
      if (f.side !== side || ctx.taken.has(f.group)) continue;
      const bad = (rej && rej(f)) || ctx.junk(f), w0 = bad ? 0 : (ctx.profile[sideKey(side)] || {})[f.category] || 0, open = f.tiers.filter(t => !ctx.ilvl || t.ilvl <= ctx.ilvl);
      f.tiers.forEach((t, i) => {
        if ((ctx.ilvl && t.ilvl > ctx.ilvl) || t.ilvl < (ctx.minLevel || 0)) return;
        const [a, b] = Odds.weight(f, i, ctx.itemClass), w = (a + b) / 2, k = open.indexOf(t);
        const tv = !bad && k < Math.max(1, Math.ceil(open.length / 2)) ? Data.tradeValue(ctx.itemClass, (f.text || []).map((x, j) => x.replace(/#/, String(t.ranges && t.ranges[j] ? t.ranges[j][0] : 0))), ctx.profile.baseKind) : 0;
        const v = worth(Math.max(w0, tv || 0), share(f, ctx.ilvl, t.tier) === null ? 0.6 : share(f, ctx.ilvl, t.tier));
        sum += v * w; all += w; if (than !== undefined && v >= than + BETTER) up += w;
      });
    }
    return all ? { value: sum / all, better: up / all } : null;
  }
  /** One mod of the item: { value, expected, better, gain } or null (unknown mod, no pool, no weights). */
  function judge(item, a, o) {
    const m = item.mods[a.index], fam = o.pool && a.family ? o.pool.families.find(f => f.id === a.family) : null; if (!m || !fam || !a.side || m.marker || m.unrevealed || m.fractured) return null;
    const s = share(fam, item.itemLevel, a.tier, m.values); if (s === null) return null;
    const v = o.isJunk ? 0 : worth(a.weight || 0, s), taken = new Set(item.mods.filter((x, i) => i !== a.index).map(x => x.group).filter(Boolean));
    const e = expected({ pool: o.pool, ilvl: item.itemLevel, itemClass: Data.normalizeClass(item.itemClass), profile: o.profile, minLevel: item.itemLevel >= 45 ? 35 : 0, taken, junk: o.junk || (() => false) }, a.side, v);
    return e ? { value: Math.round(v), expected: Math.round(e.value), better: Math.round(e.better * 100) / 100, gain: Math.round(e.value - v) } : null;
  }
  /** A mark pays: next to nothing to lose and the mean or one outcome in five is better. A mod with some value needs a clear lead:
   *  the scale is an estimate, so a small one is a question for the trade, and so is any mod worth DECENT or more. */
  const pays = b => !!b && (b.value < LOW ? b.gain >= PAYS || b.better >= 0.2 : b.gain >= SURE);
  const Bench = { PAYS, SURE, LOW, DECENT, CLOSE, available, pays, share, worth, expected, judge };
  PCL.Bench = Bench;
  if (typeof module !== 'undefined' && module.exports) module.exports = Bench;
})(typeof globalThis !== 'undefined' ? globalThis : this);
