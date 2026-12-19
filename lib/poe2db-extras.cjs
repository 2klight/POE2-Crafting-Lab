'use strict';
// Offline parser for public PoE2DB pages the user saved with tools/fetch-poe2-extras.ps1.
// Reads only the saved HTML. Extracts Essence outcomes (class group -> modifier text) and the
// Forgemark list. No network, no hidden endpoints. Output is versioned with the page hashes.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const ent = s => s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'").replace(/&nbsp;/g, ' ');
const strip = h => ent(h.replace(/<span class="ndash">[^<]*<\/span>/g, '-').replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim();

// PoE2DB / in-game class-group words -> app item classes. Interpretation of standard PoE2 terms (confidence: derived).
const ONE_H_MELEE = ['One Hand Maces', 'One Hand Swords', 'One Hand Axes', 'Daggers', 'Claws', 'Spears', 'Flails'];
const TWO_H_MELEE = ['Two Hand Maces', 'Two Hand Swords', 'Two Hand Axes', 'Quarterstaves'];
const RANGED = ['Bows', 'Crossbows'];
const SHIELDS = ['Shields', 'Tower Shields', 'Targes', 'Crest Shields', 'Bucklers'];
const ARMOUR = ['Body Armours', 'Helmets', 'Gloves', 'Boots'].concat(SHIELDS);
const JEWELLERY = ['Amulets', 'Rings'];
const CASTER = ['Wands', 'Staves', 'Foci'];
const GROUPS = {
  'armour': ARMOUR, 'belt': ['Belts'], 'jewellery': JEWELLERY, 'amulet': ['Amulets'], 'ring': ['Rings'],
  'boots': ['Boots'], 'gloves': ['Gloves'], 'helmet': ['Helmets'], 'body armour': ['Body Armours'], 'shield': SHIELDS, 'buckler': ['Bucklers'],
  'one handed melee weapon': ONE_H_MELEE, 'two handed melee weapon': TWO_H_MELEE, 'melee weapon': ONE_H_MELEE.concat(TWO_H_MELEE),
  'bow': ['Bows'], 'crossbow': ['Crossbows'], 'trap': ['Traps'], 'ranged weapon': RANGED, 'martial weapon': ONE_H_MELEE.concat(TWO_H_MELEE, RANGED, ['Traps']),
  'mace': ['One Hand Maces', 'Two Hand Maces'], 'quarterstaff': ['Quarterstaves'], 'spear': ['Spears'], 'caster weapon': CASTER, 'wand': ['Wands'], 'staff': ['Staves'], 'focus': ['Foci'], 'quiver': ['Quivers'], 'sceptre': ['Sceptres'], 'talisman': ['Talismans'],
  'weapon': ONE_H_MELEE.concat(TWO_H_MELEE, RANGED, CASTER, ['Traps', 'Sceptres', 'Talismans']),
  'equipment': ARMOUR.concat(JEWELLERY, ONE_H_MELEE, TWO_H_MELEE, RANGED, CASTER, ['Traps', 'Quivers', 'Sceptres', 'Talismans'])
};
function splitGroups(label) {
  const parts = label.replace(/\band\b/gi, ',').replace(/\bor\b/gi, ',').split(',').map(x => x.trim().toLowerCase()).filter(Boolean);
  const classes = new Set(); const unknown = [];
  for (const p of parts) { const g = GROUPS[p] || GROUPS[p.replace(/s$/, '')]; if (g) g.forEach(c => classes.add(c)); else unknown.push(p); }
  return { parts, classes: [...classes], unknown };
}
const sha = b => crypto.createHash('sha256').update(b).digest('hex');

function parseEssences(html) {
  const start = html.indexOf('id="Essence" class="tab-pane'); const end = html.indexOf('class="tab-pane', start + 40);
  const sec = html.slice(start, end > 0 ? end : undefined);
  const cols = sec.split('<div class="col">').slice(1);
  const out = [];
  for (const c of cols) {
    const nm = c.match(/<a class="item_currency[^"]*"[^>]*href="([^"]+)"><img[^>]*src="https:\/\/cdn\.poe2db\.tw\/image\/([^"]+)"[^>]*height="16" \/>([^<]+)<\/a>/);
    if (!nm) continue;
    const lines = [...c.matchAll(/<div class="explicitMod">([\s\S]*?)<\/div>/g)].map(m => strip(m[1]));
    const desc = []; const outcomes = [];
    for (const l of lines) {
      const m = l.match(/^([A-Za-z ,]+?)\s*:\s*(.+)$/);
      if (m && !/^(Upgrades|Removes|Can be|Adds a|Augments|Corrupts?|Replaces)/.test(l)) {
        const g = splitGroups(m[1]); outcomes.push({ label: m[1].trim(), classes: g.classes, unknownGroups: g.unknown, text: m[2].trim() });
      } else desc.push(l);
    }
    out.push({ name: ent(nm[3]).trim(), page: 'https://poe2db.tw/us/' + nm[1], icon: nm[2], description: desc.join(' '), outcomes });
  }
  return out;
}
function parseForgemarks(html) {
  const t = strip(html.replace(/<\/(div|tr|li)>/g, '\n'));
  return { summaryAvailable: /Forgemarks are unfinished modifiers/.test(t) };
}

/** "Minimum Modifier Level : 35" per currency on the public PoE2DB Currency page → { name: level }. */
function parseCurrencyLevels(html) {
  const txt = String(html).replace(/<[^>]+>/g, ' ').replace(/&#0?39;|&apos;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ');
  const out = {};
  const re = /((?:Greater|Perfect|Lesser) (?:Orb of [A-Za-z]+|[A-Z][A-Za-z']* Orb)) Stack Size: [\d ]+\/ \d+ Minimum Modifier Level : (\d+)/g;
  let m; while ((m = re.exec(txt))) out[m[1].trim()] = Number(m[2]);
  return out;
}
function loadExtras(importDir) {
  const pdir = path.join(importDir, 'poe2db', 'pages');
  if (!fs.existsSync(pdir)) return null;
  const pages = {}; const files = fs.readdirSync(pdir).filter(f => f.endsWith('.html')).sort();
  for (const f of files) { const b = fs.readFileSync(path.join(pdir, f)); pages[f.replace(/\.html$/, '')] = { sha256: sha(b), size: b.length, html: b.toString('utf8') }; }
  let manifest = null; try { manifest = JSON.parse(fs.readFileSync(path.join(importDir, 'extras-manifest.json'), 'utf8').replace(/^\uFEFF/, '')); } catch (e) {}
  const essences = pages.Essence ? parseEssences(pages.Essence.html) : [];
  const warnings = [];
  for (const e of essences) for (const o of e.outcomes) if (o.unknownGroups.length) warnings.push(e.name + ': неизвестная группа классов «' + o.unknownGroups.join(', ') + '»');
  return {
    source: 'PoE2DB (public pages, saved locally)', downloadedAt: manifest && manifest.downloaded_at || null,
    pages: Object.fromEntries(Object.entries(pages).map(([k, v]) => [k, { sha256: v.sha256, size: v.size, url: 'https://poe2db.tw/us/' + k }])),
    essences, forgemarks: pages.Forgemarks ? parseForgemarks(pages.Forgemarks.html) : null, currencyLevels: pages.Currency ? parseCurrencyLevels(pages.Currency.html) : null, warnings
  };
}
function loadAssets(importDir, wanted) {
  const adir = path.join(importDir, 'assets'); const out = {}; const missing = [];
  for (const p of wanted) {
    const f = path.join(adir, p);
    if (fs.existsSync(f)) { const b = fs.readFileSync(f); if (b.slice(0, 4).toString() === 'RIFF' && b.slice(8, 12).toString() === 'WEBP') out[p] = 'data:image/webp;base64,' + b.toString('base64'); else missing.push(p + ' (не WebP)'); }
    else missing.push(p);
  }
  return { icons: out, missing };
}
/** Resolve each Essence outcome to the game modifier it adds (side, group, stat ids) using the client export.
 *  Match order: same text template and identical value ranges (exact), preferring Essence-specific mod ids;
 *  otherwise same template only (side/group taken from the template match, ranges from PoE2DB). */
function resolveEssences(essences, mods, parseText, categoryOf, inPool) {
  const AFF = { prefix: 'Prefix', suffix: 'Suffix' };
  const byTpl = new Map();
  for (const [id, m] of Object.entries(mods)) {
    if (!AFF[m.generation_type] || m.domain !== 'item' || !m.text) continue;
    const lines = parseText(m.text); const t = lines.map(l => l.template).join(' / ');
    if (!byTpl.has(t)) byTpl.set(t, []); byTpl.get(t).push({ id, m, ranges: lines.flatMap(l => l.ranges) });
  }
  const same = (a, b) => a.length === b.length && a.every((r, i) => r[0] === b[i][0] && r[1] === b[i][1]);
  const stats = { essences: essences.length, outcomes: 0, exact: 0, template: 0, unmatched: 0, essenceOnly: 0 };
  const out = essences.map(e => {
    const effect = /^Upgrades a Magic item to a Rare item/.test(e.description) ? 'upgrade' : /Removes a random modifier and augments a Rare item/.test(e.description) ? 'replace' : 'special';
    const tier = /Alloy$/.test(e.name) ? 'alloy' : /^Lesser /.test(e.name) ? 'lesser' : /^Greater /.test(e.name) ? 'greater' : /^Perfect /.test(e.name) ? 'perfect' : /Essence of (Hysteria|Delirium|Horror|Insanity)$/.test(e.name) ? 'corrupted' : /Essence of the (Abyss|Breach)$/.test(e.name) ? 'special' : effect === 'special' ? 'special' : 'normal';
    return { name: e.name, page: e.page, icon: e.icon, tier, effect, fractured: /Fractured/.test(e.description), description: e.description, outcomes: e.outcomes.map(o => {
      stats.outcomes++;
      const lines = parseText(o.text); const tpl = lines.map(l => l.template).join(' / '); const ranges = lines.flatMap(l => l.ranges);
      const cands = byTpl.get(tpl) || [];
      const rank = c => (same(c.ranges, ranges) ? 2 : 0) + (/^Essence/.test(c.id) ? 1 : 0);
      const best = cands.slice().sort((a, b) => rank(b) - rank(a))[0];
      const match = best ? (same(best.ranges, ranges) ? 'exact' : 'template') : 'none';
      stats[match === 'none' ? 'unmatched' : match]++;
      const essenceOnly = best ? !inPool.has(best.id) : null; if (essenceOnly) stats.essenceOnly++;
      return { label: o.label, classes: o.classes, unknownGroups: o.unknownGroups, text: o.text, template: tpl, ranges, match,
        side: best ? AFF[best.m.generation_type] : null, group: best ? (best.m.groups && best.m.groups[0]) || null : null, modId: best ? best.id : null,
        modLevel: best ? best.m.required_level : null, category: best ? categoryOf((best.m.stats || []).map(x => x.id)) : null, essenceOnly };
    }) };
  });
  return { essences: out, stats };
}
module.exports = { parseCurrencyLevels, resolveEssences, parseEssences, splitGroups, loadExtras, loadAssets, GROUPS };
