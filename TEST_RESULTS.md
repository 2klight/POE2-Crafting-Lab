# PoE2 Crafting Lab 4.9.0 — Master TZ v2: результаты тестов

Таблица собрана из запуска `tests/master.test.cjs` 19.12.2026. Ни один результат не вписан вручную.

| Проверка | Встроенные данные | Снимок RePoE 2026-12-18 |
|---|---|---|
| 1. Omen of Whittling: lowest modifier level (not lowest tier); ties listed; Chaos adds a random mod; target not promised | PASS | PASS |
| 2. Greater Exaltation, target Life Prefix + Lightning Suffix: branches, side blocking, no guarantee | PASS | PASS |
| 3. Omen optimizer: Greater alone / Greater + Dextral / Greater + Sinistral / separate operations; no useless Omen | PASS | PASS |
| 4. Essence optimizer compares every applicable Essence, including Opulence (no automatic Resistance) | PASS | PASS |
| 5. Catalysts: 26 entries, classes, modifier tags, quality replacement, Catalysing Exaltation unknown coefficient | PASS | PASS |
| 6. Forgemark / Abyss: the chosen unwanted mod gets the marker; the Fractured / revealed result stays random | PASS | PASS |
| 7. Market: craft 20 Chaos vs comparable ready item ~5 Chaos → NOT PROFITABLE / cheaper to buy | PASS | PASS |
| 8. Market data missing → MARKET DATA MISSING, no invented value | PASS | PASS |
| 9. Item update: Crafted Suffix paste refreshes Current Item, mods, Progress and Plan | PASS | PASS |
| 10. Greater / Perfect never drop the target mod from the pool; only on a good item; reason recorded | PASS | PASS |
| 11. Every item class: plan within its own capacity, or blocked with a reason | SKIP | PASS |
| 12. Random failure: the new plan is built from the actual item, not the old recipe | PASS | PASS |
| Decision Trace: actions with passed/failed preconditions, routes, criteria, branches, probability status, costs | PASS | PASS |
| In-app self-test passes | PASS | PASS |

Остальные наборы (запущены): engine 50/50, v2 33/33, v3 24/24, v4 33/33, importer 21/21, methods 8/8, i18n 11/11, final 9/9, prices 7/7, dbupdate 8/8, tz47 3/3 (+1 SKIP без снимка; 4/4 на снимке), optimal 7/7.
Браузер (Chromium, headless): e2e 42/42, e2e-crafted ALL PASSED, e2e-tools 52/52, e2e-i18n 38/38, e2e-prices-db ALL PASSED. Go: тесты сервиса PASS, `GOOS=windows go vet` без ошибок.
Не запускалось: EXE на настоящей Windows (чек-лист — windows/WINDOWS-TEST.md).
