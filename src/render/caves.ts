/**
 * The caves drawn (Ed, 2026-12-22): the rock of caveRock.ts, near black, hiding whatever is behind it, "with just a few curvy
 * lines": dim violet ones along the walls, a bright pale one round every opening, a softer one on each rock arch's crest. The
 * lines are the solid's own: contours of numbers it gives at every point (CaveRock.lines), so they part and join as it does.
 *
 * Tiles (caveMesh.ts) are built in a worker ahead of sight, uploaded once, never changed, and dropped behind the camera. All of
 * them lie in one mesh, a draw call; past them a second closes the view with dark ground and dark rock. One program for both.
 */
import * as THREE from 'three';
import CaveWorker from './caves.worker?worker&inline';
import { caveWork, type CaveBuilt, type CaveJob } from './caves.worker';
import { TILE, type CaveTile } from './caveMesh';
import type { CaveRoad, CaveSettings } from './caveRock';

/** Rock is built this far ahead, and dark from CAVE_FAR, so none is seen to come. Roads must be laid CAVE_REACH and a tile further than CAVE_BUILT. */
export const CAVE_BUILT = 1040;
export const CAVE_FAR = 900;
const BEHIND = 170;
/** room for this many points and corners at once */
const POINTS = 220_000;
const CORNERS = 1_250_000;

/** how it looks: how many lines from floor to roof, and how bright each sort is */
export const CAVE_LOOK = { lines: 8, line: 0.5, rim: 1, crest: 0.6, rock: 1.3 };

const VERT = /* glsl */ `
#define TWIST_SURFACE
attribute vec4 aFace;
attribute vec4 aLine;
varying vec4 vLine;
varying vec4 vFace;
varying float vDown, vFar;
void main() {
  vLine = aLine;
  vFace = aFace;
  vDown = -position.y;
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  vFar = length(mvPosition.xyz);
  gl_Position = projectionMatrix * mvPosition;
}
`;
const FRAG = /* glsl */ `
uniform float uLines, uLine, uRim, uCrest, uRock, uPx;
varying vec4 vLine;
varying vec4 vFace;
varying float vDown, vFar;
// how much of a line half as wide as w pixels there is, d pixels from its middle
float ink(float d, float w) { return 1.0 - smoothstep(max(0.0, w - 0.7), w + 0.7, d); }
void main() {
  bool ground = vLine.x < -0.5;
  float fog = pow(max(0.0, 1.0 - vFar / ${CAVE_FAR.toFixed(1)}), 1.3);
  vec3 n = normalize(vFace.xyz);
  float open = vFace.w;
  float round_ = clamp(vLine.x, 0.0, 1.0);
  // the rock: near black, a little of the sky's violet high on the walls of an open cave
  float up = sin(round_ * 1.5708);
  float v = ground ? 0.16 : (0.06 + mix(0.1, 0.85, open) * up * up) * (0.72 + 0.28 * n.x) ;
  vec3 col = (vec3(0.0021, 0.0018, 0.0050) + vec3(0.0140, 0.0095, 0.0560) * v * 1.25 * fog) * uRock;
  // (widths in the screen's pixels: a line is never lost far off, and grows as it nears)
  float near = uPx / max(vFar, 1.0);
  // along the walls
  float t = vLine.x * uLines;
  float ft = max(fwidth(t), 1e-6);
  if (!ground) {
    // (one at each whole number but the last, straight overhead, where the two sides meet)
    float d = t > uLines - 0.5 ? 1e3 : abs(fract(t + 0.5) - 0.5) / ft;
    // (none where they would run together, far off or edge on, nor where the rock hardly turns and one would spread)
    float w = min(1.5, 0.45 + 0.05 * near) ;
    float k = ink(d, w) * (1.0 - smoothstep(0.25, 0.6, ft)) * smoothstep(0.012, 0.05, vLine.x);
    col += vec3(0.254, 0.188, 1.0) * k * uLine * fog;
    // an arch's crest
    float fc = max(fwidth(vLine.z), 1e-6);
    float c = ink(abs(vLine.z) / fc, min(2.4, 0.7 + 0.08 * near)) * vLine.w * step(abs(vLine.z), 12.0) * (1.0 - smoothstep(6.0, 14.0, fc));
    col += vec3(0.305, 0.223, 1.0) * c * uCrest * fog;
  }
  // the edge of every opening, on the wall below it and on the ground round it
  float e = ground ? vLine.y : vDown;
  float r = ink(abs(e) / max(fwidth(e), 1e-6), min(3.0, 1.1 + 0.14 * near)) * (1.0 - smoothstep(2.0, 6.0, e)) * (1.0 - smoothstep(1.2, 4.0, fwidth(e)));
  col = mix(col, vec3(0.745, 0.617, 1.0) * uRim, r * sqrt(fog) * min(1.0, uRim * 4.0));
  gl_FragColor = vec4(col, 1.0);
  if (any(isnan(gl_FragColor)) || any(isinf(gl_FragColor))) gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);
}
`;

/** Free room in a buffer, first fit; what is given back joins its neighbours. */
export class Room {
  private free: { at: number; size: number }[];
  constructor(readonly size: number) { this.free = [{ at: 0, size }]; }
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

interface Placed { points: number; pointCount: number; corners: number; cornerCount: number }
const KEY = 1 << 20;
const keyOf = (ix: number, iz: number) => (ix + KEY / 2) * KEY + (iz + KEY / 2);

export class Caves {
  readonly group = new THREE.Group();
  readonly material: THREE.ShaderMaterial;
  private readonly rock: THREE.Mesh;
  private readonly beyond: THREE.Mesh;
  private readonly at: { position: THREE.BufferAttribute; aFace: THREE.BufferAttribute; aLine: THREE.BufferAttribute; index: THREE.BufferAttribute };
  private points = new Room(POINTS);
  private corners = new Room(CORNERS);
  private readonly tiles = new Map<number, Placed>();
  private readonly asked = new Set<number>();
  private readonly ready: CaveTile[] = [];
  /** tiles still wanted, nearest last */
  private readonly want: { ix: number; iz: number; far: number }[] = [];
  private turn = 0;
  private x = NaN;
  private z = NaN;
  private readonly post: (job: CaveJob) => void;
  /** for the readout */
  readonly stats = { tiles: 0, triangles: 0, built: 0, ms: 0, slowest: 0, full: 0 };

  constructor() {
    this.material = new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG,
      uniforms: { uLines: { value: 0 }, uLine: { value: 0 }, uRim: { value: 0 }, uCrest: { value: 0 }, uRock: { value: 0 }, uPx: { value: 900 } },
    });
    const g = new THREE.BufferGeometry();
    const attr = (a: THREE.TypedArray, n: number, normalised = false) => new THREE.BufferAttribute(a, n, normalised).setUsage(THREE.DynamicDrawUsage) as THREE.BufferAttribute;
    this.at = { position: attr(new Float32Array(POINTS * 3), 3), aFace: attr(new Int8Array(POINTS * 4), 4, true), aLine: attr(new Float32Array(POINTS * 4), 4), index: attr(new Uint32Array(CORNERS), 1) };
    g.setAttribute('position', this.at.position);
    g.setAttribute('aFace', this.at.aFace);
    g.setAttribute('aLine', this.at.aLine);
    g.setIndex(this.at.index);
    g.setDrawRange(0, 0);
    this.rock = new THREE.Mesh(g, this.material);
    this.rock.name = 'caves';
    this.beyond = new THREE.Mesh(beyondGeometry(), this.material);
    this.beyond.name = 'caves beyond';
    for (const m of [this.rock, this.beyond]) { m.frustumCulled = false; this.group.add(m); }
    // (the nearer rock first: it hides the rest)
    this.rock.renderOrder = -2;
    this.beyond.renderOrder = -1;
    const got = (b: CaveBuilt) => this.receive(b);
    let post: (job: CaveJob) => void;
    const inline = () => { const work = caveWork(got); return (job: CaveJob) => { if (job.do === 'build') setTimeout(() => work(job), 0); else work(job); }; };
    // Every job so far that shapes the rock, should the worker fail and the page have to take over from it.
    const said: CaveJob[] = [];
    try {
      const w = new CaveWorker();
      w.onmessage = ({ data }: MessageEvent<CaveBuilt>) => got(data);
      w.onerror = () => {
        w.terminate();
        post = inline();
        for (const j of said) post(j);
        this.asked.clear();
        this.x = NaN;
      };
      post = (job) => w.postMessage(job);
    } catch {
      post = inline();
    }
    this.post = (job) => {
      if (job.do === 'start') said.length = 0;
      if (job.do !== 'build') said.push(job);
      post(job);
    };
  }

  /** Begin again: other settings, or another ride. */
  start(settings: CaveSettings, seed: number): void {
    this.turn++;
    this.post({ do: 'start', settings, seed });
    this.at.index.array.fill(0);
    this.at.index.needsUpdate = true;
    this.points = new Room(POINTS);
    this.corners = new Room(CORNERS);
    this.tiles.clear();
    this.asked.clear();
    this.ready.length = this.want.length = 0;
    this.x = NaN;
    Object.assign(this.stats, { tiles: 0, triangles: 0, built: 0, ms: 0, slowest: 0, full: 0 });
  }
  /** A road, before it is within CAVE_BUILT, CAVE_REACH and a tile of the camera; and one wholly behind it. */
  lay(road: CaveRoad): void { this.post({ do: 'lay', road }); }
  forget(id: number): void { this.post({ do: 'forget', id }); }

  /** Whether all the rock wanted here is in. */
  get whole(): boolean { return !this.want.length && !this.asked.size && !this.ready.length; }

  /** Each frame: the camera's place, the way it looks along the ground (a unit), and the height of the picture in pixels over twice the tangent of half its angle. */
  update(x: number, z: number, hx: number, hz: number, px: number): void {
    const u = this.material.uniforms;
    u.uLines.value = CAVE_LOOK.lines;
    u.uLine.value = CAVE_LOOK.line;
    u.uRim.value = CAVE_LOOK.rim;
    u.uCrest.value = CAVE_LOOK.crest;
    u.uRock.value = CAVE_LOOK.rock;
    u.uPx.value = px;
    this.beyond.position.set(x, 0, z);
    // (the list is made again every 20 m)
    if (!(Math.hypot(x - this.x, z - this.z) < 20)) this.look(x, z, hx, hz);
    // one tile to the card a frame, more only while there is catching up to do
    for (let n = this.ready.length > 12 ? this.ready.length : 1; n > 0 && this.ready.length; n--) this.place(this.ready.shift()!);
    this.ask();
  }

  /** Keep a few tiles in hand, the nearest first. */
  private ask(): void {
    while (this.asked.size < 6 && this.want.length) {
      const t = this.want.pop()!;
      this.asked.add(keyOf(t.ix, t.iz));
      this.post({ do: 'build', turn: this.turn, ix: t.ix, iz: t.iz });
    }
  }

  private look(x: number, z: number, hx: number, hz: number): void {
    this.x = x;
    this.z = z;
    // (how far a tile's middle is ahead of the camera, and from it)
    const along = (ix: number, iz: number) => ((ix + 0.5) * TILE - x) * hx + ((iz + 0.5) * TILE - z) * hz;
    const away = (ix: number, iz: number) => Math.hypot((ix + 0.5) * TILE - x, (iz + 0.5) * TILE - z);
    const keep = (ix: number, iz: number, more: number) => along(ix, iz) > -BEHIND - more && away(ix, iz) < CAVE_BUILT + more;
    for (const [key, p] of this.tiles) {
      const ix = Math.floor(key / KEY) - KEY / 2, iz = (key % KEY) - KEY / 2;
      if (!keep(ix, iz, TILE)) this.drop(key, p);
    }
    this.want.length = 0;
    const r = Math.ceil(CAVE_BUILT / TILE), cx = Math.floor(x / TILE), cz = Math.floor(z / TILE);
    for (let ix = cx - r; ix <= cx + r; ix++) for (let iz = cz - r; iz <= cz + r; iz++) {
      const key = keyOf(ix, iz);
      if (keep(ix, iz, 0) && !this.tiles.has(key) && !this.asked.has(key) && !this.ready.some((t) => t.ix === ix && t.iz === iz)) this.want.push({ ix, iz, far: away(ix, iz) });
    }
    this.want.sort((a, b) => b.far - a.far);
  }

  private receive(b: CaveBuilt): void {
    if (b.turn !== this.turn) return;
    this.asked.delete(keyOf(b.tile.ix, b.tile.iz));
    this.ready.push(b.tile);
    this.stats.built++;
    this.stats.ms += b.ms;
    this.stats.slowest = Math.max(this.stats.slowest, b.ms);
    this.ask();
  }

  private place(t: CaveTile): void {
    const n = t.position.length / 3, m = t.index.length;
    const points = this.points.take(n), corners = this.corners.take(m);
    if (points < 0 || corners < 0) {
      if (points >= 0) this.points.give(points, n);
      if (corners >= 0) this.corners.give(corners, m);
      this.stats.full++;
      return;
    }
    const put = (a: THREE.BufferAttribute, from: ArrayLike<number>, at: number) => { (a.array as Float32Array).set(from, at); a.addUpdateRange(at, from.length); a.needsUpdate = true; };
    put(this.at.position, t.position, points * 3);
    put(this.at.aFace, t.normal, points * 4);
    put(this.at.aLine, t.line, points * 4);
    for (let i = 0; i < m; i++) t.index[i] += points;
    put(this.at.index, t.index, corners);
    this.tiles.set(keyOf(t.ix, t.iz), { points, pointCount: n, corners, cornerCount: m });
    this.stats.tiles = this.tiles.size;
    this.stats.triangles += m / 3;
    this.rock.geometry.setDrawRange(0, this.corners.used);
  }

  private drop(key: number, p: Placed): void {
    (this.at.index.array as Uint32Array).fill(0, p.corners, p.corners + p.cornerCount);
    this.at.index.addUpdateRange(p.corners, p.cornerCount);
    this.at.index.needsUpdate = true;
    this.points.give(p.points, p.pointCount);
    this.corners.give(p.corners, p.cornerCount);
    this.tiles.delete(key);
    this.stats.tiles = this.tiles.size;
    this.stats.triangles -= p.cornerCount / 3;
    this.rock.geometry.setDrawRange(0, this.corners.used);
  }
}

/** What is past the rock built, all of it further than CAVE_FAR and so dark: the ground going on to the horizon, and rock below it. */
function beyondGeometry(): THREE.BufferGeometry {
  const pos: number[] = [], face: number[] = [], line: number[] = [], idx: number[] = [];
  const N = 40, near = CAVE_FAR + 5, far = 6000;
  for (let i = 0; i <= N; i++) {
    const a = (i / N) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
    pos.push(c * near, 0, s * near, c * far, 0, s * far, c * near, -600, s * near);
    for (let k = 0; k < 3; k++) { face.push(0, 1, 0, 0); line.push(-1, 40, 1e3, 0); }
    const v = i * 3;
    if (i < N) idx.push(v, v + 3, v + 1, v + 1, v + 3, v + 4, v, v + 2, v + 3, v + 3, v + 2, v + 5);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aFace', new THREE.Float32BufferAttribute(face, 4));
  g.setAttribute('aLine', new THREE.Float32BufferAttribute(line, 4));
  g.setIndex(idx);
  return g;
}
