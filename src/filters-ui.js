/* PoE2 Crafting Lab — the "Loot filters" page (7.8.0). Draws lootfilters.js; every button is a plain link to the page of the author. */
(function (root) {
  'use strict';
  if (typeof document === 'undefined') return;
  const PCL = root.PCL, F = PCL.LootFilters, UI = PCL.UI; if (!F || !UI) return;
  const esc = UI.esc, KEY = 'pcl-filter-stage', LL = o => (PCL.I18N && PCL.I18N.lang === 'uk' ? o.uk : o.en), X = (uk, en) => LL({ uk, en });
  const ico = id => '<svg class="ico" aria-hidden="true" focusable="false"><use href="#i-' + id + '"/></svg>';
  const M = { stage: (() => { try { const s = localStorage.getItem(KEY); return F.STAGES.some(x => x.id === s) ? s : null; } catch (e) { return null; } })() };

  const link = (f, cls, text) => '<a class="btn mini ' + cls + '" href="' + esc(F.url(f)) + '" target="_blank" rel="noopener noreferrer" aria-label="' + esc(text + ': ' + f.name) + '"><span>' + esc(text) + '</span>' + ico('external') + '</a>';
  const names = F.LADDER.map(x => x.name);
  const pips = s => (s === null ? '' : '<span class="lfpips" title="' + esc(X('Суворість: ', 'Strictness: ') + names[s]) + '" role="img" aria-label="' + esc(X('Суворість ', 'Strictness ') + (s + 1) + X(' з 7', ' of 7')) + '">' + names.map((_, i) => '<i class="' + (i <= s ? 'f' : '') + '"></i>').join('') + '</span>');
  const date = d => { const p = d.split('-'); return PCL.I18N && PCL.I18N.lang === 'uk' ? p[2] + '.' + p[1] : new Date(d + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric' }); };
  const meta = f => '<small class="lfmeta">' + esc(f.by) + ' · ' + esc(F.short(f.followers)) + ' ' + esc(X('підписників', 'followers')) + (f.updated ? ' · ' + esc(X('оновлено ', 'updated ') + date(f.updated)) : '') + '</small>';

  function render(el) {
    const st = F.STAGES.find(s => s.id === M.stage), fits = f => !st || (f.stages || []).includes(st.id), rec = st ? st.level : F.LADDER.find(x => x.start).s;
    const authors = F.AUTHORS.filter(fits), klass = !st || ['first', 'campaign'].includes(st.id);
    el.innerHTML = '<p class="muted lfintro">' + esc(X('Лут-фільтр ховає сміття на землі й підсвічує дороге. Виберіть, де ви зараз у грі, і візьміть відповідний. Фільтри безкоштовні, посилання ведуть на сторінки авторів.', 'A loot filter hides junk on the ground and highlights what is valuable. Choose where you are in the game and take the one that fits. The filters are free, and the links go to the pages of their authors.')) + '</p>' +
      '<div class="lfstages" role="group" aria-label="' + esc(X('Де ви зараз у грі', 'Where you are in the game')) + '">' + F.STAGES.map(s => '<button type="button" class="chip' + (M.stage === s.id ? ' on' : '') + '" data-stage="' + s.id + '" aria-pressed="' + (M.stage === s.id) + '">' + esc(LL(s.name)) + '</button>').join('') + '</div>' +

      '<h3 class="lfh">' + esc(X('Від найм\'якшого до найсуворішого', 'From the softest to the strictest')) + '</h3><p class="muted small">' + esc(X('Сім рівнів одного фільтра від NeverSink. Його беруть найчастіше, і він оновлений під 1.0.', 'Seven levels of one filter by NeverSink. It is the most used one, and it is updated for 1.0.')) + '</p>' +
      '<ol class="lfladder">' + F.LADDER.map(f => '<li class="' + (f.s === rec ? 'rec' : '') + '"><span class="lfplate">' + esc(f.name) + '</span>' + pips(f.s) + '<p>' + (f.s === rec ? '<b>' + esc(st ? X('Вам зараз підійде цей.', 'This one fits you now.') : X('Почніть з цього.', 'Start with this one.')) + '</b> ' : '') + esc(LL(f.note)) + '</p><small class="lfmeta">' + esc(F.short(f.followers)) + ' ' + esc(X('підписників', 'followers')) + '</small>' + link(f, f.s === rec ? 'primary' : '', X('Відкрити', 'Open')) + '</li>').join('') + '</ol>' +

      '<h3 class="lfh">' + esc(X('Фільтри гравців і стримерів', 'Filters by players and streamers')) + (st ? '<button type="button" class="chip ghost" data-stage="">' + esc(X('Показати всі', 'Show all')) + '</button>' : '') + '</h3>' +
      '<div class="lfgrid">' + authors.map(f => '<article class="gcard lfcard"><span class="lfplate">' + esc(f.name) + '</span>' + pips(f.s) + '<p>' + esc(LL(f.note)) + '</p>' + meta(f) + link(f, '', X('Відкрити', 'Open')) + '</article>').join('') + '</div>' +

      (klass ? '<h3 class="lfh">' + esc(X('Кампанія під ваш клас', 'Campaign filters for your class')) + '</h3><p class="muted small">' + esc(X('Автори налаштували їх під один клас або зброю. На картах перейдіть на звичайний фільтр.', 'Their authors tuned them for one class or weapon. Switch to an ordinary filter for maps.')) + '</p><ul class="lflist">' +
        F.CLASSES.map(f => '<li><b>' + esc(LL(f.tag)) + '</b><span>' + esc(f.name) + meta(f) + (f.note ? '<small>' + esc(LL(f.note)) + '</small>' : '') + '</span>' + link(f, '', X('Відкрити', 'Open')) + '</li>').join('') + '</ul>' : '') +

      '<h3 class="lfh">' + esc(X('Сайти, де фільтр можна змінити або скласти свій', 'Sites to change a filter or build your own')) + '</h3><div class="lfgrid sites">' + F.SITES.map(f => '<article class="gcard lfcard' + (f.main ? ' main' : '') + '"><h4>' + esc(f.name) + '</h4><p>' + esc(LL(f.note)) + '</p>' + link(f, f.main ? 'primary' : '', X('Перейти', 'Go to the site')) + '</article>').join('') + '</div>' +

      '<h3 class="lfh">' + esc(X('Як увімкнути фільтр', 'How to switch a filter on')) + '</h3><ol class="lfsteps">' + F.STEPS.map(s => '<li>' + esc(LL(s)) + '</li>').join('') + '</ol><ul class="lftips">' + F.TIPS.map(s => '<li>' + esc(LL(s)) + '</li>').join('') + '</ul>' +
      '<p class="muted small">' + esc(X('Сторінки фільтрів перевірено 25.12.2026, числа підписників за той самий день. Фільтри належать їхнім авторам.', 'The pages of the filters were checked on 25 December 2026, and the follower numbers are from the same day. The filters belong to their authors.')) + '</p>';
    el.querySelectorAll('[data-stage]').forEach(b => b.addEventListener('click', () => {
      const v = b.dataset.stage || null; M.stage = v === M.stage ? null : v; try { if (M.stage) localStorage.setItem(KEY, M.stage); else localStorage.removeItem(KEY); } catch (e) { /* the choice lives in this window only */ }
      render(el); const n = el.querySelector('.lfstages [data-stage="' + (v || F.STAGES[0].id) + '"]'); if (n) n.focus({ preventScroll: true });
    }));
  }
  PCL.FiltersUI = { render, state: M };
})(typeof globalThis !== 'undefined' ? globalThis : this);
