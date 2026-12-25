// 7.7.0 — the chat with the assistant: questions, buttons under the answers, a disagreement becomes a report, nothing is sent by itself.
// Runs against the real local service. Usage: node tests/e2e-assistant.mjs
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
const DATA = '/tmp/pcl-e2e-as-' + process.pid, ADDR = '127.0.0.1:47701', U = 'http://' + ADDR + '/'; rmSync(DATA, { recursive: true, force: true });
let srv; const start = async () => { srv = spawn(bin, ['-page', join(root, 'dist', 'poe2-crafting-lab.html'), '-data', DATA, '-ninja', 'http://127.0.0.1:9', '-addr', ADDR, '-token', 't', '-test-hooks'], { stdio: 'ignore' }); await sleep(900); };
await start(); const browser = await playwright.chromium.launch(); const errs = [];
const open = async (w = 1440, h = 1000, lang = 'uk') => { const c = await browser.newContext({ viewport: { width: w, height: h } }), p = await c.newPage(); p.on('pageerror', e => errs.push(e.message)); await p.addInitScript(l => { if (!localStorage.getItem('pcl-lang')) localStorage.setItem('pcl-lang', l); localStorage.setItem('pcl-key-check', '99.0.0'); localStorage.setItem('pcl-tutorial-v1', 'done'); localStorage.setItem('pcl-seen-version', '99.0.0'); }, lang); await p.goto(U); await sleep(1300); return p; };
const I = (cls, r, n, b, l, m, x = '') => `Item Class: ${cls}\nRarity: ${r}\n${n ? n + '\n' : ''}${b}\n--------\nItem Level: ${l}\n--------\n${m.join('\n')}${x}`;
const paste = async (p, t) => { await p.evaluate(x => { const ta = document.querySelector('#raw'), dt = new DataTransfer(); dt.setData('text/plain', x); ta.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })); }, t); await sleep(900); };
const vis = (p, s) => p.evaluate(q => [...document.querySelectorAll(q)].filter(e => e.offsetParent !== null || getComputedStyle(e).position === 'fixed' && e.getClientRects().length).length, s);
const RARE = I('Boots', 'Rare', 'Kraken Track', 'Faithful Leggings', 81, ['30% increased Movement Speed', '+25 to maximum Life', '+45 to maximum Mana', '+12% to Fire Resistance', '+38% to Cold Resistance', '+14 to Intelligence']);
const RING = I('Rings', 'Rare', 'Grim Loop', 'Sapphire Ring', 80, ['+119 to maximum Life', '+39% to Fire Resistance', '+35% to Lightning Resistance']);
const say = async (p, t) => { await p.fill('#asIn', t); await p.press('#asIn', 'Enter'); await sleep(250); }, last = p => p.evaluate(() => [...document.querySelectorAll('#asLog .asmsg.bot')].pop().innerText);
try {
  for (const [lang, W] of [['uk', { ask: 'Запитати', first: 'Вставте предмет|вставте предмет', why: 'чому прибираємо інтелект', rep: 'Скарга готова', no: 'не згоден', keep: 'Залишити цей мод' }], ['en', { ask: 'Ask', first: 'Paste an item', why: 'why replace the intelligence', rep: 'Your report is ready', no: 'I disagree', keep: 'Keep this mod' }]]) {
    const p = await open(1440, 1000, lang), out = []; p.on('request', r => { if (!r.url().startsWith(U) && !/^(data|blob):/.test(r.url())) out.push(r.url()); });
    check('AS1 ' + lang + ' the button is there, the chat is closed', (await p.innerText('#asFab')).trim() === W.ask && (await vis(p, '#asBox')) === 0);
    await p.click('#asFab'); check('AS1 ' + lang + ' without an item it says what to do', new RegExp(W.first).test(await last(p)) && await p.evaluate(() => document.activeElement.id === 'asIn'));
    await paste(p, RARE); await say(p, W.why); check('AS2 ' + lang + ' the answer is about the very mod, the new item is announced', /\+14 to Intelligence/.test(await last(p)) && (await p.$$('#asLog .asnew')).length === 1, await last(p));
    const marked = () => p.evaluate(() => PCL.UI.state.an.strategies[PCL.UI.state.an.recommended].steps.filter(s => s.removes && /Intelligence/.test(PCL.UI.state.an.item.mods[s.removes.index].lines[0])).length), b = await marked();
    await p.click('#asLog button:has-text("' + W.keep + '")'); await sleep(500); check('AS3 ' + lang + ' "keep this mod" changes the plan at once', b > 0 && (await marked()) === 0, [b, await marked()]);
    await say(p, W.no); check('AS4 ' + lang + ' a disagreement asks for the details', (await p.evaluate(() => PCL.AssistantUI.state.wait)) === true);
    out.length = 0; await say(p, 'Regal <img src=x onerror=alert(1)>'); const link = await p.getAttribute('#asLog [data-r="open"]', 'href'), href = decodeURIComponent(link.replace(/\+/g, ' '));
    check('AS4 ' + lang + ' the link is short enough for GitHub and for Windows, also after the sign-in page has wrapped it', link.length <= 2000 && encodeURIComponent(link).length < 4500, link.length);
    check('AS4 ' + lang + ' the next message becomes the report with the item and the plan', (await last(p)).includes(W.rep) && href.startsWith('https://github.com/2klight/POE2-Crafting-Lab/issues/new') && href.includes('Kraken Track') && href.includes('Regal <img') && href.includes(W.why), href.slice(0, 200));
    check('AS4 ' + lang + ' nothing is sent before the button is pressed; the text is shown as text', !out.some(u => /github/.test(u)) && (await p.$$('#asLog img')).length === 0, out);
    await p.context().grantPermissions(['clipboard-read', 'clipboard-write']); await p.evaluate(() => { window.__o = []; document.addEventListener('click', e => { const x = e.target.closest('a[href^="https"]'); if (x) { window.__o.push(x.href); e.preventDefault(); } }, true); const f = window.fetch; window.fetch = (u, o) => String(u).endsWith('/api/open') ? Promise.resolve(new Response(null, { status: 204 })) : f(u, o); });
    await p.evaluate(() => navigator.clipboard.writeText('-')); await p.click('#asLog [data-r="open"]'); await sleep(300); const note = await p.innerText('#asLog [data-r="note"] >> nth=-1'), clip = await p.evaluate(() => navigator.clipboard.readText());
    check('AS4 ' + lang + ' the button says what to do next; the full report is copied when the link could not take it all', /Create/.test(note) && (/Ctrl\+V/.test(note) ? /Kraken Track/.test(clip) && /Regal <img/.test(clip) && /Plan/.test(clip) : clip === '-'), [note, clip.slice(0, 100)]);
    await p.click('#asLog [data-r="copy"]'); await sleep(200); check('AS4 ' + lang + ' the copy button gives readable text with the answer the player disagreed with', /^\*\*Regal/.test(await p.evaluate(() => navigator.clipboard.readText())) && /\n< /.test(await p.evaluate(() => navigator.clipboard.readText())));
    await say(p, W.no); await say(p, W.no); check('AS4 ' + lang + ' "I disagree" twice is not a report', (await p.$$('#asLog .asrep')).length === 1); await say(p, lang === 'uk' ? 'ні, не треба' : 'cancel'); check('AS4 ' + lang + ' it can be called off', (await p.$$('#asLog .asrep')).length === 1 && !(await p.evaluate(() => PCL.AssistantUI.state.wait)));
    const [dl] = await Promise.all([p.waitForEvent('download'), p.click('#asLog [data-r="save"]')]); check('AS4 ' + lang + ' the report file', /^poe2-advice-.*\.json$/.test(dl.suggestedFilename()));
    await p.keyboard.press('Escape'); check('AS5 ' + lang + ' Esc closes it, the talk stays', (await vis(p, '#asBox')) === 0); await p.click('#asFab'); check('AS5 ' + lang + ' reopened with the same talk', (await p.$$('#asLog .asmsg')).length > 5);
    await p.click('#asClose'); await paste(p, RING); await p.click('#timeline > .step.sel .asstep'); await sleep(300); check('AS6 ' + lang + ' "ask about this step" opens the chat with the answer', (await vis(p, '#asBox')) === 1 && (await p.$$('#asLog .aschips button')).length >= 2, await last(p));
    const n = (await p.$$('#asLog .asmsg.user')).length; await p.click('#asLog .aschips button'); await sleep(250); check('AS6 ' + lang + ' a suggested question is asked with one click', (await p.$$('#asLog .asmsg.user')).length === n + 1);
    // an item pasted while the chat is open goes to the app, not into the text field
    await p.focus('#asIn'); await p.evaluate(x => { const dt = new DataTransfer(); dt.setData('text/plain', x); document.activeElement.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })); }, RARE); await sleep(700); check('AS7 ' + lang + ' Ctrl+V of an item inside the chat analyses it', (await p.evaluate(() => PCL.UI.state.an.item.itemClass)) === 'Boots' && (await p.inputValue('#asIn')) === '');
    await p.context().close();
  }
  { // every button under an answer does what it says, with real clicks
    const p = await open(1440, 1000, 'en'); await paste(p, I('Boots', 'Magic', '', 'Faithful Leggings', 81, ['30% increased Movement Speed'])); await p.click('#asFab');
    await say(p, 'why the essence?'); const n = await p.evaluate(() => PCL.AssistantUI.state.last.step); await p.click('#asLog button:has-text("Show the step")'); await sleep(400); check('AS10 "Show the step" selects that very step', n > 0 && (await p.getAttribute('#nbRail button[data-i="' + n + '"]', 'aria-pressed')) === 'true', n);
    await say(p, 'show me the plan'); check('AS10 the whole plan is listed', (await p.$$('#asLog .asmsg.bot:last-child li')).length === await p.evaluate(() => PCL.UI.state.an.strategies[PCL.UI.state.an.recommended].steps.length));
    await say(p, 'where do i get the bone'); await p.click('#asLog button:has-text("Open the rates")'); await sleep(300); check('AS10 "Open the rates" opens the prices page, the chat stays', (await p.evaluate(() => PCL.ToolsUI.state.active)) === 'prices' && (await vis(p, '#asBox')) === 1);
    await say(p, 'why step 1'); await p.click('#asLog .asmsg.bot:last-child button:has-text("Show the step")'); await sleep(400); check('AS10 from a tool page back to the step', (await vis(p, '#planCard')) === 1);
    await say(p, 'it crashes'); check('AS11 a bug: the next message is the report', await p.evaluate(() => PCL.AssistantUI.state.wait)); await say(p, 'The window closed when I pressed Alt+G'); check('AS11 the report is ready', (await last(p)).includes('Your report is ready'));
    await say(p, 'whts the chanse'); check('AS12 a typing mistake is forgiven', /≈ \d+/.test(await last(p)), await last(p));
    await say(p, 'what is the capital of france'); check('AS12 an unknown question is admitted and can be passed on', /not sure I understood/.test(await last(p)) && (await p.$$('#asLog .asmsg.bot:last-child [data-act]')).length === 1);
    await p.click('#asLog .asmsg.bot:last-child [data-act]'); await sleep(200); check('AS12 "pass it to the author" takes the question itself', decodeURIComponent((await p.getAttribute('#asLog .asmsg.bot:last-child a', 'href')).replace(/\+/g, ' ')).includes('what is the capital of france'));
    await paste(p, RARE); await say(p, 'why do these mods go?'); const lab = () => p.evaluate(() => PCL.UI.state.an.quality.filter(q => q.rec === 'REPLACE').length), b0 = await lab(); await p.click('#asLog .asmsg.bot:last-child [data-act="0"]'); await sleep(500); check('AS13 one mod kept from the list of all', (await lab()) === b0 - 1, [b0, await lab()]);
    await p.context().close(); }
  { // 7.8.0: general questions, the buttons that lead to the place, and the nearest topics when it is not sure
    const p = await open(1440, 1000, 'en'); await p.click('#asFab'); const bot = '#asLog .asmsg.bot:last-child';
    await say(p, 'which essnce gives life on boots'); check('AS13 a general question without an item, with a mistake', /Essence of the Body/.test(await last(p)), await last(p));
    await say(p, 'how do i record a sale'); await p.click(bot + ' button:has-text("Open the journal")'); await sleep(300); check('AS13 "Open the journal" opens it', (await p.evaluate(() => PCL.ToolsUI.state.active)) === 'ledger');
    await say(p, 'how to change colours'); await p.click(bot + ' button:has-text("Open Settings")'); await sleep(300); check('AS13 "Open Settings" opens the window', await p.evaluate(() => [...document.querySelectorAll('dialog')].some(d => d.open && /Colour palette/.test(d.innerText)))); await p.keyboard.press('Escape'); await sleep(200);
    await paste(p, RARE); await p.evaluate(() => PCL.AssistantUI.open()); await say(p, 'what is the emulator'); await p.click(bot + ' button:has-text("Show the tab")'); await sleep(500); check('AS13 "Show the tab" shows the emulator', (await vis(p, '#emuCard')) === 1 && await p.evaluate(() => document.querySelector('#emuCard').open));
    await say(p, 'banana plan dragon'); check('AS13 not sure: the nearest topics are offered', /Did you mean/.test(await last(p)) && (await p.$$(bot + ' .aschips button')).length > 0); await p.click(bot + ' .aschips button'); await sleep(250); check('AS13 an offered topic is answered at once', !/Did you mean|not sure/.test(await last(p)), await last(p));
    await p.context().close(); }
  { const p = await open(), BAD = I('Boots', 'Rare', 'Bad Track', 'Faithful Leggings', 81, ['20% increased Movement Speed', '+80 to maximum Life', '+28% to Fire Resistance']); await paste(p, RARE); await p.click('#asFab'); await paste(p, BAD);
    check('AS10 a new item while the chat is open is announced at once, with the stop advice', (await p.innerText('#asLog .asnew >> nth=-1')).includes('Bad Track') && /далі не витрачати/.test(await last(p)), await last(p)); await say(p, 'чому крок 1?'); await p.click('#asLog .asacts button:has-text("Показати крок")'); await sleep(400); check('AS10 "show the step" opens the hidden plan', (await vis(p, '#timeline .step')) > 0 && (await vis(p, '#planCard')) === 1); await p.context().close(); }
  { const p = await open(400, 780, 'en'); await paste(p, RARE); await p.click('#asFab'); const r = await p.evaluate(() => { const b = document.querySelector('#asBox').getBoundingClientRect(); return [b.left, b.right, b.bottom, document.documentElement.scrollWidth]; }); check('AS8 a narrow window: the chat fits', r[0] >= 0 && r[1] <= 400 && r[2] <= 780 && r[3] <= 400, r);
    await p.click('#asClose'); await p.selectOption('#lang', 'uk'); await sleep(300); check('AS8 the language switch relabels it', (await p.innerText('#asFab')).trim() === 'Запитати'); await p.context().close(); }
  { const p = await open(); await p.evaluate(() => PCL.Skin.apply('old')); await sleep(200); await paste(p, RARE); await p.click('#asFab'); await say(p, 'чому крок 2'); check('AS9 the classic interface has it too', /Крок 2/.test(await last(p)), await last(p)); const c = await p.context().newPage(); await c.goto(U + '?view=compact'); await sleep(900); check('AS9 the overlay window has no chat', (await vis(c, '#asFab')) === 0); }
  check('no page errors', !errs.length, errs);
} catch (e) { check('exception: ' + e.message.slice(0, 300), false); }
await browser.close(); srv.kill(); rmSync(DATA, { recursive: true, force: true });
console.log(failed ? failed + ' assistant e2e checks FAILED' : passed + '/' + passed + ' assistant e2e checks passed'); process.exit(failed ? 1 : 0);
