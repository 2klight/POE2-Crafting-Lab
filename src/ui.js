/* PoE2 Crafting Lab — UI layer.
 * One ingest path: every paste/Update → new revision in the Store → one analysis run → every panel re-rendered
 * from that revision. Panels never keep their own copy of the item. Async work (calculator / simulator) is
 * tagged with the revision id and discarded if the revision changed meanwhile.
 */
(function (root) {
  'use strict';
  const _T = s => (globalThis.PCL && globalThis.PCL.I18N ? globalThis.PCL.I18N.T(s) : s);
  if (typeof document === 'undefined') return;
  const { Data, Parser, State, Emulator, Calc, Engine, Advisor, Quality, Omens, Tools } = root.PCL;
  const $ = s => document.querySelector(s);
  const esc = s => String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const SIDE_FROM = { derived: 'сторону видно по свободным местам', detected: 'сторона определена по тексту', unknown: 'сторона неизвестна' };
  /** "+125(120-134) to maximum Life" from the advanced copy: the roll stays easy to read, its range goes small, a range of one number goes away (8.0.0). */
  const rollHTML = t => esc(t).replace(/\((-?[\d.]+)[-–](-?[\d.]+)\)/g, (m, a, b) => a === b ? '' : '<small class="rr">(' + a + '–' + b + ')</small>');
  const PRICE_KEY = 'poe2-crafting-lab-prices-v1';
  const L = c => Data.CATEGORY_LABELS[c] || c || '—';

  const EXAMPLES = {
    'boots-magic': ['Magic Boots · Cheetah\'s … of the Ice (iLvl 81)', "Item Class: Boots\nRarity: Magic\nCheetah's Faithful Leggings of the Ice\n\nArmour: 134\nEnergy Shield: 37\n\nItem Level: 81\n\n{ Prefix Modifier \"Cheetah's\" (Tier: 2) — Speed }\n30% increased Movement Speed\n\n{ Suffix Modifier \"of the Ice\" (Tier: 2) — Elemental, Cold, Resistance }\n+37(36-40)% to Cold Resistance"],
    'boots-after-essence': [_T('→ после Essence (Rare 3/6)'), "Item Class: Boots\nRarity: Rare\nKraken Track\nFaithful Leggings\n--------\nItem Level: 81\n--------\n{ Prefix Modifier \"Cheetah's\" (Tier: 2) — Speed }\n30% increased Movement Speed\n{ Suffix Modifier \"of the Ice\" (Tier: 2) — Elemental, Cold, Resistance }\n+37(36-40)% to Cold Resistance\n{ Suffix Modifier \"of the Volcano\" (Tier: 3) — Elemental, Fire, Resistance }\n+33(31-35)% to Fire Resistance"],
    'boots-unrevealed': [_T('→ после Rib (Unrevealed Desecrated)'), "Item Class: Boots\nRarity: Rare\nKraken Track\nFaithful Leggings\n--------\nItem Level: 81\n--------\n{ Prefix Modifier \"Cheetah's\" (Tier: 2) — Speed }\n30% increased Movement Speed\n{ Suffix Modifier \"of the Ice\" (Tier: 2) — Elemental, Cold, Resistance }\n+37(36-40)% to Cold Resistance\n{ Suffix Modifier \"of the Volcano\" (Tier: 3) — Elemental, Fire, Resistance }\n+33(31-35)% to Fire Resistance\nUnrevealed Desecrated Suffix (desecrated)"],
    'boots-normal': ['Normal Boots · Faithful Leggings (iLvl 81)', "Item Class: Boots\nRarity: Normal\nFaithful Leggings\n--------\nArmour: 134\nEnergy Shield: 37\n--------\nItem Level: 81"],
    'boots-rare-bad': [_T('Rare Boots 6/6 с мусорными модами'), "Item Class: Boots\nRarity: Rare\nGrim Stride\nFaithful Leggings\n--------\nItem Level: 81\n--------\n{ Prefix Modifier \"Cheetah's\" (Tier: 2) — Speed }\n30% increased Movement Speed\n{ Prefix Modifier \"Virile\" (Tier: 2) — Life }\n+125 to maximum Life\n{ Prefix Modifier \"Gentian\" (Tier: 2) — Mana }\n+95 to maximum Mana\n{ Suffix Modifier \"of the Ice\" (Tier: 2) — Elemental, Cold, Resistance }\n+38(36-40)% to Cold Resistance\n{ Suffix Modifier \"of Magma\" (Tier: 2) — Elemental, Fire, Resistance }\n+39(36-40)% to Fire Resistance\n{ Suffix Modifier \"of the Bear\" (Tier: 6) — Attribute }\n+14(13-16) to Strength"],
    'boots-corrupted': ['Corrupted Rare Boots', "Item Class: Boots\nRarity: Rare\nDusk Road\nFaithful Leggings\n--------\nItem Level: 81\n--------\n30% increased Movement Speed\n+37% to Cold Resistance\n--------\nCorrupted"]
  };

  // The overlay window (?view=compact) reads the main window's history but never writes it: two pages saving the same
  // localStorage key would overwrite each other's revisions.
  const isCompactView = (() => { try { return new URLSearchParams(location.search).get('view') === 'compact'; } catch (e) { return false; } })();
  const store = isCompactView && typeof localStorage !== 'undefined'
    ? State.createStore({ storage: { getItem: k => localStorage.getItem(k), setItem: () => {}, removeItem: () => {} } })
    : State.createStore();
  const PREF_KEY = 'poe2-crafting-lab-prefs-v4';
  const loadPrefs = () => { try { return JSON.parse(localStorage.getItem(PREF_KEY) || '{}'); } catch (e) { return {}; } };
  const S = Object.assign({ ownPrice: {}, tradeCustom: {}, rev: null, an: null, strategy: null, labels: {}, diff: null, session: null, emuLog: [], worker: null, job: 0, recheck: false, compareSel: [], purpose: 'unknown', build: 'auto', stopGoals: false, autoTrade: (() => { try { return JSON.parse(localStorage.getItem('pcl-settings-v1') || '{}').tradeAuto === true; } catch (e) { return false; } })(), swapAsked: null, itemValue: {}, market: {}, swapView: null, swapRun: null, optMode: 'auto', mvNum: {}, itemChaos: {}, mvAuto: 0, route: null, confirmed: {}, transition: null, hooks: [] }, (() => { const p = loadPrefs(); return { purpose: p.purpose || 'unknown', build: p.build || 'auto', stopGoals: !!p.stopGoals, optMode: p.optV === 6 && p.optMode ? p.optMode : 'auto' }; })());
  // 5.6.2: the plan fills every slot by default (as before 5.6.1); "stop at the build goals" is an option
  Object.defineProperty(S, 'fillAll', { get: () => !S.stopGoals, enumerable: true });
  const savePrefs = () => { try { localStorage.setItem(PREF_KEY, JSON.stringify({ purpose: S.purpose, build: S.build, stopGoals: S.stopGoals, optMode: S.optMode, optV: 6 })); } catch (e) { /* ignore */ } };
  const modKey = m => (m.side || '?') + ':' + (m.family || m.text);

  // ------------------------------------------------------------------ small helpers
  function toast(t) { const el = $('#toast'); el.textContent = t; el.classList.add('show'); clearTimeout(toast._t); toast._t = setTimeout(() => el.classList.remove('show'), 2600); }
  const abbrev = name => String(name || '?').replace(/^(Omen of( the)?|Orb of|Greater Essence of( the)?|Essence of( the)?)\s+/i, '').split(/\s+/).map(w => w[0]).join('').slice(0, 3).toUpperCase();
  function iconHTML(c, cls = '') {
    const img = c.icon ? '<img src="' + esc(Data.iconSrc(c.icon)) + '" alt="' + esc(c.name) + '" decoding="async">' : '';
    const wos = c.type === 'place' ? ' wos' : '';
    return '<span class="icon' + wos + ' ' + cls + '" title="' + esc(c.name) + '"><span class="fallback">' + esc(c.type === 'place' ? (c.id === 'conquerors_reforging_bench' ? 'BENCH' : 'WELL') : abbrev(c.name)) + '</span>' + img + (c.qty > 1 ? '<span class="qty">' + c.qty + '×</span>' : '') + '</span>';
  }
  function wireIcons(scope) {
    scope.querySelectorAll('.icon img').forEach(img => {
      const ok = () => img.parentElement && img.parentElement.classList.add('loaded');
      if (img.complete && img.naturalWidth > 0) ok();
      else if (img.complete && img.getAttribute('src')) img.remove();
      else { img.addEventListener('load', ok, { once: true }); img.addEventListener('error', () => img.remove(), { once: true }); }
    });
  }
  const conf = c => '<span class="conf ' + esc(c) + '">' + esc(c) + '</span>';
  const manualPrices = () => { try { return JSON.parse(localStorage.getItem(PRICE_KEY) || '{}'); } catch (e) { return {}; } };
  /** Unit prices in Chaos by resource id: market (selected league) for every known resource; the user's own prices win. */
  const prices = () => {
    const out = {}; const book = S.priceClient ? S.priceClient.book() : null;
    if (book && book.sets.length) for (const list of [Data.CURRENCIES, Data.OMENS, Data.ABYSS_OMENS, Data.ESSENCES, Data.BONES, Data.FORGE_MATERIALS, PCL.Knowledge.CATALYSTS]) for (const r of list || []) {
      const u = Prices.unitPrice(book, { id: r.id, name: r.name, type: 'currency', qty: 1 }, null); if (u && u.chaos !== null) out[r.id] = Prices.round(u.chaos, 4);
    }
    return Object.assign(out, manualPrices());
  };
  const savePrices = p => { try { localStorage.setItem(PRICE_KEY, JSON.stringify(p)); } catch (e) { /* ignore */ } };
  const itemName = id => { const r = Data.currency(id) || Data.omen(id) || Data.essence(id) || Data.bone(id); return r ? r.name : id; };

  // ------------------------------------------------------------------ INGEST: the only way the current item changes
  function ingest(text, origin) {
    const raw = String(text || '').trim();
    if (!raw) { toast(_T('Вставьте текст предмета')); return { status: 'empty' }; }
    const runId = store.beginRun();
    const prevRev = store.current(), prevAn = S.an;
    const res = store.commit(raw);
    if (res.status === 'rejected') {
      // Parse error: keep the previous revision current, show the problem, record it in history.
      S.diff = { rejected: true, errors: res.errors };
      renderBanner(); renderHistory();
      toast(_T('Вставка не принята: ошибка разбора'));
      return res;
    }
    if (res.status === 'unchanged-model') {
      S.diff = { unchangedModel: true, unparsed: res.unparsed, warnings: res.candidate.warnings };
      analyze(res.revision, runId, true);
      toast(_T('Текст изменился, но предмет распознан тем же — проверьте предупреждение'));
      return res;
    }
    if (res.status === 'duplicate') {
      // Explicit re-check: re-run the analysis on the same revision, never show a fake change.
      S.diff = { duplicate: true };
      analyze(res.revision, runId, true);
      toast(origin === 'button' ? _T('Повторная проверка: предмет не изменился') : _T('Тот же предмет — изменений нет'));
      return res;
    }
    const rev = res.revision;
    S.transition = prevAn && prevRev && prevRev.item ? { prevAn, prevKey: prevAn.recommended, fromRev: prevRev.id, fromSeq: prevRev.seq, toRev: rev.id, status: res.status } : null;
    if (res.status === 'new' && prevRev && prevRev.item) {
      const prevPlan = prevAn && prevAn.strategies ? prevAn.strategies[prevAn.recommended] : null;
      S.diff = Advisor.diff(prevRev.item, prevPlan, rev.item);
      if (S.diff && S.diff.expectation) store.setActual(rev.id, { verdict: S.diff.expectation.verdict, step: S.diff.expectation.components.join(' + ') || S.diff.expectation.step, added: S.diff.added, removed: S.diff.removed });
    } else {
      S.diff = res.status === 'new-item' && prevRev ? { newItem: true } : null;
      S.labels = {}; S.strategy = null; S.route = null; S.confirmed = {};
    }
    trackCraft(res.status, prevRev, prevAn, rev);
    { const was = prevRev && prevRev.item && prevRev.lineage === rev.lineage && S.ownPrice[prevRev.item.fingerprint]; if (was && S.itemChaos[rev.item.fingerprint] === undefined) setOwnPrice(rev.item.fingerprint, Object.assign({}, was, { from: true })); }
    S.session = Emulator.createSession(rev.item); S.emuLog = [];
    cancelJob();
    analyze(rev, runId, false);
    shareItem(raw, origin);
    return res;
  }
  /** Craft journal (6.0.0): an executed plan step adds its market cost and its hit / miss to the journal by itself. */
  function trackCraft(status, prevRev, prevAn, rev) {
    if (isCompactView || status !== 'new' || !prevRev || !prevAn || !S.diff || !S.diff.expectation) return;
    const v = S.diff.expectation.verdict, own = v !== 'as_planned' && v !== 'off_target'; // own = the player did something else: a step with an unknown cost
    if (own && !(S.diff.added || []).length && !(S.diff.removed || []).length && !S.diff.rarityChange) return;
    const plan = prevAn.strategies && prevAn.strategies[prevAn.recommended];
    const st = plan && plan.steps.find(x => !x.optional); if (!st) return;
    const LG = PCL.Profit.Ledger, d = LG.load(localStorage);
    const c = Prices.stepCost(st, S.priceClient.book(), manualPrices());
    LG.record(d, { id: rev.lineage, name: rev.item.name || rev.item.baseType, base: rev.item.baseType, cls: rev.item.itemClass, at: Date.now(), kind: own ? 'own' : st.kind, cost: own ? null : c.cost, random: !own && !!st.random, hit: v === 'as_planned' });
    LG.save(localStorage, d);
  }
  // ------------------------------------------------------------------ MINI OVERLAY (5.8.0, opt-in in Settings)
  // The main window tells the overlay about every new item (same origin, same browser profile: BroadcastChannel); the
  // launcher shows the overlay on top of the game without taking the keyboard. A hotkey item reaches both pages anyway.
  const chan = (() => { try { return typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('pcl-items') : null; } catch (e) { return null; } })();
  const overlayOn = () => !!(PCL.Settings && PCL.Settings.state && PCL.Settings.state.saved && PCL.Settings.state.saved.overlay);
  function shareItem(raw, origin) {
    if (S.compact || origin === 'sync') return;
    if (chan) { try { chan.postMessage({ type: 'item', text: raw }); } catch (e) { /* ignore */ } }
    if (overlayOn() && origin !== 'hotkey') openOverlay(); // the hotkey path is shown by the launcher itself
  }

  function labelsByIndex(item) { const out = {}; for (const m of item.mods) { const l = S.labels[modKey(m)]; if (l) out[m.index] = l; } return out; }

  function analyze(rev, runId, fresh) {
    const pr = prices();
    const settings = { dataset: $('#dataset').value, lang: I18N ? I18N.lang : 'src', options: { strategy: S.strategy, labels: S.labels, purpose: S.purpose, build: S.build, fillAll: S.fillAll, itemValueDivine: S.itemValue[rev.item.fingerprint] === undefined ? null : S.itemValue[rev.item.fingerprint], market: S.market[rev.item.fingerprint] || null, optMode: S.optMode, prices: S.optMode !== 'resource' ? pr : null, value: S.itemChaos[rev.item.fingerprint] || null } };
    const compute = () => Engine.evaluate(rev.item, { labels: labelsByIndex(rev.item), strategy: S.strategy, purpose: S.purpose, build: S.build, fillAll: S.fillAll, itemValueDivine: S.itemValue[rev.item.fingerprint], market: S.market[rev.item.fingerprint] || null, optimizerMode: S.optMode, prices: S.optMode !== 'resource' && Object.keys(pr).length ? pr : null, itemValueChaos: S.itemChaos[rev.item.fingerprint] });
    let an;
    try { an = fresh ? compute() : store.cached(rev, settings, compute); } catch (e) { console.error(e); toast(_T('Ошибка расчёта: ') + e.message); return; }
    if (!store.isLatest(runId)) return; // a newer paste already started — never overwrite it
    S.rev = rev; S.an = an;
    const plan = an.strategies ? an.strategies[an.recommended] : null;
    const first = plan && plan.steps.find(s => !s.optional);
    store.setExpectation(rev.id, first ? { action: Advisor.describeStep(first, an).title, kind: first.kind, after: first.after } : null);
    render();
  }

  /** Opens an earlier state of an item from the history or the start screen. */
  function openRevision(id) { const r = store.select(id); if (!r) return false; $('#raw').value = r.raw; S.diff = null; S.session = Emulator.createSession(r.item); S.emuLog = []; cancelJob(); analyze(r, store.beginRun(), true); toast(_T('Открыта ревизия #') + r.seq); return true; }
  function recompute() { if (!S.rev) return; const runId = store.beginRun(); analyze(S.rev, runId, true); }

  // ------------------------------------------------------------------ RENDER (all panels from S.rev / S.an)
  function render() {
    const { an } = S;
    $('#welcome').classList.add('hidden'); document.body.classList.add('hasitem');
    $('#revline').innerHTML = _T('Ревизия <b>#') + esc(S.rev.seq) + '</b> · ' + esc(new Date(S.rev.at).toLocaleTimeString((globalThis.PCL.I18N ? globalThis.PCL.I18N.locale() : undefined))) + _T(' · отпечаток <code>') + esc(S.rev.fingerprint.slice(0, 10)) + '</code>';
    renderItem(an.item, an); renderBanner(); renderProgress(an); renderTarget(an); renderPlan(an); renderPrice(an); renderSwap(an); renderValuation(an); renderAbyss(an); if (S.compact) renderCompact(an); renderForge(an); renderFinal(an);
    renderEmu(); renderCalc(); renderSim(); renderActions(an); renderTech(an); renderHistory();
    wireIcons(document);
    for (const fn of S.hooks) { try { fn(S); } catch (e) { console.error(e); } }
  }

  function renderItem(item, an) {
    const c = item.counts;
    const fields = [
      ['Item Class', item.itemClassRaw || '—', item.fieldConfidence.itemClass], ['Base Type', item.baseType || _T('не определена'), item.baseConfidence],
      ['Rarity', item.rarity || '—', item.fieldConfidence.rarity], ['Item Level', item.itemLevel || '—', item.fieldConfidence.itemLevel],
      ['Explicit', c.max !== null ? c.explicit + '/' + c.max : String(c.explicit), c.confidence],
      ['Prefix / Suffix', c.maxPrefixes !== null ? c.prefixes + '/' + c.maxPrefixes + ' · ' + c.suffixes + '/' + c.maxSuffixes + (c.unknownSide ? ' · ?' + c.unknownSide : '') : '—', item.fieldConfidence.sides],
      ['Desecrated', item.desecration.unrevealed.length ? 'UNREVEALED' : item.desecration.revealed.length ? _T('да') : item.desecration.mark.length ? 'Mark' : _T('нет'), 'verified'],
      [_T('Состояние'), [item.flags.corrupted && 'Corrupted', item.flags.mirrored && 'Mirrored', item.flags.sanctified && 'Sanctified', item.flags.unidentified && 'Unidentified', item.mods.some(m => m.fractured) && 'Fractured'].filter(Boolean).join(' / ') || _T('обычное'), 'verified']
    ];
    if (item.quality !== null) fields.push(['Quality', item.quality + '%', 'verified']);
    if (item.sockets) fields.push([_T('Сокеты'), item.sockets, 'verified']);
    const wm = an.quality && an.mods ? PCL.Profit.worth(an) : {}, WL = { price: _T('делает цену'), plain: _T('нейтральный'), junk: _T('мусор'), pending: _T('не открыт') };
    const wn = k => item.mods.filter(m => wm[m.index] === k).length, sumW = item.mods.length && Object.keys(wm).length ? '<div class="wsum"><div class="wbar" aria-hidden="true">' + ['price', 'plain', 'junk', 'pending'].map(k => wn(k) ? '<i class="w-' + k + '" style="flex:' + wn(k) + '"></i>' : '').join('') + '</div><p>' + [['price', _T('делают цену: ')], ['plain', _T('нейтральных: ')], ['junk', _T('мусора: ')]].filter(([k]) => wn(k)).map(([k, t]) => '<span class="w-' + k + '">' + esc(t) + '<b>' + wn(k) + '</b></span>').join('') + '</p></div>' : '';
    const mods = item.mods.length ? item.mods.map(m => {
      const a = an.mods.find(x => x.index === m.index); const v = a ? a.verdict : 'unknown';
      const label = S.labels[modKey(m)] || '';
      const q = (an.quality || []).find(x => x.index === m.index);
      const qb = q ? '<span class="qbadge q-' + esc(q.locked ? 'LOCKED' : q.rec) + '" title="' + esc(q.reasons.join(' ')) + '">' + esc(q.locked ? 'LOCKED' : q.rec) + '</span>' : '';
      const qr = q && q.rec !== 'PENDING' ? '<div class="qreason">' + esc(q.reasons[0]) + (q.score !== null && q.score !== undefined ? ' <span class="qscore">score ' + q.score + '</span>' : '') + '</div>' : '';
      const tierTxt = m.marker === 'forgemark' || m.marker === 'bloodmark' ? 'Reforge' : m.unrevealed ? 'Reveal' : m.tier ? 'T' + m.tier + (a && a.bestTierAtIlvl ? (a.isBestAvailable ? ' · max' : ' · max T' + a.bestTierAtIlvl) : '') : 'T?';
      const st = m.marker === 'upgrade' ? 'marker' : m.marker ? 'marker' : m.bloodforged ? 'blood' : m.fractured ? 'frac' : m.crafted ? 'craft' : m.desecrated ? 'desec' : '';
      return '<div class="modrow ' + st + ' w-' + (wm[m.index] || 'plain') + '" data-state="' + st + '" data-worth="' + (wm[m.index] || '') + '">' + (st ? '<span class="stbadge ' + st + '">' + esc(m.marker === 'upgrade' ? 'Upgrading Forgemark' : m.marker === 'bloodmark' ? 'Bloodmark' : m.marker === 'forgemark' ? 'Forgemark' : { blood: 'Bloodforged', frac: 'Fractured', craft: 'Crafted', desec: 'Desecrated' }[st]) + '</span>' : '') + '<span class="sidechip ' + esc(m.side || '') + '">' + esc(m.side || '?') + '</span><span class="modtext v-' + esc(q && q.factors && q.factors.strongTier && q.rec !== 'REPLACE' && (v === 'low' || v === 'bad') ? 'filler' : v) + '">' + rollHTML(m.lines.join(' / ')) +
        '<small>' + esc([m.affixName, q && q.factors && q.factors.strongTier && (v === 'low' || v === 'filler' || v === 'bad') && q.rec !== 'REPLACE' ? _T('сильный тир, вне профиля класса') : m.marker === 'forgemark' || m.marker === 'bloodmark' ? _T('ждёт перековки на верстаке Варрика') : m.unrevealed ? _T('ждёт Reveal в Well of Souls') : Advisor.verdictText(v), [m.crafted && 'crafted', m.fractured && 'fractured', m.bloodforged && 'bloodforged', m.desecrated && 'desecrated'].filter(x => x && !(st === 'frac' && x === 'fractured') && !(st === 'craft' && x === 'crafted') && !(st === 'blood' && x === 'bloodforged') && !(st === 'desec' && x === 'desecrated')).join(', '), SIDE_FROM[m.sideConfidence] ? _T(SIDE_FROM[m.sideConfidence]) : null].filter(Boolean).join(' · ')) + (m.issues.length ? ' · <span class="errt">' + esc(m.issues.join(' ')) + '</span>' : '') + '</small></span>' +
        '<span class="modside">' + (wm[m.index] ? '<span class="worth">' + esc(m.marker === 'forgemark' || m.marker === 'bloodmark' ? _T('метка') : WL[wm[m.index]]) + '</span>' : '') + (m.unrevealed || m.marker || !m.family ? '<span class="tierchip">' + esc(tierTxt) + '</span>' : '<button type="button" class="tierchip" data-mod="' + m.index + '" title="' + esc(_T('Все тиры этого мода и как его получить')) + '">' + esc(tierTxt) + '</button>') + qb + (m.unrevealed || m.marker ? '' : '<select class="modGoal" data-key="' + esc(modKey(m)) + _T('" aria-label="Рекомендация для мода"><option value="">Авто') + (q && q.auto ? ' (' + esc(q.auto) + ')' : '') + '</option>' + ['KEEP', 'REPLACE', 'CONDITIONAL', 'NEUTRAL', 'LOCKED'].map(o => '<option value="' + o + '"' + (Quality.normOverride(label) === o ? ' selected' : '') + '>' + o + '</option>').join('') + '</select>') + '</span>' + qr + '</div>';
    }).join('') : _T('<p class="muted">Явных модов нет.</p>');
    const extra = [];
    if (item.implicits.length) extra.push(_T('<div class="sectionlabel">Implicit (не занимают слоты)</div>') + item.implicits.map(t => '<div class="muted implicit">' + esc(t) + '</div>').join(''));
    if (item.runeMods.length) extra.push(_T('<div class="sectionlabel">Руны / Soul Cores (не занимают слоты)</div>') + item.runeMods.map(t => '<div class="muted runeline">' + esc(t) + '</div>').join(''));
    const msgs = item.errors.map(e => '<div class="notice err inline">' + esc(e) + '</div>').join('') + item.warnings.map(w => '<div class="notice inline">' + esc(w) + '</div>').join('');
    $('#itemCard').innerHTML = '<div class="pad"><span class="rarity r-' + esc(item.rarity) + '">' + esc(item.rarity || '?') + ' · ' + esc(item.itemClassRaw || _T('класс неизвестен')) + ' · ' + (item.format === 'advanced' ? 'Ctrl+Alt+C' : 'Ctrl+C') + '</span>' +
      '<div class="item-name">' + esc(item.name || item.baseType || _T('Название неизвестно')) + '</div><div class="base">' + esc(item.baseType || _T('Base Type неизвестен')) + ' · iLvl ' + esc(item.itemLevel || '—') + '</div>' +
      '<div class="itemsum">' + esc((c.maxPrefixes !== null ? 'P ' + c.prefixes + '/' + c.maxPrefixes + ' · S ' + c.suffixes + '/' + c.maxSuffixes : c.explicit + ' mods') + (item.flags.corrupted ? ' · Corrupted' : '') + (item.desecration.unrevealed.length ? ' · Unrevealed' : '')) + '</div>' +
      _T('<details class="fieldmore"><summary>Все поля предмета</summary><div class="fieldgrid">') + fields.map(([k, v, cf]) => '<div class="field"><small>' + esc(k) + conf(cf) + '</small><b>' + esc(v) + '</b></div>').join('') + '</div></details>' + msgs +
      _T('<div class="purposebar"><label>Назначение предмета <select id="purpose" class="select mini">') + Object.entries(Quality.PURPOSES).map(([k, p]) => '<option value="' + k + '"' + (S.purpose === k ? ' selected' : '') + '>' + esc(p.label) + '</option>').join('') + '</select></label><label>' + esc(_T('Билд')) + ' <select id="buildSel" class="select mini">' + Object.entries(Quality.BUILDS).map(([k, b]) => '<option value="' + k + '"' + (S.build === k ? ' selected' : '') + '>' + esc(b.label) + '</option>').join('') + '</select></label><label class="setcheck inl" title="' + esc(_T('С галочкой план останавливается, когда главные моды билда и 4 полезных мода из 6 на месте; свободные слоты остаются на ваше усмотрение. Без галочки план заполняет все слоты.')) + '"><input type="checkbox" id="stopGoalsChk"' + (S.stopGoals ? ' checked' : '') + '> ' + esc(_T('Останавливаться на целях билда')) + '</label><span class="subtle why">' + esc(Quality.PURPOSES[S.purpose].note + (S.build !== 'auto' && Quality.BUILDS[S.build] ? ' ' + Quality.BUILDS[S.build].note : '')) + '</span></div>' +
      '<div class="sectionlabel modhead">Explicit Modifiers <button class="btn mini ghost" id="whyToggle" aria-pressed="' + (S.showWhy ? 'true' : 'false') + '">' + esc(S.showWhy ? _T('Скрыть причины') : _T('Почему?')) + '</button></div>' + sumW + mods + extra.join('') + '</div>';
    $('#itemCard').querySelectorAll('.modGoal').forEach(sel => sel.addEventListener('change', e => { const k = e.target.dataset.key; if (e.target.value) S.labels[k] = e.target.value; else delete S.labels[k]; recompute(); }));
    $('#itemCard').querySelectorAll('button.tierchip').forEach(b => b.addEventListener('click', () => PCL.ModDBUI && PCL.ModDBUI.show({ item: S.an.item, mod: S.an.item.mods.find(m => m.index === Number(b.dataset.mod)) })));
    const ps = $('#purpose'); if (ps) ps.addEventListener('change', e => { S.purpose = e.target.value; savePrefs(); recompute(); });
    const bs = $('#buildSel'); if (bs) bs.addEventListener('change', e => { S.build = e.target.value; savePrefs(); recompute(); });
    const fa = $('#stopGoalsChk'); if (fa) fa.addEventListener('change', e => { S.stopGoals = e.target.checked; savePrefs(); recompute(); });
    $('#itemCard').classList.toggle('showwhy', !!S.showWhy);
    const wt = $('#whyToggle'); if (wt) wt.addEventListener('click', () => { S.showWhy = !S.showWhy; renderItem(S.an.item, S.an); });
  }

  function renderBanner() {
    const d = S.diff, el = $('#banner');
    if (!d) { el.innerHTML = ''; return; }
    if (d.rejected) { el.innerHTML = _T('<div class="banner unexpected"><b>Вставка не принята — ошибка разбора</b>') + d.errors.map(esc).join('<br>') + _T('<br>Текущим остаётся предыдущее состояние (ревизия #') + esc(S.rev ? S.rev.seq : '—') + _T('). Неудачная вставка сохранена в истории.</div>'); return; }
    if (d.unchangedModel) { el.innerHTML = _T('<div class="banner unexpected"><b>Текст изменился, но модель предмета — нет</b>') + (d.unparsed.length ? _T('Не распознано: ') + d.unparsed.map(esc).join(' · ') : (d.warnings || []).map(esc).join('<br>') || _T('Изменились только строки, которые не влияют на крафт (свойства, сокеты в другом формате и т.п.).')) + '</div>'; return; }
    if (d.duplicate) { el.innerHTML = _T('<div class="banner same"><b>Повторная проверка выполнена</b>Вставлен тот же предмет (отпечаток совпадает): изменений нет, анализ пересчитан заново.</div>'); return; }
    if (d.newItem) { el.innerHTML = _T('<div class="banner same"><b>Новый предмет</b>Другая база или Item Level — начата новая линия истории. Прежняя история сохранена.</div>'); return; }
    const ex = d.expectation;
    const head = !ex ? _T('Предмет обновлён') : ex.verdict === 'as_planned' ? _T('Шаг выполнен как запланировано — план перестроен по новому предмету') : ex.verdict === 'off_target' ? _T('Шаг выполнен, но выпал нецелевой мод — план перестроен') : _T('Результат отличается от ожидаемого — старый рецепт отменён, план построен заново');
    const sec = (t, arr, cls) => arr && arr.length ? '<div class="dsec ' + cls + '"><small>' + t + '</small>' + arr.map(x => '<div>' + esc(x) + '</div>').join('') + '</div>' : '';
    el.innerHTML = '<div class="banner ' + (ex ? ex.verdict : 'as_planned') + '"><b>' + esc(head) + '</b>' + (d.rarityChange ? _T('<div>Редкость: ') + esc(d.rarityChange) + '</div>' : '') +
      '<div class="dgrid">' + sec('ADDED', d.added, 'add') + sec('RESOLVED', d.resolved, 'kep') + sec('REMOVED', d.removed, 'rem') + sec('CHANGED', d.changedAll, 'chg') + sec('PRESERVED', d.preserved, 'kep') + '</div>' +
      (!d.added.length && !d.removed.length && !d.changedAll.length ? _T('<div>Изменений в модах нет.</div>') : '') + '</div>';
  }

  function slotsBar(filled, max, desec) { let s = ''; for (let i = 0; i < max; i++) s += '<i class="' + (i < filled ? 'f' : '') + (desec && i === filled - 1 ? ' d' : '') + '"></i>'; return '<div class="slots">' + s + '</div>'; }
  /** 7.9.0: the craft goes badly → the paid steps are hidden until the player asks for them; the choice stays with the item. */
  const goKey = () => (S.rev ? S.rev.lineage || S.rev.id : '');
  const haltOf = an => (an && an.canPlan ? PCL.Profit.halt(an, marketOf(an)) : null);
  const halted = an => { const v = haltOf(an); return v && S.goOn !== goKey() ? v : null; };
  function goOn(yes) { S.goOn = yes ? goKey() : null; render(); }
  function haltHTML(an, v) {
    const plan = currentPlan(an), at = v.stop ? v.stop.at : 0, cost = Prices.planCost({ steps: plan.steps.slice(at) }, S.priceClient.book(), manualPrices(), {}), ac = S.rev && S.rev.actual, LG = PCL.Profit.Ledger;
    const spent = (LG.load(localStorage).crafts.find(c => c.id === goKey()) || {}).spent || 0, got = ac && ac.verdict === 'off_target' ? (ac.added || []).map(x => (x.lines || [x.text || '']).join(' / ')).filter(Boolean).slice(0, 2).join(' · ') : '';
    const rows = [got && _T('Последний шаг не удался: выпало «') + got + '».', cost.marketValue > 0 && _T('Остальные шаги стоят ') + (cost.complete ? '≈ ' : '≥ ') + money(cost.marketValue, S.priceClient.book()) + _T(' за одну попытку. Оставьте их для лучшей заготовки.'),
      spent > 0 && _T('Уже потрачено ≈ ') + money(Math.round(spent * 10) / 10, S.priceClient.book()) + _T(': их не вернуть, поэтому решают только следующие шаги.')].filter(Boolean);
    return '<div class="haltico"><svg class="ico" aria-hidden="true" focusable="false"><use href="#i-alert"/></svg></div><div class="halttext"><b>' + esc(_T('Дальше ресурсы не тратьте')) + '</b><p>' + esc(rows.join(' ') || v.action) + '</p></div><button class="btn mini" type="button" data-halt="1">' + esc(_T('Показать план всё равно')) + '</button>';
  }
  function currentPlan(an) { return an.strategies ? an.strategies[an.recommended] : null; }

  function renderProgress(an) {
    $('#progressCard').classList.remove('hidden');
    const c = an.capacity, item = an.item;
    const rare = Data.capacityFor(item.itemClass, 'Rare') || { max: 6, maxPrefixes: 3, maxSuffixes: 3 };
    const des = item.desecration;
    const desTxt = des.unrevealed.length ? 'YES · UNREVEALED' : des.revealed.length ? 'YES' : des.mark.length ? 'MARK' : 'NO';
    $('#progress').innerHTML =
      '<div class="metric"><small>Current item</small><strong>' + c.current + '/' + rare.max + '</strong><em>' + esc(item.rarity || '') + '</em>' + slotsBar(c.current, rare.max) + '</div>' +
      '<div class="metric"><small>Prefixes</small><strong>' + c.prefixes + '/' + rare.maxPrefixes + _T('</strong><em>свободно в Rare: ') + Math.max(0, rare.maxPrefixes - c.prefixes) + '</em>' + slotsBar(c.prefixes, rare.maxPrefixes) + '</div>' +
      '<div class="metric"><small>Suffixes</small><strong>' + c.suffixes + '/' + rare.maxSuffixes + _T('</strong><em>свободно в Rare: ') + Math.max(0, rare.maxSuffixes - c.suffixes) + '</em>' + slotsBar(c.suffixes, rare.maxSuffixes) + '</div>' +
      '<div class="metric' + (item.forge.pending ? ' warnm' : item.stateCounts.crafted || item.stateCounts.fractured || item.stateCounts.bloodforged ? '' : ' quiet') + '"><small>Crafted · Fractured</small><strong class="sm">' + item.stateCounts.crafted + '/' + Data.CRAFTED.limit + ' · ' + item.stateCounts.fractured + '</strong><em>Bloodforged ' + item.stateCounts.bloodforged + ' · Forgemarks ' + item.forge.forgemarks.length + ' · Upgr ' + item.forge.upgrades.length + ' · Bloodmark ' + item.forge.bloodmarks.length + '</em></div>' +
      '<div class="metric ' + (des.unrevealed.length ? 'warnm' : des.revealed.length || des.mark.length ? '' : 'quiet') + '"><small>Desecrated</small><strong class="sm">' + esc(desTxt) + '</strong><em>' + esc(des.unrevealed.length ? _T('ждёт Reveal') : des.revealed.length ? _T('повторно нельзя') : _T('Abyss доступен: ') + (Data.bonesFor(item.itemClass, item.itemLevel).some(b => b.usable) ? _T('да') : _T('нет'))) + '</em></div>' +
      '<div class="metric grade g-' + esc(an.completion.grade) + _T('"><small>Статус</small><strong>') + esc(Advisor.completionText(an.completion)) + '</strong><em>' + esc(an.profile ? _T('Профиль: ') + an.profile.label : _T('Профиль не найден')) + '</em></div>';
    const plan = currentPlan(an);
    const first = plan && (plan.steps.find(s => !s.optional) || plan.steps.find(s => s.finishing));
    const nd = first ? Advisor.describeStep(first, an) : null;
    const later = plan ? plan.steps.filter(s => !s.optional).length - 1 : 0;
    $('#nextAction').innerHTML = halted(an) ? '' : '<div class="nextaction ' + (first && first.kind === 'reveal' ? 'reveal' : first && first.kind === 'reforge' ? 'bench' : '') + '">' + (nd ? '<span class="naicons">' + nd.components.map(x => iconHTML(x)).join('') + '</span>' : '') +
      '<div class="natext"><small>' + esc(_T('Следующий шаг')) + '</small><b>' + esc(nd ? nd.title : an.canPlan ? _T('Крафт завершён') : _T('Действий нет')) + '</b>' + (nd ? '<span>' + esc(nd.components.map(x => x.name).join(' + ')) + '</span>' : '') + '</div>' + (nd && later > 0 ? '<em class="naleft">' + esc(_T('ещё шагов: ') + later) + '</em>' : '') + '</div>';
    renderInvest(an); renderOwnPrice(an);
    $('#progressNote').textContent = (item.baseType || '') + (item.itemLevel ? ' · iLvl ' + item.itemLevel : '') + _T(' · ревизия #') + S.rev.seq;
    $('#blockers').innerHTML = an.blocked.map(b => '<div class="notice ' + (b.soft ? '' : 'err') + '">' + esc(b.text) + '</div>').join('');
  }

  // ------------------------------------------------------------------ PROFIT VERDICT (6.0.0): worth spending on or not, and the money
  const money = (c, book) => c === null || c === undefined ? '—' : (book && book.chaosPerDivine && Math.abs(c) >= book.chaosPerDivine ? fmtNum(c / book.chaosPerDivine) + ' Divine' : fmtNum(c) + ' Chaos');
  function mvKey(an) { return an.item.fingerprint + '|' + (S.priceClient.state.league || '') + '|' + an.recommended + '|' + (an.build || ''); }
  function economicsOf(an) {
    const plan = currentPlan(an); if (!plan) return null;
    const cost = Prices.planCost(plan, S.priceClient.book(), manualPrices(), budgetState().inventory), n = S.mvNum[mvKey(an)] || {};
    return Object.assign(PCL.Profit.economics({ cost, now: n.now, target: n.target }), { now: n.now === undefined ? null : n.now, target: n.target === undefined ? null : n.target, cost, measured: !!S.mvNum[mvKey(an)] });
  }
  function renderInvest(an) {
    const el = $('#investBox'); if (!el) return;
    const v = PCL.Profit.invest(an);
    if (!v) { el.innerHTML = ''; el.className = ''; return; }
    const book = S.priceClient.book(), ec = economicsOf(an), sg = PCL.Profit.signal(an, marketOf(an));
    // measured prices win over the grade: the card must not say "invest" next to "sell now"
    if (sg && sg.code === 'sell' && v.code === 'invest') { v.title = sg.why; v.action = _T('Крафт не добавит цены больше, чем стоит — продайте как есть.'); }
    const cell = (label, val, cls) => '<div class="mny ' + (cls || '') + '"><small>' + esc(label) + '</small><b>' + esc(val) + '</b></div>';
    const cost = ec.cost, spend = cost.marketValue > 0 || cost.complete ? (cost.complete ? '' : '≥ ') + money(cost.marketValue, book) : '—';
    const cells = v.code === 'sell' || v.code === 'price' || (v.code === 'stop' && !ec.measured) ? '' : [cell(_T('Затраты по плану'), spend),
      ec.measured && ec.target !== null ? cell(_T('Сейчас → готовый'), money(ec.now, book) + ' → ' + money(ec.target, book)) : ec.measured && ec.now !== null ? cell(_T('Предмет сейчас'), money(ec.now, book)) : '',
      ec.measured && ec.profit !== null ? cell(_T('Прибыль при удаче'), ec.profit === null ? '—' : (ec.profit > 0 ? '+' : '') + money(ec.profit, book), ec.profit === null ? '' : ec.profit > 0 ? 'up' : 'down') : '',
      ec.measured && ec.cap !== null ? cell(_T('Потолок затрат'), money(Math.max(0, ec.cap), book)) : ''].join('');
    el.className = 'invest iv-' + v.grade + ' ic-' + v.code;
    el.innerHTML = '<div class="ivgrade" title="' + esc(_T('Оценка заготовки: A — отличная, D — не тратиться')) + '">' + v.grade + '</div><div class="ivtext"><b>' + esc(v.title) + '</b><p>' + esc(v.action) + '</p>' + (v.why.length ? '<p class="ivwhy">' + esc(v.why.join(' ')) + '</p>' : '') + (v.alt ? '<p class="ivalt">' + esc(_T('Другой вариант: Fracturing Orb. Шанс 1 из ') + v.alt.n + _T(' закрепить «') + v.alt.line + _T('» и продать предмет как базу для крафта.')) + '</p>' : '') + '</div>' + (cells ? '<div class="ivmoney">' + cells + '</div>' : '');
  }

  /**
   * 7.1.0: what the item is worth now, typed by the user. Dear Orbs and Catalysts are judged by it; without it the plan stays
   * careful. The number follows the item through the craft (same lineage) until the user changes it or the trade gives a price.
   */
  function renderOwnPrice(an) {
    const el = $('#ownPrice'); if (!el) return;
    const show = an.canPlan && an.strategies && S.optMode === 'auto' && !an.revealOnly && an.strategies[an.recommended].steps.some(s => !s.optional);
    if (!show) { el.innerHTML = ''; return; }
    const fp = an.item.fingerprint, v = S.itemChaos[fp], own = S.ownPrice[fp], cpd = S.priceClient.book().chaosPerDivine, div = own ? own.unit === 'div' : !!cpd && v >= cpd;
    const val = own ? own.n : typeof v === 'number' ? Math.round(v / (div ? cpd : 1) * 100) / 100 : '';
    const src = own ? (own.from ? _T('с прошлого шага — поправьте, если цена изменилась') : _T('ваша цена')) : typeof v === 'number' ? _T('по трейду') : _T('не указана: дорогие сферы и катализаторы план не навязывает');
    el.innerHTML = '<label for="ownPriceN">' + esc(_T('Цена предмета сейчас')) + '</label><input id="ownPriceN" type="number" min="0" step="any" inputmode="decimal" placeholder="—" value="' + esc(val) + '">' +
      '<select id="ownPriceU" aria-label="' + esc(_T('Валюта')) + '"><option value="chaos">Chaos</option>' + (cpd ? '<option value="div"' + (div ? ' selected' : '') + '>Divine</option>' : '') + '</select><small>' + esc(src) + '</small>';
    const set = () => {
      const raw = $('#ownPriceN').value, n = Number(raw), unit = $('#ownPriceU').value;
      if (raw === '' || !(n > 0)) { delete S.ownPrice[fp]; delete S.itemChaos[fp]; delete S.itemValue[fp]; } else setOwnPrice(fp, { n, unit });
      recompute();
    };
    $('#ownPriceN').addEventListener('change', set); $('#ownPriceU').addEventListener('change', () => { if ($('#ownPriceN').value !== '') set(); });
  }
  function setOwnPrice(fp, o) {
    const cpd = S.priceClient.book().chaosPerDivine; if (o.unit === 'div' && !cpd) return;
    const chaos = o.unit === 'div' ? o.n * cpd : o.n; S.ownPrice[fp] = o; S.itemChaos[fp] = chaos; S.itemValue[fp] = cpd ? chaos / cpd : null;
  }

  // ------------------------------------------------------------------ TRADE PRICE (finished items, desktop app only)
  function renderPrice(an) {
    const card = $('#priceCard'); if (!card) return;
    const PC = PCL.PriceCheck;
    const ready = !!an && PC.isFinished(an);
    if (!an || (!ready && !PCL.PriceSearch.kindOf(an))) { card.classList.add('hidden'); return; } // 7.3.0: any Rare with three mods and every Unique
    card.classList.remove('hidden');
    const fp = an.item.fingerprint, league = S.priceClient.state.league || '';
    $('#priceNote').textContent = league ? _T('лига ') + league : '';
    if (!S.tradeClient.available) { $('#priceBody').innerHTML = '<p class="muted">' + esc(_T('Прайс-чек на официальном трейде работает только в приложении для Windows (EXE): браузер не может обращаться к трейду напрямую.')) + '</p>'; return; }
    if (S.tradeView && S.tradeView.key === fp + '|' + league) { $('#priceBody').innerHTML = S.tradeView.html; return; }
    if (S.autoTrade && ready) { runPrice(an, false); return; }
    $('#priceBody').innerHTML = '<div class="pcask"><p class="muted">' + esc(_T('Приложение найдёт похожие предметы на официальном трейде и посчитает цену.')) + '</p>' + askBtn('pcRun', _T('Узнать цену')) + '</div>';
  }
  /** 7.0.3: a trade search starts on a click; Settings → "check by itself" brings the automatic one back. */
  const askBtn = (id, text) => '<div class="pcbtns"><button class="btn mini" id="' + id + '">' + esc(text) + '</button></div>';
  /**
   * The item's own trade price feeds the plan (5.6.2 user rule): Divine Orb and Whittling + Chaos are offered only for an
   * item worth ≥ Engine.EXPENSIVE_DIVINE. When the price crosses that line the plan is rebuilt once.
   */
  function noteItemValue(fp, sm) {
    const div = sm && sm.estimateDivine !== null && sm.estimateDivine !== undefined ? sm.estimateDivine : null;
    if (S.ownPrice[fp] && !S.ownPrice[fp].from) return; // the user's own number wins
    delete S.ownPrice[fp];
    const was = S.itemValue[fp], hadChaos = typeof S.itemChaos[fp] === 'number';
    S.itemValue[fp] = div;
    if (sm && typeof sm.estimateChaos === 'number' && isFinite(sm.estimateChaos)) S.itemChaos[fp] = sm.estimateChaos;
    const lim = Engine.EXPENSIVE_DIVINE, side = v => typeof v === 'number' && v >= lim;
    if ((side(was) !== side(div) || (S.optMode === 'auto' && !hadChaos && typeof S.itemChaos[fp] === 'number')) && S.rev && S.rev.item.fingerprint === fp) setTimeout(() => recompute(), 0);
  }
  /** Everything a price search needs from the analysis (7.3.0): the junk mods and how much each mod is worth. */
  const searchCtx = (an, extra) => Object.assign({ fingerprint: an.item.fingerprint, ninjaLeague: S.priceClient.state.league || '', junk: PCL.PriceCheck.junkLines(an), scores: PCL.PriceSearch.scoresOf(an) }, extra);
  const estimateOf = r => PCL.PriceSearch.estimate(r, S.priceClient.book());
  function runPrice(an, force) {
    const fp = an.item.fingerprint, league = S.priceClient.state.league || '', key = fp + '|' + league, custom = S.tradeCustom[fp] || null;
    const wait = t => '<p class="muted pcwait">' + esc(t) + '</p>';
    const put = html => { if (S.tradeView && S.tradeView.key === key) { S.tradeView.html = html; if (S.an && S.an.item.fingerprint === fp) $('#priceBody').innerHTML = html; } };
    S.tradeView = { key, html: wait(_T('Ищу похожие предметы на официальном трейде…')) };
    $('#priceBody').innerHTML = S.tradeView.html;
    S.tradeClient.price(an.item, searchCtx(an, { force, custom, onStep: st => { if (st === 'B' || st === 'C') put(wait(_T('Точных совпадений мало, ищу чуть шире…'))); } })).then(r => {
      if (!custom) noteItemValue(fp, estimateOf(r)); // the player's own filters never change the plan
      put(priceHTML(r, an)); if (S.compact && S.an && S.an.item.fingerprint === fp) renderCompact(S.an);
    }).catch(e => {
      const html = priceErrHTML(e); if (S.tradeView && S.tradeView.key === key) { S.tradeView = { key: null, html }; if (S.an && S.an.item.fingerprint === fp) $('#priceBody').innerHTML = html; }
    });
  }
  // ------------------------------------------------------------------ MARKET VALUATION (unfinished Rare items, desktop app)
  // ------------------------------------------------------------------ market check of a replacement (5.7.0)
  // Runs by itself (desktop app): for at most 2 mods "under question" it compares the trade price of the item now, with a
  // better mod instead, and without the mod; the verdict goes back into the analysis (Quality opts.market) and the plan.
  function swapKey(an, cands) { return an.item.fingerprint + '|' + (S.priceClient.state.league || '') + '|' + cands.map(c => c.index + ':' + c.good.join(',')).join(';'); }
  function renderSwap(an) {
    const card = $('#swapCard'); if (!card) return;
    const ST = PCL.SwapTest;
    const cands = an && an.item && an.strategies && !an.item.flags.corrupted && ST ? ST.candidates(an) : [];
    card.classList.toggle('hidden', !cands.length); if (!cands.length) return;
    $('#swapNote').textContent = cands.length + _T(' мод(а) под вопросом');
    if (!S.tradeClient.available) { $('#swapBody').innerHTML = '<p class="muted">' + esc(_T('Проверка замены по ценам трейда работает в приложении для Windows (EXE). Здесь моды под вопросом оцениваются по правилам: резисты ценнее характеристик.')) + '</p>'; return; }
    const key = swapKey(an, cands);
    if (S.swapView && S.swapView.key === key) { $('#swapBody').innerHTML = S.swapView.html; return; }
    if (S.swapRun === key) return;
    if (!S.autoTrade && S.swapAsked !== key) { $('#swapBody').innerHTML = '<p class="muted">' + esc(_T('Стоит ли заменять: ')) + esc(cands.map(c => '«' + c.line + '»').join(', ')) + '? ' + esc(_T('Приложение сравнит цены на трейде, до 5 поисков.')) + '</p>' + askBtn('swRun', _T('Сравнить цены')); return; }
    $('#swapBody').innerHTML = '<p class="muted">' + esc(_T('Проверяю на трейде, стоит ли заменять: ')) + esc(cands.map(c => '«' + c.line + '»').join(', ')) + '…</p>';
    runSwap(an, cands, key);
  }
  async function runSwap(an, cands, key) {
    S.swapRun = key;
    const ST = PCL.SwapTest, PC = PCL.PriceCheck;
    const fp = an.item.fingerprint, league = S.priceClient.state.league || '';
    const book = S.priceClient.book();
    const est = r => { const sm = estimateOf(r); return { chaos: sm.estimateChaos, sm, total: r.total, url: r.url || r.searchUrl }; };
    const money = c => c === null || c === undefined ? 'Price unavailable' : (book && book.chaosPerDivine && c >= book.chaosPerDivine ? fmtNum(c / book.chaosPerDivine) + ' Divine' : fmtNum(c) + ' Chaos');
    let now = null;
    try { now = est(await S.tradeClient.price(an.item, searchCtx(an, { maxSteps: 1 }))); } catch (e) { now = { chaos: null, url: e.searchUrl }; } // one step for all three: the same strictness, comparable prices
    const verdicts = {}, rows = [];
    for (const c of cands) {
      const v = ST.variants(an, c);
      let good = null, bad = null;
      if (v.good) { try { good = est(await S.tradeClient.price(v.good, searchCtx(an, { fingerprint: fp + '|swap|' + c.index + '|good', maxSteps: 1 }))); } catch (e) { good = { chaos: null, url: e.searchUrl }; } }
      try { bad = est(await S.tradeClient.price(v.bad, searchCtx(an, { fingerprint: fp + '|swap|' + c.index + '|bad', maxSteps: 1 }))); } catch (e) { bad = { chaos: null, url: e.searchUrl }; }
      const fc = ST.forgeCost(an, c, book);
      const vd = ST.verdict({ now: now.chaos, good: good && good.chaos, bad: bad && bad.chaos, cost: fc.chaos, lowSample: [now, good, bad].some(x => x && x.sm && x.sm.lowSample) });
      verdicts[c.index] = { code: vd.code, text: vd.text, threshold: vd.threshold };
      rows.push({ c, v, vd, good, bad, fc, share: ST.poolShare(an, c) });
    }
    if (!S.an || S.an.item.fingerprint !== fp) { S.swapRun = null; return; } // a newer item is on screen
    const head = { replace: _T('Заменить'), risk: _T('Риск — решайте сами'), keep: _T('Оставить'), unknown: _T('Нет вывода') };
    const cls = { replace: 'mv-craft', risk: 'mv-buy', keep: 'mv-sell', unknown: 'mv-unknown' };
    const row = (label, val, extra, url) => '<div class="mvrow"><span>' + esc(label) + '</span><b>' + esc(val) + '</b>' + (extra ? '<small>' + esc(extra) + '</small>' : '') + (url ? '<a href="' + esc(url) + '" target="_blank" rel="noopener noreferrer">' + esc(_T('поиск')) + '</a>' : '') + '</div>';
    const lots = e => e && e.total ? e.total + _T(' лотов') + (e.sm && e.sm.lowSample ? _T(' · мало предложений') : '') : '';
    const html = rows.map(({ c, v, vd, good, bad, fc, share }) =>
      '<div class="swrow"><div class="mvverdict ' + cls[vd.code] + '"><b>' + esc(head[vd.code]) + ': «' + esc(c.line) + '»' + (c.tier ? ' T' + c.tier : '') + '</b><span>' + esc(vd.code === 'unknown' ? _T('Недостаточно цен: ') + vd.missing.map(m => ({ now: _T('предмет сейчас'), good: _T('с заменой'), bad: _T('без мода') })[m]).join(', ') + '.' : vd.text.charAt(0).toUpperCase() + vd.text.slice(1)) + '</span></div>' +
      row(_T('Сейчас'), money(now.chaos), lots(now), now.url) +
      row(_T('Удачная замена'), v.good ? money(good && good.chaos) : _T('нет подходящих модов в пуле'), lots(good), good && good.url) +
      row(_T('Неудачная (без этого мода)'), money(bad && bad.chaos), lots(bad), bad && bad.url) +
      row('Forgemark' + (fc.name ? ' (' + fc.name + ')' : ''), fc.chaos === null ? _T('цена неизвестна — не учтена') : money(fc.chaos), _T('Reforging бесплатный'), null) +
      '<details class="pcmore"><summary>' + esc(_T('Как считается')) + '</summary><ul class="pcnotes">' +
        '<li>' + esc(_T('Удачная замена — любой из: ') + v.options.slice(0, 5).map(o => o.line).join(' · ') + (v.options.length > 5 ? ' · …(+' + (v.options.length - 5) + ')' : '') + _T(' (нижняя граница хорошего тира).')) + '</li>' +
        '<li>' + esc(_T('Порог = (стоимость + потеря при неудаче) / (выигрыш при удаче + потеря при неудаче). Заменить — до 25%, риск — до 60%, дальше — оставить.')) + '</li>' +
        (share ? '<li>' + esc(_T('В пуле этой стороны подходящих исходов: ') + share.good + _T(' из ') + share.total + _T(' — это количество вариантов, а не вероятность: настоящие веса выпадения неизвестны.')) + '</li>' : '') +
        '<li>' + esc(_T('Цены — медиана самых дешёвых запрашиваемых цен на трейде, не цены сделок.')) + '</li></ul></details></div>').join('') +
      '<p class="muted small">' + esc(_T('Вывод сразу учтён в плане: «Заменить» → Varric\'s Reforging Bench, «Оставить» → мод сохраняется.')) + '</p>';
    S.swapView = { key, html }; S.swapRun = null;
    if (S.an && S.an.item.fingerprint === fp) $('#swapBody').innerHTML = html;
    const was = JSON.stringify(S.market[fp] || null);
    S.market[fp] = verdicts;
    if (JSON.stringify(verdicts) !== was) recompute();
  }

  function renderValuation(an) {
    const card = $('#mvCard'); if (!card) return;
    const show = an && an.item && an.item.rarity === 'Rare' && an.strategies && !PCL.PriceCheck.isFinished(an) && !an.item.flags.corrupted;
    card.classList.toggle('hidden', !show); if (!show) return;
    const fp = an.item.fingerprint, league = S.priceClient.state.league || '', key = fp + '|' + league + '|' + an.recommended + '|' + (an.build || '');
    $('#mvNote').textContent = league ? _T('лига ') + league : '';
    if (!S.tradeClient.available) { $('#mvBody').innerHTML = '<p class="muted">' + esc(_T('Оценка рынка работает в приложении для Windows (EXE): ей нужен поиск на официальном трейде.')) + '</p>'; return; }
    if (S.mvView && S.mvView.key === key) { $('#mvBody').innerHTML = S.mvView.html; return; }
    S.mvView = { key, html: '<p class="muted">' + esc(_T('Сравнит цену предмета сейчас, цену готового предмета на трейде и стоимость крафта по плану. Делает от 2 до 6 поисков на трейде.')) + '</p><div class="pcbtns"><button class="btn mini" id="mvRun">' + esc(_T('Оценить на рынке')) + '</button></div>' };
    $('#mvBody').innerHTML = S.mvView.html;
    // 6.0.0, since 7.0.3 only with the setting: a promising item is valued by itself — at most once a minute (2 trade searches, GGG rate limits), else the button
    const v = PCL.Profit.invest(an);
    if (S.autoTrade && !S.compact && v && (v.grade === 'A' || v.grade === 'B') && S.priceClient.book().sets.length && Date.now() - S.mvAuto > 60000) { S.mvAuto = Date.now(); setTimeout(() => { if (S.an && S.an.item.fingerprint === fp) runValuation(); }, 0); }
  }
  async function runValuation() {
    const an = S.an; if (!an) return;
    const V = PCL.Valuation, PC = PCL.PriceCheck;
    const fp = an.item.fingerprint, league = S.priceClient.state.league || '', key = fp + '|' + league + '|' + an.recommended + '|' + (an.build || '');
    S.mvView = { key, html: '<p class="muted">' + esc(_T('Ищу на трейде: предмет сейчас и готовый предмет…')) + '</p>' };
    $('#mvBody').innerHTML = S.mvView.html;
    const book = S.priceClient.book();
    const est = r => { const sm = estimateOf(r); return { chaos: sm.estimateChaos, sm, total: r.total, url: r.url || r.searchUrl, groupsSkipped: (r.groupsSkipped || []).length, noEquip: !!r.equipment && !Object.keys(r.equipment).length }; };
    let now = null, target = null; const errs = [];
    try { now = est(await S.tradeClient.price(an.item, searchCtx(an))); noteItemValue(fp, now.sm); } catch (e) { errs.push('now'); now = { chaos: null, url: e.searchUrl }; }
    const tItem = V.targetItem(an);
    if (tItem && !tItem.unresolved.length) {
      try { target = est(await S.tradeClient.price(tItem, searchCtx(an, { fingerprint: fp + '|target|' + an.recommended + '|' + (an.build || '') }))); } catch (e) { errs.push('target'); target = { chaos: null, url: e.searchUrl }; }
      if (target && (target.groupsSkipped || (tItem.properties && target.noEquip))) target.chaos = null; // a planned slot could not be put into the search: no price is claimed for it
    } else if (!tItem && now) target = now; // the plan adds nothing: the finished item is this item
    const plan = an.strategies[an.recommended];
    const cost = Prices.planCost(plan, book, manualPrices(), budgetState().inventory);
    const pass = cost.complete ? cost.marketValue : null;
    const v = V.verdict({ now: now ? now.chaos : null, target: target ? target.chaos : null, pass, randomSteps: cost.randomSteps });
    const moneyV = c => c === null || c === undefined ? 'Price unavailable' : (book && book.chaosPerDivine && c >= book.chaosPerDivine ? fmtNum(c / book.chaosPerDivine) + ' Divine' : fmtNum(c) + ' Chaos');
    const row = (label, val, extra, url) => '<div class="mvrow"><span>' + esc(label) + '</span><b>' + esc(val) + '</b>' + (extra ? '<small>' + esc(extra) + '</small>' : '') + (url ? '<a href="' + esc(url) + '" target="_blank" rel="noopener noreferrer">' + esc(_T('поиск')) + '</a>' : '') + '</div>';
    const verdictText = v.code === 'unknown' ? _T('Недостаточно данных для вывода: ') + v.missing.map(m => m === 'target' ? (tItem && tItem.unresolved.length ? _T('готовый предмет нельзя точно описать для поиска') : _T('нет цены готового предмета')) : m === 'now' ? _T('нет цены предмета сейчас') : _T('неизвестна цена части ресурсов') + (cost.unknown.length ? ' (' + cost.unknown.slice(0, 3).join(', ') + ')' : '')).join('; ') + '.' : v.text;
    const lotsText = e => e && e.total ? e.total + _T(' лотов') + (e.sm && e.sm.lowSample ? _T(' · мало предложений') : '') : '';
    const head = { sell: _T('Продать сейчас'), craft: _T('Крафтить дальше'), buy: _T('Купить готовый'), unknown: _T('Нет вывода') }[v.code];
    const html = '<div class="mvverdict mv-' + v.code + '"><b>' + esc(head) + '</b><span>' + esc(verdictText) + '</span></div>' +
      row(_T('Предмет сейчас'), moneyV(now && now.chaos), lotsText(now), now && now.url) +
      row(_T('Готовый предмет'), tItem ? moneyV(target && target.chaos) : _T('= предмет сейчас'), tItem ? lotsText(target) : '', tItem && target && target.url) +
      row(_T('Один проход плана'), moneyV(pass), cost.randomSteps ? cost.randomSteps + _T(' случайн. шаг(ов) — могут потребоваться повторы') : _T('без случайных шагов'), null) +
      '<details class="pcmore"' + (v.code === 'unknown' ? ' open' : '') + '><summary>' + esc(_T('Как считается')) + '</summary><ul class="pcnotes"><li>' + esc(_T('Цены — медиана самых дешёвых запрашиваемых цен продавцов на трейде (не цены сделок), объявления старше ') + PC.STALE_DAYS + _T(' дн. не учитываются, если есть свежие; ресурсы — poe.ninja той же лиги.')) + '</li>' +
      (tItem ? '<li>' + esc(_T('Готовый предмет для поиска: ваши моды без «заменить», плюс для каждого запланированного слота — любой мод этой категории не ниже нижней границы хорошего тира:')) + '<ul>' +
        (tItem.properties ? '<li>' + esc(_T('Защита готового предмета: от ') + tItem.properties.slice(1).join(' · ') + _T(' (база, моды и лучшие недостающие Prefix при 20% качества, без рун)')) + '</li>' : '') +
        tItem.groups.map(g => '<li>' + esc(g.side + ', ' + Advisor.label(g.category) + ': ' + (g.all ? _T('все: ') : g.count > 1 ? _T('любые ') + g.count + _T(' из ') : _T('любой из ')) + g.options.slice(0, 4).map(o => o.line).join(' · ') + (g.options.length > 4 ? ' · …(+' + (g.options.length - 4) + ')' : '')) + '</li>').join('') +
        tItem.unresolved.map(u => '<li>' + esc(u.side + ', ' + Advisor.label(u.category) + _T(': в пуле базы не хватает подходящих модов для поиска — цена готового предмета не считается.')) + '</li>').join('') +
        (target && target.groupsSkipped ? '<li>' + esc(_T('Часть запланированных модов не найдена среди статов трейда — цена готового предмета не считается.')) + '</li>' : '') + '</ul></li>' : '') +
      '<li>' + esc(_T('Вероятности исходов в данных игры не подтверждены, поэтому вместо «ожидаемой стоимости» — сколько проходов крафт может занять и остаться в плюсе.')) + '</li></ul></details>' +
      '<div class="pcbtns"><button class="btn mini ghost" id="mvRun">' + esc(_T('Оценить снова')) + '</button></div>';
    S.mvView = { key, html };
    S.mvNum[key] = { now: now ? now.chaos : null, target: target ? target.chaos : null };
    if (chan && !S.compact) { try { chan.postMessage({ type: 'market', key, num: S.mvNum[key] }); } catch (e) { /* the overlay keeps its own answer */ } }
    if (S.an && S.an.item.fingerprint === fp) { $('#mvBody').innerHTML = html; renderInvest(S.an); renderPlan(S.an); wireIcons($('#planCard')); }
  }
  document.addEventListener('click', ev => { if (ev.target && ev.target.closest && ev.target.closest('#mvRun')) runValuation(); });
  document.addEventListener('click', ev => {
    const b = ev.target && ev.target.closest && ev.target.closest('#pcRun,#swRun'); if (!b || !S.an) return;
    if (b.id === 'pcRun') { runPrice(S.an, false); return; }
    S.swapAsked = swapKey(S.an, PCL.SwapTest.candidates(S.an)); renderSwap(S.an);
  });

  function fmtAge(d) { return d < 1 ? Math.max(1, Math.round(d * 24)) + _T(' ч') : Math.round(d) + _T(' дн.'); }
  function fmtNum(v) { return v >= 100 ? String(Math.round(v)) : String(Math.round(v * 10) / 10); }
  /**
   * The price card (7.3.0). In sight: the price, how sure it is, the range and two buttons. Folded: the found items with their
   * likeness to this one, the search conditions with check boxes, the notes.
   */
  function priceHTML(r, an) {
    const PC = PCL.PriceCheck, PS = PCL.PriceSearch, sm = estimateOf(r), cd = sm.chaosPerDivine, unique = an.item.rarity === 'Unique';
    const inDiv = sm.estimateDivine !== null && sm.estimateDivine >= 1, val = c => fmtNum(inDiv ? c / cd : c);
    let head;
    if (sm.estimateChaos !== null) head = (inDiv ? '≈ ' + fmtNum(sm.estimateDivine) + ' Divine <small>(' + fmtNum(sm.estimateChaos) + ' Chaos)</small>' : '≈ ' + fmtNum(sm.estimateChaos) + ' Chaos' + (sm.estimateDivine !== null ? ' <small>(' + sm.estimateDivine + ' Divine)</small>' : ''));
    else if (sm.estimateRaw) head = '≈ ' + fmtNum(sm.estimateRaw.amount) + ' ' + esc(sm.estimateRaw.currency) + ' <small>' + esc(_T('(курс этой валюты не загружен)')) + '</small>';
    else head = 'Price unavailable';
    const SURE = { high: _T('Надёжная оценка'), mid: _T('Примерная оценка'), low: _T('Грубая оценка') };
    const badge = SURE[sm.sure] ? '<span class="pcsure ' + sm.sure + '">' + esc(SURE[sm.sure]) + '</span>' : '';
    const parts = [];
    if (sm.lowChaos !== null) parts.push(sm.lowChaos === sm.highChaos ? _T('Продают за ') + val(sm.lowChaos) + (inDiv ? ' Divine' : ' Chaos') : _T('Продают за ') + val(sm.lowChaos) + '–' + val(sm.highChaos) + (inDiv ? ' Divine' : ' Chaos'));
    parts.push(r.total ? _T('Похожих предметов: ') + r.total : r.custom ? _T('По этим условиям никто не продаёт — снимите часть галочек.') : _T('Похожих предметов сейчас никто не продаёт.'));
    const hint = !r.total ? '' : unique ? _T('Цена по названию: роллы не учтены. Важный ролл отметьте в «Настроить поиск».') : sm.atLeast ? _T('Точных копий мало, поэтому часть модов в поиске не требовалась. Ваш предмет может стоить дороже.') : '';
    // ---- found items
    const rows = sm.rows.slice(0, PS.SHOW), name = Object.fromEntries((r.conds || []).map(c => [c.id, _T(c.label)]));
    const lots = rows.length ? '<details class="pcmore pclots"><summary>' + esc(_T('Похожие предметы')) + ' (' + rows.length + ')</summary><ul class="pclist">' + rows.map(x => {
      const pct = x.sim === null || x.sim === undefined ? null : Math.round(x.sim * 100);
      const less = x.missing.slice(0, 2).map(id => name[id]).filter(Boolean), note = x.bait ? _T('слишком дёшево — не учтён') : less.length && !unique ? _T('слабее: ') + less.join(', ') : '';
      return '<li class="' + (x.used ? 'used' : '') + '"><b>' + esc(fmtNum(x.amount) + ' ' + String(x.currency).replace(/ Orb$/, '')) + '</b>' +
        (pct === null || unique ? '<span class="pcsim"></span>' : '<span class="pcsim" title="' + esc(_T('Сходство с вашим предметом')) + '"><i style="width:' + pct + '%"></i><em>' + pct + '%</em></span>') +
        '<span class="pcwhat">' + esc(x.base || '') + (note ? ' <small>' + esc(note) + '</small>' : '') + '</span><small class="pcage">' + (x.age === null ? '' : esc(fmtAge(x.age))) + '</small></li>';
    }).join('') + '</ul></details>' : '';
    // ---- conditions
    const on = new Set(r.searched || []), need = r.someNeed;
    const cond = c => { const lit = c.value === null || c.value === undefined, min = on.has(c.id) || (r.custom && c.on) ? PS.minOf(c, r.share) : lit ? null : PS.minOf(c, 0.9);
      const have = lit ? '' : _T('у вас ') + fmtNum(c.value) + (c.q20 ? _T(' при 20% качества (сейчас ') + fmtNum(c.q20.now) + ')' : '') + (c.note ? _T(', вкл. ') + c.note.amount + ' = 2 × ' + (c.note.plus === 'str' ? _T('Сила') : _T('Интеллект')) : '');
      return '<li><label><input type="checkbox" data-pcid="' + esc(c.id) + '"' + (on.has(c.id) || (r.custom && c.on) ? ' checked' : '') + '><span>' + esc(_T(c.label)) + '</span></label>' + (lit ? '' : '<input class="pcmin" type="number" step="any" data-pcmin="' + esc(c.id) + '" value="' + min + '" aria-label="' + esc(_T('Минимум: ') + _T(c.label)) + '">') + '<small>' + esc(have) + '</small></li>'; };
    const set = (r.conds || []).length ? '<details class="pcmore pcsum"' + (r.custom ? ' open' : '') + '><summary>' + esc(_T('Настроить поиск')) + '</summary><p class="muted small">' + esc(_T('Отмечено то, за что платят покупатели. Справа — минимум для поиска.')) + (need ? ' ' + esc(_T('Из остальных модов достаточно ') + need.need + _T(' из ') + need.of + '.') : '') + '</p><ul class="pcconds">' + r.conds.map(cond).join('') + '</ul>' +
      (r.canCategory ? '<label class="pcbase"><input type="checkbox" id="pcBase"' + (r.exactBase ? ' checked' : '') + '><span>' + esc(_T('Только такая же база: ') + (an.item.baseType || '')) + '</span></label>' : '') +
      '<div class="pcbtns"><button class="btn mini" id="pcApply">' + esc(_T('Искать с этими условиями')) + '</button>' + (r.custom ? '<button class="btn mini ghost" id="pcReset">' + esc(_T('Вернуть автоподбор')) + '</button>' : '') + '</div></details>' : '';
    // ---- notes
    const more = [];
    if (r.partial) more.push(_T('Трейд попросил подождать, поэтому поиск остановлен раньше. Показано то, что уже найдено.'));
    if (sm.sameSeller) more.push(_T('Несколько лотов одного продавца считаются один раз: убрано ') + sm.sameSeller + '.');
    if (sm.bait) more.push(_T('Подозрительно дешёвые лоты не учтены: ') + sm.bait + '.');
    if (sm.staleDropped) more.push(_T('Объявления старше ') + PC.STALE_DAYS + _T(' дн. не учтены: ') + sm.staleDropped + '.');
    if (sm.oldestDays !== null) more.push(_T('Возраст учтённых объявлений: ') + fmtAge(sm.newestDays) + ' – ' + fmtAge(sm.oldestDays) + '.');
    const fsl = !unique && an.strategies ? PC.freeSlots(an) : null;
    if (fsl && fsl.prefixes + fsl.suffixes > 0) more.push(_T('Свободные слоты (P ') + fsl.prefixes + ', S ' + fsl.suffixes + _T(') в поиске не учитываются: похожие предметы могут быть заполнены полностью, поэтому цена — ориентир.'));
    const plain = l => l.replace(/\(\s*-?\d+(?:\.\d+)?\s*-\s*-?\d+(?:\.\d+)?\s*\)/g, '');
    if (r.junkLeft && r.junkLeft.length) more.push(_T('Мусорные моды в поиск не включены: ') + r.junkLeft.map(plain).join('; ') + '.');
    if (r.addons && r.addons.length) more.push(_T('Добавки гибридных модов (идут вместе с защитой или уроном) в поиск не включены: ') + r.addons.map(plain).join('; ') + '.');
    if (r.skipped.length && !unique) more.push(_T('Не найдено среди статов трейда: ') + r.skipped.map(x => plain(_T(x))).join('; ') + '.');
    const plan = an.strategies ? an.strategies[an.recommended] : null;
    if (plan && plan.steps.some(s => s.kind === 'rune')) more.push(_T('Руна в оценке не учтена: после финального шага (Artificer\'s Orb + Greater Iron Rune) предмет стоит дороже.'));
    more.push(_T('Цена — середина пяти самых дешёвых подходящих лотов, по одному от продавца. Лига: ') + r.league + '.');
    more.push(_T('Это запрашиваемые цены продавцов на ') + new Date(r.fetchedAt || Date.now()).toLocaleString() + (r.cached ? _T(' (повтор из кэша)') : '') + _T(' — ориентир, а не гарантия продажи.'));
    const link = r.url || r.searchUrl;
    return '<div class="pctop"><div class="pchead">' + head + '</div>' + badge + '</div><p class="pcline">' + esc(parts.join(' · ')) + '</p>' + (hint ? '<p class="pchint">' + esc(hint) + '</p>' : '') +
      '<div class="pcbtns">' + (link ? '<a class="btn mini" href="' + esc(link) + '" target="_blank" rel="noopener noreferrer">' + esc(_T('Открыть поиск на трейде')) + '</a>' : '') +
      '<button class="btn mini ghost" id="priceAgain">' + esc(_T('Проверить снова')) + '</button></div>' + lots + set +
      '<details class="pcmore"><summary>' + esc(_T('Подробнее')) + '</summary><ul class="pcnotes">' + more.map(x => '<li>' + esc(x) + '</li>').join('') + '</ul></details>';
  }
  /** The player's own conditions from the card → one search with exactly them. */
  function customSearch() {
    const conds = {};
    for (const b of document.querySelectorAll('#priceBody [data-pcid]')) { const m = document.querySelector('#priceBody [data-pcmin="' + CSS.escape(b.dataset.pcid) + '"]'), v = m && m.value !== '' ? Number(m.value) : null; conds[b.dataset.pcid] = { on: b.checked, min: v !== null && isFinite(v) ? v : null }; }
    return { conds, exactBase: !!($('#pcBase') && $('#pcBase').checked) };
  }
  // No error text on the card (user request, 5.5.1): just "Price unavailable" and the same search on the trade site;
  // the reason stays in the tooltip and in trade-last-error.json for a bug report.
  function priceErrHTML(e) {
    const why = e.code === 'rate_limited' ? 'rate limited, retry in ' + (e.retryAfter || 60) + ' s' : (e.upstream ? 'HTTP ' + e.upstream + ' · ' : '') + (e.message || e.code || '');
    return '<div class="pchead" title="' + esc(String(why).slice(0, 300)) + '">Price unavailable</div><div class="pcbtns">' +
      (e.searchUrl ? '<a class="btn mini" href="' + esc(e.searchUrl) + '" target="_blank" rel="noopener noreferrer">' + esc(_T('Открыть поиск на трейде')) + '</a>' : '') +
      '<button class="btn mini ghost" id="priceAgain">' + esc(_T('Проверить снова')) + '</button></div>';
  }
  document.addEventListener('click', ev => {
    const id = ev.target && ev.target.id; if (!S.an) return;
    if (id === 'priceAgain') runPrice(S.an, true);
    else if (id === 'pcApply') { S.tradeCustom[S.an.item.fingerprint] = customSearch(); runPrice(S.an, true); }
    else if (id === 'pcReset') { delete S.tradeCustom[S.an.item.fingerprint]; runPrice(S.an, false); }
  });
  document.addEventListener('keydown', ev => { if (ev.key === 'Enter' && ev.target && ev.target.classList && ev.target.classList.contains('pcmin')) { const b = $('#pcApply'); if (b) b.click(); } });
  // a value typed into a condition means that the player wants it: tick it
  document.addEventListener('input', ev => { const t = ev.target; if (t && t.dataset && t.dataset.pcmin) { const b = document.querySelector('#priceBody [data-pcid="' + CSS.escape(t.dataset.pcmin) + '"]'); if (b) b.checked = true; } });

  function renderTarget(an) {
    const card = $('#targetCard');
    if (!an.profile || an.item.rarity === 'Unique') { card.classList.add('hidden'); return; }
    card.classList.remove('hidden');
    const tv = Advisor.targetView(an, currentPlan(an));
    const col = side => '<div class="tcol"><h3>' + side + 'es</h3>' + tv[side].map(s => {
      const tag = s.status === 'have' ? (s.tier ? 'T' + s.tier + (s.best && s.tier === s.best ? ' · max' : '') : _T('есть')) : s.status === 'add' ? (s.guaranteed ? _T('гарантировано') : _T('добавить')) : s.status === 'replace' ? _T('заменить') : s.status === 'keep' ? (s.category === null ? 'Reveal' : _T('вне цели')) : '';
      return '<div class="slot ' + esc(s.status) + '"><span class="dot"></span><span>' + esc(s.label === null || s.label === undefined ? 'Unrevealed' : s.label) + (s.text ? '<small>' + esc(s.text) + '</small>' : '') + '</span>' + (tag ? '<span class="tag ' + (s.guaranteed ? 'g' : '') + '">' + esc(tag) + '</span>' : '') + '</div>';
    }).join('') + '</div>';
    $('#target').innerHTML = col('Prefix') + col('Suffix');
    $('#targetNote').textContent = _T('Цель: ') + an.target.Prefix.length + ' Prefix + ' + an.target.Suffix.length + ' Suffix';
    const notes = Advisor.ilvlText(an);
    $('#ilvl').innerHTML = notes.length ? _T('<div class="ilvl"><b>Ограничения Item Level ') + esc(an.item.itemLevel) + '</b><br>' + notes.map(esc).join('<br>') + '</div>' : (an.pool ? '' : _T('<div class="ilvl">Пул модов для этой базы не загружен: тиры и ограничения iLvl не проверяются.</div>'));
  }

  function stepHTML(d, done, extra) {
    const names = d.components.filter(c => c.type !== 'place').map(c => (c.qty > 1 ? c.qty + '× ' : '') + c.name).join(' + ') || _T('Без валюты');
    const amount = d.components.filter(c => c.type !== 'place').map(c => c.qty + '× ' + c.name).join(', ') || '—';
    const place = d.components.filter(c => c.type === 'place').map(c => c.name).join(', ');
    const kindCls = ['desecrate', 'abyss_replace', 'reveal', 'light_annul'].includes(d.kind) ? ' abyssstep' : ['forgemark', 'reforge', 'upgrade'].includes(d.kind) ? ' forgestep' : '';
    const confirmBox = !done && d.confirm ? _T('<div class="lockwarn"><b>Требуется подтверждение.</b> ') + esc(d.risk) + (S.confirmed[d.n + ':' + d.kind] ? _T(' <span class="ok">Подтверждено.</span>') : ' <button class="btn mini confirmLock" data-key="' + esc(d.n + ':' + d.kind) + _T('">Подтверждаю риск</button>')) + '</div>' : '';
    const badges = done ? '' : (d.random ? _T('<span class="badge rnd">Случайно</span>') : '') + (d.decision ? _T('<span class="badge dec">Выбор</span>') : '') + (d.finishing ? _T('<span class="badge fin">Финал</span>') : d.optional ? _T('<span class="badge opt">Необязательно</span>') : '') + (d.conditional ? _T('<span class="badge cond">Если повезёт</span>') : '');
    const head = '<div class="stephead"><div class="icons">' + d.components.map(c => iconHTML(c)).join('') + '</div><div class="steptitle"><b>' + esc(d.title) + '</b><div class="names">' + esc(done ? (extra || names) : names + (place ? ' · ' + place : '')) + '</div></div>' + badges + '</div>';
    if (done) return '<article class="step done risk-low">' + '<span class="idx">✓</span>' + head + '</article>';
    // Compact card: action + short risk; everything else lives in «Why? / Details».
    const warn = d.condition ? '<p class="rndwarn">⚠ ' + esc(d.condition) + '</p>' : ''; // the RANDOM badge and the ⚠ line below already say the outcome is not guaranteed
    const sc = d.cost;
    const costTxt = !sc || !sc.lines.length ? '' : sc.cost !== null ? (sc.random ? _T('попытка: ') : '') + fmtC(sc.cost) + ' Chaos' : (sc.known > 0 ? '≥ ' + fmtC(sc.known) + ' Chaos · ' : '') + _T('цена неизвестна: ') + sc.unknown.join(', ');
    const chk = d.check ? '<div class="checkpt"><div><b>' + esc(d.after ? _T('Удача после перековки') : _T('Удача')) + '</b><ul>' + d.check.hits.slice(0, 4).map(h => '<li>' + esc(h.line) + ' <small>' + esc(h.tier === 1 ? 'T1' : _T('и выше') + ' · T1–T' + h.tier) + '</small></li>').join('') + (d.check.hits.length > 4 ? '<li class="more">+' + (d.check.hits.length - 4) + '</li>' : '') + '</ul>' + (d.check.any ? '<p class="alsohit"><b>' + esc(_T('Тоже хорошо: ')) + '</b>' + d.check.also.slice(0, 5).map(h => esc(h.line)).join('; ') + '</p>' : '') + '</div><div class="miss"><b>' + esc(_T('Мимо')) + '</b><p>' + esc(d.check.miss) + '</p></div>' + chanceHTML(d) + '</div>' : '';
    const seen = PCL.Profit.shown(d.check), chTxt = d.pos === 'later' && d.rowOdds && seen && seen.hi > 0 ? '<span class="stepodds" title="' + esc(_T('Оценка шанса удачи')) + '">' + esc(PCL.Odds.text(seen)) + '</span>' : '';
    const runTxt = d.run && d.run.total > 0 && d.pos === 'later' ? '<span class="steprun" title="' + esc(_T('Потрачено всего к концу этого шага')) + '">Σ ' + (d.run.exact ? '' : '≥ ') + fmtC(d.run.total) + ' c</span>' : '';
    const steer = d.steer && d.steer.text ? '<p class="steerline' + (d.steer.use ? ' on' : '') + '">' + esc(d.steer.text) + '</p>' : '';
    const short = (d.halt ? '<p class="haltline' + (d.halt.first ? ' first' : '') + '">' + esc(d.halt.text) + '</p>' : '') + '<p class="stepact">' + esc(d.action) + '</p><p class="stepshort' + (d.random ? ' rnd' : '') + '"><span class="riskdot ' + esc(d.riskLevel) + '"></span>' + (d.random ? '⚠ ' : '') + esc(d.short || '') + chTxt + (costTxt ? '<span class="stepcost">' + esc(costTxt) + '</span>' : '') + runTxt + '</p>' + (d.pos === 'later' ? '' : steer) + warn + chk;
    const det = d.pos === 'later' && steer ? [steer] : []; // a collapsed row keeps one line
    det.push(_T('<dl class="stepgrid"><dt>Количество</dt><dd>') + esc(amount) + _T('</dd><dt>Состояние</dt><dd class="state">') + esc(d.requiredState) + _T('</dd><dt>Причина</dt><dd>') + esc(d.reason) + _T('</dd><dt>Ожидается</dt><dd>') + esc(d.expected) + _T('</dd><dt>Риск</dt><dd class="riskt">') + esc(d.risk) + '</dd>' +
      (d.failures.length ? _T('<dt>Если неудача</dt><dd>') + d.failures.map(esc).join('<br>') + '</dd>' : '') + _T('<dt>Следующее</dt><dd class="state">') + esc(d.nextState) + _T('</dd><dt>Дальше</dt><dd>') + esc(d.next) + '</dd></dl>');
    if (d.exact) det.push('<p class="exact"><b>' + esc(d.exact) + '</b></p>');
    if (d.essenceCompare && d.essenceCompare.length) {
      const pr = prices(); const W = { rare_only: _T('только Rare'), crafted_limit: _T('уже есть crafted-мод'), group_present: _T('мод уже есть / запланирован'), side_full: _T('сторона заполнена'), low_value: _T('мало пользы для цели'), not_needed: _T('цель уже закрыта') };
      det.push('<div class="sectionlabel">' + esc(_T('Сравнение Essences')) + ' (' + d.essenceCompare.length + ')</div><table class="costtable"><tr><th></th><th>Essence</th><th>' + esc(_T('Гарантированный мод')) + '</th><th>' + esc(_T('Сторона')) + '</th><th>' + esc(_T('Польза')) + '</th><th>' + esc(_T('Цена, c')) + '</th><th>' + esc(_T('Итог')) + '</th></tr>' +
        d.essenceCompare.slice(0, 14).map(e => '<tr><td>' + iconHTML({ type: 'essence', id: e.id, name: e.name, icon: e.icon }) + '</td><td>' + esc(e.name) + '</td><td>' + esc(Advisor.label(e.category) + (e.range ? ' (' + (Array.isArray(e.range[0]) ? e.range.map(r => r.join('–')).join(', ') : e.range.join('–')) + ')' : '')) + '</td><td>' + esc(e.side) + '</td><td>' + e.weight + '</td><td>' + (typeof pr[e.id] === 'number' ? fmtC(pr[e.id]) : '—') + '</td><td>' + esc(d.components.some(c => c.id === e.id) ? _T('выбрано') : e.ok ? _T('можно') : (W[e.why] || e.why)) + '</td></tr>').join('') + '</table>');
    }
    if (d.orbWhy) det.push('<div class="sectionlabel">' + esc(_T('Normal / Greater / Perfect')) + '</div><p>' + esc(d.orbWhy) + '</p><table class="costtable"><tr><th>' + esc(_T('Вариант')) + '</th><th>' + esc(_T('Мин. уровень мода')) + '</th><th>' + esc(_T('Целевых в пуле')) + '</th><th>' + esc(_T('Итог')) + '</th></tr>' +
      d.orbRows.map(r => '<tr><td>' + esc(r.name) + '</td><td>' + (r.minLevel || '—') + '</td><td>' + (r.total === null ? '—' : r.targets + ' / ' + r.total) + '</td><td>' + esc(r.id === (d.components.find(c => c.type === 'currency') || {}).id ? _T('выбрано') : r.usable ? _T('можно') : ({ ilvl: _T('Item Level ниже'), loses_target: _T('теряет цели'), worse_share: _T('хуже доля целей'), empty: _T('пул пуст'), no_pool: _T('нет пула'), value_unknown: _T('ждёт цену предмета'), too_expensive: _T('слишком дорого') }[r.why] || '—')) + '</td></tr>').join('') + '</table><p class="muted">' + esc(_T('Greater / Perfect не гарантируют тир или конкретный мод: они только отсекают моды ниже минимального уровня.')) + '</p>');
    if (sc && sc.lines.length) det.push(_T('<div class="sectionlabel">Стоимость шага (Chaos)</div><table class="costtable">') + sc.lines.map(l => '<tr><td>' + esc(l.qty + '× ' + l.name) + '</td><td>' + (l.unit === null ? 'Price unavailable' : fmtC(l.unit) + ' c') + '</td><td><b>' + (l.cost === null ? '—' : fmtC(l.cost) + ' c') + '</b></td><td class="muted">' + esc(l.price ? (l.price.source === 'manual' ? _T('ваша цена') : l.price.source === 'definition' ? '1 Chaos = 1 Chaos' : l.price.source + ' · ' + fmtTime(l.price.fetchedAt) + (l.price.stale ? ' · STALE' : '')) : '') + '</td></tr>').join('') + '</table>' +
      (sc.random ? '<p class="muted">' + esc(_T('Это цена одной попытки. Expected cost unavailable — probability data missing (веса появления модов не опубликованы).')) + '</p>' : ''));
    if (d.patterns && d.patterns.length) det.push(_T('<div class="sectionlabel">Куда могут лечь моды</div><ul class="plain">') + d.patterns.map(p => '<li>' + esc(p) + '</li>').join('') + '</ul>');
    if (d.branches && d.branches.length) det.push(_T('<div class="sectionlabel">Исходы и следующий безопасный шаг</div><ul class="branches">') + d.branches.map(b => '<li class="br-' + esc(b.type) + '"><b>' + esc({ desired: _T('Нужный'), partial: _T('Частичный'), bad: _T('Плохой'), dead_end: _T('Тупик') }[b.type] || b.type) + ':</b> ' + esc(b.text) + '</li>').join('') + '</ul>');
    if (d.options && d.options.length) det.push(_T('<div class="sectionlabel">Способы замены (сравнение)</div><ol class="options">') + d.options.map(o => '<li><span class="icons">' + o.components.map(c => iconHTML(c)).join('') + '</span> ' + esc(o.text) + '</li>').join('') + '</ol>');
    if (d.omenSearch) det.push(omenTable(d.omenSearch));
    if (d.odds) det.push('<p>' + esc(d.odds) + '</p>');
    if (d.alternatives.length) det.push(_T('<p><b>Альтернативы:</b> ') + d.alternatives.map(esc).join('; ') + '</p>');
    return '<article class="step compact ' + esc(d.pos || 'now') + ' risk-' + esc(d.riskLevel) + kindCls + (d.random ? ' random' : '') + (d.conditional ? ' cond' : '') + '">' + confirmBox + '<span class="idx">' + esc(d.n) + '</span>' + head + short +
      '<details class="stepmore"><summary>' + esc(d.pos === 'later' ? _T('Детали') : _T('Почему? / Детали')) + '</summary>' + det.join('') + '</details><button type="button" class="asstep" data-asstep="' + esc(d.n) + '"></button></article>'; // labelled and handled by assistant-ui.js
  }

  /** Estimated chance of the step and the price rise a hit must bring for it to pay (6.1.0). */
  const oneIn = p => { const a = Math.max(1, Math.round(1 / p.hi)), b = p.lo > 0 ? Math.max(1, Math.round(1 / p.lo)) : null; return b === null || a === b ? String(a) : a + '–' + b; };
  // one unit for both ends: "20–126 Chaos", "1.2–3 Divine"
  const moneySpan = (a, b, book) => { if (b === null || b <= a * 1.05) return money(a, book); const D = book && book.chaosPerDivine; return D && a >= D ? fmtNum(a / D) + '–' + fmtNum(b / D) + ' Divine' : fmtNum(a) + '–' + fmtNum(b) + ' Chaos'; };
  function chanceHTML(d) {
    const c = d.check && d.check.chance, any = d.check && d.check.any; if (!c || !((any || c).hi > 0)) return '';
    const pb = d.payback, book = S.priceClient.book();
    return '<div class="chance"><b>' + esc(PCL.Odds.text(any || c)) + '</b> <span>' + esc(any ? _T('шанс, что среди трёх вариантов будет что-то полезное') : oneIn(c) === '1' ? _T('шанс удачи') : _T('шанс удачи, примерно 1 из ') + oneIn(c)) + '</span>' +
      (any && c.hi > 0 ? '<span class="chbest">' + esc(PCL.Odds.text(c) + _T(' — лучший из них: ') + d.check.hits.slice(0, 2).map(h => h.line).join('; ')) + '</span>' : '') +
      (pb ? '<span class="pay' + (pb.pays === false ? ' down' : '') + '">' + esc(pb.pays === false ? _T('Не окупается: удача должна добавить к цене не меньше ') + money(pb.lo, book) + _T(', а весь план даёт меньше.') : _T('Окупается, если удача добавит к цене ') + moneySpan(pb.lo, pb.hi, book) + _T(' или больше.')) + '</span>' : '') +
      '<small>' + esc(c.equal ? _T('Оценка: варианты Reveal считаются равновероятными.') : _T('Оценка по весам модов, которые измерило сообщество. GGG их не публикует.')) + '</small></div>';
  }
  function omenTable(os) {
    const sides = r => !r.feasible ? _T('невозможно') : r.redundant ? _T('лишний Omen') : r.sameSideRisk ? _T('могут лечь на одну сторону') : r.guaranteedSides ? _T('гарантированы') : _T('случайны');
    return '<div class="omentable"><div class="sectionlabel">Omen Combination Search · ' + (os.mode === 'cost' ? _T('Cost-Aware (по вашим ценам)') : 'Resource Efficiency') + _T('</div><table><tr><th>Вариант</th><th>Omens</th><th>Orbs</th><th>Применений</th><th>Добавит</th><th>Стороны</th></tr>') +
      os.rows.map(r => '<tr class="' + (r.id === os.best ? 'best' : '') + (r.feasible && !r.redundant ? '' : ' off') + '"><td>' + esc(r.label) + (r.inferred ? _T(' <small>(по симметрии)</small>') : '') + (r.issues.length ? '<small class="iss">' + esc(r.issues[0]) + '</small>' : '') + '</td><td>' + r.omens + '</td><td>' + r.orbs + '</td><td>' + r.ops + '</td><td>' + r.adds + '</td><td>' + sides(r) + '</td></tr>').join('') +
      _T('</table><p class="muted">Вероятность точной комбинации неизвестна (нет весов появления). Сравнение — по контролю сторон и ресурсам. ') + (os.costNote ? esc(os.costNote) : '') + '</p></div>';
  }
  function completedSteps() {
    if (!S.rev) return [];
    return store.list().filter(r => r.lineage === S.rev.lineage && r.seq <= S.rev.seq && r.actual && r.actual.verdict !== 'unexpected');
  }

  /** Plan cost in Chaos + Budget Manager (inside the plan card; details collapsed unless over budget). */
  function costBlock(an, key, plan, cost, book, bud) {
    const lim = { total: bud.total, perRoute: bud.perRoute };
    const alts = ['optimal', 'safe', 'high'].filter(k => k !== key && an.strategies[k]).map(k => {
      const c = Prices.planCost(an.strategies[k], book, manualPrices(), bud.inventory);
      const mine = Prices.finalTargets(plan), theirs = new Set(Prices.finalTargets(an.strategies[k]));
      return { key: k, name: Advisor.describeStrategy(k, an.strategies[k]).name, cost: c, reachesFull: an.strategies[k].reachesFull, lost: mine.filter(t => !theirs.has(t)).map(t => { const [side, cat] = t.split(':'); return Advisor.label ? Advisor.label(cat) + ' (' + side + ')' : cat + ' (' + side + ')'; }) };
    });
    const b = Prices.budget(cost, lim, alts);
    const any = cost.resources.length > 0;
    const head = !any ? '' : '<div class="costline"><b>' + esc(_T('Стоимость плана: ')) + (cost.marketValue > 0 || cost.complete ? fmtC(cost.marketValue) + ' Chaos' : 'Price unavailable') + '</b>' +
      (cost.divine !== null && cost.marketValue > 0 ? ' <span class="subtle">≈ ' + fmtC(cost.divine) + ' Divine</span>' : '') +
      (!cost.complete ? ' <span class="warnpill">' + esc(_T('без цены: ') + cost.unknown.length) + '</span>' : '') +
      (book.stale ? ' <span class="warnpill">STALE</span>' : '') +
      (b.limit !== null ? ' <span class="' + (b.over ? 'warnpill' : b.uncertain ? 'warnpill' : 'okpill') + '">' + esc(b.over ? _T('сверх бюджета на ') + fmtC(-b.remaining) + ' c' : b.uncertain ? _T('бюджет: нельзя подтвердить') : _T('в бюджете, остаток ') + fmtC(b.remaining) + ' c') + '</span>' : '') + '</div>';
    const rows = cost.resources.map(r => '<tr><td>' + esc(r.name) + '</td><td>' + r.qty + '</td><td><input class="num inv" type="number" min="0" step="1" data-id="' + esc(r.id) + '" value="' + (bud.inventory && bud.inventory[r.id] ? bud.inventory[r.id] : '') + '" placeholder="0" aria-label="' + esc(_T('есть у вас: ') + r.name) + '"></td><td>' + (r.unit === null ? 'Price unavailable' : fmtC(r.unit)) + '</td><td>' + (r.value === null ? '—' : fmtC(r.value)) + '</td><td>' + (r.purchase === null ? '—' : fmtC(r.purchase)) + '</td></tr>').join('');
    const shares = b.shares.map(x => esc(x.name) + ' ' + Math.round(x.share * 100) + '%').join(' · ');
    const altHtml = (b.over || b.uncertain) ? (b.alternatives.length ? '<div class="sectionlabel">' + esc(_T('Маршруты в пределах бюджета (цели не меняются автоматически)')) + '</div><ul class="plain">' + b.alternatives.map(a => '<li><b>' + esc(a.name) + '</b> — ' + fmtC(a.cost) + ' c' + (a.lost.length ? ' · ' + esc(_T('потеряете: ') + a.lost.join(', ')) : ' · ' + esc(_T('те же цели'))) + (a.reachesFull ? '' : ' · ' + esc(_T('не до цели'))) + '</li>').join('') + '</ul>' : '<p class="muted">' + esc(_T('Нет маршрута, который укладывается в бюджет с известными ценами.')) + '</p>') : '';
    const det = '<details class="budget" id="budgetBox"' + (b.over ? ' open' : '') + '><summary>' + esc(_T('Бюджет и запасы')) + '</summary>' +
      '<div class="budgetctl"><label>' + esc(_T('Общий лимит (Chaos)')) + ' <input class="num" id="budTotal" type="number" min="0" step="1" value="' + (bud.total ?? '') + '"></label><label>' + esc(_T('Лимит на предмет / маршрут (Chaos)')) + ' <input class="num" id="budRoute" type="number" min="0" step="1" value="' + (bud.perRoute ?? '') + '"></label></div>' +
      (any ? '<table class="costtable"><tr><th>' + esc(_T('Ресурс')) + '</th><th>' + esc(_T('Нужно')) + '</th><th>' + esc(_T('Есть')) + '</th><th>' + esc(_T('Цена, c')) + '</th><th>' + esc(_T('Стоимость, c')) + '</th><th>' + esc(_T('Докупить, c')) + '</th></tr>' + rows + '</table>' +
        '<p>' + esc(_T('Рыночная стоимость расходуемого: ')) + '<b>' + fmtC(cost.marketValue) + ' c</b>' + esc(_T(' · докупить с учётом запасов: ')) + '<b>' + fmtC(cost.additionalPurchase) + ' c</b>' + (cost.purchaseComplete ? '' : ' + ' + esc(cost.purchaseUnknown.join(', '))) + '</p>' +
        (shares ? '<p class="muted">' + esc(_T('Основные затраты: ')) + shares + '</p>' : '') : '') +
      altHtml +
      '<p class="muted">' + esc(_T('Сумма — по ценам выбранной лиги для успешных исходов. Ваши запасы не бесплатны: они считаются по рыночной цене. ')) + (cost.randomSteps ? esc(_T('Случайных шагов: ') + cost.randomSteps + _T(' — Expected cost unavailable — probability data missing; это не гарантированная сумма.')) : '') + '</p>' +
      '<p class="muted">' + esc(book.sets.length ? 'poe.ninja · ' + (book.league || '') + ' · ' + fmtTime(book.oldest) + (book.oldest !== book.newest ? ' – ' + fmtTime(book.newest) : '') : _T('Рыночных цен нет — используются только ваши цены.')) + '</p></details>';
    return head + det;
  }
  function catalystBlock(an, book) {
    const O = root.PCL.Optimizer;
    const ca = O.catalystAdvice(an, name => { const e = Prices.lookup(book, name); return e && e.chaos !== null ? e.chaos : null; });
    if (!ca.supported) return '';
    const rows = ca.rows.filter(r => r.matched.length).slice(0, 6).map(r => '<tr><td>' + iconHTML({ type: 'currency', id: r.id, name: r.name, icon: r.icon }) + '</td><td>' + esc(r.name) + '</td><td>' + esc(r.tag) + '</td><td>' + r.matched.length + ' / ' + r.matchedValuable.length + '</td><td>' + r.units + '</td><td>' + (r.price === null ? '—' : fmtC(r.price * r.units)) + '</td></tr>').join('');
    const best = ca.best ? _T('Для финального усиления: ') + ca.best.name + _T(' (моды с тегом ') + ca.best.tag + ')' : _T('Ни один Catalyst не усиливает ценные моды этого предмета.');
    const hints = Advisor.jewelHints(an, prices());
    return (hints.length ? '<div class="jewelhints"><div class="sectionlabel">' + esc(_T('Ещё можно усилить')) + '</div><ul class="plain">' + hints.map(h => '<li>' + esc(h.text) + '</li>').join('') + '</ul></div>' : '') +
      '<details class="budget"><summary>Catalyst · ' + esc(best) + '</summary>' +
      (ca.currentQuality ? '<p>' + esc(_T('Сейчас: Quality (') + ca.currentQuality.type + ') ' + (ca.currentQuality.value || 0) + _T('%. Новый Catalyst заменит этот тип quality, а не добавится к нему.')) + '</p>' : '') +
      (rows ? '<table class="costtable"><tr><th></th><th>Catalyst</th><th>' + esc(_T('Тег')) + '</th><th>' + esc(_T('Моды / ценные')) + '</th><th>' + esc(_T('Штук, не больше')) + '</th><th>' + esc(_T('Всего, c')) + '</th></tr>' + rows + '</table>' : '') +
      '<p class="muted">' + esc(_T('Один Catalyst даёт 1% качества, иногда 2%. Штуки и цена — по максимуму, на деле часто уходит меньше.')) + '</p>' +
      (ca.catalysing ? '<p>' + esc('Omen of Catalysing Exaltation' + _T(': следующий Exalted Orb тратит всё качество, а моды этого типа выпадают примерно в ') + Math.round(ca.catalysing.coefficient * 10) / 10 + _T(' раза чаще (оценка Craft of Exile). План сравнивает это по ценам сам; для финального усиления качество наносят заново.')) + '</p>' : '') +
      (ca.preview && ca.preview.ok && ca.preview.rows.length ? '<p>' + esc(_T('При ') + ca.preview.quality.value + _T('% качества (') + ca.best.name + '): ' + ca.preview.rows.map(r => r.before.join('/') + ' → ' + r.after.join('/')).join('; ') + _T(' (округление вниз — оценка).')) + '</p>' : '') +
      (ca.maxQuality && ca.maxQuality.extra ? '<p class="muted">' + esc(_T('Максимум качества: ') + ca.maxQuality.value + '% (' + ca.maxQuality.from.join(', ') + ').') + '</p>' : '') +
      (ca.unknownTags ? '<p class="muted">' + esc(_T('У ') + ca.unknownTags + _T(' модов теги неизвестны (нет семьи в данных).')) + '</p>' : '') + '</details>';
  }

  function wireBudget(an, key) {
    const upd = f => { const b = budgetState(); f(b); saveBudget(b); renderPlan(an); wireIcons($('#planCard')); const box = $('#budgetBox'); if (box) box.open = true; };
    const num = v => v === '' ? undefined : Math.max(0, Number(v));
    const t = $('#budTotal'), r = $('#budRoute');
    if (t) t.addEventListener('change', () => upd(b => { b.total = num(t.value); }));
    if (r) r.addEventListener('change', () => upd(b => { b.perRoute = num(r.value); }));
    document.querySelectorAll('#budgetBox .inv').forEach(i => i.addEventListener('change', () => upd(b => { b.inventory = b.inventory || {}; const v = num(i.value); if (v) b.inventory[i.dataset.id] = Math.floor(v); else delete b.inventory[i.dataset.id]; })));
  }

  const NOROUTE = {
    parse_error: _T('текст предмета не разобран.'), ambiguous_sides: _T('стороны модов неоднозначны — скопируйте предмет через Ctrl+Alt+C.'), unique: _T('уникальные предметы не крафтятся в обычном режиме.'),
    corrupted: _T('Corrupted-предмет нельзя модифицировать.'), no_profile: _T('для этого класса нет профиля крафта.'), no_pool: _T('пул модов этой базы не загружен в активные данные.'),
    complete: _T('предмет уже соответствует цели.'), no_valid_route: _T('ни один маршрут не прошёл проверку.')
  };
  const CHECK_LABEL = { A: _T('состояние предмета'), B: _T('допустимость действий'), C: _T('слоты и стороны'), D: _T('доступность модов'), E: _T('доказательность правил'), F: _T('запрещённые рецепты') };
  function renderPlan(an) {
    const card = $('#planCard'); card.classList.remove('hidden');
    const hv = haltOf(an), hide = !!hv && !!halted(an), hb = $('#haltBox'); card.classList.toggle('halted', hide); hb.className = 'haltbox' + (hv ? hide ? '' : ' open' : ' hidden');
    hb.innerHTML = !hv ? '' : hide ? haltHTML(an, hv) : '<p>' + esc(_T('План показан по вашей просьбе. Для продажи этот предмет лучше дальше не крафтить.')) + '</p><button class="btn mini ghost" type="button" data-halt="0">' + esc(_T('Скрыть план')) + '</button>';
    const hbtn = hb.querySelector('[data-halt]'); if (hbtn) hbtn.addEventListener('click', () => goOn(hbtn.dataset.halt === '1'));
    if (!an.canPlan) {
      $('#tabs').innerHTML = ''; $('#totals').innerHTML = '';
      $('#timeline').innerHTML = _T('<div class="empty">План не строится: ') + esc(an.blocked.map(b => b.text).join(' ') || _T('недостаточно данных.')) + (an.completion.grade === 'CAPACITY_LIMITED' ? '<br><b>CAPACITY LIMITED:</b> ' + esc(an.completion.lockedReason || '') + _T(' Текущее количество модов — окончательное.') : '') + '</div>';
      if (an.noRoute) $('#timeline').insertAdjacentHTML('beforeend', '<p class="muted small" id="noRoute">' + esc(_T('Причина: ') + (NOROUTE[an.noRoute.code] || an.noRoute.text)) + '</p>');
      $('#planNote').textContent = 'BLOCKED'; return;
    }
    const key = an.recommended;
    $('#tabs').innerHTML = an.revealOnly ? '' : ['optimal', 'safe', 'high'].map(k => {
      const sd = Advisor.describeStrategy(k, an.strategies[k]);
      return '<button class="tab ' + (k === key ? 'on' : '') + '" role="tab" aria-selected="' + (k === key) + '" data-k="' + k + '"><b>' + esc(sd.name) + (k === an.autoRecommended ? _T(' <span class="rec">· рекомендован</span>') : '') + '</b><span>' + esc(sd.short + (sd.usesAbyss ? ' · Abyss' : '') + ' · ' + (sd.reachesFull ? _T('итог ') + sd.final : _T('не доходит до цели'))) + '</span></button>';
    }).join('');
    $('#tabs').querySelectorAll('.tab').forEach(b => b.addEventListener('click', () => { S.strategy = b.dataset.k; recompute(); }));
    const plan = an.strategies[key], sd = Advisor.describeStrategy(key, plan);
    $('#totals').innerHTML = ''; let adv = '<p class="muted">' + esc(sd.desc) + '</p><div class="totmore"><div class="sectionlabel">' + _T('Ресурсы и попытки') + '</div>' + _T('<br>Ресурсы при удачных исходах: <b>') + esc(sd.totals) + _T('</b> · случайных шагов: ') + sd.randomSteps + _T(' · с удалением: ') + sd.removalSteps + _T('<br>Ожидаемое число попыток в игре: Unknown (веса PoE 2 не опубликованы). Модельная оценка — в Симуляторе. Divine Orb в план не входит.') + '</div>';
    const done = completedSteps().map(r => stepHTML({ n: '', kind: 'done', title: r.actual.step || r.performed || _T('Шаг'), components: [], riskLevel: 'low', alternatives: [] }, true, (r.actual.verdict === 'off_target' ? _T('нецелевой исход') : _T('по плану')) + _T(' · ревизия #') + r.seq)).join('');
    const book = S.priceClient.book(), manual = manualPrices(), bud = budgetState();
    const cost = Prices.planCost(plan, book, manual, bud.inventory);
    const costBy = new Map(cost.steps.map(c => [c.n, c]));
    const ec = PCL.Profit.economics({ cost }), runBy = new Map(ec.steps.map(x => [x.n, x]));
    const nowIdx = Math.max(0, plan.steps.findIndex(x => !x.optional)); let split = false; const vi = hv ? null : PCL.Profit.invest(an), stopAt = vi && vi.stop && !vi.stop.now ? vi.stop : null; const cap = (economicsOf(an) || {}).cap;
    const steps = plan.steps.map((st, i) => {
      const d = Advisor.describeStep(st, an); d.cost = costBy.get(st.n) || null; d.run = runBy.get(st.n) || null; d.pos = i === nowIdx ? 'now' : 'later'; d.check = PCL.Profit.checkpoint(st, an);
      // The money goes into the marks, the luck comes at the bench: the mark step shows the odds and the payback of its Reforging.
      let paid = d.cost ? d.cost.cost : 0;
      if (/mark$/.test(st.kind)) {
        let j = i + 1; while (plan.steps[j] && /mark$/.test(plan.steps[j].kind)) { const c = costBy.get(plan.steps[j].n); paid = paid === null || !c || c.cost === null ? null : paid + c.cost; j++; }
        if (plan.steps[j] && plan.steps[j].kind === 'reforge') { d.check = PCL.Profit.checkpoint(plan.steps[j], an); d.after = !!d.check; }
      }
      d.rowOdds = !d.after && !(st.kind === 'desecrate' && plan.steps[i + 1] && plan.steps[i + 1].kind === 'reveal'); // the row of the resolving step shows it
      if (d.check && an.item.rarity === 'Rare') d.payback = PCL.Profit.payback(paid, PCL.Profit.shown(d.check), cap);
      const sep = d.conditional && !split ? '<div class="stepsplit"><span>' + esc(_T('Дальше — только если шаг выше удался. Иначе вставьте предмет: план перестроится.')) + '</span></div>' : '';
      if (d.conditional) split = true;
      if (stopAt && i >= stopAt.at && !st.finishing) d.halt = { first: i === stopAt.at, text: stopAt.why === 'light' ? _T('Остановитесь перед этим шагом: он почти никогда не окупается.') : stopAt.why === 'marks' ? _T('Остановитесь перед этим шагом: слабых модов много, метки дороже пользы. Сначала узнайте цену.') : _T('Дальше — только если до этого выпал сильный мод. Иначе остановитесь здесь.') };
      return sep + stepHTML(d, false);
    }).join('');
    const finished = !plan.steps.some(s => !s.optional);
    const planNotes = (plan.notes || []).filter(n => n.text).map(n => '<div class="notice inline">' + esc(n.text) + '</div>').join('');
    $('#timeline').innerHTML = done + steps + planNotes + (finished && !planNotes && !an.selfServe && !plan.steps.some(x => x.dear) ? '<div class="empty">' + (plan.steps.some(x => x.kind === 'replace_options') ? _T('Предмет 6/6 — Best Available. Замена слабого мода выше — только по вашему решению.') : an.completion.grade === 'BEST_AVAILABLE' ? _T('Стратегия «') + esc(sd.name) + _T('» не предлагает рациональной замены нецелевых модов — это Best Available 6/6. Optimal/High показывают варианты замены.') : (an.completion.grade === 'GOALS_MET' ? _T('Цели билда выполнены: обязательных шагов нет, свободные слоты — по желанию.') : _T('Предмет завершён: обязательных шагов нет. Числовую оптимизацию (Divine Orb) можно проверить в Эмуляторе.'))) + '</div>' : '');
    $('#planNote').textContent = sd.name + ' · #' + S.rev.seq;
    const val = plan.validation;
    if (val) {
      $('#timeline').insertAdjacentHTML('afterbegin', '<div class="routestatus" id="routeStatus"><span class="rc ' + esc(val.routeClass.toLowerCase()) + '">' + esc(val.routeClass.replace(/_/g, ' ')) + '</span>' +
        (an.switchedByValidation ? ' <span class="subtle">' + esc(_T('рекомендация заменена: исходный маршрут не прошёл проверку')) + '</span>' : '') + '</div>');
      adv += '<details class="budget" id="validationBox"><summary>' + esc(_T('Проверка маршрута (A–F): ')) + esc(val.routeClass) + '</summary><ul class="checks">' +
        ['A', 'B', 'C', 'D', 'E', 'F'].map(c => '<li>' + (val.checks[c] && val.checks[c].ok ? '✓' : '✗') + ' ' + esc(c + ' · ' + CHECK_LABEL[c]) + (val.checks[c] && val.checks[c].notes.length ? ' — ' + esc(val.checks[c].notes.join('; ')) : '') + '</li>').join('') + '</ul>' +
        '<p class="muted">' + esc(_T('Доказательность шагов: ')) + val.evidence.map(e => esc('#' + e.n + ' ' + e.kind + ' ' + e.status + (e.optional ? '*' : ''))).join(' · ') + '</p></details>';
    }
    const ss = an.selfServe;
    if (ss) {
      const mt = i => '«' + (an.item.mods[i] ? an.item.mods[i].lines[0] : '?') + '»';
      const ic = list => '<span class="forgeicons">' + list.map(x => iconHTML({ type: 'forge', id: x.id, name: x.name, icon: x.icon })).join('') + '</span>';
      $('#timeline').insertAdjacentHTML('beforeend', '<div class="selfserve" id="selfServe"><b>' + esc(_T('Предмет хороший — автоматически ничего не удаляется.')) + '</b>' +
        (ss.conditional.length ? '<p>' + esc(_T('Если какой-то мод вам не нужен (например ') + ss.conditional.slice(0, 2).map(mt).join(', ') + _T('), замените его сами: ')) + ic(ss.marks) + esc(_T(' Forgemark — вы сами выбираете мод → Varric\'s Reforging Bench → случайный Fractured-мод той же стороны (результат не гарантирован).')) + '</p>' +
          '<p class="muted small">' + esc((ss.pending ? _T('На предмете уже есть Forgemark: добавьте остальные метки ДО Reforging. ') : '') + _T('Меток можно поставить сколько угодно, Reforging — один раз; после него новые Forgemark невозможны.')) + '</p>' : '') +
        (ss.upgradable.length && ss.upgrades.length ? '<p>' + ic(ss.upgrades) + esc(_T(' Upgrading Forgemark поднимет тир на 1: ') + ss.upgradable.map(u => mt(u.index) + ' T' + u.tier + ' → T' + (u.tier - 1)).join(', ') + '.') + '</p>' : '') +
        '<p class="muted small">' + esc(_T('Мод, который должен остаться навсегда, отметьте LOCKED в карточке предмета.')) + '</p></div>');
    }
    const pe = an.perfectEssences && an.perfectEssences.rows && an.perfectEssences.rows.filter(r => r.id);
    if (pe && pe.length) adv += '<details class="budget" id="perfectEss"><summary>' + esc(_T('Perfect Essences для этого предмета')) + ' (' + pe.length + ')</summary><table class="costtable"><tr><th>Essence</th><th>' + esc(_T('Мод')) + '</th><th>' + esc(_T('Под риском')) + '</th><th>Omen</th></tr>' +
      pe.map(r => '<tr><td>' + esc(r.name) + '</td><td>' + esc(r.text + ' (' + r.side + ')') + '</td><td>' + (r.ok ? r.atRisk.length + ' — ' + esc(r.atRisk.map(i => (an.item.mods[i] || { lines: ['?'] }).lines[0]).join(' · ')) : esc(r.code === 'group_conflict' ? _T('группа уже есть') : _T('нечего удалять'))) + '</td><td>' + esc(r.omen ? Data.omen(r.omen).name : '—') + '</td></tr>').join('') +
      '</table><p class="muted">' + esc(_T('Perfect Essence удаляет один случайный модификатор (Removes one random modifier) — это не безопасное улучшение. Talismans для Perfect Essence of Battle: источники расходятся — автоматически не предлагается.')) + '</p></details>';
    const rs = Advisor.routeSummary(plan);
    if (rs) adv += ('<div class="routeline"><span class="' + (rs.abyssUsed ? 'okpill' : 'mutedpill') + '">Abyss</span> ' + esc(rs.abyss) + '</div>' +
      '<details class="budget"><summary>' + esc(_T('Сравнение маршрутов')) + ' (' + rs.routes.length + ')' + (rs.alternative ? ' · ' + esc(_T('запасной: ') + rs.alternative) : '') + '</summary>' +
      '<ol class="routes">' + rs.routes.map(r => '<li' + (r.chosen ? ' class="chosen"' : '') + '><b>' + esc(r.label) + (r.chosen ? _T(' — выбран') : '') + '</b><br><span class="muted">' + esc(r.metrics) + '</span><br>' + esc(r.steps.join(' → ')) + '</li>').join('') + '</ol>' +
      (rs.sides.length ? '<p class="muted">' + esc((rs.bone ? rs.bone + ' · ' : '') + rs.sides.join(' · ')) + '</p>' : '') +
      '<p class="muted">' + esc(_T('Сравниваются полные последовательности: риск для KEEP-модов → блокировка стороны → 6/6 и число целей → шаги без целей в пуле → выбор 1 из 3 → стоимость. Если основной маршрут не удался — вставьте предмет: план пересчитается по факту.')) + '</p></details>');
    $('#totals').insertAdjacentHTML('beforeend', costBlock(an, key, plan, cost, book, bud) + catalystBlock(an, book));
    wireBudget(an, key);
    $('#timeline').querySelectorAll('.confirmLock').forEach(b => b.addEventListener('click', () => { S.confirmed[b.dataset.key] = true; renderPlan(S.an); wireIcons($('#planCard')); toast(_T('Риск для LOCKED-мода подтверждён')); }));
    const om = _T('<div class="optbar"><label>Сравнение Omens <select id="optMode" class="select mini"><option value="auto"') + (S.optMode === 'auto' ? ' selected' : '') + '>' + esc(_T('Прибыль — по ценам рынка и цене самого предмета')) + _T('</option><option value="resource"') + (S.optMode === 'resource' ? ' selected' : '') + _T('>Resource Efficiency — меньше ресурсов и применений</option><option value="cost"') + (S.optMode === 'cost' ? ' selected' : '') + _T('>Cost-Aware — по введённым ценам</option></select></label>') +
      (S.optMode === 'cost' ? _T('<span class="subtle">Цены вводятся в Симуляторе или Batch Simulator; без цен сравнение идёт по количеству ресурсов.</span>') : '') + '</div>' +
      (S.route ? '<div class="routebanner">' + esc(_T('Вы идёте по своему маршруту ')) + '<b>' + esc(S.route.id + ' «' + S.route.name + '»') + '</b>' + _T(' — шаг ') + Math.min(S.route.pos + 1, S.route.steps.length) + _T(' из ') + S.route.steps.length + '. <button class="btn mini ghost" id="dropRoute">' + esc(_T('Вернуться к обычному плану')) + '</button></div>' : '');
    const omEnd = om.indexOf('</div>') + 6; // optbar → Advanced; a What-If route banner stays visible
    adv = om.slice(0, omEnd) + adv;
    $('#totals').insertAdjacentHTML('afterbegin', om.slice(omEnd));
    $('#totals').insertAdjacentHTML('beforeend', '<details class="advanced" id="planAdvanced"><summary>' + esc(_T('Подробнее: стратегия, маршруты, Omens')) + '</summary>' + adv + '</details>');
    $('#optMode').addEventListener('change', e => { S.optMode = e.target.value; savePrefs(); recompute(); });
    if ($('#dropRoute')) $('#dropRoute').addEventListener('click', () => { S.route = null; render(); toast(_T('Снова обычный план')); });
  }

  // ------------------------------------------------------------------ ABYSS CRAFTING
  function renderAbyss(an) {
    const card = $('#abyssCard'), item = an.item;
    const bones = Data.bonesFor(item.itemClass, item.itemLevel);
    if (!bones.length || item.rarity === 'Unique') { card.classList.add('hidden'); return; }
    card.classList.remove('hidden');
    const plan = currentPlan(an);
    const abyssSteps = plan ? plan.steps.filter(s => ['desecrate', 'abyss_replace', 'reveal'].includes(s.kind)) : [];
    const des = item.desecration;
    const stage = des.unrevealed.length ? 'reveal' : des.revealed.length ? 'done' : des.mark.length ? 'mark' : 'none';
    // Collapsed by default; opens on its own only while an Abyss action is in progress on the pasted item or in the chosen plan.
    // 6.0.0: opens by itself when Abyss is the CURRENT step, not when it is somewhere later in the plan
    const curStep = plan && plan.steps.find(s => !s.optional);
    card.open = stage === 'reveal' || stage === 'mark' || !!(curStep && abyssSteps.includes(curStep));
    const boneCards = bones.map(b => {
      const chk = Emulator.desecrateCheck(item, { bone: b.id });
      const inPlan = abyssSteps.some(s => s.components.some(c => c.id === b.id));
      return '<div class="bone ' + (chk.ok ? 'ok' : 'no') + (inPlan ? ' inplan' : '') + '">' + iconHTML({ name: b.name, icon: b.icon, qty: 1 }) + '<div><b>' + esc(b.name) + '</b><small>' + esc(b.maxItemLevel ? 'iLvl ≤ ' + b.maxItemLevel : b.minModLevel ? _T('мод ≥ ') + b.minModLevel : _T('без ограничений')) + '</small><small class="' + (chk.ok ? 'okt' : 'errt') + '">' + esc(chk.ok ? (inPlan ? _T('в плане') : _T('совместима')) : chk.reason) + '</small></div></div>';
    }).join('');
    const stages = ['Bone', 'Unrevealed', 'Well of Souls', _T('Выбран')];
    const active = stage === 'none' || stage === 'mark' ? 0 : stage === 'reveal' ? 2 : 3;
    const stageBar = '<div class="stages">' + stages.map((t, i) => '<span class="' + (i < active ? 'past' : i === active ? 'now' : '') + '">' + esc(t) + '</span>').join('') + '</div>';
    let planInfo = '';
    if (abyssSteps.length && !abyssSteps.some(s => s.kind !== 'reveal')) {
      const rv = abyssSteps[0];
      planInfo = _T('<div class="abyssplan"><b>Следующий шаг ') + rv.n + ':</b> Reveal at the Well of Souls (' + esc(rv.side) + _T('). Desecration ещё не завершена.') +
        '<br>Omen of Abyssal Echoes: ' + (rv.echoes ? _T('в плане — один повторный набор вариантов') : _T('по желанию — даст один повторный набор, если все 3 варианта плохие')) +
        (rv.wanted && rv.wanted.length ? _T('<br>Цели для выбора: ') + esc(rv.wanted.map(L).join(', ')) : '') + '</div>';
    } else if (abyssSteps.length) {
      const d0 = abyssSteps.find(s => s.kind !== 'reveal') || abyssSteps[0];
      const omen = d0.components.filter(c => c.type === 'omen');
      planInfo = _T('<div class="abyssplan"><b>В плане:</b> шаг ') + d0.n + ' — ' + esc(d0.components.map(c => c.name).join(' + ')) + (abyssSteps.find(s => s.kind === 'reveal') ? _T(', затем шаг ') + abyssSteps.find(s => s.kind === 'reveal').n + ' — Reveal at the Well of Souls' : '') + '.' +
        _T('<br>Активный Omen: ') + esc(omen.length ? omen.map(o => o.name).join(', ') : _T('не нужен (открыта одна сторона)')) +
        _T('<br>Ожидаемый Desecrated-мод: ') + esc(d0.side || '—') + (d0.wanted && d0.wanted.length ? _T(' · цели: ') + d0.wanted.map(L).join(', ') : '') + (d0.odds && d0.odds.total !== undefined ? _T(' · кандидатов ') + d0.odds.total + _T(' семейств, целевых ') + d0.odds.targets : '') +
        (d0.kind === 'abyss_replace' ? _T('<br><span class="errt">Предмет заполнен: кость удалит СЛУЧАЙНЫЙ ') + esc(d0.side) + _T('. Под угрозой: ') + esc(d0.atRisk.map(a => item.mods[a.index].lines.join(' / ')).join('; ') || _T('ценных нет')) + '.</span>' : '') + '</div>';
    } else if (stage === 'none') planInfo = _T('<div class="abyssplan muted">Текущая стратегия не использует Abyss') + (item.rarity !== 'Rare' ? _T(' (Desecration — только Rare)') : '') + '.</div>';
    const pstep = abyssSteps.find(s => s.kind !== 'reveal') || abyssSteps[0];
    const picks = stage === 'done' ? null : Engine.abyssPicks(an, pstep && pstep.side && stage !== 'reveal' ? { side: pstep.side, minLevel: pstep.bone ? pstep.bone.minModLevel || 0 : undefined } : {});
    $('#abyss').innerHTML = stageBar + '<div class="bones">' + boneCards + '</div>' + planInfo + (stage === 'reveal' ? '' : picksHTML(picks)) + wellHTML(an, stage, picks) +
      _T('<p class="muted small">Правила: Desecration — только Rare, не Corrupted/Sanctified; один Desecrated-мод на предмет; при заполненных слотах удаляется случайный мод той же стороны; Reveal даёт 3 варианта, Omen of Abyssal Echoes — один повторный набор. ') + (Data.DESECRATION.exclusivesLoaded ? '' : _T('Эксклюзивные Amanamu/Kurgal/Ulaman-моды в базе не загружены — Reveal в игре может показать их дополнительно.')) + '</p>';
    $('#abyssNote').textContent = stage === 'reveal' ? 'NEXT: REVEAL AT THE WELL OF SOULS' : stage === 'done' ? 'DESECRATED' : stage === 'mark' ? 'MARK → DESECRATION' : 'Rib / Jawbone / Collarbone / Cranium';
    wireWell(an);
  }

  // 5.8.4: which Desecrated mods to take, only for the side the Desecration lands on
  const PICK_WHY = {
    unrevealed: sd => _T('На предмете Unrevealed ') + sd + _T(' — в Well of Souls будут только ') + sd + _T('-моды.'),
    plan: sd => _T('План кладёт Desecrated-мод в ') + sd + _T(' — подсказка только по ') + sd + _T('-модам.'),
    mark: sd => _T('Mark стоит в ') + sd + _T(': Desecration заменит его модом той же стороны.'),
    open1: sd => _T('Свободна только сторона ') + sd + _T(' — Desecrated-мод ляжет туда без Omen.'),
    open2: () => _T('Свободны обе стороны: Omen of Sinistral Necromancy направит мод в Prefix, Omen of Dextral Necromancy — в Suffix. Выберите сторону — ниже лучшие моды для каждой.'),
    full: () => _T('Предмет заполнен: кость удалит случайный мод выбранной стороны (Omen Necromancy) и добавит Desecrated той же стороны.'),
    after_regal: () => _T('Desecration — только на Rare. После Regal подсказка сузится до свободной стороны.')
  };
  function pickRow(r) {
    const tags = [];
    if (r.valueTier === 'S' || r.valueTier === 'A') tags.push('<em class="pkneed">' + esc(r.value === 'spirit' ? _T('поднимает цену') + (r.spiritMin ? ' · ' + _T('брать при T1–T3 (≥ ') + r.spiritMin + ')' : '') : r.valueTier === 'S' ? _T('топ-мод, поднимает цену') : _T('множитель урона')) + '</em>');
    if (r.needed) tags.push('<em class="pkneed">' + esc(_T('нужен плану')) + '</em>');
    if (r.value === 'archetype') tags.push('<em>' + esc(_T('под архетип')) + '</em>');
    if (r.lord) tags.push('<em class="pklord">' + esc(r.lord) + '</em>');
    if (r.conditional) tags.push('<em>' + esc(_T('с условием')) + '</em>');
    if (r.offType) tags.push('<em>' + esc(_T('не ваш тип урона')) + '</em>');
    return '<li><span>' + esc(r.best ? r.best.text : r.text) + '</span><small>' + esc(r.label) + (r.best ? ' · T' + r.best.tier : '') + '</small>' + tags.join('') + '</li>';
  }
  const fillR = rs => (rs || []).map(r => r[0] === r[1] ? r[0] : r[0] + '–' + r[1]).join(' / ');
  function picksHTML(p) {
    if (!p || !p.sides.length) return '';
    const why = p.why === 'open' ? (p.sides.length > 1 ? PICK_WHY.open2() : PICK_WHY.open1(p.sides[0].side)) : (PICK_WHY[p.why] || (() => ''))(p.sides[0].side);
    const col = sd => {
      const best = sd.best.slice(0, 5), good = sd.good.slice(0, best.length ? 4 : 6), filler = best.length + good.length < 3 ? sd.filler.slice(0, 4) : [];
      const skip = sd.skip.slice(0, 6), low = sd.low.slice(0, 6);
      return '<div class="pkside"><b class="pkh">' + esc(sd.side) + (sd.free !== null ? ' · ' + _T('свободно ') + sd.free : '') + '</b>' +
        (best.length ? '<div class="pkgrp best"><span>' + esc(_T('Лучший выбор')) + '</span><ul>' + best.map(pickRow).join('') + '</ul></div>' : '') +
        (good.length ? '<div class="pkgrp good"><span>' + esc(best.length ? _T('Тоже хорошо') : _T('Лучшее из доступного')) + '</span><ul>' + good.map(pickRow).join('') + '</ul></div>' : '') +
        (filler.length ? '<div class="pkgrp filler"><span>' + esc(_T('Если нет лучше')) + '</span><ul>' + filler.map(pickRow).join('') + '</ul></div>' : '') +
        (!best.length && !good.length && !filler.length ? '<p class="muted small">' + esc(_T('Полезных Desecrated-модов для этой стороны нет — Abyss сюда не нужен.')) + '</p>' : '') +
        (skip.length ? '<div class="pkskip"><span>' + esc(_T('Не брать')) + ':</span> ' + esc(skip.map(r => r.best ? r.best.text : r.text).join('; ')) + '</div>' : '') +
        (low.length ? '<div class="pkskip"><span>' + esc(_T('Мало пользы для этого предмета')) + ':</span> ' + esc(low.map(r => r.best ? r.best.text : r.text).join('; ')) + (sd.low.length > low.length ? ' …' : '') + '</div>' : '') + '</div>';
    };
    const topRow = p.sides.flatMap(sd => sd.best).find(r => r.ancientWorst && r.ancientWorst.tier < (r.tiers + (r.best ? r.best.tier : 1) - 1));
    const ancient = topRow ? ' ' + _T('Ради ') + (topRow.value === 'spirit' ? 'Spirit' : topRow.label) + _T(' лучше Ancient-кость: мод уровня ≥ 40, худший тир — T') + topRow.ancientWorst.tier + ' (' + fillR(topRow.ancientWorst.ranges) + ').' : '';
    return '<div class="abysspicks"><div class="pktitle">' + esc(_T('Что брать на Reveal')) + '</div><p class="muted small">' + esc(why) + (p.minLevel ? ' ' + _T('Уровень мода ≥ ') + p.minLevel + '.' : '') + esc(ancient) + '</p>' +
      '<div class="pkcols' + (p.sides.length > 1 ? ' two' : '') + '">' + p.sides.map(col).join('') + '</div></div>';
  }

  function wellHTML(an, stage, picks) {
    if (stage !== 'reveal') return '';
    const item = an.item, u = item.mods.find(m => m.unrevealed);
    if (!item.pool) return _T('<div class="well"><b>REVEAL AT THE WELL OF SOULS</b><p class="muted">Пул модов этой базы не загружен: варианты Reveal покажет игра, приложение их не выдумывает.</p></div>');
    const base = Object.assign({}, item, { mods: item.mods.filter(m => m !== u) });
    const cands = Emulator.candidates(base, { side: u.side, minLevel: u.minModLevel || 0 });
    const fams = {};
    for (const c of cands) { const f = fams[c.family.id] = fams[c.family.id] || { family: c.family, tiers: [] }; f.tiers.push(c.tier); }
    const prof = an.profile ? an.profile[u.side === 'Prefix' ? 'prefix' : 'suffix'] : {};
    const rows = {}; for (const r of ((picks && picks.sides.find(x => x.side === u.side)) || { rows: [] }).rows) rows[r.family] = r;
    const RANK = { best: 4, good: 3, filler: 2, low: 1, skip: 0 };
    const list = Object.values(fams).map(f => { const r = rows[f.family.id]; return { f, r, w: r ? Math.max(0, r.score) : prof[f.family.category] || 0, best: f.tiers[0] }; })
      .sort((a, b) => (a.r && b.r ? RANK[b.r.rank] - RANK[a.r.rank] : 0) || b.w - a.w || a.best.tier - b.best.tier);
    const badge = r => !r ? '' : '<em class="pkb ' + r.rank + '">' + esc({ best: _T('Лучший выбор'), good: _T('Хорошо'), filler: _T('Запасной'), low: _T('Мало пользы'), skip: _T('Не брать') }[r.rank]) + '</em>';
    return '<div class="well"><b>REVEAL AT THE WELL OF SOULS · ' + esc(u.side) + _T('</b><p class="muted">Игра предложит 3 варианта. Отметьте те, что видите, — приложение подскажет лучший. Сверху — лучшие моды для этого предмета.</p>') +
      '<div class="wellopts">' + list.map((x, i) => '<label class="wopt"><input type="checkbox" class="wellpick" data-f="' + esc(x.f.family.id) + '" data-w="' + x.w + '"><span>' + badge(x.r) + '<b>' + esc(L(x.f.family.category)) + '</b> — ' + esc((x.f.family.text || [x.f.family.id]).join(' / ').replace(/#/g, '…')) + '<small>T' + x.best.tier + '–T' + x.f.tiers[x.f.tiers.length - 1].tier + ' · ' + esc(x.best.ranges.map(r => r[0] + '–' + r[1]).join(' / ')) + _T(' · оценка ') + x.w + '</small></span></label>').join('') + '</div>' +
      _T('<div id="wellRec" class="wellrec">Отметьте 1–3 варианта.</div>') +
      _T('<div class="actions"><button class="btn" id="wellSim">Смоделировать Reveal в эмуляторе</button></div></div>');
  }
  const FILLER_MIN_UI = 40;
  function wireWell(an) {
    const picks = [...document.querySelectorAll('.wellpick')];
    const upd = () => {
      const on = picks.filter(p => p.checked);
      if (on.length > 3) { on[on.length - 1].checked = false; return upd(); }
      const best = on.sort((a, b) => Number(b.dataset.w) - Number(a.dataset.w))[0];
      $('#wellRec').innerHTML = best ? _T('Выберите: <b>') + esc(L((an.pool.families.concat((an.pool.specialFamilies && an.pool.specialFamilies.desecrated) || []).find(f => f.id === best.dataset.f) || {}).category)) + '</b>' + (Number(best.dataset.w) < FILLER_MIN_UI ? _T(' — все отмеченные варианты нецелевые: если есть Omen of Abyssal Echoes, используйте второй набор.') : '') : _T('Отметьте 1–3 варианта.');
    };
    picks.forEach(p => p.addEventListener('change', upd));
    const b = $('#wellSim'); if (b) b.addEventListener('click', () => { $('#emuCard').open = true; if (PCL.Skin) PCL.Skin.reveal($('#emuCard')); startEmuReveal(); $('#emuCard').scrollIntoView({ behavior: 'smooth' }); });
  }

  // ------------------------------------------------------------------ VARRIC'S REFORGING BENCH (conquerors_reforging_bench)
  function renderForge(an) {
    const card = $('#forgeCard'), item = an.item;
    const mats = Data.forgeFor(item.itemClass);
    if (!mats.length || item.rarity === 'Unique') { card.classList.add('hidden'); return; }
    card.classList.remove('hidden');
    const plan = currentPlan(an);
    const fsteps = plan ? plan.steps.filter(s => ['forgemark', 'reforge', 'upgrade'].includes(s.kind)) : [];
    const f = item.forge;
    card.open = [...item.mods].some(m => m.marker); // 6.0.0: the plan step already names the material; the card opens when a mark is waiting for Reforging
    const d = S.diff || {};
    const reforgedNow = (d.stateChanged || []).some(t => /Fractured|Bloodforged/.test(t.split('→')[1] || '')) || (d.added || []).some(t => /^(Fractured|Bloodforged)/.test(t));
    if (reforgedNow) card.open = true;
    const statuses = [];
    if (f.forgemarks.length) statuses.push(['pending', 'Pending Forgemark × ' + f.forgemarks.length]);
    if (f.upgrades.length) statuses.push(['pending', 'Pending Upgrading Forgemark × ' + f.upgrades.length]);
    if (f.bloodmarks.length) statuses.push(['pending', 'Pending Bloodmark']);
    if (f.pending) statuses.push([Emulator.reforgeCheck(item).ok ? 'ready' : 'blocked', Emulator.reforgeCheck(item).ok ? 'Ready for Reforging' : _T('Reforging заблокирован: ') + Emulator.reforgeCheck(item).reason]);
    if (reforgedNow) statuses.push(['done', 'Reforging Completed']);
    if (reforgedNow && item.stateCounts.fractured) statuses.push(['done', 'Fractured Modifier Created']);
    if (reforgedNow && item.stateCounts.bloodforged) statuses.push(['done', 'Bloodforged Modifier Created']);
    const kindTxt = { forgemark: 'Forgemark', upgrade: 'Upgrading (+1 Tier)', bloodmark: 'Bloodmark (Suffix)' };
    const groups = ['forgemark', 'upgrade', 'bloodmark'].map(k => {
      const list = mats.filter(m => m.kind === k); if (!list.length) return '';
      return '<div class="sectionlabel">' + esc(kindTxt[k]) + '</div><div class="bones">' + list.map(m => {
        const chk = Emulator.forgeCheck(item, { material: m.id });
        const inPlan = fsteps.some(s => s.components.some(c => c.id === m.id));
        return '<div class="bone ' + (chk.ok ? 'ok' : 'no') + (inPlan ? ' inplan' : '') + '">' + iconHTML({ name: m.name, icon: m.icon, qty: 1 }) + '<div><b>' + esc(m.name) + '</b><small>' + esc(m.minModLevel ? _T('мод ≥ ') + m.minModLevel : m.maxItemLevel ? 'iLvl ≤ ' + m.maxItemLevel + (m.acts ? _T(' · Акты ') + m.acts : '') : m.kind === 'bloodmark' ? _T('только Suffix · 1 на предмет') : _T('обычный пул')) + '</small><small class="' + (chk.ok ? 'okt' : 'errt') + '">' + esc(chk.ok ? (inPlan ? _T('в плане') : _T('можно применить')) : chk.reason) + '</small></div></div>';
      }).join('') + '</div>';
    }).join('');
    let planInfo = '';
    if (fsteps.length) planInfo = _T('<div class="abyssplan"><b>В плане:</b> ') + fsteps.map(s => _T('шаг ') + s.n + ' — ' + esc(Advisor.describeStep(s, an).title)).join('; ') + '.</div>';
    const fcap = Data.capacityFor(item.itemClass, 'Rare'), openN = item.rarity === 'Rare' && fcap && !item.reforged && !item.stateCounts.fractured ? Math.max(0, fcap.max - item.mods.length) : 0;
    if (openN) planInfo = '<div class="notice">' + esc(_T('На верстак пока рано: свободных слотов ') + openN + _T('. Перековка одна на предмет, после неё новые метки невозможны. Сначала заполните 3 Prefix и 3 Suffix, потом отметьте все лишние моды разом.')) + '</div>' + planInfo;
    $('#forge').innerHTML = (statuses.length ? '<div class="fstat">' + statuses.map(([c, t]) => '<span class="' + c + '">' + esc(t) + '</span>').join('') + '</div>' : '') + planInfo + groups +
      _T('<p class="muted small">Правила 1.0: Forgemark заменяет выбранный мод; несколько Forgemarks можно накопить до Reforging; предмет с Fractured-модом Forgemark нельзя; Reforging — один раз; Greater/Perfect — уровень мода ≥ 35/50. Upgrading — тот же мод +1 Tier (iLvl ≤ 35, Акты 1–2). Bloodvial — только Suffix, один Bloodmark; Bloodforged-пул отдельный и в базе не загружен. Fractured base, Essence of the Breach (кольца/амулеты) и Potent Liquid Contempt (jewel) блокируют Reforging.</p>');
    $('#forgeNote').textContent = f.pending ? (openN ? _T('СНАЧАЛА ЗАПОЛНИТЕ СЛОТЫ') : 'NEXT: REFORGING') : item.stateCounts.fractured ? _T('FRACTURED · FORGEMARK НЕДОСТУПЕН') : 'Forgemark · Upgrading · Bloodmark';
  }

  function renderFinal(an) {
    const card = $('#finalCard'), item = an.item;
    const rare = Data.capacityFor(item.itemClass, 'Rare');
    if (item.rarity !== 'Rare' || !rare || (item.counts.explicit < rare.max && an.completion.grade !== 'GOALS_MET') || item.desecration.unrevealed.length || item.forge.pending) { card.classList.add('hidden'); return; }
    card.classList.remove('hidden');
    const rows = item.mods.map(m => {
      const a = an.mods.find(x => x.index === m.index);
      const roll = m.rollQuality === null || m.rollQuality === undefined ? '—' : Math.round(m.rollQuality * 100) + _T('% диапазона');
      return '<div class="modrow"><span class="sidechip ' + esc(m.side || '') + '">' + esc(m.side || '?') + '</span><span class="modtext v-' + esc(a.verdict) + '">' + esc(m.lines.join(' / ')) + '<small>' + esc(Advisor.verdictText(a.verdict) + (m.desecrated ? ' · desecrated' : '') + (m.fractured ? ' · fractured' : '')) + '</small></span><span class="tierchip">' + esc(m.tier ? 'T' + m.tier : 'T?') + '</span><span class="subtle">' + esc(roll) + '</span></div>';
    }).join('');
    const improve = [];
    for (const a of an.mods) {
      const t = item.mods[a.index].lines.join(' / ');
      if (a.tierGap > 0) improve.push('«' + t + '»: T' + a.tier + _T(', максимум на iLvl — T') + a.bestTierAtIlvl + '.');
      if (['low', 'bad', 'filler'].includes(a.verdict) && (an.quality || []).some(q => q.index === a.index && q.rec === 'REPLACE')) improve.push(_T('Нецелевой мод «') + t + _T('» — варианты замены в Optimal/High.'));
    }
    const low = an.mods.filter(a => a.lowRoll && (a.verdict === 'core' || a.verdict === 'target'));
    if (low.length && an.expensive) improve.push(_T('Необязательно (не часть плана): низкие роллы ') + low.map(a => '«' + item.mods[a.index].lines.join(' / ') + '»').join(', ') + _T(' — Divine Orb можно проверить в Эмуляторе.'));
    $('#final').innerHTML = '<div class="muted">' + esc(an.completion.checks.map(c => (c.ok ? '✓ ' : '✗ ') + c.text).join(' · ')) + '</div>' + rows +
      _T('<div class="sectionlabel">Пройденные этапы</div>') + (completedSteps().map(r => '<div class="muted">#' + r.seq + ' · ' + esc(r.actual.step) + ' · ' + esc(r.actual.verdict === 'off_target' ? _T('нецелевой исход') : _T('по плану')) + '</div>').join('') || _T('<div class="muted">История этапов этой линии пуста.</div>')) +
      _T('<div class="sectionlabel">Что ещё можно улучшить</div>') + (improve.length ? improve.map(t => '<div class="muted">' + esc(t) + '</div>').join('') : _T('<div class="muted">Все моды целевые и на лучших доступных тирах.</div>'));
    $('#finalNote').textContent = Advisor.completionText(an.completion);
  }

  // ------------------------------------------------------------------ EMULATOR panel
  const OPS = [['transmute', 'Orb of Transmutation'], ['augment', 'Orb of Augmentation'], ['regal', 'Regal Orb'], ['alchemy', 'Orb of Alchemy'], ['exalt', 'Exalted Orb'], ['chaos', 'Chaos Orb'], ['annul', 'Orb of Annulment'],
    ['essence', 'Essence'], ['desecrate', 'Abyssal Bone (Desecration)'], ['forgemark', 'Forgemark / Upgrading / Bloodvial'], ['reforge', "Reforging — Varric's Reforging Bench"], ['fracture', 'Fracturing Orb'], ['catalyst', 'Catalyst'], ['divine', _T('Divine Orb (только числа, расширенно)')], ['vaal', 'Vaal Orb']];
  const OMENS_FOR = { regal: ['omen-sinistral-coronation', 'omen-dextral-coronation'], exalt: ['omen-sinistral-exaltation', 'omen-dextral-exaltation', 'omen-greater-exaltation', 'omen-catalysing-exaltation'], chaos: ['omen-sinistral-erasure', 'omen-dextral-erasure', 'omen-whittling'],
    annul: ['omen-sinistral-annulment', 'omen-dextral-annulment', 'omen-light'], essence: ['omen-sinistral-crystallisation', 'omen-dextral-crystallisation'], desecrate: ['omen-sinistral-necromancy', 'omen-dextral-necromancy', 'omen-putrefaction'] };

  function emuParams(prefix) {
    const op = $('#' + prefix + 'Op').value;
    const omens = [...document.querySelectorAll('.' + prefix + 'Omen:checked')].map(x => x.value);
    const p = { omens };
    const g = $('#' + prefix + 'Grade'); if (g && g.value) p.grade = g.value;
    if (op === 'essence') p.essence = $('#' + prefix + 'Ess').value;
    if (op === 'desecrate') p.bone = $('#' + prefix + 'Bone').value;
    if (op === 'catalyst') { const c = $('#' + prefix + 'Cat'); p.catalyst = c ? c.value : null; }
    if (op === 'forgemark') { p.material = $('#' + prefix + 'Mat').value; const t = $('#' + prefix + 'Target').value; p.target = t === '' ? null : Number(t); }
    return { op, params: p };
  }
  function opControls(prefix, item) {
    const ess = Data.ESSENCES.filter(e => item.itemClass in e.byClass);
    const bones = Data.bonesFor(item.itemClass, item.itemLevel);
    return '<div class="ctrl"><select id="' + prefix + 'Op" class="select">' + OPS.map(([v, t]) => '<option value="' + v + '">' + esc(t) + '</option>').join('') + '</select>' +
      '<select id="' + prefix + _T('Grade" class="select"><option value="">обычный</option><option value="greater">Greater</option><option value="perfect">Perfect</option></select>') +
      '<select id="' + prefix + 'Ess" class="select">' + (ess.map(e => '<option value="' + e.id + '">' + esc(e.name) + '</option>').join('') || _T('<option value="">нет Essences для класса</option>')) + '</select>' +
      '<select id="' + prefix + 'Bone" class="select">' + (bones.map(b => '<option value="' + b.id + '"' + (b.usable ? '' : ' disabled') + '>' + esc(b.name) + '</option>').join('') || _T('<option value="">нет костей для класса</option>')) + '</select>' +
      '<select id="' + prefix + 'Mat" class="select">' + (Data.forgeFor(item.itemClass).map(f => '<option value="' + f.id + '">' + esc(f.name) + '</option>').join('') || _T('<option value="">нет материалов для класса</option>')) + '</select>' +
      '<select id="' + prefix + _T('Target" class="select" aria-label="Заменяемый мод">') + item.mods.map(m => '<option value="' + m.index + '">' + esc((m.side ? m.side[0] : '?') + ' · ' + m.lines.join(' / ')) + '</option>').join('') + '</select></div>' +
      '<select id="' + prefix + 'Cat" class="select">' + ((root.PCL.Knowledge ? root.PCL.Knowledge.CATALYSTS : []).filter(c => root.PCL.Catalyst.compat(item, c.id).ok).map(c => '<option value="' + c.id + '">' + esc(c.name) + '</option>').join('') || '<option value="">' + esc(_T('Catalyst не подходит к этому классу')) + '</option>') + '</select>' +
      '<div class="omens" id="' + prefix + 'Omens"></div>';
  }
  function wireOpControls(prefix) {
    const sync = () => {
      const op = $('#' + prefix + 'Op').value;
      $('#' + prefix + 'Grade').classList.toggle('hidden', !['exalt', 'chaos', 'transmute'].includes(op));
      $('#' + prefix + 'Ess').classList.toggle('hidden', op !== 'essence');
      $('#' + prefix + 'Bone').classList.toggle('hidden', op !== 'desecrate');
      const cs = $('#' + prefix + 'Cat'); if (cs) cs.classList.toggle('hidden', op !== 'catalyst');
      $('#' + prefix + 'Mat').classList.toggle('hidden', op !== 'forgemark');
      $('#' + prefix + 'Target').classList.toggle('hidden', op !== 'forgemark');
      $('#' + prefix + 'Omens').innerHTML = (OMENS_FOR[op] || []).map(id => { const o = Data.omen(id); return '<label class="omenchk">' + '<input type="checkbox" class="' + prefix + 'Omen" value="' + id + '">' + iconHTML({ name: o.name, icon: o.icon, qty: 1 }, 'sm') + esc(o.name) + '</label>'; }).join('');
      wireIcons($('#' + prefix + 'Omens'));
    };
    $('#' + prefix + 'Op').addEventListener('change', sync); sync();
  }

  function renderEmu() {
    const card = $('#emuCard'); if (!S.session) { card.classList.add('hidden'); return; }
    card.classList.remove('hidden');
    const it = S.session.item;
    const an = Engine.evaluate(it);
    const plan = an.strategies ? an.strategies[an.recommended] : null;
    const next = plan && plan.steps.find(s => !s.optional);
    const rv = S.session.reveal;
    const modsHTML = it.mods.map(m => '<div class="modrow compact' + (m.marker ? ' marker' : m.bloodforged ? ' blood' : m.fractured ? ' frac' : m.crafted ? ' craft' : m.desecrated ? ' desec' : '') + '"><span class="sidechip ' + esc(m.side || '') + '">' + esc(m.side || '?') + '</span><span class="modtext">' + esc(m.lines.join(' / ')) + (m.desecrated ? ' <span class="dtag">' + (m.unrevealed ? 'UNREVEALED' : 'D') + '</span>' : '') + (m.fractured ? ' <span class="dtag">F</span>' : '') + (m.crafted ? ' <span class="dtag">C</span>' : '') + (m.marker ? ' <span class="dtag">' + esc(m.marker.toUpperCase()) + '</span>' : '') + '</span><span class="tierchip">' + esc(m.tier ? 'T' + m.tier : '') + '</span></div>').join('') || _T('<p class="muted">Нет модов.</p>');
    $('#emu').innerHTML = '<div class="emuhead"><b>' + esc(it.rarity) + ' ' + it.counts.explicit + '/' + (it.counts.max ?? '?') + '</b> · P ' + it.counts.prefixes + '/' + (it.counts.maxPrefixes ?? '?') + ' · S ' + it.counts.suffixes + '/' + (it.counts.maxSuffixes ?? '?') + ' · Desecrated: ' + (it.desecration.unrevealed.length ? 'UNREVEALED' : it.desecration.present ? _T('да') : _T('нет')) + _T(' · шаг ') + (S.session.history.length - 1) + '</div>' + modsHTML +
      (rv ? revealPanel(rv) : '') +
      _T('<div class="sectionlabel">Применить к виртуальному предмету</div>') + opControls('emu', it) +
      _T('<div class="actions"><button class="btn primary" id="emuApply">Применить</button><button class="btn" id="emuNext"') + (next ? '' : ' disabled') + _T('>Следующий шаг плана') + (next ? ' (' + esc(Advisor.describeStep(next, an).title) + ')' : '') + '</button>' +
      (it.desecration.unrevealed.length && !rv ? '<button class="btn" id="emuReveal">REVEAL AT THE WELL OF SOULS</button><label class="omenchk"><input type="checkbox" id="emuEchoes">Omen of Abyssal Echoes</label>' : '') + '</div>' +
      '<div class="actions"><button class="btn ghost" id="emuUndo"' + (S.session.canUndo ? '' : ' disabled') + '>Undo</button><button class="btn ghost" id="emuRedo"' + (S.session.canRedo ? '' : ' disabled') + _T('>Redo</button><button class="btn ghost" id="emuReset">Сбросить к ревизии #') + S.rev.seq + '</button></div>' +
      '<div class="emulog">' + (S.emuLog.slice(-8).reverse().map(l => '<div class="' + (l.ok ? '' : 'errt') + '">' + esc(l.text) + '</div>').join('') || _T('<span class="muted">Действий пока нет.</span>')) + '</div>' +
      _T('<p class="muted small">Эмулятор использует ту же модель предмета, что и анализ вставки. Случайный мод выбирается по весам, которые измерило сообщество (GGG их не публикует). Операции без подтверждённого правила отклоняются с пометкой «No handler».</p>');
    wireOpControls('emu');
    $('#emuApply').addEventListener('click', () => { const { op, params } = emuParams('emu'); emuDo(op, params); });
    const nb = $('#emuNext'); if (nb && next) nb.addEventListener('click', () => { const a = Calc.routeFromPlan({ steps: [next] }, an).steps[0].action; if (!a) return; if (a.op === 'reveal') { startEmuReveal((next.components || []).some(c => c.id === 'omen-abyssal-echoes')); return; } emuDo(a.op, a.params); });
    const rb = $('#emuReveal'); if (rb) rb.addEventListener('click', () => startEmuReveal($('#emuEchoes').checked));
    $('#emuUndo').addEventListener('click', () => { S.session.undo(); S.emuLog.push({ ok: true, text: '↶ Undo' }); renderEmu(); });
    $('#emuRedo').addEventListener('click', () => { S.session.redo(); S.emuLog.push({ ok: true, text: '↷ Redo' }); renderEmu(); });
    $('#emuReset').addEventListener('click', () => { S.session.reset(S.rev.item); S.emuLog = []; renderEmu(); });
    wireReveal();
    wireIcons($('#emu'));
  }
  function emuDo(op, params) {
    const res = S.session.apply(op, params, Emulator.rng());
    const txt = (Emulator.OP_LABELS[op] || op) + (params.omens && params.omens.length ? ' + ' + params.omens.map(itemName).join(' + ') : '') + ': ' +
      (res.ok ? [res.removed && res.removed.length ? _T('удалено «') + res.removed.map(m => m.lines.join(' / ')).join('», «') + '»' : null, res.added && res.added.length ? _T('добавлено «') + res.added.map(m => m.lines.join(' / ')).join('», «') + '»' : null, res.fractured ? 'Fractured: «' + res.fractured[0].lines.join(' / ') + '»' : null, res.replaced && res.replaced.length ? _T('заменено маркером «') + res.replaced.map(m => m.lines.join(' / ')).join('», «') + '»' : null, res.marked && !res.replaced.length ? _T('Upgrading Forgemark на «') + res.marked[0].lines.join(' / ') + '»' : null,
        res.reforged ? 'Reforging: ' + res.reforged.map(x => x.marker + ' → ' + x.to.lines.join(' / ') + ' (T' + x.to.tier + (x.to.fractured ? ', Fractured' : '') + ')').join('; ') : null].filter(Boolean).join('; ') || _T('выполнено') : (res.noHandler ? 'No handler — ' : _T('Нельзя — ')) + res.reason);
    S.emuLog.push({ ok: res.ok, text: txt });
    renderEmu();
  }
  function startEmuReveal(echoes) {
    if (!S.session.item.desecration.unrevealed.length) { toast(_T('На виртуальном предмете нет Unrevealed-мода')); return; }
    const r = S.session.startReveal(echoes ? ['omen-abyssal-echoes'] : [], Emulator.rng());
    if (!r.ok) { S.emuLog.push({ ok: false, text: 'Reveal: ' + r.reason }); }
    renderEmu();
  }
  function revealPanel(rv) {
    return '<div class="well emuwell"><b>WELL OF SOULS · ' + esc(rv.side) + '</b>' + (rv.error ? '<div class="errt">' + esc(rv.error) + '</div>' : '') +
      rv.sets.map((set, si) => _T('<div class="sectionlabel">Набор ') + (si + 1) + '</div><div class="revopts">' + set.map((o, oi) => '<button class="revopt" data-s="' + si + '" data-o="' + oi + '"><b>' + esc(o.lines.join(' / ')) + '</b><small>T' + o.tier + ' · ' + esc(o.affixName) + ' · ' + esc(L(o.category)) + '</small></button>').join('') + '</div>').join('') +
      (rv.rerollsLeft ? _T('<div class="actions"><button class="btn" id="revReroll">Omen of Abyssal Echoes: перебросить набор (1 раз)</button></div>') : '') +
      _T('<p class="muted small">Варианты сгенерированы из проверенного пула Desecrated-модов этой базы (обычный пул, iLvl ') + esc(S.session.item.itemLevel) + (rv.minLevel ? _T(', уровень ≥ ') + rv.minLevel : '') + _T('). Выберите один.</p></div>');
  }
  function wireReveal() {
    document.querySelectorAll('.revopt').forEach(b => b.addEventListener('click', () => {
      const res = S.session.choose(Number(b.dataset.s), Number(b.dataset.o));
      S.emuLog.push({ ok: res.ok, text: res.ok ? _T('Reveal: выбран «') + res.added[0].lines.join(' / ') + '»' + (res.used.length ? _T(' (Echoes израсходован)') : '') : 'Reveal: ' + res.reason });
      renderEmu();
    }));
    const rr = $('#revReroll'); if (rr) rr.addEventListener('click', () => { S.session.rerollReveal(Emulator.rng()); renderEmu(); });
  }

  // ------------------------------------------------------------------ WORKER (calculator + simulator)
  function workerSource() {
    // Workers see the same game data as the page: an activated updated snapshot is passed in before the core.
    const core = (globalThis.PCL && PCL.DataSnapshotOverride ? 'self.PCL={DataSnapshotOverride:' + JSON.stringify(PCL.DataSnapshotOverride) + '};\n' : '') + document.getElementById('pcl-core').textContent;
    return core + '\n;self.onmessage=function(e){var d=e.data;if(d.lang&&PCL.I18N)PCL.I18N.set(d.lang,{noSave:true,silent:true});try{var item=PCL.Emulator.revive(d.item);if(d.type==="calc"){var r=PCL.Calc.calculate(item,d.action,d.goal,{trials:d.trials,seed:d.seed,onProgress:function(s){postMessage({job:d.job,progress:s});}});postMessage({job:d.job,done:true,result:r});}else{var cfg=d.cfg;cfg.onProgress=function(p){postMessage({job:d.job,progress:p});};var st=PCL.Calc.simulate(item,cfg);postMessage({job:d.job,done:true,result:st});}}catch(err){postMessage({job:d.job,error:String(err&&err.message||err)});}};';
  }
  function runJob(msg, onProgress, onDone) {
    cancelJob();
    const job = ++S.job, revId = S.rev.id;
    msg.job = job; msg.item = Emulator.serialize(msg.item);
    const guard = fn => data => { if (job !== S.job || !S.rev || S.rev.id !== revId) return; fn(data); }; // stale results are dropped
    try {
      const url = URL.createObjectURL(new Blob([workerSource()], { type: 'text/javascript' }));
      const w = new Worker(url); S.worker = w;
      w.onmessage = e => { const d = e.data; if (d.progress !== undefined) guard(onProgress)(d.progress); else { guard(onDone)(d); w.terminate(); URL.revokeObjectURL(url); if (S.worker === w) S.worker = null; } };
      w.onerror = e => { guard(onDone)({ error: e.message || 'Worker error' }); w.terminate(); };
      w.postMessage(Object.assign({ lang: root.PCL.I18N ? root.PCL.I18N.lang : 'src' }, msg));
    } catch (e) {
      // Fallback: no Worker available — run on the main thread after the UI paints.
      setTimeout(guard(() => {
        try {
          const item = Emulator.revive(msg.item);
          const result = msg.type === 'calc' ? Calc.calculate(item, msg.action, msg.goal, { trials: msg.trials, seed: msg.seed, onProgress: s => guard(onProgress)(s) }) : Calc.simulate(item, Object.assign(msg.cfg, { onProgress: p => guard(onProgress)(p) }));
          guard(onDone)({ done: true, result, fallback: true });
        } catch (err) { guard(onDone)({ error: err.message }); }
      }), 30);
    }
  }
  function cancelJob() { S.job++; if (S.worker) { S.worker.terminate(); S.worker = null; } }

  // ------------------------------------------------------------------ CALCULATOR panel
  function renderCalc() {
    const card = $('#calcCard'); if (!S.an || !S.an.canPlan || S.an.revealOnly) { card.classList.add('hidden'); return; }
    card.classList.remove('hidden');
    const an = S.an, it = an.item;
    const fams = it.pool ? it.pool.families : [];
    const row = i => '<div class="reqrow" data-i="' + i + '"><select class="select rgType"><option>AND</option><option>OR</option><option>NOT</option></select><select class="select rgReq"><option value="">—</option>' +
      fams.map(f => '<option value="mod:' + f.id + '">' + esc(f.side[0] + ' · ' + (f.text || [f.id]).join(' / ').replace(/#/g, '#')) + '</option>').join('') +
      ['affixes', 'prefixes', 'suffixes', 'openAffixes', 'openPrefixes', 'openSuffixes'].map(k => '<option value="meta:' + k + '">Meta · ' + k + '</option>').join('') + '<option value="flag:desecrated">Flag · Desecrated</option><option value="flag:fractured">Flag · Fractured</option></select>' +
      _T('<input class="num rgTier" type="number" min="1" max="12" placeholder="тир ≤"><input class="num rgVal" type="number" placeholder="значение ≥"></div>');
    $('#calc').innerHTML = _T('<p class="muted">По умолчанию цель — 6/6 профиля (') + esc(Calc.goalFromTarget(an).groups[0].reqs.map(r => r.label + (r.atLeast > 1 ? ' ×' + r.atLeast : '')).join(', ')) + _T('). Можно задать свои требования: AND — все обязательны; OR — отдельный вариант успеха; NOT — исключить. Тир X = «X или лучше».</p>') +
      _T('<label class="omenchk"><input type="radio" name="goalMode" value="auto" checked> Цель 6/6 по профилю</label> <label class="omenchk"><input type="radio" name="goalMode" value="custom"> Свои требования</label>') +
      '<div id="reqs" class="hidden">' + [0, 1, 2, 3].map(row).join('') + '</div>' +
      _T('<div class="sectionlabel">Действие и предмет</div><label class="omenchk"><input type="radio" name="calcItem" value="paste" checked> Вставленный (#') + S.rev.seq + _T(')</label> <label class="omenchk"><input type="radio" name="calcItem" value="virtual"> Виртуальный из эмулятора</label>') +
      opControls('calc', it) + _T('<div class="actions"><button class="btn primary" id="calcRun">Рассчитать</button></div><div id="calcProg" class="prog"></div><div id="calcOut"></div>');
    wireOpControls('calc');
    const first = currentPlan(an) && currentPlan(an).steps.find(s => !s.optional);
    if (first) { const a = (Calc.routeFromPlan({ steps: [first] }, an).steps[0] || {}).action; /* a «new base» step has no calculator action */ if (a && a.op !== 'reveal') { $('#calcOp').value = a.op === 'exalt' ? 'exalt' : a.op; $('#calcOp').dispatchEvent(new Event('change')); if (a.params.essence) $('#calcEss').value = a.params.essence; if (a.params.bone) $('#calcBone').value = a.params.bone; if (a.params.grade) $('#calcGrade').value = a.params.grade; (a.params.omens || []).forEach(o => { const c = document.querySelector('.calcOmen[value="' + o + '"]'); if (c) c.checked = true; }); } }
    document.querySelectorAll('input[name=goalMode]').forEach(r => r.addEventListener('change', () => $('#reqs').classList.toggle('hidden', document.querySelector('input[name=goalMode]:checked').value !== 'custom')));
    $('#calcRun').addEventListener('click', runCalc);
  }
  function customGoal() {
    const groups = {};
    document.querySelectorAll('.reqrow').forEach(r => {
      const v = r.querySelector('.rgReq').value; if (!v) return;
      const type = r.querySelector('.rgType').value; const [kind, key] = v.split(':');
      const tier = Number(r.querySelector('.rgTier').value) || null, val = r.querySelector('.rgVal').value === '' ? null : Number(r.querySelector('.rgVal').value);
      const req = kind === 'mod' ? { kind: 'mod', family: key, tier, value: val } : kind === 'meta' ? { kind: 'meta', key, op: '>=', value: val || 0 } : { kind: 'flag', flag: key, value: true };
      (groups[type] = groups[type] || { type, reqs: [] }).reqs.push(req);
    });
    return { groups: Object.values(groups) };
  }
  function runCalc() {
    const goal = document.querySelector('input[name=goalMode]:checked').value === 'custom' ? customGoal() : Calc.goalFromTarget(S.an);
    const item = document.querySelector('input[name=calcItem]:checked').value === 'virtual' ? S.session.item : S.rev.item;
    const { op, params } = emuParams('calc');
    const phases = ['Initializing', 'Validating Requirements', 'Generating Possible Outcomes', 'Computing Probabilities', 'Calculating Expected Cost', 'Completed'];
    const seen = new Set();
    const prog = () => { $('#calcProg').innerHTML = phases.map(p => '<span class="' + (seen.has(p) ? 'on' : '') + '">' + esc(p) + '</span>').join(''); };
    prog(); $('#calcOut').innerHTML = _T('<p class="muted">Расчёт в отдельном Worker…</p>');
    runJob({ type: 'calc', item, action: { op, params }, goal, trials: 20000, seed: Date.now() % 100000 }, s => { seen.add(s); prog(); }, d => {
      phases.forEach(p => seen.add(p)); prog();
      if (d.error) { $('#calcOut').innerHTML = '<div class="notice err inline">' + esc(d.error) + '</div>'; return; }
      $('#calcOut').innerHTML = calcResultHTML(d.result, op, params);
    });
  }
  function calcResultHTML(r, op, params) {
    if (r.kind === 'error') return '<div class="notice err inline">' + r.errors.map(esc).join('<br>') + '</div>';
    if (r.kind === 'no-handler') return '<div class="notice err inline">' + esc(r.reason) + '</div>';
    if (r.kind === 'invalid') return _T('<div class="notice err inline">Действие недопустимо: ') + esc(r.reason) + '</div>';
    const used = [op === 'essence' ? params.essence : op === 'desecrate' ? params.bone : op === 'exalt' ? (params.grade ? params.grade + '-exalted' : 'exalted') : op].concat(params.omens || []);
    const pr = prices(); const unit = used.reduce((s, id) => s + (pr[id] || 0), 0);
    const pct = p => (p * 100).toFixed(p < 0.01 ? 3 : 2) + '%';
    let out = '<div class="calcres">';
    if (r.kind === 'exact') out += '<div class="rk exact"><small>EXACT PROBABILITY</small><b>' + pct(r.p) + '</b><span>' + esc(r.basis) + '</span></div>';
    else out += '<div class="rk unknown"><small>GAME PROBABILITY</small><b>Unknown</b><span>' + esc(r.basis) + '</span></div>' +
      _T('<div class="rk sim"><small>SIMULATION ESTIMATE · веса сообщества</small><b>') + pct(r.model.p) + '</b><span>' + r.model.trials + _T(' попыток в Worker. ') + esc(r.model.basis) + '</span></div>';
    if (r.tries) out += _T('<div class="rk"><small>ПОПЫТОК (по ') + (r.kind === 'exact' ? _T('точной') : _T('модельной')) + _T(' оценке)</small><b>~') + r.tries.expected + '</b><span>50%: ' + r.tries.c50 + ' · 90%: ' + r.tries.c90 + ' · 99%: ' + r.tries.c99 + '</span></div>' +
      _T('<div class="rk"><small>ОЖИДАЕМЫЕ ЗАТРАТЫ</small><b>') + esc(used.map(itemName).join(' + ')) + ' × ' + r.tries.expected + '</b><span>' + (unit ? _T('по вашим ценам ≈ ') + (unit * r.tries.expected).toFixed(1) : _T('Цены не заданы — см. Симулятор')) + '</span></div>';
    else out += _T('<div class="rk"><small>ПОПЫТОК</small><b>—</b><span>Успех невозможен этим действием.</span></div>');
    return out + _T('</div><p class="muted small">Confidence Level: точное значение только для детерминированных операций; иначе — оценка модели. Exact / Estimated / Simulation / Unknown не смешиваются.</p>');
  }

  // ------------------------------------------------------------------ SIMULATOR panel
  function renderSim() {
    const card = $('#simCard'); if (!S.an || !S.an.canPlan || S.an.revealOnly) { card.classList.add('hidden'); return; }
    card.classList.remove('hidden');
    const plan = currentPlan(S.an);
    const used = {}; plan.steps.forEach(s => s.components.forEach(c => { if (c.type !== 'place') used[c.id] = c.name; }));
    const pr = prices();
    $('#sim').innerHTML = _T('<p class="muted">Прогон крафта до цели 6/6 много раз на виртуальных копиях предмета (ревизия #') + S.rev.seq + _T('). Результат — <b>Simulation Estimate</b> по весам сообщества, не игровая вероятность.</p>') +
      _T('<div class="ctrl"><select id="simMode" class="select"><option value="adaptive">Адаптивно: после каждого шага план пересчитывается (как в приложении)</option><option value="route">Фиксированный маршрут текущего плана (успех → END, иначе следующий шаг)</option></select>') +
      '<select id="simExec" class="select"><option value="realtime">Real-time</option><option value="fixed">Fixed</option></select>' +
      _T('<label class="omenchk">Запусков <input id="simRuns" class="num" type="number" value="1000" min="10" max="200000"></label><label class="omenchk">или до успехов <input id="simSucc" class="num" type="number" placeholder="—" min="1"></label></div>') +
      _T('<details class="stepmore"><summary>Цены ресурсов (необязательно)</summary><div class="prices">') + Object.entries(used).map(([id, n]) => '<label>' + esc(n) + '<input class="num price" data-id="' + esc(id) + '" type="number" step="0.01" min="0" value="' + (pr[id] ?? '') + _T('" placeholder="цена"></label>')).join('') + '</div></details>' +
      _T('<div class="actions"><button class="btn primary" id="simRun">Запустить симуляцию</button><button class="btn ghost" id="simStop">Стоп</button><button class="btn ghost" id="simDebug">Debug: пошагово в эмуляторе</button></div><div id="simProg" class="prog"></div><div id="simOut"></div>');
    document.querySelectorAll('.price').forEach(i => i.addEventListener('change', () => { const p = prices(); if (i.value === '') delete p[i.dataset.id]; else p[i.dataset.id] = Number(i.value); savePrices(p); }));
    $('#simRun').addEventListener('click', runSim);
    $('#simStop').addEventListener('click', () => { cancelJob(); $('#simProg').textContent = _T('Остановлено.'); });
    $('#simDebug').addEventListener('click', () => { $('#emuCard').open = true; if (PCL.Skin) PCL.Skin.reveal($('#emuCard')); S.session.reset(S.rev.item); S.emuLog = [{ ok: true, text: _T('Debug: нажимайте «Следующий шаг плана» — каждый шаг применяется к виртуальному предмету и план пересчитывается.') }]; renderEmu(); $('#emuCard').scrollIntoView({ behavior: 'smooth' }); });
  }
  function runSim() {
    const an = S.an, plan = currentPlan(an);
    const mode = $('#simMode').value, runs = Math.max(10, Math.min(200000, Number($('#simRuns').value) || 1000)), succ = Number($('#simSucc').value) || null;
    const cfg = { mode, strategy: an.recommended, goal: Calc.goalFromTarget(an), route: mode === 'route' ? Calc.routeFromPlan(plan, an) : null, limit: { runs, successes: succ }, seed: Date.now() % 1e6, prices: prices(), progressEvery: $('#simExec').value === 'realtime' ? 50 : 1e9, maxActions: 40 };
    $('#simOut').innerHTML = ''; $('#simProg').innerHTML = '<div class="bar"><i style="width:0%"></i></div><span>Initializing…</span>';
    runJob({ type: 'sim', item: S.rev.item, cfg }, p => {
      const pct = succ ? Math.min(100, p.successes / succ * 100) : p.runs / runs * 100;
      $('#simProg').innerHTML = '<div class="bar"><i style="width:' + pct.toFixed(1) + '%"></i></div><span>' + p.runs + _T(' запусков · ') + p.successes + _T(' успехов</span>');
    }, d => {
      if (d.error) { $('#simOut').innerHTML = '<div class="notice err inline">' + esc(d.error) + '</div>'; return; }
      $('#simProg').innerHTML = '<div class="bar"><i style="width:100%"></i></div><span>Completed · ' + d.result.ms + _T(' мс') + (d.fallback ? _T(' (без Worker)') : ' (Worker)') + '</span>';
      $('#simOut').innerHTML = simResultHTML(d.result);
    });
  }
  function simResultHTML(st) {
    if (st.noHandler) return '<div class="notice err inline">No handler for crafting this method: ' + esc(st.noHandler) + '</div>';
    const top = Object.entries(st.modDistribution).sort((a, b) => b[1] - a[1]).slice(0, 10);
    const per = st.perSuccess ? Object.entries(st.perSuccess).map(([k, v]) => v.toFixed(2) + '× ' + itemName(k)).join(', ') : '—';
    const pr = prices(); const hasPrice = Object.keys(st.currency).some(k => pr[k]);
    return _T('<div class="calcres"><div class="rk sim"><small>SIMULATION ESTIMATE · веса сообщества</small><b>') + (st.rate * 100).toFixed(2) + '%</b><span>' + st.successes + _T(' успехов из ') + st.runs + _T(' запусков</span></div>') +
      _T('<div class="rk"><small>СРЕДНЕЕ ДЕЙСТВИЙ</small><b>') + st.avgActions.toFixed(2) + _T('</b><span>за запуск') + (st.successes ? _T('; на успех: ') + (st.actionsOnSuccess / st.successes).toFixed(2) : '') + '</span></div>' +
      _T('<div class="rk"><small>РЕСУРСЫ НА 1 УСПЕХ</small><b class="sm">') + esc(per) + '</b><span>' + (hasPrice && st.successes ? _T('стоимость ≈ ') + (st.cost / st.successes).toFixed(1) : _T('цены не заданы')) + '</span></div></div>' +
      _T('<div class="sectionlabel">Распределение модов в итоговых предметах</div><div class="dist">') + top.map(([f, n]) => '<div><span>' + esc(L((Data.pool('boots_str_int').families.find(x => x.id === f) || {}).category) + ' · ' + f) + '</span><i style="width:' + (n / st.runs * 100).toFixed(1) + '%"></i><b>' + (n / st.runs * 100).toFixed(1) + '%</b></div>').join('') + '</div>' +
      _T('<div class="sectionlabel">Шаги</div><div class="muted small">') + Object.entries(st.stepStats).map(([k, v]) => esc((v.label || k) + ': ' + v.ok + '/' + v.runs)).join(' · ') + '</div>' +
      (Object.keys(st.failures).length ? _T('<div class="sectionlabel">Причины неуспеха</div><div class="muted small">') + Object.entries(st.failures).map(([k, v]) => esc(k + ': ' + v)).join(' · ') + '</div>' : '') +
      _T('<div class="sectionlabel">Примеры успешных предметов</div>') + (st.samples.map(s => '<div class="sample">' + s.map(esc).join('<br>') + '</div>').join('') || _T('<div class="muted">Успехов нет.</div>')) +
      '<p class="muted small">' + esc(st.basis) + _T(' Для редких исходов увеличьте число запусков (Craft of Exile рекомендует массовую симуляцию для редких комбинаций).</p>');
  }

  // ------------------------------------------------------------------ actions / tech / history
  function renderActions(an) {
    $('#altCard').classList.remove('hidden');
    const plan = currentPlan(an); const alts = [];
    if (plan) plan.steps.forEach(st => { const d = Advisor.describeStep(st, an); d.alternatives.forEach(a => alts.push(_T('Шаг ') + d.n + ': ' + a)); });
    $('#altNote').innerHTML = alts.length ? alts.map(esc).join('<br>') : _T('Зелёные — разрешены правилами для текущей ревизии, серые — с причиной. Divine Orb здесь — только расширенная числовая оптимизация, не шаг плана.');
    $('#actions').innerHTML = an.eligibility.map(a => '<div class="action ' + (a.allowed ? '' : 'no') + '">' + iconHTML({ name: a.name, icon: a.icon, qty: 1, type: a.kind === 'reveal' ? 'place' : null }) + '<div><b>' + esc(a.name) + '</b>' + esc(a.reason) + '</div><span class="st ' + (a.allowed ? 'ok' : 'no') + '">' + (a.allowed ? _T('ДОПУСТИМО') : _T('НЕТ')) + '</span></div>').join('');
  }
  function renderTech(an) {
    $('#techCard').classList.remove('hidden');
    const item = an.item, ds = Data.dataset($('#dataset').value);
    const rows = [
      [_T('Ревизия'), '#' + S.rev.seq + ' · ' + S.rev.id + _T(' · линия ') + S.rev.lineage], [_T('Отпечаток'), S.rev.fingerprint], ['Analysis run', String(store._st.latestRun)],
      ['Pipeline', 'Parser: ' + (item.errors.length ? 'ERROR' : 'OK') + ' · Data: ' + (an.pool ? 'VERIFIED POOL' : 'PARTIAL') + ' · Engine: ' + (an.canPlan ? 'OK' : 'BLOCKED')],
      [_T('Формат'), item.format === 'advanced' ? 'Ctrl+Alt+C (metadata)' : 'Ctrl+C'], [_T('Уверенность'), Object.entries(item.fieldConfidence).map(([k, v]) => k + ': ' + v).join(' · ')],
      [_T('Пул'), an.pool ? an.pool.label + ' · ' + an.pool.families.length + _T(' семейств') : _T('не загружен')], ['Spawn weights', Data.WEIGHT_MODEL.note],
      [_T('Данные'), ds.label + ' — ' + ds.note]
    ];
    $('#tech').innerHTML = rows.map(([k, v]) => '<dt>' + esc(k) + '</dt><dd>' + esc(v) + '</dd>').join('');
    const opts = Data.DATASETS.map(d => '<option value="' + d.id + '">' + esc(d.label) + '</option>').join('');
    $('#patch').innerHTML = '<div class="sectionlabel">Patch Comparison</div><div class="ctrl"><select id="pA" class="select">' + opts + _T('</select><span class="muted">против</span><select id="pB" class="select">') + opts + _T('</select><button class="btn ghost" id="pRun">Сравнить</button></div><div id="pOut" class="muted small"></div>');
    $('#pB').value = Data.DATASETS[1] ? Data.DATASETS[1].id : Data.DATASETS[0].id;
    $('#pRun').addEventListener('click', () => {
      const c = Data.compareDatasets($('#pA').value, $('#pB').value);
      $('#pOut').innerHTML = !c ? _T('Нет данных.') : (c.partial ? _T('<p>Один из наборов частичный — показаны только задокументированные отличия.</p>') : '') + (c.changes.length ? c.changes.map(x => esc({ rule: _T('Правило'), changed: _T('Изменено'), added: _T('Добавлено'), removed: _T('Удалено') }[x.kind] + ' · ' + x.key + ': ' + JSON.stringify(x.from) + ' → ' + JSON.stringify(x.to))).join('<br>') : _T('Отличий нет.'));
    });
  }
  function renderHistory() {
    const list = store.list().slice().reverse();
    $('#histCount').textContent = list.length ? '· ' + list.length : '';
    $('#history').innerHTML = (list.length ? list.slice(0, 30).map(r => '<div class="histrow ' + (S.rev && r.id === S.rev.id ? 'cur' : '') + '"><input type="checkbox" class="hsel" data-id="' + r.id + '"' + (S.compareSel.includes(r.id) ? ' checked' : '') + _T(' aria-label="Сравнить"><span title="') + esc((r.summary.explicit || []).join('\n')) + '">#' + r.seq + ' · ' + esc((r.summary.name || _T('Предмет')) + ' · ' + (r.summary.rarity || '') + ' ' + (r.summary.explicit || []).length + '/' + (r.summary.max ?? '?') + (r.summary.desecrated !== 'no' ? ' · D:' + r.summary.desecrated : '')) + (r.actual ? ' · ' + esc(r.actual.step || '') + ' → ' + esc({ as_planned: _T('по плану'), off_target: _T('нецелевой'), unexpected: _T('неожиданно') }[r.actual.verdict] || '') : '') + '</span>' +
      '<button class="btn ghost xs" data-act="open" data-id="' + r.id + _T('">Открыть</button><button class="btn ghost xs" data-act="emu" data-id="') + r.id + _T('">В эмулятор</button><button class="btn ghost xs" data-act="del" data-id="') + r.id + '">✕</button></div>').join('') : _T('<p class="muted">История пуста.</p>')) +
      (list.length ? _T('<div class="actions"><button class="btn ghost" id="hCompare">Сравнить отмеченные (2)</button><button class="btn ghost" id="hClear">Очистить историю</button></div><div id="hOut" class="muted small"></div>') : '');
    document.querySelectorAll('.hsel').forEach(c => c.addEventListener('change', () => { S.compareSel = [...document.querySelectorAll('.hsel:checked')].map(x => x.dataset.id).slice(-2); }));
    document.querySelectorAll('#history button[data-act]').forEach(b => b.addEventListener('click', () => {
      const id = b.dataset.id, act = b.dataset.act;
      if (act === 'open') openRevision(id);
      if (act === 'emu') { const r = store.get(id); if (r) { store.itemOf(r); S.session = Emulator.createSession(r.item); S.emuLog = [{ ok: true, text: _T('Загружена ревизия #') + r.seq + _T(' в эмулятор') }]; $('#emuCard').open = true; if (PCL.Skin) PCL.Skin.reveal($('#emuCard')); renderEmu(); } }
      if (act === 'del') { store.remove(id); if (!store.current()) location.reload(); else renderHistory(); }
    }));
    const hc = $('#hCompare'); if (hc) hc.addEventListener('click', () => {
      if (S.compareSel.length !== 2) { $('#hOut').textContent = _T('Отметьте две ревизии.'); return; }
      const [a, b] = S.compareSel.map(id => store.get(id)).sort((x, y) => x.seq - y.seq);
      const c = store.compare(a.id, b.id);
      $('#hOut').innerHTML = '#' + a.seq + ' → #' + b.seq + ': ' + [c.rarity && _T('редкость ') + c.rarity, _T('моды ') + c.counts.join(' → '), c.added.length && _T('добавлено: ') + c.added.join('; '), c.removed.length && _T('удалено: ') + c.removed.join('; '), c.changed.length && _T('изменено: ') + c.changed.join('; ')].filter(Boolean).map(esc).join('<br>');
    });
    const cl = $('#hClear'); if (cl) cl.addEventListener('click', () => { store.clear(); location.reload(); });
  }


  // ------------------------------------------------------------------ localisation (Українська / English)
  const I18N = root.PCL.I18N;
  function fillDatasets() { const v = $('#dataset').value; $('#dataset').innerHTML = Data.DATASETS.map(d => '<option value="' + d.id + '"' + (d.complete ? '' : ' disabled') + (d.default ? ' selected' : '') + '>' + esc(d.label + (d.complete ? '' : _T(' — только сравнение'))) + '</option>').join(''); if (v) $('#dataset').value = v; const one = Data.DATASETS.filter(d => d.complete).length < 2; $('#dataBadge').classList.toggle('single', one); $('#dataName').textContent = one ? Data.dataset().label : ''; } // nothing to choose from: plain text instead of a list
  function fillExamples() { $('#example').innerHTML = _T('<option value="">Пример…</option>') + Object.entries(EXAMPLES).map(([k, v]) => '<option value="' + k + '">' + esc(v[0]) + '</option>').join(''); }
  function renderSources() { $('#sources').innerHTML = Data.sourceList().map(s => '<a href="' + esc(s.url) + '" target="_blank" rel="noopener noreferrer" title="' + esc(s.use) + '">' + esc(s.name) + ' ↗</a>').join(''); }
  /** 8.0.0: one line a player can read; the build and the snapshot id are in its tooltip and on the About page. */
  function renderFooter() {
    const B = root.PCL.BUILD || {}, av = $('#appVer'), n = Data.SNAPSHOT ? Data.SNAPSHOT.bases : 0, f = $('#footer'); if (av) av.textContent = 'v' + (B.appVersion || '?');
    f.textContent = 'PoE2 Crafting Lab v' + (B.appVersion || '?') + ' · ' + _T('данные игры: ') + Data.dataset().label + (n ? _T(', предметов в базе: ') + n : _T(' (встроенный набор, полный пул только у Str/Int Boots)')) + _T(' · случайные исходы не гарантируются');
    f.title = 'build ' + (B.buildId || '—') + ' · ' + (B.buildDate || '') + (Data.SNAPSHOT ? ' · ' + Data.SNAPSHOT.id : '');
    const nt = document.createElement('p'); nt.className = 'ggg'; nt.textContent = "This product isn't affiliated with or endorsed by Grinding Gear Games in any way."; f.appendChild(nt);
  }
  function applyLanguage() {
    if (!I18N) return;
    const skip = new Set(['POOLS', 'ITEM_BASES', 'TEXT', 'SNAPSHOT', 'families', 'tiers', 'lines', 'DataSnapshot', 'Icons', 'I18N_DICT', 'raw']);
    for (const k of ['Data', 'Quality', 'Omens', 'Methods', 'Advisor', 'Engine', 'Tools', 'Emulator', 'Parser', 'Calc', 'State']) I18N.retranslate(root.PCL[k], skip);
    if (root.PCL.Methods) I18N.retranslate(root.PCL.Methods.registry(), skip);
    I18N.retranslate(EXAMPLES); I18N.retranslate(OPS);
    document.documentElement.lang = I18N.lang; document.title = I18N.ui('app.title');
    I18N.applyDom(document);
    const ls = $('#lang'); if (ls) ls.value = I18N.lang;
    fillDatasets(); fillExamples(); renderSources(); renderFooter(); renderPriceChip();
    if (S.rev) {
      // re-read the current revision so parser messages are in the new language; the stored history is unchanged
      try { if (S.rev.raw) { const it = Parser.parse(S.rev.raw); if (it && it.mods) S.rev = Object.assign({}, S.rev, { item: Object.assign(it, { revisionId: S.rev.item.revisionId }) }); } } catch (e) { /* keep the stored model */ }
      recompute();
    } else renderHistory();
  }
  if (I18N) I18N.onChange(() => { applyLanguage(); toast(I18N.ui('lang.switched')); });

  // ------------------------------------------------------------------ init
  // ------------------------------------------------------------------ PRICES (poe.ninja through the local service)
  const Prices = root.PCL.Prices;
  const svcMeta = document.querySelector('meta[name="pcl-service"]');
  S.svc = svcMeta ? { token: svcMeta.getAttribute('content'), base: location.origin, owner: svcMeta.getAttribute('data-owner') === '1' } : null;
  S.tradeClient = PCL.PriceCheck.createClient({ token: S.svc && S.svc.token, base: S.svc ? S.svc.base : '' });
  S.priceClient = Prices.createClient({ storage: (() => { try { return localStorage; } catch (e) { return null; } })(), token: S.svc && S.svc.token, base: S.svc ? S.svc.base : '' });
  const fmtC = v => v === null || v === undefined ? '—' : (Math.abs(v) >= 100 ? Math.round(v).toLocaleString(I18N ? I18N.locale() : undefined) : Math.abs(v) >= 10 ? v.toFixed(1) : v >= 0.01 || v === 0 ? v.toFixed(2) : v.toPrecision(2));
  const fmtTime = iso => { if (!iso) return '—'; const d = new Date(iso); return d.toLocaleString(I18N ? I18N.locale() : undefined, { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }); };
  function renderPriceChip() {
    const el = $('#priceChip'); if (!el) return;
    const pc = S.priceClient, b = pc.book(), f = pc.freshness();
    const lg = pc.state.leagues.find(l => l.id === pc.state.league);
    el.className = 'pricechip ' + f + (pc.state.status === 'loading' ? ' loading' : '');
    const ch = pc.change24h();
    const ic = $('#pcIcon'); if (ic && !ic.firstChild) { ic.innerHTML = iconHTML({ type: 'currency', id: 'divine', name: 'Divine Orb', icon: (Data.currency('divine') || {}).icon }); wireIcons(ic); }
    $('#pcRate').textContent = b.chaosPerDivine ? '1 Divine = ' + fmtC(b.chaosPerDivine) + ' Chaos' : 'Price unavailable';
    $('#pcMeta').textContent = b.chaosPerDivine
      ? (lg ? lg.name : pc.state.league || '') + ' · ' + fmtTime(b.divineFrom && b.divineFrom.fetchedAt) + (ch ? ' · ' + (ch.pct >= 0 ? '+' : '') + ch.pct.toFixed(1) + _T('% за 24 ч') : '') + (f === 'stale' ? ' · STALE' : '')
      : (pc.hasService() ? (pc.state.status === 'loading' ? _T('загрузка цен…') : _T('источник недоступен')) : _T('цены — в версии для Windows'));
    el.title = b.chaosPerDivine ? 'poe.ninja · ' + (pc.state.league || '') + ' · ' + (b.divineFrom ? b.divineFrom.fetchedAt : '') : '';
  }
  function budgetState() { try { return JSON.parse(localStorage.getItem('pcl-budget-v1') || '{}'); } catch (e) { return {}; } }
  function saveBudget(b) { try { localStorage.setItem('pcl-budget-v1', JSON.stringify(b)); } catch (e) { /* ignore */ } }
  // the user's own trade check of the guides (6.2.0) corrects the weights; it belongs to one league
  let proofLeague = null; const applyProof = () => { const l = S.priceClient.state.league || null; if (l === proofLeague && proofLeague !== null) return false; proofLeague = l; try { PCL.ClassValue.apply(localStorage, l); } catch (e) { /* storage is optional */ } return true; };
  applyProof();
  S.priceClient.onChange(() => { if (applyProof() && S.rev) recompute(); });
  S.priceClient.onChange(() => { renderPriceChip(); if (S.an && S.an.canPlan) { renderPlan(S.an); wireIcons($('#planCard')); } });
  // ------------------------------------------------------------------ CLIPBOARD (after the game's own Ctrl+C; no game memory access)
  // Read only after a clear manual action (button, hotkey, Ctrl+V); the clipboard is never monitored.
  const isItem = t => /Item Class\s*:/i.test(t || '');
  /** A new item from the clipboard, the hotkey or Ctrl+V anywhere: shows it. Tools that work on the current item stay open. */
  const ITEM_TOOLS = ['coach', 'whatif', 'batch', 'abyss', 'export', 'explorer'];
  function take(text, origin) {
    const act = PCL.ToolsUI && PCL.ToolsUI.state.active, home = $('#navHome');
    $('#raw').value = text; const res = ingest(text, origin);
    if (res.status !== 'rejected') document.dispatchEvent(new CustomEvent('pcl-took', { detail: origin }));
    if (act && !ITEM_TOOLS.includes(act) && res.status !== 'rejected' && home) home.click();
    return res;
  }
  async function readClipboard(auto) {
    try {
      let t = '';
      const r = S.svc && await fetch('/api/clip/read', { method: 'POST', headers: { 'X-PCL-Token': S.svc.token }, cache: 'no-store' }).catch(() => null); // desktop app: no permission question of the browser
      if (r && r.ok) t = (await r.json()).text || '';
      else { if (!navigator.clipboard || !navigator.clipboard.readText) throw new Error('clipboard'); t = await navigator.clipboard.readText(); }
      if (!isItem(t)) { if (!auto) toast(_T('В буфере нет предмета PoE2 — нажмите Ctrl+C над предметом в игре.')); return; }
      take(t, 'clipboard');
    } catch (e) { if (!auto) toast(_T('Браузер не дал прочитать буфер — нажмите Ctrl+V.')); }
  }
  function startClipboard() {
    const b = $('#clipPaste'); if (b) b.addEventListener('click', () => readClipboard(false));
    // Ctrl+V works anywhere in the window. A field keeps its own paste unless the text is an item: nobody searches for a whole item.
    document.addEventListener('paste', e => {
      if (e.defaultPrevented || S.compact) return; const t = e.clipboardData && e.clipboardData.getData('text'), el = e.target && e.target.closest ? e.target : document.body;
      if (el.closest('dialog[open]:not(#keyDlg), #raw, #coachPaste')) return;
      if (isItem(t)) { e.preventDefault(); if (el.blur) el.blur(); take(t, 'paste'); return; }
      if (!el.closest('input, textarea, select, [contenteditable]')) toast(t ? _T('В буфере не предмет PoE 2 — наведите на предмет в игре и нажмите Ctrl+C.') : _T('Буфер обмена пуст'));
    });
  }

  function startPrices() {
    renderPriceChip();
    if (!S.svc) return;
    const ping = () => fetch('/api/ping', { headers: { 'X-PCL-Token': S.svc.token }, cache: 'no-store' }).catch(() => {});
    ping(); setInterval(ping, 60e3);
    S.priceClient.loadLeagues().then(() => S.priceClient.refresh());
    setInterval(() => { if (!document.hidden) S.priceClient.refresh(); }, Prices.REFRESH_MS);
  }

  // ------------------------------------------------------------------ WHAT'S NEW (first start of a new version)
  const verOf = t => { const m = /^(\d+)\.(\d+)\.(\d+)/.exec(String(t || '')); return m ? m.slice(1).map(Number) : null; };
  const verCmp = (a, b) => { for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] < b[i] ? -1 : 1; return 0; };
  function whatsNew() {
    const B = root.PCL.BUILD || {}, cur = verOf(B.appVersion), KEY = 'pcl-seen-version';
    if (!cur) return;
    let seen = null; try { seen = localStorage.getItem(KEY); } catch (e) { return; }
    const save = () => { try { localStorage.setItem(KEY, B.appVersion); } catch (e) { /* ignore */ } };
    if (!seen) { save(); return; } // fresh install: nothing to compare with
    const sv = verOf(seen); if (!sv || verCmp(sv, cur) >= 0) { if (!sv) save(); return; }
    const lang = I18N && I18N.lang === 'en' ? 'en' : 'uk';
    const notes = (B.releaseNotes || []).filter(n => { const v = verOf(n.uk || n.en); return v && verCmp(v, sv) > 0 && verCmp(v, cur) <= 0; }).slice(0, 6);
    if (!notes.length) { save(); return; }
    $('#wnList').innerHTML = notes.map(n => { const t = String(n[lang] || n.uk || n.en); const m = /^(\d+\.\d+\.\d+)\s*[—-]\s*/.exec(t); return '<div class="wnitem"><b>' + esc(m ? m[1] : '') + '</b><p>' + esc((x => x.charAt(0).toUpperCase() + x.slice(1))(m ? t.slice(m[0].length) : t)) + '</p></div>'; }).join('');
    const dlg = $('#wnDlg'); if (dlg.showModal) dlg.showModal(); else dlg.setAttribute('open', '');
    $('#wnOk').addEventListener('click', () => { save(); dlg.close ? dlg.close() : dlg.removeAttribute('open'); }, { once: true });
  }

  // ------------------------------------------------------------------ "ADVICE IS WRONG" report
  /** comment and chat come from the assistant (7.7.0); without them the text field of the dialog is used */
  function fbReport(comment, chat) {
    const B = root.PCL.BUILD || {};
    return PCL.Feedback.build({ an: S.an, raw: S.rev ? S.rev.raw : '', chat, comment: comment !== undefined ? comment : ($('#fbComment') || {}).value || '', lang: I18N ? I18N.lang : null,
      app: { version: B.appVersion || null, build: B.build || null, desktop: !!S.svc }, data: { snapshot: Data.SNAPSHOT ? Data.SNAPSHOT.id : null, dataset: $('#dataset') ? $('#dataset').value : null },
      describe: (st, an) => Advisor.describeStep(st, an) });
  }
  function fbSaveFile(r) {
    const blob = new Blob([JSON.stringify(r, null, 2)], { type: 'application/json' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = PCL.Feedback.fileName(r); document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000); return a.download;
  }
  /** 7.9.1: the clipboard API is refused in some windows; the old way still works there. → Promise<boolean> */
  function copyText(t) {
    const old = () => { const a = document.createElement('textarea'), f = document.activeElement; a.value = t; a.style.cssText = 'position:fixed;top:0;left:0;opacity:0'; (document.querySelector('dialog[open]') || document.body).appendChild(a); a.select(); let ok = false; try { ok = document.execCommand('copy'); } catch (e) { /* refused */ } a.remove(); if (f && f.focus) f.focus({ preventScroll: true }); return ok; };
    return navigator.clipboard && navigator.clipboard.writeText ? navigator.clipboard.writeText(t).then(() => true, old) : Promise.resolve(old());
  }
  /** The link itself opens the page. What did not fit into it is copied, and the player is told where to paste it. → Promise<text> */
  function fbOpened(r) {
    if (!PCL.Feedback.issue(r).cut) return Promise.resolve(_T('Форма открыта в браузере. Проверьте её и нажмите Create.'));
    return copyText(PCL.Feedback.reportText(r)).then(ok => (ok ? _T('Форма открыта в браузере, полный отчёт скопирован. Вставьте его в последнее поле (Ctrl+V) и нажмите Create.') : _T('Форма открыта в браузере. Сохраните файл отчёта, перетащите его в последнее поле и нажмите Create.')));
  }
  function fbRefresh() { const a = $('#fbIssue'); if (a && S.an) a.href = PCL.Feedback.issueUrl(fbReport()); }
  document.addEventListener('click', ev => {
    const t = ev.target && ev.target.closest ? ev.target.closest('#fbOpen,#fbClose,#fbSave,#fbCopy,#fbIssue') : null; if (!t) return;
    const dlg = $('#fbDlg');
    if (t.id === 'fbOpen') { if (!S.an) return; $('#fbStatus').textContent = ''; fbRefresh(); if (dlg.showModal) dlg.showModal(); else dlg.setAttribute('open', ''); }
    if (t.id === 'fbClose') dlg.close ? dlg.close() : dlg.removeAttribute('open');
    if (t.id === 'fbIssue') { fbRefresh(); fbOpened(fbReport()).then(m => { $('#fbStatus').textContent = m; }); } // the click itself opens the link (default browser in the desktop app)
    if (t.id === 'fbSave') $('#fbStatus').textContent = _T('Файл сохранён в папку загрузок: ') + fbSaveFile(fbReport());
    if (t.id === 'fbCopy') {
      const txt = JSON.stringify(fbReport(), null, 2);
      copyText(txt).then(ok => { $('#fbStatus').textContent = ok ? _T('Отчёт скопирован.') : _T('Не удалось скопировать — сохраните файл.'); });
    }
  });
  document.addEventListener('input', ev => { if (ev.target && ev.target.id === 'fbComment') fbRefresh(); });

  // ------------------------------------------------------------------ EXTERNAL LINKS (EXE: the system's default browser)
  function startLinks() {
    if (!S.svc) return; // web version: the browser handles links itself
    document.addEventListener('click', ev => {
      const a = ev.target && ev.target.closest ? ev.target.closest('a[href]') : null;
      if (!a || ev.defaultPrevented || ev.button !== 0) return;
      let u; try { u = new URL(a.getAttribute('href'), location.href); } catch (e) { return; }
      if (!/^https?:$/.test(u.protocol) || u.origin === location.origin) return;
      ev.preventDefault();
      fetch('/api/open', { method: 'POST', headers: { 'X-PCL-Token': S.svc.token, 'Content-Type': 'application/json' }, body: JSON.stringify({ url: u.href }), cache: 'no-store' })
        .then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); })
        .catch(() => { window.open(u.href, '_blank', 'noopener'); }); // older service without /api/open
    }, true);
  }

  // ------------------------------------------------------------------ UPDATES (EXE: signed GitHub release)
  const UPD = { info: null, error: null, phase: 'idle', msg: '' };
  function updApi(path, method) {
    return fetch(path, { method: method || 'GET', headers: { 'X-PCL-Token': S.svc.token }, cache: 'no-store' }).then(r => r.json());
  }
  function checkUpdates(force) {
    if (!S.svc) return Promise.resolve();
    UPD.phase = UPD.phase === 'installing' ? UPD.phase : 'checking'; renderUpdates();
    return updApi('/api/update/check' + (force ? '?force=1' : '')).then(r => {
      UPD.info = r.info || null; UPD.error = r.ok ? null : r.error; if (UPD.phase === 'checking') UPD.phase = 'idle'; renderUpdates();
    }).catch(e => { UPD.error = e.message; if (UPD.phase === 'checking') UPD.phase = 'idle'; renderUpdates(); });
  }
  function installUpdate() {
    if (!UPD.info || !UPD.info.newer) return;
    const target = UPD.info.latest;
    UPD.phase = 'installing'; UPD.msg = _T('Скачиваю и проверяю подпись обновления…'); renderUpdates();
    updApi('/api/update/install', 'POST').then(r => {
      if (!r.ok) { UPD.phase = 'idle'; UPD.error = r.error; renderUpdates(); return; }
      UPD.msg = _T('Устанавливаю версию ') + target + _T('… Окно перезагрузится само, ваши данные сохранятся.'); renderUpdates();
      const t0 = Date.now();
      const poll = () => fetch('/api/health', { cache: 'no-store' }).then(x => x.json()).then(h => {
        if (h && h.version === target) location.reload(); else retry();
      }).catch(retry);
      const retry = () => { if (Date.now() - t0 > 180e3) { UPD.phase = 'idle'; UPD.error = _T('Обновление не подтвердилось за 3 минуты. Закройте окно и запустите приложение заново.'); renderUpdates(); } else setTimeout(poll, 1500); };
      setTimeout(poll, 2500);
    }).catch(e => { UPD.phase = 'idle'; UPD.error = e.message; renderUpdates(); });
  }
  function notesText(info) {
    const n = (info && info.notes) || {}; const lang = I18N ? I18N.lang : 'uk';
    return n[lang] || n.uk || n.en || '';
  }
  function updatesHTML() {
    const B = root.PCL.BUILD || {};
    if (!S.svc) return '<div class="updbox"><div class="sectionlabel">' + esc(_T('Обновления')) + '</div><p class="muted">' + esc(_T('Автообновление работает в приложении для Windows. Новые версии: ')) + '<a href="https://github.com/2klight/POE2-Crafting-Lab/releases/latest" target="_blank" rel="noopener noreferrer">GitHub Releases</a>.</p></div>';
    const i = UPD.info; let body;
    if (UPD.phase === 'installing') body = '<p class="updmsg">' + esc(UPD.msg) + '</p>';
    else if (UPD.phase === 'checking' && !i) body = '<p class="muted">' + esc(_T('Проверяю наличие новой версии…')) + '</p>';
    else if (i && i.newer) {
      body = '<p><b>' + esc(_T('Доступна версия ')) + esc(i.latest) + '</b>' + (i.size ? ' · ' + (i.size / 1048576).toFixed(1) + ' MB' : '') + (i.published ? ' · ' + esc(String(i.published).slice(0, 10)) : '') + '</p>' +
        (notesText(i) ? '<p class="muted small">' + esc(notesText(i)) + '</p>' : '') +
        (i.canAuto ? '<button class="btn primary mini" id="updInstall">' + esc(_T('Обновить до ')) + esc(i.latest) + '</button> <span class="muted small">' + esc(_T('Скачает установщик, проверит подпись и установит; окно перезагрузится.')) + '</span>'
          : '<a class="btn primary mini" href="' + esc(i.page) + '" target="_blank" rel="noopener noreferrer">' + esc(_T('Скачать новую версию')) + '</a> <span class="muted small">' + esc(_T('Портативную копию обновите вручную (или установите через Setup — тогда обновления будут автоматическими).')) + '</span>');
    } else if (i && !UPD.error) body = '<p>' + esc(_T('У вас последняя версия.')) + '</p>';
    else body = '';
    const err = UPD.error ? '<p class="muted small errt">' + esc(/no published release/.test(UPD.error) ? _T('Релизов пока нет — проверка повторится позже.') : _T('Не удалось проверить обновления: ') + UPD.error) + '</p>' : '';
    return '<div class="updbox" id="updBox"><div class="sectionlabel">' + esc(_T('Обновления')) + '</div><p class="muted small">' + esc(_T('Установлена версия ')) + 'v' + esc(B.appVersion || (i && i.current) || '?') +
      (i && i.checkedAt ? ' · ' + esc(_T('проверено ')) + esc(new Date(i.checkedAt).toLocaleString()) : '') + '</p>' + body + err +
      (UPD.phase !== 'installing' ? '<button class="btn ghost mini" id="updCheck">' + esc(_T('Проверить обновления')) + '</button>' : '') + '</div>';
  }
  function renderUpdates() {
    const chip = $('#updChip');
    if (chip) {
      const show = UPD.info && UPD.info.newer;
      chip.classList.toggle('hidden', !show);
      if (show) chip.textContent = (UPD.phase === 'installing' ? _T('Обновление… ') : _T('Обновить до ')) + UPD.info.latest;
    }
    const box = $('#updBox'); if (box) box.outerHTML = updatesHTML();
  }
  document.addEventListener('click', ev => {
    if (!ev.target) return;
    if (ev.target.id === 'updChip') { const a = $('#aboutBtn'); if (a) a.click(); }
    if (ev.target.id === 'updCheck') checkUpdates(true);
    if (ev.target.id === 'updInstall') installUpdate();
  });
  function startUpdates() {
    if (!S.svc) return;
    checkUpdates(false); setInterval(() => checkUpdates(false), 6 * 3600e3);
  }

  // ------------------------------------------------------------------ COMPACT WINDOW (on top of the game, desktop app)
  S.compact = (() => { try { return new URLSearchParams(location.search).get('view') === 'compact'; } catch (e) { return false; } })();
  /** Measured prices of this item, when the market valuation has run. */
  function marketOf(an) { const e = economicsOf(an); return e && e.measured ? { now: e.now, target: e.target, pass: e.pass } : null; }
  function renderCompact(an) {
    const box = $('#compactBox'); if (!box) return;
    const close = '<button class="btn ghost mini iconbtn round cpclose" id="cpClose" title="' + esc(_T('Скрыть до следующего предмета')) + '" aria-label="' + esc(_T('Скрыть до следующего предмета')) + '">✕</button>';
    if (!an || !an.item) { box.innerHTML = close + '<p class="muted">' + esc(_T('Скопируйте предмет в игре (Ctrl+C) и нажмите горячую клавишу.')) + '</p>'; return; }
    const it = an.item, c = an.capacity || {};
    const plan = an.strategies ? an.strategies[an.recommended] : null;
    const first = plan && (plan.steps.find(x => !x.optional) || plan.steps.find(x => x.finishing));
    const d = first ? Advisor.describeStep(first, an) : null;
    const price = $('#priceCard') && !$('#priceCard').classList.contains('hidden') ? ($('#priceBody .pchead') || {}).textContent || '' : '';
    const left = plan ? plan.steps.filter(x => !x.optional).length : 0, iv = PCL.Profit.invest(an), sg = PCL.Profit.signal(an, marketOf(an)), ck = first ? PCL.Profit.checkpoint(first, an) : null;
    box.innerHTML = close + '<div class="cphead"><b>' + esc(it.name || it.baseType || '') + '</b><span>' + esc([it.rarity, it.baseType && it.name ? it.baseType : '', c.maxPrefixes !== null && c.maxPrefixes !== undefined ? 'P ' + c.prefixes + '/' + c.maxPrefixes + ' · S ' + c.suffixes + '/' + c.maxSuffixes : ''].filter(Boolean).join(' · ')) + '</span></div>' + (sg ? '<div class="cpsig sg-' + sg.code + '"><b>' + esc({ craft: _T('Крафтить'), sell: _T('Продать'), drop: _T('Бросить') }[sg.code]) + '</b><span>' + esc(sg.why) + (iv ? ' · ' + iv.grade : '') + '</span></div>' : '') +
      (iv && iv.code === 'stop' && sg && sg.code !== 'craft' ? '<p class="cphalt">' + esc(iv.action) + '</p>' : d ? '<div class="cpstep"><small>' + esc(first.finishing ? _T('Финальный шаг') : _T('Следующий шаг')) + (left > 1 ? ' · ' + _T('шагов в плане: ') + left : '') + '</small><b>' + esc(d.title) + '</b><div class="cpicons">' + (first.components || []).map(x => iconHTML(x)).join('') + '</div><p>' + esc(d.action || '') + '</p>' + (ck ? '<p class="cphit"><b>' + esc(_T('Удача')) + ':</b> ' + esc(ck.hits.slice(0, 3).map(h => h.line).join(' · ')) + (ck.chance && ck.chance.hi > 0 ? ' <b>' + esc(PCL.Odds.text(ck.chance)) + '</b>' : '') + (ck.any && ck.any.hi > 0 ? ' · ' + esc(_T('что-то полезное')) + ' <b>' + esc(PCL.Odds.text(ck.any)) + '</b>' : '') + '</p>' : '') + '</div>'
        : '<div class="cpstep"><b>' + esc(_T('Крафт завершён')) + '</b></div>') +
      (price ? '<div class="cpprice"><small>Trade</small><b>' + esc(price) + '</b></div>' : '');
    wireIcons(box);
  }
  function openOverlay() { if (S.svc) fetch('/api/overlay', { method: 'POST', headers: { 'X-PCL-Token': S.svc.token }, cache: 'no-store' }).catch(() => {}); }
  function hideOverlay() {
    const done = r => { if (!r || !r.ok) { try { window.close(); } catch (e) { /* ignore */ } } };
    if (S.svc) fetch('/api/overlay/hide', { method: 'POST', headers: { 'X-PCL-Token': S.svc.token }, cache: 'no-store' }).then(done, () => done(null)); else done(null);
  }
  document.addEventListener('click', ev => { if (ev.target && ev.target.closest && ev.target.closest('#cpClose')) hideOverlay(); });
  if (chan) chan.onmessage = ev => {
    const m = ev && ev.data; if (S.compact && m && m.type === 'market' && m.key) { S.mvNum[m.key] = m.num; if (S.an) renderCompact(S.an); return; }
    if (!S.compact || !m || m.type !== 'item' || !m.text) return;
    if (S.rev && S.rev.raw === m.text.trim()) return; // already shown (the hotkey reaches both windows)
    $('#raw').value = m.text; ingest(m.text, 'sync');
  };

  function init() {
    if (I18N) { I18N.applyDom(document); document.title = I18N.ui('app.title'); if (S.compact) document.title = 'PCL Overlay · PoE2 Crafting Lab'; const ls = $('#lang'); ls.value = I18N.lang; ls.addEventListener('change', () => I18N.set(ls.value)); }
    if (S.compact) { document.body.classList.add('compact'); const m = $('main.appgrid'); if (m) { const b = document.createElement('section'); b.id = 'compactBox'; b.className = 'card compactbox'; m.insertBefore(b, m.firstChild); } }
    if (S.compact) renderCompact(null);
    const ob = $('#overlayBtn'); if (ob) { ob.classList.toggle('hidden', !S.svc || S.compact); ob.addEventListener('click', openOverlay); }
    fillDatasets();
    $('#dataset').addEventListener('change', () => { if (S.rev) recompute(); });
    fillExamples();
    $('#example').addEventListener('change', e => { const ex = EXAMPLES[e.target.value]; if (!ex) return; $('#raw').value = ex[1]; ingest(ex[1], 'example'); e.target.value = ''; });
    $('#update').addEventListener('click', () => ingest($('#raw').value, 'button'));
    $('#raw').addEventListener('paste', e => {
      const text = e.clipboardData && e.clipboardData.getData('text');
      // A full item paste always replaces the previous text — never appended to the old item.
      if (text && /Item Class\s*:/i.test(text)) { e.preventDefault(); $('#raw').value = text; ingest(text, 'paste'); }
      else setTimeout(() => ingest($('#raw').value, 'paste'), 0);
    });
    $('#raw').addEventListener('drop', () => setTimeout(() => ingest($('#raw').value, 'drop'), 0));
renderSources(); renderFooter(); startPrices(); startClipboard(); startLinks(); startUpdates(); if (!S.svc || S.compact) whatsNew(); // desktop app: settings-ui.js shows it after the key check
    // Resume the last session's current revision (history is never destroyed by a new paste).
    const cur = store.current();
    if (cur && cur.item) { $('#raw').value = cur.raw; S.session = Emulator.createSession(cur.item); analyze(cur, store.beginRun(), true); }
    else renderHistory();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
  root.PCL.Updates = { html: updatesHTML, check: checkUpdates, state: UPD };
  root.PCL.UI = { rollHTML, compact: S.compact, halted, goOn, haltHTML, readClipboard, take, whatsNew, fmtC, fmtTime, budgetState, saveBudget, renderPriceChip, manualPrices, state: S, store, ingest, openRevision, recompute, render, report: fbReport, saveReport: fbSaveFile, openedReport: fbOpened, copyText, applyLanguage, EXAMPLES, iconHTML, wireIcons, esc, toast, prices, savePrices, workerSource, currentPlan, modKey };
})(typeof globalThis !== 'undefined' ? globalThis : this);
