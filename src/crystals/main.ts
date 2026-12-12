/**
 * crystals.html: the crystal trees for hyperspace on a test page of their own (Ed, 2026-12-12, question 617: build them
 * first in the workshop and on a test page, so he can judge the growth and the glass; wire them into hyperspace later).
 * Not linked from the game and not part of it.
 *
 * Two views: **Ride**, the camera riding down a stand-in for the ribbon at the knob's speed, the trees planted ahead
 * beyond the rails and growing as it comes towards them (how big and how deep each is, and how many are planted, from
 * how long the bikes take to reach it: crystalTree.ts's plantFor); and **One tree**, a single tree to turn round, growing
 * over and over (or held at a point of its growth by the slider).
 *
 * Address extras: ?one (start on one tree), ?speed=, ?seed=, ?levels=, ?grow= (one tree held at that growth, 0 to 1),
 * ?palette=, ?ring= (palette, spectral or neon), ?still (no time passing: for frames).
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { currentPalette, setPalette } from '../render/colors';
import { PALETTES } from '../render/palettes';
import { PLANT_DEFAULTS, plantFor, TREE_DEFAULTS, type PlantKnobs } from '../render/crystalTree';
import { COLOUR_RINGS, CrystalTree, GLASS_DEFAULTS, makeCrystalMaterial, ringColours, setColours, setGlass, type ColourRing, type GlassKnobs } from '../render/crystals';
import { makeRng, rand, range } from '../sim/rng';

const $ = (id: string) => document.getElementById(id)!;
const params = new URLSearchParams(location.search);
const STILL = params.has('still');

// --- Knobs ------------------------------------------------------------------------------------------------------------

const STORE = 'nightfactor.crystals.v1';
interface Knobs extends GlassKnobs, PlantKnobs {
  speed: number;
  seed: number;
  /** 0: from the speed (plantFor); otherwise every tree this deep */
  levels: number;
  /** multiplies the planted height */
  size: number;
  spread: number;
  shrink: number;
  thin: number;
  lift: number;
  bushy: number;
  crystals: number;
  crystalSize: number;
  girth: number;
  /** how wide the branches grow (1: as the angles give them) */
  width: number;
  /** every branch above the trunk this many times as long */
  reach: number;
  roots: boolean;
  rootLevels: number;
  /** the roots' depth as a share of the tree's height */
  rootDepth: number;
  rootWidth: number;
  rootSpread: number;
  rootMute: number;
  rootLead: number;
  /** how much of the roots shows through the ground (1: all of it) */
  seeThrough: number;
  /** most trees in view at once */
  most: number;
  /** metres between trees planted, at least */
  gap: number;
  /** nearest and furthest from the middle of the ribbon */
  near: number;
  far: number;
  ring: ColourRing;
  palette: string;
  bloom: number;
  bloomThreshold: number;
  /** one tree: seconds to grow, and seconds held grown */
  growTime: number;
  hold: number;
  /** one tree: held at this growth (below 0: growing over and over) */
  scrub: number;
}
const DEFAULTS: Knobs = {
  ...GLASS_DEFAULTS,
  ...PLANT_DEFAULTS,
  // Ed's settings, 2026-12-12 (his size, 3, is folded into the planted heights)
  speed: 214,
  seed: 1,
  levels: 0,
  size: 1,
  spread: TREE_DEFAULTS.spread,
  shrink: TREE_DEFAULTS.shrink,
  thin: TREE_DEFAULTS.thin,
  lift: TREE_DEFAULTS.lift,
  bushy: TREE_DEFAULTS.bushy,
  crystals: TREE_DEFAULTS.crystals,
  crystalSize: TREE_DEFAULTS.crystalSize,
  girth: TREE_DEFAULTS.girth,
  width: TREE_DEFAULTS.width,
  reach: TREE_DEFAULTS.reach,
  roots: true,
  rootLevels: 3,
  rootDepth: 0.55,
  rootWidth: 1.1,
  rootSpread: 1.26,
  rootMute: 0.47,
  rootLead: 0.15,
  seeThrough: 0.21,
  most: 3,
  gap: 310,
  near: 40,
  far: 200,
  ring: 'palette',
  palette: 'ink',
  bloom: 0.45,
  bloomThreshold: 1.62,
  growTime: 5,
  hold: 2,
  scrub: -1,
};
const knobs: Knobs = { ...DEFAULTS };
try {
  Object.assign(knobs, JSON.parse(localStorage.getItem(STORE) || '{}'));
} catch {
  /* private window: the defaults */
}
const num = (k: string): number | null => (params.has(k) ? Number(params.get(k)) : null);
knobs.speed = num('speed') ?? knobs.speed;
knobs.seed = num('seed') ?? knobs.seed;
knobs.levels = num('levels') ?? knobs.levels;
if (params.has('grow')) knobs.scrub = Number(params.get('grow'));
if (params.get('palette')) knobs.palette = params.get('palette')!;
if (COLOUR_RINGS.includes(params.get('ring') as ColourRing)) knobs.ring = params.get('ring') as ColourRing;
const save = () => {
  try {
    localStorage.setItem(STORE, JSON.stringify(knobs));
  } catch {
    /* fine */
  }
};

// --- The scene --------------------------------------------------------------------------------------------------------

const canvas = $('view') as HTMLCanvasElement;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: STILL });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(62, 1, 0.5, 4000);
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), knobs.bloom, 0.5, knobs.bloomThreshold);
composer.addPass(bloom);
composer.addPass(new OutputPass());

const material = makeCrystalMaterial();

/** A stand-in for hyperspace's ground: the faint ζ surface as a grid, the ribbon dark down the middle with studs of
 * light along its rails. It follows the camera; the pattern stays put in the world. */
const groundMat = new THREE.ShaderMaterial({
  uniforms: { uGrid: { value: new THREE.Color() }, uEdge0: { value: new THREE.Color() }, uEdge1: { value: new THREE.Color() }, uHalf: { value: 12 }, uFar: { value: 1400 }, uCover: { value: 0.45 } },
  // Drawn over the roots (which are drawn first) and under the trees: the roots show through it, dimmed.
  transparent: true,
  depthWrite: false,
  blending: THREE.CustomBlending,
  blendSrc: THREE.OneFactor,
  blendDst: THREE.OneMinusSrcAlphaFactor,
  vertexShader: /* glsl */ `
    varying vec3 vW; varying float vD;
    void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vec4 mv = viewMatrix * w; vD = -mv.z; gl_Position = projectionMatrix * mv; }`,
  fragmentShader: /* glsl */ `
    uniform vec3 uGrid; uniform vec3 uEdge0; uniform vec3 uEdge1; uniform float uHalf; uniform float uFar; uniform float uCover;
    varying vec3 vW; varying float vD;
    void main() {
      float ax = abs(vW.x);
      vec2 g = abs(fract(vW.xz / 12.0 - 0.5) - 0.5) / fwidth(vW.xz / 12.0);
      float line = 1.0 - min(min(g.x, g.y), 1.0);
      float fade = 1.0 - smoothstep(uFar * 0.3, uFar, vD);
      vec3 col = uGrid * line * 0.22 * smoothstep(uHalf, uHalf + 3.0, ax);
      // the rails: a stud every 6 m
      float stud = step(abs(ax - uHalf + 0.3), 0.18) * step(fract(vW.z / 6.0), 0.1);
      col += mix(uEdge0, uEdge1, step(0.0, vW.x)) * (stud * 2.0 + 0.06 * step(abs(ax - uHalf + 0.3), 0.3));
      gl_FragColor = vec4(col * fade, uCover);
      #include <colorspace_fragment>
    }`,
});
const ground = new THREE.Mesh(new THREE.PlaneGeometry(800, 3200), groundMat);
ground.rotation.x = -Math.PI / 2;
ground.renderOrder = 1;
scene.add(ground);

function applyPalette(): void {
  setPalette(knobs.palette);
  const p = currentPalette();
  scene.background = new THREE.Color(p.night).lerp(new THREE.Color(0x020108), 0.55);
  setColours(material, ringColours(p, knobs.ring), p.sky[3], p.sky[5]);
  groundMat.uniforms.uGrid.value.set(p.sky[5]);
  groundMat.uniforms.uEdge0.value.set(p.edge[0]);
  groundMat.uniforms.uEdge1.value.set(p.edge[1]);
}

// --- Ride: trees planted ahead, growing as they come -------------------------------------------------------------------

interface Planted {
  tree: CrystalTree;
  /** along the road (the camera rides towards −z) */
  z: number;
  buildMs: number;
}
let mode: 'ride' | 'one' = params.has('one') ? 'one' : 'ride';
let camZ = 0;
let planted: Planted[] = [];
let lastPlantZ = 0;
let plantRng = makeRng(knobs.seed);
let treeCount = 0;
let lastBuildMs = 0;

function treeOptions(seed: number, levels: number, height: number) {
  return {
    seed, levels, height, spread: knobs.spread, shrink: knobs.shrink, thin: knobs.thin, lift: knobs.lift, bushy: knobs.bushy,
    crystals: Math.round(knobs.crystals), crystalSize: knobs.crystalSize, girth: knobs.girth, width: knobs.width, reach: knobs.reach,
  };
}

function rootOptions(height: number) {
  if (!knobs.roots) return undefined;
  return { levels: Math.round(knobs.rootLevels), depth: height * knobs.rootDepth, width: knobs.rootWidth, spread: knobs.rootSpread, mute: knobs.rootMute, lead: knobs.rootLead };
}

function makeTree(seed: number, levels: number, height: number): { tree: CrystalTree; ms: number } {
  const t0 = performance.now();
  const tree = new CrystalTree(material, treeOptions(seed, levels, height), rootOptions(height));
  return { tree, ms: performance.now() - t0 };
}

function clearTrees(): void {
  for (const p of planted) {
    scene.remove(p.tree.mesh);
    p.tree.dispose();
  }
  planted = [];
}

function replant(): void {
  clearTrees();
  plantRng = makeRng(knobs.seed);
  treeCount = 0;
  camZ = 0;
  lastPlantZ = 0;
  if (mode === 'one') {
    const plan = plantFor(knobs.speed, knobs);
    const levels = knobs.levels || plan.levels;
    const { tree, ms } = makeTree(knobs.seed, levels, plan.height * knobs.size);
    lastBuildMs = ms;
    scene.add(tree.mesh);
    planted.push({ tree, z: 0, buildMs: ms });
    frameOne();
  } else {
    // Fill the road ahead as if it had been ridden for a while.
    for (let z = -knobs.grownAt; z > -knobs.plantAt; z -= 20) tryPlant(z);
  }
}

/** Plant a tree at z (in metres along the road, ahead of the camera at camZ) if one is due. */
function tryPlant(z: number): void {
  if (lastPlantZ - z < knobs.gap * (1 + rand(plantRng))) return;
  lastPlantZ = z;
  const plan = plantFor(knobs.speed, knobs);
  if (planted.length >= knobs.most || rand(plantRng) > plan.chance) return;
  const levels = knobs.levels || plan.levels;
  const seed = knobs.seed * 7919 + ++treeCount;
  const { tree, ms } = makeTree(seed, levels, plan.height * knobs.size * range(plantRng, 0.8, 1.15));
  lastBuildMs = ms;
  const side = rand(plantRng) < 0.5 ? -1 : 1;
  tree.mesh.position.set(side * range(plantRng, knobs.near, knobs.far), 0, z);
  tree.mesh.rotation.y = rand(plantRng) * Math.PI * 2;
  scene.add(tree.mesh);
  planted.push({ tree, z, buildMs: ms });
}

function ride(dt: number): void {
  camZ -= knobs.speed * dt;
  camera.position.set(0, 4.2, camZ);
  camera.lookAt(0, 3, camZ - 60);
  ground.position.set(0, 0, camZ - 1200);
  groundMat.uniforms.uFar.value = knobs.plantAt * 1.5;
  tryPlant(camZ - knobs.plantAt);
  for (const p of [...planted]) {
    const ahead = camZ - p.z;
    if (ahead < -60) {
      scene.remove(p.tree.mesh);
      p.tree.dispose();
      planted.splice(planted.indexOf(p), 1);
      continue;
    }
    p.tree.grow = Math.min(1, Math.max(0, (knobs.plantAt - ahead) / Math.max(1, knobs.plantAt - knobs.grownAt)));
    p.tree.fade = Math.min(1, Math.max(0, (knobs.plantAt - ahead) / 90));
  }
}

// --- One tree, to turn round ------------------------------------------------------------------------------------------

const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.dampingFactor = 0.12;
controls.enabled = false;
let oneClock = 0;

function frameOne(): void {
  const t = planted[0]?.tree;
  if (!t) return;
  const h = Math.max(t.shape.top, 4);
  const below = t.rootShape ? t.rootShape.top : 0;
  const span = h + below;
  controls.target.set(0, (h - below) * 0.5, 0);
  camera.position.set(span * 0.8, h * 0.45, span * 1.1);
  camera.lookAt(controls.target);
  ground.position.set(0, 0, 0);
  groundMat.uniforms.uFar.value = h * 30;
  controls.update();
}

function one(dt: number): void {
  const p = planted[0];
  if (!p) return;
  oneClock += dt;
  const cycle = knobs.growTime + knobs.hold;
  p.tree.grow = knobs.scrub >= 0 ? knobs.scrub : Math.min(1, (oneClock % cycle) / Math.max(0.1, knobs.growTime));
  p.tree.fade = 1;
  controls.update();
}

function setMode(m: 'ride' | 'one'): void {
  mode = m;
  controls.enabled = m === 'one';
  $('ride').setAttribute('aria-pressed', String(m === 'ride'));
  $('one').setAttribute('aria-pressed', String(m === 'one'));
  replant();
}

// --- The loop ---------------------------------------------------------------------------------------------------------

function resize(): void {
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  if (!w || !h) return;
  renderer.setSize(w, h, false);
  composer.setSize(w, h);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
new ResizeObserver(resize).observe(canvas);

let last = performance.now();
let time = 0;
let fps = 60;
function step(dt: number): void {
  time += dt;
  material.uniforms.uTime.value = time;
  if (mode === 'ride') ride(dt);
  else one(dt);
  groundMat.uniforms.uCover.value = 1 - knobs.seeThrough;
  bloom.strength = knobs.bloom;
  bloom.threshold = knobs.bloomThreshold;
  composer.render();
  showInfo();
}

function showInfo(): void {
  const plan = plantFor(knobs.speed, knobs);
  const tris = planted.reduce((a, p) => a + p.tree.triangles, 0);
  const lines = [
    `<b>${Math.round(knobs.speed)} m/s</b>  reach in ${(knobs.plantAt / knobs.speed).toFixed(1)} s, grown in ${plan.growSeconds.toFixed(1)} s`,
    mode === 'ride'
      ? `planted: ${Math.round(plan.chance * 100)}%  levels ${knobs.levels || plan.levels}  ~${Math.round(plan.height * knobs.size)} m  in view ${planted.length}`
      : `levels ${knobs.levels || plan.levels}  grow ${(planted[0]?.tree.grow ?? 0).toFixed(2)}`,
    `${Math.round(tris).toLocaleString('en-GB')} triangles  built in ${lastBuildMs.toFixed(1)} ms  ${Math.round(fps)} fps`,
  ];
  $('info').innerHTML = lines.join('\n');
}

renderer.setAnimationLoop(() => {
  const now = performance.now();
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  fps = fps * 0.95 + (dt > 0 ? 1 / dt : 60) * 0.05;
  if (!STILL) step(dt);
});

/** For frame scripts: move time on by `seconds` in steps of 1/60 s and draw. */
(window as unknown as { crystalStep: (s: number) => void }).crystalStep = (seconds: number) => {
  const n = Math.max(1, Math.round(seconds * 60));
  for (let i = 0; i < n; i++) {
    time += 1 / 60;
    if (mode === 'ride') ride(1 / 60);
    else one(1 / 60);
  }
  step(0);
};

// --- Buttons and knobs ------------------------------------------------------------------------------------------------

$('ride').addEventListener('click', () => setMode('ride'));
$('one').addEventListener('click', () => setMode('one'));
$('replant').addEventListener('click', () => {
  if (mode === 'one') knobs.seed++;
  replant();
  gui?.controllersRecursive().forEach((c) => c.updateDisplay());
  save();
});
let gui: import('lil-gui').default | null = null;
/** The knobs changed from their defaults, as one line of text to paste back to the builder. */
function settingsText(): string {
  const changed: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(knobs)) if (v !== (DEFAULTS as unknown as Record<string, unknown>)[k]) changed[k] = typeof v === 'number' ? Math.round(v * 1000) / 1000 : v;
  return `Crystal trees settings (${mode === 'one' ? 'one tree' : 'ride'}): ${JSON.stringify(changed)}`;
}
$('copyBtn').addEventListener('click', async () => {
  const text = settingsText();
  ($('copiedText') as HTMLTextAreaElement).value = text;
  let ok = false;
  try {
    await navigator.clipboard.writeText(text);
    ok = true;
  } catch {
    /* refused: shown to copy by hand */
  }
  $('copiedMsg').textContent = ok ? 'Copied. Paste it into the chat.' : 'Select this and copy it, then paste it into the chat.';
  $('copied').hidden = false;
});
$('copiedClose').addEventListener('click', () => ($('copied').hidden = true));
$('knobsBtn').addEventListener('click', () => $('knobs').classList.toggle('hidden'));
if (window.innerWidth < 700) $('knobs').classList.add('hidden');

async function buildKnobs(): Promise<void> {
  const { default: GUI } = await import('lil-gui');
  gui = new GUI({ title: 'Knobs', container: $('knobs') });
  const changed = (rebuild: boolean) => () => {
    setGlass(material, knobs);
    save();
    if (rebuild) replant();
  };
  const ride = gui.addFolder('Riding');
  ride.add(knobs, 'speed', 20, 320, 1).name('speed (m/s)').onChange(changed(false)).onFinishChange(changed(true));
  ride.add(knobs, 'seed', 1, 999, 1).onFinishChange(changed(true));
  ride.add(knobs, 'levels', 0, 7, 1).name('levels (0: by speed)').onFinishChange(changed(true));
  ride.add(knobs, 'most', 1, 8, 1).name('most in view').onFinishChange(changed(false));
  ride.add(knobs, 'gap', 40, 500, 10).name('gap (m)').onFinishChange(changed(false));
  ride.add(knobs, 'near', 14, 80, 1).name('nearest (m)').onFinishChange(changed(true));
  ride.add(knobs, 'far', 30, 300, 5).name('furthest (m)').onFinishChange(changed(true));
  const plant = gui.addFolder('Planting and growth').close();
  plant.add(knobs, 'plantAt', 300, 1500, 10).name('planted at (m ahead)').onFinishChange(changed(true));
  plant.add(knobs, 'grownAt', 0, 300, 5).name('grown at (m ahead)').onFinishChange(changed(true));
  plant.add(knobs, 'fullTime', 2, 15, 0.1).name('all levels at (s to reach)').onFinishChange(changed(true));
  plant.add(knobs, 'leastTime', 1, 10, 0.1).name('fewest at, none planted (s)').onFinishChange(changed(true));
  plant.add(knobs, 'fadeTime', 1, 12, 0.1).name('fewer planted below (s)').onFinishChange(changed(true));
  plant.add(knobs, 'maxLevels', 1, 7, 1).name('most levels').onFinishChange(changed(true));
  plant.add(knobs, 'minLevels', 1, 7, 1).name('fewest levels').onFinishChange(changed(true));
  plant.add(knobs, 'maxHeight', 5, 500, 1).name('tallest (m)').onFinishChange(changed(true));
  plant.add(knobs, 'minHeight', 2, 300, 1).name('smallest (m)').onFinishChange(changed(true));
  plant.add(knobs, 'growTime', 1, 20, 0.5).name('one tree: grows in (s)');
  plant.add(knobs, 'hold', 0, 10, 0.5).name('one tree: held (s)');
  plant.add(knobs, 'scrub', -0.01, 1, 0.01).name('one tree: hold at (−: off)');
  const shape = gui.addFolder('Shape').close();
  shape.add(knobs, 'size', 0.3, 3, 0.05).onFinishChange(changed(true));
  shape.add(knobs, 'spread', 0.1, 1.4, 0.01).name('spread (rad)').onFinishChange(changed(true));
  shape.add(knobs, 'reach', 0.5, 3, 0.05).name('branch length').onFinishChange(changed(true));
  shape.add(knobs, 'shrink', 0.4, 1.05, 0.01).name('length each level').onFinishChange(changed(true));
  shape.add(knobs, 'thin', 0.3, 0.95, 0.01).name('thickness each level').onFinishChange(changed(true));
  shape.add(knobs, 'girth', 0.01, 0.15, 0.005).name('trunk thickness').onFinishChange(changed(true));
  shape.add(knobs, 'width', 0.2, 3, 0.05).name('width (how wide branches grow)').onFinishChange(changed(true));
  shape.add(knobs, 'lift', 0, 1, 0.01).name('turn up').onFinishChange(changed(true));
  shape.add(knobs, 'bushy', 0, 1, 0.01).name('three-way forks').onFinishChange(changed(true));
  shape.add(knobs, 'crystals', 0, 6, 1).name('crystals a tip').onFinishChange(changed(true));
  shape.add(knobs, 'crystalSize', 0.1, 2.5, 0.05).name('crystal size').onFinishChange(changed(true));
  const roots = gui.addFolder('Roots').close();
  roots.add(knobs, 'roots').name('roots').onChange(changed(true));
  roots.add(knobs, 'rootLevels', 1, 5, 1).name('levels').onFinishChange(changed(true));
  roots.add(knobs, 'rootDepth', 0.1, 1, 0.01).name('depth (share of height)').onFinishChange(changed(true));
  roots.add(knobs, 'rootWidth', 0.2, 4, 0.05).name('width').onFinishChange(changed(true));
  roots.add(knobs, 'rootSpread', 0.1, 1.5, 0.01).name('spread (rad)').onFinishChange(changed(true));
  roots.add(knobs, 'rootMute', 0, 1, 0.01).name('muted').onFinishChange(changed(true));
  roots.add(knobs, 'rootLead', 0, 1, 0.01).name('grow ahead of the tree').onFinishChange(changed(true));
  roots.add(knobs, 'seeThrough', 0, 1, 0.01).name('ground see-through').onChange(changed(false));
  const glass = gui.addFolder('Glass').close();
  glass.add(knobs, 'ring', COLOUR_RINGS).name('colours').onChange(() => {
    applyPalette();
    save();
  });
  glass.add(knobs, 'palette', PALETTES.map((p) => p.id)).onChange(() => {
    applyPalette();
    save();
  });
  glass.add(knobs, 'film', 0, 5, 0.01).name('film (colour cycles)').onChange(changed(false));
  glass.add(knobs, 'ior', 1, 2.5, 0.01).name('film index').onChange(changed(false));
  glass.add(knobs, 'facetShift', 0, 1, 0.01).name('facet shift').onChange(changed(false));
  glass.add(knobs, 'reflect', 0, 3, 0.01).name('reflected').onChange(changed(false));
  glass.add(knobs, 'through', 0, 2, 0.01).name('let through').onChange(changed(false));
  glass.add(knobs, 'edge', 0, 4, 0.01).name('edges').onChange(changed(false));
  glass.add(knobs, 'edgeWidth', 0.3, 4, 0.05).name('edge width (px)').onChange(changed(false));
  glass.add(knobs, 'body', 0, 1, 0.01).name('body (darkens behind)').onChange(changed(false));
  glass.add(knobs, 'tipGlow', 0, 6, 0.05).name('tip glow').onChange(changed(false));
  glass.add(knobs, 'growGlow', 0, 4, 0.05).name('growing glow').onChange(changed(false));
  glass.add(knobs, 'drift', 0, 0.3, 0.005).name('colour drift').onChange(changed(false));
  glass.add(knobs, 'bright', 0, 3, 0.01).name('brightness').onChange(changed(false));
  glass.add(knobs, 'bloom', 0, 2, 0.01).name('bloom').onChange(changed(false));
  glass.add(knobs, 'bloomThreshold', 0, 2, 0.01).name('bloom threshold').onChange(changed(false));
  gui.add(
    {
      reset: () => {
        Object.assign(knobs, DEFAULTS);
        gui!.controllersRecursive().forEach((c) => c.updateDisplay());
        applyPalette();
        changed(true)();
      },
    },
    'reset',
  ).name('Reset every knob');
}

applyPalette();
setGlass(material, knobs);
resize();
setMode(mode);
void buildKnobs();
if (STILL) step(0);
(window as unknown as { crystalDebug: unknown }).crystalDebug = { scene, composer, bloom, renderer, ground };
