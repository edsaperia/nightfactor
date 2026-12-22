/**
 * The roads of hyperspace's levels (rules 31): with the floor off, each road is a deck of dark glass with lit edges, yours
 * and the side roads alike, over which the lane dots lie (rowLanes.ts), so it shows where a road goes and how high it is; which roads, and where, is levelRoads.ts's.
 * (From the `floor-road` branch's glass deck.) Its colours are the level's, by its height (levelLook.ts). Drawing only.
 *
 * One draw call: every road a strip of the one mesh, ROWS rows along; compiled at load (in the scene from the start).
 */
import * as THREE from 'three';
import { quietly } from './colors';
import { LEVEL_LOOK, levelAt, SPLIT_SIGN } from './levelLook';
import type { Strand } from './levelRoads';

/** the most roads drawn at once (levelRoads.ts): yours from split to merge to split, a half not taken or two, both halves ahead, two merging in */
const ROADS = 12;
/** rows along each road: every other one of the strip's own (hyperspaceParts.ts ALONG) */
const STEP = 2;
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
    const n = ROADS * rows * 2;
    const attr = (size: number) => {
      const a = new THREE.BufferAttribute(new Float32Array(n * size), size);
      a.setUsage(THREE.DynamicDrawUsage);
      return a;
    };
    this.at = { position: attr(3), aHalf: attr(1), aBody: attr(4), aEdge: attr(4) };
    const side = new Float32Array(n);
    const idx: number[] = [];
    for (let r = 0; r < ROADS; r++) for (let i = 0; i < rows; i++) {
      const v = (r * rows + i) * 2;
      side[v] = -1;
      side[v + 1] = 1;
      if (i < rows - 1) idx.push(v, v + 1, v + 2, v + 1, v + 3, v + 2);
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
    for (let r = 0; r < ROADS; r++) {
      const s: Strand | undefined = roads[r];
      for (let i = 0; i < this.rows; i++) {
        const v = (r * this.rows + i) * 2;
        const ahead = this.aheads[Math.min(this.aheads.length - 1, i * STEP)];
        if (!s) {
          position.setXYZ(v, 0, 0, 0);
          position.setXYZ(v + 1, 0, 0, 0);
          aEdge.setXYZW(v, 0, 0, 0, 0);
          aEdge.setXYZW(v + 1, 0, 0, 0, 0);
          continue;
        }
        // (a row before its road starts stands at its start, one past its end at its end)
        const d = Math.max(s.from, Math.min(s.to, dist + ahead));
        const e = s.edges(d), shift = s.shift(d), y = s.y(d), [oL, oR] = s.over(d);
        const xL = laneToX(e.left - 0.5) + shift - oL, xR = laneToX(e.right + 0.5) + shift + oR;
        const alpha = Math.max(0, Math.min(1, s.alpha(d) * voidAt(d)));
        position.setXYZ(v, xL, y - UNDER, dist - d);
        position.setXYZ(v + 1, xR, y - UNDER, dist - d);
        const [a, b, u] = levelAt(s.level(d));
        const mix = (p: number, q: number) => p + (q - p) * u;
        // (a split ahead where a half changes level: that side's edge goes over to the colour of the level it leads to, and
        // the half is in it all along)
        const near = s.sign ? Math.max(0, Math.min(1, (d - (s.sign.d - SPLIT_SIGN.from)) / 160)) : 0;
        for (const c of [v, v + 1]) {
          aHalf.setX(c, Math.max(0.01, (xR - xL) / 2));
          aBody.setXYZW(c, mix(a.body[0], b.body[0]), mix(a.body[1], b.body[1]), mix(a.body[2], b.body[2]), mix(a.cover, b.cover));
          const own = (j: 0 | 1 | 2) => (s.tint !== undefined ? LEVEL_LOOK[s.tint].edge[j] : mix(a.edge[j], b.edge[j]));
          const to = s.sign && (c === v) === (s.sign.side === 'left') ? near : 0;
          const go = LEVEL_LOOK[s.sign?.to ?? 0].edge;
          const col = (j: 0 | 1 | 2) => own(j) + (go[j] - own(j)) * to;
          aEdge.setXYZW(c, col(0), col(1), col(2), alpha);
        }
      }
    }
    for (const a of [position, aHalf, aBody, aEdge]) a.needsUpdate = true;
  }
}
