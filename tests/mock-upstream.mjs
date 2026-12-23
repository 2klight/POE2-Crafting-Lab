// Mock of poe.ninja + RePoE for browser tests: serves tests/fixtures/ninja/* (synthetic) and, optionally, a RePoE folder.
// Usage: node tests/mock-upstream.mjs <port> [repoeDir]   ·   GET /__down?on=1 switches it into outage mode.
import http from 'node:http';
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = dirname(fileURLToPath(import.meta.url));
const port = Number(process.argv[2] || 47690), repoe = process.argv[3] || null;
let down = false;
http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  if (u.pathname === '/__down') { down = u.searchParams.get('on') === '1'; res.end('ok'); return; }
  if (down) { res.writeHead(503); res.end('down'); return; }
  // official trade site (price check): stats / static / leagues / search / fetch, with GGG-style rate-limit headers
  if (u.pathname.startsWith('/api/trade2/')) {
    const send = j => { res.writeHead(200, { 'Content-Type': 'application/json', 'X-Rate-Limit-Rules': 'Ip', 'X-Rate-Limit-Ip': '5:10:60', 'X-Rate-Limit-Ip-State': '1:10:0' }); res.end(JSON.stringify(j)); };
    const E = (id, text) => ({ id, text });
    if (u.pathname === '/api/trade2/data/stats') return send({ result: [ // texts as the live site serves them (2026-12-21): no '+' sign, with pseudo totals
      { id: 'pseudo', label: 'Pseudo', entries: [E('pseudo.pseudo_total_elemental_resistance', '+#% total Elemental Resistance'), E('pseudo.pseudo_total_chaos_resistance', '+#% total to Chaos Resistance'), E('pseudo.pseudo_total_life', '+# total maximum Life'), E('pseudo.pseudo_total_attributes', '+# total to Attributes'), E('pseudo.pseudo_total_mana', '+# total maximum Mana')] },
      { id: 'explicit', label: 'Explicit', entries: [E('explicit.stat_life', '# to maximum Life'), E('explicit.stat_ar_pct', '#% increased Armour (Local)'), E('explicit.stat_ar_flat', '# to Armour (Local)'), E('explicit.stat_ms', '#% increased Movement Speed'), E('explicit.stat_ar_flat_g', '# to Armour'), E('explicit.stat_cold', '#% to Cold Resistance'), E('explicit.stat_fire', '#% to Fire Resistance'), E('explicit.stat_light', '#% to Lightning Resistance')] }] });
    if (u.pathname === '/api/trade2/data/static') return send({ result: [{ id: 'Currency', entries: [{ id: 'divine', text: 'Divine Orb' }, { id: 'exalted', text: 'Exalted Orb' }] }] });
    if (u.pathname === '/api/trade2/data/leagues') return send({ result: [{ id: 'Test League', realm: 'poe2', text: 'Test League' }, { id: 'Standard', realm: 'poe2', text: 'Standard' }] });
    if (u.pathname.startsWith('/api/trade2/search/poe2/') && req.method === 'POST') { globalThis.__searches = (globalThis.__searches || 0) + 1; let body = ''; req.on('data', c => { body += c; }); req.on('end', () => { globalThis.__lastQuery = body; const rar = /"rarity":\{"option":"(magic|normal)"/.exec(body); // crafting bases are cheap and have their own search ids
      send({ id: rar ? (rar[1] === 'magic' ? 'MAGICBASE' : 'WHITEBASE') : 'H4sIAAAAAAAAA41Q0Q6CMAz8FdNnQkSEAI9-gq-GkAkiNpkDt04IZP_uJjHBxAf71F7vrpfOYFiwNVDNMlxMg4IKDLZWi7NEcBHwNKLHjuJxoQ43B5QM0VvIRaf5sxeq83BPklEvC-o8jM9RUkscB0GTJWW5z4vMMzsy4YLn9ElajOAupMUQ40o-Q1I4F_30SNNdVhTpdpf_4ZLFpXO1q', result: ['a'.repeat(64), 'b'.repeat(64), 'c'.repeat(64)], total: 23 }); }); return; }
    if (u.pathname.startsWith('/api/trade2/fetch/') && /BASE$/.test(u.searchParams.get('query') || '')) { const amount = u.searchParams.get('query') === 'MAGICBASE' ? globalThis.__base || 90 : 0.1; return send({ result: [0, 1, 2].map(() => ({ listing: { price: { type: '~price', amount, currency: 'chaos' } } })) }); }
    if (u.pathname.startsWith('/api/trade2/fetch/') && globalThis.__rich) { // 7.3.0: listings with sellers, mods and properties
      const it = (life, fire, cold, light, ar) => ({ baseType: 'Rusted Cuirass', ilvl: 82, explicitMods: [{ description: '+' + life + ' to maximum [Life|Life]', hash: 'x' }, '+' + fire + '% to [Resistances|Fire Resistance]', '+' + cold + '% to [Resistances|Cold Resistance]', '+' + light + '% to [Resistances|Lightning Resistance]'], implicitMods: [], extended: { ar } });
      const row = (n, seller, amount, currency, days, item) => ({ id: 'id' + n, listing: { indexed: new Date(Date.now() - days * 86400000).toISOString(), account: { name: seller }, price: { type: '~price', amount, currency } }, item });
      return send({ result: [row(1, 'bait', 1, 'chaos', 1, it(195, 44, 44, 40, 1500)), row(2, 'a', 2, 'divine', 0.2, it(190, 44, 40, 40, 1450)), row(3, 'a', 2.1, 'divine', 0.2, it(190, 44, 40, 40, 1450)), row(4, 'b', 2.5, 'divine', 1, it(205, 45, 45, 45, 1500)), row(5, 'c', 3, 'divine', 2, it(200, 45, 45, 40, 1600)), row(6, 'd', 3.2, 'divine', 3, it(210, 20, 45, 20, 1600)), row(7, 'e', 4, 'divine', 0.1, it(214, 45, 45, 45, 1700))] });
    }
    if (u.pathname.startsWith('/api/trade2/fetch/')) return send({ result: [{ listing: { indexed: '2026-12-19T10:00:00Z', price: { type: '~price', amount: 2, currency: 'divine' } } }, { listing: { price: { type: '~price', amount: 3, currency: 'divine' } } }, { listing: { price: { type: '~price', amount: 4, currency: 'divine' } } }] });
    if (u.pathname === '/api/trade2/__count') return send({ searches: globalThis.__searches || 0 });
  }
  if (u.pathname === '/__rich') { globalThis.__rich = u.searchParams.get('on') === '1'; res.end('ok'); return; }
  if (u.pathname === '/__base') { globalThis.__base = Number(u.searchParams.get('chaos')); res.end('ok'); return; }
  if (u.pathname === '/__tradecount') { res.end(String(globalThis.__searches || 0)); return; }
  if (u.pathname === '/__tradelast') { res.end(globalThis.__lastQuery || '{}'); return; }
  let file = null;
  if (u.pathname === '/poe2/api/economy/leagues') file = join(here, 'fixtures', 'ninja', 'leagues.json');
  else if (u.pathname === '/poe2/api/economy/exchange/current/overview') file = join(here, 'fixtures', 'ninja', u.searchParams.get('league') + '.' + u.searchParams.get('type') + '.json');
  else if (repoe && u.pathname.startsWith('/repoe/')) file = join(repoe, u.pathname.slice(7));
  if (!file || !existsSync(file)) { res.writeHead(404); res.end('{}'); return; }
  const body = readFileSync(file);
  const etag = '"' + body.length + '"';
  if (req.headers['if-none-match'] === etag) { res.writeHead(304); res.end(); return; }
  res.writeHead(200, { 'Content-Type': 'application/json', ETag: etag });
  res.end(body);
}).listen(port, '127.0.0.1', () => console.log('mock upstream on', port));
