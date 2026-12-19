/*
 * PoE2 Crafting Lab — Auto Database Updates (game data, separate from app updates).
 *
 * Flow (desktop app; the local service fetches RePoE with ETag and caches it):
 *   1. check   — revalidate the RePoE files and compare their SHA-256 with the active snapshot's sources;
 *   2. stage   — download into memory (never into the working data), verify each file's checksum against the
 *                service's, parse, validate the schema, compile with the SAME importer core as the offline importer,
 *                apply the count gates, validate references (bases → pools → families), migrate PoE2DB Essence
 *                outcomes only where every referenced mod still exists, and diff against the active data;
 *   3. activate — only a snapshot whose validation passed is sent to the service (which checks it again);
 *                the previous one is kept for rollback. A failed or partial download never replaces working data.
 */
(function (root) {
  'use strict';
  const PCL = root.PCL = root.PCL || {};
  const _T = s => (globalThis.PCL && globalThis.PCL.I18N ? globalThis.PCL.I18N.T(s) : s);
  const Core = () => PCL.ImporterCore;
  // Same order as the offline bundle manifest (tools/fetch-poe2-data.mjs), so identical files give an identical snapshot id.
  const ORDER = ['index.json', 'base_items.json', 'mods.json', 'mods_by_base.json', 'augments.json', 'item_classes.json', 'tags.json', 'tag_details.json', 'stats_by_file.json', 'cost_types.json'];
  const FILES = () => ORDER.filter(f => Core().REQUIRED_FILES.includes(f) || Core().OPTIONAL_FILES.includes(f));
  const MIN = { bases: 50, mods: 500, pools: 10, families: 100 };

  /** Structural and referential checks of a finished snapshot (the service repeats the structural part). */
  function validateSnapshot(snap) {
    const problems = [], checks = [];
    const ok = (name, pass, detail) => { checks.push({ name, ok: !!pass, detail: detail || '' }); if (!pass) problems.push(name + (detail ? ': ' + detail : '')); };
    ok('format', snap && snap.format === 'poe2-crafting-lab/snapshot' && snap.formatVersion === 2 && snap.game === 'poe2');
    ok('snapshotId', snap && /^[A-Za-z0-9._-]{1,100}$/.test(snap.snapshotId || ''));
    const fams = snap && Array.isArray(snap.families) ? snap.families : [];
    const badFam = fams.filter(f => !f || typeof f.id !== 'string' || !/^(Prefix|Suffix)$/.test(f.side) || !Array.isArray(f.tiers) || !f.tiers.length ||
      f.tiers.some(t => !Array.isArray(t) || typeof t[0] !== 'number' || typeof t[2] !== 'number' || typeof t[4] !== 'string'));
    ok('families', fams.length >= MIN.families && !badFam.length, fams.length + (badFam.length ? ', invalid ' + badFam.length : ''));
    const pools = snap && snap.pools && typeof snap.pools === 'object' ? snap.pools : {};
    const pids = Object.keys(pools);
    const badRef = pids.filter(id => { const p = pools[id]; return !p || !Array.isArray(p.families) || p.families.some(i => !Number.isInteger(i) || i < 0 || i >= fams.length) ||
      Object.values(p.specialFamilies || {}).some(list => (list || []).some(i => !Number.isInteger(i) || i < 0 || i >= fams.length)); });
    ok('pools', pids.length >= MIN.pools && !badRef.length, pids.length + (badRef.length ? ', broken family references ' + badRef.length : ''));
    const bases = snap && Array.isArray(snap.bases) ? snap.bases : [];
    const orphan = bases.filter(b => !b || typeof b.name !== 'string' || !b.pool || !pools[b.pool]);
    ok('bases', bases.length >= MIN.bases && !orphan.length, bases.length + (orphan.length ? ', without pool ' + orphan.length : ''));
    const cur = snap && Array.isArray(snap.currencies) ? snap.currencies : [];
    ok('currencies', cur.length >= 10 && cur.every(c => c && typeof c.name === 'string'), String(cur.length));
    const files = snap && snap.sources && snap.sources.repoe && Array.isArray(snap.sources.repoe.files) ? snap.sources.repoe.files : [];
    const req = Core().REQUIRED_FILES.map(f => 'repoe/' + f);
    ok('checksums', req.every(f => files.some(x => x.file === f && /^[0-9a-f]{64}$/.test(x.sha256 || '') && x.ok)), files.length + ' files');
    return { ok: !problems.length, problems, checks };
  }

  /** PoE2DB Essence outcomes are kept only where every referenced client mod still exists (explicit migration). */
  function migrateEssences(oldSnap, newSnap, modIds) {
    const ess = oldSnap && oldSnap.essences;
    if (!ess || !Array.isArray(ess.essences)) return { essences: null, kept: 0, dropped: 0 };
    // every mod id of the new client data (Essence-only mods are not in the regular pools); else the pool tiers
    const ids = modIds instanceof Set ? modIds : new Set(); if (!(modIds instanceof Set)) for (const f of newSnap.families || []) for (const t of f.tiers || []) ids.add(t[4]);
    let kept = 0, dropped = 0;
    const list = ess.essences.map(e => {
      const outcomes = (e.outcomes || []).map(o => { if (!o.modId || ids.has(o.modId)) { kept++; return o; } dropped++; return Object.assign({}, o, { modId: null, match: 'dropped-by-migration', side: null, group: null }); });
      return Object.assign({}, e, { outcomes });
    });
    return { essences: Object.assign({}, ess, { essences: list, migratedFrom: oldSnap.snapshotId, migration: { kept, dropped } }), kept, dropped };
  }

  /** Short changelog between two snapshots. */
  function diff(oldSnap, newSnap) {
    const famKey = f => f.side + '|' + f.group + '|' + (f.text || []).join('/');
    const by = (list, k) => new Map((list || []).map(x => [k(x), x]));
    const of = by(oldSnap && oldSnap.families, famKey), nf = by(newSnap.families, famKey);
    const changed = [];
    for (const [k, f] of nf) { const o = of.get(k); if (o && JSON.stringify(o.tiers) !== JSON.stringify(f.tiers)) changed.push(f.text && f.text[0] || f.id); }
    const ob = new Set((oldSnap && oldSnap.bases || []).map(b => b.name)), nb = new Set(newSnap.bases.map(b => b.name));
    const oc = new Set((oldSnap && oldSnap.currencies || []).map(c => c.name)), nc = new Set(newSnap.currencies.map(c => c.name));
    const famAdded = [...nf.keys()].filter(k => !of.has(k)).map(k => nf.get(k).text && nf.get(k).text[0] || k);
    const famRemoved = [...of.keys()].filter(k => !nf.has(k)).map(k => of.get(k).text && of.get(k).text[0] || k);
    return {
      from: oldSnap ? oldSnap.snapshotId : null, to: newSnap.snapshotId,
      bases: { added: [...nb].filter(x => !ob.has(x)), removed: [...ob].filter(x => !nb.has(x)) },
      families: { added: famAdded, removed: famRemoved, changed },
      currencies: { added: [...nc].filter(x => !oc.has(x)), removed: [...oc].filter(x => !nc.has(x)) },
      pools: { from: oldSnap ? Object.keys(oldSnap.pools || {}).length : 0, to: Object.keys(newSnap.pools).length }
    };
  }
  function changelog(d) {
    const L = [], s = (a) => a.slice(0, 6).join(', ') + (a.length > 6 ? ' …' : '');
    const line = (label, a) => { if (a.length) L.push(label + ' (' + a.length + '): ' + s(a)); };
    line(_T('Новые базы'), d.bases.added); line(_T('Удалённые базы'), d.bases.removed);
    line(_T('Новые моды'), d.families.added); line(_T('Удалённые моды'), d.families.removed); line(_T('Изменены тиры/уровни'), d.families.changed);
    line(_T('Новая валюта/материалы'), d.currencies.added); line(_T('Удалённая валюта/материалы'), d.currencies.removed);
    if (d.pools.from !== d.pools.to) L.push(_T('Пулов модов: ') + d.pools.from + ' → ' + d.pools.to);
    if (!L.length) L.push(_T('Изменений в базах, модах и валюте нет (изменились только служебные данные).'));
    return L;
  }

  /**
   * Build a snapshot from downloaded RePoE files: files = { 'mods.json': { text, sha256, fetchedAt, size, url } … }.
   * Returns { ok, snapshot, report, validation, problems }. Never throws on bad data.
   */
  function buildFromFiles(files, current, opts) {
    const C = Core(); const problems = { fatal: [], warnings: [] };
    const raw = {}; const checked = [];
    for (const f of FILES()) {
      const x = files[f];
      if (!x) { if (C.REQUIRED_FILES.includes(f)) problems.fatal.push(_T('нет обязательного файла ') + 'repoe/' + f); else problems.warnings.push(_T('необязательный файл отсутствует: ') + f); continue; }
      checked.push({ file: 'repoe/' + f, size: x.size, sha256: x.sha256, ok: !!x.verified, source_url: x.url || ('https://repoe-fork.github.io/poe2/' + f), source_patch: null });
      if (!x.verified) problems.fatal.push(_T('контрольная сумма не совпала: ') + f);
      try { raw[f.replace('.json', '')] = JSON.parse(String(x.text).replace(/^\uFEFF/, '')); } catch (e) { problems.fatal.push(f + _T(': некорректный JSON')); }
    }
    let result = null, report = null, snapshot = null, validation = null;
    const versionInfo = { dataset_version: '', downloaded_at: (opts && opts.downloadedAt) || new Date().toISOString(), completeness_status: 'repoe-complete', index_version: null, via: 'in-app update' };
    if (!problems.fatal.length) C.validateSchemas(raw, problems);
    if (!problems.fatal.length) { try { result = C.compile(raw, {}, problems); C.gates(result, {}, problems); } catch (e) { problems.fatal.push('compile: ' + e.message); } }
    report = C.buildReport({ bundle: { checked }, result, problems, versionInfo, extras: {} });
    if (!problems.fatal.length && result) {
      const version = C.snapshotIdFor(versionInfo, checked);
      snapshot = C.assembleSnapshot({ version, versionInfo, report, checked, result, essenceData: null, icons: null });
      const mig = migrateEssences(current, snapshot, raw.mods ? new Set(Object.keys(raw.mods)) : null);
      snapshot.essences = mig.essences;
      // Minimum Modifier Level of Greater / Perfect currency (PoE2DB page) is carried over for currencies with the same name.
      const lv = new Map(((current && current.currencies) || []).filter(c => typeof c.minModLevel === 'number').map(c => [c.name, c.minModLevel]));
      for (const c of snapshot.currencies) if (lv.has(c.name) && c.minModLevel === undefined) c.minModLevel = lv.get(c.name);
      if (mig.dropped) report.warnings.push(_T('Исходы Essences: ') + mig.dropped + _T(' исходов без мода в новой базе — помечены, их нужно перепроверить по PoE2DB'));
      snapshot.warnings = report.warnings;
      validation = validateSnapshot(snapshot);
      snapshot.validation = { ok: validation.ok, checks: validation.checks, at: new Date().toISOString() };
      if (!validation.ok) problems.fatal.push(...validation.problems);
    }
    return { ok: !problems.fatal.length && !!snapshot, snapshot: problems.fatal.length ? null : snapshot, report, validation, problems };
  }

  /** Changed RePoE files compared with the active snapshot (by SHA-256). */
  function changedFiles(active, metas) {
    const known = new Map(((active && active.sources && active.sources.repoe && active.sources.repoe.files) || []).map(f => [f.file.replace(/^repoe\//, ''), f.sha256]));
    return metas.filter(m => m && m.sha256 && known.get(m.file) !== m.sha256).map(m => m.file);
  }

  async function sha256Hex(text) {
    const buf = new TextEncoder().encode(text);
    const h = await crypto.subtle.digest('SHA-256', buf);
    return Array.from(new Uint8Array(h)).map(b => b.toString(16).padStart(2, '0')).join('');
  }

  /** Client for the service endpoints (used by the page and by the worker). */
  function createClient(o) {
    const base = o.base || '', token = o.token, fetchFn = o.fetch || fetch.bind(root);
    const H = { 'X-PCL-Token': token };
    const j = async (path, init) => { const r = await fetchFn(base + path, Object.assign({ headers: H, cache: 'no-store' }, init || {})); const body = await r.json().catch(() => ({})); if (!r.ok) throw Object.assign(new Error(body.error || (body.problems || []).join('; ') || 'HTTP ' + r.status), { status: r.status, body }); return body; };
    return {
      state: () => j('/api/db/state'),
      async check(active) {
        const metas = [];
        for (const f of Core().REQUIRED_FILES) metas.push(await j('/api/repoe-meta/' + f + '?revalidate=1'));
        const changed = changedFiles(active, metas);
        // same files, but compiled by an older importer (an app update fixed classification) → rebuild from the same data
        const rebuild = !changed.length && !!(active && active.importer && active.importer !== Core().IMPORTER_VERSION);
        return { metas, changed, rebuild, updateAvailable: changed.length > 0 || rebuild, stale: metas.some(m => m.stale), checkedAt: new Date().toISOString() };
      },
      /** Download every file (through the service cache), verify its checksum, build and validate the snapshot. */
      async download(onProgress) {
        const files = {}; const list = FILES(); let i = 0;
        for (const f of list) {
          onProgress && onProgress({ stage: 'download', file: f, i: ++i, n: list.length });
          try {
            const r = await fetchFn(base + '/api/repoe/' + f, { headers: H, cache: 'no-store' });
            if (!r.ok) { if (Core().REQUIRED_FILES.includes(f)) throw new Error(f + ': HTTP ' + r.status); continue; }
            const text = await r.text();
            const sha = await sha256Hex(text);
            const expect = r.headers.get('X-PCL-SHA256');
            files[f] = { text, sha256: sha, size: new TextEncoder().encode(text).length, verified: !!expect && expect === sha, fetchedAt: r.headers.get('X-PCL-Fetched-At'), url: 'https://repoe-fork.github.io/poe2/' + f };
          } catch (e) { if (Core().REQUIRED_FILES.includes(f)) return { ok: false, problems: { fatal: [e.message], warnings: [] } }; }
        }
        onProgress && onProgress({ stage: 'compile' });
        return { ok: true, files };
      },
      stage: snap => j('/api/db/stage', { method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json' }, H), body: JSON.stringify(snap) }),
      activate: id => j('/api/db/activate', { method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json' }, H), body: JSON.stringify({ id }) }),
      rollback: () => j('/api/db/rollback', { method: 'POST', headers: H }),
      builtin: () => j('/api/db/builtin', { method: 'POST', headers: H })
    };
  }

  const DBUpdate = { validateSnapshot, migrateEssences, diff, changelog, buildFromFiles, changedFiles, sha256Hex, createClient, MIN };
  PCL.DBUpdate = DBUpdate;
  if (typeof module !== 'undefined' && module.exports) module.exports = DBUpdate;
})(typeof globalThis !== 'undefined' ? globalThis : this);
