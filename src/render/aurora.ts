/**
 * The aurora (rules 31; Ed, 2026-12-15: "Breathers can have some other visual setpiece (analogous to drawbridges)";
 * "Aurora breather sounds good"): over the zeta range, through a breather in the mountains, curtains of light rippling
 * across the sky, their brightness pulsing with the music's beat. Drawing only.
 *
 * Cheap: one mesh (three curtains of 48 columns, under 300 triangles), one draw call, added to what is behind it, no
 * texture; compiled at load with the rest (it is in the scene from the start, hidden).
 */
import * as THREE from 'three';
import { keepUntwisted } from './bend';
import { quietly } from './colors';

/** metres ahead of the camera the curtains hang, how wide each is, how high their foot and top */
const AHEAD = 1500;
const WIDTH = 2600;
const FOOT = 120;
const TOP = 1050;
const CURTAINS = 3;

const VERT = /* glsl */ `
attribute float aCurtain;
uniform float uTime;
varying vec2 vUv;
varying float vC;
void main() {
  vUv = uv;
  vC = aCurtain;
  vec3 p = position;
  // each curtain folds and ripples along its length, slowly, its own way
  float w = uTime * (0.18 + 0.05 * aCurtain);
  p.z += 140.0 * sin(uv.x * 6.2831 * (1.3 + 0.3 * aCurtain) + w + aCurtain * 2.1) + 60.0 * sin(uv.x * 19.0 - w * 1.7);
  p.x += 50.0 * sin(uv.x * 11.0 + w * 0.8 + aCurtain);
  vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mvPosition;
}
`;

const FRAG = /* glsl */ `
uniform float uTime, uK, uBeat;
uniform vec3 uLow, uHigh;
varying vec2 vUv;
varying float vC;
float ah(float n) { return fract(sin(n) * 43758.5453); }
float an(float x) { float i = floor(x), f = fract(x); return mix(ah(i), ah(i + 1.0), f * f * (3.0 - 2.0 * f)); }
void main() {
  // fine upright rays along each curtain, drifting, over a soft band; brightest just above the foot, fading up and at the ends
  float x = vUv.x * 90.0 + vC * 17.0;
  float rays = 0.45 + 0.55 * an(x + uTime * 0.6) * an(x * 0.37 - uTime * 0.25);
  float up = smoothstep(0.0, 0.12, vUv.y) * pow(1.0 - vUv.y, 1.8);
  float ends = smoothstep(0.0, 0.18, vUv.x) * smoothstep(1.0, 0.82, vUv.x);
  float pulse = 0.65 + 0.35 * uBeat;
  vec3 col = mix(uLow, uHigh, smoothstep(0.15, 0.85, vUv.y)) * rays * up * ends * pulse * uK * (0.8 + 0.2 * vC);
  gl_FragColor = vec4(col, 1.0);
}
`;

/** the mist far below the crest: how wide and deep a sheet, how far below the bikes' start of the climb */
const MIST = 7000;
const MIST_BELOW = 30;

const MIST_VERT = /* glsl */ `
varying vec2 vP;
void main() {
  vP = position.xy;
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mvPosition;
}
`;
const MIST_FRAG = /* glsl */ `
uniform float uK, uTime;
uniform vec3 uLow, uHigh;
varying vec2 vP;
float mh(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float mn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mh(i), mh(i + vec2(1, 0)), f.x), mix(mh(i + vec2(0, 1)), mh(i + vec2(1, 1)), f.x), f.y); }
void main() {
  // a sea of cloud far below, in drifting billows, lit from above by the aurora's green; thinning to nothing at its edges
  vec2 q = vP / 260.0 + vec2(uTime * 0.02, 0.0);
  float c = mn(q) * 0.55 + mn(q * 2.3 + 4.0) * 0.3 + mn(q * 5.1 - uTime * 0.03) * 0.15;
  float r = length(vP) / ${(MIST / 2).toFixed(1)};
  float edge = 1.0 - smoothstep(0.35, 1.0, r);
  vec3 col = mix(uLow, uHigh, 0.25) * smoothstep(0.35, 0.85, c) * edge * uK * 0.5;
  gl_FragColor = vec4(col, 1.0);
}
`;

export class Aurora {
  readonly mesh: THREE.Mesh;
  /** the sea of mist far below a climb's crest (add it to the scene with the curtains) */
  readonly mist: THREE.Mesh;
  private readonly mistMat: THREE.ShaderMaterial;
  private readonly mat: THREE.ShaderMaterial;
  private k = 0;

  constructor() {
    const parts: THREE.BufferGeometry[] = [];
    const geo = quietly(() => {
      for (let c = 0; c < CURTAINS; c++) {
        const g = new THREE.PlaneGeometry(WIDTH, TOP - FOOT, 48, 1);
        g.translate((c - 1) * WIDTH * 0.35, (TOP + FOOT) / 2 + c * 40, -c * 220);
        g.setAttribute('aCurtain', new THREE.Float32BufferAttribute(new Array(g.getAttribute('position').count).fill(c), 1));
        parts.push(g);
      }
      // (three curtains in one geometry: one draw call)
      const all = new THREE.BufferGeometry();
      const pos: number[] = [], uv: number[] = [], cur: number[] = [], idx: number[] = [];
      let base = 0;
      for (const g of parts) {
        pos.push(...(g.getAttribute('position').array as Float32Array));
        uv.push(...(g.getAttribute('uv').array as Float32Array));
        cur.push(...(g.getAttribute('aCurtain').array as Float32Array));
        for (const i of g.getIndex()!.array as Uint16Array) idx.push(i + base);
        base += g.getAttribute('position').count;
        g.dispose();
      }
      all.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      all.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      all.setAttribute('aCurtain', new THREE.Float32BufferAttribute(cur, 1));
      all.setIndex(idx);
      return all;
    });
    this.mat = quietly(() => new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG,
      uniforms: {
        uTime: { value: 0 }, uK: { value: 0 }, uBeat: { value: 0 },
        uLow: { value: new THREE.Color(0.1, 1.0, 0.55) }, uHigh: { value: new THREE.Color(0.75, 0.25, 1.0) },
      },
      transparent: true, depthWrite: false, depthTest: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    }));
    keepUntwisted(this.mat);
    this.mesh = quietly(() => new THREE.Mesh(geo, this.mat));
    this.mesh.frustumCulled = false;
    // (after the sky and the zeta range, before the strip, which covers it)
    this.mesh.renderOrder = 0.45;
    this.mesh.name = 'aurora';
    this.mesh.visible = false;
    this.mistMat = quietly(() => new THREE.ShaderMaterial({
      vertexShader: MIST_VERT, fragmentShader: MIST_FRAG,
      uniforms: { uK: { value: 0 }, uTime: { value: 0 }, uLow: this.mat.uniforms.uLow, uHigh: this.mat.uniforms.uHigh },
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    }));
    keepUntwisted(this.mistMat);
    this.mist = quietly(() => new THREE.Mesh(new THREE.PlaneGeometry(MIST, MIST, 1, 1).rotateX(-Math.PI / 2), this.mistMat));
    this.mist.frustumCulled = false;
    this.mist.renderOrder = 0.46;
    this.mist.name = 'aurora mist';
    this.mist.visible = false;
  }

  /**
   * Each frame: `want` how much it shows (0 to 1: a breather's aurora coming, eased by distance), `beat` the music's beat
   * position (beats; below 0 none), hung AHEAD metres in front of the camera wherever it is.
   */
  update(dt: number, want: number, beat: number, camera: THREE.Camera, climb = 0): void {
    // (best seen from the top of the breather's climb: Ed, 2026-12-15, "go up to see the aurora"; it brightens as the
    // bikes climb, and hangs lower, over the range, the higher they are)
    climb = Math.max(0, climb);
    const top = Math.min(1, Math.max(0, climb / 120));
    want *= 0.35 + 0.65 * top;
    this.k += (want - this.k) * Math.min(1, dt * 1.5);
    if (this.k < 0.003 && want <= 0) this.k = 0;
    this.mesh.visible = this.k > 0;
    if (!this.mesh.visible) {
      this.mist.visible = false;
      return;
    }
    const u = this.mat.uniforms;
    u.uTime.value += dt;
    u.uK.value = this.k * 0.55;
    const f = beat >= 0 ? beat - Math.floor(beat) : 0.5;
    u.uBeat.value = Math.exp(-f * 4);
    this.mesh.position.set(camera.position.x, 0, camera.position.z - AHEAD);
    // (the mist lies where the strip set out from, far below once you are up: it shows how high you have come)
    this.mist.visible = this.mesh.visible && climb > 110;
    this.mistMat.uniforms.uK.value = this.k * THREE.MathUtils.smoothstep(climb, 110, 170);
    this.mistMat.uniforms.uTime.value = u.uTime.value;
    this.mist.position.set(camera.position.x, -climb - MIST_BELOW, camera.position.z - MIST * 0.3);
  }
}
