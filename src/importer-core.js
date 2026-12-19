/*
 * PoE2 Crafting Lab — importer core (pure functions, no file system, no network).
 * Shared by the offline Node importer (lib/importer.cjs) and the in-app Auto Database Update (src/dbupdate.js),
 * so both build identical snapshots from the same RePoE export.
 *
 * Eligibility ≠ weight: datamined spawn_weights only decide whether a modifier can appear on a base; they are never
 * used as roll probabilities.
 */
(function (root) {
'use strict';
const REQUIRED_FILES = ['index.json', 'base_items.json', 'mods.json', 'item_classes.json'];
const OPTIONAL_FILES = ['mods_by_base.json', 'augments.json', 'tags.json', 'tag_details.json', 'stats_by_file.json', 'cost_types.json']; // cross-checks only
const AFFIX = { prefix: 'Prefix', suffix: 'Suffix' };
const IMPORTER_VERSION = '1.3.0'; // 1.3.0: socketable effects from augments.json; // 1.2.0: modifier tags per family; // 1.1.0: Armour stat ids (physical_damage_reduction_rating) classified as defence, not damage

// ---------------------------------------------------------------- helpers
/** SHA-1 (hex), synchronous and identical in Node and in the browser (pool ids must not depend on the runtime). */
function sha1hex(str) {
  const utf8 = unescape(encodeURIComponent(str));
  const n = utf8.length, words = [];
  for (let i = 0; i < n; i++) words[i >> 2] |= utf8.charCodeAt(i) << (24 - (i % 4) * 8);
  words[n >> 2] |= 0x80 << (24 - (n % 4) * 8);
  words[(((n + 8) >> 6) << 4) + 15] = n * 8;
  let h0 = 0x67452301, h1 = 0xEFCDAB89, h2 = 0x98BADCFE, h3 = 0x10325476, h4 = 0xC3D2E1F0;
  const w = new Array(80);
  for (let i = 0; i < words.length; i += 16) {
    let a = h0, b = h1, c = h2, d = h3, e = h4;
    for (let t = 0; t < 80; t++) {
      if (t < 16) w[t] = words[i + t] | 0; else { const x = w[t - 3] ^ w[t - 8] ^ w[t - 14] ^ w[t - 16]; w[t] = (x << 1) | (x >>> 31); }
      const f = t < 20 ? (b & c) | (~b & d) : t < 40 ? b ^ c ^ d : t < 60 ? (b & c) | (b & d) | (c & d) : b ^ c ^ d;
      const k = t < 20 ? 0x5A827999 : t < 40 ? 0x6ED9EBA1 : t < 60 ? 0x8F1BBCDC : 0xCA62C1D6;
      const tmp = (((a << 5) | (a >>> 27)) + f + e + k + w[t]) | 0;
      e = d; d = c; c = (b << 30) | (b >>> 2); b = a; a = tmp;
    }
    h0 = (h0 + a) | 0; h1 = (h1 + b) | 0; h2 = (h2 + c) | 0; h3 = (h3 + d) | 0; h4 = (h4 + e) | 0;
  }
  return [h0, h1, h2, h3, h4].map(v => (v >>> 0).toString(16).padStart(8, '0')).join('');
}
const slug = s => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
const hash = s => sha1hex(s).slice(0, 8);
const isObj = v => v && typeof v === 'object' && !Array.isArray(v);

// ---------------------------------------------------------------- 2. schema validation
function validateSchemas(raw, problems) {
  const bad = (file, msg) => problems.fatal.push(file + ': ' + msg);
  if (!isObj(raw.base_items)) bad('base_items.json', 'ожидается объект { id: base }');
  else {
    let n = 0;
    for (const [id, b] of Object.entries(raw.base_items)) {
      if (!isObj(b) || typeof b.name !== 'string' || typeof b.item_class !== 'string' || !Array.isArray(b.tags)) { if (n++ < 5) bad('base_items.json', 'запись ' + id + ' без name/item_class/tags'); }
    }
    if (n > 5) bad('base_items.json', '…и ещё ' + (n - 5) + ' некорректных записей');
  }
  if (!isObj(raw.mods)) bad('mods.json', 'ожидается объект { id: mod }');
  else {
    let n = 0;
    for (const [id, m] of Object.entries(raw.mods)) {
      if (!isObj(m) || typeof m.generation_type !== 'string' || typeof m.domain !== 'string' || !Array.isArray(m.spawn_weights) || !Array.isArray(m.stats) || typeof m.required_level !== 'number') { if (n++ < 5) bad('mods.json', 'запись ' + id + ' без generation_type/domain/spawn_weights/stats/required_level'); }
    }
    if (n > 5) bad('mods.json', '…и ещё ' + (n - 5) + ' некорректных записей');
  }
  if (!isObj(raw.item_classes)) bad('item_classes.json', 'ожидается объект { id: class }');
  if (raw.index === undefined) bad('index.json', 'не прочитан');
}

// ---------------------------------------------------------------- 3. stat translations → text templates
const HANDLERS = {
  negate: v => -v, per_minute_to_per_second: v => v / 60, divide_by_one_hundred: v => v / 100, divide_by_ten_0dp: v => Math.round(v / 10),
  divide_by_one_hundred_2dp: v => Math.round(v) / 100, milliseconds_to_seconds: v => v / 1000, milliseconds_to_seconds_2dp: v => Math.round(v / 10) / 100,
  deciseconds_to_seconds: v => v / 10, divide_by_two_0dp: v => Math.round(v / 2), divide_by_three: v => v / 3, divide_by_five: v => v / 5, times_twenty: v => v * 20,
  '60%_of_value': v => v * 0.6, per_minute_to_per_second_0dp: v => Math.round(v / 60), per_minute_to_per_second_1dp: v => Math.round(v / 6) / 10, per_minute_to_per_second_2dp: v => Math.round(v / 0.6) / 100
};
function buildTranslator(files, problems, read) {
  const entries = [];
  const base = f => String(f && f.name ? f.name : f).split(/[\\/]/).pop();
  for (const f of files) {
    let data; try { data = f && typeof f === 'object' && 'data' in f ? f.data : read(f); } catch (e) { problems.warnings.push('перевод ' + base(f) + ': некорректный JSON'); continue; }
    const list = Array.isArray(data) ? data : Array.isArray(data.translations) ? data.translations : null;
    if (!list) { problems.warnings.push('перевод ' + base(f) + ': неизвестная схема — пропущен'); continue; }
    for (const t of list) if (t && Array.isArray(t.ids) && Array.isArray(t.English)) entries.push(t);
  }
  const byId = new Map();
  for (const t of entries) for (const id of t.ids) if (!byId.has(id)) byId.set(id, t);
  const unknownHandlers = new Set();
  /** Lines for one mod: [{ text, re, ranges }], or null when a stat has no translation. */
  function translate(stats) {
    const lines = []; const used = new Set();
    for (const s of stats) {
      if (used.has(s.id)) continue;
      const t = byId.get(s.id);
      if (!t) return null;
      t.ids.forEach(i => used.add(i));
      const vals = t.ids.map(i => { const st = stats.find(x => x.id === i); return st ? [st.min, st.max] : [0, 0]; });
      const variant = t.English.find(v => (v.condition || []).every((c, k) => { const lo = vals[k] ? vals[k][0] : 0; return (c.min === undefined || c.min === null || lo >= c.min) && (c.max === undefined || c.max === null || lo <= c.max) && !c.negated; })) || t.English[0];
      if (!variant || !variant.string) return null;
      let text = variant.string; let reSrc = esc(variant.string); const ranges = [];
      (variant.format || []).forEach((fmt, k) => {
        if (fmt === 'ignore') { text = text.replace('{' + k + '}', ''); reSrc = reSrc.replace(esc('{' + k + '}'), ''); return; }
        let [lo, hi] = vals[k] || [0, 0];
        for (const h of (variant.index_handlers || [])[k] || []) { const name = Array.isArray(h) ? h[0] : h; const fn = HANDLERS[name]; if (fn) { lo = fn(lo); hi = fn(hi); } else unknownHandlers.add(name); }
        if (lo > hi) [lo, hi] = [hi, lo];
        ranges.push([round(lo), round(hi)]);
        const shown = fmt.replace('#', '#');
        text = text.replace('{' + k + '}', shown);
        reSrc = reSrc.replace(esc('{' + k + '}'), fmt.startsWith('+') ? '\\+?([\\d.]+)' : '(-?[\\d.]+)');
      });
      lines.push({ text: text.replace(/\s+/g, ' ').trim(), re: '^' + reSrc.replace(/\s+/g, '\\s+').trim() + '$', ranges });
    }
    return lines;
  }
  return { translate, count: entries.length, unknownHandlers };
}
const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const round = v => Math.round(v * 100) / 100;

// ---------------------------------------------------------------- 4. classification tables
/** App item class for a RePoE item_class id (report shows every unmapped class). */
const CLASS_MAP = {
  Boots: 'Boots', Gloves: 'Gloves', Helmet: 'Helmets', Helmets: 'Helmets', 'Body Armour': 'Body Armours', 'Body Armours': 'Body Armours', Shield: 'Shields', Shields: 'Shields', Buckler: 'Bucklers', Focus: 'Foci', Quiver: 'Quivers', Quivers: 'Quivers',
  Ring: 'Rings', Rings: 'Rings', Amulet: 'Amulets', Amulets: 'Amulets', Belt: 'Belts', Belts: 'Belts', Jewel: 'Jewels', AbyssJewel: 'Jewels', Jewels: 'Jewels',
  Claw: 'Claws', Dagger: 'Daggers', Wand: 'Wands', 'One Hand Sword': 'One Hand Swords', 'One Hand Axe': 'One Hand Axes', 'One Hand Mace': 'One Hand Maces', Sceptre: 'Sceptres', Spear: 'Spears', Flail: 'Flails',
  Bow: 'Bows', Staff: 'Staves', 'Two Hand Sword': 'Two Hand Swords', 'Two Hand Axe': 'Two Hand Axes', 'Two Hand Mace': 'Two Hand Maces', Warstaff: 'Quarterstaves', Quarterstaff: 'Quarterstaves', Crossbow: 'Crossbows', Trap: 'Traps', Talisman: 'Talismans',
  LifeFlask: 'Life Flasks', ManaFlask: 'Mana Flasks', UtilityFlask: 'Charms', Charm: 'Charms', Relic: 'Relics', SanctumRelic: 'Relics', Map: 'Waystones', Waystone: 'Waystones', TowerAugmentation: 'Tablets', Tablet: 'Tablets', PrecursorTablet: 'Tablets'
};
/** Affix capacity per app class. Sources: Craftman "how it works" (3+3 equipment), project spec (jewel 2+2, unverified). */
const CAPACITY = {
  _equipment: { Magic: [1, 1], Rare: [3, 3], source: 'craftman_how', verified: true },
  Jewels: { Magic: [1, 1], Rare: [2, 2], source: 'project_spec', verified: false }
};
const EQUIPMENT = new Set(['Boots', 'Gloves', 'Helmets', 'Body Armours', 'Shields', 'Tower Shields', 'Targes', 'Crest Shields', 'Bucklers', 'Foci', 'Quivers', 'Rings', 'Amulets', 'Belts', 'Claws', 'Daggers', 'Wands', 'One Hand Swords', 'One Hand Axes', 'One Hand Maces', 'Sceptres', 'Spears', 'Flails', 'Bows', 'Staves', 'Two Hand Swords', 'Two Hand Axes', 'Two Hand Maces', 'Quarterstaves', 'Crossbows', 'Traps', 'Talismans']);
/** App category from stat ids (stat-id conventions of the game client). Unmapped → null and counted. */
const CATEGORY_RULES = [
  [/attribute_requirements/, 'utility'],
  [/fire_damage_resistance/, 'res_fire'], [/cold_damage_resistance/, 'res_cold'], [/lightning_damage_resistance/, 'res_lightning'], [/chaos_damage_resistance/, 'res_chaos'], [/all_elemental_damage_resistance|elemental_resistance|resist_all_elements/, 'res_all'],
  [/movement_velocity|movement_speed/, 'speed'], [/life_regeneration/, 'regen'], [/mana_regeneration/, 'mana_regen'],
  [/gained_on_enemy_death|gain_per_target|on_kill|on_hit|leech/, 'recovery'],
  [/maximum_life|base_life\b|_life_\+%$/, 'life'], [/maximum_mana/, 'mana'], [/block_chance|block_%/, 'block'],
  [/(armour|evasion|energy_shield|ward|physical_damage_reduction_rating)(?!.*(recharge|regeneration|applies|elemental))/, 'defence'], [/additional_(strength|dexterity|intelligence|all_attributes)|_attributes/, 'attribute'],
  [/attack_speed/, 'speed_attack'], [/cast_speed/, 'speed_cast'], [/critical/, 'crit'], [/(gem_level|skill_level|level_of_all)/, 'skill_level'], [/accuracy/, 'accuracy'], [/spirit/, 'spirit'], [/minion/, 'minion'],
  [/stun/, 'stun'], [/(ignite|shock|chill|freeze|poison|bleed|ailment|wither|exposure|curse)/, 'ailment'], [/item_found_rarity|rarity/, 'rarity'], [/^map_|\bmap_/, 'map'],
  [/rage|glory|charge|warcry|fissure|aftershock|grenade|bolts|projectile|presence|infusion|shapeshift|totem|herald|aura|reservation/, 'skill_mech'],
  [/(armour|evasion).*(applies|apply)|applies_to_(elemental|chaos)/, 'defence_utility'], [/penetrat|damage/, 'damage'], [/(strength|dexterity|intelligence)_\+%/, 'attribute'], [/area_of_effect|cost|cooldown|mark_|impale|knockback|reload|pierce|debuff|blind|passive|radius/, 'skill_mech'], [/recharge|recovery|charges|flask|duration/, 'utility']
];
function categoryOf(statIds) { const s = statIds.join(' '); for (const [re, c] of CATEGORY_RULES) if (re.test(s)) return c; return null; }

/** Currency / crafting-material classification by canonical English name (+ item_class). */
const OMEN_CRAFTING = /Exaltation|Coronation|Alchemy|Annulment|Erasure|Whittling|Crystallisation|Homogenising|Catalysing|Corruption|Sanctification/i;
const OMEN_ABYSS = /Necromancy|Abyssal Echoes|^Omen of Light$|Putrefaction|Sovereign|Liege|Blackblooded|Gravedigger/i;
function classifyCurrency(b) {
  const n = b.name;
  if (/^Omen of /.test(n)) return { kind: 'omen', sub: OMEN_CRAFTING.test(n) ? 'crafting' : OMEN_ABYSS.test(n) ? 'abyss' : 'unclassified' };
  if (/ Alloy$/.test(n)) return { kind: 'essence', sub: 'alloy' };
  if (/Essence\b/.test(n)) { const tier = /^Lesser /.test(n) ? 'lesser' : /^Greater /.test(n) ? 'greater' : /^Perfect /.test(n) ? 'perfect' : /Essence of (Hysteria|Delirium|Horror|Insanity|the Abyss)/.test(n) ? 'special' : 'normal'; return { kind: 'essence', sub: tier }; }
  if (/(Jawbone|Rib|Collarbone|Cranium|Vertebrae)$/.test(n)) return { kind: 'bone', sub: /^Gnawed/.test(n) ? 'gnawed' : /^Ancient/.test(n) ? 'ancient' : 'preserved' };
  if (/^Sanguar (Resin|Thread|Oil)$/.test(n) || (/(Hide|Iron|Gold|Leather|Copper|Silver|Bloodstone)$/.test(n) && /(Scarlet|Incurable|Undying|Crimson|Sanguine|Sovereign|Vermilion|Auric|Eternal|Raw)/.test(n))) return { kind: 'forge', sub: 'forgemark' };
  if (/^Bloodvial/.test(n)) return { kind: 'forge', sub: 'bloodmark' };
  if (/Soul Core/.test(n)) return { kind: 'socketable', sub: 'soul_core' };
  if (/Rune$|Rune of /.test(n)) return { kind: 'socketable', sub: 'rune' };
  if (/Catalyst/.test(n)) return { kind: 'quality', sub: 'catalyst' };
  if (/Orb\b|Shard\b/.test(n)) return { kind: 'orb', sub: /^(Greater|Perfect) /.test(n) ? n.split(' ')[0].toLowerCase() : 'basic' };
  return { kind: 'other', sub: null };
}
const CURRENCY_CLASS = /currency|omen|essence|socketable|soulcore|rune|catalyst|abyss/i;

// ---------------------------------------------------------------- 5. eligibility
/** First matching spawn tag decides (game rule). Returns weight or 0. */
function spawnWeight(mod, tagSet) {
  for (const sw of mod.spawn_weights) if (tagSet.has(sw.tag)) return sw.weight;
  return 0;
}
/** Try to read mods_by_base.json as { baseId: [modId…] | {prefix:[…],suffix:[…]} }. */
function readModsByBase(mbb) {
  if (!isObj(mbb)) return null;
  const out = new Map();
  for (const [k, v] of Object.entries(mbb)) {
    let ids = null;
    if (Array.isArray(v) && v.every(x => typeof x === 'string')) ids = v;
    else if (isObj(v)) { const arrs = Object.values(v).filter(Array.isArray); if (arrs.length && arrs.every(a => a.every(x => typeof x === 'string'))) ids = arrs.flat(); }
    if (!ids) return null;
    out.set(k, new Set(ids));
  }
  return out.size ? out : null;
}

// ---------------------------------------------------------------- 6. compile
/** PoE2 craftable item classes by their in-game display name (item_classes.json → name). Everything else is reported as excluded. */
const CRAFTABLE = new Set(['Boots', 'Gloves', 'Helmets', 'Body Armours', 'Shields', 'Tower Shields', 'Bucklers', 'Targes', 'Crest Shields', 'Foci', 'Quivers', 'Rings', 'Amulets', 'Belts',
  'Claws', 'Daggers', 'Wands', 'One Hand Swords', 'One Hand Axes', 'One Hand Maces', 'Sceptres', 'Spears', 'Flails', 'Bows', 'Staves', 'Two Hand Swords', 'Two Hand Axes', 'Two Hand Maces', 'Quarterstaves', 'Crossbows', 'Traps', 'Talismans',
  'Jewels', 'Life Flasks', 'Mana Flasks', 'Charms', 'Relics', 'Waystones', 'Tablet', 'Tablets']);
/** "+(55-64) to [Life|maximum Life]" → { template: "+# to maximum Life", ranges: [[55,64]] } per line. */
function parseText(text) {
  if (!text) return null;
  const clean = String(text).replace(/\[([^\]|]*)\|([^\]]*)\]/g, '$2').replace(/\[([^\]]*)\]/g, '$1');
  return clean.split('\n').map(line => {
    const ranges = [];
    const template = line.replace(/\((-?[\d.]+)-(-?[\d.]+)\)|(-?\d+(?:\.\d+)?)/g, (m, a, b, c) => {
      if (a !== undefined) { const x = Number(a), y = Number(b); ranges.push(x <= y ? [x, y] : [y, x]); return '#'; }
      // a sign directly before a number belongs to the text ("+5", "-10%"), the number is the value
      const v = Number(c); ranges.push([Math.abs(v), Math.abs(v)]); return c.startsWith('-') ? '-#' : '#';
    }).replace(/\s+/g, ' ').trim();
    const re = '^' + esc(template).replace(/#/g, '(\\d+(?:\\.\\d+)?)') + '$';
    return { template, re, ranges };
  });
}
/** Pools precomputed by the exporter: class → tag signature → { bases, mods: { prefix|suffix|corrupted|…: { group: { modId: level } } } }. */
function readModsByBase(mbb) {
  if (!isObj(mbb)) return null;
  const byBase = new Map();
  let recognised = 0;
  for (const [cls, sigs] of Object.entries(mbb)) {
    if (!isObj(sigs)) continue;
    for (const [sig, v] of Object.entries(sigs)) {
      if (!isObj(v) || !Array.isArray(v.bases)) continue;
      recognised++;
      for (const b of v.bases) byBase.set(b, { cls, sig, mods: isObj(v.mods) ? v.mods : {}, conditional: v.conditional_mods || null });
    }
  }
  return recognised ? byBase : null;
}

function compile(raw, opts, problems) {
  const bases = raw.base_items, mods = raw.mods, classes = raw.item_classes || {};
  const stats = { basesTotal: 0, basesReleased: 0, basesNonUnique: 0, basesCraftable: 0, basesEmptyPool: 0, basesUniqueOnly: 0, basesUnreleased: 0, basesLegacy: 0, basesExcludedClass: 0, basesDuplicateName: 0,
    modsTotal: 0, modsByType: {}, modsByDomain: {}, modsNoBase: 0, modsUnique: 0, modsEssenceOnly: 0, modsCorrupted: 0, modsDesecrated: 0, modsBloodforged: 0, modsCrafted: 0, modsNoText: 0,
    tiersMissingLevel: 0, modsMissingGroup: 0, familiesNoText: 0, familiesNoCategory: 0, poolsCompiled: 0, currencies: {}, omensByCategory: {}, assetsResolvable: 0, assetsUnresolved: 0, membership: null, membershipMismatches: 0 };
  const classesSeen = {}, excludedClasses = {}, nameCount = {};
  const mbb = readModsByBase(raw.mods_by_base);
  stats.membership = mbb ? 'mods_by_base.json (пулы экспорта), сверка со spawn-тегами' : 'spawn-теги базы (mods_by_base.json ' + (raw.mods_by_base === undefined ? 'не получен' : 'не распознан') + ')';
  if (!mbb && raw.mods_by_base !== undefined) problems.warnings.push('mods_by_base.json: схема не распознана — принадлежность модов считается по spawn-тегам');
  const assetSet = raw.assetIndex || null;

  for (const [id, m] of Object.entries(mods)) {
    stats.modsTotal++;
    stats.modsByType[m.generation_type] = (stats.modsByType[m.generation_type] || 0) + 1;
    stats.modsByDomain[m.domain] = (stats.modsByDomain[m.domain] || 0) + 1;
    if (m.generation_type === 'unique') stats.modsUnique++;
    if (m.is_essence_only) stats.modsEssenceOnly++;
    if (m.generation_type === 'corrupted') stats.modsCorrupted++;
    if (m.domain === 'desecrated') stats.modsDesecrated++;
    if (m.domain === 'conquerors') stats.modsBloodforged++;
    if (m.domain === 'crafted') stats.modsCrafted++;
    if (!m.groups || !m.groups.length) stats.modsMissingGroup++;
    if (typeof m.required_level !== 'number') stats.tiersMissingLevel++;
    if (AFFIX[m.generation_type] && m.domain === 'item' && !m.text) stats.modsNoText++;
  }
  // special pools selected by spawn tags (not in mods_by_base): desecrated (Abyss) and Bloodforged (conquerors)
  const specialMods = { desecrated: [], bloodforged: [] };
  for (const [id, m] of Object.entries(mods)) {
    if (!AFFIX[m.generation_type]) continue;
    if (m.domain === 'desecrated') specialMods.desecrated.push([id, m]);
    if (m.domain === 'conquerors') specialMods.bloodforged.push([id, m]);
  }
  const assetOf = dds => { if (!dds) return null; const stem = dds.replace(/\.dds$/i, ''); const hit = assetSet ? ['.webp', '.png'].map(x => stem + x).find(p => assetSet.has(p)) : null; return { dds, path: hit || null, url: hit ? 'https://repoe-fork.github.io/poe2/' + hit : null }; };

  const currencies = [];
  const poolsBySig = new Map(); const outBases = [];
  for (const [bid, b] of Object.entries(bases)) {
    stats.basesTotal++;
    const clsName = (classes[b.item_class] && classes[b.item_class].name) || b.item_class;
    // ---- currency / crafting materials
    if (['StackableCurrency', 'Omen', 'SoulCore'].includes(b.item_class) && b.release_state === 'released') {
      const c = classifyCurrency(b);
      const desc = b.properties && b.properties.description ? String(b.properties.description).replace(/\[([^\]|]*)\|([^\]]*)\]/g, '$2').replace(/\[([^\]]*)\]/g, '$1') : null;
      if (c.kind === 'omen') c.sub = /Desecrat|Abyssal|Well of Souls|Reveal/i.test(desc || '') ? 'abyss' : /Exalted Orb|Regal Orb|Orb of Annulment|Chaos Orb|Orb of Alchemy|Orb of Transmutation|Orb of Augmentation|Essence|Vaal Orb|Divine Orb|Fracturing|Coronation|Crystallis|Corrupt/i.test(desc || '') ? 'crafting' : desc ? 'non-crafting' : c.sub;
      if (b.item_class === 'Omen' && c.kind !== 'omen') { c.kind = 'omen'; c.sub = 'non-crafting'; }
      if (c.kind === 'other' && b.item_class === 'SoulCore') { c.kind = 'socketable'; c.sub = 'soul_core'; }
      const asset = assetOf(b.visual_identity && b.visual_identity.dds_file);
      if (asset) { if (asset.path) stats.assetsResolvable++; else stats.assetsUnresolved++; }
      currencies.push({ id: slug(b.name), base_id: bid, name: b.name, item_class: b.item_class, kind: c.kind, sub: c.sub, description: desc, directions: b.properties && b.properties.directions || null, asset });
      stats.currencies[c.kind] = (stats.currencies[c.kind] || 0) + 1;
      if (c.kind === 'omen') stats.omensByCategory[c.sub] = (stats.omensByCategory[c.sub] || 0) + 1;
      continue;
    }
    if (b.release_state === 'unique_only') { stats.basesUniqueOnly++; continue; }
    if (b.release_state === 'legacy') { stats.basesLegacy++; continue; }
    if (b.release_state && b.release_state !== 'released') { stats.basesUnreleased++; continue; }
    stats.basesReleased++;
    if (!CRAFTABLE.has(clsName)) { stats.basesExcludedClass++; excludedClasses[clsName || '(пусто)'] = (excludedClasses[clsName || '(пусто)'] || 0) + 1; continue; }
    classesSeen[clsName] = classesSeen[clsName] || { appClass: clsName, rawClass: b.item_class, bases: 0, craftable: 0 };
    classesSeen[clsName].bases++;
    stats.basesNonUnique++;
    nameCount[b.name] = (nameCount[b.name] || 0) + 1;
    const tagSet = new Set(b.tags || []);
    const decl = mbb ? mbb.get(bid) : null;
    const sig = clsName + '|' + (decl ? decl.sig : [...tagSet].sort().join(','));
    let pool = poolsBySig.get(sig);
    if (!pool) {
      const fams = new Map(); const special = {};
      const add = (side, mid, m) => {
        const lines = parseText(m.text);
        const tmpl = lines ? lines.map(l => l.template).join('\n') : m.stats.map(x => x.id).join(',');
        const group = (m.groups && m.groups[0]) || m.type || tmpl;
        const key = side + '|' + group + '|' + tmpl;
        if (!fams.has(key)) fams.set(key, { side, group, statIds: m.stats.map(x => x.id), lines, mods: [] });
        fams.get(key).mods.push([mid, m]);
      };
      if (decl) {
        for (const [gtype, groups] of Object.entries(decl.mods)) {
          if (!isObj(groups)) continue;
          for (const ids of Object.values(groups)) for (const mid of Object.keys(ids)) {
            const m = mods[mid]; if (!m) continue;
            if (AFFIX[gtype]) add(AFFIX[gtype], mid, m); else if (gtype !== 'unique') (special[gtype] = special[gtype] || []).push(mid);
          }
        }
        // cross-check against spawn tags (game rule: first matching tag decides)
        const bySpawn = new Set(); for (const [mid, m] of Object.entries(mods)) if (AFFIX[m.generation_type] && m.domain === b.domain && spawnWeight(m, tagSet) > 0) bySpawn.add(mid);
        const declared = new Set(Object.entries(decl.mods).filter(([g]) => AFFIX[g]).flatMap(([, gs]) => Object.values(gs).flatMap(x => Object.keys(x))));
        const onlyDecl = [...declared].filter(x => !bySpawn.has(x)), onlySpawn = [...bySpawn].filter(x => !declared.has(x));
        if (onlyDecl.length || onlySpawn.length) { stats.membershipMismatches++; pool && 0; (raw._disc = raw._disc || []).length < 200 && raw._disc.push({ base: bid, cls: clsName, onlyInModsByBase: onlyDecl.slice(0, 15), onlyBySpawnTags: onlySpawn.slice(0, 15) }); }
      } else {
        for (const [mid, m] of Object.entries(mods)) if (AFFIX[m.generation_type] && m.domain === b.domain && !m.is_essence_only && spawnWeight(m, tagSet) > 0) add(AFFIX[m.generation_type], mid, m);
      }
      const specialFams = {};
      for (const [kind, list] of Object.entries(specialMods)) {
        const sub = new Map();
        for (const [mid, m] of list) if (spawnWeight(m, tagSet) > 0) {
          const lines = parseText(m.text); const tmpl = lines ? lines.map(l => l.template).join('\n') : mid;
          const key = AFFIX[m.generation_type] + '|' + ((m.groups && m.groups[0]) || tmpl) + '|' + tmpl;
          if (!sub.has(key)) sub.set(key, { side: AFFIX[m.generation_type], group: (m.groups && m.groups[0]) || tmpl, statIds: m.stats.map(x => x.id), lines, mods: [] });
          sub.get(key).mods.push([mid, m]);
        }
        if (sub.size) specialFams[kind] = [...sub.values()];
      }
      pool = { sig, itemClass: clsName, families: [...fams.values()], special, specialFams, bases: [] };
      poolsBySig.set(sig, pool);
    }
    pool.bases.push(bid);
    const props = {}; for (const [k, v] of Object.entries(b.properties || {})) if (v !== null && v !== undefined) props[k] = v;
    outBases.push({ id: bid, name: b.name, itemClass: clsName, rawClass: b.item_class, domain: b.domain, tags: b.tags, drop_level: b.drop_level || null, requirements: b.requirements || null, properties: props,
      implicits: (b.implicits || []).map(i => ({ id: i, text: mods[i] && mods[i].text ? parseText(mods[i].text).map(l => l.template).join(' / ') : null })), sig, asset: assetOf(b.visual_identity && b.visual_identity.dds_file) });
  }

  const POOLS = {};
  const finalize = (list, used) => list.map(f => {
    const sorted = f.mods.sort((a, b) => b[1].required_level - a[1].required_level);
    const cat = categoryOf(f.statIds);
    if (!f.lines) stats.familiesNoText++;
    if (!cat) stats.familiesNoCategory++;
    // Modifier tags (implicit_tags of the client mods): needed for Catalyst quality and Homogenising Omens
    const tags = [...new Set(f.mods.flatMap(([, m]) => Array.isArray(m.implicit_tags) ? m.implicit_tags : []))].sort();
    if (!tags.length) stats.familiesNoTags = (stats.familiesNoTags || 0) + 1;
    let fid = slug(f.group) || 'family'; while (used.has(fid)) fid += '_' + f.side[0].toLowerCase(); used.add(fid);
    return { id: fid, side: f.side, category: cat, group: f.group, tags, stats: f.statIds, text: f.lines ? f.lines.map(l => l.template) : null, lines: f.lines ? f.lines.map(l => l.re) : [],
      tiers: sorted.map(([mid, m], i) => { const tl = parseText(m.text); return { tier: i + 1, name: m.name || '', ilvl: m.required_level, ranges: tl ? tl.flatMap(l => l.ranges) : m.stats.map(x => [x.min, x.max]), mod_id: mid }; }) };
  });
  for (const pool of poolsBySig.values()) {
    if (!pool.families.length) { stats.basesEmptyPool += pool.bases.length; continue; }
    const pid = slug(pool.itemClass) + '_' + hash(pool.sig);
    const fams = finalize(pool.families, new Set());
    const sp = {}; for (const [k, list] of Object.entries(pool.specialFams)) sp[k] = finalize(list, new Set());
    POOLS[pid] = { itemClass: pool.itemClass, label: pool.itemClass + ' · ' + pool.sig.split('|')[1], spawnTags: pool.sig.split('|')[1].split(','), source: 'repoe', families: fams, special: pool.special, specialFamilies: sp, bases: pool.bases };
    stats.poolsCompiled++;
  }
  const inPool = new Set(Object.values(POOLS).flatMap(p => p.families.flatMap(f => f.tiers.map(t => t.mod_id))));
  for (const [id, m] of Object.entries(mods)) if (AFFIX[m.generation_type] && m.domain === 'item' && !inPool.has(id)) stats.modsNoBase++;
  for (const b of outBases) { const key = slug(b.itemClass) + '_' + hash(b.sig); b.pool = POOLS[key] ? key : null; if (b.pool) { stats.basesCraftable++; classesSeen[b.itemClass].craftable++; } }
  stats.basesDuplicateName = Object.values(nameCount).filter(n => n > 1).length;
  // Socketables (runes, soul cores, abyssal eyes, talismans): effects per equipment category from augments.json (1.3.0)
  if (isObj(raw.augments)) {
    const clean = t => String(t).replace(/\[([^\]|]*)\|([^\]]*)\]/g, '$2').replace(/\[([^\]]*)\]/g, '$1');
    let n = 0;
    for (const c of currencies) {
      const a = raw.augments[c.base_id]; if (!isObj(a) || !isObj(a.categories)) continue;
      c.augment = { type: a.type_name ? clean(a.type_name) : (a.type_id || null), limit: a.limit ? clean(a.limit) : null, requiredLevel: typeof a.required_level === 'number' ? a.required_level : null,
        effects: Object.entries(a.categories).map(([cat, e]) => ({ category: cat, targets: Array.isArray(e.target) ? e.target : [], text: (e.stat_text || []).map(clean), stats: (e.stats || []).map(x => x.id) })) };
      n++;
    }
    stats.socketablesWithEffects = n;
  }
  return { POOLS, bases: outBases, currencies, stats, classesSeen, unmappedClasses: {}, excludedClasses, discrepancies: raw._disc || [], translator: { entries: 0, unknownHandlers: [] } };
}

// ---------------------------------------------------------------- 7. gates
function gates(result, opts, problems) {
  const s = result.stats;
  const min = opts.minimums || { bases: 50, mods: 500, pools: 10 };
  if (s.basesCraftable < min.bases) problems.fatal.push('слишком мало баз с пулом модов: ' + s.basesCraftable + ' (порог ' + min.bases + ') — данные неполные или схема изменилась');
  if (s.modsTotal < min.mods) problems.fatal.push('слишком мало модов: ' + s.modsTotal + ' (порог ' + min.mods + ')');
  if (s.poolsCompiled < min.pools) problems.fatal.push('слишком мало пулов: ' + s.poolsCompiled + ' (порог ' + min.pools + ')');
  for (const [raw, c] of Object.entries(result.classesSeen)) if (c.appClass && (EQUIPMENT.has(c.appClass) || CRAFTABLE.has(c.appClass)) && c.bases > 0 && c.craftable === 0 && !/Flask|Charm|Relic|Waystone|Tablet/.test(c.appClass)) problems.fatal.push('класс ' + raw + ': ' + c.bases + ' баз, но ни у одной нет пула — проверьте теги/eligibility');
  if (s.familiesNoText) problems.warnings.push(s.familiesNoText + ' семейств без текста (нет перевода статов) — парсер узнает их только по заголовку Ctrl+Alt+C');
  if (s.familiesNoCategory) problems.warnings.push(s.familiesNoCategory + ' семейств без категории — Quality Analyzer покажет их как NEUTRAL');
  if (s.membershipMismatches) problems.warnings.push(s.membershipMismatches + ' пулов: mods_by_base и spawn-теги расходятся — использован mods_by_base, расхождения в report.json');
  if (s.modsNoText) problems.warnings.push(s.modsNoText + ' обычных модов без текста');
  if (result.translator.unknownHandlers.length) problems.warnings.push('неизвестные index_handlers перевода: ' + result.translator.unknownHandlers.join(', '));
}

// ---------------------------------------------------------------- 8. report + publish
function capacityFor(cls) { return CAPACITY[cls] || (EQUIPMENT.has(cls) ? CAPACITY._equipment : null); }
function buildReport(ctx) {
  const { bundle, result, problems, versionInfo } = ctx;
  const s = result ? result.stats : {};
  const byClass = result ? Object.entries(result.classesSeen).map(([raw, c]) => ({ rawClass: raw, appClass: c.appClass, bases: c.bases, withPool: c.craftable, capacity: c.appClass ? (capacityFor(c.appClass) ? 'rule' : 'нет правила') : '—' })).sort((a, b) => a.rawClass.localeCompare(b.rawClass)) : [];
  return {
    importer: IMPORTER_VERSION, generated_at: new Date().toISOString(), status: problems.fatal.length ? 'FAILED' : 'OK',
    dataset: versionInfo, files: bundle ? bundle.checked : [],
    counts: s, coverageByClass: byClass,
    essences: result ? result.currencies.filter(c => c.kind === 'essence').map(c => ({ name: c.name, tier: c.sub, description: c.description, outcomes: 'в экспорте RePoE гарантированный мод не связан с Essence — исходы берутся со страницы PoE2DB, если она загружена' })) : [],
    omens: result ? result.currencies.filter(c => c.kind === 'omen').map(c => ({ name: c.name, category: c.sub, description: c.description })) : [],
    excludedClasses: result ? result.excludedClasses : {}, discrepancies: result ? result.discrepancies : [], fatal: problems.fatal, warnings: problems.warnings,
    extras: ctx.extras || {}
  };
}
function reportMarkdown(r) {
  const L = [];
  L.push('# Отчёт импорта данных PoE2 — ' + r.status, '', 'Датасет: ' + (r.dataset.dataset_version || '—') + ' · версия из index.json: ' + (r.dataset.index_version || '—') + ' · импорт: ' + r.generated_at, '');
  if (r.fatal.length) L.push('## Ошибки (импорт не опубликован)', ...r.fatal.map(x => '- ' + x), '');
  if (r.warnings.length) L.push('## Предупреждения', ...r.warnings.map(x => '- ' + x), '');
  const c = r.counts || {};
  L.push('## Счётчики', '', '| Показатель | Значение |', '|---|---|');
  for (const [k, v] of Object.entries(c)) if (typeof v !== 'object') L.push('| ' + k + ' | ' + v + ' |');
  L.push('', '## Покрытие по классам', '', '| Класс (RePoE) | Класс приложения | Баз | С пулом | Лимит аффиксов |', '|---|---|---|---|---|');
  for (const x of r.coverageByClass) L.push('| ' + x.rawClass + ' | ' + (x.appClass || '—') + ' | ' + x.bases + ' | ' + x.withPool + ' | ' + x.capacity + ' |');
  L.push('', '## Исключённые классы (не крафтовые / наследие PoE1)', ...Object.entries(r.excludedClasses || {}).sort((a, b) => b[1] - a[1]).map(([k, v]) => '- ' + k + ': ' + v));
  if (r.extras && Object.keys(r.extras).length) L.push('', '## Дополнительные источники', ...Object.entries(r.extras).map(([k, v]) => '- ' + k + ': ' + v.files + ' файлов · ' + v.status));
  if (r.essenceOutcomes) {
    L.push('', '## Исходы Essences (PoE2DB → моды клиента)', '', '| Essence | Классы | Мод | Сторона | Сопоставление |', '|---|---|---|---|---|');
    for (const e of r.essenceOutcomes) for (const o of e.outcomes) L.push('| ' + e.name + ' | ' + o.label + ' | ' + o.text.replace(/\|/g, '/') + ' | ' + (o.side || '—') + ' | ' + (o.match === 'exact' ? 'точно: ' + o.modId : 'нет — не используется') + ' |');
  }
  L.push('', '## Essences (' + r.essences.length + ')', ...r.essences.map(e => '- ' + e.name + ' — ' + e.tier));
  L.push('', '## Omens (' + r.omens.length + ')', ...r.omens.map(o => '- ' + o.name + ' — ' + o.category + (o.description ? ': ' + o.description.replace(/\n/g, ' ') : '')));
  if (r.discrepancies.length) L.push('', '## Расхождения mods_by_base ↔ spawn-теги: ' + r.discrepancies.length + ' баз (первые 200 в report.json)');
  return L.join('\n') + '\n';
}
/** Many pools share identical families: store each family once and let pools reference it by index. */
function compactPools(POOLS) {
  const table = [], index = new Map(), pools = {};
  const key = f => JSON.stringify([f.side, f.group, f.category, f.text, f.lines, f.tiers]);
  const ref = f => { const k = key(f); if (!index.has(k)) { index.set(k, table.length); table.push({ id: f.id, side: f.side, category: f.category, group: f.group, tags: f.tags || [], text: f.text, lines: f.lines, tiers: f.tiers.map(t => [t.tier, t.name, t.ilvl, t.ranges, t.mod_id]) }); } return index.get(k); };
  for (const [pid, p] of Object.entries(POOLS)) {
    pools[pid] = { itemClass: p.itemClass, label: p.label, families: p.families.map(ref), special: p.special,
      specialFamilies: Object.fromEntries(Object.entries(p.specialFamilies || {}).map(([k, list]) => [k, list.map(ref)])), bases: p.bases.length };
  }
  return { families: table, pools };
}
function trimBase(b) {
  const keep = {}; for (const k of ['armour', 'evasion', 'energy_shield', 'ward', 'block', 'movement_speed', 'attack_time', 'critical_strike_chance', 'physical_damage_min', 'physical_damage_max', 'range', 'charges_max', 'charges_per_use', 'life_per_use', 'mana_per_use', 'duration']) if (b.properties && b.properties[k] !== undefined) keep[k] = b.properties[k];
  return { id: b.id, name: b.name, itemClass: b.itemClass, pool: b.pool, drop_level: b.drop_level, level: b.requirements ? b.requirements.level : null, req: b.requirements ? [b.requirements.strength || 0, b.requirements.dexterity || 0, b.requirements.intelligence || 0] : null, properties: keep, implicits: b.implicits.map(i => i.text).filter(Boolean), asset: b.asset && b.asset.url };
}

// ---------------------------------------------------------------- 9. snapshot assembly (shared with the in-app update)
function snapshotIdFor(versionInfo, checked) {
  return (versionInfo.dataset_version || versionInfo.index_version || ('repoe-' + String(versionInfo.downloaded_at || '').slice(0, 10))) + '-' + hash(JSON.stringify(checked.map(c => c.sha256)));
}
function assembleSnapshot(o) {
  const { version, versionInfo, report, checked, result, essenceData, icons } = o;
  return {
    format: 'poe2-crafting-lab/snapshot', formatVersion: 2, snapshotId: version, game: 'poe2', dataset: versionInfo, importedAt: report.generated_at, importer: IMPORTER_VERSION,
    sources: { repoe: { url: 'https://repoe-fork.github.io/poe2/', files: checked } },
    capacity: CAPACITY, capacityByClass: Object.fromEntries(Object.keys(result.classesSeen).map(c => [c, capacityFor(c) ? c : null])),
    ...compactPools(result.POOLS), bases: result.bases.filter(b => b.pool).map(trimBase), currencies: result.currencies,
    coverage: report.coverageByClass, warnings: report.warnings, counts: Object.fromEntries(Object.entries(report.counts).filter(([, v]) => typeof v !== 'object')),
    essences: essenceData || null, iconsLocal: icons ? { count: Object.keys(icons.icons).length, missing: icons.missing } : null,
    weights: { method: 'unknown', note: 'spawn_weights из клиента — только допуск мода к базе (eligibility), не вероятность выпадения' }
  };
}

const ImporterCore = { REQUIRED_FILES, OPTIONAL_FILES, IMPORTER_VERSION, AFFIX, sha1hex, slug, hash, isObj, validateSchemas, buildTranslator, CLASS_MAP, CAPACITY, EQUIPMENT, CRAFTABLE,
  categoryOf, classifyCurrency, spawnWeight, parseText, compile, gates, capacityFor, buildReport, reportMarkdown, compactPools, trimBase, snapshotIdFor, assembleSnapshot };
(root.PCL = root.PCL || {}).ImporterCore = ImporterCore;
if (typeof module !== 'undefined' && module.exports) module.exports = ImporterCore;
})(typeof globalThis !== 'undefined' ? globalThis : this);
