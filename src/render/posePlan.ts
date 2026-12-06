/**
 * Who stands where on the pause screen (src/render/pauseScene.ts): the riders of your high score, posed
 * facing the camera. Pure, so the tests can check it without a browser.
 */
import { factorise } from '../sim/primes';

/** the most riders drawn; a prime with more riders than fit shows a few and a "× n" for the rest */
export const POSE_MAX_RIDERS = 12;
/** the most riders of one prime drawn side by side (2⁴⁰ shows four 2s and "× 36") */
export const POSE_MAX_PACK = 4;
/** the middle rider's turn (radians): a three-quarter view */
export const THREE_QUARTER = 0.3;

export interface PosedRider {
  prime: number;
  /** across (metres, + is the camera's right) and depth (+ is further from the camera) */
  x: number;
  z: number;
  /** which row, 0 at the front */
  row: number;
  /** turned this far (radians) from facing the camera, outward on its side */
  turn: number;
  /** riders of this prime not drawn, to be shown as "× n" beside this one (0 for most) */
  more: number;
}

/**
 * Who stands where. Biggest in the middle, smaller to the sides (Ed, 2026-12-06): the riders, largest
 * prime first, take the places centre, left, right, further left, further right… so 360 = 5 × 3 × 3 × 2 × 2 × 2
 * puts the 5 in the middle, a 3 either side of it and the 2s outside them. Up to `perRow` stand in the
 * front row; the rest stand behind in the gaps, in the same order. Pure, for the tests.
 */
export function poseFormation(peak: number, perRow: number, spacing = 1.3): PosedRider[] {
  const factors = factorise(Math.max(2, peak));
  // How many riders of each prime are drawn: one each first (there are at most 13 different primes
  // below the ceiling), then a pack fills out, largest prime first, while there is room.
  const shown = factors.map(() => 1);
  let total = factors.length;
  for (let pass = 1; pass < POSE_MAX_PACK && total < POSE_MAX_RIDERS; pass++) {
    for (let i = 0; i < factors.length && total < POSE_MAX_RIDERS; i++) {
      if (factors[i].e > shown[i]) {
        shown[i]++;
        total++;
      }
    }
  }
  const list: { prime: number; more: number }[] = [];
  factors.forEach((f, i) => {
    for (let k = 0; k < shown[i]; k++) list.push({ prime: f.p, more: k === shown[i] - 1 ? f.e - shown[i] : 0 });
  });
  // The front row has the biggest in the very middle, so it takes an odd number of riders; the rest stand
  // behind in the gaps (a lone smaller rider over the leader's shoulder, at 360).
  const rows: (typeof list)[] = [];
  let front = Math.min(perRow, list.length);
  // (two riders stand side by side: the bigger nearer the middle, a step ahead, in a slight V)
  if (front % 2 === 0 && front > 2) front--;
  rows.push(list.slice(0, front));
  for (let i = front; i < list.length; i += perRow) rows.push(list.slice(i, i + perRow));
  const out: PosedRider[] = [];
  rows.forEach((row, r) => {
    // centre-out places: the front row 0, −1, +1, −2, +2 …; a row behind in the gaps, −½, +½, −1½ …
    const places = row.map((_, k) =>
      r === 0 && row.length === 2
        ? [-0.4, 0.6][k]
        : r === 0
          ? Math.ceil(k / 2) * (k % 2 ? -1 : 1)
          : (k % 2 ? 1 : -1) * (Math.floor(k / 2) + 0.5),
    );
    const widen = 1 + 0.08 * r;
    row.forEach((rider, k) => {
      const x = places[k] * spacing * widen;
      const side = Math.abs(places[k]);
      out.push({
        prime: rider.prime,
        more: rider.more,
        row: r,
        x,
        // A V: the leader nearest the camera, each further one out a step further back, so the formation
        // recedes on both sides in steep perspective.
        z: (r * 2.0 + 0.85 * side) * (spacing / 1.3),
        // Turned outward on each side; the middle one in three-quarter view, never dead on (its headlights
        // straight at a camera on the ground blow the picture out).
        turn: places[k] === 0 ? THREE_QUARTER : Math.sign(places[k]) * Math.min(0.6, 0.3 + 0.07 * side),
      });
    });
  });
  return out;
}

