/* PoE2 Crafting Lab — ENGINE 2: CRAFTING CALCULATION ENGINE
 * Pure functions over the normalized item. Produces structured facts only (no prose):
 * capacity, mod assessment, pool candidates, the 6/6 target, and three planned routes.
 * Probabilities are never invented: PoE2 spawn weights are not published, so odds stay
 * "unknown" and the engine reports exact candidate-family counts instead.
 */
(function (root) {
  'use strict';
  const _T = s => (globalThis.PCL && globalThis.PCL.I18N ? globalThis.PCL.I18N.T(s) : s);
  const PCL = root.PCL = root.PCL || {};
  const Data = PCL.Data || (typeof require !== 'undefined' ? require('./data.js') : null);
  const Omens = PCL.Omens || (typeof require !== 'undefined' ? require('./omens.js') : null);
  const Bench = PCL.Bench || (typeof require !== 'undefined' ? require('./bench.js') : null);
  const Quality = PCL.Quality || (typeof require !== 'undefined' ? require('./quality.js') : null);

  const TARGET_MIN = 40, FILLER_MIN = 20;
  // User rule (5.6.2): Divine Orb and Omen of Whittling + Chaos Orb are offered only for an item that is already worth a
  // lot — its own trade price (desktop app) is at least this many Divine. Without a measured price they are not offered.
  const EXPENSIVE_DIVINE = 15;
  // 7.6.0: what one mod of the bench adds to the price of an item, as a share of that price. Measured on simulated crafts of 20 classes
  // (old plan against new, cheap and dear market): about a half on armour, where defence and three resistances multiply each other,
  // about a third elsewhere. A step that pays from FREE_STAKE Chaos is never questioned.
  const gainOf = id => (/hide$/.test(id) ? 1 / 2 : 1 / 3), FREE_STAKE = 5;
  const isExpensive = v => typeof v === 'number' && isFinite(v) && v >= EXPENSIVE_DIVINE;
  const SIDES = ['Prefix', 'Suffix'];
  const sideKey = s => (s === 'Prefix' ? 'prefix' : 'suffix');
  const label = c => Data.CATEGORY_LABELS[c] || c || _T('неизвестно');

  // ------------------------------------------------------------------ pool helpers
  function bestTier(family, ilvl) { return family.tiers.find(t => !ilvl || t.ilvl <= ilvl) || null; }
  function topTier(family) { return family.tiers[0]; }
  function familiesFor(pool, side, opts = {}) {
    if (!pool) return null;
    const ilvl = opts.ilvl || 100, min = opts.minLevel || 0, exclude = opts.exclude || new Set();
    return pool.families.filter(f => (!side || f.side === side) && !exclude.has(f.group) && f.tiers.some(t => t.ilvl <= ilvl && t.ilvl >= min));
  }

  function weightOf(profile, side, category) {
    if (!profile || !category || !side) return 0;
    return (profile[sideKey(side)] || {})[category] || 0;
  }

  // ------------------------------------------------------------------ target composition
  function targetSlots(profile, pool, side, slots, ilvl) {
    const prefs = Object.entries((profile && profile[sideKey(side)]) || {}).sort((a, b) => b[1] - a[1]);
    const out = [];
    const add = (cat, w, kind) => out.push({ side, category: cat, weight: w, kind, existing: null });
    for (const [cat, w] of prefs) {
      if (w < TARGET_MIN || out.length >= slots) continue;
      let n = 1;
      if (pool) n = familiesFor(pool, side, { ilvl }).filter(f => f.category === cat && !(profile.reject && profile.reject(f))).length;
      // essence-only categories (Perfect Essence of Battle → skill_level) are a target only where the class has that Essence
      if (!n && cat === 'skill_level' && peobFor(itemClassOf(profile))) n = 1;
      // one "+# to Level of …" mod is the goal; a second, different +level family is rarely useful (reference 1.0, ch. 7)
      if (cat === 'skill_level') n = Math.min(n, 1);
      else if (cat === 'damage' && profile.itemClass === 'Rings') n = Math.min(n, profile.style === 'attack' ? 3 : profile.style === 'caster' ? 1 : 2);
      else if (cat === 'defence') n = Math.min(n, profile.defenceSlots || 2);
      else if (cat === 'life' && profile.itemClass === 'Amulets') n = 1; // flat and % Life: one is enough next to Spirit and defence
      for (let k = 0; k < n && out.length < slots; k++) add(cat, w, w >= 70 ? 'core' : 'target');
    }
    if (out.length < slots) for (const [cat, w] of prefs) {
      if (w >= TARGET_MIN || w < FILLER_MIN || out.length >= slots) continue;
      if (pool && !familiesFor(pool, side, { ilvl }).some(f => f.category === cat)) continue;
      add(cat, w, 'filler');
    }
    while (out.length < slots) add(null, 0, 'open');
    return out;
  }

  /**
   * Build goals (5.6.1): a Rare item is "done" when its MAIN mods are on it and it has enough useful mods — not when
   * every slot is filled. Main = the profile's top categories (weight ≥ 100, e.g. physical damage and +skill levels on
   * an attack weapon). Enough = two thirds of the capacity (4 of 6). E.g. a sword with % physical, flat physical,
   * +3 skills and one more useful mod is done — the user's own stopping rule. An empty slot is optional: a random mod
   * would only take it. "Fill every slot" is a separate setting.
   * entries: [{ side, category, useful }]
   */
  const MAIN_WEIGHT = 100;
  function goalCheck(target, entries, rareCap) {
    const main = [...new Set(SIDES.flatMap(sd => ((target && target[sd]) || []).filter(t => t.category && t.weight >= MAIN_WEIGHT).map(t => sd + '|' + t.category)))];
    const have = entries.filter(e => e.useful && e.category).map(e => e.side + '|' + e.category);
    const missingCore = main.filter(c => !have.includes(c));
    const max = rareCap ? rareCap.max : 6;
    const need = Math.min(max, Math.max(main.length + 1, Math.ceil(max * 2 / 3)));
    return { met: !missingCore.length && have.length >= need, missingCore: missingCore.map(c => ({ side: c.split('|')[0], category: c.split('|')[1] })), useful: have.length, need, max };
  }
  const usefulVerdict = v => v === 'core' || v === 'target';

  function ilvlNotes(pool, ilvl, profile) {
    if (!pool || !ilvl) return [];
    const notes = [];
    for (const f of pool.families) {
      const w = weightOf(profile, f.side, f.category);
      if (w < TARGET_MIN) continue;
      const best = bestTier(f, ilvl), top = topTier(f);
      if (best && top && best !== top) notes.push({ family: f.id, category: f.category, side: f.side, bestTier: best.tier, bestName: best.name, bestRange: best.ranges, topTier: top.tier, topName: top.name, topRange: top.ranges, topIlvl: top.ilvl });
      if (!best) notes.push({ family: f.id, category: f.category, side: f.side, unavailable: true, topIlvl: top.ilvl });
    }
    return notes;
  }

  // ------------------------------------------------------------------ assessment
  function assess(item, opts) {
    const labels = opts.labels || {};
    const profile = Quality.profileFor(item.itemClass, opts.purpose, opts.build, item.pool, item.mods);
    const pool = item.pool;
    const ilvl = item.itemLevel;
    const c = item.counts;
    const capacity = {
      max: c.max, maxPrefixes: c.maxPrefixes, maxSuffixes: c.maxSuffixes, current: c.explicit, prefixes: c.prefixes, suffixes: c.suffixes, unknownSide: c.unknownSide,
      freePrefixes: c.maxPrefixes === null ? null : Math.max(0, c.maxPrefixes - c.prefixes), freeSuffixes: c.maxSuffixes === null ? null : Math.max(0, c.maxSuffixes - c.suffixes),
      free: c.max === null ? null : Math.max(0, c.max - c.explicit), confidence: c.confidence, verified: c.capacityVerified
    };
    const rareCap = Data.capacityFor(item.itemClass, 'Rare');
    const target = { Prefix: targetSlots(profile, pool, 'Prefix', rareCap ? rareCap.maxPrefixes : 3, ilvl), Suffix: targetSlots(profile, pool, 'Suffix', rareCap ? rareCap.maxSuffixes : 3, ilvl) };

    const mods = item.mods.map(m => {
      let w = weightOf(profile, m.side, m.category);
      const fam = pool && m.family ? pool.families.find(f => f.id === m.family) : null;
      // 6.1.0: a mod buyers pay for (upper half of the tiers this item level can roll) is value even when the plan never aims at it
      const tv = Data.tradeValue(item.itemClass, m.lines, profile && profile.baseKind), nT = fam ? fam.tiers.filter(t => !ilvl || t.ilvl <= ilvl) : [], tIdx = m.tier ? nT.findIndex(t => t.tier === m.tier) : -1;
      const valued = tv > w && tIdx >= 0 && tIdx < Math.max(1, Math.ceil(nT.length / 2));
      if (valued) w = tv;
      const best = fam ? bestTier(fam, ilvl) : null;
      let verdict = m.unrevealed || m.family === 'abyssal_mark' || m.marker === 'forgemark' || m.marker === 'bloodmark' ? 'pending' : !m.category ? 'unknown' : w >= 70 ? 'core' : w >= TARGET_MIN ? 'target' : w >= FILLER_MIN ? 'filler' : 'low';
      const userQ = Quality.normOverride(labels[m.index]);
      const user = userQ === 'REPLACE' ? 'bad' : userQ === 'KEEP' || userQ === 'LOCKED' ? 'good' : null;
      if (user === 'bad') verdict = 'bad';
      if (user === 'good' && (verdict === 'low' || verdict === 'filler' || verdict === 'unknown')) verdict = 'target';
      const tierGap = m.tier && best ? m.tier - best.tier : null;
      return {
        index: m.index, side: m.side, category: m.category, family: m.family, weight: w, valued, tradeValue: tv, verdict, userLabel: user || null,
        tier: m.tier, bestTierAtIlvl: best ? best.tier : null, bestNameAtIlvl: best ? best.name : null, tierGap,
        isBestAvailable: tierGap === 0, protected: m.fractured || user === 'good' || verdict === 'core', fractured: m.fractured,
        modLevel: m.modLevel, rollQuality: m.rollQuality, lowRoll: m.rollQuality !== null && m.rollQuality !== undefined && m.rollQuality < 0.5,
        desecrated: !!m.desecrated, unrevealed: !!m.unrevealed, mark: m.family === 'abyssal_mark', minModLevel: m.minModLevel || null,
        crafted: !!m.crafted, marker: m.marker || null, bloodforged: !!m.bloodforged
      };
    });

    // Assign existing mods into target slots by category.
    for (const side of SIDES) {
      const sideMods = mods.filter(a => a.side === side && (a.verdict === 'core' || a.verdict === 'target' || a.verdict === 'filler'));
      sideMods.sort((a, b) => b.weight - a.weight);
      for (const a of sideMods) {
        const slot = target[side].find(s => !s.existing && s.category === a.category);
        if (slot) { slot.existing = a.index; a.slotted = true; }
      }
    }
    for (const a of mods) if (!a.slotted && a.verdict !== 'bad' && a.verdict !== 'unknown' && a.verdict !== 'pending') a.offTarget = true;
    // Modifier Quality Analyzer: KEEP / REPLACE / CONDITIONAL / NEUTRAL (+ user overrides and LOCKED).
    const quality = Quality.classify(item, { mods, target, capacity, profile, pool }, { purpose: opts.purpose, labels, build: opts.build, market: opts.market || null });
    for (const q of quality) {
      const a = mods.find(x => x.index === q.index); if (!a) continue;
      a.quality = q.rec; a.replaceable = q.replaceable; a.locked = q.locked; a.qualityScore = q.score; a.junk = !!(q.factors && q.factors.junk) && !a.fractured && !a.locked;
      a.bench = (q.factors && q.factors.bench) || null; a.ask = !!(q.factors && q.factors.ask) && q.rec === 'CONDITIONAL'; a.weakRoll = !!(q.factors && q.factors.weakRoll); a.decided = q.user === 'REPLACE' || !!(q.factors && q.factors.market);
      if (q.rec === 'KEEP' || q.locked) a.protected = true;
      if (q.rec === 'REPLACE' && !a.fractured) a.protected = false;
    }
    const goal = item.rarity === 'Rare' ? goalCheck(target, mods.filter(a => a.side).map(a => ({ side: a.side, category: a.category, useful: usefulVerdict(a.verdict) })), rareCap) : null;
    return { quality, purpose: opts.purpose || 'unknown', build: profile ? profile.build : 'auto', fillAll: opts.fillAll !== false, itemValueDivine: typeof opts.itemValueDivine === 'number' ? opts.itemValueDivine : null, goal, profile, pool, capacity, target, mods, ilvlNotes: ilvlNotes(pool, ilvl, profile), optimizer: { mode: opts.optimizerMode || 'resource', prices: opts.prices || null, stake: typeof opts.itemValueChaos === 'number' ? opts.itemValueChaos : null } };
  }

  // ------------------------------------------------------------------ blockers
  function blockers(item, profile) {
    const out = [];
    if (item.errors.length) out.push(...item.errors.map(e => ({ code: 'parse', text: e })));
    if (item.flags.corrupted) out.push({ code: 'corrupted', text: _T('Предмет Corrupted: его нельзя модифицировать валютой.') });
    if (item.flags.mirrored) out.push({ code: 'mirrored', text: _T('Предмет Mirrored: его нельзя модифицировать.') });
    if (item.flags.sanctified) out.push({ code: 'sanctified', text: _T('Предмет Sanctified: обычный крафт не поддерживается этой версией движка.') });
    if (item.flags.unidentified) out.push({ code: 'unidentified', text: _T('Предмет не идентифицирован. Идентифицируйте его и вставьте снова.') });
    if (item.rarity === 'Unique') out.push({ code: 'unique', text: _T('Unique-предметы не крафтятся по схеме 6/6.') });
    if (item.itemClass && Data.UNSUPPORTED_CLASSES.test(item.itemClass)) out.push({ code: 'class', text: _T('Класс «') + item.itemClass + _T('» не является экипировкой с Prefix/Suffix.') });
    else if (item.itemClass && !profile) out.push({ code: 'profile', text: _T('Для класса «') + item.itemClass + _T('» нет профиля приоритетов.') });
    if (item.counts.confidence === 'ambiguous') out.push({ code: 'ambiguous', soft: true, text: _T('Количество модов неоднозначно. Скопируйте предмет через Ctrl+Alt+C — игра сама укажет Prefix/Suffix.') });
    if (item.counts.confidence === 'unknown' && !item.flags.unidentified) out.push({ code: 'count', soft: true, text: _T('Количество модов не подтверждено.') });
    return out;
  }

  // ------------------------------------------------------------------ candidate counting (no weights → no probability)
  function candidates(ctx, state, side, minLevel) {
    if (!ctx.pool) return { status: 'unknown', reason: 'pool' };
    const exclude = new Set([...state.P, ...state.S].map(m => m.family).filter(Boolean));
    const fams = familiesFor(ctx.pool, side, { ilvl: ctx.ilvl, minLevel, exclude });
    const missing = new Set((side ? [side] : SIDES).flatMap(sd => missingSlots(ctx, state, sd)).map(s => s.category));
    const rej = ctx.profile && ctx.profile.reject, targets = fams.filter(f => missing.has(f.category) && !(rej && rej(f)));
    return { status: 'unknown', reason: 'weights', total: fams.length, targets: targets.length, targetFamilies: targets.map(f => f.id), families: fams.map(f => f.id), side, minLevel: minLevel || 0 };
  }

  function missingSlots(ctx, state, side, opts) {
    const taken = state[side === 'Prefix' ? 'P' : 'S'];
    const slots = ctx.target[side].filter(s => s.kind !== 'open');
    const remaining = slots.map(s => s.category);
    for (const m of taken) { const i = remaining.indexOf(m.category); if (i >= 0) remaining.splice(i, 1); }
    // An Essence-only category (skill_level from Perfect Essence of Battle) is never the "target" of a random add:
    // Exalted / Chaos / Desecration cannot roll it. Only the Perfect-Essence step asks for it (opts.essenceOnly).
    const randomReachable = c => !ctx.pool || familiesFor(ctx.pool, side, { ilvl: ctx.ilvl }).some(f => f.category === c);
    return remaining.filter(Boolean).filter(c => (opts && opts.essenceOnly) || c !== 'skill_level' || randomReachable(c))
      .map(category => ({ side, category, weight: weightOf(ctx.profile, side, category) })).filter(s => s.weight >= TARGET_MIN);
  }

  // ------------------------------------------------------------------ abstract state
  function initialState(item, ax) {
    const toEntry = a => ({ index: a.index, side: a.side, category: a.mark ? 'abyssal_mark' : a.category, family: a.family, verdict: a.verdict, weight: a.weight, fractured: a.fractured, modLevel: a.modLevel, existing: true,
      protected: a.protected, desecrated: a.desecrated, unrevealed: a.unrevealed, mark: a.mark, minModLevel: a.minModLevel, crafted: a.crafted, marker: a.marker, tier: a.tier, replaceable: a.replaceable, locked: a.locked, junk: a.junk, quality: a.quality, qualityScore: a.qualityScore, bench: a.bench || null, ask: a.ask, weakRoll: a.weakRoll, decided: a.decided });
    const P = ax.mods.filter(a => a.side === 'Prefix').map(toEntry), S = ax.mods.filter(a => a.side === 'Suffix').map(toEntry);
    // 8.0.0: an unrevealed mod without a stated side is still revealed first: it is put on the emptier side, and the step says so
    const hidden = ax.mods.filter(a => !a.side && a.unrevealed);
    for (const a of hidden) { const e = Object.assign(toEntry(a), { sideGuess: true }); e.side = P.length < S.length ? 'Prefix' : 'Suffix'; (e.side === 'Prefix' ? P : S).push(e); }
    return {
      rarity: item.rarity, P, S,
      unknown: ax.mods.filter(a => !a.side).length - hidden.length, desecrated: item.mods.some(m => m.desecrated), fractured: item.mods.some(m => m.fractured), corrupted: item.flags.corrupted,
      reforged: !!item.reforged, astrid: !!item.astrid
    };
  }
  const clone = s => ({ rarity: s.rarity, P: s.P.slice(), S: s.S.slice(), unknown: s.unknown, desecrated: s.desecrated, fractured: s.fractured, corrupted: s.corrupted, reforged: s.reforged, astrid: s.astrid });
  function snapshot(ctx, s) {
    const cap = Data.capacityFor(ctx.itemClass, s.rarity) || { maxPrefixes: 0, maxSuffixes: 0, max: 0 };
    const count = s.P.length + s.S.length + s.unknown;
    return { rarity: s.rarity, count, max: cap.max, prefixes: s.P.length, suffixes: s.S.length, unknown: s.unknown, maxPrefixes: cap.maxPrefixes, maxSuffixes: cap.maxSuffixes,
      planned: [...s.P, ...s.S].filter(m => !m.existing).map(m => ({ side: m.side, category: m.category, guaranteed: !!m.guaranteed, desecrated: !!m.desecrated, unrevealed: !!m.unrevealed })),
      desecrated: s.desecrated, unrevealed: [...s.P, ...s.S].some(m => m.unrevealed) };
  }
  // a mod of unknown side still holds one of the item's slots: never plan more mods than the item can carry (6.0.0)
  const free = (ctx, s, side) => { const cap = Data.capacityFor(ctx.itemClass, s.rarity); if (!cap) return 0; const own = side === 'Prefix' ? cap.maxPrefixes - s.P.length : cap.maxSuffixes - s.S.length; return s.unknown ? Math.min(own, Math.max(0, cap.max - s.P.length - s.S.length - s.unknown)) : own; };
  // open slots of the whole item (8.0.0: subtracting the unknown mods from free() of both sides counted them twice when one side was full)
  const openSlots = (ctx, s) => { const cap = Data.capacityFor(ctx.itemClass, s.rarity); return cap ? Math.max(0, cap.max - s.P.length - s.S.length - (s.unknown || 0)) : 0; };
  const put = (s, side, entry) => { (side === 'Prefix' ? s.P : s.S).push(Object.assign({ side, existing: false }, entry)); };

  /**
   * Essence Optimizer: every Essence of the active data that applies to this class on a Magic item is compared —
   * guaranteed mod, side, grade, usefulness for the profile / purpose, whether a target still needs that mod,
   * and price when known. Resistance is not picked by default: the profile (e.g. Magic Find → Rarity) decides.
   */
  /** Perfect Essence of Battle record for an item class (data: melee / bow variants have different family ids). */
  // Perfect skill-level Essence of the class: Battle (+2/+3 Attack / Melee skills, martial) or, since 5.8.1, Sorcery
  // (+2 wand / +3 staff Spell skills). Its side comes from the data (1.0 moved caster gem levels to Prefixes on wands).
  function peobFor(cls) { return cls ? Data.ESSENCES.find(e => e.grade === 'perfect' && e.category === 'skill_level' && /^Perfect Essence of (Battle|Sorcery)$/.test(e.name) && e.byClass && e.byClass[cls]) || null : null; }
  function itemClassOf(profile) { return profile && profile.itemClass || null; }

  /**
   * What a guaranteed mod is worth to THIS item (6.2.0): its weight × how good the Essence's roll is among the tiers of that mod,
   * minus what random adds would bring anyway — the chance that the remaining slots roll the same mod, and one lost random add.
   * So a T1 Rarity on a helmet beats a T3 resistance, and a mod that comes easily later does not take the guaranteed slot.
   */
  function essenceGain(ctx, state, e, w) {
    const pool = ctx.pool, O = PCL.Odds, cls = Data.normalizeClass(ctx.itemClass), fam = pool && (pool.families.find(f => f.id === e.family) || pool.families.find(f => f.side === e.side && f.category === e.category && (f.text || []).length === 1)), r = e.byClass[ctx.itemClass] || e.byClass[cls];
    if (!pool || !O || !r) return null;
    const side = e.side === 'Prefix' ? state.P : state.S, cap = Data.capacityFor(cls, 'Rare'), n = (e.side === 'Prefix' ? cap.maxPrefixes : cap.maxSuffixes) - side.length;
    const il = ctx.ilvl || 100, mid = (r[0] + r[1]) / 2; let q = 0.6;
    if (fam) { const ts = fam.tiers.filter(t => t.ilvl <= il), k = ts.findIndex(t => mid >= t.ranges[0][0]); q = k < 0 ? 0.2 : ts.length < 2 ? 1 : 1 - k / (ts.length - 1); }
    const gone = new Set(side.map(m => m.family).filter(Boolean)), free = pool.families.filter(f => f.side === e.side && !gone.has(f.id));
    const p = hit => { const x = O.single(free, { itemClass: cls, minLevel: 35, ilvl: il, hit }); return x ? (x.lo + x.hi) / 2 : 0; };
    const good = (f, t, i) => i < Math.ceil(f.tiers.length / 2), need = missingSlots(ctx, state, e.side);
    const same = 1 - Math.pow(1 - p((f, t, i) => f.category === e.category && good(f, t, i)), Math.max(0, n - 1));
    const lost = need.filter(c => c.category !== e.category).reduce((a, c) => a + c.weight * p((f, t, i) => f.category === c.category && good(f, t, i)), 0);
    return w * (0.4 + 0.6 * q) - w * same - lost;
  }

  function chooseEssence(ctx, state) {
    const cls = ctx.itemClass, essGroup = ({ Boots: 'armour', Gloves: 'armour', Helmets: 'armour', 'Body Armours': 'armour', Shields: 'armour', Belts: 'belt', Rings: 'jewellery', Amulets: 'jewellery' })[Data.normalizeClass(cls)] || 'other';
    const crafted = [...state.P, ...state.S].some(m => m.crafted);
    const present = new Set([...state.P, ...state.S].map(m => m.category));
    const presentFam = new Set([...state.P, ...state.S].map(m => m.family).filter(Boolean));
    const prices = ctx.optimizer && ctx.optimizer.prices;
    const gradeRank = g => ({ perfect: 4, greater: 3, normal: 2, lesser: 1 }[g] || 0);
    // Reference 1.0 (ch. 8, 9, 13) and the Craftman boots / body guides: on armour, shields and belts the guaranteed
    // Essence goes to LIFE while Life is still missing — resistances (three Suffix families) are filled afterwards by
    // Dextral Exaltation. A profile-weight comparison alone picked a resistance Essence (res 90 > life 85).
    if (!ctx.damageTypes) { ctx.damageTypes = new Set(); for (const m of (ctx.item ? ctx.item.mods : [])) if (m.category === 'damage') for (const t of ['Physical', 'Fire', 'Cold', 'Lightning', 'Chaos']) if ((m.lines || []).join(' ').includes(t + ' Damage')) ctx.damageTypes.add(t); }
    if (!ctx.damageTypes.size && ctx.profile && ctx.profile.build === 'attack_phys') ctx.damageTypes.add('Physical');
    if (!ctx.damageTypes.size && ctx.profile && ctx.profile.build === 'attack_ele') ['Fire', 'Cold', 'Lightning'].forEach(t => ctx.damageTypes.add(t));
    const LIFE_FIRST = /^(Body Armours|Helmets|Gloves|Boots|Shields|Tower Shields|Targes|Crest Shields|Bucklers|Belts|Amulets)$/;
    // only for the default / life builds — an explicit purpose (Magic Find, ES, mana …) decides by its own weights
    // 6.1.1 (user): on armour the Essence of the Body closed a Prefix with a middle-tier Life roll and the defence lost its
    // third Prefix. Without an explicit Life purpose the guaranteed mod goes to a SUFFIX (resistance); Prefixes stay for defence.
    const keepPrefixes = !!(ctx.profile && ctx.profile.defenceKind);
    const lifeFirst = !keepPrefixes && LIFE_FIRST.test(cls) && ['unknown', 'life', 'hybrid', 'regen'].includes((ctx.profile && ctx.profile.purpose) || 'unknown') && missingSlots(ctx, state, 'Prefix').some(m => m.category === 'life');
    const all = Data.ESSENCES.filter(e => e.byClass && e.byClass[cls]).map(e => {
      const w = weightOf(ctx.profile, e.side, e.category);
      const missing = missingSlots(ctx, state, e.side).some(m => m.category === e.category);
      const free = Data.capacityFor(cls, 'Rare') ? (e.side === 'Prefix' ? Data.capacityFor(cls, 'Rare').maxPrefixes - state.P.length : Data.capacityFor(cls, 'Rare').maxSuffixes - state.S.length) : 0;
      let ok = true, why = null;
      if (e.on !== 'Magic') { ok = false; why = 'rare_only'; }
      else if (crafted) { ok = false; why = 'crafted_limit'; }
      // same family = conflict; same broad CATEGORY only when the target has no further slot of it on that side
      // (root cause: "increased Physical Damage" blocked flat physical from Essence of Abrasion — weapons want 3 damage prefixes)
      else if (presentFam.has(e.family) || (present.has(e.category) && !missing)) { ok = false; why = 'group_present'; }
      else if (free <= 0) { ok = false; why = 'side_full'; }
      else if (w < TARGET_MIN) { ok = false; why = 'low_value'; }
      // a paid mod outside the target (T1 Rarity on a helmet) may take a free slot of its side (6.2.0)
      else if (!missing && !(w >= 60 && !present.has(e.category) && free > 0)) { ok = false; why = 'not_needed'; }
      // damage-type affinity: a physical weapon (has "% increased Physical Damage") takes flat PHYSICAL (Abrasion), not
      // flat Fire / Cold / Lightning — every damage Essence shares the 'damage' category, so the weight alone ties them
      const etype = (/(Physical|Fire|Cold|Lightning|Chaos)/.exec(e.template || '') || [])[1];
      const affinity = e.category === 'damage' && etype && ctx.damageTypes.size ? (ctx.damageTypes.has(etype) ? 20 : -20) : 0;
      // classes with Perfect Essence of Battle: the crafted slot / Suffix room is kept for it (user rule; Diztoh, Chiba)
      const peK = peobFor(Data.normalizeClass(cls)), keepForBattle = peK && e.side === peK.side && e.id !== peK.id ? -40 : 0;
      const gain = ctx.pool && essGroup !== 'other' ? essenceGain(ctx, state, e, w) : null;
      const score = (gain === null ? w : gain) + (lifeFirst && e.category === 'life' && (gain === null ? 50 : (ctx.profile.purpose || 'unknown') !== 'unknown' ? 90 : 0) || 0) + affinity + keepForBattle - (keepPrefixes && e.side === 'Prefix' && (e.category === 'life' || e.category === 'defence') ? 60 : 0);
      return { id: e.id, name: e.name, side: e.side, category: e.category, grade: e.grade, range: e.byClass[cls], weight: w, score: Math.round(score * 10) / 10, gain, lifeFirst: lifeFirst && e.category === 'life', ok, why, price: prices && typeof prices[e.id] === 'number' ? prices[e.id] : null, icon: e.icon };
    });
    const usable = all.filter(x => x.ok).sort((a, b) => b.score - a.score || b.weight - a.weight || gradeRank(b.grade) - gradeRank(a.grade) || (a.price !== null && b.price !== null ? a.price - b.price : 0));
    const best = usable[0] || null;
    const e = best ? Data.ESSENCES.find(x => x.id === best.id) : null;
    const compared = all.sort((a, b) => (b.ok - a.ok) || b.score - a.score || b.weight - a.weight || gradeRank(b.grade) - gradeRank(a.grade));
    const alternatives = usable.filter(x => best && x.id !== best.id && x.category !== best.category).slice(0, 3).map(x => ({ id: x.id, name: x.name, category: x.category, side: x.side, weight: x.weight }));
    return e ? { essence: e, weight: best.weight, alternatives, compared } : (compared.length ? { essence: null, compared } : null);
  }

  // ------------------------------------------------------------------ step factory
  function comp(type, id, qty = 1) {
    if (type === 'place') return { type, id, name: id === 'conquerors_reforging_bench' ? "Varric's Reforging Bench" : 'Well of Souls', icon: null, qty: 0 };
    if (type === 'forge') { const f = Data.forgeMaterial(id); return { type, id, name: f ? f.name : id, icon: f ? f.icon : null, qty }; }
    const rec = type === 'currency' ? Data.currency(id) : type === 'bone' ? Data.bone(id) : type === 'omen' ? Data.omen(id) : Data.essence(id);
    return { type, id, name: rec ? rec.name : id, icon: rec ? rec.icon : null, qty };
  }

  // ------------------------------------------------------------------ planner

  /**
   * Outcome branches of an Exalted step, decided without spawn weights: every add is a random mod, so a target can
   * be missed; a miss is harmless only on a side that has a spare slot (more free slots than targets left).
   */

  // ------------------------------------------------------------------ Normal / Greater / Perfect choice
  const presentGroups = (ctx, state) => {
    const set = new Set();
    for (const m of [...state.P, ...state.S]) { if (!m.family) continue; set.add(m.family); const f = ctx.pool && ctx.pool.families.find(x => x.id === m.family); if (f) set.add(f.group); }
    return set;
  };
  /**
   * Checks Normal, Greater and Perfect versions of one action before it is used. A higher version only narrows the
   * pool by its Minimum Modifier Level (from the game data); it never guarantees a tier or a mod. It is chosen when
   * the item level allows it, no needed target category disappears, and the share of target families among the
   * remaining candidates does not drop (counts from the pool; spawn weights are unknown).
   */
  /** "Good item" gate for Greater / Perfect: most valuable existing mods are high tiers (T1–T3, or the top tier when fewer exist). */
  function qualityGate(ctx, state) {
    const vals = [...state.P, ...state.S].filter(m => m.existing && !m.unrevealed && (m.verdict === 'core' || m.verdict === 'target' || m.quality === 'KEEP' || m.locked));
    const topTier = m => { const f = ctx.pool && ctx.pool.families.find(x => x.id === m.family); const n = f ? f.tiers.filter(t => !ctx.ilvl || t.ilvl <= ctx.ilvl).length : null; return n !== null ? Math.min(3, n) : 3; };
    const high = vals.filter(m => typeof m.tier === 'number' && m.tier <= topTier(m));
    return { ok: vals.length >= 2 && high.length * 2 >= vals.length, valuable: vals.length, high: high.length };
  }
  // 7.0.3: without the item's own price a better orb is advised only while it is cheap in absolute terms (Chaos).
  const BLIND_ORB_MAX = 5, PETTY_ORB = 1;
  function orbChoice(ctx, state, base, sides, needed, opts) {
    const o = opts || {};
    const gate = qualityGate(ctx, state);
    const prices = ctx.optimizer && ctx.optimizer.prices;
    const tiers = Data.orbTiers(base);
    const ex = presentGroups(ctx, state);
    const need = new Set((needed || []).filter(Boolean));
    const famsAt = min => (sides || SIDES).flatMap(sd => familiesFor(ctx.pool, sd, { ilvl: ctx.ilvl, minLevel: min, exclude: ex }) || []);
    const rows = tiers.map((c, i) => {
      const min = c.minModLevel || 0;
      const row = { id: c.id, name: c.name, icon: c.icon, minLevel: min, levelSource: c.levelSource || (i ? 'built-in' : null), usable: true, why: null, targets: null, total: null, lost: [] };
      if (!ctx.pool) { row.usable = i === 0; row.why = i ? 'no_pool' : null; return row; }
      if (min && ctx.ilvl && min > ctx.ilvl) { row.usable = false; row.why = 'ilvl'; return row; }
      const fams = famsAt(min);
      const cats = new Set(fams.map(f => f.category));
      row.total = fams.length; row.targets = fams.filter(f => need.has(f.category)).length;
      row.lost = [...need].filter(c2 => !cats.has(c2));
      if (!fams.length) { row.usable = false; row.why = 'empty'; }
      return row;
    });
    const normal = rows[0];
    const share = r => (r.total ? r.targets / r.total : 0);
    for (const r of rows.slice(1)) {
      if (!r.usable) continue;
      const newlyLost = r.lost.filter(c2 => !normal.lost.includes(c2));
      if (newlyLost.length) { r.usable = false; r.why = 'loses_target'; }
      else if (need.size && share(r) + 1e-9 < share(normal)) { r.usable = false; r.why = 'worse_share'; }
      else r.why = need.size ? 'narrower_pool' : 'higher_level_filler';
    }
    // Greater / Perfect are not automatic: by default only on an already good item (High Investment: always considered).
    // 7.6.0: with market prices a version that costs next to nothing (Greater Exalted ≈ 0.5 Chaos) needs no gate: every guide uses it from the start
    const petty = r => ctx.optimizer && ctx.optimizer.mode === 'auto' && prices && typeof prices[r.id] === 'number' && prices[r.id] <= PETTY_ORB;
    if (!o.ignoreGate && !gate.ok) for (const r of rows.slice(1)) if (r.usable && !petty(r)) { r.usable = false; r.why = 'gate_low_quality'; }
    // with market prices: the higher version must not cost more per target share than the normal one
    const pr = r => prices && typeof prices[r.id] === 'number' ? prices[r.id] : null;
    const auto = ctx.optimizer && ctx.optimizer.mode === 'auto', stake = ctx.optimizer && typeof ctx.optimizer.stake === 'number' ? ctx.optimizer.stake : null;
    // chance of a GOOD target tier with this orb: community weights (Odds); caster-weapon prefixes have none → plain tier share
    const goodShare = r => {
      const hit = (f, t) => { const u = f.tiers.filter(x => !ctx.ilvl || x.ilvl <= ctx.ilvl); return need.has(f.category) && u.indexOf(t) < Math.max(1, Math.ceil(u.length / 2)); };
      const fams = famsAt(r.minLevel), p = PCL.Odds ? PCL.Odds.single(fams, { itemClass: ctx.itemClass, minLevel: r.minLevel, ilvl: ctx.ilvl, hit }) : null;
      if (p) return (p.lo + p.hi) / 2;
      let all = 0, good = 0;
      for (const f of fams) for (const t of f.tiers) { if ((ctx.ilvl && t.ilvl > ctx.ilvl) || t.ilvl < r.minLevel) continue; all += 1; if (hit(f, t)) good += 1; }
      return all ? good / all : 0;
    };
    for (const r of rows.slice(1)) {
      r.price = pr(r);
      if (!r.usable || pr(r) === null || pr(normal) === null || !need.size) continue;
      if (auto) {
        // Profit mode (6.0.0): a miss also costs the item. Compare (orb + item value) per GOOD target tier the orb can give;
        // the item's value is its measured trade price. Unknown value: nothing is guessed — a dear orb waits for the price, and
        // the row says from which item price it starts to pay (High Investment keeps it: the player chose to spend).
        if (stake === null) {
          if (o.ignoreGate || pr(r) <= BLIND_ORB_MAX) continue;
          r.usable = false; r.why = 'value_unknown'; continue;
        }
        const effA = x => (pr(x) + stake) / Math.max(1e-9, goodShare(x));
        // against the best cheaper version, not only the normal one: Perfect must also beat Greater
        const cheaper = rows.slice(0, rows.indexOf(r)).filter(x => x.usable && pr(x) !== null);
        if (cheaper.some(x => effA(r) > effA(x) * 1.0001)) { r.usable = false; r.why = 'too_expensive'; }
        continue;
      }
      const eff = x => pr(x) / Math.max(1e-9, share(x));
      if (eff(r) > eff(normal) * 1.0001) { r.usable = false; r.why = 'too_expensive'; }
    }
    normal.price = pr(normal);
    let chosen = normal;
    for (const r of rows) if (r.usable) chosen = r;
    // item price from which (orb + item) per good target tier becomes better than with the orb chosen now
    for (const r of rows) if (r.why === 'value_unknown') { const a = goodShare(chosen), b = goodShare(r), pa = pr(chosen); r.paysFrom = b > a && pa !== null ? Math.max(0, (a * pr(r) - b * pa) / (b - a)) : null; }
    if (chosen === normal) { const hs = rows.slice(1); normal.why = !ctx.pool ? 'no_pool' : hs.every(r => r.why === 'ilvl') ? 'ilvl' : hs.some(r => r.why === 'loses_target') ? 'loses_target' : hs.some(r => r.why === 'worse_share') ? 'worse_share' : hs.some(r => r.why === 'too_expensive') ? 'too_expensive' : hs.some(r => r.why === 'value_unknown') ? 'value_unknown' : hs.some(r => r.why === 'gate_low_quality') ? 'gate_low_quality' : 'normal_only'; }
    const grade = ['normal', 'greater', 'perfect'][rows.indexOf(chosen)] || 'normal';
    return { base, chosen: chosen.id, grade, minLevel: chosen.minLevel, rows, why: chosen.why, needed: [...need], gate };
  }

  // ------------------------------------------------------------------ Abyss analysis (every compatible item)
  /** Desecrated pool of one side: regular families plus Desecrated-only families of the base, at the bone's minimum level. */
  function desecratedFamilies(ctx, state, side, minLevel) {
    if (!ctx.pool) return null;
    const ex = presentGroups(ctx, state);
    const extra = (ctx.pool.specialFamilies && ctx.pool.specialFamilies.desecrated) || [];
    return ctx.pool.families.concat(extra).filter(f => f.side === side && !ex.has(f.group) && !ex.has(f.id) && f.tiers.some(t => t.ilvl <= (ctx.ilvl || 100) && t.ilvl >= (minLevel || 0)));
  }
  function abyssAnalysis(ctx, state) {
    const all = Data.bonesFor(ctx.itemClass, ctx.ilvl);
    const out = { compatible: all.length > 0, status: 'candidate', reasons: [], bones: all.map(b => ({ id: b.id, name: b.name, grade: b.grade, usable: b.usable, reason: b.reason || null, minModLevel: b.minModLevel || 0 })), sides: [], omens: [] };
    const reject = code => { out.status = 'rejected'; out.reasons.push(code); return out; };
    if (!all.length) return reject('class');
    const usable = all.filter(b => b.usable);
    if (!usable.length) return reject('ilvl');
    if (state.corrupted) return reject('corrupted');
    if (state.desecrated) return reject('already');
    const bone = (ctx.ilvl && ctx.ilvl <= 64 && usable.find(b => b.grade === 'gnawed')) || usable.find(b => b.grade === 'preserved') || usable[0];
    out.bone = { id: bone.id, name: bone.name, minModLevel: bone.minModLevel || 0 };
    const rareLater = state.rarity !== 'Rare';
    if (rareLater) out.reasons.push('after_regal');
    for (const sd of SIDES) {
      const fr = state.rarity === 'Rare' ? free(ctx, state, sd) : null;
      const miss = state.rarity === 'Rare' ? missingSlots(ctx, state, sd) : [];
      const fams = desecratedFamilies(ctx, state, sd, bone.minModLevel || 0) || [];
      const need = new Set(miss.map(m => m.category));
      const targets = fams.filter(f => need.has(f.category));
      const arr = sd === 'Prefix' ? state.P : state.S;
      const keepers = arr.filter(m => m.existing && !m.fractured && (m.verdict === 'core' || m.verdict === 'target' || m.quality === 'KEEP' || m.locked));
      out.sides.push({ side: sd, free: fr, needed: [...need], candidates: fams.length, targets: targets.length, targetFamilies: targets.map(f => f.id),
        exclusive: ((ctx.pool && ctx.pool.specialFamilies && ctx.pool.specialFamilies.desecrated) || []).filter(f => f.side === sd).length,
        effect: fr === null ? 'later' : fr > 0 ? 'adds_free_slot' : 'removes_random', keepersAtRisk: fr === 0 ? keepers.length : 0 });
    }
    out.omens = [{ id: 'omen-sinistral-necromancy', use: 'side_prefix' }, { id: 'omen-dextral-necromancy', use: 'side_suffix' }, { id: 'omen-abyssal-echoes', use: 'reroll_reveal' }, { id: 'omen-light', use: 'remove_desecrated' }];
    out.reveal = { options: Data.DESECRATION.revealOptions || 3 };
    const useful = out.sides.filter(x => x.free > 0 && x.targets > 0);
    if (!rareLater && !useful.length) {
      if (out.sides.every(x => x.free === 0)) reject('full');
      else reject('no_target');
    }
    return out;
  }

  /**
   * 5.8.4 Abyss pick hints: which Desecrated mods are worth taking at the Well of Souls for THIS item. Only the side the
   * Desecration lands on is listed (Unrevealed mod → its side; planned Bone step → its side; Mark → its side; otherwise the
   * open side(s)). Ranking: the item's profile weight for the category, raised when the plan still needs that category;
   * junk (regeneration, light radius …) and categories useless on the class go to "skip". Tiers are limited by the item
   * level and the Bone's minimum mod level. No odds are invented: this ranks what may appear, it does not predict it.
   * opts: { side, minLevel }
   */
  const fillRanges = (text, ranges) => { let i = 0; return String(text).replace(/#/g, () => { const r = ranges && ranges[i++]; return r ? (r[0] === r[1] ? String(r[0]) : r[0] + '–' + r[1]) : '#'; }); };
  /**
   * 5.8.4 Desecrated value tiers (ConquestCapped "Abyss and Desecrated Modifier Tier List", rated from game data; user
   * rule: Spirit T3 and better is always the pick and raises the price most). S: skill levels, Spirit, maximum
   * resistances. A: "more" / "Extra" damage multipliers and extra chains. B: archetype limits; defence and recovery
   * (recoup, global defences, crit chance against you). C: utility (reservation / cost efficiency, cooldowns, skill
   * quality, reload, on-kill gains, flask and charm charges). D: attributes. Junk (Quality.JUNK) stays "skip".
   */
  const lineOf = f => (f.text || []);
  const ABYSS_VALUE = [
    { id: 'skill_level', tier: 'S', score: 130, test: (f, t) => f.category === 'skill_level' || /to Level of all .*Skills/.test(t) },
    { id: 'spirit', tier: 'S', score: 135, test: f => lineOf(f).some(l => /^\+# to Spirit$|^#% increased Spirit$/.test(l)) },
    { id: 'max_res', tier: 'S', score: 125, test: (f, t) => /to (all )?Maximum .*Resistances?\b|maximum Resistances/i.test(t) && !/Monster|Player/.test(t) },
    { id: 'multiplier', tier: 'A', score: 105, test: (f, t) => /\bmore\b(?! Waystones)|of Damage as Extra|Chain # additional|Chain \d+ additional/i.test(t) && !/Monster|Waystones|Recovery if used/.test(t) },
    { id: 'archetype', tier: 'B', score: 50, test: (f, t) => /\bLimit\b|maximum number of Summoned|Summoned Totems|additional Combo/i.test(t) },
    { id: 'defence', tier: 'B', score: 50, test: (f, t) => /Recouped|taken from Mana before Life|increased Global (Armour|Evasion|Energy Shield|Defences)|increased Armour, Evasion and Energy Shield|Critical Hit Chance against you/i.test(t) },
    { id: 'utility', tier: 'C', score: 30, test: (f, t) => /Reservation Efficiency|Cost Efficiency|Cooldown Recovery|Quality of all Skills|Reload Speed|on Kill|per enemy killed|Flask|Charm|charges per Second/i.test(t) }
  ];
  const valueOf = (f, text) => ABYSS_VALUE.find(v => v.test(f, text)) || null;
  // Spirit is the pick at T1–T3 (user rule): the smallest value of tier 3 on this base, for the hint "take at ≥ N"
  const spiritFloor = f => { const t3 = f.tiers.find(t => t.tier === 3) || f.tiers[f.tiers.length - 1]; return t3 && t3.ranges && t3.ranges[0] ? t3.ranges[0][0] : null; };

  /**
   * What a mod is worth on a class, by its text and category alone (no roll, no item): the profile weight, the Desecrated value tiers and the
   * junk list. Used by the Reveal hints and by the mod database. o: { profile, itemClass, group, build, purpose, physWeapon, need }
   */
  function familyValue(f, sd, o) {
    const pk = (o.profile && o.profile[sideKey(sd)]) || {};
    // "+#% to all Elemental Resistances" has no profile entry of its own: it is worth what one resistance is worth
    const w = (o.profile ? weightOf(o.profile, sd, f.category) : 0) || (f.category === 'res_all' ? Math.max(pk.res_fire || 0, pk.res_cold || 0, pk.res_lightning || 0) : 0);
    const text = (f.text || [f.id]).join(' / ');
    const junk = Quality.junkOf({ lines: (f.text || []).map(t => t.replace(/#/g, '1')) }, { family: f.id }, o.group, o.build, o.purpose);
    // a condition ("while Surrounded", "Channelling Skills", "if you've …") makes a mod narrower than its category
    const conditional = /\bwhile\b|\bif you\b|if you've|Channelling|Ready Stance|Readied|Buried Blade|Remnants|Recently/i.test(text);
    // a physical weapon gains little from elemental-only lines (penetration, elemental added damage)
    const offType = o.group === 'weapon' && !!o.physWeapon && /Fire|Cold|Lightning|Elemental/.test(text) && !/Physical/.test(text);
    const role = Quality.roleOf(f.category, o.itemClass, o.purpose);
    const value = valueOf(f, text), top = value && (value.tier === 'S' || value.tier === 'A');
    // S / A families are worth the slot whatever the profile says; B / C give a floor so they are never "skip"
    let score = junk ? -1 : Math.max(role === 'replace' && !top ? -1 : w + (o.need ? 15 : 0), value ? value.score : -1);
    if (score >= 0) score -= (conditional ? (top ? 15 : 30) : 0) + (offType && !top ? 25 : 0);
    return { text, w, junk, conditional, offType, role, value, top, score };
  }

  function abyssPicks(an, opts = {}) {
    const item = an && an.item;
    if (!item || !an.pool || !an.profile || !an.target) return null;
    if (item.rarity === 'Unique' || !Data.bonesFor(item.itemClass, item.itemLevel).some(b => b.usable)) return null;
    const ctx = { itemClass: item.itemClass, item, pool: an.pool, profile: an.profile, target: an.target, ilvl: item.itemLevel };
    const state = initialState(item, an);
    const usable = Data.bonesFor(item.itemClass, item.itemLevel).filter(b => b.usable);
    const bone = (item.itemLevel && item.itemLevel <= 64 && usable.find(b => b.grade === 'gnawed')) || usable.find(b => b.grade === 'preserved') || usable[0];
    const u = item.mods.find(m => m.unrevealed), mark = item.mods.find(m => m.family === 'abyssal_mark');
    let sides, why, minLevel = opts.minLevel != null ? opts.minLevel : (bone && bone.minModLevel) || 0;
    if (u && u.side) { sides = [u.side]; why = 'unrevealed'; minLevel = opts.minLevel != null ? opts.minLevel : u.minModLevel || minLevel; }
    else if (opts.side) { sides = [opts.side]; why = 'plan'; }
    else if (mark && mark.side) { sides = [mark.side]; why = 'mark'; minLevel = Math.max(minLevel, 30); }
    else if (item.rarity === 'Rare') {
      const open = SIDES.filter(sd => free(ctx, state, sd) > 0);
      sides = open.length ? open : SIDES.slice(); why = open.length ? 'open' : 'full';
    } else { sides = SIDES.slice(); why = 'after_regal'; }
    const g = Quality.groupOf(item.itemClass);
    // physical weapon: the item already carries physical damage and the build is not an elemental attacker
    const physWeapon = an.build !== 'attack_ele' && item.mods.some(m => /Physical Damage/.test((m.lines || []).join(' ')) && !m.unrevealed);
    const exclusive = new Set(((an.pool.specialFamilies && an.pool.specialFamilies.desecrated) || []).map(f => f.id));
    const out = { why, bone: bone ? { id: bone.id, name: bone.name, minModLevel: bone.minModLevel || 0 } : null, minLevel, sides: [] };
    for (const sd of sides) {
      const st = Object.assign({}, state, { P: state.P.filter(m => !m.unrevealed && !m.mark), S: state.S.filter(m => !m.unrevealed && !m.mark) });
      const fams = desecratedFamilies(ctx, st, sd, minLevel) || [];
      const needed = new Set((item.rarity === 'Rare' || why === 'after_regal' ? missingSlots(ctx, st, sd) : []).map(m => m.category));
      const rows = fams.map(f => {
        const tiers = f.tiers.filter(t => t.ilvl <= (ctx.ilvl || 100) && t.ilvl >= minLevel);
        const best = tiers[0], need = needed.has(f.category);
        const { text, w, junk, conditional, offType, value, top, score } = familyValue(f, sd, { profile: ctx.profile, itemClass: item.itemClass, group: g, build: an.build, purpose: an.purpose, physWeapon, need });
        // skip = junk or a category that is wrong for the class; low = harmless but of little use to this item
        const rank = score < 0 ? 'skip' : score < FILLER_MIN && !value ? 'low' : score >= 70 && (top || (!conditional && !offType)) ? 'best' : score >= TARGET_MIN ? 'good' : 'filler';
        return { family: f.id, side: sd, category: f.category, label: label(f.category), text, conditional, offType, value: value ? value.id : null, valueTier: value ? value.tier : null,
          spiritMin: value && value.id === 'spirit' ? spiritFloor(f) : null,
          // with an Ancient bone (mod level ≥ 40) the worst tier that can still appear
          ancientWorst: top && minLevel < 40 ? (f.tiers.filter(t => t.ilvl <= (ctx.ilvl || 100) && t.ilvl >= 40).slice(-1)[0] || null) : null,
          best: best ? { tier: best.tier, name: best.name, ranges: best.ranges, text: fillRanges((f.text || [f.id]).join(' / '), best.ranges) } : null,
          tiers: tiers.length, exclusive: exclusive.has(f.id), lord: best && /Amanamu|Kurgal|Ulaman/.test(best.name || '') ? (best.name.match(/Amanamu|Kurgal|Ulaman/) || [])[0] : null,
          weight: w, needed: need, junk: junk ? junk.id : null, score, rank };
      }).sort((a, b) => b.score - a.score || (a.best && b.best ? a.best.tier - b.best.tier : 0) || b.tiers - a.tiers);
      out.sides.push({ side: sd, free: item.rarity === 'Rare' ? free(ctx, st, sd) : null, needed: [...needed], rows,
        best: rows.filter(r => r.rank === 'best'), good: rows.filter(r => r.rank === 'good'), filler: rows.filter(r => r.rank === 'filler'), low: rows.filter(r => r.rank === 'low'), skip: rows.filter(r => r.rank === 'skip') });
    }
    return out;
  }

  // ------------------------------------------------------------------ route metrics (Optimal compares whole sequences)
  function routeMetrics(plan, prices) {
    const req = plan.steps.filter(st => !st.optional);
    const addKinds = new Set(['transmute', 'augment', 'regal', 'exalt', 'reveal']);
    let cost = 0, costKnown = !!prices, resources = 0, exposure = 0;
    for (const st of req) for (const c of st.components || []) {
      if (c.type === 'place' || !c.qty) continue;
      resources += c.qty;
      if (prices) { const v = prices[c.id]; if (typeof v === 'number') cost += v * c.qty; else costKnown = false; }
      if (c === st.components[st.components.length - 1] && st.random) exposure += cost; // money already spent when this random step resolves
    }
    return {
      keepRisk: req.reduce((t, st) => t + ((st.atRisk || []).length), 0),
      sideBlock: req.some(st => st.sameSideRisk),
      reachesFull: !!plan.reachesFull,
      plannedTargets: plan.plannedTargets || 0,
      blindAdds: req.filter(st => addKinds.has(st.kind) && st.odds && st.odds.targets === 0).length,
      choiceSteps: req.filter(st => st.kind === 'reveal' && st.odds && st.odds.targets > 0).length,
      randomSteps: req.filter(st => st.random).length,
      usesAbyss: req.some(st => st.kind === 'desecrate' || st.kind === 'abyss_replace'),
      usesForge: req.some(st => st.kind === 'forgemark'),
      resources, cost: costKnown ? cost : null, exposure: costKnown ? exposure : null, ops: req.length
    };
  }
  /** Lexicographic: KEEP losses → side blocking → completeness → targets → blind adds → choice → cost → resources. */
  function compareRoutes(a, b) {
    const x = a.metrics, y = b.metrics;
    const order = [x.keepRisk - y.keepRisk, (x.sideBlock ? 1 : 0) - (y.sideBlock ? 1 : 0), (y.reachesFull ? 1 : 0) - (x.reachesFull ? 1 : 0), y.plannedTargets - x.plannedTargets, x.blindAdds - y.blindAdds];
    for (const d of order) if (d) return d;
    // more control (a Reveal choice among targets) wins unless it is clearly more expensive (known prices: > 3× and > 10 Chaos more)
    if (x.choiceSteps !== y.choiceSteps) {
      const dear = (p, q) => p.cost !== null && q.cost !== null && p.cost > q.cost * 3 && p.cost - q.cost > 10;
      const more = x.choiceSteps > y.choiceSteps ? x : y, less = more === x ? y : x;
      if (!dear(more, less)) return y.choiceSteps - x.choiceSteps;
    }
    if (x.cost !== null && y.cost !== null && Math.abs(x.cost - y.cost) > 1e-9) return x.cost - y.cost;
    // same price: the cheap random steps first, so that a miss is found before the expensive ones are paid (6.0.0)
    if (x.exposure !== null && y.exposure !== null && Math.abs(x.exposure - y.exposure) > 1e-9) return x.exposure - y.exposure;
    return x.resources - y.resources || x.ops - y.ops;
  }

  const RANDOM_KINDS = new Set(['transmute', 'augment', 'regal', 'exalt', 'replace', 'desecrate', 'reveal', 'abyss_replace', 'reforge', 'fracture', 'replace_options']);

  function exaltBranches(free, needs, op, totalOps) {
    const need = { Prefix: Object.values(needs.Prefix).reduce((t, v) => t + v, 0), Suffix: Object.values(needs.Suffix).reduce((t, v) => t + v, 0) };
    const sides = ['Prefix', 'Suffix'].filter(sd => free[sd] > 0 && (!op.side || op.side === sd));
    const spare = sides.filter(sd => free[sd] > need[sd]);
    const tight = sides.filter(sd => free[sd] <= need[sd] && need[sd] > 0);
    const fillsAll = op.adds >= free.Prefix + free.Suffix;
    const out = [{ type: 'desired', sides }];
    if (spare.length) out.push({ type: 'partial', sides: spare });
    if (tight.length) out.push({ type: 'bad', sides: tight });
    if (fillsAll || (tight.length && !spare.length && op.adds >= tight.reduce((t, sd) => t + free[sd], 0))) out.push({ type: 'dead_end', sides: tight.length ? tight : sides });
    return out;
  }

  /** Replacement options for one weak mod on a full side, most controlled first. Nothing here is run automatically. */
  function replacementOptions(ctx, s, o) {
    const out = [];
    const side = o.replaceSide, keepers = o.atRisk.length;
    const others = o.arr.filter(m => m !== o.victim && !m.fractured).length;
    const sideOmen = (sin, dex) => comp('omen', side === 'Prefix' ? sin : dex);
    if (o.victimLowest && o.expensive) { // user rule: Whittling + Chaos only for an item already worth ≥ 15 Divine
      const set = o.lowestSet || [o.victim];
      out.push({ method: 'whittling', components: [comp('omen', 'omen-whittling'), comp('currency', 'chaos')], removal: set.length === 1 ? 'exact' : 'one_of', candidates: set.map(m => m.index),
        removalPool: set.length, result: 'random', permanent: false, newMechanic: false, keepersAtRisk: set.filter(m => !isVictim(m)).length, modLevel: set[0].modLevel });
    }
    if (o.forgeOK) { const mat = o.forgeFor(side, s); if (mat) out.push({ method: 'forgemark', components: [comp('forge', mat.id), comp('place', 'conquerors_reforging_bench')], removal: 'exact', result: 'random_fractured', permanent: true, newMechanic: true, keepersAtRisk: 0, minModLevel: mat.minModLevel || 0 }); }
    out.push({ method: 'annul_exalt', components: [sideOmen('omen-sinistral-annulment', 'omen-dextral-annulment'), comp('currency', 'annul'), sideOmen('omen-sinistral-exaltation', 'omen-dextral-exaltation'), comp('currency', 'exalted')], removal: 'random', removalPool: others + 1, result: 'random', permanent: false, newMechanic: false, keepersAtRisk: keepers });
    if (o.abyssOK) { const bone = o.boneFor(side, s); if (bone) out.push({ method: 'abyss_replace', components: [sideOmen('omen-sinistral-necromancy', 'omen-dextral-necromancy'), comp('bone', bone.id), comp('place', 'well-of-souls')], removal: 'random', removalPool: others + 1, result: 'choice_of_3', permanent: false, newMechanic: true, keepersAtRisk: keepers, minModLevel: bone.minModLevel || 0 }); }
    if (side === 'Prefix' && o.miss[0] && o.miss[0].category === 'speed' && ctx.itemClass === 'Boots' && ![...s.P, ...s.S].some(m => m.crafted))
      out.push({ method: 'hysteria', components: [comp('omen', 'omen-sinistral-crystallisation'), comp('essence', 'essence-hysteria')], removal: 'random', removalPool: others + 1, result: 'guaranteed', permanent: false, newMechanic: false, keepersAtRisk: keepers });
    // Order: removes exactly the weak mod and keeps the result changeable → exact but permanent → random removal (fewer keepers at risk first).
    const rank = x => (x.removal === 'exact' ? 0 : x.removal === 'one_of' && !x.keepersAtRisk ? 1 : 10 + x.keepersAtRisk) + (x.permanent ? 1 : 0) + (x.result === 'guaranteed' ? -0.5 : 0);
    return out.sort((a, b) => rank(a) - rank(b));
  }

  function plan(item, ax, strategy, popts) {
    const abyssMode = (popts && popts.abyss) || (strategy === 'high' ? 'high' : 'none');
    const ctx = { itemClass: item.itemClass, item, pool: ax.pool, profile: ax.profile, target: ax.target, ilvl: item.itemLevel, optimizer: ax.optimizer || { mode: 'resource', prices: null } };
    let s = initialState(item, ax);
    const steps = [];
    const push = (step, next) => { step.before = snapshot(ctx, s); s = next; step.after = snapshot(ctx, s); step.n = steps.length + 1; steps.push(step); };
    const coreCat = ax.profile ? Object.entries(ax.profile.prefix).concat(Object.entries(ax.profile.suffix)).find(([, w]) => w >= 100) : null;
    const coreCategory = coreCat ? coreCat[0] : null;
    const notes = [];
    let guard = 0, goalStop = null;
    // Catalyst quality on the (virtual) item: a steered Exalted Orb consumes it (7.1.0)
    const CT = PCL.Catalyst, jewel = !!CT && CT.JEWELLERY.includes(Data.normalizeClass(ctx.itemClass)) && strategy !== 'safe';
    const picks = (popts && popts.steer) || [], steerOptions = [];
    let quality = jewel ? { type: CT.currentType(item), q: CT.currentType(item) ? item.quality || 0 : 0 } : null;
    const rareCapP = Data.capacityFor(ctx.itemClass, 'Rare');
    const goalOf = st => goalCheck(ctx.target, [...st.P, ...st.S].map(m => ({ side: m.side, category: m.category,
      useful: m.existing ? usefulVerdict(m.verdict) : !!(m.category && !m.filler && !m.unrevealed && m.category !== 'abyssal_mark') })), rareCapP);
    const abyssClass = Data.bonesFor(ctx.itemClass, ctx.ilvl).length > 0;
    const boneFor = (side, state) => {
      const list = Data.bonesFor(ctx.itemClass, ctx.ilvl).filter(b => b.usable);
      if (!list.length) return null;
      const by = g => list.find(b => b.grade === g);
      if (strategy === 'high') { const anc = by('ancient'); if (anc && (!ctx.pool || candidates(ctx, state, side, 40).targets > 0)) return anc; }
      return (ctx.ilvl && ctx.ilvl <= 64 && by('gnawed')) || by('preserved') || list[0];
    };
    // 7.6.0: a Collarbone for jewellery costs like eight Greater Exalted Orbs, so on a ring or amulet it needs an item that carries it: by
    // its price, or, while that is unknown, by three high-tier mods. The Bones of armour and weapons are cheap and are never questioned.
    const boneCarries = st => { const list = Data.bonesFor(ctx.itemClass, ctx.ilvl).filter(b => b.usable), b = list.find(x => x.grade === 'preserved') || list[0]; return !b || strategy === 'high' || carries(b.id) || (stake === null && qualityGate(ctx, st).high >= 3); };
    const abyssOK = st => abyssClass && boneCarries(st) && st.rarity === 'Rare' && !st.desecrated && !st.corrupted;
    // 8.0.0 (Lolcohol, ConquestCapped, PoExile, wiki): a mark in the place of a bad Desecrated mod, or the Reforging itself, lifts the "one bone per item"
    // limit. Only for an open slot: on a full item the next bone first removes a random mod, which can be the mark or a good one.
    const boneOpen = st => abyssOK(st) || (st.reforged && st.desecrated && abyssOK(Object.assign({}, st, { desecrated: false })));
    const revealStep = (side, minLevel) => {
      const u = [...s.P, ...s.S].find(m => m.unrevealed);
      const without = clone(s); const arr = side === 'Prefix' ? without.P : without.S; arr.splice(arr.indexOf(u), 1);
      const miss = missingSlots(ctx, without, side);
      const n = clone(s); const narr = side === 'Prefix' ? n.P : n.S; narr.splice(narr.indexOf(u), 1);
      put(n, side, { category: miss[0] ? miss[0].category : null, planned: true, hopeful: !!miss[0], desecrated: true, filler: !miss[0] });
      const echoes = strategy === 'high', rej = ctx.profile && ctx.profile.reject;
      const est = jewel ? (() => { const df = desecratedFamilies(ctx, without, side, minLevel || 0); if (!df || !df.length) return null; const w = {}; for (const m of miss) if (w[m.category] === undefined) w[m.category] = Math.min(1, (m.weight || 0) / 100);
        const good = df.filter(f => w[f.category] !== undefined && !(rej && rej(f))), q = good.length / df.length / 2, avg = good.reduce((t, f) => t + w[f.category], 0) / (good.length || 1); return { hits: (1 - Math.pow(1 - q, echoes ? 6 : 3)) * avg }; })() : null;
      push({ kind: 'reveal', components: echoes ? [comp('omen', 'omen-abyssal-echoes'), comp('place', 'well-of-souls')] : [comp('place', 'well-of-souls')], side, sideGuess: !!u.sideGuess, choice: true, echoes, est,
        wanted: miss.map(m => m.category), odds: (() => { const o = candidates(ctx, without, side, minLevel || 0); const df = desecratedFamilies(ctx, without, side, minLevel || 0); if (df && o.status) { const need = new Set(miss.map(m => m.category)), good = df.filter(f => need.has(f.category) && !(rej && rej(f))); o.total = df.length; o.targets = good.length; o.families = df.map(f => f.id); o.targetFamilies = good.map(f => f.id); o.desecratedPool = true; } return o; })(), minLevel: minLevel || 0, existingUnrevealed: !!u.existing }, n);
    };

    // 7.6.0: is a dear one-off material worth this item? It pays from (its price ÷ gain). No prices loaded: nothing is judged. The item's
    // own price unknown: only armour with three high-tier mods is trusted with it, the rest waits for a price check.
    const priceOf = id => { const p = ctx.optimizer && ctx.optimizer.prices; return p && typeof p[id] === 'number' ? p[id] : null; };
    const stake = ctx.optimizer && typeof ctx.optimizer.stake === 'number' ? ctx.optimizer.stake : null;
    const paysFrom = id => { const p = priceOf(id); return p === null ? null : p / gainOf(id); };
    let astridDear = null;
    const carries = id => { const from = paysFrom(id); return from === null || from <= FREE_STAKE || (stake !== null ? stake >= from : gainOf(id) > 0.4 && qualityGate(ctx, s).high >= 3); };

    const forgeMats = Data.forgeFor(ctx.itemClass, item.itemLevel); // 8.0.0: Crimson Iron, Scarlet Hide and Vermilion Gold work up to item level 64 only
    const forgeOK = st => st.rarity === 'Rare' && !st.fractured && !st.reforged && !st.corrupted && forgeMats.some(f => f.kind === 'forgemark');
    const forgeFor = (side, state) => {
      const marks = forgeMats.filter(f => f.kind === 'forgemark');
      const by = g => marks.find(f => f.grade === g);
      const has = min => !ctx.pool || candidates(ctx, state, side, min).targets > 0;
      if (strategy === 'high' && by('perfect') && has(50)) return by('perfect');
      if (by('greater') && has(35)) return by('greater');
      return by('normal') || by('greater') || marks[0];
    };
    const reforgeStep = () => {
      const n = clone(s);
      for (const sd of ['P', 'S']) n[sd] = n[sd].map(m => {
        if (m.marker === 'forgemark') { const side = sd === 'P' ? 'Prefix' : 'Suffix'; const miss = missingSlots(ctx, Object.assign(clone(s), { [sd]: s[sd].filter(x => x !== m) }), side); return { side, existing: false, planned: true, hopeful: !!miss[0], category: miss[0] ? miss[0].category : null, fractured: true, filler: !miss[0] }; }
        if (m.marker === 'bloodmark') return { side: 'Suffix', existing: false, planned: true, category: null, bloodforged: true, filler: true };
        if (m.marker === 'upgrade') return Object.assign({}, m, { marker: null, upgraded: true });
        return m;
      });
      n.fractured = n.fractured || [...n.P, ...n.S].some(m => m.fractured) || unknownMarks.length > 0; n.reforged = true;
      const marks = [...s.P, ...s.S].filter(m => m.marker).concat(unknownMarks.map(m => ({ marker: m.marker, side: null, index: m.index, existing: true, grade: m.grade })));
      unknownMarks = [];
      push({ kind: 'reforge', components: [comp('place', 'conquerors_reforging_bench')], marks: marks.map(m => ({ marker: m.marker, side: m.side, index: m.index, existing: m.existing, grade: m.grade })), random: marks.some(m => m.marker !== 'upgrade') }, n);
    };

    // 7.5.0 (player report): what goes to the single Reforging. `must`, worst first: junk, what the player or the trade decided,
    // every mod worth less than a random outcome of the bench (bench.js), and then as many other unwanted mods as targets still
    // lack a slot. `ask`: a good roll that only a price check may condemn — offered as an optional mark, never counted on.
    const benchPlan = () => {
      const must = [], ask = [], worthOf = m => (m.junk ? -1 : m.bench ? m.bench.value : m.weight || 0);
      for (const sd of ['Prefix', 'Suffix']) {
        const key = sd === 'Prefix' ? 'P' : 'S', arr = s[key], bad = arr.filter(isVictim), sure = bad.filter(m => m.junk || (strategy !== 'safe' && (m.decided || (Bench && Bench.pays(m.bench)))));
        must.push(...sure);
        if (strategy === 'safe') continue;
        const left = clone(s); left[key] = arr.filter(m => !sure.includes(m) && !m.marker);
        const need = missingSlots(ctx, left, sd).length - free(ctx, left, sd);
        if (need > 0) must.push(...bad.filter(m => !sure.includes(m)).sort((a, b) => worthOf(a) - worthOf(b)).slice(0, need));
        ask.push(...arr.filter(m => m.ask && m.existing && !m.fractured && !m.locked && !m.marker));
      }
      // 7.6.0: a mark may cost more than the item gains. Then nothing is marked by itself: the marks stay in the plan as optional, with
      // the item price they pay from. What the player or the trade condemned is marked anyway, and so is everything once a mark is on.
      must.sort((a, b) => worthOf(a) - worthOf(b));
      const wait = pendingMarks() || strategy === 'high' ? [] : must.filter(m => !m.decided && !carries(forgeFor(m.side, s).id));
      return { must: must.filter(m => !wait.includes(m)), ask: wait.concat(ask), wait };
    };
    const markStep = (v, extra) => {
      const mat = forgeFor(v.side, s), key = v.side === 'Prefix' ? 'P' : 'S', stay = extra && extra.optional;
      const n2 = clone(s); n2[key][n2[key].indexOf(v)] = { side: v.side, existing: false, marker: 'forgemark', grade: mat.grade, minModLevel: mat.minModLevel, index: v.index };
      if (v.desecrated) n2.desecrated = [...n2.P, ...n2.S].some(m => m.desecrated); // the mark took the place of the Desecrated mod
      if (stay && extra.dear) extra = Object.assign({}, extra, { dear: { cost: priceOf(mat.id), from: paysFrom(mat.id), stake } });
      push(Object.assign({ kind: 'forgemark', components: [comp('forge', mat.id)], material: mat, side: v.side, removes: v, deterministic: true, atRisk: [], bench: v.bench || null,
        odds: candidates(ctx, Object.assign(clone(s), { [key]: s[key].filter(x => x !== v) }), v.side, mat.minModLevel || 0) }, extra), stay ? s : n2);
    };
    let benchDone = false; // the marks were chosen once: a mod left out of them is never removed with Omens afterwards

    // Pending Forgemarks / Bloodmarks / Upgrading Forgemarks are resolved at Varric's Reforging Bench first
    // (including markers whose side the pasted text did not state).
    let unknownMarks = item.mods.filter(m => m.marker && !m.side);
    const pendingMarks = () => [...s.P, ...s.S].some(m => m.marker) || unknownMarks.length > 0;
    const resolvePending = () => {
      // 1.0 rule: any number of Forgemarks per item, ONE Reforging per item, and after it (Fractured result) no further
      // Forgemark is possible. So while a mark is already pending, every other mod the analyzer wants gone is marked
      // NOW, before the bench — instead of an expensive Omen route after the Reforging (root cause: the planner went
      // straight to the bench and offered Annulment / Whittling afterwards).
      if (s.rarity === 'Rare' && !s.fractured && !s.reforged && !s.corrupted && forgeMats.some(f => f.kind === 'forgemark')) {
        const { must, ask } = benchPlan();
        for (const v of must.filter(m => !m.desecrated || carries(forgeFor(m.side, s).id))) markStep(v, Object.assign({ beforePendingReforge: true }, strategy === 'safe' ? { optional: true } : null));
        for (const v of ask) markStep(v, { beforePendingReforge: true, optional: true, ask: true });
        benchDone = true;
      }
      reforgeStep();
    };
    // 7.0.2 (user rule, Knowledge 'forgemark.fill_first'): one Reforging per item and no Forgemark after it, so the bench waits
    // until the item is full — a miss of a later random step can then be marked together with the rest. An Exalted Orb only
    // adds a modifier; a bone is not used while a mark is pending (player reports: the mark can be lost to it).
    // A pending Unrevealed Desecrated modifier must be revealed before anything else is planned (8.0.0: also before the bench, so that a miss can still be marked).
    { const u = [...s.P, ...s.S].find(m => m.unrevealed); if (u) revealStep(u.side, u.minModLevel || 0); }
    if (pendingMarks() && (s.rarity !== 'Rare' || openSlots(ctx, s) <= 0)) resolvePending();

    // Essence of the Abyss Mark: the next Desecration replaces it (min modifier level 30).
    { const mk = [...s.P, ...s.S].find(m => m.mark);
      if (mk && s.rarity === 'Rare' && abyssClass) {
        const bone = boneFor(mk.side, s);
        if (bone) {
          const n = clone(s); const arr = mk.side === 'Prefix' ? n.P : n.S; arr.splice(arr.indexOf(mk), 1); put(n, mk.side, { unrevealed: true, desecrated: true, minModLevel: Math.max(30, bone.minModLevel || 0) });
          n.desecrated = true;
          push({ kind: 'desecrate', mode: 'mark', components: [comp('bone', bone.id)], side: mk.side, bone, random: false, removes: null, atRisk: [] }, n);
          revealStep(mk.side, Math.max(30, bone.minModLevel || 0));
        }
      } }

    while (guard++ < 16) {
      const capNow = Data.capacityFor(ctx.itemClass, s.rarity);
      if (!capNow) break;
      const count = s.P.length + s.S.length + s.unknown;

      // ---------------- NORMAL
      if (s.rarity === 'Normal') {
        const orb = orbChoice(ctx, s, 'transmute', SIDES, [coreCategory], { ignoreGate: strategy === 'high' });
        const useGreater = orb.chosen !== 'transmute';
        const n = clone(s); n.rarity = 'Magic';
        const coreSide = coreCategory ? (ax.profile.prefix[coreCategory] ? 'Prefix' : 'Suffix') : null;
        if (coreSide) put(n, coreSide, { category: coreCategory, planned: true, hopeful: true }); else n.unknown += 1;
        push({ kind: 'transmute', components: [comp('currency', orb.chosen)], random: true, hope: coreCategory, orb,
          odds: coreSide ? candidates(ctx, s, null, orb.minLevel) : { status: 'unknown', reason: 'weights' } }, n);
        continue;
      }

      // ---------------- MAGIC
      if (s.rarity === 'Magic') {
        const bad = [...s.P, ...s.S].filter(m => m.existing && (m.verdict === 'bad' || m.verdict === 'low') && !m.fractured);
        // A strong tier is never "no value" (tier floor) — e.g. +4 to Level of all Spell Skills on a staff.
        const strongIdx = new Set((ax.quality || []).filter(q => q.factors && q.factors.strongTier).map(q => q.index));
        const hasValue = [...s.P, ...s.S].some(m => m.verdict === 'core' || m.verdict === 'target' || (m.existing && strongIdx.has(m.index)));
        if (count > 0 && !hasValue && bad.length === count) {
          push({ kind: 'restart', components: [], deterministic: true, reason: 'no_value', checkpoint: true }, { rarity: 'Normal', P: [], S: [], unknown: 0, desecrated: false, fractured: false });
          notes.push('restart');
          continue;
        }
        // Removing a Magic mod before the Essence costs an Omen + Annulment and only frees a slot the Rare item still has
        // (Rare = 3+3). Allowed only for mods that are wrong for this class ('bad'), never for merely low-priority ones
        // ('low', e.g. T1 Rarity on gloves): those stay and are judged at the Rare stage with the full slot picture.
        const harmful = bad.filter(m => m.verdict === 'bad');
        if (harmful.length && strategy !== 'safe' && count === 2) {
          const victim = harmful.sort((a, b) => a.weight - b.weight)[0];
          const others = [...s.P, ...s.S].filter(m => m !== victim);
          if (others.length === 1 && others[0].side !== victim.side) {
            const n = clone(s); const arr = victim.side === 'Prefix' ? n.P : n.S; arr.splice(arr.indexOf(victim), 1);
            push({ kind: 'annul_targeted', components: [comp('omen', victim.side === 'Prefix' ? 'omen-sinistral-annulment' : 'omen-dextral-annulment'), comp('currency', 'annul')], deterministic: true, removes: victim, side: victim.side }, n);
            continue;
          }
        }
        // The Essence that will follow guarantees its mod: the Augmentation hopes for a different target, not the same one.
        const essNow = count < 2 ? chooseEssence(ctx, s) : null;
        if (count < 2 && capNow.max === 2) {
          const freeSide = s.P.length < 1 && s.S.length >= 1 ? 'Prefix' : s.S.length < 1 && s.P.length >= 1 ? 'Suffix' : null;
          const n = clone(s);
          const miss0 = freeSide ? missingSlots(ctx, s, freeSide) : [];
          const essCat = essNow && essNow.essence ? essNow.essence.category : null;
          // likewise skill_level on a class with Perfect Essence of Battle: that Essence guarantees it later, so the
          // Augmentation hopes for another target (attack speed / crit) — a hoped skill level would cancel the Essence step
          const later = new Set([essCat].concat(peobFor(Data.normalizeClass(ctx.itemClass)) ? ['skill_level'] : []));
          const miss = miss0.filter(m => !later.has(m.category)).concat(miss0.filter(m => later.has(m.category)));
          if (freeSide) put(n, freeSide, { category: miss[0] ? miss[0].category : null, planned: true, hopeful: true }); else n.unknown += 1;
          const orb = orbChoice(ctx, s, 'augment', freeSide ? [freeSide] : SIDES, miss.map(m => m.category).concat(freeSide ? [] : missingSlots(ctx, s, 'Prefix').concat(missingSlots(ctx, s, 'Suffix')).map(m => m.category)), { ignoreGate: strategy === 'high' });
          push({ kind: 'augment', components: [comp('currency', orb.chosen)], random: true, forcedSide: freeSide, orb, odds: freeSide ? candidates(ctx, s, freeSide, orb.minLevel) : { status: 'unknown', reason: 'weights' } }, n);
          continue;
        }
        // Magic → Rare
        const essAll = chooseEssence(ctx, s);
        const ess = essAll && essAll.essence ? essAll : null; // Regal instead (crafted slot kept for the skill Essence) was measured in 7.6.0: dearer and no better
        const n = clone(s); n.rarity = 'Rare';
        if (ess) {
          const e = ess.essence; put(n, e.side, { category: e.category, family: e.family, planned: true, guaranteed: true, crafted: true, range: e.byClass[ctx.itemClass] });
          push({ kind: 'essence', components: [comp('essence', e.id)], deterministic: true, essence: e, alternatives: ess.alternatives, essenceCompare: ess.compared, side: e.side }, n);
        } else {
          const mp = missingSlots(ctx, s, 'Prefix'), ms = missingSlots(ctx, s, 'Suffix');
          const topP = mp[0] ? mp[0].weight : 0, topS = ms[0] ? ms[0].weight : 0;
          const side = strategy === 'safe' || (!topP && !topS) ? null : topS >= topP ? 'Suffix' : 'Prefix';
          const omen = side ? comp('omen', side === 'Prefix' ? 'omen-sinistral-coronation' : 'omen-dextral-coronation') : null;
          const cat = side ? (side === 'Prefix' ? mp : ms)[0].category : null;
          if (side) put(n, side, { category: cat, planned: true, hopeful: true }); else n.unknown += 1;
          const orb = orbChoice(ctx, s, 'regal', side ? [side] : SIDES, side ? [cat] : mp.concat(ms).map(m => m.category), { ignoreGate: strategy === 'high' });
          push({ kind: 'regal', components: omen ? [omen, comp('currency', orb.chosen)] : [comp('currency', orb.chosen)], random: true, side, orb, odds: candidates(ctx, s, side, orb.minLevel) }, n);
        }
        continue;
      }

      // ---------------- RARE
      if (s.rarity !== 'Rare') break;
      // ---- Perfect Essence of Battle (+2/+3 to Level of all Attack Skills) on an attack weapon — Diztoh 2H-sword route:
      // Omen of Dextral Crystallisation makes the Essence remove a Suffix; with exactly ONE Suffix that removal is known.
      // Essence mods are crafted: one crafted mod per item unless Astrid's Creativity is socketed (+1).
      const peNow = !s.peobDone ? peobFor(Data.normalizeClass(ctx.itemClass)) : null;
      const peSide = peNow ? peNow.side : 'Suffix', peKey = peSide === 'Prefix' ? 'P' : 'S';
      if (!s.peobDone && strategy !== 'safe' && s[peKey].some(m => !m.fractured && !m.unrevealed && !m.marker)) {
        // deferred until that side holds at least one mod the Crystallisation Omen can remove (Chiba crossbow: after the Exalts)
        s.peobDone = true;
        const pe = peNow;
        const wants = pe && missingSlots(ctx, s, peSide, { essenceOnly: true }).some(m => m.category === 'skill_level') && ![...s.P, ...s.S].some(m => m.category === 'skill_level');
        const sideMods = s[peKey].filter(m => !m.fractured && !m.unrevealed && !m.marker);
        const lockedSide = s[peKey].some(m => m.locked || m.fractured);
        const ok = wants && sideMods.length >= 1 && !lockedSide && sideMods.every(m => (m.weight || 0) < 100 && !m.locked);
        if (ok) {
          const craftedUsed = [...s.P, ...s.S].filter(m => m.crafted).length;
          const limit = Data.CRAFTED.limit + (s.astrid ? Data.CRAFTED.astrid.extra : 0);
          // 7.6.0: Astrid's Creativity costs far more than the rest of the plan (≈1.5 Divine), so a second crafted mod is bought only
          // for a weapon whose own price carries it. Without prices nothing changes; High Investment is the player's own choice.
          if (craftedUsed >= limit && !s.astrid && strategy !== 'high' && !carries(Data.CRAFTED.astrid.id)) { astridDear = { cost: priceOf(Data.CRAFTED.astrid.id), from: paysFrom(Data.CRAFTED.astrid.id), name: pe.name }; continue; }
          if (craftedUsed >= limit && !s.astrid) {
            const n0 = clone(s); n0.astrid = true;
            const comps = []; if (!item.sockets) comps.push(comp('currency', Data.CRAFTED.astrid.artificer)); comps.push(comp('currency', Data.CRAFTED.astrid.id));
            push({ kind: 'astrid', components: comps, deterministic: true, needsSocket: !item.sockets, reason: 'crafted_limit' }, n0);
            Object.assign(s, n0);
          }
          const victim = sideMods.length === 1 ? sideMods[0] : null;
          const n1 = clone(s); n1[peKey] = n1[peKey].filter(m => !victim || m !== n1[peKey][s[peKey].indexOf(victim)]);
          if (!victim) n1[peKey] = n1[peKey].slice(0, n1[peKey].length - 1); // one random mod of that side goes — which one is unknown
          put(n1, peSide, { category: 'skill_level', family: pe.family, planned: true, guaranteed: true, crafted: true, range: pe.byClass[Data.normalizeClass(ctx.itemClass)] });
          push({ kind: 'essence_rare', components: [comp('omen', peSide === 'Prefix' ? 'omen-sinistral-crystallisation' : 'omen-dextral-crystallisation'), comp('essence', pe.id)], essence: pe, side: peSide, deterministic: !!victim, random: !victim,
            removes: victim, atRisk: victim ? [] : sideMods.map(m => ({ index: m.index, category: m.category })), removalPool: sideMods.length }, n1);
          continue;
        }
      }
      const fp = free(ctx, s, 'Prefix'), fs = free(ctx, s, 'Suffix');
      const mp = missingSlots(ctx, s, 'Prefix'), ms = missingSlots(ctx, s, 'Suffix');
      const doForge = () => {
        const { must, ask, wait } = benchPlan();
        for (const v of must) markStep(v);
        for (const v of ask) markStep(v, { optional: true, ask: true, dear: wait.includes(v) });
        benchDone = true;
        reforgeStep();
      };
      // User rule (5.6.2): junk mods go to Varric's Reforging Bench. Since 7.0.2 the bench is the LAST change of the item: it works
      // once, and after it no other mod can be marked. The open slots are filled first (cheap steps), then every unwanted mod —
      // the old junk and the misses of the filling — is marked and reforged in one go.
      const benchMust = forgeOK(s) && !steps.some(x => x.kind === 'reforge') ? benchPlan().must : [];
      const open = openSlots(ctx, s), wantForge = pendingMarks() || benchMust.some(m => ax.fillAll || !m.weakRoll || open <= 0);
      const toBench = () => { if (pendingMarks()) resolvePending(); else doForge(); };
      if (wantForge && open <= 0) { toBench(); continue; }

      // Build goals reached (or nothing useful left to add): stop — open slots are optional, never filled "because empty".
      // An item that goes to the bench is filled even in this mode: after the Reforging a miss could not be marked any more (7.0.2).
      if (!ax.fillAll && !wantForge && s.rarity === 'Rare' && open > 0) {
        const g = goalOf(s);
        if (g.met || (!mp.length && !ms.length)) {
          const opt = [...new Set([...mp, ...ms].map(m => m.category))];
          goalStop = { met: g.met, freePrefixes: fp, freeSuffixes: fs, optionalCategories: opt };
          notes.push({ code: g.met ? 'goals_met' : 'no_more_targets', text: g.met
            ? _T('Цели билда выполнены — дальше крафтить не обязательно. Свободно: P ') + fp + ', S ' + fs + '.' + (opt.length ? _T(' По желанию можно попробовать добавить: ') + opt.map(label).join(', ') + _T(' (Exalted — результат случайный).') : '')
            : _T('Нужных для билда модов, которые можно добавить, больше нет. Свободные слоты (P ') + fp + ', S ' + fs + _T(') оставлены: случайный мод их только займёт.') });
          break;
        }
      }

      if (open > 0) {
        // choose side to fill: missing target with highest weight; omen only if both sides are open.
        let side;
        const topP = fp > 0 && mp[0] ? mp[0].weight : -1, topS = fs > 0 && ms[0] ? ms[0].weight : -1;
        if (topP < 0 && topS < 0) side = fs > 0 ? 'Suffix' : 'Prefix';
        else side = topS >= topP ? 'Suffix' : 'Prefix';
        const otherOpen = side === 'Prefix' ? fs > 0 : fp > 0;
        const miss = side === 'Prefix' ? mp : ms;
        const freeOnSide = side === 'Prefix' ? fp : fs;
        const lastSlot = open === 1;
        const abyssTargets = sd => { const b = boneFor(sd, s); const fams = b ? desecratedFamilies(ctx, s, sd, b.minModLevel || 0) : null; const need = new Set((sd === 'Prefix' ? mp : ms).map(m => m.category)); return fams ? fams.filter(f => need.has(f.category)).length : 0; };
        // a bone on a full side removes a random mod: while the side of some mod is not known, this side must have room even with that mod on it
        const sure = !s.unknown || (side === 'Prefix' ? rareCapP.maxPrefixes - s.P.length : rareCapP.maxSuffixes - s.S.length) - s.unknown > 0;
        const abyssNow = st => boneOpen(st) && sure && miss.length > 0 && (abyssMode === 'high' ? (lastSlot || freeOnSide === 1)
          : abyssMode === 'auto' ? freeOnSide === 1 && abyssTargets(side) > 0
          : abyssMode === 'last' ? lastSlot && abyssTargets(side) > 0 : false);
        // a bad Desecrated mod that goes to the bench anyway is marked first: the open slot then gets a second Reveal instead of an Exalted Orb
        const spent = abyssMode && s.desecrated && forgeOK(s) && !abyssNow(s) && benchMust.find(m => m.desecrated && !m.unrevealed && m.existing);
        if (spent && abyssNow(Object.assign({}, s, { desecrated: false }))) { markStep(spent, { freesBone: true }); continue; }
        if (abyssNow(s)) {
          const bone = boneFor(side, s);
          if (bone) {
            const n = clone(s); put(n, side, { unrevealed: true, desecrated: true, minModLevel: bone.minModLevel || 0 }); n.desecrated = true;
            const comps = []; if (otherOpen) comps.push(comp('omen', side === 'Prefix' ? 'omen-sinistral-necromancy' : 'omen-dextral-necromancy')); comps.push(comp('bone', bone.id));
            push({ kind: 'desecrate', mode: 'open', components: comps, side, bone, forcedSide: !otherOpen, removes: null, atRisk: [], odds: candidates(ctx, s, side, bone.minModLevel || 0), wanted: miss.map(m => m.category), abyssTargets: abyssTargets(side), why: abyssMode }, n);
            revealStep(side, bone.minModLevel || 0);
            continue;
          }
        }
        // ---- Omen Combination Search: compare every Exaltation Omen combo / two-orb sequence for the open slots.
        const openSides = SIDES.filter(sd => (sd === 'Prefix' ? fp - (s.unknown || 0) : fs) > 0);
        const orb = orbChoice(ctx, s, 'exalted', openSides, openSides.flatMap(sd => (sd === 'Prefix' ? mp : ms).map(m => m.category)), { ignoreGate: strategy === 'high' });
        const minLevel = orb.minLevel;
        let grade = orb.grade;
        const present = new Set([...s.P, ...s.S].map(m => m.family).filter(Boolean));
        const famsFor = g => ctx.pool ? Omens.eligibleFamilies(ctx.pool, present, ctx.ilvl, g) : null;
        const needsOf = sd => { const o = {}; const lim = sd === 'Prefix' ? fp : fs; for (const m of (sd === 'Prefix' ? mp : ms).slice(0, lim)) o[m.category] = (o[m.category] || 0) + 1; return o; };
        const needs = { Prefix: needsOf('Prefix'), Suffix: needsOf('Suffix') };
        let fams = famsFor(grade);
        // never pick a min-level orb that would remove every target family
        if (grade !== 'normal' && fams && !['Prefix', 'Suffix'].some(sd => fams[sd].some(f => needs[sd][f.category]))) { grade = 'normal'; fams = famsFor('normal'); orb.chosen = 'exalted'; orb.grade = 'normal'; orb.minLevel = 0; orb.why = 'loses_target'; }
        const search = Omens.search({ free: { Prefix: Math.max(0, fp - (s.unknown || 0)), Suffix: fs }, needs, fams, grade, mode: ctx.optimizer.mode === 'auto' ? 'resource' : ctx.optimizer.mode, prices: ctx.optimizer.prices });
        const best = search.best;
        if (!best) {
          if (wantForge) { toBench(); continue; } // no way to fill the open slot: the bench is the last change
          const why = [...new Set(search.ranked.flatMap(r => r.issues))].slice(0, 2).join(' ');
          notes.push({ code: 'no_add_route', text: _T('Открытые слоты есть, но добавить мод нельзя: ') + (why || _T('в пуле базы не осталось совместимых модов для этих сторон.')) + _T(' Посмотрите моды этой базы в «Базе модов».') });
          break;
        }
        // 7.1.0: on a ring or amulet the same Orb can be steered by Catalyst quality. plan() measures the options and follows
        // popts.steer (one entry per Exalted step); steerRoute() compares the whole plans and decides.
        let first = best.ops[0], steer = null, est = null;
        const op = ctx.optimizer, pick = picks[steerOptions.length] || null;
        if (jewel && ctx.pool) {
          const worth = { Prefix: {}, Suffix: {} };
          for (const [sd, l] of [['Prefix', mp], ['Suffix', ms]]) for (const m of l) if (worth[sd][m.category] === undefined) worth[sd][m.category] = Math.min(1, (m.weight || 0) / 100);
          const st = CT.steer({ cls: Data.normalizeClass(ctx.itemClass), families: ctx.pool.families, free: { Prefix: Math.max(0, fp - (s.unknown || 0)), Suffix: fs }, needs, worth,
            taken: new Set([...present, ...[...s.P, ...s.S].filter(m => m.existing && m.index !== undefined).map(m => (item.mods[m.index] || {}).group).filter(Boolean)]), ilvl: ctx.ilvl, rarity: 'Rare', // the quality goes on right before the Orb: a failed step before it then costs no Catalysts
            quality, max: CT.maxQuality(item).value, prices: op.prices, grades: orb.rows.filter(r => r.usable || r.id === Omens.ORB[grade]).map(r => ({ id: r.id, minLevel: r.minLevel || 0 })),
            base: { omens: first.omens, adds: first.adds, side: first.side, orb: Omens.ORB[grade], minLevel: Omens.MIN_LEVEL[grade] || 0 }, reject: ctx.profile && ctx.profile.reject });
          if (st) {
            est = { hits: st.base.hits, chance: st.base.chance };
            if (pick && pick.single && first.adds === 2) { first = { omens: first.omens.filter(o => o !== 'omen-greater-exaltation'), adds: 1, side: first.side }; est = { hits: st.base.hits / 2, chance: null }; }
            const x = pick && pick.catalyst && st.options.find(o => o.catalyst === pick.catalyst && o.side === pick.side && o.adds === pick.adds && o.orb === pick.orb && o.units === pick.units);
            if (x) {
              steer = Object.assign({ use: true, from: st.base.chance, fromCost: st.base.cost }, x); est = { hits: x.hits, chance: x.chance };
              first = { omens: x.omens, adds: x.adds, side: x.side }; grade = Object.keys(Omens.ORB).find(g => Omens.ORB[g] === x.orb) || grade;
            }
          }
          steerOptions.push(st);
        }
        const steered = !!steer;
        const components = first.omens.map(id => comp('omen', id));
        components.push(comp('currency', Omens.ORB[grade]));
        if (steered && steer.units) components.unshift({ type: 'catalyst', id: steer.catalyst, name: steer.name, icon: steer.icon, qty: steer.units });
        const drawn = new Set(steered ? ctx.pool.families.filter(f => (f.tags || []).some(t => steer.tags.includes(t))).map(f => f.side + '|' + f.category) : []);
        const n = clone(s);
        const landed = [];
        let freeP = fp, freeS = fs; const nd = { Prefix: Object.assign({}, needs.Prefix), Suffix: Object.assign({}, needs.Suffix) };
        for (let k = 0; k < first.adds; k++) {
          let sd = first.side;
          if (!sd) {
            const open = ['Prefix', 'Suffix'].filter(x => (x === 'Prefix' ? freeP : freeS) > 0);
            const needOf = x => Object.values(nd[x]).reduce((t, v) => t + v, 0);
            sd = open.length === 1 ? open[0] : first.adds === 2 && freeP === 1 && freeS === 1 ? (k === 0 ? 'Prefix' : 'Suffix') : open.sort((a, b) => needOf(b) - needOf(a) || (a === side ? -1 : 1))[0];
          }
          if (!sd) break;
          const want = Object.keys(nd[sd]).find(c => nd[sd][c] > 0 && drawn.has(sd + '|' + c)) || Object.keys(nd[sd]).find(c => nd[sd][c] > 0) || null;
          if (want) nd[sd][want] -= 1;
          if (sd === 'Prefix') freeP -= 1; else freeS -= 1;
          landed.push({ side: sd, category: want });
          put(n, sd, { category: want, planned: true, hopeful: !!want, filler: !want });
        }
        const sidesLanded = [...new Set(landed.map(l => l.side))];
        const sideRandom = !first.side && ['Prefix', 'Suffix'].filter(x => (x === 'Prefix' ? fp : fs) > 0).length > 1 && !(first.adds === 2 && fp === 1 && fs === 1);
        const stepSide = sidesLanded.length === 1 ? sidesLanded[0] : null;
        push({ kind: 'exalt', components, random: true, side: stepSide || landed[0].side, sides: sidesLanded, sideRandom, forcedSide: !first.side && !sideRandom, adds: first.adds,
          addedCategories: landed.map(l => l.category).filter(Boolean), filler: landed.every(l => !l.category),
          odds: candidates(ctx, s, first.side || null, Omens.MIN_LEVEL[grade]), minLevel: Omens.MIN_LEVEL[grade], alternatives: [],
          omenSearch: summarizeSearch(search), patterns: best.patterns, sameSideRisk: !steered && !!best.sameSideRisk, orb, steer, est,
          branches: exaltBranches({ Prefix: Math.max(0, fp - (s.unknown || 0)), Suffix: fs }, needs, first, best.ops.length) }, n);
        if (steered) quality = { type: null, q: 0 };
        const st = steps[steps.length - 1];
        if (!s.desecrated && abyssClass && (mp.length || ms.length)) st.alternatives.push('abyss_fill');
        continue;
      }

      // Full (or full with unknown sides): replacement only if a missing target can be reached rationally.
      if (benchDone) break;
      const replaceSide = ['Suffix', 'Prefix'].find(side => {
        const miss = side === 'Prefix' ? mp : ms;
        const arr = side === 'Prefix' ? s.P : s.S;
        return miss.length && arr.some(isVictim);
      }) || ['Suffix', 'Prefix'].find(side => (side === 'Prefix' ? s.P : s.S).some(m => m.junk && isVictim(m))); // 5.8.0: junk is never kept
      if (!replaceSide || strategy === 'safe' || steps.some(x => (['replace', 'abyss_replace', 'light_annul', 'forgemark'].includes(x.kind) && x.side === replaceSide) || x.kind === 'reforge' && x.marks.some(mk => mk.side === replaceSide))) break;
      const arr = replaceSide === 'Prefix' ? s.P : s.S;
      const victims = arr.filter(isVictim).sort((a, b) => (b.junk ? 1 : 0) - (a.junk ? 1 : 0) || a.weight - b.weight || (a.qualityScore || 0) - (b.qualityScore || 0));
      const victim = victims[0];
      const all = [...s.P, ...s.S].filter(m => !m.fractured);
      const levels = all.map(m => m.modLevel).filter(v => v !== null && v !== undefined);
      const lowest = levels.length === all.length ? Math.min(...levels) : null;
      // Omen of Whittling: the next Chaos Orb removes the modifier with the LOWEST ITEM LEVEL REQUIREMENT (modifier level) on the
      // whole item — not the lowest tier. Ties: one of them is removed. Safe only when every tied candidate may be removed.
      const lowestSet = lowest !== null ? all.filter(m => m.modLevel === lowest) : [];
      const victimLowest = lowestSet.includes(victim);
      const uniqueLowest = victimLowest && lowestSet.every(isVictim);
      const miss = replaceSide === 'Prefix' ? mp : ms;
      const atRisk = arr.filter(m => m !== victim && !m.fractured && (m.verdict === 'core' || m.verdict === 'target' || m.quality === 'KEEP' || m.locked));
      const n = clone(s); const narr = replaceSide === 'Prefix' ? n.P : n.S; narr.splice(narr.indexOf(victim), 1);
      put(n, replaceSide, miss[0] ? { category: miss[0].category, planned: true, hopeful: true } : { category: null, planned: true, filler: true }); // junk-only side: any mod beats junk
      if (victim.desecrated && !uniqueLowest) {
        // Omen of Light + Annulment removes only Desecrated mods: deterministic when exactly one is present.
        const m2 = clone(s); const a2 = replaceSide === 'Prefix' ? m2.P : m2.S; a2.splice(a2.indexOf(victim), 1); m2.desecrated = false;
        push({ kind: 'light_annul', components: [comp('omen', 'omen-light'), comp('currency', 'annul')], deterministic: true, removes: victim, side: replaceSide }, m2);
        continue;
      }
      if (strategy === 'optimal') {
        // 1.0 mechanics are never run automatically: list the replacement options with what they remove and how random the result is.
        // User rule (5.6.2): junk mods always go to Varric's Reforging Bench — every junk mod that blocks a target is
        // marked with a Forgemark before the single Reforging. Other methods are listed only when the bench is unavailable.
        if (forgeOK(s)) { if (!benchPlan().must.length) break; doForge(); continue; }
        const options = replacementOptions(ctx, s, { victim, replaceSide, uniqueLowest, lowestSet, victimLowest, atRisk, miss, abyssOK: abyssOK(s), forgeOK: false, forgeFor, boneFor, arr, expensive: isExpensive(ax.itemValueDivine) });
        const coreMissing = miss.some(m => m.weight >= 100);
        if (options.length) push({ kind: 'replace_options', optional: !coreMissing, decision: true, components: options[0].components, side: replaceSide, removes: victim, atRisk, options, wanted: miss.map(m => m.category), random: true }, s);
        break;
      }
      if (strategy !== 'safe' && forgeOK(s)) { if (!benchPlan().must.length) break; doForge(); continue; } // junk mods → Varric's Reforging Bench first (user rule)
      if (!uniqueLowest && abyssOK(s)) {
        const bone = boneFor(replaceSide, s);
        if (bone) {
          const m2 = clone(s); const a2 = replaceSide === 'Prefix' ? m2.P : m2.S; a2.splice(a2.indexOf(victim), 1); put(m2, replaceSide, { unrevealed: true, desecrated: true, minModLevel: bone.minModLevel || 0 }); m2.desecrated = true;
          push({ kind: 'abyss_replace', components: [comp('omen', replaceSide === 'Prefix' ? 'omen-sinistral-necromancy' : 'omen-dextral-necromancy'), comp('bone', bone.id)], side: replaceSide, bone, random: true,
            removes: victim, removalPool: arr.filter(m => !m.fractured).length, atRisk, wanted: miss.map(m => m.category), odds: candidates(ctx, Object.assign(clone(s), { [replaceSide === 'Prefix' ? 'P' : 'S']: arr.filter(m => m !== victim) }), replaceSide, bone.minModLevel || 0) }, m2);
          revealStep(replaceSide, bone.minModLevel || 0);
          continue;
        }
      }
      if (uniqueLowest && isExpensive(ax.itemValueDivine)) {
        const corb = orbChoice(ctx, Object.assign(clone(s), { [replaceSide === 'Prefix' ? 'P' : 'S']: arr.filter(m => m !== victim) }), 'chaos', [replaceSide], miss.map(m => m.category), { ignoreGate: strategy === 'high' });
        push({ kind: 'replace', method: 'whittling', side: replaceSide, attempt: 1, orb: corb, components: [comp('omen', 'omen-whittling'), comp('currency', corb.chosen)], random: true, removes: victim, candidates: lowestSet.map(m => m.index), modLevel: lowest, removalDeterministic: true, atRisk: [], odds: candidates(ctx, Object.assign(clone(s), { [replaceSide === 'Prefix' ? 'P' : 'S']: arr.filter(m => m !== victim) }), replaceSide, 0) }, n);
      } else if (forgeOK(s) && strategy !== 'safe') {
        if (!benchPlan().must.length) break; doForge(); continue;
      } else if (strategy === 'high' && replaceSide === 'Prefix' && miss[0] && miss[0].category === 'speed' && ctx.itemClass === 'Boots' && ![...s.P, ...s.S].some(m => m.crafted)) {
        push({ kind: 'replace', method: 'hysteria', side: 'Prefix', attempt: 1, components: [comp('omen', 'omen-sinistral-crystallisation'), comp('essence', 'essence-hysteria')], deterministicAdd: true, removes: null, removalPool: arr.length, atRisk }, n);
      } else {
        push({ kind: 'replace', method: 'erasure', side: replaceSide, attempt: 1, components: [comp('omen', replaceSide === 'Prefix' ? 'omen-sinistral-erasure' : 'omen-dextral-erasure'), comp('currency', 'chaos')], random: true, removes: victim, removalPool: arr.filter(m => !m.fractured).length, atRisk, odds: candidates(ctx, Object.assign(clone(s), { [replaceSide === 'Prefix' ? 'P' : 'S']: arr.filter(m => m !== victim) }), replaceSide, 0) }, n);
      }
    }

    // 7.6.0: marks that cost more than the item is known to carry: offered at the end with the price they pay from, never as a must
    if (!benchDone && strategy !== 'safe' && forgeOK(s) && !steps.some(x => x.kind === 'reforge')) for (const v of benchPlan().wait) markStep(v, { optional: true, ask: true, dear: true });

    if (astridDear) { const n = x => (x >= 10 ? Math.round(x) : Math.round(x * 10) / 10); notes.push({ code: 'astrid_price', from: astridDear.from, text: astridDear.name + _T(' здесь не предлагается: место крафтового мода занято, а второе открывает только Astrid\'s Creativity (≈ ') + n(astridDear.cost) + _T(' Chaos). Это окупается, если оружие стоит от ≈ ') + n(astridDear.from) + ' Chaos.' }); }

    // High investment: fracture the core mod before the risky phase, if rules allow.
    if (strategy === 'high') {
      const startMods = item.mods.filter(m => !m.desecrated && !m.unrevealed);
      const core = ax.mods.find(a => a.verdict === 'core' && a.category === coreCategory);
      const risky = steps.some(x => x.kind === 'replace' || x.kind === 'abyss_replace') && !steps.some(x => x.kind === 'forgemark' || x.kind === 'reforge');
      if (item.rarity === 'Rare' && core && !item.mods.some(m => m.fractured) && startMods.length >= 4 && risky) {
        steps.unshift({ kind: 'fracture', components: [comp('currency', 'fracturing')], random: true, fracturable: startMods.length, protects: core.index, before: snapshot(ctx, initialState(item, ax)), after: snapshot(ctx, initialState(item, ax)) });
        steps.forEach((x, i) => { x.n = i + 1; });
      }
    }

    // Optional: Upgrading Forgemark (+1 tier) for low-level items (iLvl ≤ 35, Acts 1–2) when no Reforging is planned.
    if (!s.reforged && !s.fractured && s.rarity === 'Rare' && ctx.ilvl && ctx.ilvl <= 35 && ctx.pool) {
      const up = forgeMats.find(f => f.kind === 'upgrade');
      const cand = ax.mods.filter(a => (a.verdict === 'core' || a.verdict === 'target') && !a.fractured && a.tier && a.tier > 1).map(a => {
        const fam = ctx.pool.families.find(f => f.id === a.family); const next = fam && fam.tiers.find(t => t.tier === a.tier - 1);
        return next && next.ilvl <= ctx.ilvl ? { a, next } : null; }).filter(Boolean).sort((x, y) => y.a.weight - x.a.weight)[0];
      if (up && cand) {
        const fs2 = snapshot(ctx, s);
        steps.push({ kind: 'upgrade', optional: true, components: [comp('forge', up.id), comp('place', 'conquerors_reforging_bench')], material: up, target: cand.a.index, toTier: cand.next.tier, toRange: cand.next.ranges, before: fs2, after: fs2, n: steps.length + 1, deterministic: true });
      }
    }
    // Every step after the first random step depends on that result: it is shown as conditional, never as certain.
    let seenRandom = false;
    for (const st of steps) { if (RANDOM_KINDS.has(st.kind)) st.random = true; if (st.optional) continue; if (seenRandom) st.conditional = true; if (st.random) seenRandom = true; }
    // Divine Orb never adds a mod and is never a mandatory step. Only for an item worth ≥ EXPENSIVE_DIVINE (user rule):
    // when the item ALREADY meets its goals (or is full) and
    // kept mods rolled low inside their tier, it is offered as an optional final polish: it rerolls the numbers of
    // every modifier — the mods, their sides and tiers stay. Not offered for planned mods (their rolls are unknown).
    if (isExpensive(ax.itemValueDivine) && !steps.some(x => !x.optional) && s.rarity === 'Rare' && item.rarity === 'Rare' && (ax.goal && ax.goal.met || (ax.capacity.max && ax.capacity.current >= ax.capacity.max))) {
      const low = ax.mods.filter(a => a.lowRoll && usefulVerdict(a.verdict) && !a.fractured);
      if (low.length) { const fs3 = snapshot(ctx, s); steps.push({ kind: 'divine', optional: true, polish: true, components: [comp('currency', 'divine')], targets: low.map(a => a.index), lowRolls: low.map(a => ({ index: a.index, rollQuality: a.rollQuality })), before: fs3, after: fs3, n: steps.length + 1, deterministic: false }); }
    }
    const finalState = snapshot(ctx, s);
    const totals = {};
    for (const st of steps) if (!st.optional) for (const c of st.components) totals[c.id] = totals[c.id] || Object.assign({}, c, { qty: 0 }), totals[c.id].qty += c.qty;
    const full = finalState.rarity === 'Rare' && finalState.count === finalState.max;
    const finalGoal = finalState.rarity === 'Rare' ? goalOf(s) : { met: false };
    // reachesFull (name kept for compatibility) = the plan reaches its GOAL: every slot, or the build goals (5.6.1).
    const reachesFull = full || !!finalGoal.met;
    const plannedTargets = [...s.P, ...s.S].filter(m => !m.existing && !m.filler).length;
    // LOCKED mods: any step that can destroy one needs explicit confirmation (2.5).
    const lockedMods = ax.mods.filter(a => a.locked);
    for (const st of steps) {
      const risk = (st.atRisk || []).filter(m => m.locked);
      const sideRandom = st.removalPool && !st.removalDeterministic && lockedMods.filter(a => a.side === st.side && (!st.removes || a.index !== st.removes.index));
      const list = risk.length ? risk : sideRandom || [];
      if (list.length) { st.lockedAtRisk = list.map(m => m.index); st.requiresConfirm = true; }
    }
    if (jewel) steps.steerOptions = steerOptions; // for steerRoute(); not part of the saved plan
    return { strategy, steps, final: finalState, reachesFull, full, goalMet: !!finalGoal.met, goalStop, totals: Object.values(totals), notes, plannedTargets,
      randomSteps: steps.filter(x => x.random && !x.optional).length, removalSteps: steps.filter(x => !x.optional && ['replace', 'annul_targeted', 'abyss_replace', 'light_annul', 'forgemark', 'essence_rare'].includes(x.kind)).length, replaceOptions: steps.find(x => x.kind === 'replace_options') || null,
      usesForge: steps.some(x => ['forgemark', 'reforge'].includes(x.kind)),
      stoppedBestAvailable: !!(finalState.rarity === 'Rare' && full && [...s.P, ...s.S].some(m => m.existing && !m.unrevealed && !m.mark && m.weight < TARGET_MIN)),
      usesAbyss: steps.some(x => ['desecrate', 'abyss_replace', 'reveal'].includes(x.kind)) };
  }

  // ------------------------------------------------------------------ completion grade
  function completion(item, ax, blocked) {
    const cap = ax.capacity;
    const max = cap.max, cur = cap.current;
    const rareCap = Data.capacityFor(item.itemClass, 'Rare');
    const targetMax = rareCap ? rareCap.max : null;
    const checks = [];
    checks.push({ id: 'prefixes', ok: item.rarity === 'Rare' && cap.prefixes === cap.maxPrefixes, text: 'Prefixes ' + cap.prefixes + '/' + (rareCap ? rareCap.maxPrefixes : '?') });
    checks.push({ id: 'suffixes', ok: item.rarity === 'Rare' && cap.suffixes === cap.maxSuffixes, text: 'Suffixes ' + cap.suffixes + '/' + (rareCap ? rareCap.maxSuffixes : '?') });
    checks.push({ id: 'sides', ok: cap.unknownSide === 0 && ['verified', 'detected'].includes(cap.confidence), text: _T('Стороны всех модов определены') });
    checks.push({ id: 'groups', ok: !item.mods.some(m => m.groupConflict), text: _T('Нет конфликтующих групп') });
    checks.push({ id: 'base', ok: !!item.base, text: _T('База подтверждена базой данных') });
    checks.push({ id: 'values', ok: !item.mods.some(m => m.ilvlConflict) && item.mods.every(m => m.tierConfidence === 'verified' || !item.pool), text: _T('Значения и тиры корректны для iLvl') });
    const offTarget = ax.mods.filter(a => a.verdict === 'low' || a.verdict === 'bad' || a.verdict === 'filler' || a.verdict === 'unknown');
    let grade, labelText;
    const lockedReason = blocked.find(b => !b.soft && ['corrupted', 'mirrored', 'sanctified', 'unique'].includes(b.code));
    if (item.rarity === 'Rare' && cur === targetMax && checks.every(c => c.ok)) {
      grade = offTarget.length ? 'BEST_AVAILABLE' : ax.mods.every(a => a.tierGap === null || a.tierGap <= 2) ? 'QUALITY' : 'FULL';
    } else if (item.rarity === 'Rare' && cur === targetMax) grade = 'FULL_UNVERIFIED';
    else if (item.rarity === 'Rare' && !ax.fillAll && ax.goal && ax.goal.met && checks.filter(c => c.id !== 'prefixes' && c.id !== 'suffixes').every(c => c.ok)) grade = 'GOALS_MET';
    else if (lockedReason) grade = 'CAPACITY_LIMITED';
    else grade = 'IN_PROGRESS';
    const n = item.rarity === 'Rare' ? cur : item.rarity === 'Magic' ? cur : 0;
    if (grade === 'IN_PROGRESS') labelText = n === 0 ? 'Need crafting' : targetMax && n === targetMax - 1 ? 'One modifier remaining' : 'Continue crafting';
    return { grade, label: labelText || null, current: cur, target: targetMax, checks, goal: ax.goal || null, offTarget: offTarget.map(a => a.index), lockedReason: lockedReason ? lockedReason.text : null };
  }

  // ------------------------------------------------------------------ action eligibility (validator)
  function eligibility(item, ax, blocked) {
    const hard = blocked.filter(b => !b.soft);
    const cap = ax.capacity;
    const r = item.rarity;
    const check = (id, ok, reason) => ({ id, name: (Data.currency(id) || {}).name || id, icon: (Data.currency(id) || {}).icon || null, allowed: !hard.length && ok, reason: hard.length ? hard[0].text : reason });
    const out = [
      check('transmute', r === 'Normal', r === 'Normal' ? 'Normal → Magic' : _T('Только для Normal.')),
      check('augment', r === 'Magic' && cap.current < 2, r !== 'Magic' ? _T('Только для Magic.') : cap.current >= 2 ? _T('Magic уже 2/2 — свободного слота нет.') : _T('Есть свободный слот (') + (cap.freePrefixes ? 'Prefix' : 'Suffix') + ').'),
      check('regal', r === 'Magic', r === 'Magic' ? _T('Magic → Rare, моды сохраняются.') : _T('Только для Magic.')),
      check('alchemy', r === 'Normal', r === 'Normal' ? _T('Normal → Rare (4 случайных мода). Даёт меньше контроля, чем Transmute → Essence.') : _T('Только для Normal.')),
      check('exalted', r === 'Rare' && cap.free > 0, r !== 'Rare' ? _T('Только для Rare.') : cap.free > 0 ? _T('Свободно: P ') + cap.freePrefixes + ', S ' + cap.freeSuffixes + '.' : _T('Rare уже ') + cap.current + '/' + cap.max + _T(' — свободного слота нет.')),
      check('chaos', r === 'Rare' && cap.current > 0, r !== 'Rare' ? _T('Только для Rare.') : _T('Удаляет 1 случайный мод и добавляет 1 случайный.')),
      check('annul', (r === 'Magic' || r === 'Rare') && cap.current > 0 && ax.mods.some(a => a.verdict === 'bad' || a.verdict === 'low'), !(r === 'Magic' || r === 'Rare') ? _T('Только для Magic/Rare.') : ax.mods.some(a => a.verdict === 'bad' || a.verdict === 'low') ? _T('Есть конкретная цель удаления; используйте с Omen стороны.') : _T('Нет конкретной цели удаления — Annulment не нужен.')),
      check('divine', r === 'Rare' && (cap.current === cap.max || !!(ax.goal && ax.goal.met)) && ax.mods.some(a => a.lowRoll), r !== 'Rare' || (cap.current !== cap.max && !(ax.goal && ax.goal.met)) ? _T('Рано: Divine — только финальный шаг, когда цели билда выполнены (или все ') + (cap.max || 6) + _T(' модов на месте).') : ax.mods.some(a => a.lowRoll) ? _T('Финальная переброска чисел существующих модов.') : _T('Низких роллов нет.')),
      check('fracturing', r === 'Rare' && item.mods.filter(m => !m.desecrated).length >= 4 && !item.mods.some(m => m.fractured), r !== 'Rare' ? _T('Только для Rare.') : item.mods.some(m => m.fractured) ? _T('Уже есть Fractured мод.') : _T('Нужно ≥4 фиксируемых мода (1.0).'))
    ];
    for (const e of Data.ESSENCES) {
      if (!(item.itemClass in e.byClass)) continue;
      const ok = e.on === 'Magic' ? r === 'Magic' : r === 'Rare';
      const dup = e.family !== 'abyssal_mark' && item.mods.some(m => m.family === e.family);
      const abyssBlock = e.id === 'essence-abyss' && item.desecration && (item.desecration.present || item.desecration.mark.length);
      const craftedBlock = e.id !== 'essence-abyss' && item.mods.filter(m => m.crafted).length >= Data.CRAFTED.limit;
      const range = e.byClass[item.itemClass];
      out.push({ id: e.id, name: e.name, icon: e.icon, allowed: !hard.length && ok && !dup && !abyssBlock && !craftedBlock,
        reason: hard.length ? hard[0].text : !ok ? _T('Требуется ') + e.on + '.' : craftedBlock ? _T('Уже есть Crafted-мод — лимит ') + Data.CRAFTED.limit + _T(' на предмет.') : abyssBlock ? _T('На предмете уже есть Desecrated-мод или Mark.') : dup ? _T('Группа ') + label(e.category) + _T(' уже на предмете.') :
          e.id === 'essence-abyss' ? _T('Удаляет случайный мод и добавляет Mark of the Abyssal Lord на сторону со свободным местом (не блокируется, если одна сторона заполнена).') :
          (e.on === 'Magic' ? _T('Magic → Rare + гарантированный ') : _T('Заменяет случайный мод на ')) + label(e.category) + ' (' + e.side + (range ? ', ' + range[0] + '–' + range[1] : '') + ').' });
    }
    const Emu = PCL.Emulator;
    for (const b of Data.bonesFor(item.itemClass, item.itemLevel)) {
      const chk = Emu ? Emu.desecrateCheck(item, { bone: b.id }) : { ok: false, reason: _T('Эмулятор не загружен.') };
      const hardOther = hard.filter(h => !['parse'].includes(h.code) || true);
      const full = cap.current >= (Data.capacityFor(item.itemClass, 'Rare') || { max: 6 }).max;
      out.push({ id: b.id, name: b.name, icon: b.icon, kind: 'bone', allowed: !hardOther.length && chk.ok,
        reason: hardOther.length ? hardOther[0].text : !chk.ok ? chk.reason : (full ? _T('Предмет заполнен: кость удалит СЛУЧАЙНЫЙ мод и добавит Desecrated той же стороны. ') : _T('Добавит Unrevealed Desecrated-мод. ')) + (b.minModLevel ? _T('Мин. уровень мода ') + b.minModLevel + '. ' : '') + _T('Затем — Reveal в Well of Souls.') });
    }
    for (const f of Data.forgeFor(item.itemClass)) {
      const chk = Emu ? Emu.forgeCheck(item, { material: f.id }) : { ok: false, reason: _T('Эмулятор не загружен.') };
      const what = f.kind === 'upgrade' ? _T('Upgrading Forgemark: после Reforging выбранный мод +1 Tier.') : f.kind === 'bloodmark' ? _T('Bloodmark вместо выбранного Suffix → Bloodforged Suffix (отдельный пул).') : (f.grade === 'perfect' ? 'Perfect' : f.grade === 'greater' ? 'Greater' : _T('Обычный')) + _T(' Forgemark вместо выбранного мода → случайный Fractured-мод') + (f.minModLevel ? _T(' уровня ≥ ') + f.minModLevel : '') + '.';
      out.push({ id: f.id, name: f.name, icon: f.icon, kind: 'forge', allowed: chk.ok, reason: chk.ok ? what + _T(' Можно выбрать: ') + chk.candidates.length + _T(' мод(ов).') : chk.reason });
    }
    if (item.forge && item.forge.pending) {
      const rc = Emu ? Emu.reforgeCheck(item) : { ok: false, reason: '' };
      out.push({ id: 'reforge', name: "Reforging — Varric's Reforging Bench", icon: null, kind: 'bench', allowed: rc.ok, reason: rc.ok ? _T('Маркеров: ') + item.forge.pending + _T('. Каждый тип обрабатывается отдельно.') : rc.reason });
    }
    if (item.desecration && item.desecration.unrevealed.length) {
      out.push({ id: 'reveal', name: 'Reveal at the Well of Souls', icon: null, kind: 'reveal', allowed: !item.errors.length, reason: _T('Unrevealed Desecrated-мод ждёт выбора: 3 варианта, выбрать один. Reveal доступен и на Corrupted (Craft of Exile, 2026-08-01).') });
    }
    if (item.desecration && item.desecration.revealed.length) {
      out.push({ id: 'omen-light', name: 'Omen of Light + Orb of Annulment', icon: Data.omen('omen-light').icon, kind: 'omen', allowed: !hard.length, reason: _T('Удалит только Desecrated-мод (') + item.desecration.revealed.length + _T(' на предмете). После этого предмет снова можно Desecrate.') });
    }
    return out;
  }

  // ------------------------------------------------------------------ public
  /**
   * 7.1.0: Catalysts + Omen of Catalysing Exaltation on rings and amulets. Every option is played out as a WHOLE plan (what is
   * left for the next Orb and for the bone counts too) and judged by one number: (cost of the plan + price of the item) ÷ expected
   * number of wanted mods. Item price unknown → a steered plan is taken only when it costs almost the same, otherwise it is
   * shown as an option with the item price from which it pays off. Never without prices, never in the Safe plan.
   */
  const STAKE_HIGH = 10; // Divine: what High Investment assumes when the item price is not known
  function planEconomy(p, prices) {
    let cost = 0, hits = 0; const unpriced = {}; // the same unpriced item in both plans changes nothing between them
    for (const x of p.steps) { if (x.optional) continue; if (x.est) hits += x.est.hits; for (const c of x.components || []) { if (c.type === 'place' || !c.qty) continue; const v = prices[c.id]; if (typeof v === 'number') cost += v * c.qty; else unpriced[c.id] = (unpriced[c.id] || 0) + c.qty; } }
    return { cost, hits, unpriced };
  }
  function steerRoute(item, ax, strategy, base, abyss) {
    const CT = PCL.Catalyst, op = ax.optimizer, opts0 = base.steps.steerOptions; delete base.steps.steerOptions;
    if (!CT || !opts0 || !opts0.length || !op || op.mode !== 'auto' || !op.prices) return base;
    const known = typeof op.stake === 'number' && op.stake > 0, v = Math.max(known ? op.stake : 0, strategy === 'high' && op.prices.divine ? op.prices.divine * STAKE_HIGH : 0) || null;
    const e0 = planEconomy(base, op.prices), comparable = (a, b) => Object.keys(a).every(k => a[k] <= (b[k] || 0));
    const popts = pk => ({ abyss: abyss || undefined, steer: pk }), score = e => (e.cost + v) / Math.max(1e-9, e.hits);
    // the exalt step without / with the Catalysts, kept so that both chances are counted by the same rule (Profit.checkpoint)
    const brief = x => x && { kind: x.kind, random: true, side: x.side, sides: x.sides, sideRandom: x.sideRandom, forcedSide: x.forcedSide, adds: x.adds, odds: x.odds, minLevel: x.minLevel, components: x.components, steer: x.steer && x.steer.use ? { use: true, tags: x.steer.tags, mult: x.steer.mult } : null }, nth = (p, i) => p.steps.filter(z => z.kind === 'exalt')[i];
    let cur = { plan: base, e: e0, picks: [], opts: opts0 }, hint = null, tried = 0;
    for (let i = 0; i < 2; i++) { // at most two steered Orbs in one plan: each one needs its own full quality
      const st = cur.opts[i]; if (!st) break;
      const list = CT.shortlist(st); if (v && st.base.adds === 2) list.push({ single: true });
      const rows = [];
      for (const x of list) {
        const pk = cur.picks.slice(); pk[i] = x; const p = plan(item, ax, strategy, popts(pk)), o = p.steps.steerOptions, e = planEconomy(p, op.prices); delete p.steps.steerOptions; tried += 1;
        if (e.hits > 0 && comparable(e.unpriced, cur.e.unpriced)) rows.push({ plan: p, e, picks: pk, opts: o, x, paysFrom: e.hits > cur.e.hits * 1.001 ? Math.max(0, (e.cost * cur.e.hits - cur.e.cost * e.hits) / (e.hits - cur.e.hits)) : null });
      }
      const win = v ? rows.filter(r => score(r.e) < score(cur.e) * 0.95).sort((a, b) => score(a.e) - score(b.e))[0]
        : rows.filter(r => r.x.catalyst && r.e.hits >= cur.e.hits * 1.2 && (r.e.cost - cur.e.cost <= BLIND_ORB_MAX || r.paysFrom <= 1)).sort((a, b) => b.e.hits - a.e.hits)[0];
      if (win) { const from = cur; cur = win; if (win.x.catalyst) { const s = nth(win.plan, i); if (s && s.steer) Object.assign(s.steer, { other: brief(nth(from.plan, i)), paysFrom: win.paysFrom, plan: win.e, planFrom: from.e }); } else if (i === 0) cur.opts[0] = null; continue; }
      if (i === 0) hint = rows.filter(r => r.x.catalyst && r.paysFrom !== null && r.e.hits >= cur.e.hits * 1.15).sort((a, b) => a.paysFrom - b.paysFrom)[0] || null;
    }
    const ex = cur.plan.steps.find(z => z.kind === 'exalt');
    // 7.6.0: a dearer item may also carry the Collarbone, and then the Catalysts are not the next thing to buy: the hint is shown only if the
    // plan for an item of that price really takes them
    if (hint && strategy === 'optimal' && !op.probe && !optimalRoute(item, Object.assign({}, ax, { optimizer: Object.assign({}, op, { stake: hint.paysFrom * 1.6 + 5, probe: true }) })).steps.some(z => z.steer && z.steer.use)) hint = null;
    if (hint && ex && !ex.steer) ex.steer = Object.assign({ use: false, other: brief(nth(hint.plan, 0)), from: opts0[0].base.chance, fromCost: opts0[0].base.cost, paysFrom: hint.paysFrom, plan: hint.e, planFrom: e0 }, hint.x);
    cur.plan.steering = { tried, cost: cur.e.cost, hits: cur.e.hits, stake: v, used: cur.plan.steps.some(z => z.steer && z.steer.use) };
    return cur.plan;
  }

  /**
   * Optimal Craft = the best of several COMPLETE sequences: ordinary Orbs / Essences / Omens, and the same with an Abyss
   * step (Bone + Reveal, a choice of 3) where the item and the target pool allow it. Abyss is analysed for every
   * compatible item and used only when it wins the comparison; otherwise the reason is recorded.
   */
  function optimalRoute(item, ax) {
    const ctx = { itemClass: item.itemClass, item, pool: ax.pool, profile: ax.profile, target: ax.target, ilvl: item.itemLevel, optimizer: ax.optimizer || { mode: 'resource', prices: null } };
    const st0 = initialState(item, ax);
    const abyss = abyssAnalysis(ctx, st0);
    const variants = [{ id: 'ordinary', abyss: 'none' }];
    if (abyss.compatible && !['class', 'ilvl', 'corrupted'].some(r => abyss.reasons.includes(r))) variants.push({ id: 'abyss_side', abyss: 'auto' }, { id: 'abyss_last', abyss: 'last' });
    const prices = ctx.optimizer && ctx.optimizer.prices;
    const routes = [];
    const seen = new Set();
    for (const v of variants) {
      const p = plan(item, ax, 'optimal', { abyss: v.abyss });
      const sig = JSON.stringify(p.steps.map(x => [x.kind, x.side, (x.components || []).map(c => c.id)]));
      if (seen.has(sig)) continue; // same sequence as an earlier variant: Abyss was never applicable on this route
      seen.add(sig);
      routes.push({ id: v.id, plan: p, metrics: routeMetrics(p, prices) });
    }
    routes.sort(compareRoutes);
    const best = routes[0];
    const abyssRoute = routes.find(r => r.metrics.usesAbyss);
    const ordinary = routes.find(r => r.id === 'ordinary');
    let decision;
    if (best.metrics.usesAbyss) decision = { used: true, code: 'better_control' };
    else if (abyssRoute) {
      const x = abyssRoute.metrics, y = best.metrics;
      decision = { used: false, code: x.keepRisk > y.keepRisk ? 'keep_risk' : x.sideBlock && !y.sideBlock ? 'side_block' : x.plannedTargets < y.plannedTargets || (!x.reachesFull && y.reachesFull) ? 'fewer_targets'
        : x.blindAdds > y.blindAdds ? 'blind' : x.cost !== null && y.cost !== null && x.cost > y.cost ? 'cost' : 'no_advantage' };
    } else decision = { used: false, code: abyss.status === 'rejected' ? abyss.reasons[abyss.reasons.length - 1] : abyss.reasons.includes('after_regal') ? 'after_regal' : 'not_applicable' };
    const out = steerRoute(item, ax, 'optimal', best.plan, (variants.find(v => v.id === best.id) || {}).abyss);
    if (out !== best.plan) { best.plan = out; best.metrics = routeMetrics(out, prices); }
    out.routes = routes.map((r, i) => ({ id: r.id, chosen: i === 0, metrics: r.metrics, steps: r.plan.steps.filter(x => !x.optional).map(x => ({ kind: x.kind, components: (x.components || []).map(c => c.id) })) }));
    out.alternative = routes[1] ? { id: routes[1].id, plan: routes[1].plan, metrics: routes[1].metrics } : null;
    out.abyss = Object.assign({}, abyss, { decision, ordinaryMetrics: ordinary ? ordinary.metrics : null });
    return out;
  }

  function evaluate(item, opts = {}) {
    const ax = assess(item, opts);
    const blocked = blockers(item, ax.profile);
    const hard = blocked.filter(b => !b.soft);
    const comp_ = completion(item, ax, blocked);
    let strategies = null, recommended = null;
    if (item.flags.corrupted && item.desecration && item.desecration.unrevealed.length && !item.errors.length) {
      const u = item.mods.find(m => m.unrevealed);
      const st = { kind: 'reveal', n: 1, components: [{ type: 'place', id: 'well-of-souls', name: 'Well of Souls', icon: null, qty: 0 }], side: u.side, choice: true, wanted: [], odds: null, minLevel: 0, corrupted: true,
        before: { rarity: item.rarity, count: item.counts.explicit, max: item.counts.max, prefixes: item.counts.prefixes, suffixes: item.counts.suffixes, maxPrefixes: item.counts.maxPrefixes, maxSuffixes: item.counts.maxSuffixes, unknown: 0, planned: [] } };
      st.after = st.before;
      const only = { strategy: 'optimal', steps: [st], final: st.after, reachesFull: false, totals: [], notes: ['corrupted-reveal'], plannedTargets: 0, randomSteps: 1, removalSteps: 0, usesAbyss: true };
      return Object.assign(base(), { strategies: { safe: only, optimal: only, high: only }, recommended: 'optimal', canPlan: true, revealOnly: true });
    }
    const canPlan = !hard.length && !blocked.some(b => b.code === 'ambiguous') && ['Normal', 'Magic', 'Rare'].includes(item.rarity) && ax.profile;
    if (canPlan) {
      strategies = { safe: plan(item, ax, 'safe'), optimal: optimalRoute(item, ax), high: steerRoute(item, ax, 'high', plan(item, ax, 'high'), null) };
      recommended = strategies.optimal.reachesFull || !strategies.safe.reachesFull ? 'optimal' : 'safe';
      for (const st of new Set(Object.values(strategies))) { catalystStep(item, ax, st); runeStep(item, st, ax); }
    }
    const auto = recommended;
    if (strategies && opts.strategy && strategies[opts.strategy]) recommended = opts.strategy;
    const res = Object.assign(base(), { strategies, recommended, autoRecommended: auto, canPlan: !!canPlan });
    // Recipe Validation Engine (v3.3): every strategy gets checks A–F and a route class; a REJECTED / BLOCKED
    // recommendation is replaced by the best valid one; no plan → the exact reason, never a generic message.
    const V = PCL.Validator;
    if (V) {
      if (strategies) {
        for (const k of Object.keys(strategies)) strategies[k].validation = V.validate(res, k);
        const bad = c => c === 'REJECTED' || c === 'BLOCKED';
        if (!opts.strategy && bad(strategies[res.recommended].validation.routeClass)) {
          const alt = ['optimal', 'safe', 'high'].filter(k => !bad(strategies[k].validation.routeClass)).sort((a, b) => V.CLASSES.indexOf(strategies[a].validation.routeClass) - V.CLASSES.indexOf(strategies[b].validation.routeClass))[0];
          if (alt) { res.recommended = alt; res.autoRecommended = alt; res.switchedByValidation = true; }
        }
      } else res.noRoute = V.noRoute(res);
      res.perfectEssences = V.perfectEssences(item);
    }
    res.selfServe = selfServe(item, ax, strategies && strategies[res.recommended]);
    return res;
    function base() { return {
      item, profile: ax.profile, pool: ax.pool, capacity: ax.capacity, target: ax.target, mods: ax.mods, ilvlNotes: ax.ilvlNotes, quality: ax.quality, purpose: ax.purpose, build: ax.build, fillAll: ax.fillAll, goal: ax.goal, optimizer: ax.optimizer, itemValueDivine: ax.itemValueDivine, expensive: isExpensive(ax.itemValueDivine),
      blocked, completion: comp_,
      eligibility: eligibility(item, ax, blocked),
      probability: { status: 'unknown', reason: ax.pool && !ax.pool.weightsAvailable ? ax.pool.weightsNote : _T('Пул модификаторов для этой базы не загружен.') },
      dataStatus: { pool: ax.pool ? 'verified' : 'missing', weights: 'unavailable', version: Data.GAME_VERSION }
    }; }
  }

  /**
   * Optional FINAL Catalyst step (Rings / Amulets / Jewels only): after the last modifier-adding step, the Catalyst type
   * whose client tags match the most KEEP / core / target mods. Never on Belts or other classes, never without a match,
   * never before a later Exalted Orb with Catalysing Exaltation (that Omen would consume the quality).
   */
  function catalystStep(item, ax, strat) {
    const C = PCL.Catalyst; if (!C || !strat || strat.steps.some(x => x.kind === 'catalyst')) return;
    const keep = ax.mods.filter(a => a.verdict === 'core' || a.verdict === 'target' || (ax.quality || []).some(q => q.index === a.index && (q.rec === 'KEEP' || q.locked))).map(a => a.index);
    // this step goes last, so an Exalted Orb steered by the plan itself is already behind it: its quality is gone, a new one is applied
    const laterCatalysing = false;
    const weights = {}; for (const a of ax.mods) weights[a.index] = a.weight || 0;
    const sg = C.strategy(item, { keep, weights, finished: true, laterCatalysing });
    strat.catalyst = { action: sg.action, code: sg.code || null, best: sg.best ? sg.best.id : null };
    if (sg.action !== 'apply_final') return;
    // 7.1.0: the type whose numbers really grow, with the number of Catalysts and their price; a much cheaper type is named next to it
    const prices = ax.optimizer && ax.optimizer.prices, rarity = 'Rare', used = strat.steps.some(x => x.steer && x.steer.use);
    const list = C.finals(used ? Object.assign({}, item, { rarity, quality: 0, qualityType: null }) : Object.assign({}, item, { rarity }), { keep, weights, prices }), best = list[0];
    if (!best) { strat.catalyst = { action: 'skip', code: 'no_gain', best: null }; return; }
    const units = best.units, stake = ax.optimizer && ax.optimizer.stake, cheaper = list.find(x => x !== best && x.cost !== null && best.cost !== null && x.score >= best.score * 0.4 && x.cost * 3 <= best.cost) || null;
    // the quality must not cost more than the ring itself: the cheaper type, or none
    if (typeof stake === 'number' && best.cost !== null && best.cost > stake) { if (cheaper && cheaper.cost <= stake) return addFinal(cheaper, cheaper.units, null); strat.catalyst = { action: 'skip', code: 'too_dear', best: best.id, cost: best.cost }; return; }
    addFinal(best, units, cheaper);
    function addFinal(best, units, cheaper) {
    strat.catalyst.best = best.id;
    const cat = PCL.Knowledge.catalyst(best.id);
    const pv = C.preview(item, cat.id);
    strat.steps.push({ kind: 'catalyst', optional: true, final: true, n: strat.steps.length + 1, catalyst: cat.id, tags: cat.tags, matched: best.matched, preview: pv.ok ? pv.rows : [], units, cheaper: cheaper && { id: cheaper.id, name: cheaper.name, units: cheaper.units, cost: cheaper.cost, matched: cheaper.matched },
      maxQuality: pv.ok ? pv.quality.value : 20, replaces: item.qualityType && C.currentType(item) !== cat.typeKey && !used ? item.qualityType : null, evidence: sg.status, perUse: C.PER_USE[rarity], deterministic: true,
      components: [{ type: 'catalyst', id: cat.id, name: cat.name, icon: cat.icon, qty: units }], before: strat.final, after: strat.final });
    }
  }

  /**
   * FINAL socket step (5.3.0, user rule): armour, martial weapons, wands and staves end with Artificer's Orb (only when the
   * item has no socket) + Greater Iron Rune. A socket that Astrid's Creativity takes in this plan is not free; when the plan
   * itself had to add that socket, the rune needs one more Artificer's Orb (the base must allow a second socket — the
   * imported data has no per-base socket limit, so the step says so). Filled sockets / corrupted items → no step.
   */
  /**
   * Which rune for the final socket (5.6.0): from the imported socketable effects (augments.json) when present, else the
   * built-in Greater Iron Rune. Default = Greater Iron Rune (the user's pricing rule); the build / purpose moves it:
   *   armour — Iron; Life purpose keeps Iron but lists Body first among alternatives;
   *   martial weapon — Iron for physical / auto; attack_ele → the rune of the item's (or build's) element; minion → Leadership;
   *   wand / staff — Iron (spell damage); element runes, Vision, Mind as alternatives.
   * Tier: Greater when the family has it; the Perfect one is offered as a stronger, dearer alternative.
   */
  function chooseRune(item, build, purpose) {
    const cls = Data.normalizeClass(item.itemClass);
    const list = typeof Data.socketablesFor === 'function' ? Data.socketablesFor(cls).filter(x => x.type === 'Rune' && x.text.length) : [];
    if (!list.length) return null;
    const fam = (name, tier) => list.find(x => x.family === name && x.tier === (tier || 3)) || list.find(x => x.family === name);
    const elemOf = t => ({ Fire: 'Desert Rune', Cold: 'Glacial Rune', Lightning: 'Storm Rune' })[t];
    const types = []; for (const m of item.mods || []) for (const t of ['Physical', 'Fire', 'Cold', 'Lightning']) if ((m.lines || [m.text]).join(' ').includes(t + ' Damage') && !types.includes(t)) types.push(t);
    const g = Data.RUNE_FINISH.groupFor(cls); const key = g ? g.key : 'armour';
    let pick = 'Iron Rune', alts = [];
    if (key === 'armour') alts = purpose === 'life' || purpose === 'hybrid' || purpose === 'regen' ? ['Body Rune', 'Rebirth Rune', 'Desert Rune', 'Glacial Rune', 'Storm Rune'] : purpose === 'mana' || build === 'caster' ? ['Mind Rune', 'Body Rune', 'Desert Rune', 'Glacial Rune'] : ['Body Rune', 'Desert Rune', 'Glacial Rune', 'Storm Rune'];
    if (key === 'martial') {
      const ele = types.find(t => t !== 'Physical');
      if (build === 'attack_ele') pick = elemOf(ele || 'Fire') || pick; // auto / physical keep the user's rule: Iron
      if (build === 'minion' && fam('Rune of Leadership')) pick = 'Rune of Leadership';
      alts = ['Iron Rune', 'Tempered Rune', 'Desert Rune', 'Glacial Rune', 'Storm Rune', 'Body Rune'];
    }
    if (key === 'caster') alts = ['Desert Rune', 'Glacial Rune', 'Storm Rune', 'Vision Rune', 'Mind Rune'];
    const chosen = fam(pick) || fam('Iron Rune'); if (!chosen) return null;
    const perfect = list.find(x => x.family === chosen.family && x.tier === 4);
    const others = alts.filter(n => n !== chosen.family).map(n => fam(n)).filter(Boolean);
    return { chosen, alternatives: (perfect ? [perfect] : []).concat(others).slice(0, 5) };
  }

  /**
   * FINAL socket step (5.3.0, user rule): armour, martial weapons, wands and staves end with Artificer's Orb (only when the
   * item has no socket) + a rune (chooseRune). A socket that Astrid's Creativity takes in this plan is not free; when the
   * plan itself had to add that socket, only the remaining ones get a rune. 6.2.0: the step fills EVERY socket the class allows
   * (RUNE_FINISH.limit: two on body armours and two-handed weapons, one elsewhere). Filled sockets / corrupted items → no step.
   */
  function runeStep(item, strat, ax) {
    const R = Data.RUNE_FINISH; if (!R || !strat || strat.steps.some(x => x.kind === 'rune')) return;
    if (item.flags && item.flags.corrupted) return;
    const g = R.groupFor(Data.normalizeClass(item.itemClass)); if (!g) return;
    const cls = Data.normalizeClass(item.itemClass), sk = R.sockets(item);
    const astrid = strat.steps.filter(x => x.kind === 'astrid').length;
    const added = strat.steps.filter(x => x.kind === 'astrid' && x.needsSocket).length;
    // every socket the item can have: its own ones, or the class limit when it has fewer (6.2.0: was always one)
    const cap = Math.max(sk.total, R.limit(cls)), runes = cap - sk.filled - astrid, orbs = Math.max(0, cap - sk.total - added);
    if (runes <= 0) return; // all sockets are taken: nothing to add
    const needsSocket = orbs > 0;
    const pick = chooseRune(item, ax && ax.build, ax && ax.purpose);
    const rune = pick ? { id: pick.chosen.id, name: pick.chosen.name, requiredLevel: pick.chosen.requiredLevel } : R.rune;
    const effect = pick ? pick.chosen.text.join(' · ') : g.effect;
    const many = (c, n) => Object.assign(c, { qty: n });
    const comps = []; if (needsSocket) comps.push(many(comp('currency', R.artificer), orbs)); comps.push(many(comp('currency', rune.id), runes));
    strat.steps.push({ kind: 'rune', optional: true, finishing: true, final: true, n: strat.steps.length + 1, components: comps, needsSocket, orbs, runes, sockets: cap, extraSocket: false, astridSocket: astrid > 0,
      group: g.key, effect, rune, alternatives: pick ? pick.alternatives.map(a => ({ id: a.id, name: a.name, text: a.text.join(' · '), icon: a.icon })) : [], fromData: !!pick,
      deterministic: true, before: strat.final, after: strat.final });
  }

  /**
   * "All mods are decent" hint: the app does not remove good mods on its own. When the recommended plan has no
   * mandatory step left (or the item is full) and some mods are only CONDITIONAL, it tells the player how to swap a mod
   * THEY don't want: a Forgemark material (the player chooses the modifier) → Varric's Reforging Bench → a random
   * Fractured modifier of the same side; and which KEEP mods an Upgrading Forgemark could raise by one tier.
   */
  function selfServe(item, ax, plan) {
    if (item.rarity !== 'Rare' || (item.flags && item.flags.corrupted) || !ax.capacity) return null;
    const mandatory = plan ? plan.steps.filter(x => !x.optional).length : 0;
    const full = ax.capacity.maxPrefixes !== null && ax.capacity.prefixes >= ax.capacity.maxPrefixes && ax.capacity.suffixes >= ax.capacity.maxSuffixes;
    if (mandatory && !full) return null;
    const mods = item.mods;
    const cond = (ax.quality || []).filter(q => q.rec === 'CONDITIONAL' && !mods[q.index].fractured && !q.locked).map(q => q.index);
    const replace = (ax.quality || []).filter(q => q.rec === 'REPLACE').length;
    if (replace) return null;
    const forge = Data.forgeFor(item.itemClass, item.itemLevel); // Upgrading materials up to item level 35, basic ones up to 64
    // 1.0: no Forgemark once the item has a Fractured modifier (incl. after its single Reforging)
    const canMark = !mods.some(m => m.fractured) && !item.reforged;
    const marks = canMark ? forge.filter(f => f.kind === 'forgemark').map(f => ({ id: f.id, name: f.name, icon: f.icon, grade: f.grade })) : [];
    const upg = canMark ? forge.filter(f => f.kind === 'upgrade').map(f => ({ id: f.id, name: f.name + (f.formerName ? ' / ' + f.formerName : ''), icon: f.icon })) : [];
    const pending = mods.some(m => m.marker);
    const upgradable = ax.mods.filter(a => a.tierGap > 0 && !mods[a.index].fractured && (ax.quality || []).some(q => q.index === a.index && q.rec === 'KEEP')).map(a => ({ index: a.index, tier: a.tier, best: a.bestTierAtIlvl }));
    if ((!cond.length || !marks.length) && (!upgradable.length || !upg.length)) return null;
    return { conditional: marks.length ? cond : [], marks, upgrades: upg, upgradable: upg.length ? upgradable : [], station: 'conquerors_reforging_bench', full, pending };
  }

  /** A mod the planner may remove: the Quality Analyzer says REPLACE (or the user did); never fractured / locked / markers. */
  function isVictim(m) {
    if (!m.existing || m.fractured || m.unrevealed || m.marker || m.locked) return false;
    // The Quality Analyzer is the single authority (it already applies user overrides, the tier floor and data legality);
    // the profile verdict 'bad' alone (weight 0) used to bypass it and remove strong-tier mods.
    if (m.replaceable !== undefined) return m.replaceable;
    return !m.protected && (m.verdict === 'bad' || m.verdict === 'low' || m.verdict === 'filler' || m.weight < TARGET_MIN);
  }

  function summarizeSearch(sr) {
    return { best: sr.best ? sr.best.id : null, mode: sr.mode, costNote: sr.costNote, grade: sr.grade, needTotal: sr.needTotal, basis: sr.basis,
      rows: sr.ranked.map(r => ({ id: r.id, label: r.label, feasible: r.feasible, redundant: r.redundant, guaranteedSides: r.guaranteedSides, sameSideRisk: !!r.sameSideRisk, patterns: r.patterns || [], inferred: r.inferred, adds: r.adds,
        omens: r.resources.nOmens, orbs: r.resources.nOrbs, total: r.resources.total, ops: r.resources.ops, issues: r.issues, cost: r.cost,
        pAllUseful: r.model ? r.model.pAllUseful : null, expectedUseful: r.model ? r.model.expectedUseful : null, pSpoil: r.model ? r.model.pSpoil : null })) };
  }

  const Engine = { EXPENSIVE_DIVINE, evaluate, runeStep, chooseRune, qualityGate, goalCheck, exaltBranches, replacementOptions, orbChoice, abyssAnalysis, abyssPicks, familyValue, ABYSS_VALUE, routeMetrics, compareRoutes, desecratedFamilies, _plan: plan, _assess: assess, familiesFor, bestTier, TARGET_MIN };
  PCL.Engine = Engine;
  if (typeof module !== 'undefined' && module.exports) module.exports = Engine;
})(typeof globalThis !== 'undefined' ? globalThis : this);
