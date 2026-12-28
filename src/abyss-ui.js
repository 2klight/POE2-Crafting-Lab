/* PoE2 Crafting Lab — the "Abyss mods" page (8.0.0): which bone fits, which Omens matter and what to take from the three options at the Well of Souls. Rows and values come from moddb.js, the verdicts from the plan's own rules. */
(function (root) {
  'use strict';
  if (typeof document === 'undefined') return;
  const PCL = root.PCL, DB = PCL.ModDB, UI = PCL.UI, Tools = PCL.Tools, Data = PCL.Data, Engine = PCL.Engine, Odds = PCL.Odds, Profit = PCL.Profit; if (!DB || !UI || !PCL.ModDBUI) return;
  const esc = UI.esc, { X, ico, icon, lines, nums, item, groupTabs, classChips, kindChips, inSight, sel } = PCL.ModDBUI.parts;
  const A = { cls: 'Boots', kind: {}, ilvl: '', bone: '', lord: '', auto: null, touched: false, el: null };
  const fits = c => DB.kinds(c).length > 0 && Data.bonesFor(c).length > 0;
  const SIDES = ['Prefix', 'Suffix'], name = id => (Data.omen(id) || Data.bone(id) || { name: id }).name;

  /** Everything the page shows for the chosen type, or for the player's own item when it is the chosen one. */
  function view() {
    const cls = fits(A.cls) ? A.cls : 'Boots', kinds = DB.kinds(cls), kind = kinds.find(k => k.id === A.kind[cls]) || kinds[0], it = item(), at = it && DB.place(it), an = UI.state.an;
    const ilvl = Number(A.ilvl) || null, mine = !!at && at.cls === cls && at.kind === kind.id && it.rarity !== 'Unique', bones = Data.bonesFor(cls, ilvl), ok = bones.filter(b => b.usable);
    const bone = ok.find(b => b.id === A.bone) || (ilvl && ilvl <= 64 && ok.find(b => b.grade === 'gnawed')) || ok.find(b => b.grade === 'preserved') || ok[0] || null, min = (bone && bone.minModLevel) || 0;
    const picks = new Map(), c = mine ? it.counts : null;
    if (mine && an && an.item && Engine.abyssPicks) for (const sd of SIDES) { const p = Engine.abyssPicks(an, { side: sd, minLevel: min }); if (p) p.sides.forEach(s => s.rows.forEach(r => picks.set(r.family, r))); }
    const hidden = mine ? it.mods.find(m => m.unrevealed) : null, free = sd => (c && c.maxPrefixes !== null ? (sd === 'Prefix' ? c.maxPrefixes - c.prefixes : c.maxSuffixes - c.suffixes) : null);
    const tiers = r => r.tiers.filter(t => (!ilvl || t.ilvl <= ilvl) && t.ilvl >= min), armour = /^(Body Armours|Helmets|Gloves|Boots)$/.test(cls);
    const rows = DB.rows(cls, kind.id).filter(r => (r.src === 'base' || r.src === 'abyss') && tiers(r).length && (!picks.size || picks.has(r.family))).map(r => {
      const p = picks.get(r.family), ts = tiers(r), good = Profit.goodTier(r.fam, ts, armour), rank = p ? (p.rank === 'filler' ? 'low' : p.rank) : r.mark === 'price' ? 'best' : r.mark === 'junk' ? 'skip' : 'low';
      return { r, rank, ts, good, need: !!(p && p.needed), plain: !(p && (p.conditional || p.offType)), score: p ? p.score : r.score };
    });
    return { cls, kinds, kind, it, at, mine, ilvl, bones, bone, min, rows, hidden, free, own: picks.size > 0, lords: [...new Set(rows.map(x => x.r.lord).filter(Boolean))].sort() };
  }

  const GROUP = {
    own: { best: () => X('Бери насамперед', 'Take first'), good: () => X('Теж добре', 'Good too'), low: () => X('Мало користі', 'Little use'), skip: () => X('Не бери', 'Skip') },
    any: { best: () => X('За це платять', 'Buyers pay for it'), good: () => '', low: () => X('Решта', 'The rest'), skip: () => X('Не бери', 'Skip') }
  };
  function chance(v, side, ranks) {
    const l = v.rows.filter(x => x.r.side === side), lim = new Map(l.filter(x => ranks.includes(x.rank) && (x.rank === 'best' || x.plain)).map(x => [x.r.family, x.good.tier])); if (!lim.size) return null;
    const p = Odds.reveal(l.map(x => x.r.fam), { itemClass: v.cls, minLevel: v.min, ilvl: v.ilvl || 100, hit: (f, t) => lim.has(f.id) && t.tier <= lim.get(f.id) }); return p && p.hi > 0 ? { one: p, two: Odds.any(p, 2) } : null;
  }
  const both = c => '<b>' + esc(Odds.text(c.one)) + '</b>' + esc(X(', з Echoes ', ', with Echoes ')) + '<b>' + esc(Odds.text(c.two).replace(/^≈\s*/, '')) + '</b>';

  /** The smallest values of a tier with their signs: "+47 / +13", "68%". */
  const least = (text, ranges) => { let i = 0; return (text.join(' ').match(/[+-]?#%?/g) || []).map(m => m.replace('#', () => { const g = (ranges || [])[i++]; return g ? g[0] : '#'; })).join(' / '); };
  function row(x, v) {
    const r = x.r, t = x.ts[0], last = x.ts[x.ts.length - 1], n = [];
    if (x.need) n.push('<em class="mine">' + esc(X('цього бракує плану', 'the plan needs it')) + '</em>');
    if (r.lord) n.push('<em class="lord">' + esc(r.lord) + '</em>'); else if (r.src === 'abyss') n.push('<em class="lord">' + esc(X('лише Abyss', 'Abyss only')) + '</em>');
    if ((x.rank === 'best' || x.rank === 'good') && x.good && x.good !== t) n.push(esc(X('годиться від ', 'fine from ') + least(r.text, x.good.ranges)));
    return '<li><button type="button" class="abrow r-' + x.rank + '" data-go="' + esc(v.cls + '¦' + v.kind.id + '¦' + r.key) + '"><span class="mdtext">' + lines(r.text, t.ranges) + (n.length ? '<small>' + n.join(' ') + '</small>' : '') + '</span><span class="mdt">' + (x.ts.length > 1 ? 'T' + t.tier + '–T' + last.tier : 'T' + t.tier) + '</span></button></li>';
  }
  function column(side, v) {
    const list = v.rows.filter(x => x.r.side === side && (!A.lord || x.r.lord === A.lord)).sort((a, b) => b.score - a.score), G = v.own ? GROUP.own : GROUP.any, free = v.mine ? v.free(side) : null, shut = v.mine && !v.hidden && v.it.rarity === 'Rare' && free === 0 && v.free(side === 'Prefix' ? 'Suffix' : 'Prefix') > 0;
    if (v.hidden && v.hidden.side && v.hidden.side !== side) return '';
    const note = v.hidden && v.hidden.side === side ? X('тут ваш нерозкритий мод', 'your unrevealed mod is here') : v.mine && free !== null ? (free > 0 ? X('вільно ', 'free: ') + free : X('заповнено', 'full')) : '';
    const c1 = A.lord ? null : chance(v, side, ['best', 'good']), c2 = v.own && c1 ? chance(v, side, ['best']) : null;
    const part = k => { const l = list.filter(x => x.rank === k); if (!l.length) return ''; const inner = '<ul class="abrows">' + l.map(x => row(x, v)).join('') + '</ul>', t = G[k]() || GROUP.own[k]();
      return k === 'best' || k === 'good' ? '<h5 class="mdsub g-' + k + '">' + esc(t) + '</h5>' + inner : '<details class="abmore g-' + k + '"' + (A.lord ? ' open' : '') + '><summary>' + esc(t) + ' <b>' + l.length + '</b></summary>' + inner + '</details>'; };
    return '<section class="mdcol ' + side + (shut ? ' shut' : '') + '" aria-label="' + side + '"><header><i class="sd"></i><h4>' + side + '</h4><span class="n">' + esc(note) + '</span></header>' +
      (shut ? '<p class="abshut">' + esc(X('Цей бік заповнений, тож кістка додасть мод на інший.', 'This side is full, so the bone adds its mod to the other one.')) + '</p>' : '') +
      (c1 ? '<p class="abodds">' + esc(v.own ? X('Серед трьох буде щось корисне: ', 'Something useful among the three: ') : X('Серед трьох буде мод, за який платять: ', 'A mod buyers pay for among the three: ')) + both(c1) + (c2 && c2.one.hi < c1.one.hi ? '<br><span>' + esc(X('Найкраще: ', 'The best one: ')) + both(c2) + '</span>' : '') + '</p>' : '') +
      (list.length ? ['best', 'good', 'low', 'skip'].map(part).join('') : '<p class="mdnone">' + esc(X('Модів немає.', 'No mods.')) + '</p>') + '</section>';
  }

  function bonesHTML(v) {
    const about = b => (b.maxItemLevel ? X('Лише до Item Level ', 'Only up to Item Level ') + b.maxItemLevel : b.minModLevel ? X('Без слабких тирів: мод від рівня ', 'No weak tiers: mod level from ') + b.minModLevel : X('Без обмежень, підходить завжди', 'No limits, always fits'));
    return '<section class="abbox"><h4>' + esc(X('Кістка', 'Bone')) + '</h4><div class="abbones" role="radiogroup" aria-label="' + esc(X('Кістка', 'Bone')) + '">' + v.bones.map(b => '<button type="button" role="radio" class="abbone' + (v.bone && b.id === v.bone.id ? ' on' : '') + '" aria-checked="' + !!(v.bone && b.id === v.bone.id) + '" data-bone="' + esc(b.id) + '"' + (b.usable ? '' : ' disabled') + '>' + icon(b.id) + '<span><b>' + esc(b.name) + '</b><small>' + esc(b.usable ? about(b) : X('Не для цього предмета: Item Level вище ', 'Not for this item: Item Level above ') + b.maxItemLevel) + '</small></span></button>').join('') + '</div></section>';
  }
  function omensHTML(v) {
    const rare = v.mine && v.it.rarity === 'Rare' && !v.hidden, fp = rare ? v.free('Prefix') : null, fs = rare ? v.free('Suffix') : null, row = (ids, text, state, on) => '<li class="' + (on ? 'on' : '') + '"><span class="icons">' + ids.map(icon).join('') + '</span><div><b>' + esc(ids.map(name).join(' / ')) + '</b>' + (state ? ' <em>' + esc(state) + '</em>' : '') + '<small>' + esc(text) + '</small></div></li>';
    const side = fp === null ? '' : fp > 0 && fs > 0 ? X('потрібен: вільні обидва боки', 'needed: both sides are open') : fp > 0 || fs > 0 ? X('не потрібен: вільний лише ', 'not needed: only ') + (fp > 0 ? 'Prefix' : 'Suffix') + X('', ' is open') : '', des = v.mine && v.it.mods.some(m => m.desecrated && !m.unrevealed);
    return '<section class="abbox"><h4>Omens</h4><ul class="abomens">' +
      row(['omen-sinistral-necromancy', 'omen-dextral-necromancy'], X('Вибирають бік: перший — Prefix, другий — Suffix.', 'Pick the side: the first a Prefix, the second a Suffix.'), side, fp > 0 && fs > 0) +
      row(['omen-abyssal-echoes'], X('Один раз міняє всі три варіанти, вибирати можна з обох наборів.', 'Rerolls all three options once; you can pick from both sets.')) +
      row(['omen-light'], X('Разом з Orb of Annulment знімає лише мод Abyss: потім можна взяти нову кістку.', 'With an Orb of Annulment it removes only the Abyss mod; then you can use a new bone.'), des ? X('ваш випадок', 'your case') : '', des) +
      (DB.LORD_ITEMS(v.cls) && v.lords.length ? row(v.lords.map(l => DB.LORD_OMEN[l]), X('Гарантують один мод свого лорда: ', 'Guarantee one mod of their lord: ') + v.lords.join(', ') + '.') : '') + '</ul></section>';
  }

  function draw(focus) {
    const el = A.el; if (!el || !el.querySelector('#abOut')) return; const v = view(), r = Tools.abyssFind({ itemClass: v.cls, baseType: v.kind.bases[0], itemLevel: v.ilvl, item: v.mine ? v.it : null });
    if (A.lord && !v.lords.includes(A.lord)) A.lord = '';
    el.querySelector('.mdgroups').innerHTML = groupTabs(v.cls, fits); el.querySelector('.mdclasses').innerHTML = classChips(v.cls, fits);
    const chip = l => '<button type="button" class="chip' + (A.lord === l ? ' on' : '') + '" data-lord="' + esc(l) + '" aria-pressed="' + (A.lord === l) + '">' + esc(l || X('Усі моди', 'All mods')) + ' <b>' + v.rows.filter(x => !l || x.r.lord === l).length + '</b></button>', cols = SIDES.map(s => column(s, v)).filter(Boolean);
    const out = el.querySelector('#abOut'); out.innerHTML = '<div class="mdhead"><h3>' + esc(DB.name(v.cls)) + '</h3>' + kindChips(v.kinds, v.kind) + (v.mine ? '<p class="mdbases">' + esc(X('Ваш предмет: ', 'Your item: ') + (v.it.name || v.it.baseType || '')) + '</p>' : '') + '</div>' +
      r.stateIssues.map(t => '<p class="mdwarn">' + esc(t) + '</p>').join('') +
      '<div class="abtop">' + bonesHTML(v) + omensHTML(v) + '</div>' +
      '<div class="abhead"><h4>' + esc(X('Що брати на Reveal', 'What to take at the Reveal')) + '</h4>' + (v.lords.length ? '<div class="chips" role="group" aria-label="' + esc(X('Лорд', 'Lord')) + '">' + ['', ...v.lords].map(chip).join('') + '</div>' : '') + '</div>' +
      (v.rows.length ? '<div class="mdcols' + (cols.length < 2 ? ' one' : '') + '">' + cols.join('') + '</div><p class="mdlegend"><span>' + esc(X('Шанс — оцінка: варіанти вважаємо рівноймовірними. Натисніть мод, щоб побачити всі його тири.', 'The chance is an estimate: every option is taken as equally likely. Press a mod to see all its tiers.')) + '</span></p>' : '<p class="mdnone">' + esc(X('Модів для цього предмета немає.', 'There are no mods for this item.')) + '</p>') +
      '<details class="stepmore abrules"><summary>' + esc(X('Правила Abyss', 'Abyss rules')) + '</summary><ul class="rules">' + [X('Кістка діє лише на Rare, не на Corrupted. На предметі може бути один мод Abyss.', 'A bone works only on a Rare item that is not Corrupted. An item can hold one Abyss mod.'),
        X('Кістка додає нерозкритий мод. Відкрити його можна у Well of Souls: на вибір три варіанти, беремо один.', 'The bone adds an unrevealed mod. The Well of Souls reveals it: three options, you take one.'),
        X('Якщо вільних місць немає, спершу зникає випадковий мод того ж боку.', 'With no open slot, a random mod of the same side is removed first.'),
        Data.forgeFor(v.cls).some(f => f.kind === 'forgemark') ? X('Друга кістка: поставте Forgemark на невдалий мод Abyss, і, поки є вільне місце, предмет приймає ще одну кістку. Перековка — у самому кінці.', 'A second bone: put a Forgemark on the bad Abyss mod, and while there is an open slot the item takes another bone. Reforge at the very end.') : '',
        DB.LORD_ITEMS(v.cls) ? '' : X('Моди Ulaman, Amanamu і Kurgal тут випадають самі: Omen лордів діють лише на зброю й прикраси.', 'Mods of Ulaman, Amanamu and Kurgal come by themselves here: the lord Omens work only on weapons and jewellery.'),
        name('omen-putrefaction') + X(' міняє всі моди на нерозкриті (до шести) і робить предмет Corrupted: далі його не покращити.', ' turns every mod into an unrevealed one (up to six) and Corrupts the item: nothing can improve it after that.')].filter(Boolean).map(t => '<li>' + esc(t) + '</li>').join('') + '</ul></details>';
    UI.wireIcons(out); el.querySelector('#abMine').classList.toggle('hidden', !v.at || !fits(v.at.cls) || (v.mine && String(A.ilvl) === String(v.it.itemLevel || ''))); inSight(el);
    if (focus) { const n = el.querySelector(focus); if (n) n.focus({ preventScroll: true }); }
  }
  function setItem() { const it = item(), at = it && DB.place(it); if (!at || !fits(at.cls)) return false; A.cls = at.cls; A.kind[at.cls] = at.kind; A.ilvl = it.itemLevel || ''; return true; }

  function render(el) {
    const rev = UI.state.rev ? UI.state.rev.id : null; if (rev && A.auto !== rev) { A.auto = rev; if (!A.touched) { A.bone = ''; setItem(); } }
    A.el = el;
    el.innerHTML = '<div class="mdb abx"><div class="mdtop"><div class="mdgroups" role="group" aria-label="' + esc(X('Тип предмета', 'Item type')) + '"></div><label class="mdil"><span>Item Level</span><input class="num" type="number" id="abIl" min="1" max="100" inputmode="numeric" placeholder="' + esc(X('усі', 'any')) + '" value="' + esc(A.ilvl) + '"></label><button type="button" class="btn mini" id="abMine">' + ico('gem') + '<span>' + esc(X('Мій предмет', 'My item')) + '</span></button></div>' +
      '<div class="mdclasses chips" role="group" aria-label="' + esc(X('Предмет', 'Item')) + '"></div><div id="abOut"></div></div>';
    draw();
    el.querySelector('#abIl').addEventListener('input', e => { A.ilvl = e.target.value; A.touched = true; draw(); });
    el.querySelector('#abMine').addEventListener('click', () => { A.touched = false; A.bone = A.lord = ''; if (setItem()) el.querySelector('#abIl').value = A.ilvl; draw(); });
    if (el._abx) return; el._abx = true; // one listener for everything inside the page
    el.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b || !el.contains(b)) return; const d = b.dataset;
      if (d.group) { const g = DB.GROUPS.find(x => x.id === d.group); if (!g.cls.includes(view().cls)) A.cls = g.cls.find(fits); A.touched = true; draw(sel('data-group', d.group)); }
      else if (d.cls) { A.cls = d.cls; A.touched = true; draw(sel('data-cls', d.cls)); }
      else if (d.kind) { A.kind[view().cls] = d.kind; A.touched = true; draw(sel('data-kind', d.kind)); }
      else if (d.bone) { A.bone = d.bone; draw(sel('data-bone', d.bone)); }
      else if (d.lord !== undefined) { A.lord = A.lord === d.lord ? '' : d.lord; draw(sel('data-lord', A.lord)); }
      else if (d.go) { const [cls, kind, key] = d.go.split('¦'); PCL.ModDBUI.show({ cls, kind, key, ilvl: A.ilvl }); }
    });
  }
  /** Open the page on an item type (from the assistant or a guide). */
  function show(o = {}) { if (o.cls && fits(o.cls)) { A.cls = o.cls; A.touched = true; if (o.ilvl !== undefined) A.ilvl = o.ilvl; } PCL.ToolsUI.open('abyss'); }
  PCL.AbyssUI = { render, show, state: A, view };
})(typeof globalThis !== 'undefined' ? globalThis : this);
