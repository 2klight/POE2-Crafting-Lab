/*
 * Market Valuation (5.6.0, at the user's request; the desktop app's trade price check supplies the prices).
 *
 * Three numbers, each either measured or "unavailable" — never invented:
 *   now     — asking prices for this item as it is (same search as the price check);
 *   target  — asking prices for the plan's finished item: the current mods the analysis keeps, plus one mod per planned
 *             category at the low end of a GOOD tier (the best quarter of tiers the item level allows — the analyser's own
 *             notion of a keeper). The card says so;
 *   pass    — the market cost of the resources of ONE pass of the plan (poe.ninja, same league). Random steps may need
 *             repeats; outcome probabilities are not verified data, so there is no "expected cost" — instead the
 *             break-even: how many passes the crafting may take before it stops paying.
 * Verdict: sell now / craft on (pays off within N passes) / buy a finished one instead / not enough data.
 */
(function (root) {
  'use strict';
  const PCL = root.PCL = root.PCL || {};
  const _T = s => (root.PCL && root.PCL.I18N ? root.PCL.I18N.T(s) : s);

  /** Tiers usable at this item level, best first; "good" = the best quarter (at least one). */
  function goodTier(fam, ilvl) {
    const usable = (fam.tiers || []).filter(t => !ilvl || !t.ilvl || t.ilvl <= ilvl);
    if (!usable.length) return null;
    return usable[Math.max(1, Math.ceil(usable.length * 0.25)) - 1];
  }

  /** "+# to maximum Life" + [[100,120]] → "+100 to maximum Life" (low end of each range). */
  function fillTemplate(text, ranges) {
    let i = 0;
    return String(text).replace(/#/g, () => { const r = ranges[i++] || ranges[ranges.length - 1] || [0]; return String(r[0]); });
  }

  /**
   * The finished item the plan aims at, as trade-searchable lines. Existing mods with a REPLACE verdict are dropped;
   * each planned category without an existing mod gets the first pool family of that side and category whose text
   * fits the base (an Armour base prefers Armour defences, etc.).
   */
  function targetItem(an) {
    const item = an.item, plan = an.strategies ? an.strategies[an.recommended] : null;
    if (!item || !plan || !an.pool) return null;
    const recOf = i => { const q = (Array.isArray(an.quality) ? an.quality : []).find(x => x.index === i); return q ? q.rec : null; };
    const keep = (item.mods || []).filter(m => !m.implicit && !m.unrevealed && !m.marker && recOf(m.index) !== 'REPLACE');
    const have = new Set(keep.map(m => m.side + '|' + m.category));
    const baseWords = (Array.isArray(item.properties) ? item.properties.join(' ') : '') + ' ' + (item.baseType || '');
    const prefer = /Evasion/.test(baseWords) ? 'Evasion' : /Energy Shield/.test(baseWords) ? 'Energy Shield' : /Armour/.test(baseWords) ? 'Armour' : null;
    const added = [];
    for (const p of (plan.final && plan.final.planned) || []) {
      if (!p.category || have.has(p.side + '|' + p.category)) continue;
      const fams = an.pool.families.filter(f => f.side === p.side && f.category === p.category && f.text && f.text.length && f.tiers && f.tiers.length);
      const fam = (prefer && fams.find(f => f.text.join(' ').includes(prefer))) || fams[0];
      if (!fam) continue;
      const t = goodTier(fam, item.itemLevel);
      if (!t) continue;
      let ri = 0; const lines = fam.text.map(tx => { const n = (tx.match(/#/g) || []).length; const r = t.ranges.slice(ri, ri + n); ri += n; return fillTemplate(tx, r); });
      added.push({ side: p.side, category: p.category, lines, text: lines.join('\n'), exact: true, synthetic: true, family: fam.id, tier: t.tier });
      have.add(p.side + '|' + p.category);
    }
    if (!added.length) return null; // nothing to add: the finished item is the item itself
    return { itemClass: item.itemClass, baseType: item.baseType, rarity: 'Rare', mods: keep.map(m => Object.assign({}, m)).concat(added), added };
  }

  /** Verdict from measured numbers (chaos). Missing input → 'unknown' with what is missing. */
  function verdict(o) {
    const now = o.now, target = o.target, pass = o.pass;
    const missing = [];
    if (target === null || target === undefined) missing.push('target');
    if (pass === null || pass === undefined) missing.push('pass');
    if (missing.length) return { code: 'unknown', missing };
    if (pass > 0 && target < pass) return { code: 'buy', text: _T('Готовый предмет на рынке дешевле одного прохода крафта — выгоднее купить готовый.') };
    const gain = target - (now || 0);
    if (gain <= pass) return { code: 'sell', text: now !== null && now !== undefined ? _T('Крафт не добавит цены больше, чем стоит — продайте как есть.') : _T('Крафт не окупается даже с первой попытки.') };
    const passes = pass > 0 ? Math.floor(gain / pass) : null;
    if (!o.randomSteps) return { code: 'craft', passes: null, text: _T('План без случайных шагов и окупается — крафтите.') };
    return { code: 'craft', passes, text: passes === null ? _T('Ресурсы бесплатны по ценам рынка — крафтите.') : _T('Крафт окупается, если план удастся не больше чем за ') + passes + _T(' проход(а).') };
  }

  const Valuation = { goodTier, fillTemplate, targetItem, verdict };
  PCL.Valuation = Valuation;
  if (typeof module !== 'undefined' && module.exports) module.exports = Valuation;
})(typeof globalThis !== 'undefined' ? globalThis : this);
