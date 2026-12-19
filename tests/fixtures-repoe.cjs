// Synthetic bundle in the RePoE PoE2 export schema (shape only, not real game numbers) for importer tests.
const fs = require('fs'), path = require('path'), os = require('os'), crypto = require('crypto');
const sw = (...pairs) => pairs.map(([tag, weight]) => ({ tag, weight }));
const mod = (o) => Object.assign({ domain: 'item', groups: [], spawn_weights: [], stats: [], required_level: 1, is_essence_only: false, adds_tags: [], implicit_tags: [], generation_weights: [] }, o);

// ------------------------------------------------------------------ fixture (RePoE PoE2 schema)
function fixture(opts = {}) {
  const base_items = {
    'Metadata/Items/Armours/Boots/FourBootsStrInt5': { name: 'Faithful Leggings', item_class: 'Boots', domain: 'item', tags: ['str_int_armour', 'boots', 'armour', 'default'], release_state: 'released', drop_level: 65, properties: { armour: { min: 134, max: 134 }, energy_shield: { min: 37, max: 37 } }, requirements: { level: 65 }, implicits: [], visual_identity: { dds_file: 'Art/2DItems/Armours/Boots/FaithfulLeggings.dds' } },
    'Metadata/Items/Armours/Boots/FourBootsDex1': { name: 'Laced Boots', item_class: 'Boots', domain: 'item', tags: ['dex_armour', 'boots', 'armour', 'default'], release_state: 'released', drop_level: 1, properties: {}, requirements: { level: 1 }, implicits: [] },
    'Metadata/Items/Rings/FourRing1': { name: 'Iron Ring', item_class: 'Ring', domain: 'item', tags: ['ring', 'default'], release_state: 'released', drop_level: 1, implicits: ['AddedPhysicalDamageImplicitRing1'] },
    'Metadata/Items/Weapons/TwoHandWeapons/Bows/FourBow1': { name: 'Crude Bow', item_class: 'Bow', domain: 'item', tags: ['bow', 'ranged', 'weapon', 'two_hand_weapon', 'default'], release_state: 'released', drop_level: 1 },
    'Metadata/Items/Rings/FourRingUnique': { name: 'Unset Ring Unique', item_class: 'Ring', domain: 'item', tags: ['ring', 'default'], release_state: 'unique_only' },
    'Metadata/Items/Rings/FourRingUnreleased': { name: 'Test Ring', item_class: 'Ring', domain: 'item', tags: ['ring', 'default'], release_state: 'unreleased' },
    'Metadata/Items/Currency/CurrencyAddModToRare': { name: 'Exalted Orb', item_class: 'StackableCurrency', domain: 'item', tags: ['currency', 'default'], release_state: 'released', visual_identity: { dds_file: 'Art/2DItems/Currency/CurrencyAddModToRare.dds' } },
    'Metadata/Items/Currency/CurrencyAddModToRare3': { name: 'Greater Exalted Orb', item_class: 'StackableCurrency', domain: 'item', tags: ['currency'], release_state: 'released' },
    'Metadata/Items/Currency/EssenceFire1': { name: 'Lesser Essence of Flames', item_class: 'StackableCurrency', domain: 'item', tags: ['currency'], release_state: 'released' },
    'Metadata/Items/Currency/EssenceFire2': { name: 'Essence of Flames', item_class: 'StackableCurrency', domain: 'item', tags: ['currency'], release_state: 'released' },
    'Metadata/Items/Currency/EssenceFire3': { name: 'Greater Essence of Flames', item_class: 'StackableCurrency', domain: 'item', tags: ['currency'], release_state: 'released' },
    'Metadata/Items/Currency/EssenceFire4': { name: 'Perfect Essence of Flames', item_class: 'StackableCurrency', domain: 'item', tags: ['currency'], release_state: 'released' },
    'Metadata/Items/Currency/OmenGreaterExalt': { name: 'Omen of Greater Exaltation', item_class: 'Omen', domain: 'undefined', tags: ['currency'], release_state: 'released', properties: { description: 'While this item is active in your inventory your next [ExaltedOrb|Exalted Orb] will add two random modifiers' } },
    'Metadata/Items/Currency/OmenNecro': { name: 'Omen of Dextral Necromancy', item_class: 'Omen', domain: 'undefined', tags: ['currency'], release_state: 'released', properties: { description: 'While this item is active in your inventory your next [Desecrated] Currency will only replace a suffix modifier' } },
    'Metadata/Items/Currency/OmenRes': { name: 'Omen of Resurgence', item_class: 'Omen', domain: 'undefined', tags: ['currency'], release_state: 'released', properties: { description: 'While this item is active in your inventory you will be resurrected once' } },
    'Metadata/Items/Currency/OmenRecomb': { name: 'Omen of Recombination', item_class: 'Omen', domain: 'undefined', tags: ['currency'], release_state: 'released' },
    'Metadata/Items/Currency/BoneRib': { name: 'Preserved Rib', item_class: 'StackableCurrency', domain: 'item', tags: ['currency'], release_state: 'released' },
    'Metadata/Items/Currency/Hide2': { name: 'Incurable Hide', item_class: 'StackableCurrency', domain: 'item', tags: ['currency'], release_state: 'released' }
  };
  const armour = sw(['str_int_armour', 1000], ['dex_armour', 1000], ['ring', 0], ['default', 0]);
  const mods = {
    MovementVelocity5: mod({ text: '30% increased Movement Speed', name: "Cheetah's", generation_type: 'prefix', groups: ['MovementVelocity'], required_level: 65, spawn_weights: sw(['boots', 1000], ['default', 0]), stats: [{ id: 'base_movement_velocity_+%', min: 30, max: 30 }] }),
    MovementVelocity1: mod({ text: '10% increased Movement Speed', name: "Runner's", generation_type: 'prefix', groups: ['MovementVelocity'], required_level: 1, spawn_weights: sw(['boots', 1000], ['default', 0]), stats: [{ id: 'base_movement_velocity_+%', min: 10, max: 10 }] }),
    IncreasedLife9: mod({ text: '+(120-139) to maximum [Life|Life]', name: 'Virile', generation_type: 'prefix', groups: ['IncreasedLife'], required_level: 54, spawn_weights: sw(['boots', 1000], ['ring', 1000], ['default', 0]), stats: [{ id: 'base_maximum_life', min: 120, max: 139 }] }),
    IncreasedLife1: mod({ text: '+(10-19) to maximum [Life|Life]', name: 'Hale', generation_type: 'prefix', groups: ['IncreasedLife'], required_level: 1, spawn_weights: sw(['boots', 1000], ['ring', 1000], ['default', 0]), stats: [{ id: 'base_maximum_life', min: 10, max: 19 }] }),
    FireResist8: mod({ text: '+(41-45)% to [Fire] Resistance', name: 'of Tzteosh', generation_type: 'suffix', groups: ['FireResistance'], required_level: 82, spawn_weights: sw(['boots', 1000], ['ring', 1000], ['default', 0]), stats: [{ id: 'base_fire_damage_resistance_%', min: 41, max: 45 }] }),
    FireResist3: mod({ text: '+(31-35)% to [Fire] Resistance', name: 'of the Volcano', generation_type: 'suffix', groups: ['FireResistance'], required_level: 60, spawn_weights: sw(['boots', 1000], ['ring', 1000], ['default', 0]), stats: [{ id: 'base_fire_damage_resistance_%', min: 31, max: 35 }] }),
    FireResist1: mod({ text: '+(6-10)% to [Fire] Resistance', name: 'of the Whelpling', generation_type: 'suffix', groups: ['FireResistance'], required_level: 1, spawn_weights: sw(['boots', 1000], ['ring', 1000], ['default', 0]), stats: [{ id: 'base_fire_damage_resistance_%', min: 6, max: 10 }] }),
    LifeRegen3: mod({ text: '(2-3) [Life] Regeneration per second', name: 'of the Lizard', generation_type: 'suffix', groups: ['LifeRegeneration'], required_level: 12, spawn_weights: sw(['boots', 1000], ['default', 0]), stats: [{ id: 'base_life_regeneration_rate_per_minute', min: 120, max: 180 }] }),
    AttrReq: mod({ text: '20% reduced [Attributes|Attribute] Requirements', name: 'of the Apt', generation_type: 'suffix', groups: ['ReducedAttributeRequirements'], required_level: 32, spawn_weights: armour, stats: [{ id: 'local_attribute_requirements_+%', min: -20, max: -20 }] }),
    // first matching tag wins: str_int_armour 0 blocks it on Faithful Leggings even though boots is 1000
    DexOnlyBoots: mod({ text: '+(10-20) to [Evasion|Evasion Rating]', name: 'of Evasion', generation_type: 'suffix', groups: ['DexBootsOnly'], required_level: 10, spawn_weights: sw(['str_int_armour', 0], ['boots', 1000], ['default', 0]), stats: [{ id: 'base_evasion_rating', min: 10, max: 20 }] }),
    AttackSpeedBow: mod({ text: '(5-7)% increased [AttackSpeed|Attack Speed]', name: 'of Skill', generation_type: 'suffix', groups: ['LocalAttackSpeed'], required_level: 1, spawn_weights: sw(['bow', 1000], ['default', 0]), stats: [{ id: 'local_attack_speed_+%', min: 5, max: 7 }] }),
    PhysBow: mod({ text: 'Adds (1-2) to (4-5) [Physical|Physical] Damage', name: 'Glinting', generation_type: 'prefix', groups: ['LocalPhysicalDamage'], required_level: 1, spawn_weights: sw(['weapon', 1000], ['default', 0]), stats: [{ id: 'local_minimum_added_physical_damage', min: 1, max: 2 }, { id: 'local_maximum_added_physical_damage', min: 4, max: 5 }] }),
    EssenceFire: mod({ text: '+(16-20)% to [Fire] Resistance', name: 'Essences', generation_type: 'suffix', groups: ['FireResistance'], required_level: 1, is_essence_only: true, spawn_weights: sw(['boots', 1], ['default', 0]), stats: [{ id: 'base_fire_damage_resistance_%', min: 16, max: 20 }] }),
    CorruptedBoots: mod({ text: '5% increased Movement Speed', name: '', generation_type: 'corrupted', groups: ['CorruptedMove'], required_level: 1, spawn_weights: sw(['boots', 1000], ['default', 0]), stats: [{ id: 'base_movement_velocity_+%', min: 5, max: 5 }] }),
    UniqueThing: mod({ text: '+50 to maximum Life', name: '', generation_type: 'unique', groups: ['Unique'], required_level: 1, spawn_weights: [], stats: [{ id: 'base_maximum_life', min: 50, max: 50 }] }),
    DesecratedBootsUlaman: mod({ text: '+(13-17)% to [Lightning] and [Chaos] Resistances', name: 'of Ulaman', domain: 'desecrated', generation_type: 'suffix', groups: ['LightningChaosRes'], required_level: 65, spawn_weights: sw(['boots', 1], ['default', 0]), stats: [{ id: 'base_lightning_damage_resistance_%', min: 13, max: 17 }] }),
    BloodBootsChill: mod({ text: 'Immune to Chill', name: 'of Blood', domain: 'conquerors', generation_type: 'suffix', groups: ['ImmuneChill'], required_level: 65, spawn_weights: sw(['boots', 1], ['default', 0]), stats: [{ id: 'base_avoid_chill_%', min: 100, max: 100 }] }),
    AddedPhysicalDamageImplicitRing1: mod({ text: 'Adds 1 to 4 Physical Damage to Attacks', name: '', generation_type: 'implicit', groups: ['Implicit'], required_level: 1, spawn_weights: [], stats: [{ id: 'attack_minimum_added_physical_damage', min: 1, max: 1 }] })
  };
  const tr = (ids, string, format = ['#'], extra = {}) => ({ ids, English: [Object.assign({ condition: ids.map(() => ({})), format, index_handlers: ids.map(() => []), string }, extra)] });
  const stat_translations = [
    tr(['base_movement_velocity_+%'], '{0}% increased Movement Speed'),
    tr(['base_maximum_life'], '{0} to maximum Life', ['+#']),
    tr(['base_fire_damage_resistance_%'], '{0}% to Fire Resistance', ['+#']),
    { ids: ['base_life_regeneration_rate_per_minute'], English: [{ condition: [{}], format: ['#'], index_handlers: [['per_minute_to_per_second']], string: '{0} Life Regeneration per second' }] },
    { ids: ['local_attribute_requirements_+%'], English: [{ condition: [{ min: 1 }], format: ['#'], index_handlers: [[]], string: '{0}% increased Attribute Requirements' }, { condition: [{ max: -1 }], format: ['#'], index_handlers: [['negate']], string: '{0}% reduced Attribute Requirements' }] },
    tr(['local_attack_speed_+%'], '{0}% increased Attack Speed'),
    { ids: ['local_minimum_added_physical_damage', 'local_maximum_added_physical_damage'], English: [{ condition: [{}, {}], format: ['#', '#'], index_handlers: [[], []], string: 'Adds {0} to {1} Physical Damage' }] }
  ];
  const files = {
    'index.json': opts.indexVersion ? { version: opts.indexVersion } : [{ type: 'directory', name: '.', contents: [{ type: 'directory', name: 'Art', contents: [{ type: 'directory', name: '2DItems', contents: [{ type: 'directory', name: 'Currency', contents: [{ type: 'file', name: 'CurrencyAddModToRare.webp' }] }] }] }] }, { type: 'report', directories: 4, files: 1 }],
    'base_items.json': base_items, 'mods.json': mods, 'mods_by_base.json': opts.modsByBase || {}, 'augments.json': {}, 'item_classes.json': { Boots: { name: 'Boots' }, Ring: { name: 'Rings' }, Bow: { name: 'Bows' }, StackableCurrency: { name: 'Stackable Currency' }, Omen: { name: 'Omen' } },
    'tags.json': ['boots', 'ring', 'bow'], 'tag_details.json': {}, 'stats_by_file.json': {}, 'cost_types.json': {}
  };
  if (opts.mutate) opts.mutate(files);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'poe2-fixture-'));
  const imp = path.join(dir, 'data', 'import'); fs.mkdirSync(path.join(imp, 'repoe'), { recursive: true });
  const manifestFiles = [];
  for (const [name, content] of Object.entries(files)) {
    if (opts.omit === name) continue;
    const buf = Buffer.from(JSON.stringify(content));
    fs.writeFileSync(path.join(imp, 'repoe', name), buf);
    manifestFiles.push({ source_name: 'RePoE PoE2 export', source_url: 'https://repoe-fork.github.io/poe2/' + name, file_name: 'repoe/' + name, file_size: buf.length, sha256: crypto.createHash('sha256').update(buf).digest('hex'), source_patch: '1.0.0.5.3' });
  }
  if (opts.corrupt) fs.appendFileSync(path.join(imp, 'repoe', opts.corrupt), ' ');
  fs.writeFileSync(path.join(imp, 'manifest.json'), '\uFEFF' + JSON.stringify({ game: 'poe2', dataset_version: '1.0.0.5.3', downloaded_at: '2026-12-18T17:00:00Z', completeness_status: 'repoe-complete', files: manifestFiles }));
  return dir;
}
module.exports = { fixture };
