/**
 * The clouds that stand by themselves, ready made (Ed, 2026-12-22: "I think the scattered clouds don't look cloud-shaped enough"):
 * a few heaped clouds, each a solid of its own, and a disc. cloudSolid.ts says where one stands, how large and which way
 * round; a point is in it if it is in its form, turned and scaled; and its mesh is the form's, made once from that same solid.
 *
 * A heap is what a small fair-weather cloud is: round lobes heaped on a flat base, the biggest near the middle and small ones at its
 * ends, and more over those; wider than tall; some with a wisp beside them. Its outline is the lobes' own, round against
 * the sky with a crease where two meet, so it is meshed lobe by lobe: each a ball cut off at the base, less whatever of it lies inside
 * another. Two sets: `near`, with many lobes, for beside a road, and `far`, with few.
 *
 * A form's own space: half as wide as 1 along x, y up from its base at 0. Pure.
 */
import { caveHash } from './caveRock';

export interface Lobe { x: number; y: number; z: number; r: number }
export interface FormMesh {
  position: Float32Array;
  normal: Float32Array;
  /** how open to the sky it is: +x, -x, +y, -y, +z, -z, 0 to 1 (cloudMesh.ts) */
  open: Float32Array;
  index: Uint32Array;
}
export interface CloudForm {
  /** how far into it a point is, about, in its own space: below 0 outside */
  field(x: number, y: number, z: number): number;
  /** its furthest reach: across (from its middle, on the plan), and up and down */
  across: number;
  top: number;
  low: number;
  readonly mesh: FormMesh;
}
/** metres half a form's width stands for where how open it is to the sky is felt for: a middling cloud's */
const USUAL = 45;
const FEEL = [15 / USUAL, 40 / USUAL] as const;

/** Points gathered into a mesh, each with its openness from the solid. */
class Making {
  private readonly pos: number[] = [];
  private readonly nor: number[] = [];
  private readonly ope: number[] = [];
  readonly index: number[] = [];
  constructor(private readonly form: Pick<CloudForm, 'field'>) {}
  point(x: number, y: number, z: number, nx: number, ny: number, nz: number): number {
    this.pos.push(x, y, z);
    this.nor.push(nx, ny, nz);
    const open = (v: number, r: number) => { const q = Math.max(0, Math.min(1, (-v + r * 0.75) / (r * 1.1))); return q * q * (3 - 2 * q); };
    for (let d = 0; d < 6; d++) {
      const g = d & 1 ? -1 : 1, on = (r: number) => open(this.form.field(x + (d < 2 ? g * r : 0), y + (d >> 1 === 1 ? g * r : 0), z + (d > 3 ? g * r : 0)), r);
      this.ope.push(0.6 * on(FEEL[0]) + 0.4 * on(FEEL[1]));
    }
    return this.pos.length / 3 - 1;
  }
  at(v: number): [number, number, number] { return [this.pos[v * 3], this.pos[v * 3 + 1], this.pos[v * 3 + 2]]; }
  /** the mesh, of the points still used */
  done(): FormMesh {
    const to = new Map<number, number>(), pick = (a: number[], n: number) => Float32Array.from([...to.keys()].flatMap((v) => a.slice(v * n, v * n + n)));
    for (const v of this.index) if (!to.has(v)) to.set(v, to.size);
    return { position: pick(this.pos, 3), normal: pick(this.nor, 3), open: pick(this.ope, 6), index: Uint32Array.from(this.index.map((v) => to.get(v)!)) };
  }
}

export class Heap implements CloudForm {
  readonly across: number;
  readonly top: number;
  readonly low = 0;
  private made?: FormMesh;
  /** `round`: points round a lobe as large as half the cloud */
  constructor(readonly lobes: readonly Lobe[], private readonly round: number) {
    this.across = Math.max(...lobes.map((l) => Math.hypot(l.x, l.z) + l.r));
    this.top = Math.max(...lobes.map((l) => l.y + l.r));
  }
  field(x: number, y: number, z: number): number {
    let f = -9;
    for (const l of this.lobes) f = Math.max(f, l.r - Math.sqrt((x - l.x) ** 2 + (y - l.y) ** 2 + (z - l.z) ** 2));
    return Math.min(f, y);
  }
  get mesh(): FormMesh {
    if (this.made) return this.made;
    const m = new Making(this);
    this.lobes.forEach((l, n) => {
      const R = Math.max(6, Math.round(this.round * Math.sqrt(l.r / 0.5)));
      // (each lobe's own base a hair over the last one's: where two overlap neither flickers through the other)
      const base = n * 0.0011, low = Math.asin(Math.max(-1, Math.min(0.95, (base - l.y) / l.r))), cut = l.y - l.r < base;
      const J = Math.max(2, Math.round(((Math.PI / 2 - low) / (Math.PI * 2)) * R)), rows: number[][] = [];
      const put = (a: number, e: number) => { const nx = Math.cos(a) * Math.cos(e), ny = Math.sin(e), nz = Math.sin(a) * Math.cos(e); return m.point(l.x + nx * l.r, l.y + ny * l.r, l.z + nz * l.r, nx, ny, nz); };
      for (let j = cut ? 0 : 1; j < J; j++) rows.push(Array.from({ length: R }, (_, i) => put(-((i + (j % 2) / 2) / R) * Math.PI * 2, low + ((Math.PI / 2 - low) * j) / J)));
      // What lies inside one other lobe, all of it, is never seen, and is left out: a ball holds whatever three points of it hold. Well
      // inside, as the other's own mesh is flat-sided and lies a little within its ball; and of two bases that overlap only the later gives way.
      const tri = (a: number, b: number, c: number, flat = false) => {
        const p = [a, b, c].map((v) => m.at(v));
        if (!this.lobes.some((o, k) => (flat ? k < n : k !== n) && p.every((q) => (q[0] - o.x) ** 2 + (q[1] - o.y) ** 2 + (q[2] - o.z) ** 2 < (o.r * 0.94) ** 2))) m.index.push(a, b, c);
      };
      for (let j = 1; j < rows.length; j++) for (let i = 0; i < R; i++) {
        const a = rows[j - 1], b = rows[j], k = (i + 1) % R, odd = (j + (cut ? 0 : 1)) % 2;
        if (odd) { tri(a[i], a[k], b[i]); tri(a[k], b[k], b[i]); } else { tri(a[i], a[k], b[k]); tri(a[i], b[k], b[i]); }
      }
      const top = put(0, Math.PI / 2), last = rows[rows.length - 1];
      for (let i = 0; i < R; i++) tri(last[i], last[(i + 1) % R], top);
      const foot = cut ? rows[0].map((v) => { const p = m.at(v); return m.point(p[0], base, p[2], 0, -1, 0); }) : rows[0], mid = cut ? m.point(l.x, base, l.z, 0, -1, 0) : put(0, -Math.PI / 2);
      for (let i = 0; i < R; i++) tri(foot[(i + 1) % R], foot[i], mid, cut);
    });
    return (this.made = m.done());
  }
}

/** a smooth lens, a hint fuller above than below: one of a stack of discs */
class Disc implements CloudForm {
  readonly across = 1;
  readonly top = 1;
  readonly low = -0.8;
  private made?: FormMesh;
  constructor(private readonly round: number, private readonly rows: number) {}
  field(x: number, y: number, z: number): number { return 1 - Math.sqrt(x * x + (y / (y > 0 ? 1 : 0.8)) ** 2 + z * z); }
  get mesh(): FormMesh {
    if (this.made) return this.made;
    const m = new Making(this), { round, rows } = this, ring: number[][] = [];
    // (its rows close together at its edge, where it turns)
    for (let j = -rows + 1; j < rows; j++) {
      const e = Math.sign(j) * (Math.PI / 2) * (Math.abs(j) / rows) ** 1.6, s = j > 0 ? 1 : 0.8, ny = Math.sin(e) / s, l = Math.hypot(Math.cos(e), ny);
      ring.push(Array.from({ length: round }, (_, i) => { const a = -((i + (Math.abs(j) % 2) / 2) / round) * Math.PI * 2, c = Math.cos(a), k = Math.sin(a); return m.point(c * Math.cos(e), Math.sin(e) * s, k * Math.cos(e), (c * Math.cos(e)) / l, ny / l, (k * Math.cos(e)) / l); }));
    }
    for (let j = 1; j < ring.length; j++) for (let i = 0; i < round; i++) {
      const a = ring[j - 1], b = ring[j], k = (i + 1) % round;
      if (Math.abs(j - rows + 1) % 2) m.index.push(a[i], a[k], b[i], a[k], b[k], b[i]); else m.index.push(a[i], a[k], b[k], a[i], b[k], b[i]);
    }
    const top = m.point(0, 1, 0, 0, 1, 0), low = m.point(0, -0.8, 0, 0, -1, 0), last = ring[ring.length - 1];
    for (let i = 0; i < round; i++) m.index.push(last[i], last[(i + 1) % round], top, ring[0][(i + 1) % round], ring[0][i], low);
    return (this.made = m.done());
  }
}

/**
 * Lobes heaped as a cloud's are, a cloud from every side: from below and from its ends as well as from its face (Ed's reviewers,
 * 2026-12-23: one seen from an end was "a bunch of balls"; scripts/cloud-forms-sheet.cjs shows each from all four). An oval of low lobes,
 * each well into the next, is its base; on it a head, and shoulders all round it, less and less to the ends; `more` puts small ones over them.
 */
function heaped(seed: number, tall: number, lean: number, more: number, wisps: readonly (readonly [number, number])[]): Lobe[] {
  const h = (n: number) => caveHash(seed, n), off = (n: number, by: number) => (h(n) - 0.5) * 2 * by, out: Lobe[] = [];
  const add = (x: number, y: number, z: number, r: number) => { const q = Math.min(r, 1 - Math.abs(x)); if (q > 0.05) out.push({ x, y, z, r: q }); };
  const head = tall * (0.47 + 0.05 * h(1)), deep = 0.33 + 0.07 * h(3);
  add(lean, tall - head, off(2, 0.05), head);
  // the base: the middle, and round it an oval, its lobes of many sizes and each more than half into its neighbours
  for (const s of [-1, 1]) add(s * 0.3, tall * 0.05, 0, 0.42);
  const round = 9, turn = h(4);
  for (let i = 0; i < round; i++) {
    const a = ((i + turn + off(5 + i, 0.16)) / round) * Math.PI * 2, c = Math.cos(a), r = 0.25 + 0.1 * h(15 + i);
    // (the smaller towards the ends)
    const q = r * (1 - 0.18 * Math.abs(c)) * (0.85 + 0.2 * tall);
    add(c * (0.63 + 0.03 * h(25 + i)), q * (0.12 + 0.3 * h(35 + i)), Math.sin(a) * deep, q);
  }
  // the shoulders: one to each side, one higher than the other, and one before and one behind
  for (const s of [-1, 1]) {
    const r = tall * (s * lean > 0 ? 0.35 : 0.41) * (0.94 + 0.2 * h(50 + s)), x = lean + s * (head * 0.66 + r * 0.46);
    add(x, r * (0.55 + 0.35 * h(53 + s)), off(56 + s, 0.1), r);
    const b = Math.min(0.4, tall * (0.37 + 0.06 * h(59 + s)));
    add(lean * 0.8 + off(62 + s, 0.2), tall * (0.2 + 0.16 * h(65 + s)), s * (head * 0.5 + b * 0.42), b);
    // the end, small and low
    const e = 0.15 + 0.06 * h(68 + s);
    add(s * (1 - e), e * 0.4, off(71 + s, 0.09), e);
  }
  const big = out.slice();
  for (let i = 0; i < more; i++) {
    const b = big[i % big.length], a = h(80 + i) * Math.PI * 2, up = 0.25 + 0.65 * h(100 + i), c = Math.sqrt(1 - up * up), r = b.r * (0.34 + 0.2 * h(120 + i));
    add(b.x + Math.cos(a) * c * b.r * 0.8, b.y + up * b.r * 0.8, b.z + Math.sin(a) * c * b.r * 0.8, r);
  }
  wisps.forEach(([x, r], i) => { for (const [k, q] of [[-0.9, 0.7], [0, 1], [1, 0.62]]) out.push({ x: x + k * r, y: r * 0.35, z: off(140 + i, 0.2), r: r * q }); });
  return out;
}
/** the clouds' own shapes: how tall for half its width, how far its head is off its middle, and its wisps (where, how large) */
const SHAPES: [number, number, number, [number, number][]][] = [
  [11, 0.78, -0.12, []], [23, 0.94, 0.16, [[1.3, 0.1]]], [37, 0.66, 0.24, []], [41, 0.86, -0.22, [[-1.32, 0.12], [1.24, 0.07]]], [59, 1.02, 0.04, []], [67, 0.7, -0.3, [[1.28, 0.09]]], [83, 0.84, 0.1, []],
];
export const HEAPS: Record<'near' | 'far', readonly CloudForm[]> = {
  near: SHAPES.map(([seed, tall, lean, wisps]) => new Heap(heaped(seed, tall, lean, 7, wisps), 18)),
  far: SHAPES.map(([seed, tall, lean]) => new Heap(heaped(seed, tall, lean, 0, []), 12)),
};
export const DISCS: Record<'near' | 'far', CloudForm> = { near: new Disc(32, 3), far: new Disc(24, 2) };
