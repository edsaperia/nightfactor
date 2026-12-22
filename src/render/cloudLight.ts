/**
 * The one light of the whole sky, shared by the clouds (clouds.ts), the sky behind them (cloudSky.ts) and the distant
 * lightning: a sunset, the moon, a storm, the aurora, or part way from one to another. The same on every level.
 */
import * as THREE from 'three';
import type { RGB } from './caveColours';
import { CLOUD_PRIMES, cloudColours } from './cloudColours';
import { liveColorVersion, primeColor } from './colors';

export const SKY_LIGHTS = ['sunset', 'moon', 'storm', 'aurora'] as const;
export type SkyLight = (typeof SKY_LIGHTS)[number];
/** where each light comes from (a heading of 0 looks along -z); the storm's own is dim and from high up */
const FROM: Record<SkyLight, THREE.Vector3> = {
  sunset: new THREE.Vector3(0.10, 0.055, -1).normalize(),
  moon: new THREE.Vector3(-0.34, 0.40, -1).normalize(),
  storm: new THREE.Vector3(0.1, 0.5, -0.6).normalize(),
  aurora: new THREE.Vector3(0.05, 0.55, -0.8).normalize(),
};
/** how it is drawn, for the test page's sliders */
export const CLOUD_LOOK = {
  /** flat tones from dark to light, and how soft their edges are (0 a pixel) */
  tones: 9, soft: 0.1,
  /** how bright the clouds are, up among them and from below */
  bright: 1, below: 0.62,
  /** the small folds drawn on them */
  folds: 0.55,
  green: 0.65,
  /** effects offered: shafts of sunlight, rain far off, the storm's glow on the beat */
  shafts: 0, rain: 0, beat: 0,
};
/** the most strikes alight at once */
export const STRIKES = 3;

/** what every program here reads: one set of uniforms, changed in place */
export const skyUniforms = {
  uC0: { value: new THREE.Color() }, uC1: { value: new THREE.Color() }, uC2: { value: new THREE.Color() }, uC3: { value: new THREE.Color() },
  uAurora: { value: new THREE.Color() }, uAuroraTop: { value: new THREE.Color() },
  /** how much of each light, in SKY_LIGHTS' order */
  uLight: { value: new THREE.Vector4(1, 0, 0, 0) },
  uSun: { value: FROM.sunset.clone() }, uMoon: { value: FROM.moon.clone() },
  uTones: { value: 9 }, uSoft: { value: 0.1 }, uTime: { value: 0 },
  uShafts: { value: 0 }, uRain: { value: 0 }, uBeat: { value: 0 },
  /** each strike's glow: two places along it, and how strong now (w) */
  uGlow: { value: Array.from({ length: STRIKES * 2 }, () => new THREE.Vector4()) },
};
/** the palette's ramp of tones, and flat layers whose edges are just softened */
export const TONES_GLSL = /* glsl */ `
uniform vec3 uC0, uC1, uC2, uC3;
uniform float uTones, uSoft;
vec3 ramp(float q) {
  q = clamp(q, 0.0, 1.0);
  vec3 dark = uC0 * 0.10 + vec3(0.0010, 0.0008, 0.0026);
  return q < 0.3 ? mix(dark, uC0, q / 0.3) : q < 0.6 ? mix(uC0, uC1, (q - 0.3) / 0.3) : q < 0.85 ? mix(uC1, uC2, (q - 0.6) / 0.25) : mix(uC2, uC3, (q - 0.85) / 0.15);
}
float band(float q, float n) {
  float t = q * n, i = floor(t), f = t - i, s = clamp(max(uSoft, fwidth(t) * 0.75), 0.0, 0.5);
  return (i + smoothstep(0.5 - s, 0.5 + s, f)) / n;
}
`;

let coloured = -1, green = -1;
const from: RGB[] = [[0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0]];
/** Each frame: the palette's colours, if it has moved on, and the settings. `beat` is 0 to 1, strongest on the beat. */
export function updateSky(dt: number, beat = 0): void {
  const u = skyUniforms;
  u.uTime.value += dt;
  u.uTones.value = CLOUD_LOOK.tones;
  u.uSoft.value = CLOUD_LOOK.soft;
  u.uShafts.value = CLOUD_LOOK.shafts;
  u.uRain.value = CLOUD_LOOK.rain;
  u.uBeat.value = CLOUD_LOOK.beat * beat;
  if (coloured === liveColorVersion() && green === CLOUD_LOOK.green) return;
  coloured = liveColorVersion();
  green = CLOUD_LOOK.green;
  CLOUD_PRIMES.forEach((p, i) => { const c = primeColor(p); from[i][0] = c.r; from[i][1] = c.g; from[i][2] = c.b; });
  const { tones, aurora, auroraTop } = cloudColours(from, green);
  [u.uC0, u.uC1, u.uC2, u.uC3].forEach((c, i) => c.value.setRGB(...tones[i]));
  u.uAurora.value.setRGB(...aurora);
  u.uAuroraTop.value.setRGB(...auroraTop);
}
/** The light, or `k` of the way from one to another. Wherever the light is changing its direction eases round too. */
export function setLight(a: SkyLight, b: SkyLight = a, k = 0): void {
  const w = skyUniforms.uLight.value, i = SKY_LIGHTS.indexOf(a), j = SKY_LIGHTS.indexOf(b);
  w.set(0, 0, 0, 0);
  w.setComponent(i, 1 - k);
  w.setComponent(j, w.getComponent(j) + k);
}
