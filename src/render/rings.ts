/**
 * Ring rows (Ed, 2026-12-08, question 489: in hyperspace a ramp is "too hard to see at such speed"): where the rules
 * stand a jump ramp in the critical strip they make it a ring row (`Ramp.ring`, tuning.hyperspaceRings), and this draws
 * it: a line of glowing rings standing upright round the ramp's lane, the bikes riding through their middle, over the
 * whole of its run-up (the stretch the rules keep clear), the last ring at the ramp's own place, where the +1 is given.
 *
 * - In the ramp's live colour (the palette's accent, never the hazard colour), past the bloom's threshold.
 * - Ripples run along the row towards its end ahead of the bikes at any speed, the very waves the run-up chevrons carry
 *   (`rampRipple`, runupPattern.ts `runupRipple`), so a ring flares as each wave goes through it.
 * - Each ring flares as the bikes pass through it, the last (the +1) the most.
 * - Seen from far: a row comes in from RING_SHOW metres (beyond the poles' 320 m), fading in, and a far ring keeps a
 *   few pixels of line so the row reads as a tunnel of light well ahead.
 * - They follow the ribbon's twist, bow and roll like everything on it (bend.ts twists every material).
 *
 * One draw call (an instanced quad, the ring drawn in its shader), compiled with the scene at load (the mesh is always
 * in it, with no instances while there is no row). Drawing only: where the rows are, and what they do, is the rules'.
 */
import * as THREE from 'three';
import type { Ramp } from '../sim/sim';
import { live, quietly } from './colors';
import { rampRipple, RAMP_LENGTH } from './ramps';
import { RUNUP_RIPPLE_GAP, runupLength, RUNUP_MAX_LENGTH, RUNUP_MIN_LENGTH } from './runupPattern';

/** metres between rings (half a ripple's gap, so each wave lights every other ring in turn) */
export const RING_SPACING = RUNUP_RIPPLE_GAP / 2;
/** a ring's radius, as a share of the lane's width (a little wider than the lane: 1.9 m on 3 m lanes) */
export const RING_RADIUS = 0.63;
/** how high its centre stands over the ribbon, as a share of its radius (its foot just clear of it) */
const RING_RISE = 1.06;
/** metres ahead a row is first drawn, and over how many metres nearer it fades in */
export const RING_SHOW = 640;
const RING_SHOW_FADE = 140;
/** seconds a row takes to fade in if it appears nearer (a ramp the strip has just made a ring row) */
const RING_FADE_IN = 0.35;
/** most rings drawn at once (two rows in view at the longest) */
const MAX_RINGS = 40;
/** the brightest a ring is drawn in any channel (but for the flare as the bikes pass through): under a pole's glow */
export const RING_CAP = 0.85;
/**
 * Sparser far ahead (Ed, 2026-12-08): beyond about 300 m only every other ring is drawn, the ones in between fading in
 * as they come from RING_SPARSE_FAR to RING_SPARSE_NEAR metres ahead (never popping in).
 */
export const RING_SPARSE_FAR = 420;
export const RING_SPARSE_NEAR = 260;
/** how much of a ring is drawn `ahead` metres in front, the `k`th from the row's end (every other one thinned far off) */
export function ringSparse(k: number, ahead: number): number {
  if (k % 2 === 0) return 1;
  const t = Math.max(0, Math.min(1, (RING_SPARSE_FAR - ahead) / (RING_SPARSE_FAR - RING_SPARSE_NEAR)));
  return t * t * (3 - 2 * t);
}

/**
 * Where a ring row's rings stand: metres before its end (the ramp's `d`), from 0 (the last ring, where the +1 is
 * given) back over its run-up, the length the rules fixed (or the speed's, 100 to 200 m), RING_SPACING apart.
 */
export function ringOffsets(r: Pick<Ramp, 'runup'>, speed: number): number[] {
  const length = Math.max(RUNUP_MIN_LENGTH, Math.min(RUNUP_MAX_LENGTH, r.runup > 0 ? r.runup : runupLength(speed))) + RAMP_LENGTH;
  const out: number[] = [];
  for (let s = 0; s <= length + 0.01; s += RING_SPACING) out.push(s);
  return out;
}

/**
 * How much a ring flares, `ahead` metres in front of the bikes (negative once they are through it): nothing until the
 * front of the formation reaches it, a flash as they go through, dying away over the next twenty metres or so.
 */
export function ringFlare(ahead: number): number {
  if (ahead > 1.5) return 0;
  if (ahead > 0) return 1 - ahead / 1.5;
  return Math.exp(ahead / 9);
}

const VERT = /* glsl */ `
uniform float uR, uRise, uPixel;
attribute vec4 aRing; // metres before the row's end, flare, fade, 1 for the last ring
varying vec2 vQ;
varying float vS, vFlare, vFade, vLast, vLine, vDepth, vFar;
void main() {
  vS = aRing.x;
  vFlare = aRing.y;
  vFade = aRing.z;
  vLast = aRing.w;
  vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4(0.0, uR * uRise, 0.0, 1.0);
  float depth = max(1.0, -mvPosition.z);
  // A far ring shrinks with distance like everything else (Ed, 2026-12-08: "the circles seem to get larger when they're
  // far away": it used to be grown to stay at least 44 pixels across, so past about 100 m it stopped shrinking and
  // read as bigger than the road under it). Its line keeps about a pixel and a bit, so it stays faintly visible.
  float px = depth * uPixel;
  float grow = 1.0;
  vLine = min(0.45, max(0.06, px * 1.1) / uR);
  vFar = smoothstep(80.0, 400.0, depth);
  vQ = position.xy * 2.0 * 1.25;
  vec4 local = vec4(position.x * 2.0 * 1.25 * uR * grow, uR * uRise + position.y * 2.0 * 1.25 * uR * grow, 0.0, 1.0);
  mvPosition = modelViewMatrix * instanceMatrix * local;
  vDepth = -mvPosition.z;
  gl_Position = projectionMatrix * mvPosition;
}
`;

const FRAG = /* glsl */ `
uniform vec3 uColor;
uniform float uChase, uGap, uTime, uR, uRise;
varying vec2 vQ;
varying float vS, vFlare, vFade, vLast, vLine, vDepth, vFar;
float ripple(float s, float chase) {
  float f = fract((s + chase) / uGap);
  return exp(-4.5 * f) * min(1.0, (1.0 - f) / 0.04);
}
void main() {
  float r = length(vQ);
  // the ring's line, and a soft halo round it
  float d = abs(r - 1.0);
  float w = vLine * (1.0 + 0.6 * vLast);
  float line = exp(-d * d / (w * w));
  float halo = exp(-d * d / (0.02 + 4.0 * w * w)) * 0.25;
  // nothing under the ribbon (the ring's foot is just clear of it, but the bow can lift the ribbon a little)
  float under = smoothstep(-uRise + 0.02, -uRise + 0.12, vQ.y);
  float wave = ripple(vS, uChase);
  float level = 0.55 + 0.45 * smoothstep(${RUNUP_MAX_LENGTH.toFixed(1)}, 0.0, vS);
  // Dimmer far off, brighter near (Ed, 2026-12-08: "when there's a row of rings in the distance on the ribbon, they are
  // so bright you can't see what's ahead"): far off a ring is a faint outline and the ripple carries the row's signal;
  // it comes up to full as the bikes near it. (It used to be half as bright again far off, as a beacon.)
  float near = 1.0 - vFar;
  float lit = (level * mix(0.25, 1.0, near) + 1.3 * wave * mix(0.55, 1.0, near) + 2.2 * vFlare + 0.5 * vLast * near);
  vec3 col = uColor * (line * 1.8 + halo) * lit;
  col = mix(col, vec3(1.0) * lit * line, clamp(0.35 * wave + 0.6 * vFlare, 0.0, 0.8));
  // a faint disc of light inside the last ring: the +1's gate
  float disc = vLast * (1.0 - smoothstep(0.6, 1.0, r)) * (0.08 + 0.25 * vFlare);
  col += uColor * disc;
  // nothing in the camera's face: gone within 3 m, whole from 9 m (added to what is behind: the colour carries the shape)
  float k = under * smoothstep(3.0, 9.0, vDepth) * vFade;
  col *= k;
  // Always below the poles: never brighter than RING_CAP in any channel (a pole's glowing beam is well over 1.5, past the
  // bloom's threshold), so a hazard is never lost behind a ring row; only the flare as the bikes go through a ring, by
  // the bikes, goes above it.
  float cap = mix(${RING_CAP.toFixed(2)}, 3.0, clamp(vFlare, 0.0, 1.0));
  float peak = max(col.r, max(col.g, col.b));
  if (peak > cap) col *= cap / peak;
  gl_FragColor = vec4(col, 1.0);
  if (any(isnan(gl_FragColor)) || any(isinf(gl_FragColor))) gl_FragColor = vec4(0.0);
  gl_FragColor.rgb = clamp(gl_FragColor.rgb, 0.0, 8.0);
}
`;

export class RingRows {
  // Three.js ids draw on Math.random: everything here is made quietly, so a seeded run is otherwise unchanged.
  readonly group = quietly(() => new THREE.Group());
  private readonly mesh: THREE.InstancedMesh;
  private readonly mat: THREE.ShaderMaterial;
  private readonly info: THREE.InstancedBufferAttribute;
  private readonly m4 = new THREE.Matrix4();
  /** when each row (by its ramp's id) was first drawn, for its fade-in */
  private seen = new Map<number, number>();
  private time = 0;

  constructor(private laneWidth: number) {
    const geo = quietly(() => new THREE.PlaneGeometry(1, 1, 4, 4));
    this.info = new THREE.InstancedBufferAttribute(new Float32Array(MAX_RINGS * 4), 4);
    geo.setAttribute('aRing', this.info);
    this.mat = quietly(() => new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      // No stacking (Ed, 2026-12-08): where rings overlap (a far row seen nearly end-on puts dozens on the same pixels)
      // the brightest is kept, not the sum, so a distant row reads as a thin tunnel outline rather than a solid flare.
      // (It was additive.) Against the ribbon and the void the ring's light shows wherever it is the brighter.
      blending: THREE.CustomBlending,
      blendEquation: THREE.MaxEquation,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneFactor,
      uniforms: {
        uColor: { value: new THREE.Color() },
        uChase: rampRipple,
        uGap: { value: RUNUP_RIPPLE_GAP },
        uTime: { value: 0 },
        uR: { value: RING_RADIUS * laneWidth },
        uRise: { value: RING_RISE },
        uPixel: { value: 0.001 },
      },
    }));
    this.mesh = quietly(() => new THREE.InstancedMesh(geo, this.mat, MAX_RINGS));
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 3;
    this.mesh.name = 'ring rows';
    this.group.add(this.mesh);
  }

  /**
   * Match the drawn rows to the rules' ring rows.
   * @param bikeLanes the lanes the bikes are in now (for the flare as they pass through)
   * @param pixel metres a pixel covers at 1 m from the camera, for a far ring's least line
   */
  update(
    ramps: readonly Ramp[], dist: number, speed: number, dt: number, bikeLanes: readonly number[], pixel: number,
    laneToX: (lane: number) => number, lift: (d: number) => number,
  ): void {
    this.time += dt;
    const u = this.mat.uniforms;
    u.uColor.value.copy(live.ramp.color);
    u.uTime.value = this.time;
    u.uPixel.value = pixel;
    u.uR.value = RING_RADIUS * this.laneWidth;
    const info = this.info.array as Float32Array;
    const seenNow = new Map<number, number>();
    let n = 0;
    for (const r of ramps) {
      if (!r.ring || r.d - dist > RING_SHOW + 20 || r.d - dist < -30) continue;
      const first = this.seen.get(r.id) ?? this.time;
      seenNow.set(r.id, first);
      const timeFade = Math.min(1, (this.time - first) / RING_FADE_IN);
      let through = false;
      for (const lane of bikeLanes) if (Math.abs(lane - r.lane) < 0.5) through = true;
      const x = laneToX(r.lane);
      const offsets = ringOffsets(r, speed);
      for (let k = 0; k < offsets.length; k++) {
        const s = offsets[k];
        if (n >= MAX_RINGS) break;
        const d = r.d - s;
        const ahead = d - dist;
        if (ahead > RING_SHOW || ahead < -30) continue;
        const sparse = ringSparse(k, ahead);
        if (sparse <= 0) continue;
        const far = Math.max(0, Math.min(1, (RING_SHOW - ahead) / RING_SHOW_FADE));
        const fade = far * far * (3 - 2 * far) * timeFade * timeFade * (3 - 2 * timeFade) * sparse;
        this.m4.makeTranslation(x, lift(d), -ahead);
        this.mesh.setMatrixAt(n, this.m4);
        info[n * 4] = s;
        info[n * 4 + 1] = through ? ringFlare(ahead) : 0;
        info[n * 4 + 2] = fade;
        info[n * 4 + 3] = s === 0 ? 1 : 0;
        n++;
      }
    }
    this.seen = seenNow;
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = n > 0;
    this.info.needsUpdate = n > 0;
  }
}
