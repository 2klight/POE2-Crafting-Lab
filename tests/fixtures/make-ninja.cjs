// Builds SYNTHETIC poe.ninja responses for tests. Same structure as the documented endpoints
// (https://poe.ninja/docs/api), but the numbers are invented test values — NOT market data.
const fs = require('fs'), path = require('path');
const out = path.join(__dirname, 'ninja');
const slug = s => s.toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
// [name, price in Divine] per type; league B has every price ×3 in Divine and 1 Divine = 10 Chaos instead of 20.
const T = {
  Currency: [['Divine Orb', 1], ['Chaos Orb', 0.05], ['Exalted Orb', 0.004], ['Regal Orb', 0.0035], ['Orb of Annulment', 0.25], ['Orb of Alchemy', 0.006],
    ['Orb of Transmutation', 0.0005], ['Orb of Augmentation', 0.0008], ['Vaal Orb', 0.01], ['Fracturing Orb', 0.9], ['Greater Exalted Orb', 0.02], ['Perfect Exalted Orb', 0.2],
    ['Greater Orb of Transmutation', 0.002], ["Hinekora's Lock", 30]],
  Ritual: [['Omen of Greater Exaltation', 0.035], ['Omen of Sinistral Exaltation', 0.03], ['Omen of Dextral Exaltation', 0.08], ['Omen of Sinistral Annulment', 3],
    ['Omen of Dextral Annulment', 3.1], ['Omen of Whittling', 2.7], ['Omen of Light', 9], ['Omen of Sinistral Erasure', 3.4], ['Omen of Dextral Erasure', 3.5],
    ['Omen of Sinistral Necromancy', 0.36], ['Omen of Dextral Necromancy', 0.11], ['Omen of Abyssal Echoes', 2.8], ['Omen of Sinistral Crystallisation', 0.17], ['Omen of Dextral Crystallisation', 0.35]],
  Essences: [['Greater Essence of the Body', 0.05], ['Essence of the Body', 0.01], ['Greater Essence of Insulation', 0.04], ['Greater Essence of Thawing', 0.04], ['Greater Essence of Grounding', 0.04]],
  Abyss: [['Preserved Rib', 0.2], ['Gnawed Rib', 0.05], ['Ancient Rib', 1.5], ['Preserved Jawbone', 0.15], ['Preserved Collarbone', 0.15]],
  Forgemarks: [['Incurable Hide', 0.5], ['Undying Hide', 2], ['Scarlet Hide', 0.1]],
  Breach: [['Flesh Catalyst', 0.05], ['Neural Catalyst', 0.02], ["Xoph's Catalyst", 0.03], ["Tul's Catalyst", 0.03], ["Esh's Catalyst", 0.03], ['Refined Flesh Catalyst', 0.2]]
};
function overview(type, league, k, chaosPerDiv) {
  const list = T[type].map(([n, v]) => [n, type === 'Currency' && n === 'Divine Orb' ? 1 : n === 'Chaos Orb' ? 1 / chaosPerDiv : v * k]);
  const items = list.map(([n]) => ({ id: slug(n), name: n, image: 'https://assets.poe.ninja/test/' + slug(n) + '.png', category: type, detailsId: slug(n) }));
  const lines = list.map(([n, v], i) => ({ id: slug(n), primaryValue: v, volumePrimaryValue: 100 + i, maxVolumeCurrency: 'chaos', maxVolumeRate: v * chaosPerDiv,
    sparkline: { totalChange: i % 2 ? -3.5 : 4.25, data: [null, 0, 1.5, 2, 3, 4.25] } }));
  return { core: { items: items.filter(i => ['divine-orb', 'exalted-orb', 'chaos-orb'].includes(i.id)), rates: { chaos: chaosPerDiv }, primary: 'divine', secondary: 'chaos' }, lines, items };
}
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, 'leagues.json'), JSON.stringify([{ id: 'Test League', name: 'Test League' }, { id: 'HC Test League', name: 'HC Test League' }, { id: 'Standard', name: 'Standard' }]));
for (const type of Object.keys(T)) {
  fs.writeFileSync(path.join(out, 'Test League.' + type + '.json'), JSON.stringify(overview(type, 'Test League', 1, 20)));
  fs.writeFileSync(path.join(out, 'Standard.' + type + '.json'), JSON.stringify(overview(type, 'Standard', 3, 10)));
}
// ids in real responses are short ('chaos', 'exalted', 'divine'); keep those for the three core currencies
for (const f of fs.readdirSync(out).filter(f => f.endsWith('.Currency.json'))) {
  const j = JSON.parse(fs.readFileSync(path.join(out, f)));
  const ren = { 'divine-orb': 'divine', 'chaos-orb': 'chaos', 'exalted-orb': 'exalted' };
  for (const a of [j.lines, j.items, j.core.items]) for (const x of a) if (ren[x.id]) x.id = ren[x.id];
  fs.writeFileSync(path.join(out, f), JSON.stringify(j));
}
console.log('fixtures written to', out);
