/**
 * The live palette: every colour the drawing takes from the palette, as shared
 * THREE.Color objects updated in place. A restart after a wipeout jumps to a
 * new palette; during a run the palette drifts (src/render/drift.ts), blending
 * every colour in OKLab. Nothing is rebuilt for either: materials and uniforms
 * hold these colours (or copy them each frame), and textures baked once in the
 * page's first palette are carried onto the live colours by colour remaps.
 *
 * One colour per prime, shared by bikes and obstacles, so "is that below me?"
 * reads at a glance, mid-blend too: both read the same live colour.
 */
import * as THREE from 'three';
import { perfEnd, perfStart } from '../perf';
import { makeRng, rand } from '../sim/rng';
import { primeIndex } from '../sim/primes';
import { tierOf } from './bikeLadder';
import { DriftSchedule, hexToOklab, mixOklabToLinear, remapMatrix, type DriftAt } from './drift';
import type { Oklab, RGB } from './colorMath';
import { easeOffRed } from './offRed';
import { HUGE_FROM, hugeSlot } from './hugeColours';
import { roadEdge, FIRST_PALETTE, paletteById, primeHex, type Palette } from './palettes';

/** A colour from the palette, as a number for Three.js. */
export const hexNum = (hex: string): number => parseInt(hex.slice(1), 16);

/**
 * 0 for the humblest prime, rising with the prime all the way to the ceiling: how impressive a bike
 * should be (the bike ladder, `bikeLadder.ts`). Up to 41 it is what it always was; 1 at 1,000, 4 at a
 * billion, about 7.5 at the ceiling.
 */
export function primeTier(p: number): number {
  return tierOf(p, () => primeIndex(p));
}

/** hologram colour: the hue at full saturation (as setHologram shows a dangerous number), linear */
const hsl = { h: 0, s: 0, l: 0 };
const holoTmp = new THREE.Color();
function holoOf(c: THREE.Color, out: RGB): RGB {
  c.getHSL(hsl);
  holoTmp.setHSL(hsl.h, 1, 0.5);
  out[0] = holoTmp.r;
  out[1] = holoTmp.g;
  out[2] = holoTmp.b;
  return out;
}
const holoNow: RGB = [0, 0, 0];

/** One colour that follows the palette: how to read it from a palette, and its live value. */
class Live {
  readonly color = new THREE.Color();
  /** the colour in the page's first palette (what textures are baked in), linear */
  readonly base: RGB = [0, 0, 0];
  /** carries `base` onto the live colour, leaving white and black alone (see remapMatrix) */
  readonly remap = new THREE.Matrix3();
  /** the same for a hologram drawn in this colour's hue at full strength (see setHologram), if `holo` */
  readonly holoRemap = new THREE.Matrix3();
  private holoBase: RGB = [0, 0, 0];
  private labA: Oklab = [0, 0, 0];
  private labB: Oklab = [0, 0, 0];
  private hexA = '';
  private hexB = '';
  constructor(readonly read: (p: Palette) => string, private holo = false) {}

  setBase(p: Palette): void {
    const c = new THREE.Color(hexNum(this.read(p)));
    this.base[0] = c.r;
    this.base[1] = c.g;
    this.base[2] = c.b;
    holoOf(c, this.holoBase);
  }

  /** `w` of the way from palette a to palette b. Exactly a palette's own colour at either end. */
  update(a: Palette, b: Palette, w: number): void {
    const ha = this.read(a);
    const hb = this.read(b);
    if (w <= 0 || ha === hb) this.color.setHex(hexNum(ha));
    else if (w >= 1) this.color.setHex(hexNum(hb));
    else {
      if (ha !== this.hexA) {
        this.hexA = ha;
        const l = hexToOklab(ha);
        this.labA[0] = l[0]; this.labA[1] = l[1]; this.labA[2] = l[2];
      }
      if (hb !== this.hexB) {
        this.hexB = hb;
        const l = hexToOklab(hb);
        this.labB[0] = l[0]; this.labB[1] = l[1]; this.labB[2] = l[2];
      }
      mixOklabToLinear(this.labA, this.labB, w, tmp);
      this.color.setRGB(tmp[0], tmp[1], tmp[2]);
    }
  }

  updateRemap(): void {
    rgbNow[0] = this.color.r;
    rgbNow[1] = this.color.g;
    rgbNow[2] = this.color.b;
    remapMatrix(this.base, rgbNow, m9);
    this.remap.set(m9[0], m9[1], m9[2], m9[3], m9[4], m9[5], m9[6], m9[7], m9[8]);
    if (this.holo) {
      holoOf(this.color, holoNow);
      remapMatrix(this.holoBase, holoNow, m9);
      this.holoRemap.set(m9[0], m9[1], m9[2], m9[3], m9[4], m9[5], m9[6], m9[7], m9[8]);
    }
  }
}
const tmp: RGB = [0, 0, 0];
const rgbNow: RGB = [0, 0, 0];
const m9 = new Array<number>(9).fill(0);

/** The ramp colour of a palette: its accent if it has one, otherwise its second neon. */
const rampHex = (p: Palette) => p.accent ?? p.neon[1];

/** The palette's colours, live. Read-only for everyone but this file. */
export const live = {
  night: new Live((p) => p.night),
  haze: new Live((p) => p.haze),
  ground: new Live((p) => p.ground),
  steel: new Live((p) => p.steel),
  roof: new Live((p) => p.roof),
  road: new Live((p) => p.road),
  sodium: new Live((p) => p.sodium),
  /** the hazard colour (with a hologram remap: a number that would hurt you floats in it, see hazardHolo) */
  hazard: new Live((p) => p.hazard, true),
  /**
   * The enemy riders' paint: the hazard colour again, in a colour of its own so the bikes' materials can hold it
   * as theirs (it follows the palette with no work per bike) without anything they do reaching the obstacles'.
   */
  enemyPaint: new Live((p) => p.hazard),
  hemiSky: new Live((p) => p.hemi[0]),
  hemiGround: new Live((p) => p.hemi[1]),
  edgeLeft: new Live((p) => p.edge[0]),
  edgeRight: new Live((p) => p.edge[1]),
  /** the edges of hyperspace's roads, one colour at every level (palettes.ts roadEdge) */
  roadEdge: new Live(roadEdge),
  windows: [0, 1, 2, 3, 4].map((i) => new Live((p) => p.windows[i])),
  neon: [0, 1, 2, 3, 4].map((i) => new Live((p) => p.neon[i])),
  /** the jump ramps' colour: the palette's accent if it has one, otherwise its second neon */
  ramp: new Live(rampHex, true),
  /** the accent (only Dusk to dawn has one), and how much of it there is now (0 to 1) */
  accent: new Live((p) => p.accent ?? rampHex(p)),
  accentWeight: 0,
};
const allLive: Live[] = [
  live.night, live.haze, live.ground, live.steel, live.roof, live.road, live.sodium, live.hazard, live.enemyPaint,
  live.hemiSky, live.hemiGround, live.edgeLeft, live.edgeRight, live.roadEdge, ...live.windows, ...live.neon, live.ramp, live.accent,
];
/** the ones textures are baked in, whose remaps the shaders use */
const remapped: Live[] = [...live.windows, ...live.neon, live.ramp, live.hazard];

/**
 * The hazard colour for a floating number that would hurt you (Ed, 2026-12-10: "obstacles bigger than you should
 * use the hazard colour for their floating number"): its colour in the page's first palette, which the number's
 * texture is baked in, and the remap that carries that hue onto the live hazard colour's as the palette drifts.
 * Shaped as a LivePrime's, so setHologram takes either.
 */
export const hazardHolo: { readonly baseColor: THREE.Color; readonly holoRemap: THREE.Matrix3 } = {
  baseColor: new THREE.Color(),
  holoRemap: live.hazard.holoRemap,
};

/** A prime's live colour, its colour in the first palette, and the remaps that carry one onto the other. */
export interface LivePrime {
  /** the prime's colour now: bikes, obstacle accents, trails and glows all read this one */
  readonly color: THREE.Color;
  /** its colour in the page's first palette, which textures (jacket numbers) are baked in */
  readonly baseColor: THREE.Color;
  /** carries baseColor onto color (for textures drawn in baseColor) */
  readonly remap: THREE.Matrix3;
  /** the same for holograms, which show the prime's hue at full strength */
  readonly holoRemap: THREE.Matrix3;
  /** whether both remaps are exactly no change */
  identity: boolean;
}

interface PrimeEntry extends LivePrime {
  prime: number;
  live: Live;
  holoBase: RGB;
}

/** palettes by id, for lookups every frame without allocating */
const byId = new Map<string, Palette>();
const palette = (id: string): Palette => {
  let p = byId.get(id);
  if (!p) {
    p = paletteById(id)!;
    byId.set(id, p);
  }
  return p;
};

let base: Palette = paletteById(FIRST_PALETTE)!;
let from: Palette = base;
let to: Palette = base;
let weight = 0;
let started = false;
const primes = new Map<number, PrimeEntry>();
/** the same, as a list (walked without allocating) */
const primeList: PrimeEntry[] = [];
/** bumped whenever any live colour changes */
let liveVersion = 0;


function refreshPrime(e: PrimeEntry): void {
  e.live.update(from, to, weight);
  e.live.updateRemap();
  holoOf(e.live.color, holoNow);
  remapMatrix(e.holoBase, holoNow, m9);
  e.holoRemap.set(m9[0], m9[1], m9[2], m9[3], m9[4], m9[5], m9[6], m9[7], m9[8]);
  e.identity = from === base && (to === base || weight <= 0);
}

/**
 * Which live colour a number takes: below HUGE_FROM the number itself (a number of its own, as it
 * always was), and from there up one of the HUGE_SLOTS colours each palette keeps for huge primes
 * (as a negative key). So the entries stay few however big the numbers get: at huge numbers nearly
 * every obstacle carries a prime never seen before, and an entry each would grow without end.
 */
export function colourKey(p: number): number {
  return p >= HUGE_FROM ? -1 - hugeSlot(p) : Math.max(2, p);
}

/** A prime's live colours (made the first time it is asked for). Shared: never change them. */
export function livePrime(p: number): LivePrime {
  const key = colourKey(p);
  let e = primes.get(key);
  if (!e) {
    // Any number with this key has the same colour in every palette: this one stands for them all.
    const stand = key > 0 ? key : Math.max(HUGE_FROM, p);
    const l = new Live((pal) => primeHex(pal, stand));
    l.setBase(base);
    const baseColor = new THREE.Color(hexNum(primeHex(base, stand)));
    e = {
      prime: stand, live: l, color: l.color, baseColor, remap: l.remap, holoRemap: new THREE.Matrix3(), identity: true,
      holoBase: holoOf(baseColor, [0, 0, 0]),
    };
    refreshPrime(e);
    primes.set(key, e);
    primeList.push(e);
    byColor.set(e.color, e);
  }
  return e;
}
const byColor = new WeakMap<THREE.Color, LivePrime>();

/** For a prime's live colour (as livePrime gives it), its colour in the first palette; any other colour as it is. */
export function baseColorOf(c: THREE.Color): THREE.Color {
  return byColor.get(c)?.baseColor ?? c;
}

/** A prime's colour now. A fresh copy: callers may change it. */
export function primeColor(p: number): THREE.Color {
  return livePrime(p).color.clone();
}

/** One of a palette's colours, linear, just as the live ones have it. */
export function paletteRgb(hex: string): RGB {
  const c = hexTmp.setHex(hexNum(hex));
  return [c.r, c.g, c.b];
}
const hexTmp = new THREE.Color();

/**
 * Colours worked out from a whole palette (`make`), and through the drift mixed from the two palettes' own, `w` of the way. What is
 * worked out may go by limits and cases (offRed.ts `tame`): worked out of the half-way colours it would step as they cross one; mixed so
 * it goes as evenly as the drift, and is exactly a palette's own while one holds. Where the mix of two would itself come near red it is
 * eased off it (easeOffRed), which does not step. The mix is in linear light, so two of one luminance keep it.
 */
export class PaletteColours {
  private readonly made = new Map<string, RGB[]>();
  private at = -1;
  private now: RGB[] = [];
  constructor(private readonly make: (p: Palette) => RGB[]) {}
  /** Work them all out again: something else `make` goes by has changed. */
  forget(): void { this.made.clear(); this.at = -1; }
  private of(p: Palette): RGB[] {
    let c = this.made.get(p.id);
    if (!c) this.made.set(p.id, (c = this.make(p)));
    return c;
  }
  /** The colours now; the same array until the palette moves on. */
  get(): readonly RGB[] {
    if (this.at === liveVersion) return this.now;
    this.at = liveVersion;
    const a = this.of(from);
    if (weight <= 0 || from === to) return (this.now = a);
    const b = this.of(to), w = Math.min(1, weight);
    return (this.now = a.map((c, i) => easeOffRed(c.map((v, k) => v + (b[i][k] - v) * w) as RGB)));
  }
}

/** The palette a run started in, or the drift last held (for things that need a whole palette, such as the garage). */
export function currentPalette(): Palette {
  return weight >= 0.5 ? to : from;
}

/** The page's first palette: every texture that carries palette colours is baked in it, once. */
export function basePalette(): Palette {
  return base;
}

/** Where the blend is: from one palette `w` of the way into another (w 0 is holding `from`). */
export function paletteBlend(): { from: Palette; to: Palette; w: number } {
  return blendNow;
}
const blendNow = { from, to, w: 0 };

/** Whether any colour differs from the page's first palette (then shaders take the live path). */
export function paletteMoved(): boolean {
  return !(from === base && (to === base || weight <= 0));
}

/** Bumped whenever the live colours change, so anything that copies them can tell. */
export function liveColorVersion(): number {
  return liveVersion;
}

/** The live colours worked out again though the palette has not moved: how one is read from it has changed (src/choices.ts). */
export function refreshColors(): void {
  if (!started) return;
  started = false;
  apply(from, to, weight);
}

function apply(a: Palette, b: Palette, w: number): void {
  if (started && a === from && b === to && w === weight) return;
  started = true;
  const t0 = perfStart();
  from = a;
  to = b;
  weight = w;
  blendNow.from = a;
  blendNow.to = b;
  blendNow.w = w;
  for (const l of allLive) l.update(a, b, w);
  for (const l of remapped) l.updateRemap();
  const wa = a.accent ? 1 - w : 0;
  const wb = b.accent ? w : 0;
  live.accentWeight = w <= 0 ? (a.accent ? 1 : 0) : w >= 1 ? (b.accent ? 1 : 0) : wa + wb;
  for (let i = 0; i < primeList.length; i++) refreshPrime(primeList[i]);
  liveVersion++;
  perfEnd(t0, 'palette step');
}

/**
 * Jump to a palette (the first run, and each restart after a wipeout). Unknown
 * names are ignored. Returns whether it changed. The first call also fixes the
 * page's first palette, which textures are baked in.
 */
export function setPalette(id: string): boolean {
  const next = paletteById(id);
  if (!next) return false;
  if (!started) {
    base = next;
    for (const l of allLive) l.setBase(base);
    hazardHolo.baseColor.setHex(hexNum(base.hazard));
  }
  drift.start(next.id);
  const changed = next !== from || next !== to || weight !== 0;
  apply(next, next, 0);
  return changed;
}

/**
 * The drift through a run: its own clock (which runs at `paletteDrift` speed,
 * so 0 holds the palette) and its own seeded random numbers, so it never
 * disturbs anything else that draws on them.
 */
class Drift {
  private schedule = new DriftSchedule(FIRST_PALETTE, () => 0);
  private rng = makeRng(20261205);
  private first = FIRST_PALETTE;
  private clock = 0;
  private at: DriftAt = { from: '', to: '', w: 0 };
  /** a fixed blend (`?blend=` and automated checks), overriding the schedule */
  forced: { from: Palette; to: Palette; w: number } | null = null;

  start(id: string): void {
    const rng = this.rng;
    this.schedule = new DriftSchedule(id, () => rand(rng));
    this.first = id;
    this.clock = 0;
  }

  /** Deal this run's order of palettes by its own seed, so that each run has another, and a replay the one it was ridden in. */
  deal(seed: number): void {
    this.rng = makeRng(seed ^ 20261205);
    this.start(this.first);
  }

  /** Move the drift on by `dt` seconds of play, at `amount` speed, with steps `step` seconds long. */
  advance(dt: number, amount: number, step: number): void {
    if (this.forced) {
      apply(this.forced.from, this.forced.to, this.forced.w);
      return;
    }
    this.clock += Math.max(0, dt) * Math.max(0, amount);
    this.schedule.at(this.clock, step, this.at);
    // In steps of 1/512 of the blend (a few a second): too small to see, and the colours are not recomputed every frame.
    apply(palette(this.at.from), palette(this.at.to), Math.round(this.at.w * 512) / 512);
  }

  /** seconds into this run's drift */
  get seconds(): number {
    return this.clock;
  }
}
export const drift = new Drift();

/** Hold a fixed blend from one palette `w` of the way into another (null to let the drift run again). */
export function forceBlend(a: string | null, b?: string, w = 0): void {
  const pa = a ? paletteById(a) : undefined;
  const pb = b ? paletteById(b) : pa;
  drift.forced = pa && pb ? { from: pa, to: pb, w: Math.min(1, Math.max(0, w)) } : null;
  if (drift.forced) apply(drift.forced.from, drift.forced.to, drift.forced.w);
}

/**
 * Colours that follow the live palette: each target is a palette colour times a
 * strength, copied again whenever the live colours change (no allocation).
 */
export class Tints {
  private list: { target: THREE.Color; src: THREE.Color; k: number }[] = [];
  private version = -1;

  /** Make `target` follow `src` × `k`, and set it now. Returns the target. */
  add(target: THREE.Color, src: THREE.Color, k = 1): THREE.Color {
    this.list.push({ target, src, k });
    target.copy(src).multiplyScalar(k);
    return target;
  }

  /** Copy the live colours again if they have changed. */
  update(): void {
    const v = liveColorVersion();
    if (v === this.version) return;
    this.version = v;
    for (const t of this.list) t.target.copy(t.src).multiplyScalar(t.k);
  }
}

/** A generator of its own for `quietly`, so it never moves Math.random on. */
let quietSeed = 0x9e3779b9;
const quietRandom = () => {
  quietSeed = (quietSeed + 0x6d2b79f5) >>> 0;
  let t = quietSeed;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

/**
 * Make things without drawing on Math.random. Three.js gives every material,
 * texture and geometry an id made from Math.random, so anything the drift adds
 * would otherwise change what a seeded run draws (and `paletteDrift` 0 must
 * match the game before the drift exactly).
 */
export function quietly<T>(make: () => T): T {
  const random = Math.random;
  Math.random = quietRandom;
  try {
    return make();
  } finally {
    Math.random = random;
  }
}

/**
 * Make things that are thrown away again (the shader warm-up's samples, View.warmUp) without moving on
 * either Math.random or `quietly`'s own generator, so neither a seeded run nor anything made quietly later
 * draws anything different for them.
 */
export function aside<T>(make: () => T): T {
  const seed = quietSeed;
  try {
    return quietly(make);
  } finally {
    quietSeed = seed;
  }
}

/**
 * `aside`, for work done in steps that belongs together (a bike built a part at a time, pauseScene.ts): each step is
 * aside like `aside`'s, but the steps draw on one quiet sequence between them, begun where `quietly`'s generator stood
 * at the first step, so the whole draws the numbers it would have drawn made in one piece (three.js's ids among them:
 * batch.ts merges a bike's parts by their materials' ids, which must not repeat within the bike).
 */
export function asideInSteps(): <T>(make: () => T) => T {
  let own: number | null = null;
  return <T>(make: () => T): T => {
    const seed = quietSeed;
    quietSeed = own ?? seed;
    try {
      return quietly(make);
    } finally {
      own = quietSeed;
      quietSeed = seed;
    }
  };
}
