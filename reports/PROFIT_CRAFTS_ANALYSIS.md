# Profit crafts 1.0 — what they teach the planner (5.8.1)

Checked on 2026-12-21. Every source page was opened. Prices and odds are the sources' own figures and are marked that way. None of them come from game data.

## Routes added to "Найкращі гайди" (category «Прибуткові крафти»)

| Guide id | Route | Source, date | Economics (per the source) | Planner status |
|---|---|---|---|---|
| cc-profit-boots | 30% MS boots → Greater Essence of the missing resistance → Sinistral Exaltation (life / defence) → Dextral Exaltation (3rd resistance) | ConquestCapped, 13 Dec | ≈15–35 Ex in total | Same skeleton. The default Essence is Life first (Craftman). Priced by total resistance since 5.8.0 |
| cc-profit-wand | +2 wand: Regal → Dextral Exaltation → **Sinistral Crystallisation + Perfect Essence of Sorcery** → damage Prefixes | ConquestCapped, 13 Dec | ≈70–110 Ex | **New in 5.8.1**: the planner now uses this step |
| cc-weapons-1-0 | Universal weapon rules + sword / mace, spear, bow, crossbow, wand / staff | ConquestCapped, 21 Dec (1.0.0c) | No prices. Rule: invest only above ≈500 pDPS / ≈30 Ex | Matches. The stop rule is Market Valuation |
| bf-fracture-snipe | Rare with exactly 4 fracturable mods incl. a T1 → Fracturing Orb → craft on or resell | bugfree, 10 Dec | Fracturing ≈200 Ex (ConquestCapped) | Emulator: ≥4 fracturable, Desecrated excluded; High route fractures the core mod |
| bf-fracture-mid | Fracture → Annul to 2 → Chaos for the other side → filler + side-Omen Essence → Perfect Exalts / Desecration | bugfree, 10 Dec | Entry ≈50 Div+ | Not planned: repeat loops need spawn weights (unpublished) |
| bf-reforge-finished | Forgemark every dead mod → one Reforging | bugfree + ConquestCapped | Unknown at launch | This is the junk rule (5.6.2 / 5.8.0) |
| bf-sanctify-sceptre | +4 minion sceptre → Divine → Omen of Sanctification + Divine | bugfree, 10 Dec | "≈20% to +5, hits worth hundreds of Div" — the source's claim | Not planned: final action; shown as a gamble |
| mob-amulet-4spells | Fractured +3 spells → Breach → Chaos Spirit → Skittering 40% + Dextral / Catalysing / Greater Exaltation → Collarbone → Sibilant 34–40% → Anoint | Mobalytics (animeprincess), 18 Dec | ≈200 Chaos for Spirit T2+ | Catalysts and Catalysing Exaltation are modelled. Chaos loops are not planned |
| mythras-examples-1-0 | Campaign weapon; Sinistral Crystallisation + Perfect Essence of the Body; ring reforge with Vermilion Gold + Bloodvial of Rithva | Mythras, 12/15 Dec | No prices | Already in the planner |

## What the routes have in common (and what the app already does)

1. **The crafted slot goes to a Perfect Essence.** Profitable weapon crafts protect the single crafted slot for Perfect Essence of Battle / Sorcery, either through a Regal instead of an Essence or through Astrid's Creativity. The app had this for Battle only. **5.8.1 adds Sorcery**, and the side comes from the data: on wands the spell-level mod is a Prefix since 1.0, so the Omen is Sinistral.
2. **Remove a mod only when exactly one can go.** Every source keeps exactly one mod on the side a Crystallisation Omen will hit. The planner already defers the step until that side has a removable mod and marks the removal deterministic when it is the only one (Battle and now Sorcery).
3. **Junk → Forgemarks, all marks before one Reforging.** This is the same as the app's rule.
4. **Buy the base, not the roll.** Magic boots with MS + a resistance, a Rare with exactly 4 fracturable mods, an amulet with a fractured +3. The app starts from whatever is pasted, so these are guide advice, not planner steps.
5. **Stop on economics.** "Finished price < current value + next step" (ConquestCapped) is exactly the Market Valuation verdict (EXE), and 5.8.0 made its trade search follow totals.

## Implemented in 5.8.1

- `Engine.peobFor` finds any Perfect skill-level Essence of the class (Battle or Sorcery). The step uses the Essence's own side: Prefix → Omen of Sinistral Crystallisation, Suffix → Omen of Dextral Crystallisation. Other Essences on that side are kept off the crafted slot.
- The Advisor describes the Prefix variant (Sinistral, spell levels, the cast speed Suffixes are safe).
- Tests: V58-W-1 (wand → Sinistral + Sorcery, sword → Dextral + Battle and Abrasion), V58-G-1 (profit guides complete).

## Open questions (not guessed)

- **Perfect Essence of Sorcery on staves.** RePoE lists the staff version as a Suffix family (`ess_increasesocketedgemlevel`). ConquestCapped's route uses the Sinistral Omen for staves too, and the 1.0 notes moved staff gem levels to Prefixes. The planner follows the data, and since the caster profile asks for skill levels on the Prefix side only, it does not offer the staff step at all. **Check in game:** hold Alt on a staff after the Essence.
- **Forgemark material limits.** bugfree says "Forgemarks up to iLvl 64, Bloodmarks on mod level 65+". ConquestCapped says Crimson Iron any tier, Sanguine 35+, Sovereign 50+. The app uses its own materials table (ConquestCapped / PoE2DB). Unchanged.
- **Odds** ("1 in 4" fracture with exactly four mods, "≈20%" sanctify) are the sources' numbers. The app shows them as quotes, never as computed probabilities.
- **Omen of Homogenising Exaltation** has been unobtainable since 0.4 (Mobalytics notes). Older ring / quiver guides that need it are not added, and the planner never uses it.
- **Unknown base names** (a base missing from the data) give a thin target (one damage slot). Paste the real base line from the game.
