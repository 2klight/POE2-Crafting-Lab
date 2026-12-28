// 8.0.0 — mod database, Abyss page, bones and bench materials of every item type.   PCL_SNAPSHOT=./src/data-snapshot.js node tests/v80.test.cjs
const assert = require('node:assert/strict'), path = require('node:path');
const real = !!process.env.PCL_SNAPSHOT; globalThis.PCL = {}; if (real) require(path.resolve(process.env.PCL_SNAPSHOT));
for (const m of ['i18n-dict', 'i18n', 'data', 'knowledge', 'parser', 'state', 'catalyst', 'emulator', 'calc', 'omens', 'odds', 'bench', 'quality', 'validator', 'engine', 'advisor', 'prices', 'pricecheck', 'feedback', 'valuation', 'swaptest', 'profit', 'guides', 'tools', 'lootfilters', 'moddb', 'assistant-kb', 'assistant']) require('../src/' + m + '.js');
const { Data, Parser, Engine, Emulator, Profit, Odds, Tools, Guides, ModDB: DB, I18N, Knowledge } = globalThis.PCL;
let ok = 0, bad = 0, skip = 0; const run = (n, f) => { try { f(); ok++; console.log('PASS ' + n); } catch (e) { bad++; console.log('FAIL ' + n + '\n     ' + e.message.split('\n').slice(0, 6).join('\n     ')); } };
const test = (n, f) => { if (!real) { skip++; return; } run(n, f); };
const parse = (c, r, b, mods, il) => Parser.parse(`Item Class: ${c}\nRarity: ${r}\n${r === 'Rare' ? 'Test\n' : ''}${b}\n--------\nItem Level: ${il || 82}\n--------\n${mods.join('\n')}`), ev = (...a) => Engine.evaluate(parse(...a));
const every = f => { for (const g of DB.GROUPS) for (const c of g.cls) for (const k of DB.kinds(c)) f(c, k, DB.rows(c, k.id)); };
const uk = f => { const l = I18N.lang; I18N.set('uk'); try { f(); } finally { I18N.set(l); } };

// ---------------------------------------------------------------- data and parser
test('V80-1 an id is unique inside a pool, and a shared affix name does not mix two mods', () => {
  for (const [id, p] of Object.entries(Data.POOLS)) { const l = p.families.concat(...Object.values(p.specialFamilies || {})).map(f => f.id); assert.equal(new Set(l).size, l.length, id); }
  const it = Parser.parse('Item Class: Amulets\nRarity: Rare\nTest\nLunar Amulet\n--------\nItem Level: 82\n--------\n{ Desecrated Suffix Modifier "Ulaman\'s" (Tier: 1) }\n+1 to Level of all Skills\n{ Suffix Modifier "of the Sorcerer" (Tier: 1) }\n+3 to Level of all Spell Skills');
  assert.equal(it.mods.length, 2); assert.notEqual(it.mods[0].family, it.mods[1].family);
});
run('V80-2 shields, bucklers and foci take a Rib and the armour materials; a quiver is no weapon but takes a Jawbone', () => {
  for (const c of ['Shields', 'Foci', 'Body Armours', 'Helmets', 'Gloves', 'Boots'].concat(real ? ['Bucklers', 'Tower Shields', 'Targes', 'Crest Shields'] : [])) { assert.ok(Data.bonesFor(c, 82).filter(b => b.usable).every(b => /rib/.test(b.id)) && Data.bonesFor(c, 82).length, c); assert.ok(Data.forgeFor(c, 82).every(m => /hide|bloodvial/i.test(m.id + m.name)), c); }
  assert.ok(Data.bonesFor('Quivers', 82).every(b => /jawbone/.test(b.id))); assert.ok(Data.bonesFor('One Hand Swords', 82).every(b => /jawbone/.test(b.id))); assert.ok(Data.bonesFor('Rings', 82).every(b => /collarbone/.test(b.id)));
});
run('V80-3 basic marks stop at Item Level 64, like the Gnawed bones', () => {
  for (const id of ['scarlet-hide', 'crimson-iron', 'vermilion-gold']) assert.equal(Data.forgeMaterial(id).maxItemLevel, 64, id);
  for (const c of ['Boots', 'Shields', 'One Hand Swords', 'Rings', 'Belts']) { const low = Data.forgeFor(c, 64).map(m => m.id), high = Data.forgeFor(c, 65).map(m => m.id); assert.equal(low.length, high.length + 1, c); assert.ok(high.every(x => low.includes(x))); }
  const it = parse('Boots', 'Rare', 'Faithful Leggings', ['30% increased Movement Speed'], 80); assert.equal(Emulator.forgeCheck(it, { material: 'scarlet-hide' }).ok, false); assert.equal(Emulator.forgeCheck(it, { material: 'incurable-hide' }).ok, true);
  assert.equal(Knowledge.rule('forgemark.basic_ilvl_cap').status, 'CROSS_CHECKED');
});
test('V80-4 a plan for a shield or a focus uses the Rib, never a Jawbone', () => {
  for (const [c, b, mods] of [['Shields', 'Effigial Tower Shield', ['+140 to maximum Life', '+40% to Fire Resistance']], ['Foci', 'Twig Focus', ['+80 to maximum Energy Shield', '+30% to Cold Resistance']]]) {
    const an = ev(c, 'Rare', b, mods), ids = Object.values(an.strategies || {}).flatMap(p => p.steps).flatMap(s => s.components.map(x => x.id)); assert.ok(!ids.some(id => /jawbone|-iron|collarbone/.test(id)), c + ' ' + ids.join()); }
});
test('V80-5 the belt legacy: readable text, and any legacy on the item is recognised', () => {
  const l = Object.values(Data.POOLS).filter(p => p.itemClass === 'Belts').flatMap(p => p.specialFamilies.bloodforged || []); assert.ok(l.some(f => f.text[0] === 'Legacy of <Utility Flask>')); assert.ok(!l.some(f => /&lt;|Legacy of Legacy/.test(f.text.join())));
  const it = Parser.parse('Item Class: Belts\nRarity: Rare\nTest\nHeavy Belt\n--------\nItem Level: 82\n--------\n{ Suffix Modifier "of Blood" (Tier: 1) }\nLegacy of Amethyst (bloodforged)'); assert.ok(it.mods[0].family && it.mods[0].bloodforged && it.mods[0].side === 'Suffix');
});

// ---------------------------------------------------------------- the database
test('V80-6 every item type has mods, every row a key of its own, tiers from best to worst', () => {
  let n = 0; every((c, k, rows) => { n++; assert.ok(rows.length > 3, c); assert.equal(new Set(rows.map(r => r.key)).size, rows.length, c + ' ' + k.id); for (const r of rows) { assert.ok(['Prefix', 'Suffix'].includes(r.side), c + ' ' + r.key); assert.ok(r.text.length && !/undefined|\[object|&lt;/.test(r.text.join()), r.key); for (let i = 1; i < r.tiers.length; i++) assert.ok(r.tiers[i].tier > r.tiers[i - 1].tier, c + ' ' + r.key); } });
  assert.ok(n > 60); for (const c of ['Boots', 'Helmets', 'Gloves', 'Body Armours']) assert.equal(DB.kinds(c).length >= 6, true, c);
});
test('V80-6b the Mark of the Abyssal Lord is listed once and says it takes either side', () => { const m = DB.rows('Boots', 'str_int').filter(r => /Mark of the Abyssal Lord/.test(r.text.join())); assert.equal(m.length, 1); assert.ok(m[0].either); });
test('V80-7 what is worth money comes first, junk last, and both agree with the item card', () => {
  const b = DB.rows('Boots', 'str_int'), rank = m => (m === 'price' ? 0 : m === 'junk' ? 2 : 1); for (const s of ['base', 'abyss']) { const l = b.filter(r => r.src === s).map(r => rank(r.mark)); assert.deepEqual(l, l.slice().sort(), s); }
  const of = f => b.find(r => r.src === 'base' && r.family === f); assert.equal(of('movement_speed').mark, 'price'); assert.equal(of('fire_res').mark, 'price'); assert.equal(b.find(r => /Life Regeneration per second/.test(r.text.join())).mark, 'junk'); assert.equal(b.find(r => /Stun Threshold$/.test(r.text.join()) && r.text.length === 1).mark, 'junk');
});
test('V80-8 the search understands three languages, slang, numbers and a pasted line', () => {
  const has = (q, c, k, re) => { const p = DB.parse(q), l = DB.rows(c, k).filter(r => DB.match(r, p)); assert.ok(l.length && l.some(r => re.test(r.text.join(' / '))), q + ' → ' + l.map(r => r.text.join('/')).slice(0, 4).join('; ')); return l; };
  for (const q of ['movement speed', 'ms', 'швидкість', 'скорость бега', 'мувспід']) has(q, 'Boots', 'str_int', /increased Movement Speed/); for (const q of ['fire res', 'опір вогню', 'рез огню', 'вогняний опір']) has(q, 'Boots', 'str_int', /to Fire Resistance/);
  for (const q of ['life', 'життя', 'хп', 'здоровье']) has(q, 'Boots', 'str_int', /to maximum Life/); for (const q of ['spirit', 'спіріт', 'спирит', 'дух']) has(q, 'Amulets', 'all', /to Spirit/); has('рівень вмінь', 'Amulets', 'all', /to Level of all/);
  const p = DB.parse('life 125'); assert.deepEqual(p.nums, [125]); assert.equal(DB.tierOf(DB.rows('Boots', 'str_int').find(r => r.family === 'life_flat'), p.nums).tier, 2);
  assert.equal(DB.parse('чоботи швидкість').cls, 'Boots'); assert.equal(DB.parse('каблучка опір').cls, 'Rings'); assert.equal(DB.parse('  '), null);
  const line = has('+125(120-134) to maximum Life', 'Boots', 'str_int', /to maximum Life/); assert.equal(line.length, 1);
  assert.ok(DB.elsewhere(DB.parse('spirit'), 'Boots')[0].text.join() === '+# to Spirit', 'the closest text first');
});
test('V80-9 the card: only ways that exist, with an estimate that adds up', () => {
  every((c, k, rows) => { for (const r of rows) { const how = DB.card(r, { ilvl: 82 }).how; if ((DB.groupOf(c) || {}).plain) continue; assert.ok(how.length, c + ' ' + r.key); assert.ok(!how.some(h => h.comps.some(x => !x)), r.key); if (r.src === 'blood') assert.deepEqual(how.map(h => h.id), ['blood']); if (r.src === 'essence') assert.ok(how.every(h => h.id === 'essence')); if (r.src === 'abyss') assert.ok(how.some(h => h.id === 'abyss')); } });
  const l = DB.rows('Boots', 'str_int').filter(r => r.src === 'base' && r.side === 'Suffix'), sum = l.reduce((t, r) => { const o = DB.card(r, { ilvl: 82 }).how.find(h => h.id === 'orb').odds[0].p; return [t[0] + o.lo, t[1] + o.hi]; }, [0, 0]); assert.ok(sum[0] <= 1.0001 && sum[1] >= 0.9999, sum.join());
});
test('V80-10 the player\'s own item: its mods, its tier and what they block', () => {
  const it = parse('Boots', 'Rare', 'Faithful Leggings', ['30% increased Movement Speed', '+37% to Cold Resistance'], 81), at = DB.place(it); assert.deepEqual([at.cls, at.kind], ['Boots', 'str_int']);
  const rows = DB.rows(at.cls, at.kind), on = DB.onItem(it, rows); assert.equal(on.own.size, 2); assert.ok([...on.own.values()].every(x => x.tier === 2)); assert.ok(on.taken.has(rows.find(r => r.family === 'cold_res').group));
  assert.equal(DB.place(parse('Boots', 'Rare', 'No Such Base', ['30% increased Movement Speed'])), null);
});

// ---------------------------------------------------------------- Abyss: the chance and the lords
test('V80-11 a Reveal has two chances: something useful and the best mod; the second is never larger', () => {
  const an = ev('Boots', 'Rare', 'Faithful Leggings', ['30% increased Movement Speed', '+125 to maximum Life', '+37% to Cold Resistance', '+33% to Fire Resistance'], 81), s = an.strategies.optimal.steps.find(x => x.kind === 'desecrate'); assert.ok(s, 'the plan uses a bone');
  const c = Profit.checkpoint(s, an); assert.ok(c.any && c.also.length, 'good mods are counted'); assert.ok(c.any.hi > c.chance.hi); assert.equal(Profit.shown(c), c.any); assert.ok(!c.also.some(h => c.hits.some(x => x.family === h.family)));
  const sd = Engine.abyssPicks(an, { side: s.side }).sides[0], good = sd.good.filter(r => !r.conditional && !r.offType).map(r => r.family); assert.ok(c.also.every(h => good.includes(h.family)), 'only what the hint calls good');
});
test('V80-12 lord mods: each has its lord, the Omens fit weapons and jewellery only', () => {
  let n = 0; every((c, k, rows) => { for (const r of rows) if (r.src === 'abyss' && r.lord) { n++; assert.ok(DB.LORD_OMEN[r.lord] && Data.omen(DB.LORD_OMEN[r.lord]), r.lord); } }); assert.ok(n > 500);
  assert.ok(DB.LORD_ITEMS('Rings') && DB.LORD_ITEMS('Bows') && !DB.LORD_ITEMS('Boots') && !DB.LORD_ITEMS('Foci'));
  const boots = Tools.abyssFind({ itemClass: 'Boots', baseType: 'Faithful Leggings', itemLevel: 81 }).omens.find(o => o.id === 'omen-liege'), ring = Tools.abyssFind({ itemClass: 'Rings', baseType: 'Ruby Ring', itemLevel: 81 }).omens.find(o => o.id === 'omen-liege'); assert.ok(boots.unavailable && ring.use === 'conditional' && /Amanamu/.test(ring.reason));
});
test('V80-13 focus: Energy Shield is worth taking at the Reveal', () => {
  const an = ev('Foci', 'Rare', 'Twig Focus', ['+30% to Cold Resistance']), p = Engine.abyssPicks(an, { side: 'Prefix' }); assert.ok(p.sides[0].best.concat(p.sides[0].good).some(r => /Energy Shield/.test(r.text)), p.sides[0].best.map(r => r.text).join('; '));
});

// ---------------------------------------------------------------- pages
test('V80-14 route comparison: a difference inside the noise is called a tie and the cheaper route wins', () => {
  const r = (id, p, orbs) => ({ id, route: id, trials: 2000, pRoute: p, pLostKeep: 0, pFractJunk: 0, eGood: 0.4, resources: { orbs, omens: 1, bonesForgemarks: 0, essences: 0 } });
  const t = Tools.compareWhatIf([r('A', 0.094, 1), r('B', 0.096, 2)]); assert.ok(t.tie && t.best === 'A'); const w = Tools.compareWhatIf([r('A', 0.09, 1), r('B', 0.2, 2)]); assert.ok(!w.tie && w.best === 'B');
});
run('V80-15 guide search: words in any order and three languages', () => {
  const n = q => Guides.filter(Guides.GUIDES, { q }).length; for (const q of ['boots', 'чоботи', 'сапоги', 'boots essence', 'essence boots', 'амулет', 'кільця', 'прибуткові']) assert.ok(n(q) > 0, q); assert.equal(n('чоботи'), n('сапоги')); assert.equal(n('xyzzy'), 0); assert.ok(n('ring') < Guides.GUIDES.length / 3, '"ring" is not "during"'); assert.equal(n(''), Guides.GUIDES.length);
});
test('V80-16 both languages: names and texts of the database have no Cyrillic in English', () => {
  const l = I18N.lang; try { I18N.set('en'); every((c, k, rows) => { assert.ok(!/[А-яІіЇїЄє]/.test(DB.name(c) + k.label), c); const h = DB.card(rows[0], { ilvl: 82 }).how; assert.ok(!/[А-яІіЇїЄє]/.test(JSON.stringify(h)), c); }); } finally { I18N.set(l); }
  uk(() => { assert.equal(DB.name('Boots'), 'Чоботи'); assert.ok(/[А-яІіЇїЄє]/.test(DB.card(DB.rows('Boots', 'str_int')[0], {}).how[0].text)); });
});
// ---------------------------------------------------------------- a second bone, and what a plain copy leaves out
test('V80-17 a bad Desecrated mod is marked first, then the open slot takes a second bone; a good one is never touched', () => {
  const boots = (sfx, more = []) => ev('Boots', 'Rare', 'Faithful Leggings', ['35% increased Movement Speed', '+140 to maximum Life', '+42% to Cold Resistance', ...more, '{ Desecrated Suffix Modifier (Tier: 3) }', sfx + ' (desecrated)'], 82), kinds = an => an.strategies.optimal.steps.filter(x => !x.optional).map(x => x.kind);
  const bad = boots('+260 to Stun Threshold', ['+43% to Fire Resistance']), k = kinds(bad); assert.deepEqual(k.slice(0, 4), ['forgemark', 'desecrate', 'reveal', 'reforge'], k.join());
  const st = bad.strategies.optimal.steps[0], text = globalThis.PCL.Advisor.describeStep(st, bad); assert.ok(st.freesBone && st.removes.desecrated); assert.ok(/свободный слот|вільний слот|open slot/.test(text.reason) && text.failures.length === 1, text.reason);
  assert.ok(!kinds(boots('+27% to Chaos Resistance', ['+43% to Fire Resistance'])).includes('forgemark'), 'a good Desecrated mod stays');
  // no open slot: no bone, because it would remove a random mod first
  const full = kinds(boots('+260 to Stun Threshold', ['+43% to Fire Resistance', '85% increased Armour and Energy Shield'])); assert.ok(full.includes('reforge') && !full.includes('desecrate'), full.join());
  // the emulator agrees that the marked item takes the bone
  const it = bad.item, m = Emulator.apply(it, 'forgemark', { material: 'incurable-hide', target: st.removes.index }, Emulator.rng(1)); assert.ok(m.ok, m.reason); const b = Emulator.apply(m.item, 'desecrate', { bone: 'preserved-rib' }, Emulator.rng(2)); assert.ok(b.ok, b.reason); assert.equal(b.item.mods.filter(x => x.marker).length, 1);
  assert.equal(Knowledge.rule('forgemark.on_desecrated').status, 'CROSS_CHECKED');
});
test('V80-18 a mark or an unrevealed mod keeps the side of its header, or gets the only side that is left', () => {
  const it = (...l) => parse('Boots', 'Rare', 'Faithful Leggings', l, 82), last = x => x.mods[x.mods.length - 1], two = ['35% increased Movement Speed', '+140 to maximum Life'], P3 = [...two, '85% increased Armour and Energy Shield'];
  assert.equal(last(it(...two, '{ Suffix Modifier }', 'Greater Forgemark')).side, 'Suffix'); assert.equal(last(it(...two, '{ Desecrated Prefix Modifier }', 'Unrevealed Desecrated Modifier')).side, 'Prefix');
  const f = last(it(...P3, '+42% to Cold Resistance', 'Greater Forgemark')); assert.equal(f.side, 'Suffix'); assert.equal(f.sideConfidence, 'derived'); assert.equal(last(it(...two, '+42% to Cold Resistance', 'Greater Forgemark')).side, null, 'both sides open: unknown stays unknown');
});
test('V80-19 one open slot is filled before the bench, and a hidden mod is always revealed first', () => {
  const k = l => ev('Boots', 'Rare', 'Faithful Leggings', l, 82).strategies.optimal.steps.filter(x => !x.optional).map(x => x.kind), base = ['35% increased Movement Speed', '+140 to maximum Life', '+42% to Cold Resistance'];
  const a = k([...base, '85% increased Armour and Energy Shield', 'Greater Forgemark']); assert.ok(a.length > 1 && a[a.length - 1] === 'reforge' && a[0] !== 'reforge', a.join());
  for (const l of [[...base, 'Unrevealed Desecrated Modifier'], [...base, '+43% to Fire Resistance', 'Unrevealed Desecrated Modifier'], [...base, '+43% to Fire Resistance', '85% increased Armour and Energy Shield', '{ Suffix Modifier }', 'Unrevealed Desecrated Modifier']]) assert.equal(k(l)[0], 'reveal', l.join(' / '));
  const an = ev('Boots', 'Rare', 'Faithful Leggings', [...base, 'Unrevealed Desecrated Modifier'], 82); assert.equal(an.strategies.optimal.steps[0].sideGuess, true);
  // a mark waits while the hidden mod is revealed: a miss can then be marked too
  const w = k([...base, '85% increased Armour and Energy Shield', '{ Suffix Modifier }', 'Greater Forgemark', '{ Suffix Modifier }', 'Unrevealed Desecrated Modifier']); assert.ok(w.indexOf('reveal') === 0 && w.indexOf('reforge') > 0, w.join());
});
console.log(real ? `\n${ok}/${ok + bad} v8.0 checks passed` : `\n${ok}/${ok + bad} v8.0 checks passed, ${skip} need the imported snapshot`); if (bad) process.exit(1);
