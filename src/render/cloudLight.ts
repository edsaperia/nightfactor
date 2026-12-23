/**
 * The one light of the whole sky, shared by the clouds (clouds.ts), the sky behind them (cloudSky.ts, nightBodies.ts) and the
 * distant lightning. Each night has one thing in the sky, and that thing is the light (Ed, 2026-12-23, question 736; nights.ts deals
 * them): LAMPS is how each lights the clouds, a row a night. While one goes and the next comes there is only the dark of the
 * sky between, so no two ever light them at once. The same on every level.
 */
import * as THREE from 'three';
import type { RGB } from './offRed';
import { CLOUD_PRIMES, cloudColours } from './cloudColours';
import { liveColorVersion, primeColor } from './colors';
import { nightRow, type NightId } from './nights';

/** how a night's thing stands in the sky and lights the clouds */
export interface Lamp {
  /** how high its middle is, and half how wide it is, radians */
  high: number;
  size: number;
  /** the tone of cloud: always, by how open it is to the sky, by how much it faces up, and by both */
  dark: number; open: number; up: number; openUp: number;
  /** ... through thin edges towards the light: all round, and more looking towards it; along edges seen side on, the same two */
  thin: number; thinTo: number; edge: number; edgeTo: number;
  /** ... looking towards it at all, and where cloud faces it */
  near: number; faced: number;
  /** the brightest tone its light gives, of the ramp (0.85 the palette's third colour, 1 its last) */
  most: number;
  /** the glow round it in the sky, and which tone that is */
  halo: number; haloTone: number;
}
const MOON = { open: 0.16, up: 0, openUp: 0, near: 0.02, most: 1 };
const deg = Math.PI / 180;
export const LAMPS: Record<NightId, Lamp> = {
  layers: { ...MOON, high: 17.5 * deg, size: 9 * deg, dark: 0.03, thin: 0.10, thinTo: 0.16, edge: 0.03, edgeTo: 0.24, faced: 0.36, halo: 1, haloTone: 0.72 },
  crescent: { ...MOON, high: 17.5 * deg, size: 9 * deg, dark: 0.025, thin: 0.06, thinTo: 0.12, edge: 0.03, edgeTo: 0.24, faced: 0.20, halo: 0.75, haloTone: 0.72 },
  rising: { high: 1.5 * deg, size: 21 * deg, dark: 0.045, open: 0.14, up: 0.07, openUp: 0, thin: 0.13, thinTo: 0.32, edge: 0.02, edgeTo: 0.32, near: 0.08, faced: 0.05, most: 0.88, halo: 0.8, haloTone: 0.62 },
  aurora: { high: 40 * deg, size: 0, dark: 0.03, open: 0.18, up: 0.16, openUp: 0, thin: 0, thinTo: 0, edge: 0.12, edgeTo: 0, near: 0, faced: 0, most: 0.86, halo: 0, haloTone: 0 },
  sunset: { high: 3 * deg, size: 0, dark: 0.05, open: 0.15, up: 0.10, openUp: 0, thin: 0.17, thinTo: 0.31, edge: 0, edgeTo: 0.34, near: 0.10, faced: 0, most: 1, halo: 0, haloTone: 0 },
  storm: { high: 40 * deg, size: 0, dark: 0.02, open: 0.165, up: 0, openUp: 0.135, thin: 0, thinTo: 0, edge: 0.10, edgeTo: 0, near: 0, faced: 0, most: 0.8, halo: 0, haloTone: 0 },
  twins: { ...MOON, high: 17.5 * deg, size: 9 * deg, dark: 0.03, thin: 0.10, thinTo: 0.16, edge: 0.04, edgeTo: 0.26, faced: 0.34, halo: 0.9, haloTone: 0.72 },
  nebula: { high: 19 * deg, size: 8.5 * deg, dark: 0.04, open: 0.17, up: 0.10, openUp: 0, thin: 0.12, thinTo: 0.18, edge: 0.05, edgeTo: 0.20, near: 0.03, faced: 0.10, most: 0.86, halo: 0, haloTone: 0 },
  primes: { ...MOON, high: 17.5 * deg, size: 9 * deg, dark: 0.03, thin: 0.06, thinTo: 0.12, edge: 0.03, edgeTo: 0.22, faced: 0.16, most: 0.84, halo: 0.9, haloTone: 0.55 },
  broken: { ...MOON, high: 17.5 * deg, size: 9 * deg, dark: 0.03, thin: 0.09, thinTo: 0.15, edge: 0.03, edgeTo: 0.24, faced: 0.28, halo: 0.9, haloTone: 0.66 },
  hole: { ...MOON, high: 17.5 * deg, size: 9 * deg, dark: 0.025, thin: 0.10, thinTo: 0.24, edge: 0.08, edgeTo: 0.42, faced: 0.06, halo: 0.8, haloTone: 0.66 },
  // (a tunnel of stars round the road: a little along every edge, whichever way it faces)
  spiral: { high: 40 * deg, size: 0, dark: 0.028, open: 0.14, up: 0.03, openUp: 0, thin: 0.03, thinTo: 0, edge: 0.13, edgeTo: 0, near: 0, faced: 0, most: 0.82, halo: 0, haloTone: 0 },
};
/** A Storm night's own light on the clouds (Ed's choice 749): 0 as it is, 1 lighter, so that more of the sky is told apart. */
export const STORM: { light: 0 | 1 } = { light: 0 };
const LIGHTER_STORM: Lamp = { ...LAMPS.storm, dark: 0.0275, open: 0.1975, up: 0.015, openUp: 0.1675, edge: 0.15, most: 0.83 };
/** cloud with no light but the night's own, between one thing and the next */
const DARK: Partial<Lamp> = { dark: 0.022, open: 0.13, up: 0.05, edge: 0.03, most: 0.8 };

/** how it is drawn, for the test page's sliders */
export const CLOUD_LOOK = {
  /** flat tones from dark to light, and how soft their edges are (0 a pixel) */
  tones: 9, soft: 0.1,
  /** how bright the clouds are, up among them and from below */
  bright: 1, below: 0.52,
  /** the small folds drawn on them */
  folds: 0.55,
  green: 0.75,
  /** shafts of sunlight at sunset; and offered, rain far off and the storm's glow on the beat */
  shafts: 0.5, rain: 0, beat: 0,
  /** how large the black hole is (it may one day grow towards the ceiling), and every other body */
  hole: 1, body: 1,
};
/** the most strikes alight at once */
export const STRIKES = 3;

/** what every program here reads: one set of uniforms, changed in place */
export const skyUniforms = {
  uC0: { value: new THREE.Color() }, uC1: { value: new THREE.Color() }, uC2: { value: new THREE.Color() }, uC3: { value: new THREE.Color() },
  uAurora: { value: new THREE.Color() }, uAuroraTop: { value: new THREE.Color() },
  /** the light: which way it is, and how it lights the clouds (Lamp, in its order) */
  uLamp: { value: new THREE.Vector3(0, 0.4, -1).normalize() },
  uLampA: { value: new THREE.Vector4() }, uLampB: { value: new THREE.Vector4() }, uLampC: { value: new THREE.Vector4() },
  /** how much there is of each that fills the sky: a sunset, a storm, the aurora, the Spiral */
  uFill: { value: new THREE.Vector4() },
  /** the glow round a body: how strong, its tone, and the body's half width */
  uHalo: { value: new THREE.Vector3() },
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
/** what is up: for nightBodies.ts, and whoever asks (a storm's lightning, a readout) */
export const nightNow = { id: 'sunset' as NightId, up: 1, phase: 0, azimuth: 0, fade: 1, /** its middle's height now, radians */ high: 0, size: 0 };
const mix = (k: keyof Lamp, l: Lamp, up: number) => { const d = DARK[k] ?? 0; return d + (l[k] - d) * up; };
/**
 * Each frame: the night, how much of it there is (nights.ts `up`), its phase, and the heading it stands at in the world, which must
 * not change while there is any of it. A body goes down behind the mountains as `up` falls; the rest fade. `fade` puts out whatever it is
 * where it stands, and `stars` is how much of the Spiral there is (both nights.ts's).
 */
export function setNight(id: NightId, up = 1, phase = 0, azimuth = 0, fade = 1, stars = id === 'spiral' ? up : 0): void {
  const l = id === 'storm' && STORM.light ? LIGHTER_STORM : LAMPS[id], u = skyUniforms, body = nightRow(id).body;
  const size = l.size * (id === 'hole' ? CLOUD_LOOK.hole : CLOUD_LOOK.body);
  const high = l.high - (body ? (1 - up) * (l.high + size * (id === 'hole' ? 1.3 : 1.1)) : 0);
  Object.assign(nightNow, { id, up, phase, azimuth, fade, high, size });
  u.uLamp.value.set(Math.sin(azimuth) * Math.cos(high), Math.sin(high), -Math.cos(azimuth) * Math.cos(high));
  // (from here on, how much light there is)
  up *= fade;
  u.uLampA.value.set(mix('dark', l, up), mix('open', l, up), mix('up', l, up), mix('openUp', l, up));
  u.uLampB.value.set(mix('thin', l, up), mix('thinTo', l, up), mix('edge', l, up), mix('edgeTo', l, up));
  u.uLampC.value.set(mix('near', l, up), mix('faced', l, up), mix('most', l, up), 0);
  u.uFill.value.set(id === 'sunset' ? up : 0, id === 'storm' ? up : 0, id === 'aurora' ? up : 0, stars);
  // (a halo goes out as its body nears the ground)
  u.uHalo.value.set(l.halo * up, l.haloTone, size);
}
