# PoE2 Crafting Lab 5.1.0 — UI, Hotkey, Settings: результаты тестов

Результаты взяты из прогонов 19.12.2026 (`tests/ui51.test.cjs`, `tests/e2e-settings.mjs` и всех прежних наборов). Ничего не дописано вручную.

## Браузер + настоящий локальный сервис (`tests/e2e-settings.mjs`)

Нажатие глобальной клавиши заменено тестовым хуком сервиса: `POST /api/test/hotkey` передаёт текст буфера так же, как это делает лаунчер после нажатия. Ctrl+Alt+K изображает комбинацию, занятую другой программой.

| Проверка | Итог |
|---|---|
| TEST 1: Market Valuation absent (no panel, dialog, buttons, nav entry) | PASS |
| TEST 2: hotkey press → the copied item is loaded and recognised | PASS |
| TEST 2: plan and progress built from it | PASS |
| TEST 2: empty clipboard → short message, item unchanged | PASS |
| TEST 2: clipboard text that is not an item → short message | PASS |
| TEST 3: new scan replaces the previous version (revision #2), mods + P/S + progress + plan together | PASS |
| TEST 3: rapid scans — the newest item stays current | PASS |
| Settings window opens from the header: current hotkey, status Active, three palettes, Save / Cancel / Reset | PASS |
| Hotkey: reserved combination rejected (Ctrl+C = game item copy) | PASS |
| Hotkey: a combination without Ctrl/Alt/Win is rejected | PASS |
| Hotkey: conflict with another program → Conflict message, previous key stays active | PASS |
| Hotkey changed in Settings: saved by the service and registered (Active) | PASS |
| Palette switched: Dark Blue applied through the shared CSS variables | PASS |
| TEST 2: after the change the scan still works | PASS |
| Cancel discards the preview (palette back to the saved one) | PASS |
| Manual Ctrl+V paste still replaces the item | PASS |
| TEST 5: after an app restart the hotkey and palette are kept | PASS |
| Settings live in settings.json in the data folder (survives app updates) | PASS |
| Hotkey with no window open: the next window opens with that item | PASS |
| Reset Settings → defaults (Ctrl+Shift+V, Workshop Green, Active) | PASS |
| TEST 4: layout wide (left rail + two columns), no horizontal scroll | PASS |
| TEST 4: layout 1000px (horizontal nav, two columns), no horizontal scroll | PASS |
| TEST 4: layout 700px (horizontal nav, stacked columns), no horizontal scroll | PASS |
| Tool opens in the work area (one at a time); «Крафт» returns to the item | PASS |
| TEST 6 / P4: reasons and engine notes hidden until «Чому?» / «Докладніше» | PASS |
| Header: version and database status | PASS |
| English: Settings translated, game names untranslated | PASS |
| No page errors | PASS |

## Статические проверки (`tests/ui51.test.cjs`)

| Проверка | Итог |
|---|---|
| Market Valuation removed: no module, no panel, no buttons, no tests, no build entry | PASS |
| All colours of the stylesheet come from shared design tokens (no hard-coded colours outside the token blocks) | PASS |
| Three palettes defined: Workshop Green (default :root), Dark Amber, Dark Blue — same token set | PASS |
| Contrast in workshop: text, secondary text, accent, statuses, inputs, warnings ≥ 4.5:1; control borders ≥ 1.5:1 | PASS |
| Contrast in amber: text, secondary text, accent, statuses, inputs, warnings ≥ 4.5:1; control borders ≥ 1.5:1 | PASS |
| Contrast in blue: text, secondary text, accent, statuses, inputs, warnings ≥ 4.5:1; control borders ≥ 1.5:1 | PASS |
| Layout breakpoints: sidebar rail turns horizontal at 1000px, columns stack at ≈700px | PASS |

## Регрессия (TEST 6)
- Node, встроенные данные: engine 50/50, v2 33/33, v3 24/24, v4 33/33, importer 21/21, methods 8/8, i18n 11/11, final 9/9, prices 7/7, dbupdate 8/8, tz47 3/3 (+1 SKIP), optimal 7/7, master 13/13 (+1 SKIP), ui51 7/7.
- Node, снимок RePoE: все наборы PASS (master 14/14).
- Браузер: e2e 42/42, e2e-crafted ALL PASSED, e2e-tools 52/52 (Abyss, Catalysts, Essences, Omens, What-If, Batch, Explorer), e2e-i18n 38/38, e2e-prices-db ALL PASSED (Currency Monitor, бюджет, обновление базы), e2e-settings 28/28.
- Go: 9/9 тестов сервиса (в том числе комбинации клавиш, settings.json, поток событий буфера). `GOOS=windows go vet` без замечаний.
- Проверка «reload» в e2e падала в 2 из 3 прогонов. В неудачных прогонах после перезагрузки страницы с `file://` в headless Chromium пропадала запись истории в localStorage. Код приложения её не удаляет. После паузы 1,5 с перед перезагрузкой — 4 из 4 прогонов PASS.

## Не запускалось
- Регистрация клавиши (`RegisterHotKey`), чтение буфера Windows (`CF_UNICODETEXT`) и вывод окна на передний план: код собран и проверен `go vet`, но на Windows не выполнялся. Чек-лист — `windows/WINDOWS-TEST.md`, пункты 17–23.
