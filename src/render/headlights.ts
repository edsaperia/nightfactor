/**
 * The bikes' headlights (Ed, 2026-12-07: "at the moment, there's just one which moves with the main lane;
 * instead they should be attached to the bikes"; and "we only need headlights from the bikes at the front of
 * the formation").
 *
 * The front bike of each lane lights the road ahead of itself, moving with that bike: its wander, drift,
 * peel, lean, jumps, tricks and the drawbridge hump. There are at most `HEADLIGHT_CAP` lanes (13 primes
 * multiply past the ceiling: 2 x 3 x ... x 41 = 3.0e14 is the most), so every lane can have one.
 *
 * They are not three.js lights: a light per lane would add its cost to every lit pixel of the city and
 * recompile every shader each time the number of lanes changed. Instead every lit material (whatever has
 * three.js's lighting: the road, the obstacles, walls, ramps, barriers, the bikes) adds them itself, from
 * one shared set of uniforms, in a short loop: a beam wider than it is tall (a low beam), pitched a little
 * down, falling off with distance, plus a glint on shiny surfaces and a sharper glare on the wet road
 * (`hlWet`, which the road adds by its wetness). A pixel far from every bike skips the loop.
 * Brightness is eased where beams overlap, so many lanes side by side never white out.
 *
 * Drawing only; nothing here touches the rules.
 */
import * as THREE from 'three';
import { uploadOnce } from './uploadOnce';
import { withBend } from './bend';
import { switches } from '../urlParams';

/** at most this many headlights: one for each lane, and there are never more than 13 lanes */
export const HEADLIGHT_CAP = 13;

/** The beam's shape and strength (tunable from the console as `battlebike.headlightLook`). */
export const headlightLook = {
  /** how bright one headlight is */
  intensity: 180,
  /** half the beam's width and height, as tangents of the angle (about 17 and 9 degrees) */
  wide: 0.3,
  tall: 0.16,
  /** how far down from level the beam points (radians) */
  pitch: 0.12,
  /** it fades out between these distances, metres */
  near: 34,
  far: 52,
  /** how fast the light falls off with distance (larger: faster) */
  falloff: 0.04,
  /** where overlapping beams start to add up less than fully (light on the road, before the surface takes it) */
  soft: 12,
  /** the soft beams drawn in the air (0: none) */
  cones: 1,
};

const v4s = () => Array.from({ length: HEADLIGHT_CAP }, () => new THREE.Vector4());

/** The shared uniforms every lit material reads. */
export const headlights = {
  /** xyz: where the light is (world), w: how bright */
  uHeadPos: { value: v4s() },
  /** xyz: where it points (unit) */
  uHeadDir: { value: v4s() },
  /** xyz: the beam's right (unit), across the bike, rolling with it */
  uHeadRight: { value: v4s() },
  uHeadCol: { value: Array.from({ length: HEADLIGHT_CAP }, () => new THREE.Vector3()) },
  uHeadCount: { value: 0 },
  /** x, y: the middle of the lights (world x and z), z: the reach squared beyond which nothing is lit; w: unused */
  uHeadBound: { value: new THREE.Vector4(0, 0, 0, 0) },
  /** x: wide, y: tall, z: near, w: far */
  uHeadShape: { value: new THREE.Vector4() },
  uHeadFalloff: { value: 0.05 },
  uHeadSoft: { value: 8 },
};

// (the four tables uploaded once per program per render, not once per material, and not while no light is on:
// uploadOnce.ts, question 665)
for (const u of [headlights.uHeadPos, headlights.uHeadDir, headlights.uHeadRight, headlights.uHeadCol]) uploadOnce(u, () => headlights.uHeadCount.value === 0);

const VERT_DECL = 'varying vec3 vHeadW;\n';
const VERT_SET = `
  {
    vec4 hlW = vec4(transformed, 1.0);
    #ifdef USE_BATCHING
      hlW = batchingMatrix * hlW;
    #endif
    #ifdef USE_INSTANCING
      hlW = instanceMatrix * hlW;
    #endif
    vHeadW = (modelMatrix * hlW).xyz;
  }
`;

/** what a lit shader declares of the headlights when there are none (?nohl) */
const HL_NONE = 'vec3 hlWet = vec3(0.0);';

const FRAG_DECL = `
#define HL_CAP ${HEADLIGHT_CAP}
uniform vec4 uHeadPos[HL_CAP];
uniform vec4 uHeadDir[HL_CAP];
uniform vec4 uHeadRight[HL_CAP];
uniform vec3 uHeadCol[HL_CAP];
uniform int uHeadCount;
uniform vec4 uHeadBound;
uniform vec4 uHeadShape;
uniform float uHeadFalloff;
uniform float uHeadSoft;
varying vec3 vHeadW;
/** the glare of the headlights on the wet road (the road adds it by its wetness) */
vec3 hlWet = vec3(0.0);
void headlightsAt(vec3 P, vec3 N, vec3 V, float shine, out vec3 diffuse, out vec3 spec) {
  diffuse = vec3(0.0);
  spec = vec3(0.0);
  vec2 hlOff = P.xz - uHeadBound.xy;
  if (uHeadCount == 0 || dot(hlOff, hlOff) > uHeadBound.z) return;
  for (int i = 0; i < HL_CAP; i++) {
    if (i >= uHeadCount) break;
    vec3 L = uHeadPos[i].xyz - P;
    float d2 = max(dot(L, L), 0.01);
    float d = sqrt(d2);
    vec3 l = L / d;
    vec3 f = uHeadDir[i].xyz;
    float a = -dot(l, f);
    if (a < 0.2 || d > uHeadShape.w) continue;
    vec3 r = uHeadRight[i].xyz;
    vec3 u = cross(r, f);
    float h = dot(l, r) / (a * uHeadShape.x);
    float v = dot(l, u) / (a * uHeadShape.y);
    float cone = 1.0 - smoothstep(0.3, 1.0, h * h + v * v);
    float k = uHeadPos[i].w * cone * (1.0 - smoothstep(uHeadShape.z, uHeadShape.w, d)) / (1.0 + uHeadFalloff * d2);
    float ndl = max(dot(N, l), 0.0);
    vec3 c = uHeadCol[i] * (k * ndl);
    diffuse += c;
    float nh = max(dot(N, normalize(l + V)), 0.0);
    spec += c * pow(nh, shine);
    hlWet += c * pow(nh, 160.0);
  }
  // Where beams overlap, they add up gently: no white-out with every lane lit.
  float peak = max(diffuse.r, max(diffuse.g, diffuse.b));
  float ease = uHeadSoft / (uHeadSoft + peak);
  diffuse *= ease;
  spec *= ease;
  hlWet *= ease;
}
`;

const FRAG_APPLY = `
  {
    vec3 hlN = inverseTransformDirection(normal, viewMatrix);
    vec3 hlV = normalize(cameraPosition - vHeadW);
    vec3 hlD, hlS;
    #ifdef STANDARD
      float hlShine = clamp(2.0 / max(1e-3, pow(material.roughness, 4.0)) - 2.0, 2.0, 400.0);
      headlightsAt(vHeadW, hlN, hlV, hlShine, hlD, hlS);
      reflectedLight.directDiffuse += hlD * material.diffuseContribution * RECIPROCAL_PI;
      reflectedLight.directSpecular += hlS * material.specularColor * (hlShine + 8.0) * 0.04;
    #else
      headlightsAt(vHeadW, hlN, hlV, 16.0, hlD, hlS);
      reflectedLight.directDiffuse += hlD * material.diffuseColor * RECIPROCAL_PI;
    #endif
  }
`;

/**
 * `?nohl`: no headlights in any shader (a switch for finding what a phone cannot take, 2026-12-07: the
 * live game crashed on Ed's iPhone after loading; this takes the headlights' loop out of every lit shader).
 */
const HEADLIGHTS_OFF = typeof location !== 'undefined' && switches(location.search).has('nohl');

type Shader = { uniforms: Record<string, unknown>; vertexShader: string; fragmentShader?: string };

/**
 * Add the headlights to a lit material's shaders (called for every material from `applyBend`).
 * Materials without three.js's lighting are left as they are.
 */
export function applyHeadlights(shader: Shader, off = HEADLIGHTS_OFF): void {
  const frag = shader.fragmentShader;
  if (!frag || !frag.includes('#include <lights_fragment_end>') || frag.includes('headlightsAt') || frag.includes('vec3 hlWet')) return;
  if (off) {
    // No headlights, but their glare on the wet road (hlWet, which the road's shader adds) is still declared, as none:
    // without it the road failed to compile under ?nohl and was not drawn at all.
    shader.fragmentShader = frag.replace('#include <common>', `#include <common>\n${HL_NONE}`);
    return;
  }
  if (!shader.vertexShader.includes('#include <project_vertex>')) return;
  shader.vertexShader = VERT_DECL + shader.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>${VERT_SET}`);
  shader.fragmentShader = frag
    .replace('#include <common>', `#include <common>${FRAG_DECL}`)
    .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>${FRAG_APPLY}`);
  Object.assign(shader.uniforms, headlights);
}

/**
 * Draw something without the bikes' headlights (the pause screen's posed riders have their own lighting,
 * and stand where the game's headlights would otherwise reach them). The game's lights are put back after.
 */
export function withoutHeadlights(draw: () => void): void {
  const n = headlights.uHeadCount.value;
  headlights.uHeadCount.value = 0;
  try {
    draw();
  } finally {
    headlights.uHeadCount.value = n;
  }
}

/** The warm white of an ordinary headlight. */
export const HEADLIGHT_WHITE = new THREE.Color(1.0, 0.94, 0.85);

/**
 * Collects the headlights for one frame, front bike of each lane, and writes them to the uniforms; and
 * draws a soft beam in the air ahead of each (one instanced mesh, one draw call). Nothing is allocated per frame.
 */
export class Headlights {
  readonly cones: THREE.InstancedMesh;
  private count = 0;
  private minX = 0;
  private maxX = 0;
  private minZ = 0;
  private maxZ = 0;
  private q = new THREE.Quaternion();
  private qb = new THREE.Quaternion();
  private e = new THREE.Euler();
  private p = new THREE.Vector3();
  private dir = new THREE.Vector3();
  private right = new THREE.Vector3();
  private m = new THREE.Matrix4();
  private s = new THREE.Vector3(1, 1, 1);
  private col = new THREE.Color();

  constructor() {
    this.cones = new THREE.InstancedMesh(coneGeometry(), coneMaterial(), HEADLIGHT_CAP);
    this.cones.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.cones.setColorAt(0, new THREE.Color());
    this.cones.count = 0;
    this.cones.frustumCulled = false;
    this.cones.renderOrder = 2;
    this.cones.name = 'headlights';
  }

  /** Start a frame's lights. */
  begin(): void {
    this.count = 0;
    this.minX = this.minZ = Infinity;
    this.maxX = this.maxZ = -Infinity;
  }

  /**
   * Add one headlight: the bike's root (its place, turn and roll), the bike within it (place, roll and
   * scale), the lamp in the bike's own space, its colour and how bright (0..1).
   */
  add(root: THREE.Object3D, bike: THREE.Object3D, lamp: THREE.Vector3, color: THREE.Color, strength: number, cone: number): void {
    if (this.count >= HEADLIGHT_CAP || strength <= 0) return;
    const i = this.count++;
    // The bike's turn in the world: the root's, then its own roll within it.
    this.q.setFromEuler(this.e.copy(root.rotation));
    this.qb.setFromEuler(bike.rotation);
    const p = this.p.copy(lamp).multiply(bike.scale).applyQuaternion(this.qb).add(bike.position).applyQuaternion(this.q).add(root.position);
    this.q.multiply(this.qb);
    // The beam stays level (Ed, 2026-12-08): it turns and pitches with the bike but never rolls with its lean.
    const f = this.dir.set(0, 0, -1).applyQuaternion(this.q);
    this.q.setFromEuler(this.e.set(Math.asin(Math.max(-1, Math.min(1, f.y))), Math.atan2(-f.x, -f.z), 0, 'YXZ'));
    const dir = this.dir.set(0, -Math.sin(headlightLook.pitch), -Math.cos(headlightLook.pitch)).applyQuaternion(this.q);
    const right = this.right.set(1, 0, 0).applyQuaternion(this.q);
    const u = headlights;
    u.uHeadPos.value[i].set(p.x, p.y, p.z, headlightLook.intensity * strength);
    u.uHeadDir.value[i].set(dir.x, dir.y, dir.z, 0);
    u.uHeadRight.value[i].set(right.x, right.y, right.z, 0);
    u.uHeadCol.value[i].set(color.r, color.g, color.b);
    this.minX = Math.min(this.minX, p.x);
    this.maxX = Math.max(this.maxX, p.x);
    this.minZ = Math.min(this.minZ, p.z);
    this.maxZ = Math.max(this.maxZ, p.z);
    // The beam in the air, from the lamp, turned with the bike.
    const c = this.cones;
    const k = Math.max(0, cone * headlightLook.cones);
    // It sinks with the pitch only as far as the lamp is high: its far end stays BEAM_CLEAR above the road under the bike
    // (Ed, 2026-12-10: a sharp front edge where it went into the road and the road hid the rest).
    this.s.set(1, beamSink(p.y - root.position.y), 1);
    c.setMatrixAt(i, this.m.compose(p, this.q, this.s));
    c.setColorAt(i, this.col.copy(color).multiplyScalar(k));
  }

  /** Finish the frame: write the count and the reach, and show the beams. */
  end(): void {
    const u = headlights;
    const n = this.count;
    u.uHeadCount.value = n;
    u.uHeadShape.value.set(headlightLook.wide, headlightLook.tall, headlightLook.near, headlightLook.far);
    u.uHeadFalloff.value = headlightLook.falloff;
    u.uHeadSoft.value = headlightLook.soft;
    if (n > 0) {
      // Everything within reach of a light lies within this circle (the beams point ahead, -z).
      const cx = (this.minX + this.maxX) / 2;
      const cz = (this.minZ + this.maxZ) / 2 - headlightLook.far / 2;
      const rx = (this.maxX - this.minX) / 2 + headlightLook.far * 0.9;
      const rz = (this.maxZ - this.minZ) / 2 + headlightLook.far * 0.6;
      u.uHeadBound.value.set(cx, cz, rx * rx + rz * rz, 0);
    }
    this.cones.count = n;
    this.cones.visible = n > 0 && headlightLook.cones > 0;
    if (n > 0) {
      this.cones.instanceMatrix.needsUpdate = true;
      if (this.cones.instanceColor) this.cones.instanceColor.needsUpdate = true;
    }
  }

  /** No headlights at all (the uniforms read none). */
  clear(): void {
    this.begin();
    this.end();
  }
}

/** how long the beam in the air is, metres */
const BEAM_LENGTH = 13;
/** the least height its far end keeps above the road under the bike, metres */
export const BEAM_CLEAR = 0.3;

/**
 * How much of its pitch the beam in the air sinks by (its height scale, 0..1), for a lamp `lampHigh` metres above the
 * road under the bike: all of it if the far end then stays BEAM_CLEAR above the road, less if not, none if the lamp is
 * that low already.
 */
export function beamSink(lampHigh: number): number {
  const drop = BEAM_LENGTH * Math.sin(headlightLook.pitch) * 0.5;
  return Math.max(0, Math.min(1, (lampHigh - BEAM_CLEAR) / drop));
}

/**
 * The soft beam in the air: a flat wedge from the lamp, spreading as the beam does and sinking with its
 * pitch, brightest near the lamp and gone by its end. In the bike's own space (forward -z). (An upright
 * fin along it as well read as a hard streak from the chase camera.)
 */
function coneGeometry(): THREE.BufferGeometry {
  const len = BEAM_LENGTH;
  const seg = 12;
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  for (let j = 0; j <= seg; j++) {
    const t = j / seg;
    const half = 0.08 + t * len * headlightLook.wide * 0.8;
    const y = -t * len * Math.sin(headlightLook.pitch) * 0.5;
    for (const s of [-1, 1]) {
      pos.push(s * half, y, -t * len);
      uv.push(s < 0 ? 0 : 1, t);
    }
  }
  for (let j = 0; j < seg; j++) {
    const a = j * 2;
    idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

/** Additive, soft across the beam and fading along it (in the shader: no texture). */
function coneMaterial(): THREE.MeshBasicMaterial {
  const m = new THREE.MeshBasicMaterial({
    color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: true,
  });
  m.onBeforeCompile = withBend((shader: THREE.WebGLProgramParametersWithUniforms) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vBeam;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvBeam = uv;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vBeam;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        {
          float across = 1.0 - abs(vBeam.x * 2.0 - 1.0);
          float along = smoothstep(0.0, 0.06, vBeam.y) * pow(1.0 - vBeam.y, 2.2);
          diffuseColor.rgb *= 0.22 * across * across * along;
        }`);
  });
  m.customProgramCacheKey = () => 'headlightCone';
  return m;
}
