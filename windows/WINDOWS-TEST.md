# PoE2 Crafting Lab 5.2.0 — Windows test report

## Done in the build environment (Linux, cross-compiled)
| Check | Result |
|---|---|
| Go 1.24 cross-compile windows/amd64, CGO off, `-H windowsgui` | built |
| `go vet` (GOOS=windows) | clean |
| PE header: AMD64, subsystem WINDOWS_GUI (no console window) | ok |
| Resources: ICON 16/24/32/48/64/128/256, GROUP_ICON, VERSIONINFO 5.7.0.0, MANIFEST (asInvoker, Win10/11, PerMonitorV2) | ok |
| Embedded page is byte-identical to `dist/poe2-crafting-lab.html` | ok |
| No API keys / passwords / tokens in exe or page | ok |
| Local service (`internal/service`): price proxy, ETag, intervals, stale copy, token + Host checks, DB staging/activate/rollback, hotkey combos, settings.json, clipboard events | `go test` 9/9 on Linux |
| Hotkey thread (RegisterHotKey), clipboard reader (CF_UNICODETEXT), window focus | compiled + `go vet` only — needs a Windows run (checklist 17–23) |
| Same service as `pcl-server` + mock poe.ninja / RePoE + Chromium: rates, league switch, outage, costs, budget, database update and rollback | e2e ALL PASSED |
| Code signing | **not signed** |

## NOT done here
The exes were **not run on Windows 10/11**: this environment has no Windows, no Wine and no VM.
Please run the checklist below on a clean Windows 10 and Windows 11 before you distribute them.

## Checklist for a clean Windows 10 / 11
1. Download both exes. SmartScreen: "More info" → "Run anyway" (expected, unsigned).
2. Setup.exe → "Yes": no admin prompt; Start menu + Desktop shortcuts appear.
3. Start from the shortcut: a separate window opens (Edge app window), no console window, no browser tabs.
4. Disconnect the internet, restart the app: it works (base-item pictures show short labels).
5. Paste an item, switch Українська / English, close, reopen: item history and language are kept.
6. Settings → Apps: "PoE2 Crafting Lab", version 5.2.0, publisher shown.
7. Run Setup.exe again (also with the app open): "Update from … to 5.2.0"; history is still there afterwards.
8. Uninstall → "No" (keep data): program folder and shortcuts gone, `%LOCALAPPDATA%\PoE2 Crafting Lab\profile` stays.
9. Install again: old history is back. Uninstall → "Yes" (delete data): `%LOCALAPPDATA%\PoE2 Crafting Lab` is gone.
10. Portable.exe from any folder: opens the app, installs nothing.
11. Explorer → exe → Properties → Details: name, version 5.7.0.0, description, build id.
12. With internet: header shows "1 Divine = … Chaos", league and time; Currency Monitor lists prices.
13. Turn the internet off and restart the app: the same rate is shown with STALE; crafting still works.
14. About → Game database update → "Check for update": "up to date" (or a new RePoE version to download and verify).
15. Close the window and wait 10 minutes: no "PoE2 Crafting Lab" process left in Task Manager.
16. In the game press Ctrl+C over an item, switch to the app, press "Paste from clipboard" (or Ctrl+Shift+V): Edge may ask once for clipboard permission; the item appears.
17. Hotkey (TEST 2): in the game Ctrl+C over an item, then Ctrl+Shift+V (game in front, app minimised): the app window comes up with the item recognised (toast "Item recognised · revision #n"), Plan and Craft Progress updated.
18. Copy plain text (e.g. in Notepad) and press the hotkey: "not a PoE 2 item" message, the item stays. Empty clipboard: "Clipboard is empty".
19. Settings → Assign → Ctrl+Alt+V → Save: status Active; the new key scans, the old one no longer does. Assign a key another program owns (e.g. one registered by a screenshot tool): status Conflict, the old key keeps working.
20. Close the app window, press the hotkey within 10 minutes: a window opens with the copied item.
21. Settings → Dark Amber → Save, close the app, start it again: palette and hotkey kept. Run Setup.exe over it (update): still kept.
22. In Task Manager: no elevated (administrator) process; the game keeps working with the hotkey registered.
23. Windows at 1000 px wide and at 700 px: tool bar turns horizontal, columns stack, no horizontal scroll.
24. 5.2.0: Display scaling 100 %, 125 % and 150 % (Settings → System → Display): the round "i" button and the gear are the same size and round; the "Крафт / Crafting" button's icon and label are on one line in Ukrainian and English.
25. 5.2.0: paste a Breach Ring with Life + resistances: the plan ends with an optional "Catalyst: …" step (40 % quality); a Belt gets no Catalyst step.
26. 5.2.0: paste a Rare two-hand mace with three Suffixes: Advanced → "Perfect Essences" lists Perfect Essence of Battle (+3), the at-risk Suffixes and Omen of Dextral Crystallisation.
27. 5.2.0: a Forgemark route says "Varric's Reforging Bench" (no "Forgemaster's Bench") in Ukrainian and English.

## 5.3.0 — price check on the live trade site (manual, Windows)

1. Start the EXE, choose the current league in the price chip.
2. Paste (Ctrl+C in game → hotkey) a finished Rare (all 6 slots used, plan shows only the "Final" socket step or nothing).
3. Expected: the TRADE PRICE card shows "≈ N Divine (M Chaos)", the number of listings, and "Open the search on the trade site" opens the same search in the browser.
4. Paste several finished items quickly: after GGG's limit the card says how many seconds to wait; no request is sent meanwhile.
5. Paste an unfinished item: no TRADE PRICE card.
6. 5.3.1: if the card says "Price unavailable", it now shows the trade site's own answer; the full answer is in `%LOCALAPPDATA%\PoE2 Crafting Lab\trade-last-error.json` (no personal data: the app sends no login or cookies).

## 5.4.0 — links and self-update (manual, Windows)

1. Click "Відкрити гайд" / "Відкрити пошук на трейді": the page opens in the default browser (not in the app window).
2. Install 5.4.0 with Setup.exe. Publish a test release v5.4.1 (Setup, Portable, latest.json signed by build.sh) on GitHub.
3. Start the app: within a few seconds the header shows "Оновити до 5.4.1". About → the same version with notes.
4. Click it: "Встановлюю версію 5.4.1…" → the window reloads; About shows v5.4.1; item history is still there.
5. Portable copy: the button opens the release page in the default browser instead.

## 5.6.0 — overlay, valuation, runes (manual, Windows)

1. Settings → "Показувати компактне вікно поверх гри" → Save. In the game (windowed / borderless): copy an item, press the hotkey → a small window appears top-right ABOVE the game, the game keeps keyboard focus. Drag it; next hotkey keeps the new place.
2. Header eye button opens the same compact window.
3. Unfinished Rare → Market Valuation → "Оцінити на ринку": three rows and a verdict; both "пошук" links open the trade site in the default browser.
4. Body armour / two-hand sword: the last plan step names a rune with its icon; switching "Білд" to "Атака, шкода стихіями" changes a weapon's rune to the element rune.
5. "Порада неправильна" → "Відкрити на GitHub" opens the issue form in the default browser with the item text filled.
6. After updating from 5.5.1 the "Що нового" window lists 5.6.0 once.

## 5.6.1 — goals instead of 6/6 (manual, Windows)

1. Paste a Rare that has its main mods and 4 useful mods (e.g. a sword with % phys, flat phys, +3 melee skills, attack speed; build "Атака, фіз. шкода"): status "ЦІЛІ ВИКОНАНО", no mandatory step, Trade Price appears with a "Вільні слоти" note.
2. Tick "Заповнювати всі слоти" under the item: the plan adds Exalted / Abyss steps up to 6/6 again; the tick survives a restart.
3. A goal-complete item with low rolls shows an optional "Divine Orb" step before the rune.
4. Market Valuation on an unfinished Rare → "Як рахується" lists the searched mods ("будь-який із …").

## 5.6.2 — bench for junk, value gate (manual, Windows)

1. Belt / helmet / ring with an attribute Suffix (e.g. +19 to Strength) and a missing resistance: the plan starts with "Greater Forgemark замість «+19 to Strength»" → "REFORGING AT VARRIC'S REFORGING BENCH"; no Whittling.
2. A full item priced under 15 Divine: no Divine Orb step. Priced ≥ 15 Divine with low rolls: after the price appears, the plan gains the optional "Divine Orb" step.
3. Tick "Зупинятися на цілях білда": the 5.6.1 goal stop; unticked (default): the plan goes to 6/6.

## 5.7.0 — market check of a replacement (manual, Windows, live trade)

1. Belt / ring / armour with a strong attribute Suffix (T1–T2, e.g. +32 to Strength) and a missing resistance: the card "Перевірка заміни" appears by itself and fills within ~10 s (≤ 5 searches). Check the three "пошук" links open matching searches.
2. The verdict matches the plan: "Замінити" → Forgemark + Reforging on that mod; "Залишити" → the mod shows "Ринок: …" and is not removed.
3. Paste the same item again → the card appears at once (no new searches).
4. A junk mod (reduced Attribute Requirements, Stun Threshold, Light Radius) goes to the bench without the card.

## 5.8.0 — Weighted Sum price search, mini overlay, tutorial (manual, Windows, live trade)

1. Paste a finished Rare with three resistances (e.g. belt 40 / 35 / 25). Price card → "Що шукали на трейді" shows "Σ опорів стихіям ≥ 90 (у вас 100)"; "Відкрити пошук на трейді" opens a search with one "Weighted Sum" group. If the card says "Price unavailable" for every item, note the tooltip text — the site may name the group type differently (#60).
2. Compare 5–10 of your own items with what you see on the trade site: the estimate should now follow the total, not the split of resistances.
3. Body armour with high Armour / ES and a weapon: the search contains the item's Armour / ES or DPS filter.
4. An item with Life Regeneration or Mana Regeneration: REPLACE, Forgemark + Reforging in every route, also when nothing else is missing.
5. Settings → tick "Міні-оверлей". Copy an item in the game and press the hotkey: a small window appears top-right over the game, the game keeps the keyboard. Paste another item in the main window: the overlay updates. Drag it elsewhere, press ✕, then the hotkey again: it comes back in the new place. Untick → no overlay.
6. Menu → "Навчання": the tour goes through the cards, Esc closes it.

## 5.8.1 — profit guides, Perfect Essence of Sorcery (manual)

1. Menu → «Найкращі гайди» → category «Прибуткові крафти»: 9 cards, each with «Економіка (за джерелом)», «Що з цього вміє застосунок» and «Покроковий крафт»; «Відкрити» opens the source page.
2. Paste a Magic wand with cast speed: the Optimal plan contains «Omen of Sinistral Crystallisation + Perfect Essence of Sorcery»; in game check that the Essence really removes the Prefix and adds +2.
3. If you craft a staff: after Perfect Essence of Sorcery hold Alt and note whether the +3 is a Prefix or a Suffix (open question #66).

## 5.8.2 — trade sums (manual, live trade)

1. Paste the Vile Robe from the report (or any armour with 2–3 resistances). "Що шукали на трейді" lists "Σ опорів стихіям ≥ …", chaos and life next to Energy Shield; "Відкрити пошук на трейді" shows the pseudo "total" filters on the site.
2. A ring / belt with resistances and attributes: sums for resistances, attributes and life, nothing under "Не знайдено серед статів трейду".

## 5.8.3 — quality and hybrids (manual, live trade)

1. Armour without 20% quality: "Що шукали" shows "Енергощит (при 20% якості) ≥ …" with "зараз … при …%".
2. An armour with "% ES + Life" hybrid: the Life part is listed under "Додатки гібридних модів…" and is not in the search.


## 5.8.4 — Abyss pick hints (manual)

1. Paste a Rare with free slots on both sides and open "Abyss Crafting": "Що брати на Reveal" shows two columns (Prefix / Suffix) and names the Necromancy Omen for each side.
2. Paste the same item with "Unrevealed Desecrated Suffix": the hints and the Well of Souls list show Suffix mods only; the top row is marked "Найкращий вибір", regeneration is "Не брати".
3. In the plan, the Reveal step names the three best mods for that side.
4. A Vile Robe with an open Prefix: "+57–61 to Spirit" is the first pick, tagged "піднімає ціну · брати при T1–T3 (≥ 51)". A robe that already has Spirit: the mod is core, the plan never removes it.

## 6.0.0 — crafting for profit (manual)

1. Paste weak Rare boots (10% speed): grade D, "Не вкладайтеся". Paste boots with 35% speed and a T1 resistance: A/B, profit and spending cap appear by themselves.
2. A random step shows "Влучання / Повз" with concrete values.
3. Do one step in game, paste the item again, open "Журнал крафтів": the cost is there. Enter a sale price: profit is shown. Restart the app: the journal is kept.
4. Overlay: grade and hits are visible.

## 6.1.0 — sharper assessment (manual)

1. Paste a helmet with "+2 to Level of all Minion Skills": the mod is KEEP, grade A or B, the plan does not mark it.
2. A random step shows "≈ N%" and, when prices and the item value are known, what a hit must add for the step to pay.
3. A step whose required gain is above the whole possible gain of the plan is marked "Не окупається".
4. Weak Rare boots with one T1 and three weak mods: the verdict mentions a Fracturing Orb, 1 in 4.

## 6.1.1 — armour: defence first (manual)

1. Paste a Magic Vile Robe with "increased Energy Shield" and a resistance: the Magic → Rare step is a resistance Essence, the verdict shows the defence ceiling with and without a Life Prefix.
2. Paste the same robe as Rare with "+130 to maximum Life": Life is marked REPLACE and goes to Varric's bench.
3. Market Valuation of that robe: "Как считается" lists the finished Energy Shield, the trade link has an Energy Shield minimum.
4. A belt still gets Essence of the Body.

## 6.2.0 — what sells, sockets (manual)

1. Paste a body armour without sockets: the last step is "2 × Artificer's Orb + 2 × Greater Iron Rune". With "Sockets: S S" and one line "36% increased … (rune)" there is no rune step.
2. Open "Що цінується" → "Нагрудник · Energy Shield" → "Перевірити на трейді". The table shows prices with and without each mod. If the site limits requests, the note counts the seconds and the run goes on.
3. "Перевірити всі види" can be stopped; finished types stay. "Скопіювати звіт" puts plain text on the clipboard.
4. After the check paste a helmet: if Rarity is "не підтверджено", the Essence is a resistance, not Opulence.
5. Paste a Magic talisman and a Magic trap: both get a plan.

## 6.2.1 — the check compares mods with each other (manual)

1. "Що цінується" → "Продовжити: лишилося видів N": finished types from 6.2.0 stay, types with a new mod ("+25% захисту") or a new base are checked. Stop it in the middle and start again — it goes on from the same mod.
2. When the site asks to wait, the note counts down and the check continues by itself.
3. "Рукавиці · атака": Attack Speed has listings (6.2.0 always found 0).
4. Paste a Magic Energy Shield helmet with one resistance: the Essence is a missing resistance, not Opulence.
5. Paste a body armour with "+130 to maximum Life" after the check: Life is still REPLACE. "+240 to maximum Life" on Evasion is KEEP.

## 6.2.2 — check of all types: owner only (manual)

1. Without `owner.key` in `%LOCALAPPDATA%\PoE2 Crafting Lab`: "Що цінується" has no "Перевірити всі види"; the button inside one type works.
2. Copy `owner.key` there and reopen the app: "Перевірити всі види" / "Продовжити" is back. Earlier results are kept.

## 7.0.0 — what to craft today, start screen, own colours (manual, live trade)

1. Start without an item (or "Огляд"): week profit, unfinished crafts, best crafts, price moves.
2. "Що крафтити сьогодні" → "Маршрут": steps and chances. "Знайти базу" opens the default browser: Magic, item level 82, the mods, a price limit in Chaos. If the trade site shows an error about the search, send the address.
3. Buy the base, copy it, paste it: the card "Маршрут із рейтингу" names the next step and moves on after every paste.
4. "Що цінується" → one type → check: the report has a new line "Магічна база: … Chaos"; the ranking then shows the profit per try instead of the limit.
5. Item card: every mod says "робить ціну" / "нейтральний" / "сміття"; the bar sums them up.
6. Overlay: Крафтити (green), Продати (orange), Кинути (red). After the market valuation in the main window the word can change.
7. Settings → "Свої кольори": move R, G, B — the app repaints at once; Save; restart — the colours stay, the overlay has them too. Cancel brings the old colours back.

## 7.0.1 — real base prices in the ranking (manual, live trade)

1. Open "Що крафтити сьогодні": a blue line shows which base is being checked; "Зупинити" stops it. Prices are kept for 12 hours.
2. Boots with 35% MS and a T1 resistance: if the trade asks about 90 Chaos, the craft is under "Зараз невигідно" with that price.
3. "Докладно": buy / make it yourself / the limit. "Пошук" opens the measured search; the price there must match.
4. "Уточнити ціни": new prices of strong finished items; the profit is recalculated.

## 7.0.2 — Varric's bench last (manual)

1. Paste a Rare item with 3–5 mods and one junk mod (e.g. an attribute). The plan fills the open slots first; the Forgemark and the Reforging are the last paid steps.
2. After a miss, paste the item again: while a slot is open the plan goes on filling; at 6/6 it marks every unwanted mod before one Reforging.
3. Open "Varric's Reforging Bench" with an unfinished item: the card says that it is too early and how many slots are open.

## 7.0.3 — trade searches on a click (manual)

1. Paste a finished Rare item: "Trade Price" shows a button, no search starts by itself. The button gives the price.
2. "Що крафтити сьогодні": the ranking opens without searches; "Перевірити ціни баз на трейді" starts them, "Зупинити" stops them.
3. Settings → the trade check box on → Save: the next finished item is priced by itself. The choice survives a restart.
4. A good unfinished item without a known price: no Perfect Exalted in the first step; the reason is in the step details.

## 7.1.0 — Catalysts on rings and amulets, reworked tabs (manual)

1. Paste a Rare ring with 2–3 good mods. Without a price the plan uses a plain Exalted Orb and names the Catalyst option with the item price it needs.
2. Type a price above the plan ("Ціна предмета зараз"): from that price the first step becomes "Спрямований Exalted" with 20 Catalysts and an Omen of Catalysing Exaltation.
3. Paste a Magic ring with a price: no Catalyst before the item is Rare (7.1.1); the steered step says "at most 20".
4. Paste the ring after the Catalysts: the quality is taken into account, the price is carried over with a note.
5. Tabs: the mod database opens on the class of the item, guides and "What sells" show its class first, the ranking shows the last result at once.

## 7.2.0 — the new interface (manual)

1. Start after the update: the new interface is on. Paste an item: the plan is a chain of sockets, one step card below it. A click on a socket (or the arrow keys) shows that step.
2. The item card: Prefix and Suffix apart, open slots name the wanted mod. The panel under the plan switches between Market, Target, Abyss, Bench, Simulators and Data.
3. Settings → Interface → Classic: the preview is immediate, closing without saving returns the new one. Save and restart the app: the classic look stays.
4. The overlay looks as before in both cases. Colour palettes work in both.
5. Item key (in the game, windowed or borderless): point at an item, press Alt+G — the app window comes forward with this item and its tiers. Point at nothing, press Alt+G — "The game copied nothing", the previous item stays.
6. Do it with Alt still held, and with Alt released at once. After it no key must be stuck: move, open the inventory, type in the chat.
7. Settings → "Copy the item for me" off: Alt+G in the game sends nothing, Ctrl+C and then Alt+G shows the item.
8. In the app window: Ctrl+V with the focus anywhere, also on the "Currency prices" page; the "Paste" button works without a permission question.
9. An update from 7.1.1 with the default key: the key becomes Alt+G; with a key of your own: it stays.

## 7.2.1 — "press Alt+G" at the start (manual)

1. First start and the first start after an update: a small window in the middle, the page behind it is dimmed. Press the key on an item in the game: "It works!", the window closes by itself, the plan is there. "What's new" comes after it.
2. It closes with the button, the cross, Esc and a click beside it, and does not come back until the next update.

## 7.3.0 — market search (needs a Windows run with the live trade site)
1. A finished Rare → "Check the price": a price, a trust label and "Similar items" with likeness in percent. No likeness column = the trade site changed its item format; the price still works.
2. "Open the search on the trade site" shows the same conditions; category (not the base) is set.
3. An item with few copies: the card says that it searches wider, at most 3 searches.
4. "Adjust the search": untick a mod, change a minimum, search; "Back to automatic" returns.
5. A Unique and an unfinished Rare have the button too.
6. If the trade site refuses a filter, `%LOCALAPPDATA%\PoE2 Crafting Lab\trade-last-error.json` holds its answer.

## 7.2.2 — English first (manual)

1. A clean profile (rename %LOCALAPPDATA%\\PoE2 Crafting Lab): the first start is in English on any Windows language. Switch to Ukrainian at the top right, restart: it stays.
2. An update from 7.2.1 used in Ukrainian: it stays Ukrainian.

## 7.4.0 — winter look
1. December or January, first start after the update: snow on buttons and panels, lights under the header, a forest at the bottom. Nothing moves.
2. Settings → Interface → clear “Winter look” → Save, restart the app: no snow. Tick it again: the snow is back.
3. The overlay window has no snow.
