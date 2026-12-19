/**
 * The broken deck (see drops.ts): where a road coming down a level ends in a collapsed edge.
 *
 * - The edge itself: the deck's slab snapped off lane by lane in ragged teeth (each lane's part
 *   reaches as far as the bikes in that lane ride before they fall), the box girders under it torn
 *   off, rebar sticking out and bent down, a string of dead festoon lights and a snapped lamp post
 *   hanging over the gap, a broken light strip along the lip, rubble on the road below, the piers.
 * - The approach: flashing warning beacons along both sides of the deck, chasing toward the edge,
 *   and a warning sign on a gantry over the lanes.
 * - The far side of the span: where the road on the deck's level carries on beyond the gap (the
 *   other branch's joining road comes in over the branch that drops), it starts in a broken stub.
 *
 * The warnings are in the streetlights' sodium and white, never the hazard colour, which belongs
 * to obstacles alone. Two draw calls for the edge and its warnings (one lit, one glowing) and one
 * for the far side; nothing is drawn while no drop is in view. Built quietly (no Math.random).
 */
import * as THREE from 'three';
import { perfEnd, perfStart } from '../perf';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { withBend } from './bend';
import { live, quietly } from './colors';
import { DROP, laneJag, type DropPlan } from './drops';
import { LEVEL_HEIGHT } from './elevation';

/** The deck slab's thickness, and how far back over the intact deck the broken slab is drawn (it covers the road's step). */
const SLAB = 1.5;
const SLAB_BACK = 4;
/** Warning beacons along both sides: from this far before the edge to this far, metres, this far apart. */
const BEACON_NEAR = 10;
const BEACON_FAR = 150;
const BEACON_STEP = 12;
/** The sign gantry stands this far before the edge, or nearer if the fork is nearer. */
const SIGN_BEFORE = 110;
/**
 * The warnings shine through the fog, as the obstacles' hazard rim does, so they read from about
 * 250 m: they keep this share of their own light against the haze, fading back to fully fogged over
 * the last FOG_FADE metres before the fog's far edge (so nothing pops in at the horizon), and easing in
 * with the drop as it is decided.
 */
const THROUGH_FOG = 0.85;
const FOG_FADE = 40;
/** Far off, where a beacon is a pixel or two, they burn up to this much brighter again (as the hazard rim does), in the same colours. */
const FAR_BOOST = 1.5;
const GANTRY_HEIGHT = 9.5;
/** how far the deck reaches past the outermost lanes, to its barriers */
const SHOULDER = 0.7;
/** a pier's centre at least this far beyond the edge of the lanes of a road it stands beside: past the barrier (out to 0.95 m) and half its own width */
const PIER_CLEAR = 1.9;

type RGB = [number, number, number];
const CONCRETE: RGB = [0.27, 0.26, 0.28];
const CONCRETE_DARK: RGB = [0.13, 0.125, 0.14];
const ASPHALT: RGB = [0.075, 0.072, 0.08];
const STEEL: RGB = [0.16, 0.16, 0.19];
const RUST: RGB = [0.32, 0.15, 0.08];
const CABLE: RGB = [0.05, 0.05, 0.05];

/** A small seeded generator, so each drop's rubble and rebar is its own and the same every time. */
function seeded(seed: number): () => number {
  let s = (Math.floor(seed * 16) ^ 0x2545f491) >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 4294967296;
  };
}

/** Glow modes for the glowing parts: steady, chasing toward the edge, flickering (failing), slow pulse. */
const STEADY = 0;
const CHASE = 1;
const FLICKER = 2;
const PULSE = 3;

/** Collects boxes and quads, each with its own colour (and for the glowing parts, how it glows), and merges them. */
class Parts {
  private list: THREE.BufferGeometry[] = [];
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private e = new THREE.Euler();

  constructor(private glowing: boolean) {}

  private add(g: THREE.BufferGeometry, color: RGB, glow: [number, number], uv?: [number, number]): void {
    const flat = g.index ? g.toNonIndexed() : g;
    const n = flat.attributes.position.count;
    const c = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) c.set(color, i * 3);
    flat.setAttribute('color', new THREE.BufferAttribute(c, 3));
    if (this.glowing) {
      const f = new Float32Array(n * 2);
      for (let i = 0; i < n; i++) f.set(glow, i * 2);
      flat.setAttribute('aGlow', new THREE.BufferAttribute(f, 2));
      if (uv) {
        const u = flat.attributes.uv as THREE.BufferAttribute;
        for (let i = 0; i < n; i++) u.setXY(i, uv[0], uv[1]);
      }
    } else {
      flat.deleteAttribute('uv');
    }
    this.list.push(flat);
  }

  /** A box w x h x d centred at (x, y, z), turned by (rx, ry, rz). */
  box(w: number, h: number, d: number, x: number, y: number, z: number, color: RGB, rx = 0, ry = 0, rz = 0, glow: [number, number] = [0, STEADY]): void {
    const g = new THREE.BoxGeometry(w, h, d);
    this.m.compose(new THREE.Vector3(x, y, z), this.q.setFromEuler(this.e.set(rx, ry, rz)), new THREE.Vector3(1, 1, 1));
    g.applyMatrix4(this.m);
    // Glowing boxes read the texture's white corner.
    this.add(g, color, glow, [0.97, 0.5]);
  }

  /** A box from point a to point b, t thick (rebar, cables, struts). */
  rod(a: THREE.Vector3, b: THREE.Vector3, t: number, color: RGB, glow: [number, number] = [0, STEADY]): void {
    const len = a.distanceTo(b);
    const g = new THREE.BoxGeometry(t, t, len);
    const dir = b.clone().sub(a).normalize();
    this.q.setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir);
    this.m.compose(a.clone().add(b).multiplyScalar(0.5), this.q, new THREE.Vector3(1, 1, 1));
    g.applyMatrix4(this.m);
    this.add(g, color, glow, [0.97, 0.5]);
  }

  /** The sign's face: a quad facing back down the road, reading the texture's sign. */
  sign(w: number, h: number, x: number, y: number, z: number, color: RGB, glow: [number, number]): void {
    const g = new THREE.PlaneGeometry(w, h);
    const u = g.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < u.count; i++) u.setX(i, u.getX(i) * 0.875);
    g.translate(x, y, z);
    this.add(g, color, glow);
  }

  build(): THREE.BufferGeometry | null {
    if (!this.list.length) return null;
    const g = mergeGeometries(this.list, false);
    for (const p of this.list) p.dispose();
    this.list = [];
    return g;
  }
}

/**
 * The sign: a warning triangle round a road that ends in a ragged break, with an arrow down, and
 * chevrons either side. Drawn in two channels: red is lit in sodium, green in white.
 * Its right-hand eighth is plain white, for every other glowing part to read.
 */
function signTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const g = c.getContext('2d')!;
  g.fillStyle = '#000';
  g.fillRect(0, 0, 512, 256);
  g.fillStyle = '#fff';
  g.fillRect(448, 0, 64, 256);
  const W = 448;
  // Border.
  g.strokeStyle = '#ff0000';
  g.lineWidth = 10;
  g.strokeRect(10, 10, W - 20, 236);
  // The triangle.
  const cx = W / 2;
  g.lineJoin = 'round';
  g.lineWidth = 16;
  g.beginPath();
  g.moveTo(cx, 34);
  g.lineTo(cx + 96, 214);
  g.lineTo(cx - 96, 214);
  g.closePath();
  g.stroke();
  // A road running in, broken off with a ragged end, and an arrow down past it.
  g.fillStyle = '#00ff00';
  g.beginPath();
  g.moveTo(cx - 52, 190);
  g.lineTo(cx - 52, 150);
  g.lineTo(cx - 6, 150);
  g.lineTo(cx - 14, 158);
  g.lineTo(cx - 2, 166);
  g.lineTo(cx - 12, 176);
  g.lineTo(cx - 4, 190);
  g.closePath();
  g.fill();
  g.strokeStyle = '#00ff00';
  g.lineWidth = 9;
  g.beginPath();
  g.moveTo(cx + 26, 104);
  g.lineTo(cx + 26, 186);
  g.stroke();
  g.beginPath();
  g.moveTo(cx + 8, 168);
  g.lineTo(cx + 26, 192);
  g.lineTo(cx + 44, 168);
  g.stroke();
  // Chevrons either side, pointing inward.
  g.strokeStyle = '#ff0000';
  g.lineWidth = 14;
  for (const side of [-1, 1]) {
    for (let i = 0; i < 2; i++) {
      const x = cx + side * (150 + i * 38);
      g.beginPath();
      g.moveTo(x + side * 14, 86);
      g.lineTo(x - side * 14, 128);
      g.lineTo(x + side * 14, 170);
      g.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/** Where to draw a drop this frame, worked out by View. */
export interface DropPlace {
  /** the fork whose branch drops (the drop's key), its plan, and the branch's lanes */
  forkD: number;
  plan: DropPlan;
  left: number;
  right: number;
  /** the edge's earliest lane: centre of the branch across the road, deck height, and z, relative to the bikes */
  x: number;
  y: number;
  z: number;
  /**
   * the far side of the span, if the road on the deck's level carries on beyond the gap, over the branch that drops;
   * `below`: the edges of the lanes of the road below it (the branch that dropped), across the road, relative to the bikes
   */
  far: { x: number; y: number; z: number; width: number; below: { left: number; right: number } } | null;
}

export class BrokenDecks {
  readonly group = new THREE.Group();
  private near: THREE.Mesh;
  private shine: THREE.Mesh;
  private farMesh: THREE.Mesh;
  private key = NaN;
  private farKey = '';
  private time = { value: 0 };
  private warm = { value: new THREE.Color() };
  private cool = { value: new THREE.Color() };
  private through = { value: 0 };

  constructor(private laneWidth: number) {
    const made = quietly(() => {
      const lit = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88, metalness: 0.15 });
      const glow = new THREE.MeshBasicMaterial({ vertexColors: true, map: signTexture() });
      const time = this.time;
      const warm = this.warm;
      const cool = this.cool;
      const through = this.through;
      glow.onBeforeCompile = withBend((shader: THREE.WebGLProgramParametersWithUniforms) => {
        shader.uniforms.uTime = time;
        shader.uniforms.uWarm = warm;
        shader.uniforms.uCool = cool;
        shader.uniforms.uThrough = through;
        shader.vertexShader = shader.vertexShader
          .replace('void main() {', 'attribute vec2 aGlow;\nvarying vec2 vGlow;\nvoid main() {\n  vGlow = aGlow;');
        shader.fragmentShader = shader.fragmentShader
          .replace('void main() {', `uniform float uTime;
uniform vec3 uWarm;
uniform vec3 uCool;
uniform float uThrough;
varying vec2 vGlow;
float glowNow(vec2 g) {
  float m = g.y;
  if (m < 0.5) return 1.0;
  if (m < 1.5) return 0.3 + 1.2 * step(fract(uTime * 1.3 - g.x), 0.22);
  if (m < 2.5) return 0.25 + 0.75 * step(0.32, fract(sin(floor(uTime * 11.0 + g.x * 37.0) * 12.9898) * 43758.5453));
  return 0.55 + 0.45 * sin(uTime * 3.0 + g.x * 6.2832);
}
void main() {`)
          .replace('#include <map_fragment>', `{
  vec4 tx = texture2D(map, vMapUv);
  diffuseColor.rgb = (uWarm * tx.r * vColor.r + uCool * tx.g * vColor.g) * vColor.b * glowNow(vGlow);
}`)
          .replace('#include <color_fragment>', '')
          .replace('#include <fog_fragment>', `#ifdef USE_FOG
vec3 unfogged = gl_FragColor.rgb;
#endif
#include <fog_fragment>
#if defined(USE_FOG) && !defined(FOG_EXP2)
float keep = uThrough * (1.0 - smoothstep(fogFar - ${FOG_FADE.toFixed(1)}, fogFar, vFogDepth));
gl_FragColor.rgb = mix(gl_FragColor.rgb, unfogged * (1.0 + ${FAR_BOOST.toFixed(2)} * fogFactor), keep);
#endif`);
      });
      const empty = new THREE.BufferGeometry();
      const near = new THREE.Mesh(empty, lit);
      const shine = new THREE.Mesh(empty, glow);
      const farMesh = new THREE.Mesh(empty, lit);
      near.name = 'broken deck (near edge)';
      shine.name = 'broken deck (glow)';
      farMesh.name = 'broken deck (far side)';
      for (const m of [near, shine, farMesh]) {
        m.visible = false;
        m.frustumCulled = false;
      }
      return { lit, glow, near, shine, farMesh };
    });
    this.near = made.near;
    this.shine = made.shine;
    this.farMesh = made.farMesh;
    this.group.add(this.near, this.shine, this.farMesh);
  }

  /** Build the edge and its warnings for one drop. Local frame: the earliest edge at z = 0, the deck's top at y = 0, the road ahead toward -z. */
  private build(p: DropPlace): void {
    const [lit, glow] = this.shapes(p);
    this.swap(this.near, lit);
    this.swap(this.shine, glow);
  }

  /**
   * For the shader warm-up (View.warmUp): the edge, its warnings and a far side, built for a made-up drop on the
   * decks' own materials, as play builds them. The decks in the scene have no shape until one is planned; the stand-in
   * the warm-up draws in their place gets the same programs but not the same shape (the warnings' glow is read from an
   * attribute it lacks), and Metal (iPhones, Macs) finishes a pipeline for the shape it is first drawn with: Ed's
   * iPhone, `?warm` on 1e7a92c, met a broken deck's near edge 164 s in with a first draw of 115 ms (question 701).
   * Thrown away after the warm-up's draw (its shapes are let go; the materials are the scene's and stay).
   */
  warmUpSamples(): THREE.Mesh[] {
    const p: DropPlace = { forkD: 1, plan: { edge: 101, length: 40, morph: 1 }, left: 0, right: 1, x: 0, y: 0, z: 0, far: null };
    const [lit, glow] = quietly(() => this.shapes(p));
    const far = quietly(() => farStubGeometry(this.laneWidth, 2 * this.laneWidth, 1, -this.laneWidth, this.laneWidth));
    const out: THREE.Mesh[] = [];
    for (const [g, like] of [[lit, this.near], [glow, this.shine], [far, this.farMesh]] as const) {
      if (!g) continue;
      const m = new THREE.Mesh(g, like.material);
      m.name = like.name;
      m.layers.mask = like.layers.mask;
      out.push(m);
    }
    return out;
  }

  /** The edge's two shapes for one drop: the lit parts and the glowing warnings. */
  private shapes(p: DropPlace): [THREE.BufferGeometry | null, THREE.BufferGeometry | null] {
    const rnd = seeded(p.forkD);
    const lit = new Parts(false);
    const glow = new Parts(true);
    const lanes = p.right - p.left + 1;
    const width = lanes * this.laneWidth + 2 * SHOULDER;
    const half = width / 2;
    const below = -LEVEL_HEIGHT;

    // --- The snapped slab: columns across the deck, each reaching as far as its lane's part of the edge.
    const cols = Math.max(4, Math.round(width / 0.7));
    const colW = width / cols;
    const fronts: number[] = [];
    for (let i = 0; i < cols; i++) {
      const x = -half + (i + 0.5) * colW;
      const lane = p.left - 0.5 - SHOULDER / this.laneWidth + ((i + 0.5) * colW) / this.laneWidth;
      // At least as far as the bikes in this lane ride; a little ragged beyond.
      const reach = laneJag(Math.min(p.right + 0.5, Math.max(p.left - 0.5, lane)), p.forkD) * DROP.skew + 0.15 + rnd() * 0.7;
      fronts.push(reach);
      const len = SLAB_BACK + reach;
      // The asphalt on top, a hair above the road so it covers the road's own step.
      lit.box(colW + 0.02, 0.06, len, x, 0.0, SLAB_BACK - len / 2, ASPHALT);
      // The concrete under it, broken back a little further than the asphalt.
      const crumble = 0.2 + rnd() * 0.9;
      lit.box(colW + 0.02, SLAB, len - crumble, x, -0.03 - SLAB / 2, SLAB_BACK - (len - crumble) / 2, rnd() < 0.5 ? CONCRETE : CONCRETE_DARK);
      // Some teeth sag where the slab has cracked: a tip hanging down off the end.
      if (rnd() < 0.35) {
        const tip = 0.6 + rnd() * 1.4;
        const a = 0.35 + rnd() * 0.6;
        lit.box(colW * 0.9, SLAB * 0.8, tip, x, -0.25 - Math.sin(a) * tip * 0.5, -reach - Math.cos(a) * tip * 0.5 + 0.05, CONCRETE_DARK, -a);
      }
      // Rebar, torn out and bent down.
      const bars = 1 + Math.floor(rnd() * 3);
      for (let b = 0; b < bars; b++) {
        const bx = x + (rnd() - 0.5) * colW;
        const by = -0.2 - rnd() * (SLAB - 0.4);
        const start = new THREE.Vector3(bx, by, -reach + crumble * rnd());
        const out = 0.8 + rnd() * 2.2;
        const droop = 0.3 + rnd() * 1.2;
        const mid = start.clone().add(new THREE.Vector3((rnd() - 0.5) * 0.3, -droop * 0.3, -out * 0.6));
        const end = mid.clone().add(new THREE.Vector3((rnd() - 0.5) * 0.5, -droop, -out * 0.4));
        lit.rod(start, mid, 0.05, RUST);
        lit.rod(mid, end, 0.05, RUST);
      }
    }
    // --- The box girders under the deck, torn off short of the edge, and the cross-beams.
    const girders = Math.max(2, Math.round(lanes / 1.5));
    for (let i = 0; i < girders; i++) {
      const x = -half + width * ((i + 0.5) / girders);
      const stop = 0.8 + rnd() * 2.5;
      const len = 24 + stop;
      lit.box(1.1, 2.4, len, x, -SLAB - 1.2, 24 - len / 2, STEEL);
      // A torn flange hanging off the end.
      lit.box(1.0, 0.08, 1.6, x + (rnd() - 0.5) * 0.4, -SLAB - 2.6, -stop - 0.6, RUST, -0.9 - rnd() * 0.5);
    }
    for (let z = 3; z < 24; z += 6) lit.box(width - 0.4, 0.5, 0.4, 0, -SLAB - 0.6, z, STEEL);
    // --- The piers: one pair still standing under the deck, one snapped off on the road below.
    for (const side of [-1, 1]) {
      const x = side * (half - 1.1);
      lit.box(1.6, -below - SLAB - 2.4, 1.6, x, below + (-below - SLAB - 2.4) / 2, 16, CONCRETE);
      lit.box(3.2, 0.8, 2.2, x, -SLAB - 2.8, 16, CONCRETE_DARK);
      const stub = 3 + rnd() * 4;
      lit.box(1.6, stub, 1.6, side * (half + 0.6), below + stub / 2, -18 - rnd() * 8, CONCRETE, (rnd() - 0.5) * 0.15, 0, side * 0.08);
    }
    // --- Rubble on the road below, off to the sides (never in the lanes, where the rules' things run).
    for (let i = 0; i < 22; i++) {
      const side = i % 2 ? 1 : -1;
      const s = 0.4 + rnd() * 1.4;
      const x = side * (half - SHOULDER * 0.3 + rnd() * 1.6);
      lit.box(s, s * (0.4 + rnd() * 0.5), s * (0.8 + rnd()), x, below + s * 0.2, -1 - rnd() * 22, rnd() < 0.5 ? CONCRETE : CONCRETE_DARK, rnd() * 0.8, rnd() * 3, rnd() * 0.8);
    }
    // --- A lamp post snapped at its foot, leaning out over the gap with its lamp hanging by its cable.
    {
      const side = rnd() < 0.5 ? -1 : 1;
      const foot = new THREE.Vector3(side * (half - 0.2), 0, 0.6);
      const top = foot.clone().add(new THREE.Vector3(-side * 1.6, 4.6, -4.2));
      lit.rod(foot, top, 0.18, STEEL);
      const lamp = top.clone().add(new THREE.Vector3(0, -3.2, -0.4));
      lit.rod(top, lamp, 0.03, CABLE);
      lit.box(0.5, 0.22, 0.9, lamp.x, lamp.y - 0.1, lamp.z, STEEL, 0.5, 0.3, 0.2);
      glow.box(0.42, 0.06, 0.75, lamp.x, lamp.y - 0.22, lamp.z, [1.6, 0, 1.0], 0.5, 0.3, 0.2, [rnd(), FLICKER]);
    }
    // --- Festoon lights strung across the deck, snapped, hanging down over the edge in strands.
    for (let s = 0; s < 3; s++) {
      const x0 = -half + width * ((s + 0.5 + (rnd() - 0.5) * 0.4) / 3);
      const col = Math.min(cols - 1, Math.max(0, Math.floor(((x0 + half) / width) * cols)));
      const lip = new THREE.Vector3(x0, -0.1, -fronts[col] + 0.1);
      const drop = 3 + rnd() * 4;
      let prev = lip;
      const bulbs = 5 + Math.floor(rnd() * 3);
      for (let b = 1; b <= bulbs; b++) {
        const t = b / bulbs;
        const p2 = lip.clone().add(new THREE.Vector3(Math.sin(t * 3 + s) * 0.25, -drop * t, -0.25 * t));
        lit.rod(prev, p2, 0.025, CABLE);
        glow.box(0.12, 0.16, 0.12, p2.x, p2.y - 0.08, p2.z, b % 2 ? [1.2, 0, 1.0] : [0, 1.0, 0.9], 0, 0, 0, [rnd(), rnd() < 0.4 ? FLICKER : STEADY]);
        prev = p2;
      }
    }
    // --- A broken light strip along the lip, tracing the ragged edge: most of it still lit, some failing, a few gone.
    for (let i = 0; i < cols; i++) {
      const r = rnd();
      if (r < 0.12) continue;
      const x = -half + (i + 0.5) * colW;
      glow.box(colW * 0.86, 0.1, 0.1, x, -0.1, -fronts[i] + 0.1, [2.4, 0.3, 1.5], 0, 0, 0, [rnd(), r < 0.4 ? FLICKER : PULSE]);
    }

    // --- The approach: beacons on posts along both sides, chasing toward the edge (only past the fork:
    // before it this is the middle of a wider road).
    const room = p.plan.edge - p.forkD - 8;
    for (let z = BEACON_NEAR; z <= Math.min(BEACON_FAR, room); z += BEACON_STEP) {
      for (const side of [-1, 1]) {
        const x = side * (half + 0.15);
        lit.box(0.14, 1.4, 0.14, x, 0.7, z, STEEL);
        // The chase runs toward the edge: the further back, the earlier in the cycle.
        glow.box(0.42, 0.34, 0.42, x, 1.58, z, [2.2, 0.35, 1.6], 0, 0, 0, [(z / BEACON_STEP) * 0.11, CHASE]);
      }
      // A worn white line of reflective studs across the lanes nearest the edge.
      if (z <= 40) for (let k = 0; k < lanes * 3; k++) glow.box(0.18, 0.03, 0.18, -half + SHOULDER + (k + 0.5) * (this.laneWidth / 3), 0.02, z, [0, 0.8, 0.5], 0, 0, 0, [z * 0.02, PULSE]);
    }
    // --- The sign gantry.
    const signZ = Math.max(18, Math.min(SIGN_BEFORE, room - 4));
    for (const side of [-1, 1]) lit.box(0.3, GANTRY_HEIGHT + 0.4, 0.3, side * (half + 0.4), (GANTRY_HEIGHT + 0.4) / 2, signZ, STEEL);
    lit.box(width + 1.1, 0.35, 0.35, 0, GANTRY_HEIGHT + 0.25, signZ, STEEL);
    lit.box(4.9, 2.5, 0.25, 0, GANTRY_HEIGHT - 1.3, signZ - 0.15, CABLE);
    glow.sign(4.6, 2.3, 0, GANTRY_HEIGHT - 1.3, signZ, [1.5, 1.2, 1.0], [0, STEADY]);
    // Two lamps on top of the gantry, flashing in turn.
    for (const side of [-1, 1]) glow.box(0.36, 0.36, 0.36, side * 1.9, GANTRY_HEIGHT + 0.6, signZ, [2.0, 0, 1.6], 0, 0, 0, [side < 0 ? 0 : 0.5, CHASE]);

    return [lit.build(), glow.build()];
  }

  /** The far side of the span (farStubGeometry). */
  private buildFar(width: number, seed: number, belowLeft: number, belowRight: number): void {
    this.swap(this.farMesh, farStubGeometry(this.laneWidth, width, seed, belowLeft, belowRight));
  }

  private swap(mesh: THREE.Mesh, g: THREE.BufferGeometry | null): void {
    if (mesh.geometry.attributes.position) mesh.geometry.dispose();
    mesh.geometry = g ?? new THREE.BufferGeometry();
  }

  /** Draw the drop in view, if any. `time` runs the beacons and the failing lights. */
  update(p: DropPlace | null, dt: number): void {
    this.time.value += dt;
    const show = !!p && p.plan.morph > 0;
    this.near.visible = show;
    this.shine.visible = show;
    this.farMesh.visible = show && !!p?.far;
    if (!p || !show) return;
    if (p.forkD !== this.key) {
      const t0 = perfStart();
      quietly(() => this.build(p));
      perfEnd(t0, 'broken deck built');
      this.key = p.forkD;
      this.farKey = '';
    }
    if (p.far) {
      const { width, below, x } = p.far;
      // Built with its piers outside the road below: rebuilt only if that or its width changes.
      const left = below.left - x;
      const right = below.right - x;
      const key = `${width.toFixed(2)}:${left.toFixed(2)}:${right.toFixed(2)}`;
      if (key !== this.farKey) {
        quietly(() => this.buildFar(width, p.forkD, left, right));
        this.farKey = key;
      }
    }
    this.near.position.set(p.x, p.y, p.z);
    this.shine.position.set(p.x, p.y, p.z);
    if (p.far) this.farMesh.position.set(p.far.x, p.far.y, p.far.z);
    this.warm.value.copy(live.sodium.color);
    this.cool.value.setRGB(1.6, 1.6, 1.7);
    this.through.value = THROUGH_FOG * p.plan.morph;
  }
}

/**
 * The far side of a broken span: a deck broken off toward the bikes. Local frame: its break at z = 0, the road beyond
 * toward -z, the deck's top at y = 0. `belowLeft` and `belowRight`: the edges of the lanes of the road below, in that
 * frame (its piers stand clear of them); `height`: how far below the ground or that road is. Also the crumbled start of
 * a joining road in the open (world.ts, curveAway.ts).
 */
export function farStubGeometry(laneWidth: number, width: number, seed: number, belowLeft: number, belowRight: number, height = LEVEL_HEIGHT): THREE.BufferGeometry | null {
  const rnd = seeded(seed + 0.5);
  const lit = new Parts(false);
  const half = width / 2;
  const cols = Math.max(4, Math.round(width / 0.7));
  const colW = width / cols;
  for (let i = 0; i < cols; i++) {
    const x = -half + (i + 0.5) * colW;
    const reach = 0.3 + rnd() * 3.5;
    const len = SLAB_BACK + reach;
    lit.box(colW + 0.02, 0.06, len, x, 0, -SLAB_BACK + len / 2, ASPHALT);
    lit.box(colW + 0.02, SLAB, len - 0.3 - rnd() * 0.8, x, -0.03 - SLAB / 2, -SLAB_BACK + len / 2 - 0.4, rnd() < 0.5 ? CONCRETE : CONCRETE_DARK);
    if (rnd() < 0.7) {
      const start = new THREE.Vector3(x + (rnd() - 0.5) * colW, -0.3 - rnd() * 1.0, reach);
      const end = start.clone().add(new THREE.Vector3((rnd() - 0.5) * 0.4, -0.5 - rnd() * 1.4, 0.6 + rnd() * 1.6));
      lit.rod(start, end, 0.05, RUST);
    }
  }
  const girders = Math.max(2, Math.round(width / (1.5 * laneWidth)));
  for (let i = 0; i < girders; i++) lit.box(1.1, 2.4, 20, -half + width * ((i + 0.5) / girders), -SLAB - 1.2, -10 - rnd() * 1.5, STEEL);
  // Its piers stand clear of the road below (never in its lanes, where the rules' things run), beyond its barriers,
  // as a frame straddling it: a crossbeam under the girders from one to the other.
  const legH = height - SLAB - 2.4;
  const legL = Math.min(-half + 1.1, belowLeft - PIER_CLEAR);
  const legR = Math.max(half - 1.1, belowRight + PIER_CLEAR);
  for (const x of [legL, legR]) lit.box(1.6, legH, 1.6, x, -height + legH / 2, -12, CONCRETE);
  lit.box(legR - legL + 1.6, 0.9, 1.8, (legL + legR) / 2, -SLAB - 2.4 - 0.45, -12, CONCRETE_DARK);
  return lit.build();
}
