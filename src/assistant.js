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
  const norm = s => ' ' + String(s || '').toLowerCase().replace(/≈/g, ' приблизно ').replace(/ё/g, 'е').replace(/[’'`ʼ]/g, '').replace(/[^\p{L}\p{N}%+]+/gu, ' ').trim() + ' ';
  const has = (t, stems) => stems.some(s => t.includes(' ' + s));
  const INTENT = {
    disagree: ['не згод', 'незгод', 'не соглас', 'несоглас', 'неправильн', 'неверн', 'невірн', 'помилк', 'помиля', 'ошиб', 'погана порад', 'погано рад', 'плохой совет', 'плохо совет', 'дурн', 'маячн', 'бред ', 'фігн', 'фигн', 'disagree', 'dont agree', 'do not agree', 'wrong', 'bad advice', 'incorrect', 'mistake', 'nonsense', 'makes no sense', 'не має сенсу', 'не имеет смысла', 'порада хрін', 'порада фіг', 'совет хрен', 'совет фиг', 'хрінова порад', 'погані порад', 'гімно план', 'план гімн', 'скарг', 'жалоб', 'complain', 'інакше', 'иначе ', 'по іншому', 'по другому', 'по инше', 'помилил', 'думаю це поган', 'це погано', 'это плохо', 'поганий план', 'план поган', 'плохой план', 'план плох', 'порада поган', 'совет плох', 'dumb', 'stupid', 'differently', 'this is bad', 'terrible', 'я б зробив', 'я бы сделал', 'i would do', 'i would rather', 'краще б ', 'лучше бы '],
    chance: ['шанс', 'імовірн', 'ймовірн', 'вероятн', 'chance', 'odds', 'probab', 'likel', 'how often', 'як часто', 'как часто', 'скільки спроб', 'сколько попыт', 'сколько раз', 'скільки раз', 'how many tr', 'how many times', 'how many att', 'attempts'],
    skip: ['не потріб', 'непотріб', 'не нужн', 'ненужн', 'пропуст', 'пропущ', 'без цього', 'без этого', 'без нього', 'без нее', 'обійти', 'обойтись', 'обовязков', 'обязательн', 'skip', 'without', 'нужен ли', 'нужна ли', 'нужно ли', 'чи потріб', 'чи треба', 'а треба', 'do i need', 'do i have to', 'need this', 'necessary', 'needed', 'useless', 'mandatory', 'required'],
    roll: ['нарол', 'нароли', 'ролит', 'ролл', 'вироли', 'випаст', 'выпаст', 'найкращ', 'найдорож', 'самый дорог', 'самые дорог', 'most valuable', 'most expensive', 'лучш', 'варіант', 'вариант', 'які мод', 'какие мод', 'що шука', 'что ищем', 'ціл', 'цел', 'намага', 'пыта', 'хочемо', 'хотим', 'надія', 'hope for', 'counts as', 'should i get', 'should i look', 'look for', 'сподіва', 'надеят', 'вважати', 'best', 'what are we', 'which mod', 'what mod', 'aim', 'target', 'trying', 'roll', 'goal', 'good result', 'what tier', 'який тір', 'який тир', 'какой тир', 'які тір', 'вдал', 'удач'],
    cost: ['ціна', 'ціну', 'ціни', 'цін ', 'цена', 'цену', 'цены', 'кошту', 'стоит', 'стоим', 'вартіст', 'дорог', 'дешев', 'окуп', 'прибут', 'прибыл', 'вигідн', 'выгодн', 'вигод', 'выгод', 'продав', 'продат', 'вкладат', 'вкладыват', 'cost', 'price', 'expensive', 'cheap', 'profit', 'worth', 'pay off', 'pays off', 'sell', 'invest', 'заробит', 'зароб', 'заработ', 'make money', 'цінн', 'ценн', 'valuable', 'any good', 'is this good', 'is it good', 'норм ', 'варто чи', 'чи варто', 'стоит ли', 'потягне', 'потянет', 'добра база', 'хороша база', 'хорошая база', 'good base', 'оцінк', 'оценк', 'grade', 'stop here', 'зупинит', 'остановит', 'досить', 'достаточно', 'enough', 'купит', 'купув', 'покупат', 'куплю', 'купить', 'buy ', 'buying'],
    miss: ['не випа', 'не выпа', 'не вдал', 'невдал', 'не повезл', 'не пощаст', 'невдач', 'неудач', 'мимо', 'якщо випаде погане', 'если выпадет', 'miss', 'fail', 'bad roll', 'bad mod', 'що тепер', 'что теперь', 'now what', 'what now', 'погано вийшло', 'плохо вышло', 'все погано', 'все плохо', 'зіпсува', 'испорти', 'ruined', 'trash', 'garbage', 'якщо мод буде поган', 'буде поган', 'випаде поган', 'будет плох', 'выпадет плох', 'сміття', 'мусор', 'випало', 'выпало', 'got a bad', 'got bad', 'got junk', 'messed up', 'screwed', 'unlucky', 'what if i get', 'what if it', 'goes wrong', 'гірше', 'хуже', 'worse', 'програю', 'проиграю'],
    next: ['що далі', 'що дал', 'что дальше', 'what next', 'whats next', 'next step', 'наступн', 'следующ', 'що робити', 'що мені робити', 'мені зараз робити', 'зараз робити', 'сейчас делать', 'мне делать', 'do i do now', 'what would you do', 'що б ти зробив', 'що порадиш', 'что бы ты сделал', 'что посоветуешь', 'далі ', 'дальше ', 'wat now', 'whats now', 'робити ', 'делать ', 'з цим робити', 'can i do with', 'что делать', 'what should i do', 'what do i do', 'з чого почати', 'с чего начать', 'where do i start'],
    why: ['чому', 'навіщо', 'нащо', 'для чого', 'почему', 'зачем', 'нахіба', 'нафіга', 'нафига', 'поясни', 'объясни', 'why', 'what for', 'whats the point', 'what is the point', 'explain', 'reason', 'що робить', 'что делает', 'що це', 'что это', 'what does', 'what is'],
    simple: ['не зрозумі', 'незрозумі', 'не розумі', 'не понял', 'не понима', 'непонятн', 'простіше', 'проще', 'простими словами', 'простыми словами', 'simpler', 'simple words', 'dont understand', 'do not understand', 'didnt get', 'dont get', 'confus', 'не ясно', 'неясно', 'no idea', 'im lost', 'i am lost', 'like i am', 'like im', 'for a beginner', 'новачк', 'новичк'],
    gone: ['to replace', 'should i replace', 'що замінити', 'что заменить', 'який мод замін', 'какой мод замен', 'що прибрати', 'что убрать', 'чому саме ці мод', 'чому ці мод', 'почему эти мод', 'почему именно эти мод', 'why do these mod', 'why these mod', 'why are these mod', 'чому їх прибир', 'почему их убир'],
    item: ['які моди тут', 'які моди поган', 'які моди хорош', 'які моди добр', 'какие моды плох', 'какие моды хорош', 'какие моды тут', 'which mods are', 'what mods are', 'good mods', 'bad mods', 'моди погані', 'моди хороші', 'що тут сміт', 'що тут погано', 'що тут не так', 'что тут мусор', 'что тут плохо', 'what is junk', 'whats junk', 'which is junk', 'whats wrong with my', 'what is wrong with my', 'wrong with this item', 'що не так з предм', 'що не так з моїм', 'что не так с', 'worst', 'найгірш', 'худш', 'наихудш', 'missing', 'не вистача', 'бракує', 'не хвата', 'how good is', 'last prefix', 'last suffix', 'останній мод', 'останній преф', 'останній суф', 'последний мод', 'последний преф', 'последний суф', 'допомож', 'помоги', 'help ', 'advice', 'дай порад', 'дай совет', 'порадь', 'посовет', 'проаналіз', 'проанализ', 'analyse', 'analyze', 'тут цінного', 'мій предмет', 'мой предмет', 'about my item', 'about this item'],
    plan: ['весь план', 'whole plan', 'the plan look', 'план цілком', 'покажи план', 'show the plan', 'show me the plan', 'скільки крок', 'сколько шаг', 'how many steps', 'the steps', 'all steps', 'усі крок', 'всі крок', 'все шаг', 'весь процес', 'whole process', 'порядок', 'порядк', 'this order', 'the order', 'послідовн', 'последоват', 'steps are left', 'steps left', 'after this step', 'after that', 'після цього', 'после этого', 'в кінці', 'в конце', 'at the end', 'final item', 'final result', 'end up', 'кінцев', 'итогов', 'підсум', 'скільки міт', 'сколько мет', 'how many mark', 'how many forgem', 'how many steps', 'make it rare', 'make this rare', 'зробити рідкісн', 'сделать редк', 'when do i stop', 'when should i stop', 'when to stop', 'коли зупин', 'коли треба зупин', 'когда останов', 'скільки всього', 'сколько всего', 'коротко', 'коротше', 'короче', 'short version', 'in short', 'summary', 'tldr', 'tl dr', 'який план', 'какой план', 'what is the plan', 'whats the plan'],
    risk: ['ризик', 'риск', 'risk', 'brick', 'небезпеч', 'опасн', 'dangerous', 'сломать предмет', 'зламати предмет', 'зіпсувати предмет', 'испортить предмет', 'ruin my', 'ruin the', 'безпечн', 'безопасн', 'safe to', 'втратити мод', 'потерять мод', 'lose my', 'lose the', 'lose a'],
    alt: ['альтернатив', 'alternative', 'інший варіант', 'інші варіант', 'інший спосіб', 'інакше можна', 'другой вариант', 'другие вариант', 'другой способ', 'another way', 'other way', 'other option', 'another option', 'дешевший спос', 'дешевше', 'дешевле', 'дешевший', 'cheaper', 'less expensive', 'нема грошей', 'немає грошей', 'нет денег', 'не вистачає валют', 'не хватает валют', 'cant afford', 'cannot afford', 'no money', 'low budget', 'бюджетн', 'on a budget'],
    where: ['де взяти', 'где взять', 'де купити', 'где купить', 'де дістати', 'где достать', 'звідки взяти', 'откуда взять', 'where do i get', 'where to get', 'where can i get', 'where do i buy', 'where to buy', 'where can i buy', 'how do i get', 'dont have', 'do not have', 'в мене немає', 'у мене немає', 'у мене нема', 'в мене нема', 'у меня нет', 'немає омен', 'нема омен', 'нет омен'],
    twice: ['двічі', 'дважды', 'два рази', 'два раза', 'ще раз', 'еще раз', 'twice', 'again', 'two bones', 'second bone', 'another bone', 'дві кістк', 'две кост', 'second time', 'вдруге', 'второй раз'],
    hi: ['привіт', 'привет', 'вітаю', 'здоров', 'добрий день', 'добрий веч', 'добрый день', 'добрый веч', 'доброго', 'hello', 'hi ', 'hey '],
    thanks: ['дяку', 'спасиб', 'thank', 'thx', 'круто', 'супер', 'great ', 'ok ', 'ок ', 'ясно', 'зрозумі', 'понял', 'понятно', 'got it']
  };
  const CATEGORY = {
    res_fire: ['fire res', 'вогн', 'вогон', 'огон', 'огн', 'фаєр', 'файер'], res_cold: ['cold res', 'холод', 'колд'], res_lightning: ['lightning res', 'блискавк', 'молни', 'лайтн'], res_chaos: ['chaos res', 'хаос рез', 'хаос опір', 'хаос сопр', 'опір хаос', 'сопротивление хаос', 'резист хаос'],
    speed_attack: ['attack speed', 'швидкість атак', 'швидкості атак', 'скорость атак', 'скорости атак', 'атакспід', 'атакспид'], speed_cast: ['cast speed', 'швидкість каст', 'скорость каст', 'касту', 'каста'],
    speed: ['movement', 'move speed', ' ms ', 'швидкість бігу', 'швидкість рух', 'швидкість перес', 'скорость бег', 'скорость перед', 'скорость движ', 'мувспід', 'мувспид', 'мувм', 'мс ', 'швидкіст', 'скорост'],
    mana_regen: ['mana regen', 'реген ман', 'регенерація ман', 'регенерация ман'], regen: ['life regen', 'regen', 'реген', 'відновлення жит'], life: ['life ', 'health', 'hp ', 'хп ', 'життя', 'житт', 'жизн', 'здоров'], mana: ['mana ', 'мана ', 'ману ', 'мани ', 'маны '],
    attribute: ['attribute', 'intelligence', 'strength', 'dexterity', 'атрибут', 'інтелект', 'интеллект', 'інт ', 'инт ', 'сила ', 'силу ', 'спритн', 'ловкост', 'int ', 'str ', 'dex '],
    defence: ['armour', 'armor ', 'evasion', 'energy shield', 'es ', 'defence', 'defense', 'захист', 'защит', 'броня ', 'броню ', 'брон ', 'ухиля', 'уклон', 'енергощит', 'энергощит', 'енергетичн', 'энергетич', 'щит '],
    crit: ['crit', 'крит'], accuracy: ['accuracy', 'влучн', 'точност', 'точніст'], spirit: ['spirit', 'дух ', 'духу ', 'спіріт', 'спирит'], rarity: ['rarity', 'рідкіст', 'рідкост', 'редкост', 'раріт', 'рарит'], skill_level: ['skill level', 'level of all', 'levels', '+level', '+lvl', 'gem lvl', 'gem level', 'рівень умін', 'рівні умін', 'рівень скіл', 'рівні скіл', 'уровень умен', 'уровни умен', 'уровень скил', 'уровни скил', 'скіл ', 'скіли', 'скілів', 'скилл', 'скилы', 'скил '],
    damage: ['damage', 'dps', 'урон', 'шкод', 'дамаг', 'phys', 'фіз', 'физ'], stun: ['stun', 'стан ', 'оглуш'], leech: ['leech', 'ліч', 'лич ', 'вампір', 'вампир'], minion: ['minion', 'мініон', 'міньй', 'минион', 'миньон', 'прислужн', 'приспешн'], block: ['block', 'блок ']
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
    { id: 'astrid', w: ['astrid', 'астрід', 'астрид'], is: re(/astrid/i) }, { id: 'reveal', w: ['reveal', 'відкриваю мод', 'відкрити мод', 'відкриванн', 'открываю мод', 'открыть мод', 'well of souls', 'the well ', 'at well ', 'ревіл', 'ревил', 'колодяз', 'колодец', 'колодц'], is: re(/well-of-souls/i) },
    { id: 'bench', w: ['reforg', 'bench', 'varric', 'forgemark', 'форджмарк', 'мітк', 'метк', 'метит', 'верстак', 'переков', 'перекую', 'marks ', 'варрік', 'варрик', 'hide ', 'sanguine', 'auric', 'incurable'], is: c => c.type === 'forge' || /reforging|bench/i.test(c.id) },
    { id: 'bone', w: ['bone', 'abyss', 'desecrat', 'кістк', 'кость', 'кости', 'костей', 'абіс', 'абис', 'безодн', 'collarbone', 'jawbone', 'preserved', 'necromancy', 'rib ', 'ribcage', 'ріб ', 'рібк', 'рібу', 'ребр'], is: c => c.type === 'bone' || /necromancy/.test(c.id) },
    { id: 'catalyst', w: ['catalyst', 'каталіст', 'каталист', 'каталіз', 'катализ'], is: re(/catalyst/i) }, { id: 'perfectex', w: ['perfect ex', 'перфект ек', 'перфект эк', 'перфект'], is: re(/^perfect-exalted/i) },
    { id: 'essence', w: ['essence', 'есенц', 'ессенц', 'эссенц', 'эсенц'], is: c => c.type === 'essence' }, { id: 'exalt', w: ['exalt', 'екзальт', 'екзол', 'экзальт', 'экзол', 'екз ', 'экз ', 'ex '], is: re(/exalted$/i) },
    { id: 'transmute', w: ['transmut', 'трансмут'], is: re(/transmute/i) }, { id: 'augment', w: ['augment', 'аугмент', 'аугм'], is: re(/augment/i) }, { id: 'chaos', w: ['chaos', 'хаос'], is: re(/chaos/i) },
    { id: 'rune', w: ['rune', 'руна', 'руну', 'руни', 'руны', 'artificer', 'сокет', 'socket', 'гнізд', 'гнезд'], is: c => /rune|artificer|soul.?core/i.test(c.id) && c.type !== 'place' }, { id: 'omen', w: ['omen', 'омен'], is: c => c.type === 'omen' }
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
  /** One telling word of a name is enough: "why insulation", "what does crystallisation do". The plan's own materials come first. */
  const PLAIN = /^(greater|lesser|perfect|normal|essence|omen|orb|exalted|exaltation|chaos|divine|regal|preserved|gnawed|ancient|abyssal|catalyst|refined|annulment|sinistral|dextral|necromancy|crimson|scarlet|bloodvial|raw|the|and|with|item|life|mana|damage|speed|attack|body|mind|storm|light|command|battle|ruin|quality|flames|ice|electricity|seeking|infinite|opulence|well|souls)$/;
  function byWord(t, p) {
    const words = t.trim().split(' ').filter(w => w.length >= 6 && /^[a-z]+$/.test(w) && !PLAIN.test(w)); if (!words.length) return null;
    const hit = n => norm(n).trim().split(' ').some(x => x.length >= 6 && !PLAIN.test(x) && words.some(w => w === x || (w.length >= 8 && x.startsWith(w.slice(0, -1)))));
    for (const s of (p ? p.steps : [])) for (const c of s.components || []) if (c.type !== 'place' && hit(c.name || '')) return allNamed().find(r => r.id === c.id) || null;
    return allNamed().find(r => hit(r.name)) || null;
  }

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
    const rec = c && (allNamed().find(r => r.id === c.id) || null), eff = rec && rec.kind ? '' : effectOf(rec);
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
  const wide = f => (/Level of all (Spell|Attack|Melee|Projectile|Minion) Skills/.test(f.text[0]) ? 1 : 0); // "all Spell Skills" before one element
  function best(an, only) {
    const out = [], pf = an.profile, pool = an.pool, il = an.item.itemLevel || 100; if (!pf || !pool) return out;
    for (const side of ['Prefix', 'Suffix']) {
      const w = pf[side === 'Prefix' ? 'prefix' : 'suffix'] || {}, rows = [];
      for (const [cat, v] of Object.entries(w).filter(([c, x]) => x >= 55 && (!only || only.includes(c))).sort((a, b) => b[1] - a[1])) {
        const fam = pool.families.filter(f => f.side === side && f.category === cat && !(pf.reject && pf.reject(f))).map(f => ({ f, t: f.tiers.find(t => t.ilvl <= il) })).filter(x => x.t).sort((a, b) => (a.f.text.length - b.f.text.length) || wide(b.f) - wide(a.f) || b.t.ilvl - a.t.ilvl)[0];
        if (fam) { let k = 0; const r = fam.t.ranges || []; rows.push(fam.f.text.join(' / ').replace(/#/g, () => { const x = r[k++]; return x ? x[0] + (x[1] !== x[0] ? '–' + x[1] : '') : '#'; })); }
      }
      if (rows.length) out.push({ side, rows: rows.slice(0, 5) });
    }
    return out;
  }
  /** Two wishes in one question ("is attack speed better than crit?"): their order in the player's own build. */
  function order(an, cats) {
    const w = c => Math.max((an.profile.prefix || {})[c] || 0, (an.profile.suffix || {})[c] || 0), l = [...new Set(cats)].filter(c => !RES.includes(c) || cats.length < 4).sort((a, b) => w(b) - w(a)); if (l.length < 2) return null;
    return w(l[0]) === w(l[1]) ? { b: X('Що важливіше', 'What matters more'), t: l.slice(0, 3).map(L).join(X(' і ', ' and ')) + X(' для цього предмета рівноцінні.', ' are equal for this item.') } : { b: X('Що важливіше', 'What matters more'), t: l.slice(0, 3).map(L).join(' → ') + '.' };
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
  /** The whole item in one look: what makes the price, what goes, what is still missing. */
  function aboutItem(ctx) {
    const an = ctx.an, by = r => an.item.mods.filter(m => { const q = (an.quality || []).find(x => x.index === m.index); return q && !m.marker && !m.unrevealed && (q.locked ? 'KEEP' : q.rec) === r; }).map(m => modLine(an, m.index)), c = an.capacity || {};
    const keep = by('KEEP'), bad = by('REPLACE'), ask = by('CONDITIONAL'), need = ['Prefix', 'Suffix'].map(sd => { const l = ((an.target && an.target[sd]) || []).filter(t => t.category && (t.existing === null || t.existing === undefined) && t.kind !== 'open').map(t => L(t.category)); return l.length ? sd + ': ' + [...new Set(l)].join(', ') : ''; }).filter(Boolean);
    const free = (c.freePrefixes || 0) + (c.freeSuffixes || 0), inv = PCL.Profit && PCL.Profit.invest(an);
    return R('item', [inv && { b: X('Оцінка ', 'Grade ') + inv.grade + '. ' + inv.title, t: inv.action }, keep.length && { b: X('Залишити', 'Keep'), t: keep.join('; ') + '.' }, bad.length && { b: X('Замінити', 'Replace'), t: bad.join('; ') + '.' }, ask.length && { b: X('Вирішує ціна', 'The price decides'), t: ask.join('; ') + '.' },
      need.length && { b: X('Чого бракує', 'What is missing'), t: need.join('. ') + '.' }, an.item.rarity !== 'Unique' && c.max && { b: X('Вільних місць', 'Open slots'), t: free + X(' з ', ' of ') + c.max + (an.item.rarity === 'Magic' ? X(' (поки предмет Magic)', ' (while the item is Magic)') : '') + '.' }],
      { topic: ctx.last || null, chips: [X('Що далі?', 'What next?'), bad.length && X('Чому саме ці моди прибираємо?', 'Why do these mods go?'), X('Які моди тут найкращі?', 'What are the best mods here?'), X('Я не згоден', 'I disagree')].filter(Boolean) });
  }
  /** Every mod that goes, each with its own reason. */
  function aboutGone(ctx) {
    const an = ctx.an, l = (an.quality || []).filter(q => q.rec === 'REPLACE' && !q.locked && an.item.mods[q.index]); if (!l.length) return R('gone', [X('Зайвих модів тут немає: план нічого не прибирає.', 'There are no unwanted mods here: the plan removes nothing.')], { chips: [X('Що далі?', 'What next?')] });
    return R('gone', l.map(q => ({ b: '«' + modLine(an, q.index) + '»', t: (q.reasons || [])[0] || '' })), { actions: l.slice(0, 3).map(q => ({ id: 'label', mod: q.index, value: 'KEEP', label: X('Залишити ', 'Keep ') + modLine(an, q.index) })), chips: [X('Що далі?', 'What next?'), X('Я не згоден', 'I disagree')] });
  }
  /** The plan in short: every step in one line, the result and where to stop. */
  function aboutPlan(ctx, order) {
    const an = ctx.an, p = planOf(an), must = p.steps.filter(s => !s.optional).length, f = p.final || {};
    return R('plan', [{ b: X('Кроків у плані', 'Steps in the plan'), t: must + (p.steps.length > must ? X(', і ще за бажанням: ', ', and optional ones: ') + (p.steps.length - must) : '') + '.' }, order && { b: X('Чому такий порядок', 'Why this order'), t: X('спершу дешеве й гарантоване, потім випадкове. Перековка й руна йдуть останніми: після них моди вже не змінити.', 'first what is cheap and certain, then what is random. The reforge and the rune go last: after them the mods can no longer be changed.') }], { topic: ctx.last || null, list: p.steps.map((s, i) => (i + 1) + '. ' + describe(an, i).title + (s.optional ? X(' (за бажанням)', ' (optional)') : '')),
      after: { b: X('У підсумку', 'The result'), t: 'Rare ' + ((f.prefixes || 0) + (f.suffixes || 0)) + '/' + ((f.maxPrefixes || 3) + (f.maxSuffixes || 3)) + X('. Після кожного випадкового кроку вставляйте предмет знову: якщо випало не те, план стане іншим. Зупиняйтеся, коли головні моди на місці або наступний крок коштує більше, ніж може додати до ціни.', '. Paste the item again after every random step: if something else rolled, the plan will change. Stop when the main mods are in place or when the next step costs more than it can add to the price.') },
      chips: [X('Чому крок 1?', 'Why step 1?'), X('Чи окупиться?', 'Will it pay off?'), X('Є дешевший спосіб?', 'Is there a cheaper way?')] });
  }
  /** What can go wrong: only the steps that carry a risk, in the words of the plan itself. */
  function aboutRisk(ctx) {
    const an = ctx.an, p = planOf(an), rows = p.steps.map((s, i) => ({ s, i, d: describe(an, i) })).filter(x => !x.s.optional), hurt = rows.filter(x => (x.s.atRisk || []).length || ['replace', 'abyss_replace', 'essence_rare'].includes(x.s.kind) && !x.s.removes || ['high', 'dangerous'].includes(x.d.riskLevel)), luck = rows.filter(x => x.s.random && !hurt.includes(x));
    return R('risk', [hurt.length ? { b: X('Може зачепити хороші моди', 'May touch the good mods'), t: hurt.map(x => X('крок ', 'step ') + (x.i + 1)).join(', ') + '. ' + hurt[0].d.risk } : X('Хороші моди цей план не чіпає, тому зіпсувати предмет він не може.', 'This plan does not touch the good mods, so it cannot brick the item.'),
      luck.length && { b: X('Залежать від удачі', 'Depend on luck'), t: luck.map(x => X('крок ', 'step ') + (x.i + 1)).join(', ') + X('. Невдача тут займає місце слабким модом або коштує сфери.', '. A miss here fills a slot with a weak mod or costs the Orb.') },
      p.steps.some(s => s.kind === 'reforge' && !s.optional) && X('Перековка одна на предмет, а її результат закріплений назавжди. Перед нею варто перевірити ціну.', 'An item gets one reforge, and its result is locked for good. Check the price before it.')], { topic: ctx.last || null, chips: [X('Який шанс?', 'What is the chance?'), X('А якщо не випаде?', 'What if it misses?'), X('Чи окупиться?', 'Will it pay off?')] });
  }
  function aboutAlt(i, ctx, dear) {
    const an = ctx.an, s = planOf(an).steps[i], d = describe(an, i), list = (d.options || []).map(o => o.text).concat(d.alternatives || []).slice(0, 4);
    return R('alt', [{ b: (dear ? X('Найдорожчий у плані крок ', 'The dearest step of the plan, step ') : X('Крок ', 'Step ')) + (i + 1), t: d.title + '.' }, list.length ? { b: X('Чим можна замінити', 'What can replace it'), t: '' } : { b: X('Без цього кроку', 'Without this step'), t: without(an, i) }], { topic: { step: i }, list,
      after: { b: X('Дешевше', 'Cheaper'), t: X('увімкніть Safe Craft над планом: там лише кроки, які не чіпають хороші моди. А якщо вписати ціну предмета, план сам відкине сфери, які для нього задорогі.', 'switch to Safe Craft above the plan: it has only steps that do not touch the good mods. And if you type the price of the item, the plan drops the Orbs that are too dear for it.') }, chips: [X('Чому крок ' + (i + 1) + '?', 'Why step ' + (i + 1) + '?'), X('Чи окупиться?', 'Will it pay off?'), X('Я не згоден', 'I disagree')] });
  }
  function aboutWhere(i, comp, rec, ctx) {
    const an = ctx.an, name = (rec && rec.name) || (comp && comp.name) || '';
    return R('where', [{ b: name || X('Матеріали', 'Materials'), t: X('найпростіше купити в грі через Currency Exchange. Поточний курс є в «Курси валют».', 'the easiest way is to buy it in the game at the Currency Exchange. The current rate is under “Currency prices”.') }, i !== null && an && { b: X('Якщо не купувати', 'If you do not buy it'), t: without(an, i) }], { topic: i !== null ? { step: i } : null, actions: [{ id: 'tool', tool: 'prices', label: X('Відкрити курси', 'Open the rates') }], chips: [X('Є дешевший спосіб?', 'Is there a cheaper way?')] });
  }
  /** No plan at all: the reason the engine gives, never a guess. */
  function noPlan(ctx) {
    const an = ctx.an, why = (an.blocked || []).filter(b => !b.soft).concat((an.blocked || []).filter(b => b.soft)).map(b => b.text).filter(Boolean).slice(0, 2);
    return R('no_plan', [{ b: X('Плану немає', 'There is no plan'), t: why.join(' ') || X('на предметі вже немає кроків, які варто робити.', 'the item has no steps left that are worth doing.') }, X('Можна дізнатися його ціну на трейді або вставити інший предмет.', 'You can check its price on the trade or paste another item.')], { actions: [{ id: 'price', label: X('До ціни на трейді', 'Go to the trade price') }], chips: [X('Які моди тут найкращі?', 'What are the best mods here?'), X('Що крафтити сьогодні?', 'What should I craft today?')] });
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
  function whyNot(id, ctx, rec, inPlan) {
    const an = ctx.an, item = an && an.item, mods = item ? item.mods.filter(m => !m.fractured && !m.marker) : [], keep = item ? mods.filter(m => { const q = (an.quality || []).find(x => x.index === m.index); return q && (q.locked || q.rec === 'KEEP'); }) : [], n = mods.length, k = keep.length;
    const c = (item && an.capacity) || {}, free = (c.freePrefixes || 0) + (c.freeSuffixes || 0), rare = item && item.rarity === 'Rare', risk = n ? Math.round(k / n * 100) : 0;
    const danger = rare && k ? X(' Модів на предметі: ' + n + ', берегти варто: ' + k + '. Ризик втратити хороший ≈ ' + risk + '%.', ' Mods on the item: ' + n + ', worth keeping: ' + k + '. The risk of losing a good one is ≈ ' + risk + '%.') : '';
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
      omen: X('Omen — це предмет, який змінює наступну сферу, поки лежить в інвентарі: наприклад, змушує її додати два моди або працювати лише на одному боці. Після цього він зникає.', 'An Omen is an item that changes your next Orb while it lies in the inventory: for example, makes it add two mods or work on one side only. Then it is used up.'),
      reveal: X('У Well of Souls відкривають мод, який додала кістка: гра показує три варіанти, ви берете один.', 'At the Well of Souls you reveal the mod a bone has added: the game shows three options and you take one.'),
      bench: item && item.reforged ? X('Цей предмет уже перековували, а перековка одна на предмет.', 'This item has already been reforged, and an item gets only one reforge.') : X('На верстаку Варріка ви самі вибираєте моди на заміну, і всі вони перековуються разом, але лише один раз. Матеріал для броні окупається, якщо предмет коштує приблизно вдвічі дорожче за нього, для зброї й біжутерії — утричі.', 'On Varric\'s bench you choose the mods to replace, and all of them are reforged together, but only once. For armour the material pays off when the item is worth about twice its price, for weapons and jewellery about three times.'),
      astrid: X('Astrid\'s Creativity дозволяє другий крафтовий мод, але коштує понад дивайн. План бере її лише для дорогої зброї.', 'Astrid\'s Creativity allows a second crafted mod but costs more than a Divine. The plan takes it only for an expensive weapon.'),
      catalyst: item && !/^(Rings|Amulets)$/.test(item.itemClass) ? X('Каталісти працюють лише на біжутерії.', 'Catalysts work only on jewellery.') : X('Каталісти підсилюють моди свого типу. Разом з Omen of Catalysing Exaltation вони піднімають шанс потрібного мода, але Omen витрачає всю якість.', 'Catalysts strengthen mods of their type. With an Omen of Catalysing Exaltation they raise the chance of the wanted mod, but the Omen spends all the quality.'),
      recomb: X('Рекомбінатор застосунок не рахує: перевірених правил і шансів для нього немає, а вигадувати я не буду.', 'The app does not calculate the Recombinator: there are no verified rules or chances for it, and I will not make them up.'),
      rune: X('Руну вставляють останньою, коли моди вже остаточні. Дістати її назад не можна, лише замінити іншою.', 'A rune goes in last, when the mods are final. It cannot be taken out, only replaced with another one.'),
      whittling: X('Omen of Whittling змушує Chaos Orb прибрати мод з найнижчим рівнем. Це точно, але дорого, тому план радить його лише для предметів від 15 Divine.', 'An Omen of Whittling makes the Chaos Orb remove the mod with the lowest level. It is precise but dear, so the plan suggests it only for items worth 15 Divine or more.')
    };
    const eff = effectOf(rec), text = T[id] || eff || ''; if (!text) return null;
    return R('material', [{ b: rec ? rec.name : null, t: text }, an && planOf(an) && !inPlan && X('У плані для цього предмета його зараз немає.', 'The plan for this item does not use it right now.')], { topic: { material: id }, chips: [X('Що далі?', 'What next?'), X('Я не згоден', 'I disagree')] });
  }

  // ------------------------------------------------------------------ words of the game and of the app
  const TERM = [
    { id: 'affix', w: ['prefix', 'suffix', 'префікс', 'префикс', 'суфікс', 'суффикс', 'афікс', 'аффикс', 'affix'], a: () => X('Рідкісний предмет вміщує щонайбільше три Prefix і три Suffix. Кожен мод завжди стоїть на своєму боці: наприклад, життя і захист — це Prefix, а опори — Suffix. Тому опір не може зайняти місце життя, і план рахує вільні місця на кожному боці окремо.', 'A Rare item holds up to three Prefixes and three Suffixes. Every mod always has its own side: life and defence, for example, are Prefixes, resistances are Suffixes. So a resistance cannot take the place of life, and the plan counts the open slots on each side separately.') },
    { id: 'tier', w: ['tier', 'тір', 'тиер', 'тир ', 'тири ', 'тиры ', 'тиру', 't1 ', 't2 ', 't3 ', 't4 ', 't5 ', 'т1 ', 'т2 ', 'т3 '], a: () => X('Тир показує силу мода: T1 — найкращий, далі слабші. Поруч у застосунку стоїть «max T…»: це найкращий тир, який узагалі може випасти на предметі такого рівня.', 'A tier shows how strong a mod is: T1 is the best and higher numbers are weaker. Next to it the app shows “max T…”: the best tier that can roll at this item level at all.') },
    { id: 'ilvl', w: ['item level', 'ilvl', 'i level', 'айтем лев', 'айтем лвл', 'рівень предмет', 'рівень айтем', 'уровень предмет', 'уровень айтем'], a: c => X('Item Level визначає, які тири взагалі можуть випасти: на низькому рівні верхніх тирів немає, скільки сфер не витрачай. Для дорогого крафту зазвичай беруть базу 81–82.', 'Item Level decides which tiers can roll at all: on a low one the top tiers do not exist, however many Orbs you spend. For an expensive craft players usually take a base of 81–82.') + (c.an && c.an.item.itemLevel ? X(' У вашого предмета ', ' Your item has ') + c.an.item.itemLevel + '.' : '') },
    { id: 'verdict', w: ['keep', 'replace', 'conditional', 'neutral', 'locked'], a: () => X('KEEP — мод варто залишити. REPLACE — він займає місце кращого. CONDITIONAL — вирішує ціна на трейді. NEUTRAL — не заважає. LOCKED — чіпати не можна. Рішення можна змінити у списку праворуч від мода: план одразу перерахується.', 'KEEP: the mod is worth keeping. REPLACE: it takes the place of a better one. CONDITIONAL: the trade price decides. NEUTRAL: it does no harm. LOCKED: it must not be touched. You can change the decision in the list to the right of the mod, and the plan is recalculated at once.') },
    { id: 'strategy', w: ['optimal', 'safe craft', 'safe ', 'high invest', 'оптимал', 'стратег', 'сейф'], a: () => X('Optimal Craft — найкраще співвідношення шансу, ризику й ціни, його радимо зазвичай. Safe Craft — тільки кроки, які не чіпають хороші моди. High Investment — дорогі сфери й Omen заради сильнішого результату, для справді цінного предмета.', 'Optimal Craft is the best balance of chance, risk and price, the usual advice. Safe Craft uses only steps that do not touch the good mods. High Investment takes dear Orbs and Omens for a stronger result, for a truly valuable item.') },
    { id: 'crafted', w: ['crafted', 'крафтов', 'крафтед'], a: () => X('Crafted — це мод, який додала Essence або подібний засіб. На предметі може бути лише один такий мод, тому план вирішує, на що витратити це місце. Другий дозволяє тільки Astrid\'s Creativity.', 'A crafted mod is one added by an Essence or a similar item. An item can hold only one, so the plan decides what to spend that place on. Only Astrid\'s Creativity allows a second one.') },
    { id: 'fractured', w: ['fractured', 'фрактуред', 'зафіксован', 'закріплен', 'закреплен'], a: () => X('Fractured — мод, закріплений назавжди: його не можна ні прибрати, ні змінити. Таким стає результат перековки на верстаку Варріка або мод після Fracturing Orb. Після цього новий Forgemark поставити вже не можна.', 'A Fractured mod is locked for good: it can be neither removed nor changed. The result of the reforge on Varric\'s bench is one, and so is a mod after a Fracturing Orb. After that no new Forgemark can be placed.') },
    { id: 'desecrated', w: ['desecrated', 'unrevealed', 'десекрейт', 'осквернен', 'оскверн', 'невідкрит', 'неоткрыт'], a: () => X('Desecrated — мод, який додала кістка Abyss. Спершу він невідкритий (Unrevealed): у Well of Souls гра покаже три варіанти, і ви оберете один. Такий мод може бути лише один.', 'A Desecrated mod is one added by an Abyss bone. At first it is Unrevealed: at the Well of Souls the game shows three options and you choose one. An item can hold only one.') },
    { id: 'corrupted', w: ['corrupted', 'корапт', 'корраптед', 'оскверненн', 'зіпсован'], a: () => X('Corrupted — предмет після Vaal Orb або подібного. Крафтити його далі вже не можна, лише носити або продати.', 'A Corrupted item is one after a Vaal Orb or the like. It can no longer be crafted, only worn or sold.') },
    { id: 'grade', w: ['grade', 'оцінка a', 'оцінка b', 'оцінка c', 'оцінка d', 'оценка a', 'оценка b', 'оценка c', 'оценка d'], a: () => X('Літера показує, чи варто вкладати валюту саме в цю заготовку. A і B — крафтіть за планом. C — тільки дешеві кроки. D — краще взяти іншу базу або продати як є.', 'The letter shows whether this very item is worth your currency. A and B: craft by the plan. C: only cheap steps. D: better take another base or sell it as it is.') },
    { id: 'implicit', w: ['implicit', 'імпліс', 'имплис', 'імпліц', 'имплиц'], a: () => X('Implicit — властивість самої бази. Вона не займає місце серед шести модів, і звичайні сфери її не змінюють.', 'An implicit is a property of the base itself. It does not take one of the six slots, and ordinary Orbs do not change it.') },
    { id: 'rarity', w: ['magic ', 'rare ', 'normal ', 'біла база', 'белая база', 'white base', 'магічн', 'магическ', 'рідкісн'], a: () => X('Normal — біла база без модів. Magic — до двох модів. Rare — до шести. Крафт зазвичай іде саме так: біла база, вдалий Magic-мод, потім Rare і заповнення місць.', 'Normal is a white base without mods. Magic holds up to two mods. Rare holds up to six. A craft usually goes this way: a white base, a good Magic mod, then Rare and filling the slots.') },
    { id: 'quality', w: ['quality', 'якість', 'якост', 'качеств'], a: () => X('Якість підсилює захист або урон самої бази, зазвичай до 20%. На каблучках і амулетах її дають каталісти, і вона підсилює моди свого типу.', 'Quality raises the defence or damage of the base itself, usually up to 20%. On rings and amulets it comes from Catalysts and strengthens mods of their type.') },
    { id: 'pool', w: ['mod pool', 'пул мод', 'пул ', 'приблизн', 'spawn weight', 'weights', 'ваги мод', 'веса мод', 'вага мод'], a: () => X('Пул — це всі моди, які можуть випасти на такому предметі. Вага показує, як часто мод випадає порівняно з іншими. Розробники гри ваги не публікують, тому застосунок бере виміряні спільнотою і пише «≈».', 'The pool is every mod that can roll on such an item. A weight shows how often a mod rolls compared with the others. The game developers do not publish weights, so the app uses those measured by the community and writes “≈”.') }
  ];
  TERM.unshift({ id: 'sides', w: ['sinistral', 'dextral', 'сіністр', 'синистр', 'декстр'], a: () => X('Sinistral означає лівий бік, тобто Prefix. Dextral — правий, тобто Suffix. Omen з таким словом змушує наступну дію працювати лише на своєму боці.', 'Sinistral means the left side, that is Prefix. Dextral means the right side, Suffix. An Omen with such a word makes the next action work only on its side.') },
    { id: 'orbgrade', w: ['greater і perfect', 'greater и perfect', 'greater and perfect', 'normal and greater', 'greater orb', 'perfect orb', 'greater mean', 'perfect mean', 'між грейтер', 'между грейтер', 'грейтер і', 'грейтер и', 'перфект і', 'перфект сфер'], a: () => X('Greater і Perfect — сильніші версії тієї самої сфери. Вони не дають випасти слабким тирам: Greater відсікає найслабші, Perfect ще більше. Самого мода вони не гарантують, а Perfect коштує набагато дорожче.', 'Greater and Perfect are stronger versions of the same Orb. They keep weak tiers from rolling: Greater cuts off the weakest, Perfect cuts off more. They do not guarantee the mod itself, and a Perfect one costs far more.') });
  // "how do I raise the quality" is answered by the same words
  const asksHow = (t, x) => ['quality', 'ilvl'].includes(x.id) && has(t, ['як ', 'как ', 'how ']);
  const ASK_TERM = ['що таке', 'що значит', 'що означа', 'що це за', 'шо таке', 'шо значит', 'что такое', 'что значит', 'что означает', 'что за ', 'чим відрізня', 'чем отлича', 'чем ', 'різниц', 'разниц', 'what is', 'whats a', 'whats the difference', 'what are', 'what does', 'meaning', 'mean ', 'means ', 'difference', 'define', 'explain what'];

  // ------------------------------------------------------------------ help with the app
  const HELP = [
    { id: 'price_source', w: ['звідки цін', 'откуда цен', 'звідки берут', 'prices come', 'price come', 'source of the price', 'where do you get the price', 'poe ninja', 'poeninja', 'ніндз'], a: () => X('Курси сфер, Omen і матеріалів беруться з poe.ninja для вибраної ліги. Ціну самого предмета показує офіційний трейд, але тільки коли ви натиснете кнопку.', 'The rates of Orbs, Omens and materials come from poe.ninja for the chosen league. The price of the item itself comes from the official trade, but only when you press the button.') },
    { id: 'chance_source', w: ['звідки шанс', 'откуда шанс', 'як рахуєш', 'як рахуєт', 'как счита', 'where do the chances', 'where do the odds', 'how do you calculate', 'how are the odds', 'how is the chance', 'наскільки точн', 'насколько точн', 'how accurate'], a: () => X('Шанс рахується за списком модів, які можуть випасти на вашій базі, і вагами, які виміряла спільнота. Це оцінка, тому поруч стоїть «≈». Розробники гри точних чисел не публікують.', 'The chance is counted from the mods that can roll on your base and from weights measured by the community. It is an estimate, hence the “≈”. The game developers do not publish exact numbers.') },
    { id: 'hotkey_broken', w: ['хоткей не', 'клавіша не', 'клавиша не', 'кнопка не', 'не копіює', 'не копирует', 'нічого не відбува', 'ничего не происх', 'hotkey does', 'hotkey doesn', 'hotkey not', 'hotkey isn', 'key does not work', 'key doesnt work', 'nothing happens', 'copied nothing'], a: c => X('Перевірте три речі: курсор стоїть на предметі, вікно гри активне, клавіша не зайнята іншою програмою. Стан клавіші видно в налаштуваннях. Якщо гру запущено від імені адміністратора, Windows блокує натискання: запустіть її звичайно.', 'Check three things: the cursor is on an item, the game window is active, and no other program uses the key. Settings show the state of the key. If the game runs as administrator, Windows blocks the key press: start the game normally.') + X(' Завжди можна натиснути Ctrl+C у грі й Ctrl+V тут.', ' You can always press Ctrl+C in the game and Ctrl+V here.') },
    { id: 'build', w: ['поменять билд', 'вибрати білд', 'выбрать билд', 'змінити білд', 'зміню білд', 'мій білд', 'мой билд', 'білд', 'билд', 'my build', 'the build', 'set build', 'призначення', 'назначение'], a: () => X('Білд і призначення вибираються під предметом, у двох списках: «Призначення предмета» і «Білд». Після вибору цілі й план перераховуються.', 'The build and the purpose are chosen under the item, in two lists: “Item purpose” and “Build”. After that the goals and the plan are recalculated.') },
    { id: 'six', w: ['до 6 ', '6 мод', '6 6 ', 'шість мод', 'шести мод', 'шесть мод', 'all six', 'six mods', '6 mods', 'to 6 '], a: () => X('Не обовʼязково. Заповнені слоти зазвичай дорожчі, тому план іде до шести. Поставте під предметом галочку «Зупинятися на цілях білда», і він зупиниться на головних модах.', 'Not necessarily. Filled slots usually sell for more, so the plan goes to six. Tick “Stop at the build goals” under the item and it stops at the main mods.') },
    { id: 'plan_changed', w: ['план змін', 'план помін', 'план інш', 'план измен', 'план помен', 'план друг', 'plan chang', 'the plan change', 'plan is different', 'plan different', 'different plan', 'new plan'], a: () => X('План рахується наново щоразу, коли змінюється предмет, його ціна, білд або курси. Якщо випав інший мод, ніж чекали, далі потрібні інші кроки.', 'The plan is counted again every time the item, its price, the build or the rates change. If another mod rolled than expected, different steps are needed.') },
    { id: 'sure', w: ['впевнен', 'уверен', 'are you sure', 'you sure', 'точно ', 'can i trust', 'довіря', 'доверя'], a: () => X('Це розрахунок, а не гарантія. Правила сфер узято з даних гри, а шанси — оцінка спільноти, тому випадковий крок може не вдатися. Перед дорогою сферою перевірте ціну предмета й спитайте мене про шанс.', 'It is a calculation, not a guarantee. The rules of the Orbs come from the game data, and the chances are a community estimate, so a random step can miss. Before a dear Orb check the price of the item and ask me about the chance.') },
    { id: 'privacy', w: ['мої дані', 'мои данные', 'дані кудись', 'my data', 'send data', 'send my', 'my account', 'мій акаунт', 'мой аккаунт', 'акаунт', 'аккаунт', 'privacy', 'приватн', 'password', 'пароль', 'стежи', 'следи', 'spy'], a: () => X('Застосунок не просить входу й не бачить вашого акаунта. У мережу йдуть лише запити курсів, оновлень і пошук на трейді, коли ви самі натиснули кнопку. Наша розмова лишається на компʼютері.', 'The app asks for no login and cannot see your account. Only requests for rates and updates go to the network, and a trade search when you press the button yourself. Our conversation stays on your computer.') },
    { id: 'offline', w: ['офлайн', 'оффлайн', 'offline', 'без інтернет', 'без интернет', 'without internet', 'no internet'], a: () => X('План, шанси та я працюємо без інтернету. Мережа потрібна для курсів валют, ціни на трейді й оновлень.', 'The plan, the chances and this assistant work offline. The internet is needed for currency rates, trade prices and updates.') },
    { id: 'snow', w: ['сніг', 'снег', 'snow', 'гірлянд', 'гирлянд', 'новорічн', 'новогодн', 'christmas', 'winter'], a: () => X('Зимове оформлення вмикається і вимикається в налаштуваннях: шестерня вгорі праворуч.', 'The winter look is switched on and off in Settings: the gear at the top right.') },
    { id: 'theme', w: ['тема ', 'тему ', 'колір', 'кольор', 'цвет', 'старий інтерф', 'старый интерф', 'класичн', 'классич', 'theme', 'colour', 'color', 'old interface', 'classic', 'dark mode'], a: () => X('Кольори та класичний інтерфейс вибираються в налаштуваннях: шестерня вгорі праворуч.', 'Colours and the classic interface are chosen in Settings: the gear at the top right.') },
    { id: 'bug', w: ['баг ', 'багу', 'bug ', 'вилітає', 'вылетает', 'зависа', 'завис', 'crash', 'freez', 'не запуска', 'не відкрива', 'не открыва', 'wont start', 'does not start', 'not working', 'не працює застосун', 'не работает прилож'], a: () => X('Шкода, що так сталося. Напишіть одним повідомленням, що ви робили і що побачили, і я підготую звіт автору. Часто допомагає закрити вікно й відкрити програму знову: дані збережуться.', 'Sorry about that. Write in one message what you did and what you saw, and I will prepare a report for the author. Closing the window and starting the program again often helps: your data is kept.'), ask: true },
    { id: 'uninstall', w: ['видалити програм', 'видалити застос', 'видалит', 'удалить прог', 'удалить прил', 'uninstall', 'delete the app', 'remove the app', 'delete the program'], a: () => X('Встановлену програму видаляють у параметрах Windows, у списку програм. Портативну достатньо стерти.', 'The installed program is removed in Windows settings, in the list of apps. The portable one can simply be deleted.') },
    { id: 'platform', w: ['на mac', 'mac ', 'macos', 'linux', 'лінукс', 'линукс', 'на мак', 'steam deck', 'стім дек', 'android', 'iphone', 'телефон', 'phone', 'консол', 'console', 'playstation', 'xbox'], a: () => X('Програма зроблена для Windows 10 і 11. Для інших систем окремої версії поки немає.', 'The program is made for Windows 10 and 11. There is no separate version for other systems yet.') },
    { id: 'author', w: ['тікток', 'тіктоц', 'тикток', 'tiktok', 'github', 'гітхаб', 'гитхаб', 'хто автор', 'кто автор', 'хто зробив', 'кто сделал', 'who made', 'who is the author', 'where can i follow'], a: () => X('Застосунок живе на GitHub: 2klight/POE2-Crafting-Lab. Відео є в TikTok: @poe2craftinglab.', 'The app lives on GitHub: 2klight/POE2-Crafting-Lab. Videos are on TikTok: @poe2craftinglab.') },
    { id: 'price_missing', w: ['ціна не ', 'ціни не ', 'цена не ', 'цены не ', 'price does not', 'price doesnt', 'price isnt', 'shows no price', 'ціна невідом', 'немає цін', 'нема цін', 'нет цен', 'цена неизвест', 'не знаходить', 'не находит', 'price unavailable', 'no price', 'cant find', 'does not find', 'doesnt find'], a: () => X('Якщо ціни немає, схожих лотів замало або трейд тимчасово обмежив запити. Застосунок сам послаблює пошук. Спробуйте за хвилину або впишіть свою ціну в картці ціни: план урахує її.', 'If there is no price, there are too few similar listings or the trade site is limiting requests for a while. The app loosens the search by itself. Try again in a minute or type your own price on the price card: the plan will use it.') },
    { id: 'paste', w: ['вставит', 'вставля', 'скопіюв', 'скопиров', 'копіюват', 'копироват', 'як додати предм', 'как добавить предм', 'paste', 'copy item', 'add an item', 'import item'], a: c => (c.hotkey ? X('Наведіть на предмет у грі й натисніть ' + c.hotkey + '. ', 'Point at the item in the game and press ' + c.hotkey + '. ') : '') + X('Або Ctrl+C у грі, а потім Ctrl+V будь-де в цьому вікні.', c.hotkey ? 'Or press Ctrl+C in the game and then Ctrl+V anywhere in this window.' : 'Press Ctrl+C in the game and then Ctrl+V anywhere in this window.') },
    { id: 'hotkey', w: ['гаряч', 'горяч', 'клавіш', 'клавиш', 'кнопк', 'hotkey', 'shortcut', 'alt+g', 'alt g'], a: c => X('Клавішу можна змінити в налаштуваннях: шестерня вгорі праворуч.', 'You can change the key in Settings: the gear at the top right.') + (c.hotkey ? X(' Зараз це ', ' It is now ') + c.hotkey + '.' : '') },
    { id: 'overlay', w: ['оверле', 'поверх гри', 'поверх игры', 'overlay', 'on top of the game'], a: () => X('Міні-вікно з наступним кроком вмикається в налаштуваннях або кнопкою з оком угорі. Воно зʼявляється поверх гри після кожного предмета.', 'The small window with the next step is switched on in Settings or with the eye button at the top. It appears on top of the game after every item.') },
    { id: 'update', w: ['оновит', 'оновлен', 'обновит', 'обновлен', 'update', 'new version'], a: () => X('Коли виходить нова версія, угорі зʼявляється кнопка «Оновити». Дані й налаштування зберігаються. Портативну версію треба завантажити з GitHub вручну.', 'When a new version is out, an “Update” button appears at the top. Your data and settings are kept. The portable version has to be downloaded from GitHub by hand.') },
    { id: 'smartscreen', w: ['smartscreen', 'вірус', 'вирус', 'virus', 'антивір', 'антивир', 'захистила', 'защитила', 'protected your', 'підпис', 'подпис', 'signed'], a: () => X('Програма поки не має платного цифрового підпису, тому Windows може показати попередження. Натисніть «Докладніше» і «Виконати». Завантажуйте її лише зі сторінки GitHub автора.', 'The program has no paid digital signature yet, so Windows may show a warning. Press “More info” and “Run anyway”. Download it only from the author\'s GitHub page.') },
    { id: 'safe', w: ['бан ', 'бану', 'забан', 'заборон', 'запрещ', 'дозволен', 'разрешен', 'ban ', 'banned', 'allowed', 'tos ', 'cheat', 'чит ', 'is this official', 'app official', 'official app', 'офіційний застос', 'офіційна прог', 'официальное прил', 'официальная прог'], a: () => X('Застосунок не читає памʼять гри й нічого в неї не вбудовує. Він бере лише текст предмета з буфера обміну, коли ви самі натиснули клавішу. Це неофіційна фанатська програма, тож говорити від імені розробників гри я не можу.', 'The app does not read the game\'s memory or inject anything into it. It only takes the item text from the clipboard when you press the key yourself. It is an unofficial fan tool, so I cannot speak for the game\'s developers.') },
    { id: 'free', w: ['безкоштовн', 'бесплатн', 'is it free', 'for free', 'free app', 'free to use', 'підписк', 'подписк', 'subscription'], a: () => X('Застосунок безкоштовний, без підписок. Я теж працюю на вашому компʼютері й нікуди не надсилаю ваші запитання.', 'The app is free, with no subscription. I also run on your computer and do not send your questions anywhere.') },
    { id: 'ai', w: ['ти бот', 'ти штучн', 'ты бот', 'ии ', 'ші ', 'штучний інтел', 'искусственн', 'нейромереж', 'нейросет', 'хто ти', 'кто ты', 'who are you', 'are you ai', 'are you an ai', 'are you a bot', 'chatgpt', 'gpt '], a: () => X('Я вбудований помічник, а не нейромережа. Я беру пояснення з розрахунків застосунку для вашого предмета, тому не вигадую модів і шансів. Якщо чогось не знаю, так і скажу.', 'I am a built-in assistant, not a neural network. I take the explanations from what the app has calculated for your item, so I do not make up mods or chances. If I do not know something, I say so.') },
    { id: 'language', w: ['мову', 'мова', 'язык', 'language', 'translate'], a: () => X('Мова перемикається вгорі: українська або англійська. Назви предметів і модів лишаються англійськими, як у грі.', 'The language switch is at the top: Ukrainian or English. Item and mod names stay in English, as in the game.') },
    { id: 'today', w: ['що крафтит', 'что крафтит', 'на чому заробит', 'на чем заработ', 'what to craft', 'what should i craft', 'make money', 'make currency'], a: () => X('Відкрийте «Що крафтити сьогодні» в меню: там рейтинг крафтів за поточними цінами, з базою, яку купити, і межею ціни для неї.', 'Open “What to craft today” in the menu: it ranks crafts by current prices and shows which base to buy and the most to pay for it.'), act: () => ({ id: 'tool', tool: 'today', label: X('Відкрити рейтинг', 'Open the ranking') }) },
    { id: 'guides', w: ['гайд', 'guide', 'tutorial', 'навчан', 'обучен'], a: () => X('Перевірені гайди з короткими переказами є в меню «Найкращі гайди».', 'Checked guides with short summaries are in the menu, under “Best Guides”.'), act: () => ({ id: 'tool', tool: 'guides', label: X('Відкрити гайди', 'Open the guides') }) },
    { id: 'contact', w: ['підтримк', 'поддержк', 'автор', 'звязат', 'связат', 'написати вам', 'написать вам', 'звʼяз', 'support', 'contact', 'developer', 'розробник', 'разработчик', 'feedback', 'відгук', 'отзыв', 'пропозиц', 'запропон', 'предложить', 'ідея', 'ідею', 'идея', 'идею', 'have an idea', 'an idea', 'есть предложен', 'suggestion', 'i suggest'], a: () => X('Напишіть тут, що не так або чого бракує, і я підготую повідомлення автору.', 'Write here what is wrong or missing and I will prepare a message to the author.'), act: () => ({ id: 'feedback', label: X('Написати автору', 'Write to the author') }) }
  ];

  function unknown(ctx) {
    return R('unknown', [X('Не впевнений, що правильно зрозумів, а вигадувати не хочу. Запитайте про крок («чому крок 2?»), про мод («чому прибираємо ману?») або про сферу («чому не Chaos?»). Або передайте запитання автору.', 'I am not sure I understood, and I do not want to make something up. Ask about a step (“why step 2?”), a mod (“why replace the mana?”) or an Orb (“why not Chaos?”). Or pass the question to the author.')],
      { actions: [{ id: 'feedback', label: X('Передати автору', 'Pass it to the author'), keep: true }], chips: ctx.an ? (planOf(ctx.an) && planOf(ctx.an).steps.length ? [X('Чому крок ', 'Why step ') + ((ctx.step || 0) + 1) + '?', X('Покажи план', 'Show the plan'), X('Що не так з предметом?', 'What is wrong with this item?'), X('Який ризик?', 'What is the risk?')] : [X('Що не так з предметом?', 'What is wrong with this item?'), X('Які моди тут найкращі?', 'What are the best mods here?')]) : [X('Як вставити предмет?', 'How do I paste an item?'), X('Що крафтити сьогодні?', 'What should I craft today?')] });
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

  // ------------------------------------------------------------------ typing mistakes: one more look when nothing was recognised
  const near = (a, b, max) => { // edit distance with a swap of neighbours, stopped early
    if (Math.abs(a.length - b.length) > max) return false; let p2 = null, p = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) { const c = [i]; for (let j = 1; j <= b.length; j++) { c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) c[j] = Math.min(c[j], p2[j - 2] + 1); } p2 = p; p = c; }
    return p[b.length] <= max;
  };
  let VOCAB = null;
  function repair(t) {
    if (!VOCAB) { const all = [].concat(...Object.values(INTENT), ...Object.values(CATEGORY), ...Object.values(CLASS), ...MATERIAL.map(m => m.w), ...TERM.map(x => x.w), ...HELP.map(h => h.w)); VOCAB = [...new Set(all.map(s => s.trim()).filter(s => s.length >= 5 && !s.includes(' ')))]; }
    let hit = false; const out = t.trim().split(' ').map(w => { if (w.length < 5 || /^(робит|робот|працю|работ|making|пишу|скільк|скольк|стільк|тільки|только|потім|потом|буде|будет|можна|можно|weather|about|there|their|which|these|would|could)/.test(w) || VOCAB.some(v => w.startsWith(v))) return w; const max = w.length >= 9 ? 2 : 1;
      const v = VOCAB.filter(v => v[0] === w[0] && [0, 1, -1].some(d => near(w.slice(0, v.length + d), v, v.length >= 8 ? max : 1))).sort((a, b) => b.length - a.length)[0]; if (v) hit = true; return v || w; });
    return hit ? out.join(' ') : null;
  }
  function reply(text, ctx) {
    const r = answer(text, ctx); if (r.intent !== 'unknown' && !r.vague) return r; // vague: "why …" with nothing else recognised
    const fixed = repair(norm(text)); if (!fixed) return r; const again = answer(fixed, ctx); return again.intent === 'unknown' ? r : Object.assign(again, { fixed });
  }

  /** ctx.last — the topic of the previous answer, so that "and the chance?" keeps talking about the same step. */
  function answer(text, ctx) {
    ctx = ctx || {}; const t = norm(text); if (t.trim() === '') return hello(ctx);
    const an = ctx.an && ctx.an.item ? ctx.an : null, p = an && planOf(an), n = p ? p.steps.length : 0, last = ctx.last || {};
    const is = k => has(t, INTENT[k]), num = stepIn(t, n), cur = num !== null ? num : last.step !== undefined && last.step !== null && last.step < n ? last.step : Math.min(ctx.step || 0, Math.max(0, n - 1));
    const rec = named(t) || byWord(t, p), kindOf = r => (Data.ESSENCES.includes(r) ? 'essence' : Data.BONES.includes(r) ? 'bone' : Data.FORGE_MATERIALS.includes(r) ? 'forge' : Data.OMENS.includes(r) || Data.ABYSS_OMENS.includes(r) ? 'omen' : 'currency'), belongs = m => m.is(Object.assign({}, rec, { type: kindOf(rec) })), mat = MATERIAL.find(m => rec ? belongs(m) && has(t, m.w) : has(t, m.w)) || (rec ? MATERIAL.find(belongs) : null), found = modsIn(t, an), mods = found.mods, cats = found.cats, chaosRes = cats.includes('res_chaos') && mat && mat.id === 'chaos';
    const bent = has(t, ['reforg', 'переков', 'перекую']) && p && p.steps.some(s => s.kind === 'reforge') && !has(t, ['mark', 'мітк', 'метк']); // the reforge itself, not the marks before it
    const material = () => { if (!mat && !rec || chaosRes) return null;
      const at = p ? [cur].concat(p.steps.map((_, k) => k)).find(k => !(bent && p.steps[k].kind === 'forgemark') && (p.steps[k].components || []).some(c => (rec ? c.id === rec.id || c.name === rec.name : false) || (!rec && mat && mat.is(c)))) : undefined;
      if (at !== undefined && p) return aboutStep(at, ctx, { skip: is('skip'), orb: has(t, ['perfect', 'greater', 'normal', 'перфект', 'грейтер', 'гретер', 'звичайн', 'обычн']), comp: p.steps[at].components.find(c => (rec ? c.id === rec.id || c.name === rec.name : mat.is(c))) });
      return whyNot(mat ? mat.id : null, ctx, rec); };
    const subject = () => (num !== null ? aboutStep(num, ctx) : mods.length ? aboutMod(mods[0], ctx) : material()) || null;

    const asksTerm = has(t, ASK_TERM), term = num === null && TERM.find(x => has(t, x.w));
    // "what is a prefix", "what does T1 mean": the word itself; "why is this T6 mod replaced" stays a question about the mod
    if (term && (asksTerm || t.trim().split(' ').length <= 2 && !is('why') || asksHow(t, term)) && !is('chance') && !(rec && !['rarity', 'quality'].includes(term.id))) return R('term', [term.a(ctx)], { topic: ctx.last || null, chips: an && n ? [X('Чому крок ' + (cur + 1) + '?', 'Why step ' + (cur + 1) + '?'), X('Які моди тут найкращі?', 'What are the best mods here?')] : [] });
    const bug = HELP.find(h => h.id === 'bug'), iff = has(t, ['якщо', 'если', 'if ', 'what if']);
    if (has(t, bug.w)) return R('help', [bug.a(ctx)], { topic: { help: 'bug' }, ask: 'feedback' });
    if (is('disagree') && !(iff && is('miss')) && !(is('item') && !has(t, ['не згод', 'не соглас', 'disagree']))) return disagree(ctx, subject() || (n ? (last.mod !== undefined && an.item.mods[last.mod] ? aboutMod(an.item.mods[last.mod], ctx) : aboutStep(cur, ctx)) : null));
    const cls = Object.keys(CLASS).find(k => has(t, CLASS[k]));
    const help = HELP.find(h => has(t, h.w)), words = t.trim().split(' ').length;
    // "what is an omen" with no other subject: the word itself, not the step that uses one
    if (mat && !rec && words <= 5 && num === null && has(t, ['що таке', 'шо таке', 'что такое', 'what is a', 'what is an', 'what are ', 'whats a ', 'whats an ']) && !has(t, ['what is the', 'what are we', 'what are the odds'])) { const g = whyNot(mat.id, ctx, null, true); if (g) return g; }
    // a question that names a step, a mod or an Orb is about the craft; help comes before the vague ones
    if (help && num === null && !mods.length && !(mat && !['ai', 'contact', 'price_source', 'price_missing', 'chance_source', 'hotkey_broken', 'offline', 'author', 'plan_changed', 'sure', 'privacy', 'six'].includes(help.id)) && !(help.id === 'today' && an && has(t, ['цьому', 'цього', 'этом', 'этого', 'this item', 'on this', 'on it']))) { const a = R('help', [help.a(ctx)], { topic: { help: help.id }, actions: help.act ? [help.act()] : [] }); if (help.id === 'contact') a.ask = 'feedback'; return a; }
    if ((is('hi') || is('thanks')) && words <= 4 && !is('why') && !is('simple') && !is('next') && !mat && !mods.length) return is('thanks') ? R('thanks', [X('Радий допомогти. Питайте ще, якщо щось незрозуміло.', 'Glad to help. Ask again if anything is unclear.')]) : hello(ctx);
    if (cls && (is('roll') || has(t, ['mods', 'моди', 'модів', 'моды', 'цінується', 'цінять', 'ценится', 'ценят', 'sells', 'sell on', 'valued', 'платять', 'платят', 'купит', 'купить', 'buy ']) || is('why') || !an || an.item.itemClass !== cls) && !mat && !(an && an.item.itemClass === cls && (mods.length || cats.length || is('item')))) { const b = aboutBest(ctx, cls, null); if (b) return b; }
    if (!an) return mat || rec ? whyNot(mat ? mat.id : null, ctx, rec) || R('no_item', [SAY.noItem()]) : is('why') || is('chance') || is('roll') || is('cost') || is('next') || is('skip') || is('miss') ? R('no_item', [SAY.noItem()], { chips: [X('Як вставити предмет?', 'How do I paste an item?')] }) : unknown(ctx);

    if (!n && !mods.length && !cats.length && !(mat && mat.id !== 'exalt') && (is('why') || is('next') || is('item') || is('plan') || is('skip') || has(t, ['план', 'plan ', 'крафт', 'craft', 'can i']) || mat)) { const b = (an.blocked || []).some(x => !x.soft); if (b || is('plan') || has(t, ['план', 'plan '])) return noPlan(ctx); if (is('item')) return aboutItem(ctx); }
    if (!n) { const s = mods.length ? aboutMod(mods[0], ctx) : material(); return s || (is('cost') || is('next') ? aboutCost(ctx) : is('roll') ? aboutBest(ctx) : null) || unknown(ctx); }
    const target = () => { const s = material(); return s && s.topic && s.topic.step !== undefined ? s.topic.step : cur; };
    if (mods.length && !(is('chance') || is('cost')) && num === null) return aboutMod(mods[0], ctx);
    const at = () => { const m = material(); return m && m.topic && m.topic.step !== undefined ? m.topic.step : null; };
    if (is('where') && !is('miss')) return aboutWhere(at() !== null ? at() : mat || rec ? null : cur, at() !== null ? p.steps[at()].components.find(c => (rec ? c.name === rec.name : mat.is(c))) : null, rec, ctx);
    if (is('where')) { const i = at() !== null ? at() : cur; return aboutWhere(i, (p.steps[i].components || []).find(c => mat && mat.is(c)) || p.steps[i].components[0], rec, ctx); }
    if (is('twice') && mat && ['bone', 'bench', 'reveal', 'essence', 'fracturing'].includes(mat.id)) return whyNot(mat.id === 'reveal' ? 'bone' : mat.id, ctx, null, true);
    if (is('gone')) return aboutGone(ctx);
    if (is('item') && num === null && !mods.length) return aboutItem(ctx);
    if (is('plan') && num === null && !(mat && at() === null) && !(mat && is('why'))) return aboutPlan(ctx, has(t, ['порядок', 'порядк', 'this order', 'the order', 'послідовн', 'последоват']));
    if (is('risk') && num === null) return aboutRisk(ctx);
    if (is('alt')) { const i = target(), dear = num === null && !mat && last.step === undefined && typeof ctx.dearest === 'number' && ctx.dearest >= 0; return aboutAlt(dear ? ctx.dearest : i, ctx, dear); }
    if (/ \d+ (chaos|divine|ex |exalt|хаос|дів|див|екз|экз)/.test(t) && !rec) return aboutCost(ctx);
    if (is('miss') && !(is('chance') && !iff)) return aboutMiss(target(), ctx);
    if (is('chance')) return aboutChance(target(), ctx);
    if (is('skip') && !is('why') && !(cats.length && num === null && !mat && !mods.length)) { const i = target(), s = p.steps[i], m = material(); if (m && m.intent === 'material') return m; return R('skip', [{ b: X('Крок ', 'Step ') + (i + 1), t: s.optional ? X('необовʼязковий.', 'is optional.') : describe(an, i).title + '.' }, without(an, i)], { topic: { step: i }, chips: [X('Чому крок ' + (i + 1) + '?', 'Why step ' + (i + 1) + '?'), X('Я не згоден', 'I disagree')] }); }
    if (is('simple')) return aboutSimple(target(), ctx);
    const m = material(); if (m) return m; if (num !== null) return is('roll') ? aboutRoll(num, ctx) : aboutStep(num, ctx, { skip: is('skip') });
    if (cats.length) { const b = best(an, cats); if (b.length) return R('want', [{ b: cats.filter(c => !RES.includes(c) || cats.length < 4).map(L).join(', ') || X('Опори', 'Resistances'), t: X('на такому предметі за це платять. Найкраще, що може випасти:', 'buyers pay for this on such an item. The best it can roll:') }, order(an, cats)].filter(Boolean).concat(b.map(r => ({ b: r.side, t: r.rows.join('; ') + '.' }))), { chips: [X('Що ми намагаємось наролити?', 'What are we trying to roll?')] });
      return R('want', [{ b: cats.map(L).slice(0, 3).join(', '), t: X('план не ставить це за мету для такого предмета: інші моди тут важливіші.', 'the plan does not aim for this on such an item: other mods matter more here.') }], { actions: [{ id: 'feedback', label: X('Я не згоден', 'I disagree'), keep: true }], chips: [X('Які моди тут найкращі?', 'What are the best mods here?')] }); }
    if (is('cost') && !has(t, ['найдорож', 'самый дорог', 'самые дорог', 'most valuable', 'most expensive'])) return aboutCost(ctx);
    if (is('next')) return aboutStep(0, ctx);
    if (is('roll')) return has(t, ['найкращ', 'лучш', 'best', 'найдорож', 'самый дорог', 'самые дорог', 'most valuable', 'most expensive']) ? aboutBest(ctx) : aboutRoll(cur, ctx);
    // "what is love": asked about something that is neither in the plan nor in the game — not a reason to explain step 1
    if (words >= 3 && has(t, ['що таке', 'шо таке', 'что такое', 'what is', 'whats ', 'what does', 'що означа', 'что значит', 'что означает']) && !has(t, ['this', 'here', 'the point', 'the plan', 'happening', 'going on', 'тут', 'цей', 'це ', 'это', 'этот'])) return unknown(ctx);
    if (is('why')) return Object.assign(aboutStep(cur, ctx, { skip: is('skip') }), { vague: true });
    return unknown(ctx);
  }

  const Assistant = { reply, hello, norm, best };
  PCL.Assistant = Assistant;
  if (typeof module !== 'undefined' && module.exports) module.exports = Assistant;
})(typeof globalThis !== 'undefined' ? globalThis : this);
