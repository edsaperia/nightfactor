// Direction E: Parallel strokes (after Zen Dots, Ed 2026-12-05: "I like the
// long parallel strokes").
// Every figure is built from long horizontal strokes at three heights (top,
// middle, base), joined by short uprights, like 二 and 三. The figures are
// described once as segments; the three alternate sets draw the same
// segments three ways:
//   1 Joined:   one continuous stroke with tight round corners (closest to Zen Dots)
//   2 Written:  each bar a separate stroke, like 一 二 三: heavy entry, blade-cut
//               end, a small serif, uprights standing just clear of the bars
//   3 Cut:      joined square corners, cut once by the blade
import { path, bent } from './geom.mjs';

export const TOP = 18, MID = 70, BASE = 122, L = 12, R = 88;
const HW = 17; // bar weight
const VW = 15; // upright weight

// segments: h = [y, x0, x1], v = [x, y0, y1], d = [[x0,y0],[x1,y1]] (diagonals)
// path = the joined route for set 1 / 3 (a list of polylines)
export const SEG = {
  0: { h: [[TOP, L, R], [BASE, L, R]], v: [[L, TOP, BASE], [R, TOP, BASE]], d: [[[34, 100], [66, 40]]],
    path: [[[50, TOP], [R, TOP], [R, BASE], [L, BASE], [L, TOP], [50, TOP]]] },
  1: { h: [[TOP, 30, 60]], v: [[60, TOP, BASE]], path: [[[30, TOP], [60, TOP], [60, BASE]]] },
  2: { h: [[TOP, L, R], [MID, L, R], [BASE, L, R]], v: [[R, TOP, MID], [L, MID, BASE]],
    path: [[[L, TOP], [R, TOP], [R, MID], [L, MID], [L, BASE], [R, BASE]]] },
  3: { h: [[TOP, L, R], [MID, 30, R], [BASE, L, R]], v: [[R, TOP, BASE]],
    path: [[[L, TOP], [R, TOP], [R, BASE], [L, BASE]], [[30, MID], [R, MID]]] },
  4: { h: [[MID, L, R]], v: [[L, TOP, MID], [68, 34, BASE]], path: [[[L, TOP], [L, MID], [R, MID]], [[68, 34], [68, BASE]]] },
  5: { h: [[TOP, L, R], [MID, L, R], [BASE, L, R]], v: [[L, TOP, MID], [R, MID, BASE]],
    path: [[[R, TOP], [L, TOP], [L, MID], [R, MID], [R, BASE], [L, BASE]]] },
  6: { h: [[TOP, L, R], [MID, L, R], [BASE, L, R]], v: [[L, TOP, BASE], [R, MID, BASE]],
    path: [[[R, TOP], [L, TOP], [L, BASE], [R, BASE], [R, MID], [L, MID]]] },
  7: { h: [[TOP, L, R]], v: [], d: [[[R, TOP + 6], [46, BASE]]], path: [[[L, TOP], [R, TOP], [R, 34], [46, BASE]]] },
  8: { h: [[TOP, 18, 82], [MID, L, R], [BASE, L, R]], v: [[18, TOP, MID], [82, TOP, MID], [L, MID, BASE], [R, MID, BASE]],
    path: [[[50, TOP], [82, TOP], [82, MID], [R, MID], [R, BASE], [L, BASE], [L, MID], [18, MID], [18, TOP], [50, TOP]], [[L, MID], [R, MID]]] },
  9: { h: [[TOP, L, R], [MID, L, R], [BASE, L, R]], v: [[L, TOP, MID], [R, TOP, BASE]],
    path: [[[L, BASE], [R, BASE], [R, TOP], [L, TOP], [L, MID], [R, MID]]] },
};
export const SLASH = { h: [], v: [], d: [[[68, TOP], [32, BASE]]], path: [[[68, TOP], [32, BASE]]] };

const brush = (w) => [[0, w * 1.12], [0.12, w], [1, w * 0.94]];

/** Draw a segment description in one of the three hands. */
export function draw(seg, hand) {
  const out = [];
  if (hand === 1) {
    for (const p of seg.path) {
      const isSlash = p.length === 2 && p[0][0] !== p[1][0] && p[0][1] !== p[1][1];
      out.push({ pts: bent(p, 13), w: HW - 1, cap: ['flat', 'flat'] });
      void isSlash;
    }
    for (const dd of seg.d || []) if (seg === SEG[0]) out.push({ pts: dd, w: VW - 3, cap: ['flat', 'flat'] });
    return out;
  }
  if (hand === 3) {
    for (const p of seg.path) out.push({ pts: p, w: HW - 1, cap: [-30, 30] });
    for (const dd of seg.d || []) if (seg === SEG[0]) out.push({ pts: dd, w: VW - 3, cap: ['flat', 'flat'] });
    return out;
  }
  // hand 2: written, stroke by stroke
  const gap = 3;
  for (const [y, x0, x1] of seg.h) {
    const over = 4; // bars run a little past the uprights, as in 口 and 日
    const a = seg.v.some((v) => Math.abs(v[0] - x0) < 1) ? x0 - over : x0;
    const b = seg.v.some((v) => Math.abs(v[0] - x1) < 1) ? x1 + over : x1;
    out.push({ pts: [[a, y], [b, y]], w: brush(HW), cap: [-38, 30] });
  }
  for (const [x, y0, y1] of seg.v) {
    const hasTop = seg.h.some((h) => Math.abs(h[0] - y0) < 1 && x >= h[1] - 1 && x <= h[2] + 1);
    const hasBot = seg.h.some((h) => Math.abs(h[0] - y1) < 1 && x >= h[1] - 1 && x <= h[2] + 1);
    const a = hasTop ? y0 + HW / 2 + gap : y0;
    const b = hasBot ? y1 - HW / 2 - gap : y1;
    out.push({ pts: [[x, a], [x, b]], w: brush(VW), cap: [hasTop ? 0 : -34, hasBot ? 0 : 30] });
  }
  for (const dd of seg.d || []) out.push({ pts: dd, w: brush(VW), cap: [0, 28] });
  return out;
}

export const E1 = {}, E2 = {}, E3 = {};
for (let d = 0; d <= 9; d++) { E1[d] = draw(SEG[d], 1); E2[d] = draw(SEG[d], 2); E3[d] = draw(SEG[d], 3); }
// the written 7 needs its corner: the diagonal leaves from the end of the bar
E2[7] = [
  { pts: [[L, TOP], [R + 2, TOP]], w: brush(HW), cap: [-38, 30] },
  { pts: [[R - 4, TOP + HW / 2 + 3], [46, BASE]], w: brush(VW + 1), cap: [0, 28] },
];
export const E_slash = draw(SLASH, 3);
export const E_style = { slice: { x: 63, y: 96, angle: -34, gap: 4.5 } };
// only set 3 is cut by the blade; sets 1 and 2 are drawn whole
export const E_styles = { 1: {}, 2: {}, 3: E_style };

// ---- pair ligatures: bars at the same height run through both figures ----
const sx = 0.74;
/** Two figures as one sign: both narrowed; facing bars at the same height become one stroke. */
export function pairSeg(a, b) {
  const A = SEG[a], B = SEG[b];
  const off2 = 79; // second figure's origin: a clear gap between the figures
  const X1 = (x) => x * sx - 1, X2 = (x) => x * sx + off2;
  const h = [], v = [], d = [];
  const ah = A.h.map(([y, x0, x1]) => [y, X1(x0), X1(x1)]);
  const bh = B.h.map(([y, x0, x1]) => [y, X2(x0), X2(x1)]);
  const used = new Set();
  for (const p of ah) {
    // only the top bars join: one roof over both figures, the rest stays apart
    const q = bh.findIndex((q, i) => !used.has(i) && p[0] === TOP && q[0] === TOP && p[2] >= X1(R) - 1 && q[1] <= X2(L) + 1);
    if (q >= 0) { used.add(q); h.push([p[0], p[1], bh[q][2]]); } else h.push(p);
  }
  bh.forEach((q, i) => { if (!used.has(i)) h.push(q); });
  for (const [x, y0, y1] of A.v) v.push([X1(x), y0, y1]);
  for (const [x, y0, y1] of B.v) v.push([X2(x), y0, y1]);
  for (const dd of A.d || []) if (a !== 0) d.push(dd.map(([x, y]) => [X1(x), y]));
  for (const dd of B.d || []) if (b !== 0) d.push(dd.map(([x, y]) => [X2(x), y]));
  return { h, v, d, adv: X2(100) + 1 };
}
/** Joined hand for a pair: draw bars and uprights as strokes with square-ish joins. */
export function drawPair(ps, hand) {
  if (hand === 2) return draw(ps, 2);
  // joined: every segment as a stroke; square caps so the corners close
  const out = [];
  for (const [y, x0, x1] of ps.h) out.push({ pts: [[x0 - (HW - 1) / 2 + 0.01, y], [x1 + (HW - 1) / 2, y]], w: HW - 1, cap: ['flat', 'flat'] });
  for (const [x, y0, y1] of ps.v) out.push({ pts: [[x, y0], [x, y1]], w: HW - 1, cap: ['flat', 'flat'] });
  for (const dd of ps.d) out.push({ pts: dd, w: VW, cap: ['flat', 'flat'] });
  return out;
}
export const E_PAIRS = [11, 13, 17, 19, 23, 29, 31, 37, 41, 43, 47, 53, 59, 61, 67, 71, 73, 79, 83, 89, 97];
export const E_pairs1 = {}, E_pairs2 = {};
for (const n of E_PAIRS) {
  const ps = pairSeg(Math.floor(n / 10), n % 10);
  E_pairs1[n] = { adv: ps.adv, strokes: drawPair(ps, 1) };
  E_pairs2[n] = { adv: ps.adv, strokes: drawPair(ps, 2) };
}
// round tens: the figure with a small, lighter zero tucked under its shoulder
export const E_tensO = {};
for (let d = 1; d <= 9; d++) {
  const A = SEG[d];
  const X1 = (x) => x * 0.9 - 1;
  const ps = {
    h: A.h.map(([y, x0, x1]) => [y, X1(x0), X1(x1)]),
    v: A.v.map(([x, y0, y1]) => [X1(x), y0, y1]),
    d: (A.d || []).map((dd) => dd.map(([x, y]) => [X1(x), y])),
  };
  const zx0 = 96, zx1 = 132, zy0 = 76, zy1 = 122, zw = 11;
  const zero = { pts: bent([[114, zy0], [zx1, zy0], [zx1, zy1], [zx0, zy1], [zx0, zy0], [114, zy0]], 8), w: zw, cap: ['flat', 'flat'] };
  E_tensO[d * 10] = { adv: 144, strokes: [...drawPair(ps, 1), zero] };
}
