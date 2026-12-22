// v2 regression tests: item state sync, emulator, Abyss crafting, calculator, simulator, datasets.
// Usage: node tests/v2.test.cjs
const assert = require('node:assert/strict');
const path = require('node:path');
globalThis.PCL = {};
for (const m of ['data.js', 'parser.js', 'state.js', 'emulator.js', 'calc.js', 'engine.js', 'advisor.js']) require(path.join(__dirname, '..', 'src', m));
const { Data, Parser, State, Emulator: E, Calc, Engine, Advisor } = globalThis.PCL;

let passed = 0, failed = 0;
const test = (name, fn) => { try { fn(); passed++; console.log('PASS ' + name); } catch (e) { failed++; console.log('FAIL ' + name + '\n     ' + (e.stack || e.message).split('\n').slice(0, 3).join('\n     ')); } };
const memStore = () => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }; };
const rare = (mods, extra = '') => Parser.parse('Item Class: Boots\nRarity: Rare\nGrim Track\nFaithful Leggings\n--------\nItem Level: 81\n--------\n' + mods.join('\n') + extra);
const MAGIC = "Item Class: Boots\nRarity: Magic\nCheetah's Faithful Leggings of the Ice\n--------\nItem Level: 81\n--------\n30% increased Movement Speed\n+37% to Cold Resistance";
const MS = '30% increased Movement Speed', LIFE = '+125 to maximum Life', INC = '85% increased Armour and Energy Shield', COLD = '+37% to Cold Resistance', FIRE = '+33% to Fire Resistance', LIGHT = '+38% to Lightning Resistance', STR = '+14 to Strength', MANA = '+95 to maximum Mana';
const plan = (it, k = 'optimal') => Engine.evaluate(it, { strategy: k }).strategies[k];

// ---------------------------------------------------------------- ITEM STATE SYNC
test('TEST 1 — re-paste replaces state completely, history kept', () => {
  const st = State.createStore({ storage: memStore() });
  const a = st.commit(MAGIC);
  assert.equal(a.status, 'new-item');
  const plan1 = plan(st.current().item);
  // virtual craft, then the player's real result is pasted
  const crafted = E.apply(st.current().item, 'essence', { essence: 'essence-insulation-greater' }, E.rng(1)).item;
  assert.equal(crafted.rarity, 'Rare');
  const pasted = 'Item Class: Boots\nRarity: Rare\nKraken Track\nFaithful Leggings\n--------\nItem Level: 81\n--------\n' + [MS, COLD, FIRE].join('\n');
  const b = st.commit(pasted);
  assert.equal(b.status, 'new'); assert.notEqual(b.revision.id, a.revision.id); assert.notEqual(b.revision.fingerprint, a.revision.fingerprint);
  const cur = st.current();
  assert.equal(cur.id, b.revision.id); assert.equal(cur.item.rarity, 'Rare'); assert.equal(cur.item.counts.explicit, 3);
  const plan2 = plan(cur.item);
  assert.notEqual(plan2.steps[0].kind, plan1.steps[0].kind, 'old plan (essence first) is gone');
  assert.equal(plan2.steps[0].before.count, 3);
  assert.equal(st.list().length, 2, 'history preserved');
});
test('Identical paste → duplicate, no false change, no new revision', () => {
  const st = State.createStore({ storage: memStore() });
  st.commit(MAGIC);
  const d = st.commit(MAGIC + '\n\n');
  assert.equal(d.status, 'duplicate'); assert.equal(st.list().length, 1);
  const forced = st.commit(MAGIC, { force: true });
  assert.equal(forced.status, 'new', 'explicit re-check creates a fresh revision');
});
test('Fingerprint is built from normalized data, not raw text', () => {
  const a = Parser.parse(MAGIC), b = Parser.parse(MAGIC.replace(/\n/g, '\r\n') + '\n');
  assert.equal(a.fingerprint, b.fingerprint);
  const c = Parser.parse(MAGIC.replace('+37%', '+38%'));
  assert.notEqual(a.fingerprint, c.fingerprint, 'value change changes fingerprint');
});
test('Analysis run ids: only the latest run may render; cache keyed by fingerprint+revision+settings', () => {
  const st = State.createStore({ storage: memStore() });
  const r1 = st.beginRun(), r2 = st.beginRun();
  assert.ok(!st.isLatest(r1)); assert.ok(st.isLatest(r2));
  const rev = st.commit(MAGIC).revision;
  const k1 = st.cacheKey(rev, { options: { strategy: 'safe' } }), k2 = st.cacheKey(rev, { options: { strategy: 'high' } });
  assert.notEqual(k1, k2); assert.ok(k1.includes(rev.fingerprint) && k1.includes(rev.id) && k1.includes(Data.GAME_VERSION));
});
test('History persists across store instances; compare and delete work', () => {
  const storage = memStore();
  const st = State.createStore({ storage });
  const a = st.commit(MAGIC).revision;
  const b = st.commit('Item Class: Boots\nRarity: Rare\nX\nFaithful Leggings\n--------\nItem Level: 81\n--------\n' + [MS, COLD, FIRE].join('\n')).revision;
  const st2 = State.createStore({ storage });
  assert.equal(st2.list().length, 2); assert.equal(st2.current().id, b.id); assert.equal(st2.current().item.counts.explicit, 3, 'revision re-parsed from stored raw');
  const cmp = st2.compare(a.id, b.id); assert.equal(cmp.rarity, 'Magic → Rare'); assert.ok(cmp.added.some(t => /Fire/.test(t)));
  st2.remove(a.id); assert.equal(st2.list().length, 1);
});
test('TEST 2 — unexpected result → route rebuilt, old sequence not continued', () => {
  const before = Parser.parse(MAGIC); const an = Engine.evaluate(before);
  const after = rare([MS, COLD, LIFE]); // planned (6.1.1): resistance Essence (Suffix) — a Life Prefix contradicts the guaranteed step
  const d = Advisor.diff(before, an.strategies.optimal, after);
  assert.equal(d.expectation.verdict, 'unexpected');
  const p = plan(after); assert.equal(p.steps[0].before.count, 3); assert.ok(p.reachesFull);
});

// ---------------------------------------------------------------- ABYSS
test('TEST 3 — Rare Boots iLvl 81: Rib compatibility, side pools, reveal possible', () => {
  const it = rare([MS, LIFE, COLD, FIRE]);
  const bones = Data.bonesFor('Boots', 81);
  assert.deepEqual(bones.map(b => b.id), ['gnawed-rib', 'preserved-rib', 'ancient-rib']);
  assert.equal(bones.find(b => b.id === 'gnawed-rib').usable, false, 'Gnawed: max iLvl 64');
  assert.ok(E.desecrateCheck(it, { bone: 'preserved-rib' }).ok);
  assert.ok(!E.desecrateCheck(it, { bone: 'preserved-collarbone' }).ok, 'Collarbone does not fit Boots');
  const pre = E.candidates(it, { side: 'Prefix' }), suf = E.candidates(it, { side: 'Suffix' });
  assert.ok(pre.length && suf.length, 'armour can get Desecrated prefix and suffix from the regular pool');
  assert.ok(!pre.some(c => c.family.id === 'movement_speed'), 'existing groups excluded');
  assert.ok(!suf.some(c => c.tier.ilvl > 81), 'item level respected');
});
test('TEST 4 — Well of Souls: unrevealed appears, Reveal is a separate step, 3 real options, choice lands on item', () => {
  const it = rare([MS, LIFE, COLD, FIRE]);
  const d = E.apply(it, 'desecrate', { bone: 'preserved-rib', omens: ['omen-dextral-necromancy'] }, E.rng(4));
  assert.ok(d.ok); const u = d.item.mods.find(m => m.unrevealed); assert.ok(u); assert.equal(u.side, 'Suffix');
  assert.equal(d.item.desecration.unrevealed.length, 1);
  const an = Engine.evaluate(d.item);
  assert.equal(an.strategies.optimal.steps[0].kind, 'reveal', 'next action: REVEAL AT THE WELL OF SOULS');
  assert.notEqual(an.completion.grade, 'QUALITY');
  const s = E.startReveal(d.item, E.rng(5));
  assert.equal(s.sets[0].length, 3);
  const famIds = new Set(Data.pool('boots_str_int').families.filter(f => f.side === 'Suffix').map(f => f.id));
  for (const o of s.sets[0]) { assert.ok(famIds.has(o.family), 'option comes from the verified pool'); assert.equal(o.side, 'Suffix'); assert.ok(o.tier >= 1); }
  assert.equal(new Set(s.sets[0].map(o => o.family)).size, 3, 'three different modifiers');
  const ch = E.chooseReveal(s, 0, 1);
  assert.ok(ch.ok); assert.ok(!ch.item.mods.some(m => m.unrevealed)); assert.ok(ch.item.mods.some(m => m.desecrated && m.family === s.sets[0][1].family));
  assert.equal(ch.item.counts.suffixes, 3);
});
test('Parser: unrevealed line right after a metadata block is its own modifier', () => {
  const it = Parser.parse('Item Class: Boots\nRarity: Rare\nX\nFaithful Leggings\n--------\nItem Level: 81\n--------\n{ Suffix Modifier "of the Volcano" (Tier: 3) — Fire }\n+33(31-35)% to Fire Resistance\nUnrevealed Desecrated Suffix (desecrated)');
  assert.equal(it.counts.explicit, 2); assert.equal(it.mods[0].family, 'fire_res'); assert.ok(!it.mods[0].unrevealed); assert.ok(it.mods[1].unrevealed);
  const h = Parser.parse('Item Class: Boots\nRarity: Rare\nX\nFaithful Leggings\n--------\nItem Level: 81\n--------\n{ Prefix Modifier "Sanctified" (Tier: 2) — Defences }\n+70 to Armour\n+20 to maximum Energy Shield\n{ Suffix Modifier "of the Ice" (Tier: 2) }\n+37% to Cold Resistance');
  assert.equal(h.counts.explicit, 2, 'hybrid two-line metadata mod stays one modifier');
});
test('Reveal parsed from game text: "Unrevealed" line → reveal first', () => {
  const it = rare([MS, LIFE, COLD, 'Unrevealed Desecrated Suffix (desecrated)']);
  assert.equal(it.desecration.unrevealed.length, 1); assert.equal(it.counts.explicit, 4);
  const p = plan(it); assert.equal(p.steps[0].kind, 'reveal'); assert.equal(p.steps[0].side, 'Suffix');
});
test('TEST 5 — Abyssal Echoes: reroll only when active, exactly once, both sets selectable, consumed', () => {
  const it = E.apply(rare([MS, LIFE, COLD, FIRE]), 'desecrate', { bone: 'preserved-rib', omens: ['omen-dextral-necromancy'] }, E.rng(6)).item;
  const plain = E.startReveal(it, E.rng(7));
  assert.ok(E.rerollReveal(plain, E.rng(8)).error, 'no Echoes → no reroll');
  const s = E.startReveal(it, E.rng(7), ['omen-abyssal-echoes']);
  assert.equal(s.rerollsLeft, 1);
  const s2 = E.rerollReveal(s, E.rng(9));
  assert.equal(s2.sets.length, 2); assert.equal(s2.rerollsLeft, 0); assert.ok(s2.echoesConsumed);
  assert.ok(E.rerollReveal(s2, E.rng(10)).error, 'second reroll refused');
  const fromFirst = E.chooseReveal(s2, 0, 0); assert.ok(fromFirst.ok, 'can still choose from the first set');
  assert.deepEqual(fromFirst.used, ['omen-abyssal-echoes']);
  assert.deepEqual(E.chooseReveal(s, 0, 0).used, [], 'Echoes not consumed when it did not trigger');
});
test('TEST 6 — Sinistral / Dextral Necromancy restrict the side', () => {
  const it = rare([MS, COLD]);
  for (let i = 0; i < 40; i++) {
    assert.equal(E.apply(it, 'desecrate', { bone: 'preserved-rib', omens: ['omen-sinistral-necromancy'] }, E.rng(i)).added[0].side, 'Prefix');
    assert.equal(E.apply(it, 'desecrate', { bone: 'preserved-rib', omens: ['omen-dextral-necromancy'] }, E.rng(i)).added[0].side, 'Suffix');
  }
  const sides = new Set(); for (let i = 0; i < 40; i++) sides.add(E.apply(it, 'desecrate', { bone: 'preserved-rib' }, E.rng(i)).added[0].side);
  assert.equal(sides.size, 2, 'without an omen either open side is possible');
  const pFull = rare([MS, LIFE, INC, COLD]);
  for (let i = 0; i < 20; i++) assert.equal(E.apply(pFull, 'desecrate', { bone: 'preserved-rib' }, E.rng(i)).added[0].side, 'Suffix', 'only open side');
  const r = E.apply(pFull, 'desecrate', { bone: 'preserved-rib', omens: ['omen-sinistral-necromancy'] }, E.rng(1));
  assert.ok(!r.ok && r.noHandler, 'unconfirmed combination is refused, not approximated');
});
test('TEST 7 — full 6/6 item: bone warns about random removal and names the mods at risk', () => {
  const it = rare([MS, LIFE, MANA, COLD, FIRE, STR]);
  const an = Engine.evaluate(it);
  const b = an.eligibility.find(a => a.id === 'preserved-rib');
  assert.ok(b.allowed); assert.match(b.reason, /СЛУЧАЙНЫЙ мод/);
  const res = E.apply(it, 'desecrate', { bone: 'preserved-rib', omens: ['omen-sinistral-necromancy'] }, E.rng(2));
  assert.equal(res.item.counts.explicit, 6); assert.equal(res.removed.length, 1); assert.equal(res.removed[0].side, 'Prefix');
  // 5.6.2 user rule: junk mods always go to Varric's Reforging Bench (Forgemark → Reforging) — no random removal of a keeper.
  const opt = an.strategies.optimal.steps;
  assert.ok(opt.some(s => s.kind === 'forgemark' && !s.optional) && opt.some(s => s.kind === 'reforge'), opt.map(s => s.kind).join(','));
  assert.ok(!opt.some(s => s.kind === 'abyss_replace'));
  // the bench unavailable (a Fractured mod): the other methods are listed as a decision, naming the KEEP mods at risk
  const fr = Engine.evaluate(rare([MS + ' (fractured)', LIFE, MANA, COLD, FIRE, STR])).strategies.optimal.steps.find(s => s.kind === 'replace_options');
  if (fr) assert.ok(fr.options.filter(o => o.removal === 'random').every(o => o.keepersAtRisk >= 1), 'random removal names the KEEP mods it can hit');
  const step = ['high', 'optimal'].map(k => an.strategies[k].steps.find(s => s.kind === 'abyss_replace')).find(Boolean);
  if (step) { assert.ok(step.atRisk.length >= 1); assert.match(Advisor.describeStep(step, an).reason, /УДАЛИТ СЛУЧАЙНЫЙ/); }
});
test('TEST 8 — already desecrated item: no second Desecration, Omen of Light offered', () => {
  const it = rare([MS, LIFE, COLD, '+20 to Strength (desecrated)']);
  assert.equal(it.desecration.revealed.length, 1);
  const an = Engine.evaluate(it);
  assert.ok(an.eligibility.filter(a => a.kind === 'bone').every(a => !a.allowed));
  assert.ok(an.eligibility.find(a => a.id === 'omen-light').allowed);
  for (const k of ['safe', 'optimal', 'high']) assert.ok(!an.strategies[k].steps.some(s => s.kind === 'desecrate' && s.mode !== 'mark' && an.strategies[k].steps.indexOf(s) === 0));
  const l = E.apply(it, 'annul', { omens: ['omen-light'] }, E.rng(1));
  assert.ok(l.ok); assert.ok(l.removed[0].desecrated); assert.ok(E.desecrateCheck(l.item, { bone: 'preserved-rib' }).ok, 'can desecrate again after Light');
});
test('TEST 8b — revealed bad desecrated mod on a full item → Light + Annul then Abyss again', () => {
  const it = rare([MS, LIFE, INC, COLD, FIRE, '+14 to Strength (desecrated)']);
  const p = plan(it);
  const kinds = p.steps.map(s => s.kind);
  assert.ok(kinds.includes('light_annul') || kinds.includes('forgemark') || kinds.includes('replace') || kinds.includes('replace_options'), kinds.join(','));
});
test('TEST 9 — Essence of the Abyss: works with Prefix full / Suffix open and vice versa', () => {
  const pFull = rare([MS, LIFE, INC, COLD]), sFull = rare([MS, COLD, FIRE, LIGHT]);
  for (const [it, omen] of [[pFull, 'omen-sinistral-crystallisation'], [sFull, 'omen-dextral-crystallisation'], [pFull, null], [sFull, null]]) {
    for (let i = 0; i < 25; i++) {
      const r = E.apply(it, 'essence', { essence: 'essence-abyss', omens: omen ? [omen] : [] }, E.rng(i));
      assert.ok(r.ok, 'no false availability error: ' + r.reason);
      const mark = r.item.mods.find(m => m.family === 'abyssal_mark');
      assert.ok(mark); assert.ok(r.item.counts.prefixes <= 3 && r.item.counts.suffixes <= 3);
      assert.equal(r.item.counts.explicit, it.counts.explicit);
    }
  }
  const after = E.apply(pFull, 'essence', { essence: 'essence-abyss' }, E.rng(3)).item;
  const an = Engine.evaluate(after);
  assert.ok(an.eligibility.find(a => a.id === 'preserved-rib').allowed, 'Mark can be desecrated');
  const p = an.strategies.optimal; assert.equal(p.steps[0].kind, 'desecrate'); assert.equal(p.steps[0].mode, 'mark'); assert.equal(p.steps[1].kind, 'reveal');
  const d = E.apply(after, 'desecrate', { bone: 'preserved-rib' }, E.rng(4));
  assert.ok(d.ok); assert.equal(d.added[0].minModLevel, 30); assert.ok(!d.item.mods.some(m => m.family === 'abyssal_mark'));
});
test('TEST 9b — Essence of the Abyss on full item with crystallisation keeps the item valid', () => {
  const full = rare([MS, LIFE, INC, COLD, FIRE, STR]);
  for (let i = 0; i < 20; i++) {
    const r = E.apply(full, 'essence', { essence: 'essence-abyss', omens: ['omen-dextral-crystallisation'] }, E.rng(i));
    assert.ok(r.ok); assert.equal(r.removed[0].side, 'Suffix'); assert.equal(r.added[0].side, 'Suffix');
  }
});
test('TEST 10 — Divine Orb is never a mandatory plan step (5.6.1: optional final polish only when nothing else is needed)', () => {
  for (const it of [Parser.parse(MAGIC), rare([MS, LIFE, INC, COLD, FIRE, LIGHT]), rare([MS, COLD])]) {
    const an = Engine.evaluate(it);
    for (const k of ['safe', 'optimal', 'high']) {
      const st = an.strategies[k].steps, dv = st.filter(s => s.kind === 'divine' || s.components.some(c => c.id === 'divine'));
      assert.ok(dv.every(s => s.kind === 'divine' && s.optional && s.polish) && (!dv.length || !st.some(s => !s.optional)));
    }
  }
});
test('Regression boots: Abyss considered for the last Suffix; reveal is a separate step', () => {
  // Optimal Craft TZ: Abyss is analysed and compared as a complete route; when Optimal uses it, it only fills a free slot and Reveal follows.
  const o = plan(Parser.parse(MAGIC)); assert.ok(o.abyss && o.routes.length >= 1);
  const od = o.steps.findIndex(s => s.kind === 'desecrate');
  if (od >= 0) { assert.equal(o.steps[od + 1].kind, 'reveal'); assert.deepEqual(o.steps[od].atRisk, []); assert.ok(o.steps[od].abyssTargets > 0); }
  const p = Engine.evaluate(Parser.parse(MAGIC), { strategy: 'high', fillAll: true }).strategies.high; // the last-slot Abyss case needs "fill every slot"
  const i = p.steps.findIndex(s => s.kind === 'desecrate');
  assert.ok(i > 0); assert.equal(p.steps[i + 1].kind, 'reveal');
  const hi = Engine.evaluate(Parser.parse(MAGIC), { fillAll: true }).strategies.high; const d = hi.steps.find(s => s.kind === 'desecrate');
  // 5.2.5: Life Essence first (reference 1.0) → only a Prefix is left open for the bone, so no side Omen is needed;
  // a Necromancy Omen appears only when it steers between two open sides
  assert.ok(d.components.some(c => c.id === 'ancient-rib'), 'High: Ancient bone');
  assert.ok(d.side === 'Suffix' ? d.components.some(c => c.id === 'omen-dextral-necromancy') : !d.components.some(c => /necromancy/.test(c.id)), 'side Omen only when it is needed');
  assert.ok(o.reachesFull);
  assert.ok(p.reachesFull);
});
test('Corrupted item with unrevealed mod → reveal-only plan', () => {
  const it = rare([MS, COLD, 'Unrevealed Desecrated Suffix'], '\n--------\nCorrupted');
  const an = Engine.evaluate(it);
  assert.ok(an.revealOnly); assert.equal(an.strategies.optimal.steps.length, 1); assert.equal(an.strategies.optimal.steps[0].kind, 'reveal');
  assert.ok(!E.apply(it, 'exalt', {}, E.rng(1)).ok);
});

// ---------------------------------------------------------------- EMULATOR
test('Emulator: every op updates rarity, mods, slots; failures leave the item untouched', () => {
  const n = Parser.parse('Item Class: Boots\nRarity: Normal\nFaithful Leggings\n--------\nItem Level: 81');
  const t = E.apply(n, 'transmute', {}, E.rng(1)); assert.equal(t.item.rarity, 'Magic'); assert.equal(t.item.counts.explicit, 1);
  const a = E.apply(t.item, 'augment', {}, E.rng(2)); assert.equal(a.item.counts.explicit, 2);
  assert.ok(!E.apply(a.item, 'augment', {}, E.rng(3)).ok);
  const r = E.apply(a.item, 'regal', { omens: ['omen-dextral-coronation'] }, E.rng(4)); assert.equal(r.item.rarity, 'Rare'); assert.equal(r.added[0].side, 'Suffix');
  const x = E.apply(r.item, 'exalt', { omens: ['omen-greater-exaltation'] }, E.rng(5)); assert.equal(x.item.counts.explicit, 5);
  const c = E.apply(x.item, 'chaos', {}, E.rng(6)); assert.equal(c.item.counts.explicit, 5);
  const al = E.apply(n, 'alchemy', {}, E.rng(7)); assert.equal(al.item.rarity, 'Rare'); assert.equal(al.item.counts.explicit, 4);
  assert.equal(n.rarity, 'Normal', 'input item is immutable');
  for (const it of [t.item, a.item, r.item, x.item, c.item, al.item]) { assert.deepEqual(it.errors, []); assert.ok(it.mods.every(m => m.side && m.tier)); }
});
test('Emulator: tiers respect item level and Greater/Perfect floors', () => {
  const low = Parser.parse('Item Class: Boots\nRarity: Rare\nX\nPadded Leggings\n--------\nItem Level: 20\n--------\n+10 to Strength');
  for (let i = 0; i < 60; i++) { const r = E.apply(low, 'exalt', {}, E.rng(i)); assert.ok(r.added[0].modLevel <= 20); }
  const it = rare([MS]);
  for (let i = 0; i < 60; i++) { const r = E.apply(it, 'exalt', { grade: 'perfect' }, E.rng(i)); assert.ok(r.added[0].modLevel >= 50); }
});
test('Emulator: Whittling removes exactly the lowest-level modifier', () => {
  const it = rare([MS, LIFE, INC, COLD, FIRE, STR]);
  for (let i = 0; i < 20; i++) { const r = E.apply(it, 'chaos', { omens: ['omen-whittling'] }, E.rng(i)); assert.equal(r.removed[0].family, 'strength'); }
});
test('Emulator: undo / redo session', () => {
  const s = E.createSession(Parser.parse(MAGIC));
  s.apply('essence', { essence: 'essence-insulation-greater' }, E.rng(1));
  s.apply('exalt', { omens: ['omen-dextral-exaltation'] }, E.rng(2));
  assert.equal(s.item.counts.explicit, 4); assert.ok(s.canUndo);
  s.undo(); assert.equal(s.item.counts.explicit, 3); s.undo(); assert.equal(s.item.rarity, 'Magic'); assert.ok(!s.canUndo);
  s.redo(); assert.equal(s.item.rarity, 'Rare'); assert.ok(s.canRedo);
  s.apply('exalt', {}, E.rng(3)); assert.ok(!s.canRedo, 'new action clears redo');
});
test('Emulator: no handler → explicit refusal (Vaal, unknown pool, exclusive omens)', () => {
  assert.ok(E.apply(Parser.parse(MAGIC), 'vaal', {}).noHandler);
  const helm = Parser.parse('Item Class: Helmets\nRarity: Rare\nX\nSome Helm\n--------\nItem Level: 80\n--------\n+80 to maximum Life');
  assert.ok(E.apply(helm, 'exalt', {}, E.rng(1)).noHandler);
  assert.ok(E.apply(rare([MS]), 'desecrate', { bone: 'preserved-rib', omens: ['omen-putrefaction'] }).noHandler);
});

// ---------------------------------------------------------------- CALCULATOR
test('Calculator: AND / OR / NOT / X-of-Y and "tier X or better"', () => {
  const it = rare([MS, LIFE, '+37% to Cold Resistance']);
  const T = (groups) => Calc.evaluate(it, { groups });
  assert.ok(T([{ type: 'AND', reqs: [{ kind: 'mod', family: 'movement_speed', tier: 2 }, { kind: 'mod', family: 'cold_res' }] }]));
  assert.ok(!T([{ type: 'AND', reqs: [{ kind: 'mod', family: 'movement_speed', tier: 1 }] }]), 'T2 is not "T1 or better"');
  assert.ok(T([{ type: 'AND', reqs: [{ kind: 'mod', family: 'fire_res' }] }, { type: 'OR', reqs: [{ kind: 'mod', family: 'life_flat' }] }]), 'an OR group is its own success');
  assert.ok(!T([{ type: 'AND', reqs: [{ kind: 'mod', family: 'movement_speed' }] }, { type: 'NOT', reqs: [{ kind: 'mod', family: 'life_flat' }] }]));
  assert.ok(T([{ type: 'AND', count: 2, reqs: [{ kind: 'mod', family: 'movement_speed' }, { kind: 'mod', family: 'fire_res' }, { kind: 'mod', family: 'cold_res' }] }]));
  assert.ok(T([{ type: 'AND', reqs: [{ kind: 'meta', key: 'openSuffixes', op: '>=', value: 2 }, { kind: 'mod', family: 'cold_res', value: 37 }] }]));
  assert.ok(Calc.validate({ groups: [] }).length);
});
test('Calculator: deterministic → Exact; random → Unknown with labelled model value; no handler reported', () => {
  const it = Parser.parse(MAGIC);
  const goal = { groups: [{ type: 'AND', reqs: [{ kind: 'mod', family: 'fire_res' }] }] };
  const ex = Calc.calculate(it, { op: 'essence', params: { essence: 'essence-insulation-greater' } }, goal);
  assert.equal(ex.kind, 'exact'); assert.equal(ex.p, 1); assert.deepEqual(ex.steps, ['Initializing', 'Validating Requirements', 'Generating Possible Outcomes', 'Computing Probabilities', 'Calculating Expected Cost', 'Completed']);
  const r = rare([MS, COLD, FIRE]);
  const g2 = { groups: [{ type: 'AND', reqs: [{ kind: 'mod', family: 'lightning_res' }] }] };
  const u = Calc.calculate(r, { op: 'exalt', params: { omens: ['omen-dextral-exaltation'] } }, g2, { trials: 4000 });
  assert.equal(u.kind, 'unknown'); assert.equal(u.p, null); assert.equal(u.model.kind, 'simulation');
  // 7.1.0: the emulator draws by the community weights the plan shows its chances with, not by equal tiers
  const cands = E.candidates(r, { side: 'Suffix' }), sum = a => a.reduce((t, c) => t + c.weight, 0); const share = sum(cands.filter(c => c.family.id === 'lightning_res')) / sum(cands);
  assert.ok(Math.abs(u.model.p - share) < 0.03, u.model.p + ' vs ' + share);
  assert.ok(u.tries.c90 > u.tries.c50);
  assert.equal(Calc.calculate(it, { op: 'vaal', params: {} }, goal).kind, 'no-handler');
});
test('Calculator: "stop at the build goals" goal (5.6.1 option): main mods + enough useful mods, not every slot', () => {
  const goal = Calc.goalFromTarget(Engine.evaluate(Parser.parse(MAGIC), { fillAll: false }));
  assert.ok(!Calc.evaluate(Parser.parse(MAGIC), goal), 'a Magic item is not done');
  assert.ok(Calc.evaluate(rare([MS, LIFE, COLD, FIRE]), goal), 'Movement Speed + 3 useful mods is done');
  assert.ok(!Calc.evaluate(rare([MS, MANA, STR]), goal), 'two off-target mods are not');
});
test('Calculator: default goal = 6/6 target of the profile (5.6.2: filling every slot is the default again)', () => {
  const an = Engine.evaluate(Parser.parse(MAGIC));
  const goal = Calc.goalFromTarget(an);
  assert.ok(!Calc.evaluate(an.item, goal));
  const full = rare([MS, LIFE, INC, COLD, FIRE, LIGHT]);
  assert.ok(Calc.evaluate(full, goal));
  assert.ok(!Calc.evaluate(rare([MS, LIFE, MANA, COLD, FIRE, LIGHT]), goal), 'mana instead of defence fails the target');
});

// ---------------------------------------------------------------- SIMULATOR
test('Simulator: adaptive (re-plan every action) produces statistics', () => {
  const it = Parser.parse(MAGIC); const an = Engine.evaluate(it);
  const st = Calc.simulate(it, { mode: 'adaptive', goal: Calc.goalFromTarget(an), limit: { runs: 150 }, seed: 11 });
  assert.equal(st.runs, 150); assert.ok(st.successes > 0 && st.successes <= 150); assert.equal(st.kind, 'simulation');
  assert.ok(st.avgActions > 2); assert.ok(!st.currency['essence-body-greater']); assert.ok(Object.entries(st.currency).filter(([k]) => /^essence-(insulation|thawing|grounding)-greater/.test(k)).reduce((a, [, v]) => a + v, 0) >= 150 * 0.99); // 6.1.1: a resistance Essence on armour, Prefixes stay free
  assert.ok(st.samples.length > 0); assert.ok(Object.keys(st.modDistribution).length > 3);
});
test('Simulator: fixed route from plan with success/failure routes and END', () => {
  const it = Parser.parse(MAGIC); const an = Engine.evaluate(it);
  const route = Calc.routeFromPlan(an.strategies.optimal, an);
  assert.equal(route.start, 's1'); assert.ok(route.steps.every(s => s.routes.some(r => r.to === 'END')));
  const st = Calc.simulate(it, { mode: 'route', route, goal: route.goal, limit: { runs: 200 }, seed: 3 });
  assert.equal(st.runs, 200); assert.ok(st.stepStats.s1.runs === 200);
  const until = Calc.simulate(it, { mode: 'route', route, goal: route.goal, limit: { runs: 5000, successes: 5 }, seed: 3 });
  assert.equal(until.successes, 5, 'stops at the requested number of successes');
});
test('Simulator: restart / loop routes', () => {
  const it = rare([MS, COLD]);
  const goal = { groups: [{ type: 'AND', reqs: [{ kind: 'mod', family: 'fire_res' }] }] };
  const route = { start: 'a', steps: [{ id: 'a', action: { op: 'exalt', params: { omens: ['omen-dextral-exaltation'] } }, routes: [{ when: goal, to: 'END' }, { when: 'always', to: 'RESTART' }], onNoRoute: 'end' }] };
  const st = Calc.simulate(it, { mode: 'route', route, goal, limit: { runs: 30 }, seed: 2, maxActions: 200 });
  assert.equal(st.successes, 30, 'restart route retries until success');
});

// ---------------------------------------------------------------- DATA
test('Datasets: version registry and patch comparison', () => {
  assert.equal(Data.dataset().id, '1.0.0');
  const cmp = Data.compareDatasets('1.0.0', '0.5.5');
  assert.ok(cmp.partial); assert.ok(cmp.changes.some(c => c.key === 'essence-body-greater:Boots' && c.from[0] === 85 && c.to[0] === 100));
  assert.ok(cmp.changes.some(c => c.key === 'desecratedFracturable'));
});
test('Every bone and abyss omen has a real poe2db icon and a source', () => {
  for (const b of Data.BONES) { assert.match(b.icon, /^https:\/\/cdn\.poe2db\.tw\/image\/Art\/2DItems\/Currency\/Abyss\/.+\.webp$/); assert.ok(Data.SOURCES[b.source]); }
  for (const o of Data.ABYSS_OMENS) { assert.match(o.icon, /Omens\/.+\.webp$/); assert.ok(Data.SOURCES[o.source]); }
  assert.match(Data.essence('essence-abyss').icon, /AbyssalEssence\.webp$/);
});

console.log('\n' + passed + '/' + (passed + failed) + ' v2 tests passed');
process.exit(failed ? 1 : 0);
