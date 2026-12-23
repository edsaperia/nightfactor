/**
 * The obstacle catalogue: every variant of every size class, one-lane and
 * two-lane, built from the kit (`obstacleKit.ts`) and the ladder's models.
 * Which variant an obstacle wears is picked from its own id, never from
 * `Math.random`, so a seeded run always looks the same; each variant has a
 * few builds (body style, pose, paint, damage), each built once and shared.
 * Every variant fills its size class's box (`CLASS_SHAPE`), so size still
 * reads as danger.
 */
import { marketStallModel } from './market';
import * as THREE from 'three';
import { quietly } from './colors';
import { perfEnd, perfStart } from '../perf';
import { TextureCache } from './textureCache';
import { makeRng, pick, type Rng } from '../sim/rng';
import { STAGE_VARIANTS, type Stage } from '../sim/stages';
import { tuning } from '../sim/tuning';
import { classForLevel, colossusTier, hugeKind, hugeStackHeight, PILLAR_DECK, type MachineClass, type SizeClass } from '../sim/sizeClasses';
import { footBuild } from './mechBuilds';
import { type WalkerFoot } from './walkers';
import { AMBER, BUILDERS, buildSpire, buildStack, C, Kit, type Model } from './obstacleModels';
import {
  barricadeBlock, barricadeSegment, COLUMN, FADED, overpassPillar, posed, TAXI, type Barricade, type Body, type Gate,
  type CarSpec
} from './obstacleKit';
import { primeIndex } from '../sim/primes';
import type { Obstacle, ObstacleKind, Wall } from '../sim/sim';
import { Box, Variant, boxOf, BODIES, carSpec, NEUTRAL, lightOf } from './catalogueBase';
export { type Box, type Variant, boxOf } from './catalogueBase';
import { MECH_CONCEPT, MECH_BASE, TO_TRACKS, GIANTS, walkersNow } from './catalogueMechs';
import { MACHINES, colossusBox } from './catalogueMachines';
import { CATALOGUE } from './catalogueTable';
export { CATALOGUE } from './catalogueTable';
export { type Lying, type Show, layDiagonal, diagonalBoxes, layAcross } from './catalogueVehicles';
export { MACHINES, colossusBox, TANKS } from './catalogueMachines';
export { MECH_HEIGHT, GIANTS, WALKER_VARIANTS, MECH_VARIANTS, LINE_PREVIEW, CAMO_PREVIEW, LINE_GALLERY, ROADSIDE_MECH } from './catalogueMechs';


/**
 * The variants that are mechs: the scouts, the light, line and heavy mechs and Ed's concepts in one lane; the siege mechs
 * and hunchbacks over two; the siege mech and the stilt lander over three; the giants. (Not a felled mech, a wreck, nor
 * the mech hauler, a lorry.)
 */
const MECH_IDS = new Set([
  'scout-truck', 'scout-heavy', 'ovoid-heavy', 'light-mech', 'ovoid-scout', 'line-mech', 'war-mech', 'bastion-mech-war', 'bastion-mech-titan', 'hunker-mech-war', 'hunker-mech-titan',
  'light-mech-striding', 'light-mech-tracks', 'war-mech-striding', 'war-mech-tracks', 'war-mech-foot', 'light-mech-foot',
  'hunch-mech-titan', 'hunch-mech-industry', 'hunch-tracks-titan', 'hunch-tracks-industry', 'hunch-foot-titan', 'hunch-foot-industry',
  'stilt-lander', 'siege-mech-3', 'war-siege-2', 'war-siege-tracks', 'hunch-mech-war', 'mech-arch-3', ...GIANTS.map((g) => g.id),
]);
for (const v of CATALOGUE) if (MECH_IDS.has(v.id)) v.mech = true;

// --- Huge one-lane: the ladder of towers, from 67 -----------------------------------------

/** The huge thing for a prime, as a model: the pillar, or the old ladder's tower. */
function buildHuge(level: number, variation = 0): Model {
  const kind = hugeKind(level);
  const k = new Kit(level + variation * 7919);
  const rng = makeRng((kind === 'spire' ? level : 1009) + variation * 104729);
  let top = 0;
  let debris = C.concrete;
  let light: THREE.Color | undefined;
  if (kind === 'pillar') {
    overpassPillar(k, PILLAR_DECK, 30);
    top = PILLAR_DECK - 0.4;
  } else if (kind === 'stack') {
    top = buildStack(k, hugeStackHeight(level), rng) + 1.0;
    debris = 0x7a2a1c;
  } else if (kind === 'spire') {
    top = 20 + 35 * (1 - Math.exp(-(primeIndex(level) - primeIndex(67) - 7) / 16));
    buildSpire(k, top, rng);
    debris = 0x1a2230;
  } else {
    const built = BUILDERS[kind](k, level, rng);
    top = built.top ?? ({ crane: 8.5, billboard: 11.5, rocket: 16 } as Record<string, number>)[kind];
    debris = built.debris;
    light = built.light;
  }
  const geo = k.build();
  return {
    ...geo, top, light: light ?? k.flameColor ?? AMBER.clone(), lightPower: k.flameColor ? 55 : 45, flickers: !!k.flameColor,
    debris: new THREE.Color(debris), lanes: 1, halfWidth: 1.1,
    front: ({ pillar: 1.0, stack: 3.05, crane: 5.0, billboard: 1.0, rocket: 5.5, spire: 1.6 } as Record<string, number>)[kind], name: kind === 'stack' ? `${hugeStackHeight(level)} squatted freight pods` : kind === 'pillar' ? 'overpass pillar' : kind,
  };
}

// --- Running cars (tuning.carTraffic) ---------------------------------------------------------

/** A running car's settings: lights on, no hazards, intact glass, battered but kept going (`CarSpec.running`). */
function running(box: Box, body: Body, rng: Rng, over: Partial<CarSpec> = {}): CarSpec {
  const s = carSpec(box, body, rng, over);
  return { ...s, lights: 'on', hazards: false, running: true, damage: { dents: !!s.damage?.dents }, ...over };
}

/** Drive away from you, straight in its lane (the drawing turns it a little as it changes lane: obstacles.ts). */
function drive(k: Kit, s: CarSpec, tint = 1): number {
  k.tint = tint;
  const top = posed(k, s, 'forward');
  k.tint = 0;
  return top;
}

/**
 * Running cars (moving traffic, tuning.carTraffic; Ed, 2026-12-10, question 569): what a car of the class drives as
 * when the rules make it traffic (kind 'traffic'). Original designs from the kit's bodies: every one driving away from
 * you, headlights and tail lights on, wheels turning, battered but running. The indicators and brake lights are lamps
 * of the drawing (obstacles.ts), not of the model. Only ever picked for a running car (never a parked one, nor in the garage's
 * wrecks), and a running car never wears anything else.
 */
export const RUNNING_CARS: Variant[] = [
  {
    id: 'running-car', name: 'running car', classes: ['car'], lanes: 1, weight: 6, builds: 10,
    buildName: (b) => `${BODIES[b % 5]}${b >= 5 ? ', loaded' : ''}`,
    build(k, box, b, rng) {
      const s = running(box, BODIES[b % 5], rng, { load: b >= 5 });
      return { top: drive(k, s), debris: s.paint, light: lightOf(s), lightPower: 20 };
    },
  },
  {
    id: 'running-taxi', name: 'running taxi', classes: ['car'], lanes: 1, weight: 2, builds: 2,
    buildName: (b) => ['saloon', 'estate'][b],
    build(k, box, b, rng) {
      const s = running(box, b ? 'estate' : 'saloon', rng, { paint: TAXI, livery: 'taxi' });
      return { top: drive(k, s), debris: TAXI, lightPower: 20 };
    },
  },
  {
    id: 'running-suv', name: 'running SUV', classes: ['car'], lanes: 1, weight: 1, builds: 2,
    build(k, box, b, rng) {
      const s = running(box, 'suv', rng, { load: b === 1 });
      return { top: drive(k, s), debris: s.paint, light: lightOf(s), lightPower: 20 };
    },
  },
  {
    id: 'running-street', name: 'running street car', classes: ['car'], lanes: 1, weight: 2, builds: 3,
    buildName: (b) => ['sports', 'futuristic coupé', 'cyberpunk'][b],
    build(k, box, b, rng) {
      const body = (['sports', 'future', 'cyber'] as Body[])[b];
      const s = running(box, body, rng, { wheel: 0.35, load: false, paint: pick(rng, [FADED.plum, FADED.maroon, FADED.slate, FADED.teal, FADED.mustard, FADED.offWhite]) });
      return { top: drive(k, s) + (body === 'cyber' ? 0.15 : 0), debris: s.paint, light: body === 'future' ? new THREE.Color(0.6, 0.85, 1.0) : lightOf(s), lightPower: 22 };
    },
  },
  {
    id: 'running-battle', name: 'running battle car', classes: ['car'], lanes: 1, weight: 1, builds: 2,
    buildName: (b) => ['saloon', 'estate'][b],
    build(k, box, b, rng) {
      const s = running(box, b ? 'estate' : 'saloon', rng, { battle: true, load: false, len: box.L * 2 * 0.9, width: box.W * 2 * 0.86 });
      return { top: drive(k, s) + 0.2, debris: C.gunmetal, light: NEUTRAL.clone(), lightPower: 24 };
    },
  },
];

// --- Picking and building -------------------------------------------------------------------

/** A well-mixed hash of a whole number (an obstacle's id): picks never touch `Math.random`. */
export function hashId(n: number, salt = 0): number {
  let h = (n * 0x9e3779b1 + salt * 0x85ebca77) >>> 0;
  h ^= h >>> 16;
  h = Math.imul(h, 0x7feb352d) >>> 0;
  h ^= h >>> 15;
  h = Math.imul(h, 0x846ca68b) >>> 0;
  h ^= h >>> 16;
  return h >>> 0;
}

/** The variants that can stand for a class, one-lane or two-lane. */
export function variantsFor(cls: SizeClass, lanes: 1 | 2 | 3 | 4, arch = false, diagonal = false): Variant[] {
  // Every mech two to five lanes (tuning.mechLanes; Ed, 2026-12-12, questions 607 and 608): none in one lane, none over
  // three but the arches the rules make (an obstacle's `mech`, drawn by `dressFor`); the war machines' two-lane mechs
  // only then.
  const worn = (v: Variant): boolean => (tuning.mechLanes ? !(v.mech && (lanes === 1 || lanes === 3)) : !v.mechLanesOnly);
  return CATALOGUE.filter((v) => v.lanes === lanes && v.classes.includes(cls) && !!v.arch === arch && !v.foot && !!v.diagonal === diagonal && worn(v));
}

/** The class a big machine's kind stands for (tuning.bigMachines), or null for anything else. */
const machineClassOf = (kind: ObstacleKind | undefined): MachineClass | null => (kind === 'industry' || kind === 'war' || kind === 'titan' || kind === 'colossus' ? kind : null);

/**
 * Which variant and build an obstacle wears: from its own id, so a seeded run always looks the same. A big
 * machine's kind picks its class; a one-lane thing of 67 to 97 that the rules left as the huge ladder's
 * (not `industry`), and anything huge, wears the ladder's model (null here).
 */
/**
 * A machine of a fighting pair placed on purpose (tuning.duelPairs; duels.ts draws the fight): a live mech of its
 * class (a pair stands side by side two lanes apart, and a tank's turret could not turn to face the other), the first
 * its id (or, failing that, a hash of it) picks. Drawing only:
 * which variant stands for a machine never changes its box. A class with none falls back to the id's own.
 */
export function fighterModel(o: { level: number; kind: ObstacleKind; cls?: SizeClass; stage?: Stage }, id: number): Model {
  // (with tuning.mechLanes no mech stands in one lane: a live tank of its class, where it has one; Ed, 2026-12-12, question 607)
  const want = tuning.mechLanes ? 'tank' : 'mech';
  for (let k = 0; k < 24; k++) {
    const pid = k === 0 ? id : hashId(id, 900 + k) % 0x3fffffff;
    const p = pickVariant(o.level, pid, 1, o.kind, false, undefined, o.cls, o.stage);
    if (!p || (want === 'mech' ? !/mech/i.test(p.variant.name) || /felled|delivery/i.test(p.variant.name) : !p.variant.tank)) continue;
    const m = catalogueModel(o.level, pid, 1, o.kind, false, undefined, o.cls, o.stage);
    if (m.fight?.kind === want) return m;
  }
  return catalogueModel(o.level, id, 1, o.kind, false, undefined, o.cls, o.stage);
}

/** How tall an obstacle is drawn when the variant it wears stands far over its class (`Variant.ownTop`), else undefined. */
export function ownTopOf(o: { level: number; id: number; lane: number; kind: ObstacleKind; cls?: SizeClass; stage?: Stage; pair?: number; pairLane?: number; slant?: 1 | -1 }): number | undefined {
  // (a two-lane piece wears its lower lane's pick, as `dressFor` draws it)
  if (o.pair !== undefined && o.pairLane !== undefined) return pickVariant(o.level, o.pairLane > o.lane ? o.id : o.pair, 2, o.kind, false, o.slant, o.cls, o.stage)?.variant.ownTop;
  return pickVariant(o.level, o.id, 1, o.kind, false, undefined, o.cls, o.stage)?.variant.ownTop;
}

export function pickVariant(level: number, id: number, lanes: 1 | 2 | 3 | 4 = 1, kind?: ObstacleKind, arch = false, slant?: 1 | -1, drawn?: SizeClass, stage?: Stage, mechOnly = false): { variant: Variant; build: number } | null {
  // (`drawn`: the class tuning.stages chose for it, src/sim/stages.ts, whatever its prime)
  const cls = drawn ?? machineClassOf(kind) ?? classForLevel(level);
  if (lanes === 1 && (cls === 'huge' || (cls === 'industry' && kind !== 'industry'))) return null;
  // A running car (tuning.carTraffic) wears a running car, whatever its prime.
  let list = kind === 'traffic' ? RUNNING_CARS : variantsFor(cls, lanes, arch && lanes === 3, slant !== undefined);
  // (with tuning.mechLanes, a standing two-lane mech, `stands`, always a mech: `variantsFor` has left out the others)
  if (mechOnly && tuning.mechLanes) list = list.filter((v) => v.mech);
  // (every titan in one lane was a mech: there, with mechLanes, the heavy tanks, the land fortress and the war machines)
  if (tuning.mechLanes && lanes === 1 && cls === 'titan' && kind !== 'traffic' && !list.length) list = TITAN_STANDINS();
  // (tuning.stages: the stage's own variants of the class, where it names them and has one of these lanes)
  const only = stage ? STAGE_VARIANTS[stage]?.[cls] : undefined;
  // (a stage-only look is worn only where its stage names it: question 596)
  list = list.filter((v) => !v.stageOnly || (kind !== 'traffic' && !!only?.includes(v.id)));
  if (only && kind !== 'traffic' && !(mechOnly && tuning.mechLanes)) {
    const mine = list.filter((v) => only.includes(v.id));
    if (mine.length) list = mine;
  }
  if (!list.length) return null;
  const forced = MECH_CONCEPT ? list.find((v) => v.id.startsWith(MECH_CONCEPT!)) : undefined;
  if (forced) return { variant: forced, build: hashId(id, 2) % forced.builds };
  const total = list.reduce((n, v) => n + v.weight, 0);
  let r = (hashId(id, 1) / 4294967296) * total;
  let variant = list[list.length - 1];
  for (const v of list) {
    if (r < v.weight) {
      variant = v;
      break;
    }
    r -= v.weight;
  }
  // `?mechbase=tracks` (or `legs`): every standing two-lane siege mech and hunchback on tracks (or none), for review.
  if (MECH_BASE) {
    const swap = MECH_BASE === 'tracks' ? TO_TRACKS[variant.id] : Object.keys(TO_TRACKS).find((k) => TO_TRACKS[k] === variant.id);
    const v = swap ? CATALOGUE.find((x) => x.id === swap) : undefined;
    if (v) variant = v;
  }
  // A long vehicle on a diagonal: how it lies from the id, which end is the nearer as the rules laid it (the low bit).
  if (variant.diagonal) return { variant, build: (hashId(id, 2) % (variant.builds / 2)) * 2 + (slant === 1 ? 1 : 0) };
  return { variant, build: hashId(id, 2) % (variant.builds * (variant.angles ?? 1)) };
}

/**
 * The turn of a vehicle for its class of angle: straight, skewed (6 to 10 degrees), half-turned
 * (14 to 20) or well turned (26 to 34), left or right as the build falls. Bigger turns shrink the
 * vehicle to stay inside its box (`skewed`), so a well-turned car is a compact one.
 */
export function turnFor(angleClass: number, build: number, variation = 0): number {
  if (angleClass <= 0) return 0;
  const [lo, hi] = [[0.1, 0.17], [0.25, 0.35], [0.45, 0.6]][Math.min(2, angleClass - 1)];
  const t = (hashId(build * VARIATIONS + variation, 11) % 1000) / 1000;
  return (build % 2 ? -1 : 1) * (lo + (hi - lo) * t);
}

/**
 * How many variations every build comes in (Ed, 2026-12-06: never the same obstacle twice within about
 * 30 s). An obstacle's variation is its id modulo this, and it seeds the build's own dice (its paint,
 * the exact angle of a turned car, a cone's lean, the junk in a skip), so two obstacles alike in every
 * way are at least this many ids apart, which is well over 30 s of road (see test/variety.test.ts).
 */
export const VARIATIONS = 128;
/** The huge ladder's variations (see `catalogueModel`). */
export const HUGE_VARIATIONS = 16;
export const variationOf = (id: number): number => ((id % VARIATIONS) + VARIATIONS) % VARIATIONS;

const models = new Map<string, Model>();

/** When each cached model was last asked for, counted in asks (see `evict`). */
const lastAsked = new Map<string, number>();
let asks = 0;
/**
 * At most this many models are kept; past it, ones not asked for in `STALE` asks, and worn by nothing in the
 * scene, are let go. Nearly every obstacle is a model of its own (a variant's build in one of 128 variations),
 * so the asks alone held about 160 models, 60 MB of vertex data, after a fall from a huge peak (Ed's iPhone
 * deaths of 2026-12-08/09): what is on the road is what matters, and the scene says what that is.
 */
const KEEP = 48;
const STALE = 8;
/**
 * And past this much vertex and index data (MB) the same: the colossi and the generated mechs at huge numbers are
 * several times a small machine's size, and 49 models held 21 MB at Ed's iPhone death of 2026-12-10 (3^20).
 */
const KEEP_MB = 12;
/** each cached model's vertex and index data (bytes), and their sum */
const modelBytes = new Map<string, number>();
let cachedBytes = 0;

function bytesOfModel(m: Model): number {
  let bytes = 0;
  for (const g of [...Object.values(m.geos), m.flames]) {
    if (!g) continue;
    for (const a of Object.values(g.attributes)) bytes += (a as THREE.BufferAttribute).array.byteLength;
    if (g.index) bytes += g.index.array.byteLength;
  }
  return bytes;
}

function keep(key: string, m: Model): void {
  models.set(key, m);
  const b = bytesOfModel(m);
  modelBytes.set(key, b);
  cachedBytes += b;
}

/** every variant model's key ever built this page, and how many builds were of one built before and let go since (for the checks) */
const everBuilt = new Set<string>();
let rebuilt = 0;

const tooMany = () => models.size > KEEP || cachedBytes > KEEP_MB * 1048576;

/**
 * Let go of models not asked for lately and worn by nothing in the scene (src/render/textureCache.ts's roots:
 * an obstacle on the road, or a spare kept for the next), oldest first, until `KEEP` are left. Freed while worn,
 * three.js would quietly upload a model again outside the cache, and nothing would ever free it.
 */
function evict(): void {
  if (!tooMany()) return;
  // (with no scene registered, as in the garage, only staleness can say what is not in use: a longer wait)
  const stale = TextureCache.roots.size ? STALE : 200;
  const old = [...lastAsked].filter(([, at]) => at < asks - stale).sort((a, b) => a[1] - b[1]);
  if (!old.length) return;
  const held = TextureCache.heldGeometries();
  for (const [key] of old) {
    if (!tooMany()) break;
    const m = models.get(key);
    const geos = m ? [...Object.values(m.geos), m.flames].filter((g): g is THREE.BufferGeometry => !!g) : [];
    if (geos.some((g) => held.has(g))) continue;
    for (const g of geos) g.dispose();
    models.delete(key);
    lastAsked.delete(key);
    cachedBytes -= modelBytes.get(key) ?? 0;
    modelBytes.delete(key);
  }
}

/** The cached models (variants and the huge ladder) and their vertex and index data, MB: for the crash report. */
export function catalogueStats(): { models: number; mb: number; built: number; rebuilt: number } {
  return { models: models.size, mb: cachedBytes / 1048576, built: everBuilt.size + rebuilt, rebuilt };
}

/** The model of a variant's build for a class, built once and shared (and let go once long unused). */
// (`:old`: the mechs' old models, for a replay of a run before rules 22, kept apart from the walkers in the cache)
const variantKey = (variant: Variant, build: number, cls: SizeClass, variation: number, tier = 0): string => `${variant.id}:${build}:${cls}:${variation}${cls === 'colossus' ? `:t${tier}` : ''}${walkersNow() ? '' : ':old'}`;
const hugeKey = (level: number, v: number): string => {
  const kind = hugeKind(level);
  return `huge:${kind === 'spire' ? level : kind === 'stack' ? 1000 + hugeStackHeight(level) : 2000 + primeIndex(level)}:${v}`;
};

/**
 * A model built in two frames (Ed's laptop, 2026-12-15, issue #494: the slow frames are what keep the ride off 60, and a
 * model built whole in one frame, up to 27 ms, was the commonest of them; about one new model a second is built in
 * play). An obstacle joins the road far ahead, in the haze, wearing only its number until its model is ready, so a
 * frame's wait is not seen. `stageDress` asks for an obstacle's model in stages: the first call makes the variant's
 * parts and keeps them, the next few merge them into the model a kind of part at a time and lay its edge strips (the
 * two halves of the work, about three to two). Any
 * other caller still gets the whole model at once, finishing one half made if there is one.
 */
const STAGED = { staged: true };
let staging = false;
const halfMade = new Map<string, (whole: boolean) => Model | null>();
/** half-made models kept at most (an obstacle gone before its model was finished leaves one): the oldest is finished */
const HALF_MADE = 6;

/** An obstacle's model, a stage a call: true once it is ready (then `dressFor` gives it at once). */
export function stageDress(o: Obstacle, partnerHere: boolean, wall: Wall | undefined, peer?: Peer): boolean {
  staging = true;
  try {
    dressFor(o, partnerHere, wall, peer);
    return true;
  } catch (err) {
    if (err === STAGED) return false;
    throw err;
  } finally {
    staging = false;
  }
}

export function variantModel(variant: Variant, build: number, cls: SizeClass, variation = 0, tier = 0): Model {
  // (made quietly: three.js draws Math.random for every geometry's id, so how a model is made, how many shapes along the
  // way, no longer moves a seeded run's sparks and flames; question 706)
  return quietly(() => makeVariantModel(variant, build, cls, variation, tier));
}

function makeVariantModel(variant: Variant, build: number, cls: SizeClass, variation: number, tier: number): Model {
  const key = variantKey(variant, build, cls, variation, tier);
  lastAsked.set(key, ++asks);
  let model = models.get(key);
  if (model) return model;
  const finish = halfMade.get(key);
  if (finish) {
    // (a stage more of it for a staged caller, a step of the merging; all that is left for any other)
    const made = finish(!staging);
    if (!made) throw STAGED;
    halfMade.delete(key);
    return made;
  }
  evict();
  const t0 = perfStart();
  // (its dice from its key as it was before the walkers: the old models' `:old` keeps them apart in the cache only)
  let seed = 0;
  for (const ch of key.replace(/:old$/, '')) seed = (seed * 31 + ch.charCodeAt(0)) >>> 0;
  const k = new Kit(seed);
  const rng = makeRng(seed ^ 0x5bd1e995);
  const box = cls === 'huge' ? { L: 3, W: 1.1, H: 6 } : cls === 'colossus' ? colossusBox(variant, tier) : boxOf(cls);
  const base = build % variant.builds;
  const skew = turnFor(Math.floor(build / variant.builds), build, variation);
  const built = variant.build(k, box, base, rng, skew);
  const finishWith = (geo: ReturnType<Kit['build']>, from: number): Model => {
    const made: Model = {
      ...geo, top: built.top,
      gait: k.gait ? { hip: k.gait.hip, bits: k.gait.bits } : undefined,
      fall: k.fall ?? undefined,
      light: built.light ?? k.flameColor ?? NEUTRAL.clone(),
      lightPower: built.lightPower ?? (k.flameColor ? 55 : 22),
      flickers: !!k.flameColor,
      debris: new THREE.Color(built.debris),
      lanes: variant.lanes,
      fixedWidth: variant.lanes >= 2,
      front: box.L,
      halfWidth: box.W,
      name: variant.name + (variant.buildName ? `, ${variant.buildName(base)}` : '') + (built.note ? `, ${built.note}` : '') + (skew ? `, turned ${Math.round((skew * 180) / Math.PI)}°` : ''),
      bomp: variant.bomp,
    };
    keep(key, made);
    if (everBuilt.has(key)) rebuilt++;
    else everBuilt.add(key);
    perfEnd(from, 'obstacle model built');
    return made;
  };
  if (staging) {
    // The parts are made: the merging is the next call's.
    perfEnd(t0, 'obstacle model parts');
    const merging = k.buildSteps();
    halfMade.set(key, (whole) => {
      const from = perfStart();
      for (;;) {
        const step = merging.next();
        if (step.done) return finishWith(step.value, from);
        if (!whole) {
          perfEnd(from, 'obstacle model merging');
          return null;
        }
      }
    });
    if (halfMade.size > HALF_MADE) {
      const [oldest, finishOldest] = halfMade.entries().next().value!;
      halfMade.delete(oldest);
      finishOldest(true);
    }
    throw STAGED;
  }
  return finishWith(k.build(), t0);
}


/** The model an obstacle wears: its variant from its id, or (from 67) the huge ladder's for its prime. */
export function catalogueModel(level: number, id: number, lanes: 1 | 2 | 3 | 4 = 1, kind?: ObstacleKind, arch = false, slant?: 1 | -1, drawn?: SizeClass, stage?: Stage, mechOnly = false): Model {
  const pickd = pickVariant(level, id, lanes, kind, arch, slant, drawn, stage, mechOnly);
  if (!pickd) {
    // The huge ladder comes in 16 variations each (its own dice: pod paint, lit floors and shacks, which
    // lamps have failed, the tags), fewer than the rest because each is many times their size to build.
    const v = variationOf(id) % HUGE_VARIATIONS;
    const key = hugeKey(level, v);
    lastAsked.set(key, ++asks);
    let m = models.get(key);
    if (!m) {
      evict();
      const t0 = perfStart();
      keep(key, (m = quietly(() => buildHuge(level, v))));
      perfEnd(t0, 'huge model built');
    }
    return m;
  }
  const cls = drawn ?? machineClassOf(kind) ?? classForLevel(level);
  return variantModel(pickd.variant, pickd.build, cls, variationOf(id), cls === 'colossus' ? colossusTier(level) : 0);
}

/** The height a huge thing stands, for the garage's framing. */
export function hugeTop(level: number): number {
  return catalogueModel(level, 0).top;
}

// --- Barricades -------------------------------------------------------------------------------

const segments = new Map<string, Model>();
/**
 * One lane of a barricade: a lane of its gate (the small-prime stretch, one or two lanes) or of its big
 * part either side. `lane` is its place across the road.
 */
export function barricadeModel(design: Barricade, lane: number, part: Gate | 'block' = 'one'): Model {
  const key = `${design}:${lane % 6}:${part}`;
  let m = segments.get(key);
  if (m) return m;
  const t0 = perfStart();
  const { k, top, geo } = quietly(() => {
    const k = new Kit(hashId(lane, 9));
    const top = part === 'block' ? barricadeBlock(k, design, COLUMN, lane % 6) : barricadeSegment(k, design, COLUMN, lane % 6, part);
    return { k, top, geo: k.build() };
  });
  m = { ...geo, top, light: k.flameColor ?? AMBER.clone(), lightPower: k.flameColor ? 50 : 24, flickers: !!k.flameColor, debris: new THREE.Color(C.concrete), name: design, fixedWidth: true };
  segments.set(key, m);
  perfEnd(t0, 'barricade model built');
  return m;
}

/** Which barricade a smash wall is built as: from its id. */
export function barricadeFor(wallId: number): Barricade {
  return (['police', 'concrete', 'containers', 'tyres', 'scrap', 'shields'] as Barricade[])[hashId(wallId, 7) % 6];
}

// --- On the road ----------------------------------------------------------------------------------

/**
 * What an obstacle on the road wears. A part of a smash wall: its lane of the wall's barricade (the gate
 * of a mixed wall, or a big piece either side of it). One column of a two-lane piece, its partner still
 * on the road: the lower lane draws the whole piece and the other shows only its number (`bare`). Once a
 * partner is gone (smashed, or it hit you), the survivor stands alone as a one-lane thing of its class.
 * Anything else: its variant, from its id.
 */
export function dressFor(o: Obstacle, partnerHere: boolean, wall: Wall | undefined, peer?: Peer): { model: Model; bare: boolean; block: boolean } {
  // A cone column's cones (tuning.coneEvery): every one the same upright traffic cone (coneColumns.ts draws them).
  if (o.cone) return { model: columnModel(o), bare: false, block: false };
  if (o.wall !== undefined) {
    const { design, i, part } = wallPart(o, wall);
    return { model: barricadeModel(design, i, part), bare: false, block: part === 'block' };
  }
  // A giant mech (tuning.mechGiants): its shape, and what its feet do, from the rules.
  if (o.giant && o.trio && partnerHere) return { model: giantModel(o, peer), bare: o.id !== o.trio[0], block: false };
  // A three-lane mech (tuning.mechLanes, mechArches): an arch, from the rules.
  if (o.trio && o.mech && partnerHere) return { model: variantModel(MECH_ARCH, mechArchBuild(o), 'titan', variationOf(o.trio[0])), bare: o.id !== o.trio[0], block: false };
  if (o.trio && partnerHere) return { model: catalogueModel(o.level, o.trio[0], o.trio.length as 3 | 4, o.kind, !!o.arch, o.slant, o.cls, o.stage), bare: o.id !== o.trio[0], block: false };
  if (o.pair !== undefined && o.pairLane !== undefined && partnerHere) {
    const leadId = o.pairLane > o.lane ? o.id : o.pair;
    // A striding mech whose foot moves (tuning.mechStomp, mechLift) or which walks (tuning.mechWalk): which foot, how,
    // and which way it walks, from the rules.
    const fb = footVariant(o);
    if (fb) return { model: variantModel(fb.variant, fb.build, fb.cls, variationOf(leadId)), bare: o.pairLane < o.lane, block: false };
    return { model: catalogueModel(o.level, leadId, 2, o.kind, false, o.slant, o.cls, o.stage, !!o.stands), bare: o.pairLane < o.lane, block: false };
  }
  if (o.duel !== undefined) return { model: fighterModel(o, o.id), bare: false, block: false };
  return { model: catalogueModel(o.level, o.id, 1, o.kind, false, undefined, o.cls, o.stage), bare: false, block: false };
}

/**
 * What a column's piece wears (tuning.coneEvery): every cone the catalogue's upright traffic cone; a jam's cars a car, a
 * taxi or a street car, its vans a minibus, its buses a bus; a platoon's tanks a main battle tank, its scouts a light
 * scout tank. Few models, so a column lane is drawn in few batches (coneColumns.ts); each straight, not turned.
 */
const COLUMN_MODELS: Record<string, string[]> = {
  'cones:cone': ['cone'], 'jam:car': ['car', 'taxi', 'cyber'], 'jam:van': ['minibus'], 'jam:truck': ['bus'],
  'platoon:truck': ['battle-tank'], 'platoon:van': ['scout-tank'],
};
export function columnModel(o: Pick<Obstacle, 'cone' | 'cls' | 'id' | 'lane'>): Model {
  const c = o.cone!;
  // (a market's stalls: market.ts)
  if (c.of === 'market') return marketStallModel(o);
  const ids = COLUMN_MODELS[`${c.of}:${o.cls}`] ?? ['cone'];
  const id = ids[(c.col * 7 + c.k * 3 + c.i * 5) % ids.length];
  const variant = CATALOGUE.find((v) => v.id === id)!;
  return variantModel(variant, 0, o.cls ?? 'cone', 0);
}


/** A pair's siege mech variant and build when its foot moves or it walks (`footBuild`); none otherwise. */
function footVariant(o: Obstacle): { variant: Variant; build: number; cls: 'titan' | 'industry' } | undefined {
  if ((!o.foot && !o.walk) || (o.kind !== 'titan' && o.kind !== 'industry') || o.pairLane === undefined) return undefined;
  // (a third of them the hunchback, by the piece's dice: mechConcepts.ts)
  const hunch = MECH_CONCEPT ? MECH_CONCEPT === 'hunch' : variationOf(o.pairLane > o.lane ? o.id : o.pair!) % 3 === 2;
  const variant = CATALOGUE.find((v) => v.id === (hunch ? `hunch-foot-${o.kind}` : o.kind === 'titan' ? 'war-mech-foot' : 'light-mech-foot'))!;
  const foot = o.foot && { stomp: o.foot.kind !== 'lift', right: o.foot.lane > Math.min(o.lane, o.pairLane) };
  return { variant, build: footBuild(foot, o.walk ? (o.walk.dir < 0 ? 'toward' : 'away') : undefined), cls: o.kind };
}

/**
 * A giant mech's build: its gait (0 to 8), or 9, standing on tracks, for three in ten of the standing ones (no foot moves),
 * from a hash of its id (Ed, 2026-12-10: "These look much better with 2 and 3 lane ones"). `?mechbase=tracks` (or `legs`)
 * puts every standing one on tracks (or none), for review.
 */
/** Another obstacle on the road by its id (the renderer's lookup), for a giant's feet in its other lanes. */
export type Peer = (id: number) => Obstacle | undefined;
/**
 * What a giant's feet do, drawn as the rules play them (0 stands, 1 stomps, 2 lifts; Ed, 2026-12-12, through the
 * coordinator: the drawing must show what the rules do). Each foot from its own lanes' obstacle's `foot`, the one the
 * rules move: its leftmost lane (`trio[0]`) for the left foot, its rightmost for the right. The stored gait (3 × left +
 * right) cannot be read back for every giant: the rules take each foot's move as `(h >> n) % 3`, negative for a
 * negative hash and played as standing, so a gait of 1 is (0, 1) or (1, -2). Only where a foot's obstacle is not to
 * hand is the gait read instead, a negative move standing.
 */
export function giantFeetDrawn(o: Obstacle, peer?: Peer): [WalkerFoot, WalkerFoot] {
  const ids = o.trio!;
  const gait = o.gait ?? 0;
  const fromGait = [Math.floor(gait / 3) % 3, gait % 3].map((d) => (d === 1 || d === 2 ? d : 0)) as [WalkerFoot, WalkerFoot];
  return [ids[0], ids[ids.length - 1]].map((id, i) => {
    const part = id === o.id ? o : peer?.(id);
    if (!part) return fromGait[i];
    return part.foot ? (part.foot.kind === 'stomp' ? 1 : 2) : 0;
  }) as [WalkerFoot, WalkerFoot];
}
export function giantBuild(o: Obstacle, peer?: Peer): number {
  const [left, right] = giantFeetDrawn(o, peer);
  const gait = left * 3 + right;
  if (gait !== 0) return 0 + gait;
  if (MECH_BASE) return MECH_BASE === 'tracks' ? 9 : 0;
  return hashId(o.trio![0], 7) % 10 < 3 ? 9 : 0;
}
/** What a titan in one lane is drawn as with tuning.mechLanes, when it may not be a mech: heavy tanks and war machines. */
let titanStandins: Variant[] | undefined;
const TITAN_STANDINS = (): Variant[] => (titanStandins ??= ['heavy-tank', 'land-fortress', 'siege-tank', 'hover-tank', 'missile-carrier'].map((id) => CATALOGUE.find((v) => v.id === id)!));
/** The three-lane mech (tuning.mechLanes, mechArches), and its build: on tracks three in ten of them, from its id. */
const MECH_ARCH = MACHINES.find((v) => v.id === 'mech-arch-3')!;
const mechArchBuild = (o: Obstacle): number => (MECH_BASE ? (MECH_BASE === 'tracks' ? 1 : 0) : hashId(o.trio![0], 7) % 10 < 3 ? 1 : 0);
/** The model a giant mech's lanes wear (the leftmost draws it): its shape's variant, its gait the build. */
function giantModel(o: Obstacle, peer?: Peer): Model {
  const variant = GIANTS[o.giant! - 3];
  return variantModel(variant, giantBuild(o, peer), 'colossus', variationOf(o.trio![0]), colossusTier(o.level));
}

/**
 * Which lane of which barricade a part of a smash wall wears. A mixed row's police roadblock is a sawhorse per
 * lane, not booms across two lanes, so each lane reads as its own prime.
 */
function wallPart(o: Obstacle, wall: Wall | undefined): { design: Barricade; i: number; part: Gate | 'block' } {
  const design = barricadeFor(o.wall!);
  const left = wall?.left ?? 0;
  const i = Math.round(o.lane - left);
  let part: Gate | 'block' = 'one';
  if (wall?.gate) {
    if (o.lane < wall.gate.left || o.lane > wall.gate.right) part = 'block';
    else if (design === 'police' && wall.gate.right > wall.gate.left) part = o.lane === wall.gate.left ? 'left' : 'right';
  } else if (design === 'police' && !wall?.primes) {
    const last = wall ? wall.right - left : Infinity;
    part = i % 2 === 0 ? (i === last ? 'one' : 'left') : 'right';
  }
  return { design, i, part };
}

/**
 * Whether the model `dressFor` would give this obstacle is built already, so wearing it costs nothing
 * (it asks for nothing and builds nothing: the cache's bookkeeping is left as it is).
 */
export function dressReady(o: Obstacle, partnerHere: boolean, wall: Wall | undefined, peer?: Peer): boolean {
  if (o.wall !== undefined) {
    const { design, i, part } = wallPart(o, wall);
    return segments.has(`${design}:${i % 6}:${part}`);
  }
  if (o.giant && o.trio && partnerHere) return models.has(variantKey(GIANTS[o.giant - 3], giantBuild(o, peer), 'colossus', variationOf(o.trio[0]), colossusTier(o.level)));
  if (o.mech && o.trio && partnerHere) return models.has(variantKey(MECH_ARCH, mechArchBuild(o), 'titan', variationOf(o.trio[0])));
  const three = !!o.trio && partnerHere;
  const two = !three && o.pair !== undefined && o.pairLane !== undefined && partnerHere;
  const id = three ? o.trio![0] : two ? (o.pairLane! > o.lane ? o.id : o.pair!) : o.id;
  const fb = two ? footVariant(o) : undefined;
  if (fb) return models.has(variantKey(fb.variant, fb.build, fb.cls, variationOf(id), 0));
  const pickd = pickVariant(o.level, id, three ? (o.trio!.length as 3 | 4) : two ? 2 : 1, o.kind, three && !!o.arch, three || two ? o.slant : undefined, o.cls, o.stage, two && !!o.stands);
  if (!pickd) return models.has(hugeKey(o.level, variationOf(id) % HUGE_VARIATIONS));
  const cls = o.cls ?? machineClassOf(o.kind) ?? classForLevel(o.level);
  return models.has(variantKey(pickd.variant, pickd.build, cls, variationOf(id), cls === 'colossus' ? colossusTier(o.level) : 0));
}

/** Whether smashing it goes "bomp": a traffic cone, or a line of them. */
export function bomps(o: Obstacle): boolean {
  if (o.wall !== undefined || o.kind === 'rider' || o.kind === 'pole') return false;
  return !!dressFor(o, true, undefined).model.bomp;
}

/**
 * How many lanes the mech an obstacle's piece is drawn as takes (0 if it is not drawn as a mech): a giant its lanes, a
 * three-lane piece 3 (a mech arch, tuning.mechLanes, or a mech variant), a pair 2, a fighter (`fighterModel`) or a lone
 * piece 1. For scripts/mechShare.ts and the tests (with tuning.mechLanes no mech is ever one lane); builds nothing.
 */
export function mechSpan(o: Obstacle): number {
  if (o.giant) return o.giant;
  if (o.trio) {
    if (o.mech) return 3;
    const p = pickVariant(o.level, o.trio[0], o.trio.length as 3 | 4, o.kind, !!o.arch, o.slant, o.cls, o.stage);
    return p?.variant.mech ? o.trio.length : 0;
  }
  if (o.pair !== undefined && o.pairLane !== undefined) {
    if (footVariant(o)) return 2;
    const p = pickVariant(o.level, o.pairLane > o.lane ? o.id : o.pair, 2, o.kind, false, o.slant, o.cls, o.stage, !!o.stands);
    return p?.variant.mech ? 2 : 0;
  }
  if (o.duel !== undefined) {
    for (let k = 0; k < 24; k++) {
      const pid = k === 0 ? o.id : hashId(o.id, 900 + k) % 0x3fffffff;
      const p = pickVariant(o.level, pid, 1, o.kind, false, undefined, o.cls, o.stage);
      if (p?.variant.mech) return 1;
    }
    return 0;
  }
  return pickVariant(o.level, o.id, 1, o.kind, false, undefined, o.cls, o.stage)?.variant.mech ? 1 : 0;
}
