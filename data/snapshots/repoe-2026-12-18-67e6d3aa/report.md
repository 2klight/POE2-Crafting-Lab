# Отчёт импорта данных PoE2 — OK

Датасет: — · версия из index.json: — · импорт: 2026-12-19T16:58:34.650Z

## Предупреждения
- 1408 семейств без категории — Quality Analyzer покажет их как NEUTRAL
- 21 обычных модов без текста
- PoE2DB Essence: 11 исходов не сопоставлены с модом клиента — сторона и группа для них неизвестны
- версия патча в файлах экспорта не указана — снимок помечен датой загрузки; версию игры нужно подтвердить отдельно

## Счётчики

| Показатель | Значение |
|---|---|
| basesTotal | 5921 |
| basesReleased | 4654 |
| basesNonUnique | 1942 |
| basesCraftable | 1941 |
| basesEmptyPool | 1 |
| basesUniqueOnly | 9 |
| basesUnreleased | 3 |
| basesLegacy | 2 |
| basesExcludedClass | 2712 |
| basesDuplicateName | 32 |
| modsTotal | 18698 |
| modsNoBase | 1391 |
| modsUnique | 11692 |
| modsEssenceOnly | 0 |
| modsCorrupted | 126 |
| modsDesecrated | 470 |
| modsBloodforged | 70 |
| modsCrafted | 45 |
| modsNoText | 21 |
| tiersMissingLevel | 0 |
| modsMissingGroup | 198 |
| familiesNoText | 0 |
| familiesNoCategory | 1408 |
| poolsCompiled | 542 |
| assetsResolvable | 1253 |
| assetsUnresolved | 0 |
| membership | mods_by_base.json (пулы экспорта), сверка со spawn-тегами |
| membershipMismatches | 0 |
| familiesNoTags | 2003 |
| socketablesWithEffects | 318 |

## Покрытие по классам

| Класс (RePoE) | Класс приложения | Баз | С пулом | Лимит аффиксов |
|---|---|---|---|---|
| Amulets | Amulets | 26 | 26 | rule |
| Belts | Belts | 20 | 20 | rule |
| Body Armours | Body Armours | 370 | 370 | rule |
| Boots | Boots | 192 | 192 | rule |
| Bows | Bows | 37 | 37 | rule |
| Bucklers | Bucklers | 51 | 51 | rule |
| Charms | Charms | 13 | 13 | нет правила |
| Claws | Claws | 13 | 13 | rule |
| Crest Shields | Crest Shields | 45 | 45 | rule |
| Crossbows | Crossbows | 38 | 38 | rule |
| Daggers | Daggers | 24 | 23 | rule |
| Flails | Flails | 21 | 21 | rule |
| Foci | Foci | 51 | 51 | rule |
| Gloves | Gloves | 203 | 203 | rule |
| Helmets | Helmets | 260 | 260 | rule |
| Jewels | Jewels | 8 | 8 | rule |
| Life Flasks | Life Flasks | 9 | 9 | нет правила |
| Mana Flasks | Mana Flasks | 10 | 10 | нет правила |
| One Hand Axes | One Hand Axes | 21 | 21 | rule |
| One Hand Maces | One Hand Maces | 44 | 44 | rule |
| One Hand Swords | One Hand Swords | 27 | 27 | rule |
| Quarterstaves | Quarterstaves | 39 | 39 | rule |
| Quivers | Quivers | 11 | 11 | rule |
| Relics | Relics | 7 | 7 | нет правила |
| Rings | Rings | 28 | 28 | rule |
| Sceptres | Sceptres | 16 | 16 | rule |
| Spears | Spears | 37 | 37 | rule |
| Staves | Staves | 19 | 19 | rule |
| Tablet | Tablet | 8 | 8 | нет правила |
| Talismans | Talismans | 31 | 31 | rule |
| Targes | Targes | 47 | 47 | rule |
| Tower Shields | Tower Shields | 59 | 59 | rule |
| Traps | Traps | 22 | 22 | rule |
| Two Hand Axes | Two Hand Axes | 21 | 21 | rule |
| Two Hand Maces | Two Hand Maces | 43 | 43 | rule |
| Two Hand Swords | Two Hand Swords | 36 | 36 | rule |
| Wands | Wands | 19 | 19 | rule |
| Waystones | Waystones | 16 | 16 | нет правила |

## Исключённые классы (не крафтовые / наследие PoE1)
- Support Gems: 739
- Skill Gems: 697
- Quest Items: 392
- Map Fragments: 151
- Hidden Items: 74
- Incubators: 62
- Atlas Upgrade Items: 61
- Meta Skill Gem: 56
- Heist Targets: 47
- Instance Local Items: 42
- ConventionTreasure: 39
- Heist Tools: 37
- Breachstones: 26
- Vault Keys: 26
- Pieces: 22
- Misc Map Items: 21
- Uncut Skill Gems: 21
- Pantheon Souls: 20
- Uncut Spirit Gems: 17
- Contracts: 15
- Microtransactions: 13
- Heist Gear: 13
- Pinnacle Keys: 13
- GiftBox: 11
- Blueprints: 9
- Delve Socketable Currency: 8
- Delve Stackable Socketable Currency: 8
- Transcendent Arm: 7
- PinnacleKey_OLD: 6
- Transcendent Leg: 6
- Heist Cloaks: 5
- Heist Brooches: 5
- Trial Coins: 5
- Inscribed Ultimatum: 5
- Uncut Support Gems: 5
- Wombgifts: 5
- Memories: 4
- Sanctified Relics: 3
- Incursion Items: 2
- UncutSkillGem_OLD: 2
- Currency: 2
- Coin: 2
- Fishing Rods: 1
- Expedition Logbooks: 1
- Expedition Logbook: 1
- Archnemesis Mods: 1
- UncutSupportGem_OLD: 1
- UncutReservationGem_OLD: 1
- Divination Cards: 1
- Sentinels: 1

## Дополнительные источники
- currencyLevels: undefined файлов · Minimum Modifier Level: 10 валют (Greater / Perfect)
- poe2db/pages: 6 файлов · Essence: 95 шт., исходов 180 (точно 169, по шаблону 0, без сопоставления 11)
- assets: 194 файлов · иконки валют: локально 194 из 701

## Исходы Essences (PoE2DB → моды клиента)

| Essence | Классы | Мод | Сторона | Сопоставление |
|---|---|---|---|---|
| Lesser Essence of the Body | Armour or Belt | +(30-39) to maximum Life | Prefix | точно: IncreasedLife3 |
| Lesser Essence of the Body | Jewellery | +(20-29) to maximum Life | Prefix | точно: IncreasedLife2 |
| Lesser Essence of the Mind | Belt, Boots, Gloves, Helmet or Jewellery | +(25-34) to maximum Mana | Prefix | точно: IncreasedMana3 |
| Lesser Essence of Enhancement | Armour | (27-42)% increased Armour, Evasion and Energy Shield | Prefix | точно: LocalIncreasedArmourAndEvasionAndEnergyShield2 |
| Lesser Essence of Abrasion | One Handed Melee Weapon or Bow | Adds (4-6) to (7-11) Physical Damage | Prefix | точно: LocalAddedPhysicalDamage2 |
| Lesser Essence of Abrasion | Two Handed Melee Weapon, Trap or Crossbow | Adds (5-8) to (9-14) Physical Damage | Prefix | точно: LocalAddedPhysicalDamageTwoHand2 |
| Lesser Essence of Flames | One Handed Melee Weapon or Bow | Adds (4-6) to (7-10) Fire Damage | Prefix | точно: LocalAddedFireDamage2 |
| Lesser Essence of Flames | Two Handed Melee Weapon, Trap or Crossbow | Adds (5-9) to (9-15) Fire Damage | Prefix | точно: LocalAddedFireDamageTwoHand2 |
| Lesser Essence of Ice | One Handed Melee Weapon or Bow | Adds (3-5) to (6-9) Cold Damage | Prefix | точно: LocalAddedColdDamage2 |
| Lesser Essence of Ice | Two Handed Melee Weapon, Trap or Crossbow | Adds (5-8) to (8-13) Cold Damage | Prefix | точно: LocalAddedColdDamageTwoHand2 |
| Lesser Essence of Electricity | One Handed Melee Weapon or Bow | Adds 1 to (13-19) Lightning Damage | Prefix | точно: LocalAddedLightningDamage2 |
| Lesser Essence of Electricity | Two Handed Melee Weapon, Trap or Crossbow | Adds (1-2) to (17-25) Lightning Damage | Prefix | точно: LocalAddedLightningDamageTwoHand2 |
| Lesser Essence of Ruin | Armour, Belt or Jewellery | +(4-7)% to Chaos Resistance | Suffix | точно: ChaosResist1 |
| Lesser Essence of Battle | Martial Weapon | +(61-84) to Accuracy Rating | Prefix | точно: IncreasedAccuracy3 |
| Lesser Essence of Sorcery | Wand | (24-26)% more Spell Damage | Prefix | точно: MoreSpellDamageOnWeapon2 |
| Lesser Essence of Sorcery | Focus | (13-15)% more Spell Damage | Prefix | точно: MoreSpellDamageOnFocus2 |
| Lesser Essence of Sorcery | Staff | (38-43)% more Spell Damage | Prefix | точно: MoreSpellDamageOnTwoHandWeapon2 |
| Lesser Essence of Haste | Melee Weapon | (11-13)% increased Attack Speed | Suffix | точно: IncreasedAttackSpeed3 |
| Lesser Essence of Haste | Ranged Weapon | (8-10)% increased Attack Speed | Suffix | точно: IncreasedAttackSpeed2 |
| Lesser Essence of the Infinite | Equipment | +(9-12) to Strength, Dexterity or Intelligence | — | нет — не используется |
| Essence of the Body | Belt, Body Armour, Helmet or Shield | +(100-119) to maximum Life | Prefix | точно: IncreasedLife7 |
| Essence of the Body | Amulet, Boots, Gloves or Ring | +(80-99) to maximum Life | Prefix | точно: IncreasedLife6 |
| Essence of the Mind | Belt, Boots, Gloves or Helmet | +(65-79) to maximum Mana | Prefix | точно: IncreasedMana6 |
| Essence of the Mind | Jewellery | +(80-89) to maximum Mana | Prefix | точно: IncreasedMana7 |
| Essence of Enhancement | Armour | (56-67)% increased Armour, Evasion and Energy Shield | Prefix | точно: LocalIncreasedArmourAndEvasionAndEnergyShield4 |
| Essence of Abrasion | One Handed Melee Weapon or Bow | Adds (10-15) to (18-26) Physical Damage | Prefix | точно: LocalAddedPhysicalDamage5 |
| Essence of Abrasion | Two Handed Melee Weapon, Trap or Crossbow | Adds (13-20) to (23-34) Physical Damage | Prefix | точно: LocalAddedPhysicalDamageTwoHand5 |
| Essence of Flames | One Handed Melee Weapon or Bow | Adds (20-24) to (32-37) Fire Damage | Prefix | точно: LocalAddedFireDamage5 |
| Essence of Flames | Two Handed Melee Weapon, Trap or Crossbow | Adds (27-34) to (41-52) Fire Damage | Prefix | точно: LocalAddedFireDamageTwoHand5 |
| Essence of Ice | One Handed Melee Weapon or Bow | Adds (17-20) to (26-32) Cold Damage | Prefix | точно: LocalAddedColdDamage5 |
| Essence of Ice | Two Handed Melee Weapon, Trap or Crossbow | Adds (23-28) to (35-43) Cold Damage | Prefix | точно: LocalAddedColdDamageTwoHand5 |
| Essence of Electricity | One Handed Melee Weapon or Bow | Adds (1-3) to (55-60) Lightning Damage | Prefix | точно: LocalAddedLightningDamage5 |
| Essence of Electricity | Two Handed Melee Weapon, Trap or Crossbow | Adds (1-4) to (73-81) Lightning Damage | Prefix | точно: LocalAddedLightningDamageTwoHand5 |
| Essence of Ruin | Armour, Belt or Jewellery | +(8-11)% to Chaos Resistance | Suffix | точно: ChaosResist2 |
| Essence of Battle | Martial Weapon | +(124-167) to Accuracy Rating | Prefix | точно: IncreasedAccuracy5 |
| Essence of Sorcery | Wand | (32-36)% more Spell Damage | Prefix | точно: MoreSpellDamageOnWeapon4 |
| Essence of Sorcery | Focus | (16-17)% more Spell Damage | Prefix | точно: MoreSpellDamageOnFocus3 |
| Essence of Sorcery | Staff | (51-57)% more Spell Damage | Prefix | точно: MoreSpellDamageOnTwoHandWeapon4 |
| Essence of Haste | Melee Weapon | (17-19)% increased Attack Speed | Suffix | точно: LocalIncreasedAttackSpeed5 |
| Essence of Haste | Ranged Weapon | (11-13)% increased Attack Speed | Suffix | точно: IncreasedAttackSpeed3 |
| Essence of the Infinite | Equipment | +(17-20) to Strength, Dexterity or Intelligence | — | нет — не используется |
| Greater Essence of the Body | Belt, Body Armour, Helmet or Shield | +(120-139) to maximum Life | Prefix | точно: IncreasedLife8 |
| Greater Essence of the Body | Amulet, Boots or Gloves | +(100-119) to maximum Life | Prefix | точно: IncreasedLife7 |
| Greater Essence of the Mind | Belt, Boots, Gloves or Helmet | +(80-89) to maximum Mana | Prefix | точно: IncreasedMana7 |
| Greater Essence of the Mind | Jewellery | +(90-104) to maximum Mana | Prefix | точно: IncreasedMana8 |
| Greater Essence of Enhancement | Armour | (68-79)% increased Armour, Evasion and Energy Shield | Prefix | точно: LocalIncreasedArmourAndEvasionAndEnergyShield5 |
| Greater Essence of Abrasion | One Handed Melee Weapon or Bow | Adds (16-24) to (28-42) Physical Damage | Prefix | точно: LocalAddedPhysicalDamage7 |
| Greater Essence of Abrasion | Two Handed Melee Weapon, Trap or Crossbow | Adds (21-32) to (36-54) Physical Damage | Prefix | точно: LocalAddedPhysicalDamageTwoHand7 |
| Greater Essence of Flames | One Handed Melee Weapon or Bow | Adds (35-44) to (56-71) Fire Damage | Prefix | точно: LocalAddedFireDamage7 |
| Greater Essence of Flames | Two Handed Melee Weapon, Trap or Crossbow | Adds (51-64) to (77-98) Fire Damage | Prefix | точно: LocalAddedFireDamageTwoHand7 |
| Greater Essence of Ice | One Handed Melee Weapon or Bow | Adds (31-38) to (47-59) Cold Damage | Prefix | точно: LocalAddedColdDamage7 |
| Greater Essence of Ice | Two Handed Melee Weapon, Trap or Crossbow | Adds (42-53) to (64-81) Cold Damage | Prefix | точно: LocalAddedColdDamageTwoHand7 |
| Greater Essence of Electricity | One Handed Melee Weapon or Bow | Adds (1-6) to (85-107) Lightning Damage | Prefix | точно: LocalAddedLightningDamage7 |
| Greater Essence of Electricity | Two Handed Melee Weapon, Trap or Crossbow | Adds (1-8) to (117-149) Lightning Damage | Prefix | точно: LocalAddedLightningDamageTwoHand7 |
| Greater Essence of Ruin | Armour, Belt or Jewellery | +(16-19)% to Chaos Resistance | Suffix | точно: ChaosResist4 |
| Greater Essence of Battle | Martial Weapon, Gloves or Quiver | +(237-346) to Accuracy Rating | Prefix | точно: IncreasedAccuracy7 |
| Greater Essence of Sorcery | Wand | (42-46)% more Spell Damage | Prefix | точно: MoreSpellDamageOnWeapon6 |
| Greater Essence of Sorcery | Focus | (18-19)% more Spell Damage | Prefix | точно: MoreSpellDamageOnFocus4 |
| Greater Essence of Sorcery | Staff | (67-76)% more Spell Damage | Prefix | точно: MoreSpellDamageOnTwoHandWeapon6 |
| Greater Essence of Haste | Melee Weapon | (23-25)% increased Attack Speed | Suffix | точно: LocalIncreasedAttackSpeed7 |
| Greater Essence of Haste | Ranged Weapon | (14-16)% increased Attack Speed | Suffix | точно: IncreasedAttackSpeed4 |
| Greater Essence of the Infinite | Equipment | +(25-27) to Strength, Dexterity or Intelligence | — | нет — не используется |
| Perfect Essence of the Body | Body Armour | (8-10)% increased maximum Life | Prefix | точно: EssenceIncreasedLifePercent1 |
| Perfect Essence of the Mind | Ring | (4-6)% increased maximum Mana | Prefix | точно: EssenceIncreasedManaPercent1 |
| Perfect Essence of Enhancement | Amulet | (20-30)% increased Global Armour, Evasion and Energy Shield | Prefix | точно: EssenceGlobalDefences1 |
| Perfect Essence of Abrasion | One Handed Melee Weapon or Bow | Gain (15-20)% of Damage as Extra Physical Damage | Prefix | точно: EssenceDamageasExtraPhysical1 |
| Perfect Essence of Abrasion | Two Handed Melee Weapon, Trap or Crossbow | Gain (25-33)% of Damage as Extra Physical Damage | Prefix | точно: EssenceDamageasExtraPhysical2H |
| Perfect Essence of Flames | One Handed Melee Weapon or Bow | Gain (15-20)% of Damage as Extra Fire Damage | Prefix | точно: EssenceDamageasExtraFire1 |
| Perfect Essence of Flames | Two Handed Melee Weapon, Trap or Crossbow | Gain (25-33)% of Damage as Extra Fire Damage | Prefix | точно: EssenceDamageasExtraFire2H |
| Perfect Essence of Ice | One Handed Melee Weapon or Bow | Gain (15-20)% of Damage as Extra Cold Damage | Prefix | точно: EssenceDamageasExtraCold1 |
| Perfect Essence of Ice | Two Handed Melee Weapon, Trap or Crossbow | Gain (25-33)% of Damage as Extra Cold Damage | Prefix | точно: EssenceDamageasExtraCold2H |
| Perfect Essence of Electricity | One Handed Melee Weapon or Bow | Gain (15-20)% of Damage as Extra Lightning Damage | Prefix | точно: EssenceDamageasExtraLightning1 |
| Perfect Essence of Electricity | Two Handed Melee Weapon, Trap or Crossbow | Gain (25-33)% of Damage as Extra Lightning Damage | Prefix | точно: EssenceDamageasExtraLightning2H |
| Perfect Essence of Ruin | Body Armour | (10-15)% of Physical Damage from Hits taken as Chaos Damage | Prefix | точно: EssencePhysicalDamageTakenAsChaos1 |
| Perfect Essence of Battle | One Handed Melee Weapon or Bow | +2 to Level of all Attack Skills | Suffix | точно: EssenceAttackSkillLevel1H1 |
| Perfect Essence of Battle | Two Handed Melee Weapon, Trap or Crossbow | +3 to Level of all Attack Skills | Suffix | точно: EssenceAttackSkillLevel2H1 |
| Perfect Essence of Sorcery | Wand | +2 to Level of all Spell Skills | Prefix | точно: EssenceSpellSkillLevel1HPrefix1 |
| Perfect Essence of Sorcery | Staff | +3 to Level of all Spell Skills | Suffix | точно: EssenceSpellSkillLevel1H1 |
| Perfect Essence of Haste | Martial Weapon | (20-25)% chance to gain Onslaught on Killing Hits with this Weapon | Suffix | точно: EssenceOnslaughtonKill1 |
| Perfect Essence of the Infinite | Amulet | (7-10)% increased Strength, Dexterity or Intelligence | — | нет — не используется |
| Lesser Essence of Seeking | Martial Weapon | (17-26)% increased Critical Hit Chance | Suffix | точно: LocalIncreasedCriticalStrikeChance2 |
| Lesser Essence of Seeking | Focus or Wand | (34-39)% increased Critical Hit Chance for Spells | Suffix | точно: SpellCriticalStrikeChance2 |
| Lesser Essence of Seeking | Staff | (50-59)% increased Critical Hit Chance for Spells | Suffix | точно: SpellCriticalStrikeChanceTwoHand2 |
| Essence of Seeking | Martial Weapon | (27-36)% increased Critical Hit Chance | Suffix | точно: LocalIncreasedCriticalStrikeChance3 |
| Essence of Seeking | Focus or Wand | (40-46)% increased Critical Hit Chance for Spells | Suffix | точно: SpellCriticalStrikeChance3 |
| Essence of Seeking | Staff | (60-69)% increased Critical Hit Chance for Spells | Suffix | точно: SpellCriticalStrikeChanceTwoHand3 |
| Greater Essence of Seeking | Martial Weapon | (37-46)% increased Critical Hit Chance | Suffix | точно: LocalIncreasedCriticalStrikeChance4 |
| Greater Essence of Seeking | Focus or Wand | (47-53)% increased Critical Hit Chance for Spells | Suffix | точно: SpellCriticalStrikeChance4 |
| Greater Essence of Seeking | Staff | (70-79)% increased Critical Hit Chance for Spells | Suffix | точно: SpellCriticalStrikeChanceTwoHand4 |
| Perfect Essence of Seeking | Body Armour | Hits against you have (40-50)% reduced Critical Damage Bonus | Suffix | точно: EssenceReducedCriticalDamageAgainstYou1 |
| Essence of Hysteria | Helmet | +1 to Level of all Minion Skills | Prefix | точно: GlobalMinionSpellSkillGemLevelWeaponPrefix1 |
| Essence of Hysteria | Body Armour | (64-97) to (98-145) Physical Thorns damage | Prefix | точно: AttackerTakesDamage6 |
| Essence of Hysteria | Gloves | (25-29)% increased Critical Damage Bonus | Suffix | точно: CriticalMultiplier4 |
| Essence of Hysteria | Boots | 30% increased Movement Speed | Prefix | точно: MovementVelocity5 |
| Essence of Hysteria | Ring | (50-59)% increased Mana Regeneration Rate | Suffix | точно: ManaRegeneration5 |
| Essence of Hysteria | Amulet | (19-21)% of Damage taken Recouped as Life | Suffix | точно: DamageTakenGainedAsLife4_ |
| Essence of Hysteria | Belt | +(254-304) to Stun Threshold | Suffix | точно: StunThreshold10 |
| Essence of Hysteria | Shield | (20-24)% increased Block chance | Prefix | точно: LocalBlockChance2 |
| Essence of Hysteria | Quiver | (36-40)% increased Damage with Bow Skills | Prefix | точно: DamageWithBows5 |
| Essence of Hysteria | Focus | (20-23)% increased Energy Shield Recharge Rate | Suffix | точно: EnergyShieldRechargeRate5______ |
| Essence of Delirium | Body Armour | Allocates a random Notable Passive Skill | — | нет — не используется |
| Essence of Horror | Gloves or Boots | 60% increased effect of Socketed Augment Items | Suffix | точно: EssenceLocalRuneAndSoulCoreEffect1 |
| Essence of Insanity | Belt | On Corruption, Item gains two Enchantments | Suffix | точно: EssenceCorruptForTwoEnchantments1 |
| Essence of the Abyss | Equipment | Mark of the Abyssal Lord | — | нет — не используется |
| Essence of the Breach | Jewellery | +20% to Maximum Quality | Prefix | точно: EssenceBreach |
| Lesser Essence of Insulation | Armour, Belt or Jewellery | +(11-15)% to Fire Resistance | Suffix | точно: FireResist2 |
| Essence of Insulation | Armour, Belt or Jewellery | +(21-25)% to Fire Resistance | Suffix | точно: FireResist4 |
| Greater Essence of Insulation | Armour, Belt or Jewellery | +(31-35)% to Fire Resistance | Suffix | точно: FireResist6 |
| Perfect Essence of Insulation | Belt | (26-30)% of Fire Damage taken Recouped as Life | Suffix | точно: EssenceFireRecoupLife1 |
| Lesser Essence of Thawing | Armour, Belt or Jewellery | +(11-15)% to Cold Resistance | Suffix | точно: ColdResist2 |
| Essence of Thawing | Armour, Belt or Jewellery | +(21-25)% to Cold Resistance | Suffix | точно: ColdResist4 |
| Greater Essence of Thawing | Armour, Belt or Jewellery | +(31-35)% to Cold Resistance | Suffix | точно: ColdResist6 |
| Perfect Essence of Thawing | Helmet | (26-30)% of Cold Damage taken Recouped as Life | Suffix | точно: EssenceColdRecoupLife1 |
| Lesser Essence of Grounding | Armour, Belt or Jewellery | +(11-15)% to Lightning Resistance | Suffix | точно: LightningResist2 |
| Essence of Grounding | Armour, Belt or Jewellery | +(21-25)% to Lightning Resistance | Suffix | точно: LightningResist4 |
| Greater Essence of Grounding | Armour, Belt or Jewellery | +(31-35)% to Lightning Resistance | Suffix | точно: LightningResist6 |
| Perfect Essence of Grounding | Gloves | (26-30)% of Lightning Damage taken Recouped as Life | Suffix | точно: EssenceLightningRecoupLife1 |
| Lesser Essence of Alacrity | Focus or Wand | (13-15)% increased Cast Speed | Suffix | точно: IncreasedCastSpeed2 |
| Lesser Essence of Alacrity | Staff | (19-23)% increased Cast Speed | Suffix | точно: IncreasedCastSpeedTwoHand2 |
| Essence of Alacrity | Focus or Wand | (16-18)% increased Cast Speed | Suffix | точно: IncreasedCastSpeed3 |
| Essence of Alacrity | Staff | (24-28)% increased Cast Speed | Suffix | точно: IncreasedCastSpeedTwoHand3 |
| Greater Essence of Alacrity | Focus or Wand | (22-24)% increased Cast Speed | Suffix | точно: IncreasedCastSpeed5 |
| Greater Essence of Alacrity | Staff | (34-37)% increased Cast Speed | Suffix | точно: IncreasedCastSpeedTwoHand5 |
| Perfect Essence of Alacrity | Focus or Wand | (18-20)% increased Mana Cost Efficiency | Suffix | точно: EssenceManaCostReduction |
| Perfect Essence of Alacrity | Staff | (28-32)% increased Mana Cost Efficiency | Suffix | точно: EssenceManaCostReduction2H |
| Lesser Essence of Opulence | Boots, Gloves, Helmet or Jewellery | (6-10)% increased Rarity of Items found | Suffix | точно: ItemFoundRarityIncrease1 |
| Essence of Opulence | Boots, Gloves, Helmet or Jewellery | (11-14)% increased Rarity of Items found | Suffix | точно: ItemFoundRarityIncrease2 |
| Greater Essence of Opulence | Boots, Gloves, Helmet or Jewellery | (15-18)% increased Rarity of Items found | Suffix | точно: ItemFoundRarityIncrease3 |
| Perfect Essence of Opulence | Gloves | (10-15)% increased Quantity of Gold Dropped by Slain Enemies | Suffix | точно: EssenceGoldDropped1 |
| Lesser Essence of Command | Sceptre | Allies in your Presence deal (35-44)% increased Damage | Prefix | точно: NearbyAlliesAllDamage2 |
| Essence of Command | Sceptre | Allies in your Presence deal (55-64)% increased Damage | Prefix | точно: NearbyAlliesAllDamage4 |
| Greater Essence of Command | Sceptre | Allies in your Presence deal (75-89)% increased Damage | Prefix | точно: NearbyAlliesAllDamage6 |
| Perfect Essence of Command | Sceptre | Aura Skills have (15-20)% increased Magnitudes | Suffix | точно: EssenceAuraEffect1 |
| Runic Alloy | Ring | +(37-49) to maximum Runic Ward | Prefix | точно: AlloyMaximumRunicWard1 |
| Runic Alloy | Amulet | (6-10)% increased maximum Runic Ward | Prefix | точно: AlloyMaximumRunicWardPercent1 |
| Runic Alloy | Belt | (15-20)% increased Runic Ward Regeneration Rate | Prefix | точно: AlloyRunicWardRechargeRate1 |
| Adaptive Alloy | Staff | Gain (42-52)% of Damage as Extra Fire Damage while you are missing Runic Ward | Prefix | точно: AlloyDamageAsExtraFireTwoHandWhileMissingRunicWard1 |
| Adaptive Alloy | Wand | Gain (21-26)% of Damage as Extra Fire Damage while you are missing Runic Ward | Prefix | точно: AlloyDamageAsExtraFireWhileMissingRunicWard1 |
| Adaptive Alloy | Sceptre | (30-50)% Surpassing Chance to gain a Puppet Master stack whenever you use a Command Skill | Prefix | точно: AlloyPuppetMasterChance1 |
| Adaptive Alloy | Gloves | (10-15)% increased Attack Speed while missing Runic Ward | Suffix | точно: AlloyAttackSpeedIfMissingWardRecently1 |
| Protective Alloy | Belt | Recover (32-45) Runic Ward when a Charm is used | Prefix | точно: AlloyRecoverRunicWardOnCharmUse1 |
| Protective Alloy | Weapons | +(51-74) to maximum Runic Ward | Suffix | точно: AlloyMaximumRunicWardWeapon1 |
| Protective Alloy | Shield | Recover (10-15) Runic Ward when you Block | Suffix | точно: AlloyRunicWardOnBlock1 |
| Expansive Alloy | Gloves | Remnants can be collected from (35-50)% further away | Suffix | точно: AlloyRemnantPickupRange1 |
| Expansive Alloy | Body Armour | (35-50)% increased Presence Area of Effect | Suffix | точно: AlloyPresenceAreaOfEffect1 |
| Expansive Alloy | Helmet | (18-29)% increased Mana Cost Efficiency | Prefix | точно: AlloyManaCostEfficiency1 |
| Expansive Alloy | Boots | Temporary Minion Skills have +(1-2) to Limit of Minions summoned | Suffix | точно: AlloyTemporaryMinionSkillLimit1 |
| Swift Alloy | Gloves | (9-12)% increased Cast Speed | Suffix | точно: IncreasedCastSpeed1 |
| Swift Alloy | Ring | (7-9)% increased Attack Speed | Suffix | точно: AlloyAttackSpeedRing1 |
| Swift Alloy | Shield or Focus | (30-49)% increased Totem Placement speed | Suffix | точно: AlloyTotemPlacementSpeed1 |
| Cyclonic Alloy | Body Armour | (30-15)% reduced Slowing Potency of Debuffs on You | Suffix | точно: AlloyReducedSlowPotency1 |
| Cyclonic Alloy | Boots | (15-19)% increased Skill Effect Duration | Suffix | точно: AlloySkillEffectDuration1 |
| Cyclonic Alloy | Gloves | (20-25)% increased Duration of Damaging Ailments on Enemies | Suffix | точно: AlloyDamagingAilmentDuration1 |
| Cyclonic Alloy | Helmet | (35-42)% increased Archon Buff duration | Suffix | точно: AlloyArchonDuration1 |
| Prismatic Alloy | Gloves | Damage Penetrates (9-15)% Elemental Resistances | Prefix | точно: AlloyElementalPenetration1 |
| Prismatic Alloy | Martial Weapon | (20-30)% increased Magnitude of Ailments you inflict | Suffix | точно: AlloyAilmentMagnitude1 |
| Prismatic Alloy | Focus, Staff or Wand | (40-50)% increased Exposure Effect | Suffix | точно: AlloyExposureEffect1 |
| Prismatic Alloy | Sceptre | Minions have (40-49)% increased Magnitude of Damaging Ailments | Suffix | точно: AlloyMinionDamagingAilmentMagnitude1 |
| Mystic Alloy | Helmet | Spell Skills have (10-15)% increased Area of Effect | Suffix | точно: AlloySpellAreaOfEffect1 |
| Mystic Alloy | Gloves | (10-15)% increased Area of Effect for Attacks | Suffix | точно: AlloyAttackAreaOfEffect1 |
| Mystic Alloy | Boots | +(10-15) to Spirit | Suffix | точно: AlloySpiritOnBoots1 |
| Mystic Alloy | Quiver | Projectile Attacks have (25-35)% chance to Chain | Suffix | точно: AlloyChanceToChain1 |
| Mystic Alloy | Caster Weapon | +1 to maximum number of Elemental Infusions | Suffix | точно: MaximumInfusions1 |
| Sovereign Alloy | Weapons | (20-30)% increased effect of Socketed Augment Items | Suffix | точно: AlloyEffectOfSocketedAugments1 |
| Sovereign Alloy | Armour | (24-30)% increased Runic Ward | Prefix | точно: AlloyLocalWardIncreasePercent1 |
| Sovereign Alloy | Jewellery or Belt | (20-30)% increased Explicit Resistance Modifier magnitudes | Prefix | точно: AlloyEffectOfResistanceMods1 |
| Celestial Alloy | Staff or Wand | +(142-188) to maximum Mana+1 to Level of all Spell Skills | — | нет — не используется |
| Celestial Alloy | Martial Weapon | +(327-427) to Accuracy Rating(5-8)% increased Critical Hit Chance | — | нет — не используется |
| Transcendent Alloy | Staff | Gain (11-16)% of Elemental Damage as Extra Cold Damage(39-47)% increased Cast Speed | — | нет — не используется |
| Transcendent Alloy | Focus or Wand | Gain (7-11)% of Elemental Damage as Extra Cold Damage(26-31)% increased Cast Speed | — | нет — не используется |
| Transcendent Alloy | Martial Weapon | (15-20)% increased Physical Damage+(7-10) to all Attributes | — | нет — не используется |
| The Runebinder's Alloy | Staff | (25-50)% chance to gain Nature's Archon when your Plants Overgrow | Suffix | точно: AlloyNaturesArchon1 |
| The Runebinder's Alloy | Wand | +1 to Limit for Elemental Skills | Suffix | точно: AlloyElementalSkillLimit1 |
| The Runebinder's Alloy | Sceptre | +(3-4) maximum stacks of Puppet Master | Suffix | точно: AlloyPuppeteerStacks1 |
| The Runebinder's Alloy | Crossbow | +2 to Ballista Totem Limit | Suffix | точно: AlloyBallistaLimit1 |
| The Runebinder's Alloy | Bow | (40-50)% increased Effect of your Mark Skills | Suffix | точно: AlloyMarkEffect |
| The Runefather's Alloy | Mace | (60-75)% chance for Skills to retain 40% of Glory on use | Suffix | точно: AlloyRetainGlory1 |
| The Runefather's Alloy | Quarterstaff | Tempest Bells are destroyed after an additional (4-5) Hits | Suffix | точно: AlloyBellLimit1 |
| The Runefather's Alloy | Spear | +(8-10) to Weapon Range | Suffix | точно: AlloyMeleeStrikeRange1 |
| The Runefather's Alloy | Talisman | Lightning Damage from Hits also Contributes to Flammability and Ignite Magnitudes | Suffix | точно: AlloyLightningDamageIgnites1 |

## Essences (95)
- Lesser Essence of the Body — lesser
- Lesser Essence of the Mind — lesser
- Lesser Essence of Enhancement — lesser
- Lesser Essence of Abrasion — lesser
- Lesser Essence of Flames — lesser
- Lesser Essence of Ice — lesser
- Lesser Essence of Electricity — lesser
- Lesser Essence of Ruin — lesser
- Lesser Essence of Battle — lesser
- Lesser Essence of Sorcery — lesser
- Lesser Essence of Haste — lesser
- Lesser Essence of the Infinite — lesser
- Essence of the Body — normal
- Essence of the Mind — normal
- Essence of Enhancement — normal
- Essence of Abrasion — normal
- Essence of Flames — normal
- Essence of Ice — normal
- Essence of Electricity — normal
- Essence of Ruin — normal
- Essence of Battle — normal
- Essence of Sorcery — normal
- Essence of Haste — normal
- Essence of the Infinite — normal
- Greater Essence of the Body — greater
- Greater Essence of the Mind — greater
- Greater Essence of Enhancement — greater
- Greater Essence of Abrasion — greater
- Greater Essence of Flames — greater
- Greater Essence of Ice — greater
- Greater Essence of Electricity — greater
- Greater Essence of Ruin — greater
- Greater Essence of Battle — greater
- Greater Essence of Sorcery — greater
- Greater Essence of Haste — greater
- Greater Essence of the Infinite — greater
- Perfect Essence of the Body — perfect
- Perfect Essence of the Mind — perfect
- Perfect Essence of Enhancement — perfect
- Perfect Essence of Abrasion — perfect
- Perfect Essence of Flames — perfect
- Perfect Essence of Ice — perfect
- Perfect Essence of Electricity — perfect
- Perfect Essence of Ruin — perfect
- Perfect Essence of Battle — perfect
- Perfect Essence of Sorcery — perfect
- Perfect Essence of Haste — perfect
- Perfect Essence of the Infinite — perfect
- Lesser Essence of Seeking — lesser
- Essence of Seeking — normal
- Greater Essence of Seeking — greater
- Perfect Essence of Seeking — perfect
- Essence of Hysteria — special
- Essence of Delirium — special
- Essence of Horror — special
- Essence of Insanity — special
- Essence of the Abyss — special
- Essence of the Breach — normal
- Lesser Essence of Insulation — lesser
- Essence of Insulation — normal
- Greater Essence of Insulation — greater
- Perfect Essence of Insulation — perfect
- Lesser Essence of Thawing — lesser
- Essence of Thawing — normal
- Greater Essence of Thawing — greater
- Perfect Essence of Thawing — perfect
- Lesser Essence of Grounding — lesser
- Essence of Grounding — normal
- Greater Essence of Grounding — greater
- Perfect Essence of Grounding — perfect
- Lesser Essence of Alacrity — lesser
- Essence of Alacrity — normal
- Greater Essence of Alacrity — greater
- Perfect Essence of Alacrity — perfect
- Lesser Essence of Opulence — lesser
- Essence of Opulence — normal
- Greater Essence of Opulence — greater
- Perfect Essence of Opulence — perfect
- Lesser Essence of Command — lesser
- Essence of Command — normal
- Greater Essence of Command — greater
- Perfect Essence of Command — perfect
- Runic Alloy — alloy
- Adaptive Alloy — alloy
- Protective Alloy — alloy
- Expansive Alloy — alloy
- Swift Alloy — alloy
- Cyclonic Alloy — alloy
- Prismatic Alloy — alloy
- Mystic Alloy — alloy
- Sovereign Alloy — alloy
- Celestial Alloy — alloy
- Transcendent Alloy — alloy
- The Runebinder's Alloy — alloy
- The Runefather's Alloy — alloy

## Omens (50)
- Aldur's Saga — non-crafting: While this item is active in your inventory your next Logbook adds special modifiers to revealed Grand Expedition areas
- Medved's Saga — non-crafting: While this item is active in your inventory your next Logbook guarantees a Medved encounter in the revealed Biome
- Vorana's Saga — non-crafting: While this item is active in your inventory your next Logbook guarantees a Vorana encounter in the revealed Biome
- Uhtred's Saga — non-crafting: While this item is active in your inventory your next Logbook guarantees an Uhtred encounter in the revealed Biome
- Olroth's Saga — non-crafting: While this item is active in your inventory your next Logbook guarantees an Olroth encounter in the revealed Biome
- Omen of Refreshment — non-crafting: While this item is active in your inventory fully recover your flask and charm charges when you reach Low Life
- Omen of Resurgence — non-crafting: While this item is active in your inventory fully recover your Life, Mana and Energy Shield when you reach Low Life
- Omen of Amelioration — non-crafting: While this item is active in your inventory prevent 75% of Experience loss when you die
- Omen of Whittling — crafting: While this item is active in your inventory your next Chaos Orb will remove the lowest level modifier
- Omen of Sinistral Erasure — crafting: While this item is active in your inventory your next Chaos Orb will remove only prefix modifiers
- Omen of Dextral Erasure — crafting: While this item is active in your inventory your next Chaos Orb will remove only suffix modifiers
- Omen of Sinistral Alchemy — crafting: While this item is active in your inventory your next Orb of Alchemy will result in the maximum number of prefix modifiers
- Omen of Dextral Alchemy — crafting: While this item is active in your inventory your next Orb of Alchemy will result in the maximum number of suffix modifiers
- Omen of Sinistral Coronation — crafting: While this item is active in your inventory your next Regal Orb will add only prefix modifiers
- Omen of Dextral Coronation — crafting: While this item is active in your inventory your next Regal Orb will add only suffix modifiers
- Omen of Corruption — crafting: While this item is active in your inventory your next Vaal Orb will always result in change
- Omen of Greater Exaltation — crafting: While this item is active in your inventory your next Exalted Orb will add two random modifiers
- Omen of Sinistral Exaltation — crafting: While this item is active in your inventory your next Exalted Orb will add only prefix modifiers
- Omen of Dextral Exaltation — crafting: While this item is active in your inventory your next Exalted Orb will add only suffix modifiers
- Omen of Greater Annulment — crafting: While this item is active in your inventory your next Orb of Annulment will remove two modifiers
- Omen of Sinistral Annulment — crafting: While this item is active in your inventory your next Orb of Annulment will remove only prefix modifiers
- Omen of Dextral Annulment — crafting: While this item is active in your inventory your next Orb of Annulment will remove only suffix modifiers
- Omen of Answered Prayers — non-crafting: While this item is active in your inventory the next Shrine you click on will grant an additional Effect
- Omen of Secret Compartments — non-crafting: While this item is active in your inventory the next Strongbox you click on will be reopenable
- Omen of the Hunt — non-crafting: While this item is active in your inventory the next Possessed monster you kill will Release and manifest all Azmeri Spirits
- Omen of Reinforcements — non-crafting: While this item is active in your inventory the next Rogue Exile you encounter will summon an ally
- Omen of Homogenising Exaltation — crafting: While this item is active in your inventory your next Exalted Orb will add a Modifier of the same type as an existing Modifier on the Item
- Omen of Homogenising Coronation — crafting: While this item is active in your inventory your next Regal Orb will add a Modifier of the same type as an existing Modifier on the Item
- Omen of Gambling — non-crafting: While this item is active in your inventory your next Gamble purchase will have a 50% chance of costing no Gold and not consuming this Omen
- Omen of Bartering — non-crafting: While this item is active in your inventory your next sold item's Gold value will be incorrectly assessed by the Vendor
- Omen of Recombination — unclassified
- Omen of the Blessed — crafting: While this item is active in your inventory your next Divine Orb will only reroll Implicit Modifiers
- Omen of Chaotic Rarity — crafting: While this item is active in your inventory your next Chaos Orb will replace all Modifiers on a Waystone with Modifiers that do not grant Item Rarity
- Omen of Chaotic Quantity — crafting: While this item is active in your inventory your next Chaos Orb will replace all Modifiers on a Waystone with Modifiers that do not grant Pack Size
- Omen of Chaotic Monsters — crafting: While this item is active in your inventory your next Chaos Orb will replace all Modifiers on a Waystone with Modifiers that do not grant Monster Rarity
- Omen of Chaotic Effectiveness — crafting: While this item is active in your inventory your next Chaos Orb will replace all Modifiers on a Waystone with Modifiers that do not grant Monster Effectiveness
- Omen of Chance — non-crafting: While this item is active in your inventory your next Orb of Chance will not destroy the Item
- Omen of the Ancients — non-crafting: While this item is active in your inventory your next Orb of Chance will upgrade the Item to a random Unique of the same Item Class
- Omen of Sanctification — crafting: While this item is active in your inventory your next Divine Orb used on a Rare item will Sanctify it
- Omen of Dextral Crystallisation — crafting: While this item is active in your inventory your next  Alloy, Perfect or Corrupted Essence will remove only Suffix modifiers
- Omen of Sinistral Crystallisation — crafting: While this item is active in your inventory your next  Alloy, Perfect or Corrupted Essence will remove only Prefix modifiers
- Omen of Catalysing Exaltation — crafting: While this item is active in your inventory your next Exalted Orb will consume all Catalyst Quality to increase the chance of the corresponding type of Modifier
- Omen of Abyssal Echoes — abyss: While this item is active in your inventory the next time you reveal Desecrated modifiers you can reroll the options once
- Omen of the Sovereign — abyss: While this item is active in your inventory your next Weapon or Jewellery Desecration attempt will guarantee a random Ulaman modifier
- Omen of the Liege — abyss: While this item is active in your inventory your next Weapon or Jewellery Desecration attempt will guarantee a random Amanamu modifier
- Omen of the Blackblooded — abyss: While this item is active in your inventory your next Weapon or Jewellery Desecration attempt will guarantee a random Kurgal modifier
- Omen of Putrefaction — abyss: While this item is active in your inventory your next Desecration attempt will replace all modifiers on the item creating an item with up to 6 Unrevealed modifiers and Corrupting the item
- Omen of Light — abyss: While this item is active in your inventory your next Orb of Annulment will remove only Desecrated modifiers
- Omen of Sinistral Necromancy — abyss: While this item is active in your inventory your next Desecration attempt will add only prefix modifiers
- Omen of Dextral Necromancy — abyss: While this item is active in your inventory your next Desecration attempt will add only suffix modifiers
