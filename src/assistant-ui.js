/* PoE2 Crafting Lab — the chat with the assistant (7.7.0). The answers come from assistant.js; this file draws them, runs the buttons under an
 * answer (show the step, keep a mod, open a tool) and turns a disagreement into a report. Nothing leaves the computer until the player presses
 * a button of the report himself. The conversation lives only in this window. */
(function (root) {
  'use strict';
  if (typeof document === 'undefined') return;
  const PCL = root.PCL, UI = PCL.UI, A = PCL.Assistant; if (!UI || !A || UI.compact) return;
  const S = UI.state, esc = UI.esc, $ = s => document.querySelector(s);
  const X = (uk, en) => (PCL.I18N && PCL.I18N.lang === 'uk' ? uk : en);
  const ico = id => '<svg class="ico" aria-hidden="true" focusable="false"><use href="#i-' + id + '"/></svg>';
  const M = { open: false, log: [], last: null, wait: false, rev: null, box: null, fab: null };

  const planNow = () => (S.an && S.an.strategies ? S.an.strategies[S.an.recommended] : null);
  const step = () => (PCL.Skin && PCL.Skin.state.on && PCL.Skin.state.sel) || 0;
  function costs() {
    const p = planNow(); if (!p || !S.priceClient || !PCL.Prices) return null;
    try { return PCL.Prices.planCost(p, S.priceClient.book(), UI.manualPrices(), {}); } catch (e) { return null; }
  }
  function ctx() {
    const c = costs(), st = PCL.Settings && PCL.Settings.state, one = PCL.Settings && PCL.Settings.oneKey && PCL.Settings.oneKey();
    const text = x => (!x || !(x.known > 0 || x.cost > 0) ? '' : x.cost !== null && x.cost !== undefined ? '≈ ' + UI.fmtC(x.cost) + ' Chaos' : X('від ', 'from ') + UI.fmtC(x.known) + ' Chaos');
    const st0 = (c && c.steps) || [], top = st0.reduce((b, x, i) => (x.known > (b < 0 ? 0 : st0[b].known) ? i : b), -1); // the dearest step, for "is there a cheaper way?"
    return { an: S.an, step: step(), dearest: top, last: M.last, desktop: !!S.svc, hotkey: one && st && st.saved ? st.saved.hotkey : null,
      rate: name => { const e = S.priceClient && PCL.Prices ? PCL.Prices.lookup(S.priceClient.book(), name) : null; return e && e.chaos > 0 ? e.chaos : name === 'Chaos Orb' && S.priceClient && S.priceClient.book().sets.length ? 1 : null; },
      cost: i => text(c && c.steps && c.steps[i]), planCost: c && c.marketValue > 0 ? (c.complete ? '≈ ' : X('від ', 'from ')) + UI.fmtC(c.marketValue) + ' Chaos' : '' };
  }

  // ------------------------------------------------------------------ messages
  const para = x => '<p>' + (x.b ? '<b>' + esc(x.b) + (x.t && !/[.:!?]$/.test(x.b) ? ':' : '') + '</b> ' : '') + esc(x.t || '') + '</p>';
  const plain = r => r.p.concat(r.after ? [r.after] : []).map(x => (x.b ? x.b + ': ' : '') + (x.t || '')).concat(r.list || []).join('\n');
  function push(who, html, text) { M.log.push({ who, text }); const d = document.createElement('div'); d.className = 'asmsg ' + who; d.innerHTML = html; $('#asLog').appendChild(d); return d; }
  function drop() { document.querySelectorAll('#asLog .aschips').forEach(x => x.remove()); } // only the newest answer offers the next questions
  function scroll(node) { const l = $('#asLog'); l.scrollTop = node ? Math.max(0, node.offsetTop - l.offsetTop - 12) : l.scrollHeight; }
  function answer(r) {
    drop(); if (r.topic) M.last = r.topic; M.wait = r.ask === 'feedback';
    const d = push('bot', r.p.map(para).join('') + (r.list && r.list.length ? '<ul>' + r.list.map(x => '<li>' + esc(x) + '</li>').join('') + '</ul>' : '') + (r.after ? para(r.after) : '') +
      (r.actions && r.actions.length ? '<div class="asacts">' + r.actions.map((a, i) => '<button type="button" class="btn mini" data-act="' + i + '">' + esc(a.label) + '</button>').join('') + '</div>' : '') +
      (r.chips && r.chips.length ? '<div class="aschips">' + r.chips.slice(0, 4).map(c => '<button type="button">' + esc(c) + '</button>').join('') + '</div>' : ''), plain(r));
    d.querySelectorAll('[data-act]').forEach(b => b.addEventListener('click', () => act(r.actions[Number(b.dataset.act)])));
    d.querySelectorAll('.aschips button').forEach(b => b.addEventListener('click', () => ask(b.textContent)));
    hint(); return d;
  }
  const hint = () => { const i = $('#asIn'); if (i) i.placeholder = M.wait ? X('Що не так і як правильно?', 'What is wrong and what is right?') : X('Чому тут Essence?', 'Why an Essence here?'); };

  function report(comment) {
    M.wait = false; drop();
    const r = UI.report(comment, M.log.slice(0, -1)); // the last line is the comment itself
    const d = push('bot', para({ b: X('Повідомлення готове.', 'The message is ready.'), t: S.an ? X('Я додав предмет, план і ваші запитання. Поки нічого не надіслано.', 'I have added the item, the plan and your questions. Nothing has been sent yet.') : X('Поки нічого не надіслано.', 'Nothing has been sent yet.') }) +
      '<div class="asacts"><a class="btn primary mini" target="_blank" rel="noopener noreferrer" href="' + esc(PCL.Feedback.issueUrl(r)) + '">' + ico('external') + '<span>' + esc(X('Надіслати через GitHub', 'Send through GitHub')) + '</span></a><button type="button" class="btn mini" data-r="save">' + esc(X('Зберегти файл', 'Save the file')) + '</button><button type="button" class="btn mini ghost" data-r="copy">' + esc(X('Копіювати', 'Copy')) + '</button></div>' +
      '<p class="assub">' + esc(X('Відкриється сторінка GitHub із заповненою формою: увійдіть у свій акаунт і натисніть Create. Звернення там публічне.', 'A GitHub page opens with the form filled in: sign in to your account and press Create. The message is public there.')) + '</p>', X('Повідомлення готове.', 'The message is ready.'));
    d.querySelector('[data-r="save"]').addEventListener('click', () => UI.toast(X('Файл збережено: ', 'File saved: ') + UI.saveReport(r)));
    d.querySelector('[data-r="copy"]').addEventListener('click', () => { const t = JSON.stringify(r, null, 2); (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(() => UI.toast(X('Скопійовано', 'Copied')), () => UI.toast(X('Не вдалося скопіювати. Збережіть файл.', 'Could not copy. Save the file instead.'))); });
    hint(); scroll(d);
  }

  function act(a) {
    if (!a) return;
    if (a.id === 'goto') { home(); if (PCL.Skin && PCL.Skin.pick) PCL.Skin.pick(a.step); const t = $('#planCard'); if (t) t.scrollIntoView({ behavior: 'smooth', block: 'start' }); if (window.innerWidth < 760) close(); }
    if (a.id === 'price') { home(); const t = $('#priceCard'); if (t && !t.classList.contains('hidden')) t.scrollIntoView({ behavior: 'smooth', block: 'center' }); if (window.innerWidth < 760) close(); }
    if (a.id === 'settings') { const b = $('#settingsBtn'); if (window.innerWidth < 760) close(); if (b) b.click(); }
    if (a.id === 'tour' && PCL.Tutorial) { close(); PCL.Tutorial.start(); }
    if (a.id === 'tab') { // a tab under the plan; in the classic look the same card is on the page
      home(); const c = $({ market: '#mvCard', target: '#targetCard', sims: '#emuCard' }[a.tab]); if (c) { if (c.tagName === 'DETAILS') c.open = true; if (PCL.Skin) PCL.Skin.reveal(c); c.scrollIntoView({ behavior: 'smooth', block: 'center' }); } if (window.innerWidth < 760) close();
    }
    if (a.id === 'tool') { PCL.ToolsUI.open(a.tool); if (window.innerWidth < 760) close(); }
    if (a.id === 'label' && S.an) {
      const m = S.an.item.mods[a.mod]; if (!m) return; S.labels[UI.modKey(m)] = a.value; UI.recompute(); M.last = null; M.wait = false; drop();
      answer({ p: [{ t: '«' + m.lines.join(' / ') + '»: ' + (a.value === 'KEEP' ? X('залишаємо. План перераховано.', 'we keep it. The plan has been recalculated.') : X('замінюємо. План перераховано.', 'we replace it. The plan has been recalculated.')) }], list: [], actions: [], chips: [X('Що далі?', 'What next?'), X('Чи варто крафтити?', 'Is it worth crafting?')] }); scroll();
    }
    if (a.id === 'feedback') {
      const q = a.keep && M.log.slice().reverse().find(x => x.who === 'user');
      if (q) return report(q.text); // the question they asked is the message
      M.wait = true; hint(); $('#asIn').focus();
    }
  }
  function home() { const w = $('#workspace'), h = $('#navHome'); if (w && !w.classList.contains('hidden') && h) h.click(); }

  function ask(text) {
    const q = String(text || '').trim().slice(0, 1200); if (!q) return; item();
    const u = push('user', '<p>' + esc(q) + '</p>', q), waiting = M.wait;
    let r = null; try { r = A.reply(q, ctx()); } catch (e) { console.error(e); }
    if (!r) r = { intent: 'unknown', p: [{ t: X('Тут щось пішло не так, відповісти не вийшло. Передайте запитання автору.', 'Something went wrong and I could not answer. Pass the question to the author.') }], list: [], chips: [], actions: [{ id: 'feedback', keep: true, label: X('Передати автору', 'Pass it to the author') }] };
    // after "what is wrong?" the next message is the answer to it, unless it is clearly a new question
    const asks = /\?\s*$/.test(q) && !['disagree', 'unknown', 'unsure'].includes(r.intent);
    if (waiting && !asks) return report(q);
    const d = answer(r);
    if (r.intent === 'disagree' && q.split(/\s+/).length >= 8) { report(q); return scroll(u); } // the complaint is already explained
    scroll(u); return d;
  }
  /** Another item was pasted while the chat was open: say so, the old "this step" no longer means anything. */
  function item() {
    const id = S.rev ? S.rev.id : null; if (id === M.rev) return; M.rev = id; M.last = null; M.wait = false;
    if (M.log.length && S.an) { drop(); const d = document.createElement('div'); d.className = 'asnew'; d.textContent = X('Тепер про: ', 'Now about: ') + (S.an.item.name || S.an.item.baseType || S.an.item.itemClass || ''); $('#asLog').appendChild(d); }
  }

  // ------------------------------------------------------------------ the window
  function build() {
    M.box = document.createElement('section'); M.box.className = 'asbox hidden'; M.box.id = 'asBox'; M.box.setAttribute('role', 'dialog'); M.box.setAttribute('aria-labelledby', 'asTitle');
    M.box.innerHTML = '<header><h2 id="asTitle"></h2><button type="button" class="btn ghost mini iconbtn round" id="asClose">' + ico('x') + '</button></header><div class="aslog" id="asLog" role="log" aria-live="polite" tabindex="0"></div>' +
      '<form id="asForm"><textarea id="asIn" rows="1" maxlength="1200"></textarea><button class="btn primary iconbtn" id="asSend">' + ico('send') + '</button></form>';
    M.fab = document.createElement('button'); M.fab.type = 'button'; M.fab.className = 'btn primary asfab'; M.fab.id = 'asFab'; M.fab.setAttribute('aria-controls', 'asBox');
    document.body.append(M.fab, M.box); label();
    M.fab.addEventListener('click', () => (M.open ? close() : open())); $('#asClose').addEventListener('click', close);
    $('#asForm').addEventListener('submit', e => { e.preventDefault(); const i = $('#asIn'), v = i.value; i.value = ''; size(); ask(v); i.focus(); });
    $('#asIn').addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); $('#asForm').requestSubmit(); } });
    $('#asIn').addEventListener('input', size);
    // Ctrl+V of an item text must still reach the app: it takes the item, the chat keeps its field
    M.box.addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); close(); } });
    document.addEventListener('click', e => { const b = e.target.closest && e.target.closest('.asstep'); if (!b) return; open(); ask(X('Чому крок ', 'Why step ') + b.dataset.asstep + '?'); });
  }
  function size() { const i = $('#asIn'); i.style.height = 'auto'; i.style.height = Math.min(120, i.scrollHeight + 2) + 'px'; }
  function label() {
    M.fab.innerHTML = ico('message') + '<span>' + esc(X('Запитати', 'Ask')) + '</span>'; M.fab.setAttribute('aria-expanded', String(M.open)); $('#asTitle').textContent = X('Запитати помічника', 'Ask the assistant');
    $('#asClose').setAttribute('aria-label', X('Закрити', 'Close')); $('#asSend').setAttribute('aria-label', X('Надіслати', 'Send')); $('#asIn').setAttribute('aria-label', X('Ваше запитання', 'Your question')); hint();
    document.documentElement.style.setProperty('--asstep', '"' + X('Запитати про крок', 'Ask about this step') + '"');
  }
  function open() {
    if (!M.open) { M.open = true; M.box.classList.remove('hidden'); document.body.classList.add('asopen'); label(); }
    item(); if (!M.log.length) answer(A.hello(ctx())); $('#asIn').focus({ preventScroll: true });
  }
  function close() { if (!M.open) return; M.open = false; M.box.classList.add('hidden'); document.body.classList.remove('asopen'); label(); M.fab.focus({ preventScroll: true }); }

  build();
  if (PCL.I18N && PCL.I18N.onChange) PCL.I18N.onChange(() => { label(); if (M.log.length) { M.log = []; M.last = null; M.wait = false; $('#asLog').innerHTML = ''; if (M.open) answer(A.hello(ctx())); } });
  PCL.AssistantUI = { open, close, ask, state: M };
})(typeof globalThis !== 'undefined' ? globalThis : this);
