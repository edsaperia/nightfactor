/**
 * The zeta range: the real landscape −log |ζ(σ + it)| as a mountain range in
 * the sky behind the city (Ed, 2026-12-06). Every zero of zeta on the critical
 * line rises as a spire, and the spires stand in one file that recedes
 * diagonally into the distance, nearest and tallest at the front left. Its ground
 * is level and every spire stands straight up (Ed, 2026-12-06: no tilt). As you
 * ride, t goes up (src/render/zeta.ts), so the file marches past and new spires
 * keep coming up the range from the horizon on the right.
 *
 * One mesh, one draw call. Its heights live in a small texture (one row per
 * sixteenth of a unit of t, a ring buffer), streamed a few rows at a time as t
 * moves on, and read in the vertex shader. Far up the strip a row costs more
 * (zeta needs more terms there), so the rows are worked out ahead a few per
 * frame within a fixed amount of work, and never all at once. The mesh is a fixed grid that slides
 * along by less than one of its own steps and is re-read a step further on, so
 * a spire never shimmers as it moves through the grid.
 *
 * It is a backdrop, like the sky: drawn at the far plane (behind everything the
 * scene draws, so the city stands in front of it), with no fog of its own but a
 * haze towards the palette's, faded out at its base and its sides so it never
 * shows a hard edge, not reflected in the wet road, and dim enough never to
 * bloom or throw a flare. It bends with the road as one piece, as the far end of
 * the road does. Its colours are the live palette's (src/render/colors.ts), so it
 * follows the drift with nothing rebuilt. Made quietly (no Math.random).
 */
import { levelsText } from '../levelsOn';
import * as THREE from 'three';
import { perfEnd, perfNote, perfStart } from '../perf';
import { live, liveColorVersion, livePrime, PaletteColours, paletteRgb, quietly } from './colors';
import { primeHex, type Palette } from './palettes';
import { bend, BEND_START } from './bend';
import { NO_REFLECT } from './world';
import { skyLight } from './skyLight';
import { AMBER, luminance, PLUM, tame, type RGB } from './offRed';
import { HEIGHT_MAX, HEIGHT_MIN, METRES_PER_SPIRE, RAMP_STOPS, SIGMA_MAX, SIGMA_MIN, T_START, tAtDistance, termsAt, zeroCount, zetaRow } from './zeta';

/** Ed's choice 744: the mountains' colours as the palette has them (0), or where they near the hazard's red turned to amber (1) or plum (2), as bright as they were */
export const RANGE: { offRed: 0 | 1 | 2 } = { offRed: 0 };

/** the mountains' four colours in one palette, turned `aside` where they near the hazard's red */
export const rangeIn = (p: Palette, aside: RGB): RGB[] => RAMP_STOPS.slice(1).map((s) => { const c = paletteRgb(primeHex(p, s.prime!)); return tame(c, luminance(c), aside); });

/** how much of the strip is in view at once (units of t): the first eleven zeros, at the start (Ed, from the tuner) */
export const RANGE_WINDOW = 47;
/** metres per unit of t along the file of spires, per unit of σ across it, per unit of height */
const MT = 22;
const MS = 106;
const MY = 25.5;
/** mesh rows per unit of t, and texture rows per unit of t (twice as fine, for the shading) */
const MESH_PER_T = 8;
const TEX_PER_T = 16;
const ROWS_PER_STEP = TEX_PER_T / MESH_PER_T;
/** the height texture: columns across σ, and the ring of rows along t */
const TEX_W = 128;
const TEX_H = 1024;
/** rows filled ahead of what is needed, so the texture is sent again only every few seconds */
const AHEAD = 48;
/**
 * How much zeta is worked out in a frame, in terms times columns (a row costs termsAt(t) × TEX_W; one
 * of them takes about 2 ns on a desktop). A row far up the strip costs more than one near the start
 * (src/render/zeta.ts: 0.03 ms at t = 100, 0.45 ms at t = 5,000), so rows are worked out ahead a few
 * each frame, never more than this, and the texture is sent when the grid is about to need them.
 * Near the start this is more than a whole batch of AHEAD rows, which goes in one frame, as before.
 */
const STREAM_WORK = 300_000;
/** A fresh window (a new run, a jump, or the range switched on) costing no more than this is made at once (any t up to about 170) … */
const FRESH_AT_ONCE = (RANGE_WINDOW * TEX_PER_T + 8 + AHEAD) * 45 * TEX_W;
/** … and otherwise over several frames, this much each, with the range hidden until it is whole. */
const FRESH_WORK = 600_000;
/** the work of one texture row */
const rowWork = (r: number) => termsAt(r / TEX_PER_T) * TEX_W;
/** the near end of the file of spires (σ = ½, t at the window's start), in the scene: left and well ahead */
const NEAR = new THREE.Vector3(-290, -35, -150);
/** the direction of the file, receding to the right, 33° off the line across the view */
const YAW = THREE.MathUtils.degToRad(33);
/**
 * The range takes the road's bend as one piece, turning through the angle the bend gives the far end
 * of the road (where the fog closes over it, on the horizon), so its base stays on the horizon and it
 * keeps its place over the gap the road makes between the towers.
 */
const BEND_DEPTH = 290;
const FORWARD = new THREE.Vector3(0, 0, -1);
const UP = new THREE.Vector3(0, 1, 0);

/** The σ of each column of the grid: finer round the critical line, where the spires are. */
function gridSigmas(): number[] {
  const out: number[] = [];
  for (let s = SIGMA_MIN; s < -0.1 - 1e-9; s += 0.1) out.push(s);
  for (let s = -0.1; s < 1.1 - 1e-9; s += 0.025) out.push(s);
  for (let s = 1.1; s < SIGMA_MAX + 1e-9; s += 0.1) out.push(Math.min(s, SIGMA_MAX));
  return out;
}

/** where row r (from t = 0) lives in the texture's ring of rows */
const ring = (r: number) => (((r % TEX_H) + TEX_H) % TEX_H) * TEX_W;

const VERT = /* glsl */ `
uniform sampler2D tHeight;
uniform float uRow0;
uniform float uSlide;
uniform vec2 uBend;
//@levels
uniform float uFoot;
//@end
varying vec2 vUv;
varying float vU;
varying float vS;
varying float vH;
varying vec3 vSkyDir;
void main() {
  float k = position.x;
  float sigma = position.z;
  float row = uRow0 + k * ${ROWS_PER_STEP.toFixed(1)};
  float s01 = (sigma - ${SIGMA_MIN.toFixed(2)}) / ${(SIGMA_MAX - SIGMA_MIN).toFixed(2)};
  float u = s01 * ${((TEX_W - 1) / TEX_W).toFixed(6)} + ${(0.5 / TEX_W).toFixed(6)};
  vUv = vec2(u, row + 0.5);
  float h = texture2D(tHeight, vec2(u, fract((row + 0.5) / ${TEX_H.toFixed(1)}))).r;
  //@levels
  // (standing on hyperspace's ground, its flanks come down to it before and behind)
  h = mix(h, ${HEIGHT_MIN.toFixed(2)}, uFoot * (1.0 - smoothstep(0.0, 0.1, s01) * (1.0 - smoothstep(0.8, 1.0, s01))));
  //@end
  vH = (h - (${HEIGHT_MIN.toFixed(2)})) / ${(HEIGHT_MAX - HEIGHT_MIN).toFixed(2)};
  vU = k / ${(RANGE_WINDOW * MESH_PER_T).toFixed(1)};
  vS = s01;
  float across = (sigma - 0.5) * ${MS.toFixed(2)};
  vec3 p = vec3(k * ${(MT / MESH_PER_T).toFixed(4)} - uSlide, (h - (${HEIGHT_MIN.toFixed(2)})) * ${MY.toFixed(2)}, -across);
  vSkyDir = (modelMatrix * vec4(p, 1.0)).xyz - cameraPosition;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  // The road's bend, as the far end of the road takes it: the whole range turns through that angle.
  float far = ${(BEND_DEPTH - BEND_START).toFixed(1)};
  mv.xy += uBend * far * far * (-mv.z / ${BEND_DEPTH.toFixed(1)});
  vec4 clip = projectionMatrix * mv;
  // At the far plane: behind everything else in the scene.
  clip.z = clip.w * 0.99999;
  gl_Position = clip;
}
`;

const FRAG = /* glsl */ `
uniform sampler2D tHeight;
uniform vec3 uC0;
uniform vec3 uC1;
uniform vec3 uC2;
uniform vec3 uC3;
uniform vec3 uC4;
uniform vec3 uHaze;
uniform vec3 uLight;
uniform float uAmount;
uniform float uGain;
//@levels
uniform float uFoot;
//@end
uniform vec4 uSkyRim;
uniform vec3 uSkyLightDir;
uniform float uSkyShade;
uniform float uSkyFlash;
varying vec3 vSkyDir;
varying vec2 vUv;
varying float vU;
varying float vS;
varying float vH;
float heightAt(vec2 uv) {
  return texture2D(tHeight, vec2(uv.x, fract(uv.y / ${TEX_H.toFixed(1)}))).r;
}
vec3 ramp(float h) {
  vec3 c = mix(uC0, uC1, smoothstep(${RAMP_STOPS[0].at.toFixed(2)}, ${RAMP_STOPS[1].at.toFixed(2)}, h));
  c = mix(c, uC2, smoothstep(${RAMP_STOPS[1].at.toFixed(2)}, ${RAMP_STOPS[2].at.toFixed(2)}, h));
  c = mix(c, uC3, smoothstep(${RAMP_STOPS[2].at.toFixed(2)}, ${RAMP_STOPS[3].at.toFixed(2)}, h));
  return mix(c, uC4, smoothstep(${RAMP_STOPS[3].at.toFixed(2)}, ${RAMP_STOPS[4].at.toFixed(2)}, h));
}
void main() {
  // The slope, from the heights either side: shaded like terrain, lit from the upper left.
  float du = 1.0 / ${TEX_W.toFixed(1)};
  float hs = heightAt(vUv + vec2(du, 0.0)) - heightAt(vUv - vec2(du, 0.0));
  float ht = heightAt(vUv + vec2(0.0, 1.0)) - heightAt(vUv - vec2(0.0, 1.0));
  float dydx = ht * ${MY.toFixed(2)} / (2.0 * ${(MT / TEX_PER_T).toFixed(4)});
  float dydz = -hs * ${MY.toFixed(2)} / (2.0 * ${(((SIGMA_MAX - SIGMA_MIN) / (TEX_W - 1)) * MS).toFixed(4)});
  vec3 n = normalize(vec3(-dydx, 1.0, -dydz));
  float lit = max(dot(n, uLight), 0.0);
  vec3 col = ramp(vH) * (0.15 + 1.25 * lit * lit) * uGain;
  // The sky (src/render/sky.ts): against a low sun the spires stand dark, their flanks rimmed with its
  // light, most of all near it; a lightning flash behind the range leaves them darker still. Skipped
  // while the sky is off, so the range is exactly as before it.
  if (uSkyRim.a > 0.0 || uSkyShade > 0.0 || uSkyFlash > 0.0) {
    float toward = max(dot(normalize(vSkyDir), uSkyLightDir), 0.0);
    float near = pow(toward, 30.0);
    col *= 1.0 - uSkyShade * (0.45 + 0.55 * near) - 0.35 * uSkyFlash;
    float steep = clamp(1.0 - n.y, 0.0, 1.0);
    float rim = steep * smoothstep(0.25, 0.85, vH) * (0.25 + 0.75 * near);
    col += uSkyRim.rgb * uSkyRim.a * rim * 0.55;
  }
  // Haze: more of it into the distance and down towards the base.
  float haze = 0.1 + 0.4 * vU + 0.2 * (1.0 - smoothstep(0.1, 0.5, vH));
  col = mix(col, uHaze, clamp(haze, 0.0, 1.0));
  // Never bright enough to bloom or throw a flare (the bloom starts at 1.0).
  col = min(col, vec3(0.85));
  // No hard edge anywhere: the base melts into the horizon haze, the ends and sides fade out.
  //@levels
  // (on hyperspace's levels its feet stand on the ground, at the horizon: levelGround.ts)
  float a = mix(smoothstep(0.03, 0.26, vH), 1.0, uFoot);
  //@else
  float a = smoothstep(0.03, 0.26, vH);
  //@end
  a *= smoothstep(0.0, 0.08, vU) * (1.0 - smoothstep(0.8, 1.0, vU));
  //@levels
  a *= mix(smoothstep(0.0, 0.12, vS) * (1.0 - smoothstep(0.72, 1.0, vS)), 1.0, uFoot);
  //@else
  a *= smoothstep(0.0, 0.12, vS) * (1.0 - smoothstep(0.72, 1.0, vS));
  //@end
  gl_FragColor = vec4(col, a * uAmount);
  #include <colorspace_fragment>
}
`;

export class ZetaRange {
  readonly mesh: THREE.Mesh;
  private texture: THREE.DataTexture;
  private data: Uint16Array;
  private row = new Float32Array(TEX_W);
  private uniforms: Record<string, THREE.IUniform>;
  /** the rows of the strip the texture holds now: [from, to], in rows from t = 0 */
  private filledFrom = 1;
  private filledTo = 0;
  /** rows worked out into the data so far (beyond filledTo: worked out ahead, not yet sent) */
  private computedTo = 0;
  /** a fresh window being made over several frames: its rows [from, to], and the next row to work out */
  private fresh: { from: number; to: number; next: number } | null = null;
  /** the rows a run starts with, kept once made, so a restart copies them rather than working them out again */
  private home: { from: number; to: number; rows: Uint16Array } | null = null;
  /** mesh rows (along t) */
  private steps: number;
  /** metres added to the distance ridden, for the range alone (startAt; 0 in play) */
  private lift = 0;

  constructor() {
    const sigmas = gridSigmas();
    this.steps = RANGE_WINDOW * MESH_PER_T + 1;
    const cols = sigmas.length;
    const made = quietly(() => {
      const data = new Uint16Array(TEX_W * TEX_H);
      const texture = new THREE.DataTexture(data, TEX_W, TEX_H, THREE.RedFormat, THREE.HalfFloatType);
      texture.minFilter = THREE.LinearFilter;
      texture.magFilter = THREE.LinearFilter;
      texture.wrapS = THREE.ClampToEdgeWrapping;
      texture.wrapT = THREE.RepeatWrapping;
      texture.generateMipmaps = false;

      // The grid: x is the step along t, z is σ (the shader places them). Quads are drawn far to near
      // (a painter's order, from where the camera rides), since the range sits at the far plane.
      const pos = new Float32Array(this.steps * cols * 3);
      for (let k = 0; k < this.steps; k++) {
        for (let i = 0; i < cols; i++) {
          const o = (k * cols + i) * 3;
          pos[o] = k;
          pos[o + 2] = sigmas[i];
        }
      }
      // The range's frame: turned to recede to the right.
      const frame = new THREE.Object3D();
      frame.position.copy(NEAR);
      frame.rotation.y = YAW;
      frame.updateMatrixWorld(true);
      // A heightfield draws correctly far to near by its distance across the ground from the eye
      // (where the camera rides, in the range's frame): nothing further off can hide anything nearer.
      const eye = frame.worldToLocal(new THREE.Vector3(0, 3, 5));
      const quads: { d: number; k: number; i: number }[] = [];
      for (let k = 0; k + 1 < this.steps; k++) {
        for (let i = 0; i + 1 < cols; i++) {
          const lx = (k + 0.5) * (MT / MESH_PER_T);
          const lz = -((sigmas[i] + sigmas[i + 1]) / 2 - 0.5) * MS;
          quads.push({ d: Math.hypot(lx - eye.x, lz - eye.z), k, i });
        }
      }
      quads.sort((a, b) => b.d - a.d);
      const index = new Uint16Array(quads.length * 6);
      quads.forEach((q, n) => {
        const a = q.k * cols + q.i;
        const b = a + 1;
        const c = a + cols;
        const d = c + 1;
        index.set([a, c, b, b, c, d], n * 6);
      });
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geometry.setIndex(new THREE.BufferAttribute(index, 1));

      // Lit from the upper left, in the range's own frame.
      const light = new THREE.Vector3(-0.55, 0.62, 0.45).normalize().applyQuaternion(frame.quaternion.clone().invert());
      const uniforms: Record<string, THREE.IUniform> = {
        tHeight: { value: texture },
        uRow0: { value: 0 },
        uSlide: { value: 0 },
        uBend: bend,
        uC0: { value: live.haze.color },
        uC1: { value: livePrime(RAMP_STOPS[1].prime!).color },
        uC2: { value: livePrime(RAMP_STOPS[2].prime!).color },
        uC3: { value: livePrime(RAMP_STOPS[3].prime!).color },
        uC4: { value: livePrime(RAMP_STOPS[4].prime!).color },
        uHaze: { value: live.haze.color },
        uLight: { value: light },
        uAmount: { value: 1 },
        uGain: { value: 0.8 },
        uFoot: { value: 0 },
        ...skyLight,
      };
      const material = new THREE.ShaderMaterial({
        uniforms, vertexShader: levelsText(VERT), fragmentShader: levelsText(FRAG),
        transparent: true, depthWrite: false, depthTest: true, fog: false,
      });
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.copy(NEAR);
      mesh.rotation.copy(frame.rotation);
      mesh.frustumCulled = false;
      // After the sky, before everything else that is see-through.
      mesh.renderOrder = -9;
      mesh.layers.set(NO_REFLECT);
      mesh.visible = false;
      return { data, texture, mesh, uniforms };
    });
    this.data = made.data;
    this.texture = made.texture;
    this.mesh = made.mesh;
    this.uniforms = made.uniforms;
  }

  /** Fill texture rows [from, to] (rows from t = 0) with the landscape (into the data; the caller sends it). */
  private fill(from: number, to: number): void {
    const t0 = perfStart();
    this.fillRows(from, to);
    perfEnd(t0, 'zeta rows');
  }

  private fillRows(from: number, to: number): void {
    for (let r = from; r <= to; r++) {
      zetaRow(r / TEX_PER_T, this.row);
      const o = ring(r);
      for (let j = 0; j < TEX_W; j++) this.data[o + j] = THREE.DataUtils.toHalfFloat(this.row[j]);
    }
  }

  /** Fill rows from `from` towards `to` within `work` (always at least one row); returns the last row filled. */
  private fillWithin(from: number, to: number, work: number): number {
    let spent = 0;
    let r = from;
    for (; r <= to; r++) {
      const w = rowWork(r);
      if (r > from && spent + w > work) break;
      spent += w;
      this.fill(r, r);
    }
    return r - 1;
  }

  /**
   * @param dist metres ridden this run
   * @param amount `look.zetaRange`: 0 draws nothing (and computes nothing), 1 the whole range
   */
  /**
   * In hyperspace with arches the range is the strip's horizon, its mountains phase (Ed, 2026-12-12: "a kind of pink horizon ... I quite like
   * it but it needs to line up with the vanishing point of the ribbon"): turned about the camera so that the level line
   * straight ahead, where its base lies, points where the ribbon goes (`aim`, in the camera's frame; view.ts roadAim),
   * by `k` (0 as in the city, 1 wholly). Null or 0: where it always stood.
   */
  pin(camera: THREE.Camera, aim: THREE.Vector3 | null, k: number): void {
    if (!aim || !(k > 0)) {
      if (this.pinned) {
        this.uniforms.uFoot.value = 0;
        this.mesh.position.copy(NEAR);
        this.mesh.quaternion.copy(this.baseQ);
        this.pinned = false;
      }
      return;
    }
    this.pinned = true;
    const dir = this.pinDir.copy(aim).applyQuaternion(camera.quaternion).normalize();
    this.pinQ.setFromUnitVectors(FORWARD, dir);
    if (k < 1) this.pinQ.copy(this.pinI).slerp(this.pinTo.setFromUnitVectors(FORWARD, dir), k);
    this.mesh.quaternion.copy(this.pinQ).multiply(this.baseQ);
    this.mesh.position.copy(NEAR).sub(camera.position).applyQuaternion(this.pinQ).add(camera.position);
  }
  /**
   * On hyperspace's levels (Ed, 2026-12-22: "Can you think about the horizon and how it relates to the road? It doesn't stay level
   * how I expect"): far off on the level ground, its feet at the true horizon, placed by the camera alone: straight out from its
   * own height, and turned by the way it heads (`heading`, metres across a metre on). `k` 0 as in the city, 1 wholly.
   */
  stand(camera: THREE.Camera, heading: number, k: number): void {
    this.uniforms.uFoot.value = k;
    this.pinned = true;
    this.pinQ.setFromAxisAngle(UP, Math.atan(heading) * k);
    this.mesh.quaternion.copy(this.pinQ).multiply(this.baseQ);
    this.mesh.position.set(NEAR.x, 0, NEAR.z - camera.position.z * k).applyQuaternion(this.pinQ);
    this.mesh.position.x += camera.position.x * k;
    this.mesh.position.z += camera.position.z * k;
    this.mesh.position.y = NEAR.y + (camera.position.y - NEAR.y) * k;
  }
  private pinned = false;
  private readonly baseQ = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, YAW, 0));
  private readonly pinQ = new THREE.Quaternion();
  private readonly pinTo = new THREE.Quaternion();
  private readonly pinI = new THREE.Quaternion();
  private readonly pinDir = new THREE.Vector3();

  /** its four colours turned off red, where they are (RANGE), and the live colours they were made from */
  private readonly turned = RAMP_STOPS.slice(1).map(() => new THREE.Color());
  private turnedAt = '';
  private turnedTo = 0;
  private readonly offRed = new PaletteColours((p) => rangeIn(p, RANGE.offRed === 1 ? AMBER : PLUM));
  private recolour(): void {
    const key = RANGE.offRed ? `${RANGE.offRed} ${liveColorVersion()}` : '';
    if (key === this.turnedAt) return;
    this.turnedAt = key;
    if (key && RANGE.offRed !== this.turnedTo) { this.turnedTo = RANGE.offRed; this.offRed.forget(); }
    RAMP_STOPS.slice(1).forEach((s, i) => { this.uniforms[`uC${i + 1}`].value = key ? this.turned[i].setRGB(...this.offRed.get()[i]) : livePrime(s.prime!).color; });
  }

  update(dist: number, amount: number): void {
    if (!(amount > 0)) {
      this.mesh.visible = false;
      return;
    }
    this.recolour();
    this.uniforms.uAmount.value = Math.min(1, amount);
    const t = tAtDistance(dist + this.lift);
    const k0 = Math.floor(t * MESH_PER_T);
    const row0 = k0 * ROWS_PER_STEP;
    // the rows the grid and its shading read, one either side, and the rows to have ready beyond them
    const need0 = row0 - 1;
    const need1 = row0 + (this.steps - 1) * ROWS_PER_STEP + 1;
    const ahead = need1 + AHEAD;
    if (!this.fresh && (need0 < this.filledFrom || need0 > this.filledTo)) {
      // A fresh start (a new run, or a jump): the whole window.
      const home = this.home;
      let work = 0;
      for (let r = need0; r <= ahead && work <= FRESH_AT_ONCE; r += ROWS_PER_STEP) work += rowWork(r) * ROWS_PER_STEP;
      if (home && need0 === home.from && ahead <= home.to) {
        for (let r = need0; r <= ahead; r++) this.data.set(home.rows.subarray((r - need0) * TEX_W, (r - need0 + 1) * TEX_W), ring(r));
        this.done(need0, ahead);
      } else if (work <= FRESH_AT_ONCE) {
        this.fill(need0, ahead);
        if (!home && t === T_START) {
          const rows = new Uint16Array((ahead - need0 + 1) * TEX_W);
          for (let r = need0; r <= ahead; r++) rows.set(this.data.subarray(ring(r), ring(r) + TEX_W), (r - need0) * TEX_W);
          this.home = { from: need0, to: ahead, rows };
        }
        this.done(need0, ahead);
      } else {
        // Far up the strip a whole window is too much for one frame: made over several, out of sight.
        this.fresh = { from: need0, to: ahead, next: need0 };
      }
    }
    const fresh = this.fresh;
    if (fresh) {
      if (need0 < fresh.from || need0 > fresh.to) {
        // Moved on past it (or jumped) while it was being made: start it again where the range is now.
        fresh.from = fresh.next = need0;
        fresh.to = ahead;
      }
      fresh.to = Math.min(Math.max(fresh.to, ahead), fresh.from + TEX_H - 1);
      fresh.next = this.fillWithin(fresh.next, fresh.to, FRESH_WORK) + 1;
      if (fresh.next <= fresh.to || fresh.to < need1) {
        this.mesh.visible = false;
        return;
      }
      this.fresh = null;
      this.done(fresh.from, fresh.to);
    }
    // Moving on: the rows ahead, a few each frame (any the grid needs now at once, whatever they cost) …
    if (this.computedTo < need1) {
      this.fill(this.computedTo + 1, need1);
      this.computedTo = need1;
    }
    if (this.computedTo < ahead) this.computedTo = this.fillWithin(this.computedTo + 1, ahead, STREAM_WORK);
    // … and sent when the grid is about to read rows the texture does not hold yet.
    if (need1 > this.filledTo) this.done(this.filledFrom, this.computedTo);
    this.mesh.visible = true;
    this.uniforms.uRow0.value = row0;
    this.uniforms.uSlide.value = (t * MESH_PER_T - k0) * (MT / MESH_PER_T);
  }

  /** For looking far up the strip (?zetat=): the range starts at t (at the start of a run) as if ridden there. Drawing only. */
  startAt(t: number): void {
    this.lift = t > T_START ? METRES_PER_SPIRE * (zeroCount(t) - zeroCount(T_START)) : 0;
  }

  /** The data now holds rows [from, to]: send it. */
  private done(from: number, to: number): void {
    this.filledTo = this.computedTo = to;
    this.filledFrom = Math.max(from, to - TEX_H + 1);
    this.texture.needsUpdate = true;
    perfNote('zeta texture sent');
  }

  dispose(): void {
    this.texture.dispose();
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}
