/* PoE2 Crafting Lab — start screen, "What to craft today" and the chosen route (7.0.0).
 * The numbers come from radar.js (in the Worker, the page stays responsive); this file only shows them.
 */
(function (root) {
  'use strict';
  if (typeof document === 'undefined') return;
  const PCL = root.PCL, UI = PCL.UI, TU = PCL.ToolsUI; if (!UI || !TU) return;
  const _T = s => (PCL.I18N ? PCL.I18N.T(s) : s);
  const { Data, Prices, Radar, ClassValue: CV } = PCL, S = UI.state, esc = UI.esc, I18N = PCL.I18N;
  const LL = o => (o ? (I18N && I18N.lang === 'en' ? o.en : o.uk) : ''), $ = s => document.querySelector(s);
  const KEY = 'pcl-radar-v2', RKEY = 'pcl-recipe-v1', LKEY = 'pcl-base-live-v1', FRESH = 6 * 3600e3;
  const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) || d; } catch (e) { return d; } }, write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* storage is optional */ } };
  const R = { rows: null, at: 0, busy: false, done: 0, open: null, more: false, job: 0, live: null, stop: false };
  const league = () => (S.priceClient && S.priceClient.state.league) || null;
  const byId = id => CV.CLASSES.find(x => x.id === id);
  const money = v => { if (v === null || v === undefined || !isFinite(v)) return '—'; const b = S.priceClient ? S.priceClient.book() : null, cpd = b && b.chaosPerDivine, a = Math.abs(v), f = x => (Math.abs(x) >= 100 ? String(Math.round(x)) : String(Math.round(x * 10) / 10)); return cpd && a >= cpd ? f(v / cpd) + ' Divine' : a > 0 && a < 0.1 ? (v < 0 ? '−' : '') + '<0.1 Chaos' : f(v) + ' Chaos'; };
  const range = (a, b) => { const x = money(a), y = money(b); if (x === y) return x; const u = x.split(' '), w = y.split(' '); return u[1] === w[1] ? u[0] + '–' + w[0] + ' ' + w[1] : x + ' – ' + y; };
  const pct = v => (v >= 0.1 ? Math.round(v * 100) : Math.round(v * 1000) / 10) + '%';
  const nameOf = id => { const r = Data.currency(id) || Data.omen(id) || Data.essence(id) || Data.bone(id); return r ? r.name : id === 'greater_iron_rune' ? 'Greater Iron Rune' : id; };
  const typeOf = id => (Data.essence(id) ? 'essence' : Data.omen(id) ? 'omen' : Data.bone(id) ? 'bone' : 'currency');
  const icon = (id, qty) => UI.iconHTML({ type: typeOf(id), id, name: nameOf(id), icon: (Data.currency(id) || Data.omen(id) || Data.essence(id) || Data.bone(id) || {}).icon, qty: qty || 1 });

  // ------------------------------------------------------------------ calculation
  const bases = () => read('pcl-base-prices-v1', {});
  const liveOf = () => { const d = read(LKEY, null); return d && d.league === league() ? d.items : {}; };
  const settleAll = () => { const o = { live: liveOf(), basePrices: bases() }; for (const r of R.rows || []) if (r.options && r.options.length) Radar.settle(r, o); if (R.rows) R.rows = Radar.order(R.rows); };
  const input = () => { const o = CV.load(localStorage), b = S.priceClient.book(); return { sets: S.priceClient.state.sets, league: league(), manual: UI.manualPrices(), own: o, ready: b.sets.length > 0 && !!b.chaosPerDivine }; };
  /** The answer depends on these: another league, a new trade check or a typed price asks for a new run. */
  const stamp = i => [PCL.BUILD && PCL.BUILD.buildId, i.league, Object.values(i.own.classes || {}).reduce((a, x) => a + (x.at || 0) % 1e9 + Object.keys(x.claims || {}).length + 31 * Object.keys(x.combos || {}).length, 0)].join('|');
  function finish(rows, st) { R.rows = Radar.order(rows); R.at = Date.now(); R.busy = false; R.stale = false; settleAll(); write(KEY, { at: R.at, stamp: st, rows: R.rows }); paint(); if (TU.state.active === 'today') liveCheck(); }
  function run(force) {
    if (UI.compact || R.busy || !S.priceClient) return;
    const i = input(), st = stamp(i), old = read(KEY, null);
    if (!force && old && old.stamp === st && Date.now() - old.at < FRESH) { if (!R.rows) { R.rows = old.rows; R.at = old.at; } settleAll(); paint(); if (TU.state.active === 'today') liveCheck(); return; }
    // 7.1.0: the last ranking of this league is on screen at once; the new one replaces it when it is ready
    if (!R.rows && old && Array.isArray(old.rows) && String(old.stamp || '').split('|')[1] === String(i.league)) { R.rows = old.rows; R.at = old.at; settleAll(); paint(); }
    if (!i.ready) return;
    R.stale = !!(R.rows && R.rows.length); R.busy = true; R.done = 0; const job = ++R.job, rows = []; paint();
    // two Workers share the list: ~12 s of one core become ~6 (a third would only slow the page)
    const msg = { type: 'radar', job, sets: i.sets, league: i.league, manual: i.manual, own: i.own }, parts = (navigator.hardwareConcurrency || 1) > 2 ? 2 : 1;
    const pool = Array.from({ length: parts }, () => TU.makeWorker && TU.makeWorker()).filter(Boolean), w = pool[0]; let alive = false, ended = 0;
    const stopAll = () => pool.forEach(x => x.terminate());
    const slow = () => { const o = { book: Prices.createBook(i.league, i.sets), manual: i.manual, own: i.own, league: i.league }; let n = 0; const next = () => { if (job !== R.job) return; if (n >= CV.CLASSES.length) return finish(rows, st); rows.push(Radar.evaluate(CV.CLASSES[n++], o)); R.done = n; progress(); setTimeout(next, 10); }; next(); };
    if (!w) return slow();
    pool.forEach((x, k) => {
      x.onmessage = e => { const d = e.data; if (d.job !== job) return; alive = true; if (d.row) { rows.push(d.row); R.done = rows.length; progress(); } if (d.done) { x.terminate(); ended += 1; if (ended === pool.length) finish(rows, st); } if (d.error) { console.error(d.error); stopAll(); R.busy = false; paint(); } };
      x.onerror = () => { stopAll(); if (R.job !== job) return; if (!alive) { R.job = job; slow(); } else { R.busy = false; paint(); } };
      x.postMessage(Object.assign({ part: k, parts: pool.length }, msg));
    });
  }
  const progress = () => document.querySelectorAll('.rdprog').forEach(p => { p.style.setProperty('--p', Math.round(R.done / CV.CLASSES.length * 100) + '%'); p.textContent = _T('Считаю маршруты: ') + R.done + ' / ' + CV.CLASSES.length; });
  const paint = () => { if (TU.state.active === 'today') renderToday(); if (TU.state.active === 'home') renderHome($('#tool-home')); const w = $('#welcome'); if (w && !S.rev) renderHome(w); };

  // ------------------------------------------------------------------ real base prices: a few searches when the page is opened, kept for 12 hours
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  async function askTrade(spec, key, name) {
    for (let n = 0; n < 40; n++) {
      if (R.stop) throw Object.assign(new Error('stopped'), { code: 'cancelled' });
      try { const r = await S.tradeClient.check(spec, { fingerprint: key + '|' + Date.now(), ninjaLeague: league() || '', noRelax: true }), sm = PCL.PriceCheck.summarize(r.listings, S.priceClient.book(), r.names); return { r, sm }; }
      catch (e) { if (e.code !== 'rate_limited') throw e; for (let w = Math.min(900, Math.max(2, Number(e.retryAfter) || 30)); w > 0 && !R.stop; w--) { note(name + _T(' · трейд просит подождать, с: ') + w); await sleep(1000); } }
    }
    throw Object.assign(new Error('rate limited'), { code: 'rate_limited' });
  }
  const note = t => { R.live = t; const e = $('#rdLive'); if (e) e.textContent = t || ''; };
  /** Asks the market only about bases that can still pay: per type the white base (for "make it yourself") and the Magic ones whose limit leaves room. */
  async function liveCheck(asked) {
    if (!asked && !S.autoTrade) return; // 7.0.3: the trade is asked on a click
    if (R.live !== null || R.busy || UI.compact || !S.tradeClient || !S.tradeClient.available || !R.rows) return;
    const todo = R.rows.filter(r => r.status === 'check').map(r => r.id); if (!todo.length) return;
    R.stop = false; note(_T('Проверяю цены баз на трейде…')); renderToday();
    try {
      for (const id of todo) for (let n = 0; n < 5; n++) {
        const r = R.rows.find(x => x.id === id), d = byId(id); if (!r || r.status !== 'check') break;
        const q = Radar.picked(r), k = !r.white && q.make.length ? 'w' : q.k, name = LL(d.name); note(_T('Проверяю цену базы: ') + name);
        let v = { chaos: null, total: 0, at: Date.now() };
        try { const x = await askTrade(Radar.startSpec(d, k), 'live|' + id + '|' + k, name); if (!x.r.skipped.length) v = { chaos: x.sm.estimateChaos, total: x.r.total || 0, at: Date.now(), url: x.r.searchUrl }; else v.error = true; } catch (e) { v.error = true; if (e.code === 'cancelled' || e.code === 'rate_limited' || e.code === 'no-service') throw e; }
        const all = read(LKEY, null), keep = all && all.league === league() ? all : { league: league(), items: {} }; keep.items[id + '|' + k] = v; write(LKEY, keep);
        settleAll(); if (TU.state.active === 'today') renderToday();
      }
      note(null);
    } catch (e) { note(null); if (e.code !== 'cancelled') UI.toast(_T('Трейд не ответил. Попробуйте позже.')); }
    paint();
  }
  /** The missing prices of one type: strong finished items and bases. The measured part of the built-in pack is not asked again. */
  async function refine(id) {
    if (R.live !== null || !S.tradeClient.available) return; const d = byId(id), store = r => { const x = CV.load(localStorage), l = league(); if (l && x.league !== l) { x.league = l; x.classes = {}; } x.classes[id] = r; CV.save(localStorage, x); };
    R.stop = false; note(LL(d.name)); renderToday();
    try {
      const own = CV.load(localStorage), rec = own.league === league() ? own.classes[id] : null, have = rec || Radar.packRecord(d, league());
      const check = async (spec, key) => { const { r, sm } = await askTrade(spec, key, LL(d.name)); return { chaos: sm.estimateChaos, total: r.total || 0, sample: sm.sample, url: r.searchUrl, skipped: r.skipped || [], noEquip: !Object.keys(r.equipment || {}).length }; };
      store(await CV.run(d, { check, have, onPart: store, cancelled: () => R.stop, onStep: (x, cl) => note(LL(d.name) + ': ' + (cl ? LL(cl.label) : _T('цены баз'))) })); note(null); run(true);
    } catch (e) { note(null); if (e.code !== 'cancelled') UI.toast(_T('Трейд не ответил. Попробуйте позже.')); paint(); }
  }

  // ------------------------------------------------------------------ one craft
  const good = r => r.status === 'pays';
  const WHY = () => ({ 'no-price': _T('трейд не проверен'), 'no-odds': _T('шансы Prefix этого оружия никто не измерил'), 'no-currency': _T('нет курсов валют'), 'no-plan': _T('нет маршрута') });
  const linesOf = q => q.lines.join(' + ');
  const canTrade = () => !!(S.tradeClient && S.tradeClient.available);
  const findBtn = (r, k, cls, text) => '<button class="btn mini ' + (cls || '') + '" data-find="' + r.id + '|' + k + '"' + (canTrade() ? '' : ' disabled title="' + esc(_T('Поиск на трейде работает в приложении для Windows (EXE).')) + '"') + '>' + esc(text || _T('Найти базу')) + '</button>';
  const mainFind = (r, q, cls) => (q.baseFrom === 'make' ? findBtn(r, 'w', cls, _T('Найти белую базу')) : findBtn(r, q.k, cls));
  const ORB = id => nameOf(id);
  function steps(parts) {
    const T = { augment: _T('второй мод'), essence: _T('предмет станет Rare'), regal: _T('предмет станет Rare'), exalt: _T('случайный мод'), desecrate: _T('затем Reveal: лучший из трёх'), rune: _T('готовый предмет: сокет и руна') };
    return '<ol class="rdsteps">' + parts.map(p => '<li><span class="rdic">' + p.ids.map(id => icon(id, p.qty)).join('') + '</span><b>' + esc((p.qty > 1 ? p.qty + ' × ' : '') + p.ids.map(nameOf).join(' + ')) + '</b><small>' + esc(T[p.kind] + (p.side ? ' (' + p.side + ')' : '')) + '</small></li>').join('') + '</ol>';
  }
  function outcomeBar(q) {
    const o = q.outcomes.filter(x => x.share >= 0.001), cls = (x, i) => (x.chaos === 0 ? 'x0' : x.chaos > q.cost + (q.base || 0) ? (i === 0 ? 'x3' : 'x2') : 'x1');
    return '<div class="rdbar" role="img" aria-label="' + esc(_T('Шансы результатов')) + '">' + o.map((x, i) => '<i class="' + cls(x, i) + '" style="flex:' + Math.max(0.012, x.share) + '"></i>').join('') + '</div><ul class="rdout">' +
      o.map((x, i) => '<li class="' + cls(x, i) + '"><b>' + pct(x.share) + '</b> ' + esc(x.chaos ? money(x.chaos) + ' — ' + LL(x.label) : _T('слабее самого дешёвого поиска, считаем за 0')) + '</li>').join('') + '</ul>';
  }
  /** Where the base comes from: both prices side by side, the cheaper one first in the route. */
  function baseBlock(r, d, q) {
    const li = (cls, t, v, sub, btn) => '<li class="' + cls + '"><span>' + esc(t) + (sub ? '<small>' + sub + '</small>' : '') + '</span><b>' + esc(v) + '</b>' + (btn || '') + '</li>', out = [];
    if (q.buy) out.push(li(q.baseFrom === 'buy' ? 'on' : '', _T('Купить на трейде'), q.buy.chaos === null ? q.buy.error ? _T('цена не проверена') : _T('нет в продаже') : money(q.buy.chaos), q.buy.total ? esc(_T('лотов: ') + q.buy.total) + (q.buy.url ? ' · <a href="' + esc(q.buy.url) + '" target="_blank" rel="noopener noreferrer">' + esc(_T('поиск')) + '</a>' : '') : '', findBtn(r, q.k, 'ghost', _T('Искать дешевле')))); else out.push(li('', _T('Купить на трейде'), _T('цена не проверена'), '', findBtn(r, q.k, 'ghost')));
    if (q.own) out.push(li(q.baseFrom === 'make' ? 'on' : '', _T('Сделать самому'), '≈ ' + money(q.own.chaos), esc(_T('белых баз ≈ ') + Math.ceil(q.own.bases) + _T(' по ') + money(r.white.chaos) + ' · ' + [q.own.t, q.own.a].filter(Boolean).map(ORB).join(' + ')), findBtn(r, 'w', 'ghost', _T('Белые базы'))));
    out.push('<li class="lim"><span>' + esc(_T('Крафт окупается, если база не дороже')) + '</span><b>' + esc(q.limit >= 0.1 ? money(q.limit) : _T('никогда')) + '</b></li>');
    return '<ul class="rdalt rdbases">' + out.join('') + '</ul>';
  }
  function detail(r, d) {
    const q = Radar.picked(r), others = r.options.filter(x => x.k !== q.k && x.net.hi > 0), make = q.baseFrom === 'make';
    return '<div class="rdbody"><section><h4>' + esc(_T('База')) + '</h4><p class="rdbuy">' + esc('Magic ' + d.base + ', Item Level 82: ') + '<b>' + esc(linesOf(q)) + '</b>' + (q.lines.length < 2 ? esc(_T(', второй слот свободен')) : '') + '.</p>' + baseBlock(r, d, q) +
      '<label class="rdbase">' + esc(_T('Своя цена базы, Chaos')) + ' <input class="num" type="number" min="0" step="any" data-base="' + r.id + '|' + q.k + '" value="' + (q.baseFrom === 'typed' ? Math.round(q.base * 10) / 10 : '') + '" placeholder="—"></label>' +
      '<h4>' + esc(_T('Маршрут')) + '</h4>' + (make ? '<p class="rdbuy">' + esc(_T('Сначала крутите белые базы: ') + ORB(q.own.t) + (q.own.a ? _T(', нужный мод выпал — ') + ORB(q.own.a) : '') + _T('. Остальное выбрасывайте.')) + '</p>' : '') + steps(q.parts) +
      '<p class="muted small">' + esc(_T('Если после шага стало ясно, что цели не достичь, остановитесь: в расчёте такие попытки тоже прерываются.')) + '</p></section>' +
      '<section><h4>' + esc(_T('Чем заканчивается')) + '</h4>' + outcomeBar(q) + (q.noRune ? '<p class="muted small">' + esc(_T('Цена Iron Rune неизвестна, поэтому руны в расчёт не вошли: настоящий результат лучше.')) + '</p>' : '') +
      (r.full ? '' : '<div class="rdnote"><p>' + esc(_T('Цены сильных готовых предметов (несколько хороших модов сразу) ещё не проверены, поэтому прибыль занижена.')) + '</p><button class="btn mini" data-refine="' + r.id + '"' + (canTrade() && R.live === null ? '' : ' disabled') + '>' + esc(_T('Уточнить цены')) + '</button></div>') +
      (others.length ? '<h4>' + esc(_T('Другие базы')) + '</h4><ul class="rdalt">' + others.map(x => '<li><span>' + esc(linesOf(x)) + '</span><b>' + esc(x.base === null ? _T('выгодна до ') + money(x.limit) : profitText(x)) + '</b></li>').join('') + '</ul>' : '') + '</section></div>';
  }
  /** A gain is shown as a range, a loss as one number: "−6–−4" reads badly and nobody needs it exact. */
  const profitText = q => (q.profit.lo > 0 ? '+' + range(q.profit.lo, q.profit.hi) : (v => (v < 0 ? '−' : '+') + money(Math.abs(v)))((q.profit.lo + q.profit.hi) / 2));
  function row(r, n, brief) {
    const d = byId(r.id), q = Radar.picked(r), open = !brief && R.open === r.id, known = q.base !== null, pays = r.status === 'pays';
    const from = { buy: _T('купить'), make: _T('сделать самому'), typed: _T('ваша цена') }[q.baseFrom];
    return '<article class="rdrow risk-' + q.risk + (open ? ' open' : '') + '" data-row="' + r.id + '" data-status="' + r.status + '"><div class="rdtop"><span class="rdn">' + (n || '') + '</span><div class="rdname"><b>' + esc(LL(d.name)) + '</b><span>' + esc(linesOf(q)) + '</span></div>' +
      '<div class="rdm main"><small>' + esc(_T('Прибыль с попытки')) + '</small><b class="' + (!known ? '' : pays ? 'up' : 'down') + '">' + esc(known ? profitText(q) : '?') + '</b></div>' +
      (brief ? '' : '<div class="rdm"><small>' + esc(_T('База')) + (from ? ': ' + esc(from) : '') + '</small><b>' + esc(known ? money(q.base) : R.live !== null ? _T('проверяется') : _T('не проверена')) + '</b><em>' + esc(q.limit >= 0.1 ? _T('выгодна до ') + money(q.limit) : _T('не окупится')) + '</em></div><div class="rdm"><small>' + esc(_T('Валюта')) + '</small><b>' + esc(money(q.cost)) + '</b></div>') +
      '<div class="rdm"><small>' + esc(_T('Окупается')) + '</small><b class="rdrisk"><span class="riskdot"></span>' + pct(q.pays) + '</b></div><div class="rdact">' + (pays ? mainFind(r, q, brief ? '' : 'primary') : '') + (brief ? '' : '<button class="btn mini ghost" data-open="' + r.id + '" aria-expanded="' + open + '">' + esc(open ? _T('Свернуть') : _T('Подробно')) + '</button>') + '</div></div>' + (open ? detail(r, d) : '') + '</article>';
  }
  const sourceText = rows => { const own = rows.filter(r => r.source === 'own').length, pack = rows.filter(r => r.source === 'pack'); return [own ? _T('ваша проверка трейда: видов ') + own : '', pack.length ? _T('проверка автора ') + new Date(pack[0].at).toLocaleDateString(I18N ? I18N.locale() : undefined) + _T(': видов ') + pack.length : ''].filter(Boolean).join(' · '); };
  /** Why there is nothing to rank yet: one sentence and what to do. */
  function emptyText() {
    if (!S.priceClient || !S.priceClient.hasService()) return _T('Рейтинг считается в приложении для Windows (EXE): ему нужны курсы poe.ninja.');
    if (!S.priceClient.book().sets.length) return S.priceClient.state.status === 'loading' || S.priceClient.state.status === 'idle' ? _T('Загружаю курсы валют…') : _T('Курсы валют недоступны, поэтому рейтинга нет. Попробуйте обновить их на странице «Курсы валют».');
    return R.busy ? _T('Считаю маршруты…') : _T('Для этой лиги ещё нет цен готовых предметов. Проверьте свой вид предмета на странице «Что ценится».');
  }
  const usable = () => (R.rows || []).filter(r => r.options && r.options.length);
  const nothing = () => _T('По проверенным ценам сейчас не окупается ни один крафт: базы и валюта стоят дороже среднего результата.');
  function renderToday() {
    const el = $('#tool-today'); if (!el) return;
    const rows = usable(), by = s => rows.filter(r => r.status === s), win = by('pays'), open = by('check'), lose = by('loss'), rest = (R.rows || []).filter(r => !(r.options && r.options.length)), sec = (t, p, l, dim, act) => (l.length ? '<h3 class="rdh">' + esc(t) + '</h3>' + (act || '') + (p ? '<p class="muted rdp">' + esc(p) + '</p>' : '') + '<div class="rdlist' + (dim ? ' dim' : '') + '">' + l.map(r => row(r)).join('') + '</div>' : '');
    el.innerHTML = '<div class="rdhead"><p>' + esc(_T('Что выгодно крафтить прямо сейчас. Прибыль — это цена готового предмета минус валюта и настоящая цена базы на трейде. Сверху только крафты, которые окупаются.')) + '</p><button class="btn" data-again="1"' + (R.busy || R.live !== null ? ' disabled' : '') + '>' + esc(_T('Пересчитать')) + '</button></div>' +
      (R.busy ? '<div class="rdprog">' + esc(_T('Считаю маршруты: ')) + R.done + ' / ' + CV.CLASSES.length + '</div>' : '') + (R.stale && R.rows ? '<p class="muted small rdp">' + esc(_T('Показан прошлый рейтинг, новый считается.')) + '</p>' : '') +
      (R.live !== null ? '<div class="rdlive"><span id="rdLive">' + esc(R.live) + '</span><button class="btn mini" data-stop="1">' + esc(_T('Остановить')) + '</button></div>' : '') +
      (win.length ? '<div class="rdlist">' + win.map((r, i) => row(r, i + 1)).join('') + '</div>' : R.busy && !rows.length ? '' : '<div class="empty rdempty">' + esc(!rows.length ? emptyText() : open.length ? _T('Пока нет крафта с подтверждённой прибылью: цены баз ниже ещё не проверены.') : nothing()) + '</div>') +
      sec(_T('Цена базы ещё не проверена'), canTrade() ? '' : _T('Поиск на трейде работает в приложении для Windows (EXE).'), open, false, canTrade() && R.live === null && !R.busy ? '<div class="pcbtns rdask"><button class="btn primary" data-live="1">' + esc(_T('Проверить цены баз на трейде')) + '</button></div>' : '') + sec(_T('Сейчас невыгодно'), _T('База или валюта стоят дороже, чем приносит результат. Здесь видно, до какой цены базы крафт окупился бы.'), lose, true) +
      (rest.length ? '<h3 class="rdh">' + esc(_T('Пока без оценки')) + '</h3><p class="muted rdp">' + esc(_T('Нет цен готовых предметов. Откройте вид и проверьте его на трейде — он появится в рейтинге.')) + '</p><div class="rdchips">' + rest.map(r => '<button class="chipbtn" data-value="' + r.id + '" title="' + esc(WHY()[r.state] || '') + '">' + esc(LL(byId(r.id).name)) + '</button>').join('') + '</div>' : '') +
      (rows.length ? '<p class="muted small rdfoot">' + esc(_T('Это оценка, а не обещание. Веса модов — данные сообщества (GGG их не публикует), цены — запрашиваемые, а не цены продаж. Прибыль взята по нижней и верхней оценке шансов. Источник цен: ') + sourceText(rows) + '. ' + (R.at ? _T('Посчитано ') + UI.fmtTime(new Date(R.at).toISOString()) + '.' : '')) + '</p>' : '');
    wire(el);
  }

  // ------------------------------------------------------------------ start screen
  function movers() {
    const b = S.priceClient ? S.priceClient.book() : null; if (!b || !b.sets.length) return [];
    const mine = new Set([].concat(Data.CURRENCIES, Data.OMENS, Data.ABYSS_OMENS, Data.ESSENCES, Data.BONES).map(x => Prices.normName ? Prices.normName(x.name) : x.name));
    return b.sets.flatMap(s => s.items).filter(i => i.trend && i.chaos >= 0.5 && i.id !== 'chaos' && (i.volumeChaos === null || i.volumeChaos > 0) && mine.has(Prices.normName ? Prices.normName(i.name) : i.name)).sort((x, y) => Math.abs(y.trend.totalChange) - Math.abs(x.trend.totalChange)).slice(0, 6);
  }
  const spark = (a, w, h) => { const v = (a || []).filter(x => x !== null); if (v.length < 2) return ''; const lo = Math.min(...v), hi = Math.max(...v), k = hi - lo || 1; return '<svg class="spark" width="' + w + '" height="' + h + '" viewBox="0 0 ' + w + ' ' + h + '" aria-hidden="true"><polyline fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" points="' + v.map((x, i) => (i / (v.length - 1) * (w - 2) + 1).toFixed(1) + ',' + (h - 2 - (x - lo) / k * (h - 4)).toFixed(1)).join(' ') + '"/></svg>'; };
  function week(days) { const m = Math.max(1, ...days.map(Math.abs)); return '<div class="hmweek" aria-hidden="true">' + days.map(v => '<i class="' + (v > 0 ? 'up' : v < 0 ? 'down' : '') + '" style="height:' + (v ? Math.max(10, Math.abs(v) / m * 100) : 4) + '%"></i>').join('') + '</div>'; }
  function renderHome(el) {
    if (!el) return;
    const LG = PCL.Profit.Ledger, d = LG.load(localStorage), wk = LG.recent(d, 7), sm = LG.summary(d), open = d.crafts.filter(c => c.status === 'open').slice(-4).reverse(), revs = UI.store.list();
    const win = usable().filter(good).slice(0, 4), mv = movers(), b = S.priceClient ? S.priceClient.book() : null, ch = b && b.chaosPerDivine ? S.priceClient.change24h() : null, first = !d.crafts.length && !S.rev;
    el.innerHTML = '<div class="hmroot">' +
      (first ? '<div class="hmhello"><h3>' + esc(_T('Вставьте предмет — получите план')) + '</h3><p>' + esc(_T('В игре наведите курсор на предмет, нажмите Ctrl+C и вставьте его в поле слева. Сделали шаг — вставьте предмет снова: план и затраты обновятся сами.')) + '</p></div>' : '') +
      '<div class="hmtiles"><div class="hmtile"><small>' + esc(_T('Прибыль за 7 дней')) + '</small><b class="' + (wk.profit > 0 ? 'up' : wk.profit < 0 ? 'down' : '') + '">' + (wk.count ? (wk.profit > 0 ? '+' : '') + esc(money(wk.profit)) : '—') + '</b><em>' + esc(wk.count ? _T('завершено крафтов: ') + wk.count : _T('впишите цену продажи в журнал')) + '</em>' + (wk.count ? week(wk.days) : '') + '</div>' +
      '<div class="hmtile"><small>' + esc(_T('Сейчас вложено')) + '</small><b>' + esc(sm.open ? money(sm.atWork) : '—') + '</b><em>' + esc(sm.open ? _T('крафтов в работе: ') + sm.open : _T('нет крафтов в работе')) + '</em></div>' +
      '<div class="hmtile"><small>1 Divine</small><b>' + esc(b && b.chaosPerDivine ? UI.fmtC(b.chaosPerDivine) + ' Chaos' : '—') + '</b><em class="' + (ch ? (ch.pct > 0 ? 'up' : ch.pct < 0 ? 'down' : '') : '') + '">' + esc(ch ? (ch.pct >= 0 ? '+' : '') + ch.pct.toFixed(1) + _T('% за 24 ч') : league() || _T('курсы — в приложении для Windows')) + '</em></div></div>' +
      '<section class="hmsec"><header><h3>' + esc(_T('Что крафтить сегодня')) + '</h3><button class="btn mini ghost" data-tool-open="today">' + esc(_T('Весь рейтинг')) + '</button></header>' + (R.busy ? '<div class="rdprog">' + esc(_T('Считаю маршруты: ')) + R.done + ' / ' + CV.CLASSES.length + '</div>' : '') + (win.length ? '<div class="rdlist brief">' + win.map((r, i) => row(r, i + 1, true)).join('') + '</div>' : R.busy ? '' : '<p class="muted">' + esc(!usable().length ? emptyText() : usable().some(r => r.status === 'check') ? _T('Откройте рейтинг и нажмите «Проверить цены баз на трейде»: приложение покажет, что окупается.') : nothing()) + '</p>') + '</section>' +
      '<div class="hmtwo"><section class="hmsec"><header><h3>' + esc(_T('Незаконченные крафты')) + '</h3><button class="btn mini ghost" data-tool-open="ledger">' + esc(_T('Журнал')) + '</button></header>' + (open.length ? '<ul class="hmopen">' + open.map(c => { const r = revs.filter(x => x.lineage === c.id && !x.rejected).pop(); return '<li><div><b>' + esc(c.name || c.base || '—') + '</b><small>' + esc([c.cls, _T('шагов: ') + c.steps].filter(Boolean).join(' · ')) + '</small></div><span>' + esc(money(c.spent + (c.buy || 0))) + '</span>' + (r ? '<button class="btn mini" data-resume="' + esc(r.id) + '">' + esc(_T('Продолжить')) + '</button>' : '<button class="btn mini ghost" data-tool-open="ledger">' + esc(_T('Закрыть')) + '</button>') + '</li>'; }).join('') + '</ul>' : '<p class="muted">' + esc(_T('Пусто. Крафт попадает сюда после первого шага.')) + '</p>') + '</section>' +
      '<section class="hmsec"><header><h3>' + esc(_T('Курсы, которые изменились')) + '</h3><button class="btn mini ghost" data-tool-open="prices">' + esc(_T('Все курсы')) + '</button></header>' + (mv.length ? '<ul class="hmmove">' + mv.map(i => { const loc = Data.CURRENCIES.concat(Data.OMENS, Data.ABYSS_OMENS, Data.ESSENCES, Data.BONES).find(x => Prices.normName(x.name) === Prices.normName(i.name)), up = i.trend.totalChange > 0; return '<li>' + (loc ? icon(loc.id) : '') + '<span>' + esc(i.name) + '</span><b>' + esc(UI.fmtC(i.chaos)) + ' c</b><em class="' + (up ? 'up' : 'down') + '">' + spark(i.trend.data, 46, 16) + (up ? '+' : '') + i.trend.totalChange.toFixed(0) + '%</em></li>'; }).join('') + '</ul>' : '<p class="muted">' + esc(_T('Здесь появятся валюты с самым сильным движением цены.')) + '</p>') + '</section></div></div>';
    wire(el);
  }

  // ------------------------------------------------------------------ buying a base, the chosen route
  async function find(key, btn) {
    const [id, k0] = key.split('|'), r = (R.rows || []).find(x => x.id === id), d = byId(id), white = k0 === 'w', k = white ? 'w' : Number(k0), q = r && (white ? Radar.picked(r) : r.options.find(x => x.k === k)); if (!q || !S.tradeClient.available) return;
    btn.disabled = true;
    try {
      const b = S.priceClient.book(), ex = Prices.unitPrice(b, { id: 'exalted', name: 'Exalted Orb' }, UI.manualPrices());
      // the limit is set in one currency: the site's own "equivalent" uses its own rates. Below 1 Chaos bases are listed in Exalted
      // a base that pays is searched up to the limit; for one that does not, everything is shown so that the player sees the real prices
      const cap = white ? null : q.limit >= 0.1 ? q.limit : null, lim = cap === null ? null : cap >= 1 || !ex ? { currency: 'chaos', amount: Math.max(0.1, Math.floor(cap * 10) / 10) } : { currency: 'exalted', amount: Math.max(1, Math.floor(cap / ex.chaos)) };
      const l = await S.tradeClient.link(Radar.startSpec(d, k, lim), { ninjaLeague: league() });
      write(RKEY, { id, k: q.k, at: Date.now(), lines: q.lines, parts: q.parts, cost: q.cost, limit: q.limit }); renderRecipe();
      if (S.svc) fetch('/api/open', { method: 'POST', headers: { 'X-PCL-Token': S.svc.token, 'Content-Type': 'application/json' }, body: JSON.stringify({ url: l.url }), cache: 'no-store' }).then(x => { if (!x.ok) window.open(l.url, '_blank', 'noopener'); }).catch(() => window.open(l.url, '_blank', 'noopener'));
      UI.toast(lim ? _T('Открываю трейд: базы не дороже ') + (lim.currency === 'chaos' ? lim.amount + ' Chaos' : lim.amount + ' Exalted') + '.' : _T('Открываю трейд.'));
    } catch (e) { UI.toast(e.code === 'no-match' ? _T('Трейд не знает мода этой базы.') : _T('Трейд не ответил. Попробуйте позже.')); }
    btn.disabled = false;
  }
  /** The route belongs to the item on screen: same class and base, not finished, and it still has the mods it was bought for. */
  function recipeFor(an) {
    const c = read(RKEY, null); if (!c || !an || !an.item || Date.now() - c.at > 14 * 864e5) return null;
    const d = byId(c.id), it = an.item, p = d && Radar.itemOf(d, c.k); if (!p || Data.normalizeClass(it.itemClass) !== d.cls || it.baseType !== d.base || !/^(Magic|Rare)$/.test(it.rarity || '')) return null;
    if (!p.item.mods.every(m => (it.mods || []).some(x => x.family === m.family))) return null;
    const flat = c.parts.flatMap(x => Array.from({ length: x.qty }, () => x)), n = (it.mods || []).length, wait = (it.mods || []).some(m => m.unrevealed);
    let i = Math.max(0, n - p.item.mods.length); if (it.rarity === 'Magic' && i > (flat[0] && flat[0].kind === 'augment' ? 1 : 0)) i = flat[0] && flat[0].kind === 'augment' ? 1 : 0;
    const rune = flat.findIndex(x => x.kind === 'rune'); if (rune >= 0 && i >= rune) { if ((it.runeMods || []).length) return null; i = rune; } if (i >= flat.length) return null;
    return { c, d, part: flat[i], index: i, total: flat.length, wait };
  }
  function renderRecipe() {
    const el = $('#recipeCard'); if (!el) return; const x = S.rev && S.an ? recipeFor(S.an) : null;
    el.classList.toggle('hidden', !x); if (!x) { el.innerHTML = ''; return; }
    el.innerHTML = '<div class="rcp"><div class="rcph"><b>' + esc(_T('Маршрут из рейтинга: ') + LL(x.d.name)) + '</b><button class="btn mini ghost" id="rcpDrop">' + esc(_T('Убрать')) + '</button></div>' + (x.wait ? '<p class="rcpnow">' + esc(_T('Откройте мод у Well of Souls и возьмите лучший из трёх.')) + '</p>' : '<p class="rcpnow"><span class="rdic">' + x.part.ids.map(id => icon(id)).join('') + '</span><b>' + esc(x.part.ids.map(nameOf).join(' + ')) + '</b><small>' + esc(_T('шаг ') + (x.index + 1) + _T(' из ') + x.total) + '</small></p>') +
      '<p class="muted small">' + esc(_T('Этот шаг выбран расчётом рейтинга. План ниже — общий и может предложить другой порядок.')) + '</p></div>';
    UI.wireIcons(el); $('#rcpDrop').addEventListener('click', () => { try { localStorage.removeItem(RKEY); } catch (e) { /* optional */ } renderRecipe(); });
  }

  function wire(el) {
    UI.wireIcons(el);
    el.querySelectorAll('[data-find]').forEach(b => b.addEventListener('click', () => find(b.dataset.find, b)));
    el.querySelectorAll('[data-open]').forEach(b => b.addEventListener('click', () => { R.open = R.open === b.dataset.open ? null : b.dataset.open; renderToday(); const f = el.querySelector('[data-open="' + b.dataset.open + '"]'); if (f) f.focus(); }));
    el.querySelectorAll('[data-stop]').forEach(b => b.addEventListener('click', () => { R.stop = true; b.disabled = true; }));
    el.querySelectorAll('[data-live]').forEach(b => b.addEventListener('click', () => liveCheck(true)));
    el.querySelectorAll('[data-refine]').forEach(b => b.addEventListener('click', () => refine(b.dataset.refine)));
    el.querySelectorAll('[data-again]').forEach(b => b.addEventListener('click', () => run(true)));
    el.querySelectorAll('[data-tool-open]').forEach(b => b.addEventListener('click', () => TU.open(b.dataset.toolOpen)));
    el.querySelectorAll('[data-value]').forEach(b => b.addEventListener('click', () => { TU.open('value'); const x = document.querySelector('details[data-v="' + b.dataset.value + '"]'); if (x) { x.open = true; x.scrollIntoView({ block: 'center' }); } }));
    el.querySelectorAll('[data-resume]').forEach(b => b.addEventListener('click', () => { if (UI.openRevision(b.dataset.resume)) TU.close(false); }));
    el.querySelectorAll('[data-base]').forEach(i => i.addEventListener('change', () => {
      const all = bases(), k = i.dataset.base, v = i.value === '' ? null : Math.max(0, Number(i.value)); if (v === null || !isFinite(v)) delete all[k]; else all[k] = { chaos: v, at: Date.now() }; write('pcl-base-prices-v1', all);
      settleAll(); renderToday();
    }));
  }

  PCL.Home = { renderHome, renderToday, renderRecipe, run, liveCheck, recipeFor, state: R };
  S.hooks.push(renderRecipe);
  function init() {
    if (UI.compact) return;
    const old = read(KEY, null); if (old && old.rows && old.stamp === stamp(input())) { R.rows = old.rows; R.at = old.at; settleAll(); }
    paint(); run(false);
    let ready = false; if (S.priceClient) S.priceClient.onChange(() => { const has = S.priceClient.state.status !== 'loading' && S.priceClient.book().sets.length > 0; if (has && !ready) { ready = true; run(false); } if (!S.rev || TU.state.active === 'home') paint(); });
    if (I18N) I18N.onChange(paint);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else setTimeout(init, 0);
})(typeof globalThis !== 'undefined' ? globalThis : this);
