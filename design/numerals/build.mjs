// Builds the numeral specimen: node design/numerals/build.mjs
// Writes glyphs.json (every glyph as a path, with its advance width) and
// specimen.html (one self-contained page: inline SVG and CSS, no requests).
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { glyphContours, toD, WIDE } from './geom.mjs';
import { A1, A2, A3, A_slash, A_style } from './dir-a.mjs';
import { B1, B_slash } from './dir-b.mjs';
import { C1, C_slash } from './dir-c.mjs';
import { D1, D_slash } from './dir-d.mjs';
import { A_tensX, A_tensO, C_tensX, A_pairs1, A_pairs2 } from './lig.mjs';
import { E1, E2, E3, E_slash, E_styles, E_style, E_pairs1, E_pairs2, E_tensO } from './dir-e.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const FR = WIDE;
const advOf = (advS = 100) => Math.round((advS * FR.sx + (FR.adv - 100 * FR.sx)) * 10) / 10;
const SPACE = 46;
const VB_Y = 28, VB_H = 104; // the band the figures live in (35 to 128), with a little air

// ---- the glyphs ----------------------------------------------------------
const glyphs = {}; // id -> { d, hw, adv }
function addGlyph(id, strokes, style = {}, advS = 100) {
  const main = toD(glyphContours(strokes, { ...style, frame: FR, layer: 'main' }));
  const hwC = glyphContours(strokes, { frame: FR, layer: 'hw' });
  glyphs[id] = { d: main, adv: advOf(advS), ...(hwC.length ? { hw: toD(hwC) } : {}) };
}

const DIRS = [
  {
    key: 'E', name: 'Parallel strokes', sets: { 1: E1, 2: E2, 3: E3 }, slash: E_slash, style: E_style, styles: E_styles,
    intent: 'After Zen Dots and its long parallel strokes: every figure is built from long bars at three heights (top, middle, base) joined by short uprights, the way 二 and 三 are built. Wide, heavy and square-shouldered. The three alternate sets draw the same figures three ways: joined with tight round corners, written stroke by stroke with blade-cut ends, and cut through by one blade stroke.',
    read: 'Highest, with D. The long bars and big square counters are what make Zen Dots read at speed, and they survive at HUD size. The one figure to watch is 8 against 0: the zero carries a diagonal so the two never meet.',
  },
  {
    key: 'A', name: 'Blade radicals', sets: { 1: A1, 2: A2, 3: A3 }, slash: A_slash, style: A_style,
    intent: 'Each figure is written stroke by stroke, like a character: heavy entries, blade-cut ends, a Ming-style serif on the horizontals, small gaps where strokes meet, and one blade cut through every figure at the same height and angle, so a whole number reads as one slashed sign.',
    read: 'High. The Western figure is intact; the cut and the serifs are details that fall away at HUD size and leave a clean, wide figure.',
  },
  {
    key: 'B', name: 'Neon tube', sets: { 1: B1 }, slash: B_slash, style: {},
    intent: 'Bent from one or two lengths of glass tube, like the signs over the road: constant bore, round bends, a blacked-out gap wherever the tube has to jump, and dark hardware in front (electrode collars at the ends, clips holding it off the board).',
    read: 'High at hologram size, where the glow fills the gaps. Medium in the HUD: the clips and collars become clutter below about 20 px, so the HUD would draw the glass only.',
  },
  {
    key: 'C', name: 'Kanji blend', sets: { 1: C1 }, slash: C_slash, style: {},
    intent: 'Each figure borrows the Chinese numeral where the two can share strokes: 2 is 二 joined by a diagonal, 3 is 三 closed by a spine, 5 is 五, 7 is 七, 0 is 〇, and the round tens can carry 十. Drawn as a heavy gothic with every corner cut at 45°, so it looks machine-made.',
    read: 'Medium. 2, 3, 4, 5 and 7 read at once (and twice over for a Chinese or Japanese reader); 6, 8 and 9 take a beat, and the round 〇 is closer to a letter O than to a figure.',
  },
  {
    key: 'D', name: 'Circuit trace', sets: { 1: D1 }, slash: D_slash, style: {},
    intent: 'Each figure is a track on a circuit board: one width, 45° turns only, every free end on a drilled pad, every branch on a solder joint, and a diagonal track through the zero.',
    read: 'Highest, with E. The plainest shapes, and the pads shrink to dots that still help: they mark where each figure starts and ends.',
  },
];

for (const dir of DIRS) {
  for (const [v, set] of Object.entries(dir.sets)) {
    for (let d = 0; d <= 9; d++) addGlyph(`${dir.key}${v}-${d}`, set[d], dir.styles ? dir.styles[v] : dir.style);
  }
  addGlyph(`${dir.key}-slash`, dir.slash, dir.style, 80);
}
const LIGS = [
  { key: 'P3', set: E_pairs1, style: {}, dir: 'E', title: 'Two-digit primes as one sign, joined (E, alternates 1)' },
  { key: 'P4', set: E_pairs2, style: {}, dir: 'E', title: 'Two-digit primes as one sign, written (E, alternates 2)' },
  { key: 'T4', set: E_tensO, style: {}, dir: 'E', title: 'Round tens with a tucked zero (direction E)' },
  { key: 'T1', set: A_tensX, style: A_style, dir: 'A', title: 'Round tens with 十 (direction A)' },
  { key: 'T2', set: A_tensO, style: A_style, dir: 'A', title: 'Round tens with a tucked zero (direction A)' },
  { key: 'T3', set: C_tensX, style: {}, dir: 'C', title: 'Round tens with 十 (direction C)' },
  { key: 'P1', set: A_pairs1, style: A_style, dir: 'A', title: 'Two-digit primes as one sign, round hand (A, alternates 1)' },
  { key: 'P2', set: A_pairs2, style: A_style, dir: 'A', title: 'Two-digit primes as one sign, square hand (A, alternates 2)' },
];
for (const L of LIGS) for (const [n, g] of Object.entries(L.set)) addGlyph(`${L.key}-${n}`, g.strokes, L.style, g.adv);

// ---- glyphs.json ---------------------------------------------------------
const data = {
  about: 'Night Factor bespoke numerals, specimen 1 (2026-12-05). Paths are SVG path data on a 140-unit-high grid, y down, baseline y = 128, figures from y = 35 to 128. Contours overlap and wind clockwise (holes anticlockwise): fill with the nonzero rule, and remove overlaps before making a font. "hw" is the neon hardware layer, drawn dark in front of the glass.',
  grid: { height: 140, baseline: 128, figureTop: 35.2, space: SPACE },
  directions: {},
  ligatures: {},
};
for (const dir of DIRS) {
  const sets = {};
  for (const v of Object.keys(dir.sets)) {
    const g = {};
    for (let d = 0; d <= 9; d++) g[d] = glyphs[`${dir.key}${v}-${d}`];
    sets[`alternates ${v}`] = g;
  }
  data.directions[dir.key] = { name: dir.name, ...sets, '/': glyphs[`${dir.key}-slash`] };
}
for (const L of LIGS) {
  const g = {};
  for (const n of Object.keys(L.set)) g[n] = glyphs[`${L.key}-${n}`];
  data.ligatures[L.key] = { title: L.title, glyphs: g };
}
fs.writeFileSync(join(here, 'glyphs.json'), JSON.stringify(data, null, 1) + '\n');

// ---- page helpers ----------------------------------------------------------
const symbols = Object.entries(glyphs).map(([id, g]) =>
  `<symbol id="g-${id}" viewBox="0 ${VB_Y} ${g.adv} ${VB_H}"><path d="${g.d}"/></symbol>` +
  (g.hw ? `<symbol id="h-${id}" viewBox="0 ${VB_Y} ${g.adv} ${VB_H}"><path d="${g.hw}"/></symbol>` : ''),
).join('\n');

/** Lay out a string as glyph ids: digits, '/', spaces; pairs/tens ligatures when given. */
function layout(dirKey, str, { v = 1, alt = null, lig = null } = {}) {
  const out = [];
  let i = 0, k = 0;
  while (i < str.length) {
    const c = str[i];
    if (lig && /\d\d/.test(str.slice(i, i + 2)) && !/\d/.test(str[i + 2] || '') && (i === 0 || !/\d/.test(str[i - 1])) && glyphs[`${lig}-${str.slice(i, i + 2)}`]) {
      out.push({ id: `${lig}-${str.slice(i, i + 2)}` }); i += 2; continue;
    }
    if (c === ' ') out.push({ space: true });
    else if (c === '/') out.push({ id: `${dirKey}-slash` });
    else {
      const vv = alt ? alt[k % alt.length] : v; k++;
      out.push({ id: `${dirKey}${vv}-${c}` });
    }
    i++;
  }
  return out;
}
/** SVG <use> elements for a laid-out run, h = height of the figure band in user units. */
function uses(run, x, y, h, track = 0) {
  const k = h / VB_H;
  let s = '', cx = x;
  for (const g of run) {
    if (g.space) { cx += SPACE * k; continue; }
    const G = glyphs[g.id];
    s += `<use href="#g-${g.id}" x="${r(cx)}" y="${r(y)}" width="${r(G.adv * k)}" height="${r(h)}"/>`;
    cx += (G.adv + track) * k;
  }
  return { s, w: cx - x };
}
function hwUses(run, x, y, h, track = 0) {
  const k = h / VB_H;
  let s = '', cx = x;
  for (const g of run) {
    if (g.space) { cx += SPACE * k; continue; }
    const G = glyphs[g.id];
    if (G.hw) s += `<use href="#h-${g.id}" x="${r(cx)}" y="${r(y)}" width="${r(G.adv * k)}" height="${r(h)}"/>`;
    cx += (G.adv + track) * k;
  }
  return s;
}
const runWidth = (run, h, track = 0) => run.reduce((w, g) => w + (g.space ? SPACE : glyphs[g.id].adv + track) * (h / VB_H), 0);
const r = (v) => Math.round(v * 10) / 10;
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');

/** One glyph in a labelled cell. */
function cell(id, label, cls = '') {
  const G = glyphs[id];
  return `<figure class="cell ${cls}"><svg viewBox="0 0 ${G.adv} ${VB_H}" style="aspect-ratio:${r(G.adv)}/${VB_H}"><use href="#g-${id}"/>${G.hw ? `<use href="#h-${id}" class="hw"/>` : ''}</svg><figcaption>${label}</figcaption></figure>`;
}

// ---- context scenes ----------------------------------------------------------
const CYAN = '#22e6ff';
function holoNumber(dirKey, str, cx, baseY, h, opt = {}) {
  const run = layout(dirKey, str, opt);
  const w = runWidth(run, h);
  const x = cx - w / 2, y = baseY - h;
  const main = uses(run, x, y, h).s;
  const hw = hwUses(run, x, y, h);
  return `<g class="holo" filter="url(#glow)">
    <g fill="#ff2bd6" opacity="0.55" transform="translate(${r(h * 0.025)} 0)">${main}</g>
    <g fill="${CYAN}" mask="url(#scan)">${main}</g>
    ${hw ? `<g fill="#0b2a33">${hw}</g>` : ''}
  </g>`;
}
function roadScene(dirKey, opt = {}) {
  const near = opt.near || '37', mid = opt.mid || '23', far = opt.far || '11';
  return `<svg class="scene" viewBox="0 0 400 250" role="img" aria-label="${near}, ${mid} and ${far} as holograms over the road">
  <rect width="400" height="250" fill="url(#sky)"/>
  ${skyline()}
  <polygon points="-40,250 440,250 214,104 186,104" fill="url(#road)"/>
  <g stroke="#9aa6c8" stroke-opacity="0.35" stroke-width="1.6">
    <line x1="200" y1="104" x2="120" y2="250" stroke-dasharray="10 12"/><line x1="200" y1="104" x2="280" y2="250" stroke-dasharray="10 12"/>
    <line x1="200" y1="104" x2="40" y2="250" stroke-dasharray="10 12"/><line x1="200" y1="104" x2="360" y2="250" stroke-dasharray="10 12"/>
  </g>
  <ellipse cx="200" cy="246" rx="190" ry="26" fill="url(#wet)"/>
  <rect x="214" y="122" width="10" height="7" fill="#1a1d27"/>
  <rect x="238" y="140" width="24" height="15" fill="#1c2030" stroke="#2d3448" stroke-width="0.6"/>
  <g><rect x="92" y="186" width="96" height="44" fill="#232838"/><g stroke="#151925" stroke-width="2">${[100, 112, 124, 136, 148, 160, 172].map((x) => `<line x1="${x}" y1="188" x2="${x}" y2="228"/>`).join('')}</g><rect x="92" y="186" width="96" height="3" fill="#2f3650"/></g>
  <ellipse cx="140" cy="232" rx="60" ry="6" fill="${CYAN}" opacity="0.08"/>
  ${holoNumber(dirKey, far, 219, 118, 9, opt)}
  ${holoNumber(dirKey, mid, 250, 134, 20, opt)}
  ${holoNumber(dirKey, near, 140, 178, 50, opt)}
</svg>`;
}
function skyline() {
  let s = '<g fill="#0a0c16">';
  const xs = [0, 22, 40, 66, 84, 110, 130, 150, 236, 256, 280, 300, 326, 348, 372];
  xs.forEach((x, i) => { const h = 30 + ((i * 37) % 50); s += `<rect x="${x}" y="${104 - h}" width="${18 + (i % 3) * 4}" height="${h}"/>`; });
  s += '</g><g>';
  const dots = [[30, 70, '#ff2bd6'], [76, 62, '#22e6ff'], [118, 80, '#ffd23a'], [262, 66, '#ff3b30'], [312, 74, '#22e6ff'], [356, 60, '#ff2bd6'], [140, 90, '#7dff5a']];
  for (const [x, y, c] of dots) s += `<rect x="${x}" y="${y}" width="9" height="3" fill="${c}" opacity="0.8" filter="url(#soft)"/>`;
  return s + '</g>';
}
function jacketScene(dirKey, opt = {}) {
  const num = opt.num || '23';
  const run = layout(dirKey, num, opt);
  const h = 62, w = runWidth(run, h);
  const run2 = layout(dirKey, num, opt);
  const h2 = 7.5, w2 = runWidth(run2, h2);
  return `<svg class="scene" viewBox="0 0 400 250" role="img" aria-label="${num} on the back of a leather jacket">
  <rect width="400" height="250" fill="#07080d"/>
  <rect width="400" height="250" fill="url(#bokeh)"/>
  <path d="M86 250 L92 118 Q96 80 140 70 L172 60 Q200 74 228 60 L260 70 Q304 80 308 118 L314 250 Z" fill="url(#leather)"/>
  <path d="M86 250 L92 118 Q96 80 140 70 L172 60 Q200 74 228 60 L260 70 Q304 80 308 118 L314 250 Z" fill="#000" filter="url(#grain)" opacity="0.5"/>
  <path d="M172 60 Q200 76 228 60 Q214 70 200 71 Q186 70 172 60Z" fill="#05060a"/>
  <path d="M140 72 Q150 140 146 250 M260 72 Q250 140 254 250" stroke="#000" stroke-opacity="0.45" stroke-width="1.4" fill="none" stroke-dasharray="2 2"/>
  <path d="M96 112 Q200 96 304 112" stroke="#30333d" stroke-width="1" fill="none" opacity="0.7"/>
  <g fill="#f4f1ea" filter="url(#worn)">${uses(run, 200 - w / 2, 120, h).s}</g>
  <g transform="translate(330 150)">
    <rect x="-34" y="-30" width="68" height="78" rx="6" fill="#0d0f17" stroke="#262a38"/>
    <path d="M-12 40 L-11 6 Q-10 -4 0 -6 Q10 -4 11 6 L12 40Z" fill="#191b22"/><circle cy="-13" r="7" fill="#141519"/>
    <rect x="-14" y="38" width="28" height="4" rx="2" fill="#ff2840" opacity="0.9" filter="url(#soft)"/>
    <g fill="#f4f1ea">${uses(run2, -w2 / 2, 9, h2).s}</g>
    <text x="0" y="60" class="svgnote" text-anchor="middle">a rider ahead</text>
  </g>
</svg>`;
}
function hudScene(dirKey, opt = {}) {
  const str = '30 / 1009';
  const run = layout(dirKey, str, opt);
  const hs = 15; // real HUD size on a 360-wide phone
  const small = uses(run, 14, 14, hs, 4);
  const smallHw = hwUses(run, 14, 14, hs, 4);
  const hb = Math.min(56, (330 / runWidth(run, 100, 4)) * 100);
  const wb = runWidth(run, hb, 4);
  const big = uses(run, 180 - wb / 2, 168 - hb, hb, 4);
  const bigHw = hwUses(run, 180 - wb / 2, 168 - hb, hb, 4);
  const neon = dirKey === 'B';
  return `<svg class="scene hud" viewBox="0 0 360 200" role="img" aria-label="The HUD readout 30 / 1009 on a 360-wide phone">
  <rect width="360" height="200" fill="#090b12"/>
  <rect width="360" height="92" fill="url(#hudbg)"/>
  <polygon points="40,92 320,92 196,40 164,40" fill="#141826" opacity="0.9"/>
  <rect x="0" y="0" width="360" height="92" fill="none" stroke="#2a3146" stroke-width="1"/>
  <g fill="#ffffff" ${neon ? 'filter="url(#glowS)"' : ''}>${small.s}</g>${smallHw && false ? smallHw : ''}
  <text x="346" y="26" class="svgnote" text-anchor="end">phone, 360 wide, actual size</text>
  <line x1="0" y1="92" x2="360" y2="92" stroke="#2a3146"/>
  <g fill="#ffffff" ${neon ? 'filter="url(#glowS)"' : ''}>${big.s}</g>${bigHw ? `<g fill="#1c2733">${bigHw}</g>` : ''}
  <text x="180" y="190" class="svgnote" text-anchor="middle">the same, enlarged</text>
</svg>`;
}

// ---- the page ---------------------------------------------------------------
const dirSection = (dir) => {
  const v1 = Object.keys(dir.sets)[0];
  return `<section class="dir" id="dir-${dir.key}">
  <h3><span class="tag">${dir.key}</span> ${esc(dir.name)}</h3>
  <p>${esc(dir.intent)}</p>
  <p class="read"><b>Readability:</b> ${esc(dir.read)}</p>
  <div class="row">${Array.from({ length: 10 }, (_, d) => cell(`${dir.key}${v1}-${d}`, `${dir.key} ${d}`)).join('')}${cell(`${dir.key}-slash`, `${dir.key} /`, 'slash')}</div>
</section>`;
};

const altSection = (K) => {
  let s = '<div class="alts">';
  for (let d = 0; d <= 9; d++) {
    s += `<div class="alt"><div class="altrow">${[1, 2, 3].map((v) => cell(`${K}${v}-${d}`, `${K} ${d}·${v}`)).join('')}</div></div>`;
  }
  return s + '</div>';
};
const E_NOTES = [
  ['1', 'Joined', 'one continuous stroke with tight round corners: the closest to Zen Dots, and the calmest.'],
  ['2', 'Written', 'each bar a separate stroke, as in 一 二 三, running a little past the uprights, every end cut by the blade; the uprights stand just clear of the bars.'],
  ['3', 'Cut', 'square corners and one blade cut through every figure at the same angle, so a whole number reads as one slashed sign.'],
];
const ALT_NOTES = [
  ['1', 'Round brush', 'the figures as a brush writes them: curved bowls, an open 0 in two strokes, an 8 of two stacked rings.'],
  ['2', 'Square', 'built like 口, 日 and ヨ: a 0 that is 口, an 8 that is two stacked 口, a square 3 and 9. Closest to Zen Dots, and the strongest at a distance.'],
  ['3', 'Radicals', 'dots and hooks: a 0 with a 点 at its heart, a hooked 1, 6 with a 点 on top, 7 crossed like 七, 8 crossed at the waist like 乂.'],
];

function varied(K = 'A') {
  // the same numbers, figures drawn from different alternates, as the road would show them
  const rows = [
    ['1009', [1, 2, 3, 1]], ['1009', [2, 1, 1, 3]], ['1009', [3, 3, 2, 2]],
    ['777', [1, 2, 3]], ['8128', [2, 3, 1, 2]],
  ];
  return rows.map(([n, alt]) => {
    const run = layout(K, n, { alt });
    const h = 44, w = runWidth(run, h, 2);
    return `<figure class="cell wide"><svg viewBox="0 0 ${r(w + 8)} ${h + 8}" style="aspect-ratio:${r(w + 8)}/${h + 8}"><g fill="currentColor">${uses(run, 4, 4, h, 2).s}</g></svg><figcaption>${n}: alternates ${alt.join(', ')}</figcaption></figure>`;
  }).join('');
}

function ligSection(L, note) {
  const keys = Object.keys(L.set);
  return `<div class="lig"><h4><span class="tag">${L.key}</span> ${esc(L.title)}</h4>${note ? `<p>${note}</p>` : ''}
  <div class="row">${keys.map((n) => cell(`${L.key}-${n}`, `${L.key} ${n}`, 'lg')).join('')}</div></div>`;
}
function compareStrip() {
  const items = [['37', 'P3', 'E'], ['23', 'P3', 'E'], ['89', 'P4', 'E'], ['37', 'P2', 'A']];
  return items.map(([n, P, K]) => {
    const vv = P === 'P2' || P === 'P4' ? 2 : 1;
    const plain = layout(K, n, { v: vv });
    const lig = layout(K, n, { lig: P, v: vv });
    const h = 50;
    const w1 = runWidth(plain, h), w2 = runWidth(lig, h);
    const W = w1 + w2 + 40;
    return `<figure class="cell wide"><svg viewBox="0 0 ${r(W)} ${h + 8}" style="aspect-ratio:${r(W)}/${h + 8}"><g fill="currentColor">${uses(plain, 4, 4, h).s}<g fill="${CYAN}">${uses(lig, w1 + 32, 4, h).s}</g></g></svg><figcaption>${n} set as two figures, then as ${P} ${n}</figcaption></figure>`;
  }).join('');
}

const contextFor = (dir) => `<section class="ctx" id="ctx-${dir.key}">
  <h3><span class="tag">${dir.key}</span> ${esc(dir.name)} in the city</h3>
  <div class="scenes">
    <figure>${roadScene(dir.key)}<figcaption>${dir.key}: holograms over the road, 37 near, 23 and 11 further off</figcaption></figure>
    <figure>${jacketScene(dir.key, { v: dir.key === 'A' ? 2 : 1 })}<figcaption>${dir.key}${dir.key === 'A' ? ' (alternates 2)' : ''}: white on a leather jacket, and on a rider ahead</figcaption></figure>
    <figure>${hudScene(dir.key)}<figcaption>${dir.key}: the HUD, score / peak</figcaption></figure>
    ${dir.key === 'A' ? `<figure>${roadScene('A', { lig: 'P2', v: 2 })}<figcaption>A with the pair ligatures P2: 37, 23 and 11 each as one sign</figcaption></figure>` : ''}${dir.key === 'E' ? `<figure>${roadScene('E', { lig: 'P3' })}<figcaption>E with the pair ligatures P3: 37, 23 and 11 each as one sign</figcaption></figure><figure>${roadScene('E', { v: 3 })}<figcaption>E, alternates 3 (cut)</figcaption></figure>` : ''}
  </div>
</section>`;

const css = `
:root{--bg:#07080d;--panel:#0f121b;--panel2:#141826;--ink:#e9eef8;--dim:#9aa3b8;--faint:#5d667c;--cyan:#22e6ff;--pink:#ff2bd6;--gold:#ffd23a;--line:#232a3c}
*{box-sizing:border-box}
html{background:var(--bg)}
body{margin:0;background:radial-gradient(1200px 600px at 70% -10%,#1a1030 0%,transparent 60%),radial-gradient(900px 500px at 0% 0%,#06222b 0%,transparent 55%),var(--bg);color:var(--ink);font:16px/1.55 system-ui,-apple-system,"Segoe UI",Roboto,"Helvetica Neue",sans-serif;-webkit-text-size-adjust:100%}
main{max-width:1180px;margin:0 auto;padding:28px 16px 80px}
h1{font-size:clamp(30px,6vw,56px);line-height:1.05;margin:8px 0 6px;font-weight:800;letter-spacing:-0.01em}
h1 .glow{color:var(--cyan);text-shadow:0 0 18px #22e6ff88}
h2{font-size:clamp(22px,3.4vw,30px);margin:56px 0 10px;font-weight:750}
h2 .n{color:var(--pink);margin-right:.35em}
h3{font-size:20px;margin:0 0 6px;font-weight:700}
h4{font-size:17px;margin:0 0 6px;font-weight:650}
p{margin:6px 0 10px;color:var(--dim);max-width:72ch}
p b{color:var(--ink);font-weight:600}
.lede{font-size:18px;color:#c3cadb}
.how{background:linear-gradient(90deg,#0f1a22,#151026);border:1px solid var(--line);border-radius:14px;padding:14px 16px;margin:18px 0}
.how p{margin:4px 0;color:#c9d2e4}
.tag{display:inline-grid;place-items:center;min-width:1.8em;height:1.8em;padding:0 .35em;border-radius:.45em;background:var(--cyan);color:#04131a;font-weight:800;margin-right:.3em;box-shadow:0 0 14px #22e6ff55}
.dir,.ctx,.lig,.altbox{background:linear-gradient(180deg,var(--panel),#0b0d15);border:1px solid var(--line);border-radius:16px;padding:16px;margin:14px 0}
.read{color:#cfd6e6}
.row{display:flex;flex-wrap:wrap;gap:8px;margin-top:10px}
.cell{margin:0;background:var(--panel2);border:1px solid #1d2335;border-radius:10px;padding:8px 8px 4px;display:flex;flex-direction:column;align-items:center;color:var(--ink)}
.cell svg{display:block;height:64px;width:auto;fill:var(--ink);overflow:visible}
.cell .hw{fill:#5b667f}
.cell.slash svg{height:64px}
.cell.lg svg{height:70px}
.cell.wide svg{height:auto;width:100%;max-width:420px;fill:var(--ink)}
.cell figcaption{font-size:13px;color:var(--dim);margin-top:4px;white-space:nowrap}
.alts{display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:10px}
.altrow{display:flex;gap:6px}
.altrow .cell{flex:1}
.altrow .cell svg{height:58px;max-width:100%}
.notes{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:10px;margin:10px 0}
.notes div{background:var(--panel2);border:1px solid #1d2335;border-radius:10px;padding:10px 12px}
.notes b{color:var(--ink)}
.notes p{margin:2px 0;font-size:15px}
.varied{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:10px;margin-top:10px}
.scenes{display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:12px;margin-top:10px}
.scenes figure{margin:0}
.scenes figcaption{font-size:14px;color:var(--dim);margin-top:6px}
svg.scene{display:block;width:100%;height:auto;border-radius:12px;border:1px solid #1d2335;background:#06070c}
.svgnote{font:9px system-ui,sans-serif;fill:#7c869e}
.verdict{border-left:3px solid var(--gold);padding:4px 0 4px 12px;margin:10px 0}
.verdict p{color:#d7deeb}
table{border-collapse:collapse;width:100%;font-size:15px;margin-top:8px}
th,td{text-align:left;padding:8px 10px;border-bottom:1px solid var(--line);vertical-align:top}
th{color:var(--ink);font-weight:650}
td{color:var(--dim)}
.tablewrap{overflow-x:auto;border:1px solid var(--line);border-radius:12px;background:var(--panel)}
footer{margin-top:60px;color:var(--faint);font-size:14px}
footer p{color:var(--faint)}
@media (max-width:520px){
  .cell svg{height:52px}
  .cell.lg svg{height:50px}
  .altrow .cell svg{height:46px}
  .dir,.ctx,.lig,.altbox{padding:12px;border-radius:14px}
  .scenes{grid-template-columns:1fr}
}
`;

const defs = `<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>
<filter id="glow" x="-30%" y="-40%" width="160%" height="180%"><feGaussianBlur in="SourceGraphic" stdDeviation="1.6" result="b1"/><feGaussianBlur in="SourceGraphic" stdDeviation="5" result="b2"/><feMerge><feMergeNode in="b2"/><feMergeNode in="b1"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
<filter id="glowS" x="-20%" y="-40%" width="140%" height="180%"><feGaussianBlur in="SourceGraphic" stdDeviation="1.2" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
<filter id="soft"><feGaussianBlur stdDeviation="1.4"/></filter>
<filter id="grain" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="1.2" numOctaves="2" seed="4"/><feColorMatrix values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -1.4 1.1"/><feComposite in2="SourceGraphic" operator="in"/></filter>
<filter id="worn" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="11" result="n"/><feColorMatrix in="n" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -9 6.2" result="m"/><feComposite in="SourceGraphic" in2="m" operator="in"/></filter>
<pattern id="lines" width="4" height="3" patternUnits="userSpaceOnUse"><rect width="4" height="2" fill="#fff"/><rect y="2" width="4" height="1" fill="#777"/></pattern>
<mask id="scan" maskUnits="userSpaceOnUse" x="-100" y="-100" width="700" height="500"><rect x="-100" y="-100" width="700" height="500" fill="url(#lines)"/></mask>
<linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#05060c"/><stop offset="0.42" stop-color="#151131"/><stop offset="0.43" stop-color="#0b0d18"/><stop offset="1" stop-color="#07080d"/></linearGradient>
<linearGradient id="road" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#121624"/><stop offset="1" stop-color="#1b2030"/></linearGradient>
<radialGradient id="wet" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stop-color="#22e6ff" stop-opacity="0.10"/><stop offset="1" stop-color="#22e6ff" stop-opacity="0"/></radialGradient>
<radialGradient id="leather" cx="0.45" cy="0.3" r="0.8"><stop offset="0" stop-color="#2a2b31"/><stop offset="0.55" stop-color="#16171c"/><stop offset="1" stop-color="#0b0b0e"/></radialGradient>
<radialGradient id="bokeh" cx="0.2" cy="0.2" r="0.9"><stop offset="0" stop-color="#3a1240" stop-opacity="0.6"/><stop offset="0.5" stop-color="#0b2030" stop-opacity="0.3"/><stop offset="1" stop-color="#000" stop-opacity="0"/></radialGradient>
<linearGradient id="hudbg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0c0f1c"/><stop offset="1" stop-color="#1a1430"/></linearGradient>
${symbols}
</defs></svg>`;

const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Night Factor numerals</title>
<meta name="description" content="Specimen 1 of bespoke numerals for Night Factor: four directions, alternates, ligatures for tens, and the figures in the game's own setting.">
<style>${css}</style></head>
<body>
${defs}
<main>
<p style="color:var(--faint);margin:0">Night Factor: Riemann's Revenge · specimen 1 · 5 December 2026</p>
<h1>Numerals for a city <span class="glow">at night</span></h1>
<p class="lede">A first exploration of the game's own figures: wide and heavy enough to read as they rush at you, built the way a cyberpunk sign-maker would build a character. Five directions, three sets of alternates for the two favourites, two readings of "ligatures for tens", and each direction in the game's setting.</p>
<div class="how"><p><b>How to answer:</b> everything has a label. Name a direction by its letter (A to E), an alternate by figure and set (<b>7·2</b> is the second 7), and a ligature by its set and number (<b>P2 37</b>).</p><p>For example: "E, mostly set 1, with E 7·2 and E 4·3; ligatures P3; drop T1 and T3".</p></div>
<p>All five are drawn wider than tall, after Zen Dots: it is that width, with big open counters, that lets a figure be read at a glance. Direction E is new since Ed's note that he likes Zen Dots' long parallel strokes; it leads.</p>

<h2><span class="n">1</span>Five directions</h2>
${DIRS.map(dirSection).join('\n')}

<h2><span class="n">2</span>Alternates</h2>
<p>Three hands for every figure, so the city can vary them (a different 7 on every obstacle) and still read as one alphabet. Each cell is labelled direction, figure·set: <b>E 7·2</b> is the second 7 of direction E.</p>
<h3 style="margin-top:22px"><span class="tag">E</span> Parallel strokes</h3>
<div class="notes">${E_NOTES.map(([n, t, d]) => `<div><b>Set ${n}: ${t}</b><p>${d}</p></div>`).join('')}</div>
<div class="altbox">${altSection('E')}</div>
<div class="altbox"><h4>The same numbers, mixed</h4><p>As the road might show them: each figure picks its own set.</p><div class="varied">${varied('E')}</div></div>
<h3 style="margin-top:28px"><span class="tag">A</span> Blade radicals</h3>
<div class="notes">${ALT_NOTES.map(([n, t, d]) => `<div><b>Set ${n}: ${t}</b><p>${d}</p></div>`).join('')}</div>
<div class="altbox">${altSection('A')}</div>
<div class="altbox"><h4>The same numbers, mixed</h4><div class="varied">${varied('A')}</div></div>

<h2><span class="n">3</span>Ligatures for tens</h2>
<p>Two readings of the brief. <b>Round tens</b> (10, 20 … 90) as one sign, and <b>two-digit pairs</b> as one sign, especially the two-digit primes the road shows most.</p>
${ligSection(LIGS[0], 'Both figures narrowed and set apart, under one shared top bar: the long parallel stroke becomes the thing that ties the pair into a single sign. Only the top bars join; joining every bar turned 23 and 89 into grilles.')}
${ligSection(LIGS[1], 'The same, written stroke by stroke.')}
${ligSection(LIGS[2], 'A small, lighter zero tucked under the figure\'s shoulder: 30 reads as 30 to everyone, as one compact sign.')}
${ligSection(LIGS[3], 'The 0 becomes 十 (ten), so 30 is written 3十, as it is in Chinese. To a Chinese or Japanese reader this is exactly 30; to everyone else it reads "3+", which in a game about arithmetic is a wrong answer.')}
${ligSection(LIGS[4], 'A small 0 tucked against the figure, under its shoulder. It still reads as 30 to everyone, and the pair becomes one compact sign.')}
${ligSection(LIGS[5], 'The same 十 idea in the Kanji blend, where it belongs most naturally; the same "plus" problem.')}
${ligSection(LIGS[6], 'Both figures narrowed and set touching, like the two halves of a character, with one blade cut running through both.')}
${ligSection(LIGS[7], 'The same in the square hand, where the shared verticals lock the two figures together more firmly.')}
<div class="altbox"><h4>Two figures, or one sign</h4><div class="varied">${compareStrip()}</div></div>
<div class="verdict"><p><b>Which reading works:</b> the pairs. A two-digit prime set as one sign is narrower, reads as a single object over an obstacle, and loses nothing in legibility, because both figures keep their Western shape; in direction E the shared top bar is a natural joint. Of the round tens, only the tucked zero (T2, T4) is safe; 十 reads as a plus sign to most players. Round tens also matter less: only your own score is ever a round ten, never an obstacle's prime.</p></div>

<h2><span class="n">4</span>In the city</h2>
<p>Each direction as a cyan hologram over the road (near, middle and far), in white on a leather jacket, and in the HUD at a phone's real size. The HUD at 360 pixels wide is the hardest case.</p>
${DIRS.map(contextFor).join('\n')}

<h2><span class="n">5</span>Readability, side by side</h2>
<div class="tablewrap"><table>
<tr><th>Direction</th><th>Hologram, near</th><th>Hologram, far</th><th>HUD at 360 px</th><th>Character</th></tr>
<tr><td><b>E</b> Parallel strokes</td><td>Instant</td><td>Instant</td><td>Best, with D</td><td>Closest to Zen Dots; the written and cut sets add the hand-made edge</td></tr>
<tr><td><b>A</b> Blade radicals</td><td>Instant</td><td>Instant; the cut and serifs vanish</td><td>Clean</td><td>Strongest: reads as written, not typeset</td></tr>
<tr><td><b>B</b> Neon tube</td><td>Instant, and the glow suits it</td><td>Good</td><td>Thin; drop the hardware</td><td>Most literal: it is the city's own signs</td></tr>
<tr><td><b>C</b> Kanji blend</td><td>Good; 6, 8, 9 take a beat</td><td>Fair</td><td>Fair</td><td>Most Asian; a second meaning for some players</td></tr>
<tr><td><b>D</b> Circuit trace</td><td>Instant</td><td>Instant</td><td>Best</td><td>Cleanest, and the least surprising</td></tr>
</table></div>

<footer>
<p>Every glyph is an SVG path on a 140-unit-high grid (baseline 128), drawn from stroke skeletons by <span style="color:var(--dim)">design/numerals/build.mjs</span>; the paths and advance widths are in <span style="color:var(--dim)">glyphs.json</span>. Nothing on this page loads from the network.</p>
</footer>
</main>
</body></html>
`;
fs.writeFileSync(join(here, 'specimen.html'), html);
console.log(`glyphs: ${Object.keys(glyphs).length}, specimen.html ${(html.length / 1024).toFixed(0)} KB`);
