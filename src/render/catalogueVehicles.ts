/**
 * The obstacle catalogue's vehicles lying down or across lanes (src/render/obstacleCatalogue.ts): how a long vehicle
 * lies (on its wheels, its side or its roof), fitted to its lanes on its side, laid on a diagonal across two to four
 * lanes (layVehicle, layDiagonal, diagonalBoxes), the long diagonals and their paints, and a vehicle laid across a lane
 * (layAcross). obstacleCatalogue.ts re-exports what the rest of the game imports from it.
 */
import * as THREE from 'three';
import { makeRng, pick, range, type Rng } from '../sim/rng';
import { BUILDERS, Kit } from './obstacleModels';
import {
  apc, COLUMN, FADED, launcher, truck
} from './obstacleKit';
import { diagonalOf, frontBands } from '../sim/diagonal';
import { Box, Variant } from './catalogueBase';
import { inLivery } from './catalogueMechs';

// --- Long vehicles on a diagonal across lanes -----------------------------------------

/** How a long vehicle lies across its lanes: on its wheels, on its side or on its roof. */
export type Lying = 'upright' | 'side' | 'roof';
export const LYING_NAMES: Record<Lying, string> = { upright: 'on its wheels', side: 'on its side', roof: 'on its roof' };

/** A vehicle as `draw` builds it, measured once: how far it reaches and its triangles (its paint and metal). */
export interface Probe {
  box: THREE.Box3;
  tris: Float32Array[];
}
export const probes = new WeakMap<(k: Kit) => void, Probe>();
export function probeOf(draw: (k: Kit) => void): Probe {
  const got = probes.get(draw);
  if (got) return got;
  const probe = new Kit(1);
  draw(probe);
  // (measured from its parts as they were made: not merged, nor its edge strips laid)
  const out = probe.measure();
  probes.set(draw, out);
  return out;
}

/** How far a vehicle as `draw` builds it reaches (its paint and metal: lights and flames aside), model units. */
export function boundsOf(draw: (k: Kit) => void): THREE.Box3 {
  return probeOf(draw).box.clone();
}

/**
 * Which face of a vehicle on its side is toward the bikes (Ed, 2026-12-10, question 600: "1", the build's dice choose
 * either way): its roof or its underside.
 */
export type Show = 'roof' | 'underside';
export const SHOW_NOTES: Record<Show, string> = { roof: 'its roof toward you', underside: 'its underside toward you' };

/** How layVehicle tips it (its turn about the road's line, +1 or -1) so `show` faces the bikes once turned by `yaw`. */
export function leanFor(yaw: number, show: Show): 1 | -1 {
  // Tipped by `lean`, its roof points along -lean on its own x; turned by yaw that is toward +z when lean·sin(yaw) > 0.
  const toward: 1 | -1 = Math.sin(yaw) >= 0 ? 1 : -1;
  return show === 'roof' ? toward : (-toward as 1 | -1);
}

/** Ride height and the open-lane height in model units, as the tests measure (test/acrossLanes.test.ts). */
export const SIDE_RIDE = 0.95;
export const SIDE_OPEN = 2.5 / 1.25;
/** How finely a vehicle's outline on its side is sampled along each slice (model units). */
export const SIDE_STEP = 0.04;

/**
 * Where a vehicle on its side stands so that every lane it blocks is met at ride height in that lane's own box, and
 * nothing of it below 2.5 m reaches outside its lanes, whichever face is toward the bikes (question 600). Its real
 * surfaces are sampled tipped as layVehicle tips it (its outline uneven: a cab lower than its body, a loader or a
 * ladder standing out), then a turn near `yaw` and a shift across near `x` are searched for, and the distance along
 * the road chosen as for any diagonal: its front over every lane as near its box's end as it can be. `starts`: where
 * each lane's box starts along the road (model frame, + toward the bikes), `len` the boxes' length. Null if none fits.
 */
export function fitSide(draw: (k: Kit) => void, show: Show, yaw: number, x: number, lanes: number, starts: number[], len: number, body?: number): { x: number; z: number; yaw: number } | null {
  const { box: b, tris: arrays } = probeOf(draw);
  const height = b.max.y - Math.min(0, b.min.y);
  const tall = Math.min(height, body ?? height);
  const width = b.max.x - b.min.x;
  const cx = (b.min.x + b.max.x) / 2;
  const cz = (b.min.z + b.max.z) / 2;
  // Its surfaces tipped as layVehicle tips it (across x', up y', along z'): sliced at the heights a rider's sight is
  // measured at (0.1 to 0.9), each slice sampled along its length (what a rider meets), and its corners below 2.5 m
  // (what must stay in its lanes).
  const tipped = (lean: 1 | -1, t: Float32Array, o: number): [number, number, number] => [lean * (tall / 2 - t[o + 1]), lean * (t[o] - cx) + width / 2, t[o + 2] - cz];
  const sample = (lean: 1 | -1): { ride: [number, number][]; low: [number, number][] } => {
    const ride: [number, number][] = [];
    const low: [number, number][] = [];
    for (const t of arrays) for (let o = 0; o + 8 < t.length; o += 9) {
      const v = [tipped(lean, t, o), tipped(lean, t, o + 3), tipped(lean, t, o + 6)];
      for (const p of v) if (p[1] < SIDE_OPEN) low.push([p[0], p[2]]);
      const lo = Math.min(v[0][1], v[1][1], v[2][1]);
      const hi = Math.max(v[0][1], v[1][1], v[2][1]);
      for (let h = 0.1; h <= SIDE_RIDE; h += 0.1) {
        if (h < lo || h > hi) continue;
        // Where the slice at h crosses the triangle's edges: a segment, sampled along its length.
        const ends: [number, number][] = [];
        for (let e = 0; e < 3; e++) {
          const a = v[e];
          const b = v[(e + 1) % 3];
          if ((a[1] - h) * (b[1] - h) > 0 || a[1] === b[1]) continue;
          const f = (h - a[1]) / (b[1] - a[1]);
          ends.push([a[0] + (b[0] - a[0]) * f, a[2] + (b[2] - a[2]) * f]);
        }
        if (ends.length < 2) continue;
        const [p0, p1] = ends;
        const n = Math.max(1, Math.ceil(Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) / SIDE_STEP));
        for (let q = 0; q <= n; q++) ride.push([p0[0] + ((p1[0] - p0[0]) * q) / n, p0[1] + ((p1[1] - p0[1]) * q) / n]);
      }
    }
    return { ride, low };
  };
  const edge = COLUMN / 2;
  const cols = 21;
  const sampled = new Map<number, ReturnType<typeof sample>>();
  const tries: [number, number][] = [];
  for (let i = 0; i <= 30; i++) for (const dx of [0, -0.1, 0.1, -0.2, 0.2]) for (const s of i ? [1, -1] : [1]) tries.push([s * i * 0.01, dx]);
  tries.sort((p, q) => Math.abs(p[0]) + Math.abs(p[1]) * 0.2 - (Math.abs(q[0]) + Math.abs(q[1]) * 0.2));
  for (const [dyaw, dx] of tries) {
    const yw = yaw + dyaw;
    const lean = leanFor(yw, show);
    if (!sampled.has(lean)) sampled.set(lean, sample(lean));
    const { ride: rideCells, low: lowCells } = sampled.get(lean)!;
    const cs = Math.cos(yw);
    const sn = Math.sin(yw);
    const X = x + dx;
    // Nothing below 2.5 m outside its lanes.
    let out = false;
    for (const [px, pz] of lowCells) {
      const wx = X + px * cs + pz * sn;
      if (wx < -edge || wx > (lanes - 1) * COLUMN + edge) {
        out = true;
        break;
      }
    }
    if (out) continue;
    // Its front at ride height over each column of each lane (relative to its centre along the road).
    const front: number[] = new Array(lanes * cols).fill(-Infinity);
    for (const [px, pz] of rideCells) {
      const wx = X + px * cs + pz * sn;
      const wz = -px * sn + pz * cs;
      for (let lane = 0; lane < lanes; lane++) {
        const f = (wx - lane * COLUMN + 0.5) / 0.05;
        const c = Math.round(f);
        if (c < 0 || c >= cols || Math.abs(f - c) > 0.8) continue;
        const i = lane * cols + c;
        if (wz > front[i]) front[i] = wz;
      }
    }
    if (front.some((f) => f === -Infinity)) continue;
    let lo = -Infinity;
    let hi = Infinity;
    let end = Infinity;
    front.forEach((f, i) => {
      const s0 = starts[Math.floor(i / cols)];
      lo = Math.max(lo, s0 + 0.05 - f);
      hi = Math.min(hi, s0 + len + 0.25 - f);
      end = Math.min(end, s0 + len - f);
    });
    if (lo > hi) continue;
    return { x: X, z: Math.max(lo, Math.min(hi, end)), yaw: yw };
  }
  return null;
}

/**
 * Lay a vehicle in a frame centred on its middle, turned by `yaw` about the upright: upright, on its side (tipped
 * over about its body's middle, `body` tall where something on its roof reaches higher) or on its roof. `draw` builds
 * it on its wheels along the road, into the kit it is given; how far it really reaches is measured first, so it lies
 * centred. Upright, daylight shows under it between its wheels, as it does under any vehicle (Ed, 2026-12-10: "why?
 * daylight under them is what they look like"; too low for a bike: test/solidLanes.test.ts). Returns how tall it stands.
 */
export function layVehicle(
  k: Kit,
  at: [number, number, number],
  yaw: number,
  lying: Lying,
  draw: (k: Kit) => void,
  body?: number,
  place?: (len: number, across: number) => { dz: number; yaw: number },
  show?: Show,
): number {
  const b = boundsOf(draw);
  const len = b.max.z - b.min.z;
  const width = b.max.x - b.min.x;
  const height = b.max.y - Math.min(0, b.min.y);
  const cx = (b.min.x + b.max.x) / 2;
  const tall = Math.min(height, body ?? height);
  const cz = (b.min.z + b.max.z) / 2;
  // `place`: how far along the road to move it and how to turn it, from its own footprint (layDiagonal).
  if (place) {
    const p = place(len, lying === 'side' ? tall : width);
    at = [at[0], at[1], at[2] + p.dz];
    yaw = p.yaw;
  }
  // On its side: which way it is tipped, so its roof (or its underside) faces the bikes (+z) as `show` asks.
  const lean = show ? leanFor(yaw, show) : yaw >= 0 ? 1 : -1;
  const centred = () =>
    k.frame([-cx, 0, -cz], [0, 0, 0], 1, () => draw(k));
  k.frame(at, [0, yaw, 0], 1, () => {
    if (lying === 'upright') centred();
    // (On its side, its body centred: what stands on its roof, a pantograph or a beacon bar, reaches out beyond.)
    else if (lying === 'side') k.frame([lean * tall / 2, width / 2, 0], [0, 0, lean * Math.PI / 2], 1, centred);
    else k.frame([0, height, 0], [0, 0, Math.PI], 1, centred);
  });
  return lying === 'side' ? width : height;
}

/**
 * Lay a long vehicle on the diagonal across `lanes` lanes at its full size (Ed, 2026-12-10, question 566: "why would you
 * shrink a vehicle? if they want to fit on two lanes, they can sit on a diagonal"), where the rules put it: diagonalOf
 * (src/sim/diagonal.ts) on its class's box, as diagonalStagger in the rules, its right end the nearer for `slant` 1. The
 * model is built from the leftmost lane's box centre (that lane draws it, at its own distance along the road); each
 * other lane's box stands where the rules stand that lane's obstacle. Faces either way. Returns how tall it stands.
 */
export function layDiagonal(k: Kit, box: Box, lanes: number, slant: 1 | -1, lying: Lying, draw: (k: Kit) => void, facing = 1, show?: Show): number {
  const g = diagonalOf(box.L * 2, box.W * 2, lanes, COLUMN, box.L, slant);
  if (!g) throw new Error(`no diagonal across ${lanes} lanes for a box ${box.L * 2} long`);
  // On its side with a face chosen (question 600): stood by its real outline, tipped the way the dice say.
  if (lying === 'side' && show) {
    const b = boundsOf(draw);
    const own = diagonalOf(b.max.z - b.min.z, b.max.y - Math.min(0, b.min.y), lanes, COLUMN, box.L, slant) ?? g;
    const fit = fitSide(draw, show, own.turn + (facing < 0 ? Math.PI : 0), g.x, lanes, g.boxes.map((z) => z - g.boxes[0]), box.L);
    if (fit) return layVehicle(k, [fit.x, 0, fit.z], fit.yaw, lying, draw, undefined, undefined, show);
  }
  // Its own size differs a little from its class's box (a refuse truck's loader, a robo-bus's width, a tram's
  // pantograph lying on the road beside it): turned by its own size, at its full size, so its own footprint reaches
  // its lanes' outer edges and no further (nothing of it below 2.5 m in a lane the rules leave open: the coordinator,
  // 2026-12-10), then moved along the road so that its own front edge over every lane is in the front half of that
  // lane's box, as near its end as it can be.
  const place = (len: number, across: number): { dz: number; yaw: number } => {
    const own = diagonalOf(len, across, lanes, COLUMN, box.L, slant) ?? g;
    const bands = frontBands(len, across, own.turn, lanes, COLUMN);
    const yaw = own.turn + (facing < 0 ? Math.PI : 0);
    if (!bands) return { dz: 0, yaw };
    let hi = Infinity;
    let lo = -Infinity;
    bands.forEach((f, i) => {
      hi = Math.min(hi, g.boxes[i] + box.L - f.most);
      lo = Math.max(lo, g.boxes[i] + 0.3 - f.least);
    });
    // (Where both cannot hold, its edge in every lane's box comes first: a front a little nearer than a box's end is
    // met a moment early, one behind its box would leave the lane open.)
    return { dz: lo <= hi ? hi : lo, yaw };
  };
  // (On its side its footprint is its whole height, what stands on its roof lying on the road with it.)
  return layVehicle(k, [g.x, 0, -g.boxes[0]], g.turn, lying, draw, undefined, place);
}

/** Where each lane's box stands along the road for a diagonal piece of this class box, relative to the leftmost lane's (model units, + toward the bikes). */
export function diagonalBoxes(box: Box, lanes: number, slant: 1 | -1): number[] | null {
  const g = diagonalOf(box.L * 2, box.W * 2, lanes, COLUMN, box.L, slant);
  return g ? g.boxes.map((z) => z - g.boxes[0]) : null;
}

/**
 * A long vehicle on a diagonal across `lanes` lanes (layDiagonal): worn only where the rules lay one so (an obstacle's
 * `slant`), each way it lies in `lyings`, either end the nearer (builds: lying × 2, the slant in the low bit, set by the
 * rules), facing either way from the build's dice (seeded by the obstacle's id, never Math.random).
 */
export function longDiagonal(
  id: string,
  name: string,
  classes: ('truck' | 'heavy')[],
  lanes: 2 | 3 | 4,
  lyings: Lying[],
  draw: (k: Kit, box: Box, rng: Rng) => { debris: number; light?: THREE.Color; lightPower: number },
  /** which way it faces: either, from the build's dice; or always one way (1 or -1, its frame's), whichever end is nearer */
  faces: 0 | 1 | -1 = 0,
): Variant {
  return {
    id: `${id}-across${lanes}`, name: `${name} on a diagonal across ${['', '', 'two', 'three', 'four'][lanes]} lanes`, classes, lanes, weight: 1, builds: lyings.length * 2, diagonal: true,
    buildName: (b) => `${LYING_NAMES[lyings[b >> 1]]}, its ${b & 1 ? 'right' : 'left'} end nearer`,
    build(k, box, b, rng) {
      const lying = lyings[b >> 1];
      const slant: 1 | -1 = b & 1 ? 1 : -1;
      const dice = range(rng, 0, 1) < 0.5 ? -1 : 1;
      const facing = faces === 0 ? dice : faces;
      const seed = Math.floor(range(rng, 0, 1e9));
      // On its side, its roof or its underside toward the bikes, from the build's dice (question 600).
      const show: Show = seed % 2 ? 'underside' : 'roof';
      let out!: ReturnType<typeof draw>;
      const top = layDiagonal(k, box, lanes, slant, lying, (kk) => {
        const got = draw(kk, box, makeRng(seed));
        if (kk === k) out = got;
      }, facing, show);
      return { top, ...out, ...(lying === 'side' ? { note: SHOW_NOTES[show] } : {}) };
    },
  };
}

/** A truck kind on a diagonal (truck() builds it on its wheels along the road, its class's size). */
export function truckDiagonal(id: string, name: string, classes: ('truck' | 'heavy')[], lanes: 2 | 3 | 4, kind: Parameters<typeof truck>[1]['kind'], lyings: Lying[], paints: number[], lightPower = 26, faces: 0 | 1 | -1 = 0): Variant {
  return longDiagonal(id, name, classes, lanes, lyings, (k, box, rng) => {
    const paint = pick(rng, paints);
    k.tint = 1;
    truck(k, { kind, len: box.L * 2, width: box.W * 2, height: box.H, paint });
    k.tint = 0;
    return { debris: paint, lightPower };
  }, faces);
}

export const BUS_PAINTS = [FADED.dullRed, FADED.bleachedBlue, FADED.cream, FADED.sage, FADED.mustard, FADED.teal];
export const LORRY_PAINTS = [FADED.dullRed, FADED.bleachedBlue, FADED.offWhite, FADED.teal, FADED.mustard];

/**
 * Every long vehicle on a diagonal across two lanes (37 to 61), and the longest across three (37 to 61) and four (47 to
 * 61, the large class's too short to reach), where the rules lay them so (tuning.diagonalPairs, tuning.wideVehicles).
 * Each at its full size; on its wheels, its side, and its roof where that reads (a lorry upside down has its cab in the
 * air, a launcher on its side its rack over the road, daylight under either).
 */
export const LONG_DIAGONAL: Variant[] = ([2, 3, 4] as const).flatMap((lanes) => [
  ...(lanes === 4 ? [] : [
    truckDiagonal('bus', 'bus', ['truck'], lanes, 'bus', ['upright', 'side', 'roof'], BUS_PAINTS),
    truckDiagonal('box-truck', 'box truck', ['truck'], lanes, 'box', ['upright', 'side', 'roof'], [FADED.offWhite, FADED.sage, FADED.slate, FADED.dullRed, FADED.cream], 24),
    truckDiagonal('refuse', 'refuse truck', ['truck'], lanes, 'refuse', lanes === 3 ? ['upright'] : ['upright', 'side'], [FADED.sage], 24),
    truckDiagonal('fire-engine', 'fire engine', ['truck'], lanes, 'fire', ['upright', 'side'], [FADED.dullRed], 30),
    truckDiagonal('flatbed', 'container on a flatbed', ['truck'], lanes, 'flatbed', ['upright', 'side'], [FADED.slate], 24),
    // (Across two lanes on its wheels only: it is a little longer and wider than its class's box, and on its side reaches over.)
    // (On its wheels only: on its side the pod on its roof lies on the road beside it, and its body falls short of a lane.)
    longDiagonal('robo-bus', 'derelict robo-bus', ['truck'], lanes, ['upright'], (k, _box, rng) => {
      const out = BUILDERS.bus(k, 0, rng);
      return { debris: out.debris, light: out.light, lightPower: out.lightPower ?? 26 };
    }),
  ]),
  // (Across two lanes, on the shallowest diagonal, a tanker on its side or roof and a lorry on its side leave daylight
  // under their curved flanks at a bike's height: there on their wheels, the lorry on its roof too.)
  // (Not across two lanes: on the shallowest diagonal its rounded tank end leaves a sliver of a lane open; on its side
  // across three neither.)
  ...(lanes === 2 ? [] : [truckDiagonal('tanker', 'tanker', ['heavy'], lanes, 'tanker', ['upright'], [FADED.offWhite], 30)]),
  truckDiagonal('artic', 'articulated lorry', ['heavy'], lanes, 'artic', lanes === 2 ? ['upright', 'roof'] : lanes === 3 ? ['upright'] : ['upright', 'side'], LORRY_PAINTS),
  // (On their wheels only: on its side a transporter's top deck, a tram's pantograph, lies on the road beside it and its
  // body falls short of a lane.)
  truckDiagonal('transporter', 'car transporter', ['heavy'], lanes, 'transporter', lanes === 4 ? ['upright', 'side'] : ['upright'], [FADED.slate]),
  truckDiagonal('tram', 'tram', ['heavy'], lanes, 'tram', ['upright'], [FADED.cream, FADED.sage], 30),
  // (Not the leaking hydrogen tanker: the old ladder's model, longer than its class's box and gapped on its side.)
  // (On its wheels only: on its side its sloped hull leaves daylight at a bike's height.)
  longDiagonal('apc', 'armoured personnel carrier', ['heavy'], lanes, ['upright', 'side'], (k, box, rng) => {
    inLivery(k, rng, box.L * 2 * 0.9, () => apc(k, [0, 0, 0], box.L * 2 * 0.9, box.W * 2.2, box.H * 0.95, 0));
    return { debris: 0x4e5636, lightPower: 24 };
  }),
  // (On its wheels only: on its side its missile rack overhangs the road with daylight under it.)
  ...(lanes === 2 ? [] : [longDiagonal('launcher', 'missile launcher', ['heavy'], lanes, ['upright'], (k, box, rng) => {
    inLivery(k, rng, box.L * 2 * 0.95, () => launcher(k, [0, 0, 0], box.L * 2 * 0.95, box.W * 2.2, box.H * 0.95, 0));
    return { debris: 0x4e5636, lightPower: 26 };
  })]),
]);

/**
 * A short vehicle (a van, 5 m) lies across two lanes at its full size without a diagonal of the rules: square across or
 * turned off square, its front edge in the front half of its box over both lanes. Returns how tall it stands.
 */
export function layAcross(k: Kit, lying: Lying, turn: number, draw: (k: Kit) => void, body?: number, side?: { show: Show; boxL: number }): number {
  // On its side with a face chosen (question 600): stood by its real outline, met over both lanes in its box (which
  // starts at its middle and reaches boxL toward the bikes).
  if (lying === 'side' && side) {
    const fit = fitSide(draw, side.show, Math.PI / 2 - turn, COLUMN / 2, 2, [0, 0], side.boxL, body);
    if (fit) return layVehicle(k, [fit.x, 0, fit.z], fit.yaw, lying, draw, body, undefined, side.show);
  }
  const b = boundsOf(draw);
  const across = lying === 'side' ? Math.min(b.max.y - Math.min(0, b.min.y), body ?? Infinity) : b.max.x - b.min.x;
  // Its front edge over both lanes (half a unit either side of each centre, and a little more): lowest at the far lane.
  const t = Math.abs(turn);
  const front = across / 2 / Math.cos(t) - (COLUMN / 2 + 0.8) * Math.tan(t);
  return layVehicle(k, [COLUMN / 2, 0, 0.6 - front], Math.PI / 2 - turn, lying, draw, body);
}
