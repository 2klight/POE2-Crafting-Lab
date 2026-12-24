/*
 * Tutorial (5.8.0): a short guided tour of the main screen, opened from the menu ("Обучение").
 * Each step points at a real element of the page (spotlight + a small card next to it); a step whose element is not on
 * the screen (web version: no trade price, no overlay button) is skipped. Nothing is changed in the user's data except:
 * with no item yet, the tour loads the first example item so the cards it explains are visible.
 */
(function (root) {
  'use strict';
  const PCL = root.PCL = root.PCL || {};
  const _T = s => (PCL.I18N ? PCL.I18N.T(s) : s);
  const $ = s => document.querySelector(s);
  const esc = s => String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const STEPS = [
    { title: 'Как пользоваться приложением', text: 'Короткий тур по главному экрану: 1–2 минуты. Листайте кнопками «Далее» и «Назад» или стрелками на клавиатуре; Esc — закрыть.' },
    { sel: '#nbPaste, #raw', title: 'Покажите предмет', text: 'В приложении для Windows хватает одной клавиши: наведите курсор на предмет в игре и нажмите её (по умолчанию Alt+G) — приложение само скопирует предмет. Или нажмите Ctrl+C в игре и Ctrl+V в любом месте этого окна.' },
    { sel: '#itemCard', title: 'Разбор предмета', text: 'Здесь моды предмета: Prefix / Suffix, тир и оценка — оставить (KEEP), заменить (REPLACE) или по ситуации. Мусорные моды (регенерация здоровья и маны, снижение требований к атрибутам, радиус освещения и т. п.) всегда идут на замену.' },
    { sel: '#investBox', title: 'Стоит ли вкладываться', text: 'Оценка заготовки от A до D. A и B — крафтите по плану, C — только дешёвые шаги, D — не тратьте валюту. Рядом — затраты, цена готового предмета и потолок, выше которого крафт уходит в минус.' },
    { sel: '#targetCard', title: 'Цель крафта', text: 'Что должно получиться: какие моды нужны на каждой стороне. Выберите назначение предмета и билд — цель подстроится. Галочка «Останавливаться на целях билда» завершает крафт, когда нужные моды уже есть.' },
    { sel: '#planCard', title: 'План крафта', text: 'Шаги по порядку, с иконками валюты, Essence и Omen. Сделайте первый шаг в игре, снова скопируйте предмет и вставьте — план пересчитается от нового состояния.' },
    { sel: '#priceCard', title: 'Цена на трейде', text: 'Для готового предмета приложение находит похожие на официальном трейде по кнопке «Узнать цену». Сопротивления, атрибуты, жизнь и ману оно ищет суммой (Weighted Sum), как опытный покупатель. «Что искали на трейде» показывает сам запрос.' },
    { sel: '#swapCard', title: 'Проверка замены', text: 'Если мод под вопросом (например, атрибут вместо недостающего сопротивления), приложение сравнивает цены: предмет сейчас, с лучшим модом и без мода — и говорит, окупается ли замена.' },
    { sel: '#mvCard', title: 'Market Valuation', text: 'Сколько стоит предмет сейчас и после плана, во сколько обойдётся крафт и сколько попыток он может занять, оставаясь в плюсе.' },
    { sel: '#settingsBtn', title: 'Настройки', text: 'Горячая клавиша, тема оформления и мини-оверлей: после каждого предмета поверх игры появится маленькое окно со следующим шагом. ✕ скрывает его до следующего предмета.' },
    { sel: '#overlayBtn', title: 'Мини-оверлей вручную', text: 'Эта кнопка открывает окно со следующим шагом поверх игры прямо сейчас.' },
    { sel: '#toolsNav', title: 'Инструменты и гайды', text: 'Слева — курсы валют, симуляторы, поиск модов, экспорт плана и «Лучшие гайды» с проверенными рецептами.' },
    { sel: '#asFab', title: 'Спросите помощника', text: 'Непонятно, зачем нужен шаг или почему не взята другая сфера? Напишите вопрос обычными словами. Не согласны с советом — напишите и это: приложение подготовит сообщение автору.' },
    { sel: '#fbOpen', title: 'Совет неверный?', text: 'Если план кажется ошибочным, нажмите эту кнопку: сохранится отчёт с предметом и планом — его можно отправить автору.' },
    { sel: '[data-tool="today"]', title: 'Что крафтить сегодня', text: 'Рейтинг крафтов: какую Magic-базу купить, сколько максимум за неё платить и как её закончить. Кнопка «Найти базу» открывает готовый поиск на трейде.' },
    { sel: '[data-tool="ledger"]', title: 'Журнал крафтов', text: 'Затраты записываются сами после каждого шага. Впишите цену продажи — увидите настоящую прибыль и какие предметы её приносят.' },
    { title: 'Готово', text: 'Начните с любого предмета из игры. Тур можно открыть снова кнопкой «Обучение» в меню.' }
  ];

  const T = { i: 0, list: [], box: null, spot: null, card: null, prevFocus: null };
  const visible = el => { if (!el) return false; const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && !el.closest('.hidden'); };

  function start() {
    if (T.box) return;
    const ws = $('#workspace'); if (ws && !ws.classList.contains('hidden')) { const h = $('#navHome'); if (h) h.click(); }
    const UI = PCL.UI;
    if (UI && !(UI.state && UI.state.an) && UI.EXAMPLES) { // no item yet: load the first example so the cards exist
      const first = Object.values(UI.EXAMPLES)[0];
      if (first && first[1]) { const raw = $('#raw'); if (raw) raw.value = first[1]; UI.ingest(first[1], 'example'); }
    }
    setTimeout(() => {
      const inTab = s => PCL.Skin && PCL.Skin.state.on && $(s.sel) && $(s.sel).closest('#nbPane') && !$(s.sel).classList.contains('hidden'); // new interface: the card waits behind its tab
      T.list = STEPS.filter(s => !s.sel || visible($(s.sel)) || inTab(s));
      T.i = 0; T.prevFocus = document.activeElement;
      T.box = document.createElement('div'); T.box.className = 'tour'; T.box.setAttribute('role', 'dialog'); T.box.setAttribute('aria-modal', 'true');
      T.box.innerHTML = '<div class="tourspot"></div><div class="tourcard" tabindex="-1"></div>';
      document.body.appendChild(T.box);
      T.spot = T.box.querySelector('.tourspot'); T.card = T.box.querySelector('.tourcard');
      T.box.addEventListener('click', onClick);
      document.addEventListener('keydown', onKey, true);
      window.addEventListener('resize', place); window.addEventListener('scroll', place, true);
      show();
    }, 60);
  }
  function stop() {
    if (!T.box) return;
    document.removeEventListener('keydown', onKey, true);
    window.removeEventListener('resize', place); window.removeEventListener('scroll', place, true);
    T.box.remove(); T.box = null;
    try { localStorage.setItem('pcl-tour-seen', '1'); } catch (e) { /* ignore */ }
    if (T.prevFocus && T.prevFocus.focus) T.prevFocus.focus();
  }
  function show() {
    const s = T.list[T.i]; if (!s) return stop();
    const el = s.sel ? $(s.sel) : null;
    if (el && PCL.Skin) PCL.Skin.reveal(el);
    if (el && el.scrollIntoView) el.scrollIntoView({ block: 'center', behavior: 'auto' });
    const last = T.i === T.list.length - 1;
    T.card.innerHTML = '<small>' + esc(_T('Обучение')) + ' · ' + (T.i + 1) + ' / ' + T.list.length + '</small><h3>' + esc(_T(s.title)) + '</h3><p>' + esc(_T(s.text)) + '</p>' +
      '<div class="tourbtns"><button class="btn ghost mini" data-t="skip">' + esc(last ? _T('Закрыть') : _T('Пропустить')) + '</button><span></span>' +
      (T.i > 0 ? '<button class="btn ghost mini" data-t="back">' + esc(_T('Назад')) + '</button>' : '') +
      '<button class="btn primary mini" data-t="' + (last ? 'skip' : 'next') + '">' + esc(last ? _T('Готово') : _T('Далее')) + '</button></div>';
    place();
    const b = T.card.querySelector('.btn.primary'); if (b) b.focus();
  }
  function place() {
    if (!T.box) return;
    const s = T.list[T.i], el = s && s.sel ? $(s.sel) : null;
    const vw = window.innerWidth, vh = window.innerHeight, cw = Math.min(380, vw - 24);
    T.card.style.width = cw + 'px';
    if (!el || !visible(el)) { // no target: centred card, dimmed page
      T.spot.style.cssText = 'left:50%;top:50%;width:0;height:0';
      T.card.style.left = Math.round((vw - cw) / 2) + 'px'; T.card.style.top = Math.round(vh * 0.28) + 'px';
      return;
    }
    const r = el.getBoundingClientRect(), pad = 6;
    const top = Math.max(4, r.top - pad), left = Math.max(4, r.left - pad), w = Math.min(vw - left - 4, r.width + pad * 2), h = Math.min(vh - top - 4, r.height + pad * 2);
    T.spot.style.cssText = 'left:' + left + 'px;top:' + top + 'px;width:' + w + 'px;height:' + h + 'px';
    const ch = T.card.offsetHeight || 180;
    let x = r.right + 14, y = Math.max(12, Math.min(vh - ch - 12, r.top));
    if (x + cw > vw - 12 && r.left - cw - 14 >= 12) x = r.left - cw - 14; // no room on the right: on the left
    else if (x + cw > vw - 12) { x = Math.max(12, Math.min(vw - cw - 12, r.left)); y = r.bottom + 14 + ch < vh ? r.bottom + 14 : Math.max(12, r.top - ch - 14); }
    if (y < 12 || y + ch > vh - 12) y = Math.max(12, vh - ch - 12);
    T.card.style.left = Math.round(x) + 'px'; T.card.style.top = Math.round(y) + 'px';
  }
  function go(d) { T.i = Math.max(0, Math.min(T.list.length - 1, T.i + d)); show(); }
  function onClick(e) {
    const b = e.target.closest && e.target.closest('[data-t]'); if (!b) return;
    const t = b.getAttribute('data-t'); if (t === 'next') go(1); else if (t === 'back') go(-1); else stop();
  }
  function onKey(e) {
    if (!T.box) return;
    if (e.key === 'Escape') { e.preventDefault(); stop(); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); if (T.i < T.list.length - 1) go(1); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); go(-1); }
  }
  if (typeof document !== 'undefined') document.addEventListener('click', e => { if (e.target && e.target.closest && e.target.closest('#tourBtn')) start(); });
  PCL.Tutorial = { start, stop, STEPS, _state: T };
})(typeof globalThis !== 'undefined' ? globalThis : this);
