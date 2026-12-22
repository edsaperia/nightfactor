/**
 * The sky behind the zeta range (Ed, 2026-12-06): a sun, a moon, stars, the
 * Milky Way, a galaxy made of the Dirichlet partial sums of zeta, an aurora or a
 * storm, whichever the palette has (src/render/skyLook.ts), blending from one
 * into the next as the palette drifts.
 *
 * One draw call: a quad over the whole screen, at the far plane, after the old
 * sky gradient and before the zeta range, so the range, the city and everything
 * else stand in front of it. Each pixel works out which way it looks and draws
 * whatever of the sky is there; the galaxy is a small texture worked out once.
 * It adds light over the gradient and covers it only where something solid is
 * (the sun's disc, the moon, cloud), and it is never bright enough to bloom or
 * throw a flare: the vanishing point, where obstacles appear, stays readable.
 * Not reflected in the wet road (the sun's streak there is drawn by the road).
 *
 * It also lights a few things from the horizon: the spires' rims, the tower
 * tops, the riders (a directional light) and the streak down the wet road, all
 * through `skyLight`, shared uniforms that are exactly zero when `look.sky` is 0.
 * Lightning flashes light the haze and the riders gently.
 *
 * Made quietly (no Math.random), after everything else, so at `look.sky` 0 the
 * picture is exactly as before it.
 */
import * as THREE from 'three';
import { perfNote } from '../perf';
import { quietly, paletteBlend, liveColorVersion } from './colors';
import { bend, BEND_START } from './bend';
import { NO_REFLECT } from './world';
import { skyLight } from './skyLight';

export { skyLight };
import {
  BOLT_SEGMENTS, blendSky, galaxyDensity, Lightning, makeSkyNow, skyFor, skyRandom, type SkyLook, type SkyNow,
} from './skyLook';

/** the far end of the road, as the zeta range takes the bend: the sky turns with the range */
const BEND_DEPTH = 290;
const GALAXY_SIZE = 256;


const VERT = /* glsl */ `
uniform mat4 uInvProj;
varying vec3 vView;
void main() {
  // The point on the far plane this corner looks at, in view space: linear across the screen, so it
  // interpolates exactly (a direction normalised here would not).
  vec4 v = uInvProj * vec4(position.xy, 1.0, 1.0);
  vView = v.xyz / v.w;
  gl_Position = vec4(position.xy, 0.99999, 1.0);
}
`;

const FRAG = /* glsl */ `
uniform float uAmount;
uniform float uTime;
uniform float uPix;
uniform vec4 uSun;
uniform mat3 uSunFrame;
uniform vec3 uSunTop;
uniform vec3 uSunBottom;
uniform vec4 uGlow;
uniform vec3 uGlowColor;
uniform vec2 uStars;
uniform float uMilky;
uniform vec4 uMoon;
uniform mat3 uMoonFrame;
uniform vec3 uMoonColor;
uniform vec4 uGal;
uniform mat3 uGalFrame;
uniform sampler2D tGalaxy;
uniform float uAurora;
uniform vec3 uAuroraLow;
uniform vec3 uAuroraHigh;
uniform float uStorm;
uniform vec3 uCloudColor;
uniform float uFlash;
uniform float uBoltAz;
uniform vec4 uBolt[${BOLT_SEGMENTS}];
uniform int uBoltCount;
uniform int uBoltMain;
uniform float uHaze;
uniform vec3 uHazeColor;
uniform mat4 uCamWorld;
uniform vec2 uBend;
varying vec3 vView;

float hash12(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float hash13(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float noise3(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash13(i), hash13(i + vec3(1.0, 0.0, 0.0)), f.x), mix(hash13(i + vec3(0.0, 1.0, 0.0)), hash13(i + vec3(1.0, 1.0, 0.0)), f.x), f.y),
             mix(mix(hash13(i + vec3(0.0, 0.0, 1.0)), hash13(i + vec3(1.0, 0.0, 1.0)), f.x), mix(hash13(i + vec3(0.0, 1.0, 1.0)), hash13(i + vec3(1.0, 1.0, 1.0)), f.x), f.y), f.z);
}
float fbm3(vec3 p) {
  float s = 0.0, a = 0.5;
  for (int i = 0; i < 4; i++) { s += a * noise3(p); p = p * 2.03 + 17.1; a *= 0.5; }
  return s;
}
/** Where d falls on a body's own little patch of sky (its frame: right, up, centre), in radians; z < 0 behind. */
vec3 onFrame(mat3 f, vec3 d) {
  float z = dot(d, f[2]);
  return vec3(dot(d, f[0]) / max(z, 1e-3), dot(d, f[1]) / max(z, 1e-3), z);
}
/** Sharp stars: at most one in each small cell of a cube round the sky, a few of them twinkling. */
vec3 starField(vec3 d, float density) {
  vec3 a = abs(d);
  vec2 uv; float face;
  if (a.x > a.y && a.x > a.z) { uv = d.yz / a.x; face = sign(d.x); }
  else if (a.y > a.z) { uv = d.xz / a.y; face = 2.0 + sign(d.y); }
  else { uv = d.xy / a.z; face = 4.0 + sign(d.z); }
  const float cells = 170.0;
  vec2 g = uv * cells;
  vec2 id = floor(g) + face * 197.0;
  float h = hash12(id);
  if (h > density) return vec3(0.0);
  vec2 c = vec2(0.25) + 0.5 * vec2(hash12(id + 3.7), hash12(id + 9.1));
  float r = length(fract(g) - c) / cells;
  float b = pow(hash12(id * 1.37 + 5.3), 5.0);
  float size = uPix * (0.55 + 0.6 * b);
  float s = exp(-r * r / (size * size));
  float tw = hash12(id + 21.0);
  if (tw > 0.86) s *= 0.55 + 0.45 * sin(uTime * (1.5 + 4.0 * tw) + tw * 40.0);
  vec3 col = mix(vec3(0.72, 0.82, 1.0), vec3(1.0, 0.86, 0.7), hash12(id + 13.0));
  return col * s * (0.12 + 1.1 * b);
}
float segDist(vec2 p, vec2 a, vec2 b) {
  vec2 pa = p - a, ba = b - a;
  float h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-9), 0.0, 1.0);
  return length(pa - ba * h);
}

void main() {
  vec3 view = normalize(vView);
  // The road's bend, as the zeta range takes it: the sky turns through the same angle.
  float far = ${(BEND_DEPTH - BEND_START).toFixed(1)};
  view.xy -= uBend * far * far * (-view.z / ${BEND_DEPTH.toFixed(1)});
  vec3 d = normalize(mat3(uCamWorld) * view);
  float el = asin(clamp(d.y, -1.0, 1.0));
  float az = atan(d.x, -d.z);
  vec3 col = vec3(0.0);
  float cover = 0.0;
  float elUp = max(el, 0.0);

  // The glow along the horizon, centred on the light, and the haze over it.
  if (uGlow.x > 0.0) {
    float da = az - uGlow.w;
    col += uGlowColor * uGlow.x * 0.55 * exp(-da * da / (uGlow.y * uGlow.y)) * exp(-elUp / uGlow.z);
  }
  if (uHaze > 0.0) col += uHazeColor * uHaze * 0.22 * exp(-elUp / 0.07);

  // Stars, fading out into the glow lower down; more of them along the Milky Way.
  float band = 0.0;
  if (uMilky > 0.0) {
    float x = dot(d, vec3(0.466, -0.683, -0.563));
    band = exp(-x * x / 0.022);
  }
  if (uStars.x > 0.0) {
    float up = smoothstep(uStars.y * 0.35, uStars.y, el);
    if (up > 0.0) {
      vec3 st = starField(d, 0.02 * (1.0 + 2.0 * band * uMilky)) * uStars.x * up;
      col += st;
      // A star cuts the frame's alpha, as the floating numbers do, so the lens leaves it sharp.
      cover = max(cover, clamp(dot(st, vec3(1.0)) * 1.5, 0.0, 1.0));
    }
  }
  // The Milky Way: a soft band of light, clumpy, with a dark rift of dust along it.
  if (uMilky > 0.0 && band > 0.01) {
    float x = dot(d, vec3(0.466, -0.683, -0.563));
    float clump = fbm3(d * 7.0);
    float rift = smoothstep(0.45, 0.7, fbm3(d * 11.0 + 3.0)) * exp(-(x - 0.015) * (x - 0.015) / 0.0016);
    float light = band * (0.25 + 0.95 * clump * clump) * (1.0 - 0.75 * rift);
    col += vec3(0.5, 0.56, 0.74) * light * uMilky * 0.26 * smoothstep(0.02, 0.2, el);
  }

  // The Dirichlet galaxy: the partial sums of zeta, as dust and glow, turning slowly.
  if (uGal.x > 0.0) {
    vec3 q = onFrame(uGalFrame, d);
    if (q.z > 0.0) {
      vec2 p = q.xy / uGal.y * 2.0;
      if (dot(p, p) < 2.2) {
        float ang = uGal.z + uTime * 0.012;
        float cs = cos(ang), sn = sin(ang);
        vec2 g = vec2(cs * p.x - sn * p.y, sn * p.x + cs * p.y);
        g.y /= 0.62;
        vec3 t = texture2D(tGalaxy, g * 0.5 + 0.5).rgb;
        float spark = step(0.93, hash12(floor(g * 160.0))) * t.b;
        vec3 gal = vec3(1.0, 0.9, 0.76) * t.r * 0.55 + vec3(0.58, 0.66, 1.0) * t.b * 0.4 + vec3(0.46, 0.38, 0.78) * t.g * 0.3 + vec3(0.9, 0.95, 1.0) * spark * 0.3;
        col += gal * uGal.x * smoothstep(0.03, 0.15, el);
      }
    }
  }

  // The aurora: curtains low over the horizon, folding and shimmering slowly.
  if (uAurora > 0.0) {
    float base = 0.05 + 0.022 * sin(az * 2.3 + uTime * 0.05) + 0.012 * sin(az * 5.1 - uTime * 0.08 + 1.3);
    float h = el - base;
    if (h > -0.03 && h < 0.5) {
      float curtain = exp(-max(h, 0.0) / 0.12) * smoothstep(-0.03, 0.01, h);
      float rays = 0.5 + 0.5 * sin(az * 46.0 + 3.0 * sin(az * 3.0 + uTime * 0.11) + uTime * 0.25);
      rays = 0.35 + 0.65 * rays * rays * rays;
      float fold = 0.55 + 0.45 * sin(az * 8.0 - uTime * 0.13 + 2.0 * sin(az * 1.7 + uTime * 0.03));
      float span = smoothstep(-1.5, -0.7, az) * (1.0 - smoothstep(0.7, 1.5, az));
      vec3 c = mix(uAuroraLow, uAuroraHigh, smoothstep(0.0, 0.28, h));
      col += c * curtain * rays * fold * span * uAurora * 0.5;
    }
  }

  // The moon, in its phase, with its dark side faintly lit by the earth; it hides the stars behind it.
  if (uMoon.x > 0.0) {
    vec3 q = onFrame(uMoonFrame, d);
    if (q.z > 0.0) {
      vec2 p = q.xy / uMoon.y;
      float r = length(p);
      float aa = uPix / uMoon.y * 1.5;
      float disc = 1.0 - smoothstep(1.0 - aa, 1.0 + aa, r);
      float ph = uMoon.z * 6.2831853;
      vec3 L = vec3(sin(ph), 0.0, -cos(ph));
      float lit = 1.0 - abs(uMoon.z * 2.0 - 1.0);
      if (disc > 0.0) {
        vec3 n = vec3(p, sqrt(max(0.0, 1.0 - dot(p, p))));
        float day = smoothstep(-0.03, 0.08, dot(n, L));
        float maria = 0.78 + 0.22 * smoothstep(0.35, 0.65, fbm3(vec3(p * 2.2, 4.0)));
        vec3 face = uMoonColor * (0.04 + 0.62 * day * maria * mix(0.7, 1.0, n.z));
        col = mix(col, face, disc * uMoon.x);
        cover = max(cover, disc * uMoon.x);
      }
      col += uMoonColor * uMoon.x * lit * 0.1 * exp(-max(r - 1.0, 0.0) * uMoon.y / 0.05);
    }
  }

  // The sun: a big disc low on the horizon, gold over magenta, its lower half cut in bands.
  if (uSun.x > 0.0) {
    vec3 q = onFrame(uSunFrame, d);
    if (q.z > 0.0) {
      vec2 p = q.xy / uSun.y;
      float r = length(p);
      float aa = uPix / uSun.y * 1.5;
      float disc = 1.0 - smoothstep(1.0 - aa, 1.0 + aa, r);
      if (disc > 0.0) {
        // The bands start just above the middle and widen downwards.
        float v = clamp((0.45 - p.y) / 1.45, 0.0, 1.0);
        float k = pow(v, 0.8) * 7.0;
        float gapW = clamp(0.1 + v * 0.5, 0.0, 0.55);
        // Anti-aliased over about a pixel: how fast the band pattern changes across the screen.
        float sa = 5.0 / 1.45 * pow(max(v, 0.05), -0.2) * uPix / uSun.y;
        float per = fract(k);
        float gap = p.y < 0.45 ? smoothstep(1.0 - gapW - sa, 1.0 - gapW + sa, per) * step(0.001, gapW) * uSun.z : 0.0;
        vec3 c = mix(uSunBottom, uSunTop, smoothstep(-0.55, 0.8, p.y));
        // Dimmed by the haze towards the horizon.
        c *= mix(0.45, 1.0, smoothstep(0.0, 0.12, el));
        float solid = disc * (1.0 - gap) * uSun.x;
        col = mix(col, c * 0.8, solid);
        cover = max(cover, solid);
      }
      col += mix(uSunBottom, uSunTop, 0.5) * uSun.x * 0.18 * exp(-max(r - 1.0, 0.0) * 2.2);
    }
  }

  // The storm: low cloud over the range, lit from within by the lightning.
  if (uStorm > 0.0 && el > -0.05 && el < 0.75) {
    vec3 cp = d * vec3(2.6, 7.0, 2.6) + vec3(uTime * 0.012, 0.0, uTime * 0.004);
    float n = fbm3(cp);
    float deck = smoothstep(0.0, 0.08, el) * (1.0 - smoothstep(0.38, 0.72, el));
    float c = smoothstep(0.38, 0.62, n) * deck;
    float near = exp(-abs(az - uBoltAz) / 0.45);
    vec3 cloud = uCloudColor * (0.6 + 0.6 * n) + vec3(0.55, 0.6, 0.8) * uFlash * near * (0.25 + 0.6 * n) * 0.55;
    col = mix(col, cloud, c * uStorm * 0.9);
    cover = max(cover, c * uStorm * 0.9);
    // The sky behind the range glows with the flash, so the spires stand dark against it.
    col += vec3(0.42, 0.46, 0.66) * uFlash * uStorm * 0.3 * (0.35 + 0.65 * near) * exp(-elUp / 0.25);
  }

  // The bolt itself: a jagged main channel and its forks, behind the range.
  if (uFlash > 0.0 && uBoltCount > 0) {
    vec2 p = vec2(az, el);
    float core = 0.0, halo = 0.0;
    for (int i = 0; i < ${BOLT_SEGMENTS}; i++) {
      if (i >= uBoltCount) break;
      vec4 s = uBolt[i];
      vec2 lo = min(s.xy, s.zw) - 0.03;
      vec2 hi = max(s.xy, s.zw) + 0.03;
      if (p.x < lo.x || p.y < lo.y || p.x > hi.x || p.y > hi.y) continue;
      float dd = segDist(p, s.xy, s.zw);
      float w = max(uPix * (i < uBoltMain ? 1.1 : 0.7), i < uBoltMain ? 0.0011 : 0.0006);
      core = max(core, exp(-dd * dd / (w * w)) * (i < uBoltMain ? 1.0 : 0.7));
      halo = max(halo, exp(-dd / 0.012));
    }
    col += vec3(0.82, 0.86, 1.0) * (core * 0.95 + halo * 0.18) * uFlash;
    cover = max(cover, core * uFlash);
  }

  // Never bright enough to bloom or throw a flare (the bloom starts at 1.0).
  col = min(col, vec3(0.82));
  gl_FragColor = vec4(col * uAmount, cover * uAmount);
  #include <colorspace_fragment>
}
`;

/** A body's frame on the sky: right, up and the direction to it, as the columns of a 3×3 matrix. */
function frameAt(az: number, el: number, out: THREE.Matrix3): THREE.Matrix3 {
  const c = new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el));
  const right = new THREE.Vector3().crossVectors(c, new THREE.Vector3(0, 1, 0)).normalize();
  const up = new THREE.Vector3().crossVectors(right, c);
  return out.set(right.x, up.x, c.x, right.y, up.y, c.y, right.z, up.z, c.z);
}

/** The galaxy's texture: the Dirichlet curve sharp (red), as a wide glow (green), and softly (blue). */
function makeGalaxyTexture(): THREE.DataTexture {
  const n = GALAXY_SIZE;
  const raw = galaxyDensity(n);
  const blur = (src: Float32Array, radius: number) => {
    const tmp = new Float32Array(n * n);
    const out = new Float32Array(n * n);
    const k: number[] = [];
    for (let i = -radius * 2; i <= radius * 2; i++) k.push(Math.exp(-(i * i) / (2 * radius * radius)));
    const sum = k.reduce((a, b) => a + b, 0);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      let s = 0;
      for (let i = 0; i < k.length; i++) { const xx = x + i - radius * 2; if (xx >= 0 && xx < n) s += src[y * n + xx] * k[i]; }
      tmp[y * n + x] = s / sum;
    }
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      let s = 0;
      for (let i = 0; i < k.length; i++) { const yy = y + i - radius * 2; if (yy >= 0 && yy < n) s += tmp[yy * n + x] * k[i]; }
      out[y * n + x] = s / sum;
    }
    return out;
  };
  const sharp = blur(raw, 1);
  const soft = blur(raw, 4);
  const wide = blur(raw, 14);
  const norm = (a: Float32Array) => {
    let m = 0;
    for (let i = 0; i < a.length; i++) m = Math.max(m, a[i]);
    return m > 0 ? 1 / m : 0;
  };
  const ks = norm(sharp), kb = norm(soft), kw = norm(wide);
  const data = new Uint8Array(n * n * 4);
  // A soft round edge, so the texture never shows its square.
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = y * n + x;
    const rx = (x + 0.5) / n * 2 - 1;
    const ry = (y + 0.5) / n * 2 - 1;
    const edge = 1 - THREE.MathUtils.smoothstep(Math.hypot(rx, ry), 0.8, 1.0);
    data[i * 4] = Math.round(255 * edge * Math.pow(sharp[i] * ks, 0.45));
    data[i * 4 + 1] = Math.round(255 * edge * Math.pow(wide[i] * kw, 0.45));
    data[i * 4 + 2] = Math.round(255 * edge * Math.pow(soft[i] * kb, 0.38));
    data[i * 4 + 3] = 255;
  }
  const tex = new THREE.DataTexture(data, n, n, THREE.RGBAFormat);
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

const v3 = (out: THREE.Vector3, c: readonly number[]) => out.set(c[0], c[1], c[2]);

export class SkyDome {
  readonly mesh: THREE.Mesh;
  /** light from the horizon on the riders (and a lightning flash), off while the sky is */
  readonly light: THREE.DirectionalLight;
  private uniforms: Record<string, THREE.IUniform>;
  private galaxy: THREE.DataTexture | null = null;
  private now: SkyNow = makeSkyNow();
  private key = '';
  private time = 0;
  private lightning = new Lightning(skyRandom(0x5eed5));
  private flashColor = new THREE.Color(0.6, 0.66, 0.9);
  /** the sky to show whatever the palette (`?sky=`), or '' to follow the palette */
  preset = '';
  /** called when thunder rolls, with its loudness (0 to 1) */
  onThunder: ((level: number) => void) | null = null;

  constructor() {
    const made = quietly(() => {
      const uniforms: Record<string, THREE.IUniform> = {
        uInvProj: { value: new THREE.Matrix4() },
        uCamWorld: { value: new THREE.Matrix4() },
        uBend: bend,
        uAmount: { value: 0 },
        uTime: { value: 0 },
        uPix: { value: 0.0016 },
        uSun: { value: new THREE.Vector4() },
        uSunFrame: { value: new THREE.Matrix3() },
        uSunTop: { value: new THREE.Vector3() },
        uSunBottom: { value: new THREE.Vector3() },
        uGlow: { value: new THREE.Vector4() },
        uGlowColor: { value: new THREE.Vector3() },
        uStars: { value: new THREE.Vector2() },
        uMilky: { value: 0 },
        uMoon: { value: new THREE.Vector4() },
        uMoonFrame: { value: new THREE.Matrix3() },
        uMoonColor: { value: new THREE.Vector3() },
        uGal: { value: new THREE.Vector4() },
        uGalFrame: { value: new THREE.Matrix3() },
        tGalaxy: { value: null },
        uAurora: { value: 0 },
        uAuroraLow: { value: new THREE.Vector3() },
        uAuroraHigh: { value: new THREE.Vector3() },
        uStorm: { value: 0 },
        uCloudColor: { value: new THREE.Vector3() },
        uFlash: { value: 0 },
        uBoltAz: { value: 0 },
        uBolt: { value: Array.from({ length: BOLT_SEGMENTS }, () => new THREE.Vector4()) },
        uBoltCount: { value: 0 },
        uBoltMain: { value: 0 },
        uHaze: { value: 0 },
        uHazeColor: { value: new THREE.Vector3() },
      };
      const material = new THREE.ShaderMaterial({
        uniforms, vertexShader: VERT, fragmentShader: FRAG,
        transparent: true, depthWrite: false, depthTest: true, fog: false,
        // Light added over the gradient; solid things (sun, moon, cloud) cover it by their alpha.
        blending: THREE.CustomBlending,
        blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
        // The frame's alpha is cut where it is solid or sharp (stars, the discs, a bolt), as the floating
        // numbers cut it, so the lens's depth blur leaves them crisp.
        blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
      });
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
      const mesh = new THREE.Mesh(geometry, material);
      mesh.frustumCulled = false;
      // After the old sky gradient (-10), before the zeta range (-9).
      mesh.renderOrder = -9.5;
      mesh.layers.set(NO_REFLECT);
      mesh.visible = false;
      mesh.onBeforeRender = (_r, _s, camera) => {
        uniforms.uInvProj.value.copy((camera as THREE.PerspectiveCamera).projectionMatrixInverse);
        uniforms.uCamWorld.value.copy(camera.matrixWorld);
      };
      // Always in the scene, at no intensity when the sky is off or faded out (hyperspace): a light coming or
      // going changes the shader of everything lit, and every one of them would be compiled again in one
      // frame (a freeze of seconds on an iPhone, Ed 2026-12-07, on the way into hyperspace).
      const light = new THREE.DirectionalLight(0xffffff, 0);
      return { mesh, uniforms, light };
    });
    this.mesh = made.mesh;
    this.uniforms = made.uniforms;
    this.light = made.light;
  }

  /** A new run: the storm starts over. */
  reset(): void {
    this.lightning.reset();
  }

  /** Strike lightning now (whatever the sky; drawn only where there is a storm). */
  strike(): void {
    this.lightning.strike();
  }

  /** the flash now (0 to 1), for what the view lights with it */
  get flash(): number {
    return skyLight.uSkyFlash.value;
  }

  /** Work out the sky for the palette (or `preset`) as it is now; only when either has changed. */
  private refresh(): void {
    const blend = paletteBlend();
    const key = `${this.preset}|${liveColorVersion()}`;
    if (key === this.key) return;
    if (this.preset && !this.key.startsWith(`${this.preset}|`)) perfNote(`new sky ${this.preset}`);
    this.key = key;
    let a: SkyLook, b: SkyLook, w: number;
    if (this.preset) {
      a = b = skyFor(this.preset);
      w = 0;
    } else {
      a = skyFor(blend.from.id);
      b = skyFor(blend.to.id);
      w = blend.from === blend.to ? 0 : blend.w;
    }
    const s = blendSky(a, b, w, this.now);
    const u = this.uniforms;
    u.uSun.value.set(s.sun, s.sunR, s.stripes, 0);
    frameAt(s.sunAz, s.sunEl, u.uSunFrame.value);
    v3(u.uSunTop.value, s.sunTop);
    v3(u.uSunBottom.value, s.sunBottom);
    u.uGlow.value.set(s.glow, s.glowWidth, s.glowHeight, s.lightAz);
    v3(u.uGlowColor.value, s.glowColor);
    u.uStars.value.set(s.stars, s.starsFrom);
    u.uMilky.value = s.milky;
    u.uMoon.value.set(s.moon, s.moonR, s.moonPhase, 0);
    frameAt(s.moonAz, s.moonEl, u.uMoonFrame.value);
    v3(u.uMoonColor.value, s.moonColor);
    u.uGal.value.set(s.galaxy, s.galSize, s.galTilt, 0);
    frameAt(s.galAz, s.galEl, u.uGalFrame.value);
    u.uAurora.value = s.aurora;
    v3(u.uAuroraLow.value, s.auroraLow);
    v3(u.uAuroraHigh.value, s.auroraHigh);
    u.uStorm.value = s.storm;
    v3(u.uCloudColor.value, s.cloudColor);
    u.uHaze.value = s.haze;
    v3(u.uHazeColor.value, s.hazeColor);
    skyLight.uSkyLightDir.value.set(Math.sin(s.lightAz) * Math.cos(s.lightEl), Math.sin(s.lightEl), -Math.cos(s.lightAz) * Math.cos(s.lightEl));
  }

  /**
   * @param dt seconds of game time
   * @param amount `look.sky`: 0 draws nothing (and leaves every shared light at zero), 1 the whole sky
   * @param camera what the frame is drawn from (for the size of a pixel on the sky)
   * @param heightPx the frame's height in pixels
   */
  update(dt: number, amount: number, camera: THREE.PerspectiveCamera, heightPx: number): void {
    const show = amount > 0;
    this.mesh.visible = show;
    if (!show) {
      skyLight.uSkyRim.value.set(0, 0, 0, 0);
      skyLight.uSkyStreak.value.set(0, 0, 0, 0);
      skyLight.uSkyShade.value = 0;
      skyLight.uSkyFlash.value = 0;
      this.light.intensity = 0;
      return;
    }
    const k = Math.min(1, amount);
    if (!this.galaxy) {
      this.galaxy = quietly(() => makeGalaxyTexture());
      this.uniforms.tGalaxy.value = this.galaxy;
    }
    this.refresh();
    const s = this.now;
    this.time += dt;
    const u = this.uniforms;
    u.uAmount.value = k;
    u.uTime.value = this.time;
    u.uPix.value = (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))) / Math.max(1, heightPx);

    // Lightning, while there is a storm.
    const thunder = this.lightning.update(dt, s.storm * s.bolts);
    if (thunder > 0 && this.onThunder) this.onThunder(thunder * k);
    const bolt = this.lightning.bolt;
    const flash = s.storm * s.bolts > 0 ? this.lightning.flash * Math.min(1, s.storm * s.bolts) : 0;
    u.uFlash.value = flash;
    skyLight.uSkyFlash.value = flash * k;
    if (bolt && flash > 0) {
      for (let i = 0; i < bolt.count; i++) u.uBolt.value[i].fromArray(bolt.seg, i * 4);
      u.uBoltCount.value = bolt.count;
      u.uBoltMain.value = bolt.main;
      u.uBoltAz.value = bolt.seg[0];
    } else u.uBoltCount.value = 0;

    // Light from the horizon: rims, the streak down the road, the riders.
    const lc = s.lightColor;
    skyLight.uSkyRim.value.set(lc[0], lc[1], lc[2], s.rim * k);
    skyLight.uSkyStreak.value.set(lc[0], lc[1], lc[2], s.streak * k);
    skyLight.uSkyShade.value = 0.45 * s.sun * k;
    const L = skyLight.uSkyLightDir.value;
    // Raised well above the horizon for the riders, so it catches their shoulders and helmets from ahead.
    this.light.position.set(L.x * 100, Math.max(L.y, 0.45) * 100, L.z * 100);
    this.light.color.setRGB(lc[0], lc[1], lc[2]);
    this.light.intensity = s.rim * k * 0.8;
    if (flash > 0) {
      // A flash lights the riders from behind the range, gently.
      this.light.color.lerp(this.flashColor, flash);
      this.light.intensity += flash * k * 1.4;
    }
  }

  /** Just before drawing: the light's direction as the camera sees it, for the road's streak. */
  aim(camera: THREE.Camera): void {
    if (!this.mesh.visible) return;
    camera.updateMatrixWorld();
    skyLight.uSkyLightView.value.copy(skyLight.uSkyLightDir.value).transformDirection(camera.matrixWorldInverse);
  }

  dispose(): void {
    this.galaxy?.dispose();
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}
