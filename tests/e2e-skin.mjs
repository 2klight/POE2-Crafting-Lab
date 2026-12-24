// 7.2.0 — the new interface: default on, "classic" in Settings, everything reachable in both, no leftovers after switching.
// Runs against the real local service. Usage: node tests/e2e-skin.mjs
import { createRequire } from 'node:module';
import { spawn, execFileSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { rmSync, writeFileSync } from 'node:fs';
const require = createRequire(import.meta.url);
let playwright; try { playwright = require('playwright'); } catch { playwright = require('/opt/npm-tools/node_modules/playwright'); }
const here = dirname(fileURLToPath(import.meta.url)), root = join(here, '..');
let failed = 0, passed = 0;
const check = (n, ok, d = '') => { if (ok) passed++; else failed++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (ok || d === '' ? '' : ' — ' + JSON.stringify(d).slice(0, 300))); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const bin = join(here, '.bin', 'pcl-server'); execFileSync('/usr/local/go/bin/go', ['build', '-o', bin, './cmd/pcl-server'], { cwd: join(root, 'windows') });
const DATA = '/tmp/pcl-e2e-skin-' + process.pid, ADDR = '127.0.0.1:47699', U = 'http://' + ADDR + '/'; rmSync(DATA, { recursive: true, force: true });
let srv; const start = async () => { srv = spawn(bin, ['-page', join(root, 'dist', 'poe2-crafting-lab.html'), '-data', DATA, '-ninja', 'http://127.0.0.1:9', '-addr', ADDR, '-token', 't', '-test-hooks'], { stdio: 'ignore' }); await sleep(900); };
await start(); const browser = await playwright.chromium.launch(); const errs = [];
const open = async (w = 1440, h = 1000, lang = 'uk') => { const c = await browser.newContext({ viewport: { width: w, height: h } }), p = await c.newPage(); p.on('pageerror', e => errs.push(e.message)); await p.addInitScript(l => { if (!localStorage.getItem('pcl-lang')) localStorage.setItem('pcl-lang', l); localStorage.setItem('pcl-key-check', '99.0.0'); localStorage.setItem('pcl-tutorial-v1', 'done'); localStorage.setItem('pcl-seen-version', '99.0.0'); }, lang); await p.goto(U); await sleep(1300); return p; };
const I = (cls, r, n, b, l, m, x = '') => `Item Class: ${cls}\nRarity: ${r}\n${n ? n + '\n' : ''}${b}\n--------\nItem Level: ${l}\n--------\n${m.join('\n')}${x}`;
const M = ['+119 to maximum Life', 'Adds 14 to 22 Cold damage to Attacks', 'Adds 13 to 27 Fire damage to Attacks', '+39% to Fire Resistance', '+35% to Lightning Resistance', '+38% to Cold Resistance'];
const paste = async (p, t) => { await p.evaluate(x => { const ta = document.querySelector('#raw'), dt = new DataTransfer(); dt.setData('text/plain', x); ta.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })); }, t); await sleep(900); };
const ui = p => p.evaluate(() => document.documentElement.dataset.ui);
const vis = (p, s) => p.evaluate(q => [...document.querySelectorAll(q)].filter(e => e.offsetParent !== null).length, s);
const RING = I('Rings', 'Rare', 'Grim Loop', 'Sapphire Ring', 80, [M[0], M[3], M[4]]);
// the classic page without decoration, to compare after switching back
const shape = p => p.evaluate(() => [...document.querySelectorAll('main.appgrid .card, .topctl > *, footer, .morecards > *')].map(e => (e.id || e.tagName) + '>' + (e.parentNode.id || e.parentNode.className)));
try {
  let p = await open();
  check('SK1 the new interface is the default', (await ui(p)) === 'new' && await p.evaluate(() => document.querySelector('#skinNew').media === 'all'));
  check('SK1 start screen: the item key and overview, the text field folded away, no empty item card', !(await p.isVisible('#raw')) && (await vis(p, '#nbPaste .nbhk')) === 1 && /Alt\+G/.test((await p.innerText('#nbPaste')).replace(/\s/g, '')) && (await vis(p, '#itemCard')) === 0 && (await vis(p, '#nbMore')) === 0);
  await paste(p, RING);
  const plan = await p.evaluate(() => { const a = PCL.UI.state.an; return a.strategies[a.recommended].steps.length; });
  check('SK2 one socket per plan step + the result', (await vis(p, '#nbRail li.nbnode')) === plan && (await vis(p, '#nbRail li.nbend')) === 1, plan);
  check('SK2 exactly one step card is shown, the current one', (await vis(p, '#timeline > .step')) === 1 && await p.evaluate(() => document.querySelector('#timeline > .step.sel').classList.contains('now')));
  const t1 = await p.innerText('#timeline > .step.sel .steptitle'); await p.click('#nbRail button[data-i="1"]'); const t2 = await p.innerText('#timeline > .step.sel .steptitle');
  check('SK2 a click on a socket shows that step', t1 !== t2 && (await vis(p, '#timeline > .step')) === 1 && (await p.getAttribute('#nbRail button[data-i="1"]', 'aria-pressed')) === 'true', [t1, t2]);
  await p.focus('#nbRail button[data-i="1"]'); await p.keyboard.press('ArrowLeft'); check('SK2 arrow keys move along the chain', (await p.innerText('#timeline > .step.sel .steptitle')) === t1);
  check('SK3 item: Prefix 1/3 and Suffix 2/3 with an open slot for every free place', await p.evaluate(() => { const g = [...document.querySelectorAll('.nbside small')].map(x => x.textContent.replace(/\s/g, '')); return g.join() === '1/3,2/3' && document.querySelectorAll('.nbopen').length === 3; }));
  check('SK3 all three mods stay on the card', (await vis(p, '#itemCard .modrow')) === 3);
  for (const [t, q] of [['target', '#targetCard'], ['abyss', '#abyssCard'], ['bench', '#forgeCard'], ['sims', '#emuCard'], ['data', '#techCard'], ['market', '#mvCard']]) { const b = await p.$('#nbTabs [data-t="' + t + '"]'); if (!b) { check('SK4 tab ' + t, false, 'missing'); continue; } await b.click(); await sleep(60); check('SK4 tab ' + t + ' opens ' + q + ' and hides the rest', (await vis(p, q)) === 1 && await p.evaluate(g => [...document.querySelectorAll('#nbPane > [data-g]')].every(c => c.offsetParent === null || c.dataset.g === g), t)); }
  // every tool page has its own explanation and opens without an error
  const tools = await p.$$eval('#toolsNav [data-tool]', b => b.map(x => x.dataset.tool)); const bad = [];
  for (const t of tools) { await p.evaluate(x => PCL.ToolsUI.open(x), t); await sleep(150); const a = await p.textContent('#nbAbout'); if (!a || a.length < 15) bad.push(t); }
  check('SK5 each of ' + tools.length + ' tool pages explains itself', !bad.length, bad); await p.click('#navHome'); await sleep(200);
  check('SK5 back to the item: the plan is still there', (await vis(p, '#nbRail li.nbnode')) === plan);
  // other languages: no Russian source string is left on the page
  await p.selectOption('#lang', 'en'); await sleep(900); check('SK6 English: no Cyrillic in what the new interface adds', !/[а-яіїєґ]/i.test(await p.evaluate(() => ['#nbRail', '#nbTabs', '#nbRates', '#nbAbout', '.nbopen', '.nbside'].map(q => [...document.querySelectorAll(q)].map(e => e.textContent).join(' ')).join(' ')))); await p.selectOption('#lang', 'uk'); await sleep(900);
  // finished, corrupted and unusual items
  await paste(p, I('Rings', 'Rare', 'Grim Loop', 'Sapphire Ring', 80, M)); check('SK7 a full item has no open slots', (await vis(p, '.nbopen')) === 0 && (await vis(p, '#itemCard .modrow')) === 6);
  await paste(p, I('Rings', 'Rare', 'Grim Loop', 'Sapphire Ring', 80, M.slice(0, 4), '\n--------\nCorrupted')); check('SK7 a corrupted item: no chain, the reason is visible', (await vis(p, '#nbRail li')) === 0 && /Corrupted/.test(await p.innerText('#results')));
  await paste(p, I('Body Armours', 'Normal', '', 'Vile Robe', 82, [])); check('SK7 a white base: six open slots and a chain', (await vis(p, '.nbopen')) === 6 && (await vis(p, '#nbRail li.nbnode')) > 1);
  // the item gets in: Ctrl+V anywhere, the paste button without a permission question, the key in the game
  const ctrlV = (sel, t) => p.evaluate(([q, x]) => { const el = document.querySelector(q), dt = new DataTransfer(); if (el.focus) el.focus(); dt.setData('text/plain', x); const ev = new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }); el.dispatchEvent(ev); return ev.defaultPrevented; }, [sel, t]);
  const cur = () => p.evaluate(() => PCL.UI.state.rev.item.baseType), toast = () => p.textContent('#toast'), active = () => p.evaluate(() => PCL.ToolsUI.state.active);
  await ctrlV('body', RING); await sleep(700); check('SK14 Ctrl+V with no field in focus takes the item', (await cur()) === 'Sapphire Ring');
  await p.evaluate(() => PCL.ToolsUI.open('explorer')); await sleep(300); const field = '#tool-explorer input[type=text], #tool-explorer input[type=search], #tool-explorer input:not([type])';
  check('SK14 ordinary text still goes into a search field', !(await ctrlV(field, 'fire'))); await p.evaluate(() => PCL.ToolsUI.open('prices')); await sleep(300);
  await ctrlV('#workspace', I('Boots', 'Rare', 'Kraken Track', 'Faithful Leggings', 81, ['30% increased Movement Speed'])); await sleep(700); check('SK14 Ctrl+V on another page shows the plan of the new item', (await cur()) === 'Faithful Leggings' && !(await active()), await active());
  await ctrlV('body', 'https://example.com'); await sleep(200); check('SK14 other text: a short message, the item stays', /не предмет PoE 2/.test(await toast()) && (await cur()) === 'Faithful Leggings', await toast());
  await p.click('#fbOpen'); await sleep(200); check('SK14 a comment in a dialog may contain an item', !(await ctrlV('#fbComment', RING)) && (await cur()) === 'Faithful Leggings'); await p.click('#fbClose');
  writeFileSync(join(DATA, 'clip.txt'), RING); await p.click('#clipPaste'); await sleep(700); check('SK15 the paste button reads the clipboard through the app', (await cur()) === 'Sapphire Ring');
  writeFileSync(join(DATA, 'clip.txt'), 'private note'); await p.click('#clipPaste'); await sleep(300); check('SK15 other clipboard text is not taken', /немає предмета/.test(await toast()) && (await cur()) === 'Sapphire Ring', await toast());
  const press = (t, q = '') => fetch(U + 'api/test/hotkey' + q, { method: 'POST', headers: { 'X-PCL-Token': 't' }, body: t });
  await p.evaluate(() => PCL.ToolsUI.open('ledger')); await press(I('Rings', 'Magic', '', 'Ruby Ring', 80, ['+110 to maximum Life'])); await sleep(900); check('SK16 the key in the game brings the plan to the front page', (await cur()) === 'Ruby Ring' && !(await active()));
  await p.evaluate(() => PCL.ToolsUI.open('coach')); await press(RING); await sleep(900); check('SK16 the coach stays open for its next step', (await cur()) === 'Sapphire Ring' && (await active()) === 'coach'); await p.click('#navHome');
  await press('', '?fail=not_copied'); await sleep(300); check('SK16 nothing under the cursor: says what to do', /наведіть курсор на предмет/.test(await toast()) && (await cur()) === 'Sapphire Ring', await toast());
  check('SK16 the next-item line names the key', /Alt\+G/.test((await p.innerText('#nbPaste')).replace(/\s/g, '')));
  await p.click('#settingsBtn'); await sleep(250); await p.click('#hkCopy'); await p.click('#setSave'); await sleep(400); check('SK17 copying switched off: the line shows Ctrl+V, saved by the service', /Ctrl\+V/.test((await p.innerText('#nbPaste')).replace(/\s/g, '')) && (await (await fetch(U + 'api/settings', { headers: { 'X-PCL-Token': 't' } })).json()).settings.autoCopy === false);
  await p.click('#settingsBtn'); await sleep(250); await p.click('#hkCopy'); await p.click('#setSave'); await sleep(400);
  // Settings: preview, cancel, save, restart
  await paste(p, RING); await p.click('#settingsBtn'); await sleep(250); check('SK8 Settings offer both interfaces, the new one is chosen', await p.evaluate(() => { const r = [...document.querySelectorAll('input[name=uimode]')]; return r.length === 2 && r.find(x => x.checked).value === 'new'; }));
  await p.click('input[name=uimode][value=old]', { force: true }); await sleep(300); check('SK8 preview at once', (await ui(p)) === 'old'); await p.keyboard.press('Escape'); await sleep(300); check('SK8 closing without saving returns the new one', (await ui(p)) === 'new' && (await vis(p, '#nbRail li.nbnode')) === plan, await ui(p));
  await p.click('#settingsBtn'); await sleep(250); await p.click('input[name=uimode][value=old]', { force: true }); await p.click('#setSave'); await sleep(500);
  check('SK9 classic: nothing of the new interface is left', (await ui(p)) === 'old' && await p.evaluate(() => !document.querySelector('[id^=nb],.nbside,.nbopen,.nbbar,.step.sel,.step.ahead,.card[data-g],details[data-g]')));
  check('SK9 classic: all steps are listed', (await vis(p, '#timeline > .step')) >= plan); const back = await shape(p);
  srv.kill(); await sleep(400); await start(); p = await open(); check('SK9 the choice survives a restart of the app (kept by the service)', (await ui(p)) === 'old', await ui(p));
  await paste(p, RING); const clean = await shape(p); check('SK9 after switching back the page has the same structure as a page that never had the new one', JSON.stringify(back) === JSON.stringify(clean), [back.filter((x, i) => x !== clean[i]), clean.filter((x, i) => x !== back[i])]);
  await p.click('#settingsBtn'); await sleep(250); await p.click('input[name=uimode][value=new]', { force: true }); await p.click('#setSave'); await sleep(500); check('SK10 and back to the new one', (await ui(p)) === 'new' && (await vis(p, '#nbRail li.nbnode')) === plan);
  // tutorial works on the new layout to the end
  await p.evaluate(() => localStorage.removeItem('pcl-tutorial-v1')); await p.click('.tourbtn'); await sleep(500); let n = 0; for (; n < 40; n++) { const b = await p.$('#tour .tour-next, .tour [data-t="next"], .tour .btn.primary, .tour .primary'); if (!b || !(await b.isVisible())) break; await b.click(); await sleep(350); }
  check('SK11 the tutorial runs to the end', n > 3 && n < 40, n);
  for (const w of [1920, 1280, 1000, 760, 400]) { await p.setViewportSize({ width: w, height: 900 }); await sleep(250); const o = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth); check('SK12 ' + w + ' px: no sideways scroll', o <= 0, o); }
  // 7.2.1: "press Alt+G" on the first start and after an update
  const first = async (seen, note) => { const c = await browser.newContext({ viewport: { width: 1440, height: 1000 } }), q = await c.newPage(); q.on('pageerror', e => errs.push(e.message)); await q.addInitScript(([k, n]) => { if (sessionStorage.getItem('once')) return; sessionStorage.setItem('once', '1'); localStorage.setItem('pcl-lang', 'uk'); if (k) localStorage.setItem('pcl-key-check', k); if (n) localStorage.setItem('pcl-seen-version', n); }, [seen, note]); await q.goto(U); await sleep(1300); return q; };
  const asks = q => q.isVisible('#keyDlg');
  let k = await first(null, null); check('KC1 first start: the key is asked for, on top of everything', (await asks(k)) && /Alt\+G/.test((await k.innerText('.keycaps')).replace(/\s/g, '')) && await k.evaluate(() => { const r = document.querySelector('#keyDlg').getBoundingClientRect(); return Math.abs(r.left + r.width / 2 - innerWidth / 2) < 2 && Math.abs(r.top + r.height / 2 - innerHeight / 2) < 2; }));
  await press('', '?fail=not_copied'); await sleep(300); check('KC2 no item under the cursor: the window says what to do and stays', (await asks(k)) && /нічого не скопіювала/.test(await k.textContent('#keyMsg')));
  await press('notes'); await sleep(300); check('KC2 pressed outside the game: sends to the game', (await asks(k)) && /перейдіть у гру/.test(await k.textContent('#keyMsg')));
  await press(RING); await sleep(700); check('KC3 the key worked: says so', /Працює/.test(await k.textContent('#keyTitle'))); await sleep(2300); check('KC3 closes by itself, the plan is there', !(await asks(k)) && (await k.evaluate(() => PCL.UI.state.rev.item.baseType)) === 'Sapphire Ring');
  await k.reload(); await sleep(1300); check('KC4 not asked again', !(await asks(k)));
  for (const [how, act] of [['the button', q => q.click('#keyDlg .btn.ghost')], ['the cross', q => q.click('.keyx')], ['Esc', q => q.keyboard.press('Escape')], ['a click beside it', q => q.mouse.click(60, 600)]]) { k = await first(null, null); const was = await asks(k); await act(k); await sleep(250); await k.click('[data-tool="explorer"]'); check('KC5 closes with ' + how + ', the mod database opens', was && !(await asks(k)) && (await k.evaluate(() => PCL.ToolsUI.state.active)) === 'explorer'); await k.context().close(); }
  k = await first('7.2.0', '7.2.0'); check('KC6 after an update: the key first, the news wait', (await asks(k)) && !(await k.isVisible('#wnDlg'))); await k.keyboard.press('Escape'); await sleep(300); check('KC6 then the news', await k.isVisible('#wnDlg')); await k.context().close();
  // the overlay always stays classic and compact
  const ov = await browser.newPage({ viewport: { width: 400, height: 240 } }); ov.on('pageerror', e => errs.push(e.message)); await ov.goto(U + '?view=compact'); await sleep(1200); check('KC7 the overlay never asks', !(await asks(ov))); check('SK13 the overlay is not restyled', (await ui(ov)) === 'old', await ui(ov));
  check('no page errors', !errs.length, errs);
  // 7.4.0: the winter look
  { const q = await open(); const on = () => q.evaluate(() => document.documentElement.hasAttribute('data-snow')), cap = () => q.evaluate(() => getComputedStyle(document.querySelector('.card'), '::before').borderImageSource.startsWith('url'));
    const season = [11, 0].includes(new Date().getMonth());
    const tick = async v => { await q.click('#settingsBtn'); await sleep(250); if ((await q.isChecked('#snowOn')) !== v) await q.click('#snowOn'); };
    check('SN1 snow follows the season until the user decides', (await on()) === season && (await cap()) === season);
    await tick(!season); check('SN2 the check box is previewed at once', (await on()) === !season); await q.click('#setCancel'); check('SN2 Cancel puts it back', (await on()) === season);
    await tick(false); await q.click('#setSave'); await sleep(400); await q.reload(); await sleep(1200); check('SN3 off is kept after a restart, nothing is drawn', !(await on()) && !(await cap()));
    await tick(true); await q.click('#setSave'); await sleep(400); await q.reload(); await sleep(1200); check('SN3 on is kept after a restart', (await on()) && (await cap()));
    check('SN4 the snow never catches a click and never moves', await q.evaluate(() => [...document.querySelectorAll('.card, .btn, .nbsock, .top')].every(e => ['::before', '::after'].every(x => { const c = getComputedStyle(e, x); return c.content === 'none' || c.position !== 'absolute' || c.pointerEvents === 'none' && c.animationName === 'none'; }))));
    const c = await q.context().newPage(); await c.goto(U + '?view=compact'); await sleep(900); check('SN5 the overlay window stays plain', !(await c.evaluate(() => document.documentElement.hasAttribute('data-snow')))); await q.context().close(); }
} catch (e) { check('exception: ' + e.message.slice(0, 300), false); }
await browser.close(); srv.kill(); rmSync(DATA, { recursive: true, force: true });
console.log(failed ? failed + ' skin e2e checks FAILED' : passed + '/' + passed + ' new-interface e2e checks passed'); process.exit(failed ? 1 : 0);
