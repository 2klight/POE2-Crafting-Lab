/*
 * Profit layer (6.0.0): is this item worth spending on, what counts as a hit after a random step, and what the crafting
 * really earned. Pure functions, no DOM.
 *
 *   invest(an)          grade A–D of the START item + what to do. Counted from tiers the item level can roll, never from
 *                       invented prices: a slot held by a low tier is worth little to a buyer whatever is added later.
 *   checkpoint(step,an) after a random step: concrete lines that count as a hit (families the step can roll, from the
 *                       better half of the tiers) and what to do on a miss.
 *   economics(o)        running cost by step, spending cap and margin from MEASURED prices only (null when unknown).
 *   Ledger              journal of real crafts: spent / bought / sold → real profit and the player's own hit rate.
 */
(function (root) {
  'use strict';
  const PCL = root.PCL = root.PCL || {};
  const req = m => (typeof require !== 'undefined' ? require(m) : null);
  const Data = PCL.Data || req('./data.js');
  const _T = s => (root.PCL && root.PCL.I18N ? root.PCL.I18N.T(s) : s);
  const L = c => (Data.CATEGORY_LABELS && Data.CATEGORY_LABELS[c]) || c;

  // Categories buyers look for first on a class: without a decent one the item sells poorly even with the rest filled.
  const KEY = { Boots: ['speed'] };
  const WEAPON_KEY = ['damage', 'skill_level'];
  const keyOf = cls => KEY[cls] || (Data.WEAPON_CLASSES && Data.WEAPON_CLASSES.test(cls || '') && cls !== 'Quivers' ? WEAPON_KEY : null);
  const STRONG = 0.6, OK = 0.35;

  function rate(an) {
    const item = an.item, strong = [], ok = [], weak = [], junk = [];
    for (const a of an.mods || []) {
      const m = item.mods[a.index]; if (!m || a.verdict === 'pending') continue;
      const q = (an.quality || []).find(x => x.index === a.index) || {};
      const f = q.factors || {}, row = { index: a.index, line: (m.lines || []).join(' / '), category: a.category, side: a.side, tier: a.tier || null, core: a.verdict === 'core' };
      if (a.junk || f.junk) { junk.push(row); continue; }
      if (a.verdict !== 'core' && a.verdict !== 'target') { if (q.rec === 'REPLACE') junk.push(row); continue; }
      const tq = typeof f.tierQuality === 'number' ? f.tierQuality : 0.5;
      (tq >= STRONG ? strong : tq >= OK ? ok : weak).push(row);
    }
    return { strong, ok, weak, junk };
  }

  // One build's mods on one item multiply its price; attack and spell lines together fit nobody (6.1.0).
  const THEME = [['attack', /to Attacks|Attack Speed|with Attacks|Attack Damage|Level of all (Melee|Projectile) Skills/], ['spell', /Spell|Cast Speed/], ['minion', /Minion/]];
  const THEME_NAME = { attack: 'атаки', spell: 'заклинания', minion: 'миньоны' };
  function synergy(r) {
    const n = {}; for (const x of r.strong.concat(r.ok)) for (const [k, re] of THEME) if (re.test(x.line)) { n[k] = (n[k] || 0) + 1; break; }
    const ks = Object.keys(n), top = ks.sort((a, b) => n[b] - n[a])[0];
    if (ks.length > 1) return { score: -1, clash: ks.slice(0, 2).map(k => _T(THEME_NAME[k])) };
    return top && n[top] >= 2 ? { score: 1, theme: _T(THEME_NAME[top]) } : { score: 0 };
  }
  /** Finished defence of the slot at 20% quality against its approximate maximum; null when the text has no defence. */
  function defenceShare(item) {
    const max = Data.DEFENCE_MAX && Data.DEFENCE_MAX[item.itemClass], PC = PCL.PriceCheck;
    if (!max || !PC || !PC.equipmentOf) return null;
    const e = PC.equipmentOf(item, item.itemClass); let share = 0; const parts = [];
    for (const [k, name] of [['es', 'Energy Shield'], ['ev', 'Evasion'], ['ar', 'Armour']]) if (e[k] > 0) { share += e[k] / max[k]; parts.push(Math.round(e[k]) + ' ' + name); }
    return parts.length ? { share, text: parts.join(' + ') } : null;
  }
  /**
   * What the base can reach (6.1.1): the best set of defence Prefixes at this item level (mid rolls, 20% quality, no runes)
   * against the same set with a flat Life Prefix in place of one of them. The base values and tiers come from the game data.
   */
  function defencePotential(an) {
    const item = an.item, pf = an.profile, base = pf && pf.defenceKind && Data.ITEM_BASES[item.baseType], st = base && base.base_stats; if (!st || !an.pool) return null;
    const slots = (an.target.Prefix || []).filter(t => t.category === 'defence' || (t.category === 'spirit' && item.itemClass === 'Body Armours')).length; // the ceiling itself is still three defence mods
    if (!slots || an.target.Prefix.some(t => t.category === 'life')) return null; // a plan with a Life goal does not compare the two
    const keys = Data.DEFENCE_KEYS.filter(([k]) => st[k]), mods = [];
    for (const f of an.pool.families) {
      if (f.side !== 'Prefix' || f.category !== 'defence') continue;
      const t = f.tiers.find(x => x.ilvl <= (item.itemLevel || 100)); if (!t || t.ranges.length < f.text.length) continue;
      mods.push(f.text.map((line, i) => line.replace('#', (t.ranges[i][0] + t.ranges[i][1]) / 2)));
    }
    const value = set => { const v = Data.defenceOf(st, set.flat()); return { v, sum: keys.reduce((a, [, , id]) => a + v[id], 0) }; };
    const best = n => { let top = null; const walk = (i, set) => { if (set.length === n || i === mods.length) { const r = value(set); if (!top || r.sum > top.sum) top = r; return; } walk(i + 1, set.concat([mods[i]])); walk(i + 1, set); }; walk(0, []); return top; };
    if (mods.length < slots) return null;
    const text = r => keys.map(([, n, id]) => Math.round(r.v[id]) + ' ' + n).join(' + '), a = best(slots), b = best(slots - 1);
    return { slots, full: a.sum, withLife: b.sum, fullText: text(a), withLifeText: text(b), loss: 1 - b.sum / a.sum };
  }
  /** A premium T1 among weak mods: a Fracturing Orb can turn it into a base other crafters buy (1 in N, equal chance per mod). */
  function fractureAlt(an, r) {
    const item = an.item; if (item.rarity !== 'Rare' || item.reforged || item.flags.corrupted || item.mods.some(m => m.fractured || m.marker || m.unrevealed)) return null;
    const n = item.mods.filter(m => !m.desecrated).length, top = r.strong.filter(x => x.tier === 1 && !item.mods[x.index].desecrated);
    return n >= 4 && top.length === 1 ? { n, line: top[0].line } : null;
  }

  function invest(an) {
    if (!an || !an.item || !an.canPlan || !an.strategies || an.revealOnly) return null;
    const item = an.item, plan = an.strategies[an.recommended];
    const paid = (plan.steps || []).filter(s => !s.optional && !s.finishing && s.kind !== 'rune' && s.kind !== 'catalyst');
    const r = rate(an), key = keyOf(item.itemClass);
    const ilvlCap = (an.ilvlNotes || []).filter(n => !n.unavailable && n.bestTier - n.topTier >= 2);
    const names = l => l.map(x => x.line).slice(0, 3).join(' · ');
    const why = [];
    const out = (grade, code, title, action) => ({ grade, code, title, action, why, alt: grade === 'C' || grade === 'D' ? fractureAlt(an, r) : null, strong: r.strong, ok: r.ok, weak: r.weak, junk: r.junk });

    // the ceiling of the base, while its defence Prefixes are not all there yet
    const lifeOn = an.mods.some(a => a.side === 'Prefix' && a.category === 'life' && !a.fractured), pot = lifeOn || item.rarity !== 'Rare' ? defencePotential(an) : null;
    const potWhy = () => { if (pot) why.push(_T('Потолок защиты: ≈ ') + pot.fullText + _T(' (без рун). Отдельный Life на месте одного защитного Prefix — ≈ ') + pot.withLifeText + '.'); };
    if (item.rarity === 'Normal') {
      if (ilvlCap.length) { why.push(_T('Item Level ') + item.itemLevel + _T(' не даёт верхних тиров: ') + [...new Set(ilvlCap.map(n => L(n.category)))].slice(0, 3).join(', ') + '.'); return out('C', 'cheap', _T('База слабая — только дёшево'), _T('Для продажи берите ту же базу с Item Level 82.')); }
      why.push(_T('Item Level открывает верхние тиры нужных модов.')); potWhy();
      return out('B', 'start', _T('Хорошая база для старта'), _T('Сначала дешёвые Transmutation и Augmentation. Нет сильного мода — возьмите следующую белую базу, а не тратьте Essence.'));
    }
    const hasKey = !key || [...r.strong, ...r.ok].some(x => key.includes(x.category));
    const weakKey = key ? r.weak.find(x => key.includes(x.category)) : null;
    if (r.strong.length) why.push(_T('Сильные моды: ') + names(r.strong) + '.');
    if (r.weak.length) why.push(_T('Слабый тир занимает слот: ') + names(r.weak) + '.');
    if (r.junk.length) why.push(_T('На замену: ') + names(r.junk) + '.');
    if (ilvlCap.length) why.push(_T('Item Level ') + item.itemLevel + _T(' не даёт верхних тиров: ') + [...new Set(ilvlCap.map(n => L(n.category)))].slice(0, 3).join(', ') + '.');

    potWhy();
    if (item.rarity === 'Magic') {
      // Energy Shield base: a flat Life Prefix closes one of the three defence Prefixes for good, while a new try costs next to nothing
      if (lifeOn && an.profile.defenceKind && an.profile.defenceKind.esOnly) return out('C', 'cheap', _T('Life занимает Prefix защиты'), _T('На базе с Energy Shield уберите Life через Orb of Annulment или начните с новой белой базы. Essence сюда не тратьте.'));
      if (r.strong.length && !weakKey) return out(r.strong.length > 1 ? 'A' : 'B', 'invest', _T('Стоит вкладываться'), _T('Сильный мод уже есть — переводите в Rare по плану.'));
      if (r.ok.length && hasKey && !weakKey) return out('C', 'cheap', _T('Только дешёвый крафт'), _T('Мод средний. Для продажи выгоднее новая белая база: на Magic-этапе попытка стоит копейки, дальше — дорого.'));
      return out('D', 'stop', _T('Не вкладывайтесь'), _T('Нет сильного мода. Возьмите новую белую базу той же основы и повторите Transmutation и Augmentation.'));
    }
    const syn = synergy(r), def = defenceShare(item);
    if (syn.theme) why.push(_T('Моды под один билд (') + syn.theme + _T(') — вместе стоят дороже.'));
    if (syn.clash) why.push(_T('Моды для разных билдов (') + syn.clash.join(_T(' и ')) + _T(') — покупателей мало.'));
    if (def && def.share >= 0.75) why.push(_T('Высокая защита: ') + def.text + _T(' при 20% качества — ') + Math.round(def.share * 100) + _T('% от ориентира слота.'));
    // Rare: strong core 2, strong target 1.5, ok core 1, ok target 0.5; weak and junk hold a slot → −0.5 each
    const sum = r.strong.reduce((t, x) => t + (x.core ? 2 : 1.5), 0) + r.ok.reduce((t, x) => t + (x.core ? 1 : 0.5), 0) - 0.5 * (r.weak.length + r.junk.length) + syn.score + (def && def.share >= 0.75 ? 1 : 0);
    // 7.6.0: only marks that may cost more than they bring are left — the price of the item decides, not the plan
    const dear = !paid.length ? (plan.steps || []).filter(s => s.kind === 'forgemark' && s.optional && s.dear) : [];
    if (dear.length && dear[0].dear.stake === null) {
      if (sum < 1.5) return out('D', 'stop', _T('Не вкладывайтесь'), _T('Продайте как есть или разберите. План ниже — только если предмет нужен вам самому.'));
      const n = x => (x >= 10 ? Math.round(x) : Math.round(x * 10) / 10), cost = dear.reduce((t, s) => t + s.dear.cost, 0), from = Math.max(...dear.map(s => s.dear.from));
      return out(sum >= 5 ? 'A' : sum >= 3 ? 'B' : 'C', 'price', _T('Сначала узнайте цену'), _T('Осталась перековка: меток ') + dear.length + _T(', вместе ≈ ') + n(cost) + _T(' Chaos. Если предмет стоит от ≈ ') + n(from) + _T(' Chaos, ставьте их. Дешевле — продавайте как есть.'));
    }
    if (!paid.length) {
      const g = sum >= 6 ? 'A' : sum >= 4 ? 'B' : sum >= 2 ? 'C' : 'D';
      return out(g, 'sell', _T('Крафт окончен — продавайте'), _T('Платных шагов больше нет: проверьте цену на трейде и выставляйте.'));
    }
    let g = sum >= 5 ? 'A' : sum >= 3 ? 'B' : sum >= 1.5 ? 'C' : 'D';
    if (weakKey) { why.unshift(_T('Главный мод класса слабый: ') + weakKey.line + _T('. Он не даёт выпасть хорошему.')); g = g === 'A' || g === 'B' ? 'C' : 'D'; }
    else if (!hasKey && key) {
      const c = an.capacity || {};
      const fam = an.pool && an.pool.families.find(f => key.includes(f.category));
      const room = fam ? (fam.side === 'Prefix' ? c.freePrefixes : c.freeSuffixes) : 0;
      why.unshift(_T('Нет главного мода класса: ') + key.map(L).join(_T(' или ')) + '.');
      if (g === 'A') g = room ? 'B' : 'C'; else if (g === 'B' || !room) g = g === 'D' ? 'D' : 'C';
    }
    if (g === 'D') return out(g, 'stop', _T('Не вкладывайтесь'), _T('Продайте как есть или разберите. План ниже — только если предмет нужен вам самому.'));
    if (g === 'C') return out(g, 'cheap', _T('Только дешёвый крафт'), _T('Делайте недорогие шаги. Omen и Perfect-валюту сюда не тратьте.'));
    if (an.goal && an.goal.met) return out(g, 'enough', _T('Уже можно продавать'), _T('Главные моды на месте. Сначала узнайте цену: продолжайте, только если прирост больше затрат.'));
    return out(g, 'invest', _T('Стоит вкладываться'), _T('Идите по плану и останавливайтесь на контрольной точке, если шаг не удался.'));
  }

  const MARK_LEVEL = { greater: 35, perfect: 50 };
  /** Reforging: every mark becomes one random mod of its side; the targets are the categories the plan still misses there. */
  function reforgeStep(step, an) {
    const marks = (step.marks || []).filter(m => m.marker === 'forgemark'), sides = [...new Set(marks.map(m => m.side))];
    if (sides.length !== 1) return step;
    const side = sides[0], gone = new Set(marks.map(m => m.index)), used = an.mods.filter(a => a.side === side && !gone.has(a.index)).map(a => a.category);
    const need = []; for (const t of an.target[side] || []) { const i = used.indexOf(t.category); if (i >= 0) used.splice(i, 1); else if (t.category) need.push(t.category); }
    const min = MARK_LEVEL[marks[0].grade] || 0;
    return Object.assign({}, step, { side, adds: marks.length, marked: gone, odds: { minLevel: min, side, targetFamilies: an.pool.families.filter(f => f.side === side && need.includes(f.category)).map(f => f.id) } });
  }

  /** Estimated chance that the step gives at least one of the listed hits (community weights; null when they are unknown). */
  function chanceOf(step, an, rows, special) {
    const O = PCL.Odds; if (!O || !rows.length) return null;
    const cls = an.item.itemClass, limit = new Map(rows.map(r => [r.family, r.tier])), hit = (f, t) => limit.has(f.id) && t.tier <= limit.get(f.id);
    const left = an.item.mods.filter((m, i) => !m.unrevealed && !(step.marked && step.marked.has(i))), fam = new Set(left.map(m => m.family).filter(Boolean)), grp = new Set(left.map(m => m.group).filter(Boolean));
    const free = f => !fam.has(f.id) && !(f.group && grp.has(f.group)), o = { itemClass: cls, minLevel: step.odds.minLevel || step.minLevel || 0, ilvl: an.item.itemLevel, hit, boost: step.steer && step.steer.use ? { tags: step.steer.tags, mult: step.steer.mult } : null };
    if (step.kind === 'desecrate' || step.kind === 'reveal' || step.kind === 'abyss_replace') return O.reveal(an.pool.families.concat(special).filter(f => f.side === step.side && free(f)), o);
    if (!['transmute', 'augment', 'regal', 'exalt', 'reforge'].includes(step.kind)) return null;
    const b = step.before || {}, only = step.odds.side || step.forcedSide === 'Prefix' && 'Prefix' || step.forcedSide === 'Suffix' && 'Suffix' || (step.sides && step.sides.length === 1 && step.kind !== 'exalt' ? step.sides[0] : null);
    const open = ['Prefix', 'Suffix'].filter(sd => only ? sd === only : sd === 'Prefix' ? !(b.maxPrefixes && b.prefixes >= b.maxPrefixes) : !(b.maxSuffixes && b.suffixes >= b.maxSuffixes));
    return O.any(O.single(an.pool.families.filter(f => open.includes(f.side) && free(f)), o), step.adds || 1);
  }

  /** What a hit must add to the price for the step to pay on average: cost ÷ chance. cap = the most the plan can add. */
  function payback(cost, chance, cap) {
    if (typeof cost !== 'number' || !isFinite(cost) || cost <= 0 || !chance || !(chance.hi > 0)) return null;
    const lo = cost / chance.hi, hi = chance.lo > 0 ? cost / chance.lo : null;
    return { lo, hi, pays: typeof cap === 'number' && isFinite(cap) ? lo <= cap : null };
  }

  const fill = (text, ranges) => { let i = 0; return String(text).replace(/#/g, () => { const r = ranges[i++]; return r ? String(r[0]) : '#'; }); };
  /** Hits after a random step: families of the needed categories, the lowest tier of the better half. */
  function checkpoint(step, an) {
    if (!step || !step.random || !an || !an.pool) return null;
    // 7.6.0: marks on both sides are two independent draws — the hits of both, and the chance that at least one of them lands
    if (step.kind === 'reforge') {
      const sd = [...new Set((step.marks || []).filter(m => m.marker === 'forgemark').map(m => m.side))];
      if (sd.length === 2 && sd.every(Boolean)) {
        const parts = sd.map(x => checkpoint(Object.assign({}, step, { marks: step.marks.filter(m => m.side === x) }), an)).filter(Boolean);
        if (!parts.length) return null;
        const ch = parts.map(p => p.chance).filter(Boolean), any = k => 1 - ch.reduce((t, c) => t * (1 - c[k]), 1);
        return { hits: parts.flatMap(p => p.hits).sort((a, b) => b.weight - a.weight), miss: parts[0].miss, chance: ch.length ? Object.assign({}, ch[0], { lo: any('lo'), hi: any('hi') }) : null };
      }
    }
    if (step.kind === 'reforge') step = reforgeStep(step, an);
    if (!step.odds || !(step.odds.targetFamilies || []).length) return null;
    const ilvl = an.item.itemLevel, min = step.odds.minLevel || step.minLevel || 0;
    const special = (an.pool.specialFamilies && an.pool.specialFamilies.desecrated) || [];
    const rows = [];
    // Desecrated steps: the same ranking as the Abyss card (Spirit and skill levels first, narrow mods never)
    let ids = step.odds.targetFamilies;
    if (step.side && (step.kind === 'desecrate' || step.kind === 'reveal' || step.kind === 'abyss_replace') && PCL.Engine && PCL.Engine.abyssPicks) {
      const p = PCL.Engine.abyssPicks(an, { side: step.side, minLevel: min }), sd = p && p.sides.find(x => x.side === step.side);
      const strict = sd ? sd.best.concat(sd.good).filter(r => !r.conditional && !r.offType) : [];
      if (sd && sd.best.length) ids = sd.best.map(r => r.family); else if (strict.length) ids = strict.map(r => r.family); // never a narrow "while … / if you've …" mod while a plain one exists
    }
    // 6.2.1: on a body armour the third Prefix is Spirit or one more defence mod — either is a hit
    if (ids === step.odds.targetFamilies && an.item.itemClass === 'Body Armours' && an.profile && an.profile.defenceKind) {
      const has = c => ids.some(id => { const f = an.pool.families.find(x => x.id === id); return f && f.category === c; });
      if (has('spirit') !== has('defence')) ids = ids.concat(an.pool.families.filter(f => f.side === 'Prefix' && f.category === (has('spirit') ? 'defence' : 'spirit')).map(f => f.id));
    }
    // elemental lines are not a hit on a weapon that already lives off physical damage
    const phys = an.build !== 'attack_ele' && keyOf(an.item.itemClass) === WEAPON_KEY && an.item.mods.some(m => /Physical Damage/.test((m.lines || []).join(' ')));
    const left = an.item.mods.filter((m, i) => !m.unrevealed && !m.marker && !(step.marked && step.marked.has(i))), onFam = new Set(left.map(m => m.family).filter(Boolean)), onGroup = new Set(left.map(m => m.group).filter(Boolean));
    for (const id of ids) {
      const f = an.pool.families.find(x => x.id === id) || special.find(x => x.id === id);
      if (!f || !f.text || !f.text.length || (an.profile && an.profile.reject && an.profile.reject(f))) continue;
      if (onFam.has(f.id) || (f.group && onGroup.has(f.group))) continue; // already on the item: this group cannot roll twice
      if (phys && /Fire|Cold|Lightning|Elemental/.test(f.text.join(' ')) && !/Physical/.test(f.text.join(' '))) continue;
      const usable = f.tiers.filter(t => (!ilvl || t.ilvl <= ilvl) && t.ilvl >= min);
      if (!usable.length) continue;
      // 6.1.1: armour is made for its defence — flat Life is a hit only where the plan has a slot for it, and defence needs a top-third tier
      const armour = an.profile && an.profile.defenceKind;
      if (armour && f.category === 'life' && f.side === 'Prefix' && !(an.target.Prefix || []).some(x => x.category === 'life')) continue;
      const mid = usable[Math.max(1, Math.ceil(usable.length / (armour && f.category === 'defence' ? 3 : 2))) - 1];
      const t = f.category === 'spirit' ? usable.filter(x => x.tier <= 3).pop() || mid : mid; // Spirit is worth taking from T3 up
      const prof = an.profile && an.profile[f.side === 'Prefix' ? 'prefix' : 'suffix'];
      rows.push({ family: id, side: f.side, category: f.category, tier: t.tier, line: fill(f.text.join(' / '), t.ranges || []), weight: (prof && prof[f.category]) || 0, hybrid: f.text.length > 1 });
    }
    if (!rows.length) return null;
    if (step.kind !== 'desecrate' && step.kind !== 'reveal' && step.kind !== 'abyss_replace') rows.sort((a, b) => (a.hybrid ? 1 : 0) - (b.hybrid ? 1 : 0) || b.weight - a.weight);
    const inv = invest(an), used = !!an.item.reforged || an.item.mods.some(m => m.fractured);
    const miss = step.kind === 'reveal' || step.kind === 'desecrate' ? _T('Все три варианта слабые — Omen of Abyssal Echoes даёт один повтор, иначе берите самый дорогой из них.')
      : an.item.rarity === 'Magic' && inv && inv.strong.length ? _T('Не страшно: сильный мод остался. Вставьте предмет — план учтёт новый мод.')
      : an.item.rarity !== 'Rare' ? _T('Промах на этом этапе дешёвый — начните с новой белой базы.')
        // 7.0.2: one Reforging per item — a miss waits until every slot is filled, then all unwanted mods are marked together
        : inv && (inv.grade === 'A' || inv.grade === 'B') && !used ? (step.after && step.after.max && step.after.count >= step.after.max
          ? _T('Отметьте лишний мод Forgemark вместе с другими лишними и перекуйте один раз. Лишних два и больше — сверьте цену: каждая метка стоит денег.')
          : _T('На верстак пока рано: он работает один раз на предмет. Сначала заполните остальные слоты, потом отметьте все лишние моды разом.'))
          : _T('Мод мимо — остановитесь и продайте: исправлять дороже, чем начать заново.');
    return { hits: rows, miss: step.kind === 'reforge' ? _T('Перековка одна на предмет, а новый мод закреплён навсегда. Мимо — сверьте цену, прежде чем тратить дальше.') : miss, chance: chanceOf(step, an, rows, special) };
  }

  /** o: { cost: Prices.planCost(...), now, target } in Chaos; missing → null, never 0. */
  function economics(o) {
    const num = v => (typeof v === 'number' && isFinite(v) ? v : null);
    const c = o.cost, now = num(o.now), target = num(o.target);
    let run = 0, exact = true;
    const steps = ((c && c.steps) || []).filter(s => !s.optional).map(s => { run += s.known || 0; if (s.cost === null) exact = false; return { n: s.n, cost: s.cost, total: run, exact }; });
    const cap = now !== null && target !== null ? target - now : null;
    const pass = c && c.complete ? c.marketValue : null;
    const profit = cap !== null && pass !== null ? cap - pass : null;
    return { steps, pass, cap, profit, passes: cap !== null && pass > 0 ? Math.max(0, Math.floor(cap / pass)) : null, roi: profit !== null && now + pass > 0 ? profit / (now + pass) : null };
  }

  /**
   * One word for the overlay (7.0.0): craft / sell / drop. Measured prices win over the grade.
   * m: { now, target, pass } in Chaos from the market valuation, any may be missing.
   */
  function signal(an, m) {
    if (!an || !an.item) return null;
    const it = an.item, fl = it.flags || {}, S = (code, why) => ({ code, why });
    if (it.rarity === 'Unique') return null;
    if (an.revealOnly || (it.mods || []).some(x => x.unrevealed)) return S('craft', _T('Сначала откройте мод у Well of Souls'));
    if (fl.corrupted || fl.mirrored || fl.sanctified) return S('sell', _T('Предмет закрыт для крафта'));
    const v = invest(an); if (!v) return null;
    const has = x => typeof x === 'number' && isFinite(x);
    if (m && has(m.now) && has(m.target) && has(m.pass) && v.code !== 'sell') return m.target - m.now > m.pass ? S('craft', _T('Рынок: крафт окупается')) : S('sell', _T('Рынок: крафт не окупится'));
    return S({ stop: 'drop', sell: 'sell', enough: 'sell', price: 'sell' }[v.code] || 'craft', v.title);
  }
  /** What a mod does for the price: 'price' makes it, 'junk' lowers it, 'plain' neither. */
  function worth(an) {
    const r = rate(an), out = {}; for (const x of r.strong) out[x.index] = 'price'; for (const x of r.junk) out[x.index] = 'junk';
    for (const m of an.item.mods || []) if (!out[m.index]) out[m.index] = m.unrevealed || m.marker ? 'pending' : 'plain';
    return out;
  }

  // ------------------------------------------------------------------ journal
  const LKEY = 'pcl-ledger-v1', MAX = 500;
  const load = st => { try { const d = JSON.parse(st.getItem(LKEY) || '{}'); return { v: 1, crafts: Array.isArray(d.crafts) ? d.crafts : [], hits: d.hits && typeof d.hits === 'object' ? d.hits : {} }; } catch (e) { return { v: 1, crafts: [], hits: {} }; } };
  const save = (st, d) => { try { d.crafts = d.crafts.slice(-MAX); st.setItem(LKEY, JSON.stringify(d)); return true; } catch (e) { return false; } };
  /** One executed plan step (as_planned = hit, off_target = miss). cost null → counted as "price unknown". */
  function record(d, o) {
    let c = d.crafts.find(x => x.id === o.id);
    if (!c) { c = { id: o.id, name: o.name || '', base: o.base || '', cls: o.cls || '', at: o.at || 0, spent: 0, unknown: 0, steps: 0, buy: null, sell: null, status: 'open' }; d.crafts.push(c); }
    if (o.name) c.name = o.name;
    if (o.kind) {
      c.steps += 1;
      if (typeof o.cost === 'number' && isFinite(o.cost)) c.spent += o.cost; else c.unknown += 1;
      if (o.random) { const h = d.hits[o.kind] = d.hits[o.kind] || { tries: 0, hits: 0 }; h.tries += 1; if (o.hit) h.hits += 1; }
    }
    return c;
  }
  function settle(d, id, patch) { const c = d.crafts.find(x => x.id === id); if (c) { if (patch.status && patch.status !== c.status) c.doneAt = patch.status === 'open' ? 0 : Date.now(); Object.assign(c, patch); } return c || null; }
  /** Real profit of the last n days, day by day (7.0.0). Crafts closed before 7.0.0 have no closing time: their last known time is used. */
  function recent(d, n, now) {
    const t0 = new Date(now || Date.now()); t0.setHours(0, 0, 0, 0); const from = t0.getTime() - (n - 1) * 864e5, days = new Array(n).fill(0); let count = 0;
    for (const c of d.crafts) { const p = profitOf(c), at = c.doneAt || c.at || 0; if (p === null || at < from) continue; const i = Math.min(n - 1, Math.floor((at - from) / 864e5)); days[i] += p; count += 1; }
    return { days, count, profit: days.reduce((a, x) => a + x, 0) };
  }
  const profitOf = c => c.status === 'open' ? null : (c.status === 'sold' ? (typeof c.sell === 'number' ? c.sell : null) : 0) === null ? null : (c.status === 'sold' ? c.sell : 0) - c.spent - (c.buy || 0);
  function summary(d) {
    const done = d.crafts.filter(c => profitOf(c) !== null), by = {};
    let profit = 0, put = 0, wins = 0;
    for (const c of done) { const p = profitOf(c); profit += p; put += c.spent + (c.buy || 0); if (p > 0) wins += 1; const g = by[c.cls || '—'] = by[c.cls || '—'] || { cls: c.cls || '—', n: 0, profit: 0 }; g.n += 1; g.profit += p; }
    const open = d.crafts.filter(c => c.status === 'open');
    return { done: done.length, open: open.length, atWork: open.reduce((t, c) => t + c.spent + (c.buy || 0), 0), profit, put, wins, roi: put > 0 ? profit / put : null, classes: Object.values(by).sort((a, b) => b.profit - a.profit),
      hits: Object.entries(d.hits).map(([kind, h]) => ({ kind, tries: h.tries, hits: h.hits, rate: h.tries ? h.hits / h.tries : null })).sort((a, b) => b.tries - a.tries) };
  }
  const Ledger = { KEY: LKEY, load, save, record, settle, profitOf, summary, recent };

  const Profit = { invest, rate, synergy, defenceShare, defencePotential, checkpoint, payback, economics, signal, worth, Ledger };
  PCL.Profit = Profit;
  if (typeof module !== 'undefined' && module.exports) module.exports = Profit;
})(typeof globalThis !== 'undefined' ? globalThis : this);
