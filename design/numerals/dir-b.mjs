// Direction B: Neon tube.
// Each digit is bent from one or two lengths of glass tube of constant bore,
// the way the signs over the road are made: round bends, never sharp corners;
// where the tube has to jump, it stops (a blacked-out gap) and starts again.
// The hardware is a separate layer ("hw"): electrode caps at the tube ends and
// the clips that hold the tube off the board. In the game the tube glows and
// the hardware sits dark in front of it.
import { line, arc, cubic, path, bent } from './geom.mjs';

const T = 11; // tube bore
const norm = (a) => { const l = Math.hypot(a[0], a[1]) || 1; return [a[0] / l, a[1] / l]; };

/** A tube: the glass, plus electrode caps at both ends and clips at the given fractions. */
function tube(pts, clips = [], ends = [true, true]) {
  const out = [{ pts, w: T, cap: ['round', 'round'] }];
  const n = pts.length;
  const endcap = (P, Q) => {
    // a short collar just inside the end, wider than the glass
    const d = norm([P[0] - Q[0], P[1] - Q[1]]);
    return { pts: [[P[0] - d[0] * 7, P[1] - d[1] * 7], [P[0] - d[0] * 1, P[1] - d[1] * 1]], w: T + 5, cap: ['flat', 'flat'], layer: 'hw' };
  };
  if (ends[0]) out.push(endcap(pts[0], pts[1]));
  if (ends[1]) out.push(endcap(pts[n - 1], pts[n - 2]));
  // clips: a thin bar across the tube at a fraction of its length
  const cum = [0];
  for (let i = 1; i < n; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  for (const f of clips) {
    const sv = f * cum[n - 1];
    let i = 1;
    while (i < n - 1 && cum[i] < sv) i++;
    const k = (sv - cum[i - 1]) / (cum[i] - cum[i - 1] || 1);
    const P = [pts[i - 1][0] + k * (pts[i][0] - pts[i - 1][0]), pts[i - 1][1] + k * (pts[i][1] - pts[i - 1][1])];
    const d = norm([pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]]);
    const nn = [d[1], -d[0]];
    out.push({ pts: [[P[0] - nn[0] * 9, P[1] - nn[1] * 9], [P[0] + nn[0] * 9, P[1] + nn[1] * 9]], w: 3.4, cap: ['round', 'round'], layer: 'hw' });
  }
  return out;
}

export const B1 = {
  0: tube(bent([[46, 13], [20, 13], [20, 127], [80, 127], [80, 13], [56, 13]], 24), [0.28, 0.72]),
  1: tube(bent([[33, 32], [55, 13], [55, 127]], 6), [0.55]),
  2: tube(path(arc(50, 41, 30, 28, 172, 360), cubic([80, 41], [80, 70], [36, 96], [20, 118]), bent([[20, 118], [20, 127], [82, 127]], 5)), [0.2, 0.62]),
  3: [
    ...tube(arc(49, 40, 30, 27, 196, 448), [0.3], [true, false]),
    ...tube(arc(50, 97, 32, 30, -76, 162), [0.62], [false, true]),
  ],
  4: [
    ...tube(bent([[60, 13], [18, 92], [84, 92]], 5), [0.25, 0.8]),
    ...tube(line([66, 54], [66, 127]), [0.6]),
  ],
  5: tube(path(bent([[81, 13], [24, 13], [22, 62]], 7), cubic([22, 62], [40, 52], [82, 52], [82, 90]), cubic([82, 90], [82, 132], [28, 134], [18, 110])), [0.2, 0.7]),
  6: tube(path(cubic([75, 15], [40, 15], [18, 52], [18, 94]), arc(50, 95, 32, 32, 180, -160)), [0.25, 0.7]),
  7: tube(bent([[18, 13], [82, 13], [42, 127]], 6), [0.22, 0.7]),
  8: [
    ...tube(arc(50, 39, 27, 26, -60, 245), [0.5]),
    ...tube(arc(50, 97, 32, 30, -60, 245), [0.5]),
  ],
  9: tube(path(arc(50, 44, 30, 30, 0, -355), cubic([80, 44], [80, 90], [70, 114], [40, 127])), [0.35, 0.82]),
};

export const B_slash = tube(line([70, 12], [30, 128]), [0.5]);
