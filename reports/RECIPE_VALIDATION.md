# Recipe validation report

Generated 2026-12-19T12:41:53.979Z · app 5.3.0 · data repoe-2026-12-18-67e6d3aa (imported 2026-12-19T06:27:07.130Z) · knowledge base 1.0.0

Knowledge base 1.0.0 (patch 1.0.0c, checked 2026-12-19): 50 rules, 13 recipes, 16 negative recipes, 29 sources (18 actually retrieved).

Rules by status: VERIFIED_DATA 18, CROSS_CHECKED 17, ESTIMATED 2, UNKNOWN 5, DISPUTED 4, OUTDATED 1, GUIDE_ONLY 3.

## Sources

| Source | Level | Retrieved | Patch | Note |
|---|---|---|---|---|
| [RePoE PoE2 export (local import)](https://repoe-fork.github.io/poe2/) | 2 | yes | 1.0.0c | base_items, mods, mods_by_base, tags — files hashed in data/snapshots/*/manifest.json |
| [PoE2DB Essence page (saved 2026-12-18)](https://poe2db.tw/us/Essence) | 4 | yes | 1.0.0c | — |
| [PoE2DB Currency page (saved 2026-12-18)](https://poe2db.tw/us/Currency) | 4 | yes | 1.0.0c | — |
| [PoE2DB Perfect Essence of Battle](https://poe2db.tw/us/Perfect_Essence_of_Battle) | 4 | yes | — | stored copy 2026-12-18; lists Talismans (+3); Required Level 57 |
| [Path of Muffins — Perfect Essence of Battle](https://pathofmuffins.com/essences/perfect-essence-of-battle) | 4 | yes | 1.0.0 | game data 1.0.0 (17 Dec 2026); no Talismans; required level 72 |
| [PoE2DB Catalysts](https://poe2db.tw/us/Catalysts) | 4 | yes | — | 13 ring/amulet + 13 jewel catalysts; each "Replaces other quality types" |
| [PoE2DB Omen of Catalysing Exaltation](https://poe2db.tw/us/Omen_of_Catalysing_Exaltation) | 4 | yes | — | item text only; no multiplier |
| [PoE2DB Quality](https://poe2db.tw/us/Quality) | 4 | yes | — | default maximum 20%; Essence of the Breach: Jewellery +20% to Maximum Quality (first 100 000 characters read) |
| [PoE2Wiki Quality](https://www.poe2wiki.net/wiki/Quality) | 4 | no | — | page blocked by bot protection; search excerpt only: rings/amulets catalyst = 1% increased modifier magnitude per 1% quality |
| [PoE2Wiki Catalyst](https://www.poe2wiki.net/wiki/Catalyst) | 4 | no | — | blocked by bot protection |
| [PoE2Wiki Omen of Catalysing Exaltation](https://www.poe2wiki.net/wiki/Omen_of_Catalysing_Exaltation) | 4 | no | — | blocked by bot protection |
| [GGG forum — catalyst quality and rounding](https://www.pathofexile.com/forum/view-thread/3208354) | 6 | no | — | search excerpt: values are "for the most part always rounded down" |
| [ConquestCapped — PoE 2 Catalysts List](https://conquestcapped.com/guides/path-of-exile-2/catalysts/) | 5 | no | — | search excerpt: quality multiplies matching modifiers |
| [Craft of Exile PoE2 Beta](https://beta.craftofexile.com/?game=poe2) | 3 | no | — | no documented API; network-restricted build environment — differential checks not run |
| [Craft of Exile — weightings methodology](https://www.craftofexile.com/weightings?game=poe2) | 3 | no | — | PoE2 weights are not in client data (stated in spec) |
| [PoE2DB Omens](https://poe2db.tw/us/Omen) | 4 | yes | — | saved page 2026-12-18 (import) |
| [PoE2DB Forgemarks](https://poe2db.tw/us/Forgemarks) | 4 | yes | — | saved page 2026-12-18 (import) |
| [Conquerors of Wraeclast league guide (Varric)](https://poe2source.com/learn/poe2/league/conquerors-of-wraeclast) | 5 | no | — | named in the spec; not retrieved in this build |
| [ConquestCapped — PoE 2 Reforging Bench and Forgemark Crafting Guide](https://conquestcapped.com/guides/path-of-exile-2/fractured-reforging/) | 5 | yes | 1.0 | read 2026-12-19 (stored copy 2026-12-18): any number of Forgemarks, one Bloodmark, one reforge per item; no item-level cap for basic Forgemarks; Upgrading renamed to Sanguar Resin/Thread/Oil in 1.0.0c |
| [PoE2DB — Forgemarks (current page)](https://poe2db.tw/us/Forgemarks) | 4 | yes | 1.0 | read 2026-12-19: no limit on Forgemarks per item; no Forgemark on an item with a Fractured modifier; Greater min modifier level 35, Perfect 50; one Bloodmark; Upgrading item level ≤ 35 |
| [RaidDex — Forgemarks and Reforging Bench](https://raiddex.com/en/path-of-exile-2/guides/forgemarks) | 5 | yes | 1.0.0 | no limit on Forgemarks; one Bloodmark, normal Forgemarks in the same reforge; basic materials stop working from item level 65 |
| [U4GM — PoE 2 Forgemark Crafting: How Reforging Works in 1.0](https://www.u4gm.com/path-of-exile-2/blog-poe-2-forgemark-crafting-how-reforging-works-in-1.0) | 6 | no | 1.0 | search excerpt: more materials mark more modifiers; basic materials capped at item level 64 |
| [Game8 — Forgemark Crafting Guide](https://game8.co/games/Path-of-Exile-2/archives/642520) | 5 | no | 1.0 | search excerpt: multiple Forgemarks on the same item; reforge cannot be repeated |
| [BO3 — How to Use Forgemarks and Bloodvials in PoE 2](https://bo3.gg/games/articles/how-to-use-forgemarks-and-bloodvials-in-poe-2) | 5 | no | 1.0 | search excerpt: mark several modifiers beforehand; one reforge; Fractured items cannot be reforged |
| [Diztoh — How to Craft: 2H Swords in POE 2 (video; user-provided written guide)](https://www.youtube.com/watch?v=2mrbDno6WT8) | 5 | yes | 1.0 | route: Greater Essence of Abrasion → sockets + Astrid's Creativity → Dextral Crystallisation + Perfect Essence of Battle → Sinistral Necromancy + Jawbone → Greater (+ Dextral) Exaltation → optional Bloodvial / Forgemark → Greater Iron Rune |
| [PoE2 1.0 full practical crafting reference (user-compiled, 2026-12-18)](https://guides.craftman.dev/poe2/1.0/crafting/) | 5 | yes | 1.0 | user-provided summary of Craftman, PoE2DB, PoExile, Brandon Van Zyl, ConquestCapped and videos; recipes stored as GUIDE_ONLY, rules cross-checked against the imported data where possible |
| [User item "Vortex Hold" (Ctrl+Alt+C, 2026-12-19)](https://www.pathofexile.com/) | 1 | yes | 1.0 | in-game advanced text: "Desecrated Prefix Modifier Athlete's" on Gloves |
| [Craftman — Boots · Conquerors of Wraeclast 1.0](https://guides.craftman.dev/poe2/1.0/crafting/boots/) | 5 | yes | 1.0 | opened 2026-12-18 for Best Guides: Magic MS → Essence of the Body → Dextral Exaltation for resistances |
| [Item text in the game client (RePoE base_items descriptions)](https://repoe-fork.github.io/poe2/) | 1 | yes | 1.0.0c | official item text exported from the client |

## Rules

| Rule id | Claim | Status | Sources | Tests |
|---|---|---|---|---|
| exalt.greater.two_random | Omen of Greater Exaltation: the next Exalted Orb adds two random modifiers; sides are NOT guaranteed. | **VERIFIED_DATA** | client_text | V33-09, V33-10 |
| exalt.dextral.suffix_only | Omen of Dextral Exaltation: the next Exalted Orb adds only Suffix modifiers. | **VERIFIED_DATA** | client_text | — |
| exalt.sinistral.prefix_only | Omen of Sinistral Exaltation: the next Exalted Orb adds only Prefix modifiers. | **VERIFIED_DATA** | client_text | — |
| exalt.greater_plus_side | Greater + Dextral (or Sinistral) on one Exalted Orb: both added modifiers on that side; needs two free slots there. | **CROSS_CHECKED** | client_text, poe2db_omen | V33-12, V33-13 |
| catalyst.replaces_type | A Catalyst of another type replaces the current quality type (quality types do not stack). | **VERIFIED_DATA** | client_text, poe2db_catalysts | V33-28 |
| catalyst.standard_classes | Standard Catalysts apply to rings and amulets only. | **VERIFIED_DATA** | client_text, poe2db_catalysts | V33-25, V33-27 |
| catalyst.refined_classes | Refined Catalysts apply to jewels only. | **VERIFIED_DATA** | client_text, poe2db_catalysts | V33-26 |
| catalyst.magnitude_per_quality | Each 1% catalyst quality gives 1% increased magnitude to modifiers with the matching tag. | **CROSS_CHECKED** | poe2wiki_quality, conquestcapped_catalysts | V33-29, V33-35 |
| catalyst.rounding | Enhanced values are rounded down to the displayed precision. | **ESTIMATED** | ggg_forum_rounding | — |
| catalyst.default_max_quality | Default maximum quality is 20%. | **CROSS_CHECKED** | poe2db_quality, poe2wiki_quality | — |
| catalyst.breach_ring_max_quality | Breach Ring: +20% to Maximum Quality; Refined Breach Ring: +25% (implicit RingImplicitMaximumQualityAdditional1/2). | **VERIFIED_DATA** | repoe | V33-36 |
| catalyst.quality_per_use | Quality added by one Catalyst application. | **UNKNOWN** | — | — |
| catalyst.no_affix_slot | Catalyst quality is not a modifier and occupies no Prefix/Suffix slot. | **VERIFIED_DATA** | client_text | V33-30 |
| omen.catalysing.consumes | Omen of Catalysing Exaltation: the next Exalted Orb consumes ALL catalyst quality. | **VERIFIED_DATA** | client_text, poe2db_catalysing | V33-31, V33-34 |
| omen.catalysing.increases_chance | The consumed quality increases the chance of a modifier of the corresponding type. | **VERIFIED_DATA** | client_text, poe2db_catalysing | — |
| omen.catalysing.multiplier | Exact weight multiplier of the chance increase. | **UNKNOWN** | — | V33-37 |
| omen.catalysing.with_greater | Catalysing + Greater Exaltation on the same Exalted Orb (two added mods both boosted?). | **UNKNOWN** | — | V33-32 |
| omen.catalysing.with_side | Catalysing + Dextral/Sinistral on the same Exalted Orb. | **CROSS_CHECKED** | client_text | V33-33 |
| whittling.lowest_level | Omen of Whittling: the next Chaos Orb removes the modifier with the lowest modifier level (ties: one of them). | **VERIFIED_DATA** | client_text | NEG-03 |
| peob.effect | Perfect Essence of Battle: removes a random modifier and adds a guaranteed Suffix +2 (one-handed melee, Bows) / +3 (two-handed melee, Crossbows, Traps) to Level of all Attack Skills. | **CROSS_CHECKED** | repoe, poe2db_essence_saved, poe2db_peob, muffins_peob | V33-PEOB-1, V33-PEOB-2, V33-PEOB-3, V33-PEOB-4 |
| peob.talismans | Perfect Essence of Battle on Talismans (+3). | **DISPUTED** | poe2db_peob, muffins_peob, poe2db_essence_saved | V33-PEOB-5 |
| peob.levels | Perfect Essence of Battle modifier level 72; character level requirement 57 (= 80 % of 72). | **CROSS_CHECKED** | repoe, poe2db_peob, muffins_peob | — |
| peob.old_values | Pre-0.5.0 values +3/+5 to attack skills. | **OUTDATED** | — | V33-PEOB-6 |
| bench.forgemark_station | Forgemarks, Upgrading Forgemarks and Bloodmarks are resolved at Varric's Reforging Bench (Conquerors of Wraeclast). | **GUIDE_ONLY** | conquerors_guide, cc_fractured | V33-BENCH-1, V33-BENCH-2, V33-BENCH-3 |
| forgemark.multiple | Any number of Forgemarks can be placed on one item before Reforging; every mark is resolved in the same single Reforging. | **CROSS_CHECKED** | poe2db_forgemarks_live, cc_fractured, raiddex_forgemarks, game8_forgemarks, bo3_forgemarks | V33-FM-1, V33-FM-2 |
| forgemark.one_reforge | One Reforging per item; afterwards the item has a Fractured modifier and cannot take Forgemarks again. | **CROSS_CHECKED** | poe2db_forgemarks_live, cc_fractured, raiddex_forgemarks, bo3_forgemarks | V33-FM-2 |
| forgemark.no_fractured | An item that already has a Fractured modifier (any source) cannot be Forgemarked. | **CROSS_CHECKED** | poe2db_forgemarks_live, cc_fractured | — |
| bloodmark.one | Only one Bloodmark per item; normal Forgemarks can be resolved in the same Reforging. | **CROSS_CHECKED** | poe2db_forgemarks_live, raiddex_forgemarks, cc_fractured | — |
| forgemark.min_level | Greater Forgemark result: modifier level ≥ 35; Perfect: ≥ 50; basic: any. | **CROSS_CHECKED** | poe2db_forgemarks_live, cc_fractured, raiddex_forgemarks | — |
| forgemark.basic_ilvl_cap | Basic Forgemark materials (Crimson Iron, Scarlet Hide, Vermilion Gold) cannot be used above item level 64. | **DISPUTED** | raiddex_forgemarks, u4gm_forgemarks, cc_fractured, poe2db_forgemarks_live | — |
| upgrading.ilvl | Upgrading Forgemarks: item level ≤ 35, Acts 1–2 only. | **CROSS_CHECKED** | poe2db_forgemarks_live, raiddex_forgemarks, cc_fractured | — |
| upgrading.names | Upgrading materials named Sanguar Resin / Thread / Oil since 1.0.0c (formerly Crimson Copper / Leather / Silver). | **DISPUTED** | cc_fractured, raiddex_forgemarks | — |
| upgrading.mixed_reforge | Upgrading Forgemark and replacing Forgemarks resolved in the same Reforging. | **UNKNOWN** | — | — |
| forgemark.on_desecrated | Forgemark placed on a Desecrated modifier. | **UNKNOWN** | — | — |
| crafted.limit | One crafted modifier per item; Essence modifiers (including Perfect Essences) are crafted. | **CROSS_CHECKED** | repoe, diztoh_2h_sword | V33-SW-1 |
| socket.iron_rune_finish | Artificer's Orb adds an Augment Socket to a Martial Weapon, wand, staff or Armour; Greater Iron Rune gives 18% increased Armour, Evasion and Energy Shield (Armour), 18% increased Physical Damage (Martial Weapon) or 50% increased Spell Damage (Wand or Staff). Socketing it last is the user's pricing rule. | **VERIFIED_DATA** | repoe | V53-RUNE-1, V53-RUNE-2, V53-RUNE-3, V53-RUNE-4 |
| crafted.astrid | Astrid's Creativity in an augment socket allows one additional crafted modifier (base RuneWarpingAdditionalCraftedMod). | **CROSS_CHECKED** | repoe, diztoh_2h_sword | V33-SW-1 |
| peob.crystallisation_single_suffix | Omen of Dextral Crystallisation + Perfect Essence on a Rare with exactly one Suffix removes that Suffix (the Omen limits removal to Suffixes). | **CROSS_CHECKED** | client_text, diztoh_2h_sword | V33-SW-1 |
| armour.life_first | Armour, shields, belts, amulets: the Magic → Rare Essence goes to Life while Life is missing; resistances are filled by Dextral Exaltation. | **GUIDE_ONLY** | ref_1_0, cm_boots_ref | V33-REF-1 |
| caster.levels_prefix | 1.0: "+# to Level of all Spell Skills" on wands, staves and foci is a Prefix. | **VERIFIED_DATA** | repoe, ref_1_0 | V33-REF-2 |
| gloves.no_crit_damage | 1.0: Critical Damage Bonus no longer rolls on gloves. | **VERIFIED_DATA** | repoe, ref_1_0 | V33-REF-3 |
| rings.no_greater_body | Greater Essence of the Body adds no Life to rings; the normal / lesser Essence of the Body does. | **VERIFIED_DATA** | repoe, ref_1_0 | V33-REF-3 |
| jewels.single_tier | Jewel modifiers have one tier each (2 Prefix + 2 Suffix) — Greater / Perfect orbs add nothing. | **VERIFIED_DATA** | repoe, ref_1_0 | V33-REF-3, I16 |
| currency.min_levels | Greater / Perfect Transmutation and Augmentation: modifier level ≥ 44 / 70; Regal, Exalted, Chaos: ≥ 35 / 50. | **VERIFIED_DATA** | repoe, ref_1_0 | — |
| fracture.four_mods | Fracturing Orb needs at least four eligible modifiers; Desecrated modifiers are not eligible. | **CROSS_CHECKED** | ref_1_0, repoe | — |
| desecration.armour_suffix_only | On helmets, gloves, boots and body armours 1.0 Desecrated modifiers are Suffixes only. | **DISPUTED** | ref_1_0, user_item_vortex | — |
| catalyst.sibilant_plus4 | Sibilant Catalyst ≥ 34% turns a +3 Spell Skills amulet mod into +4 (3 × 1.34 = 4.02, rounded down). | **ESTIMATED** | ref_1_0 | V33-REF-4 |
| bench.forgemaster_separate | The Act 3 Forgemaster's Bench (called Reforging Bench before 1.0) runs its own 3-to-1 / resource conversion recipes only. | **GUIDE_ONLY** | cc_fractured | V33-BENCH-4 |
| divine.rolls_only | Divine Orb rerolls numeric values of existing modifiers only. | **VERIFIED_DATA** | client_text | NEG-11 |
| weights.unknown | PoE2 spawn weights are not in the client data. | **CROSS_CHECKED** | coe_weightings, repoe | — |

## Recipes

| Recipe | Actions | Guaranteed | Random | Evidence | Probability | Tests |
|---|---|---|---|---|---|---|
| R-ESS-MAGIC-RARE — Magic item → Rare with a guaranteed Essence modifier | essence | essence modifier on its side | — | **VERIFIED_DATA** | guaranteed for the Essence mod | V33-38, V33-39 |
| R-EXALT-SIDE — Side-restricted Exalted Orb (Sinistral / Dextral) | omen-sinistral-exaltation|omen-dextral-exaltation → exalted | one modifier on the chosen side | which modifier | **VERIFIED_DATA** | weights unknown | V33-14 |
| R-EXALT-GREATER-SIDE — Greater + side Omen + one Exalted Orb (two mods on one side) | omen-greater-exaltation → omen-sinistral-exaltation|omen-dextral-exaltation → exalted | two modifiers on the chosen side | which modifiers | **CROSS_CHECKED** | weights unknown | V33-12, V33-13, NEG-02 |
| R-EXALT-GREATER — Greater Exaltation without a side Omen | omen-greater-exaltation → exalted | two modifiers | sides: P+P, P+S, S+S (where slots allow); which modifiers | **VERIFIED_DATA** | branch probabilities unknown | V33-09, V33-10, V33-11, NEG-01 |
| R-CAT-FINISH — Catalyst to maximum quality on a finished ring / amulet / jewel | catalyst | magnitude of matching-tag mods +1% per quality | — | **CROSS_CHECKED** | deterministic (quantity per use unknown) | V33-29, V33-35 |
| R-CAT-EXALT — Catalyst + Omen of Catalysing Exaltation + Exalted Orb | catalyst → omen-catalysing-exaltation → exalted | all catalyst quality consumed | added modifier (matching type more likely; multiplier unknown) | **ESTIMATED** | qualitative only | V33-31, V33-32, V33-33, V33-37 |
| R-FORGEMARK — Forgemark → Varric's Reforging Bench → random Fractured modifier on the same side | forgemark → conquerors_reforging_bench | the marked modifier is replaced; result is Fractured | which modifier from the same-side pool | **CROSS_CHECKED** | weights unknown | V33-41, V33-BENCH-1 |
| R-UPGRADE-FORGEMARK — Upgrading Forgemark → Varric's Reforging Bench → marked modifier +1 tier | forgemark-upgrade → conquerors_reforging_bench | +1 tier when a higher tier exists at the item level | new value inside the tier | **CROSS_CHECKED** | deterministic tier | V33-41, V33-BENCH-2 |
| R-BLOODMARK — Bloodvial → Bloodmark → Varric's Reforging Bench → Bloodforged Suffix | bloodvial → conquerors_reforging_bench | marked Suffix replaced by a Bloodforged Suffix | which Bloodforged Suffix (dedicated pool) | **CROSS_CHECKED** | weights unknown | V33-42, V33-BENCH-3 |
| R-ABYSS — Abyssal Bone → Unrevealed Desecrated mod → Well of Souls reveal | desecrate → reveal | one Desecrated modifier on a side with room (or replacing a random one when full) | reveal candidates | **CROSS_CHECKED** | candidates from data, weights unknown | V33-40 |
| R-PEOB — Perfect Essence of Battle on a Rare attack weapon | essence-battle-perfect | Suffix +2/+3 to Level of all Attack Skills | which existing modifier is removed | **CROSS_CHECKED** | removal distribution not documented | V33-PEOB-1, V33-PEOB-2, V33-PEOB-3, V33-PEOB-4 |
| R-2H-PHYS-SWORD — Physical two-hand sword (Diztoh): Abrasion → Astrid's Creativity → Dextral Crystallisation + Perfect Essence of Battle → Abyss Prefix → Greater/Dextral Exalt | essence-abrasion-greater → astrid_s_creativity → omen-dextral-crystallisation → essence-battle-perfect → omen-sinistral-necromancy → jawbone → well-of-souls → omen-greater-exaltation → omen-dextral-exaltation → exalted | flat physical Prefix (Abrasion); +3 to Level of all Attack Skills (Suffix); Desecrated Prefix side | which Suffix the Perfect Essence removes when there are several; reveal options; Exalted mods | **GUIDE_ONLY** | qualitative | V33-SW-1 |
| R-FORGEMASTER-3TO1 — Forgemaster's Bench 3-to-1 conversion (separate Act 3 station) | forgemaster_bench |  | — | **GUIDE_ONLY** | n/a | V33-BENCH-4 |

## Validation of the plans built for the fixtures (checks A–F)

### Nautilus' Ornate Plate (negative fixture)

| Strategy | Route class | A | B | C | D | E | F | Notes |
|---|---|---|---|---|---|---|---|---|
| optimal (recommended) | **VALID_WITH_RANDOM_RISK** | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | — |
| safe | **VALID_WITH_RANDOM_RISK** | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | — |
| high | **VALID_WITH_RANDOM_RISK** | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | — |

### Boots: Movement Speed + Cold Resistance

| Strategy | Route class | A | B | C | D | E | F | Notes |
|---|---|---|---|---|---|---|---|---|
| optimal (recommended) | **VALID_WITH_RANDOM_RISK** | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | — |
| safe | **VALID_WITH_RANDOM_RISK** | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | — |
| high | **VALID_WITH_RANDOM_RISK** | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | — |

### Boots without Movement Speed

| Strategy | Route class | A | B | C | D | E | F | Notes |
|---|---|---|---|---|---|---|---|---|
| optimal (recommended) | **VALID_WITH_RANDOM_RISK** | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | — |
| safe | **VALID_WITH_RANDOM_RISK** | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | — |
| high | **VALID_WITH_RANDOM_RISK** | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | — |

### Breach Ring: Life + three resistances

| Strategy | Route class | A | B | C | D | E | F | Notes |
|---|---|---|---|---|---|---|---|---|
| optimal (recommended) | **VALID_WITH_RANDOM_RISK** | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | — |
| safe | **VALID_WITH_RANDOM_RISK** | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | — |
| high | **VALID_WITH_RANDOM_RISK** | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | — |

### Magic boots (Essence stage)

| Strategy | Route class | A | B | C | D | E | F | Notes |
|---|---|---|---|---|---|---|---|---|
| optimal (recommended) | **VALID_WITH_RANDOM_RISK** | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | — |
| safe | **VALID_WITH_RANDOM_RISK** | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | — |
| high | **VALID_WITH_RANDOM_RISK** | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | — |

### Two-hand mace, full Suffixes (Perfect Essence of Battle case)

| Strategy | Route class | A | B | C | D | E | F | Notes |
|---|---|---|---|---|---|---|---|---|
| optimal (recommended) | **VALID_WITH_RANDOM_RISK** | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | — |
| safe | **VALID_WITH_RANDOM_RISK** | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | — |
| high | **VALID_WITH_RANDOM_RISK** | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | — |

### Belt: Life + Fire Resistance

| Strategy | Route class | A | B | C | D | E | F | Notes |
|---|---|---|---|---|---|---|---|---|
| optimal (recommended) | **VALID_WITH_RANDOM_RISK** | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | — |
| safe | **VALID_WITH_RANDOM_RISK** | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | — |
| high | **VALID_WITH_RANDOM_RISK** | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | — |

### Unique boots (no route)

No plan — reason: `unique` (unique items are not crafted in the normal workflow)

