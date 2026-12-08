/**
 * The ramp run-up: a long run of chevrons painted along a jump ramp's lane for
 * the last stretch before it, pointing at the ramp: about 2.5 seconds of riding
 * long, at least 100 m, fixed for each ramp when it first comes into view
 * (runupPattern.ts). They draw closer together and brighter as the ramp nears.
 * Ripples of light run along them toward the ramp and on up its face, ahead of
 * the bikes at any speed, like a runway's approach lights (Ed, 2026-12-07: ramps
 * were being taken for obstacles): each chevron flares as a wave passes, a soft
 * carpet of the ramp's light fills the lane, and a row of small lamps along
 * each side lights with the waves. Nothing in the hazard colour, and no stripes.
 *
 * Drawing only: one strip of road per ramp in view, one draw call each, painted
 * entirely in its shader (no texture), in the ramp's live colour, so it follows
 * the palette drift without rebuilding. It reads the ramps from the state, as
 * ramps.ts does; where they are is the rules' business.
 */
import * as THREE from 'three';
import type { Ramp } from '../sim/sim';
import { applyBend } from './bend';
import { applySurfaceOffset, SURFACES } from './surfaces';
import { live, quietly } from './colors';
import { RAMP_LENGTH, rampRipple } from './ramps';
import { RUNUP_GLSL, RUNUP_RIPPLE_GAP, rippleLead, runupFix } from './runupPattern';
import { NO_REFLECT } from './world';

/** The strip is cut into this many pieces along its length, each lifted to the road's height there (2 to 4 m apart). */
const SEGMENTS = 50;
/** Width of the painted strip, as a share of a lane. */
const WIDTH = 0.78;
/** How far a chevron's arms sweep back from its tip, metres back per metre out. */
const SWEEP = 1.5;

interface RunUpModel {
  mesh: THREE.Mesh;
  uniforms: { uLift: { value: Float32Array }; uRunAhead: { value: number }; uRunLength: { value: number } };
  /** the ramp's run-up length, metres, fixed when it came into view */
  length: number;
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
    // how far the ripples have run, metres (shared with the kicker's face, so a wave runs on up it)
    uRunChase: rampRipple,
    uRunColor: { value: new THREE.Color() },
    uRunAmount: { value: 1 },
    uRunWidth: { value: 1 },
    uRunWear: { value: 1 },
  };

  constructor(private laneWidth: number) {}

  /** The strip: x across (-0.5 to 0.5), z along it (0 at the ramp's foot to 1 at the far end; the shader scales it by the length). */
  private geometry(): THREE.BufferGeometry {
    if (this.geo) return this.geo;
    const pos: number[] = [];
    const index: number[] = [];
    for (let i = 0; i <= SEGMENTS; i++) {
      const z = i / SEGMENTS;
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

  /** A run-up's material on a stand-in shape, handed back (not kept), for compiling its shader early (View.warmUp). */
  warmUpSample(stub: THREE.BufferGeometry): THREE.Object3D {
    return new THREE.Mesh(stub, this.material(this.uniforms()).mat);
  }

  private uniforms() {
    return { uLift: { value: new Float32Array(SEGMENTS + 1) }, uRunAhead: { value: 0 }, uRunLength: { value: 100 } };
  }

  private make(): RunUpModel {
    const uniforms = this.uniforms();
    const { mat } = this.material(uniforms);
    const mesh = new THREE.Mesh(this.geometry(), mat);
    mesh.name = 'run-up';
    mesh.frustumCulled = false; // lifted and bent in its shader
    mesh.layers.set(NO_REFLECT); // paint on the road, not something standing on it
    // After the critical strip (renderOrder 1), which is see-through and drawn after the city's transparent things:
    // drawn before it, the strip painted over the run-up and hyperspace's run-ups could not be seen at all.
    mesh.renderOrder = 2;
    this.group.add(mesh);
    return { mesh, uniforms, length: 0 };
  }

  private material(uniforms: ReturnType<RunUps['uniforms']>): { mat: THREE.MeshBasicMaterial } {
    const mat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      depthWrite: false,
      fog: true,
    });
    applySurfaceOffset(mat, SURFACES.runup);
    mat.customProgramCacheKey = () => 'runup';
    mat.onBeforeCompile = (shader) => {
      applyBend(shader as never);
      Object.assign(shader.uniforms, this.shared, uniforms);
      shader.vertexShader = shader.vertexShader
        .replace('void main() {', `uniform float uLift[${SEGMENTS + 1}];\nuniform float uRunWidth;\nuniform float uRunLength;\nvarying vec2 vRun;\nvoid main() {`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          // Across the lane, and up to the road's height at this cut.
          transformed.y = uLift[int(transformed.z * ${SEGMENTS.toFixed(1)} + 0.5)] + ${SURFACES.runup.lift.toFixed(3)};
          transformed.x *= uRunWidth;
          transformed.z *= uRunLength;
          vRun = transformed.xz;`);
      shader.fragmentShader = shader.fragmentShader
        .replace('void main() {', `${RUNUP_GLSL}
          uniform vec3 uRunColor;
          uniform float uRunAmount;
          uniform float uRunChase;
          uniform float uRunWidth;
          uniform float uRunWear;
          uniform float uRunAhead;
          uniform float uRunLength;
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
            float halfW = uRunWidth * 0.5;
            // Each chevron's tip points at the ramp, its arms sweeping back toward the rider.
            float sb = max(0.0, s - ${SWEEP.toFixed(3)} * au);
            float p = runupPhase(sb);
            float fw = max(fwidth(p), 1e-4);
            // A band a quarter of the way from one chevron to the next (thicker far off, where the road is foreshortened).
            float g = abs(fract(p - 0.13 + 0.5) - 0.5);
            float paint = 1.0 - smoothstep(0.13 - fw, 0.13 + fw, g);
            float halo = 1.0 - smoothstep(0.13, 0.13 + 0.3 + fw, g);
            float sideSoft = max(fwidth(u), 0.02);
            // (stopping short of the lamps along each side)
            float edge = 1.0 - smoothstep(halfW - 0.24 - sideSoft, halfW - 0.24 + sideSoft, au);
            paint *= edge;
            halo *= 1.0 - smoothstep(halfW * 0.45, halfW * 0.95, au);
            // Worn paint, lightly: blotches gone and fine speckle, fixed to the road.
            float wear = smoothstep(0.15, 0.5, ruNoise(vec2(u * 2.3, s * 0.9) + 17.0)) * smoothstep(0.05, 0.35, ruNoise(vec2(u * 9.0, s * 6.0)));
            wear = mix(1.0, wear, 0.45 * uRunWear);
            // The ripples: each chevron flares whole as a wave passes (s0, its own place); the carpet and the lamps
            // follow the wave itself.
            float s0 = (RU_NEAR * exp(floor(p) * RU_GROW) - RU_NEAR) / RU_GROW;
            float rip = runupRipple(s0, uRunChase);
            float ripS = runupRipple(s, uRunChase);
            float level = runupLevel(s, uRunLength);
            // Softer right under the camera, so the nearest chevrons never glare.
            float near = mix(0.5, 1.0, smoothstep(0.0, 30.0, uRunAhead - s));
            float lit = level * (0.4 + 1.6 * rip) * near;
            // A soft carpet of the ramp's light down the lane, brightening as each wave goes by.
            float carpet = (1.0 - smoothstep(halfW * 0.25, halfW, au)) * level * near * (0.07 + 0.4 * ripS);
            // A row of small lamps along each side, one at every chevron, lit by the waves.
            float ps = runupPhase(s);
            float along = (fract(ps - 0.13 + 0.5) - 0.5) * runupSpacing(s);
            float lampD = length(vec2(along * 0.7, au - (halfW - 0.07)));
            float lampSoft = max(fwidth(lampD), 0.015);
            float lamp = (1.0 - smoothstep(0.07, 0.07 + 0.1 + lampSoft, lampD)) * level * near * (0.45 + 0.9 * ripS);
            vec3 col = uRunColor * (0.55 + 1.25 * lit);
            col = mix(col, vec3(1.0), clamp(0.55 * rip * level + 0.7 * lamp, 0.0, 0.85));
            float a = paint * wear * clamp(0.45 + 0.55 * level + 0.3 * rip, 0.0, 1.0) + halo * 0.35 * lit + carpet + lamp;
            diffuseColor = vec4(col, clamp(a, 0.0, 1.0) * uRunAmount);
          }`);
    };
    return { mat };
  }

  /**
   * Match the drawn run-ups to the rules' ramps.
   * @param amount look.rampRunup: 0 draws none (and makes nothing), 1 as designed
   * @param laneToX the middle of a lane across the road
   * @param lift how high the road is D metres along, against the bikes
   * @param speed the bikes' speed, m/s: it sets each run-up's length as it comes into view
   */
  update(
    ramps: readonly Ramp[], dist: number, speed: number, dt: number, amount: number, uneven: number,
    laneToX: (lane: number) => number, lift: (d: number) => number,
  ): void {
    const u = this.shared;
    // The ripples run toward the ramp faster than the bikes, so they read as leading them on, at any speed. (Kept
    // within a few thousand gaps, for the shader's precision: the waves repeat every RUNUP_RIPPLE_GAP.)
    rampRipple.value = (rampRipple.value + dt * (speed + rippleLead(speed))) % (RUNUP_RIPPLE_GAP * 1000);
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
      // (a ring row carries its own ripples, rings.ts: no chevrons under it)
      for (const r of ramps) if (r.id === this.ids[k] && !r.ring) found = true;
      if (found) continue;
      const m = this.models[k];
      m.mesh.visible = false;
      m.length = 0;
      this.spare.push(m);
      this.ids.splice(k, 1);
      this.models.splice(k, 1);
    }
    for (const r of ramps) {
      if (r.ring) continue;
      const foot = r.d - RAMP_LENGTH;
      let k = this.ids.indexOf(r.id);
      if (k < 0) {
        // Not drawn until its far end comes into view; then its length is fixed: the rules' own (kept clear of
        // obstacles), or, with that switched off, from the speed at that moment.
        const length = runupFix(0, foot - dist, speed, r.runup ?? 0);
        if (!length) continue;
        const m = this.spare.pop() ?? quietly(() => this.make());
        m.length = length;
        m.uniforms.uRunLength.value = length;
        this.ids.push(r.id);
        this.models.push(m);
        k = this.ids.length - 1;
      }
      const m = this.models[k];
      m.mesh.visible = true;
      m.mesh.position.set(laneToX(r.lane), 0, -(foot - dist));
      m.uniforms.uRunAhead.value = foot - dist;
      const ys = m.uniforms.uLift.value;
      for (let i = 0; i <= SEGMENTS; i++) ys[i] = lift(foot - (i / SEGMENTS) * m.length);
    }
  }
}
