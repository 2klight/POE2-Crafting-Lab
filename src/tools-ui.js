/* PoE2 Crafting Lab — CRAFTING TOOLS workspaces (UI).
 * Six tools, each in its own workspace page inside the app (one open at a time, no stacked popups).
 * Each keeps its own UI state while you switch tools. All of them read the one current revision from the
 * main UI (PCL.UI.state) and the shared engine; What-If and Batch work only on copies of the item.
 */
(function (root) {
  'use strict';
  const _T = s => (globalThis.PCL && globalThis.PCL.I18N ? globalThis.PCL.I18N.T(s) : s);
  if (typeof document === 'undefined') return;
  const { Data, Parser, Emulator, Engine, Advisor, Tools, Quality, Calc } = root.PCL;
  const UI = root.PCL.UI;
  if (!UI) return;
  const S = UI.state, esc = UI.esc;
  const $ = s => document.querySelector(s);
  const pct = p => p === null || p === undefined ? '—' : (p > 0 && p < 0.001 ? '<0.1%' : (Math.round(p * 1000) / 10) + '%');
  const num = v => v === null || v === undefined ? '—' : (Math.round(v * 100) / 100).toLocaleString((globalThis.PCL.I18N ? globalThis.PCL.I18N.locale() : undefined));
  const comp = id => ({ id, name: Tools.nameOf(id), icon: Tools.iconOf(id), type: Tools.typeOf(id), qty: 1 });
  const icons = ids => ids.map(id => UI.iconHTML(typeof id === 'string' ? comp(id) : id)).join('');
  const evalOpts = () => ({ labels: (() => { const o = {}; if (S.rev) for (const m of S.rev.item.mods) { const l = S.labels[UI.modKey(m)]; if (l) o[m.index] = l; } return o; })(), purpose: S.purpose, build: S.build, fillAll: S.fillAll, itemValueDivine: S.rev ? S.itemValue[S.rev.item.fingerprint] : undefined, itemValueChaos: S.rev ? S.itemChaos[S.rev.item.fingerprint] : undefined, optimizerMode: S.optMode,
    prices: S.optMode === 'resource' ? null : (p => (Object.keys(p).length ? p : null))(UI.prices()) }); // the same input as the plan on the main screen

  const TOOLS = {
    home: { get title() { return U('nav.t.home'); }, render: () => root.PCL.Home && root.PCL.Home.renderHome(panel('home')) },
    today: { get title() { return U('nav.t.today'); }, render: () => { if (root.PCL.Home) { root.PCL.Home.renderToday(); root.PCL.Home.run(false); } } },
    ledger: { get title() { return U('nav.t.ledger'); }, render: renderLedger },
    value: { get title() { return U('nav.t.value'); }, render: renderValue },
    prices: { get title() { return U('nav.t.prices'); }, render: renderPrices },
    coach: { get title() { return U('nav.t.coach'); }, render: renderCoach },
    whatif: { get title() { return U('nav.t.whatif'); }, render: renderWhatIf },
    batch: { get title() { return U('nav.t.batch'); }, render: renderBatch },
    abyss: { get title() { return U('nav.t.abyss'); }, render: renderAbyss },
    explorer: { get title() { return U('nav.t.explorer'); }, render: renderExplorer },
    export: { get title() { return U('nav.t.export'); }, render: renderExport },
    guides: { get title() { return U('g.title'); }, render: renderGuides },
    filters: { get title() { return U('nav.t.filters'); }, render: () => root.PCL.FiltersUI && root.PCL.FiltersUI.render(panel('filters')) },
    diag: { get title() { return U('nav.diag'); }, render: renderDiag }
  };
  const I18N = root.PCL.I18N;
  const U = (k, p) => I18N ? I18N.ui(k, p) : k;
  const LL = o => o ? (I18N && I18N.lang === 'en' ? o.en : o.uk) : '';
  // Per-tool UI state survives switching between tools.
  const T = {
    active: null,
    coach: { why: false, altShown: false, altIndex: 0, waiting: null, check: null, checkedRev: null, showWrong: false, showSeq: false },
    whatif: { routes: null, rev: null, results: null, resultsRev: null, trials: 2000, seed: 7, selected: null, confirm: false, running: false, editing: null },
    batch: { strategy: 'plan:optimal', runs: 10000, seed: 12345, state: null, rev: null, running: false, worker: null, perRun: null, stale: false },
    abyss: { q: null, linked: true },
    explorer: { f: { q: '', itemClass: '', baseType: '', side: '', tier: '', itemLevel: '', group: '', tags: [], desecrated: false, fractured: false, crafted: false, bloodforged: false }, open: null },
    export: { which: null, last: null },
    guides: { f: { q: '', cat: '', method: '', level: '', lang: '', patch: '', fav: false }, favs: (() => { try { return JSON.parse(localStorage.getItem('pcl-guide-favs') || '[]'); } catch (e) { return []; } })(), open: null, sandbox: null, confirm: false, whereCls: '' }
  };
  const needItem = () => _T('<div class="empty">Сначала вставьте предмет на основном экране — инструмент работает с текущей ревизией.<br><button class="btn" data-act="back">← К текущему предмету</button></div>');

  // ===================================================================== workspace shell
  function open(tool) {
    T.active = tool;
    document.querySelector('.shell').classList.add('ws-open');
    $('#workspace').classList.remove('hidden');
    document.querySelectorAll('button[data-tool]').forEach(b => b.classList.toggle('on', b.dataset.tool === tool));
    const hm = $('#navHome'); if (hm) hm.classList.remove('on');
    document.querySelectorAll('.ws-panel').forEach(p => p.classList.toggle('on', p.dataset.tool === tool));
    $('#wsTitle').textContent = TOOLS[tool].title;
    head();
    TOOLS[tool].render();
    $('#workspace').scrollIntoView({ block: 'start' });
  }
  function close(toItem) {
    T.active = null;
    document.querySelector('.shell').classList.remove('ws-open');
    $('#workspace').classList.add('hidden');
    document.querySelectorAll('button[data-tool]').forEach(b => b.classList.remove('on'));
    const hm = $('#navHome'); if (hm) hm.classList.add('on');
    if (toItem) { const c = $('#itemCard'); if (c) c.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
  }
  function head() {
const el = $('#wsRev'), bk = $('#wsBack');
    // 7.1.0: the revision and the fingerprint are for support, not for reading — they live in the tooltip
    el.innerHTML = S.rev ? _T('Текущий предмет: <b>') + esc(S.rev.item.name || S.rev.item.baseType || '—') + '</b>' : _T('Предмет не вставлен');
    el.title = S.rev ? _T('ревизия #') + S.rev.seq + ' · ' + S.rev.fingerprint.slice(0, 10) : '';
    if (bk) bk.textContent = S.rev ? U('ws.back') : U('ws.close');
  }
  function panel(tool) { return $('#tool-' + tool); }
  function wireCommon(el) {
    el.querySelectorAll('[data-act="back"]').forEach(b => b.addEventListener('click', () => close(true)));
    UI.wireIcons(el);
  }

  // Called after every main render (new paste, recompute, label change).
  function onMainRender() {
    // Coach: evaluate the transition once per new revision.
    if (S.transition && S.rev && S.transition.toRev === S.rev.id && T.coach.checkedRev !== S.rev.id) {
      T.coach.checkedRev = S.rev.id;
      try {
        T.coach.check = S.transition.status === 'new' ? Tools.coachCheck(S.transition.prevAn, S.transition.prevKey, S.rev.item, { evalOpts: evalOpts() }) : { status: 'new_item' };
        T.coach.check.fromSeq = S.transition.fromSeq; T.coach.check.toSeq = S.rev.seq;
      } catch (e) { console.error(e); T.coach.check = null; }
      T.coach.waiting = null; T.coach.altIndex = 0; T.coach.showWrong = T.coach.check && !['as_planned', 'no_change', 'new_item'].includes(T.coach.check.status);
      // Applied What-If route: advance only on a real change, drop it when valuable mods were lost (3.4).
      if (S.route && T.coach.check && T.coach.check.status !== 'no_change') {
        if (T.coach.check.status === 'new_item' || (T.coach.check.valuableLost && T.coach.check.valuableLost.length)) { T.coach.routeDropped = S.route.name; S.route = null; }
        else { S.route.pos++; if (S.route.pos >= S.route.steps.length) { T.coach.routeDone = S.route.name; S.route = null; } }
        UI.render(); return; // re-render once with the new route state (hook runs again, check already done)
      }
    }
    if (T.batch.running && T.batch.rev !== (S.rev && S.rev.id)) stopBatch(true);
    if (T.active) { head(); TOOLS[T.active].render(); }
  }

  // ===================================================================== WORKER (shared core, tool messages)
  function workerSrc() {
    // Workers see the same game data as the page: an activated updated snapshot is passed in before the core.
    const core = (globalThis.PCL && PCL.DataSnapshotOverride ? 'self.PCL={DataSnapshotOverride:' + JSON.stringify(PCL.DataSnapshotOverride) + '};\n' : '') + document.getElementById('pcl-core').textContent;
    return core + '\n;var W={};self.onmessage=function(e){var d=e.data;if(d.lang&&PCL.I18N)PCL.I18N.set(d.lang,{noSave:true,silent:true});try{' +
      'if(d.type==="whatif"){var item=PCL.Emulator.revive(d.item);var an=PCL.Engine.evaluate(item,d.evalOpts);var out=[];for(var i=0;i<d.routes.length;i++){out.push(PCL.Tools.runWhatIf(item,an,d.routes[i],{trials:d.trials,seed:d.seed}));postMessage({job:d.job,progress:{done:i+1,total:d.routes.length}});}postMessage({job:d.job,done:true,result:out});}' +
      'else if(d.type==="batch-init"){W.item=PCL.Emulator.revive(d.item);var an2=PCL.Engine.evaluate(W.item,d.evalOpts);var st=d.state||PCL.Tools.batchState(PCL.Tools.batchConfig(W.item,an2,d.strategy,d.opts));postMessage({job:d.job,init:true,state:st});}' +
      'else if(d.type==="batch-chunk"){var s2=PCL.Tools.batchRun(W.item,d.state,d.count,function(p){postMessage({job:d.job,progress:p});});postMessage({job:d.job,chunk:true,state:s2});}' +
      'else if(d.type==="radar"){var o={book:PCL.Prices.createBook(d.league,d.sets),manual:d.manual,own:d.own,league:d.league};PCL.ClassValue.CLASSES.forEach(function(c,k){if(d.parts>1&&k%d.parts!==d.part)return;postMessage({job:d.job,row:PCL.Radar.evaluate(c,o)});});postMessage({job:d.job,done:true});}' +
      '}catch(err){postMessage({job:d.job,error:String(err&&err.message||err)});}};';
  }
  let srcUrl = null;
  function makeWorker() {
    try { if (!srcUrl) srcUrl = URL.createObjectURL(new Blob([workerSrc()], { type: 'text/javascript' })); return new Worker(srcUrl); } catch (e) { return null; }
  }

  // ===================================================================== 1. AI CRAFTING COACH
  function renderCoach() {
    const el = panel('coach'); const C = T.coach;
    if (!S.an) { el.innerHTML = needItem(); wireCommon(el); return; }
    let v;
    try { v = Tools.coach({ an: S.an, strategy: S.an.recommended, route: S.route, routePos: S.route ? S.route.pos : 0, altIndex: C.altIndex, revision: S.rev.seq }); } catch (e) { el.innerHTML = '<div class="notice err">' + esc(e.message) + '</div>'; return; }
    const it = v.item;
    const chk = C.check;
    const statusBox = (() => {
      const parts = [];
      if (C.routeDropped) { parts.push(_T('<div class="notice err inline">Маршрут What-If «') + esc(C.routeDropped) + _T('» остановлен: результат отклонился (потеряны ценные моды). Старый рецепт не продолжается — Coach пересчитал шаг по реальному предмету.</div>')); C.routeDropped = null; }
      if (C.routeDone) { parts.push(_T('<div class="notice ok inline">Маршрут What-If «') + esc(C.routeDone) + _T('» выполнен. Дальше — план движка.</div>')); C.routeDone = null; }
      if (C.waiting && C.waiting.rev === S.rev.id) parts.push(_T('<div class="notice inline"><b>Ожидаю реальный предмет.</b> Вы отметили «') + esc(C.waiting.title) + _T('» как выполненный. Coach не переходит к следующему шагу по одному нажатию кнопки: вставьте предмет из игры (Ctrl+Alt+C) ниже — результат будет проверен.</div>'));
      if (chk && chk.toSeq === S.rev.seq) {
        const m = { as_planned: ['ok', _T('Шаг подтверждён по реальному предмету (ревизия #') + chk.fromSeq + ' → #' + chk.toSeq + ').'], off_target: ['', _T('Действие выполнено, но выпал нецелевой мод — старый рецепт не продолжается, шаг пересчитан.')], unexpected: ['err', _T('Результат не совпал с ожидаемым — Coach пересчитал инструкцию.')], no_change: ['', _T('Предмет не изменился — действие, похоже, не выполнено.')], new_item: ['', _T('Вставлен другой предмет — Coach начал заново.')] }[chk.status] || ['', chk.status];
        parts.push('<div class="notice ' + m[0] + ' inline">' + esc(m[1]) + (chk.status !== 'as_planned' && chk.status !== 'new_item' && chk.status !== 'no_change' ? _T(' <button class="btn mini" data-c="wrong">Разбор: что пошло не так</button>') : '') + '</div>');
      }
      return parts.join('');
    })();
    const left = _T('<div class="coach-item"><div class="sectionlabel">Текущий предмет</div><div class="ci-name">') + esc(it.name) + '</div><div class="subtle">' + esc(it.rarity + ' · ' + it.baseType + ' · iLvl ' + it.itemLevel) + '</div>' +
      _T('<div class="ci-counts"><span>Моды <b>') + it.counts.current + '/' + (it.counts.max ?? '—') + '</b></span><span>P <b>' + it.counts.prefixes + '/' + (it.counts.maxPrefixes ?? '—') + '</b></span><span>S <b>' + it.counts.suffixes + '/' + (it.counts.maxSuffixes ?? '—') + '</b></span></div>' +
      it.mods.map(m => '<div class="ci-mod"><span class="sidechip ' + esc(m.side || '') + '">' + esc((m.side || '?')[0]) + '</span>' + esc(m.text) + (m.tier ? ' <small>T' + m.tier + '</small>' : '') + (m.quality ? ' <span class="qbadge q-' + esc(m.quality) + '">' + esc(m.quality) + '</span>' : '') + '</div>').join('') +
      _T('<div class="sectionlabel">Целевая комбинация</div>') + ['Prefix', 'Suffix'].map(s => '<div class="ci-target"><b>' + s + '</b> ' + v.target[s].map(t => '<span class="tg ' + (t.done ? 'done' : '') + '">' + (t.done ? '✓ ' : '') + esc(t.label) + '</span>').join('') + '</div>').join('') + '</div>';
    let main;
    if (v.status === 'blocked') main = _T('<div class="empty">Coach не может вести крафт: ') + esc((v.blockers || []).join(' ')) + '</div>';
    else if (v.status !== 'done' && !v.source.startsWith('route:') && UI.halted(S.an)) main = '<div class="haltbox coach">' + UI.haltHTML(S.an, UI.halted(S.an)) + '</div>';
    else if (v.status === 'done') main = _T('<div class="empty"><b>Готово.</b> ') + esc(v.message) + '</div>';
    else {
      const mm = v.main;
      const confirmKey = S.an.strategies[S.an.recommended].steps.find(s => !s.optional);
      const ck = confirmKey ? confirmKey.n + ':' + confirmKey.kind : '';
      main = '<div class="coach-step risk-' + esc(mm.riskLevel || 'low') + _T('"><div class="cs-top"><span class="cs-n">ШАГ ') + v.stepNo + _T(' из ') + v.total + '</span><span class="subtle">' + esc(v.source.startsWith('route:') ? _T('маршрут What-If') : _T('план ') + S.an.recommended) + _T(' · ревизия #') + S.rev.seq + '</span></div>' +
        '<div class="cs-icons">' + mm.components.map(c => UI.iconHTML(c, 'big')).join('') + '</div>' +
        '<h3>' + esc(mm.title) + '</h3><div class="cs-orb">' + mm.components.map(c => (c.type === 'place' ? '' : '<b>' + (c.qty || 1) + '×</b> ') + esc(c.name)).join(' + ') + '</div>' +
        _T('<dl class="cs-grid"><dt>Что сделать</dt><dd>') + esc(mm.action) + _T('</dd><dt>Почему</dt><dd>') + esc(mm.reason) + _T('</dd><dt>Ожидаемый результат</dt><dd>') + esc(mm.expected) + _T('</dd><dt>Риск</dt><dd><span class="riskpill ') + esc(mm.riskLevel || 'low') + '">' + esc({ low: _T('низкий'), medium: _T('случайный исход'), high: _T('высокий') }[mm.riskLevel] || mm.riskLevel) + '</span> ' + esc(mm.risk) + '</dd>' +
        coachFacts(v.source.startsWith('route:') ? null : confirmKey) +
        (v.alternatives.length ? _T('<dt>Альтернативы</dt><dd>') + v.alternatives.length + _T(' — кнопка «Другой вариант»') + '</dd>' : '') + '</dl>' +
        (mm.confirm ? '<div class="lockwarn"><b>LOCKED.</b> ' + esc(mm.risk) + (S.confirmed[ck] ? _T(' <span class="ok">Подтверждено.</span>') : ' <button class="btn mini" data-c="confirm" data-key="' + esc(ck) + _T('">Подтверждаю риск</button>')) + '</div>' : '') +
        '<div class="cs-buttons"><button class="btn primary" data-c="done"' + (mm.confirm && !S.confirmed[ck] ? _T(' disabled title="Сначала подтвердите риск для LOCKED-мода"') : '') + '>' + esc(_T('Готово, сделал')) + '</button><button class="btn" data-c="update">' + esc(_T('Вставить новый предмет')) + '</button><button class="btn ghost" data-c="wrong">' + esc(_T('Что-то пошло не так')) + '</button><button class="btn ghost" data-c="why">' + esc(_T('Почему это действие?')) + '</button><button class="btn ghost" data-c="alt"' + (v.alternatives.length ? '' : ' disabled') + '>' + esc(_T('Другой вариант')) + '</button></div>' +
        (C.why ? _T('<div class="cs-why"><div class="sectionlabel">Почему это действие</div>') + v.why.map(t => '<p>' + esc(t) + '</p>').join('') + '</div>' : '') +
        (C.altShown && v.alternatives.length ? _T('<div class="cs-alt"><div class="sectionlabel">Альтернатива ') + (v.altIndex + 1) + _T(' из ') + v.alternatives.length + '</div><p>' + esc(v.alternatives[v.altIndex].text) + _T('</p><p class="muted">Основной шаг не меняется, пока вы не выберете другую стратегию на основном экране или маршрут в What-If.</p></div>') : '') +
        '<details class="stepmore"' + (C.showSeq ? ' open' : '') + _T(' data-c="seq"><summary>Полная последовательность (') + v.sequence.length + ')</summary><ol class="cs-seq">' + v.sequence.map(s => '<li><b>' + esc(s.title) + '</b> — ' + esc(s.components) + '</li>').join('') + '</ol></details></div>';
    }
    const paste = _T('<div class="coach-paste"><label class="label" for="coachPaste">Вставьте обновлённый предмет из игры (Ctrl+Alt+C → Ctrl+V) — Coach определит результат</label><textarea id="coachPaste" class="item-input small" spellcheck="false" placeholder="Item Class: …"></textarea><div class="actions"><button class="btn primary" data-c="ingest">') + esc(_T('Проверить результат')) + '</button></div></div>';
    const wrong = C.showWrong ? wrongHTML(chk) : '';
    el.innerHTML = statusBox + '<div class="coach-grid">' + left + '<div>' + main + wrong + paste + '</div></div>';
    wireCommon(el);
    const go = el.querySelector('[data-halt]'); if (go) go.addEventListener('click', () => { UI.goOn(true); renderCoach(); });
    el.querySelectorAll('[data-c]').forEach(b => {
      const a = b.dataset.c;
      if (a === 'seq') { b.addEventListener('toggle', () => { C.showSeq = b.open; }); return; }
      b.addEventListener('click', () => {
        if (a === 'done') { C.waiting = { rev: S.rev.id, title: v.main.title }; renderCoach(); setTimeout(() => { const t = $('#coachPaste'); if (t) t.focus(); }, 0); }
        if (a === 'update') { const t = $('#coachPaste'); if (t) { t.focus(); t.scrollIntoView({ block: 'center' }); } }
        if (a === 'ingest') { const t = $('#coachPaste'); if (t && t.value.trim()) { $('#raw').value = t.value; UI.ingest(t.value, 'coach'); } else UI.toast(_T('Вставьте текст предмета')); }
        if (a === 'wrong') { C.showWrong = !C.showWrong || !!(chk && chk.toSeq === S.rev.seq); renderCoach(); }
        if (a === 'why') { C.why = !C.why; renderCoach(); }
        if (a === 'alt') { if (C.altShown) C.altIndex++; C.altShown = true; renderCoach(); }
        if (a === 'confirm') { S.confirmed[b.dataset.key] = true; UI.render(); }
      });
    });
    const ta = $('#coachPaste');
    if (ta) ta.addEventListener('paste', e => { const text = e.clipboardData && e.clipboardData.getData('text'); if (text && /Item Class\s*:/i.test(text)) { e.preventDefault(); ta.value = text; $('#raw').value = text; UI.ingest(text, 'coach'); } });
  }
  /** What counts as a hit, how likely it is and what the step costs — the same numbers as on the plan card. */
  function coachFacts(st) {
    if (!st) return ''; const P = root.PCL.Prices, chk = root.PCL.Profit.checkpoint(st, S.an), book = S.priceClient ? S.priceClient.book() : null;
    const c = book ? P.stepCost(st, book, UI.manualPrices()) : null, hits = chk && chk.hits ? chk.hits : [];
    return (hits.length ? '<dt>' + esc(_T('Удача')) + '</dt><dd>' + hits.slice(0, 4).map(h => esc(h.line) + ' <small>T1–T' + h.tier + '</small>').join('<br>') + (hits.length > 4 ? '<br><small>+' + (hits.length - 4) + '</small>' : '') + '</dd>' : '') +
      (chk && chk.chance && chk.chance.hi > 0 ? '<dt>' + esc(_T('Шанс удачи (оценка)')) + '</dt><dd><b>' + esc(root.PCL.Odds.text(chk.chance)) + '</b></dd>' : '') +
      (c && c.lines && c.lines.length ? '<dt>' + esc(_T('Цена шага')) + '</dt><dd>' + esc(c.cost !== null ? UI.fmtC(c.cost) + ' Chaos' : (c.known > 0 ? '≥ ' + UI.fmtC(c.known) + ' Chaos · ' : '') + _T('цена неизвестна: ') + c.unknown.join(', ')) + '</dd>' : '');
  }
  function wrongHTML(chk) {
    if (!chk || chk.toSeq !== S.rev.seq || chk.status === 'as_planned' || chk.status === 'no_change' || chk.status === 'new_item') {
      return _T('<div class="cs-wrong"><div class="sectionlabel">Что пошло не так</div><p>Чтобы разобрать неудачу, Coach нужен реальный предмет после действия: вставьте его ниже. По одному нажатию кнопки состояние предмета не меняется.</p></div>');
    }
    const c = chk.compare || {};
    return _T('<div class="cs-wrong"><div class="sectionlabel">Разбор результата · ревизия #') + chk.fromSeq + ' → #' + chk.toSeq + '</div><p>' + esc(chk.explain) + '</p>' +
      _T('<div class="dgrid"><div><b>Появилось</b>') + (chk.diff.added.length ? chk.diff.added.map(a => '<div>+ ' + esc(a) + '</div>').join('') : '<div class="muted">—</div>') + _T('</div><div><b>Потеряно</b>') + (chk.losses.length ? chk.losses.map(l => '<div class="' + (l.valuable ? 'errt' : '') + '">− ' + esc(l.text) + (l.rec ? ' <span class="qbadge q-' + esc(l.locked ? 'LOCKED' : l.rec) + '">' + esc(l.locked ? 'LOCKED' : l.rec) + '</span>' : '') + '</div>').join('') : '<div class="muted">—</div>') + '</div></div>' +
      (chk.recovery && chk.recovery.length ? _T('<div class="sectionlabel">Способы восстановления</div><table class="tbl"><tr><th>Стратегия</th><th>Первый шаг</th><th>Шагов</th><th>6/6</th></tr>') + chk.recovery.map(r => '<tr><td>' + esc(r.strategy) + '</td><td>' + esc(r.first) + '</td><td>' + r.steps + '</td><td>' + (r.reachesFull ? _T('да') : _T('нет')) + '</td></tr>').join('') + '</table>' : '') +
      (c.continue ? _T('<div class="sectionlabel">Продолжить или начать заново</div><table class="tbl"><tr><th></th><th>Шагов</th><th>Ресурсов</th><th>Случайных шагов</th><th>6/6</th></tr><tr class="') + (c.recommend === 'continue' ? 'best' : '') + _T('"><td>Продолжить этот предмет</td><td>') + c.continue.steps + '</td><td>' + c.continue.resources + '</td><td>' + c.continue.random + '</td><td>' + (c.continue.reachesFull ? _T('да') : _T('нет')) + '</td></tr>' +
        (c.restart ? '<tr class="' + (c.recommend === 'restart' ? 'best' : '') + _T('"><td>Новая попытка с Normal-базы</td><td>') + c.restart.steps + '</td><td>' + c.restart.resources + '</td><td>' + c.restart.random + '</td><td>' + (c.restart.reachesFull ? _T('да') : _T('нет')) + '</td></tr>' : '') + _T('</table><p class="muted">Количество ресурсов — при удачных исходах; новая база в счёт не входит. Игровая вероятность неизвестна.</p>') : '') + '</div>';
  }

  // ===================================================================== 2. WHAT-IF SIMULATOR
  const OPS = [['exalt', 'Exalted Orb'], ['chaos', 'Chaos Orb'], ['annul', 'Orb of Annulment'], ['desecrate', 'Abyssal Bone (Desecrate)'], ['reveal', 'Reveal — Well of Souls'], ['forgemark', 'Forgemark (Hide / Iron / Gold)'], ['reforge', "Reforging — Varric's Reforging Bench"], ['catalyst', 'Catalyst'], ['regal', 'Regal Orb'], ['augment', 'Orb of Augmentation'], ['transmute', 'Orb of Transmutation']];
  const OMENS_FOR = {
    exalt: ['omen-greater-exaltation', 'omen-sinistral-exaltation', 'omen-dextral-exaltation', 'omen-catalysing-exaltation'], chaos: ['omen-whittling', 'omen-sinistral-erasure', 'omen-dextral-erasure'],
    annul: ['omen-sinistral-annulment', 'omen-dextral-annulment', 'omen-light'], desecrate: ['omen-sinistral-necromancy', 'omen-dextral-necromancy'], reveal: ['omen-abyssal-echoes'], regal: ['omen-sinistral-coronation', 'omen-dextral-coronation']
  };
  function resetWhatIf() {
    const W = T.whatif;
    W.routes = S.an ? Tools.presetRoutes(S.rev.item, S.an) : [];
    W.rev = S.rev ? S.rev.id : null; W.results = null; W.resultsRev = null; W.selected = null; W.confirm = false; W.editing = null;
  }
  function renderWhatIf() {
    const el = panel('whatif'); const W = T.whatif;
    if (!S.an) { el.innerHTML = needItem(); wireCommon(el); return; }
    if (W.rev !== S.rev.id) { const had = !!W.results; resetWhatIf(); if (had) W.autorun = true; }
    const item = S.rev.item;
    const routeCard = (r, i) => '<div class="wi-route' + (W.selected === r.id ? ' sel' : '') + '"><div class="wi-rhead"><b>ROUTE ' + esc(r.id) + '</b><input class="wi-name" data-i="' + i + '" value="' + esc(r.name) + _T('" aria-label="Название маршрута"><button class="btn mini ghost" data-w="del" data-i="') + i + _T('" aria-label="Удалить маршрут">✕</button></div>') +
      '<ol class="wi-steps">' + r.steps.map((s, j) => '<li><span class="icons">' + icons(Tools.componentsOf(s.op, s.params)) + '</span><span>' + esc(s.label || Tools.stepLabel(s.op, s.params)) + '</span><button class="btn mini ghost" data-w="rmstep" data-i="' + i + '" data-j="' + j + _T('" aria-label="Удалить шаг">−</button></li>')).join('') + '</ol>' +
      (W.editing === i ? stepEditor(i) : '<button class="btn mini" data-w="addstep" data-i="' + i + _T('">+ шаг</button>')) + (r.why ? '<div class="subtle">' + esc(r.why) + '</div>' : '') + '</div>';
    el.innerHTML = _T('<div class="notice inline">Каждый маршрут считается на <b>собственной копии</b> предмета ревизии #') + S.rev.seq + _T('. Текущий предмет и основной план не меняются, пока вы не нажмёте APPLY SELECTED ROUTE и не подтвердите перенос.</div>') +
      '<div class="wi-routes">' + W.routes.map(routeCard).join('') + (W.routes.length < 4 ? _T('<button class="wi-add" data-w="addroute">+ маршрут</button>') : '') + '</div>' +
      _T('<div class="ctrl"><button class="btn ghost" data-w="preset">Заполнить автоматически из текущего предмета</button><label class="omenchk">Попыток на маршрут <select id="wiTrials" class="select mini">') + [1000, 2000, 5000, 10000].map(n => '<option' + (n === W.trials ? ' selected' : '') + '>' + n + '</option>').join('') + '</select></label><label class="omenchk">Seed <input id="wiSeed" class="num" type="number" value="' + W.seed + '"></label><button class="btn primary" data-w="run"' + (W.running ? ' disabled' : '') + '>' + (W.running ? _T('Считаю…') : _T('Сравнить маршруты')) + '</button></div>' +
      '<div id="wiProg" class="prog"></div><div id="wiOut">' + (W.results ? whatIfResults() : '') + '</div>';
    wireCommon(el);
    el.querySelectorAll('.wi-name').forEach(inp => inp.addEventListener('change', () => { W.routes[inp.dataset.i].name = inp.value || W.routes[inp.dataset.i].name; }));
    $('#wiTrials').addEventListener('change', e => { W.trials = Number(e.target.value); });
    $('#wiSeed').addEventListener('change', e => { W.seed = Number(e.target.value) || 1; });
    el.querySelectorAll('[data-w]').forEach(b => b.addEventListener('click', () => {
      const a = b.dataset.w, i = Number(b.dataset.i);
      if (a === 'preset') { resetWhatIf(); renderWhatIf(); }
      if (a === 'addroute') { W.routes.push({ id: String.fromCharCode(65 + W.routes.length), name: _T('Свой маршрут'), steps: [] }); W.editing = W.routes.length - 1; renderWhatIf(); }
      if (a === 'del') { W.routes.splice(i, 1); W.routes.forEach((r, k) => { r.id = String.fromCharCode(65 + k); }); W.results = null; renderWhatIf(); }
      if (a === 'rmstep') { W.routes[i].steps.splice(Number(b.dataset.j), 1); W.results = null; renderWhatIf(); }
      if (a === 'addstep') { W.editing = i; renderWhatIf(); }
      if (a === 'cancelstep') { W.editing = null; renderWhatIf(); }
      if (a === 'savestep') { const st = readStep(i); if (st) { W.routes[i].steps.push(st); W.editing = null; W.results = null; renderWhatIf(); } }
      if (a === 'run') runWhatIf();
      if (a === 'select') { W.selected = b.dataset.id; W.confirm = false; renderWhatIf(); }
      if (a === 'apply') { W.confirm = true; renderWhatIf(); }
      if (a === 'applyno') { W.confirm = false; renderWhatIf(); }
      if (a === 'applyyes') {
        const r = W.routes.find(x => x.id === W.selected); const res = W.results.find(x => x.id === W.selected);
        S.route = { id: r.id, name: r.name, steps: JSON.parse(JSON.stringify(r.steps)), pos: 0, revId: S.rev.id, why: r.why, risk: res ? _T('Модельно: нужный результат ') + pct(res.pRoute) + _T(', потеря ценного мода ') + pct(res.pLostKeep) + '.' : null, reason: _T('Маршрут выбран в What-If.') };
        W.confirm = false; UI.render(); UI.toast(_T('Маршрут ') + r.id + _T(' перенесён в Crafting Plan — его ведёт AI Crafting Coach'));
      }
    }));
    const opSel = $('#wiOp'); if (opSel) opSel.addEventListener('change', () => { W.editOp = opSel.value; renderWhatIf(); });
    if (W.autorun) { W.autorun = false; runWhatIf(); }
  }
  function stepEditor(i) {
    const W = T.whatif; const op = W.editOp || 'exalt'; const item = S.rev.item;
    const om = (OMENS_FOR[op] || []).map(id => '<label class="omenchk"><input type="checkbox" class="wiOmen" value="' + id + '">' + esc(Tools.nameOf(id)) + '</label>').join('');
    let extra = '';
    if (op === 'exalt') extra = '<select id="wiGrade" class="select mini"><option value="">Exalted Orb</option><option value="greater">Greater Exalted Orb</option><option value="perfect">Perfect Exalted Orb</option></select>';
    if (op === 'catalyst') extra = '<select id="wiCat" class="select mini">' + root.PCL.Knowledge.CATALYSTS.filter(c => root.PCL.Catalyst.compat(item, c.id).ok).map(c => '<option value="' + c.id + '">' + esc(c.name) + '</option>').join('') + '</select>';
    if (op === 'desecrate') extra = '<select id="wiBone" class="select mini">' + (Data.bonesFor ? Data.bonesFor(item.itemClass) : Data.BONES).map(b => '<option value="' + b.id + '">' + esc(b.name) + '</option>').join('') + '</select>';
    if (op === 'forgemark') extra = '<select id="wiMat" class="select mini">' + (Data.FORGE_MATERIALS || []).filter(f => Emulator.forgeCheck(item, { material: f.id }).ok).map(f => '<option value="' + f.id + '">' + esc(f.name) + '</option>').join('') + _T('</select> мод: <select id="wiTarget" class="select mini">') + item.mods.map((m, k) => '<option value="' + k + '">' + esc(m.lines.join(' / ')) + '</option>').join('') + '</select>';
    return '<div class="wi-editor"><select id="wiOp" class="select mini">' + OPS.map(([v, n]) => '<option value="' + v + '"' + (v === op ? ' selected' : '') + '>' + esc(n) + '</option>').join('') + '</select>' + extra + '<div>' + om + '</div><button class="btn mini primary" data-w="savestep" data-i="' + i + _T('">Добавить шаг</button><button class="btn mini ghost" data-w="cancelstep">Отмена</button></div>');
  }
  function readStep() {
    const op = $('#wiOp').value; const params = { omens: [...document.querySelectorAll('.wiOmen:checked')].map(x => x.value) };
    if (op === 'exalt') params.grade = $('#wiGrade').value || null;
    if (op === 'desecrate') { params.bone = $('#wiBone') && $('#wiBone').value; if (!params.bone) { UI.toast(_T('Нет подходящей кости для этого класса')); return null; } }
    if (op === 'catalyst') { params.catalyst = $('#wiCat') && $('#wiCat').value; if (!params.catalyst) { UI.toast(_T('Catalyst не подходит к этому предмету')); return null; } delete params.omens; }
    if (op === 'reveal') params.autoReroll = params.omens.includes('omen-abyssal-echoes');
    if (op === 'forgemark') { params.material = $('#wiMat') && $('#wiMat').value; if (!params.material) { UI.toast(_T('Нет подходящего материала Forgemark')); return null; } params.target = Number($('#wiTarget').value); params.targetText = S.rev.item.mods[params.target].lines.join(' / '); delete params.omens; }
    return { op, params, label: Tools.stepLabel(op, params) };
  }
  function runWhatIf() {
    const W = T.whatif; const routes = W.routes.filter(r => r.steps.length);
    if (!routes.length) { UI.toast(_T('Добавьте шаги в маршрут')); return; }
    W.running = true; const revId = S.rev.id; const job = (W.job = (W.job || 0) + 1);
    const done = res => { if (job !== W.job || !S.rev || S.rev.id !== revId) return; W.running = false; W.results = res; W.resultsRev = revId; if (T.active === 'whatif') renderWhatIf(); };
    const msg = { type: 'whatif', job, item: Emulator.serialize(S.rev.item), routes, trials: W.trials, seed: W.seed, evalOpts: evalOpts() };
    const w = makeWorker();
    if (T.active === 'whatif') renderWhatIf();
    if (w) {
      w.onmessage = e => { const d = e.data; if (d.progress) { const p = $('#wiProg'); if (p) p.innerHTML = '<div class="bar"><i style="width:' + (d.progress.done / d.progress.total * 100) + _T('%"></i></div><span>Маршрут ') + d.progress.done + _T(' из ') + d.progress.total + ' (Worker)</span>'; } else { w.terminate(); if (d.error) { W.running = false; UI.toast('What-If: ' + d.error); renderWhatIf(); } else done(d.result); } };
      w.onerror = e => { w.terminate(); W.running = false; UI.toast('Worker: ' + (e.message || _T('ошибка'))); renderWhatIf(); };
      w.postMessage(Object.assign({ lang: root.PCL.I18N ? root.PCL.I18N.lang : 'src' }, msg));
    } else setTimeout(() => done(routes.map(r => Tools.runWhatIf(S.rev.item, S.an, r, { trials: W.trials, seed: W.seed }))), 20);
  }
  function whatIfResults() {
    const W = T.whatif; const R = W.results;
    const col = f => R.map(r => '<td>' + f(r) + '</td>').join('');
    const list = (arr, keepFlag) => arr.slice(0, 6).map(x => '<div class="' + (keepFlag && x.keep ? 'errt' : '') + '">' + esc(x.mod) + ' <small>' + pct(x.p) + '</small></div>').join('') || '<span class="muted">—</span>';
    const pr = UI.prices(), costOf = r => Object.entries(r.used || {}).reduce((t, [id, n]) => (t === null || typeof pr[id] !== 'number' ? (/^(well-of-souls|conquerors_reforging_bench)$/.test(id) ? t : null) : t + pr[id] * n), 0), money = v => v === null ? '<span class="muted">Price unavailable</span>' : UI.fmtC(v) + ' c';
    const stake = S.rev ? S.itemChaos[S.rev.item.fingerprint] || 0 : 0, cmp = Tools.compareWhatIf(R, { cost: costOf, stake });
    const rows = [
      [_T('Цена попытки'), r => '<b>' + money(costOf(r)) + '</b>'],
      [_T('Сильных нужных модов*'), r => '<b>' + num(r.eGood) + '</b><small>' + esc(_T('в среднем за попытку, верхняя половина тиров')) + '</small>'],
      [_T('Цена одного такого мода*'), r => { const c = costOf(r); return c === null || !(r.eGood > 0.005) ? '—' : '<b>' + money((c + stake) / r.eGood) + '</b><small>' + esc(stake ? _T('попытка + цена предмета') : _T('без цены предмета: впишите её над планом')) + '</small>'; }],
      [_T('Тип стратегии'), r => esc(r.family.label)],
      [_T('Могут появиться'), r => r.noHandler ? '<span class="errt">' + esc(r.noHandler) + '</span>' : list(r.appear)],
      [_T('Могут быть потеряны'), r => list(r.lost, true)],
      ['Orbs', r => r.resources.orbs], ['Omens', r => r.resources.omens], ['Bones / Forgemarks', r => r.resources.bonesForgemarks], ['Essences', r => r.resources.essences],
      [_T('Нужный результат*'), r => '<b>' + pct(r.pRoute) + _T('</b><small>все добавленные моды полезны и ценные не потеряны</small>')],
      [_T('Цель 6/6 по профилю*'), r => pct(r.p66)],
      [_T('Ожидаемо операций'), r => num(r.avgOps)],
      [_T('Риск'), r => '<span class="riskpill ' + (r.risk === 'high' ? 'high' : r.risk === 'medium' ? 'medium' : 'low') + '">' + esc({ high: _T('высокий'), medium: _T('средний'), low: _T('низкий'), unknown: _T('неизвестен') }[r.risk]) + _T('</span><small>потеря ценного ') + pct(r.pLostKeep) + _T(' · нецелевой мод ') + pct(r.pJunk) + (r.pFractJunk ? _T(' · нецелевой Fractured ') + pct(r.pFractJunk) : '') + '</small>'],
      [_T('Дальнейшие возможности'), r => r.future.freeSlots === null ? '—' : _T('свободно слотов ≈ ') + num(r.future.freeSlots) + _T('<small>Desecration доступна ') + pct(r.future.desecration) + ' · Forgemark ' + pct(r.future.forgemark) + ' · Essence ' + pct(r.future.essence) + '</small>'],
      [_T('Ошибки шагов'), r => r.invalid.length ? r.invalid.map(x => '<small class="errt">' + esc(x.reason) + ' (' + pct(x.p) + ')</small>').join('') : '—']
    ];
    const maxP = Math.max(0.0001, ...R.map(r => r.eGood || 0));
    const chart = _T('<div class="hbars" role="img" aria-label="Сильных нужных модов в среднем за попытку (модель)">') + R.map(r => '<div class="hb" title="ROUTE ' + esc(r.id) + ': ' + num(r.eGood) + _T(' (модель, ') + r.trials + _T(' попыток)"><span class="hbl">') + esc(r.id) + '</span><span class="hbt"><i style="width:' + ((r.eGood || 0) / maxP * 100) + '%"></i></span><span class="hbv">' + num(r.eGood) + '</span></div>').join('') + '</div>';
    return _T('<div class="sectionlabel">Сравнение маршрутов · ревизия #') + S.rev.seq + _T(' · Monte Carlo по модели (seed ') + R[0].seed + ')</div><p class="muted small">' + esc(_T('Сильных нужных модов в среднем за попытку')) + '</p>' + chart +
      '<div class="tblwrap"><table class="tbl wi-table"><tr><th></th>' + R.map(r => '<th>ROUTE ' + esc(r.id) + '<small>' + esc(r.route) + '</small><button class="btn mini ' + (W.selected === r.id ? 'primary' : 'ghost') + '" data-w="select" data-id="' + esc(r.id) + '">' + (W.selected === r.id ? _T('выбран') : _T('выбрать')) + '</button></th>').join('') + '</tr>' +
      rows.map(([n, f]) => '<tr><th>' + esc(n) + '</th>' + col(f) + '</tr>').join('') + '</table></div>' +
      _T('<p class="muted">* Monte Carlo по весам модов, которые измерило сообщество, — оценка, не игровая вероятность. ') + (cmp ? esc(cmp.text) : '') + '</p>' +
      (W.selected ? (W.confirm ? _T('<div class="lockwarn"><b>Перенести ROUTE ') + esc(W.selected) + _T(' в основной Crafting Plan?</b> Coach будет вести шаги этого маршрута, пока предмет не отклонится от него. <button class="btn mini primary" data-w="applyyes">Да, перенести</button> <button class="btn mini ghost" data-w="applyno">Отмена</button></div>') : '<div class="actions"><button class="btn primary" data-w="apply">APPLY SELECTED ROUTE</button></div>') : '');
  }

  // ===================================================================== 3. BATCH SIMULATOR
  function batchStrategies() {
    const out = [['plan:optimal', _T('Optimal — адаптивно (как Coach)')], ['plan:safe', _T('Safe — адаптивно')], ['plan:high', _T('High Investment — адаптивно')], ['route:optimal', _T('Optimal — фиксированный маршрут')], ['route:safe', _T('Safe — фиксированный маршрут')], ['route:high', _T('High — фиксированный маршрут')]];
    for (const r of (T.whatif.rev === (S.rev && S.rev.id) ? T.whatif.routes || [] : []).filter(r => r.steps.length)) out.push(['whatif:' + r.id, 'What-If ROUTE ' + r.id + ': ' + r.name]);
    return out;
  }
  function strategyArg(id) {
    if (id.startsWith('whatif:')) { const r = T.whatif.routes.find(x => x.id === id.slice(7)); return r ? { kind: 'whatif', route: r } : 'plan:optimal'; }
    return id;
  }
  function renderBatch() {
    const el = panel('batch'); const B = T.batch;
    if (!S.an) { el.innerHTML = needItem(); wireCommon(el); return; }
    if (!S.an.canPlan) { el.innerHTML = _T('<div class="empty">План для этого предмета не строится — Batch Simulator нечего запускать.</div>'); return; }
    const stale = B.state && B.rev !== S.rev.id;
    const st = B.state, sum = st ? Tools.batchSummary(st) : null;
    const strategies = batchStrategies();
    const used = {}; S.an.strategies.optimal.steps.concat(S.an.strategies.high.steps).forEach(s => s.components.forEach(c => { if (c.type !== 'place') used[c.id] = c.name; }));
    const pr = UI.prices(), noPrice = Object.keys(used).filter(id => typeof pr[id] !== 'number');
    el.innerHTML = _T('<div class="notice inline">Массовая симуляция на <b>копиях</b> предмета ревизии #') + S.rev.seq + _T(' тем же движком, что строит Crafting Plan (Engine + Emulator, Calc.runOnce). Seed фиксируется: одинаковый seed → одинаковый результат, в том числе после остановки и продолжения.</div>') +
      _T('<div class="ctrl"><label class="omenchk">Стратегия <select id="bStrat" class="select">') + strategies.map(([v, n]) => '<option value="' + esc(v) + '"' + (v === B.strategy ? ' selected' : '') + '>' + esc(n) + '</option>').join('') + '</select></label>' +
      _T('<label class="omenchk">Симуляций <select id="bRuns" class="select mini">') + [1000, 10000, 100000, 1000000].map(n => '<option value="' + n + '"' + (n === B.runs ? ' selected' : '') + '>' + n.toLocaleString((globalThis.PCL.I18N ? globalThis.PCL.I18N.locale() : undefined)) + '</option>').join('') + '</select></label>' +
      '<label class="omenchk">Random Seed <input id="bSeed" class="num" type="number" value="' + B.seed + _T('"></label><button class="btn mini ghost" id="bNewSeed">новый seed</button></div>') +
      '<details class="stepmore"' + (noPrice.length ? ' open' : '') + '><summary>' + esc(_T('Цены ресурсов: с рынка ') + (Object.keys(used).length - noPrice.length) + _T(' из ') + Object.keys(used).length + (noPrice.length ? _T(' — впишите недостающие') : '')) + '</summary><div class="prices">' + Object.entries(used).map(([id, n]) => '<label>' + esc(n) + '<input class="num bprice" data-id="' + esc(id) + '" type="number" step="0.01" min="0" value="' + (pr[id] ?? '') + _T('" placeholder="цена"></label>')).join('') + _T('</div><p class="muted">Цены не выдумываются: без них показывается только количество ресурсов.</p></details>') +
      '<div class="actions"><button class="btn primary" id="bStart"' + (B.running ? ' disabled' : '') + _T('>Запустить</button><button class="btn ghost" id="bStop"') + (B.running ? '' : ' disabled') + _T('>Стоп</button><button class="btn ghost" id="bCont"') + (!B.running && st && !stale && st.done < st.cfg.runs && !st.noHandler ? '' : ' disabled') + _T('>Продолжить</button><button class="btn ghost" id="bReset"') + (st && !B.running ? '' : ' disabled') + _T('>Сбросить</button></div>') +
      '<div id="bProg" class="prog">' + (st ? progHTML(st) : '') + '</div>' +
      (stale ? _T('<div class="notice err inline">Основной предмет изменился (сейчас ревизия #') + S.rev.seq + _T('). Результаты ниже относятся к ревизии #') + esc(B.revSeq) + _T(' — запустите заново.</div>') : '') +
      (B.runs === 1000000 && B.strategy.startsWith('plan:') ? _T('<div class="notice inline">1 000 000 адаптивных симуляций — это долго: план пересчитывается после каждого шага. Время оценивается после первой порции; работу можно остановить и продолжить.</div>') : '') +
      '<div id="bOut">' + (sum ? batchResultsHTML(sum) : '') + '</div>';
    wireCommon(el);
    $('#bStrat').addEventListener('change', e => { B.strategy = e.target.value; });
    $('#bRuns').addEventListener('change', e => { B.runs = Number(e.target.value); renderBatch(); });
    $('#bSeed').addEventListener('change', e => { B.seed = (Number(e.target.value) >>> 0) || 1; });
    $('#bNewSeed').addEventListener('click', () => { B.seed = (Date.now() ^ (Math.random() * 1e9)) >>> 0; renderBatch(); });
    el.querySelectorAll('.bprice').forEach(i => i.addEventListener('change', () => { const p = UI.prices(); if (i.value === '') delete p[i.dataset.id]; else p[i.dataset.id] = Number(i.value); UI.savePrices(p); }));
    $('#bStart').addEventListener('click', () => startBatch(false));
    $('#bStop').addEventListener('click', () => stopBatch(false));
    $('#bCont').addEventListener('click', () => startBatch(true));
    $('#bReset').addEventListener('click', () => { B.state = null; renderBatch(); });
  }
  function progHTML(st) {
    const B = T.batch; const p = st.done / st.cfg.runs;
    const per = st.done ? st.ms / st.done : null;
    const eta = per !== null && st.done < st.cfg.runs ? Tools.estimateTime(per, st.cfg.runs - st.done) : 0;
    return '<div class="bar"><i style="width:' + (p * 100).toFixed(2) + '%"></i></div><span>' + st.done.toLocaleString((globalThis.PCL.I18N ? globalThis.PCL.I18N.locale() : undefined)) + ' / ' + st.cfg.runs.toLocaleString((globalThis.PCL.I18N ? globalThis.PCL.I18N.locale() : undefined)) + ' · ' + (B.running ? _T('выполняется (Worker)') : st.done >= st.cfg.runs ? 'Completed' : _T('остановлено')) + (per !== null ? ' · ' + num(per) + _T(' мс/попытка') + (eta ? _T(' · осталось ≈ ') + fmtTime(eta) : '') : '') + '</span>';
  }
  const fmtTime = s => s < 60 ? Math.round(s) + _T(' с') : s < 3600 ? Math.round(s / 60) + _T(' мин') : (s / 3600).toFixed(1) + _T(' ч');
  function startBatch(resume) {
    const B = T.batch;
    if (!resume) { B.state = null; B.seed = (Number($('#bSeed').value) >>> 0) || 1; }
    const revId = S.rev.id; B.rev = revId; B.revSeq = S.rev.seq; B.running = true;
    const job = (B.job = (B.job || 0) + 1);
    const item = Emulator.serialize(S.rev.item);
    const strategy = strategyArg(resume && B.state ? B.state.cfg.strategyId || B.strategy : B.strategy);
    const opts = { seed: B.seed, runs: B.runs, prices: UI.prices() };
    const live = () => job === B.job && B.running && S.rev && S.rev.id === revId;
    const chunkSize = () => { const st = B.state; if (!st || !st.done) return 10; const per = Math.max(0.01, st.ms / st.done); return Math.max(10, Math.min(5000, Math.round(250 / per))); };
    const after = () => { if (T.active === 'batch') { const pg = $('#bProg'); if (pg) pg.innerHTML = progHTML(B.state); const o = $('#bOut'); if (o) o.innerHTML = batchResultsHTML(Tools.batchSummary(B.state)); } };
    const finish = () => { B.running = false; if (B.worker) { B.worker.terminate(); B.worker = null; } if (T.active === 'batch') renderBatch(); };
    const w = makeWorker();
    if (w) {
      B.worker = w;
      w.onmessage = e => {
        const d = e.data; if (!live()) return;
        if (d.error) { UI.toast('Batch: ' + d.error); finish(); return; }
        if (d.progress) { if (T.active === 'batch') { const pg = $('#bProg'); if (pg) pg.innerHTML = progHTML(Object.assign({}, B.state, { done: d.progress.done })); } return; }
        B.state = d.state; after();
        if (B.state.noHandler || B.state.done >= B.state.cfg.runs) { finish(); return; }
        w.postMessage({ lang: root.PCL.I18N ? root.PCL.I18N.lang : 'src', type: 'batch-chunk', job, state: B.state, count: chunkSize() });
      };
      w.onerror = e => { UI.toast('Worker: ' + (e.message || _T('ошибка'))); finish(); };
      w.postMessage({ lang: root.PCL.I18N ? root.PCL.I18N.lang : 'src', type: 'batch-init', job, item, strategy, opts, evalOpts: evalOpts(), state: resume ? B.state : null });
    } else {
      // No Worker: same code on the main thread in small slices.
      const it = Emulator.revive(item);
      if (!resume || !B.state) B.state = Tools.batchState(Tools.batchConfig(it, S.an, strategy, opts));
      const tick = () => { if (!live()) return; Tools.batchRun(it, B.state, Math.min(200, chunkSize())); after(); if (B.state.noHandler || B.state.done >= B.state.cfg.runs) finish(); else setTimeout(tick, 0); };
      setTimeout(tick, 0);
    }
    renderBatch();
  }
  function stopBatch(stale) {
    const B = T.batch; B.running = false; B.job = (B.job || 0) + 1;
    if (B.worker) { B.worker.terminate(); B.worker = null; }
    if (!stale && T.active === 'batch') renderBatch();
  }
  function histHTML(hist, label, unit) {
    const keys = Object.keys(hist).map(Number).sort((a, b) => a - b);
    const tot = keys.reduce((t, k) => t + hist[k], 0) || 1; const max = Math.max(...keys.map(k => hist[k]), 1);
    return '<div class="hist" role="img" aria-label="' + esc(label) + '">' + keys.map(k => '<div class="hcol" title="' + esc(k + ' ' + unit + ': ' + hist[k].toLocaleString((globalThis.PCL.I18N ? globalThis.PCL.I18N.locale() : undefined)) + ' (' + pct(hist[k] / tot) + ')') + '"><span class="hv">' + pct(hist[k] / tot) + '</span><i style="height:' + (hist[k] / max * 100) + '%"></i><span class="hk">' + k + '</span></div>').join('') + '</div><div class="subtle">' + esc(label) + '</div>';
  }
  function batchResultsHTML(s) {
    if (s.noHandler) return _T('<div class="notice err inline">Стратегия содержит шаг без обработчика: ') + esc(s.noHandler) + _T(' — симуляция остановлена, результат не выдумывается.</div>');
    if (!s.runs) return '';
    const cur = Object.entries(s.avgCurrency).filter(([id]) => id !== 'well-of-souls' && id !== 'conquerors_reforging_bench').sort((a, b) => b[1] - a[1]);
    const tile = (k, v, sub) => '<div class="kpi"><small>' + esc(k) + '</small><b>' + v + '</b>' + (sub ? '<span>' + sub + '</span>' : '') + '</div>';
    return '<div class="sectionlabel">' + esc(s.label) + ' · ' + esc(s.family.label) + ' · ' + s.runs.toLocaleString((globalThis.PCL.I18N ? globalThis.PCL.I18N.locale() : undefined)) + _T(' симуляций · seed ') + s.seed + '</div>' +
      '<div class="kpis">' + tile('Success Rate', pct(s.successRate), s.ci95 ? _T('95% интервал ') + pct(s.ci95[0]) + '–' + pct(s.ci95[1]) : '') + tile('Target Affixes Obtained', num(s.targetAffixes.avg) + ' / ' + s.targetAffixes.required, _T('в среднем')) + tile('Full 6/6 Completion', pct(s.full66)) +
      tile('Average Attempts', num(s.avgAttempts), _T('действий на попытку')) + tile('Median Attempts', num(s.medianAttempts)) + tile('Average Cost', s.avgCost === null ? '—' : num(s.avgCost), s.avgCost === null ? _T('цены не заданы') : _T('по введённым ценам')) + '</div>' +
      '<div class="probcards"><div class="rk exact"><small>EXACT PROBABILITY</small><b>' + (s.exact.p === null ? _T('недоступна') : pct(s.exact.p)) + '</b><span>' + esc(s.exact.note) + '</span></div><div class="rk sim"><small>MONTE CARLO ESTIMATE</small><b>' + pct(s.monteCarlo.p) + '</b><span>' + esc(s.monteCarlo.note) + '</span></div><div class="rk unk"><small>UNKNOWN PROBABILITY</small><b>Unknown</b><span>' + esc(s.unknown.note) + _T(' Результат симуляции — не гарантия.</span></div></div>') +
      _T('<div class="twocol"><div><div class="sectionlabel">Distribution of Results — выполнено целевых требований</div>') + histHTML(s.targetAffixes.hist, _T('из ') + s.targetAffixes.required + _T(' требований цели'), _T('требований')) + _T('</div><div><div class="sectionlabel">Распределение числа действий</div>') + histHTML(s.attemptHist, _T('действий за попытку'), _T('действий')) + '</div></div>' +
      _T('<div class="sectionlabel">Average Currency Consumption (на попытку)</div><div class="curlist">') + (cur.length ? cur.map(([id, v]) => '<span class="cur">' + UI.iconHTML(comp(id)) + esc(Tools.nameOf(id)) + ' <b>' + num(v) + '</b></span>').join('') : '<span class="muted">—</span>') + '</div>' +
      _T('<div class="twocol"><div class="outcome"><div class="sectionlabel">Best Outcome · попытка #') + (s.best.run + 1) + ' · ' + s.best.hit + '/' + s.targetAffixes.required + ' · ' + s.best.actions + _T(' действий</div>') + s.best.mods.map(m => '<div>' + esc(m) + '</div>').join('') + _T('</div><div class="outcome"><div class="sectionlabel">Worst Outcome · попытка #') + (s.worst.run + 1) + ' · ' + s.worst.hit + '/' + s.targetAffixes.required + ' · ' + s.worst.actions + _T(' действий</div>') + s.worst.mods.map(m => '<div>' + esc(m) + '</div>').join('') + '</div></div>' +
      (Object.keys(s.failures).length ? _T('<p class="muted">Причины неуспеха: ') + Object.entries(s.failures).map(([k, v]) => esc(k) + ' ' + pct(v / s.runs)).join(', ') + (s.invalidRuns ? _T(' · попыток с недопустимым шагом: ') + s.invalidRuns : '') + '</p>' : '');
  }

  // ===================================================================== 4. ABYSS MOD FINDER
  const CLASSES = Data.SNAPSHOT ? [...new Set(Object.values(Data.POOLS).filter(p => p.source === 'repoe').map(p => p.itemClass))].sort() : ['Boots', 'Gloves', 'Helmets', 'Body Armours', 'Shields', 'Belts', 'Rings', 'Amulets', 'Weapons', 'Quivers', 'Jewels', 'Waystones'];
  function abyssDefaults() {
    const it = S.rev && S.rev.item;
    return { itemClass: it && CLASSES.includes(it.itemClass) ? it.itemClass : 'Boots', baseType: it && Data.ITEM_BASES[it.baseType] ? it.baseType : '', itemLevel: it ? it.itemLevel : 81, family: '', side: '', minTier: '', grade: '' };
  }
  function renderAbyss() {
    const el = panel('abyss'); const A = T.abyss;
    if (!A.q) A.q = abyssDefaults();
    if (A.linked && S.rev && A.linkedRev !== S.rev.id) { A.q = Object.assign(A.q, abyssDefaults(), { family: A.q.family, side: A.q.side, minTier: A.q.minTier, grade: A.q.grade }); A.linkedRev = S.rev.id; }
    const q = A.q;
    const r = Tools.abyssFind(Object.assign({}, q, { itemLevel: Number(q.itemLevel) || null, minTier: Number(q.minTier) || null, family: q.family || null, side: q.side || null, grade: q.grade || null, item: A.linked && S.rev ? S.rev.item : null }));
    const bases = Object.values(Data.ITEM_BASES).filter(b => b.item_class === q.itemClass);
    const pool = bases.length ? Data.pool(bases[0].pool) : null;
    const famOpts = pool ? pool.families.filter(f => !q.side || f.side === q.side) : [];
    const boneRow = b => '<tr class="' + (r.recommendedBone && b.id === r.recommendedBone.id ? 'best' : b.ok ? '' : 'off') + '"><td>' + UI.iconHTML(comp(b.id)) + '</td><td><b>' + esc(b.name) + '</b>' + (b.minModLevel ? _T('<small>мод ≥ ') + b.minModLevel + '</small>' : '') + (b.maxItemLevel ? '<small>iLvl ≤ ' + b.maxItemLevel + '</small>' : '') + '</td><td>' + (b.ok ? (r.recommendedBone && b.id === r.recommendedBone.id ? _T('<b class="ok">рекомендована</b>') : _T('подходит')) : '<small class="muted">' + esc(b.reason) + '</small>') + '</td></tr>';
    el.innerHTML = '<div class="ctrl wrap">' +
      '<label class="omenchk">Item Class <select class="select mini" data-a="itemClass">' + CLASSES.map(c => '<option' + (c === q.itemClass ? ' selected' : '') + '>' + c + '</option>').join('') + '</select></label>' +
      _T('<label class="omenchk">Base Type <select class="select mini" data-a="baseType"><option value="">— любая —</option>') + bases.map(b => '<option' + (b.name === q.baseType ? ' selected' : '') + '>' + esc(b.name) + '</option>').join('') + '</select></label>' +
      '<label class="omenchk">Item Level <input class="num" type="number" min="1" max="100" data-a="itemLevel" value="' + esc(q.itemLevel || '') + '"></label>' +
      _T('<label class="omenchk">Prefix / Suffix <select class="select mini" data-a="side"><option value="">любая</option><option') + (q.side === 'Prefix' ? ' selected' : '') + '>Prefix</option><option' + (q.side === 'Suffix' ? ' selected' : '') + '>Suffix</option></select></label>' +
      _T('<label class="omenchk">Desired Modifier <select class="select mini" data-a="family"><option value="">— все —</option>') + famOpts.map(f => '<option value="' + f.id + '"' + (f.id === q.family ? ' selected' : '') + '>' + esc((Data.TEXT[f.id] || [f.id]).join(' / ') + ' (' + f.side + ')') + '</option>').join('') + '</select></label>' +
      '<label class="omenchk">Minimum Tier <input class="num" type="number" min="1" max="12" data-a="minTier" value="' + esc(q.minTier || '') + '" placeholder="—"></label>' +
      _T('<label class="omenchk">Bone Grade <select class="select mini" data-a="grade"><option value="">авто</option>') + ['gnawed', 'preserved', 'ancient'].map(g => '<option value="' + g + '"' + (g === q.grade ? ' selected' : '') + '>' + g[0].toUpperCase() + g.slice(1) + '</option>').join('') + '</select></label>' +
      '<label class="omenchk"><input type="checkbox" id="abLinked"' + (A.linked ? ' checked' : '') + _T('> учитывать текущий предмет') + (S.rev ? ' (#' + S.rev.seq + ')' : '') + '</label></div>' +
      (r.stateIssues.length ? r.stateIssues.map(t => '<div class="notice err inline">' + esc(t) + '</div>').join('') : '') +
      '<div class="twocol"><div><div class="sectionlabel">' + esc(_T('Какую кость брать')) + '</div>' + (() => { const rec = b => (r.recommendedBone && b.id === r.recommendedBone.id ? 0 : 1), fit = r.bones.filter(b => b.ok).sort((a, b) => rec(a) - rec(b)), no = r.bones.filter(b => !b.ok); const tb = l => '<table class="tbl">' + l.map(boneRow).join('') + '</table>';
        return (fit.length ? tb(fit) : '<p class="muted">' + esc(_T('Ни одна кость не подходит — причины ниже.')) + '</p>') + (no.length ? '<details class="stepmore"' + (fit.length ? '' : ' open') + '><summary>' + esc(_T('Не подходят: ') + no.length) + '</summary>' + tb(no) + '</details>' : ''); })() + '</div>' +
      '<div><div class="sectionlabel">Abyss Omens</div>' + r.omens.map(o => '<div class="omrow ' + (o.use === true ? 'use' : o.unavailable ? 'off' : '') + '">' + UI.iconHTML(comp(o.id)) + '<div><b>' + esc(o.name) + '</b> — ' + (o.use === true ? _T('использовать') : o.use === 'conditional' ? _T('по ситуации') : o.unavailable ? _T('недоступен') : _T('не нужен')) + '<small>' + esc(o.reason) + '</small></div></div>').join('') +
      (r.odds ? _T('<div class="sectionlabel">Шанс увидеть нужный мод среди вариантов Reveal (модель)</div><div class="kpis">') + _T('<div class="kpi"><small>Без Echoes (3 варианта)</small><b>') + pct(r.odds.pIn3) + _T('</b></div><div class="kpi"><small>С Abyssal Echoes (2 набора)</small><b>') + pct(r.odds.pEchoes) + '</b></div></div><p class="muted">' + (r.odds.note ? esc(r.odds.note) + ' ' : '') + _T('Модель равных весов тиров; игровая вероятность — Unknown.</p>') : '') + '</div></div>' +
      '<div class="sectionlabel">Desecrated Modifiers — ' + (r.poolLoaded ? esc(r.pool) + ' · iLvl ' + esc(r.itemLevel || '—') + (r.recommendedBone ? ' · ' + esc(r.recommendedBone.name) : '') : _T('пул класса не загружен')) + '</div>' +
      (r.poolLoaded ? _T('<div class="tblwrap"><table class="tbl"><tr><th>Мод</th><th>Сторона</th><th>Тиры (доступные выделены)</th><th>Лучший доступный</th></tr>') + r.mods.map(m => '<tr class="' + (m.desired ? 'best' : m.reachable ? '' : 'off') + '"><td>' + esc(m.label) + (m.blocked ? '<small class="errt">' + esc(m.blocked) + '</small>' : '') + '</td><td>' + esc(m.side) + '</td><td class="tierchips">' + m.tiers.map(t => '<span class="tc ' + (t.reachable ? 'on' : '') + '" title="' + esc(t.name + ' · iLvl ' + t.ilvl + ' · ' + t.ranges.map(x => x.join('–')).join(' / ')) + '">T' + t.tier + '</span>').join('') + '</td><td>' + (m.bestReachable ? 'T' + m.bestReachable : '—') + '</td></tr>').join('') + '</table></div>' : _T('<div class="empty">Для этого класса пул модов не загружен — список Desecrated-модов не выдумывается. Кости, Omens и правила Well of Souls выше — актуальны.</div>')) +
      '<div class="sectionlabel">Reveal at the Well of Souls</div><ul class="rules">' + r.well.rules.map(t => '<li>' + esc(t) + '</li>').join('') + '</ul>' + (r.exclusivesNote ? '<p class="muted">' + esc(r.exclusivesNote) + '</p>' : '');
    wireCommon(el);
    el.querySelectorAll('[data-a]').forEach(i => i.addEventListener('change', () => { q[i.dataset.a] = i.value; if (i.dataset.a === 'itemClass') { q.baseType = ''; q.family = ''; } if (i.dataset.a === 'side') q.family = ''; renderAbyss(); }));
    $('#abLinked').addEventListener('change', e => { A.linked = e.target.checked; A.linkedRev = null; renderAbyss(); });
  }

  // ===================================================================== 5. MODIFIER EXPLORER
  const TAGS = [['defence', 'Defence'], ['resistance', 'Resistance'], ['life', 'Life'], ['mana', 'Mana'], ['movement', 'Movement Speed'], ['attack_speed', 'Attack Speed'], ['crit', 'Critical Strike'], ['elemental', 'Elemental Damage'], ['physical', 'Physical Damage']];
  function renderExplorer() {
    const el = panel('explorer'); const X = T.explorer; const f = X.f;
    // 7.1.0: opens on the class and level of the item in work; the rest of the database is one click away
    if (!X.touched && S.rev && X.auto !== S.rev.id) { X.auto = S.rev.id; const it = S.rev.item; f.itemClass = CLASSES.includes(it.itemClass) ? it.itemClass : ''; f.baseType = Data.ITEM_BASES[it.baseType] ? it.baseType : ''; f.itemLevel = it.itemLevel || ''; X.more = 0; }
    const res = Tools.explore(Object.assign({}, f, { itemLevel: Number(f.itemLevel) || null, tier: Number(f.tier) || null }));
    X.groups = X.groups || [...new Set(Object.values(Data.POOLS).flatMap(p => p.families.map(x => x.group)))].sort();
    const groups = X.groups, PAGE = 60, limit = PAGE * (1 + (X.more || 0)), shown = res.rows.slice(0, limit), left = res.rows.length - shown.length;
    const bases = Object.values(Data.ITEM_BASES).filter(b => !f.itemClass || b.item_class === f.itemClass);
    const card = X.open ? Tools.modCard(X.open, { itemLevel: Number(f.itemLevel) || null }) : null;
    el.innerHTML = _T('<div class="ctrl wrap"><input class="select" id="exQ" placeholder="Поиск: movement, resistance, Cheetah…" value="') + esc(f.q) + '">' +
      _T('<select class="select mini" data-x="itemClass"><option value="">Item Class: все</option>') + CLASSES.map(c => '<option' + (c === f.itemClass ? ' selected' : '') + '>' + c + '</option>').join('') + '</select>' +
      _T('<select class="select mini" data-x="baseType"><option value="">Base Type: все</option>') + bases.map(b => '<option' + (b.name === f.baseType ? ' selected' : '') + '>' + esc(b.name) + '</option>').join('') + '</select>' +
      '<select class="select mini" data-x="side"><option value="">Prefix / Suffix</option><option' + (f.side === 'Prefix' ? ' selected' : '') + '>Prefix</option><option' + (f.side === 'Suffix' ? ' selected' : '') + '>Suffix</option></select>' +
      '<label class="omenchk">Tier <input class="num" type="number" min="1" max="12" data-x="tier" value="' + esc(f.tier) + '"></label><label class="omenchk">Item Level <input class="num" type="number" min="1" max="100" data-x="itemLevel" value="' + esc(f.itemLevel) + '"></label>' +
      _T('<select class="select mini" data-x="group"><option value="">Modifier Group: все</option>') + groups.map(g => '<option' + (g === f.group ? ' selected' : '') + '>' + esc(g) + '</option>').join('') + '</select>' +
      (S.rev ? _T('<button class="btn mini ghost" id="exCtx">Контекст текущей базы</button>') : '') + '</div>' +
      '<div class="chips">' + TAGS.map(([k, n]) => '<button class="chip' + (f.tags.includes(k) ? ' on' : '') + '" data-tag="' + k + '">' + esc(n) + '</button>').join('') + ['desecrated', 'fractured', 'crafted', 'bloodforged'].map(k => '<button class="chip flag' + (f[k] ? ' on' : '') + '" data-flag="' + k + '">' + k[0].toUpperCase() + k.slice(1) + '</button>').join('') + _T('<button class="chip ghost" id="exClear">сбросить</button></div>') +
      '<p class="muted">' + esc(res.coverage) + (res.note ? ' ' + esc(res.note) : '') + '</p>' +
      _T('<div class="ex-grid"><div class="tblwrap"><table class="tbl ex-table"><tr><th>Модификатор</th><th>Сторона</th><th>Категория</th><th>Тиры</th><th>iLvl</th></tr>') + (res.rows.length ? shown.map(r => '<tr class="clickable' + (X.open === r.key ? ' best' : '') + (r.loaded ? '' : ' off') + '" data-key="' + esc(r.key) + '" tabindex="0"><td>' + esc(r.text) + (r.loaded ? '' : _T('<small>шаблон, тиры не загружены</small>')) + '</td><td>' + esc(r.side || '—') + '</td><td>' + esc(r.categoryLabel) + '</td><td>' + (r.loaded ? (f.itemLevel ? r.tiersAtIlvl + '/' : '') + r.tiers : '—') + '</td><td class="nw">' + (r.loaded ? r.minIlvl + '–' + r.maxIlvl : '—') + '</td></tr>').join('') : _T('<tr><td colspan="5" class="muted">Ничего не найдено.</td></tr>')) + '</table>' + (left > 0 ? '<div class="pcbtns"><button class="btn mini" id="exMore">' + esc(_T('Показать ещё') + ' (' + left + ')') + '</button></div>' : '') + '</div>' +
      '<div class="ex-card">' + (card ? modCardHTML(card) : _T('<div class="empty">Выберите модификатор — здесь будет карточка и HOW TO GET THIS MODIFIER?</div>')) + '</div></div>';
    wireCommon(el);
    if ($('#exMore')) $('#exMore').addEventListener('click', () => { X.more = (X.more || 0) + 1; renderExplorer(); });
    const q = $('#exQ'); q.addEventListener('input', () => { f.q = q.value; X.more = 0; clearTimeout(q._t); q._t = setTimeout(() => { renderExplorer(); const n = $('#exQ'); n.focus(); n.setSelectionRange(n.value.length, n.value.length); }, 250); });
    el.querySelectorAll('[data-x]').forEach(i => i.addEventListener('change', () => { f[i.dataset.x] = i.value; X.touched = true; X.more = 0; if (i.dataset.x === 'itemClass') f.baseType = ''; renderExplorer(); }));
    el.querySelectorAll('[data-tag]').forEach(b => b.addEventListener('click', () => { const k = b.dataset.tag; f.tags = f.tags.includes(k) ? f.tags.filter(x => x !== k) : f.tags.concat(k); renderExplorer(); }));
    el.querySelectorAll('[data-flag]').forEach(b => b.addEventListener('click', () => { f[b.dataset.flag] = !f[b.dataset.flag]; renderExplorer(); }));
    $('#exClear').addEventListener('click', () => { X.touched = true; X.more = 0; X.f = { q: '', itemClass: '', baseType: '', side: '', tier: '', itemLevel: '', group: '', tags: [], desecrated: false, fractured: false, crafted: false, bloodforged: false }; renderExplorer(); });
    if ($('#exCtx')) $('#exCtx').addEventListener('click', () => { X.touched = false; X.more = 0; const it = S.rev.item; f.itemClass = CLASSES.includes(it.itemClass) ? it.itemClass : ''; f.baseType = Data.ITEM_BASES[it.baseType] ? it.baseType : ''; f.itemLevel = it.itemLevel || ''; renderExplorer(); });
    el.querySelectorAll('tr[data-key]').forEach(tr => { const go = () => { X.open = tr.dataset.key; renderExplorer(); }; tr.addEventListener('click', go); tr.addEventListener('keydown', e => { if (e.key === 'Enter') go(); }); });
  }
  function modCardHTML(c) {
    return '<div class="sectionlabel">' + esc(c.categoryLabel) + ' · ' + esc(c.side || '—') + _T(' · группа ') + esc(c.group) + '</div><h3 class="mc-title">' + esc(c.title) + '</h3>' +
      _T('<dl class="kv small"><dt>Класс / пул</dt><dd>') + esc((c.itemClass || '—') + (c.pool ? ' · ' + c.pool : '')) + '</dd><dt>Spawn Weight</dt><dd>' + esc(c.spawnWeight) + '</dd><dt>Tags</dt><dd>' + c.tags.map(t => '<span class="tg">' + esc(t) + '</span>').join(' ') + '</dd><dt>Compatible Bases</dt><dd>' + (c.compatibleBases.length ? esc(c.compatibleBases.join(', ')) : '—') + '</dd>' +
      _T('<dt>Источник</dt><dd>') + (c.source.url ? '<a href="' + esc(c.source.url) + '" target="_blank" rel="noopener noreferrer">' + esc(c.source.name) + ' ↗</a>' : esc(c.source.name)) + _T('</dd><dt>Версия игры</dt><dd>') + esc(c.version + _T(' · данные ') + c.snapshot) + '</dd></dl>' +
      (c.tiers.length ? _T('<table class="tbl"><tr><th>Tier</th><th>Название</th><th>iLvl</th><th>Roll Range</th></tr>') + c.tiers.map(t => '<tr class="' + (t.atIlvl ? '' : 'off') + '"><td>T' + t.tier + '</td><td>' + esc(t.name) + '</td><td>' + t.ilvl + '</td><td>' + esc(t.ranges.map(r => r[0] === r[1] ? r[0] : r.join('–')).join(' / ')) + '</td></tr>').join('') + '</table>' : '') +
      '<div class="sectionlabel">HOW TO GET THIS MODIFIER?</div>' + c.howToGet.map(h => '<div class="howrow ' + (h.available ? 'ok' : 'no') + '"><b>' + (h.available ? '✓ ' : '✗ ') + esc(h.method) + '</b><span class="icons">' + icons(h.components.slice(0, 4)) + '</span><small>' + esc(h.detail) + '</small></div>').join('');
  }

  // ===================================================================== 6. CRAFT PLAN EXPORT
  function exportObj() {
    const E = T.export;
    if (!S.an || !S.an.canPlan) return null;
    const which = E.which && (E.which !== 'route' || S.route) ? E.which : S.route ? 'route' : S.an.recommended;
    E.which = which;
    return Tools.exportPlan({ an: S.an, rev: S.rev, strategy: which === 'route' ? null : which, route: which === 'route' ? S.route : null, dataset: $('#dataset') ? $('#dataset').value : null });
  }
  function renderExport() {
    const el = panel('export'); const E = T.export;
    if (!S.an) { el.innerHTML = needItem(); wireCommon(el); return; }
    const x = exportObj();
    if (!x) { el.innerHTML = _T('<div class="empty">Плана нет — экспортировать нечего.</div>'); return; }
    E.last = x;
    const opts = ['optimal', 'safe', 'high'].map(k => [k, Advisor.STRATEGY_META[k].name + (k === S.an.recommended ? _T(' (текущий)') : '')]).concat(S.route ? [['route', 'What-If ROUTE ' + S.route.id + ': ' + S.route.name]] : []);
    el.innerHTML = _T('<div class="ctrl wrap"><label class="omenchk">План <select id="xWhich" class="select">') + opts.map(([v, n]) => '<option value="' + v + '"' + (v === E.which ? ' selected' : '') + '>' + esc(n) + '</option>').join('') + '</select></label>' +
      _T('<button class="btn primary" data-x="pdf">PDF</button><button class="btn" data-x="png">PNG</button><button class="btn" data-x="json">JSON</button><button class="btn" data-x="html">Printable HTML</button><button class="btn ghost" data-x="print">Печать</button><button class="btn ghost" data-x="copy">Копировать JSON</button></div>') +
      _T('<p class="muted">Ревизия #') + S.rev.seq + _T(' · база данных PoE2 ') + esc(x.database.game) + ' (' + esc(x.database.snapshot) + _T('). PDF и PNG рисуются в браузере; иконки с внешнего сервера попадают в картинку, только если сервер это разрешает (CORS), иначе — значок-аббревиатура. В Printable HTML — настоящие иконки по ссылкам.</p><div id="xStatus"></div>') +
      _T('<iframe class="xprev" id="xPrev" title="Предпросмотр экспорта" sandbox="allow-same-origin allow-scripts allow-modals"></iframe>');
    wireCommon(el);
    $('#xPrev').srcdoc = Tools.planHTML(x);
    $('#xWhich').addEventListener('change', e => { E.which = e.target.value; renderExport(); });
    el.querySelectorAll('[data-x]').forEach(b => b.addEventListener('click', () => doExport(b.dataset.x, b)));
  }
  const fname = (x, ext) => ('craft-plan ' + (x.item.baseType || 'item') + ' ' + x.createdAt.slice(0, 10)).replace(/[^\p{L}\p{N} ._-]/gu, '').replace(/\s+/g, ' ').trim() + '.' + ext;
  // In the Claude artifact viewer plain download links are not allowed: files go through the `downloads` capability.
  let dlNs = null;
  const dlReady = (typeof window !== 'undefined' && window.claude && typeof window.claude.use === 'function') ? Promise.resolve(window.claude.use('downloads')).then(n => { dlNs = n; }).catch(() => { dlNs = null; }) : null;
  async function download(blob, name) {
    if (dlReady) await Promise.race([dlReady, new Promise(r => setTimeout(r, 1500))]);
    if (dlNs) {
      try { await dlNs.save({ filename: name, data: blob }); status(_T('Файл «') + name + _T('» сохранён.'), 'ok'); }
      catch (e) { const c = e && e.code; status(c === 'declined' ? _T('Сохранение отменено.') : c === 'rate_limited' ? _T('Окно сохранения уже открыто — попробуйте через несколько секунд.') : c === 'host_unavailable' ? _T('Это приложение не умеет сохранять файлы — откройте артефакт в браузере или на компьютере.') : _T('Сохранить файл здесь не удалось (') + (c || _T('ошибка')) + _T('). Используйте «Копировать JSON» или «Печать» → «Сохранить как PDF».'), c === 'declined' ? '' : 'err'); }
      return;
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    status(_T('Файл «') + name + _T('» сформирован (') + Math.round(blob.size / 1024) + _T(' КБ). Если загрузка не началась (ограничение окна), используйте «Копировать JSON» или «Печать» → «Сохранить как PDF».'), 'ok');
  }
  function status(t, cls) { const s = $('#xStatus'); if (s) s.innerHTML = '<div class="notice ' + (cls || '') + ' inline">' + esc(t) + '</div>'; }
  async function doExport(kind, btn) {
    const x = T.export.last; if (!x) return;
    try {
      if (kind === 'json') download(new Blob([JSON.stringify(x, null, 2)], { type: 'application/json' }), fname(x, 'json'));
      if (kind === 'html') download(new Blob([Tools.planHTML(x)], { type: 'text/html' }), fname(x, 'html'));
      if (kind === 'copy') { await navigator.clipboard.writeText(JSON.stringify(x, null, 2)); status(_T('JSON скопирован в буфер обмена.'), 'ok'); }
      if (kind === 'print') { const f = $('#xPrev'); try { f.contentWindow.focus(); f.contentWindow.print(); } catch (e) { status(_T('Печать из этого окна недоступна — скачайте Printable HTML и распечатайте его.'), 'err'); } }
      if (kind === 'png' || kind === 'pdf') {
        btn.disabled = true; status(_T('Рисую ') + kind.toUpperCase() + '…');
        const pages = await renderCanvases(x, kind === 'pdf');
        if (kind === 'png') { const blob = await new Promise(r => pages[0].toBlob(r, 'image/png')); download(blob, fname(x, 'png')); }
        else {
          const jp = [];
          for (const c of pages) { const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.92)); jp.push({ bytes: new Uint8Array(await blob.arrayBuffer()), width: c.width, height: c.height }); }
          download(new Blob([Tools.pdfFromJpegs(jp)], { type: 'application/pdf' }), fname(x, 'pdf'));
        }
        btn.disabled = false;
      }
    } catch (e) { console.error(e); status(_T('Экспорт не удался: ') + e.message, 'err'); if (btn) btn.disabled = false; }
  }
  function loadIcon(url) {
    return new Promise(res => { if (!url) return res(null); const im = new Image(); im.crossOrigin = 'anonymous'; const t = setTimeout(() => res(null), 2500); im.onload = () => { clearTimeout(t); res(im); }; im.onerror = () => { clearTimeout(t); res(null); }; im.src = url; });
  }
  /** Render the plan to canvas pages: one tall page for PNG, A4 pages (1240×1754) for PDF. */
  async function renderCanvases(x, paged) {
    const lines = Tools.planLines(x);
    const W = 1240, PH = 1754, M = 70;
    const ids = [...new Set(lines.flatMap(l => (l.icons || []).map(c => c.icon)).filter(Boolean))];
    const imgs = {}; await Promise.all(ids.map(async u => { imgs[u] = await loadIcon(u); }));
    const font = { h1: '700 34px Manrope, system-ui, sans-serif', h2: '800 19px Manrope, system-ui, sans-serif', h3: '700 21px Manrope, system-ui, sans-serif', p: '400 18px Manrope, system-ui, sans-serif', meta: '400 16px Manrope, system-ui, sans-serif', warn: '700 18px Manrope, system-ui, sans-serif' };
    const color = { h1: '#1d1a16', h2: '#7a5a20', h3: '#1d1a16', p: '#2a2620', meta: '#6b6257', warn: '#8a4b00' };
    const lh = { h1: 46, h2: 34, h3: 32, p: 26, meta: 23, warn: 27 };
    const meas = document.createElement('canvas').getContext('2d');
    const layout = [];
    for (const l of lines) {
      meas.font = font[l.s];
      const iconW = l.icons && l.icons.length ? l.icons.length * 40 : 0;
      const words = String(l.t).split(/\s+/); let cur = ''; const out = [];
      const maxW = W - 2 * M - iconW;
      for (const w of words) { const t = cur ? cur + ' ' + w : w; if (meas.measureText(t).width > maxW && cur) { out.push(cur); cur = w; } else cur = t; }
      if (cur) out.push(cur);
      out.forEach((t, i) => layout.push({ t, s: l.s, icons: i === 0 ? l.icons : null, gap: i === 0 && (l.s === 'h2' || l.s === 'h3') ? (l.s === 'h2' ? 18 : 10) : 0 }));
    }
    const totalH = layout.reduce((t, l) => t + lh[l.s] + l.gap, 0) + 2 * M;
    const pages = []; let ctx = null, y = 0, c = null;
    const newPage = h => { c = document.createElement('canvas'); c.width = W; c.height = h; ctx = c.getContext('2d'); ctx.fillStyle = '#fffdf8'; ctx.fillRect(0, 0, W, h); y = M; pages.push(c); };
    newPage(paged ? PH : Math.max(400, totalH));
    for (const l of layout) {
      const hgt = lh[l.s] + l.gap;
      if (paged && y + hgt > PH - M) newPage(PH);
      y += l.gap;
      let xx = M;
      if (l.icons) for (const ic of l.icons) {
        const im = ic.icon ? imgs[ic.icon] : null;
        ctx.fillStyle = '#2a2118'; roundRect(ctx, xx, y - 2, 32, 32, 6); ctx.fill();
        if (im) { try { ctx.drawImage(im, xx, y - 2, 32, 32); } catch (e) { /* tainted — keep badge */ } }
        else { ctx.fillStyle = '#e8c67a'; ctx.font = '700 11px Manrope, system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.fillText(abbr(ic.name), xx + 16, y + 18); ctx.textAlign = 'left'; }
        xx += 40;
      }
      ctx.fillStyle = color[l.s]; ctx.font = font[l.s]; ctx.textBaseline = 'alphabetic';
      ctx.fillText(l.t, xx, y + lh[l.s] - 8);
      if (l.s === 'h2') { ctx.fillStyle = '#d8cfc0'; ctx.fillRect(M, y + lh[l.s] - 2, W - 2 * M, 1); }
      y += lh[l.s];
    }
    return pages;
  }
  const abbr = n => String(n || '?').replace(/^(Omen of( the)?|Orb of|Greater Essence of( the)?|Essence of( the)?)\s+/i, '').split(/\s+/).map(w => w[0]).join('').slice(0, 3).toUpperCase();
  function roundRect(c, x, y, w, h, r) { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }

  // ===================================================================== 7. ABOUT / DIAGNOSTICS
  /** Importer warnings are stored in the snapshot in the importer's language; show them in the UI language. */
  function warnText(w) {
    let m;
    if ((m = w.match(/^(\d+) семейств без категории/))) return U('warn.noCategory', { n: m[1] });
    if ((m = w.match(/^(\d+) обычных модов без текста/))) return U('warn.noText', { n: m[1] });
    if ((m = w.match(/^PoE2DB Essence: (\d+) исходов не сопоставлены/))) return U('warn.essUnmatched', { n: m[1] });
    if (/^версия патча в файлах экспорта не указана/.test(w)) return U('warn.noPatch');
    return I18N ? I18N.T(w) : w;
  }
  function renderDiag() {
    if (S.svc && !T.db.svc && T.db.status === 'idle') { T.db.status = 'idle-loaded'; dbRefreshState().then(renderDiagIfOpen); }
    const el = panel('diag'); const B = root.PCL.BUILD || {}; const S0 = Data.SNAPSHOT; const M = root.PCL.Methods;
    const kv = rows => '<dl class="kv small">' + rows.map(([k, v]) => '<dt>' + esc(k) + '</dt><dd>' + v + '</dd>').join('') + '</dl>';
    const versions = kv([
      [_T('Версия приложения'), '<b>v' + esc(B.appVersion || '?') + '</b>'], [_T('Сборка'), esc(B.buildId || '—') + ' · ' + esc(B.buildDate || '')],
      [_T('Патч PoE 2'), (() => { const dp = dataPatch(); return dp.inferred ? esc(U('diag.patchInferred', { p: dp.v })) : S0 && S0.dataset && (S0.dataset.dataset_version || S0.dataset.index_version) ? esc(dp.v) : S0 ? _T('<span class="errt">не указан в данных — требует подтверждения</span>') : esc(dp.v); })()],
      [_T('Ревизия данных'), S0 ? esc(S0.id) : _T('встроенный набор (только Str/Int Boots)')], [_T('Импорт данных'), S0 ? esc(String(S0.importedAt || '').replace('T', ' ').slice(0, 16)) + ' UTC' : '—'],
      [_T('Источник'), S0 ? esc(S0.source) + ' · ' + S0.bases + _T(' баз, ') + S0.pools + _T(' пулов, ') + (S0.families || '—') + _T(' семейств модов') : _T('ручной ввод (Brandon / Craftman / PoE2DB)')],
      [_T('Исходы Essences'), S0 && S0.essences ? _T('PoE2DB, страница сохранена ') + esc(String(S0.essences.downloadedAt || '').slice(0, 10)) + ' · ' + S0.essences.stats.essences + _T(' Essences/Alloys, исходов ') + S0.essences.stats.outcomes + _T(': сопоставлено с модом игры ') + S0.essences.stats.exact + _T(', без сопоставления ') + S0.essences.stats.unmatched : S0 ? _T('<span class="warnt">не загружены (запустите fetch-poe2-extras.ps1)</span>') : _T('встроенные записи (7 Essences для Boots)')],
      [_T('Иконки'), (() => { const M2 = root.PCL.Methods; if (!M2) return '—'; const reg = M2.registry().filter(m => !m.notPoE2 && m.inData !== false && m.icon && m.affects !== 'property'); const loc = reg.filter(m => Data.isLocalIcon(m.icon)).length; return _T('локально ') + loc + _T(' из ') + reg.length + _T(' методов') + (loc < reg.length ? _T(' · <span class="warnt">остальные — из сети, при ошибке показывается сокращение названия</span>') : ''); })()],
      [U('diag.langCheck'), I18N ? (I18N.missing.size ? '<span class="warnt">' + esc(U('diag.langMissing', { n: I18N.missing.size })) + '</span>' : '<span class="ok">' + esc(U('diag.langOk')) + '</span>') : '—'],
      [_T('Статус данных'), S0 ? (S0.warnings.length ? _T('<span class="warnt">OK с предупреждениями (') + S0.warnings.length + ')</span>' : '<span class="ok">OK</span>') : _T('<span class="warnt">ограниченный набор</span>')]]);
    const notes = (B.releaseNotes || []).map(n => '<li>' + esc(typeof n === 'string' ? n : LL(n)) + '</li>').join('');
    let cov = _T('<div class="empty">Вставьте предмет — здесь появится покрытие методов крафта для него.</div>');
    if (S.rev && M) {
      const c = M.coverage(S.rev.item);
      cov = '<div class="sectionlabel">CRAFTING METHOD COVERAGE · ' + esc(c.item.cls + ' · ' + c.item.rarity + ' · iLvl ' + (c.item.ilvl || '—')) + _T(' · ревизия #') + S.rev.seq + '</div>' +
        '<div class="kpis">' + M.BUCKETS.map(b => '<div class="kpi' + (b === 'applicable' ? ' good' : '') + '"><small>' + esc(c.labels[b]) + '</small><b>' + c.counts[b] + '</b></div>').join('') + _T('<div class="kpi"><small>Всего в каталоге</small><b>') + c.total + '</b></div></div>' +
        _T('<table class="tbl"><tr><th>Тип</th><th>В каталоге</th><th>Применимо</th></tr>') + Object.entries(c.kinds).map(([k, v]) => '<tr><td>' + esc(k) + '</td><td>' + v.total + '</td><td>' + v.applicable + '</td></tr>').join('') + '</table>' +
        M.BUCKETS.filter(b => c.counts[b]).map(b => '<details class="stepmore"' + (b === 'applicable' ? ' open' : '') + '><summary>' + esc(c.labels[b]) + ' — ' + c.counts[b] + '</summary><div class="covlist">' +
          c.buckets[b].map(r => '<div class="covrow">' + UI.iconHTML({ id: r.method.id, name: r.method.name, icon: r.method.icon, type: r.method.kind }) + '<span><b>' + esc(r.method.name) + '</b>' + (r.reason ? ' — ' + esc(r.reason) : '') + '</span></div>').join('') + '</div></details>').join('');
    }
    const dataCov = S0 && S0.coverage && S0.coverage.length ? _T('<details class="stepmore"><summary>Покрытие данных по классам — ') + S0.coverage.length + _T(' классов</summary><table class="tbl"><tr><th>Класс</th><th>Баз</th><th>С пулом</th><th>Лимит аффиксов</th></tr>') +
      S0.coverage.map(x => '<tr class="' + (x.withPool < x.bases ? 'off' : '') + '"><td>' + esc(x.appClass) + '</td><td>' + x.bases + '</td><td>' + x.withPool + '</td><td>' + (x.capacity === 'rule' ? _T('3+3 / класс') : _T('<span class="warnt">нет правила</span>')) + '</td></tr>').join('') + '</table>' +
      (S0.warnings.length ? '<ul class="rules">' + S0.warnings.map(w => '<li>' + esc(warnText(w)) + '</li>').join('') + '</ul>' : '') + '</details>' : '';
    el.innerHTML = (root.PCL.Updates ? root.PCL.Updates.html() : '') + _T('<div class="twocol"><div><div class="sectionlabel">Версии</div>') + versions + _T('</div><div><div class="sectionlabel">Что нового</div><ul class="rules">') + notes + '</ul></div></div>' + dataCov + cov;
    el.querySelector('.twocol').insertAdjacentHTML('afterend', dbSection());
    wireDb(el);
    el.insertAdjacentHTML('beforeend', devSection());
    wireDev(el);
    wireCommon(el);
  }

  // ===================================================================== CURRENCY MONITOR (poe.ninja, selected league)
  T.prices = { type: 'Currency', q: '', sort: 'chaos', dir: -1 };
  function spark(data) {
    const v = (data || []).filter(x => typeof x === 'number');
    if (v.length < 2) return '';
    const min = Math.min(...v), max = Math.max(...v), w = 60, h = 16;
    const pts = v.map((y, i) => (i * w / (v.length - 1)).toFixed(1) + ',' + (max === min ? h / 2 : h - (y - min) / (max - min) * h).toFixed(1)).join(' ');
    return '<svg class="spark" width="' + w + '" height="' + h + '" viewBox="0 0 ' + w + ' ' + h + '" aria-hidden="true"><polyline fill="none" stroke="currentColor" stroke-width="1.5" points="' + pts + '"/></svg>';
  }
  function renderPrices() {
    const el = panel('prices'); const pc = S.priceClient; const P = root.PCL.Prices; const X = T.prices;
    if (!pc) { el.innerHTML = '<div class="empty">Price unavailable</div>'; return; }
    const b = pc.book(); const st = pc.state; const f = pc.freshness();
    const set = b.sets.find(x => x.type === X.type);
    const leagues = st.leagues.length ? st.leagues : st.league ? [{ id: st.league, name: st.league }] : [];
    const head = '<div class="mctl">' +
      (leagues.length ? '<label>' + esc(_T('Лига')) + ' <select id="pmLeague" class="select mini">' + leagues.map(l => '<option value="' + esc(l.id) + '"' + (l.id === st.league ? ' selected' : '') + '>' + esc(l.name + (l.current ? _T(' (текущая)') : '')) + '</option>').join('') + '</select></label>' : '') +
      '<button class="btn mini" id="pmRefresh"' + (pc.hasService() ? '' : ' disabled') + '>' + esc(_T('Обновить')) + '</button>' +
      '<input class="select mini" id="pmQ" placeholder="' + esc(_T('Поиск по всем категориям')) + '" value="' + esc(X.q) + '">' +
      '<span class="subtle">' + esc(b.chaosPerDivine ? '1 Divine = ' + UI.fmtC(b.chaosPerDivine) + ' Chaos' : 'Price unavailable') + (f === 'stale' ? ' · STALE' : '') + '</span></div>' +
      '<div class="mtabs">' + P.TYPES.map(t => '<button data-t="' + t + '" class="' + (t === X.type ? 'on' : '') + '">' + esc(P.TYPE_LABEL[t] || t) + '</button>').join('') + '</div>';
    const exc = (() => { for (const x of b.sets) { const i = x.items.find(y => P.normName(y.name) === P.normName('Exalted Orb')); if (i && i.chaos) return i.chaos; } return null; })();
    const everywhere = X.q.trim().length > 0; // a search looks through every category at once
    let body;
    if (!pc.hasService() && !set) body = '<div class="empty">' + esc(_T('Курсы загружаются через локальный сервис desktop-версии (PoE2-Crafting-Lab .exe). Здесь цен нет — показывается «Price unavailable», а не 0.')) + '</div>';
    else if (!set) body = '<div class="empty">' + esc(st.status === 'loading' ? _T('Загрузка…') : _T('Цен этой категории ещё нет. Нажмите «Обновить».')) + (st.error ? ' (' + esc(st.error) + ')' : '') + '</div>';
    else {
      const q = X.q.trim().toLowerCase();
      const rows = (everywhere ? b.sets.flatMap(x => x.items.map(i => Object.assign({ inSet: x }, i))) : set.items).filter(i => !q || i.name.toLowerCase().includes(q)).sort((a, c) => {
        const k = X.sort; const va = k === 'name' ? a.name : a[k] === null ? -Infinity : a[k], vc = k === 'name' ? c.name : c[k] === null ? -Infinity : c[k];
        return (va < vc ? -1 : va > vc ? 1 : 0) * X.dir;
      });
      const icon = it => { const local = Data.CURRENCIES.concat(Data.OMENS, Data.ABYSS_OMENS, Data.ESSENCES, Data.BONES, Data.FORGE_MATERIALS).find(r => P.normName(r.name) === P.normName(it.name));
        return local ? UI.iconHTML({ type: 'currency', id: local.id, name: local.name, icon: local.icon }) : it.image ? '<img class="ninjaimg" src="' + esc(it.image) + '" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">' : ''; };
      body = '<table><tr><th></th><th data-s="name">' + esc(_T('Название')) + '</th><th class="r" data-s="chaos">Chaos</th><th class="r">Exalted</th><th class="r" data-s="primaryValue">Divine</th><th class="r" data-s="volumeChaos">' + esc(_T('Объём, c')) + '</th><th class="r" data-s="trendv">' + esc(_T('Тренд (источник)')) + '</th></tr>' +
        rows.map(i => { const tr = i.trend; const cls = tr ? (tr.totalChange > 0 ? 'up' : tr.totalChange < 0 ? 'down' : '') : '';
          return '<tr><td>' + icon(i) + '</td><td>' + esc(i.name) + (i.inSet ? ' <small class="muted">' + esc(P.TYPE_LABEL[i.inSet.type] || i.inSet.type) + '</small>' : '') + '</td><td class="r">' + (i.chaos === null ? 'Price unavailable' : UI.fmtC(i.chaos)) + '</td><td class="r">' + (i.chaos === null || !exc ? '—' : UI.fmtC(i.chaos / exc)) + '</td><td class="r">' + (i.primaryValue === null || (i.inSet || set).primary !== 'divine' ? '—' : UI.fmtC(i.primaryValue)) + '</td><td class="r">' + (i.volumeChaos === null ? '—' : UI.fmtC(i.volumeChaos)) + '</td><td class="r ' + cls + '">' + (tr ? spark(tr.data) + ' ' + (tr.totalChange > 0 ? '+' : '') + tr.totalChange.toFixed(1) + '%' + (tr.pair ? ' <small class="muted">/' + esc(tr.pair) + '</small>' : '') : '—') + '</td></tr>'; }).join('') + '</table>' +
        '<p class="muted">' + esc(_T('Источник: ') + set.source + ' · ' + _T('лига ') + set.league + ' · ' + UI.fmtTime(set.fetchedAt) + (set.stale || f === 'stale' ? ' · STALE' : '') + (set.fromCache ? _T(' · из сохранённой копии') : '')) + '. ' + esc(_T('Тренд — данные источника за последние дни для пары с наибольшим объёмом (указана после /). Цены — ориентир рынка, не гарантированная сумма.')) + '</p>';
    }
    el.innerHTML = '<div class="monitor">' + head + body + '<p class="muted">' + esc(_T('poe.ninja обновляет данные PoE 2 примерно раз в час; приложение спрашивает не чаще раза в 15 минут, локальный сервис кэширует ответы и использует ETag.')) + '</p></div>';
    wireCommon(el); UI.wireIcons(el);
    const lg = $('#pmLeague'); if (lg) lg.addEventListener('change', () => { pc.selectLeague(lg.value); pc.refresh([...new Set(P.CRAFT_TYPES.concat([X.type]))]); });
    const rf = $('#pmRefresh'); if (rf) rf.addEventListener('click', () => pc.refresh([...new Set(P.CRAFT_TYPES.concat([X.type]))]));
    const qi = $('#pmQ'); if (qi) qi.addEventListener('input', () => { X.q = qi.value; const pos = qi.selectionStart; renderPrices(); const q2 = $('#pmQ'); if (q2) { q2.focus(); q2.setSelectionRange(pos, pos); } });
    el.querySelectorAll('.mtabs button').forEach(bn => bn.addEventListener('click', () => { X.type = bn.dataset.t; if (!pc.book().sets.find(x => x.type === X.type) && pc.hasService()) pc.refresh([X.type]); renderPrices(); }));
    el.querySelectorAll('th[data-s]').forEach(th => th.addEventListener('click', () => { const k = th.dataset.s === 'trendv' ? 'chaos' : th.dataset.s; X.dir = X.sort === k ? -X.dir : -1; X.sort = k; renderPrices(); }));
  }
  if (S.priceClient) S.priceClient.onChange(() => { if (T.active === 'prices') renderPrices(); });

  // ===================================================================== CRAFT JOURNAL (6.0.0): real money, real hit rate
  // ------------------------------------------------------------------ What sells (6.2.0): guides per item type + the user's own trade check
  const V = { open: null, run: null, stop: false, note: '' };
  const CV = () => root.PCL.ClassValue;
  const valueLeague = () => (S.priceClient && S.priceClient.state.league) || null;
  function renderValue() {
    const el = panel('value'), C = CV(), d = C.load(localStorage), avail = S.tradeClient && S.tradeClient.available, owner = !!(S.svc && S.svc.owner), en = I18N && I18N.lang === 'en';
    const book = S.priceClient ? S.priceClient.book() : null, cpd = book && book.chaosPerDivine;
    const mon = v => v === null || v === undefined ? '—' : (cpd && v >= cpd ? num(v / cpd) + ' Divine' : num(v) + ' Chaos');
    const stale = d.league && valueLeague() && d.league !== valueLeague();
    const cur = S.an && S.an.item ? Data.normalizeClass(S.an.item.itemClass) : null;
    const left = C.CLASSES.filter(x => { const r = stale ? null : C.judge(x, d.classes[x.id]); return !r || !r.done; }).map(x => x.id);
    if (V.open === null || (cur && V.forCls !== cur && !V.run)) { V.forCls = cur; const m = C.CLASSES.find(x => x.cls === cur); V.open = m ? m.id : ''; }
    const VT = { yes: _T('подтверждено'), weak: _T('слабо'), no: _T('не подтверждено'), few: _T('мало лотов'), cheap: _T('дёшево в обоих случаях') };
    const li = a => a.map(x => '<li>' + esc(x) + '</li>').join('');
    const card = c0 => {
      const r = stale ? null : C.judge(c0, d.classes[c0.id]), done = r ? c0.claims.filter(x => r.claims[x.id]) : [], ok = done.filter(x => r.claims[x.id].verdict === 'yes').length, bad = done.filter(x => r.claims[x.id].verdict === 'no').length;
      const state = V.run === c0.id ? _T('идёт проверка…') : r ? _T('подтверждено ') + ok + _T(' из ') + done.length + (bad ? _T(', нет: ') + bad : '') + (r.done ? '' : _T(' · не закончено')) : c0.unproven ? _T('без цен в гайдах') : _T('трейд не проверен');
      // dearest first: the order itself is the answer to "which mod do I want"
      const rows = r ? c0.claims.slice().sort((a, b) => ((r.claims[b.id] || {}).chaos || 0) - ((r.claims[a.id] || {}).chaos || 0)).map(x => { const y = r.claims[x.id]; return y ? '<tr><td>' + (/^[+]/.test(LL(x.label)) ? '' : '+ ') + esc(LL(x.label)) + '</td><td class="r">' + esc(mon(y.chaos)) + '</td><td class="r">' + (y.ratio === null ? '—' : '×' + num(y.ratio)) + '</td><td class="r">' + y.total + '</td><td class="vv ' + y.verdict + '">' + esc(VT[y.verdict]) + '</td></tr>' : ''; }).join('') : '';
      return '<details class="vcls" data-v="' + esc(c0.id) + '"' + (V.open === c0.id ? ' open' : '') + '><summary><b>' + esc(LL(c0.name)) + '</b><span>' + esc(LL(c0.core)[0]) + '</span><em class="' + (r ? (bad > ok ? 'no' : ok ? 'yes' : '') : '') + '">' + esc(state) + '</em></summary>' +
        '<div class="vbody"><div class="vcols"><section><h4>' + esc(_T('Основа цены')) + '</h4><ul>' + li(LL(c0.core)) + '</ul></section><section><h4>' + esc(_T('Поднимает цену')) + '</h4><ul>' + li(LL(c0.plus)) + '</ul></section><section><h4>' + esc(_T('Не платят')) + '</h4><ul>' + li(LL(c0.minus)) + '</ul></section></div>' +
        '<p class="vrare"><b>Magic → Rare.</b> ' + esc(LL(c0.rare)) + '</p>' +
        (c0.evidence.length ? '<ul class="vev">' + c0.evidence.map(e => '<li>' + esc(LL(e)) + ' <a href="' + esc(e.url) + '" target="_blank" rel="noopener noreferrer">' + esc(e.src) + '</a> <small>' + esc([e.date || _T('без даты'), e.patch !== '—' ? e.patch : ''].filter(Boolean).join(' · ')) + '</small></li>').join('') + '</ul>' : '<p class="muted small">' + esc(_T('Гайда с ценами для этого вида мы не нашли: опирайтесь на проверку трейда.')) + '</p>') +
        (r ? '<table class="lgtable vtable"><tr><th>' + esc(_T('База сравнения: ')) + esc(LL(c0.profileLabel)) + '</th><th class="r">' + esc(_T('Цена')) + '</th><th class="r">' + esc(_T('К базе')) + '</th><th class="r">' + esc(_T('Лотов')) + '</th><th class="r"></th></tr><tr><td>' + esc(_T('без добавки')) + '</td><td class="r">' + esc(mon(r.base.chaos)) + '</td><td class="r">×1</td><td class="r">' + r.base.total + '</td><td></td></tr>' + rows + (c0.combos || []).map(x => { const y = r.combos[x.id]; return y && y.chaos !== null ? '<tr class="vcombo"><td>' + esc(LL(x.label)) + '</td><td class="r">' + esc(mon(y.chaos)) + '</td><td class="r">' + (r.base.chaos > 0 ? '×' + num(y.chaos / r.base.chaos) : '—') + '</td><td class="r">' + y.total + '</td><td class="vv">' + esc(_T('вместе')) + '</td></tr>' : ''; }).join('') + '</table><p class="muted small">' + esc(_T('Проверено: ') + new Date(r.at).toLocaleString(I18N ? I18N.locale() : undefined)) + '</p>' : '') +
        '<div class="pcbtns"><button class="btn mini primary" data-vrun="' + esc(c0.id) + '"' + (!avail || V.run ? ' disabled' : '') + '>' + esc(r ? _T('Проверить снова') : _T('Проверить на трейде')) + '</button>' +
        c0.guides.map(g => { const x = root.PCL.Guides.GUIDES.find(y => y.id === g); return x ? '<a class="btn mini ghost" href="' + esc(x.url) + '" target="_blank" rel="noopener noreferrer">' + esc(x.title) + '</a>' : ''; }).join('') +
        (c0.page ? '<a class="btn mini ghost" href="' + esc(c0.page) + '" target="_blank" rel="noopener noreferrer">' + esc(_T('Шаги по орбам (RankedBoost)')) + '</a>' : '') + '</div></div></details>';
    };
    el.innerHTML = '<p class="muted">' + esc(_T('За что платят на каждом виде предмета: сначала гайды, потом проверка вашим трейдом. Проверка сравнивает цену предмета без мода и с ним. Моды сортируются от самого дорогого: любой мод сужает поиск и поднимает цену, поэтому важно место, а не сам множитель.')) + '</p>' +
      '<div class="pcbtns vtop">' + (V.run ? '<button class="btn" data-vstop="1">' + esc(_T('Остановить')) + '</button>' : !owner ? '' : '<button class="btn primary" data-vall="1"' + (avail ? '' : ' disabled') + '>' + esc(left.length && left.length < C.CLASSES.length ? _T('Продолжить: осталось видов ') + left.length : _T('Проверить все виды')) + '</button>') +
      (Object.keys(d.classes).length ? '<button class="btn ghost" data-vcopy="1">' + esc(_T('Скопировать отчёт')) + '</button>' : '') + '<span class="muted small" id="vNote">' + esc(V.note || (avail ? owner ? _T('Сайт ограничивает частоту запросов: полная проверка идёт долго, её можно остановить.') : _T('Откройте свой вид предмета и проверьте его на трейде.') : _T('Проверка на трейде работает в приложении для Windows (EXE).'))) + '</span></div>' +
      (stale ? '<p class="muted small">' + esc(_T('Прошлая проверка была в другой лиге и не учитывается: ') + d.league) + '</p>' : '') + '<div class="vlist">' + C.CLASSES.slice().sort((a, b) => (b.cls === cur ? 1 : 0) - (a.cls === cur ? 1 : 0)).map(card).join('') + '</div>';
    el.querySelectorAll('details.vcls').forEach(x => x.addEventListener('toggle', () => { if (x.open) V.open = x.dataset.v; else if (V.open === x.dataset.v) V.open = ''; }));
    el.querySelectorAll('[data-vrun]').forEach(b => b.addEventListener('click', () => runValue([b.dataset.vrun])));
    const all = el.querySelector('[data-vall]'); if (all) all.addEventListener('click', () => runValue(left.length ? left : C.CLASSES.map(x => x.id)));
    const stop = el.querySelector('[data-vstop]'); if (stop) stop.addEventListener('click', () => { V.stop = true; stop.disabled = true; });
    const cp = el.querySelector('[data-vcopy]'); if (cp) cp.addEventListener('click', () => { const t = C.report(C.load(localStorage), en ? 'en' : 'uk'); if (navigator.clipboard) navigator.clipboard.writeText(t).then(() => UI.toast(_T('Отчёт скопирован.'))).catch(() => UI.toast(_T('Не удалось скопировать.'))); });
  }
  async function runValue(ids) {
    const C = CV(), PC = root.PCL.PriceCheck; if (V.run || !S.tradeClient.available || (ids.length > 1 && !(S.svc && S.svc.owner))) return; // all types at once = several hundred trade requests: the owner only
    V.stop = false; const league = valueLeague(), again = () => { if (T.active === 'value') renderValue(); };
    const check = async (spec, key) => { const r = await S.tradeClient.check(spec, { fingerprint: key + '|' + Date.now(), ninjaLeague: league || '', noRelax: true }); const sm = PC.summarize(r.listings, S.priceClient.book(), r.names); return { chaos: sm.estimateChaos, total: r.total || 0, sample: sm.sample, url: r.searchUrl, skipped: r.skipped || [], noEquip: !Object.keys(r.equipment || {}).length }; };
    const note = t => { V.note = t; const n = $('#vNote'); if (n) n.textContent = t; };
    try {
      for (let i = 0; i < ids.length && !V.stop; i++) {
        const c0 = C.CLASSES.find(x => x.id === ids[i]); V.run = c0.id; if (ids.length === 1) V.open = c0.id; again();
        const head = (ids.length > 1 ? (i + 1) + '/' + ids.length + ' · ' : '') + LL(c0.name);
        let res;
        const store = r => { const d = C.load(localStorage); if (league && d.league !== league) { d.league = league; d.classes = {}; } d.classes[c0.id] = r; C.save(localStorage, d); };
        const d0 = C.load(localStorage), have = ids.length > 1 && (!d0.league || d0.league === league) ? d0.classes[c0.id] : null; // one type on its own is always measured anew
        try { res = await C.run(c0, { check, have, onPart: store, cancelled: () => V.stop, onStep: (d0, cl, wait) => note(head + (cl ? ': ' + LL(cl.label) : '') + (wait ? _T(' · трейд просит подождать, с: ') + wait : '')) }); }
        catch (e) { if (e.code === 'cancelled') break; if (e.code === 'rate_limited' || e.code === 'no-service') throw e; continue; } // one class failed: go on with the next
        store(res);
        C.apply(localStorage, league); V.changed = true;
      }
      note(V.stop ? _T('Остановлено. Готовые результаты сохранены.') : _T('Проверка закончена.'));
    } catch (e) { note(e.code === 'rate_limited' ? _T('Трейд временно ограничил запросы. Продолжите позже.') : _T('Трейд не ответил. Попробуйте позже.')); }
    V.run = null; V.stop = false; if (V.changed && S.rev) UI.recompute(); V.changed = false; again(); // once, so that the plan does not add its own searches in between
  }
  function renderLedger() {
    const el = panel('ledger'), LG = root.PCL.Profit.Ledger, d = LG.load(localStorage), sm = LG.summary(d);
    const book = S.priceClient ? S.priceClient.book() : null, cpd = book && book.chaosPerDivine;
    const mon = v => v === null || v === undefined ? '—' : (cpd && Math.abs(v) >= cpd ? num(v / cpd) + ' Divine' : num(v) + ' Chaos');
    const sg = v => (v > 0 ? '+' : '') + mon(v), cls = v => v > 0 ? 'up' : v < 0 ? 'down' : '';
    const stat = (l, v, c, sub) => '<div class="lgstat"><small>' + esc(l) + '</small><b class="' + (c || '') + '">' + esc(v) + '</b>' + (sub ? '<em>' + esc(sub) + '</em>' : '') + '</div>';
    const KIND = { transmute: 'Transmutation', augment: 'Augmentation', regal: 'Regal', exalt: 'Exalted', reveal: 'Reveal', reforge: 'Reforging', desecrate: 'Desecration', abyss_replace: 'Desecration', replace: 'Chaos', fracture: 'Fracturing' };
    const rows = d.crafts.slice().reverse().map(c => {
      const p = LG.profitOf(c);
      return '<tr data-id="' + esc(c.id) + '"><td><b>' + esc(c.name || c.base || '—') + '</b><small>' + esc([c.cls, c.at ? new Date(c.at).toLocaleDateString(I18N ? I18N.locale() : undefined) : ''].filter(Boolean).join(' · ')) + '</small></td><td class="r">' + c.steps + '</td>' +
        '<td class="r"><input class="num" type="number" min="0" step="any" data-f="spent" value="' + (Math.round(c.spent * 100) / 100) + '" aria-label="' + esc(_T('Потрачено, Chaos')) + '">' + (c.unknown ? '<small class="down">' + esc(_T('без цены: ') + c.unknown) + '</small>' : '') + '</td>' +
        '<td class="r"><input class="num" type="number" min="0" step="any" data-f="buy" value="' + (c.buy === null ? '' : c.buy) + '" placeholder="0" aria-label="' + esc(_T('Куплено за, Chaos')) + '"></td>' +
        '<td class="r"><input class="num" type="number" min="0" step="any" data-f="sell" value="' + (c.sell === null ? '' : c.sell) + '" placeholder="—" aria-label="' + esc(_T('Продано за, Chaos')) + '"></td>' +
        '<td class="r ' + (p === null ? '' : cls(p)) + '">' + (p === null ? '—' : esc(sg(p))) + '</td>' +
        '<td class="lgact">' + (c.status === 'open' ? '<button class="btn mini ghost" data-l="scrap">' + esc(_T('Неудача')) + '</button>' : '<button class="btn mini ghost" data-l="reopen">' + esc(c.status === 'sold' ? _T('Продан') : _T('Неудача')) + ' ↺</button>') + '<button class="btn mini ghost iconbtn" data-l="del" title="' + esc(_T('Удалить запись')) + '" aria-label="' + esc(_T('Удалить запись')) + '">✕</button></td></tr>';
    }).join('');
    el.innerHTML = '<div class="lgstats">' + stat(_T('Прибыль'), sm.done ? sg(sm.profit) : '—', cls(sm.profit), sm.done ? _T('завершено: ') + sm.done : '') + stat(_T('Окупаемость'), sm.roi === null ? '—' : (sm.roi > 0 ? '+' : '') + Math.round(sm.roi * 100) + '%', cls(sm.roi || 0)) +
      stat(_T('В плюс'), sm.done ? sm.wins + ' / ' + sm.done : '—') + stat(_T('Сейчас вложено'), mon(sm.atWork), '', sm.open ? _T('в работе: ') + sm.open : '') + '</div>' +
      (rows ? '<div class="lgwrap"><table class="lgtable"><tr><th>' + esc(_T('Предмет')) + '</th><th class="r">' + esc(_T('Шагов')) + '</th><th class="r">' + esc(_T('Потрачено, c')) + '</th><th class="r">' + esc(_T('Куплен, c')) + '</th><th class="r">' + esc(_T('Продан, c')) + '</th><th class="r">' + esc(_T('Прибыль')) + '</th><th></th></tr>' + rows + '</table></div>' :
        '<div class="empty lgempty"><b>' + esc(_T('Журнал пока пуст')) + '</b><br>' + esc(_T('Крафтите как обычно: сделали шаг, вставили предмет снова — затраты запишутся сами. Когда продадите, впишите цену.')) + '</div>') +
      (S.rev && !d.crafts.some(c => c.id === S.rev.lineage) ? '<div class="pcbtns"><button class="btn mini" data-l="add">' + esc(_T('Добавить текущий предмет')) + '</button></div>' : '') +
      (sm.hits.length || sm.classes.length ? '<div class="lgcols">' + (sm.classes.length ? '<section><h3>' + esc(_T('Что приносит деньги')) + '</h3><table class="lgtable">' + sm.classes.map(g => '<tr><td>' + esc(g.cls) + '</td><td class="r">' + g.n + '</td><td class="r ' + cls(g.profit) + '">' + esc(sg(g.profit)) + '</td></tr>').join('') + '</table></section>' : '') +
        (sm.hits.length ? '<section><h3>' + esc(_T('Ваши реальные удачи')) + '</h3><table class="lgtable">' + sm.hits.map(h => '<tr><td>' + esc(KIND[h.kind] || h.kind) + '</td><td class="r">' + h.hits + ' / ' + h.tries + '</td><td class="r">' + Math.round(h.rate * 100) + '%</td></tr>').join('') + '</table><p class="muted">' + esc(_T('Измерено на ваших крафтах, а не взято из модели. При малом числе попыток это ещё не вероятность.')) + '</p></section>' : '') + '</div>' : '') +
      '<p class="muted">' + esc(_T('Затраты считаются по ценам poe.ninja на момент шага. Любую сумму можно исправить. Журнал хранится только на этом компьютере.')) + '</p>';
    const upd = (id, patch) => { const x = LG.load(localStorage); LG.settle(x, id, patch); LG.save(localStorage, x); renderLedger(); };
    el.querySelectorAll('input[data-f]').forEach(i => i.addEventListener('change', () => {
      const id = i.closest('tr').dataset.id, v = i.value === '' ? null : Math.max(0, Number(i.value));
      if (i.dataset.f === 'sell') upd(id, { sell: v, status: v === null ? 'open' : 'sold' }); else upd(id, i.dataset.f === 'spent' ? { spent: v || 0, unknown: 0 } : { buy: v });
    }));
    el.querySelectorAll('[data-l]').forEach(b => b.addEventListener('click', () => {
      const act = b.dataset.l, tr = b.closest('tr'), id = tr && tr.dataset.id;
      if (act === 'scrap') upd(id, { status: 'scrapped' });
      else if (act === 'reopen') upd(id, { status: 'open', sell: null });
      else if (act === 'del') {
        if (b.dataset.sure) { const x = LG.load(localStorage); x.crafts = x.crafts.filter(c => c.id !== id); LG.save(localStorage, x); renderLedger(); }
        else { b.dataset.sure = '1'; b.classList.remove('iconbtn'); b.textContent = _T('Удалить?'); }
      } else if (act === 'add' && S.rev) { const x = LG.load(localStorage), it = S.rev.item; LG.record(x, { id: S.rev.lineage, name: it.name || it.baseType, base: it.baseType, cls: it.itemClass, at: Date.now() }); LG.save(localStorage, x); renderLedger(); }
    }));
  }

  // ===================================================================== AUTO DATABASE UPDATES (game data, inside «About / data»)
  T.db = { status: 'idle', check: null, result: null, error: null, progress: null, svc: null, staged: null };
  const DB = () => root.PCL.DBUpdate;
  const dbClient = () => S.svc ? DB().createClient({ base: location.origin, token: S.svc.token }) : null;
  const activeSnap = () => root.PCL.DataSnapshotOverride || root.PCL.DataSnapshot || null;
  function dbWorker() {
    const core = (root.PCL.DataSnapshotOverride ? 'self.PCL={DataSnapshotOverride:' + JSON.stringify(root.PCL.DataSnapshotOverride) + '};\n' : '') + document.getElementById('pcl-core').textContent;
    const src = core + '\n;self.onmessage=async function(e){var d=e.data;if(d.lang&&PCL.I18N)PCL.I18N.set(d.lang,{noSave:true,silent:true});try{' +
      'var c=PCL.DBUpdate.createClient({base:d.base,token:d.token});var dl=await c.download(function(p){self.postMessage({progress:p});});' +
      'if(!dl.ok){self.postMessage({done:true,ok:false,problems:dl.problems});return;}' +
      'var cur=PCL.DataSnapshotOverride||PCL.DataSnapshot||null;var r=PCL.DBUpdate.buildFromFiles(dl.files,cur,{});' +
      'var df=r.snapshot?PCL.DBUpdate.diff(cur,r.snapshot):null;' +
      'self.postMessage({done:true,ok:r.ok,snapshot:r.snapshot,problems:r.problems,validation:r.validation,diff:df,changelog:df?PCL.DBUpdate.changelog(df):[],counts:r.report&&r.report.counts?{bases:r.report.counts.basesCraftable,mods:r.report.counts.modsTotal,pools:r.report.counts.poolsCompiled}:null});' +
      '}catch(err){self.postMessage({done:true,ok:false,problems:{fatal:[String(err&&err.message||err)],warnings:[]}});}};';
    return new Worker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })));
  }
  async function dbRefreshState() { const c = dbClient(); if (!c) return; try { T.db.svc = await c.state(); } catch (e) { T.db.svc = null; } }
  async function dbCheck(quiet) {
    const c = dbClient(); if (!c) return null;
    T.db.status = 'checking'; T.db.error = null; if (!quiet) renderDiagIfOpen();
    try { T.db.check = await c.check(activeSnap()); localStorage.setItem('pcl-db-lastcheck', T.db.check.checkedAt); T.db.status = 'checked'; }
    catch (e) { T.db.status = 'error'; T.db.error = e.message; }
    renderDiagIfOpen(); markDbBadge();
    return T.db.check;
  }
  function dbDownload() {
    if (!S.svc) return Promise.resolve(null);
    T.db.status = 'working'; T.db.result = null; T.db.error = null; renderDiagIfOpen();
    return new Promise(resolve => {
      let w; try { w = dbWorker(); } catch (e) { T.db.status = 'error'; T.db.error = e.message; renderDiagIfOpen(); resolve(null); return; }
      w.onmessage = async ev => {
        const d = ev.data;
        if (d.progress) { T.db.progress = d.progress; renderDiagIfOpen(); return; }
        w.terminate(); T.db.progress = null; T.db.result = d;
        if (d.ok && d.snapshot) {
          try { const st = await dbClient().stage(d.snapshot); T.db.staged = st.id; T.db.status = 'staged'; }
          catch (e) { T.db.status = 'failed'; d.ok = false; (d.problems = d.problems || { fatal: [], warnings: [] }).fatal.push(_T('сервис отклонил снимок: ') + e.message); }
        } else T.db.status = 'failed';
        d.snapshot = null; // the page keeps only the summary; the service holds the staged file
        await dbRefreshState(); renderDiagIfOpen(); markDbBadge(); resolve(d);
      };
      w.postMessage({ base: location.origin, token: S.svc.token, lang: I18N ? I18N.lang : null });
    });
  }
  async function dbAction(kind, id) {
    const c = dbClient(); if (!c) return;
    try { if (kind === 'activate') await c.activate(id); else if (kind === 'rollback') await c.rollback(); else await c.builtin(); UI.toast(_T('База переключена — страница перезагружается')); setTimeout(() => location.reload(), 600); }
    catch (e) { T.db.error = e.message; renderDiagIfOpen(); }
  }
  function markDbBadge() { const b = $('#aboutBtn'); if (b) b.classList.toggle('hasupdate', T.db.status === 'staged' || !!(T.db.check && T.db.check.updateAvailable && T.db.status !== 'failed')); }
  function renderDiagIfOpen() { if (T.active === 'diag') renderDiag(); }
  function dbSection() {
    const a = activeSnap(); const X = T.db; const sv = X.svc;
    const when = iso => iso ? UI.fmtTime(iso) : '—';
    const cur = (root.PCL.DataSnapshotOverride ? _T('обновлённая') : _T('встроенная')) + ' · ' + esc(a ? a.snapshotId : '—') + ' · ' + esc(when(a && a.importedAt));
    let body = '<p>' + esc(_T('Активная база: ')) + '<b>' + cur + '</b>' + (sv && sv.previous ? ' · ' + esc(_T('предыдущая для отката: ')) + esc(sv.previous.id) : '') + '</p>';
    if (!S.svc) body += '<p class="muted">' + esc(_T('Автообновление базы работает в desktop-версии (через локальный сервис). Здесь используется последняя проверенная встроенная база; крафт без интернета работает.')) + '</p>';
    else {
      body += '<div class="mctl"><button class="btn mini" id="dbCheck"' + (X.status === 'checking' || X.status === 'working' ? ' disabled' : '') + '>' + esc(_T('Проверить обновление')) + '</button>' +
        (X.check && X.check.updateAvailable && X.status !== 'working' && X.status !== 'staged' ? '<button class="btn mini" id="dbDownload">' + esc(_T('Скачать и проверить')) + '</button>' : '') +
        (X.status === 'staged' && X.staged ? '<button class="btn mini" id="dbActivate" data-id="' + esc(X.staged) + '">' + esc(_T('Активировать проверенную базу')) + '</button>' : '') +
        (root.PCL.DataSnapshotOverride ? '<button class="btn ghost mini" id="dbRollback">' + esc(_T('Откатить')) + '</button><button class="btn ghost mini" id="dbBuiltin">' + esc(_T('Вернуть встроенную')) + '</button>' : '') + '</div>';
      if (X.status === 'checking') body += '<p class="muted">' + esc(_T('Проверка источника…')) + '</p>';
      if (X.check) body += '<p>' + esc(X.check.rebuild ? _T('Файлы RePoE те же, но активная база собрана старой версией импорта — рекомендуется пересобрать.') : X.check.updateAvailable ? _T('Есть новая версия данных RePoE — изменены: ') + X.check.changed.join(', ') : _T('База актуальна: файлы RePoE совпадают с активной базой.')) + ' <span class="muted">' + esc(when(X.check.checkedAt)) + (X.check.stale ? ' · ' + _T('источник недоступен, показана сохранённая копия') : '') + '</span></p>';
      if (X.progress) body += '<p class="muted">' + esc(X.progress.stage === 'download' ? _T('Загрузка в staging: ') + X.progress.file + ' (' + X.progress.i + '/' + X.progress.n + ')' : _T('Компиляция и проверка…')) + '</p>';
      const R = X.result;
      if (R) {
        if (R.validation) body += '<ul class="rules">' + R.validation.checks.map(c => '<li class="' + (c.ok ? 'ok' : 'warnt') + '">' + (c.ok ? '✓ ' : '✗ ') + esc(c.name) + (c.detail ? ' — ' + esc(c.detail) : '') + '</li>').join('') + '</ul>';
        if (R.counts) body += '<p class="muted">' + esc(_T('Баз с пулом: ') + R.counts.bases + ' · ' + _T('модов: ') + R.counts.mods + ' · ' + _T('пулов: ') + R.counts.pools) + '</p>';
        if (R.changelog && R.changelog.length) body += '<div class="sectionlabel">' + esc(_T('Изменения')) + '</div><ul class="rules changes">' + R.changelog.map(x => '<li>' + esc(x) + '</li>').join('') + '</ul>';
        if (!R.ok) body += '<div class="notice err inline">' + esc(_T('Обновление не принято — рабочая база не изменена. ')) + esc((R.problems && R.problems.fatal || []).slice(0, 5).map(warnText).join('; ')) + '</div>';
        else if (X.status === 'staged') body += '<div class="notice inline">' + esc(_T('Новая база проверена и лежит в staging. Активация перезагрузит страницу; история предметов будет переоценена по новой базе. Предыдущая база остаётся для отката.')) + '</div>';
      }
      if (X.error) body += '<div class="notice err inline">' + esc(X.error) + '</div>';
    }
    body += '<p class="muted">' + esc(_T('Источник данных: RePoE (публичный экспорт). Ручная сверка механик и названий: ')) + '<a href="https://poe2db.tw/us/" target="_blank" rel="noopener">PoE2DB</a> · <a href="https://beta.craftofexile.com/?game=poe2" target="_blank" rel="noopener">Craft of Exile</a> · <a href="https://www.pathofexile.com/developer/docs" target="_blank" rel="noopener">GGG Developer Docs</a>. ' + esc(_T('Эти сайты не опрашиваются автоматически: у них нет документированного API для этого.')) + '</p>';
    return '<div class="dbupd"><div class="sectionlabel">' + esc(_T('Обновление игровой базы')) + '</div>' + body + '</div>';
  }
  function wireDb(el) {
    const on = (id, f) => { const b = el.querySelector('#' + id); if (b) b.addEventListener('click', f); };
    on('dbCheck', () => dbCheck());
    on('dbDownload', () => dbDownload());
    on('dbActivate', e => dbAction('activate', e.currentTarget.dataset.id));
    on('dbRollback', () => dbAction('rollback'));
    on('dbBuiltin', () => dbAction('builtin'));
  }
  // Daily automatic check; a changed database is downloaded and validated in the background, activation stays one click.
  if (S.svc) setTimeout(async () => {
    await dbRefreshState();
    const last = Date.parse(localStorage.getItem('pcl-db-lastcheck') || '') || 0;
    if (Date.now() - last < 24 * 3600e3) return;
    const c = await dbCheck(true);
    if (c && c.updateAvailable) { const r = await dbDownload(); if (r && r.ok) UI.toast(_T('Доступна проверенная новая игровая база — активируйте в разделе «О приложении»')); }
  }, 15000);

  // ===================================================================== DEVELOPER DIAGNOSTICS (inside «About»)
  T.dev = { tests: null };
  function devReport() {
    const O = root.PCL.Optimizer; const pc = S.priceClient; const book = pc ? pc.book() : null;
    const an = S.an || null;
    return {
      generatedAt: new Date().toISOString(),
      versions: { app: (root.PCL.BUILD || {}).appVersion, build: (root.PCL.BUILD || {}).buildId, gamePatch: dataPatch().v + (dataPatch().inferred ? ' (inferred)' : ''), league: pc && pc.state.league || null,
        dataSnapshot: (root.PCL.DataSnapshotOverride || root.PCL.DataSnapshot || {}).snapshotId || 'built-in', dataSource: root.PCL.DataSnapshotOverride ? 'updated' : 'built-in' },
      coverage: O.coverageReport(book), registry: (() => { const r = O.registryReport(); return r ? Object.assign({}, r, { specs: r.specs }) : null; })(),
      prices: book ? { league: book.league, sets: book.sets.map(x => ({ type: x.type, items: x.items.length, fetchedAt: x.fetchedAt, stale: x.stale })), stale: book.stale } : null,
      tests: T.dev.tests, decisionTrace: an && an.canPlan ? O.trace(an, { book, manual: UI.manualPrices() }) : null
    };
  }
  function devSection() {
    const O = root.PCL.Optimizer; const pc = S.priceClient; const book = pc ? pc.book() : null;
    const c = O.coverageReport(book); const r = O.registryReport() || { total: 0, byKind: {}, noHandler: [], omensNoRule: [], noIcon: [], noSource: [] };
    const kv = rows => '<dl class="kv small">' + rows.map(([k, v]) => '<dt>' + esc(k) + '</dt><dd>' + v + '</dd>').join('') + '</dl>';
    const list = a => a.length ? '<details class="stepmore"><summary>' + a.length + '</summary><p class="muted">' + esc(a.join(', ')) + '</p></details>' : '0';
    const tests = T.dev.tests ? '<table class="costtable"><tr><th>#</th><th>' + esc(_T('Проверка')) + '</th><th>' + esc(_T('Итог')) + '</th></tr>' + T.dev.tests.map(t => '<tr><td>' + t.id + '</td><td>' + esc(t.name) + (t.detail ? ' <small class="muted">' + esc(t.detail) + '</small>' : '') + '</td><td class="' + (t.pass ? 'ok' : 'warnt') + '">' + (t.pass ? 'PASS' : 'FAIL') + '</td></tr>').join('') + '</table>' : '<p class="muted">' + esc(_T('Ещё не запускались.')) + '</p>';
    const trace = S.an && S.an.canPlan ? O.trace(S.an, { book, manual: UI.manualPrices() }) : null;
    return '<details class="dbupd devdiag"><summary class="sectionlabel">Developer Diagnostics</summary>' +
      kv([[_T('Версия приложения'), esc((root.PCL.BUILD || {}).appVersion || '?')], ['Game Patch', esc(dataPatch().v + (dataPatch().inferred ? ' (inferred)' : ''))], ['League', esc(pc && pc.state.league || '—')],
        ['Data Snapshot', esc((c.snapshot || '—') + ' · ' + c.active + ' · importer ' + (c.importer || '—'))],
        [_T('Классы / базы / пулы'), c.itemClasses + ' / ' + c.bases + ' / ' + c.pools], [_T('Семейства модов / тиры'), c.families + ' / ' + c.tiers],
        [_T('Без тега / категории / группы / уровня'), c.missing.tags + ' / ' + c.missing.category + ' / ' + c.missing.group + ' / ' + c.missing.tierLevel],
        ['Essences', c.essences ? c.essences.essences + _T(' шт., исходов ') + c.essences.outcomes + _T(', не сопоставлено ') + c.essences.unmatched : '—'], ['Catalysts', esc(c.catalysts)],
        ['Spawn weights', esc(c.weights.provenance + ' — ' + c.weights.note)],
        [_T('Действий в реестре'), r.total + ' · ' + esc(Object.entries(r.byKind).map(([k, v]) => k + ' ' + v).join(', '))],
        [_T('Без обработчика'), list(r.noHandler)], [_T('Omens без правил совместимости'), list(r.omensNoRule)], [_T('Без иконки'), list(r.noIcon)],
        [_T('Цены'), book && book.sets.length ? esc(book.league + ' · ' + book.byName.size + _T(' позиций') + (book.stale ? ' · STALE' : '')) : 'MARKET DATA MISSING']]) +
      '<div class="mctl"><button class="btn mini" id="devTests">' + esc(_T('Запустить регрессионные проверки')) + '</button><button class="btn mini" id="devExport">EXPORT DIAGNOSTIC REPORT</button></div>' + tests +
      '<details class="stepmore"><summary>Decision Trace' + (trace ? ' · ' + esc(trace.strategy) + ' · ' + trace.steps.length + _T(' шагов, рассмотрено ') + trace.considered.length + _T(' действий') : '') + '</summary>' +
      (trace ? '<pre class="trace">' + esc(JSON.stringify(trace, null, 1)).slice(0, 60000) + '</pre>' : '<p class="muted">' + esc(_T('Вставьте предмет — здесь появится трассировка решения.')) + '</p>') + '</details></details>';
  }
  function wireDev(el) {
    const t = el.querySelector('#devTests'); if (t) t.addEventListener('click', () => { T.dev.tests = root.PCL.Optimizer.selfTest(); renderDiag(); const d = $('#tool-diag .devdiag'); if (d) d.open = true; });
    const x = el.querySelector('#devExport'); if (x) x.addEventListener('click', () => download(new Blob([JSON.stringify(devReport(), null, 2)], { type: 'application/json' }), 'poe2-crafting-lab-diagnostics-' + new Date().toISOString().slice(0, 10) + '.json'));
  }

  // ===================================================================== 8. BEST GUIDES (separate page)
  const G = () => root.PCL.Guides;
  function dataPatch() {
    const S0 = Data.SNAPSHOT;
    if (S0 && S0.dataset && (S0.dataset.dataset_version || S0.dataset.index_version)) return { v: S0.dataset.dataset_version || S0.dataset.index_version, inferred: false };
    if (S0 && (S0.currencies || []).some(c => /^Sanguar (Thread|Oil|Resin)$/.test(c.name))) return { v: '1.0.0c', inferred: true };
    return { v: Data.GAME_VERSION || '1.0', inferred: false };
  }
  const forgeCls = cls => Data.WEAPON_CLASSES.test(cls || '') && cls !== 'Quivers' ? 'Weapons' : cls;
  const guideCat = cls => ({ Boots: 'boots', Helmets: 'helmets', Gloves: 'gloves', 'Body Armours': 'armour', Shields: 'armour', Bucklers: 'armour', Belts: 'belts', Rings: 'rings', Amulets: 'amulets', Jewels: 'jewels' }[cls] || (/^(Wands|Staves|Sceptres|Foci)$/.test(cls) ? 'weapon_caster' : /Quivers|Flasks|Charms|Waystones/.test(cls) ? null : 'weapon_melee'));
  function guideCard(g) {
    const X = T.guides; const dp = dataPatch().v; const fr = G().freshness(g, dp);
    const fav = X.favs.includes(g.id);
    const st = g.start; const base = st && st.base && Data.ITEM_BASES[st.base] ? st.base : null;
    const chips = g.labels.map(l => '<span class="glabel ' + esc(l) + '">' + esc(U('g.labels.' + l)) + '</span>').join('');
    const frText = U('g.fresh.' + fr, { g: g.patch, d: dp });
    const meta = [[U('g.author'), esc(g.author)], [U('g.patchLbl'), esc(g.patch)], [U('g.updated'), esc(g.sourceDate || '—')], [U('g.checked'), esc(g.checked)], [U('g.trust'), esc(U('g.trust.' + g.trust))]];
    const startHTML = st ? '<div class="gstart"><div class="sectionlabel">' + esc(U('g.start')) + '</div><dl class="kv small">' +
      (st.base ? '<dt>' + esc(U('g.base')) + '</dt><dd>' + esc((st.bases || [st.base]).join(', ')) + '</dd>' : '') + (st.ilvl ? '<dt>' + esc(U('g.ilvl')) + '</dt><dd>' + st.ilvl + '</dd>' : '') +
      '<dt>' + esc(U('g.targets')) + '</dt><dd>' + esc(LL(st.targets)) + '</dd><dt>' + esc(U('g.first')) + '</dt><dd>' + esc(LL(st.first)) + '</dd><dt>' + esc(U('g.follow')) + '</dt><dd>' + esc(LL(st.follow)) + '</dd><dt>' + esc(U('g.risks')) + '</dt><dd>' + esc(LL(st.risks)) + '</dd></dl></div>' : '';
    const sb = X.sandbox && X.sandbox.id === g.id ? sandboxHTML(X.sandbox) : '';
    return '<article class="gcard' + (fr === 'outdated' ? ' old' : '') + '" data-gid="' + esc(g.id) + '"><div class="ghead"><div><h3>' + esc(g.title) + '</h3><div class="gchips">' + chips +
      g.cats.map(c => '<span class="gcat">' + esc(U('g.cat.' + c)) + '</span>').join('') + '<span class="gcat lvl">' + esc(U('g.level.' + g.level)) + '</span><span class="gcat">' + esc(g.lang.toUpperCase()) + '</span></div></div>' +
      '<button class="btn mini ' + (fav ? 'primary' : 'ghost') + '" data-g="fav" data-id="' + esc(g.id) + '">' + esc(U(fav ? 'g.unfav' : 'g.fav')) + '</button></div>' +
      '<div class="gfresh ' + fr + '">' + esc(frText) + '</div>' +
      '<p class="gsum">' + esc(LL(g.sum)) + '</p>' +
      '<details class="gmore"' + (X.openCards && X.openCards.has(g.id) || sb ? ' open' : '') + ' data-gm="' + esc(g.id) + '"><summary>' + esc(_T('Подробно') + (g.steps ? ' · ' + U('g.steps') + ' ' + g.steps.length : '')) + '</summary>' +
      (g.learn ? '<div class="glearn"><b>' + esc(U('g.learn')) + ':</b> ' + esc(LL(g.learn).join(' · ')) + '</div>' : '') +
      (g.note ? '<div class="gnote"><b>' + esc(U('g.note')) + ':</b> ' + esc(LL(g.note)) + '</div>' : '') +
      (g.economy ? '<div class="gnote geco"><b>' + esc(U('g.economy')) + ':</b> ' + esc(LL(g.economy)) + '</div>' : '') +
      (g.engine ? '<div class="gnote gengine"><b>' + esc(U('g.engine')) + ':</b> ' + esc(LL(g.engine)) + '</div>' : '') + startHTML +
      (g.steps ? '<details class="gsteps"><summary>' + esc(U('g.steps')) + ' (' + g.steps.length + ')</summary><ol>' + g.steps.map(x => { const v = LL(x); return '<li><b>' + esc(v[0]) + '</b> — ' + esc(v[1]).replace(/https:\/\/[^\s<]+/g, u => '<a href="' + u + '" target="_blank" rel="noopener noreferrer">' + u + '</a>') + '</li>'; }).join('') + '</ol></details>' : '') +
      '<dl class="gmeta">' + meta.map(([k, v]) => '<dt>' + esc(k) + '</dt><dd>' + v + '</dd>').join('') + '</dl></details>' +
      '<div class="gactions"><a class="btn primary mini" href="' + esc(g.url) + '" target="_blank" rel="noopener noreferrer">' + esc(U('g.open')) + '</a>' +
      (st && st.cls ? '<button class="btn mini ghost" data-g="explorer" data-id="' + esc(g.id) + '">' + esc(U('g.toExplorer')) + '</button>' : '') +
      (base ? '<button class="btn mini ghost" data-g="sandbox" data-id="' + esc(g.id) + '">' + esc(U('g.toPlan')) + '</button>' : st && st.base ? '<span class="subtle">' + esc(U('g.noBase')) + '</span>' : '') + '</div>' + sb + '</article>';
  }
  function sandboxText(cls, base, ilvl) { return 'Item Class: ' + cls + '\nRarity: Normal\n' + base + '\n--------\nItem Level: ' + (ilvl || 82) + '\n--------'; }
  function sandboxHTML(sb) {
    const plan = sb.an && sb.an.strategies ? sb.an.strategies[sb.an.recommended] : null;
    const steps = plan ? plan.steps.filter(x => !x.optional).map((x, i) => { let t = x.kind; try { t = Advisor.describeStep(x, sb.an).title; } catch (e) { /* keep kind */ } return '<li><b>' + (i + 1) + '.</b> ' + esc(t) + '</li>'; }).join('') : '';
    return '<div class="gsandbox"><div class="sectionlabel">' + esc(U('g.sandboxTitle')) + ' · ' + esc(sb.base) + ' · iLvl ' + sb.ilvl + '</div><p class="muted small">' + esc(U('g.sandboxNote')) + '</p>' +
      (steps ? '<ol class="gsteps">' + steps + '</ol>' : '<p class="muted">' + esc(sb.error || '—') + '</p>') +
      (T.guides.confirm ? '<div class="lockwarn">' + esc(U('g.sandboxConfirm')) + ' <button class="btn mini primary" data-g="useyes">' + esc(U('g.sandboxYes')) + '</button> <button class="btn mini ghost" data-g="useno">' + esc(U('g.cancel')) + '</button></div>'
        : '<button class="btn mini" data-g="use">' + esc(U('g.sandboxUse')) + '</button>') + '</div>';
  }
  function whereHTML(cls) {
    if (!cls) return '';
    const bases = Object.values(Data.ITEM_BASES).filter(b => b.item_class === cls).sort((a, b) => (b.requirements.level || 0) - (a.requirements.level || 0) || (b.drop_level || 0) - (a.drop_level || 0)).slice(0, 4).map(b => b.name);
    const pool = Object.values(Data.POOLS).find(p => p.itemClass === cls);
    const ilvl = pool ? Math.max(0, ...pool.families.map(f => f.tiers && f.tiers[0] ? f.tiers[0].ilvl || 0 : 0)) : null;
    const ess = [...new Set(Data.ESSENCES.filter(e => e.byClass && e.byClass[cls]).map(e => e.name))];
    const bones = (Data.bonesFor ? Data.bonesFor(cls, 100) : []).map(b => b.name);
    const forge = Data.FORGE_MATERIALS.filter(f => f.classes.includes(forgeCls(cls)) || f.classes.includes(cls)).map(f => f.name);
    const gl = G().GUIDES.filter(g => g.start && g.start.cls === cls);
    const none = esc(U('g.whereNone'));
    const row = (k, v) => '<dt>' + esc(U(k)) + '</dt><dd>' + v + '</dd>';
    return '<dl class="kv small gwhere">' + row('g.whereBases', bases.length ? esc(bases.join(', ')) : none) + row('g.whereIlvl', ilvl ? String(ilvl) : none) +
      row('g.whereEss', ess.length ? esc(ess.slice(0, 10).join(', ')) + (ess.length > 10 ? ' …(+' + (ess.length - 10) + ')' : '') : none) + row('g.whereOmens', esc(U('g.whereOmenText'))) +
      row('g.whereAbyss', bones.length ? esc(bones.join(', ')) : none) + row('g.whereForge', forge.length ? esc(forge.join(', ')) : none) +
      row('g.whereGuides', gl.length ? gl.map(g => '<a href="#" data-g="jump" data-id="' + esc(g.id) + '">' + esc(g.title) + '</a>').join(' · ') : none) + '</dl>';
  }
  function renderGuides() {
    const el = panel('guides'); const X = T.guides; const f = X.f; const GU = G();
    if (!GU) { el.innerHTML = '<div class="empty">—</div>'; return; }
    const opt = (k, list, lbl) => '<select class="select mini" data-gf="' + k + '" aria-label="' + esc(lbl) + '"><option value="">' + esc(lbl) + ': ' + esc(U('g.all')) + '</option>' + list.map(([v, t]) => '<option value="' + esc(v) + '"' + (f[k] === v ? ' selected' : '') + '>' + esc(t) + '</option>').join('') + '</select>';
    const filtered = !!(f.q || f.cat || f.method || f.level || f.lang || f.patch || f.fav);
    const list = GU.filter(GU.GUIDES, Object.assign({}, f, { favs: X.favs }));
    const section = (title, arr) => arr.length ? '<div class="sectionlabel">' + esc(title) + ' · ' + arr.length + '</div><div class="ggrid">' + arr.map(guideCard).join('') + '</div>' : '';
    const classes = [...new Set(Object.values(Data.POOLS).map(p => p.itemClass))].filter(c => Object.values(Data.ITEM_BASES).some(b => b.item_class === c)).sort();
    let body;
    if (filtered) body = list.length ? section(U('g.allList'), list) : '<div class="empty">' + esc(U('g.none')) + '</div>';
    else {
      const recent = GU.GUIDES.filter(g => g.sourceDate).slice().sort((a, b) => b.sourceDate.localeCompare(a.sourceDate)).slice(0, 6);
      const saved = GU.GUIDES.filter(g => X.favs.includes(g.id));
      // 7.1.0: guides for the item in work come first
      const cc = S.rev ? guideCat(Data.normalizeClass(S.rev.item.itemClass)) : null, mine = cc ? GU.GUIDES.filter(g => g.cats.includes(cc)).sort((a, b) => (b.featured ? 1 : 0) - (a.featured ? 1 : 0) || String(b.sourceDate || '').localeCompare(String(a.sourceDate || ''))).slice(0, 6) : [], seen = new Set(mine.map(g => g.id));
      body = section(U('g.saved'), saved) + section(_T('Для вашего предмета') + ' · ' + U('g.cat.' + (cc || 'tools')), mine) + section(U('g.featured'), GU.GUIDES.filter(g => g.featured && !seen.has(g.id))) + section(U('g.recent'), recent) +
        '<div class="sectionlabel">' + esc(U('g.where')) + '</div><p class="muted small">' + esc(U('g.whereNote')) + '</p><label class="omenchk">' + esc(U('g.whereClass')) + ' <select class="select mini" id="gWhere"><option value="">—</option>' +
        classes.map(c => '<option' + (c === X.whereCls ? ' selected' : '') + '>' + esc(c) + '</option>').join('') + '</select></label>' + whereHTML(X.whereCls) +
        '<details class="gall"' + (X.allOpen ? ' open' : '') + '><summary>' + esc(U('g.allList')) + ' · ' + GU.GUIDES.filter(g => !g.featured).length + '</summary><div class="ggrid">' + GU.GUIDES.filter(g => !g.featured).map(guideCard).join('') + '</div></details>';
    }
    el.innerHTML = '<p class="muted">' + esc(U('g.intro')) + '</p><div class="ctrl wrap gfilters"><input class="select" id="gQ" placeholder="' + esc(U('g.search')) + '" value="' + esc(f.q) + '">' +
      opt('cat', GU.CATEGORIES.map(c => [c, U('g.cat.' + c)]), U('g.cat')) + opt('method', GU.METHODS.map(m => [m, U('g.m.' + m)]), U('g.method')) +
      opt('level', ['beginner', 'intermediate', 'advanced'].map(l => [l, U('g.level.' + l)]), U('g.level')) + opt('lang', [['en', 'English'], ['uk', I18N ? I18N.LANGS.uk.label : 'uk']], U('g.langf')) +
      opt('patch', [['1.0', U('g.patch10')], ['old', U('g.patchOld')]], U('g.patch')) +
      '<button class="chip' + (f.fav ? ' on' : '') + '" data-g="favonly">' + esc(U('g.favOnly')) + '</button><button class="chip ghost" data-g="reset">' + esc(U('g.reset')) + '</button></div>' + body;
    wireCommon(el);
    const q = $('#gQ'); q.addEventListener('input', () => { f.q = q.value; clearTimeout(q._t); q._t = setTimeout(() => { renderGuides(); const n = $('#gQ'); n.focus(); n.setSelectionRange(n.value.length, n.value.length); }, 250); });
    el.querySelectorAll('[data-gf]').forEach(sl => sl.addEventListener('change', () => { f[sl.dataset.gf] = sl.value; renderGuides(); }));
    X.openCards = X.openCards || new Set();
    const ga = el.querySelector('details.gall'); if (ga) ga.addEventListener('toggle', () => { X.allOpen = ga.open; });
    el.querySelectorAll('details.gmore').forEach(d => d.addEventListener('toggle', () => { if (d.open) X.openCards.add(d.dataset.gm); else X.openCards.delete(d.dataset.gm); }));
    const w = $('#gWhere'); if (w) w.addEventListener('change', () => { X.whereCls = w.value; renderGuides(); });
    el.querySelectorAll('[data-g]').forEach(b => b.addEventListener('click', e => {
      const a = b.dataset.g; const g = GU.GUIDES.find(x => x.id === b.dataset.id);
      if (a === 'jump') { const ga = el.querySelector('details.gall'); if (ga) ga.open = true; }
      if (a === 'jump') { e.preventDefault(); const c = el.querySelector('[data-gid="' + b.dataset.id + '"]'); if (c) c.scrollIntoView({ behavior: 'smooth', block: 'center' }); return; }
      if (a === 'fav') { X.favs = X.favs.includes(g.id) ? X.favs.filter(x => x !== g.id) : X.favs.concat(g.id); try { localStorage.setItem('pcl-guide-favs', JSON.stringify(X.favs)); } catch (err) { /* ignore */ } }
      if (a === 'favonly') f.fav = !f.fav;
      if (a === 'reset') X.f = { q: '', cat: '', method: '', level: '', lang: '', patch: '', fav: false };
      if (a === 'explorer') { T.explorer.touched = true; T.explorer.more = 0; T.explorer.f = Object.assign(T.explorer.f, { itemClass: CLASSES.includes(g.start.cls) ? g.start.cls : '', baseType: '', q: g.start.explorer || '' }); open('explorer'); return; }
      if (a === 'sandbox') {
        const st = g.start; const ilvl = st.ilvl || 82; const text = sandboxText(st.cls, st.base, ilvl);
        let an = null, error = null; try { an = Engine.evaluate(Parser.parse(text), { purpose: 'unknown' }); } catch (err) { error = err.message; }
        X.sandbox = { id: g.id, base: st.base, ilvl, text, an, error }; X.confirm = false;
      }
      if (a === 'use') X.confirm = true;
      if (a === 'useno') X.confirm = false;
      if (a === 'useyes' && X.sandbox) { const t = X.sandbox.text; X.confirm = false; X.sandbox = null; $('#raw').value = t; UI.ingest(t, 'guide'); close(true); return; }
      renderGuides();
    }));
  }

  // ===================================================================== init
  function init() {
    document.querySelectorAll('button[data-tool]').forEach(b => b.addEventListener('click', () => open(b.dataset.tool)));
    const home = $('#navHome'); if (home) home.addEventListener('click', () => { close(false); window.scrollTo({ top: 0 }); });
    if (I18N) I18N.onChange(() => {
      I18N.retranslate(T, new Set(['state', 'perRun', 'worker']));
      for (const r of T.whatif.routes || []) r.name = String(r.name).replace(/^(План|Plan) (optimal|safe|high)$/, (m, a, k) => _T('План ') + k);
      if (T.active) { $('#wsTitle').textContent = TOOLS[T.active].title; head(); TOOLS[T.active].render(); }
    });
    $('#wsBack').addEventListener('click', () => close(true));
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && T.active) close(false); });
  }
  S.hooks.push(onMainRender);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
  root.PCL.ToolsUI = { open, close, makeWorker, state: T };
})(typeof globalThis !== 'undefined' ? globalThis : this);
