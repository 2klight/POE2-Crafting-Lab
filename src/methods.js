/* PoE2 Crafting Lab — CRAFTING METHOD REGISTRY + COVERAGE DIAGNOSTIC.
 * One catalogue of every crafting method the app knows, built from the imported game data (currency items,
 * Essences, Omens with their in-game descriptions, Abyssal Bones, Forgemark materials, Catalysts, socketables)
 * joined with the verified PoE2 rule set. For an item it says which methods apply and, for every other one, the
 * exact reason it was rejected: item class, rarity, item flags, full capacity, item level, modifier-group conflict,
 * not a PoE2 crafting rule in this patch, or an effect/outcome the app cannot model without inventing data.
 */
(function (root) {
  'use strict';
  const _T = s => (globalThis.PCL && globalThis.PCL.I18N ? globalThis.PCL.I18N.T(s) : s);
  const PCL = root.PCL = root.PCL || {};
  const Data = PCL.Data || (typeof require !== 'undefined' ? require('./data.js') : null);
  const Emulator = PCL.Emulator || (typeof require !== 'undefined' ? require('./emulator.js') : null);

  const ANY = ['Normal', 'Magic', 'Rare'];
  // Verified PoE2 1.0 currency rules (sources: Craftman "how it works", PoE2DB Currency, Brandon Orbs).
  const ORB_RULES = {
    'Orb of Transmutation': { op: 'transmute', rarity: ['Normal'], id: 'transmute' },
    'Greater Orb of Transmutation': { op: 'transmute', grade: 'greater', rarity: ['Normal'], id: 'greater-transmute' },
    'Perfect Orb of Transmutation': { op: 'transmute', grade: 'perfect', rarity: ['Normal'], id: 'perfect-transmute' },
    'Orb of Augmentation': { op: 'augment', rarity: ['Magic'], adds: 1, id: 'augment' },
    'Greater Orb of Augmentation': { op: 'augment', grade: 'greater', rarity: ['Magic'], adds: 1, id: 'greater-augment' },
    'Perfect Orb of Augmentation': { op: 'augment', grade: 'perfect', rarity: ['Magic'], adds: 1, id: 'perfect-augment' },
    'Regal Orb': { op: 'regal', rarity: ['Magic'], id: 'regal' },
    'Greater Regal Orb': { op: 'regal', grade: 'greater', rarity: ['Magic'], id: 'greater-regal' },
    'Perfect Regal Orb': { op: 'regal', grade: 'perfect', rarity: ['Magic'], id: 'perfect-regal' },
    'Orb of Alchemy': { op: 'alchemy', rarity: ['Normal'], id: 'alchemy' },
    'Exalted Orb': { op: 'exalt', rarity: ['Rare'], adds: 1, id: 'exalted' },
    'Greater Exalted Orb': { op: 'exalt', grade: 'greater', rarity: ['Rare'], adds: 1, id: 'greater-exalted' },
    'Perfect Exalted Orb': { op: 'exalt', grade: 'perfect', rarity: ['Rare'], adds: 1, id: 'perfect-exalted' },
    'Chaos Orb': { op: 'chaos', rarity: ['Rare'], id: 'chaos' },
    'Greater Chaos Orb': { op: 'chaos', grade: 'greater', rarity: ['Rare'], id: 'greater-chaos' },
    'Perfect Chaos Orb': { op: 'chaos', grade: 'perfect', rarity: ['Rare'], id: 'perfect-chaos' },
    'Orb of Annulment': { op: 'annul', rarity: ['Magic', 'Rare'], id: 'annul' },
    'Divine Orb': { op: 'divine', rarity: ['Magic', 'Rare'], optional: true, id: 'divine' },
    'Fracturing Orb': { op: 'fracture', rarity: ['Rare'], id: 'fracturing' },
    'Vaal Orb': { op: 'vaal', rarity: ANY, terminal: true, id: 'vaal' },
    "Artificer's Orb": { op: 'socket', rarity: ANY, affects: 'property', id: 'artificer' },
    'Orb of Chance': { op: 'chance', rarity: ['Normal'], outOfScope: _T('Превращает в Unique — вне обычного крафта Rare.'), id: 'chance' },
    "Hinekora's Lock": { op: 'preview', rarity: ANY, affects: 'state', id: 'hinekora' }
  };
  const OMEN_TRIGGER = [[/Exalted Orb/i, 'exalt'], [/Regal Orb/i, 'regal'], [/Orb of Alchemy/i, 'alchemy'], [/Chaos Orb/i, 'chaos'], [/Orb of Annulment/i, 'annul'], [/Essence/i, 'essence'],
    [/Desecrat/i, 'desecrate'], [/Reveal|Well of Souls/i, 'reveal'], [/Vaal|Corrupt/i, 'vaal'], [/Divine/i, 'divine'], [/Sanctif/i, 'sanctify']];
  // Omens whose effect the engine models (optimizer / emulator). Others are listed but not recommended.
  const OMEN_MODELLED = new Set(['omen-sinistral-exaltation', 'omen-dextral-exaltation', 'omen-greater-exaltation', 'omen-sinistral-coronation', 'omen-dextral-coronation', 'omen-sinistral-erasure', 'omen-dextral-erasure',
    'omen-whittling', 'omen-sinistral-annulment', 'omen-dextral-annulment', 'omen-light', 'omen-sinistral-crystallisation', 'omen-dextral-crystallisation', 'omen-sinistral-necromancy', 'omen-dextral-necromancy', 'omen-abyssal-echoes']);
  const OMEN_SIDE = { sinistral: 'Prefix', dextral: 'Suffix' };
  const slug = s => String(s).toLowerCase().replace(/'/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const BUCKETS = ['applicable', 'class', 'rarity', 'flags', 'capacity', 'itemLevel', 'group', 'patch', 'unknown'];
  const BUCKET_LABEL = { applicable: _T('Применимо'), class: _T('Класс предмета'), rarity: _T('Редкость'), flags: _T('Состояние предмета'), capacity: _T('Нет места (Prefix/Suffix)'), itemLevel: 'Item Level', group: _T('Конфликт группы модов'), patch: _T('Не метод крафта PoE2 в этом патче'), unknown: _T('Эффект/исход неизвестен — не рекомендуется') };

  let _registry = null, _key = null;
  /** Build (and cache) the registry from the imported snapshot + built-in verified records. */
  function registry() {
    const key = Data.SNAPSHOT ? Data.SNAPSHOT.id : 'builtin';
    if (_registry && _key === key) return _registry;
    const out = [];
    const imported = Data.SNAPSHOT ? Data.SNAPSHOT.currencies : [];
    const byName = new Map(imported.map(c => [c.name, c]));
    const icon = (name, fallback) => { const c = byName.get(name); return (c && c.asset && (c.asset.url || c.asset)) || fallback || null; };
    // ---- Orbs (rule set) + every other imported Orb/Shard reported as not a PoE2 method
    for (const [name, r] of Object.entries(ORB_RULES)) {
      const builtin = Data.currency(r.id);
      out.push({ id: r.id, name, kind: 'orb', op: r.op, grade: r.grade || null, rarity: r.rarity, adds: r.adds || 0, affects: r.affects || 'affix', optional: !!r.optional, terminal: !!r.terminal, outOfScope: r.outOfScope || null,
        handler: !!Emulator && ['transmute', 'augment', 'regal', 'alchemy', 'exalt', 'chaos', 'annul', 'divine', 'fracture'].includes(r.op), icon: builtin && builtin.icon || icon(name), description: (byName.get(name) || {}).description || (builtin && builtin.effect) || null, source: byName.has(name) ? 'repoe+rules' : 'rules', inData: byName.has(name) || !Data.SNAPSHOT });
    }
    for (const c of imported.filter(x => x.kind === 'orb' && !ORB_RULES[x.name])) out.push({ id: 'legacy-' + slug(c.name), name: c.name, kind: 'orb', op: null, rarity: ANY, affects: 'unknown', notPoE2: /Shard$/.test(c.name) ? _T('Осколок — не применяется к предмету') : _T('Нет правила крафта PoE2 (запись клиента / механика PoE1)'), icon: c.asset && c.asset.url, description: c.description, source: 'repoe', inData: true });
    // ---- Essences: imported catalogue; outcome known only where a verified record exists for the item class
    const essenceNames = new Set();
    const essByName = new Map(); for (const e of Data.ESSENCES) { if (!essByName.has(e.name)) essByName.set(e.name, []); essByName.get(e.name).push(e); }
    const essList = imported.length ? imported.filter(x => x.kind === 'essence') : [...essByName.keys()].map(name => ({ name }));
    for (const c of essList) {
      if (essenceNames.has(c.name)) continue;
      essenceNames.add(c.name);
      const recs = essByName.get(c.name) || [];
      const b = recs[0] ? Object.assign({}, recs[0], { byClass: Object.assign({}, ...recs.map(r => r.byClass)), records: recs }) : null;
      const tier = / Alloy$/.test(c.name) ? 'alloy' : /^Lesser /.test(c.name) ? 'lesser' : /^Greater /.test(c.name) ? 'greater' : /^Perfect /.test(c.name) ? 'perfect' : /Essence of (Hysteria|Delirium|Horror|Insanity)/.test(c.name) ? 'corrupted' : /Essence of the (Abyss|Breach)/.test(c.name) ? 'special' : 'normal';
      out.push({ id: b ? b.id : 'essence-' + slug(c.name), name: c.name, kind: 'essence', op: 'essence', tier, rarity: b ? [b.on] : tier === 'perfect' || tier === 'corrupted' ? ['Rare'] : tier === 'special' ? ['Rare'] : ['Magic'],
        affects: 'affix', handler: !!b, outcome: b ? b.byClass || null : null, records: b ? b.records : [], provenance: b && b.provenance || null, icon: (b && b.icon) || icon(c.name), description: c.description || (b && b.effect) || null, source: b ? 'builtin+repoe' : 'repoe', inData: true });
    }
    // ---- Omens: imported with in-game descriptions (crafting / abyss / non-crafting), joined with built-in records
    const omenSrc = imported.length ? imported.filter(x => x.kind === 'omen') : Data.OMENS.concat(Data.ABYSS_OMENS || []).map(o => ({ name: o.name, sub: 'crafting', description: o.effect }));
    for (const c of omenSrc) {
      const id = 'omen-' + slug(c.name.replace(/^Omen of (the )?/, ''));
      const b = Data.omen(id);
      const trig = (OMEN_TRIGGER.find(([re]) => re.test(c.description || (b && b.effect) || '')) || [])[1] || null;
      const sideWord = (c.name.match(/Sinistral|Dextral/i) || [])[0];
      out.push({ id, name: c.name, kind: 'omen', category: c.sub, trigger: trig, side: sideWord ? OMEN_SIDE[sideWord.toLowerCase()] : null, count: /Greater (Exaltation)/.test(c.name) ? 2 : 1,
        modelled: OMEN_MODELLED.has(id), handler: OMEN_MODELLED.has(id), icon: (b && b.icon) || icon(c.name), description: c.description || (b && b.effect) || null, source: b ? 'builtin+repoe' : 'repoe', inData: true,
        notPoE2: c.sub === 'non-crafting' ? _T('Omen не для крафта предметов (по описанию из игры)') : null });
    }
    // ---- Abyssal Bones, Forgemark materials (built-in verified rules, imported icons)
    for (const b of Data.BONES) out.push({ id: b.id, name: b.name, kind: 'bone', op: 'desecrate', rarity: ['Rare'], classes: b.classes, maxItemLevel: b.maxItemLevel || null, minModLevel: b.minModLevel || 0, affects: 'affix', handler: true, icon: b.icon || icon(b.name), source: 'builtin', inData: !Data.SNAPSHOT || byName.has(b.name) });
    for (const c of imported.filter(x => x.kind === 'bone' && !Data.BONES.some(b => b.name === x.name))) out.push({ id: 'bone-' + slug(c.name), name: c.name, kind: 'bone', op: 'desecrate', rarity: ['Rare'], affects: 'affix', handler: false, icon: c.asset && c.asset.url, description: c.description, source: 'repoe', inData: true });
    for (const f of Data.FORGE_MATERIALS) out.push({ id: f.id, name: f.name, kind: 'forge', op: 'forgemark', forgeKind: f.kind, grade: f.grade, rarity: ['Rare'], classes: f.classes, maxItemLevel: f.maxItemLevel || null, minModLevel: f.minModLevel || 0, affects: 'affix', handler: true, icon: f.icon || icon(f.name), formerName: f.formerName || null, source: 'builtin', inData: !Data.SNAPSHOT || byName.has(f.name) });
    // ---- property methods (quality / sockets): listed, never counted as affixes
    // Catalysts are handled by the Catalyst Optimizer (classes + modifier tag); other quality / socket items stay listed only.
    const CAT = PCL.Optimizer ? new Map(PCL.Optimizer.catalysts().map(c => [c.name, c])) : new Map();
    for (const c of imported.filter(x => x.kind === 'quality' || x.kind === 'socketable')) {
      const cat = CAT.get(c.name);
      out.push({ id: slug(c.name), name: c.name, kind: cat ? 'catalyst' : c.kind === 'quality' ? 'quality' : 'socketable', op: c.kind === 'quality' ? 'quality' : 'socket', rarity: ANY, affects: 'property',
        handler: !!cat, classes: cat ? cat.classes : undefined, tag: cat ? cat.tag : undefined, icon: (c.asset && (c.asset.url || (c.asset.path && 'https://cdn.poe2db.tw/image/' + c.asset.path))) || null, description: c.description, source: 'repoe', inData: true });
    }
    _registry = out; _key = key;
    return out;
  }

  const forgeClass = cls => Data.WEAPON_CLASSES.test(cls || '') && cls !== 'Quivers' ? 'Weapons' : cls;
  const boneClass = cls => Data.WEAPON_CLASSES.test(cls || '') ? 'Weapons' : cls;
  /** Classify one method for one item. Returns { bucket, reason }. */
  function judge(m, item) {
    const cap = Data.capacityFor(item.itemClass, 'Rare') || null;
    const flags = item.flags || {};
    const free = side => { const c = Data.capacityFor(item.itemClass, item.rarity); if (!c) return 0; return side === 'Prefix' ? c.maxPrefixes - item.counts.prefixes : c.maxSuffixes - item.counts.suffixes; };
    const freeAny = () => free('Prefix') + free('Suffix');
    if (m.notPoE2) return { bucket: 'patch', reason: m.notPoE2 };
    if (m.outOfScope) return { bucket: 'patch', reason: m.outOfScope };
    if (Data.SNAPSHOT && m.inData === false) return { bucket: 'patch', reason: _T('Нет в импортированных данных этого патча') };
    if (m.classes && !m.classes.includes(m.kind === 'bone' ? boneClass(item.itemClass) : forgeClass(item.itemClass))) return { bucket: 'class', reason: _T('Только ') + m.classes.join(', ') };
    if (m.kind === 'omen') {
      if (!m.trigger) return { bucket: 'unknown', reason: _T('Не удалось определить, на какую операцию действует') };
      const trig = registry().find(x => x.op === m.trigger && x.kind !== 'omen' && (x.kind !== 'orb' || !x.grade));
      if (trig && trig.rarity && !trig.rarity.includes(item.rarity)) return { bucket: 'rarity', reason: _T('Срабатывает на ') + m.trigger + _T(' — нужен ') + trig.rarity.join('/') };
    } else if (m.rarity && !m.rarity.includes(item.rarity)) return { bucket: 'rarity', reason: _T('Нужен ') + m.rarity.join(' / ') + _T(' (сейчас ') + item.rarity + ')' };
    if (flags.corrupted && m.affects !== 'property') return { bucket: 'flags', reason: _T('Предмет Corrupted') };
    if (flags.sanctified && m.affects !== 'property') return { bucket: 'flags', reason: _T('Предмет Sanctified') };
    if (m.op === 'fracture' && item.mods.some(x => x.fractured)) return { bucket: 'flags', reason: _T('Уже есть Fractured-мод') };
    if (m.op === 'desecrate' && item.mods.some(x => x.desecrated)) return { bucket: 'flags', reason: _T('Уже есть Desecrated-мод (один на предмет)') };
    if (m.kind === 'essence' && item.mods.some(x => x.crafted)) return { bucket: 'flags', reason: _T('Уже есть crafted-мод (лимит 1)') };
    if (m.maxItemLevel && item.itemLevel && item.itemLevel > m.maxItemLevel) return { bucket: 'itemLevel', reason: 'Item Level ' + item.itemLevel + ' > ' + m.maxItemLevel };
    if (m.adds && m.op !== 'regal' && freeAny() <= 0) return { bucket: 'capacity', reason: _T('Свободных слотов нет') };
    if (m.kind === 'omen' && m.trigger === 'exalt') {
      const slots = m.side ? free(m.side) : freeAny();
      if (slots < m.count) return { bucket: 'capacity', reason: m.count === 2 ? _T('Нужно 2 допустимых свободных слота') : _T('Нет свободного ') + (m.side || _T('слота')) };
      if (m.side && free(m.side === 'Prefix' ? 'Suffix' : 'Prefix') <= 0 && m.count === 1) return { bucket: 'capacity', reason: _T('Лишний: другая сторона заполнена, Exalted и так добавит ') + m.side };
    }
    if (m.kind === 'omen' && m.side && ['annul', 'chaos'].includes(m.trigger) && !item.mods.some(x => x.side === m.side && !x.fractured)) return { bucket: 'capacity', reason: _T('На стороне ') + m.side + _T(' нечего удалять') };
    if (m.kind === 'essence') {
      if (!m.handler) return { bucket: 'unknown', reason: Data.SNAPSHOT && Data.SNAPSHOT.essences ? _T('Исход этой Essence не удалось сопоставить с модом игры (особая механика или выбор из нескольких модов)') : _T('Гарантированный мод этой Essence для класса не загружен (нужны данные PoE2DB)') };
      const fam = m.outcome && (m.outcome[item.itemClass] || m.outcome[forgeClass(item.itemClass)]);
      if (m.outcome && !fam) return { bucket: 'class', reason: _T('Нет исхода для ') + item.itemClass };
    }
    if (m.kind === 'catalyst') return { bucket: 'applicable', reason: _T('Quality: усиливает моды с тегом ') + m.tag + _T(' (заменяет текущий тип quality)') };
    if (!m.handler) return { bucket: 'unknown', reason: m.affects === 'property' ? _T('Меняет свойство (качество/сокеты), а не аффиксы — не моделируется') : m.terminal ? _T('Исходы Vaal Orb в источниках расходятся — не моделируется') : _T('Эффект не смоделирован') };
    // final word: the emulator's own legality check for operations it can run
    if (m.op && m.kind !== 'omen' && Emulator) {
      const essRec = m.kind === 'essence' && m.records && m.records.find(r => r.byClass && (item.itemClass in r.byClass));
      const params = m.kind === 'bone' ? { bone: m.id } : m.kind === 'forge' ? { material: m.id } : m.kind === 'essence' ? { essence: essRec ? essRec.id : m.id } : { grade: m.grade || null };
      const chk = Emulator.check(item, m.op, params);
      if (!chk.ok) {
        const r = chk.reason || '';
        // classify on the source-language message; show the localized one
        const I = globalThis.PCL.I18N; const rs = I ? (I.inSource(() => Emulator.check(item, m.op, params)).reason || '') : r;
        const bucket = chk.noHandler ? 'unknown' : /групп|group|уже есть/i.test(rs) ? 'group' : /слот|места|2\/2|заполн|6\/6|full/i.test(rs) ? 'capacity' : /Item Level|iLvl/i.test(rs) ? 'itemLevel' : 'flags';
        return { bucket, reason: r };
      }
    }
    if (m.kind === 'essence' && m.records && m.records.length) {
      const rec = m.records.find(r => r.byClass && (item.itemClass in r.byClass));
      if (rec && rec.template) { const rs = (rec.rangesByClass && rec.rangesByClass[item.itemClass]) || []; let i = 0; const txt = rec.template.replace(/#/g, () => { const r = rs[i++]; return r ? (r[0] === r[1] ? r[0] : '(' + r[0] + '–' + r[1] + ')') : '#'; });
        return { bucket: 'applicable', reason: (rec.on === 'Magic' ? 'Magic → Rare + ' : _T('удаляет случайный мод, добавляет ')) + txt + ' (' + rec.side + ')' + (rec.fracturedOutcome ? ', Fractured' : '') }; }
    }
    return { bucket: 'applicable', reason: m.optional ? _T('Необязательно: только переброс чисел') : '' };
  }

  /** CRAFTING METHOD COVERAGE for one item. */
  function coverage(item) {
    const reg = registry();
    const rows = reg.map(m => Object.assign({ method: m }, judge(m, item)));
    const by = {}; for (const b of BUCKETS) by[b] = rows.filter(r => r.bucket === b);
    const kinds = {}; for (const r of rows) { const k = r.method.kind; kinds[k] = kinds[k] || { total: 0, applicable: 0 }; kinds[k].total++; if (r.bucket === 'applicable') kinds[k].applicable++; }
    return { total: reg.length, buckets: by, counts: Object.fromEntries(BUCKETS.map(b => [b, by[b].length])), kinds, labels: BUCKET_LABEL, item: { cls: item.itemClass, rarity: item.rarity, ilvl: item.itemLevel } };
  }

  const Methods = { registry, coverage, judge, ORB_RULES, OMEN_MODELLED, BUCKETS, BUCKET_LABEL };
  PCL.Methods = Methods;
  if (typeof module !== 'undefined' && module.exports) module.exports = Methods;
})(typeof globalThis !== 'undefined' ? globalThis : this);
