/*
 * Mod database (8.0.0): every mod an item type can have, arranged the way a player asks for it.
 *
 *   GROUPS / name(cls)   item types by group, named in the chosen language
 *   kinds(cls)           bases of one type that roll different mods: Armour / Evasion / Energy Shield, the element of a wand, the colour of a jewel
 *   rows(cls, kind)      one row per mod: ordinary, Essence-only, Abyss-only (with its lord), Bloodforged; what sells comes first
 *   parse(text)          a search in Ukrainian, Russian or English: words, a number, or a whole line copied from the game
 *   elsewhere(q, cls)    the same mod on the other item types
 *   card(row, o)         tiers, ways to get it, an estimated chance, what excludes it
 *
 * Every value is read from the game data. "Sells" uses the same weights as the plan (Engine.familyValue, Data.tradeValue).
 * No weight is invented: the chance is the estimate of odds.js, shown as a range where the community has measured nothing.
 */
(function (root) {
  'use strict';
  const PCL = root.PCL = root.PCL || {};
  const Data = PCL.Data, Quality = PCL.Quality, Engine = PCL.Engine, Odds = PCL.Odds;
  const uk = () => !!(PCL.I18N && PCL.I18N.lang === 'uk'), X = (a, b) => (uk() ? a : b);

  const GROUPS = [
    { id: 'armour', uk: 'Броня', en: 'Armour', cls: ['Body Armours', 'Helmets', 'Gloves', 'Boots'] },
    { id: 'offhand', uk: 'Щити й фокуси', en: 'Shields and foci', cls: ['Tower Shields', 'Targes', 'Crest Shields', 'Bucklers', 'Foci'] },
    { id: 'jewellery', uk: 'Прикраси', en: 'Jewellery', cls: ['Rings', 'Amulets', 'Belts'] },
    { id: 'melee', uk: 'Ближній бій', en: 'Melee', cls: ['One Hand Swords', 'Two Hand Swords', 'One Hand Axes', 'Two Hand Axes', 'One Hand Maces', 'Two Hand Maces', 'Quarterstaves', 'Spears', 'Flails', 'Daggers', 'Claws', 'Talismans'] },
    { id: 'ranged', uk: 'Дальній бій', en: 'Ranged', cls: ['Bows', 'Crossbows', 'Quivers', 'Traps'] },
    { id: 'caster', uk: 'Магія', en: 'Caster', cls: ['Wands', 'Staves', 'Sceptres'] },
    { id: 'jewels', uk: 'Самоцвіти', en: 'Jewels', cls: ['Jewels'] },
    { id: 'other', uk: 'Карти й фляги', en: 'Maps and flasks', cls: ['Waystones', 'Tablet', 'Relics', 'Life Flasks', 'Mana Flasks', 'Charms'], plain: true }
  ];
  const NAMES = { 'Body Armours': 'Нагрудники', Helmets: 'Шоломи', Gloves: 'Рукавиці', Boots: 'Чоботи', 'Tower Shields': 'Tower Shield', Targes: 'Targe', 'Crest Shields': 'Crest Shield', Bucklers: 'Баклери', Foci: 'Фокуси',
    Rings: 'Каблучки', Amulets: 'Амулети', Belts: 'Пояси', 'One Hand Swords': 'Одноручні мечі', 'Two Hand Swords': 'Дворучні мечі', 'One Hand Axes': 'Одноручні сокири', 'Two Hand Axes': 'Дворучні сокири',
    'One Hand Maces': 'Одноручні булави', 'Two Hand Maces': 'Дворучні булави', Quarterstaves: 'Бойові посохи', Spears: 'Списи', Flails: 'Ціпи', Daggers: 'Кинджали', Claws: 'Кігті', Talismans: 'Талісмани',
    Bows: 'Луки', Crossbows: 'Арбалети', Quivers: 'Сагайдаки', Traps: 'Пастки', Wands: 'Жезли', Staves: 'Посохи', Sceptres: 'Скіпетри', Jewels: 'Самоцвіти',
    Waystones: 'Waystones', Tablet: 'Таблички', Relics: 'Реліквії', 'Life Flasks': 'Фляги життя', 'Mana Flasks': 'Фляги мани', Charms: 'Чарми' };
  const EN = { Tablet: 'Tablets' };
  const name = cls => (uk() ? NAMES[cls] || cls : EN[cls] || cls);
  const groupOf = cls => GROUPS.find(g => g.cls.includes(cls)) || null;

  // ------------------------------------------------------------------ bases of one type that roll different mods
  const DEF = { str: ['Armour', 0], dex: ['Evasion', 1], int: ['Energy Shield', 2], str_dex: ['Armour + Evasion', 3], str_int: ['Armour + Energy Shield', 4], dex_int: ['Evasion + Energy Shield', 5], str_dex_int: [null, 6] };
  const ELEMENT = { fire: 'Fire', cold: 'Cold', lightning: 'Lightning', chaos: 'Chaos', physical: 'Physical' };
  const ARMOUR = /^(Body Armours|Helmets|Gloves|Boots)$/, WORN = /^(Body Armours|Helmets|Gloves|Boots|Tower Shields)$/;
  let INDEX = null;
  function index() {
    const key = (Data.SNAPSHOT ? Data.SNAPSHOT.id : 'builtin') + ':' + Object.keys(Data.POOLS).length;
    if (INDEX && INDEX.key === key) return INDEX;
    const bases = new Map(), map = new Map();
    for (const b of Object.values(Data.ITEM_BASES)) { if (!bases.has(b.pool)) bases.set(b.pool, []); bases.get(b.pool).push(b); }
    const sig = p => [p.families].concat(Object.values(p.specialFamilies || {})).map(l => l.map(f => f.side[0] + (f.text || []).join('/') + f.tiers.length).sort().join('|')).join('#');
    for (const [id, p] of Object.entries(Data.POOLS)) {
      if (Data.SNAPSHOT && p.source !== 'repoe') continue;
      const tag = (/(?:^|[\s,])((?:str|dex|int)(?:_(?:str|dex|int))*)_armour\b/.exec(p.label || '') || [])[1];
      if (Data.SNAPSHOT && WORN.test(p.itemClass) && !tag) continue; // the event bases ("Golden Plate") roll a set of their own and cannot be crafted for sale
      const list = map.get(p.itemClass) || map.set(p.itemClass, []).get(p.itemClass), s = sig(p); let k = list.find(x => x.sig === s);
      if (!k) list.push(k = { sig: s, pools: new Set(), pool: id, bases: [], tag, label: p.label || '' });
      k.pools.add(id); k.bases.push(...(bases.get(id) || []).map(b => b.name));
    }
    for (const [cls, list] of map) {
      list.forEach(k => { const no = (k.label.match(/no_[a-z]+_spell_mods/g) || []).length, el = no ? (/([a-z]+)_implicit_skill/.exec(k.label) || [])[1] : null;
        k.id = list.length === 1 ? 'all' : ARMOUR.test(cls) && k.tag ? k.tag : el || (/^(Wands|Staves)$/.test(cls) ? 'all' : k.bases[0] ? k.bases[0].toLowerCase().replace(/[^a-z0-9]+/g, '-') : k.pool); k.el = el; });
      list.sort((a, b) => (DEF[a.id] && DEF[b.id] ? DEF[a.id][1] - DEF[b.id][1] : /^(Wands|Staves|Crossbows)$/.test(cls) ? b.bases.length - a.bases.length : 0));
    }
    return (INDEX = { key, map, rows: new Map() });
  }
  const short = l => { const n = l.map(b => b.replace(/^(Runeforged|Runemastered|\[DNT\]) /, '')); return [...new Set(n)]; };
  function kindLabel(cls, k, n) {
    if (n === 1) return ''; if (DEF[k.id]) return DEF[k.id][0] || X('Усі три', 'All three');
    if (/^(Wands|Staves)$/.test(cls)) return k.el ? X('Лише ', 'Only ') + (ELEMENT[k.el] || k.el) : X('Усі стихії', 'Every element');
    if (cls === 'Waystones') { const t = k.bases.map(b => Number((/Tier (\d+)/.exec(b) || [])[1])).filter(Boolean); return t.length ? 'Tier ' + Math.min(...t) + '–' + Math.max(...t) : k.bases[0]; }
    if (cls === 'Crossbows') return k.bases.length > 1 ? X('Звичайні', 'Ordinary') : k.bases[0];
    return short(k.bases).slice(0, 3).map(b => b.replace(/ (Relic|Tablet)$/, '')).join(' / ');
  }
  /** [{ id, label, bases, pool }] — always at least one entry for a known type. */
  function kinds(cls) { const l = index().map.get(cls) || []; return l.map(k => ({ id: k.id, label: kindLabel(cls, k, l.length), bases: short(k.bases), pool: k.pool, pools: k.pools })); }
  const kindOf = (cls, id) => { const l = kinds(cls); return l.find(k => k.id === id) || l[0] || null; };
  /** The type, the kind and the level of a pasted item, or null when its base is not in the data. */
  function place(item) {
    const b = item && (item.base || (item.baseType && Data.findBase(item.baseType))); if (!b) return null;
    const cls = b.item_class, k = kinds(cls).find(x => x.pools.has(b.pool)); return k ? { cls, kind: k.id, ilvl: item.itemLevel || null } : null;
  }

  // ------------------------------------------------------------------ rows
  const norm = s => String(s || '').toLowerCase().replace(/\s*[\n/]\s*/g, ' / ').replace(/\s+/g, ' ').trim();
  const LORD = /Amanamu|Kurgal|Ulaman/;
  const LORD_OMEN = { Ulaman: 'omen-sovereign', Amanamu: 'omen-liege', Kurgal: 'omen-blackblooded' };
  const ANY_DEFENCE = /^#% increased (Armour|Evasion Rating|Energy Shield|Armour and Evasion|Armour and Energy Shield|Evasion and Energy Shield|Armour, Evasion and Energy Shield)$/;
  /** "+# to maximum Life" with the numbers of a tier: "+120–134 to maximum Life". */
  function fill(text, ranges) { let i = 0; return text.map(t => t.replace(/#/g, () => { const r = ranges && ranges[i++]; return r ? (r[0] === r[1] ? String(r[0]) : r[0] + '–' + r[1]) : '#'; })).join(' / '); }

  /** What a mod is worth on this item type: 'price' (buyers pay for it), 'junk' or '' — the same rules as the plan and the item card. */
  function judge(cls, pool) {
    const c = Data.normalizeClass(cls), g = Quality.groupOf(c), pf = g === 'jewel' || (groupOf(cls) || {}).plain ? null : Quality.profileFor(c, 'unknown', 'auto', pool, null);
    return r => {
    if (!pf || r.src === 'blood') return { mark: '', score: 0 };
    const v = Engine.familyValue({ id: r.family || '', text: r.text, category: r.category }, r.side, { profile: pf, itemClass: c, group: g, build: 'auto', purpose: 'unknown' });
    if (v.junk) return { mark: 'junk', score: -1 };
    const top = r.tiers[0] && r.tiers[0].ranges, tv = r.text.length === 1 && top ? Data.tradeValue(c, [(i => r.text[0].replace(/#/g, () => String((top[i++] || [1])[1] || 1)))(0)], pf.baseKind || null) : 0, t = r.text[0] || '';
    // a category is wider than the mod people pay for: "reduced Movement Speed Penalty", "Enemies in your Storms have …", penetration of one element
    const off = (r.category === 'speed' && !/increased Movement Speed$/.test(t)) || /^(Enemies|Allies|Monsters?)\b|Penetrate|Totem|Runic Ward/.test(t);
    const score = off && !v.top ? Math.min(40, v.score) : Math.max(v.score, tv);
    return { mark: score >= 60 ? 'price' : '', score };
    };
  }

  function rows(cls, kindId) {
    const I = index(), k = kindOf(cls, kindId); if (!k) return []; const key = cls + '|' + k.id; if (I.rows.has(key)) return I.rows.get(key);
    const pool = Data.POOLS[k.pool], out = [], add = (f, src) => { const text = f.text || [f.id], t0 = f.tiers[0] || {}, r = { src, side: f.side, text, family: f.id, fam: f, category: f.category, group: f.group, tags: f.tags || [], tiers: f.tiers, ess: [], lord: src === 'abyss' ? (LORD.exec(t0.name || '') || [null])[0] : null };
      r.key = r.side[0] + '|' + src + '|' + norm(text.join(' / ')) + (out.some(x => x.key === r.side[0] + '|' + src + '|' + norm(text.join(' / '))) ? '|' + f.id : ''); out.push(r); };
    pool.families.forEach(f => add(f, 'base'));
    for (const e of Data.ESSENCES) {
      const rg = (e.rangesByClass && e.rangesByClass[cls]) || (!e.template && e.byClass && Array.isArray(e.byClass[cls]) ? [e.byClass[cls]] : null); if (!e.byClass || e.byClass[cls] === undefined || !e.side && e.grade !== 'abyss') continue;
      const either = !/^(Prefix|Suffix)$/.test(e.side || ''), side = either ? 'Suffix' : e.side; // the Mark of the Abyssal Lord takes whichever side is open: listed once, with a note
      const tpl = norm(e.template || e.text || e.name); let r = out.find(x => x.src === 'base' && x.side === e.side && (norm(x.text.join(' / ')) === tpl || (!e.template && e.family && x.family === e.family)));
      if (!r && /^#% increased armour, evasion and energy shield$/.test(tpl)) r = out.find(x => x.src === 'base' && x.side === e.side && x.text.length === 1 && ANY_DEFENCE.test(x.text[0]));
      if (!r) r = out.find(x => x.src === 'essence' && x.side === side && norm(x.text.join(' / ')) === tpl);
      if (!r) out.push(r = { src: 'essence', side, either, text: [e.template || e.text], family: e.family, fam: null, category: e.category, group: null, tags: [], tiers: [], ess: [], lord: null, key: side[0] + '|essence|' + tpl });
      r.ess.push({ id: e.id, name: e.name, grade: e.grade, on: e.on, ranges: rg || null, lvl: (e.modLevel && e.modLevel[cls]) || null });
    }
    const sp = pool.specialFamilies || {}; (sp.desecrated || []).forEach(f => add(f, 'abyss')); (sp.bloodforged || []).forEach(f => add(f, 'blood'));
    const worth = judge(cls, pool);
    for (const r of out) { const w = worth(r.src === 'essence' ? Object.assign({}, r, { tiers: r.ess.filter(e => e.ranges).map(e => ({ ranges: e.ranges })).slice(-1) }) : r); r.mark = w.mark; r.score = w.score; r.cls = cls; r.kind = k.id; r.pool = k.pool; }
    const cat = c => { const i = ['speed', 'spirit', 'life', 'defence', 'damage', 'skill_level', 'speed_attack', 'speed_cast', 'crit', 'res_fire', 'res_cold', 'res_lightning', 'res_all', 'res_chaos', 'attribute', 'rarity', 'mana'].indexOf(c); return i < 0 ? 50 : i; };
    const tier = m => (m.mark === 'price' ? 0 : m.mark === 'junk' ? 2 : 1);
    out.sort((a, b) => tier(a) - tier(b) || (a.mark === 'price' ? b.score - a.score : 0) || cat(a.category) - cat(b.category) || (a.lord || '').localeCompare(b.lord || '') || a.text.length - b.text.length);
    I.rows.set(key, out); return out;
  }
  /** Tiers an item of this level can have; the first one is the best. */
  const open = (r, ilvl) => r.tiers.filter(t => !ilvl || t.ilvl <= ilvl);
  /** The numbers to show in a row: the best tier this level allows, or the strongest Essence for a mod only an Essence gives. */
  function best(r, ilvl) {
    if (r.src === 'essence') { const e = r.ess.filter(x => x.ranges).slice().sort((a, b) => Math.abs((b.ranges[0] || [0])[1]) - Math.abs((a.ranges[0] || [0])[1]))[0]; return e ? { ranges: e.ranges, tier: null, ilvl: null } : null; }
    return open(r, ilvl)[0] || null;
  }

  // ------------------------------------------------------------------ search
  const CLS_WORDS = [['Quarterstaves', 'quarterst бойов боев квотер'], ['Tower Shields', 'tower'], ['Targes', 'targe тарч'], ['Crest Shields', 'crest'], ['Bucklers', 'buckler баклер'], ['Foci', 'focus foci фокус'],
    ['Body Armours', 'chest нагрудник кірас кирас бодік бодик'], ['Boots', 'boots boot чобот черевик ботин сапог бутс'], ['Gloves', 'glove рукавиц рукавич перчат'], ['Helmets', 'helm шолом шлем'], ['Belts', 'belt пояс ремін ремен'], ['Rings', 'rings каблуч перстен перстн кільц кольц колец'], ['Amulets', 'amulet амулет'],
    ['Crossbows', 'crossbow арбалет'], ['Bows', 'bow bows лук луки луків луков'], ['Quivers', 'quiver сагайдак колчан'], ['Wands', 'wand жезл ванд'], ['Staves', 'staff stave посох'], ['Sceptres', 'sceptre scepter скіпетр скипетр'], ['Spears', 'spear спис копь копье копья'], ['Flails', 'flail ціп цеп'], ['Daggers', 'dagger кинджал кинжал'], ['Claws', 'claw кіготь кігт коготь когт'], ['Talismans', 'talisman талісман талисман'],
    ['Two Hand Swords', 'дворучнийміч двуручныймеч 2hsword'], ['One Hand Swords', 'sword меч меча мечі мечи'], ['One Hand Axes', 'axe сокир топор'], ['One Hand Maces', 'mace булав'], ['Jewels', 'jewel самоцвіт самоцвет джевел'], ['Waystones', 'waystone вейстон вейстоун'], ['Tablet', 'tablet табличк'], ['Relics', 'relic релікв реликв']];
  const TWO = { 'One Hand Swords': 'Two Hand Swords', 'One Hand Axes': 'Two Hand Axes', 'One Hand Maces': 'Two Hand Maces' };
  // what a player types → what the game text says ("|" = any of them)
  const SYN = [['movement speed', 'ms мс мувспід мувспид мувмент біг бег бігу бега рух руху движен пересув передвиж'], ['speed', 'швидк скорост спід спид'], ['attack speed', 'ias aspd атакспід атакспид'], ['attack', 'атак'], ['cast|spell', 'каст кастов'], ['spell', 'закл спел спелл магічн магич'],
    ['life', 'житт жизн здоров хп hp'], ['mana', 'ман мп mp'], ['spirit', 'дух спіріт спирит'], ['regenerat', 'реген восстан віднов'], ['leech', 'ліч лич вампір вампир висмокт'], ['fire', 'вогн вогон огон огн фаєр файер'], ['cold', 'холод колд лід льод лед льда'], ['lightning', 'блискав молни молни лайтн'], ['chaos', 'хаос'], ['physical', 'фіз физ'], ['elemental', 'стихі стихи елемент элемент ele'],
    ['resistance', 'опір опор резист рез рези резів резов res сопротив спротив'], ['maximum', 'макс'], ['strength', 'сил str'], ['dexterity', 'спритн ловк dex'], ['intelligence', 'інт инт int інтел интел'], ['strength|dexterity|intelligence|attributes', 'атрибут характерист стат статы стати attribute'], ['armour|evasion|energy shield|deflection|ward', 'захист защит деф def defence defense'], ['armour', 'брон армор армур armor'], ['evasion', 'ухил ухиля уклон евейж эвейж евейд'],
    ['energy shield', 'es ес енергощит энергощит щит щиту щита'], ['block', 'блок'], ['deflection', 'відхил отклон дефлек'], ['damage', 'шкод урон дамаг дмг dmg dps дпс'], ['critical', 'крит'], ['accuracy', 'влучн точн меткост аккур аккура'], ['to level of|level', 'рівен рівн уров левел лвл lvl'], ['skill', 'вмін умін умен скіл скил навич навык'], ['minion|allies|companion', 'міньй мініон минион миньон прислуж призван сумон саммон'],
    ['rarity', 'рідк редк раріт рарит mf мф'], ['stun', 'оглуш стан стану стана'], ['poison', 'отрут яд яда яду отрав'], ['bleed', 'кровот кровоточ блід блид'], ['ignite', 'підпал поджо горін горен ігнайт игнайт'], ['freeze|frozen|chill', 'заморож замороз фріз фриз'], ['shock', 'шок'], ['chill', 'охолод чіл чил'], ['curse', 'прокля'], ['projectile|arrow', 'снаряд стріл стрел проджект'], ['penetrat', 'проник пробит пробив пенетр'], ['flask', 'фляг фласк флак'], ['charm', 'чарм оберіг оберег'],
    ['requirements', 'вимог требован'], ['light radius', 'світл свет'], ['cooldown', 'кулдаун перезаряд відкат откат cdr'], ['reservation', 'резерв'], ['aura', 'аур'], ['totem', 'тотем'], ['trap', 'пастк ловуш'], ['area of effect', 'област площ аое aoe'], ['thorns', 'шип'], ['extra', 'додатк дополн екстра экстра'], ['kill', 'вбив убий убив'], ['rage', 'лют яріст ярост рейдж'], ['duration', 'тривал длител'], ['debuff', 'дебаф дебафф'], ['slow', 'сповіл замедл'], ['quality', 'якіст якост качеств'], ['cost', 'вартіст варт стоимост'], ['quiver', 'сагайдак колчан'], ['grants skill', 'дає даёт'], ['per second', 'секунд'],
    ['amanamu', 'аманаму'], ['kurgal', 'кургал'], ['ulaman', 'уламан'], ['essence', 'есенц ессенц эссенц'], ['desecrated', 'абіс абис безодн abyss'], ['bloodforged', 'кров кровав blood']];
  const EXACT = new Set('ms мс es ес res рез int str dex mp мп hp хп mf мф ele cdr aoe def стан стану стана яд яда яду лід лед бег біг рух руху ias'.split(' '));
  const STOP = new Set('на в у до для з із зі с со та і й и а або чи or and the to of for on in with my мій мой моя моє мої при по від от більше больше більш плюс який яка які какой какая какие що что де где мод моди моды модів mod mods тир тір tier t1 t2 t3 є есть все всі усі'.split(' '));
  const clean = s => String(s || '').toLowerCase().replace(/ё/g, 'е').replace(/[’'`ʼ]/g, '').replace(/[^\p{L}\p{N}%+.\-]+/gu, ' ').trim();
  const hits = (w, stems) => stems.split(' ').some(s => (EXACT.has(s) || s.length < 3 ? w === s : w.startsWith(s)));
  const stop = { increased: 1, reduced: 1, to: 1, of: 1, all: 1, the: 1, you: 1, on: 1, with: 1, and: 1, as: 1, per: 1, your: 1 };
  /** Words → { cls, need: [{ w, alt }], nums, unknown } or null for an empty search. A word the search does not know is left out and named in `unknown`. */
  function parse(q) {
    const raw = String(q || '').replace(/\{[^}]*\}/g, ' ').replace(/\([-+]?\d[\d.]*\s*[-–—]\s*[-+]?\d[\d.]*\)/g, ' '); const words = clean(raw).split(' ').filter(Boolean); if (!words.length) return null;
    const nums = [], need = [], unknown = []; let cls = null, two = false;
    const known = w => { const a = SYN.filter(([, s]) => hits(w, s)).flatMap(([x]) => x.split('|')); return a.length || /[а-яіїєґ]/.test(w) ? a.concat(/^[a-z]/.test(w) && w.length > 2 && !EXACT.has(w) ? [w] : []) : w.length > 4 && /s$/.test(w) ? [w, w.slice(0, -1)] : [w]; };
    for (const w0 of words) {
      const w = w0.replace(/^[-+.]+|[.]+$/g, ''); if (!w) continue;
      if (/^\d+(\.\d+)?%?$/.test(w)) { if (!/^t\d$/i.test(w0)) nums.push(parseFloat(w)); continue; }
      if (STOP.has(w) || /^t\d+$/.test(w)) continue;
      if (/^(дворуч|двуруч|2h|two-?hand)/.test(w)) { two = true; continue; } if (/^(одноруч|1h|one-?hand)/.test(w)) continue;
      const c = CLS_WORDS.find(([, s]) => hits(w, s)), alt = known(w); if (c && !cls) { cls = c[0]; need.push({ w, cls: c[0], alt: alt.length ? alt : [w] }); continue; }
      if (alt.length) need.push({ w, alt }); else unknown.push(w);
    }
    if (two && TWO[cls]) cls = TWO[cls];
    return { cls, need, nums, unknown, raw: String(q).trim() };
  }
  const hay = r => r._hay || (r._hay = (r.text.join(' ') + ' ' + r.tiers.map(t => t.name).join(' ') + ' ' + r.ess.map(e => e.name).join(' ') + ' ' + (r.lord || '') + (r.src === 'abyss' ? ' desecrated abyss' : r.src === 'blood' ? ' bloodforged' : '')).toLowerCase());
  /** Does a row fit the search? withClass: the word that named an item type is searched in the text as well ("Equipped Quiver"). */
  function match(r, q, withClass) { if (!q) return true; if (!q.need.length && !q.nums.length) return false; const h = hay(r); return q.need.every(n => (n.cls && !withClass) || n.alt.some(a => h.includes(a))); }
  /** How many words of the mod the search did not ask for: "+# to Spirit" is closer to "spirit" than "Spirit Reservation Efficiency of Skills". */
  const extra = (text, q) => { const w = text.join(' ').toLowerCase().match(/[a-z]+/g) || [], a = q.need.flatMap(n => n.alt).join(' '); return w.filter(x => !stop[x] && !a.includes(x)).length; };
  /** The tier a typed number belongs to: "life 125" → T2. */
  function tierOf(r, nums) { for (const n of nums || []) { const t = r.tiers.find(x => (x.ranges || []).some(g => n >= Math.min(g[0], g[1]) && n <= Math.max(g[0], g[1]))); if (t) return { n, tier: t.tier, ilvl: t.ilvl }; } return null; }

  /** The same words on the other item types: [{ text, side, src, on: [{ cls, kind, key, best }] }], the closest text first. */
  function elsewhere(q, except) {
    const by = new Map(); if (!q) return [];
    for (const g of GROUPS) for (const cls of g.cls) if (cls !== except) for (const k of kinds(cls)) for (const r of rows(cls, k.id)) {
      if (!match(r, q, !!q.cls && q.cls !== cls)) continue;
      const id = r.side + '|' + norm(r.text.join(' / ')), e = by.get(id) || by.set(id, { text: r.text, side: r.side, src: r.src, score: 0, on: [] }).get(id), b = best(r), had = e.on.find(x => x.cls === cls), v = b && b.ranges && b.ranges[0] ? Math.abs(b.ranges[0][1]) : 0;
      e.score = Math.max(e.score, r.score); if (!had) e.on.push({ cls, kind: k.id, key: r.key, src: r.src, best: b, v }); else if (v > had.v) Object.assign(had, { kind: k.id, key: r.key, best: b, v });
    }
    const l = [...by.values()]; l.forEach(e => { e.extra = extra(e.text, q); }); return l.sort((a, b) => a.extra - b.extra || b.on.length - a.on.length || b.score - a.score);
  }

  // ------------------------------------------------------------------ one mod in full
  const LORD_ITEMS = cls => Data.materialClass(cls) === 'Weapons' || /^(Rings|Amulets|Belts)$/.test(cls);
  /** o: { ilvl, taken: Set of groups already on the player's item } */
  function card(r, o = {}) {
    const cls = r.cls, side = r.side, ilvl = o.ilvl || null, plain = (groupOf(cls) || {}).plain, pool = Data.POOLS[r.pool], how = [], bones = Data.bonesFor(cls, ilvl).filter(b => b.usable), bone = bones.find(b => b.grade === 'preserved') || bones[0] || null;
    const marks = Data.forgeFor(cls, ilvl).filter(m => m.kind === 'forgemark'), vial = Data.forgeFor(cls).find(m => m.kind === 'bloodmark');
    if (!plain && r.src === 'base') {
      const omen = side === 'Prefix' ? 'omen-sinistral-exaltation' : 'omen-dextral-exaltation', list = pool.families.filter(f => f.side === side && (f === r.fam || !(o.taken && o.taken.has(f.group)))), lvl = [['Exalted', 0], ['Greater', 35], ['Perfect', 50]];
      const odds = cls === 'Jewels' || !Odds ? [] : lvl.map(([n, min]) => { const p = Odds.single(list, { itemClass: Data.normalizeClass(cls), ilvl: ilvl || 100, minLevel: min, hit: f => f === r.fam }); return p && { n, p, text: p.hi > 0 ? Odds.text(p) : null }; }).filter(Boolean);
      how.push({ id: 'orb', title: X('Сфери', 'Orbs'), comps: ['exalted', omen], odds,
        text: X('Exalted, Regal, Augmentation і Chaos додають його випадково. ', 'Exalted, Regal, Augmentation and Chaos Orbs add it at random. ') + (Data.omen(omen) || { name: '' }).name + X(' лишає для Exalted тільки ', ' limits an Exalted Orb to a ') + side + '.' });
    }
    if (r.ess.length) how.push({ id: 'essence', title: 'Essence', comps: [], list: r.ess.map(e => ({ id: e.id, name: e.name, value: e.ranges ? fill(r.text, e.ranges) : '', on: e.on })),
      text: r.ess.some(e => e.on === 'Magic') && r.ess.some(e => e.on !== 'Magic') ? X('Дає цей мод напевно. Одні діють на Magic і роблять його Rare, інші — на Rare, але прибирають випадковий мод.', 'Gives this mod for certain. Some work on a Magic item and make it Rare, others work on a Rare one but remove a random mod.')
        : r.ess[0].on === 'Magic' ? X('Дає цей мод напевно: діє на Magic і робить його Rare.', 'Gives this mod for certain: works on a Magic item and makes it Rare.') : X('Дає цей мод напевно: діє на Rare, але прибирає випадковий мод.', 'Gives this mod for certain: works on a Rare item but removes a random mod.') });
    if (!plain && r.src === 'abyss') how.push({ id: 'abyss', title: 'Abyss', comps: [bone && bone.id, r.lord && LORD_ITEMS(cls) ? LORD_OMEN[r.lord] : null].filter(Boolean), text: (bone ? bone.name + X(' на Rare, потім Well of Souls: мод може бути серед трьох варіантів.', ' on a Rare item, then the Well of Souls: the mod can be one of the three options.') : X('Лише кістка з Abyss.', 'Only a bone from the Abyss.')) +
      (r.lord ? ' ' + X('Це мод лорда ', 'It belongs to the lord ') + r.lord + '. ' + (LORD_ITEMS(cls) ? (Data.omen(LORD_OMEN[r.lord]) || { name: '' }).name + X(' гарантує один із його модів.', ' guarantees one of his mods.') : X('Omen лордів діють лише на зброю й прикраси.', 'The Omens of the lords work only on weapons and jewellery.')) : '') });
    if (!plain && r.src === 'base' && bone) how.push({ id: 'abyss', title: 'Abyss', comps: [bone.id], text: bone.name + X(' і Well of Souls: мод може бути серед трьох варіантів на вибір.', ' and the Well of Souls: the mod can be one of the three options.') });
    if (!plain && r.src === 'base' && marks.length) how.push({ id: 'bench', title: X('Верстак Varric', "Varric's bench"), comps: marks.slice(-2).map(m => m.id), text: X('Міняє вибраний вами мод на випадковий того ж боку, назавжди. Може випасти і цей.', 'Swaps a mod you pick for a random one of the same side, for good. It can turn out to be this one.') });
    if (r.src === 'blood') how.push({ id: 'blood', title: X('Верстак Varric', "Varric's bench"), comps: vial ? [vial.id] : [], text: (vial ? vial.name : 'Bloodvial') + X(' ставить мітку замість одного Suffix. Після Reforge там буде випадковий Bloodforged-мод зі свого списку.', ' puts a mark in place of one Suffix. After the Reforge it becomes a random Bloodforged mod from its own list.') });
    const cat = PCL.Knowledge && /^(Rings|Amulets)$/.test(cls) && r.src !== 'blood' ? PCL.Knowledge.CATALYSTS.filter(c => !c.refined && c.tags.some(t => r.tags.includes(t))).map(c => c.name) : [];
    const same = r.group ? rows(cls, r.kind).filter(x => x !== r && x.group === r.group) : [];
    return { how, catalysts: cat, excludes: same.map(x => fill(x.text, (best(x, ilvl) || {}).ranges)), others: elsewhereOf(r) };
  }
  /** Item types with the same mod. */
  function elsewhereOf(r) {
    const id = norm(r.text.join(' / ')), out = [];
    for (const g of GROUPS) for (const cls of g.cls) if (cls !== r.cls) { let hit = null; for (const k of kinds(cls)) { const x = rows(cls, k.id).find(y => y.side === r.side && norm(y.text.join(' / ')) === id); if (!x) continue; const b = best(x), v = b && b.ranges && b.ranges[0] ? Math.abs(b.ranges[0][1]) : 0; if (!hit || v > hit.v) hit = { cls, kind: k.id, key: x.key, src: x.src, best: b, v }; } if (hit) out.push(hit); }
    return out;
  }
  /** Mods of the pasted item on its own list: row key → { tier, index }; and what the taken groups still block. */
  function onItem(item, list) {
    const own = new Map(), taken = new Set();
    for (const m of (item && item.mods) || []) {
      if (m.marker || m.unrevealed) continue; const t = norm((m.lines || []).map(l => l.replace(/\([-+]?\d[\d.]*\s*[-–—]\s*[-+]?\d[\d.]*\)/g, '').replace(/\s*\([a-z ]+\)\s*$/i, '').replace(/\d+(?:\.\d+)?/g, '#')).join(' / '));
      const src = m.bloodforged ? 'blood' : m.desecrated ? 'abyss' : 'base', like = x => x.side === m.side && norm(x.text.join(' / ')) === t, r = list.find(x => like(x) && x.src === src) || list.find(like);
      if (r) { own.set(r.key, { tier: m.tier, index: m.index, text: (m.lines || []).join(' / ') }); if (r.group) taken.add(r.group); } else if (m.group) taken.add(m.group);
    }
    return { own, taken };
  }

  /** "+#% to Cold Resistance" → "Cold Resistance", "Adds # to # Fire Damage" → "Adds Fire Damage": a mod named without its numbers. */
  const plain = t => String(t).split(/ \/ |\n/).map(x => { const y = x.replace(/\bAdds # to # /, 'Adds ').replace(/[+-]?\(?#(?:[–-]#)?\)?%?\s+to\s+/g, '').replace(/[+-]?\(?#(?:[–-]#)?\)?%?\s*/g, '').trim(); return y.charAt(0).toUpperCase() + y.slice(1); }).join(', ');
  const ModDB = { plain, GROUPS, name, groupOf, kinds, kindOf, place, rows, open, best, fill, parse, match, tierOf, elsewhere, card, onItem, LORD_OMEN, LORD_ITEMS, norm };
  PCL.ModDB = ModDB;
  if (typeof module !== 'undefined' && module.exports) module.exports = ModDB;
})(typeof globalThis !== 'undefined' ? globalThis : this);
