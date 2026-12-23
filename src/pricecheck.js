/*
 * Price check of a FINISHED item on the official PoE 2 trade site (5.3.0, enabled at the user's request).
 *
 * Works only in the desktop app: the local service (windows/internal/service/trade.go) makes one search + one fetch,
 * obeys GGG's rate-limit headers and never sends cookies or a login. The web version has no service and says so.
 *
 * Here (no network, testable in Node):
 *   - statIndex(statsJson)        trade stat list → lookup by normalised text ("+# to maximum Life"), Local variants;
 *   - buildQuery(item, index)     price buckets as Weighted Sums (total elemental resistance, attributes, life, mana),
 *                                 the item's Armour / Evasion / ES or DPS as equipment filters, other lines as exact stats
 *                                 at 90 % of the roll; the worst mods are left out; unmatched lines are listed;
 *   - summarize(listings, book)   asking prices → estimate in Chaos / Divine through the poe.ninja book of the SAME
 *                                 league; a currency without a price stays in its own currency, never counted as 0;
 *   - isFinished(an)              Rare, every affix slot used or the build goals met, no mandatory plan step left.
 */
(function (root) {
  'use strict';
  const PCL = root.PCL = root.PCL || {};
  const _T = s => (globalThis.PCL && globalThis.PCL.I18N ? globalThis.PCL.I18N.T(s) : s);

  const LINE_TAG = /\s*\((implicit|rune|enchant|enchanted|fractured|desecrated|crafted|augmented|unscalable value)\)\s*$/i;
  const WEAPON_OR_ARMOUR = /^(One Hand|Two Hand|Bows|Crossbows|Quarterstaves|Warstaves|Staves|Wands|Sceptres|Spears|Flails|Daggers|Claws|Talismans|Body Armours|Helmets|Gloves|Boots|Shields|Tower Shields|Targes|Crest Shields|Bucklers|Foci|Quivers)/;
  const SKIP_GROUPS = new Set(['pseudo', 'implicit', 'enchant', 'rune', 'skill', 'sanctum']);
  // Fallback names when the trade site's own currency list (/api/trade2/data/static) is unavailable.
  const CURRENCY_FALLBACK = { exalted: 'Exalted Orb', divine: 'Divine Orb', chaos: 'Chaos Orb', alch: 'Orb of Alchemy', regal: 'Regal Orb', vaal: 'Vaal Orb', annul: 'Orb of Annulment', mirror: 'Mirror of Kalandra' };

  /** "+125(115-129) to maximum Life (fractured)" → "+# to maximum life" */
  function normText(line) {
    return String(line || '').replace(LINE_TAG, '').replace(/\(\s*-?\d+(?:\.\d+)?\s*-\s*-?\d+(?:\.\d+)?\s*\)/g, '')
      .replace(/\[([^\]|]+)\|([^\]]+)\]/g, '$2').replace(/\[([^\]]+)\]/g, '$1')
      .replace(/\d+(?:\.\d+)?/g, '#').replace(/[+-]#/g, '#').replace(/\s+/g, ' ').trim().toLowerCase();
  }
  function lineValues(line) {
    return (String(line || '').replace(LINE_TAG, '').replace(/\(\s*-?\d+(?:\.\d+)?\s*-\s*-?\d+(?:\.\d+)?\s*\)/g, '').match(/-?\d+(?:\.\d+)?/g) || []).map(Number);
  }

  function statIndex(json) {
    const byText = new Map(), pseudo = new Set(), empty = {};
    const groups = (json && json.result) || [];
    for (const g of groups) {
      const gid = String(g.id || '').toLowerCase();
      if (gid === 'pseudo') { for (const e of g.entries || []) if (e && e.id) { pseudo.add(e.id); const m = /^#?\s*Empty (Prefix|Suffix) Modifiers?$/i.exec(e.text || ''); if (m) empty[m[1][0].toUpperCase() + m[1].slice(1).toLowerCase()] = e.id; } continue; } // sums only, never a line match
      if (SKIP_GROUPS.has(gid)) continue;
      for (const e of g.entries || []) {
        if (!e || !e.id || !e.text) continue;
        const local = /\(local\)\s*$/i.test(e.text);
        const key = normText(e.text.replace(/\s*\(local\)\s*$/i, ''));
        if (!byText.has(key)) byText.set(key, []);
        byText.get(key).push({ id: e.id, group: gid, local });
      }
    }
    return { byText, pseudo, empty, size: byText.size };
  }

  function currencyNames(json) {
    const out = Object.assign({}, CURRENCY_FALLBACK);
    for (const g of (json && json.result) || []) for (const e of g.entries || []) if (e && e.id && e.text) out[e.id] = e.text;
    return out;
  }

  // 6.2.1: "(Local)" variants exist for a weapon's own damage / speed / crit and for the defence of armour. Attack Speed on gloves
  // or a quiver is a character stat: the local one finds nothing there (the user's trade check returned 0 listings).
  const localFor = (cls, key) => WEAPON_CLASS.test(cls || '') || /^(Staves|Wands|Sceptres)$/.test(cls || '') ? true : ARMOUR_CLASS.test(cls || '') ? LOCAL_DEFENCE.test(key) && !/resist|also applies|deflection/.test(key) : false;
  function pickStat(cands, mod, weaponOrArmour) {
    // explicit ids also match fractured / desecrated / crafted mods on the site:
    // a fractured T1 must not exclude the same mod rolled normally on other listings
    const pref = mod.fractured ? 'fractured' : mod.desecrated ? 'desecrated' : mod.crafted ? 'crafted' : 'explicit';
    const order = ['explicit', pref];
    const pool = c => cands.filter(x => x.group === c);
    for (const g of order) {
      const p = pool(g); if (!p.length) continue;
      return (weaponOrArmour ? p.find(x => x.local) : p.find(x => !x.local)) || p[0];
    }
    return null;
  }

  /**
   * 7.3.0: lines the site words differently. "30% reduced Slowing Potency …" is stored there as "#% increased Slowing Potency …"
   * with a negative value, "+0.2 metres" as "# metre", "an additional" as "# additional". Returns { cands, flip }.
   */
  function findStat(index, key) {
    const direct = index.byText.get(key); if (direct) return { cands: direct, flip: false };
    const alt = [key.replace(/\bmetres\b/g, 'metre'), key.replace(/\ban additional (\w+)/g, '# additional $1s'), key.replace(/# additional (\w+)s\b/g, 'an additional $1')];
    for (const k of alt) if (k !== key && index.byText.has(k)) return { cands: index.byText.get(k), flip: false };
    for (const [a, b] of [['reduced', 'increased'], ['increased', 'reduced'], ['less', 'more'], ['more', 'less']]) {
      const k = key.replace(new RegExp('^((?:.* )?#% )' + a + '\\b'), '$1' + b);
      if (k !== key && index.byText.has(k)) return { cands: index.byText.get(k), flip: true };
    }
    return { cands: null, flip: false };
  }

  function minFor(vals, text) {
    if (!vals.length) return null;
    const v = /adds # to #/.test(text) && vals.length >= 2 ? (vals[0] + vals[1]) / 2 : vals[0];
    if (!(v > 0)) return null; // "reduced" values and zero: no value filter
    if (v <= 5 && Number.isInteger(v)) return v; // skill levels, small flat values: exact
    const m = v * 0.9;
    return Number.isInteger(v) ? Math.floor(m) : Math.floor(m * 10) / 10;
  }

  /** Synthetic target lines (Market Valuation): the value IS the minimum ("Adds # to #": the average). */
  function exactMin(vals, text) {
    if (!vals.length) return null;
    const v = /adds # to #/.test(text) && vals.length >= 2 ? (vals[0] + vals[1]) / 2 : vals[0];
    return v > 0 ? v : null;
  }

  /**
   * Price buckets (5.8.0): buyers search sums, not exact lines — "total elemental resistance ≥ 90", not "Fire ≥ 36 AND
   * Cold ≥ 31 AND Lightning ≥ 27". Each bucket becomes one trade "weight" group (Weighted Sum): every stat that adds to
   * the bucket, in every variant (explicit / fractured / desecrated / crafted), with its weight, and one minimum for the
   * sum. No per-stat minimums are set, so Weighted Sum v1 and v2 give the same result.
   */
  // Keys are normalised without the sign: the trade site's own texts are "#% to Cold Resistance", "# to maximum Life"
  // (5.8.2 — the 5.8.0 patterns expected "+#…" and matched nothing on the live site). A hybrid "Cold and Chaos" line
  // adds to both the elemental and the chaos sum.
  const BUCKETS = [
    { id: 'res_ele', pseudo: 'pseudo.pseudo_total_elemental_resistance', label: 'Σ сопротивлений стихиям', parts: [[/^#% to (fire|cold|lightning) resistance$/, 1], [/^#% to (fire|cold|lightning) and (fire|cold|lightning) resistances$/, 2], [/^#% to all elemental resistances$/, 3], [/^#% to (fire|cold|lightning) and chaos resistances$/, 1]] },
    { id: 'res_chaos', pseudo: 'pseudo.pseudo_total_chaos_resistance', label: 'Сопротивление хаосу', parts: [[/^#% to chaos resistance$/, 1], [/^#% to (fire|cold|lightning) and chaos resistances$/, 1]] },
    // 5.8.3: one total per attribute (the site's "total to Attributes" is not used)
    { id: 'str', pseudo: 'pseudo.pseudo_total_strength', label: 'Сила', attr: true, parts: [[/^# to strength$/, 1], [/^# to (strength and (dexterity|intelligence)|(dexterity|intelligence) and strength)$/, 1], [/^# to all attributes$/, 1]] },
    { id: 'dex', pseudo: 'pseudo.pseudo_total_dexterity', label: 'Ловкость', attr: true, parts: [[/^# to dexterity$/, 1], [/^# to (dexterity and (strength|intelligence)|(strength|intelligence) and dexterity)$/, 1], [/^# to all attributes$/, 1]] },
    { id: 'int', pseudo: 'pseudo.pseudo_total_intelligence', label: 'Интеллект', attr: true, parts: [[/^# to intelligence$/, 1], [/^# to (intelligence and (strength|dexterity)|(strength|dexterity) and intelligence)$/, 1], [/^# to all attributes$/, 1]] },
    { id: 'attr_all', pseudo: 'pseudo.pseudo_total_all_attributes', label: 'Все атрибуты', attr: true, onlyWhenEqual: true, parts: [[/^# to all attributes$/, 1]] },
    // the site's "total maximum Life / Mana" also count 2 × Strength / Intelligence;
    // they are searched only when the item has a real Life / Mana mod
    { id: 'life', pseudo: 'pseudo.pseudo_total_life', label: 'Жизнь', parts: [[/^# to maximum life$/, 1]], plus: ['str', 2] },
    { id: 'mana', pseudo: 'pseudo.pseudo_total_mana', label: 'Мана', parts: [[/^# to maximum mana$/, 1]], plus: ['int', 2] }
  ];
  const ARMOUR_CLASS = /^(Body Armours|Helmets|Gloves|Boots|Shields|Tower Shields|Targes|Crest Shields|Bucklers|Foci)/;
  const WEAPON_CLASS = /^(One Hand|Two Hand|Bows|Crossbows|Quarterstaves|Warstaves|Spears|Flails|Daggers|Claws|Talismans)/;
  const LOCAL_DEFENCE = /(armour|evasion rating|energy shield)/;
  const LOCAL_DAMAGE = /^(adds # to # (physical|fire|cold|lightning|chaos) damage|#% increased physical damage|#% increased attack speed)$/;
  // a line that makes a mod a "defence / damage" mod: the other lines of that hybrid are only an add-on (user rule 5.8.3)
  const MAIN_HYBRID = key => (LOCAL_DEFENCE.test(key) && !/resist/.test(key)) || LOCAL_DAMAGE.test(key) || /accuracy rating$/.test(key);
  const BUCKET_GROUPS = ['explicit']; // fallback Weighted Sum: explicit ids also match fractured / desecrated mods
  const prop = (item, re) => { const p = (Array.isArray(item.properties) ? item.properties : []).find(x => re.test(x)); return p ? p.replace(re, '').replace(/\(augmented\)|\(unmet\)/gi, '').trim() : null; };
  const avgRanges = str => str ? str.split(',').map(x => x.match(/(\d+(?:\.\d+)?)\s*-\s*(\d+(?:\.\d+)?)/)).filter(Boolean).reduce((a, m) => a + (Number(m[1]) + Number(m[2])) / 2, 0) : 0;

  /** Defence / DPS of the item as shown in its text — the trade site's equipment filters. */
  /**
   * Quality factor to 20% (5.8.3). In PoE 2 each quality point is 1% MORE Armour / Evasion / ES (armour) or physical
   * damage (martial weapons), a separate multiplier — so value@20 = value / (1 + q) × (1 + 20%). The trade site's
   * defence / pDPS filters compare at 20% quality (the trade site does the same). A corrupted item keeps its own quality.
   */
  function q20Factor(item) {
    const q = Math.max(0, Number(item.quality) || 0), target = item.flags && item.flags.corrupted ? q : Math.max(20, q);
    return (1 + target / 100) / (1 + q / 100);
  }
  function equipmentOf(item, cls) {
    const out = {}, raw = {}, f = q20Factor(item);
    if (ARMOUR_CLASS.test(cls)) {
      for (const [k, re] of [['ar', /^Armour\s*:\s*/i], ['ev', /^Evasion Rating\s*:\s*/i], ['es', /^Energy Shield\s*:\s*/i]]) { const v = parseFloat(prop(item, re)); if (v > 0) { raw[k] = v; out[k] = Math.round(v * f); } }
    } else if (WEAPON_CLASS.test(cls)) {
      const aps = parseFloat(prop(item, /^Attacks per Second\s*:\s*/i));
      if (aps > 0) {
        const p = avgRanges(prop(item, /^Physical Damage\s*:\s*/i)) * aps, e = avgRanges(prop(item, /^(Elemental|Fire|Cold|Lightning) Damage\s*:\s*/i)) * aps;
        if (p > 0) { raw.pdps = Math.round(p * 10) / 10; out.pdps = Math.round(p * f * 10) / 10; }
        if (e > 0) { raw.edps = Math.round(e * 10) / 10; out.edps = raw.edps; }
      }
    }
    Object.defineProperty(out, '_raw', { value: raw, enumerable: false });
    Object.defineProperty(out, '_q', { value: { now: Math.max(0, Number(item.quality) || 0), factor: f }, enumerable: false });
    return out;
  }

  /**
   * Item → trade query. Returns { query, used: [{ line, id, min }], skipped: [line], buckets, equipment, summary }.
   * opts: relaxed (minimums at 80 % instead of 90 %; nothing is dropped), status, junk (Set of mod lines left out:
   * the worst mods add no value and would only narrow the search), equipment (false: no equipment filters).
   */
  function buildQuery(item, index, opts) {
    const o = opts || {};
    const cls = (PCL.Data && PCL.Data.normalizeClass ? PCL.Data.normalizeClass(item.itemClass) : item.itemClass) || '';
    const wa = WEAPON_OR_ARMOUR.test(cls);
    const share = o.relaxed ? 0.8 : 0.9;
    const scaled = v => (v <= 5 && Number.isInteger(v) ? v : Number.isInteger(v) ? Math.floor(v * share) : Math.floor(v * share * 10) / 10);
    const eq = o.equipment === false || o.legacy ? {} : equipmentOf(item, cls);
    const isArmour = ARMOUR_CLASS.test(cls), isWeapon = WEAPON_CLASS.test(cls);
    const used = [], skipped = [], junkLeft = [];
    const bucketSum = {};
    const addons = [];
    for (const m of item.mods || []) {
      if (m.implicit || m.unrevealed || m.marker) continue;
      if (o.junk && o.junk.has((m.lines || [m.text]).join(' / '))) { junkLeft.push((m.lines || [m.text]).join(' / ')); continue; }
      const mLines = m.lines || [m.text];
      const hybridMain = !m.exact && wa && mLines.length > 1 && mLines.some(l => MAIN_HYBRID(normText(l)));
      for (const line of mLines) {
        const key = normText(line);
        // user rule (5.8.3): "% Energy Shield + Life" — the small Life only rides along on a defence mod; not searched
        if (hybridMain && !MAIN_HYBRID(key)) { addons.push(line); continue; }
        // local defence / damage lines are already inside the item's Armour / DPS numbers
        if (isArmour && (eq.ar || eq.ev || eq.es) && LOCAL_DEFENCE.test(key) && !/resist/.test(key)) continue;
        if (isWeapon && (eq.pdps || eq.edps) && LOCAL_DAMAGE.test(key)) continue;
        const bs = m.exact || o.legacy ? [] : BUCKETS.filter(x => x.parts.some(([re]) => re.test(key)));
        const v0 = lineValues(line)[0];
        if (bs.length && v0 > 0) {
          for (const b of bs) bucketSum[b.id] = (bucketSum[b.id] || 0) + v0 * b.parts.find(([re]) => re.test(key))[1];
          used.push({ line, id: 'bucket.' + bs.map(b => b.id).join('+'), min: null, side: m.side, bucket: bs[0].id, buckets: bs.map(b => b.id) });
          continue;
        }
        const hit = findStat(index, key), cands = hit.cands;
        const st = cands ? pickStat(cands, m, wa && localFor(cls, key)) : null;
        if (!st) { skipped.push(line); continue; }
        if (used.some(u => u.id === st.id)) continue;
        const own = exactMin(lineValues(line), key);
        const min = m.exact ? own : (minFor(lineValues(line), key) === null ? null : scaled(own));
        used.push({ line, id: st.id, min, side: m.side, value: own, key, flip: hit.flip });
      }
    }
    // The trade site's totals ("+#% total Elemental Resistance" …) also count implicits and socketed runes: so do the sums.
    const extraLines = [];
    if (!o.legacy) for (const line of [].concat(item.implicits || [], item.runeMods || [])) {
      const key = normText(line), v0 = lineValues(line)[0];
      const bs = BUCKETS.filter(x => x.parts.some(([re]) => re.test(key)));
      if (!bs.length || !(v0 > 0)) continue;
      for (const b of bs) bucketSum[b.id] = (bucketSum[b.id] || 0) + v0 * b.parts.find(([re]) => re.test(key))[1];
      extraLines.push(line);
    }
    const singles = used.filter(u => !u.bucket);
    const filters = singles.map(u => Object.assign({ id: u.id, disabled: false }, u.min !== null ? { value: u.flip ? { max: -u.min } : { min: u.min } } : {}));
    const stats = filters.length ? [{ type: 'and', filters }] : [];
    const own = stats[0]; // the groups pushed after this one belong to the planned slots of a target item
    // Market Valuation target (5.6.1): "any N of these families" groups for the planned slots.
    const groupsUsed = [], groupsSkipped = [];
    for (const g of item.groups || []) {
      if (g.all) { // every candidate is needed (hybrid mods): each of their lines is a required filter at its own value
        const req = [];
        for (const op of g.options) for (const ln of op.lines || [op.line]) {
          const key = normText(ln), cands = index.byText.get(key), st = cands ? pickStat(cands, { side: g.side }, wa && localFor(cls, key)) : null;
          if (!st) { req.length = 0; break; }
          const min = exactMin(lineValues(ln), key);
          req.push(Object.assign({ id: st.id, disabled: false }, min !== null ? { value: { min } } : {}));
        }
        if (!req.length) { groupsSkipped.push(g); continue; }
        stats.push({ type: 'and', filters: req }); groupsUsed.push({ side: g.side, category: g.category, count: g.count, options: g.options.length, all: true });
        continue;
      }
      // every option adds to one price bucket ("any 2 resistances at 30"): the planned slots raise that sum instead
      const bOf = line => { const k = normText(line); return BUCKETS.find(x => x.parts.some(([re]) => re.test(k))); };
      const ob = o.legacy ? [] : g.options.map(op => bOf(op.line));
      if (ob.length && ob[0] && ob.every(x => x === ob[0])) {
        const B = ob[0], vals = g.options.map(op => { const k = normText(op.line); return (lineValues(op.line)[0] || 0) * B.parts.find(([re]) => re.test(k))[1]; }).sort((x, y) => x - y);
        const add = vals.slice(0, g.count).reduce((x, y) => x + y, 0);
        if (add > 0 && vals.length >= g.count) {
          bucketSum[B.id] = (bucketSum[B.id] || 0) + add;
          groupsUsed.push({ side: g.side, category: g.category, count: g.count, options: g.options.length, bucket: B.id, add });
          continue;
        }
      }
      const gf = [];
      for (const op of g.options) {
        const key = normText(op.line), cands = index.byText.get(key);
        const st = cands ? pickStat(cands, { side: g.side }, wa && localFor(cls, key)) : null;
        if (!st || gf.some(x => x.id === st.id) || used.some(u => u.id === st.id)) continue;
        const min = exactMin(lineValues(op.line), key);
        gf.push(Object.assign({ id: st.id, disabled: false }, min !== null ? { value: { min } } : {}));
      }
      if (gf.length < g.count) { groupsSkipped.push(g); continue; }
      stats.push({ type: 'count', value: { min: g.count }, filters: gf });
      groupsUsed.push({ side: g.side, category: g.category, count: g.count, options: gf.length });
    }
    const groupStats = stats.filter(g => g !== own);
    // attributes: keep the totals that matter (drop one below 30% of the largest; all three equal → "all Attributes")
    const at = ['str', 'dex', 'int'].map(id => bucketSum[id] || 0), atMax = Math.max(...at);
    if (atMax > 0) {
      const allEq = at.every(v => v === at[0]) && bucketSum.attr_all > 0;
      if (allEq) { delete bucketSum.str; delete bucketSum.dex; delete bucketSum.int; }
      else { delete bucketSum.attr_all; ['str', 'dex', 'int'].forEach((id, k) => { if (at[k] < atMax * 0.3) delete bucketSum[id]; }); }
    } else delete bucketSum.attr_all;
    const lifeStr = { str: at[0], int: at[2] }; // for the Life / Mana totals, before any attribute was dropped above
    const buckets = [];
    for (const b of BUCKETS) {
      if (!(bucketSum[b.id] > 0)) continue;
      const own = bucketSum[b.id], extra = b.plus && !o.legacy ? lifeStr[b.plus[0]] * b.plus[1] : 0;
      const total = own + extra;
      const min = scaled(total);
      const note = extra ? { plus: b.plus[0], amount: extra } : null;
      // the trade site's own pseudo total — one filter, counts every mod kind, implicits and runes (a Weighted Sum over
      // all variants needs ~40 filters and the site refuses it without a login: "Query is too complex")
      if (b.pseudo && index.pseudo && index.pseudo.has(b.pseudo)) {
        let andG = stats.find(g => g.type === 'and'); if (!andG) { andG = { type: 'and', filters: [] }; stats.unshift(andG); }
        andG.filters.push({ id: b.pseudo, disabled: false, value: { min } });
        buckets.push({ id: b.id, label: b.label, total, min, via: 'pseudo', note });
        continue;
      }
      const bf = [];
      for (const [key, cands] of index.byText) {
        const part = b.parts.find(([re]) => re.test(key));
        if (!part) continue;
        for (const c of cands) if (BUCKET_GROUPS.includes(c.group) && !c.local && !bf.some(x => x.id === c.id)) bf.push({ id: c.id, disabled: false, value: { weight: part[1] } });
      }
      if (!bf.length) { skipped.push(b.label); continue; }
      stats.push({ type: 'weight', value: { min: scaled(own) }, filters: bf });
      buckets.push({ id: b.id, label: b.label, total: own, min: scaled(own), via: 'weight', filters: bf });
    }
    const equipment = {};
    for (const k of Object.keys(eq)) equipment[k] = { min: Math.floor(eq[k] * share) };
    const filtersObj = { type_filters: { filters: { rarity: { option: item.rarityOption || 'nonunique' } } } };
    // 7.0.0, crafting bases: item level, a free slot on the other side (when the site lists that pseudo stat) and a price limit in one currency
    if (item.ilvlMin) filtersObj.type_filters.filters.ilvl = { min: item.ilvlMin };
    if (item.craftBase && !o.noMisc) filtersObj.misc_filters = { filters: { corrupted: { option: 'false' } } }; // a corrupted base cannot be crafted
    if (item.emptySide && index.empty && index.empty[item.emptySide]) { let g = stats.find(x => x.type === 'and'); if (!g) { g = { type: 'and', filters: [] }; stats.unshift(g); } g.filters.push({ id: index.empty[item.emptySide], disabled: false, value: { min: 1 } }); }
    if (item.maxPrice && item.maxPrice.amount > 0) filtersObj.trade_filters = { filters: { price: { option: item.maxPrice.currency, max: item.maxPrice.amount } } };
    if (Object.keys(equipment).length) filtersObj.equipment_filters = { filters: equipment };
    const EQ_LABEL = { ar: 'Броня', ev: 'Уклонение', es: 'Энергощит', pdps: 'Физ. DPS', edps: 'Стихийный DPS' };
    const q = eq._q || { now: 0, factor: 1 }, raw = eq._raw || {};
    const summary = buckets.map(b => ({ label: b.label, min: b.min, total: b.total, note: b.note }))
      .concat(Object.keys(equipment).map(k => ({ label: EQ_LABEL[k], min: equipment[k].min, total: eq[k], q20: k !== 'edps' && q.factor !== 1 ? { now: raw[k], quality: q.now } : null })))
      .concat(singles.map(u => ({ label: u.line.replace(LINE_TAG, '').replace(/\(\s*-?\d+(?:\.\d+)?\s*-\s*-?\d+(?:\.\d+)?\s*\)/g, ''), min: u.min })));
    // a class-wide search (classvalue.js) uses the site's category filter; if the site refuses it, the named base is searched instead
    const byCat = item.tradeCategory && !o.noCategory; if (byCat) filtersObj.type_filters.filters.category = { option: item.tradeCategory };
    const query = { query: Object.assign({ status: { option: o.status || 'securable' } }, byCat ? {} : { type: item.baseType }, { stats, filters: filtersObj }), sort: { price: 'asc' } };
    return { query, used, skipped, junkLeft, addons, extraLines, relaxed: !!o.relaxed, buckets, equipment, equipmentRaw: eq, summary, groupsUsed, groupsSkipped, groupStats, q20: q };
  }

  const median = a => { const s = a.slice().sort((x, y) => x - y), n = s.length; return n ? (n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2) : null; };
  const round = (v, d) => { const p = Math.pow(10, d); return Math.round(v * p) / p; };

  const STALE_DAYS = 7, MIN_SAMPLE = 3;
  /**
   * Asking prices → estimate. book = poe.ninja book of the league (may be null).
   * Listing age (5.6.1): listings indexed more than STALE_DAYS ago are left out when at least MIN_SAMPLE fresher ones
   * remain; the result reports the sample size, how many were left out and the age range, and flags a small sample.
   * These are sellers' asking prices, not completed sales.
   */
  function summarize(listings, book, names, opts) {
    const nm = names || CURRENCY_FALLBACK;
    const now = (opts && opts.now) || Date.now();
    const ageOf = l => { const t = l.indexed ? Date.parse(l.indexed) : NaN; return isFinite(t) ? Math.max(0, (now - t) / 86400000) : null; };
    const all = (listings || []).filter(l => l.amount > 0 && l.currency).map(l => ({ l, age: ageOf(l) }));
    const fresh = all.filter(x => x.age === null || x.age <= STALE_DAYS);
    const pick = fresh.length >= MIN_SAMPLE ? fresh : all;
    const conv = [], raw = {}, ages = [];
    for (const { l, age } of pick) {
      const name = nm[l.currency] || l.currency;
      const e = book && PCL.Prices ? PCL.Prices.lookup(book, name) : null;
      if (e && e.chaos > 0) conv.push(l.amount * e.chaos);
      else (raw[name] = raw[name] || []).push(l.amount);
      if (age !== null) ages.push(age);
    }
    const out = { count: (listings || []).length, converted: conv.length, unconverted: raw, estimateChaos: null, lowChaos: null, highChaos: null, estimateDivine: null, chaosPerDivine: book ? book.chaosPerDivine || null : null,
      staleDropped: all.length - pick.length, sample: pick.length, lowSample: pick.length < MIN_SAMPLE, newestDays: ages.length ? Math.min(...ages) : null, oldestDays: ages.length ? Math.max(...ages) : null };
    if (conv.length) {
      const cheap = conv.sort((a, b) => a - b).slice(0, 5); // median of the five cheapest current asking prices — a guide, not a sale price
      out.estimateChaos = round(median(cheap), 1); out.lowChaos = round(cheap[0], 1); out.highChaos = round(cheap[cheap.length - 1], 1);
      if (out.chaosPerDivine) out.estimateDivine = round(out.estimateChaos / out.chaosPerDivine, 2);
    } else {
      const best = Object.entries(raw).sort((a, b) => b[1].length - a[1].length)[0];
      if (best) out.estimateRaw = { currency: best[0], amount: round(median(best[1].sort((a, b) => a - b).slice(0, 5)), 2), n: best[1].length };
    }
    return out;
  }

  /** Free affix slots of a Rare (for the "open slots" note of the price card). */
  function freeSlots(an) {
    const c = an && an.capacity;
    if (!c || c.maxPrefixes === null || c.maxPrefixes === undefined) return null;
    return { prefixes: Math.max(0, c.maxPrefixes - c.prefixes), suffixes: Math.max(0, c.maxSuffixes - c.suffixes) };
  }
  /**
   * Ready for a price check = Rare, every affix slot used OR the build goals are met (5.6.1: open slots are optional),
   * no unrevealed mod or pending mark, no mandatory step left in the recommended plan.
   */
  function isFinished(an) {
    if (!an || !an.item || an.item.rarity !== 'Rare' || !an.capacity) return false;
    const c = an.capacity;
    if (c.maxPrefixes === null || c.maxPrefixes === undefined) return false;
    const full = c.prefixes >= c.maxPrefixes && c.suffixes >= c.maxSuffixes;
    if (!full && !(an.completion && an.completion.grade === 'GOALS_MET')) return false;
    if ((an.item.mods || []).some(m => m.unrevealed || m.marker)) return false;
    const plan = an.strategies ? an.strategies[an.recommended] : null;
    return !(plan && plan.steps.some(s => !s.optional));
  }

  function chooseLeague(tradeLeagues, ninjaLeague) {
    const list = ((tradeLeagues && tradeLeagues.result) || []).filter(l => l && l.id && (!l.realm || l.realm === 'poe2'));
    const want = String(ninjaLeague || '').toLowerCase();
    const hit = want && list.find(l => String(l.id).toLowerCase() === want || String(l.text || '').toLowerCase() === want);
    return hit ? hit.id : list.length ? list[0].id : null;
  }

  /** The same search opened on the trade site itself (its page accepts the query as ?q=), for the player to look at. */
  function manualUrl(league, body) {
    return 'https://www.pathofexile.com/trade2/search/poe2/' + encodeURIComponent(league) + '?q=' + encodeURIComponent(JSON.stringify({ query: body.query, sort: body.sort }));
  }

  /** Service client: one price check per item fingerprint per session (the service also caches for 10 min). */
  function createClient(opts) {
    const o = opts || {};
    const fetchFn = o.fetch || (typeof fetch !== 'undefined' ? fetch.bind(root) : null);
    const token = o.token || null, base = o.base || '';
    const memo = new Map();
    let stats = null, names = null, leagues = null;
    async function call(path, init) {
      if (!token || !fetchFn) throw Object.assign(new Error('no-service'), { code: 'no-service' });
      const res = await fetchFn(base + path, Object.assign({ cache: 'no-store' }, init, { headers: Object.assign({ 'X-PCL-Token': token }, init && init.headers) }));
      let json = null; try { json = await res.json(); } catch (e) { /* empty body */ }
      if (!res.ok) throw Object.assign(new Error((json && (json.message || json.error)) || 'HTTP ' + res.status), { code: res.status === 429 ? 'rate_limited' : 'http', status: res.status, retryAfter: json && json.retryAfter, upstream: json && json.status });
      return json;
    }
    /** Stat, currency and league lists of the trade site (read once per session), for pricesearch.js. */
    async function lists(ninjaLeague) {
      if (!stats) stats = statIndex(await call('/api/trade/stats'));
      if (!names) { try { names = currencyNames(await call('/api/trade/static')); } catch (e) { names = Object.assign({}, CURRENCY_FALLBACK); } }
      if (!leagues) leagues = await call('/api/trade/leagues');
      const league = chooseLeague(leagues, ninjaLeague);
      if (!league) throw Object.assign(new Error('no league'), { code: 'no-league' });
      return { index: stats, names, league };
    }
    const smart = () => smart._c || (smart._c = PCL.PriceSearch.createSmart({ call, lists, strict: check }));
    const price = (item, ctx) => smart().price(item, ctx || {});
    let equipOK = true, sumsOK = true, miscOK = true; // set false once the trade site refuses equipment filters / Weighted Sum groups
    async function check(item, ctx) {
      const key = (ctx.fingerprint || '') + '|' + (ctx.ninjaLeague || '');
      if (!ctx.force && memo.has(key)) return memo.get(key);
      const p = (async () => {
        if (!stats) stats = statIndex(await call('/api/trade/stats'));
        if (!names) { try { names = currencyNames(await call('/api/trade/static')); } catch (e) { names = Object.assign({}, CURRENCY_FALLBACK); } }
        if (!leagues) leagues = await call('/api/trade/leagues');
        const league = chooseLeague(leagues, ctx.ninjaLeague);
        if (!league) throw Object.assign(new Error('no league'), { code: 'no-league' });
        let status = 'securable'; // PoE 2 trade: instant buyout listings (asking prices you can actually buy at)
        const qo = { status, junk: ctx.junk || null, equipment: equipOK, legacy: !sumsOK, noMisc: !miscOK };
        let q = buildQuery(item, stats, qo);
        if (!item.craftBase && !q.used.length && !q.groupsUsed.length && !Object.keys(q.equipment || {}).length) throw Object.assign(new Error('no stats matched'), { code: 'no-match', skipped: q.skipped });
        const post = async body => {
          try { return await call('/api/trade/price', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ league, query: body.query, fetch: 10 }) }); }
          catch (e) { e.searchUrl = manualUrl(league, body.query); throw e; }
        };
        let r = null;
        // The trade site refused the query: at most two retries, each dropping one newer part — the status option
        // ("online"), then the equipment filters, then the Weighted Sum groups (5.7 per-line search). Remembered per run.
        for (let tries = 0; !r; tries++) {
          try { r = await post(q); }
          catch (e) {
            if (e.code !== 'http' || tries >= 2 || !(e.upstream === 400 || /invalid|unknown|option|filter|query|complex/i.test(e.message || ''))) throw e; // only a refused query is retried
            if (item.craftBase && !qo.noMisc) { miscOK = false; qo.noMisc = true; }
            else if (item.tradeCategory && !qo.noCategory) qo.noCategory = true;
            else if (/status/i.test(e.message) && qo.status !== 'online') qo.status = status = 'online';
            else if (Object.keys(q.equipment || {}).length) { equipOK = false; qo.equipment = false; }
            else if ((q.buckets || []).length && !qo.legacy) { sumsOK = false; qo.legacy = true; }
            else if (/option|invalid query/i.test(e.message) && qo.status !== 'online') qo.status = status = 'online';
            else throw e;
            q = buildQuery(item, stats, qo);
          }
        }
        // nothing at 90 %: every minimum at 80 % — no stat or sum is dropped, so "100 resistance" keeps its meaning
        if (!r.total && !ctx.noRelax && (q.used.length + Object.keys(q.equipment || {}).length) >= 2) { q = buildQuery(item, stats, Object.assign({}, qo, { relaxed: true })); r = await post(q); }
        return { searchUrl: manualUrl(league, q.query), league, total: r.total, url: r.url, listings: r.listings || [], fetchedAt: r.fetchedAt, cached: !!r.cached, used: q.used, skipped: q.skipped, relaxed: q.relaxed, groupsUsed: q.groupsUsed, groupsSkipped: q.groupsSkipped, summary: q.summary, buckets: q.buckets, equipment: q.equipment, junkLeft: q.junkLeft, addons: q.addons, names };
      })();
      memo.set(key, p);
      p.catch(() => memo.delete(key)); // errors are not remembered: the next action may try again
      return p;
    }
    /** Address of a search on the trade site, without searching: only the stat and league lists are read (cached for a day). */
    async function link(item, ctx) {
      if (!stats) stats = statIndex(await call('/api/trade/stats'));
      if (!leagues) leagues = await call('/api/trade/leagues');
      const league = chooseLeague(leagues, ctx && ctx.ninjaLeague); if (!league) throw Object.assign(new Error('no league'), { code: 'no-league' });
      const q = buildQuery(item, stats, { status: 'securable', noMisc: !miscOK }); if ((item.mods || []).length && (!q.used.length || q.skipped.length)) throw Object.assign(new Error('no stats matched'), { code: 'no-match', skipped: q.skipped });
      return { url: manualUrl(league, q.query), skipped: q.skipped, league };
    }
    return { available: !!token, check, price, link, _state: () => ({ stats: !!stats, leagues: !!leagues }) };
  }

  /** Lines of the worst mods (Quality factors.junk): they add no value, so the search leaves them out (5.8.0). */
  function junkLines(an) {
    const out = new Set();
    for (const q of (an && Array.isArray(an.quality) ? an.quality : [])) if (q.factors && q.factors.junk) { const m = an.item.mods[q.index]; if (m) out.add((m.lines || [m.text]).join(' / ')); }
    return out;
  }
  const PriceCheck = { BUCKETS, junkLines, equipmentOf, normText, lineValues, statIndex, currencyNames, buildQuery, summarize, isFinished, freeSlots, findStat, prop, avgRanges, median, round, LINE_TAG, ARMOUR_CLASS, WEAPON_CLASS, STALE_DAYS, MIN_SAMPLE, chooseLeague, createClient, manualUrl, CURRENCY_FALLBACK };
  PCL.PriceCheck = PriceCheck;
  if (typeof module !== 'undefined' && module.exports) module.exports = PriceCheck;
})(typeof globalThis !== 'undefined' ? globalThis : this);
