/**
 * A geode breather (rules 31; Ed, 2026-12-15: "We can have a dive then climb breather that takes you through a geode
 * cave tunnel"): the strip dives (hyperspace.ts, as a breather's climb the other way up), and at the bottom runs through
 * a cave cracked open like a geode: a lumpy tunnel round the road, its walls banded like agate, lined with crystals
 * pointing inwards that glow in the palette's colours, its mouths ringed with light; then it climbs back out. Scenery
 * only, drawing only: nothing in the lanes.
 *
 * Cheap: the tunnel one mesh (a tube along the road, following the strip's twist as the road does), the crystals one
 * instanced mesh placed each frame from fixed spots on the wall (each spot a crystal or not, by a hash, so they never
 * move); two draw calls, compiled at load (in the scene from the start, hidden).
 */
import * as THREE from 'three';
import { quietly } from './colors';

/** segments along and round the tunnel, how far ahead it is drawn, the most crystals */
const ALONG = 80;
const ROUND = 28;
const AHEAD = 900;
const MOST = 2600;
/** metres between rings of crystal spots, and spots to a ring */
const RING = 2.6;
const SPOTS = 22;
/** the tunnel's height above the road's middle, and how far it reaches above and to the sides past the road */
const RISE = 7;
const UP = 22;
const SIDE = 12;

const TUBE_VERT = /* glsl */ `
attribute vec2 aAt; // (share along, 0 to 1; which point round)
uniform float uFrom, uTo, uCx, uRx, uRy, uCy, uDist;
varying float vAhead;
varying float vRough;
varying float vAng;
varying float vD;
float gh(float n) { return fract(sin(n) * 43758.5453); }
float gn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(gh(dot(i, vec2(1.0, 57.0))), gh(dot(i + vec2(1.0, 0.0), vec2(1.0, 57.0))), f.x),
             mix(gh(dot(i + vec2(0.0, 1.0), vec2(1.0, 57.0))), gh(dot(i + vec2(1.0, 1.0), vec2(1.0, 57.0))), f.x), f.y); }
void main() {
  float ahead = mix(uFrom, uTo, aAt.x);
  float a = aAt.y / ${ROUND.toFixed(1)} * 6.2831853;
  float d = uDist + ahead;
  // (lumpy: the wall bulges in and out, along and round)
  float rough = gn(vec2(d / 14.0, aAt.y * 0.7)) * 0.6 + gn(vec2(d / 5.0, aAt.y * 1.9)) * 0.4;
  float r = 0.82 + 0.36 * rough;
  vRough = rough;
  vAng = a;
  vAhead = ahead;
  vD = d;
  vec3 p = vec3(uCx + cos(a) * uRx * r, uCy + sin(a) * uRy * r, -ahead);
  vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mvPosition;
}
`;

const TUBE_FRAG = /* glsl */ `
uniform float uK, uMouth0, uMouth1, uDist, uTime;
uniform vec3 uC0, uC1, uC2;
varying float vAhead;
varying float vRough;
varying float vAng;
varying float vD;
void main() {
  float far = 1.0 - smoothstep(${(AHEAD * 0.6).toFixed(1)}, ${AHEAD.toFixed(1)}, vAhead);
  float k = uK * far;
  if (k < 0.01) discard;
  // agate: fine bands of colour round the wall's lumps, a bright seam in each
  float band = vRough * 9.0 + sin(vAng * 3.0 + vD * 0.02) * 0.6;
  float seam = pow(1.0 - abs(fract(band) * 2.0 - 1.0), 10.0);
  float which = mod(floor(band), 3.0);
  vec3 c = which < 0.5 ? uC0 : which < 1.5 ? uC1 : uC2;
  vec3 col = c * (0.07 + 0.08 * vRough) + c * seam * 0.45;
  // each mouth a ring of light (where the cave is cracked open)
  float m = min(abs(vD - uDist - uMouth0), abs(vD - uDist - uMouth1));
  col += mix(c, vec3(1.0), 0.4) * exp(-m * m / 18.0) * 1.6;
  // a slow shimmer through the bands
  col *= 0.85 + 0.15 * sin(uTime * 0.7 + vD * 0.05 + vAng);
  // (outside, the geode's rough shell: dark, only its mouths lit)
  if (!gl_FrontFacing) col = col * 0.25;
  gl_FragColor = vec4(col * k, 1.0);
}
`;

const CRYSTAL_VERT = /* glsl */ `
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
  vec4 mvPosition = viewMatrix * wp;
  vDepth = -mvPosition.z;
  gl_Position = projectionMatrix * mvPosition;
}
`;

const CRYSTAL_FRAG = /* glsl */ `
uniform float uK, uTime;
varying vec3 vBary;
varying float vFacet;
varying vec3 vTint;
varying float vDepth;
varying float vUp;
void main() {
  float e = min(vBary.x, min(vBary.y, vBary.z));
  float edge = 1.0 - smoothstep(0.0, 0.08, e);
  float fade = (1.0 - smoothstep(${(AHEAD * 0.55).toFixed(1)}, ${AHEAD.toFixed(1)}, vDepth)) * uK;
  if (fade < 0.01) discard;
  // glowing crystal: lit from within towards its point, its edges brighter
  float tw = 0.8 + 0.2 * sin(uTime * 2.1 + vFacet * 31.0);
  vec3 col = vTint * (0.18 + 0.35 * vFacet + 0.9 * clamp(vUp, 0.0, 1.0)) * tw + mix(vTint, vec3(1.0), 0.5) * edge * 0.8;
  gl_FragColor = vec4(col * fade, 1.0);
}
`;

/** One crystal a metre long from the origin up +y: a six-sided prism narrowing to a point, with barycentrics for its edges. */
function crystalShape(): THREE.BufferGeometry {
  const p: number[] = [], b: number[] = [], f: number[] = [];
  const S = 6;
  const r0 = 0.16, r1 = 0.12, top = 0.72;
  const ring = (y: number, r: number) => Array.from({ length: S }, (_, i) => [Math.cos((i / S) * Math.PI * 2) * r, y, Math.sin((i / S) * Math.PI * 2) * r]);
  const foot = ring(0, r0), mid = ring(top, r1), tip = [0, 1, 0];
  for (let i = 0; i < S; i++) {
    const j = (i + 1) % S;
    const shade = 0.25 + 0.75 * Math.abs(Math.sin(i * 2.4 + 0.7));
    p.push(...foot[i], ...foot[j], ...mid[j], ...foot[i], ...mid[j], ...mid[i]);
    b.push(1, 0, 0, 0, 1, 1, 0, 0, 1, 0, 1, 0, 1, 0, 1, 0, 0, 1);
    p.push(...mid[i], ...mid[j], ...tip);
    b.push(1, 0, 0, 0, 1, 0, 0, 0, 1);
    for (let k = 0; k < 9; k++) f.push(shade);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute('aBary', new THREE.Float32BufferAttribute(b, 3));
  g.setAttribute('aFacet', new THREE.Float32BufferAttribute(f, 1));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.5, 0), 1);
  return g;
}

const hash = (a: number, b: number, c: number) => {
  const h = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453;
  return h - Math.floor(h);
};

export interface GeodeScene {
  dist: number;
  /** the cave's stretch (metres along), from one mouth to the other, or null: none near */
  cave: { d0: number; d1: number } | null;
  /** 0 to 1: how far into hyperspace (0: none drawn) */
  here: number;
  /** the road's edges (metres across) at D */
  edges(D: number): [number, number];
  /** the three colours of the agate, and the crystals' four */
  agate: readonly THREE.Color[];
  colours: readonly THREE.Color[];
}

export class Geode {
  readonly group = new THREE.Group();
  private readonly tubeMat: THREE.ShaderMaterial;
  private readonly crystalMat: THREE.ShaderMaterial;
  private readonly crystals: THREE.InstancedMesh;
  private readonly tint: THREE.InstancedBufferAttribute;
  private k = 0;
  private time = 0;
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly s = new THREE.Vector3();
  private readonly at = new THREE.Vector3();
  private readonly dir = new THREE.Vector3();
  private readonly up = new THREE.Vector3(0, 1, 0);
  drawn = 0;

  constructor() {
    this.group.name = 'geode';
    const tube = quietly(() => {
      const at: number[] = [], idx: number[] = [];
      for (let i = 0; i <= ALONG; i++) for (let r = 0; r <= ROUND; r++) {
        const u = i / ALONG;
        at.push(u * u, r);
      }
      for (let i = 0; i < ALONG; i++) for (let r = 0; r < ROUND; r++) {
        const a = i * (ROUND + 1) + r, b = a + ROUND + 1;
        idx.push(a, b, a + 1, a + 1, b, b + 1);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array((at.length / 2) * 3), 3));
      g.setAttribute('aAt', new THREE.Float32BufferAttribute(at, 2));
      g.setIndex(idx);
      return g;
    });
    this.tubeMat = quietly(() => new THREE.ShaderMaterial({
      vertexShader: TUBE_VERT, fragmentShader: TUBE_FRAG,
      uniforms: {
        uK: { value: 0 }, uFrom: { value: 0 }, uTo: { value: 1 }, uCx: { value: 0 }, uRx: { value: 20 }, uRy: { value: 20 }, uCy: { value: RISE },
        uDist: { value: 0 }, uMouth0: { value: 0 }, uMouth1: { value: 0 }, uTime: { value: 0 },
        uC0: { value: new THREE.Color(0.6, 0.2, 1) }, uC1: { value: new THREE.Color(0.2, 0.6, 1) }, uC2: { value: new THREE.Color(1, 0.3, 0.7) },
      },
      side: THREE.DoubleSide,
    }));
    const tubeMesh = quietly(() => new THREE.Mesh(tube, this.tubeMat));
    tubeMesh.frustumCulled = false;
    tubeMesh.name = 'geode tunnel';
    // (before the strip, which lies on its floor)
    tubeMesh.renderOrder = 0.6;
    this.group.add(tubeMesh);

    this.crystalMat = quietly(() => new THREE.ShaderMaterial({
      vertexShader: CRYSTAL_VERT, fragmentShader: CRYSTAL_FRAG, uniforms: { uK: { value: 0 }, uTime: { value: 0 } },
    }));
    const shape = crystalShape();
    this.tint = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 3), 3);
    this.tint.setUsage(THREE.DynamicDrawUsage);
    shape.setAttribute('aTint', this.tint);
    this.crystals = quietly(() => new THREE.InstancedMesh(shape, this.crystalMat, MOST));
    this.crystals.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.crystals.count = 0;
    this.crystals.frustumCulled = false;
    this.crystals.name = 'geode crystals';
    this.group.add(this.crystals);
    this.group.visible = false;
  }

  update(p: GeodeScene, dt: number): void {
    const near = p.here > 0 && !!p.cave && p.cave.d1 > p.dist - 50 && p.cave.d0 < p.dist + AHEAD;
    this.k += ((near ? 1 : 0) - this.k) * Math.min(1, dt * 3);
    if (!near && this.k < 0.01) this.k = 0;
    this.group.visible = this.k > 0;
    this.drawn = 0;
    if (!this.group.visible || !p.cave) {
      this.crystals.count = 0;
      return;
    }
    this.time += dt;
    const { d0, d1 } = p.cave;
    const k = this.k * Math.min(1, p.here * 1.5);
    const u = this.tubeMat.uniforms;
    u.uK.value = k;
    u.uTime.value = this.time;
    u.uDist.value = p.dist;
    u.uFrom.value = Math.max(-40, d0 - p.dist);
    u.uTo.value = Math.max(u.uFrom.value + 1, Math.min(AHEAD, d1 - p.dist));
    u.uMouth0.value = d0 - p.dist;
    u.uMouth1.value = d1 - p.dist;
    const [l, r] = p.edges(Math.min(d1, Math.max(d0, p.dist + 100)));
    const cx = (l + r) / 2;
    const rx = (r - l) / 2 + SIDE;
    const ry = UP;
    u.uCx.value = cx;
    u.uRx.value = rx;
    u.uRy.value = ry;
    (u.uC0.value as THREE.Color).copy(p.agate[0]);
    (u.uC1.value as THREE.Color).copy(p.agate[1]);
    (u.uC2.value as THREE.Color).copy(p.agate[2]);
    this.crystalMat.uniforms.uK.value = k;
    this.crystalMat.uniforms.uTime.value = this.time;

    // The crystals: on the wall above the floor (round from just above one side's floor, over the top, to the other's),
    // each pointing inwards, towards the middle and a little along.
    let n = 0;
    const first = Math.ceil(Math.max(d0, p.dist - 30) / RING);
    const last = Math.floor(Math.min(d1, p.dist + AHEAD) / RING);
    for (let j = first; j <= last && n < MOST; j++) {
      const D = j * RING;
      for (let i = 0; i < SPOTS && n < MOST; i++) {
        if (hash(j, i, 1) > 0.62) continue;
        // (from 10° below level on one side, over the top, to 10° below on the other: none on or under the floor)
        const a = -0.17 + (Math.PI + 0.34) * ((i + hash(j, i, 2) * 0.8) / SPOTS);
        const wall = 1.02 + 0.08 * hash(j, i, 3);
        const x = cx + Math.cos(a) * rx * wall;
        const y = RISE + Math.sin(a) * ry * wall;
        if (y < 0.5) continue;
        const len = 2 + 6 * Math.pow(hash(j, i, 4), 2);
        // inwards, with a little lean along and round
        this.dir.set(cx - x + (hash(j, i, 5) - 0.5) * 6, RISE - y + (hash(j, i, 6) - 0.5) * 6, (hash(j, i, 7) - 0.5) * 14).normalize();
        this.q.setFromUnitVectors(this.up, this.dir);
        const thick = 0.7 + 1.2 * hash(j, i, 8);
        this.s.set(len * thick * 0.45, len, len * thick * 0.45);
        this.at.set(x, y, -(D - p.dist));
        this.m.compose(this.at, this.q, this.s);
        this.crystals.setMatrixAt(n, this.m);
        const c = p.colours[Math.floor(hash(j, i, 9) * p.colours.length) % p.colours.length];
        this.tint.setXYZ(n, c.r, c.g, c.b);
        n++;
      }
    }
    this.crystals.count = n;
    this.drawn = n;
    if (n) {
      this.crystals.instanceMatrix.needsUpdate = true;
      this.tint.needsUpdate = true;
    }
  }
}
