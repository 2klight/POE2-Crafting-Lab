/* PoE2 Crafting Lab — the new interface (7.2.0). A layer over the classic one:
 *   skin.css is a second style sheet, switched on or off as a whole;
 *   this file adds what CSS cannot: the plan as a chain of linked sockets, open affix slots on the item, one tabbed panel
 *   instead of a stack of side cards, currency rates in the header, a line of explanation on every tool page.
 * It never computes anything: it reads what ui.js has rendered. mount() moves nodes and leaves markers, unmount() puts every
 * node back, so "Settings → Interface → classic" gives exactly the old page. The overlay window always stays classic.
 */
(function (root) {
  'use strict';
  if (typeof document === 'undefined') return;
  const PCL = root.PCL, UI = PCL.UI; if (!UI) return;
  const _T = s => (PCL.I18N ? PCL.I18N.T(s) : s);
  const S = UI.state, esc = UI.esc, $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)], html = document.documentElement;
  const el = (tag, cls, inner) => { const e = document.createElement(tag); if (cls) e.className = cls; if (inner !== undefined) e.innerHTML = inner; return e; };
  const ico = id => '<svg class="ico" aria-hidden="true" focusable="false"><use href="#i-' + id + '"/></svg>';
  const M = { on: false, added: [], moved: [], obs: [], sel: null, tab: null, pick: null, key: '' };

  // ------------------------------------------------------------------ nodes: add, move, put back
  const add = (node, where, ref) => { where.insertBefore(node, ref || null); M.added.push(node); return node; };
  function move(node, where) { const mark = document.createComment('nb'); node.parentNode.insertBefore(mark, node); where.appendChild(node); M.moved.push([node, mark]); }
  /** Watches a container that ui.js fills with innerHTML and decorates it once per change; its own changes are not reported back. */
  function decorate(node, fn, opt) {
    if (!node) return; const o = new MutationObserver(run), cfg = Object.assign({ childList: true }, opt);
    function run() { o.disconnect(); try { fn(node); } catch (e) { console.error(e); } if (M.on) o.observe(node, cfg); }
    M.obs.push(o); run();
  }

  // ------------------------------------------------------------------ the plan: linked sockets
  const plan = () => { const a = S.an; return a && a.strategies ? a.strategies[a.recommended] : null; };
  const short = n => String(n || '').replace(/^Orb of /, '').replace(/ Orb$/, '');
  const NAMES = { reveal: 'Reveal', reforge: 'Reforging', replace_options: () => _T('Замена'), restart: () => _T('Новая база') };
  const main = c => c.find(x => x.type === 'currency') || c.find(x => x.type === 'essence' || x.type === 'bone' || x.type === 'forge') || c[c.length - 1];
  function rail(tl) {
    const box = $('#nbRail'); if (!box) return; const p = plan(), arts = [...tl.querySelectorAll(':scope > .step')], live = arts.filter(a => !a.classList.contains('done')), done = arts.length - live.length;
    const ok = p && live.length === p.steps.length && live.length > 0; box.classList.toggle('hidden', !ok); tl.classList.toggle('nbone', !!ok);
    if (!ok) { box.innerHTML = ''; return; }
    const key = S.rev ? S.rev.id + '|' + S.an.recommended + '|' + p.steps.map(s => s.kind).join() : ''; const now = Math.max(0, live.findIndex(a => a.classList.contains('now')));
    if (key !== M.key || M.sel === null || M.sel >= live.length) { M.key = key; M.sel = now; }
    live.forEach((a, i) => { a.dataset.nb = i; if (a.classList.contains('later')) { a.classList.remove('later'); a.classList.add('ahead'); } bar(a); });
    const iv = PCL.Profit.invest(S.an), cut = iv && iv.stop && iv.code !== 'stop' ? iv.stop.at : Infinity; // steps after the point where spending should end
    box.innerHTML = '<ol class="nbrail">' + (done ? '<li class="nbdone"><span class="nbsock small">' + ico('check') + '</span><b>' + done + '</b><small>' + esc(_T('сделано')) + '</small></li>' : '') + p.steps.map((s, i) => {
      const a = live[i], c = (s.components || []), m = main(c), nm = NAMES[s.kind], name = typeof nm === 'function' ? nm() : nm || short(m && m.name), odds = a.querySelector('.stepodds, .chance b'), cost = a.querySelector('.stepcost'), rest = c.filter(x => x !== m && x.type !== 'place').slice(0, 4);
      const money = cost ? cost.textContent.replace(/^[^\d≥]*/, '').split('·')[0].replace(' Chaos', ' c').trim() : '';
      return '<li class="nbnode' + (i === now ? ' now' : '') + (s.optional ? ' opt' : '') + (s.conditional ? ' cond' : '') + (i >= cut ? ' cut' : '') + (i === cut ? ' cut1' : '') + '"><button type="button" data-i="' + i + '" aria-pressed="' + (i === M.sel) + '" title="' + esc((a.querySelector('.steptitle b') || {}).textContent || '') + '">' +
        '<span class="nbsock">' + (m && m.type === 'place' ? '<i class="nbplace">' + ico(m.id === 'conquerors_reforging_bench' ? 'anvil' : 'skull') + '</i>' : m ? UI.iconHTML(Object.assign({}, m, { qty: 1 })) : '') + (rest.length ? '<span class="nbsat">' + rest.map(x => UI.iconHTML(Object.assign({}, x, { qty: 1 }), 'sm')).join('') + '</span>' : '') + '</span>' +
        '<b>' + esc(name) + '</b>' + (s.kind === 'forgemark' && s.removes && S.an.item.mods[s.removes.index] ? '<span class="nbmark">' + esc(S.an.item.mods[s.removes.index].lines[0]) + '</span>' : '') + '<small>' + esc(odds ? odds.textContent.trim() : s.optional ? _T('по желанию') : s.random ? _T('случайно') : _T('точно')) + '</small>' + (money ? '<em>' + esc(money) + '</em>' : '') + '</button>' + (i === cut ? '<i class="nbstop">' + esc(_T('стоп')) + '</i>' : '') + '</li>';
    }).join('') + (p.final ? '<li class="nbend"><span class="nbsock small">' + ico('target') + '</span><b>' + esc((p.final.prefixes || 0) + (p.final.suffixes || 0)) + '/' + esc((p.final.maxPrefixes || 3) + (p.final.maxSuffixes || 3)) + '</b><small>' + esc(_T('итог')) + '</small></li>' : '') + '</ol>';
    UI.wireIcons(box);
    box.querySelectorAll('button[data-i]').forEach(b => b.addEventListener('click', () => pick(Number(b.dataset.i))));
    box.onkeydown = e => { const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (!d) return; const i = Math.max(0, Math.min(live.length - 1, M.sel + d)); e.preventDefault(); pick(i); const b = box.querySelector('button[data-i="' + i + '"]'); if (b) b.focus(); };
    show();
  }
  function pick(i) { M.sel = i; show(); }
  function show() {
    $$('#nbRail button[data-i]').forEach(b => b.setAttribute('aria-pressed', String(Number(b.dataset.i) === M.sel)));
    $$('#timeline > .step[data-nb]').forEach(a => { const on = Number(a.dataset.nb) === M.sel; a.classList.toggle('sel', on); });
  }
  /** "≈ 21–81%" also as a bar: the filled part is certain, the lighter one is the spread of the estimate. */
  function bar(a) {
    const c = a.querySelector('.chance'), b = c && c.querySelector('b'); if (!b || c.querySelector('.nbbar')) return;
    const n = (b.textContent.match(/[\d.]+/g) || []).map(Number); if (!n.length) return;
    const lo = Math.min(100, n[0]), hi = Math.min(100, n[n.length - 1]), i = el('span', 'nbbar'); i.style.setProperty('--lo', lo + '%'); i.style.setProperty('--hi', hi + '%'); i.setAttribute('aria-hidden', 'true'); b.after(i);
  }

  // ------------------------------------------------------------------ the item: Prefix and Suffix groups with their open slots
  function slots(card) {
    const an = S.an, rows = [...card.querySelectorAll('.modrow')], head = card.querySelector('.modhead'); if (!an || !an.item || !head || card.querySelector('.nbside')) return;
    const cap = PCL.Data.capacityFor(an.item.itemClass, 'Rare'); if (!cap || an.item.rarity === 'Unique') return;
    const sideOf = r => { const c = r.querySelector('.sidechip'); return c && (c.classList.contains('Prefix') ? 'Prefix' : c.classList.contains('Suffix') ? 'Suffix' : null); };
    let ref = card.querySelector('.wsum') || head; const put = n => { ref.after(n); ref = n; };
    for (const sd of ['Prefix', 'Suffix']) {
      const mine = rows.filter(r => sideOf(r) === sd), max = sd === 'Prefix' ? cap.maxPrefixes : cap.maxSuffixes; if (!max && !mine.length) continue;
      put(el('div', 'nbside ' + sd, '<b>' + sd + '</b><span class="nbpips" aria-hidden="true">' + Array.from({ length: max }, (_, i) => '<i class="' + (i < mine.length ? 'f' : '') + '"></i>').join('') + '</span><small>' + mine.length + ' / ' + max + '</small>'));
      mine.forEach(put);
      const want = ((an.target && an.target[sd]) || []).filter(t => t.category && (t.existing === null || t.existing === undefined) && t.kind !== 'open').map(t => PCL.Advisor.label(t.category));
      if (!an.item.flags.corrupted) for (let i = mine.length; i < max; i++) { const w = want.shift(); put(el('div', 'nbopen ' + sd, '<i></i><span>' + (w ? esc(_T('нужен ')) + '<b>' + esc(w) + '</b>' : esc(_T('свободно'))) + '</span>')); }
    }
    rows.filter(r => !sideOf(r)).forEach(put);
  }

  // ------------------------------------------------------------------ one tabbed panel instead of a stack of cards
  const GROUPS = [
    { id: 'market', ico: 'chart', t: () => _T('Рынок'), cards: ['#mvCard', '#swapCard'] },
    { id: 'target', ico: 'target', t: () => _T('Цель'), cards: ['#targetCard'], open: true },
    { id: 'abyss', ico: 'skull', t: () => 'Abyss', cards: ['#abyssCard'], open: true },
    { id: 'bench', ico: 'anvil', t: () => _T('Верстак'), cards: ['#forgeCard'], open: true },
    { id: 'sims', ico: 'layers', t: () => _T('Симуляторы'), cards: ['#emuCard', '#calcCard', '#simCard'] },
    { id: 'data', ico: 'info', t: () => _T('Данные'), cards: ['#altCard', '#techCard', '.morecards > details:last-of-type'] }
  ];
  const cardsOf = g => $$('#nbPane > [data-g="' + g + '"]'), seen = g => cardsOf(g).some(c => !c.classList.contains('hidden'));
  function tabs() {
    const box = $('#nbTabs'); if (!box) return; const list = GROUPS.filter(g => seen(g.id) && (g.id !== 'data' || S.rev)); $('#nbMore').classList.toggle('hidden', !list.length || !S.rev); if (!list.length) return;
    M.tab = list.some(g => g.id === M.pick) ? M.pick : list[0].id; // the tab the user chose, or the first one: a market card that appears later is shown at once
    box.innerHTML = list.map(g => '<button type="button" role="tab" data-t="' + g.id + '" aria-selected="' + (g.id === M.tab) + '">' + ico(g.ico) + '<span>' + esc(g.t()) + '</span></button>').join('');
    box.querySelectorAll('button').forEach(b => b.addEventListener('click', () => { M.pick = b.dataset.t; tabs(); }));
    for (const g of GROUPS) for (const c of cardsOf(g.id)) { c.classList.toggle('nbon', g.id === M.tab); if (g.open && c.tagName === 'DETAILS' && g.id === M.tab && !c.open) c.open = true; }
  }
  /** Opens the tab an element lives in (tutorial, links from other cards). */
  function reveal(node) { const c = node && node.closest && node.closest('#nbPane > [data-g]'); if (c && M.on) { M.pick = c.dataset.g; tabs(); } }

  // ------------------------------------------------------------------ header rates and tool pages
  const RATES = ['Exalted Orb', 'Orb of Annulment', 'Fracturing Orb']; // three that look different: a row of Exalted versions reads as one icon
  function ticker() {
    const box = $('#nbRates'); if (!box || !S.priceClient) return; const b = S.priceClient.book(), P = PCL.Prices;
    const rows = RATES.map(n => { const r = PCL.Data.CURRENCIES.find(x => x.name === n), u = r && b.sets.length ? P.unitPrice(b, { id: r.id, name: r.name, type: 'currency', qty: 1 }, UI.manualPrices()) : null; return r && u && u.chaos ? { r, v: u.chaos } : null; }).filter(Boolean);
    box.classList.toggle('hidden', !rows.length);
    box.innerHTML = rows.map(({ r, v }) => '<button type="button" title="' + esc(r.name) + '">' + UI.iconHTML({ type: 'currency', id: r.id, name: r.name, icon: r.icon }, 'sm') + '<b>' + esc(UI.fmtC(v)) + '</b><small>c</small></button>').join('');
    box.querySelectorAll('button').forEach(x => x.addEventListener('click', () => PCL.ToolsUI.open('prices'))); UI.wireIcons(box);
  }
  const ABOUT = {
    home: () => _T('Прибыль, незаконченные крафты и что сейчас выгодно.'), today: () => _T('Рейтинг крафтов по текущим ценам: что купить, как закончить, сколько это принесёт.'), ledger: () => _T('Что вы потратили и за сколько продали.'),
    prices: () => _T('Курсы валюты, Omens, Essences и всего, что идёт в крафт.'), value: () => _T('За какие моды платят на каждом виде предмета.'), coach: () => _T('Ведёт по плану шаг за шагом и проверяет каждый результат.'),
    whatif: () => _T('Сравнивает маршруты на копиях предмета: шанс, цена, риск.'), batch: () => _T('Повторяет крафт тысячи раз и показывает, чем он обычно заканчивается.'), export: () => _T('Сохраняет план в PDF, PNG или JSON.'),
    filters: () => _T('Готовые фильтры лута от мягких до самых строгих, с прямыми ссылками.'),
    guides: () => _T('Проверенные гайды с короткими пересказами на вашем языке.'), abyss: () => _T('Какую кость взять и что может открыться в Well of Souls.'), explorer: () => _T('Что может быть на каждом предмете: числа, тиры и как это получить.'), diag: () => _T('Версия, данные и диагностика.')
  };
  function toolHead() {
    const t = PCL.ToolsUI && PCL.ToolsUI.state.active, box = $('#nbTool'); if (!box) return; const b = t && $('.toolsnav [data-tool="' + t + '"] .tnico');
    box.innerHTML = '<span class="nbsock small">' + (b ? b.innerHTML : ico('info')) + '</span>'; const d = $('#nbAbout'); if (d) d.textContent = t && ABOUT[t] ? ABOUT[t]() : '';
  }

  // ------------------------------------------------------------------ the item gets in: one key in the game, Ctrl+V anywhere here
  const keys = c => '<span class="nbkeys">' + String(c).split('+').map(k => '<kbd>' + esc(k) + '</kbd>').join('<i>+</i>') + '</span>';
  function paste() {
    const box = $('#nbPaste'); if (!box) return; const P = PCL.Settings, st = P && P.state, one = !!(P && P.oneKey()), has = document.body.classList.contains('hasitem');
    const hk = one ? '<button type="button" class="nbhk" title="' + esc(_T('Изменить клавишу')) + '">' + keys(st.saved.hotkey) + '</button>' : '', key = [one, has, one && st.saved.hotkey, PCL.I18N && PCL.I18N.lang].join('|');
    if (box.dataset.k === key) return; box.dataset.k = key;
    box.innerHTML = has
      ? '<span class="nbnext"><small>' + esc(_T('Следующий предмет')) + '</small>' + (hk || keys('Ctrl+V')) + '</span>'
      : '<span class="nbsock">' + ico('gem') + '</span>' + (one
        ? '<h3>' + esc(_T('Наведите на предмет в игре и нажмите')) + '</h3>' + hk + '<p>' + esc(_T('Приложение само скопирует предмет и покажет план.')) + '</p>'
        : '<h3>' + esc(_T('Скопируйте предмет в игре и вставьте здесь')) + '</h3><span class="nbtwo">' + keys('Ctrl+C') + ico('chevron') + keys('Ctrl+V') + '</span><p>' + esc(_T('Ctrl+V работает в любом месте окна — искать поле не нужно.')) + '</p>') +
        (st && st.hotkey.status === 'conflict' ? '<p class="nbtaken">' + esc(st.hotkey.combo) + esc(_T(' занята другой программой.')) + ' <button type="button" class="nbset">' + esc(_T('Выбрать другую клавишу')) + '</button></p>' : '');
    box.querySelectorAll('.nbhk, .nbset').forEach(b => b.addEventListener('click', () => P.open()));
  }

  // ------------------------------------------------------------------ on / off
  function mount() {
    if (M.on || UI.compact) return; M.on = true; html.dataset.ui = 'new';
    const r = $('#nbRates') || el('div', 'nbrates hidden'); r.id = 'nbRates'; add(r, $('.topctl'), $('#priceChip'));
    const pad = $('#raw').parentNode, pb = el('div', 'nbpaste'); pb.id = 'nbPaste'; add(pb, pad, pad.firstChild);
    const tx = el('details', 'nbtext', '<summary></summary>'); tx.id = 'nbText'; add(tx, pad, $('#revline')); tx.firstChild.textContent = _T('Ввести текст вручную'); move($('#raw'), tx); move($('#update'), tx); // the text field is still there, just not the first thing to understand
    const body = new MutationObserver(paste); body.observe(document.body, { attributes: true, attributeFilter: ['class'] }); M.obs.push(body); paste();
    const rl = el('div', 'nbrailbox hidden'); rl.id = 'nbRail'; add(rl, $('#planCard'), $('#totals'));
    const more = el('section', 'card nbmore hidden', '<div class="nbtabs" id="nbTabs" role="tablist"></div><div class="nbpane" id="nbPane"></div>'); more.id = 'nbMore'; add(more, $('#results'), $('.morecards'));
    for (const g of GROUPS) for (const q of g.cards) { const c = $(q); if (c) { c.dataset.g = g.id; move(c, $('#nbPane')); } }
    const ti = el('div', 'nbtool'); ti.id = 'nbTool'; add(ti, $('.ws-head'), $('.ws-title')); const ab = el('p', 'nbabout'); ab.id = 'nbAbout'; add(ab, $('.ws-title'), $('#wsRev'));
    move($('#dataBadge'), $('#footer').parentNode); $('#footer').before($('#dataBadge')); $('#dataBadge').classList.add('nbdata');
    $$('.toolsnav .tnbtn').forEach(b => { b.dataset.tip = (b.querySelector('span:last-child') || {}).textContent || ''; });
    decorate($('#timeline'), rail); decorate($('#itemCard'), slots); decorate($('#wsTitle'), toolHead, { characterData: true, subtree: true });
    const vis = new MutationObserver(() => tabs()); $$('#nbPane > [data-g]').forEach(c => vis.observe(c, { attributes: true, attributeFilter: ['class'] })); M.obs.push(vis); // "nbon" itself settles after one pass
    tabs(); ticker(); if (!M.price && S.priceClient) { M.price = true; S.priceClient.onChange(() => { if (M.on) ticker(); }); }
  }
  function unmount() {
    html.dataset.ui = 'old'; if (!M.on) return; M.on = false; M.obs.forEach(o => o.disconnect()); M.obs = [];
    for (const [n, m] of M.moved.reverse()) { m.parentNode.insertBefore(n, m); m.remove(); delete n.dataset.g; n.classList.remove('nbon', 'nbdata'); if (n.tagName === 'DETAILS') n.open = false; }
    M.moved = []; M.added.forEach(n => n.remove()); M.added = []; M.sel = null; M.key = '';
    if (S.an) UI.render(); // the decorated blocks are drawn again without the additions
  }
  /** mode: 'new' (default) | 'old' */
  function apply(mode) { const on = mode !== 'old' && !UI.compact, st = document.getElementById('skinNew'); if (st) st.media = on ? 'all' : 'not all'; if (on) mount(); else unmount(); }
  document.addEventListener('pcl-hotkey', () => { if (M.on) paste(); });
  const relabel = () => { if (!M.on) return; paste(); $('#nbText > summary').textContent = _T('Ввести текст вручную'); tabs(); toolHead(); $$('.toolsnav .tnbtn').forEach(b => { b.dataset.tip = (b.querySelector('span:last-child') || {}).textContent || ''; }); };
  if (PCL.I18N && PCL.I18N.onChange) PCL.I18N.onChange(relabel); else { const l = $('#lang'); if (l) l.addEventListener('change', () => setTimeout(relabel, 0)); }
  PCL.Skin = { apply, reveal, pick: i => { if (M.on) pick(i); }, state: M };
})(typeof globalThis !== 'undefined' ? globalThis : this);
