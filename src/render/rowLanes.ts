/**
 * A shape row's lanes, marked on the ribbon (Ed, 2026-12-09, the puzzle field, `?puzzle=1`: "Since hyperspace jumps now
 * polygons that span multiple lanes, they should show their active lanes through lines on the ribbon (that can look like
 * the central line), going along their length"). For each ring row that spans lanes (Ramp.span, the rules'), k + 1 lines
 * along the edges of its k lanes, from well before it to past it (LINE_BEFORE, LINE_AFTER), in the critical
 * line's language (beads, lightDots.ts) and the ramp's colour, the rings' pulses running along them towards the row's end.
 *
 * One draw call (an instanced strip lying on the ribbon, the beads drawn in its shader), compiled with the scene at load
 * (no instances while there is no shape row). Drawing only: where the rows are and what lanes they span is the rules'.
 */
import * as THREE from 'three';
import type { Ramp } from '../sim/sim';
import { live, quietly } from './colors';
import { LIGHT_DOTS_GLSL } from './lightDots';
import { ringOffsets, RING_PULSE, RING_SHOW } from './rings';
import { rippleLead, RUNUP_RIPPLE_GAP } from './runupPattern';

/** metres between beads along a lane line (the critical line's are 1.5 m) */
export const LANE_BEAD_GAP = 1.5;
/** metres across each line's strip (room for a bead's glow) */
const LINE_WIDTH = 0.7;
/** metres a line lies above the ribbon (clear of it in the depth test) */
const LINE_RISE = 0.04;
/** most lines drawn at once (two or three rows of up to six lanes in view) */
const MAX_LINES = 24;
/**
 * Longer, and on past the shape (Ed, 2026-12-09: "The lines running up to jumps should be longer, and should also extend
 * to after the jump"): they start LINE_BEFORE times the row's run-up before its shape and run LINE_AFTER metres past it,
 * fading in and out at their ends. (Drawing only: the rules keep the lanes clear over the run-up and the flight, as ever.)
 */
export const LINE_BEFORE = 2;
export const LINE_AFTER = 100;
/** seconds a row's lines take to fade in if it appears nearer */
const FADE_IN = 0.35;

/**
 * The lines of a row spanning `span` lanes from `lane` (its leftmost): its lanes' edges, in lanes (half a lane either
 * side of each lane's centre), left to right.
 */
export function laneEdges(lane: number, span: number): number[] {
  return Array.from({ length: span + 1 }, (_, j) => lane - 0.5 + j);
}

const VERT = /* glsl */ `
attribute vec3 aLine; // its length (metres), its fade, and how far it runs past the shape (metres)
varying vec2 vP; // metres across from the line, metres before the shape (below 0 past it)
varying float vFade, vDepth, vBefore;
void main() {
  float z = (position.y + 0.5) * aLine.x;
  float s = z - aLine.z;
  float before = aLine.x - aLine.z;
  vFade = aLine.y;
  vBefore = before;
  vP = vec2(position.x * ${LINE_WIDTH.toFixed(2)}, s);
  vec4 mv = modelViewMatrix * instanceMatrix * vec4(vP.x, 0.0, z, 1.0);
  vDepth = -mv.z;
  gl_Position = projectionMatrix * mv;
}
`;

const FRAG = /* glsl */ `
uniform vec3 uColor;
uniform float uPhase, uWave;
varying vec2 vP;
varying float vBefore;
#define uBefore vBefore
varying float vFade, vDepth;
${LIGHT_DOTS_GLSL}
float pulse(float s) {
  float f = fract(uPhase + s / uWave);
  return exp(-4.5 * f) * min(1.0, (1.0 - f) / 0.04);
}
void main() {
  float fwX = max(fwidth(vP.x), 1e-5);
  float fwA = max(fwidth(vP.y), 1e-5);
  float fwM = max(fwX, fwA);
  float P = ${LANE_BEAD_GAP.toFixed(2)};
  float ph = (fract(vP.y / P) - 0.5) * P;
  float seen = ldSeen(P, fwA);
  float w = pulse(vP.y);
  // beads, as the critical line's, swelling as a pulse runs through; a faint thread joining them, so far off the line
  // still reads where the beads have faded
  float bead = ldDot(vec2(vP.x, ph), 0.07 + 0.04 * w, fwM);
  float glow = ldGlow(vec2(vP.x, ph), 0.22) * 0.25 * seen;
  float thr = clamp(1.0 - (abs(vP.x) - 0.02) / (fwX * 1.2), 0.0, 1.0) * min(1.0, 0.04 / fwX + 0.3);
  float lit = 0.7 + 1.6 * w;
  vec3 col = uColor * ((bead * 1.4 + glow) * seen * lit + thr * (0.12 + 0.25 * w));
  col = mix(col, vec3(1.0) * bead * seen * lit, 0.25 * w);
  // nothing in the camera's face, and fading out beyond the rings' reach
  // (fading in at its far start and out at its end past the shape)
  float ends = smoothstep(-${LINE_AFTER.toFixed(1)}, ${(-LINE_AFTER + 50).toFixed(1)}, vP.y) * (1.0 - smoothstep(uBefore - 80.0, uBefore, vP.y));
  col *= ends * vFade * smoothstep(1.0, 4.0, vDepth) * (1.0 - smoothstep(${(RING_SHOW - 140).toFixed(1)}, ${RING_SHOW.toFixed(1)}, vDepth));
  gl_FragColor = vec4(col, 1.0);
  if (any(isnan(gl_FragColor)) || any(isinf(gl_FragColor))) gl_FragColor = vec4(0.0);
  gl_FragColor.rgb = clamp(gl_FragColor.rgb, 0.0, 4.0);
}
`;

export class RowLanes {
  // Three.js ids draw on Math.random: everything here is made quietly, so a seeded run is otherwise unchanged.
  readonly group = quietly(() => new THREE.Group());
  private readonly mesh: THREE.InstancedMesh;
  private readonly mat: THREE.ShaderMaterial;
  private readonly line: THREE.InstancedBufferAttribute;
  private readonly m4 = new THREE.Matrix4();
  private seen = new Map<number, number>();
  private time = 0;

  constructor() {
    const geo = quietly(() => new THREE.PlaneGeometry(1, 1, 1, 64));
    this.line = new THREE.InstancedBufferAttribute(new Float32Array(MAX_LINES * 3), 3);
    geo.setAttribute('aLine', this.line);
    this.mat = quietly(() => new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uColor: { value: new THREE.Color() },
        uPhase: { value: 0 },
        uWave: { value: RUNUP_RIPPLE_GAP * 4 },
      },
    }));
    this.mesh = quietly(() => new THREE.InstancedMesh(geo, this.mat, MAX_LINES));
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 3;
    this.mesh.name = 'row lanes';
    this.group.add(this.mesh);
  }

  /** Match the drawn lines to the rules' shape rows (those with a span: the puzzle field). */
  update(ramps: readonly Ramp[], dist: number, speed: number, dt: number, laneToX: (lane: number) => number, lift: (d: number) => number): void {
    this.time += dt;
    const u = this.mat.uniforms;
    u.uColor.value.copy(live.ramp.color);
    // the rings' pulses: the same beat and the same speed along the road (rings.ts)
    u.uPhase.value = (u.uPhase.value + dt / RING_PULSE) % 1;
    u.uWave.value = Math.max(20, (speed + rippleLead(speed)) * RING_PULSE);
    const line = this.line.array as Float32Array;
    const seenNow = new Map<number, number>();
    let n = 0;
    for (const r of ramps) {
      if (!r.ring || !r.span || r.span < 2) continue;
      const offsets = ringOffsets(r, speed);
      const before = offsets[offsets.length - 1] * LINE_BEFORE;
      if (r.d - before - dist > RING_SHOW || r.d + LINE_AFTER - dist < -10) continue;
      const first = this.seen.get(r.id) ?? this.time;
      seenNow.set(r.id, first);
      const k = Math.min(1, (this.time - first) / FADE_IN);
      const fade = k * k * (3 - 2 * k);
      for (const lane of laneEdges(r.lane, r.span)) {
        if (n >= MAX_LINES) break;
        this.m4.makeTranslation(laneToX(lane), lift(r.d) + LINE_RISE, -(r.d + LINE_AFTER - dist));
        this.mesh.setMatrixAt(n, this.m4);
        line[n * 3] = before + LINE_AFTER;
        line[n * 3 + 1] = fade;
        line[n * 3 + 2] = LINE_AFTER;
        n++;
      }
    }
    this.seen = seenNow;
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = n > 0;
    this.line.needsUpdate = n > 0;
  }
}
