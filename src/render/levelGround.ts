/**
 * The ground of hyperspace's levels (rules 31; Ed, 2026-12-22: "It doesn't stay level how I expect, and I can see 'through the
 * floor' to see it and road ahead"): one level plane at a real height, which the middle's roads and trees stand on, running out
 * to the horizon, dark and solid. It hides whatever is under it, and from under it whatever is over it, the mountains too.
 * Near the camera the rock itself (caves.ts), with the caves and hollows cut into it, takes its place, in the same colours:
 * this is the rest of it, from where the rock is dark to the horizon.
 *
 * Drawn by asking, at each pixel, where the camera's ray meets the plane, and writing the depth of that place, so it reaches the
 * true horizon however far off, and stands behind or before everything else as it really lies. Its faint mottling is fixed in the
 * world, as the roads are. Drawing only.
 */
import * as THREE from 'three';
import { keepUntwisted } from './bend';
import { live, quietly } from './colors';
import { levelLight } from './levelLight';

/** metres it comes in over from hyperspace's start, and goes over past its end */
const EDGE: readonly [number, number] = [220, 260];

/** How much of it there is `ahead` metres on, dithered at hyperspace's start and end and through a crash's fade; and its colours, `at` across, fixed in the world (the rock's ground has the same: caves.ts) */
export const GROUND_GLSL = /* glsl */ `
uniform float uFrom, uTo, uFade, uHead;
uniform vec2 uOver;
uniform vec3 uColour, uAir, uNight, uNightDir, uNightK;
uniform float uAirK, uNightUp;
float ghash(vec2 p) { p = mod(p, 256.0); return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float gnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(ghash(i), ghash(i + vec2(1.0, 0.0)), f.x), mix(ghash(i + vec2(0.0, 1.0)), ghash(i + vec2(1.0, 1.0)), f.x), f.y);
}
bool gone(float ahead) {
  float there = uFade * smoothstep(uFrom, uFrom + ${EDGE[0].toFixed(1)}, ahead) * (1.0 - smoothstep(uTo, uTo + ${EDGE[1].toFixed(1)}, ahead));
  return there < 0.999 && there <= fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
}
vec3 landColour(float across, float ahead, float far) {
  // (fixed in the world: across by the way the camera heads, along by how far it has come)
  vec2 w = vec2(across + uHead * ahead + uOver.x, ahead + uOver.y);
  float fine = clamp(1.0 - far / 900.0, 0.0, 1.0);
  float grain = mix(0.5, gnoise(w / 64.0) * 0.6 + gnoise(w / 16.0) * 0.4 * fine, fine);
  vec3 c = uColour * (0.45 + 1.1 * grain);
  // the night's light (levelLight.ts): over all the land, and a sheen on it towards what stands in the sky
  if (uNightUp > 0.0) {
    float at = max(0.0, dot(normalize(vec2(across, -ahead) - cameraPosition.xz), normalize(uNightDir.xz)));
    float sheen = (pow(at, 60.0) * 0.6 + pow(at, 9.0) * 0.4) * (0.6 + 0.8 * grain) * smoothstep(40.0, 420.0, far);
    c += uNight * (uNightK.x * (0.5 + grain) + uNightK.y * sheen);
  }
  // and the air between: far off, the palette's haze
  if (uAirK > 0.0) c = mix(c, uAir, uAirK * (1.0 - exp(-max(0.0, far - 90.0) / 620.0)));
  return c;
}
`;

const VERT = /* glsl */ `
varying vec3 vRay;
uniform mat4 uUnproject;
uniform mat4 uCamWorld;
void main() {
  vec4 p = uUnproject * vec4(position.xy, 1.0, 1.0);
  vRay = (uCamWorld * vec4(p.xyz / p.w, 0.0)).xyz;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;
const FRAG = /* glsl */ `
varying vec3 vRay;
uniform float uHeight, uNear;
uniform mat4 uViewProject;
${GROUND_GLSL}
void main() {
  vec3 ray = normalize(vRay);
  float up = uHeight - cameraPosition.y;
  // (its horizon is the level line straight out from the camera, whatever its height)
  if (up * ray.y <= 0.0) discard;
  float t = min(up / ray.y, 1.0e6);
  vec3 at = cameraPosition + ray * t;
  if (length(at.xz - cameraPosition.xz) < uNear || gone(-at.z)) discard;
  vec3 c = landColour(at.x, -at.z, t);
  // from under it, only dark rock
  if (up > 0.0) c *= 0.35;
  gl_FragColor = vec4(c, 1.0);
  #include <colorspace_fragment>
  vec4 p = uViewProject * vec4(at, 1.0);
  gl_FragDepth = clamp(p.z / p.w * 0.5 + 0.5, 0.0, 0.9999999);
}
`;

export class LevelGround {
  readonly mesh: THREE.Mesh;
  readonly mat: THREE.ShaderMaterial;

  constructor() {
    this.mat = quietly(() => new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG, depthTest: true, depthWrite: true, transparent: true, blending: THREE.NoBlending,
      uniforms: {
        uUnproject: { value: new THREE.Matrix4() }, uCamWorld: { value: new THREE.Matrix4() }, uViewProject: { value: new THREE.Matrix4() },
        uHeight: { value: 0 }, uNear: { value: 0 }, uFrom: { value: 0 }, uTo: { value: 1e7 }, uFade: { value: 1 }, uHead: { value: 0 }, uOver: { value: new THREE.Vector2() },
        uColour: { value: new THREE.Color() }, ...levelLight,
      },
    }));
    keepUntwisted(this.mat);
    this.mesh = quietly(() => new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)), this.mat));
    this.mesh.name = 'level ground';
    // (by the camera it is drawn from: in a headset, each eye's)
    this.mesh.onBeforeRender = (_r, _s, cam) => this.from(cam as THREE.PerspectiveCamera);
    this.mesh.frustumCulled = false;
    // after the mountains (-9), which it stands before; before everything that stands on it
    this.mesh.renderOrder = -8;
    this.mesh.visible = false;
  }

  private from(cam: THREE.PerspectiveCamera): void {
    const u = this.mat.uniforms;
    u.uUnproject.value.copy(cam.projectionMatrixInverse);
    u.uCamWorld.value.copy(cam.matrixWorld);
    u.uViewProject.value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
  }

  /**
   * @param height where it is, metres from the bikes as the camera sees them; `from` and `to` metres ahead, hyperspace's start and end;
   * `near` how far out the rock is drawn instead, metres;
   * `fade` how much of hyperspace there is (a crash's fade); `head`, `across`, `dist` the camera's heading and place in the world
   */
  update(cam: THREE.PerspectiveCamera, g: { height: number; from: number; to: number; fade: number; head: number; across: number; dist: number; near: number }): void {
    const u = this.mat.uniforms;
    this.from(cam);
    u.uHeight.value = g.height;
    u.uNear.value = g.near;
    u.uFrom.value = Math.max(-1e6, g.from);
    u.uTo.value = Math.min(1e7, g.to);
    u.uFade.value = g.fade;
    u.uHead.value = g.head;
    // (the mottling's own round of the world: 256 of its largest cells)
    const wrap = (x: number) => { const m = 256 * 64; return ((x % m) + m) % m; };
    u.uOver.value.set(wrap(g.across), wrap(g.dist));
    groundColour(u.uColour.value as THREE.Color);
  }
}

const tint = new THREE.Color();
/** The ground's colour now, from the live palette. */
export function groundColour(to: THREE.Color): THREE.Color {
  return to.copy(live.night.color).multiplyScalar(GROUND.night).add(tint.copy(live.haze.color).multiplyScalar(GROUND.haze));
}

/** its colour: near black, a share of the palette's night and of its haze */
export const GROUND = { night: 1.4, haze: 0.14 };
