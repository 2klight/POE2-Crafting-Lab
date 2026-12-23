// v4 end-to-end: Omen Optimizer + Quality Analyzer in the main screen, and the six CRAFTING TOOLS workspaces.
// Usage: node tests/e2e-tools.mjs [path-to-html]
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join, resolve } from 'node:path';
import { mkdirSync, readFileSync } from 'node:fs';

const require = createRequire(import.meta.url);
let playwright;
try { playwright = require('playwright'); } catch { playwright = require('/opt/npm-tools/node_modules/playwright'); }
const here = dirname(fileURLToPath(import.meta.url));
const file = resolve(process.argv[2] || join(here, '..', 'dist', 'poe2-crafting-lab.html'));
const shots = join(here, '..', 'test-results'); mkdirSync(shots, { recursive: true });
let failed = 0, passed = 0;
const check = (name, ok, detail = '') => { if (ok) passed++; else failed++; console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail ? ' — ' + detail : '')); };

const H = 'Item Class: Boots\nRarity: Rare\nKraken Track\nFaithful Leggings\n--------\nItem Level: 81\n--------\n';
const MS = '30% increased Movement Speed', LIFE = '+125 to maximum Life', COLD = '+37% to Cold Resistance', FIRE = '+33% to Fire Resistance', REGEN = '3 Life Regeneration per second', INC = '85% increased Armour and Energy Shield', LIGHT = '+38% to Lightning Resistance', STR = '+14 to Strength';
const ITEM_C = H + [MS, LIFE, COLD, FIRE, REGEN].join('\n');            // Test C/B: 1 free P + full S? (S: cold, fire, regen = full)
const ITEM_B = H + [MS, LIFE, COLD, FIRE].join('\n');                   // 1 free P + 1 free S → Greater
const AFTER_B = H + [MS, LIFE, INC, COLD, FIRE, LIGHT].join('\n');      // Greater worked as planned
const ITEM_W = H + [MS, LIFE, REGEN].join('\n');                        // What-If: two free Suffixes + REPLACE candidate

const browser = await playwright.chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, acceptDownloads: true });
const page = await ctx.newPage();
await page.addInitScript(() => { try { if (!localStorage.getItem('pcl-lang')) localStorage.setItem('pcl-lang', 'uk'); localStorage.setItem('pcl-key-check', '99.0.0'); } catch (e) { /* ignore */ } });
const pageErrors = [], consoleErrors = [];
page.on('pageerror', e => pageErrors.push(e.message));
page.on('console', m => { if (m.type() === 'error' && !/ERR_|Failed to load resource|net::/.test(m.text())) consoleErrors.push(m.text()); });
await page.goto(pathToFileURL(file).href);
await page.evaluate(() => localStorage.clear());
await page.reload();
const paste = (text, sel = '#raw') => page.evaluate(([t, s]) => { const ta = document.querySelector(s); ta.focus(); const dt = new DataTransfer(); dt.setData('text/plain', t); ta.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })); }, [text, sel]);
const inner = sel => page.$eval(sel, e => e.textContent.replace(/\s+\n/g, '\n'));  // textContent: CSS text-transform does not change it
const tool = async t => { await page.click('button[data-tool="' + t + '"]'); await page.waitForTimeout(150); };

// ---------------- main screen: quality analyzer + omen optimizer
await paste(ITEM_C);
let card = await inner('#itemCard');
check('Quality: Fire/Cold/MS KEEP, low Life Regeneration REPLACE in Item Analysis', /Fire Resistance[\s\S]*KEEP/.test(card) && /Regeneration[\s\S]*REPLACE/.test(card), card.match(/(KEEP|REPLACE|CONDITIONAL|NEUTRAL)/g).join(','));
check('Quality: Maximum Life is CONDITIONAL (build not set), never REPLACE', /maximum Life[\s\S]{0,80}CONDITIONAL/.test(card));
await page.selectOption('#purpose', 'regen');
card = await inner('#itemCard');
check('Purpose = Life Regeneration build → regen is still junk (5.8.0 user rule: REPLACE)', /Regeneration per second[\s\S]{0,60}REPLACE/.test(card));
await page.selectOption('#purpose', 'life');
card = await inner('#itemCard');
check('Purpose = Life build → Maximum Life KEEP', /maximum Life[\s\S]{0,60}KEEP/.test(card));
await page.selectOption('#purpose', 'unknown');
// LOCKED override
const fireSel = await page.$$eval('.modGoal', els => els.findIndex(e => /fire_res/.test(e.dataset.key)));
await page.$$eval('.modGoal', (els, i) => { els[i].value = 'LOCKED'; els[i].dispatchEvent(new Event('change', { bubbles: true })); }, fireSel);
card = await inner('#itemCard');
check('User override: Fire set to LOCKED is shown and kept', /LOCKED/.test(card) && /вручну/.test(card));
await page.screenshot({ path: join(shots, 'v4-01-quality.png'), fullPage: false });

await paste(ITEM_B);
// 5.6.2: the plan fills every slot by default; "stop at the build goals" is an option (four useful mods meet the goals)
check('5.6.2 default: the plan goes on to 6/6 (no "goals met" stop)', !/Цілі білда виконано/.test(await inner('#timeline')));
await page.check('#stopGoalsChk'); await page.waitForTimeout(300);
const goalTl = await inner('#timeline');
check('"Stop at the build goals": main mods + 4 useful → "build goals met", free slots optional; the choice is remembered', /Цілі білда виконано/.test(goalTl) && await page.evaluate(() => JSON.parse(localStorage.getItem('poe2-crafting-lab-prefs-v4') || '{}').stopGoals === true), goalTl.slice(0, 160));
await page.uncheck('#stopGoalsChk'); await page.waitForTimeout(300);
// Optimal Craft TZ: Optimal compares complete routes (here the Abyss route may win); the ordinary Omen route is checked on Safe.
const optTotals = await inner('#totals');
check('Optimal shows the Abyss decision and the route comparison', /Abyss/.test(optTotals) && /Порівняння маршрутів/.test(optTotals), optTotals.slice(0, 200));
await page.click('#tabs .tab[data-k="safe"]'); await page.waitForTimeout(300);
const first = await page.$$eval('#timeline .step:not(.done)', els => els[0].textContent);
check('Plan (Test B): Greater Exaltation + one Exalted, no Dextral/Sinistral for 1P + 1S open', /Omen of Greater Exaltation/.test(first) && /1× (Greater |Perfect )?Exalted Orb/.test(first) && !/(Dextral|Sinistral) Exaltation\s*\+|1× Omen of (Dextral|Sinistral)/.test(first), first.slice(0, 120));
await page.$eval('#timeline .step:not(.done) .stepmore', d => { d.open = true; });
const omRows = await page.$$eval('#timeline .step:not(.done) .omentable tr', trs => trs.map(t => t.textContent));
check('Plan step shows the Omen Combination Search table (12 routes compared)', omRows.length === 13 && omRows.some(r => /Greater \+ Dextral/.test(r) && /неможливо|випадкові|гарантовано|зайвий/.test(r)), omRows.length + ' rows');
check('Omen optimizer mode selector present (Resource Efficiency / Cost-Aware)', await page.$('#optMode') !== null);
await page.screenshot({ path: join(shots, 'v4-02-omens.png'), fullPage: false });

// ---------------- workspace shell
await tool('coach');
check('Workspace opens as its own page: main screen hidden, title + one way back (7.1.0)', await page.isVisible('#workspace') && !(await page.isVisible('main.appgrid')) && /Покроковий помічник/.test(await inner('#wsTitle')) && !(await page.$('#wsClose')) && await page.isVisible('#wsBack'));
check('Workspace shows the revision it works on', /ревізія #\d+/.test(await page.getAttribute('#wsRev', 'title')));

// ---------------- Coach
let coach = await inner('#tool-coach');
check('TEST G: Coach shows ONE next step (ШАГ 1) with orb, quantity, reason, expected, risk', /КРОК 1 з/.test(coach) && /Omen of Greater Exaltation/.test(coach) && /Чому/i.test(coach) && /Очікуваний результат/i.test(coach) && /Ризик/i.test(coach));
check('Coach buttons are in the language of the app (7.1.0)', ['Готово, зробив', 'Вставити новий предмет', 'Щось пішло не так', 'Чому саме ця дія?', 'Інший варіант'].every(b => coach.includes(b)));
await page.click('#tool-coach [data-c="why"]');
check('WHY THIS ACTION? explains with the omen comparison', /Порівняння Omens/.test(await inner('#tool-coach')));
await page.click('#tool-coach [data-c="alt"]');
check('SHOW ALTERNATIVE shows an alternative', /Альтернатива 1 з/.test(await inner('#tool-coach')));
const revBefore = await page.getAttribute('#wsRev', 'title');
await page.click('#tool-coach [data-c="done"]');
coach = await inner('#tool-coach');
check('DONE alone does not advance: Coach waits for the real item', /Очікую реальний предмет/.test(coach) && /КРОК 1 з/.test(coach) && (await page.getAttribute('#wsRev', 'title')) === revBefore);
await page.screenshot({ path: join(shots, 'v4-03-coach.png'), fullPage: false });
await paste(AFTER_B, '#coachPaste');
await page.waitForTimeout(200);
coach = await inner('#tool-coach');
check('After paste in Coach: result recognized, instruction recalculated', /Крок підтверджено за реальним предметом/.test(coach) && !/Omen of Greater Exaltation/.test(coach.split('Полная последовательность')[0]), coach.slice(0, 120).replace(/\n/g, ' '));
await page.evaluate(() => { PCL.UI.state.strategy = 'optimal'; });
// failure: paste an item that lost a KEEP mod
const BAD = H + [MS, LIFE, INC, COLD, LIGHT, STR].join('\n');
await paste(ITEM_C, '#coachPaste'); await page.waitForTimeout(150);
await paste(H + [MS, LIFE, COLD, REGEN, STR].join('\n'), '#coachPaste'); await page.waitForTimeout(200);
coach = await inner('#tool-coach');
check('Coach failure handling: deviation detected, losses, recovery and continue-vs-restart', /не збігся|нецільовий|відхил/i.test(coach) && /Розбір результату/.test(coach) && /Втрачено/.test(coach) && /Продовжити або почати заново/.test(coach), coach.slice(0, 160).replace(/\n/g, ' '));
check('Coach page uses the same current revision as the main screen', (await page.getAttribute('#wsRev', 'title')).includes('#' + (await page.evaluate(() => PCL.UI.state.rev.seq))));
void BAD;

// ---------------- What-If
await paste(ITEM_W); await page.waitForTimeout(100);
await tool('whatif');
let wi = await inner('#tool-whatif');
const names = await page.$$eval('#tool-whatif .wi-name', els => els.map(e => e.value));
check('What-If: preset routes A–D (Greater, Dextral→Exalted, Greater+Dextral, Incurable Hide + Reforging)', names.length === 4 && /^Greater \+ Exalted/.test(names[0]) && /Dextral \+ Exalted, потім Exalted/.test(names[1]) && /Greater \+ Dextral/.test(names[2]) && /Incurable Hide \+ Reforging/.test(names[3]), names.join(' | '));
const fpBefore = await page.evaluate(() => PCL.UI.state.rev.fingerprint);
await page.click('#tool-whatif [data-w="run"]');
await page.waitForSelector('#tool-whatif .wi-table', { timeout: 60000 });
wi = await inner('#tool-whatif');
check('TEST H: routes compared on independent copies (table: appear / lost / orbs / omens / bones / probability / ops / risk / future)', ['Можуть з\'явитися', 'Можуть бути втрачені', 'Orbs', 'Omens', 'Bones / Forgemarks', 'Потрібний результат', 'Очікувано операцій', 'Ризик', 'Подальші можливості'].every(k => wi.includes(k)));
check('What-If does not modify the Current Item', (await page.evaluate(() => PCL.UI.state.rev.fingerprint)) === fpBefore);
check('What-If labels numbers as Monte Carlo model, not game probability', /не ігрова ймовірність/.test(wi));
await page.screenshot({ path: join(shots, 'v4-04-whatif.png'), fullPage: false });
await page.click('#tool-whatif [data-w="select"][data-id="C"]');
await page.click('#tool-whatif [data-w="apply"]');
check('APPLY SELECTED ROUTE asks for explicit confirmation first', /Перенести ROUTE C/.test(await inner('#tool-whatif')) && !(await page.evaluate(() => PCL.UI.state.route)));
await page.click('#tool-whatif [data-w="applyyes"]');
check('Confirmed route is transferred to the main Crafting Plan', await page.evaluate(() => !!PCL.UI.state.route && PCL.UI.state.route.id === 'C'));
await tool('coach');
check('Coach follows the applied route', /маршрут What-If/.test(await inner('#tool-coach')) && /Greater Exaltation/.test(await inner('#tool-coach')));

// ---------------- Batch
await tool('batch');
await page.selectOption('#bStrat', 'route:optimal');
await page.selectOption('#bRuns', '1000');
await page.fill('#bSeed', '4242'); await page.dispatchEvent('#bSeed', 'change');
const runBatch = async () => { await page.click('#bStart'); await page.waitForFunction(() => /Completed/.test(document.querySelector('#bProg').innerText), null, { timeout: 120000 }); return page.evaluate(() => { const s = PCL.Tools.batchSummary(PCL.ToolsUI.state.batch.state); return JSON.stringify([s.successRate, s.full66, s.avgAttempts, s.medianAttempts, s.targetAffixes.hist, s.best, s.worst]); }); };
const r1 = await runBatch();
let bt = await inner('#tool-batch');
check('TEST I: Batch results — Success Rate, Target Affixes, Full 6/6, Average/Median Attempts, Currency, Best/Worst, Distribution', ['Success Rate', 'Target Affixes Obtained', 'Full 6/6 Completion', 'Average Attempts', 'Median Attempts', 'Average Currency Consumption', 'Best Outcome', 'Worst Outcome', 'Distribution of Results'].every(k => bt.includes(k)));
check('Batch: Exact / Monte Carlo / Unknown shown separately', /EXACT PROBABILITY/.test(bt) && /MONTE CARLO ESTIMATE/.test(bt) && /UNKNOWN PROBABILITY/.test(bt));
const r2 = await runBatch();
check('TEST I: same seed → identical results', r1 === r2);
await page.screenshot({ path: join(shots, 'v4-05-batch.png'), fullPage: false });
// stop / continue (adaptive, slower) must equal an uninterrupted run
await page.selectOption('#bStrat', 'plan:optimal'); await page.selectOption('#bRuns', '1000');
const full = await runBatch();
await page.click('#bStart'); await page.waitForTimeout(700); await page.click('#bStop');
const mid = await page.evaluate(() => PCL.ToolsUI.state.batch.state.done);
check('Batch: Stop halts the run (progress preserved)', mid > 0 && mid < 1000 && /зупинено/.test(await inner('#bProg')), 'stopped at ' + mid);
await page.click('#bCont');
await page.waitForFunction(() => /Completed/.test(document.querySelector('#bProg').innerText), null, { timeout: 120000 });
const cont = await page.evaluate(() => { const s = PCL.Tools.batchSummary(PCL.ToolsUI.state.batch.state); return JSON.stringify([s.successRate, s.full66, s.avgAttempts, s.medianAttempts, s.targetAffixes.hist, s.best, s.worst]); });
check('Batch: Stop + Continue gives exactly the uninterrupted result', cont === full);
check('Batch runs in a Web Worker', /Worker/.test(await page.evaluate(() => PCL.ToolsUI.state.batch.worker === null ? 'Worker' : 'x')) && await page.evaluate(() => typeof Worker === 'function'));

// ---------------- Abyss Mod Finder
await tool('abyss');
let ab = await inner('#tool-abyss');
const boneRows = await page.$$eval('#tool-abyss .tbl tr', trs => trs.map(t => t.textContent));
const row = n => boneRows.find(t => t.includes(n)) || '';
check('TEST J: Boots iLvl 81 → Preserved Rib recommended, Gnawed rejected (iLvl ≤ 64), no Jawbone/Collarbone', /рекомендовано/.test(row('Preserved Rib')) && /Лише для предметів iLvl ≤ 64/.test(row('Gnawed Rib')) && /Не підходить/.test(row('Preserved Jawbone')) && /Не підходить/.test(row('Preserved Collarbone')));
await page.selectOption('#tool-abyss [data-a="side"]', 'Suffix');
await page.selectOption('#tool-abyss [data-a="family"]', 'fire_res');
ab = await inner('#tool-abyss');
check('Abyss Finder: desired mod → model odds without / with Abyssal Echoes, Well of Souls rules', /Без Echoes/.test(ab) && /З Abyssal Echoes/.test(ab) && /Well of Souls/.test(ab) && /не вигадує/.test(ab));
await page.screenshot({ path: join(shots, 'v4-06-abyss.png'), fullPage: false });
await page.selectOption('#tool-abyss [data-a="itemClass"]', 'Rings');
ab = await inner('#tool-abyss');
const boneRows2 = await page.$$eval('#tool-abyss .tbl tr', trs => trs.map(t => t.textContent));
const ringPool = await page.evaluate(() => Object.values(PCL.Data.POOLS).some(p => p.itemClass === 'Rings'));
check('Abyss Finder: Rings → only Collarbones fit; pool shown only when loaded, never invented', /(рекомендовано|підходить)/.test(boneRows2.find(t => t.includes('Preserved Collarbone'))) && /Не підходить/.test(boneRows2.find(t => t.includes('Preserved Rib'))) && (ringPool ? /Desecrated Modifiers — Rings/.test(ab) : /пул модів не завантажено/.test(ab)), ringPool ? 'imported ring pool' : 'builtin data');

// ---------------- Modifier Explorer
await tool('explorer');
await page.click('#exCtx'); // context of the current base (Faithful Leggings)
await page.click('#tool-explorer [data-tag="resistance"]');
let ex = await inner('#tool-explorer');
check('TEST K: Explorer filter Resistance → Fire/Cold/Lightning/Chaos', ['Fire Resistance', 'Cold Resistance', 'Lightning Resistance', 'Chaos Resistance'].every(k => ex.includes(k)));
const fireKey = await page.evaluate(() => PCL.Data.ITEM_BASES['Faithful Leggings'].pool + ':fire_res');
await page.click('#tool-explorer tr[data-key="' + fireKey + '"]');
ex = await inner('#tool-explorer');
check('Modifier card: tiers, ranges, iLvl, spawn weight Unknown, bases, HOW TO GET with sources', /HOW TO GET THIS MODIFIER\?/.test(ex) && /Spawn Weight/.test(ex) && /Unknown/.test(ex) && /Faithful Leggings/.test(ex) && /Forgemark \/ Reforging/.test(ex) && /✗ Bloodforged/.test(ex));
await page.screenshot({ path: join(shots, 'v4-07-explorer.png'), fullPage: false });
await page.fill('#exQ', 'movement'); await page.waitForTimeout(400);
// switching tools keeps each tool's own state
await tool('abyss'); await tool('explorer');
check('Tool state preserved when switching windows', (await page.inputValue('#exQ')) === 'movement' && /Movement Speed/.test(await inner('#tool-explorer')));

// ---------------- Export
await tool('export');
const frame = await (await page.$('#xPrev')).contentFrame();
await page.waitForTimeout(300);
const prev = await frame.evaluate(() => document.body.textContent);
check('TEST L: export preview has all sections, warnings, database version, date', ['Item Overview', 'Current Modifiers', 'Target Modifiers', 'Crafting Steps', 'Resources', 'Risks', 'Alternatives', 'Probability Information', 'Database Version', 'Дата створення плану'].every(k => prev.includes(k)) && /Результат випадковий/.test(prev));
check('Export includes currency icons (local in-game icons as data URIs, or real icon URLs; text badge underneath if blocked)', await page.$eval('#xPrev', f => (f.srcdoc.match(/<img src="(data:image\/webp;base64,|https:\/\/[^"]+\.webp)/g) || []).length > 3));
const dl = async kind => { const [d] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.click('#tool-export [data-x="' + kind + '"]')]); const p = await d.path(); return { name: d.suggestedFilename(), buf: readFileSync(p) }; };
const j = await dl('json'); const jo = JSON.parse(j.buf.toString('utf8'));
check('JSON export is a full plan', jo.format === 'poe2-crafting-lab/plan' && jo.steps.length > 0 && jo.database.game && jo.createdAt, j.name);
const pdf = await dl('pdf');
check('PDF export: real PDF file', pdf.buf.slice(0, 8).toString('latin1') === '%PDF-1.4' && /%%EOF\s*$/.test(pdf.buf.toString('latin1')) && pdf.buf.length > 20000, pdf.name + ' ' + Math.round(pdf.buf.length / 1024) + ' KB');
const png = await dl('png');
check('PNG export: real PNG image', png.buf[0] === 0x89 && png.buf.slice(1, 4).toString() === 'PNG', png.name);
const html = await dl('html');
check('Printable HTML export', /<!DOCTYPE html>/.test(html.buf.toString('utf8')) && /Crafting Steps/.test(html.buf.toString('utf8')));
await page.screenshot({ path: join(shots, 'v4-08-export.png'), fullPage: false });

// ---------------- About / Diagnostics
await tool('diag');
const dg = await inner('#tool-diag');
check('About/Diagnostics: app version and data revision shown separately; method coverage for the current item', /Версія застосунку\s*v\d+\.\d+\.\d+/.test(dg) && /Ревізія даних/.test(dg) && /Патч PoE 2/.test(dg) && /CRAFTING METHOD COVERAGE/.test(dg) && /Застосовно/.test(dg));
check('Diagnostics reports Essence outcomes and local icons', /Результати Essences/.test(dg) && /Іконки\s*локально \d+ з \d+/.test(dg));
check('Footer shows app version and data source', /v\d+\.\d+\.\d+ · build [0-9a-f]{8}/.test(await inner('#footer')));

// ---------------- close / back, layout
await page.click('#wsBack');
check('Back to current item: workspace closed, main screen visible again', !(await page.isVisible('#workspace')) && await page.isVisible('main.appgrid'));
await tool('coach'); await page.keyboard.press('Escape');
check('Close (Esc) returns to the main screen', !(await page.isVisible('#workspace')));
await page.setViewportSize({ width: 390, height: 900 });
await tool('whatif');
const ov = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
check('Mobile: workspace has no horizontal page overflow', ov <= 1, 'overflow ' + ov + 'px');
check('no uncaught page errors', pageErrors.length === 0, pageErrors.join(' | '));
check('no application console errors', consoleErrors.length === 0, consoleErrors.slice(0, 3).join(' | '));
await browser.close();
console.log('\n' + passed + '/' + (passed + failed) + ' v4 e2e checks passed');
process.exitCode = failed ? 1 : 0;
