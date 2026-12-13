/**
 * The light smear (Ed, 2026-12-13, asked for "a cool transitions effect for light riders changing lanes": "Light smear
 * sounds good. Add some chromatic aberration to it for good measure."). As a rider of light crosses lanes in hyperspace,
 * it leaves a fading afterimage along its path, a long exposure of something moving at light speed, in its prime's
 * colour: a glowing band from where the rider was `SMEAR.time` seconds ago to where it is now, as tall as the rider,
 * brightest at the rider and fading towards the trailing end. The smear has its own colour split along its length: its
 * red reaches further back (the trailing edge red-shifted) and its blue a little ahead of the rider (the leading edge
 * blue), on top of the lens's reform split.
 *
 * Cost: one mesh of quads for every rider at once (a quad a smearing rider), additive, drawn only while a smear shows;
 * its program compiled with the scene at load (it is always in the scene, with nothing to draw). Drawing only.
 */
import * as THREE from 'three';
import { withBend } from './bend';
import type { Bike } from './bike';

export const SMEAR = {
  /** how strong (0 none; `?smear=`) */
  strength: 1,
  /** seconds of path the smear covers: it fades out this long after the rider stops (`?smearlen=`) */
  time: 0.25,
  /** the smear's own colour split: how far its red and blue are shifted along it, a share of its length (`?smearca=`) */
  ca: 0.22,
  /** how bright at its brightest, against the riders' own glow (2.9): kept well under it so the riders stay brightest */
  peak: 0.55,
  /** sideways metres a rider must have moved in `time` before it smears (its own wander within a lane never does) */
  minMove: 0.6,
};

/** the most riders smearing at once (quads in the mesh) */
const MAX = 96;
/** the band reaches this far past the rider, a share of its length: room for the blue fringe ahead */
const LEAD = 0.14;

interface Track {
  /** recent places: time, x across the road */
  t: number[];
  x: number[];
  seen: number;
}

export class LightSmear {
  readonly mesh: THREE.Mesh;
  private readonly geo = new THREE.BufferGeometry();
  private readonly pos = new Float32Array(MAX * 4 * 3);
  private readonly col = new Float32Array(MAX * 4 * 3);
  private readonly uv = new Float32Array(MAX * 4 * 2);
  private readonly tracks = new Map<Bike, Track>();
  private readonly box = new THREE.Box3();
  private readonly uniforms = { uSmearCA: { value: SMEAR.ca } };
  private clock = 0;
  private n = 0;

  constructor() {
    const idx = new Uint16Array(MAX * 6);
    for (let i = 0; i < MAX; i++) idx.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3], i * 6);
    this.geo.setIndex(new THREE.BufferAttribute(idx, 1));
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('aSmear', new THREE.BufferAttribute(this.uv, 2).setUsage(THREE.DynamicDrawUsage));
    this.geo.setDrawRange(0, 0);
    const mat = new THREE.MeshBasicMaterial({
      vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
    });
    const u = this.uniforms;
    mat.onBeforeCompile = withBend((shader: THREE.WebGLProgramParametersWithUniforms) => {
      Object.assign(shader.uniforms, u);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec2 aSmear;\nvarying vec2 vSmear;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSmear = aSmear;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>
varying vec2 vSmear;
uniform float uSmearCA;
/** along the band: 0 at its trailing end, 1 at the rider; brightest at the rider, gone just past it */
float smearAt(float u) {
  if (u <= 0.0) return 0.0;
  if (u <= 1.0) return pow(u, 1.8);
  return exp(-(u - 1.0) * 28.0);
}`)
        .replace('#include <color_fragment>', `#include <color_fragment>
{
  float across = exp(-vSmear.y * vSmear.y * 4.0);
  // its own colour split: the red reaching further back, the blue a little ahead
  vec3 split = vec3(smearAt(vSmear.x + uSmearCA), smearAt(vSmear.x), smearAt(vSmear.x - uSmearCA));
  // (a little white in it, so the fringes show on any prime's colour)
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(0.33))), 0.35) * split * across;
}`);
    });
    // Its own key: nothing else draws with this program.
    mat.customProgramCacheKey = () => 'light-smear';
    this.mesh = new THREE.Mesh(this.geo, mat);
    this.mesh.name = 'light smear';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 4;
  }

  /**
   * Move on a frame: `riders` are your riders of light now (their bikes and colours), or none outside hyperspace.
   * `lane` is a lane's width, metres (the smear's brightness grows over the first lane of a move).
   */
  update(dt: number, riders: readonly { bike: Bike; color: THREE.Color }[], lane: number): void {
    this.clock += Math.max(0, dt);
    const keep = Math.max(0.02, SMEAR.time);
    this.n = 0;
    const on = SMEAR.strength > 0;
    this.uniforms.uSmearCA.value = SMEAR.ca;
    for (const r of riders) {
      const g = r.bike.group;
      if (!on || !g.visible) continue;
      let tr = this.tracks.get(r.bike);
      if (!tr) this.tracks.set(r.bike, (tr = { t: [], x: [], seen: 0 }));
      tr.seen = this.clock;
      // (its parents' places as of now: the scene's matrices are otherwise brought up to date only when it is drawn)
      g.updateWorldMatrix(true, false);
      this.box.setFromObject(g);
      if (this.box.isEmpty()) continue;
      const x = (this.box.min.x + this.box.max.x) / 2;
      tr.t.push(this.clock);
      tr.x.push(x);
      while (tr.t.length > 2 && this.clock - tr.t[1] > keep) {
        tr.t.shift();
        tr.x.shift();
      }
      // where it was `keep` seconds ago (the oldest kept), and how far it has come across since
      const back = tr.x[0];
      const move = x - back;
      if (Math.abs(move) < SMEAR.minMove || this.n >= MAX) continue;
      // brought to one brightness whatever the prime (as the riders' own glow is: lightFigure.ts), less than theirs
      const lum = Math.max(0.03, 0.2126 * r.color.r + 0.7152 * r.color.g + 0.0722 * r.color.b);
      const k = (SMEAR.strength * SMEAR.peak / lum) * Math.min(1, (Math.abs(move) - SMEAR.minMove) / Math.max(0.1, lane * 0.3));
      // A band from where it was to just past where it is, as tall as the rider, at its depth.
      const y0 = this.box.min.y;
      const y1 = this.box.max.y;
      const z = (this.box.min.z + this.box.max.z) / 2;
      const head = x + move * LEAD;
      const i = this.n++;
      const p = this.pos;
      p.set([back, y0, z, head, y0, z, head, y1, z, back, y1, z], i * 12);
      const c = r.color;
      for (let v = 0; v < 4; v++) this.col.set([c.r * k, c.g * k, c.b * k], i * 12 + v * 3);
      this.uv.set([0, -1, 1 + LEAD, -1, 1 + LEAD, 1, 0, 1], i * 8);
    }
    // forget riders long gone
    for (const [b, tr] of this.tracks) if (this.clock - tr.seen > 1) this.tracks.delete(b);
    this.geo.setDrawRange(0, this.n * 6);
    if (this.n > 0) {
      (this.geo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
      (this.geo.attributes.color as THREE.BufferAttribute).needsUpdate = true;
      (this.geo.attributes.aSmear as THREE.BufferAttribute).needsUpdate = true;
    }
  }

  /** Every track forgotten (a restart). */
  reset(): void {
    this.tracks.clear();
    this.geo.setDrawRange(0, 0);
  }
}
