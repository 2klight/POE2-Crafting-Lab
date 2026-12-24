/* PoE2 Crafting Lab — loot filters (7.8.0): a checked list with links, from the softest to the strictest.
 * Every filter was opened on its official page (pathofexile2.com/item-filter/…) on 2026-12-25: name, author, version, date, the
 * strictness written in its own header. Followers are the numbers of that day. Notes are the app's own short wording. The app does not
 * copy, change or download any filter: it only links to the page of the author. */
(function (root) {
  'use strict';
  const PCL = root.PCL = root.PCL || {};
  const CHECKED = '2026-12-25', PAGE = 'https://pathofexile2.com/item-filter/';
  const L = (uk, en) => ({ uk, en });

  // Where the player is now → the level of the main filter that fits
  const STAGES = [
    { id: 'first', level: 0, name: L('Перший персонаж', 'First character') },
    { id: 'campaign', level: 2, name: L('Кампанія', 'Campaign') },
    { id: 'maps', level: 3, name: L('Перші карти', 'Early maps') },
    { id: 'late', level: 4, name: L('Пізні карти', 'Late maps') },
    { id: 'farm', level: 5, name: L('Швидкий фарм', 'Fast farming') }
  ];

  /** One author, seven levels: the only family that covers the whole way, so it is the scale of the page. */
  const LADDER = [
    { id: 'LnlDQocB', s: 0, name: 'Soft', stages: ['first'], followers: 280000, note: L('Показує майже все. Добре, поки ви ще вчитеся, що чого варте.', 'Shows almost everything. Good while you are still learning what is worth picking up.') },
    { id: '2gQ1Mofj', s: 1, name: 'Regular', stages: ['first', 'campaign'], followers: 620000, note: L('Трохи менше сміття на землі. Для початку кампанії.', 'A little less junk on the ground. For the start of the campaign.') },
    { id: 'ER174xSj', s: 2, name: 'Semi-Strict', stages: ['campaign'], followers: 1199000, start: true, note: L('Автор радить його новачкам. Вистачить на всю кампанію і перші карти.', 'The author recommends it to beginners. Enough for the whole campaign and the first maps.') },
    { id: 'XjNoVxsq', s: 3, name: 'Strict', stages: ['maps'], followers: 679000, note: L('Для перших карт, коли ваше спорядження вже краще за кампанійне.', 'For early maps, once your gear is better than what the campaign gave you.') },
    { id: 'nN3jOauR', s: 4, name: 'Very Strict', stages: ['late'], followers: 556000, note: L('Для середніх і пізніх карт. Під час прокачування не вмикайте: сховає речі, які вам ще потрібні.', 'For middle and late maps. Do not level with it: it hides things you still need.') },
    { id: 'A2Oe47SM', s: 5, name: 'Uber Strict', stages: ['farm'], followers: 475000, note: L('Для швидкого фарму із сильним спорядженням. Дрібницю вже не видно.', 'For fast farming with strong gear. Small change is no longer shown.') },
    { id: '4pQrzmUJ', s: 6, name: 'Uber Plus Strict', stages: ['farm'], followers: 403000, note: L('Найсуворіший. Для карт, де лута стільки, що важливе лише дороге.', 'The strictest. For maps with so much loot that only the valuable part matters.') }
  ];

  // Filters by players and streamers. `s`: the strictness from the header of the filter; the author may have changed the rest.
  const AUTHORS = [
    { id: '0WKn7XS0', name: '9L LeagueStart-Soft', by: 'Mr9LivesTwitch', s: 0, stages: ['first', 'campaign'], updated: '2026-12-24', followers: 18600, note: L('М\'який старт ліги, підходить і для SSF. Темний стиль.', 'A soft league start, also fits SSF. Dark style.') },
    { id: 'rXevKLIX', name: 'Early Mapping', by: 'fubgun', s: 2, stages: ['maps'], updated: '2026-12-17', followers: 149000, note: L('Перехід з кампанії на карти від стримера Fubgun.', 'The step from the campaign to maps, by the streamer Fubgun.') },
    { id: 'O0K3vZHE', name: 'AnimePrincess Endgame', by: 'xsnowingx', s: 2, stages: ['maps', 'late'], updated: '2026-12-22', followers: 21000, note: L('Карти без надмірної суворості.', 'Maps without being too strict.') },
    { id: 'pgrYZ6uQ', name: 'Madara endgame mapping', by: 'Madara', s: 2, stages: ['maps', 'late'], updated: '2026-12-24', followers: 13100, note: L('Карти на основі Semi-Strict, оновлюється часто.', 'Maps on a Semi-Strict base, updated often.') },
    { id: 'MNqaRoC0', name: 'endgamus', by: 'IMBOTASHER_FEMENIST', s: 3, stages: ['campaign', 'maps'], updated: '2026-12-24', followers: 38500, note: L('Автор пише, що фільтр показує все і годиться навіть для актів. Опис і відеогайд російською.', 'The author says it shows everything and works even for the acts. Description and video guide in Russian.') },
    { id: '78xalnfP', name: '9L Strict', by: 'Mr9LivesTwitch', s: 3, stages: ['maps'], updated: '2026-12-24', followers: 16800, note: L('Суворий, але показує всі рідкісні речі. Темний стиль.', 'Strict, but shows every rare item. Dark style.') },
    { id: 'ER9VxPHj', name: 'cdr2-end-strict', by: 'cdrpoe', s: 3, stages: ['maps', 'late'], updated: '2026-12-24', followers: 6600, note: L('Для вейстоунів приблизно до 14 рівня. Ховає погане спорядження, решту майже не чіпає.', 'For waystones up to about tier 14. Hides bad gear and leaves nearly everything else.') },
    { id: 'vpoRlpHJ', name: 'Endgame Mapping', by: 'fubgun', s: 4, stages: ['late'], updated: '2026-12-24', followers: 201000, note: L('Найпопулярніший авторський фільтр для пізніх карт.', 'The most followed author filter for late maps.') },
    { id: 'YP1pMltR', name: 'Uber-Strict Filter', by: 'fubgun', s: 5, stages: ['farm'], updated: '2026-12-24', followers: 79900, note: L('Для дуже швидких карт: лишається тільки дороге.', 'For very fast maps: only the valuable drops stay.') },
    { id: 'LQqZXdTB', name: '9L UberStrict', by: 'Mr9LivesTwitch', s: 5, stages: ['farm'], updated: '2026-12-24', followers: 5400, note: L('Ховає більшість рідкісних речей, але біжутерію показує.', 'Hides most rare items but still shows jewellery.') },
    { id: '3r48V1IX', name: '6-highEnd POE2', by: 'seominugi', s: null, stages: ['late', 'farm'], updated: '2026-12-24', followers: 50200, note: L('Шостий рівень популярної корейської серії. Опис корейською, ціни з poe.ninja та обмінника гри.', 'Level six of a popular Korean series. Description in Korean, prices from poe.ninja and the in-game exchange.') }
  ];

  // Campaign filters that highlight the gear of one weapon or class
  const CLASSES = [
    { id: 'orPBmkto', name: 'Fubgun Bow Campaign', by: 'fubgun', s: 2, updated: '2026-12-19', followers: 145000, tag: L('Лук', 'Bow') },
    { id: 'Xj0MOxsq', name: 'Animeprincess Spellcaster Lvling', by: 'xsnowingx', s: 2, updated: '2026-12-18', followers: 57000, tag: L('Заклинання', 'Spells') },
    { id: 'LNrnWKcB', name: 'Fubgun Shadow Campaign', by: 'fubgun', s: 2, updated: '2026-12-17', followers: 46900, tag: L('Shadow', 'Shadow') },
    { id: 'Oep6PJCE', name: 'Pohx Merc Campaign', by: 'Pohx', s: 2, updated: '2026-12-17', followers: 11400, tag: L('Mercenary', 'Mercenary') },
    { id: '7z6Yz3CP', name: 'Shadow Campaign n Endgame', by: 'GuyThatDies', s: 2, updated: '2026-12-17', followers: 9800, tag: L('Shadow', 'Shadow') },
    { id: 'vpmMKeHJ', name: 'level2-spear', by: 'cdrpoe', s: 2, updated: '2026-12-24', followers: 7200, tag: L('Спис і баклер', 'Spear and buckler'), note: L('Озвучує речі голосом. Звуки працюють лише на ПК.', 'Speaks the item names. The sounds work on PC only.') },
    { id: 'YeJ3xjhR', name: 'Madara Duelist Leveling', by: 'Madara', s: 2, updated: '2026-12-17', followers: 5100, tag: L('Duelist', 'Duelist') },
    { id: '7zqaZatP', name: 'Fubgun Spear Campaign', by: 'fubgun', s: 2, updated: '2026-12-18', followers: 4500, tag: L('Спис', 'Spear') }
  ];

  const SITES = [
    { id: 'filterblade', name: 'FilterBlade', url: 'https://www.filterblade.xyz/?game=Poe2', main: true, note: L('Сайт автора NeverSink. Виберіть суворість, підлаштуйте кольори та звуки або натисніть Auto-Adjust, щоб фільтр підібрався під вашого персонажа.', 'The site of NeverSink\'s author. Pick a strictness, change colours and sounds, or press Auto-Adjust to fit the filter to your character.') },
    { id: 'poe2filter', name: 'poe2filter.com', url: 'https://poe2filter.com/', note: L('Свій фільтр з нуля: шість готових етапів від початку кампанії до пізньої гри й докладні правила. Стиль близький до звичайного вигляду гри.', 'Your own filter from scratch: six ready stages from the early campaign to the late endgame, and detailed rules. The style stays close to the look of the game.') },
    { id: 'poe2filters', name: 'poe2filters.com', url: 'https://poe2filters.com/filters', note: L('Сотні готових стилів на вибір: спокійні, яскраві, для людей з дальтонізмом. Можна вибрати клас, звуки й розмір тексту.', 'Hundreds of ready looks: calm, bright, colour-blind safe. You can choose the class, the sounds and the text size.') },
    { id: 'official', name: 'Item Filters', url: 'https://pathofexile2.com/item-filter/ladder', note: L('Офіційний рейтинг фільтрів на сайті гри: усі відкриті фільтри за кількістю підписників.', 'The official list on the site of the game: every public filter by the number of followers.') },
    { id: 'github', name: 'NeverSink · GitHub', url: 'https://github.com/NeverSinkDev/NeverSink-Filter-for-PoE2', note: L('Файли фільтра NeverSink і додаткові стилі. Для тих, хто ставить фільтр файлом.', 'The files of NeverSink\'s filter and extra styles. For those who install a filter as a file.') }
  ];

  const STEPS = [
    L('Відкрийте сторінку фільтра кнопкою тут і увійдіть у свій акаунт Path of Exile.', 'Open the page of a filter with a button here and sign in to your Path of Exile account.'),
    L('Натисніть Follow. Фільтр додасться до акаунта і далі оновлюватиметься сам.', 'Press Follow. The filter is added to your account and then updates by itself.'),
    L('Перезапустіть гру, відкрийте Options і виберіть його в Item Filter.', 'Restart the game, open Options and choose it under Item Filter.')
  ];
  const TIPS = [
    L('Не качайтеся на Very Strict і суворіших: вони ховають речі, які вам ще потрібні.', 'Do not level on Very Strict or above: they hide things you still need.'),
    L('Брали фільтр файлом до 16 грудня 2026? Візьміть свіжий: патч 1.0.0c перейменував кілька матеріалів, і старий файл може видати помилку.', 'Got a filter as a file before 16 December 2026? Take a fresh one: patch 1.0.0c renamed several materials, and an old file may give an error.'),
    L('На PlayStation та Xbox файли не працюють. Там підходить тільки Follow або синхронізація з сайту.', 'Files do not work on PlayStation and Xbox. Only Follow or a sync from a site works there.')
  ];

  const url = f => f.url || PAGE + f.id;
  /** Followers for people: 1.2M, 620K, 9.8K. */
  const short = n => (n >= 1e6 ? (Math.round(n / 1e5) / 10) + 'M' : n >= 1e5 ? Math.round(n / 1e3) + 'K' : (Math.round(n / 100) / 10) + 'K');
  const LootFilters = { CHECKED, PAGE, STAGES, LADDER, AUTHORS, CLASSES, SITES, STEPS, TIPS, url, short };
  PCL.LootFilters = LootFilters;
  if (typeof module !== 'undefined' && module.exports) module.exports = LootFilters;
})(typeof globalThis !== 'undefined' ? globalThis : this);
