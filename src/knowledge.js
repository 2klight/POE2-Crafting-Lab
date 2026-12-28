/*
 * PoE2 Crafting Lab — versioned crafting knowledge (data, not UI).
 *
 *   SOURCES    every source with category (level 1–6), check date, displayed patch and whether it was actually retrieved
 *   RULES      one evidence record per atomic rule (what an Omen changes, what triggers it, what it combines with …)
 *   STATIONS   Varric's Reforging Bench (Conquerors of Wraeclast) vs the Act 3 Forgemaster's Bench — distinct IDs
 *   CATALYSTS  13 standard (Rings/Amulets) + 13 Refined (Jewels) with the modifier tags they enhance
 *   ERRATA     versioned corrections to imported data, each with its evidence
 *   RECIPES    recipe records (actions by stable ID, preconditions, guaranteed/random effects, evidence, tests)
 *   NEGATIVE   recommendations that must never come back, with the reason and the regression test that guards them
 *
 * Evidence statuses: VERIFIED_OFFICIAL · VERIFIED_DATA · CROSS_CHECKED · CRAFT_OF_EXILE_MATCHED · EMPIRICALLY_TESTED ·
 * GUIDE_ONLY · ESTIMATED · DISPUTED · OUTDATED · REJECTED · UNKNOWN (no usable evidence) · NEEDS_REVALIDATION.
 * Only VERIFIED_* / CROSS_CHECKED rules may drive a recommendation as a fact; ESTIMATED/UNKNOWN only qualitatively;
 * DISPUTED/OUTDATED/REJECTED never automatically.
 */
(function (root) {
  'use strict';
  const PCL = root.PCL = root.PCL || {};
  const KB_VERSION = '1.1.0';
  const PATCH = '1.0.0c';                 // game data the rules were checked against (RePoE import 2026-12-18)
  const CHECKED = '2026-12-19';

  const STATUS = ['VERIFIED_OFFICIAL', 'VERIFIED_DATA', 'CROSS_CHECKED', 'CRAFT_OF_EXILE_MATCHED', 'EMPIRICALLY_TESTED', 'GUIDE_ONLY', 'ESTIMATED', 'DISPUTED', 'OUTDATED', 'REJECTED', 'UNKNOWN', 'NEEDS_REVALIDATION'];
  const FACT = new Set(['VERIFIED_OFFICIAL', 'VERIFIED_DATA', 'CROSS_CHECKED', 'CRAFT_OF_EXILE_MATCHED', 'EMPIRICALLY_TESTED']);

  // ------------------------------------------------------------------ SOURCES (level: 1 official · 2 structured data · 3 crafting engine · 4 wiki/db · 5 guides · 6 community)
  const S = (id, name, url, level, extra) => Object.assign({ id, name, url, level, lastChecked: CHECKED, patch: null, retrieved: false, parsed: false, reviewed: false, note: null }, extra || {});
  const SOURCES = [
    S('repoe', 'RePoE PoE2 export (local import)', 'https://repoe-fork.github.io/poe2/', 2, { patch: PATCH, retrieved: true, parsed: true, reviewed: true, note: 'base_items, mods, mods_by_base, tags — files hashed in data/snapshots/*/manifest.json' }),
    S('poe2db_essence_saved', 'PoE2DB Essence page (saved 2026-12-18)', 'https://poe2db.tw/us/Essence', 4, { patch: PATCH, retrieved: true, parsed: true, reviewed: true }),
    S('poe2db_currency_saved', 'PoE2DB Currency page (saved 2026-12-18)', 'https://poe2db.tw/us/Currency', 4, { patch: PATCH, retrieved: true, parsed: true }),
    S('poe2db_peob', 'PoE2DB Perfect Essence of Battle', 'https://poe2db.tw/us/Perfect_Essence_of_Battle', 4, { retrieved: true, reviewed: true, note: 'stored copy 2026-12-18; lists Talismans (+3); Required Level 57' }),
    S('muffins_peob', 'Path of Muffins — Perfect Essence of Battle', 'https://pathofmuffins.com/essences/perfect-essence-of-battle', 4, { patch: '1.0.0', retrieved: true, reviewed: true, note: 'game data 1.0.0 (17 Dec 2026); no Talismans; required level 72' }),
    S('poe2db_catalysts', 'PoE2DB Catalysts', 'https://poe2db.tw/us/Catalysts', 4, { retrieved: true, reviewed: true, note: '13 ring/amulet + 13 jewel catalysts; each "Replaces other quality types"' }),
    S('poe2db_catalysing', 'PoE2DB Omen of Catalysing Exaltation', 'https://poe2db.tw/us/Omen_of_Catalysing_Exaltation', 4, { retrieved: true, reviewed: true, note: 'item text only; no multiplier' }),
    S('poe2db_quality', 'PoE2DB Quality', 'https://poe2db.tw/us/Quality', 4, { retrieved: true, reviewed: true, note: 'default maximum 20%; Essence of the Breach: Jewellery +20% to Maximum Quality (first 100 000 characters read)' }),
    S('poe2wiki_quality', 'PoE2Wiki Quality', 'https://www.poe2wiki.net/wiki/Quality', 4, { retrieved: false, note: 'page blocked by bot protection; search excerpt only: rings/amulets catalyst = 1% increased modifier magnitude per 1% quality' }),
    S('poe2wiki_catalyst', 'PoE2Wiki Catalyst', 'https://www.poe2wiki.net/wiki/Catalyst', 4, { retrieved: false, note: 'blocked by bot protection' }),
    S('poe2wiki_catalysing', 'PoE2Wiki Omen of Catalysing Exaltation', 'https://www.poe2wiki.net/wiki/Omen_of_Catalysing_Exaltation', 4, { retrieved: false, note: 'blocked by bot protection' }),
    S('mmochronicles_quality', 'MMO Chronicles — Crafting and Currency Guide', 'https://mmochronicles.com/en/guides/path-of-exile-2/path-of-exile-2-crafting-and-currency-guide-orbs-runes-essences-item-affixes-and-amulet-anointments', 5, { lastChecked: '2026-12-22', retrieved: false, note: 'search excerpt 2026-12-22: Normal +5% per Catalyst, Rare +1%' }),
    S('lolcohol_ring', 'lolcohol — Chaos Resistance Ring', 'https://mobalytics.gg/poe-2/profile/lolcohol/guides/crafting-guide-55-68-chaos-resistance-ring', 5, { lastChecked: '2026-12-22', retrieved: true, reviewed: true, note: 'up to 40 Catalysts for the 40% of a Breach Ring; one type to roll, another to finish' }),
    S('unstoppable_rings', 'Unstoppable — Ring crafting (1.0)', 'https://unstoppablepoe.com/en/guides/craft-rings/', 5, { lastChecked: '2026-12-22', patch: '1.0.0', retrieved: true, reviewed: true, note: 'calls Flesh Catalyst physical; the game data says Life (physical = Uul-Netol\'s)' }),
    S('gf_rings', 'Guides Factory — Rare Gold Rings', 'https://guides-factory.com/guides/poe2-ring-crafting-guide', 5, { lastChecked: '2026-12-22', patch: '1.0.0', retrieved: true, reviewed: true, note: 'fill the quality to the cap, pick the type of the missing mod' }),
    S('exiledesk_exalt', 'ExileDesk — Exaltation omens', 'https://exiledesk.com/en/blog/exaltation-omens-guide/', 5, { lastChecked: '2026-12-22', retrieved: true, reviewed: true, note: '1 + 0.2 × quality; Catalysing + Greater weights both modifiers' }),
    S('coe_exalted_params', 'Craft of Exile (formula quoted by poe2crafting)', 'https://github.com/huythinh2507/poe2crafting/pull/6', 3, { lastChecked: '2026-12-22', retrieved: false, note: 'search excerpt: ×(1 + 0.2 × quality), +0.12 per % beyond 20' }),
    S('mobalytics_amulet', 'Mobalytics — Endgame Spellcaster Amulet (1.0)', 'https://mobalytics.gg/poe-2/guides/4-spells-spirit-amulet-crafting-guide', 5, { lastChecked: '2026-12-22', patch: '1.0.0', retrieved: true, reviewed: true, note: 'Skittering 40% + Dextral + Catalysing + Greater + Perfect Exalted; Sibilant from 34% afterwards' }),
    S('ggg_forum_rounding', 'GGG forum — catalyst quality and rounding', 'https://www.pathofexile.com/forum/view-thread/3208354', 6, { retrieved: false, note: 'search excerpt: values are "for the most part always rounded down"' }),
    S('conquestcapped_catalysts', 'ConquestCapped — PoE 2 Catalysts List', 'https://conquestcapped.com/guides/path-of-exile-2/catalysts/', 5, { retrieved: false, note: 'search excerpt: quality multiplies matching modifiers' }),
    S('coe_poe2', 'Craft of Exile PoE2 Beta', 'https://beta.craftofexile.com/?game=poe2', 3, { retrieved: false, note: 'no documented API; network-restricted build environment — differential checks not run' }),
    S('coe_weightings', 'Craft of Exile — weightings methodology', 'https://www.craftofexile.com/weightings?game=poe2', 3, { retrieved: false, note: 'PoE2 weights are not in client data (stated in spec)' }),
    S('poe2db_omen', 'PoE2DB Omens', 'https://poe2db.tw/us/Omen', 4, { retrieved: true, parsed: true, note: 'saved page 2026-12-18 (import)' }),
    S('poe2db_forgemarks', 'PoE2DB Forgemarks', 'https://poe2db.tw/us/Forgemarks', 4, { retrieved: true, parsed: true, note: 'saved page 2026-12-18 (import)' }),
    S('conquerors_guide', 'Conquerors of Wraeclast league guide (Varric)', 'https://poe2source.com/learn/poe2/league/conquerors-of-wraeclast', 5, { retrieved: false, note: 'named in the spec; not retrieved in this build' }),
    S('patch_101', 'Path of Exile 2 — 1.0.1 Patch Notes (23 December 2026)', 'https://patchbot.io/games/path-of-exile-2/articles/2837-101-patch-notes', 2, { lastChecked: '2026-12-24', patch: '1.0.1', retrieved: true, reviewed: true, note: 'copy of the official notes; read 2026-12-24' }),
    S('cc_fractured', 'ConquestCapped — PoE 2 Reforging Bench and Forgemark Crafting Guide', 'https://conquestcapped.com/guides/path-of-exile-2/fractured-reforging/', 5, { patch: '1.0', retrieved: true, reviewed: true, note: 'read 2026-12-19 (stored copy 2026-12-18): any number of Forgemarks, one Bloodmark, one reforge per item; no item-level cap for basic Forgemarks; Upgrading renamed to Sanguar Resin/Thread/Oil in 1.0.0c' }),
    S('poe2db_forgemarks_live', 'PoE2DB — Forgemarks (current page)', 'https://poe2db.tw/us/Forgemarks', 4, { patch: '1.0', retrieved: true, reviewed: true, note: 'read 2026-12-19: no limit on Forgemarks per item; no Forgemark on an item with a Fractured modifier; Greater min modifier level 35, Perfect 50; one Bloodmark; Upgrading item level ≤ 35' }),
    S('poexile_reforging', 'PoExile — Reforging', 'https://poexile.com/factions/guide/reforging/', 5, { patch: '1.0', retrieved: true, reviewed: true, note: 'read 2026-12-22: bench last (the guide\'s own view); a mark can be lost to a Desecration or a Chaos Orb before the Reforging (player reports)' }),
    S('lolcohol_dagger', 'lolcohol — Mid-Tier Dagger Crafting Guide', 'https://mobalytics.gg/poe-2/profile/lolcohol/guides/mid-tier-dagger-crafting-guide', 5, { lastChecked: '2026-12-28', patch: '1.0', retrieved: false, note: 'search excerpt: a bench material on the unwanted Desecrated suffix, then the item is desecrated again' }),
    S('cc_weapon', 'ConquestCapped — PoE 2 Weapon Crafting Guide', 'https://conquestcapped.com/guides/path-of-exile-2/weapon-crafting/', 5, { lastChecked: '2026-12-28', patch: '1.0', retrieved: false, note: 'search excerpt: the mark takes the place of the Desecrated modifier, so another Jawbone can be used; on a full item the bone first removes a random modifier, the mark included' }),
    S('poe2crafting_bench', 'PoE2Crafting — Reforging Bench Guide (1.0)', 'https://poe2crafting.com/guides/poe2-reforging-bench-forgemarks', 5, { patch: '1.0', retrieved: true, reviewed: true, note: 'read 2026-12-22: one reforge per item; advises reforging first, then filling the open slots' }),
    S('raiddex_forgemarks', 'RaidDex — Forgemarks and Reforging Bench', 'https://raiddex.com/en/path-of-exile-2/guides/forgemarks', 5, { patch: '1.0.0', retrieved: true, reviewed: true, note: 'no limit on Forgemarks; one Bloodmark, normal Forgemarks in the same reforge; basic materials stop working from item level 65' }),
    S('u4gm_forgemarks', 'U4GM — PoE 2 Forgemark Crafting: How Reforging Works in 1.0', 'https://www.u4gm.com/path-of-exile-2/blog-poe-2-forgemark-crafting-how-reforging-works-in-1.0', 6, { patch: '1.0', retrieved: false, note: 'search excerpt: more materials mark more modifiers; basic materials capped at item level 64' }),
    S('game8_forgemarks', 'Game8 — Forgemark Crafting Guide', 'https://game8.co/games/Path-of-Exile-2/archives/642520', 5, { patch: '1.0', retrieved: false, note: 'search excerpt: multiple Forgemarks on the same item; reforge cannot be repeated' }),
    S('bo3_forgemarks', 'BO3 — How to Use Forgemarks and Bloodvials in PoE 2', 'https://bo3.gg/games/articles/how-to-use-forgemarks-and-bloodvials-in-poe-2', 5, { patch: '1.0', retrieved: false, note: 'search excerpt: mark several modifiers beforehand; one reforge; Fractured items cannot be reforged' }),
    S('diztoh_2h_sword', 'Diztoh — How to Craft: 2H Swords in POE 2 (video; user-provided written guide)', 'https://www.youtube.com/watch?v=2mrbDno6WT8', 5, { patch: '1.0', retrieved: true, reviewed: true, note: 'route: Greater Essence of Abrasion → sockets + Astrid\'s Creativity → Dextral Crystallisation + Perfect Essence of Battle → Sinistral Necromancy + Jawbone → Greater (+ Dextral) Exaltation → optional Bloodvial / Forgemark → Greater Iron Rune' }),
    S('ref_1_0', 'PoE2 1.0 full practical crafting reference (user-compiled, 2026-12-18)', 'https://guides.craftman.dev/poe2/1.0/crafting/', 5, { patch: '1.0', retrieved: true, reviewed: true, note: 'user-provided summary of Craftman, PoE2DB, PoExile, Brandon Van Zyl, ConquestCapped and videos; recipes stored as GUIDE_ONLY, rules cross-checked against the imported data where possible' }),
    S('user_item_vortex', 'User item "Vortex Hold" (Ctrl+Alt+C, 2026-12-19)', 'https://www.pathofexile.com/', 1, { patch: '1.0', retrieved: true, reviewed: true, note: 'in-game advanced text: "Desecrated Prefix Modifier Athlete\'s" on Gloves' }),
    S('gf_body', 'Guides Factory — PoE2 Body Armour Crafting (1.0): Four Chests, Base to Sale', 'https://guides-factory.com/guides/poe2-body-armour-crafting-guide', 4, { patch: '1.0', retrieved: true, reviewed: true, note: 'opened 2026-12-22: total defence, Spirit and three resistances set the price; flat Life is not wanted on an Energy Shield chest' }),
    S('cm_boots_ref', 'Craftman — Boots · Conquerors of Wraeclast 1.0', 'https://guides.craftman.dev/poe2/1.0/crafting/boots/', 5, { patch: '1.0', retrieved: true, reviewed: true, note: 'opened 2026-12-18 for Best Guides: Magic MS → Essence of the Body → Dextral Exaltation for resistances' }),
    S('client_text', 'Item text in the game client (RePoE base_items descriptions)', 'https://repoe-fork.github.io/poe2/', 1, { patch: PATCH, retrieved: true, parsed: true, reviewed: true, note: 'official item text exported from the client' })
  ];

  // ------------------------------------------------------------------ RULES (atomic claims, each with its own evidence)
  const R = (id, claim, status, sources, extra) => Object.assign({ id, claim, status, sources, patch: PATCH, checked: CHECKED, tests: [] }, extra || {});
  const RULES = [
    R('exalt.greater.two_random', 'Omen of Greater Exaltation: the next Exalted Orb adds two random modifiers; sides are NOT guaranteed.', 'VERIFIED_DATA', ['client_text'], { tests: ['V33-09', 'V33-10'] }),
    R('exalt.dextral.suffix_only', 'Omen of Dextral Exaltation: the next Exalted Orb adds only Suffix modifiers.', 'VERIFIED_DATA', ['client_text']),
    R('exalt.sinistral.prefix_only', 'Omen of Sinistral Exaltation: the next Exalted Orb adds only Prefix modifiers.', 'VERIFIED_DATA', ['client_text']),
    R('exalt.greater_plus_side', 'Greater + Dextral (or Sinistral) on one Exalted Orb: both added modifiers on that side; needs two free slots there.', 'CROSS_CHECKED', ['client_text', 'poe2db_omen'], { note: 'both Omen texts apply to the same "next Exalted Orb"; the slot requirement is enforced by the emulator', tests: ['V33-12', 'V33-13'] }),
    R('catalyst.replaces_type', 'A Catalyst of another type replaces the current quality type (quality types do not stack).', 'VERIFIED_DATA', ['client_text', 'poe2db_catalysts'], { tests: ['V33-28'] }),
    R('catalyst.standard_classes', 'Standard Catalysts apply to rings and amulets only.', 'VERIFIED_DATA', ['client_text', 'poe2db_catalysts'], { tests: ['V33-25', 'V33-27'] }),
    R('catalyst.refined_classes', 'Refined Catalysts apply to jewels only.', 'VERIFIED_DATA', ['client_text', 'poe2db_catalysts'], { tests: ['V33-26'] }),
    R('catalyst.magnitude_per_quality', 'Each 1% catalyst quality gives 1% increased magnitude to modifiers with the matching tag.', 'CROSS_CHECKED', ['poe2wiki_quality', 'conquestcapped_catalysts'], { tests: ['V33-29', 'V33-35'] }),
    R('catalyst.rounding', 'Enhanced values are rounded down to the displayed precision.', 'ESTIMATED', ['ggg_forum_rounding'], { note: 'community observation, not an official formula' }),
    R('catalyst.default_max_quality', 'Default maximum quality is 20%.', 'CROSS_CHECKED', ['poe2db_quality', 'poe2wiki_quality']),
    R('catalyst.breach_ring_max_quality', 'Breach Ring: +20% to Maximum Quality; Refined Breach Ring: +25% (implicit RingImplicitMaximumQualityAdditional1/2).', 'VERIFIED_DATA', ['repoe'], { tests: ['V33-36'] }),
    R('catalyst.quality_per_use', 'One Catalyst adds 1% quality, sometimes 2%.', 'ESTIMATED', ['mmochronicles_quality', 'lolcohol_ring'], { note: 'reported by the app user from the game on 2026-12-22; the chance of 2% is not known, so counts and costs are the maximum. 5% on a Normal item: one guide.', tests: ['V71-1'] }),
    R('catalyst.early_quality', 'Quality applied to a Normal or Magic item stays when the item becomes Rare.', 'GUIDE_ONLY', ['mmochronicles_quality', 'gf_rings'], { note: 'guides apply the quality on the Magic ring and use it on the Rare one' }),
    R('catalyst.no_affix_slot', 'Catalyst quality is not a modifier and occupies no Prefix/Suffix slot.', 'VERIFIED_DATA', ['client_text'], { tests: ['V33-30'] }),
    R('omen.catalysing.consumes', 'Omen of Catalysing Exaltation: the next Exalted Orb consumes ALL catalyst quality.', 'VERIFIED_DATA', ['client_text', 'poe2db_catalysing'], { tests: ['V33-31', 'V33-34'] }),
    R('omen.catalysing.increases_chance', 'The consumed quality increases the chance of a modifier of the corresponding type.', 'VERIFIED_DATA', ['client_text', 'poe2db_catalysing']),
    R('omen.catalysing.multiplier', 'Weight multiplier of the matching modifiers: 1 + 0.2 × quality (×5 at 20%), +0.12 for each % above 20.', 'ESTIMATED', ['coe_exalted_params', 'exiledesk_exalt'], { note: 'Craft of Exile formula, not published by GGG; every chance built on it is shown as an estimate', tests: ['V33-37', 'V71-2'] }),
    R('omen.catalysing.with_greater', 'Catalysing + Greater Exaltation on the same Exalted Orb: both added modifiers are weighted.', 'ESTIMATED', ['exiledesk_exalt', 'mobalytics_amulet'], { note: 'used in a 1.0 amulet guide; the boost on the 2nd modifier is a Craft of Exile assumption', tests: ['V33-32'] }),
    R('omen.catalysing.with_side', 'Catalysing + Dextral/Sinistral on the same Exalted Orb.', 'CROSS_CHECKED', ['client_text'], { note: 'side restriction from the side Omen text; boost size unknown', tests: ['V33-33'] }),
    R('whittling.lowest_level', 'Omen of Whittling: the next Chaos Orb removes the modifier with the lowest modifier level (ties: one of them).', 'VERIFIED_DATA', ['client_text'], { tests: ['NEG-03'] }),
    R('peob.effect', 'Perfect Essence of Battle: removes a random modifier and adds a guaranteed Suffix +2 (one-handed melee, Bows) / +3 (two-handed melee, Crossbows, Traps) to Level of all Attack Skills.', 'CROSS_CHECKED', ['repoe', 'poe2db_essence_saved', 'poe2db_peob', 'muffins_peob'], { tests: ['V33-PEOB-1', 'V33-PEOB-2', 'V33-PEOB-3', 'V33-PEOB-4'] }),
    R('peob.talismans', 'Perfect Essence of Battle on Talismans (+3).', 'DISPUTED', ['poe2db_peob', 'muffins_peob', 'poe2db_essence_saved'], { note: 'PoE2DB stored copy lists Talismans; Path of Muffins (1.0.0 data) and the imported PoE2DB page do not — not offered automatically', tests: ['V33-PEOB-5'] }),
    R('peob.levels', 'Perfect Essence of Battle modifier level 72; character level requirement 57 (= 80 % of 72).', 'CROSS_CHECKED', ['repoe', 'poe2db_peob', 'muffins_peob'], { note: 'PoE2DB shows the character requirement (57), RePoE/Muffins the modifier level (72) — consistent' }),
    R('peob.old_values', 'Pre-0.5.0 values +3/+5 to attack skills.', 'OUTDATED', [], { note: 'rejected for 1.0 data', tests: ['V33-PEOB-6'] }),
    R('bench.forgemark_station', "Forgemarks, Upgrading Forgemarks and Bloodmarks are resolved at Varric's Reforging Bench (Conquerors of Wraeclast).", 'GUIDE_ONLY', ['conquerors_guide', 'cc_fractured'], { note: 'station naming from the spec sources; mechanics of the markers themselves come from PoE2DB Forgemarks (import)', tests: ['V33-BENCH-1', 'V33-BENCH-2', 'V33-BENCH-3'] }),
    R('forgemark.multiple', 'Any number of Forgemarks can be placed on one item before Reforging; every mark is resolved in the same single Reforging.', 'CROSS_CHECKED', ['poe2db_forgemarks_live', 'cc_fractured', 'raiddex_forgemarks', 'game8_forgemarks', 'bo3_forgemarks'], { tests: ['V33-FM-1', 'V33-FM-2'] }),
    R('forgemark.one_reforge', 'One Reforging per item; afterwards the item has a Fractured modifier and cannot take Forgemarks again.', 'CROSS_CHECKED', ['poe2db_forgemarks_live', 'cc_fractured', 'raiddex_forgemarks', 'bo3_forgemarks'], { tests: ['V33-FM-2'] }),
    R('forgemark.fill_first', 'Fill the open slots before the bench: after the single Reforging no other modifier can be marked, so every unwanted mod (old junk and misses of the filling) is marked together, last.', 'DISPUTED', ['poexile_reforging', 'poe2crafting_bench', 'cc_fractured'], { note: 'the one-reforge limit is cross-checked; the ORDER is advice: PoExile puts the bench last, PoE2Crafting and ConquestCapped reforge first and fill later. The planner fills first (user rule, 7.0.2): a miss of a later step can still be marked', tests: ['V702-1', 'V702-2', 'V702-3'] }),
    R('forgemark.choice', 'What to mark: every modifier worth less than a random result of the bench, worst first — junk, weak rolls of wanted kinds, then unwanted mods while a target still lacks a slot. A strong roll is marked only after a price check.', 'ESTIMATED', ['cc_fractured'], { note: 'player report 2026-12-24: a T1 attribute was marked while +12% Fire Resistance stayed, and after the single Reforging it could not be marked any more. Values: profile weight × (roll ÷ best roll)^1.5 against the pool mean by community weights (bench.js)', tests: ['V75-1', 'V75-2', 'V75-3', 'V75-4'] }),
    R('forgemark.price', 'A mark is worth its material only on an item that costs about twice (armour) or three times (weapons, jewellery) as much as the material. A cheaper item is sold as it is; with an unknown price the marks wait for a price check.', 'ESTIMATED', ['cc_fractured'], { note: 'own measurement, not a game rule: the 7.5.0 plan and the 7.6.0 plan played on the same simulated items of 20 classes with league prices of 2026-12-24', tests: ['V76-2', 'V76-3'] }),
    R('patch101.values', '1.0.1: the four lower tiers of increased Fire / Cold / Lightning / Chaos Damage on rings and all tiers of increased Spell Damage on amulets were raised; a Divine Orb updates existing items.', 'VERIFIED_DATA', ['patch_101'], { tests: ['V76-5'] }),
    R('patch101.rates', '1.0.1: on rings and amulets Cast Speed rolls about 25% more often and Life Regeneration about 20% less often; increased elemental / Chaos Damage on rings about 50% more often.', 'VERIFIED_DATA', ['patch_101'], { tests: ['V76-5'] }),
    R('forgemark.pending_risk', 'A pending Forgemark can be lost to a bone or a Chaos Orb before the Reforging: on a full item the bone first removes a random modifier, the mark included. With an open slot the bone only adds.', 'CROSS_CHECKED', ['poexile_reforging', 'cc_weapon'], { note: '8.0.0: while a mark is pending the planner uses Exalted Orbs and, on an open slot only, a bone', tests: ['V702-3', 'V80-17'] }),
    R('forgemark.no_fractured', 'An item that already has a Fractured modifier (any source) cannot be Forgemarked.', 'CROSS_CHECKED', ['poe2db_forgemarks_live', 'cc_fractured']),
    R('bloodmark.one', 'Only one Bloodmark per item; normal Forgemarks can be resolved in the same Reforging.', 'CROSS_CHECKED', ['poe2db_forgemarks_live', 'raiddex_forgemarks', 'cc_fractured']),
    R('forgemark.min_level', 'Greater Forgemark result: modifier level ≥ 35; Perfect: ≥ 50; basic: any.', 'CROSS_CHECKED', ['poe2db_forgemarks_live', 'cc_fractured', 'raiddex_forgemarks']),
    R('forgemark.basic_ilvl_cap', 'Basic Forgemark materials (Crimson Iron, Scarlet Hide, Vermilion Gold) cannot be used above item level 64.', 'CROSS_CHECKED', ['poe2db_forgemarks_live', 'raiddex_forgemarks', 'u4gm_forgemarks'], { note: 'PoE2DB now shows "Maximum Item Level: 64" on all three (checked 2026-12-28); the planner never offers them above that level', tests: ['V80-3'] }),
    R('upgrading.ilvl', 'Upgrading Forgemarks: item level ≤ 35, Acts 1–2 only.', 'CROSS_CHECKED', ['poe2db_forgemarks_live', 'raiddex_forgemarks', 'cc_fractured']),
    R('upgrading.names', 'Upgrading materials named Sanguar Resin / Thread / Oil since 1.0.0c (formerly Crimson Copper / Leather / Silver).', 'DISPUTED', ['cc_fractured', 'raiddex_forgemarks'], { note: 'ConquestCapped reports the 1.0.0c rename; PoE2DB and RaidDex still show the Crimson names — both names are shown' }),
    R('upgrading.mixed_reforge', 'Upgrading Forgemark and replacing Forgemarks resolved in the same Reforging.', 'UNKNOWN', [], { note: 'no source states it' }),
    R('forgemark.on_desecrated', 'A Forgemark can take the place of a Desecrated modifier. The item then has no Desecrated modifier and can be desecrated again.', 'CROSS_CHECKED', ['lolcohol_dagger', 'cc_weapon', 'poexile_reforging'], { note: 'one site (opiest.com, 2026-12-28) says a Desecrated modifier cannot be marked; the planner uses the step only when that modifier goes to the bench anyway and a slot is open. Own simulation of 3500 items with a bad Desecrated modifier: more value and more profit than an Exalted Orb in that slot', tests: ['V80-17'] }),
    R('crafted.limit', 'One crafted modifier per item; Essence modifiers (including Perfect Essences) are crafted.', 'CROSS_CHECKED', ['repoe', 'diztoh_2h_sword'], { tests: ['V33-SW-1'] }),
    R('socket.iron_rune_finish', "Artificer's Orb adds an Augment Socket to a Martial Weapon, wand, staff or Armour; Greater Iron Rune gives 18% increased Armour, Evasion and Energy Shield (Armour), 18% increased Physical Damage (Martial Weapon) or 50% increased Spell Damage (Wand or Staff). Socketing it last is the user's pricing rule.", 'VERIFIED_DATA', ['repoe'], { tests: ['V53-RUNE-1', 'V53-RUNE-2', 'V53-RUNE-3', 'V53-RUNE-4'] }),
    R('crafted.astrid', "Astrid's Creativity in an augment socket allows one additional crafted modifier (base RuneWarpingAdditionalCraftedMod).", 'CROSS_CHECKED', ['repoe', 'diztoh_2h_sword'], { tests: ['V33-SW-1'] }),
    R('peob.crystallisation_single_suffix', 'Omen of Dextral Crystallisation + Perfect Essence on a Rare with exactly one Suffix removes that Suffix (the Omen limits removal to Suffixes).', 'CROSS_CHECKED', ['client_text', 'diztoh_2h_sword'], { tests: ['V33-SW-1'] }),
    R('armour.life_first', 'Belts and amulets (and armour with an explicit Life purpose): the Magic → Rare Essence goes to Life while Life is missing.', 'GUIDE_ONLY', ['ref_1_0', 'cm_boots_ref'], { note: 'on armour without a purpose replaced by armour.prefixes_for_defence in 6.1.1', tests: ['V33-REF-1'] }),
    R('armour.prefixes_for_defence', 'Armour sells by its finished defence: the Magic → Rare Essence takes a Suffix (resistance), the Prefixes stay for flat, % and hybrid defence; on an Energy Shield base flat Life is not a goal.', 'GUIDE_ONLY', ['gf_body'], { note: 'user rule 6.1.1; the same page buys its best Vile Robe with a Perfect Regal Orb instead of an Essence', tests: ['V611-E-1', 'V611-P-1'] }),
    R('caster.levels_prefix', '1.0: "+# to Level of all Spell Skills" on wands, staves and foci is a Prefix.', 'VERIFIED_DATA', ['repoe', 'ref_1_0'], { tests: ['V33-REF-2'] }),
    R('gloves.no_crit_damage', '1.0: Critical Damage Bonus no longer rolls on gloves.', 'VERIFIED_DATA', ['repoe', 'ref_1_0'], { tests: ['V33-REF-3'] }),
    R('rings.no_greater_body', 'Greater Essence of the Body adds no Life to rings; the normal / lesser Essence of the Body does.', 'VERIFIED_DATA', ['repoe', 'ref_1_0'], { tests: ['V33-REF-3'] }),
    R('jewels.single_tier', 'Jewel modifiers have one tier each (2 Prefix + 2 Suffix) — Greater / Perfect orbs add nothing.', 'VERIFIED_DATA', ['repoe', 'ref_1_0'], { tests: ['V33-REF-3', 'I16'] }),
    R('currency.min_levels', 'Greater / Perfect Transmutation and Augmentation: modifier level ≥ 44 / 70; Regal, Exalted, Chaos: ≥ 35 / 50.', 'VERIFIED_DATA', ['repoe', 'ref_1_0']),
    R('fracture.four_mods', 'Fracturing Orb needs at least four eligible modifiers; Desecrated modifiers are not eligible.', 'CROSS_CHECKED', ['ref_1_0', 'repoe']),
    R('desecration.armour_suffix_only', 'On helmets, gloves, boots and body armours 1.0 Desecrated modifiers are Suffixes only.', 'DISPUTED', ['ref_1_0', 'user_item_vortex'], { note: 'the user\'s own item shows a Desecrated Prefix on gloves — the planner keeps both sides' }),
    R('catalyst.sibilant_plus4', 'Sibilant Catalyst ≥ 34% turns a +3 Spell Skills amulet mod into +4 (3 × 1.34 = 4.02, rounded down).', 'ESTIMATED', ['ref_1_0'], { note: 'consistent with the engine\'s magnitude model; rounding itself is ESTIMATED', tests: ['V33-REF-4'] }),
    R('bench.forgemaster_separate', "The Act 3 Forgemaster's Bench (called Reforging Bench before 1.0) runs its own 3-to-1 / resource conversion recipes only.", 'GUIDE_ONLY', ['cc_fractured'], { tests: ['V33-BENCH-4'] }),
    R('divine.rolls_only', 'Divine Orb rerolls numeric values of existing modifiers only.', 'VERIFIED_DATA', ['client_text'], { tests: ['NEG-11'] }),
    R('weights.unknown', 'PoE2 spawn weights are not in the client data.', 'CROSS_CHECKED', ['coe_weightings', 'repoe'], { note: 'mods.json has spawn_weights for eligibility tags only — treated as eligibility, not RNG weights' })
  ];

  // ------------------------------------------------------------------ STATIONS
  const STATIONS = {
    conquerors_reforging_bench: { id: 'conquerors_reforging_bench', name: "Varric's Reforging Bench", league: 'Conquerors of Wraeclast', where: 'Varric — Act 1 quest "Forged in Blood"',
      actions: ['reforge_forgemark', 'reforge_upgrade', 'reforge_bloodmark'], rule: 'bench.forgemark_station' },
    forgemaster_bench: { id: 'forgemaster_bench', name: "Forgemaster's Bench", league: null, where: 'Act 3', formerName: 'Reforging Bench (before 1.0)',
      actions: ['conversion_3_to_1'], rule: 'bench.forgemaster_separate', notFor: ['reforge_forgemark', 'reforge_upgrade', 'reforge_bloodmark'] },
    well_of_souls: { id: 'well-of-souls', name: 'Well of Souls', actions: ['reveal_desecrated'] }
  };

  // ------------------------------------------------------------------ CATALYSTS (data; tags are client modifier tags)
  const CAT_TYPES = [
    ['Flesh', 'Life', ['life'], 'Life'], ['Neural', 'Mana', ['mana'], 'Mana'], ['Carapace', 'Defences', ['defences', 'armour', 'evasion', 'energy_shield'], 'Armour, Evasion and Energy Shield'],
    ['Adaptive', 'Attribute', ['attribute'], 'Attribute'], ["Xoph's", 'Fire', ['fire'], 'Fire'], ["Tul's", 'Cold', ['cold'], 'Cold'], ["Esh's", 'Lightning', ['lightning'], 'Lightning'],
    ["Chayula's", 'Chaos', ['chaos'], 'Chaos'], ["Uul-Netol's", 'Physical', ['physical'], 'Physical'], ['Reaver', 'Attack', ['attack'], 'Attack'], ['Sibilant', 'Caster', ['caster'], 'Caster'],
    ['Skittering', 'Speed', ['speed'], 'Speed'], ['Necrotic', 'Minion', ['minion'], 'Minion']
  ];
  const ART = { Defences: 'Defences', Necrotic: 'Necrotic' };
  const CATALYSTS = [];
  for (const [fam, art, tags, label] of CAT_TYPES) for (const refined of [false, true]) {
    const name = (refined ? 'Refined ' : '') + fam + ' Catalyst';
    const key = art === 'Minion' ? 'Necrotic' : art;
    CATALYSTS.push({ id: name.toLowerCase().replace(/'/g, '').replace(/[^a-z0-9]+/g, '-'), name, family: fam, refined, tags, label, typeKey: art.toLowerCase(),
      classes: refined ? ['Jewels'] : ['Rings', 'Amulets'], icon: 'Art/2DItems/Currency/Breach/' + (refined ? 'JewelCatalyst' : 'BreachCatalyst') + (ART[key] || key) + '.webp', rule: refined ? 'catalyst.refined_classes' : 'catalyst.standard_classes' });
  }
  const CATALYSING_OMEN = { id: 'omen-catalysing-exaltation', name: 'Omen of Catalysing Exaltation', icon: 'Art/2DItems/Currency/Omens/OmenOnExaltConsumeQuality.webp', rules: ['omen.catalysing.consumes', 'omen.catalysing.increases_chance', 'omen.catalysing.multiplier'] };

  // ------------------------------------------------------------------ ERRATA (versioned corrections to imported data)
  const ERRATA = [
    { id: 'peob-talismans', target: 'essence', essence: 'Perfect Essence of Battle', addClass: 'Talismans', value: [3, 3], status: 'DISPUTED', rule: 'peob.talismans', apply: false,
      note: 'kept out of automatic routes until sources agree' }
  ];

  // ------------------------------------------------------------------ RECIPES
  const RECIPES = [
    { recipeId: 'R-ESS-MAGIC-RARE', recipeName: 'Magic item → Rare with a guaranteed Essence modifier', gameVersion: PATCH, classes: '*', start: { rarity: 'Magic' },
      actions: ['essence'], guaranteed: ['essence modifier on its side'], random: [], evidence: 'VERIFIED_DATA', probability: 'guaranteed for the Essence mod', tests: ['V33-38', 'V33-39'], sources: ['poe2db_essence_saved', 'repoe'] },
    { recipeId: 'R-EXALT-SIDE', recipeName: 'Side-restricted Exalted Orb (Sinistral / Dextral)', gameVersion: PATCH, classes: '*', start: { rarity: 'Rare', freeOnSide: 1 },
      actions: ['omen-sinistral-exaltation|omen-dextral-exaltation', 'exalted'], guaranteed: ['one modifier on the chosen side'], random: ['which modifier'], evidence: 'VERIFIED_DATA', probability: 'weights unknown', tests: ['V33-14'], sources: ['client_text'] },
    { recipeId: 'R-EXALT-GREATER-SIDE', recipeName: 'Greater + side Omen + one Exalted Orb (two mods on one side)', gameVersion: PATCH, classes: '*', start: { rarity: 'Rare', freeOnSide: 2 },
      actions: ['omen-greater-exaltation', 'omen-sinistral-exaltation|omen-dextral-exaltation', 'exalted'], guaranteed: ['two modifiers on the chosen side'], random: ['which modifiers'], evidence: 'CROSS_CHECKED', probability: 'weights unknown', tests: ['V33-12', 'V33-13', 'NEG-02'], sources: ['client_text'] },
    { recipeId: 'R-EXALT-GREATER', recipeName: 'Greater Exaltation without a side Omen', gameVersion: PATCH, classes: '*', start: { rarity: 'Rare', freeTotal: 2 },
      actions: ['omen-greater-exaltation', 'exalted'], guaranteed: ['two modifiers'], random: ['sides: P+P, P+S, S+S (where slots allow)', 'which modifiers'], evidence: 'VERIFIED_DATA', probability: 'branch probabilities unknown', tests: ['V33-09', 'V33-10', 'V33-11', 'NEG-01'], sources: ['client_text'] },
    { recipeId: 'R-CAT-FINISH', recipeName: 'Catalyst to maximum quality on a finished ring / amulet / jewel', gameVersion: PATCH, classes: ['Rings', 'Amulets', 'Jewels'], start: { rarity: 'Rare' },
      actions: ['catalyst'], guaranteed: ['magnitude of matching-tag mods +1% per quality'], random: [], evidence: 'CROSS_CHECKED', probability: 'deterministic (quantity per use unknown)', tests: ['V33-29', 'V33-35'], sources: ['poe2db_catalysts', 'poe2wiki_quality'] },
    { recipeId: 'R-CAT-EXALT', recipeName: 'Catalyst + Omen of Catalysing Exaltation + Exalted Orb', gameVersion: PATCH, classes: ['Rings', 'Amulets', 'Jewels'], start: { rarity: 'Rare', freeTotal: 1, catalystQuality: '>0' },
      actions: ['catalyst', 'omen-catalysing-exaltation', 'exalted'], guaranteed: ['all catalyst quality consumed'], random: ['added modifier (matching type more likely; multiplier unknown)'], evidence: 'ESTIMATED', probability: 'qualitative only', tests: ['V33-31', 'V33-32', 'V33-33', 'V33-37'], sources: ['client_text', 'poe2db_catalysing'] },
    { recipeId: 'R-FORGEMARK', recipeName: "Forgemark → Varric's Reforging Bench → random Fractured modifier on the same side", gameVersion: PATCH, classes: 'armour/weapon by material', start: { rarity: 'Rare' },
      actions: ['forgemark', 'conquerors_reforging_bench'], guaranteed: ['the marked modifier is replaced', 'result is Fractured'], random: ['which modifier from the same-side pool'], evidence: 'CROSS_CHECKED', probability: 'weights unknown', tests: ['V33-41', 'V33-BENCH-1'], sources: ['poe2db_forgemarks', 'conquerors_guide'] },
    { recipeId: 'R-UPGRADE-FORGEMARK', recipeName: "Upgrading Forgemark → Varric's Reforging Bench → marked modifier +1 tier", gameVersion: PATCH, classes: 'by material', start: { rarity: 'Rare' },
      actions: ['forgemark-upgrade', 'conquerors_reforging_bench'], guaranteed: ['+1 tier when a higher tier exists at the item level'], random: ['new value inside the tier'], evidence: 'CROSS_CHECKED', probability: 'deterministic tier', tests: ['V33-41', 'V33-BENCH-2'], sources: ['poe2db_forgemarks'] },
    { recipeId: 'R-BLOODMARK', recipeName: "Bloodvial → Bloodmark → Varric's Reforging Bench → Bloodforged Suffix", gameVersion: PATCH, classes: 'by material', start: { rarity: 'Rare' },
      actions: ['bloodvial', 'conquerors_reforging_bench'], guaranteed: ['marked Suffix replaced by a Bloodforged Suffix'], random: ['which Bloodforged Suffix (dedicated pool)'], evidence: 'CROSS_CHECKED', probability: 'weights unknown', tests: ['V33-42', 'V33-BENCH-3'], sources: ['poe2db_forgemarks'] },
    { recipeId: 'R-ABYSS', recipeName: 'Abyssal Bone → Unrevealed Desecrated mod → Well of Souls reveal', gameVersion: PATCH, classes: 'by bone', start: { rarity: 'Rare' },
      actions: ['desecrate', 'reveal'], guaranteed: ['one Desecrated modifier on a side with room (or replacing a random one when full)'], random: ['reveal candidates'], evidence: 'CROSS_CHECKED', probability: 'candidates from data, weights unknown', tests: ['V33-40'], sources: ['repoe'] },
    { recipeId: 'R-PEOB', recipeName: 'Perfect Essence of Battle on a Rare attack weapon', gameVersion: PATCH, classes: ['One Hand Swords', 'One Hand Axes', 'One Hand Maces', 'Spears', 'Daggers', 'Claws', 'Flails', 'Bows', 'Two Hand Swords', 'Two Hand Axes', 'Two Hand Maces', 'Quarterstaves', 'Crossbows', 'Traps'],
      start: { rarity: 'Rare' }, actions: ['essence-battle-perfect'], guaranteed: ['Suffix +2/+3 to Level of all Attack Skills'], random: ['which existing modifier is removed'], evidence: 'CROSS_CHECKED', probability: 'removal distribution not documented', tests: ['V33-PEOB-1', 'V33-PEOB-2', 'V33-PEOB-3', 'V33-PEOB-4'], sources: ['repoe', 'poe2db_peob', 'muffins_peob'] },
    { recipeId: 'R-2H-PHYS-SWORD', recipeName: 'Physical two-hand sword (Diztoh): Abrasion → Astrid\'s Creativity → Dextral Crystallisation + Perfect Essence of Battle → Abyss Prefix → Greater/Dextral Exalt', gameVersion: PATCH,
      classes: ['Two Hand Swords', 'Two Hand Maces', 'Two Hand Axes'], start: { rarity: 'Magic', valuable: 'physical prefix' },
      actions: ['essence-abrasion-greater', 'astrid_s_creativity', 'omen-dextral-crystallisation', 'essence-battle-perfect', 'omen-sinistral-necromancy', 'jawbone', 'well-of-souls', 'omen-greater-exaltation', 'omen-dextral-exaltation', 'exalted'],
      guaranteed: ['flat physical Prefix (Abrasion)', '+3 to Level of all Attack Skills (Suffix)', 'Desecrated Prefix side'], random: ['which Suffix the Perfect Essence removes when there are several', 'reveal options', 'Exalted mods'],
      evidence: 'GUIDE_ONLY', probability: 'qualitative', tests: ['V33-SW-1'], sources: ['diztoh_2h_sword', 'poe2db_peob'] },
    { recipeId: 'R-FORGEMASTER-3TO1', recipeName: "Forgemaster's Bench 3-to-1 conversion (separate Act 3 station)", gameVersion: PATCH, classes: '—', start: {}, actions: ['forgemaster_bench'], guaranteed: [], random: [], evidence: 'GUIDE_ONLY', probability: 'n/a', tests: ['V33-BENCH-4'], sources: ['cc_fractured'],
      note: 'listed so the station is never confused with the Conquerors bench; no conversion recipe is modelled' }
  ];

  // ------------------------------------------------------------------ NEGATIVE recipe library (spec section 34)
  const NEGATIVE = [
    { id: 'NEG-01', pattern: 'Greater Exaltation assumed to give one Prefix + one Suffix', reason: 'both added mods are random; P+P and S+S branches are simulated and can close a needed side' },
    { id: 'NEG-02', pattern: 'two separate side-restricted Exalts when Greater + side Omen fits', reason: 'compared — the extra Exalted / Omen is not spent automatically' },
    { id: 'NEG-03', pattern: 'Omen of Whittling without comparing other removal methods', reason: 'only when the lowest-level mod is the unwanted one and it beats the alternatives' },
    { id: 'NEG-04', pattern: 'side Annulment that can hit a valuable mod', reason: 'random removal risk per side is checked against KEEP mods first' },
    { id: 'NEG-05', pattern: 'destructive removal on a strong 3-mod Body Armour (Nautilus fixture)', reason: 'a T1 Suffix is not junk; open slots are filled first' },
    { id: 'NEG-06', pattern: 'Maximum Life treated like Life Regeneration', reason: 'different categories and priorities' },
    { id: 'NEG-07', pattern: 'Boots finished without Movement Speed', reason: 'boots profile requires it; restart or not-recommended' },
    { id: 'NEG-08', pattern: 'Essence always Resistance', reason: 'all compatible Essences compared by goal' },
    { id: 'NEG-09', pattern: 'Perfect Essence of Battle on armour / jewellery, or as a safe upgrade', reason: 'attack weapons only; random removal risk shown' },
    { id: 'NEG-10', pattern: 'Catalyst without a matching tag, on Belts, or replaced right away', reason: 'tag- and class-checked' },
    { id: 'NEG-11', pattern: 'Divine Orb as a default final step', reason: 'rolls only; never added automatically' },
    { id: 'NEG-12', pattern: "Forgemaster's Bench for Forgemarks / Bloodmarks", reason: "Varric's Reforging Bench (conquerors_reforging_bench)" },
    { id: 'NEG-13', pattern: 'Catalyst on Belts / armour; tags guessed from text', reason: 'client modifier tags only' },
    { id: 'NEG-14', pattern: 'unreachable target (group conflict, tier above item level, no capacity)', reason: 'validator rejects with the exact reason' },
    { id: 'NEG-16', pattern: 'Reforging an item with a pending Forgemark while another unwanted mod stays, then an Omen route to remove it', reason: 'any number of Forgemarks, one Reforging — mark every unwanted mod before the bench (1.0)' },
    { id: 'NEG-15', pattern: 'Omen of Dextral/Sinistral Annulment on a Magic item before the Essence (e.g. T1 Rarity on gloves)', reason: 'the Rare item has 3+3 slots; a strong non-target mod is CONDITIONAL, not junk — the Essence goes first' }
  ];

  // ------------------------------------------------------------------ helpers
  const ruleById = new Map(RULES.map(r => [r.id, r]));
  const rule = id => ruleById.get(id) || null;
  const isFact = id => { const r = rule(id); return !!r && FACT.has(r.status); };
  const catalyst = idOrName => CATALYSTS.find(c => c.id === idOrName || c.name === idOrName) || null;
  /** Recipes that reference changed data become NEEDS_REVALIDATION on a new game-data version. */
  function revalidate(newPatch) {
    return RECIPES.map(r => ({ recipeId: r.recipeId, from: r.gameVersion, status: r.gameVersion === newPatch ? r.evidence : 'NEEDS_REVALIDATION' }));
  }
  function report() {
    const by = {}; for (const r of RULES) by[r.status] = (by[r.status] || 0) + 1;
    return { version: KB_VERSION, patch: PATCH, checked: CHECKED, sources: SOURCES.length, retrieved: SOURCES.filter(s => s.retrieved).length, rules: RULES.length, byStatus: by,
      recipes: RECIPES.length, negative: NEGATIVE.length, catalysts: CATALYSTS.length, stations: Object.keys(STATIONS) };
  }

  const Knowledge = { KB_VERSION, PATCH, CHECKED, STATUS, FACT, SOURCES, RULES, STATIONS, CATALYSTS, CATALYSING_OMEN, ERRATA, RECIPES, NEGATIVE, rule, isFact, catalyst, revalidate, report };
  PCL.Knowledge = Knowledge;
  if (typeof module !== 'undefined' && module.exports) module.exports = Knowledge;
})(typeof globalThis !== 'undefined' ? globalThis : this);
