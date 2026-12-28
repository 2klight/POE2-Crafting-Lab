// Proof test: Crafted Suffix re-paste updates the whole app (real paste events in Chromium).
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join, resolve } from 'node:path';
const require = createRequire(import.meta.url);
let playwright; try { playwright = require('playwright'); } catch { playwright = require('/opt/npm-tools/node_modules/playwright'); }
const here = dirname(fileURLToPath(import.meta.url));
const file = resolve(process.argv[2] || join(here, '..', 'dist', 'poe2-crafting-lab.html'));
let failed = 0; const check = (n, ok, d = '') => { if (!ok) failed++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (d ? ' — ' + d : '')); };

const BEFORE = `Item Class: Boots
Rarity: Rare
Kraken Track
Faithful Leggings
--------
Item Level: 81
--------
{ Prefix Modifier "Cheetah's" (Tier: 2) — Speed }
30% increased Movement Speed
{ Suffix Modifier "of the Ice" (Tier: 2) — Elemental, Cold, Resistance }
+37(36-40)% to Cold Resistance`;
const AFTER = BEFORE + `
{ Crafted Suffix Modifier "of the Volcano" (Tier: 3) — Elemental, Fire, Resistance }
+32(31-35)% to Fire Resistance`;
const PLUS_PREFIX = AFTER.replace('{ Suffix Modifier "of the Ice"', '{ Prefix Modifier "Virile" (Tier: 2) — Life }\n+125 to maximum Life\n{ Suffix Modifier "of the Ice"');
const REMOVED = PLUS_PREFIX.replace(/\{ Suffix Modifier "of the Ice"[^\n]*\n[^\n]*\n/, '');
const BROKEN = 'Item Class: Boots\nRarity: Rare\nX\nFaithful Leggings\n--------\nItem Level: 81\n--------\n35% increased Movement Speed';

const browser = await playwright.chromium.launch();
const page = await browser.newPage({ viewport: { width: 1400, height: 1000 } });
// this suite reads the classic layout; the new one has its own suite, e2e-skin.mjs
await page.addInitScript(() => { try { if (!localStorage.getItem('pcl-lang')) localStorage.setItem('pcl-lang', 'uk'); localStorage.setItem('pcl-key-check', '99.0.0'); if (!localStorage.getItem('pcl-settings-v1')) localStorage.setItem('pcl-settings-v1', '{"ui":"old"}'); } catch (e) { /* ignore */ } });
const errs = []; page.on('pageerror', e => errs.push(e.message));
await page.goto(pathToFileURL(file).href); await page.evaluate(() => localStorage.clear()); await page.reload();
const paste = t => page.evaluate(x => { const ta = document.querySelector('#raw'); const dt = new DataTransfer(); dt.setData('text/plain', x); ta.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })); }, t);
const T = s => page.innerText(s); const flat = async s => (await T(s)).replace(/\s+/g, ' ');

await paste(BEFORE);
check('before: CURRENT 2/6, P 1/3, S 1/3', /Current item 2\/6/i.test(await flat('#progress')) && /Prefixes 1\/3/i.test(await flat('#progress')) && /Suffixes 1\/3/i.test(await flat('#progress')));
const plan1 = await page.$eval('#timeline .step:not(.done)', e => e.textContent);

await paste(AFTER);
const prog = await flat('#progress');
check('TEST 1: new revision #2 created', /Вставка #2/.test(await T('#revline')));
check('TEST 1: Current Item 3/6', /Current item 3\/6/i.test(prog), prog.slice(0, 60));
check('TEST 1: Prefixes 1/3, Suffixes 2/3', /Prefixes 1\/3/i.test(prog) && /Suffixes 2\/3/i.test(prog));
check('TEST 1: Crafted counter = 1', /Crafted · Fractured 1\/1 · 0/i.test(prog));
check('TEST 1: Crafted Suffix shown as ONE modifier with CRAFT badge', await page.$$eval('#itemCard .modrow.craft', els => els.length === 1 && /\+32\(31[-–]35\)% to Fire Resistance/.test(els[0].textContent) && /of the Volcano/.test(els[0].textContent)));
check('TEST 1: item card lists 3 explicit mods', (await page.$$('#itemCard .modrow')).length === 3);
const banner = await flat('#banner');
check('TEST 1: ADDED Crafted Suffix +32% Fire Resistance', /ADDED Crafted Suffix: \+32\(31[-–]35\)% to Fire Resistance \(T3\)/.test(banner), banner.slice(0, 160));
check('TEST 1: PRESERVED Movement Speed and Cold Resistance', /PRESERVED.*30% increased Movement Speed.*Cold Resistance/.test(banner));
check('TEST 1: nothing reported REMOVED', !/REMOVED/.test(banner));
const plan2 = await page.$eval('#timeline .step:not(.done)', e => e.textContent);
check('TEST 1: old plan replaced', plan1 !== plan2 && /Rare 3\/6/.test(plan2), plan2.slice(0, 80));
await page.screenshot({ path: join(here, '..', 'test-results', 'v3-crafted-repaste.png'), fullPage: true });

await paste(PLUS_PREFIX);
check('TEST 2: added Prefix detected, P 2/3, free slots recalculated', /Prefixes 2\/3/i.test(await flat('#progress')) && /ADDED Prefix: \+125 to maximum Life/.test(await flat('#banner')) && /вільно в Rare: 1/.test(await page.$eval('#progress', e => e.textContent)));
check('TEST 2: crafted state survives re-analysis', (await page.$$('#itemCard .modrow.craft')).length === 1);

await paste(REMOVED);
check('TEST 3: removed modifier detected and gone from item', /REMOVED Suffix: \+37\(36-40\)% to Cold Resistance/.test(await flat('#banner')) && !/Cold Resistance/.test(await T('#itemCard')));
check('TEST 3: Suffixes 1/3 after removal', /Suffixes 1\/3/i.test(await flat('#progress')));

const revBefore = await T('#revline');
await paste(BROKEN);
check('parse error: paste rejected, previous revision stays current', /не прийнято/.test(await T('#banner')) && (await T('#revline')) === revBefore && /Suffixes 1\/3/i.test(await flat('#progress')));

// ---- Varric's Reforging Bench in the browser
const H = 'Item Class: Boots\nRarity: Rare\nForge Test\nFaithful Leggings\n--------\nItem Level: 81\n--------\n';
// 5.2.2: the Mana Prefix is a WEAK tier (T7) — a strong T2 Mana is protected by the tier floor and is no longer a removal target
const SIX = H + '{ Prefix Modifier "Cheetah\'s" (Tier: 2) }\n30% increased Movement Speed\n{ Prefix Modifier "Virile" (Tier: 2) }\n+125 to maximum Life\n{ Prefix Modifier "Azure" (Tier: 7) }\n+32 to maximum Mana\n{ Suffix Modifier "of the Ice" (Tier: 2) }\n+37(36-40)% to Cold Resistance\n{ Crafted Suffix Modifier "of the Volcano" (Tier: 3) }\n+32(31-35)% to Fire Resistance\n{ Suffix Modifier "of the Bear" (Tier: 6) }\n+14(13-16) to Strength';
await paste(SIX);
check('6.0.0: Forge card stays closed until a mark is waiting for Reforging', (await page.$eval('#forgeCard', e => e.open)) === false);
await page.$eval('#forgeCard', e => { e.open = true; });
check("Forge card shows materials for Boots with compatibility", await page.isVisible('#forgeCard') && /Incurable Hide/.test(await T('#forge')) && /Undying Hide/.test(await T('#forge')) && /Bloodvial of Eldra/.test(await T('#forge')) && !/Sanguine Iron/.test(await T('#forge')));
check('Crafted 1/1 shown in progress', /1\/1 · 0/.test(await flat('#progress')));
const steps = await page.$$eval('#timeline .step:not(.done)', els => els.map(e => e.innerText));
// 5.6.2 user rule: junk mods always go to Varric's Reforging Bench — Optimal marks them (Forgemark) and reforges; no Whittling on a cheap item
check('plan (Optimal): Forgemark on the junk mod, then REFORGING at Varric\'s bench; no Whittling', steps.some(t => /Forgemark замість/.test(t)) && steps.some(t => /REFORGING AT VARRIC'S REFORGING BENCH/i.test(t)) && !steps.some(t => /Whittling/.test(t)), steps.map(t => t.split('\n')[0]).join(' | '));
await page.click('#tabs .tab[data-k="high"]');
const hsteps = await page.$$eval('#timeline .step:not(.done)', els => els.map(e => e.innerText));
check('plan (High Investment): Forgemark on the weak mod, then REFORGING', hsteps.some(t => /Forgemark замість/.test(t)) && hsteps.some(t => /REFORGING AT VARRIC'S REFORGING BENCH/i.test(t)), hsteps.map(t => t.split('\n')[0]).join(' | '));
await page.click('#tabs .tab[data-k="optimal"]');
check('plan: no Essence (crafted limit 1 already used)', !steps.some(t => /Essence of/.test(t)));
await page.click('#emuCard summary');
await page.selectOption('#emuOp', 'forgemark'); await page.selectOption('#emuMat', 'incurable-hide'); await page.selectOption('#emuTarget', '2');
await page.click('#emuApply');
check('emulator: Greater Forgemark replaced the chosen mod', /замінено маркером «\+32 to maximum Mana»/.test(await T('#emu')) && /FORGEMARK/.test(await T('#emu')));
await page.selectOption('#emuOp', 'reforge'); await page.click('#emuApply');
check('emulator: Reforging produced a Fractured modifier', /Reforging: forgemark → .*Fractured/.test(await T('#emu')));
const PENDING = SIX.replace('{ Prefix Modifier "Azure" (Tier: 7) }\n+32 to maximum Mana', 'Greater Forgemark');
await paste(PENDING);
check('pasted Pending Forgemark: statuses + NEXT ACTION Reforging', /Pending Forgemark × 1/.test(await T('#forge')) && /Ready for Reforging/.test(await T('#forge')) && /REFORGING/i.test(await T('#nextAction')));
check('pending marker row is marked FORGEMARK', (await page.$$('#itemCard .modrow.marker')).length === 1);
const DONE = SIX.replace('{ Prefix Modifier "Azure" (Tier: 7) }\n+32 to maximum Mana', '{ Fractured Prefix Modifier "Inculcated" (Tier: 3) }\n70% increased Armour and Energy Shield');
await paste(DONE);
check('after Reforging: Fractured Modifier Created, Forgemark now unavailable', /Reforging Completed/.test(await T('#forge')) && /Fractured Modifier Created/.test(await T('#forge')) && /FRACTURED · FORGEMARK НЕДОСТУПНИЙ/.test(await T('#forgeNote')));
check('fractured row marked FRAC', (await page.$$('#itemCard .modrow.frac')).length === 1);
check('forge material icons rendered (img or text badge)', await page.$$eval('#forge .icon', els => els.length >= 5 && els.every(e => e.querySelector('img,.fallback'))));
await page.screenshot({ path: join(here, '..', 'test-results', 'v3-forge.png'), fullPage: true });

check('no page errors', !errs.length, errs.join(' | '));
await browser.close();
console.log(failed ? failed + ' FAILED' : 'ALL PASSED');
process.exit(failed ? 1 : 0);
