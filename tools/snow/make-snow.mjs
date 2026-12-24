// Draws the winter look (7.4.0) and writes src/snow.css. Everything is original vector art, still (no animation).
// Usage: node tools/snow/make-snow.mjs
// A cap of snow is three pictures in the background of a pseudo-element: left end, repeating middle, right end. So one drawing
// fits a button and a panel of any width. The middle is periodic, the ends follow the rounded corner and reach a few pixels
// over the middle: with border-image a hairline showed at the joint on screens scaled to 125% or 150%.
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const out = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'src', 'snow.css');
const rnd = seed => () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const n = v => String(Math.round(v * 10) / 10), smooth = t => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };
const uri = s => 'url("data:image/svg+xml,' + s.replace(/\s+/g, ' ').replace(/"/g, "'").replace(/%/g, '%25').replace(/#/g, '%23').replace(/</g, '%3C').replace(/>/g, '%3E') + '")';
/** A periodic wave 0..1 made of a few sines whose periods divide `m`. */
function wave(r, m, ks) { const p = ks.map(k => [k, r() * 6.283, .6 + r() * .4]), s = p.reduce((a, x) => a + x[2], 0); return x => .5 + p.reduce((a, [k, f, w]) => a + w * Math.sin(6.283 * k * x / m + f), 0) / (2 * s); }
const poly = (a, b) => 'M' + a.map(p => n(p[0]) + ' ' + n(p[1])).join('L') + 'L' + b.slice().reverse().map(p => n(p[0]) + ' ' + n(p[1])).join('L') + 'Z';

function cap({ seed, end, mid, up, down, radius, top, drip, ice = 0, drop = 0 }) {
  const r = rnd(seed), w = end * 2 + mid, hgt = wave(r, mid, top), dr = wave(r, mid, drip), H = up + down + (ice ? 12 : 0) + drop + 2;
  const env = x => smooth(Math.min(x, w - x) / (end * .8)), corner = x => { const d = radius - Math.min(x, w - x); return d > 0 ? radius - Math.sqrt(Math.max(0, radius * radius - d * d)) : 0; };
  const T = [], B = [], U = [], S = [], depth = x => down * (.16 + .84 * Math.pow(dr(x - end), 2.1));
  for (let x = 1; x <= w - 1; x += 1.5) { const e = up + Math.min(corner(x), radius * .7), k = env(x), t = e - .8 - (up - 1.4) * (.5 + .5 * hgt(x - end)) * (.18 + .82 * k), b = e + 1.2 + depth(x) * (.3 + .7 * k); T.push([x, t]); B.push([x, b]); U.push([x, b - 1.2 - (b - t) * .2]); S.push([x, b + 1.8]); }
  const ic = [], sp = [];
  if (ice) { // under the deepest drips of the middle part
    const spots = []; for (let x = end + 6; x < w - end - 6; x += 1.5) if (depth(x) > depth(x - 1.5) && depth(x) >= depth(x + 1.5)) spots.push(x);
    spots.sort((a, b) => depth(b) - depth(a)).slice(0, ice).forEach(x => { const y = up + depth(x) - 1, l = 7 + r() * 6, q = 1.5 + r() * .7; ic.push([x, `<path d='M${n(x - q)} ${n(y)}Q${n(x - q * .4)} ${n(y + l * .6)} ${n(x)} ${n(y + l)}Q${n(x + q * .4)} ${n(y + l * .6)} ${n(x + q)} ${n(y)}Z' fill='url(#i)'/>`]); });
  }
  for (let i = 0; i < w / 34; i++) { const x = end * .7 + r() * (w - end * 1.4), t = up - (up - 1.4) * (.5 + .5 * hgt(x - end)) * env(x); sp.push([x, `<circle cx='${n(x)}' cy='${n(t + 2 + r() * 3)}' r='${n(.5 + r() * .4)}' fill='#fff'/>`]); }
  // one slice of the drawing, x0..x1; outlines run a little past it, the viewBox cuts them
  const part = (x0, x1) => { const f = a => a.filter(q => q[0] > x0 - 3 && q[0] < x1 + 3), g = a => a.filter(q => q[0] > x0 - 3 && q[0] < x1 + 3).map(q => q[1]).join('');
    return uri(`<svg xmlns='http://www.w3.org/2000/svg' width='${x1 - x0}' height='${H}' viewBox='${x0} 0 ${x1 - x0} ${H}' preserveAspectRatio='none'><defs><linearGradient id='g' gradientUnits='userSpaceOnUse' x1='0' y1='0' x2='0' y2='${up + down}'><stop offset='0' stop-color='#fff'/><stop offset='.45' stop-color='#eef5fb'/><stop offset='1' stop-color='#bcd3e6'/></linearGradient><linearGradient id='i' x1='0' y1='0' x2='0' y2='1'><stop offset='0' stop-color='#d5e6f3'/><stop offset='1' stop-color='#a9cbe4' stop-opacity='.35'/></linearGradient></defs><path d='${poly(f(B).map(q => [q[0], q[1] - 1]), f(S))}' fill='#04090c' opacity='.34'/>${g(ic)}<path d='${poly(f(T), f(B))}' fill='url(#g)'/><path d='${poly(f(U), f(B))}' fill='#8fb2d0' opacity='.5'/>${g(sp)}</svg>`); };
  const lap = Math.min(4, end / 4);
  return { left: part(0, end + lap), mid: part(end, end + mid), right: part(w - end - lap, w), H, end, lap, m: mid, up };
}
/** Snow on a round socket: a crescent along the top of the circle. */
function round({ seed, from = -62, to = 58, up = 11, down = 12 }) {
  const r = rnd(seed), hw = wave(r, 360, [5, 8, 13]), dw = wave(r, 360, [9, 14, 21]), T = [], B = [], U = [], S = [], at = (a, q) => [60 + q * Math.sin(a * Math.PI / 180), 60 - q * Math.cos(a * Math.PI / 180)];
  for (let a = from; a <= to; a += 2) { const k = smooth(Math.min(a - from, to - a) / 26), o = 50.5 + up * (.55 + .45 * hw(a)) * k, i = 49 - 1.5 - down * (.2 + .8 * Math.pow(dw(a), 1.7)) * (.12 + .88 * k); T.push(at(a, o)); B.push(at(a, i)); U.push(at(a, i + 3 * k + .6)); S.push(at(a, i - 2.4)); }
  return uri(`<svg xmlns='http://www.w3.org/2000/svg' width='120' height='120' viewBox='0 0 120 120'><defs><linearGradient id='g' x1='0' y1='0' x2='0' y2='1'><stop offset='0' stop-color='#fff'/><stop offset='.5' stop-color='#edf4fa'/><stop offset='1' stop-color='#b5cee3'/></linearGradient></defs><path d='${poly(T, S)}' fill='#04090c' opacity='.34'/><path d='${poly(T, B)}' fill='url(#g)'/><path d='${poly(U, B)}' fill='#8fb2d0' opacity='.5'/></svg>`);
}
/** A string of small lights for the line under the header; the pattern repeats every 264 px. */
function lights() {
  const W = 264, sag = 9, cols = ['#ffcf6b', '#e4574f', '#6fc6ff', '#5fd08c'], step = W / 4; let wire = '', bulbs = '';
  for (let i = 0; i < 4; i++) {
    const x0 = i * step; wire += `M${n(x0)} 3Q${n(x0 + step / 2)} ${3 + sag * 2} ${n(x0 + step)} 3`;
    for (const [k, c] of [[.25, cols[(i * 2) % 4]], [.75, cols[(i * 2 + 1) % 4]]]) { const x = x0 + step * k, y = 3 + sag * 4 * k * (1 - k); bulbs += `<circle cx='${n(x)}' cy='${n(y + 6)}' r='9' fill='${c}' opacity='.13'/><circle cx='${n(x)}' cy='${n(y + 6)}' r='5.5' fill='${c}' opacity='.2'/><rect x='${n(x - 1.4)}' y='${n(y - .4)}' width='2.8' height='3.2' rx='.8' fill='#3b4a43'/><path d='M${n(x)} ${n(y + 10.2)}C${n(x - 3.6)} ${n(y + 7.4)} ${n(x - 2.7)} ${n(y + 2.6)} ${n(x)} ${n(y + 2.6)}C${n(x + 2.7)} ${n(y + 2.6)} ${n(x + 3.6)} ${n(y + 7.4)} ${n(x)} ${n(y + 10.2)}Z' fill='${c}'/><ellipse cx='${n(x - .9)}' cy='${n(y + 5)}' rx='.7' ry='1.3' fill='#fff' opacity='.75'/>`; }
  }
  return uri(`<svg xmlns='http://www.w3.org/2000/svg' width='${W}' height='28' viewBox='0 0 ${W} 28'><path d='${wire}' fill='none' stroke='#2f4a3c' stroke-width='1.5'/>${bulbs}</svg>`);
}
/** Still flakes on the page background, tile 640 x 560. */
function flakes() {
  const r = rnd(77); let s = '';
  for (let i = 0; i < 40; i++) { const x = r() * 640, y = r() * 560, q = .7 + r() * r() * 2.6; s += `<circle cx='${n(x)}' cy='${n(y)}' r='${n(q)}' opacity='${n(.1 + r() * .22) || '.1'}'/>`; }
  return uri(`<svg xmlns='http://www.w3.org/2000/svg' width='640' height='560' viewBox='0 0 640 560'><g fill='#dcebf7'>${s}</g></svg>`);
}
/** Night drifts with firs along the bottom of the window. Dim on purpose: menu and footer text can lie on top of them. */
function drifts() {
  const r = rnd(5), W = 1920, H = 230, a = wave(r, W, [2, 3, 5]), b = wave(r, W, [1, 3, 4]), hill = (f, base, amp) => { let d = `M0 ${H}`; for (let x = 0; x <= W; x += 16) d += `L${x} ${n(base - amp * f(x))}`; return d + `L${W} ${H}Z`; };
  const fir = (x, y, h) => { let g = '', w = h * .5; const L = 4; for (let i = L - 1; i >= 0; i--) { const t = y - h + h * .9 * i / L, bh = h * .38, bw = w * (i + 1.35) / L / 2 * 1.35, by = t + bh; g += `<path d='M${n(x)} ${n(t)}Q${n(x + bw * .35)} ${n(t + bh * .6)} ${n(x + bw)} ${n(by)}Q${n(x)} ${n(by - bh * .2)} ${n(x - bw)} ${n(by)}Q${n(x - bw * .35)} ${n(t + bh * .6)} ${n(x)} ${n(t)}Z' fill='#16302a'/><path d='M${n(x)} ${n(t)}Q${n(x + bw * .33)} ${n(t + bh * .55)} ${n(x + bw * .8)} ${n(by - bh * .16)}Q${n(x + bw * .3)} ${n(by - bh * .42)} ${n(x)} ${n(by - bh * .3)}Q${n(x - bw * .3)} ${n(by - bh * .45)} ${n(x - bw * .62)} ${n(by - bh * .26)}Q${n(x - bw * .3)} ${n(t + bh * .5)} ${n(x)} ${n(t)}Z' fill='#7f9fb5' opacity='.62'/>`; } return g; };
  let back = '', front = ''; for (let i = 0; i < 15; i++) { const x = r() * W; back += fir(x, 158 - 42 * a(x) + 6, 44 + r() * 34); } for (const x of [90, 214, 318, 1010, 1540, 1668, 1838]) front += fir(x, 200 - 46 * b(x) + 8, 78 + r() * 52);
  return uri(`<svg xmlns='http://www.w3.org/2000/svg' width='${W}' height='${H}' viewBox='0 0 ${W} ${H}'><defs><linearGradient id='a' x1='0' y1='0' x2='0' y2='1'><stop offset='0' stop-color='#8fb0c6' stop-opacity='.3'/><stop offset='1' stop-color='#4d6a7c' stop-opacity='.1'/></linearGradient><linearGradient id='b' x1='0' y1='0' x2='0' y2='1'><stop offset='0' stop-color='#a9c6d9' stop-opacity='.42'/><stop offset='1' stop-color='#5b7b8f' stop-opacity='.22'/></linearGradient></defs><g opacity='.5'>${back}</g><path d='${hill(a, 158, 42)}' fill='url(#a)'/><g opacity='.8'>${front}</g><path d='${hill(b, 200, 46)}' fill='url(#b)'/></svg>`);
}
/** A knitted red hat for the round logo. */
const hat = uri(`<svg xmlns='http://www.w3.org/2000/svg' width='64' height='48' viewBox='0 0 64 48'><defs><linearGradient id='r' x1='0' y1='0' x2='1' y2='1'><stop offset='0' stop-color='#e5554d'/><stop offset='1' stop-color='#98241f'/></linearGradient><linearGradient id='w' x1='0' y1='0' x2='0' y2='1'><stop offset='0' stop-color='#fff'/><stop offset='1' stop-color='#c3d6e6'/></linearGradient></defs><path d='M8 36C12 18 25 5 39 7c9 1 15 9 17 21-4-5-8-8-12-8 5 5 7 10 8 16z' fill='url(#r)'/><path d='M14 32C19 20 27 12 36 10c-6 7-9 14-10 22z' fill='#fff' opacity='.12'/><path d='M5 38c-2-6 3-8 7-7 6-3 12-2 17-1 7-2 14-1 20 1 5-2 9 3 6 8-2 5-7 5-11 4-6 2-12 2-17 1-6 1-11 1-15-1-4 1-6-2-7-5z' fill='url(#w)'/><circle cx='57' cy='30' r='6.2' fill='url(#w)'/><circle cx='55.3' cy='28' r='2' fill='#fff'/></svg>`);

const panel = [cap({ seed: 11, end: 46, mid: 336, up: 11, down: 9, radius: 12, top: [2, 3, 5, 7], drip: [4, 7, 11], ice: 4 }), cap({ seed: 29, end: 46, mid: 288, up: 11, down: 9, radius: 12, top: [2, 3, 5], drip: [3, 7, 10], ice: 3 }), cap({ seed: 53, end: 46, mid: 312, up: 11, down: 9, radius: 12, top: [1, 3, 4, 7], drip: [5, 6, 11], ice: 5 })];
const btn = [cap({ seed: 7, end: 20, mid: 72, up: 7, down: 5, radius: 8, top: [1, 2, 3], drip: [2, 3, 5] }), cap({ seed: 19, end: 20, mid: 84, up: 7, down: 5, radius: 8, top: [1, 2, 3], drip: [2, 4, 5] }), cap({ seed: 41, end: 20, mid: 66, up: 7, down: 5, radius: 8, top: [1, 2], drip: [1, 3, 4] })];
const mini = [cap({ seed: 8, end: 15, mid: 38, up: 6, down: 4.5, radius: 7, top: [1], drip: [1, 2] }), cap({ seed: 31, end: 15, mid: 44, up: 6, down: 4.5, radius: 7, top: [1, 2], drip: [2] })];
const pill = cap({ seed: 62, end: 30, mid: 64, up: 7, down: 4.5, radius: 18, top: [1, 2], drip: [2, 3], drop: 12 });
const key = [cap({ seed: 4, end: 11, mid: 20, up: 6, down: 4.5, radius: 6, top: [1], drip: [1] }), cap({ seed: 15, end: 11, mid: 24, up: 6, down: 4.5, radius: 6, top: [1], drip: [1] })];
const vars = c => `height:${c.H}px;top:${-c.up - 1}px;padding:0 ${c.end}px;background:${c.left} left top/${c.end + c.lap}px ${c.H}px no-repeat border-box,${c.right} right top/${c.end + c.lap}px ${c.H}px no-repeat border-box,${c.mid} left top/${c.m}px ${c.H}px round no-repeat content-box`;
const S = 'html[data-snow]';
writeFileSync(out, `/* Winter look (7.4.0), generated by tools/snow/make-snow.mjs. Still pictures only; on or off: Settings, "Snow". */
${S} .card,${S} .workspace{overflow-x:clip;overflow-y:visible;overflow-clip-margin:4px}
:where(${S}) :where(.btn,.pricechip,.langsel,.nbsock,.top .mark,.nbkeys kbd,.card,.workspace){position:relative}
@media (min-width:1001px){${S} .appgrid>.col:first-child{top:56px;padding:14px 3px 0;margin:-14px -3px 0}}
${S} .card::before,${S} .workspace::before,${S} .btn:not(.round):not(.iconbtn)::before,${S} .pricechip::before,${S} .langsel::before,${S} .nbkeys kbd::before{content:'';position:absolute;left:-2px;right:-2px;box-sizing:border-box;pointer-events:none;z-index:2;animation:none}
${S} .card::before{${vars(panel[0])}}
${S} .workspace::before,${S} .col>.card:nth-child(even)::before{${vars(panel[1])}}
${S} .col>.card:nth-child(3n)::before{${vars(panel[2])}}
${S} .btn:not(.round):not(.iconbtn)::before{${vars(btn[0])}}
${S} .btn.primary:not(.round):not(.iconbtn)::before{${vars(btn[1])}}
${S} .btn.mini:not(.round):not(.iconbtn)::before,${S} .setfoot .btn:not(.round):not(.iconbtn)::before{${vars(mini[0])}}
${S} .btn.ghost:not(.round):not(.iconbtn)::before,${S} .langsel::before{${vars(mini[1])}}
${S} .nbkeys kbd::before{${vars(key[0])}}
${S} .nbkeys kbd:nth-of-type(even)::before{${vars(key[1])}}
${S} .pricechip::before{${vars(pill)};left:-1px;right:-1px}
${S} .langsel::before{left:5px}
${S} .workspace{scroll-margin-top:120px}
${S} .nbpane>.card::before,${S} .card.hidden::before,${S} dialog .card::before{content:none}
${S} .nbsock::after,${S} .iconbtn.round::before{content:'';position:absolute;inset:-10%;background:${round({ seed: 3 })} center/100% 100% no-repeat;pointer-events:none;z-index:2}
${S} .nbnode:nth-child(even) .nbsock::after,${S} .iconbtn.round:nth-of-type(even)::before{background-image:${round({ seed: 23, from: -54, to: 66 })}}
${S} .top .mark::after{content:'';position:absolute;width:44px;height:33px;left:9px;top:-15px;transform:rotate(14deg);background:${hat} center/contain no-repeat;pointer-events:none;z-index:3}
${S}[data-ui=old] .top .mark::after{width:36px;height:27px;left:10px;top:-9px}
${S} .top{margin-bottom:26px}
${S} .top::after{content:none}
${S} .top::before{content:'';position:absolute;left:0;right:0;top:calc(100% - 3px);height:28px;background:${lights()} center top/264px 28px repeat-x;pointer-events:none;z-index:3}
${S} body::before{content:'';position:fixed;inset:0;z-index:-1;pointer-events:none;background:${drifts()} center bottom/max(100%,1500px) auto no-repeat,${flakes()} 0 0/640px 560px}
@media print{${S} body::before,${S} .top::before,${S} .card::before,${S} .btn::before{content:none!important}}
`);
console.log('src/snow.css written');
export { panel, btn, mini, pill, key, vars, round, lights, flakes, drifts, hat, cap };
