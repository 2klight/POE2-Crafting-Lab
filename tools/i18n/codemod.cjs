const acorn = (() => { try { return require('acorn'); } catch (e) { return require('/opt/npm-tools/node_modules/acorn'); } })(); const walk = (() => { try { return require('acorn-walk'); } catch (e) { return require('/opt/npm-tools/node_modules/acorn-walk'); } })();
const fs = require('fs'); const CY = /[А-Яа-яЁё]/;
const HDR = "  const _T = s => (globalThis.PCL && globalThis.PCL.I18N ? globalThis.PCL.I18N.T(s) : s);\n";
for (const f of process.argv.slice(2)) {
  let src = fs.readFileSync(f, 'utf8');
  if (src.includes('const _T = s =>')) { console.log('skip', f); continue; }
  const ast = acorn.parse(src, { ecmaVersion: 'latest', sourceType: 'script' });
  const reps = [];
  walk.fullAncestor(ast, (node, st, anc) => {
    if (node.type !== 'Literal' || typeof node.value !== 'string' || !CY.test(node.value)) return;
    const parent = anc[anc.length - 2];
    if (parent && parent.type === 'Property' && parent.key === node && !parent.computed) return;
    if (parent && parent.type === 'CallExpression' && parent.callee.name === '_T') return;
    reps.push([node.start, node.end]);
  });
  reps.sort((a, b) => b[0] - a[0]);
  for (const [a, b] of reps) src = src.slice(0, a) + '_T(' + src.slice(a, b) + ')' + src.slice(b);
  src = src.replace("(function (root) {\n  'use strict';\n", "(function (root) {\n  'use strict';\n" + HDR);
  if (!src.includes(HDR)) throw new Error('header not inserted ' + f);
  fs.writeFileSync(f, src); console.log(f, reps.length);
}
