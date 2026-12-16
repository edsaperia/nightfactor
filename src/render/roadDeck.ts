/**
 * The road off the floor (Ed, 2026-12-16: the floor apart from the road, "so that it can do things like take off and go
 * underground"). Where the road rises off the floor (hyperspace.ts `riseAt`), its lanes need something to ride on and
 * the floor something to show how high they are: a thin glass deck under the lanes, its edges lit, coming in as the road
 * leaves the floor and melting back into it as it lands; and under it, on the floor, its glow, sharp and bright while the
 * road is low over it, wider and fainter the higher it goes, so the drop between reads at a glance. Drawing only.
 *
 * Cheap: two strips of ROWS rows along the road, one draw call each; the deck follows the road's shape, the glow the
 * floor's (bend.ts onFloor). Compiled at load (in the scene from the start, hidden).
 */
import * as THREE from 'three';
import { onFloor } from './bend';
import { quietly } from './colors';

/** rows along, from just behind the camera to AHEAD metres on (eased: finer near) */
const ROWS = 96;
const BEHIND = -120;
const AHEAD = 1600;
/** metres of rise over which the deck comes in */
const DECK_IN: [number, number] = [0.6, 6];

const DECK_VERT = /* glsl */ `
attribute float aSide;
attribute float aRise;
varying float vSide;
varying float vRise;
varying float vAhead;
void main() {
  vSide = aSide;
  vRise = aRise;
  vAhead = -position.z;
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mvPosition;
}
`;

const DECK_FRAG = /* glsl */ `
uniform vec3 uEdge, uBody;
uniform float uK, uTime;
varying float vSide;
varying float vRise;
varying float vAhead;
void main() {
  float k = smoothstep(${DECK_IN[0].toFixed(1)}, ${DECK_IN[1].toFixed(1)}, vRise) * uK * (1.0 - smoothstep(${(AHEAD * 0.7).toFixed(1)}, ${AHEAD.toFixed(1)}, vAhead));
  if (k < 0.01) discard;
  // glass: dark and see-through across, its two edges lines of light, a faint shimmer running along
  float across = abs(vSide);
  float edge = smoothstep(0.94, 1.0, across);
  float shimmer = 0.5 + 0.5 * sin(vAhead * 0.08 - uTime * 6.0);
  vec3 col = uBody * (0.35 + 0.15 * shimmer) + uEdge * edge * 0.8;
  gl_FragColor = vec4(col, k * (0.5 + 0.5 * edge));
}
`;

const GLOW_FRAG = /* glsl */ `
uniform vec3 uEdge;
uniform float uK;
varying float vSide;
varying float vRise;
varying float vAhead;
void main() {
  // the glow under the road on the floor: across, a soft band (wider the higher: the geometry); stronger the lower
  float r = smoothstep(0.3, 3.0, vRise);
  float h = 1.0 / (1.0 + vRise / 45.0);
  float band = exp(-vSide * vSide * 2.5);
  float k = r * h * band * uK * (1.0 - smoothstep(${(AHEAD * 0.6).toFixed(1)}, ${AHEAD.toFixed(1)}, vAhead));
  gl_FragColor = vec4(uEdge * k * 0.45, 1.0);
}
`;

export interface DeckScene {
  dist: number;
  /** 0 to 1: how far into hyperspace (0: none drawn) */
  here: number;
  /** metres the road stands above the floor at a distance ahead (hyperspace.ts riseAhead) */
  riseAhead(ahead: number): number;
  /** the road's edges (metres across) at D */
  edges(D: number): [number, number];
  /** the deck's edge light and its body */
  edge: THREE.Color;
  body: THREE.Color;
}

interface Strip { mesh: THREE.Mesh; pos: THREE.BufferAttribute; rise: THREE.BufferAttribute; mat: THREE.ShaderMaterial }

export class RoadDeck {
  readonly group = new THREE.Group();
  private readonly deck: Strip;
  private readonly glow: Strip;
  private readonly aheads = Array.from({ length: ROWS }, (_, i) => BEHIND + (AHEAD - BEHIND) * Math.pow(i / (ROWS - 1), 1.6));
  private time = 0;

  constructor() {
    this.group.name = 'road deck';
    const strip = (frag: string, floor: boolean, name: string, additive: boolean): Strip => quietly(() => {
      // three points across each row (left edge, middle, right edge), so the glow can fall off from its middle
      const pos = new THREE.BufferAttribute(new Float32Array(ROWS * 3 * 3), 3);
      const rise = new THREE.BufferAttribute(new Float32Array(ROWS * 3), 1);
      const side = new Float32Array(ROWS * 3);
      const idx: number[] = [];
      for (let i = 0; i < ROWS; i++) {
        side.set([-1, 0, 1], i * 3);
        if (i < ROWS - 1) for (let c = 0; c < 2; c++) {
          const a = i * 3 + c, b = a + 3;
          idx.push(a, b, a + 1, a + 1, b, b + 1);
        }
      }
      pos.setUsage(THREE.DynamicDrawUsage);
      rise.setUsage(THREE.DynamicDrawUsage);
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', pos);
      g.setAttribute('aRise', rise);
      g.setAttribute('aSide', new THREE.BufferAttribute(side, 1));
      g.setIndex(idx);
      const mat = new THREE.ShaderMaterial({
        vertexShader: DECK_VERT, fragmentShader: frag,
        uniforms: { uK: { value: 0 }, uTime: { value: 0 }, uEdge: { value: new THREE.Color(0.6, 0.8, 1) }, uBody: { value: new THREE.Color(0.1, 0.05, 0.3) } },
        transparent: true, depthWrite: false, side: THREE.DoubleSide,
        blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      });
      if (floor) onFloor(mat);
      const mesh = new THREE.Mesh(g, mat);
      mesh.frustumCulled = false;
      mesh.name = name;
      // (the deck just under the lane dots; the glow on the floor, over it)
      mesh.renderOrder = floor ? 0.7 : 1.9;
      this.group.add(mesh);
      return { mesh, pos, rise, mat };
    });
    this.deck = strip(DECK_FRAG, false, 'road deck', false);
    this.glow = strip(GLOW_FRAG, true, 'road deck glow', true);
    this.group.visible = false;
  }

  update(p: DeckScene, dt: number): void {
    this.time += dt;
    let most = 0;
    for (let i = 0; i < ROWS; i += 8) most = Math.max(most, Math.abs(p.riseAhead(this.aheads[i])));
    const on = p.here > 0 && most > DECK_IN[0];
    this.group.visible = on;
    if (!on) return;
    for (const s of [this.deck, this.glow]) {
      s.mat.uniforms.uK.value = Math.min(1, p.here * 1.5);
      s.mat.uniforms.uTime.value = this.time;
      (s.mat.uniforms.uEdge.value as THREE.Color).copy(p.edge);
      (s.mat.uniforms.uBody.value as THREE.Color).copy(p.body);
    }
    for (let i = 0; i < ROWS; i++) {
      const a = this.aheads[i];
      // (the deck above the floor and below it alike, down a dive under it; its glow on the floor only over it)
      const up = p.riseAhead(a);
      const rise = Math.max(0, up);
      const [l, r] = p.edges(p.dist + a);
      const mid = (l + r) / 2;
      const half = (r - l) / 2;
      // the deck a little wider than the lanes, a hair under the dots
      const dh = half + 0.6;
      this.deck.pos.setXYZ(i * 3, mid - dh, -0.08, -a);
      this.deck.pos.setXYZ(i * 3 + 1, mid, -0.08, -a);
      this.deck.pos.setXYZ(i * 3 + 2, mid + dh, -0.08, -a);
      // the glow on the floor: wider the higher the road
      const gh = half + 1 + rise * 0.08;
      this.glow.pos.setXYZ(i * 3, mid - gh, 0.05, -a);
      this.glow.pos.setXYZ(i * 3 + 1, mid, 0.05, -a);
      this.glow.pos.setXYZ(i * 3 + 2, mid + gh, 0.05, -a);
      for (let c = 0; c < 3; c++) {
        this.deck.rise.setX(i * 3 + c, Math.abs(up));
        this.glow.rise.setX(i * 3 + c, rise);
      }
    }
    for (const s of [this.deck, this.glow]) {
      s.pos.needsUpdate = true;
      s.rise.needsUpdate = true;
    }
  }
}
