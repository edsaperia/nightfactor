/**
 * A gauntlet's forest (rules 31; Ed, 2026-12-15: "Gauntlet should look like a tree forest (scenery); the path splits
 * around the trees"): through a gauntlet's run of splits, crystal trees stand thick on both banks and fill each split's
 * wedge as its halves part, so the road visibly forks round them. Scenery only: never on a road as drawn (yours, a
 * branch, a joining road), so never in a lane, and nothing to the rules.
 *
 * In the phase's tree look (grove.ts): below the transition low and spreading, their branches reaching out; past it tall
 * and thin, their branches turned up, nearly poles. Cheap, for the Intel machines: not the grove's glass trees (each its
 * own mesh, built by a worker) but four instanced meshes, a near and a far shape for each look, one draw call each, a
 * flat glassy shading with lit edges, fading out with distance; placed each frame from fixed spots on the floor (each
 * spot a tree or not, by a hash), so a tree never moves. Compiled at load (in the scene from the start, hidden).
 */
import * as THREE from 'three';
import { quietly } from './colors';
import type { EncounterKind } from '../sim/encounters';

/** metres between rows of spots along the road, how far ahead the forest is drawn, where the far shape takes over */
const ROW = 9;
const AHEAD = 1100;
const NEAR = 380;
/** lanes either side of the road the forest reaches out to */
const REACH = 30;
/** the most trees drawn of each shape */
const MOST_NEAR = 900;
const MOST_FAR = 1600;

const VERT = /* glsl */ `
attribute vec3 aBary;
attribute float aFacet;
attribute vec3 aTint;
varying vec3 vBary;
varying float vFacet;
varying vec3 vTint;
varying float vDepth;
varying float vUp;
void main() {
  vBary = aBary;
  vFacet = aFacet;
  vTint = aTint;
  vUp = position.y;
  vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
  // (named as three.js names it, so the game's bend and hyperspace's twist, bend.ts, find it and follow the ribbon)
  vec4 mvPosition = viewMatrix * wp;
  vDepth = -mvPosition.z;
  gl_Position = projectionMatrix * mvPosition;
}
`;

const FRAG = /* glsl */ `
uniform float uK, uNear, uFar, uTime;
varying vec3 vBary;
varying float vFacet;
varying vec3 vTint;
varying float vDepth;
varying float vUp;
void main() {
  float e = min(vBary.x, min(vBary.y, vBary.z));
  float edge = 1.0 - smoothstep(0.0, 0.07, e);
  float fade = (1.0 - smoothstep(uNear, uFar, vDepth)) * uK;
  if (fade < 0.01) discard;
  // dark glass, each face its own shade, its edges lit, the light gathering towards the tips
  float shimmer = 0.85 + 0.15 * sin(uTime * 1.3 + vFacet * 40.0);
  vec3 body = vTint * (0.03 + 0.08 * vFacet) * shimmer;
  vec3 col = body + mix(vTint, vec3(1.0), 0.25) * edge * (0.2 + 0.45 * clamp(vUp, 0.0, 1.0));
  gl_FragColor = vec4(col, fade);
}
`;

/** One crystal: a `sides`-sided prism from `a` to `b`, `r` across at its foot, narrowing to `r * 0.6`, then to a point. */
function crystal(out: { p: number[]; b: number[]; f: number[] }, a: THREE.Vector3, b: THREE.Vector3, r: number, sides: number, seed: number): void {
  const dir = b.clone().sub(a);
  const len = dir.length();
  dir.normalize();
  const side = Math.abs(dir.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
  const u = new THREE.Vector3().crossVectors(dir, side).normalize();
  const v = new THREE.Vector3().crossVectors(dir, u).normalize();
  const tipAt = a.clone().addScaledVector(dir, len * 0.82);
  const ring = (c: THREE.Vector3, rr: number) =>
    Array.from({ length: sides }, (_, i) => {
      const t = (i / sides) * Math.PI * 2 + seed;
      return c.clone().addScaledVector(u, Math.cos(t) * rr).addScaledVector(v, Math.sin(t) * rr);
    });
  const foot = ring(a, r);
  const top = ring(tipAt, r * 0.6);
  const tri = (p: THREE.Vector3, q: THREE.Vector3, s: THREE.Vector3, shade: number) => {
    out.p.push(p.x, p.y, p.z, q.x, q.y, q.z, s.x, s.y, s.z);
    out.b.push(1, 0, 0, 0, 1, 0, 0, 0, 1);
    out.f.push(shade, shade, shade);
  };
  for (let i = 0; i < sides; i++) {
    const j = (i + 1) % sides;
    const shade = 0.3 + 0.7 * Math.abs(Math.sin(seed * 12.9898 + i * 78.233));
    // (each side one quad, drawn as two triangles whose shared edge is not lit: barycentrics with that edge's weight 1)
    out.p.push(foot[i].x, foot[i].y, foot[i].z, foot[j].x, foot[j].y, foot[j].z, top[j].x, top[j].y, top[j].z);
    out.b.push(1, 0, 0, 0, 1, 1, 0, 0, 1);
    out.f.push(shade, shade, shade);
    out.p.push(foot[i].x, foot[i].y, foot[i].z, top[j].x, top[j].y, top[j].z, top[i].x, top[i].y, top[i].z);
    out.b.push(0, 1, 0, 1, 0, 1, 0, 0, 1);
    out.f.push(shade, shade, shade);
    tri(top[i], top[j], b, Math.min(1, shade + 0.25));
  }
}

/**
 * A tree a metre high (each placed scaled to its own height): a trunk and its branches in tiers, `lift` how far its
 * branches turn up (0 out flat, 1 straight up), `spread` how far they reach, `sides` the facets of each crystal.
 */
function treeShape(lift: number, spread: number, thick: number, tiers: number, sides: number): THREE.BufferGeometry {
  const out = { p: [] as number[], b: [] as number[], f: [] as number[] };
  const o = new THREE.Vector3();
  crystal(out, o, new THREE.Vector3(0, 1, 0), thick, sides, 0.3);
  let seed = 1;
  for (let t = 0; t < tiers; t++) {
    const h = 0.3 + (0.55 * t) / Math.max(1, tiers - 1);
    const n = 3;
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2 + t * 1.1;
      const reach = spread * (1 - 0.45 * (t / Math.max(1, tiers - 1)));
      const up = lift * 0.9 + 0.1;
      const from = new THREE.Vector3(0, h, 0);
      const to = new THREE.Vector3(Math.cos(a) * reach * (1 - up * 0.6), h + reach * up * 1.2, Math.sin(a) * reach * (1 - up * 0.6));
      crystal(out, from, to, thick * 0.55 * (1 - 0.3 * (t / tiers)), Math.max(3, sides - 1), seed++);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(out.p, 3));
  g.setAttribute('aBary', new THREE.Float32BufferAttribute(out.b, 3));
  g.setAttribute('aFacet', new THREE.Float32BufferAttribute(out.f, 1));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.5, 0), 2);
  return g;
}

const hash = (a: number, b: number, c: number) => {
  const h = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453;
  return h - Math.floor(h);
};
const smooth = (a: number, b: number, v: number) => {
  const k = Math.max(0, Math.min(1, (v - a) / (b - a)));
  return k * k * (3 - 2 * k);
};

export interface ForestScene {
  dist: number;
  /** the encounters' stretches (SimState.encSpans) */
  spans: readonly { kind: EncounterKind; d0: number; d1: number }[];
  /** 0 to 1: how far into hyperspace (0: none drawn) */
  here: number;
  /** past the transition: the starfield's tall thin trees */
  starfield: boolean;
  /** the road's middle at D (lanes), to centre the spots on */
  middle(D: number): number;
  /** metres to the nearest road as drawn at (lane x, D): yours, a branch, a joining road (Infinity: none near) */
  clearance(x: number, D: number): number;
  laneToX(lane: number): number;
  lift(D: number): number;
  /** the four colours the trees are tinted from */
  colours: readonly THREE.Color[];
}

interface Shape { mesh: THREE.InstancedMesh; tint: THREE.InstancedBufferAttribute; n: number; most: number }

export class Forest {
  readonly group = new THREE.Group();
  private readonly mat: THREE.ShaderMaterial;
  /** [mountains near, mountains far, starfield near, starfield far] */
  private readonly shapes: Shape[];
  private k = 0;
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly s = new THREE.Vector3();
  private readonly at = new THREE.Vector3();
  private readonly up = new THREE.Vector3(0, 1, 0);
  drawn = 0;

  constructor() {
    this.group.name = 'forest';
    this.mat = quietly(() => new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG,
      uniforms: { uK: { value: 0 }, uNear: { value: AHEAD * 0.55 }, uFar: { value: AHEAD }, uTime: { value: 0 } },
      transparent: true, depthWrite: true, side: THREE.DoubleSide,
    }));
    const make = (g: THREE.BufferGeometry, most: number, name: string): Shape => quietly(() => {
      const tint = new THREE.InstancedBufferAttribute(new Float32Array(most * 3), 3);
      tint.setUsage(THREE.DynamicDrawUsage);
      g.setAttribute('aTint', tint);
      const mesh = new THREE.InstancedMesh(g, this.mat, most);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.count = 0;
      mesh.frustumCulled = false;
      mesh.name = name;
      this.group.add(mesh);
      return { mesh, tint, n: 0, most };
    });
    this.shapes = [
      // (the mountains' look: low and spreading, Ed's "thick trunks ... many thick branches that spread wide")
      make(treeShape(0.15, 0.55, 0.05, 3, 5), MOST_NEAR, 'forest near'),
      make(treeShape(0.15, 0.55, 0.06, 2, 3), MOST_FAR, 'forest far'),
      // (the starfield's: tall and thin, the branches turned up, nearly poles)
      make(treeShape(0.92, 0.22, 0.025, 3, 5), MOST_NEAR, 'forest near (starfield)'),
      make(treeShape(0.92, 0.22, 0.03, 2, 3), MOST_FAR, 'forest far (starfield)'),
    ];
    this.group.visible = false;
  }

  update(p: ForestScene, dt: number): void {
    // how much of a gauntlet is within reach at all
    const near = p.here > 0 ? p.spans.some((s) => s.kind === 'gauntlet' && s.d1 > p.dist - 50 && s.d0 < p.dist + AHEAD) : false;
    this.k += ((near ? 1 : 0) - this.k) * Math.min(1, dt * 2);
    if (!near && this.k < 0.01) this.k = 0;
    this.group.visible = this.k > 0;
    this.drawn = 0;
    if (!this.group.visible) return;
    this.mat.uniforms.uK.value = this.k * Math.min(1, p.here * 1.5);
    this.mat.uniforms.uTime.value += dt;
    for (const s of this.shapes) s.n = 0;
    const look = p.starfield ? 2 : 0;
    const [nearShape, farShape] = [this.shapes[look], this.shapes[look + 1]];
    const lane = Math.abs(p.laneToX(1) - p.laneToX(0)) || 1;
    const first = Math.ceil((p.dist - 40) / ROW);
    const last = Math.floor((p.dist + AHEAD) / ROW);
    for (let j = first; j <= last; j++) {
      const D0 = j * ROW;
      let w = 0;
      for (const s of p.spans) if (s.kind === 'gauntlet') w = Math.max(w, smooth(s.d0, s.d0 + 140, D0) * (1 - smooth(s.d1 - 120, s.d1, D0)));
      if (w <= 0.02) continue;
      const ahead = D0 - p.dist;
      const shape = ahead < NEAR ? nearShape : farShape;
      const mid = Math.round(p.middle(D0));
      for (let c = mid - REACH; c <= mid + REACH; c++) {
        if (shape.n >= shape.most) break;
        const r0 = hash(j, c, 1);
        const x = c + (hash(j, c, 2) - 0.5) * 0.9;
        const D = D0 + (hash(j, c, 3) - 0.5) * ROW * 0.8;
        const room = p.clearance(x, D);
        // (a trunk at least 3 m from any road; thicker near the roads, the wedge filled, thinning far out)
        if (room < 3) continue;
        const out = room / lane;
        const dense = out < 8 ? 0.5 : out < 16 ? 0.34 : 0.2;
        if (r0 > dense * w) continue;
        const h = p.starfield ? 70 + 90 * hash(j, c, 4) : 24 + 30 * hash(j, c, 4);
        // (none so big that its branches reach over a road: a spreading tree is kept to the room it has)
        const most = p.starfield ? Infinity : (room - 1) / 0.55;
        const size = Math.min(h, most);
        if (size < 10) continue;
        const i = shape.n++;
        this.q.setFromAxisAngle(this.up, hash(j, c, 5) * Math.PI * 2);
        this.s.set(size * (0.9 + 0.3 * hash(j, c, 6)), size, size * (0.9 + 0.3 * hash(j, c, 7)));
        this.at.set(p.laneToX(x), p.lift(D) - 0.3, -(D - p.dist));
        this.m.compose(this.at, this.q, this.s);
        shape.mesh.setMatrixAt(i, this.m);
        const col = p.colours[Math.floor(hash(j, c, 8) * p.colours.length) % p.colours.length];
        shape.tint.setXYZ(i, col.r, col.g, col.b);
      }
    }
    for (const s of this.shapes) {
      s.mesh.count = s.n;
      this.drawn += s.n;
      if (s.n) {
        s.mesh.instanceMatrix.needsUpdate = true;
        s.tint.needsUpdate = true;
      }
    }
  }
}
