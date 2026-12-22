/**
 * The rock of hyperspace's ground level, as one solid (Ed, 2026-12-22: "I worry that we're not actually modelling caves just
 * trying to draw them"). `CaveRock.solid(x, y, z)` says whether a point in the world is rock, and nothing in it knows of a
 * camera, a clock, the bikes' lanes or the frame. Everything drawn (caveMesh.ts, caves.ts) comes from it.
 *
 * The solid is all that lies under the ground surface, y = 0, less a hollow round every road below it. An opening is
 * wherever a hollow comes up through the surface, so ravines, arches and caverns are one thing with a roof of different heights.
 *
 * **In: roads** (CaveRoad): pieces of curve in space, frozen once laid. A piece shapes the rock only within CAVE_REACH of
 * itself, so one laid beyond sight or one forgotten behind the camera changes nothing between (Ed, the same day: "We can throw
 * away what's behind the camera. We don't need continuity; we just don't want things to change while we can see them").
 *
 * A density, not two heights over the plan: a ravine's wall is near upright and may lean over, a tunnel passes under rock that
 * another road runs through, and a tunnel's mouth has a lip. Heights over the plan would stretch at the first and cannot hold the others.
 *
 * Pure: no Three.js, no DOM (it runs in caves.worker.ts).
 */

/** how far up a bow of 1 is x metres from a road's middle: bend.ts's bowRise, which this must match (kept apart from it, as that file needs Three.js) */
export const caveBow = (x: number): number => (26 * Math.tanh(x / 26)) ** 2;

/** metres between a road's stations */
export const STATION = 4;
/** no road shapes the rock further from its centre line than this, metres across */
export const CAVE_REACH = 180;
/** the field's value where no road is near: rock, this deep in */
const DEEP = 40;

/**
 * A piece of road in the world: y up, 0 the ground surface; a heading of 0 looks along -z, and it turns towards +x. Measured
 * at stations STATION apart, never changed once given. `left` and `right` are its edges from the centre line, metres (left below 0).
 */
export interface CaveRoad {
  id: number;
  /** its distance along at its first station, as the rules measure it: what kind of cave it is goes by this, so two branches agree */
  d: number;
  x: Float64Array;
  y: Float64Array;
  z: Float64Array;
  heading: Float64Array;
  /** how far it is bowed up at its edges (bowRise) */
  bow: Float64Array;
  /** how far it leans, radians, right side up above 0 */
  bank: Float64Array;
  left: Float64Array;
  right: Float64Array;
  /** at a divide or a merge: the edges, from this piece's own line, of the whole road it comes from or goes into */
  from?: { left: number; right: number };
  into?: { left: number; right: number };
  /** it leads from one level to another: up or down an open cut, or through a tunnel */
  way?: 'ravine' | 'tunnel';
}

/** What kind of cave: a row each in CAVES.kinds. Heights are shares of the level's depth, so a deeper level is a taller cave. */
export interface CaveShape {
  /** metres of floor beside the road, on either side */
  side: number;
  /** the roof's height over the road at a rock arch, and between arches: over 1 it is open to the sky */
  roof: number;
  open: number;
  /** how far the walls close in at an arch, a share of the width */
  pinch: number;
  /** how far the walls lean out by the top (below 0: over the road), a share of the width */
  lean: number;
  /** 0 smooth to 1 rough */
  rough: number;
}
export type CaveKind = 'ravine' | 'arches' | 'cavern';
export const CAVE_KINDS: readonly CaveKind[] = ['ravine', 'arches', 'cavern'];

export interface CaveSettings {
  /** how far the ground level's roads are below the surface: a kind's heights go by it */
  depth: number;
  /** metres from one rock arch to the next */
  every: number;
  /** metres of road one kind lasts, about, and over how many it changes to the next */
  lasts: number;
  change: number;
  kinds: Record<CaveKind | 'cut' | 'tunnel', CaveShape>;
  /** the kinds along the road, for a test page: from each distance on (none: any kind anywhere, by the seed) */
  plan?: { d: number; kind: CaveKind }[];
}

/** The one table of the caves. */
export const CAVES: CaveSettings = {
  depth: 140,
  every: 320,
  lasts: 900,
  change: 160,
  kinds: {
    ravine: { side: 18, roof: 2.4, open: 2.4, pinch: 0.1, lean: 0.12, rough: 0.8 },
    arches: { side: 58, roof: 0.72, open: 1.7, pinch: 0.3, lean: 0, rough: 0.6 },
    cavern: { side: 70, roof: 0.42, open: 0.52, pinch: 0.12, lean: 0, rough: 0.75 },
    // a road between levels: an open cut, and a tunnel
    cut: { side: 17, roof: 2.4, open: 2.4, pinch: 0.05, lean: 0.12, rough: 0.6 },
    tunnel: { side: 15, roof: 0.21, open: 0.21, pinch: 0, lean: 0, rough: 0.4 },
  },
};

/**
 * Always clear of rock, whatever the settings: `side` metres past the road's edges, `up` metres above it. (A scoring arch over
 * seven lanes, raised two thirds, reaches 15 m up; crystals beside the road, four lanes wide at most and 7.5 m high, stand within `side`.)
 */
export const CAVE_CLEAR = { side: 13, up: 20 };
/** the floor lies this far under the road at its edges (nothing to see, but the road is drawn over it), and this much more under its middle */
export const FLOOR_UNDER = 0.08;
const FLOOR_SINK = 0.3;
/** a road's hollow is the whole road's at a divide, its own this many metres past it */
const PART = 130;
/** the wall between two branches stands this near their edges at first, and as far as its kind's from the second distance to the third */
const INNER = 14.5;
const WIDEN: readonly [number, number] = [400, 760];
/** no line runs along the rock lower than this over the road: the floor has none */
const LINES_FROM = 7;
/** how rounded two hollows run together, metres */
const JOIN = 4;
const CORNER = 9;

export const smooth = (a: number, b: number, v: number): number => {
  const k = Math.max(0, Math.min(1, (v - a) / (b - a)));
  return k * k * (3 - 2 * k);
};
const mix = (a: number, b: number, k: number): number => a + (b - a) * k;
/** the smaller of two, rounded where they are within k of each other; the larger is -smin(-a, -b) */
const smin = (a: number, b: number, k: number): number => {
  if (k < 1e-6) return Math.min(a, b);
  const h = Math.max(0, k - Math.abs(a - b)) / k;
  return Math.min(a, b) - (h * h * k) / 4;
};
/** 0 to 1 from two whole numbers */
export function caveHash(seed: number, n: number): number {
  let h = Math.imul((seed | 0) ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(n | 0, 0xc2b2ae35);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 2 ** 32;
}

/** The kinds a place `d` along lies between, and how far over. By the seed: each length of `lasts` metres has its own, never the last one's again. */
export function kindAt(c: CaveSettings, seed: number, d: number): [CaveKind, CaveKind, number] {
  if (c.plan?.length) {
    let i = 0;
    while (i + 1 < c.plan.length && c.plan[i + 1].d <= d) i++;
    const now = c.plan[i];
    return i ? [c.plan[i - 1].kind, now.kind, smooth(now.d, now.d + c.change, d)] : [now.kind, now.kind, 1];
  }
  const i = Math.floor(d / c.lasts);
  // (each steps one or two on from the last; counted from the start of its hundred, so nothing is carried from further back)
  const kind = (n: number): CaveKind => {
    const n0 = Math.floor(n / 100) * 100;
    let k = Math.floor(caveHash(seed, n0) * 3);
    for (let j = n0 + 1; j <= n; j++) k = (k + 1 + Math.floor(caveHash(seed, j) * 2)) % 3;
    return CAVE_KINDS[k];
  };
  return [kind(i - 1), kind(i), smooth(i * c.lasts, i * c.lasts + c.change, d)];
}
/** Where the rock arch nearest d is, from d (metres on): one every `every` metres, each a little off its place. */
export function archFrom(c: CaveSettings, seed: number, d: number): number {
  const i = Math.round(d / c.every);
  let best = Infinity;
  for (let j = i - 1; j <= i + 1; j++) {
    const at = (j + 0.3 * (caveHash(seed + 77, j) - 0.5)) * c.every - d;
    if (Math.abs(at) < Math.abs(best)) best = at;
  }
  return best;
}

/** What a road's hollow is at one place along it (a column, all the way up). */
interface Section {
  road: number;
  s: number;
  u: number;
  /** the road's height at its centre line, and its surface under this column; half its width; from its middle */
  y0: number;
  surface: number;
  half: number;
  off: number;
  slope: number;
  /** the hollow's middle and half-width, its roof, and the rest of its shape */
  mid: number;
  wide: number;
  high: number;
  lean: number;
  rough: number;
  crest: number;
  crestAt: number;
  /** how much of a hollow it is where hollows run together: half at a divide or a merge, where two are one */
  share: number;
  /** its field at the point last asked about */
  h: number;
}
export type Column = Section[];

/** per station: the hollow's left and right edge, roof, lean, rough, crest, which side of the arch */
const SHAPE = 7;

export class CaveRock {
  roads: CaveRoad[] = [];
  private shapes = new Map<number, Float64Array>();
  private readonly pool: Section[] = [];
  private readonly noise: number[];

  constructor(readonly settings: CaveSettings, readonly seed: number, roads: readonly CaveRoad[] = []) {
    this.noise = Array.from({ length: 9 }, (_, i) => caveHash(seed + 5, i) * Math.PI * 2);
    for (const r of roads) this.lay(r);
  }

  /** Lay a road: before any rock within CAVE_REACH of it is wanted. */
  lay(r: CaveRoad): void {
    this.roads.push(r);
    // (the order hollows run together in is the roads' own, not the order they came in)
    this.roads.sort((a, b) => a.id - b.id);
    this.shapes.set(r.id, this.shape(r));
  }
  forget(id: number): void {
    this.roads = this.roads.filter((r) => r.id !== id);
    this.shapes.delete(id);
  }

  /** The hollow's shape along a road, a function of that piece alone. */
  private shape(r: CaveRoad): Float64Array {
    const n = r.x.length;
    const out = new Float64Array(n * SHAPE);
    const c = this.settings;
    const L = (n - 1) * STATION;
    for (let i = 0; i < n; i++) {
      const s = i * STATION, d = r.d + s;
      const [a, b, k] = kindAt(c, this.seed, d);
      const A = c.kinds[a], B = c.kinds[b];
      const way = r.way ? c.kinds[r.way === 'ravine' ? 'cut' : 'tunnel'] : A;
      // (a road between levels goes over to its own shape once it has left a cave, and back before it meets one)
      const w = r.way ? (r.y[0] < -20 ? smooth(10, 140, s) : 1) * (r.y[n - 1] < -20 ? 1 - smooth(L - 140, L - 10, s) : 1) : 0;
      const get = (key: keyof CaveShape) => mix(mix(A[key], B[key], k), way[key], w);
      const at = archFrom(c, this.seed, d);
      // 1 at the arch, 0 halfway to the next
      const crest = Math.pow(0.5 + 0.5 * Math.cos(Math.max(-1, Math.min(1, (2 * at) / c.every)) * Math.PI), 3);
      const pinch = 1 - get('pinch') * crest;
      // the walls wander, each on its own
      const side = (q: number) => get('side') * pinch * (1 + 0.22 * get('rough') * (Math.sin(d / 47 + this.noise[q]) + 0.6 * Math.sin(d / 23.5 + this.noise[q + 1])));
      // (the wall between two branches wanders too, a little)
      const inner = INNER + 2 * get('rough') * (1 + Math.sin(d / 29 + this.noise[1]));
      let eL = r.left[i] - side(0), eR = r.right[i] + side(2);
      // At a divide each branch's hollow is the whole road's, so one road's end is two roads' start; past it the side
      // facing the other branch comes in to its own edge, near at first, so rock soon stands between them. A merge, backwards.
      for (const [e, near] of [[r.from, s], [r.into, L - s]] as const) {
        if (!e) continue;
        // (all of it gone by the piece's other end, which is another road's)
        const go = smooth(0, PART, near), wide = (1 - smooth(WIDEN[0], WIDEN[1], near)) * smooth(0, PART, L - near);
        eR += (e.right - r.right[i]) * (1 - go) + (e.right > r.right[i] + 0.01 ? (inner - side(2)) * go * wide : 0);
        eL += (e.left - r.left[i]) * (1 - go) + (e.left < r.left[i] - 0.01 ? (side(0) - inner) * go * wide : 0);
      }
      eL = Math.min(eL, r.left[i] - INNER);
      eR = Math.max(eR, r.right[i] + INNER);
      const o = i * SHAPE;
      out[o] = Math.max(-CAVE_REACH + 50, eL);
      out[o + 1] = Math.min(CAVE_REACH - 50, eR);
      out[o + 2] = c.depth * mix(get('open'), get('roof'), crest);
      out[o + 3] = get('lean');
      out[o + 4] = get('rough');
      out[o + 5] = crest * Math.min(1, (get('open') - get('roof')) * 2.2);
      out[o + 6] = at;
    }
    return out;
  }

  /** Where (x, z) is along and beside road r: how far along from its start, and across; null past its ends or out of its reach. */
  static place(r: CaveRoad, x: number, z: number): { s: number; u: number } | null {
    const n = r.x.length;
    // how far past station i's cross-section the point is: falls along the road, as it never turns back on itself
    const past = (i: number) => (x - r.x[i]) * Math.sin(r.heading[i]) - (z - r.z[i]) * Math.cos(r.heading[i]);
    let lo = 0, hi = n - 1;
    let a = past(0), b = past(hi);
    if (a < 0 || b > 0) return null;
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1, g = past(m);
      if (g >= 0) { lo = m; a = g; } else { hi = m; b = g; }
    }
    const t = a - b > 1e-9 ? a / (a - b) : 0;
    const h = mix(r.heading[lo], r.heading[hi], t);
    const u = (x - mix(r.x[lo], r.x[hi], t)) * Math.cos(h) + (z - mix(r.z[lo], r.z[hi], t)) * Math.sin(h);
    return Math.abs(u) > CAVE_REACH ? null : { s: (lo + t) * STATION, u };
  }

  /** The roads' hollows over one place on the plan. The answer is good until the next call. */
  column(x: number, z: number, out: Column = []): Column {
    out.length = 0;
    for (const r of this.roads) {
      const p = CaveRock.place(r, x, z);
      if (!p) continue;
      const f = p.s / STATION, i = Math.min(r.x.length - 2, Math.floor(f)), t = f - i;
      const sh = this.shapes.get(r.id)!;
      const at = (k: number) => mix(sh[i * SHAPE + k], sh[(i + 1) * SHAPE + k], t);
      const of = (a: Float64Array) => mix(a[i], a[i + 1], t);
      const left = of(r.left), right = of(r.right), middle = (left + right) / 2, off = p.u - middle;
      const bow = of(r.bow), y0 = of(r.y), lean = 26 * Math.tanh(off / 26) * of(r.bank);
      const L = (r.x.length - 1) * STATION;
      const q = this.pool[out.length + 1] ?? (this.pool[out.length + 1] = {} as Section);
      q.road = r.id;
      q.s = p.s;
      q.u = p.u;
      q.y0 = y0;
      q.half = (right - left) / 2;
      q.off = off;
      q.surface = y0 + lean + bow * caveBow(off);
      q.slope = (caveBow(off + 0.5) - caveBow(off - 0.5)) * bow;
      const eL = at(0), eR = at(1);
      q.mid = (eL + eR) / 2;
      q.wide = (eR - eL) / 2;
      q.high = at(2);
      q.lean = at(3);
      q.rough = at(4);
      q.crest = at(5);
      q.crestAt = Math.abs(sh[i * SHAPE + 6] - sh[(i + 1) * SHAPE + 6]) > 2 * STATION ? 1e3 : at(6);
      q.share = (r.from ? 0.5 + 0.5 * smooth(0, 90, p.s) : 1) * (r.into ? 0.5 + 0.5 * smooth(0, 90, L - p.s) : 1);
      out.push(q);
    }
    return out;
  }

  /** How far into the rock (x, y, z) is, about, from one road's hollow: below 0 in the hollow. */
  private hollow(q: Section, x: number, y: number, z: number): number {
    const v = Math.max(0, y - q.y0);
    // the floor: the road's own curve, running on
    const o = Math.abs(q.off), out = o - q.half;
    const w = q.half > 0 ? Math.max(0, 1 - (q.off / q.half) ** 2) : 0;
    const bump = out > 3 ? q.rough * smooth(3, 22, out) * 1.6 * (Math.sin(x / 9.1 + z / 13.7 + this.noise[7]) + Math.sin(z / 8.3 - x / 17 + this.noise[8])) * 0.5 : 0;
    // (rising gently away from the road, so that the floor beside another road is that road's own)
    const rise = 0.12 * (out > 6 ? out - 6 - 5 * Math.tanh((out - 6) / 5) : 0);
    const floor = (q.surface + bump + rise - FLOOR_UNDER - FLOOR_SINK * w * w - y) / Math.sqrt(1 + q.slope * q.slope);
    // the walls and the roof
    const across = Math.abs(q.u - q.mid), wide = q.wide * (1 + (q.lean * Math.min(v, 200)) / this.settings.depth);
    const a = across / wide, b = v / q.high;
    const f = Math.pow(Math.pow(a, 2.6) + Math.pow(b, 2.6), 1 / 2.6);
    let wall: number;
    if (f < 0.05) wall = -Math.min(q.wide, q.high);
    else {
      const gx = Math.pow(a / f, 1.6) / wide, gy = Math.pow(b / f, 1.6) / q.high;
      wall = (f - 1) / Math.sqrt(gx * gx + gy * gy);
    }
    if (wall > -22 && wall < 60) {
      const N = this.noise;
      wall += q.rough * Math.min(7, 0.16 * Math.min(q.wide, q.high)) *
        (0.8 * Math.sin(z / 27 + 1.3 * Math.sin(y / 31 + N[4]) + x / 41 + N[5]) + 0.6 * Math.sin(y / 17 + x / 19 - z / 23 + N[6]) + 0.35 * Math.sin(y / 9.5 - z / 11 + x / 12 + N[3]));
    }
    // (the clear way, cut whatever the rest says)
    const way = Math.max(out - CAVE_CLEAR.side, y - q.surface - CAVE_CLEAR.up, floor);
    return Math.min(-smin(-floor, -wall, CORNER), way);
  }

  /** How far into the rock a place is, going by the hollows alone (above the surface too): 0 on a wall, below 0 in a hollow. */
  field(c: Column, x: number, y: number, z: number): number {
    // The hollows together: a smooth minimum that is the same in any order, and in which two halves of one hollow are it.
    // Not rounded near a road, whose edge the floor meets.
    let least = DEEP, k = JOIN, n = 0;
    for (let i = 0; i < c.length; i++) {
      const h = (c[i].h = this.hollow(c[i], x, y, z));
      if (h >= DEEP) continue;
      n++;
      least = Math.min(least, h);
      k = Math.min(k, JOIN * mix(1, smooth(2, 16, y - c[i].y0), smooth(DEEP, DEEP / 2, h)));
    }
    if (!n) return DEEP;
    k = Math.max(k, 0.01);
    let sum = 0;
    for (let i = 0; i < c.length; i++) if (c[i].h < DEEP) sum += c[i].share * Math.exp((least - c[i].h) / k);
    return Math.min(DEEP, least - k * Math.log(sum));
  }

  /** Whether a point is rock. */
  solid(x: number, y: number, z: number): boolean {
    return y < 0 && this.field(this.column(x, z), x, y, z) > 0;
  }

  /** The rock's floor under a road at (x, z), looked for down from `from`: where crystals stand. NaN where there is none. */
  floorAt(x: number, z: number, from: number): number {
    const c = this.column(x, z);
    if (this.field(c, x, from, z) > 0) return NaN;
    let hi = from, lo = from;
    while (lo > from - 60 && this.field(c, x, lo, z) <= 0) { hi = lo; lo -= 0.5; }
    for (let i = 0; i < 20; i++) {
      const m = (lo + hi) / 2;
      if (this.field(c, x, m, z) > 0) lo = m;
      else hi = m;
    }
    return hi;
  }

  /**
   * What the drawing's lines go by, at a point on the rock's face (out: 4 numbers).
   * 0: how far round the hollow from the floor it is, 0 on the road's level to 1 straight above it: its contours run along
   *    the walls, and part and join as the hollows do. 1, 2: the metres along to the nearest rock arch, and how much of an arch
   *    it is. 3: how open the roof is here.
   */
  lines(x: number, y: number, z: number, out: Float64Array): void {
    const c = this.column(x, z);
    let sum = 0;
    out.fill(0);
    let at = 0;
    let least = DEEP;
    for (let i = 0; i < c.length; i++) least = Math.min(least, this.hollow(c[i], x, y, z));
    for (let i = 0; i < c.length; i++) {
      const q = c[i];
      const w = Math.exp(-Math.min(30, (this.hollow(q, x, y, z) - least) / 4)) + 1e-12;
      const v = Math.max(0, y - q.y0);
      sum += w;
      out[0] += w * (Math.atan2(Math.max(0, v - LINES_FROM) / Math.min(q.high, this.settings.depth), Math.abs(q.u - q.mid) / q.wide) / (Math.PI / 2));
      at += w * q.crestAt;
      out[2] += w * q.crest * smooth(6, 20, v);
      out[3] += w * smooth(-0.12, 0.25, (q.y0 + q.high) / this.settings.depth);
    }
    if (!sum) return;
    out[0] /= sum;
    out[1] = at / sum;
    out[2] /= sum;
    out[3] /= sum;
  }
}
