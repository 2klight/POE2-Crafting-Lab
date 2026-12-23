// Browser test of 5.4.0 (desktop flow, real local service tests/.bin/pcl-server):
//   - external links go to the system's default browser through POST /api/open (recorded by pcl-server in opened.txt);
//   - the updater: a signed latest.json on a mock "GitHub" (release redirect) → header chip + About block →
//     "Update to" downloads the Setup, checks size + SHA-256 and starts it with /silent /update (recorded in installer.txt);
//   - a latest.json signed with ANOTHER key is refused and nothing is installed.
// The test release key is generated for this run (never the publisher's key).
import { createRequire } from 'node:module';
import { spawn, execFileSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { rmSync, existsSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import http from 'node:http';
const require = createRequire(import.meta.url);
let playwright; try { playwright = require('playwright'); } catch { playwright = require('/opt/npm-tools/node_modules/playwright'); }
const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
let failed = 0; const check = (n, ok, d = '') => { if (!ok) failed++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (d ? ' — ' + String(d).slice(0, 200) : '')); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const GO = '/usr/local/go/bin/go';
const bin = join(here, '.bin', 'pcl-server');
if (!existsSync(bin)) execFileSync(GO, ['build', '-o', bin, './cmd/pcl-server'], { cwd: join(root, 'windows') });
const rel = join(here, '.bin', 'pcl-release');
if (!existsSync(rel)) execFileSync(GO, ['build', '-o', rel, './cmd/pcl-release'], { cwd: join(root, 'windows') });

const W = '/tmp/pcl-e2e-upd-' + process.pid; rmSync(W, { recursive: true, force: true }); mkdirSync(join(W, 'rel'), { recursive: true });
const DATA = join(W, 'data'); mkdirSync(DATA);
const keyFile = join(W, 'test.key'), otherKey = join(W, 'other.key');
const pub = execFileSync(rel, ['keygen', '-out', keyFile]).toString().trim();
execFileSync(rel, ['keygen', '-out', otherKey]);
const setupPath = join(W, 'rel', 'PoE2-Crafting-Lab-Setup.exe'); writeFileSync(setupPath, 'MZ fake setup for the e2e test');
writeFileSync(join(W, 'notes.json'), JSON.stringify({ uk: 'Тестові зміни 9.9.9', en: 'Test changes 9.9.9' }));
const PORT = 47791, REPO_BASE = 'http://127.0.0.1:' + PORT;
const sign = key => {
  execFileSync(rel, ['sign', '-key', key, '-version', '9.9.9', '-setup', setupPath, '-repo', 'x/y', '-notes', join(W, 'notes.json'), '-out', join(W, 'rel', 'latest.json')]);
  // the signed asset URL points to github.com; the mock serves it from 127.0.0.1 (http allowed only with -test-hooks)
  const j = JSON.parse(readFileSync(join(W, 'rel', 'latest.json')));
  return j;
};
// mock "GitHub": /releases/latest/download/latest.json → 302 → /download/v9.9.9/latest.json; assets under /download/v9.9.9/
// The manifest's asset URL is rewritten by re-signing with the mock base (pcl-release signs github.com URLs).
const resign = key => {
  sign(key);
  const j = JSON.parse(readFileSync(join(W, 'rel', 'latest.json')));
  const m = JSON.parse(Buffer.from(j.payload, 'base64').toString());
  m.setup.url = REPO_BASE + '/download/v9.9.9/PoE2-Crafting-Lab-Setup.exe';
  const payload = Buffer.from(JSON.stringify(m));
  const seed = Buffer.from(readFileSync(key, 'utf8').split('\n').filter(l => l && !l.startsWith('#'))[0], 'base64');
  const crypto = require('node:crypto');
  const pk = crypto.createPrivateKey({ key: Buffer.concat([Buffer.from('302e020100300506032b657004220420', 'hex'), seed]), format: 'der', type: 'pkcs8' });
  const sig = crypto.sign(null, payload, pk);
  writeFileSync(join(W, 'rel', 'latest.json'), JSON.stringify({ format: 1, payload: payload.toString('base64'), sig: sig.toString('base64') }));
};
resign(keyFile);
let setupHits = 0;
const mock = http.createServer((req, res) => {
  if (req.url === '/releases/latest/download/latest.json') { res.writeHead(302, { Location: '/download/v9.9.9/latest.json' }); res.end(); return; }
  if (req.url === '/download/v9.9.9/latest.json') { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(readFileSync(join(W, 'rel', 'latest.json'))); return; }
  if (req.url === '/download/v9.9.9/PoE2-Crafting-Lab-Setup.exe') { setupHits++; res.writeHead(200); res.end(readFileSync(setupPath)); return; }
  res.writeHead(404); res.end('{}');
}).listen(PORT, '127.0.0.1');

let srv = spawn(bin, ['-page', join(root, 'dist', 'poe2-crafting-lab.html'), '-data', DATA, '-addr', '127.0.0.1:47798', '-gap', '1ms', '-test-hooks', '-installed', '-version', '5.4.0',
  '-update', REPO_BASE + '/releases/latest/download/latest.json', '-update-key', pub], { stdio: 'ignore' });
await sleep(900);
const browser = await playwright.chromium.launch();
const page = await browser.newPage({ viewport: { width: 1400, height: 1000 } });
await page.addInitScript(() => { try { if (!localStorage.getItem('pcl-lang')) localStorage.setItem('pcl-lang', 'uk'); localStorage.setItem('pcl-key-check', '99.0.0'); } catch (e) { /* ignore */ } });
const errs = []; page.on('pageerror', e => errs.push(e.message));
const popups = []; page.context().on('page', p => popups.push(p.url()));
try {
  await page.goto('http://127.0.0.1:47798/'); await page.waitForSelector('#raw', { state: 'attached' });
  // 1. links → default browser
  await page.evaluate(() => { const a = document.createElement('a'); a.id = 'extLink'; a.href = 'https://www.pathofexile.com/trade2/search/poe2/Standard/abc'; a.target = '_blank'; a.textContent = 'x'; document.body.appendChild(a); });
  await page.$eval('#extLink', a => a.click()); await sleep(600);
  const opened = existsSync(join(DATA, 'opened.txt')) ? readFileSync(join(DATA, 'opened.txt'), 'utf8') : '';
  check('LINK 1: external link goes to the system browser (POST /api/open), not a new app window', /pathofexile\.com\/trade2\/search\/poe2\/Standard\/abc/.test(opened) && popups.length === 0, opened + ' popups ' + popups.join(','));
  check('LINK 2: the app page stays where it was', new URL(page.url()).host === '127.0.0.1:47798');
  // 2. update available
  await page.waitForFunction(() => !document.querySelector('#updChip').classList.contains('hidden'), null, { timeout: 8000 }).catch(() => {});
  const dbg = await page.evaluate(() => fetch('/api/update/check', { headers: { 'X-PCL-Token': document.querySelector('meta[name=pcl-service]').content } }).then(x => x.json()));
  check('UPD 1: header chip offers the new version', /9\.9\.9/.test(await page.textContent('#updChip')), await page.textContent('#updChip') + ' ' + JSON.stringify(dbg).slice(0, 300));
  await page.click('#updChip'); await sleep(400);
  const box = await page.textContent('#updBox');
  check('UPD 2: About shows the version, release notes and the update button', /9\.9\.9/.test(box) && /Тестові зміни/.test(box) && !!(await page.$('#updInstall')), box.slice(0, 200));
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT, clip: { x: 0, y: 0, width: 1400, height: 520 } });
  await page.click('#updInstall');
  await page.waitForFunction(() => /Встановлюю|Installing/.test((document.querySelector('#updBox') || {}).textContent || ''), null, { timeout: 8000 }).catch(() => {});
  const inst = existsSync(join(DATA, 'installer.txt')) ? readFileSync(join(DATA, 'installer.txt'), 'utf8') : '';
  check('UPD 3: verified Setup started silently as an update', /PoE2-Crafting-Lab-Setup-9\.9\.9\.exe \/silent \/update/.test(inst) && setupHits === 1, inst);
  check('UPD 4: the page says it installs and will reload', /(Встановлюю|Installing) (версію|version) 9\.9\.9/.test(await page.textContent('#updBox')));
  // the installer replaced the app and started the new version (/nowindow) on the same port → the open window reloads itself
  srv.kill(); await sleep(400);
  srv = spawn(bin, ['-page', join(root, 'dist', 'poe2-crafting-lab.html'), '-data', DATA, '-addr', '127.0.0.1:47798', '-gap', '1ms', '-test-hooks', '-installed', '-version', '9.9.9',
    '-update', REPO_BASE + '/releases/latest/download/latest.json', '-update-key', pub], { stdio: 'ignore' });
  const reloaded = await page.waitForEvent('load', { timeout: 15000 }).then(() => true).catch(() => false);
  await page.waitForSelector('#raw', { state: 'attached' }); await sleep(1200);
  check('UPD 7: after the update the window reloads on the new version and offers nothing more', reloaded && await page.$eval('#updChip', e => e.classList.contains('hidden')));
  // 3. a manifest signed with another key is refused
  resign(otherKey);
  const r = await page.evaluate(() => fetch('/api/update/check?force=1', { headers: { 'X-PCL-Token': document.querySelector('meta[name=pcl-service]').content } }).then(x => x.json()));
  check('UPD 5: latest.json signed with another key → refused', r.ok === false && /signature/.test(r.error), JSON.stringify(r).slice(0, 160));
  const r2 = await page.evaluate(() => fetch('/api/update/install', { method: 'POST', headers: { 'X-PCL-Token': document.querySelector('meta[name=pcl-service]').content } }).then(x => x.json()));
  check('UPD 6: …and nothing is downloaded or installed', r2.ok === false && setupHits === 1 && readFileSync(join(DATA, 'installer.txt'), 'utf8').trim().split('\n').length === 1);
  check('no page errors', !errs.length, errs.join(' | '));
} finally {
  await browser.close(); srv.kill(); mock.close();
}
console.log(failed ? failed + ' FAILED' : 'ALL PASSED (links & updates e2e)');
process.exit(failed ? 1 : 0);
