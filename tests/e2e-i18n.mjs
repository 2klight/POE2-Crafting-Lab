// Browser checks for Українська / English and the Best Guides page.
// Usage: node tests/e2e-i18n.mjs [path-to-html]
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join, resolve } from 'node:path';
const require = createRequire(import.meta.url);
let playwright; try { playwright = require('playwright'); } catch { playwright = require('/opt/npm-tools/node_modules/playwright'); }
const here = dirname(fileURLToPath(import.meta.url));
const file = resolve(process.argv[2] || join(here, '..', 'dist', 'poe2-crafting-lab.html'));
let passed = 0, failed = 0;
const check = (name, ok, detail = '') => { if (ok) passed++; else failed++; console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail ? ' — ' + detail : '')); };
const ITEM = 'Item Class: Boots\nRarity: Magic\nCheetah\'s Faithful Leggings of the Ice\n--------\nItem Level: 81\n--------\n30% increased Movement Speed\n+37% to Cold Resistance';
const CY = /[А-Яа-яЁёІіЇїЄєҐґ]/, RU = /[ыэъёЫЭЪЁ]/;

const browser = await playwright.chromium.launch();
const errors = [];
async function newPage(opts) {
  const ctx = await browser.newContext(Object.assign({ viewport: { width: 1400, height: 1000 } }, opts));
  const p = await ctx.newPage();
  p.on('pageerror', e => errors.push(e.message));
  await p.goto(pathToFileURL(file).href); await p.waitForTimeout(400);
  return p;
}
const paste = (p, t) => p.evaluate(t => { const ta = document.querySelector('#raw'); ta.focus(); const dt = new DataTransfer(); dt.setData('text/plain', t); ta.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })); }, t);
const bodyText = p => p.evaluate(() => document.body.innerText.replace(/Українська/g, ''));
const lines = (t, re) => t.split('\n').filter(l => re.test(l)).slice(0, 5);

// 1. defaults
let p = await newPage({ locale: 'uk-UA', timezoneId: 'Europe/Kyiv' });
check('First visit in Ukraine → English', await p.$eval('#lang', s => s.value) === 'en' && await p.evaluate(() => document.documentElement.lang) === 'en');
await p.reload(); await p.waitForTimeout(600); check('…and still English on the second start', await p.$eval('#lang', s => s.value) === 'en');
await p.selectOption('#lang', 'uk'); await p.waitForTimeout(400); await p.reload(); await p.waitForTimeout(600); check('Ukrainian chosen once stays', await p.$eval('#lang', s => s.value) === 'uk');
await p.evaluate(() => { localStorage.removeItem('pcl-lang'); localStorage.setItem('pcl-seen-version', '7.2.1'); }); await p.reload(); await p.waitForTimeout(600); check('An update keeps Ukrainian for a user in Ukraine who never touched the switch', await p.$eval('#lang', s => s.value) === 'uk');
await p.context().close();
p = await newPage({ locale: 'en-US', timezoneId: 'America/New_York' });
check('First visit elsewhere with an English browser → English', await p.$eval('#lang', s => s.value) === 'en');
check('Only Українська and English are offered', JSON.stringify(await p.$$eval('#lang option', o => o.map(x => x.value))) === '["uk","en"]');
await p.context().close();
p = await newPage({ locale: 'de-DE', timezoneId: 'Europe/Berlin' });
check('Any other browser language → English', await p.$eval('#lang', s => s.value) === 'en');
await p.selectOption('#lang', 'uk'); await p.waitForTimeout(600);

// 2. Ukrainian UI with an item, every page
await paste(p, ITEM); await p.waitForTimeout(1200);
const revBefore = await p.$eval('#revline', e => e.textContent);
let t = await bodyText(p);
check('Ukrainian main screen: no Russian text', !RU.test(t), JSON.stringify(lines(t, RU)));
const pages = ['coach', 'whatif', 'batch', 'abyss', 'explorer', 'export', 'guides', 'diag'];
for (const tool of pages) {
  await p.click('button[data-tool="' + tool + '"]'); await p.waitForTimeout(350);
  t = await bodyText(p);
  check('Ukrainian · ' + tool + ': no Russian text', !RU.test(t), JSON.stringify(lines(t, RU)));
}
// 3. instant switch keeps the item and the plan
await p.click('#wsBack'); await p.waitForTimeout(200);
const planUk = await p.$$eval('#timeline .step', s => s.length);
await p.selectOption('#lang', 'en'); await p.waitForTimeout(900);
const revAfter = await p.$eval('#revline', e => e.textContent);
check('Switch to English is instant: same revision, item text kept, same number of plan steps',
  /#1/.test(revAfter) && /#1/.test(revBefore) && (await p.inputValue('#raw')).startsWith('Item Class: Boots') && await p.$$eval('#timeline .step', s => s.length) === planUk, revBefore + ' → ' + revAfter);
t = await bodyText(p);
check('English main screen: no Cyrillic text at all', !CY.test(t), JSON.stringify(lines(t, CY)));
for (const tool of pages) {
  await p.click('button[data-tool="' + tool + '"]'); await p.waitForTimeout(350);
  t = await bodyText(p);
  check('English · ' + tool + ': no Cyrillic text', !CY.test(t), JSON.stringify(lines(t, CY)));
}
check('In-game names stay in English after switching', /Greater Essence of|Orb of|Exalted Orb/.test(await p.$eval('#tool-diag', e => e.textContent)));
check('Diagnostics: translation check reports no missing strings', /all strings translated/.test(await p.$eval('#tool-diag', e => e.textContent)));
check('Language choice persists after reload', await (async () => { await p.reload(); await p.waitForTimeout(800); return await p.$eval('#lang', s => s.value) === 'en' && /#1/.test(await p.$eval('#revline', e => e.textContent)); })());

// 4. Best Guides page
await p.click('#guidesBtn'); await p.waitForTimeout(400);
const g = () => p.$eval('#tool-guides', e => e.textContent);
check('Best Guides opens as its own page with search, filters, featured, recently verified and class starter', await p.isVisible('#gQ') && (await p.$$('#tool-guides [data-gf]')).length === 5 && /Recommended/.test(await g()) && /Recently verified/.test(await g()) && /Where to start/.test(await g()));
check('Each guide card has an external Open Guide link to its source', await p.$$eval('#tool-guides .gcard', cs => cs.length > 10 && cs.every(c => { const a = c.querySelector('a.btn[target="_blank"]'); return a && /^https:\/\//.test(a.href) && /noopener/.test(a.rel); })));
await p.selectOption('#tool-guides [data-gf="patch"]', 'old'); await p.waitForTimeout(300);
check('Older-patch filter shows guides marked "may be outdated"', (await p.$$('#tool-guides .gfresh.outdated')).length >= 3 && /Guide may be outdated/.test(await g()));
await p.click('#tool-guides [data-g="reset"]'); await p.waitForTimeout(200);
await p.selectOption('#tool-guides [data-gf="cat"]', 'boots'); await p.waitForTimeout(300);
check('Category filter: Boots', await p.$$eval('#tool-guides .gcard', cs => cs.length >= 2 && cs.every(c => /Boots/.test(c.textContent))));
await p.click('#tool-guides [data-gid="bvz-boots"] [data-g="fav"]'); await p.waitForTimeout(200);
await p.click('#tool-guides [data-g="reset"]'); await p.waitForTimeout(200);
await p.click('#tool-guides [data-g="favonly"]'); await p.waitForTimeout(200);
check('Favourite saved and listed', await p.$$eval('#tool-guides .gcard', cs => cs.length === 1 && cs[0].dataset.gid === 'bvz-boots'));
const curRev = await p.evaluate(() => PCL.UI.state.rev.id);
await p.click('#tool-guides [data-gid="bvz-boots"] [data-g="sandbox"]'); await p.waitForTimeout(500);
check('Trial plan for the guide base is shown without changing the current item', await p.isVisible('#tool-guides .gsandbox') && (await p.$$('#tool-guides .gsteps li')).length > 0 && await p.evaluate(() => PCL.UI.state.rev.id) === curRev);
await p.click('#tool-guides [data-g="use"]'); await p.waitForTimeout(200);
check('Replacing the current item needs an explicit confirmation', /will be replaced/.test(await g()) && await p.evaluate(() => PCL.UI.state.rev.id) === curRev);
await p.click('#tool-guides [data-g="useno"]'); await p.waitForTimeout(200);
await p.click('#tool-guides [data-gid="bvz-boots"] [data-g="explorer"]'); await p.waitForTimeout(500);
check('Guide → Modifier Explorer opens with the class filter, current item untouched', await p.isVisible('#tool-explorer') && await p.$eval('#tool-explorer [data-x="itemClass"]', s => s.value) === 'Boots' && await p.evaluate(() => PCL.UI.state.rev.id) === curRev);
await p.reload(); await p.waitForTimeout(800); await p.click('#guidesBtn'); await p.waitForTimeout(300);
check('Favourites survive a reload', /Saved · 1/.test(await g()));
await p.selectOption('#lang', 'uk'); await p.waitForTimeout(600);
check('Guides page switches to Ukrainian in place', /Найкращі гайди/.test(await p.$eval('#wsTitle', e => e.textContent)) && /Рекомендовані/.test(await g()) && !RU.test(await g()));
await p.click('#tool-guides [data-g="reset"]'); await p.waitForTimeout(200);
await p.selectOption('#gWhere', 'Rings'); await p.waitForTimeout(300);
check('"Where to start" for Rings lists bases, Essences, Collarbones and Forgemark materials from the data', /Amethyst Ring|Ring/.test(await g()) && /Essence/.test(await g()) && /Collarbone/.test(await g()) && /Gold/.test(await g()));
check('No page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
await browser.close();
console.log('\n' + passed + '/' + (passed + failed) + ' i18n e2e checks passed');
process.exitCode = failed ? 1 : 0;
