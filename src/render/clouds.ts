/**
 * The clouds drawn (Ed, 2026-12-22: "it would be cool to have clouds in the upper level that have the same kind of vibe"): the
 * solid of cloudSolid.ts in about nine flat tones of the live palette (cloudColours.ts), deep and cool in the folds, warm and
 * bright where light comes through a thin edge. The light is the whole sky's (cloudLight.ts); a stroke of distant
 * lightning lights cloud from where it is, in the same tones.
 *
 * Tiles (cloudMesh.ts) are built in a worker ahead of sight, uploaded once, never changed, and dropped behind the camera, as
 * the caves' are. All lie in one mesh, drawn twice with one program: its depth first, then its colour, so that far cloud
 * can fade into the very sky behind it (mountains, aurora and all) with no cloud showing through another.
 */
import * as THREE from 'three';
import CloudWorker from './clouds.worker?worker&inline';
import { Room } from './caves';
import type { CaveRoad } from './caveRock';
import { CLOUD_LOOK, skyUniforms, STRIKES, TONES_GLSL } from './cloudLight';
import { CLOUD_TILE, type CloudTile } from './cloudMesh';
import { CloudSolid, type CloudSettings, type Front } from './cloudSolid';
import { CLOUD_BUILT, CLOUD_FAR, cloudWanted } from './cloudView';
import { cloudWork, type CloudBuilt, type CloudJob } from './clouds.worker';

/** room for this many points and corners at once */
const POINTS = 170_000;
const CORNERS = 960_000;

const VERT = /* glsl */ `
#define TWIST_SURFACE
attribute vec4 aFace;
attribute vec4 aOpenA, aOpenB;
uniform vec4 uGlow[${STRIKES * 2}];
uniform vec3 uSun, uMoon;
varying vec3 vPos, vFace;
varying vec4 vOpen; // towards the way it faces, the sun and the moon; lit by lightning
varying float vFar;
// how open to the sky it is one way
float openTo(vec3 d) {
  vec3 a = abs(d);
  vec3 o = vec3(d.x > 0.0 ? aOpenA.x : aOpenA.y, d.y > 0.0 ? aOpenA.z : aOpenA.w, d.z > 0.0 ? aOpenB.x : aOpenB.y);
  return dot(a, o) / (a.x + a.y + a.z + 1e-4);
}
void main() {
  vPos = position;
  vFace = aFace.xyz;
  float lit = 0.0;
  for (int i = 0; i < ${STRIKES * 2}; i++) {
    if (uGlow[i].w < 0.002) continue;
    vec3 to = uGlow[i].xyz - position;
    float g = dot(to, to);
    lit += uGlow[i].w / (1.0 + g / 3200.0) * (0.35 + 0.65 * openTo(to / sqrt(g + 1.0)));
  }
  vOpen = vec4(openTo(aFace.xyz), openTo(uSun), openTo(uMoon), lit);
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  vFar = length(mvPosition.xyz);
  gl_Position = projectionMatrix * mvPosition;
}
`;
const FRAG = /* glsl */ `
uniform vec4 uLight;
uniform vec3 uSun, uMoon, uAurora;
uniform float uFolds, uBright, uBelow, uBeat;
varying vec3 vPos, vFace;
varying vec4 vOpen;
varying float vFar;
${TONES_GLSL}
// the slope of small rounded folds, the solid's own shape gone on at a smaller size
vec3 folds(vec3 p, float k, out float deep) {
  const mat3 R = mat3(0.80, 0.36, -0.48, -0.60, 0.48, -0.64, 0.0, 0.80, 0.60);
  vec3 u = R * p * k + 0.6 * sin(p.zxy * k * 0.7 + vec3(0.0, 2.0, 4.0));
  // (as |sin| is, rounded where it would crease: a crease this small reads as broken glass)
  vec3 s = sin(u), a = sqrt(s * s + 0.09);
  deep = dot(a, vec3(0.333));
  return (s * cos(u) / a) * R;
}
void main() {
  float there = 1.0 - smoothstep(${(CLOUD_FAR * 0.5).toFixed(1)}, ${CLOUD_FAR.toFixed(1)}, vFar);
  // (gone before it could be seen to come: neither depth nor colour)
  if (there < 0.004) discard;
  vec3 r = normalize(vPos - cameraPosition);
  vec3 n = normalize(vFace);
  float near = 1.0 - smoothstep(120.0, 520.0, vFar), d1, d2;
  vec3 g = folds(vPos, 0.17, d1) * near + folds(vPos + 31.0, 0.39, d2) * 0.6 * (1.0 - smoothstep(40.0, 190.0, vFar));
  float deep = mix(0.62, d1, near);
  n = normalize(n + (g - n * dot(g, n)) * uFolds * 0.75);
  float ao = vOpen.x * (1.0 - uFolds * 0.5 * (0.75 - deep)), up = n.y * 0.5 + 0.5;
  float edge = pow(1.0 - abs(dot(n, r)), 2.2);
  float toSun = pow(max(0.0, dot(r, uSun)), 4.0), toMoon = pow(max(0.0, dot(r, uMoon)), 4.0);
  float q = 0.0;
  // the sunset behind it: warm through its thin edges, and all the more towards the sun
  if (uLight.x > 0.001) q += uLight.x * (0.05 + 0.15 * ao + 0.10 * up + 0.48 * vOpen.y * (0.35 + 0.65 * toSun) + 0.34 * edge * toSun + 0.10 * toSun);
  if (uLight.y > 0.001) q += uLight.y * (0.03 + 0.16 * ao + 0.40 * max(0.0, dot(n, uMoon)) * (0.4 + 0.6 * vOpen.z) + 0.20 * vOpen.z * (0.5 + 0.5 * toMoon) + 0.16 * edge * toMoon);
  if (uLight.z > 0.001) q += uLight.z * (0.02 + 0.30 * ao * (0.55 + 0.45 * up) + 0.10 * edge + uBeat * 0.05 * (1.0 - ao));
  if (uLight.w > 0.001) q += uLight.w * (0.03 + 0.12 * ao + 0.16 * up + 0.12 * edge + 0.06 * vOpen.x);
  // lightning's own light, from where it is
  float lit = vOpen.w * (0.45 + 0.55 * ao);
  q = band(clamp(q + lit, 0.0, 1.0), uTones);
  vec3 col = ramp(q);
  // (paler and cooler than the sun's)
  col = mix(col, vec3(dot(col, vec3(0.4))) * vec3(1.25, 1.3, 1.75), clamp(lit * 1.6, 0.0, 0.75));
  if (uLight.w > 0.001) col += uLight.w * uAurora * band(max(0.0, n.y) * (0.2 + 0.8 * ao * ao) * 0.9, 4.0) * 0.30;
  gl_FragColor = vec4(col * uBright * uBelow, there);
  if (any(isnan(gl_FragColor)) || any(isinf(gl_FragColor))) gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);
}
`;

interface Placed { points: number; pointCount: number; corners: number; cornerCount: number }
const KEY = 1 << 20;
const keyOf = (ix: number, iz: number) => (ix + KEY / 2) * KEY + (iz + KEY / 2);

export class Clouds {
  readonly group = new THREE.Group();
  readonly material: THREE.ShaderMaterial;
  /** the same solid on this side, for whatever needs to know what is cloud (lightningPlan.ts) */
  solid!: CloudSolid;
  private readonly geometry = new THREE.BufferGeometry();
  private readonly at: { position: THREE.BufferAttribute; aFace: THREE.BufferAttribute; open: THREE.InterleavedBuffer; index: THREE.BufferAttribute };
  private points = new Room(POINTS);
  private corners = new Room(CORNERS);
  private readonly tiles = new Map<number, Placed>();
  private readonly asked = new Set<number>();
  private readonly ready: CloudTile[] = [];
  /** tiles still wanted, nearest last */
  private readonly want: { ix: number; iz: number; far: number }[] = [];
  private turn = 0;
  private x = NaN;
  private z = NaN;
  private readonly post: (job: CloudJob) => void;
  /** for the readout */
  readonly stats = { tiles: 0, triangles: 0, built: 0, ms: 0, slowest: 0, full: 0 };

  constructor() {
    const { uC0, uC1, uC2, uC3, uAurora, uLight, uSun, uMoon, uTones, uSoft, uBeat, uGlow } = skyUniforms;
    const make = (depthOnly: boolean) => {
      const m = new THREE.ShaderMaterial({
        vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: depthOnly, colorWrite: !depthOnly,
        uniforms: { uC0, uC1, uC2, uC3, uAurora, uLight, uSun, uMoon, uTones, uSoft, uBeat, uGlow, uFolds: { value: 0 }, uBright: { value: 1 }, uBelow: { value: 1 } },
      });
      return m;
    };
    this.material = make(false);
    const depth = make(true);
    depth.uniforms = this.material.uniforms;
    const g = this.geometry;
    const own = <T extends THREE.BufferAttribute>(a: T): T => a.setUsage(THREE.DynamicDrawUsage) as T;
    this.at = {
      position: own(new THREE.BufferAttribute(new Float32Array(POINTS * 3), 3)), aFace: own(new THREE.BufferAttribute(new Int8Array(POINTS * 4), 4, true)),
      open: new THREE.InterleavedBuffer(new Uint8Array(POINTS * 8), 8), index: own(new THREE.BufferAttribute(new Uint32Array(CORNERS), 1)),
    };
    this.at.open.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.at.position);
    g.setAttribute('aFace', this.at.aFace);
    g.setAttribute('aOpenA', new THREE.InterleavedBufferAttribute(this.at.open, 4, 0, true));
    g.setAttribute('aOpenB', new THREE.InterleavedBufferAttribute(this.at.open, 4, 4, true));
    g.setIndex(this.at.index);
    g.setDrawRange(0, 0);
    // (after the sky, the mountains and the rock; before the glass roads, trees, crystals and everything else see-through)
    [depth, this.material].forEach((m, i) => {
      const mesh = new THREE.Mesh(g, m);
      mesh.name = i ? 'clouds' : 'clouds depth';
      mesh.frustumCulled = false;
      mesh.renderOrder = -1.5 + i * 0.1;
      this.group.add(mesh);
    });
    const got = (b: CloudBuilt) => this.receive(b);
    let post: (job: CloudJob) => void;
    const inline = () => { const work = cloudWork(got); return (job: CloudJob) => { if (job.do === 'build') setTimeout(() => work(job), 0); else work(job); }; };
    // Every job so far that shapes the clouds, should the worker fail and the page have to take over from it.
    const said: CloudJob[] = [];
    try {
      const w = new CloudWorker();
      w.onmessage = ({ data }: MessageEvent<CloudBuilt>) => got(data);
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

  /** Begin again: other settings, or another ride. `cloudy` is what the sky is before the first front. */
  start(settings: CloudSettings, seed: number, cloudy = true): void {
    this.turn++;
    this.solid = new CloudSolid(structuredClone(settings), seed);
    this.solid.start = cloudy;
    this.post({ do: 'start', settings, seed, cloudy });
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
  /** A road, before it is within CLOUD_LAY of the camera (a road under the clouds is no use here, and no harm); and one wholly behind it. */
  lay(road: CaveRoad): void { this.solid.lay(road); this.post({ do: 'lay', road }); }
  forget(id: number): void { this.solid.forget(id); this.post({ do: 'forget', id }); }

  /** Where the sky goes over to cloudy or to clear, before it is within CLOUD_LAY of the camera; and the first of them, once its change is wholly behind. */
  front(front: Front): void { this.solid.front(front); this.post({ do: 'front', front }); }
  passFront(): void { this.solid.passFront(); this.post({ do: 'pass' }); }

  /** Whether all the cloud wanted here is in. */
  get whole(): boolean { return !this.want.length && !this.asked.size && !this.ready.length; }

  /** Each frame: the camera's place, and the way it looks along the ground (a unit). */
  update(x: number, y: number, z: number, hx: number, hz: number): void {
    const u = this.material.uniforms;
    u.uFolds.value = CLOUD_LOOK.folds;
    u.uBright.value = CLOUD_LOOK.bright;
    // (calmer from below, so trees, mountains and what stands on the road are plain against them)
    const k = Math.max(0, Math.min(1, (y - 25) / 95));
    u.uBelow.value = CLOUD_LOOK.below + (1 - CLOUD_LOOK.below) * k * k * (3 - 2 * k);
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
    const T = CLOUD_TILE;
    const keep = (ix: number, iz: number, more: number) => cloudWanted((ix + 0.5) * T - x, (iz + 0.5) * T - z, hx, hz, more);
    for (const [key, p] of this.tiles) if (!keep(Math.floor(key / KEY) - KEY / 2, (key % KEY) - KEY / 2, T)) this.drop(key, p);
    this.want.length = 0;
    const r = Math.ceil(CLOUD_BUILT / T), cx = Math.floor(x / T), cz = Math.floor(z / T);
    for (let ix = cx - r; ix <= cx + r; ix++) for (let iz = cz - r; iz <= cz + r; iz++) {
      const key = keyOf(ix, iz);
      if (keep(ix, iz, 0) && !this.tiles.has(key) && !this.asked.has(key) && !this.ready.some((t) => t.ix === ix && t.iz === iz)) this.want.push({ ix, iz, far: Math.hypot((ix + 0.5) * T - x, (iz + 0.5) * T - z) });
    }
    this.want.sort((a, b) => b.far - a.far);
  }

  private receive(b: CloudBuilt): void {
    if (b.turn !== this.turn) return;
    this.asked.delete(keyOf(b.tile.ix, b.tile.iz));
    this.ready.push(b.tile);
    this.stats.built++;
    this.stats.ms += b.ms;
    this.stats.slowest = Math.max(this.stats.slowest, b.ms);
    this.ask();
  }

  private place(t: CloudTile): void {
    const n = t.position.length / 3, m = t.index.length;
    const points = this.points.take(n), corners = this.corners.take(m);
    if (points < 0 || corners < 0) {
      if (points >= 0) this.points.give(points, n);
      if (corners >= 0) this.corners.give(corners, m);
      this.stats.full++;
      return;
    }
    if (m) {
      const put = (a: THREE.BufferAttribute | THREE.InterleavedBuffer, from: ArrayLike<number>, at: number) => { (a.array as Float32Array).set(from, at); a.addUpdateRange(at, from.length); a.needsUpdate = true; };
      put(this.at.position, t.position, points * 3);
      put(this.at.aFace, t.normal, points * 4);
      put(this.at.open, t.open, points * 8);
      for (let i = 0; i < m; i++) t.index[i] += points;
      put(this.at.index, t.index, corners);
    }
    this.tiles.set(keyOf(t.ix, t.iz), { points, pointCount: n, corners, cornerCount: m });
    this.stats.tiles = this.tiles.size;
    this.stats.triangles += m / 3;
    this.geometry.setDrawRange(0, this.corners.used);
  }

  private drop(key: number, p: Placed): void {
    this.tiles.delete(key);
    this.stats.tiles = this.tiles.size;
    if (!p.cornerCount) return;
    (this.at.index.array as Uint32Array).fill(0, p.corners, p.corners + p.cornerCount);
    this.at.index.addUpdateRange(p.corners, p.cornerCount);
    this.at.index.needsUpdate = true;
    this.points.give(p.points, p.pointCount);
    this.corners.give(p.corners, p.cornerCount);
    this.stats.triangles -= p.cornerCount / 3;
    this.geometry.setDrawRange(0, this.corners.used);
  }
}
