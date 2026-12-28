/* PoE2 Crafting Lab — localisation (Українська / English).
 * Engine and UI strings are written once in the source and looked up in PCL.I18N_DICT (generated, src/i18n-dict.js);
 * new interface strings use named keys (UI below). In-game names (bases, mods, currencies, Omens, Essences) are never
 * translated. Node tests run in the internal 'src' mode, where strings stay as written in the source.
 */
(function (root) {
  'use strict';
  const PCL = root.PCL = root.PCL || {};
  const LANGS = { uk: { label: 'Українська', tag: 'uk-UA', idx: 0 }, en: { label: 'English', tag: 'en-US', idx: 1 } };
  const KEY = 'pcl-lang';

  // Named interface strings: one key per meaning → [uk, en].
  const UI = {
    'app.title': ['PoE2 Crafting Lab — план крафту 6/6 та інструменти', 'PoE2 Crafting Lab — 6/6 craft plan and tools'],
    'app.tagline': ['Path of Exile 2 · рушій крафту', 'Path of Exile 2 · crafting engine'],
    'lang.label': ['Мова', 'Language'],
    'data.label': ['ДАНІ', 'DATA'],
    'data.aria': ['Версія ігрових даних', 'Game data version'],
    'nav.g.money': ['Прибуток', 'Profit'], 'nav.g.craft': ['Перевірка крафту', 'Test a craft'], 'nav.g.ref': ['Довідник', 'Reference'],
    'nav.t.ledger': ['Журнал крафтів', 'Craft journal'], 'nav.t.prices': ['Курси валют', 'Currency prices'], 'nav.t.coach': ['Покроковий помічник', 'Step-by-step coach'],
    'nav.t.whatif': ['Порівняння маршрутів', 'Compare routes'], 'nav.t.batch': ['Масова симуляція', 'Batch simulation'], 'nav.t.export': ['Експорт плану', 'Export plan'],
    'nav.t.value': ['Що цінується', 'What sells'],
    'nav.t.home': ['Огляд', 'Overview'],
    'nav.t.today': ['Що крафтити сьогодні', 'What to craft today'],
    'nav.t.filters': ['Лут-фільтри', 'Loot filters'],
    'nav.t.abyss': ['Моди Abyss', 'Abyss mods'], 'nav.t.explorer': ['База модів', 'Mod database'],
    'nav.tools': ['ІНСТРУМЕНТИ', 'TOOLS'],
    'nav.guides': ['Найкращі гайди', 'Best Guides'],
    'nav.tour': ['Навчання', 'Tutorial'],
    'nav.home': ['Крафт', 'Crafting'],
    'nav.settings': ['Налаштування', 'Settings'],
    'nav.menu': ['Меню', 'Menu'],
    'ui.close': ['Закрити', 'Close'],
    'nav.diag': ['Про програму', 'About'],
    'clip.btn': ['Вставити з буфера', 'Paste from clipboard'],
    'item.analyze': ['Аналізувати предмет', 'Analyze item'],
    'ov.btn': ['Компактне вікно поверх гри', 'Compact window on top of the game'],
    'wn.title': ['Що нового', "What's new"],
    'swap.title': ['Перевірка заміни', 'Replacement check'],
    'wn.ok': ['Зрозуміло', 'Got it'],
    'fb.btn': ['Порада неправильна', 'Advice is wrong'],
    'fb.title': ['Повідомити про неправильну пораду', 'Report wrong advice'],
    'fb.intro': ['Опишіть, що не так і що правильно. Звіт містить текст предмета, план, білд, версії застосунку й бази. Застосунок нічого не надсилає сам: збережіть файл або відкрийте заповнену форму на GitHub.', 'Describe what is wrong and what is right. The report holds the item text, the plan, the build and the app and data versions. The app sends nothing by itself: save the file or open the prefilled GitHub form.'],
    'fb.placeholder': ['Наприклад: Essence of Haste на мечі — неправильно, треба фіз. урон…', 'E.g. Essence of Haste on a sword is wrong, physical damage is needed…'],
    'fb.save': ['Зберегти звіт', 'Save report'],
    'fb.issue': ['Відкрити на GitHub', 'Open on GitHub'],
    'fb.copy': ['Копіювати', 'Copy'],
    'clip.title': ['Прочитати предмет із буфера обміну після Ctrl+C у грі', 'Read the item from the clipboard after Ctrl+C in the game'],
    'clip.auto': ['Автоматично брати новий предмет із буфера, коли повертаєтесь у вікно', 'Take a new item from the clipboard automatically when you return to the window'],
    'prices.chip': ['Курс валют поточної ліги (poe.ninja) — відкрити Currency Monitor', 'Currency rates of the current league (poe.ninja) — open Currency Monitor'],
    'ws.back': ['← До поточного предмета', '← Back to current item'],
    'ws.close': ['Закрити ✕', 'Close ✕'],
    'ws.closeAria': ['Закрити інструмент', 'Close tool'],
    'item.title': ['Предмет', 'Item'],
    'item.hint': ['CTRL+ALT+C У ГРІ', 'CTRL+ALT+C IN GAME'],
    'item.label': ['Текст предмета з Path of Exile 2 — вставка одразу оновлює весь застосунок', 'Item text from Path of Exile 2 — pasting updates the whole app at once'],
    'item.placeholder': ['Наведіть на предмет у грі, натисніть Ctrl+Alt+C і вставте сюди (Ctrl+V)…', 'Hover the item in game, press Ctrl+Alt+C and paste here (Ctrl+V)…'],
    'item.example': ['Приклад', 'Example'],
    'item.revNone': ['Ревізія: —', 'Revision: —'],
    'item.empty': ['Вставте предмет — тут з\'являться база, рідкість, Item Level, Prefix/Suffix і тири.', 'Paste an item — the base, rarity, Item Level, Prefix/Suffix and tiers appear here.'],
    'item.history': ['Історія предмета', 'Item history'],
    'how.title': ['Як це працює', 'How it works'],
    'how.steps': ['1. Вставте предмет (Ctrl+V). Аналіз запускається одразу.<br>2. Виконайте перший крок плану в грі.<br>3. Скопіюйте результат і вставте знову — застосунок створить нову ревізію, покаже зміни й перебудує план.', '1. Paste the item (Ctrl+V). Analysis starts at once.<br>2. Do the first plan step in game.<br>3. Copy the result and paste it again — the app creates a new revision, shows the changes and rebuilds the plan.'],
    'how.weights': ['Spawn weights PoE 2 не опубліковано: ігрова ймовірність показується як Unknown, а числа симуляції явно позначено як модель.', 'PoE 2 spawn weights are not published: in-game probability is shown as Unknown, and simulation numbers are clearly marked as a model.'],
    'card.emu': ['Емулятор — віртуальний крафт (Undo / Redo)', 'Emulator — virtual crafting (Undo / Redo)'],
    'card.calc': ['Калькулятор — вимоги AND / OR / NOT', 'Calculator — AND / OR / NOT requirements'],
    'card.sim': ['Симулятор — багатокроковий крафт', 'Simulator — multi-step crafting'],
    'card.alt': ['Усі дії та їхня допустимість', 'All actions and whether they are allowed'],
    'card.tech': ['Технічні дані, версії та порівняння патчів', 'Technical data, versions and patch comparison'],
    'card.sources': ['Джерела даних', 'Data sources'],
    'card.sourcesNote': ['Дані предметів і модів — експорт клієнта гри (RePoE); Essences — PoE2DB; правила — Craftman, Brandon Van Zyl, PoE2DB, Craft of Exile. Ймовірності PoE 2 не опубліковано.', 'Item and mod data — game client export (RePoE); Essences — PoE2DB; rules — Craftman, Brandon Van Zyl, PoE2DB, Craft of Exile. PoE 2 probabilities are not published.'],
    'footer.idle': ['PoE2 Crafting Lab · випадкові результати не гарантуються · після кожної дії вставляйте реальний результат', 'PoE2 Crafting Lab · random outcomes are not guaranteed · paste the real result after every action'],
    'lang.switched': ['Мову змінено: Українська', 'Language changed: English'],
    // Best Guides
    'g.title': ['Найкращі гайди', 'Best Guides'],
    'g.intro': ['Перевірені гайди з крафту з власними короткими підсумками. Кожну сторінку відкрито й перевірено перед додаванням; дата перевірки вказана на картці.', 'Checked crafting guides with our own short summaries. Every page was opened and checked before it was added; the check date is on each card.'],
    'g.search': ['Пошук: boots, essence, abyss…', 'Search: boots, essence, abyss…'],
    'g.cat': ['Категорія', 'Category'], 'g.method': ['Метод', 'Method'], 'g.level': ['Складність', 'Difficulty'], 'g.langf': ['Мова гайду', 'Guide language'], 'g.patch': ['Патч', 'Patch'],
    'g.all': ['усі', 'all'], 'g.patch10': ['1.0 і новіші', '1.0 and newer'], 'g.patchOld': ['старші патчі', 'older patches'],
    'g.favOnly': ['★ Збережені', '★ Saved'], 'g.reset': ['скинути', 'reset'],
    'g.featured': ['Рекомендовані', 'Recommended'], 'g.recent': ['Нещодавно перевірені', 'Recently verified'], 'g.allList': ['Усі гайди', 'All guides'], 'g.saved': ['Збережені', 'Saved'],
    'g.none': ['Нічого не знайдено — змініть фільтри.', 'Nothing found — change the filters.'],
    'g.open': ['Відкрити гайд ↗', 'Open Guide ↗'], 'g.fav': ['☆ Зберегти', '☆ Save'], 'g.unfav': ['★ Збережено', '★ Saved'],
    'g.author': ['Автор', 'Author'], 'g.patchLbl': ['Патч', 'Patch'], 'g.updated': ['Оновлено джерелом', 'Source updated'], 'g.checked': ['Перевірено нами', 'Checked by us'], 'g.trust': ['Довіра', 'Trust'],
    'g.learn': ['Чого навчитеся', 'What you will learn'], 'g.note': ['Примітка', 'Note'], 'g.economy': ['Економіка (за джерелом)', 'Economics (per the source)'], 'g.engine': ['Що з цього вміє застосунок', 'What the app does with it'], 'g.steps': ['Покроковий крафт', 'Step by step'],
    'g.start': ['З чого почати', 'Start here'], 'g.base': ['База', 'Base'], 'g.ilvl': ['Мін. Item Level', 'Min. Item Level'], 'g.targets': ['Цільові моди', 'Target mods'], 'g.first': ['Перша дія', 'First action'], 'g.follow': ['Далі', 'Follow-up'], 'g.risks': ['Головні ризики', 'Main risks'],
    'g.toExplorer': ['Моди цього предмета', 'Mods of this item'], 'g.toPlan': ['Пробний план для бази', 'Trial plan for this base'],
    'g.sandboxTitle': ['Пробний план — окремий контекст', 'Trial plan — separate context'],
    'g.sandboxNote': ['Цей план побудовано для чистої бази й не змінює ваш поточний предмет чи Crafting Plan.', 'This plan is built for a clean base and does not change your current item or Crafting Plan.'],
    'g.sandboxUse': ['Зробити цю базу поточним предметом', 'Make this base the current item'],
    'g.sandboxConfirm': ['Поточний предмет буде замінено новою лінією історії (стара історія збережеться). Продовжити?', 'The current item will be replaced by a new history line (the old history is kept). Continue?'],
    'g.sandboxYes': ['Так, замінити', 'Yes, replace'], 'g.cancel': ['Скасувати', 'Cancel'],
    'g.noBase': ['Базу з гайду не знайдено в даних цього патча.', 'The guide\'s base is not in this patch\'s data.'],
    'g.fresh.current': ['Перевірено на поточному патчі', 'Verified on the current patch'],
    'g.fresh.minor': ['Перевірено на {g}, дані — {d}: дрібні зміни можливі', 'Verified on {g}, data is {d}: minor changes possible'],
    'g.fresh.outdated': ['Гайд може бути застарілим: перевірено на {g}, дані — {d}', 'Guide may be outdated: verified on {g}, data is {d}'],
    'g.fresh.unknown': ['Патч у джерелі не вказано — звіряйте з даними', 'The source states no patch — check against the data'],
    'g.where': ['З чого почати для класу', 'Where to start for a class'],
    'g.whereNote': ['Згенеровано з імпортованих даних: найкращі бази класу, Essences, кістки Abyss і матеріали Forgemark. Це відправна точка, а не найкращий варіант для кожного білду.', 'Generated from the imported data: the class\'s top bases, Essences, Abyss bones and Forgemark materials. A starting point, not the best choice for every build.'],
    'g.whereClass': ['Клас предмета', 'Item class'], 'g.whereBases': ['Рекомендовані бази (найвищий рівень)', 'Recommended bases (highest level)'], 'g.whereIlvl': ['Item Level для T1 ключових модів', 'Item Level for T1 key mods'],
    'g.whereEss': ['Essences для класу', 'Essences for the class'], 'g.whereOmens': ['Omens', 'Omens'], 'g.whereAbyss': ['Abyss / Reveal', 'Abyss / Reveal'], 'g.whereForge': ['Forgemark', 'Forgemark'], 'g.whereGuides': ['Гайди для цього класу', 'Guides for this class'],
    'g.whereOmenText': ['Omen of Sinistral/Dextral Exaltation — сторона нового мода; Omen of Greater Exaltation — два моди за один Exalted Orb; Sinistral/Dextral Crystallisation — сторона, яку змінює Perfect Essence.', 'Omen of Sinistral/Dextral Exaltation — side of the new mod; Omen of Greater Exaltation — two mods per Exalted Orb; Sinistral/Dextral Crystallisation — the side a Perfect Essence changes.'],
    'g.whereNone': ['немає', 'none'],
    'g.labels.recommended': ['Рекомендовано', 'Recommended'], 'g.labels.beginner': ['Для новачків', 'Beginner'], 'g.labels.advanced': ['Просунутий', 'Advanced'], 'g.labels.patch': ['Перевірено на патчі', 'Patch-Verified'], 'g.labels.community': ['Приклад спільноти', 'Community Example'], 'g.labels.tool': ['Інструмент даних', 'Data tool'], 'g.labels.profit': ['На продаж', 'Profit'],
    'g.trust.patch-verified': ['перевірено на патчі', 'patch-verified'], 'g.trust.older': ['старший патч', 'older patch'], 'g.trust.community': ['спільнота', 'community'], 'g.trust.tool': ['інструмент', 'tool'],
    'g.level.beginner': ['початковий', 'beginner'], 'g.level.intermediate': ['середній', 'intermediate'], 'g.level.advanced': ['просунутий', 'advanced'],
    'g.cat.beginner': ['Основи крафту', 'Beginner crafting'], 'g.cat.armour': ['Броня', 'Armour'], 'g.cat.boots': ['Чоботи', 'Boots'], 'g.cat.helmets': ['Шоломи', 'Helmets'], 'g.cat.gloves': ['Рукавиці', 'Gloves'],
    'g.cat.weapon_melee': ['Зброя: ближній бій / фізична', 'Weapons: melee/physical'], 'g.cat.weapon_caster': ['Зброя: заклинання', 'Weapons: caster'], 'g.cat.rings': ['Кільця', 'Rings'], 'g.cat.amulets': ['Амулети', 'Amulets'], 'g.cat.belts': ['Пояси', 'Belts'],
    'g.cat.jewels': ['Самоцвіти', 'Jewels'], 'g.cat.essences': ['Essences', 'Essences'], 'g.cat.omens': ['Omens', 'Omens'], 'g.cat.abyss': ['Abyss / Desecration', 'Abyss / Desecration'], 'g.cat.reforging': ['Forgemark / Reforging', 'Forgemark / Reforging'],
    'g.cat.profit': ['Прибуткові крафти', 'Profit crafts'], 'g.cat.advanced': ['Просунутий крафт', 'Advanced crafting'], 'g.cat.finishing': ['Завершення предмета', 'Full-item finishing'], 'g.cat.tools': ['Інструменти даних', 'Data tools'],
    'g.m.orbs': ['Orbs', 'Orbs'], 'g.m.essences': ['Essences', 'Essences'], 'g.m.omens': ['Omens', 'Omens'], 'g.m.desecration': ['Desecration', 'Desecration'], 'g.m.reforging': ['Reforging', 'Reforging'], 'g.m.fracturing': ['Fracturing', 'Fracturing'], 'g.m.catalysts': ['Catalysts', 'Catalysts'], 'g.m.market': ['Ринок', 'Market'],
    'diag.patchInferred': ['≥ {p} (виведено: у даних є матеріали, перейменовані в {p})', '≥ {p} (inferred: the data has materials renamed in {p})'],
    'diag.langCheck': ['Переклад', 'Translation'],
    'diag.langOk': ['усі рядки перекладено', 'all strings translated'],
    'diag.langMissing': ['бракує перекладу: {n}', 'missing translations: {n}'],
    'warn.noCategory': ['{n} сімейств модів без категорії — Quality Analyzer покаже їх як NEUTRAL', '{n} mod families without a category — the Quality Analyzer shows them as NEUTRAL'],
    'warn.noText': ['{n} звичайних модів без тексту', '{n} ordinary mods without text'],
    'warn.essUnmatched': ['PoE2DB Essence: {n} результатів не зіставлено з модом клієнта — сторона й група для них невідомі', 'PoE2DB Essence: {n} outcomes not matched to a client mod — their side and group are unknown'],
    'warn.noPatch': ['версію патча у файлах експорту не вказано — знімок позначено датою завантаження', 'the export files state no patch version — the snapshot is labelled with the download date'],
    'fmt.renamed': ['раніше {n}', 'formerly {n}']
  };

  const DICT = () => PCL.I18N_DICT || {};
  let lang = 'src';
  let rev = null;
  const missing = new Set();
  const listeners = [];

  function buildRev() {
    rev = new Map();
    for (const [k, v] of Object.entries(DICT())) for (const t of v) if (t && t.trim().length > 2 && !rev.has(t)) rev.set(t, k);
  }
  function idx() { return LANGS[lang] ? LANGS[lang].idx : -1; }
  /** Translate a source string (or a string already translated into another language) into the current language. */
  function T(s, quiet) {
    if (typeof s !== 'string' || lang === 'src') return s;
    const d = DICT(); const i = idx();
    const e = d[s]; if (e) return e[i];
    if (!rev) buildRev();
    const k = rev.get(s); if (k !== undefined) return d[k][i];
    if (!quiet && /[А-Яа-яЁё]/.test(s)) missing.add(s);
    return s;
  }
  /** Named UI string with {param} substitution. */
  function ui(key, params) {
    const e = UI[key]; let s = e ? e[Math.max(0, idx())] : key;
    if (!e) missing.add('ui:' + key);
    if (params) s = s.replace(/\{(\w+)\}/g, (m, p) => params[p] !== undefined ? params[p] : m);
    return s;
  }
  /** Replace every already-translated string in an object tree (module tables loaded before a language switch). */
  function retranslate(obj, skip, seen) {
    seen = seen || new WeakSet();
    if (!obj || typeof obj !== 'object' || seen.has(obj)) return;
    seen.add(obj);
    for (const k of Object.keys(obj)) {
      if (skip && skip.has(k)) continue;
      const v = obj[k];
      if (typeof v === 'string') { const t = T(v, true); if (t !== v) obj[k] = t; }
      else if (v && typeof v === 'object' && !(v instanceof RegExp)) retranslate(v, skip, seen);
    }
  }
  /** 7.2.2: a first start is in English, whatever the system language; the choice in the header is kept. Someone who already
   *  used the app in Ukrainian without ever touching the switch (older versions guessed the language) keeps Ukrainian. */
  function detect() {
    let old = false;
    try { const st = root.localStorage; const s = st && st.getItem(KEY); if (s && LANGS[s]) return s; old = !!(st && (st.getItem('pcl-seen-version') || st.getItem('pcl-settings-v1'))); } catch (e) { /* storage unavailable */ }
    if (!old) return 'en';
    const nav = root.navigator || {}, langs = (nav.languages && nav.languages.length ? nav.languages : [nav.language || '']).map(x => String(x).toLowerCase());
    let tz = ''; try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch (e) { /* no Intl */ }
    return /^Europe\/(Kiev|Kyiv|Uzhgorod|Zaporozhye|Simferopol)$/.test(tz) || langs.some(l => l.startsWith('uk')) ? 'uk' : 'en';
  }
  function set(l, opts) {
    if (!LANGS[l] && l !== 'src') return false;
    lang = l;
    if (!(opts && opts.noSave) && LANGS[l]) { try { root.localStorage && root.localStorage.setItem(KEY, l); } catch (e) { /* ignore */ } }
    if (root.document && LANGS[l]) root.document.documentElement.lang = l;
    if (!(opts && opts.silent)) listeners.forEach(fn => { try { fn(l); } catch (e) { if (root.console) root.console.error(e); } });
    return true;
  }
  /** Run fn with source strings (used where code classifies its own messages). */
  function inSource(fn) { const p = lang; lang = 'src'; try { return fn(); } finally { lang = p; } }
  /** RegExp matching a source fragment in any language. */
  function re(src, flags) {
    const D = DICT(); let d = D[src];
    if (!d) { const k = Object.keys(D).find(x => x.trim() === src.trim()); if (k) d = D[k]; }
    const alts = [src].concat(d || []).filter(Boolean).map(x => x.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    return new RegExp(alts.join('|'), flags || '');
  }
  /** Apply data-i18n attributes in a DOM subtree. */
  function applyDom(scope) {
    if (!scope || !scope.querySelectorAll) return;
    scope.querySelectorAll('[data-i18n]').forEach(el => { el.innerHTML = ui(el.dataset.i18n); });
    scope.querySelectorAll('[data-i18n-ph]').forEach(el => { el.setAttribute('placeholder', ui(el.dataset.i18nPh)); });
    scope.querySelectorAll('[data-i18n-aria]').forEach(el => { el.setAttribute('aria-label', ui(el.dataset.i18nAria)); });
    scope.querySelectorAll('[data-i18n-title]').forEach(el => { el.setAttribute('title', ui(el.dataset.i18nTitle)); });
  }
  const locale = () => LANGS[lang] ? LANGS[lang].tag : 'en-US';
  const num = (v, opt) => (typeof v === 'number' ? v.toLocaleString(locale(), opt) : v);

  if (root.document) set(detect(), { silent: true }); // saved at once: the answer must not change on the second start
  PCL.I18N = { T, ui, set, get lang() { return lang; }, LANGS, UI, detect, retranslate, inSource, re, applyDom, locale, num, missing, onChange: fn => listeners.push(fn) };
  if (typeof module !== 'undefined' && module.exports) module.exports = PCL.I18N;
})(typeof globalThis !== 'undefined' ? globalThis : this);
