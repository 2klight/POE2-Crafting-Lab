// End-to-end check of the built app in headless Chromium (real paste events, Worker, localStorage).
// Usage: node tests/e2e.mjs [path-to-html]
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join, resolve } from 'node:path';
import { mkdirSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';

const require = createRequire(import.meta.url);
let playwright;
try { playwright = require('playwright'); } catch { playwright = require('/opt/npm-tools/node_modules/playwright'); }
const here = dirname(fileURLToPath(import.meta.url));
const file = resolve(process.argv[2] || join(here, '..', 'dist', 'poe2-crafting-lab.html'));
const shots = join(here, '..', 'test-results'); mkdirSync(shots, { recursive: true });

const results = []; let failed = 0;
const check = (name, ok, detail = '') => { results.push({ name, ok, detail }); if (!ok) failed++; console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail ? ' — ' + detail : '')); };

const MAGIC = "Item Class: Boots\nRarity: Magic\nCheetah's Faithful Leggings of the Ice\n\nArmour: 134\nEnergy Shield: 37\n\nItem Level: 81\n\n{ Prefix Modifier \"Cheetah's\" (Tier: 2) — Speed }\n30% increased Movement Speed\n\n{ Suffix Modifier \"of the Ice\" (Tier: 2) — Elemental, Cold, Resistance }\n+37(36-40)% to Cold Resistance";
const RARE3 = "Item Class: Boots\nRarity: Rare\nKraken Track\nFaithful Leggings\n--------\nItem Level: 81\n--------\n{ Prefix Modifier \"Cheetah's\" (Tier: 2) — Speed }\n30% increased Movement Speed\n{ Suffix Modifier \"of the Ice\" (Tier: 2) — Elemental, Cold, Resistance }\n+37(36-40)% to Cold Resistance\n{ Prefix Modifier \"Athlete's\" (Tier: 5) — Life }\n+125(115-129) to maximum Life";
const RARE_PLANNED = "Item Class: Boots\nRarity: Rare\nKraken Track\nFaithful Leggings\n--------\nItem Level: 81\n--------\n{ Prefix Modifier \"Cheetah's\" (Tier: 2) — Speed }\n30% increased Movement Speed\n{ Suffix Modifier \"of the Ice\" (Tier: 2) — Elemental, Cold, Resistance }\n+37(36-40)% to Cold Resistance\n{ Suffix Modifier \"of the Volcano\" (Tier: 3) — Elemental, Fire, Resistance }\n+33(31-35)% to Fire Resistance"; // 6.1.1: the planned Essence on armour is a resistance
const UNREV = RARE3 + "\nUnrevealed Desecrated Suffix (desecrated)";
const UNEXPECTED = "Item Class: Boots\nRarity: Rare\nKraken Track\nFaithful Leggings\n--------\nItem Level: 81\n--------\n30% increased Movement Speed\n+37% to Cold Resistance\n+33% to Fire Resistance\n+95 to maximum Mana\n+14 to Strength";

const browser = await playwright.chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1400, height: 1000 } });
const page = await ctx.newPage();
// this suite reads the classic layout; the new one has its own suite, e2e-skin.mjs
await page.addInitScript(() => { try { if (!localStorage.getItem('pcl-lang')) localStorage.setItem('pcl-lang', 'uk'); localStorage.setItem('pcl-key-check', '99.0.0'); if (!localStorage.getItem('pcl-settings-v1')) localStorage.setItem('pcl-settings-v1', '{"ui":"old"}'); } catch (e) { /* ignore */ } });
const consoleErrors = [], pageErrors = [], netFailures = [];
page.on('console', m => { if (m.type() === 'error') consoleErrors.push(m.text()); });
page.on('pageerror', e => pageErrors.push(e.message));
page.on('requestfailed', r => netFailures.push(r.url()));
// Served over http://127.0.0.1 like the desktop app (its local service). On file:// headless Chromium sometimes drops
// localStorage written just before a reload — a browser-harness artefact, not app behaviour.
const html = readFileSync(file);
const server = createServer((req, res) => { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end(html); });
await new Promise(r => server.listen(0, '127.0.0.1', r));
await page.goto(process.env.PCL_FILE_URL ? pathToFileURL(file).href : 'http://127.0.0.1:' + server.address().port + '/');
await page.evaluate(() => localStorage.clear());
await page.reload(); await page.waitForFunction(() => /#1\b/.test((document.querySelector('#revline') || {}).textContent || ''), null, { timeout: 8000 }).catch(() => {}); await page.waitForTimeout(500);

// Real clipboard paste event (what a player does with Ctrl+V)
const paste = text => page.evaluate(t => { const ta = document.querySelector('#raw'); ta.focus(); const dt = new DataTransfer(); dt.setData('text/plain', t); ta.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })); }, text);
const txt = sel => page.textContent(sel);
const pendingSteps = () => page.$$eval('#timeline .step:not(.done)', els => els.map(e => e.textContent));

// 1. First paste
await paste(MAGIC);
check('paste event triggers analysis immediately', /Current item\s*2\/6/i.test(await txt('#progress')));
check('revision #1 shown', /Вставка #1/.test(await txt('#revline')));
check('Craft Progress: DESECRATED NO', /DesecratedNO/i.test((await txt('#progress')).replace(/\s+/g, '')));
check('next step shown', /Наступний крок/.test(await txt('#nextAction')));
let steps = await pendingSteps();
// Final TZ: Optimal uses ordinary currency (Essence, Greater Exaltation, Exalted); Abyss is not an automatic step there.
// Optimal Craft TZ: Optimal compares complete routes; Abyss may be chosen (free slot only, with the decision shown); Forgemark never automatic.
check('plan: Essence first, Greater Exaltation, Abyss only as a compared route, no Forgemark', /Essence/.test(steps[0]) && steps.some(s => /Omen of Greater Exaltation/.test(s)) && !steps.some(s => /Forgemark/.test(s)) && (!steps.some(s => /Preserved Rib/.test(s)) || /Abyss використано/.test(await txt('#totals'))), steps.map(s => s.slice(0, 50)).join(' | '));
check('random steps carry a «Випадково» badge and a warning before use', (await page.$$('#timeline .step.random .badge.rnd')).length >= 1 && (await page.$$('#timeline .step.random .stepshort.rnd')).length >= 1 && /⚠/.test(await txt('#timeline')));
check('plan cards are compact: details closed by default', await page.$$eval('#timeline .step:not(.done)', els => els.every(e => e.querySelector('details.stepmore') && !e.querySelector('details.stepmore').open && !e.querySelector('.stepgrid').checkVisibility())));
check('plan has no Divine Orb', !steps.some(s => /Divine Orb/.test(s)));
await page.$eval('#abyssCard', e => { e.open = true; });
check('Abyss Crafting card with Rib icons/compatibility', await page.isVisible('#abyssCard') && /Preserved Rib/.test(await txt('#abyss')) && /максимум Item Level 64/.test(await txt('#abyss')));
check('every step card has an icon slot (img or text badge, no emoji)', await page.$$eval('#timeline .step .icon', els => els.length > 0 && els.every(e => e.querySelector('img,.fallback'))));
await page.screenshot({ path: join(shots, 'v2-01-magic.png'), fullPage: true });

// 2. TEST 1 — re-paste after the craft: everything must move to the new revision
await paste(RARE_PLANNED);
check('TEST1: revision #2 is current', /Вставка #2/.test(await txt('#revline')));
check('TEST1: progress 3/6 from the NEW item', /Current item\s*3\/6/i.test(await txt('#progress')));
check('TEST1: item card shows the new Fire Resistance', /Fire Resistance/.test(await txt('#itemCard')) && /Rare/.test(await txt('#itemCard')));
check('TEST1: banner says step executed as planned', /як заплановано/.test(await txt('#banner')), (await txt('#banner')).slice(0, 80));
steps = await pendingSteps();
check('TEST1: old Essence step is no longer pending; new first step = Greater Exaltation (two open slots)', !steps.some(s => /Magic → Rare/.test(s)) && /Omen of Greater Exaltation/.test(steps[0]), steps[0] && steps[0].slice(0, 80));
check('TEST1: completed step listed as done', (await page.$$('#timeline .step.done')).length === 1);
check('TEST1: history keeps both revisions', (await page.$$('#history .histrow')).length === 2);
await page.screenshot({ path: join(shots, 'v2-02-repaste.png'), fullPage: true });

// 3. Identical paste → no false change
await paste(RARE_PLANNED);
check('identical paste: still paste #2, "the item has not changed"', /Вставка #2/.test(await txt('#revline')) && /Предмет не змінився/.test(await txt("#banner")));
await page.click('#update');
check('UPDATE with same text: re-check, no new revision', /Вставка #2/.test(await txt('#revline')) && (await page.$$('#history .histrow')).length === 2);

// 4. Abyss: unrevealed after the Rib
await paste(UNREV);
check('unrevealed: DESECRATED YES · UNREVEALED', /UNREVEALED/.test(await txt('#progress')));
check('NEXT ACTION: REVEAL AT THE WELL OF SOULS', /REVEAL AT THE WELL OF SOULS/.test(await txt('#nextAction')));
check('Reveal not shown as completed', !(await page.$$eval('#timeline .step.done', els => els.map(e => e.textContent))).some(t => /REVEAL/.test(t)));
check('Abyss card: Well of Souls stage active with real candidates', /REVEAL AT THE WELL OF SOULS · Suffix/.test(await txt('#abyss')) && (await page.$$('.wellpick')).length >= 10);
const picks = await page.$$('.wellpick');
await picks[5].check(); await picks[0].check(); await picks[9].check();
check('Well: recommends best of the 3 options the player sees (a resistance the item lacks)', /Оберіть: (Fire|Lightning) Resistance/.test(await txt('#wellRec')), await txt('#wellRec'));
await page.click('#wellSim');
check('emulator reveal shows 3 options', (await page.$$('.revopt')).length === 3);
await page.click('.revopt');
check('emulator: chosen option lands on the virtual item as desecrated', /Reveal: обрано/.test(await txt('#emu')) && (await page.$$('#emu .modrow.desec')).length === 1);
await page.screenshot({ path: join(shots, 'v2-03-abyss.png'), fullPage: true });

// 5. Emulator undo / redo / op
await page.click('#emuUndo');
check('emulator Undo restores unrevealed state', /UNREVEALED/.test(await txt('#emu')));
await page.click('#emuRedo');
await page.click('#emuReset');
await page.selectOption('#emuOp', 'vaal'); await page.click('#emuApply');
check('emulator: unsupported op reports No handler', /No handler/.test(await txt('#emu')));

// 6. TEST 2 — unexpected result
await paste(UNEXPECTED);
check('TEST2: unexpected → old recipe cancelled', /відрізняється від очікуваного/.test(await txt('#banner')), (await txt('#banner')).slice(0, 90));
check('TEST2: progress reflects new item 5/6', /Current item\s*5\/6/i.test(await txt('#progress')));

// 7. Calculator in Worker
await paste(RARE3);
await page.click('#calcCard summary');
await page.click('#calcRun');
await page.waitForSelector('#calcOut .rk', { timeout: 20000 });
const calcOut = await txt('#calcOut');
check('calculator: Unknown game probability + labelled Simulation Estimate', /Unknown/.test(calcOut) && /SIMULATION ESTIMATE/.test(calcOut));
check('calculator: all progress phases completed', (await page.$$('#calcProg span.on')).length === 6);

// 8. Simulator in Worker
await page.click('#simCard summary');
await page.fill('#simRuns', '300');
await page.click('#simRun');
await page.waitForSelector('#simOut .rk', { timeout: 60000 });
const simOut = await txt('#simOut');
check('simulator: statistics with runs/successes/avg actions', /з 300 запусків/.test(simOut) && /СЕРЕДНЄ ДІЙ/.test(simOut));
check('simulator ran in a Worker', /\(Worker\)/.test(await txt('#simProg')));

// 9. Stale protection: a new paste while a simulation runs must win
await page.fill('#simRuns', '200000');
await page.click('#simRun');
await paste(MAGIC);
await page.waitForTimeout(1500);
check('stale simulation discarded after new paste', !(await page.$('#simOut .rk')) && /Вставка #\d/.test(await txt('#revline')) && /Current item\s*2\/6/i.test(await txt('#progress')));

// 10. History: open an older revision; reload restores state
const before = await txt('#revline');
await page.click('#historyCard summary');
const openBtns = await page.$$('#history button[data-act="open"]');
await openBtns[openBtns.length - 1].click();
check('history: open oldest revision → it becomes current', /Вставка #1/.test(await txt('#revline')), before);
const storedBefore = await page.evaluate(() => (localStorage.getItem('poe2-crafting-lab-revisions-v4') || '').length); /* reading the store first makes headless Chromium commit file:// localStorage before the reload */
await page.waitForTimeout(1500); await page.reload(); await page.waitForFunction(() => /#1\b/.test((document.querySelector('#revline') || {}).textContent || ''), null, { timeout: 8000 }).catch(() => {}); await page.waitForTimeout(500);
check('reload: current revision and history restored', /Вставка #1/.test(await txt('#revline')) && (await page.$$('#history .histrow')).length >= 4, (await txt('#revline')) + ' rows=' + (await page.$$('#history .histrow')).length);

// 11. Patch compare + corrupted + mobile
await page.click('#techCard summary'); await page.click('#pRun');
check('patch comparison lists changed essence values', /essence-body-greater:Boots/.test(await txt('#pOut')));
await page.selectOption('#example', 'boots-corrupted', { force: true });
check('corrupted: no plan', /Corrupted/.test(await txt('#timeline')) && (await page.$$('#timeline .step')).length === 0);
await page.setViewportSize({ width: 390, height: 900 });
await page.selectOption('#example', 'boots-magic', { force: true });
const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
check('mobile: no horizontal overflow', overflow <= 1, 'overflow ' + overflow + 'px');
await page.screenshot({ path: join(shots, 'v2-04-mobile.png') });

check('no uncaught page errors', pageErrors.length === 0, pageErrors.join(' | '));
const appConsole = consoleErrors.filter(t => !/Failed to load resource|ERR_|net::/.test(t));
check('no application console errors', appConsole.length === 0, appConsole.join(' | '));
console.log('\nExternal requests blocked in this sandbox (icons/fonts): ' + new Set(netFailures).size);
await browser.close(); server.close();
console.log('\n' + (results.length - failed) + '/' + results.length + ' e2e checks passed');
process.exit(failed ? 1 : 0);
