/**
 * The world's tiles (the caves' rock, caves.ts; the clouds, clouds.ts): square pieces of mesh on one grid fixed in the world, built
 * in workers ahead of sight, put once into one geometry, never changed, and let go when no longer wanted. This is all of that
 * but what a tile looks like: which tiles there are to be is the owner's to say (`Wanted`), what is in one its worker's.
 *
 * Every point is measured from somewhere near (`ox`, `oz`), which moves on as the ride goes, so that it stays exact however far that is.
 */
import * as THREE from 'three';
import { letGo } from '../letGo';

/** Free room in a buffer, first fit; what is given back joins its neighbours. */
export class Room {
  private free: { at: number; size: number }[];
  constructor(public size: number) { this.free = [{ at: 0, size }]; }
  /** More room at the end. */
  grow(to: number): void { const was = this.size; this.size = to; this.give(was, to - was); }
  take(size: number): number {
    for (let i = 0; i < this.free.length; i++) {
      const f = this.free[i];
      if (f.size < size) continue;
      const at = f.at;
      f.at += size;
      f.size -= size;
      if (!f.size) this.free.splice(i, 1);
      return at;
    }
    return -1;
  }
  give(at: number, size: number): void {
    if (!size) return;
    let i = 0;
    while (i < this.free.length && this.free[i].at < at) i++;
    this.free.splice(i, 0, { at, size });
    for (const j of [i, i - 1]) {
      const a = this.free[j], b = this.free[j + 1];
      if (a && b && a.at + a.size === b.at) { a.size += b.size; this.free.splice(j + 1, 1); }
    }
  }
  /** the end of the last room taken */
  get used(): number {
    const last = this.free[this.free.length - 1];
    return last && last.at + last.size === this.size ? last.at : this.size;
  }
}

/**
 * The jobs so far that shape what is built, in order, for the page to do again should a worker fail: only those that still matter. What is
 * forgotten behind the camera leaves it, or it would grow for as long as the ride does.
 */
export class Said<J> {
  readonly jobs: J[] = [];
  /** @param undo what a job makes of those before it: true, that it is done with and need not be kept itself */
  constructor(private readonly undo: (job: J, jobs: J[]) => boolean) {}
  add(job: J): void { if (!this.undo(job, this.jobs)) this.jobs.push(job); }
}

/** A tile as built: its place on the grid, what its points are measured from, its corners, and its points' numbers by name. */
export interface Tile { ix: number; iz: number; ox: number; oz: number; position: Float32Array; index: Uint32Array }
/** the job to build one */
export interface BuildJob { do: 'build'; turn: number; ix: number; iz: number; ox: number; oz: number }
export interface Built<T extends Tile> { turn: number; tile: T; ms: number }

/** One of a point's numbers: which of the tile's lists it is, how many to a point, and the attributes read from it (more than one share its buffer) */
export interface Part { of: string; make: new (n: number) => THREE.TypedArray; size: number; normalised?: boolean; as: readonly (readonly [name: string, size: number, from: number])[] }

export interface TileKind<J extends { do: string }, T extends Tile> {
  /** metres along a tile's side */
  tile: number;
  /** room for this many points and corners, to begin with: it is grown by half if ever more are wanted */
  points: number;
  corners: number;
  parts: readonly Part[];
  /** workers to build them, and how many tiles are asked for at once */
  workers: () => Worker[];
  hand: number;
  /** the same work done on the page, where a browser allows no worker or one fails */
  work: (send: (b: Built<T> | object) => void) => (job: J | BuildJob) => void;
  /** Said's */
  undo: (job: J, jobs: J[]) => boolean;
  /** what a worker sends that is no tile */
  heard?: (b: object) => void;
  /** what the points are measured from has moved */
  moved?: (ox: number, oz: number) => void;
}

/** Which tiles are to be there: which to build and which to keep, how far off each is (the nearest are built first), and how many tiles from the camera's own to look */
export interface Wanted { build(ix: number, iz: number): boolean; keep(ix: number, iz: number): boolean; far(ix: number, iz: number): number; reach: number }

/** points are kept no further than this from what they are measured from, metres: a 32-bit number holds a 512th of one there */
const SWING = 16384;
/** the list of tiles wanted is made again each time the camera has gone this far, metres */
const LOOK = 20;
/** more tiles than this waiting to be put in are all put in at once; else one a frame */
const CATCH_UP = 12;
const KEY = 1 << 20;
const keyOf = (ix: number, iz: number) => (ix + KEY / 2) * KEY + (iz + KEY / 2);
const placeOf = (key: number): [number, number] => [Math.floor(key / KEY) - KEY / 2, (key % KEY) - KEY / 2];

interface Placed { points: number; pointCount: number; corners: number; cornerCount: number }
type Store = THREE.BufferAttribute | THREE.InterleavedBuffer;
/** The first time a buffer goes to the card it goes whole: the ranges noted before then are done with, or three.js sends them all a second time at the next change. */
function fresh<S extends Store>(a: S): S { a.onUpload(() => a.clearUpdateRanges()); return a; }

export class TileStore<J extends { do: string }, T extends Tile> {
  readonly geometry = new THREE.BufferGeometry();
  /** what the points are measured from */
  ox = 0;
  oz = 0;
  /** counts up at each `start`: what was asked for before it is thrown away as it comes */
  turn = 0;
  /** tiles in from the workers, to be put in */
  readonly ready: T[] = [];
  readonly asked = new Set<number>();
  /** for the readout */
  readonly stats = { tiles: 0, triangles: 0, built: 0, ms: 0, slowest: 0, full: 0 };
  points: Room;
  corners: Room;
  private readonly buffers: Store[] = [];
  private index!: THREE.BufferAttribute;
  private readonly tiles = new Map<number, Placed>();
  /** tiles still wanted, nearest last */
  private readonly want: { ix: number; iz: number; far: number }[] = [];
  /** where the camera was as the list was last made */
  private x = NaN;
  private z = NaN;
  /** whether the list has been made at all since `start`: before that nothing has been asked for, which is not to have it all */
  private listed = false;
  private readonly said: Said<J>;
  private readonly post: (job: J | BuildJob) => void;

  constructor(private readonly kind: TileKind<J, T>) {
    this.points = new Room(kind.points);
    this.corners = new Room(kind.corners);
    this.said = new Said(kind.undo);
    for (const p of kind.parts) this.buffers.push(this.attach(p, new p.make(kind.points * p.size)));
    this.setIndex(new Uint32Array(kind.corners));
    this.geometry.setDrawRange(0, 0);

    const got = (b: Built<T> | object) => { if ('tile' in b) this.receive(b as Built<T>); else kind.heard?.(b); };
    const inline = () => { const work = kind.work(got); return (job: J | BuildJob) => { if (job.do === 'build') setTimeout(() => work(job), 0); else work(job); }; };
    let post: (job: J | BuildJob) => void;
    try {
      const all = kind.workers(), owed = all.map(() => 0);
      let failed = false;
      const fail = () => {
        if (failed) return;
        failed = true;
        for (const w of all) w.terminate();
        post = inline();
        for (const j of this.said.jobs) post(j);
        this.asked.clear();
        this.x = NaN;
      };
      all.forEach((w, i) => {
        // (each has the whole world, so what is no tile is said by all of them: heard from the first)
        w.onmessage = ({ data }: MessageEvent<Built<T> | object>) => { if ('tile' in data) { owed[i]--; got(data); } else if (!i) got(data); };
        w.onerror = fail;
      });
      post = (job) => {
        if (job.do !== 'build') { for (const w of all) w.postMessage(job); return; }
        const i = owed.indexOf(Math.min(...owed));
        owed[i]++;
        all[i].postMessage(job);
      };
    } catch {
      post = inline();
    }
    this.post = (job) => post(job);
  }

  private attach(p: Part, array: THREE.TypedArray): Store {
    if (p.as.length === 1) {
      const a = new THREE.BufferAttribute(array, p.size, p.normalised).setUsage(THREE.DynamicDrawUsage) as THREE.BufferAttribute;
      this.geometry.setAttribute(p.as[0][0], a);
      return fresh(a);
    }
    const b = new THREE.InterleavedBuffer(array, p.size).setUsage(THREE.DynamicDrawUsage);
    for (const [name, size, from] of p.as) this.geometry.setAttribute(name, new THREE.InterleavedBufferAttribute(b, size, from, p.normalised));
    return fresh(b);
  }
  private setIndex(array: Uint32Array): void {
    this.index = new THREE.BufferAttribute(array, 1).setUsage(THREE.DynamicDrawUsage) as THREE.BufferAttribute;
    this.geometry.setIndex(fresh(this.index));
  }

  /** Tell the workers something that shapes what they build. */
  tell(job: J): void {
    this.said.add(job);
    this.post(job);
  }
  /** jobs kept in case a worker fails */
  get kept(): number { return this.said.jobs.length; }

  /** Begin again, with nothing up; `tell` what there is to be first. */
  start(): void {
    this.turn++;
    this.ox = this.oz = NaN;
    // (what is left in the buffers is never drawn: below `used` all has been put in since or emptied by `drop`; so none of it is sent again)
    this.geometry.setDrawRange(0, 0);
    this.points = new Room(this.points.size);
    this.corners = new Room(this.corners.size);
    this.tiles.clear();
    this.asked.clear();
    for (const t of this.ready) this.done(t);
    this.ready.length = this.want.length = 0;
    this.x = NaN;
    this.listed = false;
    Object.assign(this.stats, { tiles: 0, triangles: 0, built: 0, ms: 0, slowest: 0, full: 0 });
  }

  /** how many tiles are still owed by the workers */
  get owed(): number { return this.asked.size + this.want.length; }
  /** Whether all that is wanted here is in. */
  get whole(): boolean { return this.listed && !this.want.length && !this.asked.size && !this.ready.length; }
  /** Whether all that is wanted here and is `near` is in: a whole row of tiles comes into reach far off every third of a second at the top speed, so there may never be a moment when everything is. */
  has(near: (ix: number, iz: number) => boolean): boolean {
    if (!this.listed || this.want.some((w) => near(w.ix, w.iz)) || this.ready.some((t) => near(t.ix, t.iz))) return false;
    for (const key of this.asked) if (near(...placeOf(key))) return false;
    return true;
  }
  /** the tiles up now, but the empty ones, by their middles (jumpWatch.ts) */
  *drawn(): Iterable<[number, number, number]> {
    for (const [key, p] of this.tiles) if (p.cornerCount) { const [ix, iz] = placeOf(key), T = this.kind.tile; yield [key, (ix + 0.5) * T, (iz + 0.5) * T]; }
  }

  /** Each frame, the camera at (x, z): ahead of it what is wanted is asked for, and what has come is put in. */
  update(x: number, z: number, wanted: () => Wanted): void {
    this.near(x, z);
    if (!(Math.hypot(x - this.x, z - this.z) < LOOK)) this.look(x, z, wanted());
    // one tile to the card a frame, more only while there is catching up to do
    for (let n = this.ready.length > CATCH_UP ? this.ready.length : 1; n > 0 && this.ready.length; n--) this.place(this.ready.shift()!);
    this.ask();
  }

  /** Measure the points from somewhere nearer, once where they are measured from is too far. */
  near(x: number, z: number): void {
    if (Math.abs(x - this.ox) < SWING && Math.abs(z - this.oz) < SWING) return;
    const T = this.kind.tile, ox = Math.round(x / T) * T, oz = Math.round(z / T) * T;
    const dx = Number.isNaN(this.ox) ? 0 : this.ox - ox, dz = Number.isNaN(this.oz) ? 0 : this.oz - oz;
    this.ox = ox;
    this.oz = oz;
    if (dx || dz) {
      // (as far as any are in use)
      const at = this.buffers[0], a = at.array as Float32Array, n = this.points.used * 3;
      for (let i = 0; i < n; i += 3) { a[i] += dx; a[i + 2] += dz; }
      if (n) { at.addUpdateRange(0, n); at.needsUpdate = true; }
    }
    this.kind.moved?.(ox, oz);
  }

  private look(x: number, z: number, w: Wanted): void {
    this.x = x;
    this.z = z;
    this.listed = true;
    for (const [key, p] of this.tiles) if (!w.keep(...placeOf(key))) this.drop(key, p);
    this.want.length = 0;
    const T = this.kind.tile, r = w.reach, cx = Math.floor(x / T), cz = Math.floor(z / T), here = new Set(this.ready.map((t) => keyOf(t.ix, t.iz)));
    for (let ix = cx - r; ix <= cx + r; ix++) for (let iz = cz - r; iz <= cz + r; iz++) {
      const key = keyOf(ix, iz);
      if (w.build(ix, iz) && !this.tiles.has(key) && !this.asked.has(key) && !here.has(key)) this.want.push({ ix, iz, far: w.far(ix, iz) });
    }
    this.want.sort((a, b) => b.far - a.far);
  }

  /** Keep a few tiles in hand, the nearest first. */
  private ask(): void {
    while (this.asked.size < this.kind.hand && this.want.length) {
      const { ix, iz } = this.want.pop()!;
      this.asked.add(keyOf(ix, iz));
      this.post({ do: 'build', turn: this.turn, ix, iz, ox: this.ox, oz: this.oz });
    }
  }

  private receive(b: Built<T>): void {
    if (b.turn !== this.turn) { this.done(b.tile); return; }
    this.asked.delete(keyOf(b.tile.ix, b.tile.iz));
    this.ready.push(b.tile);
    this.stats.built++;
    this.stats.ms += b.ms;
    this.stats.slowest = Math.max(this.stats.slowest, b.ms);
    this.ask();
  }

  /** Room for n points and m corners: larger buffers if there is none, what is in them kept. */
  private room(n: number, m: number): [number, number] {
    let points = this.points.take(n), corners = this.corners.take(m);
    if (points >= 0 && corners >= 0) return [points, corners];
    this.stats.full++;
    this.geometry.dispose();
    if (points < 0) {
      this.points.grow(Math.ceil(this.points.size * 1.5) + n);
      this.kind.parts.forEach((p, i) => {
        const to = new p.make(this.points.size * p.size);
        to.set(this.buffers[i].array as never);
        this.buffers[i] = this.attach(p, to);
      });
      points = this.points.take(n);
    }
    if (corners < 0) {
      this.corners.grow(Math.ceil(this.corners.size * 1.5) + m);
      const to = new Uint32Array(this.corners.size);
      to.set(this.index.array as Uint32Array);
      this.setIndex(to);
      corners = this.corners.take(m);
    }
    return [points, corners];
  }

  private place(t: T): void {
    const n = t.position.length / 3, m = t.index.length;
    if (!m) this.tiles.set(keyOf(t.ix, t.iz), { points: 0, pointCount: 0, corners: 0, cornerCount: 0 });
    else {
      const [points, corners] = this.room(n, m);
      // (built before what they are measured from moved on)
      const dx = t.ox - this.ox, dz = t.oz - this.oz;
      if (dx || dz) for (let i = 0; i < t.position.length; i += 3) { t.position[i] += dx; t.position[i + 2] += dz; }
      const put = (a: Store, from: ArrayLike<number>, at: number) => { (a.array as Float32Array).set(from, at); a.addUpdateRange(at, from.length); a.needsUpdate = true; };
      this.kind.parts.forEach((p, i) => put(this.buffers[i], t[p.of as keyof T] as ArrayLike<number>, points * p.size));
      for (let i = 0; i < m; i++) t.index[i] += points;
      put(this.index, t.index, corners);
      this.tiles.set(keyOf(t.ix, t.iz), { points, pointCount: n, corners, cornerCount: m });
    }
    this.done(t);
    this.stats.tiles = this.tiles.size;
    this.stats.triangles += m / 3;
    this.geometry.setDrawRange(0, this.corners.used);
  }
  /** A tile's own arrays are not read again: it is in the store's, or not wanted. */
  private done(t: T): void { letGo(t.index, ...this.kind.parts.map((p) => t[p.of as keyof T] as unknown as ArrayBufferView)); }

  private drop(key: number, p: Placed): void {
    this.tiles.delete(key);
    this.stats.tiles = this.tiles.size;
    if (!p.cornerCount) return;
    (this.index.array as Uint32Array).fill(0, p.corners, p.corners + p.cornerCount);
    this.index.addUpdateRange(p.corners, p.cornerCount);
    this.index.needsUpdate = true;
    this.points.give(p.points, p.pointCount);
    this.corners.give(p.corners, p.cornerCount);
    this.stats.triangles -= p.cornerCount / 3;
    this.geometry.setDrawRange(0, this.corners.used);
  }
}
