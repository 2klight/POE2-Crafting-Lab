/* PoE2 Crafting Lab — EMULATOR
 * Applies a game operation to the SAME normalized item model the parser produces, and returns a new item.
 * Randomness: verified PoE2 spawn weights do not exist, so random picks use the explicit
 * WEIGHT_MODEL (community mod weights, 7.1.0). Every result produced this way is flagged `model:true`.
 * Operations without a confirmed rule return {ok:false, noHandler:true} — never an approximation.
 */
(function (root) {
  'use strict';
  const _T = s => (globalThis.PCL && globalThis.PCL.I18N ? globalThis.PCL.I18N.T(s) : s);
  const PCL = root.PCL = root.PCL || {};
  const Data = PCL.Data || (typeof require !== 'undefined' ? require('./data.js') : null);
  const Parser = PCL.Parser || (typeof require !== 'undefined' ? require('./parser.js') : null);
  const Cat = () => PCL.Catalyst || (typeof require !== 'undefined' ? require('./catalyst.js') : null);

  // ------------------------------------------------------------------ RNG (seedable, for reproducible simulations)
  function rng(seed) {
    let a = (seed === undefined ? (Math.random() * 2 ** 32) : seed) >>> 0;
    return function () { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  const pick = (arr, r) => arr[Math.floor(r() * arr.length)];
  /** 7.1.0: a random modifier is drawn by the community weights the plan shows its chances with (Odds; unknown family → the middle of its range). */
  const pickW = (arr, r) => { let t = 0; for (const c of arr) t += c.weight; let x = r() * t; for (const c of arr) { x -= c.weight; if (x < 0) return c; } return arr[arr.length - 1]; };
  const Odds = () => PCL.Odds || (typeof require !== 'undefined' ? require('./odds.js') : null);

  // ------------------------------------------------------------------ model helpers
  function clone(item) {
    const c = Object.assign({}, item);
    c.mods = item.mods.map(m => Object.assign({}, m, { lines: m.lines.slice(), values: m.values.slice(), issues: (m.issues || []).slice() }));
    c.flags = Object.assign({}, item.flags);
    c.implicits = item.implicits.slice(); c.runeMods = item.runeMods.slice(); c.enchants = item.enchants.slice();
    c.parseErrors = []; c.parseWarnings = (item.parseWarnings || []).filter(w => !(globalThis.PCL.I18N ? globalThis.PCL.I18N.re('Item Level не найден: проверка тиров по уровню невозможна.') : /Item Level не найден/).test(w));
    c.format = 'emulated'; c.virtual = true; c.ambiguity = null;
    return c;
  }
  function done(item) { return Parser.finalize(item); }
  const capOf = (item, rarity) => Data.capacityFor(item.itemClass, rarity || item.rarity);
  const sideCount = (item, side) => item.mods.filter(m => m.side === side).length;
  const freeOn = (item, side, rarity) => { const c = capOf(item, rarity); return c ? (side === 'Prefix' ? c.maxPrefixes : c.maxSuffixes) - sideCount(item, side) : 0; };
  const fmt = v => (Number.isInteger(v) ? String(v) : v.toFixed(1));

  function rollValue(range, r) {
    const [lo, hi] = range;
    if (Number.isInteger(lo) && Number.isInteger(hi)) return lo + Math.floor(r() * (hi - lo + 1));
    return Math.round((lo + r() * (hi - lo)) * 10) / 10;
  }

  function makeMod(family, tier, r, extra = {}) {
    const values = tier.ranges.map(rg => rollValue(rg, r));
    let vi = 0; // values fill every '#' in order across lines ("Adds # to # Damage" takes two)
    const lines = (family.text || ['#']).map(tpl => tpl.replace(/#/g, () => fmt(values[vi++] !== undefined ? values[vi - 1] : 0)));
    const r0 = tier.ranges[0];
    return Object.assign({
      index: -1, lines, text: lines.join(' / '), side: family.side, sideConfidence: 'verified', family: family.id, category: family.category, group: family.group,
      tier: tier.tier, tierConfidence: 'verified', affixName: tier.name, modLevel: tier.ilvl, values, ranges: tier.ranges,
      rollQuality: r0 && r0[1] > r0[0] ? (values[0] - r0[0]) / (r0[1] - r0[0]) : 1, fractured: false, desecrated: false, crafted: false, unrevealed: false,
      source: 'emulated', issues: [], metaTags: [], model: true
    }, extra);
  }

  /** Eligible (family, tier) candidates under the weight model. */
  function candidates(item, opts = {}) {
    const pool = item.pool;
    if (!pool) return null;
    const exclude = new Set(item.mods.map(m => m.group).filter(Boolean));
    const out = [], O = Odds(), cls = Data.normalizeClass(item.itemClass);
    for (const f of opts.families || pool.families) {
      if (opts.side && f.side !== opts.side) continue;
      if (opts.sides && !opts.sides.includes(f.side)) continue;
      if (exclude.has(f.group)) continue;
      const k = O ? O.boosted(f, opts.boost) : 1;
      for (let i = 0; i < f.tiers.length; i++) {
        const t = f.tiers[i];
        if (item.itemLevel && t.ilvl > item.itemLevel) continue;
        if (opts.minLevel && t.ilvl < opts.minLevel) continue;
        const w = O && !opts.equal ? O.weight(f, i, cls) : [1, 1];
        out.push({ family: f, tier: t, weight: (w[0] + w[1]) / 2 * k });
      }
    }
    return out;
  }
  function addRandom(item, r, opts) {
    const sides = ['Prefix', 'Suffix'].filter(s => freeOn(item, s, opts.rarity) > 0 && (!opts.side || opts.side === s));
    if (!sides.length) return { ok: false, reason: opts.side ? _T('Нет свободного ') + opts.side + '.' : _T('Нет свободного слота.') };
    const cands = candidates(item, { sides, minLevel: opts.minLevel, boost: opts.boost });
    if (cands === null) return { ok: false, noHandler: true, reason: _T('Пул модификаторов для этой базы не загружен — случайный исход нельзя смоделировать без выдумывания модов.') };
    if (!cands.length) return { ok: false, reason: _T('Нет допустимых модов для добавления (iLvl/уровень мода/группы).') };
    const c = pickW(cands, r);
    const mod = makeMod(c.family, c.tier, r);
    item.mods.push(mod);
    return { ok: true, mod };
  }
  function removeRandom(item, r, filter) {
    const pool = item.mods.filter(m => !m.fractured && filter(m));
    if (!pool.length) return { ok: false, reason: _T('Нет модификатора, который можно удалить.') };
    const victim = pick(pool, r);
    item.mods.splice(item.mods.indexOf(victim), 1);
    return { ok: true, mod: victim, poolSize: pool.length };
  }

  // ------------------------------------------------------------------ checks shared by every op
  function locked(item) {
    if (item.flags.corrupted) return _T('Corrupted: предмет нельзя модифицировать.');
    if (item.flags.mirrored) return _T('Mirrored: предмет нельзя модифицировать.');
    if (item.flags.unidentified) return _T('Не идентифицирован.');
    if (item.rarity === 'Unique') return _T('Unique не поддерживается.');
    if (item.errors && item.errors.length) return _T('Есть ошибки разбора: ') + item.errors[0];
    return null;
  }

  // ------------------------------------------------------------------ operations
  const OPS = {};
  /** Minimum Modifier Level of a Greater / Perfect version from the game data (fallbacks = values of the built-in data). */
  const gradeLevel = (base, grade, perfect, greater) => {
    if (!grade) return 0;
    const ids = (Data.ORB_TIERS || {})[base] || [];
    const rec = Data.currency(ids[grade === 'perfect' ? 2 : 1]);
    return rec && typeof rec.minModLevel === 'number' ? rec.minModLevel : grade === 'perfect' ? perfect : greater;
  };
  const sideOmen = (omens, map) => { for (const [id, side] of Object.entries(map)) if (omens.includes(id)) return side; return null; };

  OPS.transmute = (item, p, r) => {
    if (item.rarity !== 'Normal') return { ok: false, reason: _T('Transmutation — только Normal.') };
    const n = clone(item); n.rarity = 'Magic';
    const minLevel = gradeLevel('transmute', p.grade, 70, 44);
    const a = addRandom(n, r, { rarity: 'Magic', minLevel }); if (!a.ok) return a;
    return { ok: true, item: done(n), added: [a.mod], used: [p.grade ? p.grade + '-transmute' : 'transmute'] };
  };
  OPS.augment = (item, p, r) => {
    if (item.rarity !== 'Magic') return { ok: false, reason: _T('Augmentation — только Magic.') };
    if (item.mods.length >= 2) return { ok: false, reason: _T('Magic уже 2/2.') };
    const minLevel = gradeLevel('augment', p.grade, 70, 44); // Greater/Perfect floors (game data; fallback Craftman 1.0)
    const n = clone(item); const a = addRandom(n, r, { minLevel }); if (!a.ok) return a;
    return { ok: true, item: done(n), added: [a.mod], used: [p.grade ? p.grade + '-augment' : 'augment'] };
  };
  OPS.regal = (item, p, r) => {
    if (item.rarity !== 'Magic') return { ok: false, reason: _T('Regal — только Magic.') };
    const omens = p.omens || [];
    const side = sideOmen(omens, { 'omen-sinistral-coronation': 'Prefix', 'omen-dextral-coronation': 'Suffix' });
    const minLevel = gradeLevel('regal', p.grade, 50, 35);
    const n = clone(item); n.rarity = 'Rare';
    const a = addRandom(n, r, { side, minLevel }); if (!a.ok) return a;
    return { ok: true, item: done(n), added: [a.mod], used: [p.grade ? p.grade + '-regal' : 'regal', ...omens] };
  };
  OPS.alchemy = (item, p, r) => {
    if (item.rarity !== 'Normal') return { ok: false, reason: _T('Alchemy — только Normal.') };
    const n = clone(item); n.rarity = 'Rare'; const added = [];
    for (let i = 0; i < 4; i++) { const a = addRandom(n, r, {}); if (!a.ok) return a; added.push(a.mod); }
    return { ok: true, item: done(n), added, used: ['alchemy'] };
  };
  OPS.exalt = (item, p, r) => {
    if (item.rarity !== 'Rare') return { ok: false, reason: _T('Exalted — только Rare.') };
    const omens = p.omens || [];
    const side = sideOmen(omens, { 'omen-sinistral-exaltation': 'Prefix', 'omen-dextral-exaltation': 'Suffix' });
    const times = omens.includes('omen-greater-exaltation') ? 2 : 1;
    const minLevel = gradeLevel('exalted', p.grade, 50, 35);
    if (times === 2) {
      const slots = ['Prefix', 'Suffix'].filter(s => !side || s === side).reduce((t, s) => t + freeOn(item, s, 'Rare'), 0);
      if (slots < 2) return { ok: false, undocumented: true, reason: _T('Omen of Greater Exaltation: нужно два допустимых свободных слота') + (side ? ' (' + side + ')' : '') + _T('. Что происходит при одном слоте, источники не описывают — действие не моделируется.') };
    }
    // Omen of Catalysing Exaltation: consumes ALL catalyst quality (VERIFIED_DATA); the chance boost is the community
    // formula of Catalyst.multiplier() on the matching modifiers — the result is flagged as an estimate.
    let catalysing = null, boost = null;
    if (omens.includes('omen-catalysing-exaltation')) {
      const v = Cat() ? Cat().validateExaltOmens(item, omens) : { status: 'REJECTED', notes: ['catalyst engine missing'] };
      if (v.status === 'REJECTED') return { ok: false, code: v.code, reason: _T('Omen of Catalysing Exaltation: на предмете нет качества Catalyst.') };
      catalysing = { type: v.consumes.type, consumed: v.consumes.quality, status: v.status, multiplier: Cat().multiplier(v.consumes.quality), notes: v.notes };
      const cc = PCL.Knowledge.CATALYSTS.find(x => x.typeKey === Cat().currentType(item)); if (cc) boost = { tags: cc.tags, mult: catalysing.multiplier };
    }
    const n = clone(item); const added = [];
    for (let i = 0; i < times; i++) { const a = addRandom(n, r, { side, minLevel, boost }); if (!a.ok) { if (!added.length) return a; break; } added.push(a.mod); }
    if (catalysing) { n.quality = 0; n.qualityType = null; }
    return { ok: true, item: done(n), added, used: [p.grade ? p.grade + '-exalted' : 'exalted', ...omens], catalysing, estimated: !!catalysing };
  };
  /** Catalyst: sets the quality TYPE (replacing another type). The virtual item is modelled at maximum quality; units = how many
   *  Catalysts that takes (Catalyst.units, an estimate). */
  OPS.catalyst = (item, p) => {
    const C = Cat(); if (!C) return { ok: false, noHandler: true, reason: 'catalyst engine missing' };
    const chk = C.compat(item, p.catalyst); if (!chk.ok) return { ok: false, code: chk.code, reason: chk.reason };
    const n = clone(item); const prev = item.qualityType || null; const max = C.maxQuality(item).value;
    n.qualityType = chk.catalyst.label + ' Modifiers'; n.quality = max;
    return { ok: true, item: done(n), added: [], removed: [], used: Array(Math.max(1, C.units(item.rarity, C.owned(item, chk.catalyst.id), max))).fill(chk.catalyst.id), replacedQuality: prev && C.currentType(item) !== chk.catalyst.typeKey ? prev : null, modelledQuality: max, perUse: C.PER_USE[item.rarity] || 1, units: C.units(item.rarity, C.owned(item, chk.catalyst.id), max) };
  };
  /** Astrid's Creativity in an empty augment socket: one more crafted modifier allowed (no affix slot used). */
  OPS.astrid = (item) => {
    if (item.astrid) return { ok: false, reason: "Astrid's Creativity" + _T(' уже на предмете.') };
    const n = clone(item); n.astrid = true;
    return { ok: true, item: done(n), added: [], removed: [], used: [Data.CRAFTED.astrid.id], deterministic: true };
  };
  OPS.chaos = (item, p, r) => {
    if (item.rarity !== 'Rare') return { ok: false, reason: _T('Chaos — только Rare.') };
    if (!item.mods.length) return { ok: false, reason: _T('Нет модов для удаления.') };
    const omens = p.omens || [];
    const side = sideOmen(omens, { 'omen-sinistral-erasure': 'Prefix', 'omen-dextral-erasure': 'Suffix' });
    const n = clone(item);
    let rem;
    if (omens.includes('omen-whittling')) {
      const cand = n.mods.filter(m => !m.fractured && m.modLevel !== null && m.modLevel !== undefined);
      if (cand.length !== n.mods.filter(m => !m.fractured).length) return { ok: false, noHandler: true, reason: _T('Уровень одного из модов неизвестен — Whittling нельзя смоделировать.') };
      const low = Math.min(...cand.map(m => m.modLevel));
      rem = removeRandom(n, r, m => m.modLevel === low);
    } else rem = removeRandom(n, r, m => !side || m.side === side);
    if (!rem.ok) return rem;
    const minLevel = gradeLevel('chaos', p.grade, 50, 35);
    const a = addRandom(n, r, { minLevel });
    // CoE 2026-09-17: Chaos no longer blocks when nothing could be added.
    return { ok: true, item: done(n), removed: [rem.mod], added: a.ok ? [a.mod] : [], used: [p.grade ? p.grade + '-chaos' : 'chaos', ...omens] };
  };
  OPS.annul = (item, p, r) => {
    if (!['Magic', 'Rare'].includes(item.rarity)) return { ok: false, reason: _T('Annulment — Magic или Rare.') };
    const omens = p.omens || [];
    const side = sideOmen(omens, { 'omen-sinistral-annulment': 'Prefix', 'omen-dextral-annulment': 'Suffix' });
    const light = omens.includes('omen-light');
    const n = clone(item);
    const rem = removeRandom(n, r, m => (!side || m.side === side) && (!light || m.desecrated));
    if (!rem.ok) return Object.assign(rem, light ? { reason: _T('Omen of Light: на предмете нет Desecrated-мода — Omen не сработает.') } : {});
    return { ok: true, item: done(n), removed: [rem.mod], used: ['annul', ...omens] };
  };
  OPS.essence = (item, p, r) => {
    const e = Data.essence(p.essence);
    if (!e) return { ok: false, reason: _T('Неизвестная Essence.') };
    const craftedNow = item.mods.filter(m => m.crafted).length;
    if (e.id !== 'essence-abyss' && craftedNow >= Data.CRAFTED.limit + (item.astrid ? Data.CRAFTED.astrid.extra : 0)) return { ok: false, reason: _T('На предмете уже есть Crafted-мод (лимит ') + Data.CRAFTED.limit + _T(' на предмет): ') + item.mods.find(m => m.crafted).lines.join(' / ') + '.' };
    if (!(item.itemClass in e.byClass)) return { ok: false, reason: e.name + _T(' не применяется к ') + item.itemClass + '.' };
    const omens = p.omens || [];
    if (e.on === 'Magic') {
      if (item.rarity !== 'Magic') return { ok: false, reason: e.name + _T(' — только Magic.') };
      if (item.mods.some(m => m.family === e.family)) return { ok: false, reason: _T('Группа ') + e.family + _T(' уже на предмете.') };
      const n = clone(item); n.rarity = 'Rare';
      const mod = essenceMod(n, e, r); n.mods.push(mod);
      return { ok: true, item: done(n), added: [mod], used: [e.id], deterministic: true };
    }
    if (item.rarity !== 'Rare') return { ok: false, reason: e.name + _T(' — только Rare.') };
    const side = sideOmen(omens, { 'omen-sinistral-crystallisation': 'Prefix', 'omen-dextral-crystallisation': 'Suffix' });
    const n = clone(item);
    if (e.id === 'essence-abyss') {
      if (n.mods.some(m => m.desecrated || m.family === 'abyssal_mark')) return { ok: false, reason: _T('На предмете уже есть Desecrated-мод или Mark.') };
      const rem = removeRandom(n, r, m => !side || m.side === side); if (!rem.ok) return rem;
      // Mark side is chosen at use time among sides that have room (CoE fix 2026-09-21: never blocked when one side is full).
      const sides = ['Prefix', 'Suffix'].filter(s => freeOn(n, s) > 0);
      if (!sides.length) return { ok: false, reason: _T('Нет места для Mark (так не бывает после удаления).') };
      const ms = pick(sides, r);
      const mark = { index: -1, lines: ['Bears the Mark of the Abyssal Lord'], text: 'Bears the Mark of the Abyssal Lord', side: ms, sideConfidence: 'verified', family: 'abyssal_mark', category: 'abyssal_mark', group: 'abyssal_mark',
        tier: null, tierConfidence: 'unknown', affixName: ms === 'Prefix' ? 'Abyssal' : 'of the Abyss', modLevel: null, values: [], ranges: null, rollQuality: null, fractured: false, desecrated: false, crafted: false, unrevealed: false, source: 'mark', issues: [], metaTags: [], model: true };
      n.mods.push(mark);
      return { ok: true, item: done(n), removed: [rem.mod], added: [mark], used: [e.id, ...omens], sidesAvailable: sides };
    }
    const rem = removeRandom(n, r, m => !side || m.side === side); if (!rem.ok) return rem;
    if (n.mods.some(m => m.group === e.family || m.family === e.family)) return { ok: false, reason: _T('Группа ') + e.family + _T(' останется на предмете — Essence не может добавить свой мод.') };
    if (freeOn(n, e.side) <= 0) return { ok: false, reason: _T('После удаления на стороне ') + e.side + _T(' нет места (используйте Omen of ') + (e.side === 'Prefix' ? 'Sinistral' : 'Dextral') + ' Crystallisation).' };
    const mod = essenceMod(n, e, r); if (e.fracturedOutcome) mod.fractured = true; n.mods.push(mod);
    return { ok: true, item: done(n), removed: [rem.mod], added: [mod], used: [e.id, ...omens] };
  };
  function essenceMod(item, e, r) {
    const ranges = (e.rangesByClass && e.rangesByClass[item.itemClass]) || [e.byClass[item.itemClass]];
    const range = ranges[0];
    const fam0 = item.pool ? item.pool.families.find(f => f.id === e.family) : null;
    // Same mod GROUP is not the same TEXT: Perfect Essence of Battle shares the group of "+# to Level of all Melee Skills"
    // but its own text is "+# to Level of all Attack Skills" — use the pool tier only when the stat text matches.
    const norm = t => String(t || '').replace(/[+\d#().-]/g, '').replace(/\s+/g, ' ').trim().toLowerCase();
    const fam = fam0 && (!e.template || (fam0.text || []).some(t => norm(t) === norm(e.template))) ? fam0 : null;
    if (fam) {
      const same = t => t.ranges.length === ranges.length && t.ranges.every((x, i) => ranges[i] && x[0] === ranges[i][0] && x[1] === ranges[i][1]);
      const t = fam.tiers.find(same) || { tier: null, name: e.name, ilvl: e.modLevel && e.modLevel[item.itemClass] || null, ranges };
      return makeMod(fam, t, r, { crafted: true, essence: e.id });
    }
    // Essence-only modifier (not in the base pool): text from the Essence record, values rolled in its ranges.
    const values = ranges.map(x => rollValue(x, r));
    let text;
    if (e.template) { let i = 0; text = e.template.replace(/#/g, () => values[i++]); }
    else { const v = values[0]; text = (e.text.startsWith('%') ? v + e.text : '+' + v + ' ' + e.text).replace('+' + v + ' %', '+' + v + '%'); }
    const lines = text.split(' / ');
    return { index: -1, lines, text: lines.join('\n'), side: e.side, sideConfidence: 'verified', family: e.family, category: e.category, group: fam0 ? fam0.group : e.family, tier: null, tierConfidence: 'unknown', affixName: e.name, modLevel: e.modLevel && e.modLevel[item.itemClass] || null, values, ranges, rollQuality: null, fractured: false, desecrated: false, crafted: true, unrevealed: false, source: 'emulated', issues: [], metaTags: [], model: true, essenceOnly: !!e.essenceOnly };
  }

  // ---------------- Abyss: Desecration (bone) and Reveal (Well of Souls) are two separate operations.
  function desecrateCheck(item, p) {
    const b = Data.bone(p.bone);
    if (!b) return { ok: false, reason: _T('Неизвестная кость.') };
    const cls = Data.materialClass(item.itemClass);
    if (!b.classes.includes(cls)) return { ok: false, reason: b.name + _T(' не подходит для ') + item.itemClass + _T(' (подходит: ') + b.classes.join(', ') + ').' };
    if (b.maxItemLevel && item.itemLevel > b.maxItemLevel) return { ok: false, reason: b.name + _T(': максимум Item Level ') + b.maxItemLevel + _T(', у предмета ') + item.itemLevel + '.' };
    if (item.rarity !== 'Rare') return { ok: false, reason: _T('Desecration — только Rare.') };
    if (item.flags.corrupted || item.flags.sanctified) return { ok: false, reason: _T('Corrupted/Sanctified предмет нельзя Desecrate.') };
    const mark = item.mods.find(m => m.family === 'abyssal_mark');
    if (!mark && item.mods.some(m => m.desecrated)) return { ok: false, reason: _T('На предмете уже есть Desecrated-мод — повторная Desecration невозможна. Сначала Omen of Light + Orb of Annulment.') };
    const omens = p.omens || [];
    if (omens.some(o => ['omen-putrefaction', 'omen-sovereign', 'omen-liege', 'omen-blackblooded'].includes(o))) return { ok: false, noHandler: true, reason: omens.includes('omen-putrefaction') ? _T('Этот Omen заменяет все моды нераскрытыми и делает предмет Corrupted: такой итог симулятор не считает.') : _T('Omen лорда гарантирует один случайный мод своего лорда, но игра не говорит, как заполняются другие варианты. Симулятор этот шаг не считает.') };
    const forced = sideOmen(omens, { 'omen-sinistral-necromancy': 'Prefix', 'omen-dextral-necromancy': 'Suffix' });
    const cap = capOf(item), full = item.mods.length >= cap.max;
    const fp = freeOn(item, 'Prefix'), fs = freeOn(item, 'Suffix');
    if (mark) return { ok: true, bone: b, mode: 'mark', side: mark.side, forced, mark };
    if (full) return { ok: true, bone: b, mode: 'full', side: forced || null, forced, removalSide: forced || 'any' };
    if (forced) {
      if ((forced === 'Prefix' ? fp : fs) > 0) return { ok: true, bone: b, mode: 'open', side: forced, forced };
      return { ok: false, noHandler: true, reason: _T('Сторона ') + forced + _T(' заполнена, а другая свободна: поведение Necromancy в этом случае не подтверждено источниками.') };
    }
    const sides = [fp > 0 && 'Prefix', fs > 0 && 'Suffix'].filter(Boolean);
    return { ok: true, bone: b, mode: 'open', side: sides.length === 1 ? sides[0] : null, sides, forced: null };
  }
  OPS.desecrate = (item, p, r) => {
    const chk = desecrateCheck(item, p); if (!chk.ok) return chk;
    const n = clone(item); let removed = [];
    let side = chk.side;
    const minLevel = Math.max(chk.bone.minModLevel || 0, chk.mode === 'mark' ? Data.DESECRATION.markMinModLevel : 0);
    if (chk.mode === 'mark') { n.mods.splice(n.mods.findIndex(m => m.family === 'abyssal_mark'), 1); }
    else if (chk.mode === 'full') {
      const rem = removeRandom(n, r, m => !chk.forced || m.side === chk.forced); if (!rem.ok) return rem;
      removed = [rem.mod]; side = rem.mod.side;
    } else if (!side) side = pick(chk.sides, r);
    const mod = { index: -1, lines: ['Unrevealed Desecrated ' + side], text: 'Unrevealed Desecrated ' + side, side, sideConfidence: 'verified', family: null, category: null, group: null, tier: null, tierConfidence: 'unknown',
      affixName: null, modLevel: null, values: [], ranges: null, rollQuality: null, fractured: false, desecrated: true, crafted: false, unrevealed: true, source: 'unrevealed', issues: [], metaTags: [],
      bone: chk.bone.id, minModLevel: minLevel, model: true };
    n.mods.push(mod);
    return { ok: true, item: done(n), removed, added: [mod], used: [chk.bone.id, ...(p.omens || [])], mode: chk.mode };
  };

  /** Generate reveal options from the verified desecrated pool (regular pool of the base). */
  function revealOptions(item, r, opts = {}) {
    const u = item.mods.find(m => m.unrevealed);
    if (!u) return { ok: false, reason: _T('На предмете нет Unrevealed Desecrated-мода.') };
    if (!item.pool) return { ok: false, noHandler: true, reason: _T('Пул модов для этой базы не загружен — варианты Reveal нельзя показать без выдумывания.') };
    const minLevel = u.minModLevel || 0;
    const base = Object.assign({}, item, { mods: item.mods.filter(m => m !== u) });
    const extra = (item.pool.specialFamilies && item.pool.specialFamilies.desecrated) || [];
    const cands = candidates(base, { side: u.side, minLevel, families: item.pool.families.concat(extra), equal: true });
    const fams = [...new Set(cands.map(c => c.family.id))];
    const n = Math.min(Data.DESECRATION.revealOptions, fams.length);
    const chosen = [];
    const pool = cands.slice();
    while (chosen.length < n && pool.length) {
      const c = pick(pool, r);
      chosen.push(makeMod(c.family, c.tier, r, { desecrated: true, source: 'revealed' }));
      for (let i = pool.length - 1; i >= 0; i--) if (pool[i].family.id === c.family.id) pool.splice(i, 1);
    }
    return { ok: true, side: u.side, minLevel, options: chosen, candidateFamilies: fams.length, candidateTiers: cands.length, exclusivesMissing: !extra.length, exclusivesIncluded: extra.length };
  }
  /** Start a reveal session; with Echoes one reroll is allowed and the player may pick from either set. */
  function startReveal(item, r, omens = []) {
    const first = revealOptions(item, r); if (!first.ok) return first;
    return { ok: true, item, sets: [first.options], echoes: omens.includes('omen-abyssal-echoes'), rerollsLeft: omens.includes('omen-abyssal-echoes') ? 1 : 0, side: first.side, minLevel: first.minLevel, meta: first };
  }
  function rerollReveal(session, r) {
    if (!session.rerollsLeft) return Object.assign({}, session, { error: _T('Повторный набор недоступен: Omen of Abyssal Echoes не активирован или уже использован.') });
    const next = revealOptions(session.item, r); if (!next.ok) return Object.assign({}, session, { error: next.reason });
    return Object.assign({}, session, { sets: session.sets.concat([next.options]), rerollsLeft: session.rerollsLeft - 1, echoesConsumed: true });
  }
  function chooseReveal(session, setIdx, optIdx) {
    const opt = session.sets[setIdx] && session.sets[setIdx][optIdx];
    if (!opt) return { ok: false, reason: _T('Нет такого варианта.') };
    const n = clone(session.item);
    const ui = n.mods.findIndex(m => m.unrevealed);
    if (ui < 0) return { ok: false, reason: _T('Нет Unrevealed-мода.') };
    if (n.mods.some((m, i) => i !== ui && m.group === opt.group)) return { ok: false, reason: _T('Группа ') + opt.group + _T(' уже на предмете.') };
    n.mods[ui] = Object.assign({}, opt, { desecrated: true, unrevealed: false });
    return { ok: true, item: done(n), added: [n.mods[ui]], used: session.echoesConsumed ? ['omen-abyssal-echoes'] : [] };
  }
  OPS.reveal = (item, p, r) => {
    const s = startReveal(item, r, p.omens || []); if (!s.ok) return s;
    let sess = s; if (sess.echoes && p.autoReroll) sess = rerollReveal(sess, r);
    const policy = p.choose || ((sets) => bestOption(item, sets));
    const [si, oi] = policy(sess.sets);
    const res = chooseReveal(sess, si, oi);
    return Object.assign(res, { session: sess });
  };
  function bestOption(item, sets) {
    const profile = Data.profileFor(item.itemClass);
    let best = [0, 0], score = -1;
    sets.forEach((set, si) => set.forEach((m, oi) => {
      const w = profile ? ((profile[m.side === 'Prefix' ? 'prefix' : 'suffix'] || {})[m.category] || 0) : 0;
      const sc = w * 100 - (m.tier || 50);
      if (sc > score) { score = sc; best = [si, oi]; }
    }));
    return best;
  }

  OPS.fracture = (item, p, r) => {
    if (item.rarity !== 'Rare') return { ok: false, reason: _T('Fracturing — только Rare.') };
    if (item.mods.some(m => m.fractured)) return { ok: false, reason: _T('Уже есть Fractured мод.') };
    const fr = item.mods.filter(m => !m.desecrated && !m.unrevealed);
    if (fr.length < 4) return { ok: false, reason: _T('Нужно ≥4 фиксируемых мода (Desecrated не считаются), есть ') + fr.length + '.' };
    const n = clone(item); const target = pick(n.mods.filter(m => !m.desecrated && !m.unrevealed), r); target.fractured = true;
    return { ok: true, item: done(n), fractured: [target], used: ['fracturing'] };
  };
  OPS.divine = (item, p, r) => {
    if (!['Magic', 'Rare'].includes(item.rarity) || !item.mods.length) return { ok: false, reason: _T('Нет модов для переброски.') };
    const n = clone(item);
    n.mods = n.mods.map(m => {
      if (!m.ranges || m.unrevealed || m.fractured) return m;
      const fam = n.pool && n.pool.families.find(f => f.id === m.family);
      if (!fam) return m;
      const t = fam.tiers.find(x => x.tier === m.tier) || { tier: m.tier, name: m.affixName, ilvl: m.modLevel, ranges: m.ranges };
      return Object.assign(makeMod(fam, t, r), { desecrated: m.desecrated, fractured: m.fractured, source: m.source });
    });
    return { ok: true, item: done(n), used: ['divine'] };
  };
  OPS.vaal = () => ({ ok: false, noHandler: true, reason: _T('Vaal Orb: источники расходятся в списке исходов — обработчика нет.') });

  // ---------------- Forgemarks / Upgrading Forgemarks / Bloodmarks (applied first, resolved later at Varric's Reforging Bench (conquerors_reforging_bench))
  const forgeClass = item => Data.materialClass(item.itemClass);
  function forgeCheck(item, p) {
    const f = Data.forgeMaterial(p.material);
    if (!f) return { ok: false, reason: _T('Неизвестный материал.') };
    if (!f.classes.includes(forgeClass(item))) return { ok: false, reason: f.name + _T(' не подходит для ') + item.itemClass + _T(' (подходит: ') + f.classes.join(', ') + ').' };
    const lock = locked(item); if (lock) return { ok: false, reason: lock };
    if (f.rarity && item.rarity !== f.rarity) return { ok: false, reason: f.name + _T(' — только ') + f.rarity + '.' };
    if (!item.mods.length) return { ok: false, reason: _T('На предмете нет модификаторов для замены.') };
    if (item.reforged) return { ok: false, reason: _T('Предмет уже прошёл Reforging (один раз на предмет).') };
    if (Data.FORGE_RULES.noForgemarkIfFractured && item.mods.some(m => m.fractured)) return { ok: false, reason: _T('На предмете уже есть Fractured-мод — Forgemark нельзя.') };
    if (f.maxItemLevel && item.itemLevel && item.itemLevel > f.maxItemLevel) return { ok: false, reason: f.name + _T(': Item Level предмета ') + item.itemLevel + ' > ' + f.maxItemLevel + (f.kind === 'upgrade' ? _T(' (Upgrading Forgemarks — Акты ') + f.acts + ')' : '') + '.' };
    if (f.kind === 'bloodmark' && item.mods.some(m => m.marker === 'bloodmark' || m.bloodforged)) return { ok: false, reason: _T('На предмете уже есть Bloodmark/Bloodforged-мод — только один на предмет.') };
    const valid = m => !m.marker && !m.unrevealed && !m.fractured && (f.kind !== 'bloodmark' || m.side === 'Suffix') && (f.kind !== 'upgrade' || upgradable(item, m));
    const candidates = item.mods.filter(valid).map(m => m.index);
    if (!candidates.length) return { ok: false, reason: f.kind === 'bloodmark' ? _T('Нет Suffix, который можно заменить Bloodmark.') : f.kind === 'upgrade' ? _T('Нет мода, у которого следующий (лучший) Tier доступен на этом Item Level.') : _T('Нет модификатора, который можно заменить.') };
    if (p.target !== undefined && p.target !== null) {
      const m = item.mods[p.target];
      if (!m) return { ok: false, reason: _T('Выбранного модификатора нет.') };
      if (!valid(m)) return { ok: false, reason: f.kind === 'bloodmark' && m.side !== 'Suffix' ? _T('Bloodvial заменяет только Suffix.') : f.kind === 'upgrade' ? _T('Следующий Tier этого мода недоступен: он уже T1, его нет в базе или он требует Item Level выше, чем у предмета.') : _T('Этот модификатор нельзя выбрать (маркер, Unrevealed или Fractured).') };
    }
    return { ok: true, material: f, candidates };
  }
  function upgradable(item, m) {
    if (!item.pool || !m.family || !m.tier) return false;
    const fam = item.pool.families.find(x => x.id === m.family);
    const next = fam && fam.tiers.find(t => t.tier === m.tier - 1);
    // Assumption (not stated by sources): the upgraded tier must still be allowed at this item level.
    return !!(next && (!item.itemLevel || next.ilvl <= item.itemLevel));
  }
  OPS.forgemark = (item, p) => {
    const chk = forgeCheck(item, p); if (!chk.ok) return chk;
    const f = chk.material, idx = p.target !== undefined && p.target !== null ? p.target : chk.candidates[0];
    const n = clone(item), m = n.mods[idx];
    if (f.kind === 'upgrade') {
      n.mods[idx] = Object.assign({}, m, { marker: 'upgrade', upgradeMaterial: f.id });
      return { ok: true, item: done(n), marked: [n.mods[idx]], replaced: [], used: [f.id], deterministic: true };
    }
    const lines = [f.kind === 'bloodmark' ? 'Bloodmark' : (f.grade === 'perfect' ? 'Perfect ' : f.grade === 'greater' ? 'Greater ' : '') + 'Forgemark'];
    n.mods[idx] = { index: -1, lines, text: lines[0], side: m.side, sideConfidence: 'verified', family: null, category: null, group: null, tier: null, tierConfidence: 'unknown', affixName: null, modLevel: null, values: [], ranges: null, rollQuality: null,
      fractured: false, desecrated: false, crafted: false, unrevealed: false, source: 'marker', issues: [], metaTags: [], marker: f.kind, grade: f.grade, minModLevel: f.minModLevel, material: f.id, replacedText: m.lines.join(' / '), replacedGroup: m.group, model: true };
    return { ok: true, item: done(n), replaced: [m], marked: [n.mods[idx]], used: [f.id], deterministic: true };
  };
  function reforgeCheck(item) {
    const lock = locked(item); if (lock) return { ok: false, reason: lock };
    const marks = item.mods.filter(m => m.marker);
    if (!marks.length) return { ok: false, reason: _T('На предмете нет Forgemark / Upgrading Forgemark / Bloodmark.') };
    if (item.reforged) return { ok: false, reason: _T('Предмет уже прошёл Reforging (один раз на предмет).') };
    for (const b of Data.FORGE_RULES.reforgeBlockers) {
      if (b.test === 'fracturedBase' && item.flags.fracturedBase) return { ok: false, reason: b.text };
      if (b.classes && b.classes.includes(item.itemClass) && b.match && item.mods.some(m => b.match.test(m.lines.join(' ')))) return { ok: false, reason: b.text };
    }
    return { ok: true, marks };
  }
  // Varric's Reforging Bench: each marker type has its OWN handler; markers are removed only if every handler succeeds.
  const BENCH = {
    forgemark(n, m, r) {
      const minLevel = m.minModLevel || 0;
      const base = Object.assign({}, n, { mods: n.mods.filter(x => x !== m && !(x.marker === 'forgemark' && x.pendingResult === undefined && x !== m && false)) });
      const cands = candidates(base, { side: m.side, minLevel });
      if (cands === null) return { ok: false, noHandler: true, reason: _T('Пул модов этой базы не загружен — результат Forgemark нельзя сгенерировать без выдумывания.') };
      if (!cands.length) return { ok: false, reason: _T('Нет допустимых модов для Forgemark (') + m.side + _T(', уровень ≥ ') + minLevel + ').' };
      const c = pickW(cands, r);
      return { ok: true, mod: makeMod(c.family, c.tier, r, { fractured: true, source: 'reforged', reforgedFrom: m.grade || 'normal' }) };
    },
    upgrade(n, m, r) {
      const fam = n.pool && n.pool.families.find(x => x.id === m.family);
      const next = fam && fam.tiers.find(t => t.tier === m.tier - 1);
      if (!next) return { ok: false, reason: _T('Нет следующего Tier для «') + m.lines.join(' / ') + '».' };
      const nm = makeMod(fam, next, r, { crafted: m.crafted, desecrated: m.desecrated, fractured: m.fractured, source: 'reforged' });
      delete nm.marker;
      return { ok: true, mod: nm, from: m.tier, to: next.tier };
    },
    bloodmark(n, m, r) {
      const fams = n.pool && n.pool.specialFamilies && n.pool.specialFamilies.bloodforged;
      if (!fams || !fams.length) return { ok: false, noHandler: true, reason: _T('Bloodforged-пул для этой базы не загружен — результат нельзя сгенерировать без выдумывания. Вставьте предмет после Reforging в игре.') };
      const base = Object.assign({}, n, { mods: n.mods.filter(x => x !== m) });
      const cands = candidates(base, { side: 'Suffix', families: fams });
      if (!cands.length) return { ok: false, reason: _T('Нет Bloodforged-модов, доступных на этом Item Level / без конфликта групп.') };
      const c = pickW(cands, r);
      const nm = makeMod(c.family, c.tier, r, { bloodforged: true, source: 'reforged' });
      return { ok: true, mod: nm };
    }
  };
  OPS.reforge = (item, p, r) => {
    const chk = reforgeCheck(item); if (!chk.ok) return chk;
    const n = clone(item); const results = [];
    // Resolve in order; each result joins the item before the next one so groups never duplicate.
    for (const m of n.mods.slice()) {
      if (!m.marker) continue;
      const res = BENCH[m.marker](n, m, r);
      if (!res.ok) return Object.assign(res, { reason: '[' + m.marker + '] ' + res.reason });
      n.mods[n.mods.indexOf(m)] = res.mod;
      results.push({ marker: m.marker, from: m, to: res.mod, tierFrom: res.from, tierTo: res.to });
    }
    n.reforged = true;
    return { ok: true, item: done(n), reforged: results, used: ["conquerors_reforging_bench"] };
  };

  const OP_LABELS = { transmute: 'Orb of Transmutation', augment: 'Orb of Augmentation', regal: 'Regal Orb', alchemy: 'Orb of Alchemy', exalt: 'Exalted Orb', chaos: 'Chaos Orb', annul: 'Orb of Annulment',
    essence: 'Essence', desecrate: 'Desecration (Abyssal Bone)', reveal: 'Reveal at the Well of Souls', fracture: 'Fracturing Orb', divine: 'Divine Orb', vaal: 'Vaal Orb',
    forgemark: 'Forgemark / Upgrading / Bloodvial', reforge: "Reforging at Varric's Reforging Bench" };

  function apply(item, op, params = {}, r = rng()) {
    if (!OPS[op]) return { ok: false, noHandler: true, reason: _T('Нет обработчика для операции «') + op + '».' };
    const lock = op === 'reveal' ? (item.errors && item.errors.length ? _T('Есть ошибки разбора.') : null) : locked(item);
    if (lock) return { ok: false, reason: lock };
    try { const res = OPS[op](item, params, r); if (res.ok) res.op = op; return res; }
    catch (e) { if (typeof process !== 'undefined' && process.env && process.env.PCL_DEBUG) console.error(e); return { ok: false, reason: _T('Ошибка эмулятора: ') + e.message }; }
  }
  function check(item, op, params = {}) {
    if (op === 'desecrate') { const l = locked(item); return l ? { ok: false, reason: l } : desecrateCheck(item, params); }
    if (op === 'forgemark') return forgeCheck(item, params);
    if (op === 'reforge') return reforgeCheck(item);
    const res = apply(item, op, params, rng(1));
    return { ok: res.ok, reason: res.reason, noHandler: res.noHandler };
  }

  // ------------------------------------------------------------------ virtual crafting session with undo / redo
  function createSession(item) {
    const s = { states: [{ item, action: null }], pos: 0, reveal: null };
    return {
      get item() { return s.states[s.pos].item; },
      get history() { return s.states.slice(0, s.pos + 1); },
      get canUndo() { return s.pos > 0; }, get canRedo() { return s.pos < s.states.length - 1; },
      get reveal() { return s.reveal; },
      apply(op, params, r) {
        const res = apply(this.item, op, params, r);
        if (res.ok) { s.states = s.states.slice(0, s.pos + 1); s.states.push({ item: res.item, action: { op, params, res } }); s.pos++; s.reveal = null; }
        return res;
      },
      startReveal(omens, r) { const x = startReveal(this.item, r || rng(), omens); if (x.ok) s.reveal = x; return x; },
      rerollReveal(r) { if (!s.reveal) return null; s.reveal = rerollReveal(s.reveal, r || rng()); return s.reveal; },
      choose(si, oi) {
        if (!s.reveal) return { ok: false, reason: _T('Reveal не начат.') };
        const res = chooseReveal(s.reveal, si, oi);
        if (res.ok) { s.states = s.states.slice(0, s.pos + 1); s.states.push({ item: res.item, action: { op: 'reveal', params: { set: si, option: oi }, res } }); s.pos++; s.reveal = null; }
        return res;
      },
      undo() { if (s.pos > 0) { s.pos--; s.reveal = null; } return this.item; },
      redo() { if (s.pos < s.states.length - 1) { s.pos++; s.reveal = null; } return this.item; },
      reset(item) { s.states = [{ item, action: null }]; s.pos = 0; s.reveal = null; }
    };
  }

  // ------------------------------------------------------------------ (de)serialization for Web Workers
  function serialize(item) { const o = Object.assign({}, item); delete o.pool; delete o.base; return JSON.parse(JSON.stringify(o)); }
  function revive(o) {
    const it = Object.assign({}, o);
    it.base = Data.findBase(it.baseType); it.pool = it.base ? Data.pool(it.base.pool) : null;
    return it;
  }

  const Emulator = { forgeCheck, reforgeCheck, BENCH, apply, check, candidates, revealOptions, startReveal, rerollReveal, chooseReveal, bestOption, createSession, desecrateCheck, rng, clone, serialize, revive, makeMod, OP_LABELS };
  PCL.Emulator = Emulator;
  if (typeof module !== 'undefined' && module.exports) module.exports = Emulator;
})(typeof globalThis !== 'undefined' ? globalThis : this);
