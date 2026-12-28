// 5.1 UI / Hotkey / Settings TZ — browser test against the real local service (tests/.bin/pcl-server -test-hooks).
// The Windows RegisterHotKey + clipboard reader is replaced by the service's test hook: POST /api/test/hotkey delivers
// exactly what the launcher delivers after a hotkey press (the clipboard text). Ctrl+Alt+K plays "taken by another app".
// Usage: node tests/e2e-settings.mjs
import { createRequire } from 'node:module';
import { spawn, execFileSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { rmSync, readFileSync, writeFileSync } from 'node:fs';
const require = createRequire(import.meta.url);
let playwright; try { playwright = require('playwright'); } catch { playwright = require('/opt/npm-tools/node_modules/playwright'); }
const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
let failed = 0, passed = 0; const results = [];
const check = (n, ok, d = '') => { if (ok) passed++; else failed++; results.push([n, ok ? 'PASS' : 'FAIL']); console.log((ok ? 'PASS ' : 'FAIL ') + n + (d ? ' — ' + String(d).slice(0, 220) : '')); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const bin = join(here, '.bin', 'pcl-server');
execFileSync('/usr/local/go/bin/go', ['build', '-o', bin, './cmd/pcl-server'], { cwd: join(root, 'windows') });
const DATA = '/tmp/pcl-e2e-set-' + process.pid; rmSync(DATA, { recursive: true, force: true });
const ADDR = '127.0.0.1:47697', URL0 = 'http://' + ADDR + '/', TOKEN = 'e2e-token';
let srv;
const start = () => { srv = spawn(bin, ['-page', join(root, 'dist', 'poe2-crafting-lab.html'), '-data', DATA, '-ninja', 'http://127.0.0.1:9', '-addr', ADDR, '-token', TOKEN, '-test-hooks'], { stdio: 'ignore' }); };
const stop = async () => { srv.kill(); await sleep(400); };
const press = text => fetch(URL0 + 'api/test/hotkey', { method: 'POST', headers: { 'X-PCL-Token': TOKEN }, body: text }).then(r => r.json());
start(); await sleep(900);
const browser = await playwright.chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
const page = await ctx.newPage();
await page.addInitScript(() => { try { if (!localStorage.getItem('pcl-lang')) localStorage.setItem('pcl-lang', 'uk'); localStorage.setItem('pcl-key-check', '99.0.0'); } catch (e) { /* ignore */ } });
const errs = []; page.on('pageerror', e => errs.push(e.message));
const txt = s => page.textContent(s);
const toast = async () => { await sleep(250); return txt('#toast'); };
const H = 'Item Class: Boots\nRarity: Rare\nKraken Track\nFaithful Leggings\n--------\nItem Level: 81\n--------\n';
const A = H + ['30% increased Movement Speed', '+37% to Cold Resistance'].join('\n');
const B = A + '\n+125 to maximum Life';
try {
  await page.goto(URL0); await sleep(1200);
  // ---------------- TEST 1 — the old 5.0 market panel stays removed; 5.6 Market Valuation card is the only one
  const html = await page.content();
  check('TEST 1: old 5.0 market panel absent (no comparables dialog/buttons); 5.6 valuation card present', !/marketCard|marketDlg|ADD COMPARABLE|CALCULATE CRAFT PROFIT/.test(html) && /id="mvCard"/.test(html));
  // ---------------- TEST 2 — hotkey → clipboard → item
  let r = await press(A);
  await page.waitForFunction(() => /Вставка <b>#1|Вставка #1/.test(document.querySelector('#revline').innerHTML) || /#1/.test(document.querySelector('#revline').textContent), null, { timeout: 8000 });
  check('TEST 2: hotkey press → the copied item is loaded and recognised', r.pages === 1 && (await page.inputValue('#raw')) === A && /Предмет розпізнано/.test(await toast()), JSON.stringify(r));
  check('TEST 2: plan and progress built from it', !(await page.$eval('#planCard', e => e.classList.contains('hidden'))) && /2\/3|1\/3/.test(await txt('#progress')));
  await press('');
  check('TEST 2: empty clipboard → short message, item unchanged', /порожній/.test(await toast()) && (await page.inputValue('#raw')) === A);
  await press('hello world');
  check('TEST 2: clipboard text that is not an item → short message', /не предмет PoE 2/.test(await toast()));
  // ---------------- TEST 3 — item state replaced as one revision
  await press(B); await sleep(1500);
  const rev = await txt('#revline'), item = await txt('#itemCard'), prog = await txt('#progressCard');
  check('TEST 3: new scan replaces the previous version (revision #2), mods + P/S + progress + plan together', /#2/.test(rev) && /maximum Life/.test(item) && /P 2\/3/.test(item) && /#2/.test(await txt('#planNote')) && prog.length > 0, rev);
  // two scans in quick succession: the last one wins (older analysis never overwrites the newer)
  const C = B + '\n+33% to Fire Resistance';
  await press(B.replace('+37%', '+36%')); await press(C); await sleep(2000);
  check('TEST 3: rapid scans — the newest item stays current', (await page.inputValue('#raw')) === C && /Fire Resistance/.test(await txt('#itemCard')) && /Fire Resistance/.test(await txt('#planCard')) || /Fire Resistance/.test(await txt('#itemCard')));
  // ---------------- TEST 5 / TEST 2 — Settings: hotkey + palette
  await page.click('#settingsBtn'); await sleep(300);
  let st = await txt('#settingsBody');
  check('Settings window opens from the header: current hotkey, status Active, three palettes, Save / Cancel / Reset', /Alt\+G/.test(st) && /працює/.test(st) && ['Workshop Green', 'Dark Amber', 'Dark Blue', 'Зберегти', 'Скасувати', 'Повернути стандартну', 'Скинути налаштування'].every(x => st.includes(x)) && !/Save|Cancel|Reset/.test(st) && (await txt('#setTitle')) === 'Налаштування');
  await page.click('#hkRecord'); await page.keyboard.press('Control+C'); await sleep(150);
  check('Hotkey: reserved combination rejected (Ctrl+C = game item copy)', /використовує система або гра/.test(await txt('#settingsBody')));
  await page.click('#hkRecord'); await page.keyboard.press('Shift+V'); await sleep(150);
  check('Hotkey: a combination without Ctrl/Alt/Win is rejected', /Потрібен модифікатор/.test(await txt('#settingsBody')));
  await page.click('#hkRecord'); await page.keyboard.press('Control+Alt+K'); await sleep(150); await page.click('#setSave'); await sleep(400);
  st = await txt('#settingsBody');
  check('Hotkey: conflict with another program → Conflict message, previous key stays active', /зайняла інша програма/.test(st) && /Alt\+G/.test(await txt('#hkCurrent')), st.slice(0, 200));
  await page.click('#hkRecord'); await page.keyboard.press('Alt+F9'); await sleep(150);
  await page.click('[data-theme-card="blue"]'); await sleep(150);
  const accBlue = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--a60').trim());
  await page.click('#setSave'); await sleep(500);
  const s1 = await fetch(URL0 + 'api/settings', { headers: { 'X-PCL-Token': TOKEN } }).then(r => r.json());
  check('Hotkey changed in Settings: saved by the service and registered (Active)', s1.settings.hotkey === 'Alt+F9' && s1.hotkey.status === 'active' && /Alt\+F9/.test(await toast()), JSON.stringify(s1.hotkey));
  check('Palette switched: Dark Blue applied through the shared CSS variables', (await page.getAttribute('html', 'data-theme')) === 'blue' && accBlue !== '' && s1.settings.theme === 'blue');
  r = await press(A); await sleep(1200);
  check('TEST 2: after the change the scan still works', r.pages === 1 && (await page.inputValue('#raw')) === A);
  // Cancel reverts a palette preview
  await page.click('#settingsBtn'); await sleep(200); await page.click('[data-theme-card="amber"]'); await sleep(100);
  const prev = await page.getAttribute('html', 'data-theme'); await page.click('#setCancel'); await sleep(200);
  check('Cancel discards the preview (palette back to the saved one)', prev === 'amber' && (await page.getAttribute('html', 'data-theme')) === 'blue');
  // manual paste still works
  await page.evaluate(x => { const ta = document.querySelector('#raw'); const dt = new DataTransfer(); dt.setData('text/plain', x); ta.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true })); }, B); await sleep(1200);
  check('Manual Ctrl+V paste still replaces the item', (await page.inputValue('#raw')) === B && /maximum Life/.test(await txt('#itemCard')));
  // ---------------- restart: settings kept (settings.json + localStorage)
  await stop(); start(); await sleep(900);
  await page.reload(); await sleep(1500);
  const s2 = await fetch(URL0 + 'api/settings', { headers: { 'X-PCL-Token': TOKEN } }).then(r => r.json());
  check('TEST 5: after an app restart the hotkey and palette are kept', s2.settings.hotkey === 'Alt+F9' && s2.settings.theme === 'blue' && (await page.getAttribute('html', 'data-theme')) === 'blue');
  const saved = JSON.parse(readFileSync(join(DATA, 'settings.json'), 'utf8'));
  check('Settings live in settings.json in the data folder (survives app updates)', saved.hotkey === 'Alt+F9' && saved.theme === 'blue');
  // window closed when the key is pressed → the event waits for the next window
  const p2 = await ctx.newPage(); await page.close(); await sleep(600);
  const rr = await fetch(URL0 + 'api/test/hotkey', { method: 'POST', headers: { 'X-PCL-Token': TOKEN }, body: A }).then(r => r.json());
  await p2.goto(URL0); await sleep(1500);
  check('Hotkey with no window open: the next window opens with that item', rr.pages === 0 && (await p2.inputValue('#raw')) === A, JSON.stringify(rr));
  // reset
  await p2.click('#settingsBtn'); await sleep(200);
  p2.once('dialog', d => d.accept()); await p2.click('#setResetAll'); await sleep(500);
  const s3 = await fetch(URL0 + 'api/settings', { headers: { 'X-PCL-Token': TOKEN } }).then(r => r.json());
  check('Reset Settings → defaults (Alt+G, Workshop Green, Active)', s3.settings.hotkey === 'Alt+G' && s3.settings.autoCopy === true && s3.settings.theme === 'workshop' && s3.hotkey.status === 'active' && (await p2.getAttribute('html', 'data-theme')) === null);
  await p2.keyboard.press('Escape');
  // ---------------- TEST 4 — layout at wide, 1000 px and 700 px
  for (const [w, label] of [[1440, 'wide'], [1000, '1000px'], [700, '700px']]) {
    await p2.setViewportSize({ width: w, height: 900 }); await sleep(300);
    const m = await p2.evaluate(() => {
      const r = s => document.querySelector(s).getBoundingClientRect();
      const nav = r('#toolsNav'), main = r('.mainarea'), cols = [...document.querySelectorAll('.appgrid > .col')].map(c => c.getBoundingClientRect());
      return { over: document.documentElement.scrollWidth - innerWidth, navVertical: nav.height > nav.width, navLeft: nav.right <= main.left + 1, colsSide: cols.length === 2 && cols[1].left >= cols[0].right - 1, colsStack: cols.length === 2 && cols[1].top >= cols[0].bottom - 1, headerH: r('.top').height };
    });
    const ok = m.over <= 1 && (w === 1440 ? m.navVertical && m.navLeft && m.colsSide : w === 1000 ? !m.navVertical && m.colsSide : !m.navVertical && m.colsStack);
    check('TEST 4: layout ' + label + ' (' + (w === 1440 ? 'left rail + two columns' : w === 1000 ? 'horizontal nav, two columns' : 'horizontal nav, stacked columns') + '), no horizontal scroll', ok, JSON.stringify(m));
  }
  await p2.setViewportSize({ width: 1440, height: 900 });
  // sidebar opens a tool in the work area, "Крафт" returns
  await p2.click('#toolsNav [data-tool="explorer"]'); await sleep(400);
  const wsOpen = await p2.evaluate(() => !document.querySelector('#workspace').classList.contains('hidden') && getComputedStyle(document.querySelector('.appgrid')).display === 'none');
  await p2.click('#navHome'); await sleep(300);
  check('Tool opens in the work area (one at a time); «Крафт» returns to the item', wsOpen && (await p2.evaluate(() => getComputedStyle(document.querySelector('.appgrid')).display !== 'none' && document.querySelector('#navHome').classList.contains('on'))));
  // main screen: explanations only on demand
  const visible = await p2.evaluate(() => [...document.querySelectorAll('.qreason')].some(e => e.offsetParent !== null) || (document.querySelector('#planAdvanced') && document.querySelector('#planAdvanced').open));
  await p2.click('#whyToggle'); await sleep(200);
  const shown = await p2.evaluate(() => [...document.querySelectorAll('.qreason')].some(e => e.offsetParent !== null));
  check('TEST 6 / P4: reasons and engine notes hidden until «Чому?» / «Докладніше»', !visible && shown);
  check('Header: version and database status', new RegExp('v' + require('../package.json').version.replace(/\./g, '\\.')).test(await p2.textContent('.top')) && /RePoE|PoE 2/.test(await p2.textContent('#dataBadge')));
  // English
  await p2.selectOption('#lang', 'en'); await sleep(600); await p2.click('#settingsBtn'); await sleep(200);
  const en = await p2.textContent('#settingsBody');
  check('English: Settings translated, game names untranslated', /Item key/.test(en) && /Colour palette/.test(en) && !/[А-Яа-яІіЇїЄє]/.test(en));
  await p2.keyboard.press('Escape');
  check('No page errors', errs.length === 0, errs.join(' | '));
} catch (e) { check('run', false, e.stack); }
await browser.close(); srv.kill();
if (process.env.PCL_RESULTS) writeFileSync(process.env.PCL_RESULTS, JSON.stringify(results));
console.log(`\n${passed}/${passed + failed} settings / hotkey / layout e2e checks passed`);
process.exit(failed ? 1 : 0);
