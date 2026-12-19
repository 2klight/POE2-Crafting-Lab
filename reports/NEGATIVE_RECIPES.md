# Negative recipe library

Generated 2026-12-19T12:41:53.979Z · app 5.3.0 · data repoe-2026-12-18-67e6d3aa (imported 2026-12-19T06:27:07.130Z) · knowledge base 1.0.0

Each entry is a recommendation the app must never make again, with the regression test that guards it (tests/v33.test.cjs, tests/master.test.cjs).

| Id | Must never happen | Why | Guarding test | Last result |
|---|---|---|---|---|
| NEG-01 | Greater Exaltation assumed to give one Prefix + one Suffix | both added mods are random; P+P and S+S branches are simulated and can close a needed side | Omens: Greater Exaltation does not guarantee Prefix + Suffix (both sides simulated); Greater + side Omen needs 2 free slots there | PASS |
| NEG-02 | two separate side-restricted Exalts when Greater + side Omen fits | compared — the extra Exalted / Omen is not spent automatically | Omens: Greater Exaltation does not guarantee Prefix + Suffix (both sides simulated); Greater + side Omen needs 2 free slots there | PASS |
| NEG-03 | Omen of Whittling without comparing other removal methods | only when the lowest-level mod is the unwanted one and it beats the alternatives | 1. Omen of Whittling: lowest modifier level (not lowest tier); ties listed; Chaos adds a random mod; target not promised | PASS |
| NEG-04 | side Annulment that can hit a valuable mod | random removal risk per side is checked against KEEP mods first | NEG-05 Nautilus fixture: no Dextral Annulment (74.7 c), no destructive step on the strong T1 Suffix, open slots filled first | PASS |
| NEG-05 | destructive removal on a strong 3-mod Body Armour (Nautilus fixture) | a T1 Suffix is not junk; open slots are filled first | NEG-05 Nautilus fixture: no Dextral Annulment (74.7 c), no destructive step on the strong T1 Suffix, open slots filled first | PASS |
| NEG-06 | Maximum Life treated like Life Regeneration | different categories and priorities | NEG-06 Max Life ≠ Life Regeneration (different categories) | PASS |
| NEG-07 | Boots finished without Movement Speed | boots profile requires it; restart or not-recommended | NEG-07 Boots: Movement Speed required — a plan never finishes boots without it | PASS |
| NEG-08 | Essence always Resistance | all compatible Essences compared by goal | 4. Essence optimizer compares every applicable Essence, including Opulence (no automatic Resistance) | PASS |
| NEG-09 | Perfect Essence of Battle on armour / jewellery, or as a safe upgrade | attack weapons only; random removal risk shown | PEOB-4: never for armour / jewellery; never treated as a safe upgrade (emulator removes a random mod) | PASS |
| NEG-10 | Catalyst without a matching tag, on Belts, or replaced right away | tag- and class-checked | 27. Belts and armour are rejected; the planner never adds a Catalyst step there (NEG-10/13) | PASS |
| NEG-11 | Divine Orb as a default final step | rolls only; never added automatically | NEG-11 Divine Orb is never a default plan step | PASS |
| NEG-12 | Forgemaster's Bench for Forgemarks / Bloodmarks | Varric's Reforging Bench (conquerors_reforging_bench) | NEG-12 wrong station: a Forgemark route pointing at the Forgemaster's Bench is REJECTED by the validator | PASS |
| NEG-13 | Catalyst on Belts / armour; tags guessed from text | client modifier tags only | 27. Belts and armour are rejected; the planner never adds a Catalyst step there (NEG-10/13) | PASS |
| NEG-14 | unreachable target (group conflict, tier above item level, no capacity) | validator rejects with the exact reason | NEG-14 no route: exact reason instead of a generic message (unique, ambiguous, parse error) | PASS |
| NEG-16 | Reforging an item with a pending Forgemark while another unwanted mod stays, then an Omen route to remove it | any number of Forgemarks, one Reforging — mark every unwanted mod before the bench (1.0) | — | not run |
| NEG-15 | Omen of Dextral/Sinistral Annulment on a Magic item before the Essence (e.g. T1 Rarity on gloves) | the Rare item has 3+3 slots; a strong non-target mod is CONDITIONAL, not junk — the Essence goes first | — | not run |

## Nautilus' Ornate Plate — live result

Item: Prefix T3 29% increased Armour [defence]; Prefix T3 +31 to maximum Life [life]; Suffix T1 +49(44-50)% of Armour also applies to Elemental Damage [defence_utility]

Quality analyzer: 29% increased Armour → KEEP; +31 to maximum Life → CONDITIONAL; +49(44-50)% of Armour also applies to Elemental Damage → NEUTRAL

- **optimal** (VALID_WITH_RANDOM_RISK): 1. Attempt: +2 random mods → targets Fire Resistance (Suffix), Cold Resistance (Suffix) — Omen of Greater Exaltation + Perfect Exalted Orb → 2. Abyss: Desecrated Prefix — Preserved Rib → 3. REVEAL AT THE WELL OF SOULS — Well of Souls → 4. Final: Artificer's Orb + Greater Iron Rune (optional) — Artificer's Orb + Greater Iron Rune
- **safe** (VALID_WITH_RANDOM_RISK): 1. Attempt: +2 random mods → targets Fire Resistance (Suffix), Cold Resistance (Suffix) — Omen of Greater Exaltation + Perfect Exalted Orb → 2. Attempt: +1 random mod → target Life (Prefix) — Perfect Exalted Orb → 3. Final: Artificer's Orb + Greater Iron Rune (optional) — Artificer's Orb + Greater Iron Rune
- **high** (VALID_WITH_RANDOM_RISK): 1. Attempt: +2 random mods → targets Fire Resistance (Suffix), Cold Resistance (Suffix) — Omen of Greater Exaltation + Perfect Exalted Orb → 2. Abyss: Desecrated Prefix — Ancient Rib → 3. REVEAL AT THE WELL OF SOULS — Omen of Abyssal Echoes + Well of Souls → 4. Final: Artificer's Orb + Greater Iron Rune (optional) — Artificer's Orb + Greater Iron Rune

Dextral Annulment (fixture price 74.7 c) appears in no strategy; no step removes the T1 Suffix. Root cause of the old recommendation: the imported category of "+#% of Armour also applies to Elemental Damage" was `damage` (weight 0 on armour → REPLACE); fixed in the importer rule and by a versioned load-time erratum.

