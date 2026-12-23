/**
 * clouds.html: the clouds and lightning of hyperspace's sky on a page of their own (Ed, 2026-12-22), to judge before they go into
 * the game. Not linked from it. The clouds, the sky and the lightning are the game's to be (src/render/clouds.ts, cloudSky.ts,
 * lightning.ts), and the caves under them; the roads are laid in space by maps.ts and drawn with the game's deck; mountains,
 * trees and crystals are the game's. The riders and the white scoring arches are stand-ins, for size and to be told from the rest.
 *
 * Address extras: ?clouds=, ?night=, ?ride=, ?level= (0 ground, 1 middle, 2 top), ?palette= (or drift), ?d= (metres along), ?still (no
 * time passing: for frames), ?seed=, ?speed=, ?bare (no buttons), ?stats, ?ratio=.
 */
import '../levelsPage';
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { Caves, CAVE_BUILT } from '../render/caves';
import { TILE } from '../render/caveMesh';
import { CAVE_REACH, caveBow, caveHash, CAVES, smooth, STATION, type CaveRoad, type CaveSettings } from '../render/caveRock';
import { CLOUD_LOOK, nightNow, setNight, skyUniforms, updateSky } from '../render/cloudLight';
import { NightBodies } from '../render/nightBodies';
import { DriftSchedule } from '../render/drift';
import { MAKE_WAY, nightRow, NIGHTS, Nights, PHASES, type Joined, type NightId } from '../render/nights';
import { Clouds } from '../render/clouds';
import { CLOUD_LAY } from '../render/cloudView';
import { CloudSky } from '../render/cloudSky';
import { CLOUDS, type CloudSettings, type Weather } from '../render/cloudSolid';
import { redness } from '../render/offRed';
import { currentPalette, drift, forceBlend, live, liveColorVersion, setPalette } from '../render/colors';
import { buildTree } from '../render/crystalTree';
import { CrystalMesh, GLASS_DEFAULTS, makeCrystalMaterial, ringColours, setColours, setGlass, treeGeometry } from '../render/crystals';
import { DECK_FRAG, roadColours } from '../render/levelDeck';
import { LEVEL_LOOK, LEVELS, ROAD_BODY } from '../render/levelLook';
import { followRoll } from '../render/hyperspaceRibbon';
import { Lightning, type LaneArc } from '../render/lightning';
import type { StrokeKind } from '../render/lightningPlan';
import { PALETTES } from '../render/palettes';
import { NO_REFLECT } from '../render/world';
import { ZetaRange } from '../render/zetaRange';
import { Spiral } from './spiral';
import { tuning } from '../sim/tuning';
import { MAX_SCORE } from '../sim/primes';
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
const st = { clouds: pick<Weather>('clouds', WEATHERS, 'sea'), night: pick<NightId>('night', NIGHTS.map((n) => n.id), 'layers'), ride: pick<RideId>('ride', RIDES, 'straight'), level: Math.max(0, Math.min(2, num('level', 2))) as Level };
/** seconds a step of the page's own drift takes (the game's: about a minute), and so a night three times that */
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
const bodies = new NightBodies();
const spiral = new Spiral(), stars = spiral.state.vortex;
stars.renderOrder = -9.2;
far.add(sky.mesh, range.mesh);
const clouds = new Clouds();
const lightning = new Lightning(seed + 2);
const caves = new Caves();
scene.add(far, bodies.mesh, stars, clouds.group, lightning.group, caves.group);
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
  vertexShader: `attribute float aSide, aHalf, aAlong; attribute vec2 aRow;
    varying float vSide, vHalf, vAhead, vAlong; varying vec3 vRow, vView;
    void main() { vSide = aSide; vHalf = aHalf; vRow = vec3(step(0.999, aRow.x), aRow); vAlong = aAlong;
      vec4 mv = modelViewMatrix * vec4(position, 1.0); vAhead = -mv.z; vView = mv.xyz;
      gl_Position = projectionMatrix * vec4(mv.xyz * 0.998, 1.0); }`,
  // (solid and glass in one, where the game draws them apart)
  fragmentShader: DECK_FRAG.replace('if (uGlass > 0.5 ? solid >= 0.995 : solid < 0.995) discard;', '').replace('void main() {', 'varying float vAlong;\nvoid main() {').replace('float a = vAhead + uDist;', 'float a = vAlong + uDist;')
    .replace('float far =', `vec2 dot2 = vec2((fract((vSide * vHalf + vHalf) / ${LANE.toFixed(1)} + 0.5) - 0.5) * ${LANE.toFixed(1)}, (fract(vAlong / 6.0) - 0.5) * 6.0);
  float dots = (1.0 - smoothstep(0.1, 0.1 + 1.5 * px, abs(dot2.x))) * (1.0 - smoothstep(0.5, 0.5 + fa, abs(dot2.y))) * step(1.0, e) * (1.0 - smoothstep(1.5, 5.0, fa));
  col += uEdge * dots * 0.9;
  float far =`)
    // (what is not there hides nothing)
    .replace('gl_FragColor = vec4(min', 'if (cover < 0.02) discard;\n  gl_FragColor = vec4(min'),
  // (it hides what is under and behind it: drawn after the ground, the trees and the clouds, which show through the top level's glass
  // alone; and its own nearer parts first, so that no road further on shows through a crest)
  uniforms: { uDist: { value: 0 }, uGround: { value: 0 }, uGlass: { value: 0 }, uBody: { value: new THREE.Color() }, uEdge: { value: new THREE.Color() }, uLit: { value: new THREE.Vector2(ROAD_BODY.line, ROAD_BODY.glow) } }, transparent: true, depthWrite: true, side: THREE.DoubleSide,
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
  const pos: number[] = [], side: number[] = [], half: number[] = [], along: number[] = [], row: number[] = [], idx: number[] = [];
  const v = new THREE.Vector3();
  for (const r of m.roads) for (let i = 0; i < r.x.length; i++) {
    const l = Math.max(0, Math.min(1.9999, levelOf(r.y[i])));
    const last = i === r.x.length - 1;
    for (let k = 0; k < N; k++) {
      const q = (k / (N - 1)) * 2 - 1, w = (r.right[i] - r.left[i]) / 2;
      place(r, i * STATION, (r.left[i] + r.right[i]) / 2 + q * w, 0, v);
      const n = pos.length / 3;
      pos.push(v.x, v.y, v.z);
      side.push(q);
      half.push(w);
      along.push(r.d + i * STATION);
      // (solid on the ground and the middle, glass at the top)
      const cover = l <= 1 ? 1 : 1 + (LEVEL_LOOK[2].cover - 1) * smooth(1, 1.9, l);
      // (a branch not taken fades out at its end, and a joining road in at its start)
      const left = (r.x.length - 1 - i) * STATION;
      row.push(cover, m.route.includes(r) ? 1 : Math.min(1, (r.into ? i * STATION : left) / 200));
      if (k < N - 1 && !last) idx.push(n, n + 1, n + N, n + 1, n + N + 1, n + N);
    }
  }
  const b = new THREE.BufferGeometry();
  const set = (name: string, a: number[], size: number) => b.setAttribute(name, new THREE.Float32BufferAttribute(a, size));
  set('position', pos, 3); set('aSide', side, 1); set('aHalf', half, 1); set('aAlong', along, 1); set('aRow', row, 2);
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
  roadColours(deck.material.uniforms.uBody.value, deck.material.uniforms.uEdge.value);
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
    if (s.what === 'arc') { place(s.road, s.s, s.u, 0, v); const at = v.toArray(), to = (ds: number, du: number) => { place(s.road, s.s + ds, s.u + du, 0.06, A); place(s.road, s.s - ds, s.u - du, 0.06, V); return A.sub(V).normalize().toArray(); }; arcs.push({ x: at[0], y: at[1], z: at[2], from: null, id: n + 1, ahead: 1e9, along: to(8, 0), across: to(0, 1), lit: 0, fade: 0, d: s.road.d + s.s, u: s.u, planted: false }); return; }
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
/** the rules plant a bolt this far ahead, and so that it is reached on a beat: here every beat, or every other where they would stand too close */
const PLANTED = 650, BEAT = 60 / tuning.archTreeBpm;
const spacing = () => { const m = speed * BEAT; return m * Math.max(1, Math.ceil(62 / m)); };
/** a frame script is riding (rideOn, strikesCheck) */
let stepping = false;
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
  map = buildSky(legsOf(st.ride, st.clouds), st.ride === 'all' || st.ride === 'climb' ? 1 : st.ride === 'dive' ? 2 : st.level, spacing());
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
  for (const a of arcs) { a.planted = a.d < at + PLANTED; a.fade = a.planted ? 1 : 0; }
  layRoads();
  for (const a of arcs) if (a.planted) a.from = clouds.solid.source(a.x, a.z);
}
function layRoads(): void {
  ahead = ahead.filter((r) => { if (r.d > d + LAY) return true; laid.push(r); clouds.lay(r); if (caves.group.visible) caves.lay(r); return false; });
  while (fronts.length && fronts[0].d <= d + LAY) { const f = fronts.shift()!; passed.push(f.d); clouds.front({ x: f.x, z: f.z, hx: Math.sin(f.heading), hz: -Math.cos(f.heading), cloudy: f.cloudy }); }
  while (passed.length && passed[0] + settings.change < d - 900) { passed.shift(); clouds.passFront(); }
  laid = laid.filter((r) => { if (r.d + (r.x.length - 1) * STATION > d - 900) return true; clouds.forget(r.id); if (caves.group.visible) caves.forget(r.id); return false; });
}

const P = new THREE.Vector3(), A = new THREE.Vector3(), V = new THREE.Vector3(), M = new THREE.Vector3(), BACK = new THREE.Vector3(), TURN = new THREE.Quaternion();
/** how far the camera is rolled now, radians */
let roll = 0;
const roadAt = (D: number): CaveRoad => { for (const r of map.route) if (D < r.d + (r.x.length - 1) * STATION) return r; return map.route[map.route.length - 1]; };
function middle(D: number, up: number, out: THREE.Vector3): number {
  const r = roadAt(D), s = Math.max(0, D - r.d), i = Math.min(r.x.length - 1, Math.round(s / STATION));
  return place(r, s, (r.left[i] + r.right[i]) / 2, up, out);
}
// --- The nights -------------------------------------------------------------------------------------------------------------

/** what is up, and what is to come after it; the change here takes a few seconds, in the game the whole of a palette's fade */
const CHANGE = 7;
const shown_ = { id: st.night, phase: 0.32, up: 1, azimuth: 0.14, fade: 1, stars: st.night === 'spiral' ? 1 : 0 };
/** how far the mountains have given way to the stars, 0 to 1: in a couple of seconds, as the game has it (view.ts backdropMix) */
let given = shown_.stars;
/** metres ahead the Spiral's middle is on the road (viewParts.ts ROAD_AIM) */
const ROAD_AIM = 700;
let coming: { id: NightId; phase: number; aside: number } | null = null;
let phases = 0;
/** Next night: a pack of its own, its later parts joining after six nights and nine, as if the number had grown */
const pack = new Nights(seed + 40), JOINS: Joined = [0, 6, 9];
let nth = -1, order = new DriftSchedule(currentPalette().id, Math.random);
/** Run by itself: the game's own clock, the drift dealing the palettes and nights.ts the nights, three times as fast */
let running: { nights: Nights; joined: Joined; n: number } | null = null;
let yawNow = 0;
function change(id: NightId, phase: number, aside: number): void { coming = { id, phase, aside }; st.night = id; }
function choose(id: NightId): void { running = null; change(id, nightRow(id).phased ? PHASES[phases++ % PHASES.length] : 0, phases % 2 ? 0.14 : -0.16); }
function nextNight(): void {
  running = null;
  nth++;
  const d = pack.deal(nth + 1, JOINS, (n) => n)[nth];
  change(d.id, d.phase, d.aside);
  drifting = false;
  setPalette(order.palette(nth + 1));
  say(`Night ${nth + 1}, from ${nth < 6 ? 'ten billion' : nth < 9 ? 'a trillion' : 'the starfield'}: ${nightRow(d.id).name}, ${currentPalette().name}`);
}
function runNights(on: boolean): void {
  running = on ? { nights: new Nights(Math.floor(Math.random() * 1e9)), joined: [0, 6 * 3 * DRIFT_STEP, 8.5 * 3 * DRIFT_STEP], n: -1 } : null;
  if (on) { drift.deal(Math.floor(Math.random() * 1e9)); drift.start(currentPalette().id); coming = null; }
  drifting = on;
}
function nightHere(dt: number): void {
  const now = shown_;
  if (running) {
    const a = running.nights.at(drift.seconds, DRIFT_STEP, running.joined);
    // (where it stands is settled as it comes up, by the way ridden then, and is the world's from there on)
    if (a.n !== running.n) { running.n = a.n; now.azimuth = yawNow + a.aside; st.night = a.id; say(`Night ${a.n + 1}: ${nightRow(a.id).name}`); press(); }
    Object.assign(now, { id: a.id, phase: a.phase, up: a.up, fade: a.fade, stars: a.stars });
  } else if (coming?.id === 'spiral' && now.id !== 'spiral') {
    // (chosen, it comes as it first does in a run: at once, what was up making way)
    now.stars = 1;
    now.fade = Math.max(0, now.fade - dt / MAKE_WAY);
    if (!now.fade) { Object.assign(now, { id: 'spiral', up: 0, fade: 1 }); coming = null; }
  } else if (coming) {
    now.up = Math.max(0, now.up - (dt * 2) / CHANGE);
    if (!now.up) { Object.assign(now, { id: coming.id, phase: coming.phase, azimuth: yawNow + coming.aside, fade: 1 }); coming = null; }
    now.stars = Math.min(now.stars, now.up);
  } else now.up = Math.min(1, now.up + (dt * 2) / CHANGE);
  const e = running ? now.up : now.up * now.up * (3 - 2 * now.up);
  setNight(now.id, e, now.phase, now.azimuth, now.fade, now.stars);
  bodies.update();
  given += Math.max(-dt / 2, Math.min(dt / 2, now.stars - given));
  range.update(d, 1 - smooth(0, 1, given));
  middle(d + ROAD_AIM, 0, A);
  A.applyMatrix4(camera.matrixWorldInverse).normalize();
  spiral.update(now.stars, d, riding ? speed : 0, dt, camera, roll, renderer.domElement.width, renderer.domElement.height, A);
}
const stormy = () => (nightNow.id === 'storm' ? nightNow.up : 0);
let saying = 0;
function say(text: string): void { const c = $('caption'); c.textContent = text; c.style.opacity = '1'; clearTimeout(saying); saying = window.setTimeout(() => (c.style.opacity = '0'), 6000); }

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
  // (carried and rolled with the road below: here as if it lay flat)
  place(r, d - r.d, (r.left[i] + r.right[i]) / 2, 0, M);
  const off = across - (r.left[i] + r.right[i]) / 2, flat = P.y - 26 * Math.tanh(off / 26) * bank;
  camera.position.set(P.x - Math.sin(h) * 13, flat + (tall ? 6.4 : 5.6) - slope * 13, P.z + Math.cos(h) * 13);
  middle(d + 70, 0, A);
  const yaw = h + (Math.atan2(A.x - P.x, -(A.z - P.z)) - h) * 0.5;
  hx = Math.sin(yaw);
  hz = -Math.cos(yaw);
  // (it tilts only part of the way with a climb or a dive)
  camera.lookAt(camera.position.x + hx * 40, camera.position.y - 3.2 + slope * 40 * TILT, camera.position.z + hz * 40);
  // It rolls with the road under the bikes, about the road's middle, and all the rest tilts on the screen by being where it is (Ed,
  // 2026-12-23: "the camera rolls with the road"; as viewCamera.ts has it).
  roll = STILL && !stepping ? bank : followRoll(roll, bank * LEVELS.follow, dt);
  BACK.set(-Math.sin(h), 0, Math.cos(h));
  camera.position.sub(M).applyAxisAngle(BACK, roll).add(M);
  camera.quaternion.premultiply(TURN.setFromAxisAngle(BACK, roll));
  camera.fov = tall ? 92 : 74;
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
  far.position.copy(camera.position);
  // (their feet at the horizon, by the camera alone: they are too far off for its height to matter)
  range.mesh.position.y = -29;
  ground.position.set(camera.position.x, 0, camera.position.z);
  ground.visible = !caves.group.visible;
  recolour();
  yawNow = yaw;
  nightHere(dt);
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
    if (!a.planted && a.d < d + PLANTED) { a.planted = true; a.from = clouds.solid.source(a.x, a.z); }
    if (!a.planted || !a.from || a.d < d - 12) continue;
    a.ahead = a.d - d;
    a.fade = Math.min(1, a.fade + dt / 0.2);
    a.lit += ((inWay(a.u) && a.d > d - 2 ? 1 : 0) - a.lit) * (STILL ? 1 : Math.min(1, dt * 10));
    near.push(a);
  }
  lightning.update(dt, stormy(), clouds.solid, eye(), hx, hz, levelOf(P.y), 1 / px, near, live.hazard.color, riding || stepping ? speed : 0);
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
row('clouds', WEATHERS, (k) => CLOUD_NAMES[k], () => (st.ride === 'all' ? null : st.clouds) as Weather, (k) => { st.clouds = k; const here = st.ride !== 'all'; if (!here) st.ride = 'straight'; again(here ? d : 0); });
row('nights', NIGHTS.map((n) => n.id), (k) => nightRow(k).name, () => st.night, (k) => choose(k));
button('deal', 'Next night', () => { nextNight(); press(); });
const runButton = button('deal', 'Run by itself', () => { runNights(!running); press(); });
presses.push(() => runButton.setAttribute('aria-pressed', String(!!running)));
row('rides', RIDES, (k) => RIDE_NAMES[k], () => st.ride, (k) => { st.ride = k; again(); });
row('levels', [2, 1, 0] as Level[], (k) => ['Ground', 'Middle', 'Top'][k], () => (st.ride === 'straight' || st.ride === 'split' ? st.level : -1) as Level, (k) => { st.level = k; const keep = st.ride === 'straight' || st.ride === 'split'; if (!keep) st.ride = 'straight'; again(keep ? d : 0); });
row('speeds', [120, 195, 270], (v) => `${v} m/s`, () => Math.round(speed), (v) => ride(v));
row('palettes', [...PALETTES.map((p) => p.id), 'drift'], (k) => PALETTES.find((p) => p.id === k)?.name ?? 'Drift through them', () => (drifting ? 'drift' : currentPalette().id), (k) => { running = null; drifting = k === 'drift'; if (!drifting) setPalette(k); });
button('tools', 'Stop', (b) => { riding = !riding; b.textContent = riding ? 'Stop' : 'Ride'; });
button('tools', 'Back 200 m', () => { shown = 0; rideFrom(Math.max(0, d - 200)); });
button('tools', 'Lightning now', () => { if (st.night !== 'storm') { choose('storm'); press(); } lightning.hurry(); });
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
/** another speed: what stands on the road is laid again for it, a moment after the last change */
function ride(v: number): void { speed = v; clearTimeout(rebuild); rebuild = window.setTimeout(() => { begin(d); press(); }, 250); }
/** a setting of the solid: the clouds again a moment after the last change */
const solid = (name: string, k: 'spacing' | 'many' | 'size' | 'billow' | 'room', lo: number, hi: number, show = share): Slider => ({ name, lo, hi, show, get: () => settings[k], set: (v) => { settings[k] = v; clearTimeout(rebuild); rebuild = window.setTimeout(() => rideFrom(d), 250); } });
const drawn = (name: string, k: keyof typeof CLOUD_LOOK, lo: number, hi: number, show = share): Slider => ({ name, lo, hi, show, get: () => CLOUD_LOOK[k], set: (v) => { CLOUD_LOOK[k] = v; } });
const SLIDERS: Slider[] = [
  solid('Spacing', 'spacing', 0.6, 2.2), solid('How many', 'many', 0.3, 1.35), solid('Size', 'size', 0.6, 1.5), solid('Depth of folds', 'billow', 0.3, 1.5), solid('Room round the road', 'room', 0, 60, (v) => `${Math.round(v)} m`),
  drawn('Flat tones', 'tones', 4, 16, (v) => String(Math.round(v))), drawn('Softness of their edges', 'soft', 0, 0.5), drawn('Small folds', 'folds', 0, 1), drawn('Brightness', 'bright', 0.4, 1.6), drawn('Brightness from below', 'below', 0.2, 1),
  drawn('Green in the aurora', 'green', 0, 1), drawn('Shafts at sunset', 'shafts', 0, 1), drawn('Size of the moons', 'body', 0.5, 1.6), drawn('Size of the black hole', 'hole', 0.5, 2.2),
  { name: 'Number, for the Spiral', lo: 0, hi: 1, show: () => `10^${Math.log10(spiral.score).toFixed(1)}`, get: () => Math.log(spiral.score / tuning.starfieldAt) / Math.log(MAX_SCORE / tuning.starfieldAt), set: (v) => { spiral.score = tuning.starfieldAt * (MAX_SCORE / tuning.starfieldAt) ** v; } },
  drawn('Rain far off', 'rain', 0, 1), drawn('Storm glow on the beat', 'beat', 0, 1),
  { name: 'Far lightning', lo: 0, hi: 1.5, show: share, get: () => lightning.strength, set: (v) => { lightning.strength = v; } },
  { name: 'How often', lo: 0.3, hi: 3, show: share, get: () => lightning.often, set: (v) => { lightning.often = v; } },
  { name: 'Speed', lo: 20, hi: 270, show: (v) => `${Math.round(v)} m/s`, get: () => speed, set: (v) => ride(v) },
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
  if (s.name === 'Speed') presses.push(() => { i.value = String(speed); b.textContent = s.show(speed); });
  $('sliders').append(l);
}
const box = document.createElement('textarea');
box.readOnly = true;
box.hidden = true;
$('sliders').append(box);
function settingsText(): string {
  const out: Record<string, number> = {};
  SLIDERS.forEach((s, i) => { if (Math.abs(s.get() - FIRST[i]) > 1e-4) out[s.name] = Math.round(s.get() * 1000) / 1000; });
  const where = st.ride === 'all' ? '' : `${CLOUD_NAMES[st.clouds]}, `;
  return `Clouds: ${nightRow(shown_.id).name}, ${where}${RIDE_NAMES[st.ride]}, ${['ground', 'middle', 'top'][st.level]}, ${Math.round(d)} m, ${drifting ? 'drifting' : currentPalette().id}: ${Object.keys(out).length ? JSON.stringify(out) : 'as built'}`;
}

resize();
begin(num('d', 0));
press();
if (!STILL) renderer.setAnimationLoop(frame);

/** For frame scripts: a place on a ride, drawn once its clouds are in; and what it cost. */
export interface Shot { clouds?: Weather; night?: NightId; up?: number; phase?: number; aside?: number; ride?: RideId; level?: Level; d: number; palette?: string; stroke?: StrokeKind | 'any'; t?: number; /** the Spiral: how far the number is from the starfield's start to the ceiling, 0 to 1; and seconds since it opened over `night` */ far?: number; since?: number; /** then ridden on so many seconds, at this speed */ run?: number; speed?: number; look?: Partial<typeof CLOUD_LOOK>; hide?: boolean }
const LOOK0 = { ...CLOUD_LOOK };
/** one frame of riding, for a script */
function onward(dt: number): void { stepping = true; d += dt * speed; layRoads(); look(dt); stepping = false; }
let was = '';
const shot = async (s: Shot) => {
  Object.assign(CLOUD_LOOK, LOOK0, s.look);
  if (s.palette?.includes('>')) { const [a, b, w] = s.palette.split('>'); forceBlend(a, b, +w); } else { forceBlend(null); setPalette(s.palette ?? 'ink'); }
  Object.assign(st, { clouds: s.clouds ?? 'sea', night: s.night ?? 'sunset', ride: s.ride ?? 'straight', level: s.level ?? 2 });
  speed = s.speed ?? 120;
  const now = [st.clouds, st.ride, st.level, speed].join();
  if (now !== was) begin(s.d); else rideFrom(s.d);
  was = now;
  coming = running = null;
  Object.assign(shown_, { id: st.night, up: s.up ?? 1, phase: s.phase ?? 0.32, azimuth: s.aside ?? 0.14, fade: 1, stars: st.night === 'spiral' ? 1 : 0 });
  if (s.since !== undefined) Object.assign(shown_, { stars: 1, fade: Math.max(0, 1 - s.since / MAKE_WAY) });
  given = s.since === undefined ? shown_.stars : Math.min(1, s.since / 2);
  spiral.score = tuning.starfieldAt * (MAX_SCORE / tuning.starfieldAt) ** (s.far ?? 0);
  nightHere(0);
  spiral.state.winkT = s.since ?? 99;
  do { layRoads(); look(0); await new Promise((r) => setTimeout(r, 4)); } while (!whole());
  let stroke = null;
  if (s.stroke) stroke = lightning.hold(clouds.solid, s.stroke === 'any' ? null : s.stroke, eye(), hx, hz, levelOf(P.y), s.t ?? 0.06);
  look(s.stroke ? 0 : 1 / 60);
  for (let i = 0; i < Math.round((s.run ?? 0) * 60); i++) { onward(1 / 60); if (i % 20 === 0) await new Promise((r) => setTimeout(r, 1)); }
  $('veil').style.display = 'none';
  renderer.info.autoReset = false;
  renderer.info.reset();
  composer.render();
  return { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, programs: renderer.info.programs?.length, stroke: stroke?.kind, marks: map.marks.map((m) => [m.leg.leg, m.leg.kind, Math.round(m.d)]), length: Math.round(length), clouds: { ...clouds.stats } };
};
/** What the clouds, the sky and the lightning cost here: milliseconds a frame drawn and waited for, with each and without; and, over 700 m of riding, the page's own work on them and any program made. */
const cost = async (kind: Weather, night: NightId, level: Level) => {
  await shot({ clouds: kind, night, level, d: 700, stroke: night === 'storm' ? 'any' : undefined });
  const gl = renderer.getContext(), px = new Uint8Array(4);
  const parts: Record<string, THREE.Object3D[]> = { clouds: [clouds.group], sky: [sky.mesh, bodies.mesh, stars], lightning: [lightning.group], all: [clouds.group, sky.mesh, bodies.mesh, stars, lightning.group] };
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
/** Every night in every palette, its sky alone (no clouds, mountains or road): how bright it gets, there and low down over the road's end, beside an arch; and how much of it is near the hazard's red. */
const nightsCheck = async (palettes: string[], nights: NightId[], far = 0) => {
  await shot({ clouds: 'clear', d: 500, far });
  const rt = new THREE.WebGLRenderTarget(480, 270, { type: THREE.FloatType }), px = new Float32Array(480 * 270 * 4), out: unknown[] = [];
  const hide: THREE.Object3D[] = [clouds.group, lightning.group, caves.group, range.mesh, ground, deck, stands, riders], was_ = hide.map((o) => o.visible);
  hide.forEach((o) => (o.visible = false));
  const lum = (i: number) => 0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2];
  for (const palette of palettes) for (const night of nights) {
    setPalette(palette);
    Object.assign(shown_, { id: night, up: 1, phase: 0, azimuth: yawNow, fade: 1, stars: night === 'spiral' ? 1 : 0 });
    nightHere(0);
    if (shown_.stars) { spiral.state.winkT = 99; nightHere(0); }
    range.mesh.visible = false;
    updateSky(0);
    renderer.setRenderTarget(rt);
    renderer.render(scene, camera);
    renderer.readRenderTargetPixels(rt, 0, 0, 480, 270, px);
    renderer.setRenderTarget(null);
    let most = 0, low = 0, red = 0;
    const v = new THREE.Vector3(camera.position.x + hx * 1000, camera.position.y, camera.position.z + hz * 1000).project(camera), ex = (v.x + 1) * 240, ey = (v.y + 1) * 135;
    for (let y = 0; y < 270; y++) for (let x = 0; x < 480; x++) {
      const i = (y * 480 + x) * 4, l = lum(i);
      most = Math.max(most, l);
      // (within about three degrees of where the road goes out of sight)
      if (Math.hypot(x - ex, y - ey) < 10) low = Math.max(low, l);
      if (l > 0.05 && redness([px[i], px[i + 1], px[i + 2]]) > 0.5) red++;
    }
    out.push({ palette, night, most: +most.toFixed(3), low: +low.toFixed(3), red: +((100 * red) / (480 * 270)).toFixed(2), arch: 0.816 });
  }
  hide.forEach((o, i) => (o.visible = was_[i]));
  rt.dispose();
  return out;
};
/** What each night's sky costs: milliseconds a frame drawn and waited for, with it and with none (black), turn about; its draws; and any program made on the way. */
const nightsCost = async (nights: NightId[], rounds = 5) => {
  await shot({ clouds: 'clear', d: 560 });
  const gl = renderer.getContext(), px = new Uint8Array(4), mid = (a: number[]) => [...a].sort((x, y) => x - y)[a.length >> 1];
  const draw = () => { const t0 = performance.now(); for (let i = 0; i < 3; i++) { composer.render(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); } return (performance.now() - t0) / 3; };
  const got = Object.fromEntries(nights.map((n) => [n, { on: [] as number[], off: [] as number[], calls: 0 }])), programs = renderer.info.programs!.length;
  for (let r = 0; r <= rounds; r++) for (const n of nights) {
    Object.assign(shown_, { id: n, up: 1, phase: 0.32, fade: 1, stars: n === 'spiral' ? 1 : 0 });
    given = shown_.stars;
    nightHere(0);
    if (shown_.stars) { spiral.state.winkT = 99; nightHere(0); }
    renderer.info.reset();
    const on = draw(), calls = renderer.info.render.calls / 3, was_ = bodies.mesh.visible;
    sky.mesh.visible = bodies.mesh.visible = stars.visible = false;
    const off = draw();
    sky.mesh.visible = stars.visible = true;
    bodies.mesh.visible = was_;
    // (the first round warms up)
    if (r) { got[n].on.push(on); got[n].off.push(off); got[n].calls = calls; }
  }
  return { programs, after: renderer.info.programs!.length, nights: Object.fromEntries(nights.map((n) => [n, { frame: +mid(got[n].on).toFixed(1), sky: +(mid(got[n].on.map((v, i) => v - got[n].off[i]))).toFixed(1), calls: got[n].calls }])) };
};
/**
 * How the lightning flashes, as drawn (for photosensitive players): so many seconds ridden at 60 frames a second, each drawn with the
 * lightning and without. A pixel flashes where its light rises by a tenth of the screen's most and had fallen as much before; a
 * flash is a quarter or more of some ten degree square of the view doing so within three frames. Its most in any second, and the
 * largest share of a square any one frame lit up.
 */
const strikesCheck = async (s: Shot, seconds = 4) => {
  await shot(s);
  const W = 320, H = 180, n = W * H, c = document.createElement('canvas'), x = c.getContext('2d', { willReadFrequently: true })!, line = Array.from({ length: 256 }, (_, i) => (i / 255 <= 0.04045 ? i / 255 / 12.92 : ((i / 255 + 0.055) / 1.055) ** 2.4));
  c.width = W;
  c.height = H;
  const grab = (out: Float32Array) => { composer.render(); x.drawImage(renderer.domElement, 0, 0, W, H); const p = x.getImageData(0, 0, W, H).data; for (let i = 0; i < n; i++) out[i] = 0.2126 * line[p[i * 4]] + 0.7152 * line[p[i * 4 + 1]] + 0.0722 * line[p[i * 4 + 2]]; };
  const on = new Float32Array(n), off = new Float32Array(n), low = new Float32Array(n).fill(1), high = new Float32Array(n), up = new Uint8Array(n), rose = new Int16Array(n).fill(-99);
  const w = Math.round((10 / camera.fov) * H), flashes: number[] = [], seenIn: number[] = [];
  /** each frame that lit a square: when, how much of it, and how far off the nearest spot was */
  const wide: number[][] = [];
  let widest = 0, last = -99;
  const glow = skyUniforms.uGlow.value, kept = glow.map((g) => g.w);
  for (let f = 0; f < seconds * 60; f++) {
    onward(1 / 60);
    grab(on);
    lightning.group.visible = false;
    glow.forEach((g, i) => { kept[i] = g.w; g.w = 0; });
    grab(off);
    lightning.group.visible = true;
    glow.forEach((g, i) => { g.w = kept[i]; });
    // (what the lightning adds, over a dark scene: what moves by itself is not its doing)
    for (let i = 0; i < n; i++) {
      const l = Math.max(0, on[i] - off[i]);
      if (up[i]) { high[i] = Math.max(high[i], l); if (l < high[i] - 0.1) { up[i] = 0; low[i] = l; } } else { low[i] = Math.min(low[i], l); if (l > low[i] + 0.1) { up[i] = 1; high[i] = l; rose[i] = f; } }
    }
    let most = 0;
    for (let y = 0; y + w <= H; y += w >> 1) for (let k = 0; k + w <= W; k += w >> 1) { let q = 0; for (let j = y; j < y + w; j++) for (let i = k; i < k + w; i++) if (rose[j * W + i] > f - 3) q++; most = Math.max(most, q / (w * w)); }
    widest = Math.max(widest, most);
    if (most >= 0.25) wide.push([+(f / 60).toFixed(2), +most.toFixed(2), Math.round(Math.min(...near.map((a) => Math.abs(a.ahead))))]);
    if (most >= 0.25 && f - last > 3) flashes.push(f);
    if (most >= 0.25) last = f;
    const lines = near.filter((a) => a.ahead > 0).length;
    seenIn.push(lines);
    await new Promise((r) => setTimeout(r, 0));
  }
  const most = Math.max(0, ...flashes.map((f) => flashes.filter((g) => g >= f && g < f + 60).length));
  return { flashesInASecond: most, flashes: flashes.length, widest: +widest.toFixed(3), spotsAhead: Math.max(...seenIn), wide };
};
Object.assign(window, { strikesCheck, nightsCheck, nightsCost, cloudsShot: shot, cloudsCost: cost, cloudsRide: rideOn });
