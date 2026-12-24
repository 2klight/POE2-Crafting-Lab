// 7.8.0 — what the assistant knows besides the plan: the rules of crafting and the app itself (assistant-kb.js).
//   PCL_SNAPSHOT=./src/data-snapshot.js node tests/v78-assistant.test.cjs
// tests/assistant-questions.txt holds the real wordings (Ukrainian, Russian, English, slang, mistakes): question | accepted topics.
const assert = require('node:assert/strict'), path = require('node:path'), fs = require('node:fs');
const real = !!process.env.PCL_SNAPSHOT; globalThis.PCL = {}; if (real) require(path.resolve(process.env.PCL_SNAPSHOT));
for (const m of ['i18n-dict', 'i18n', 'data', 'knowledge', 'parser', 'state', 'catalyst', 'emulator', 'calc', 'omens', 'odds', 'bench', 'quality', 'validator', 'engine', 'advisor', 'prices', 'pricecheck', 'feedback', 'valuation', 'swaptest', 'profit', 'tools', 'assistant-kb', 'assistant']) require('../src/' + m + '.js');
const { Parser, Engine, Assistant: A, AssistantKB: KB, I18N, Data } = globalThis.PCL;
let ok = 0, bad = 0, skip = 0;
const test = (n, f) => { if (!real) { skip++; return; } try { const s = f(); ok++; console.log('PASS ' + n + (s ? ' (' + s + ')' : '')); } catch (e) { bad++; console.log('FAIL ' + n + '\n     ' + e.message.split('\n').slice(0, 8).join('\n     ')); } };
const I = (c, r, b, mods) => Parser.parse(`Item Class: ${c}\nRarity: ${r}\n${r === 'Rare' ? 'Test\n' : ''}${b}\n--------\nItem Level: 81\n--------\n${mods.join('\n')}`);
const RATE = { 'Divine Orb': 27.7, 'Exalted Orb': 0.09, 'Chaos Orb': 1, 'Mirror of Kalandra': 54543, 'Perfect Exalted Orb': 59.8 }, base = { step: 0, dearest: 1, rate: n => RATE[n] || null };
const CTX = real ? { none: { ...base, an: null }, magic: { ...base, an: Engine.evaluate(I('Boots', 'Magic', 'Faithful Leggings', ['30% increased Movement Speed']), {}) },
  rare: { ...base, an: Engine.evaluate(I('Boots', 'Rare', 'Faithful Leggings', ['30% increased Movement Speed', '+25 to maximum Life', '+45 to maximum Mana', '+12% to Fire Resistance', '+38% to Cold Resistance', '+14 to Intelligence']), {}) } } : {};
const txt = r => r.p.map(x => (x.b || '') + ' ' + (x.t || '')).join(' ') + ' ' + r.list.join(' ') + (r.after ? ' ' + r.after.t : ''), idOf = r => r.id || (r.topic && r.topic.help) || r.intent;
// the same subject under another name: a term, a material or a topic can all be the right answer
const SAME = { bone: ['bone'], bench: ['bench_how'], essence: ['ess_what'], catalyst: ['cat_what'], omen: ['omen_use'], material: ['orb_chaos', 'orb_annul', 'orb_regal', 'orb_divine', 'orb_vaal', 'orb_exalt', 'orb_fracture', 'ess_what', 'bone', 'bench_how', 'cat_what', 'omen_whittling', 'astrid', 'reveal', 'echoes', 'omen_light', 'remove', 'orb_transmute', 'orb_augment', 'exalt_or_bone', 'cat_where', 'bone_once', 'bench_once'], orb_transmute: ['material'], rune: ['rune_which', 'rune_remove'], crafted: ['ess_two', 'term'], affix: ['term'], fractured: ['term'], range: ['term'], tier: ['term', 'tiers', 'range'], quality: ['term'], ilvl: ['term'], strategy: ['term'], verdict: ['term'], corrupted: ['term', 'material'], simulator: ['batch', 'emulator'], ilvlfor: ['tiers'], sides: ['omen_side', 'term'], orbgrade: ['term'], cmp: ['exalt_or_bone', 'remove'], omen_side: ['term'], desecrated: ['term', 'bone'] };
const Q = { general: [], item: [] }; { let g = null; for (const l of fs.readFileSync(path.join(__dirname, 'assistant-questions.txt'), 'utf8').split('\n')) { if (l.startsWith('## ')) g = l.includes('item') ? Q.item : Q.general; else if (l.trim()) { const [q, a] = l.split('|'); g.push([q, new Set(a.trim().split(/\s+/).flatMap(x => [x].concat(SAME[x] || [])))]); } } }
const share = (list, c, floor) => { const miss = list.filter(([q, a]) => { const r = A.reply(q, c); return !(a.has(idOf(r)) || a.has(r.intent)); }).map(x => x[0]), n = list.length - miss.length; assert.ok(n / list.length >= floor, n + '/' + list.length + ': ' + miss.slice(0, 20).join(' ; ')); return n + '/' + list.length; };

test('V78A-1 real wordings without an item reach the right topic', () => { I18N.set('en'); return share(Q.general, CTX.none, 0.97); });
test('V78A-2 the same questions with an item on screen are not swallowed by its plan', () => share(Q.general, CTX.rare, 0.95) + ', ' + share(Q.general, CTX.magic, 0.95));
test('V78A-3 questions about the item itself still get the answer of the plan', () => share(Q.item, CTX.rare, 0.95));
test('V78A-4 every suggested question leads to its own topic; both languages are clean', () => {
  const miss = [], dirt = []; for (const lang of ['uk', 'en']) { I18N.set(lang); for (const k of Object.keys(CTX)) for (const e of KB.E) { const r = A.reply(e.title(), CTX[k]), t = txt(r) + ' ' + r.chips.join(' ') + ' ' + r.actions.map(a => a.label).join(' ');
    if (idOf(r) !== e.id && !(CTX[k].an && e.soft)) miss.push(lang + ' ' + k + ' ' + e.id + ' → ' + idOf(r)); if (/undefined|NaN|\bnull\b|\[object/.test(t) || (lang === 'en' ? /[А-Яа-яІіЇїЄє]/ : /[ыэъё]/i).test(t)) dirt.push(lang + ' ' + e.id + ' ' + t.slice(0, 120)); } }
  assert.deepEqual(miss, []); assert.deepEqual(dirt, []); return KB.E.length + ' topics';
});
test('V78A-5 one mistake in a word does not change the answer', () => {
  I18N.set('en'); let seed = 5, n = 0, same = 0; const rnd = k => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % k; }, slip = w => { const i = 1 + rnd(w.length - 1), k = rnd(3); return k === 0 ? w.slice(0, i) + w.slice(i + 1) : k === 1 || i === w.length - 1 ? w.slice(0, i) + w[i] + w.slice(i) : w.slice(0, i) + w[i + 1] + w[i] + w.slice(i + 2); };
  for (const [q] of Q.general.slice(0, 350)) { const ws = q.split(' '), long = ws.map((w, i) => i).filter(i => ws[i].length >= 5); if (!long.length) continue; const i = long[rnd(long.length)]; ws[i] = slip(ws[i]); n++; if (idOf(A.reply(ws.join(' '), CTX.none)) === idOf(A.reply(q, CTX.none))) same++; }
  assert.ok(same / n >= 0.9, same + '/' + n); return same + '/' + n;
});
test('V78A-6 the other keyboard layout and Latin letters are understood', () => { for (const [q, id] of [['rfr dcnfdbnm ghtlvtn', 'paste'], ['yak vstavyty predmet', 'paste'], ['kakaya essenciya na zhizn', 'ess_for'], ['gde zhurnal', 'ledger'], ['skolko stoit divine', 'rate']]) for (const c of [CTX.none, CTX.rare]) assert.equal(idOf(A.reply(q, c)), id, q); assert.equal(A.reply('ghbdtn', CTX.none).intent, 'hello'); });
test('V78A-7 what is not about the game is not answered; one half-known word is not an answer', () => { for (const q of ['who won the world cup', 'how to cook borscht', 'яка столиця франції', 'расскажи анекдот', 'як вилікувати застуду', 'write me a poem', 'who is the president']) { const r = A.reply(q, CTX.none); assert.ok(['unknown', 'unsure', 'no_item'].includes(r.intent), q + ' → ' + idOf(r)); } });
test('V78A-8 the numbers come from the game data', () => {
  I18N.set('en'); const say = (q, c) => txt(A.reply(q, c || CTX.none));
  const boots = Object.values(Data.ITEM_BASES).filter(b => b.item_class === 'Boots').flatMap(b => Data.pool(b.pool).families).filter(f => /increased Movement Speed$/.test(f.text[0])).map(f => f.tiers[0])[0]; assert.match(say('what ilvl for T1 movement speed on boots'), new RegExp('Item Level ' + boots.ilvl));
  assert.match(say('is fire resistance a prefix'), /Suffix/); assert.match(say('is life a prefix or suffix'), /Prefix/); assert.match(say('can boots have spirit'), /^ ?No/); assert.match(say('can amulets have spirit'), /^ ?Yes/);
  const e = say('which essence gives life on boots'); assert.match(e, /Essence of the Body/); assert.ok(!/Haste|Flames/.test(e)); assert.match(say('which catalyst for fire resistance'), /Xoph's/); assert.match(say('which bone for a ring'), /Collarbone/); assert.match(say('which bench material for gloves'), /Incurable Hide/);
  assert.match(say('how much is a divine'), /27\.7 Chaos/); assert.match(say('how many exalts in a divine'), /308/); assert.match(txt(A.reply('how much is a mirror', { an: null, rate: () => null })), /no price right now/);
});
test('V78A-9 every example is understood word for word', () => { const l = []; for (const e of KB.E) for (const x of e.ex) { const r = KB.parse(x); if (r.unknown || r.fixed.length || !r.C.size) l.push(e.id + ': ' + x); } assert.deepEqual(l, []); });
console.log(bad ? bad + ' assistant topic checks FAILED' : skip ? 'v7.8 assistant: needs the full database (PCL_SNAPSHOT), skipped ' + skip : ok + '/' + ok + ' assistant topic checks passed'); process.exit(bad ? 1 : 0);
