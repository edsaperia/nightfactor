/**
 * A long vehicle lying on a diagonal across two, three or four lanes, at its full size (Ed, 2026-12-10, question 566:
 * "why would you shrink a vehicle? if they want to fit on two lanes, they can sit on a diagonal"). Shared by the rules
 * (where each lane's obstacle stands along the road) and the drawing (where the vehicle lies), so the two agree.
 *
 * In the drawing's model units (metres before OBSTACLE_SCALE), across the road x (lanes `column` apart, the leftmost
 * lane's centre at 0) and along it z, +z toward the bikes. The vehicle `len` long and `across` wide lies with its
 * middle between its lanes, turned off the road's line by the turn at which it reaches its lanes' outer edges (less a
 * little): two lanes take a shallow diagonal, three or four a steeper one. Each lane's hit-box (half length `boxL`)
 * stands so that the vehicle's front edge over that lane, half a unit either side of its centre, is in the front half
 * of the box, its end toward the bikes where the vehicle is nearest over the lane: so a bike in that lane meets the box
 * where it meets the vehicle (test/solidLanes.test.ts), and neighbouring boxes overlap along the road, so nothing slips
 * between them. Pure, so the tests reach it without Three.js.
 */

/** Its lanes' outer edges, as a share of them (its ends taper: cabs, rounded roofs). */
const REACH = 1;
/** Over a lane, its front edge is taken half a unit either side of the lane's centre (a bike's width and then some). */
const BAND = 0.5;
/** Neighbouring lanes' boxes overlap along the road by at least this much (model units). */
const OVERLAP = 0.2;

export interface Diagonal {
  /** the turn off the road's line, radians, signed: + when its right end is the nearer to the bikes */
  turn: number;
  /** where its middle stands across, model units from the leftmost lane's centre */
  x: number;
  /** each lane's box centre along the road, left to right, model units relative to the vehicle's middle (+ toward the bikes) */
  boxes: number[];
}

/** The largest z of a rectangle (half length A along unit u, half width B) at x, or -Infinity where x misses it. */
function frontAt(x: number, ux: number, uz: number, A: number, B: number): number {
  // Corners, in order round the rectangle: (±A along u) and (±B along n), n = (uz, -ux).
  const nx = uz;
  const nz = -ux;
  const cs: [number, number][] = [
    [A * ux + B * nx, A * uz + B * nz],
    [A * ux - B * nx, A * uz - B * nz],
    [-A * ux - B * nx, -A * uz - B * nz],
    [-A * ux + B * nx, -A * uz + B * nz],
  ];
  let best = -Infinity;
  for (let i = 0; i < 4; i++) {
    const [x0, z0] = cs[i];
    const [x1, z1] = cs[(i + 1) % 4];
    if ((x < Math.min(x0, x1)) || (x > Math.max(x0, x1))) continue;
    const z = x1 === x0 ? Math.max(z0, z1) : z0 + ((x - x0) / (x1 - x0)) * (z1 - z0);
    best = Math.max(best, z);
  }
  return best;
}

/**
 * How a vehicle `len` long and `across` wide lies on a diagonal across `lanes` lanes `column` apart, its lanes' boxes
 * `boxL` long either side of their centres, its right end the nearer when `slant` is 1 (the left when -1); or null when
 * it cannot: too short to reach across them, or so shallow that its front edge over one lane falls further than a box's
 * half length, or its lanes' boxes would not overlap along the road.
 */
export function diagonalOf(len: number, across: number, lanes: number, column: number, boxL: number, slant: 1 | -1 = 1): Diagonal | null {
  const R = lanes * column * REACH;
  if (Math.hypot(len, across) <= R || across >= R) return null;
  // The turn t at which len·sin t + across·cos t = R, rising from t = 0 to its top at atan(len / across).
  let lo = 0;
  let hi = Math.atan2(len, across);
  for (let i = 0; i < 60; i++) {
    const t = (lo + hi) / 2;
    if (len * Math.sin(t) + across * Math.cos(t) < R) lo = t;
    else hi = t;
  }
  const t = (lo + hi) / 2;
  const ux = Math.sin(t);
  const uz = Math.cos(t);
  const mid = ((lanes - 1) * column) / 2;
  const boxes: number[] = [];
  for (let i = 0; i < lanes; i++) {
    let most = -Infinity;
    let least = Infinity;
    for (let k = 0; k <= 10; k++) {
      const z = frontAt(i * column - mid - BAND + (2 * BAND * k) / 10, ux, uz, len / 2, across / 2);
      if (z === -Infinity) return null;
      most = Math.max(most, z);
      least = Math.min(least, z);
    }
    // Its end toward the bikes where the vehicle is nearest over the lane; all of the lane's front edge in its front half.
    if (most - least > boxL) return null;
    boxes.push(most - boxL);
  }
  for (let i = 1; i < lanes; i++) if (Math.abs(boxes[i] - boxes[i - 1]) > 2 * boxL - OVERLAP) return null;
  // (Worked out for the right end nearer; the left end nearer is its mirror image.)
  return slant > 0 ? { turn: t, x: mid, boxes } : { turn: -t, x: mid, boxes: [...boxes].reverse() };
}

/**
 * A rectangle `len` long and `across` wide, centred at the lanes' middle and turned `turn` off the road's line (signed,
 * as Diagonal.turn): over each of `lanes` lanes, half a unit either side of its centre, the nearest and farthest its
 * front edge comes (model units, + toward the bikes), left to right; null where it misses a lane. The drawing uses it to
 * stand a vehicle whose own size differs a little from its class's box so its front edge is in each lane's box.
 */
export function frontBands(len: number, across: number, turn: number, lanes: number, column: number): { least: number; most: number }[] | null {
  const ux = Math.sin(turn);
  const uz = Math.cos(turn);
  const mid = ((lanes - 1) * column) / 2;
  const out: { least: number; most: number }[] = [];
  for (let i = 0; i < lanes; i++) {
    let most = -Infinity;
    let least = Infinity;
    for (let k = 0; k <= 10; k++) {
      const z = frontAt(i * column - mid - BAND + (2 * BAND * k) / 10, ux, uz, len / 2, across / 2);
      if (z === -Infinity) return null;
      most = Math.max(most, z);
      least = Math.min(least, z);
    }
    out.push({ least, most });
  }
  return out;
}
