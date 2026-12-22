// Browser test of the desktop flow: the real local service (windows/internal/service, built as tests/.bin/pcl-server)
// in front of a MOCK poe.ninja / RePoE (tests/mock-upstream.mjs, synthetic prices). Covers TEST 1, 2, 3, 4, 6 and 9 in the UI.
// Usage: node tests/e2e-prices-db.mjs [repoeDirWithAChange]
import { createRequire } from 'node:module';
import { spawn, execFileSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFileSync, writeFileSync, rmSync, existsSync } from 'node:fs';
const require = createRequire(import.meta.url);
let playwright; try { playwright = require('playwright'); } catch { playwright = require('/opt/npm-tools/node_modules/playwright'); }
const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const REPOE = process.argv[2] || '/tmp/repoe-mod';
let failed = 0; const check = (n, ok, d = '') => { if (!ok) failed++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (d ? ' — ' + String(d).slice(0, 200) : '')); };
const sleep = ms => new Promise(r => setTimeout(r, ms));

const bin = join(here, '.bin', 'pcl-server');
if (!existsSync(bin)) execFileSync('/usr/local/go/bin/go', ['build', '-o', bin, './cmd/pcl-server'], { cwd: join(root, 'windows') });
const DATA = '/tmp/pcl-e2e-' + process.pid; rmSync(DATA, { recursive: true, force: true });
const mock = spawn('node', [join(here, 'mock-upstream.mjs'), '47691', REPOE], { stdio: 'ignore' });
let srv;
const startServer = () => { srv = spawn(bin, ['-page', join(root, 'dist', 'poe2-crafting-lab.html'), '-data', DATA, '-ninja', 'http://127.0.0.1:47691', '-repoe', 'http://127.0.0.1:47691/repoe/', '-trade', 'http://127.0.0.1:47691', '-addr', '127.0.0.1:47698', '-gap', '1ms', '-ttl', '1s', '-test-hooks', '-owner-hash', '6ac7d958de501c93a3300a8551c85a0fadf2637b60d8d7da425459137862fdcb'], { stdio: 'ignore' }); };
startServer();
await sleep(900);
const URL0 = 'http://127.0.0.1:47698/';
const browser = await playwright.chromium.launch();
const ctx0 = await browser.newContext({ viewport: { width: 1400, height: 1000 }, acceptDownloads: true }); const page = await ctx0.newPage();
await page.addInitScript(() => { try { if (!localStorage.getItem('pcl-lang')) localStorage.setItem('pcl-lang', 'uk'); } catch (e) { /* ignore */ } });
const errs = []; page.on('pageerror', e => errs.push(e.message));
const txt = s => page.textContent(s);
const paste = t => page.evaluate(x => { const ta = document.querySelector('#raw'); const dt = new DataTransfer(); dt.setData('text/plain', x); ta.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true })); }, t);
const ITEM = 'Item Class: Boots\nRarity: Rare\nKraken Track\nFaithful Leggings\n--------\nItem Level: 81\n--------\n30% increased Movement Speed\n+37% to Cold Resistance';
try {
  await page.goto(URL0);
  await page.waitForFunction(() => /1 Divine = 20/.test(document.querySelector('#pcRate').textContent), null, { timeout: 15000 });
  check('TEST 1: header shows 1 Divine = 20.0 Chaos from the data, league and time', /1 Divine = 20\.0 Chaos/.test(await txt('#pcRate')) && /Test League/.test(await txt('#pcMeta')), await txt('#priceChip'));
  check('TEST 1: freshness indicator live', (await page.getAttribute('#priceChip', 'class')).includes('live'));
  // 5.3.0: finished item → price check on the (mock) official trade through the local service
  const FIN = 'Item Class: Body Armours\nRarity: Rare\nDoom Shell\nRusted Cuirass\n--------\nItem Level: 82\n--------\n+200 to maximum Life\n110% increased Armour\n+180 to Armour\n+45% to Cold Resistance\n+45% to Fire Resistance\n+45% to Lightning Resistance';
  await paste(FIN); await page.waitForFunction(() => /Divine|Price unavailable/.test((document.querySelector('#priceBody') || {}).textContent || ''), null, { timeout: 15000 }).catch(() => {});
  const pb = await txt('#priceBody');
  check('PRICE 1: finished item → estimate from trade listings, converted with the league rate', /≈ 3 Divine/.test(pb) && /60 Chaos/.test(pb), pb.slice(0, 200));
  check('PRICE 2: says how many listings and that prices are asking prices', /23/.test(pb) && /(запитувані|asking)/i.test(pb), pb.slice(0, 300));
  check('PRICE 3: 1.0 long search id accepted; link opens the same search on the trade site', /\/trade2\/search\/poe2\/Test%20League\/H4sIAAAA[A-Za-z0-9_-]+$/.test(await page.getAttribute('#priceBody a', 'href') || ''));
  // 5.8.0: resistances searched as one Weighted Sum (45+45+45 = 135 → ≥ 121), the card says what was searched
  await sleep(300);
  const lastQ = JSON.parse(await fetch('http://127.0.0.1:47691/__tradelast').then(r => r.text()) || '{}');
  const allF = ((lastQ.query || {}).stats || []).flatMap(g => g.filters);
  const ele = allF.find(f => f.id === 'pseudo.pseudo_total_elemental_resistance');
  check('PRICE 7: resistances are searched as the trade site\'s own total (pseudo), 90% of 135 → 121; life too; no per-line resistance filters', !!ele && ele.value.min === 121 && allF.some(f => f.id === 'pseudo.pseudo_total_life') && !allF.some(f => /stat_(cold|fire|light)$/.test(f.id)), JSON.stringify(lastQ).slice(0, 300));
  check('PRICE 8: the card lists what was searched (sums, minimums, your values)', /Σ/.test(await txt('#priceBody .pcsum')) && /121/.test(await txt('#priceBody .pcsum')), await txt('#priceBody'));
  check('PRICE 4: final socket step shown with its badge and noted in the price', /Greater Iron Rune/.test(await txt('#timeline')) && /(Фінал|Final)/.test(await txt('#timeline')) && /(Руна|rune)/i.test(pb));
  await paste(ITEM); await sleep(1500);
  check('PRICE 5: unfinished item → no price card', await page.$eval('#priceCard', e => e.classList.contains('hidden')));
  // 5.6.1/5.6.2: with "stop at the build goals", an item that meets its goals with free slots is priced too; listing age and the open slots are stated
  const GOAL = 'Item Class: Body Armours\nRarity: Rare\nGoal Shell\nRusted Cuirass\n--------\nItem Level: 82\n--------\n+200 to maximum Life\n110% increased Armour\n+45% to Cold Resistance\n+45% to Fire Resistance';
  await paste(GOAL); await page.check('#stopGoalsChk'); // 5.6.2: stopping at the goals is an option
  await page.waitForFunction(() => /Divine|Price unavailable/.test((document.querySelector('#priceBody') || {}).textContent || ''), null, { timeout: 15000 }).catch(() => {});
  const gb = await txt('#priceBody');
  check('PRICE 6: build goals met with free slots → priced, free slots and listing age stated', !(await page.$eval('#priceCard', e => e.classList.contains('hidden'))) && /≈/.test(gb) && /(Вільні слоти|Free slots)/.test(gb) && /(Вік врахованих|Age of the listings)/.test(gb), gb.slice(0, 300));
  check('PRICE 6: no Market Valuation for a goal-complete item', await page.$eval('#mvCard', e => e.classList.contains('hidden')));
  await page.uncheck('#stopGoalsChk'); await paste(ITEM); await sleep(1500);

  // 5.6.0: Market Valuation on an unfinished Rare (mock trade answers every search with the same 3 listings)
  check('VALUE 1: unfinished Rare shows the Market Valuation card with its button', !(await page.$eval('#mvCard', e => e.classList.contains('hidden'))) && !!(await page.$('#mvRun')));
  const searchesBefore = Number(await fetch('http://127.0.0.1:47691/__tradecount').then(r => r.text()));
  await page.click('#mvRun');
  await page.waitForFunction(() => /(Продати|Крафтити|Купити|Немає висновку|Sell|Keep|Buy|No verdict)/.test((document.querySelector('.mvverdict') || {}).textContent || ''), null, { timeout: 15000 }).catch(() => {});
  const mv = await txt('#mvBody');
  const searchesAfter = Number(await fetch('http://127.0.0.1:47691/__tradecount').then(r => r.text()));
  check('VALUE 2: shows the item now, the finished item and one plan pass', (await page.$$('.mvrow')).length === 3 && /3 Divine|60 Chaos/.test(mv), mv.slice(0, 300));
  check('VALUE 3 (6.0.0): a promising item is valued by itself; the button then answers from the cache, no extra trade searches', searchesAfter - searchesBefore === 0, String(searchesAfter - searchesBefore));
  const iv0 = await txt('#investBox');
  check('PROFIT 1: verdict card: grade, plan cost, price now and finished (6.1.1: armour is searched by its total defence); equal prices → a loss, no invented profit', /^[AB]/.test(iv0) && /Витрати за планом/.test(iv0) && /3 Divine → 3 Divine/.test(iv0) && /якщо вдасться-/.test(iv0) && !/NaN/.test(iv0), iv0.slice(130, 400));
  await page.evaluate(() => { const S = PCL.UI.state; for (const k of Object.keys(S.mvNum)) S.mvNum[k] = { now: 60, target: 200 }; PCL.UI.render(); });
  const iv = await txt('#investBox');
  check('PROFIT 1b: measured prices → profit and spending cap (200 − 60 = 140 Chaos = 7 Divine)', /Зараз → готовий/.test(iv) && /Стеля витрат7 Divine/.test(iv) && /\+/.test(iv), iv.slice(130, 360));
  check('VALUE 4: verdict present and explains its basis', !!(await page.$('.mvverdict')) && /(Як рахується|How it is calculated)/.test(mv));
  // journal: an executed plan step records its cost by itself; a sale gives the real profit
  await page.evaluate(() => localStorage.removeItem('pcl-ledger-v1'));
  await paste(ITEM + '\n+90 to maximum Life\n+30% to Fire Resistance'); await sleep(900);
  await page.click('[data-tool="ledger"]'); await sleep(300);
  const rowsN = (await page.$$('#tool-ledger tr[data-id]')).length;
  if (!rowsN) await page.click('#tool-ledger [data-l="add"]');
  const spent0 = Number(await page.inputValue('#tool-ledger input[data-f="spent"]'));
  await page.fill('#tool-ledger input[data-f="spent"]', '5'); await page.press('#tool-ledger input[data-f="spent"]', 'Tab'); await sleep(200);
  await page.fill('#tool-ledger input[data-f="sell"]', '45'); await page.press('#tool-ledger input[data-f="sell"]', 'Tab'); await sleep(200);
  const lg = await txt('#tool-ledger');
  check('PROFIT 2: journal: spent 5, sold 45 → +40 Chaos (2 Divine at 20)', /\+2 Divine/.test(lg) && /1 \/ 1/.test(lg), lg.slice(0, 300));
  check('PROFIT 3: the step was journalled by itself, with its cost', rowsN === 1 && spent0 > 0, rowsN + ' ' + spent0);
  await page.click('#navHome'); await paste(ITEM); await sleep(1200);
  // 5.7.0: market check of a replacement — runs by itself for a strong attribute while a resistance is missing
  {
    const BELT = 'Item Class: Belts\nRarity: Rare\nSwap Strap\nHeavy Belt\n--------\nItem Level: 82\n--------\n+100 to maximum Life\n+80 to Armour\n+32 to Strength\n+40% to Cold Resistance\n+35% to Fire Resistance';
    const before = Number(await fetch('http://127.0.0.1:47691/__tradecount').then(r => r.text()));
    await paste(BELT);
    await page.waitForFunction(() => /(Залишити|Замінити|Ризик|Немає висновку|Keep|Replace|Risk|No verdict):/.test((document.querySelector('#swapBody') || {}).textContent || ''), null, { timeout: 20000 }).catch(() => {});
    await sleep(800);
    const sw = await txt('#swapBody');
    const after = Number(await fetch('http://127.0.0.1:47691/__tradecount').then(r => r.text()));
    check('SWAP 1: card appears by itself for the strong Strength (no click) with now / good / bad / Forgemark rows', !(await page.$eval('#swapCard', e => e.classList.contains('hidden'))) && /\+32 to Strength/.test(sw) && (await page.$$('#swapBody .mvrow')).length === 4, sw.slice(0, 300));
    // the mock answers every search with the same listings: the good outcome is not worth more → keep
    check('SWAP 2: verdict from the measured prices, threshold explained, outcome count marked "not a probability"', /Залишити:/.test(sw) && /(Поріг|Threshold)/.test(sw) && /(не ймовірність|not a probability)/.test(sw), sw.slice(0, 400));
    check('SWAP 3: at most 5 trade searches for the item (now + good + bad; identical queries are served from the cache)', after - before <= 5 && after - before >= 2, String(after - before));
    const tl = await page.$eval('#timeline', e => e.innerText);
    check('SWAP 4: the verdict reaches the plan — Strength kept, no Forgemark on it', !/Forgemark (замість|instead of) «\+32 to Strength»/.test(tl) && /(Ринок|Market):/.test(await txt('#itemCard')), tl.slice(0, 200));
    const again = Number(await fetch('http://127.0.0.1:47691/__tradecount').then(r => r.text()));
    await paste(BELT); await sleep(1500);
    check('SWAP 5: the same item again → no new searches (cached)', Number(await fetch('http://127.0.0.1:47691/__tradecount').then(r => r.text())) === again);
    await paste(ITEM); await sleep(1200);
  }
  // "Advice is wrong" report
  await page.click('#fbOpen'); await sleep(300);
  await page.fill('#fbComment', 'Тест: тут має бути Essence of the Body');
  const issueHref = await page.getAttribute('#fbIssue', 'href');
  check('FEEDBACK 1: issue link opens the wrong-advice form with the item and the comment', /^https:\/\/github\.com\/2klight\/POE2-Crafting-Lab\/issues\/new\?template=wrong-advice\.yml/.test(issueHref) && /Kraken%20Track|Faithful/.test(issueHref) && /Essence%20of%20the%20Body/.test(issueHref), issueHref.slice(0, 200));
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 5000 }).catch(() => null), page.click('#fbSave')]);
  let rep = null; if (dl) { try { rep = JSON.parse(readFileSync(await dl.path(), 'utf8')); } catch (e) { /* none */ } }
  check('FEEDBACK 2: saved report has versions, build, item text, plan and the comment', !!rep && rep.format === 'poe2-crafting-lab/feedback' && /Kraken Track/.test(rep.item.raw) && rep.plan.length > 0 && /Essence of the Body/.test(rep.comment) && !!rep.app.version, dl ? dl.suggestedFilename() : 'no download');
  await page.click('#fbClose');
  // compact window: opens with the newest hotkey item (/api/clip/last)
  const TOKEN = await page.evaluate(() => document.querySelector('meta[name=pcl-service]').content);
  await fetch(URL0 + 'api/test/hotkey', { method: 'POST', headers: { 'X-PCL-Token': TOKEN }, body: ITEM });
  const cp = await browser.newPage({ viewport: { width: 460, height: 340 } }); const cpErr = []; cp.on('pageerror', e => cpErr.push(e.message)); cp.on('console', m => { if (m.type() === 'error') cpErr.push(m.text()); });
  await cp.addInitScript(() => { try { localStorage.setItem('pcl-lang', 'uk'); } catch (e) { /* ignore */ } });
  await cp.goto(URL0 + '?view=compact');
  await cp.waitForFunction(() => /Kraken Track/.test((document.querySelector('#compactBox') || {}).textContent || ''), null, { timeout: 10000 }).catch(() => {});
  check('COMPACT 1: compact window titled for the overlay finder and shows the newest item with its next step', (await cp.title()).startsWith('PCL Overlay') && /Kraken Track/.test(await cp.textContent('#compactBox')) && /(Наступний крок|Фінальний крок|Крафт завершено)/.test(await cp.textContent('#compactBox')), (await cp.title()) + ' | ' + (await cp.textContent('#compactBox')).slice(0, 160) + ' | ' + cpErr.join(' / ').slice(0, 300));
  check('COMPACT 2: only the compact panel is visible', await cp.evaluate(() => [...document.querySelectorAll('.top, .toolsnav, #planCard, #itemCard')].every(e => e.getClientRects().length === 0) && document.querySelector('#compactBox').getClientRects().length > 0));
  await cp.close();
  // 5.8.0 mini overlay: the overlay page in the same browser profile follows items pasted in the main window, has a ✕
  // that asks the service to hide it, and never writes the main window's history
  const ov = await ctx0.newPage(); await ov.setViewportSize({ width: 400, height: 240 });
  await ov.goto(URL0 + '?view=compact'); await sleep(800);
  const histBefore = await page.evaluate(() => localStorage.getItem('poe2-crafting-lab-revisions-v4') || '');
  const SYNC = 'Item Class: Boots\nRarity: Rare\nSync Stride\nFaithful Leggings\n--------\nItem Level: 81\n--------\n30% increased Movement Speed\n+30% to Fire Resistance';
  await paste(SYNC);
  await ov.waitForFunction(() => /Sync Stride/.test((document.querySelector('#compactBox') || {}).textContent || ''), null, { timeout: 8000 }).catch(() => {});
  check('OVERLAY 1: a pasted item reaches the overlay window with its next step', /Sync Stride/.test(await ov.textContent('#compactBox')) && /(Наступний крок|Фінальний крок|Крафт завершено)/.test(await ov.textContent('#compactBox')), (await ov.textContent('#compactBox')).slice(0, 160));
  const histAfter = await page.evaluate(() => localStorage.getItem('poe2-crafting-lab-revisions-v4') || '');
  const revs = h => { try { return JSON.parse(h).revisions || []; } catch (e) { return []; } };
  check('OVERLAY 2: the overlay did not add revisions to the main history', revs(histAfter).filter(r => /Sync Stride/.test(r.raw)).length === 1 && revs(histAfter).length === revs(histBefore).length + 1, revs(histBefore).length + ' → ' + revs(histAfter).length);
  const hideReq = ov.waitForRequest(r => /\/api\/overlay\/hide$/.test(r.url()), { timeout: 4000 }).catch(() => null);
  await ov.click('#cpClose');
  check('OVERLAY 3: ✕ asks the service to hide the overlay until the next item', !!(await hideReq));
  if (!ov.isClosed()) await ov.close();
  await paste(ITEM); await sleep(1200); // back to the item the later checks expect
  // 5.8.0 tutorial from the menu
  await page.click('#tourBtn'); await page.waitForSelector('.tour .tourcard', { timeout: 4000 }).catch(() => {});
  const tourN = await page.evaluate(() => (window.PCL.Tutorial._state.list || []).length);
  check('TUTORIAL 1: the menu button opens the tour with its steps', tourN >= 8 && /1 \/ /.test(await txt('.tour .tourcard')), await txt('.tour .tourcard').catch(() => ''));
  for (let i = 1; i < tourN; i++) await page.click('.tour [data-t=next]');
  check('TUTORIAL 2: the last step closes the tour', /(Готово|Done)/.test(await txt('.tour .tourcard')));
  await page.click('.tour .btn.primary'); await sleep(200);
  check('TUTORIAL 3: closed, page usable again', !(await page.$('.tour')));
  await page.click('#tourBtn'); await page.waitForSelector('.tour', { timeout: 4000 }).catch(() => {}); await page.keyboard.press('Escape'); await sleep(150);
  check('TUTORIAL 4: Esc closes it', !(await page.$('.tour')));
  check('COMPACT 3: main window offers the overlay button in the desktop app', !(await page.$eval('#overlayBtn', e => e.classList.contains('hidden'))));
  // 6.2.0: what sells — the guide claims are checked on the trade by the user's click
  await page.click('[data-tool="value"]'); await sleep(300);
  check('VALUE-CLASS 1: 27 item types with a core and a Magic → Rare step', (await page.$$('.vcls')).length === 27 && (await page.$$eval('.vcls .vrare', l => l.every(x => x.textContent.length > 25))));
  check('VALUE-CLASS 3: without the owner key there is no "check all types"; one type can be checked', !(await page.$('[data-vall]')) && !(await page.$eval('[data-vrun="belt"]', b => b.disabled)));
  await page.evaluate(() => { document.querySelector('details[data-v="belt"]').open = true; }); await page.click('[data-vrun="belt"]');
  await page.waitForFunction(() => { const d = JSON.parse(localStorage.getItem('pcl-classvalue-v1') || '{}'); return d.classes && d.classes.belt && Object.keys(d.classes.belt.claims).length === 3 && !!document.querySelector('[data-vrun="belt"]:not([disabled])'); }, null, { timeout: 30000 }).catch(() => {});
  const cv = await page.evaluate(() => JSON.parse(localStorage.getItem('pcl-classvalue-v1') || '{}'));
  check('VALUE-CLASS 2: the result is stored with prices, ratios and verdicts; the page shows it', !!cv.classes && cv.classes.belt.base.chaos === 60 && Object.keys(cv.classes.belt.claims).length === 3 && (await page.$$('details[data-v="belt"] .vtable tr')).length === 5, JSON.stringify(cv).slice(0, 200));
  await page.evaluate(() => { localStorage.removeItem('pcl-classvalue-v1'); PCL.ClassValue.apply(localStorage, null); }); await page.click('#navHome'); await sleep(200);
  writeFileSync(join(DATA, 'owner.key'), 'test-owner\n');
  const ow = await browser.newPage(); await ow.addInitScript(() => localStorage.setItem('pcl-lang', 'uk')); await ow.goto(URL0); await sleep(1500);
  await ow.evaluate(() => { const c = document.querySelector('#wnDlg'); if (c && c.open) c.close(); }); await ow.keyboard.press('Escape'); await ow.click('[data-tool="value"]'); await sleep(300);
  const all = await ow.$('[data-vall]'); if (all) await all.click();
  const ran = await ow.waitForFunction(() => Object.keys((JSON.parse(localStorage.getItem('pcl-classvalue-v1') || '{}').classes) || {}).length > 1, null, { timeout: 40000 }).then(() => true, () => false);
  check('VALUE-CLASS 4: with the owner key file the check of all types is there and goes through the types', !!all && ran);
  await ow.close(); rmSync(join(DATA, 'owner.key'));
  // what's new: a stored older version shows the notes once
  const wn = await browser.newPage();
  await wn.addInitScript(() => { try { localStorage.setItem('pcl-lang', 'uk'); if (!sessionStorage.getItem('x')) { localStorage.setItem('pcl-seen-version', '5.7.0'); sessionStorage.setItem('x', '1'); } } catch (e) { /* ignore */ } });
  await wn.goto(URL0); await sleep(1200);
  const wnText = await wn.evaluate(() => document.querySelector('#wnDlg').open ? document.querySelector('#wnList').textContent : '');
  check('WHATSNEW 1: after an update the notes of the versions since the last seen one are shown', /6\.1\.0/.test(wnText) && /6\.0\.0/.test(wnText) && !/5\.7\.0/.test(wnText), wnText.slice(0, 120));
  await wn.click('#wnOk'); await wn.reload(); await sleep(1000);
  check('WHATSNEW 2: shown once', !(await wn.evaluate(() => document.querySelector('#wnDlg').open)));
  await wn.close();
  const cl = await txt('.costline');
  check('TEST 4: plan total in Chaos with Divine equivalent', /\d+(\.\d+)? Chaos/.test(cl) && /Divine/.test(cl), cl);
  const sc = await page.$$eval('.stepcost', e => e.map(x => x.textContent));
  check('TEST 5: random step shows the cost of one attempt', sc.length > 0 && sc.filter(t => !/Iron Rune/.test(t)).every(t => /(спроба|attempt)/i.test(t)), sc.join(' | '));
  const det = await page.$eval('#timeline .step details.stepmore', e => e.textContent);
  check('TEST 5: expected cost marked unavailable (no probability data)', /Expected cost unavailable/.test(det), det.slice(0, 120));
  // budget
  await page.click('#budgetBox summary');
  await page.fill('#budTotal', '0.5'); await page.dispatchEvent('#budTotal', 'change'); await sleep(500);
  const bud = await txt('#planCard');
  check('TEST 6: over budget shown with the amount', /(понад бюджет|over budget)/i.test(bud), (await txt('.costline')));
  const valueBefore = await txt('.costline');
  const inv = await page.$('#budgetBox .inv[data-id$="exalted"]');
  if (inv) { await inv.fill('5'); await inv.dispatchEvent('change'); await sleep(500); }
  const row = await page.evaluate(() => { const i = document.querySelector('#budgetBox .inv[data-id$="exalted"]'); const tds = i ? i.closest('tr').querySelectorAll('td') : []; return [...tds].map(t => t.textContent); });
  check('TEST 6: inventory lowers what to buy, value unchanged', !!inv && row[5] === '0.00' && Number(row[4]) > 0 && (await txt('.costline')).split('Chaos')[0] === valueBefore.split('Chaos')[0], row.join(' | '));
  await page.fill('#budTotal', ''); await page.dispatchEvent('#budTotal', 'change'); await sleep(300);
  // TEST 2 league switch in the Currency Monitor
  await page.click('#priceChip'); await sleep(500);
  check('Currency Monitor lists Currency with Chaos prices and source', /Exalted Orb/.test(await txt('#tool-prices')) && /poe\.ninja/.test(await txt('#tool-prices')));
  await page.selectOption('#pmLeague', 'Standard');
  await page.waitForFunction(() => /1 Divine = 10/.test(document.querySelector('#pcRate').textContent), null, { timeout: 10000 });
  const mon = await txt('#tool-prices');
  check('TEST 2: league switch → all prices of Standard, no mixing', /Standard/.test(await txt('#pcMeta')) && /ліга Standard|league Standard/.test(mon) && !/Test League ·/.test(await txt('#pcMeta')), await txt('#priceChip'));
  await page.selectOption('#pmLeague', 'Test League');
  await page.waitForFunction(() => /1 Divine = 20/.test(document.querySelector('#pcRate').textContent), null, { timeout: 10000 });
  // TEST 3 outage: upstream down → service serves its last copy marked stale; page shows STALE, not 0
  await fetch('http://127.0.0.1:47691/__down?on=1'); await sleep(1200);
  await page.click('#pmRefresh'); await sleep(1500);
  check('TEST 3: source down → last rate shown as STALE with its time', /STALE/.test(await txt('#pcMeta')) && /1 Divine = 20/.test(await txt('#pcRate')), await txt('#priceChip'));
  // service gone entirely and nothing cached for a new league → Price unavailable (never 0)
  await page.evaluate(() => { localStorage.removeItem('pcl-price-cache-v1:HC Test League'); });
  await page.selectOption('#pmLeague', 'HC Test League'); await sleep(1500);
  check('TEST 3: no saved price → "Price unavailable", not 0', /Price unavailable/.test(await txt('#pcRate')), await txt('#priceChip'));
  await fetch('http://127.0.0.1:47691/__down?on=0');
  await page.selectOption('#pmLeague', 'Test League'); await sleep(1500);

  // TEST 9: database update — check, staging, validation, changelog, activation, rollback
  await page.click('#aboutBtn'); await sleep(800);
  check('About: active built-in database shown', /вбудована|built-in/.test(await txt('#tool-diag')));
  await page.click('#dbCheck');
  await page.waitForSelector('#dbDownload', { timeout: 60000 });
  check('TEST 9: changed RePoE data detected (mods.json)', /mods\.json/.test(await txt('#tool-diag')));
  await page.click('#dbDownload');
  await page.waitForSelector('#dbActivate', { timeout: 240000 });
  const d1 = await txt('#tool-diag');
  check('TEST 9: staged after every check passed (format, references, checksums)', /✓ format/.test(d1) && /✓ pools/.test(d1) && /✓ checksums/.test(d1) && !/✗/.test(d1), d1.slice(0, 200));
  check('TEST 9: short changelog lists the changed tiers', /maximum Life/.test(d1), d1.match(/Змін[^\n]{0,200}/));
  const before = await page.evaluate(() => PCL.Data.ACTIVE_SNAPSHOT);
  await page.click('#dbActivate');
  await page.waitForFunction(() => window.PCL && PCL.Data && PCL.Data.ACTIVE_SNAPSHOT === 'updated', null, { timeout: 30000 });
  check('TEST 9: activation switches to the updated database after reload', before === 'builtin');
  await sleep(800);
  check('TEST 9: item history survives the switch', /Kraken Track/.test(await txt('#itemCard')));
  await page.click('#aboutBtn'); await sleep(800);
  check('About shows the updated database and a previous one for rollback', /оновлена|updated/.test(await txt('#tool-diag')));
  await page.click('#dbRollback');
  await page.waitForFunction(() => window.PCL && PCL.Data && PCL.Data.ACTIVE_SNAPSHOT === 'builtin', null, { timeout: 30000 });
  check('TEST 9: rollback restores the previous (built-in) database', true);
  // a broken snapshot posted directly is refused by the service; the working database stays
  const token = await page.getAttribute('meta[name="pcl-service"]', 'content');
  const bad = await page.evaluate(async t => (await fetch('/api/db/stage', { method: 'POST', headers: { 'X-PCL-Token': t }, body: JSON.stringify({ format: 'poe2-crafting-lab/snapshot', snapshotId: 'bad-1', game: 'poe2', families: [], pools: {}, bases: [], currencies: [] }) })).status, token);
  check('TEST 9: incomplete snapshot refused by the service (422)', bad === 422);
  check('no page errors', !errs.length, errs.join(' | '));
  await page.screenshot({ path: join(root, 'test-results', 'v47-prices.png'), fullPage: false });
} catch (e) { failed++; console.log('FAIL exception: ' + e.message); }
await browser.close(); srv.kill(); mock.kill();
console.log(failed ? failed + ' prices/db e2e checks FAILED' : 'ALL PASSED (prices & database e2e)');
process.exit(failed ? 1 : 0);
