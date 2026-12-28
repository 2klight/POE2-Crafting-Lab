// Localisation tests (Українська / English): dictionary coverage, missing keys, no mixed language in engine output,
// switching, and the Best Guides library records. Usage: node tests/i18n.test.cjs  (PCL_SNAPSHOT=… for imported data)
const assert = require('node:assert/strict');
const fs = require('fs'), path = require('path');
let acorn, walk;
// acorn is a devDependency (npm install); PCL_ACORN_DIR may point at another node_modules. Without it the source scan is skipped, not crashed.
for (const base of [null, process.env.PCL_ACORN_DIR].filter(x => x !== undefined)) { try { acorn = require(base ? require('path').join(base, 'acorn') : 'acorn'); walk = require(base ? require('path').join(base, 'acorn-walk') : 'acorn-walk'); break; } catch (e) { acorn = walk = null; } }
globalThis.PCL = {};
require('../src/i18n-dict.js'); const I18N = require('../src/i18n.js');
I18N.set('uk', { noSave: true, silent: true }); // modules below load with Ukrainian tables, like in the browser
for (const m of ['data', 'parser', 'state', 'emulator', 'calc', 'omens', 'odds', 'quality', 'engine', 'advisor', 'tools', 'methods', 'guides']) require('../src/' + m + '.js');
const { Data, Parser, Engine, Advisor, Methods, Guides } = globalThis.PCL;
const SRC = path.join(__dirname, '..', 'src');
const DICT = globalThis.PCL.I18N_DICT;
let passed = 0, failed = 0, skipped = 0;
const test = (n, fn) => { try { fn(); passed++; console.log('PASS ' + n); } catch (e) { if (e && e.skip) { skipped++; console.log('SKIP ' + n + ' — ' + e.message); return; } failed++; console.log('FAIL ' + n + '\n     ' + (e.stack || e.message).split('\n').slice(0, 3).join('\n     ')); } };
const CY = /[А-Яа-яЁёІіЇїЄєҐґ]/, RU_ONLY = /[ыэъёЫЭЪЁ]/;
const FILES = ['advisor.js', 'calc.js', 'prices.js', 'valuation.js', 'swaptest.js', 'skin-ui.js', 'profit.js', 'pricecheck.js', 'pricesearch.js', 'dbupdate.js', 'optimizer.js', 'data.js', 'emulator.js', 'engine.js', 'methods.js', 'omens.js', 'parser.js', 'quality.js', 'tools-ui.js', 'home-ui.js', 'tools.js', 'ui.js', 'settings-ui.js', 'tutorial.js', 'moddb-ui.js', 'abyss-ui.js'];

function literals(file) {
  if (!acorn) throw Object.assign(new Error('acorn is not installed (npm install, or PCL_ACORN_DIR=<node_modules>)'), { skip: true });
  const src = fs.readFileSync(path.join(SRC, file), 'utf8'); const out = [];
  const ast = acorn.parse(src, { ecmaVersion: 'latest', sourceType: 'script' }), inX = new Set();
  // 8.0.0: X('українською', 'in English') carries both languages itself: such texts are checked below, not looked up in the dictionary
  xCalls(ast, (n, side) => walk.full(side, k => { if (k.type === 'Literal') inX.add(k.start); }));
  walk.full(ast, n => { if (n.type === 'Literal' && !inX.has(n.start) && typeof n.value === 'string' && CY.test(n.value)) out.push(n.value); });
  return out;
}
function xCalls(ast, f) { walk.full(ast, n => { if (n.type === 'CallExpression' && n.callee.type === 'Identifier' && n.callee.name === 'X' && n.arguments.length === 2) n.arguments.forEach((a, i) => f(n, a, i)); }); }
function strings(o, out = [], seen = new Set()) {
  if (typeof o === 'string') out.push(o);
  else if (o && typeof o === 'object' && !seen.has(o)) { seen.add(o); for (const k of Object.keys(o)) if (!['raw', 'lines', 'source'].includes(k) || typeof o[k] !== 'string') strings(o[k], out, seen); }
  return out;
}

test('Missing-key check: every source string in the app has a Ukrainian and an English translation', () => {
  const missing = [];
  for (const f of FILES) for (const s of literals(f)) if (!DICT[s] || typeof DICT[s][0] !== 'string' || typeof DICT[s][1] !== 'string' || (!DICT[s][0] && s.trim().length > 2)) missing.push(f + ': ' + s.slice(0, 60));
  assert.deepEqual(missing, []);
});
test('Texts written as a pair X(uk, en): Ukrainian has no Russian-only letters, English has no Cyrillic', () => {
  if (!acorn) throw Object.assign(new Error('acorn is not installed'), { skip: true });
  const bad = []; let n = 0;
  for (const f of ['tools-ui.js', 'tools.js', 'moddb-ui.js', 'abyss-ui.js', 'filters-ui.js', 'assistant.js', 'assistant-kb.js', 'assistant-ui.js']) {
    const ast = acorn.parse(fs.readFileSync(path.join(SRC, f), 'utf8'), { ecmaVersion: 'latest', sourceType: 'script' });
    xCalls(ast, (c, arg, i) => walk.full(arg, k => { if (k.type !== 'Literal' || typeof k.value !== 'string') return; n++; if (i ? CY.test(k.value) : RU_ONLY.test(k.value)) bad.push(f + ': ' + k.value.slice(0, 60)); }));
  }
  assert.deepEqual(bad, []); assert.ok(n > 500, String(n));
});
test('No mixed language in the dictionary: Ukrainian has no Russian-only letters, English has no Cyrillic', () => {
  for (const [k, [uk, en]] of Object.entries(DICT)) { assert.ok(!RU_ONLY.test(uk), 'uk: ' + uk); assert.ok(!CY.test(en), 'en: ' + en); assert.ok(CY.test(uk) || uk.trim() === en.trim() || !CY.test(k) || uk.trim().length < 4, 'untranslated uk: ' + k); }
  for (const [k, v] of Object.entries(I18N.UI)) { assert.equal(v.length, 2, k); assert.ok(v[0] && v[1], k); assert.ok(!RU_ONLY.test(v[0]), k); assert.ok(!CY.test(v[1]), k); }
});
test('Every named UI key used by the interface exists (index.html, ui.js, tools-ui.js)', () => {
  const used = new Set();
  const html = fs.readFileSync(path.join(SRC, 'index.html'), 'utf8');
  for (const m of html.matchAll(/data-i18n(?:-ph|-aria|-title)?="([^"]+)"/g)) used.add(m[1]);
  for (const f of ['ui.js', 'tools-ui.js', 'home-ui.js']) for (const m of fs.readFileSync(path.join(SRC, f), 'utf8').matchAll(/\b(?:U|ui)\('([a-z][\w.-]+)'/g)) used.add(m[1]);
  const dyn = /^g\.(cat|m|level|labels|trust|fresh)\./; // built from data at runtime, checked below
  assert.deepEqual([...used].filter(k => !I18N.UI[k] && !dyn.test(k)), []);
  for (const c of Guides.CATEGORIES) assert.ok(I18N.UI['g.cat.' + c], c);
  for (const m of Guides.METHODS) assert.ok(I18N.UI['g.m.' + m], m);
  for (const g of Guides.GUIDES) { for (const l of g.labels) assert.ok(I18N.UI['g.labels.' + l], l); assert.ok(I18N.UI['g.trust.' + g.trust], g.trust); assert.ok(I18N.UI['g.level.' + g.level], g.level); }
  for (const f of ['current', 'minor', 'outdated', 'unknown']) assert.ok(I18N.UI['g.fresh.' + f]);
});
test('HTML structure is the same in every language (tags and attributes are not translated)', () => {
  const tags = s => (s.match(/<\/?[a-z0-9]+|\b(?:id|class|data-[a-z]+|for|name|value|type)="[^"]*"/gi) || []).join('|');
  for (const [k, [uk, en]] of Object.entries(DICT)) if (/</.test(k)) { assert.equal(tags(uk), tags(k), k.slice(0, 50)); assert.equal(tags(en), tags(k), k.slice(0, 50)); }
});
const ITEMS = [
  'Item Class: Boots\nRarity: Magic\nCheetah\'s Faithful Leggings of the Ice\n--------\nItem Level: 81\n--------\n30% increased Movement Speed\n+37% to Cold Resistance',
  'Item Class: Boots\nRarity: Rare\nKraken Track\nFaithful Leggings\n--------\nItem Level: 81\n--------\n30% increased Movement Speed\n+125 to maximum Life\n+37% to Cold Resistance\n+33% to Fire Resistance\n3 Life Regeneration per second',
  'Item Class: Boots\nRarity: Normal\nFaithful Leggings\n--------\nItem Level: 81',
  'Item Class: Rings\nRarity: Magic\nX\nAmethyst Ring\n--------\nItem Level: 82\n--------\n+80 to maximum Life',
  'Item Class: Body Armours\nRarity: Rare\nX\nSoldier Cuirass\n--------\nItem Level: 82\n--------\n+30% to Fire Resistance\n+20% to Cold Resistance',
  'Item Class: Boots\nRarity: Rare\nDusk Road\nFaithful Leggings\n--------\nItem Level: 81\n--------\n30% increased Movement Speed\n+37% to Cold Resistance\n--------\nCorrupted'
];
function engineStrings() {
  const out = [];
  for (const t of ITEMS) {
    const it = Parser.parse(t); const an = Engine.evaluate(it);
    strings(it.errors, out); strings(it.warnings || it.parseWarnings, out); strings(an.blockers || an.issues, out);
    for (const k of Object.keys(an.strategies || {})) { const st = an.strategies[k]; strings(st.notes, out); for (const s of st.steps) { try { strings(Advisor.describeStep(s, an), out); } catch (e) { /* step kinds without a description */ } } }
    const cov = Methods.coverage(it); for (const b of Methods.BUCKETS) for (const r of cov.buckets[b]) out.push(r.reason || '');
    strings(cov.labels, out);
  }
  return out.filter(s => typeof s === 'string');
}
test('Engine output in English contains no Cyrillic (plans, steps, reasons, method coverage)', () => {
  I18N.set('en', { noSave: true, silent: true });
  for (const k of ['Data', 'Quality', 'Omens', 'Methods', 'Advisor', 'Engine', 'Tools', 'Emulator', 'Parser', 'Calc']) I18N.retranslate(globalThis.PCL[k], new Set(['POOLS', 'ITEM_BASES', 'TEXT', 'SNAPSHOT', 'families', 'tiers']));
  I18N.retranslate(Methods.registry());
  const bad = [...new Set(engineStrings().filter(s => CY.test(s)))];
  assert.deepEqual(bad.slice(0, 10), []);
});
test('Engine output in Ukrainian contains no Russian-only letters', () => {
  I18N.set('uk', { noSave: true, silent: true });
  for (const k of ['Data', 'Quality', 'Omens', 'Methods', 'Advisor', 'Engine', 'Tools', 'Emulator', 'Parser', 'Calc']) I18N.retranslate(globalThis.PCL[k], new Set(['POOLS', 'ITEM_BASES', 'TEXT', 'SNAPSHOT', 'families', 'tiers']));
  I18N.retranslate(Methods.registry());
  const bad = [...new Set(engineStrings().filter(s => RU_ONLY.test(s)))];
  assert.deepEqual(bad.slice(0, 10), []);
});
test('Switching re-translates tables loaded earlier; in-game names never change', () => {
  I18N.set('uk', { noSave: true, silent: true });
  const lbl = Advisor.STRATEGY_META.safe.short; assert.ok(CY.test(lbl));
  I18N.set('en', { noSave: true, silent: true }); I18N.retranslate(Advisor.STRATEGY_META);
  assert.equal(Advisor.STRATEGY_META.safe.short, 'No mod removal');
  I18N.set('uk', { noSave: true, silent: true }); I18N.retranslate(Advisor.STRATEGY_META);
  assert.equal(Advisor.STRATEGY_META.safe.short, 'Без видалення модів');
  assert.equal(Advisor.STRATEGY_META.safe.name, 'Safe Craft');
  assert.equal(I18N.T('Exalted Orb'), 'Exalted Orb');
  assert.equal(I18N.inSource(() => I18N.T('Нет.')), 'Нет.');
  assert.ok(I18N.re('Item Level не найден: проверка тиров по уровню невозможна.').test('Item Level not found: tiers cannot be checked against the level.'));
});
test('Default language: English on a first start everywhere; an earlier Ukrainian user keeps Ukrainian; the saved choice wins', () => {
  const save = { navigator: globalThis.navigator, localStorage: globalThis.localStorage };
  const tryWith = (langs, store) => { Object.defineProperty(globalThis, 'navigator', { value: { languages: langs, language: langs[0] }, configurable: true }); globalThis.localStorage = { getItem: k => (store || {})[k] || null, setItem() {} }; return I18N.detect(); };
  try {
    for (const l of ['uk-UA', 'ru-RU', 'de-DE', 'en-US']) assert.equal(tryWith([l]), 'en', 'first start: ' + l);
    assert.equal(tryWith(['uk-UA'], { 'pcl-seen-version': '7.2.1' }), 'uk');
    const tz = (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone; } catch (e) { return ''; } })();
    if (!/Kiev|Kyiv/.test(tz)) assert.equal(tryWith(['de-DE'], { 'pcl-seen-version': '7.2.1' }), 'en');
    assert.equal(tryWith(['en-US'], { 'pcl-lang': 'uk' }), 'uk', 'saved choice wins');
  } finally { Object.defineProperty(globalThis, 'navigator', { value: save.navigator, configurable: true }); globalThis.localStorage = save.localStorage; }
  assert.deepEqual(Object.keys(I18N.LANGS), ['uk', 'en']);
});
test('Best Guides: every record has a valid https URL, source, category, patch, last-checked date and own summaries', () => {
  const ids = new Set();
  for (const g of Guides.GUIDES) {
    assert.ok(!ids.has(g.id), 'duplicate ' + g.id); ids.add(g.id);
    assert.match(g.url, /^https:\/\/[a-z0-9.-]+\.[a-z]{2,}\//i, g.id);
    assert.ok(g.title && g.author && g.patch && g.lang, g.id);
    assert.match(g.checked, /^\d{4}-\d{2}-\d{2}$/);
    assert.ok(g.cats.length && g.cats.every(c => Guides.CATEGORIES.includes(c)), g.id);
    assert.ok(g.methods.every(m => Guides.METHODS.includes(m)), g.id);
    assert.ok(g.sum.uk.length > 20 && g.sum.en.length > 20 && !RU_ONLY.test(g.sum.uk) && !CY.test(g.sum.en), g.id);
    assert.ok(g.sum.en.length < 420, 'summary is short, not a copied article: ' + g.id);
    if (g.start) for (const k of ['targets', 'first', 'follow', 'risks']) assert.ok(g.start[k] && g.start[k].uk && g.start[k].en, g.id + ' ' + k);
  }
  assert.ok(!Guides.GUIDES.some(g => /odds-weights-and-blocking|poe2dat\.com|community\/post\/12865/.test(g.url)), 'pages that could not be opened are not listed');
  assert.ok(Guides.GUIDES.filter(g => g.featured).length >= 8);
});
test('Best Guides: outdated guides are flagged against the data patch; filters work', () => {
  const old = Guides.GUIDES.find(g => g.patch === '0.3');
  assert.equal(Guides.freshness(old, '1.0.0c'), 'outdated');
  assert.equal(Guides.freshness(Guides.GUIDES.find(g => g.id === 'bvz-boots'), '1.0.0c'), 'minor');
  assert.equal(Guides.freshness(Guides.GUIDES.find(g => g.id === 'maxdps-100c'), '1.0.0c'), 'current');
  assert.equal(Guides.freshness(Guides.GUIDES.find(g => g.id === 'mob-pro'), '1.0.0c'), 'unknown');
  const boots = Guides.filter(Guides.GUIDES, { cat: 'boots' }); assert.ok(boots.length >= 2 && boots.every(g => g.cats.includes('boots')));
  assert.ok(Guides.filter(Guides.GUIDES, { patch: 'old' }).every(g => !/^1\.0/.test(g.patch)));
  assert.equal(Guides.filter(Guides.GUIDES, { fav: true, favs: ['bvz-omens'] }).length, 1);
  assert.ok(Guides.filter(Guides.GUIDES, { q: 'desecration' }).some(g => g.id === 'bvz-desecration'));
});
test('Best Guides: guide bases exist in the imported data (when loaded) and build a plan without touching any state', () => {
  if (!Data.SNAPSHOT) return;
  for (const g of Guides.GUIDES.filter(x => x.start && x.start.base)) {
    const b = Data.ITEM_BASES[g.start.base]; assert.ok(b, g.id + ': ' + g.start.base); assert.equal(b.item_class, g.start.cls, g.id);
    const it = Parser.parse('Item Class: ' + g.start.cls + '\nRarity: Normal\n' + g.start.base + '\n--------\nItem Level: ' + (g.start.ilvl || 82) + '\n--------');
    assert.ok(!it.errors.length, g.id + ' ' + JSON.stringify(it.errors)); assert.ok(Engine.evaluate(it).canPlan, g.id);
  }
});
console.log('\n' + passed + '/' + (passed + failed) + ' i18n & guides tests passed' + (skipped ? ' (' + skipped + ' skipped: acorn not installed)' : ''));
process.exitCode = failed ? 1 : 0;
