# Decision Trace — examples (PoE2 Crafting Lab 4.9.0)

Generated from the current engine and data snapshot. Probabilities stay "unknown": spawn weights are not published.

## A. Greater Exaltation — Boots with MS (Prefix) and Cold Resistance (Suffix), target 3+3

Item: Prefix · 30% increased Movement Speed T2 (lvl 65); Suffix · +37% to Cold Resistance T2 (lvl 71)

Strategy: safe · actions considered: 605 (passed 31, rejected 574)

Rejected (sample): Perfect Essence of the Body — class: Нет исхода для Boots; Perfect Essence of the Mind — class: Нет исхода для Boots; Perfect Essence of Enhancement — class: Нет исхода для Boots; Perfect Essence of Abrasion — class: Нет исхода для Boots; Perfect Essence of Flames — class: Нет исхода для Boots; Perfect Essence of Ice — class: Нет исхода для Boots; Perfect Essence of Electricity — class: Нет исхода для Boots; Perfect Essence of Ruin — class: Нет исхода для Boots

Routes compared (criteria: KEEP risk → side blocking → 6/6 and number of targets → steps with no target in the pool → Reveal choice → Chaos cost → resources):

Abyss: —

### Step 1 · exalt · random

Components: omen-greater-exaltation + greater-exalted

Omen routes:
- gr: feasible true, redundant false, sides guaranteed true, same-side risk false
- ex_ex: feasible true, redundant false, sides guaranteed true, same-side risk false
- ex: feasible true, redundant false, sides guaranteed true, same-side risk false
- gr_dex: feasible true, redundant false, sides guaranteed true, same-side risk false
- gr_sin: feasible true, redundant false, sides guaranteed true, same-side risk false
- sin_ex: feasible true, redundant false, sides guaranteed true, same-side risk false
- dex_ex: feasible true, redundant false, sides guaranteed true, same-side risk false
- sin_sin: feasible true, redundant false, sides guaranteed true, same-side risk false
- sin_dex: feasible true, redundant false, sides guaranteed true, same-side risk false
- sin: feasible true, redundant false, sides guaranteed true, same-side risk false
- dex_dex: feasible true, redundant false, sides guaranteed true, same-side risk false
- dex: feasible true, redundant false, sides guaranteed true, same-side risk false

Side layouts: P+2/S+0; P+1/S+1; P+0/S+2

Orb version: greater-exalted (narrower_pool) — exalted min 0 targets 6/19 usable; greater-exalted min 35 targets 6/19 usable; perfect-exalted min 50 targets 5/16 worse_share

Branches: desired [Prefix/Suffix] p=unknown; bad [Prefix/Suffix] p=unknown

Probability: unknown (candidates 6/21)

### Step 2 · exalt · random · conditional

Components: omen-greater-exaltation + greater-exalted

Omen routes:
- gr: feasible true, redundant false, sides guaranteed true, same-side risk false
- ex_ex: feasible true, redundant false, sides guaranteed true, same-side risk false
- ex: feasible true, redundant false, sides guaranteed true, same-side risk false
- dex_ex: feasible true, redundant false, sides guaranteed true, same-side risk false
- sin_ex: feasible true, redundant false, sides guaranteed true, same-side risk false
- sin: feasible true, redundant false, sides guaranteed true, same-side risk false
- dex: feasible true, redundant false, sides guaranteed true, same-side risk false
- sin_dex: feasible true, redundant true, sides guaranteed true, same-side risk false — Dextral Exaltation лишний: на другой стороне нет свободного слота, Exalted Orb и так добавит Suffix.
- gr_dex: feasible false, redundant false, sides guaranteed false, same-side risk false — Greater Exaltation требует двух допустимых свободных слотов (Suffix) — с одним слотом поведение не задокументировано.
- gr_sin: feasible false, redundant false, sides guaranteed false, same-side risk false — Greater Exaltation требует двух допустимых свободных слотов (Prefix) — с одним слотом поведение не задокументировано.
- dex_dex: feasible false, redundant false, sides guaranteed false, same-side risk false — Нет свободного Suffix.
- sin_sin: feasible false, redundant false, sides guaranteed false, same-side risk false — Нет свободного Prefix.

Side layouts: P+1/S+1

Orb version: greater-exalted (narrower_pool) — exalted min 0 targets 4/19 usable; greater-exalted min 35 targets 4/19 usable; perfect-exalted min 50 targets 3/16 worse_share

Branches: desired [Prefix/Suffix] p=unknown; bad [Prefix/Suffix] p=unknown; dead_end [Prefix/Suffix] p=unknown

Probability: unknown (candidates 4/21)

## A2. Greater Exaltation — target exactly Life (Prefix) + Lightning Resistance (Suffix), free P2 / S2

Chosen route: **ex** (Exalted Orb)

| Route | feasible | sides guaranteed | same-side risk | side layouts |
|---|---|---|---|---|
| ex | true | true | false | P+1/S+0; P+0/S+1 |
| dex | true | true | false | P+0/S+1 |
| sin | true | true | false | P+1/S+0 |
| sin_dex | true | true | false | P+1/S+1 |
| gr | true | false | true | P+2/S+0 (blocks: Suffix target left without a slot of that side); P+1/S+1; P+0/S+2 (blocks: Prefix target left without a slot of that side) |
| ex_ex | true | false | true | P+2/S+0 (blocks: Suffix target left without a slot of that side); P+1/S+1; P+0/S+2 (blocks: Prefix target left without a slot of that side) |
| gr_dex | true | false | true | P+0/S+2 (blocks: Prefix target left without a slot of that side) |
| gr_sin | true | false | true | P+2/S+0 (blocks: Suffix target left without a slot of that side) |
| dex_ex | true | false | true | P+1/S+1; P+0/S+2 (blocks: Prefix target left without a slot of that side) |
| sin_ex | true | false | true | P+2/S+0 (blocks: Suffix target left without a slot of that side); P+1/S+1 |
| dex_dex | true | false | true | P+0/S+2 (blocks: Prefix target left without a slot of that side) |
| sin_sin | true | false | true | P+2/S+0 (blocks: Suffix target left without a slot of that side) |

Greater Exaltation + Exalted adds two random mods: P+2/S+0 leaves the Lightning Resistance target without its Suffix roll and fills a Prefix with a non-target. No route promises the mod names; Dextral/Sinistral only control the side.

## B. Omen of Whittling + Chaos — full Boots with a low-value Strength suffix

Item: Prefix · 30% increased Movement Speed T2 (lvl 65); Prefix · +125 to maximum Life T2 (lvl 54); Prefix · 85% increased Armour and Energy Shield T2 (lvl 60); Suffix · +37% to Cold Resistance T2 (lvl 71); Suffix · +33% to Fire Resistance T3 (lvl 60); Suffix · +14 to Strength T6 (lvl 22)

Strategy: optimal · actions considered: 605 (passed 25, rejected 580)

Rejected (sample): Perfect Essence of the Body — class: Нет исхода для Boots; Perfect Essence of the Mind — class: Нет исхода для Boots; Perfect Essence of Enhancement — class: Нет исхода для Boots; Perfect Essence of Abrasion — class: Нет исхода для Boots; Perfect Essence of Flames — class: Нет исхода для Boots; Perfect Essence of Ice — class: Нет исхода для Boots; Perfect Essence of Electricity — class: Нет исхода для Boots; Perfect Essence of Ruin — class: Нет исхода для Boots

Routes compared (criteria: KEEP risk → side blocking → 6/6 and number of targets → steps with no target in the pool → Reveal choice → Chaos cost → resources):
- ordinary **(chosen)**: {"keepRisk":0,"sideBlock":false,"reachesFull":true,"plannedTargets":0,"blindAdds":0,"choiceSteps":0,"randomSteps":0,"usesAbyss":false,"usesForge":false,"resources":0,"cost":null,"ops":0}

Abyss: full (not used)

### Step 1 · replace_options · random

Components: omen-whittling + chaos

Whittling candidates (lowest modifier level): +14 to Strength (lvl 22)

Replacement options:
- whittling: removal exact [5], result random, KEEP at risk 0
- forgemark: removal exact, result random_fractured, KEEP at risk 0
- annul_exalt: removal random, result random, KEEP at risk 2
- abyss_replace: removal random, result choice_of_3, KEEP at risk 2

Probability: unknown

