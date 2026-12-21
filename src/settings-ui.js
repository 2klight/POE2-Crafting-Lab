/* PoE2 Crafting Lab — Settings (hotkey, colour palette, reset) and the clipboard hotkey pipeline.
 * Desktop (Windows launcher): the global hotkey is registered by the app's own process (RegisterHotKey); after a
 * press the service reads the clipboard text and sends it here over /api/events. Browser-only: the same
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
  const DEFAULTS = { hotkey: 'Ctrl+Shift+V', theme: 'workshop', bringToFront: true, overlay: false };
  const THEMES = [
    { id: 'workshop', name: 'Workshop Green' },
    { id: 'amber', name: 'Dark Amber' },
    { id: 'blue', name: 'Dark Blue' }
  ];
  const RESERVED = ['Ctrl+C', 'Ctrl+V', 'Ctrl+X', 'Ctrl+A', 'Ctrl+Z', 'Ctrl+Y', 'Ctrl+Alt+C', 'Alt+F4', 'Ctrl+Alt+Delete', 'Ctrl+Shift+Esc', 'Win+L', 'Win+D', 'Win+R', 'Win+E', 'Win+V', 'Win+Shift+S', 'Alt+Space', 'Alt+Enter'];
  const read = () => { try { return Object.assign({}, DEFAULTS, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) { return Object.assign({}, DEFAULTS); } };
  const write = v => { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch (e) { /* storage off: settings.json still keeps them in the desktop app */ } };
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
  const STATUS = () => ({ active: ['okpill', 'Active', _T('работает во всех окнах, даже когда приложение свёрнуто')], conflict: ['warnpill', 'Conflict', _T('занята другой программой')],
    not_registered: ['warnpill', 'Not Registered', _T('Windows не зарегистрировал комбинацию')], unsupported: ['mutedpill', 'Not Registered', _T('глобальная клавиша — только в desktop-версии; здесь работает, пока окно приложения активно')] });

  // ------------------------------------------------------------------ theme
  function applyTheme(t) {
    const id = THEMES.some(x => x.id === t) ? t : 'workshop';
    if (id === 'workshop') document.documentElement.removeAttribute('data-theme'); else document.documentElement.setAttribute('data-theme', id);
    const m = document.querySelector('meta[name="theme-color"]');
    if (m) m.setAttribute('content', getComputedStyle(document.documentElement).getPropertyValue('--n06').trim() || '#0c1411');
  }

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
      ST.saved = Object.assign({}, ST.saved, j.settings); ST.hotkey = j.hotkey; write(ST.saved); applyTheme(ST.saved.theme); renderStatus();
    } catch (e) { /* service unreachable: local settings stay */ }
  }

  // ------------------------------------------------------------------ clipboard events (hotkey → page)
  function report(r) {
    const msg = { rejected: _T('Текст не распознан как предмет — предыдущий предмет остаётся текущим.'), duplicate: _T('Тот же предмет — изменений нет.'), 'unchanged-model': _T('Предмет распознан (изменения без влияния на крафт).') }[r && r.status];
    UI.toast(msg || (r && r.revision ? _T('Предмет распознан · ревизия #') + r.revision.seq : _T('Предмет распознан')));
  }
  function handleClip(ev) {
    if (!ev) return;
    if (ev.status === 'item') { $('#raw').value = ev.text; report(UI.ingest(ev.text, 'hotkey')); return; }
    UI.toast({ empty: _T('Буфер обмена пуст — скопируйте предмет в игре (Ctrl+C) и нажмите клавишу снова.'), not_item: _T('В буфере не предмет PoE 2 — наведите на предмет в игре и нажмите Ctrl+C.'),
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

  // ------------------------------------------------------------------ dialog
  function renderStatus() {
    const el = $('#hkStatusChip'); if (el) { const s = STATUS()[ST.hotkey.status] || STATUS().unsupported; el.className = s[0]; el.textContent = s[1]; el.title = s[2]; }
    const k = $('#hkHeader'); if (k) k.textContent = ST.saved.hotkey;
  }
  function render() {
    const d = ST.draft, st = STATUS()[ST.hotkey.status] || STATUS().unsupported;
    const err = d.err ? '<p class="errt" id="hkErr">' + esc(ERR()[d.err] || d.err) + '</p>' : '';
    $('#settingsBody').innerHTML =
      '<section class="setsec"><h3>' + esc(_T('Горячая клавиша сканирования')) + '</h3>' +
      '<p class="muted">' + esc(_T('Скопируйте предмет в игре (Ctrl+C) и нажмите эту комбинацию: приложение прочитает буфер обмена и пересчитает план.')) + '</p>' +
      '<div class="hkrow"><span class="muted">' + esc(_T('Сейчас')) + '</span> <kbd id="hkCurrent">' + esc(ST.saved.hotkey) + '</kbd> <span class="' + st[0] + '" id="hkStatus">' + esc(st[1]) + '</span> <span class="muted small">' + esc(st[2]) + '</span></div>' +
      '<div class="hkrow"><span class="muted">' + esc(_T('Новая')) + '</span> <kbd id="hkNew" class="' + (ST.recording ? 'rec' : '') + '">' + esc(ST.recording ? _T('нажмите комбинацию…') : d.hotkey) + '</kbd> ' +
      '<button class="btn mini" id="hkRecord">' + esc(ST.recording ? _T('Отмена записи') : _T('Назначить')) + '</button> <button class="btn mini ghost" id="hkDefault">Reset to Default</button></div>' + err +
      '<label class="setcheck"><input type="checkbox" id="hkFront"' + (d.bringToFront ? ' checked' : '') + '> ' + esc(_T('Показывать окно приложения после сканирования')) + '</label>' +
      (svc() ? '<label class="setcheck"><input type="checkbox" id="hkOverlay"' + (d.overlay ? ' checked' : '') + '> ' + esc(_T('Мини-оверлей: после каждого предмета показывать поверх игры маленькое окно со следующим шагом и ценой (✕ — скрыть до следующего предмета)')) + '</label>' : '') +
      '<p class="muted small">' + esc(_T('Ручная вставка Ctrl+V в поле предмета работает всегда. Приложение не читает память игры и не вмешивается в её процесс — только текст из буфера обмена.')) + '</p></section>' +
      '<section class="setsec"><h3>' + esc(_T('Цветовая палитра')) + '</h3><div class="themegrid">' +
      THEMES.map(t => '<label class="themecard' + (d.theme === t.id ? ' on' : '') + '" data-theme-card="' + t.id + '"><input type="radio" name="theme" value="' + t.id + '"' + (d.theme === t.id ? ' checked' : '') + '><span class="swatches" data-theme="' + t.id + '"><i class="sw-bg"></i><i class="sw-panel"></i><i class="sw-line"></i><i class="sw-acc"></i><i class="sw-text"></i></span><b>' + esc(t.name) + '</b>' + (t.id === 'workshop' ? '<small class="muted">' + esc(_T('по умолчанию')) + '</small>' : '') + '</label>').join('') +
      '</div></section>' +
      '<div class="setfoot"><button class="btn primary" id="setSave">Save</button><button class="btn ghost" id="setCancel">Cancel</button><span class="grow"></span><button class="btn ghost" id="setResetAll">Reset Settings</button></div>';
    wire();
  }
  function wire() {
    $('#hkRecord').addEventListener('click', () => { ST.recording = !ST.recording; ST.draft.err = null; render(); });
    $('#hkDefault').addEventListener('click', () => { ST.recording = false; ST.draft.hotkey = DEFAULTS.hotkey; ST.draft.err = null; render(); });
    $('#hkFront').addEventListener('change', e => { ST.draft.bringToFront = e.target.checked; });
    const ov = $('#hkOverlay'); if (ov) ov.addEventListener('change', e => { ST.draft.overlay = e.target.checked; });
    document.querySelectorAll('#settingsBody input[name="theme"]').forEach(r => r.addEventListener('change', () => { ST.draft.theme = r.value; applyTheme(r.value); render(); }));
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
  async function save() {
    const d = ST.draft;
    const v = validate(d.hotkey);
    if (v) { d.err = v; render(); return; }
    if (svc()) {
      try {
        const r = await api('/api/settings', { hotkey: d.hotkey, theme: d.theme, bringToFront: d.bringToFront, overlay: !!d.overlay });
        if (!r.ok) { d.err = r.j.error || 'not_registered'; if (r.j.hotkey) ST.hotkey = r.j.hotkey; render(); renderStatus(); return; }
        ST.saved = Object.assign({}, ST.saved, r.j.settings); ST.hotkey = r.j.hotkey;
      } catch (e) { d.err = _T('Сервис приложения не отвечает — настройки сохранены только в этом окне.'); ST.saved = { hotkey: d.hotkey, theme: d.theme, bringToFront: d.bringToFront }; }
    } else { ST.saved = { hotkey: d.hotkey, theme: d.theme, bringToFront: d.bringToFront, overlay: !!d.overlay }; ST.hotkey = { combo: d.hotkey, status: 'unsupported', global: false }; }
    write(ST.saved); applyTheme(ST.saved.theme); renderStatus();
    closeDlg(false);
    UI.toast(_T('Настройки сохранены') + ' · ' + ST.saved.hotkey + ' · ' + (STATUS()[ST.hotkey.status] || STATUS().unsupported)[1]);
  }
  async function resetAll() {
    if (!confirm(_T('Сбросить все настройки (клавиша, палитра) к значениям по умолчанию?'))) return;
    if (svc()) { try { const r = await api('/api/settings/reset', {}); if (r.ok) { ST.saved = Object.assign({}, DEFAULTS, r.j.settings); ST.hotkey = r.j.hotkey; } } catch (e) { /* local reset below */ } }
    if (!svc()) { ST.saved = Object.assign({}, DEFAULTS); ST.hotkey = { combo: DEFAULTS.hotkey, status: 'unsupported', global: false }; }
    write(ST.saved); applyTheme(ST.saved.theme); renderStatus();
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
    if (revert) applyTheme(ST.saved.theme);
    const dlg = $('#settingsDlg'); if (dlg.open) dlg.close();
  }

  function init() {
    applyTheme(ST.saved.theme);
    const b = $('#settingsBtn'); if (b) b.addEventListener('click', openDlg);
    const dlg = $('#settingsDlg');
    document.addEventListener('keydown', onRecordKey, true); // the record button is re-rendered, so focus may leave the dialog
    if (dlg) { dlg.addEventListener('cancel', () => { ST.recording = false; applyTheme(ST.saved.theme); }); $('#setClose').addEventListener('click', () => closeDlg(true)); }
    renderStatus();
    loadService().then(startEvents);
    // the clipboard button shows the configured combination
    const cp = $('#clipPaste'); if (cp) cp.title = cp.title + ' · ' + ST.saved.hotkey;
  }
  init();
  PCL.Settings = { applyTheme, validate, comboOf, state: ST, THEMES, DEFAULTS, open: openDlg, handleClip };
})(typeof globalThis !== 'undefined' ? globalThis : this);
