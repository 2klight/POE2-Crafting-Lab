/* PoE2 Crafting Lab — the "Mod database" page (8.0.0). Draws moddb.js: pick an item type or just type what you look for, open a row for tiers and ways to get it. */
(function (root) {
  'use strict';
  if (typeof document === 'undefined') return;
  const PCL = root.PCL, DB = PCL.ModDB, UI = PCL.UI, Tools = PCL.Tools, Data = PCL.Data; if (!DB || !UI) return;
  const esc = UI.esc, KEY = 'pcl-moddb', X = (uk, en) => (PCL.I18N && PCL.I18N.lang === 'uk' ? uk : en);
  const ico = id => '<svg class="ico" aria-hidden="true" focusable="false"><use href="#i-' + id + '"/></svg>';
  const icon = id => UI.iconHTML({ id, name: Tools.nameOf(id), icon: Tools.iconOf(id), type: Tools.typeOf(id), qty: 1 });
  const saved = (() => { try { return JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (e) { return {}; } })();
  const M = { cls: saved.cls || 'Boots', kind: saved.kind || {}, ilvl: '', q: '', src: '', paid: false, can: false, open: new Set(), auto: null, touched: false, more: false, el: null };
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify({ cls: M.cls, kind: M.kind })); } catch (e) { /* the choice lives in this window only */ } };
  const plural = (n, one, few, many) => { const a = n % 10, b = n % 100; return n + ' ' + (a === 1 && b !== 11 ? one : a >= 2 && a <= 4 && (b < 12 || b > 14) ? few : many); };
  const count = n => X(plural(n, 'мод', 'моди', 'модів'), n + (n === 1 ? ' mod' : ' mods'));
  const SRC = { base: () => X('Звичайні', 'Ordinary'), abyss: () => X('Лише Abyss', 'Abyss only'), essence: () => X('Лише Essence', 'Essence only'), blood: () => 'Bloodforged' };
  const HEAD = { abyss: () => X('Лише з Abyss: кістка і Well of Souls', 'Abyss only: a bone and the Well of Souls'), essence: () => X('Лише від Essence або Alloy', 'Only from an Essence or an Alloy'), blood: () => X('Bloodforged: лише верстак Varric із Bloodvial', "Bloodforged: only Varric's bench with a Bloodvial") };

  const rng = r => (r[0] === r[1] ? String(r[0]) : r[0] + '–' + r[1]);
  /** The mod with its numbers in bold, every line of a hybrid on its own line. */
  function lines(text, ranges) { let i = 0; return text.map(t => esc(t).replace(/([+-]?)#(%?)/g, (_, s, p) => { const r = ranges && ranges[i++]; return r ? '<b>' + s + rng(r) + p + '</b>' : s + '#' + p; })).join('<br>'); }
  const nums = rs => (rs || []).map(rng).join(' / ');

  // ------------------------------------------------------------------ choosing an item type: shared with the Abyss page
  const has = c => DB.kinds(c).length > 0;
  const groupTabs = (cls, fits = has) => { const g = DB.groupOf(cls); return DB.GROUPS.filter(x => x.cls.some(fits)).map(x => '<button type="button" class="' + (x === g ? 'on' : '') + '" data-group="' + x.id + '" aria-pressed="' + (x === g) + '">' + esc(X(x.uk, x.en)) + '</button>').join(''); };
  const classChips = (cls, fits = has) => { const l = ((DB.groupOf(cls) || {}).cls || []).filter(fits); return l.length > 1 ? l.map(c => '<button type="button" class="chip' + (c === cls ? ' on' : '') + '" data-cls="' + esc(c) + '" title="' + esc(c) + '" aria-pressed="' + (c === cls) + '">' + esc(DB.name(c)) + '</button>').join('') : ''; };
  const kindChips = (kinds, kind) => (kinds.length > 1 ? '<div class="chips mdkinds" role="group" aria-label="' + esc(X('Вид бази', 'Kind of base')) + '">' + kinds.map(k => '<button type="button" class="chip' + (k.id === kind.id ? ' on' : '') + '" data-kind="' + esc(k.id) + '" aria-pressed="' + (k.id === kind.id) + '">' + esc(k.label) + '</button>').join('') + '</div>' : '');
  /** On a narrow window the rows of buttons scroll sideways: the chosen one is always in sight. */
  const inSight = el => el.querySelectorAll('.mdgroups,.mdclasses,.mdkinds').forEach(x => { const on = x.querySelector('.on'); if (on && x.scrollWidth > x.clientWidth) x.scrollLeft = on.offsetLeft - x.offsetLeft - (x.clientWidth - on.offsetWidth) / 2; });
  const sel = (a, b) => '[' + a + '="' + String(b).replace(/["\\]/g, '\\$&') + '"]';

  // ------------------------------------------------------------------ what is shown now
  const item = () => (UI.state.rev ? UI.state.rev.item : null);
  function view() {
    const q = DB.parse(M.q), cls = q && q.cls && DB.kinds(q.cls).length ? q.cls : DB.kinds(M.cls).length ? M.cls : 'Boots', kinds = DB.kinds(cls), kind = kinds.find(k => k.id === M.kind[cls]) || kinds[0];
    const it = item(), at = it && DB.place(it), all = DB.rows(cls, kind.id), mine = !!at && at.cls === cls && at.kind === kind.id, on = mine ? DB.onItem(it, all) : null, ilvl = Number(M.ilvl) || null;
    return { q, cls, kinds, kind, it, at, all, mine, on, ilvl };
  }
  const blocked = (r, v) => !!(v.on && r.group && !v.on.own.has(r.key) && v.on.taken.has(r.group));
  const reach = (r, v) => r.src === 'essence' || DB.open(r, v.ilvl).length > 0;

  function row(r, v) {
    const b = DB.best(r, v.ilvl), ts = r.tiers, avail = DB.open(r, v.ilvl), off = !reach(r, v), own = v.on && v.on.own.get(r.key), hit = v.q && DB.tierOf(r, v.q.nums), block = blocked(r, v);
    const show = b || (ts.length ? ts[ts.length - 1] : null), notes = [];
    if (own) notes.push('<em class="mine">' + esc(X('на предметі', 'on your item') + (own.tier ? ': T' + own.tier : '')) + '</em>');
    if (block) notes.push('<em class="blk">' + esc(X('не випаде: такий тип мода вже є на предметі', 'cannot roll: your item already has a mod of this kind')) + '</em>');
    if (hit) notes.push('<em class="hit">' + esc(hit.n + X(' — це T', ' is T') + hit.tier) + '</em>');
    if (off) notes.push('<em class="blk">' + esc(X('з Item Level ', 'from Item Level ') + ts[ts.length - 1].ilvl) + '</em>');
    if (r.either) notes.push('<em>' + esc(X('стане і Prefix, і Suffix: де є місце', 'can be a Prefix or a Suffix: wherever there is room')) + '</em>');
    if (r.src === 'essence') notes.push(esc([...new Set(r.ess.map(e => e.name))].join(', ')));
    const tiers = ts.length > 1 ? 'T' + (avail[0] || ts[ts.length - 1]).tier + '–T' + ts[ts.length - 1].tier : r.lord || (ts.length ? 'T1' : ''), need = ts.length ? ts[0].ilvl : null, short = need && v.ilvl && need > v.ilvl;
    const es = r.ess[r.ess.length - 1], open = M.open.has(r.key);
    return '<details class="mdrow' + (r.mark ? ' w-' + r.mark : '') + (off || block ? ' off' : '') + (own ? ' own' : '') + '" data-key="' + esc(r.key) + '"' + (open ? ' open' : '') + '><summary><span class="mdtext">' + lines(r.text, show && show.ranges) + (notes.length ? '<small>' + notes.join(' ') + '</small>' : '') + '</span>' +
      '<span class="mdess"' + (es ? ' title="' + esc(r.ess.map(e => e.name).join(', ')) + '"' : '') + '>' + (es ? icon(es.id) : '') + '</span><span class="mdt">' + tiers + '</span><span class="mdlv' + (short ? ' short' : '') + '"' + (short ? ' title="' + esc(X('T1 недоступний на цьому Item Level', 'T1 is out of reach at this Item Level')) + '"' : '') + '>' + (need || '') + '</span></summary><div class="mdbody">' + (open ? body(r, v) : '') + '</div></details>';
  }

  /** Tiers, ways to get the mod, where else it can be. Built when the row is opened. */
  function body(r, v) {
    const own = v.on && v.on.own.get(r.key), last = v.on && !own && !blocked(r, v), c = DB.card(r, { ilvl: v.ilvl, taken: last ? v.on.taken : null }); // a mod that is already there cannot be added: the chance is that of a clean item
    const table = r.tiers.length ? '<table class="mdtiers"><thead><tr><th>' + esc(X('Тир', 'Tier')) + '</th><th>' + esc(X('Значення', 'Value')) + '</th><th>Item Level</th><th>' + esc(X('Назва в грі', 'Name in game')) + '</th></tr></thead><tbody>' + r.tiers.map(t => '<tr class="' + (v.ilvl && t.ilvl > v.ilvl ? 'off' : '') + (own && own.tier === t.tier ? ' own' : '') + '"><td>T' + t.tier + '</td><td>' + (nums(t.ranges) ? '<b>' + esc(nums(t.ranges)) + '</b>' : '—') + (t.was ? ' <small>' + esc(X('до 1.0.1: ', 'before 1.0.1: ') + nums(t.was)) + '</small>' : '') + '</td><td>' + t.ilvl + '</td><td>' + esc(t.name || '—') + '</td></tr>').join('') + '</tbody></table>' : '';
    const way = h => '<div class="mdway"><div class="mdwh"><b>' + esc(h.title) + '</b><span class="icons">' + h.comps.map(icon).join('') + '</span></div><p>' + esc(h.text) + '</p>' +
      (h.odds && h.odds.length ? '<p class="mdodds"><span>' + esc(last ? X('Шанс на вашому предметі, що один доданий ', 'Chance on your item that one added ') + r.side + X(' буде цим модом:', ' is this mod:') : X('Шанс, що один доданий ', 'Chance that one added ') + r.side + X(' буде цим модом:', ' is this mod:')) + '</span>' + h.odds.map(o => '<span class="od">' + esc(o.n) + ' <b>' + esc(o.text || X('не дає', 'never')) + '</b></span>').join('') + '</p>' : '') +
      (h.list ? '<ul class="mdel">' + h.list.map(e => '<li>' + icon(e.id) + '<span>' + esc(e.name) + (e.value ? '<small>' + esc(e.value) + '</small>' : '') + '</span><em>' + esc(e.on) + '</em></li>').join('') + '</ul>' : '') + '</div>';
    const ways = c.how.map(way).join('');
    return table + (ways ? '<div class="mdways"><h5>' + esc(X('Як отримати', 'How to get it')) + '</h5>' + ways + '</div>' : '') +
      (c.catalysts.length ? '<p class="mdline"><b>' + esc(X('Каталіст, що його підсилює: ', 'Catalyst that boosts it: ')) + '</b>' + esc(c.catalysts.join(', ')) + '</p>' : '') +
      (c.excludes.length ? '<p class="mdline"><b>' + esc(X('Не буває разом із: ', 'Never together with: ')) + '</b>' + esc(c.excludes.slice(0, 5).join('; ')) + '</p>' : '') +
      (c.others.length ? '<div class="mdline"><b>' + esc(X('Є ще на: ', 'Also on: ')) + '</b><span class="chips">' + c.others.map(goChip).join('') + '</span></div>' : '');
  }
  const goChip = o => '<button type="button" class="chip" data-go="' + esc(o.cls + '¦' + o.kind + '¦' + o.key) + '">' + esc(DB.name(o.cls)) + (o.best && o.best.ranges && o.best.ranges.length ? ' <b>' + esc(nums(o.best.ranges)) + '</b>' : '') + '</button>';

  function column(side, list, v) {
    const l = list.filter(r => r.side === side), c = v.mine && v.it.counts, max = c ? (side === 'Prefix' ? c.maxPrefixes : c.maxSuffixes) : null, has = c ? (side === 'Prefix' ? c.prefixes : c.suffixes) : null;
    const block = src => { const x = l.filter(r => r.src === src); return x.length ? (src !== 'base' ? '<h5 class="mdsub">' + esc(HEAD[src]()) + '</h5>' : '') + x.map(r => row(r, v)).join('') : ''; };
    return '<section class="mdcol ' + side + '" aria-label="' + side + '"><header><i class="sd"></i><h4>' + side + '</h4><span class="n">' + esc(count(l.length)) + (max ? ' · ' + esc(X('на предметі ', 'your item ') + has + '/' + max) : '') + '</span><span class="hd t">' + esc(X('Тири', 'Tiers')) + '</span><span class="hd l">' + esc(X('T1 з iLvl', 'T1 at iLvl')) + '</span></header>' +
      (l.length ? ['base', 'essence', 'abyss', 'blood'].map(block).join('') : '<p class="mdnone">' + esc(X('Нічого не підходить.', 'Nothing fits.')) + '</p>') + '</section>';
  }

  function elsewhere(v) {
    if (!v.q || !v.q.need.length) return ''; const l = DB.elsewhere(v.q, v.cls); if (!l.length) return '';
    const n = M.more ? l.length : 8;
    return '<section class="mdelse"><h4>' + esc(X('Те саме на інших предметах', 'The same search on other items')) + '</h4><ul>' + l.slice(0, n).map(e => '<li><span class="mdtext"><i class="sd ' + e.side + '" title="' + e.side + '"></i>' + esc(DB.plain(e.text.join(' / '))) + (e.on.every(o => o.src !== 'base') ? '<small>' + esc(SRC[e.on[0].src]()) + '</small>' : '') + '</span><span class="chips">' + e.on.map(goChip).join('') + '</span></li>').join('') + '</ul>' + (l.length > n ? '<button type="button" class="btn mini" data-more="1">' + esc(X('Показати ще ', 'Show ') + (l.length - n) + X('', ' more')) + '</button>' : '') + '</section>';
  }

  function results(v) {
    const fit = v.all.filter(r => DB.match(r, v.q)), n = s => fit.filter(r => r.src === s).length, judged = v.all.some(r => r.mark);
    let list = fit.filter(r => (!M.src || r.src === M.src) && (!M.paid || !judged || r.mark === 'price') && (!M.can || !v.mine || (reach(r, v) && !blocked(r, v) && !v.on.own.has(r.key))));
    const chip = (id, t, k) => '<button type="button" class="chip' + (M.src === id ? ' on' : '') + '" data-src="' + id + '" aria-pressed="' + (M.src === id) + '"' + (k || !id ? '' : ' disabled') + '>' + esc(t) + ' <b>' + k + '</b></button>';
    const c = v.mine ? v.it.counts : null, fp = c && c.maxPrefixes !== null ? c.maxPrefixes - c.prefixes : null, fs = c && c.maxSuffixes !== null ? c.maxSuffixes - c.suffixes : null, bases = v.kind.bases;
    const other = !fit.length && v.q ? v.kinds.filter(k => k.id !== v.kind.id && DB.rows(v.cls, k.id).some(r => DB.match(r, v.q))) : [];
    return '<div class="mdhead"><h3>' + esc(DB.name(v.cls)) + '</h3>' + kindChips(v.kinds, v.kind) +
      (bases.length && bases.length <= 12 && !/^(Jewels|Tablet|Relics|Waystones)$/.test(v.cls) ? '<p class="mdbases">' + esc(X('Бази: ', 'Bases: ') + bases.join(', ')) + '</p>' : '') + '</div>' +
      (!fit.length ? '' : '<div class="mdbar"><div class="chips" role="group" aria-label="' + esc(X('Звідки мод', 'Where the mod comes from')) + '">' + chip('', X('Усі', 'All'), fit.length) + ['base', 'essence', 'abyss', 'blood'].filter(s => v.all.some(r => r.src === s)).map(s => chip(s, SRC[s](), n(s))).join('') + '</div>' +
      (judged ? '<label class="setcheck inl"><input type="checkbox" data-flag="paid"' + (M.paid ? ' checked' : '') + '> ' + esc(X('лише те, за що платять', 'only what buyers pay for')) + '</label>' : '') +
      '</div>' + (v.mine ? '<div class="mdbar mdyou"><b>' + esc(v.it.name || v.it.baseType || '') + '</b><span>' + esc(fp !== null ? X('вільно ', 'free: ') + fp + ' Prefix, ' + fs + ' Suffix' : '') + '</span><label class="setcheck inl"><input type="checkbox" data-flag="can"' + (M.can ? ' checked' : '') + '> ' + esc(X('лише те, що ще може на нього випасти', 'only what it can still get')) + '</label></div>' : '') +
      '<p class="mdlegend">' + (judged ? '<span><i class="w price"></i>' + esc(X('за мод платять', 'buyers pay for it')) + '</span><span><i class="w junk"></i>' + esc(X('сміття', 'junk')) + '</span>' : '') + (v.all.some(r => r.src === 'base' && r.ess.length) ? '<span class="mdcr">' + icon(v.all.find(r => r.src === 'base' && r.ess.length).ess[0].id) + esc(X('цей мод дає Essence', 'an Essence gives this mod')) + '</span>' : '') +
      '<span>' + esc(X('Число праворуч — Item Level, потрібний для T1. Натисніть рядок, щоб побачити тири й способи.', 'The number on the right is the Item Level T1 needs. Press a row to see tiers and ways to get it.')) + '</span></p>') +
      (v.q && v.q.unknown.length ? '<p class="mdwarn">' + esc(X('Не знаю слова: ', 'Unknown word: ') + v.q.unknown.join(', ') + X('. Назвіть мод інакше або англійською, як у грі.', '. Name the mod another way, as the game does.')) + '</p>' : '') +
      (fit.length ? '<div class="mdcols">' + column('Prefix', list, v) + column('Suffix', list, v) + '</div>'
        : '<div class="mdempty"><p>' + esc(X('На цих базах такого мода немає.', 'These bases have no such mod.')) + '</p>' + (other.length ? '<p>' + esc(X('Він є тут: ', 'It is here: ')) + '</p><div class="chips">' + other.map(k => '<button type="button" class="chip" data-kind="' + esc(k.id) + '">' + esc(DB.name(v.cls) + ' · ' + k.label) + '</button>').join('') + '</div>' : '') + '</div>') +
      elsewhere(v);
  }

  // ------------------------------------------------------------------ drawing: the search field stays, the rest is redrawn
  function draw(focus) {
    const el = M.el; if (!el || !el.querySelector('#mdOut')) return; const v = view();
    el.querySelector('.mdgroups').innerHTML = groupTabs(v.cls); el.querySelector('.mdclasses').innerHTML = classChips(v.cls);
    const out = el.querySelector('#mdOut'); out.innerHTML = results(v); UI.wireIcons(out);
    const mine = el.querySelector('#mdMine'); mine.classList.toggle('hidden', !v.at || (v.mine && String(M.ilvl) === String(v.it.itemLevel || '') && !M.q));
    inSight(el);
    if (focus) { const n = el.querySelector(focus); if (n) n.focus({ preventScroll: true }); }
  }
  function setItem() { const it = item(), at = it && DB.place(it); if (!at) return false; M.cls = at.cls; M.kind[at.cls] = at.kind; M.ilvl = it.itemLevel || ''; return true; }

  /** The first search looks through every item type: the lists are built in idle moments, one type at a time, so that it does not stutter. */
  let warm = null;
  function warmUp() {
    if (warm) return; warm = DB.GROUPS.flatMap(g => g.cls); const idle = root.requestIdleCallback ? f => root.requestIdleCallback(f, { timeout: 2000 }) : f => setTimeout(f, 60);
    const next = () => { const c = warm.shift(); if (!c) return; DB.kinds(c).forEach(k => DB.rows(c, k.id)); idle(next); }; idle(next);
  }
  function render(el) {
    warmUp();
    const S = UI.state, rev = S.rev ? S.rev.id : null; if (rev && M.auto !== rev) { M.auto = rev; if (!M.touched) { setItem(); M.open.clear(); } }
    M.el = el;
    el.innerHTML = '<div class="mdb"><div class="mdtop"><label class="mdsearch">' + ico('search') + '<span class="sr">' + esc(X('Пошук мода', 'Search a mod')) + '</span><input type="search" id="mdQ" autocomplete="off" spellcheck="false" placeholder="' + esc(X('Знайти мод: швидкість, опір вогню, життя 125, рівень вмінь…', 'Find a mod: movement speed, fire res, life 125, skill level…')) + '" value="' + esc(M.q) + '"></label>' +
      '<label class="mdil"><span>Item Level</span><input class="num" type="number" id="mdIl" min="1" max="100" inputmode="numeric" placeholder="' + esc(X('усі', 'any')) + '" value="' + esc(M.ilvl) + '"></label><button type="button" class="btn mini" id="mdMine">' + ico('gem') + '<span>' + esc(X('Мій предмет', 'My item')) + '</span></button></div>' +
      '<div class="mdgroups" role="group" aria-label="' + esc(X('Тип предмета', 'Item type')) + '"></div><div class="mdclasses chips" role="group" aria-label="' + esc(X('Предмет', 'Item')) + '"></div><div id="mdOut"></div></div>';
    draw();
    const q = el.querySelector('#mdQ'); let t = null;
    q.addEventListener('input', () => { M.q = q.value; M.more = false; clearTimeout(t); t = setTimeout(() => { M.open.clear(); draw(); }, 140); });
    q.addEventListener('keydown', e => { if (e.key === 'Escape' && q.value) { e.preventDefault(); e.stopPropagation(); q.value = M.q = ''; draw(); } });
    el.querySelector('#mdIl').addEventListener('input', e => { M.ilvl = e.target.value; M.touched = true; draw(); });
    el.querySelector('#mdMine').addEventListener('click', () => { M.touched = false; M.q = q.value = ''; M.src = ''; M.open.clear(); if (setItem()) el.querySelector('#mdIl').value = M.ilvl; save(); draw(); });
    if (el._mdb) return; el._mdb = true; // the page element lives as long as the window: one listener for everything inside it
    const clear = () => { const f = el.querySelector('#mdQ'); if (f) f.value = ''; M.q = ''; };
    el.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b || !el.contains(b)) return; const d = b.dataset;
      if (d.group) { const g = DB.GROUPS.find(x => x.id === d.group); if (!g.cls.includes(view().cls)) { const p = DB.parse(M.q); if (p && p.cls) clear(); M.cls = g.cls.find(c => DB.kinds(c).length); M.open.clear(); } M.touched = true; save(); draw(sel('data-group', d.group)); }
      else if (d.cls) { const p = DB.parse(M.q); if (p && p.cls) clear(); M.cls = d.cls; M.touched = true; M.open.clear(); save(); draw(sel('data-cls', d.cls)); }
      else if (d.kind) { M.kind[view().cls] = d.kind; M.touched = true; M.open.clear(); save(); draw('.mdkinds ' + sel('data-kind', d.kind)); }
      else if (d.src !== undefined) { M.src = M.src === d.src ? '' : d.src; draw(sel('data-src', d.src)); }
      else if (d.more) { M.more = true; draw(); }
      else if (d.go) { const [cls, kind, key] = d.go.split('¦'); show({ cls, kind, key }); }
    });
    el.addEventListener('change', e => { const f = e.target.dataset && e.target.dataset.flag; if (f) { M[f] = e.target.checked; draw(sel('data-flag', f)); } });
    el.addEventListener('toggle', e => { const d = e.target; if (!d.classList || !d.classList.contains('mdrow')) return; const k = d.dataset.key;
      if (!d.open) { M.open.delete(k); return; } M.open.add(k); const x = d.querySelector('.mdbody'); if (x && !x.firstChild) { const v = view(), r = v.all.find(y => y.key === k); if (r) { x.innerHTML = body(r, v); UI.wireIcons(x); } } }, true);
  }
  /** Open the page on a type, a search or one mod: from a guide, the assistant, the item card or another row. o: { cls, kind, key, q, ilvl } */
  function show(o = {}) {
    M.touched = true; M.src = ''; M.paid = M.can = false; M.more = false; M.open.clear(); M.q = o.q || ''; const it = o.item || (o.base ? { baseType: o.base, itemLevel: o.ilvl } : null), at = it ? DB.place(it) : null;
    if (at) { M.cls = at.cls; M.kind[at.cls] = at.kind; M.ilvl = it.itemLevel || ''; } else { if (o.cls && DB.kinds(o.cls).length) M.cls = o.cls; if (o.kind) M.kind[M.cls] = o.kind; if (o.ilvl !== undefined) M.ilvl = o.ilvl; }
    let key = o.key; if (at && o.mod) { const l = DB.rows(at.cls, at.kind), on = DB.onItem({ mods: [o.mod] }, l).own; key = [...on.keys()][0]; } if (key) M.open.add(key); save();
    PCL.ToolsUI.open('explorer');
    const r = key && M.el.querySelector('.mdrow' + sel('data-key', key)); if (r) { r.scrollIntoView({ block: 'center' }); const s = r.querySelector('summary'); if (s) s.focus({ preventScroll: true }); }
  }
  PCL.ModDBUI = { render, show, state: M, parts: { X, ico, icon, lines, nums, rng, item, groupTabs, classChips, kindChips, inSight, sel } };
})(typeof globalThis !== 'undefined' ? globalThis : this);
