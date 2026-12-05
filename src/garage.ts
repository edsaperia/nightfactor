import { makeBikeEnvironment, setBikeEnvironment } from './render/bike';
/**
 * Garage: the prime ladder. Twelve primes at a time, each with the bike the
 * game gives it, for working on the generator. Open garage.html; tap or press
 * a key for the next twelve. Add ?from=10 to start at the tenth prime.
 *
 * garage.html?obstacles shows the obstacle ladder instead: what stands for
 * each prime in the road, smallest first, plus an enemy rider.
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
import { bikeForPrime } from './render/view';
import { nthPrime } from './sim/primes';
import { Obstacles } from './render/obstacles';
import { kindForLevel, type Obstacle } from './sim/sim';
import { makeGlowTexture } from './render/world';

const canvas = document.getElementById('garage') as HTMLCanvasElement;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
setBikeEnvironment(makeBikeEnvironment(renderer));
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.toneMapping = THREE.ACESFilmicToneMapping;

const params = new URLSearchParams(location.search);
setPalette(params.get('palette') ?? '');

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
if (!params.has('obstacles') && !params.has('palettes')) {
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
  const beyond = [41, 43, 47, 53, 59, 61];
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
      `<div style="font-size:10px;opacity:.5;margin-bottom:2px">beyond 37</div>${row(beyond.map((p) => primeHex(pal, p)), beyond, true)}</div>` +
      `<div style="flex:1"><div style="font-size:10px;opacity:.5;margin-bottom:2px">city: sky, haze, neon, windows, streetlight</div>` +
      row([`linear-gradient(${pal.sky.join(',')})`, pal.haze, ...new Set(pal.neon), ...pal.windows.slice(0, 3), pal.sodium], ['sky', 'haze', ...new Set(pal.neon), 'win', 'win', 'win', 'lamp'].map(() => ''), true) +
      `</div></div>`;
    sheet.appendChild(block);
  }
  document.body.appendChild(sheet);
  document.querySelector('p')!.textContent = 'Palettes: each prime scale 2 to 37, as deuteranopia sees it, beyond 37, and the city light';
}

const showObstacles = params.has('obstacles');
if (params.has('palettes')) paletteSheet();
else if (showObstacles) {
  const primes = [2, 3, 5, 7, 11, 13, 17, 19, 23, 29, 31, 37, 41, 43, 47, 53, 59, 61, 67, 101];
  const xs: number[] = [];
  let x = 0;
  for (const p of primes) {
    const wide = p >= 17 ? 4.2 : p >= 11 ? 3.2 : 2.2;
    xs.push(x + wide / 2);
    x += wide;
  }
  xs.push(x + 1.5);
  const things: Obstacle[] = [...primes, 13].map((level, i) => ({
    id: i + 1, kind: i === primes.length ? 'rider' : kindForLevel(level), row: 0, lane: i, d: 0, level, size: 1,
    passed: false, v: 0, targetV: 0, targetLane: i, signal: 0, think: 0,
  }));
  document.querySelector('p')!.textContent = 'Obstacle ladder: what stands for each prime, and an enemy rider';
  const obstacles = new Obstacles(makeGlowTexture());
  scene.add(obstacles.group);
  const total = x + 3;
  const fit = () => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    renderer.setSize(w, h, false);
    const scale = Math.max((total * 0.9) / w, 34 / h);
    camera.left = (-w * scale) / 2;
    camera.right = (w * scale) / 2;
    camera.top = (h * scale) / 2;
    camera.bottom = (-h * scale) / 2;
    camera.near = -200;
    camera.far = 200;
    // Looking from behind and a little to one side, as you meet them on the road.
    camera.position.set(total / 2 + 14, 15, 26);
    camera.lookAt(total / 2, 11.5, 0);
    camera.updateProjectionMatrix();
  };
  fit();
  window.addEventListener('resize', fit);
  let last = 0;
  renderer.setAnimationLoop((ms) => {
    obstacles.update(things, 0, (o) => ({ x: xs[o.lane], y: 0 }), Math.min(0.1, (ms - last) / 1000));
    last = ms;
    renderer.render(scene, camera);
  });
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
