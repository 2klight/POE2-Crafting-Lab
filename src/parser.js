/* PoE2 Crafting Lab — MODULE: ITEM PARSER
 * Produces ONE normalized item object that every other module (engine, advisor, UI) reads.
 * Nothing downstream recounts modifiers on its own.
 */
(function (root) {
  'use strict';
  const _T = s => (globalThis.PCL && globalThis.PCL.I18N ? globalThis.PCL.I18N.T(s) : s);
  const PCL = root.PCL = root.PCL || {};
  const Data = PCL.Data || (typeof require !== 'undefined' ? require('./data.js') : null);

  const SEP = /^-{4,}$/;
  const STATUS = /^(Corrupted|Mirrored|Sanctified|Unidentified|Split|Fractured Item|Desecrated Item)$/i;
  const PROPERTY = /^(Item Class|Rarity|Quality(?: \([^)]*\))?|Armour|Evasion Rating|Evasion|Energy Shield|Ward|Runic Ward|Block chance|Block Chance|Spirit|Physical Damage|Elemental Damage|Fire Damage|Cold Damage|Lightning Damage|Chaos Damage|Critical Hit Chance|Attacks per Second|Reload Time|Requires|Requirements|Level|Str|Dex|Int|Sockets?|Rune Sockets|Item Level|Charm Slots|Grants Skill|Stack Size|Limited to|Radius|Note|Waystone Tier|Area Level|Socketed)\s*:/i;
  const RANGE_ANNOT = /\(\s*[-+]?\d+(?:\.\d+)?\s*[-–—]\s*[-+]?\d+(?:\.\d+)?\s*\)/g;
  const LINE_TAG = /\s*\((implicit|rune|enchant|enchanted|fractured|desecrated|crafted|bloodforged|augmented|unscalable value)\)\s*$/i;
  const META = /^\{\s*(.*?)\s*\}$/;

  function cleanLine(line) {
    let text = line.replace(/[–—]\s*Unscalable Value\s*$/i, '').trim();
    const tags = [];
    let m;
    while ((m = text.match(LINE_TAG))) { tags.push(m[1].toLowerCase()); text = text.slice(0, m.index).trim(); }
    const normalized = text.replace(RANGE_ANNOT, '').replace(/^(Grants Skill:)\s*Level \d+\s+/i, '$1 ').replace(/\s{2,}/g, ' ').trim();
    return { original: line, text, normalized, tags };
  }

  // Header examples (Ctrl+Alt+C):
  //   { Prefix Modifier "Cheetah's" (Tier: 2) — Speed }
  //   { Crafted Suffix Modifier "of the Volcano" (Tier: 3) — Elemental, Fire, Resistance }
  //   { Fractured Prefix Modifier "Virile" (Tier: 2) — Life }   { Desecrated Suffix Modifier ... }
  // The state words (Crafted / Fractured / Desecrated / Bloodforged …) are PROPERTIES of the modifier;
  // the kind is always taken from Prefix / Suffix / Implicit / Rune / Enchant / Unique.
  const META_STATES = ['crafted', 'fractured', 'desecrated', 'bloodforged', 'corrupted', 'sanctified', 'unrevealed', 'forgemark', 'bloodmark', 'upgrading'];
  function parseMeta(inner) {
    const head = inner.split(/\s[—–-]\s/)[0];
    const kind = (head.match(/\b(Implicit|Prefix|Suffix|Rune|Enchant|Unique)\b/i) || [])[1] || null;
    const name = (head.match(/"([^"]+)"/) || [])[1] || null;
    const tier = Number((head.match(/Tier:\s*(\d+)/i) || [])[1]) || null;
    const rank = Number((head.match(/Rank:\s*(\d+)/i) || [])[1]) || null;
    const tagText = (inner.split(/\s[—–-]\s/)[1] || '').trim();
    const words = head.replace(/"[^"]*"/g, '').toLowerCase();
    const states = META_STATES.filter(w => new RegExp('\\b' + w + '\\b').test(words));
    return {
      kind: kind ? kind[0].toUpperCase() + kind.slice(1).toLowerCase() : null, name, tier, rank, raw: '{ ' + inner + ' }',
      tags: tagText ? tagText.split(/\s*,\s*/).filter(Boolean) : [], states,
      fractured: states.includes('fractured'), desecrated: states.includes('desecrated'), crafted: states.includes('crafted'), bloodforged: states.includes('bloodforged')
    };
  }

  let _nameLines = null;
  function lineCountByName(name) {
    if (!_nameLines) { _nameLines = new Map(); for (const p of Object.values(Data.POOLS)) for (const f of p.families) for (const t of f.tiers) _nameLines.set(t.name, Math.max(f.lines.length, _nameLines.get(t.name) || 0)); } // a name can belong to several mods ("Mage's"): the longest one, buildMod gives back the lines that are not its own
    return _nameLines.get(name) || null;
  }
  function numbersOf(text) { return (text.match(/\d+(?:\.\d+)?/g) || []).map(Number); }

  // Find the tier whose ranges contain the values (ignoring item level first).
  function tierFor(family, values) {
    for (const t of family.tiers) {
      if (t.ranges.every((r, i) => values[i] !== undefined && values[i] >= r[0] - 1e-9 && values[i] <= r[1] + 1e-9)) return t;
    }
    // an item made before a patch keeps its old roll (Data.PATCH_VALUES)
    return family.tiers.find(t => t.was && t.was.every((r, i) => values[i] >= r[0] - 1e-9 && values[i] <= r[1] + 1e-9)) || null;
  }

  function matchFamilyAt(family, lines, i) {
    const k = family.lines.length;
    if (!k || i + k > lines.length) return null; // families without text (no stat translation) match only by header name
    const values = [];
    for (let j = 0; j < k; j++) {
      const m = lines[i + j].normalized.match(family.lines[j]);
      if (!m) return null;
      for (let g = 1; g < m.length; g++) if (m[g] !== undefined) values.push(Number(m[g])); // "Adds # to #" → two values
    }
    return { family, values, size: k };
  }

  // Data-driven segmentation of untagged explicit lines into logical modifiers.
  // Desecrated-only and Bloodforged-only families (e.g. "+#% to Fire and Chaos Resistances", of Amanamu) are matched
  // after the normal pool, so a plain Ctrl+C line of such a mod is still recognised (root cause: they were "unknown").
  const SPECIAL = new WeakMap();
  function withSpecial(pool) {
    if (!pool) return [];
    if (SPECIAL.has(pool)) return SPECIAL.get(pool);
    const ids = new Set(pool.families.map(f => f.id)); const extra = [];
    for (const [kind, list] of Object.entries(pool.specialFamilies || {})) for (const f of list || []) if (!ids.has(f.id)) { ids.add(f.id); extra.push(Object.assign({}, f, { _special: kind })); }
    // Essence-only modifiers (e.g. Perfect Essence of Battle "+# to Level of all Attack Skills") for this class
    const esc = x => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const texts = new Set(pool.families.concat(extra).flatMap(f => (f.text || []).map(t => t.toLowerCase())));
    for (const e of (Data.ESSENCES || [])) {
      const range = e.byClass && e.byClass[pool.itemClass];
      if (!range || !e.template || e.template.includes(' / ') || texts.has(e.template.toLowerCase())) continue;
      texts.add(e.template.toLowerCase());
      const grp = (pool.families.find(f => f.id === e.family) || {}).group || e.family;
      extra.push({ id: e.family + '__essence', side: e.side, category: e.category, group: grp, tags: [], text: [e.template], _special: 'essence', essence: e.id,
        lines: [new RegExp('^' + e.template.split('#').map(esc).join('([+-]?\\d+(?:\\.\\d+)?)') + '$', 'i')],
        tiers: [{ tier: null, name: e.name, ilvl: e.modLevel && e.modLevel[pool.itemClass] || null, ranges: [range] }] });
    }
    const all = pool.families.concat(extra); SPECIAL.set(pool, all); return all;
  }
  /**
   * The family behind a "{ Prefix Modifier "Infernal" (Tier: 2) }" header. A name alone is not enough (8.0.0): "Infernal" is both
   * "+# to Level of all Fire Spell Skills" and "Gain #% of Damage as Extra Fire Damage" on a staff, "Fecund" on a belt is Life and
   * flask charges. The mod must match the text; the name, the side and the Desecrated / Bloodforged state decide between equal texts.
   */
  function familyOf(pool, meta, lines) {
    const all = withSpecial(pool), named = f => f.tiers.some(t => t.name === meta.name), byText = all.filter(f => { const h = matchFamilyAt(f, lines, 0); return h && h.size === lines.length; });
    const kind = meta.desecrated ? 'desecrated' : meta.bloodforged ? 'bloodforged' : null;
    const score = f => (named(f) ? 4 : 0) + (kind && f._special === kind ? 2 : 0) + (!meta.kind || f.side === meta.kind ? 1 : 0);
    if (byText.length) return byText.reduce((a, b) => (score(b) > score(a) ? b : a));
    const byName = pool.families.filter(named); // a text the data does not know (another wording): the name still helps when it is the only one
    return byName.length === 1 || byName.every(f => f.group === (byName[0] || {}).group) ? byName[0] || null : null;
  }
  function segment(lines, pool, cap) {
    const results = [];
    const families = withSpecial(pool);
    const LIMIT = 400;
    function walk(i, used, acc, unknown) {
      if (results.length > LIMIT) return;
      if (i >= lines.length) { results.push({ mods: acc.slice(), unknown }); return; }
      let matched = false;
      for (const f of families) {
        if (used.has(f.group)) continue;
        const hit = matchFamilyAt(f, lines, i);
        if (!hit) continue;
        matched = true;
        used.add(f.group); acc.push({ kind: 'pool', hit, lines: lines.slice(i, i + hit.size) });
        walk(i + hit.size, used, acc, unknown);
        acc.pop(); used.delete(f.group);
      }
      if (!pool) {
        const g = Data.GENERIC.find(x => x.re.test(lines[i].normalized));
        if (g) {
          matched = true;
          acc.push({ kind: 'generic', generic: g, lines: [lines[i]] });
          walk(i + 1, used, acc, unknown);
          acc.pop();
        }
      }
      if (!matched) {
        acc.push({ kind: 'unknown', lines: [lines[i]] });
        walk(i + 1, used, acc, unknown + 1);
        acc.pop();
      }
    }
    walk(0, new Set(), [], 0);
    if (!results.length) return { best: [], alternatives: 0 };
    const sideCount = (r, s) => r.mods.filter(m => m.kind === 'pool' && m.hit.family.side === s).length;
    let valid = results;
    if (cap) {
      const fit = results.filter(r => sideCount(r, 'Prefix') <= cap.maxPrefixes && sideCount(r, 'Suffix') <= cap.maxSuffixes);
      if (fit.length) valid = fit;
    }
    const minUnknown = Math.min(...valid.map(r => r.unknown));
    valid = valid.filter(r => r.unknown === minUnknown);
    // Prefer interpretations whose values fit real tiers.
    const misfit = r => r.mods.filter(m => m.kind === 'pool' && !tierFor(m.hit.family, m.hit.values)).length;
    const minMisfit = Math.min(...valid.map(misfit));
    valid = valid.filter(r => misfit(r) === minMisfit);
    const signature = r => r.mods.map(m => (m.kind === 'pool' ? m.hit.family.id : m.kind) + ':' + m.lines.length).join('|');
    const distinct = new Map(valid.map(r => [signature(r), r]));
    return { best: valid[0].mods, alternatives: distinct.size - 1, alternativeCounts: [...new Set([...distinct.values()].map(r => r.mods.length))] };
  }

  function buildMod(seg, ctx, index) {
    const lines = seg.lines;
    const tags = new Set(lines.flatMap(l => l.tags));
    const mod = {
      index, lines: lines.map(l => l.text), text: lines.map(l => l.text).join(' / '),
      side: null, sideConfidence: 'unknown', family: null, category: null, group: null,
      tier: null, tierConfidence: 'unknown', affixName: null, modLevel: null, values: [], ranges: null, rollQuality: null,
      fractured: tags.has('fractured') || !!(seg.meta && seg.meta.fractured), desecrated: tags.has('desecrated') || !!(seg.meta && seg.meta.desecrated),
      crafted: tags.has('crafted') || !!(seg.meta && seg.meta.crafted), bloodforged: tags.has('bloodforged') || !!(seg.meta && seg.meta.bloodforged),
      unrevealed: false, implicit: false, source: seg.kind, issues: [], metaTags: seg.meta ? seg.meta.tags : [], sourceMetadata: seg.meta ? seg.meta.raw : null
    };
    if (lines.some(l => /unrevealed/i.test(l.text))) { mod.unrevealed = true; mod.desecrated = true; mod.source = 'unrevealed'; mod.issues = []; }
    const markerLine = lines.map(l => l.text).join(' ');
    if (/\bBloodmark\b/i.test(markerLine) || (seg.meta && seg.meta.states.includes('bloodmark'))) {
      Object.assign(mod, { marker: 'bloodmark', side: 'Suffix', sideConfidence: 'verified', source: 'marker', issues: [], family: null, category: null, group: null });
      return mod;
    }
    if (/\bForgemark\b/i.test(markerLine) || (seg.meta && seg.meta.states.includes('forgemark') && !seg.meta.states.includes('upgrading'))) {
      const grade = /perfect/i.test(markerLine) ? 'perfect' : /greater/i.test(markerLine) ? 'greater' : 'normal';
      const side = seg.meta && (seg.meta.kind === 'Prefix' || seg.meta.kind === 'Suffix') ? seg.meta.kind : (markerLine.match(/\b(Prefix|Suffix)\b/i) || [])[1] || null;
      Object.assign(mod, { marker: 'forgemark', grade, minModLevel: grade === 'perfect' ? 50 : grade === 'greater' ? 35 : 0, side: side ? side[0].toUpperCase() + side.slice(1).toLowerCase() : null, sideConfidence: side ? 'verified' : 'unknown', source: 'marker', issues: [], family: null, category: null, group: null });
      return mod;
    }
    if (lines.some(l => /Mark of the Abyssal Lord/i.test(l.text))) {
      mod.family = 'abyssal_mark'; mod.category = 'abyssal_mark'; mod.group = 'abyssal_mark'; mod.source = 'mark';
      const nm = seg.meta && seg.meta.name;
      mod.side = seg.meta && (seg.meta.kind === 'Prefix' || seg.meta.kind === 'Suffix') ? seg.meta.kind : nm === 'Abyssal' ? 'Prefix' : nm === 'of the Abyss' ? 'Suffix' : null;
      mod.sideConfidence = mod.side ? 'verified' : 'unknown'; mod.affixName = nm || null;
      return mod;
    }
    if (mod.unrevealed) {
      const hint = lines.map(l => l.text).join(' ').match(/\b(Prefix|Suffix)\b/i) || (seg.meta && seg.meta.kind ? [0, seg.meta.kind] : null);
      if (hint && /^(prefix|suffix)$/i.test(hint[1])) { mod.side = hint[1][0].toUpperCase() + hint[1].slice(1).toLowerCase(); mod.sideConfidence = 'verified'; }
      return mod;
    }
    let fam = null, tierRec = null;
    if (seg.kind === 'pool') {
      fam = seg.hit.family; mod.values = seg.hit.values; tierRec = tierFor(fam, mod.values);
      mod.sideConfidence = 'verified';
    } else if (seg.kind === 'meta') {
      const m = seg.meta;
      mod.side = m.kind === 'Prefix' || m.kind === 'Suffix' ? m.kind : null;
      mod.sideConfidence = mod.side ? 'verified' : 'unknown';
      mod.affixName = m.name;
      if (ctx.pool) {
        fam = familyOf(ctx.pool, m, lines);
        if (fam) {
          const hit = matchFamilyAt(fam, lines, 0);
          mod.values = hit ? hit.values : numbersOf(lines[0].normalized);
          tierRec = (m.name && fam.tiers.find(t => t.name === m.name)) || tierFor(fam, mod.values);
          if (fam.side !== mod.side && mod.side) mod.issues.push(_T('Сторона в metadata (') + mod.side + _T(') расходится с базой данных (') + fam.side + ').');
        }
      }
      if (!fam) {
        const g = Data.GENERIC.find(x => x.re.test(lines[0].normalized));
        if (g) { mod.family = g.family; mod.category = g.category; mod.group = g.family; }
        mod.values = numbersOf(lines[0] ? lines[0].normalized : '');
      }
      if (m.tier) { mod.tier = m.tier; mod.tierConfidence = 'verified'; }
    } else if (seg.kind === 'generic') {
      mod.side = seg.generic.side; mod.sideConfidence = 'detected'; mod.family = seg.generic.family; mod.category = seg.generic.category; mod.group = seg.generic.family;
      mod.values = numbersOf(lines[0].normalized);
    } else {
      mod.values = numbersOf(lines[0] ? lines[0].normalized : '');
      if (!mod.unrevealed) mod.issues.push(_T('Строка не распознана базой модификаторов.'));
      const sideHint = lines.map(l => l.text).join(' ').match(/\b(Prefix|Suffix)\b/i);
      if (sideHint) { mod.side = sideHint[1][0].toUpperCase() + sideHint[1].slice(1).toLowerCase(); mod.sideConfidence = 'detected'; }
    }
    if (fam) {
      if (fam._special === 'desecrated') { mod.desecrated = true; mod.specialPool = 'desecrated'; }
      if (fam._special === 'bloodforged') { mod.bloodforged = true; mod.specialPool = 'bloodforged'; }
      if (fam._special === 'essence') { mod.crafted = true; mod.specialPool = 'essence'; mod.essence = fam.essence; }
      mod.family = fam.id; mod.category = fam.category; mod.group = fam.group; mod.side = mod.side || fam.side;
      if (tierRec) {
        if (mod.tier && mod.tier !== tierRec.tier) mod.issues.push(_T('Tier в metadata (T') + mod.tier + _T(') не совпадает с базой (T') + tierRec.tier + ').');
        mod.tier = mod.tier || tierRec.tier; mod.tierConfidence = 'verified';
        mod.affixName = mod.affixName || tierRec.name; mod.modLevel = tierRec.ilvl; mod.ranges = tierRec.ranges;
        const r = tierRec.ranges[0], v = mod.values[0];
        mod.rollQuality = r && v !== undefined && r[1] > r[0] ? Math.max(0, Math.min(1, (v - r[0]) / (r[1] - r[0]))) : (r ? 1 : null);
        if (ctx.itemLevel && tierRec.ilvl > ctx.itemLevel) {
          mod.issues.push('T' + tierRec.tier + _T(' требует Item Level ') + tierRec.ilvl + _T(', а у предмета ') + ctx.itemLevel + '.');
          mod.ilvlConflict = true;
        }
      } else if (mod.values.length) {
        mod.issues.push(_T('Значение вне известных диапазонов тиров этого пула.'));
      }
    }
    // Roll ranges printed by the game ("+32(31-35)%"): kept for every mod; used when the tier is not in the pool
    // (crafted, essence-only, special pools) so a range shown in the clipboard is never lost.
    const textRanges = [];
    for (const l of lines) for (const mm of String(l.text || '').matchAll(/(-?\d+(?:\.\d+)?)\((-?\d+(?:\.\d+)?)-(-?\d+(?:\.\d+)?)\)/g)) textRanges.push([Number(mm[2]), Number(mm[3])]);
    if (textRanges.length) {
      mod.textRanges = textRanges;
      if (!mod.ranges) {
        mod.ranges = textRanges; mod.rangeSource = 'clipboard';
        const r = textRanges[0], v = mod.values[0];
        mod.rollQuality = r && v !== undefined && r[1] > r[0] ? Math.max(0, Math.min(1, (v - r[0]) / (r[1] - r[0]))) : 1;
      }
    }
    if (lines.some(l => l.upgrade) || (seg.meta && seg.meta.upgrade)) mod.marker = 'upgrade';
    return mod;
  }

  function parse(raw) {
    const input = String(raw || '').replace(/\r/g, '');
    const rawLines = input.split('\n').map(s => s.trim());
    const nonEmpty = rawLines.filter(Boolean);
    const warnings = [], errors = [];
    const field = re => { const l = nonEmpty.find(x => re.test(x)); return l ? l.split(':').slice(1).join(':').trim() : null; };

    const itemClassRaw = field(/^Item Class\s*:/i);
    const rarityRaw = field(/^Rarity\s*:/i);
    const rarity = rarityRaw ? rarityRaw[0].toUpperCase() + rarityRaw.slice(1).toLowerCase() : null;
    const itemClass = Data.normalizeClass(itemClassRaw);
    const ilvlLine = nonEmpty.find(x => /^Item Level\s*:/i.test(x));
    const itemLevel = ilvlLine ? Number((ilvlLine.match(/\d+/) || [])[0]) || null : null;
    const quality = (() => { const q = nonEmpty.find(x => /^Quality/i.test(x)); return q ? Number((q.match(/[+-]?\d+/) || [])[0]) : null; })();
    // Catalyst quality names its modifier type: "Quality (Life Modifiers): +20%"
    const qualityType = (() => { const q = nonEmpty.find(x => /^Quality \(([^)]+)\)/i.test(x)); return q ? q.match(/^Quality \(([^)]+)\)/i)[1].trim() : null; })();

    // Identity block: lines right after "Rarity:" until a separator or property.
    const rIdx = rawLines.findIndex(x => /^Rarity\s*:/i.test(x));
    const identity = [];
    if (rIdx >= 0) for (let i = rIdx + 1; i < rawLines.length; i++) {
      const x = rawLines[i];
      if (!x) { if (identity.length) break; else continue; }
      if (SEP.test(x) || PROPERTY.test(x) || META.test(x)) break;
      identity.push(x);
    }

    // Classify lines after the identity block.
    const startIdx = (() => {
      if (rIdx < 0) return 0;
      let i = rIdx + 1, seen = 0;
      for (; i < rawLines.length && seen < identity.length; i++) if (rawLines[i]) seen++;
      return i;
    })();
    const ilvlIdx = rawLines.findIndex(x => /^Item Level\s*:/i.test(x));
    const modStart = ilvlIdx >= 0 ? ilvlIdx + 1 : startIdx;
    const properties = [], implicits = [], runeMods = [], enchants = [], statusLines = [], metaSegs = [];
    const explicitLines = [];
    const unparsed = [];
    let currentMeta = null;
    for (let i = startIdx; i < rawLines.length; i++) {
      const x = rawLines[i];
      if (!x) continue;
      if (SEP.test(x)) { currentMeta = null; continue; }
      if (STATUS.test(x)) { statusLines.push(x); currentMeta = null; continue; }
      // a Bloodforged Suffix can be "Grants Skill: Level 18 Heart of Ice": under its own Prefix / Suffix header it is a modifier, not a property of the base
      const skillMod = currentMeta && !currentMeta.bucket && !currentMeta.lines.length && /^Grants Skill\s*:/i.test(x);
      if (PROPERTY.test(x) && !skillMod) { if (!/^(Item Class|Rarity)\s*:/i.test(x)) properties.push(x); continue; }
      if (i < modStart) { properties.push(x); continue; }
      const meta = x.match(META);
      if (meta && /modifier/i.test(meta[1])) {
        const m = parseMeta(meta[1]);
        currentMeta = { meta: m, lines: [], pos: i };
        if (m.kind === 'Prefix' || m.kind === 'Suffix' || (m.kind === null && (m.fractured || m.desecrated))) metaSegs.push(currentMeta);
        else if (m.kind === 'Implicit') { currentMeta.bucket = implicits; }
        else if (m.kind === 'Rune') { currentMeta.bucket = runeMods; }
        else if (m.kind === 'Enchant') { currentMeta.bucket = enchants; }
        else { currentMeta.bucket = properties; unparsed.push(x); }
        continue;
      }
      const cl = cleanLine(x); cl.pos = i;
      if (/Upgrading Forgemark/i.test(cl.text)) {
        // An Upgrading Forgemark marks an EXISTING modifier; it is not a modifier of its own.
        if (currentMeta && !currentMeta.bucket) currentMeta.upgrade = true;
        else if (explicitLines.length) explicitLines[explicitLines.length - 1].upgrade = true;
        else if (metaSegs.length) metaSegs[metaSegs.length - 1].upgrade = true;
        continue;
      }
      if (currentMeta && !currentMeta.bucket) {
        // Close the metadata block when a new, separate modifier obviously starts.
        const m = currentMeta.meta;
        const famLines = m.name ? lineCountByName(m.name) : null;
        const startsNew = currentMeta.lines.length > 0 && (/unrevealed|forgemark|bloodmark/i.test(cl.text) || (cl.tags.includes('desecrated') && !m.desecrated) || (famLines && currentMeta.lines.length >= famLines)); // 8.0.0: a header keeps its own first line, so a mark or an unrevealed mod keeps its side
        if (startsNew) currentMeta = null;
      }
      if (currentMeta) {
        if (currentMeta.bucket) currentMeta.bucket.push(cl.text);
        else currentMeta.lines.push(cl);
        continue;
      }
      if (cl.tags.includes('implicit')) { implicits.push(cl.text); continue; }
      if (cl.tags.includes('rune')) { runeMods.push(cl.text); continue; }
      if (cl.tags.includes('enchant') || cl.tags.includes('enchanted')) { enchants.push(cl.text); continue; }
      if (/^(Iron|Glacial|Desert|Storm|Body|Mind|Rebirth|Inspiration|Stone|Vision) Rune$|Soul Core$/i.test(x)) { runeMods.push(x); continue; }
      explicitLines.push(cl);
    }
    const format = metaSegs.length ? 'advanced' : 'plain';
    const flags = {
      corrupted: statusLines.some(x => /^Corrupted$/i.test(x)), mirrored: statusLines.some(x => /^Mirrored$/i.test(x)),
      sanctified: statusLines.some(x => /^Sanctified$/i.test(x)), unidentified: statusLines.some(x => /^Unidentified$/i.test(x))
    };

    // ---- Base type
    let name = null, baseType = null, baseConfidence = 'unknown';
    if (rarity === 'Normal') { baseType = (identity[0] || '').replace(/^Superior\s+/i, '') || null; name = baseType; }
    else if (rarity === 'Rare' || rarity === 'Unique') { name = identity[0] || null; baseType = identity[1] || null; }
    else if (rarity === 'Magic') { name = identity.join(' ') || null; baseType = identity.length > 1 ? identity[identity.length - 1] : null; }
    let baseRecord = Data.findBase(baseType) || (rarity === 'Magic' ? Data.findBase(name) : null);
    if (baseRecord) { baseType = baseRecord.name; baseConfidence = 'verified'; }
    else if (rarity === 'Magic' && name && !baseType) {
      let candidate = name;
      const metaNames = metaSegs.map(s => s.meta.name).filter(Boolean);
      for (const n of metaNames.concat([...Data.allAffixNames()])) {
        if (n.startsWith('of ') && candidate.endsWith(' ' + n)) candidate = candidate.slice(0, -n.length - 1);
        else if (!n.startsWith('of ') && candidate.startsWith(n + ' ')) candidate = candidate.slice(n.length + 1);
      }
      if (candidate === name) candidate = name.replace(/^\S+'s\s+/, '').replace(/\s+of\s+.+$/, '');
      baseType = candidate.trim() || null; baseConfidence = baseType ? 'detected' : 'unknown';
    } else if (baseType) baseConfidence = 'detected';
    if (baseRecord && itemClass && baseRecord.item_class !== itemClass) {
      warnings.push(_T('Класс предмета (') + itemClass + _T(') не совпадает с базой ') + baseRecord.name + ' (' + baseRecord.item_class + ').');
    }
    const pool = baseRecord ? Data.pool(baseRecord.pool) : null;
    const cap = rarity ? Data.capacityFor(itemClass, rarity) : null;

    // ---- Explicit modifiers: one object per logical modifier.
    const ctx = { pool, itemLevel };
    let segs = [];
    let ambiguity = null;
    for (const s of metaSegs) segs.push({ kind: 'meta', meta: Object.assign({}, s.meta, { upgrade: !!s.upgrade || s.meta.states.includes('upgrading') }), lines: s.lines, pos: s.pos });
    if (explicitLines.length) {
      const seg = segment(explicitLines, pool, cap);
      if (seg.alternatives > 0) ambiguity = { interpretations: seg.alternatives + 1, counts: seg.alternativeCounts };
      segs = segs.concat(seg.best.map(x => Object.assign({}, x, { pos: x.lines[0].pos })));
    }
    segs.sort((a, b) => (a.pos ?? 0) - (b.pos ?? 0)); // keep the order of the pasted text
    const mods = segs.filter(s => s.lines && s.lines.length).map((s, i) => buildMod(s, ctx, i));

    const item = {
      raw: input, format, itemClass, itemClassRaw, rarity, name, baseType, baseConfidence, base: baseRecord, pool,
      itemLevel, quality, qualityType, properties, implicits, runeMods, enchants, flags, ambiguity,
      sockets: (properties.find(p => /^Sockets?\s*:/i.test(p)) || '').split(':').slice(1).join(':').trim() || null,
      mods, parseWarnings: warnings, parseErrors: errors, hasItemLevelLine: !!ilvlLine, metaCount: metaSegs.length, unparsedLines: unparsed,
      parsedAt: new Date().toISOString(), dataVersion: Data.GAME_VERSION
    };
    if (!itemClassRaw) errors.push(_T('Нет строки «Item Class». Скопируйте предмет в игре через Ctrl+C (лучше Ctrl+Alt+C).'));
    if (!rarity) errors.push(_T('Нет строки «Rarity».'));
    if (rarity && !['Normal', 'Magic', 'Rare', 'Unique'].includes(rarity)) errors.push(_T('Редкость «') + rarity + _T('» не поддерживается.'));
    if (!itemLevel) warnings.push(_T('Item Level не найден: проверка тиров по уровню невозможна.'));
    if (unparsed.length) warnings.push(_T('Не распознаны заголовки: ') + unparsed.join(' · ') + _T(' — эти строки не учтены.'));
    if (ambiguity) warnings.push(_T('Строки можно разделить на моды несколькими способами (') + ambiguity.interpretations + _T('). Скопируйте предмет через Ctrl+Alt+C, чтобы игра указала Prefix/Suffix.'));
    return finalize(item);
  }

  // Recomputes every derived field from item.mods. Used by the parser AND the emulator,
  // so a pasted item and a virtually crafted item always share one model.
  function finalize(item) {
    const mods = item.mods;
    mods.forEach((m, i) => { m.index = i; m.groupConflict = false; m.issues = (m.issues || []).filter(t => !(globalThis.PCL.I18N ? globalThis.PCL.I18N.re('Конфликт группы: на предмете уже есть мод группы ') : /^Конфликт группы/).test(t)); });
    const groups = new Map();
    for (const m of mods) if (m.group && m.family !== 'abyssal_mark') {
      if (groups.has(m.group)) { m.issues.push(_T('Конфликт группы: на предмете уже есть мод группы ') + m.group + '.'); m.groupConflict = true; groups.get(m.group).groupConflict = true; }
      else groups.set(m.group, m);
    }
    const cap = item.rarity ? Data.capacityFor(item.itemClass, item.rarity) : null;
    let prefixes = mods.filter(m => m.side === 'Prefix').length;
    let suffixes = mods.filter(m => m.side === 'Suffix').length;
    // 8.0.0: with one side full a mod of unknown side (a mark or an unrevealed mod from a plain Ctrl+C) can only sit on the other one
    { const lost = mods.filter(m => !m.side), n = lost.length;
      const to = !cap || !n ? null : prefixes === cap.maxPrefixes && suffixes + n <= cap.maxSuffixes ? 'Suffix' : suffixes === cap.maxSuffixes && prefixes + n <= cap.maxPrefixes ? 'Prefix' : null;
      if (to) { for (const m of lost) { m.side = to; m.sideConfidence = 'derived'; } if (to === 'Prefix') prefixes += n; else suffixes += n; } }
    const unknownSide = mods.filter(m => !m.side).length;
    let countConfidence = 'verified';
    if (!item.hasItemLevelLine && !item.metaCount && item.format !== 'emulated') countConfidence = 'uncertain';
    if (mods.some(m => m.source === 'generic')) countConfidence = countConfidence === 'verified' ? 'detected' : countConfidence;
    if (mods.some(m => m.source === 'unknown' && !m.unrevealed && !m.marker)) countConfidence = 'uncertain';
    if (item.ambiguity) countConfidence = 'ambiguous';
    if (item.flags.unidentified) countConfidence = 'unknown';
    const errors = item.parseErrors.slice(), warnings = item.parseWarnings.slice();
    if (cap && mods.length > cap.max) errors.push(item.rarity + _T(' не может иметь ') + mods.length + _T(' явных мода (лимит ') + cap.max + _T('). Проверьте вставку.'));
    if (cap && prefixes > cap.maxPrefixes) errors.push('Prefix ' + prefixes + '/' + cap.maxPrefixes + _T(' — больше лимита.'));
    if (cap && suffixes > cap.maxSuffixes) errors.push('Suffix ' + suffixes + '/' + cap.maxSuffixes + _T(' — больше лимита.'));
    if (mods.some(m => m.ilvlConflict)) errors.push(_T('Есть мод, который не может появиться на этом Item Level. Проверьте Item Level или текст.'));
    if (mods.some(m => m.groupConflict)) errors.push(_T('Два мода одной группы — так не бывает. Проверьте вставку.'));
    if (item.rarity === 'Normal' && mods.length) errors.push(_T('Normal-предмет не может иметь явных модов.'));
    const desecratedMods = mods.filter(m => m.desecrated);
    for (const m of mods) {
      m.locked = !!m.fractured;
      m.id = [m.side || '?', m.group || m.family || m.text, m.crafted ? 'crafted' : '', m.fractured ? 'fractured' : '', m.desecrated ? 'desecrated' : '', m.bloodforged ? 'bloodforged' : '', m.marker || ''].join('|');
      m.record = { modifier_id: m.id, modifier_name: m.affixName, prefix_or_suffix: m.side, modifier_tier: m.tier, numeric_value: m.values[0] === undefined ? null : m.values[0],
        numeric_min: m.ranges && m.ranges[0] ? m.ranges[0][0] : null, numeric_max: m.ranges && m.ranges[0] ? m.ranges[0][1] : null, modifier_tags: m.metaTags || [], is_crafted: !!m.crafted, is_fractured: !!m.fractured,
        is_desecrated: !!m.desecrated, is_bloodforged: !!m.bloodforged, is_implicit: false, is_locked: !!m.fractured, marker: m.marker || null, source_metadata: m.sourceMetadata || null };
    }
    item.forge = { forgemarks: mods.filter(m => m.marker === 'forgemark').map(m => m.index), upgrades: mods.filter(m => m.marker === 'upgrade').map(m => m.index),
      bloodmarks: mods.filter(m => m.marker === 'bloodmark').map(m => m.index), reforged: !!item.reforged };
    item.forge.pending = item.forge.forgemarks.length + item.forge.upgrades.length + item.forge.bloodmarks.length;
    item.stateCounts = { crafted: mods.filter(m => m.crafted).length, fractured: mods.filter(m => m.fractured).length, desecrated: mods.filter(m => m.desecrated).length,
      bloodforged: mods.filter(m => m.bloodforged).length, markers: mods.filter(m => m.marker).length };
    item.explicitMods = mods;
    item.desecration = {
      present: desecratedMods.length > 0, unrevealed: desecratedMods.filter(m => m.unrevealed).map(m => m.index), revealed: desecratedMods.filter(m => !m.unrevealed).map(m => m.index),
      mark: mods.filter(m => m.family === 'abyssal_mark').map(m => m.index)
    };
    item.counts = {
      explicit: mods.length, prefixes, suffixes, unknownSide,
      maxPrefixes: cap ? cap.maxPrefixes : null, maxSuffixes: cap ? cap.maxSuffixes : null, max: cap ? cap.max : null,
      capacityVerified: cap ? cap.verified : false, confidence: countConfidence
    };
    item.fieldConfidence = {
      itemClass: item.itemClassRaw ? 'verified' : 'unknown', rarity: item.rarity ? 'verified' : 'unknown', itemLevel: item.itemLevel ? 'verified' : 'unknown',
      baseType: item.baseConfidence, sides: unknownSide ? (prefixes + suffixes ? 'partial' : 'unknown') : (mods.every(m => m.sideConfidence === 'verified') ? 'verified' : 'detected'),
      tiers: mods.length && mods.every(m => m.tierConfidence === 'verified' || m.unrevealed || m.family === 'abyssal_mark') ? 'verified' : mods.some(m => m.tier) ? 'partial' : 'unknown'
    };
    // 7.6.0: Astrid's Creativity in a socket ("Can have 1 additional Crafted Modifier"): without it the plan asked for the rune again
    if ((item.runeMods || []).some(x => /additional Crafted Modifier/i.test(x))) item.astrid = true;
    item.errors = errors; item.warnings = warnings;
    item.fingerprint = fingerprint(item);
    return item;
  }

  // Stable digest of the normalized item (not of the raw text).
  function fingerprint(item) {
    const parts = [item.baseType, item.itemLevel, item.rarity, item.itemClass, item.quality, item.sockets,
      Object.entries(item.flags).filter(([, v]) => v).map(([k]) => k).join(','),
      item.implicits.join('|'), item.runeMods.join('|'), item.enchants.join('|'),
      item.mods.map(m => [m.side, m.family || m.text, m.tier, m.values.join(','), m.fractured ? 'F' : '', m.desecrated ? 'D' : '', m.unrevealed ? 'U' : '', m.crafted ? 'C' : '', m.bloodforged ? 'B' : '', m.marker || ''].join(':')).sort().join('|')];
    const str = parts.join('§');
    let h1 = 0x811c9dc5, h2 = 0x01000193;
    for (let i = 0; i < str.length; i++) { const c = str.charCodeAt(i); h1 = Math.imul(h1 ^ c, 16777619); h2 = Math.imul(h2 + c, 2246822519) ^ (h2 >>> 13); }
    return ((h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0'));
  }

  const Parser = { parse, finalize, fingerprint, cleanLine, buildMod, tierFor, _segment: segment };
  PCL.Parser = Parser;
  if (typeof module !== 'undefined' && module.exports) module.exports = Parser;
})(typeof globalThis !== 'undefined' ? globalThis : this);
