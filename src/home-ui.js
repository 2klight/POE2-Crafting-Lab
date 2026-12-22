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
  const KEY = 'pcl-radar-v1', RKEY = 'pcl-recipe-v1', FRESH = 6 * 3600e3;
  const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) || d; } catch (e) { return d; } }, write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* storage is optional */ } };
  const R = { rows: null, at: 0, busy: false, done: 0, open: null, more: false, worker: null, job: 0 };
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
  const input = () => { const o = CV.load(localStorage), b = S.priceClient.book(); return { sets: S.priceClient.state.sets, league: league(), manual: UI.manualPrices(), own: o, basePrices: bases(), ready: b.sets.length > 0 && !!b.chaosPerDivine }; };
  /** The answer depends on these: another league, a new trade check or a typed price asks for a new run. */
  const stamp = i => [PCL.BUILD && PCL.BUILD.buildId, i.league, Object.values(i.own.classes || {}).reduce((a, x) => Math.max(a, x.at || 0) + Object.keys(x.claims || {}).length + Object.keys(x.starts || {}).length, 0), JSON.stringify(i.basePrices)].join('|');
  function finish(rows, st) { R.rows = Radar.order(rows); R.at = Date.now(); R.busy = false; write(KEY, { at: R.at, stamp: st, rows: R.rows }); paint(); }
  function run(force) {
    if (UI.compact || R.busy || !S.priceClient) return;
    const i = input(), st = stamp(i), old = read(KEY, null);
    if (!force && old && old.stamp === st && Date.now() - old.at < FRESH) { if (!R.rows) { R.rows = old.rows; R.at = old.at; paint(); } return; }
    if (!i.ready) return;
    R.busy = true; R.done = 0; const job = ++R.job, rows = []; paint();
    const msg = { type: 'radar', job, sets: i.sets, league: i.league, manual: i.manual, own: i.own, basePrices: i.basePrices };
    const w = TU.makeWorker && TU.makeWorker(); let alive = false;
    const slow = () => { const o = { book: Prices.createBook(i.league, i.sets), manual: i.manual, own: i.own, league: i.league, basePrices: i.basePrices }; let n = 0; const next = () => { if (job !== R.job) return; if (n >= CV.CLASSES.length) return finish(rows, st); rows.push(Radar.evaluate(CV.CLASSES[n++], o)); R.done = n; progress(); setTimeout(next, 10); }; next(); };
    if (!w) return slow();
    w.onmessage = e => { const d = e.data; if (d.job !== job) return; alive = true; if (d.row) { rows.push(d.row); R.done = rows.length; if (!old && d.row.options.length) { R.rows = Radar.order(rows); R.at = Date.now(); paint(); } progress(); } if (d.done) { w.terminate(); finish(rows, st); } if (d.error) { console.error(d.error); w.terminate(); R.busy = false; paint(); } };
    w.onerror = () => { w.terminate(); if (!alive) slow(); else { R.busy = false; paint(); } };
    w.postMessage(msg);
  }
  const progress = () => document.querySelectorAll('.rdprog').forEach(p => { p.style.setProperty('--p', Math.round(R.done / CV.CLASSES.length * 100) + '%'); p.textContent = _T('Считаю маршруты: ') + R.done + ' / ' + CV.CLASSES.length; });
  const paint = () => { if (TU.state.active === 'today') renderToday(); if (TU.state.active === 'home') renderHome($('#tool-home')); const w = $('#welcome'); if (w && !S.rev) renderHome(w); };

  // ------------------------------------------------------------------ one craft
  const good = r => r.state === 'ok' && (q => q && q.limit >= 0.1)(Radar.picked(r));
  const RISK = () => ({ low: _T('низкий риск'), mid: _T('средний риск'), high: _T('высокий риск'), loss: _T('невыгодно') });
  const WHY = () => ({ 'no-price': _T('трейд не проверен'), 'no-odds': _T('шансы Prefix этого оружия никто не измерил'), 'no-currency': _T('нет курсов валют'), 'no-plan': _T('нет маршрута') });
  const linesOf = q => q.lines.join(' + ');
  const findBtn = (r, q, cls) => '<button class="btn mini ' + (cls || '') + '" data-find="' + r.id + '|' + q.k + '"' + (S.tradeClient && S.tradeClient.available ? '' : ' disabled title="' + esc(_T('Поиск на трейде работает в приложении для Windows (EXE).')) + '"') + '>' + esc(_T('Найти базу')) + '</button>';
  function profitText(q) { return q.profit.beforeBase ? _T('до ') + money(q.limit) : (q.profit.lo > 0 ? '+' : '') + range(q.profit.lo, q.profit.hi); }
  function steps(parts) {
    const T = { augment: _T('второй мод'), essence: _T('предмет станет Rare'), regal: _T('предмет станет Rare'), exalt: _T('случайный мод'), desecrate: _T('затем Reveal: лучший из трёх'), rune: _T('готовый предмет: сокет и руна') };
    return '<ol class="rdsteps">' + parts.map(p => '<li><span class="rdic">' + p.ids.map(id => icon(id, p.qty)).join('') + '</span><b>' + esc((p.qty > 1 ? p.qty + ' × ' : '') + p.ids.map(nameOf).join(' + ')) + '</b><small>' + esc(T[p.kind] + (p.side ? ' (' + p.side + ')' : '')) + '</small></li>').join('') + '</ol>';
  }
  function outcomeBar(q) {
    const o = q.outcomes.filter(x => x.share >= 0.001), cls = (x, i) => (x.chaos === 0 ? 'x0' : x.chaos > q.cost + (q.base || 0) ? (i === 0 ? 'x3' : 'x2') : 'x1');
    return '<div class="rdbar" role="img" aria-label="' + esc(_T('Шансы результатов')) + '">' + o.map((x, i) => '<i class="' + cls(x, i) + '" style="flex:' + Math.max(0.012, x.share) + '"></i>').join('') + '</div><ul class="rdout">' +
      o.map((x, i) => '<li class="' + cls(x, i) + '"><b>' + pct(x.share) + '</b> ' + esc(x.chaos ? money(x.chaos) + ' — ' + LL(x.label) : _T('слабее самого дешёвого поиска, считаем за 0')) + '</li>').join('') + '</ul>';
  }
  function detail(r, d) {
    const q = Radar.picked(r), others = r.options.filter(x => x.k !== q.k);
    return '<div class="rdbody"><section><h4>' + esc(_T('Маршрут')) + '</h4><p class="rdbuy">' + esc(_T('Купите Magic: ') + d.base + ', Item Level 82, ') + '<b>' + esc(linesOf(q)) + '</b>' + (q.lines.length < 2 ? esc(_T(', второй слот свободен')) : '') + '.</p>' + steps(q.parts) +
      '<p class="muted small">' + esc(_T('Если после шага стало ясно, что цели не достичь, остановитесь: в расчёте такие попытки тоже прерываются.')) + '</p></section>' +
      '<section><h4>' + esc(_T('Чем заканчивается')) + '</h4>' + outcomeBar(q) + '<label class="rdbase">' + esc(_T('Цена базы, Chaos')) + ' <input class="num" type="number" min="0" step="any" data-base="' + r.id + '|' + q.k + '" value="' + (q.baseFrom !== 'typed' && q.base === null ? '' : Math.round(q.base * 10) / 10) + '" placeholder="' + esc(_T('впишите')) + '"></label>' +
      (q.noRune ? '<p class="muted small">' + esc(_T('Цена Iron Rune неизвестна, поэтому руны в расчёт не вошли: настоящий результат лучше.')) + '</p>' : '') +
      (q.baseFrom === 'trade' ? '<p class="muted small">' + esc(_T('Цена базы — из вашей проверки трейда.')) + '</p>' : '') +
      (others.length ? '<h4>' + esc(_T('Другие базы')) + '</h4><ul class="rdalt">' + others.map(x => '<li><span>' + esc(linesOf(x)) + '</span><b>' + (x.limit >= 0.1 ? esc(_T('до ') + money(x.limit)) : esc(_T('невыгодно'))) + '</b>' + (x.limit >= 0.1 ? findBtn(r, x, 'ghost') : '') + '</li>').join('') + '</ul>' : '') + '</section></div>';
  }
  function row(r, n, brief) {
    const d = byId(r.id), q = Radar.picked(r), open = !brief && R.open === r.id;
    return '<article class="rdrow risk-' + q.risk + (open ? ' open' : '') + '" data-row="' + r.id + '"><div class="rdtop"><span class="rdn">' + n + '</span><div class="rdname"><b>' + esc(LL(d.name)) + '</b><span>' + esc(linesOf(q)) + '</span></div>' +
      '<div class="rdm main"><small>' + esc(q.profit.beforeBase ? _T('База не дороже') : _T('Прибыль с попытки')) + '</small><b class="' + (q.limit < 0.1 || (!q.profit.beforeBase && q.profit.hi <= 0) ? 'down' : 'up') + '">' + esc(q.profit.beforeBase ? money(q.limit) : profitText(q)) + '</b></div>' +
      (brief ? '' : '<div class="rdm"><small>' + esc(_T('Валюта')) + '</small><b>' + esc(money(q.cost)) + '</b></div><div class="rdm"><small>' + esc(_T('Готовый')) + '</small><b>' + esc(money(r.normal)) + (r.best ? ' <i>→ ' + esc(money(r.best.chaos)) + '</i>' : '') + '</b></div>') +
      '<div class="rdm"><small>' + esc(_T('Окупается')) + '</small><b class="rdrisk"><span class="riskdot"></span>' + pct(q.pays) + '</b></div><div class="rdact">' + (q.limit >= 0.1 ? findBtn(r, q, brief ? '' : 'primary') : '') + (brief ? '' : '<button class="btn mini ghost" data-open="' + r.id + '" aria-expanded="' + open + '">' + esc(open ? _T('Свернуть') : _T('Маршрут')) + '</button>') + '</div></div>' + (open ? detail(r, d) : '') + '</article>';
  }
  const sourceText = rows => { const own = rows.filter(r => r.source === 'own').length, pack = rows.filter(r => r.source === 'pack'); return [own ? _T('ваша проверка трейда: видов ') + own : '', pack.length ? _T('проверка автора ') + new Date(pack[0].at).toLocaleDateString(I18N ? I18N.locale() : undefined) + _T(': видов ') + pack.length : ''].filter(Boolean).join(' · '); };
  /** Why there is nothing to rank yet: one sentence and what to do. */
  function emptyText() {
    if (!S.priceClient || !S.priceClient.hasService()) return _T('Рейтинг считается в приложении для Windows (EXE): ему нужны курсы poe.ninja.');
    if (!S.priceClient.book().sets.length) return S.priceClient.state.status === 'loading' || S.priceClient.state.status === 'idle' ? _T('Загружаю курсы валют…') : _T('Курсы валют недоступны, поэтому рейтинга нет. Попробуйте обновить их на странице «Курсы валют».');
    return R.busy ? _T('Считаю маршруты…') : _T('Для этой лиги ещё нет цен готовых предметов. Проверьте свой вид предмета на странице «Что ценится».');
  }
  const usable = () => (R.rows || []).filter(r => r.options && r.options.length);
  function renderToday() {
    const el = $('#tool-today'); if (!el) return;
    const rows = usable(), win = rows.filter(good), lose = rows.filter(r => !good(r)), rest = (R.rows || []).filter(r => !(r.options && r.options.length));
    el.innerHTML = '<div class="rdhead"><p>' + esc(_T('Какую Magic-базу купить и как её закончить. Приложение перебирает маршруты, разыгрывает каждый тысячи раз и сравнивает результат с ценами трейда.')) + '</p><button class="btn" data-again="1"' + (R.busy ? ' disabled' : '') + '>' + esc(_T('Пересчитать')) + '</button></div>' +
      (R.busy ? '<div class="rdprog">' + esc(_T('Считаю маршруты: ')) + R.done + ' / ' + CV.CLASSES.length + '</div>' : '') +
      (win.length ? '<div class="rdlist">' + win.map((r, i) => row(r, i + 1)).join('') + '</div>' : '<div class="empty rdempty">' + esc(rows.length && !R.busy ? _T('Сейчас ни один проверенный крафт не окупается: валюта стоит дороже среднего результата.') : emptyText()) + '</div>') +
      (lose.length ? '<h3 class="rdh">' + esc(_T('Не окупаются')) + '</h3><div class="rdlist dim">' + lose.map((r, i) => row(r, win.length + i + 1)).join('') + '</div>' : '') +
      (rest.length ? '<h3 class="rdh">' + esc(_T('Пока без оценки')) + '</h3><p class="muted">' + esc(_T('Нет цен готовых предметов. Откройте вид и проверьте его на трейде — он появится в рейтинге.')) + '</p><div class="rdchips">' + rest.map(r => '<button class="chipbtn" data-value="' + r.id + '" title="' + esc(WHY()[r.state] || '') + '">' + esc(LL(byId(r.id).name)) + '</button>').join('') + '</div>' : '') +
      (rows.length ? '<p class="muted small rdfoot">' + esc(_T('Это оценка, а не обещание. Веса модов — данные сообщества (GGG их не публикует), цены — запрашиваемые, а не цены продаж. Предел цены базы взят по нижней границе. Источник цен: ') + sourceText(rows) + '. ' + (R.at ? _T('Посчитано ') + UI.fmtTime(new Date(R.at).toISOString()) + '.' : '')) + '</p>' : '');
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
      '<section class="hmsec"><header><h3>' + esc(_T('Что крафтить сегодня')) + '</h3><button class="btn mini ghost" data-tool-open="today">' + esc(_T('Весь рейтинг')) + '</button></header>' + (R.busy ? '<div class="rdprog">' + esc(_T('Считаю маршруты: ')) + R.done + ' / ' + CV.CLASSES.length + '</div>' : '') + (win.length ? '<div class="rdlist brief">' + win.map((r, i) => row(r, i + 1, true)).join('') + '</div>' : R.busy ? '' : '<p class="muted">' + esc(usable().length ? _T('Сейчас ни один проверенный крафт не окупается: валюта стоит дороже среднего результата.') : emptyText()) + '</p>') + '</section>' +
      '<div class="hmtwo"><section class="hmsec"><header><h3>' + esc(_T('Незаконченные крафты')) + '</h3><button class="btn mini ghost" data-tool-open="ledger">' + esc(_T('Журнал')) + '</button></header>' + (open.length ? '<ul class="hmopen">' + open.map(c => { const r = revs.filter(x => x.lineage === c.id && !x.rejected).pop(); return '<li><div><b>' + esc(c.name || c.base || '—') + '</b><small>' + esc([c.cls, _T('шагов: ') + c.steps].filter(Boolean).join(' · ')) + '</small></div><span>' + esc(money(c.spent + (c.buy || 0))) + '</span>' + (r ? '<button class="btn mini" data-resume="' + esc(r.id) + '">' + esc(_T('Продолжить')) + '</button>' : '<button class="btn mini ghost" data-tool-open="ledger">' + esc(_T('Закрыть')) + '</button>') + '</li>'; }).join('') + '</ul>' : '<p class="muted">' + esc(_T('Пусто. Крафт попадает сюда после первого шага.')) + '</p>') + '</section>' +
      '<section class="hmsec"><header><h3>' + esc(_T('Курсы, которые изменились')) + '</h3><button class="btn mini ghost" data-tool-open="prices">' + esc(_T('Все курсы')) + '</button></header>' + (mv.length ? '<ul class="hmmove">' + mv.map(i => { const loc = Data.CURRENCIES.concat(Data.OMENS, Data.ABYSS_OMENS, Data.ESSENCES, Data.BONES).find(x => Prices.normName(x.name) === Prices.normName(i.name)), up = i.trend.totalChange > 0; return '<li>' + (loc ? icon(loc.id) : '') + '<span>' + esc(i.name) + '</span><b>' + esc(UI.fmtC(i.chaos)) + ' c</b><em class="' + (up ? 'up' : 'down') + '">' + spark(i.trend.data, 46, 16) + (up ? '+' : '') + i.trend.totalChange.toFixed(0) + '%</em></li>'; }).join('') + '</ul>' : '<p class="muted">' + esc(_T('Здесь появятся валюты с самым сильным движением цены.')) + '</p>') + '</section></div></div>';
    wire(el);
  }

  // ------------------------------------------------------------------ buying a base, the chosen route
  async function find(key, btn) {
    const [id, k] = key.split('|'), r = (R.rows || []).find(x => x.id === id), d = byId(id), q = r && r.options.find(x => x.k === Number(k)); if (!q || !S.tradeClient.available) return;
    btn.disabled = true;
    try {
      const b = S.priceClient.book(), ex = Prices.unitPrice(b, { id: 'exalted', name: 'Exalted Orb' }, UI.manualPrices());
      // the limit is set in one currency: the site's own "equivalent" uses its own rates. Below 1 Chaos bases are listed in Exalted
      const lim = q.limit >= 1 || !ex ? { currency: 'chaos', amount: Math.max(0.1, Math.floor(q.limit * 10) / 10) } : { currency: 'exalted', amount: Math.max(1, Math.floor(q.limit / ex.chaos)) };
      const l = await S.tradeClient.link(Radar.startSpec(d, q.k, lim), { ninjaLeague: league() });
      write(RKEY, { id, k: q.k, at: Date.now(), lines: q.lines, parts: q.parts, cost: q.cost, limit: q.limit }); renderRecipe();
      if (S.svc) fetch('/api/open', { method: 'POST', headers: { 'X-PCL-Token': S.svc.token, 'Content-Type': 'application/json' }, body: JSON.stringify({ url: l.url }), cache: 'no-store' }).then(x => { if (!x.ok) window.open(l.url, '_blank', 'noopener'); }).catch(() => window.open(l.url, '_blank', 'noopener'));
      UI.toast(_T('Открываю трейд: базы не дороже ') + (lim.currency === 'chaos' ? lim.amount + ' Chaos' : lim.amount + ' Exalted') + '.');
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
    el.querySelectorAll('[data-again]').forEach(b => b.addEventListener('click', () => run(true)));
    el.querySelectorAll('[data-tool-open]').forEach(b => b.addEventListener('click', () => TU.open(b.dataset.toolOpen)));
    el.querySelectorAll('[data-value]').forEach(b => b.addEventListener('click', () => { TU.open('value'); const x = document.querySelector('details[data-v="' + b.dataset.value + '"]'); if (x) { x.open = true; x.scrollIntoView({ block: 'center' }); } }));
    el.querySelectorAll('[data-resume]').forEach(b => b.addEventListener('click', () => { if (UI.openRevision(b.dataset.resume)) TU.close(false); }));
    el.querySelectorAll('[data-base]').forEach(i => i.addEventListener('change', () => {
      const all = bases(), k = i.dataset.base, v = i.value === '' ? null : Math.max(0, Number(i.value)); if (v === null || !isFinite(v)) delete all[k]; else all[k] = { chaos: v, at: Date.now() }; write('pcl-base-prices-v1', all);
      const [id, n] = k.split('|'), r = R.rows.find(x => x.id === id), q = r && r.options.find(x => x.k === Number(n)); // the route does not depend on the base price: only the sums change
      if (q) { const was = q.base || 0; q.base = all[k] ? v : null; q.baseFrom = all[k] ? 'typed' : null; q.profit = { lo: q.profit.lo + was - (q.base || 0), hi: q.profit.hi + was - (q.base || 0), beforeBase: q.base === null }; q.pays = q.outcomes.filter(o => o.chaos > q.cost + (q.base || 0)).reduce((a, o) => a + o.share, 0); }
      R.rows = Radar.order(R.rows); write(KEY, { at: R.at, stamp: stamp(input()), rows: R.rows }); renderToday();
    }));
  }

  PCL.Home = { renderHome, renderToday, renderRecipe, run, recipeFor, state: R };
  S.hooks.push(renderRecipe);
  function init() {
    if (UI.compact) return;
    const old = read(KEY, null); if (old && old.rows && old.stamp === stamp(input())) { R.rows = old.rows; R.at = old.at; }
    paint(); run(false);
    let ready = false; if (S.priceClient) S.priceClient.onChange(() => { const has = S.priceClient.state.status !== 'loading' && S.priceClient.book().sets.length > 0; if (has && !ready) { ready = true; run(false); } if (!S.rev || TU.state.active === 'home') paint(); });
    if (I18N) I18N.onChange(paint);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else setTimeout(init, 0);
})(typeof globalThis !== 'undefined' ? globalThis : this);
