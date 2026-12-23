// v3.3 §25 — UI regression for the existing header / navigation buttons: the round "i" info button, the gear button
// and the green "Крафт / Crafting" navigation button. Checked in Ukrainian and English at 100 / 125 / 150 % scaling:
// shape, glyph centring, icon/label vertical alignment, equal heights in the navigation, no clipped label, focus ring.
// Usage: node tests/e2e-ui-buttons.mjs   (writes screenshots to tests/.out/buttons-*.png)
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { mkdirSync } from 'node:fs';
const require = createRequire(import.meta.url);
let playwright; try { playwright = require('playwright'); } catch { playwright = require('/opt/npm-tools/node_modules/playwright'); }
const here = dirname(fileURLToPath(import.meta.url));
const url = process.env.PCL_PAGE ? pathToFileURL(process.env.PCL_PAGE).href : pathToFileURL(join(here, '..', 'dist', 'poe2-crafting-lab.html')).href;
const out = join(here, '.out'); mkdirSync(out, { recursive: true });
let passed = 0, failed = 0;
const check = (name, ok, info) => { if (ok) { passed++; console.log('PASS ' + name); } else { failed++; console.log('FAIL ' + name + (info ? '\n     ' + info : '')); } };

const browser = await playwright.chromium.launch();
for (const lang of ['uk', 'en']) for (const scale of [1, 1.25, 1.5]) {
  const ctx = await browser.newContext({ viewport: { width: 1360, height: 800 }, deviceScaleFactor: scale, locale: lang === 'uk' ? 'uk-UA' : 'en-US' });
  const page = await ctx.newPage();
  await page.addInitScript(l => { try { localStorage.setItem('pcl-lang', l); localStorage.setItem('pcl-key-check', '99.0.0'); } catch (e) {} }, lang);
  await page.goto(url); await page.waitForSelector('#aboutBtn');
  await page.evaluate(l => { const s = document.querySelector('#lang'); if (s && s.value !== l) { s.value = l; s.dispatchEvent(new Event('change', { bubbles: true })); } }, lang);
  await page.waitForTimeout(150);
  const m = await page.evaluate(() => {
    const r = el => { const b = el.getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height, cx: b.x + b.width / 2, cy: b.y + b.height / 2 }; };
    const about = document.querySelector('#aboutBtn'), aboutG = about.querySelector('svg.ico'), gear = document.querySelector('#settingsBtn'), gearSvg = gear.querySelector('svg.ico');
    const home = document.querySelector('#navHome'), homeG = home.querySelector('svg.ico'), homeT = home.querySelector('span[data-i18n]');
    const navBtns = [...document.querySelectorAll('#toolsNav .tnbtn')].filter(b => b.offsetParent);
    const cs = getComputedStyle(about), hs = getComputedStyle(home);
    const box = home.querySelector('.tnico').getBoundingClientRect(), hg = homeG.getBoundingClientRect();
    return { about: r(about), aboutG: r(aboutG), gear: r(gear), gearSvg: r(gearSvg), home: r(home), homeG: r(homeG), homeT: r(homeT), aboutRadius: parseFloat(cs.borderTopLeftRadius),
      info: aboutG.querySelector('use').getAttribute('href'), homeIcon: homeG.querySelector('use').getAttribute('href'), navH: navBtns.map(b => Math.round(b.getBoundingClientRect().height)), clipped: navBtns.filter(b => { const s = b.querySelector('span'); return s && s.scrollWidth > s.clientWidth + 1; }).map(b => b.textContent.trim()),
      homeText: homeT.textContent.trim(), homeBg: hs.backgroundColor, homeColor: hs.color, inside: hg.left >= box.left && hg.right <= box.right && hg.top >= box.top && hg.bottom <= box.bottom, iconDrawn: homeG.getBBox ? homeG.getBBox().width > 0 : true };
  });
  const tag = lang + ' ' + Math.round(scale * 100) + '%';
  check(tag + ': info button is round and square (' + m.about.w.toFixed(1) + '×' + m.about.h.toFixed(1) + ')', Math.abs(m.about.w - m.about.h) < 0.6 && m.aboutRadius >= m.about.w / 2 - 0.5);
  check(tag + ': info button shows the Lucide info icon', m.info === '#i-info', m.info);
  check(tag + ': info icon centred in its button (≤1px)', Math.abs(m.aboutG.cx - m.about.cx) <= 1 && Math.abs(m.aboutG.cy - m.about.cy) <= 1, JSON.stringify([m.aboutG, m.about]));
  check(tag + ': gear button same size as info button and icon centred', Math.abs(m.gear.h - m.about.h) < 0.6 && Math.abs(m.gear.w - m.about.w) < 0.6 && Math.abs(m.gearSvg.cy - m.gear.cy) <= 1 && Math.abs(m.gearSvg.cx - m.gear.cx) <= 1);
  check(tag + ': header buttons share one vertical centre', Math.abs(m.gear.cy - m.about.cy) <= 1);
  check(tag + ': "' + m.homeText + '" icon and label vertically aligned (≤1px)', Math.abs(m.homeG.cy - m.homeT.cy) <= 1, JSON.stringify([m.homeG, m.homeT]));
  check(tag + ': "Craft" uses the anvil icon, drawn inside its tile', m.homeIcon === '#i-anvil' && m.inside && m.iconDrawn, m.homeIcon);
  check(tag + ': all navigation buttons have one height (' + [...new Set(m.navH)].join('/') + ')', new Set(m.navH).size === 1);
  check(tag + ': no clipped navigation label', m.clipped.length === 0, m.clipped.join(', '));
  check(tag + ': "Крафт / Crafting" is the active (green accent) button', m.homeBg !== 'rgba(0, 0, 0, 0)' && m.homeColor !== m.homeBg);
  await page.focus('#aboutBtn'); await page.keyboard.press('Tab'); await page.keyboard.press('Shift+Tab');
  const ring = await page.evaluate(() => { const s = getComputedStyle(document.activeElement); return document.activeElement.id + ' ' + s.outlineStyle + ' ' + s.outlineWidth; });
  check(tag + ': keyboard focus ring visible on the header button', /solid 2px/.test(ring), ring);
  if (scale !== 1.25) await page.screenshot({ path: join(out, 'buttons-' + lang + '-' + Math.round(scale * 100) + '.png'), clip: { x: 0, y: 0, width: 1280, height: 260 } });
  await ctx.close();
}
// ---- v3.3 plan UI: route status chip, A–F validation, final Catalyst step, Perfect Essences, exact no-route reason
{
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 1000 } }); const page = await ctx.newPage();
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.addInitScript(() => { try { localStorage.setItem('pcl-lang', 'en'); localStorage.setItem('pcl-key-check', '99.0.0'); } catch (e) {} });
  await page.goto(url); await page.waitForSelector('#raw', { state: 'attached' });
  const paste = t => page.evaluate(x => { const ta = document.querySelector('#raw'); ta.focus(); const dt = new DataTransfer(); dt.setData('text/plain', x); ta.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })); }, t);
  const txt = async sel => (await page.$(sel)) ? (await page.textContent(sel)) : '';
  await paste('Item Class: Rings\nRarity: Rare\nGrim Loop\nBreach Ring\n--------\nItem Level: 80\n--------\n+20% to Maximum Quality (implicit)\n--------\n+125 to maximum Life\n+33% to Fire Resistance\n+35% to Cold Resistance\n+30% to Lightning Resistance');
  await page.waitForTimeout(1500);
  check('v3.3: route status chip shown above the plan', /VALID|CONDITIONAL|ESTIMATED/.test(await txt('#routeStatus')), await txt('#routeStatus'));
  check('v3.3: A–F validation in the Advanced area', /A · item state[\s\S]*F · negative recipes/.test(await txt('#validationBox')), (await txt('#validationBox')).slice(0, 200));
  check('v3.3: optional final Catalyst step for the ring (max quality 40%)', /Catalyst: .*Catalyst[\s\S]*40%/.test(await txt('#timeline')), (await txt('#timeline')).slice(-400));
  check('v3.3: Catalyst block previews before → after', /→/.test(await page.evaluate(() => [...document.querySelectorAll('#totals details.budget')].map(d => d.textContent).find(t => /^Catalyst/.test(t.trim())) || '')));
  await paste('Item Class: Belts\nRarity: Rare\nX\nHeavy Belt\n--------\nItem Level: 80\n--------\n+80 to maximum Life\n+30% to Fire Resistance');
  await page.waitForTimeout(1200);
  check('v3.3: no Catalyst step or block for Belts', !/Catalyst:/.test(await txt('#timeline')));
  await paste('Item Class: Two Hand Maces\nRarity: Rare\nDoom Maul\nTemple Maul\n--------\nItem Level: 82\n--------\nAdds 20 to 30 Physical Damage\n+150 to Accuracy Rating\n15% increased Attack Speed\n+20% to Critical Damage Bonus\n+25 to Strength');
  await page.waitForTimeout(1500);
  const pe = await txt('#perfectEss');
  check('v3.3: Perfect Essence of Battle listed with +3, at-risk mods and Dextral Crystallisation', /Perfect Essence of Battle/.test(pe) && /\+3 to Level of all Attack Skills/.test(pe) && /Dextral Crystallisation/.test(pe) && /random modifier/.test(pe), pe.slice(0, 300));
  await paste('Item Class: Boots\nRarity: Unique\nBushwhack\nFaithful Leggings\n--------\nItem Level: 81\n--------\n30% increased Movement Speed');
  await page.waitForTimeout(1200);
  check('v3.3: no plan → exact reason (not a generic message)', /Reason: /.test(await txt('#noRoute')), await txt('#timeline'));
  check('v3.3: no page errors', errors.length === 0, errors.join(' | '));
  await page.screenshot({ path: join(out, 'v33-plan.png'), fullPage: false });
  await ctx.close();
}
await browser.close();
console.log('\n' + passed + '/' + (passed + failed) + ' UI button checks passed');
process.exit(failed ? 1 : 0);
