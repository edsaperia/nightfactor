// Direction D: Circuit trace.
// Each digit is a track on a circuit board: one width, turns of 45 degrees
// only, every free end landing on a drilled pad, every branch on a solder
// joint. The zero carries a diagonal track (the slashed zero). It is the
// plainest of the four, and the one that survives being tiny.
import { chamfer, circle } from './geom.mjs';

const T = 11;    // track width
const PAD = 9.5; // pad radius
const DRILL = 3.6;
const len = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
const toward = (a, b, d) => { const l = len(a, b); return [a[0] + ((b[0] - a[0]) * d) / l, a[1] + ((b[1] - a[1]) * d) / l]; };

/** A track along pts (corners cut at 45), with pads at the ends named. */
function track(pts, { c = 12, pads = [true, true] } = {}) {
  const p = chamfer(pts, c);
  const out = [];
  const q = p.slice();
  if (pads[0]) q[0] = toward(p[0], p[1], PAD - 1);
  if (pads[1]) q[q.length - 1] = toward(p[p.length - 1], p[p.length - 2], PAD - 1);
  out.push({ pts: q, w: T, cap: ['flat', pads[1] ? 'flat' : 'square'].map((x, i) => (pads[i] ? 'flat' : 'square')) });
  if (pads[0]) out.push(pad(p[0]));
  if (pads[1]) out.push(pad(p[p.length - 1]));
  return out;
}
const pad = (P) => ({ make: (f) => { const [x, y] = f(P); return [circle(x, y, PAD), circle(x, y, DRILL, true)]; } });
const joint = (P) => ({ make: (f) => { const [x, y] = f(P); return [circle(x, y, T * 0.85)]; } });
const loop = (pts, c) => ({ pts: chamfer([...pts, pts[0], pts[1]], c).slice(1, -1), w: T, cap: ['flat', 'flat'] });

export const D1 = {
  0: [
    { pts: chamfer([[20, 70], [20, 14], [80, 14], [80, 126], [20, 126], [20, 70]], 22).concat([[20, 60]]), w: T, cap: ['flat', 'flat'] },
    ...track([[34, 100], [66, 40]], { c: 0 }),
  ],
  1: [...track([[30, 32], [52, 14], [52, 124]], { c: 0 })],
  2: track([[20, 32], [36, 14], [64, 14], [80, 30], [80, 56], [20, 112], [20, 126], [84, 126]], { c: 6, pads: [true, false] }),
  3: [
    ...track([[20, 28], [34, 14], [66, 14], [80, 28], [80, 54], [68, 66], [38, 66]], { c: 6 }),
    ...track([[66, 66], [82, 80], [82, 112], [68, 126], [34, 126], [20, 112]], { c: 6, pads: [false, true] }),
    joint([66, 66]),
  ],
  4: [
    ...track([[54, 14], [20, 56], [20, 88], [86, 88]], { c: 6, pads: [true, false] }),
    ...track([[66, 48], [66, 124]], { c: 0 }),
    joint([66, 88]),
  ],
  5: track([[82, 14], [22, 14], [22, 62], [66, 62], [82, 78], [82, 110], [66, 126], [20, 126]], { c: 8 }),
  6: [
    ...track([[78, 14], [36, 14], [20, 30], [20, 110], [36, 126], [66, 126], [82, 110], [82, 82], [66, 66], [20, 66]], { c: 8, pads: [true, false] }),
    joint([20, 66]),
  ],
  7: track([[18, 14], [82, 14], [82, 32], [46, 72], [46, 124]], { c: 6, pads: [true, true] }),
  8: [
    loop([[26, 14], [74, 14], [74, 62], [26, 62]], 12),
    loop([[20, 66], [80, 66], [80, 126], [20, 126]], 14),
    joint([50, 64]),
  ],
  9: [
    ...track([[22, 126], [64, 126], [80, 110], [80, 30], [64, 14], [36, 14], [20, 30], [20, 50], [36, 66], [80, 66]], { c: 8, pads: [true, false] }),
    joint([80, 66]),
  ],
};

export const D_slash = track([[68, 16], [32, 124]], { c: 0 });
