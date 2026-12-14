/**
 * Columns and markets, drawn (tuning.coneEvery, marketEvery; Ed, 2026-12-10). A column is up to 32 cones a lane, or 14
 * vehicles or tanks, and a market dozens of stalls: drawn one visual each, as everything else on the road is, a lane of
 * cones cost about 240 draw calls (each cone's paint, lights, accent, glow, pool and number, in the scene and the
 * reflection). So their pieces are drawn in one mesh per material for each model a column or market uses, across all its
 * lanes (one for cones; a jam's cars, van and bus; a platoon's two tanks; a market's stall designs): the model's parts
 * copied once per piece into a geometry kept for the batch, each copy at its piece's place (its lane, along the road, and
 * turned: cones zigzag across their lane and each turns its own way, a jam's vehicles sit a little askew, a market's
 * stalls are turned and set a little off their lane's centre by their own dice), and folded away to nothing when it is
 * smashed. A column's first piece of each lane is an ordinary obstacle visual, carrying its number; a jam's and a
 * platoon's other pieces, and a market's first row, float their numbers from here. The materials are the obstacles' own
 * (no new shader program); the road's bend and the near fade work per vertex, so a long mesh bends and fades as the
 * separate pieces would.
 */
import * as THREE from 'three';
import { OBSTACLE_SCALE, type Obstacle } from '../sim/sim';
import { tuning } from '../sim/tuning';
import type { Model, Slot } from './obstacleModels';
import { hazardHolo, livePrime } from './colors';
import { easeLit, LIT_FLOOR, makeLabel, setHologram, setHologramLit } from './labels';
import { drawnTop, NUMBER_ABOVE, NUMBER_SCALE, NUMBER_SIZE, TALL_TOP } from './numberPlace';

/** The slots a cone's model may use (the batch makes a mesh for each the model has). */
const BATCH_SLOTS: readonly Slot[] = ['paint', 'metal', 'glow', 'accent', 'sign', 'decal'];

interface Batch {
  group: THREE.Group;
  model: Model;
  meshes: { slot: Slot; mesh: THREE.Mesh; src: THREE.BufferGeometry }[];
  /** the distance along the road the copies are placed from (the first cone seen), and how many copies there is room for */
  origin: number;
  cap: number;
  /** the lane its copies are placed from (its first piece's) */
  lane: number;
  /** the pieces (by id) copied in now */
  shown: Set<number>;
  /** each piece's copy (its slot), given in the order they appear, and the next free; only the slots given are drawn */
  slots: Map<number, number>;
  used: number;
  /** frame stamp: last seen on the road */
  seen: number;
}

/** A number from 0 to 1 for piece `i` of lane `k` of column `col`, the same every frame. */
function diceOf(col: number, k: number, i: number): number {
  let h = (Math.imul(col, 0x9e3779b1) ^ Math.imul(k + 1, 0x85ebca77) ^ Math.imul(i + 7, 0xc2b2ae3d)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) >>> 0;
  return (h >>> 8) / 2 ** 24;
}

/** How far across its lane a column's cones zigzag, metres either side of its centre (Ed, 2026-12-10: "a zigzag rather than a line"). */
export const CONE_ZIGZAG = 0.4;

/**
 * Where a column's piece is drawn across its lane, metres from the lane's centre (drawing only: the rules keep it on the
 * centre, so a bike riding the lane ploughs every one): cones zigzag, the second lane of a pair the other way; nothing
 * else moves.
 */
export function columnShift(o: Obstacle): number {
  if (!o.cone) return 0;
  if (o.cone.of === 'market') {
    // a market's stalls a little off their lane's centre, by their own dice (none when angled: marketTurn)
    const u = diceOf(o.cone.col, o.cone.k, o.cone.i + 101);
    return marketTurnKind(o) === 'angled' ? 0 : (u - 0.5) * 2 * MARKET_SHIFT;
  }
  if (o.cone.of !== 'cones') return 0;
  return ((o.cone.i + o.cone.k) % 2 === 0 ? -1 : 1) * CONE_ZIGZAG;
}

/**
 * How tall a column's piece is drawn against its model (Ed, 2026-12-10: "Make some stalls taller, shorter"): a market's
 * stalls from 0.7 to 1.5 times by their own dice (about a third shorter than built, a third about as built, a third
 * taller), only up: their footprint, and so their lane, is unchanged. Everything else as built. Drawing only.
 */
export function columnTall(o: Obstacle): number {
  if (o.cone?.of !== 'market') return 1;
  const u = diceOf(o.cone.col, o.cone.k, o.cone.i + 211);
  return u < 0.33 ? 0.7 + u * 0.75 : u < 0.66 ? 0.95 + (u - 0.33) * 0.3 : 1.15 + (u - 0.66) * 1.03;
}

/** How far a market's stall may stand off its lane's centre, metres (Ed: "rotate them so it has a more irregular look"). */
export const MARKET_SHIFT = 0.12;

/**
 * How a market's stall is turned, by its own dice: most a little (up to 8 degrees either way), a quarter angled (up to 20
 * degrees), one in seven side-on (a quarter turn, give or take a little). Every design stands within about 2.25 m square
 * at ride height, so turned it stays in its lane (2.25 × (cos 20° + sin 20°) is 2.9 m of a 3 m lane).
 */
function marketTurnKind(o: Obstacle): 'small' | 'angled' | 'side' {
  const u = diceOf(o.cone!.col, o.cone!.k, o.cone!.i + 37);
  return u < 0.6 ? 'small' : u < 0.86 ? 'angled' : 'side';
}

export function marketTurn(o: Obstacle): number {
  const u = diceOf(o.cone!.col, o.cone!.k, o.cone!.i + 59) * 2 - 1;
  const kind = marketTurnKind(o);
  return kind === 'small' ? u * 0.14 : kind === 'angled' ? Math.sign(u || 1) * (0.2 + Math.abs(u) * 0.15) : Math.PI / 2 * Math.sign(u || 1) + u * 0.08;
}

/** How a piece is turned about its upright, radians: a cone any way, a jam's vehicle a little askew, a tank straight. */
function turnOf(o: Obstacle): number {
  const c = o.cone!;
  const u = diceOf(c.col, c.k, c.i);
  if (c.of === 'market') return marketTurn(o);
  return c.of === 'cones' ? u * Math.PI * 2 : c.of === 'jam' ? (u - 0.5) * 0.16 : 0;
}

export class ConeColumns {
  private batches = new Map<string, Batch>();
  private frame = 0;
  private now = new Map<Batch, Set<number>>();
  private near = new Map<Batch, Obstacle>();
  /** this frame's cone column lanes (`col:k`) whose first cone is still ahead, and each lane's nearest later cone ahead */
  private firsts = new Set<string>();
  /** how far ahead of the bikes (m) a cone must be to take its lane's number once the first is gone */
  static readonly HEIR_AHEAD = 12;
  private heirs = new Map<string, Obstacle>();
  /** Whether a batched piece's number was floated last frame (for checks). */
  labelled(id: number): boolean {
    return this.labelsSeen.has(id) && !!this.labels.get(id)?.sprite.visible;
  }
  /** Whether a column cone carries its lane's number this frame (its first being gone): for the lit ranking. */
  carries(o: Obstacle): boolean {
    return !!o.cone && o.cone.of === 'cones' && o.cone.i > 0 && !this.firsts.has(`${o.cone.col}:${o.cone.k}`) && this.heirs.get(`${o.cone.col}:${o.cone.k}`) === o;
  }
  private m = new THREE.Matrix4();
  private n = new THREE.Matrix3();
  private v = new THREE.Vector3();

  /**
   * @param parent where the batches hang (the obstacles' group, drawn in the scene and the reflection)
   * @param material the obstacles' material for a slot (the accent: the column number's)
   * @param model the model a piece wears
   * @param mark marks a new batch for the near fade
   */
  constructor(
    private parent: THREE.Object3D,
    private material: (slot: Slot) => THREE.Material,
    private model: (o: Obstacle) => Model,
    private mark: (o: THREE.Object3D) => void,
  ) {}

  /** Whether the obstacles' visuals leave this one to the batches: every piece of a column but the first of its lane. */
  static batched(o: Obstacle): boolean {
    // (a market's stalls all: their number floats over the first row's from here)
    return !!o.cone && (o.cone.i > 0 || o.cone.of === 'market');
  }

  /**
   * Draw this frame's column cones (those `batched` picks from `obstacles`) `dist` along, each lane's batch where
   * `place` puts its nearest cone, at `scale` (as an obstacle visual of a cone is scaled).
   */
  update(
    obstacles: readonly Obstacle[], dist: number, place: (o: Obstacle) => { x: number; y: number; hidden?: boolean }, scale: (m: Model) => THREE.Vector3,
    litTarget: (o: Obstacle) => number = () => 0, dt = 0,
  ): void {
    this.frame++;
    this.labelsSeen.clear();
    const now = this.now;
    for (const set of now.values()) set.clear();
    const near = this.near;
    near.clear();
    // A cone column's number floats over each lane's first cone (drawn as any obstacle's, obstacles.ts); once that one
    // is gone (smashed, or behind the bikes), the nearest cone left in its lane carries it, so a cone left alone in the
    // road still shows its number (Ed, 2026-12-14: "I see some obstacles without numbers above ... a lone cone").
    const firsts = this.firsts;
    const heirs = this.heirs;
    firsts.clear();
    heirs.clear();
    for (const o of obstacles) {
      if (o.cone?.of !== 'cones' || o.d < dist) continue;
      const lane = `${o.cone.col}:${o.cone.k}`;
      if (o.cone.i === 0) firsts.add(lane);
      // (not one about to be ploughed: its number would sit in front of the camera all the way down the column)
      else if (o.d >= dist + ConeColumns.HEIR_AHEAD && (!heirs.has(lane) || o.d < heirs.get(lane)!.d)) heirs.set(lane, o);
    }
    for (const o of obstacles) {
      if (!ConeColumns.batched(o)) continue;
      const c = o.cone!;
      const model = this.model(o);
      // (a batch for each model a column or market uses, across all its lanes)
      const key = `${c.col}:${this.idOf(model)}`;
      let b = this.batches.get(key);
      if (!b) {
        b = this.make(model, o.d, o.lane, 16);
        this.batches.set(key, b);
      }
      b.seen = this.frame;
      if (!b.shown.has(o.id) && !b.slots.has(o.id)) {
        if (b.used >= b.cap) this.grow(b, b.cap * 2);
        b.slots.set(o.id, b.used++);
        this.put(b, b.slots.get(o.id)!, o.d, turnOf(o), (o.lane - b.lane) * tuning.laneWidth + columnShift(o), columnTall(o));
        for (const { mesh, src } of b.meshes) mesh.geometry.setDrawRange(0, b.used * (src.index ? src.index.count : src.attributes.position.count));
        b.shown.add(o.id);
      }
      let set = now.get(b);
      if (!set) now.set(b, (set = new Set()));
      set.add(o.id);
      const first = near.get(b);
      if (!first || o.d < first.d) near.set(b, o);
      // A jam's or a platoon's pieces carry their own numbers (Ed, 2026-12-10): each its hologram, lit as any other's.
      const heir = c.of === 'cones' && !firsts.has(`${c.col}:${c.k}`) && heirs.get(`${c.col}:${c.k}`) === o;
      if (heir || c.of === 'jam' || c.of === 'platoon' || (c.of === 'market' && c.i === 0)) this.label(o, model, dist, place, scale(model), easeLit(this.labels.get(o.id)?.lit, litTarget(o), dt));
    }
    for (const [id, l] of this.labels) {
      if (this.labelsSeen.has(id)) continue;
      l.sprite.visible = false;
      this.spareLabels.push(l.sprite);
      this.labels.delete(id);
    }
    for (const [key, b] of this.batches) {
      if (b.seen !== this.frame) {
        this.free(b);
        this.batches.delete(key);
        now.delete(b);
        continue;
      }
      // (a cone not on the road this frame has been smashed, or ridden past: folded away)
      const here = now.get(b)!;
      for (const i of b.shown) {
        if (here.has(i)) continue;
        this.fold(b, b.slots.get(i)!);
        b.shown.delete(i);
      }
      const o = near.get(b)!;
      const at = place(o);
      // (place puts a piece where its shift takes it: the batch stands on its first lane's centre, each copy shifted from it)
      b.group.position.set(at.x - columnShift(o) - (o.lane - b.lane) * tuning.laneWidth, at.y, -(b.origin - dist));
      b.group.scale.copy(scale(b.model));
      b.group.visible = !at.hidden;
    }
  }

  private labels = new Map<number, { sprite: THREE.Sprite; text: string; danger: boolean; lit?: number }>();
  private labelsSeen = new Set<number>();
  private spareLabels: THREE.Sprite[] = [];

  /**
   * Float a batched piece's number over it, as an obstacle visual's (obstacles.ts placeLabel), in the hazard colour at
   * `litNow` of its strength (0 unlit) if it would harm you (by its place along its lane: obstacles.ts litTarget).
   */
  private label(o: Obstacle, model: Model, dist: number, place: (o: Obstacle) => { x: number; y: number; hidden?: boolean }, s: THREE.Vector3, litNow: number): void {
    const threat = litNow > LIT_FLOOR;
    this.labelsSeen.add(o.id);
    let l = this.labels.get(o.id);
    if (!l) {
      let sprite = this.spareLabels.pop();
      if (!sprite) {
        sprite = makeLabel(1.9);
        this.mark(sprite);
        this.parent.add(sprite);
      }
      l = { sprite, text: '', danger: false };
      this.labels.set(o.id, l);
    }
    const text = String(o.level);
    if (l.text !== text || l.danger !== threat) {
      l.text = text;
      l.danger = threat;
      const c = threat ? hazardHolo : livePrime(o.level);
      setHologram(l.sprite, text, c.baseColor, threat, c.holoRemap);
    }
    l.lit = litNow;
    if (threat) setHologramLit(l.sprite, litNow);
    const at = place(o);
    const top = drawnTop(model);
    const size = top > TALL_TOP ? 'tall' : 'small';
    const [w, h] = NUMBER_SIZE[size];
    l.sprite.position.set(at.x, at.y + top * s.y * columnTall(o) + NUMBER_ABOVE[size] * OBSTACLE_SCALE, -(o.d - dist));
    l.sprite.scale.set(w * NUMBER_SCALE * OBSTACLE_SCALE, h * NUMBER_SCALE * OBSTACLE_SCALE, 1);
    l.sprite.visible = !at.hidden;
  }

  /** How many column cones are drawn in batches now, and in how many batches (for tests and the perf notes). */
  stats(): { batches: number; cones: number } {
    let cones = 0;
    for (const b of this.batches.values()) cones += b.shown.size;
    return { batches: this.batches.size, cones };
  }

  private ids = new WeakMap<Model, number>();
  private nextModel = 0;
  private idOf(m: Model): number {
    let id = this.ids.get(m);
    if (id === undefined) this.ids.set(m, (id = ++this.nextModel));
    return id;
  }

  private make(model: Model, origin: number, lane: number, cap: number): Batch {
    const group = new THREE.Group();
    const meshes: Batch['meshes'] = [];
    for (const slot of BATCH_SLOTS) {
      const src = model.geos[slot];
      if (!src) continue;
      const mesh = new THREE.Mesh(this.room(src, cap), this.material(slot));
      // (it reaches far along the road and its copies move in and out of it: never culled by its box)
      mesh.frustumCulled = false;
      meshes.push({ slot, mesh, src });
      group.add(mesh);
    }
    this.mark(group);
    this.parent.add(group);
    return { group, model, meshes, origin, lane, cap, shown: new Set(), slots: new Map(), used: 0, seen: 0 };
  }

  /** A geometry with room for `cap` copies of `src`, every copy folded away (all its points at the origin). */
  private room(src: THREE.BufferGeometry, cap: number): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    const count = src.attributes.position.count;
    for (const [name, a] of Object.entries(src.attributes)) {
      const attr = a as THREE.BufferAttribute;
      const Arr = attr.array.constructor as new (n: number) => THREE.TypedArray;
      const out = new THREE.BufferAttribute(new Arr(count * attr.itemSize * cap), attr.itemSize, attr.normalized);
      out.setUsage(THREE.DynamicDrawUsage);
      g.setAttribute(name, out);
    }
    if (src.index) {
      const n = src.index.count;
      const big = count * cap > 65535;
      const idx = big ? new Uint32Array(n * cap) : new Uint16Array(n * cap);
      for (let c = 0; c < cap; c++) for (let j = 0; j < n; j++) idx[c * n + j] = src.index.getX(j) + c * count;
      g.setIndex(new THREE.BufferAttribute(idx, 1));
    }
    return g;
  }

  /** Make room for `cap` copies, keeping those drawn. */
  private grow(b: Batch, cap: number): void {
    for (const part of b.meshes) {
      const old = part.mesh.geometry;
      const g = this.room(part.src, cap);
      for (const name of Object.keys(old.attributes)) {
        (g.attributes[name].array as THREE.TypedArray).set(old.attributes[name].array as THREE.TypedArray);
      }
      g.setDrawRange(old.drawRange.start, old.drawRange.count);
      part.mesh.geometry = g;
      old.dispose();
    }
    b.cap = cap;
  }

  /** Copy the piece into place `i`, `d` along the road and `across` metres off its lane's centre, turned `turn` about its upright. */
  private put(b: Batch, i: number, d: number, turn: number, across: number, tall = 1): void {
    // (the batch is scaled as a piece's visual is: places along it are in model units; across, near enough)
    const along = -(d - b.origin) / OBSTACLE_SCALE;
    this.m.makeRotationY(turn).scale(this.v.set(1, tall, 1)).setPosition(across / OBSTACLE_SCALE, 0, along);
    this.n.getNormalMatrix(this.m);
    for (const { mesh, src } of b.meshes) {
      const count = src.attributes.position.count;
      for (const [name, a] of Object.entries(src.attributes)) {
        const from = a as THREE.BufferAttribute;
        const to = mesh.geometry.attributes[name] as THREE.BufferAttribute;
        const size = from.itemSize;
        const base = i * count;
        if (name === 'position' || name === 'normal') {
          for (let j = 0; j < count; j++) {
            this.v.fromBufferAttribute(from, j);
            if (name === 'position') this.v.applyMatrix4(this.m);
            else this.v.applyMatrix3(this.n).normalize();
            to.setXYZ(base + j, this.v.x, this.v.y, this.v.z);
          }
        } else (to.array as THREE.TypedArray).set(from.array as THREE.TypedArray, base * size);
        to.needsUpdate = true;
      }
    }
  }

  /** Fold copy `i` away: every point of it at the origin, so it draws nothing. */
  private fold(b: Batch, i: number): void {
    for (const { mesh, src } of b.meshes) {
      const count = src.attributes.position.count;
      const pos = mesh.geometry.attributes.position as THREE.BufferAttribute;
      (pos.array as THREE.TypedArray).fill(0, i * count * 3, (i + 1) * count * 3);
      pos.needsUpdate = true;
    }
  }

  private free(b: Batch): void {
    for (const { mesh } of b.meshes) mesh.geometry.dispose();
    this.parent.remove(b.group);
  }

  /** Let every batch go (a new run, or the view reset). */
  clear(): void {
    for (const b of this.batches.values()) this.free(b);
    this.batches.clear();
    for (const l of this.labels.values()) {
      l.sprite.visible = false;
      this.spareLabels.push(l.sprite);
    }
    this.labels.clear();
  }
}
