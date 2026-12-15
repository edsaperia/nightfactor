/**
 * A rift's canyon (rules 31; Ed, 2026-12-15: "Rifts should look like a canyon area (scenery)"; "Rift: a canyon, with
 * cliffs falling on either side like the Grand Canyon"): through a rift's straight the strip runs along the top of a
 * ridge, a narrow mesa top either side of it, and from its lips cliffs fall away on both sides, ledge under ledge, into
 * a vast canyon: banded strata picked out in light, far buttes and mesas standing up out of the haze, and a deep glow
 * far below. The rifts are fissures in the ridge top the road rides (rowLanes.ts). In hyperspace's glass and light, in
 * the palette's colours. Scenery only.
 *
 * Cheap: the two cliffs one mesh (a strip along the road, its profile across: lip, ledges, the long fall), following the
 * strip's twist as the road does; the far buttes and the glow below another, untwisted, hung in front of the camera; two
 * draw calls, no texture, compiled at load (in the scene from the start, hidden).
 */
import * as THREE from 'three';
import { keepUntwisted } from './bend';
import { quietly } from './colors';
import type { EncounterKind } from '../sim/encounters';

/** segments along (the cliffs reach from just behind the camera to AHEAD), and how far ahead they are drawn */
const ALONG = 96;
const AHEAD = 1500;
/**
 * The canyon's profile across, from the ridge's edge outwards: [metres out, metres down]. The ridge's own lip and its
 * fall, ledge under ledge, to the canyon floor far below; across the floor, the canyon's far wall rising towards the
 * road, ledge over ledge, to a mesa top a little below the ridge, reaching away. From the ridge the fall beneath it is
 * mostly hidden, as from a rim; the far wall, facing the road, shows its strata whole.
 */
const PROFILE: [number, number][] = [
  [0, 0.2], [1.5, 2.5], [3, 30], [10, 36], [15, 90], [26, 100], [32, 180], [48, 192], [56, 300], [80, 316], [92, 440],
  [170, 470], [196, 440], [204, 352], [222, 342], [230, 262], [246, 254], [254, 176], [272, 168], [280, 96], [298, 90],
  [304, 40], [312, 34], [316, 18], [700, 12],
];

const CLIFF_VERT = /* glsl */ `
attribute vec2 aAt; // (share along, 0 to 1; which row of the profile)
attribute float aSide;
uniform float uFrom, uTo, uEdgeL, uEdgeR, uDist;
uniform vec2 uProfile[${PROFILE.length}];
varying float vDown;
varying float vAhead;
varying float vOut;
varying float vAlong;
float ch(float n) { return fract(sin(n) * 43758.5453); }
float cn(float x) { float i = floor(x), f = fract(x); return mix(ch(i), ch(i + 1.0), f * f * (3.0 - 2.0 * f)); }
void main() {
  float ahead = mix(uFrom, uTo, aAt.x);
  int r = int(aAt.y + 0.5);
  vec2 pr = uProfile[0];
  for (int i = 0; i < ${PROFILE.length}; i++) if (i == r) pr = uProfile[i];
  float d = uDist + ahead;
  // (the cliff's line wanders in and out along the road, more the further down: bays and spurs)
  float wander = r > 1 ? (cn(d / 90.0 + aSide * 7.0) - 0.5) * (6.0 + pr.y * 0.12) + (cn(d / 23.0 + aSide * 3.0) - 0.5) * 3.0 : 0.0;
  float x = (aSide < 0.0 ? uEdgeL - pr.x - max(0.0, wander) : uEdgeR + pr.x + max(0.0, wander));
  vDown = pr.y;
  vOut = pr.x;
  vAhead = ahead;
  vAlong = d;
  vec4 mvPosition = modelViewMatrix * vec4(x, -pr.y, -ahead, 1.0);
  gl_Position = projectionMatrix * mvPosition;
}
`;

const CLIFF_FRAG = /* glsl */ `
uniform float uK, uFrom, uTo, uSpanFrom, uSpanTo, uDist;
uniform vec3 uBand0, uBand1, uBand2, uHaze, uGlow;
varying float vDown;
varying float vAhead;
varying float vOut;
varying float vAlong;
void main() {
  // in along the canyon's own stretch, faded at its ends and far off
  float d = vAlong;
  float span = smoothstep(uSpanFrom, uSpanFrom + 160.0, d) * (1.0 - smoothstep(uSpanTo - 160.0, uSpanTo, d));
  float far = 1.0 - smoothstep(${(AHEAD * 0.6).toFixed(1)}, ${AHEAD.toFixed(1)}, vAhead);
  float k = uK * span * far;
  if (k < 0.01) discard;
  // the mesa top: dark glass, its lip a line of light
  float lip = exp(-pow((vOut - 0.6) / 1.0, 2.0));
  // the strata: bands of colour down the walls, each with a bright seam at its top
  float band = vDown / 26.0;
  float seam = pow(1.0 - fract(band), 14.0);
  float which = mod(floor(band), 3.0);
  vec3 c = which < 0.5 ? uBand0 : which < 1.5 ? uBand1 : uBand2;
  float shade = 0.3 + 0.12 * sin(floor(band) * 2.3);
  vec3 col = c * (shade + seam * 1.8) + vec3(1.0) * lip * 0.9;
  // into the haze the deeper it goes, the glow coming up from far below
  float deep = smoothstep(30.0, 470.0, vDown);
  col = mix(col, uHaze, deep * 0.6) + uGlow * smoothstep(120.0, 470.0, vDown) * 1.3;
  float top = 1.0 - smoothstep(0.0, 1.0, vOut) * (1.0 - step(0.5, vDown)) * 0.0;
  gl_FragColor = vec4(col * k, k * top);
}
`;

/** far buttes: how many, and the glow below (one quad) */
const BUTTES = 26;

const FAR_VERT = /* glsl */ `
attribute vec4 aButte; // (its face's colour band seed, its height, which is the glow)
varying vec3 vP;
varying float vSeed;
varying float vH;
varying float vGlow;
void main() {
  vP = position;
  vSeed = aButte.x;
  vH = aButte.y;
  vGlow = aButte.z;
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mvPosition;
}
`;

const FAR_FRAG = /* glsl */ `
uniform float uK;
uniform vec3 uBand0, uBand1, uBand2, uHaze, uGlow;
varying vec3 vP;
varying float vSeed;
varying float vH;
varying float vGlow;
void main() {
  if (vGlow > 0.5) {
    // the glow far below: brightest in the middle of the canyon, under the road's line
    float r = length((vP.xz + vec2(0.0, 700.0)) * vec2(1.0 / 1200.0, 1.0 / 1300.0));
    float g = exp(-r * r * 3.0);
    gl_FragColor = vec4(uGlow * g * uK * 0.9, 1.0);
    return;
  }
  float down = vH - vP.y;
  float band = down / 40.0;
  float seam = pow(1.0 - fract(band + vSeed), 10.0);
  float which = mod(floor(band + vSeed * 3.0), 3.0);
  vec3 c = which < 0.5 ? uBand0 : which < 1.5 ? uBand1 : uBand2;
  vec3 col = c * (0.25 + seam * 1.4);
  float rim = smoothstep(6.0, 0.0, down);
  col += mix(c, vec3(1.0), 0.5) * rim * 1.2;
  // far off, into the haze
  float haze = clamp(-vP.z / 2200.0, 0.0, 0.85) * 0.6 + smoothstep(0.0, 700.0, down) * 0.5;
  col = mix(col, uHaze, clamp(haze, 0.0, 0.9));
  gl_FragColor = vec4(col * uK, uK);
}
`;

export interface CanyonScene {
  dist: number;
  /** the encounters' stretches (SimState.encSpans) */
  spans: readonly { kind: EncounterKind; d0: number; d1: number }[];
  /** 0 to 1: how far into hyperspace (0: none drawn) */
  here: number;
  /** the ridge's edges (metres across: the strip's floor as narrowed there, view.ts) at D */
  edges(D: number): [number, number];
  /** the strata's three colours, the haze's and the glow's */
  colours: readonly THREE.Color[];
  haze: THREE.Color;
  glow: THREE.Color;
}

export class Canyon {
  readonly group = new THREE.Group();
  private readonly cliffMat: THREE.ShaderMaterial;
  private readonly farMat: THREE.ShaderMaterial;
  private readonly far: THREE.Mesh;
  private k = 0;

  constructor() {
    this.group.name = 'canyon';
    const geo = quietly(() => {
      const at: number[] = [], side: number[] = [], idx: number[] = [];
      const rows = PROFILE.length;
      let base = 0;
      for (const s of [-1, 1]) {
        for (let i = 0; i <= ALONG; i++) for (let r = 0; r < rows; r++) {
          // (finer near: the share along eased so the near segments are short)
          const u = i / ALONG;
          at.push(u * u, r);
          side.push(s);
        }
        for (let i = 0; i < ALONG; i++) for (let r = 0; r < rows - 1; r++) {
          const a = base + i * rows + r, b = a + rows;
          idx.push(a, b, a + 1, a + 1, b, b + 1);
        }
        base += (ALONG + 1) * rows;
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(at.length / 2 * 3), 3));
      g.setAttribute('aAt', new THREE.Float32BufferAttribute(at, 2));
      g.setAttribute('aSide', new THREE.Float32BufferAttribute(side, 1));
      g.setIndex(idx);
      return g;
    });
    const colours = () => ({
      uBand0: { value: new THREE.Color(1, 0.4, 0.2) }, uBand1: { value: new THREE.Color(1, 0.7, 0.3) },
      uBand2: { value: new THREE.Color(0.7, 0.3, 1) }, uHaze: { value: new THREE.Color(0.1, 0.05, 0.2) },
      uGlow: { value: new THREE.Color(1, 0.3, 0.1) },
    });
    this.cliffMat = quietly(() => new THREE.ShaderMaterial({
      vertexShader: CLIFF_VERT, fragmentShader: CLIFF_FRAG,
      uniforms: {
        uK: { value: 0 }, uFrom: { value: -40 }, uTo: { value: AHEAD }, uEdgeL: { value: -10 }, uEdgeR: { value: 10 }, uDist: { value: 0 },
        uSpanFrom: { value: 0 }, uSpanTo: { value: 0 },
        uProfile: { value: PROFILE.map(([x, y]) => new THREE.Vector2(x, y)) }, ...colours(),
      },
      transparent: true, depthWrite: true, side: THREE.DoubleSide,
    }));
    const cliffs = quietly(() => new THREE.Mesh(geo, this.cliffMat));
    cliffs.frustumCulled = false;
    cliffs.name = 'canyon cliffs';
    // (drawn before the strip, which lies over its mesa top)
    cliffs.renderOrder = 0.6;
    this.group.add(cliffs);

    // The far buttes (boxes, each a mesa standing up out of the canyon) and the glow below (one quad).
    const far = quietly(() => {
      const pos: number[] = [], info: number[] = [], idx: number[] = [];
      const box = (cx: number, cz: number, w: number, dpt: number, top: number, seed: number) => {
        const b = pos.length / 3;
        const y0 = -900;
        const c = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
        for (const y of [y0, top]) for (const [sx, sz] of c) {
          pos.push(cx + (sx * w) / 2 * (y === top ? 0.85 : 1.25), y, cz + (sz * dpt) / 2 * (y === top ? 0.85 : 1.25));
          info.push(seed, top, 0, 0);
        }
        for (let i = 0; i < 4; i++) {
          const j = (i + 1) % 4;
          idx.push(b + i, b + j, b + 4 + j, b + i, b + 4 + j, b + 4 + i);
        }
        idx.push(b + 4, b + 5, b + 6, b + 4, b + 6, b + 7);
      };
      for (let i = 0; i < BUTTES; i++) {
        const h = (n: number) => { const v = Math.sin(i * 91.7 + n * 13.1) * 43758.5453; return v - Math.floor(v); };
        const side = i % 2 ? 1 : -1;
        const z = -(650 + 1550 * h(2));
        // (most within a phone's view down the road: out to about a third of the distance either side)
        const w = 90 + 240 * h(3);
        // (clear of the ridge: its nearest face at least 70 m out; most within a phone's view down the road)
        const x = side * (w * 0.65 + 70 + (-z * 0.4) * h(1));
        box(x, z, w, 90 + 220 * h(4), -60 + 100 * h(5), h(7));
      }
      // the glow below
      const b = pos.length / 3;
      for (const [x, z] of [[-1700, 400], [1700, 400], [1700, -1900], [-1700, -1900]]) {
        pos.push(x, -880, z);
        info.push(0, 0, 1, 0);
      }
      idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('aButte', new THREE.Float32BufferAttribute(info, 4));
      g.setIndex(idx);
      return g;
    });
    this.farMat = quietly(() => new THREE.ShaderMaterial({
      vertexShader: FAR_VERT, fragmentShader: FAR_FRAG, uniforms: { uK: { value: 0 }, ...colours() },
      depthWrite: false, side: THREE.DoubleSide, transparent: true,
    }));
    keepUntwisted(this.farMat);
    this.far = quietly(() => new THREE.Mesh(far, this.farMat));
    this.far.frustumCulled = false;
    this.far.name = 'canyon far';
    // (after the sky, before the cliffs)
    this.far.renderOrder = 0.5;
    this.group.add(this.far);
    this.group.visible = false;
  }

  update(p: CanyonScene, dt: number, camera: THREE.Camera): void {
    const span = p.here > 0 ? p.spans.find((s) => s.kind === 'rift' && s.d1 > p.dist - 100 && s.d0 < p.dist + AHEAD) : undefined;
    this.k += ((span ? 1 : 0) - this.k) * Math.min(1, dt * 1.5);
    if (!span && this.k < 0.01) this.k = 0;
    this.group.visible = this.k > 0;
    if (!this.group.visible) return;
    const k = this.k * Math.min(1, p.here * 1.5);
    const u = this.cliffMat.uniforms;
    u.uK.value = k;
    u.uDist.value = p.dist;
    if (span) {
      u.uSpanFrom.value = span.d0;
      u.uSpanTo.value = span.d1;
      u.uFrom.value = Math.max(-60, span.d0 - p.dist);
      u.uTo.value = Math.max(u.uFrom.value + 1, Math.min(AHEAD, span.d1 - p.dist));
      const [l, r] = p.edges(Math.min(span.d1, Math.max(span.d0, p.dist + 200)));
      u.uEdgeL.value = l;
      u.uEdgeR.value = r;
    }
    // (the far canyon shows the more the further along the rift's straight: it opens out as you ride onto the ridge)
    const open = span ? Math.min(1, Math.max(0, (p.dist - span.d0 + 400) / 500)) * Math.min(1, Math.max(0, (span.d1 - p.dist + 200) / 400)) : 0;
    this.farMat.uniforms.uK.value = k * open;
    for (const m of [this.cliffMat, this.farMat]) {
      const c = m.uniforms;
      (c.uBand0.value as THREE.Color).copy(p.colours[0]);
      (c.uBand1.value as THREE.Color).copy(p.colours[1]);
      (c.uBand2.value as THREE.Color).copy(p.colours[2]);
      (c.uHaze.value as THREE.Color).copy(p.haze);
      (c.uGlow.value as THREE.Color).copy(p.glow);
    }
    this.far.position.set(camera.position.x, 0, camera.position.z);
  }
}
