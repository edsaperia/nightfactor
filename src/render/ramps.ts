/**
 * Jump ramps: a lit kicker standing in one lane, with chevrons up its face,
 * a light bar along its lip and a "+1" above it, all in the palette's accent
 * (never the hazard colour), so it reads at once as "jump here, go up one".
 * Made to read as a gift, not a hazard (Ed, 2026-12-07: playtesters took ramps
 * for obstacles): the face glows in the ramp's colour rather than standing dark,
 * the run-up's ripples of light (runup.ts) carry on up its chevrons, its body
 * glows softly, and its "+1" is a clean badge with an arrow, not the scan-lined
 * hologram the obstacles' numbers use.
 * Drawing only: where the ramps are, and what they do, is the rules' business
 * (src/sim/sim.ts, placeRamps and jumpRamps).
 */
import * as THREE from 'three';
import type { Ramp } from '../sim/sim';
import { live, liveColorVersion } from './colors';
import { makeLabel } from './labels';
import { makeGroundGlow } from './world';
import { fadeNearCamera, withBend } from './bend';
import { numberFont, onNumberFontReady } from './font';
import { RUNUP_GLSL } from './runupPattern';
import { SURFACES } from './surfaces';

/**
 * Size of a ramp: across its lane (a share of the lane: 2.0 m on the old 2.4 m lanes, 2.5 m on 3.0 m,
 * so the run-up chevrons, 0.78 of a lane, still sit just inside it), metres along the road, and the
 * height of its lip.
 */
export const RAMP_WIDTH = 2.0 / 2.4;
/** Foot to lip: the rules' (src/sim/rampRunup.ts), since the run-up's clear stretch ends at the foot. */
import { RAMP_LENGTH } from '../sim/rampRunup';
export { RAMP_LENGTH };
export const RAMP_HEIGHT = 0.95;
/** How tall the "+1" badge is, metres (it is 2:1). */
const BADGE_HEIGHT = 1.9;

/** The ramp's colour now: the palette's accent if it has one, otherwise its second neon. A fresh copy. */
export function rampColor(): THREE.Color {
  return live.ramp.color.clone();
}


interface RampModel {
  group: THREE.Group;
  label: THREE.Sprite;
}

/**
 * How far the ripples of light have run, metres: shared by every run-up (runup.ts, which moves it on each frame) and
 * every kicker's face, so a wave reaching a ramp's foot carries straight on up its chevrons.
 */
export const rampRipple = { value: 0 };

/** Chevrons up the face, and how far they stand in from its sides (a share of its width). */
const FACE_CHEVRONS = 3;

/**
 * The "+1" badge: an arrow pointing up over "+1", white with a soft glow, drawn once and tinted by the sprite's colour
 * (the live ramp colour). Clean, without the scan lines of the obstacles' hologram numbers, so it never reads as one.
 */
function badgeTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const draw = () => {
    const g = c.getContext('2d')!;
    g.clearRect(0, 0, c.width, c.height);
    g.lineJoin = 'round';
    g.lineCap = 'round';
    const paint = (blur: number, alpha: number, width: number) => {
      g.save();
      g.shadowColor = `rgba(255,255,255,${alpha})`;
      g.shadowBlur = blur;
      g.strokeStyle = g.fillStyle = `rgba(255,255,255,${alpha})`;
      // the arrow: a chevron pointing up, left of the number
      g.lineWidth = width;
      g.beginPath();
      g.moveTo(26, 76);
      g.lineTo(56, 44);
      g.lineTo(86, 76);
      g.stroke();
      g.beginPath();
      g.moveTo(26, 100);
      g.lineTo(56, 68);
      g.lineTo(86, 100);
      g.stroke();
      g.font = numberFont(88);
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText('+1', 168, 70);
      g.restore();
    };
    paint(26, 0.55, 15);
    paint(6, 1, 11);
    tex.needsUpdate = true;
  };
  draw();
  onNumberFontReady(draw);
  return tex;
}

export class Ramps {
  readonly group = new THREE.Group();
  private live = new Map<number, RampModel>();
  private spare: RampModel[] = [];
  private version = -1;
  private time = 0;
  // Shared by every ramp, recoloured when the palette changes. The body glows softly in the ramp's colour (dark steel
  // read as one more obstacle); the face is painted in its shader, the ripples running up it.
  private body = new THREE.MeshStandardMaterial({ color: 0x15151c, roughness: 0.55, metalness: 0.4, side: THREE.DoubleSide });
  private faceUniforms = { uFaceColor: { value: new THREE.Color() }, uRunChase: rampRipple };
  private face = this.faceMaterial();
  private badge: THREE.CanvasTexture | null = null;
  private light = new THREE.MeshBasicMaterial({ color: 0xffffff });
  private glow: THREE.Mesh;
  private faceGeo: THREE.PlaneGeometry;
  private sideGeo: THREE.BufferGeometry;

  /** across, metres */
  private rampW: number;

  constructor(glowTex: THREE.Texture, laneWidth = 2.4) {
    this.rampW = RAMP_WIDTH * laneWidth;
    const RAMP_W = this.rampW;
    this.glow = makeGroundGlow(glowTex, 0xffffff, 3.2 * (laneWidth / 2.4), 7, 1);
    const slope = Math.hypot(RAMP_LENGTH, RAMP_HEIGHT);
    this.faceGeo = new THREE.PlaneGeometry(RAMP_W, slope);
    // A side of the ramp: a right triangle, lip at z = 0, foot at z = +RAMP_LENGTH.
    this.sideGeo = new THREE.BufferGeometry();
    this.sideGeo.setAttribute('position', new THREE.Float32BufferAttribute([
      0, 0, 0, 0, 0, RAMP_LENGTH, 0, RAMP_HEIGHT, 0,
      0, 0, 0, 0, RAMP_HEIGHT, 0, 0, 0, RAMP_LENGTH,
    ], 3));
    this.sideGeo.computeVertexNormals();
  }

  /**
   * The face: a slope lit in the ramp's colour with chevrons pointing up it, each flaring as a ripple passes (the same
   * waves as the run-up's, `s` running on below 0 up the face), and a light along its foot.
   */
  private faceMaterial(): THREE.MeshBasicMaterial {
    const mat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const uniforms = this.faceUniforms;
    mat.onBeforeCompile = withBend((shader: THREE.WebGLProgramParametersWithUniforms) => {
      Object.assign(shader.uniforms, uniforms);
      shader.vertexShader = shader.vertexShader
        .replace('void main() {', 'varying vec2 vFace;\nvoid main() {')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\n  vFace = uv;');
      shader.fragmentShader = shader.fragmentShader
        .replace('void main() {', `${RUNUP_GLSL}
          uniform vec3 uFaceColor;
          uniform float uRunChase;
          varying vec2 vFace;
          void main() {`)
        .replace('#include <color_fragment>', `#include <color_fragment>
          {
            // across (-0.5 to 0.5) and up the face (0 at the foot, 1 at the lip)
            float x = vFace.x - 0.5;
            float up = vFace.y;
            float v = up * ${FACE_CHEVRONS.toFixed(1)} + 0.35 - abs(x) * 1.3;
            float k = floor(v);
            float band = fract(v);
            float fw = max(fwidth(v), 1e-3);
            float chev = smoothstep(0.0, fw, band) * (1.0 - smoothstep(0.42 - fw, 0.42 + fw, band));
            chev *= step(0.5, k + 0.5) * step(k, ${(FACE_CHEVRONS - 0.5).toFixed(1)}) * (1.0 - smoothstep(0.4, 0.44, abs(x)));
            // where this chevron stands, metres before the foot (below 0: up the face), for the ripple
            float s0 = -((k + 0.5 - 0.35) / ${FACE_CHEVRONS.toFixed(1)}) * ${RAMP_LENGTH.toFixed(3)};
            float rip = runupRipple(s0, uRunChase);
            float ripS = runupRipple(-up * ${RAMP_LENGTH.toFixed(3)}, uRunChase);
            // the slope itself: the ramp's colour, deep, brightening toward the lip and as each wave climbs it
            vec3 col = uFaceColor * (0.2 + 0.14 * up + 0.35 * ripS);
            vec3 lit = mix(uFaceColor * (1.1 + 1.2 * rip), vec3(1.0), 0.45 * rip);
            col = mix(col, lit, chev);
            // a light along the foot
            col += uFaceColor * 1.4 * (1.0 - smoothstep(0.0, 0.05, up));
            diffuseColor.rgb = col;
          }`);
    });
    return mat;
  }

  /** Follow the live palette. */
  private recolour(): void {
    this.version = liveColorVersion();
    this.faceUniforms.uFaceColor.value.copy(live.ramp.color);
    this.light.color.copy(live.ramp.color).multiplyScalar(2.4);
    this.body.emissive.copy(live.ramp.color).multiplyScalar(0.3);
  }

  /** Its materials on a stand-in shape, handed back (not kept), for compiling their shaders early (View.warmUp). */
  warmUpSamples(stub: THREE.BufferGeometry, picture: THREE.Texture): THREE.Object3D[] {
    // Its "+1" (not faded near the camera: another shader).
    const label = makeLabel(BADGE_HEIGHT);
    label.material.map = picture;
    // Also on its own shapes: the sides are positions alone, and a shape's attributes are part of which shader it needs.
    return [
      label, new THREE.Mesh(this.sideGeo, this.body), new THREE.Mesh(this.faceGeo, this.face),
      ...[this.body, this.face, this.light, this.glow.material as THREE.Material].map((m) => new THREE.Mesh(stub, m)),
    ];
  }

  private make(): RampModel {
    const group = new THREE.Group();
    const slope = Math.atan2(RAMP_HEIGHT, RAMP_LENGTH);
    // The face, tilted up toward the lip.
    const face = new THREE.Mesh(this.faceGeo, this.face);
    face.name = 'ramp face';
    face.rotation.x = -Math.PI / 2 + slope;
    face.position.set(0, RAMP_HEIGHT / 2, RAMP_LENGTH / 2);
    group.add(face);
    // The sides and the back, in dark steel.
    for (const side of [-1, 1]) {
      const s = new THREE.Mesh(this.sideGeo, this.body);
      s.position.x = (side * this.rampW) / 2;
      group.add(s);
    }
    const back = new THREE.Mesh(new THREE.PlaneGeometry(this.rampW, RAMP_HEIGHT), this.body);
    back.position.set(0, RAMP_HEIGHT / 2, -0.001);
    back.rotation.y = Math.PI;
    group.add(back);
    // Light rails up both edges of the face, and a light bar along the lip.
    const rail = new THREE.BoxGeometry(0.09, 0.09, Math.hypot(RAMP_LENGTH, RAMP_HEIGHT));
    for (const side of [-1, 1]) {
      const r = new THREE.Mesh(rail, this.light);
      r.rotation.x = slope;
      r.position.set((side * (this.rampW - 0.09)) / 2, RAMP_HEIGHT / 2 + 0.04, RAMP_LENGTH / 2);
      group.add(r);
    }
    const lip = new THREE.Mesh(new THREE.BoxGeometry(this.rampW, 0.12, 0.12), this.light);
    lip.position.set(0, RAMP_HEIGHT, 0);
    lip.name = 'ramp lip';
    group.add(lip);
    // A pool of the accent light on the road around it.
    const pool = this.glow.clone();
    pool.material = (this.glow.material as THREE.MeshBasicMaterial).clone();
    pool.position.set(0, SURFACES.glowPool.lift, RAMP_LENGTH / 2);
    pool.name = 'pool';
    group.add(pool);
    // "+1" above it, with an arrow pointing up: a clean badge in the ramp's colour (see badgeTexture).
    const label = makeLabel(BADGE_HEIGHT);
    label.position.set(0, RAMP_HEIGHT + 2.5, RAMP_LENGTH / 2);
    this.badge ??= badgeTexture();
    label.material.map = this.badge;
    label.material.needsUpdate = true;
    group.add(label);
    // The camera never passes through a ramp (at hyperspace speeds it can come over one, low): like the obstacles,
    // it dissolves in a fine stipple where it comes within the near fade of the camera.
    fadeNearCamera(group);
    this.group.add(group);
    return { group, label };
  }

  /**
   * Match the drawn ramps to the rules' ramps.
   * @param place where a ramp's lip sits: across the road (lane) and how high (the road's lift there)
   */
  update(ramps: readonly Ramp[], dist: number, place: (r: Ramp) => { x: number; y: number }, dt: number): void {
    this.time += dt;
    if (this.version !== liveColorVersion()) this.recolour();
    const c = live.ramp.color;
    const seen = new Set<number>();
    for (const r of ramps) {
      // A ring row (hyperspace) is drawn by rings.ts, not as a kicker.
      if (r.ring) continue;
      seen.add(r.id);
      let m = this.live.get(r.id);
      if (!m) {
        m = this.spare.pop() ?? this.make();
        m.group.visible = true;
        this.live.set(r.id, m);
      }
      const at = place(r);
      m.group.position.set(at.x, at.y, -(r.d - dist));
      // The pool of light breathes, and the badge bobs gently and glows in the ramp's colour (never flickering, as the
      // obstacles' holograms do).
      const pool = m.group.getObjectByName('pool') as THREE.Mesh;
      (pool.material as THREE.MeshBasicMaterial).color.copy(c).multiplyScalar(0.8 + 0.25 * Math.sin(this.time * 5 + r.id));
      m.label.material.color.copy(c).multiplyScalar(1.9);
      m.label.material.opacity = 1;
      m.label.position.y = RAMP_HEIGHT + 2.5 + 0.18 * Math.sin(this.time * 3 + r.id);
    }
    for (const [id, m] of this.live) {
      if (seen.has(id)) continue;
      m.group.visible = false;
      this.live.delete(id);
      this.spare.push(m);
    }
  }
}
