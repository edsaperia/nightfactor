/**
 * The bodies of the nights (Ed, 2026-12-23, question 736; nights.ts deals them): moons in layers, thin, rising huge, twinned, broken;
 * one whose lights are the primes, on Ulam's spiral wrapped over a ball; a black hole; and the nebula, which fills its part of the
 * sky. Flat shapes in flat tones of the live palette, after the coordinator's sketch.
 *
 * A patch of sky just large enough for the one that is up, as far off as the stars and behind the mountains: one draw call, none on the
 * nights that fill the whole sky (cloudSky.ts). One program for them all, so nothing is compiled as they change. The nebula's
 * shape is baked once, with the rest, before play: a small map of how thick it is, with no colour in it.
 */
import * as THREE from 'three';
import { keepUntwisted } from './bend';
import { nightNow, skyUniforms, TONES_GLSL } from './cloudLight';
import type { NightId } from './nights';

/** each drawn here: its number in the shader, and how far its patch reaches from its middle, in its own half widths */
const DRAWN: Partial<Record<NightId, [number, number, number]>> = {
  layers: [1, 1.05, 1.05], crescent: [2, 1.45, 1.08], rising: [3, 1.05, 1.05], twins: [4, 1.25, 1.08], primes: [5, 1.05, 1.05], broken: [6, 2.35, 1.45], hole: [7, 2.45, 1.95], nebula: [8, 4.3, 2.05],
};
/** the nebula's map */
const NEB_W = 384, NEB_H = 184;

const VERT = /* glsl */ `
uniform vec3 uLamp;
uniform vec4 uPatch; // half its width and height, in the body's own half width; and the tangent of that
varying vec2 vAt;
varying float vHigh;
void main() {
  vec3 right = normalize(vec3(-uLamp.z, 0.0, uLamp.x)), up = cross(right, uLamp);
  vAt = position.xy * uPatch.xy;
  vec3 d = uLamp + (right * vAt.x + up * vAt.y) * uPatch.z;
  vHigh = d.y / length(d.xz);
  // (turned as the game's camera heads: levelSky.ts)
  gl_Position = projectionMatrix * vec4(mat3(modelViewMatrix) * d * 100.0, 1.0);
  // (behind all there is but the sky)
  gl_Position.z = gl_Position.w * 0.99999;
}
`;
const FRAG = /* glsl */ `
varying vec2 vAt;
varying float vHigh;
uniform int uWhich;
uniform float uUp, uPhase, uTime;
uniform sampler2D uNebula;
${TONES_GLSL}
float aa;
vec4 acc;
float h1(float n) { return fract(sin(n * 127.1 + 3.3) * 43758.5453); }
void over(vec3 c, float a) { acc = vec4(c * a + acc.rgb * (1.0 - a), a + acc.a * (1.0 - a)); }
// how much of a pixel is inside, d its distance out from an edge
float in_(float d) { return clamp(0.5 - d / aa, 0.0, 1.0); }
void disc(vec2 p, float r, vec3 c, float a) { over(c, a * in_(length(p) - r)); }
mat2 turn(float a) { float c = cos(a), s = sin(a); return mat2(c, s, -s, c); }
// the lit face's own tone: the palette's last, paler; no brighter than anything on the road
vec3 lit() { return mix(uC3, vec3(0.62), 0.35); }
// a sea: a blot, not round
float blot(vec2 p, float r, float s) { vec2 q = vec2(p.x / 1.15, -p.y); float w = atan(q.y, q.x); return length(q) - r * (1.0 + 0.24 * sin(w * 2.0 + s) + 0.13 * sin(w * 3.0 + s * 2.1) + 0.07 * sin(w * 5.0 + s * 3.0)); }
vec4 sea(int i) { return i == 0 ? vec4(-0.30, 0.34, 0.30, 1.0) : i == 1 ? vec4(0.20, 0.42, 0.21, 2.4) : i == 2 ? vec4(0.36, 0.08, 0.20, 4.0) : i == 3 ? vec4(-0.44, -0.10, 0.24, 5.2) : vec4(0.02, -0.04, 0.13, 0.4); }
vec3 crater(int i) {
  return i == 0 ? vec3(0.10, -0.56, 0.13) : i == 1 ? vec3(-0.22, -0.44, 0.08) : i == 2 ? vec3(0.46, -0.36, 0.10) : i == 3 ? vec3(-0.58, -0.46, 0.06) : i == 4 ? vec3(0.30, -0.72, 0.06)
    : i == 5 ? vec3(-0.08, -0.30, 0.05) : i == 6 ? vec3(0.62, -0.06, 0.05) : i == 7 ? vec3(-0.12, -0.76, 0.07) : i == 8 ? vec3(0.56, 0.42, 0.06) : vec3(-0.70, 0.12, 0.05);
}
// a moon's face, its half width r: seas and craters, and the night side laid over it in steps
void face(vec2 at, float r, float phase, vec3 L) {
  vec2 p = at / r;
  float keep = aa, whole = in_((length(p) - 1.0) * r);
  if (whole <= 0.0) return;
  vec4 was = acc;
  aa /= r;
  over(L, 1.0);
  over(mix(L, uC2, 0.16), in_(0.97 - length(p + vec2(0.07, -0.07))) );
  for (int i = 0; i < 5; i++) {
    vec4 s = sea(i);
    over(mix(L, uC2, 0.42), in_(blot(p - s.xy, s.z, s.w)));
    over(mix(L, uC1, 0.42), in_(blot(p - s.xy - vec2(0.02, -0.03), s.z * 0.66, s.w + 0.5)));
  }
  for (int i = 0; i < 10; i++) {
    vec3 k = crater(i);
    vec2 q = p - k.xy;
    if (dot(q, q) > 0.05) continue;
    // (seen aslant towards the edge)
    vec2 o = normalize(k.xy);
    q = vec2(dot(q, o) / max(0.4, sqrt(1.0 - dot(k.xy, k.xy))), dot(q, vec2(-o.y, o.x)));
    disc(q, k.z * 1.18, mix(L, vec3(0.7), 0.55), 1.0);
    disc(q, k.z, mix(L, uC1, 0.40), 1.0);
    disc(p - k.xy - vec2(0.24, -0.20) * k.z, k.z * 0.72, mix(L, uC2, 0.25), 1.0);
  }
  if (phase > 0.0) {
    vec2 q = turn(0.42) * p;
    float x = sqrt(max(0.0, 1.0 - q.y * q.y));
    vec3 D = mix(ramp(0.16), ramp(0.34), 0.35);
    for (int i = 0; i < 6; i++) over(mix(D, uC1, 0.22 * (1.0 - float(i) / 6.0)), (i == 5 ? 0.97 : 0.34) * in_(cos(clamp(phase + (float(i) - 3.0) * 0.045, 0.0, 1.0) * 3.14159) * x - q.x));
  }
  aa = keep;
  acc = mix(was, acc, whole);
}
void thin(vec2 p) {
  vec3 dark = mix(ramp(0.24), uC1, 0.16);
  disc(p, 1.0, dark, 1.0);
  float whole = in_(length(p) - 1.0);
  if (whole > 0.0) for (int i = 0; i < 5; i++) { vec4 s = sea(i); over(mix(dark, uC1, 0.18), whole * in_(blot(p - s.xy, s.z, s.w))); }
  // the lit edge, brightest outermost
  vec2 q = turn(-0.42) * p;
  float x = sqrt(max(0.0, 1.0 - q.y * q.y));
  for (int i = 0; i < 4; i++) {
    float k = i == 0 ? 0.70 : i == 1 ? 0.78 : i == 2 ? 0.86 : 0.92;
    over(i == 0 ? mix(uC2, uC1, 0.35) : i == 1 ? uC2 : i == 2 ? mix(uC2, uC3, 0.6) : lit(), whole * in_(q.x + k * x));
  }
  // and a planet near it
  disc(p - vec2(1.22, 0.62), 0.13, uC3, 0.22);
  disc(p - vec2(1.22, 0.62), 0.045, vec3(0.62), 1.0);
}
void rising(vec2 p) {
  // in bands, paler to its top, and cut across more and more towards the ground
  float whole = in_(length(p) - 1.0);
  if (whole <= 0.0) return;
  float i = clamp((1.0 - p.y) / 0.13, 0.0, 8.0), n = floor(i), f = smoothstep(0.0, 1.0, (i - n) / max(1e-4, aa / 0.13));
  over(mix(lit(), uC2, clamp((n - 1.0 + f) / 6.0, 0.0, 1.0)), whole);
  for (int k = 0; k < 4; k++) { vec4 s = sea(k); over(uC2, 0.30 * whole * in_(blot(p - s.xy - vec2(0.0, 0.10), s.z, s.w))); }
  float cut = 0.0;
  for (int k = 0; k < 6; k++) { float y = 0.46 - float(k) * 0.082, h = 0.006 + 0.0065 * float(k); cut = max(cut, in_(abs(p.y - y) - h)); }
  // (dimmer low down, where the road goes and things on it are first seen)
  acc.rgb = mix(uC1 * 0.75, acc.rgb / max(acc.a, 1e-4), 0.25 + 0.75 * smoothstep(0.05, 0.24, vHigh)) * acc.a;
  acc *= 1.0 - cut;
}
bool prime(float n) {
  if (n < 2.0) return false;
  for (int i = 0; i < 11; i++) {
    float d = i == 0 ? 2.0 : i == 1 ? 3.0 : i == 2 ? 5.0 : i == 3 ? 7.0 : i == 4 ? 11.0 : i == 5 ? 13.0 : i == 6 ? 17.0 : i == 7 ? 19.0 : i == 8 ? 23.0 : i == 9 ? 29.0 : 31.0;
    if (n == d) return true;
    if (mod(n, d) < 0.5) return false;
  }
  return true;
}
void primes(vec2 p) {
  float r = length(p);
  disc(p, 1.0, mix(ramp(0.12), uC0, 0.35), 1.0);
  if (r > 0.999) return;
  // the numbers wound out from the middle (Ulam's spiral), laid over the near half of a ball: the nearest to here
  vec2 u = r > 1e-4 ? p / r * asin(r) / 1.5708 * 15.0 : p * 15.0, c = floor(u + 0.5);
  float d = length(c) / 15.0;
  if (d > 0.985) return;
  float k = max(abs(c.x), abs(c.y)), m = (2.0 * k + 1.0) * (2.0 * k + 1.0);
  float n = c.y == -k ? m - (k - c.x) : c.x == -k ? m - 2.0 * k - (c.y + k) : c.y == k ? m - 4.0 * k - (c.x + k) : m - 6.0 * k - (k - c.y);
  if (!prime(n)) return;
  vec2 o = d > 1e-4 ? normalize(c) * sin(d * 1.5708) : vec2(0.0);
  float z = sqrt(max(0.0, 1.0 - dot(o, o))), l = clamp(0.62 - 0.52 * o.x + 0.42 * o.y, 0.0, 1.0);
  disc(p - o, 0.047 * (0.45 + 0.6 * z), min(ramp(0.52 + 0.50 * floor(l * 6.0) / 6.0), vec3(0.7)), 1.0);
}
float crack(float y) {
  // where it broke, from its top down
  if (y > 0.62) return mix(0.16, 0.30, (y - 0.62) / 0.48);
  if (y > 0.36) return mix(0.34, 0.16, (y - 0.36) / 0.26);
  if (y > 0.05) return mix(0.10, 0.34, (y - 0.05) / 0.31);
  if (y > -0.22) return mix(0.30, 0.10, (y + 0.22) / 0.27);
  if (y > -0.52) return mix(0.06, 0.30, (y + 0.52) / 0.30);
  if (y > -0.80) return mix(0.22, 0.06, (y + 0.80) / 0.28);
  return mix(0.10, 0.22, (y + 1.1) / 0.30);
}
void broken(vec2 p) {
  float x = p.x - crack(p.y);
  if (x < aa) {
    face(p, 1.0, 0.0, lit());
    float whole = in_(length(p) - 1.0);
    // the break's own edge, glowing
    over(uC1, whole * in_(-0.15 - x));
    over(uC2, whole * in_(-0.09 - x));
    over(vec3(0.62), whole * in_(-0.035 - x));
    acc *= in_(x * 0.72);
  }
  // what came off it, drifting away, each a cut stone in three tones
  for (int i = 0; i < 8; i++) {
    float f = float(i);
    vec2 c = i == 0 ? vec2(0.62, 0.55) : i == 1 ? vec2(0.80, 0.10) : i == 2 ? vec2(0.60, -0.18) : i == 3 ? vec2(0.74, -0.52) : i == 4 ? vec2(0.40, -0.74) : i == 5 ? vec2(0.46, 0.12) : i == 6 ? vec2(0.42, 0.78) : vec2(0.92, -0.24);
    float off = 0.30 + 0.40 * h1(f + 2.0) + 0.02 * sin(uTime * 0.3 + f), r = 0.13 + 0.12 * h1(f + 7.0);
    vec2 q = p - vec2(c.x + off * (c.x + 0.15), c.y + off * c.y * 0.8);
    if (dot(q, q) > r * r * 1.3) continue;
    q = turn(h1(f) * 6.0 + uTime * 0.04 * (h1(f + 4.0) - 0.5)) * q;
    float w = atan(q.y, q.x) + 3.14159, d = -1.0;
    for (int j = 0; j < 6; j++) { float g = (float(j) + 0.35 * h1(f * 9.0 + float(j))) * 1.0472; d = max(d, dot(q, vec2(cos(g), sin(g))) - r * (0.72 + 0.20 * h1(f * 5.0 + float(j)))); }
    over(w < 2.6 ? mix(lit(), uC2, 0.2) : w < 4.4 ? mix(lit(), uC1, 0.5) : mix(uC1, uC0, 0.4), in_(d));
  }
  // and dust
  if (p.x > 0.3) {
    vec2 g = p * 7.0, c = floor(g);
    float s = h1(c.x * 17.3 + c.y * 91.7);
    if (s < 0.62 - 0.16 * abs(c.x - 6.0) * 0.4 && abs(p.y) < 0.55 + 0.45 * p.x) disc((g - c - 0.25 - 0.5 * vec2(h1(s * 71.0), h1(s * 37.0))) / 7.0, 0.008 + 0.016 * h1(s * 13.0), mix(uC2, uC3, s), 0.9);
  }
}
// half a ring seen nearly edge on: between two ellipses, the far half (s 1) or the near (-1)
float ring(vec2 q, float a, float b, float s) { float e = length(vec2(q.x, q.y / 0.13)); return in_((e - a) * 0.35) * in_((b - e) * 0.35) * step(0.0, q.y * s); }
void hole(vec2 p) {
  // stars drawn out into arcs round it
  float r = length(p), g = floor(r * 9.0), w = atan(p.y, p.x) / 6.28318 + 0.5, n = floor(5.0 + g * 0.7), c = floor(w * n), s = h1(g * 13.0 + c * 7.7);
  if (g > 12.0 && s < 0.34 && r < 2.4) { float f = fract(w * n); over(vec3(0.6, 0.6, 0.72), 0.5 * in_(abs(r - (g + 0.5) / 9.0) - 0.006) * smoothstep(0.2, 0.25, f) * smoothstep(0.75, 0.7, f)); }
  p /= 0.74;
  aa /= 0.74;
  vec2 q = turn(-0.16) * p;
  vec3 a1 = mix(uC1, uC0, 0.35), a4 = mix(uC2, uC3, 0.55);
  for (int h = 0; h < 2; h++) {
    float sd = h == 0 ? 1.0 : -1.0;
    if (h == 1) {
      // its light bent up over it and round under, ring in ring; and the hole itself
      vec2 e = vec2(p.x, (p.y - 0.05) / 0.97);
      disc(e, 1.62, mix(uC1, uC0, 0.3), 1.0);
      disc(e, 1.47, uC1, 1.0);
      disc(e, 1.33, uC2, 1.0);
      disc(e, 1.20, uC3, 1.0);
      disc(p, 1.07, vec3(0.66, 0.65, 0.60), 1.0);
      disc(p, 1.02, vec3(0.0015, 0.001, 0.004), 1.0);
    }
    over(a1, ring(q, 2.9, 2.45, sd));
    over(uC1, ring(q, 2.5, 2.05, sd));
    over(uC2, ring(q, 2.1, 1.7, sd));
    over(a4, ring(q, 1.75, 1.32, sd));
  }
  over(vec3(0.66, 0.65, 0.60), ring(q, 1.42, 1.32, -1.0));
}
void nebula(vec2 p) {
  vec2 m = texture2D(uNebula, vec2(p.x / 8.6 + 0.5, 0.5 - p.y / 4.1)).rg;
  float z = m.r, w = max(fwidth(z) * 0.75, 0.002), k = 0.0;
  vec3 c = vec3(0.0);
  #define LAYER(at, col, al) { float i = smoothstep(at - w, at + w, z); c = mix(c, col, i); k = mix(k, al, i); }
  LAYER(0.13, mix(uC0, ramp(0.2), 0.3), 0.45)
  LAYER(0.22, uC0, 0.70)
  LAYER(0.31, mix(uC0, uC1, 0.6), 0.88)
  LAYER(0.40, uC1, 0.94)
  LAYER(0.49, mix(uC1, uC2, 0.6), 0.98)
  LAYER(0.58, uC2, 1.0)
  LAYER(0.68, mix(uC2, uC3, 0.6), 1.0)
  LAYER(0.78, uC3 * 0.92, 1.0)
  // dust lying before it
  float d = max(fwidth(m.g) * 0.75, 0.002), i = smoothstep(0.60 - d, 0.60 + d, m.g) * smoothstep(0.20, 0.26, z);
  c = mix(c, mix(ramp(0.1), uC0, 0.35), i);
  over(c, mix(k, 0.92, i));
  for (int j = 0; j < 9; j++) {
    float f = float(j), r = 0.018 + 0.03 * h1(f + 25.0);
    vec2 s = p - vec2((h1(f + 5.0) - 0.5) * 5.2, (h1(f + 15.0) - 0.5) * 2.2);
    disc(s, r * 3.0, uC3, 0.22);
    disc(s, r, vec3(0.62), 1.0);
  }
  // (dimmer low down)
  acc *= 0.35 + 0.65 * smoothstep(0.03, 0.20, vHigh);
}
void main() {
  // (gone before the mountains' feet, which fade into the haze: it must not be seen again under them as it sets)
  if (vHigh < 0.05) discard;
  aa = max(fwidth(vAt.x) + fwidth(vAt.y), 1e-5) * 0.6;
  acc = vec4(0.0);
  if (uWhich == 1) face(vAt, 1.0, uPhase, lit());
  else if (uWhich == 2) thin(vAt);
  else if (uWhich == 3) rising(vAt);
  else if (uWhich == 4) {
    face(vAt - vec2(0.62, 0.40), 0.50, uPhase, mix(uC2, uC3, 0.45));
    acc *= 1.0 - in_(length(vAt + vec2(0.22)) - 0.76);
    face(vAt + vec2(0.22), 0.72, uPhase, lit());
  } else if (uWhich == 5) primes(vAt);
  else if (uWhich == 6) broken(vAt);
  else if (uWhich == 7) hole(vAt);
  else nebula(vAt);
  gl_FragColor = acc * uUp * smoothstep(0.05, 0.11, vHigh);
  if (any(isnan(gl_FragColor)) || any(isinf(gl_FragColor))) gl_FragColor = vec4(0.0);
}
`;

/** The nebula's shape: how thick it is (red) and the dust before it (green). No colour; the same every time. */
export function bakeNebula(w = NEB_W, h = NEB_H): Uint8Array {
  const h1 = (n: number) => { const x = Math.sin(n * 127.1 + 3.3) * 43758.5453; return x - Math.floor(x); }, clamp = (x: number) => Math.max(0, Math.min(1, x));
  // (the noise's own grid of numbers, once: the baking asks for them millions of times)
  const G = 256, grid = Float32Array.from({ length: G * G }, (_, i) => h1((i % G) * 17.3 + Math.floor(i / G) * 91.7));
  const v2 = (x: number, y: number) => { const i = Math.floor(x), j = Math.floor(y), f = x - i, e = y - j, u = f * f * (3 - 2 * f), v = e * e * (3 - 2 * e), a = i & 255, b = (i + 1) & 255, c = (j & 255) * G, d = ((j + 1) & 255) * G; return (grid[c + a] * (1 - u) + grid[c + b] * u) * (1 - v) + (grid[d + a] * (1 - u) + grid[d + b] * u) * v; };
  const fb = (x: number, y: number) => v2(x, y) * 0.5 + v2(x * 2.1 + 9, y * 2.1) * 0.27 + v2(x * 4.3, y * 4.3 + 5) * 0.15 + v2(x * 8.7 + 2, y * 8.7) * 0.08;
  const out = new Uint8Array(w * h * 2);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const u = (x / (w - 1) - 0.5) * 2, v = (y / (h - 1) - 0.5) * 2, wx = fb(u * 2 + 4, v * 1.4 + 8), wy = fb(u * 2 + 20, v * 1.4 + 3), n = fb(u * 2.4 + wx * 2.2, v * 1.5 + wy * 2.2 + 30), d = fb(u * 3.4 + wy * 3 + 60, v * 2.6 + wx * 2);
    const e = 1 - Math.hypot(u * 0.98, (v + u * 0.28) * 1.12) ** 1.7, i = (y * w + x) * 2;
    out[i] = Math.round(255 * clamp(clamp(n * 1.55 - 0.3) * clamp(e * 1.6) + 0.1 * clamp(e)));
    out[i + 1] = Math.round(255 * clamp(d));
  }
  return out;
}

export class NightBodies {
  readonly mesh: THREE.Mesh;
  /** how much of the sky is the nights' (the game's city has its own) */
  amount = 1;
  private readonly own = { uWhich: { value: 1 }, uUp: { value: 1 }, uPhase: { value: 0 }, uPatch: { value: new THREE.Vector4() }, uNebula: { value: null as THREE.Texture | null } };
  constructor() {
    const map = new THREE.DataTexture(bakeNebula(), NEB_W, NEB_H, THREE.RGFormat);
    map.minFilter = map.magFilter = THREE.LinearFilter;
    map.unpackAlignment = 1;
    map.needsUpdate = true;
    this.own.uNebula.value = map;
    const { uC0, uC1, uC2, uC3, uTones, uSoft, uLamp, uTime } = skyUniforms;
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG, uniforms: { uC0, uC1, uC2, uC3, uTones, uSoft, uLamp, uTime, ...this.own }, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    }));
    keepUntwisted(this.mesh.material as THREE.Material);
    // (after the sky, before the mountains)
    this.mesh.renderOrder = -9.3;
    this.mesh.frustumCulled = false;
    this.mesh.name = 'night body';
  }
  /** Each frame, once setNight has said what is up. */
  update(): void {
    const d = DRAWN[nightNow.id], u = this.own;
    // (with none up it draws nothing, but is never hidden: its program is made at load with the rest, and not as the first one rises)
    const on = d && nightNow.up > 0.001;
    this.mesh.geometry.setDrawRange(0, on ? Infinity : 0);
    if (!on) return;
    u.uWhich.value = d[0];
    // (a body sets whole; what fills the sky fades)
    u.uUp.value = (nightNow.id === 'nebula' ? nightNow.up : 1) * nightNow.fade * this.amount;
    u.uPhase.value = nightNow.phase;
    u.uPatch.value.set(d[1], d[2], Math.tan(nightNow.size), 0);
  }
}
