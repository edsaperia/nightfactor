/**
 * Ring rows (Ed, 2026-12-08, question 489: in hyperspace a ramp is "too hard to see at such speed"): where the rules
 * stand a jump ramp in the critical strip they make it a ring row (`Ramp.ring`, tuning.hyperspaceRings), and this draws
 * it: a line of glowing rings standing upright round the ramp's lane, the bikes riding through their middle, over the
 * whole of its run-up (the stretch the rules keep clear), the last ring at the ramp's own place, where the +1 is given.
 *
 * - In the ramp's live colour (the palette's accent, never the hazard colour), past the bloom's threshold.
 * - Pulses of light run along the row towards its last ring, ahead of the bikes at any speed, as the run-up chevrons'
 *   waves do (Ed, 2026-12-08: "I don't see circles ripple"): one pulse every RING_PULSE seconds, a sharp bright front and a
 *   tail a couple of rings long, so each ring lights up in turn about twice a second, like a runway's sequenced lights.
 *   (They used to be the chevrons' own waves, ten a second through each ring at top speed: a flicker at the
 *   frame rate, and the rings were so near their brightest cap already that a wave hardly showed.)
 * - Each ring flares as the bikes pass through it, the last (the +1) the most; through the last a ring of its light
 *   bursts outward round the bikes (RING_BURST_TIME), carried with them as it grows and fades.
 * - Seen from far: a row comes in from RING_SHOW metres (beyond the poles' 320 m), fading in, and a far ring keeps a
 *   few pixels of line so the row reads as a tunnel of light well ahead.
 * - They follow the ribbon's twist, bow and roll like everything on it (bend.ts twists every material).
 *
 * - The collection (collection.ts; Ed, 2026-12-09) is drawn here too, as more instances: at each zero, where its gate
 *   stands, every shape ridden through so far stands as a large outline across the ribbon, a short series front to
 *   back in the order collected, each slowly turning.
 *
 * One draw call (an instanced quad, the ring drawn in its shader), compiled with the scene at load (the mesh is always
 * in it, with no instances while there is no row). Drawing only: where the rows are, and what they do, is the rules'.
 */
import * as THREE from 'three';
import type { Ramp } from '../sim/sim';
import { live, quietly } from './colors';
import { ARCH_MAX, Collection } from './collection';
import { RAMP_LENGTH } from './ramps';
import { RUNUP_RIPPLE_GAP, rippleLead, runupLength, RUNUP_MAX_LENGTH, RUNUP_MIN_LENGTH } from './runupPattern';

/** metres between rings (half a ripple's gap, so each wave lights every other ring in turn) */
export const RING_SPACING = RUNUP_RIPPLE_GAP / 2;
/** seconds between the pulses running along a row; each runs at the bikes' speed and the chevrons' lead over them */
export const RING_PULSE = 0.45;
/** the through-the-last-ring burst: how long it lasts (seconds) and how far it grows (times a ring's radius) */
export const RING_BURST_TIME = 0.55;
export const RING_BURST_GROW = 7;
/** how lit a ring `s` metres before the row's end is by the pulses, at `phase` (pulses run, 1 a pulse), `wavelength` metres apart */
export function ringPulse(s: number, phase: number, wavelength: number): number {
  const f = (((phase + s / wavelength) % 1) + 1) % 1;
  return Math.exp(-4.5 * f) * Math.min(1, (1 - f) / 0.04);
}
/** a ring's radius, as a share of the lane's width (a little wider than the lane: 1.9 m on 3 m lanes) */
export const RING_RADIUS = 0.63;
/** how high its centre stands over the ribbon, as a share of its radius (its foot just clear of it) */
const RING_RISE = 1.06;
/** metres ahead a row is first drawn, and over how many metres nearer it fades in */
export const RING_SHOW = 640;
const RING_SHOW_FADE = 140;
/** seconds a row takes to fade in if it appears nearer (a ramp the strip has just made a ring row) */
const RING_FADE_IN = 0.35;
/**
 * most rings drawn at once (two rows in view at the longest), and room for the collection's series at the zeros in view
 * (zeros come about 950 m apart and show from 980 m: three at most, one just passed), each with one arch fading out
 */
const SERIES_ZEROS = 3;
const MAX_RINGS = 40 + SERIES_ZEROS * (ARCH_MAX + 1);
/**
 * The collection's series at each zero (collection.ts; Ed, 2026-12-09): the first collected at the zero itself, where
 * its gate stands, each later one SERIES_GAP metres further on, a short tunnel of shapes the bikes ride through.
 */
export const SERIES_GAP = 10;
/** seconds an arch takes to turn once in its own plane */
export const ARCH_SPIN = 8;
/** how far an arch reaches past the ribbon's edges, as a share of its half-width */
const ARCH_SPAN = 1.12;
/** an arch's line, metres wide close by (a far one keeps about a pixel and a bit, as a ring's does) */
const ARCH_LINE = 0.14;
/** how lit an arch is: well under a ring row's resting light near by, so it frames the view and hides nothing */
const ARCH_LIT = 0.42;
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

/**
 * Shape rows (Ed, 2026-12-09: "putting the shape rows into the game visually. They work just like the circles, but the
 * shapes are slightly rotated along the line. Triangles, squares, pentagons, hexagons, and circles. Each row picks one
 * randomly. They don't do anything different yet"): a row's shape, as its number of sides (0 a circle), picked from its
 * id so it is the same every time it is drawn (drawing only: the rules never see it).
 */
export const ROW_SHAPES = [0, 3, 4, 5, 6] as const;
export function rowSides(id: number): number {
  let h = Math.imul(id | 0, 0x9e3779b1) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) >>> 0;
  return ROW_SHAPES[((h ^ (h >>> 13)) >>> 0) % ROW_SHAPES.length];
}
/** each ring of a shape row turns this much more than the one after it (radians), so the shapes twist along the line */
export const RING_TWIST = 0.13;
/** a shape ring's turn: a corner straight up for the last ring, each ring before it turned RING_TWIST further */
export function ringTurn(sides: number, k: number): number {
  if (sides < 3) return 0;
  return Math.PI / 2 + k * RING_TWIST;
}

const VERT = /* glsl */ `
uniform float uR, uRise, uPixel;
attribute vec4 aRing; // metres before the row's end, flare, fade, 1 for the last ring
attribute vec2 aShape; // its sides (0 a circle, 3 to 6 a polygon) and its turn (radians)
varying vec2 vQ;
varying float vS, vFlare, vFade, vLast, vLine, vDepth, vFar, vSides, vTurn;
void main() {
  vSides = aShape.x;
  vTurn = aShape.y;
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
  // a shape of the collection (4): scaled up to span the ribbon, its line kept thin in metres rather than grown with it
  if (aRing.w > 3.5) vLine = min(0.2, max(${ARCH_LINE.toFixed(2)}, px * 1.2) / (uR * length(instanceMatrix[0].xyz)));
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
uniform float uPhase, uWave, uTime, uR, uRise;
varying vec2 vQ;
varying float vS, vFlare, vFade, vLast, vLine, vDepth, vFar, vSides, vTurn;
float pulse(float s) {
  float f = fract(uPhase + s / uWave);
  return exp(-4.5 * f) * min(1.0, (1.0 - f) / 0.04);
}
void main() {
  float r = length(vQ);
  float ang = atan(vQ.y, vQ.x) - vTurn;
  // A shape row (Ed, 2026-12-09): a regular polygon with its corners on the circle, turned by vTurn. r becomes the
  // distance out in units of the polygon's own outline (1 on it), so the line, halo and disc below draw it as a circle's.
  if (vSides > 2.5) {
    float seg = 6.2831853 / vSides;
    float local = mod(ang, seg) - 0.5 * seg;
    r = r * cos(local) / cos(0.5 * seg);
  }
  // the last ring (1) and a burst through it (2)
  float last = step(0.5, vLast) * (1.0 - step(1.5, vLast));
  float burst = step(1.5, vLast) * (1.0 - step(3.5, vLast));
  float arch = step(3.5, vLast);
  float wave = pulse(vS) * (1.0 - burst) * (1.0 - arch);
  // the ring's line, and a soft halo round it (wider as a pulse goes through it, and in a burst)
  float d = abs(r - 1.0);
  float w = vLine * (1.0 + 0.6 * last + 0.8 * wave + 2.0 * burst);
  float line = exp(-d * d / (w * w));
  float halo = exp(-d * d / (0.02 + 4.0 * w * w)) * 0.25;
  // nothing under the ribbon (the ring's foot is just clear of it, but the bow can lift the ribbon a little)
  float under = max(burst, smoothstep(-uRise + 0.02, -uRise + 0.12, vQ.y));
  float level = 0.55 + 0.45 * smoothstep(${RUNUP_MAX_LENGTH.toFixed(1)}, 0.0, vS);
  // Dimmer far off, brighter near (Ed, 2026-12-08: "when there's a row of rings in the distance on the ribbon, they are
  // so bright you can't see what's ahead"): far off a ring is a faint outline and the pulses carry the row's signal;
  // it comes up as the bikes near it. The rings rest well under their cap, so a pulse shows clearly against them.
  float near = 1.0 - vFar;
  float lit = (level * mix(0.15, 0.35, near) + wave * mix(0.9, 2.2, near) + 2.2 * vFlare + 0.4 * last * near);
  // A shape of the collection: an even, quiet light, a little brighter on one side so its slow turn reads (a circle's too), and
  // a narrower halo (it is many times a ring's size: a ring's halo would be metres wide).
  if (arch > 0.5) {
    lit = ${ARCH_LIT.toFixed(2)} * (0.7 + 0.3 * cos(ang)) + 1.2 * vFlare;
    halo = exp(-d * d / (0.0015 + 6.0 * w * w)) * 0.3;
  }
  vec3 col = uColor * (line * 1.8 + halo) * lit;
  col = mix(col, vec3(1.0) * lit * line, clamp(0.45 * wave * near + 0.6 * vFlare, 0.0, 0.85));
  // a faint disc of light inside the last ring: the +1's gate
  float disc = last * (1.0 - smoothstep(0.6, 1.0, r)) * (0.08 + 0.25 * vFlare);
  col += uColor * disc;
  // nothing in the camera's face: gone within 3 m, whole from 9 m (added to what is behind: the colour carries the shape)
  float k = under * smoothstep(3.0, 9.0, vDepth) * vFade;
  col *= k;
  // Always below the poles: never brighter than RING_CAP in any channel (a pole's glowing beam is well over 1.5, past the
  // bloom's threshold), so a hazard is never lost behind a ring row; a pulse close by goes a little over it, still under
  // a pole's beam, and only the flare as the bikes go through a ring, by the bikes, goes far above it.
  float cap = mix(mix(${RING_CAP.toFixed(2)}, 1.3, wave * near), 3.0, clamp(vFlare, 0.0, 1.0));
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
  /** the bursts through a last ring: its lane's x, when */
  private bursts: { x: number; at: number; sides: number }[] = [];
  private shape: THREE.InstancedBufferAttribute;
  /** the shapes ridden through in this stretch of hyperspace, drawn as arches ahead (collection.ts) */
  readonly collection = new Collection();

  /** The bikes went through a ring row's last ring (the +1), in the lane at x: a ring of its light bursts round them. */
  burst(x: number, rampId = -1): void {
    this.bursts.push({ x, at: this.time, sides: rampId >= 0 ? rowSides(rampId) : 0 });
  }

  /** metres a lane is drawn: the tuning's, widened in hyperspace (ribbonWidth.ts; view.ts sets it every frame) */
  laneWidth: number;
  constructor(laneWidth: number) {
    this.laneWidth = laneWidth;
    const geo = quietly(() => new THREE.PlaneGeometry(1, 1, 4, 4));
    this.info = new THREE.InstancedBufferAttribute(new Float32Array(MAX_RINGS * 4), 4);
    geo.setAttribute('aRing', this.info);
    this.shape = new THREE.InstancedBufferAttribute(new Float32Array(MAX_RINGS * 2), 2);
    geo.setAttribute('aShape', this.shape);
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
        uPhase: { value: 0 },
        uWave: { value: RUNUP_RIPPLE_GAP * 4 },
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
    skirt: (x: number, ahead: number) => number = () => 0,
    road: ((d: number) => { centre: number; half: number }) | null = null,
    zeros: readonly { ahead: number; fade: number }[] = [],
  ): void {
    this.time += dt;
    this.collection.step(dt);
    const u = this.mat.uniforms;
    u.uColor.value.copy(live.ramp.color);
    u.uTime.value = this.time;
    u.uPixel.value = pixel;
    u.uR.value = RING_RADIUS * this.laneWidth;
    // the pulses: one every RING_PULSE seconds, running towards the row's end at the speed and the chevrons' lead over it
    u.uPhase.value = (u.uPhase.value + dt / RING_PULSE) % 1;
    u.uWave.value = Math.max(20, (speed + rippleLead(speed)) * RING_PULSE);
    const info = this.info.array as Float32Array;
    const shape = this.shape.array as Float32Array;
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
      const sides = rowSides(r.id);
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
        // On top of any pole's skirt swelling under it (Ed, 2026-12-09: rings sank into the skirts): the highest swell across its width.
        const R = RING_RADIUS * this.laneWidth;
        const swell = Math.max(skirt(x, ahead), skirt(x - R, ahead), skirt(x + R, ahead), skirt(x - R * 0.5, ahead), skirt(x + R * 0.5, ahead));
        this.m4.makeTranslation(x, lift(d) + swell, -ahead);
        this.mesh.setMatrixAt(n, this.m4);
        info[n * 4] = s;
        info[n * 4 + 1] = through ? ringFlare(ahead) : 0;
        info[n * 4 + 2] = fade;
        info[n * 4 + 3] = s === 0 ? 1 : 0;
        shape[n * 2] = sides;
        shape[n * 2 + 1] = ringTurn(sides, k);
        n++;
      }
    }
    this.seen = seenNow;
    // through the last ring: its light bursts outward round the bikes, carried with them (its centre kept where it was)
    this.bursts = this.bursts.filter((b) => this.time - b.at < RING_BURST_TIME);
    for (const b of this.bursts) {
      if (n >= MAX_RINGS) break;
      const k = (this.time - b.at) / RING_BURST_TIME;
      const g = 1 + (RING_BURST_GROW - 1) * (1 - (1 - k) * (1 - k) * (1 - k));
      const R = RING_RADIUS * this.laneWidth;
      this.m4.makeScale(g, g, 1).setPosition(b.x, lift(dist) - (g - 1) * R * RING_RISE, 1);
      this.mesh.setMatrixAt(n, this.m4);
      info[n * 4] = 0;
      info[n * 4 + 1] = (1 - k) * (1 - k);
      info[n * 4 + 2] = 1;
      info[n * 4 + 3] = 2;
      shape[n * 2] = b.sides;
      shape[n * 2 + 1] = ringTurn(b.sides, 0);
      n++;
    }
    n = this.drawArches(n, dist, lift, skirt, road, zeros);
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = n > 0;
    this.info.needsUpdate = n > 0;
    this.shape.needsUpdate = n > 0;
  }

  /**
   * The collection's series at each zero (collection.ts): every shape collected so far, each an outline of its shape
   * standing across the ribbon, the first collected at the zero (where its gate stands), each later one SERIES_GAP
   * metres further on, turning slowly in its plane, flaring as the bikes go through it. No zero, or nothing collected: none.
   * @param road the ribbon `d` metres along: its middle's x and half its width between the rails (metres); null draws none
   * @param zeros the zeros near the bikes: how far ahead each is and how much of its gate is drawn (Hyperspace.zerosAhead)
   */
  private drawArches(
    n: number, dist: number, lift: (d: number) => number, skirt: (x: number, ahead: number) => number,
    road: ((d: number) => { centre: number; half: number }) | null,
    zeros: readonly { ahead: number; fade: number }[],
  ): number {
    const c = this.collection;
    if (!road || !c.arches.length) return n;
    const R = RING_RADIUS * this.laneWidth;
    const info = this.info.array as Float32Array;
    const shape = this.shape.array as Float32Array;
    for (const z of zeros.slice(0, SERIES_ZEROS)) {
      for (const a of c.arches) {
        if (n >= MAX_RINGS) break;
        const fade = c.shown(a) * z.fade;
        if (fade <= 0.001) continue;
        const ahead = z.ahead + SERIES_GAP * a.slot;
        if (ahead < -30) continue;
        const d = dist + ahead;
        // as wide as the ribbon there, rail to rail and a little over (the lanes in use widen and narrow with it)
        const rib = road(d);
        const sc = (Math.max(R * 2, rib.half * ARCH_SPAN) / R) * (0.8 + 0.2 * c.grown(a));
        const half = sc * R;
        const x = rib.centre;
        // over the poles' skirts like a ring row: the highest swell across its foot
        const swell = Math.max(skirt(x, ahead), skirt(x - half * 0.5, ahead), skirt(x + half * 0.5, ahead), skirt(x - half * 0.25, ahead), skirt(x + half * 0.25, ahead));
        this.m4.makeScale(sc, sc, 1).setPosition(x, lift(d) + swell, -ahead);
        this.mesh.setMatrixAt(n, this.m4);
        info[n * 4] = 0;
        info[n * 4 + 1] = ringFlare(ahead) * 0.5;
        info[n * 4 + 2] = fade;
        info[n * 4 + 3] = 4;
        shape[n * 2] = a.sides;
        // each turns once every ARCH_SPIN seconds from when it was collected, starting corner up (the same at every zero)
        shape[n * 2 + 1] = ringTurn(a.sides, 0) + (2 * Math.PI * (c.now - a.at)) / ARCH_SPIN;
        n++;
      }
    }
    return n;
  }
}
