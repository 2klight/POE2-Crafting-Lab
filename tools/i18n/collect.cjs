const acorn = (() => { try { return require('acorn'); } catch (e) { return require('/opt/npm-tools/node_modules/acorn'); } })(); const walk = (() => { try { return require('acorn-walk'); } catch (e) { return require('/opt/npm-tools/node_modules/acorn-walk'); } })();
const fs = require('fs'); const CY = /[А-Яа-яЁё]/;
const keys = new Set();
for (const f of process.argv.slice(2)) {
  const src = fs.readFileSync(f, 'utf8');
  const ast = acorn.parse(src, { ecmaVersion: 'latest', sourceType: 'script' });
  walk.full(ast, node => { if (node.type === 'Literal' && typeof node.value === 'string' && CY.test(node.value)) keys.add(node.value); });
}
const cores = new Map();
for (const k of keys) { const c = k.trim(); if (!cores.has(c)) cores.set(c, []); cores.get(c).push(k); }
fs.writeFileSync('keys.json', JSON.stringify([...keys]));
fs.writeFileSync('cores.json', JSON.stringify([...cores.keys()]));
console.log('keys', keys.size, 'cores', cores.size);
