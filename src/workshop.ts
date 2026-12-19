/**
 * The workshop (nightf.actor/workshop; Ed, 2026-12-11, question 602): one model at a time, filling a phone screen, to
 * look at closely and comment on. Touch orbit (one finger turns, pinch zooms, two fingers move), the mouse on a desktop;
 * next and previous by the buttons, a swipe across the panel or the arrow keys; every build of a variant by the build
 * stepper (as found, another pose, burning, each foot's build, each turn); another roll of its dice (its variation).
 * Under the model: its name and id, and how and where it appears in the game (src/workshopEntries.ts derives that from
 * the catalogue and the tuning). A comment box under each build, saved on the device (localStorage), and "Copy all
 * comments": one plain-text block with each commented model's name, id, build and comment, and the build of the game.
 *
 * Built from the game's own model code (the obstacle catalogue, the mechs, the tanks, the barricades, the bike
 * generator), as the garage pages are, so it always matches the live game. One model is built at a time; the last
 * one's buffers are let go when the next is shown. `?m=<key>&b=<build>&v=<dice>` opens one (the address keeps up).
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { generateBike, makeBikeEnvironment, setBikeEnvironment, type Bike } from './render/bike';
import { bikeForPrime } from './render/bikeBuild';
import { currentPalette, hexNum, live, livePrime, primeTier, setPalette } from './render/colors';
import { HAZARD, Obstacles } from './render/obstacles';
import type { Model } from './render/obstacleModels';
import { barricadeModel, catalogueModel, diagonalBoxes, variantModel, VARIATIONS, type Variant } from './render/obstacleCatalogue';
import { type Barricade, type Gate, BARRICADES } from './render/obstacleKit';
import { figureGlitter, figureTilt } from './render/lightFigure';
import { makeGlowTexture } from './render/world';
import { CLASS_SHAPE, classForLevel, colossusTier, spanPrimes, type SizeClass } from './sim/sizeClasses';
import { OBSTACLE_SCALE, type Obstacle } from './sim/sim';
import { nthPrime, primeIndex } from './sim/primes';
import { tuning } from './sim/tuning';
import { BIKE_PRIMES, CRYSTAL_LEVELS, workshopEntries, type Built, type Entry } from './workshopEntries';
import { CrystalTree, makeCrystalMaterial, ringColours, setColours } from './render/crystals';
import { pickTree, PLANT_DEFAULTS } from './render/crystalTree';

declare const __BUILD__: string;
const BUILD = typeof __BUILD__ === 'string' ? __BUILD__ : 'dev';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const params = new URLSearchParams(location.search);
setPalette(params.get('palette') ?? '');
setPalette(currentPalette().id);

// --- The scene -------------------------------------------------------------------------------------------------------

const canvas = $<HTMLCanvasElement>('view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
setBikeEnvironment(makeBikeEnvironment(renderer));
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.toneMapping = THREE.ACESFilmicToneMapping;

const scene = new THREE.Scene();
scene.background = new THREE.Color(hexNum(currentPalette().night));
// Lit as the catalogue's garage page lights it, as the road does: the palette's sky and ground light and a plain key
// light, and a soft rim in the palette's neon from behind.
scene.add(new THREE.HemisphereLight(live.hemiSky.color, live.hemiGround.color, 1.8));
const key = new THREE.DirectionalLight(0xfff2e0, 2.2);
key.position.set(3, 6, 5);
scene.add(key);
const rim = new THREE.DirectionalLight(hexNum(currentPalette().neon[0]), 0.8);
rim.position.set(-4, 3, -5);
scene.add(rim);

/** The road under the model: its lanes, dark, with the lane lines. */
const road = new THREE.Group();
scene.add(road);
const roadMat = new THREE.MeshLambertMaterial({ color: 0x17131f });
const lineMat = new THREE.MeshBasicMaterial({ color: 0x5a5470 });
function layRoad(lanes: number, x0: number, length: number): void {
  for (const c of [...road.children]) {
    road.remove(c);
    (c as THREE.Mesh).geometry.dispose();
  }
  const w = tuning.laneWidth;
  const width = (lanes + 2) * w;
  const slab = new THREE.Mesh(new THREE.PlaneGeometry(width, length), roadMat);
  slab.rotation.x = -Math.PI / 2;
  slab.position.set(x0 + ((lanes - 1) * w) / 2, -0.01, 0);
  road.add(slab);
  for (let i = -1; i <= lanes + 1; i++) {
    const line = new THREE.Mesh(new THREE.PlaneGeometry(0.08, length), lineMat);
    line.rotation.x = -Math.PI / 2;
    line.position.set(x0 + (i - 0.5) * w, 0, 0);
    road.add(line);
  }
}

const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 2000);
camera.layers.enable(1); // the floating numbers live on their own layer
const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.dampingFactor = 0.12;
controls.screenSpacePanning = true;
controls.autoRotateSpeed = 1.2;
controls.rotateSpeed = 0.8;
controls.maxPolarAngle = Math.PI * 0.96;

const obstacles = new Obstacles(makeGlowTexture());
obstacles.hazardCalm = 1;
scene.add(obstacles.group);
const taller = 1 + HAZARD.taller * Math.min(1, obstacles.hazard);

// --- What is shown ---------------------------------------------------------------------------------------------------

interface Piece {
  model: Model;
  level: number;
  /** across, metres */
  x: number;
  /** along the road, metres */
  d?: number;
  bare?: boolean;
}

/** The prime that stands for each class, and the number the colossi are drawn at. */
const PRIME: Record<SizeClass, number> = { cone: 2, tyres: 3, barrel: 5, wreck: 7, skip: 11, car: 17, van: 23, truck: 37, heavy: 47, huge: 67, industry: 67, war: 101, titan: 149, colossus: 1009 };

/** A lane's prime beside the first: the next of the class where there is one (a long vehicle's lanes as the rules give them). */
function lanePrimes(cls: SizeClass, lanes: number): number[] {
  const p = PRIME[cls];
  if ((cls === 'truck' || cls === 'heavy') && lanes > 1) return spanPrimes(p, lanes, 0);
  const out = [p];
  for (let i = 1; i < lanes; i++) {
    const q = nthPrime(primeIndex(p) + i);
    out.push(cls === 'colossus' || classForLevel(q) === cls ? q : p);
  }
  return out;
}

function variantPieces(v: Variant, b: number, cls: SizeClass, variation: number): Piece[] {
  const model = variantModel(v, b, cls, variation, cls === 'colossus' ? colossusTier(PRIME.colossus) : 0);
  const primes = lanePrimes(cls, v.lanes);
  const w = tuning.laneWidth;
  if (v.diagonal && cls !== 'colossus' && cls !== 'huge') {
    const s = CLASS_SHAPE[cls];
    const zs = diagonalBoxes({ L: s.halfLength, W: s.halfWidth, H: s.height }, v.lanes, b & 1 ? 1 : -1);
    if (zs) return zs.map((z, lane) => ({ model, level: primes[lane], x: lane * w, d: -z * OBSTACLE_SCALE, bare: lane > 0 }));
  }
  return primes.map((level, lane) => ({ model, level, x: lane * w, bare: lane > 0 }));
}

/** What the big lanes of a mixed wall carry (as the garage's walls page). */
const BLOCK_PRIME: Record<Barricade, number[]> = { police: [17, 19], concrete: [11, 13], containers: [37, 41], tyres: [7], scrap: [17, 19], shields: [23, 29] };
function wallPieces(design: Barricade, b: number): Piece[] {
  const n = BARRICADES.indexOf(design);
  const prime = [2, 3, 2, 3, 2, 3][n];
  const w = tuning.laneWidth;
  if (b === 0) {
    const gate = (lane: number): Gate => (design === 'police' ? (lane % 2 ? 'right' : 'left') : 'one');
    return Array.from({ length: 6 }, (_, lane) => ({ model: barricadeModel(design, lane, gate(lane)), level: prime, x: lane * w }));
  }
  const two = n % 2 === 0;
  const part = (lane: number): Gate | 'block' => (two ? (lane === 2 ? 'left' : lane === 3 ? 'right' : 'block') : lane === 4 ? 'one' : 'block');
  return Array.from({ length: 6 }, (_, lane) => {
    const p = part(lane);
    return { model: barricadeModel(design, lane, p), level: p === 'block' ? BLOCK_PRIME[design][lane % BLOCK_PRIME[design].length] : prime, x: lane * w };
  });
}

let pieces: Piece[] = [];
let things: Obstacle[] = [];
let bike: Bike | null = null;
/** The crystal tree shown, growing over and over (6 s growing, 2 s grown). */
let crystal: CrystalTree | null = null;
let crystalClock = 0;
const crystalMat = makeCrystalMaterial();
setColours(crystalMat, ringColours(currentPalette(), 'palette'), currentPalette().sky[3], currentPalette().sky[5]);
let nextId = 1;
/** the models shown last, to let go of when the next is shown */
let shownModels = new Set<Model>();
let shown: { entry: Entry; b: number; variation: number } | null = null;
const byId = new Map<number, Piece>();
obstacles.models = (o) => byId.get(o.id)!.model;
obstacles.bare = (o) => !!byId.get(o.id)?.bare;

function flagsOf(m: Model | undefined): Built {
  if (!m) return {};
  return { moves: !!m.moves, flickers: !!m.flickers, fight: !!m.fight, beacons: !!m.beacons?.length, bomp: !!m.bomp };
}

function clearShown(): void {
  if (crystal) {
    scene.remove(crystal.mesh);
    crystal.dispose();
    crystal = null;
  }
  if (bike) {
    scene.remove(bike.group);
    bike.dispose();
    bike = null;
  }
  // Let go of the last model's buffers on the graphics card (the catalogue keeps the model itself; shown again, it is
  // uploaded again).
  const keep = new Set(pieces.map((p) => p.model));
  for (const m of shownModels) {
    if (keep.has(m)) continue;
    for (const g of [...Object.values(m.geos), m.flames]) g?.dispose();
  }
  shownModels = keep;
}

/** Build and frame one model. */
function display(entry: Entry, b: number, variation: number): void {
  const s = entry.subject;
  let next: Piece[] = [];
  let newBike: Bike | null = null;
  if (s.type === 'variant') next = variantPieces(s.variant, b, s.cls, variation);
  else if (s.type === 'huge') next = [{ model: catalogueModel(s.level, b), level: s.level, x: 0 }];
  else if (s.type === 'wall') next = wallPieces(s.design, b);
  else if (s.type === 'crystal') {
    /* built below, once the last model is let go */
  } else {
    const p = BIKE_PRIMES[b];
    if (s.enemy) {
      newBike = generateBike(p, { tier: primeTier(p), era: s.era, neonColor: livePrime(p).baseColor.getHex(), hostile: true });
      newBike.setJacket(String(p), livePrime(p).baseColor);
    } else newBike = bikeForPrime(p, s.era);
    newBike.setHead(p * 7919 + variation);
    if (s.era === 'figure') {
      newBike.setTilt?.(figureTilt(1e10));
      newBike.setGlitter?.(figureGlitter(1e10));
    }
  }
  pieces = next;
  clearShown();
  byId.clear();
  things = pieces.map((p, i) => {
    const id = nextId++;
    byId.set(id, p);
    return { id, kind: 'skip', row: 0, lane: i, d: p.d ?? 0, level: p.level, size: 1, passed: false, v: 0, targetV: 0, targetLane: i, signal: 0, think: 0 };
  });
  for (const p of pieces) shownModels.add(p.model);
  if (newBike) {
    bike = newBike;
    scene.add(bike.group);
  }
  if (s.type === 'crystal') {
    const pick = pickTree(variation + 1, CRYSTAL_LEVELS[b], PLANT_DEFAULTS.maxHeight);
    crystal = new CrystalTree(crystalMat, pick.tree, pick.roots ? { ...pick.roots, mute: 0.47, lead: 0.15 } : undefined);
    crystal.filmShift = pick.film - (crystalMat.uniforms.uFilm.value as number);
    crystalClock = 0;
    scene.add(crystal.mesh);
  }
  // The road would hide the roots: off under a crystal tree.
  road.visible = !crystal;
  const changedSubject = !shown || shown.entry !== entry;
  shown = { entry, b, variation };
  frame(changedSubject || !userMoved);
}

/** The model's extent: [x0, x1], height, [d0, d1]. */
function extent(): { x0: number; x1: number; h: number; z0: number; z1: number } {
  if (crystal) {
    const r = Math.max(crystal.shape.reach, crystal.rootShape?.reach ?? 0) * 0.8;
    return { x0: -r, x1: r, h: crystal.shape.top, z0: -r, z1: r };
  }
  if (bike) {
    // From the bike's own measures (its group's box takes in the lights' and trails' far-reaching meshes).
    const s = bike.spec;
    const half = ((s.wheelbase + s.rearRadius + s.frontRadius) * s.scale) / 2 + 0.2;
    const hw = Math.max(0.5, bike.height * 0.3);
    return { x0: -hw, x1: hw, h: bike.height * 1.1, z0: -half, z1: half };
  }
  const hw = Math.max(...pieces.map((p) => (p.model.halfWidth ?? 1.1) * OBSTACLE_SCALE));
  const len = Math.max(...pieces.map((p) => (p.model.front ?? 2) * OBSTACLE_SCALE));
  const ds = pieces.map((p) => p.d ?? 0);
  return {
    x0: Math.min(...pieces.map((p) => p.x)) - hw,
    x1: Math.max(...pieces.map((p) => p.x)) + hw,
    h: Math.max(...pieces.map((p) => p.model.top)) * OBSTACLE_SCALE * taller,
    z0: Math.min(...ds) - len,
    z1: Math.max(...ds) + len,
  };
}

let userMoved = false;
/** Frame the model: from behind and a little to one side and above, as you meet it, the whole of it in view. */
function frame(reset = true): void {
  const e = extent();
  const cx = (e.x0 + e.x1) / 2;
  const cz = (e.z0 + e.z1) / 2;
  const lanes = bike || crystal ? 1 : Math.max(1, pieces.length);
  layRoad(lanes, bike || crystal ? 0 : Math.min(...pieces.map((p) => p.x)), Math.max(40, (e.z1 - e.z0) * 3));
  if (bike || crystal) road.position.x = cx;
  else road.position.x = 0;
  if (!reset) return;
  const r = 0.5 * Math.hypot(e.x1 - e.x0, e.h, e.z1 - e.z0) + 0.3;
  const fov = THREE.MathUtils.degToRad(camera.fov);
  const fit = Math.min(fov, 2 * Math.atan(Math.tan(fov / 2) * camera.aspect));
  const dist = (r / Math.sin(fit / 2)) * 1.05;
  const target = new THREE.Vector3(cx, e.h * 0.45, cz);
  const dir = new THREE.Vector3(0.45, 0.42, 1).normalize();
  controls.target.copy(target);
  camera.position.copy(target).addScaledVector(dir, dist);
  camera.near = Math.max(0.05, dist / 200);
  camera.far = dist * 20 + 200;
  camera.updateProjectionMatrix();
  controls.minDistance = r * 0.3;
  controls.maxDistance = dist * 4;
  controls.update();
  userMoved = false;
}
controls.addEventListener('start', () => (userMoved = true));

function resize(): void {
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  if (!w || !h) return;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
new ResizeObserver(resize).observe(canvas);
resize();

let last = performance.now();
renderer.setAnimationLoop(() => {
  const now = performance.now();
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  obstacles.update(things, 0, (o) => ({ x: byId.get(o.id)?.x ?? 0, y: 0 }), dt);
  bike?.tick?.(dt);
  if (crystal) {
    crystalClock += dt;
    crystal.grow = Math.min(1, (crystalClock % 8) / 6);
    crystalMat.uniforms.uTime.value += dt;
  }
  controls.update();
  renderer.render(scene, camera);
});

// --- The list and the comments ---------------------------------------------------------------------------------------

const entries = workshopEntries((v, b, cls) => {
  if (!shown || shown.entry.subject.type !== 'variant' || shown.entry.subject.variant !== v || shown.b !== b || shown.entry.subject.cls !== cls) return {};
  return flagsOf(pieces[0]?.model);
});

interface Note {
  text: string;
  name: string;
  key: string;
  id: string;
  build: number;
  buildName: string;
  dice: number;
  at: string;
}
const STORE = 'nightfactor.workshop.comments.v1';
function loadNotes(): Record<string, Note> {
  try {
    const raw = localStorage.getItem(STORE);
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}
let notes = loadNotes();
function saveNotes(): boolean {
  try {
    localStorage.setItem(STORE, JSON.stringify(notes));
    return true;
  } catch {
    return false;
  }
}
const noteKey = (e: Entry, b: number) => `${e.key}#${b}`;
const notedEntries = () => new Set(Object.values(notes).map((n) => n.key));

let index = Math.max(0, entries.findIndex((e) => e.key === params.get('m')));
let build = Math.min(entries[index].builds - 1, Math.max(0, Number(params.get('b')) || 0));
let dice = Math.min(VARIATIONS - 1, Math.max(0, Number(params.get('v')) || 0));

function esc(s: string): string {
  return s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
}

function show(): void {
  const e = entries[index];
  display(e, build, dice);
  const url = new URL(location.href);
  url.searchParams.set('m', e.key);
  url.searchParams.set('b', String(build));
  if (dice) url.searchParams.set('v', String(dice));
  else url.searchParams.delete('v');
  history.replaceState(null, '', url);
  $('name').textContent = e.name;
  $('meta').textContent = `${e.id} · ${e.group} · ${index + 1} of ${entries.length}`;
  $('buildName').innerHTML = `${esc(e.buildName(build))}<small>build ${build + 1} of ${e.builds}</small>`;
  ($('buildPrev') as HTMLButtonElement).disabled = e.builds < 2;
  ($('buildNext') as HTMLButtonElement).disabled = e.builds < 2;
  const diceButton = $<HTMLButtonElement>('dice');
  diceButton.style.display = e.subject.type === 'variant' || e.subject.type === 'bike' || e.subject.type === 'crystal' ? '' : 'none';
  diceButton.textContent = `Dice: ${dice} (another roll)`;
  const f = e.facts(build);
  const banners: string[] = [];
  if (f.gone) banners.push(`<div class="banner"><b>Not in new runs.</b> ${esc(f.gone)}</div>`);
  if (f.note) banners.push(`<div class="banner note">${esc(f.note)}</div>`);
  $('banners').innerHTML = banners.join('');
  const rows = f.rows.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`);
  if (f.switches.length) {
    rows.push(`<dt>In play</dt><dd>${f.switches.map(([s, what]) => `<a class="mono" href="../${esc(s.startsWith('&') ? `?${s.slice(1)}` : s)}">${esc(s)}</a> ${esc(what)}`).join('<br>')}</dd>`);
  }
  rows.push(`<dt>Key</dt><dd class="mono">${esc(e.key)}</dd>`);
  $('facts').innerHTML = rows.join('');
  const n = notes[noteKey(e, build)];
  $<HTMLTextAreaElement>('note').value = n?.text ?? '';
  $('saved').textContent = n ? `saved ${new Date(n.at).toLocaleString('en-GB')}` : '';
  updateCount();
}

function updateCount(): void {
  $('countAll').textContent = String(Object.keys(notes).length);
}

let saveTimer = 0;
function storeNote(): void {
  const e = entries[index];
  const text = $<HTMLTextAreaElement>('note').value;
  const k = noteKey(e, build);
  if ((notes[k]?.text ?? '') === text) return;
  if (text.trim()) notes[k] = { text, name: e.name, key: e.key, id: e.id, build, buildName: e.buildName(build), dice, at: new Date().toISOString() };
  else delete notes[k];
  const ok = saveNotes();
  $('saved').textContent = ok ? (text.trim() ? 'saved' : '') : 'could not save on this device (private browsing?): copy your comments before leaving';
  updateCount();
}
$('note').addEventListener('input', () => {
  clearTimeout(saveTimer);
  saveTimer = window.setTimeout(storeNote, 300);
});
$('note').addEventListener('blur', () => {
  clearTimeout(saveTimer);
  storeNote();
});

/** The comments as one plain-text block, ready to paste to the coordinator. */
export function commentsText(): string {
  const list = Object.values(notes);
  const order = new Map(entries.map((e, i) => [e.key, i]));
  list.sort((a, b) => (order.get(a.key) ?? 1e9) - (order.get(b.key) ?? 1e9) || a.build - b.build);
  const head = `Night Factor workshop comments: ${list.length} comment${list.length === 1 ? '' : 's'}, game build ${BUILD}, ${new Date().toISOString().slice(0, 10)}`;
  const body = list.map((n, i) => {
    const text = n.text.trim().split('\n').map((l) => `   ${l}`).join('\n');
    return `${i + 1}. ${n.name} (key ${n.key}, id ${n.id})\n   build ${n.build + 1}: ${n.buildName}${n.dice ? `, dice ${n.dice}` : ''}\n${text}`;
  });
  return [head, '', ...body].join('\n');
}

function toast(msg: string): void {
  const t = $('toast');
  t.textContent = msg;
  t.style.display = 'block';
  setTimeout(() => (t.style.display = 'none'), 2200);
}

async function copyAll(): Promise<void> {
  storeNote();
  const text = commentsText();
  let copied = false;
  try {
    await navigator.clipboard.writeText(text);
    copied = true;
  } catch {
    const area = $<HTMLTextAreaElement>('sheetText');
    area.value = text;
    area.removeAttribute('readonly');
    area.select();
    try {
      copied = document.execCommand('copy');
    } catch {
      copied = false;
    }
    area.setAttribute('readonly', '');
  }
  $<HTMLTextAreaElement>('sheetText').value = text;
  $('sheetMsg').textContent = copied ? 'Copied. Paste it to the coordinator.' : 'Select all and copy this, then paste it to the coordinator.';
  $('sheet').classList.add('open');
  (window as unknown as { __workshopCopied: string }).__workshopCopied = text;
}
$('copyAll').addEventListener('click', () => void copyAll());
$('copyAll2').addEventListener('click', () => void copyAll());
$('sheetCopy').addEventListener('click', async () => {
  const area = $<HTMLTextAreaElement>('sheetText');
  try {
    await navigator.clipboard.writeText(area.value);
    toast('Copied');
  } catch {
    area.removeAttribute('readonly');
    area.select();
    area.setAttribute('readonly', '');
  }
});
$('sheetClose').addEventListener('click', () => $('sheet').classList.remove('open'));
$('clearAll').addEventListener('click', () => {
  const count = Object.keys(notes).length;
  if (!count) return toast('No comments to clear');
  if (!confirm(`Clear all ${count} comment${count === 1 ? '' : 's'} on this device? Copy them first if you need them.`)) return;
  notes = {};
  saveNotes();
  show();
  toast('Comments cleared');
});

// --- Moving about ----------------------------------------------------------------------------------------------------

function go(i: number): void {
  storeNote();
  index = (i + entries.length) % entries.length;
  build = 0;
  dice = 0;
  show();
}
function step(db: number): void {
  storeNote();
  const n = entries[index].builds;
  build = (build + db + n) % n;
  show();
}
$('prev').addEventListener('click', () => go(index - 1));
$('next').addEventListener('click', () => go(index + 1));
$('buildPrev').addEventListener('click', () => step(-1));
$('buildNext').addEventListener('click', () => step(1));
$('dice').addEventListener('click', () => {
  storeNote();
  dice = (dice + 1) % VARIATIONS;
  show();
});
$('reset').addEventListener('click', () => frame(true));
$('labels').addEventListener('click', () => {
  camera.layers.toggle(1);
  $('labels').style.opacity = camera.layers.isEnabled(1) ? '1' : '0.5';
});
$('spin').addEventListener('click', () => {
  controls.autoRotate = !controls.autoRotate;
  $('spin').style.borderColor = controls.autoRotate ? 'var(--accent)' : '';
});

// A swipe across the panel (not in the comment box) for the next or previous model.
let touch: { x: number; y: number; t: number } | null = null;
const panel = $('panel');
panel.addEventListener('touchstart', (ev) => {
  const t = ev.target as HTMLElement;
  touch = ev.touches.length === 1 && !t.closest('textarea, input') ? { x: ev.touches[0].clientX, y: ev.touches[0].clientY, t: performance.now() } : null;
}, { passive: true });
panel.addEventListener('touchend', (ev) => {
  if (!touch) return;
  const dx = ev.changedTouches[0].clientX - touch.x;
  const dy = ev.changedTouches[0].clientY - touch.y;
  const quick = performance.now() - touch.t < 700;
  touch = null;
  if (quick && Math.abs(dx) > 60 && Math.abs(dx) > 1.8 * Math.abs(dy)) go(index + (dx < 0 ? 1 : -1));
}, { passive: true });

window.addEventListener('keydown', (ev) => {
  if ((ev.target as HTMLElement).closest('textarea, input') || $('picker').classList.contains('open')) {
    if (ev.key === 'Escape') closePicker();
    return;
  }
  if (ev.key === 'ArrowRight') go(index + 1);
  else if (ev.key === 'ArrowLeft') go(index - 1);
  else if (ev.key === 'ArrowUp') step(-1);
  else if (ev.key === 'ArrowDown') step(1);
  else if (ev.key === 'r') frame(true);
  else return;
  ev.preventDefault();
});

// --- The picker ------------------------------------------------------------------------------------------------------

let onlyNoted = false;
function renderList(): void {
  const q = $<HTMLInputElement>('search').value.trim().toLowerCase();
  const noted = notedEntries();
  const html: string[] = [];
  let group = '';
  entries.forEach((e, i) => {
    if (onlyNoted && !noted.has(e.key)) return;
    if (q && !`${e.name} ${e.id} ${e.group} ${e.key}`.toLowerCase().includes(q)) return;
    if (e.group !== group) {
      if (group) html.push('</section>');
      group = e.group;
      html.push(`<section><h2>${esc(group)}</h2>`);
    }
    const tag = e.status === 'gone' ? '<span class="gone">not in new runs</span>' : e.status === 'view' ? '<span class="gone" style="color:#ffe8b8;border-color:#6c5520">garage view</span>' : '';
    html.push(`<button data-i="${i}" class="${i === index ? 'current' : ''}"><span class="n">${esc(e.name)}<small>${esc(e.id)} · ${e.builds} build${e.builds === 1 ? '' : 's'}</small></span>${tag}${noted.has(e.key) ? '<span class="dot" title="has comments"></span>' : ''}</button>`);
  });
  if (group) html.push('</section>');
  $('list').innerHTML = html.join('') || '<p style="color:var(--dim);padding:16px 4px">Nothing matches.</p>';
}
function openPicker(): void {
  storeNote();
  renderList();
  $('picker').classList.add('open');
  $('list').querySelector('.current')?.scrollIntoView({ block: 'center' });
}
function closePicker(): void {
  $('picker').classList.remove('open');
}
$('openPicker').addEventListener('click', openPicker);
$('closePicker').addEventListener('click', closePicker);
$('search').addEventListener('input', renderList);
$('onlyNoted').addEventListener('click', () => {
  onlyNoted = !onlyNoted;
  $('onlyNoted').style.borderColor = onlyNoted ? 'var(--accent)' : '';
  renderList();
});
$('list').addEventListener('click', (ev) => {
  const b = (ev.target as HTMLElement).closest('button[data-i]') as HTMLButtonElement | null;
  if (!b) return;
  closePicker();
  go(Number(b.dataset.i));
});

show();
(window as unknown as { __workshop: unknown }).__workshop = { entries, commentsText, camera, renderer, go: (key: string) => go(entries.findIndex((e) => e.key === key)) };
