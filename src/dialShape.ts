/**
 * The dial's shapes (src/dial.ts): the slanted seven-segment digits and the half ring's ticks, as paths, shared by
 * the dial's drawing and its glows made ahead (src/dialGlow.ts), so the two are always the same shapes.
 */

/** The seven segments a to g of each digit (a top, b top right, c bottom right, d bottom, e bottom left, f top left, g middle). */
export const DIGIT_SEGMENTS: readonly number[] = [
  0b0111111, // 0: a b c d e f
  0b0000110, // 1: b c
  0b1011011, // 2: a b d e g
  0b1001111, // 3: a b c d g
  0b1100110, // 4: b c f g
  0b1101101, // 5: a c d f g
  0b1111101, // 6: a c d e f g
  0b0000111, // 7: a b c
  0b1111111, // 8: all
  0b1101111, // 9: a b c d f g
];

/** ticks round the half ring, one per 2; every fifth (10) is longer */
export const DIAL_TICKS = 31;
/** the arc: from 8 o'clock, clockwise over the top, to 2 o'clock (canvas angles: 0 at 3 o'clock, clockwise) */
const ARC_START = (Math.PI * 5) / 6;
const ARC = Math.PI;

/** a digit's height for its width, its slant (sideways per unit up), and the gaps, all in digit widths */
export const DIGIT_TALL = 1.8;
export const SLANT = 0.16;
export const GAP = 0.34;

/**
 * Each segment: kind (0 horizontal, 1 vertical), across (in digit widths: 0 left, 1 right) and
 * down (in half heights: 0 top, 1 middle, 2 bottom). A horizontal one's `down` is its centre line,
 * a vertical one's its top end.
 */
const SEGS: readonly (readonly [number, number, number])[] = [
  [0, 0, 0.1], // a (its centre a hair below the top edge)
  [1, 1, 0], // b
  [1, 1, 1], // c
  [0, 0, 1.9], // d
  [1, 0, 1], // e
  [1, 0, 0], // f
  [0, 0, 1], // g
];

/** The box round segments `mask` (bits 0..6, a..g) of a digit `w` wide whose upright box's top left is (0, 0). */
export function segmentsBox(mask: number, w: number): { x: number; y: number; w: number; h: number } {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  const at = (x: number, y: number) => {
    x0 = Math.min(x0, x);
    y0 = Math.min(y0, y);
    x1 = Math.max(x1, x);
    y1 = Math.max(y1, y);
  };
  const path = { moveTo: at, lineTo: at, closePath: () => {} } as unknown as CanvasRenderingContext2D;
  for (let s = 0; s < 7; s++) if ((mask >> s) & 1) segmentPath(path, s, 0, 0, w);
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/** Segment `s` (0..6, a..g) of a digit `w` wide whose upright box's top left is (x, y), added to the path (no beginPath, no fill). */
export function segmentPath(g: CanvasRenderingContext2D, s: number, x: number, y: number, w: number): void {
  const h = w * DIGIT_TALL;
  const t = w * 0.2;
  const half = h / 2;
  const seg = SEGS[s];
  if (seg[0] === 0) bar(g, x + seg[1] * w, y + seg[2] * half, w, t, h, y);
  else post(g, x + seg[1] * w, y + seg[2] * half, half, t, h, y);
}

/** A horizontal segment centred on height `cy`, `w` wide, with pointed ends, slanted with the digit (whose top is `top`). */
function bar(g: CanvasRenderingContext2D, x: number, cy: number, w: number, t: number, h: number, top: number): void {
  const k = t / 2;
  const gap = t * 0.18;
  // The slant: points higher up the digit sit further right.
  const lean = (py: number) => SLANT * (top + h - py);
  const x0 = x + k + gap;
  const x1 = x + w - k - gap;
  g.moveTo(x0 - k + lean(cy), cy);
  g.lineTo(x0 + lean(cy - k), cy - k);
  g.lineTo(x1 + lean(cy - k), cy - k);
  g.lineTo(x1 + k + lean(cy), cy);
  g.lineTo(x1 + lean(cy + k), cy + k);
  g.lineTo(x0 + lean(cy + k), cy + k);
  g.closePath();
}

/** A vertical segment at `cx`, from `y0` down half a digit, with pointed ends, slanted. */
function post(g: CanvasRenderingContext2D, cx: number, y0: number, len: number, t: number, h: number, top: number): void {
  const k = t / 2;
  const gap = t * 0.18;
  const lean = (py: number) => SLANT * (top + h - py);
  const a = y0 + k + gap;
  const b = y0 + len - k - gap;
  g.moveTo(cx + lean(a - k), a - k);
  g.lineTo(cx + k + lean(a), a);
  g.lineTo(cx + k + lean(b), b);
  g.lineTo(cx + lean(b + k), b + k);
  g.lineTo(cx - k + lean(b), b);
  g.lineTo(cx - k + lean(a), a);
  g.closePath();
}

/** Each tick's direction, length and width (in radii). */
export const DIAL_TICK_SPECS: readonly { cos: number; sin: number; len: number; width: number }[] = Array.from({ length: DIAL_TICKS }, (_, i) => {
  const major = i % 5 === 0;
  const a = ARC_START + (ARC * i) / (DIAL_TICKS - 1);
  return { cos: Math.cos(a), sin: Math.sin(a), len: major ? 0.22 : 0.13, width: major ? 0.05 : 0.03 };
});

/** Tick `i` of the half ring round (cx, cy) at radius R, added to the path (a line, to be stroked R × its width wide). */
export function tickPath(g: CanvasRenderingContext2D, cx: number, cy: number, R: number, i: number): void {
  const t = DIAL_TICK_SPECS[i];
  const len = R * t.len;
  g.moveTo(cx + t.cos * R, cy + t.sin * R);
  g.lineTo(cx + t.cos * (R - len), cy + t.sin * (R - len));
}
