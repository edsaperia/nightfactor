/**
 * How a lane an obstacle blocks must read from the rider's seat (Ed, 2026-12-10: "The standing mechs I have seen look
 * like their feet are blocks", "Can we relax this rule to a degree and do a redesign pass?", "I think all obstacles can
 * relax on this rule"): not solid, but no way through. The rule and its measure live here, for the tests
 * (test/solidLanes.test.ts holds every catalogue kind to it) and for any builder checking a new obstacle.
 *
 * Seen from behind along the road, at ride height (the road to a rider's head, `top` model units: the drawing is 1.25
 * wider and 1.3 taller, so 1.15 is 1.87 m), across the lane (`span` either side of its centre, a little inside the
 * hit-box's 1.1), anywhere along its hit-box, over the part of the lane the thing spans (where it is met at ride
 * height, or stands over the road above it: between a mech's legs, under a lorry's body; not the room beside a cone):
 * no clear opening from the road to `top` wider than `opening` (0.48 units, 0.6 m drawn: a bike and rider are about
 * 0.8 m wide), and at least `cover` of that span met by what stands there (legs, wheels, feet, scenery). Daylight
 * between legs, under a chassis or round feet is fine within that. It relaxes the solid rule it replaces (no gap over
 * 10 cm), so whatever passed that passes this.
 */
import type { Model } from './obstacleModels';

export const LANE_READS_BLOCKED = { top: 1.15, span: 1.0, opening: 0.48, cover: 0.5 };

/** How a lane reads: the widest opening from the road to `top` (model units) and the share of its span met. */
export interface LaneRead {
  opening: number;
  cover: number;
}

const STEP = 0.05;

/**
 * A model's triangles as flat arrays (x, y, z of each corner), gathered once (laneReads). A part already laid out
 * triangle by triangle in a plain array of floats (every obstacle model's) is copied whole, and a model of one such
 * part is read as it is: the same numbers as reading it corner by corner.
 */
function triangles(m: Model): Float32Array {
  const parts: Float32Array[] = [];
  let length = 0;
  for (const g of Object.values(m.geos)) {
    if (!g) continue;
    const p = g.attributes.position;
    const idx = g.index;
    const flat = !idx && !(p as { isInterleavedBufferAttribute?: boolean }).isInterleavedBufferAttribute && !p.normalized && p.itemSize === 3 && p.array instanceof Float32Array;
    if (flat) {
      const a = p.array as Float32Array;
      parts.push(a.length === p.count * 3 ? a : a.subarray(0, p.count * 3));
    } else {
      const out: number[] = [];
      const n = idx ? idx.count : p.count;
      for (let i = 0; i < n; i++) {
        const j = idx ? idx.getX(i) : i;
        out.push(p.getX(j), p.getY(j), p.getZ(j));
      }
      parts.push(new Float32Array(out));
    }
    length += parts[parts.length - 1].length;
  }
  if (parts.length === 1) return parts[0];
  const all = new Float32Array(length);
  let o = 0;
  for (const a of parts) {
    all.set(a, o);
    o += a.length;
  }
  return all;
}

/**
 * How each lane of `m` reads (a model built in its own frame: its first lane's centre at x = 0, the next `column` on,
 * the riders coming from +z). `half` is the hit-box's half length along the road; `boxes`, where each lane's box stands
 * along the road relative to the first (a long vehicle on a diagonal), 0 otherwise. Columns across the lane every 5 cm:
 * a column is met where some triangle of the model, reaching past its lane's box's far end (what stands behind its near
 * end still closes the view), crosses it between the road and `top`; spanned where it is met or something of the model
 * within its box stands over it above `top`. The triangles are laid on the columns directly (as rays along the road
 * from behind would find them, without casting them), once per model.
 */
export function laneReads(m: Model, lanes: number, half: number, column: number, boxes: number[] = [], rule = LANE_READS_BLOCKED): LaneRead[] {
  const t = triangles(m);
  const cols = Math.round((2 * rule.span) / STEP) + 1;
  const out: LaneRead[] = [];
  for (let lane = 0; lane < lanes; lane++) {
    const far = (boxes[lane] ?? 0) - half;
    const near = (boxes[lane] ?? 0) + half;
    const x0 = lane * column - rule.span;
    const met = new Uint8Array(cols);
    const over = new Uint8Array(cols);
    for (let i = 0; i < t.length; i += 9) {
      const ax = t[i], ay = t[i + 1], az = t[i + 2];
      const bx = t[i + 3], by = t[i + 4], bz = t[i + 5];
      const cx = t[i + 6], cy = t[i + 7], cz = t[i + 8];
      const zmax = Math.max(az, bz, cz);
      if (zmax < far) continue;
      const lo = Math.max(0, Math.ceil((Math.min(ax, bx, cx) - x0) / STEP - 1e-9));
      const hi = Math.min(cols - 1, Math.floor((Math.max(ax, bx, cx) - x0) / STEP + 1e-9));
      if (lo > hi) continue;
      const inBox = Math.min(az, bz, cz) <= near;
      for (let c = lo; c <= hi; c++) {
        const x = x0 + c * STEP;
        // Where the line x across the triangle (seen from behind) meets its edges: the heights it covers there.
        let ylo = Infinity;
        let yhi = -Infinity;
        const edge = (px: number, py: number, qx: number, qy: number): void => {
          if ((px - x) * (qx - x) > 0) return;
          const y = px === qx ? Math.min(py, qy) : py + ((x - px) / (qx - px)) * (qy - py);
          const y2 = px === qx ? Math.max(py, qy) : y;
          ylo = Math.min(ylo, y);
          yhi = Math.max(yhi, y2);
        };
        edge(ax, ay, bx, by);
        edge(bx, by, cx, cy);
        edge(cx, cy, ax, ay);
        if (ylo > yhi) continue;
        if (ylo <= rule.top && yhi >= STEP) met[c] = 1;
        if (yhi > rule.top && inBox) over[c] = 1;
      }
    }
    let run = 0;
    let worst = 0;
    let n = 0;
    let m2 = 0;
    for (let c = 0; c < cols; c++) {
      if (met[c]) {
        m2++;
        n++;
        run = 0;
      } else if (over[c]) {
        n++;
        worst = Math.max(worst, ++run);
      } else run = 0;
    }
    out.push({ opening: worst * STEP, cover: n ? m2 / n : 1 });
  }
  return out;
}

/** Why a lane does not read as blocked under `rule`, or null when it does. */
export function readsBlocked(r: LaneRead, rule = LANE_READS_BLOCKED): string | null {
  if (r.opening > rule.opening + 1e-6) return `an opening ${r.opening.toFixed(2)} wide`;
  if (r.cover < rule.cover) return `only ${Math.round(r.cover * 100)}% of it covered`;
  return null;
}
