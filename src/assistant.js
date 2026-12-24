/*
 * The chat assistant (7.7.0). It answers questions about the plan the player sees: why a step is there, what it tries to roll, how likely it is,
 * what happens without it, why another Orb was not used, why a mod is kept or replaced; plus help with the app itself.
 *
 * It is NOT a language model. It recognises the question by keywords (Ukrainian, English and Russian) and answers with what the engine has
 * calculated for this very item, so it works offline, costs nothing, sends nothing and cannot make up a mod, a chance or a price.
 * A question it does not recognise gets an honest "I do not know" and can be passed to the author.
 *
 * reply(text, ctx) → { intent, topic, p: [{ b?, t }], list: [text], actions: [{ id, label, … }], chips: [text] }   (pure, no DOM)
 *   ctx: { an, step (index of the selected plan step), prices, cost(stepIndex) → text | '', planCost → text | '', hotkey, desktop }
 */
(function (root) {
  'use strict';
  const PCL = root.PCL = root.PCL || {};
  const req = m => (typeof require !== 'undefined' ? require(m) : null);
  const Data = PCL.Data || req('./data.js');
  const X = (uk, en) => (PCL.I18N && PCL.I18N.lang === 'uk' ? uk : en);
  const L = c => (Data.CATEGORY_LABELS && Data.CATEGORY_LABELS[c]) || c;

  // ------------------------------------------------------------------ understanding: stems at the start of a word
  const norm = s => ' ' + String(s || '').toLowerCase().replace(/ё/g, 'е').replace(/[’'`ʼ]/g, '').replace(/[^\p{L}\p{N}%+]+/gu, ' ').trim() + ' ';
  const has = (t, stems) => stems.some(s => t.includes(' ' + s));
  const INTENT = {
    disagree: ['не згод', 'незгод', 'не соглас', 'несоглас', 'неправильн', 'неверн', 'невірн', 'помилк', 'помиля', 'ошиб', 'погана порад', 'погано рад', 'плохой совет', 'плохо совет', 'дурн', 'маячн', 'бред ', 'фігн', 'фигн', 'disagree', 'dont agree', 'do not agree', 'wrong', 'bad advice', 'incorrect', 'mistake', 'nonsense', 'makes no sense', 'не має сенсу', 'не имеет смысла', 'порада хрін', 'порада фіг', 'совет хрен', 'совет фиг', 'хрінова порад', 'погані порад', 'гімно план', 'план гімн', 'скарг', 'жалоб', 'complain', 'баг ', 'bug '],
    chance: ['шанс', 'імовірн', 'ймовірн', 'вероятн', 'chance', 'odds', 'probab', 'likel', 'how often', 'як часто', 'как часто', 'скільки спроб', 'сколько попыт', 'сколько раз', 'скільки раз', 'how many tr', 'how many times', 'how many att', 'attempts'],
    skip: ['не потріб', 'непотріб', 'не нужн', 'ненужн', 'пропуст', 'без цього', 'без этого', 'без нього', 'без нее', 'обійти', 'обойтись', 'обовязков', 'обязательн', 'skip', 'without', 'do i need', 'do i have to', 'need this', 'necessary', 'needed', 'useless', 'mandatory', 'required'],
    roll: ['нарол', 'нароли', 'ролит', 'ролл', 'вироли', 'випаст', 'выпаст', 'найкращ', 'лучш', 'варіант', 'вариант', 'які мод', 'какие мод', 'що шука', 'что ищем', 'ціл', 'цел', 'намага', 'пыта', 'best', 'what are we', 'which mod', 'what mod', 'aim', 'target', 'trying', 'roll', 'goal', 'good result', 'what tier', 'який тір', 'який тир', 'какой тир', 'які тір', 'вдал', 'удач'],
    cost: ['ціна', 'ціну', 'ціни', 'цін ', 'цена', 'цену', 'цены', 'кошту', 'стоит', 'стоим', 'вартіст', 'дорог', 'дешев', 'окуп', 'прибут', 'прибыл', 'вигідн', 'выгодн', 'вигод', 'выгод', 'продав', 'продат', 'вкладат', 'вкладыват', 'cost', 'price', 'expensive', 'cheap', 'profit', 'worth', 'pay off', 'pays off', 'sell', 'invest', 'заробит', 'зароб', 'заработ', 'make money', 'цінн', 'ценн', 'valuable', 'any good', 'is this good', 'is it good', 'норм ', 'купит', 'куплю', 'купить', 'buy '],
    miss: ['не випа', 'не выпа', 'не вдал', 'невдал', 'не повезл', 'не пощаст', 'невдач', 'неудач', 'мимо', 'якщо випаде погане', 'если выпадет', 'miss', 'fail', 'bad roll', 'bad mod', 'випало', 'выпало', 'got a bad', 'got bad', 'got junk', 'unlucky', 'what if it', 'goes wrong'],
    next: ['що далі', 'що дал', 'что дальше', 'what next', 'whats next', 'next step', 'наступн', 'следующ', 'що робити', 'что делать', 'what should i do', 'what do i do', 'з чого почати', 'с чего начать', 'where do i start'],
    why: ['чому', 'навіщо', 'нащо', 'для чого', 'почему', 'зачем', 'нахіба', 'нафіга', 'нафига', 'поясни', 'объясни', 'why', 'what for', 'whats the point', 'what is the point', 'explain', 'reason', 'що робить', 'что делает', 'що це', 'что это', 'what does', 'what is'],
    simple: ['не зрозумі', 'незрозумі', 'не розумі', 'не понял', 'не понима', 'непонятн', 'простіше', 'проще', 'простими словами', 'простыми словами', 'simpler', 'simple words', 'dont understand', 'do not understand', 'didnt get', 'dont get', 'confus', 'like i am', 'like im', 'for a beginner', 'новачк', 'новичк'],
    hi: ['привіт', 'привет', 'вітаю', 'здоров', 'добрий', 'добрый', 'hello', 'hi ', 'hey '],
    thanks: ['дяку', 'спасиб', 'thank', 'thx', 'круто', 'супер', 'great ', 'ok ', 'ок ', 'ясно', 'зрозумі', 'понял', 'понятно', 'got it']
  };
  const CATEGORY = {
    res_fire: ['fire res', 'вогн', 'огн', 'фаєр', 'файер'], res_cold: ['cold res', 'холод', 'колд'], res_lightning: ['lightning res', 'блискавк', 'молни', 'лайтн'], res_chaos: ['chaos res', 'хаос рез', 'хаос опір', 'хаос сопр', 'опір хаос', 'сопротивление хаос', 'резист хаос'],
    speed_attack: ['attack speed', 'швидкість атак', 'швидкості атак', 'скорость атак', 'скорости атак', 'атакспід', 'атакспид'], speed_cast: ['cast speed', 'швидкість каст', 'скорость каст', 'касту', 'каста'],
    speed: ['movement', 'move speed', ' ms ', 'швидкість бігу', 'швидкість рух', 'швидкість перес', 'скорость бег', 'скорость перед', 'скорость движ', 'мувспід', 'мувспид', 'мс ', 'швидкіст', 'скорост'],
    mana_regen: ['mana regen', 'реген ман', 'регенерація ман', 'регенерация ман'], regen: ['life regen', 'regen', 'реген', 'відновлення жит'], life: ['life ', 'health', 'hp ', 'хп ', 'життя', 'житт', 'жизн', 'здоров'], mana: ['mana ', 'мана ', 'ману ', 'мани ', 'маны '],
    attribute: ['attribute', 'intelligence', 'strength', 'dexterity', 'атрибут', 'інтелект', 'интеллект', 'інт ', 'инт ', 'сила ', 'силу ', 'спритн', 'ловкост', 'int ', 'str ', 'dex '],
    defence: ['armour', 'armor ', 'evasion', 'energy shield', 'es ', 'defence', 'defense', 'захист', 'защит', 'броня ', 'броню ', 'брон ', 'ухиля', 'уклон', 'енергощит', 'энергощит', 'енергетичн', 'энергетич', 'щит '],
    crit: ['crit', 'крит'], accuracy: ['accuracy', 'влучн', 'точност', 'точніст'], spirit: ['spirit', 'дух ', 'духу ', 'спіріт', 'спирит'], rarity: ['rarity', 'рідкіст', 'рідкост', 'редкост', 'раріт', 'рарит'], skill_level: ['skill level', 'level of all', 'levels', 'gem level', 'рівень умін', 'рівні умін', 'рівень скіл', 'рівні скіл', 'уровень умен', 'уровни умен', 'уровень скил', 'уровни скил', 'скіл ', 'скіли', 'скілів', 'скилл', 'скилы', 'скил '],
    damage: ['damage', 'dps', 'урон', 'шкод', 'дамаг', 'physical', 'фіз', 'физ'], stun: ['stun', 'стан ', 'оглуш'], leech: ['leech', 'ліч', 'лич ', 'вампір', 'вампир'], minion: ['minion', 'мініон', 'миньон', 'прислужн', 'приспешн'], block: ['block', 'блок ']
  };
  const RES = ['res_fire', 'res_cold', 'res_lightning', 'res_chaos', 'res_all'], ANY_RES = ['resist', ' res ', 'резист', 'рези ', 'резів', 'резов', 'опір', 'опор', 'спротив', 'сопротив'];
  const CLASS = { Boots: ['boots', 'чобот', 'черевик', 'ботин', 'сапог', 'бутс'], Gloves: ['gloves', 'рукавиц', 'рукавич', 'перчат'], Helmets: ['helmet', 'helm ', 'шолом', 'шлем'], 'Body Armours': ['body armour', 'chest', 'нагрудник', 'тулуб', 'кірас', 'кирас'], Belts: ['belt', 'пояс ', 'пояси ', 'пояса ', 'поясу ', 'поясів', 'поясов', 'ремен', 'ремін'], Rings: ['ring', 'каблуч', 'перстен', 'перстн', 'кільц', 'кольц', 'колец'], Amulets: ['amulet', 'амулет'], Quivers: ['quiver', 'сагайдак', 'колчан'], Bows: ['bow ', 'bows', 'лук '], 'Two Hand Swords': ['two hand sword', '2h sword', 'дворучн', 'двуручн'], Quarterstaves: ['quarterst', 'бойов', 'боев'], Crossbows: ['crossbow', 'арбалет'], Spears: ['spear', 'спис', 'копь'], Wands: ['wand', 'жезл', 'паличк', 'палочк'], Staves: ['staff', 'staves', 'посох'], Foci: ['focus', 'foci', 'фокус'], Sceptres: ['sceptre', 'scepter', 'скіпетр', 'скипетр'] };

  // Orbs and materials by the names players use. `is`: does a plan component belong here.
  const re = r => c => r.test(c.id) || r.test(c.name || '');
  const MATERIAL = [
    { id: 'whittling', w: ['whittl', 'вітлінг', 'витлинг'], is: re(/whittling/i) }, { id: 'echoes', w: ['echo', 'ехо', 'эхо'], is: re(/echoes/i) }, { id: 'light', w: ['omen of light'], is: re(/omen-light/i) },
    { id: 'homogenising', w: ['homogen'], is: re(/homogen/i) }, { id: 'catalysing', w: ['catalysing', 'catalyzing'], is: re(/catalysing/i) }, { id: 'greaterex', w: ['greater exaltation'], is: re(/greater-exaltation/i) },
    { id: 'sinistral', w: ['sinistral', 'сіністр', 'синистр'], is: re(/sinistral/i) }, { id: 'dextral', w: ['dextral', 'декстр'], is: re(/dextral/i) },
    { id: 'recomb', w: ['recomb', 'рекомб'], is: () => false }, { id: 'vaal', w: ['vaal', 'ваал', 'корапт', 'corrupt'], is: re(/vaal/i) }, { id: 'fracturing', w: ['fractur', 'фрактур', 'фрактю'], is: re(/^fracturing/i) },
    { id: 'divine', w: ['divine', 'дівайн', 'диван', 'дівін', 'дивайн', 'див '], is: re(/^divine/i) }, { id: 'annul', w: ['annul', 'анул', 'аннул'], is: re(/annul/i) }, { id: 'regal', w: ['regal', 'регал', 'рігал'], is: re(/regal/i) },
    { id: 'astrid', w: ['astrid', 'астрід', 'астрид'], is: re(/astrid/i) }, { id: 'reveal', w: ['reveal', 'well of souls', 'ревіл', 'ревил', 'колодяз', 'колодец', 'колодц'], is: re(/well-of-souls/i) },
    { id: 'bench', w: ['reforg', 'bench', 'varric', 'forgemark', 'форджмарк', 'мітк', 'метк', 'метит', 'верстак', 'переков', 'перекую', 'варрік', 'варрик', 'hide ', 'sanguine', 'auric', 'incurable'], is: c => c.type === 'forge' || /reforging|bench/i.test(c.id) },
    { id: 'bone', w: ['bone', 'abyss', 'desecrat', 'кістк', 'кость', 'кости', 'костей', 'абіс', 'абис', 'безодн', 'collarbone', 'jawbone', 'preserved', 'necromancy', 'rib ', 'ribcage', 'ріб ', 'рібк', 'рібу', 'ребр'], is: c => c.type === 'bone' || /necromancy/.test(c.id) },
    { id: 'catalyst', w: ['catalyst', 'каталіст', 'каталист', 'каталіз', 'катализ'], is: re(/catalyst/i) }, { id: 'perfectex', w: ['perfect ex', 'перфект ек', 'перфект эк', 'перфект'], is: re(/^perfect-exalted/i) },
    { id: 'essence', w: ['essence', 'есенц', 'ессенц', 'эссенц', 'эсенц'], is: c => c.type === 'essence' }, { id: 'exalt', w: ['exalt', 'екзальт', 'екзол', 'экзальт', 'экзол', 'екз ', 'экз ', 'ex '], is: re(/exalted$/i) },
    { id: 'transmute', w: ['transmut', 'трансмут'], is: re(/transmute/i) }, { id: 'augment', w: ['augment', 'аугмент', 'аугм'], is: re(/augment/i) }, { id: 'chaos', w: ['chaos', 'хаос'], is: re(/chaos/i) },
    { id: 'rune', w: ['rune', 'руна', 'руну', 'руни', 'руны', 'artificer', 'сокет', 'socket', 'гнізд', 'гнезд'], is: re(/rune|artificer|soul/i) }, { id: 'omen', w: ['omen', 'омен'], is: c => c.type === 'omen' }
  ];

  // ------------------------------------------------------------------ the plan, the step, the mod
  const effectOf = r => (r && r.effect ? (PCL.I18N ? PCL.I18N.T(r.effect) : r.effect) : '');
  const planOf = an => (an && an.strategies ? an.strategies[an.recommended] : null);
  const describe = (an, i) => { const p = planOf(an), s = p && p.steps[i]; return s ? PCL.Advisor.describeStep(s, an) : null; };
  const check = (an, i) => { const p = planOf(an), s = p && p.steps[i]; if (!s || !PCL.Profit) return null;
    // a bone, an Omen before it or a mark show their luck in the resolving step
    return PCL.Profit.checkpoint(s, an) || (['desecrate', 'forgemark'].includes(s.kind) ? (j => (j > 0 ? PCL.Profit.checkpoint(p.steps[j], an) : null))(p.steps.findIndex((x, k) => k > i && ['reveal', 'reforge'].includes(x.kind))) : null); };
  const pct = c => (c && c.hi > 0 && PCL.Odds ? PCL.Odds.text(c) : '');
  const ORD = [['перш', 'перв', 'first'], ['друг', 'втор', 'second'], ['трет', 'third'], ['четверт', 'fourth'], ['пят', 'fifth']];
  function stepIn(t, n) {
    const m = / (?:кро[кц]\p{L}*|шаг\p{L}*|step) (\d+) /u.exec(t) || / (\d+)\p{L}* (?:\p{L}{1,2} )?(?:кро[кц]\p{L}*|шаг\p{L}*|step) /u.exec(t); if (m) return Number(m[1]) >= 1 && Number(m[1]) <= n ? Number(m[1]) - 1 : null;
    if (/ (кро[кц]|шаг|step)/.test(t)) for (let i = 0; i < ORD.length; i++) if (has(t, ORD[i]) && i < n) return i;
    return null;
  }
  function categoriesIn(t) {
    const out = []; for (const [c, w] of Object.entries(CATEGORY)) if (w.some(s => t.includes(s.startsWith(' ') ? s : ' ' + s))) out.push(c);
    if (ANY_RES.some(s => t.includes(s.startsWith(' ') ? s : ' ' + s))) { const one = out.filter(c => RES.includes(c)); return one.length ? one : RES.concat(out.filter(c => c !== 'defence')); }
    if (out.includes('speed_attack') || out.includes('speed_cast')) return out.filter(c => c !== 'speed');
    if (out.includes('regen') || out.includes('mana_regen')) return out.filter(c => c !== 'life' && c !== 'mana');
    return out;
  }
  const modLine = (an, i) => ((an.item.mods[i] || {}).lines || []).join(' / ');
  /** The mod the question is about: its own words first ("+14 to Intelligence"), then its category. */
  function modsIn(t, an) {
    const nums = t.match(/\d+/g) || [], cats = categoriesIn(t), item = an && an.item; if (!item) return { mods: [], cats };
    const of = m => { const a = (an.mods || []).find(x => x.index === m.index); return (a && a.category) || m.category; };
    let mods = item.mods.filter(m => !m.unrevealed && !m.marker && cats.includes(of(m)));
    if (cats.includes('attribute')) { const w = [['intelligence', ['intel', 'інт', 'инт', 'int ']], ['strength', ['str', 'сил']], ['dexterity', ['dex', 'спритн', 'ловк']]].find(([, s]) => has(t, s)); if (w) mods = mods.filter(m => modLine(an, m.index).toLowerCase().includes(w[0])); }
    const exact = mods.filter(m => (m.values || []).some(v => nums.includes(String(Math.round(v))))); return { mods: exact.length ? exact : mods, cats };
  }
  const allNamed = () => [].concat(Data.CURRENCIES, Data.OMENS, Data.ABYSS_OMENS, Data.ESSENCES, Data.BONES, Data.FORGE_MATERIALS, (PCL.Knowledge && PCL.Knowledge.CATALYSTS) || []);
  /** The longest game name that stands in the question word for word. */
  function named(t) { let best = null; for (const r of allNamed()) { const n = norm(r.name); if (n.trim().length > 4 && t.includes(n) && (!best || r.name.length > best.name.length)) best = r; } return best; }

  // ------------------------------------------------------------------ answers
  const R = (intent, p, o) => Object.assign({ intent, topic: null, p: p.filter(Boolean).map(x => (typeof x === 'string' ? { t: x } : x)), list: [], actions: [], chips: [] }, o);
  const chipsFor = (an, i) => { const p = planOf(an), s = p && p.steps[i]; if (!s) return [X('Які моди тут найкращі?', 'What are the best mods here?'), X('Чи варто крафтити?', 'Is it worth crafting?')];
    return [X('Що ми намагаємось наролити?', 'What are we trying to roll?'), check(an, i) && X('Який шанс?', 'What is the chance?'), X('А якщо пропустити цей крок?', 'What if I skip this step?'), X('Я не згоден', 'I disagree')].filter(Boolean); };
  const SAY = {
    noItem: () => X('Спершу вставте предмет: скопіюйте його в грі та натисніть Ctrl+V у цьому вікні. Тоді я поясню кожен крок саме для нього.', 'Paste an item first: copy it in the game and press Ctrl+V in this window. Then I can explain every step for that very item.'),
    estimate: () => X('Це оцінка за вагами модів, які виміряла спільнота: розробники гри їх не публікують.', 'This is an estimate from mod weights measured by the community: the game developers do not publish them.')
  };
  const hits = ck => (ck ? ck.hits.slice(0, 5).map(h => h.line + (h.tier > 1 ? X(' або краще', ' or better') : '')) : []);

  /** What the item looks like when the step is left out. */
  function without(an, i) {
    const s = planOf(an).steps[i], b = s.before || {}, slots = b.max ? b.count + '/' + b.max : null;
    const T = {
      transmute: X('Без цього кроку база лишається білою: далі просто нема з чим працювати.', 'Without it the base stays white and there is nothing to work with.'),
      augment: X('Можна пропустити, але тоді одне місце заповниться пізніше дорожчою сферою. Augmentation майже нічого не коштує і нічого не псує.', 'You can skip it, but a dearer Orb will have to fill that slot later. An Augmentation costs almost nothing and harms nothing.'),
      regal: X('Предмет лишиться Magic, а в нього вміщується тільки два моди.', 'The item stays Magic, and Magic holds only two mods.'),
      essence: X('Замість Essence можна взяти Regal Orb, але він додасть випадковий мод. Essence дає потрібний мод напевно, тому один із шести слотів уже не залежить від удачі.', 'A Regal Orb can replace the Essence, but it adds a random mod. The Essence gives the wanted mod for sure, so one of the six slots no longer depends on luck.'),
      exalt: X('Вільне місце лишиться порожнім' + (slots ? ' (' + slots + ')' : '') + '. Покупці платять за заповнені слоти, тому такий предмет зазвичай дешевший.', 'The open slot stays empty' + (slots ? ' (' + slots + ')' : '') + '. Buyers pay for filled slots, so such an item usually sells for less.'),
      essence_rare: X('На предметі не буде додаткових рівнів умінь, а на зброї за них добре платять. Ця Essence — єдиний спосіб отримати їх напевно.', 'The item will not get extra skill levels, and buyers pay well for them on a weapon. This Essence is the only sure way to get them.'),
      desecrate: X('Замість кістки це місце заповнить Exalted Orb: один випадковий мод замість вибору з трьох. Кістку можна використати лише раз на предмет.', 'Without the bone an Exalted Orb fills this slot: one random mod instead of a choice of three. A bone works once per item.'),
      reveal: X('Пропустити не можна: поки мод не відкрито, на предметі стоїть порожня заготовка, і продати його нормально не вийде.', 'This one cannot be skipped: until the mod is revealed, the slot holds only a blank, and the item will not sell well.'),
      forgemark: X('Мод просто лишиться на предметі. Але після перековки позначити його вже не можна: вона одна на предмет.', 'The mod simply stays on the item. But after the reforge it can no longer be marked: an item gets only one.'),
      reforge: X('Без перековки мітки нічого не дають: на місці позначених модів лишиться порожня мітка.', 'Without the reforge the marks do nothing: the marked slots hold a blank mark.'),
      rune: X('Можна пропустити. Моди від цього не зміняться, але з руною захист або урон вищі, і предмет легше продати.', 'You can skip it. The mods stay the same, but with the rune the defence or damage is higher and the item sells more easily.'),
      catalyst: X('Можна пропустити: каталісти лише підсилюють числа модів, які вже є.', 'You can skip it: Catalysts only raise the numbers of mods that are already there.'),
      divine: X('Можна пропустити: Divine змінює лише числа, а не самі моди.', 'You can skip it: a Divine Orb changes only the numbers, not the mods.'),
      astrid: X('Без цієї руни на предметі може бути лише один крафтовий мод, а місце вже зайняте.', 'Without this rune the item can hold only one crafted mod, and that place is taken.')
    };
    return T[s.kind] || (s.optional ? X('Можна пропустити: цей крок необовʼязковий.', 'You can skip it: this step is optional.') : X('Тоді предмет лишиться таким, як зараз', 'Then the item stays as it is now') + (slots ? ': ' + slots + '.' : '.'));
  }

  function aboutStep(i, ctx, o) {
    const an = ctx.an, p = planOf(an), s = p.steps[i], d = describe(an, i), ck = check(an, i), c = o && o.comp, cost = ctx.cost ? ctx.cost(i) : '';
    const rec = c && (allNamed().find(r => r.id === c.id) || null), eff = effectOf(rec);
    const skip = { b: X('Якщо пропустити', 'If you skip it'), t: without(an, i) }, first = o && o.skip; // "is it needed at all?" gets that answer first
    return R('why_step', [
      { b: X('Крок ', 'Step ') + (i + 1), t: d.title },
      first && skip,
      eff && { b: c.name, t: eff },
      { b: X('Навіщо', 'Why'), t: d.reason },
      o && o.orb && d.orbWhy && { b: X('Чому саме ця сфера', 'Why this very Orb'), t: d.orbWhy },
      ck && ck.hits.length ? { b: X('Що намагаємось отримати', 'What we want from it'), t: hits(ck).slice(0, 3).join('; ') + '.' + (pct(ck.chance) ? X(' Шанс вдалого результату: ', ' Chance of a good result: ') + pct(ck.chance) + '.' : '') } : { b: X('Результат', 'Result'), t: d.expected },
      !first && skip,
      cost && { b: X('Ціна кроку', 'Cost of the step'), t: cost }
    ], { topic: { step: i }, actions: [{ id: 'goto', step: i, label: X('Показати крок', 'Show the step') }], chips: chipsFor(an, i) });
  }

  /** "I do not get it": the same step in three short lines. */
  function aboutSimple(i, ctx) {
    const an = ctx.an, d = describe(an, i), ck = check(an, i);
    return R('simple', [{ b: X('Крок ', 'Step ') + (i + 1) + X('. Що зробити', '. What to do'), t: d.action }, ck && ck.hits.length && { b: X('Чого чекаємо', 'What we hope for'), t: hits(ck).slice(0, 2).join('; ') + '.' }, { b: X('Без цього', 'Without it'), t: without(an, i) }, X('Потім знову скопіюйте предмет і вставте: план покаже наступний крок.', 'Then copy the item again and paste it: the plan shows the next step.')], { topic: { step: i }, chips: chipsFor(an, i) });
  }

  function aboutMod(m, ctx) {
    const an = ctx.an, q = (an.quality || []).find(x => x.index === m.index) || {}, f = q.factors || {}, rec = q.locked ? 'KEEP' : q.rec, line = modLine(an, m.index), b = f.bench;
    const word = { KEEP: X('залишаємо', 'keep it'), REPLACE: X('замінюємо', 'replace it'), CONDITIONAL: X('залежить від ціни', 'depends on the price'), NEUTRAL: X('не заважає', 'does no harm') }[rec] || X('без оцінки', 'no verdict');
    const tier = m.tier ? 'T' + m.tier + (f.bestTierAtIlvl ? X(', найкращий на цьому рівні предмета T', ', the best at this item level is T') + f.bestTierAtIlvl : '') : '';
    return R('why_mod', [
      { b: '«' + line + '»', t: word + (tier ? ' (' + tier + ')' : '') + '.' },
      (q.reasons || []).length && { b: X('Чому', 'Why'), t: q.reasons.slice(0, 2).join(' ') },
      b && typeof b.expected === 'number' && rec !== 'KEEP' && b.gain > 0 && { b: X('Якщо перекувати', 'If it is reforged'), t: X('Випадковий мод з верстака буде помітно кращим приблизно у ', 'A random mod from the bench is clearly better in about ') + Math.round(b.better * 100) + X('% випадків (оцінка).', '% of cases (an estimate).') },
      { t: X('Бачите інакше? Змініть рішення для цього мода, і план одразу перерахується.', 'See it differently? Change the decision for this mod and the plan is recalculated at once.') }
    ], { topic: { mod: m.index }, actions: [rec !== 'KEEP' && { id: 'label', mod: m.index, value: 'KEEP', label: X('Залишити цей мод', 'Keep this mod') }, rec !== 'REPLACE' && { id: 'label', mod: m.index, value: 'REPLACE', label: X('Замінити цей мод', 'Replace this mod') }].filter(Boolean), chips: [X('Які моди тут найкращі?', 'What are the best mods here?'), X('Я не згоден', 'I disagree')] });
  }

  /** The best mods of the item type: categories by weight in the player's build, the top tier this item level can roll. */
  function best(an, only) {
    const out = [], pf = an.profile, pool = an.pool, il = an.item.itemLevel || 100; if (!pf || !pool) return out;
    for (const side of ['Prefix', 'Suffix']) {
      const w = pf[side === 'Prefix' ? 'prefix' : 'suffix'] || {}, rows = [];
      for (const [cat, v] of Object.entries(w).filter(([c, x]) => x >= 55 && (!only || only.includes(c))).sort((a, b) => b[1] - a[1])) {
        const fam = pool.families.filter(f => f.side === side && f.category === cat && !(pf.reject && pf.reject(f))).map(f => ({ f, t: f.tiers.find(t => t.ilvl <= il) })).filter(x => x.t).sort((a, b) => (a.f.text.length - b.f.text.length) || b.t.ilvl - a.t.ilvl)[0];
        if (fam) { let k = 0; const r = fam.t.ranges || []; rows.push(fam.f.text.join(' / ').replace(/#/g, () => { const x = r[k++]; return x ? x[0] + (x[1] !== x[0] ? '–' + x[1] : '') : '#'; })); }
      }
      if (rows.length) out.push({ side, rows: rows.slice(0, 5) });
    }
    return out;
  }
  function bestFor(cls) {
    const names = Object.values(Data.ITEM_BASES).filter(b => b.item_class === cls && Data.pool(b.pool)); const b = names[names.length - 1]; if (!b || !PCL.Parser || !PCL.Engine) return null;
    const it = PCL.Parser.parse('Item Class: ' + cls + '\nRarity: Normal\n' + b.name + '\n--------\nItem Level: 82\n'); return it.errors.length ? null : PCL.Engine.evaluate(it, {});
  }
  function aboutBest(ctx, cls, only) {
    const an = cls && (!ctx.an || ctx.an.item.itemClass !== cls) ? bestFor(cls) : ctx.an; if (!an) return R('best', [SAY.noItem()]);
    const rows = best(an, only); if (!rows.length) return null;
    return R('best', [{ b: X('Найкращі моди: ', 'Best mods: ') + an.item.itemClass, t: X('рівень предмета ', 'item level ') + (an.item.itemLevel || '—') + X('. Найважливіші йдуть першими.', '. The most important ones come first.') }].concat(rows.map(r => ({ b: r.side, t: r.rows.join('; ') + '.' }))).concat([X('Порядок залежить від білда й призначення: їх можна вибрати під предметом.', 'The order depends on the build and purpose: you can choose them under the item.')]),
      { topic: { best: true }, chips: [X('Чи варто крафтити?', 'Is it worth crafting?'), X('Що далі?', 'What next?')] });
  }
  function aboutRoll(i, ctx) {
    const an = ctx.an, ck = check(an, i), d = describe(an, i); if (!ck || !ck.hits.length) { const s = planOf(an).steps[i]; if (s && !s.random) return R('roll', [{ b: X('Крок ', 'Step ') + (i + 1), t: X('Тут немає випадковості. ', 'Nothing is random here. ') + d.expected }], { topic: { step: i }, chips: chipsFor(an, i) }); return aboutBest(ctx); }
    return R('roll', [{ b: X('Крок ', 'Step ') + (i + 1) + '. ' + X('Вдалий результат', 'A good result'), t: pct(ck.chance) ? X('шанс ', 'chance ') + pct(ck.chance) + '.' : '' }], { topic: { step: i }, list: hits(ck), after: { b: X('Якщо не випало', 'If it misses'), t: ck.miss }, chips: [X('Які моди тут найкращі взагалі?', 'What are the best mods overall?')].concat(chipsFor(an, i).slice(2)) });
  }
  function aboutChance(i, ctx) {
    const an = ctx.an, ck = check(an, i), s = planOf(an).steps[i];
    if (!ck || !pct(ck.chance)) return R('chance', [{ b: X('Крок ', 'Step ') + (i + 1), t: s.random ? X('Для цього кроку немає навіть виміряних ваг, тому числа я не вигадую.', 'There are not even measured weights for this step, so I will not make up a number.') : X('Результат цього кроку відомий наперед.', 'The result of this step is known in advance.') }], { topic: { step: i }, chips: chipsFor(an, i) });
    const c = ck.chance, n = c.lo > 0 ? Math.round(2 / (c.lo + c.hi)) : null;
    return R('chance', [{ b: pct(c), t: (n && n > 1 ? X('приблизно 1 вдала спроба з ', 'about 1 good try in ') + n + '. ' : '') + SAY.estimate() }, { b: X('Удачею вважаю', 'I count as a success'), t: hits(ck).slice(0, 4).join('; ') + '.' }], { topic: { step: i }, chips: [X('А якщо не випаде?', 'What if it misses?'), X('Чи окупиться?', 'Will it pay off?')] });
  }
  function aboutMiss(i, ctx) {
    const an = ctx.an, ck = check(an, i), d = describe(an, i);
    return R('miss', [{ b: X('Якщо не випало', 'If it misses'), t: (ck && ck.miss) || (d.failures || [])[0] || d.risk }, X('Після кожної спроби вставляйте предмет знову: план перерахується під те, що випало.', 'Paste the item again after every try: the plan is recalculated for what you got.')], { topic: { step: i }, chips: [X('Чи окупиться?', 'Will it pay off?'), X('Що далі?', 'What next?')] });
  }
  function aboutCost(ctx) {
    const inv = PCL.Profit && PCL.Profit.invest(ctx.an);
    return R('cost', [inv && { b: X('Оцінка ', 'Grade ') + inv.grade + '. ' + inv.title, t: inv.action }, inv && inv.why.length && { b: X('Чому', 'Why'), t: inv.why.slice(0, 3).join(' ') }, ctx.planCost && { b: X('Витрати за планом', 'Cost of the plan'), t: ctx.planCost },
      X('Ціну готового предмета показує кнопка «Дізнатися ціну»: вона шукає схожі предмети на офіційному трейді.', 'The “Check the price” button shows what the item sells for: it looks for similar items on the official trade.')], { topic: { cost: true }, actions: [{ id: 'price', label: X('До ціни на трейді', 'Go to the trade price') }], chips: [X('Що далі?', 'What next?'), X('Я не згоден', 'I disagree')] });
  }

  /** "Why not a Chaos Orb?" — checked against this item, not a general article. */
  function whyNot(id, ctx, rec) {
    const an = ctx.an, item = an && an.item, mods = item ? item.mods.filter(m => !m.fractured && !m.marker) : [], keep = item ? mods.filter(m => { const q = (an.quality || []).find(x => x.index === m.index); return q && (q.locked || q.rec === 'KEEP'); }) : [], n = mods.length, k = keep.length;
    const c = (item && an.capacity) || {}, free = (c.freePrefixes || 0) + (c.freeSuffixes || 0), rare = item && item.rarity === 'Rare', risk = n ? Math.round(k / n * 100) : 0;
    const danger = rare && k ? X(' На цьому предметі ' + n + ' модів, з них ' + k + ' варто берегти: ризик втратити хороший ≈ ' + risk + '%.', ' This item has ' + n + ' mods and ' + k + ' of them are worth keeping: the risk of losing a good one is ≈ ' + risk + '%.') : '';
    const orb = an && planOf(an) && planOf(an).steps.find(s => s.orb && s.orb.rows && s.orb.rows.length > 1);
    const T = {
      chaos: X('Chaos Orb прибирає випадковий мод і додає випадковий.', 'A Chaos Orb removes a random mod and adds a random one.') + danger + X(' Тому план спершу заповнює вільні місця, а зайве замінює на верстаку: там мод вибираєте ви.', ' So the plan fills the open slots first and replaces the rest on the bench, where you choose the mod.'),
      annul: X('Orb of Annulment прибирає випадковий мод.', 'An Orb of Annulment removes a random mod.') + danger + X(' Без Omen, який обмежує вибір, це лотерея.', ' Without an Omen that narrows the choice it is a lottery.'),
      exalt: rare && !free ? X('Усі місця зайняті, а Exalted Orb лише додає мод. Спершу треба звільнити слот.', 'Every slot is taken, and an Exalted Orb only adds a mod. A slot has to be freed first.') : item && !rare ? X('Exalted Orb працює тільки на Rare. Спершу план робить предмет рідкісним.', 'An Exalted Orb works only on a Rare item. The plan makes the item Rare first.') : X('Exalted Orb додає випадковий мод на вільне місце.', 'An Exalted Orb adds a random mod to an open slot.'),
      divine: X('Divine Orb змінює лише числа в межах тиру. Поганий мод він не замінить і тир не підніме. Тому план радить його тільки для готового предмета від 15 Divine, у якого низькі числа.', 'A Divine Orb only rerolls the numbers within a tier. It does not replace a bad mod or raise the tier. So the plan suggests it only for a finished item worth 15 Divine or more with low numbers.'),
      vaal: X('Vaal Orb непередбачувано змінює предмет, і після нього крафтити вже не можна. План його ніколи не радить: це ставка, а не крафт.', 'A Vaal Orb changes the item unpredictably, and after it the item can no longer be crafted. The plan never suggests it: it is a bet, not a craft.'),
      fracturing: X('Fracturing Orb назавжди закріплює один випадковий мод і потребує щонайменше чотирьох.', 'A Fracturing Orb locks one random mod for good and needs at least four mods.') + (n >= 4 ? X(' Тут шанс закріпити саме потрібний: 1 з ', ' Here the chance to lock the one you want is 1 in ') + n + '.' : '') + X(' Після нього не можна скористатися верстаком Варріка. Має сенс, коли є один дуже дорогий мод.', ' After it Varric\'s bench cannot be used. It makes sense when one mod is very valuable.'),
      regal: item && rare ? X('Regal Orb працює лише на Magic, а цей предмет уже Rare.', 'A Regal Orb works only on Magic items, and this one is already Rare.') : X('Regal Orb робить предмет рідкісним і додає випадковий мод. Essence робить те саме, але мод відомий наперед, тому зазвичай вигідніша.', 'A Regal Orb makes the item Rare and adds a random mod. An Essence does the same with a mod you know in advance, so it is usually the better deal.'),
      essence: item && rare ? X('Звичайні Essence працюють лише на Magic. На Rare діють тільки Perfect: вони прибирають випадковий мод, щоб додати свій.', 'Ordinary Essences work only on Magic items. On a Rare only Perfect ones work: they remove a random mod to add their own.') + danger : X('Essence робить Magic рідкісним і гарантує один мод.', 'An Essence turns a Magic item Rare and guarantees one mod.'),
      perfectex: (orb && PCL.Advisor.orbWhy ? PCL.Advisor.orbWhy(orb.orb, an) : '') || X('Perfect Exalted відсікає слабкі тири, але коштує в десятки разів дорожче. План бере його, лише коли ціна предмета це виправдовує.', 'A Perfect Exalted cuts off the weak tiers but costs dozens of times more. The plan takes it only when the price of the item justifies it.'),
      bone: item && item.desecration && item.desecration.present ? X('На цьому предметі вже є мод Abyss, а він може бути лише один.', 'This item already has an Abyss mod, and there can be only one.') : X('Кістка дає вибір з трьох модів у Well of Souls, але лише раз на предмет. Для каблучок і амулетів вона дорога, тому на дешевому предметі план бере Exalted.', 'A bone gives a choice of three mods at the Well of Souls, but only once per item. For rings and amulets it is dear, so on a cheap item the plan takes an Exalted Orb.'),
      reveal: X('У Well of Souls відкривають мод, який додала кістка: гра показує три варіанти, ви берете один.', 'At the Well of Souls you reveal the mod a bone has added: the game shows three options and you take one.'),
      bench: item && item.reforged ? X('Цей предмет уже перековували, а перековка одна на предмет.', 'This item has already been reforged, and an item gets only one reforge.') : X('На верстаку Варріка ви самі вибираєте моди на заміну, і всі вони перековуються разом, але лише один раз. Матеріал для броні окупається, якщо предмет коштує приблизно вдвічі дорожче за нього, для зброї й біжутерії — утричі.', 'On Varric\'s bench you choose the mods to replace, and all of them are reforged together, but only once. For armour the material pays off when the item is worth about twice its price, for weapons and jewellery about three times.'),
      astrid: X('Astrid\'s Creativity дозволяє другий крафтовий мод, але коштує понад дивайн. План бере її лише для дорогої зброї.', 'Astrid\'s Creativity allows a second crafted mod but costs more than a Divine. The plan takes it only for an expensive weapon.'),
      catalyst: item && !/^(Rings|Amulets)$/.test(item.itemClass) ? X('Каталісти працюють лише на біжутерії.', 'Catalysts work only on jewellery.') : X('Каталісти підсилюють моди свого типу. Разом з Omen of Catalysing Exaltation вони піднімають шанс потрібного мода, але Omen витрачає всю якість.', 'Catalysts strengthen mods of their type. With an Omen of Catalysing Exaltation they raise the chance of the wanted mod, but the Omen spends all the quality.'),
      recomb: X('Рекомбінатор застосунок не рахує: перевірених правил і шансів для нього немає, а вигадувати я не буду.', 'The app does not calculate the Recombinator: there are no verified rules or chances for it, and I will not make them up.'),
      rune: X('Руну вставляють останньою, коли моди вже остаточні. Дістати її назад не можна, лише замінити іншою.', 'A rune goes in last, when the mods are final. It cannot be taken out, only replaced with another one.'),
      whittling: X('Omen of Whittling змушує Chaos Orb прибрати мод з найнижчим рівнем. Це точно, але дорого, тому план радить його лише для предметів від 15 Divine.', 'An Omen of Whittling makes the Chaos Orb remove the mod with the lowest level. It is precise but dear, so the plan suggests it only for items worth 15 Divine or more.')
    };
    const eff = effectOf(rec), text = T[id] || eff || ''; if (!text) return null;
    return R('material', [{ b: rec ? rec.name : null, t: text }, an && planOf(an) && X('У плані для цього предмета його зараз немає.', 'The plan for this item does not use it right now.')], { topic: { material: id }, chips: [X('Що далі?', 'What next?'), X('Я не згоден', 'I disagree')] });
  }

  // ------------------------------------------------------------------ help with the app
  const HELP = [
    { id: 'price_missing', w: ['ціна невідом', 'немає цін', 'нема цін', 'нет цен', 'цена неизвест', 'не знаходить', 'не находит', 'price unavailable', 'no price', 'cant find', 'does not find', 'doesnt find'], a: () => X('Якщо ціни немає, схожих лотів замало або трейд тимчасово обмежив запити. Застосунок сам послаблює пошук. Спробуйте за хвилину або впишіть свою ціну в картці ціни: план урахує її.', 'If there is no price, there are too few similar listings or the trade site is limiting requests for a while. The app loosens the search by itself. Try again in a minute or type your own price on the price card: the plan will use it.') },
    { id: 'paste', w: ['вставит', 'вставля', 'скопіюв', 'скопиров', 'копіюват', 'копироват', 'як додат', 'как добав', 'paste', 'copy item', 'add an item', 'import item'], a: c => (c.hotkey ? X('Наведіть на предмет у грі й натисніть ' + c.hotkey + '. ', 'Point at the item in the game and press ' + c.hotkey + '. ') : '') + X('Або Ctrl+C у грі, а потім Ctrl+V будь-де в цьому вікні.', c.hotkey ? 'Or press Ctrl+C in the game and then Ctrl+V anywhere in this window.' : 'Press Ctrl+C in the game and then Ctrl+V anywhere in this window.') },
    { id: 'hotkey', w: ['гаряч', 'горяч', 'клавіш', 'клавиш', 'кнопк', 'hotkey', 'shortcut', 'alt+g', 'alt g'], a: c => X('Клавішу можна змінити в налаштуваннях: шестерня вгорі праворуч.', 'You can change the key in Settings: the gear at the top right.') + (c.hotkey ? X(' Зараз це ', ' It is now ') + c.hotkey + '.' : '') },
    { id: 'overlay', w: ['оверле', 'поверх гри', 'поверх игры', 'overlay', 'on top of the game'], a: () => X('Міні-вікно з наступним кроком вмикається в налаштуваннях або кнопкою з оком угорі. Воно зʼявляється поверх гри після кожного предмета.', 'The small window with the next step is switched on in Settings or with the eye button at the top. It appears on top of the game after every item.') },
    { id: 'update', w: ['оновит', 'оновлен', 'обновит', 'обновлен', 'update', 'new version'], a: () => X('Коли виходить нова версія, угорі зʼявляється кнопка «Оновити». Дані й налаштування зберігаються. Портативну версію треба завантажити з GitHub вручну.', 'When a new version is out, an “Update” button appears at the top. Your data and settings are kept. The portable version has to be downloaded from GitHub by hand.') },
    { id: 'smartscreen', w: ['smartscreen', 'вірус', 'вирус', 'virus', 'антивір', 'антивир', 'захистила', 'защитила', 'protected your', 'підпис', 'подпис', 'signed'], a: () => X('Програма поки не має платного цифрового підпису, тому Windows може показати попередження. Натисніть «Докладніше» і «Виконати». Завантажуйте її лише зі сторінки GitHub автора.', 'The program has no paid digital signature yet, so Windows may show a warning. Press “More info” and “Run anyway”. Download it only from the author\'s GitHub page.') },
    { id: 'safe', w: ['бан ', 'бану', 'забан', 'заборон', 'запрещ', 'дозволен', 'разрешен', 'ban ', 'banned', 'allowed', 'tos ', 'cheat', 'чит '], a: () => X('Застосунок не читає памʼять гри й нічого в неї не вбудовує. Він бере лише текст предмета з буфера обміну, коли ви самі натиснули клавішу. Це неофіційна фанатська програма, тож говорити від імені розробників гри я не можу.', 'The app does not read the game\'s memory or inject anything into it. It only takes the item text from the clipboard when you press the key yourself. It is an unofficial fan tool, so I cannot speak for the game\'s developers.') },
    { id: 'free', w: ['безкоштовн', 'бесплатн', 'is it free', 'for free', 'free app', 'free to use', 'підписк', 'подписк', 'subscription'], a: () => X('Застосунок безкоштовний, без підписок. Я теж працюю на вашому компʼютері й нікуди не надсилаю ваші запитання.', 'The app is free, with no subscription. I also run on your computer and do not send your questions anywhere.') },
    { id: 'ai', w: ['ти бот', 'ти штучн', 'ты бот', 'ии ', 'ші ', 'штучний інтел', 'искусственн', 'нейромереж', 'нейросет', 'хто ти', 'кто ты', 'who are you', 'are you ai', 'are you an ai', 'are you a bot', 'chatgpt', 'gpt '], a: () => X('Я вбудований помічник, а не нейромережа. Я беру пояснення з розрахунків застосунку для вашого предмета, тому не вигадую модів і шансів. Якщо чогось не знаю, так і скажу.', 'I am a built-in assistant, not a neural network. I take the explanations from what the app has calculated for your item, so I do not make up mods or chances. If I do not know something, I say so.') },
    { id: 'language', w: ['мову', 'мова', 'язык', 'language', 'translate'], a: () => X('Мова перемикається вгорі: українська або англійська. Назви предметів і модів лишаються англійськими, як у грі.', 'The language switch is at the top: Ukrainian or English. Item and mod names stay in English, as in the game.') },
    { id: 'today', w: ['що крафтит', 'что крафтит', 'на чому заробит', 'на чем заработ', 'what to craft', 'what should i craft', 'make money', 'make currency'], a: () => X('Відкрийте «Що крафтити сьогодні» в меню: там рейтинг крафтів за поточними цінами, з базою, яку купити, і межею ціни для неї.', 'Open “What to craft today” in the menu: it ranks crafts by current prices and shows which base to buy and the most to pay for it.'), act: () => ({ id: 'tool', tool: 'today', label: X('Відкрити рейтинг', 'Open the ranking') }) },
    { id: 'guides', w: ['гайд', 'guide', 'tutorial', 'навчан', 'обучен'], a: () => X('Перевірені гайди з короткими переказами є в меню «Найкращі гайди».', 'Checked guides with short summaries are in the menu, under “Best Guides”.'), act: () => ({ id: 'tool', tool: 'guides', label: X('Відкрити гайди', 'Open the guides') }) },
    { id: 'contact', w: ['підтримк', 'поддержк', 'автор', 'звязат', 'связат', 'написати вам', 'написать вам', 'звʼяз', 'support', 'contact', 'developer', 'розробник', 'разработчик', 'feedback', 'відгук', 'отзыв', 'пропозиц', 'есть предложен', 'suggestion', 'i suggest'], a: () => X('Напишіть тут, що не так або чого бракує, і я підготую повідомлення автору.', 'Write here what is wrong or missing and I will prepare a message to the author.'), act: () => ({ id: 'feedback', label: X('Написати автору', 'Write to the author') }) }
  ];

  function unknown(ctx) {
    return R('unknown', [X('Не впевнений, що правильно зрозумів, а вигадувати не хочу. Запитайте про крок («чому крок 2?»), про мод («чому прибираємо ману?») або про сферу («чому не Chaos?»). Або передайте запитання автору.', 'I am not sure I understood, and I do not want to make something up. Ask about a step (“why step 2?”), a mod (“why replace the mana?”) or an Orb (“why not Chaos?”). Or pass the question to the author.')],
      { actions: [{ id: 'feedback', label: X('Передати автору', 'Pass it to the author'), keep: true }], chips: ctx.an ? chipsFor(ctx.an, ctx.step || 0).slice(0, 3) : [X('Як вставити предмет?', 'How do I paste an item?'), X('Що крафтити сьогодні?', 'What should I craft today?')] });
  }
  /** "I disagree": the reason of the thing they were talking about, then what they can change themselves, then the report. */
  function disagree(ctx, base) {
    const bits = base ? base.p.filter(x => x.t).slice(0, 3) : [], acts = base ? base.actions.filter(a => a.id === 'label') : [];
    return R('disagree', [X('Можливо, ви маєте рацію. Ось на що спирається порада:', 'You may well be right. This is what the advice is based on:')].concat(bits.length ? bits : [X('план порівнює варіанти за шансом, ризиком для хороших модів і ціною.', 'the plan compares the options by chance, by the risk to good mods and by price.')])
      .concat([X('Напишіть одним повідомленням, що не так і як зробили б ви. Я додам предмет і план, а автор це перевірить.', 'Tell me in one message what is wrong and what you would do instead. I will add the item and the plan, and the author will check it.')]), { topic: base ? base.topic : null, ask: 'feedback', actions: acts });
  }

  function hello(ctx) {
    const an = ctx.an, i = ctx.step || 0, p = planOf(an);
    if (!an) return R('hello', [X('Питайте про крафт: навіщо крок, що намагаємось наролити, чому не інша сфера. Якщо не згодні з порадою, просто напишіть про це.', 'Ask about the craft: why a step is there, what we are trying to roll, why not another Orb. If you disagree with the advice, just say so.'), SAY.noItem()], { chips: [X('Як вставити предмет?', 'How do I paste an item?'), X('Які моди найкращі для каблучок?', 'What are the best mods for rings?'), X('Що крафтити сьогодні?', 'What should I craft today?')] });
    return R('hello', [{ b: an.item.name || an.item.baseType, t: p && p.steps.length ? X('У плані кроків: ', 'Steps in the plan: ') + p.steps.length + X('. Питайте про будь-який, про мод або про сферу, якої тут немає.', '. Ask about any of them, about a mod, or about an Orb that is not here.') : X('Кроків у плані немає. Питайте про моди предмета.', 'The plan has no steps. Ask about the mods of the item.') }],
      { chips: p && p.steps.length ? [X('Чому крок ' + (i + 1) + '?', 'Why step ' + (i + 1) + '?')].concat(chipsFor(an, i)) : [X('Які моди тут найкращі?', 'What are the best mods here?'), X('Чи варто крафтити?', 'Is it worth crafting?')] });
  }

  /** ctx.last — the topic of the previous answer, so that "and the chance?" keeps talking about the same step. */
  function reply(text, ctx) {
    ctx = ctx || {}; const t = norm(text); if (t.trim() === '') return hello(ctx);
    const an = ctx.an && ctx.an.item ? ctx.an : null, p = an && planOf(an), n = p ? p.steps.length : 0, last = ctx.last || {};
    const is = k => has(t, INTENT[k]), num = stepIn(t, n), cur = num !== null ? num : last.step !== undefined && last.step !== null && last.step < n ? last.step : Math.min(ctx.step || 0, Math.max(0, n - 1));
    const rec = named(t), mat = MATERIAL.find(m => rec ? m.is(rec) && has(t, m.w) : has(t, m.w)) || (rec ? MATERIAL.find(m => m.is(rec)) : null), found = modsIn(t, an), mods = found.mods, cats = found.cats, chaosRes = cats.includes('res_chaos') && mat && mat.id === 'chaos';
    const material = () => { if (!mat && !rec || chaosRes) return null;
      const at = p ? [cur].concat(p.steps.map((_, k) => k)).find(k => (p.steps[k].components || []).some(c => (rec ? c.id === rec.id || c.name === rec.name : false) || (!rec && mat && mat.is(c)))) : undefined;
      if (at !== undefined && p) return aboutStep(at, ctx, { skip: is('skip'), orb: has(t, ['perfect', 'greater', 'normal', 'перфект', 'грейтер', 'гретер', 'звичайн', 'обычн']), comp: p.steps[at].components.find(c => (rec ? c.id === rec.id || c.name === rec.name : mat.is(c))) });
      return whyNot(mat ? mat.id : null, ctx, rec); };
    const subject = () => (num !== null ? aboutStep(num, ctx) : mods.length ? aboutMod(mods[0], ctx) : material()) || null;

    if (is('disagree')) return disagree(ctx, subject() || (n ? (last.mod !== undefined && an.item.mods[last.mod] ? aboutMod(an.item.mods[last.mod], ctx) : aboutStep(cur, ctx)) : null));
    const cls = Object.keys(CLASS).find(k => has(t, CLASS[k]));
    const help = HELP.find(h => has(t, h.w)), words = t.trim().split(' ').length;
    // a question that names a step, a mod or an Orb is about the craft; help comes before the vague ones
    if (help && num === null && !mods.length && !(mat && help.id !== 'ai' && help.id !== 'contact') && !(help.id === 'today' && an && has(t, ['цьому', 'цього', 'этом', 'этого', 'this item', 'on this', 'on it']))) { const a = R('help', [help.a(ctx)], { topic: { help: help.id }, actions: help.act ? [help.act()] : [] }); if (help.id === 'contact') a.ask = 'feedback'; return a; }
    if ((is('hi') || is('thanks')) && words <= 4 && !is('why') && !is('simple') && !mat && !mods.length) return is('thanks') ? R('thanks', [X('Радий допомогти. Питайте ще, якщо щось незрозуміло.', 'Glad to help. Ask again if anything is unclear.')]) : hello(ctx);
    if (cls && (is('roll') || is('why') || !an || an.item.itemClass !== cls) && !mat) { const b = aboutBest(ctx, cls, null); if (b) return b; }
    if (!an) return mat || rec ? whyNot(mat ? mat.id : null, ctx, rec) || R('no_item', [SAY.noItem()]) : is('why') || is('chance') || is('roll') || is('cost') || is('next') || is('skip') || is('miss') ? R('no_item', [SAY.noItem()], { chips: [X('Як вставити предмет?', 'How do I paste an item?')] }) : unknown(ctx);

    if (!n) { const s = mods.length ? aboutMod(mods[0], ctx) : material(); return s || (is('cost') || is('next') ? aboutCost(ctx) : is('roll') ? aboutBest(ctx) : null) || unknown(ctx); }
    const target = () => { const s = material(); return s && s.topic && s.topic.step !== undefined ? s.topic.step : cur; };
    if (mods.length && !(is('chance') || is('cost')) && num === null) return aboutMod(mods[0], ctx);
    if (is('miss')) return aboutMiss(target(), ctx);
    if (is('chance')) return aboutChance(target(), ctx);
    if (is('skip') && !is('why')) { const i = target(), s = p.steps[i], m = material(); if (m && m.intent === 'material') return m; return R('skip', [{ b: X('Крок ', 'Step ') + (i + 1), t: s.optional ? X('необовʼязковий.', 'is optional.') : describe(an, i).title + '.' }, without(an, i)], { topic: { step: i }, chips: [X('Чому крок ' + (i + 1) + '?', 'Why step ' + (i + 1) + '?'), X('Я не згоден', 'I disagree')] }); }
    if (is('simple')) return aboutSimple(target(), ctx);
    const m = material(); if (m) return m; if (num !== null) return is('roll') ? aboutRoll(num, ctx) : aboutStep(num, ctx, { skip: is('skip') });
    if (cats.length) { const b = best(an, cats); if (b.length) return R('want', [{ b: cats.filter(c => !RES.includes(c) || cats.length < 4).map(L).join(', ') || X('Опори', 'Resistances'), t: X('на такому предметі за це платять. Найкраще, що може випасти:', 'buyers pay for this on such an item. The best it can roll:') }].concat(b.map(r => ({ b: r.side, t: r.rows.join('; ') + '.' }))), { chips: [X('Що ми намагаємось наролити?', 'What are we trying to roll?')] });
      return R('want', [{ b: cats.map(L).slice(0, 3).join(', '), t: X('план не ставить це за мету для такого предмета: інші моди тут важливіші.', 'the plan does not aim for this on such an item: other mods matter more here.') }], { actions: [{ id: 'feedback', label: X('Я не згоден', 'I disagree'), keep: true }], chips: [X('Які моди тут найкращі?', 'What are the best mods here?')] }); }
    if (is('cost')) return aboutCost(ctx);
    if (is('next')) return aboutStep(0, ctx);
    if (is('roll')) return has(t, ['найкращ', 'лучш', 'best']) ? aboutBest(ctx) : aboutRoll(cur, ctx);
    if (is('why')) return aboutStep(cur, ctx, { skip: is('skip') });
    return unknown(ctx);
  }

  const Assistant = { reply, hello, norm, best };
  PCL.Assistant = Assistant;
  if (typeof module !== 'undefined' && module.exports) module.exports = Assistant;
})(typeof globalThis !== 'undefined' ? globalThis : this);
