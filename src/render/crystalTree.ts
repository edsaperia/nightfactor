/**
 * Crystal trees (Ed, 2026-12-12, question 617): fractal trees of dichroic glass that grow out of the ground as the bikes
 * come towards them. This file is the shape and the growth plan, plain numbers with no Three.js, so the tests can hold it
 * (test/crystals.test.ts); src/render/crystals.ts draws it.
 *
 * A tree is a branching fractal from its own seed: a trunk forking into thinner branches, again and again, each branch
 * a faceted prism ending in a point, and each tip of the last level ending in a cluster of crystal points. It is built
 * once as one mesh, every vertex carrying when it arrives: the growth is drawn by the vertex shader from one number per
 * tree, `grow`, 0 to 1. A shoot rises (the trunk, as thin as a twig), thickening into a trunk as the tree grows; each
 * level of branches pushes out from its parent once the parent's tip has passed the point where it forks; the crystal
 * tips come last.
 *
 * Each vertex holds:
 * - `position`: where it ends up, fully grown;
 * - `base`: the foot of its branch (where the branch starts, on its parent's axis);
 * - `dir`: the branch's direction (xyz) and the vertex's distance along it, fully grown (w);
 * - `when`: the branch's start and end in `grow` (x, y), how thin it is when it starts, as a share of its full
 *   thickness (z), and how much it glows (w: the crystal tips glow, most at their points);
 * - `bary`: barycentric corners for the bright facet edges (an edge whose corner is lifted by 1 is not drawn: the
 *   diagonals of a prism's sides);
 * - `facet`: a random number per face, so neighbouring facets catch a different colour.
 *
 * Drawn at `grow` g, a branch's progress is s = (g − start) / (end − start), clamped; the vertex sits at
 * base + dir·w·s + (position − base − dir·w)·thickness, the thickness rising from its starting share to 1 between the
 * branch's start and the end of the tree's growth.
 */
import { makeRng, rand, range, type Rng } from '../sim/rng';

export interface TreeOptions {
  seed: number;
  /** levels of branching, 1 (a lone spike) to 7; the crystal tips come after the last */
  levels: number;
  /** metres from the ground to the top of the trunk's line, roughly the height of the tree */
  height: number;
  /** how far a branch leans from its parent, radians (each child a little more or less) */
  spread?: number;
  /** each level's length as a share of its parent's */
  shrink?: number;
  /** each level's thickness as a share of its parent's */
  thin?: number;
  /** how much branches turn up towards the sky, 0 to 1 */
  lift?: number;
  /** the trunk's thickness at its foot as a share of the tree's height */
  girth?: number;
  /** sides of each branch's prism */
  sides?: number;
  /** crystal points at each tip of the last level */
  crystals?: number;
  /** the crystal points' length as a share of the last level's branches */
  crystalSize?: number;
  /** a third child at a fork, 0 to 1 (0: every fork in two) */
  bushy?: number;
  /** how wide the branches grow: above 1 they reach out further sideways, below 1 they keep closer to their parent's line */
  width?: number;
  /** every branch above the trunk this many times as long (the trunk and the tree's height left as they are) */
  reach?: number;
  /** the trunk's length as a share of what the height gives it (roots: a short taproot) */
  stem?: number;
  /** not a tree but a cluster of fat hexagonal crystals standing out of the ground, their feet within this many metres either side (clusterPieces) */
  cluster?: number;
  /** ... and how many lanes that is */
  lanes?: number;
  /**
   * how it joins the ground (Ed, 2026-12-23, question 731: "Set in, dim at the foot. Also roots for trees."): its feet carried on
   * this many metres under the surface, which hides them; and, for a tree, the flare: its trunk widening over its last metres
   * into uneven toes, keeping within `half` metres either side across the road, once the tree is turned by `turn`
   */
  set?: number;
  flare?: Flare;
  /** grown downwards, as roots: the same branching, mirrored under the ground */
  down?: boolean;
}

export const TREE_DEFAULTS: Required<Omit<TreeOptions, 'seed' | 'levels' | 'height' | 'cluster' | 'lanes' | 'set' | 'flare'>> = {
  // Ed's settings on the test page, 2026-12-12
  spread: 0.61,
  shrink: 0.67,
  thin: 0.64,
  lift: 0.57,
  girth: 0.075,
  sides: 6,
  crystals: 1,
  crystalSize: 0.4,
  bushy: 0.31,
  width: 1.9,
  reach: 1.65,
  stem: 1,
  down: false,
};

export interface TreeShape {
  position: Float32Array;
  base: Float32Array;
  dir: Float32Array;
  when: Float32Array;
  bary: Float32Array;
  facet: Float32Array;
  vertices: number;
  /** branches, and crystal points */
  branches: number;
  crystals: number;
  /** the highest point, and the furthest from the trunk across */
  top: number;
  reach: number;
}

type V3 = [number, number, number];
const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const len = (a: V3): number => Math.hypot(a[0], a[1], a[2]);
const norm = (a: V3): V3 => {
  const l = len(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
/** Two unit vectors at right angles to d and to each other. */
function basis(d: V3): [V3, V3] {
  const ref: V3 = Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  const u = norm(cross(d, ref));
  return [u, cross(d, u)];
}
/** d turned away from itself by `tilt` radians, towards the direction `azimuth` round it. */
function lean(d: V3, tilt: number, azimuth: number): V3 {
  const [u, v] = basis(d);
  const side = add([0, 0, 0], u, Math.cos(azimuth));
  const out = add(side, v, Math.sin(azimuth));
  return norm(add(add([0, 0, 0], d, Math.cos(tilt)), out, Math.sin(tilt)));
}

/** One piece to be built: a prism from `foot` along `d`, with a pointed end. */
export interface Piece {
  foot: V3;
  d: V3;
  length: number;
  r0: number;
  r1: number;
  /** the point's length as a share of r1 */
  point: number;
  t0: number;
  t1: number;
  thin0: number;
  glow: number;
  sides: number;
  twist: number;
  /** it carries on the trunk's own line, each from the end of the last (lightning: src/render/lightningShape.ts) */
  main?: boolean;
  /** a trunk's flare: the surface this far along it, how quickly it widens below that, and how far across it may reach */
  flare?: Flare & { at: number; over: number };
}

interface Flare { half: number; turn: number }

/** the sides of a trunk with a flare, two to each of a branch's: its corners the toes, flat between them above the flare; and how far up it is ringed, in lengths of its widening */
const FLARE_SIDES = 12;
const FLARE_RINGS = [0, 0.35, 0.8, 1.4, 2.3, 4];
/** triangles' corners in a piece */
const corners = (p: Piece): number => p.sides * (p.flare ? 6 * (FLARE_RINGS.length + 1) + 3 : 9);

const GOLDEN = Math.PI * (3 - Math.sqrt(5));

/**
 * The ground level's crystals (rules 31; Ed, 2026-12-22: "they're just fat, short, hexagonal crystals with points sticking out
 * of the ground at slight angles", then, having ridden them, "Crystals should be about 3x higher than a bike, and 2-4 lanes
 * wide"): a fat crystal in the middle of each of its lanes (`o.lanes`), one of them the full `height`, and shorter ones between
 * and round them. All of it keeps within `half` metres either side, from the ground to its points, so what is drawn is the
 * lanes it stands in and no others.
 */
function clusterPieces(o: TreeOptions, half: number): Piece[] {
  const rng: Rng = makeRng((o.seed * 2654435761) ^ 0x3c6ef372);
  const pieces: Piece[] = [];
  const lanes = Math.max(1, Math.round(o.lanes ?? 1));
  const lane = (2 * half) / lanes;
  const tallest = Math.floor(rand(rng) * lanes);
  const add = (x: number, z: number, whole: number, r: number, lean: number, back: number, t0: number, t1: number) => {
    // (as wide as it will ever be from the moment it breaks the ground, so the lanes it shuts are plain from far off: Ed,
    // 2026-12-22, "I think the crystals should grow as you approach in the same way that the trees do")
    // (leaning no further than keeps its side in, all the way up)
    const room = Math.max(0, half - r * 1.05);
    const at = Math.max(-room, Math.min(room, x));
    const most = (lean < 0 ? room + at : room - at) / whole;
    const d = norm([Math.sign(lean) * Math.min(Math.abs(lean), Math.max(0, most)), 1, back]);
    const point = range(rng, 1.3, 1.9);
    pieces.push({ foot: [at, -0.05, z], d, length: Math.max(0.4, whole / d[1] - r * point), r0: r * 0.96, r1: r * 0.84, point, t0, t1, thin0: 1, glow: 0.45, sides: 6, twist: rand(rng) * Math.PI });
  };
  for (let i = 0; i < lanes; i++) {
    const mid = -half + (i + 0.5) * lane;
    const full = i === tallest;
    add(mid + range(rng, -0.08, 0.08) * lane, full ? 0 : range(rng, -1.2, 1.2), o.height * (full ? 1 : range(rng, 0.62, 0.9)), lane * range(rng, 0.36, 0.44), range(rng, -0.22, 0.22), range(rng, -0.12, 0.12), full ? 0 : range(rng, 0, 0.12), full ? 1 : range(rng, 0.8, 1));
    // the shorter ones, before it and behind, leaning out from it
    for (let k = 0; k < 2; k++) {
      const side = k ? 1 : -1;
      add(mid + side * range(rng, 0.2, 0.42) * lane, (k === i % 2 ? 1 : -1) * range(rng, 1.1, 2.4), o.height * range(rng, 0.25, 0.5), lane * range(rng, 0.17, 0.27), side * range(rng, 0.1, 0.4), range(rng, -0.35, 0.35), range(rng, 0.12, 0.5), 1);
    }
  }
  return pieces;
}

/** How tall a cluster's tallest crystal, and the last to grow of those that fill its lanes, stand at `grown` (0 to 1) of the way to its full height, metres. */
export function clusterHeights(grown: number, high = 7.5): [number, number] {
  return [high * grown, high * 0.62 * Math.max(0, (grown - 0.12) / 0.88)];
}

/** The pieces of a tree and when each grows, in the tree's own time (normalised to 0..1 at the end). Lightning is drawn from them too, its own way (src/render/lightningShape.ts). */
export function plan(o: TreeOptions): Piece[] {
  const pieces = shape(o);
  if (!o.set) return pieces;
  // (a tree's trunk alone stands on the ground; every crystal of a cluster does)
  for (const p of o.cluster ? pieces : pieces.slice(0, 1)) {
    p.foot = add(p.foot, p.d, -o.set);
    p.length += o.set;
    if (o.flare && !o.cluster) {
      p.flare = { at: -p.foot[1] / p.d[1], over: Math.max(0.8, p.r0 * 0.6), ...o.flare };
      p.sides = FLARE_SIDES;
    }
  }
  return pieces;
}

function shape(o: TreeOptions): Piece[] {
  if (o.cluster) return clusterPieces(o, o.cluster);
  const k = { ...TREE_DEFAULTS, ...o };
  const rng: Rng = makeRng((o.seed * 2654435761) ^ 0x9e3779b9);
  const levels = Math.max(1, Math.min(7, Math.round(o.levels)));
  const pieces: Piece[] = [];
  // Lengths: the trunk and its successors add up to about the height (a geometric series of `shrink`).
  let sum = 0;
  for (let i = 0; i < levels; i++) sum += k.shrink ** i;
  const trunkLen = (o.height * 0.92) / Math.max(1, sum * 0.82);
  const trunkR = o.height * k.girth;
  const twigR = trunkR * k.thin ** levels;
  /** growth rate: metres a unit of time; the tree is normalised afterwards, so only its shape matters */
  const rate = 1;
  const leaves: Piece[] = [];
  const grow = (foot: V3, d: V3, length: number, r: number, level: number, t0: number, az: number, nominal = length, main = true): void => {
    const dur = (length / rate) * (0.75 + 0.5 * rand(rng)) * (1 + level * 0.12);
    const last = level === levels - 1;
    const r1 = r * (last ? 0.55 : 0.78);
    const piece: Piece = {
      foot, d, length, r0: r, r1, point: last ? 2.2 : 1.4, t0, t1: t0 + dur,
      thin0: Math.min(1, Math.max(0.12, (twigR * 1.6) / r)), glow: 0, sides: k.sides, twist: rand(rng) * Math.PI, main,
    };
    pieces.push(piece);
    if (last) {
      leaves.push(piece);
      return;
    }
    const n = rand(rng) < k.bushy ? 3 : 2;
    for (let i = 0; i < n; i++) {
      // The first child carries on near the end (the leader), the others fork off further down.
      const leader = i === 0;
      const at = leader ? 1 : range(rng, 0.5, 0.92);
      const azimuth = az + GOLDEN * (i + 1) + range(rng, -0.4, 0.4) + (leader ? Math.PI : 0);
      const tilt = k.spread * (leader ? range(rng, 0.25, 0.55) : range(rng, 0.8, 1.25));
      let cd = lean(d, tilt, azimuth);
      cd = norm(add(cd, [0, 1, 0], k.lift * 0.6));
      cd = norm([cd[0] * k.width, cd[1], cd[2] * k.width]);
      // Never down into the ground (roots: never up out of it).
      const floor = k.down ? 0.06 : -0.1;
      if (cd[1] < floor) cd = norm([cd[0], floor, cd[2]]);
      const cn = nominal * k.shrink * range(rng, leader ? 0.9 : 0.75, leader ? 1.08 : 1);
      const cl = cn * k.reach;
      const cr = r * k.thin * (leader ? 1.05 : 0.9) * (at < 1 ? 0.95 : 1);
      const childFoot = add(foot, d, length * at);
      // A child starts once its parent's tip has passed its fork.
      grow(childFoot, cd, cl, Math.min(cr, piece.r0 * 0.95), level + 1, t0 + dur * at + 0.02 * length, azimuth, cn, main && leader);
    }
  };
  const trunkDir = lean([0, 1, 0], range(rng, 0, 0.12), rand(rng) * Math.PI * 2);
  grow([0, -0.4, 0], trunkDir, trunkLen * k.stem + 0.4, trunkR, 0, 0, rand(rng) * Math.PI * 2, trunkLen);
  // The crystal points at every tip of the last level, last of all.
  const branchEnd = Math.max(...pieces.map((p) => p.t1));
  const tipStart = branchEnd * 0.82;
  for (const leaf of leaves) {
    const tip = add(leaf.foot, leaf.d, leaf.length);
    for (let i = 0; i < k.crystals; i++) {
      const cd = i === 0 ? lean(leaf.d, range(rng, 0, 0.2), rand(rng) * 6.3) : lean(leaf.d, range(rng, 0.35, 0.9), leaf.twist + (i * Math.PI * 2) / k.crystals + range(rng, -0.4, 0.4));
      const cl = leaf.length * k.crystalSize * range(rng, 0.45, i === 0 ? 1 : 0.8);
      const cr = Math.max(leaf.r1 * 0.9, cl * 0.09);
      const t0 = Math.max(tipStart, leaf.t1) + range(rng, 0, 0.06) * branchEnd;
      pieces.push({ foot: tip, d: cd, length: cl, r0: cr * 0.8, r1: cr, point: 2.8, t0, t1: t0 + branchEnd * range(rng, 0.1, 0.16), thin0: 1, glow: 1, sides: 6, twist: rand(rng) * Math.PI });
    }
  }
  const end = Math.max(...pieces.map((p) => p.t1));
  for (const p of pieces) {
    p.t0 /= end;
    p.t1 /= end;
  }
  return pieces;
}

/** Build a tree's shape. */
export function buildTree(o: TreeOptions): TreeShape {
  return emit(o, plan(o));
}

/** Keep the original transparent draw order. A distant shoot uses the very same growth plan,
 * with triangular prisms only until it is a fifth grown. In each later band trim the suffix
 * of unborn branches and tips (their triangles would all collapse to points in the shader).
 * Both ranges live in the same buffers, so getting closer never triggers another upload. */
export interface GroveShape extends TreeShape {
  farStart: number;
  counts: number[];
}

export function buildGroveShape(o: TreeOptions): GroveShape {
  const pieces = plan(o);
  const counts = Array<number>(10).fill(0);
  let farStart = 0;
  for (const p of pieces) {
    farStart += corners(p);
    for (let i = Math.floor(p.t0 * counts.length); i < counts.length; i++) counts[i] = farStart;
  }
  const shoots = pieces.filter(p => p.t0 <= 0.2).map(p => ({ ...p, sides: 3, flare: undefined }));
  return { ...emit(o, pieces.concat(shoots)), farStart, counts };
}

function emit(o: TreeOptions, pieces: Piece[]): TreeShape {
  // Each piece: sides quads (two triangles each) and sides triangles to its point.
  let verts = 0;
  for (const p of pieces) verts += corners(p);
  const position = new Float32Array(verts * 3);
  const base = new Float32Array(verts * 3);
  const dir = new Float32Array(verts * 4);
  const when = new Float32Array(verts * 4);
  const bary = new Float32Array(verts * 3);
  const facet = new Float32Array(verts);
  const rng = makeRng(o.seed ^ 0x51ed270b);
  let n = 0;
  let top = 0;
  let reach = 0;
  const put = (p: Piece, at: V3, w: number, glow: number, b: V3, f: number): void => {
    position.set(at, n * 3);
    base.set(p.foot, n * 3);
    dir.set([p.d[0], p.d[1], p.d[2], w], n * 4);
    when.set([p.t0, p.t1, p.thin0, glow], n * 4);
    bary.set(b, n * 3);
    facet[n] = f;
    top = Math.max(top, at[1]);
    reach = Math.max(reach, Math.hypot(at[0], at[2]));
    n++;
  };
  let crystals = 0;
  for (const p of pieces) {
    if (p.glow) crystals++;
    const [u, v] = basis(p.d);
    const ring = (r: number, w: number): V3[] =>
      Array.from({ length: p.sides }, (_, i) => {
        const a = p.twist + (i / p.sides) * Math.PI * 2;
        return add(add(add(p.foot, p.d, w), u, Math.cos(a) * r), v, Math.sin(a) * r);
      });
    // The flare: rings down to the surface, each wider and its toes further out, and straight on down under it.
    if (p.flare) {
      const f = p.flare, cos = Math.cos(f.turn), sin = Math.sin(f.turn), along = [0, ...FLARE_RINGS.map((x) => Math.min(p.length * 0.9, f.at + x * f.over)), p.length];
      const toe = Array.from({ length: p.sides }, (_, i) => (i % 2 ? 0.3 : 0.85 + 0.75 * (((Math.imul(o.seed + i * 7, 2654435761) >>> 0) % 1000) / 1000)));
      const rings = along.map((w, k) => {
        const above = Math.max(0, w - f.at), r = p.r0 + (p.r1 - p.r0) * (above / Math.max(1e-6, p.length - f.at)), wide = Math.exp(-above / f.over) * (k <= FLARE_RINGS.length ? 1 : 0);
        return ring(1, w).map((q, i): V3 => {
          const c = add(p.foot, p.d, w), out: V3 = [q[0] - c[0], q[1] - c[1], q[2] - c[2]];
          const flat = i % 2 ? Math.cos(Math.PI / (p.sides / 2)) : 1;
          const plain = add(c, out, r * flat), at = add(c, out, r * (flat + toe[i] * wide));
          // (how far across the road it is, the tree turned: no toe reaches out of the lanes the tree shuts)
          const across = at[0] * cos + at[2] * sin, most = Math.max(f.half, Math.abs(plain[0] * cos + plain[2] * sin)), back = Math.max(-most, Math.min(most, across)) - across;
          // (its rings level at the ground, however the trunk leans, so no toe lifts off it)
          return [at[0] + back * cos, c[1] + (at[1] - c[1]) * (1 - wide), at[2] + back * sin];
        });
      });
      // (each pair of its sides in the colours of the one it was without a flare, so every tree keeps its own)
      const tints = Array.from({ length: p.sides / 2 }, () => [rand(rng), rand(rng)] as const);
      for (let i = 0; i < p.sides; i++) {
        const j = (i + 1) % p.sides, [fs, fp] = tints[i >> 1];
        // (only the edges that run up its corners are drawn: not those between, nor those round it)
        const hi = i % 2, hj = j % 2;
        for (let k = 0; k < rings.length - 1; k++) {
          const [A, B] = [rings[k], rings[k + 1]], [a, b] = [along[k], along[k + 1]];
          put(p, A[i], a, 0, [1 + hj, 2, 3], fs); put(p, A[j], a, 0, [hj, 2, 3], fs); put(p, B[j], b, 0, [hj, 3, 2], fs);
          put(p, A[i], a, 0, [hi, 2, 3], fs); put(p, B[j], b, 0, [1 + hi, 3, 2], fs); put(p, B[i], b, 0, [hi, 3, 2], fs);
        }
        const top2 = rings[rings.length - 1], tipW = p.length + p.r1 * p.point;
        put(p, top2[i], p.length, 0, [1 + hj, hi, 0], fp); put(p, top2[j], p.length, 0, [hj, 1 + hi, 0], fp); put(p, add(p.foot, p.d, tipW), tipW, 0, [hj, hi, 1], fp);
      }
      continue;
    }
    const lo = ring(p.r0, 0);
    const hi = ring(p.r1, p.length);
    const apexW = p.length + p.r1 * p.point;
    const apex = add(p.foot, p.d, apexW);
    // A crystal glows most at its point; a branch hardly at all.
    const g0 = p.glow * 0.25;
    const g1 = p.glow * 0.6;
    const g2 = p.glow;
    for (let i = 0; i < p.sides; i++) {
      const j = (i + 1) % p.sides;
      const fs = rand(rng);
      // The side's two triangles: lo[i], lo[j], hi[j] and lo[i], hi[j], hi[i]; the diagonal lo[i]–hi[j] is hidden
      // (the corner opposite it lifted by 1).
      put(p, lo[i], 0, g0, [1, 1, 0], fs);
      put(p, lo[j], 0, g0, [0, 2, 0], fs);
      put(p, hi[j], p.length, g1, [0, 1, 1], fs);
      put(p, lo[i], 0, g0, [1, 0, 1], fs);
      put(p, hi[j], p.length, g1, [0, 1, 1], fs);
      put(p, hi[i], p.length, g1, [0, 0, 2], fs);
      const fp = rand(rng);
      put(p, hi[i], p.length, g1, [1, 0, 0], fp);
      put(p, hi[j], p.length, g1, [0, 1, 0], fp);
      put(p, apex, apexW, g2, [0, 0, 1], fp);
    }
  }
  if (o.down) {
    // Roots: the same tree mirrored under the ground (its trunk the taproot, its top the deepest point).
    for (let i = 0; i < n; i++) {
      position[i * 3 + 1] *= -1;
      base[i * 3 + 1] *= -1;
      dir[i * 4 + 1] *= -1;
    }
  }
  return { position, base, dir, when, bary, facet, vertices: n, branches: pieces.length - crystals, crystals, top, reach };
}

/** Where a vertex is at `grow` g: the vertex shader's sum, for the tests. */
export function grownAt(s: TreeShape, i: number, g: number): V3 {
  const t0 = s.when[i * 4];
  const t1 = s.when[i * 4 + 1];
  const thin0 = s.when[i * 4 + 2];
  const k = Math.min(1, Math.max(0, (g - t0) / Math.max(1e-4, t1 - t0)));
  const th = thin0 + (1 - thin0) * Math.min(1, Math.max(0, (g - t0) / Math.max(1e-4, 1 - t0)));
  const born = k <= 0 ? 0 : k >= 0.08 ? 1 : (k / 0.08) ** 2 * (3 - (2 * k) / 0.08);
  const b: V3 = [s.base[i * 3], s.base[i * 3 + 1], s.base[i * 3 + 2]];
  const d: V3 = [s.dir[i * 4], s.dir[i * 4 + 1], s.dir[i * 4 + 2]];
  const w = s.dir[i * 4 + 3];
  const p: V3 = [s.position[i * 3], s.position[i * 3 + 1], s.position[i * 3 + 2]];
  const radial: V3 = [p[0] - b[0] - d[0] * w, p[1] - b[1] - d[1] * w, p[2] - b[2] - d[2] * w];
  return add(add(b, d, w * k), radial, th * born);
}

// --- Planting: how big a tree is, from how long the bikes take to reach it --------------------------------------------

export interface PlantKnobs {
  /** metres ahead a tree is planted (it starts to grow there) */
  plantAt: number;
  /** metres ahead it is fully grown */
  grownAt: number;
  /** seconds from planting to the bikes reaching it at which a tree has every level (and the tallest) */
  fullTime: number;
  /** seconds at which it has the fewest (and is smallest) */
  leastTime: number;
  /** below this many seconds, fewer and fewer trees are planted, none at all at `leastTime` */
  fadeTime: number;
  maxLevels: number;
  minLevels: number;
  maxHeight: number;
  minHeight: number;
}

export const PLANT_DEFAULTS: PlantKnobs = {
  // Ed's settings on the test page, 2026-12-12 (the heights before each tree's own size, TREE_RANGES.size)
  plantAt: 900,
  grownAt: 145,
  fullTime: 9,
  leastTime: 3.6,
  fadeTime: 4.2,
  maxLevels: 6,
  minLevels: 4,
  maxHeight: 127,
  minHeight: 31,
};

export interface Plant {
  /** 0 to 1: the share of the usual trees planted at this speed (fewer towards the starfield, none in it) */
  chance: number;
  levels: number;
  height: number;
  /** seconds from planting to fully grown */
  growSeconds: number;
  /** 0 (slowest) to 1 (fastest, no trees) */
  haste: number;
}

/** At `speed` metres a second, the trees planted now: how many, how deep, how tall, how long they grow. */
export function plantFor(speed: number, k: PlantKnobs = PLANT_DEFAULTS): Plant {
  const reach = k.plantAt / Math.max(1, speed);
  const haste = Math.min(1, Math.max(0, (k.fullTime - reach) / Math.max(1e-3, k.fullTime - k.leastTime)));
  const fade = Math.min(1, Math.max(0, (reach - k.leastTime) / Math.max(1e-3, k.fadeTime - k.leastTime)));
  const chance = fade * fade * (3 - 2 * fade);
  return {
    chance,
    levels: Math.round(k.maxLevels + (k.minLevels - k.maxLevels) * haste),
    height: k.maxHeight + (k.minHeight - k.maxHeight) * haste,
    growSeconds: (k.plantAt - k.grownAt) / Math.max(1, speed),
    haste,
  };
}

// --- Each tree its own: the ranges it picks from ----------------------------------------------------------------------

/** The knobs a tree picks its own value of, each between a least and a most (Ed, 2026-12-12: "max and min controls on
 * each slider instead of one value"). */
export interface TreeRanges {
  /** multiplies the planted height */
  size: [number, number];
  spread: [number, number];
  reach: [number, number];
  shrink: [number, number];
  thin: [number, number];
  girth: [number, number];
  width: [number, number];
  lift: [number, number];
  bushy: [number, number];
  crystals: [number, number];
  crystalSize: [number, number];
  rootLevels: [number, number];
  /** the roots' depth as a share of the tree's height */
  rootDepth: [number, number];
  rootWidth: [number, number];
  rootSpread: [number, number];
  /** the glass's film, in colour cycles: each tree its own colours */
  film: [number, number];
}

/** Ed's ranges on the test page, 2026-12-12 ("Okay done!"); the size then scaled by 0.6 in hyperspace itself (his trial there). */
export const TREE_RANGES: TreeRanges = {
  size: [1.65, 1.8],
  spread: [0.61, 0.86],
  reach: [1.65, 1.9],
  shrink: [0.67, 0.81],
  thin: [0.64, 0.71],
  girth: [0.075, 0.105],
  width: [1.9, 2.75],
  lift: [0.57, 0.84],
  bushy: [0.31, 0.51],
  crystals: [1, 1],
  crystalSize: [0.4, 0.4],
  rootLevels: [3, 3],
  rootDepth: [0.55, 0.55],
  rootWidth: [1.1, 1.1],
  rootSpread: [1.26, 1.26],
  film: [3.2, 3.2],
};

export interface PickedTree {
  tree: TreeOptions;
  /** null: no roots */
  roots: { levels: number; depth: number; width: number; spread: number } | null;
  film: number;
}

/** A tree's own values from the ranges, from its seed: the same seed, the same tree. */
export function pickTree(seed: number, levels: number, height: number, ranges: TreeRanges = TREE_RANGES, roots = true): PickedTree {
  const r = makeRng(seed ^ 0x6a09e667);
  const p = (k: keyof TreeRanges): number => {
    const [lo, hi] = ranges[k];
    return lo + (Math.max(lo, hi) - lo) * rand(r);
  };
  const h = height * p('size');
  const tree: TreeOptions = {
    seed, levels, height: h, spread: p('spread'), shrink: p('shrink'), thin: p('thin'), lift: p('lift'), bushy: p('bushy'),
    crystals: Math.round(p('crystals')), crystalSize: p('crystalSize'), girth: p('girth'), width: p('width'), reach: p('reach'),
  };
  const rootPick = { levels: Math.round(p('rootLevels')), depth: h * p('rootDepth'), width: p('rootWidth'), spread: p('rootSpread') };
  return { tree, roots: roots ? rootPick : null, film: p('film') };
}
