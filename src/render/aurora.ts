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

export class Aurora {
  readonly mesh: THREE.Mesh;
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
    if (!this.mesh.visible) return;
    const u = this.mat.uniforms;
    u.uTime.value += dt;
    u.uK.value = this.k * 0.55;
    const f = beat >= 0 ? beat - Math.floor(beat) : 0.5;
    u.uBeat.value = Math.exp(-f * 4);
    this.mesh.position.set(camera.position.x, 0, camera.position.z - AHEAD);
  }
}
