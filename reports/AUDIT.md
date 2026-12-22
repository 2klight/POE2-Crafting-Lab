# Audit log — PoE2 Crafting Lab (5.2.0 → 5.8.3)

> Entries are cumulative and dated by version. Older entries describe the state at their version: e.g. "Market Valuation stays removed" (5.2.0) was superseded in 5.6.0, where it was re-added (#35, reworked in 5.6.1 #40–#42).

## 5.2.0 — root-cause audit (Master Spec v3.3)

Each finding: where it was, which module, why earlier fixes did not hold, the shared fix, and the regression test that now guards it. Tests are in `tests/v33.test.cjs` unless named otherwise; all of them were run (see `TEST_RESULTS.md`).

| # | Symptom | Where / module | Root cause | Why earlier fixes failed | Shared fix | Regression test |
|---|---|---|---|---|---|---|
| 1 | Crafted Suffix "of the Volcano" `+32(31-35)%` lost its range 31–35 | `src/parser.js`, tier matching | Ranges were only taken from the data tier; for crafted / special mods (no data tier) the inline `(31-35)` of the clipboard text was discarded | 4.x fixed the crafted *count* and side, not the value model | After tier matching the parser reads inline ranges from the line (`mod.textRanges`); when no data range exists it uses them with `rangeSource: 'clipboard'` and computes roll quality | Parser B |
| 2 | Re-paste diff could not say what stayed the same | `src/state.js` `compare()` | Only ADDED / REMOVED / CHANGED existed | — | `preserved` added; the canonical `State.canonical()` view exposes the spec's ItemState fields | Revisions test |
| 3 | Stale analysis possible after a data update | `src/state.js` `cacheKey()` | Cache key = revision + settings, without the data snapshot id | Revision-aware keys were added in 4.x but the data version was not part of them | Key now includes `Data.ACTIVE_SNAPSHOT` / built-in id; late runs are still rejected by `beginRun / isLatest` | Revisions test |
| 4 | "Forgemaster's Bench" shown for Forgemark / Upgrading / Bloodmark | `engine.js`, `advisor.js`, `tools.js`, `ui.js`, `tools-ui.js`, `quality.js`, `emulator.js`, `index.html`, i18n dictionary | One conflated station id `forgemaster-bench` + labels written in the 1.0 pre-release naming; 4 stale dictionary entries still carried the old label in uk/en | Earlier renames changed visible labels in some files, not the id, the advisor title or the dictionary sources | Two stations as data (`Knowledge.STATIONS`): `conquerors_reforging_bench` = **Varric's Reforging Bench** (Conquerors of Wraeclast) for Forgemark / Upgrade / Bloodmark; `forgemaster_bench` = Act 3 Forgemaster's Bench, 3-to-1 conversion only. Stale dictionary keys purged; the validator rejects a Forgemark route that points to any other station | BENCH-1…4, NEG-12, `e2e-crafted` |
| 5 | Nautilus' Ornate Plate: strong T1 Suffix "+49% of Armour also applies to Elemental Damage" treated as junk → destructive removal suggested (Dextral Annulment ~74.7 c / Forgemark on it) | `src/importer-core.js` `CATEGORY_RULES` → snapshot → `quality.js` weights | The stat-id rule for defences excluded `applies|elemental`, so the family fell through to the `damage` rule; on Body Armour `damage` has weight 0 → verdict REPLACE | Earlier work tuned the removal planner (omens, Whittling), not the category feeding it | Importer rule `armour/evasion … applies → defence_utility`; snapshot re-imported from the same hashed files (exactly 3 families changed); versioned load-time erratum `Data.CATEGORY_ERRATA` for older snapshots | NEG-05, `dbupdate` "same files → same data" |
| 6 | Catalysts not part of route search; Omen of Catalysing Exaltation missing from the omen registry; Carapace matched only `defences` | `optimizer.js` (advice only), `data.js` OMENS, `emulator.js` | Catalyst logic lived only in a side panel; no emulator op; tag map single-valued | 4.9 added the advice table, never an action | `src/knowledge.js` (catalogue + rule evidence), `src/catalyst.js` (compat, max quality, tag match, magnitude, replacement, Catalysing validation), emulator ops `catalyst` + Catalysing consumption in `exalt`, optional final plan step, Omen in `Data.OMENS` with its local icon | 23–37 |
| 7 | Perfect Essences (Battle included) never considered on Rares; no random-removal warning | `engine.js` `chooseEssence()` rejects `on: 'Rare'` | The Essence optimizer only covers the Magic → Rare stage | — | `Validator.perfectEssences()`: per item, value from data, side, at-risk list, Suffix capacity → Crystallisation requirement, group conflict, Talismans DISPUTED; shown in the plan's Advanced area | PEOB-1…6, e2e |
| 8 | "No confirmed action" style dead ends | `engine.js` `evaluate()` | No structured no-route reason | — | `Validator.noRoute()` returns an exact code (parse_error, ambiguous_sides, unique, corrupted, no_profile, no_pool, complete, no_valid_route) shown under the plan | NEG-14, e2e |
| 9 | No route-level validation | — | Plans were built and ranked but never checked against the rules as a whole | — | `src/validator.js`: checks A–F, route class, REJECTED/BLOCKED recommendation replaced by the best valid strategy; short chip above the plan, detail in Advanced | Validator test, e2e |
| 10 | Info "i" button rendered as an empty square, 38×32; house glyph of "Крафт" stuck 5 px out of its box | `styles.css`, `index.html` | `.g-diag` had no shape; duplicated `.btn.mini` / `.tnbtn` rules with different paddings; `:after` roof at `top:-5px` | 5.1 restyled the layout, not the glyph boxes | Shared button tokens (`--btn-h`, `--btn-px`, `--btn-icon`, `--btn-gap`, `--btn-radius`), round `.iconbtn.round`, `.g-info` glyph, house glyph inside its box | `tests/e2e-ui-buttons.mjs` (5.1 build: 18 failures; 5.2: 66/66 + 8 plan checks) |
| 11 | e2e "reload restores history" failing intermittently | `tests/e2e.mjs` (harness) | On `file://` headless Chromium sometimes drops localStorage written just before `reload()`; the key vanished after reload with no app code removing it | 5.1 added a 1.5 s wait — not sufficient | The test serves the page over `http://127.0.0.1` like the desktop app does; 4/4 consecutive runs passed | `tests/e2e.mjs` |

## Changed / new modules

New: `src/knowledge.js`, `src/catalyst.js`, `src/validator.js`, `tests/v33.test.cjs`, `tests/e2e-ui-buttons.mjs`, `tools/v33-reports.cjs`.
Changed: `src/parser.js`, `src/state.js`, `src/data.js` (Catalysing Omen, category errata), `src/importer-core.js`, `src/data-snapshot.js` + `data/snapshots/*` (re-import), `src/emulator.js`, `src/engine.js`, `src/advisor.js`, `src/optimizer.js`, `src/ui.js`, `src/tools-ui.js`, `src/index.html`, `src/styles.css`, `tools/i18n/*` (translations; stale entries removed), `build.mjs`, `package.json`, `tests/e2e.mjs`, `tests/e2e-crafted.mjs`.

Market Valuation stays removed *(5.2.0; re-added in 5.6.0)*; no new windows, tabs or navigation were added — new information lives in the existing plan, its Advanced area and the existing Catalyst panel.

## 5.2.1 — follow-up: Magic gloves "Durable … of Archaeology"

| # | Symptom | Where / module | Root cause | Why the 5.2.0 fix did not cover it | Shared fix | Regression test |
|---|---|---|---|---|---|---|
| 12 | Magic gloves (T1 Armour+Evasion Prefix, T1 Rarity Suffix): recommended route started with Omen of Dextral Annulment + Annulment, then Augmentation, then the Essence — instead of the Essence right away | `src/quality.js` `classify()`; `src/engine.js` Magic stage | (a) Slot competition was measured against the **current** capacity: a Magic item has 1 Suffix slot, so any Suffix "blocks" the three missing resistances — although the Essence makes the item Rare with 3 Suffix slots. (b) A non-priority category with utility below the filler threshold was REPLACE regardless of tier, so T1 Rarity was "junk". (c) The Magic stage annulled any `low` mod (not only mods wrong for the class) in the optimal / high strategies, and those strategies won because they "reach more targets" | The Nautilus fix corrected one imported category (a symptom). The general rules (current-capacity competition, tier-blind REPLACE, eager Magic-stage removal) were untouched | Competition uses the Rare capacity for Normal/Magic items; a strong tier (top ~25 % at this item level, or T1/T2 from the game text) of a non-priority category is CONDITIONAL; Magic-stage targeted removal only for `bad` mods; validator rule NEG-15 rejects any route that pays for a removal of a non-harmful Magic mod before the Essence / Regal | NEG-15 (exact item text, both data modes) |

## 5.2.2 — the general fix instead of per-item fixes ("Vortex Hold" gloves)

| # | Symptom | Where / module | Root cause | Shared fix | Regression |
|---|---|---|---|---|---|
| 13 | Full 6/6 gloves (T1 defences, T1 attack fire damage, T1 Life, T1 Rarity, T2 Strength, T3 Fire Res): optional "Omen of Whittling + Chaos" to remove T1 Rarity; T1 attack damage labelled "does not suit this item class (armour)" | `src/quality.js`, `src/engine.js` `isVictim()` | (a) A hand-made role table said `damage → replace` for every armour piece, overriding the data: the mod had rolled on this base, so the game allows it. (b) Profile competition (missing Cold/Lightning Res) made any non-profile Suffix REPLACE whatever its tier. (c) `isVictim()` also accepted the engine's weight-0 verdict `bad`, bypassing the Quality Analyzer. (d) "Duplicate" was judged by broad category (Life Leech and Mana on Kill both "recovery") | One set of rules for every item: **data legality** (a mod in the base's pool / tiered by the game text is never "wrong for the class"); **tier floor** (top quarter of tiers at this item level, or T1/T2 from the game text → never REPLACE automatically, only CONDITIONAL); **single authority** (only the Quality Analyzer's REPLACE — including the player's own REPLACE / LOCKED — can make a mod a removal target); **duplicate = same stat text**. A good full item gets no removal step, only the self-serve hint (Forgemark of the player's choice → Varric's Reforging Bench; Upgrading Forgemark for KEEP mods below the best tier) | `tests/invariants.test.cjs`: 8 invariants over 1 140 generated items (19 classes, Magic and Rare, seeded); a 4 750-item run also held. The first runs found the cases (c) and (d) on spears / two-hand swords before any player reported them. Fixture "Vortex Hold" in `tests/v33.test.cjs` |

## 5.2.3 — Forgemark rules of 1.0 ("Hate Harness" belt)

| # | Symptom | Where / module | Root cause | Shared fix | Regression |
|---|---|---|---|---|---|
| 14 | Belt with a pending Greater Forgemark: the plan went straight to Reforging and then offered "Sinistral Annulment + Annulment + Sinistral Exaltation + Exalted Orb" (~79.5 c) to remove "28% increased Flask Life Recovery rate" | `src/engine.js` pending-marker branch | The data already said "any number of Forgemarks" (`FORGE_RULES.multipleForgemarks`), but the planner used it only when it created the first mark itself (High strategy). A mark placed by the player made the planner jump to the bench; after the single Reforging the item is Fractured and Forgemarks are impossible, so only Omen routes were left | While a mark is pending, every mod the Quality Analyzer wants gone (not Desecrated — that case is UNKNOWN) gets a "Before Reforging" Forgemark step (same material grade logic; optional in Safe); 1.0 rules recorded with evidence in `Knowledge.RULES` (`forgemark.multiple`, `forgemark.one_reforge`, `forgemark.no_fractured`, `bloodmark.one`, `forgemark.min_level` — CROSS_CHECKED; `forgemark.basic_ilvl_cap`, `upgrading.names` — DISPUTED; `upgrading.mixed_reforge`, `forgemark.on_desecrated` — UNKNOWN); self-serve hint hidden on Fractured / reforged items | V33-FM-1, V33-FM-2; invariants I9, I10 (I9 fails on the old engine — checked) |
| 15 | "+15% to Fire and Chaos Resistances" shown as an unrecognised mod | `src/parser.js` `segment()` | Plain Ctrl+C matched only the normal pool; Desecrated-only and Bloodforged-only families (of Amanamu / Ulaman / Kurgal …) were never tried | The parser also tries the base's Desecrated-only / Bloodforged-only families after the normal pool and marks the mod accordingly | V33-FM-1 |

Not added (no item text to rely on): "Bloodstone of Sevira" for Rare jewels is listed by one guide (RaidDex) only.

## 5.2.4 — attack weapons ("Tyrannical Ancestral Sword of Radiance")

| # | Symptom | Where / module | Root cause | Shared fix | Regression |
|---|---|---|---|---|---|
| 16 | Magic physical two-hand sword: plan used Greater Essence of Haste | `src/engine.js` `chooseEssence()`; `src/data.js` weapon profile | (a) An Essence was refused when its broad CATEGORY was already on the item: "% increased Physical Damage" (category damage) blocked flat physical from Essence of Abrasion although weapons want three damage Prefixes. (b) The weapon profile had no `skill_level`, so the most valuable attack-weapon Suffix (+2/+3 to Level of all Attack Skills, Perfect Essence of Battle) was never planned and a Suffix Essence looked harmless | Category blocks only when the target has no further slot of it; weapon profile `skill_level: 100` (a target only where the class has Perfect Essence of Battle); Rare stage plans "Omen of Dextral Crystallisation + Perfect Essence of Battle" (deterministic when the Suffix side holds one mod, random among Suffixes otherwise; never in Safe); crafted limit 1 + **Astrid's Creativity** (+1, base `RuneWarpingAdditionalCraftedMod`) as its own step; emulator op `astrid` and the limit check | V33-SW-1; invariants I11 (Suffix Essence on a Battle class — fails on the old rule, checked) and I12 (crafted limit) |
| 17 | "+3 to Level of all Attack Skills" unrecognised; emulator wrote "+3 to Level of all Melee Skills" | `src/parser.js`, `src/emulator.js` `essenceMod()` | Essence-only text was never matched; the emulator used the pool family that shares the Essence mod's GROUP (Melee Skills) instead of the Essence's own text | Parser matches Essence-only templates for the item class (crafted); emulator uses the pool tier only when the stat text matches, keeping the shared group for conflicts | V33-SW-1 |

## 5.2.5 — review against the user's "PoE2 1.0 full crafting reference"

Archetype items for every class of the reference were planned and compared with its recipes; every mismatch was fixed as a rule and guarded by an invariant over generated items.

| # | Finding | Root cause | Fix | Regression |
|---|---|---|---|---|
| 18 | Magic boots (MS + Cold Res), body armour, ES helmet: resistance Essence instead of Greater Essence of the Body | Essence picked by profile weight only (resistance 90 > life 85/75) | Documented rule `armour.life_first` (GUIDE_ONLY: reference ch. 8, 9, 13; Craftman boots): Life Essence while Life is missing, for the default / life builds; explicit purposes (MF, ES …) keep their weights | V33-REF-1, invariant I14; engine tests 19–20, v2 TEST 2 / regression boots / simulator updated to the new expected route |
| 19 | Magic staff with +4 to Level of all Spell Skills → "A new base instead of fixing"; focus too | No caster profile (wands / staves / foci used the attack-weapon profile, where `skill_level` is a Suffix) → the +4 Prefix had weight 0 → "no value" → restart | `Casters` profile (Prefix skill_level 100, damage 90, defence 60; Suffix cast speed 85, crit 70); restart never when a mod is a strong tier; one `skill_level` target slot | V33-REF-2, invariant I13 |
| 20 | Physical crossbow / bow: Greater Essence of Flames / Ice / Electricity tied with Abrasion | All damage Essences share the category `damage` | Damage-type affinity (+20 same type as the weapon's damage mods, −20 other types); Suffix Essences −40 on classes with Perfect Essence of Battle | V33-REF-5, invariants I11, I15 |
| 21 | Bows / crossbows never planned Perfect Essence of Battle | The Augmentation "hoped" for the skill-level Suffix (bows can roll "+# to Level of all Projectile Skills"), which cancelled the guaranteed Essence step; the Essence check ran only at the very start of the Rare stage | The Augmentation hopes for another target on Battle classes; the Battle step waits until the Suffix side holds a mod the Crystallisation Omen can remove | V33-REF-5 |
| — | Reference claims checked against the data | — | VERIFIED_DATA: spell levels are Prefixes on casters; no Critical Damage on gloves; Greater Essence of the Body gives no Life on rings; jewels have one tier per mod (I16: no Greater / Perfect orbs); Greater / Perfect minimum modifier levels. DISPUTED: "Desecrated mods on armour are Suffixes only" — the user's own gloves carry a Desecrated Prefix, so the planner keeps both sides. Corrected: "Forgemaster's Bench" → Varric's Reforging Bench | V33-REF-3, V33-REF-4 |

## 5.3.0 — final socket step and trade price check (2026-12-19)

| # | Change | Before | After / evidence |
|---|---|---|---|
| 22 | Final socket step on armour and weapons | No step; Artificer's Orb was only used for Astrid's Creativity | `Engine.runeStep`: no socket → Artificer's Orb + Greater Iron Rune; a free socket → the rune; filled / corrupted → none. Classes from Artificer's Orb description + RePoE base tags; effects from RePoE `augments.json` (RuneEnhanceGreater): Armour 18% Armour/Evasion/ES, Martial 18% Physical Damage, Wand or Staff 50% Spell Damage. Marked optional + finishing (shown as "Final", counted in no route metrics). Rule `socket.iron_rune_finish` VERIFIED_DATA; tests V53-RUNE-1..4, invariant I17. |
| 23 | Price check of a finished item | Removed with Market Valuation; trade endpoints forbidden by the earlier spec | The user lifted the ban for an automatic estimate in the EXE (2026-12-19). `trade.go`: one POST /api/trade2/search/poe2/{league} + one GET /api/trade2/fetch/{ids}?query={id}; GGG rate-limit headers / Retry-After obeyed with local refusal; 2 s spacing; 10-min memory cache; no cookies / login; input validated. `pricecheck.js`: stat matching (Local variants on weapons / armour, fractured / desecrated groups), 90 % minimums, one relaxed search (count n−1) when nothing strict matches, median of the 5 cheapest converted at the poe.ninja rate of the same league; unknown currency stays in its own currency, never 0. Web version: says it works only in the EXE. Tests: Go trade_test.go (5), V53-PC-1..6, e2e PRICE 1–5 against a mock trade server. Not tested against the live trade site (no network here). |

## 5.3.1 — price check fix after the first live run (2026-12-19)

| # | Change | Before | After / evidence |
|---|---|---|---|
| 24 | "Price unavailable — unexpected search response" on every item (user report, league Conquerors of Wraeclast) | A 200 answer of the search without a string `id` matching `[A-Za-z0-9]{1,40}` was rejected with a bare message; redirects were followed (Go turns a POST into a GET); status option `online` | Lenient parsing (`parseSearch`: id string/number, `_`/`-` allowed, total any number, `{"error":…}` inside 200 reported with its message); redirects not followed and reported; Referer = search page; status `securable` (instant buyout, as PoE 2 community tools use) with one retry `online` when the site refuses the option; the card shows the trade site's own answer and a "?q=" link to the same search; last odd answer saved to `trade-last-error.json`. Root cause could not be reproduced here (no network) — the next run shows the actual answer. Tests: Go TestParseSearchLenientAndDiagnostic, TestTradeSearchRedirectIsNotFollowed, TestTradeSearchErrorBodyReachesThePage; V53-PC-7. |

## 5.4.0 — links in the default browser, self-update for sharing (2026-12-19)

| # | Change | Before | After / evidence |
|---|---|---|---|
| 25 | Trade / guide / source links opened inside the app window's Edge/Chrome profile | `target=_blank` in the `--app` window | EXE: the page intercepts external http(s) links and POSTs `/api/open`; the service validates the address (http/https only, no credentials / control characters) and the launcher opens it with ShellExecute → the system's default browser. Web version unchanged. Tests: Go TestOpenExternal; e2e LINK 1–2. |
| 26 | No way to ship updates to friends | Manual download only | Channel `github.com/2klight/POE2-Crafting-Lab/releases/latest/download/latest.json`. latest.json is signed with Ed25519 (`cmd/pcl-release`); the public key is built in (`update_key.go`), the private key stays with the publisher (outside the project, not in any archive). The service accepts a manifest only with a valid signature for this app, downloads Setup.exe (HTTPS; redirects only to github.com / *.githubusercontent.com), checks size + SHA-256 and runs `Setup.exe /silent /update`; Setup stops the running instance, installs, starts the new version with `/nowindow`; the open page polls `/api/health` and reloads. Portable copy: link to the release page. Header chip + About block; check on start and every 6 h. Tests: Go update_test.go (8), e2e-update UPD 1–7 (incl. wrong key, tampered file, reload). Not run on real Windows / real GitHub here. |

## 5.5.0 — interface refresh (2026-12-19)

| # | Change | Evidence |
|---|---|---|
| 27 | CSS-drawn glyphs (house, "c", "i", dashed boxes) replaced by Lucide icons (ISC) as an inline SVG sprite — sidebar tiles, header, card titles, buttons | `tools/icons/build-icons.cjs` → `src/icons.js` (47 icons, ~10 KB, from react-icons/lu, Lucide v5.1.0); licence in `licenses/lucide-LICENSE.txt`. Names kept apart from the game-icon module (`PCL.UIIcons`, `#pcl-ui-icons`). |
| 28 | Fonts: Manrope / DM Mono were referenced but never shipped (system fallback) | Fira Sans 400/500/600 and IBM Plex Mono 400 (SIL OFL 1.1), subset to Latin + Cyrillic (incl. ґ і ї є) + symbols, unhinted WOFF embedded (`tools/fonts/build-fonts.py` → `src/fonts.css`, ~200 KB); licences in `licenses/`. |
| 29 | Visual layer "solid": sentence-case labels instead of tracked capitals, flat panels with firm borders, filled primary button, accent rule on the active tool and the next action; sidebar no longer wraps into a hidden second column when tall | `src/styles.css` (5.5 section). e2e-ui-buttons updated to SVG icons (icon centred, inside its tile, one nav height). Checked visually in the three themes. |

## 5.5.1 — price check root cause (2026-12-19)

| # | Change | Evidence |
|---|---|---|
| 30 | "unexpected search response" on every item | The user's 5.3.1 card showed the trade answer: `{"id":"H4sIAAAA…` — the 1.0 trade site returns a long gzip+base64url search id; `searchIDRe` allowed only 64 characters. Now any URL-safe id up to 8192 characters is accepted (Go RE2 repetition limit → separate length check). Test TestParseSearchLongBase64ID with the id from the user's screenshot. |
| 31 | Card text | Failure: only "Price unavailable" + the same search on the trade site (reason in the tooltip and trade-last-error.json). Success: price, one line, buttons; notes under "Details". |

## 5.6.0 — runes from data, builds, valuation, overlay, feedback (2026-12-19)

| # | Change | Evidence |
|---|---|---|
| 32 | Socketables: effects were in augments.json but only cross-checked; Greater Iron Rune was hard-coded | Importer 1.3.0 copies each socketable's effects per category (318 runes / soul cores / idols…) into the snapshot; `Data.socketablesFor(cls)` matches categories to classes (explicit targets, Armour / Martial / Wand-or-Staff groups, named classes; most specific wins). Snapshot currency icons now absolute CDN URLs (the rune showed a text placeholder). Tests V56-SOCK-1/2. |
| 33 | Rune by build | `chooseRune`: Greater Iron Rune by default (user rule, also on elemental weapons in "auto"); elemental attack → the item's element rune; minions → Rune of Leadership; the Perfect tier and other runes as alternatives. Tests V56-RUNE-1..3; invariant I17 unchanged. |
| 34 | Build archetype next to the item purpose | `Quality.BUILDS` (auto, attack_phys, attack_ele, caster, minion): raises only weights the class profile already has; physical/elemental bias for the Essence choice when the item has no damage mod. UI select "Білд" (saved). Tests V56-BUILD-1/2. |
| 35 | Market Valuation (re-added at the user's request, new module) | `valuation.js`: item now / finished item (KEEP mods + planned categories at the low end of a good tier, exact minimums) / one plan pass (poe.ninja); verdict sell / craft (break-even passes) / buy / unknown. No probabilities invented — the data has none verified. Desktop only (trade). Tests V56-MV-1..3, e2e VALUE 1–4 (2 searches exactly). The 5.0 panel (comparables, manual adjustments) stays removed. |
| 36 | "Advice is wrong" | `feedback.js` report (versions, build, item text, plan, verdicts, comment) → JSON file, clipboard or prefilled GitHub issue form (`.github/ISSUE_TEMPLATE/wrong-advice.yml`, URL ≤ 7600 chars). Nothing is sent by the app. Tests V56-FB-1, e2e FEEDBACK 1/2. |
| 37 | Compact window on top of the game | Setting "overlay": the hotkey opens/raises `?view=compact` (title "PCL Overlay…") top-right, topmost, without activation (SetWindowPos HWND_TOPMOST + SWP_NOACTIVATE); new window reads the newest item from `/api/clip/last` (10 min). Header button in the desktop app. Go TestOverlayAndLastClip; e2e COMPACT 1–3. Not run on real Windows here. |
| 38 | What's new | First start of a newer version shows the release notes since the last seen version, once. e2e WHATSNEW 1/2. |
| 39 | For friends | docs/INSTALL.md with screenshots; docs/CODE-SIGNING.md (SignPath Foundation, Microsoft Artifact Signing, OV certificate — conditions as published, prices to be checked); optional `PCL_SIGN_CMD` hook in build.sh (launcher signed before it goes into Setup, both before checksums and latest.json). |

## 5.6.1 — external audit of 5.6.0 (2026-12-19)

| # | Finding | Decision and evidence |
|---|---|---|
| 40 | Plan drives every Rare to 6/6 even when the build goals are met | **Fixed.** `Engine.goalCheck`: done = the profile's main mods (weight ≥ 100) present + useful mods ≥ ⌈⅔·capacity⌉ (4 of 6) — the user's own rule (sword: % phys, flat phys, +3 skills, one more). The planner stops there with a "goals met" note listing optional additions; nothing useful left → "free slots left open". New grade GOALS_MET. "Fill every slot" (item panel, saved) restores the 6/6 route. Simulator goal follows the same rule. Tests V56-GOAL-1/2, e2e tools "5.6.1 goals", engine/v2/v4 fill-mechanics tests now run with fill-all. |
| 41 | Divine Orb never offered | **Fixed within the earlier rule "no Divine in the plan":** optional final polish step only when no mandatory step is left, the item meets its goals (or is full) and kept mods rolled below the middle of their tier; names those mods, says every number is rerolled, never adds a mod. Validator NEG-11 still rejects Divine as a plan step. |
| 42 | Market Valuation target may differ from the plan; missing current price counted as 0 | **Fixed.** Every planned slot is searched as a trade `count` group "any N of these families" at good-tier minimums (duplicates kept, families on the item excluded, hybrid mods only when all are needed); unresolvable slots → no target price. The card lists the exact search. `verdict()` returns unknown/now when the current price is missing (only "buy" can be decided without it). V56-MV-1/3/4. |
| 43 | Price check refused for items with open slots | **Fixed** with #40: priced when the goals are met; the card says that open slots are not part of the search. e2e PRICE 6. |
| 44 | Listing age ignored | **Fixed.** Listings indexed > 7 days ago are left out when ≥ 3 fresher remain; sample size, dropped count and age range shown; small samples flagged; wording "asking prices, not sales". V56-MV-5. |
| 45 | Tests not portable | **Fixed:** ZIP via plain Node (`lib/zip.cjs`, also used by the importer instead of unzip/Python); acorn as devDependency, scan skipped (not crashed) without it; CRLF normalised in the CSS test. **Left:** lock file (needs the registry — not reachable from this build environment) and CI — planned together with SignPath (GitHub Actions build is required there). |
| 46 | Outdated reports | **Fixed:** root-level 4.9–5.2 reports moved to `docs/archive/` with a note; `reports/DATA_COVERAGE.md`, `DECISION_TRACE.md` and the v3.3 reports regenerated for 5.6.1; this log retitled as cumulative. |
| 47 | Database update covers RePoE only | **Left by design:** the other sources (essence outcomes, rules, guides) are reviewed knowledge shipped with each app release; no scraping or silent partial imports (project rules). The update dialog already names the RePoE snapshot it installs. |
| 48 | Build profiles are coarse | **Left for later:** five archetypes are a first step; per-mod goals / SSF / build import are new features, not fixes. |
| 49 | Name should be "POEBOTA LAB" | **Not changed:** POEBOTA LAB is the project's earlier name; the user's current name is PoE2 Crafting Lab (repo, installer, update channel). |

## 5.6.2 — user review of 5.6.1 (2026-12-19)

| # | Request | Change and evidence |
|---|---|---|
| 50 | Plan to 6/6 again | Default restored (`fillAll` unless `fillAll: false`); #40 is now the option "Зупинятися на цілях білда" (saved). Simulator default goal is 6/6 again. Tests: REGRESSION, V56-GOAL-1/2, v2 calculator, e2e tools / PRICE 6 use the option explicitly. |
| 51 | Divine Orb only for an item worth > ~15 Divine | `Engine.EXPENSIVE_DIVINE = 15`; the optional Divine step (#41) and the "low rolls" note of the final card need the item's own trade price ≥ 15 Divine (desktop price check / Market Valuation "now"); no price → never offered. When the price arrives and crosses the line the plan is rebuilt once. Engine test "5.6.2 user rule: Divine…". |
| 52 | Whittling + Chaos only for such items | Same gate for the Whittling option and the High-route Whittling step; and it is used only when the bench is unavailable (#53). Tests 14, master 1, TZ 4.7 8. |
| 53 | Junk mods always to Varric's Reforging Bench | Optimal and High mark every junk mod that blocks a target with a Forgemark and run the single Reforging — before random adds; the other methods are listed only when the bench is unavailable (Fractured / reforged / corrupted). Safe still never removes. Final-TZ 5/6, v2 7, v3, optimal D, e2e-crafted updated to the new rule. |
| 54 | Resistances beat attributes (most items) | Quality rule: on armour, belts, rings and amulets an attribute Suffix is REPLACE while an elemental resistance is missing and can roll there — also for strong tiers (explicit user rule; invariant I1 notes the exception). Profiles: attributes below every resistance (belts 30, rings / amulets 35, armour 35). V562-RES-1; Vortex Hold test now expects only the T2 Strength to go to the bench. Saved to the user's notes. |

## 5.7.0 — market check of a replacement (2026-12-20)

| # | Request | Change and evidence |
|---|---|---|
| 55 | The worst mods are junk without a check | `Quality.JUNK` by RePoE family (text fallback): reduced Attribute Requirements, Light Radius hybrids, Stun Threshold, Thorns (not on weapons), reduced ailment duration on you, % Life Regeneration rate (unless the regen purpose), Mana Regeneration (unless the caster build). REPLACE whatever the tier, never sent to the market; hybrids with a real stat and Fractured mods excluded. V57-JUNK-1/2; invariant I1 notes the exception. |
| 56 | Decide questionable mods by trade, with risk and payback | `SwapTest`: a strong mod that a better one could replace (resist rule, or slot competition) is "under question". Three measured prices — now (shared with the price check), good (the mod replaced by ANY better family at good-tier minimums, one trade count group), bad (without the mod) — plus the Forgemark price. Break-even chance = (cost + loss) / (gain + loss); ≤ 25 % replace, ≤ 60 % risk, else keep; even the good outcome not paying → keep; a missing price → unknown; a small sample never says replace. No spawn weights invented: the card shows the number of good outcome families as a count, "not a probability". V57-Q-1/2, V57-V-1. |
| 57 | Automatic, light on the trade | Runs by itself in the desktop app after the analysis: ≤ 2 mods per item → ≤ 5 searches, sequential, no relaxed retry, service rate limits + cache, per-session memo (the same item again: 0 searches). e2e SWAP 1–5 (mock trade). |
| 58 | Verdict feeds the plan | `opts.market` → Quality: replace → REPLACE (Forgemark → Reforging), keep → KEEP, risk → CONDITIONAL (player decides); reason "Ринок: …" on the mod. V57-M-1, e2e SWAP 4. |

## 5.8.0 — market search like a buyer, regeneration is junk, mini overlay, tutorial (2026-12-21)

| # | Problem (user report) | Fix |
|---|---|---|
| 59 | The trade estimate was wrong: an item with ~100 total resistance was compared with items that had each resistance line at ≥ 90 % of its own value (Fire ≥ 36 AND Cold ≥ 31 AND Lightning ≥ 27), so "all elemental" or other splits were missed and the relaxed retry dropped a whole stat | `PriceCheck.buildQuery`: price buckets as trade "weight" groups (Weighted Sum) — elemental resistances (single ×1, double ×2, all ×3), attributes (single ×1, double ×2, all ×3), maximum Life, maximum Mana — over every stat variant (explicit / fractured / desecrated / crafted), one minimum = 90 % of the item's sum. No per-stat minimums, so v1 and v2 of Weighted Sum give the same result. Armour / Evasion / ES of armour and physical / elemental DPS of weapons become `equipment_filters` (the local lines inside those numbers are not searched twice). Junk mods are left out. Relaxed retry: every minimum at 80 %, nothing dropped. Valuation / swap targets whose options all add to one bucket raise that sum instead of a separate count group. The card shows "Що шукали на трейді" (sum, minimum, your value). V58-B-1…5, updated V53-PC-1/5, V56-MV-2, V57-Q-1; e2e PRICE 7/8 (mock trade records the query). |
| 60 | Weighted Sum / equipment filter names are not verified against the live trade site from here (no network to the trade host) | The group type `weight` and the equipment keys `ar` / `ev` / `es` / `pdps` / `edps` follow the trade site's own query format as far as known. If the site refuses a query (HTTP 400 / "invalid query"), the client retries at most twice, dropping first the equipment filters, then the Weighted Sum groups (the 5.7 per-line search) — remembered for the session. Service errors are not retried. Must be checked on Windows with live trade (WINDOWS-TEST 5.8.0). |
| 61 | Life Regeneration and mana regeneration must never be kept | `Quality.JUNK`: `life_regen` (flat per second, % rate, % of maximum Life per second) and `mana_regen` — no build / purpose exception any more. |
| 62 | Junk must always be replaced | Mods carry `junk`; the bench step runs whenever a junk mod is on a Rare the bench accepts — every strategy, also with no target missing (Forgemark on every junk mod, one Reforging). Without the bench the replacement branch takes the junk side too (Abyss / options), the new mod being "any mod beats junk". Final-TZ 5, v4 C/E, e2e tools updated to the rule; V58-J-1. Crash on a jewel with a junk-only side fixed (invariant I8). |
| 63 | Small overlay with the next step | Opt-in setting (off by default). After every item (hotkey or paste in the main window) the launcher shows a 400×240 window on top of the game without taking the keyboard; the main window passes pasted items through a BroadcastChannel; ✕ → `POST /api/overlay/hide` hides it (position saved to `overlay-pos.json`) until the next item. The overlay page reads the main history but never writes it. e2e OVERLAY 1–3, V58-O-1. Topmost / hide / position need a manual Windows check. |
| 64 | Tutorial | "Навчання" in the left menu: 11-step tour with a spotlight on the real cards (steps whose card is not on screen are skipped; with no item the first example is loaded). Keyboard: ←/→, Esc. e2e TUTORIAL 1–4, V58-T-1. |

## 5.8.1 — profit crafts and what they teach the planner (2026-12-21)

| # | Request | Change and evidence |
|---|---|---|
| 65 | Study the profitable 1.0 crafts, add detailed guides, find more | 9 routes from ConquestCapped (13 and 21 Dec), bugfree.gg (10 Dec), Mobalytics / animeprincess (18 Dec) and Mythras (12/15 Dec), every page opened on 21 Dec. New category `profit`. Every record has steps, `economy` (the source's numbers, marked as such) and `engine` (what the app does with it). The guide card shows both. Older guides that need Omen of Homogenising Exaltation (unobtainable since 0.4) are not added. V58-G-1. Full analysis: reports/PROFIT_CRAFTS_ANALYSIS.md. |
| 66 | Planner gap found by the analysis: Perfect Essence of Sorcery | `peobFor` covers Battle and Sorcery. The step takes its side from the data: wand spell levels are a Prefix in 1.0 → Omen of Sinistral Crystallisation, removal known when one Prefix is left. The Advisor has the Prefix variant. Staff side disagrees between RePoE (Suffix) and ConquestCapped (Prefix), so the data is followed and the staff step is not offered until checked in game. V58-W-1. |

## 5.8.2 — trade estimate searched energy shield only (2026-12-21)

| # | Problem (user report, Vile Robe 510 ES, 27/23 res + desecrated 16% cold/chaos) | Root cause and fix |
|---|---|---|
| 67 | "≈0.1 Chaos", search link with only Energy Shield ≥ 459 | **Root cause:** the live `/api/trade2/data/stats` texts have no sign ("#% to Cold Resistance", "# to maximum Life"); `normText` kept the "+" of the item line, so every "+…" line missed the index (this also affected 5.3–5.7 per-line searches), and the 5.8.0 bucket patterns required "+". The tests' mock stats had "+" and hid it. **Fix:** `normText` drops the sign before "#"; patterns are sign-free. Verified against the live stats list (ids copied to `tests/fixtures/trade2-stats-live-subset.json`). |
| 68 | Weighted Sum is refused on the live site without a login | Live POST with the robe's Weighted Sum (44 filters) → HTTP 400 "Query is too complex. Logging in will increase this limit." The sums now use the site's pseudo totals (`pseudo_total_elemental_resistance`, `_chaos_resistance`, `_life`, `_attributes`, `_mana`) — one filter each; they count fractured, desecrated, runes and implicits, so rune / implicit lines are added to the item's own sums. Live POST of the fixed robe query: 200, 766 comparable listings. Weighted Sum (explicit / fractured / desecrated only) stays as the fallback when a pseudo stat is missing; "too complex" is a retryable refusal. |
| 69 | Hybrid "Cold and Chaos Resistances" | Counts ×1 into the elemental total and ×1 into a new chaos total. |

Tests: V58-L-1 (the user's robe with live texts: sums 66 / 16 / 15, ES ≥ 459, nothing skipped, ≤ 10 filters, rune resistance counted), V53 / V58 updated, e2e PRICE 7 now checks the pseudo total against a mock that serves live-style texts.

## 5.8.3 — search like other price checkers (2026-12-21)

Studied: how open-source PoE 2 price checkers build trade queries; PoE2DB "Quality" (armour: 1% more Armour / Evasion / ES per quality). Code was read, not copied; the rules below are re-implemented.

| # | User request / finding | Change and evidence |
|---|---|---|
| 70 | Defence must be compared at +20% quality | `q20Factor`: value / (1 + q) × (1 + max(20, q)) for AR / EV / ES and physical DPS; corrupted items keep their quality. Live check: the site matched a listing with displayed ES 546 to "ES ≥ 550", i.e. it compares at 20%. Robe: 510 → 612 → ≥ 550. V58-Q-1. |
| 71 | Small Life on a defence hybrid is an add-on | In a multi-line mod with a defence / damage / accuracy line, the other lines are not searched (listed on the card). Robe: "+15 Life" of "Prior's" → no Life filter. V58-H-1, V58-L-1. |
| 72 | Totals must match the site's definitions | The site's pseudo totals: total Life includes 2 × Strength, total Mana 2 × Intelligence, both only when a real Life / Mana mod exists; elemental total counts all-res × 3 and "X and Chaos" × 1; per-attribute totals, a total under 30% of the largest dropped, all three equal → "total to all Attributes". V58-B-2, V58-A-1, V58-L-1 (ring: Life 60 + 2 × 32 = 124). |
| 73 | Fractured / desecrated mods on other items | Single filters use the explicit id first (the site matches fractured / desecrated / crafted mods by explicit ids); the fallback Weighted Sum uses explicit ids only. |

Live verification (2026-12-21, one search): robe query (elemental ≥ 59, chaos ≥ 14, ES@20 ≥ 550) → 1052 listings, cheapest 1–4 Chaos with comparable mods — the low price is the market, not a search error.


## 5.8.4 — Abyss pick hints (2026-12-21)

| # | User request / finding | Change and evidence |
|---|---|---|
| 74 | Abyss must say which mods to take, only for the side being crafted | `Engine.abyssPicks`: side from the Unrevealed mod, the planned Bone step, the Mark, or the open side(s); Desecrated pool of the base (exclusives included) limited by item level and the Bone's minimum mod level; groups already on the item excluded. Score = profile weight (+15 when the plan still needs the category); junk families and categories that are "replace" on the class → "skip". V58-AB-1, V58-AB-2. |
| 75 | Narrow or off-type mods looked as good as core ones | Conditional texts ("while", "if you", Channelling, Ready Stance, Buried Blades, Remnants, Recently) −30; elemental-only lines on a weapon that already has physical damage (build not elemental attack) −25; neither can be "best". "+% to all Elemental Resistances" is worth one resistance. V58-AB-3, V58-AB-4. |
| 76 | Hints visible where the player acts | Abyss card block "Що брати на Reveal" (best / also good / fallback / skip, ranges and tier, lord name for Amanamu / Kurgal / Ulaman); the Desecration, Abyss-replace and Reveal step texts name the top 3; the Well of Souls list is sorted by the same score with badges. V58-AB-5. No odds are shown: spawn weights are not published. |
| 77 | User: T3+ Spirit is always the best Desecrated pick and raises the price most; Spirit was rated 0 ("skip") | Value tiers from ConquestCapped "Abyss and Desecrated Modifier Tier List" (S skill levels / Spirit / max res; A "more" and "Extra" multipliers; B archetype limits, recoup / global defences; C utility; D attributes) layered over the profile weight; Spirit families found in the data: Body Armours / Amulets (+# to Spirit, T3 = 51 / 38), Sceptres (% Spirit), Staves (Amanamu). Spirit added to the Body Armour, Amulet and caster profiles (weight 70: an existing Spirit mod is core; plan targets unchanged). "Skip" = junk only, the rest of the off-target mods = "little use". V58-AB-6, V58-AB-7. |

## 6.0.0 — crafting for profit (2026-12-22)

| # | Finding | Change and evidence |
|---|---|---|
| 78 | A bad start item got the same full plan as a good one (10% speed boots → Exalted Orbs) | `Profit.invest`: grade A–D from tier quality, key mod of the class, junk. V60-I-1…4 |
| 79 | No stop rule after a random step | `Profit.checkpoint`: concrete hits (better half of tiers, step side, groups on the item excluded) and the action on a miss. V60-C-1…3 |
| 80 | Market prices did not affect the default plan | Mode `auto`: prices in route comparison; orb grade by (orb + measured item value) per good target tier; Omen search keeps side control first. V60-O-1 |
| 81 | Equal-price routes ignored the order of risk | `exposure`: money spent before random steps resolve. V60-E-2 |
| 82 | A weak filler stayed while targets were blocked | Quality `blocksTarget` → bench before Exalted. V60-Q-1 |
| 83 | Mods of unknown side were not counted as slots (7 of 6 planned) | `free()` limited by the total. V60-E-1 |
| 84 | No record of real results | Craft journal (local): cost per executed step, sale, profit, own hit rate. V60-L-1, PROFIT 1–3 |
| 85 | Paid mods outside a class profile were worth 0 (+2 Minion helmet, +2 Melee gloves, crit, Rarity) or were planned for removal | `TRADE_VALUE` for the upper half of tiers; quality KEEP. V61-V-1, V61-V-2, NEG-15 |
| 86 | A random step had no chance: "worth it or not" was a guess | `odds.js`: community weights, ranges where nothing is measured, null for caster prefixes. V61-O-1, V61-O-2, V61-C-1 |
| 87 | No link between a step's cost and what a hit must add | `Profit.payback`: cost ÷ chance against the most the plan can add. V61-P-1 |
| 88 | The grade added mods one by one | One-build bonus, attack + spell penalty, defence against the slot benchmark. V61-S-1, V61-D-1 |
| 89 | A weak item with one T1 was only "do not invest" | Fracturing alternative, 1 in N eligible mods. V61-F-1 |
| 90 | Hybrid lines were filed under their add-on (% Physical + Accuracy → accuracy, Spell Damage + Mana → mana) | `CATEGORY_ERRATA` hybrids. V61-H-1 |
| 91 | Well of Souls hits listed narrow conditional mods while a plain one existed | `checkpoint` skips conditional / off-type rows |
| 92 | Armour plans aimed at "Life, Life, Defence": Essence of the Body closed a Prefix with a middle-tier Life (user report) | The Essence takes a Suffix; three defence Prefixes on body armour / Energy Shield bases; hybrids with Life are filed as defence. V611-E-1, V611-T-1 |
| 93 | The loss from a Life Prefix was invisible | `Profit.defencePotential` from base values and tiers. V611-P-1 |
| 94 | A weak flat Life on Rare armour stayed while defence was missing | Quality `blocksTarget` for Life below the top quarter. V611-L-1 |
| 95 | Three planned defence slots could not be searched one by one | Market target uses the finished Armour / Evasion / Energy Shield. V611-M-1 |
| 96 | Final step: one rune, although body armours and two-handed weapons take two (user report); two equal runes were read as one | `RUNE_FINISH.limit`, `sockets()` splits merged rune lines. V62-S-1, V62-S-2, V53-RUNE-1/2 |
| 97 | Talismans and traps had no profile, so no plan | `WEAPON_CLASSES`; own profiles for foci and sceptres. V62-P-1 |
| 98 | Rings and gloves mixed mods of different buyers | `Quality.styleOf`, `profile.reject`. V62-B-1 |
| 99 | Essence chosen by weight only: a T3 resistance over a T1 Rarity, Life on belts | `essenceGain`: weight × tier of the roll − what random adds bring anyway. V62-E-1 |
| 100 | "+% to Maximum Resistance" counted as the resistance itself | Category `max_res`. V62-M-1 |
| 101 | "+1 Charm Slot" was valued at 90; a 1.0 trade table lists such belts at 1 Chaos | Removed from `TRADE_VALUE` |
| 102 | Guide claims were never checked against prices | `classvalue.js`: profile item vs the same item + mod, on the user's click; the result corrects the weights. V62-V-1…4, VALUE-CLASS 1–2 |
| 103 | Trade check: "×4.6 confirmed" for a middle Life on an Energy Shield chest would have made Life valuable again (user report 22 Dec) | Claims are ranked (`rel`), tied to the item kind and to the tested roll; Life / damage weights are never raised by it. V62-V-3 |
| 104 | "×10" of 0.1 Chaos counted as proof | `MIN_GAIN` → verdict "cheap", no effect. V62-V-3 |
| 105 | The check stopped at the first long limit and started over | Waits with a countdown, saves every claim, resumes. V62-V-5 |
| 106 | Attack Speed on gloves / quivers was searched as the weapon's local stat → 0 listings, also in the normal price check | `localFor`. V62-V-6 |
| 107 | Helmet Essence: Opulence by the guide, but the trade pays twice as much for a resistance | Weights re-tuned to the measured prices. V62-E-1 |
| 108 | Any user could start the trade check of all 27 types (several hundred requests) | Only with the owner key file; the app holds its SHA-256. `owner.go`, TestOwnerKey, VALUE-CLASS 3–4 |
| 109 | A comment swallowed the guard of `defencePotential` (profit.js): plans with a Life goal were compared too | Line restored |
| 110 | "Invest" (grade A) next to "Sell now" (market) for the same item | Measured prices win: `Profit.signal`. V70-G-1 |
| 111 | One-mod bases at the plan's default currency lose money at the measured prices | radar.js searches routes; two-mod bases with a buying limit. V70-R-4…7 |
| 112 | `--g18` was used but never defined | Removed; V70-C-1 compares the tokens of styles.css with palette.js |
| 113 | "What to craft today" ranked crafts by the most a base is worth, never by what it costs: boots with a limit of 8.6 Chaos were first while such bases sold for 90 (user report 22 Dec) | `Radar.settle`: a craft is recommended only with a known base price (trade search or rolling it on white bases). V701-B-1…4, TODAY 1–2 |
| 114 | Finished items were priced by one extra mod only, so strong combinations were undervalued | `combos` in classvalue.js, "Refine prices". V701-C-1, TODAY 5 |
