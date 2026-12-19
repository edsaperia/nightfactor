import { makeBikeEnvironment, setBikeEnvironment } from './render/bike';
/**
 * Garage: the prime ladder. Twelve primes at a time, each with the bike the
 * game gives it, for working on the generator. Open garage.html; tap or press
 * a key for the next twelve. Add ?from=10 to start at the tenth prime.
 *
 * garage.html?obstacles shows the obstacle ladder instead: what stands for
 * each prime in the road, smallest first, plus an enemy rider.
 * garage.html?obstacles=close shows each of them on its own, framed to fit,
 * with its prime and name underneath.
 *
 * garage.html?eras shows every size of bike in every era (&measure: build times, draw calls, triangles).
 * garage.html?tiers shows every class of the bike ladder, from behind and three-quarters (&measure:
 * build times and draw calls per class): see `garageTiers.ts`.
 *
 * garage.html?faces shows bare-headed riders' face gear close up: see `garageFaces.ts`.
 *
 * garage.html?catalogue&page=tiny (small, cars, paint, large, huge, two, walls)
 * shows the obstacle catalogue for review: see `garageCatalogue.ts`.
 *
 * Colours are the current palette's: Ink and vermilion unless ?palette=steel
 * (any palette's id) says otherwise; on the prime ladder, P steps through the
 * palettes. garage.html?palettes shows every palette's prime scale side by side,
 * with how far apart neighbouring colours are (also as deuteranopia sees them).
 */
import * as THREE from 'three';
import type { Bike } from './render/bike';
import { currentPalette, hexNum, primeColor, setPalette } from './render/colors';
import { deltaEHex, deuteranopiaHex } from './render/colorMath';
import { PALETTES, primeHex } from './render/palettes';
import { makeLabel, setLabel } from './render/labels';
import { bikeForPrime } from './render/bikeBuild';
import { nthPrime } from './sim/primes';
import { HAZARD, obstacleName, Obstacles } from './render/obstacles';
import { kindForLevel, obstacleHeight, OBSTACLE_SCALE, OBSTACLE_SHAPE, type Obstacle } from './sim/sim';
import { makeGlowTexture } from './render/world';
import { catalogueSheet } from './garageCatalogue';
import { facesSheet } from './garageFaces';
import { tiersSheet } from './garageTiers';
import { erasSheet } from './garageEras';

const canvas = document.getElementById('garage') as HTMLCanvasElement;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
setBikeEnvironment(makeBikeEnvironment(renderer));
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.toneMapping = THREE.ACESFilmicToneMapping;

const params = new URLSearchParams(location.search);
setPalette(params.get('palette') ?? '');
// Again with the palette now in force: with no palette named the first line sets nothing, and the live colours
// (the enemy riders' hazard paint among them) would stay black.
setPalette(currentPalette().id);

const scene = new THREE.Scene();
scene.add(new THREE.HemisphereLight(0x8a80c0, 0x1a1020, 1.6));
const key = new THREE.DirectionalLight(0xfff0e0, 2.2);
key.position.set(3, 6, 5);
scene.add(key);
const rim = new THREE.DirectionalLight(0xff2bd6, 1.2);
rim.position.set(-4, 3, -5);
scene.add(rim);
/** Background and rim light in the palette's night and neon. */
function paintGarage(): void {
  scene.background = new THREE.Color(hexNum(currentPalette().night));
  rim.color.set(hexNum(currentPalette().neon[0]));
  document.body.style.background = currentPalette().night;
}
paintGarage();

const camera = new THREE.OrthographicCamera();
camera.layers.enable(1); // number labels live on their own layer
const COLS = 3;
const ROWS = 4;
const CELL_W = 4.2;
const CELL_H = 3.0;
let bikes: Bike[] = [];
const labels: THREE.Sprite[] = [];
let from = Number(new URLSearchParams(location.search).get('from')) || 0;

function populate(): void {
  for (const b of bikes) {
    scene.remove(b.group);
    b.dispose();
  }
  bikes = [];
  for (let i = 0; i < COLS * ROWS; i++) {
    const prime = nthPrime(from + i);
    const bike = bikeForPrime(prime);
    const x = ((i % COLS) - (COLS - 1) / 2) * CELL_W;
    const y = -Math.floor(i / COLS) * CELL_H;
    bike.group.position.set(x, y, 0);
    scene.add(bike.group);
    bikes.push(bike);
    if (!labels[i]) {
      labels[i] = makeLabel(0.8);
      scene.add(labels[i]);
    }
    labels[i].position.set(x - CELL_W * 0.32, y + 2.2, 5);
    setLabel(labels[i], String(prime), primeColor(prime));
  }
}

function resize(): void {
  const w = window.innerWidth;
  const h = window.innerHeight;
  renderer.setSize(w, h, false);
  const sheetW = COLS * CELL_W;
  const sheetH = ROWS * CELL_H;
  const scale = Math.max(sheetW / w, sheetH / h);
  camera.left = (-w * scale) / 2;
  camera.right = (w * scale) / 2;
  camera.top = (h * scale) / 2;
  camera.bottom = (-h * scale) / 2;
  camera.near = -50;
  camera.far = 50;
  camera.position.set(0, -((ROWS - 1) * CELL_H) / 2 + 1.1, 10);
  camera.updateProjectionMatrix();
}

function next(): void {
  from += COLS * ROWS;
  populate();
}
/** The next palette, keeping the same twelve primes. */
function nextPalette(): void {
  const i = PALETTES.findIndex((p) => p.id === currentPalette().id);
  setPalette(PALETTES[(i + 1) % PALETTES.length].id);
  paintGarage();
  populate();
  caption();
}
const caption = () => {
  document.querySelector('p')!.textContent = `Prime ladder, ${currentPalette().name}: tap or press any key for the next twelve, P for the next palette`;
};
if (!params.has('obstacles') && !params.has('palettes') && !params.has('catalogue') && !params.has('faces') && !params.has('tiers') && !params.has('eras')) {
  caption();
  window.addEventListener('pointerdown', next);
  window.addEventListener('keydown', (e) => (e.key === 'p' || e.key === 'P' ? nextPalette() : next()));
  window.addEventListener('resize', resize);
}

/** Every palette's prime scale as swatches, with the colour difference between neighbours. */
function paletteSheet(): void {
  canvas.style.display = 'none';
  document.body.style.background = '#0b0b0e';
  document.body.style.overflow = 'auto';
  document.body.style.height = 'auto';
  const primes = [2, 3, 5, 7, 11, 13, 17, 19, 23, 29, 31, 37];
  const beyond = [41, 43, 47, 53, 59];
  /** huge primes, each its own colour from the prime (hugeColours.ts) */
  const huge = [61, 67, 71, 10007, 10009, 10037, 1000003, 1000033, 1000037, 1000000007, 1000000009, 1000000021];
  const sheet = document.createElement('div');
  sheet.style.cssText = 'padding:40px 16px 24px;display:grid;gap:22px;max-width:1100px';
  const swatch = (c: string, label: string, small = false) =>
    `<div style="flex:1;min-width:0;text-align:center"><div style="height:${small ? 18 : 34}px;background:${c};border-radius:3px"></div>` +
    `<div style="font-size:10px;opacity:.75;margin-top:2px">${label}</div></div>`;
  for (const pal of PALETTES) {
    const scale = primes.map((p) => primeHex(pal, p));
    const de = scale.slice(1).map((c, i) => deltaEHex(scale[i], c));
    const dd = scale.slice(1).map((c, i) => deltaEHex(deuteranopiaHex(scale[i]), deuteranopiaHex(c)));
    const row = (cs: string[], labels: (string | number)[], small = false) =>
      `<div style="display:flex;gap:3px">${cs.map((c, i) => swatch(c, String(labels[i]), small)).join('')}</div>`;
    const block = document.createElement('section');
    block.dataset.palette = pal.id;
    block.innerHTML =
      `<div style="font-size:13px;letter-spacing:.08em;margin-bottom:6px">${pal.name} <span style="opacity:.5">(${pal.id})</span>` +
      ` <span style="opacity:.7">· neighbours ΔE ≥ ${Math.min(...de).toFixed(1)}, deuteranopia ≥ ${Math.min(...dd).toFixed(1)}</span></div>` +
      row(scale, primes) +
      `<div style="font-size:10px;opacity:.5;margin:6px 0 2px">as deuteranopia sees it</div>` +
      row(scale.map(deuteranopiaHex), primes, true) +
      `<div style="display:flex;gap:16px;margin-top:8px"><div style="flex:1">` +
      `<div style="font-size:10px;opacity:.5;margin-bottom:2px">41 to 59</div>${row(beyond.map((p) => primeHex(pal, p)), beyond, true)}</div>` +
      `<div style="flex:1"><div style="font-size:10px;opacity:.5;margin-bottom:2px">city: sky, haze, neon, windows, streetlight</div>` +
      row([`linear-gradient(${pal.sky.join(',')})`, pal.haze, ...new Set(pal.neon), ...pal.windows.slice(0, 3), pal.sodium], ['sky', 'haze', ...new Set(pal.neon), 'win', 'win', 'win', 'lamp'].map(() => ''), true) +
      `</div></div>` +
      `<div style="font-size:10px;opacity:.5;margin:6px 0 2px">huge primes: each its own colour, from the prime</div>` +
      row(huge.map((p) => primeHex(pal, p)), huge.map((p) => (p < 1e6 ? String(p) : `${(p / 1e6).toFixed(0)}M+${p % 1e6}`)), true);
    sheet.appendChild(block);
  }
  document.body.appendChild(sheet);
  document.querySelector('p')!.textContent = 'Palettes: each prime scale 2 to 37, as deuteranopia sees it, 41 to 59, the city light, and huge primes';
}

const showObstacles = params.has('obstacles');
if (params.has('palettes')) paletteSheet();
else if (params.has('catalogue')) catalogueSheet(renderer, scene, camera, params);
else if (params.has('faces')) facesSheet(renderer, scene, params);
else if (params.has('tiers')) tiersSheet(renderer, scene, params);
else if (params.has('eras')) erasSheet(renderer, scene, params);
else if (showObstacles) {
  obstacleSheet(params.get('obstacles') === 'close');
} else {
populate();
resize();
renderer.setAnimationLoop((ms) => {
  // Slow turn, so each bike shows its side, back and front.
  const turn = Math.PI / 2 + ms * 0.0006;
  for (const b of bikes) b.group.rotation.y = turn;
  renderer.render(scene, camera);
});
}

/**
 * The obstacle ladder. In a line, as you meet them on the road, so the sizes
 * compare; or (close) each in a cell of its own, framed to fit, with its name.
 */
function obstacleSheet(close: boolean): void {
  const primes: number[] = [];
  for (let i = 0; nthPrime(i) <= 89; i++) primes.push(nthPrime(i));
  // Close up, &from=5&count=6 shows six starting at the fifth, &cols=3 three to a row.
  const first = close ? Number(params.get('from')) || 0 : 0;
  const levels = [...primes, 13].slice(first, first + (Number(params.get('count')) || 99));
  const things: Obstacle[] = levels.map((level, i) => ({
    id: i + 1, kind: i + first === primes.length ? 'rider' : kindForLevel(level), row: 0, lane: i, d: 0, level, size: 1,
    passed: false, v: 0, targetV: 0, targetLane: i, signal: 0, think: 0,
  }));
  const obstacles = new Obstacles(makeGlowTexture());
  scene.add(obstacles.group);
  (window as unknown as Record<string, unknown>).garageObstacles = obstacles;
  const xs: number[] = [];
  let x = 0;
  for (const t of things) {
    // Close up, far apart so no neighbour strays into a cell.
    const wide = close ? 200 : t.level >= 67 ? 4.4 : t.level >= 17 ? 4.2 : t.level >= 11 ? 3.2 : 2.2;
    xs.push(x + wide / 2);
    x += wide;
  }
  const total = x + 3;
  const p = document.querySelector('p')!;
  p.textContent = close
    ? `Obstacles close up, ${currentPalette().name}: each prime's object, framed to fit (not to scale)`
    : `Obstacle ladder, ${currentPalette().name}: what stands for each prime, and an enemy rider`;
  const COLS_C = Number(params.get('cols')) || 6;
  const captions: HTMLDivElement[] = [];
  if (close) {
    for (const t of things) {
      const d = document.createElement('div');
      d.style.cssText = 'position:fixed;font-size:11px;letter-spacing:.06em;opacity:.8;text-align:center;pointer-events:none';
      d.textContent = t.kind === 'rider' ? 'enemy rider' : `${t.level} · ${obstacleName(t.level)}`;
      document.body.appendChild(d);
      captions.push(d);
    }
  }
  // The hazard look draws obstacles taller than the rules' sizes.
  const taller = 1 + HAZARD.taller * Math.min(1, obstacles.hazard);
  const fit = () => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    renderer.setSize(w, h, false);
    if (close) return;
    const scale = Math.max((total * 0.9) / w, (40 * taller) / h);
    camera.left = (-w * scale) / 2;
    camera.right = (w * scale) / 2;
    camera.top = (h * scale) / 2;
    camera.bottom = (-h * scale) / 2;
    camera.near = -200;
    camera.far = 200;
    // Looking from behind and a little to one side, as you meet them on the road.
    camera.position.set(total / 2 + 14, 15 * taller, 26);
    camera.lookAt(total / 2, 13.5 * taller, 0);
    camera.updateProjectionMatrix();
  };
  fit();
  window.addEventListener('resize', fit);
  /** Draw each obstacle in its own cell, framed round its size. */
  const drawCells = () => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const rows = Math.ceil(things.length / COLS_C);
    const top = 30;
    const cw = w / COLS_C;
    const ch = (h - top) / rows;
    renderer.setScissorTest(true);
    things.forEach((t, i) => {
      const col = i % COLS_C;
      const row = Math.floor(i / COLS_C);
      const vx = col * cw;
      const vy = h - top - (row + 1) * ch;
      renderer.setViewport(vx, vy, cw, ch);
      renderer.setScissor(vx, vy, cw, ch);
      const shape = OBSTACLE_SHAPE[t.kind];
      const s = t.kind === 'rider' ? 1 : OBSTACLE_SCALE;
      const body = (t.kind === 'rider' ? 1.5 : obstacleHeight(t.level) * taller) * s;
      // Room for some of the number floating above, on anything short enough to carry it overhead.
      const tall = body <= 5.25 ? body + 1.6 : body;
      const len = shape.halfLength * 2 * s;
      const r = 0.5 * Math.hypot(len, tall, 2.4) + 0.4;
      const aspect = cw / (ch - 16);
      camera.left = -r * aspect;
      camera.right = r * aspect;
      camera.top = r * 1.08;
      camera.bottom = -r * 0.92;
      camera.near = -200;
      camera.far = 200;
      const cx = xs[i];
      camera.position.set(cx + 6, tall / 2 + 4, 10);
      camera.lookAt(cx, tall / 2, 0);
      camera.updateProjectionMatrix();
      renderer.render(scene, camera);
      const c = captions[i];
      c.style.left = `${vx}px`;
      c.style.width = `${cw}px`;
      c.style.top = `${top + (row + 1) * ch - 16}px`;
    });
    renderer.setScissorTest(false);
    renderer.setViewport(0, 0, w, h);
  };
  let last = 0;
  renderer.setAnimationLoop((ms) => {
    obstacles.update(things, 0, (o) => ({ x: xs[o.lane], y: 0 }), Math.min(0.1, (ms - last) / 1000));
    last = ms;
    if (close) drawCells();
    else renderer.render(scene, camera);
  });
}
