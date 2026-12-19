# Test results — PoE2 Crafting Lab 5.2.0 (Master Spec v3.3)

All suites below were actually executed on 2026-12-19 in this build environment (Linux, Node 22, headless Chromium via Playwright, Go). Windows-only behaviour (RegisterHotKey, clipboard, installer, SmartScreen) is covered by the manual checklist in `windows/WINDOWS-TEST.md`; it was **not** executed on a real Windows machine here.

## Unit / integration (Node) and Go

```
### npm test (built-in data)
50/50 unit tests passed
33/33 v2 tests passed
24/24 v3 tests passed
33/33 v4 tests passed
PASS Failure: missing required file → FAILED, nothing published, previous snapshot stays active
21/21 importer tests passed
8/8 method-registry tests passed
11/11 i18n & guides tests passed
9/9 final-TZ tests passed
7/7 prices & budget tests passed
8/8 database-update tests passed
3/3 TZ 4.7 tests passed (1 skipped without imported data)
7/7 Optimal Craft tests passed
13/13 master regression tests passed (1 skipped without imported data)
31/31 v3.3 tests passed (6 skipped without imported data)
7/7 UI / settings static tests passed
### npm run test:real-data (imported snapshot)
50/50 unit tests passed
33/33 v2 tests passed
24/24 v3 tests passed
33/33 v4 tests passed
8/8 method-registry tests passed
11/11 i18n & guides tests passed
9/9 final-TZ tests passed
7/7 prices & budget tests passed
4/4 TZ 4.7 tests passed
7/7 Optimal Craft tests passed
14/14 master regression tests passed
37/37 v3.3 tests passed
7/7 UI / settings static tests passed
### Go
--- PASS: TestComboParseValidate (0.00s)
--- PASS: TestSettingsHotkeyConflictKeepsPreviousAndPersists (0.00s)
--- PASS: TestClipEventsStreamAndPending (0.00s)
--- PASS: TestPriceProxyCachesAndRevalidates (0.00s)
--- PASS: TestOverviewIntervalAndMaxAge (0.00s)
--- PASS: TestStaleWhenUpstreamDownAndUnavailableWithoutCache (0.00s)
--- PASS: TestSecurityTokenAndHost (0.00s)
--- PASS: TestDatabaseStageActivateRollback (0.00s)
--- PASS: TestRepoeMeta (0.00s)
ok  	pcl-win/internal/service	(cached)
```

"skipped without imported data" = tests that need the RePoE snapshot; they run (and pass) in the `test:real-data` pass.

## Browser end-to-end (headless Chromium, built single-file app; settings / prices-db against the real local Go service)

```
### e2e
42/42 e2e checks passed
### e2e-crafted
ALL PASSED
### e2e-tools
52/52 v4 e2e checks passed
### e2e-i18n
38/38 i18n e2e checks passed
### e2e-prices-db
ALL PASSED (prices & database e2e)
### e2e-settings
28/28 settings / hotkey / layout e2e checks passed
### e2e-ui-buttons
74/74 UI button checks passed
```

`e2e-crafted` and `e2e-prices-db` print one line per check and "ALL PASSED" at the end.

## New in 5.2.0

- `tests/v33.test.cjs` — 37 checks: parser cases A/B, base type ≠ display name, ADDED/REMOVED/CHANGED/PRESERVED, late-run protection, revision + data-version cache key, bench naming BENCH-1…4 (incl. every dictionary entry), Perfect Essence of Battle PEOB-1…6, Catalyst tests 23–37, Omen side simulation, negative recipes NEG-05/06/07/11/12/14, knowledge-base integrity, acquisition matrix, validator classes, deterministic seeds.
- `tests/e2e-ui-buttons.mjs` — 66 button checks (uk/en × 100/125/150 %) + 8 plan-UI checks. The same test against the 5.1.0 build: 48/66 (18 failures: info button not round/square, no "i" glyph, house glyph outside its box).
- `tests/e2e.mjs` — page now served over http://127.0.0.1 (the desktop app's transport); 4 consecutive runs 42/42.

## Known flakiness

None observed in this run. The former reload flake was a `file://` localStorage artefact of headless Chromium (see `reports/AUDIT.md`, #11).
