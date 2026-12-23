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
import { keepUntwisted } from './bend';
import { CLOUD_BUILT, CLOUD_FAR, cloudFar, cloudWanted } from './cloudView';
import { cloudWork, type CloudBuilt, type CloudJob } from './clouds.worker';

/** room for this many points and corners at once */
const POINTS = 170_000;
const CORNERS = 960_000;
/** points are kept no further than this from what they are measured from, metres: a 32-bit number holds a 512th of one there */
const SWING = 16384;

const VERT = /* glsl */ `
#define TWIST_SURFACE
attribute vec4 aFace;
attribute vec4 aOpenA, aOpenB;
uniform vec4 uGlow[${STRIKES * 2}];
uniform vec3 uLamp, uOrigin, uEye;
varying vec3 vPos, vRay, vFace;
varying vec3 vOpen; // towards the way it faces, and towards the light; lit by lightning
varying float vFar, vAlong;
// how open to the sky it is one way
float openTo(vec3 d) {
  vec3 a = abs(d);
  vec3 o = vec3(d.x > 0.0 ? aOpenA.x : aOpenA.y, d.y > 0.0 ? aOpenA.z : aOpenA.w, d.z > 0.0 ? aOpenB.x : aOpenB.y);
  return dot(a, o) / (a.x + a.y + a.z + 1e-4);
}
void main() {
  // (its points are measured from somewhere near, uOrigin; the camera's place, uEye, too)
  vPos = position + uOrigin;
  vRay = position - uEye;
  vFace = aFace.xyz;
  float lit = 0.0;
  for (int i = 0; i < ${STRIKES * 2}; i++) {
    if (uGlow[i].w < 0.002) continue;
    vec3 to = uGlow[i].xyz - vPos;
    float g = dot(to, to);
    lit += uGlow[i].w / (1.0 + g / 3200.0) * (0.35 + 0.65 * openTo(to / sqrt(g + 1.0)));
  }
  vOpen = vec3(openTo(aFace.xyz), openTo(uLamp), lit);
  vAlong = -position.z;
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  vFar = length(mvPosition.xyz);
  gl_Position = projectionMatrix * mvPosition;
}
`;
const FRAG = /* glsl */ `
uniform vec4 uLampA, uLampB, uLampC;
uniform vec3 uLamp, uAurora;
uniform vec4 uFill;
uniform float uFolds, uBright, uBelow, uBeat, uFar, uDepthOnly;
uniform vec3 uEnds; // hyperspace's start and end, metres along from uOrigin, and how much of it there is
varying vec3 vPos, vRay, vFace;
varying vec3 vOpen;
varying float vFar, vAlong;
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
  float there = 1.0 - smoothstep(uFar * 0.5, uFar, vFar);
  there *= uEnds.z * smoothstep(60.0, 460.0, vAlong - uEnds.x) * smoothstep(-40.0, 260.0, uEnds.y - vAlong);
  // (gone before it could be seen to come: neither depth nor colour)
  if (there < 0.004) discard;
  // (the first of its two passes is for its depth alone)
  if (uDepthOnly > 0.5) { gl_FragColor = vec4(0.0); return; }
  vec3 r = normalize(vRay);
  vec3 n = normalize(vFace);
  float near = 1.0 - smoothstep(120.0, 520.0, vFar), d1, d2;
  vec3 g = folds(vPos, 0.17, d1) * near + folds(vPos + 31.0, 0.39, d2) * 0.6 * (1.0 - smoothstep(40.0, 190.0, vFar));
  float deep = mix(0.62, d1, near);
  n = normalize(n + (g - n * dot(g, n)) * uFolds * 0.75);
  float ao = vOpen.x * (1.0 - uFolds * 0.5 * (0.75 - deep)), up = n.y * 0.5 + 0.5;
  float edge = pow(1.0 - abs(dot(n, r)), 2.2);
  float to = pow(max(0.0, dot(r, uLamp)), 4.0);
  // the night's own light (cloudLight.ts Lamp): through thin edges, and all the more towards it
  float q = uLampA.x + ao * (uLampA.y + uLampA.w * up) + uLampA.z * up + vOpen.y * (uLampB.x + uLampB.y * to) + edge * (uLampB.z + uLampB.w * to)
    + uLampC.x * to + uLampC.y * max(0.0, dot(n, uLamp)) * (0.4 + 0.6 * vOpen.y) + uFill.y * uBeat * 0.05 * (1.0 - ao);
  q = min(q, uLampC.z);
  // lightning's own light, from where it is
  float lit = vOpen.z * (0.45 + 0.55 * ao);
  q = band(clamp(q + lit, 0.0, 1.0), uTones);
  vec3 col = ramp(q);
  // (paler and cooler than the sun's)
  col = mix(col, vec3(dot(col, vec3(0.4))) * vec3(1.25, 1.3, 1.75), clamp(lit * 1.6, 0.0, 0.75));
  if (uFill.z > 0.001) col += uFill.z * uAurora * band(max(0.0, n.y) * (0.2 + 0.8 * ao * ao) * 0.9, 4.0) * 0.30;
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
  /** what its points are measured from */
  private ox = 0;
  private oz = 0;
  /** how far ahead cloud is to be built (cloudView.ts CLOUD_BUILT_AT), and is seen now: it goes from one to another gently, further only once what is there is built */
  built = CLOUD_BUILT;
  /** the cosine of how far to a side it is wanted, far off (cloudView.ts cloudAside) */
  aside: number | undefined = undefined;
  /** the way the camera itself looks along the ground, a unit, if that is not the way it rides (a crash is looked back at): nothing there is let go while it is seen */
  readonly looks = { x: 0, z: 0 };
  private seen = CLOUD_FAR;
  /** in the game: hyperspace's start and end, metres along, and how much of it there is */
  readonly ends = { from: -1e7, to: 1e7, fade: 1 };
  private readonly post: (job: CloudJob) => void;
  /** for the readout */
  readonly stats = { tiles: 0, triangles: 0, built: 0, ms: 0, slowest: 0, full: 0 };

  constructor() {
    const { uC0, uC1, uC2, uC3, uAurora, uFill, uLamp, uLampA, uLampB, uLampC, uTones, uSoft, uBeat, uGlow } = skyUniforms;
    const make = (depthOnly: boolean) => {
      const m = new THREE.ShaderMaterial({
        vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: depthOnly, colorWrite: !depthOnly,
        uniforms: { uC0, uC1, uC2, uC3, uAurora, uFill, uLamp, uLampA, uLampB, uLampC, uTones, uSoft, uBeat, uGlow, uFolds: { value: 0 }, uBright: { value: 1 }, uBelow: { value: 1 }, uFar: { value: CLOUD_FAR }, uDepthOnly: { value: 0 }, uOrigin: { value: new THREE.Vector3() }, uEye: { value: new THREE.Vector3() }, uEnds: { value: new THREE.Vector3(-1e7, 1e7, 1) } },
      });
      keepUntwisted(m);
      return m;
    };
    this.material = make(false);
    const depth = make(true);
    depth.uniforms = { ...this.material.uniforms, uDepthOnly: { value: 1 } };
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

  /** how many tiles the worker still owes */
  get owed(): number { return this.asked.size + this.want.length; }
  /** Whether all the cloud wanted here is in. */
  get whole(): boolean { return !this.want.length && !this.asked.size && !this.ready.length; }

  /** Each frame: the camera's place, and the way it looks along the ground (a unit). */
  update(x: number, y: number, z: number, hx: number, hz: number, dt = 0): void {
    const u = this.material.uniforms, far = cloudFar(this.built);
    if (this.seen > far) this.seen = Math.max(far, this.seen - 260 * dt);
    else if (this.seen < far && this.whole) this.seen = Math.min(far, this.seen + 160 * dt);
    u.uFar.value = this.seen;
    if (!(Math.abs(x - this.ox) < SWING && Math.abs(z - this.oz) < SWING)) this.swing(Math.round(x / CLOUD_TILE) * CLOUD_TILE, Math.round(z / CLOUD_TILE) * CLOUD_TILE);
    (u.uEye.value as THREE.Vector3).set(x - this.ox, y, z - this.oz);
    (u.uEnds.value as THREE.Vector3).set(this.ends.from + this.oz, this.ends.to + this.oz, this.ends.fade);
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

  /** Measure the points from somewhere nearer. */
  private swing(ox: number, oz: number): void {
    const dx = this.ox - ox, dz = this.oz - oz, a = this.at.position.array as Float32Array;
    this.ox = ox;
    this.oz = oz;
    for (let i = 0; i < a.length; i += 3) { a[i] += dx; a[i + 2] += dz; }
    // (all of it to the card, whatever else is put in this frame)
    this.at.position.addUpdateRange(0, a.length);
    this.at.position.needsUpdate = true;
    this.group.position.set(ox, 0, oz);
    (this.material.uniforms.uOrigin.value as THREE.Vector3).set(ox, 0, oz);
  }
  /** the tiles up now, by their middles, and how far off cloud is seen (jumpWatch.ts) */
  *drawn(): Iterable<[number, number, number]> { for (const [key, p] of this.tiles) if (p.cornerCount) yield [key, (Math.floor(key / KEY) - KEY / 2 + 0.5) * CLOUD_TILE, ((key % KEY) - KEY / 2 + 0.5) * CLOUD_TILE]; }
  get far(): number { return this.seen; }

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
    // (what is still seen stays until it is not)
    const T = CLOUD_TILE, built = Math.max(this.built, this.seen + 0.75 * T);
    const keep = (ix: number, iz: number, more: number) => cloudWanted((ix + 0.5) * T - x, (iz + 0.5) * T - z, hx, hz, more, built, this.aside);
    for (const [key, p] of this.tiles) {
      const ix = Math.floor(key / KEY) - KEY / 2, iz = (key % KEY) - KEY / 2, l = this.looks;
      if (!keep(ix, iz, T) && !((l.x || l.z) && cloudWanted((ix + 0.5) * T - x, (iz + 0.5) * T - z, l.x, l.z, T, built))) this.drop(key, p);
    }
    this.want.length = 0;
    const r = Math.ceil(built / T), cx = Math.floor(x / T), cz = Math.floor(z / T);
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
      for (let i = 0; i < t.position.length; i += 3) { t.position[i] -= this.ox; t.position[i + 2] -= this.oz; }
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
