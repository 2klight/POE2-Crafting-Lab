/*
 * PoE2 Crafting Lab — market check of a replacement (5.7.0)
 *
 * For a modifier "under question" (Quality factors.question: a strong mod that a more valuable mod could replace,
 * e.g. a T1–T2 attribute while a resistance is missing) the trade decides whether replacing it at Varric's Reforging
 * Bench pays. Three measured asking prices (median of the cheapest instant-buyout listings, as in the price check):
 *   now   — the item as it is (shared with the price check: no extra search);
 *   good  — the item with this mod replaced by ANY of the better mods (one trade "count" group, good-tier minimums);
 *   bad   — the item without this mod (the Reforging gave something useless);
 * plus the cost of the Forgemark material (poe.ninja). Reforging itself costs no currency.
 *
 * Real spawn weights are not known, so no chance is invented. The result is the BREAK-EVEN chance:
 *   threshold = (cost + loss) / (gain + loss),  gain = good − now,  loss = max(0, now − bad)
 * — the replacement pays if the good outcome happens at least that often. Bands: ≤ 25 % replace, ≤ 60 % the player
 * decides, above that keep; when even the good outcome does not beat now + cost → keep. A missing price → unknown
 * (never 0). As context the card shows how many of the possible outcome families on that side are "good" — a count,
 * not a probability.
 *
 * Search budget: at most MAX_CANDIDATES mods per item → at most 1 + 2·2 = 5 searches, sequential, through the local
 * service (GGG rate-limit headers, 2 s gap, 10-minute cache). No relaxed retries.
 */
(function (root) {
  'use strict';
  const PCL = root.PCL = root.PCL || {};
  const _T = s => (root.PCL && root.PCL.I18N ? root.PCL.I18N.T(s) : s);
  const Valuation = PCL.Valuation || (typeof require !== 'undefined' ? require('./valuation.js') : null);
  const Data = PCL.Data || (typeof require !== 'undefined' ? require('./data.js') : null);

  const RANK = { resist: 0, target: 1, weak: 2 }; // 7.5.0: weak = a roll about as good as a random mod of the bench
  const MAX_CANDIDATES = 2, REPLACE_MAX = 0.25, RISK_MAX = 0.6;

  /** The mods under question, most important first: the resistance rule, then the strongest competition. */
  function candidates(an) {
    if (!an || !an.item || an.item.rarity !== 'Rare' || !Array.isArray(an.quality)) return [];
    const out = [];
    for (const q of an.quality) {
      const fq = q.factors && q.factors.question;
      if (!fq || q.user || q.locked) continue;
      const m = an.item.mods[q.index];
      if (!m || m.fractured || m.marker || m.unrevealed) continue;
      out.push({ index: q.index, side: m.side, kind: fq.kind, good: fq.good.slice(), tier: m.tier || null, line: (m.lines || []).join(' / '), tierQuality: q.factors.tierQuality || 0 });
    }
    out.sort((a, b) => (RANK[a.kind] || 0) - (RANK[b.kind] || 0) || b.tierQuality - a.tierQuality || a.index - b.index);
    return out.slice(0, MAX_CANDIDATES);
  }

  /** Search items for one candidate: without the mod (bad) and with "any of" the better mods instead (good). */
  function variants(an, cand) {
    const item = an.item;
    const others = item.mods.filter((m, i) => i !== cand.index && !m.implicit && !m.unrevealed && !m.marker).map(m => Object.assign({}, m));
    const groupsOn = new Set(item.mods.filter((m, i) => i !== cand.index).map(m => m.group).filter(Boolean));
    const famsOn = new Set(item.mods.filter((m, i) => i !== cand.index).map(m => m.family).filter(Boolean));
    const fams = an.pool ? an.pool.families.filter(f => f.side === cand.side && cand.good.includes(f.category) && !famsOn.has(f.id) && !(f.group && groupsOn.has(f.group)) && f.text && f.text.length === 1 && f.tiers && f.tiers.length) : [];
    const options = [];
    for (const f of fams) {
      const t = Valuation.goodTier(f, item.itemLevel);
      if (t && !options.some(o => o.family === f.id)) options.push({ family: f.id, category: f.category, tier: t.tier, line: Valuation.fillTemplate(f.text[0], t.ranges), lines: [Valuation.fillTemplate(f.text[0], t.ranges)] });
    }
    const base = { itemClass: item.itemClass, baseType: item.baseType, rarity: 'Rare', itemLevel: item.itemLevel };
    return {
      bad: Object.assign({}, base, { mods: others }),
      good: options.length ? Object.assign({}, base, { mods: others, groups: [{ side: cand.side, category: 'swap', count: 1, options }] }) : null,
      options
    };
  }

  /** How many possible outcome families on that side are "good" (not on the item, can roll at this item level). */
  function poolShare(an, cand) {
    if (!an.pool) return null;
    const item = an.item;
    const groupsOn = new Set(item.mods.filter((m, i) => i !== cand.index).map(m => m.group).filter(Boolean));
    const seen = new Set();
    let total = 0, good = 0;
    for (const f of an.pool.families) {
      if (f.side !== cand.side || (f.group && groupsOn.has(f.group)) || seen.has(f.id)) continue;
      if (!f.tiers || !f.tiers.some(t => !item.itemLevel || t.ilvl <= item.itemLevel)) continue;
      seen.add(f.id); total += 1; if (cand.good.includes(f.category)) good += 1;
    }
    return total ? { good, total } : null;
  }

  /** Forgemark material the plan would use (or the Greater one of the class) and its poe.ninja price. */
  function forgeCost(an, cand, book) {
    const plan = an.strategies && an.strategies[an.recommended];
    const st = plan && plan.steps.find(s => s.kind === 'forgemark' && s.removes && s.removes.index === cand.index);
    let mat = st && st.components ? st.components.find(c => c.type === 'forge') : null;
    let name = mat ? (mat.name || mat.id) : null;
    if (!name && Data && Data.FORGE_MATERIALS) {
      const cls = Data.WEAPON_CLASSES && Data.WEAPON_CLASSES.test(an.item.itemClass || '') && an.item.itemClass !== 'Quivers' ? 'Weapons' : an.item.itemClass;
      const m = Data.FORGE_MATERIALS.find(f => f.kind === 'forgemark' && f.grade === 'greater' && f.classes.includes(cls));
      name = m ? m.name : null;
    }
    const e = name && book && PCL.Prices ? PCL.Prices.lookup(book, name) : null;
    return { name, chaos: e && e.chaos > 0 ? e.chaos : null };
  }

  const has = v => typeof v === 'number' && isFinite(v);
  const pct = v => Math.round(v * 100) + '%';

  /** Verdict from measured numbers (chaos). */
  function verdict(o) {
    const missing = [];
    if (!has(o.now)) missing.push('now');
    if (!has(o.good)) missing.push('good');
    if (!has(o.bad)) missing.push('bad');
    if (missing.length) return { code: 'unknown', missing, text: _T('недостаточно цен для вывода.') };
    const cost = has(o.cost) ? o.cost : 0;
    const gain = o.good - o.now, loss = Math.max(0, o.now - o.bad);
    if (gain <= cost) return { code: 'keep', threshold: null, gain, loss, cost, costKnown: has(o.cost), text: _T('даже удачная замена не поднимет цену больше затрат — оставить.') };
    const threshold = Math.min(1, (cost + loss) / (gain + loss));
    let code = threshold <= REPLACE_MAX ? 'replace' : threshold <= RISK_MAX ? 'risk' : 'keep';
    if (o.lowSample && code === 'replace') code = 'risk';
    const text = code === 'replace' ? _T('замена окупается, если удачный исход выпадает хотя бы в ') + pct(threshold) + _T(' случаев — заменить через Varric\'s Reforging Bench.')
      : code === 'risk' ? _T('окупается при удачном исходе от ') + pct(threshold) + _T(' случаев — риск, решайте сами.') + (o.lowSample ? _T(' Мало предложений.') : '')
      : _T('нужен удачный исход в ') + pct(threshold) + _T(' случаев и больше — оставить.');
    return { code, threshold, gain, loss, cost, costKnown: has(o.cost), lowSample: !!o.lowSample, text };
  }

  const SwapTest = { MAX_CANDIDATES, REPLACE_MAX, RISK_MAX, candidates, variants, poolShare, forgeCost, verdict };
  PCL.SwapTest = SwapTest;
  if (typeof module !== 'undefined' && module.exports) module.exports = SwapTest;
})(typeof globalThis !== 'undefined' ? globalThis : this);
