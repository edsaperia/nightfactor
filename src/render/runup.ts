/**
 * The ramp run-up: a long run of chevrons painted along a jump ramp's lane for
 * the last RUNUP_LENGTH metres before it, pointing at the ramp. They draw
 * closer together and brighter as the ramp nears, and every so often a pulse of
 * light runs along them toward the ramp, faster than the bikes. The paint is
 * worn, like the lane lines, under a glow of the ramp's colour.
 *
 * Drawing only: one strip of road per ramp in view, one draw call each, painted
 * entirely in its shader (no texture), in the ramp's live colour, so it follows
 * the palette drift without rebuilding. It reads the ramps from the state, as
 * ramps.ts does; where they are is the rules' business.
 */
import * as THREE from 'three';
import type { Ramp } from '../sim/sim';
import { applyBend } from './bend';
import { live, quietly } from './colors';
import { RAMP_LENGTH } from './ramps';
import { RUNUP_GLSL, RUNUP_LENGTH } from './runupPattern';
import { NO_REFLECT } from './world';

/** The strip is cut into this many pieces along its length, each lifted to the road's height there. */
const SEGMENTS = 25;
/** Width of the painted strip, as a share of a lane. */
const WIDTH = 0.78;
/** How far a chevron's arms sweep back from its tip, metres back per metre out. */
const SWEEP = 1.5;
/** Metres between pulses of light along the run-up, and how much faster than the bikes they run. */
const CHASE_GAP = 42;
const CHASE_LEAD = 34;

interface RunUpModel {
  mesh: THREE.Mesh;
  uniforms: { uLift: { value: Float32Array }; uRunAhead: { value: number } };
}

export class RunUps {
  // Three.js ids draw on Math.random: everything here is made quietly, so a seeded run is otherwise unchanged.
  readonly group = quietly(() => new THREE.Group());
  /** the run-up drawn for each ramp, by its id; kept in lists so nothing is allocated per frame */
  private ids: number[] = [];
  private models: RunUpModel[] = [];
  private spare: RunUpModel[] = [];
  private geo: THREE.BufferGeometry | null = null;
  private shared = {
    uRunColor: { value: new THREE.Color() },
    uRunAmount: { value: 1 },
    uRunChase: { value: 0 },
    uRunWidth: { value: 1 },
    uRunWear: { value: 1 },
  };

  constructor(private laneWidth: number) {}

  /** The strip: x across (-0.5 to 0.5), z metres before the ramp's foot (0 to RUNUP_LENGTH). */
  private geometry(): THREE.BufferGeometry {
    if (this.geo) return this.geo;
    const pos: number[] = [];
    const index: number[] = [];
    for (let i = 0; i <= SEGMENTS; i++) {
      const z = (i / SEGMENTS) * RUNUP_LENGTH;
      pos.push(-0.5, 0, z, 0.5, 0, z);
      // Wound to face up (seen from above).
      if (i) index.push(2 * i - 2, 2 * i, 2 * i - 1, 2 * i - 1, 2 * i, 2 * i + 1);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setIndex(index);
    this.geo = geo;
    return geo;
  }

  private make(): RunUpModel {
    const uniforms = { uLift: { value: new Float32Array(SEGMENTS + 1) }, uRunAhead: { value: 0 } };
    const mat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      depthWrite: false,
      fog: true,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -4,
    });
    mat.customProgramCacheKey = () => 'runup';
    mat.onBeforeCompile = (shader) => {
      applyBend(shader as never);
      Object.assign(shader.uniforms, this.shared, uniforms);
      shader.vertexShader = shader.vertexShader
        .replace('void main() {', `uniform float uLift[${SEGMENTS + 1}];\nuniform float uRunWidth;\nvarying vec2 vRun;\nvoid main() {`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          // Across the lane, and up to the road's height at this cut.
          vRun = vec2(transformed.x * uRunWidth, transformed.z);
          transformed.x *= uRunWidth;
          transformed.y = uLift[int(transformed.z / ${(RUNUP_LENGTH / SEGMENTS).toFixed(4)} + 0.5)] + 0.035;`);
      shader.fragmentShader = shader.fragmentShader
        .replace('void main() {', `${RUNUP_GLSL}
          uniform vec3 uRunColor;
          uniform float uRunAmount;
          uniform float uRunChase;
          uniform float uRunWidth;
          uniform float uRunWear;
          uniform float uRunAhead;
          varying vec2 vRun;
          float ruHash(vec2 p) {
            vec3 p3 = fract(vec3(p.xyx) * 0.1031);
            p3 += dot(p3, p3.yzx + 33.33);
            return fract((p3.x + p3.y) * p3.z);
          }
          float ruNoise(vec2 p) {
            vec2 i = floor(p), f = fract(p);
            f = f * f * (3.0 - 2.0 * f);
            return mix(mix(ruHash(i), ruHash(i + vec2(1.0, 0.0)), f.x), mix(ruHash(i + vec2(0.0, 1.0)), ruHash(i + vec2(1.0, 1.0)), f.x), f.y);
          }
          void main() {`)
        .replace('#include <color_fragment>', `#include <color_fragment>
          {
            float u = vRun.x;
            float s = vRun.y;
            float au = abs(u);
            // Each chevron's tip points at the ramp, its arms sweeping back toward the rider.
            float sb = max(0.0, s - ${SWEEP.toFixed(3)} * au);
            float p = runupPhase(sb);
            float fw = max(fwidth(p), 1e-4);
            // A band a quarter of the way from one chevron to the next (thicker far off, where the road is foreshortened).
            float g = abs(fract(p - 0.13 + 0.5) - 0.5);
            float paint = 1.0 - smoothstep(0.13 - fw, 0.13 + fw, g);
            float halo = 1.0 - smoothstep(0.13, 0.13 + 0.2 + fw, g);
            float sideSoft = max(fwidth(u), 0.02);
            float edge = 1.0 - smoothstep(uRunWidth * 0.5 - 0.12 - sideSoft, uRunWidth * 0.5 - 0.12 + sideSoft, au);
            paint *= edge;
            halo *= 1.0 - smoothstep(uRunWidth * 0.3, uRunWidth * 0.55, au);
            // Worn paint: blotches gone and fine speckle, fixed to the road.
            float wear = smoothstep(0.15, 0.5, ruNoise(vec2(u * 2.3, s * 0.9) + 17.0)) * smoothstep(0.05, 0.35, ruNoise(vec2(u * 9.0, s * 6.0)));
            wear = mix(1.0, wear, uRunWear);
            // A pulse of light running toward the ramp: each chevron lights whole as it passes.
            float s0 = (RU_NEAR * exp(floor(p) * RU_GROW) - RU_NEAR) / RU_GROW;
            float chase = exp(-6.0 * fract((s0 + uRunChase) / ${CHASE_GAP.toFixed(1)}));
            float level = runupLevel(s);
            // Softer right under the camera, so the nearest chevrons never glare.
            float near = mix(0.55, 1.0, smoothstep(0.0, 30.0, uRunAhead - s));
            float lit = level * (0.75 + 0.7 * chase) * near;
            vec3 col = uRunColor * (0.4 + 1.2 * lit);
            float a = paint * wear * clamp(0.45 + 0.7 * level, 0.0, 1.0) + halo * 0.16 * lit;
            diffuseColor = vec4(col, clamp(a, 0.0, 1.0) * uRunAmount);
          }`);
    };
    const mesh = new THREE.Mesh(this.geometry(), mat);
    mesh.frustumCulled = false; // lifted and bent in its shader
    mesh.layers.set(NO_REFLECT); // paint on the road, not something standing on it
    this.group.add(mesh);
    return { mesh, uniforms };
  }

  /**
   * Match the drawn run-ups to the rules' ramps.
   * @param amount look.rampRunup: 0 draws none (and makes nothing), 1 as designed
   * @param laneToX the middle of a lane across the road
   * @param lift how high the road is D metres along, against the bikes
   */
  update(
    ramps: readonly Ramp[], dist: number, speed: number, dt: number, amount: number, uneven: number,
    laneToX: (lane: number) => number, lift: (d: number) => number,
  ): void {
    const u = this.shared;
    // The pulse runs toward the ramp faster than the bikes, so it reads as leading them on.
    u.uRunChase.value = (u.uRunChase.value + dt * (speed + CHASE_LEAD)) % (CHASE_GAP * 1000);
    if (amount <= 0) {
      for (const m of this.models) m.mesh.visible = false;
      return;
    }
    u.uRunAmount.value = Math.min(1, amount);
    u.uRunColor.value.copy(live.ramp.color);
    u.uRunWidth.value = this.laneWidth * WIDTH;
    u.uRunWear.value = Math.min(1, uneven);
    // Let go of the run-ups of ramps that have gone.
    for (let k = this.ids.length - 1; k >= 0; k--) {
      let found = false;
      for (const r of ramps) if (r.id === this.ids[k]) found = true;
      if (found) continue;
      const m = this.models[k];
      m.mesh.visible = false;
      this.spare.push(m);
      this.ids.splice(k, 1);
      this.models.splice(k, 1);
    }
    for (const r of ramps) {
      let k = this.ids.indexOf(r.id);
      if (k < 0) {
        const m = this.spare.pop() ?? quietly(() => this.make());
        this.ids.push(r.id);
        this.models.push(m);
        k = this.ids.length - 1;
      }
      const m = this.models[k];
      const foot = r.d - RAMP_LENGTH;
      m.mesh.visible = true;
      m.mesh.position.set(laneToX(r.lane), 0, -(foot - dist));
      m.uniforms.uRunAhead.value = foot - dist;
      const ys = m.uniforms.uLift.value;
      for (let i = 0; i <= SEGMENTS; i++) ys[i] = lift(foot - (i / SEGMENTS) * RUNUP_LENGTH);
    }
  }
}
