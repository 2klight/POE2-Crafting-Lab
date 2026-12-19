/* PoE2 Crafting Lab — ITEM STATE STORE
 * Single source of truth for "which item is current". Every paste creates a revision;
 * every analysis run gets an id; stale runs are ignored; caches are keyed by fingerprint+settings.
 */
(function (root) {
  'use strict';
  const PCL = root.PCL = root.PCL || {};
  const Data = PCL.Data || (typeof require !== 'undefined' ? require('./data.js') : null);
  const Parser = PCL.Parser || (typeof require !== 'undefined' ? require('./parser.js') : null);

  const STORE_KEY = 'poe2-crafting-lab-revisions-v4';
  const uid = (p) => p + '-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 7);

  function summarize(item) {
    return {
      baseType: item.baseType, name: item.name, rarity: item.rarity, itemLevel: item.itemLevel, itemClass: item.itemClass,
      explicit: item.mods.map(m => (m.side ? m.side[0] : '?') + ' ' + m.lines.join(' / ') + (m.tier ? ' (T' + m.tier + ')' : '')),
      prefixes: item.counts.prefixes, suffixes: item.counts.suffixes, max: item.counts.max,
      desecrated: item.desecration.present ? (item.desecration.unrevealed.length ? 'unrevealed' : 'revealed') : 'no', crafted: item.stateCounts ? item.stateCounts.crafted : 0,
      fractured: item.mods.some(m => m.fractured), corrupted: item.flags.corrupted
    };
  }

  function createStore(opts = {}) {
    const storage = opts.storage === undefined ? (typeof localStorage !== 'undefined' ? localStorage : null) : opts.storage;
    const st = { revisions: [], currentId: null, runSeq: 0, latestRun: 0, cache: new Map(), listeners: [] };

    function persist() {
      if (!storage) return;
      try {
        storage.setItem(STORE_KEY, JSON.stringify({ currentId: st.currentId, revisions: st.revisions.slice(-60).map(r => ({
          id: r.id, seq: r.seq, at: r.at, raw: r.raw, source: r.source, lineage: r.lineage, fingerprint: r.fingerprint, summary: r.summary,
          performed: r.performed, expected: r.expected, actual: r.actual, rejected: r.rejected || false, errors: r.errors || null })) }));
      } catch (e) { /* storage full or unavailable: history stays in memory */ }
    }
    function load() {
      if (!storage) return;
      try {
        const raw = storage.getItem(STORE_KEY); if (!raw) return;
        const data = JSON.parse(raw);
        st.revisions = (data.revisions || []).map(r => Object.assign({}, r, { item: null }));
        st.currentId = data.currentId && st.revisions.some(r => r.id === data.currentId) ? data.currentId : null;
      } catch (e) { st.revisions = []; }
    }
    function itemOf(rev) { if (rev && !rev.item && rev.raw) rev.item = Parser.parse(rev.raw); return rev ? rev.item : null; }
    function current() { const r = st.revisions.find(x => x.id === st.currentId) || null; if (r) itemOf(r); return r; }
    function emit(evt) { st.listeners.forEach(fn => { try { fn(evt); } catch (e) { console.error(e); } }); }

    /** Commit a pasted text. Returns {status:'new'|'duplicate'|'new-item', revision, previous}. */
    function commit(raw, meta = {}) {
      const text = String(raw || '').replace(/\r/g, '').trim();
      const item = Parser.parse(text);
      const prev = current();
      const norm = t => t.replace(/\s+/g, ' ').trim();
      if (prev && prev.fingerprint === item.fingerprint && !meta.force) {
        // Same model. If the TEXT changed, something was not understood — never report "no change" silently.
        const textChanged = norm(prev.raw) !== norm(text);
        return { status: textChanged ? 'unchanged-model' : 'duplicate', revision: prev, previous: prev, unparsed: item.unparsedLines || [], candidate: item };
      }
      if (prev && item.errors.length && !meta.force) {
        // A paste with parse errors never becomes the current state (no false progress); it is kept in history.
        const bad = { id: uid('rev'), seq: (st.revisions.length ? st.revisions[st.revisions.length - 1].seq : 0) + 1, at: new Date().toISOString(), raw: text, item, fingerprint: item.fingerprint,
          source: 'rejected', lineage: prev.lineage, parentId: prev.id, summary: summarize(item), rejected: true, errors: item.errors.slice(), performed: null, expected: null, actual: null };
        st.revisions.push(bad); persist(); emit({ type: 'rejected', revision: bad, previous: prev });
        return { status: 'rejected', revision: bad, previous: prev, errors: item.errors };
      }
      const sameLineage = prev && prev.item && prev.item.baseType && prev.item.baseType === item.baseType && prev.item.itemLevel === item.itemLevel;
      const rev = {
        id: uid('rev'), seq: (st.revisions.length ? st.revisions[st.revisions.length - 1].seq : 0) + 1, at: new Date().toISOString(), raw: text, item,
        fingerprint: item.fingerprint, source: meta.source || 'paste', lineage: sameLineage ? prev.lineage : uid('item'), parentId: sameLineage ? prev.id : null,
        summary: summarize(item), performed: meta.performed || null, expected: null, actual: null
      };
      // What the previous revision's plan expected, and what actually happened.
      if (sameLineage && prev.expected) {
        rev.performed = rev.performed || prev.expected.action;
        rev.actual = meta.actual || null;
      }
      st.revisions.push(rev);
      st.currentId = rev.id;
      st.cache.clear();
      persist();
      emit({ type: 'commit', revision: rev, previous: prev });
      return { status: sameLineage ? 'new' : 'new-item', revision: rev, previous: sameLineage ? prev : null };
    }

    function select(id) { const r = st.revisions.find(x => x.id === id); if (!r) return null; st.currentId = id; itemOf(r); st.cache.clear(); persist(); emit({ type: 'select', revision: r }); return r; }
    function remove(id) { st.revisions = st.revisions.filter(r => r.id !== id); if (st.currentId === id) st.currentId = st.revisions.length ? st.revisions[st.revisions.length - 1].id : null; st.cache.clear(); persist(); emit({ type: 'remove', id }); }
    function clear() { st.revisions = []; st.currentId = null; st.cache.clear(); persist(); emit({ type: 'clear' }); }
    function setExpectation(id, expected) { const r = st.revisions.find(x => x.id === id); if (r) { r.expected = expected; persist(); } }
    function setActual(id, actual) { const r = st.revisions.find(x => x.id === id); if (r) { r.actual = actual; persist(); } }

    // ---- analysis runs: monotonically increasing ids; only the latest may render
    function beginRun() { st.runSeq += 1; st.latestRun = st.runSeq; return st.runSeq; }
    function isLatest(runId) { return runId === st.latestRun; }
    function cacheKey(rev, settings) {
      return [rev.fingerprint, rev.id, Data.GAME_VERSION, Data.ACTIVE_SNAPSHOT || Data.BUILTIN_SNAPSHOT_ID || '', (settings && settings.dataset) || Data.dataset().id, (settings && settings.goal) || 'full-6', JSON.stringify((settings && settings.options) || {})].join('|');
    }
    function cached(rev, settings, compute) {
      const key = cacheKey(rev, settings);
      if (st.cache.has(key)) return st.cache.get(key);
      const v = compute(); st.cache.set(key, v); return v;
    }

    function compare(idA, idB) {
      const a = st.revisions.find(r => r.id === idA), b = st.revisions.find(r => r.id === idB);
      if (!a || !b) return null;
      const ia = itemOf(a), ib = itemOf(b);
      const key = m => (m.side || '?') + ':' + (m.family || m.text);
      const ma = new Map(ia.mods.map(m => [key(m), m])), mb = new Map(ib.mods.map(m => [key(m), m]));
      return {
        from: a.id, to: b.id, rarity: ia.rarity !== ib.rarity ? ia.rarity + ' → ' + ib.rarity : null,
        added: [...mb.keys()].filter(k => !ma.has(k)).map(k => mb.get(k).lines.join(' / ')),
        removed: [...ma.keys()].filter(k => !mb.has(k)).map(k => ma.get(k).lines.join(' / ')),
        changed: [...mb.keys()].filter(k => ma.has(k) && ma.get(k).lines.join('/') !== mb.get(k).lines.join('/')).map(k => ma.get(k).lines.join(' / ') + ' → ' + mb.get(k).lines.join(' / ')),
        preserved: [...mb.keys()].filter(k => ma.has(k) && ma.get(k).lines.join('/') === mb.get(k).lines.join('/')).map(k => mb.get(k).lines.join(' / ')),
        counts: [ia.counts.explicit + '/' + ia.counts.max, ib.counts.explicit + '/' + ib.counts.max]
      };
    }

    load();
    return {
      _st: st, commit, current, select, remove, clear, compare, setExpectation, setActual, beginRun, isLatest, cached, cacheKey, itemOf,
      list() { return st.revisions.slice(); }, get(id) { return st.revisions.find(r => r.id === id) || null; },
      on(fn) { st.listeners.push(fn); }, summarize
    };
  }

  /**
   * Canonical ItemState (spec field names) — a read-only VIEW of the parsed item of one revision, not a second model:
   * every screen reads the same item object through the store; this view only names the fields for reports/tests.
   */
  function canonical(item, rev, extra) {
    const x = extra || {};
    const mod = m => ({ modifierId: m.id || null, sourceName: m.affixName || null, displayName: m.text, prefixOrSuffix: m.side || null, tier: m.tier || null, modifierLevel: m.modLevel || null,
      numericValues: m.values || [], numericRanges: m.ranges || m.textRanges || [], tags: m.metaTags || (m.record && m.record.tags) || [], modifierGroup: m.group || null,
      isCrafted: !!m.crafted, isFractured: !!m.fractured, isDesecrated: !!m.desecrated, isBloodforged: !!m.bloodforged, isImplicit: !!m.implicit, isLocked: !!m.locked,
      sourceConfidence: m.sideConfidence === 'metadata' || m.tierConfidence === 'verified' ? 'verified' : (m.sideConfidence || 'unknown') });
    const ex = (item.mods || []).filter(m => !m.implicit);
    return {
      itemRevisionId: rev ? rev.id : null, itemFingerprint: item.fingerprint || (rev && rev.fingerprint) || null, analysisRunId: x.runId || null,
      gameDataVersion: Data.GAME_VERSION + ' · ' + (Data.ACTIVE_SNAPSHOT || Data.BUILTIN_SNAPSHOT_ID || 'builtin'),
      itemClass: item.itemClass, itemDisplayName: item.name || null, baseTypeId: item.base ? (item.base.id || item.base.name) : null, baseTypeName: item.baseType || null,
      rarity: item.rarity, itemLevel: item.itemLevel || null, qualityType: item.qualityType || null, qualityValue: item.quality || 0,
      implicitModifiers: (item.implicits || []).map(t => typeof t === 'string' ? { displayName: t, isImplicit: true } : t), explicitModifiers: ex.map(mod),
      prefixes: ex.filter(m => m.side === 'Prefix').map(mod), suffixes: ex.filter(m => m.side === 'Suffix').map(mod),
      craftedModifiers: ex.filter(m => m.crafted).map(mod), fracturedModifiers: ex.filter(m => m.fractured).map(mod), desecratedModifiers: ex.filter(m => m.desecrated || m.unrevealed).map(mod),
      bloodforgedModifiers: ex.filter(m => m.bloodforged).map(mod), pendingForgemarks: ex.filter(m => m.marker).map(m => ({ marker: m.marker, side: m.side, index: m.index })),
      sockets: item.sockets || null, runes: item.runeMods || [], soulCores: (item.runeMods || []).filter(r => /Soul Core/i.test(String(r.source || r.text || r))),
      itemFlags: item.flags || {}, defenceStats: (item.properties || []).filter(p => /^(Armour|Evasion Rating|Energy Shield|Block chance|Ward)\b/i.test(p)),
      parserWarnings: (item.parseWarnings || []).concat(item.warnings || []), confidenceByField: item.fieldConfidence || {}
    };
  }

  const State = { createStore, summarize, canonical, STORE_KEY };
  PCL.State = State;
  if (typeof module !== 'undefined' && module.exports) module.exports = State;
})(typeof globalThis !== 'undefined' ? globalThis : this);
