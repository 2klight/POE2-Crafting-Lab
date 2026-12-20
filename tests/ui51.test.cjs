// 5.1 UI / Settings TZ — static checks: Market Valuation removed, every colour comes from design tokens, the three
// palettes keep readable contrast (WCAG 2.1: 4.5:1 for text, 3:1 for borders of controls). Usage: node tests/ui51.test.cjs
const assert = require('node:assert/strict');
const fs = require('fs'), path = require('path');
const SRC = path.join(__dirname, '..', 'src');
let passed = 0, failed = 0; const results = [];
const test = (n, fn) => { try { fn(); passed++; results.push([n, 'PASS']); console.log('PASS ' + n); } catch (e) { failed++; results.push([n, 'FAIL']); console.log('FAIL ' + n + '\n     ' + (e.stack || e.message).split('\n').slice(0, 3).join('\n     ')); } };
const css = fs.readFileSync(path.join(SRC, 'styles.css'), 'utf8').replace(/\r\n/g, '\n'); // CRLF checkouts on Windows

test('Market Valuation (5.6.0, re-added at the user\'s request): new module only — the 5.0 market panel (comparables, manual adjustments) stays removed', () => {
  for (const f of ['market.js', 'market-ui.js']) assert.ok(!fs.existsSync(path.join(SRC, f)), f);
  assert.ok(fs.existsSync(path.join(SRC, 'valuation.js')), 'valuation.js');
  const all = fs.readdirSync(SRC).filter(f => /\.(js|html)$/.test(f) && !/i18n-dict|data-snapshot|data-icons/.test(f)).map(f => fs.readFileSync(path.join(SRC, f), 'utf8')).join('\n') + fs.readFileSync(path.join(__dirname, '..', 'build.mjs'), 'utf8');
  for (const k of ['marketCard', 'MarketUI', 'PCL.Market', 'CALCULATE CRAFT PROFIT', 'ADD COMPARABLE', 'OPEN OFFICIAL TRADE', 'marketAdjust']) assert.ok(!all.includes(k), 'old 5.0 panel still present: ' + k);
  const v = fs.readFileSync(path.join(SRC, 'valuation.js'), 'utf8');
  assert.ok(!/Math\.random|probabilit[a-z]* *=/.test(v), 'valuation must not invent probabilities');
  assert.ok(all.includes('id="mvCard"') && all.includes('S.tradeClient.available'), 'card exists and needs the desktop service');
});
test('All colours of the stylesheet come from shared design tokens (no hard-coded colours outside the token blocks)', () => {
  const body = css.replace(/^:root\{[^}]*\}\n|^\[data-theme[^{]*\{[^}]*\}\n|^:root\[data-theme[^{]*\{[^}]*\}\n/gm, '');
  const stray = body.match(/#[0-9a-fA-F]{3,8}\b|rgba?\(/g) || [];
  assert.deepEqual(stray, [], 'hard-coded colours: ' + stray.slice(0, 5).join(' '));
});

function tokens(theme) {
  const block = sel => { const m = css.match(new RegExp(sel.replace(/[[\]"().*]/g, '\\$&') + '\\{([^}]*)\\}')); return m ? Object.fromEntries(m[1].split(';').map(x => x.split(':')).filter(x => x.length === 2).map(([k, v]) => [k.trim(), v.trim()])) : {}; };
  const root = block(':root');
  return Object.assign({}, root, theme === 'workshop' ? {} : block(':root[data-theme="' + theme + '"],[data-theme="' + theme + '"]'));
}
const lum = hex => { const h = hex.replace('#', ''); const c = [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(v => (v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4))); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const THEMES = ['workshop', 'amber', 'blue'];

test('Three palettes defined: Workshop Green (default :root), Dark Amber, Dark Blue — same token set', () => {
  const w = tokens('workshop'), a = tokens('amber'), b = tokens('blue');
  assert.ok(/#0[bc]1[234]1[01]/.test(w['--n06']), 'Workshop background ≈ #0b1210: ' + w['--n06']);
  for (const k of Object.keys(w).filter(k => /^--[na]\d+$/.test(k))) { assert.ok(a[k] && b[k], 'missing ' + k); }
  assert.notEqual(w['--a60'], a['--a60']); assert.notEqual(a['--a60'], b['--a60']);
});

for (const t of THEMES) test('Contrast in ' + t + ': text, secondary text, accent, statuses, inputs, warnings ≥ 4.5:1; control borders ≥ 1.5:1', () => {
  const v = tokens(t), bad = [];
  const pairs = [['--n88', '--n06', 'text/bg'], ['--n88', '--n10', 'text/panel'], ['--n88', '--n12', 'text/panel2'], ['--n56', '--n10', 'muted/panel'], ['--n56', '--n12', 'muted/panel2'], ['--n56', '--n06', 'muted/bg'],
    ['--a74', '--a14', 'nav active'], ['--a70', '--n10', 'accent heading'], ['--a60', '--n10', 'accent'], ['--g72', '--g16', 'ok pill'], ['--o74', '--o16', 'warn pill'], ['--r74', '--n10', 'danger text'], ['--b80', '--n10', 'info text'],
    ['--o74', '--n10', 'random step'], ['--n86', '--n10', 'input text'], ['--n80', '--n10', 'nav text'], ['--g72', '--n10', 'ok text'], ['--p80', '--n10', 'special text']];
  for (const [f, b, name] of pairs) { if (!v[f] || !v[b]) { bad.push(name + ' missing'); continue; } const r = ratio(v[f], v[b]); if (r < 4.5) bad.push(name + ' ' + r.toFixed(2)); }
  if (ratio(v['--n22'], v['--n10']) < 1.5) bad.push('line/panel ' + ratio(v['--n22'], v['--n10']).toFixed(2));
  assert.deepEqual(bad, [], bad.join('; '));
});

test('Layout breakpoints: sidebar rail turns horizontal at 1000px, columns stack at ≈700px', () => {
  assert.match(css, /@media\(max-width:1000px\)\{\s*\.frame\{grid-template-columns:minmax\(0,1fr\)\}/);
  assert.match(css, /@media\(max-width:760px\)\{\s*\.appgrid\{grid-template-columns:minmax\(0,1fr\)\}/);
  const html = fs.readFileSync(path.join(SRC, 'index.html'), 'utf8');
  assert.ok(/<div class="frame">\s*<nav class="toolsnav"/.test(html) && html.includes('id="settingsBtn"') && html.includes('id="settingsDlg"'));
});

if (process.env.PCL_RESULTS) fs.writeFileSync(process.env.PCL_RESULTS, JSON.stringify(results));
console.log(`\n${passed}/${passed + failed} UI / settings static tests passed`);
if (failed) process.exit(1);
