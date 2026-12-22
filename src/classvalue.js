/*
 * What makes each item class expensive (6.2.0) — guides first, the trade site second.
 *
 * CLASSES: one record per item type: the core a buyer pays for, what raises the price, what does not, the Magic → Rare step,
 * price evidence (always with its source and date) and CLAIMS — guide statements that a trade search can check.
 * check(): on the user's click the desktop app runs ordinary price checks (pricecheck.js, the same service and limits):
 *   the profile item, then the same item + the claimed mod. ratio = median asking price with the mod ÷ without it.
 * 6.2.1: any extra mod narrows the search and raises the price, so "×4" alone proves little. Mods are RANKED against the best one of the
 * same item, a difference below MIN_GAIN is noise, and only a roll as good as the tested one gets the value (Data.setMarketProof).
 */
(function (root) {
  'use strict';
  const PCL = root.PCL = root.PCL || {};
  const Data = PCL.Data;
  const L = (uk, en) => ({ uk, en });
  const GF = 'https://guides-factory.com/guides/', UN = 'https://unstoppablepoe.com/en/guides/', RB = 'https://rankedboost.com/path-of-exile-2/crafting/', CC = 'https://conquestcapped.com/guides/path-of-exile-2/', FUN = 'https://poe2fun.com/guides/profitable-crafting-guide', MOB = 'https://mobalytics.gg/poe-2/guides/';
  const P = 'Prefix', S = 'Suffix';
  const c = (id, side, category, line, uk, en) => ({ id, side, category, line, label: L(uk, en) });
  const RES2 = c('res', S, 'res', '+38% to Lightning Resistance', 'ще один опір', 'one more resistance');
  const DEF = c('def', P, 'defence', null, '+25% захисту', '+25% defence');
  const RAR = c('rarity', S, 'rarity', '17% increased Rarity of Items found', 'Rarity T1', 'T1 Rarity');
  const dps = (v, extra) => ({ properties: ['Quality: +20%', 'Physical Damage: ' + v + '-' + v, 'Attacks per Second: 1.00'], lines: extra || [] });
  // martial weapons share one buyer question: physical DPS, then skill levels and critical chance
  const weapon = (id, cls, cat, base, two, lvl, more) => Object.assign({
    id, cls, tradeCategory: cat, base, profile: dps(two ? 550 : 400), profileLabel: L('фіз. DPS від ' + (two ? 500 : 360), 'physical DPS from ' + (two ? 500 : 360)),
    core: L(['% Physical + плоский Physical + гібрид із Accuracy', 'Attack Speed'], ['% Physical + flat Physical + the Accuracy hybrid', 'Attack Speed']),
    plus: L(['+' + lvl[1] + ' до рівня ' + lvl[0] + ' Skills', 'Critical Hit Chance'], ['+' + lvl[1] + ' to Level of ' + lvl[0] + ' Skills', 'Critical Hit Chance']),
    minus: L(['окремий Accuracy, лич, регенерація, вимоги'], ['separate Accuracy, leech, on-kill mods, requirements']),
    rare: L('Greater Essence of Abrasion — гарантований плоский Physical; далі Perfect Essence of Battle (+' + (two ? 3 : 2) + ' Attack Skills). Дорога база: Perfect Regal.', 'Greater Essence of Abrasion for a guaranteed flat Physical; then Perfect Essence of Battle (+' + (two ? 3 : 2) + ' Attack Skills). Expensive base: Perfect Regal.'),
    evidence: [{ uk: 'Ціну зброї дає DPS; у прайс-чеку окремо дивляться фіз. DPS, крит і рівні вмінь.', en: 'A weapon is priced by DPS; physical DPS, crit and skill levels are checked separately.', url: UN + 'trade/', src: 'unstoppablepoe.com', date: '2026-11-28', patch: '—' },
      { uk: 'Орієнтир «варто продавати» — близько 500 фіз. DPS.', en: 'A rule of thumb for “worth selling” is about 500 physical DPS.', url: CC + 'weapon-crafting/', src: 'ConquestCapped', date: '2026-12-21', patch: '1.0' }],
    guides: ['cc-weapons-1-0'], page: null,
    claims: [c('dps', P, null, null, '+25% фіз. DPS', '+25% physical DPS'), c('skill', S, 'skill_level', '+' + lvl[1] + ' to Level of all ' + lvl[0] + ' Skills', '+' + lvl[1] + ' ' + lvl[0] + ' Skills', '+' + lvl[1] + ' ' + lvl[0] + ' Skills'), c('crit', S, 'crit', '55% increased Critical Hit Chance', 'Critical Hit Chance T1–T2', 'Critical Hit Chance T1–T2')]
  }, more);

  const CLASSES = [
    { id: 'body_es', kind: 'es', cls: 'Body Armours', name: L('Нагрудник · Energy Shield', 'Body armour · Energy Shield'), tradeCategory: 'armour.chest', base: 'Vile Robe', profile: { properties: ['Quality: +20%', 'Energy Shield: 800'], lines: ['+70% to Fire Resistance'] }, profileLabel: L('ES від 720, опір від 63%', 'ES from 720, resistance from 63%'),
      core: L(['три захисні Prefix (плоский, %, гібрид) або Spirit замість гібрида', 'три високі опори'], ['three defence Prefixes (flat, %, hybrid), or Spirit in place of the hybrid', 'three high resistances']), plus: L(['Spirit T1 (57–61)', 'ES Recharge Rate'], ['Spirit T1 (57–61)', 'ES Recharge Rate']), minus: L(['Life середнього тиру: найслабший Prefix', 'Thorns'], ['middle-tier Life: the weakest Prefix', 'Thorns']),
      rare: L('Essence на опір (Suffix), Prefix під захист. На дорогій базі — Perfect Regal.', 'A resistance Essence (Suffix), Prefixes for defence. On an expensive base, a Perfect Regal.'),
      evidence: [{ uk: 'Перевірка на трейді (Conquerors of Wraeclast): ES від 720 і один опір — 6 Chaos; з Spirit T1 413, із ще одним опором 110, із Life 130 лише 28.', en: 'Trade check (Conquerors of Wraeclast): ES from 720 with one resistance 6 Chaos; with T1 Spirit 413, with one more resistance 110, with Life 130 only 28.', url: 'https://www.pathofexile.com/trade2', src: 'trade', date: '2026-12-22', patch: '1.0' }, { uk: '1169 ES і 133% опорів: витрачено ≈180–200, виставлено за 399 Divine.', en: '1,169 ES and 133% resistances: about 180–200 Divine spent, listed at 399.', url: GF + 'poe2-body-armour-crafting-guide', src: 'Guides Factory', date: '2026-12-15', patch: '1.0' }], guides: ['gf-body-armour'], page: RB + 'how-to-craft-body-armour/',
      claims: [DEF, c('spirit', P, 'spirit', '+58 to Spirit', 'Spirit T1', 'T1 Spirit'), c('life', P, 'life', '+130 to maximum Life', 'Life 130', 'Life 130'), RES2] },
    { id: 'body_ev', kind: 'other', cls: 'Body Armours', name: L('Нагрудник · Evasion', 'Body armour · Evasion'), tradeCategory: 'armour.chest', base: 'Slipstrike Vest', profile: { properties: ['Quality: +20%', 'Evasion Rating: 2400'], lines: ['+70% to Fire Resistance'] }, profileLabel: L('Evasion від 2160, опір від 63%', 'Evasion from 2,160, resistance from 63%'),
      core: L(['три Prefix на Evasion', 'опори'], ['three Evasion Prefixes', 'resistances']), plus: L(['Spirit T1', 'Life T1 (225+)', 'Deflection'], ['T1 Spirit', 'T1 Life (225+)', 'Deflection']), minus: L(['Thorns', 'Life нижче 200'], ['Thorns', 'Life below 200']),
      rare: L('Essence на опір, далі Exalted у Prefix.', 'A resistance Essence, then Exalted Orbs into the Prefixes.'), evidence: [{ uk: 'Перевірка на трейді: база 7 Chaos; Spirit T1 — 551, Life T1 (230) — 138, ще один опір — 55.', en: 'Trade check: the base 7 Chaos; T1 Spirit 551, T1 Life (230) 138, one more resistance 55.', url: 'https://www.pathofexile.com/trade2', src: 'trade', date: '2026-12-22', patch: '1.0' }, { uk: '3646 Evasion при 30% якості виставлено за 680 Divine.', en: '3,646 Evasion at 30% quality was listed at 680 Divine.', url: GF + 'poe2-body-armour-crafting-guide', src: 'Guides Factory', date: '2026-12-15', patch: '1.0' }], guides: ['gf-body-armour'], page: RB + 'how-to-craft-body-armour/',
      claims: [DEF, c('spirit', P, 'spirit', '+58 to Spirit', 'Spirit T1', 'T1 Spirit'), c('life', P, 'life', '+230 to maximum Life', 'Life T1', 'T1 Life'), RES2] },
    { id: 'helmet', kind: 'es', cls: 'Helmets', name: L('Шолом · Energy Shield', 'Helmet · Energy Shield'), tradeCategory: 'armour.helmet', base: 'Ancestral Tiara', profile: { properties: ['Quality: +20%', 'Energy Shield: 480'], lines: ['+40% to Fire Resistance'] }, profileLabel: L('ES від 432, опір від 36%', 'ES from 432, resistance from 36%'),
      core: L(['три Prefix на ES; ціль 600+ ES'], ['three ES Prefixes; the goal is 600+ ES']), plus: L(['+2 Minion Skills', 'Critical Hit Chance', 'опори', 'Rarity — слабко'], ['+2 Minion Skills', 'Critical Hit Chance', 'resistances', 'Rarity — weakly']), minus: L(['Accuracy, Intelligence, плоский Life'], ['Accuracy, Intelligence, flat Life']),
      rare: L('Essence на опір, якого бракує. Гайд радить Opulence (Rarity T1), але на трейді опір додає вдвічі більше.', 'An Essence of a missing resistance. The guide advises Opulence (T1 Rarity), but on the trade a resistance adds twice as much.'),
      evidence: [{ uk: 'Перевірка на трейді: ES від 432 — 16 Chaos; +2 Minion 110, крит 90, ще один опір 55, Rarity лише 28.', en: 'Trade check: ES from 432 is 16 Chaos; +2 Minion 110, crit 90, one more resistance 55, Rarity only 28.', url: 'https://www.pathofexile.com/trade2', src: 'trade', date: '2026-12-22', patch: '1.0' }, { uk: 'Продажі автора за вересень: тіари 412–698 Divine; дешевий шолом із подвійною Rarity — 190 при витратах 50–60.', en: 'The author\'s September sales: tiaras at 412–698 Divine; a cheap double-Rarity helmet at 190 for 50–60 spent.', url: GF + 'poe2-es-helmet-crafting-guide', src: 'Guides Factory', date: '2026-12-09', patch: '0.5.5 → 1.0' },
        { uk: 'Шолом на 500–600 ES коштує кілька Divine навіть з одним опором.', en: 'A 500–600 ES helmet is worth a couple of Divine even with one resistance.', url: UN + 'trade/', src: 'unstoppablepoe.com', date: '2026-11-28', patch: '—' }], guides: ['gf-es-helmet'], page: RB + 'how-to-craft-helmets/',
      claims: [DEF, RAR, c('crit', S, 'crit', '31% increased Critical Hit Chance', 'Critical Hit Chance T1', 'T1 Critical Hit Chance'), c('minion', S, 'skill_level', '+2 to Level of all Minion Skills', '+2 Minion Skills', '+2 Minion Skills'), RES2] },
    { id: 'gloves', cls: 'Gloves', name: L('Рукавиці · атака', 'Gloves · attack'), tradeCategory: 'armour.gloves', base: 'Polished Bracers', rev: 2, profile: { lines: ['Adds 25 to 40 Fire damage to Attacks', 'Adds 21 to 33 Cold damage to Attacks'] }, profileLabel: L('два моди плоскої шкоди T1', 'two T1 flat damage mods'),
      core: L(['плоска шкода до атак T1 у Prefix (2–3 моди)'], ['T1 flat attack damage in the Prefixes (2–3 mods)']), plus: L(['+2 Melee / Projectile Skills', 'Attack Speed', 'Critical Hit Chance'], ['+2 Melee / Projectile Skills', 'Attack Speed', 'Critical Hit Chance']), minus: L(['опори й Rarity: приблизно +2 Divine кожен'], ['resistances and Rarity: about +2 Divine each']),
      rare: L('Perfect Regal Orb, не Essence: потрібних модів Essence не дає.', 'A Perfect Regal Orb, not an Essence: no Essence gives the mods you need.'),
      evidence: [{ uk: 'Перевірка на трейді: один мод шкоди — 0.1 Chaos, два — 1, один із +2 Melee — 10. Опір і Rarity ціни не додали.', en: 'Trade check: one damage mod 0.1 Chaos, two 1, one with +2 Melee 10. A resistance and Rarity added nothing.', url: 'https://www.pathofexile.com/trade2', src: 'trade', date: '2026-12-22', patch: '1.0' }, { uk: 'Незавершені пари — 50–150 Divine; три моди T1 шкоди без +2 — 300–400 (ліга 0.5).', en: 'Unfinished pairs sold at 50–150 Divine; three T1 damage mods without +2 at 300–400 (0.5 league).', url: GF + 'poe2-gloves-crafting-guide', src: 'Guides Factory', date: '2026-12-14', patch: '0.5 → 1.0' }], guides: ['gf-gloves'], page: RB + 'how-to-craft-gloves/',
      claims: [c('dmg3', P, 'damage', 'Adds 1 to 65 Lightning damage to Attacks', 'третій мод плоскої шкоди T1', 'a third T1 flat damage mod'), c('aspd', S, 'speed_attack', '15% increased Attack Speed', 'Attack Speed T1', 'T1 Attack Speed'), c('skill', S, 'skill_level', '+2 to Level of all Melee Skills', '+2 Melee Skills', '+2 Melee Skills'), RES2, RAR] },
    { id: 'boots', kind: 'es', cls: 'Boots', name: L('Черевики', 'Boots'), tradeCategory: 'armour.boots', base: 'Sekhema Sandals', profile: { properties: ['Quality: +20%', 'Energy Shield: 230'], lines: ['30% increased Movement Speed', '+60% to Fire Resistance'] }, profileLabel: L('MS 30%, ES від 207, опір від 54%', 'MS 30%, ES from 207, resistance from 54%'),
      core: L(['Movement Speed 30–35%', 'захист', 'опори'], ['Movement Speed 30–35%', 'defence', 'resistances']), plus: L(['Life', 'ще один опір', 'MS 35%, Rarity'], ['Life', 'one more resistance', 'MS 35%, Rarity']), minus: L(['Stun Threshold, тривалість станів'], ['Stun Threshold, ailment duration']),
      rare: L('Essence на опір; Movement Speed роблять ще на Magic.', 'A resistance Essence; Movement Speed is rolled while the item is Magic.'),
      evidence: [{ uk: 'Перевірка на трейді: MS 30%, ES від 207 і опір — 5 Chaos; з Life 55, ще один опір 40, MS 35% або Rarity 28.', en: 'Trade check: MS 30%, ES from 207 and a resistance 5 Chaos; with Life 55, one more resistance 40, MS 35% or Rarity 28.', url: 'https://www.pathofexile.com/trade2', src: 'trade', date: '2026-12-22', patch: '1.0' }, { uk: '30% MS і 2–3 опори — близько 15–35 Exalted на старті ліги.', en: '30% MS with two or three resistances: about 15–35 Exalted early in the league.', url: CC + 'crafting/', src: 'ConquestCapped', date: '2026-12-13', patch: '1.0' }, { uk: 'Сильний захист: Sekhema Sandals 300–500 Divine; без MS дешевше.', en: 'High defence: Sekhema Sandals at 300–500 Divine; cheaper without MS.', url: FUN, src: 'POE2FUN', date: null, patch: '—' }], guides: ['cc-profit-boots'], page: RB + 'how-to-craft-boots/',
      claims: [DEF, c('ms', P, 'speed', '35% increased Movement Speed', 'MS 35% замість 30%', 'MS 35% instead of 30%'), c('life', P, 'life', '+110 to maximum Life', 'Life', 'Life'), RAR, RES2] },
    { id: 'shield', cls: 'Shields', name: L('Щит', 'Shield'), tradeCategory: 'armour.shield', base: 'Vaal Tower Shield', rev: 2, profile: { lines: ['+150 to maximum Life', '+100% to Fire Resistance'] }, profileLabel: L('Life від 135, опір від 90%', 'Life from 135, resistance from 90%'),
      core: L(['захист', 'опори'], ['defence', 'resistances']), plus: L(['максимальні опори', 'Block Chance'], ['maximum resistances', 'Block Chance']), minus: L(['Thorns, вимоги'], ['Thorns, requirements']), rare: L('Essence на опір.', 'A resistance Essence.'), evidence: [{ uk: 'Перевірка на трейді: щит із Life та опором — 0.1 Chaos; Block чи другий опір нічого не додають. На продаж щити не робіть.', en: 'Trade check: a shield with Life and a resistance 0.1 Chaos; Block or a second resistance adds nothing. Do not craft shields for sale.', url: 'https://www.pathofexile.com/trade2', src: 'trade', date: '2026-12-22', patch: '1.0' }], guides: [], page: RB + 'shield/',
      claims: [c('maxres', S, 'max_res', '+2% to all Maximum Elemental Resistances', '+2% до всіх макс. опорів', '+2% to all maximum resistances'), c('block', P, 'block', '26% increased Block chance', 'Block Chance T1', 'T1 Block Chance'), RES2] },
    { id: 'focus', cls: 'Foci', name: L('Фокус', 'Focus'), tradeCategory: 'armour.focus', base: 'Tasalian Focus', rev: 2, profile: { properties: ['Quality: +20%', 'Energy Shield: 220'], lines: ['+1 to Level of all Spell Skills'] }, profileLabel: L('ES від 198 і +1 Spell Skills', 'ES from 198 and +1 Spell Skills'),
      core: L(['+1 Spell Skills', 'Energy Shield'], ['+1 Spell Skills', 'Energy Shield']), plus: L(['Cast Speed, крит, Spell Damage — лише разом із +1'], ['Cast Speed, crit, Spell Damage — only together with +1']), minus: L(['Mana Regeneration, вимоги'], ['Mana Regeneration, requirements']), rare: L('Greater Essence of Seeking (крит) або Alacrity (швидкість).', 'Greater Essence of Seeking (crit) or Alacrity (cast speed).'),
      evidence: [{ uk: 'Перевірка на трейді: ES від 198 — 0.1 Chaos, з +1 Spell Skills — 6. Cast Speed або крит без +1 нічого не варті: їх дає дешева Essence.', en: 'Trade check: ES from 198 is 0.1 Chaos, with +1 Spell Skills 6. Cast Speed or crit without +1 is worth nothing: a cheap Essence gives them.', url: 'https://www.pathofexile.com/trade2', src: 'trade', date: '2026-12-22', patch: '1.0' }, { uk: 'Magic-фокус із рівнями вмінь — близько 20 Divine.', en: 'A Magic focus with skill levels: about 20 Divine.', url: UN + 'trade/', src: 'unstoppablepoe.com', date: '2026-11-28', patch: '—' }], guides: [], page: RB + 'focus/',
      claims: [DEF, c('cast', S, 'speed_cast', '25% increased Cast Speed', 'Cast Speed T1', 'T1 Cast Speed'), c('crit', S, 'crit', '54% increased Critical Hit Chance for Spells', 'крит заклять T1', 'T1 spell crit')] },
    { id: 'belt', cls: 'Belts', name: L('Пояс', 'Belt'), tradeCategory: 'accessory.belt', base: 'Heavy Belt', profile: { lines: ['+85% to Fire Resistance'] }, profileLabel: L('опір від 76%', 'resistance from 76%'),
      core: L(['три опори', 'Life'], ['three resistances', 'Life']), plus: L(['Life приблизно подвоює ціну', 'більше Charm Slot на базі'], ['Life about doubles the price', 'more Charm Slots on the base']), minus: L(['регенерація, Thorns, мод «+1 Charm Slot»'], ['regeneration, Thorns, the “+1 Charm Slot” mod']),
      rare: L('Essence на опір, якого ще немає; далі звичайні Exalted.', 'An Essence of a resistance the belt lacks; then ordinary Exalted Orbs.'), evidence: [{ uk: 'Перевірка на трейді: опір від 76% — 0.9 Chaos; ще один опір 28, Life 8, Strength 3.', en: 'Trade check: resistance from 76% is 0.9 Chaos; one more resistance 28, Life 8, Strength 3.', url: 'https://www.pathofexile.com/trade2', src: 'trade', date: '2026-12-22', patch: '1.0' }, { uk: 'Два опори — 3–5 Chaos, з Life ≈10 Chaos; три опори з Life — 2–3 Divine.', en: 'Two resistances 3–5 Chaos, with Life about 10 Chaos; three resistances with Life 2–3 Divine.', url: UN + 'craft-belts/', src: 'unstoppablepoe.com', date: '2026-12-13', patch: '1.0' }], guides: ['un-belts'], page: RB + 'belt/',
      claims: [c('life', P, 'life', '+140 to maximum Life', 'Life T2–T3', 'Life T2–T3'), RES2, c('str', S, 'attribute', '+33 to Strength', 'Strength T1', 'T1 Strength')] },
    { id: 'ring_attack', cls: 'Rings', name: L('Каблучка · атака', 'Ring · attack'), tradeCategory: 'accessory.ring', base: 'Gold Ring', profile: { lines: ['Adds 25 to 40 Fire damage to Attacks', '+40% to Fire Resistance'] }, profileLabel: L('один мод плоскої шкоди T1, опір від 36%', 'one T1 flat damage mod, resistance from 36%'),
      core: L(['2–3 моди плоскої шкоди до атак T1 (Item Level 75+)'], ['two or three T1 flat attack damage mods (item level 75+)']), plus: L(['опори, All Resistances', 'Rarity — пізніше в лізі'], ['resistances, All Resistances', 'Rarity — later in the league']), minus: L(['Life без шкоди: 15 Chaos – 1 Divine навіть із трьома опорами'], ['Life without damage: 15 Chaos to 1 Divine even with three resistances']),
      rare: L('Essence на опір. Rarity (Opulence) — коли перевірка на трейді показує, що за неї платять.', 'A resistance Essence. Rarity (Opulence) once your trade check shows buyers pay for it.'),
      evidence: [{ uk: 'Три моди T1 шкоди — 49 Divine; два з опорами ≈10; Life + три опори — до 1 Divine. Rarity на старті майже не беруть.', en: 'Three T1 damage mods 49 Divine; two with resistances about 10; Life with three resistances up to 1. Rarity barely sells early.', url: UN + 'craft-rings/', src: 'unstoppablepoe.com', date: '2026-12-14', patch: '1.0' }, { uk: 'У лізі 0.5.5: два моди шкоди, Rarity й опір — 135–200 Divine.', en: 'In the 0.5.5 league: two damage mods, Rarity and a resistance at 135–200 Divine.', url: GF + 'poe2-ring-crafting-guide', src: 'Guides Factory', date: '2026-12-09', patch: '0.5.5' }], guides: ['un-rings', 'gf-rings'], page: RB + 'how-to-craft-rings/',
      claims: [c('dmg2', P, 'damage', 'Adds 21 to 33 Cold damage to Attacks', 'другий мод плоскої шкоди T1', 'a second T1 flat damage mod'), RAR, c('life', P, 'life', '+110 to maximum Life', 'Life', 'Life'), RES2] },
    { id: 'ring_caster', cls: 'Rings', name: L('Каблучка · заклинач', 'Ring · caster'), tradeCategory: 'accessory.ring', base: 'Gold Ring', proof: false, profile: { lines: ['36% increased Cold Damage'] }, profileLabel: L('% шкоди стихією T1', 'one T1 % elemental damage mod'),
      core: L(['% шкоди своєю стихією', 'Cast Speed'], ['% damage of one element', 'Cast Speed']), plus: L(['Mana, Life', 'Rarity'], ['Mana, Life', 'Rarity']), minus: L(['плоска шкода до атак'], ['flat attack damage']), rare: L('Essence на опір або Opulence.', 'A resistance Essence or Opulence.'),
      evidence: [{ uk: 'Mana й Cast Speed на каблучці заклинача оцінюють окремо; у 0.5.5 Mana + Life — 20–54 Divine.', en: 'Mana and Cast Speed on a caster ring are priced separately; in 0.5.5 Mana + Life sold at 20–54 Divine.', url: GF + 'poe2-ring-crafting-guide', src: 'Guides Factory', date: '2026-12-09', patch: '0.5.5' }], guides: ['gf-rings'], page: RB + 'how-to-craft-rings/',
      claims: [c('cast', S, 'speed_cast', '19% increased Cast Speed', 'Cast Speed T1', 'T1 Cast Speed'), c('mana', P, 'mana', '+155 to maximum Mana', 'Mana T1–T2', 'Mana T1–T2'), RAR] },
    { id: 'amulet', cls: 'Amulets', name: L('Амулет', 'Amulet'), tradeCategory: 'accessory.amulet', base: 'Gold Amulet', profile: { lines: ['+3 to Level of all Projectile Skills'] }, profileLabel: L('+3 Projectile Skills', '+3 Projectile Skills'),
      core: L(['+3 до рівня вмінь одного типу', 'Spirit 47–50'], ['+3 to one type of skills', 'Spirit 47–50']), plus: L(['Critical Damage Bonus — найсильніше рухає ціну', 'All Resistances', '% Energy Shield / Evasion / Armour'], ['Critical Damage Bonus moves the price most', 'All Resistances', '% Energy Shield / Evasion / Armour']), minus: L(['+2 і нижче вже за тиждень ліги'], ['+2 and lower after the first week']),
      rare: L('Спершу Suffix: +рівні. Essence на опір — лише якщо місце для опору є.', 'Suffixes first: the skill levels. A resistance Essence only if there is room for a resistance.'),
      evidence: [{ uk: 'Амулет на снаряди +3 — 730 Divine; ті самі стати нижчих тирів — 540 (пізня ліга 0.5).', en: 'A +3 projectile amulet sold at 730 Divine; the same stats at lower tiers were listed at 540 (late 0.5 league).', url: GF + 'poe2-amulet-crafting-guide', src: 'Guides Factory', date: '2026-12-14', patch: '0.5 → 1.0' }], guides: ['gf-amulet', 'mob-amulet-4spells'], page: RB + 'how-to-craft-amulets/',
      claims: [c('spirit', P, 'spirit', '+48 to Spirit', 'Spirit T1', 'T1 Spirit'), c('critd', S, 'crit', '36% increased Critical Damage Bonus', 'Critical Damage Bonus T1', 'T1 Critical Damage Bonus'), c('allres', S, 'res_all', '+16% to all Elemental Resistances', 'All Resistances', 'All Resistances'), c('life', P, 'life', '+120 to maximum Life', 'Life', 'Life'), RAR] },
    { id: 'quiver', cls: 'Quivers', name: L('Сагайдак', 'Quiver'), tradeCategory: 'armour.quiver', base: 'Primed Quiver', profile: { lines: ['Adds 13 to 24 Physical Damage to Attacks'] }, profileLabel: L('плоский Physical T1–T2', 'flat Physical T1–T2'),
      core: L(['плоска шкода, Damage with Bow Skills', '+1 Projectile Skills'], ['flat damage, Damage with Bow Skills', '+1 Projectile Skills']), plus: L(['Attack Speed', 'крит', 'шанс додаткового снаряда'], ['Attack Speed', 'crit', 'additional projectile chance']), minus: L(['Life / Mana за вбивство, Dexterity'], ['Life / Mana on kill, Dexterity']), rare: L('Regal Orb: корисної Essence для сагайдака немає (Battle дає лише Accuracy).', 'A Regal Orb: no Essence helps a quiver (Battle gives Accuracy only).'),
      evidence: [{ uk: 'Тримайте два добрі моди: шкода в Prefix, рівні, крит або швидкість у Suffix, далі Regal.', en: 'Keep two good mods: damage as a Prefix, levels, crit or speed as a Suffix, then Regal.', url: CC + 'lightning-arrow-deadeye-build/', src: 'ConquestCapped', date: '2026-12-16', patch: '1.0' }], guides: ['ref10-bow-quiver'], page: RB + 'quiver/',
      claims: [c('bow', P, 'damage', '42% increased Damage with Bow Skills', 'Damage with Bow Skills T1', 'T1 Damage with Bow Skills'), c('skill', S, 'skill_level', '+1 to Level of all Projectile Skills', '+1 Projectile Skills', '+1 Projectile Skills'), c('aspd', S, 'speed_attack', '14% increased Attack Speed', 'Attack Speed T1', 'T1 Attack Speed'), c('proj', S, 'skill_mech', 'Bow Attacks have +45% Surpassing chance to fire an additional Projectile', 'додатковий снаряд', 'additional projectile')] },
    weapon('sword1', 'One Hand Swords', 'weapon.onesword', 'Machete', false, ['Melee', 4], { name: L('Меч одноручний', 'One-hand sword'), page: RB + 'how-to-craft-one-handed-swords/' }),
    weapon('sword2', 'Two Hand Swords', 'weapon.twosword', 'Holy Longsword', true, ['Melee', 5], { name: L('Меч дворучний', 'Two-hand sword'), guides: ['diztoh-2h-sword', 'cc-weapons-1-0'], page: RB + 'how-to-craft-two-handed-swords/' }),
    weapon('mace1', 'One Hand Maces', 'weapon.onemace', 'Molten Hammer', false, ['Melee', 4], { name: L('Булава одноручна', 'One-hand mace'), page: RB + 'one-hand-mace/' }),
    weapon('mace2', 'Two Hand Maces', 'weapon.twomace', 'Massive Greathammer', true, ['Melee', 5], { name: L('Булава дворучна', 'Two-hand mace'), page: RB + 'two-hand-mace/' }),
    weapon('dagger', 'Daggers', 'weapon.dagger', 'Ornate Knife', false, ['Melee', 4], { name: L('Кинджал', 'Dagger'), page: RB + 'how-to-craft-daggers/' }),
    weapon('claw', 'Claws', 'weapon.claw', 'Talon Claw', false, ['Melee', 4], { name: L('Кіготь', 'Claw'), page: RB + 'claw/' }),
    weapon('spear', 'Spears', 'weapon.spear', 'Flying Spear', false, ['Projectile', 4], { name: L('Спис', 'Spear'), page: RB + 'spear/' }),
    weapon('quarterstaff', 'Quarterstaves', 'weapon.warstaff', 'Striking Quarterstaff', true, ['Melee', 5], { name: L('Бойовий посох', 'Quarterstaff'), page: RB + 'how-to-craft-quarterstaves/' }),
    weapon('bow', 'Bows', 'weapon.bow', 'Gemini Bow', false, ['Projectile', 4], { name: L('Лук', 'Bow'), guides: ['ref10-bow-quiver', 'cc-weapons-1-0'], page: RB + 'how-to-craft-bows/' }),
    weapon('crossbow', 'Crossbows', 'weapon.crossbow', 'Siege Crossbow', true, ['Projectile', 5], { name: L('Арбалет', 'Crossbow'), guides: ['ref10-crossbow', 'cc-weapons-1-0'], page: RB + 'how-to-craft-crossbows/' }),
    weapon('talisman', 'Talismans', 'weapon.talisman', 'Fang Talisman', true, ['Melee', 5], { name: L('Талісман', 'Talisman'), page: RB + 'talisman/', rare: L('Regal Orb: у даних немає Essences для талісманів.', 'A Regal Orb: the data has no Essences for talismans.') }),
    weapon('trap', 'Traps', 'weapon.trap', 'Heavy Trap', true, ['Trap', 5], { name: L('Пастка', 'Trap'), page: RB + 'how-to-craft-traps/' }),
    { id: 'wand', cls: 'Wands', name: L('Жезл', 'Wand'), tradeCategory: 'weapon.wand', base: 'Dueling Wand', profile: { lines: ['25% increased Cast Speed'] }, profileLabel: L('Cast Speed 25%', '25% Cast Speed'),
      core: L(['+3 / +4 Spell Skills', 'Spell Damage, шкода як додаткова стихія'], ['+3 / +4 Spell Skills', 'Spell Damage, damage as an extra element']), plus: L(['Cast Speed', 'крит заклять'], ['Cast Speed', 'spell crit']), minus: L(['Mana Regeneration, за вбивство'], ['Mana Regeneration, on-kill mods']), rare: L('Бракує швидкості чи криту — Greater Alacrity або Seeking; далі Perfect Essence of Sorcery (+2 рівні).', 'If speed or crit is missing, Greater Alacrity or Seeking; then Perfect Essence of Sorcery (+2 levels).'),
      evidence: [{ uk: 'Magic-жезл із рівнями вмінь — близько 20 Divine.', en: 'A Magic wand with skill levels: about 20 Divine.', url: UN + 'trade/', src: 'unstoppablepoe.com', date: '2026-11-28', patch: '—' }], guides: ['cc-profit-wand', 'cc-weapons-1-0'], page: RB + 'how-to-craft-wands/',
      claims: [c('skill', P, 'skill_level', '+3 to Level of all Spell Skills', '+3 Spell Skills', '+3 Spell Skills'), c('dmg', P, 'damage', '50% more Spell Damage', 'Spell Damage T1–T2', 'Spell Damage T1–T2'), c('crit', S, 'crit', '58% increased Critical Hit Chance for Spells', 'крит заклять', 'spell crit')] },
    { id: 'staff', cls: 'Staves', name: L('Посох', 'Staff'), tradeCategory: 'weapon.staff', base: 'Ravenous Staff', profile: { lines: ['38% increased Cast Speed'] }, profileLabel: L('Cast Speed 38%', '38% Cast Speed'),
      core: L(['+4 / +5 Spell Skills', 'Spell Damage 88–99%', 'шкода як додаткова стихія'], ['+4 / +5 Spell Skills', 'Spell Damage 88–99%', 'damage as an extra element']), plus: L(['Cast Speed', 'крит заклять'], ['Cast Speed', 'spell crit']), minus: L(['Mana Regeneration, за вбивство'], ['Mana Regeneration, on-kill mods']), rare: L('Greater Alacrity або Sorcery; далі Perfect Essence of Sorcery (+3 рівні).', 'Greater Alacrity or Sorcery; then Perfect Essence of Sorcery (+3 levels).'),
      evidence: [{ uk: 'Magic-посох із рівнями вмінь — близько 20 Divine.', en: 'A Magic staff with skill levels: about 20 Divine.', url: UN + 'trade/', src: 'unstoppablepoe.com', date: '2026-11-28', patch: '—' }], guides: ['cc-weapons-1-0', 'bvz-weapon-caster'], page: RB + 'how-to-craft-staves/',
      claims: [c('skill', P, 'skill_level', '+4 to Level of all Spell Skills', '+4 Spell Skills', '+4 Spell Skills'), c('dmg', P, 'damage', '85% more Spell Damage', 'Spell Damage T1–T2', 'Spell Damage T1–T2'), c('crit', S, 'crit', '85% increased Critical Hit Chance for Spells', 'крит заклять', 'spell crit')] },
    { id: 'sceptre', cls: 'Sceptres', name: L('Скіпетр', 'Sceptre'), tradeCategory: 'weapon.sceptre', base: 'Hallowed Sceptre', profile: { lines: ['50% increased Spirit'] }, profileLabel: L('% Spirit 50', '50% increased Spirit'),
      core: L(['+4 Minion Skills', '% Spirit'], ['+4 Minion Skills', '% Spirit']), plus: L(['моди для союзників у Presence', 'Life міньйонів'], ['mods for allies in your Presence', 'Minion Life']), minus: L(['Mana Regeneration, вимоги'], ['Mana Regeneration, requirements']), rare: L('Greater Essence of Command, якщо скіпетр для аур; інакше Regal.', 'Greater Essence of Command on an aura sceptre; otherwise a Regal Orb.'), evidence: [{ uk: 'Скіпетр +4 Minion — база для дорогої Sanctification.', en: 'A +4 Minion sceptre is the base for an expensive Sanctification.', url: 'https://bugfree.gg/guides/poe2-crafting-tricks-1-0', src: 'bugfree.gg', date: '2026-12-10', patch: '1.0' }], guides: ['bf-sanctify-sceptre'], page: RB + 'sceptre/',
      claims: [c('skill', P, 'skill_level', '+4 to Level of all Minion Skills', '+4 Minion Skills', '+4 Minion Skills'), c('mlife', S, 'life', 'Minions have 45% increased maximum Life', 'Life міньйонів', 'Minion Life')] }
  ];

  /**
   * Strong finished items (7.0.1): several claims at once. One extra mod on a weak profile is cheap; crafters are paid for the combination,
   * and a good Magic base is priced by it. Used by the ranking (radar.js) and shown in the table; they do not change the mod ranks.
   */
  const RES3 = c('res3', S, 'res', '+38% to Cold Resistance', 'третій опір', 'a third resistance');
  const COMBOS = { body_es: [['spirit', 'res'], ['def', 'res']], body_ev: [['spirit', 'res'], ['life', 'res']], helmet: [['def', 'res'], ['crit', 'res']], gloves: [['dmg3', 'skill'], ['aspd', 'skill']], boots: [['ms', 'res'], ['ms', 'life', 'res']], shield: [['maxres', 'res']], focus: [['cast', 'crit']],
    belt: [['life', 'res'], ['life', 'res', 'res3']], ring_attack: [['dmg2', 'res'], ['dmg2', 'rarity', 'res']], ring_caster: [['cast', 'mana']], amulet: [['critd', 'spirit'], ['critd', 'allres']], quiver: [['bow', 'skill'], ['skill', 'aspd']], wand: [['skill', 'crit']], staff: [['skill', 'crit']], sceptre: [['skill', 'mlife']] };
  for (const d of CLASSES) d.combos = (COMBOS[d.id] || [['dps', 'skill'], ['dps', 'crit']]).map(ids => {
    const all = ids.map(i => (i === 'res3' ? RES3 : d.claims.find(x => x.id === i))), strip = s => s.replace(/^ще один /, '').replace(/^one more /, '');
    return { id: ids.join('+'), all, label: L(all.map((x, i) => (i ? strip(x.label.uk) : x.label.uk)).join(', '), all.map((x, i) => (i ? strip(x.label.en) : x.label.en)).join(', ')) };
  });

  // ------------------------------------------------------------------ trade check
  const KEY = 'pcl-classvalue-v1', MAX_AGE = 14 * 864e5;
  /** The profile item, optionally with one claimed mod, in the shape PriceCheck.buildQuery reads. */
  function specOf(d, claim) {
    const props = (d.profile.properties || []).slice(), lines = (d.profile.lines || []).slice();
    const put = claim => {
      if (!claim.line) { // +25% of the finished number: physical DPS or the defence of the slot
        const re = claim.id === 'dps' ? /^Physical Damage/ : /^(Energy Shield|Evasion Rating|Armour)/, i = props.findIndex(x => re.test(x)), v = Math.round(Number(props[i].match(/\d+/)[0]) * 1.25);
        props[i] = claim.id === 'dps' ? 'Physical Damage: ' + v + '-' + v : props[i].replace(/\d+/, v); return;
      }
      const t = s => s.replace(/[\d.]+/g, '#'), same = lines.findIndex(x => t(x) === t(claim.line)); // a better roll of a profile mod replaces it
      if (same >= 0) lines[same] = claim.line; else lines.push(claim.line);
    };
    if (claim) (claim.all || [claim]).forEach(put);
    return { itemClass: d.cls === 'Shields' ? 'Tower Shields' : d.cls, tradeCategory: d.tradeCategory, baseType: d.base, rarity: 'Rare', quality: 20, flags: {}, properties: props, mods: lines.map((l, i) => ({ index: i, lines: [l], text: l, side: null })) };
  }
  const MIN_GAIN = 4; // Chaos: below that the difference is the noise of the cheapest listings
  /** few — thin sample · cheap — both versions are nearly free, nothing is proven · no / weak / yes by the ratio. */
  const verdictOf = (ratio, n0, n1, gain) => ratio === null || n0 < 3 || n1 < 3 ? 'few' : ratio >= 1.15 && gain !== undefined && gain < MIN_GAIN ? 'cheap' : ratio >= 1.5 ? 'yes' : ratio >= 1.15 ? 'weak' : 'no';
  /**
   * o: { check(spec, key) → { chaos, total, sample, url }, sleep(ms), onStep(text), cancelled() }. The trade site's own waiting time is
   * respected: the service answers "rate_limited" with the seconds left, and the run simply waits for them.
   */
  async function run(d, o) {
    const sleep = o.sleep || (ms => new Promise(r => setTimeout(r, ms)));
    const stop = () => { if (o.cancelled && o.cancelled()) throw Object.assign(new Error('cancelled'), { code: 'cancelled' }); };
    const ask = async (claim, spec, k) => {
      for (let tries = 0; tries < 60; tries++) { // a limit is not a failure: wait as long as the site asks, the user can stop any time
        stop();
        try { return await o.check(spec || specOf(d, claim), 'cv|' + d.id + '|' + (spec ? 'start' + k : claim ? claim.id : 'base')); }
        catch (e) {
          if (e.code !== 'rate_limited') throw e;
          let s = Math.min(1800, Math.max(2, Number(e.retryAfter) || 30));
          for (; s > 0; s -= 5) { stop(); if (o.onStep) o.onStep(d, claim, s); await sleep(Math.min(5, s) * 1000); }
        }
      }
      throw Object.assign(new Error('rate limited'), { code: 'rate_limited' });
    };
    if (o.onStep) o.onStep(d, null, 0);
    // go on from an unfinished record of the same day; prices of another day are not mixed
    const old = o.have && usable(d, o.have) && Date.now() - o.have.at < 864e5 ? o.have : null, out = old ? { at: old.at, rev: d.rev || 1, base: old.base, claims: Object.assign({}, old.claims) } : { at: Date.now(), rev: d.rev || 1, base: null, claims: {} };
    if (!old) { const b = await ask(null); delete b.skipped; delete b.noEquip; out.base = b; }
    for (const cl of d.claims) {
      const prev = out.claims[cl.id]; if (prev && !prev.error && prev.chaos !== null) continue;
      if (o.onStep) o.onStep(d, cl, 0);
      let r; try { r = await ask(cl); } catch (e) { if (e.code === 'cancelled' || e.code === 'rate_limited') { if (o.onPart && Object.keys(out.claims).length) o.onPart(out); throw e; } r = { chaos: null, total: 0, sample: 0, error: e.code || 'error' }; }
      // the trade site has no such stat (or refused the defence / DPS filter): the search did not contain the claim, so it proves nothing
      if (cl.line ? (r.skipped || []).includes(cl.line) : r.noEquip) r = { chaos: null, total: 0, sample: 0, error: 'no-stat' };
      delete r.skipped; delete r.noEquip;
      out.claims[cl.id] = r; if (o.onPart) o.onPart(out);
    }
    const rest = async (map, id, claim, spec, isBad) => { // one more search; an unfinished run keeps what it has
      if (map[id] && map[id].chaos !== null) return;
      if (o.onStep) o.onStep(d, claim, 0);
      let r; try { r = await ask(claim, spec, id); } catch (e) { if (e.code === 'cancelled' || e.code === 'rate_limited') { if (o.onPart) o.onPart(out); throw e; } r = { chaos: null, total: 0, sample: 0, error: e.code || 'error' }; }
      if (isBad(r)) r = { chaos: null, total: 0, sample: 0, error: 'no-stat' }; delete r.skipped; delete r.noEquip;
      map[id] = r; if (o.onPart) o.onPart(out);
    };
    out.combos = Object.assign({}, old && o.have.combos); out.starts = Object.assign({}, old && o.have.starts);
    for (const cb of d.combos) await rest(out.combos, cb.id, cb, null, r => (r.skipped || []).length || (r.noEquip && cb.all.some(x => !x.line)));
    // the crafting bases (radar.js): the Magic items a player buys and the white base
    const R = PCL.Radar; if (R) for (const k of R.startKeys(d)) { const spec = R.startSpec(d, k); if (spec) await rest(out.starts, k, null, spec, r => (r.skipped || []).length); else out.starts[k] = { chaos: null, total: 0, sample: 0, error: 'no-base' }; }
    return judge(d, out);
  }
  const usable = (d, r) => !!(r && r.base && (r.rev || 1) === (d.rev || 1));
  /** Ratios, verdicts and the rank of every claim — always from the stored prices, so that records of 6.2.0 are read by the new rules. */
  function judge(d, r) {
    if (!usable(d, r)) return null;
    const out = { at: r.at, rev: d.rev || 1, base: r.base, claims: {}, starts: r.starts || {}, combos: r.combos || {} }; let top = 0;
    for (const cl of d.claims) {
      const x = r.claims[cl.id]; if (!x) continue;
      const ratio = r.base.chaos > 0 && x.chaos > 0 ? Math.round(x.chaos / r.base.chaos * 100) / 100 : null, verdict = verdictOf(ratio, r.base.sample || 0, x.sample || 0, ratio === null ? undefined : x.chaos - r.base.chaos);
      out.claims[cl.id] = Object.assign({}, x, { ratio, verdict, rel: null }); if ((verdict === 'yes' || verdict === 'weak') && Math.log(ratio) > top) top = Math.log(ratio);
    }
    for (const x of Object.values(out.claims)) if (x.verdict !== 'few' && x.verdict !== 'cheap') x.rel = top > 0 ? Math.round(Math.max(0, Math.log(x.ratio)) / top * 100) / 100 : r.base.chaos >= MIN_GAIN ? 0 : null;
    for (const x of Object.values(out.claims)) if (x.verdict === 'yes' && x.rel !== null && x.rel < 0.4) x.verdict = 'weak'; // paid for, but far less than the best mod of this item
    out.done = d.claims.every(cl => out.claims[cl.id]) && (!PCL.Radar || (d.combos.every(x => out.combos[x.id]) && PCL.Radar.startKeys(d).every(k => out.starts[k])));
    return out;
  }
  const load = st => { try { const d = JSON.parse(st.getItem(KEY)); return d && d.classes ? d : { league: null, classes: {} }; } catch (e) { return { league: null, classes: {} }; } };
  const save = (st, d) => { try { st.setItem(KEY, JSON.stringify(d)); } catch (e) { /* storage is optional */ } };
  /** Measured claims → planner corrections. Old results, thin samples and another league are ignored. */
  function proof(d, league, now) {
    const out = {};
    if (!d || (league && d.league && d.league !== league)) return out;
    for (const c0 of CLASSES) {
      const r0 = d.classes[c0.id]; if (!r0 || c0.proof === false || (now || Date.now()) - r0.at > MAX_AGE) continue;
      const r = judge(c0, r0); if (!r) continue;
      for (const cl of c0.claims) {
        const x = r.claims[cl.id]; if (!cl.line || cl.category === 'res' || !x || x.rel === null) continue;
        const tpl = cl.line.replace(/\d+(?:\.\d+)?/g, '#').replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), v = parseFloat(cl.line.match(/[\d.]+/)[0]);
        (out[c0.cls] = out[c0.cls] || []).push({ re: new RegExp('^' + tpl + '$'), side: cl.side, category: cl.category, kind: c0.kind || null, resRel: (r.claims.res || {}).rel || null, min: v <= 5 ? v : v * 0.9, rel: x.rel, ratio: x.ratio });
      }
    }
    return out;
  }
  const apply = (st, league) => { const p = proof(load(st), league); if (Data && Data.setMarketProof) Data.setMarketProof(p); return p; };
  /** Plain-text report the user can send: what was searched, prices, listings. */
  function report(d, lang) {
    const T = o => (lang === 'en' ? o.en : o.uk), V = { yes: L('підтверджено', 'confirmed'), weak: L('слабо', 'weak'), no: L('не підтверджено', 'not confirmed'), few: L('мало лотів', 'too few listings'), cheap: L('дешево в обох випадках', 'cheap either way') };
    const L0 = ['PoE2 Crafting Lab · ' + (lang === 'en' ? 'trade check of the guides' : 'перевірка гайдів на трейді') + ' · ' + (d.league || '—')];
    const left = [];
    for (const c0 of CLASSES) { const r = judge(c0, d.classes[c0.id]); if (!r || !r.done) left.push(T(c0.name)); if (!r) continue; L0.push('', T(c0.name) + ' · ' + T(c0.profileLabel) + ' · ' + (r.base.chaos === null ? '—' : r.base.chaos + ' Chaos') + ' (' + r.base.total + ')'); for (const cl of c0.claims) { const x = r.claims[cl.id]; if (x) L0.push('  ' + (/^[+]/.test(T(cl.label)) ? '' : '+ ') + T(cl.label) + ': ' + (x.chaos === null ? '—' : x.chaos + ' Chaos') + ' (' + x.total + ')' + (x.ratio === null ? '' : ' ×' + x.ratio) + ' — ' + T(V[x.verdict])); } for (const x of c0.combos) { const y = r.combos[x.id]; if (y) L0.push('  = ' + T(x.label) + ': ' + (y.chaos === null ? '—' : y.chaos + ' Chaos') + ' (' + y.total + ')'); } if (PCL.Radar) for (const k of PCL.Radar.startKeys(c0)) { const x = r.starts[k]; if (x) L0.push('  ' + (k === 'w' ? (lang === 'en' ? 'White base ' : 'Біла база ') + c0.base : (lang === 'en' ? 'Magic base: ' : 'Магічна база: ') + PCL.Radar.startsOf(c0)[k].join(' + ')) + ': ' + (x.chaos === null ? '—' : x.chaos + ' Chaos') + ' (' + x.total + ')'); } }
    if (left.length) L0.push('', (lang === 'en' ? 'Not checked yet: ' : 'Ще не перевірено: ') + left.join(', '));
    return L0.join('\n');
  }

  PCL.ClassValue = { CLASSES, KEY, MIN_GAIN, specOf, verdictOf, judge, run, load, save, proof, apply, report };
  if (typeof module !== 'undefined' && module.exports) module.exports = PCL.ClassValue;
})(typeof globalThis !== 'undefined' ? globalThis : this);
