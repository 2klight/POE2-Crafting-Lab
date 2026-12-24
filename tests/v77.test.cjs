// 7.7.0 — the assistant: understands plain questions in Ukrainian, English and Russian, answers from the plan, never makes things up.
//   PCL_SNAPSHOT=./src/data-snapshot.js node tests/v77.test.cjs
const assert = require('node:assert/strict'), path = require('node:path');
const real = !!process.env.PCL_SNAPSHOT; globalThis.PCL = {}; if (real) require(path.resolve(process.env.PCL_SNAPSHOT));
for (const m of ['i18n-dict', 'i18n', 'data', 'knowledge', 'parser', 'state', 'catalyst', 'emulator', 'calc', 'omens', 'odds', 'bench', 'quality', 'validator', 'engine', 'advisor', 'prices', 'pricecheck', 'feedback', 'valuation', 'swaptest', 'profit', 'tools', 'assistant']) require('../src/' + m + '.js');
const { Parser, Engine, Assistant: A, Feedback, I18N } = globalThis.PCL;
let ok = 0, bad = 0, skip = 0;
const test = (n, f) => { if (!real) { skip++; return; } try { f(); ok++; console.log('PASS ' + n); } catch (e) { bad++; console.log('FAIL ' + n + '\n     ' + e.message.split('\n').slice(0, 6).join('\n     ')); } };
const I = (c, r, b, mods) => Parser.parse(`Item Class: ${c}\nRarity: ${r}\n${r === 'Rare' ? 'Test\n' : ''}${b}\n--------\nItem Level: 81\n--------\n${mods.join('\n')}`);
const magic = () => Engine.evaluate(I('Boots', 'Magic', 'Faithful Leggings', ['30% increased Movement Speed']), {});
const rare = () => Engine.evaluate(I('Boots', 'Rare', 'Faithful Leggings', ['30% increased Movement Speed', '+25 to maximum Life', '+45 to maximum Mana', '+12% to Fire Resistance', '+38% to Cold Resistance', '+14 to Intelligence']), {});
const txt = r => r.p.map(x => (x.b || '') + ' ' + (x.t || '')).join(' ') + ' ' + r.list.join(' ') + (r.after ? r.after.t : '');
const kinds = an => an.strategies[an.recommended].steps.map(s => s.kind);

test('V77-1 the same question in three languages reaches the same answer', () => {
  const an = magic(), k = kinds(an), ess = k.indexOf('essence'), bone = k.indexOf('desecrate'); assert.ok(ess >= 0 && bone >= 0);
  const T = [
    [['Чому ми тут використовуємо есенцію?', 'Зачем тут эссенция', 'why do we use the essence here?', 'навіщо крок ' + (ess + 1), 'why step ' + (ess + 1), 'почему шаг ' + (ess + 1) + '?'], 'why_step', ess],
    [['навіщо кістка', 'зачем нужна кость', 'why the bone', 'what is the abyss step for'], 'why_step', bone],
    [['який шанс на кроці ' + (bone + 1), 'what is the chance at step ' + (bone + 1), 'какой шанс на шаге ' + (bone + 1)], 'chance', bone],
    [['а якщо пропустити кістку', 'can I skip the bone?', 'можно без этого шага ' + (bone + 1)], 'skip', bone]
  ];
  for (const [qs, intent, step] of T) for (const q of qs) { const r = A.reply(q, { an, step: 0 }); assert.equal(r.intent, intent, q); assert.equal(r.topic.step, step, q); }
});
test('V77-2 a mod is found by its name; the player can keep it or replace it himself', () => {
  const an = rare();
  for (const [q, line] of [['чому прибираємо інтелект', '+14 to Intelligence'], ['почему убираем ману?', '+45 to maximum Mana'], ['why replace the fire resistance', '+12% to Fire Resistance'], ['why +38% cold res', '+38% to Cold Resistance'], ['навіщо швидкість бігу', '30% increased Movement Speed'], ['why remove life', '+25 to maximum Life']]) {
    const r = A.reply(q, { an }); assert.equal(r.intent, 'why_mod', q); assert.ok(txt(r).includes(line), q + ' → ' + txt(r).slice(0, 80)); assert.ok(r.actions.some(a => a.id === 'label'));
  }
  const m = A.reply('чому прибираємо інтелект', { an }), i = m.actions[0].mod, an2 = Engine.evaluate(an.item, { labels: { [i]: 'KEEP' } }); assert.ok(!an2.strategies.optimal.steps.some(s => s.removes && s.removes.index === i && !s.optional), 'KEEP is obeyed');
});
test('V77-3 "why not that Orb": an answer about this very item, with its own numbers', () => {
  const an = rare(), q = an.quality.filter(x => x.rec === 'KEEP').length, r = A.reply('why not a Chaos Orb?', { an }); assert.equal(r.intent, 'material');
  I18N.set('en'); assert.match(txt(A.reply('why not a Chaos Orb?', { an })), new RegExp('has 6 mods and ' + q)); assert.match(txt(A.reply('why not exalted', { an })), /Every slot is taken/);
  for (const w of ['vaal', 'divine', 'annulment', 'fracturing orb', 'recombinator', 'regal', 'omen of whittling', 'catalyst']) assert.equal(A.reply('why not ' + w, { an }).intent, 'material', w); I18N.set('uk');
});
test('V77-4 the talk goes on about the same step: "and the chance?", "what if it misses?"', () => {
  const an = magic(), b = kinds(an).indexOf('desecrate'); const a = A.reply('навіщо кістка', { an, step: 0 }), c = A.reply('а який шанс?', { an, step: 0, last: a.topic }), d = A.reply('а якщо не випаде?', { an, step: 0, last: c.topic });
  assert.equal(c.topic.step, b); assert.equal(d.intent, 'miss'); assert.equal(d.topic.step, b);
});
test('V77-5 a disagreement: the reason first, then a request for details; with or without a subject', () => {
  const an = rare(); for (const q of ['не згоден', 'не согласен', 'I disagree', 'this is wrong', 'погана порада', 'не згоден, інтелект хороший']) { const r = A.reply(q, { an }); assert.equal(r.intent, 'disagree', q); assert.equal(r.ask, 'feedback'); assert.ok(r.p.length >= 4, q); }
  assert.match(txt(A.reply('не згоден, інтелект хороший', { an })), /Intelligence/);
});
test('V77-6 an unknown question is admitted, not answered at random; empty text never breaks it', () => {
  for (const an of [null, magic(), rare()]) for (const q of ['яка погода завтра', 'asdf qwerty', '???', '', '   ', '<b>x</b>', '1234567']) { const r = A.reply(q, { an }); assert.ok(['unknown', 'hello', 'no_item'].includes(r.intent), q + ' ' + r.intent); assert.ok(txt(r).length > 20); }
  assert.ok(A.reply('яка погода завтра', { an: rare() }).actions.some(a => a.id === 'feedback'));
});
test('V77-7 the best mods come from the game data of the class asked about', () => {
  const r = A.reply('які моди найкращі для каблучок', { an: rare() }); assert.match(txt(r), /Rings/); const b = A.reply('what are the best mods here?', { an: rare() }); assert.match(txt(b), /Movement Speed/);
  assert.match(txt(A.reply('best mods for amulets', { an: null })), /Amulets/);
});
test('V77-8 help with the app works without an item and does not steal craft questions', () => {
  for (const [q, id] of [['як вставити предмет', 'paste'], ['how do I paste an item', 'paste'], ['can I get banned?', 'safe'], ['хто ти', 'ai'], ['are you an ai', 'ai'], ['windows каже вірус', 'smartscreen'], ['це безкоштовно?', 'free'], ['підтримка', 'contact'], ['що крафтити сьогодні', 'today']]) assert.equal((A.reply(q, { an: null }).topic || {}).help, id, q);
  assert.equal(A.reply('is there a free slot for an exalted?', { an: rare() }).intent, 'material'); assert.equal(A.reply('why does it suggest the forgemark', { an: rare() }).intent, 'why_step');
});
test('V77-9 both languages of every answer: no Russian left, no Cyrillic in English, no broken values', () => {
  const Q = ['', 'why', 'chance', 'skip', 'cost', 'what next', 'what if it misses', 'best mods', 'why replace mana', 'why not chaos', 'why not vaal', 'I disagree', 'who are you', 'support', 'can i get banned', 'weather'];
  for (const lang of ['uk', 'en']) { I18N.set(lang); for (const an of [null, magic(), rare(), Engine.evaluate(I('Rings', 'Rare', 'Sapphire Ring', ['+110 to maximum Life', '+38% to Fire Resistance', '+36% to Lightning Resistance']), {}), Engine.evaluate(I('Wands', 'Magic', 'Withered Wand', ['+3 to Level of all Spell Skills']), {})])
    for (const q of Q.concat([1, 2, 3, 4, 5, 6].map(n => 'why step ' + n))) { const r = A.reply(q, { an }), t = txt(r) + r.chips.join(' ') + r.actions.map(a => a.label).join(' '); assert.ok(!/undefined|NaN|\bnull\b|\[object/.test(t), lang + ' ' + q + ': ' + t); if (lang === 'en') assert.ok(!/[А-Яа-яІіЇїЄє]/.test(t), q + ': ' + (t.match(/.{0,30}[А-Яа-яІіЇїЄє].{0,30}/) || [''])[0]); else assert.ok(!/[ыэъё]/i.test(t), q + ': ' + (t.match(/.{0,30}[ыэъё].{0,30}/i) || [''])[0]); } }
});
test('V77-9b slang and look-alike words: "скільки" is not a skill, "поясни" is not a belt', () => {
  const an = rare(); for (const [q, i] of [['скільки я зароблю', 'cost'], ['за скільки продати', 'cost'], ['поясни простіше', 'simple'], ['нічого не зрозумів', 'simple'], ['explain like i am new', 'simple'], ['випало гімно, що робити', 'miss'], ['порада хрінова', 'disagree'], ['is this item any good?', 'cost'], ['how many tries will it take', 'chance'], ['дякую', 'thanks']]) assert.equal(A.reply(q, { an }).intent, i, q);
});
test('V77-10 the report carries the comment, the item and what was asked; its link stays within the limit', () => {
  const an = rare(), chat = [{ who: 'user', text: 'чому прибираємо інтелект' }, { who: 'bot', text: 'x'.repeat(5000) }], r = Feedback.build({ an, raw: 'Item Class: Boots', comment: 'Інтелект тут потрібен', chat });
  assert.equal(r.chat.length, 2); assert.equal(r.chat[1].text.length, 600); const u = Feedback.issueUrl(r); assert.ok(u.length <= Feedback.MAX_URL); assert.ok(decodeURIComponent(u).includes('Інтелект тут потрібен') && decodeURIComponent(u).includes('> чому прибираємо інтелект'));
  assert.ok(decodeURIComponent(Feedback.issueUrl(Feedback.build({ comment: 'де ціна?', chat }))).includes('item=—')); assert.equal(Feedback.build({ an, comment: 'x' }).chat.length, 0);
});
console.log(`\n${ok}/${ok + bad} v7.7 checks passed${skip ? ' (' + skip + ' need the imported snapshot)' : ''}`); if (bad) process.exit(1);
