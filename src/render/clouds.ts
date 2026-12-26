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
import type { CaveRoad } from './caveRock';
import { CLOUD_LOOK, skyUniforms, STRIKES, TONES_GLSL } from './cloudLight';
import { CLOUD_TILE, type CloudTile } from './cloudMesh';
import { CloudSolid, type CloudSettings, type Front } from './cloudSolid';
import { keepUntwisted } from './bend';
import { CLOUD_BUILT, CLOUD_FAR, cloudFar, cloudWanted } from './cloudView';
import { cloudUndo, cloudWork, type CloudJob } from './clouds.worker';
import { TileStore, type Wanted } from './tileStore';

/** room for this many points and corners at once, to begin with */
const POINTS = 170_000;
const CORNERS = 960_000;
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

export class Clouds {
  readonly group = new THREE.Group();
  readonly material: THREE.ShaderMaterial;
  /** the same solid on this side, for whatever needs to know what is cloud (lightningPlan.ts) */
  solid!: CloudSolid;
  private readonly store: TileStore<CloudJob, CloudTile>;
  /** how far ahead cloud is to be built (cloudView.ts CLOUD_BUILT_AT), and is seen now: it goes from one to another gently, further only once what is there is built */
  built = CLOUD_BUILT;
  /** how much the world is slid aside a metre ahead, where that is how it is turned (levelSky.ts); null: the camera itself turns, as on the test page */
  shear: number | null = null;
  /** the cosine of how far to a side it is wanted, far off (cloudView.ts cloudAside) */
  aside: number | undefined = undefined;
  /** the way the camera itself looks along the ground, a unit, if that is not the way it rides (a crash is looked back at): nothing there is let go while it is seen */
  readonly looks = { x: 0, z: 0 };
  private seen = CLOUD_FAR;
  /** in the game: hyperspace's start and end, metres along, and how much of it there is */
  readonly ends = { from: -1e7, to: 1e7, fade: 1 };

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
    this.store = new TileStore<CloudJob, CloudTile>({
      tile: CLOUD_TILE, points: POINTS, corners: CORNERS, hand: 6,
      parts: [
        { of: 'position', make: Float32Array, size: 3, as: [['position', 3, 0]] },
        { of: 'normal', make: Int8Array, size: 4, normalised: true, as: [['aFace', 4, 0]] },
        { of: 'open', make: Uint8Array, size: 8, normalised: true, as: [['aOpenA', 4, 0], ['aOpenB', 4, 4]] },
      ],
      workers: () => [new CloudWorker()],
      work: cloudWork,
      undo: cloudUndo,
      moved: (ox, oz) => { this.group.position.set(ox, 0, oz); (this.material.uniforms.uOrigin.value as THREE.Vector3).set(ox, 0, oz); },
    });
    const g = this.store.geometry;
    // (after the sky, the mountains and the rock; before the glass roads, trees, crystals and everything else see-through)
    [depth, this.material].forEach((m, i) => {
      const mesh = new THREE.Mesh(g, m);
      mesh.name = i ? 'clouds' : 'clouds depth';
      mesh.frustumCulled = false;
      mesh.renderOrder = -1.5 + i * 0.1;
      this.group.add(mesh);
    });
  }

  /** Begin again: other settings, or another ride. `cloudy` is what the sky is before the first front. */
  start(settings: CloudSettings, seed: number, cloudy = true): void {
    this.solid = new CloudSolid(structuredClone(settings), seed);
    this.solid.start = cloudy;
    this.store.tell({ do: 'start', settings, seed, cloudy });
    this.store.start();
  }
  /** A road, before it is within CLOUD_LAY of the camera (a road under the clouds is no use here, and no harm); and one wholly behind it. */
  lay(road: CaveRoad): void { this.solid.lay(road); this.store.tell({ do: 'lay', road }); }
  forget(id: number): void { this.solid.forget(id); this.store.tell({ do: 'forget', id }); }

  /** Where the sky goes over to cloudy or to clear, before it is within CLOUD_LAY of the camera; and the first of them, once its change is wholly behind. */
  front(front: Front): void { this.solid.front(front); this.store.tell({ do: 'front', front }); }
  passFront(): void { this.solid.passFront(); this.store.tell({ do: 'pass' }); }

  /** how many tiles the worker still owes */
  get owed(): number { return this.store.owed; }
  /** Whether all the cloud wanted here is in. */
  get whole(): boolean { return this.store.whole; }
  get stats(): TileStore<CloudJob, CloudTile>['stats'] { return this.store.stats; }
  /** tiles in from the worker and not yet put in, and asked of it (scripts/level-sky-frames.cjs) */
  get ready(): readonly CloudTile[] { return this.store.ready; }
  get asked(): ReadonlySet<number> { return this.store.asked; }

  /** Each frame: the camera's place, and the way it looks along the ground (a unit). */
  update(x: number, y: number, z: number, hx: number, hz: number, dt = 0): void {
    const u = this.material.uniforms, far = cloudFar(this.built);
    if (this.seen > far) this.seen = Math.max(far, this.seen - 260 * dt);
    else if (this.seen < far && this.whole) this.seen = Math.min(far, this.seen + 160 * dt);
    u.uFar.value = this.seen;
    this.store.near(x, z);
    const { ox, oz } = this.store;
    (u.uEye.value as THREE.Vector3).set(x - ox, y, z - oz);
    (u.uEnds.value as THREE.Vector3).set(this.ends.from + oz, this.ends.to + oz, this.ends.fade);
    u.uFolds.value = CLOUD_LOOK.folds;
    u.uBright.value = CLOUD_LOOK.bright;
    // (calmer from below, so trees, mountains and what stands on the road are plain against them)
    const k = Math.max(0, Math.min(1, (y - 25) / 95));
    u.uBelow.value = CLOUD_LOOK.below + (1 - CLOUD_LOOK.below) * k * k * (3 - 2 * k);
    this.store.update(x, z, () => this.wanted(x, z, hx, hz));
  }

  /** the tiles up now, by their middles, and how far off cloud is seen (jumpWatch.ts) */
  drawn(): Iterable<[number, number, number]> { return this.store.drawn(); }
  get far(): number { return this.seen; }
  /** How much of cloud `along` metres on and `off` from the camera is seen (the shader's `there`, without how much there is of hyperspace). */
  seenAt(along: number, off: number): number {
    const s = THREE.MathUtils.smoothstep, { from, to } = this.ends;
    return (1 - s(off, this.seen * 0.5, this.seen)) * s(along - from, 60, 460) * s(to - along, -40, 260);
  }

  private wanted(x: number, z: number, hx: number, hz: number): Wanted {
    // (what is still seen stays until it is not)
    const T = CLOUD_TILE, built = Math.max(this.built, this.seen + 0.75 * T), l = this.looks;
    // (by how far off it is drawn: sliding the world aside brings what is off to one side nearer than it is there)
    const e = this.shear, [ax, az] = e === null ? [hx, hz] : [0, -1];
    const wanted = (ix: number, iz: number, more: number) => { const dz = (iz + 0.5) * T - z; return cloudWanted((ix + 0.5) * T - x + (e ?? 0) * dz, dz, ax, az, more, built, this.aside); };
    return {
      build: (ix, iz) => wanted(ix, iz, 0),
      keep: (ix, iz) => wanted(ix, iz, T) || ((l.x !== 0 || l.z !== 0) && cloudWanted((ix + 0.5) * T - x, (iz + 0.5) * T - z, l.x, l.z, T, built)),
      far: (ix, iz) => Math.hypot((ix + 0.5) * T - x, (iz + 0.5) * T - z),
      reach: Math.ceil((built * (1 + Math.abs(e ?? 0))) / T),
    };
  }
}
