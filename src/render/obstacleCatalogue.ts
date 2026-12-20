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
import { makeRng, pick, range, type Rng } from '../sim/rng';
import { STAGE_VARIANTS, type Stage } from '../sim/stages';
import { tuning } from '../sim/tuning';
import { CLASS_SHAPE, classForLevel, colossusTier, hugeKind, hugeStackHeight, PILLAR_DECK, type MachineClass, type SizeClass } from '../sim/sizeClasses';
import { launchCrawler, radarCrawler } from './hugeVehicles';
import { FOOT_BUILDS, footBuild, giantBuildOf, WALKER_BUILDS, type Walk } from './mechBuilds';
import { fallenWalker, FALLEN, walkerMech, WALKER_DESIGNS, type WalkerDesign, type WalkerFoot, type WalkerLanes } from './walkers';
import { billboardHoarding, billboardTower, HOARDING_ASPECT, HOARDING_BUILDS, HOARDING_LIFTS, hoardingName, TALL_FACES, TOWER_HEIGHTS } from './billboards';
import { aim, tankBody, tankLook, TANK_PAINTS, type TankSpec, type TankState, type TankStyle } from './tanks';
import { bastionMech, hunchMech, hunkerMech, ovoidMech, stiltMech } from './mechConcepts';
import { CAMO_FACTION, FACTION_COUNT, FACTION_IDS, FACTIONS, felledMech, livery, type Faction, heavyMech, linePlan, scoutMech, siegeMech, fortressMech, MECH_DESIGNS, planName, MECH_NAMES, type MechDesign, type MechFoot, type MechPlan } from './mechs';
import { CAMO_PATTERNS, CAMO_SETS, HAZARD_SET } from './camo';
import { AMBER, BUILDERS, buildSpire, buildStack, C, Kit, type Model } from './obstacleModels';
import {
  apc, armouredCar, arrowBoard, CHAR, OLIVE, jerseyBlock, trike, barricadeBlock, barricadeSegment, bikeWreck, CAR_PAINTS, collapsedScaffold, COLUMN, cone, drum, fallenGantry, FADED, fire,
  generator, kiosk, launcher, marketStall, overpassPillar, POLICE, posed, roadSign, scooterPile, skipBin, tank, TAXI, trestle,
  trolley, truck, turned, tyreStack, vending, skewed, gapBarricade, hedgehog, brightFinish, type Barricade, type Body, type Gate, type CarSpec, type Pose,
} from './obstacleKit';
import { diagonalOf, frontBands } from '../sim/diagonal';
import { primeIndex } from '../sim/primes';
import {
  artillery, crawlerCrane, crawlerTransporter, hoverTank, landship, missileCarrier, mobileFactory,
  MACHINE, spanOf, straddleCrane, superTank, type MachineBuilt,
} from './bigMachines';
import type { Obstacle, ObstacleKind, Wall } from '../sim/sim';

/** A class's box: half length, half width, height (model units). */
export interface Box {
  L: number;
  W: number;
  H: number;
}

interface Built {
  top: number;
  debris: number;
  light?: THREE.Color;
  lightPower?: number;
  /** what the build's dice chose that its name should say (a vehicle on its side: which face is toward you) */
  note?: string;
}

export interface Variant {
  id: string;
  name: string;
  /** the size classes it stands for */
  classes: SizeClass[];
  lanes: 1 | 2 | 3 | 4 | 5;
  /** how often, against the others of its class and lanes */
  weight: number;
  /** how many different builds it has (body, pose, paint, damage) */
  builds: number;
  /** traffic cones: smashed, they go "bomp" */
  bomp?: boolean;
  /** a titan arch (tuning.titanArches): three lanes wide, its middle lane a lit passage, open in the rules */
  arch?: boolean;
  /** a mech (set from `MECH_IDS`): with tuning.mechLanes (rules 22) never worn in one lane, nor three but as an arch */
  mech?: true;
  /** worn only with tuning.mechLanes (rules 22): the war machines' two-lane mechs */
  mechLanesOnly?: true;
  /** a striding mech whose foot moves (tuning.mechStomp, mechLift): worn only by such a piece (`dressFor`), never picked by chance */
  foot?: boolean;
  /**
   * As a colossus (tuning.hugeVehicles, from 211): the height it is built to at the bottom of the huge band, model
   * units, and how much taller each decade of its number makes it (`colossusTier`), as a share of that. Without it,
   * a big machine drawn as a colossus is 1.6 times its own class's height, 8% taller a decade.
   */
  colossus?: { base: number; grow: number };
  /**
   * How tall it is drawn at most against its box's height (1.15 if not given): for clearance.ts, so gantries and
   * footbridges stand aside without building the model (the heavy mechs stand 2.0 and 2.45 times their box, masts and stacks included).
   */
  tallness?: number;
  /**
   * How tall it is drawn, model units, where that is far over its class's other kinds (the old huge ladder's billboard
   * among the tiny things): left out of its class's top (clearance.ts `classTop`), and counted for the obstacles that
   * wear it alone (`ownTopOf`), so not every cone clears the footbridges.
   */
  ownTop?: number;
  /** a long vehicle on a diagonal across its lanes (layDiagonal): worn only where the rules lay one so (an obstacle's `slant`) */
  diagonal?: true;
  /**
   * worn only where a stage names it (`STAGE_VARIANTS`, src/sim/stages.ts: the military and the war zone), never with
   * stages off (Classic) nor in another stage (Ed, 2026-12-10, question 596: the hedgehogs and gapped barricades)
   */
  stageOnly?: true;
  /** one of the tank family (tanks.ts; Ed, 2026-12-08): shown together on the garage's tanks page */
  tank?: boolean;
  /** a build's name, for the garage */
  buildName?: (b: number) => string;
  /**
   * Vehicles stand at many angles (Ed): how many classes of turn each build comes in (straight,
   * skewed, half-turned, well turned), each its own cached build. Their builder gets the turn.
   */
  angles?: number;
  build(k: Kit, box: Box, b: number, rng: Rng, skew: number): Built;
}

export const boxOf = (cls: Exclude<SizeClass, 'huge'>): Box => {
  const s = CLASS_SHAPE[cls];
  return { L: s.halfLength, W: s.halfWidth, H: s.height };
};

/** One of the old ladder's models, kept as a variant of the class its box fits. */
function ladder(kind: keyof typeof BUILDERS): Variant['build'] {
  return (k, box, _b, rng) => {
    const out = BUILDERS[kind](k, 0, rng);
    return { top: out.top ?? box.H, debris: out.debris, light: out.light, lightPower: out.lightPower };
  };
}

/**
 * One of the old huge ladder's tall pieces (Ed, 2026-12-12, question 609: "we can bring this one back in a lower level"),
 * drawn `scale` times its ladder size, its top the ladder's.
 */
function ladderPiece(kind: 'crane' | 'rocket', top: number, scale = 1): Variant['build'] {
  return (k, _box, _b, rng) => {
    let out: ReturnType<(typeof BUILDERS)[typeof kind]> | undefined;
    k.frame([0, 0, 0], [0, 0, 0], scale, () => { out = BUILDERS[kind](k, 0, rng); });
    return { top: top * scale, debris: out!.debris, light: out!.light, lightPower: out!.lightPower ?? 45 };
  };
}

// --- Car settings ----------------------------------------------------------------

const BODIES: Body[] = ['hatch', 'saloon', 'estate', 'kei', 'coupe'];
const POSES: Pose[] = ['forward', 'backward', 'roof'];

function carSpec(box: Box, body: Body, rng: Rng, over: Partial<CarSpec> = {}): CarSpec {
  const tall = body === 'suv' || body === 'kei' ? 1 : body === 'sports' ? 0.74 : body === 'future' ? 0.8 : body === 'coupe' ? 0.86 : 0.93;
  const damage = range(rng, 0, 1);
  const s: CarSpec = {
    body, len: box.L * 2 * 0.97, width: box.W * 2 * 0.92, height: box.H * tall * 0.9, wheel: body === 'suv' ? 0.4 : body === 'kei' ? 0.3 : 0.34,
    paint: pick(rng, CAR_PAINTS), hazards: range(rng, 0, 1) < 0.5, lights: range(rng, 0, 1) < 0.3 ? 'on' : 'failing',
    damage: { dents: damage < 0.7, door: damage < 0.25, windows: damage > 0.55 },
    load: range(rng, 0, 1) < 0.2,
    ...over,
  };
  // About half bright and glossy, a third of those in a livery (question 605), from its own dice: not a burnt one, nor a
  // taxi, police car or ambulance (their own liveries), nor one whose paint the caller chose.
  const f = brightFinish([range(rng, 0, 1), range(rng, 0, 1), range(rng, 0, 1)]);
  if (f && !s.damage?.burnt && !s.livery && over.paint === undefined) return { ...s, paint: f.paint, finish: f.finish };
  return s;
}

/** The light a thing without fire gives off: a neutral warm white, so its paint reads true. */
const NEUTRAL = new THREE.Color(1.0, 0.84, 0.66);
// (A police car's light a cool blue-white, so its white reads as white; Ed, 2026-12-12: "white and blue police colours".)
const lightOf = (s: CarSpec): THREE.Color => (s.damage?.burnt ? new THREE.Color(1, 0.42, 0.06) : s.livery === 'police' ? new THREE.Color(0.62, 0.72, 1.0) : NEUTRAL.clone());

// --- The big machines (tuning.bigMachines; models in bigMachines.ts) ---------------------

const BURN = (b: number): string => ['', ', other pose', ', burning'][b] ?? '';
/** A big machine as a variant: its builder, its class, its lanes; three builds (as found, another pose, burning). */
function machine(id: string, name: string, cls: MachineClass, lanes: 1 | 2 | 3, weight: number, build: (k: Kit, box: Box, b: number, rng: Rng) => MachineBuilt): Variant {
  // (a standing mech's burning build stands as found since 2026-12-15: mechKit.ts `upright`)
  const name3 = (b: number): string => (b === 2 && /mech/.test(name) && !/felled/.test(name) ? 'as found (was on fire)' : BURN(b).replace(/^, /, '') || 'as found');
  return { id, name, classes: [cls], lanes, weight, builds: 3, buildName: name3, build: (k, box, b, rng) => build(k, box, b, rng) };
}

/**
 * Which heavy mech stands for an obstacle (mechs.ts): a design picked by its id (the build's dice), facing away or toward
 * you. `?mech=bulwark` (or any design) draws every mech as that design, `&mechface=toward|away` turns them all, for review.
 */
const PREVIEW_PARAMS = typeof location !== 'undefined' ? new URLSearchParams(location.search) : null;
const MECH_ONLY = PREVIEW_PARAMS?.get('mech') ?? null;
const MECH_FACE = PREVIEW_PARAMS?.get('mechface') ?? null;
function designOf(rng: Rng, designs: readonly MechDesign[] = MECH_DESIGNS): MechDesign {
  const d = pick(rng, designs);
  return (designs as string[]).includes(MECH_ONLY ?? '') ? (MECH_ONLY as MechDesign) : d;
}
/** `?faction=neon` (or any faction) dresses every mech and tank in that livery; `?faction=none` the old paints, for review. */
const MECH_FACTION = PREVIEW_PARAMS?.get('faction') ?? null;
/**
 * A war vehicle (the personnel carrier, the missile launcher, the armoured car) in a faction's livery as the tanks wear
 * it (Ed, 2026-12-12), its faction from the build's dice: a pattern over its painted body, sized to its length.
 */
function inLivery(k: Kit, rng: Rng, len: number, draw: () => void): void {
  const faction = factionOf(rng);
  const dye = Math.floor(range(rng, 0, 1e9));
  if (faction) livery(k, FACTIONS[faction], len / 10, makeRng(dye));
  draw();
  k.camo = 0;
  k.recolour = null;
}
/** A faction from the build's dice (so from the obstacle's id), every faction alike, as `?faction=` overrides it. */
function factionOf(rng: Rng): Faction | undefined {
  const picked = pick(rng, FACTION_IDS);
  return MECH_FACTION === 'none' ? undefined : (FACTION_IDS as string[]).includes(MECH_FACTION ?? '') ? (MECH_FACTION as Faction) : picked;
}
/** `?concept=bastion` (or hunker, ovoid, hunch, stilt): that one of Ed's concepts (mechConcepts.ts) wherever its class and lanes come, for review. */
const MECH_CONCEPT = PREVIEW_PARAMS?.get('concept') ?? null;
function mechOf(k: Kit, H: number, b: number, rng: Rng, cx = 0, wide = 0, designs: readonly MechDesign[] = MECH_DESIGNS, foot?: MechFoot, line = false): MachineBuilt {
  const d = designOf(rng, designs);
  const toward = range(rng, 0, 1) < 0.5;
  // Its faction's livery (Ed, 2026-12-10, questions 567 and 571), from the build's dice (so from the obstacle's id).
  const faction = factionOf(rng);
  // A line mech (101 to 199) is assembled from the designs' parts (mechs.ts `linePlan`), on dice of its own.
  const plan = line && MECH_PARTS ? linePlan(d, makeRng(Math.floor(range(rng, 0, 1e9))), H) : undefined;
  if (plan) based(plan);
  return heavyMech(k, rng, { H, b, design: d, cx, toward: MECH_FACE ? MECH_FACE === 'toward' : toward, wide, foot, faction, plan });
}
/** `?mechparts=0` builds every line mech as its design's preset, no parts swapped, for review. */
const MECH_PARTS = PREVIEW_PARAMS?.get('mechparts') !== '0';
/** `?mechbase=tracks` (or `legs`) stands every line mech on tracks (or on legs), for review. */
const MECH_BASE = ((p) => (p === 'tracks' || p === 'legs' ? p : null))(PREVIEW_PARAMS?.get('mechbase') ?? null);
function based(plan: MechPlan): MechPlan {
  if (MECH_BASE) plan.base = MECH_BASE;
  return plan;
}
/**
 * The line mechs of 101 to 139 (the war class), which replace the two-legged walker: the heavy mechs at 2.4 times the
 * war box (10.8 units, between the light mechs' 8 and the titans' 11.9). Below a titan's height the escort's blade and
 * the demolition mech's fists hang too low for the lane (mechs.ts `armsFor`): those mechs carry other arms there.
 */
const LINE_WAR = 2.4;
/**
 * A scout mech (mechs.ts `scoutMech`; the scout class, 37 to 97, Ed 2026-12-10, question 567): facing away or toward
 * you and in a faction's livery from the build's dice, as the heavy mechs are.
 */
function scoutOf(k: Kit, H: number, b: number, rng: Rng): MachineBuilt {
  const toward = range(rng, 0, 1) < 0.5;
  const faction = factionOf(rng);
  return scoutMech(k, rng, { H, b: b % 3, toward: MECH_FACE ? MECH_FACE === 'toward' : toward, faction });
}
/** The scouts' heights against their class's box: 5.3 units at 37 to 46 (the truck box), 6.5 at 47 to 61, 7.2 at 67 to 97. */
const SCOUT = 2.6;
const SCOUT_INDUSTRY = 1.8;
const SCOUT_BUILDS = (b: number) => ['as found', 'another pose', 'as found (was on fire)'][b % 3];

/**
 * A siege mech (mechs.ts `siegeMech`; the siege class, Ed 2026-12-10, question 567): the two- and three-lane mechs and
 * the ones whose foot moves, low and broad on four legs, facing away or toward you in a faction's livery from the dice.
 */
function siegeOf(k: Kit, H: number, b: number, rng: Rng, lanes: 2 | 3, foot?: MechFoot, walk?: 'toward' | 'away', tracks = false): MachineBuilt {
  if (walkersNow() && lanes === 2) return walkerFor(k, rng, 2, b, foot, walk, tracks, undefined, H / 1.25);
  const dice = range(rng, 0, 1) < 0.5;
  // A walker faces the way it walks (tuning.mechWalk).
  const toward = walk ? walk === 'toward' : MECH_FACE ? MECH_FACE === 'toward' : dice;
  const faction = factionOf(rng);
  const half = ((lanes - 1) * COLUMN) / 2;
  return siegeMech(k, rng, { H, b: b % 3, cx: half, wide: half, toward, foot, faction, middle: lanes === 3, walk: !!walk, tracks });
}
/**
 * Ed's five concepts (mechConcepts.ts; Ed, 2026-12-10: "Some other mech concepts you might like to make while you're at
 * it"): facing away or toward you and in a faction's livery from the build's dice, as the other mechs are. A walker
 * faces the way it walks.
 */
function conceptDice(rng: Rng, walk?: 'toward' | 'away'): { toward: boolean; faction: Faction | undefined } {
  const dice = range(rng, 0, 1) < 0.5;
  const faction = factionOf(rng);
  return { toward: walk ? walk === 'toward' : MECH_FACE ? MECH_FACE === 'toward' : dice, faction };
}
function hunchOf(k: Kit, H: number, b: number, rng: Rng, foot?: MechFoot, walk?: 'toward' | 'away', tracks = false): MachineBuilt {
  if (walkersNow()) return walkerFor(k, rng, 2, b, foot, walk, tracks, undefined, H / 1.25);
  const { toward, faction } = conceptDice(rng, walk);
  return hunchMech(k, rng, { H, b: b % 3, cx: COLUMN / 2, wide: COLUMN / 2, toward, foot, faction, walk: !!walk, tracks });
}
const CONCEPT_BUILDS = SCOUT_BUILDS;
function ovoidOf(k: Kit, H: number, b: number, rng: Rng): MachineBuilt {
  const { toward, faction } = conceptDice(rng);
  return ovoidMech(k, H, b % 3, rng, toward, faction);
}
/** The stilt lander's height against the titans' box: 12.6 units, its hull carried high over its three lanes. */
const STILT = 1.8;
/**
 * The two-lane mechs' heights against their class's box: 10 m (MECH_HEIGHT; Ed, 2026-12-12, question 607), whatever the
 * class: 2.5 times the industry box (67 to 97), 2.2 times the war box (101 to 139), 1.43 times the titans'.
 */
const SIEGE_INDUSTRY = 10 / 4;
const SIEGE_WAR = 10 / 4.5;
const SIEGE = 10 / 7;
const SIEGE_BUILDS = SCOUT_BUILDS;
/** The two-lane mechs that come on tracks: each legged variant's tracked one (`?mechbase`). */
const TO_TRACKS: Record<string, string> = {
  'light-mech-striding': 'light-mech-tracks', 'war-mech-striding': 'war-mech-tracks', 'hunch-mech-titan': 'hunch-tracks-titan', 'hunch-mech-industry': 'hunch-tracks-industry', 'war-siege-2': 'war-siege-tracks',
};
/** A tracked two-lane mech's weight against its legged one's (1): 0.43 makes three in ten of them tracked. */
const TRACKED_SHARE = 0.43;

/**
 * How tall a mech is drawn, by how many lanes it spans (Ed, 2026-12-12, question 607: "the more lanes they fill, the
 * taller they are"), in metres: about 10 over two lanes, 15 over three, 20 over four, 25 over five. A giant grows from
 * this a fifth each decade of its number after 1,000 (`colossusTier`), as before.
 */
export const MECH_HEIGHT: Record<2 | 3 | 4 | 5, number> = { 2: 10, 3: 15, 4: 20, 5: 25 };

/**
 * The giant mechs (mechs.ts `fortressMech`; the fortress class, Ed 2026-12-10, question 567): one variant for each shape,
 * nine builds, one for each gait (3 × the left foot's + the right's: 0 stays, 1 stomps, 2 lifts), and a tenth, standing on tracks
 * (`giantBuild`: three in ten of the standing ones; Ed, 2026-12-10); as found, the burning and
 * turned poses from the obstacle's dice. 10 units tall at 211, a fifth taller each decade of its number after 1,000.
 */
export const GIANTS: Variant[] = ([3, 4, 5] as const).map((n) => ({
  id: `giant-mech-${n}`, name: `giant mech over ${['', '', '', 'three', 'four', 'five'][n]} lanes`, classes: ['colossus'], lanes: n, weight: 0, builds: 10, foot: true,
  buildName: (b: number) => giantBuildOf(b).name,
  colossus: { base: MECH_HEIGHT[n], grow: 0.2 }, tallness: 1.4,
  build: (k: Kit, box: Box, b: number, rng: Rng) => {
    const faction = factionOf(rng);
    const pose = range(rng, 0, 1) < 0.15 ? 2 : range(rng, 0, 1) < 0.4 ? 1 : 0;
    // (its height in metres, growing with its number: the model's units are 1.25 m)
    if (walkersNow()) return walkerFor(k, rng, n, pose, undefined, undefined, giantBuildOf(b).tracks, giantBuildOf(b).feet, box.H / 1.25);
    return fortressMech(k, rng, { H: box.H, n, gait: b, b: pose, col: COLUMN, halfLength: box.L, faction });
  },
}));

/**
 * The walkers over two to five lanes (walkers.ts; Ed, 2026-12-12, questions 607 and 608), for review until rules 22
 * puts them on the road: weight 0, worn by nothing yet. Builds: 0 as found, 1 another pose, 2 burning; 3 and 4 a foot
 * stomping (left, right), 5 and 6 lifting; on two lanes 7 walking toward you and 8 walking away. The design, its faction
 * and which way it faces from the dice; `?walker=lancer` (brawler, tracker) draws every walker as that design.
 */
const WALKER_ONLY = PREVIEW_PARAMS?.get('walker') ?? null;
/**
 * The mechs of two to five lanes are walkers (walkers.ts; Ed, 2026-12-12, questions 607 and 608; on the road with
 * rules 22): the two-lane siege and hunchback pieces (on tracks where they were), the three-lane arch and the giant
 * mechs; a replay of a run before rules 22 keeps the old models. `?walkers=0` draws the old models instead, for comparison. The design, faction and facing from the dice, a
 * walker facing the way it walks.
 */
const WALKERS_ON = PREVIEW_PARAMS?.get('walkers') !== '0';
/** Walkers in this run: rules 22 and later (tuning.mechLanes); a replay of an older run keeps the old models. */
const walkersNow = (): boolean => WALKERS_ON && tuning.mechLanes;
function walkerFor(k: Kit, rng: Rng, lanes: WalkerLanes, b: number, foot?: MechFoot, walk?: 'toward' | 'away', tracks = false, gait?: [WalkerFoot, WalkerFoot], H?: number): MachineBuilt {
  const faction = factionOf(rng);
  const facing = range(rng, 0, 1) < 0.5;
  const d: WalkerFoot = foot ? (foot.stomp ? 1 : 2) : 0;
  const feet: [WalkerFoot, WalkerFoot] = gait ?? (foot ? (foot.side < 0 ? [d, 0] : [0, d]) : [0, 0]);
  const moves = !!(feet[0] || feet[1] || walk);
  const designs: WalkerDesign[] = tracks ? ['tracker'] : moves ? ['brawler', 'lancer'] : WALKER_DESIGNS;
  const picked = pick(rng, designs);
  const design = (designs as string[]).includes(WALKER_ONLY ?? '') ? (WALKER_ONLY as WalkerDesign) : picked;
  return walkerMech(k, rng, { lanes, design, col: COLUMN, H, b: b % 3, toward: walk ? walk === 'toward' : facing, faction, feet, walk: !!walk });
}
export const WALKER_VARIANTS: Variant[] = ([2, 3, 4, 5] as const).map((n) => ({
  id: `walker-${n}`, name: `walker over ${['', '', 'two', 'three', 'four', 'five'][n]} lanes`, classes: [n === 2 ? 'titan' : 'colossus'], lanes: n, weight: 0, builds: n === 2 ? 9 : 7,
  buildName: (b: number) => WALKER_BUILDS[b].name,
  build: (k: Kit, _box: Box, b: number, rng: Rng) => {
    const faction = factionOf(rng);
    const facing = range(rng, 0, 1) < 0.5;
    const row = WALKER_BUILDS[b];
    const feet = row.feet;
    const walk = !!row.walk;
    // (a track walker stands: never a moving foot nor a walk)
    const designs: WalkerDesign[] = feet[0] || feet[1] || walk ? ['brawler', 'lancer'] : WALKER_DESIGNS;
    const picked = pick(rng, designs);
    const design = (designs as string[]).includes(WALKER_ONLY ?? '') ? (WALKER_ONLY as WalkerDesign) : picked;
    return walkerMech(k, rng, { lanes: n, design, col: COLUMN, b: row.state, toward: walk ? row.walk === 'toward' : facing, faction, feet, walk });
  },
}));

/**
 * A striding mech's moving foot from its build (`FOOT_VARIANTS`): 0 stomps on the left, 1 on the right, 2 and 3 lift;
 * 4 to 7 the same walking toward you, 8 to 11 walking away (tuning.mechWalk); 12 walking toward you with no moving foot,
 * 13 away.
 */
const footOfBuild = (b: number): MechFoot | undefined => FOOT_BUILDS[b].foot;
const walkOfBuild = (b: number): Walk | undefined => FOOT_BUILDS[b].walk;
/**
 * A felled mech (Ed, 2026-12-12: "it will change to match the new mech designs. We should have fallen versions of all
 * of them, using the models re-orientated"): a walker of its lanes (walkers.ts `fallenWalker`), its design and faction
 * from the dice, laid face down, on its back or on its side, its head toward you or away; burning in build 2.
 */
function felledOf(k: Kit, box: Box, lanes: 2 | 3, b: number, rng: Rng): MachineBuilt {
  if (!walkersNow()) {
    const { cx, hw } = spanOf(lanes, box.W);
    return felledMech(k, rng, { box, lanes, cx, hw, b, design: designOf(rng) });
  }
  const faction = factionOf(rng);
  const how = pick(rng, FALLEN);
  const head: 1 | -1 = range(rng, 0, 1) < 0.5 ? 1 : -1;
  const picked = pick(rng, WALKER_DESIGNS);
  const design = (WALKER_DESIGNS as string[]).includes(WALKER_ONLY ?? '') ? (WALKER_ONLY as WalkerDesign) : picked;
  return fallenWalker(k, rng, { lanes, design, col: COLUMN, b: b % 3, faction }, how, head, box.L);
}


/** Each heavy mech design as a one-lane titan, for the garage (garage.html?catalogue&page=mechs). */
export const MECH_VARIANTS: Variant[] = MECH_DESIGNS.map((d) => ({
  ...machine(`mech-${d}`, MECH_NAMES[d], 'titan', 1, 0, (k, box, b, rng) => heavyMech(k, rng, { H: box.H * 1.7, b: b % 3, design: d, toward: b >= 3 })),
  builds: 6, buildName: (b: number) => ['as found', 'other pose', 'as found (was on fire)', 'facing you', 'facing you, other pose', 'facing you (was on fire)'][b], tallness: 2.0,
}));

/**
 * The line mechs in every faction's livery, for the garage's preview of the mech family (Ed, 2026-12-10, question
 * 567): build = design + 6 × faction + 6 × FACTION_COUNT if it faces you. Not on the road yet.
 */
export const LINE_PREVIEW: Variant = {
  ...machine('line-preview', 'line mech', 'titan', 1, 0, (k, box, b, rng) =>
    heavyMech(k, rng, { H: box.H * 1.7, b: 0, design: MECH_DESIGNS[b % 6], toward: b >= 6 * FACTION_COUNT, faction: FACTION_IDS[Math.floor(b / 6) % FACTION_COUNT] })),
  builds: 12 * FACTION_COUNT, buildName: (b: number) => `${MECH_NAMES[MECH_DESIGNS[b % 6]].split(' ')[0]}, ${FACTIONS[FACTION_IDS[Math.floor(b / 6) % FACTION_COUNT]].name}${b >= 6 * FACTION_COUNT ? ', facing you' : ''}`, tallness: 2.0,
};

/**
 * The whole-body patterns (camo.ts; Ed, 2026-12-10: "Large pattern camo in various colours ... black/yellow hazard
 * stripes across the whole body"), for the garage's sheet (page=family&camo=0, 1 or 2): build = cell + 20 × page; each
 * page's rows are digital, fleck, splinter, woodland and hazard, its four columns four colour sets (all twelve over
 * the three pages), the designs in turn, every other one facing you.
 */
const camoCell = (b: number) => {
  const page = Math.floor(b / 20);
  const row = Math.floor((b % 20) / 4);
  const col = b % 4;
  const pattern = CAMO_PATTERNS[row];
  return { pattern, set: pattern === 'hazard' ? HAZARD_SET : (col + 4 * page) % HAZARD_SET, design: MECH_DESIGNS[(row + col + page) % 6], toward: col % 2 === 1 };
};
export const CAMO_PREVIEW: Variant = {
  ...machine('camo-preview', 'patterned mech', 'titan', 1, 0, (k, box, b, rng) => {
    const c = camoCell(b);
    return heavyMech(k, rng, { H: box.H * 1.7, b: 0, design: c.design, toward: c.toward, faction: c.pattern === 'hazard' ? 'works' : CAMO_FACTION[c.set], dress: { pattern: c.pattern, set: c.set } });
  }),
  builds: 60, buildName: (b: number) => {
    const c = camoCell(b);
    return `${c.pattern}${c.pattern === 'hazard' ? '' : `, ${CAMO_SETS[c.set].name}`} (${MECH_NAMES[c.design].split(' ')[0]})`;
  }, tallness: 2.0,
};

/**
 * Line mechs from the generator (mechs.ts `linePlan`), for the garage's sheet (page=family&line): build b is a design
 * (b mod 6) assembled on dice of the build's own, facing you on odd rows; each caption names what it borrows.
 */
const linePreviewPlan = (b: number) => based(linePlan(MECH_DESIGNS[b % 6], makeRng(7919 * b + 17), boxOf('war').H * LINE_WAR));
export const LINE_GALLERY: Variant = {
  ...machine('line-gallery', 'line mech', 'war', 1, 0, (k, box, b, rng) =>
    heavyMech(k, rng, { H: box.H * LINE_WAR, b: 0, design: MECH_DESIGNS[b % 6], toward: Math.floor(b / 6) % 2 === 1, faction: pick(rng, FACTION_IDS), plan: linePreviewPlan(b) })),
  builds: 48, buildName: (b: number) => planName(linePreviewPlan(b)), tallness: LINE_WAR * 1.15,
};

/**
 * The mechs beside the road (roadside.ts; Ed, 2026-12-10, question 571), drawing only: a line mech of a titan's height
 * from the generator, facing up the road. Build = design + 6 × faction + 36 × its parts' seed (0 to 7): the same build
 * is the same model, and so moves in step (a drill, a battery raising its launchers together).
 */
export const ROADSIDE_MECH: Variant = {
  ...machine('roadside-mech', 'mech beside the road', 'titan', 1, 0, (k, box, b, rng) => {
    const design = MECH_DESIGNS[b % 6];
    const H = box.H * 1.7;
    const plan = MECH_PARTS ? based(linePlan(design, makeRng(1009 * Math.floor(b / (6 * FACTION_COUNT)) + b % 6), H)) : undefined;
    return heavyMech(k, rng, { H, b: 0, design, faction: FACTION_IDS[Math.floor(b / 6) % FACTION_COUNT], plan });
  }),
  builds: 6 * FACTION_COUNT * 8, tallness: 2.0,
};

export const MACHINES: Variant[] = [
  // 67 to 97, alongside the huge ladder (Ed, 2026-12-09: "remove the industrial machinery, replace with smaller mechs /
  // bigger tanks"): light mechs, the heavy mechs' six designs at two thirds of a titan's height (no smaller: below 2.0
  // units a mech keeps to its lane, so its knees need room above that), one lane or striding over two; and the heavy
  // tanks and land fortresses (tanks.ts, `TANKS`). The two-lane pieces share the class with the scaffolding and the gantry.
  // The crawler crane, boom down, brought back (Ed, 2026-12-09, question 557: "bring back the crawler crane"): a fifth of
  // the one-lane pieces by weight (2 of 10), the light mechs and the heavy tanks two fifths each.
  machine('crawler-crane', 'crawler crane, boom down', 'industry', 1, 2, crawlerCrane),
  // Two of the old huge ladder's pieces brought back among the industry machines (Ed, 2026-12-12, question 609: "the
  // rest at industry machines"): the abandoned crane, boom raised, and the rocket on its erector truck.
  { id: 'ladder-crane', name: 'abandoned crane, boom raised', classes: ['industry'], lanes: 1, weight: 1, builds: 1, tallness: 2.5, build: ladderPiece('crane', 8.5, 1.1) },
  { id: 'ladder-rocket', name: 'rocket on its erector truck', classes: ['industry'], lanes: 1, weight: 1, builds: 1, tallness: 4.1, build: ladderPiece('rocket', 16, 1.0) },
  // The scouts (Ed, 2026-12-10, question 567), in the light mechs' place: one lane; over two lanes, the siege mechs.
  { ...machine('light-mech', 'scout mech', 'industry', 1, 4, (k, box, b, rng) => scoutOf(k, box.H * SCOUT_INDUSTRY, b, rng)), builds: 3, buildName: SCOUT_BUILDS, tallness: SCOUT_INDUSTRY * 1.15 },
  // The egg walker (mechConcepts.ts; Ed, 2026-12-10, his concepts), a scout: here and among the scouts of 37 to 61.
  { ...machine('ovoid-scout', 'egg walker scout', 'industry', 1, 2, (k, box, b, rng) => ovoidOf(k, box.H * SCOUT_INDUSTRY, b, rng)), buildName: CONCEPT_BUILDS, tallness: SCOUT_INDUSTRY * 1.15 },
  {
    ...machine('light-mech-striding', 'siege mech over two lanes', 'industry', 2, 1, (k, box, b, rng) => siegeOf(k, box.H * SIEGE_INDUSTRY, b, rng, 2)),
    builds: 3, buildName: SIEGE_BUILDS, tallness: SIEGE_INDUSTRY * 1.15,
  },
  { ...machine('light-mech-tracks', 'siege mech over two lanes, on tracks', 'industry', 2, TRACKED_SHARE, (k, box, b, rng) => siegeOf(k, box.H * SIEGE_INDUSTRY, b, rng, 2, undefined, undefined, true)), builds: 3, buildName: SIEGE_BUILDS, tallness: SIEGE_INDUSTRY * 1.15 },
  // War machines, 101 to 139.
  machine('hover-tank', 'hover tank', 'war', 1, 1, hoverTank),
  // The line mechs (Ed, 2026-12-10, question 567): the walker's place, so 101 to 139 has mechs.
  { ...machine('line-mech', 'line mech', 'war', 1, 1, (k, box, b, rng) => mechOf(k, box.H * LINE_WAR, b, rng, 0, 0, MECH_DESIGNS, undefined, true)), tallness: LINE_WAR * 1.15 },
  { ...machine('missile-carrier', 'missile carrier', 'war', 1, 1, missileCarrier), tallness: 1.35 },
  machine('super-tank', 'super-heavy tank', 'war', 2, 1, superTank),
  // Two-lane mechs among the war machines (tuning.mechLanes; Ed, 2026-12-12, question 607: no mech in one lane, so the
  // line mechs' place goes to the siege mechs and hunchbacks over two lanes), worn only with mechLanes.
  { ...machine('war-siege-2', 'siege mech over two lanes', 'war', 2, 1, (k, box, b, rng) => siegeOf(k, box.H * SIEGE_WAR, b, rng, 2)), builds: 3, buildName: SIEGE_BUILDS, tallness: SIEGE_WAR * 1.15, mechLanesOnly: true },
  { ...machine('war-siege-tracks', 'siege mech over two lanes, on tracks', 'war', 2, TRACKED_SHARE, (k, box, b, rng) => siegeOf(k, box.H * SIEGE_WAR, b, rng, 2, undefined, undefined, true)), builds: 3, buildName: SIEGE_BUILDS, tallness: SIEGE_WAR * 1.15, mechLanesOnly: true },
  { ...machine('hunch-mech-war', 'hunchback mech over two lanes', 'war', 2, 1, (k, box, b, rng) => hunchOf(k, box.H * SIEGE_WAR, b, rng)), buildName: CONCEPT_BUILDS, tallness: SIEGE_WAR * 1.15, mechLanesOnly: true },
  { ...machine('artillery', 'self-propelled artillery', 'war', 2, 1, artillery), tallness: 2.1 },
  // Titans, 149 to 199: one lane, two, or three.
  // In one lane (Ed, 2026-12-08: "above the ground, mechs etc don't have to be constrained to their lane"): full size,
  // its feet one ahead of the other in its lane, its torso and arms reaching out over the lanes beside it.
  // The heavy mechs (mechs.ts; Ed, 2026-12-08, question 537: "All of them!"): six designs, one picked by the obstacle's
  // id, facing away (thrusters lit) or toward you. In one lane full size, its feet one ahead of the other in its lane,
  // its shoulders and arms reaching out over the lanes beside it above a bike. Over two and three lanes, the siege mechs.
  { ...machine('war-mech', 'heavy mech', 'titan', 1, 1, (k, box, b, rng) => mechOf(k, box.H * 1.7, b, rng, 0, 0, MECH_DESIGNS, undefined, true)), tallness: 2.0 },
  { ...machine('war-mech-striding', 'siege mech over two lanes', 'titan', 2, 1, (k, box, b, rng) => siegeOf(k, box.H * SIEGE, b, rng, 2)), builds: 3, buildName: SIEGE_BUILDS, tallness: SIEGE * 1.15 },
  // On tracks (Ed, 2026-12-10: "Why one-lane? These look much better with 2 and 3 lane ones"): about three in ten of
  // the standing ones (TRACKED_SHARE of the legged ones' weight), a track unit under each lane.
  { ...machine('war-mech-tracks', 'siege mech over two lanes, on tracks', 'titan', 2, TRACKED_SHARE, (k, box, b, rng) => siegeOf(k, box.H * SIEGE, b, rng, 2, undefined, undefined, true)), builds: 3, buildName: SIEGE_BUILDS, tallness: SIEGE * 1.15 },
  // Striding mechs whose foot stomps down or lifts as you approach (tuning.mechStomp, mechLift; Ed, 2026-12-10,
  // question 564): worn only by such a piece, the build saying which foot and how.
  {
    ...machine('war-mech-foot', 'siege mech, a foot moving or walking', 'titan', 2, 0, (k, box, b, rng) => siegeOf(k, box.H * SIEGE, 0, rng, 2, footOfBuild(b), walkOfBuild(b))),
    builds: 14, buildName: (b: number) => FOOT_BUILDS[b].name, tallness: SIEGE * 1.15, foot: true,
  },
  {
    ...machine('light-mech-foot', 'siege mech, a foot moving or walking', 'industry', 2, 0, (k, box, b, rng) => siegeOf(k, box.H * SIEGE_INDUSTRY, 0, rng, 2, footOfBuild(b), walkOfBuild(b))),
    builds: 14, buildName: (b: number) => FOOT_BUILDS[b].name, tallness: SIEGE_INDUSTRY * 1.15, foot: true,
  },
  // Ed's concepts (mechConcepts.ts; Ed, 2026-12-10): the armoured brick and the crouched gunner among the line mechs
  // in one lane; the hunchback over two lanes, and wearing a third of the stomping and walking two-lane pieces
  // (`footVariant`); the stilt lander over three.
  ...(['war', 'titan'] as const).flatMap((cls) => {
    const tall = cls === 'war' ? LINE_WAR : 1.7;
    return [
      { ...machine(`bastion-mech-${cls}`, 'armoured brick mech', cls, 1, 1, (k, box, b, rng) => { const d = conceptDice(rng); return bastionMech(k, box.H * tall, b % 3, rng, d.toward, d.faction); }), buildName: CONCEPT_BUILDS, tallness: tall * 1.15 },
      { ...machine(`hunker-mech-${cls}`, 'crouched gunner mech', cls, 1, 1, (k, box, b, rng) => { const d = conceptDice(rng); return hunkerMech(k, box.H * tall, b % 3, rng, d.toward, d.faction); }), buildName: CONCEPT_BUILDS, tallness: tall * 1.15 },
    ];
  }),
  { ...machine('hunch-mech-titan', 'hunchback mech over two lanes', 'titan', 2, 1, (k, box, b, rng) => hunchOf(k, box.H * SIEGE, b, rng)), buildName: CONCEPT_BUILDS, tallness: SIEGE * 1.15 },
  { ...machine('hunch-mech-industry', 'hunchback mech over two lanes', 'industry', 2, 1, (k, box, b, rng) => hunchOf(k, box.H * SIEGE_INDUSTRY, b, rng)), buildName: CONCEPT_BUILDS, tallness: SIEGE_INDUSTRY * 1.15 },
  { ...machine('hunch-tracks-titan', 'hunchback mech over two lanes, on tracks', 'titan', 2, TRACKED_SHARE, (k, box, b, rng) => hunchOf(k, box.H * SIEGE, b, rng, undefined, undefined, true)), buildName: CONCEPT_BUILDS, tallness: SIEGE * 1.15 },
  { ...machine('hunch-tracks-industry', 'hunchback mech over two lanes, on tracks', 'industry', 2, TRACKED_SHARE, (k, box, b, rng) => hunchOf(k, box.H * SIEGE_INDUSTRY, b, rng, undefined, undefined, true)), buildName: CONCEPT_BUILDS, tallness: SIEGE_INDUSTRY * 1.15 },
  {
    ...machine('hunch-foot-titan', 'hunchback mech, a foot moving or walking', 'titan', 2, 0, (k, box, b, rng) => hunchOf(k, box.H * SIEGE, 0, rng, footOfBuild(b), walkOfBuild(b))),
    builds: 14, buildName: (b: number) => FOOT_BUILDS[b].name, tallness: SIEGE * 1.15, foot: true,
  },
  {
    ...machine('hunch-foot-industry', 'hunchback mech, a foot moving or walking', 'industry', 2, 0, (k, box, b, rng) => hunchOf(k, box.H * SIEGE_INDUSTRY, 0, rng, footOfBuild(b), walkOfBuild(b))),
    builds: 14, buildName: (b: number) => FOOT_BUILDS[b].name, tallness: SIEGE_INDUSTRY * 1.15, foot: true,
  },
  {
    ...machine('stilt-lander', 'stilt lander over three lanes', 'titan', 3, 1, (k, box, b, rng) => { const d = conceptDice(rng); return stiltMech(k, rng, { H: box.H * STILT, b: b % 3, cx: COLUMN, wide: COLUMN, toward: d.toward, faction: d.faction }); }),
    buildName: CONCEPT_BUILDS, tallness: STILT * 1.15,
  },
  machine('felled-titan-2', 'felled mech', 'titan', 2, 1, (k, box, b, rng) => felledOf(k, box, 2, b, rng)),
  machine('landship', 'landship', 'titan', 3, 1, landship),
  // A three-lane mech (tuning.mechLanes, mechArches; Ed, 2026-12-12, question 608: "3 lane mechs can fill the outer
  // lanes"): an arch, a foot in each outer lane, the middle open; the three-lane giant for now, 15 m tall. Worn only where
  // the rules make one (an obstacle's `mech`); build 1 on tracks.
  {
    ...machine('mech-arch-3', 'mech over three lanes (arch)', 'titan', 3, 0, (k, box, b, rng) => walkersNow() ? walkerFor(k, rng, 3, range(rng, 0, 1) < 0.15 ? 2 : range(rng, 0, 1) < 0.4 ? 1 : 0, undefined, undefined, b === 1) : fortressMech(k, rng, { H: MECH_HEIGHT[3], n: 3, gait: b === 1 ? 9 : 0, b: range(rng, 0, 1) < 0.15 ? 2 : range(rng, 0, 1) < 0.4 ? 1 : 0, col: COLUMN, halfLength: box.L, faction: factionOf(rng) })),
    builds: 2, buildName: (b: number) => (b === 1 ? 'on tracks' : 'on legs'), arch: true, tallness: (MECH_HEIGHT[3] / 7) * 1.15, mechLanesOnly: true,
  },
  // The giant mechs, the fortress class (Ed, 2026-12-10, question 567 and his rulings): walking platforms across three,
  // four and five lanes, worn only where the rules make one (an obstacle's `giant`), the build its gait.
  ...GIANTS,
  { ...machine('siege-mech-3', 'siege mech over three lanes', 'titan', 3, 1, (k, box, b, rng) => siegeOf(k, box.H * SIEGE, b, rng, 3)), builds: 3, buildName: SIEGE_BUILDS, tallness: SIEGE * 1.15 },
  { ...machine('crawler-transporter', 'crawler transporter', 'titan', 3, 1, crawlerTransporter), tallness: 1.2 },
  machine('mobile-factory', 'mobile factory', 'titan', 3, 1, mobileFactory),
  machine('felled-titan-3', 'felled mech across three lanes', 'titan', 3, 1, (k, box, b, rng) => felledOf(k, box, 3, b, rng)),
  // Titan arches (tuning.titanArches): three lanes, the middle a lit passage, open in the rules.
  { ...machine('straddle-crane', 'straddle crane (arch)', 'titan', 3, 1, straddleCrane), arch: true, tallness: 1.35 },
  // The huge band's own colossi (tuning.hugeVehicles; Ed, 2026-12-08, question 491), taller decade by decade.
  { ...machine('launch-crawler', 'launch crawler', 'colossus', 1, 2.5, launchCrawler), colossus: { base: 9, grow: 0.22 } },
  { ...machine('radar-crawler', 'radar crawler', 'colossus', 1, 2.5, radarCrawler), colossus: { base: 9, grow: 0.22 } },
];

/**
 * The big machines also drawn as colossi in the huge band (Ed, 2026-12-08, question 491: trucks, tanks, war machines
 * and titans share it with the spires), larger there: on the titans' box, 1.6 times their own height and growing.
 */
// (Not the artillery, the missile carrier nor the felled titan: their size is set by their barrel, canister or body
// lying down, so they would not grow with the number. The heavy tanks and land fortresses are colossi too: `TANKS`.)
const COLOSSAL = ['light-mech', 'hover-tank', 'line-mech', 'war-mech', 'light-mech-striding', 'super-tank', 'war-mech-striding'];
for (const v of MACHINES) if (COLOSSAL.includes(v.id)) v.classes.push('colossus');

/** A variant's box as a colossus at a tier (see `Variant.colossus`): the titans' length and width, its own height, growing. */
export function colossusBox(v: Variant, tier: number): Box {
  const own = v.classes[0] === 'colossus' ? 7 : CLASS_SHAPE[v.classes[0] as Exclude<SizeClass, 'huge'>].height * 1.6;
  const { base, grow } = v.colossus ?? { base: own, grow: 0.08 };
  return { ...boxOf('colossus'), H: base * (1 + grow * tier) };
}

// --- Tanks (tanks.ts; Ed, 2026-12-08: "more kinds of tank ... 1, 2, and 3 lane") --------------------

/** How far a one-lane tank's turret may swing (its gun stays near its lane): the drone's short gun may turn right round. */
const REACH: Record<TankStyle, number> = { drone: Math.PI, scout: 0.75, battle: 0.75, heavy: 1.4, fortress: Math.PI };

/** A tank's spec for a box: its style and state, its paint and its aim from the build's dice. */
function tankSpec(k: Kit, rng: Rng, style: TankStyle, state: TankState, len: number, width: number, height: number, reach = Math.PI, over: Partial<TankSpec> = {}): TankSpec {
  const paint = pick(rng, TANK_PAINTS);
  const spec: TankSpec = { style, state, len, width, height, paint, ...aim(k, reach), ...over };
  // Its faction (Ed, 2026-12-12: "tanks can have the same faction paints as the mechs do"), from the build's dice after
  // its paint and aim, so those fall as before; worn only while it is sound or burning (tanks.ts `tankLook`).
  const faction = factionOf(rng);
  const dye = Math.floor(range(rng, 0, 1e9));
  if (!('faction' in over)) spec.faction = faction;
  spec.dye = dye;
  const look = tankLook(spec);
  // (its debris, and the paint under its pattern: one of its faction's paints)
  if (look) spec.paint = look.paints[dye % look.paints.length];
  return spec;
}

/**
 * A one-lane tank: in its lane, facing away (`toward` false) or toward you, turned by the variant's angle class as a
 * turned car is (`turned`: full size across, so it may reach into the next lane in the drawing only; inside its box
 * along the road). The guns are shorter than on the bigger pieces, so they stay near the box.
 */
function laneTank(k: Kit, rng: Rng, box: Box, style: TankStyle, state: TankState, toward: boolean, skew: number, over: Partial<TankSpec> = {}): number {
  // In the long boxes (the large class, the war machines) a tank filling the length would be a stretched box: it
  // takes about two thirds of it, and stands lower than the lorries (a tank is low), its gun reaching on.
  const long = box.L / box.W > 3;
  const len = box.L * 2 * (style === 'drone' ? 0.86 : long ? 0.62 : 0.76);
  const height = box.H * (over.height ?? (long ? 0.72 : 1));
  const s = tankSpec(k, rng, style, state, len, box.W * 2 * 0.92, height, REACH[style], { gunScale: long ? 0.95 : 0.8, ...over, height });
  let top = 0;
  const f = turned(k, s.len, s.width, (toward ? Math.PI : 0) + skew, box, () => {
    top = tankBody(k, s);
  });
  return top * f;
}

const TANK_NAMES = (names: string[]) => (b: number): string => names[b] ?? '';

export const TANKS: Variant[] = [
  // One lane, among the cars (17, 19): a low autonomous drone tank.
  {
    id: 'drone-tank', name: 'autonomous drone tank', classes: ['car'], lanes: 1, angles: 3, weight: 1.5, builds: 4, tank: true,
    buildName: TANK_NAMES(['away', 'toward', 'burnt out, away', 'abandoned, toward']),
    build(k, box, b, rng, skew) {
      const top = laneTank(k, rng, box, 'drone', (['sound', 'sound', 'burnt', 'abandoned'] as TankState[])[b], b % 2 === 1, skew, { height: 0.9 });
      return { top, debris: OLIVE, light: new THREE.Color(1, 0.3, 0.25), lightPower: 20 };
    },
  },
  // One lane, among the vans (23 to 31): a light scout tank.
  {
    id: 'scout-tank', name: 'light scout tank', classes: ['van'], lanes: 1, angles: 2, tallness: 1.65, weight: 1.5, builds: 4, tank: true,
    buildName: TANK_NAMES(['away', 'toward', 'abandoned, away', 'burning, toward']),
    build(k, box, b, rng, skew) {
      const top = laneTank(k, rng, box, 'scout', (['sound', 'sound', 'abandoned', 'burning'] as TankState[])[b], b % 2 === 1, skew);
      return { top, debris: OLIVE, light: b === 3 ? new THREE.Color(1, 0.42, 0.06) : NEUTRAL.clone(), lightPower: 22 };
    },
  },
  // One lane, among the large (37 to 61): a main battle tank, and a wreck of one.
  {
    id: 'battle-tank', name: 'main battle tank', classes: ['truck', 'heavy'], lanes: 1, angles: 2, weight: 1, builds: 4, tank: true,
    buildName: TANK_NAMES(['away', 'toward', 'abandoned, away', 'burning, toward']),
    build(k, box, b, rng, skew) {
      const top = laneTank(k, rng, box, 'battle', (['sound', 'sound', 'abandoned', 'burning'] as TankState[])[b], b % 2 === 1, skew);
      return { top, debris: OLIVE, light: b === 3 ? new THREE.Color(1, 0.42, 0.06) : NEUTRAL.clone(), lightPower: 26 };
    },
  },
  {
    id: 'tank-wreck', name: 'wrecked tank', classes: ['truck', 'heavy'], lanes: 1, angles: 2, weight: 0.5, builds: 2, tank: true,
    buildName: TANK_NAMES(['turret blown off, away', 'burnt out, toward']),
    build(k, box, b, rng, skew) {
      const top = laneTank(k, rng, box, 'battle', b ? 'burnt' : 'blown', b === 1, skew);
      return { top, debris: CHAR, light: new THREE.Color(1, 0.42, 0.06), lightPower: 30 };
    },
  },
  // One lane, among the war machines (101 to 139): a heavy siege tank.
  {
    id: 'siege-tank', name: 'heavy siege tank', classes: ['war'], lanes: 1, angles: 2, weight: 1, builds: 3, tank: true,
    buildName: TANK_NAMES(['away', 'toward', 'burning, away']),
    build(k, box, b, rng, skew) {
      const top = laneTank(k, rng, box, 'heavy', b === 2 ? 'burning' : 'sound', b === 1, skew, { height: 0.55 });
      return { top, debris: MACHINE.warGrey, lightPower: 32 };
    },
  },
  // One lane, 67 to 97 in place of the industrial machines (Ed, 2026-12-09: "bigger tanks"), and drawn larger as colossi:
  // a heavy tank longer and taller than the war machines' siege tank, and a land fortress, the three-lane fortress tank
  // brought down to one lane (its guns kept near its lane). A colossus's height grows slowly with its number (a tank is
  // low; it would be a block at the ceiling).
  {
    id: 'heavy-tank', name: 'heavy tank', classes: ['industry', 'colossus'], lanes: 1, angles: 2, weight: 2, builds: 4, tank: true,
    colossus: { base: 5, grow: 0.05 },
    buildName: TANK_NAMES(['away', 'toward', 'burning, away', 'abandoned, toward']),
    build(k, box, b, rng, skew) {
      const top = laneTank(k, rng, box, 'heavy', (['sound', 'sound', 'burning', 'abandoned'] as TankState[])[b], b % 2 === 1, skew, { len: box.L * 2 * 0.78, height: 0.8, gunScale: 1 });
      return { top, debris: MACHINE.warGrey, light: b === 2 ? new THREE.Color(1, 0.42, 0.06) : NEUTRAL.clone(), lightPower: 34 };
    },
  },
  {
    id: 'land-fortress', name: 'land fortress', classes: ['industry', 'colossus'], lanes: 1, angles: 2, weight: 2, builds: 3, tank: true,
    colossus: { base: 5, grow: 0.05 },
    buildName: TANK_NAMES(['away', 'toward', 'burning, away']),
    build(k, box, b, rng, skew) {
      const top = laneTank(k, rng, box, 'fortress', b === 2 ? 'burning' : 'sound', b === 1, skew, { len: box.L * 2 * 0.86, height: 0.85, gunScale: 0.9, ...aim(k, 0.3) });
      return { top, debris: MACHINE.warGrey, light: b === 2 ? new THREE.Color(1, 0.42, 0.06) : NEUTRAL.clone(), lightPower: 38 };
    },
  },
  // Two lanes, among the large: a battle tank across both, broadside or half-turned.
  {
    id: 'tank-across', name: 'battle tank across two lanes', classes: ['truck', 'heavy'], lanes: 2, weight: 1, builds: 4, tank: true,
    buildName: TANK_NAMES(['across, nose left', 'across, nose right', 'half-turned', 'across, turret blown off']),
    build(k, box, b, rng) {
      const across = b !== 2;
      const len = across ? COLUMN + box.W * 2 * 1.45 : box.L * 2 * 0.85;
      const s = tankSpec(k, rng, 'battle', b === 3 ? 'blown' : 'sound', len, across ? Math.min(box.L * 2 * 0.85, len * 0.5) : COLUMN * 1.05, box.H * 0.95);
      const heading = b === 0 ? Math.PI / 2 : b === 1 ? -Math.PI / 2 : b === 3 ? Math.PI / 2 + 0.15 : 0.6 * (k.roll(0.5) ? 1 : -1);
      let top = 0;
      // Half-turned, it sits a little nearer you, so both lanes are closed within the hit-box's nearer half.
      k.frame([COLUMN / 2, 0, across ? 0 : 0.8], [0, heading, 0], 1, () => {
        top = tankBody(k, s);
      });
      return { top, debris: s.paint, light: b === 3 ? new THREE.Color(1, 0.42, 0.06) : NEUTRAL.clone(), lightPower: 30 };
    },
  },
  // Two lanes, among the vans: two scout tanks, one each way, tank traps and wire between.
  {
    id: 'scout-pair', name: 'two scout tanks', classes: ['van'], lanes: 2, tallness: 1.65, weight: 1, builds: 2, tank: true,
    buildName: TANK_NAMES(['one away, one toward', 'one toward, one burning']),
    build(k, box, b, rng) {
      const len = box.L * 2 * 0.78;
      const w = box.W * 2 * 0.95;
      const a = tankSpec(k, rng, 'scout', 'sound', len, w, box.H, Math.PI);
      const c = tankSpec(k, rng, 'scout', b ? 'burning' : 'abandoned', len, w, box.H, Math.PI);
      k.frame([0, 0, -0.2], [0, b ? Math.PI - 0.25 : 0.22, 0], 1, () => tankBody(k, a));
      k.frame([COLUMN, 0, 0.3], [0, b ? 0.3 : Math.PI + 0.28, 0], 1, () => tankBody(k, c));
      // Tank traps (three crossed girders) and coils of wire in the gap (nothing to slip between).
      for (const z of [-box.L * 0.5, box.L * 0.15]) hedgehog(k, [COLUMN / 2, 0, z], 0.9, range(k.seeds, 0, 2.1));
      k.cable([0.2, 0.5, box.L * 0.75], [COLUMN - 0.2, 0.5, box.L * 0.7], 0.15, 0.03, C.steel);
      return { top: box.H * 1.05, debris: OLIVE, light: b ? new THREE.Color(1, 0.42, 0.06) : NEUTRAL.clone(), lightPower: 30 };
    },
  },
  // Two lanes, among the war machines: a twin-gun heavy tank.
  {
    id: 'twin-heavy', name: 'twin-gun heavy tank', classes: ['war'], lanes: 2, weight: 1, builds: 3, tank: true,
    buildName: TANK_NAMES(['away', 'toward', 'across, burning']),
    build(k, box, b, rng) {
      const { cx, hw } = spanOf(2, box.W);
      const across = b === 2;
      const len = across ? hw * 2 + 0.6 : box.L * 2 * 0.86;
      const s = tankSpec(k, rng, 'heavy', across ? 'burning' : 'sound', len, across ? Math.min(box.L * 1.4, 4.6) : hw * 2 * 0.96, box.H * 0.8);
      let top = 0;
      k.frame([cx, 0, 0], [0, b === 0 ? 0 : b === 1 ? Math.PI : Math.PI / 2, 0], 1, () => {
        top = tankBody(k, s);
      });
      return { top, debris: s.paint, lightPower: 36 };
    },
  },
  // Two lanes, 67 to 97 (and as a colossus): a fortress tank across both, bigger than the twin-gun heavy.
  {
    id: 'fortress-two', name: 'fortress tank across two lanes', classes: ['industry', 'colossus'], lanes: 2, weight: 1, builds: 3, tank: true,
    colossus: { base: 5, grow: 0.05 },
    buildName: TANK_NAMES(['away', 'toward', 'across, burning']),
    build(k, box, b, rng) {
      const { cx, hw } = spanOf(2, box.W);
      const across = b === 2;
      const len = across ? hw * 2 + 0.8 : box.L * 2 * 0.9;
      const s = tankSpec(k, rng, 'fortress', across ? 'burning' : 'sound', len, across ? Math.min(box.L * 1.4, 5.2) : hw * 2 * 0.97, box.H * 0.9);
      let top = 0;
      k.frame([cx, 0, 0], [0, b === 0 ? 0 : b === 1 ? Math.PI : Math.PI / 2, 0], 1, () => {
        top = tankBody(k, s);
      });
      return { top, debris: s.paint, light: across ? new THREE.Color(1, 0.42, 0.06) : NEUTRAL.clone(), lightPower: 40 };
    },
  },
  // Three lanes, among the titans (149 to 199): a fortress tank, and a graveyard of wrecks.
  {
    id: 'fortress-tank', name: 'fortress tank', classes: ['titan'], lanes: 3, weight: 1, builds: 4, tank: true,
    buildName: TANK_NAMES(['away', 'toward', 'across', 'half-turned, burning']),
    build(k, box, b, rng) {
      const { cx, hw } = spanOf(3, box.W);
      const len = b === 2 ? hw * 2 + 1.0 : b === 3 ? box.L * 2 * 0.75 : box.L * 2 * 0.9;
      const s = tankSpec(k, rng, 'fortress', b === 3 ? 'burning' : 'sound', len, b === 2 ? Math.min(box.L * 1.4, 6) : b === 3 ? hw * 2 * 0.86 : hw * 2 * 0.98, box.H * 0.72);
      let top = 0;
      k.frame([cx, 0, 0], [0, [0, Math.PI, Math.PI / 2, 0.25 * (k.roll(0.5) ? 1 : -1)][b], 0], 1, () => {
        top = tankBody(k, s);
      });
      return { top, debris: s.paint, light: b === 3 ? new THREE.Color(1, 0.42, 0.06) : NEUTRAL.clone(), lightPower: 44 };
    },
  },
  {
    id: 'tank-graveyard', name: 'tank graveyard', classes: ['titan'], lanes: 3, weight: 0.5, builds: 2, tank: true,
    buildName: TANK_NAMES(['three wrecks', 'three wrecks, burning']),
    build(k, box, b, rng) {
      const len = box.L * 0.8;
      const w = 2.2;
      const h = box.H * 0.36;
      // Two wrecks in the outer lanes, further off; one across the middle nearer you, turret blown off.
      k.frame([0, 0, -2.6], [0, 0.2, 0], 1, () => tankBody(k, tankSpec(k, rng, 'battle', 'burnt', len, w, h)));
      k.frame([2 * COLUMN, 0, -2.4], [0, Math.PI - 0.25, 0], 1, () => tankBody(k, tankSpec(k, rng, 'battle', b ? 'burning' : 'abandoned', len, w, h, Math.PI, { faction: undefined })));
      k.frame([COLUMN, 0, 2.3], [0, Math.PI / 2 + 0.12, 0], 1, () => tankBody(k, tankSpec(k, rng, 'battle', 'blown', COLUMN * 1.7, 2.4, h)));
      for (const [x, z] of [[COLUMN * 0.5, 4.5], [COLUMN * 1.5, 4.8], [-0.4, 3.0], [2 * COLUMN + 0.4, 3.2]]) hedgehog(k, [x, 0, z], 1.0, range(k.seeds, 0, 2.1));
      return { top: h * 1.1, debris: CHAR, light: new THREE.Color(1, 0.42, 0.06), lightPower: 44 };
    },
  },
];

// --- The catalogue -------------------------------------------------------------------


// --- Long vehicles on a diagonal across lanes -----------------------------------------

/** How a long vehicle lies across its lanes: on its wheels, on its side or on its roof. */
export type Lying = 'upright' | 'side' | 'roof';
const LYING_NAMES: Record<Lying, string> = { upright: 'on its wheels', side: 'on its side', roof: 'on its roof' };

/** A vehicle as `draw` builds it, measured once: how far it reaches and its triangles (its paint and metal). */
interface Probe {
  box: THREE.Box3;
  tris: Float32Array[];
}
const probes = new WeakMap<(k: Kit) => void, Probe>();
function probeOf(draw: (k: Kit) => void): Probe {
  const got = probes.get(draw);
  if (got) return got;
  const probe = new Kit(1);
  draw(probe);
  // (measured from its parts as they were made: not merged, nor its edge strips laid)
  const out = probe.measure();
  probes.set(draw, out);
  return out;
}

/** How far a vehicle as `draw` builds it reaches (its paint and metal: lights and flames aside), model units. */
function boundsOf(draw: (k: Kit) => void): THREE.Box3 {
  return probeOf(draw).box.clone();
}

/**
 * Which face of a vehicle on its side is toward the bikes (Ed, 2026-12-10, question 600: "1", the build's dice choose
 * either way): its roof or its underside.
 */
export type Show = 'roof' | 'underside';
const SHOW_NOTES: Record<Show, string> = { roof: 'its roof toward you', underside: 'its underside toward you' };

/** How layVehicle tips it (its turn about the road's line, +1 or -1) so `show` faces the bikes once turned by `yaw`. */
function leanFor(yaw: number, show: Show): 1 | -1 {
  // Tipped by `lean`, its roof points along -lean on its own x; turned by yaw that is toward +z when lean·sin(yaw) > 0.
  const toward: 1 | -1 = Math.sin(yaw) >= 0 ? 1 : -1;
  return show === 'roof' ? toward : (-toward as 1 | -1);
}

/** Ride height and the open-lane height in model units, as the tests measure (test/acrossLanes.test.ts). */
const SIDE_RIDE = 0.95;
const SIDE_OPEN = 2.5 / 1.25;
/** How finely a vehicle's outline on its side is sampled along each slice (model units). */
const SIDE_STEP = 0.04;

/**
 * Where a vehicle on its side stands so that every lane it blocks is met at ride height in that lane's own box, and
 * nothing of it below 2.5 m reaches outside its lanes, whichever face is toward the bikes (question 600). Its real
 * surfaces are sampled tipped as layVehicle tips it (its outline uneven: a cab lower than its body, a loader or a
 * ladder standing out), then a turn near `yaw` and a shift across near `x` are searched for, and the distance along
 * the road chosen as for any diagonal: its front over every lane as near its box's end as it can be. `starts`: where
 * each lane's box starts along the road (model frame, + toward the bikes), `len` the boxes' length. Null if none fits.
 */
function fitSide(draw: (k: Kit) => void, show: Show, yaw: number, x: number, lanes: number, starts: number[], len: number, body?: number): { x: number; z: number; yaw: number } | null {
  const { box: b, tris: arrays } = probeOf(draw);
  const height = b.max.y - Math.min(0, b.min.y);
  const tall = Math.min(height, body ?? height);
  const width = b.max.x - b.min.x;
  const cx = (b.min.x + b.max.x) / 2;
  const cz = (b.min.z + b.max.z) / 2;
  // Its surfaces tipped as layVehicle tips it (across x', up y', along z'): sliced at the heights a rider's sight is
  // measured at (0.1 to 0.9), each slice sampled along its length (what a rider meets), and its corners below 2.5 m
  // (what must stay in its lanes).
  const tipped = (lean: 1 | -1, t: Float32Array, o: number): [number, number, number] => [lean * (tall / 2 - t[o + 1]), lean * (t[o] - cx) + width / 2, t[o + 2] - cz];
  const sample = (lean: 1 | -1): { ride: [number, number][]; low: [number, number][] } => {
    const ride: [number, number][] = [];
    const low: [number, number][] = [];
    for (const t of arrays) for (let o = 0; o + 8 < t.length; o += 9) {
      const v = [tipped(lean, t, o), tipped(lean, t, o + 3), tipped(lean, t, o + 6)];
      for (const p of v) if (p[1] < SIDE_OPEN) low.push([p[0], p[2]]);
      const lo = Math.min(v[0][1], v[1][1], v[2][1]);
      const hi = Math.max(v[0][1], v[1][1], v[2][1]);
      for (let h = 0.1; h <= SIDE_RIDE; h += 0.1) {
        if (h < lo || h > hi) continue;
        // Where the slice at h crosses the triangle's edges: a segment, sampled along its length.
        const ends: [number, number][] = [];
        for (let e = 0; e < 3; e++) {
          const a = v[e];
          const b = v[(e + 1) % 3];
          if ((a[1] - h) * (b[1] - h) > 0 || a[1] === b[1]) continue;
          const f = (h - a[1]) / (b[1] - a[1]);
          ends.push([a[0] + (b[0] - a[0]) * f, a[2] + (b[2] - a[2]) * f]);
        }
        if (ends.length < 2) continue;
        const [p0, p1] = ends;
        const n = Math.max(1, Math.ceil(Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) / SIDE_STEP));
        for (let q = 0; q <= n; q++) ride.push([p0[0] + ((p1[0] - p0[0]) * q) / n, p0[1] + ((p1[1] - p0[1]) * q) / n]);
      }
    }
    return { ride, low };
  };
  const edge = COLUMN / 2;
  const cols = 21;
  const sampled = new Map<number, ReturnType<typeof sample>>();
  const tries: [number, number][] = [];
  for (let i = 0; i <= 30; i++) for (const dx of [0, -0.1, 0.1, -0.2, 0.2]) for (const s of i ? [1, -1] : [1]) tries.push([s * i * 0.01, dx]);
  tries.sort((p, q) => Math.abs(p[0]) + Math.abs(p[1]) * 0.2 - (Math.abs(q[0]) + Math.abs(q[1]) * 0.2));
  for (const [dyaw, dx] of tries) {
    const yw = yaw + dyaw;
    const lean = leanFor(yw, show);
    if (!sampled.has(lean)) sampled.set(lean, sample(lean));
    const { ride: rideCells, low: lowCells } = sampled.get(lean)!;
    const cs = Math.cos(yw);
    const sn = Math.sin(yw);
    const X = x + dx;
    // Nothing below 2.5 m outside its lanes.
    let out = false;
    for (const [px, pz] of lowCells) {
      const wx = X + px * cs + pz * sn;
      if (wx < -edge || wx > (lanes - 1) * COLUMN + edge) {
        out = true;
        break;
      }
    }
    if (out) continue;
    // Its front at ride height over each column of each lane (relative to its centre along the road).
    const front: number[] = new Array(lanes * cols).fill(-Infinity);
    for (const [px, pz] of rideCells) {
      const wx = X + px * cs + pz * sn;
      const wz = -px * sn + pz * cs;
      for (let lane = 0; lane < lanes; lane++) {
        const f = (wx - lane * COLUMN + 0.5) / 0.05;
        const c = Math.round(f);
        if (c < 0 || c >= cols || Math.abs(f - c) > 0.8) continue;
        const i = lane * cols + c;
        if (wz > front[i]) front[i] = wz;
      }
    }
    if (front.some((f) => f === -Infinity)) continue;
    let lo = -Infinity;
    let hi = Infinity;
    let end = Infinity;
    front.forEach((f, i) => {
      const s0 = starts[Math.floor(i / cols)];
      lo = Math.max(lo, s0 + 0.05 - f);
      hi = Math.min(hi, s0 + len + 0.25 - f);
      end = Math.min(end, s0 + len - f);
    });
    if (lo > hi) continue;
    return { x: X, z: Math.max(lo, Math.min(hi, end)), yaw: yw };
  }
  return null;
}

/**
 * Lay a vehicle in a frame centred on its middle, turned by `yaw` about the upright: upright, on its side (tipped
 * over about its body's middle, `body` tall where something on its roof reaches higher) or on its roof. `draw` builds
 * it on its wheels along the road, into the kit it is given; how far it really reaches is measured first, so it lies
 * centred. Upright, daylight shows under it between its wheels, as it does under any vehicle (Ed, 2026-12-10: "why?
 * daylight under them is what they look like"; too low for a bike: test/solidLanes.test.ts). Returns how tall it stands.
 */
function layVehicle(
  k: Kit,
  at: [number, number, number],
  yaw: number,
  lying: Lying,
  draw: (k: Kit) => void,
  body?: number,
  place?: (len: number, across: number) => { dz: number; yaw: number },
  show?: Show,
): number {
  const b = boundsOf(draw);
  const len = b.max.z - b.min.z;
  const width = b.max.x - b.min.x;
  const height = b.max.y - Math.min(0, b.min.y);
  const cx = (b.min.x + b.max.x) / 2;
  const tall = Math.min(height, body ?? height);
  const cz = (b.min.z + b.max.z) / 2;
  // `place`: how far along the road to move it and how to turn it, from its own footprint (layDiagonal).
  if (place) {
    const p = place(len, lying === 'side' ? tall : width);
    at = [at[0], at[1], at[2] + p.dz];
    yaw = p.yaw;
  }
  // On its side: which way it is tipped, so its roof (or its underside) faces the bikes (+z) as `show` asks.
  const lean = show ? leanFor(yaw, show) : yaw >= 0 ? 1 : -1;
  const centred = () =>
    k.frame([-cx, 0, -cz], [0, 0, 0], 1, () => draw(k));
  k.frame(at, [0, yaw, 0], 1, () => {
    if (lying === 'upright') centred();
    // (On its side, its body centred: what stands on its roof, a pantograph or a beacon bar, reaches out beyond.)
    else if (lying === 'side') k.frame([lean * tall / 2, width / 2, 0], [0, 0, lean * Math.PI / 2], 1, centred);
    else k.frame([0, height, 0], [0, 0, Math.PI], 1, centred);
  });
  return lying === 'side' ? width : height;
}

/**
 * Lay a long vehicle on the diagonal across `lanes` lanes at its full size (Ed, 2026-12-10, question 566: "why would you
 * shrink a vehicle? if they want to fit on two lanes, they can sit on a diagonal"), where the rules put it: diagonalOf
 * (src/sim/diagonal.ts) on its class's box, as diagonalStagger in the rules, its right end the nearer for `slant` 1. The
 * model is built from the leftmost lane's box centre (that lane draws it, at its own distance along the road); each
 * other lane's box stands where the rules stand that lane's obstacle. Faces either way. Returns how tall it stands.
 */
export function layDiagonal(k: Kit, box: Box, lanes: number, slant: 1 | -1, lying: Lying, draw: (k: Kit) => void, facing = 1, show?: Show): number {
  const g = diagonalOf(box.L * 2, box.W * 2, lanes, COLUMN, box.L, slant);
  if (!g) throw new Error(`no diagonal across ${lanes} lanes for a box ${box.L * 2} long`);
  // On its side with a face chosen (question 600): stood by its real outline, tipped the way the dice say.
  if (lying === 'side' && show) {
    const b = boundsOf(draw);
    const own = diagonalOf(b.max.z - b.min.z, b.max.y - Math.min(0, b.min.y), lanes, COLUMN, box.L, slant) ?? g;
    const fit = fitSide(draw, show, own.turn + (facing < 0 ? Math.PI : 0), g.x, lanes, g.boxes.map((z) => z - g.boxes[0]), box.L);
    if (fit) return layVehicle(k, [fit.x, 0, fit.z], fit.yaw, lying, draw, undefined, undefined, show);
  }
  // Its own size differs a little from its class's box (a refuse truck's loader, a robo-bus's width, a tram's
  // pantograph lying on the road beside it): turned by its own size, at its full size, so its own footprint reaches
  // its lanes' outer edges and no further (nothing of it below 2.5 m in a lane the rules leave open: the coordinator,
  // 2026-12-10), then moved along the road so that its own front edge over every lane is in the front half of that
  // lane's box, as near its end as it can be.
  const place = (len: number, across: number): { dz: number; yaw: number } => {
    const own = diagonalOf(len, across, lanes, COLUMN, box.L, slant) ?? g;
    const bands = frontBands(len, across, own.turn, lanes, COLUMN);
    const yaw = own.turn + (facing < 0 ? Math.PI : 0);
    if (!bands) return { dz: 0, yaw };
    let hi = Infinity;
    let lo = -Infinity;
    bands.forEach((f, i) => {
      hi = Math.min(hi, g.boxes[i] + box.L - f.most);
      lo = Math.max(lo, g.boxes[i] + 0.3 - f.least);
    });
    // (Where both cannot hold, its edge in every lane's box comes first: a front a little nearer than a box's end is
    // met a moment early, one behind its box would leave the lane open.)
    return { dz: lo <= hi ? hi : lo, yaw };
  };
  // (On its side its footprint is its whole height, what stands on its roof lying on the road with it.)
  return layVehicle(k, [g.x, 0, -g.boxes[0]], g.turn, lying, draw, undefined, place);
}

/** Where each lane's box stands along the road for a diagonal piece of this class box, relative to the leftmost lane's (model units, + toward the bikes). */
export function diagonalBoxes(box: Box, lanes: number, slant: 1 | -1): number[] | null {
  const g = diagonalOf(box.L * 2, box.W * 2, lanes, COLUMN, box.L, slant);
  return g ? g.boxes.map((z) => z - g.boxes[0]) : null;
}

/**
 * A long vehicle on a diagonal across `lanes` lanes (layDiagonal): worn only where the rules lay one so (an obstacle's
 * `slant`), each way it lies in `lyings`, either end the nearer (builds: lying × 2, the slant in the low bit, set by the
 * rules), facing either way from the build's dice (seeded by the obstacle's id, never Math.random).
 */
function longDiagonal(
  id: string,
  name: string,
  classes: ('truck' | 'heavy')[],
  lanes: 2 | 3 | 4,
  lyings: Lying[],
  draw: (k: Kit, box: Box, rng: Rng) => { debris: number; light?: THREE.Color; lightPower: number },
  /** which way it faces: either, from the build's dice; or always one way (1 or -1, its frame's), whichever end is nearer */
  faces: 0 | 1 | -1 = 0,
): Variant {
  return {
    id: `${id}-across${lanes}`, name: `${name} on a diagonal across ${['', '', 'two', 'three', 'four'][lanes]} lanes`, classes, lanes, weight: 1, builds: lyings.length * 2, diagonal: true,
    buildName: (b) => `${LYING_NAMES[lyings[b >> 1]]}, its ${b & 1 ? 'right' : 'left'} end nearer`,
    build(k, box, b, rng) {
      const lying = lyings[b >> 1];
      const slant: 1 | -1 = b & 1 ? 1 : -1;
      const dice = range(rng, 0, 1) < 0.5 ? -1 : 1;
      const facing = faces === 0 ? dice : faces;
      const seed = Math.floor(range(rng, 0, 1e9));
      // On its side, its roof or its underside toward the bikes, from the build's dice (question 600).
      const show: Show = seed % 2 ? 'underside' : 'roof';
      let out!: ReturnType<typeof draw>;
      const top = layDiagonal(k, box, lanes, slant, lying, (kk) => {
        const got = draw(kk, box, makeRng(seed));
        if (kk === k) out = got;
      }, facing, show);
      return { top, ...out, ...(lying === 'side' ? { note: SHOW_NOTES[show] } : {}) };
    },
  };
}

/** A truck kind on a diagonal (truck() builds it on its wheels along the road, its class's size). */
function truckDiagonal(id: string, name: string, classes: ('truck' | 'heavy')[], lanes: 2 | 3 | 4, kind: Parameters<typeof truck>[1]['kind'], lyings: Lying[], paints: number[], lightPower = 26, faces: 0 | 1 | -1 = 0): Variant {
  return longDiagonal(id, name, classes, lanes, lyings, (k, box, rng) => {
    const paint = pick(rng, paints);
    k.tint = 1;
    truck(k, { kind, len: box.L * 2, width: box.W * 2, height: box.H, paint });
    k.tint = 0;
    return { debris: paint, lightPower };
  }, faces);
}

const BUS_PAINTS = [FADED.dullRed, FADED.bleachedBlue, FADED.cream, FADED.sage, FADED.mustard, FADED.teal];
const LORRY_PAINTS = [FADED.dullRed, FADED.bleachedBlue, FADED.offWhite, FADED.teal, FADED.mustard];

/**
 * Every long vehicle on a diagonal across two lanes (37 to 61), and the longest across three (37 to 61) and four (47 to
 * 61, the large class's too short to reach), where the rules lay them so (tuning.diagonalPairs, tuning.wideVehicles).
 * Each at its full size; on its wheels, its side, and its roof where that reads (a lorry upside down has its cab in the
 * air, a launcher on its side its rack over the road, daylight under either).
 */
const LONG_DIAGONAL: Variant[] = ([2, 3, 4] as const).flatMap((lanes) => [
  ...(lanes === 4 ? [] : [
    truckDiagonal('bus', 'bus', ['truck'], lanes, 'bus', ['upright', 'side', 'roof'], BUS_PAINTS),
    truckDiagonal('box-truck', 'box truck', ['truck'], lanes, 'box', ['upright', 'side', 'roof'], [FADED.offWhite, FADED.sage, FADED.slate, FADED.dullRed, FADED.cream], 24),
    truckDiagonal('refuse', 'refuse truck', ['truck'], lanes, 'refuse', lanes === 3 ? ['upright'] : ['upright', 'side'], [FADED.sage], 24),
    truckDiagonal('fire-engine', 'fire engine', ['truck'], lanes, 'fire', ['upright', 'side'], [FADED.dullRed], 30),
    truckDiagonal('flatbed', 'container on a flatbed', ['truck'], lanes, 'flatbed', ['upright', 'side'], [FADED.slate], 24),
    // (Across two lanes on its wheels only: it is a little longer and wider than its class's box, and on its side reaches over.)
    // (On its wheels only: on its side the pod on its roof lies on the road beside it, and its body falls short of a lane.)
    longDiagonal('robo-bus', 'derelict robo-bus', ['truck'], lanes, ['upright'], (k, _box, rng) => {
      const out = BUILDERS.bus(k, 0, rng);
      return { debris: out.debris, light: out.light, lightPower: out.lightPower ?? 26 };
    }),
  ]),
  // (Across two lanes, on the shallowest diagonal, a tanker on its side or roof and a lorry on its side leave daylight
  // under their curved flanks at a bike's height: there on their wheels, the lorry on its roof too.)
  // (Not across two lanes: on the shallowest diagonal its rounded tank end leaves a sliver of a lane open; on its side
  // across three neither.)
  ...(lanes === 2 ? [] : [truckDiagonal('tanker', 'tanker', ['heavy'], lanes, 'tanker', ['upright'], [FADED.offWhite], 30)]),
  truckDiagonal('artic', 'articulated lorry', ['heavy'], lanes, 'artic', lanes === 2 ? ['upright', 'roof'] : lanes === 3 ? ['upright'] : ['upright', 'side'], LORRY_PAINTS),
  // (On their wheels only: on its side a transporter's top deck, a tram's pantograph, lies on the road beside it and its
  // body falls short of a lane.)
  truckDiagonal('transporter', 'car transporter', ['heavy'], lanes, 'transporter', lanes === 4 ? ['upright', 'side'] : ['upright'], [FADED.slate]),
  truckDiagonal('tram', 'tram', ['heavy'], lanes, 'tram', ['upright'], [FADED.cream, FADED.sage], 30),
  // (Not the leaking hydrogen tanker: the old ladder's model, longer than its class's box and gapped on its side.)
  // (On its wheels only: on its side its sloped hull leaves daylight at a bike's height.)
  longDiagonal('apc', 'armoured personnel carrier', ['heavy'], lanes, ['upright', 'side'], (k, box, rng) => {
    inLivery(k, rng, box.L * 2 * 0.9, () => apc(k, [0, 0, 0], box.L * 2 * 0.9, box.W * 2.2, box.H * 0.95, 0));
    return { debris: 0x4e5636, lightPower: 24 };
  }),
  // (On its wheels only: on its side its missile rack overhangs the road with daylight under it.)
  ...(lanes === 2 ? [] : [longDiagonal('launcher', 'missile launcher', ['heavy'], lanes, ['upright'], (k, box, rng) => {
    inLivery(k, rng, box.L * 2 * 0.95, () => launcher(k, [0, 0, 0], box.L * 2 * 0.95, box.W * 2.2, box.H * 0.95, 0));
    return { debris: 0x4e5636, lightPower: 26 };
  })]),
]);

/**
 * A short vehicle (a van, 5 m) lies across two lanes at its full size without a diagonal of the rules: square across or
 * turned off square, its front edge in the front half of its box over both lanes. Returns how tall it stands.
 */
export function layAcross(k: Kit, lying: Lying, turn: number, draw: (k: Kit) => void, body?: number, side?: { show: Show; boxL: number }): number {
  // On its side with a face chosen (question 600): stood by its real outline, met over both lanes in its box (which
  // starts at its middle and reaches boxL toward the bikes).
  if (lying === 'side' && side) {
    const fit = fitSide(draw, side.show, Math.PI / 2 - turn, COLUMN / 2, 2, [0, 0], side.boxL, body);
    if (fit) return layVehicle(k, [fit.x, 0, fit.z], fit.yaw, lying, draw, body, undefined, side.show);
  }
  const b = boundsOf(draw);
  const across = lying === 'side' ? Math.min(b.max.y - Math.min(0, b.min.y), body ?? Infinity) : b.max.x - b.min.x;
  // Its front edge over both lanes (half a unit either side of each centre, and a little more): lowest at the far lane.
  const t = Math.abs(turn);
  const front = across / 2 / Math.cos(t) - (COLUMN / 2 + 0.8) * Math.tan(t);
  return layVehicle(k, [COLUMN / 2, 0, 0.6 - front], Math.PI / 2 - turn, lying, draw, body);
}

export const CATALOGUE: Variant[] = [
  // Tiny: 2.
  {
    id: 'cone', name: 'traffic cone', classes: ['cone'], lanes: 1, weight: 4, builds: 4, bomp: true,
    buildName: (b) => ['upright', 'with a lamp', 'leaning', 'knocked over'][b],
    build(k, box, b, rng) {
      const h = box.H * range(rng, 0.8, 0.9);
      const turn = range(rng, 0, Math.PI * 2);
      if (b === 3) cone(k, [0, 0.1, 0], h, { down: Math.PI / 2 - range(rng, 0.05, 0.25), turn });
      else cone(k, [range(rng, -0.05, 0.05), 0, range(rng, -0.05, 0.05)], h, { lamp: b === 1, down: b === 2 ? range(rng, 0.15, 0.35) : range(rng, 0, 0.06), turn });
      return { top: b === 3 ? 0.45 : box.H, debris: 0xd0561c, lightPower: 10 };
    },
  },
  {
    id: 'bollard', name: 'flashing bollard', classes: ['cone'], lanes: 1, weight: 1, builds: 1,
    build(k, box) {
      k.box('paint', 0x1c1c1e, [0, 0.04, 0], [0.4, 0.08, 0.4]);
      k.tint = 0.6;
      k.put('paint', FADED.offWhite, BUILDERS_CYL, [0, box.H * 0.4, 0], [0.26 * 0.77, box.H * 0.72, 0.26]);
      k.tint = 0;
      k.put('glow', new THREE.Color(1.15, 1.12, 1.02), BUILDERS_CYL, [0, box.H * 0.55, 0], [0.27 * 0.77, 0.1, 0.27]);
      k.put('glow', new THREE.Color(1.3, 0.16, 0.1), BUILDERS_CYL, [0, box.H * 0.35, 0], [0.27 * 0.77, 0.08, 0.27]);
      k.sphere('glow', AMBER, [0, box.H * 0.8, 0], [0.16 * 0.77, 0.16, 0.16], 1);
      return { top: box.H, debris: C.white, lightPower: 12 };
    },
  },
  {
    id: 'cone-line', name: 'cone line', classes: ['cone', 'tyres'], lanes: 2, weight: 1, builds: 2, bomp: true,
    build(k, box, b) {
      const n = 7;
      for (let i = 0; i < n; i++) {
        const t = i / (n - 1);
        const x = -box.W * 0.4 + t * (COLUMN + box.W * 0.8);
        const z = (b ? -1 : 1) * (t - 0.5) * box.L * 1.2;
        if (i === 4) cone(k, [x, 0.1, z], 0.6, { down: Math.PI / 2 - 0.15, turn: 1.2 });
        else cone(k, [x, 0, z], 0.6, { lamp: i % 3 === 0 });
      }
      // Tape strung between them.
      k.cable([-box.W * 0.4, 0.42, (b ? 1 : -1) * box.L * 0.6], [COLUMN + box.W * 0.4, 0.42, (b ? -1 : 1) * box.L * 0.6], 0.06, 0.015, 0x8a2a1a);
      return { top: 0.7, debris: 0xd0561c, lightPower: 10 };
    },
  },
  // Tiny: 3.
  {
    id: 'tyres', name: 'tyre stack', classes: ['tyres'], lanes: 1, weight: 3, builds: 4,
    buildName: (b) => ['three high', 'four high', 'burning', 'toppled'][b],
    build(k, box, b) {
      if (b === 3) {
        tyreStack(k, [0.05, 0, 0.05], box.W * 0.9, 2);
        k.put('paint', C.rubber, BUILDERS_CYL, [-0.1, 0.26, -0.12], [box.W * 1.6 * 0.77, 0.19, box.W * 1.6], [1.2, 0, 0.3]);
      } else tyreStack(k, [0, 0, 0], box.W * 0.95, b === 1 ? 4 : 3, b === 2);
      return { top: box.H, debris: C.rubber, lightPower: 12 };
    },
  },
  {
    id: 'cones3', name: 'cone cluster', classes: ['tyres'], lanes: 1, weight: 2, builds: 2, bomp: true,
    build(k, box, b) {
      cone(k, [-0.16, 0, -0.14], 0.62, { lamp: true });
      cone(k, [0.18, 0, -0.1], 0.58, { turn: 0.4 });
      if (b) cone(k, [0.0, 0.1, 0.2], 0.55, { down: Math.PI / 2 - 0.2, turn: -0.6 });
      else cone(k, [0.02, 0, 0.2], 0.56, { down: 0.2 });
      return { top: box.H, debris: 0xd0561c, lightPower: 10 };
    },
  },
  {
    id: 'trolley', name: 'shopping trolley', classes: ['tyres'], lanes: 1, tallness: 1.25, weight: 1, builds: 2,
    build(k, box, b) {
      trolley(k, [0, 0, 0], b ? 0.5 : -0.3, box.H);
      return { top: box.H, debris: C.chrome, lightPower: 10 };
    },
  },
  // Tiny: 5.
  {
    id: 'drum', name: 'oil drum', classes: ['barrel'], lanes: 1, weight: 3, builds: 4,
    buildName: (b) => ['red', 'blue', 'burning', 'dented'][b],
    build(k, box, b, rng) {
      const paint = pick(rng, [FADED.dullRed, FADED.bleachedBlue, FADED.mustard, FADED.sage, FADED.teal, FADED.offWhite, FADED.rustBrown]);
      k.tint = 0.7;
      drum(k, [0, 0, 0], box.W * range(rng, 0.76, 0.84), box.H * range(rng, 0.8, 0.88), paint, { fire: b === 2, dented: b === 3 });
      k.tint = 0;
      return { top: box.H, debris: paint, lightPower: 14 };
    },
  },
  {
    id: 'road-closed', name: 'road-closed sign', classes: ['barrel'], lanes: 1, weight: 2, builds: 2,
    buildName: (b) => ['road closed', 'no entry'][b],
    build(k, box, b) {
      roadSign(k, [0, 0, 0], box.W * 1.9, box.H, b ? 'noentry' : 'closed', 0);
      return { top: box.H, debris: C.white, lightPower: 14 };
    },
  },
  { id: 'power-cell', name: 'leaking power cell', classes: ['barrel'], lanes: 1, tallness: 3.05, weight: 1, builds: 1, build: ladder('barrel') },
  // The old huge ladder's dying holo-billboard tower among the tiny things, at its full height (Ed, 2026-12-12,
  // question 609: "billboard can appear at the bottom road level", then "what I meant was it appears on the bottom
  // tier of obstacles", then "No, keep it the same size - I like that it was tall, as variety"): a tiny thing's
  // hit-box and lane, its foot and sign within the lane.
  // Its faces (question 610: "some of these are themed adverts, some of these are warning signs (DANGER AHEAD), some of
  // these are mathematical. Most have graffiti on them") from the signs' atlas, at a few heights by its dice
  // ("but each can have a few different heights"; billboards.ts).
  {
    id: 'billboard', name: 'billboard tower', classes: ['cone', 'tyres', 'barrel'], lanes: 1, weight: 0.5, builds: TALL_FACES.length,
    buildName: (b) => TALL_FACES[b].name, ownTop: TOWER_HEIGHTS[TOWER_HEIGHTS.length - 1] + 0.7,
    build(k, _box, b, rng) {
      const out = billboardTower(k, b, pick(rng, TOWER_HEIGHTS), rng);
      return { ...out, lightPower: 55 };
    },
  },
  // Two lanes across ("The two lane billboards can be square rather than tall", then "two lane billboards can have a few
  // different heights: wide, square, tall rectangles"): its face wide, square or a tall rectangle by its build, on legs
  // at three heights, or come down across both lanes.
  {
    id: 'billboard-wide', name: 'billboard across two lanes', classes: ['cone', 'tyres', 'barrel'], lanes: 2, weight: 0.5, builds: HOARDING_BUILDS.length,
    buildName: hoardingName,
    ownTop: HOARDING_LIFTS[HOARDING_LIFTS.length - 1] + (COLUMN + 1.9) * HOARDING_ASPECT.rect + 0.5,
    build(k, _box, b, rng) {
      const h = HOARDING_BUILDS[b];
      return { ...billboardHoarding(k, h.face, h.lift, h.fallen, rng, h.shape), lightPower: 50 };
    },
  },
  {
    id: 'barrel-spill', name: 'spill of barrels', classes: ['barrel'], lanes: 2, weight: 1, builds: 2,
    build(k, box, b) {
      const paints = [FADED.dullRed, FADED.bleachedBlue, FADED.mustard, FADED.sage];
      k.tint = 0.7;
      drum(k, [-0.1, 0, -0.1], 0.36, 0.78, paints[b], { fire: true });
      drum(k, [0.55, 0, 0.25], 0.36, 0.78, paints[(b + 1) % 4], { lying: 0.4 });
      drum(k, [1.3, 0, -0.2], 0.36, 0.78, paints[(b + 2) % 4], { lying: -1.1, dented: true });
      drum(k, [COLUMN, 0, 0.1], 0.36, 0.78, paints[(b + 3) % 4]);
      drum(k, [COLUMN + 0.2, 0, -0.35], 0.3, 0.7, paints[b], { lying: 2.0 });
      k.tint = 0;
      // A spreading slick catching the light.
      k.box('glow', new THREE.Color(0.35, 0.9, 0.3).multiplyScalar(0.6), [COLUMN * 0.5, 0.005, 0.1], [COLUMN + 0.6, 0.004, box.L * 1.4], [0, 0.3, 0], k.failing());
      return { top: box.H, debris: paints[b], lightPower: 30 };
    },
  },
  // Wrecks: 7.
  {
    id: 'bike-wreck', name: 'motorbike wreck', classes: ['wreck'], lanes: 1, weight: 3, builds: 4,
    buildName: (b) => (b % 2 ? 'burning' : 'headlight on'),
    build(k, box, b) {
      bikeWreck(k, [0, 0, 0], Math.PI / 2 + (b - 1.5) * 0.12, box.W * 2.1, { burning: b % 2 === 1 });
      return { top: box.H * 0.6, debris: FADED.slate, lightPower: 16 };
    },
  },
  {
    id: 'vending', name: 'dead vending machine', classes: ['wreck'], lanes: 1, weight: 2, builds: 2,
    build(k, box, b) {
      k.frame([0, 0, 0], [0, Math.PI / 2 + (b ? 0.1 : -0.1), 0], 1, () => vending(k, [0, 0, 0], box.L * 1.9, box.W * 1.9, 0.62, true));
      for (let i = 0; i < 4; i++) k.put('paint', 0x8a2a1c, BUILDERS_CYL, [range(k.seeds, -box.W, box.W), 0.05, range(k.seeds, 0.3, 0.6)], [0.08, 0.1, 0.08], [Math.PI / 2, range(k.seeds, 0, 3), 0]);
      return { top: 0.7, debris: FADED.dullRed, lightPower: 14 };
    },
  },
  {
    id: 'roadworks', name: 'road-works barrier', classes: ['wreck'], lanes: 1, weight: 2, builds: 1,
    build(k, box) {
      trestle(k, [0, 0, 0], box.W * 2, box.H);
      cone(k, [box.W * 0.75, 0, 0.3], 0.55);
      return { top: box.H, debris: C.white, lightPower: 14 };
    },
  },
  {
    id: 'sign-down', name: 'toppled road sign', classes: ['wreck'], lanes: 1, weight: 1, builds: 1,
    build(k, box) {
      roadSign(k, [0, 0, 0.1], box.W * 1.9, box.H, 'chevron', -1.15);
      return { top: 0.7, debris: C.white, lightPower: 14 };
    },
  },
  {
    id: 'jersey', name: 'concrete road barrier', classes: ['wreck'], lanes: 1, weight: 2, builds: 2,
    build(k, box, b) {
      jerseyBlock(k, [0, 0, 0], box.W * 2.0, box.H * 0.86, b ? 0.06 : -0.05);
      return { top: box.H, debris: C.concrete, lightPower: 16 };
    },
  },
  { id: 'scrap-barricade', name: 'scrap barricade', classes: ['wreck'], lanes: 1, tallness: 1.3, weight: 1, builds: 1, build: ladder('barrier') },
  {
    id: 'bike-pile', name: 'pile of two bike wrecks', classes: ['wreck'], lanes: 2, weight: 1, builds: 2,
    build(k, box, b) {
      bikeWreck(k, [0.1, 0, -0.05], Math.PI / 2 - 0.4, 1.8, { burning: b === 0 });
      bikeWreck(k, [COLUMN - 0.1, 0, 0.05], Math.PI / 2 + 0.5, 1.8, { burning: b === 1 });
      for (let i = 0; i < 6; i++) k.box('paint', pick(k.seeds, [FADED.dullRed, FADED.slate, C.gunmetal]), [range(k.seeds, 0, COLUMN), 0.02, range(k.seeds, -box.L, box.L)], [0.25, 0.03, 0.35], [0, range(k.seeds, 0, 3), 0]);
      return { top: box.H * 0.6, debris: FADED.slate, lightPower: 30 };
    },
  },
  // Hedgehogs and a barricade with gaps (Ed, 2026-12-10, question 593): open things the old solid rule ruled out,
  // reading as blocked (daylight through them, no way through). Among the military and war zone's small things.
  {
    id: 'hedgehogs', name: 'anti-tank hedgehogs', classes: ['wreck'], lanes: 1, weight: 1, builds: 3, stageOnly: true,
    buildName: (b) => ['a pair', 'three, staggered', 'one tipped over, wire'][b],
    build(k, box, b) {
      const a = box.H * 0.78;
      k.trim = 0.6;
      if (b === 0) for (const x of [-0.45, 0.45]) hedgehog(k, [x, 0, range(k.seeds, -0.1, 0.1)], a, range(k.seeds, 0, 2.1));
      else if (b === 1) {
        for (const x of [-0.55, 0.55]) hedgehog(k, [x, 0, 0.12], a * 0.85, range(k.seeds, 0, 2.1));
        hedgehog(k, [0, 0, -0.18], a, range(k.seeds, 0, 2.1));
      } else {
        hedgehog(k, [-0.4, 0, 0.05], a, range(k.seeds, 0, 2.1));
        hedgehog(k, [0.45, 0, -0.05], a * 0.8, 0.4, { tipped: true });
        // Barbed wire strung between them, sagging.
        for (const y of [0.35, 0.6]) k.cable([-0.85, y, 0.1], [0.85, y * 0.8, 0.0], 0.12, 0.02, 0x6a6a70);
      }
      k.trim = 1;
      return { top: box.H, debris: C.gunmetal, light: new THREE.Color(1, 0.5, 0.35), lightPower: 18 };
    },
  },
  {
    id: 'gap-barricade', name: 'barricade with gaps', classes: ['wreck'], lanes: 1, weight: 1, builds: 2, stageOnly: true,
    buildName: (b) => ['blocks and doors', 'wired, a fire behind'][b],
    build(k, box, b) {
      gapBarricade(k, [0, 0, 0], box.W * 2.1, box.L * 2, box.H * 0.86, b === 1);
      return { top: box.H, debris: C.concrete, lightPower: 18 };
    },
  },
  {
    id: 'hedgehog-line', name: 'line of hedgehogs across two lanes', classes: ['wreck'], lanes: 2, weight: 1, builds: 2, stageOnly: true,
    build(k, box, b) {
      const a = box.H * 0.78;
      k.trim = 0.6;
      for (let i = 0; i < 4; i++) hedgehog(k, [-0.55 + i * (COLUMN + 1.1) / 3, 0, i % 2 ? -0.12 : 0.12], a * range(k.seeds, 0.85, 1.0), range(k.seeds, 0, 2.1), { tipped: b === 1 && i === 2 });
      for (const y of [0.35, 0.6]) k.cable([-0.85, y, 0.05], [COLUMN + 0.85, y, 0.05], 0.2, 0.02, 0x6a6a70);
      k.lamp([COLUMN / 2, box.H * 0.8, 0.1], 1, 0.15);
      k.trim = 1;
      return { top: box.H, debris: C.gunmetal, lightPower: 26 };
    },
  },
  {
    id: 'gap-barricade-two', name: 'barricade with gaps across two lanes', classes: ['wreck'], lanes: 2, weight: 1, builds: 2, stageOnly: true,
    buildName: (b) => ['blocks and doors', 'wired, a fire behind'][b],
    build(k, box, b) {
      gapBarricade(k, [COLUMN / 2, 0, 0], COLUMN + box.W * 2.1, box.L * 2, box.H * 0.86, b === 1);
      return { top: box.H, debris: C.concrete, lightPower: 26 };
    },
  },
  // Small: 11 and 13.
  {
    id: 'skip', name: 'skip', classes: ['skip'], lanes: 1, tallness: 1.35, weight: 3, builds: 4,
    buildName: (b) => (b === 3 ? 'burning' : ['ochre', 'green', 'blue'][b]),
    build(k, box, b, rng) {
      k.tint = 0.7;
      skipBin(k, [0, 0, 0], box.L * 2, box.W * 2, box.H * 0.82, { paint: pick(rng, [FADED.mustard, FADED.sage, FADED.bleachedBlue, FADED.dullRed, FADED.teal, FADED.slate]), fire: b === 3, turn: range(rng, -0.06, 0.06) });
      k.tint = 0;
      return { top: box.H, debris: FADED.mustard, lightPower: 18 };
    },
  },
  {
    id: 'kiosk', name: 'street kiosk', classes: ['skip'], lanes: 1, weight: 2, builds: 2,
    build(k, box) {
      k.tint = 0.6;
      kiosk(k, [0, 0, 0], box.L * 2, box.W * 2, box.H * 0.95);
      k.tint = 0;
      return { top: box.H + 0.1, debris: FADED.teal, lightPower: 18 };
    },
  },
  {
    id: 'generator', name: 'generator', classes: ['skip'], lanes: 1, tallness: 1.2, weight: 2, builds: 2,
    build(k, box) {
      k.tint = 0.6;
      generator(k, [0, 0, 0], box.L * 2, box.W * 2, box.H * 0.9);
      k.tint = 0;
      return { top: box.H, debris: FADED.mustard, lightPower: 18 };
    },
  },
  {
    id: 'scooters', name: 'scooter pile', classes: ['skip'], lanes: 1, weight: 2, builds: 2,
    build(k, box, b) {
      k.tint = 0.6;
      scooterPile(k, [0, 0, 0], box.L * 2, box.W * 2, 3 + b);
      k.tint = 0;
      return { top: box.H * 0.8, debris: FADED.cream, lightPower: 16 };
    },
  },
  {
    id: 'arrow-board', name: 'arrow-board trailer', classes: ['skip'], lanes: 1, tallness: 1.3, weight: 1, builds: 2,
    build(k, box, b) {
      arrowBoard(k, [0, 0, 0], box.L * 2, box.W * 2, box.H * 1.25, b ? 1 : -1);
      return { top: box.H * 1.25, debris: C.white, lightPower: 22 };
    },
  },
  {
    id: 'trike', name: 'trike', classes: ['skip'], lanes: 1, weight: 1, builds: 2,
    build(k, box, b) {
      trike(k, [0, 0, 0], b ? Math.PI + 0.15 : -0.12, box.L * 1.9);
      return { top: box.H * 0.8, debris: FADED.dullRed, lightPower: 18 };
    },
  },
  {
    id: 'cargo-trike', name: 'cargo trike', classes: ['skip'], lanes: 1, tallness: 1.45, weight: 2, builds: 2,
    build(k, box, b) {
      trike(k, [0, 0, 0], b ? Math.PI + 0.1 : 0.08, box.L * 1.9, { cargo: true });
      return { top: box.H * 1.35, debris: FADED.mustard, light: new THREE.Color(1, 0.6, 0.3), lightPower: 20 };
    },
  },
  { id: 'food-cart', name: 'street-food cart', classes: ['skip'], lanes: 1, tallness: 2.4, weight: 1, builds: 1, build: ladder('skip') },
  {
    id: 'skip-block', name: 'two-skip block', classes: ['skip'], lanes: 2, tallness: 1.35, weight: 1, builds: 2,
    build(k, box, b) {
      k.tint = 0.7;
      skipBin(k, [0, 0, 0.1], box.L * 2, box.W * 2, box.H * 0.82, { paint: FADED.mustard, fire: b === 0, turn: 0.05 });
      skipBin(k, [COLUMN, 0, -0.1], box.L * 2, box.W * 2, box.H * 0.82, { paint: FADED.sage, fire: b === 1, turn: -0.04 });
      k.tint = 0;
      trestle(k, [COLUMN / 2, 0, box.L + 0.15], COLUMN * 0.6, 0.8);
      return { top: box.H, debris: FADED.mustard, lightPower: 30 };
    },
  },
  {
    id: 'barrier-line', name: 'line of road barriers', classes: ['skip'], lanes: 2, weight: 1, builds: 2,
    build(k, box, b) {
      for (let i = 0; i < 3; i++) {
        const t = i / 2;
        jerseyBlock(k, [-box.W * 0.3 + t * (COLUMN + box.W * 0.6), 0, (b ? 1 : -1) * (t - 0.5) * box.L * 1.1], 1.7, 0.85, (b ? -1 : 1) * 0.45, i !== 1);
      }
      return { top: 1.0, debris: C.concrete, lightPower: 22 };
    },
  },
  {
    id: 'stall', name: 'toppled market stall', classes: ['skip'], lanes: 2, tallness: 1.6, weight: 1, builds: 2,
    build(k, box, b) {
      k.tint = 0.6;
      marketStall(k, [COLUMN / 2, 0, 0], box.L * 1.8, COLUMN + box.W * 1.4, box.H * 1.2, b ? 0.18 : -0.12);
      k.tint = 0;
      return { top: box.H * 1.3, debris: FADED.dullRed, lightPower: 24 };
    },
  },
  // Cars: 17 and 19.
  {
    id: 'car', name: 'car', classes: ['car'], lanes: 1, angles: 4, weight: 6, builds: 15,
    buildName: (b) => `${BODIES[b % 5]}, ${POSES[Math.floor(b / 5)]}`,
    build(k, box, b, rng, skew) {
      const s = carSpec(box, BODIES[b % 5], rng);
      k.tint = 1;
      const top = skewed(k, s, POSES[Math.floor(b / 5)], skew, box);
      k.tint = 0;
      return { top, debris: s.paint, light: lightOf(s), lightPower: 20 };
    },
  },
  {
    id: 'car-side', name: 'car on its side', classes: ['car'], lanes: 1, angles: 2, weight: 1, builds: 3,
    build(k, box, b, rng, skew) {
      const s = carSpec(box, BODIES[b], rng, { width: box.H * 0.95, height: box.W * 1.85 * 0.9 });
      k.tint = 1;
      skewed(k, s, 'side', skew, box);
      k.tint = 0;
      return { top: s.width, debris: s.paint, lightPower: 20 };
    },
  },
  {
    id: 'taxi', name: 'taxi', classes: ['car'], lanes: 1, angles: 3, weight: 2, builds: 4,
    buildName: (b) => ['saloon, away', 'saloon, toward', 'estate, on its roof', 'kei, away'][b],
    build(k, box, b, rng, skew) {
      const s = carSpec(box, (['saloon', 'saloon', 'estate', 'kei'] as Body[])[b], rng, { paint: TAXI, livery: 'taxi' });
      k.tint = 1;
      const top = skewed(k, s, (['forward', 'backward', 'roof', 'forward'] as Pose[])[b], skew, box);
      k.tint = 0;
      return { top, debris: TAXI, lightPower: 20 };
    },
  },
  {
    id: 'police', name: 'police cruiser', classes: ['car'], lanes: 1, angles: 3, weight: 2, builds: 3,
    buildName: (b) => ['away', 'toward', 'on its roof'][b],
    build(k, box, b, rng, skew) {
      const s = carSpec(box, 'saloon', rng, { paint: POLICE, livery: 'police', hazards: false, lights: 'on', damage: { dents: b > 0, windows: b === 2 } });
      k.tint = 0.6;
      const top = skewed(k, s, (['forward', 'backward', 'roof'] as Pose[])[b], skew, box);
      k.tint = 0;
      return { top, debris: POLICE, light: lightOf(s), lightPower: 24 };
    },
  },
  {
    id: 'suv', name: 'SUV', classes: ['car'], lanes: 1, angles: 3, weight: 1, builds: 3,
    build(k, box, b, rng, skew) {
      const s = carSpec(box, 'suv', rng, { load: b === 1 });
      k.tint = 1;
      const top = skewed(k, s, (['forward', 'backward', 'roof'] as Pose[])[b], skew, box);
      k.tint = 0;
      return { top, debris: s.paint, light: lightOf(s), lightPower: 20 };
    },
  },
  {
    id: 'burnt-car', name: 'burnt-out car', classes: ['car'], lanes: 1, angles: 2, weight: 1, builds: 3,
    build(k, box, b, rng, skew) {
      const s = carSpec(box, BODIES[b + 1], rng, { damage: { burnt: true } });
      const top = skewed(k, s, b === 2 ? 'roof' : 'forward', skew, box);
      return { top, debris: 0x2a2420 };
    },
  },
  {
    id: 'sports', name: 'sports car', classes: ['car'], lanes: 1, angles: 4, weight: 2, builds: 3,
    buildName: (b) => ['away', 'toward', 'on its roof'][b],
    build(k, box, b, rng, skew) {
      const s = carSpec(box, 'sports', rng, { wheel: 0.36, load: false, paint: pick(rng, [FADED.dullRed, FADED.mustard, FADED.bleachedBlue, FADED.offWhite]) });
      k.tint = 1;
      const top = skewed(k, s, (['forward', 'backward', 'roof'] as Pose[])[b], skew, box);
      k.tint = 0;
      return { top, debris: s.paint, light: lightOf(s), lightPower: 22 };
    },
  },
  {
    id: 'future', name: 'futuristic coupé', classes: ['car'], lanes: 1, angles: 3, weight: 2, builds: 2,
    buildName: (b) => ['away', 'toward'][b],
    build(k, box, b, rng, skew) {
      const s = carSpec(box, 'future', rng, { wheel: 0.34, load: false, paint: pick(rng, [FADED.offWhite, FADED.slate, FADED.teal, FADED.plum]) });
      k.tint = 1;
      const top = skewed(k, s, b ? 'backward' : 'forward', skew, box);
      k.tint = 0;
      return { top, debris: s.paint, light: new THREE.Color(0.6, 0.85, 1.0), lightPower: 24 };
    },
  },
  {
    id: 'cyber', name: 'cyberpunk street car', classes: ['car'], lanes: 1, angles: 3, weight: 2, builds: 2,
    buildName: (b) => ['away', 'toward', 'on its roof'][b],
    build(k, box, b, rng, skew) {
      const s = carSpec(box, 'cyber', rng, { wheel: 0.36, load: false, paint: pick(rng, [FADED.plum, FADED.maroon, FADED.slate, FADED.teal, FADED.mustard]) });
      k.tint = 1;
      const top = skewed(k, s, (['forward', 'backward', 'roof'] as Pose[])[b], skew, box);
      k.tint = 0;
      return { top: top + 0.15, debris: s.paint, light: lightOf(s), lightPower: 24 };
    },
  },
  {
    id: 'battle-car', name: 'battle car', classes: ['car'], lanes: 1, angles: 3, weight: 2, builds: 3,
    buildName: (b) => ['saloon, away', 'estate, toward', 'burnt out'][b],
    build(k, box, b, rng, skew) {
      const s = carSpec(box, b === 1 ? 'estate' : 'saloon', rng, { battle: true, load: false, hazards: false, lights: 'on', damage: b === 2 ? { burnt: true } : { dents: true }, len: box.L * 2 * 0.9, width: box.W * 2 * 0.8, height: box.H * 0.82, lift: box.H * 0.2 });
      k.tint = 1;
      const top = skewed(k, s, b === 1 ? 'backward' : 'forward', skew, box);
      k.tint = 0;
      return { top: top + 0.2, debris: C.gunmetal, light: b === 2 ? new THREE.Color(1, 0.42, 0.06) : NEUTRAL.clone(), lightPower: 24 };
    },
  },
  { id: 'hover-taxi', name: 'burning hover-taxi', classes: ['car'], lanes: 1, tallness: 2.8, weight: 1, builds: 1, build: ladder('car') },
  {
    id: 'pileup', name: 'two-car pile-up', classes: ['car'], lanes: 2, weight: 1, builds: 3,
    build(k, box, b, rng) {
      const a = carSpec(box, BODIES[b], rng, { damage: { dents: true, windows: true } });
      const c = carSpec(box, BODIES[(b + 2) % 5], rng, { damage: { dents: true, door: true }, livery: b === 2 ? 'police' : 'plain', paint: b === 2 ? POLICE : pick(rng, CAR_PAINTS) });
      k.tint = 1;
      posed(k, a, 'forward', [0.1, 0, 0.3], 0.12);
      // The second car slammed into its side at an angle, nose crumpled.
      posed(k, c, 'backward', [COLUMN - 0.15, 0, -0.2], 0.55);
      k.tint = 0;
      fire(k, [COLUMN * 0.5, 0.4, -0.4], 0.7);
      return { top: box.H, debris: a.paint, light: new THREE.Color(1, 0.42, 0.06), lightPower: 40 };
    },
  },
  {
    id: 'car-roof-across', name: 'car on its roof across two lanes', classes: ['car'], lanes: 2, weight: 1, builds: 2,
    build(k, box, b, rng) {
      const s = carSpec(box, b ? 'estate' : 'saloon', rng, { len: COLUMN + box.W * 1.4, width: box.L * 1.0, damage: { dents: true, windows: true } });
      k.tint = 1;
      posed(k, s, 'roof', [COLUMN / 2, 0, 0], Math.PI / 2 - 0.18);
      k.tint = 0;
      for (let i = 0; i < 8; i++) k.box('metal', 0x8a9aa4, [range(k.seeds, -0.5, COLUMN + 0.5), 0.01, range(k.seeds, -box.L, box.L)], [0.06, 0.01, 0.06], [0, range(k.seeds, 0, 3), 0]);
      return { top: box.H * 0.9, debris: s.paint, lightPower: 24 };
    },
  },
  // Vans: 23 to 31.
  {
    id: 'van', name: 'van', classes: ['van'], lanes: 1, angles: 2, weight: 4, builds: 4,
    buildName: (b) => ['away', 'toward', 'away, hazards', 'burnt out'][b],
    build(k, box, b, rng, skew) {
      const s = carSpec(box, 'van', rng, { height: box.H * 0.95, wheel: 0.4, hazards: b === 2, damage: b === 3 ? { burnt: true } : { dents: true } });
      k.tint = 1;
      const top = skewed(k, s, b === 1 ? 'backward' : 'forward', skew, box);
      k.tint = 0;
      if (b !== 3) k.tag([box.W + 0.02, box.H * 0.5, 0.4], 2.0, 0.7, 'x', b * 3 % 8);
      return { top, debris: s.paint, light: lightOf(s), lightPower: 22 };
    },
  },
  {
    id: 'pickup', name: 'pickup', classes: ['van'], lanes: 1, angles: 2, weight: 2, builds: 3,
    build(k, box, b, rng, skew) {
      const s = carSpec(box, 'pickup', rng, { height: box.H * 0.82, wheel: 0.42, load: true });
      k.tint = 1;
      const top = skewed(k, s, (['forward', 'backward', 'roof'] as Pose[])[b], skew, box);
      k.tint = 0;
      return { top: Math.max(top, box.H * 0.9), debris: s.paint, light: lightOf(s), lightPower: 22 };
    },
  },
  {
    id: 'minibus', name: 'minibus', classes: ['van'], lanes: 1, angles: 2, weight: 2, builds: 3,
    build(k, box, b, rng, skew) {
      const s = carSpec(box, 'minibus', rng, { height: box.H * 0.95, wheel: 0.4, load: b === 1 });
      k.tint = 1;
      const top = skewed(k, s, b === 2 ? 'backward' : 'forward', skew, box);
      k.tint = 0;
      return { top, debris: s.paint, light: lightOf(s), lightPower: 22 };
    },
  },
  {
    id: 'battle-van', name: 'battle van', classes: ['van'], lanes: 1, angles: 2, weight: 1, builds: 2,
    buildName: (b) => ['away', 'toward'][b],
    build(k, box, b, rng, skew) {
      const s = carSpec(box, b ? 'pickup' : 'van', rng, { battle: true, height: box.H * (b ? 0.7 : 0.78), wheel: 0.42, load: !!b, hazards: false, lights: 'on', len: box.L * 2 * 0.9, width: box.W * 2 * 0.8, lift: box.H * 0.16 });
      k.tint = 1;
      const top = skewed(k, s, b ? 'backward' : 'forward', skew, box);
      k.tint = 0;
      return { top: top + 0.2, debris: C.gunmetal, lightPower: 26 };
    },
  },
  {
    id: 'ambulance', name: 'ambulance', classes: ['van'], lanes: 1, angles: 2, weight: 1, builds: 2,
    build(k, box, b, rng, skew) {
      const s = carSpec(box, 'van', rng, { height: box.H * 0.97, wheel: 0.4, paint: FADED.offWhite, livery: 'ambulance', hazards: false, lights: 'on' });
      k.tint = 0.6;
      const top = skewed(k, s, b ? 'backward' : 'forward', skew, box);
      k.tint = 0;
      return { top, debris: FADED.offWhite, light: new THREE.Color(1, 0.3, 0.3), lightPower: 26 };
    },
  },
  {
    id: 'police-van', name: 'police van', classes: ['van'], lanes: 1, angles: 2, weight: 1, builds: 2,
    build(k, box, b, rng, skew) {
      const s = carSpec(box, 'van', rng, { height: box.H * 0.97, wheel: 0.4, paint: POLICE, livery: 'police', hazards: false, lights: 'on' });
      k.tint = 0.6;
      const top = skewed(k, s, b ? 'backward' : 'forward', skew, box);
      k.tint = 0;
      return { top, debris: POLICE, light: new THREE.Color(0.55, 0.66, 1.0), lightPower: 26 };
    },
  },
  {
    id: 'van-pileup', name: 'van and car pile-up', classes: ['van'], lanes: 2, weight: 1, builds: 2,
    build(k, box, b, rng) {
      const v = carSpec(box, b ? 'minibus' : 'van', rng, { height: box.H * 0.95, wheel: 0.4, damage: { dents: true, windows: true } });
      const c = carSpec({ L: 1.75, W: 0.72, H: 1.15 }, 'hatch', rng, { damage: { dents: true } });
      k.tint = 1;
      posed(k, v, 'forward', [0, 0, 0.2], -0.1);
      posed(k, c, 'roof', [COLUMN, 0, -0.8], 0.5);
      k.tint = 0;
      fire(k, [COLUMN * 0.55, 0.3, -0.3], 0.8);
      return { top: box.H, debris: v.paint, light: new THREE.Color(1, 0.42, 0.06), lightPower: 40 };
    },
  },
  {
    id: 'van-side-across', name: 'van on its side across two lanes', classes: ['van'], lanes: 2, tallness: 1.25, weight: 1, builds: 2,
    build(k, box, b, rng) {
      const s = carSpec(box, b ? 'minibus' : 'van', rng, { height: box.H * 0.95, wheel: 0.4, damage: { dents: true, windows: true } });
      k.tint = 1;
      // Lying on its side, slewed across both lanes (tipped over about its middle: posed on its side, it lay over the
      // left lane and the line, most of the right lane open).
      // Its roof or its underside toward the bikes, from the build's dice (question 600).
      const show: Show = range(rng, 0, 1) < 0.5 ? 'roof' : 'underside';
      const top = layAcross(k, 'side', 0.55, (kk) => void posed(kk, s, 'forward'), s.height, { show, boxL: box.L });
      k.tint = 0;
      return { top, debris: s.paint, lightPower: 26, note: SHOW_NOTES[show] };
    },
  },
  // Large: 37 to 43.
  {
    id: 'bus', name: 'bus', classes: ['truck'], lanes: 1, weight: 3, builds: 3,
    buildName: (b) => ['faded red', 'sun-bleached blue', 'burnt out'][b],
    build(k, box, b, rng) {
      k.tint = 1;
      truck(k, { kind: 'bus', len: box.L * 2, width: box.W * 2, height: box.H, paint: pick(rng, [FADED.dullRed, FADED.bleachedBlue, FADED.cream, FADED.sage, FADED.mustard, FADED.teal]), burnt: b === 2 });
      k.tint = 0;
      return { top: box.H, debris: FADED.dullRed, lightPower: 26 };
    },
  },
  {
    // A field of big hedgehogs staggered along the road (question 593): a mid piece of the military and war zone.
    id: 'hedgehog-field', name: 'field of anti-tank hedgehogs', classes: ['truck', 'heavy'], lanes: 1, weight: 1, builds: 2, stageOnly: true,
    buildName: (b) => ['three staggered', 'four, one tipped'][b],
    build(k, box, b) {
      const a = Math.min(box.W * 1.15, box.H * 0.6);
      const n = b ? 4 : 3;
      k.trim = 0.6;
      for (let i = 0; i < n; i++) {
        const z = -box.L * 0.75 + (i + 0.5) * (box.L * 1.5) / n;
        hedgehog(k, [(i % 2 ? 1 : -1) * box.W * 0.22, 0, z], a * range(k.seeds, 0.85, 1.0), range(k.seeds, 0, 2.1), { tipped: b === 1 && i === 2 });
      }
      for (let i = 0; i < 4; i++) k.bag([range(k.seeds, -box.W * 0.8, box.W * 0.8), 0, range(k.seeds, -box.L * 0.8, box.L * 0.8)], 0.4, 0x5a5040);
      for (const y of [0.4, 0.75]) k.cable([-box.W * 0.9, y, box.L * 0.7], [box.W * 0.9, y, box.L * 0.75], 0.15, 0.025, 0x6a6a70);
      k.lamp([0, box.H * 0.75, box.L * 0.72], 2, 0.2);
      k.trim = 1;
      return { top: box.H * 0.95, debris: C.gunmetal, lightPower: 26 };
    },
  },
  {
    id: 'box-truck', name: 'box truck', classes: ['truck'], lanes: 1, weight: 2, builds: 2,
    build(k, box, _b, rng) {
      k.tint = 1;
      truck(k, { kind: 'box', len: box.L * 2, width: box.W * 2, height: box.H, paint: pick(rng, [FADED.offWhite, FADED.sage, FADED.slate, FADED.dullRed, FADED.cream]) });
      k.tint = 0;
      return { top: box.H, debris: FADED.offWhite, lightPower: 24 };
    },
  },
  {
    id: 'refuse', name: 'refuse truck', classes: ['truck'], lanes: 1, weight: 1, builds: 1,
    build(k, box) {
      k.tint = 1;
      truck(k, { kind: 'refuse', len: box.L * 2, width: box.W * 2, height: box.H, paint: FADED.sage });
      k.tint = 0;
      return { top: box.H + 0.15, debris: FADED.sage, lightPower: 24 };
    },
  },
  {
    id: 'fire-engine', name: 'fire engine', classes: ['truck'], lanes: 1, weight: 1, builds: 1,
    build(k, box) {
      k.tint = 0.6;
      truck(k, { kind: 'fire', len: box.L * 2, width: box.W * 2, height: box.H, paint: FADED.dullRed });
      k.tint = 0;
      return { top: box.H, debris: FADED.dullRed, light: new THREE.Color(1, 0.3, 0.3), lightPower: 30 };
    },
  },
  {
    id: 'flatbed', name: 'container on a flatbed', classes: ['truck'], lanes: 1, weight: 2, builds: 2,
    build(k, box) {
      k.tint = 1;
      truck(k, { kind: 'flatbed', len: box.L * 2, width: box.W * 2, height: box.H, paint: FADED.slate });
      k.tint = 0;
      return { top: box.H, debris: FADED.rustBrown, lightPower: 24 };
    },
  },
  { id: 'robo-bus', name: 'derelict robo-bus', classes: ['truck'], lanes: 1, weight: 1, builds: 1, build: ladder('bus') },
  // Large: 47 to 61.
  {
    id: 'tanker', name: 'tanker', classes: ['heavy'], lanes: 1, weight: 2, builds: 2,
    build(k, box) {
      k.tint = 1;
      truck(k, { kind: 'tanker', len: box.L * 2, width: box.W * 2, height: box.H, paint: FADED.offWhite });
      k.tint = 0;
      return { top: box.H, debris: C.steel, lightPower: 30 };
    },
  },
  {
    id: 'artic', name: 'articulated lorry', classes: ['heavy'], lanes: 1, weight: 3, builds: 3,
    build(k, box, _b, rng) {
      k.tint = 1;
      truck(k, { kind: 'artic', len: box.L * 2, width: box.W * 2, height: box.H, paint: pick(rng, [FADED.dullRed, FADED.bleachedBlue, FADED.offWhite, FADED.teal, FADED.mustard]), burnt: false });
      k.tint = 0;
      return { top: box.H, debris: FADED.bleachedBlue, lightPower: 26 };
    },
  },
  {
    id: 'transporter', name: 'car transporter', classes: ['heavy'], lanes: 1, weight: 1, builds: 1,
    build(k, box) {
      k.tint = 1;
      truck(k, { kind: 'transporter', len: box.L * 2, width: box.W * 2, height: box.H, paint: FADED.slate });
      k.tint = 0;
      return { top: box.H, debris: C.gunmetal, lightPower: 26 };
    },
  },
  // The scouts (Ed, 2026-12-10, question 567: "small digitigrade biped, open frame, cockpit pod"), in the delivery mech's
  // place at 47 to 61 and among the trucks of 37 to 46.
  { id: 'scout-heavy', name: 'scout mech', classes: ['heavy'], lanes: 1, weight: 1, builds: 3, buildName: SCOUT_BUILDS, tallness: SCOUT * 1.15, build: (k, box, b, rng) => scoutOf(k, box.H * SCOUT, b, rng) },
  { id: 'scout-truck', name: 'scout mech', classes: ['truck'], lanes: 1, weight: 1, builds: 3, buildName: SCOUT_BUILDS, tallness: SCOUT * 1.15, build: (k, box, b, rng) => scoutOf(k, box.H * SCOUT, b, rng) },
  { id: 'ovoid-heavy', name: 'egg walker scout', classes: ['heavy'], lanes: 1, weight: 1, builds: 3, buildName: SCOUT_BUILDS, tallness: SCOUT * 1.15, build: (k, box, b, rng) => ovoidOf(k, box.H * SCOUT, b, rng) },
  {
    id: 'old-tanker', name: 'leaking hydrogen tanker', classes: ['heavy'], lanes: 1, weight: 1, builds: 1,
    build(k, box, b, rng, skew) {
      const out = ladder('tanker')(k, box, b, rng, skew);
      return out;
    },
  },
  {
    id: 'tank', name: 'abandoned tank', classes: ['truck', 'heavy'], lanes: 2, weight: 1, builds: 2,
    build(k, box, b) {
      tank(k, [COLUMN / 2, 0, 0], Math.min(box.L * 2, 7.5), COLUMN + box.W * 1.6, box.H * 0.95, b ? 0.12 : -0.1, b === 1);
      return { top: box.H, debris: 0x4e5636, lightPower: 26 };
    },
  },
  {
    id: 'armoured-car', name: 'six-wheeled armoured car', classes: ['truck', 'heavy'], lanes: 2, weight: 1, builds: 2,
    build(k, box, b, rng) {
      inLivery(k, rng, Math.min(box.L * 2 * 0.9, 6.0), () => armouredCar(k, [COLUMN / 2, 0, 0], Math.min(box.L * 2 * 0.9, 6.0), COLUMN + box.W * 1.0, box.H * 0.95, b ? 0.35 : -0.3));
      return { top: box.H, debris: 0x4e5636, lightPower: 24 };
    },
  },
  {
    id: 'apc', name: 'armoured personnel carrier', classes: ['truck', 'heavy'], lanes: 2, weight: 1, builds: 1,
    build(k, box, _b, rng) {
      inLivery(k, rng, box.L * 2 * 0.9, () => apc(k, [COLUMN / 2, 0, 0], box.L * 2 * 0.9, COLUMN + box.W * 1.5, box.H * 0.95, 0.15));
      return { top: box.H, debris: 0x4e5636, lightPower: 24 };
    },
  },
  {
    id: 'jackknife', name: 'jackknifed lorry', classes: ['heavy'], lanes: 2, weight: 1, builds: 1,
    build(k, box) {
      k.tint = 1;
      // The trailer slewed across both lanes, the cab folded back against it.
      k.frame([COLUMN * 0.55, 0, box.L * 0.25], [0, 0.42, 0], 1, () => {
        truck(k, { kind: 'artic', len: box.L * 1.5, width: box.W * 2 * 0.95, height: box.H, paint: FADED.dullRed });
      });
      k.frame([-0.1, 0, -box.L * 0.6], [0, -0.9, 0], 1, () => {
        truck(k, { kind: 'box', len: 3.6, width: box.W * 1.9, height: box.H * 0.75, paint: FADED.offWhite });
      });
      k.tint = 0;
      return { top: box.H, debris: FADED.dullRed, lightPower: 30 };
    },
  },
  {
    id: 'launcher', name: 'missile launcher', classes: ['heavy'], lanes: 2, weight: 1, builds: 1,
    build(k, box, _b, rng) {
      inLivery(k, rng, box.L * 2 * 0.95, () => launcher(k, [COLUMN / 2, 0, 0], box.L * 2 * 0.95, COLUMN + box.W * 1.4, box.H * 0.95, -0.12));
      return { top: box.H, debris: 0x4e5636, lightPower: 26 };
    },
  },
  // Huge: two-lane.
  {
    id: 'scaffold', name: 'collapsed scaffolding', classes: ['huge', 'industry'], lanes: 2, weight: 1, builds: 1, tallness: 1.55,
    build(k) {
      collapsedScaffold(k, -1.1, COLUMN + 1.1, 6.0, 6.0);
      return { top: 6.0, debris: C.steel, lightPower: 40 };
    },
  },
  {
    id: 'gantry', name: 'fallen gantry', classes: ['huge', 'industry'], lanes: 2, weight: 1, builds: 1,
    build(k) {
      fallenGantry(k, -1.0, COLUMN + 1.0, 5.0, 4.5);
      return { top: 4.5, debris: C.steel, lightPower: 40 };
    },
  },
  ...LONG_DIAGONAL,
  ...TANKS,
  ...MACHINES,
];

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

/** The ladder's cylinder, reused. */
const BUILDERS_CYL = new THREE.CylinderGeometry(0.5, 0.5, 1, 12);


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
  const forced = MECH_CONCEPT ? list.find((v) => v.id.startsWith(MECH_CONCEPT)) : undefined;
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
  if (o.wall !== undefined || o.kind === 'rider') return false;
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
