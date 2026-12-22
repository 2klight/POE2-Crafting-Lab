// 6.2.0 — what sells per item type, Essence by value, buyer styles, sockets, trade check of the guides.
const assert = require('node:assert/strict'), path = require('path');
globalThis.PCL = {};
const snap = process.env.PCL_SNAPSHOT; let passed = 0, failed = 0, total = 0;
if (snap) require(path.resolve(snap));
for (const m of ['i18n-dict', 'i18n', 'data', 'knowledge', 'parser', 'state', 'catalyst', 'emulator', 'calc', 'omens', 'odds', 'quality', 'validator', 'engine', 'advisor', 'prices', 'pricecheck', 'profit', 'classvalue', 'guides']) require('../src/' + m + '.js');
const { Parser, Engine, Profit, Quality } = PCL, LG = Profit.Ledger;
const test = (n, fn, real) => { if (real && !snap) return; total++; try { fn(); passed++; console.log('PASS ' + n); } catch (e) { failed++; console.log('FAIL ' + n + '\n     ' + String(e.message).split('\n').slice(0, 6).join('\n     ')); } };
const I = (c, r, b, m) => Parser.parse('Item Class: ' + c + '\nRarity: ' + r + '\nT\n' + b + '\n--------\nItem Level: 82\n--------\n' + m.join('\n'));
const ev = (it, o) => Engine.evaluate(it, Object.assign({ strategy: 'optimal' }, o));
const inv = it => Profit.invest(ev(it));
const { Odds, Data, Guides } = PCL, B = 'Sandsworn Sandals';
const near = (a, b, m) => assert.ok(Math.abs(a - b) < 1e-9, m || a + ' ≠ ' + b);

const CV = PCL.ClassValue, M = (c, b, m) => Parser.parse('Item Class: ' + c + '\nRarity: Magic\n' + b + '\n--------\nItem Level: 82\n--------\n' + m.join('\n'));
const ess = an => { const s = an.strategies[an.recommended].steps.find(x => x.kind === 'essence'); return s ? s.essence : null; };
const rune = (cls, base, mod, sockets) => { const an = Engine.evaluate(Parser.parse('Item Class: ' + cls + '\nRarity: Rare\nT\n' + base + '\n--------\n' + (sockets ? 'Sockets: ' + sockets + '\n--------\n' : '') + 'Item Level: 82\n--------\n' + mod)); return an.strategies[an.recommended].steps.find(s => s.kind === 'rune'); };
const memory = () => { const m = {}; return { getItem: k => (k in m ? m[k] : null), setItem: (k, x) => { m[k] = x; } }; };

(async () => {
  const at = async (n, fn, real) => { if (real && !snap) return; total++; try { await fn(); passed++; console.log('PASS ' + n); } catch (e) { failed++; console.log('FAIL ' + n + '\n     ' + String(e.message).split('\n').slice(0, 4).join('\n     ')); } };
  test('V62-S-1 sockets: two on a body armour and two-handed weapons, one elsewhere; the item\'s own extra socket counts', () => {
    const q = r => r.components.map(c => c.id.replace('artificer_s_orb', 'orb').replace(/.*rune$/, 'rune') + c.qty).join(',');
    assert.equal(q(rune('Body Armours', 'Vile Robe', '+42% to Fire Resistance')), 'orb2,rune2'); assert.equal(q(rune('Body Armours', 'Vile Robe', '+42% to Fire Resistance', 'S S S')), 'rune3');
    for (const [c, b] of [['Two Hand Swords', 'Corroded Longsword'], ['Bows', 'Gemini Bow'], ['Crossbows', 'Siege Crossbow'], ['Quarterstaves', 'Aegis Quarterstaff'], ['Talismans', 'Fang Talisman']]) assert.equal(q(rune(c, b, '175% increased Physical Damage')), 'orb2,rune2', c);
    for (const [c, b, m] of [['Helmets', 'Ancestral Tiara', '+42% to Fire Resistance'], ['Daggers', 'Crescent Dagger', '175% increased Physical Damage'], ['Wands', 'Dueling Wand', '29% increased Cast Speed']]) assert.equal(q(rune(c, b, m)), 'orb1,rune1', c);
  }, true);
  test('V62-S-2 two equal runes are one line of text: 36% = two Greater Iron Runes, no step left', () => {
    const line = v => ({ itemClass: 'Body Armours', sockets: 'S S', runeMods: [v + '% increased Armour, Evasion and Energy Shield (rune)'] });
    assert.equal(Data.RUNE_FINISH.sockets(line(36)).free, 0); assert.equal(Data.RUNE_FINISH.sockets(line(18)).free, 1);
  }, true);
  test('V62-P-1 every craftable class has a profile and a plan: talismans and traps included', () => {
    for (const [c, b] of [['Talismans', 'Fang Talisman'], ['Traps', 'Heavy Trap']]) { const an = Engine.evaluate(M(c, b, ['175% increased Physical Damage'])); assert.ok(an.strategies && an.strategies.optimal.steps.length > 2, c); assert.equal(an.mods[0].verdict, 'core'); }
    assert.ok(Data.profileFor('Foci').prefix.defence >= 70); assert.ok(Data.profileFor('Sceptres').prefix.spirit >= 90);
  }, true);
  test('V62-B-1 one item, one buyer: attack ring, caster ring, attack gloves', () => {
    const t = (c, b, m) => { const an = Engine.evaluate(M(c, b, m)); return [an.profile.style, an.target.Prefix.map(x => x.category).join(), an]; };
    let r = t('Rings', 'Gold Ring', ['Adds 27 to 41 Fire damage to Attacks', '+42% to Fire Resistance']); assert.equal(r[0], 'attack'); assert.equal(r[1], 'damage,damage,damage');
    for (const s of r[2].strategies.optimal.steps) { const c = Profit.checkpoint(s, r[2]); if (c) assert.ok(!c.hits.some(h => /increased (Fire|Cold|Lightning|Chaos) Damage$/.test(h.line)), 'no caster line on an attack ring'); }
    r = t('Rings', 'Gold Ring', ['37% increased Fire Damage', '20% increased Cast Speed']); assert.equal(r[0], 'caster');
    for (const s of r[2].strategies.optimal.steps) { const c = Profit.checkpoint(s, r[2]); if (c) assert.ok(!c.hits.some(h => /to Attacks$/.test(h.line)), 'no attack line on a caster ring'); }
    r = t('Gloves', 'Polished Bracers', ['Adds 27 to 41 Fire damage to Attacks']); assert.equal(r[0], 'attack'); assert.equal(ess(r[2]), null); // no Essence gives attack mods on gloves → Regal
    assert.equal(t('Gloves', 'Sirenscale Gloves', ['95% increased Energy Shield', '+42% to Fire Resistance'])[0], undefined);
  }, true);
  test('V62-E-1 the Essence is chosen by value: a resistance on a helmet (6.2.1: the trade pays more for it than for Rarity), a new resistance on belts and rings', () => {
    assert.equal(ess(Engine.evaluate(M('Helmets', 'Ancestral Tiara', ['95% increased Energy Shield', '+42% to Fire Resistance']))).category, 'res_cold');
    assert.match(ess(Engine.evaluate(M('Helmets', 'Ancestral Tiara', ['95% increased Energy Shield', '17% increased Rarity of Items found']))).category, /^res_/);
    for (const [c, b] of [['Belts', 'Heavy Belt'], ['Rings', 'Gold Ring']]) { const e = ess(Engine.evaluate(M(c, b, ['+42% to Fire Resistance']))); assert.match(e.category, /^res_(cold|lightning)$/, c); assert.equal(e.grade, 'greater'); }
  }, true);
  test('V62-M-1 maximum resistance is its own stat; a shield does not ask for Fire Resistance twice', () => {
    const an = Engine.evaluate(M('Tower Shields', 'Tawhoan Tower Shield', ['105% increased Armour', '+42% to Fire Resistance']));
    assert.equal(an.target.Suffix.map(t => t.category).sort().join(), 'res_cold,res_fire,res_lightning'); assert.ok(an.pool.families.some(f => f.category === 'max_res'));
  }, true);
  test('V62-V-1 every type has a core, a Magic → Rare step and 3+ claims; every claim is a real mod of its base; sources are https and dated or marked', () => {
    assert.ok(CV.CLASSES.length >= 25); const ids = new Set(Guides.GUIDES.map(g => g.id));
    for (const d of CV.CLASSES) {
      for (const k of ['core', 'plus', 'minus']) assert.ok(d[k].uk.length && d[k].uk.length === d[k].en.length, d.id + ' ' + k);
      assert.ok(d.rare.uk && d.rare.en && d.claims.length >= 2 && d.page && (d.evidence.length || d.unproven), d.id); for (const g of d.guides) assert.ok(ids.has(g), g);
      for (const e of d.evidence) { assert.match(e.url, /^https:/); assert.ok(e.uk && e.en && e.src && 'date' in e, d.id); }
      assert.ok(!/[\u0400-\u04FF]/.test(JSON.stringify([d.name.en, d.core.en, d.plus.en, d.minus.en, d.rare.en, d.evidence.map(e => e.en), d.claims.map(x => x.label.en)])), d.id);
      if (!snap) continue;
      const b = Data.ITEM_BASES[d.base]; assert.ok(b, d.base); const pool = Data.POOLS[b.pool];
      for (const cl of d.claims) if (cl.line) { const f = pool.families.find(x => x.text.length === 1 && x.text[0].toLowerCase() === cl.line.replace(/[\d.]+/g, '#').toLowerCase()); assert.ok(f, d.id + ': ' + cl.line); assert.equal(f.side, cl.side, d.id + ' ' + cl.id); if (cl.category !== 'res') assert.equal(f.category, cl.category, d.id + ' ' + cl.id); }
    }
  });
  await at('V62-V-2 trade check: compares with the profile item, waits when asked, thin samples prove nothing', async () => {
    const d = CV.CLASSES.find(x => x.id === 'helmet'); let waits = 0, first = true; const price = { base: 100, rarity: 180, crit: 120, minion: 105, res: 300, def: 110 };
    const check = async (spec, key) => { const id = key.split('|')[2]; if (id === 'rarity' && first) { first = false; throw Object.assign(new Error('x'), { code: 'rate_limited', retryAfter: 5 }); } assert.equal(spec.mods.length, id === 'base' || id === 'def' ? 1 : 2); return { chaos: price[id], total: 9, sample: id === 'res' ? 2 : 9 }; };
    const r = await CV.run(d, { check, sleep: async ms => { waits += ms; } });
    assert.equal(waits, 5000); assert.deepEqual(['rarity', 'crit', 'minion', 'res'].map(k => k + ':' + r.claims[k].verdict), ['rarity:yes', 'crit:weak', 'minion:no', 'res:few']); assert.equal(r.claims.rarity.ratio, 1.8); assert.equal(r.claims.rarity.rel, 1);
    const lost = await CV.run(d, { check: async (s, k) => ({ chaos: 100, total: 9, sample: 9, skipped: /crit/.test(k) ? [d.claims.find(x => x.id === 'crit').line] : [] }), sleep: async () => {} }); assert.equal(lost.claims.crit.verdict, 'few'); assert.equal(lost.claims.rarity.verdict, 'no'); // a stat the site does not know proves nothing
    await assert.rejects(CV.run(d, { check, sleep: async () => {}, cancelled: () => true }), /cancelled/);
  });
  // the user's own report of 22 Dec 2026 (Conquerors of Wraeclast), stored by 6.2.0
  const REPORT = () => { const R = { body_es: [6, { spirit: 413.5, life: 27.6, res: 110.3 }], body_ev: [7, { spirit: 551.3, life: 137.8, res: 55.1 }], helmet: [16, { rarity: 27.6, crit: 90, minion: 110.3, res: 55.1 }], gloves: [0.1, { dmg2: 1, aspd: null, skill: 10, res: 0.1, rarity: 0.1 }], boots: [5, { ms: 27.6, life: 55.1, rarity: 27.6, res: 40 }], belt: [0.9, { life: 8, res: 27.6, str: 3 }] };
    const d = { league: 'L', classes: {} }; for (const [k, [b, cl]] of Object.entries(R)) { d.classes[k] = { at: Date.now(), base: { chaos: b, total: 999, sample: 5 }, claims: {} }; for (const [i, x] of Object.entries(cl)) d.classes[k].claims[i] = { chaos: x, total: x === null ? 0 : 300, sample: x === null ? 0 : 5 }; } return d; };
  await at('V62-V-3 the user\'s report moves the plan the right way: mods are ranked, a middle Life never becomes valuable by a T1 price, noise proves nothing', async () => {
    const st = memory(); CV.save(st, REPORT()); CV.apply(st, 'L');
    const q = (c, b, m) => { const an = ev(I(c, 'Rare', b, m)); return an.quality[an.quality.length - 1].rec; };
    assert.equal(q('Body Armours', 'Vile Robe', ['105% increased Energy Shield', '+42% to Cold Resistance', '+130 to maximum Life']), 'REPLACE');
    assert.equal(q('Body Armours', 'Slipstrike Vest', ['105% increased Evasion Rating', '+42% to Cold Resistance', '+130 to maximum Life']), 'REPLACE');
    assert.equal(q('Body Armours', 'Slipstrike Vest', ['105% increased Evasion Rating', '+42% to Cold Resistance', '+240 to maximum Life']), 'KEEP');
    for (const [c, b, m] of [['Helmets', 'Ancestral Tiara', '95% increased Energy Shield'], ['Boots', 'Sekhema Sandals', '35% increased Movement Speed'], ['Body Armours', 'Vile Robe', '105% increased Energy Shield']]) assert.match(ess(Engine.evaluate(M(c, b, [m, '+42% to Fire Resistance']))).category, /^res_/, c);
    assert.equal(Data.tradeValue('Helmets', ['17% increased Rarity of Items found'], { esOnly: true }), 0); assert.ok(Data.tradeValue('Helmets', ['+2 to Level of all Minion Skills'], { esOnly: true }) >= 90);
    const j = (id, r) => CV.judge(CV.CLASSES.find(x => x.id === id), r || REPORT().classes[id]);
    assert.equal(j('gloves'), null); assert.equal(j('belt').claims.str.verdict, 'cheap'); assert.equal(j('belt').claims.res.rel, 1); assert.equal(j('helmet').claims.rarity.verdict, 'weak'); assert.equal(j('body_es').claims.life.verdict, 'weak'); assert.equal(j('body_es').done, false); // no "+25% defence" yet
    assert.deepEqual(CV.apply(st, 'Other'), {}); const old = REPORT(); for (const c of Object.values(old.classes)) c.at -= 20 * 864e5; CV.save(st, old); assert.deepEqual(CV.apply(st, 'L'), {});
    const rep = CV.report(REPORT(), 'en'); assert.match(rep, /T1 Spirit: 413\.5 Chaos \(300\) ×68\.92 — confirmed/); assert.ok(!/\+ \+/.test(rep)); assert.match(rep, /Not checked yet: .*Ring · attack/); Data.setMarketProof({});
  }, true);
  await at('V62-V-5 an interrupted check goes on: finished mods are not searched again', async () => {
    const d = CV.CLASSES.find(x => x.id === 'belt'); let part = null, asked = []; const mk = stop => async (s, k) => { const id = k.split('|')[2]; if (id === stop) throw Object.assign(new Error('x'), { code: 'cancelled' }); asked.push(id); return { chaos: id === 'base' ? 10 : 40, total: 9, sample: 9 }; };
    await assert.rejects(CV.run(d, { check: mk('str'), onPart: r => { part = JSON.parse(JSON.stringify(r)); }, sleep: async () => {} })); assert.deepEqual(Object.keys(part.claims), ['life', 'res']); assert.equal(CV.judge(d, part).done, false);
    asked = []; const r = await CV.run(d, { check: mk(null), have: part, sleep: async () => {} }); assert.deepEqual(asked, ['str', 'life+res', 'life+res+res3']); assert.equal(r.done, true);
  });
  test('V62-V-6 Attack Speed on gloves and quivers is the character stat, on weapons the local one; defence of armour stays local', () => {
    const idx = PCL.PriceCheck.statIndex({ result: [{ id: 'explicit', entries: [{ id: 'explicit.as', text: '#% increased Attack Speed' }, { id: 'explicit.as_l', text: '#% increased Attack Speed (Local)' }, { id: 'explicit.es', text: '#% increased Energy Shield' }, { id: 'explicit.es_l', text: '#% increased Energy Shield (Local)' }] }] });
    const id = (cls, l) => PCL.PriceCheck.buildQuery({ itemClass: cls, baseType: 'X', mods: [{ lines: [l], side: null }] }, idx, {}).used[0].id;
    assert.equal(id('Gloves', '15% increased Attack Speed'), 'explicit.as'); assert.equal(id('Quivers', '15% increased Attack Speed'), 'explicit.as'); assert.equal(id('Bows', '18% increased Attack Speed'), 'explicit.as_l'); assert.equal(id('Helmets', '90% increased Energy Shield'), 'explicit.es_l');
  });
  test('V62-V-4 a class search uses the category filter and falls back to the base name', () => {
    const idx = PCL.PriceCheck.statIndex({ result: [{ id: 'explicit', entries: [{ id: 'explicit.cold', text: '+#% to Cold Resistance' }, { id: 'explicit.rar', text: '#% increased Rarity of Items found' }] }] });
    const d = CV.CLASSES.find(x => x.id === 'helmet'), s = CV.specOf(d, d.claims.find(x => x.id === 'rarity')), f = CV.specOf(d, d.claims.find(x => x.id === 'def'));
    const a = PCL.PriceCheck.buildQuery(s, idx, {}).query.query, b = PCL.PriceCheck.buildQuery(s, idx, { noCategory: true }).query.query;
    assert.equal(a.filters.type_filters.filters.category.option, 'armour.helmet'); assert.ok(!a.type); assert.equal(b.type, 'Ancestral Tiara'); assert.ok(!b.filters.type_filters.filters.category);
    assert.equal(a.filters.equipment_filters.filters.es.min, 432); assert.equal(PCL.PriceCheck.buildQuery(f, idx, {}).query.query.filters.equipment_filters.filters.es.min, 540);
  });
  console.log(passed + '/' + total + ' v6.2 checks passed'); if (failed) process.exit(1);
})();
