// Browser test of the desktop flow: the real local service (windows/internal/service, built as tests/.bin/pcl-server)
// in front of a MOCK poe.ninja / RePoE (tests/mock-upstream.mjs, synthetic prices). Covers TEST 1, 2, 3, 4, 6 and 9 in the UI.
// Usage: node tests/e2e-prices-db.mjs [repoeDirWithAChange]
import { createRequire } from 'node:module';
import { spawn, execFileSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { rmSync, existsSync } from 'node:fs';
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
const startServer = () => { srv = spawn(bin, ['-page', join(root, 'dist', 'poe2-crafting-lab.html'), '-data', DATA, '-ninja', 'http://127.0.0.1:47691', '-repoe', 'http://127.0.0.1:47691/repoe/', '-trade', 'http://127.0.0.1:47691', '-addr', '127.0.0.1:47698', '-gap', '1ms', '-ttl', '1s'], { stdio: 'ignore' }); };
startServer();
await sleep(900);
const URL0 = 'http://127.0.0.1:47698/';
const browser = await playwright.chromium.launch();
const page = await browser.newPage({ viewport: { width: 1400, height: 1000 } });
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
  check('PRICE 4: final socket step shown with its badge and noted in the price', /Greater Iron Rune/.test(await txt('#timeline')) && /(Фінал|Final)/.test(await txt('#timeline')) && /(Руна|rune)/i.test(pb));
  await paste(ITEM); await sleep(1500);
  check('PRICE 5: unfinished item → no price card', await page.$eval('#priceCard', e => e.classList.contains('hidden')));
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
