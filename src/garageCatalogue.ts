/**
 * The obstacle catalogue in the garage, for review: garage.html?catalogue&page=…
 * Each cell is one variant (one build), framed to fit, its number floating
 * over it and its name and size class underneath. Pages:
 *
 *   tiny     2, 3 and 5: cones, tyres, trolleys, drums, signs, and the old ladder's pieces
 *   small    7, 11 and 13: motorbike wrecks, vending machines, barriers, skips, kiosks, generators
 *   cars     17 and 19: every body in every pose, taxis, police, SUVs, burnt-out, on its side
 *   paint    one car in every faded paint, and the liveries
 *   large    vans (23 to 31), trucks and buses (37 to 43), tankers and lorries (47 to 61)
 *   huge     67 and up: the overpass pillar, the stacks, the crane, the billboard, the rocket, a spire
 *   two      every two-lane piece, a number over each column
 *   across   every long vehicle on a diagonal across two lanes, full size: on its wheels, its side, its roof, either end nearer
 *   wide     the long vehicles on a diagonal across three and four lanes; each lane's number where the rules stand it
 *   walls    the six barricades for smash walls: all small primes, then mixed sizes round a gate
 *   angles   cars and vans at many angles
 *   moving   every kind with idle motion (turrets, guns, legs, torsos, radar, drills, washing), one build each, moving
 *   tanks    every tank (one, two and three lanes), each build, turned ones too, turrets aimed their own way
 *
 * &palette=steel (any palette id) paints it in another palette.
 */
import * as THREE from 'three';
import { currentPalette, live } from './render/colors';
import { HAZARD, Obstacles } from './render/obstacles';
import type { Model } from './render/obstacleModels';
import { barricadeModel, catalogueModel, CATALOGUE, CAMO_PREVIEW, diagonalBoxes, LINE_GALLERY, LINE_PREVIEW, MACHINES, MECH_VARIANTS, variantModel, type Variant } from './render/obstacleCatalogue';
import { BARRICADES, BARRICADE_NAMES, CAR_PAINTS, posed, POLICE, TAXI, type Barricade, type Gate } from './render/obstacleKit';
import { Kit } from './render/obstacleModels';
import { CLASS_NAMES, CLASS_SHAPE, classForLevel, colossusTier, spanPrimes, type SizeClass } from './sim/sizeClasses';
import { OBSTACLE_SCALE, type Obstacle } from './sim/sim';
import { nthPrime, primeIndex } from './sim/primes';
import { makeGlowTexture } from './render/world';
import { tuning } from './sim/tuning';

interface Piece {
  model: Model;
  level: number;
  /** across the cell, metres as drawn */
  x: number;
  /** along the road, metres (a lane of a long vehicle on a diagonal stands where the vehicle crosses it) */
  d?: number;
  bare?: boolean;
}
interface Cell {
  caption: string;
  pieces: Piece[];
}

/** Where the camera looks from in a cell (&view=): from behind a little to one side, the side, the front, high, three-quarter from the front. */
const VIEWS: Record<string, [number, number, number]> = { back: [6, 4, 10], side: [12, 3, 1.5], front: [-6, 4, -10], high: [5, 13, 7], quarter: [-9, 4, -7] };

/** A prime that stands for a class (its first). */
const PRIME: Record<SizeClass, number> = { cone: 2, tyres: 3, barrel: 5, wreck: 7, skip: 11, car: 17, van: 23, truck: 37, heavy: 47, huge: 67, industry: 67, war: 101, titan: 149, colossus: 1009 };

function variantCells(classes: SizeClass[], lanes: 1 | 2): Cell[] {
  const cells: Cell[] = [];
  for (const v of CATALOGUE) {
    if (v.lanes !== lanes) continue;
    for (const cls of v.classes) {
      if (!classes.includes(cls)) continue;
      const builds = lanes === 2 ? 1 : v.builds;
      for (let b = 0; b < builds; b++) cells.push(variantCell(v, b, cls));
      if (lanes === 2) break;
    }
  }
  return cells;
}

function variantCell(v: Variant, b: number, cls: SizeClass, variation = 0): Cell {
  const model = variantModel(v, b, cls, variation);
  const p = PRIME[cls];
  const pieces: Piece[] = [{ model, level: p, x: 0 }];
  // Each column its own prime of the same class (2, 3, 5 and 7 are classes of one prime, so both columns carry it).
  if (v.lanes === 2) pieces.push({ model, level: classForLevel(nthPrime(primeIndex(p) + 1)) === cls ? nthPrime(primeIndex(p) + 1) : p, x: 2.4, bare: true });
  // Three or four lanes of a long vehicle: each lane its own prime of the class.
  if (v.lanes >= 3 && (cls === 'truck' || cls === 'heavy')) {
    const primes = spanPrimes(p, v.lanes, 0);
    pieces[0].level = primes[0];
    for (let i = 1; i < v.lanes; i++) pieces.push({ model, level: primes[i], x: 2.4 * i, bare: true });
  }
  return { caption: `${model.name} · ${CLASS_NAMES[cls]}`, pieces };
}

/**
 * Every long vehicle on a diagonal across `lanes` lanes (layDiagonal), each way it lies, either end the nearer, at two
 * ids' facings: each lane's number over it where the rules stand that lane, its own prime of the class.
 */
function diagonalCells(lanes: (2 | 3 | 4)[]): Cell[] {
  const cells: Cell[] = [];
  for (const v of CATALOGUE) {
    if (!v.diagonal || !lanes.includes(v.lanes as 2 | 3 | 4)) continue;
    const cls = v.classes[0] as 'truck' | 'heavy';
    const box = { L: CLASS_SHAPE[cls].halfLength, W: CLASS_SHAPE[cls].halfWidth, H: CLASS_SHAPE[cls].height };
    for (let b = 0; b < v.builds; b++) for (const variation of [0, 1]) {
      const model = variantModel(v, b, cls, variation);
      const zs = diagonalBoxes(box, v.lanes, b & 1 ? 1 : -1)!;
      const primes = spanPrimes(PRIME[cls], v.lanes, 0);
      const pieces: Piece[] = zs.map((z, lane) => ({ model, level: primes[lane], x: lane * tuning.laneWidth, d: -z * OBSTACLE_SCALE, bare: lane > 0 }));
      cells.push({ caption: `${model.name} · ${CLASS_NAMES[cls]}`, pieces });
    }
  }
  return cells;
}

/** One car in each faded paint, then the liveries. */
function paintCells(): Cell[] {
  const s = CLASS_SHAPE.car;
  const box = { L: s.halfLength, W: s.halfWidth, H: s.height };
  const cells: Cell[] = [];
  const names = ['dull red', 'sun-bleached blue', 'primer grey', 'cream', 'maroon', 'sage', 'teal', 'rust brown', 'off-white', 'slate', 'plum'];
  const make = (paint: number, livery: 'plain' | 'taxi' | 'police', name: string) => {
    const k = new Kit(paint);
    k.tint = livery === 'plain' ? 1 : 0.6;
    const top = posed(k, { body: 'saloon', len: box.L * 2 * 0.97, width: box.W * 2 * 0.97, height: box.H * 0.84, wheel: 0.34, paint, livery, lights: 'on', hazards: livery === 'plain' }, 'forward');
    const geo = k.build();
    const model: Model = { ...geo, top, light: new THREE.Color(1, 0.6, 0.1), lightPower: 20, flickers: false, debris: new THREE.Color(paint), front: box.L, halfWidth: box.W };
    cells.push({ caption: name, pieces: [{ model, level: 17, x: 0 }] });
  };
  CAR_PAINTS.forEach((c, i) => make(c, 'plain', names[i]));
  make(TAXI, 'taxi', 'taxi ochre');
  make(POLICE, 'police', 'police');
  return cells;
}

/**
 * The big machines (tuning.bigMachines): every variant, each column of a two- or three-lane piece with its
 * own prime of the class, and the tank family's tanks of those classes (67 to 97 is light mechs and heavy tanks since
 * Ed, 2026-12-09). &builds=all shows every build (as found, another pose, burning).
 */
function machineCells(params: URLSearchParams): Cell[] {
  const cells: Cell[] = [];
  const all = params.get('builds') === 'all';
  const tier = params.get('tier');
  const tanks = CATALOGUE.filter((v) => v.tank && ['industry', 'war', 'titan'].includes(v.classes[0]));
  for (const v of [...MACHINES, ...tanks]) {
    const cls = v.classes[0];
    if (tier && cls !== tier) continue;
    for (let b = 0; b < (all ? v.builds : 1); b++) {
      const model = variantModel(v, b, cls);
      const p = PRIME[cls];
      const pieces: Piece[] = [];
      for (let lane = 0; lane < v.lanes; lane++) {
        const q = nthPrime(primeIndex(p) + lane + (cls === 'industry' ? 2 : 1));
        pieces.push({ model, level: q, x: lane * tuning.laneWidth, bare: lane > 0 });
      }
      cells.push({ caption: `${model.name} · ${CLASS_NAMES[cls]}`, pieces });
    }
  }
  return cells;
}

/**
 * The heavy mechs (mechs.ts; Ed, 2026-12-08: "Show me some proper mechs"): each design as a one-lane titan.
 * &builds=all shows every build; &face=toward faces you.
 */
function mechCells(params: URLSearchParams): Cell[] {
  const cells: Cell[] = [];
  const all = params.get('builds') === 'all';
  const toward = params.get('face') === 'toward' ? 3 : 0;
  for (const v of MECH_VARIANTS) {
    for (let b = 0; b < (all ? v.builds : 1); b++) {
      const model = variantModel(v, all ? b : b + toward, 'titan');
      cells.push({ caption: model.name ?? v.name, pieces: [{ model, level: 151, x: 0 }] });
    }
  }
  return cells;
}

/**
 * Ed's five concepts (mechConcepts.ts; Ed, 2026-12-10: "Some other mech concepts you might like to make while you're at
 * it"), each in its class and lanes: the armoured brick and the crouched gunner (line mechs, 101 to 199), the egg walker
 * (a scout), the hunchback (two lanes) and the stilt lander (three). `&builds=all` as found, another pose, burning.
 */
function conceptCells(params: URLSearchParams): Cell[] {
  const cells: Cell[] = [];
  const byId = (id: string): Variant => CATALOGUE.find((v) => v.id === id)!;
  const all = params.get('builds') === 'all';
  const list: [string, SizeClass, string][] = [
    ['bastion-mech-titan', 'titan', 'armoured brick (line, 149 to 199)'], ['hunker-mech-titan', 'titan', 'crouched gunner (line, 149 to 199)'],
    ['ovoid-scout', 'industry', 'egg walker (scout, 67 to 97)'], ['hunch-mech-titan', 'titan', 'hunchback (siege, two lanes)'], ['stilt-lander', 'titan', 'stilt lander (siege, three lanes)'],
  ];
  for (const [id, cls, name] of list) for (let b = 0; b < (all ? 3 : 1); b++) {
    const v = byId(id);
    const model = variantModel(v, b, cls, Number(params.get('variation') ?? 0));
    const pieces: Piece[] = [];
    for (let lane = 0; lane < v.lanes; lane++) pieces.push({ model, level: PRIME[cls] ?? 149, x: lane * tuning.laneWidth, bare: lane > 0 });
    cells.push({ caption: all ? `${name}, ${v.buildName ? v.buildName(b) : b}` : name, pieces });
  }
  return cells;
}

/**
 * Every mech in the game, for the review of the family (Ed, 2026-12-10: "review all of the mechs in the game and make
 * them coherent, and not just different sized versions of each other"): a car for scale, the scout mechs, the drone
 * tank, the line mechs of 101 to 139, the siege mechs over two and three lanes, the six heavy mechs, the felled
 * mechs, and the mechs as colossi at 1,009 and at a million. With &scale=true every cell is drawn at one scale.
 */
function familyCells(params: URLSearchParams): Cell[] {
  const cells: Cell[] = [];
  // &factions: the line mechs in the factions' liveries (question 567): every design, the factions in turn, half facing you.
  // &camo=0 (1, 2): the whole-body patterns (camo.ts), a row each, four colour sets across; all twelve over three pages.
  if (params.has('camo')) {
    const page = Math.max(0, Math.min(2, Number(params.get('camo')) || 0));
    for (let i = 0; i < 20; i++) {
      const b = i + 20 * page;
      cells.push({ caption: CAMO_PREVIEW.buildName!(b), pieces: [{ model: variantModel(CAMO_PREVIEW, b, 'titan', i), level: 151, x: 0 }] });
    }
    return cells;
  }
  // &line (=0 or 1, a page of 24 each): line mechs from the generator, each design with parts of others (mechs.ts linePlan).
  if (params.has('line')) {
    const page = Math.max(0, Math.min(1, Number(params.get('line')) || 0));
    for (let i = 0; i < 24; i++) {
      const b = i + 24 * page;
      cells.push({ caption: LINE_GALLERY.buildName!(b), pieces: [{ model: variantModel(LINE_GALLERY, b, 'war', i), level: 113, x: 0 }] });
    }
    return cells;
  }
  if (params.has('factions')) {
    for (let i = 0; i < 12; i++) {
      // Each faction twice: once facing away (top row), once facing you (bottom row), on another design.
      const b = (i < 6 ? i : (i + 3) % 6) + 6 * (i % 6) + (i >= 6 ? 36 : 0);
      const model = variantModel(LINE_PREVIEW, b, 'titan', i);
      cells.push({ caption: LINE_PREVIEW.buildName!(b), pieces: [{ model, level: 151, x: 0 }] });
    }
    return cells;
  }
  const byId = (id: string): Variant => CATALOGUE.find((v) => v.id === id)!;
  const add = (v: Variant, b: number, cls: SizeClass, caption: string, variation = 0, tier = 0, level = PRIME[cls] ?? 211): void => {
    const model = variantModel(v, b, cls, variation, tier);
    const pieces: Piece[] = [];
    for (let lane = 0; lane < v.lanes; lane++) pieces.push({ model, level, x: lane * tuning.laneWidth, bare: lane > 0 });
    cells.push({ caption, pieces });
  };
  const toward = params.get('face') === 'toward';
  // &tracks: the mechs on tracks over two and more lanes (Ed, 2026-12-10: "Why one-lane? These look much better with 2
  // and 3 lane ones"): the two-lane siege mechs and hunchbacks, and the giants standing on tracks (build 9).
  if (params.has('tracks')) {
    add(byId('light-mech-tracks'), toward ? 3 : 0, 'industry', 'siege mech on tracks (67 to 97)');
    add(byId('war-mech-tracks'), toward ? 3 : 0, 'titan', 'siege mech on tracks (149 to 199)');
    add(byId('hunch-tracks-titan'), toward ? 3 : 0, 'titan', 'hunchback on tracks (149 to 199)');
    for (const n of [3, 4, 5]) add(byId(`giant-mech-${n}`), 9, 'colossus', `giant mech over ${n} lanes, on tracks`, 0, colossusTier(1009), 1009);
    return cells;
  }
  add(byId('car'), 0, 'car', 'car (17), for scale');
  for (let i = 0; i < 2; i++) add(byId('scout-truck'), 0, 'truck', `scout mech (37 to 46) #${i + 1}`, i * 3 + (toward ? 1 : 0), 0, 41);
  for (let i = 0; i < 2; i++) add(byId('scout-heavy'), 0, 'heavy', `scout mech (47 to 61) #${i + 1}`, i * 5 + (toward ? 1 : 0), 0, 53);
  add(byId('drone-tank'), 0, 'car', 'drone tank (17, 19)');
  for (let i = 0; i < 2; i++) add(byId('line-mech'), 0, 'war', `line mech (101 to 139) #${i + 1}`, i * 7 + (toward ? 1 : 0));
  for (let i = 0; i < 3; i++) add(byId('light-mech'), 0, 'industry', `scout mech (67 to 97) #${i + 1}`, i * 5 + (toward ? 1 : 0));
  add(byId('light-mech-striding'), 0, 'industry', 'siege mech (67 to 97)');
  for (const v of MECH_VARIANTS) add(v, toward ? 3 : 0, 'titan', `${v.name} (149 to 199)`);
  add(byId('war-mech-striding'), 0, 'titan', 'siege mech, two lanes (149 to 199)');
  add(byId('siege-mech-3'), 0, 'titan', 'siege mech, three lanes');
  add(byId('felled-titan-2'), 0, 'titan', 'felled mech, two lanes');
  add(byId('felled-titan-3'), 0, 'titan', 'felled mech, three lanes');
  add(byId('war-mech'), 0, 'colossus', 'mech as colossus at 1,009', 0, colossusTier(1009), 1009);
  add(byId('war-mech-striding'), 0, 'colossus', 'striding colossus at 1,009', 0, colossusTier(1009), 1009);
  add(byId('war-mech'), 0, 'colossus', 'mech as colossus at a million', 0, colossusTier(1000003), 1000003);
  return cells;
}

/**
 * The tanks (tanks.ts; Ed, 2026-12-08): every tank kind in every build, each column with its own prime of the class,
 * a different variation per cell so the turrets and guns aim their own ways; then each one-lane kind turned as far
 * as it turns. &class=van (or car, truck, heavy, war, titan) shows one class.
 */
function tankCells(params: URLSearchParams): Cell[] {
  const cells: Cell[] = [];
  const only = params.get('class');
  for (const v of CATALOGUE) {
    if (!v.tank) continue;
    for (const cls of v.classes) {
      if (only && cls !== only) continue;
      const angles = v.angles ?? 1;
      const builds: number[] = [];
      for (let b = 0; b < v.builds; b++) builds.push(b);
      // Turned: each angle class beyond straight, on the first two builds (away and toward).
      for (let a = 1; a < angles; a++) for (let b = 0; b < Math.min(2, v.builds); b++) builds.push(a * v.builds + b);
      for (const b of builds) {
        const model = variantModel(v, b, cls, (b * 7 + 3) % 128);
        const p = PRIME[cls];
        const pieces: Piece[] = [];
        for (let lane = 0; lane < v.lanes; lane++) {
          const q = lane ? nthPrime(primeIndex(p) + lane) : p;
          pieces.push({ model, level: classForLevel(q) === cls || v.lanes === 3 ? q : p, x: lane * tuning.laneWidth, bare: lane > 0 });
        }
        cells.push({ caption: `${model.name} · ${CLASS_NAMES[cls]}`, pieces });
      }
    }
  }
  return cells;
}

/**
 * Everything with idle motion (motion.ts; Ed, 2026-12-08: "the barrel turns, mechs move"): the first build of each
 * kind that moves, in each class it stands for, each lane its own prime; then the squatted freight pods.
 */
function movingCells(): Cell[] {
  const cells: Cell[] = [];
  for (const v of CATALOGUE) {
    const cls = v.classes[0];
    const b = Array.from({ length: v.builds }, (_, i) => i).find((i) => variantModel(v, i, cls).moves);
    if (b === undefined) continue;
    const model = variantModel(v, b, cls);
    const p = PRIME[cls];
    const pieces: Piece[] = [];
    for (let lane = 0; lane < v.lanes; lane++) pieces.push({ model, level: lane ? nthPrime(primeIndex(p) + lane) : p, x: lane * tuning.laneWidth, bare: lane > 0 });
    cells.push({ caption: `${model.name} · ${CLASS_NAMES[cls]}`, pieces });
  }
  const pods = catalogueModel(71, 0);
  cells.push({ caption: `${pods.name} (dish, washing)`, pieces: [{ model: pods, level: 71, x: 0 }] });
  return cells;
}

/**
 * The huge band's colossi (tuning.hugeVehicles; Ed, 2026-12-08, question 491) as drawn at a number (&n=, 1,009 by
 * default; &n=1000003 or &n=999999937 to see them grown), each lane its number.
 */
function colossusCells(params: URLSearchParams): Cell[] {
  const n = Math.max(211, Number(params.get('n')) || 1009);
  const tier = colossusTier(n);
  const cells: Cell[] = [];
  for (const v of CATALOGUE) {
    if (!v.classes.includes('colossus')) continue;
    const model = variantModel(v, 0, 'colossus', 0, tier);
    const pieces: Piece[] = [];
    for (let lane = 0; lane < v.lanes; lane++) pieces.push({ model, level: n, x: lane * tuning.laneWidth, bare: lane > 0 });
    cells.push({ caption: `${model.name} · colossus at ${n}`, pieces });
  }
  // (No spire for scale: since Ed, 2026-12-08, every huge thing is a colossus.)
  return cells;
}

function hugeCells(): Cell[] {
  const cells: Cell[] = [];
  for (let i = primeIndex(67); i <= primeIndex(101); i++) {
    const p = nthPrime(i);
    const model = catalogueModel(p, 0);
    cells.push({ caption: `${p} · ${model.name}`, pieces: [{ model, level: p, x: 0 }] });
  }
  return cells;
}

/** What the big lanes of a mixed wall would carry, by the class their piece belongs to (a proposal). */
const BLOCK_PRIME: Record<Barricade, number[]> = {
  police: [17, 19], concrete: [11, 13], containers: [37, 41], tyres: [7], scrap: [17, 19], shields: [23, 29],
};

/**
 * Each barricade twice. Most walls stay as they are (Ed): every lane the wall's small prime, so every lane
 * is the gate. Some mix sizes: big pieces either side of a gate one or two lanes wide that carries it.
 */
function wallCells(): Cell[] {
  const cells: Cell[] = [];
  BARRICADES.forEach((design, n) => {
    const prime = [2, 3, 2, 3, 2, 3][n];
    const allGate = (lane: number): Gate => (design === 'police' ? (lane % 2 ? 'right' : 'left') : 'one');
    cells.push({
      caption: `smash wall of ${prime}s: ${BARRICADE_NAMES[design]}`,
      pieces: Array.from({ length: 6 }, (_, lane) => ({ model: barricadeModel(design, lane, allGate(lane)), level: prime, x: (lane - 2.5) * 2.4 })),
    });
    // A gate of two lanes (lanes 2 and 3) or one (lane 4), big pieces elsewhere.
    const two = n % 2 === 0;
    const part = (lane: number): Gate | 'block' => (two ? (lane === 2 ? 'left' : lane === 3 ? 'right' : 'block') : lane === 4 ? 'one' : 'block');
    cells.push({
      caption: `mixed: ${BARRICADE_NAMES[design]}, a gate of ${two ? 'two lanes' : 'one lane'}`,
      pieces: Array.from({ length: 6 }, (_, lane) => {
        const p = part(lane);
        return { model: barricadeModel(design, lane, p), level: p === 'block' ? BLOCK_PRIME[design][lane % BLOCK_PRIME[design].length] : prime, x: (lane - 2.5) * 2.4 };
      }),
    });
  });
  return cells;
}

/** Cars and vans at their angles: every class of turn but straight. */
function angleCells(): Cell[] {
  const cells: Cell[] = [];
  const want: [string, number[], number[]][] = [
    ['car', [0, 1, 2, 3, 5, 6, 7, 8], [1, 2, 3]],
    ['sports', [0, 1], [1, 2, 3]],
    ['future', [0, 1], [1, 2]],
    ['cyber', [0, 1], [1, 2]],
    ['battle-car', [0, 1], [1, 2]],
    ['taxi', [0, 1], [1]],
    ['police', [0, 1], [1]],
    ['van', [0, 1], [1]],
    ['battle-van', [0, 1], [1]],
  ];
  for (const [id, bases, classes] of want) {
    const v = CATALOGUE.find((x) => x.id === id)!;
    const cls: SizeClass = v.classes[0];
    for (const a of classes) for (const b of bases) cells.push(variantCell(v, a * v.builds + b, cls));
  }
  return cells;
}

export function catalogueSheet(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.OrthographicCamera, params: URLSearchParams): void {
  const page = params.get('page') ?? 'tiny';
  const cells: Cell[] =
    page === 'tiny' ? variantCells(['cone', 'tyres', 'barrel'], 1)
      : page === 'small' ? variantCells(['wreck', 'skip'], 1)
        : page === 'cars' ? variantCells(['car'], 1)
          : page === 'paint' ? paintCells()
            : page === 'large' ? variantCells(['van', 'truck', 'heavy'], 1)
              : page === 'angles' ? angleCells()
              : page === 'across' ? diagonalCells([2])
              : page === 'wide' ? diagonalCells([3, 4])
              : page === 'huge' ? hugeCells()
              : page === 'machines' ? machineCells(params)
              : page === 'colossi' ? colossusCells(params)
              : page === 'mechs' ? mechCells(params)
              : page === 'family' ? familyCells(params)
              : page === 'concepts' ? conceptCells(params)
              : page === 'tanks' ? tankCells(params)
              : page === 'moving' ? movingCells()
                : page === 'two' ? variantCells(['cone', 'tyres', 'barrel', 'wreck', 'skip', 'car', 'van', 'truck', 'heavy', 'huge'], 2)
                  : wallCells();
  // &only=3 (or 3,5,9): just those cells, large.
  const only = params.get('only');
  if (only) {
    const keep = only.split(',').map(Number);
    cells.splice(0, cells.length, ...cells.filter((_, i) => keep.includes(i)));
  }
  const titles: Record<string, string> = {
    tiny: 'Tiny, one lane (2, 3, 5)', small: 'Wrecks and small, one lane (7, 11, 13)', cars: 'Cars, one lane (17, 19): bodies, poses, liveries, damage',
    paint: 'Faded paints and liveries (tinted toward the palette)', large: 'Vans (23 to 31), large (37 to 61), one lane', huge: 'Huge, one lane (67 and up)',
    two: 'Two-lane pieces: a number over each column', walls: 'Smash walls: each barricade all small primes, then mixed around a gate',
    angles: 'Cars and vans at many angles (turn picked from the id; shrunk to stay in the lane)',
    across: 'Long vehicles on a diagonal across two lanes, full size (rules: tuning.diagonalPairs): each lane\'s number where it stands',
    wide: 'Long vehicles on a diagonal across three and four lanes, full size (rules: tuning.wideVehicles)',
    machines: 'Big machines: light mechs and heavy tanks (67 to 97), war machines (101 to 139), titans (149 to 199, and their arches); a number over each lane',
    moving: 'Idle motion: turrets traversing, guns lifting, legs and torsos shifting, radar, drills, washing (drawing only)',
    tanks: 'Tanks: one lane (cars, vans, large, war machines), two lanes, three lanes (titans); turrets and guns aimed their own ways',
    mechs: 'Heavy mechs: one lane, feet in it, shoulders and arms over the lanes beside it',
    colossi: 'Colossi: the huge band\'s vehicles and machines (211 up, with the spires), grown for the number',
  };
  document.querySelector('p')!.textContent = `${titles[page] ?? page} · ${currentPalette().name}`;

  // Light it more as the road does: the palette's sky and ground light, and a plain key light instead of the garage's neon rim.
  scene.traverse((o) => {
    if (o instanceof THREE.HemisphereLight) {
      o.color.copy(live.hemiSky.color);
      o.groundColor.copy(live.hemiGround.color);
      o.intensity = 1.8;
    } else if (o instanceof THREE.DirectionalLight) {
      if (o.position.z < 0) o.intensity = 0;
      else o.color.setRGB(1, 0.95, 0.88);
    }
  });
  const obstacles = new Obstacles(makeGlowTexture());
  scene.add(obstacles.group);
  if (params.has('hazard')) obstacles.hazard = Number(params.get('hazard'));
  obstacles.hazardCalm = params.has('hzcalm') ? Number(params.get('hzcalm')) || 0 : 1;
  if (params.has('mechmotion')) obstacles.mechMotion.value = Number(params.get('mechmotion')) || 0;
  if (params.has('mechtrack')) obstacles.mechTrack.value = Number(params.get('mechtrack')) || 0;
  if (params.has('obstaclemotion')) obstacles.idleRate = Number(params.get('obstaclemotion')) || 0;
  const models = new Map<number, Model>();
  const bare = new Set<number>();
  const things: Obstacle[] = [];
  const xs = new Map<number, number>();
  const SPACING = 300;
  cells.forEach((cell, i) => {
    for (const p of cell.pieces) {
      const id = things.length + 1;
      models.set(id, p.model);
      if (p.bare) bare.add(id);
      xs.set(id, i * SPACING + p.x);
      things.push({ id, kind: 'skip', row: 0, lane: i, d: p.d ?? 0, level: p.level, size: 1, passed: false, v: 0, targetV: 0, targetLane: i, signal: 0, think: 0 });
    }
  });
  obstacles.models = (o) => models.get(o.id)!;
  obstacles.bare = (o) => bare.has(o.id);
  (window as unknown as Record<string, unknown>).garageObstacles = obstacles;

  const cols = Number(params.get('cols')) || (cells.length > 30 ? 7 : cells.length > 16 ? 6 : cells.length > 9 ? 5 : cells.length > 4 ? 4 : 3);
  const captions = cells.map((c) => {
    const d = document.createElement('div');
    d.style.cssText = 'position:fixed;font-size:11px;letter-spacing:.04em;opacity:.85;text-align:center;pointer-events:none;line-height:1.2';
    d.textContent = c.caption;
    document.body.appendChild(d);
    return d;
  });
  const taller = 1 + HAZARD.taller * Math.min(1, obstacles.hazard);
  // &scale=true: one scale for every cell, set by the tallest (the review of the mech family).
  const sameScale = params.get('scale') === 'true';
  const tallestAll = Math.max(...cells.flatMap((c) => c.pieces.map((p) => p.model.top))) * OBSTACLE_SCALE * taller;
  const scaleR = 0.5 * tallestAll * 1.15 + 0.2;
  const draw = () => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    renderer.setSize(w, h, false);
    const rows = Math.ceil(cells.length / cols);
    const top = 28;
    const cw = w / cols;
    const ch = (h - top) / rows;
    renderer.setScissorTest(true);
    cells.forEach((cell, i) => {
      const col = i % cols;
      const row = Math.floor(i / cols);
      const vx = col * cw;
      const vy = h - top - (row + 1) * ch;
      renderer.setViewport(vx, vy, cw, ch);
      renderer.setScissor(vx, vy, cw, ch);
      const x0 = Math.min(...cell.pieces.map((p) => p.x)) - (cell.pieces[0].model.halfWidth ?? 1.1) * 1.6;
      const x1 = Math.max(...cell.pieces.map((p) => p.x)) + (cell.pieces[0].model.halfWidth ?? 1.1) * 1.6;
      const tallest = Math.max(...cell.pieces.map((p) => p.model.top)) * OBSTACLE_SCALE * taller;
      // Room for the foot of the number floating above, on anything short enough to carry it overhead.
      const tall = tallest <= 5.25 ? tallest + 1.1 : tallest;
      const len = (cell.pieces[0].model.front ?? 2) * 2 * OBSTACLE_SCALE;
      const aspect = cw / (ch - 18);
      const r = sameScale ? scaleR : Math.max((0.5 * (x1 - x0 + len * (page === 'machines' || page === 'mechs' || page === 'family' || page === 'concepts' ? 0.8 : 0.35))) / aspect, 0.5 * tall * 1.15) + 0.2;
      const tallAt = sameScale ? scaleR / 1.15 * 2 * 0.5 : tall;
      camera.left = -r * aspect;
      camera.right = r * aspect;
      camera.top = r * 1.06;
      camera.bottom = -r * 0.94;
      camera.near = -300;
      camera.far = 300;
      const cx = i * SPACING + (x0 + x1) / 2;
      // &view=side, front or high: the same cell from another angle (default: from behind, a little to one side).
      const [ox, oy, oz] = VIEWS[params.get('view') ?? ''] ?? VIEWS.back;
      camera.position.set(cx + ox, tallAt / 2 + oy, oz);
      camera.lookAt(cx, tallAt / 2, 0);
      camera.position.y = tallAt / 2 + oy - 1;
      camera.updateProjectionMatrix();
      renderer.render(scene, camera);
      const c = captions[i];
      c.style.left = `${vx + 4}px`;
      c.style.width = `${cw - 8}px`;
      c.style.top = `${top + (row + 1) * ch - 16}px`;
    });
    renderer.setScissorTest(false);
    renderer.setViewport(0, 0, w, h);
  };
  let last = 0;
  renderer.setAnimationLoop((ms) => {
    obstacles.update(things, 0, (o) => ({ x: xs.get(o.id)!, y: 0 }), Math.min(0.1, (ms - last) / 1000), () => true);
    last = ms;
    draw();
  });
}
