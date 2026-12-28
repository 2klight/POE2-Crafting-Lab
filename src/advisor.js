/* PoE2 Crafting Lab — ENGINE 3: CRAFTING ADVISOR
 * Deterministic explanations on top of the calculation engine. The advisor never creates
 * probabilities, recipes or game rules: it only words the engine's structured output.
 */
(function (root) {
  'use strict';
  const _T = s => (globalThis.PCL && globalThis.PCL.I18N ? globalThis.PCL.I18N.T(s) : s);
  const PCL = root.PCL = root.PCL || {};
  const Data = PCL.Data || (typeof require !== 'undefined' ? require('./data.js') : null);
  const Quality = PCL.Quality || (typeof require !== 'undefined' ? require('./quality.js') : null);

  const L = c => Data.CATEGORY_LABELS[c] || c || _T('любой мод');
  const sideRu = s => (s === 'Prefix' ? 'Prefix' : s === 'Suffix' ? 'Suffix' : _T('случайную сторону'));
  const range = r => (r ? (r[0] === r[1] ? String(r[0]) : r[0] + '–' + r[1]) : '');
  const list = arr => arr.filter(Boolean).join(', ');

  function stateText(s) {
    if (!s) return '—';
    if (s.rarity === 'Normal') return _T('Normal · 0 модов');
    let t = s.rarity + ' ' + s.count + '/' + s.max + ' · P ' + s.prefixes + '/' + s.maxPrefixes + ' · S ' + s.suffixes + '/' + s.maxSuffixes;
    if (s.unknown) t += ' · ? ' + s.unknown;
    return t;
  }

  function modText(an, idx) { const m = an.item.mods[idx]; return m ? m.lines.join(' / ') : '—'; }

  function oddsText(odds) {
    if (!odds) return null;
    const base = _T('Точная вероятность: Unknown — GGG не публикует spawn weights PoE 2. Шанс удачи в шаге — оценка сообщества.');
    if (odds.total === undefined) return base;
    const scope = odds.side ? _T('на стороне ') + odds.side : _T('в пуле');
    const lvl = odds.minLevel ? _T(' (уровень мода ≥ ') + odds.minLevel + ')' : '';
    return _T('Кандидатов ') + scope + lvl + ': ' + odds.total + _T(' семейств, целевых — ') + odds.targets + '. ' + base;
  }

  function essenceTierNote(an, e) {
    const pool = an.pool, r = e.byClass[an.item.itemClass];
    if (!pool || !r) return '';
    const fam = pool.families.find(f => f.id === e.family);
    if (!fam) return '';
    const t = fam.tiers.find(x => x.ranges[0][0] === r[0] && x.ranges[0][1] === r[1]);
    const best = fam.tiers.find(x => !an.item.itemLevel || x.ilvl <= an.item.itemLevel);
    if (!t || !best) return '';
    return _T(' Это уровень T') + t.tier + ' (' + t.name + _T('); лучший тир на iLvl ') + an.item.itemLevel + ' — T' + best.tier + ' (' + range(best.ranges[0]) + ').';
  }


  /** Outcome branch of an Exalted step: what happened and the next safe action. */
  function branchText(b, step) {
    const sd = list(b.sides || []);
    if (b.type === 'desired') return _T('Нужные моды на нужных сторонах → следующий шаг плана.');
    if (b.type === 'partial') return _T('Нецелевой мод на стороне с запасным слотом (') + sd + _T(') → цель ещё помещается: вставьте предмет и пересчитайте.');
    if (b.type === 'bad') return _T('Нецелевой мод занял слот, нужный для цели (') + sd + _T(') → цель там возможна только через замену; пересчитайте и решите, стоит ли риск.');
    return _T('Все свободные слоты заняты нецелевыми модами → добавлением цель недостижима: замена мода или новая база.');
  }

  /** One replacement option: what it removes, where the result comes from, what it can cost. */
  function optionText(o, v, step) {
    const names = { whittling: 'Omen of Whittling + Chaos Orb', forgemark: 'Forgemark → Reforging', annul_exalt: _T('Annulment + Exalted с Omen стороны'), abyss_replace: 'Abyss: Necromancy + Bone → Reveal', hysteria: 'Essence of Hysteria + Crystallisation' };
    const parts = [names[o.method] || o.method];
    parts.push(o.removal === 'exact' ? _T('удаляет именно «') + v + '»' : o.removal === 'one_of' ? _T('удаляет один из модов с наименьшим уровнем (') + o.removalPool + _T(' шт., уровень ') + o.modLevel + ')' : _T('удаляет случайный мод стороны (1 из ') + o.removalPool + ')');
    parts.push(o.result === 'random_fractured' ? _T('новый мод случайный и становится Fractured — навсегда, даже если он не нужен') : o.result === 'choice_of_3' ? _T('выбор 1 из 3 случайных модов') : o.result === 'guaranteed' ? _T('добавляет известный мод') : _T('новый мод случайный'));
    if (o.keepersAtRisk) parts.push(_T('может снять ценный мод (KEEP): ') + o.keepersAtRisk);
    if (o.newMechanic) parts.push(_T('механика 1.0 — только если обычные способы не подходят'));
    return parts.join('; ') + '.';
  }


  /** 7.0.3: the better orb that waits for the item's price, and the item price from which it pays. */
  function dearText(orb) {
    const v = orb.rows.filter(r => r.why === 'value_unknown').pop();
    return v.name + _T(' стоит ') + Math.round(v.price) + _T(' Chaos, а цена предмета неизвестна. ') + (typeof v.paysFrom !== 'number' ? _T('Шанс на хороший мод он здесь не повышает.') : _T('Он окупается, если предмет уже стоит примерно от ') + Math.max(1, Math.round(v.paysFrom)) + ' Chaos.');
  }
  const chaosText = v => { const D = PCL.Prices && PCL.Prices.fmtNum; const n = v >= 100 ? Math.round(v) : v >= 10 ? Math.round(v) : Math.round(v * 10) / 10; return (D ? D(n) : n) + ' Chaos'; };
  /** 7.1.0: jewellery steps worth knowing about that the plan does not do by itself (Sovereign Alloy, +3 → +4 to skills). Texts only. */
  function jewelHints(an, prices) {
    const C = PCL.Catalyst, item = an && an.item, out = []; if (!C || !item || item.rarity === 'Normal') return out;
    const plan = an.strategies && an.strategies[an.recommended], essenceAhead = plan && plan.steps.some(s => s.kind === 'essence' || s.kind === 'peob');
    const keep = (an.quality || []).filter(q => q.rec === 'KEEP' || q.locked).map(q => q.index);
    const a = essenceAhead ? null : C.alloy(item, { keep, prices, priceId: 'essence-sovereign-alloy--ess-enchantmentheistarmour' });
    if (a) out.push({ code: 'alloy', text: 'Sovereign Alloy: ' + _T('даёт Prefix «+20–30% к значениям сопротивлений». Сумма сопротивлений ') + a.now + '% → ' + a.lo + '–' + a.hi + '%. ' +
      _T('Взамен уберёт один случайный ') + (a.onlyPrefix ? 'Prefix' : _T('мод')) + ' (' + a.lossOf + _T(' на выбор, полезных среди них ') + a.loss + ').' + (a.cost !== null ? _T(' Цена ') + chaosText(a.cost) + '.' : '') + _T(' Нельзя, если на предмете уже есть crafted-мод.') });
    const k = C.skillBreakpoint(item);
    if (k && !k.reached) out.push({ code: 'skill', text: _T('Уровень умений +') + k.from + ' → +' + k.to + _T(': нужно ') + k.need + '% ' + _T('качества ') + k.name + (k.ok ? ' (' + k.units + _T(' шт. на Rare).') : _T(', а максимум здесь ') + k.max + '%. ' + _T('Essence of the Breach (Prefix) поднимает максимум качества на 20%.')) });
    return out;
  }
  /** 7.1.0: an Exalted Orb steered by Catalyst quality — what is applied, what it changes and from which item price it pays off. */
  function steerText(st, step, an) {
    const kit = (st.units ? st.units + ' × ' + st.name + ' + ' : '') + st.omens.map(id => (Data.omen(id) || { name: id }).name).join(' + ') + ' + ' + (Data.currency(st.orb) || { name: st.orb }).name;
    const O = PCL.Odds, P = PCL.Profit, at = x => { const c = x && P && an ? P.checkpoint(x, an) : null; return c && c.chance && c.chance.hi > 0 ? c.chance : null; };
    const a = at(st.use ? st.other : step), b = at(st.use ? step : st.other), chance = O && a && b && b.lo + b.hi > a.lo + a.hi ? O.text(a) + ' → ' + O.text(b).replace(/^≈\s*/, '') : '';
    const extra = st.plan && st.planFrom ? st.plan.cost - st.planFrom.cost : null;
    return { kit, chance, mult: Math.round(st.mult * 10) / 10, extra: extra === null ? '' : (extra >= 0 ? '+' : '−') + chaosText(Math.abs(extra)), pays: st.paysFrom && st.paysFrom > 1 ? chaosText(st.paysFrom) : '' };
  }
  /** Why this Normal / Greater / Perfect version (a higher version narrows the pool; it never guarantees a tier or mod). */
  function orbWhy(orb, an) {
    if (!orb) return '';
    const ch = orb.rows.find(r => r.id === orb.chosen) || orb.rows[0], n0 = orb.rows[0];
    const hi = orb.rows.slice(1).find(r => r.why && r.why !== 'narrower_pool' && r.why !== 'higher_level_filler') || orb.rows[1];
    const cnt = r => r && r.total !== null ? r.targets + _T(' из ') + r.total : '—';
    const cats = arr => list(arr.map(L));
    const tail = ch !== n0 && orb.rows.some(r => r.why === 'value_unknown') ? ' ' + dearText(orb) : '';
    switch (ch.why) {
      case 'narrower_pool': return ch.name + _T(': минимальный уровень мода ') + ch.minLevel + _T('; целевых модов в пуле ') + cnt(ch) + _T(' (у обычной версии ') + cnt(n0) + _T(') — низкие тиры исключены, ни одна цель не теряется.') + tail;
      case 'higher_level_filler': return ch.name + _T(': целей для этого слота нет — более высокий минимальный уровень даёт более сильный мод-заполнитель.');
      case 'ilvl': return _T('Обычная версия: Item Level ') + ((an && an.item && an.item.itemLevel) || '?') + _T(' ниже минимального уровня мода у ') + (hi ? hi.name : 'Greater') + '.';
      case 'loses_target': return _T('Обычная версия: ') + (hi ? hi.name : 'Greater') + _T(' убрал бы из пула нужные моды: ') + cats(hi && hi.lost.length ? hi.lost : orb.needed) + '.';
      case 'worse_share': return _T('Обычная версия: у ') + (hi ? hi.name : 'Greater') + _T(' доля целевых модов в пуле ниже (') + cnt(hi) + _T(' против ') + cnt(n0) + ').';
      case 'no_pool': return _T('Обычная версия: пул модов базы не загружен — эффект Greater / Perfect проверить нельзя.');
      case 'gate_low_quality': return _T('Обычная версия: Greater / Perfect стоит брать для уже хорошего предмета (большинство ценных модов T1–T3); здесь это не так.');
      case 'value_unknown': return _T('Обычная версия: ') + dearText(orb);
      case 'too_expensive': return _T('Обычная версия: по текущим ценам Greater / Perfect дороже на одну цель в пуле.');
      default: return _T('Обычная версия: Greater / Perfect для этого действия не дают преимущества.');
    }
  }
  const ABYSS_WHY = {
    better_control: () => _T('Abyss используется: Reveal даёт выбор 1 из 3 среди модов, где есть цели; слот свободен — имеющиеся моды не рискуют.'),
    keep_risk: () => _T('Abyss отклонён: маршрут рискует KEEP-модами.'),
    side_block: () => _T('Abyss отклонён: маршрут может заблокировать нужную сторону.'),
    fewer_targets: () => _T('Abyss отклонён: маршрут даёт меньше целевых модов.'),
    blind: () => _T('Abyss отклонён: в пуле одного из шагов нет целевых модов.'),
    cost: () => _T('Abyss отклонён: дороже обычного маршрута без выигрыша в качестве.'),
    no_advantage: () => _T('Abyss отклонён: преимущества над обычным маршрутом нет.'),
    class: () => _T('Abyss недоступен: Abyssal Bones не подходят к этому классу предметов.'),
    ilvl: () => _T('Abyss недоступен: Item Level выше допустимого для подходящих Bones.'),
    corrupted: () => _T('Abyss недоступен: предмет Corrupted.'),
    already: () => _T('Abyss недоступен: на предмете уже есть Desecrated-мод (Omen of Light + Annulment может его снять).'),
    full: () => _T('Abyss не на свободный слот: слоты заполнены — Bone удалил бы случайный мод (см. способы замены).'),
    no_target: () => _T('Abyss отклонён: в Desecrated-пуле нет нужных модов для свободных слотов.'),
    after_regal: () => _T('Abyss станет доступен после Regal: Desecration работает только на Rare.'),
    not_applicable: () => _T('Abyss в этом маршруте не применим.')
  };
  const ROUTE_LABEL = { ordinary: () => _T('Обычные Orbs / Essences / Omens'), abyss_side: () => _T('С Abyss на сторону с последним свободным слотом'), abyss_last: () => _T('С Abyss на последний слот') };
  /** Route comparison of Optimal Craft for the plan card. */
  function routeSummary(plan) {
    if (!plan || !plan.routes) return null;
    const metric = m => [m.reachesFull ? _T('цель достигается') : _T('цель не достигается'), _T('целей: ') + m.plannedTargets, _T('случайных шагов: ') + m.randomSteps, m.choiceSteps ? _T('выбор 1 из 3: ') + m.choiceSteps : '', m.sideBlock ? _T('риск блокировки стороны') : '', m.keepRisk ? _T('KEEP под риском: ') + m.keepRisk : '', _T('ресурсов: ') + m.resources + (m.cost !== null ? ' (' + Math.round(m.cost * 100) / 100 + ' c)' : '')].filter(Boolean).join(' · ');
    const code = plan.abyss && plan.abyss.decision ? plan.abyss.decision.code : 'not_applicable';
    return {
      abyss: (ABYSS_WHY[code] || ABYSS_WHY.not_applicable)(), abyssCode: code, abyssUsed: !!(plan.abyss && plan.abyss.decision && plan.abyss.decision.used),
      routes: plan.routes.map(r => ({ id: r.id, label: (ROUTE_LABEL[r.id] || (() => r.id))(), chosen: r.chosen, metrics: metric(r.metrics), steps: r.steps.map(x => x.components.map(id => { const c = Data.currency(id) || Data.omen(id) || Data.essence(id) || Data.bone(id); return c ? c.name : id; }).join(' + ') || x.kind) })),
      alternative: plan.alternative ? (ROUTE_LABEL[plan.alternative.id] || (() => plan.alternative.id))() : null,
      sides: plan.abyss && plan.abyss.sides ? plan.abyss.sides.map(x => x.side + ': ' + (x.free === null ? '—' : _T('свободно ') + x.free) + _T(', кандидатов ') + x.candidates + _T(', целевых ') + x.targets + (x.effect === 'removes_random' ? _T(' · Bone удалит случайный мод (KEEP под риском: ') + x.keepersAtRisk + ')' : '')) : [],
      bone: plan.abyss && plan.abyss.bone ? plan.abyss.bone.name : null
    };
  }

  /** 5.8.4: concrete Desecrated mods worth taking at the Well of Souls, for the step's side only. */
  function abyssPickList(an, step) {
    const E = PCL.Engine;
    if (!E || !E.abyssPicks || !an || !step || !step.side) return [];
    const p = E.abyssPicks(an, { side: step.side, minLevel: step.bone ? step.bone.minModLevel || 0 : undefined });
    const sd = p && p.sides.find(x => x.side === step.side);
    return sd ? sd.best.concat(sd.good).slice(0, 3).map(r => r.best ? r.best.text : r.text) : [];
  }
  function describeStep(step, an) {
    const core = an.profile && Object.entries(an.profile.prefix).concat(Object.entries(an.profile.suffix)).find(([, w]) => w >= 100);
    const coreLabel = core ? L(core[0]) : null;
    const names = step.components.map(c => c.name);
    const d = { n: step.n, kind: step.kind, components: step.components, optional: !!step.optional, finishing: !!step.finishing, random: !!step.random, conditional: !!step.conditional, decision: !!step.decision, requiredState: stateText(step.before), nextState: stateText(step.after),
      title: '', action: '', reason: '', expected: '', risk: '', riskLevel: 'low', failures: [], next: _T('Вставьте обновлённый предмет и нажмите UPDATE ITEM & RECALCULATE.'), odds: oddsText(step.odds), alternatives: [], omenSearch: step.omenSearch || null };
    const planned = step.after && step.after.planned ? step.after.planned : [];
    switch (step.kind) {
      case 'transmute':
        d.title = 'Normal → Magic';
        d.action = _T('Примените ') + names[0] + _T(' к Normal-базе.');
        d.reason = coreLabel ? _T('Ищем ключевой мод профиля — ') + coreLabel + _T('. Transmutation добавляет 1 случайный модификатор.') : _T('Перевод в Magic с одним случайным модификатором.');
        if (step.components[0].id === 'greater-transmute') d.reason += _T(' Greater-версия убирает тиры ниже уровня 44 (Craftman 1.0).');
        d.expected = _T('Magic 1/2: один случайный мод.');
        d.risk = _T('Мод случайный, нужный не гарантирован.'); d.riskLevel = 'medium';
        d.failures = [coreLabel ? _T('Нет ') + coreLabel + _T(': если вторая сторона свободна, Augmentation даст ещё одну попытку; если после этого ') + coreLabel + _T(' нет — возьмите новую базу (дешевле, чем исправлять).') : _T('Нецелевой мод: продолжайте, план пересчитается.')];
        break;
      case 'augment':
        d.title = _T('Второй Magic-мод');
        d.action = _T('Примените ') + names[0] + '.';
        d.reason = step.forcedSide ? _T('Свободна только сторона ') + step.forcedSide + _T(' — новый мод обязательно станет ') + step.forcedSide + '.' : _T('Есть свободный слот Magic.');
        d.expected = 'Magic 2/2.' + (planned.length ? _T(' Желательно: ') + list(planned.filter(p => p.side === step.forcedSide).map(p => L(p.category))) + '.' : '');
        d.risk = _T('Мод случайный.'); d.riskLevel = 'medium';
        d.failures = [_T('Нецелевой мод — не страшно: его сторону можно заменить позже, а ') + (coreLabel || _T('ценный мод')) + _T(' сохранится при переходе в Rare.')];
        break;
      case 'essence': {
        const e = step.essence, r = e.byClass[an.item.itemClass];
        d.title = _T('Magic → Rare с гарантированным модом');
        d.action = _T('Примените ') + e.name + _T(' к Magic-предмету.');
        d.reason = _T('Essence переводит предмет в Rare, сохраняет текущие моды и гарантированно добавляет ') + L(e.category) + ' (' + e.side + ', +' + range(r) + ').' + essenceTierNote(an, e) +
          _T(' Выбрана по профилю ') + an.profile.label + ': ' + L(e.category) + _T(' — один из главных недостающих модов. Regal добавил бы случайный мод.');
        // 6.1.1: why the guaranteed mod is a Suffix on armour
        if (an.profile.defenceKind && e.side === 'Suffix') d.reason += _T(' Essence of the Body здесь не нужна: её Life среднего тира занял бы Prefix, а Prefix оставлены под защиту.');
        d.expected = _T('Rare 3/6: текущие моды + ') + L(e.category) + '.';
        d.risk = _T('Детерминированный результат; случайно только число в диапазоне.'); d.riskLevel = 'low';
        d.failures = [_T('Неудачного исхода по составу нет. Если Essence недоступна — Regal Orb (+ Omen of ') + (e.side === 'Prefix' ? 'Sinistral' : 'Dextral') + _T(' Coronation) даст случайный ') + e.side + '.'];
        d.alternatives = (step.alternatives || []).map(a => a.name + ' — ' + L(a.category) + ' (' + a.side + ')');
        break;
      }
      case 'regal':
        d.title = 'Magic → Rare';
        d.action = names.length > 1 ? _T('Активируйте ') + names[0] + _T(', затем примените ') + names[1] + '.' : _T('Примените ') + names[0] + '.';
        d.reason = _T('Подходящей Essence для этого класса нет в базе данных. Regal сохраняет текущие моды и добавляет 1 случайный') + (step.side ? ' ' + step.side + ' (Omen).' : '.');
        d.expected = 'Rare 3/6.'; d.risk = _T('Добавленный мод случайный.'); d.riskLevel = 'medium';
        d.failures = [_T('Нецелевой мод: план пересчитает заполнение оставшихся слотов.')];
        break;
      case 'exalt': {
        const miss = (step.addedCategories || []).map(L);
        const sides = step.sides && step.sides.length ? step.sides : [step.side];
        const omenIds = step.components.filter(c => c.type === 'omen').map(c => c.id);
        const greater = omenIds.includes('omen-greater-exaltation');
        const sideOmen = omenIds.find(id => /sinistral|dextral/.test(id));
        // The title never claims a side layout the Orb does not guarantee: it names the targets with their sides and says the result is random.
        const tgt = [...new Set(miss)].map(c => { const pl = planned.find(p => L(p.category) === c); return pl ? c + ' (' + pl.side + ')' : c; });
        const where = step.sideRandom || step.sameSideRisk ? _T('Prefix или Suffix') : sides.length > 1 ? 'Prefix / Suffix' : sides[0];
        d.title = step.filler ? _T('Заполнить ') + where + ' (Best Available)' : (step.adds > 1 ? _T('Попытка: +2 случайных мода → цели ') : _T('Попытка: +1 случайный мод → цель ')) + list(tgt);
        const omen = step.components.filter(c => c.type === 'omen').map(c => c.name);
        const orb = step.components[step.components.length - 1].name;
        d.action = omen.length ? _T('Положите в инвентарь ') + list(omen) + _T(', затем примените один ') + orb + '.' : _T('Примените ') + orb + '.';
        if (greater && sideOmen) d.reason = _T('Omen of Greater Exaltation добавляет два мода, ') + (sideOmen.includes('dextral') ? 'Dextral' : 'Sinistral') + _T(' Exaltation направляет оба в ') + step.side + _T(' — одним Exalted Orb заполняются оба нужных слота.');
        else if (greater) d.reason = step.forcedSide ? _T('Omen of Greater Exaltation добавляет два мода; свободные слоты есть только там, где нужны цели, поэтому Omen стороны не нужен.') : _T('Omen of Greater Exaltation добавляет два мода; цели есть на обеих сторонах, поэтому Omen стороны не нужен.');
        else if (sideOmen) d.reason = _T('Свободны обе стороны; Omen направляет мод в ') + step.side + _T(', где не хватает цели.');
        else d.reason = step.sideRandom ? _T('Свободны обе стороны и на обеих не хватает целей — Omen стороны не нужен, Exalted может попасть на любую.') : _T('Свободна только сторона ') + step.side + _T(' — Exalted может добавить мод только туда, Omen не нужен.');
        if (step.steer && step.steer.use) {
          const st = step.steer, t = steerText(st, step, an);
          d.title = (step.adds > 1 ? _T('Направленный Exalted: +2 мода → цели ') : _T('Направленный Exalted: +1 мод → цель ')) + list(tgt);
          d.action = (step.components.some(c => c.type === 'catalyst') ? _T('Наносите ') + st.name + _T(', пока качество не дойдёт до ') + st.quality + _T('% (не больше ') + st.units + _T(' шт.). ') : _T('Качество ') + st.name + ' (' + st.quality + _T('%) уже на предмете. ')) + _T('Положите в инвентарь ') + list(omen) + _T(', затем примените один ') + orb + '.';
          d.reason = 'Omen of Catalysing Exaltation' + _T(' тратит всё качество и усиливает моды с тегом ') + st.tags.join('/') + _T(' в пуле примерно в ') + t.mult + _T(' раза (оценка Craft of Exile).') + (t.chance ? _T(' Шанс нужного мода: ') + t.chance + '.' : '') +
            (t.extra ? _T(' Весь план: ') + t.extra + _T(', нужных модов в среднем больше.') : '') + (t.pays ? _T(' Окупается, если предмет стоит от ') + t.pays + '.' : '');
          d.steer = { use: true, text: (t.chance ? _T('Шанс нужного мода: ') + t.chance : '') + (t.extra ? ' · ' + _T('весь план ') + t.extra : '') };
          if (step.components.some(c => c.type === 'catalyst')) d.failures0 = _T('Один Catalyst даёт 1% качества, иногда 2%, поэтому штук часто уходит меньше. Цена посчитана по максимуму.');
        } else if (step.steer) {
          const t = steerText(step.steer, step, an);
          d.steer = { use: false, text: _T('Вариант с катализаторами: ') + t.kit + '.' + (t.chance ? _T(' Шанс нужного мода: ') + t.chance + '.' : '') + (t.extra ? _T(' Весь план ') + t.extra + '.' : '') + (t.pays ? _T(' Окупается, если предмет стоит от ') + t.pays + '.' : '') };
          d.alternatives.push(d.steer.text);
        }
        if (step.minLevel) d.reason += ' ' + orb + _T(' исключает моды ниже уровня ') + step.minLevel + _T(' — меньше слабых тиров.');
        if (step.filler) d.reason += _T(' Целевых модов для этой стороны не осталось — слот заполняется лучшим доступным (включена настройка «Заполнять все слоты»).');
        if (step.omenSearch) {
          const rows = step.omenSearch.rows.filter(r => r.feasible && !r.redundant);
          const alt = rows.find(r => r.id !== step.omenSearch.best);
          d.reason += _T(' Сравнено ') + step.omenSearch.rows.length + _T(' комбинаций Omens') + (step.omenSearch.mode === 'cost' ? _T(' по введённым ценам') : _T(' по количеству ресурсов и применений')) + '.';
          if (alt) d.alternatives.push(alt.label + ' — ' + alt.total + _T(' ресурс(а), ') + alt.ops + _T(' применени') + (alt.ops === 1 ? _T('е') : _T('я')) + (alt.guaranteedSides ? '' : _T(', сторона не гарантирована')) + '.');
          if (step.omenSearch.costNote) d.reason += ' ' + step.omenSearch.costNote;
        }
        d.expected = stateText(step.after) + (step.adds > 1 ? _T(' (+2 мода).') : ' (+1 ' + (step.sideRandom ? _T('мод') : step.side) + ').');
        d.risk = _T('Какой именно мод появится — случайно.') + (step.adds > 1 ? _T(' Оба мода случайны — может выпасть два нецелевых.') : '');
        if (step.sameSideRisk) d.risk += _T(' Оба мода могут лечь на одну сторону: тогда цель другой стороны не получит слот, а лишний мод займёт место.');
        d.riskLevel = step.sameSideRisk ? 'high' : 'medium';
        d.short = step.sameSideRisk ? _T('Случайно; оба мода могут лечь на одну сторону') : _T('Случайный мод; цель не гарантирована');
        d.exact = _T('Вероятность точной комбинации неизвестна: веса появления модов в данных отсутствуют.');
        d.patterns = (step.patterns || []).map(p => 'P+' + p.Prefix + ' / S+' + p.Suffix + (p.wasted ? _T(' — лишний мод на стороне без цели') : _T(' — все моды на стороны с целями')));
        d.branches = (step.branches || []).map(b => ({ type: b.type, text: branchText(b, step) }));
        d.failures = [_T('Выпал нецелевой мод: слот занят. Вставьте предмет — план пересчитает варианты замены (они не выполняются автоматически).')];
        if (d.failures0) { d.failures.unshift(d.failures0); delete d.failures0; }
        if ((step.alternatives || []).includes('abyss_fill')) d.alternatives.push(_T('Abyss: Abyssal Bone (+ Necromancy-Omen стороны) → Reveal в Well of Souls — выбор 1 из 3 вместо одного случайного мода. Только один раз на предмет.'));
        break;
      }
      case 'replace_options': {
        const v = step.removes ? modText(an, step.removes.index) : '';
        const want = (step.wanted || []).map(L);
        d.title = (step.optional ? _T('Необязательно: ') : '') + _T('убрать «') + v + _T('» → случайный мод') + (want.length ? _T(' (цель ') + list(want) + _T(' не гарантирована)') : '');
        d.action = _T('Выберите один способ ниже — или оставьте предмет как есть. Ничего не выполняется автоматически.');
        d.reason = _T('Сторона ') + step.side + _T(' заполнена. Мод «') + v + _T('» помечен как заменяемый (низкий приоритет для этого предмета). ') +
          ((step.atRisk || []).length ? _T('На этой стороне есть ценные моды (KEEP): ') + list(step.atRisk.map(m => modText(an, m.index))) + _T(' — способ со случайным удалением может снять их.') : _T('Других ценных модов на этой стороне нет.'));
        d.expected = _T('Если замена удастся: ') + list(want) + _T(' на месте ') + v + '.';
        d.risk = _T('Новый мод всегда случайный; ни один способ не гарантирует нужный мод.'); d.riskLevel = 'high';
        d.short = _T('Решение за вами; результат случайный');
        d.options = (step.options || []).map(o => ({ method: o.method, components: o.components, text: optionText(o, v, step) }));
        d.failures = [_T('Если риск неприемлем — оставьте предмет: текущие моды сохраняются.')];
        d.next = _T('После выбранного действия вставьте предмет и пересчитайте.');
        break;
      }
      case 'replace': {
        const v = step.removes ? modText(an, step.removes.index) : null;
        const want = planned.filter(p => p.side === step.side).map(p => L(p.category)).pop();
        const weak = step.removes && (step.removes.verdict === 'low' || step.removes.verdict === 'bad');
        // Never present a replacement as "X → target": the removal may be exact, the new mod is always random.
        d.title = (step.method === 'whittling' ? 'Whittling + Chaos: ' : '') + _T('убрать «') + v + _T('» → случайный мод') + (want ? _T(' (цель ') + want + _T(' не гарантирована)') : '');
        if (step.method === 'whittling') {
          d.action = _T('Активируйте Omen of Whittling, затем примените Chaos Orb.');
          const cands = (step.candidates || []).map(i => modText(an, i));
          d.reason = _T('Omen of Whittling: следующий Chaos Orb удаляет мод с наименьшим требованием Item Level (уровень мода ') + step.removes.modLevel + _T(') — это не обязательно самый низкий тир. ') +
            (cands.length > 1 ? _T('Таких модов несколько, удалится один из них: ') + list(cands) + '. ' : _T('Такой мод один: «') + v + '». ') + _T('Затем Chaos добавляет случайный мод из допустимого пула.');
          d.risk = _T('Удаление предсказуемо, новый мод случайный.'); d.riskLevel = 'medium';
          d.failures = [_T('Новый мод снова нецелевой — повторите, только если он снова будет самым низким по уровню; иначе план переключится на Erasure.')];
        } else if (step.method === 'hysteria') {
          d.action = _T('Активируйте Omen of Sinistral Crystallisation, затем примените Essence of Hysteria.');
          d.reason = _T('Удаляет случайный Prefix и гарантированно добавляет 30% Movement Speed.');
          d.risk = _T('Под угрозой Prefix: ') + list(step.atRisk.map(a => modText(an, a.index))) + '.'; d.riskLevel = step.atRisk.length ? 'high' : 'medium';
          d.failures = [_T('Удалён ценный Prefix — план пересчитает, как вернуть его через Exalted.')];
        } else {
          d.action = _T('Активируйте ') + step.components[0].name + _T(', затем примените Chaos Orb.');
          d.reason = _T('Цель — «') + v + _T('». Omen ограничивает удаление стороной ') + step.side + _T(', но конкретный мод выбирается случайно из ') + step.removalPool + '.';
          d.risk = step.atRisk.length ? _T('Может удалить ценный мод: ') + list(step.atRisk.map(a => modText(an, a.index))) + '.' : _T('Ценных модов на этой стороне нет.');
          d.riskLevel = step.atRisk.length ? 'high' : 'medium';
          d.failures = [_T('Удалён ценный мод — после вставки план покажет, как его вернуть.'), _T('Новый мод нецелевой — оцените Best Available.')];
        }
        d.expected = _T('Удаляется «') + v + _T('»; добавляется случайный мод') + (want ? _T('; ') + want + _T(' не гарантирован') : '') + '.';
        break;
      }
      case 'annul_targeted':
        d.title = _T('Точечное удаление ') + step.side;
        d.action = _T('Активируйте ') + step.components[0].name + _T(', затем примените Orb of Annulment.');
        d.reason = _T('На стороне ') + step.side + _T(' только один мод — «') + modText(an, step.removes.index) + _T('». Omen ограничивает Annulment этой стороной, поэтому удалится именно он.');
        d.expected = stateText(step.after) + '.'; d.risk = _T('Детерминированно.'); d.riskLevel = 'low';
        d.failures = [_T('Нет.')];
        break;
      case 'restart':
        d.title = _T('Новая база вместо исправления');
        d.action = _T('Не тратьте валюту на этот предмет. Возьмите новую Normal-базу того же типа (iLvl ') + (an.item.itemLevel || _T('тот же или выше')) + ').';
        d.reason = _T('Ни один текущий мод не входит в цели профиля. Annulment и Chaos здесь только расходуют валюту, а Normal-база дешевле.');
        d.expected = _T('Normal-база.'); d.risk = _T('Нет.'); d.riskLevel = 'low'; d.failures = [];
        break;
      case 'fracture':
        d.title = _T('Зафиксировать ключевой мод');
        d.action = _T('Примените Fracturing Orb.');
        d.reason = _T('Перед рискованной заменой стоит защитить «') + modText(an, step.protects) + _T('». Правило 1.0: нужно минимум 4 фиксируемых мода.');
        d.expected = _T('Один мод станет Fractured.'); d.risk = _T('Мод для фиксации выбирается случайно из ') + step.fracturable + '.'; d.riskLevel = 'high';
        d.failures = [_T('Зафиксирован не тот мод — он станет неудаляемым; план пересчитает цели.')];
        break;
      case 'desecrate': {
        const b = step.bone;
        d.title = step.mode === 'mark' ? _T('Desecration: заменить Mark of the Abyssal Lord') : 'Abyss: Desecrated ' + step.side;
        const omen = step.components.filter(c => c.type === 'omen').map(c => c.name);
        d.action = (omen.length ? _T('Активируйте ') + list(omen) + _T(', затем примените ') : _T('Примените ')) + b.name + _T(' к Rare-предмету.');
        d.reason = step.mode === 'mark' ? _T('Desecration заменяет Mark на Unrevealed Desecrated-мод уровня ≥ ') + Math.max(30, b.minModLevel || 0) + _T('. Других модов это не затрагивает.') :
          (step.forcedSide ? _T('Свободна только сторона ') + step.side + _T(' — Desecrated-мод ляжет туда без Omen.') : _T('Свободны обе стороны; Omen of ') + (step.side === 'Prefix' ? 'Sinistral' : 'Dextral') + _T(' Necromancy направляет Desecration в ') + step.side + '.') +
          _T(' Abyss даёт выбор 1 из 3 вариантов в Well of Souls вместо одного случайного мода от Exalted — это больше контроля над последним слотом.') + (b.minModLevel ? ' ' + b.name + _T(' гарантирует уровень мода ≥ ') + b.minModLevel + '.' : '');
        { const picks = abyssPickList(an, step); if (picks.length) d.reason += _T(' Что брать на Reveal (') + step.side + '): ' + picks.join('; ') + '.'; }
        d.expected = _T('На предмете появится Unrevealed Desecrated ') + step.side + _T('. Desecration ещё НЕ завершена — следующий шаг Reveal.');
        d.risk = _T('Существующие моды не удаляются (есть свободное место).'); d.riskLevel = 'low';
        d.failures = [_T('Неудачного исхода на этом этапе нет: результат выбирается на шаге Reveal.')];
        d.next = _T('Отнесите предмет в Well of Souls (Акт 2) — шаг Reveal.');
        break;
      }
      case 'abyss_replace': {
        const b = step.bone, v = modText(an, step.removes.index);
        d.title = _T('Abyss-замена ') + step.side + _T(': убрать «') + v + '»';
        d.action = _T('Активируйте ') + step.components[0].name + _T(', затем примените ') + b.name + '.';
        d.reason = _T('Предмет заполнен: кость УДАЛИТ СЛУЧАЙНЫЙ мод и добавит Unrevealed Desecrated той же стороны. Necromancy ограничивает сторону ') + step.side + _T(', поэтому удаляется один из ') + step.removalPool + _T(' модов этой стороны. Затем в Well of Souls можно выбрать 1 из 3 вариантов.');
        d.risk = step.atRisk.length ? _T('Может удалиться ценный мод: ') + list(step.atRisk.map(a => modText(an, a.index))) + _T('. Цель удаления — «') + v + _T('», но выбор случайный.') : _T('Ценных модов на стороне ') + step.side + _T(' нет.');
        d.riskLevel = step.atRisk.length ? 'high' : 'medium';
        { const picks = abyssPickList(an, step); if (picks.length) d.reason += _T(' Что брать на Reveal (') + step.side + '): ' + picks.join('; ') + '.'; }
        d.expected = _T('Тот же счёт модов, один ') + step.side + _T(' заменён на Unrevealed Desecrated.');
        d.failures = [_T('Удалён ценный мод — после Reveal вставьте предмет: план покажет, как вернуть его (Exalted со стороной).'), _T('Поведение Necromancy на заполненном предмете выведено из правила «удаляется мод той же стороны» (ConquestCapped 1.0) — проверьте результат.')];
        d.next = _T('Шаг Reveal в Well of Souls.');
        break;
      }
      case 'reveal': {
        const wanted = (step.wanted || []).map(L);
        d.title = 'REVEAL AT THE WELL OF SOULS';
        d.action = _T('Поместите предмет в Well of Souls и нажмите Reveal.') + (step.echoes ? _T(' Перед этим активируйте Omen of Abyssal Echoes: если все 3 варианта плохие, перебросьте набор один раз — выбирать можно из обоих наборов.') : '') + _T(' Выберите ОДИН вариант.');
        const picks = abyssPickList(an, step);
        d.reason = _T('Desecration не завершена, пока не выбран вариант. ') + (step.sideGuess ? _T('В тексте предмета не видно, Prefix это или Suffix, поэтому сторона здесь — предположение. ') : '') + (picks.length ? _T('Лучшие варианты (') + step.side + _T(', по порядку): ') + picks.join('; ') + '.' : wanted.length ? _T('Выбирайте в порядке приоритета: ') + list(wanted) + '.' : _T('Выбирайте вариант с наибольшей пользой для профиля.')) + (step.corrupted ? _T(' Предмет Corrupted: Reveal допускается, другие изменения — нет.') : '');
        d.expected = _T('Unrevealed-мод станет выбранным Desecrated ') + step.side + ' (' + stateText(step.after) + ').';
        d.risk = _T('Варианты случайны; нужный может не выпасть.') + (Data.DESECRATION.exclusivesLoaded ? '' : _T(' В базе только обычный пул: эксклюзивные Amanamu/Kurgal/Ulaman-варианты могут встретиться в игре, но здесь не перечислены.'));
        d.riskLevel = 'medium';
        d.failures = [_T('Все 3 варианта плохие → ') + (step.echoes ? _T('Omen of Abyssal Echoes: второй набор.') : _T('Omen of Abyssal Echoes (если есть) даёт второй набор.')) + _T(' Иначе выберите наименее вредный; позже его можно снять Omen of Light + Orb of Annulment.')];
        d.next = _T('Вставьте предмет после выбора — приложение отметит Reveal выполненным.');
        break;
      }
      case 'forgemark': {
        const f = step.material, v = modText(an, step.removes.index);
        d.title = (f.grade === 'perfect' ? 'Perfect ' : f.grade === 'greater' ? 'Greater ' : '') + _T('Forgemark вместо «') + v + '»';
        d.action = _T('Примените ') + f.name + _T(' и выберите мод «') + v + _T('». Он сразу заменяется на ') + (f.grade === 'perfect' ? 'Perfect ' : f.grade === 'greater' ? 'Greater ' : '') + 'Forgemark.';
        d.reason = _T('Forgemark убирает ИМЕННО выбранный мод — ценные моды не рискуют (в отличие от Chaos/Annul/Abyss со случайным удалением). После Reforging на его месте появится случайный Fractured-мод из обычного пула') + (f.minModLevel ? _T(' уровня ≥ ') + f.minModLevel : '') + _T('. Это завершающий шаг: Fractured-мод нельзя менять, а предмет с Fractured-модом больше нельзя Forgemark; Reforging — один раз на предмет.');
        d.expected = _T('Pending Forgemark на месте «') + v + _T('». Счёт модов не меняется.');
        d.risk = _T('Выбор мода — ваш; результат Reforging случаен и станет неизменяемым.'); d.riskLevel = 'medium';
        d.failures = [_T('Нецелевой Fractured-мод после Reforging нельзя убрать обычной валютой — поэтому Forgemark идёт последним, когда заполнены все 6 слотов.')];
        d.next = _T('Если нужно — поставьте Forgemark и на другие слабые моды (их можно накопить), затем — Varric\'s Reforging Bench (лига Conquerors of Wraeclast).');
        // 7.0.2: the item was filled first — its misses are marked together with this mod
        if (step.before && (step.before.planned || []).length) d.action += _T(' Так же отметьте и другие лишние моды, если они выпали при заполнении слотов: перековка одна.');
        // 7.5.0: why this very mod — its roll against a random mod of the bench; a good roll is marked only after a price check
        if (step.ask && step.dear) { // 7.6.0: the material against the price of the item
          const D = step.dear, n = x => (x >= 10 ? Math.round(x) : Math.round(x * 10) / 10);
          d.title = _T('По желанию: ') + d.title;
          d.action = (D.stake === null ? _T('Только если предмет стоит от ≈ ') + n(D.from) + _T(' Chaos: сначала узнайте его цену. ') : _T('Только если предмет нужен вам самому: на продажу метка не окупится. ')) + d.action + _T(' Все метки ставьте до перековки: она одна на предмет.');
          d.reason = _T('Метка стоит ≈ ') + n(D.cost) + (D.from < D.cost * 2.5 ? _T(' Chaos. Один хороший мод добавляет к цене такого предмета примерно половину, поэтому метка окупается, если предмет стоит от ≈ ') : _T(' Chaos. Один хороший мод добавляет к цене предмета примерно треть, поэтому метка окупается, если предмет стоит от ≈ ')) + n(D.from) + ' Chaos. '
            + (D.stake === null ? _T('Цена предмета пока неизвестна — нажмите «Узнать цену», и план решит сам.') : _T('Сейчас он стоит ≈ ') + n(D.stake) + _T(' Chaos — выгоднее продать как есть.'));
          break;
        }
        if (step.ask) {
          d.title = _T('По желанию: ') + d.title; d.action = _T('Сначала нажмите «Сравнить цены» в карточке «Проверка замены» (вкладка «Рынок»). Отметьте «') + v + _T('», только если замена окупается: этот мод можно и оставить.');
          const fq = ((an.quality || []).find(q => q.index === step.removes.index) || {}).factors || {};
          d.reason = fq.askMid ? _T('Перековка одна, поэтому решить нужно до неё. Ролл средний: верстак в среднем даёт больше, но этот мод вы потеряете точно.') : fq.askLow ? _T('Перековка одна, поэтому решить нужно до неё. Тир высокий, но на таких предметах за этот мод обычно не платят.') : _T('Перековка одна, поэтому решить нужно до неё. Сопротивление здесь ценнее, но выпадет ли оно, неизвестно, а этот мод вы потеряете точно.');
          break;
        }
        if (step.bench && step.bench.better > 0) d.reason = _T('Этот мод слабее того, что в среднем даёт верстак. Шанс получить заметно лучший: ≈ ') + Math.round(step.bench.better * 100) + _T('% (оценка по весам сообщества). ') + d.reason;
        if (step.freesBone) {
          d.title = _T('Сначала: ') + d.title;
          d.action += ' ' + _T('Метка освободит предмет для второй кости: её применяем следующим шагом.');
          d.reason = _T('Этот мод из Abyss предмету не нужен, а второй кости он мешает: на предмете может быть только один такой мод. Метка встаёт на его место, поэтому в свободный слот можно применить ещё одну кость и снова выбрать мод из трёх.') + (step.bench && step.bench.better > 0 ? ' ' + _T('Сама метка потом даст новый мод: шанс получить заметно лучший ≈ ') + Math.round(step.bench.better * 100) + '%.' : '');
          d.failures = [_T('Вторая кость безопасна, только пока есть свободный слот: на полном предмете она сначала убирает случайный мод, и это может быть метка.')];
          d.next = _T('Примените кость в свободный слот. Перековку оставьте на самый конец.');
          break;
        }
        if (step.beforePendingReforge) { d.title = _T('До Reforging: ') + d.title; d.reason = _T('На предмете уже есть Forgemark. Меток можно поставить сколько угодно, но Reforging — один раз на предмет, и после него (Fractured-мод) новые Forgemark невозможны. Поэтому ненужный мод отмечается сейчас, а не убирается потом дорогими Omen.'); }
        break;
      }
      case 'reforge': {
        const kinds = { forgemark: _T('Forgemark → случайный Fractured-мод'), upgrade: _T('Upgrading Forgemark → тот же мод +1 Tier'), bloodmark: 'Bloodmark → Bloodforged Suffix' };
        d.title = "REFORGING AT VARRIC'S REFORGING BENCH";
        d.action = _T("Поместите предмет в Varric's Reforging Bench (лига Conquerors of Wraeclast) и выполните Reforging.");
        d.reason = _T('Маркеры: ') + list(step.marks.map(m => kinds[m.marker] + (m.side ? ' (' + m.side + ')' : ''))) + _T('. Каждый тип обрабатывается своим правилом.');
        d.expected = stateText(step.after) + _T('. Маркеры превратятся в моды; Reforging — один раз на предмет.');
        { const b = step.marks.map(m => (an.quality || []).find(q => q.index === m.index && m.marker === 'forgemark')).map(q => q && q.factors && q.factors.bench).filter(Boolean);
          if (b.length > 1) d.expected += _T(' Хотя бы один из отмеченных модов станет заметно лучше: ≈ ') + Math.round((1 - b.reduce((p, x) => p * (1 - x.better), 1)) * 100) + _T('% (оценка).'); }
        const blood = (an.pool && an.pool.specialFamilies && an.pool.specialFamilies.bloodforged) || [];
        d.risk = step.marks.some(m => m.marker === 'bloodmark') ? (blood.length ? _T('Выпадет один случайный Bloodforged-мод. Всего их здесь: ') + blood.length + '.' : _T('Bloodforged-пул в базе не загружен — исход покажет игра.')) : step.random ? _T('Результат Forgemark случаен (из обычного пула).') : _T('Детерминированно: повышение Tier.');
        d.riskLevel = step.random ? 'medium' : 'low';
        d.failures = [_T('Нецелевой Fractured-мод: он останется навсегда; план покажет Best Available или другие способы для свободных слотов.')];
        d.next = _T('Вставьте предмет после Reforging — приложение распознает Fractured / Bloodforged моды.');
        break;
      }
      case 'astrid': {
        d.title = _T("Astrid's Creativity — второй crafted-мод");
        d.action = step.needsSocket ? _T("Добавьте гнездо Artificer's Orb, затем вставьте Astrid's Creativity в пустое гнездо.") : _T("Вставьте Astrid's Creativity в пустое гнездо.");
        d.reason = _T('Essence-моды — crafted, на предмете может быть только один. Первый слот уже занят Essence (Magic → Rare); Astrid\'s Creativity разрешает ещё один — под Perfect Essence of Battle.');
        d.expected = _T('Лимит crafted-модов: 2. Модификаторы не меняются.'); d.risk = _T('Без случайности.'); d.riskLevel = 'low';
        d.failures = [_T('Руну нельзя достать обратно — её можно только заменить другой.')]; d.next = _T('Затем Perfect Essence of Battle.');
        break;
      }
      case 'essence_rare': {
        const e = step.essence, r = e.byClass[an.item.itemClass] || [];
        const v = !step.removes ? null : an.item.mods[step.removes.index] ? '«' + modText(an, step.removes.index) + '»' : _T('мод, который выпадет раньше по плану'); // a mod that is not on the item yet has no text
        if (step.side === 'Prefix') { // 5.8.1: Perfect Essence of Sorcery on a wand — spell levels are a Prefix in 1.0
          d.title = 'Omen of Sinistral Crystallisation + ' + e.name;
          d.action = _T('Активируйте Omen of Sinistral Crystallisation, затем примените ') + e.name + '.';
          d.reason = _T('Лучший Prefix оружия заклинателя: +') + r[0] + _T(' к уровню всех заклинаний (в 1.0 это Prefix). Perfect Essence удаляет один случайный мод; Omen ограничивает удаление Prefix, поэтому Suffix (скорость чарования, крит) защищены.') +
            (v ? _T(' Prefix сейчас один — удалится именно ') + v + '.' : _T(' Prefix несколько — удалится случайный из ') + step.removalPool + '.');
          d.expected = 'Prefix: +' + r[0] + ' to Level of all Spell Skills.'; d.risk = v ? _T('Удаление предсказуемо: Prefix один.') : _T('Какой Prefix удалится — случайно.'); d.riskLevel = v ? 'low' : 'medium';
          d.failures = [_T('Без Omen of Sinistral Crystallisation Essence может удалить Suffix со скоростью чарования.')]; d.next = _T('Дальше — урон-префиксы через Exalted / Jawbone.');
          break;
        }
        d.title = 'Omen of Dextral Crystallisation + ' + e.name;
        d.action = _T('Активируйте Omen of Dextral Crystallisation, затем примените ') + e.name + '.';
        d.reason = _T('Лучший Suffix атакующего оружия: +') + r[0] + _T(' к уровню всех умений атаки. Perfect Essence удаляет один случайный мод (Removes one random modifier); Omen ограничивает удаление Suffix, поэтому Prefix (физ. урон) защищены.') +
          (v ? _T(' Suffix сейчас один — удалится именно ') + v + '.' : _T(' Suffix несколько — удалится случайный из ') + step.removalPool + '.');
        d.expected = 'Suffix: +' + r[0] + ' to Level of all Attack Skills.'; d.risk = v ? _T('Удаление предсказуемо: Suffix один.') : _T('Какой Suffix удалится — случайно.'); d.riskLevel = v ? 'low' : 'medium';
        d.failures = [_T('Без Omen of Dextral Crystallisation Essence может удалить Prefix с физическим уроном.')]; d.next = _T('Дальше — Prefix через Abyss / Exalted.');
        break;
      }
      case 'catalyst': {
        const c = PCL.Knowledge && PCL.Knowledge.catalyst(step.catalyst);
        const names = list((step.matched || []).map(i => '«' + modText(an, i) + '»'));
        d.title = 'Catalyst: ' + (c ? c.name : step.catalyst) + _T(' (по желанию)');
        d.action = _T('В конце: примените ') + (c ? c.name : step.catalyst) + _T(' до максимального качества (') + step.maxQuality + '%' + (step.units ? _T(', не больше ') + step.units + _T(' шт.') : '') + ').';
        if (step.cheaper) d.alternatives.push(_T('Дешевле: ') + step.cheaper.units + ' × ' + step.cheaper.name + ' ≈ ' + chaosText(step.cheaper.cost) + _T(' — усилит ') + list(step.cheaper.matched.map(i => '«' + modText(an, i) + '»')) + '.');
        d.reason = _T('Усиливает моды с тегом ') + step.tags.join('/') + ': ' + names + _T('. +1% к значению за 1% качества.') + (step.replaces ? _T(' Заменит текущее качество: ') + step.replaces + '.' : '');
        d.expected = (step.preview || []).filter(r => r.gains && (step.matched || []).includes(r.index)).map(r => r.before.join('/') + ' → ' + r.after.join('/')).join('; ') + _T(' (округление вниз — оценка).');
        d.risk = _T('Моды не меняются. Один Catalyst даёт 1% качества, иногда 2%: штук часто уходит меньше.'); d.riskLevel = 'low'; d.short = d.expected;
        d.failures = [_T('Нет. Не используйте после этого Exalted Orb с Omen of Catalysing Exaltation — он израсходует всё качество.')];
        d.next = _T('Необязательно: финальное усиление.');
        break;
      }
      case 'rune': {
        const rn = (step.rune && step.rune.name) || 'Greater Iron Rune';
        const nR = step.runes || 1, nO = step.needsSocket ? step.orbs || 1 : 0, x = n => (n > 1 ? n + ' × ' : '');
        d.title = nO ? _T('Финал: ') + x(nO) + "Artificer's Orb + " + x(nR) + rn : _T('Финал: ') + x(nR) + rn + (nR > 1 ? _T(' в свободные гнёзда') : _T(' в свободное гнездо'));
        d.action = (nO ? _T('Добавьте гнёзда: ') + nO + " × Artificer's Orb" + _T(', затем вставьте ') : _T('Вставьте ')) + (nR > 1 ? nR + ' × ' : '') + rn + '.' +
          (step.sockets === 2 ? _T(' У этого класса два гнезда — заполните все.') : '') + (step.astridSocket ? _T(' Одно гнездо занимает Astrid\'s Creativity.') : '');
        d.reason = _T('Последним действием — когда моды уже окончательные. Руна даёт ') + step.effect + (nR > 1 ? _T(' каждая') : '') + _T(' (данные игры) и заметно поднимает цену брони и оружия.') +
          (an.build && an.build !== 'auto' ? _T(' Выбрана под билд: ') + ((Quality.BUILDS[an.build] || {}).label || an.build) + '.' : '');
        d.expected = step.effect + _T(' (rune). Модификаторы не меняются.'); d.risk = _T('Без случайности.'); d.riskLevel = 'low';
        d.failures = [_T('Руну нельзя достать обратно — только заменить другой. Поэтому — в самом конце.')];
        if (step.alternatives && step.alternatives.length) d.alternatives = step.alternatives.map(x => x.name + ': ' + x.text);
        d.next = _T('Готово. Проверьте цену предмета.');
        break;
      }
      case 'upgrade': {
        const f = step.material, v = modText(an, step.target);
        d.title = 'Upgrading Forgemark: «' + v + '» → T' + step.toTier;
        d.action = _T('Примените ') + f.name + _T(' к моду «') + v + _T('», затем выполните Reforging в Varric\'s Reforging Bench.');
        d.reason = _T('Upgrading Forgemark не заменяет мод случайным: после Reforging тот же мод становится на 1 Tier лучше (') + step.toRange.map(range).join(' / ') + _T('). Доступно в Актах ') + f.acts + _T(' для предметов с Item Level ≤ ') + f.maxItemLevel + '.';
        d.expected = _T('Тот же мод, T') + step.toTier + _T('. Reforging — один раз на предмет.'); d.risk = _T('Число внутри нового тира случайно.'); d.riskLevel = 'low';
        d.failures = [_T('Нет.')]; d.next = _T('Необязательно: делайте, если других шагов Reforging не планируется.');
        break;
      }
      case 'divine': {
        const list = (step.lowRolls || []).map(l => '«' + modText(an, l.index) + '» (' + Math.round(l.rollQuality * 100) + _T('% диапазона)'));
        d.title = _T('Необязательно: Divine Orb — перебросить числа');
        d.action = _T('Примените Divine Orb. Переброс затронет числа ВСЕХ модов предмета.');
        d.reason = _T('Цели билда выполнены, но значения ниже середины своего тира: ') + list.join(', ') + _T('. Divine меняет только числа внутри тиров — моды, их стороны и тиры остаются.');
        d.expected = _T('Новые значения внутри тех же тиров.'); d.risk = _T('Другие моды тоже перебросятся и могут стать ниже.'); d.riskLevel = 'medium';
        d.failures = [_T('Значения не выросли — можно повторить или остановиться.')]; d.next = _T('Только если более высокие значения поднимут цену больше, чем стоит Divine. Модов Divine не добавляет.');
        break;
      }
      case 'light_annul':
        d.title = _T('Снять Desecrated-мод');
        d.action = _T('Активируйте Omen of Light, затем примените Orb of Annulment.');
        d.reason = _T('Omen of Light заставляет Annulment удалить только Desecrated-мод. Он один — «') + modText(an, step.removes.index) + _T('», поэтому удаление детерминировано. После этого предмет снова можно Desecrate.');
        d.expected = stateText(step.after) + '.'; d.risk = _T('Детерминированно.'); d.riskLevel = 'low'; d.failures = [_T('Нет.')];
        break;
      case 'divine':
        d.title = _T('Финальная переброска чисел');
        d.action = _T('Примените Divine Orb только после того, как состав модов окончательный.');
        d.reason = step.lowRolls.length ? _T('Низкие роллы: ') + list(step.lowRolls.map(i => modText(an, i))) + '.' : step.plannedUnknown ? _T('Новые моды ещё не известны — решите после вставки готового предмета.') : _T('Низких роллов нет — шаг можно пропустить.');
        d.expected = _T('Те же 6 модов, другие числа.'); d.risk = _T('Числа могут стать хуже; тир не меняется.'); d.riskLevel = 'medium';
        d.failures = [_T('Роллы ухудшились — это допустимый исход Divine.')];
        d.next = _T('Готово.');
        break;
    }
    // Every random step gets its outcome branches; the Exalted step has its own slot-aware ones.
    if (d.random && !d.branches && step.kind !== 'replace_options') d.branches = step.kind === 'reveal'
      ? [{ type: 'desired', text: _T('Цель среди 3 вариантов → выберите её; следующий шаг плана.') }, { type: 'bad', text: _T('Цели нет среди вариантов → выберите лучший доступный и пересчитайте.') }]
      : [{ type: 'desired', text: _T('Нужный мод → следующий шаг плана.') }, { type: 'bad', text: _T('Нецелевой мод → вставьте предмет: план пересчитает следующий безопасный шаг.') }];
    if (step.orb) { d.orbWhy = orbWhy(step.orb, an); d.orbRows = step.orb.rows; }
    if (step.essenceCompare) d.essenceCompare = step.essenceCompare;
    if (step.kind === 'desecrate' && step.abyssTargets !== undefined && step.mode !== 'mark') d.reason += _T(' В Desecrated-пуле этой стороны есть целевые моды: ') + step.abyssTargets + _T('. Маршрут выбран сравнением полных последовательностей.');
    if (!d.short) d.short = d.random ? _T('Случайный результат') : d.riskLevel === 'high' ? _T('Высокий риск') : _T('Предсказуемый результат');
    if (d.conditional) d.condition = _T('Только если предыдущий случайный шаг дал нужный результат — иначе пересчёт.');
    if (step.requiresConfirm) {
      const names = (step.lockedAtRisk || []).map(ix => an.item && an.item.mods[ix] ? an.item.mods[ix].lines.join(' / ') : '#' + ix);
      d.confirm = true; d.riskLevel = 'high';
      d.risk = _T('LOCKED: действие может уничтожить закреплённый мод — ') + names.join('; ') + _T('. Нужно подтверждение. ') + (d.risk || '');
    }
    return d;
  }

  const STRATEGY_META = {
    safe: { name: 'Safe Craft', short: _T('Без удаления модов'), desc: _T('Только добавление модов обычными Orbs, Essences и Omens стороны. При неудаче — Best Available вместо рискованных замен.') },
    optimal: { name: 'Optimal Craft', short: _T('Рекомендуемый баланс'), desc: _T('Сравнивает полные маршруты: Orbs (Normal / Greater / Perfect), Essences, Omens и Abyss. Abyss — только если выигрывает сравнение; замена слабого мода и Forgemark — только ваш выбор с показанным риском.') },
    high: { name: 'High Investment', short: 'Ancient Bone, Echoes, Perfect', desc: _T('Ancient Bone (мод ≥40) с Abyssal Echoes, Greater/Perfect Exalted, Omen of Greater Exaltation, Fracturing перед рискованными шагами.') }
  };

  function describeStrategy(key, plan) {
    const meta = STRATEGY_META[key];
    return Object.assign({ key }, meta, {
      reachesFull: plan.reachesFull, steps: plan.steps.length, randomSteps: plan.randomSteps, removalSteps: plan.removalSteps,
      totals: plan.totals.filter(t => t.qty > 0).map(t => t.qty + '× ' + t.name).join(', ') || '—', final: stateText(plan.final), bestAvailable: plan.stoppedBestAvailable, usesAbyss: plan.usesAbyss
    });
  }

  function targetView(an, plan) {
    const out = { Prefix: [], Suffix: [] };
    const planned = plan ? plan.final.planned : [];
    const used = { Prefix: 0, Suffix: 0 };
    for (const side of ['Prefix', 'Suffix']) {
      const sidePlanned = planned.filter(p => p.side === side);
      for (const slot of an.target[side]) {
        if (slot.existing !== null) {
          const a = an.mods.find(x => x.index === slot.existing);
          out[side].push({ status: 'have', category: slot.category, label: L(slot.category), text: modText(an, slot.existing), tier: a.tier, best: a.bestTierAtIlvl, kind: slot.kind });
        } else {
          const p = sidePlanned.find(x => x.category === slot.category);
          out[side].push({ status: slot.kind === 'open' ? 'open' : 'add', category: slot.category, label: slot.kind === 'open' ? _T('Свободный слот') : L(slot.category), guaranteed: !!(p && p.guaranteed), kind: slot.kind });
        }
      }
      const extra = an.mods.filter(a => a.side === side && !an.target[side].some(s => s.existing === a.index));
      for (const a of extra) {
        if (a.unrevealed) { out[side].push({ status: 'reveal', category: null, label: 'Unrevealed Desecrated', text: _T('ждёт Reveal в Well of Souls'), offTarget: false }); continue; }
        if (a.mark) { out[side].push({ status: 'reveal', category: null, label: 'Mark of the Abyssal Lord', text: _T('следующая Desecration заменит его'), offTarget: false }); continue; }
        out[side].push({ status: a.verdict === 'bad' || a.verdict === 'low' ? 'replace' : 'keep', category: a.category, label: L(a.category) + (a.desecrated ? ' (desecrated)' : ''), text: modText(an, a.index), tier: a.tier, best: a.bestTierAtIlvl, offTarget: true });
      }
      used[side] = out[side].length;
    }
    return out;
  }

  function ilvlText(an) {
    return an.ilvlNotes.filter(n => !n.unavailable).map(n => {
      const top = n.topRange.map(range).join(' / '), best = n.bestRange.map(range).join(' / ');
      return L(n.category) + ': T' + n.topTier + ' ' + n.topName + ' (' + top + _T(') требует iLvl ') + n.topIlvl + _T(' — на iLvl ') + an.item.itemLevel + _T(' максимум T') + n.bestTier + ' ' + n.bestName + ' (' + best + ').';
    });
  }

  function verdictText(v) {
    return { core: _T('ключевой'), target: _T('целевой'), filler: _T('допустимый'), low: _T('слабый'), bad: _T('заменить'), unknown: _T('не распознан'), pending: _T('ожидает Reveal / Desecration') }[v] || v;
  }

  function completionText(c) {
    const map = {
      QUALITY: _T('QUALITY 6/6 — все моды целевые'), FULL: 'FULLY COMPLETED — ' + c.current + '/' + c.target, BEST_AVAILABLE: 'BEST AVAILABLE ' + c.current + '/' + c.target + _T(' — есть нецелевые моды'),
      FULL_UNVERIFIED: c.current + '/' + c.target + _T(' — проверка не пройдена'), GOALS_MET: _T('ЦЕЛИ ВЫПОЛНЕНЫ — ') + c.current + '/' + c.target + _T(' (свободные слоты необязательны)'), CAPACITY_LIMITED: 'CAPACITY LIMITED', IN_PROGRESS: (c.label || 'Continue crafting')
    };
    return map[c.grade] || c.grade;
  }

  // Compare a new paste with the previous one and with what the previous plan expected.
  function diff(prevItem, prevPlan, item) {
    if (!prevItem) return null;
    // Match by normalized identity: side + modifier group (or exact text when the group is unknown).
    const key = m => (m.side || '?') + '|' + (m.group || m.family || (m.unrevealed ? 'unrevealed' : m.text));
    const desc = m => (m.crafted ? 'Crafted ' : m.fractured ? 'Fractured ' : m.desecrated ? 'Desecrated ' : m.bloodforged ? 'Bloodforged ' : '') + (m.side || '?') + ': ' + m.lines.join(' / ') + (m.tier ? ' (T' + m.tier + ')' : '');
    const before = new Map(prevItem.mods.map(m => [key(m), m])), after = new Map(item.mods.map(m => [key(m), m]));
    const addedM = [...after.keys()].filter(k => !before.has(k)).map(k => after.get(k));
    const removedM = [...before.keys()].filter(k => !after.has(k)).map(k => before.get(k));
    const preserved = [], changed = [], stateChanged = [], tierChanged = [];
    for (const k of after.keys()) {
      if (!before.has(k)) continue;
      const a = before.get(k), b = after.get(k);
      const flags = m => [m.crafted && 'crafted', m.fractured && 'fractured', m.desecrated && 'desecrated', m.bloodforged && 'bloodforged', m.unrevealed && 'unrevealed', m.marker].filter(Boolean).join(',');
      if (flags(a) !== flags(b)) stateChanged.push(desc(a) + ' → ' + desc(b));
      else if (a.tier !== b.tier && a.tier && b.tier) tierChanged.push(desc(a) + ' → T' + b.tier + ' ' + b.lines.join(' / '));
      else if (a.values.join(',') !== b.values.join(',')) changed.push(a.lines.join(' / ') + ' → ' + b.lines.join(' / '));
      else preserved.push(desc(b));
    }
    const added = addedM.map(desc);
    // Markers that disappear were resolved (Reforging / Reveal), not lost.
    const resolved = removedM.filter(m => m.marker || m.unrevealed).map(m => (m.marker ? m.lines.join(' / ') : 'Unrevealed ' + (m.side || '')) + _T(' — обработан'));
    const removed = removedM.filter(m => !m.marker && !m.unrevealed).map(desc);
    const changedAll = changed.concat(tierChanged, stateChanged);
    const sameItem = prevItem.baseType === item.baseType;
    let expectation = null;
    const step = prevPlan && prevPlan.steps.find(s => !s.optional);
    if (step && sameItem) {
      const exp = step.after;
      const sidesKnown = !exp.unknown && step.kind !== 'reforge' && !step.sideRandom;
      const matchCounts = exp.rarity === item.rarity && exp.count === item.counts.explicit && (!sidesKnown || (exp.prefixes === item.counts.prefixes && exp.suffixes === item.counts.suffixes));
      const wanted = exp.planned.filter(p => !before.size || true).map(p => p.category);
      const plannedUnrevealed = exp.planned.some(p => p.unrevealed);
      const hit = addedM.filter(m => wanted.includes(m.category) || (step.kind === 'reforge' && (m.fractured || m.bloodforged)) || (plannedUnrevealed && m.unrevealed) || (step.kind === 'reveal' && m.desecrated && !m.unrevealed && (!wanted.length || wanted.includes(m.category))));
      if (step.kind === 'reveal' && !wanted.filter(Boolean).length && addedM.some(m => m.desecrated && !m.unrevealed)) hit.push(...addedM.filter(m => m.desecrated));
      expectation = { step: step.kind, components: step.components.filter(c => c.type !== 'place').map(c => c.name).concat(step.kind === 'reveal' ? ['Reveal (Well of Souls)'] : []), matchCounts, hits: hit.map(m => m.text), offTarget: addedM.filter(m => !hit.includes(m)).map(m => m.text),
        verdict: !matchCounts ? 'unexpected' : addedM.length && !hit.length ? 'off_target' : 'as_planned' };
    }
    return { sameItem, added, removed, resolved, preserved, changed, tierChanged, stateChanged, changedAll, rarityChange: prevItem.rarity !== item.rarity ? prevItem.rarity + ' → ' + item.rarity : null, expectation };
  }

  const Advisor = { label: L, jewelHints, orbWhy, routeSummary, ABYSS_WHY, describeStep, describeStrategy, targetView, ilvlText, verdictText, completionText, stateText, diff, STRATEGY_META, oddsText };
  PCL.Advisor = Advisor;
  if (typeof module !== 'undefined' && module.exports) module.exports = Advisor;
})(typeof globalThis !== 'undefined' ? globalThis : this);
