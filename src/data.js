/* PoE2 Crafting Lab — ENGINE 1: PoE2DB DATA ENGINE
 * Versioned, sourced game data. Nothing in this file is guessed: every record carries
 * a source id, and anything not confirmed is marked with `verified:false` and a note.
 */
(function (root) {
  'use strict';
  const _T = s => (globalThis.PCL && globalThis.PCL.I18N ? globalThis.PCL.I18N.T(s) : s);
  const PCL = root.PCL = root.PCL || {};

  const GAME_VERSION = '1.0.0';
  const DATA_SNAPSHOT = '2026-12-18';
  const CUR = 'https://cdn.poe2db.tw/image/Art/2DItems/Currency/';

  // ---------------------------------------------------------------- DATA_SOURCES
  const SOURCES = {
    poe2db_crafting:  { name: 'PoE2DB — Crafting', url: 'https://poe2db.tw/us/Crafting', use: _T('Эффекты валют и Omens'), confidence: 'high' },
    poe2db_currency:  { name: 'PoE2DB — Currency', url: 'https://poe2db.tw/us/Currency', use: _T('Минимальный уровень модификатора Greater / Perfect валюты'), confidence: 'high' },
    poe2db_modifiers: { name: 'PoE2DB — Modifiers', url: 'https://poe2db.tw/us/Modifiers', use: _T('Индекс пулов модификаторов'), confidence: 'high' },
    poe2db_boots_si:  { name: 'PoE2DB — Boots (Str/Int)', url: 'https://poe2db.tw/us/Boots_str_int', use: _T('Список баз Str/Int Boots и их защита'), confidence: 'high' },
    poe2db_essence:   { name: 'PoE2DB — Essence', url: 'https://poe2db.tw/us/Essence', use: _T('Модификаторы Essences по классам'), confidence: 'high' },
    poe2db_body_g:    { name: 'PoE2DB — Greater Essence of the Body', url: 'https://poe2db.tw/us/Greater_Essence_of_the_Body', use: _T('Life Prefix для Boots/Gloves/Amulets'), confidence: 'high' },
    poe2db_omen:      { name: 'PoE2DB — Omen', url: 'https://poe2db.tw/us/Omen', use: _T('Эффекты и иконки Omens'), confidence: 'high' },
    muffins_faithful: { name: 'Path of Muffins — Faithful Leggings (1.0.0, 17.12.2026)', url: 'https://pathofmuffins.com/items/faithful-leggings', use: _T('Полный пул Str/Int Boots: тиры, iLvl, диапазоны'), confidence: 'high' },
    craftman_how:     { name: 'Craftman — Crafting mechanics 1.0', url: 'https://guides.craftman.dev/poe2/1.0/crafting/how-it-works/', use: _T('Лимиты, группы, Greater/Perfect, Fracturing, Desecration'), confidence: 'high' },
    craftman_boots:   { name: 'Craftman — Boots 1.0', url: 'https://guides.craftman.dev/poe2/1.0/crafting/boots/', use: _T('Маршрут для ботинок, отсутствие весов'), confidence: 'medium' },
    craftman_body:    { name: 'Craftman — Body Armour 1.0', url: 'https://guides.craftman.dev/poe2/1.0/crafting/body-armours/', use: _T('Крафт брони'), confidence: 'medium' },
    brandon_boots:    { name: 'Brandon Van Zyl — Boots recipe (1.0)', url: 'https://brandon-van-zyl.github.io/poe2-crafting-guide/recipes/boots/', use: _T('Практические маршруты ботинок'), confidence: 'medium' },
    brandon_armour:   { name: 'Brandon Van Zyl — Armour recipe', url: 'https://brandon-van-zyl.github.io/poe2-crafting-guide/recipes/armour/', use: _T('Сопротивления на броне'), confidence: 'medium' },
    poe2crafting:     { name: 'PoE2Crafting — Modifier database', url: 'https://poe2crafting.com/modifiers', use: _T('Перекрёстная проверка модов'), confidence: 'medium' },
    poe2guide:        { name: 'PoE2 Guide — Crafting', url: 'https://www.pathofexile2guide.com/crafting-guide/', use: _T('Валюта, Essences, Omens'), confidence: 'medium' },
    mobalytics:       { name: 'Mobalytics — Crafting basics', url: 'https://mobalytics.gg/poe-2/guides/crafting-basics-part-1', use: _T('Группы и веса модов'), confidence: 'medium' },
    mythras:          { name: 'Mythras — Crafting guide', url: 'https://gamertagmythras.com/blog/path-of-exile-2/path-of-exile-2-crafting-guide', use: _T('Практические последовательности'), confidence: 'low' },
    raiddex:          { name: 'RaidDex — Crafting basics', url: 'https://raiddex.com/en/path-of-exile-2/guides/crafting-basics', use: _T('Структура Prefix/Suffix'), confidence: 'medium' },
    poe2db_abyss:     { name: 'PoE2DB — Abyss (bones, omens)', url: 'https://poe2db.tw/Abyss', use: _T('Abyssal Bones, ограничения iLvl/уровня мода, Abyss Omens, иконки'), confidence: 'high' },
    conquestcapped_desecration: { name: 'ConquestCapped — Desecration crafting (1.0)', url: 'https://conquestcapped.com/guides/path-of-exile-2/desecration-crafting/', use: _T('Правила Desecration/Reveal/Echoes в 1.0'), confidence: 'medium' },
    repoe: { name: _T('RePoE PoE2 export (данные клиента игры)'), url: 'https://repoe-fork.github.io/poe2/', use: _T('Базы, пулы модов, тиры, уровни, диапазоны, Desecrated- и Bloodforged-пулы, описания валют'), confidence: 'high' },
    mobalytics_omens: { name: 'Mobalytics — Omen crafting', url: 'https://mobalytics.gg/poe-2/guides/omen-crafting', use: _T('Эффекты Exaltation Omens; Greater + Dextral → два Suffix; Omens суммируются'), confidence: 'medium' },
    brandon_omens:    { name: 'Brandon — Omens', url: 'https://brandon-van-zyl.github.io/poe2-crafting-guide/tools/omens/', use: _T('Список Omens 1.0 и их эффекты'), confidence: 'medium' },
    brandon_finish:   { name: 'Brandon — Finish an Item', url: 'https://brandon-van-zyl.github.io/poe2-crafting-guide/recipes/finish-an-item/', use: _T('Keepers / junk, риск случайного удаления, Greater для двух слотов'), confidence: 'medium' },
    brandon_armour:   { name: 'Brandon — Resistance Capping Armour', url: 'https://brandon-van-zyl.github.io/poe2-crafting-guide/recipes/armour/', use: _T('Приоритеты брони: Life/ES префиксы, сопротивления суффиксы'), confidence: 'medium' },
    poe2wiki_greater: { name: 'PoE2 Wiki — Omen of Greater Exaltation', url: 'https://www.poe2wiki.net/wiki/Omen_of_Greater_Exaltation', use: _T('Страница предмета (из песочницы недоступна — bot-protection)'), confidence: 'low' },
    mobalytics_abyss: { name: 'Mobalytics — Abyss crafting', url: 'https://mobalytics.gg/poe-2/guides/abyss-crafting', use: 'Bones, Reveal, Essence of the Abyss', confidence: 'medium' },
    poe2wiki_desecrated: { name: 'PoE2 Wiki — Desecrated modifier', url: 'https://www.poe2wiki.net/wiki/Desecrated_mod', use: _T('Обычные веса в Reveal, нет эксклюзивных Prefix у брони'), confidence: 'medium' },
    conquest_abyss_tiers: { name: 'ConquestCapped — Abyss and Desecrated Modifier Tier List', url: 'https://conquestcapped.com/guides/path-of-exile-2/abyss-tier-list/', use: _T('Ценность Desecrated-модов для подсказок Reveal: S — уровни умений, Spirit, макс. сопротивления; A — множители урона; B — архетип и защита; C — утилити; D — атрибуты'), confidence: 'medium' },
    conquest_weights: { name: 'ConquestCapped — PoE 2 Mod Weights and Tiers Explained', url: 'https://conquestcapped.com/guides/path-of-exile-2/mod-weights/', use: _T('Веса модов — оценка сообщества (GGG их не публикует): шанс удачи шага и выбор Normal / Greater / Perfect'), confidence: 'medium' },
    mobalytics_pricing: { name: 'Mobalytics — Gearing, Pricing & Making Mirrors', url: 'https://mobalytics.gg/poe-2/guides/pro-guide-to-gearing-pricing-and-making-mirrors', use: _T('Ориентиры защиты по слотам и правило «моды одной темы дороже» в оценке предмета'), confidence: 'medium' },
    poe2wiki_mark: { name: 'PoE2 Wiki — Mark of the Abyssal Lord', url: 'https://www.poe2wiki.net/wiki/Mark_of_the_Abyssal_Lord', use: _T('Сторона Mark выбирается при применении; ошибка при занятой стороне'), confidence: 'medium' },
    coe_calculator:   { name: 'Craft of Exile — Calculator usage', url: 'https://beta.craftofexile.com/calculator-usage', use: _T('Группы AND/OR/NOT, «tier X or better», расчёт в Worker'), confidence: 'high' },
    coe_simulator:    { name: 'Craft of Exile — Simulator usage', url: 'https://beta.craftofexile.com/simulator-usage', use: _T('Маршруты, Restart/Loop/End, режимы Real-time/Fixed/Debug'), confidence: 'high' },
    coe_changelog:    { name: 'Craft of Exile — Changelog (PoE2)', url: 'https://beta.craftofexile.com/changelog?game=poe2', use: _T('Reveal/Echoes, фикс Essence of the Abyss, версии данных'), confidence: 'high' },
    brandon_reforging: { name: 'Brandon Van Zyl — Reforging / Forgemarks (1.0.0)', url: 'https://brandon-van-zyl.github.io/poe2-crafting-guide/tools/reforging/', use: _T('Материалы Forgemark, грейды 35/50, Upgrading (iLvl ≤35), Bloodmarks, ограничения Reforging'), confidence: 'high' },
    metaroad_forge:   { name: 'Metaroad — Conquerors currency (Incurable Hide, Sanguine Iron, …)', url: 'https://metaroad.gg/poe2/database/currency/incurable-hide', use: _T('Тексты эффектов и иконки материалов'), confidence: 'medium' },
    crafted_limit:    { name: _T('GGG patch notes (форум) — limit 1 crafted modifier'), url: 'https://web.poecdn.com/forum/view-thread/3932540/page/99', use: _T('1 Crafted-мод на предмет; Desecrated не Crafted'), confidence: 'high' },
    project_spec:     { name: _T('Техническое задание проекта'), url: '', use: _T('Лимит Rare Jewel 2+2 (не подтверждён внешним источником)'), confidence: 'low' }
  };

  // ---------------------------------------------------------------- CAPACITY
  // Craftman 1.0: Magic 1+1, Rare 3+3, Normal 0. Jewels: spec value, not externally confirmed.
  const CAPACITY = {
    default: { Normal: [0, 0], Magic: [1, 1], Rare: [3, 3], source: 'craftman_how', verified: true },
    Jewels:  { Normal: [0, 0], Magic: [1, 1], Rare: [2, 2], source: 'project_spec', verified: false }
  };

  // ---------------------------------------------------------------- CURRENCY
  const currency = (id, o) => Object.assign({ id, version: GAME_VERSION, verified: true }, o);
  const CURRENCIES = [
    currency('transmute', { name: 'Orb of Transmutation', icon: CUR + 'CurrencyUpgradeToMagic.webp', op: 'upgrade_magic', from: ['Normal'], adds: 1,
      effect: _T('Normal → Magic, добавляет 1 случайный модификатор.'), source: 'poe2db_crafting' }),
    currency('greater-transmute', { name: 'Greater Orb of Transmutation', icon: CUR + 'CurrencyUpgradeToMagic.webp', iconNote: _T('общая иконка Transmutation'), op: 'upgrade_magic', from: ['Normal'], adds: 1, minModLevel: 44,
      effect: _T('Как Transmutation, но минимальный уровень модификатора 44.'), source: 'craftman_how' }),
    currency('augment', { name: 'Orb of Augmentation', icon: CUR + 'CurrencyAddModToMagic.webp', op: 'add_magic', from: ['Magic'], adds: 1,
      effect: _T('Добавляет Magic-предмету 1 случайный модификатор (только при свободном слоте).'), source: 'poe2db_crafting' }),
    currency('regal', { name: 'Regal Orb', icon: CUR + 'CurrencyUpgradeMagicToRare.webp', op: 'upgrade_rare_keep', from: ['Magic'], adds: 1,
      effect: _T('Magic → Rare, сохраняет текущие моды и добавляет 1 случайный.'), source: 'poe2db_crafting' }),
    currency('perfect-transmute', { name: 'Perfect Orb of Transmutation', icon: CUR + 'CurrencyUpgradeToMagic.webp', op: 'upgrade_magic', from: ['Normal'], adds: 1, minModLevel: 70, tierOf: 'transmute',
      effect: _T('Тот же эффект, что у обычной версии; минимальный уровень модификатора 70.'), source: 'poe2db_currency' }),
    currency('greater-augment', { name: 'Greater Orb of Augmentation', icon: CUR + 'CurrencyAddModToMagic.webp', op: 'add_magic', from: ['Magic'], adds: 1, minModLevel: 44, tierOf: 'augment',
      effect: _T('Тот же эффект, что у обычной версии; минимальный уровень модификатора 44.'), source: 'poe2db_currency' }),
    currency('perfect-augment', { name: 'Perfect Orb of Augmentation', icon: CUR + 'CurrencyAddModToMagic.webp', op: 'add_magic', from: ['Magic'], adds: 1, minModLevel: 70, tierOf: 'augment',
      effect: _T('Тот же эффект, что у обычной версии; минимальный уровень модификатора 70.'), source: 'poe2db_currency' }),
    currency('greater-regal', { name: 'Greater Regal Orb', icon: CUR + 'CurrencyUpgradeMagicToRare.webp', op: 'upgrade_rare_keep', from: ['Magic'], adds: 1, minModLevel: 35, tierOf: 'regal',
      effect: _T('Тот же эффект, что у обычной версии; минимальный уровень модификатора 35.'), source: 'poe2db_currency' }),
    currency('perfect-regal', { name: 'Perfect Regal Orb', icon: CUR + 'CurrencyUpgradeMagicToRare.webp', op: 'upgrade_rare_keep', from: ['Magic'], adds: 1, minModLevel: 50, tierOf: 'regal',
      effect: _T('Тот же эффект, что у обычной версии; минимальный уровень модификатора 50.'), source: 'poe2db_currency' }),
    currency('greater-chaos', { name: 'Greater Chaos Orb', icon: CUR + 'CurrencyRerollRare.webp', op: 'replace_rare', from: ['Rare'], adds: 1, removes: 1, minModLevel: 35, tierOf: 'chaos',
      effect: _T('Тот же эффект, что у обычной версии; минимальный уровень модификатора 35.'), source: 'poe2db_currency' }),
    currency('perfect-chaos', { name: 'Perfect Chaos Orb', icon: CUR + 'CurrencyRerollRare.webp', op: 'replace_rare', from: ['Rare'], adds: 1, removes: 1, minModLevel: 50, tierOf: 'chaos',
      effect: _T('Тот же эффект, что у обычной версии; минимальный уровень модификатора 50.'), source: 'poe2db_currency' }),
    currency('alchemy', { name: 'Orb of Alchemy', icon: CUR + 'CurrencyUpgradeToRare.webp', op: 'upgrade_rare_new', from: ['Normal'], adds: 4,
      effect: _T('Normal → Rare с 4 случайными модификаторами.'), source: 'poe2db_crafting' }),
    currency('exalted', { name: 'Exalted Orb', icon: CUR + 'CurrencyAddModToRare.webp', op: 'add_rare', from: ['Rare'], adds: 1,
      effect: _T('Добавляет Rare-предмету 1 случайный модификатор.'), source: 'poe2db_crafting' }),
    currency('greater-exalted', { name: 'Greater Exalted Orb', icon: CUR + 'CurrencyAddModToRare.webp', iconNote: _T('общая иконка Exalted'), op: 'add_rare', from: ['Rare'], adds: 1, minModLevel: 35,
      effect: _T('Как Exalted, но минимальный уровень модификатора 35.'), source: 'craftman_how' }),
    currency('perfect-exalted', { name: 'Perfect Exalted Orb', icon: CUR + 'CurrencyAddModToRare.webp', iconNote: _T('общая иконка Exalted'), op: 'add_rare', from: ['Rare'], adds: 1, minModLevel: 50,
      effect: _T('Как Exalted, но минимальный уровень модификатора 50.'), source: 'craftman_how' }),
    currency('chaos', { name: 'Chaos Orb', icon: CUR + 'CurrencyRerollRare.webp', op: 'replace_rare', from: ['Rare'], adds: 1, removes: 1,
      effect: _T('Удаляет 1 случайный модификатор Rare и добавляет 1 случайный. Это не полный реролл (PoE 2).'), source: 'craftman_how' }),
    currency('annul', { name: 'Orb of Annulment', icon: CUR + 'AnnullOrb.webp', op: 'remove', from: ['Magic', 'Rare'], removes: 1,
      effect: _T('Удаляет 1 случайный модификатор, редкость не меняется.'), source: 'poe2db_crafting' }),
    currency('divine', { name: 'Divine Orb', icon: CUR + 'CurrencyModValues.webp', op: 'reroll_values', from: ['Magic', 'Rare'],
      effect: _T('Перебрасывает числа существующих модов внутри их тиров. Не добавляет моды и не меняет тир.'), source: 'craftman_how' }),
    currency('fracturing', { name: 'Fracturing Orb', icon: CUR + 'FracturingOrb.webp', op: 'fracture', from: ['Rare'], requiresFracturable: 4,
      effect: _T('Навсегда фиксирует 1 случайный мод Rare. В 1.0 нужно минимум 4 фиксируемых мода (Desecrated не считаются); нельзя на уже Fractured.'), source: 'craftman_how' }),
    currency('hinekora', { name: "Hinekora's Lock", icon: null, op: 'preview', from: ['Normal', 'Magic', 'Rare'],
      effect: _T('Показывает результат следующей валюты; любое изменение снимает предпросмотр.'), source: 'craftman_how' }),
    currency('vaal', { name: 'Vaal Orb', icon: null, op: 'corrupt', from: ['Normal', 'Magic', 'Rare'],
      effect: _T('Непредсказуемо меняет предмет и делает его Corrupted. Источники расходятся в списке исходов.'), source: 'craftman_how', verified: false, handler: false }),
  ];

  /**
   * 7.6.0: values changed by a game patch that is newer than the data snapshot. A tier is changed only while it still has the old numbers, so a
   * later import that already contains the patch is left alone. `was` keeps the old range: items made before the patch keep their roll
   * until a Divine Orb updates them. `rate`: how much more often the family rolls since the patch (used by the odds estimate).
   */
  const PATCH_VALUES = { version: '1.0.1', date: '2026-12-23', source: 'https://patchbot.io/games/path-of-exile-2/articles/2837-101-patch-notes', values: [
    { itemClass: 'Rings', match: /^#% increased (Fire|Cold|Lightning|Chaos) Damage$/, tiers: [[[8, 12], [12, 14]], [[13, 17], [15, 18]], [[18, 22], [19, 23]], [[23, 28], [24, 28]]], rate: 1.5 },
    { itemClass: 'Amulets', match: /^#% increased Spell Damage$/, tiers: [[[9, 14], [14, 18]], [[15, 20], [19, 23]], [[21, 26], [24, 28]], [[27, 32], [29, 34]], [[33, 38], [35, 41]], [[39, 45], [42, 48]]] },
    { itemClass: 'Rings', match: /^#% increased Cast Speed$/, rate: 1.25 }, { itemClass: 'Amulets', match: /^#% increased Cast Speed$/, rate: 1.25 },
    { itemClass: 'Rings', match: /^# Life Regeneration per second$/, rate: 0.8 }, { itemClass: 'Amulets', match: /^# Life Regeneration per second$/, rate: 0.8 }
  ] };
  function applyPatchValues(itemClass, families) {
    for (const e of PATCH_VALUES.values) if (e.itemClass === itemClass) for (const f of families) {
      if ((f.text || []).length !== 1 || !e.match.test(f.text[0])) continue;
      if (!e.tiers) { f.rate = e.rate; continue; }
      let n = 0; const same = (r, x) => r.length === 1 && r[0][0] === x[0] && r[0][1] === x[1];
      f.tiers = f.tiers.map(t => { const c = e.tiers.find(([old]) => same(t.ranges, old)); if (!c) return t; n += 1; return Object.assign({}, t, { ranges: [c[1].slice()], was: [c[0].slice()] }); });
      if (n && e.rate) f.rate = e.rate;
    }
  }

  /** Corrections applied to imported family categories (evidence: client stat text; same category as the built-in data). */
  const CATEGORY_ERRATA = [
    { id: 'armour-applies-elemental', match: /of (Armour|Evasion Rating) also applies to (Elemental|Chaos) Damage/i, to: 'defence_utility', status: 'VERIFIED_DATA', note: 'defensive conversion stat, not a damage modifier' },
    // 6.1.0: a hybrid belongs to the line buyers pay for, not to its add-on (Accuracy, Mana, reduced Attack Speed, ailment)
    { id: 'hybrid-phys', match: /^#% increased Physical Damage \/ (\+# to Accuracy Rating|#% reduced Attack Speed)$/i, to: 'damage', status: 'VERIFIED_DATA', note: 'local % Physical Damage with an add-on line' },
    { id: 'hybrid-spell', match: /^(#% (more|increased) Spell Damage \/ \+# to maximum Mana|Minions deal #% increased Damage \/ #% (more|increased) Spell Damage)$/i, to: 'damage', status: 'VERIFIED_DATA', note: 'Spell Damage with an add-on line' },
    { id: 'hybrid-ele', match: /^#% increased (Fire|Cold|Lightning) Damage \/ #% increased (Ignite Magnitude|Freeze Buildup|Magnitude of Shock you inflict)$/i, to: 'damage', status: 'VERIFIED_DATA', note: 'elemental damage with an ailment line' },
    // 6.1.1: a buyer of armour counts the finished defence; the Life line of the hybrid comes on top
    { id: 'hybrid-defence-life', match: /^#% increased (Armour|Evasion|Energy Shield)[A-Za-z ]* \/ \+# to maximum Life$/i, to: 'defence', status: 'VERIFIED_DATA', note: 'local defence with a Life line' },
    { id: 'hybrid-defence-mana', match: /^#% increased (Armour|Evasion|Energy Shield)[A-Za-z ]* \/ \+# to maximum Mana$/i, to: 'defence', status: 'VERIFIED_DATA', note: 'local defence with a Mana line' },
    // 6.2.0: "+#% to Maximum Fire Resistance" is another stat than "+#% to Fire Resistance"
    { id: 'max-resistance', match: /^\+#% to (Maximum (Fire|Cold|Lightning|Chaos) Resistance|all Maximum (Elemental )?Resistances)$/i, to: 'max_res', status: 'VERIFIED_DATA', note: 'maximum resistance is not the resistance itself' },
    { id: 'hybrid-spirit', match: /^#% increased Spirit \/ \+# to maximum Mana$/i, to: 'spirit', status: 'VERIFIED_DATA', note: '% Spirit with a Mana line' }
  ];
  // ---------------------------------------------------------------- OMENS
  const OM = CUR + 'Omens/';
  const OMENS = [
    { id: 'omen-sinistral-exaltation', name: 'Omen of Sinistral Exaltation', icon: OM + 'VoodooOmens2Yellow.webp', for: 'add_rare', side: 'Prefix', effect: _T('Следующий Exalted Orb добавляет только Prefix.'), source: 'poe2db_omen' },
    { id: 'omen-dextral-exaltation', name: 'Omen of Dextral Exaltation', icon: OM + 'VoodooOmens3Yellow.webp', for: 'add_rare', side: 'Suffix', effect: _T('Следующий Exalted Orb добавляет только Suffix.'), source: 'poe2db_omen' },
    { id: 'omen-greater-exaltation', name: 'Omen of Greater Exaltation', icon: OM + 'VoodooOmens1Yellow.webp', for: 'add_rare', extraAdds: 1, effect: _T('Следующий Exalted Orb добавляет 2 модификатора.'), source: 'poe2db_omen' },
    { id: 'omen-catalysing-exaltation', name: 'Omen of Catalysing Exaltation', icon: OM + 'OmenOnExaltConsumeQuality.webp', for: 'add_rare', catalysing: true, effect: _T('Следующий Exalted Orb расходует всё качество Catalyst и повышает шанс мода этого типа (×5 при 20% — оценка Craft of Exile).'), source: 'poe2db_omen' },
    { id: 'omen-sinistral-coronation', name: 'Omen of Sinistral Coronation', icon: OM + 'VoodooOmens1Red.webp', for: 'upgrade_rare_keep', side: 'Prefix', effect: _T('Следующий Regal Orb добавляет только Prefix.'), source: 'poe2db_omen' },
    { id: 'omen-dextral-coronation', name: 'Omen of Dextral Coronation', icon: OM + 'VoodooOmens2Red.webp', for: 'upgrade_rare_keep', side: 'Suffix', effect: _T('Следующий Regal Orb добавляет только Suffix.'), source: 'poe2db_omen' },
    { id: 'omen-sinistral-erasure', name: 'Omen of Sinistral Erasure', icon: OM + 'VoodooOmens2Dark.webp', for: 'replace_rare', removeSide: 'Prefix', effect: _T('Следующий Chaos Orb удаляет только Prefix.'), source: 'poe2db_omen' },
    { id: 'omen-dextral-erasure', name: 'Omen of Dextral Erasure', icon: OM + 'VoodooOmens3Dark.webp', for: 'replace_rare', removeSide: 'Suffix', effect: _T('Следующий Chaos Orb удаляет только Suffix.'), source: 'poe2db_omen' },
    { id: 'omen-whittling', name: 'Omen of Whittling', icon: OM + 'VoodooOmens1Dark.webp', for: 'replace_rare', removeLowest: true, effect: _T('Следующий Chaos Orb удаляет модификатор самого низкого уровня.'), source: 'poe2db_omen' },
    { id: 'omen-sinistral-annulment', name: 'Omen of Sinistral Annulment', icon: OM + 'VoodooOmens2Purple.webp', for: 'remove', removeSide: 'Prefix', effect: _T('Следующий Orb of Annulment удаляет только Prefix.'), source: 'poe2db_omen' },
    { id: 'omen-dextral-annulment', name: 'Omen of Dextral Annulment', icon: OM + 'VoodooOmens3Purple.webp', for: 'remove', removeSide: 'Suffix', effect: _T('Следующий Orb of Annulment удаляет только Suffix.'), source: 'poe2db_omen' },
    { id: 'omen-sinistral-crystallisation', name: 'Omen of Sinistral Crystallisation', icon: OM + 'OmenOnPerfectEssencePrefix.webp', for: 'essence_rare', removeSide: 'Prefix', effect: _T('Следующая Perfect/Corrupted Essence удаляет только Prefix.'), source: 'poe2db_omen' },
    { id: 'omen-dextral-crystallisation', name: 'Omen of Dextral Crystallisation', icon: OM + 'OmenOnPerfectEssenceSuffix.webp', for: 'essence_rare', removeSide: 'Suffix', effect: _T('Следующая Perfect/Corrupted Essence удаляет только Suffix.'), source: 'poe2db_omen' },
    { id: 'omen-dextral-necromancy', name: 'Omen of Dextral Necromancy', icon: OM + 'OmenOnAbyssAddSuffixes.webp', for: 'desecrate', side: 'Suffix', effect: _T('Следующая Desecration добавляет только Suffix.'), source: 'poe2db_omen' },
    { id: 'omen-sinistral-necromancy', name: 'Omen of Sinistral Necromancy', icon: OM + 'OmenOnAbyssAddPrefixes.webp', for: 'desecrate', side: 'Prefix', effect: _T('Следующая Desecration добавляет только Prefix.'), source: 'poe2db_omen',
      note: _T('На броне Desecrated Prefix берётся из обычного пула (эксклюзивных Prefix у брони нет).') }
  ];

  // ---------------------------------------------------------------- ESSENCES (poe2db Essence page)
  const ES = CUR + 'Essence/';
  const ARMOUR = ['Boots', 'Gloves', 'Helmets', 'Body Armours'];
  const ESSENCES = [
    { id: 'essence-body', name: 'Essence of the Body', grade: 'normal', icon: ES + 'LifeEssence.webp', on: 'Magic', category: 'life', family: 'life_flat', side: 'Prefix',
      byClass: { 'Body Armours': [100, 119], Helmets: [100, 119], Boots: [80, 99], Gloves: [80, 99] }, text: 'to maximum Life', source: 'poe2db_essence' },
    { id: 'essence-body-greater', name: 'Greater Essence of the Body', grade: 'greater', icon: ES + 'GreaterLifeEssence.webp', on: 'Magic', category: 'life', family: 'life_flat', side: 'Prefix',
      byClass: { 'Body Armours': [120, 139], Helmets: [120, 139], Belts: [120, 139], Shields: [120, 139], Boots: [100, 119], Gloves: [100, 119], Amulets: [100, 119] }, text: 'to maximum Life', modLevel: { Boots: 36, Gloves: 36, Amulets: 36 }, source: 'poe2db_body_g' },
    { id: 'essence-mind-greater', name: 'Greater Essence of the Mind', grade: 'greater', icon: ES + 'GreaterManaEssence.webp', on: 'Magic', category: 'mana', family: 'mana_flat', side: 'Prefix',
      byClass: { Boots: [80, 89], Gloves: [80, 89], Helmets: [80, 89] }, text: 'to maximum Mana', source: 'poe2db_essence' },
    { id: 'essence-enhancement-greater', name: 'Greater Essence of Enhancement', grade: 'greater', icon: ES + 'GreaterDefencesEssence.webp', on: 'Magic', category: 'defence', family: 'inc_defence', side: 'Prefix',
      byClass: Object.fromEntries(ARMOUR.map(c => [c, [68, 79]])), text: _T('% increased Armour, Evasion or Energy Shield (по типу базы)'), source: 'poe2db_essence' },
    { id: 'essence-insulation-greater', name: 'Greater Essence of Insulation', grade: 'greater', icon: ES + 'GreaterFireResistanceEssence.webp', on: 'Magic', category: 'res_fire', family: 'fire_res', side: 'Suffix',
      byClass: Object.fromEntries(ARMOUR.map(c => [c, [31, 35]])), text: '% to Fire Resistance', source: 'poe2db_essence' },
    { id: 'essence-thawing-greater', name: 'Greater Essence of Thawing', grade: 'greater', icon: ES + 'GreaterColdResistanceEssence.webp', on: 'Magic', category: 'res_cold', family: 'cold_res', side: 'Suffix',
      byClass: Object.fromEntries(ARMOUR.map(c => [c, [31, 35]])), text: '% to Cold Resistance', source: 'poe2db_essence' },
    { id: 'essence-grounding-greater', name: 'Greater Essence of Grounding', grade: 'greater', icon: ES + 'GreaterLightningResistanceEssence.webp', on: 'Magic', category: 'res_lightning', family: 'lightning_res', side: 'Suffix',
      byClass: Object.fromEntries(ARMOUR.map(c => [c, [31, 35]])), text: '% to Lightning Resistance', source: 'poe2db_essence' },
    { id: 'essence-ruin-greater', name: 'Greater Essence of Ruin', grade: 'greater', icon: ES + 'GreaterChaosEssence.webp', on: 'Magic', category: 'res_chaos', family: 'chaos_res', side: 'Suffix',
      byClass: Object.fromEntries(ARMOUR.map(c => [c, [16, 19]])), text: '% to Chaos Resistance', source: 'poe2db_essence' },
    { id: 'essence-hysteria', name: 'Essence of Hysteria', grade: 'corrupted', icon: ES + 'CorruptedEssenceHysteria.webp', on: 'Rare', category: 'speed', family: 'movement_speed', side: 'Prefix',
      byClass: { Boots: [30, 30] }, text: '% increased Movement Speed', source: 'poe2db_essence',
      note: _T('Corrupted Essence: на Rare удаляет случайный мод и добавляет свой; с Omen of Sinistral Crystallisation удаляет только Prefix.') },
    { id: 'essence-abyss', name: 'Essence of the Abyss', grade: 'abyss', icon: ES + 'AbyssalEssence.webp', on: 'Rare', category: 'abyssal_mark', family: 'abyssal_mark', side: 'Either',
      byClass: Object.fromEntries(['Boots', 'Gloves', 'Helmets', 'Body Armours', 'Shields', 'Rings', 'Amulets', 'Belts', 'Quivers', 'Weapons'].map(c => [c, null])), text: 'Bears the Mark of the Abyssal Lord', source: 'poe2db_essence',
      note: _T('Удаляет случайный мод и добавляет Mark of the Abyssal Lord (Prefix «Abyssal» или Suffix «of the Abyss», сторона выбирается при применении). Следующая Desecration заменяет Mark на Desecrated-мод уровня ≥30.') }
  ];

  // ---------------------------------------------------------------- ITEM BASES (poe2db Boots_str_int)
  const BOOTS_SI = [
    ['Padded Leggings', 5, 20, 10, 0], ['Secured Leggings', 16, 41, 15, 0], ['Pelt Leggings', 33, 73, 22, 0], ['Weaver Leggings', 45, 96, 28, 0],
    ['Gilt Leggings', 54, 113, 32, 0], ['Pious Leggings', 61, 126, 35, 0], ['Ancient Leggings', 65, 134, 37, 0], ['Adherent Leggings', 45, 96, 28, 0],
    ['Bound Leggings', 51, 107, 31, 0], ['Shamanistic Leggings', 59, 123, 34, 0], ['Faithful Leggings', 65, 134, 37, 0], ['Apostle Leggings', 70, 134, 37, 0],
    ['Warlock Leggings', 75, 134, 37, 0], ['Cryptic Leggings', 80, 134, 37, 0],
    ['Runeforged Padded Leggings', 5, 20, 10, 17], ['Runeforged Secured Leggings', 16, 41, 15, 26], ['Runeforged Pelt Leggings', 33, 73, 22, 34],
    ['Runeforged Weaver Leggings', 45, 96, 28, 39], ['Runeforged Gilt Leggings', 54, 113, 32, 45], ['Runeforged Pious Leggings', 61, 114, 32, 70],
    ['Runeforged Shamanistic Leggings', 59, 113, 32, 49], ['Runeforged Faithful Leggings', 65, 126, 35, 42], ['Runeforged Apostle Leggings', 70, 88, 25, 116],
    ['Runeforged Warlock Leggings', 75, 139, 39, 42], ['Runeforged Cryptic Leggings', 80, 59, 16, 201],
    ['Runemastered Secured Leggings', 38, 58, 17, 41], ['Runemastered Ancient Leggings', 65, 107, 30, 53]
  ];
  const ITEM_BASES = {};
  for (const [name, level, armour, es, ward] of BOOTS_SI) {
    ITEM_BASES[name] = { base_id: name.toLowerCase().replace(/[^a-z]+/g, '_'), name, item_class: 'Boots', defence_type: 'str_int',
      base_stats: { armour, energy_shield: es, runic_ward: ward || null }, requirements: { level }, implicit_modifiers: [],
      pool: 'boots_str_int', version: GAME_VERSION, source: 'poe2db_boots_si' };
  }

  // ---------------------------------------------------------------- MODIFIER POOLS
  // Tier rows: [tier, affixName, requiredItemLevel, [min,max] per stat line]
  const fam = (id, side, category, lines, tiers, extra = {}) => ({ id, side, category, group: id, lines, tiers: tiers.map(t => ({ tier: t[0], name: t[1], ilvl: t[2], ranges: t.slice(3) })), ...extra });
  const RES = (el, names) => fam(el + '_res', 'Suffix', 'res_' + el, [new RegExp('^\\+(\\d+)% to ' + el[0].toUpperCase() + el.slice(1) + ' Resistance$', 'i')],
    names.map((n, i) => [i + 1, n[0], n[1], [n[2], n[3]]]));
  const tiers8 = (names, lvls, ranges) => names.map((n, i) => [i + 1, n, lvls[i], ranges[i]]);
  const TEXT = {
    movement_speed: ['#% increased Movement Speed'], life_flat: ['+# to maximum Life'], mana_flat: ['+# to maximum Mana'],
    flat_ar_es: ['+# to Armour', '+# to maximum Energy Shield'], inc_ar_es: ['#% increased Armour and Energy Shield'],
    inc_ar_es_stun: ['#% increased Armour and Energy Shield', '+# to Stun Threshold'], fire_res: ['+#% to Fire Resistance'], cold_res: ['+#% to Cold Resistance'],
    lightning_res: ['+#% to Lightning Resistance'], chaos_res: ['+#% to Chaos Resistance'], strength: ['+# to Strength'], intelligence: ['+# to Intelligence'],
    life_regen: ['# Life Regeneration per second'], stun_threshold: ['+# to Stun Threshold'], rarity: ['#% increased Rarity of Items found'],
    chill_duration: ['#% reduced Chill Duration on you'], freeze_duration: ['#% reduced Freeze Duration on you'], shock_duration: ['#% reduced Shock Duration on you'],
    attribute_requirements: ['#% reduced Attribute Requirements'], armour_elemental: ['+#% of Armour also applies to Elemental Damage'], es_recharge: ['#% increased Energy Shield Recharge Rate']
  };
  const POOLS = {
    boots_str_int: {
      itemClass: 'Boots', label: 'Str/Int Boots (Armour + Energy Shield)', spawnTag: 'defaultarmourbootsstr_int_armour', source: 'muffins_faithful', version: GAME_VERSION,
      weightsAvailable: false, weightsNote: _T('Craftman 1.0: экспорт данных PoE2 не содержит spawn weights; источники пишут «No weights».'),
      families: [
        fam('movement_speed', 'Prefix', 'speed', [/^(\d+)% increased Movement Speed$/i], [[1, "Hellion's", 82, [35, 35]], [2, "Cheetah's", 65, [30, 30]], [3, "Gazelle's", 46, [25, 25]], [4, "Stallion's", 33, [20, 20]], [5, "Sprinter's", 16, [15, 15]], [6, "Runner's", 1, [10, 10]]]),
        fam('life_flat', 'Prefix', 'life', [/^\+(\d+) to maximum Life$/i], tiers8(["Athlete's", 'Virile', 'Rotund', 'Robust', 'Stout', 'Stalwart', 'Sanguine', 'Healthy', 'Hale'], [60, 54, 46, 38, 33, 24, 16, 6, 1], [[140, 159], [120, 139], [100, 119], [80, 99], [60, 79], [40, 59], [30, 39], [20, 29], [10, 19]])),
        fam('mana_flat', 'Prefix', 'mana', [/^\+(\d+) to maximum Mana$/i], tiers8(['Chalybeous', 'Gentian', 'Opalescent', 'Aqua', 'Cerulean', 'Teal', 'Azure', 'Cobalt', 'Beryl'], [60, 54, 46, 38, 33, 25, 16, 6, 1], [[105, 124], [90, 104], [80, 89], [65, 79], [55, 64], [35, 54], [25, 34], [15, 24], [10, 14]])),
        fam('flat_ar_es', 'Prefix', 'defence', [/^\+(\d+) to Armour$/i, /^\+(\d+) to maximum Energy Shield$/i], [[1, 'Hallowed', 46, [72, 85], [22, 25]], [2, 'Sanctified', 33, [47, 71], [16, 21]], [3, 'Anointed', 16, [17, 46], [9, 15]], [4, 'Blessed', 1, [9, 16], [5, 8]]]),
        fam('inc_ar_es', 'Prefix', 'defence', [/^(\d+)% increased Armour and Energy Shield$/i], tiers8(['Inspired', 'Interpolated', 'Inculcated', 'Infused', 'Instilled', 'Ingrained', 'Infixed'], [65, 60, 54, 46, 33, 16, 2], [[92, 100], [80, 91], [68, 79], [56, 67], [43, 55], [27, 42], [15, 26]])),
        fam('inc_ar_es_stun', 'Prefix', 'defence', [/^(\d+)% increased Armour and Energy Shield$/i, /^\+(\d+) to Stun Threshold$/i], [[1, "Sentinel's", 74, [39, 42], [95, 136]], [2, "Warden's", 63, [33, 38], [64, 94]], [3, "Guardian's", 48, [27, 32], [41, 63]], [4, "Keeper's", 38, [21, 26], [25, 40]], [5, "Protector's", 19, [14, 20], [14, 24]], [6, "Defender's", 10, [6, 13], [8, 13]]]),
        RES('fire', [['of Tzteosh', 82, 41, 45], ['of Magma', 71, 36, 40], ['of the Volcano', 60, 31, 35], ['of the Furnace', 48, 26, 30], ['of the Kiln', 36, 21, 25], ['of the Drake', 24, 16, 20], ['of the Salamander', 12, 11, 15], ['of the Whelpling', 1, 6, 10]]),
        RES('cold', [['of Haast', 82, 41, 45], ['of the Ice', 71, 36, 40], ['of the Polar Bear', 60, 31, 35], ['of the Walrus', 50, 26, 30], ['of the Yeti', 38, 21, 25], ['of the Narwhal', 26, 16, 20], ['of the Penguin', 14, 11, 15], ['of the Seal', 1, 6, 10]]),
        RES('lightning', [['of Ephij', 82, 41, 45], ['of the Lightning', 71, 36, 40], ['of the Maelstrom', 60, 31, 35], ['of the Tempest', 49, 26, 30], ['of the Thunderhead', 37, 21, 25], ['of the Storm', 25, 16, 20], ['of the Squall', 13, 11, 15], ['of the Cloud', 1, 6, 10]]),
        RES('chaos', [['of Bameth', 81, 24, 27], ['of Exile', 68, 20, 23], ['of Expulsion', 56, 16, 19], ['of Eviction', 44, 12, 15], ['of Banishment', 30, 8, 11], ['of the Lost', 16, 4, 7]]),
        fam('strength', 'Suffix', 'attribute', [/^\+(\d+) to Strength$/i], tiers8(['of the Titan', 'of the Leviathan', 'of the Goliath', 'of the Gorilla', 'of the Lion', 'of the Bear', 'of the Wrestler', 'of the Brute'], [74, 66, 55, 44, 33, 22, 11, 1], [[31, 33], [28, 30], [25, 27], [21, 24], [17, 20], [13, 16], [9, 12], [5, 8]])),
        fam('intelligence', 'Suffix', 'attribute', [/^\+(\d+) to Intelligence$/i], tiers8(['of the Virtuoso', 'of the Savant', 'of the Sage', 'of the Philosopher', 'of the Augur', 'of the Prodigy', 'of the Student', 'of the Pupil'], [74, 66, 55, 44, 33, 22, 11, 1], [[31, 33], [28, 30], [25, 27], [21, 24], [17, 20], [13, 16], [9, 12], [5, 8]])),
        fam('life_regen', 'Suffix', 'regen', [/^(?:Regenerate\s+)?([\d.]+)\s+Life(?: Regeneration)? per second$/i], tiers8(['of Recuperation', 'of Convalescence', 'of the Troll', 'of the Hydra', 'of the Starfish', 'of the Flatworm', 'of the Lizard', 'of the Newt'], [58, 47, 35, 26, 17, 11, 5, 1], [[18.1, 23], [13.1, 18], [9.1, 13], [6.1, 9], [4.1, 6], [3.1, 4], [2.1, 3], [1, 2]])),
        fam('stun_threshold', 'Suffix', 'stun', [/^\+(\d+) to Stun Threshold$/i], tiers8(['of Titanium Skin', 'of Obsidian Skin', 'of Corundum Skin', 'of Adamantite Skin', 'of Platinum Skin', 'of Granite Skin', 'of Steel Skin', 'of Iron Skin', 'of Stone Skin', 'of Reinforced Skin', 'of Thick Skin'], [80, 72, 63, 54, 45, 36, 29, 22, 15, 8, 1], [[305, 352], [254, 304], [207, 253], [164, 206], [125, 163], [98, 124], [73, 97], [50, 72], [30, 49], [12, 29], [6, 11]])),
        fam('rarity', 'Suffix', 'rarity', [/^(\d+)% increased Rarity of Items found$/i], [[1, 'of Archaeology', 40, [15, 18]], [2, 'of Raiding', 24, [11, 14]], [3, 'of Plunder', 3, [6, 10]]]),
        fam('chill_duration', 'Suffix', 'ailment', [/^(\d+)% reduced Chill Duration on you$/i], tiers8(['of the Reversal', 'of Dissipation', 'of Entropy', 'of Fluidity', 'of Convection'], [75, 63, 49, 36, 20], [[56, 60], [51, 55], [46, 50], [41, 45], [36, 40]])),
        fam('freeze_duration', 'Suffix', 'ailment', [/^(\d+)% reduced Freeze Duration on you$/i], tiers8(['of Thawing', 'of the Temperate', 'of Defrosting', 'of Unfreezing', 'of Heating'], [75, 63, 49, 36, 20], [[56, 60], [51, 55], [46, 50], [41, 45], [36, 40]])),
        fam('shock_duration', 'Suffix', 'ailment', [/^(\d+)% reduced Shock Duration on you$/i], tiers8(['of Grounding', 'of the Dielectric', 'of the Impedance', 'of Insulation', 'of Earthing'], [75, 63, 49, 36, 20], [[56, 60], [51, 55], [46, 50], [41, 45], [36, 40]])),
        fam('attribute_requirements', 'Suffix', 'utility', [/^(\d+)% reduced Attribute Requirements$/i], tiers8(['of the Proficient', 'of the Skilled', 'of the Talented', 'of the Apt', 'of the Worthy'], [60, 52, 40, 32, 24], [[35, 35], [30, 30], [25, 25], [20, 20], [15, 15]])),
        fam('armour_elemental', 'Suffix', 'defence_utility', [/^\+(\d+)% of Armour also applies to Elemental Damage$/i], tiers8(['of Furring', 'of Padding', 'of Lining', 'of Sheathing', 'of Covering'], [66, 48, 36, 16, 1], [[38, 43], [32, 37], [26, 31], [20, 25], [14, 19]])),
        fam('es_recharge', 'Suffix', 'utility', [/^(\d+)% increased Energy Shield Recharge Rate$/i], [[1, 'of Buffering', 48, [16, 19]]])
      ]
    }
  };

  for (const p of Object.values(POOLS)) for (const f of p.families) f.text = TEXT[f.id] || null;

  // ---------------------------------------------------------------- ABYSS / DESECRATION (poe2db Abyss, Craftman 1.0, conquestcapped 1.0, mobalytics)
  const AB = CUR + 'Abyss/';
  // 8.0.0: "Desecrates a Rare Armour" (client text) — shields and foci carry the armour tag too; until 7.9.1 a shield had no bone and a focus got a Jawbone
  const RIB_CLASSES = ['Boots', 'Gloves', 'Helmets', 'Body Armours', 'Shields', 'Foci'];
  const JAW_CLASSES = ['Weapons', 'Quivers'];
  const COLLAR_CLASSES = ['Amulets', 'Rings', 'Belts'];
  const bone = (id, name, type, grade, classes, icon, extra = {}) => Object.assign({ id, name, type, grade, classes, icon: AB + icon, op: 'desecrate', from: ['Rare'], version: GAME_VERSION, source: 'poe2db_abyss', verified: true }, extra);
  const BONES = [
    bone('gnawed-jawbone', 'Gnawed Jawbone', 'jawbone', 'gnawed', JAW_CLASSES, 'GnawedJawbone.webp', { maxItemLevel: 64 }),
    bone('preserved-jawbone', 'Preserved Jawbone', 'jawbone', 'preserved', JAW_CLASSES, 'PreservedJawbone.webp'),
    bone('ancient-jawbone', 'Ancient Jawbone', 'jawbone', 'ancient', JAW_CLASSES, 'AncientJawbone.webp', { minModLevel: 40 }),
    bone('gnawed-rib', 'Gnawed Rib', 'rib', 'gnawed', RIB_CLASSES, 'GnawedRibs.webp', { maxItemLevel: 64 }),
    bone('preserved-rib', 'Preserved Rib', 'rib', 'preserved', RIB_CLASSES, 'PreservedRibs.webp'),
    bone('ancient-rib', 'Ancient Rib', 'rib', 'ancient', RIB_CLASSES, 'AncientRibs.webp', { minModLevel: 40 }),
    bone('gnawed-collarbone', 'Gnawed Collarbone', 'collarbone', 'gnawed', COLLAR_CLASSES, 'GnawedClavicle.webp', { maxItemLevel: 64 }),
    bone('preserved-collarbone', 'Preserved Collarbone', 'collarbone', 'preserved', COLLAR_CLASSES, 'PreservedCalvicle.webp'),
    bone('ancient-collarbone', 'Ancient Collarbone', 'collarbone', 'ancient', COLLAR_CLASSES, 'AncientClavicle.webp', { minModLevel: 40 }),
    bone('preserved-cranium', 'Preserved Cranium', 'cranium', 'preserved', ['Jewels'], 'PreservedCranium.webp'),
    bone('preserved-vertebrae', 'Preserved Vertebrae', 'vertebrae', 'preserved', ['Waystones'], 'PreservedSpine.webp')
  ];
  const DESECRATION = {
    revealOptions: 3,
    rules: [
      { id: 'rare-only', text: _T('Desecration работает только на Rare, не Corrupted и не Sanctified.'), source: 'conquestcapped_desecration' },
      { id: 'once', text: _T('Предмет с Desecrated-модом нельзя Desecrate повторно (кроме Mark of the Abyssal Lord, который Desecration заменяет).'), source: 'mobalytics_abyss' },
      { id: 'full-removes', text: _T('Если слоты заполнены, удаляется случайный мод и добавляется Desecrated той же стороны.'), source: 'conquestcapped_desecration' },
      { id: 'one-side', text: _T('Если открыта только одна сторона, Desecrated-мод ложится на неё.'), source: 'conquestcapped_desecration' },
      { id: 'reveal-3', text: _T('Reveal в Well of Souls предлагает 3 варианта, нужно выбрать один.'), source: 'conquestcapped_desecration' },
      { id: 'regular-pool', text: _T('Обычные аффиксы в Reveal используют обычные веса; у брони (Boots/Gloves/Helmets/Body) нет эксклюзивных Desecrated Prefix.'), source: 'poe2wiki_desecrated' },
      { id: 'not-fracturable', text: _T('С 1.0 Desecrated-моды нельзя Fracture.'), source: 'craftman_how' }
    ],
    // Exclusive (Amanamu / Kurgal / Ulaman) modifiers come with the snapshot; false only for the small built-in data set.
    exclusivesLoaded: false,
    markMinModLevel: 30
  };
  const ABYSS_OMENS = [
    { id: 'omen-abyssal-echoes', name: 'Omen of Abyssal Echoes', icon: OM + 'OmenOnAbyssRerollOptions.webp', for: 'reveal', rerolls: 1, effect: _T('При следующем Reveal можно один раз перебросить 3 варианта; выбирать можно из первого или второго набора.'), source: 'conquestcapped_desecration' },
    { id: 'omen-light', name: 'Omen of Light', icon: OM + 'OmenOnAnnulRemoveAbyssMod.webp', for: 'remove', removeDesecrated: true, effect: _T('Следующий Orb of Annulment удаляет только Desecrated-моды.'), source: 'poe2db_abyss' },
    { id: 'omen-putrefaction', name: 'Omen of Putrefaction', icon: OM + 'OmenOnAbyssVeilAllAndCorrupt.webp', for: 'desecrate', effect: _T('Следующая Desecration заменяет все моды на до 6 Unrevealed и делает предмет Corrupted.'), source: 'poe2db_abyss', handler: false },
    { id: 'omen-sovereign', name: 'Omen of the Sovereign', icon: OM + 'OmenOnAbyssGuarenteedLichTypeMod1.webp', for: 'desecrate', effect: _T('Оружие/бижутерия: гарантирует Ulaman-мод.'), source: 'poe2db_abyss', handler: false },
    { id: 'omen-liege', name: 'Omen of the Liege', icon: OM + 'OmenOnAbyssGuarenteedLichTypeMod2.webp', for: 'desecrate', effect: _T('Оружие/бижутерия: гарантирует Amanamu-мод.'), source: 'poe2db_abyss', handler: false },
    { id: 'omen-blackblooded', name: 'Omen of the Blackblooded', icon: OM + 'OmenOnAbyssGuarenteedLichTypeMod3.webp', for: 'desecrate', effect: _T('Оружие/бижутерия: гарантирует Kurgal-мод.'), source: 'poe2db_abyss', handler: false }
  ];

  // ---------------------------------------------------------------- CRAFTED MODIFIERS
  // Essences / Perfect & Corrupted Essences / Imbued Alloys write into ONE crafted slot. Crafted and Prefix/Suffix limits are separate.
  // Final socket step (user rule, 5.3.0): armour and weapons that can take an Augment Socket get Artificer's Orb (if no socket) +
  // Greater Iron Rune at the very end. Eligibility = Artificer's Orb description in the snapshot ("Martial Weapon, wand, staff or
  // Armour"); groups follow RePoE base tags ('weapon' = martial, 'armour' incl. Foci / Bucklers / shields; Wands / Staves
  // separately; Sceptres and Quivers carry neither). Effects = RePoE augments.json, Metadata/Items/SoulCores/RuneEnhanceGreater.
  const RUNE_FINISH = {
    rune: { id: 'greater_iron_rune', name: 'Greater Iron Rune', requiredLevel: 30 },
    artificer: 'artificer_s_orb',
    status: 'VERIFIED_DATA', source: 'repoe augments.json (RuneEnhanceGreater) + currencies (Artificer\'s Orb)',
    groups: {
      armour: { re: /^(Body Armours|Helmets|Gloves|Boots|Shields|Tower Shields|Targes|Crest Shields|Bucklers|Foci)$/, effect: '18% increased Armour, Evasion and Energy Shield' },
      martial: { re: /^(One Hand|Two Hand|Bows|Crossbows|Quarterstaves|Warstaves|Spears|Flails|Daggers|Claws|Talismans|Traps)/, effect: '18% increased Physical Damage' },
      caster: { re: /^(Wands|Staves)$/, effect: '50% increased Spell Damage' }
    },
    groupFor(cls) { for (const [k, g] of Object.entries(this.groups)) if (g.re.test(cls || '')) return Object.assign({ key: k }, g); return null; },
    // 6.2.0 (user report): body armours and two-handed weapons take two Augment Sockets, everything else one. Corrupted and
    // Exceptional bases may show more — then the pasted item's own count wins. Source: maxroll.gg runes-and-soul-cores + 1.0 guides.
    TWO: /^(Body Armours|Two Hand (Swords|Axes|Maces)|Quarterstaves|Warstaves|Staves|Bows|Crossbows|Talismans|Traps)$/, // talismans and traps carry the tags weapon + two_hand_weapon in the game data
    limit(cls) { return this.TWO.test(cls || '') ? 2 : 1; },
    /** Sockets on the pasted item: total = "S" tokens of the Sockets line; filled ≈ rune lines (one line per rune). */
    sockets(item) {
      const total = ((item && item.sockets) || '').split(/\s+/).filter(x => /^S$/i.test(x)).length;
      // two equal runes are one line in the item text ("36% increased …"): split the number into runes of the data (6.2.0)
      const cls = item && Data.normalizeClass(item.itemClass), g = cls && RUNE_FINISH.groupFor(cls), own = cls && typeof Data.socketablesFor === 'function' ? Data.socketablesFor(cls) : [], list = own.length || !g ? own : [{ text: [g.effect] }];
      const tpl = t => String(t).replace(/\((rune|augmented)\)/g, '').replace(/[\d.]+/g, '#').trim().toLowerCase(), first = t => parseFloat((String(t).match(/[\d.]+/) || [])[0]);
      const runesIn = line => { const v = first(line), one = [...new Set(list.filter(x => (x.text || []).length === 1 && tpl(x.text[0]) === tpl(line)).map(x => first(x.text[0])))]; let sums = new Set([0]); for (let k = 1; k <= Math.max(1, total); k++) { sums = new Set([...sums].flatMap(a => one.map(b => Math.round((a + b) * 10) / 10))); if (sums.has(v)) return k; } return 1; };
      const filled = Math.min(total, ((item && item.runeMods) || []).reduce((a, m) => a + runesIn(typeof m === 'string' ? m : (m.text || '')), 0));
      return { total, filled, free: total - filled };
    }
  };
  // ---- augment category → item classes (augments.json categories; explicit "target" lists win)
  const AUG_ARMOUR = /^(Body Armours|Helmets|Gloves|Boots|Shields|Tower Shields|Targes|Crest Shields|Bucklers|Foci)$/;
  const AUG_MARTIAL = /^(One Hand (Swords|Axes|Maces)|Two Hand (Swords|Axes|Maces)|Bows|Crossbows|Quarterstaves|Warstaves|Spears|Flails|Daggers|Claws|Talismans|Traps)$/;
  const AUG_CASTER = /^(Wands|Staves)$/;
  const AUG_WORD = { mace: /Maces$/, maces: /Maces$/, sword: /Swords$/, axe: /Axes$/, bow: /^Bows$/, crossbow: /^Crossbows$/, spear: /^Spears$/, quarterstaff: /^(Quarterstaves|Warstaves)$/,
    talisman: /^Talismans$/, dagger: /^Daggers$/, claw: /^Claws$/, flail: /^Flails$/, staff: /^Staves$/, wand: /^Wands$/, sceptre: /^Sceptres$/, focus: /^Foci$/, buckler: /^Bucklers$/, targe: /^Targes$/, trap: /^Traps$/ };
  /** Specificity of an augment category for a class: -1 no match, 0 everything, 1 broad group, 2 named class / target list. */
  function augmentMatch(e, cls) {
    if (Array.isArray(e.targets) && e.targets.length) return e.targets.includes(cls) ? 2 : -1;
    const c = String(e.category || '');
    if (c === 'All') return (AUG_ARMOUR.test(cls) || AUG_MARTIAL.test(cls) || AUG_CASTER.test(cls) || cls === 'Sceptres') ? 0 : -1;
    if (c === 'Armour') return AUG_ARMOUR.test(cls) ? 1 : -1;
    if (c === 'Martial Weapon') return AUG_MARTIAL.test(cls) ? 1 : -1;
    if (c === 'Wand or Staff' || c === 'Caster Weapon') return AUG_CASTER.test(cls) ? 1 : -1;
    if (c === 'Martial Or Caster Weapon' || c === 'Martial Weapon Wand or Staff') return (AUG_MARTIAL.test(cls) || AUG_CASTER.test(cls)) ? 1 : -1;
    if (c === 'Shield') return /^(Shields|Tower Shields|Targes|Crest Shields|Bucklers)$/.test(cls) ? 2 : -1;
    if (c === 'Non-parrying Shields') return /^(Shields|Tower Shields|Targes|Crest Shields)$/.test(cls) ? 2 : -1;
    const words = c.toLowerCase().split(/\s+|\bor\b/).filter(w => AUG_WORD[w]);
    if (!words.length) return -1;
    if (/^(one|two) hand/i.test(c)) return new RegExp('^' + c.replace(/ or .*/i, '').replace(/s?$/, 's') + '$', 'i').test(cls) || words.some(w => w !== 'mace' && w !== 'sword' && AUG_WORD[w].test(cls)) ? 2 : -1;
    return words.some(w => AUG_WORD[w].test(cls)) ? 2 : -1;
  }

  const CRAFTED = { limit: 1, sources: ['essence'], source: 'crafted_limit',
    // Astrid's Creativity (augment socketable, base Metadata/Items/SoulCores/RuneWarpingAdditionalCraftedMod): +1 crafted modifier.
    astrid: { id: 'astrid_s_creativity', name: "Astrid's Creativity", artificer: 'artificer_s_orb', extra: 1, status: 'CROSS_CHECKED', sources: ['repoe base id', 'Diztoh 2H sword guide'] },
    note: _T('Один Crafted-мод на предмет (Essences, Perfect/Corrupted Essences, Imbued Alloys). Desecrated не считается Crafted. Лимит проверяется отдельно от лимитов Prefix/Suffix.') };

  // ---------------------------------------------------------------- FORGEMARKS / BLOODMARKS (Conquerors of Wraeclast, 1.0)
  const MR = 'https://assets.metaroad.gg/poe2-assets/items/currency/conquerorsofwraeclast/';
  const ARMOUR_BELT = ['Boots', 'Gloves', 'Helmets', 'Body Armours', 'Shields', 'Foci', 'Belts']; // a focus is armour in the client data (8.0.0)
  const WEAPON_QUIVER = ['Weapons', 'Quivers'];
  const RING_AMULET = ['Rings', 'Amulets'];
  const forge = (id, name, kind, grade, classes, icon, extra = {}) => Object.assign({ id, name, kind, grade, classes, icon: icon ? MR + icon : null, version: GAME_VERSION, source: 'brandon_reforging', verified: true,
    minModLevel: grade === 'greater' ? 35 : grade === 'perfect' ? 50 : 0 }, extra);
  const FORGE_MATERIALS = [
    forge('scarlet-hide', 'Scarlet Hide', 'forgemark', 'normal', ARMOUR_BELT, 'scarlethide.webp', { maxItemLevel: 64, effect: 'Applies a Forgemark in place of a modifier of your choice on an Armour or Belt' }),
    forge('incurable-hide', 'Incurable Hide', 'forgemark', 'greater', ARMOUR_BELT, 'refinedscarlethide.webp', { effect: 'Applies a Greater Forgemark in place of a modifier of your choice on an Armour or Belt' }),
    forge('undying-hide', 'Undying Hide', 'forgemark', 'perfect', ARMOUR_BELT, 'perfectscarlethide.webp', { effect: 'Applies a Perfect Forgemark in place of a modifier of your choice on an Armour or Belt' }),
    forge('crimson-iron', 'Crimson Iron', 'forgemark', 'normal', WEAPON_QUIVER, 'crimsoniron.webp', { maxItemLevel: 64, effect: 'Applies a Forgemark in place of a modifier of your choice on a Weapon or Quiver' }),
    forge('sanguine-iron', 'Sanguine Iron', 'forgemark', 'greater', WEAPON_QUIVER, 'refinedcrimsoniron.webp', { effect: 'Applies a Greater Forgemark in place of a modifier of your choice on a Weapon or Quiver' }),
    forge('sovereign-iron', 'Sovereign Iron', 'forgemark', 'perfect', WEAPON_QUIVER, 'perfectcrimsoniron.webp', { effect: 'Applies a Perfect Forgemark in place of a modifier of your choice on a Weapon or Quiver' }),
    forge('vermilion-gold', 'Vermilion Gold', 'forgemark', 'normal', RING_AMULET, 'vermiliongold.webp', { maxItemLevel: 64, effect: 'Applies a Forgemark in place of a modifier of your choice on an Amulet or Ring' }),
    forge('auric-gold', 'Auric Gold', 'forgemark', 'greater', RING_AMULET, 'refinedvermiliongold.webp', { effect: 'Applies a Greater Forgemark in place of a modifier of your choice on an Amulet or Ring' }),
    forge('eternal-gold', 'Eternal Gold', 'forgemark', 'perfect', RING_AMULET, 'perfectvermiliongold.webp', { effect: 'Applies a Perfect Forgemark in place of a modifier of your choice on an Amulet or Ring' }),
    forge('raw-bloodstone', 'Raw Bloodstone', 'forgemark', 'normal', ['Jewels'], 'rawbloodstone.webp', { rarity: 'Rare', effect: 'Applies a Forgemark in place of a modifier of your choice on a Jewel (rare jewel)' }),
    forge('crimson-leather', 'Sanguar Thread', 'upgrade', null, ARMOUR_BELT, null, { formerName: 'Crimson Leather', renamedIn: '1.0.0c', maxItemLevel: 35, acts: '1–2', effect: 'Apply an Upgrading Forgemark to a modifier of your choice on an Armour or Belt' }),
    forge('crimson-copper', 'Sanguar Resin', 'upgrade', null, WEAPON_QUIVER, null, { formerName: 'Crimson Copper', renamedIn: '1.0.0c', maxItemLevel: 35, acts: '1–2', effect: 'Apply an Upgrading Forgemark to a modifier of your choice on a Weapon or Quiver' }),
    forge('crimson-silver', 'Sanguar Oil', 'upgrade', null, RING_AMULET, null, { formerName: 'Crimson Silver', renamedIn: '1.0.0c', maxItemLevel: 35, acts: '1–2', effect: 'Apply an Upgrading Forgemark to a modifier of your choice on an Amulet or Ring' }),
    forge('bloodvial-of-eldra', 'Bloodvial of Eldra', 'bloodmark', null, ['Boots', 'Gloves', 'Helmets', 'Body Armours', 'Shields', 'Foci'], 'ezomytebossbloodvial.webp', { effect: 'Applies a Bloodmark in place of a suffix modifier of your choice on an Armour Item', usageNote: _T('Подсказка использования упоминает и Belt; эффект — только Armour.') }),
    forge('bloodvial-of-komaki', 'Bloodvial of Komaki', 'bloodmark', null, ['Weapons'], 'karuibossbloodvial.webp', { effect: 'Applies a Bloodmark in place of a suffix modifier of your choice on a Weapon', usageNote: _T('Подсказка использования упоминает и Quiver; эффект — только Weapon.') }),
    forge('bloodvial-of-rithva', 'Bloodvial of Rithva', 'bloodmark', null, RING_AMULET, 'marakethbossbloodvial.webp', { effect: 'Applies a Bloodmark in place of a suffix modifier of your choice on an Amulet or Ring' }),
    forge('bloodvial-of-sevira', 'Bloodvial of Sevira', 'bloodmark', null, ['Amulets', 'Belts'], 'vampirebossbloodvial1.webp', { effect: 'Applies a Bloodmark in place of a suffix modifier of your choice on an Amulet or Belt' })
  ];
  const FORGE_RULES = {
    multipleForgemarks: true,           // any number of Forgemarks before Reforging
    noForgemarkIfFractured: true,       // an item with an existing fractured mod can't be Forgemarked
    oneReforgePerItem: true,
    oneBloodmark: true,
    bloodmarkSide: 'Suffix',
    bloodforgedModLevel: 65,
    bloodforgedPoolLoaded: false,       // true once a snapshot with the Bloodforged lists is applied
    forgemarkResultSide: 'same-as-replaced', // inferred: the mark occupies the replaced slot (not stated explicitly by sources)
    reforgeBlockers: [
      { id: 'fractured-base', text: _T('Fractured base нельзя Reforge.'), test: 'fracturedBase' },
      { id: 'breach-ring-amulet', text: _T('Кольца и амулеты с модом Essence of the Breach нельзя Reforge.'), classes: RING_AMULET, match: /Maximum Quality/i },
      { id: 'liquid-contempt-jewel', text: _T('Jewel с модом Potent Liquid Contempt нельзя Reforge.'), classes: ['Jewels'], match: /Liquid Contempt/i, matcherNote: _T('точный текст мода не подтверждён — распознаётся по названию') }
    ],
    source: 'brandon_reforging'
  };

  // ---------------------------------------------------------------- GENERIC STAT RECOGNITION
  // Used only when the base has no verified pool. Results are marked "Detected", never "Verified".
  const GENERIC = [
    ['movement_speed', 'Prefix', 'speed', /^\d+% increased Movement Speed$/i],
    ['life_flat', 'Prefix', 'life', /^\+\d+ to maximum Life$/i],
    ['mana_flat', 'Prefix', 'mana', /^\+\d+ to maximum Mana$/i],
    ['flat_defence', 'Prefix', 'defence', /^\+\d+ to (Armour|Evasion Rating|maximum Energy Shield)$/i],
    ['inc_defence', 'Prefix', 'defence', /^\d+% increased (Armour|Evasion Rating|Energy Shield|Armour and Evasion|Armour and Energy Shield|Evasion and Energy Shield)$/i],
    ['added_damage', 'Prefix', 'damage', /^Adds \d+ to \d+ (Physical|Fire|Cold|Lightning|Chaos) Damage( to Attacks)?$/i],
    ['phys_pct', 'Prefix', 'damage', /^\d+% increased Physical Damage$/i],
    ['spell_damage', 'Prefix', 'damage', /^\d+% increased Spell Damage$/i],
    ['fire_res', 'Suffix', 'res_fire', /^\+\d+% to Fire Resistance$/i],
    ['cold_res', 'Suffix', 'res_cold', /^\+\d+% to Cold Resistance$/i],
    ['lightning_res', 'Suffix', 'res_lightning', /^\+\d+% to Lightning Resistance$/i],
    ['chaos_res', 'Suffix', 'res_chaos', /^\+\d+% to Chaos Resistance$/i],
    ['strength', 'Suffix', 'attribute', /^\+\d+ to Strength$/i],
    ['dexterity', 'Suffix', 'attribute', /^\+\d+ to Dexterity$/i],
    ['intelligence', 'Suffix', 'attribute', /^\+\d+ to Intelligence$/i],
    ['life_regen', 'Suffix', 'regen', /Life(?: Regeneration)? per second$/i],
    ['stun_threshold', 'Suffix', 'stun', /^\+\d+ to Stun Threshold$/i],
    ['rarity', 'Suffix', 'rarity', /^\d+% increased Rarity of Items found$/i],
    ['attack_speed', 'Suffix', 'speed_attack', /^\d+% increased Attack Speed$/i],
    ['cast_speed', 'Suffix', 'speed_cast', /^\d+% increased Cast Speed$/i],
    ['crit_chance', 'Suffix', 'crit', /^\d+% increased Critical Hit Chance( for (Attacks|Spells))?$/i],
    ['ailment_duration', 'Suffix', 'ailment', /^\d+% reduced (Chill|Freeze|Shock|Ignite) Duration on you$/i],
    ['attribute_requirements', 'Suffix', 'utility', /^\d+% reduced Attribute Requirements$/i]
  ].map(([family, side, category, re]) => ({ family, side, category, re }));

  // ---------------------------------------------------------------- ITEM_PROFILES
  // Weights: ≥70 core target · 40–69 target · 20–39 acceptable filler · <20 low.
  // User rule (5.6.2): resistances are worth more than attributes on almost every item (a belt with 100 % total
  // resistance sells for far more than one with 70 % and Intelligence) — attributes stay below every resistance.
  const ARMOUR_SUFFIX = { res_fire: 90, res_cold: 90, res_lightning: 90, res_chaos: 45, attribute: 35, regen: 25, defence_utility: 25, stun: 20, ailment: 20, utility: 15, rarity: 15 };
  const PROFILES = {
    Boots:          { label: 'Boots', prefix: { speed: 100, life: 75, defence: 60, mana: 10 }, suffix: ARMOUR_SUFFIX },
    'Body Armours': { label: 'Body Armour', prefix: { spirit: 95, life: 85, defence: 80, mana: 10 }, suffix: ARMOUR_SUFFIX },
    // 6.2.1, measured on the trade (22 Dec 2026): on a 432+ ES helmet +2 Minion ×6.9, Critical Hit Chance ×5.6, a second resistance ×3.4, Rarity only ×1.7
    Helmets:        { label: 'Helmet', prefix: { life: 85, defence: 75, mana: 15 }, suffix: Object.assign({}, ARMOUR_SUFFIX, { rarity: 45, crit: 80 }) },
    Gloves:         { label: 'Gloves', prefix: { life: 80, defence: 70, damage: 40, mana: 10 }, suffix: Object.assign({}, ARMOUR_SUFFIX, { speed_attack: 40 }) },
    Shields:        { label: 'Shield', prefix: { life: 85, defence: 80, block: 55, mana: 10 }, suffix: Object.assign({}, ARMOUR_SUFFIX, { max_res: 60 }) },
    // 6.2.0: flat attack damage is what a ring sells for (unstoppablepoe.com 1.0: three T1 damage mods 49 Divine, Life + three resistances about 1)
    Rings:          { label: 'Ring', prefix: { damage: 85, life: 70, mana: 35 }, suffix: { res_fire: 80, res_cold: 80, res_lightning: 80, res_all: 80, attribute: 35, res_chaos: 50, speed_attack: 40, speed_cast: 50, rarity: 60 } },
    Amulets:        { label: 'Amulet', prefix: { spirit: 90, life: 65, defence: 55, damage: 45, mana: 35 }, suffix: { skill_level: 100, crit: 85, res_all: 80, res_fire: 75, res_cold: 75, res_lightning: 75, attribute: 35, res_chaos: 45, speed_cast: 40, rarity: 45 } },
    Belts:          { label: 'Belt', prefix: { life: 75, defence: 45, mana: 20 }, suffix: { res_fire: 90, res_cold: 90, res_lightning: 90, attribute: 35, res_chaos: 45, stun: 25 } },
    // skill_level (+# to Level of all Attack Skills — Perfect Essence of Battle) is the top attack-weapon suffix; it only becomes a target where the class has that Essence.
    Weapons:        { label: 'Weapon', prefix: { damage: 100, mana: 10 }, suffix: { skill_level: 100, speed_attack: 90, crit: 80, speed_cast: 60, attribute: 25 } },
    // 1.0: "+# to Level of all Spell Skills" on wands / staves / foci / sceptres is a PREFIX (reference 1.0 + imported pool).
    Casters:        { label: 'Caster weapon', prefix: { skill_level: 100, damage: 90, spirit: 70, defence: 60, mana: 30 }, suffix: { speed_cast: 85, crit: 70, attribute: 25, mana: 20 } },
    // 6.2.0: a focus and a sceptre are not wands — their own pools (Energy Shield, resistances; minion levels, Spirit, allies)
    Foci:           { label: 'Focus', prefix: { skill_level: 100, defence: 80, damage: 70, mana: 35 }, suffix: { speed_cast: 65, crit: 65, res_fire: 50, res_cold: 50, res_lightning: 50, res_chaos: 30, mana_regen: 20, attribute: 25 } },
    Sceptres:       { label: 'Sceptre', prefix: { skill_level: 100, spirit: 95, skill_mech: 60, mana: 30 }, suffix: { life: 60, res_all: 55, speed_attack: 50, speed_cast: 50, crit: 50, skill_mech: 40, attribute: 25, mana_regen: 20 } },
    Jewels:         { label: 'Jewel', prefix: {}, suffix: {}, note: _T('Профиль Jewel требует ручной настройки: пул Jewel не загружен.') }
  };
  /**
   * What sells on a class besides the plan's own targets (6.1.0). Applies only to a mod that is ALREADY on the item in the
   * upper half of its tiers: such a mod is kept and counted as value. It never becomes a target of random steps — +2 to
   * skills is far too rare to fish for. Sources: Mobalytics SSF guide (+2 Melee gloves, +2 Minion helmet) and pricing guide
   * (fracture bases: T1 ES + T1 crit helmets), bugfree.gg (+2 Minion helmets), the user's rules (Rarity on gloves).
   */
  const TRADE_VALUE = {
    Helmets: [[/to Level of all .*Skills/, 95], [/increased Critical Hit Chance/, 85]],
    Gloves: [[/to Level of all .*Skills/, 95], [/increased Critical Hit Chance|Critical Damage Bonus/, 75], [/increased Attack Speed/, 75], [/^Adds # to # .*to Attacks/, 65]], // Rarity and one more resistance: ×1 on the trade
    Boots: [[/increased Rarity of Items found/, 75]],
    Rings: [[/^Adds # to # .*to Attacks/, 70], [/increased (Fire|Cold|Lightning|Chaos) Damage$/, 65], [/increased Cast Speed/, 65], [/increased Rarity of Items found/, 70]],
    Amulets: [[/to Level of all .*Skills/, 100], [/increased Critical Hit Chance|Critical Damage Bonus/, 75], [/increased Spell Damage/, 65], [/increased Rarity of Items found/, 70]],
    // Belts: "+1 Charm Slot" was here until 6.2.0 — a 1.0 trade table (junhots.com, 19 Dec) lists thousands of such belts at 1 Chaos
    Bows: [[/Surpassing chance to fire an additional Projectile/, 80]], Quivers: [[/Surpassing chance to fire an additional Projectile/, 75], [/increased Damage with Bow Skills/, 80]],
    Sceptres: [[/increased Spirit$/, 95], [/to Level of all Minion Skills/, 100]]
  };
  /** Worth of a mod on this class, 0–100. kind (defenceKind) tells an Energy Shield item from an Evasion / Armour one. */
  const tradeValue = (cls, lines, kind) => {
    const t = (lines || []).map(x => String(x).replace(/\d+(?:\.\d+)?/g, '#').replace(/^\+#/, '+#')); if (t.length !== 1) return 0;
    const r = (TRADE_VALUE[cls] || []).find(([re]) => re.test(t[0])), guide = r ? r[1] : 0, m = marketEntry(cls, t[0], kind);
    if (!m) return guide;
    // the user's own trade check beats the guides (6.2.1): ranked against the best mod of the same item, and only for a roll as good as the tested one
    if (m.rel < 0.5) return 0;
    const v = parseFloat((String(lines[0]).match(/[\d.]+/) || [])[0]); return v >= m.min ? Math.round(50 + 45 * m.rel) : 0;
  };
  /** Measured on the trade by the user's own check (classvalue.js): class → [{ re, category, side, kind, min, rel }], rel 0…1. */
  let marketProof = {};
  const setMarketProof = p => { marketProof = p || {}; };
  const kindFits = (e, kind) => !e.kind || (kind ? (e.kind === 'es') === !!kind.esOnly : false);
  const marketEntry = (cls, tpl, kind) => (marketProof[cls] || []).find(x => x.re.test(tpl) && kindFits(x, kind)) || null;
  // Approximate maximum defences of a slot at 20% quality on ordinary bases (Mobalytics pricing guide): the closer, the dearer.
  const DEFENCE_MAX = { 'Body Armours': { es: 1100, ev: 2700, ar: 3400 }, Helmets: { es: 620, ev: 1700, ar: 1900 }, Boots: { es: 480, ev: 1400, ar: 1450 }, Gloves: { es: 380, ev: 1100, ar: 1100 } };
  /** What the base defends with, read from its own Prefix pool: { es, ev, ar, esOnly } or null (jewellery, no pool). */
  const defenceKind = pool => {
    const t = ((pool && pool.families) || []).filter(f => f.side === 'Prefix' && /^#% increased (Armour|Evasion|Energy Shield)/.test((f.text || [])[0] || '')).map(f => f.text[0]).join(' ');
    const k = { es: /Energy Shield/.test(t), ev: /Evasion/.test(t), ar: /Armour/.test(t) }; return k.es || k.ev || k.ar ? Object.assign(k, { esOnly: k.es && !k.ev && !k.ar }) : null;
  };
  /** Finished local defence at 20% quality, without runes: base values of the game data + mod lines with numbers. */
  const DEFENCE_KEYS = [['energy_shield', 'Energy Shield', 'es'], ['evasion', 'Evasion', 'ev'], ['armour', 'Armour', 'ar']];
  const defenceOf = (stats, lines) => {
    const keys = DEFENCE_KEYS.filter(([k]) => stats && stats[k]); if (!keys.length) return null;
    let inc = 100; const out = {}, flat = {};
    for (const l of lines) { const m = /^\+?([\d.]+)(%? increased | to (?:maximum )?)(.*)$/.exec(String(l).trim()); if (!m) continue; const v = parseFloat(m[1]);
      if (/increased/.test(m[2])) { if (/^(Armour|Evasion|Energy Shield)/.test(m[3])) inc += v; } else for (const [k, n] of keys) if (m[3] === n || m[3] === n + ' Rating') flat[k] = (flat[k] || 0) + v; }
    for (const [k, , id] of keys) out[id] = ((stats[k].min + stats[k].max) / 2 + (flat[k] || 0)) * inc / 100 * 1.2;
    return out;
  };
  const WEAPON_CLASSES = /^(One Hand|Two Hand|Bows|Crossbows|Quarterstaves|Staves|Wands|Sceptres|Spears|Flails|Daggers|Claws|Quivers|Foci|Talismans|Traps)/i;
  const CLASS_ALIASES = { 'Body Armour': 'Body Armours', Helmet: 'Helmets', Shield: 'Shields', Ring: 'Rings', Amulet: 'Amulets', Belt: 'Belts', Jewel: 'Jewels', Glove: 'Gloves' };
  const UNSUPPORTED_CLASSES = /^(Stackable Currency|Currency|Skill Gems|Support Gems|Uncut|Waystones|Tablets|Relics|Charms|Flasks|Life Flasks|Mana Flasks|Map Fragments|Omen|Socketable|Runes)/i;

  const CATEGORY_LABELS = {
    speed: 'Movement Speed', life: 'Life', mana: 'Mana', defence: 'Defence', damage: 'Damage', res_fire: 'Fire Resistance', res_cold: 'Cold Resistance', res_lightning: 'Lightning Resistance',
    res_chaos: 'Chaos Resistance', attribute: 'Attributes', regen: 'Life Regeneration', stun: 'Stun Threshold', rarity: 'Item Rarity', ailment: 'Ailment Duration',
    utility: 'Utility', abyssal_mark: 'Mark of the Abyssal Lord', defence_utility: 'Armour vs Elemental', speed_attack: 'Attack Speed', speed_cast: 'Cast Speed', crit: 'Critical',
    res_all: 'All Elemental Resistances', mana_regen: 'Mana Regeneration', skill_level: 'Skill Levels', accuracy: 'Accuracy', leech: 'Leech', spirit: 'Spirit', minion: 'Minions', max_res: 'Maximum Resistances', block: 'Block', skill_mech: 'Skill mechanics'
  };

  // ---------------------------------------------------------------- CRAFTING_RULES (versioned)
  const CRAFTING_RULES = [
    { rule_id: 'exalt-needs-space', operation: 'add_rare', preconditions: _T('Rare и свободный слот на стороне, куда может лечь мод'), side_effects: _T('нет'), version: GAME_VERSION, source: 'craftman_how' },
    { rule_id: 'exalt-forced-side', operation: 'add_rare', preconditions: _T('Если свободна только одна сторона, Exalted может добавить мод только туда'), possible_results: _T('Omen стороны не нужен'), version: GAME_VERSION, source: 'craftman_how' },
    { rule_id: 'aug-forced-side', operation: 'add_magic', preconditions: _T('Magic 1/2: новый мод ложится на свободную сторону'), version: GAME_VERSION, source: 'craftman_how' },
    { rule_id: 'mod-group-exclusive', operation: '*', preconditions: _T('Один мод на группу; группа на предмете выпадает из пула'), version: GAME_VERSION, source: 'craftman_how' },
    { rule_id: 'ilvl-gating', operation: '*', preconditions: _T('Тир доступен только если его уровень ≤ Item Level'), version: GAME_VERSION, source: 'craftman_how' },
    { rule_id: 'min-mod-level', operation: 'greater/perfect', preconditions: _T('Greater/Perfect исключают тиры ниже порога (Transmute/Aug 44/70, Regal/Exalt/Chaos 35/50)'), version: GAME_VERSION, source: 'craftman_how' },
    { rule_id: 'fracture-4', operation: 'fracture', preconditions: _T('Rare, ≥4 фиксируемых мода, нет Fractured'), version: GAME_VERSION, source: 'craftman_how' },
    { rule_id: 'desecrate-once', operation: 'desecrate', preconditions: _T('Один раз на предмет; на броне только Suffix'), version: GAME_VERSION, source: 'craftman_how' },
    { rule_id: 'locked-states', operation: '*', preconditions: _T('Corrupted/Mirrored нельзя модифицировать'), version: GAME_VERSION, source: 'craftman_how' }
  ];

  // ---------------------------------------------------------------- WEIGHTS
  // No verified PoE2 spawn weights exist (Craftman 1.0). The emulator/simulator may run an explicit
  // equal-weight-per-tier MODEL; every number produced from it is labelled as a model, never as game odds.
  const WEIGHT_MODEL = { status: 'unknown', model: 'community-weights', note: _T('Веса спавна PoE 2 не опубликованы. Симуляция берёт веса модов, которые измерило сообщество, а без замеров — середину их диапазона. Это оценка, а не игровая вероятность.') };

  // ---------------------------------------------------------------- DATASETS / PATCH MANAGEMENT
  // Each dataset is a complete or partial snapshot. Analysis only runs on complete datasets; partial ones are compare-only.
  const DATASETS = [
    { id: '1.0.0', label: 'PoE 2 1.0.0 · 17.12.2026', complete: true, default: true, note: _T('Пул Str/Int Boots — Path of Muffins (1.0.0); валюты/Omens/Essences/Bones — PoE2DB; правила — Craftman 1.0. Craft of Exile на 18.12.2026 показывает 1.0.0.5.2 — отличия для этого пула не проверены.'),
      rules: { fractureNeeds: _T('не менее 4 фиксируемых модов (Desecrated не считаются)'), desecratedFracturable: false },
      essences: { 'essence-body:Boots': [80, 99], 'essence-body-greater:Boots': [100, 119] } },
    { id: '0.5.5', label: _T('PoE 2 0.5.5 (частично)'), complete: false, note: _T('Только отличия, задокументированные Craftman (данные 0.5.5.10). Для анализа предметов не используется.'),
      rules: { fractureNeeds: _T('не менее 4 модов любого типа'), desecratedFracturable: true },
      essences: { 'essence-body:Boots': [70, 84], 'essence-body-greater:Boots': [85, 99] } }
  ];
  function compareDatasets(aId, bId) {
    const a = DATASETS.find(d => d.id === aId), b = DATASETS.find(d => d.id === bId);
    if (!a || !b) return null;
    const out = [];
    const keys = new Set([...Object.keys(a.rules), ...Object.keys(b.rules)]);
    for (const k of keys) if (JSON.stringify(a.rules[k]) !== JSON.stringify(b.rules[k])) out.push({ kind: 'rule', key: k, from: b.rules[k], to: a.rules[k] });
    const ek = new Set([...Object.keys(a.essences), ...Object.keys(b.essences)]);
    for (const k of ek) {
      const x = a.essences[k], y = b.essences[k];
      if (!y) out.push({ kind: 'added', key: k, to: x }); else if (!x) out.push({ kind: 'removed', key: k, from: y });
      else if (x[0] !== y[0] || x[1] !== y[1]) out.push({ kind: 'changed', key: k, from: y, to: x });
    }
    return { from: b.id, to: a.id, partial: !a.complete || !b.complete, changes: out };
  }

  /** Normal → Greater → Perfect variants of the same action (checked before every add / change of modifiers). */
  const ORB_TIERS = { transmute: ['transmute', 'greater-transmute', 'perfect-transmute'], augment: ['augment', 'greater-augment', 'perfect-augment'],
    regal: ['regal', 'greater-regal', 'perfect-regal'], chaos: ['chaos', 'greater-chaos', 'perfect-chaos'], exalted: ['exalted', 'greater-exalted', 'perfect-exalted'] };
  const Data = {
    ORB_TIERS,
    orbTiers(base) { return (ORB_TIERS[base] || [base]).map(id => CURRENCIES.find(c => c.id === id)).filter(Boolean); },
    GAME_VERSION, DATA_SNAPSHOT, SOURCES, CAPACITY, CURRENCIES, OMENS, ESSENCES, ITEM_BASES, POOLS, GENERIC, PROFILES, CATEGORY_LABELS, CRAFTING_RULES,
    CATEGORY_ERRATA, PATCH_VALUES, BONES, DESECRATION, ABYSS_OMENS, WEIGHT_MODEL, TRADE_VALUE, tradeValue, setMarketProof, marketProofFor: (cls, kind) => (marketProof[cls] || []).filter(e => kindFits(e, kind)), DEFENCE_MAX, defenceKind, defenceOf, DEFENCE_KEYS, DATASETS, compareDatasets, TEXT, CRAFTED, RUNE_FINISH, FORGE_MATERIALS, FORGE_RULES,
    forgeMaterial(id) { return FORGE_MATERIALS.find(f => f.id === id) || null; },
    /** The class bones and bench materials are made for: every weapon is "Weapons"; a quiver, a shield and a focus are not. */
    materialClass(itemClass) { const c = this.normalizeClass(itemClass); return WEAPON_CLASSES.test(c || '') && !/^(Quivers|Foci)$/.test(c) ? 'Weapons' : c; },
    /** Bench materials of a class; with an item level, those the game refuses above their limit are left out. */
    forgeFor(itemClass, ilvl) { const cls = this.materialClass(itemClass); return FORGE_MATERIALS.filter(f => f.classes.includes(cls) && !(f.maxItemLevel && ilvl && ilvl > f.maxItemLevel)); },
    bone(id) { return BONES.find(b => b.id === id) || null; },
    bonesFor(itemClass, ilvl) {
      const cls = this.materialClass(itemClass);
      return BONES.filter(b => b.classes.includes(cls)).map(b => Object.assign({}, b, { usable: !(b.maxItemLevel && ilvl && ilvl > b.maxItemLevel), reason: b.maxItemLevel && ilvl && ilvl > b.maxItemLevel ? 'Item Level ' + ilvl + ' > ' + b.maxItemLevel : null }));
    },
    dataset(id) { return DATASETS.find(d => d.id === id) || DATASETS.find(d => d.default); },
    WEAPON_CLASSES, CLASS_ALIASES, UNSUPPORTED_CLASSES,
    currency(id) {
      const hit = CURRENCIES.find(c => c.id === id) || BONES.find(b => b.id === id) || FORGE_MATERIALS.find(f => f.id === id);
      if (hit) return hit;
      // imported game data (e.g. Artificer's Orb, Astrid's Creativity): name + icon path from the snapshot, never invented
      const snap = root.PCL && root.PCL.DataSnapshot; const c = snap && (snap.currencies || []).find(x => x.id === id);
      return c ? { id: c.id, name: c.name, icon: c.asset && c.asset.path ? 'https://cdn.poe2db.tw/image/' + c.asset.path : null, description: c.description || null, augment: c.augment || null, fromSnapshot: true } : null;
    },
    /**
     * Socketables (runes, soul cores, idols…) that give an effect on this item class, from the imported game data
     * (augments.json → snapshot currencies[].augment). The most specific category wins (Body Armour over Armour).
     * Returns [{ id, name, icon, type, tier, family, requiredLevel, category, text[], stats[] }].
     */
    socketablesFor(itemClass) {
      const cls = this.normalizeClass(itemClass); const snap = root.PCL && root.PCL.DataSnapshot;
      if (!cls || !snap) return [];
      const out = [];
      for (const c of snap.currencies || []) {
        const a = c.augment; if (!a || !Array.isArray(a.effects)) continue;
        let best = null, bestSpec = -1;
        for (const e of a.effects) { const sp = augmentMatch(e, cls); if (sp > bestSpec) { bestSpec = sp; best = e; } }
        if (!best || bestSpec < 0) continue;
        const tier = /^Lesser /.test(c.name) ? 1 : /^Greater /.test(c.name) ? 3 : /^Perfect /.test(c.name) ? 4 : 2;
        out.push({ id: c.id, name: c.name, icon: c.asset && c.asset.path ? 'https://cdn.poe2db.tw/image/' + c.asset.path : null, type: a.type || 'Socketable', tier,
          family: c.name.replace(/^(Lesser|Greater|Perfect) /, ''), requiredLevel: a.requiredLevel, category: best.category, text: best.text || [], stats: best.stats || [] });
      }
      return out;
    },
    omen(id) { return OMENS.find(o => o.id === id) || ABYSS_OMENS.find(o => o.id === id) || null; },
    essence(id) { return ESSENCES.find(e => e.id === id) || null; },
    pool(id) { return POOLS[id] || null; },
    normalizeClass(itemClass) {
      if (!itemClass) return null;
      const c = itemClass.trim();
      return CLASS_ALIASES[c] || c;
    },
    profileFor(itemClass) {
      const c = this.normalizeClass(itemClass);
      if (!c) return null;
      if (PROFILES[c]) return Object.assign({ key: c }, PROFILES[c]);
      if (/^(Wands|Staves|Sceptres|Foci)$/i.test(c)) return Object.assign({ key: 'Casters' }, PROFILES.Casters);
      if (WEAPON_CLASSES.test(c)) return Object.assign({ key: 'Weapons' }, PROFILES.Weapons);
      return null;
    },
    capacityFor(itemClass, rarity) {
      const c = this.normalizeClass(itemClass);
      const cap = CAPACITY[c] || CAPACITY.default;
      const pair = cap[rarity];
      if (!pair) return null;
      return { maxPrefixes: pair[0], maxSuffixes: pair[1], max: pair[0] + pair[1], verified: cap.verified, source: cap.source };
    },
    findBase(text) {
      if (!text) return null;
      let best = null;
      for (const name of Object.keys(ITEM_BASES)) {
        if (text === name || text.endsWith(' ' + name) || text.startsWith(name + ' ') || text.includes(' ' + name + ' ')) {
          if (!best || name.length > best.length) best = name;
        }
      }
      return best ? ITEM_BASES[best] : null;
    },
    allAffixNames() {
      const out = new Set();
      for (const p of Object.values(POOLS)) for (const f of p.families) for (const t of f.tiers) out.add(t.name);
      return out;
    },
    sourceList() { return Object.entries(SOURCES).filter(([, s]) => s.url).map(([id, s]) => Object.assign({ id }, s)); }
  };

  // ---------------------------------------------------------------- IMPORTED SNAPSHOT (offline importer output)
  // When the build embeds src/data-snapshot.js, its per-base pools replace the built-in hand-entered set for the
  // bases it covers. Without a snapshot the app keeps the small built-in dataset and says so (Data.SNAPSHOT = null).
  Data.SNAPSHOT = null;
  /** Local in-game icon (data URI from the imported asset bundle) for a poe2db / RePoE art URL, else the URL itself. */
  let iconTail = null;
  const localIcon = url => {
    const I = PCL.Icons; if (!I || !url) return null;
    const u = String(url); const m = u.match(/(Art\/.+\.(?:webp|png))$/); if (m && I[m[1]]) return I[m[1]];
    // other mirrors use the same art file names in lower case (…/currency/conquerorsofwraeclast/scarlethide.webp)
    if (!iconTail) { iconTail = {}; for (const k of Object.keys(I)) { const t = k.toLowerCase().match(/currency\/.+$/); if (t) iconTail[t[0]] = k; } }
    const t = u.toLowerCase().match(/currency\/[^?#]+\.(?:webp|png)$/); return t && iconTail[t[0]] ? I[iconTail[t[0]]] : null;
  };
  Data.iconSrc = url => (url && String(url).startsWith('data:')) ? url : (localIcon(url) || url);
  Data.isLocalIcon = url => !!(url && (String(url).startsWith('data:') || localIcon(url)));
  Data.applySnapshot = function (snap) {
    if (!snap || snap.format !== 'poe2-crafting-lab/snapshot') return false;
    const ver = (snap.dataset && (snap.dataset.dataset_version || snap.dataset.index_version)) || snap.snapshotId || 'unknown';
    // Keep the app's established family ids where the in-game text is the same (fire_res, life_flat, …): Essences,
    // Versioned category errata for the imported snapshot (root cause v3.3 audit: the importer's stat-id rule sent
    // "+#% of Armour also applies to Elemental Damage" to 'damage' — the defence rule excluded "applies|elemental").
    const categoryErratum = f => {
      const t = (f.text || []).join(' '), h = (f.text || []).join(' / ');
      for (const e of CATEGORY_ERRATA) if ((e.match.test(t) || e.match.test(h)) && f.category !== e.to) { e.applied = (e.applied || 0) + 1; return e.to; }
      return f.category;
    };
    // Quality rules and tests refer to them. Other families get an id from their modifier group.
    const byText = new Map(Object.entries(TEXT).map(([id, lines]) => [lines.join('\n').toLowerCase(), id]));
    // 8.0.0: the belt line comes from the client as "Legacy of Legacy of &lt;Utility Flask&gt;"; the item shows the name of one legacy in its place
    const tidy = f => (!(f.text || []).some(t => /&(lt|gt|amp);/.test(t)) ? f : Object.assign({}, f, (() => { const text = f.text.map(t => t.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').replace(/^(Legacy of )+/, 'Legacy of '));
      return { text, lines: text.map(t => '^' + t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/<[^>]+>/g, '.+').replace(/#/g, '[-+]?[\\d.]+') + '$') }; })()));
    const expand = (f0, used) => {
      const f = tidy(f0), textKey = (f.text || []).join('\n').toLowerCase();
      let id = byText.get(textKey) || f.id;
      while (used.has(id)) id += '_' + f.side[0].toLowerCase();
      used.add(id);
      return { id, side: f.side, category: categoryErratum(f), group: f.group, tags: f.tags || [], text: f.text, lines: (f.lines || []).map(src => new RegExp(src, 'i')),
        tiers: f.tiers.map(t => Array.isArray(t) ? { tier: t[0], name: t[1], ilvl: t[2], ranges: t[3], mod_id: t[4] } : t) };
    };
    const table = snap.families || null;
    for (const [pid, p] of Object.entries(snap.pools || {})) {
      const used = new Set();
      const fams = (p.families || []).map(f => expand(table ? table[f] : f, used));
      applyPatchValues(p.itemClass, fams);
      const special = {};
      // 8.0.0: an id is unique inside the whole pool. "+# to Level of all Skills" (Ulaman) used to share its id with "+# to Level of all Spell Skills",
      // so the parser dropped the special mod and the Abyss page called the ordinary one "Desecration only".
      for (const [k, list] of Object.entries(p.specialFamilies || {})) special[k] = list.map(f => expand(table ? table[f] : f, used));
      POOLS[pid] = { itemClass: p.itemClass, label: p.label, source: 'repoe', version: ver, weightsAvailable: false,
        weightsNote: _T('spawn_weights из клиента определяют только допуск мода к базе; вероятности выпадения PoE2 не опубликованы.'),
        special: p.special || {}, specialFamilies: special, families: fams };
      for (const f of fams) if (f.text && !TEXT[f.id]) TEXT[f.id] = f.text;
    }
    const seen = {};
    for (const b of snap.bases || []) {
      const rec = { base_id: b.id, name: b.name, item_class: b.itemClass, base_stats: b.properties || {}, requirements: { level: b.level || null }, implicit_modifiers: b.implicits || [], drop_level: b.drop_level, pool: b.pool, version: ver, source: 'repoe', icon: b.asset || null };
      if (seen[b.name]) {
        if (seen[b.name].pool !== rec.pool) { seen[b.name].ambiguous = true; (seen[b.name].alternatives = seen[b.name].alternatives || []).push(rec); }
        continue;
      }
      seen[b.name] = rec; ITEM_BASES[b.name] = rec;
    }
    // Essences from the PoE2DB Essence page (resolved against client mods by the importer): one record per (Essence, modifier family).
    if (snap.essences && snap.essences.essences) {
      const builtinByName = {}; for (const e of ESSENCES) (builtinByName[e.name] = builtinByName[e.name] || []).push(e);
      const famFor = (cls, o) => { for (const p of Object.values(POOLS)) { if (p.itemClass !== cls && CLASS_ALIASES[p.itemClass] !== cls) continue; const f = p.families.find(x => x.group === o.group && x.side === o.side); if (f) return f; } return null; };
      const slugE = x => String(x || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
      const recs = [];
      for (const e of snap.essences.essences) {
        if (e.effect === 'special') continue;
        const groups = new Map();
        for (const o of e.outcomes) {
          if (o.match !== 'exact' || !o.side) continue;
          for (const cls of o.classes) {
            const f = famFor(cls, o);
            const famId = f ? f.id : 'ess_' + slugE(o.group || o.modId).replace(/-/g, '_');
            const key = famId;
            if (!groups.has(key)) groups.set(key, { family: famId, category: f ? f.category : o.category, side: o.side, group: o.group, template: o.template, inPool: !!f, byClass: {}, rangesByClass: {}, modLevel: {}, modId: {}, text: o.text });
            const g = groups.get(key); g.byClass[cls] = o.ranges[0] || null; g.rangesByClass[cls] = o.ranges; g.modLevel[cls] = o.modLevel; g.modId[cls] = o.modId;
          }
        }
        const builtin = builtinByName[e.name] || [];
        for (const g of groups.values()) {
          const b = builtin.find(x => x.family === g.family);
          const base = 'essence-' + slugE(e.name).replace(/^(lesser|greater|perfect)-essence-of-(the-)?(.+)$/, '$3-$1').replace(/^essence-of-(the-)?/, '');
          const id = b ? b.id : base + (groups.size > 1 ? '--' + g.family.replace(/_/g, '-') : '');
          recs.push({ id, name: e.name, grade: e.tier, icon: 'https://cdn.poe2db.tw/image/' + e.icon, on: e.effect === 'upgrade' ? 'Magic' : 'Rare', category: g.category || 'other', family: g.family, side: g.side,
            byClass: g.byClass, rangesByClass: g.rangesByClass, modLevel: g.modLevel, template: g.template, text: g.template.replace(/^[+]?#%?\s*/, ''), essenceOnly: !g.inPool, fracturedOutcome: !!e.fractured,
            source: 'poe2db_essence_page', provenance: { page: e.page, modIds: g.modId, match: 'exact', confidence: 'verified' }, note: b && b.note || null });
        }
      }
      const keep = ESSENCES.filter(e => e.id === 'essence-abyss');
      ESSENCES.length = 0; recs.concat(keep).forEach(r => ESSENCES.push(r));
      SOURCES.poe2db_essence_page = { name: 'PoE2DB — Essence · ' + String(snap.essences.downloadedAt || '').slice(0, 10), url: 'https://poe2db.tw/us/Essence', use: _T('Гарантированный мод каждой Essence по классам предметов; сторона и группа мода — из данных клиента') };
    }
    // the default dataset now describes the imported snapshot (patch inferred from 1.0.0c renames when the export has no version)
    // Minimum Modifier Level of Greater / Perfect currency from the imported game data (PoE2DB Currency page) wins over built-in values.
    for (const sc of snap.currencies || []) if (typeof sc.minModLevel === 'number') {
      const c = CURRENCIES.find(x => x.name === sc.name);
      if (c) { c.minModLevel = sc.minModLevel; c.levelSource = 'snapshot'; }
    }
    const inferred = (snap.currencies || []).some(c => /^Sanguar (Thread|Oil|Resin)$/.test(c.name)) ? '1.0.0c' : null;
    const dsv = (snap.dataset && (snap.dataset.dataset_version || snap.dataset.index_version)) || (inferred ? '≥' + inferred : '?');
    DATASETS[0].label = 'PoE 2 ' + dsv + ' · RePoE ' + String(snap.importedAt || '').slice(0, 10);
    if (snap.capacity && snap.capacity.Jewels) CAPACITY.Jewels = { Normal: [0, 0], Magic: snap.capacity.Jewels.Magic, Rare: snap.capacity.Jewels.Rare, source: snap.capacity.Jewels.source, verified: snap.capacity.Jewels.verified };
    for (const c of ['Tower Shields', 'Targes', 'Crest Shields', 'Bucklers']) CLASS_ALIASES[c] = CLASS_ALIASES[c] || 'Shields';
    if (Object.values(POOLS).some(p => p.specialFamilies && p.specialFamilies.desecrated && p.specialFamilies.desecrated.length)) DESECRATION.exclusivesLoaded = true;
    if (Object.values(POOLS).some(p => p.specialFamilies && p.specialFamilies.bloodforged && p.specialFamilies.bloodforged.length)) FORGE_RULES.bloodforgedPoolLoaded = true;
    Data.SNAPSHOT = { id: snap.snapshotId, dataset: snap.dataset, importedAt: snap.importedAt, coverage: snap.coverage || [], warnings: snap.warnings || [], counts: snap.counts || {}, source: 'RePoE PoE2 export', pools: Object.keys(snap.pools || {}).length, bases: (snap.bases || []).length, families: table ? table.length : null, currencies: snap.currencies || [], essences: snap.essences ? { stats: snap.essences.stats, pages: snap.essences.pages, downloadedAt: snap.essences.downloadedAt } : null, iconsLocal: snap.iconsLocal || null };
    return true;
  };
  if (!PCL.DataSnapshot && typeof process !== 'undefined' && process.env && process.env.PCL_SNAPSHOT && typeof require !== 'undefined') PCL.DataSnapshot = require(require('path').resolve(process.env.PCL_SNAPSHOT)); // tests only
  // An updated, validated snapshot activated through Auto Database Updates (desktop service) replaces the built-in one.
  Data.BUILTIN_SNAPSHOT_ID = PCL.DataSnapshot ? PCL.DataSnapshot.snapshotId : null;
  Data.ACTIVE_SNAPSHOT = PCL.DataSnapshotOverride ? 'updated' : PCL.DataSnapshot ? 'builtin' : 'none';
  if (PCL.DataSnapshotOverride) Data.applySnapshot(PCL.DataSnapshotOverride);
  else if (PCL.DataSnapshot) Data.applySnapshot(PCL.DataSnapshot);
  PCL.Data = Data;
  if (typeof module !== 'undefined' && module.exports) module.exports = Data;
})(typeof globalThis !== 'undefined' ? globalThis : this);
