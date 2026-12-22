/**
 * The roads of hyperspace's levels (rules 31): with the floor off, each road is a deck of dark glass with lit edges, yours
 * and the side roads alike, over which the lane dots lie (rowLanes.ts), so it shows where a road goes and how high it is; which roads, and where, is levelRoads.ts's.
 * (From the `floor-road` branch's glass deck.) Its colours are the level's, by its height (levelLook.ts). Drawing only.
 *
 * One draw call: every road a strip of the one mesh, ROWS rows along; compiled at load (in the scene from the start).
 */
import * as THREE from 'three';
import { quietly } from './colors';
import { levelAt, roadEdgeColour } from './levelLook';
import type { Strand } from './levelRoads';

/** the most roads drawn at once (levelRoads.ts): yours from split to merge to split, a half not taken or two, both halves ahead, two merging in, and as many again going out where the rules change the road */
const ROADS = 20;
/** rows along each road: every other one of the strip's own (hyperspaceParts.ts ALONG) */
const STEP = 2;
/** points across each road: in a half-pipe the glass follows the round of it (with two it lay flat across, and a hole showed where two roads run into one) */
const ACROSS = 7;
/** metres the deck lies under the lane dots */
const UNDER = 0.1;

const VERT = /* glsl */ `
#define TWIST_SURFACE
attribute float aSide;
attribute float aHalf;
attribute vec4 aBody;
attribute vec4 aEdge;
varying float vSide, vHalf, vAhead;
varying vec4 vBody, vEdge;
void main() {
  vSide = aSide;
  vHalf = aHalf;
  vBody = aBody;
  vEdge = aEdge;
  vAhead = -position.z;
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mvPosition;
}
`;
export const DECK_FRAG = /* glsl */ `
varying float vSide, vHalf, vAhead;
varying vec4 vBody, vEdge;
uniform float uDist;
void main() {
  if (vEdge.a < 0.004) discard;
  // metres in from the nearer edge
  // (never below 0: a sample just outside a triangle gave the glow a value past any number, and one such pixel blacked
  // out the whole frame through the bloom)
  float e = max(0.0, (1.0 - abs(vSide)) * vHalf);
  float px = max(fwidth(e), 1e-4);
  // a line 0.18 m wide, never under a pixel and a half, and a soft glow in from it
  float line = 1.0 - smoothstep(0.0, 1.0, (e - max(0.18, 1.5 * px)) / px);
  float glow = exp(-e * 0.9) * 0.22;
  // a faint rib across every 24 m, so the deck is seen to move; gone before it could shimmer
  float a = vAhead + uDist;
  float fa = max(fwidth(a), 1e-4);
  float rib = (1.0 - smoothstep(0.25, 0.25 + fa, abs(fract(a / 24.0) - 0.5) * 24.0)) * (1.0 - smoothstep(0.8, 3.0, fa));
  vec3 col = vBody.rgb * (1.0 + 1.6 * rib) + vEdge.rgb * (line * 1.1 + glow);
  float far = 1.0 - smoothstep(500.0, 960.0, vAhead);
  float cover = max(vBody.a, max(line, glow)) * vEdge.a * far;
  gl_FragColor = vec4(min(col, vec3(4.0)), clamp(cover, 0.0, 1.0));
  if (any(isnan(gl_FragColor)) || any(isinf(gl_FragColor))) gl_FragColor = vec4(0.0);
}
`;

export class LevelDeck {
  readonly mesh: THREE.Mesh;
  private readonly mat: THREE.ShaderMaterial;
  private readonly rows: number;
  private readonly at: Record<'position' | 'aHalf' | 'aBody' | 'aEdge', THREE.BufferAttribute>;

  constructor(private readonly aheads: Float32Array) {
    const rows = (this.rows = Math.ceil(aheads.length / STEP));
    const n = ROADS * rows * ACROSS;
    const attr = (size: number) => {
      const a = new THREE.BufferAttribute(new Float32Array(n * size), size);
      a.setUsage(THREE.DynamicDrawUsage);
      return a;
    };
    this.at = { position: attr(3), aHalf: attr(1), aBody: attr(4), aEdge: attr(4) };
    const side = new Float32Array(n);
    const idx: number[] = [];
    for (let r = 0; r < ROADS; r++) for (let i = 0; i < rows; i++) {
      const v = (r * rows + i) * ACROSS;
      for (let k = 0; k < ACROSS; k++) {
        side[v + k] = (2 * k) / (ACROSS - 1) - 1;
        const a = v + k, b = a + ACROSS;
        if (i < rows - 1 && k < ACROSS - 1) idx.push(a, a + 1, b, a + 1, b + 1, b);
      }
    }
    this.mat = quietly(() => new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: DECK_FRAG, uniforms: { uDist: { value: 0 } }, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    }));
    this.mesh = quietly(() => {
      const g = new THREE.BufferGeometry();
      for (const [k, a] of Object.entries(this.at)) g.setAttribute(k, a);
      g.setAttribute('aSide', new THREE.BufferAttribute(side, 1));
      g.setIndex(idx);
      return new THREE.Mesh(g, this.mat);
    });
    this.mesh.name = 'level roads';
    this.mesh.frustumCulled = false;
    // after the crystal trees (2) would hide them behind it; under the lane dots, the chevrons and the arches (3)
    this.mesh.renderOrder = 1.5;
    this.mesh.visible = false;
  }

  /** Lay the decks, one a road; each starts and ends just where its road does, so a split's halves start at one point. */
  update(on: boolean, dist: number, roads: readonly Strand[], laneToX: (lane: number) => number, voidAt: (d: number) => number): void {
    this.mesh.visible = on;
    if (!on) return;
    this.mat.uniforms.uDist.value = dist % 2400;
    const { position, aHalf, aBody, aEdge } = this.at;
    const n = Math.min(ROADS, roads.length);
    this.mesh.geometry.setDrawRange(0, n * (this.rows - 1) * (ACROSS - 1) * 6);
    for (let r = 0; r < n; r++) {
      const s = roads[r];
      for (let i = 0; i < this.rows; i++) {
        const v = (r * this.rows + i) * ACROSS;
        const ahead = this.aheads[Math.min(this.aheads.length - 1, i * STEP)];
        // (a row before its road starts stands at its start, one past its end at its end)
        const d = Math.max(s.from, Math.min(s.to, dist + ahead));
        const e = s.edges(d), shift = s.shift(d), y = s.y(d) - UNDER, [oL, oR] = s.over(d);
        const xL = laneToX(e.left - 0.5) + shift - oL, xR = laneToX(e.right + 0.5) + shift + oR;
        const alpha = Math.max(0, Math.min(1, s.alpha(d) * (s.ghost ? 1 : voidAt(d))));
        const [a, b, u] = levelAt(s.level(d));
        const mix = (p: number, q: number) => p + (q - p) * u;
        const r0 = mix(a.body[0], b.body[0]), g0 = mix(a.body[1], b.body[1]), b0 = mix(a.body[2], b.body[2]), cover = mix(a.cover, b.cover);
        const half = Math.max(0.01, (xR - xL) / 2);
        const L = roadEdgeColour(s, d, 'left'), R = roadEdgeColour(s, d, 'right');
        for (let k = 0; k < ACROSS; k++) {
          const c = v + k, w = k / (ACROSS - 1);
          position.setXYZ(c, xL + (xR - xL) * w, y, dist - d);
          aHalf.setX(c, half);
          aBody.setXYZW(c, r0, g0, b0, cover);
          // (each edge's own colour to the middle's mix)
          aEdge.setXYZW(c, L[0] + (R[0] - L[0]) * w, L[1] + (R[1] - L[1]) * w, L[2] + (R[2] - L[2]) * w, alpha);
        }
      }
    }
    for (const a of [position, aHalf, aBody, aEdge]) a.needsUpdate = true;
  }
}
