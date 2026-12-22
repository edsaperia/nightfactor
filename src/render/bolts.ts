/**
 * Lightning, the top level's obstacle (rules 31; Ed, 2026-12-22): to the rules a pole in one lane. Its lane glows first,
 * from the moment it is planted (650 m ahead), then the bolt comes down and stands there, as steady as a pole, until it is
 * past: a jagged line of light as tall as a tree. It never flickers: its shape creeps slowly, it brightens once as it
 * strikes, itself and nothing else, and no light of it falls on the screen as a whole. In the hazard colour while a bike
 * of yours is in its lane, as every obstacle there.
 *
 * One draw call and one program for bolts and glows, compiled at load (in the scene from the start, empty).
 */
import { rowW } from './bend';
import * as THREE from 'three';
import { quietly } from './colors';

/** seconds from a bolt's glow showing to its striking: the least, and up to this much more, each its own */
export const BOLT_GLOW: readonly [number, number] = [0.45, 0.3];
/** seconds its strike takes to come down, and its one brightening to settle */
const DOWN = 0.08;
const SETTLE = 0.35;
const MOST = 48;
/** how bright its line is: just past the bloom's threshold, so it glows without greying the sky behind it */
const BOLT_CORE = 1.25;
/** metres tall, and how wide its quad is (the bolt wanders within its lane) */
const TALL = 150;
const WIDE = 3;
/** metres of lane its glow covers, before it and past it */
const GLOW_LONG = 46;

const VERT = /* glsl */ `
attribute vec4 aBolt; // 0 the glow, 1 the bolt; seconds since it struck (below 0 not yet); how far faded in; its own number
attribute vec4 aTint;
varying vec2 vP;
varying float vKind, vAge, vFade, vSeed, vWide;
varying vec4 vTint;
uniform float uPixel;
void main() {
  vKind = aBolt.x;
  vAge = aBolt.y;
  vFade = aBolt.z;
  vSeed = aBolt.w;
  vTint = aTint;
  vP = position.xy;
  vWide = 1.0;
  vec4 mvPosition;
  if (aBolt.x < 0.5) {
    mvPosition = modelViewMatrix * instanceMatrix * vec4(position.x * ${WIDE.toFixed(1)}, 0.06, position.y * ${GLOW_LONG.toFixed(1)}, 1.0);
  } else {
    float h = (position.y + 0.5) * ${TALL.toFixed(1)};
    mvPosition = modelViewMatrix * instanceMatrix * vec4(0.0, h, 0.0, 1.0);
    // turned to the camera; far off no narrower than about 20 pixels, so it reads as far as a tree does
    vWide = max(1.0, max(1.0, -mvPosition.z) * uPixel * 20.0 / ${WIDE.toFixed(1)});
    mvPosition.x += position.x * ${WIDE.toFixed(1)} * vWide;
  }
  gl_Position = projectionMatrix * mvPosition;
}
`;
const FRAG = /* glsl */ `
varying vec2 vP;
varying float vKind, vAge, vFade, vSeed, vWide;
varying vec4 vTint;
uniform float uTime, uCore;
float h1(float x) { return fract(sin(x * 127.1 + vSeed * 311.7) * 43758.5453); }
// a line broken every p metres, each break at its own place across (-1 to 1), creeping from one shape to the next
float jag(float y, float p, float k) {
  float i = floor(y / p), f = fract(y / p);
  float t = uTime * 0.35 + h1(k) * 7.0, s = floor(t), u = smoothstep(0.0, 1.0, fract(t));
  float a = mix(h1(i + k + s * 17.0), h1(i + k + (s + 1.0) * 17.0), u), b = mix(h1(i + 1.0 + k + s * 17.0), h1(i + 1.0 + k + (s + 1.0) * 17.0), u);
  return mix(a, b, f) * 2.0 - 1.0;
}
void main() {
  vec3 col;
  if (vKind < 0.5) {
    // the lane's glow: brightest at its foot, its two edges lit; dimmer once it has struck
    float along = abs(vP.y) * 2.0, across = abs(vP.x) * 2.0;
    float body = (1.0 - smoothstep(0.0, 1.0, along)) * (1.0 - smoothstep(0.72, 1.0, across));
    float rim = smoothstep(0.72, 0.9, across) * (1.0 - smoothstep(0.94, 1.0, across)) * (1.0 - along);
    col = vTint.rgb * (body * 0.4 + rim * 0.7) * vFade * (vAge < 0.0 ? 1.0 : mix(0.4, 1.0, exp(-vAge * 6.0)));
  } else {
    if (vAge < 0.0) discard;
    float y = (vP.y + 0.5) * ${TALL.toFixed(1)};
    // (coming down from its top)
    if (y < ${TALL.toFixed(1)} * (1.0 - vAge / ${DOWN.toFixed(2)})) discard;
    float x = vP.x * ${WIDE.toFixed(1)} * vWide;
    // within its lane, its foot in the middle of it
    float c = (jag(y, 11.0, 1.0) * 0.75 + jag(y, 3.7, 40.0) * 0.3) * smoothstep(0.0, 9.0, y);
    float px = max(fwidth(x), 1e-4);
    float d = abs(x - c);
    float core = 1.0 - smoothstep(0.13, 0.13 + 1.5 * px, d);
    float halo = exp(-d * d * 3.2) * 0.3 + exp(-d * 1.6) * 0.07;
    float edge = 1.0 - smoothstep(0.7, 1.0, abs(vP.x) * 2.0);
    float strike = 1.0 + 0.7 * exp(-vAge / ${SETTLE.toFixed(2)} * 3.0);
    float top = 1.0 - smoothstep(0.65, 1.0, y / ${TALL.toFixed(1)});
    col = (mix(vTint.rgb, vec3(1.0), 0.75 * (1.0 - vTint.a)) * core * uCore + vTint.rgb * halo) * strike * edge * (0.25 + 0.75 * top) * vFade;
  }
  gl_FragColor = vec4(col, 1.0);
  if (any(isnan(gl_FragColor)) || any(isinf(gl_FragColor))) gl_FragColor = vec4(0.0);
  gl_FragColor.rgb = clamp(gl_FragColor.rgb, 0.0, 3.0);
}
`;

export interface Bolt { id: number; d: number; x: number; /** its road's row of the shaders' table (bend.ts rowW) */ row: number; ahead: number; lit: boolean; fade: number }

export class Bolts {
  readonly mesh: THREE.InstancedMesh;
  private readonly mat: THREE.ShaderMaterial;
  private readonly bolt: THREE.InstancedBufferAttribute;
  private readonly tint: THREE.InstancedBufferAttribute;
  private readonly m4 = new THREE.Matrix4();
  /** when each was first drawn, by its planting's id, and how far it is lit in the hazard colour */
  private seen = new Map<number, { at: number; lit: number }>();
  private time = 0;
  /** those the rules have taken away, fading out where they stood */
  private readonly leaving = new Map<number, { b: Bolt; k: number }>();
  private last: Bolt[] = [];
  private readonly col = new THREE.Color();
  /** its colour out of danger */
  readonly calm = new THREE.Color(0.55, 0.6, 1.0);

  /** how far one has come in since it was first drawn, 0 to 1 */
  shownOf(id: number): number { const s = this.seen.get(id); return s ? Math.min(1, (this.time - s.at) / 0.3) : 0; }

  constructor() {
    this.bolt = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 8), 4);
    this.tint = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 8), 4);
    this.mat = quietly(() => new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG, uniforms: { uTime: { value: 0 }, uCore: { value: BOLT_CORE }, uPixel: { value: 0.001 } },
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    }));
    this.mesh = quietly(() => {
      const g = new THREE.PlaneGeometry(1, 1, 1, 24);
      g.setAttribute('aBolt', this.bolt);
      g.setAttribute('aTint', this.tint);
      return new THREE.InstancedMesh(g, this.mat, MOST * 2);
    });
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 3;
    this.mesh.name = 'lightning';
  }

  update(bolts: readonly Bolt[], hazard: THREE.Color, pixel: number, dist: number, dt: number): void {
    this.time += dt;
    this.mat.uniforms.uTime.value = this.time;
    this.mat.uniforms.uPixel.value = pixel;
    const now = new Map<number, { at: number; lit: number }>();
    let n = 0;
    const there = new Set(bolts.map((b) => b.id));
    for (const b of this.last) if (!there.has(b.id) && b.ahead > 8) this.leaving.set(b.id, { b: { ...b }, k: 1 });
    this.last = bolts.map((b) => ({ ...b }));
    for (const [id, x] of this.leaving) if ((x.k -= dt / 0.4) <= 0 || there.has(id) || x.b.d < dist) this.leaving.delete(id);
    const going = [...this.leaving.values()].map((x) => ({ ...x.b, ahead: x.b.d - dist, fade: x.b.fade * x.k }));
    for (const b of going.length ? [...bolts, ...going] : bolts) {
      if (n >= MOST * 2 - 2) break;
      const s = this.seen.get(b.id) ?? { at: this.time, lit: b.lit ? 1 : 0 };
      now.set(b.id, s);
      s.lit += ((b.lit ? 1 : 0) - s.lit) * Math.min(1, dt * 10);
      const own = ((b.id * 2654435761) >>> 0) / 4294967296;
      const age = this.time - s.at - BOLT_GLOW[0] - BOLT_GLOW[1] * own;
      const shown = Math.min(1, (this.time - s.at) / 0.3) * b.fade;
      this.col.copy(this.calm).lerp(hazard, s.lit);
      for (const kind of [0, 1]) {
        this.m4.makeTranslation(b.x, 0, -b.ahead);
        this.m4.elements[15] = rowW(b.row);
        this.mesh.setMatrixAt(n, this.m4);
        this.bolt.setXYZW(n, kind, age, kind ? b.fade : shown, own);
        this.tint.setXYZW(n, this.col.r, this.col.g, this.col.b, s.lit);
        n++;
      }
    }
    this.seen = now;
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = this.bolt.needsUpdate = this.tint.needsUpdate = n > 0;
  }
}
