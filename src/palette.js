/*
 * The player's own colours (7.0.0): six picked colours → every design token of styles.css.
 *
 * A token is a family and a lightness step (--n06 … --n99 neutrals, --aLL accent, --g / --r / --b / --o / --p status colours).
 * The built-in themes follow one straight line: background → picked colour → text. The same line is used here, so a palette of six
 * colours gives the same steps between panels, borders and text — on a light background too.
 */
(function (root) {
  'use strict';
  const PCL = root.PCL = root.PCL || {};
  const TOKENS = "b:10,12,14,16,18,20,22,26,28,34,42,66,70,74,76,78,80,82,90 g:12,16,24,26,38,56,64,72,74,80 o:16,26,50,64,72,74 p:14,16,18,20,32,34,72,76,80,82 r:12,16,26,30,32,64,72,74,76 a:08,12,14,16,18,20,22,24,26,28,30,32,34,38,40,44,48,60,62,66,70,72,74,76,78 n:00,06,08,10,12,14,16,18,20,22,26,34,40,42,46,54,56,62,64,68,70,72,74,76,78,80,82,84,86,88,98,99"; // must list the tokens of styles.css (a test compares them)
  const KEYS = ['accent', 'bg', 'text', 'good', 'bad', 'info'];
  const MID = { a: 60, g: 64, r: 64, b: 70, o: 64, p: 72 };
  const FROM = { a: 'accent', g: 'good', r: 'bad', b: 'info' }, FIXED = { o: '#d9a56e', p: '#b69ad5' };
  const PRESETS = [
    { id: 'workshop', name: 'Workshop', c: { accent: '#67cc93', bg: '#0c1411', text: '#e0e4e2', good: '#89b99a', bad: '#da7b69', info: '#92b8d4' } },
    { id: 'gold', name: 'Exalted', c: { accent: '#e2b659', bg: '#12100b', text: '#ece7da', good: '#8fbf8b', bad: '#df7a66', info: '#8fb4d6' } },
    { id: 'crimson', name: 'Crimson', c: { accent: '#e8606a', bg: '#140c0e', text: '#ebe1e2', good: '#86bf98', bad: '#f08a5d', info: '#93b5dc' } },
    { id: 'abyss', name: 'Abyss', c: { accent: '#4fd6c4', bg: '#0a1216', text: '#dde8ea', good: '#8ccf8f', bad: '#e57f78', info: '#8db7ea' } },
    { id: 'violet', name: 'Ritual', c: { accent: '#a78bf0', bg: '#100d18', text: '#e6e2ee', good: '#86c39d', bad: '#e27d8c', info: '#86b8e4' } },
    { id: 'ice', name: 'Ice', c: { accent: '#6fb8f2', bg: '#0b1118', text: '#e0e6ee', good: '#85c2a2', bad: '#e2817a', info: '#a4b4f0' } },
    { id: 'light', name: 'Daylight', c: { accent: '#1f7a4d', bg: '#f1f3f0', text: '#1c2420', good: '#2c7a4b', bad: '#b23a2a', info: '#2a659c' } }
  ];
  const isHex = s => /^#[0-9a-f]{6}$/i.test(String(s || ''));
  const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  const hex = c => '#' + c.map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
  const mix = (a, b, t) => { const x = rgb(a), y = rgb(b); return hex(x.map((v, i) => v + (y[i] - v) * t)); };
  const lum = h => { const f = rgb(h).map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * f[0] + 0.7152 * f[1] + 0.0722 * f[2]; };
  const contrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  /** Unknown or broken fields fall back to the default palette. */
  const normal = c => { const out = {}; for (const k of KEYS) out[k] = c && isHex(c[k]) ? c[k].toLowerCase() : PRESETS[0].c[k]; return out; };
  const isLight = c => lum(c.bg) > 0.25;
  /** The two colours nobody picks (warnings, purple) still have to be readable on the chosen background. */
  const legible = (col, bg, edge) => { let v = col; for (let t = 0.1; contrast(v, bg) < 4 && t <= 1; t += 0.1) v = mix(col, edge, t); return v; };
  /** { '--n06': '#…', … } for the six colours. */
  function tokens(colors) {
    const c = normal(colors), out = {}, edge = isLight(c) ? '#000000' : '#ffffff';
    for (const part of TOKENS.split(' ')) {
      const [f, list] = part.split(':');
      for (const s of list.split(',')) {
        const L = Number(s); let v;
        if (f === 'n') v = L === 0 ? '#000000' : L >= 96 ? mix(c.text, edge, 0.85) : mix(c.bg, c.text, (L - 6) / 82);
        else { const col = FROM[f] ? c[FROM[f]] : legible(FIXED[f], c.bg, edge), m = MID[f]; v = L <= m ? mix(c.bg, col, Math.max(0.04, (L - 6) / (m - 6))) : mix(col, c.text, Math.min(1, (L - m) / (88 - m)) * 0.8); }
        out['--' + f + s] = v;
      }
    }
    return out;
  }
  /** What is hard to read: [{ key, ratio, need }]. */
  const NEED = { text: 7, accent: 3, good: 3, bad: 3, info: 3 };
  const problems = colors => { const c = normal(colors); return Object.keys(NEED).map(k => ({ key: k, ratio: contrast(c[k], c.bg), need: NEED[k] })).filter(x => x.ratio < x.need); };
  /** Moves unreadable colours towards white (dark background) or black (light one), as little as needed. */
  function fix(colors) {
    const c = normal(colors);
    for (const k of Object.keys(NEED)) { const to = contrast('#ffffff', c.bg) >= contrast('#000000', c.bg) ? '#ffffff' : '#000000', from = c[k]; for (let t = 0.05; contrast(c[k], c.bg) < NEED[k] && t <= 1.001; t += 0.05) c[k] = mix(from, to, Math.min(1, t)); }
    return c;
  }
  const hsl = (h, s, l) => { const f = n => { const k = (n + h / 30) % 12; return l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1)); }; return hex([f(0) * 255, f(8) * 255, f(4) * 255]); };
  /** A random palette that stays readable: one hue for the background, the accent near it or opposite to it. */
  function random(rnd) {
    const r = rnd || Math.random, h = Math.floor(r() * 360), a = (h + [0, 25, 150, 180, 210][Math.floor(r() * 5)]) % 360;
    return fix({ accent: hsl(a, 0.5 + r() * 0.25, 0.62), bg: hsl(h, 0.18 + r() * 0.2, 0.055 + r() * 0.03), text: hsl(h, 0.12, 0.89), good: '#86c39d', bad: '#e27f72', info: hsl((a + 200) % 360, 0.5, 0.73) });
  }
  const code = colors => { const c = normal(colors); return 'PCL-' + KEYS.map(k => c[k].slice(1)).join('-'); };
  const parse = s => { const m = /PCL-([0-9a-f]{6}(?:-[0-9a-f]{6}){5})\b/i.exec(String(s || '')); if (!m) return null; const v = m[1].split('-'), c = {}; KEYS.forEach((k, i) => { c[k] = '#' + v[i].toLowerCase(); }); return c; };
  PCL.Palette = { TOKENS, KEYS, PRESETS, isHex, rgb, hex, mix, contrast, normal, isLight, tokens, problems, fix, random, code, parse };
  if (typeof module !== 'undefined' && module.exports) module.exports = PCL.Palette;
})(typeof globalThis !== 'undefined' ? globalThis : this);
