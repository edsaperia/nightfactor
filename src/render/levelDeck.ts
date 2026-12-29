/**
 * The roads of hyperspace's levels (rules 31): with the floor off, each road is a deck of the trees' crystal (CRYSTAL below), solid on the ground and the middle, glass on the top, yours
 * and the side roads alike, over which the lane dots lie (rowLanes.ts), so it shows where a road goes and how high it is; which roads, and where, is levelRoads.ts's.
 * (From the `floor-road` branch's glass deck.) One colour at every level, the palette's (levelLook.ts ROAD_BODY). Drawing only.
 *
 * Two draw calls, the solid and the glass: every road a strip of the one mesh, ROWS rows along; compiled at load (in the scene from the start).
 */
import * as THREE from 'three';
import { rowW } from './bend';
import { live, quietly } from './colors';
import { ringColours } from './crystals';
import { treeGlass } from './grove';
import { levelAt, ROAD_BODY, roadGlass } from './levelLook';
import { look } from './look';
import { paletteById } from './palettes';
import type { Strand } from './levelRoads';

/** the most stretches of road drawn at once (levelRoads.ts) */
const ROADS = 36;
/** rows along each road: every other one of the strip's own (hyperspaceParts.ts ALONG) */
const STEP = 2;
/** points across each road: in a half-pipe the glass follows the round of it (with two it lay flat across, and a hole showed where two roads run into one) */
const ACROSS = 7;
/** metres the deck lies under the lane dots */
const UNDER = 0.1;

const VERT = /* glsl */ `
#define TWIST_SURFACE
attribute vec2 aIn; // metres in from its nearer edge, as its light sees it (edgeLight); and metres across, from lane 0
attribute vec4 aRow; // its road's row of the shaders' table (bend.ts rowW); how solid it is there, 0 the top's glass to 1; how much it covers; and how much of it there is
varying float vSide, vHalf, vAhead, vAcross;
varying vec3 vRow;
varying vec3 vView;
void main() {
  vRow = aRow.yzw;
  // (the shader the test pages share takes a place across, -1 to 1, and half the width: here how far in it is, whole)
  vSide = 0.0;
  vHalf = aIn.x;
  vAcross = aIn.y;
  vAhead = -position.z;
  vec4 mvPosition = modelViewMatrix * vec4(position, aRow.x);
  gl_Position = projectionMatrix * mvPosition;
  // (where it really is, carried to its road's place: bend.ts)
  vView = mvPosition.xyz;
}
`;
export const DECK_FRAG = /* glsl */ `
varying float vSide, vHalf, vAhead;
varying vec3 vRow; // how solid, how much it covers, how much of it there is
varying vec3 vView;
uniform float uDist, uGround, uGlass;
uniform vec3 uBody, uEdge;
uniform vec2 uLit; // how much of the edge's line, and of the glow in from it (levelLook.ts ROAD_BODY)
#ifdef CRYSTAL
// The road of the trees' own crystal (crystals.ts FRAG: the thin film and its ring of four colours), one smooth sheet of it with no facets (Ed, 2026-12-29: "can we make it
// out of the same thing the trees are made out of?", then "Crystal road isn't meant to have facets").
varying float vAcross;
uniform vec3 uC0, uC1, uC2, uC3, uSkyTop, uSkyLow;
uniform float uDrift;
vec3 ring(float x) {
  x = fract(x) * 4.0;
  float f = smoothstep(0.0, 1.0, fract(x));
  if (x < 1.0) return mix(uC0, uC1, f);
  if (x < 2.0) return mix(uC1, uC2, f);
  if (x < 3.0) return mix(uC2, uC3, f);
  return mix(uC3, uC0, f);
}
uniform vec4 uFilm; // film, index squared, let through, reflected (levelLook.ts roadGlass, all of these)
uniform vec4 uRing; // where round the colours, how far, the swells' share, their waves in 2,400 m over what they are at 1
uniform vec4 uTone; // towards one colour, towards white, sheen, brightness
uniform vec4 uMore; // the road under it, the edges' line, their glow, how solid the top's is
uniform vec3 uOne;
vec3 tone(float x) {
  // (part of the way round: there and back, so that it never jumps from one end to the other)
  float at = uRing.y > 0.999 ? x : uRing.y * (1.0 - abs(1.0 - 2.0 * fract(x * 0.5)));
  return mix(mix(ring(uRing.x + at), uOne, uTone.x), vec3(1.0), uTone.y);
}
vec3 crystal(vec2 m, vec3 v) {
  // (its film a little thicker here and thinner there, in long slow swells: a whole number of each in the 2,400 m a place is known by)
  vec3 w = floor(vec3(19.0, 31.0, 53.0) * uRing.w + 0.5) * m.y * ${(Math.PI * 2 / 2400).toFixed(8)};
  float swell = sin(w.x + m.x * 0.16) + 0.6 * sin(w.y - m.x * 0.27 + 1.7) + 0.4 * sin(w.z + m.x * 0.11 + 4.1);
  float c = clamp(v.y, 0.0, 1.0), cosT = sqrt(max(0.0, 1.0 - (1.0 - c * c) / uFilm.y));
  float phase = uFilm.x * cosT + swell * uRing.z + uDrift;
  // (the colour let through is the opposite of the one reflected, as in the trees: where all four are in it)
  vec3 refl = tone(phase), thru = tone(phase + 0.5 * step(0.999, uRing.y));
  float fres = pow(1.0 - c, 3.0);
  vec3 sky = mix(uSkyLow, uSkyTop, clamp(v.y * 0.5 + 0.5, 0.0, 1.0));
  return mix(thru * uFilm.z, refl * uFilm.w * (0.7 + sky) * (0.6 + uTone.z * fres), smoothstep(0.1, 0.8, 1.0 - c)) * uTone.w;
}
#endif
void main() {
  if (vRow.z < 0.004) discard;
  // What is seen through it: on the ground and the middle nothing. The top is glass, but only down to what truly lies under
  // it: looked along rather than down through, to the horizon or the road beyond a crest, it is as solid as the others.
  vec3 ray = normalize((vec4(vView, 0.0) * viewMatrix).xyz);
  float over = cameraPosition.y + ray.y * length(vView) - uGround;
  float along = ray.y > -1.0e-3 ? 1.0 : smoothstep(380.0, 700.0, max(0.0, over) / -ray.y);
  float solid = max(vRow.x, along);
  if (uGlass > 0.5 ? solid >= 0.995 : solid < 0.995) discard;
  // metres in from the nearer edge
  // (never below 0: a sample just outside a triangle gave the glow a value past any number, and one such pixel blacked
  // out the whole frame through the bloom)
  float e = max(0.0, (1.0 - abs(vSide)) * vHalf);
  float px = max(fwidth(e), 1e-4);
  // a line 0.18 m wide, never under a pixel and a half (off: ROAD_BODY.line), and a soft glow in from the edge
  float line = (1.0 - smoothstep(0.0, 1.0, (e - max(0.18, 1.5 * px)) / px)) * uLit.x;
  float glow = exp(-e * 0.9) * 0.22 * uLit.y;
  // a faint rib across every 24 m, so the deck is seen to move; gone before it could shimmer
  float a = vAhead + uDist;
  float fa = max(fwidth(a), 1e-4);
  float rib = (1.0 - smoothstep(0.25, 0.25 + fa, abs(fract(a / 24.0) - 0.5) * 24.0)) * (1.0 - smoothstep(0.8, 3.0, fa));
  vec3 col = uBody * (1.0 + 1.6 * rib) + uEdge * (line * 1.1 + glow);
  #ifdef CRYSTAL
  line = (1.0 - smoothstep(0.0, 1.0, (e - max(0.18, 1.5 * px)) / px)) * uMore.y;
  glow = exp(-e * 0.9) * 0.22 * uMore.z;
  col = uBody * uMore.x + crystal(vec2(vAcross, a), -ray) + uOne * (line * 1.1 + glow);
  #endif
  float far = 1.0 - smoothstep(500.0, 960.0, vAhead);
  float body = vRow.y;
  #ifdef CRYSTAL
  body = uMore.w > 1.0 ? mix(body, 1.0, uMore.w - 1.0) : body * uMore.w;
  #endif
  float cover = max(mix(body, 1.0, solid), max(line, glow)) * vRow.z * far;
  gl_FragColor = vec4(min(col, vec3(4.0)), clamp(cover, 0.0, 1.0));
  if (any(isnan(gl_FragColor)) || any(isinf(gl_FragColor))) gl_FragColor = vec4(0.0);
}
`;

const tint = new THREE.Color();
/** Every road's colours now, from the live palette: its surface and its lit edges. */
export function roadColours(body: THREE.Color, edges: THREE.Color): void {
  const edge = tint.copy(live.roadEdge.color), bright = 0.2126 * edge.r + 0.7152 * edge.g + 0.0722 * edge.b;
  edges.copy(edge.multiplyScalar(Math.min(1, ROAD_BODY.most / Math.max(1e-6, bright))));
  body.copy(live.haze.color).multiplyScalar(ROAD_BODY.haze).add(edge.multiplyScalar(ROAD_BODY.edge));
}

/** metres past a divide over which the light in from the halves' facing edges comes up, and before a merge over which it goes: at once, it was a straight cut across the road */
export const FACING = 40;
/** metres further in than it is an unlit edge's light is put: next to none of it is left (the shader's e^-0.9 a metre) */
const UNLIT = 7;
/** How much of the light in from a stretch's left and right edge there is at d, 0 to 1: all of it but where that edge faces another road that parts from it or runs into it. */
export function edgeLight(s: Pick<Strand, 'road' | 'own' | 'from'>, d: number): [number, number] {
  const r = s.road, lit: [number, number] = [1, 1];
  if (!/:(left|right)$/.test(r.key)) return lit;
  const [side, inner] = r.key.endsWith(':left') ? [0, 1] as const : [1, 0] as const, up = (m: number) => THREE.MathUtils.smoothstep(m, 0, FACING);
  // (a merging road comes in on its half's outer side, so it is its own inner edge that faces the half)
  if (s.own) lit[inner] = up(r.to - d);
  else {
    lit[inner] = up(d - r.from);
    const merge = r.part[1]?.d ?? Infinity;
    // (by which stretch it is: at the merge itself one ends and the next begins)
    if (s.from < merge) lit[side] = up(merge - d);
  }
  return lit;
}

export class LevelDeck {
  /** what is solid of it, which hides what is under and behind it; and what is glass, over that */
  readonly mesh: THREE.Mesh;
  readonly glass: THREE.Mesh;
  private readonly mats: THREE.ShaderMaterial[];
  private readonly rows: number;
  private readonly at: Record<'position' | 'aIn' | 'aRow', THREE.BufferAttribute>;

  constructor(private readonly aheads: Float32Array) {
    const rows = (this.rows = Math.ceil(aheads.length / STEP));
    const n = ROADS * rows * ACROSS;
    const attr = (size: number) => {
      const a = new THREE.BufferAttribute(new Float32Array(n * size), size);
      a.setUsage(THREE.DynamicDrawUsage);
      return a;
    };
    this.at = { position: attr(3), aIn: attr(2), aRow: attr(4) };
    const idx: number[] = [];
    for (let r = 0; r < ROADS; r++) for (let i = 0; i < rows; i++) {
      const v = (r * rows + i) * ACROSS;
      for (let k = 0; k < ACROSS; k++) {
        const a = v + k, b = a + ACROSS;
        if (i < rows - 1 && k < ACROSS - 1) idx.push(a, a + 1, b, a + 1, b + 1, b);
      }
    }
    const c = () => ({ value: new THREE.Color() });
    const shared = { uFilm: { value: new THREE.Vector4() }, uRing: { value: new THREE.Vector4() }, uTone: { value: new THREE.Vector4() }, uMore: { value: new THREE.Vector4() }, uOne: c(), uDrift: { value: 0 }, uC0: c(), uC1: c(), uC2: c(), uC3: c(), uSkyTop: c(), uSkyLow: c(), uDist: { value: 0 }, uGround: { value: 0 }, uBody: { value: new THREE.Color() }, uEdge: { value: new THREE.Color() }, uLit: { value: new THREE.Vector2(ROAD_BODY.line, ROAD_BODY.glow) } };
    // (one program for both; the solid set back a hair, so what lies on it is never lost in it far off)
    this.mats = quietly(() => [0, 1].map((glass) => new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: DECK_FRAG, defines: { CRYSTAL: 1 }, uniforms: { ...shared, uGlass: { value: glass } }, transparent: true, depthWrite: !glass, side: THREE.DoubleSide,
      ...(glass ? {} : { polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 8 }),
    })));
    const [solid, glass] = quietly(() => {
      const g = new THREE.BufferGeometry();
      for (const [k, a] of Object.entries(this.at)) g.setAttribute(k, a);
      g.setIndex(idx);
      return this.mats.map((m) => new THREE.Mesh(g, m));
    });
    this.mesh = solid;
    this.glass = glass;
    this.mesh.name = 'level roads';
    this.glass.name = 'level roads (glass)';
    this.mesh.frustumCulled = this.glass.frustumCulled = false;
    // the solid first, for everything to stand behind or before; the glass after the trees under it (1.2), before what stands
    // on it (2) and the lane dots, the chevrons and the arches (3)
    this.mesh.renderOrder = 1;
    this.glass.renderOrder = 1.5;
    this.mesh.visible = this.glass.visible = false;
  }

  /** Lay the decks, one a road; each starts and ends just where its road does, so a split's halves start at one point. */
  update(on: boolean, dist: number, roads: readonly Strand[], laneToX: (lane: number) => number, voidAt: (d: number) => number): void {
    this.mesh.visible = this.glass.visible = on;
    if (!on) return;
    this.mats[0].uniforms.uDist.value = dist % 2400;
    // (one colour for every road, the palette's now)
    const { uBody, uEdge } = this.mats[0].uniforms;
    roadColours(uBody.value, uEdge.value);
    this.crystal();
    const { position, aRow, aIn } = this.at;
    const n = Math.min(ROADS, roads.length);
    this.mesh.geometry.setDrawRange(0, n * (this.rows - 1) * (ACROSS - 1) * 6);
    for (let r = 0; r < n; r++) {
      const s = roads[r];
      for (let i = 0; i < this.rows; i++) {
        const v = (r * this.rows + i) * ACROSS;
        const ahead = this.aheads[Math.min(this.aheads.length - 1, i * STEP)];
        // (a row before its road starts stands at its start, one past its end at its end)
        const d = Math.max(s.from, Math.min(s.to, dist + ahead));
        const e = s.edges(d), y = -UNDER, [oL, oR] = s.over(d);
        const xL = laneToX(e.left - 0.5) - oL, xR = laneToX(e.right + 0.5) + oR;
        const alpha = Math.max(0, Math.min(1, s.alpha(d) * voidAt(d)));
        const [a, b, u] = levelAt(s.level(d));
        const solid = 1 - THREE.MathUtils.smoothstep(s.level(d), 1.05, 1.6);
        const cover = a.cover + (b.cover - a.cover) * u;
        const wide = Math.max(0.02, xR - xL), [litL, litR] = edgeLight(s, d);
        for (let k = 0; k < ACROSS; k++) {
          const c = v + k, w = k / (ACROSS - 1);
          position.setXYZ(c, xL + (xR - xL) * w, y, dist - d);
          aIn.setXY(c, Math.min(wide * w + UNLIT * (1 - litL), wide * (1 - w) + UNLIT * (1 - litR)), xL + (xR - xL) * w - laneToX(0));
          aRow.setXYZW(c, rowW(s.row), solid, cover, alpha);
        }
      }
    }
    // (only the roads there are go to the graphics card, not room for the most there may be)
    if (n) for (const a of [position, aRow, aIn]) {
      a.clearUpdateRanges();
      a.addUpdateRange(0, n * this.rows * ACROSS * a.itemSize);
      a.needsUpdate = true;
    }
  }

  /** The crystal as roadGlass has it now, in the trees' own colours or a ring of its own. */
  private crystal(): void {
    const u = this.mats[0].uniforms, g = roadGlass, trees = treeGlass.material?.uniforms;
    if (trees) for (const k of ['uC0', 'uC1', 'uC2', 'uC3', 'uSkyTop', 'uSkyLow']) (u[k].value as THREE.Color).copy(trees[k].value);
    if (g.colours !== 'trees') {
      const p = paletteById(look.palette), key = `${g.colours} ${look.palette}`;
      if (p && key !== this.ringed) { this.ringed = key; ringColours(p, g.colours).forEach((hex, i) => { const own = this.ring[i].set(hex); own.multiplyScalar(1 / Math.max(1e-3, own.r, own.g, own.b)); }); }
      this.ring.forEach((own, i) => (u[`uC${i}`].value as THREE.Color).copy(own));
    }
    u.uFilm.value.set(g.film, g.index ** 2, g.through, g.reflect);
    u.uRing.value.set(g.start, g.spread, g.swell, 1 / Math.max(0.05, g.swellLength));
    u.uTone.value.set(g.one, g.pale, g.sheen, g.bright);
    u.uMore.value.set(g.under, g.line, g.glow, g.solid);
    u.uDrift.value = g.drift ? ((performance.now() / 1000) * g.drift) % 2 : 0;
    const one = u.uOne.value as THREE.Color;
    if (g.pick) one.set(g.picked);
    else one.copy(live.roadEdge.color);
    one.multiplyScalar(1 / Math.max(1e-3, one.r, one.g, one.b));
  }
  private ringed = '';
  private readonly ring = [0, 1, 2, 3].map(() => new THREE.Color());

  /** How high the ground is, as the camera sees it (levelGround.ts): how far down what is seen through the glass lies. */
  set ground(y: number) { this.mats[0].uniforms.uGround.value = y; }
}
