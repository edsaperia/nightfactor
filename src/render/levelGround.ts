/**
 * The ground of hyperspace's levels (rules 31; Ed, 2026-12-22: "It doesn't stay level how I expect, and I can see 'through the
 * floor' to see it and road ahead"): one level plane at a real height, which the middle's roads and trees stand on, running out
 * to the horizon, dark and solid. It hides whatever is under it, and from under it whatever is over it, the mountains too.
 * A road that dives or climbs through it goes by a cut in it (`Opening`); the caves (#632) are to be cut into the same surface.
 *
 * Drawn by asking, at each pixel, where the camera's ray meets the plane, and writing the depth of that place, so it reaches the
 * true horizon however far off, and stands behind or before everything else as it really lies. Its faint mottling is fixed in the
 * world, as the roads are. Drawing only.
 */
import * as THREE from 'three';
import { GRID, keepUntwisted, ROWS, roadTexture, twistFrom, TWIST_SAMPLES } from './bend';
import { live, quietly } from './colors';

/** the most cuts in it at once */
const OPENINGS = 8;
/** metres it comes in over from hyperspace's start, and goes over past its end */
const EDGE: readonly [number, number] = [220, 260];

/** A cut where a road goes through the ground: the road's row of the shaders' table, from and to where along it (metres ahead), and how far out each way */
export interface Opening { row: number; from: number; to: number; half: number }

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
uniform float uHeight, uFrom, uTo, uFade, uTwistFrom, uHead;
uniform vec2 uOver;
uniform vec3 uColour;
uniform mat4 uViewProject;
uniform vec4 uOpen[${OPENINGS}];
uniform highp sampler2D uRoads;
vec2 road(float ahead, int row) {
  float f = clamp((ahead - uTwistFrom) / ${GRID.toFixed(1)}, 1.0, ${(TWIST_SAMPLES - 2).toFixed(1)});
  float c = floor(f + 0.5), t = f - c;
  vec3 m = vec3(0.5 * (0.5 - t) * (0.5 - t), 0.75 - t * t, 0.5 * (0.5 + t) * (0.5 + t));
  int i = int(c) * 2;
  return (texelFetch(uRoads, ivec2(i - 2, row), 0) * m.x + texelFetch(uRoads, ivec2(i, row), 0) * m.y + texelFetch(uRoads, ivec2(i + 2, row), 0) * m.z).zw;
}
float hash(vec2 p) { p = mod(p, 256.0); return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
void main() {
  vec3 ray = normalize(vRay);
  float up = uHeight - cameraPosition.y;
  // (its horizon is the level line straight out from the camera, whatever its height)
  if (up * ray.y <= 0.0) discard;
  float t = min(up / ray.y, 1.0e6);
  vec3 at = cameraPosition + ray * t;
  float ahead = -at.z;
  float there = uFade * smoothstep(uFrom, uFrom + ${EDGE[0].toFixed(1)}, ahead) * (1.0 - smoothstep(uTo, uTo + ${EDGE[1].toFixed(1)}, ahead));
  if (there < 0.999) {
    float dither = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    if (there <= dither) discard;
  }
  for (int i = 0; i < ${OPENINGS}; i++) {
    vec4 o = uOpen[i];
    if (o.w <= 0.0) break;
    if (ahead > o.y && ahead < o.z && abs(at.x - road(ahead, int(o.x)).x) < o.w) discard;
  }
  // (fixed in the world: across by the way the camera heads, along by how far it has come)
  vec2 w = vec2(at.x + uHead * ahead + uOver.x, ahead + uOver.y);
  float fine = clamp(1.0 - t / 900.0, 0.0, 1.0);
  float n = noise(w / 64.0) * 0.6 + noise(w / 16.0) * 0.4 * fine;
  vec3 c = uColour * (0.45 + 1.1 * mix(0.5, n, fine));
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
  private readonly mat: THREE.ShaderMaterial;

  constructor() {
    this.mat = quietly(() => new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG, depthTest: true, depthWrite: true, transparent: true, blending: THREE.NoBlending,
      uniforms: {
        uUnproject: { value: new THREE.Matrix4() }, uCamWorld: { value: new THREE.Matrix4() }, uViewProject: { value: new THREE.Matrix4() },
        uHeight: { value: 0 }, uFrom: { value: 0 }, uTo: { value: 1e7 }, uFade: { value: 1 }, uTwistFrom: twistFrom, uHead: { value: 0 }, uOver: { value: new THREE.Vector2() },
        uColour: { value: new THREE.Color() }, uRoads: { value: roadTexture }, uOpen: { value: Array.from({ length: OPENINGS }, () => new THREE.Vector4()) },
      },
    }));
    keepUntwisted(this.mat);
    this.mesh = quietly(() => new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)), this.mat));
    this.mesh.name = 'level ground';
    this.mesh.frustumCulled = false;
    // after the mountains (-9), which it stands before; before everything that stands on it
    this.mesh.renderOrder = -8;
    this.mesh.visible = false;
  }

  /**
   * @param height where it is, metres from the bikes as the camera sees them; `from` and `to` metres ahead, hyperspace's start and end;
   * `fade` how much of hyperspace there is (a crash's fade); `head`, `across`, `dist` the camera's heading and place in the world
   */
  update(cam: THREE.PerspectiveCamera, g: { height: number; from: number; to: number; fade: number; head: number; across: number; dist: number }, openings: readonly Opening[]): void {
    const u = this.mat.uniforms;
    u.uUnproject.value.copy(cam.projectionMatrixInverse);
    u.uCamWorld.value.copy(cam.matrixWorld);
    u.uViewProject.value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    u.uHeight.value = g.height;
    u.uFrom.value = Math.max(-1e6, g.from);
    u.uTo.value = Math.min(1e7, g.to);
    u.uFade.value = g.fade;
    u.uHead.value = g.head;
    // (the mottling's own round of the world: 256 of its largest cells)
    const wrap = (x: number) => { const m = 256 * 64; return ((x % m) + m) % m; };
    u.uOver.value.set(wrap(g.across), wrap(g.dist));
    groundColour(u.uColour.value as THREE.Color);
    const list = u.uOpen.value as THREE.Vector4[];
    list.forEach((v, i) => { const o = openings[i]; if (o && o.row < ROWS) v.set(o.row, o.from, o.to, o.half); else v.set(0, 0, 0, 0); });
  }
}

const tint = new THREE.Color();
/** The ground's colour now, from the live palette. */
export function groundColour(to: THREE.Color): THREE.Color {
  return to.copy(live.night.color).multiplyScalar(GROUND.night).add(tint.copy(live.haze.color).multiplyScalar(GROUND.haze));
}

/** its colour: near black, a share of the palette's night and of its haze */
export const GROUND = { night: 1.4, haze: 0.14 };
