/*
 * Odds (6.1.0): how often a random step hits — an ESTIMATE from community mod weights, never a game probability.
 *
 * GGG publishes no weights. The community measured rounded ones (Recombinator, trade listings); the figures used here
 * are those described in ConquestCapped "PoE 2 Mod Weights and Tiers Explained" (1.0, 2026-12-13). Checked against our own
 * pools (documented families only): Evasion boots iLvl 82 suffixes 53 550 / 10 350 at mod level ≥ 70, mace "% increased Physical Damage" 3 775 —
 * the same sums as in the article.
 *   - a family with a documented pattern gets that weight;
 *   - every other family gets the RANGE 200–1000 per tier, so the result is a range too;
 *   - prefixes of caster weapons have no measured weights at all → no odds (null);
 *   - Desecrated options: each family is treated as equally likely, 3 options (the article does the same).
 */
(function (root) {
  'use strict';
  const PCL = root.PCL = root.PCL || {};
  const SOURCE = 'https://conquestcapped.com/guides/path-of-exile-2/mod-weights/';
  const LO = 200, HI = 1000;
  const CASTER = /^(Wands|Staves|Sceptres|Foci)$/;
  const doubling = from => i => Math.min(1000, from * Math.pow(2, i));
  // % Physical on weapons: 25, 50, 100, 200, 400, then 1000
  const PHYS = i => [25, 50, 100, 200, 400][i] || 1000;
  const flat = v => () => v;

  /** Weight per tier index (0 = best tier of the family) or null when nothing is documented. */
  function pattern(f, cls) {
    const t = (f.text || []).join(' / '), one = (f.text || []).length === 1;
    if (/^\+#% to (Fire|Cold|Lightning) Resistance$/.test(t)) return flat(/^(Rings|Amulets|Belts)$/.test(cls) ? 800 : 1000);
    if (/^\+#% to Chaos Resistance$/.test(t)) return flat(250);
    if (/^\+# to maximum Life$/.test(t) || /^\+# to (Strength|Dexterity|Intelligence)$/.test(t) || /^#% increased Movement Speed$/.test(t)) return flat(1000);
    if (/^\+# to Stun Threshold$/.test(t)) return flat(800);
    if (/reduced Attribute Requirements$/.test(t)) return flat(750);
    if (/reduced (Shock|Chill|Freeze|Ignite|Poison)? ?Duration/i.test(t) && one) return flat(500);
    if (/^#% increased Physical Damage$/.test(t)) return PHYS;
    if (/^Adds # to # (Fire|Cold|Lightning) damage/i.test(t) || /^#% increased Critical Hit Chance/.test(t) || /Critical Damage Bonus/.test(t)) return doubling(125);
    if (/^#% increased Cast Speed$/.test(t)) return doubling(250);
    return null;
  }
  /** Omen of Catalysing Exaltation: families with a matching client tag weigh × mult (7.1.0, community formula). */
  const boosted = (f, b) => (b && b.mult > 1 && (f.tags || []).some(t => b.tags.includes(String(t).toLowerCase())) ? b.mult : 1);
  // f.rate: a patch changed how often the family rolls (Data.PATCH_VALUES), relative to the measured weights
  const weight = (f, i, cls) => { const p = pattern(f, cls), r = f.rate || 1; if (p) { const v = p(i) * r; return [v, v]; } return [LO * r, HI * r]; };

  /** Families → [low, high] weight sums; hit(f, tier, index) marks the wanted entries. Returns the chance of ONE added mod. */
  function single(families, o) {
    const cls = o.itemClass, min = o.minLevel || 0, il = o.ilvl || 100;
    let hl = 0, hh = 0, ol = 0, oh = 0, n = 0;
    for (const f of families) {
      if (f.side === 'Prefix' && CASTER.test(cls || '')) return null;
      const k = boosted(f, o.boost);
      f.tiers.forEach((t, i) => {
        if (t.ilvl > il || t.ilvl < min) return;
        const [a, b] = weight(f, i, cls);
        if (o.hit(f, t, i)) { hl += a * k; hh += b * k; n += 1; } else { ol += a * k; oh += b * k; }
      });
    }
    if (hh + oh === 0) return null;
    if (!n) return { lo: 0, hi: 0 };
    return { lo: hl / (hl + oh), hi: hh / (hh + ol) };
  }
  /** At least one hit in n independent adds. */
  const any = (p, n) => p && { lo: 1 - Math.pow(1 - p.lo, n), hi: 1 - Math.pow(1 - p.hi, n) };

  /** Reveal: 3 different families out of the pool, each equally likely; a family counts as a hit by its share of good tiers. */
  function reveal(families, o) {
    const min = o.minLevel || 0, il = o.ilvl || 100; let n = 0, g = 0;
    for (const f of families) {
      const ts = f.tiers.filter(t => t.ilvl <= il && t.ilvl >= min); if (!ts.length) continue;
      n += 1; g += ts.filter(t => o.hit(f, t)).length / ts.length;
    }
    if (!n) return null;
    const p = 1 - Math.pow(1 - g / n, Math.min(3, n)); return { lo: p, hi: p, equal: true };
  }

  /** "≈ 8–14%" / "≈ 25%"; null stays null. */
  function text(p) {
    if (!p) return null;
    const r = v => { const x = v * 100; return x >= 10 ? Math.round(x) : x >= 1 ? Math.round(x * 2) / 2 : x > 0 ? Math.max(0.1, Math.round(x * 10) / 10) : 0; };
    const a = r(p.lo), b = r(p.hi); return '≈ ' + (a === b ? a : a + '–' + b) + '%';
  }
  const Odds = { SOURCE, LO, HI, pattern, weight, boosted, single, any, reveal, text };
  PCL.Odds = Odds;
  if (typeof module !== 'undefined' && module.exports) module.exports = Odds;
})(typeof globalThis !== 'undefined' ? globalThis : this);
