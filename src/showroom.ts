/**
 * The showroom (/showroom.html; Ed, 2026-12-20, question 706): new variations of the models, each beside its family's
 * models already in the game, for Ed to pick which (if any) join it. Nothing here is registered in play: the new
 * models are `src/render/showroomModels.ts`'s own, built with the catalogue's kit and drawn by the obstacles' own
 * materials (`Obstacles`), lit as the workshop and the garage's catalogue light them (the palette's sky and ground
 * light, a plain key light, a rim in the palette's neon).
 *
 * A tab a family (the smash walls, the tiny things, the small, cars and vans, the large, the heavy tanks, the
 * crawlers, the mechs over two lanes), most repeated in a long run first (`node scripts/repeat-census.cjs`). Every cell
 * is one model, its number over it, labelled NOW (in the game) or NEW, with its cost: triangles, draw calls (one a
 * kind of part: paint, metal, lights, accents, signs, graffiti, flames) and whether it takes the moving materials
 * (idle motion). No new shader program: the obstacles' materials draw them all.
 *
 * Drag turns every model together (one finger or the mouse), the wheel or a pinch zooms; *Turn* turns them slowly;
 * tap a model to see it alone, large, with a line on what it is; tap again for the family. *Build* steps every model
 * to its next build (another pose, burning, toward you), *Dice* rolls its dice again (its paint, faction, details).
 *
 *   /showroom.html?family=walls (tiny, small, cars, large, tanks, crawlers, mechs) &palette=jade &new &build=1 &dice=3
 *   &focus=4 (that cell alone) &still (no turning: for pictures) &yaw=0.6 &pitch=0.35
 */
import * as THREE from 'three';
import { currentPalette, hexNum, live, setPalette } from './render/colors';
import { PALETTES } from './render/palettes';
import { HAZARD, Obstacles } from './render/obstacles';
import { modelTriangles, type Model } from './render/obstacleModels';
import { barricadeModel, CATALOGUE, MACHINES, variantModel, type Variant } from './render/obstacleCatalogue';
import { BARRICADES, BARRICADE_NAMES, type Barricade, type Gate } from './render/obstacleKit';
import { FAMILY_NOW, FAMILY_TITLES, NEW_BARRICADES, NEW_BARRICADE_NAMES, NEW_BARRICADE_NOTES, NEW_BLOCK_PRIME, newBarricadeModel, SHOWROOM, type Family, type NewBarricade } from './render/showroomModels';
import { makeGlowTexture } from './render/world';
import { classForLevel, colossusTier, type SizeClass } from './sim/sizeClasses';
import { OBSTACLE_SCALE, type Obstacle } from './sim/sim';
import { nthPrime, primeIndex } from './sim/primes';
import { tuning } from './sim/tuning';
import { makeBikeEnvironment, setBikeEnvironment, type Bike } from './render/bike';
import { recolourBike } from './render/bikeBuild';
import { ERA_NAMES, riderCells } from './render/showroomRiders';
import { commentsText, countNotes, loadNotes, noteKey, saveNotes, setNote, type ShowroomNotes } from './showroomComments';

/** The riders' tabs, an era each (the showroom's riders and bikes: `showroomRiders.ts`). */
type RiderEra = 'today' | 'exo' | 'hover' | 'phase' | 'light' | 'star';
const RIDER_ERAS: RiderEra[] = ['today', 'exo', 'hover', 'phase', 'light', 'star'];
type Tab = Family | 'walls' | `riders-${RiderEra}`;

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const params = new URLSearchParams(location.search);
setPalette(params.get('palette') ?? '');
setPalette(currentPalette().id);

// --- The scene ---------------------------------------------------------------------------------------------------

const canvas = $<HTMLCanvasElement>('view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: params.has('still') });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.autoClear = false;

const scene = new THREE.Scene();
const night = new THREE.Color(hexNum(currentPalette().night));
scene.background = null;
scene.add(new THREE.HemisphereLight(live.hemiSky.color, live.hemiGround.color, 1.8));
const key = new THREE.DirectionalLight(0xfff2e0, 2.2);
key.position.set(3, 6, 5);
scene.add(key);
const rim = new THREE.DirectionalLight(hexNum(currentPalette().neon[0]), 0.8);
rim.position.set(-4, 3, -5);
scene.add(rim);
document.body.style.background = currentPalette().night;

const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 3000);
camera.layers.enable(1); // the floating numbers

const obstacles = new Obstacles(makeGlowTexture());
obstacles.hazardCalm = 1;
scene.add(obstacles.group);
const taller = 1 + HAZARD.taller * Math.min(1, obstacles.hazard);

/** The road under each cell: dark, its lane lines. */
const roadMat = new THREE.MeshLambertMaterial({ color: 0x17131f });
const lineMat = new THREE.MeshBasicMaterial({ color: 0x5a5470 });
const roads = new THREE.Group();
scene.add(roads);

// --- What is shown -----------------------------------------------------------------------------------------------

interface Piece {
  model: Model;
  level: number;
  /** across, metres */
  x: number;
  bare?: boolean;
}
interface Cell {
  name: string;
  /** a stable id on its tab and the name its comment goes under (the same over every build and roll of the dice) */
  id: string;
  label: string;
  fresh: boolean;
  note: string;
  pieces: Piece[];
  /** how many builds it has (for *Build*) */
  builds: number;
  /** a rider and bike, drawn as itself (the riders' tabs), with its cost */
  bike?: Bike;
  cost?: { tris: number; draws: number };
}

const PRIME: Record<SizeClass, number> = { cone: 2, tyres: 3, barrel: 5, wreck: 7, skip: 11, car: 17, van: 23, truck: 37, heavy: 47, huge: 67, industry: 67, war: 101, titan: 149, colossus: 1009 };
const W = tuning.laneWidth;

/** Each lane's prime of a piece `lanes` wide of a class: the next of the class where there is one. */
function primesFor(cls: SizeClass, lanes: number): number[] {
  const p = PRIME[cls];
  const out = [p];
  for (let i = 1; i < lanes; i++) {
    const q = nthPrime(primeIndex(p) + i);
    out.push(cls === 'colossus' || classForLevel(q) === cls ? q : p);
  }
  return out;
}

function variantCell(v: Variant, fresh: boolean, note: string, build: number, dice: number): Cell {
  const cls = v.classes[0];
  const b = build % v.builds;
  const model = variantModel(v, b, cls, dice, cls === 'colossus' ? colossusTier(PRIME.colossus) : 0);
  const pieces = primesFor(cls, v.lanes).map((level, lane) => ({ model, level, x: lane * W, bare: lane > 0 }));
  return { name: model.name ?? v.name, id: v.id, label: v.name, fresh, note, pieces, builds: v.builds };
}

const BLOCK_PRIME: Record<Barricade, number[]> = { police: [17, 19], concrete: [11, 13], containers: [37, 41], tyres: [7], scrap: [17, 19], shields: [23, 29] };

/** A smash wall across six lanes: a gate of one or two lanes (the build says which), big pieces either side. */
function wallCell(design: Barricade | NewBarricade, fresh: boolean, build: number): Cell {
  const two = build % 2 === 0;
  const part = (lane: number): Gate | 'block' => (two ? (lane === 2 ? 'left' : lane === 3 ? 'right' : 'block') : lane === 4 ? 'one' : 'block');
  const blocks = fresh ? NEW_BLOCK_PRIME[design as NewBarricade] : BLOCK_PRIME[design as Barricade];
  const pieces = Array.from({ length: 6 }, (_, lane) => {
    const p = part(lane);
    const model = fresh ? newBarricadeModel(design as NewBarricade, lane, p) : barricadeModel(design as Barricade, lane, p);
    return { model, level: p === 'block' ? blocks[lane % blocks.length] : two ? 2 : 3, x: (lane - 2.5) * W };
  });
  const name = fresh ? NEW_BARRICADE_NAMES[design as NewBarricade] : BARRICADE_NAMES[design as Barricade];
  return { name: `${name}, a gate of ${two ? 'two lanes' : 'one lane'}`, id: `wall:${design}`, label: name, fresh, note: fresh ? NEW_BARRICADE_NOTES[design as NewBarricade] : 'in the game', pieces, builds: 2 };
}

const FAMILIES: Tab[] = ['walls', ...RIDER_ERAS.map((e) => `riders-${e}` as const), 'mechs', 'tanks', 'crawlers', 'tiny', 'small', 'cars', 'large'];
const findVariant = (id: string): Variant => [...CATALOGUE, ...MACHINES].find((v) => v.id === id)!;

let bikeEnv = false;
function cellsFor(family: Tab, build: number, dice: number, newOnly: boolean): Cell[] {
  if (family.startsWith('riders-')) {
    if (!bikeEnv) {
      setBikeEnvironment(makeBikeEnvironment(renderer));
      bikeEnv = true;
    }
    return riderCells(family.slice(7) as RiderEra, dice, newOnly).map((c) => {
      recolourBike(c.bike, c.prime);
      const note = c.fresh ? `${c.note} (adds ${c.added.draws} draw${c.added.draws === 1 ? '' : 's'}, ${c.added.tris.toLocaleString('en')} tris)` : c.note;
      return { name: c.name, id: c.name, label: c.name, fresh: c.fresh, note, pieces: [], builds: 1, bike: c.bike, cost: c.cost };
    });
  }
  if (family === 'walls') {
    return [
      ...(newOnly ? [] : BARRICADES.map((d) => wallCell(d, false, build))),
      ...NEW_BARRICADES.map((d) => wallCell(d, true, build)),
    ];
  }
  const now = newOnly ? [] : FAMILY_NOW[family as Family].map((id) => variantCell(findVariant(id), false, 'in the game', build, dice));
  const fresh = SHOWROOM.filter((v) => v.fam === family).map((v) => variantCell(v, true, v.note, build, dice));
  return [...now, ...fresh];
}

/** What a model costs to draw: its triangles, its draw calls (a kind of part each, and its flames), its materials. */
function costOf(cell: Cell): { tris: number; draws: number; moves: boolean } {
  if (cell.cost) return { ...cell.cost, moves: false };
  const models = [...new Set(cell.pieces.map((p) => p.model))];
  let tris = 0;
  let draws = 0;
  let moves = false;
  for (const m of models) {
    tris += modelTriangles(m);
    draws += Object.values(m.geos).filter(Boolean).length + (m.flames ? 1 : 0);
    moves ||= !!m.moves;
  }
  return { tris: Math.round(tris), draws, moves };
}

// --- State -------------------------------------------------------------------------------------------------------

let family: Tab = (FAMILIES as string[]).includes(params.get('family') ?? '') ? (params.get('family') as Tab) : 'walls';
let build = Number(params.get('build')) || 0;
let dice = Number(params.get('dice')) || 0;
let newOnly = params.has('new');
let focus = params.has('focus') ? Number(params.get('focus')) : -1;
const STILL = params.has('still');
let turning = !STILL;
let yaw = params.has('yaw') ? Number(params.get('yaw')) : 0.55;
let pitch = params.has('pitch') ? Number(params.get('pitch')) : 0.32;
let zoom = 1;

let cells: Cell[] = [];
let things: Obstacle[] = [];
const byId = new Map<number, { piece: Piece; cell: number }>();
const SPACING = 400;
let nextId = 1;

function layRoad(i: number, lanes: number, x0: number): void {
  const length = 60;
  const width = (lanes + 2) * W;
  const slab = new THREE.Mesh(new THREE.PlaneGeometry(width, length), roadMat);
  slab.rotation.x = -Math.PI / 2;
  slab.position.set(i * SPACING + x0 + ((lanes - 1) * W) / 2, -0.01, 0);
  roads.add(slab);
  for (let l = -1; l <= lanes + 1; l++) {
    const line = new THREE.Mesh(new THREE.PlaneGeometry(0.08, length), lineMat);
    line.rotation.x = -Math.PI / 2;
    line.position.set(i * SPACING + x0 + (l - 0.5) * W, 0, 0);
    roads.add(line);
  }
}

const bikes = new THREE.Group();
scene.add(bikes);
function show(): void {
  for (const c of cells) c.bike?.dispose();
  bikes.clear();
  cells = cellsFor(family, build, dice, newOnly);
  for (const c of [...roads.children]) {
    roads.remove(c);
    (c as THREE.Mesh).geometry.dispose();
  }
  byId.clear();
  things = [];
  cells.forEach((cell, i) => {
    if (cell.bike) {
      cell.bike.group.position.set(i * SPACING, 0, 0);
      bikes.add(cell.bike.group);
      layRoad(i, 1, 0);
      return;
    }
    layRoad(i, cell.pieces.length, Math.min(...cell.pieces.map((p) => p.x)));
    for (const piece of cell.pieces) {
      const id = nextId++;
      byId.set(id, { piece, cell: i });
      things.push({ id, kind: 'skip', row: 0, lane: i, d: 0, level: piece.level, size: 1, passed: false, v: 0, targetV: 0, targetLane: i, signal: 0, think: 0 });
    }
  });
  obstacles.models = (o) => byId.get(o.id)!.piece.model;
  obstacles.bare = (o) => !!byId.get(o.id)!.piece.bare;
  const title = family.startsWith('riders-') ? `Enemy riders, ${ERA_NAMES[family.slice(7) as RiderEra]} (one every 3 s at any number): each size family, then kits on the machine and the rider` : FAMILY_TITLES[family as Family | 'walls'];
  $('title').textContent = `${title} · ${currentPalette().name}`;
  for (const b of document.querySelectorAll<HTMLButtonElement>('#tabs button')) b.setAttribute('aria-pressed', String(b.dataset.family === family));
  $('newOnly').setAttribute('aria-pressed', String(newOnly));
  $('turn').setAttribute('aria-pressed', String(turning));
  captions();
  renderNotes();
  (window as unknown as Record<string, unknown>).showroom = { cells: cells.map((c) => ({ name: c.name, fresh: c.fresh, ...costOf(c) })) };
}

// --- Layout and captions -----------------------------------------------------------------------------------------

interface Rect { x: number; y: number; w: number; h: number }
function layout(): Rect[] {
  const stage = $('stage');
  const w = stage.clientWidth;
  const h = stage.clientHeight;
  if (focus >= 0 && focus < cells.length) return cells.map((_, i) => (i === focus ? { x: 0, y: 0, w, h } : { x: 0, y: 0, w: 0, h: 0 }));
  const n = cells.length;
  const wide = family === 'walls';
  // As many columns as keep each cell near a good shape: walls are wide, the rest about square.
  let best = 1;
  let bestScore = Infinity;
  for (let cols = 1; cols <= n; cols++) {
    const rows = Math.ceil(n / cols);
    const cw = w / cols;
    const ch = h / rows;
    const aspect = cw / ch;
    const want = wide ? 2.2 : 1.1;
    const score = Math.abs(Math.log(aspect / want)) + (rows * cols - n) * 0.05;
    if (score < bestScore) {
      bestScore = score;
      best = cols;
    }
  }
  const cols = best;
  const rows = Math.ceil(n / cols);
  const cw = w / cols;
  const ch = h / rows;
  return cells.map((_, i) => ({ x: (i % cols) * cw, y: Math.floor(i / cols) * ch, w: cw, h: ch }));
}

/** Each cell's caption height (CSS pixels): its picture is drawn under it. */
let capH: number[] = [];
function captions(): void {
  const box = $('labels');
  capH = [];
  box.textContent = '';
  box.classList.toggle('focus', focus >= 0);
  const rects = layout();
  cells.forEach((cell, i) => {
    const r = rects[i];
    if (!r.w) return;
    const frame = document.createElement('div');
    frame.className = `frame${cell.fresh ? ' new' : ''}`;
    Object.assign(frame.style, { left: `${r.x + 2}px`, top: `${r.y + 2}px`, width: `${r.w - 4}px`, height: `${r.h - 4}px` });
    box.appendChild(frame);
    const c = document.createElement('div');
    c.className = 'cap';
    Object.assign(c.style, { left: `${r.x + 3}px`, top: `${r.y + 3}px`, width: `${r.w - 6}px` });
    const cost = costOf(cell);
    const tag = cell.fresh ? '<span class="tag new">new</span>' : '<span class="tag now">now</span>';
    c.innerHTML = `${tag}<span class="name"></span><div class="cost">${cost.tris.toLocaleString('en')} tris · ${cost.draws} draws${cost.moves ? ' · moving' : ''}</div><div class="note"></div>`;
    (c.querySelector('.name') as HTMLElement).textContent = cell.name;
    (c.querySelector('.note') as HTMLElement).textContent = cell.note;
    if (!STILL && notes[noteKey(family, cell.id)]) c.insertAdjacentHTML('afterbegin', '<span class="noted" title="has a comment">✎</span>');
    box.appendChild(c);
    capH[i] = c.offsetHeight;
  });
}

// --- Drawing -----------------------------------------------------------------------------------------------------

/** Each cell's extent: across, up, along. */
function extent(cell: Cell): { cx: number; h: number; r: number } {
  if (cell.bike) {
    const s = cell.bike.spec;
    const len = (s.wheelbase + s.rearRadius + s.frontRadius) * s.scale + 0.6;
    const h = cell.bike.height * 1.1 + 0.2;
    return { cx: 0, h, r: 0.5 * Math.hypot(2.0 * s.scale, h, len) };
  }
  const hw = Math.max(...cell.pieces.map((p) => (p.model.halfWidth ?? 1.1) * OBSTACLE_SCALE));
  const len = Math.max(...cell.pieces.map((p) => (p.model.front ?? 2) * OBSTACLE_SCALE));
  const x0 = Math.min(...cell.pieces.map((p) => p.x)) - hw;
  const x1 = Math.max(...cell.pieces.map((p) => p.x)) + hw;
  // (with room over it for its floating number, about 1.6 m over a short thing)
  const h = Math.max(...cell.pieces.map((p) => p.model.top)) * OBSTACLE_SCALE * taller + 1.8;
  return { cx: (x0 + x1) / 2, h, r: 0.5 * Math.hypot(x1 - x0, h, len * 1.4) };
}

function draw(): void {
  const stage = $('stage');
  const w = stage.clientWidth;
  const h = stage.clientHeight;
  const dpr = renderer.getPixelRatio();
  renderer.setSize(w, h, false);
  renderer.setScissorTest(false);
  renderer.setClearColor(night, 1);
  renderer.clear();
  renderer.setScissorTest(true);
  const rects = layout();
  cells.forEach((cell, i) => {
    const r = rects[i];
    if (!r.w || !r.h) return;
    // (three's viewport is in CSS pixels from the bottom left; the caption band on top is left for the label)
    const top = (capH[i] ?? 34) + 2;
    const vh = Math.max(1, r.h - top);
    const vy = h - r.y - r.h;
    renderer.setViewport(r.x, vy, r.w, vh);
    renderer.setScissor(r.x, vy, r.w, vh);
    const e = extent(cell);
    camera.aspect = r.w / vh;
    const fov = THREE.MathUtils.degToRad(camera.fov);
    const fit = Math.min(fov, 2 * Math.atan(Math.tan(fov / 2) * camera.aspect));
    const dist = ((e.r / Math.sin(fit / 2)) * (focus >= 0 ? 1.0 : 0.85)) / zoom;
    const target = new THREE.Vector3(i * SPACING + e.cx, e.h * 0.5, 0);
    camera.position.set(target.x + Math.sin(yaw) * Math.cos(pitch) * dist, target.y + Math.sin(pitch) * dist, Math.cos(yaw) * Math.cos(pitch) * dist);
    camera.near = Math.max(0.05, dist / 100);
    camera.far = dist * 4 + 100;
    camera.lookAt(target);
    camera.updateProjectionMatrix();
    renderer.render(scene, camera);
  });
  renderer.setScissorTest(false);
  void dpr;
}

let last = performance.now();
renderer.setAnimationLoop(() => {
  const now = performance.now();
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (turning) yaw += dt * 0.25;
  if (!params.has('still')) for (const c of cells) c.bike?.tick?.(dt);
  obstacles.update(things, 0, (o) => {
    const at = byId.get(o.id);
    return { x: at ? at.cell * SPACING + at.piece.x : 0, y: 0 };
  }, params.has('still') ? 0 : dt);
  draw();
});

// --- Controls ----------------------------------------------------------------------------------------------------

/** A tab's name as its button shows it. */
function tabName(f: Tab): string {
  const era = f.startsWith('riders-') ? (f.slice(7) as RiderEra) : null;
  return era ? `Riders: ${{ today: 'today', exo: 'exo', hover: 'hover', phase: 'phase', light: 'light', star: 'starship' }[era]}` : { walls: 'Smash walls', mechs: 'Mechs', tanks: 'Heavy tanks', crawlers: 'Crawlers', tiny: 'Tiny', small: 'Small', cars: 'Cars & vans', large: 'Large' }[f as Family | 'walls'];
}

const tabs = $('tabs');
for (const f of FAMILIES) {
  const b = document.createElement('button');
  b.dataset.family = f;
  const era = f.startsWith('riders-') ? (f.slice(7) as RiderEra) : null;
  const n = era ? 11 : f === 'walls' ? NEW_BARRICADES.length : SHOWROOM.filter((v) => v.fam === f).length;
  b.innerHTML = `${tabName(f)}<span class="count">+${n}</span>`;
  b.onclick = () => {
    family = f;
    focus = -1;
    zoom = 1;
    show();
  };
  tabs.appendChild(b);
}
const pal = $<HTMLSelectElement>('palette');
for (const p of PALETTES) {
  const o = document.createElement('option');
  o.value = p.id;
  o.textContent = p.name;
  o.selected = p.id === currentPalette().id;
  pal.appendChild(o);
}
pal.onchange = () => {
  // (a palette is set once, at load, as the garage and the workshop do: the page reloads in it)
  const q = new URLSearchParams(location.search);
  q.set('palette', pal.value);
  q.set('family', family);
  location.search = q.toString();
};
$('turn').onclick = () => {
  turning = !turning;
  $('turn').setAttribute('aria-pressed', String(turning));
};
$('build').onclick = () => {
  build++;
  show();
};
$('dice').onclick = () => {
  dice = (dice + 1) % 128;
  show();
};
$('newOnly').onclick = () => {
  newOnly = !newOnly;
  focus = -1;
  show();
};

// Drag turns every model together; a tap (little movement) picks a cell to see alone, or goes back to the family.
const pointers = new Map<number, { x: number; y: number }>();
let moved = 0;
let pinch = 0;
canvas.addEventListener('pointerdown', (e) => {
  canvas.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  moved = 0;
  if (pointers.size === 2) {
    const [a, b] = [...pointers.values()];
    pinch = Math.hypot(a.x - b.x, a.y - b.y);
  }
});
canvas.addEventListener('pointermove', (e) => {
  const p = pointers.get(e.pointerId);
  if (!p) return;
  const dx = e.clientX - p.x;
  const dy = e.clientY - p.y;
  p.x = e.clientX;
  p.y = e.clientY;
  if (pointers.size === 2) {
    const [a, b] = [...pointers.values()];
    const d = Math.hypot(a.x - b.x, a.y - b.y);
    if (pinch) zoom = Math.min(4, Math.max(0.4, zoom * (d / pinch)));
    pinch = d;
    moved += 10;
    return;
  }
  moved += Math.abs(dx) + Math.abs(dy);
  yaw -= dx * 0.01;
  pitch = Math.min(1.35, Math.max(-0.05, pitch + dy * 0.006));
});
const up = (e: PointerEvent) => {
  const had = pointers.delete(e.pointerId);
  if (!had || pointers.size || moved > 6) return;
  // A tap: the cell under it alone, or back to the family.
  if (focus >= 0) focus = -1;
  else {
    const r = canvas.getBoundingClientRect();
    const x = e.clientX - r.left;
    const y = e.clientY - r.top;
    focus = layout().findIndex((c) => x >= c.x && x < c.x + c.w && y >= c.y && y < c.y + c.h);
  }
  zoom = 1;
  captions();
  if (focus >= 0) showNote(cells[focus]?.id ?? '');
};
canvas.addEventListener('pointerup', up);
canvas.addEventListener('pointercancel', (e) => pointers.delete(e.pointerId));
canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  zoom = Math.min(4, Math.max(0.4, zoom * Math.exp(-e.deltaY * 0.001)));
}, { passive: false });
new ResizeObserver(() => captions()).observe($('stage'));

// --- Comments ----------------------------------------------------------------------------------------------------
// (Ed, 2026-12-20: a comment on each family and each model, kept on the device, copied out as one block to paste to
// the coordinator; `showroomComments.ts`. Hidden with `&still`, the pictures' switch, so the showroom's frames are as
// they were.)

declare const __BUILD__: string;
const BUILD = typeof __BUILD__ === 'string' ? __BUILD__ : 'dev';
const store = (() => {
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
})();
let notes: ShowroomNotes = loadNotes(store);
let saveFailed = false;

function esc(s: string): string {
  return s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
}

function updateCount(): void {
  const n = countNotes(notes);
  $('notesCount').textContent = String(n);
  $('notesCount').classList.toggle('zero', n === 0);
}

/** The panel's boxes for this tab: the family as a whole, then each model in the tab's order. */
function renderNotes(): void {
  if (STILL) return;
  updateCount();
  $('notesTitle').textContent = tabName(family);
  const rows = [{ id: '', label: `${tabName(family)}: the family as a whole`, fresh: false, family: true }, ...cells.map((c) => ({ id: c.id, label: c.label, fresh: c.fresh, family: false }))];
  $('notesList').innerHTML = rows
    .map((r, i) => {
      const tag = r.family ? '' : r.fresh ? '<span class="tag new">new</span>' : '<span class="tag now">now</span>';
      return `<div class="item${r.family ? ' fam' : ''}" data-cell="${esc(r.id)}"><label for="note${i}">${tag}${esc(r.label)}</label><textarea id="note${i}" rows="2" placeholder="${r.family ? 'A comment on the whole family' : 'Your comment on this one'}"></textarea></div>`;
    })
    .join('');
  rows.forEach((r, i) => {
    const area = $<HTMLTextAreaElement>(`note${i}`);
    area.value = notes[noteKey(family, r.id)]?.text ?? '';
    area.addEventListener('input', () => {
      const changed = setNote(notes, { text: area.value, tab: family, tabName: tabName(family), cell: r.id, name: r.family ? '' : r.label, fresh: r.fresh, order: i });
      if (!changed) return;
      saveFailed = !saveNotes(store, notes);
      $('notesSaved').textContent = saveFailed ? 'Could not save on this device (private browsing?): copy your comments before leaving.' : 'Saved on this device.';
      updateCount();
      area.closest('.item')!.classList.toggle('has', !!area.value.trim());
    });
    area.addEventListener('blur', () => captions());
    area.closest('.item')!.classList.toggle('has', !!area.value.trim());
  });
}

/** On a desktop the panel is a column at the right, under the header (so its buttons stay in reach); on a phone, the whole screen. */
function placeNotes(): void {
  $('notes').style.top = window.innerWidth >= 900 ? `${document.querySelector('header')!.getBoundingClientRect().bottom}px` : '';
}

function openNotes(open: boolean): void {
  placeNotes();
  $('notes').classList.toggle('open', open);
  $('notesBtn').setAttribute('aria-pressed', String(open));
  if (!open) captions();
}

/** Open the panel at a model's box (a tap on a model while the panel is open, or *Comments* while one is alone). */
function showNote(id: string): void {
  if (!$('notes').classList.contains('open')) return;
  const item = [...document.querySelectorAll<HTMLElement>('#notesList .item')].find((e) => e.dataset.cell === id);
  if (!item) return;
  item.scrollIntoView({ block: 'nearest' });
  item.classList.add('flash');
  setTimeout(() => item.classList.remove('flash'), 900);
}

function toast(msg: string): void {
  const t = $('toast');
  t.textContent = msg;
  t.style.display = 'block';
  setTimeout(() => (t.style.display = 'none'), 2200);
}

async function copyNotes(): Promise<void> {
  const text = commentsText(notes, FAMILIES, BUILD);
  (window as unknown as { __showroomCopied: string }).__showroomCopied = text;
  if (!countNotes(notes)) return toast('No comments yet: write one first');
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
  if (copied) {
    toast(`Copied ${countNotes(notes)} comment${countNotes(notes) === 1 ? '' : 's'}. Paste it to the coordinator.`);
    return;
  }
  // The clipboard was refused (iOS, sometimes): the text to select and copy by hand.
  $<HTMLTextAreaElement>('sheetText').value = text;
  $('sheet').classList.add('open');
  const area = $<HTMLTextAreaElement>('sheetText');
  area.focus();
  area.setSelectionRange(0, text.length);
}

if (STILL) document.body.classList.add('still');
else {
  $('notesBtn').onclick = () => {
    const open = !$('notes').classList.contains('open');
    openNotes(open);
    if (open && focus >= 0) showNote(cells[focus]?.id ?? '');
  };
  $('notesClose').onclick = () => openNotes(false);
  window.addEventListener('resize', placeNotes);
  for (const id of ['copyBtn', 'notesCopy']) $(id).onclick = () => void copyNotes();
  $('notesClear').onclick = () => {
    const count = countNotes(notes);
    if (!count) return toast('No comments to clear');
    if (!confirm(`Clear all ${count} comment${count === 1 ? '' : 's'} on this device, on every tab? Copy them first if you need them.`)) return;
    notes = {};
    saveNotes(store, notes);
    renderNotes();
    captions();
    $('notesSaved').textContent = '';
    toast('Comments cleared');
  };
  $('sheetSelect').onclick = () => {
    const area = $<HTMLTextAreaElement>('sheetText');
    area.focus();
    area.setSelectionRange(0, area.value.length);
  };
  $('sheetClose').onclick = () => $('sheet').classList.remove('open');
  if (params.has('comments')) openNotes(true);
}
(window as unknown as Record<string, unknown>).__showroomComments = { text: () => commentsText(notes, FAMILIES, BUILD), count: () => countNotes(notes) };

show();
