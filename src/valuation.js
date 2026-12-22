/*
 * Market Valuation (5.6.0, at the user's request; the desktop app's trade price check supplies the prices).
 *
 * Three numbers, each either measured or "unavailable" — never invented:
 *   now     — asking prices for this item as it is (same search as the price check);
 *             a missing price is never treated as 0: sell / craft verdicts need it (5.6.1);
 *   target  — asking prices for the plan's finished item: the current mods the analysis keeps, plus, for every planned
 *             slot, "any mod of that category" at the low end of a GOOD tier (the best quarter of tiers the item level
 *             allows). Unresolvable slots → no target price. The card lists the exact search;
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
   * The finished item the plan aims at, as trade-searchable lines (5.6.1).
   * Kept: the current mods the analysis does not mark REPLACE. Added: for every planned slot, grouped by side + category
   * (two planned resistances stay two), a trade "count" group — "any N of these families", each at the low end of a
   * GOOD tier for the item level. The plan targets categories, not one family, so the search does not pretend to know
   * which family will roll; families already on the item are excluded. If a group cannot be filled with enough
   * distinct families, the target is marked unresolved and no price is claimed for it.
   */
  function targetItem(an) {
    const Data = PCL.Data;
    const item = an.item, plan = an.strategies ? an.strategies[an.recommended] : null;
    if (!item || !plan || !an.pool) return null;
    const recOf = i => { const q = (Array.isArray(an.quality) ? an.quality : []).find(x => x.index === i); return q ? q.rec : null; };
    const keep = (item.mods || []).filter(m => !m.implicit && !m.unrevealed && !m.marker && recOf(m.index) !== 'REPLACE');
    const keptFamilies = new Set(keep.map(m => m.family).filter(Boolean));
    const baseWords = (Array.isArray(item.properties) ? item.properties.join(' ') : '') + ' ' + (item.baseType || '');
    const prefer = /Evasion/.test(baseWords) ? 'Evasion' : /Energy Shield/.test(baseWords) ? 'Energy Shield' : /Armour/.test(baseWords) ? 'Armour' : null;
    // every planned (new) slot counts — two planned mods of one category stay two; the plan's "planned" list holds only
    // mods that are not on the item yet, so a kept mod never covers one of them
    const need = {};
    for (const p of (plan.final && plan.final.planned) || []) {
      if (!p.category || p.category === 'abyssal_mark') continue;
      const k = p.side + '|' + p.category;
      need[k] = (need[k] || 0) + 1;
    }
    const groups = [], unresolved = [];
    // 6.1.1: buyers of armour search the finished Energy Shield / Evasion / Armour, not single defence mods — so does the target:
    // the base with the kept mods and the best planned defence Prefixes at the low end of a good tier, 20% quality.
    const base = an.profile && an.profile.defenceKind && Data.ITEM_BASES[item.baseType], st = base && base.base_stats;
    let properties = null, defence = null;
    // Spirit on a body armour is the jackpot of the third Prefix (15–20 Divine more on the trade), not its usual result: the finished
    // price is taken with a defence mod there, so that the profit is not counted on a rare hit (6.2.1)
    if (st && item.itemClass === 'Body Armours' && need['Prefix|spirit']) { need['Prefix|defence'] = (need['Prefix|defence'] || 0) + need['Prefix|spirit']; delete need['Prefix|spirit']; }
    if (st && need['Prefix|defence']) {
      let lines = keep.flatMap(m => m.lines || []); const sum = v => v ? Object.values(v).reduce((a, x) => a + x, 0) : 0;
      const cands = an.pool.families.filter(f => f.side === 'Prefix' && f.category === 'defence' && !keptFamilies.has(f.id)).map(f => { const t = goodTier(f, item.itemLevel); return t && t.ranges.length >= f.text.length ? f.text.map((tx, i) => tx.replace('#', t.ranges[i][0])) : null; }).filter(Boolean);
      for (let n = need['Prefix|defence']; n > 0 && cands.length; n--) {
        cands.sort((a, b) => sum(Data.defenceOf(st, lines.concat(b))) - sum(Data.defenceOf(st, lines.concat(a)))); lines = lines.concat(cands.shift());
      }
      defence = Data.defenceOf(st, lines);
      if (defence) {
        properties = ['Quality: +20%'].concat(Data.DEFENCE_KEYS.filter(([, , id]) => defence[id]).map(([, n, id]) => (n === 'Evasion' ? 'Evasion Rating' : n) + ': ' + Math.round(defence[id])));
        delete need['Prefix|defence'];
      }
    }
    for (const [k, count] of Object.entries(need)) {
      const [side, category] = k.split('|');
      let fams = an.pool.families.filter(f => f.side === side && f.category === category && !keptFamilies.has(f.id) && f.text && f.text.length && f.tiers && f.tiers.length);
      if (prefer) { const pf = fams.filter(f => f.text.join(' ').includes(prefer)); if (pf.length >= count) fams = pf; }
      const options = fams.map(f => {
        const t = goodTier(f, item.itemLevel); if (!t) return null;
        let ri = 0; const lines = f.text.map(tx => { const n = (tx.match(/#/g) || []).length; const r = t.ranges.slice(ri, ri + n); ri += n; return fillTemplate(tx, r); });
        return { family: f.id, tier: t.tier, line: lines.join(' / '), lines };
      }).filter(Boolean);
      // "any N of" works for one-line mods; a hybrid (two-line) mod can only be searched when every candidate is needed
      const single = options.filter(o => o.lines.length === 1);
      if (single.length >= count) groups.push({ side, category, count, options: single });
      else if (options.length === count) groups.push({ side, category, count, options, all: true });
      else unresolved.push({ side, category, count, options: options.length });
    }
    if (!groups.length && !unresolved.length && !properties) return null; // nothing to add: the finished item is the item itself
    return { itemClass: item.itemClass, baseType: item.baseType, rarity: 'Rare', mods: keep.map(m => Object.assign({}, m)), groups, unresolved, added: groups, defence, ...(properties ? { properties, quality: 20 } : {}) };
  }

  /**
   * Verdict from measured numbers (chaos). Missing input → 'unknown' with what is missing — a missing price is never 0.
   * "Buy a finished one" needs only the finished price and the cost of one pass; sell / craft need the current price too.
   */
  function verdict(o) {
    const now = o.now, target = o.target, pass = o.pass;
    const has = v => v !== null && v !== undefined && isFinite(v);
    const missing = [];
    if (!has(target)) missing.push('target');
    if (!has(pass)) missing.push('pass');
    if (missing.length) return { code: 'unknown', missing };
    if (pass > 0 && target < pass) return { code: 'buy', text: _T('Готовый предмет на рынке дешевле одного прохода крафта — выгоднее купить готовый.') };
    if (!has(now)) return { code: 'unknown', missing: ['now'] };
    const gain = target - now;
    if (gain <= pass) return { code: 'sell', text: _T('Крафт не добавит цены больше, чем стоит — продайте как есть.') };
    const passes = pass > 0 ? Math.floor(gain / pass) : null;
    if (!o.randomSteps) return { code: 'craft', passes: null, text: _T('План без случайных шагов и окупается — крафтите.') };
    return { code: 'craft', passes, text: passes === null ? _T('Ресурсы бесплатны по ценам рынка — крафтите.') : _T('Крафт окупается, если план удастся не больше чем за ') + passes + _T(' проход(а).') };
  }

  const Valuation = { goodTier, fillTemplate, targetItem, verdict };
  PCL.Valuation = Valuation;
  if (typeof module !== 'undefined' && module.exports) module.exports = Valuation;
})(typeof globalThis !== 'undefined' ? globalThis : this);
