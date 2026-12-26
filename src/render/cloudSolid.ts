/**
 * The clouds of hyperspace's sky, as one solid (Ed, 2026-12-22, of the caves: "I worry that we're not actually modelling caves
 * just trying to draw them"; of the clouds: "You fly under, between, above, below, through them"). `CloudSolid.solid(x, y, z)`
 * says whether a point in the world is in cloud, and nothing in it knows of a camera, a clock, the bikes' lanes or the
 * frame. Everything drawn (cloudMesh.ts, clouds.ts) and where lightning stands (lightningPlan.ts) comes from it.
 *
 * One sky for all three levels: what cloud stands where goes by the place in the world (`weather`), not by a road, so the
 * clouds seen from under them are the ones climbed into. The same frame as the caves': y up, 0 the ground surface.
 *
 * **Roads** are the caves' (caveRock.ts CaveRoad): pieces of curve in space, frozen once laid. Cloud keeps clear of each
 * (CLOUD_CLEAR), and the billows are put on after that, so a gap has the cloud's own folds and not a cut's. A road shapes cloud
 * only within CLOUD_REACH of itself, so one laid beyond sight or forgotten behind the camera changes nothing between.
 *
 * Pure: no Three.js, no DOM (it runs in clouds.worker.ts).
 */
import { DISCS, HEAPS, type CloudForm } from './cloudForms';
import { caveBow, caveHash, smooth, STATION, type CaveRoad } from './caveRock';

/** metres the top level's roads are above the ground surface (levelRoads.ts's 140 above the middle's) */
export const TOP_UP = 140.6;
/** no cloud is lower than this: the middle's trees are at most about 105 m tall */
export const CLOUD_FLOOR = 107;
/** the solid is asked about between these heights only; a deck overhead goes on up past the second, which no road can see over */
export const CLOUD_LOW = 104;
export const CLOUD_LID = 328;
/** no road shapes cloud further from its line than this, metres across */
export const CLOUD_REACH = 110;
/**
 * Always clear of cloud, whatever the settings: metres past the road's edges, over it and under it. (A scoring arch over seven
 * lanes, raised two thirds, reaches 15 m up; the camera rides 6 m over the road.)
 */
export const CLOUD_CLEAR = { side: 14, up: 24, down: 7 };

export type CloudKind = 'sea' | 'towers' | 'decks' | 'through' | 'ceiling' | 'scattered' | 'discs' | 'waves';
export const CLOUD_KINDS: readonly CloudKind[] = ['sea', 'towers', 'decks', 'through', 'ceiling', 'scattered', 'discs', 'waves'];
export type Weather = CloudKind | 'clear';

export interface CloudSettings {
  /** metres across, about, that one kind covers */
  spread: number;
  /** how far apart towers, banks, puffs and discs stand, a share of their usual spacing; how many places have one; how large they are; how deep the folds */
  spacing: number;
  many: number;
  size: number;
  billow: number;
  /** how much wider than CLOUD_CLEAR the gaps round roads open here and there, metres */
  room: number;
  /** the weather by how far north (-z) a place is, for a test page: from each distance on, over `change` metres (none: anything anywhere, by the seed) */
  plan?: { at: number; kind: CloudKind }[];
  change: number;
}
export const CLOUDS: CloudSettings = { spread: 2100, spacing: 1, many: 1, size: 1, billow: 1, room: 20, change: 420 };

/**
 * Where the sky goes over from clear to cloudy, or back: a line across the way ridden at (x, z), and all there is beyond it along
 * (hx, hz). Given, never decided here: lightning stands in the lanes only under cloud (Ed, 2026-12-22: "We can just not have lightning when
 * there are no clouds around"), so where it is cloudy is the rules' to say. The change begins at the line and is done `change` metres on.
 */
export interface Front { x: number; z: number; hx: number; hz: number; cloudy: boolean }

/** most `puff` can be: three waves at each of three sizes */
export const PUFF_MOST = 1.08 * (1 + 0.42 + 0.07);
/** Rounded lumps with sharp valleys between them, what makes a cloud a cloud (the sketch's own): 0 to PUFF_MOST, about 1 in the middle. `coarse` leaves out the smallest. (Any smaller would be lost on the mesh's grid: clouds.ts draws those.) */
export function puff(x: number, y: number, z: number, coarse = false): number {
  const { sin, abs } = Math;
  let a = x * 0.034, b = y * 0.034, c = z * 0.034;
  let t = 0.8 * a - 0.6 * c;
  c = 0.6 * a + 0.8 * c;
  a = t;
  let p = a + 0.55 * sin(b * 1.3 + 1), q = b + 0.55 * sin(c * 1.3 + 4), r = c + 0.55 * sin(a * 1.3 + 2);
  let out = abs(sin(p)) + abs(sin(q)) + abs(sin(r));
  p = p * 2.23 + 7; q = q * 2.23 + 7; r = r * 2.23 + 7;
  t = 0.75 * p - 0.66 * q;
  q = 0.66 * p + 0.75 * q;
  p = t;
  a = p + 0.4 * sin(r * 1.2); b = q + 0.4 * sin(p * 1.2); c = r + 0.4 * sin(q * 1.2);
  out += 0.42 * (abs(sin(a)) + abs(sin(b)) + abs(sin(c)));
  if (coarse) return 0.36 * out;
  a = a * 2.1 + 3; b = b * 2.1 + 3; c = c * 2.1 + 3;
  t = 0.7 * b - 0.71 * c;
  c = 0.71 * b + 0.7 * c;
  out += 0.07 * (abs(sin(a)) + abs(sin(t)) + abs(sin(c)));
  return 0.36 * out;
}

const mix = (a: number, b: number, k: number): number => a + (b - a) * k;
/** the smaller of two, rounded where they are within k of each other; and the larger */
const smin = (a: number, b: number, k: number): number => {
  const h = Math.max(0, k - Math.abs(a - b)) / k;
  return Math.min(a, b) - (h * h * k) / 4;
};
const smax = (a: number, b: number, k: number): number => -smin(-a, -b, k);

/** a cloud standing by itself: its middle and its size each way */
interface Lump { x: number; y: number; z: number; rx: number; ry: number; rz: number; kind: 0 | 1 | 2 | 3 | 4; turn: number; shape: number }
/** a ready-made cloud (cloudForms.ts) where it stands: its form, its base's middle, its size each way, and how it is turned */
export interface Standing { form: CloudForm; x: number; y: number; z: number; sx: number; sy: number; sz: number; cos: number; sin: number }
/** a ready-made cloud is the finer sort if a road up among the clouds is within this of its middle, on the plan (never the small high ones, some 90 m over any road) */
const FINE_FORM = 135;
/** ... and every small high cloud stands within this of one (no more than the mesh's tiles allow a road to reach: cloudMesh.ts CLOUD_TILE_REACH) */
const HIGH_FROM = 235;
/** what is over one place on the plan */
export interface CloudColumn {
  /** how much of each kind's weather is here, in CLOUD_KINDS' order */
  w: Float64Array;
  some: boolean;
  lumps: Lump[];
  /** each near road: how far past its edges and its ends (squared), its surface's height here */
  roads: { out2: number; surface: number; /** metres over it kept clear past CLOUD_CLEAR.up, for the line of sight along it */ up: number }[];
  roadCount: number;
  /** how much wider the gaps are here, metres; and how near a road is on the plan, 1 beside one to 0 at CLOUD_REACH */
  room: number;
  beside: number;
}
/** nothing here: this far from any cloud */
const EMPTY = -60;
/** the lumps' own shapes: 0 a tower, 1 a bank to ride through; and ready made, 2 a heaped cloud, 3 a disc of a stack, 4 a small high cloud; each kind's own grid, metres, how many squares have one, and which weather it is */
const GRIDS: { cell: number; cellZ: number; many: number; kind: CloudKind | 'any' }[] = [
  { cell: 165, cellZ: 165, many: 0.74, kind: 'towers' },
  { cell: 250, cellZ: 230, many: 0.8, kind: 'through' },
  { cell: 125, cellZ: 125, many: 0.35, kind: 'scattered' },
  { cell: 230, cellZ: 270, many: 0.66, kind: 'discs' },
  // (one in every square, whatever the weather: wherever it is cloudy at all, a bolt in a lane has a cloud to come down out of)
  { cell: 200, cellZ: 200, many: 9, kind: 'any' },
];
/** a bolt's cloud: no further off than this, metres to a side, no lower than this over the top road, and never so low for how far off it is that the bolt would lie flatter than this slope */
const SOURCE = { far: 260, up: 48, slope: 0.42 };
const at = (k: CloudKind) => CLOUD_KINDS.indexOf(k);
const SEA = at('sea'), TOWERS = at('towers'), DECKS = at('decks'), THROUGH = at('through'), CEILING = at('ceiling'), SCATTERED = at('scattered'), DISCS_ = at('discs'), WAVES = at('waves');

export class CloudSolid {
  roads: CaveRoad[] = [];
  private boxes = new Map<number, [number, number, number, number]>();
  private readonly squares = new Map<number, Lump[]>();

  constructor(readonly settings: CloudSettings, readonly seed: number, roads: readonly CaveRoad[] = []) {
    for (const r of roads) this.lay(r);
  }

  /** Lay a road: before any cloud within CLOUD_REACH of it is wanted. One wholly under the clouds shapes none. */
  lay(r: CaveRoad): void {
    this.stood.clear();
    this.roads.push(r);
    this.roads.sort((a, b) => a.id - b.id);
    const box: [number, number, number, number] = [Infinity, Infinity, -Infinity, -Infinity];
    for (let i = 0; i < r.x.length; i++) {
      if (r.y[i] < CLOUD_FLOOR - 60) continue;
      box[0] = Math.min(box[0], r.x[i] - (r.seen?.left[i] ?? 0)); box[1] = Math.min(box[1], r.z[i]); box[2] = Math.max(box[2], r.x[i] + (r.seen?.right[i] ?? 0)); box[3] = Math.max(box[3], r.z[i]);
    }
    this.boxes.set(r.id, box);
  }
  forget(id: number): void {
    this.stood.clear();
    this.roads = this.roads.filter((r) => r.id !== id);
    this.boxes.delete(id);
  }

  /** Lay a front, before anything beyond it is wanted: in the order they are ridden through. `start` is what the sky is before the first. */
  readonly fronts: Front[] = [];
  start = true;
  front(f: Front): void { this.stood.clear(); this.fronts.push(f); }
  /** Forget the first front, once nothing on the near side of where its change ends will be wanted. */
  passFront(): void { this.stood.clear(); const f = this.fronts.shift(); if (f) this.start = f.cloudy; }
  /** How cloudy a place is, 0 clear to 1, by the fronts alone. */
  cover(x: number, z: number): number {
    let c = this.start ? 1 : 0;
    for (const f of this.fronts) c += ((f.cloudy ? 1 : 0) - c) * smooth(0, this.settings.change, (x - f.x) * f.hx + (z - f.z) * f.hz);
    return c;
  }

  /** How much of each weather there is at a place (CLOUD_KINDS' order; what is wanting is clear sky). By the seed, the place and the fronts alone. */
  weather(x: number, z: number, out: Float64Array): void {
    out.fill(0);
    const s = this.settings, cover = this.cover(x, z);
    if (cover <= 0) return;
    const add = (k: CloudKind, w: number) => { out[at(k)] += w * cover; };
    if (s.plan?.length) {
      let i = 0;
      while (i + 1 < s.plan.length && s.plan[i + 1].at <= -z) i++;
      const k = i ? smooth(s.plan[i].at, s.plan[i].at + s.change, -z) : 1;
      add(s.plan[i].kind, k);
      if (i) add(s.plan[i - 1].kind, 1 - k);
      return;
    }
    // (places scattered over the world, each its own weather out to half way to the next)
    const S = s.spread, a = Math.floor(x / S), b = Math.floor(z / S);
    let near = Infinity;
    const far = this.far;
    for (let i = 0; i < 25; i++) {
      const ix = a - 2 + (i % 5), iz = b - 2 + Math.floor(i / 5), n = Math.imul(ix, 73856093) ^ Math.imul(iz, 19349663);
      far[i] = Math.hypot(x - (ix + 0.15 + 0.7 * caveHash(this.seed + 61, n)) * S, z - (iz + 0.15 + 0.7 * caveHash(this.seed + 62, n)) * S);
      near = Math.min(near, far[i]);
    }
    let sum = 0;
    for (let i = 0; i < 25; i++) sum += far[i] = 1 - smooth(0, s.change * 1.2, far[i] - near);
    for (let i = 0; i < 25; i++) {
      if (far[i] <= 0) continue;
      const n = Math.imul(a - 2 + (i % 5), 73856093) ^ Math.imul(b - 2 + Math.floor(i / 5), 19349663), h = caveHash(this.seed + 63, n);
      add(CLOUD_KINDS[Math.floor(h * CLOUD_KINDS.length)], far[i] / sum);
    }
  }
  private readonly far = new Float64Array(25);

  /** The lumps of one square of one kind's grid (kept: a square is asked about thousands of times). */
  private square(g: number, ix: number, iz: number): Lump[] {
    const key = ((ix + 0x8000) * 0x10000 + (iz + 0x8000)) * 8 + g;
    let got = this.squares.get(key);
    if (got) return got;
    if (this.squares.size > 6000) { this.squares.clear(); this.stood.clear(); }
    const { cell, cellZ, many } = GRIDS[g], s = this.settings, n = Math.imul(ix, 73856093) ^ Math.imul(iz, 19349663);
    const h = (k: number) => caveHash(this.seed + 100 + g * 20 + k, n);
    got = [];
    if (h(0) < many * s.many) {
      const x = (ix + 0.5 + 0.55 * (h(1) - 0.5)) * cell * s.spacing, z = (iz + 0.5 + 0.55 * (h(2) - 0.5)) * cellZ * s.spacing, z0 = s.size;
      if (g === 0) got.push({ x, z, y: 0, rx: (42 + 34 * h(3)) * z0, ry: 175 + 130 * h(4) ** 1.4, rz: 0, kind: 0, turn: 0, shape: 0 });
      if (g === 1) got.push({ x, z, y: 152 + 14 * h(4), rx: (92 + 34 * h(3)) * z0, ry: 46 + 22 * h(5), rz: (52 + 26 * h(6)) * z0, kind: 1, turn: 0, shape: 0 });
      // (their bases all at one height, or at another higher up, as such clouds' are)
      if (g === 2) { const w = (30 + 32 * h(3) ** 1.3) * z0; got.push({ x, z, y: h(4) < 0.5 ? 113 + 2 * h(5) : 188 + 4 * h(5), rx: w, ry: w * (0.66 + 0.2 * h(6)), rz: w * (0.8 + 0.25 * h(7)), kind: 2, turn: h(8) * Math.PI * 2, shape: Math.floor(h(9) * HEAPS.near.length) }); }
      if (g === 3) {
        const k = 0.8 + 0.6 * h(3), y = h(4) < 0.4 ? 124 : 176 + 50 * h(5), lean = 14 * (h(6) - 0.5);
        for (let i = 0; i < 4; i++) got.push({ x: x + i * lean, z, y: y + i * 17 * k, rx: (74 - Math.abs(i - 1.2) * 18) * k * z0, ry: 8.5 * k, rz: (62 - Math.abs(i - 1.2) * 15) * k * z0, kind: 3, turn: 0, shape: 0 });
      }
    }
    if (g === 4) { const w = 24 + 20 * h(3) ** 1.6; got.push({ x: (ix + 0.5 + 0.4 * (h(1) - 0.5)) * cell, z: (iz + 0.5 + 0.4 * (h(2) - 0.5)) * cellZ, y: 234 + 4 * h(4), rx: w, ry: w * (0.66 + 0.2 * h(6)), rz: w * (0.8 + 0.25 * h(7)), kind: 4, turn: h(8) * Math.PI * 2, shape: Math.floor(h(9) * HEAPS.near.length) }); }
    this.squares.set(key, got);
    return got;
  }

  /**
   * Where and how a ready-made cloud stands: by the weather at its middle (smaller towards that weather's edge, and none past it),
   * and not at all where any of it would come into a road's clear way, so a road never cuts one. Null where it does not.
   */
  private standing(l: Lump): Standing | null {
    const old = this.stood.get(l);
    if (old !== undefined) return old;
    const w = this.weigh;
    this.weather(l.x, l.z, w);
    let much = 0;
    if (l.kind === 4) for (const q of w) much += q; else much = w[l.kind === 3 ? DISCS_ : SCATTERED];
    const size = smooth(0.15, 0.85, much);
    let got: Standing | null = null;
    // (the small high ones are there for bolts to come from: where no road is near, fewer than half of them stand)
    if (size > 0.3 && (l.kind !== 4 || caveHash(this.seed + 180, Math.round(l.x)) < 0.4 || this.roadBy(l.x, l.z, HIGH_FROM))) {
      const near = this.roadBy(l.x, l.z, FINE_FORM), sort = near && l.kind !== 4 ? 'near' : 'far', form = l.kind === 3 ? DISCS[sort] : HEAPS[sort][l.shape];
      got = { form, x: l.x, y: l.y, z: l.z, sx: l.rx * size, sy: l.ry * size, sz: l.rz * size, cos: Math.cos(l.turn), sin: Math.sin(l.turn) };
      if (near && !this.clear(got)) got = null;
    }
    this.stood.set(l, got);
    return got;
  }
  private readonly stood = new Map<Lump, Standing | null>();
  private readonly weigh = new Float64Array(CLOUD_KINDS.length);
  /** whether a road up among the clouds comes within `far` of a place, on the plan */
  private roadBy(x: number, z: number, far: number): boolean {
    for (const r of this.roads) {
      const b = this.boxes.get(r.id)!;
      if (x < b[0] - far || z < b[1] - far || x > b[2] + far || z > b[3] + far) continue;
      for (let i = 0; i < r.x.length; i += 2) if (r.y[i] > CLOUD_FLOOR - 60 && (r.x[i] - x) ** 2 + (r.z[i] - z) ** 2 < far * far) return true;
    }
    return false;
  }
  /** whether a ready-made cloud, all round it, is out of every road's clear way (and 4 m more) */
  private clear(s: Standing): boolean {
    const wide = s.form.across * Math.max(s.sx, s.sz), top = s.y + s.form.top * s.sy, low = s.y + s.form.low * s.sy;
    for (const r of this.roads) for (let i = 0; i < r.x.length; i += 2) {
      // (a rolling road's edges are up to this much higher and lower than its middle)
      const half = Math.max(-r.left[i] + (r.seen?.left[i] ?? 0), r.right[i] + (r.seen?.right[i] ?? 0)), roll = Math.abs(26 * Math.tanh(half / 26) * r.bank[i]);
      if (top < r.y[i] - roll - CLOUD_CLEAR.down - 4 || low > r.y[i] + roll + CLOUD_CLEAR.up + (r.seen?.up[i] ?? 0) + 4) continue;
      const far = wide + half + CLOUD_CLEAR.side + 4 + STATION;
      if ((r.x[i] - s.x) ** 2 + (r.z[i] - s.z) ** 2 < far * far) return false;
    }
    return true;
  }
  /** The ready-made clouds whose middles are in a square of the world: their meshes are its tile's to hold. */
  standingIn(x0: number, z0: number, size: number): Standing[] {
    const out: Standing[] = [], s = this.settings;
    for (const g of [2, 3, 4]) {
      const space = g === 4 ? 1 : s.spacing, cx = GRIDS[g].cell * space, cz = GRIDS[g].cellZ * space;
      for (let i = Math.floor(x0 / cx) - 1; i <= Math.floor((x0 + size) / cx) + 1; i++) for (let k = Math.floor(z0 / cz) - 1; k <= Math.floor((z0 + size) / cz) + 1; k++) for (const l of this.square(g, i, k)) {
        if (l.x < x0 || l.z < z0 || l.x >= x0 + size || l.z >= z0 + size) continue;
        const f = this.standing(l);
        if (f) out.push(f);
      }
    }
    return out;
  }

  /** What is over one place. The answer is good until `out` is filled again. */
  column(x: number, z: number, out: CloudColumn): CloudColumn {
    this.weather(x, z, out.w);
    out.lumps.length = 0;
    out.some = false;
    for (const w of out.w) if (w > 0.001) out.some = true;
    if (!out.some) return out;
    const s = this.settings;
    for (let g = 0; g < GRIDS.length; g++) {
      const { kind, cell, cellZ } = GRIDS[g];
      if (kind !== 'any' && out.w[at(kind)] < 0.02) continue;
      // (the high ones where the sliders cannot thin them out)
      const space = kind === 'any' ? 1 : s.spacing, cx = cell * space, cz = cellZ * space, a = Math.floor(x / cx), b = Math.floor(z / cz);
      for (let i = a - 1; i <= a + 1; i++) for (let k = b - 1; k <= b + 1; k++) for (const l of this.square(g, i, k)) out.lumps.push(l);
    }
    out.room = s.room * (0.5 + 0.5 * Math.sin(x / 83 + 1.7 * Math.sin(z / 131)) * Math.sin(z / 67 + 0.9)) ** 1.5;
    this.near(x, z, out);
    let near = CLOUD_REACH ** 2;
    for (let i = 0; i < out.roadCount; i++) near = Math.min(near, out.roads[i].out2);
    out.beside = 1 - smooth(20, CLOUD_REACH, Math.sqrt(near));
    return out;
  }

  /** The roads near a place: the distance past their edges and ends, and how high their surface is. */
  private near(x: number, z: number, out: CloudColumn): void {
    out.roadCount = 0;
    for (const r of this.roads) {
      const b = this.boxes.get(r.id)!;
      if (x < b[0] - CLOUD_REACH || z < b[1] - CLOUD_REACH || x > b[2] + CLOUD_REACH || z > b[3] + CLOUD_REACH) continue;
      const n = r.x.length;
      const past = (i: number) => (x - r.x[i]) * Math.sin(r.heading[i]) - (z - r.z[i]) * Math.cos(r.heading[i]);
      let lo = 0, hi = n - 1, a = past(0), c = past(hi), over = 0, t = 0;
      // (past an end: from the end's own edge, so a road's end is round)
      if (a <= 0) { over = -a; hi = 1; } else if (c >= 0) { over = c; lo = n - 2; t = 1; } else {
        while (hi - lo > 1) { const m = (lo + hi) >> 1, g = past(m); if (g >= 0) { lo = m; a = g; } else { hi = m; c = g; } }
        t = a - c > 1e-9 ? a / (a - c) : 0;
      }
      if (over > CLOUD_REACH) continue;
      const h = mix(r.heading[lo], r.heading[hi], t);
      const u = (x - mix(r.x[lo], r.x[hi], t)) * Math.cos(h) + (z - mix(r.z[lo], r.z[hi], t)) * Math.sin(h);
      const more = r.seen, left = mix(r.left[lo], r.left[hi], t) - (more ? mix(more.left[lo], more.left[hi], t) : 0), right = mix(r.right[lo], r.right[hi], t) + (more ? mix(more.right[lo], more.right[hi], t) : 0), y = mix(r.y[lo], r.y[hi], t);
      const o = Math.max(left - u, u - right, 0);
      if (o > CLOUD_REACH || y < CLOUD_FLOOR - 60) continue;
      const off = Math.max(left, Math.min(right, u)) - (left + right) / 2;
      const q = out.roads[out.roadCount] ?? (out.roads[out.roadCount] = { out2: 0, surface: 0, up: 0 });
      q.up = more ? mix(more.up[lo], more.up[hi], t) : 0;
      q.out2 = o * o + over * over;
      q.surface = y + 26 * Math.tanh(off / 26) * mix(r.bank[lo], r.bank[hi], t) + mix(r.bow[lo], r.bow[hi], t) * caveBow(off);
      out.roadCount++;
    }
  }

  /** How far a point is from the nearest road, in metres to the side (over and under it count for more or less, by CLOUD_CLEAR): under CLOUD_CLEAR.side is kept clear. */
  away(c: CloudColumn, y: number): number {
    let least = 1e6;
    for (let i = 0; i < c.roadCount; i++) {
      const q = c.roads[i], v = y - q.surface, k = v * (CLOUD_CLEAR.side / (v > 0 ? CLOUD_CLEAR.up + q.up : CLOUD_CLEAR.down));
      const d = Math.sqrt(q.out2 + k * k);
      // (rounded where two roads part, so what stands between them has a round end)
      least = least > 1e5 ? d : smin(least, d, 16);
    }
    return least;
  }

  /** How far into cloud a point is, about, metres: below 0 in clear air. */
  field(c: CloudColumn, x: number, y: number, z: number): number {
    return Math.max(this.massed(c, x, y, z), this.readyMade(c, x, y, z));
  }
  /** ... of the ready-made clouds alone */
  private readyMade(c: CloudColumn, x: number, y: number, z: number): number {
    let f = EMPTY;
    if (c.some) for (const l of c.lumps) {
      if (l.kind < 2) continue;
      const s = this.standing(l);
      if (!s) continue;
      const dx = x - s.x, dz = z - s.z, small = Math.min(s.sx, s.sy, s.sz);
      f = Math.max(f, s.form.field((dx * s.cos + dz * s.sin) / s.sx, (y - s.y) / s.sy, (dz * s.cos - dx * s.sin) / s.sz) * small);
    }
    return f;
  }
  /** ... and of all the rest, the great masses that part for the roads: what the tiles' grid is cut from (cloudMesh.ts) */
  massed(c: CloudColumn, x: number, y: number, z: number): number {
    if (!c.some || y <= CLOUD_FLOOR) return Math.min(-1e-3, c.some ? y - CLOUD_FLOOR : EMPTY);
    const w = c.w, s = this.settings, B = s.billow;
    const p = puff(x * 0.8, y * 0.95, z * 0.8);
    let f = EMPTY;
    // the sea of cloud under the top road, and its hanging underside
    const low = w[SEA] + w[DECKS] + w[TOWERS] + w[WAVES];
    if (low > 0.02) {
      // (thin at the edges of its weather, and with a hole here and there, but never under a road, where it is seen through the glass)
      const gone = 34 * (1 - Math.min(1, low)) + 17 * (1 - c.beside) * smooth(0.35, 1, Math.sin(x / 210 + 2 * Math.sin(z / 390)) * Math.sin(z / 170 + x / 520));
      // (nor does a crease run right through it there)
      let top = 105 + 24 * smax(p, 0.85 * c.beside, 0.2) * B - gone;
      if (w[WAVES] > 0.01) {
        // rolling waves: long crests across the way, leaning over
        const u = z / 46 + x / 210 + 0.6 * Math.sin(x / 90), q = u - 0.03 * (y - 118) * (1 + 0.4 * Math.sin(u * 0.31));
        const roll = 108 + 12 + 15 * (0.75 + 0.25 * Math.sin(u * 0.37)) * Math.sin(q) + 4 * Math.sin(q * 2 + 0.6) + 4 * p * B - gone;
        top = mix(top, Math.max(roll, 121 * c.beside - 34 * (1 - Math.min(1, low))), w[WAVES] / low);
      }
      f = smin(top - y, y - (CLOUD_FLOOR + 1 + 8 * (1 - 0.85 * c.beside) * B * (PUFF_MOST - p)), 5);
    }
    // the deck overhead: high over the road between two decks, low and heavy as a storm's ceiling
    const high = w[DECKS] + w[CEILING] + 0.75 * w[WAVES];
    if (high > 0.02) {
      const heavy = w[CEILING] / high;
      const under = mix(228, 238 + 6 * Math.sin(z / 140), heavy) - mix(28, 42, heavy) * p * B + 130 * (1 - Math.min(1, high));
      f = smax(f, y - under, 10);
    }
    // the clouds that stand by themselves, heaped in smaller lumps
    let p2 = -1;
    for (const l of c.lumps) {
      if (l.kind > 1) continue;
      const dx = x - l.x, dz = z - l.z;
      let g: number, much: number;
      if (l.kind === 0) {
        // (a tower: wide at its foot and at its head, waisted between)
        const v = (y - CLOUD_FLOOR) / (l.ry - CLOUD_FLOOR), r = l.rx * (1.12 - 0.42 * smooth(0, 0.55, v) + 0.26 * smooth(0.5, 0.85, v));
        g = smin(smin(r - Math.hypot(dx, dz), (l.ry - y) * 0.9, 34), y - CLOUD_FLOOR - 3, 18);
        if (g < -44) continue;
        if (p2 < 0) p2 = puff(x * 1.45 + 50, y * 1.2, z * 1.45, true);
        g += B * (17 * (p - 1.12) + 19 * (p2 - 1.05));
        much = w[TOWERS];
      } else {
        const dy = y - l.y, e = Math.sqrt((dx / l.rx) ** 2 + (dy / l.ry) ** 2 + (dz / l.rz) ** 2);
        if (e > 2.9) continue;
        if (p2 < 0) p2 = puff(x * 1.45 + 50, y * 1.2, z * 1.45, true);
        g = (1 - e) * 44 + B * (18 * (p - 0.95) + 18 * (p2 - 0.95));
        much = w[THROUGH];
      }
      f = smax(f, g - 60 * (1 - Math.min(1, much * 1.4)), 9);
    }
    // nothing under the floor, however the kinds have run together
    f = smin(f, (y - CLOUD_FLOOR) * 1.5, 3);
    if (c.roadCount && f > EMPTY) {
      // Clear of the roads: further off here and there, and its folds go on round the gap, always away from the road.
      const stand = Math.max(w[TOWERS], w[THROUGH] * 0.25);
      // (the sea lies close under the road: no wider there than it must be)
      const flat = 1 - 0.88 * smooth(0.2, 0.7, low) * (1 - smooth(TOP_UP - 10, TOP_UP + 8, y));
      const g = this.away(c, y) - CLOUD_CLEAR.side - (c.room + 22 * stand + 12 * B * (PUFF_MOST - p)) * flat;
      f = smin(f, g, 14);
    }
    return Math.max(EMPTY, f);
  }

  /** Where a bolt standing at (x, z) comes down from: the nearest cloud over the road or up beside it, a little way in; null where there is none (clear sky). */
  source(x: number, z: number): [number, number, number] | null {
    for (const look = this.seek(x, z); ;) { const got = look.next(); if (got.done) return got.value; }
  }
  /** The same, a place on the plan at a time: with no cloud straight over it the whole of it can take ten milliseconds, so the game looks over a few frames. */
  *seek(x: number, z: number): Generator<void, [number, number, number] | null, void> {
    if (this.cover(x, z) <= 0) return null;
    for (let far = 0; far <= SOURCE.far; far += 22) {
      const n = Math.max(1, Math.round((far * Math.PI * 2) / 40));
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2, px = x + far * Math.cos(a), pz = z + far * Math.sin(a), c = this.column(px, pz, this.own);
        if (c.some) for (let y = TOP_UP + Math.max(SOURCE.up, far * SOURCE.slope); y < CLOUD_LID - 30; y += 6) if (this.field(c, px, y, pz) > 0) return [px, y + 5, pz];
        yield;
      }
    }
    return null;
  }

  /** Whether a point is in cloud. */
  solid(x: number, y: number, z: number): boolean { return this.value(x, y, z) > 0; }
  value(x: number, y: number, z: number): number { return this.field(this.column(x, z, this.own), x, y, z); }
  /** ... the great masses alone */
  mass(x: number, y: number, z: number): number { return this.massed(this.column(x, z, this.own), x, y, z); }
  private readonly own = newColumn();
}
export const newColumn = (): CloudColumn => ({ w: new Float64Array(CLOUD_KINDS.length), some: false, lumps: [], roads: [], roadCount: 0, room: 0, beside: 0 });
/** a road's length, metres */
export const roadLength = (r: CaveRoad): number => (r.x.length - 1) * STATION;
