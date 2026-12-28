/* PoE2 Crafting Lab — Settings (hotkey, colour palette, reset) and the clipboard hotkey pipeline.
 * Desktop (Windows launcher): the global hotkey is registered by the app's own process (RegisterHotKey); after a
 * press the app copies the item in the game (one key press of the player = one copy; can be switched off), reads the
 * clipboard once and sends the text here over /api/events. Browser-only: the same
 * combination works while this page has focus (the browser cannot register system-wide keys).
 * Settings are stored in localStorage and, in the desktop app, in settings.json (kept across updates).
 */
(function (root) {
  'use strict';
  const _T = s => (globalThis.PCL && globalThis.PCL.I18N ? globalThis.PCL.I18N.T(s) : s);
  if (typeof document === 'undefined') return;
  const PCL = root.PCL, UI = PCL.UI;
  if (!UI) return;
  const S = UI.state, esc = UI.esc, $ = s => document.querySelector(s);
  const KEY = 'pcl-settings-v1';
  const DEFAULTS = { hotkey: 'Alt+G', autoCopy: true, theme: 'workshop', bringToFront: true, overlay: false, tradeAuto: false, colors: null, ui: 'new', snow: 'auto' };
  const THEMES = [
    { id: 'workshop', name: 'Workshop Green' },
    { id: 'amber', name: 'Dark Amber' },
    { id: 'blue', name: 'Dark Blue' }
  ];
  const Pal = PCL.Palette, themeOk = t => t === 'custom' || THEMES.some(x => x.id === t);
  const PARTS = () => ({ accent: _T('Акцент'), bg: _T('Фон'), text: _T('Текст'), good: _T('Успех'), bad: _T('Опасность'), info: _T('Подсказки') });
  const RESERVED = ['Ctrl+C', 'Ctrl+V', 'Ctrl+X', 'Ctrl+A', 'Ctrl+Z', 'Ctrl+Y', 'Ctrl+Alt+C', 'Alt+F4', 'Ctrl+Alt+Delete', 'Ctrl+Shift+Esc', 'Win+L', 'Win+D', 'Win+R', 'Win+E', 'Win+V', 'Win+Shift+S', 'Alt+Space', 'Alt+Enter'];
  /** Settings from before 7.2.0 with the old default key move to the new one; a key of the user's own stays (same rule in the service). */
  const moved = v => (v.autoCopy === undefined && v.hotkey === 'Ctrl+Shift+V' ? Object.assign({}, v, { hotkey: DEFAULTS.hotkey }) : v);
  const read = () => { try { return Object.assign({}, DEFAULTS, moved(JSON.parse(localStorage.getItem(KEY) || '{}'))); } catch (e) { return Object.assign({}, DEFAULTS); } };
  /** ui.js asks S.autoTrade before every search it would start by itself. */
  const syncTrade = v => { const on = !!v.tradeAuto; if (S.autoTrade === on) return; S.autoTrade = on; if (on && S.rev) UI.recompute(); };
  const write = v => { syncTrade(v); try { localStorage.setItem(KEY, JSON.stringify(v)); } catch (e) { /* storage off: settings.json still keeps them in the desktop app */ } };
  const ST = { saved: read(), hotkey: { combo: read().hotkey, status: 'unsupported', global: false }, draft: null, recording: false };

  // ------------------------------------------------------------------ combos
  const KEYNAME = e => {
    const c = e.code || '';
    if (/^Key[A-Z]$/.test(c)) return c.slice(3);
    if (/^Digit[0-9]$/.test(c)) return c.slice(5);
    if (/^F([1-9]|1[0-9]|2[0-4])$/.test(c)) return c;
    if (/^Numpad[0-9]$/.test(c)) return c;
    return { Space: 'Space', PageUp: 'PageUp', PageDown: 'PageDown', End: 'End', Home: 'Home', Insert: 'Insert', Delete: 'Delete', Pause: 'Pause', ScrollLock: 'ScrollLock',
      Backquote: 'Backquote', Minus: 'Minus', Equal: 'Equal', BracketLeft: 'BracketLeft', BracketRight: 'BracketRight', Backslash: 'Backslash', Semicolon: 'Semicolon',
      Quote: 'Quote', Comma: 'Comma', Period: 'Period', Slash: 'Slash' }[c] || null;
  };
  function comboOf(e) {
    const k = KEYNAME(e); if (!k) return null;
    return [e.ctrlKey && 'Ctrl', e.altKey && 'Alt', e.shiftKey && 'Shift', e.metaKey && 'Win', k].filter(Boolean).join('+');
  }
  /** "" or an error code — the same rules as the desktop service (windows/internal/service/hotkey.go). */
  function validate(combo) {
    if (!combo) return 'no_key';
    if (RESERVED.includes(combo)) return 'reserved';
    const parts = combo.split('+'), key = parts[parts.length - 1], mods = parts.slice(0, -1);
    const alone = /^F\d+$/.test(key) || key === 'Pause' || key === 'ScrollLock';
    if (!alone && !mods.some(m => m === 'Ctrl' || m === 'Alt' || m === 'Win')) return 'need_modifier';
    return '';
  }
  const ERR = () => ({ reserved: _T('Эта комбинация занята системой или игрой (копирование предмета, вставка, закрытие окна).'), need_modifier: _T('Нужен модификатор: Ctrl, Alt или Win (F1–F24 можно без него).'),
    no_key: _T('Нажмите клавишу вместе с модификатором.'), conflict: _T('Комбинация уже занята другой программой — выберите другую.'), unknown_key: _T('Эту клавишу назначить нельзя.') });
  const STATUS = () => ({ active: ['okpill', _T('работает'), _T('работает во всех окнах, даже когда приложение свёрнуто')], conflict: ['warnpill', _T('занята'), _T('занята другой программой')],
    not_registered: ['warnpill', _T('не работает'), _T('Windows не зарегистрировал комбинацию')], unsupported: ['mutedpill', _T('только здесь'), _T('глобальная клавиша работает в приложении для Windows; здесь — только пока окно активно')] });

  // ------------------------------------------------------------------ theme
  function applyTheme(t, colors) {
    const id = themeOk(t) ? t : 'workshop', el = document.documentElement;
    for (const k of ST.own || []) el.style.removeProperty(k);
    ST.own = []; el.style.colorScheme = '';
    if (id === 'workshop') el.removeAttribute('data-theme'); else el.setAttribute('data-theme', id);
    if (id === 'custom') { const c = Pal.normal(colors), tk = Pal.tokens(c); ST.own = Object.keys(tk); for (const k of ST.own) el.style.setProperty(k, tk[k]); el.style.colorScheme = Pal.isLight(c) ? 'light' : 'dark'; }
    const m = document.querySelector('meta[name="theme-color"]');
    if (m) m.setAttribute('content', getComputedStyle(document.documentElement).getPropertyValue('--n06').trim() || '#0c1411');
  }

  /** Interface and colours together: both are previewed while the dialog is open and go back on Cancel. */
  function look(v) { applyTheme(v.theme, v.colors); if (PCL.Skin) PCL.Skin.apply(v.ui); snow(v); }
  /** 7.4.0, the winter look: 'auto' = on in December and January; the user's own choice ('on' | 'off') always wins. The overlay window stays plain. */
  const snowOn = v => v.snow === 'on' || (v.snow !== 'off' && [11, 0].includes(new Date().getMonth()));
  function snow(v) { document.documentElement.toggleAttribute('data-snow', snowOn(v) && !UI.compact); }

  // ------------------------------------------------------------------ service
  const svc = () => S.svc;
  async function api(path, body) {
    const r = await fetch(path, { method: body === undefined ? 'GET' : 'POST', headers: { 'X-PCL-Token': svc().token, 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body), cache: 'no-store' });
    const j = await r.json().catch(() => ({}));
    return { ok: r.ok, code: r.status, j };
  }
  async function loadService() {
    if (!svc()) return;
    try {
      const { ok, j } = await api('/api/settings');
      if (!ok) return;
      ST.saved = Object.assign({}, ST.saved, j.settings); ST.hotkey = j.hotkey; write(ST.saved); look(ST.saved); renderStatus();
    } catch (e) { /* service unreachable: local settings stay */ }
  }

  // ------------------------------------------------------------------ clipboard events (hotkey → page)
  function report(r) {
    const msg = { rejected: _T('Текст не распознан как предмет — предыдущий предмет остаётся текущим.'), duplicate: _T('Тот же предмет — изменений нет.'), 'unchanged-model': _T('Предмет распознан (изменения без влияния на крафт).') }[r && r.status];
    UI.toast(msg || (r && r.revision ? _T('Предмет распознан · ревизия #') + r.revision.seq : _T('Предмет распознан')));
  }
  function handleClip(ev) {
    if (!ev) return;
    if (ev.status !== 'item' && KC.dlg) { keyHint(ev.status); return; }
    if (ev.status === 'item') { report(UI.take(ev.text, 'hotkey')); return; }
    UI.toast({ empty: _T('Буфер обмена пуст — скопируйте предмет в игре (Ctrl+C) и нажмите клавишу снова.'), not_copied: _T('Игра ничего не скопировала — наведите курсор на предмет и нажмите клавишу ещё раз.'), not_item: _T('В буфере не предмет PoE 2 — наведите на предмет в игре и нажмите Ctrl+C.'),
      error: _T('Буфер обмена занят — нажмите клавишу ещё раз.') }[ev.status] || _T('Буфер обмена пуст'));
  }
  function startEvents() {
    if (!svc() || typeof EventSource === 'undefined') return;
    const es = new EventSource('/api/events?token=' + encodeURIComponent(svc().token));
    es.addEventListener('clip', e => { try { handleClip(JSON.parse(e.data)); } catch (err) { console.error(err); } });
    api('/api/clip/pending').then(r => { if (r.ok && r.j.event) handleClip(r.j.event); else if (UI.compact) return api('/api/clip/last').then(x => { if (x.ok && x.j.event) handleClip(x.j.event); }); }).catch(() => {});
  }
  // In-page shortcut (browser version, or when the global key could not be registered).
  document.addEventListener('keydown', e => {
    if (ST.recording) return;
    if (ST.hotkey.status === 'active') return; // the system delivers it as a global hotkey instead
    const c = comboOf(e);
    if (c && c === ST.saved.hotkey) { e.preventDefault(); UI.readClipboard(false); }
  });

  // ------------------------------------------------------------------ 7.2.1: "press Alt+G" on the first start and after an update
  // The first thing on a dimmed page: point at an item, press the key. It closes by itself when the key worked, and at any
  // time with the button, the cross, Esc or a click beside it: somebody may only want to look something up.
  const KC = { dlg: null, done: null, timer: 0 }, KCKEY = 'pcl-key-check';
  const ver = t => { const m = /^(\d+)\.(\d+)\.(\d+)/.exec(String(t || '')); return m ? m[1] * 1e6 + m[2] * 1e3 + Number(m[3]) : 0; };
  function keyCheck(done) {
    const cur = (PCL.BUILD || {}).appVersion; let seen = ''; try { seen = localStorage.getItem(KCKEY); } catch (e) { return done(); }
    const taken = ST.hotkey.status === 'conflict' || ST.hotkey.status === 'not_registered';
    if (!cur || ver(seen) >= ver(cur) || ST.saved.autoCopy === false || !(oneKey() || taken)) return done();
    const d = document.createElement('dialog'); d.id = 'keyDlg'; d.className = 'keydlg'; d.setAttribute('aria-labelledby', 'keyTitle'); KC.dlg = d; KC.done = done;
    const keys = ST.saved.hotkey.split('+').map(k => '<kbd>' + esc(k) + '</kbd>').join('<i>+</i>');
    d.innerHTML = '<button type="button" class="keyx" data-k="close" aria-label="' + esc(_T('Закрыть')) + '"><svg class="ico" aria-hidden="true" focusable="false"><use href="#i-x"/></svg></button>' +
      '<h2 id="keyTitle" tabindex="-1" autofocus>' + esc(taken ? _T('Клавиша занята другой программой') : _T('Наведите на предмет в игре и нажмите')) + '</h2><div class="keycaps">' + keys + '</div>' +
      '<p id="keyMsg" role="status">' + esc(taken ? _T('Выберите другую, и предметы будут добавляться одним нажатием.') : _T('Приложение само скопирует предмет и покажет план.')) + '</p>' +
      (taken ? '<button type="button" class="btn primary" data-k="set">' + esc(_T('Выбрать другую клавишу')) + '</button>' : '') +
      '<button type="button" class="btn ghost" data-k="close">' + esc(_T('Не сейчас, просто посмотреть')) + '</button>';
    d.addEventListener('click', e => { const b = e.target.closest('[data-k]'); if (e.target === d || b) { d.close(); if (b && b.dataset.k === 'set') openDlg(); } });
    d.addEventListener('close', () => { clearTimeout(KC.timer); try { localStorage.setItem(KCKEY, cur); } catch (e) { /* asked again next time */ } d.remove(); KC.dlg = null; const f = KC.done; KC.done = null; if (f && !$('#settingsDlg').open) setTimeout(f, 0); });
    document.body.appendChild(d); try { d.showModal(); } catch (e) { d.remove(); KC.dlg = null; done(); }
  }
  function keyHint(status) {
    const m = $('#keyMsg'); if (!m) return; KC.dlg.classList.add('hint');
    m.textContent = status === 'not_copied' ? _T('Клавиша работает, но игра ничего не скопировала. Наведите курсор прямо на предмет и нажмите ещё раз. Если не помогает, запустите игру без прав администратора.')
      : status === 'error' ? _T('Буфер обмена занят — нажмите клавишу ещё раз.') : _T('Клавиша работает. Теперь перейдите в игру, наведите курсор на предмет и нажмите её там.');
  }
  document.addEventListener('pcl-took', e => {
    if (!KC.dlg) return; if (e.detail !== 'hotkey') { KC.dlg.close(); return; }
    KC.dlg.classList.remove('hint'); KC.dlg.classList.add('ok'); $('#keyTitle').textContent = _T('Работает!'); $('#keyMsg').textContent = _T('Предмет уже в приложении. После каждого шага просто нажимайте эту клавишу.'); KC.dlg.querySelector('.btn.ghost').textContent = _T('Готово');
    KC.timer = setTimeout(() => { if (KC.dlg) KC.dlg.close(); }, 2200);
  });

  // ------------------------------------------------------------------ dialog
  /** true: one key in the game does everything (desktop app, key registered, copying allowed). */
  const oneKey = () => ST.hotkey.status === 'active' && ST.saved.autoCopy !== false;
  function renderStatus() {
    const el = $('#hkStatusChip'); if (el) { const s = STATUS()[ST.hotkey.status] || STATUS().unsupported; el.className = s[0]; el.textContent = s[1]; el.title = s[2]; }
    const k = $('#hkHeader'); if (k) k.textContent = ST.saved.hotkey;
    const cp = $('#clipPaste'); if (cp && !UI.compact) cp.title = PCL.I18N.ui('clip.title') + ' · Ctrl+V';
    const raw = $('#raw'); if (raw) raw.placeholder = oneKey() ? _T('Наведите на предмет в игре и нажмите ') + ST.saved.hotkey + _T('. Или скопируйте его (Ctrl+C) и вставьте в этом окне (Ctrl+V).') : PCL.I18N.ui('item.placeholder');
    document.dispatchEvent(new CustomEvent('pcl-hotkey'));
  }
  function render() {
    const d = ST.draft, st = STATUS()[ST.hotkey.status] || STATUS().unsupported;
    const err = d.err ? '<p class="errt" id="hkErr">' + esc(ERR()[d.err] || d.err) + '</p>' : '';
    $('#settingsBody').innerHTML =
      '<section class="setsec"><h3>' + esc(_T('Клавиша для предмета')) + '</h3>' +
      '<p class="muted">' + esc(svc() && d.autoCopy !== false ? _T('Наведите курсор на предмет в игре и нажмите эту клавишу: приложение само скопирует предмет и покажет план.') : _T('Скопируйте предмет в игре (Ctrl+C) и нажмите эту комбинацию: приложение прочитает буфер обмена и пересчитает план.')) + '</p>' +
      '<div class="hkrow"><span class="muted">' + esc(_T('Сейчас')) + '</span> <kbd id="hkCurrent">' + esc(ST.saved.hotkey) + '</kbd> <span class="' + st[0] + '" id="hkStatus">' + esc(st[1]) + '</span> <span class="muted small">' + esc(st[2]) + '</span></div>' +
      '<div class="hkrow"><span class="muted">' + esc(_T('Новая')) + '</span> <kbd id="hkNew" class="' + (ST.recording ? 'rec' : '') + '">' + esc(ST.recording ? _T('нажмите комбинацию…') : d.hotkey) + '</kbd> ' +
      '<button class="btn mini" id="hkRecord">' + esc(ST.recording ? _T('Отмена записи') : _T('Назначить')) + '</button> <button class="btn mini ghost" id="hkDefault">' + esc(_T('Вернуть стандартную')) + '</button></div>' + err +
      (svc() ? '<label class="setcheck"><input type="checkbox" id="hkCopy"' + (d.autoCopy !== false ? ' checked' : '') + '> ' + esc(_T('Копировать предмет самому: одно нажатие — одно копирование (Ctrl+Alt+C), только когда игра активна')) + '</label>' : '') +
      '<label class="setcheck"><input type="checkbox" id="hkFront"' + (d.bringToFront ? ' checked' : '') + '> ' + esc(_T('Показывать окно приложения после сканирования')) + '</label>' +
      (svc() ? '<label class="setcheck"><input type="checkbox" id="hkOverlay"' + (d.overlay ? ' checked' : '') + '> ' + esc(_T('Мини-оверлей: после каждого предмета показывать поверх игры маленькое окно со следующим шагом и ценой (✕ — скрыть до следующего предмета)')) + '</label>' : '') +
      (svc() ? '<label class="setcheck"><input type="checkbox" id="tradeAuto"' + (d.tradeAuto ? ' checked' : '') + '> ' + esc(_T('Проверять цены на трейде без нажатия кнопки (приложение будет отправлять больше запросов на сайт игры)')) + '</label>' : '') +
      '<p class="muted small">' + esc(_T('Ctrl+V работает в любом месте окна. Приложение не читает память игры и не вмешивается в её процесс — только текст предмета из буфера обмена.')) + '</p></section>' +
      '<section class="setsec"><h3>' + esc(_T('Интерфейс')) + '</h3><div class="uigrid">' + [['new', _T('Новый'), _T('План цепочкой гнёзд, подробности — по нажатию.')], ['old', _T('Старый'), _T('Прежний вид: шаги списком, все карточки на экране.')]].map(([id, t, p]) =>
        '<label class="themecard uicard' + (d.ui === id || (id === 'new' && d.ui !== 'old') ? ' on' : '') + '"><input type="radio" name="uimode" value="' + id + '"' + (d.ui === id || (id === 'new' && d.ui !== 'old') ? ' checked' : '') + '><span class="uipre ' + id + '" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></span><b>' + esc(t) + '</b><small>' + esc(p) + '</small></label>').join('') + '</div><label class="setcheck"><input type="checkbox" id="snowOn"' + (snowOn(d) ? ' checked' : '') + '> ' + esc(_T('Новогоднее оформление: снег на кнопках и карточках')) + '</label></section>' +
      '<section class="setsec"><h3>' + esc(_T('Цветовая палитра')) + '</h3><div class="themegrid">' +
      THEMES.map(t => '<label class="themecard' + (d.theme === t.id ? ' on' : '') + '" data-theme-card="' + t.id + '"><input type="radio" name="theme" value="' + t.id + '"' + (d.theme === t.id ? ' checked' : '') + '><span class="swatches" data-theme="' + t.id + '"><i class="sw-bg"></i><i class="sw-panel"></i><i class="sw-line"></i><i class="sw-acc"></i><i class="sw-text"></i></span><b>' + esc(t.name) + '</b>' + (t.id === 'workshop' ? '<small class="muted">' + esc(_T('по умолчанию')) + '</small>' : '') + '</label>').join('') +
      '<label class="themecard' + (d.theme === 'custom' ? ' on' : '') + '" data-theme-card="custom"><input type="radio" name="theme" value="custom"' + (d.theme === 'custom' ? ' checked' : '') + '><span class="swatches own">' + ['bg', 'bad', 'info', 'accent', 'text'].map(k => '<i data-own="' + k + '" style="background:' + Pal.normal(d.colors)[k] + '"></i>').join('') + '</span><b>' + esc(_T('Свои цвета')) + '</b><small class="muted">RGB</small></label>' +
      '</div>' + (d.theme === 'custom' ? palHTML(d) : '') + '</section>' +
      '<div class="setfoot"><button class="btn primary" id="setSave">' + esc(_T('Сохранить')) + '</button><button class="btn ghost" id="setCancel">' + esc(_T('Отмена')) + '</button><span class="grow"></span><button class="btn ghost" id="setResetAll">' + esc(_T('Сбросить настройки')) + '</button></div>';
    wire();
  }
  // ------------------------------------------------------------------ own colours: six swatches, three channels
  function palHTML(d) {
    const c = Pal.normal(d.colors), P = PARTS(), on = ST.part = ST.part || 'accent';
    return '<div class="palbox"><div class="palparts" role="tablist">' + Pal.KEYS.map(k => '<button type="button" role="tab" class="palpart' + (k === on ? ' on' : '') + '" aria-selected="' + (k === on) + '" data-part="' + k + '"><i style="background:' + c[k] + '"></i><b>' + esc(P[k]) + '</b><span>' + c[k].toUpperCase() + '</span></button>').join('') + '</div>' +
      '<div class="paledit"><label class="palnow" title="' + esc(_T('Открыть палитру системы')) + '"><input type="color" id="palPick" value="' + c[on] + '" aria-label="' + esc(_T('Открыть палитру системы')) + '"><i></i></label><div class="palch">' +
      ['R', 'G', 'B'].map((n, i) => '<label class="palrow"><b>' + n + '</b><input type="range" min="0" max="255" data-ch="' + i + '" value="' + Pal.rgb(c[on])[i] + '" aria-label="' + n + '"><input type="number" min="0" max="255" data-num="' + i + '" value="' + Pal.rgb(c[on])[i] + '" aria-label="' + n + '"></label>').join('') +
      '</div><label class="palhex"><span>HEX</span><input type="text" id="palHex" maxlength="7" spellcheck="false" value="' + c[on].toUpperCase() + '"></label></div>' +
      '<div class="palread" id="palRead"></div>' +
      '<div class="palpre"><span>' + esc(_T('Начать с готовой:')) + '</span>' + Pal.PRESETS.map(p => '<button type="button" class="palp" data-pre="' + p.id + '" title="' + esc(p.name) + '" aria-label="' + esc(p.name) + '"><i style="background:' + p.c.bg + '"></i><i style="background:' + p.c.accent + '"></i><i style="background:' + p.c.text + '"></i></button>').join('') +
      '<button type="button" class="btn mini" id="palRnd">' + esc(_T('Случайная')) + '</button><span class="grow"></span><button type="button" class="btn mini ghost" id="palCopy">' + esc(_T('Копировать код')) + '</button><button type="button" class="btn mini ghost" id="palPaste">' + esc(_T('Вставить код')) + '</button></div>' +
      '<div class="palcode hidden" id="palCodeBox"><input type="text" id="palCode" spellcheck="false" placeholder="PCL-…"><button type="button" class="btn mini" id="palCodeOk">' + esc(_T('Применить')) + '</button></div></div>';
  }
  /** Repaints the controls in place: a re-render would drop the slider the user is dragging. */
  function syncPal() {
    const d = ST.draft, c = d.colors = Pal.normal(d.colors), k = ST.part, v = Pal.rgb(c[k]), box = $('.palbox'); if (!box) return;
    applyTheme('custom', c);
    box.querySelectorAll('[data-part]').forEach(b => { const x = b.dataset.part; b.classList.toggle('on', x === k); b.setAttribute('aria-selected', String(x === k)); b.querySelector('i').style.background = c[x]; b.querySelector('span').textContent = c[x].toUpperCase(); });
    document.querySelectorAll('[data-own]').forEach(i => { i.style.background = c[i.dataset.own]; });
    box.querySelectorAll('[data-ch]').forEach(r => { const i = Number(r.dataset.ch), lo = v.slice(), hi = v.slice(); lo[i] = 0; hi[i] = 255; r.value = v[i]; r.style.setProperty('--from', Pal.hex(lo)); r.style.setProperty('--to', Pal.hex(hi)); r.style.setProperty('--now', c[k]); });
    box.querySelectorAll('[data-num]').forEach(n => { if (document.activeElement !== n) n.value = v[Number(n.dataset.num)]; });
    if (document.activeElement !== $('#palHex')) $('#palHex').value = c[k].toUpperCase();
    $('#palPick').value = c[k]; box.querySelector('.palnow i').style.background = c[k];
    const P = PARTS(), bad = Pal.problems(c);
    $('#palRead').className = 'palread' + (bad.length ? ' warn' : '');
    $('#palRead').innerHTML = bad.length ? '<span>' + esc(_T('Плохо видно на этом фоне: ') + bad.map(x => P[x.key]).join(', ') + '.') + '</span><button type="button" class="btn mini" id="palFix">' + esc(_T('Исправить')) + '</button>' : '<span>' + esc(_T('Всё читается. Контраст текста с фоном ') + Pal.contrast(c.text, c.bg).toFixed(1) + ' : 1.') + '</span>';
    const f = $('#palFix'); if (f) f.addEventListener('click', () => { ST.draft.colors = Pal.fix(ST.draft.colors); syncPal(); });
  }
  function wirePal() {
    const box = $('.palbox'); if (!box) return;
    const set = hex => { ST.draft.colors = Object.assign(Pal.normal(ST.draft.colors), { [ST.part]: hex }); syncPal(); };
    const ch = (i, val) => { const v = Pal.rgb(Pal.normal(ST.draft.colors)[ST.part]); v[i] = Math.max(0, Math.min(255, Number(val) || 0)); set(Pal.hex(v)); };
    box.querySelectorAll('[data-part]').forEach(b => b.addEventListener('click', () => { ST.part = b.dataset.part; syncPal(); }));
    box.querySelectorAll('[data-ch]').forEach(r => r.addEventListener('input', () => ch(Number(r.dataset.ch), r.value)));
    box.querySelectorAll('[data-num]').forEach(n => n.addEventListener('input', () => ch(Number(n.dataset.num), n.value)));
    $('#palPick').addEventListener('input', e => set(e.target.value));
    $('#palHex').addEventListener('input', e => { const t = e.target.value.trim(), h = t[0] === '#' ? t : '#' + t; if (Pal.isHex(h)) set(h.toLowerCase()); });
    box.querySelectorAll('[data-pre]').forEach(b => b.addEventListener('click', () => { ST.draft.colors = Object.assign({}, Pal.PRESETS.find(p => p.id === b.dataset.pre).c); syncPal(); }));
    $('#palRnd').addEventListener('click', () => { ST.draft.colors = Pal.random(); syncPal(); });
    $('#palCopy').addEventListener('click', () => { const t = Pal.code(ST.draft.colors); if (navigator.clipboard) navigator.clipboard.writeText(t).then(() => UI.toast(_T('Код палитры скопирован: ') + t)).catch(() => UI.toast(t)); else UI.toast(t); });
    $('#palPaste').addEventListener('click', () => { $('#palCodeBox').classList.toggle('hidden'); $('#palCode').focus(); });
    const ok = () => { const c = Pal.parse($('#palCode').value); if (!c) { UI.toast(_T('Это не код палитры.')); return; } ST.draft.colors = c; $('#palCodeBox').classList.add('hidden'); syncPal(); };
    $('#palCodeOk').addEventListener('click', ok); $('#palCode').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); ok(); } });
    syncPal();
  }
  /** The first own palette starts from the theme that is on. */
  function themeColors() { const g = k => getComputedStyle(document.documentElement).getPropertyValue(k).trim(); return Pal.normal({ accent: g('--a60'), bg: g('--n06'), text: g('--n88'), good: g('--g64'), bad: g('--r64'), info: g('--b70') }); }
  function wire() {
    $('#hkRecord').addEventListener('click', () => { ST.recording = !ST.recording; ST.draft.err = null; render(); });
    $('#hkDefault').addEventListener('click', () => { ST.recording = false; ST.draft.hotkey = DEFAULTS.hotkey; ST.draft.err = null; render(); });
    const hc = $('#hkCopy'); if (hc) hc.addEventListener('change', e => { ST.draft.autoCopy = e.target.checked; render(); });
    $('#hkFront').addEventListener('change', e => { ST.draft.bringToFront = e.target.checked; });
    const ov = $('#hkOverlay'); if (ov) ov.addEventListener('change', e => { ST.draft.overlay = e.target.checked; });
    const ta = $('#tradeAuto'); if (ta) ta.addEventListener('change', e => { ST.draft.tradeAuto = e.target.checked; });
    document.querySelectorAll('#settingsBody input[name="theme"]').forEach(r => r.addEventListener('change', () => { if (r.value === 'custom' && !ST.draft.colors) ST.draft.colors = themeColors(); ST.draft.theme = r.value; applyTheme(r.value, ST.draft.colors); render(); }));
    document.querySelectorAll('#settingsBody input[name="uimode"]').forEach(x => x.addEventListener('change', () => { ST.draft.ui = x.value; if (PCL.Skin) PCL.Skin.apply(x.value); render(); }));
    $('#snowOn').addEventListener('change', e => { ST.draft.snow = e.target.checked ? 'on' : 'off'; snow(ST.draft); });
    wirePal();
    $('#setCancel').addEventListener('click', () => closeDlg(true));
    $('#setSave').addEventListener('click', save);
    $('#setResetAll').addEventListener('click', resetAll);
  }
  function onRecordKey(e) {
    if (!ST.recording) return;
    e.preventDefault(); e.stopPropagation();
    if (e.key === 'Escape') { ST.recording = false; render(); return; }
    const c = comboOf(e); if (!c) return; // a lone modifier: wait for the key
    ST.recording = false; ST.draft.hotkey = c; ST.draft.err = validate(c) || null; render();
  }
  const pickSettings = d => ({ hotkey: d.hotkey, autoCopy: d.autoCopy !== false, theme: d.theme, bringToFront: d.bringToFront, overlay: !!d.overlay, tradeAuto: !!d.tradeAuto, colors: d.colors || null, ui: d.ui === 'old' ? 'old' : 'new', snow: ['on', 'off'].includes(d.snow) ? d.snow : 'auto' });
  async function save() {
    const d = ST.draft;
    const v = validate(d.hotkey);
    if (v) { d.err = v; render(); return; }
    if (svc()) {
      try {
        const r = await api('/api/settings', pickSettings(d));
        if (!r.ok) { d.err = r.j.error || 'not_registered'; if (r.j.hotkey) ST.hotkey = r.j.hotkey; render(); renderStatus(); return; }
        ST.saved = Object.assign({}, ST.saved, r.j.settings); ST.hotkey = r.j.hotkey;
      } catch (e) { d.err = _T('Сервис приложения не отвечает — настройки сохранены только в этом окне.'); ST.saved = pickSettings(d); }
    } else { ST.saved = pickSettings(d); ST.hotkey = { combo: d.hotkey, status: 'unsupported', global: false }; }
    write(ST.saved); look(ST.saved); renderStatus();
    closeDlg(false);
    UI.toast(_T('Настройки сохранены') + ' · ' + ST.saved.hotkey + ' · ' + (STATUS()[ST.hotkey.status] || STATUS().unsupported)[1]);
  }
  async function resetAll() {
    if (!confirm(_T('Сбросить все настройки (клавиша, палитра) к значениям по умолчанию?'))) return;
    if (svc()) { try { const r = await api('/api/settings/reset', {}); if (r.ok) { ST.saved = Object.assign({}, DEFAULTS, r.j.settings); ST.hotkey = r.j.hotkey; } } catch (e) { /* local reset below */ } }
    if (!svc()) { ST.saved = Object.assign({}, DEFAULTS); ST.hotkey = { combo: DEFAULTS.hotkey, status: 'unsupported', global: false }; }
    write(ST.saved); look(ST.saved); renderStatus();
    ST.draft = Object.assign({ err: null }, ST.saved); render();
    UI.toast(_T('Настройки сброшены'));
  }
  function openDlg() {
    ST.draft = Object.assign({ err: null }, ST.saved); ST.recording = false;
    render();
    const dlg = $('#settingsDlg'); try { dlg.showModal(); } catch (e) { dlg.setAttribute('open', ''); }
    if (svc()) loadService().then(() => { if ($('#settingsDlg').open) { ST.draft.hotkey = ST.draft.hotkey || ST.saved.hotkey; render(); } });
  }
  function closeDlg(revert) {
    ST.recording = false;
    if (revert) look(ST.saved);
    const dlg = $('#settingsDlg'); if (dlg.open) dlg.close();
  }

  // the overlay window follows a new palette at once
  window.addEventListener('storage', e => { if (e.key === KEY && !(($('#settingsDlg') || {}).open)) { ST.saved = read(); syncTrade(ST.saved); look(ST.saved); } });
  if (PCL.I18N && PCL.I18N.onChange) PCL.I18N.onChange(renderStatus);
  function init() {
    look(ST.saved);
    const b = $('#settingsBtn'); if (b) b.addEventListener('click', openDlg);
    const dlg = $('#settingsDlg');
    document.addEventListener('keydown', onRecordKey, true); // the record button is re-rendered, so focus may leave the dialog
    if (dlg) { dlg.addEventListener('cancel', () => { ST.recording = false; look(ST.saved); }); $('#setClose').addEventListener('click', () => closeDlg(true)); }
    renderStatus();
    loadService().then(() => { startEvents(); if (svc() && !UI.compact) keyCheck(() => UI.whatsNew()); });
  }
  init();
  PCL.Settings = { applyTheme, validate, comboOf, state: ST, THEMES, DEFAULTS, open: openDlg, handleClip, oneKey };
})(typeof globalThis !== 'undefined' ? globalThis : this);
