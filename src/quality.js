/* PoE2 Crafting Lab — MODIFIER QUALITY ANALYZER (Modifier Utility Scoring Engine).
 * Gives every explicit modifier one recommendation: KEEP / REPLACE / CONDITIONAL / NEUTRAL (or PENDING for
 * markers and unrevealed mods), with the factors behind it. A rating is never fixed by name: it depends on the
 * item class, the build purpose, side, tier against the best tier for the item level, roll, duplicates, and
 * competition for the slot (a full side with a missing higher-priority target).
 * Sources for the default armour priorities: user's permanent rules (resistances first, mana low, life as Prefix),
 * Brandon "Resistance Capping Armour" and "Finish an Item" (keepers vs junk; random removal hits a keeper with
 * probability keepers/side).
 */
(function (root) {
  'use strict';
  const _T = s => (globalThis.PCL && globalThis.PCL.I18N ? globalThis.PCL.I18N.T(s) : s);
  const PCL = root.PCL = root.PCL || {};
  const Data = PCL.Data || (typeof require !== 'undefined' ? require('./data.js') : null);

  const Bench = PCL.Bench || (typeof require !== 'undefined' ? require('./bench.js') : null);

  const TARGET_MIN = 40, FILLER_MIN = 20;
  const RECS = ['KEEP', 'REPLACE', 'CONDITIONAL', 'NEUTRAL'];
  const OVERRIDES = ['KEEP', 'REPLACE', 'CONDITIONAL', 'NEUTRAL', 'LOCKED'];

  const PURPOSES = {
    unknown: { label: _T('Билд не указан'), note: _T('Life, Mana, Regen, Chaos Res, атрибуты — CONDITIONAL.') },
    life: { label: _T('Life-билд'), note: _T('Maximum Life — ключевой Prefix.') },
    es: { label: _T('Energy Shield-билд'), note: _T('ES/защита важнее Life.') },
    hybrid: { label: _T('Life + ES (гибрид)'), note: _T('Life и защита — оба ключевые.') },
    regen: { label: _T('Life Regeneration-билд'), note: _T('Регенерация — целевая характеристика.') },
    mana: { label: _T('Mana / заклинатель'), note: _T('Maximum Mana — полезна.') },
    mf: { label: 'Magic Find', note: _T('Rarity of Items found — целевой Suffix (Boots, Gloves, Helmets, Rings, Amulets).') }
  };

  // Build archetype (5.6.0): a second axis next to the item purpose — what the character deals damage with.
  const BUILDS = {
    auto: { label: _T('Билд: авто'), note: _T('Приоритеты по классу предмета и уже стоящим модам.') },
    attack_phys: { label: _T('Атака, физ. урон'), note: _T('Физический урон оружия, скорость атаки, крит атак.') },
    attack_ele: { label: _T('Атака, урон стихиями'), note: _T('Урон стихиями оружием (огонь, холод, молния).') },
    caster: { label: _T('Заклинатель'), note: _T('Уровни заклинаний, урон чарами, скорость каста, мана.') },
    minion: { label: _T('Миньоны'), note: _T('Урон и живучесть миньонов, уровни миньонов.') }
  };

  const GROUP = {
    Boots: 'armour', Gloves: 'armour', Helmets: 'armour', 'Body Armours': 'armour', Shields: 'armour', Belts: 'belt',
    Rings: 'jewellery', Amulets: 'jewellery', Weapons: 'weapon', Quivers: 'weapon', Jewels: 'jewel'
  };
  const groupOf = cls => GROUP[cls] || (Data.WEAPON_CLASSES && Data.WEAPON_CLASSES.test(cls || '') ? 'weapon' : 'other');

  // Role of a category per class group (2.3 / 2.4). Purpose adjustments are applied in roleOf().
  const ROLES = {
    armour: { spirit: 'keep', speed: 'keep', defence: 'keep', res_fire: 'keep', res_cold: 'keep', res_lightning: 'keep', res_chaos: 'conditional', life: 'conditional', mana: 'conditional', regen: 'conditional', attribute: 'conditional',
      defence_utility: 'neutral', stun: 'neutral', ailment: 'neutral', utility: 'neutral', rarity: 'neutral', damage: 'replace', speed_attack: 'conditional', speed_cast: 'neutral', crit: 'neutral' },
    belt: { life: 'keep', res_fire: 'keep', res_cold: 'keep', res_lightning: 'keep', res_chaos: 'conditional', defence: 'keep', attribute: 'conditional', mana: 'conditional', regen: 'conditional', stun: 'neutral', utility: 'neutral', rarity: 'neutral', damage: 'conditional' },
    jewellery: { spirit: 'keep', res_fire: 'keep', res_cold: 'keep', res_lightning: 'keep', res_chaos: 'conditional', life: 'keep', attribute: 'conditional', mana: 'conditional', damage: 'conditional', crit: 'conditional', speed_attack: 'conditional', speed_cast: 'conditional', regen: 'conditional', rarity: 'conditional', utility: 'neutral', defence: 'conditional', stun: 'neutral', ailment: 'neutral' },
    weapon: { spirit: 'keep', damage: 'keep', speed_attack: 'keep', crit: 'keep', speed_cast: 'conditional', attribute: 'conditional', utility: 'neutral', mana: 'conditional', life: 'neutral', rarity: 'neutral', ailment: 'neutral', stun: 'neutral', res_fire: 'replace', res_cold: 'replace', res_lightning: 'replace', res_chaos: 'replace', defence: 'replace', regen: 'neutral' },
    jewel: {}, other: {}
  };

  const FOCUS = { defence: 'keep', res_fire: 'conditional', res_cold: 'conditional', res_lightning: 'conditional', res_chaos: 'conditional' };

  /** Purpose-adjusted profile weights (used for the 6/6 target composition too). */
  // 6.2.0: a ring or a pair of gloves is sold to ONE buyer. The strong mods already on it decide which: an attack, a caster or a
  // defence item — then the plan stops asking for the other buyer's mods. Sources: Guides Factory (rings, gloves), unstoppablepoe.com (rings).
  const FLAT_ATTACK = /^Adds .* to Attacks$/, ELE_INC = /increased (Fire|Cold|Lightning|Chaos) Damage$/;
  function styleOf(cls, mods, pool) {
    if (!mods || !/^(Rings|Gloves)$/.test(cls || '')) return null;
    const good = mods.filter(m => { if (!m.tier) return false; const f = pool && pool.families.find(x => x.id === m.family); return m.tier <= Math.max(1, Math.ceil((f ? f.tiers.length : 6) / 2)); }), line = m => (m.lines || []).join(' / ');
    if (cls === 'Rings') {
      if (good.some(m => FLAT_ATTACK.test(line(m)))) return 'attack';
      if (good.some(m => ELE_INC.test(line(m)) || /Cast Speed/.test(line(m)))) return 'caster';
      return null;
    }
    const off = good.filter(m => FLAT_ATTACK.test(line(m)) || /Attack Speed|Critical|to Level of all/.test(line(m))).length;
    return off >= 2 || (off === 1 && good.length === 1) || good.some(m => FLAT_ATTACK.test(line(m))) ? 'attack' : null;
  }

  function profileFor(itemClass, purpose, build, pool, mods) {
    const base = Data.profileFor(itemClass);
    if (!base) return null;
    const p = { label: base.label, prefix: Object.assign({}, base.prefix), suffix: Object.assign({}, base.suffix), purpose: purpose || 'unknown', build: BUILDS[build] ? build : 'auto', itemClass: Data.normalizeClass(itemClass) };
    const g = groupOf(itemClass);
    if (g === 'armour' || g === 'belt') {
      if (purpose === 'es') { if (p.prefix.life !== undefined) p.prefix.life = 30; if (p.prefix.defence !== undefined) p.prefix.defence = Math.max(p.prefix.defence, 85); }
      if (purpose === 'life' && p.prefix.life !== undefined) p.prefix.life = Math.max(p.prefix.life, 85);
      if (purpose === 'hybrid') { if (p.prefix.life !== undefined) p.prefix.life = Math.max(p.prefix.life, 80); if (p.prefix.defence !== undefined) p.prefix.defence = Math.max(p.prefix.defence, 80); }
      if (purpose === 'regen') { p.suffix.regen = 85; if (p.prefix.life !== undefined) p.prefix.life = Math.max(p.prefix.life, 80); }
      if (purpose === 'mana' && p.prefix.mana !== undefined) p.prefix.mana = 70;
    }
    // 6.1.1: armour sells by its finished defence, and a flat Life Prefix takes the place of a defence one. Without an explicit
    // purpose the base decides: Energy Shield only → Life is not a goal; Armour / Evasion → defence first, Life after it.
    const kind = g === 'armour' && Data.defenceKind ? Data.defenceKind(pool) : null; p.baseKind = kind;
    if (kind && p.purpose === 'unknown' && p.prefix.defence !== undefined) {
      p.defenceKind = kind; p.prefix.defence = Math.max(p.prefix.defence, 90);
      // 6.2.1: on Energy Shield boots Life sells (×11 on the trade), on an Energy Shield chest or helmet it is the weakest Prefix
      if (p.prefix.life !== undefined) p.prefix.life = kind.esOnly ? (p.itemClass === 'Boots' ? 60 : 30) : p.itemClass === 'Body Armours' ? 60 : Math.min(p.prefix.life, 70);
      // how many Prefixes the defence takes: all of them on a body armour or an Energy Shield base; on the rest one stays for
      // a Life roll (a random one — never the Essence), on boots next to Movement Speed
      p.defenceSlots = p.itemClass === 'Body Armours' || kind.esOnly ? 3 : p.itemClass === 'Boots' ? 1 : 2;
    }
    const style = p.purpose === 'unknown' ? styleOf(p.itemClass, mods, pool) : null;
    if (style === 'attack' && p.itemClass === 'Gloves') { // offence sells: resistances and Rarity add little to such gloves
      p.style = style; p.defenceKind = null; p.prefix = { damage: 95, defence: 50, life: 45, mana: 10 }; Object.assign(p.suffix, { skill_level: 95, speed_attack: 85, crit: 85, res_fire: 55, res_cold: 55, res_lightning: 55, rarity: 30 });
    }
    if (style && p.itemClass === 'Rings') {
      p.style = style;
      if (style === 'attack') { p.prefix = { damage: 95, life: 55, mana: 10 }; p.suffix.speed_cast = 0; } else { p.prefix = { damage: 85, mana: 65, life: 60 }; Object.assign(p.suffix, { speed_cast: 90 }); }
      p.reject = f => { const t = (f.text || []).join(' / '); return style === 'attack' ? ELE_INC.test(t) : FLAT_ATTACK.test(t); };
    } else if (p.itemClass === 'Rings') p.reject = f => ELE_INC.test((f.text || []).join(' / ')); // no style yet: attack damage has the most buyers
    // 7.1.0: a defence roll of another kind is not a hit on an amulet that already shows its defence (Energy Shield → no Armour %, no Evasion %)
    if (p.itemClass === 'Amulets') {
      const KINDS = [/Energy Shield/i, /Evasion/i, /Armour/i], seen = KINDS.filter(k => (mods || []).some(m => m.category === 'defence' && k.test((m.lines || m.text || []).join(' '))));
      if (seen.length) p.reject = f => f.category === 'defence' && !seen.some(k => k.test((f.text || []).join(' ')));
    }
    // the user's own trade check (classvalue.js) corrects the guides: a mod buyers do not pay for stops being a goal
    for (const e of (Data.marketProofFor ? Data.marketProofFor(p.itemClass, kind) : [])) {
      const w = e.category && p[e.side === 'Prefix' ? 'prefix' : 'suffix']; if (!w || w[e.category] === undefined && e.rel < 0.7) continue;
      // resistances stay the backbone, damage and skill levels depend on the buyer, a middle Life roll never becomes a goal by a T1 price
      if (/^(res|life|damage|skill_level|defence|speed)$|^res_/.test(e.category)) continue;
      const cur = w[e.category] || 0, belowRes = e.side === 'Suffix' && e.resRel && e.rel < e.resRel;
      w[e.category] = e.rel < 0.4 ? Math.min(cur, 45) : e.rel >= 0.7 && !belowRes ? Math.max(cur, 80) : belowRes ? Math.min(cur, 65) : cur; // a Suffix above the resistances only if the trade says so
    }
    // Magic Find: Rarity of Items found becomes a main Suffix where the class can roll it (Essence of Opulence classes)
    if (purpose === 'mf' && /^(Boots|Gloves|Helmets|Rings|Amulets)$/.test(itemClass || '')) p.suffix.rarity = 95;
    // build archetype: only raises weights the class already has (never invents a category for a pool)
    const up = (side, k, v) => { if (p[side][k] !== undefined) p[side][k] = Math.max(p[side][k], v); };
    const down = (side, k, v) => { if (p[side][k] !== undefined) p[side][k] = Math.min(p[side][k], v); };
    if (p.build === 'attack_phys' || p.build === 'attack_ele') { up('suffix', 'speed_attack', 80); up('suffix', 'crit', 70); up('prefix', 'damage', 70); down('suffix', 'speed_cast', 20); }
    if (p.build === 'caster') { up('suffix', 'speed_cast', 85); up('prefix', 'mana', 60); up('suffix', 'mana', 50); down('suffix', 'speed_attack', 20); }
    if (p.build === 'minion') { down('suffix', 'speed_attack', 30); down('suffix', 'speed_cast', 30); }
    return p;
  }

  function roleOf(category, cls, purpose) {
    const g = groupOf(cls);
    let role = (ROLES[g] || {})[category] || (category ? 'neutral' : 'unknown');
    if (g === 'armour' || g === 'belt') {
      if (category === 'life' && (purpose === 'life' || purpose === 'hybrid' || purpose === 'regen')) role = 'keep';
      if (category === 'regen' && purpose === 'regen') role = 'keep';
      if (category === 'mana' && purpose === 'mana') role = 'keep';
    }
    if (category === 'rarity' && purpose === 'mf') role = 'keep';
    // 8.0.0: a focus sits in the weapon group, but it is an off-hand: Energy Shield is what it is bought for and resistances are welcome
    if (Data.normalizeClass(cls) === 'Foci' && FOCUS[category]) role = FOCUS[category];
    return role;
  }

  function normOverride(v) {
    if (!v) return null;
    if (v === 'good') return 'KEEP';
    if (v === 'bad') return 'REPLACE';
    const u = String(v).toUpperCase();
    return OVERRIDES.includes(u) ? u : null;
  }

  /**
   * Classify every mod. ax: { mods (engine assessment), target, capacity, profile, pool }.
   * opts: { purpose, labels (by mod index) }
   */
  /**
   * The worst modifiers (5.7.0 user rule): junk on every piece of gear — always replaced at Varric's Reforging Bench,
   * whatever their tier, never sent to the market check. By family id (RePoE) with a text fallback for items analysed
   * without the snapshot. Mana Regeneration counts only when the build is not a caster.
   */
  const JUNK = [
    { id: 'attr_req', families: ['localattributerequirements', 'globalitemattributerequirements'], re: /reduced Attribute Requirements/i, label: 'снижение требований к атрибутам' },
    { id: 'light_radius', families: ['lightradiusandaccuracy', 'lightradiusandmanaregeneration'], re: /Light Radius/i, label: 'радиус освещения' },
    { id: 'stun_threshold', families: ['stunthreshold', 'increasedstunthreshold', 'increasedstunthresholdifnorecentstun', 'stunthresholdduringparry'], re: /Stun Threshold/i, label: 'порог оглушения' },
    { id: 'thorns', families: ['thorns'], re: /Thorns damage/i, notOn: ['weapon'], label: 'Thorns' },
    { id: 'ailment_on_you', families: ['reducedailmentduration', 'reducedailmentduration_s', 'reducedailmentduration_s_s', 'reducedselfigniteduration'], re: /reduced (Freeze|Ignite|Chill|Poison|Shock|Bleeding) Duration on you/i, label: 'длительность состояний на вас' },
    // 5.8.0 (user rule): life and mana regeneration are never worth a slot — any build, any purpose
    { id: 'life_regen', families: ['liferegeneration', 'liferegenerationrate', 'liferegenerationpluspercentwhilemoving'], re: /^[+]?[\d.]+ Life Regeneration per second$|increased Life Regeneration rate|^Regenerate [\d.]+% of maximum Life per second$/i, label: 'регенерация здоровья' },
    { id: 'mana_regen', families: ['manaregeneration'], re: /increased Mana Regeneration Rate/i, label: 'регенерация маны' }
  ];
  function junkOf(m, a, group, build, purpose) {
    const text = (m.lines || []).join(' / ');
    for (const j of JUNK) {
      const hit = (a.family && j.families.includes(a.family)) || j.re.test(text);
      if (!hit) continue;
      if (j.notOn && j.notOn.includes(group)) continue;
      if (j.unlessBuild && j.unlessBuild.includes(build)) continue;
      if (j.unlessPurpose && j.unlessPurpose.includes(purpose)) continue;
      // a hybrid line that also carries a real stat (e.g. "% Armour / Stun Threshold") is not junk
      if ((m.lines || []).length > 1 && !(m.lines || []).every(l => j.re.test(l) || /Accuracy Rating|Mana Regeneration/.test(l))) continue;
      return j;
    }
    return null;
  }

  function classify(item, ax, opts = {}) {
    const purpose = opts.purpose || 'unknown';
    const labels = opts.labels || {};
    const pool = ax.pool;
    const ilvl = item.itemLevel;
    // Slot competition is judged against the FINAL capacity: a Normal / Magic item becomes Rare (3+3 on armour) before any
    // replacement matters, so "the only Suffix slot of a Magic item is taken" is not competition (root cause of
    // Dextral Annulment being suggested on Magic items before an Essence).
    const finalCap = item.rarity === 'Rare' ? null : Data.capacityFor(item.itemClass, 'Rare');
    const maxOf = side => finalCap ? (side === 'Prefix' ? finalCap.maxPrefixes : finalCap.maxSuffixes) : (side === 'Prefix' ? ax.capacity.maxPrefixes : ax.capacity.maxSuffixes);
    const full = side => { const mx = maxOf(side); return mx !== null && mx !== undefined && (side === 'Prefix' ? ax.capacity.prefixes : ax.capacity.suffixes) >= mx; };
    const missingOn = side => (ax.target[side] || []).filter(s => s.category && (s.existing === null || s.existing === undefined) && s.kind !== 'open' && s.weight >= TARGET_MIN);
    const out = [];
    // 7.5.0: what a random mod of the bench is worth against each mod of this item (bench.js)
    const benchOK = Bench && Bench.available(item), junkFam = f => JUNK.some(j => j.families.includes(f.id) || ((f.text || []).length === 1 && j.re.test(f.text[0].replace(/#/g, '10'))));
    for (const a of ax.mods) {
      const m = item.mods[a.index];
      const factors = { itemClass: item.itemClass, group: groupOf(item.itemClass), purpose, side: a.side, category: a.category, tier: a.tier, bestTierAtIlvl: a.bestTierAtIlvl };
      const reasons = [];
      const user = normOverride(labels[a.index]);
      if (a.verdict === 'pending' || m.marker || m.unrevealed) {
        out.push({ index: a.index, rec: 'PENDING', score: null, reasons: [_T('Маркер / Unrevealed — оценивается после Reveal или Reforging.')], factors, replaceable: false, locked: false, user: null });
        continue;
      }
      const u = a.weight || 0;
      factors.utility = u;
      // tier quality among the tiers this item level can roll (0 = worst, 1 = best available)
      let tq = 0.5;
      const fam = pool && a.family ? pool.families.find(f => f.id === a.family) : null;
      if (fam && a.tier) {
        const avail = fam.tiers.filter(t => !ilvl || t.ilvl <= ilvl).map(t => t.tier).sort((x, y) => x - y);
        const idx = avail.indexOf(a.tier);
        tq = avail.length <= 1 ? 1 : idx < 0 ? 0 : 1 - idx / (avail.length - 1);
        factors.tiersAvailable = avail.length;
      } else if (a.tier === 1 || a.tier === 2) tq = a.tier === 1 ? 1 : 0.75; // tier from the game's own Advanced text when the pool is not loaded
      factors.tierQuality = Math.round(tq * 100) / 100;
      const roll = a.rollQuality === null || a.rollQuality === undefined ? 0.5 : a.rollQuality;
      factors.rollQuality = Math.round(roll * 100) / 100;
      const missing = a.side ? missingOn(a.side) : [];
      const better = missing.filter(s => s.weight > u + 15);
      const competition = !!a.side && full(a.side) && better.length > 0;
      factors.competition = competition; factors.competitionFor = better.map(s => s.category);
      // "Duplicate" = the same bonus (same stat text with the numbers removed), not merely the same broad category:
      // Life Leech and Mana on Kill are both 'recovery' but are different bonuses.
      const tpl = mm => (mm.lines || []).join('|').replace(/[+-]?\d+(\.\d+)?(\(\d+(\.\d+)?-\d+(\.\d+)?\))?/g, '#').toLowerCase();
      const dup = item.mods.some((o, i) => i !== a.index && o.side === a.side && o.category === a.category && a.category && o.tier && a.tier && o.tier < a.tier && tpl(o) === tpl(m) && !['res_fire', 'res_cold', 'res_lightning', 'defence'].includes(a.category));
      factors.duplicate = dup;
      factors.upgradePotential = a.tierGap !== null && a.tierGap !== undefined && a.tierGap > 0;
      let role = roleOf(a.category, item.itemClass, purpose);
      // Data first: a mod that rolled on this base (in its pool, or tiered by the game's own Advanced text) is never
      // "wrong for the class" — e.g. "Adds # Fire damage to Attacks" on gloves. The hand-made table only lowers priority.
      const legal = !!fam || !!a.tier;
      // 6.2.0: what the profile of this very item wants (weight ≥ 70) is a keeper, whatever the general table says; Life has its own rules
      if (u >= 70 && a.category !== 'life' && (role === 'neutral' || role === 'conditional')) role = 'keep';
      if (role === 'replace' && legal) { role = 'conditional'; factors.roleFromTable = 'replace'; }
      factors.role = role;
      const score = Math.round(u * (0.6 + 0.25 * tq + 0.15 * roll));
      // User rule (5.6.2, most items): resistances beat attributes. On armour, belts and jewellery an attribute Suffix is
      // junk while an elemental resistance is still missing and can roll there — it goes to Varric's Reforging Bench.
      const ELE = ['res_fire', 'res_cold', 'res_lightning'];
      let resistRule = false;
      if (a.category === 'attribute' && a.side === 'Suffix' && ['armour', 'belt', 'jewellery'].includes(groupOf(item.itemClass))) {
        const missingRes = ELE.filter(c => !item.mods.some(x => x.category === c));
        const canRoll = !pool || pool.families.some(f => f.side === 'Suffix' && missingRes.includes(f.category));
        if (missingRes.length && canRoll) { resistRule = true; factors.resistRule = missingRes; }
      }
      let rec;
      const L = c => Data.CATEGORY_LABELS[c] || c;
      const junk = m.fractured ? null : junkOf(m, a, factors.group, opts.build || 'auto', purpose);
      if (junk) factors.junk = junk.id;
      if (role === 'unknown') { rec = 'NEUTRAL'; reasons.push(_T('Мод не распознан — оценить нельзя.')); }
      else if (role === 'keep') {
        if (tq >= 0.35 || (fam && fam.tiers.filter(t => !ilvl || t.ilvl <= ilvl).length <= 2)) { rec = 'KEEP'; reasons.push(L(a.category) + _T(' — приоритет профиля ') + (factors.group === 'armour' ? _T('брони') : factors.group) + (a.tier ? ', T' + a.tier : '') + '.'); }
        else { rec = 'CONDITIONAL'; reasons.push(_T('Полезный тип (') + L(a.category) + _T('), но тир низкий для iLvl — оставить, пока нечем заменить; кандидат на улучшение.')); }
      } else if (role === 'conditional') {
        if (a.category === 'regen' && purpose !== 'regen') {
          if (tq < 0.5) { rec = 'REPLACE'; reasons.push(_T('Низкоуровневая Life Regeneration') + (a.tier ? ' (T' + a.tier + ')' : '') + _T(' — на стандартной броне низкий приоритет. Если регенерация — цель билда, выберите назначение «Life Regeneration».')); }
          else if (competition) { rec = 'REPLACE'; reasons.push(_T('Регенерация занимает Suffix, нужный для: ') + better.map(s => L(s.category)).join(', ') + '.'); }
          else { rec = 'CONDITIONAL'; reasons.push(_T('Life Regeneration полезна только для отдельных билдов — зависит от назначения предмета.')); }
        } else if (a.category === 'life') {
          rec = purpose === 'es' && competition ? 'REPLACE' : 'CONDITIONAL';
          reasons.push(purpose === 'es' ? _T('ES-билд: Maximum Life вторична') + (competition ? _T(' и занимает Prefix, нужный для ') + better.map(s => L(s.category)).join(', ') : '') + '.' : _T('Maximum Life — не мусор: ключевой Prefix на Life-билде. Билд не указан — CONDITIONAL.'));
        } else if (a.category === 'res_chaos') { rec = 'CONDITIONAL'; reasons.push(_T('Chaos Resistance полезна, но не обязательна — без данных о персонаже не удаляется автоматически.')); }
        else if (competition) { rec = 'REPLACE'; reasons.push(L(a.category) + _T(' занимает ') + a.side + _T(', нужный для более ценной характеристики: ') + better.map(s => L(s.category)).join(', ') + '.'); }
        else { rec = 'CONDITIONAL'; reasons.push(L(a.category) + _T(' — зависит от билда.')); }
      } else if (role === 'neutral') {
        if (competition) { rec = 'REPLACE'; reasons.push(L(a.category) + _T(' занимает слот, нужный для: ') + better.map(s => L(s.category)).join(', ') + '.'); }
        else if (u < FILLER_MIN && tq >= 0.75) { rec = 'CONDITIONAL'; reasons.push(L(a.category) + (a.tier ? ' T' + a.tier : '') + _T(' — сильный тир. Профилю класса не нужен, но полезен для отдельных билдов; удалять стоит только если слот понадобится для цели.')); }
        else if (u < FILLER_MIN) { rec = 'REPLACE'; reasons.push(L(a.category) + _T(' — малополезно для этого класса.')); }
        else { rec = 'NEUTRAL'; reasons.push(L(a.category) + _T(' — не влияет на текущую стратегию; слот не нужен более ценной цели.')); }
      } else { rec = 'REPLACE'; reasons.push(L(a.category) + _T(' — не подходит этому классу предмета (') + factors.group + ').'); }
      if (junk) { rec = 'REPLACE'; reasons.length = 0; reasons.push(_T('Один из худших модов (') + _T(junk.label) + _T(') — заменяется через Varric\'s Reforging Bench без проверки рынка.')); }
      else if (resistRule) { rec = 'REPLACE'; reasons.length = 0; reasons.push(L(a.category) + (a.tier ? ' T' + a.tier : '') + _T(' — сопротивления ценнее характеристик: этот Suffix лучше занять недостающим сопротивлением (') + factors.resistRule.map(L).join(', ') + _T('). Замена — через Varric\'s Reforging Bench.')); }
      // A weak filler that blocks a target (6.0.0): more valuable mods are still missing on this side than there are free
      // slots, so filling the rest would leave this slot dead. It goes to the bench BEFORE Exalted Orbs are spent.
      const freeHere = a.side === 'Prefix' ? ax.capacity.freePrefixes : a.side === 'Suffix' ? ax.capacity.freeSuffixes : null;
      if (!junk && !resistRule && rec !== 'REPLACE' && role !== 'keep' && item.rarity === 'Rare' && a.tier && (a.category === 'life' && ax.profile && ax.profile.defenceKind ? tq < 0.75 : u < 40 && tq < 0.5) && typeof freeHere === 'number' && better.length > freeHere) {
        rec = 'REPLACE'; factors.blocksTarget = better.map(x => x.category); reasons.length = 0;
        reasons.push(L(a.category) + ' T' + a.tier + _T(' — слабый мод занимает слот, а недостающих целей больше, чем свободных мест: ') + [...new Set(better.map(x => L(x.category)))].join(', ') + '.');
      }
      // 6.1.0: a mod that sells on this class is kept; with an unknown tier it is at least never removed automatically.
      if (!junk && a.valued) { rec = 'KEEP'; reasons.length = 0; reasons.push(L(a.category) + ' T' + a.tier + _T(' — за этот мод на этом слоте платят, оставить.')); factors.valued = true; }
      else if (!junk && a.tradeValue && !a.tier && rec === 'REPLACE') { rec = 'NEUTRAL'; reasons.length = 0; reasons.push(L(a.category) + _T(' — ценный тип мода, но тир не распознан: скопируйте предмет через Ctrl+Alt+C.')); }
      // Tier floor (universal rule, not per item): a strong tier — top quarter of what this item level can roll, or
      // T1/T2 from the game text — is never junk. Profile competition alone does not make it REPLACE; the user decides.
      const strong = tq >= 0.75;
      factors.strongTier = strong;
      // "Under question" (5.7.0): a strong mod that a more valuable mod could replace — the market check (trade prices of
      // the item now, with a better mod, and without this mod) decides. Until it has run: resist rule → REPLACE,
      // otherwise the tier floor below (CONDITIONAL).
      if (!junk && !m.fractured && strong && a.side) {
        if (resistRule) factors.question = { kind: 'resist', good: factors.resistRule.slice() };
        else if (competition && rec === 'REPLACE') factors.question = { kind: 'target', good: better.map(x => x.category) };
      }
      if (rec === 'REPLACE' && strong && !dup && !resistRule && !junk) { rec = 'CONDITIONAL'; reasons.length = 0; reasons.push(L(a.category) + (a.tier ? ' T' + a.tier : '') + _T(' — сильный тир, это не мусор. Удаляется только по вашему решению: если мод вам не нужен, замените его сами через Forgemark (вы выбираете мод).')); }
      if (dup && rec !== 'KEEP') reasons.push(_T('Дублирует бонус с лучшим тиром.'));
      if (factors.upgradePotential && rec === 'KEEP') reasons.push(_T('Можно улучшить: лучший тир на этом iLvl — T') + a.bestTierAtIlvl + '.');
      // 7.5.0 (player report): the bench works once, so every mod that is worse than a random one goes there together — also a weak
      // roll of a wanted kind (+12% Fire Resistance), which used to stay because its category is in the profile. A mod near the
      // line is a question for the trade.
      const bj = benchOK && !(m.desecrated || m.crafted) && role !== 'unknown' ? Bench.judge(item, a, { pool, profile: ax.profile, isJunk: !!junk, junk: junkFam }) : null;
      if (bj) {
        factors.bench = bj;
        if (!junk && !a.valued && !strong && rec !== 'REPLACE') {
          if (Bench.pays(bj) && bj.value >= Bench.DECENT) {
            const w = (ax.profile || {})[a.side === 'Prefix' ? 'prefix' : 'suffix'] || {}, g = Object.keys(w).filter(c => w[c] >= 60);
            rec = 'CONDITIONAL'; factors.ask = true; factors.askMid = true; if (g.length && !factors.question) factors.question = { kind: 'weak', good: g };
            reasons.length = 0; reasons.push(L(a.category) + (a.tier ? ' T' + a.tier : '') + _T(' — средний ролл, можно оставить. Верстак Varric в среднем даёт больше, но этот мод вы потеряете точно: сравните цены в «Проверке замены».'));
          } else if (Bench.pays(bj)) { rec = 'REPLACE'; factors.weakRoll = true; reasons.length = 0; reasons.push(L(a.category) + (a.tier ? ' T' + a.tier : '') + _T(' — слабый ролл: случайный мод с верстака Varric в среднем лучше. Перековка одна, поэтому отметьте его вместе с остальными.')); }
          else if (bj.gain > -Bench.CLOSE && a.side && full(a.side) && !factors.question) { const g = Object.keys((ax.profile || {})[a.side === 'Prefix' ? 'prefix' : 'suffix'] || {}).filter(c => ax.profile[a.side === 'Prefix' ? 'prefix' : 'suffix'][c] >= 60); if (g.length) factors.question = { kind: 'weak', good: g }; }
        }
      }
      // A strong attribute while a resistance is missing (user rule: the trade decides). Before 7.5.0 it was sent to the bench unasked,
      // ahead of really bad mods; now it waits for the price check.
      if (resistRule && strong && !junk && benchOK && rec === 'REPLACE') {
        rec = 'CONDITIONAL'; factors.ask = true; reasons.length = 0;
        reasons.push(L(a.category) + (a.tier ? ' T' + a.tier : '') + _T(' — хороший ролл, можно оставить. Сопротивление ценнее (') + factors.resistRule.map(L).join(', ') + _T('), но выпадет ли оно, неизвестно: сравните цены в «Проверке замены».'));
      }
      // A high tier of a kind this item is not bought for (T3 Accuracy on a helmet, T1 Mana on boots): never marked unasked, but the
      // player is told before the only Reforging.
      if (rec === 'CONDITIONAL' && strong && !junk && !resistRule && !dup && bj && bj.value < Bench.LOW && Bench.pays(bj)) {
        const w = (ax.profile || {})[a.side === 'Prefix' ? 'prefix' : 'suffix'] || {}, g = Object.keys(w).filter(c => w[c] >= 60);
        if (g.length) { factors.ask = true; factors.askLow = true; if (!factors.question) factors.question = { kind: 'target', good: g }; }
      }
      // Market check verdict (5.7.0): measured trade prices override the heuristic for a mod under question.
      const mv = factors.question && opts.market && opts.market[a.index];
      if (mv && (mv.code === 'replace' || mv.code === 'keep' || mv.code === 'risk')) {
        factors.market = mv;
        rec = mv.code === 'replace' ? 'REPLACE' : mv.code === 'keep' ? 'KEEP' : 'CONDITIONAL';
        reasons.unshift(_T('Рынок: ') + mv.text);
      }
      // Fractured mods cannot be removed by any method.
      const auto = rec;
      if (m.fractured && rec === 'REPLACE') { rec = 'NEUTRAL'; reasons.push(_T('Fractured — удалить нельзя.')); }
      let locked = false;
      if (user) { if (user === 'LOCKED') { locked = true; rec = 'KEEP'; } else rec = user; reasons.unshift(_T('Рекомендация изменена вручную: ') + user + _T(' (авто: ') + auto + ').'); }
      out.push({ index: a.index, rec, auto, score, reasons, factors, replaceable: rec === 'REPLACE' && !m.fractured && !locked, locked, user });
    }
    return out;
  }

  /**
   * Compare every way to replace one chosen modifier (2.6). Model odds use the declared equal-weight-per-tier model;
   * game probabilities stay Unknown. Never presents Reforging as a guaranteed swap.
   */
  function replacementOptions(item, an, index) {
    const m = item.mods[index];
    if (!m) return { ok: false, reason: _T('Нет такого модификатора.') };
    if (m.fractured) return { ok: false, reason: _T('Fractured-мод удалить нельзя.') };
    const pool = item.pool;
    const side = m.side;
    const q = (an.quality || []).find(x => x.index === index) || {};
    const keepers = (an.quality || []).filter(x => x.index !== index && (x.rec === 'KEEP' || x.locked) && item.mods[x.index] && item.mods[x.index].side === side && !item.mods[x.index].fractured);
    const lockedSide = keepers.filter(x => x.locked);
    const sideMods = item.mods.filter(x => x.side === side && !x.fractured && !x.marker);
    const needs = {};
    for (const s of (an.target[side] || [])) if (s.category && (s.existing === null || s.existing === undefined || s.existing === index) && s.kind !== 'open') needs[s.category] = true;
    const present = new Set(item.mods.filter((x, i) => i !== index).map(x => x.group).filter(Boolean));
    const outcomes = (minLevel, sides) => {
      if (!pool) return null;
      const rows = [];
      for (const f of pool.families) {
        if (!sides.includes(f.side) || present.has(f.group)) continue;
        const tiers = f.tiers.filter(t => (!item.itemLevel || t.ilvl <= item.itemLevel) && t.ilvl >= (minLevel || 0));
        if (tiers.length) rows.push({ family: f.id, side: f.side, category: f.category, label: (Data.TEXT[f.id] || [f.id]).join(' / '), tiers: tiers.length, bestTier: tiers[0].tier, useful: !!(f.side === side && needs[f.category]) });
      }
      const W = rows.reduce((t, r) => t + r.tiers, 0);
      rows.forEach(r => { r.p = W ? r.tiers / W : 0; });
      rows.sort((a, b) => b.p - a.p);
      return { rows, pUseful: rows.filter(r => r.useful).reduce((t, r) => t + r.p, 0), unwanted: rows.filter(r => !r.useful).map(r => r.label) };
    };
    const options = [];
    const hasFractured = item.mods.some(x => x.fractured);
    for (const f of Data.forgeFor(item.itemClass, item.itemLevel).filter(x => x.kind === 'forgemark')) {
      const o = outcomes(f.minModLevel || 0, [side]);
      const blocked = hasFractured ? _T('На предмете уже есть Fractured-мод — Forgemark нельзя.') : item.reforged ? _T('Предмет уже прошёл Reforging.') : null;
      options.push({ id: 'forgemark:' + f.id, method: 'forgemark', name: f.name + ' → ' + (f.grade === 'perfect' ? 'Perfect ' : f.grade === 'greater' ? 'Greater ' : '') + 'Forgemark → Reforging',
        components: [f.id, 'conquerors_reforging_bench'], targeted: true, blocked, pUseful: o ? o.pUseful : null, outcomes: o, pLoseKeeper: 0,
        notes: [_T('Удаляет именно выбранный мод.'), _T('Результат Reforging случаен') + (f.minModLevel ? _T(' (уровень мода ≥ ') + f.minModLevel + ')' : '') + _T(' и становится Fractured — его потом нельзя убрать, даже если он нецелевой.'), _T('Сторона результата = сторона заменённого мода (допущение: источники это прямо не подтверждают).'), _T('Reforging — один раз на предмет.')] });
    }
    const levels = item.mods.filter(x => !x.fractured).map(x => x.modLevel);
    const lowest = levels.every(v => v !== null && v !== undefined) ? Math.min(...levels) : null;
    const uniqueLowest = lowest !== null && m.modLevel === lowest && item.mods.filter(x => !x.fractured && x.modLevel === lowest).length === 1;
    if (item.rarity === 'Rare') {
      const o = outcomes(0, ['Prefix', 'Suffix']);
      options.push({ id: 'whittling', method: 'whittling', name: 'Omen of Whittling + Chaos Orb', components: ['omen-whittling', 'chaos'], targeted: uniqueLowest, blocked: uniqueLowest ? null : _T('Выбранный мод не единственный с минимальным уровнем — Whittling удалит другой.'), pUseful: o ? o.rows.filter(r => r.useful).reduce((t, r) => t + r.p, 0) : null, outcomes: o, pLoseKeeper: 0,
        notes: [_T('Удаляет мод с самым низким уровнем, затем добавляет случайный мод (любая сторона).')] });
      const pickP = sideMods.length ? 1 / sideMods.length : 0;
      const oe = outcomes(0, ['Prefix', 'Suffix']);
      options.push({ id: 'erasure', method: 'erasure', name: (side === 'Prefix' ? 'Sinistral' : 'Dextral') + ' Erasure + Chaos Orb', components: [side === 'Prefix' ? 'omen-sinistral-erasure' : 'omen-dextral-erasure', 'chaos'], targeted: false, pHitChosen: pickP,
        pUseful: oe ? oe.rows.filter(r => r.useful).reduce((t, r) => t + r.p, 0) : null, outcomes: oe, pLoseKeeper: sideMods.length ? keepers.length / sideMods.length : 0, notes: [_T('Удаляет случайный ') + side + _T(' (риск ') + keepers.length + _T(' из ') + sideMods.length + _T(' — ценный), затем добавляет случайный мод.')] });
      options.push({ id: 'annul', method: 'annul', name: (side === 'Prefix' ? 'Sinistral' : 'Dextral') + ' Annulment + Orb of Annulment', components: [side === 'Prefix' ? 'omen-sinistral-annulment' : 'omen-dextral-annulment', 'annul'], targeted: false, pHitChosen: pickP, pUseful: null, pLoseKeeper: sideMods.length ? keepers.length / sideMods.length : 0,
        notes: [_T('Только удаляет случайный ') + side + _T('; слот потом заполняется отдельно.')] });
      if (!item.mods.some(x => x.crafted)) options.push({ id: 'crystallisation', method: 'crystallisation', name: (side === 'Prefix' ? 'Sinistral' : 'Dextral') + ' Crystallisation + Perfect Essence', components: [side === 'Prefix' ? 'omen-sinistral-crystallisation' : 'omen-dextral-crystallisation', 'essence'], targeted: false, pHitChosen: pickP, pUseful: 1, deterministicAdd: true, pLoseKeeper: sideMods.length ? keepers.length / sideMods.length : 0,
        notes: [_T('Удаляет случайный ') + side + _T(', добавляет гарантированный мод Essence (crafted, лимит 1 на предмет).')] });
    }
    // Recommendation: targeted and unblocked first, then lowest chance to lose a keeper, then highest model usefulness.
    const value = o => (o.blocked ? -10 : 0) + (o.targeted ? 2 : (o.pHitChosen || 0)) - 3 * (o.pLoseKeeper || 0) + (o.pUseful || 0);
    options.forEach(o => { o.value = Math.round(value(o) * 1000) / 1000; });
    const ranked = options.slice().sort((a, b) => b.value - a.value);
    const best = ranked.find(o => !o.blocked) || null;
    let verdict;
    if (!best) verdict = _T('Подходящего способа замены нет.');
    else if (best.method === 'forgemark') verdict = _T('Forgemark оправдан: он удаляет именно этот мод и не трогает ') + (keepers.length ? keepers.length + _T(' ценных мод(а) на стороне ') + side : _T('остальные моды')) + _T('. Но замена не гарантирована: модельная доля полезных исходов ') + (best.pUseful === null ? _T('неизвестна') : Math.round(best.pUseful * 100) + '%') + _T(', а нецелевой результат станет Fractured.');
    else if (best.targeted) verdict = best.name + _T(' удаляет именно этот мод (он единственный с минимальным уровнем) — дешевле Forgemark и результат не фиксируется как Fractured.');
    else verdict = best.name + _T(': случайное удаление на стороне ') + side + _T('; шанс задеть ценный мод ') + Math.round((best.pLoseKeeper || 0) * 100) + '%.';
    return { ok: true, index, mod: m.lines.join(' / '), side, rec: q.rec || null, keepers: keepers.length, locked: lockedSide.length, options: ranked, best, verdict,
      basis: Data.WEIGHT_MODEL ? Data.WEIGHT_MODEL.note : 'equal weight per tier', gameProbability: 'unknown' };
  }

  const Quality = { JUNK, junkOf, classify, replacementOptions, profileFor, roleOf, groupOf, PURPOSES, BUILDS, RECS, OVERRIDES, normOverride };
  PCL.Quality = Quality;
  if (typeof module !== 'undefined' && module.exports) module.exports = Quality;
})(typeof globalThis !== 'undefined' ? globalThis : this);
