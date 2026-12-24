// 7.8.0 — the loot filters page: choose a stage, open a filter, both languages, both interfaces, a narrow window.
// Runs against the real local service. Usage: node tests/e2e-filters.mjs
import { createRequire } from 'node:module';
import { spawn, execFileSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { rmSync } from 'node:fs';
const require = createRequire(import.meta.url);
let playwright; try { playwright = require('playwright'); } catch { playwright = require('/opt/npm-tools/node_modules/playwright'); }
const here = dirname(fileURLToPath(import.meta.url)), root = join(here, '..');
let failed = 0, passed = 0;
const check = (n, ok, d = '') => { if (ok) passed++; else failed++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (ok || d === '' ? '' : ' — ' + JSON.stringify(d).slice(0, 300))); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const bin = join(here, '.bin', 'pcl-server'); execFileSync('/usr/local/go/bin/go', ['build', '-o', bin, './cmd/pcl-server'], { cwd: join(root, 'windows') });
const DATA = '/tmp/pcl-e2e-lf-' + process.pid, ADDR = '127.0.0.1:47703', U = 'http://' + ADDR + '/'; rmSync(DATA, { recursive: true, force: true });
let srv; const start = async () => { srv = spawn(bin, ['-page', join(root, 'dist', 'poe2-crafting-lab.html'), '-data', DATA, '-ninja', 'http://127.0.0.1:9', '-addr', ADDR, '-token', 't', '-test-hooks'], { stdio: 'ignore' }); await sleep(900); };
await start(); const browser = await playwright.chromium.launch(); const errs = [];
const open = async (w = 1440, h = 1000, lang = 'uk') => { const c = await browser.newContext({ viewport: { width: w, height: h } }), p = await c.newPage(); p.on('pageerror', e => errs.push(e.message)); await p.addInitScript(l => { if (!localStorage.getItem('pcl-lang')) localStorage.setItem('pcl-lang', l); localStorage.setItem('pcl-key-check', '99.0.0'); localStorage.setItem('pcl-tutorial-v1', 'done'); localStorage.setItem('pcl-seen-version', '99.0.0'); }, lang); await p.goto(U); await sleep(1300); return p; };
const go = async (p, st) => { await p.click('#toolsNav [data-tool="filters"]'); await sleep(200); if (st) await p.click('.lfstages [data-stage="' + st + '"]'); };
try {
  for (const [lang, title, open1] of [['uk', 'Лут-фільтри', 'Відкрити'], ['en', 'Loot filters', 'Open']]) {
    const p = await open(1440, 1000, lang), out = []; p.on('request', r => { if (/pathofexile|filterblade|poe2filter/.test(r.url())) out.push(r.url()); });
    await go(p); check('LF1 ' + lang + ' the menu opens the page', (await p.innerText('#wsTitle')).trim() === title && (await p.$$('.lfladder li')).length === 7 && (await p.$$('.lfgrid:not(.sites) .lfcard')).length === 11 && (await p.$$('.lfgrid.sites .lfcard')).length === 5);
    check('LF1 ' + lang + ' the beginner level is marked, soft first, strictest last', /Semi-Strict/.test(await p.innerText('.lfladder li.rec')) && /^Soft/.test(await p.innerText('.lfladder li:first-child')) && /Uber Plus/.test(await p.innerText('.lfladder li:last-child')));
    for (const [st, lvl] of [['first', 'Soft'], ['campaign', 'Semi-Strict'], ['maps', 'Strict'], ['late', 'Very Strict'], ['farm', 'Uber Strict']]) { await p.click('.lfstages [data-stage="' + st + '"]'); const r = await p.evaluate(() => [document.querySelector('.lfladder li.rec .lfplate').textContent, document.querySelectorAll('.lfladder li.rec').length, document.querySelectorAll('.lfgrid:not(.sites) .lfcard').length, document.querySelectorAll('.lflist li').length]); check('LF2 ' + lang + ' stage ' + st + ' → ' + lvl, r[0] === lvl && r[1] === 1 && r[2] >= 1 && (r[3] > 0) === ['first', 'campaign'].includes(st), r); }
    await p.reload(); await sleep(900); await go(p); check('LF3 ' + lang + ' the stage is remembered', (await p.getAttribute('.lfstages [data-stage="farm"]', 'aria-pressed')) === 'true'); await p.click('.lfh [data-stage=""]'); check('LF3 ' + lang + ' "show all" clears it', (await p.$$('.lfstages .on')).length === 0 && (await p.$$('.lfgrid:not(.sites) .lfcard')).length === 11);
    const l = await p.$$eval('#tool-filters a', a => a.map(x => [x.href, x.target, x.rel, x.getAttribute('aria-label')])); check('LF4 ' + lang + ' ' + l.length + ' links: https, a new tab, a name for a screen reader', l.length === 31 && l.every(x => x[0].startsWith('https://') && x[1] === '_blank' && /noopener/.test(x[2]) && x[3].length > 8), l.find(x => !x[0].startsWith('https://')));
    check('LF4 ' + lang + ' the page asks nothing from those sites by itself', !out.length, out); const t = await p.innerText('#tool-filters'); check('LF5 ' + lang + ' one language', lang === 'en' ? !/[А-Яа-яІіЇїЄє]/.test(t) : !/[ыэъё]/i.test(t) && /[іїє]/.test(t));
    await p.click('#asFab'); await p.fill('#asIn', lang === 'uk' ? 'який лут фільтр взяти?' : 'which loot filter should I use?'); await p.press('#asIn', 'Enter'); await sleep(250); await p.click('#asClose'); await p.click('#navHome'); await p.click('#asFab'); await p.click('#asLog .asacts button >> nth=-1'); await sleep(250); check('LF6 ' + lang + ' the assistant leads here', (await p.evaluate(() => PCL.ToolsUI.state.active)) === 'filters'); await p.context().close();
  }
  { const p = await open(390, 800, 'uk'); await p.evaluate(() => PCL.ToolsUI.open('filters')); await sleep(300); check('LF7 a narrow window does not scroll sideways', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); await p.evaluate(() => PCL.Skin.apply('old')); await sleep(200); check('LF7 the classic interface shows it too', (await p.$$('.lfladder li')).length === 7); await p.context().close(); }
  check('no page errors', !errs.length, errs);
} catch (e) { check('exception: ' + e.message.slice(0, 300), false); }
await browser.close(); srv.kill(); rmSync(DATA, { recursive: true, force: true });
console.log(failed ? failed + ' loot filter e2e checks FAILED' : passed + '/' + passed + ' loot filter e2e checks passed'); process.exit(failed ? 1 : 0);
