/**
 * caves.html: the caves of hyperspace's ground level on a page of their own (Ed, 2026-12-22), to judge before they go into the
 * game. Not linked from it. The rock is the game's to be (src/render/caves.ts); the roads are laid in space by maps.ts with the
 * game's own shapes, and drawn with its deck; the mountains, trees and crystals are the game's. The sky, the riders
 * and the white scoring arches are stand-ins, for size and for telling rock arches from them.
 *
 * Address extras: ?ride=<preset id>, ?d= (metres along), ?still (no time passing: for frames), ?seed=, ?speed=, ?depth=, ?bare (no buttons), ?stats.
 */
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { CAVE_BUILT, CAVE_FILLS, CAVE_LOOK, Caves, type CaveFill } from '../render/caves';
import { TILE } from '../render/caveMesh';
import { CAVE_CLEAR, CAVE_KINDS, CAVE_REACH, caveBow, caveHash, CaveRock, CAVES, kindAt, smooth, STATION, type CaveKind, type CaveRoad, type CaveSettings, type CaveShape } from '../render/caveRock';
import { tame, type RGB } from '../render/caveColours';
import { flightOver, MIDDLE_UP } from '../render/caveRoads';
import { currentPalette, drift, forceBlend, liveColorVersion, setPalette } from '../render/colors';
import { PALETTES } from '../render/palettes';
import { buildTree } from '../render/crystalTree';
import { CrystalMesh, GLASS_DEFAULTS, makeCrystalMaterial, ringColours, setColours, setGlass, treeGeometry } from '../render/crystals';
import { groveKnobs } from '../render/grove';
import { DECK_FRAG } from '../render/levelDeck';
import { LEVEL_LOOK } from '../render/levelLook';
import { NO_REFLECT } from '../render/world';
import { ZetaRange } from '../render/zetaRange';
import { buildMap, KIND_NAMES, LANE, PRESETS, type CaveMap } from './maps';

const $ = (id: string) => document.getElementById(id)!;
const Q = new URLSearchParams(location.search);
const STILL = Q.has('still');
const num = (k: string, or: number) => (Q.has(k) && Number.isFinite(+Q.get(k)!) ? +Q.get(k)! : or);
if (Q.has('bare')) document.body.classList.add('bare');

const settings: CaveSettings = structuredClone(CAVES);
settings.depth = num('depth', settings.depth);
const seed = num('seed', 3);
let speed = num('speed', 120);
if (CAVE_FILLS.includes(Q.get('fill') as CaveFill)) CAVE_LOOK.fill = Q.get('fill') as CaveFill;
/** seconds a step of the page's own drift takes (the game's: about a minute) */
const DRIFT_STEP = 20;
let drifting = Q.get('palette') === 'drift';
setPalette(PALETTES.some((p) => p.id === Q.get('palette')) ? Q.get('palette')! : 'ink');
// (?palette=ink,steel,0.5: held part way between two)
if (Q.get('palette')?.includes(',')) { const [a, b, w] = Q.get('palette')!.split(','); forceBlend(a, b, +w); }

// --- The picture ------------------------------------------------------------------------------------------------------

const renderer = new THREE.WebGLRenderer({ canvas: $('view') as HTMLCanvasElement, antialias: false, powerPreference: 'high-performance' });
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(75, 1, 0.5, 9000);
camera.layers.enable(NO_REFLECT);
const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType, samples: 4 }));
composer.addPass(new RenderPass(scene, camera));
composer.addPass(new UnrealBloomPass(new THREE.Vector2(256, 256), 0.42, 0.5, 1));
composer.addPass(new OutputPass());

/** the sky, a stand-in: the sketch's violet, and stars */
const sky = new THREE.Mesh(new THREE.SphereGeometry(7000, 24, 16), new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false,
  vertexShader: 'varying vec3 vP; void main() { vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `varying vec3 vP;
    float h(vec3 p) { return fract(sin(dot(p, vec3(12.99, 78.23, 37.72))) * 43758.55); }
    void main() {
      vec3 d = normalize(vP);
      vec3 col = mix(vec3(0.062, 0.021, 0.20), vec3(0.008, 0.005, 0.043), smoothstep(-0.02, 0.6, d.y));
      vec3 q = d * 90.0, c = floor(q);
      float r = h(c);
      vec3 at = c + 0.3 + 0.4 * vec3(h(c + 1.0), h(c + 2.0), h(c + 3.0));
      col += vec3(0.7, 0.68, 0.95) * step(0.93, r) * smoothstep(0.09, 0.02, length(q - at)) * (0.3 + 0.7 * h(c + 5.0));
      // (nothing but dark under the horizon, which is level whatever the road does)
      gl_FragColor = vec4(d.y < 0.0 ? vec3(0.0012, 0.0011, 0.003) : col, 1.0);
    }`,
}));
sky.renderOrder = -20;
const range = new ZetaRange();
const far = new THREE.Group();
far.add(sky, range.mesh);
const caves = new Caves();
scene.add(far, caves.group);

// --- The roads: the game's deck, laid along the map ---------------------------------------------------------------------

const deckMaterial = new THREE.ShaderMaterial({
  vertexShader: `attribute float aSide, aHalf, aAlong; attribute vec4 aBody, aEdge;
    varying float vSide, vHalf, vAhead, vAlong, vSolid; varying vec4 vBody, vEdge; varying vec3 vView;
    void main() { vSolid = 1.0; vSide = aSide; vHalf = aHalf; vBody = aBody; vEdge = aEdge; vAlong = aAlong;
      vec4 mv = modelViewMatrix * vec4(position, 1.0); vAhead = -mv.z; vView = mv.xyz;
      // (its depth a little nearer than it is, five hundredths of a metre in 25, so that it lies over the rock's flat facets)
      gl_Position = projectionMatrix * vec4(mv.xyz * 0.998, 1.0); }`,
  // (its ribs by the distance along the road rather than from the bikes; and dots between the lanes, for the game's rowLanes.ts)
  fragmentShader: DECK_FRAG.replace('void main() {', 'varying float vAlong;\nvoid main() {').replace('float a = vAhead + uDist;', 'float a = vAlong + uDist;')
    .replace('float far =', `vec2 dot2 = vec2((fract((vSide * vHalf + vHalf) / ${LANE.toFixed(1)} + 0.5) - 0.5) * ${LANE.toFixed(1)}, (fract(vAlong / 6.0) - 0.5) * 6.0);
  float dots = (1.0 - smoothstep(0.1, 0.1 + 1.5 * px, abs(dot2.x))) * (1.0 - smoothstep(0.5, 0.5 + fa, abs(dot2.y))) * step(1.0, e) * (1.0 - smoothstep(1.5, 5.0, fa));
  col += vEdge.rgb * dots * 0.9;
  float far =`),
  uniforms: { uDist: { value: 0 }, uGround: { value: 0 }, uGlass: { value: 0 } }, transparent: true, depthWrite: true, side: THREE.DoubleSide,
});
const deck = new THREE.Mesh(new THREE.BufferGeometry(), deckMaterial);
deck.frustumCulled = false;
deck.renderOrder = 1.5;
scene.add(deck);

/** the place of a point on a road: s metres along it, u across, up over its surface; and its heading there */
function place(r: CaveRoad, s: number, u: number, up: number, out: THREE.Vector3): number {
  const f = Math.max(0, Math.min(r.x.length - 1.0001, s / STATION)), i = Math.floor(f), t = f - i;
  const of = (a: Float64Array) => a[i] + (a[i + 1] - a[i]) * t;
  const h = of(r.heading), off = u - (of(r.left) + of(r.right)) / 2;
  out.set(of(r.x) + u * Math.cos(h), of(r.y) + of(r.bow) * caveBow(off) + 26 * Math.tanh(off / 26) * of(r.bank) + up, of(r.z) + u * Math.sin(h));
  return h;
}

/** where a road's deck has its rows, metres along, and whether each ends a stretch */
function rowsOf(r: CaveRoad): [number, boolean][] {
  const L = (r.x.length - 1) * STATION, out: [number, boolean][] = [];
  const run = (a: number, b: number) => { for (let s = a; s < b; s = Math.floor(s / STATION + 1.0001) * STATION) out.push([s, false]); out.push([b, true]); };
  if (r.gap) { run(0, r.gap.from); run(r.gap.to, L); } else run(0, L);
  return out;
}

function layDeck(m: CaveMap): void {
  const N = 9; // points across: the half-pipe's curve
  const pos: number[] = [], side: number[] = [], half: number[] = [], along: number[] = [], body: number[] = [], edge: number[] = [], idx: number[] = [];
  const v = new THREE.Vector3();
  const [g, mid, top] = LEVEL_LOOK;
  // (a row at each lip of a gap, so that the road ends just there, and none between)
  for (const r of m.roads) if (!r.bare) for (const [s, end] of rowsOf(r)) {
    const i = Math.min(r.x.length - 1, Math.round(s / STATION));
    const up = smooth(-settings.depth, MIDDLE_UP, r.y[i]), high = smooth(20, 130, r.y[i]);
    const last = end;
    for (let k = 0; k < N; k++) {
      const q = (k / (N - 1)) * 2 - 1, w = (r.right[i] - r.left[i]) / 2;
      place(r, s, (r.left[i] + r.right[i]) / 2 + q * w, 0, v);
      const n = pos.length / 3;
      pos.push(v.x, v.y, v.z);
      side.push(q);
      half.push(w);
      along.push(r.d + s);
      const mix3 = (k: 'body' | 'edge', c: number) => { const low = g[k][c] + (mid[k][c] - g[k][c]) * up; return low + (top[k][c] - low) * high; };
      for (let c = 0; c < 3; c++) body.push(mix3('body', c));
      body.push(1 + (top.cover - 1) * high);
      for (let c = 0; c < 3; c++) edge.push(mix3('edge', c));
      // (a branch not taken on the surface fades out at its end; the ends below are behind rock)
      const left = (r.x.length - 1 - i) * STATION;
      edge.push(m.route.includes(r) || r.into || r.y[r.y.length - 1] < 0 ? 1 : Math.min(1, left / 200));
      if (k < N - 1 && !last) idx.push(n, n + 1, n + N, n + 1, n + N + 1, n + N);
    }
  }
  const b = new THREE.BufferGeometry();
  const set = (name: string, a: number[], size: number) => b.setAttribute(name, new THREE.Float32BufferAttribute(a, size));
  set('position', pos, 3); set('aSide', side, 1); set('aHalf', half, 1); set('aAlong', along, 1); set('aBody', body, 4); set('aEdge', edge, 4);
  b.setIndex(idx);
  deck.geometry.dispose();
  deck.geometry = b;
}

// --- What stands about: the game's crystals and trees, scoring arches, riders -----------------------------------------------

const glass = makeCrystalMaterial();
setGlass(glass, { ...GLASS_DEFAULTS, ior: 1.61, facetShift: 1, reflect: 0.5, through: 0.35, edge: 0.25, body: 0.59, tipGlow: 1.25, growGlow: 0, drift: 0.235, bright: 0.7 });
/** the roof's crystals: the same glass, quieter, and only in the palette's colours, none of them near the hazard's red */
const roofGlass = makeCrystalMaterial();
setGlass(roofGlass, { ...GLASS_DEFAULTS, ior: 1.61, facetShift: 0.5, reflect: 0.35, through: 0.3, edge: 0.2, body: 0.59, tipGlow: 0.25, growGlow: 0, drift: 0.05, bright: 0.42 });
roofGlass.uniforms.uFogNear.value = 350;
roofGlass.uniforms.uFogFar.value = 850;
/** a screen colour, kept off red */
const unred = (hex: string): string => { const c = new THREE.Color(hex), l = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b; const [r, g, b] = tame([c.r, c.g, c.b] as RGB, Math.min(0.3, l)); return `#${new THREE.Color(r, g, b).getHexString()}`; };
let coloured = -1;
/** the page's own things in the palette as it is now */
function recolour(): void {
  if (coloured === liveColorVersion()) return;
  coloured = liveColorVersion();
  setColours(glass, ringColours(currentPalette(), 'spectral'), currentPalette().sky[3], currentPalette().sky[5]);
  setColours(roofGlass, ringColours(currentPalette(), 'palette').map(unred), unred(currentPalette().sky[3]), unred(currentPalette().sky[4]));
}
glass.uniforms.uFogNear.value = 500;
glass.uniforms.uFogFar.value = 1000;
/** the game's crystals (grove.ts): by how many lanes wide, two of each */
const CRYSTALS = [2, 3, 4].map((lanes) => [0, 1].map((i) => treeGeometry(buildTree({ seed: 11 + i + lanes * 4, levels: 1, height: groveKnobs.clusterHigh, cluster: (groveKnobs.clusterFill * lanes * LANE) / 2, lanes }))));
/** ...and hanging from a roof, points down */
const HANGING = [0, 1, 2, 3].map((i) => treeGeometry(buildTree({ seed: 71 + i, levels: 1, height: groveKnobs.clusterHigh * (0.8 + 0.25 * i), cluster: 3.4 + i, lanes: 2 + (i % 2), down: true })));
const TREES = [0, 1, 2, 3].map((i) => treeGeometry(buildTree({ seed: 40 + i, levels: 5, height: 30, bushy: 0.7, lift: 0.4, spread: 0.8, width: 2.4, girth: 0.05 })));
const stands = new THREE.Group();
scene.add(stands);
/** `tree`: its glass, where it grows as the riders come */
interface Thing { mesh: THREE.Object3D; x: number; z: number; tree?: CrystalMesh }
let things: Thing[] = [];
const archMaterial = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.8, 0.82, 0.85), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
/** the seconds of riding before an arch its count-in shapes stand over (rings.ts) */
const COUNT_IN = 2.25;

function standThings(m: CaveMap, rock: CaveRock): void {
  stands.clear();
  things = [];
  const v = new THREE.Vector3();
  const put = (o: THREE.Object3D, tree?: CrystalMesh) => { stands.add(o); things.push({ mesh: o, x: o.position.x, z: o.position.z, tree }); };
  let n = 0;
  for (const st of m.stands) {
    if (st.what === 'crystals') {
      const h = place(st.road, st.s, st.u, 0, v);
      const c = new CrystalMesh(glass, CRYSTALS[st.lanes - 2][n++ % 2]);
      c.grow = 1;
      c.filmShift = caveHash(seed, n) * 0.5;
      // (standing on the rock where it is beside the road)
      const floor = rock.floorAt(v.x, v.z, v.y + 5);
      c.mesh.position.set(v.x, Number.isNaN(floor) ? v.y : floor, v.z);
      c.mesh.rotation.y = -h;
      put(c.mesh, c);
      continue;
    }
    const R = 1.0607 * (st.lanes * LANE) / 2;
    for (let i = 0; i < st.lanes; i++) {
      const s = st.s - (i * COUNT_IN * 120) / st.lanes;
      if (s < 0) break;
      const sides = i ? Math.max(3, 9 - i) : 72;
      const h = place(st.road, s, st.u, R / 3, v);
      // (cut off at the road, as the game's are)
      const from = Math.asin(-1 / 3), ring = i ? new THREE.RingGeometry(R * 0.985, R, sides, 1, Math.PI / 2) : new THREE.RingGeometry(R * 0.965, R, sides, 1, from, Math.PI - 2 * from);
      const a = new THREE.Mesh(ring, archMaterial);
      a.position.copy(v);
      a.rotation.y = -h;
      put(a);
    }
  }
  // In a vast cavern crystals stand far out on its floor too, smaller and smaller: they tell how far it goes.
  for (const r of m.roads) if (!r.bare) for (let s = 30; s < (r.x.length - 1) * STATION; s += 52) {
    const D = r.d + s, [a, b, k] = kindAt(settings, seed, D), kind = settings.kinds[k < 0.5 ? a : b];
    if (r.y[Math.round(s / STATION)] > -100) continue;
    for (const side of [-1, 1]) {
      const room = side < 0 ? kind.left : kind.right, h = caveHash(seed + 20 + side, Math.round(D));
      if (room < 150) continue;
      const u = side * (45 + 150 * h);
      place(r, s, u, 0, v);
      const floor = rock.floorAt(v.x, v.z, v.y + 14);
      if (Number.isNaN(floor)) continue;
      const c = new CrystalMesh(glass, CRYSTALS[Math.floor(h * 97) % 3][Math.floor(h * 31) % 2]);
      c.grow = 1;
      c.filmShift = h;
      c.dim = 0.75;
      c.mesh.position.set(v.x, floor, v.z);
      c.mesh.rotation.y = h * 50;
      put(c.mesh, c);
    }
  }
  // Crystals from a cave's roof (Ed, 2026-12-22: "(decorative) crystals will also grow from cavern ceilings"): where it is
  // closed, their points never lower than the way kept clear over the road.
  for (const r of m.roads) if (!r.bare) for (let s = 24; s < (r.x.length - 1) * STATION; s += 38) {
    const i = Math.round(s / STATION), h = caveHash(seed + 60, Math.round(r.d + s) + r.id * 7);
    if (r.y[i] > -45 || h < 0.35) continue;
    const u = (caveHash(seed + 61, Math.round(r.d + s) + r.id) - 0.5) * 2 * 62, turn = place(r, s, u, 0, v);
    const roof = rock.roofAt(v.x, v.z, v.y + CAVE_CLEAR.up + 1), g = Math.floor(h * 71) % HANGING.length, long = groveKnobs.clusterHigh * (0.8 + 0.25 * g) * 1.25;
    if (Number.isNaN(roof) || roof - long < v.y + CAVE_CLEAR.up) continue;
    const c = new CrystalMesh(roofGlass, HANGING[g]);
    c.filmShift = h * 0.4;
    c.dim = 0.7;
    c.tips = 0.3;
    c.mesh.position.set(v.x, roof + 0.8, v.z);
    c.mesh.rotation.y = -turn + h * 9;
    c.mesh.name = 'roof crystals';
    put(c.mesh, c);
  }
  // Trees on the ground up at the middle's height, wherever there is ground for one.
  const seen = new Set<string>();
  for (const r of m.roads) for (let i = 0; i < r.x.length; i += 12) for (let k = -5; k <= 5; k++) {
    if (r.bare) continue;
    const cx = Math.round((r.x[i] + k * 45) / 45), cz = Math.round(r.z[i] / 45), key = `${cx},${cz}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const id = cx * 7919 + cz;
    if (caveHash(seed + 9, id) > 0.42) continue;
    const x = (cx + 0.7 * (caveHash(seed + 10, id) - 0.5)) * 45, z = (cz + 0.7 * (caveHash(seed + 11, id) - 0.5)) * 45;
    const ground = [[0, 0], [5, 0], [-5, 0], [0, 5], [0, -5]].every(([a, b]) => rock.field(rock.column(x + a, z + b), x + a, 0, z + b) > 9);
    const clear = m.roads.every((o) => { const p = CaveRock.place(o, x, z); if (!p) return true; const j = Math.round(p.s / STATION); return o.bare || o.y[j] < -25 || o.y[j] > 100 || p.u < o.left[j] - 14 || p.u > o.right[j] + 14; });
    if (!ground || !clear) continue;
    const t = new CrystalMesh(glass, TREES[Math.abs(id) % TREES.length]);
    t.grow = 1;
    t.filmShift = caveHash(seed + 12, id);
    t.mesh.position.set(x, rock.land(x, z) - 0.2, z);
    t.mesh.rotation.y = caveHash(seed + 13, id) * 6.28;
    t.mesh.scale.setScalar(0.8 + 0.5 * caveHash(seed + 14, id));
    put(t.mesh);
  }
}

const riders = new THREE.Group();
{
  const dark = new THREE.MeshBasicMaterial({ color: 0x0a0a14 });
  const body = new THREE.CapsuleGeometry(0.28, 0.75, 4, 8), wheel = new THREE.CapsuleGeometry(0.14, 1.5, 4, 8);
  const tail = new THREE.PlaneGeometry(0.34, 0.1);
  [0xff4060, 0xffb030, 0x40e0ff, 0x9060ff].forEach((c, i) => {
    const g = new THREE.Group();
    const b = new THREE.Mesh(body, dark);
    b.position.set(0, 1.45, 0);
    b.rotation.x = -0.5;
    const w = new THREE.Mesh(wheel, dark);
    w.position.y = 0.5;
    w.rotation.x = Math.PI / 2;
    const t = new THREE.Mesh(tail, new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(2.2) }));
    t.position.set(0, 0.95, 0.95);
    g.add(b, w, t);
    g.position.x = (i - 1.5) * LANE;
    riders.add(g);
  });
  scene.add(riders);
}

// --- Riding ------------------------------------------------------------------------------------------------------------

let preset = PRESETS.find((p) => p.id === Q.get('ride')) ?? PRESETS[0];
let map: CaveMap;
let rock: CaveRock;
let length = 0;
let d = 0;
let across = 0;
let riding = !STILL;
/** the roads laid with the rock so far, and those not yet: each laid before it could be seen, forgotten once behind */
let ahead: CaveRoad[] = [];
let laid: CaveRoad[] = [];
const LAY = CAVE_BUILT + CAVE_REACH + 2 * TILE;

function begin(at: number): void {
  map = buildMap(preset.legs, settings.depth, seed);
  settings.plan = map.plan;
  rock = new CaveRock(settings, seed, map.roads);
  const end = map.route[map.route.length - 1];
  length = end.d + (end.x.length - 1) * STATION - 1000;
  if (map.leaps.length && preset.id !== 'all') speed = map.leaps[0].speed;
  layDeck(map);
  standThings(map, rock);
  rideFrom(at);
}
function rideFrom(at: number): void {
  d = at;
  caves.start(settings, seed);
  ahead = [...map.roads];
  laid = [];
  across = NaN;
  layRoads();
}
function layRoads(): void {
  // (the rules' distance along: near enough the metres ahead, on roads that do not turn back)
  ahead = ahead.filter((r) => { if (r.d > d + LAY) return true; laid.push(r); caves.lay(r); return false; });
  laid = laid.filter((r) => { if (r.d + (r.x.length - 1) * STATION > d - LAY / 2) return true; caves.forget(r.id); return false; });
}

const P = new THREE.Vector3(), A = new THREE.Vector3(), V = new THREE.Vector3();
const roadAt = (D: number): CaveRoad => { for (const r of map.route) if (D < r.d + (r.x.length - 1) * STATION) return r; return map.route[map.route.length - 1]; };
/** the middle of the road ridden at D */
function middle(D: number, up: number, out: THREE.Vector3, off = 0): number {
  const r = roadAt(D), s = Math.max(0, D - r.d), i = Math.min(r.x.length - 1, Math.round(s / STATION));
  return place(r, s, (r.left[i] + r.right[i]) / 2 + off, up + flight(r, s), out);
}
/** how high over the road's line the bikes are, s metres along it: in the air over a gap (the flight it was made for, whatever they ride at) */
function flight(r: CaveRoad, s: number): number {
  if (!r.gap || s <= r.gap.from || s >= r.gap.to) return 0;
  const l = map.leaps.find((x) => x.road === r)!;
  return flightOver(l.speed, l.to - l.from).up(s - l.from);
}

function look(dt: number): void {
  // (over a divide the riders go over from the whole road's middle to their half's)
  const r = roadAt(d), i = Math.min(r.x.length - 1, Math.round((d - r.d) / STATION));
  let to = (r.left[i] + r.right[i]) / 2;
  // (towards the half to be ridden, coming up to a divide)
  const next = map.route[map.route.indexOf(r) + 1];
  const left = r.d + (r.x.length - 1) * STATION - d;
  if (next?.from && left < 260) to += ((next.left[0] + next.right[0]) / 2 - to) * smooth(260, 60, left);
  if (Number.isNaN(across) || STILL) across = to;
  across += (to - across) * (1 - Math.exp(-dt * 3));
  const h = place(r, d - r.d, across, flight(r, d - r.d), P);
  riders.position.copy(P);
  riders.rotation.y = -h;
  const tall = camera.aspect < 0.8 ? 1 : 0;
  const slope = (middle(d + 20, 0, A), middle(d - 14, 0, V), (A.y - V.y) / 34);
  riders.rotation.x = Math.atan(slope);
  camera.position.set(P.x - Math.sin(h) * 13, P.y + (tall ? 6.4 : 5.6) - slope * 13, P.z + Math.cos(h) * 13);
  // looking along the road, a little into its bends
  middle(d + 70, 0, A);
  const turn = Math.atan2(A.x - P.x, -(A.z - P.z));
  const yaw = h + (turn - h) * 0.5;
  camera.lookAt(camera.position.x + Math.sin(yaw) * 40, camera.position.y - 3.2 + slope * 30, camera.position.z - Math.cos(yaw) * 40);
  camera.fov = tall ? 92 : 74;
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
  far.position.copy(camera.position);
  // (the mountains' feet at the horizon, which is level with the camera: a backdrop placed by the camera alone)
  range.mesh.position.y = -35;
  recolour();
  range.update(d, 1);
  glass.uniforms.uTime.value += dt;
  roofGlass.uniforms.uTime.value += dt;
  for (const t of things) {
    const x = t.x - camera.position.x, z = t.z - camera.position.z, on = x * Math.sin(yaw) - z * Math.cos(yaw);
    t.mesh.visible = on > -60 && x * x + z * z < 810000;
    // (grown as the trees are: from 650 m off to 90, a few points after others)
    if (t.tree) { t.tree.grow = Math.max(0, Math.min(1, (650 - on) / 560)); t.mesh.visible &&= t.tree.grow > 0; }
  }
  const px = renderer.domElement.height / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)));
  caves.update(camera.position.x, camera.position.y, camera.position.z, Math.sin(yaw), -Math.cos(yaw), px);
}

function resize(): void {
  const w = innerWidth, h = innerHeight;
  renderer.setPixelRatio(Math.min(num('ratio', matchMedia('(pointer: coarse)').matches ? 1.5 : 2), devicePixelRatio));
  composer.setPixelRatio(renderer.getPixelRatio());
  renderer.setSize(w, h, false);
  composer.setSize(w, h);
  camera.aspect = w / h;
}
addEventListener('resize', resize);

let last = performance.now(), fps = 60, shown = 0;
function frame(now: number): void {
  const gone = (now - last) / 1000, dt = Math.min(0.05, gone);
  last = now;
  fps += (1 / Math.max(0.001, gone) - fps) * 0.05;
  if (drifting) drift.advance(dt, 1, DRIFT_STEP);
  if (riding && shown > 0) d += dt * speed;
  if (d > length) { $('veil').style.opacity = '1'; shown = 0; rideFrom(0); }
  layRoads();
  look(dt);
  composer.render();
  // (nothing is shown before the rock is in)
  if (!shown && caves.whole) { shown = 1; $('veil').style.opacity = '0'; }
  if ((now / 250 | 0) !== ((now - gone * 1000) / 250 | 0)) readout();
}

// --- Buttons, sliders, Copy settings --------------------------------------------------------------------------------------

const kindNow = (): CaveKind => { const [a, b, k] = kindAt(settings, seed, d); return k < 0.5 ? a : b; };
function readout(): void {
  if (Q.has('stats')) {
    const s = caves.stats;
    $('stats').textContent = `${fps.toFixed(0)} fps   ${s.tiles} pieces, ${(s.triangles / 1000).toFixed(0)}k triangles\n${s.built} built, ${(s.ms / Math.max(1, s.built)).toFixed(1)} ms each, ${s.slowest.toFixed(0)} most${s.full ? `   FULL ${s.full}` : ''}`;
  }
  if (!($('sliders') as HTMLElement).hidden) showSliders();
}

const button = (row: string, text: string, on: (b: HTMLButtonElement) => void) => {
  const b = document.createElement('button');
  b.textContent = text;
  b.onclick = () => on(b);
  $(row).append(b);
  return b;
};
const FILL_NAMES: Record<CaveFill, string> = { strata: 'Layers in the rock', bands: 'Bands round the road', lines: 'Lines' };
const fills: CaveFill[] = ['strata', 'bands', 'lines'];
const fillButtons = fills.map((f) => button('looks', FILL_NAMES[f], () => { CAVE_LOOK.fill = f; press(); }));
const paletteButtons = PALETTES.map((p) => button('looks', p.name, () => { drifting = false; setPalette(p.id); press(); }));
const driftButton = button('looks', 'Drift through them', () => { drifting = !drifting; press(); });
const presetButtons = PRESETS.map((p) => button('presets', p.name, () => { preset = p; $('veil').style.opacity = '1'; shown = 0; begin(0); press(); }));
function press(): void {
  fillButtons.forEach((b, i) => b.setAttribute('aria-pressed', String(fills[i] === CAVE_LOOK.fill)));
  paletteButtons.forEach((b, i) => b.setAttribute('aria-pressed', String(!drifting && PALETTES[i] === currentPalette())));
  driftButton.setAttribute('aria-pressed', String(drifting));
  presetButtons.forEach((b, i) => b.setAttribute('aria-pressed', String(PRESETS[i] === preset)));
  presetButtons[PRESETS.indexOf(preset)].scrollIntoView({ block: 'nearest', inline: 'center' });
}
button('tools', 'Stop', (b) => { riding = !riding; b.textContent = riding ? 'Stop' : 'Ride'; });
button('tools', 'Back 200 m', () => { shown = 0; rideFrom(Math.max(0, d - 200)); });
const sliderButton = button('tools', 'Sliders', (b) => { const s = $('sliders') as HTMLElement; s.hidden = !s.hidden; b.setAttribute('aria-pressed', String(!s.hidden)); showSliders(); });
sliderButton.setAttribute('aria-pressed', 'false');
button('tools', 'Copy settings', async (b) => {
  const text = settingsText();
  try { await navigator.clipboard.writeText(text); b.textContent = 'Copied'; } catch {
    // (refused, as in a hosted page on a phone: shown, to copy by hand)
    ($('sliders') as HTMLElement).hidden = false;
    box.hidden = false;
    box.value = text;
    box.focus();
    box.select();
  }
  setTimeout(() => (b.textContent = 'Copy settings'), 2500);
});
button('tools', 'Hide buttons', () => { document.body.classList.add('bare'); });
$('view').addEventListener('click', () => { if (!Q.has('bare')) document.body.classList.remove('bare'); });

function settingsText(): string {
  const out: Record<string, unknown> = {};
  const round = (v: number) => Math.round(v * 1000) / 1000;
  for (const k of CAVE_KINDS) for (const [f, v] of Object.entries(settings.kinds[k])) if (Math.abs(v - CAVES.kinds[k][f as keyof CaveShape]) > 1e-4) out[`${k}.${f}`] = round(v);
  if (settings.depth !== CAVES.depth) out.depth = round(settings.depth);
  for (const [f, v] of Object.entries(CAVE_LOOK)) if (v !== LOOK0[f as keyof typeof CAVE_LOOK]) out[`look.${f}`] = typeof v === 'number' ? round(v) : v;
  return `Caves, ${preset.name}, ${Math.round(d)} m, ${Math.round(speed)} m/s, ${drifting ? 'drifting' : currentPalette().id}: ${Object.keys(out).length ? JSON.stringify(out) : 'as built'}`;
}
const LOOK0 = { ...CAVE_LOOK };

let rebuild = 0;
/** the rock again with the settings as they are, a moment after the last change */
const again = () => { clearTimeout(rebuild); rebuild = window.setTimeout(() => { begin(d); }, 250); };
const title = document.createElement('p');
$('sliders').append(title);
type Slider = { name: string; lo: number; hi: number; get(): number; set(v: number): void; show?(v: number): string };
const share = (v: number) => `${Math.round(v * 100)}%`;
const metres = (v: number) => `${Math.round(v)} m`;
const shape = (name: string, f: keyof CaveShape, lo: number, hi: number, show: (v: number) => string): Slider => ({ name, lo, hi, show, get: () => settings.kinds[kindNow()][f], set: (v) => { settings.kinds[kindNow()][f] = v; again(); } });
const SLIDERS: Slider[] = [
  shape('Floor on the left', 'left', 15, 235, metres),
  shape('Floor on the right', 'right', 15, 235, metres),
  shape('Roof where closed', 'roof', 0.2, 2.5, share),
  shape('Roof where open', 'open', 0.2, 2.5, share),
  shape('Arch or hole every', 'every', 150, 2000, metres),
  shape('Uneven spacing', 'loose', 0, 0.9, share),
  shape('Length of each', 'long', 30, 250, metres),
  shape('Arch depth', 'pinch', 0, 0.5, share),
  shape('Walls lean out', 'lean', -0.7, 0.6, share),
  shape('Winding', 'sway', 0, 30, metres),
  shape('Swelling walls', 'bulge', 0, 0.4, share),
  shape('Roughness', 'rough', 0, 1.5, share),
  shape('Pillars (how many)', 'pillars', 0, 0.8, share),
  { name: 'Depth of the ground', lo: 50, hi: 180, show: metres, get: () => settings.depth, set: (v) => { settings.depth = v; again(); } },
  { name: 'Layer thickness', lo: 2, hi: 30, show: metres, get: () => CAVE_LOOK.layer, set: (v) => { CAVE_LOOK.layer = v; } },
  { name: 'Rock brightness', lo: 0.2, hi: 2, show: share, get: () => CAVE_LOOK.rock, set: (v) => { CAVE_LOOK.rock = v; } },
  { name: 'Bands or lines', lo: 0, hi: 30, show: (v) => String(Math.round(v)), get: () => CAVE_LOOK.lines, set: (v) => { CAVE_LOOK.lines = Math.round(v); } },
  { name: 'Wall lines', lo: 0, hi: 1.5, show: share, get: () => CAVE_LOOK.line, set: (v) => { CAVE_LOOK.line = v; } },
  { name: 'Opening lines', lo: 0, hi: 1.5, show: share, get: () => CAVE_LOOK.rim, set: (v) => { CAVE_LOOK.rim = v; } },
  { name: 'Speed', lo: 20, hi: 270, show: (v) => `${Math.round(v)} m/s`, get: () => speed, set: (v) => { speed = v; } },
];
const inputs = SLIDERS.map((s) => {
  const l = document.createElement('label'), b = document.createElement('b'), i = document.createElement('input');
  i.type = 'range';
  i.min = String(s.lo);
  i.max = String(s.hi);
  i.step = String((s.hi - s.lo) / 200);
  i.oninput = () => { s.set(+i.value); b.textContent = s.show!(+i.value); };
  l.append(s.name, b, i);
  $('sliders').append(l);
  return { i, b };
});
const box = document.createElement('textarea');
box.readOnly = true;
box.hidden = true;
$('sliders').append(box);
function showSliders(): void {
  title.textContent = `All to the pillars change this kind, ${KIND_NAMES[kindNow()].toLowerCase()}; roof heights are shares of the depth, and over 100% is open sky.`;
  SLIDERS.forEach((s, n) => { const { i, b } = inputs[n]; if (document.activeElement !== i || !i.matches(':active')) i.value = String(s.get()); b.textContent = s.show!(s.get()); });
}

resize();
begin(num('d', 0));
press();
if (!STILL) renderer.setAnimationLoop(frame);

/** What the caves cost here: milliseconds a frame drawn and waited for, with them and without; and the page's own work on them over a real ride, tiles coming and going. */
(window as unknown as { cavesCost: unknown }).cavesCost = async (frames: number, fast = 270) => {
  const gl = renderer.getContext(), px = new Uint8Array(4);
  const time = (on: boolean) => {
    caves.group.visible = on;
    const t0 = performance.now();
    for (let i = 0; i < frames; i++) { composer.render(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); }
    return (performance.now() - t0) / frames;
  };
  time(true);
  const out = { on: time(true), off: time(false), on2: time(true), off2: time(false), update: 0, updateMost: [] as number[], programs: renderer.info.programs!.length, programsAfter: 0 };
  caves.group.visible = true;
  const real = caves.update.bind(caves), took: number[] = [];
  caves.update = (...a: Parameters<typeof real>) => { const t0 = performance.now(); real(...a); took.push(performance.now() - t0); };
  for (let i = 0; i < 900 && d < length; i++) { d += fast / 60; layRoads(); look(1 / 60); await new Promise((r) => setTimeout(r, 3)); }
  delete (caves as unknown as { update?: unknown }).update;
  out.update = took.reduce((x, y) => x + y, 0) / took.length;
  out.updateMost = took.sort((x, y) => y - x).slice(0, 5).map((x) => +x.toFixed(2));
  composer.render();
  out.programsAfter = renderer.info.programs!.length;
  return out;
};

/** For frame scripts: a preset at a place, drawn once the rock there is in; and what it cost. */
(window as unknown as { cavesShot: unknown }).cavesShot = async (id: string, at: number, palette?: string, fill?: CaveFill) => {
  if (fill) CAVE_LOOK.fill = fill;
  if (palette?.includes('>')) { const [a, b, w] = palette.split('>'); forceBlend(a, b, +w); } else if (palette) { forceBlend(null); setPalette(palette); }
  if (id !== preset.id) { preset = PRESETS.find((p) => p.id === id)!; begin(at); } else rideFrom(at);
  do { layRoads(); look(0); await new Promise((r) => setTimeout(r, 4)); } while (!caves.whole);
  look(1 / 60);
  $('veil').style.display = 'none';
  renderer.info.autoReset = false;
  renderer.info.reset();
  composer.render();
  const all = { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles };
  caves.group.visible = false;
  renderer.info.reset();
  composer.render();
  const without = renderer.info.render.calls;
  caves.group.visible = true;
  composer.render();
  return { ...all, cavesCalls: all.calls - without, programs: renderer.info.programs?.length, marks: map.marks.map((m) => [m.leg.leg, m.leg.kind, m.d]), length, ...caves.stats };
};
