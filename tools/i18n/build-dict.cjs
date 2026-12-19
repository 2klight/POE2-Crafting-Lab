const fs = require('fs');
const cores = require('./cores.json'), keys = require('./keys.json');
let tr = []; for (let i = 0; i <= 5; i++) tr = tr.concat(JSON.parse(fs.readFileSync('tr-' + i + '.json', 'utf8')));
const extra = fs.existsSync('extra.json') ? JSON.parse(fs.readFileSync('extra.json', 'utf8')) : {};
if (tr.length !== cores.length) { console.error('count mismatch', tr.length, cores.length); process.exit(1); }
const byCore = new Map(cores.map((c, i) => [c, tr[i]]));
const tags = s => (s.match(/<\/?[a-z0-9]+|\b(?:id|class|data-[a-z]+|for|name|value|type)="[^"]*"/gi) || []).join('|');
const dict = {}; const problems = [];
const add = (k, uk, en) => {
  const lead = k.match(/^\s*/)[0], trail = k.match(/\s*$/)[0];
  dict[k] = [lead + uk.trim() + trail, lead + en.trim() + trail];
  if (tags(k) !== tags(uk) || tags(k) !== tags(en)) problems.push(k.slice(0, 80));
  if (/[ыэъё]/i.test(uk)) problems.push('RU letters in uk: ' + uk.slice(0, 60));
  if (/[А-Яа-яІіЇїЄє]/.test(en)) problems.push('Cyrillic in en: ' + en.slice(0, 60));
};
for (const k of keys) { const t = byCore.get(k.trim()); add(k, t[0], t[1]); }
for (const [k, v] of Object.entries(extra)) add(k, v[0], v[1]);
if (problems.length) { console.error(problems.join('\n')); process.exit(1); }
fs.writeFileSync(require('path').join(__dirname, '..', '..', 'src', 'i18n-dict.js'), '/* GENERATED from tools/i18n — Russian source key → [uk, en]. Edit tools/i18n/tr-*.json and rebuild. */\n(function (root) { (root.PCL = root.PCL || {}).I18N_DICT = ' + JSON.stringify(dict).replace(/</g, '\\u003c') + '; })(typeof globalThis !== \'undefined\' ? globalThis : this);\n');
console.log('dict entries', Object.keys(dict).length);
