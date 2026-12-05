// Ligatures. Two readings of "ligatures for tens":
//  (a) round tens, 10 to 90, as one sign: the digit with 十 (ten) in place
//      of the 0, or the digit with a small 0 tucked against it;
//  (b) two-digit pairs as one sign: both digits narrowed, set touching like
//      the two halves of a character (偏 and 旁), and in direction A cut by
//      one continuous blade stroke.
// Everything is composed from the digit skeletons, so the pen never changes.
import { line, xf } from './geom.mjs';
import { A1, A2 } from './dir-a.mjs';
import { C1, C_ten } from './dir-c.mjs';

const place = (strokes, sx, sy, dx, dy) =>
  strokes.map((s) => (s.raw ? { ...s, raw: s.raw.map((c) => xf(c, sx, sy, dx, dy)) } : { ...s, pts: xf(s.pts, sx, sy, dx, dy) }));

// 十 in direction A's hand: a horizontal with a serif, a vertical on a blade cut
const A_ten = [
  { pts: [[10, 70], [88, 68]], w: [[0, 14], [0.15, 12], [1, 11]], cap: [-40, 0], ur: true },
  { pts: [[50, 16], [50, 128]], w: [[0, 17], [0.15, 15], [1, 14]], cap: [-34, 32] },
];

function tensX(set, ten) {
  const out = {};
  for (let d = 1; d <= 9; d++) {
    out[d * 10] = { adv: 150, strokes: [...place(set[d], 0.8, 1, -2, 0), ...place(ten, 0.74, 1, 74, 0)] };
  }
  return out;
}
function tensO(set) {
  const out = {};
  for (let d = 1; d <= 9; d++) {
    out[d * 10] = { adv: 138, strokes: [...place(set[d], 0.9, 1, -3, 0), ...place(set[0], 0.6, 0.52, 74, 61.4)] };
  }
  return out;
}
const PAIRS = [11, 13, 17, 19, 23, 29, 31, 37, 41, 43, 47, 53];
// how far the second digit tucks in under the first (skeleton units)
const TUCK = { 11: 8, 13: 10, 17: 12, 19: 10, 23: 12, 29: 10, 31: 12, 37: 12, 41: 14, 43: 12, 47: 18, 53: 10 };
function pairs(set) {
  const out = {};
  for (const n of PAIRS) {
    const a = Math.floor(n / 10), b = n % 10;
    const dx2 = 58 - (TUCK[n] || 6);
    out[n] = { adv: 146 - (TUCK[n] || 6), strokes: [...place(set[a], 0.72, 1, -2, 0), ...place(set[b], 0.72, 1, dx2, 0)] };
  }
  return out;
}

export const A_tensX = tensX(A1, A_ten);
export const A_tensO = tensO(A1);
export const C_tensX = tensX(C1, C_ten);
export const A_pairs1 = pairs(A1);
export const A_pairs2 = pairs(A2);
export { PAIRS };
