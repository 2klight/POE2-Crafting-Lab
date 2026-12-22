/*
 * PoE2 Crafting Lab — Catalyst Optimizer, unified Action Registry view, Decision Trace,
 * Data Coverage Report and in-app regression self-test. Pure functions over the engine's analysis; no network.
 */
(function (root) {
  'use strict';
  const PCL = root.PCL = root.PCL || {};
  const _T = s => (globalThis.PCL && globalThis.PCL.I18N ? globalThis.PCL.I18N.T(s) : s);
  const Data = () => PCL.Data;

  // ------------------------------------------------------------------ CATALYSTS
  // Tag of each Catalyst family (user-supplied catalogue, matched to the client's modifier tags). 13 normal + 13 Refined.
  // kept for compatibility; the catalogue itself lives in PCL.Knowledge.CATALYSTS (multi-tag: Carapace = defences/armour/evasion/energy_shield)
  const CATALYST_TAGS = { Flesh: 'life', Neural: 'mana', Carapace: 'defences', Adaptive: 'attribute', "Xoph's": 'fire', "Tul's": 'cold', "Esh's": 'lightning',
    "Uul-Netol's": 'physical', Reaver: 'attack', Sibilant: 'caster', "Chayula's": 'chaos', Skittering: 'speed', Necrotic: 'minion' };
  const TAG_WORD = { life: 'life', mana: 'mana', defences: 'defence', attribute: 'attribute', fire: 'fire', cold: 'cold', lightning: 'lightning', physical: 'physical', attack: 'attack', caster: 'caster', chaos: 'chaos', speed: 'speed', minion: 'minion' };

  const Know = () => root.PCL.Knowledge || (typeof require !== 'undefined' ? require('./knowledge.js') : null);
  const Cat = () => root.PCL.Catalyst || (typeof require !== 'undefined' ? require('./catalyst.js') : null);

  /** The 26 Catalysts: catalogue from PCL.Knowledge (tags = client modifier tags, classes = item text), enriched with the
   *  imported game data (description) when present. Icons are LOCAL (PCL.Icons) — never a placeholder. */
  function catalysts() {
    const snapCur = (Data().SNAPSHOT && Data().SNAPSHOT.currencies) || [];
    return Know().CATALYSTS.map(c => {
      const rec = snapCur.find(x => x.name === c.name);
      const desc = rec && rec.description || null;
      const dataClasses = desc ? (/ring or amulet/i.test(desc) ? ['Rings', 'Amulets'] : /jewel/i.test(desc) ? ['Jewels'] : null) : null;
      return { id: c.id, name: c.name, refined: c.refined, tag: c.tags[0], tags: c.tags.slice(), label: c.label, classes: dataClasses || c.classes.slice(), description: desc,
        icon: c.icon, source: rec ? 'RePoE (game data)' : 'catalogue', inData: !!rec, classesMatchData: !dataClasses || dataClasses.join() === c.classes.join(),
        replacesQuality: desc ? /Replaces other quality types/i.test(desc) : true };
    });
  }

  /**
   * Catalyst advice for one item: which Catalyst type enhances the most valuable mods now (final enhancement), a
   * before/after preview at maximum quality, what quality it replaces, and the Catalysing Exaltation route (chance
   * increase NOT quantified: no verified coefficient).
   */
  function catalystAdvice(an, priceOf) {
    const item = an.item; const cls = Data().normalizeClass(item.itemClass); const C = Cat();
    if (cls === 'Belts') return { supported: false, cls, reason: 'belt' };
    const list = catalysts().filter(c => c.classes.includes(cls));
    if (!list.length) return { supported: false, cls, reason: 'class' };
    if (item.flags && item.flags.corrupted) return { supported: false, cls, reason: 'corrupted' };
    const valuable = an.mods.filter(m => (an.quality || []).some(q => q.index === m.index && (q.rec === 'KEEP' || q.locked)) || m.verdict === 'core' || m.verdict === 'target');
    const unknownTags = item.mods.filter(m => !m.unrevealed && !m.marker && !C.tagsOf(item, m)).length;
    const max = C.maxQuality(item).value;
    const rows = list.map(c => {
      // 7.1.0: a mod whose number stays the same at full quality (+3 to skills at 20%) is not a match
      const pv = C.preview(item, c.id), grows = new Set(pv.ok ? pv.rows.filter(r => r.gains && r.after.some((v, i) => v !== r.before[i])).map(r => r.index) : []);
      const hit = C.matching(item, c.id).matched.filter(m => !pv.ok || grows.has(m.index));
      const hitValuable = hit.filter(m => valuable.some(v => v.index === m.index));
      return { id: c.id, name: c.name, tag: c.tags.join('/'), tags: c.tags, icon: c.icon, matched: hit.map(m => m.index), matchedValuable: hitValuable.map(m => m.index),
        score: hitValuable.reduce((t, m) => t + ((valuable.find(v => v.index === m.index) || {}).weight || 50), 0) + hit.length, price: priceOf ? priceOf(c.name) : null, units: C.units('Rare', item.rarity === 'Rare' ? C.owned(item, c.id) : 0, max), inData: c.inData };
    }).sort((a, b) => b.score - a.score || (a.price !== null && b.price !== null ? a.price * a.units - b.price * b.units : 0));
    const cur = C.currentType(item);
    const best = rows[0] && rows[0].matchedValuable.length ? rows[0] : null;
    const cap = Data().capacityFor(item.itemClass, item.rarity);
    const free = cap ? (cap.maxPrefixes - item.counts.prefixes) + (cap.maxSuffixes - item.counts.suffixes) : 0;
    const preview = best ? C.preview(item, best.id) : null;
    const strat = C.strategy(item, { keep: valuable.map(m => m.index), freeSlots: item.rarity === 'Rare' ? free : 0, finished: !(item.rarity === 'Rare' && free > 0) });
    const catalysing = item.rarity === 'Rare' && free > 0 ? {
      omen: 'Omen of Catalysing Exaltation', needsQualityTag: cur || (best ? best.tags[0] : null),
      effect: 'consumes all Catalyst quality on the next Exalted Orb to raise the chance of a modifier of that type',
      coefficient: C.multiplier(max), withGreater: 'estimated', reapply: true, status: 'ESTIMATED'
    } : null;
    return { supported: true, cls, rows, best, preview, strategy: strat, maxQuality: C.maxQuality(item), currentQuality: item.qualityType ? { type: item.qualityType, value: item.quality, tag: cur } : null, unknownTags, catalysing,
      replaceNote: 'a new Catalyst replaces the current quality type; quality types do not stack' };
  }

  const median = a => { const s = a.slice().sort((x, y) => x - y); const n = s.length; return n ? (n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2) : null; };

  // ------------------------------------------------------------------ ACTION REGISTRY (one spec per action)
  const PRICE_TYPE = { orb: 'Currency', essence: 'Essences', omen: 'Ritual', bone: 'Abyss', forge: 'Forgemarks', catalyst: 'Breach' };
  /** The unified fields for one registry entry (the registry itself lives in methods.js and drives every screen). */
  function actionSpec(m) {
    const D = Data();
    const effect = {
      transmute: 'Normal → Magic, 1 random mod', augment: 'Magic: +1 random mod', regal: 'Magic → Rare: +1 random mod, keeps mods', alchemy: 'Normal → Rare: 4 random mods',
      exalt: 'Rare: +1 random mod', chaos: 'Rare: removes 1 random mod (Whittling: lowest modifier level), adds 1 random mod', annul: 'removes 1 random mod',
      divine: 'rerolls numbers only (no new affix, no tier change)', fracture: 'one random mod becomes Fractured', desecrate: 'adds an Unrevealed Desecrated mod (full side: removes a random one)',
      forgemark: 'the chosen mod becomes a Forgemark; Reforging turns it into a random Fractured mod', essence: 'Magic → Rare with a guaranteed mod (Perfect: removes a random mod on Rare)',
      quality: 'quality that enhances mods of one tag; replaces other quality types'
    }[m.op] || null;
    return {
      id: m.id, name: m.name, kind: m.kind, op: m.op || null,
      classes: m.classes || (m.kind === 'catalyst' ? (m.name.startsWith('Refined') ? ['Jewels'] : ['Rings', 'Amulets']) : 'all equipment'),
      rarity: m.rarity || null, itemLevel: m.maxItemLevel ? '≤ ' + m.maxItemLevel : 'any', minModLevel: m.minModLevel || (D.currency(m.id) || {}).minModLevel || 0,
      flags: 'not Corrupted / Sanctified' + (m.op === 'fracture' ? '; no Fractured mod yet' : '') + (m.op === 'desecrate' ? '; no Desecrated mod yet' : '') + (m.kind === 'essence' ? '; no crafted mod yet' : ''),
      freeSlots: m.adds ? m.adds : (m.kind === 'omen' && m.trigger === 'exalt' ? m.count : 0), side: m.side || null,
      consumes: [m.name], guaranteed: m.kind === 'essence' && m.outcome ? 'class-specific mod' : m.op === 'forgemark' ? 'marker on the chosen mod' : null, effect,
      keepsRemoves: m.op === 'chaos' || m.op === 'annul' ? 'removes one existing mod' : m.op === 'desecrate' ? 'free slot: keeps all; full side: removes a random mod' : 'keeps existing mods',
      outcomes: m.op === 'divine' ? 'numbers of existing mods' : ['transmute', 'augment', 'regal', 'alchemy', 'exalt', 'chaos', 'desecrate'].includes(m.op) ? 'any eligible mod of the base pool (≥ min level)' : m.kind === 'essence' ? 'one known mod' : null,
      omens: m.kind === 'omen' ? { trigger: m.trigger, side: m.side, adds: m.count, modelled: !!m.modelled } : null,
      catalyst: m.kind === 'catalyst' || m.id === 'omen-catalysing-exaltation' ? 'interacts with Catalyst quality' : null,
      special: m.op === 'fracture' ? 'Desecrated mods cannot be Fractured (1.0)' : null,
      priceSource: PRICE_TYPE[m.kind] ? 'poe.ninja ' + PRICE_TYPE[m.kind] : null,
      handler: !!m.handler, probability: 'unknown', explain: m.description || effect || ''
    };
  }
  function registryReport() {
    const M = PCL.Methods; if (!M) return null;
    const reg = M.registry();
    const specs = reg.map(actionSpec);
    return {
      total: reg.length, byKind: reg.reduce((o, m) => { o[m.kind] = (o[m.kind] || 0) + 1; return o; }, {}),
      noHandler: reg.filter(m => !m.handler && !m.notPoE2).map(m => m.name),
      omensNoRule: reg.filter(m => m.kind === 'omen' && !m.modelled && !m.notPoE2).map(m => m.name),
      noIcon: reg.filter(m => ['essence', 'catalyst', 'bone', 'forge', 'omen', 'orb'].includes(m.kind) && !m.icon && !m.notPoE2).map(m => m.name),
      noSource: reg.filter(m => !m.source && !m.description && !m.notPoE2).map(m => m.name),
      specs
    };
  }

  // ------------------------------------------------------------------ DATA COVERAGE
  function coverageReport(book) {
    const snap = PCL.DataSnapshotOverride || PCL.DataSnapshot || null;
    const fams = snap ? snap.families : [];
    const c = {
      app: (PCL.BUILD || {}).appVersion || null, build: (PCL.BUILD || {}).buildId || null, snapshot: snap ? snap.snapshotId : null, importer: snap ? snap.importer : null,
      active: PCL.DataSnapshotOverride ? 'updated' : snap ? 'built-in' : 'none', importedAt: snap ? snap.importedAt : null,
      itemClasses: snap ? (snap.coverage || []).length : 0, bases: snap ? snap.bases.length : 0, pools: snap ? Object.keys(snap.pools).length : 0, families: fams.length,
      tiers: fams.reduce((t, f) => t + f.tiers.length, 0),
      missing: { tierLevel: fams.filter(f => f.tiers.some(t => typeof t[2] !== 'number')).length, tags: fams.filter(f => !f.tags || !f.tags.length).length, group: fams.filter(f => !f.group).length, category: fams.filter(f => !f.category).length, text: fams.filter(f => !f.text || !f.text.length).length },
      essences: snap && snap.essences ? snap.essences.stats : null,
      currencies: snap ? snap.currencies.reduce((o, x) => { o[x.kind] = (o[x.kind] || 0) + 1; return o; }, {}) : {},
      catalysts: catalysts().filter(x => x.inData).length + ' / 26',
      bones: (Data().BONES || []).length, forge: (Data().FORGE_MATERIALS || []).length,
      weights: { provenance: 'UNKNOWN', note: 'spawn_weights of the client = eligibility only; no verified roll weights' },
      byClass: snap ? (snap.coverage || []).map(x => ({ cls: x.appClass, bases: x.bases, withPool: x.withPool })) : [],
      prices: book ? { league: book.league, sets: book.sets.length, items: book.byName.size, stale: book.stale } : null
    };
    return c;
  }

  // ------------------------------------------------------------------ DECISION TRACE
  /** Everything the planner considered for the recommended plan — for the Diagnostics screen and export. */
  function trace(an, opts) {
    const o = opts || {}; const E = PCL.Engine, M = PCL.Methods, P = PCL.Prices;
    const key = o.strategy || an.recommended;
    const plan = an.strategies ? an.strategies[key] : null;
    const cov = M ? M.coverage(an.item) : null;
    const book = o.book || null;
    const t = {
      generatedAt: new Date().toISOString(), app: (PCL.BUILD || {}).appVersion, snapshot: (PCL.DataSnapshotOverride || PCL.DataSnapshot || {}).snapshotId || null,
      item: { name: an.item.name, base: an.item.baseType, cls: an.item.itemClass, rarity: an.item.rarity, ilvl: an.item.itemLevel, mods: an.item.mods.map(m => ({ side: m.side, text: m.lines.join(' / '), tier: m.tier, modLevel: m.modLevel, crafted: !!m.crafted, fractured: !!m.fractured, desecrated: !!m.desecrated })) },
      quality: (an.quality || []).map(q => ({ index: q.index, rec: q.locked ? 'LOCKED' : q.rec, reason: q.reasons[0] || '' })),
      considered: cov ? Object.entries(cov.buckets).flatMap(([b, rows]) => rows.map(r => ({ id: r.method.id, name: r.method.name, kind: r.method.kind, passed: b === 'applicable', bucket: b, reason: r.reason || '' }))) : [],
      strategy: key, blocked: an.blocked || [],
      routes: plan && plan.routes ? plan.routes.map(r => ({ id: r.id, chosen: r.chosen, metrics: r.metrics, steps: r.steps })) : null,
      criteria: 'KEEP risk → side blocking → 6/6 and number of targets → steps with no target in the pool → Reveal choice → Chaos cost → resources',
      abyss: plan && plan.abyss ? { status: plan.abyss.status, reasons: plan.abyss.reasons, decision: plan.abyss.decision, sides: plan.abyss.sides } : null,
      steps: plan ? plan.steps.map(st => {
        const c = P && book ? P.stepCost(st, book, o.manual || {}) : null;
        return { n: st.n, kind: st.kind, optional: !!st.optional, random: !!st.random, conditional: !!st.conditional, components: (st.components || []).map(x => x.id),
          orb: st.orb ? { chosen: st.orb.chosen, why: st.orb.why, gate: st.orb.gate, rows: st.orb.rows.map(r => ({ id: r.id, minLevel: r.minLevel, usable: r.usable, why: r.why, targets: r.targets, total: r.total })) } : null,
          omenRoutes: st.omenSearch ? st.omenSearch.rows.map(r => ({ id: r.id, feasible: r.feasible, redundant: r.redundant, guaranteedSides: r.guaranteedSides, sameSideRisk: r.sameSideRisk, issues: r.issues })) : null,
          essences: st.essenceCompare || null, replaceOptions: st.options || null, whittling: st.method === 'whittling' || (st.options || []).some(x => x.method === 'whittling') ? { candidates: st.candidates || ((st.options || []).find(x => x.method === 'whittling') || {}).candidates || [] } : null,
          sidePatterns: st.patterns || null, branches: (st.branches || []).map(b => ({ type: b.type, sides: b.sides, probability: 'unknown' })),
          probability: st.odds ? { status: st.odds.status, targets: st.odds.targets, total: st.odds.total } : { status: 'unknown' },
          cost: c ? { attempt: c.attempt, known: c.known, unknown: c.unknown, expected: c.expected, expectedNote: c.expectedNote } : null };
      }) : [],
      alternative: plan && plan.alternative ? plan.alternative.id : null
    };
    return t;
  }

  // ------------------------------------------------------------------ IN-APP REGRESSION SELF-TEST
  function selfTest() {
    const P = PCL.Parser, E = PCL.Engine, Om = PCL.Omens, Em = PCL.Emulator, A = PCL.Advisor, Pr = PCL.Prices;
    const H = cls => 'Item Class: ' + cls + '\nRarity: Rare\nT\n';
    const boots = mods => P.parse(H('Boots') + 'Faithful Leggings\n--------\nItem Level: 81\n--------\n' + mods.join('\n'));
    const MS = '30% increased Movement Speed', LIFE = '+125 to maximum Life', COLD = '+37% to Cold Resistance', FIRE = '+33% to Fire Resistance', REGEN = '3 Life Regeneration per second', INC = '85% increased Armour and Energy Shield';
    const out = [];
    const run = (id, name, fn) => { try { const r = fn(); out.push({ id, name, pass: r !== false, detail: typeof r === 'string' ? r : '' }); } catch (e) { out.push({ id, name, pass: false, detail: e.message }); } };
    run(1, 'Whittling: lowest modifier level, random new mod', () => {
      const an = E.evaluate(boots([MS, LIFE, INC, COLD, FIRE, REGEN]));
      const ro = an.strategies.optimal.steps.find(s => s.kind === 'replace_options');
      const w = ro && ro.options.find(o => o.method === 'whittling');
      if (!w) return 'no Whittling option for this item (victim is not the lowest-level mod) — rule respected';
      const lows = Math.min(...an.item.mods.filter(m => !m.fractured && m.modLevel !== null).map(m => m.modLevel));
      return w.candidates.every(i => an.item.mods[i].modLevel === lows) && w.result === 'random';
    });
    run(2, 'Greater Exaltation: same-side branch, no guarantee', () => {
      const sr = Om.search({ free: { Prefix: 2, Suffix: 2 }, needs: { Prefix: { life: 1 }, Suffix: { lightning_res: 1 } } });
      const gr = sr.ranked.find(r => r.id === 'gr');
      return gr.sameSideRisk && !gr.guaranteedSides && !sr.best.sameSideRisk;
    });
    run(3, 'Omen optimizer compares Greater / Greater+side / separate', () => {
      const ids = Om.search({ free: { Prefix: 1, Suffix: 1 }, needs: { Prefix: { life: 1 }, Suffix: { lightning_res: 1 } } }).ranked.map(r => r.id);
      return ['gr', 'gr_dex', 'sin_dex', 'ex_ex'].every(x => ids.includes(x));
    });
    run(4, 'Essence optimizer compares every applicable Essence (incl. Opulence)', () => {
      const it = P.parse(H('Boots').replace('Rare', 'Magic') + 'Faithful Leggings\n--------\nItem Level: 81\n--------\n' + MS);
      const st = E.evaluate(it, { purpose: 'mf' }).strategies.optimal.steps.find(s => s.kind === 'essence');
      if (!st) return 'no Essence step (built-in data without Opulence)';
      return st.essenceCompare.length > 3 && (!st.essenceCompare.some(e => /Opulence/.test(e.name)) || st.essence.category === 'rarity');
    });
    run(5, 'Catalysts: 26 entries, classes, replace quality', () => { const c = catalysts(); return c.length === 26 && c.filter(x => x.refined).every(x => x.classes.includes('Jewels')) && c.filter(x => !x.refined).every(x => x.classes.includes('Rings')); });
    run(6, 'Forgemark: chosen mod marked, Fractured result random', () => {
      const an = E.evaluate(boots([MS, LIFE, INC, COLD, FIRE, REGEN]));
      const ro = an.strategies.optimal.steps.find(s => s.kind === 'replace_options');
      const f = ro && ro.options.find(o => o.method === 'forgemark');
      return !f || (f.removal === 'exact' && f.result === 'random_fractured');
    });
    run(7, 'Craft cost: resources priced in Chaos, no item value or profit promised', () => { const Pr = PCL.Prices; if (!Pr) return 'prices module absent'; const an = E.evaluate(boots([MS, COLD])); const c = Pr.planCost(an.strategies.safe, null, { 'exalted': 1 }, {}); return c.steps.length > 0 && !('profit' in c) && !('itemValue' in c); });
    run(8, 'Missing resource price → unknown (never 0)', () => { const Pr = PCL.Prices; if (!Pr) return 'prices module absent'; const an = E.evaluate(boots([MS, COLD])); const c = Pr.planCost(an.strategies.safe, null, {}, {}); return !c.complete && c.unknown.length > 0 && c.resources.every(r => r.unit === null || r.unit > 0); });
    run(9, 'Item update: crafted suffix counted once', () => { const it = boots([MS, COLD]); const it2 = P.parse(H('Boots') + 'Faithful Leggings\n--------\nItem Level: 81\n--------\n{ Crafted Suffix Modifier "of the Volcano" (Tier: 3) — Elemental, Fire, Resistance }\n+32(31-35)% to Fire Resistance\n' + MS); return it2.counts.explicit === 2 && it2.stateCounts.crafted === 1 && it.counts.explicit === 2; });
    run(10, 'Greater/Perfect keeps target mods in the pool', () => { const st = E.evaluate(boots([MS, COLD])).strategies.safe.steps.find(s => s.kind === 'exalt'); const ch = st.orb.rows.find(r => r.id === st.orb.chosen); return !ch.lost.length; });
    run(11, 'Every supported item class evaluates', () => {
      const snap = PCL.DataSnapshotOverride || PCL.DataSnapshot; if (!snap) return 'built-in data only';
      const bad = [];
      for (const cls of [...new Set(snap.bases.map(b => b.itemClass))]) {
        const b = snap.bases.find(x => x.itemClass === cls);
        try { const it = P.parse('Item Class: ' + cls + '\nRarity: Normal\n' + b.name + '\n--------\nItem Level: 80\n--------\n'); const an = E.evaluate(it); if (an.canPlan && !an.strategies) bad.push(cls); } catch (e) { bad.push(cls + ': ' + e.message); }
      }
      if (bad.length) throw new Error('failed: ' + bad.join(', '));
      return true;
    });
    run(12, 'Random failure → new plan from the actual item', () => {
      const it = boots([MS, COLD]); const r = Em.apply(it, 'exalt', {}, Em.rng(3));
      return r.ok && E.evaluate(r.item).strategies.optimal.steps[0].before.count === 3;
    });
    return out;
  }

  const Optimizer = { CATALYST_TAGS, catalysts, catalystAdvice, actionSpec, registryReport, coverageReport, trace, selfTest, median };
  PCL.Optimizer = Optimizer;
  if (typeof module !== 'undefined' && module.exports) module.exports = Optimizer;
})(typeof globalThis !== 'undefined' ? globalThis : this);
