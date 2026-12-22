/**
 * clouds.html: the clouds and lightning of hyperspace's sky on a page of their own (Ed, 2026-12-22), to judge before they go into
 * the game. Not linked from it. The clouds, the sky and the lightning are the game's to be (src/render/clouds.ts, cloudSky.ts,
 * lightning.ts), and the caves under them; the roads are laid in space by maps.ts and drawn with the game's deck; mountains,
 * trees and crystals are the game's. The riders and the white scoring arches are stand-ins, for size and to be told from the rest.
 *
 * Address extras: ?clouds=, ?light=, ?ride=, ?level= (0 ground, 1 middle, 2 top), ?palette= (or drift), ?d= (metres along), ?still (no
 * time passing: for frames), ?seed=, ?speed=, ?bare (no buttons), ?stats, ?ratio=.
 */
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { Caves, CAVE_BUILT } from '../render/caves';
import { TILE } from '../render/caveMesh';
import { CAVE_REACH, caveBow, caveHash, CAVES, smooth, STATION, type CaveRoad, type CaveSettings } from '../render/caveRock';
import { CLOUD_LOOK, setLight, SKY_LIGHTS, skyUniforms, updateSky, type SkyLight } from '../render/cloudLight';
import { Clouds } from '../render/clouds';
import { CLOUD_LAY } from '../render/cloudView';
import { CloudSky } from '../render/cloudSky';
import { CLOUDS, type CloudSettings, type Weather } from '../render/cloudSolid';
import { currentPalette, drift, forceBlend, live, liveColorVersion, setPalette } from '../render/colors';
import { buildTree } from '../render/crystalTree';
import { CrystalMesh, GLASS_DEFAULTS, makeCrystalMaterial, ringColours, setColours, setGlass, treeGeometry } from '../render/crystals';
import { DECK_FRAG } from '../render/levelDeck';
import { LEVEL_LOOK } from '../render/levelLook';
import { Lightning, type LaneArc } from '../render/lightning';
import type { StrokeKind } from '../render/lightningPlan';
import { PALETTES } from '../render/palettes';
import { NO_REFLECT } from '../render/world';
import { ZetaRange } from '../render/zetaRange';
import { buildSky, CLOUD_NAMES, LANE, legsOf, LEVEL_UP, RIDE_NAMES, WEATHERS, type Level, type RideId, type SkyMap, type SkyStand } from './maps';

const $ = (id: string) => document.getElementById(id)!;
const Q = new URLSearchParams(location.search);
const STILL = Q.has('still');
const num = (k: string, or: number) => (Q.has(k) && Number.isFinite(+Q.get(k)!) ? +Q.get(k)! : or);
if (Q.has('bare')) document.body.classList.add('bare');

const settings: CloudSettings = structuredClone(CLOUDS);
const seed = num('seed', 3);
let speed = num('speed', 120);
const pick = <T extends string>(k: string, from: readonly T[], or: T): T => (from.includes(Q.get(k) as T) ? (Q.get(k) as T) : or);
const RIDES = Object.keys(RIDE_NAMES) as RideId[];
const st = { clouds: pick<Weather>('clouds', WEATHERS, 'sea'), light: pick<SkyLight>('light', SKY_LIGHTS, 'sunset'), ride: pick<RideId>('ride', RIDES, 'straight'), level: Math.max(0, Math.min(2, num('level', 2))) as Level };
/** seconds a step of the page's own drift takes (the game's: about a minute) */
const DRIFT_STEP = 20;
let drifting = Q.get('palette') === 'drift';
setPalette(PALETTES.some((p) => p.id === Q.get('palette')) ? Q.get('palette')! : 'ink');

// --- The picture ------------------------------------------------------------------------------------------------------

const renderer = new THREE.WebGLRenderer({ canvas: $('view') as HTMLCanvasElement, antialias: false, powerPreference: 'high-performance' });
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(75, 1, 0.5, 9000);
camera.layers.enable(NO_REFLECT);
const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType, samples: 4 }));
composer.addPass(new RenderPass(scene, camera));
composer.addPass(new UnrealBloomPass(new THREE.Vector2(256, 256), 0.42, 0.5, 1));
composer.addPass(new OutputPass());

const sky = new CloudSky();
const range = new ZetaRange();
const far = new THREE.Group();
far.add(sky.mesh, range.mesh);
const clouds = new Clouds();
const lightning = new Lightning(seed + 2);
const caves = new Caves();
scene.add(far, clouds.group, lightning.group, caves.group);
/**
 * The middle level's ground (Ed, 2026-12-22, of the levels: "Can you think about the horizon and how it relates to the road? It doesn't
 * stay level how I expect, and I can see 'through the floor'"): dark and solid, level, running out to the mountains and hiding all
 * that is under it. The caves have their own, cut open; this one is for the rides that never go under it.
 */
const ground = new THREE.Mesh(new THREE.CircleGeometry(6800, 64).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
  vertexShader: 'varying float vFar; void main() { vec4 mv = modelViewMatrix * vec4(position, 1.0); vFar = length(mv.xyz); gl_Position = projectionMatrix * mv; }',
  fragmentShader: 'uniform vec3 uC0; varying float vFar; void main() { gl_FragColor = vec4(uC0 * mix(0.16, 0.34, smoothstep(200.0, 4000.0, vFar)) + vec3(0.0012, 0.001, 0.003), 1.0); }',
  uniforms: { uC0: skyUniforms.uC0 },
}));
ground.renderOrder = -3;
scene.add(ground);

// --- The roads: the game's deck, laid along the map ---------------------------------------------------------------------

const deck = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.ShaderMaterial({
  vertexShader: `attribute float aSide, aHalf, aAlong; attribute vec4 aBody, aEdge;
    varying float vSide, vHalf, vAhead, vAlong; varying vec4 vBody, vEdge;
    void main() { vSide = aSide; vHalf = aHalf; vBody = aBody; vEdge = aEdge; vAlong = aAlong;
      vec4 mv = modelViewMatrix * vec4(position, 1.0); vAhead = -mv.z;
      gl_Position = projectionMatrix * vec4(mv.xyz * 0.998, 1.0); }`,
  fragmentShader: DECK_FRAG.replace('void main() {', 'varying float vAlong;\nvoid main() {').replace('float a = vAhead + uDist;', 'float a = vAlong + uDist;')
    .replace('float far =', `vec2 dot2 = vec2((fract((vSide * vHalf + vHalf) / ${LANE.toFixed(1)} + 0.5) - 0.5) * ${LANE.toFixed(1)}, (fract(vAlong / 6.0) - 0.5) * 6.0);
  float dots = (1.0 - smoothstep(0.1, 0.1 + 1.5 * px, abs(dot2.x))) * (1.0 - smoothstep(0.5, 0.5 + fa, abs(dot2.y))) * step(1.0, e) * (1.0 - smoothstep(1.5, 5.0, fa));
  col += vEdge.rgb * dots * 0.9;
  float far =`)
    // (what is not there hides nothing)
    .replace('gl_FragColor = vec4(min', 'if (cover < 0.02) discard;\n  gl_FragColor = vec4(min'),
  // (it hides what is under and behind it: drawn after the ground, the trees and the clouds, which show through the top level's glass
  // alone; and its own nearer parts first, so that no road further on shows through a crest)
  uniforms: { uDist: { value: 0 } }, transparent: true, depthWrite: true, side: THREE.DoubleSide,
}));
deck.frustumCulled = false;
deck.renderOrder = 2.5;
scene.add(deck);

/** the place of a point on a road: s metres along it, u across, up over its surface; and its heading there */
function place(r: CaveRoad, s: number, u: number, up: number, out: THREE.Vector3): number {
  const f = Math.max(0, Math.min(r.x.length - 1.0001, s / STATION)), i = Math.floor(f), t = f - i;
  const of = (a: Float64Array) => a[i] + (a[i + 1] - a[i]) * t;
  const h = of(r.heading), off = u - (of(r.left) + of(r.right)) / 2;
  out.set(of(r.x) + u * Math.cos(h), of(r.y) + of(r.bow) * caveBow(off) + 26 * Math.tanh(off / 26) * of(r.bank) + up, of(r.z) + u * Math.sin(h));
  return h;
}
/** a road's level by its height: 0, 1, 2 and between */
const levelOf = (y: number) => (y < LEVEL_UP[1] ? (y - LEVEL_UP[0]) / (LEVEL_UP[1] - LEVEL_UP[0]) : 1 + (y - LEVEL_UP[1]) / (LEVEL_UP[2] - LEVEL_UP[1]));

function layDeck(m: SkyMap): void {
  const N = 9;
  const pos: number[] = [], side: number[] = [], half: number[] = [], along: number[] = [], body: number[] = [], edge: number[] = [], idx: number[] = [];
  const v = new THREE.Vector3();
  for (const r of m.roads) for (let i = 0; i < r.x.length; i++) {
    const l = Math.max(0, Math.min(1.9999, levelOf(r.y[i]))), a = LEVEL_LOOK[Math.floor(l)], b = LEVEL_LOOK[Math.floor(l) + 1], k2 = l - Math.floor(l);
    const last = i === r.x.length - 1;
    for (let k = 0; k < N; k++) {
      const q = (k / (N - 1)) * 2 - 1, w = (r.right[i] - r.left[i]) / 2;
      place(r, i * STATION, (r.left[i] + r.right[i]) / 2 + q * w, 0, v);
      const n = pos.length / 3;
      pos.push(v.x, v.y, v.z);
      side.push(q);
      half.push(w);
      along.push(r.d + i * STATION);
      for (let c = 0; c < 3; c++) body.push(a.body[c] + (b.body[c] - a.body[c]) * k2);
      // (solid on the ground and the middle, glass at the top)
      body.push(l <= 1 ? 1 : 1 + (LEVEL_LOOK[2].cover - 1) * smooth(1, 1.9, l));
      for (let c = 0; c < 3; c++) edge.push(a.edge[c] + (b.edge[c] - a.edge[c]) * k2);
      // (a branch not taken fades out at its end, and a joining road in at its start)
      const left = (r.x.length - 1 - i) * STATION;
      edge.push(m.route.includes(r) ? 1 : Math.min(1, (r.into ? i * STATION : left) / 200));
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

// --- What stands about: the game's trees, scoring arches, riders --------------------------------------------------------------

const glass = makeCrystalMaterial();
setGlass(glass, { ...GLASS_DEFAULTS, ior: 1.61, facetShift: 1, reflect: 0.5, through: 0.35, edge: 0.25, body: 0.59, tipGlow: 1.25, growGlow: 0, drift: 0.235, bright: 0.7 });
let coloured = -1;
function recolour(): void {
  if (coloured === liveColorVersion()) return;
  coloured = liveColorVersion();
  setColours(glass, ringColours(currentPalette(), 'spectral'), currentPalette().sky[3], currentPalette().sky[5]);
}
glass.uniforms.uFogNear.value = 500;
glass.uniforms.uFogFar.value = 1000;
const TREES = [0, 1, 2, 3].map((i) => treeGeometry(buildTree({ seed: 40 + i, levels: 5, height: 62, bushy: 0.7, lift: 0.4, spread: 0.8, width: 2.4, girth: 0.05 })));
const stands = new THREE.Group();
scene.add(stands);
let things: { mesh: THREE.Object3D; x: number; z: number }[] = [];
const archMaterial = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.8, 0.82, 0.85), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
/** the seconds of riding before an arch its count-in shapes stand over (rings.ts) */
const COUNT_IN = 2.25;
/** the arcs in the lanes: where each stands, and how far along the ride */
let arcs: (LaneArc & { d: number; u: number; planted: boolean })[] = [];
let near: LaneArc[] = [];

function standThings(m: SkyMap): void {
  stands.clear();
  things = [];
  arcs = [];
  const v = new THREE.Vector3();
  const put = (o: THREE.Object3D) => { stands.add(o); things.push({ mesh: o, x: o.position.x, z: o.position.z }); };
  m.stands.forEach((s: SkyStand, n) => {
    if (s.what === 'arc') { place(s.road, s.s, s.u, 0, v); arcs.push({ x: v.x, y: v.y, z: v.z, from: null, id: n + 1, age: 0, lit: 0, fade: 1, d: s.road.d + s.s, u: s.u, planted: false }); return; }
    const R = 1.0607 * (s.lanes * LANE) / 2;
    for (let i = 0; i < s.lanes; i++) {
      const at = s.s - (i * COUNT_IN * 120) / s.lanes;
      if (at < 0) break;
      const h = place(s.road, at, s.u, R / 3, v), from = Math.asin(-1 / 3);
      const ring = i ? new THREE.RingGeometry(R * 0.985, R, Math.max(3, 9 - i), 1, Math.PI / 2) : new THREE.RingGeometry(R * 0.965, R, 72, 1, from, Math.PI - 2 * from);
      const a = new THREE.Mesh(ring, archMaterial);
      a.renderOrder = 2.7;
      a.position.copy(v);
      a.rotation.y = -h;
      put(a);
    }
  });
  if (st.level === 0) return;
  // The middle's trees on the ground, clear of its roads.
  const seen = new Set<string>();
  for (const r of m.roads) for (let i = 0; i < r.x.length; i += 14) for (let k = -4; k <= 4; k++) {
    const cx = Math.round((r.x[i] + k * 56) / 56), cz = Math.round(r.z[i] / 56), key = `${cx},${cz}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const id = cx * 7919 + cz;
    if (caveHash(seed + 9, id) > (st.ride === 'straight' && st.level === 1 ? 0.3 : 0.2)) continue;
    const x = (cx + 0.7 * (caveHash(seed + 10, id) - 0.5)) * 56, z = (cz + 0.7 * (caveHash(seed + 11, id) - 0.5)) * 56;
    if (m.roads.some((o) => o.x.some((ox, j) => o.y[j] < 125 && (ox - x) ** 2 + (o.z[j] - z) ** 2 < 30 ** 2))) continue;
    const t = new CrystalMesh(glass, TREES[Math.abs(id) % TREES.length]);
    t.grow = 1;
    t.filmShift = caveHash(seed + 12, id);
    t.mesh.position.set(x, 0, z);
    t.mesh.rotation.y = caveHash(seed + 13, id) * 6.28;
    t.mesh.scale.setScalar(0.6 + 0.6 * caveHash(seed + 14, id));
    put(t.mesh);
  }
}

const riders = new THREE.Group();
{
  const dark = new THREE.MeshBasicMaterial({ color: 0x0a0a14 });
  const body = new THREE.CapsuleGeometry(0.28, 0.75, 4, 8), wheel = new THREE.CapsuleGeometry(0.14, 1.5, 4, 8), tail = new THREE.PlaneGeometry(0.34, 0.1);
  [0xff4060, 0xffb030, 0x40e0ff, 0x9060ff].forEach((c, i) => {
    const g = new THREE.Group(), b = new THREE.Mesh(body, dark), w = new THREE.Mesh(wheel, dark);
    b.position.set(0, 1.45, 0);
    b.rotation.x = -0.5;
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

let map: SkyMap;
let length = 0, d = 0, across = 0, riding = !STILL, shown = 0;
/** the roads laid with the clouds and the rock so far, and those not yet: each laid before it could be seen, forgotten once behind */
let ahead: CaveRoad[] = [], laid: CaveRoad[] = [];
/** where the sky changes, still to come; and those the clouds have been told of, by their distance along */
let fronts: SkyMap['skies'] = [], passed: number[] = [];
const LAY = Math.max(CLOUD_LAY, CAVE_BUILT + CAVE_REACH + 2 * TILE);
const caveSettings: CaveSettings = { ...structuredClone(CAVES), plan: [{ d: -1e9, kind: 'arches' }, { d: 900, kind: 'ravine' }, { d: 1900, kind: 'arches' }] };
/** the way through a frame as the riders' lanes go: lit in the hazard colour if an arc is in one of them */
const inWay = (u: number) => Math.abs(u - across) < 2 * LANE;

function begin(at: number): void {
  map = buildSky(legsOf(st.ride, st.clouds), st.ride === 'all' || st.ride === 'climb' ? 1 : st.ride === 'dive' ? 2 : st.level);
  settings.plan = map.plan;
  const end = map.route[map.route.length - 1];
  length = end.d + (end.x.length - 1) * STATION - 1500;
  layDeck(map);
  standThings(map);
  rideFrom(at);
}
function rideFrom(at: number): void {
  d = at;
  clouds.start(settings, seed, map.skies[0].cloudy);
  fronts = map.skies.slice(1);
  passed = [];
  lightning.clear();
  caves.group.visible = map.roads.some((r) => r.y[0] < -20);
  if (caves.group.visible) caves.start(caveSettings, seed);
  ahead = [...map.roads];
  laid = [];
  across = NaN;
  for (const a of arcs) { a.planted = a.d < at + 650; a.age = a.planted ? 9 : 0; }
  layRoads();
  for (const a of arcs) if (a.planted) a.from = clouds.solid.source(a.x, a.z);
}
function layRoads(): void {
  ahead = ahead.filter((r) => { if (r.d > d + LAY) return true; laid.push(r); clouds.lay(r); if (caves.group.visible) caves.lay(r); return false; });
  while (fronts.length && fronts[0].d <= d + LAY) { const f = fronts.shift()!; passed.push(f.d); clouds.front({ x: f.x, z: f.z, hx: Math.sin(f.heading), hz: -Math.cos(f.heading), cloudy: f.cloudy }); }
  while (passed.length && passed[0] + settings.change < d - 900) { passed.shift(); clouds.passFront(); }
  laid = laid.filter((r) => { if (r.d + (r.x.length - 1) * STATION > d - 900) return true; clouds.forget(r.id); if (caves.group.visible) caves.forget(r.id); return false; });
}

const P = new THREE.Vector3(), A = new THREE.Vector3(), V = new THREE.Vector3();
const roadAt = (D: number): CaveRoad => { for (const r of map.route) if (D < r.d + (r.x.length - 1) * STATION) return r; return map.route[map.route.length - 1]; };
function middle(D: number, up: number, out: THREE.Vector3): number {
  const r = roadAt(D), s = Math.max(0, D - r.d), i = Math.min(r.x.length - 1, Math.round(s / STATION));
  return place(r, s, (r.left[i] + r.right[i]) / 2, up, out);
}
/** the light here: the button's, or on the ride through all the ride's own, going over to the next across 900 m */
function lightHere(): void {
  const l = map.lights;
  if (st.ride !== 'all' || !l.length) { setLight(st.light); return; }
  let i = 0;
  while (i + 1 < l.length && l[i + 1].d <= d) i++;
  setLight(i ? l[i - 1].light : l[0].light, l[i].light, i ? smooth(l[i].d, l[i].d + 900, d) : 1);
}
const stormy = () => (sky.mesh.material as THREE.ShaderMaterial).uniforms.uLight.value.z as number;

/** how much of a climb's or a dive's slope the camera tilts by */
const TILT = 0.6;
let hx = 0, hz = -1, clock = 0;
const seen = [0, 0, 0];
const eye = () => camera.position.toArray(seen);
function look(dt: number): void {
  clock += dt;
  const r = roadAt(d), i = Math.min(r.x.length - 1, Math.round((d - r.d) / STATION));
  let to = (r.left[i] + r.right[i]) / 2;
  const next = map.route[map.route.indexOf(r) + 1], left = r.d + (r.x.length - 1) * STATION - d;
  if (next?.from && left < 260) to += ((next.left[0] + next.right[0]) / 2 - to) * smooth(260, 60, left);
  if (Number.isNaN(across) || STILL) across = to;
  across += (to - across) * (1 - Math.exp(-dt * 3));
  const h = place(r, d - r.d, across, 0, P);
  riders.position.copy(P);
  riders.rotation.set(0, -h, 0);
  const bank = r.bank[i];
  const tall = camera.aspect < 0.8;
  const slope = (middle(d + 20, 0, A), middle(d - 14, 0, V), (A.y - V.y) / 34);
  riders.rotation.x = Math.atan(slope);
  riders.rotation.z = bank;
  camera.position.set(P.x - Math.sin(h) * 13, P.y + (tall ? 6.4 : 5.6) - slope * 13, P.z + Math.cos(h) * 13);
  middle(d + 70, 0, A);
  const yaw = h + (Math.atan2(A.x - P.x, -(A.z - P.z)) - h) * 0.5;
  hx = Math.sin(yaw);
  hz = -Math.cos(yaw);
  // (the horizon is level and still: the camera never rolls, and tilts only part of the way with a climb or a dive)
  camera.lookAt(camera.position.x + hx * 40, camera.position.y - 3.2 + slope * 40 * TILT, camera.position.z + hz * 40);
  camera.fov = tall ? 92 : 74;
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
  far.position.copy(camera.position);
  // (their feet at the horizon, by the camera alone: they are too far off for its height to matter)
  range.mesh.position.y = -29;
  ground.position.set(camera.position.x, 0, camera.position.z);
  ground.visible = !caves.group.visible;
  recolour();
  range.update(d, 1);
  lightHere();
  updateSky(dt, Math.exp(-((clock * 2) % 1) * 4));
  glass.uniforms.uTime.value += dt;
  for (const t of things) {
    const x = t.x - camera.position.x, z = t.z - camera.position.z;
    t.mesh.visible = x * hx + z * hz > -60 && x * x + z * z < 810000;
  }
  const px = renderer.domElement.height / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)));
  clouds.update(camera.position.x, camera.position.y, camera.position.z, hx, hz);
  if (caves.group.visible) caves.update(camera.position.x, camera.position.y, camera.position.z, hx, hz, px);
  near.length = 0;
  for (const a of arcs) {
    if (!a.planted && a.d < d + 650) { a.planted = true; a.from = clouds.solid.source(a.x, a.z); }
    if (!a.planted || !a.from || a.d < d - 12) continue;
    a.age += dt;
    a.lit += ((inWay(a.u) && a.d > d - 2 ? 1 : 0) - a.lit) * (STILL ? 1 : Math.min(1, dt * 10));
    near.push(a);
  }
  lightning.update(dt, stormy(), clouds.solid, eye(), hx, hz, levelOf(P.y), 1 / px, near, live.hazard.color);
}

function resize(): void {
  renderer.setPixelRatio(Math.min(num('ratio', matchMedia('(pointer: coarse)').matches ? 1.5 : 2), devicePixelRatio));
  composer.setPixelRatio(renderer.getPixelRatio());
  renderer.setSize(innerWidth, innerHeight, false);
  composer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
}
addEventListener('resize', resize);
const whole = () => clouds.whole && (!caves.group.visible || caves.whole);

let last = performance.now(), fps = 60;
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
  // (nothing is shown before the clouds are in)
  if (!shown && whole()) { shown = 1; $('veil').style.opacity = '0'; }
  if (Q.has('stats') && (now / 250 | 0) !== ((now - gone * 1000) / 250 | 0)) {
    const s = clouds.stats;
    $('stats').textContent = `${fps.toFixed(0)} fps   ${s.tiles} pieces, ${(s.triangles / 1000).toFixed(0)}k triangles\n${s.built} built, ${(s.ms / Math.max(1, s.built)).toFixed(1)} ms each, ${s.slowest.toFixed(0)} most${s.full ? `   FULL ${s.full}` : ''}`;
  }
}

// --- Buttons, sliders, Copy settings --------------------------------------------------------------------------------------

const button = (row: string, text: string, on: (b: HTMLButtonElement) => void) => {
  const b = document.createElement('button');
  b.textContent = text;
  b.onclick = () => on(b);
  $(row).append(b);
  return b;
};
const presses: (() => void)[] = [];
const press = () => { for (const p of presses) p(); };
const again = (at = 0) => { $('veil').style.opacity = '1'; shown = 0; begin(at); press(); };
function row<T>(id: string, all: readonly T[], name: (v: T) => string, now: () => T, set: (v: T) => void): void {
  const bs = all.map((v) => button(id, name(v), () => { set(v); press(); }));
  presses.push(() => bs.forEach((b, i) => b.setAttribute('aria-pressed', String(all[i] === now()))));
}
const LIGHT_NAMES: Record<SkyLight, string> = { sunset: 'Sunset', moon: 'Moon', storm: 'Storm', aurora: 'Aurora' };
row('clouds', WEATHERS, (k) => CLOUD_NAMES[k], () => (st.ride === 'all' ? null : st.clouds) as Weather, (k) => { st.clouds = k; const here = st.ride !== 'all'; if (!here) st.ride = 'straight'; again(here ? d : 0); });
row('lights', SKY_LIGHTS, (k) => LIGHT_NAMES[k], () => (st.ride === 'all' ? null : st.light) as SkyLight, (k) => { st.light = k; if (st.ride === 'all') { st.ride = 'straight'; again(); } });
row('rides', RIDES, (k) => RIDE_NAMES[k], () => st.ride, (k) => { st.ride = k; again(); });
row('levels', [2, 1, 0] as Level[], (k) => ['Ground', 'Middle', 'Top'][k], () => (st.ride === 'straight' || st.ride === 'split' ? st.level : -1) as Level, (k) => { st.level = k; const keep = st.ride === 'straight' || st.ride === 'split'; if (!keep) st.ride = 'straight'; again(keep ? d : 0); });
row('palettes', [...PALETTES.map((p) => p.id), 'drift'], (k) => PALETTES.find((p) => p.id === k)?.name ?? 'Drift through them', () => (drifting ? 'drift' : currentPalette().id), (k) => { drifting = k === 'drift'; if (!drifting) setPalette(k); });
button('tools', 'Stop', (b) => { riding = !riding; b.textContent = riding ? 'Stop' : 'Ride'; });
button('tools', 'Back 200 m', () => { shown = 0; rideFrom(Math.max(0, d - 200)); });
button('tools', 'Lightning now', () => { if (st.light !== 'storm' || st.ride === 'all') { st.light = 'storm'; if (st.ride === 'all') { st.ride = 'straight'; again(); } press(); } lightning.hurry(); });
const sliderButton = button('tools', 'Sliders', (b) => { const s = $('sliders'); s.hidden = !s.hidden; b.setAttribute('aria-pressed', String(!s.hidden)); });
sliderButton.setAttribute('aria-pressed', 'false');
button('tools', 'Copy settings', async (b) => {
  const text = settingsText();
  try { await navigator.clipboard.writeText(text); b.textContent = 'Copied'; } catch {
    // (refused, as in a hosted page on a phone: shown, to copy by hand)
    $('sliders').hidden = false;
    box.hidden = false;
    box.value = text;
    box.focus();
    box.select();
  }
  setTimeout(() => (b.textContent = 'Copy settings'), 2500);
});
button('tools', 'Hide buttons', () => { document.body.classList.add('bare'); });
$('view').addEventListener('click', () => { if (!Q.has('bare')) document.body.classList.remove('bare'); });

type Slider = { name: string; lo: number; hi: number; get(): number; set(v: number): void; show(v: number): string };
const share = (v: number) => `${Math.round(v * 100)}%`;
let rebuild = 0;
/** a setting of the solid: the clouds again a moment after the last change */
const solid = (name: string, k: 'spacing' | 'many' | 'size' | 'billow' | 'room', lo: number, hi: number, show = share): Slider => ({ name, lo, hi, show, get: () => settings[k], set: (v) => { settings[k] = v; clearTimeout(rebuild); rebuild = window.setTimeout(() => rideFrom(d), 250); } });
const drawn = (name: string, k: keyof typeof CLOUD_LOOK, lo: number, hi: number, show = share): Slider => ({ name, lo, hi, show, get: () => CLOUD_LOOK[k], set: (v) => { CLOUD_LOOK[k] = v; } });
const SLIDERS: Slider[] = [
  solid('Spacing', 'spacing', 0.6, 2.2), solid('How many', 'many', 0.3, 1.35), solid('Size', 'size', 0.6, 1.5), solid('Depth of folds', 'billow', 0.3, 1.5), solid('Room round the road', 'room', 0, 60, (v) => `${Math.round(v)} m`),
  drawn('Flat tones', 'tones', 4, 16, (v) => String(Math.round(v))), drawn('Softness of their edges', 'soft', 0, 0.5), drawn('Small folds', 'folds', 0, 1), drawn('Brightness', 'bright', 0.4, 1.6), drawn('Brightness from below', 'below', 0.2, 1),
  drawn('Green in the aurora', 'green', 0, 1), drawn('Shafts of sunlight', 'shafts', 0, 1), drawn('Rain far off', 'rain', 0, 1), drawn('Storm glow on the beat', 'beat', 0, 1),
  { name: 'Far lightning', lo: 0, hi: 1.5, show: share, get: () => lightning.strength, set: (v) => { lightning.strength = v; } },
  { name: 'How often', lo: 0.3, hi: 3, show: share, get: () => lightning.often, set: (v) => { lightning.often = v; } },
  { name: 'Speed', lo: 20, hi: 270, show: (v) => `${Math.round(v)} m/s`, get: () => speed, set: (v) => { speed = v; } },
];
const FIRST = SLIDERS.map((s) => s.get());
for (const s of SLIDERS) {
  const l = document.createElement('label'), b = document.createElement('b'), i = document.createElement('input');
  i.type = 'range';
  i.min = String(s.lo);
  i.max = String(s.hi);
  i.step = String((s.hi - s.lo) / 200);
  i.value = String(s.get());
  b.textContent = s.show(s.get());
  i.oninput = () => { s.set(s.name === 'Flat tones' ? Math.round(+i.value) : +i.value); b.textContent = s.show(+i.value); };
  l.append(s.name, b, i);
  $('sliders').append(l);
}
const box = document.createElement('textarea');
box.readOnly = true;
box.hidden = true;
$('sliders').append(box);
function settingsText(): string {
  const out: Record<string, number> = {};
  SLIDERS.forEach((s, i) => { if (Math.abs(s.get() - FIRST[i]) > 1e-4) out[s.name] = Math.round(s.get() * 1000) / 1000; });
  const where = st.ride === 'all' ? '' : `${CLOUD_NAMES[st.clouds]}, ${LIGHT_NAMES[st.light]}, `;
  return `Clouds: ${where}${RIDE_NAMES[st.ride]}, ${['ground', 'middle', 'top'][st.level]}, ${Math.round(d)} m, ${drifting ? 'drifting' : currentPalette().id}: ${Object.keys(out).length ? JSON.stringify(out) : 'as built'}`;
}

resize();
begin(num('d', 0));
press();
if (!STILL) renderer.setAnimationLoop(frame);

/** For frame scripts: a place on a ride, drawn once its clouds are in; and what it cost. */
export interface Shot { clouds?: Weather; light?: SkyLight; ride?: RideId; level?: Level; d: number; palette?: string; stroke?: StrokeKind | 'any'; t?: number; look?: Partial<typeof CLOUD_LOOK>; hide?: boolean }
const LOOK0 = { ...CLOUD_LOOK };
let was = '';
const shot = async (s: Shot) => {
  Object.assign(CLOUD_LOOK, LOOK0, s.look);
  if (s.palette?.includes('>')) { const [a, b, w] = s.palette.split('>'); forceBlend(a, b, +w); } else { forceBlend(null); setPalette(s.palette ?? 'ink'); }
  Object.assign(st, { clouds: s.clouds ?? 'sea', light: s.light ?? 'sunset', ride: s.ride ?? 'straight', level: s.level ?? 2 });
  const now = [st.clouds, st.ride, st.level].join();
  if (now !== was) begin(s.d); else rideFrom(s.d);
  was = now;
  do { layRoads(); look(0); await new Promise((r) => setTimeout(r, 4)); } while (!whole());
  let stroke = null;
  if (s.stroke) stroke = lightning.hold(clouds.solid, s.stroke === 'any' ? null : s.stroke, eye(), hx, hz, levelOf(P.y), s.t ?? 0.06);
  look(s.stroke ? 0 : 1 / 60);
  $('veil').style.display = 'none';
  renderer.info.autoReset = false;
  renderer.info.reset();
  composer.render();
  return { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, programs: renderer.info.programs?.length, stroke: stroke?.kind, marks: map.marks.map((m) => [m.leg.leg, m.leg.kind, Math.round(m.d)]), length: Math.round(length), clouds: { ...clouds.stats } };
};
/** What the clouds, the sky and the lightning cost here: milliseconds a frame drawn and waited for, with each and without; and, over 700 m of riding, the page's own work on them and any program made. */
const cost = async (kind: Weather, light: SkyLight, level: Level) => {
  await shot({ clouds: kind, light, level, d: 700, stroke: light === 'storm' ? 'any' : undefined });
  const gl = renderer.getContext(), px = new Uint8Array(4);
  const parts: Record<string, THREE.Object3D[]> = { clouds: [clouds.group], sky: [sky.mesh], lightning: [lightning.group], all: [clouds.group, sky.mesh, lightning.group] };
  const time = (off: THREE.Object3D[]) => {
    for (const o of off) o.visible = false;
    renderer.info.reset();
    const t0 = performance.now();
    for (let i = 0; i < 6; i++) { composer.render(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); }
    const ms = (performance.now() - t0) / 6;
    for (const o of off) o.visible = true;
    return { ms: Math.round(ms * 10) / 10, calls: renderer.info.render.calls / 6, triangles: Math.round(renderer.info.render.triangles / 6) };
  };
  time([]);
  const out: Record<string, unknown> = { with: time([]) };
  for (const [k, o] of Object.entries(parts)) out[`without ${k}`] = time(o);
  out.again = time([]);
  const programs = renderer.info.programs!.length, work: number[] = [];
  const old = clouds.update.bind(clouds), bolt = lightning.update.bind(lightning);
  let spent = 0;
  clouds.update = (...a) => { const t0 = performance.now(); old(...a); spent += performance.now() - t0; };
  lightning.update = (...a) => { const t0 = performance.now(); bolt(...a); spent += performance.now() - t0; };
  for (let i = 0; i < 350; i++) { d += 2; spent = 0; layRoads(); look(1 / 60); work.push(spent); if (i % 50 === 0) composer.render(); await new Promise((r) => setTimeout(r, 1)); }
  Object.assign(clouds, { update: old });
  Object.assign(lightning, { update: bolt });
  work.sort((a, b) => a - b);
  return { ...out, programs, programsAfter: renderer.info.programs!.length, work: { median: work[175], p95: work[332], most: work[349] }, clouds: { ...clouds.stats } };
};
/** Ride on `far` metres from where a shot left off, a step at a time, and draw where that comes to with no arcs, stands or trees, whose shapes go by the clock. */
const rideOn = async (metres: number) => {
  for (let i = 0; i < metres; i += 2) { d += 2; layRoads(); look(1 / 60); await new Promise((r) => setTimeout(r, 1)); }
  do { layRoads(); look(0); await new Promise((r) => setTimeout(r, 4)); } while (!whole());
  lightning.group.visible = stands.visible = false;
  composer.render();
  lightning.group.visible = stands.visible = true;
};
Object.assign(window, { cloudsShot: shot, cloudsCost: cost, cloudsRide: rideOn });
