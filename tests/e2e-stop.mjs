// 7.9.0 — the stop advice: the plan is hidden on a bad item, opens on request, the mark on the chain, coach, overlay, assistant.
// Runs against the real local service. Usage: node tests/e2e-stop.mjs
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
const DATA = '/tmp/pcl-e2e-st-' + process.pid, ADDR = '127.0.0.1:47704', U = 'http://' + ADDR + '/'; rmSync(DATA, { recursive: true, force: true });
let srv; const start = async () => { srv = spawn(bin, ['-page', join(root, 'dist', 'poe2-crafting-lab.html'), '-data', DATA, '-ninja', 'http://127.0.0.1:9', '-addr', ADDR, '-token', 't', '-test-hooks'], { stdio: 'ignore' }); await sleep(900); };
await start(); const browser = await playwright.chromium.launch(); const errs = [];
const open = async (w = 1440, h = 1000, lang = 'uk') => { const c = await browser.newContext({ viewport: { width: w, height: h } }), p = await c.newPage(); p.on('pageerror', e => errs.push(e.message)); await p.addInitScript(l => { if (!localStorage.getItem('pcl-lang')) localStorage.setItem('pcl-lang', l); localStorage.setItem('pcl-key-check', '99.0.0'); localStorage.setItem('pcl-tutorial-v1', 'done'); localStorage.setItem('pcl-seen-version', '99.0.0'); }, lang); await p.goto(U); await sleep(1300); return p; };
const T = (r, m, n = 'Kraken Track') => `Item Class: Boots\nRarity: ${r}\n${r === 'Rare' ? n + '\n' : ''}Faithful Leggings\n--------\nItem Level: 81\n--------\n${m.join('\n')}`;
const BAD = ['20% increased Movement Speed', '+80 to maximum Life', '+28% to Fire Resistance'], MID = ['30% increased Movement Speed', '+20 to maximum Mana', '+12 to Strength', '+10% to Fire Resistance'], GOOD = ['30% increased Movement Speed', '+38% to Fire Resistance'];
const put = async (p, t) => { await p.evaluate(x => PCL.UI.ingest(x, 'paste'), t); await sleep(500); }, vis = (p, s) => p.evaluate(q => { const e = document.querySelector(q); return !!e && e.offsetParent !== null; }, s);
try {
  for (const [lang, stop, show, not] of [['uk', /Далі ресурси не витрачайте/, /Показати план усе одно/, /[ыэъё]/i], ['en', /Do not spend more on this item/, /Show the plan anyway/, /[А-Яа-яІіЇїЄє]/]]) for (const skin of ['new', 'old']) {
    const N = lang + ' ' + skin + ': ', p = await open(1440, 1000, lang); await p.evaluate(s => PCL.Skin.apply(s), skin); await put(p, T('Rare', BAD));
    const box = await p.innerText('#haltBox'); check('ST1 ' + N + 'all T4: the stop instead of the plan', stop.test(box) && show.test(box) && !not.test(box) && !(await vis(p, '#timeline')) && !(await vis(p, '#tabs')) && !(await vis(p, '#totals')) && !(await vis(p, '.nbrail')), box);
    check('ST1 ' + N + 'the verdict is D and no next step is offered', (await p.innerText('.ivgrade')) === 'D' && !(await vis(p, '.nextaction')));
    await p.click('#haltBox [data-halt]'); await sleep(300); check('ST2 ' + N + 'the button opens the plan', await vis(p, '#timeline') && (await p.$$('#timeline .step')).length > 2);
    await put(p, T('Rare', BAD.concat(['+20 to maximum Mana']))); check('ST2 ' + N + 'the same item one step later stays open', await vis(p, '#timeline'));
    await p.click('#haltBox [data-halt]'); await sleep(200); check('ST2 ' + N + 'and can be hidden again', !(await vis(p, '#timeline')));
    await put(p, T('Rare', MID, 'Doom Track')); const line = await p.$$eval('.haltline', a => a.length); check('ST3 ' + N + 'one good mod: the plan is there, the stop is marked before a later step', await vis(p, '#timeline') && !(await vis(p, '#haltBox')) && line > 0 && (skin === 'old' || (await p.$$('.nbstop')).length === 1), line);
    await put(p, T('Rare', GOOD, 'Gale Track')); check('ST4 ' + N + 'good mods: no stop anywhere', !(await vis(p, '#haltBox')) && !(await p.$('.haltline')) && !(await p.$('.nbstop')) && await vis(p, '#timeline'));
    await put(p, T('Rare', BAD, 'Bad Track')); await p.evaluate(() => PCL.ToolsUI.open('coach')); await sleep(300); check('ST5 ' + N + 'the coach says stop too', stop.test(await p.innerText('#tool-coach')) && !(await p.$('#tool-coach .coach-step'))); await p.click('#tool-coach [data-halt]'); await sleep(300); check('ST5 ' + N + 'and leads on when asked', !!(await p.$('#tool-coach .coach-step')));
    await p.click('#asFab'); await p.fill('#asIn', lang === 'uk' ? 'чи варто продовжувати крафт?' : 'should I continue?'); await p.press('#asIn', 'Enter'); await sleep(250); check('ST6 ' + N + 'the assistant agrees', (lang === 'uk' ? /Ні, зупиніться/ : /No, stop here/).test(await p.innerText('#asLog .asmsg.bot >> nth=-1'))); await p.context().close();
  }
  { const p = await open(400, 820, 'uk'); await put(p, T('Rare', BAD)); check('ST7 a narrow window does not scroll sideways', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); await p.context().close(); }
  { const c = await browser.newContext({ viewport: { width: 420, height: 520 } }), p = await c.newPage(); p.on('pageerror', e => errs.push(e.message)); await p.addInitScript(() => localStorage.setItem('pcl-lang', 'uk')); await p.goto(U + '?view=compact'); await sleep(1200); await put(p, T('Rare', BAD)); const t = await p.innerText('#compactBox'); check('ST8 the overlay: drop, what to do, no step', /Кинути|Покинути|Киньте/.test(t) && /Продайте предмет/.test(t) && !(await p.$('.cpstep')), t); await c.close(); }
  check('no page errors', !errs.length, errs);
} catch (e) { check('exception: ' + e.message.slice(0, 300), false); }
await browser.close(); srv.kill(); rmSync(DATA, { recursive: true, force: true });
console.log(failed ? failed + ' stop advice e2e checks FAILED' : passed + '/' + passed + ' stop advice e2e checks passed'); process.exit(failed ? 1 : 0);
