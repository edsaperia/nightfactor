/**
 * The game rules. Plain data in, plain data out: no rendering, no DOM, no
 * clocks. Given the same seed and the same intents it always produces the same
 * run, so it can be tested and replayed without a browser.
 *
 * The idea: your score is a whole number, and your bikes are its prime
 * factors. One bike per different prime, side by side, one lane each. A
 * prime's power is that bike's armour. Barrels carry a prime too: a bike
 * smashes any barrel below its own prime, and is hit by anything else. A hit
 * divides the score by that bike's prime. Reaching 1 leaves no bikes: wipeout.
 * A wipeout does not end the game: a new lone 2 rides in, leaps over the
 * wreck and the run goes on, the score (the peak) kept. The speed follows the
 * number you are on, on a log scale.
 */
import { ENCOUNTER_SECONDS, GEODE_SHARE, pickEncounter, riftTakes, type BreathSetpiece, type EncounterKind, type EncounterState, type Rift } from './encounters';
import { chance, int, makeRng, rand, range, type Rng } from './rng';
import { factorise, LARGEST_PRIME, MAX_SCORE, nextPrime as nextPrimeAfter, prevPrime, primeAbove, primeAtLogShare, primeAtShare, primeIndex, type Factor } from './primes';
import { tuning as defaultTuning, type Tuning } from './tuning';
import { citySpeed } from './citySpeed';
import { diagonalOf } from './diagonal';
import { CLASS_SHAPE, classForLevel, hugeKind, hugeStackHeight, spanPrimes, titanFlanks, type SizeClass } from './sizeClasses';
import { nearPrimes, stageAt, stagedClass, tierFor, type Stage } from './stages';
import { RUNUP_CLEAR_MAX, runupClearBefore, runupLength } from './rampRunup';
import { crossingRoom, drawbridgeClear, kindAt, planCrossing, RIVER, shapeDrawbridge, type Crossing } from './crossings';
import { shutAt, PASS_SPLIT, type Footprint } from './passable';
import { CHEVRON_AFTER, CHEVRON_LEAD, inRampLanes, puzzleSpan, sidesOfSpan, spanOfSides, STRIP_METRES_PER_T, STRIP_T0 } from './shapeRows';
// (pure maths only: Hardy's Z and its zeros, no drawing)
import { zerosBetween } from '../render/stripMath';

export const STEP = 1 / 60;

/**
 * Things in the road. What a thing is tells you its prime: the ladder below
 * runs from a traffic cone (2) up through vehicles, container stacks, a crane,
 * a walker and a rocket to city spires, each taller than the last. A rider is
 * an enemy bike: it moves and changes lane. Moving traffic is a running car (tuning.carTraffic): the car class's
 * prime and hit-box, moving and changing lane as a rider does, more deliberately.
 */
export type ObstacleKind =
  | 'cone' | 'tyres' | 'barrel' | 'barrier' | 'skip' | 'car' | 'van' | 'container' | 'bus'
  | 'tanker' | 'transporter' | 'stack' | 'crane' | 'mech' | 'billboard' | 'rocket' | 'spire'
  // The size classes (tuning.sizeClasses): what stands for a prime is one of many variants of its class.
  | 'wreck' | 'carClass' | 'vanClass' | 'truck' | 'heavy' | 'pillar'
  // The big machines (tuning.bigMachines): heavy industry (67 to 97, alongside the huge ladder), war machines, titans.
  | 'industry' | 'war' | 'titan'
  // From 211, sharing the huge band with the spires (tuning.hugeVehicles): the colossi, vehicles and machines on the titans' box.
  | 'colossus'
  // Hyperspace (tuning.hyperspace): a singularity, unsmashable, with no number.
  | 'pole'
  | 'rider'
  // A running car of the car class (tuning.carTraffic): moves like a rider.
  | 'traffic';

/** The kinds of the old ladder (each one model), as against the size classes' (many variants each). */
export type LadderKind = Exclude<ObstacleKind, 'pole' | 'rider' | 'traffic' | 'wreck' | 'carClass' | 'vanClass' | 'truck' | 'heavy' | 'pillar' | 'industry' | 'war' | 'titan' | 'colossus'>;

/** Smallest prime first: 2 is a cone, 3 a stack of tyres, 5 a barrel ... 61 a rocket. */
export const OBSTACLE_LADDER: ObstacleKind[] = [
  'cone', 'tyres', 'barrel', 'barrier', 'skip', 'car', 'van', 'container', 'bus',
  'tanker', 'transporter', 'stack', 'stack', 'crane', 'mech', 'billboard', 'stack', 'rocket',
];

/** Size of each kind, metres: half length along the road, half width, and height. */
/** Everything on the road is built this much larger than its listed shape (enemy riders excepted). */
export const OBSTACLE_SCALE = 1.25;

export const OBSTACLE_SHAPE: Record<ObstacleKind, { halfLength: number; halfWidth: number; height: number }> = {
  cone: { halfLength: 0.25, halfWidth: 0.25, height: 0.7 },
  tyres: { halfLength: 0.4, halfWidth: 0.4, height: 0.75 },
  barrel: { halfLength: 0.45, halfWidth: 0.45, height: 1.05 },
  barrier: { halfLength: 0.4, halfWidth: 0.85, height: 1.1 },
  skip: { halfLength: 1.1, halfWidth: 0.85, height: 1.3 },
  car: { halfLength: 1.7, halfWidth: 0.7, height: 1.35 },
  van: { halfLength: 2.2, halfWidth: 0.9, height: 2.0 },
  container: { halfLength: 3.05, halfWidth: 1.1, height: 2.5 },
  bus: { halfLength: 4.25, halfWidth: 1.05, height: 2.9 },
  tanker: { halfLength: 5.5, halfWidth: 1.1, height: 3.6 },
  transporter: { halfLength: 7.0, halfWidth: 1.1, height: 4.4 },
  stack: { halfLength: 3.05, halfWidth: 1.1, height: 5.0 },
  crane: { halfLength: 5.0, halfWidth: 1.1, height: 8.5 },
  mech: { halfLength: 1.6, halfWidth: 1.1, height: 10.5 },
  billboard: { halfLength: 1.0, halfWidth: 1.1, height: 11.5 },
  rocket: { halfLength: 5.5, halfWidth: 1.1, height: 16 },
  spire: { halfLength: 1.6, halfWidth: 1.1, height: 20 },
  wreck: CLASS_SHAPE.wreck,
  carClass: CLASS_SHAPE.car,
  vanClass: CLASS_SHAPE.van,
  truck: CLASS_SHAPE.truck,
  heavy: CLASS_SHAPE.heavy,
  pillar: { halfLength: 1.0, halfWidth: 1.1, height: 4.0 },
  industry: CLASS_SHAPE.industry,
  war: CLASS_SHAPE.war,
  titan: CLASS_SHAPE.titan,
  colossus: CLASS_SHAPE.colossus,
  rider: { halfLength: 0.95, halfWidth: 0.3, height: 1.5 },
  traffic: CLASS_SHAPE.car,
  pole: { halfLength: 0.6, halfWidth: 0.85, height: 9 },
};

/** The kind of each size class below the huge ones (tiny, wreck and small keep the old ladder's names and boxes). */
const CLASS_KIND: Record<Exclude<SizeClass, 'huge'>, ObstacleKind> = {
  cone: 'cone', tyres: 'tyres', barrel: 'barrel', wreck: 'wreck', skip: 'skip', car: 'carClass', van: 'vanClass', truck: 'truck', heavy: 'heavy',
  industry: 'industry', war: 'war', titan: 'titan', colossus: 'colossus',
};

/**
 * The object that stands for a prime. With the size classes (the game's), the prime's class; from 67
 * the huge ladder: an overpass pillar, freight-pod stacks, the crane, the billboard, the rocket, then
 * ever-taller spires. Without them, the old ladder, past whose end it is spires.
 */
export function kindForLevel(level: number, t: Tuning = defaultTuning): ObstacleKind {
  if (t.sizeClasses) {
    const cls = classForLevel(level, bigMachines(t));
    // 67 to 97 is the huge ladder's unless the rules make it a machine (machineKind): its shape is the default.
    return cls === 'huge' || cls === 'industry' ? hugeKind(level) : CLASS_KIND[cls];
  }
  return OBSTACLE_LADDER[primeIndex(level)] ?? 'spire';
}

/** How many containers high the stack for a prime is (old ladder 37: two, 41: three, 59: five; classes 71, 73, 89). */
export function stackHeight(level: number, t: Tuning = defaultTuning): number {
  if (t.sizeClasses) return hugeStackHeight(level);
  const idx = primeIndex(level);
  return idx >= 16 ? 5 : idx >= 12 ? 3 : 2;
}

/**
 * How tall the thing for a prime stands, metres. On the old ladder always more than the prime before;
 * with the size classes each class stands taller than the class below (primes of a class share it).
 */
export function obstacleHeight(level: number, t: Tuning = defaultTuning): number {
  const kind = kindForLevel(level, t);
  if (t.sizeClasses) {
    const cls = classForLevel(level, bigMachines(t));
    if (cls !== 'huge' && cls !== 'industry') return CLASS_SHAPE[cls].height;
  }
  if (kind === 'stack') return stackHeight(level, t) * 2.5;
  // Spires keep growing, more and more slowly, toward 55 m.
  if (kind === 'spire') {
    const first = t.sizeClasses ? primeIndex(101) : OBSTACLE_LADDER.length;
    return 20 + 35 * (1 - Math.exp(-(primeIndex(level) - first) / 16));
  }
  return OBSTACLE_SHAPE[kind].height;
}

/** Whether the big machines are on (they belong to the size classes). */
export function bigMachines(t: Tuning): boolean {
  return t.bigMachines && t.sizeClasses;
}

/** The big machines' kinds: heavy industry, war machines, titans, and the huge band's colossi. */
export function isMachine(kind: ObstacleKind): boolean {
  return kind === 'industry' || kind === 'war' || kind === 'titan' || kind === 'colossus';
}

/**
 * The kind of a thing placed in a row (tuning.bigMachines): from 67 to 97 a heavy industrial machine
 * `industryShare` of the time, decided by a hash of the seed, row and lane (no random number drawn, so the
 * rest of a seeded run is unchanged); otherwise the kind for its prime.
 */
export function machineKind(s: SimState, t: Tuning, level: number, row: number, lane: number): ObstacleKind {
  const kind = kindForLevel(level, t);
  if (!bigMachines(t)) return kind;
  const cls = classForLevel(level, true);
  // From 211 (Ed, 2026-12-08, question 491): a vehicle or machine `hugeVehicles` of the time (every time since Ed ditched
  // the spires the same day), a spire the rest.
  if (cls === 'huge') return t.hugeVehicles > 0 && hash3(s.seed, row, lane ^ 0x6b2d) % 1000 < t.hugeVehicles * 1000 ? 'colossus' : kind;
  if (cls !== 'industry') return kind;
  return hash3(s.seed, row, lane ^ 0x1d57) % 1000 < t.industryShare * 1000 ? 'industry' : kind;
}

/** The class a thing on the road is drawn and boxed as: the one tuning.stages chose for it, or its prime's (as before). */
export function classOf(o: { level: number; cls?: SizeClass }, t: Tuning = defaultTuning): SizeClass {
  return o.cls ?? classForLevel(o.level, bigMachines(t));
}

/** The kind of thing a class is drawn as when tuning.stages chose the class (the big machines' and colossi's own kinds). */
export function kindForClass(cls: SizeClass): ObstacleKind {
  return cls === 'huge' ? 'colossus' : CLASS_KIND[cls];
}

/**
 * The stage and drawn class of a thing of prime `level` placed in `row`, `lane` while the number is n (tuning.stages;
 * src/sim/stages.ts): by hash, so no random number is drawn.
 */
export function stageClassFor(s: SimState, t: Tuning, level: number, n: number, row: number, lane: number): { stage: Stage; cls: SizeClass } {
  const h1 = (hash3(s.seed, row, lane ^ 0x57a9e) % 100000) / 100000;
  const h2 = (hash3(s.seed, row, lane ^ 0x3c1a5) % 100000) / 100000;
  const stage = stageAt(n, t, h1);
  const bandTop = primeAbove(Math.max(2, n), Math.max(1, t.overLevelReach) - 1);
  return { stage, cls: stagedClass(stage, tierFor(level, Math.max(2, n), bandTop, t), h2) };
}

/** The state moving traffic's random numbers start from, for a seed (replay checks ask whether it has drawn any). */
export function trafficSeed(seed: number): number {
  return (seed ^ 0x2c4f6a3) >>> 0;
}

/** Whether a thing moves along the road and changes lane: an enemy rider, or a running car (tuning.carTraffic). */
export function moves(o: { kind: ObstacleKind }): boolean {
  return o.kind === 'rider' || o.kind === 'traffic';
}

/**
 * Moving traffic (tuning.carTraffic): a thing of the car class becomes a running car `carTraffic` of the time, decided
 * by a hash of the seed, row and lane (no random number drawn, so the rest of a seeded run is unchanged); anything else
 * keeps its kind.
 */
export function trafficKind(s: SimState, t: Tuning, kind: ObstacleKind, row: number, lane: number): ObstacleKind {
  if (kind !== 'carClass' || !(t.carTraffic > 0)) return kind;
  return hash3(s.seed, row, lane ^ 0x7a3f) % 1000 < t.carTraffic * 1000 ? 'traffic' : kind;
}

/** How far a thing's hit-box reaches along the road from its centre, metres (as `collide` measures it). */
export function reachOf(kind: ObstacleKind): number {
  return OBSTACLE_SHAPE[kind].halfLength * (kind === 'rider' ? 1 : OBSTACLE_SCALE);
}

/**
 * A stretch of road: from distance d onward it covers lanes left..right
 * inclusive, at a given level (0 = the ground, 1 and 2 = elevated). Where the
 * level differs from the stretch before, the road ramps up or down just
 * after d.
 */
export interface RoadSegment {
  d: number;
  left: number;
  right: number;
  level: number;
}

/** Roads run at ground level or on one of this many levels above it. */
export const TOP_LEVEL = 2;

/**
 * A fork coming up. At distance d the road divides between lane `boundary`
 * and the lane to its right. Whichever side the lead bike is on, that branch
 * becomes the road; it runs on alone as far as joinD, where it merges with
 * another road. What it merges with depends on the branch taken.
 */
export interface Fork {
  d: number;
  joinD: number;
  /** the road as it arrives at the fork */
  left: number;
  right: number;
  /** last lane of the left-hand branch */
  boundary: number;
  /** the level the road is on as it arrives */
  level: number;
  /** one branch is a ramp to another level; the other carries straight on */
  ramp: 'left' | 'right';
  rampTo: number;
  /** for each branch: which side the other road joins from, and how many lanes it brings */
  joins: { left: RoadJoin; right: RoadJoin };
  /** the branch taken is the lead bike's, not the majority's (tuning.forkMajority off: the rule before question 523) */
  byLead?: boolean;
  /** the branch taken is the side leaving the larger number, not the majority's (tuning.forkLarger; question 604) */
  byLarger?: boolean;
  /**
   * A split in the strip with arches: its merges come in from either side whatever room the corridor has, and when it
   * is taken the corridor is moved to lie round the road it makes (rebaseCorridor; Ed, 2026-12-11).
   */
  free?: boolean;
  /**
   * The joining road of the branch not taken, where it comes in on the side of yours, is your branch coming back, with
   * your branch's lanes (rules 30, tuning.joinsFromBranch; forkSideRoads). Set when a city fork is planned.
   */
  joinsFromBranch?: boolean;
  /** hyperspace's encounter this split begins (rules 31, tuning.encounters): what its straight holds (laid as it is taken) */
  enc?: EncounterKind;
}
export interface RoadJoin {
  side: -1 | 1;
  lanes: number;
}

/**
 * A road that is not the one you are on, for drawing: the branch you did not
 * take climbing away after a fork ('split'), or the road coming down to merge
 * with yours ('join'). `side` is which side of your road it is on.
 */
export interface AuxRoad {
  kind: 'split' | 'join';
  d: number;
  left: number;
  right: number;
  side: -1 | 1;
  /** the level it starts on, and the level it ends up on (a branch may ramp; a joining road is level) */
  fromLevel: number;
  level: number;
  /** a branch only: where its own joining road merges into it, and the lanes it has from there on */
  joined?: { d: number; left: number; right: number };
  /** a joining road only: the fork it belongs to, and the level the road arrived on there */
  fork?: { d: number; level: number };
}

export interface Obstacle {
  id: number;
  kind: ObstacleKind;
  /** which row it arrived in */
  row: number;
  /** lane it is in; fractional while a rider (or a running car) changes lane */
  lane: number;
  /** distance along the road, metres */
  d: number;
  /** its prime */
  level: number;
  /** how big a bang it makes: grows with the prime */
  size: number;
  passed: boolean;
  /** riders and running cars only: speed along the road, m/s, and what it is aiming for */
  v: number;
  targetV: number;
  /** riders and running cars only: lane it is heading for */
  targetLane: number;
  /** riders and running cars only: seconds of indicator left before it starts to move across */
  signal: number;
  /** riders and running cars only: seconds until it next decides what to do */
  think: number;
  /**
   * the class it is drawn as, and boxed as, when tuning.stages chose it (src/sim/stages.ts): by the stage and by how its
   * prime compares with your number, not by the prime's value. Absent: the class of its prime (classOf).
   */
  cls?: SizeClass;
  /** the stage it was placed in, with tuning.stages (the drawing picks the stage's variants of its class) */
  stage?: Stage;
  /** running cars only, while crossing to targetLane: the lane it left, and how far through the change it is (0 to 1) */
  from?: number;
  cross?: number;
  /**
   * With arches, below the transition (tuning.starfieldAt): a pole planted as a crystal tree, and how far the number had
   * come towards the transition when it was (0 to 1, on the number's scale from hyperspace's entry), which its look
   * follows. To the rules it is a pole: its trunk is what hits.
   */
  tree?: number;
  /** part of a smash wall: that wall's id */
  wall?: number;
  /** one column of a two-lane piece: the other column's id and lane (the lower lane draws the piece) */
  pair?: number;
  pairLane?: number;
  /**
   * one lane of a piece across three or more lanes: a three-lane titan (tuning.bigMachines), or a long vehicle lying
   * across three or four (tuning.wideVehicles): the ids of its lanes, left to right, and their lanes (the leftmost
   * draws the piece). Each lane keeps its own prime and is judged on its own.
   */
  trio?: number[];
  trioLanes?: number[];
  /**
   * one lane of a long vehicle on a diagonal across its lanes (a pair, tuning.diagonalPairs, or across three or four,
   * tuning.wideVehicles; Ed, 2026-12-10, question 566): which way it lies, 1 with its right end the nearer to the bikes,
   * -1 its left. Each lane stands at its own distance along the road, where the vehicle crosses it (diagonal.ts).
   */
  slant?: 1 | -1;
  /**
   * one of the two outer lanes of a titan arch (tuning.titanArches): its middle lane (`trioLanes[1]`) is the
   * passage, open in the rules; the middle's id in `trio` is never an obstacle. Each outer lane is judged as a
   * one-lane obstacle, reaching no further toward the passage.
   */
  arch?: true;
  /**
   * A rider's or running car's stop (tuning.passable, passWayCap): where along the road it must stop short of, so as never
   * to shut the road, as worked out for lanes `wayLanes`, good until `wayAt` (seconds); then, or on a change of lane,
   * looked at again.
   */
  wayStop?: number;
  wayAt?: number;
  wayLanes?: number;
  /**
   * one lane of a giant mech (tuning.mechGiants): how many lanes it spans, 3 (a one-lane foot either side, the middle
   * open), 4 (two two-lane feet) or 5 (two two-lane feet, the middle open). `trio` and `trioLanes` hold every lane it
   * spans, its open middle's id too (never an obstacle, as an arch's); each foot lane may carry a `foot` of its own.
   */
  giant?: 3 | 4 | 5;
  /**
   * one lane of a walking mech (tuning.mechWalk): which way it walks (1 away from the bikes, -1 toward them) and where
   * it stood when placed (it walks at most mechWalkReach from there, and halts at its foot's distance). The same on
   * every lane of the piece.
   */
  walk?: { dir: 1 | -1; from: number };
  /** a giant mech's lanes: what its feet do, for the drawing, 3 × the left foot's + the right's (0 stays, 1 stomps, 2 lifts) */
  gait?: number;
  /**
   * one lane of a two-lane mech whose foot moves as the bikes come (tuning.mechStomp, mechLift): which lane the foot is
   * in, whether it stomps down (that lane open until then) or lifts (that lane solid until then), and whether it has
   * moved yet. The same object on both lanes of the piece.
   */
  foot?: Foot;
  /** a fighting pair placed on purpose (tuning.duelPairs): the id of the machine it fights (drawing: duels.ts) */
  duel?: number;
  /**
   * a fighting pair's road half whose opponent stands at the roadside (tuning.duelBeside, rules 28): which side, -1 left
   * or 1 right. Drawing only (roadside.ts gives it its opponent there); nothing else of the pair is on the road.
   */
  duelBeside?: -1 | 1;
  /**
   * a standing two-lane mech made from a lone one-lane titan or heavy-industry machine (tuning.mechPairs; Ed, 2026-12-10,
   * question 595): never walks, no foot moves
   */
  stands?: true;
  /**
   * one of the two outer lanes of a three-lane mech (tuning.mechLanes, mechArches; Ed, 2026-12-12, questions 607 and
   * 608): an arch (`arch`), a foot in each outer lane and its middle lane open; the drawing makes it a mech
   */
  mech?: true;
  /** an extra from the big tiers below 200 (tuning.bigVariety), on top of the row's usual obstacles */
  variety?: true;
  /** the puzzle field: one of this jump's awkward poles (its ramp's id; puzzlePoles) */
  guide?: number;
  /**
   * with arches: a thing of the city's standing (or riding) where the strip's ribbon already is, from archEntryClear
   * before the strip's start on: it meets nothing and is faded away (Ed, 2026-12-12)
   */
  ghost?: true;
  /**
   * one thing of a column (tuning.coneEvery): the column's id, what it is a column of, its lane's place in the column (0
   * or 1), and its place along that lane (0 the nearest)
   */
  cone?: { col: number; of: ColumnKind; k: number; i: number };
}

/**
 * What a column is of (Ed, 2026-12-10): traffic cones, a traffic jam (cars, vans and buses nose to tail) or a tank
 * platoon (battle tanks, and scout tanks among them). Cones carry 2; a jam's and a platoon's pieces their class's own primes, by the column's dice.
 */
export type ColumnKind = 'cones' | 'jam' | 'platoon' | 'market';

/**
 * A market (tuning.marketEvery; Ed, 2026-12-10, question 597, "It should go right across the street, with multiple
 * blocks, and left-right gaps as well (an irregular grid)", and "it's a size check, like a row - you can make it in
 * irregular rows and blocks with empty lanes, little squares, etc, no need to have gaps"): stalls across the whole road
 * on its bottom level, `rows` rows `pitch` metres apart, laid as an irregular field of blocks (`grid`, a row's stalls by
 * lane from `left`). Every row leaves at least one lane open, as any row does. Every stall carries 2 (the small class's
 * kind and box, a skip's). Its stalls (`pieces`, in order along the road) are placed as the road ahead comes within
 * spawnAhead (`placed`); no row stands from `quietFrom` to `clearTo`; riders and running cars stop short of `stopAt`. A
 * stall is tagged as a column's piece (`cone`, of 'market', its column the market's id made negative, `i` its row) for
 * the drawing.
 */
export interface Market {
  id: number;
  from: number;
  to: number;
  pitch: number;
  rows: number;
  left: number;
  right: number;
  grid: boolean[][];
  pieces: { d: number; lane: number; i: number }[];
  quietFrom: number;
  stopAt: number;
  clearTo: number;
  placed: number;
}

/** One thing of a column, planned: where along the road, its lane's place in the column, its place along that lane, its drawn class, its prime. */
export interface ColumnPiece {
  d: number;
  k: number;
  i: number;
  cls: SizeClass;
  level: number;
}

/** The primes of a size class below the huge things (a jam's or a platoon's pieces carry one of their class's). */
const CLASS_PRIMES = new Map<SizeClass, number[]>();
export function classPrimes(cls: SizeClass): number[] {
  let list = CLASS_PRIMES.get(cls);
  if (!list) {
    list = [];
    for (let p = 2; p < 67; p = nextPrimeAfter(p)) if (classForLevel(p, false) === cls) list.push(p);
    CLASS_PRIMES.set(cls, list);
  }
  return list;
}

/**
 * A column (tuning.coneEvery; Ed, 2026-12-10): a long line of things down one lane, or two side by side, to plough
 * through: cones `gap` metres apart (a second lane's half a gap further on, so a pack across both lanes ploughs them in
 * turn), or vehicles or tanks nose to tail. Every piece is planned at once (`pieces`, in order along the road), from
 * `from` to `to`; the rows alongside it, from `from` to `clearTo`, keep out of its lanes and leave another lane open.
 * Its pieces are placed as the road ahead comes within spawnAhead (`placed` so far).
 */
export interface ConeColumn {
  id: number;
  of: ColumnKind;
  lanes: number[];
  from: number;
  to: number;
  gap: number;
  pieces: ColumnPiece[];
  clearTo: number;
  placed: number;
}

/** The ids of a three-lane titan's lanes that stand on the road: all three, or an arch's outer two. */
/** A moving foot (Obstacle.foot). */
export interface Foot {
  kind: 'stomp' | 'lift';
  lane: number;
  done: boolean;
}

/** Is this lane of a piece open in the rules right now: a raised foot not yet stomped, or one lifted? */
/**
 * Is this lane of a piece open when the bikes meet it (its foot moves at footDistance, before they get there): a lifting
 * foot, whether it has lifted yet or not; never a stomping one (tuning.wayFeet).
 */
export function footOpenWhenMet(o: Pick<Obstacle, 'foot' | 'lane'>): boolean {
  const f = o.foot;
  return !!f && f.lane === o.lane && f.kind === 'lift';
}

export function footOpen(o: Pick<Obstacle, 'foot' | 'lane'>): boolean {
  const f = o.foot;
  return !!f && f.lane === o.lane && (f.kind === 'stomp' ? !f.done : f.done);
}

/**
 * How far ahead of the bikes a foot moves (metres): `footLead` seconds at their speed, but never further than
 * `footReach` of `spawnAhead`, so it is seen before it moves. At 30 m/s 45 m, at 65 m/s 98 m, at 150 m/s 224 m.
 */
export function footDistance(speed: number, t: Tuning = defaultTuning): number {
  return Math.min(Math.max(speed, t.startSpeed) * t.footLead, t.spawnAhead * t.footReach);
}

export function trioParts(o: Obstacle): number[] {
  if (!o.trio) return [];
  const open = passageOf(o);
  return o.trioLanes && open !== undefined ? o.trio.filter((_, i) => o.trioLanes![i] !== open) : [...o.trio];
}

/** The open lane under a piece, if it has one: a titan arch's middle, or a three- or five-lane giant mech's. */
export function passageOf(o: Pick<Obstacle, 'arch' | 'giant' | 'trioLanes'>): number | undefined {
  if (!o.trioLanes) return undefined;
  if (o.arch || o.giant === 3) return o.trioLanes[1];
  return o.giant === 5 ? o.trioLanes[2] : undefined;
}

/** A giant mech's feet, left to right: the lanes under each, and what each does (stays, stomps or lifts). */
export function giantFeet(giant: 3 | 4 | 5, lanes: readonly number[]): number[][] {
  return giant === 3 ? [[lanes[0]], [lanes[2]]] : giant === 4 ? [[lanes[0], lanes[1]], [lanes[2], lanes[3]]] : [[lanes[0], lanes[1]], [lanes[3], lanes[4]]];
}

/** How big a bang something of a given prime makes: 2 is slight, large primes are huge. */
export function sizeForLevel(level: number): number {
  return 0.6 + 0.17 * Math.min(12, primeIndex(level));
}

/**
 * One bike of the formation (one lane): the number it carries and how many riders share it (a
 * prime's power is a pack). Normally these are exactly the prime factors of the score. A bike that
 * has gone over a jump ramp carries one more than before, and keeps it until the next swipe
 * re-factorises the score; `jumpedFrom` is the prime it was before its first jump (whose machine it
 * still rides), and `air` the seconds it has left in the air.
 */
export interface Bike extends Factor {
  jumpedFrom?: number;
  air?: number;
}

/** A jump ramp standing in one lane of the road, d metres along. */
export interface Ramp {
  id: number;
  lane: number;
  /** where its lip is, metres along the road (its foot is RAMP_LENGTH before) */
  d: number;
  /**
   * metres of run-up painted before its foot, fixed by the rules when the ramp is stood and kept clear of
   * obstacles (tuning.rampRunupClear); 0 with that off, when the drawing fixes it as it comes into view
   */
  runup: number;
  /** the bikes have gone past it */
  passed: boolean;
  /**
   * a ring row (tuning.hyperspaceRings): in hyperspace the ramp is a row of glowing rings round its lane instead, ending
   * at `d`; riding through gives the same +1 with no flight. Follows the strip (ringsFollowStrip) until the bikes reach it.
   */
  ring?: boolean;
  /**
   * The puzzle field (tuning.hyperspacePuzzle): a ring row's shape, as its sides (0 a circle; shapeRows.ts puzzleSpan, never one of the last two sizes scored), and
   * how many neighbouring lanes it spans, from `lane` rightwards (2 a circle, 3 to 6 a polygon's sides). Set while it
   * is a ring row in the puzzle field; absent otherwise (one lane, and the drawing picks the shape from the id).
   */
  sides?: number;
  span?: number;
  /** the puzzle field: metres a second the phrase round it is timed at (the speed when it was sized) */
  pace?: number;
  /** the puzzle field: its phrase has had its chance of a pole in a narrow formation's lanes (puzzleNarrowPole) */
  pressed?: boolean;
  /** an arch over a fork's wider branch in the strip (tuning.hyperspaceArches): a shape row drawn as a half gate of light */
  arch?: boolean;
}

/**
 * A smash wall: a row that fills every lane of the road with one small prime. Only a formation
 * whose every bike is bigger than that prime breaks it cleanly.
 */
export interface Wall {
  id: number;
  /** distance along the road, metres */
  d: number;
  /** the prime every part of it carries */
  prime: number;
  /** the lanes it spans, inclusive: the whole road there */
  left: number;
  right: number;
  /** how many of its parts your bikes have smashed, and how many hit you */
  smashed: number;
  hits: number;
  /** the bikes have met it (or gone past it) */
  done: boolean;
  /** a mixed wall: the gate, the lanes that carry its prime; the others are big pieces of ordinary primes */
  gate?: { left: number; right: number };
  /**
   * a mixed row (tuning.mixedRows): each lane's own small prime, left to right from `left` (2, 3 and 5 all
   * present); `prime` is then the biggest of them
   */
  primes?: number[];
}

export interface SimState {
  seed: number;
  rng: Rng;
  time: number;
  /** distance travelled, metres */
  dist: number;
  speed: number;

  score: number;
  /** highest score reached this run */
  peak: number;
  /**
   * The bikes, lead first: the prime factors of the score, largest first, except that a bike that
   * has jumped a ramp carries one more until the next swipe. The score is always their product.
   */
  factors: Bike[];
  /** lane of the lead (largest) bike; the lane it is heading for */
  lead: number;
  /** where the lead bike actually is, in lanes (fractional while moving) */
  leadX: number;
  /** which side the other bikes line up on: 1 = to the right of the lead */
  facing: -1 | 1;
  /** seconds until the score can change again */
  cooldown: number;
  /** a score change asked for during the cooldown, applied when it ends */
  queued: ShiftIntent | null;

  /** where the bikes are now, the road covers lanes roadLeft..roadRight inclusive */
  roadLeft: number;
  roadRight: number;
  /** The road you are on, ahead and just behind, as stretches of fixed width. */
  road: RoadSegment[];
  /** the next fork, until you reach it */
  fork: Fork | null;
  /** where the fork after that will be */
  nextForkD: number;
  /** distance from the next merge to the fork after it, chosen when the fork is planned */
  forkGap: number;
  /** branches not taken and roads merging in: scenery, kept while in view */
  aux: AuxRoad[];
  /** things left on a branch you did not take: drawn, but they can't touch you */
  offRoad: Obstacle[];
  /** lanes never go outside this range, however the road changes */
  corridorLeft: number;
  corridorRight: number;

  /** values from the previous step, for smooth drawing between steps */
  prevDist: number;
  prevLeadX: number;

  obstacles: Obstacle[];
  /** jump ramps ahead (and just behind), where the next one may go, and their own random numbers */
  ramps: Ramp[];
  nextRampD: number;
  rampRng: Rng;
  rampCount: number;
  /** the puzzle field: the sizes (lanes) of the last two rows scored, oldest first (tuning.hyperspacePuzzle; absent off) */
  puzzleRecent?: number[];
  /** the puzzle field's widths in order (tuning.puzzleCycle): which of them is due */
  puzzleCycleAt?: number;
  /** the puzzle field: how far along the road the zeros of ζ have been looked for (a pole at each; absent off) */
  puzzleZerosTo?: number;
  /** the puzzle field: lanes a second the formation is sliding at, held until it reaches its lane (absent otherwise) */
  slide?: number;
  /** stretches of road where no ramp may stand: a fork's approach to just past its merge */
  noRamp: { from: number; to: number }[];
  /** smash walls ahead (and just behind), the row the next one is due at, how many so far, and their own random numbers */
  walls: Wall[];
  nextWallRow: number;
  wallCount: number;
  wallRng: Rng;
  /** the big variety below 200 (tuning.bigVariety): its own random numbers, so with it off a seeded run is unchanged */
  varietyRng: Rng;
  /** moving traffic (tuning.carTraffic): its own random numbers, so with it off a seeded run is unchanged */
  trafficRng: Rng;
  /** hyperspace's lane events (tuning.hyperspaceLanes): their own numbers, so the rest of a seeded run is untouched */
  laneRng: Rng;
  /** where the next lane may grow or leave, in hyperspace */
  nextLaneD: number;
  /** stretches of road where no wall may stand: a fork's approach to past its merge */
  noWall: { from: number; to: number }[];
  nextRowD: number;
  rows: number;
  nextId: number;
  alive: boolean;
  /** while wiped out: seconds until a new 2 rides in (0 otherwise) */
  respawnIn: number;
  /** seconds left of the new 2's leap over the wreck (0 otherwise) */
  leap: number;
  /** how many times a new 2 has ridden in this run */
  respawns: number;
  /** how much of a mixed smash wall is owed (tuning.mixedWallShare a wall; one placed pays one off) */
  mixedOwed: number;
  /** how much of a mixed smash row is owed (tuning.mixedRowShare a one-prime wall; one placed pays one off) */
  mixedRowOwed: number;
  /** where the clear road after the last respawn ends (no big machine's hit-box reaches back into it) */
  clearRoadTo: number;
  /** in hyperspace (scattered poles): the open corridor's left lane on the road the last stretch filled, and that road's lanes; null when unknown */
  poleGap: { lane: number; left: number; right: number } | null;
  /**
   * Hyperspace (tuning.hyperspace): the stretches of road it covers, in order, each from `from` to
   * `to` metres (to is Infinity until its end is placed). `wipe`: ended by a wipeout, where the bikes crashed.
   */
  hyperspace: Stretch[];
  /** with arches: the width of the last arch scored; no arch of that width is made until another width is scored */
  archScored?: number;
  /** hyperspace's encounters (rules 31, tuning.encounters): the sequence so far (encounters.ts) */
  enc?: EncounterState;
  /** the rifts laid ahead (and just behind), and the breathers' calm straights, each with its setpiece */
  rifts?: Rift[];
  breathers?: { d0: number; d1: number; setpiece: BreathSetpiece }[];
  /** rules 31: each encounter's stretch, for its scenery (a gauntlet's forest, a rift's canyon) and the snake's trees (only a straight's) */
  encSpans?: { kind: EncounterKind; d0: number; d1: number }[];
  /** with arches: the strip's poles' snake (snakePoles): where the next stands, its place round the wave, and where its drifts began */
  snake?: { d: number; phase: number; rate0: number; wave0: number; beat?: number };
  /**
   * with arches, below the transition: every crystal tree the snake has planted ahead, in a lane (its pole's id) or
   * beside the road (scenery only, drawn and never hit): look only, never read by the rules
   */
  plantings?: Planting[];
  /**
   * River crossings ahead (and a little behind), planned from the road as each stretch between a merge and the
   * next fork becomes known (planCrossings; src/sim/crossings.ts). The drawing draws them; the rules place
   * nothing on an open drawbridge's bascule. `crossingSeen`: the stretches already planned (by their start).
   */
  crossings: Crossing[];
  crossingSeen: number[];
  /**
   * The ending (Ed, 2026-12-08): the number has reached the ceiling, MAX_SCORE (or, with tuning.provedOn 'pushed', has
   * pushed against it), and the Riemann hypothesis is proved. From that step on the run is over: no input is taken and
   * nothing more happens to the bikes (no hit, no jump, no squeeze); they ride on while the ending plays, and the game
   * starts a fresh run after it (src/ending.ts, src/main.ts).
   */
  proved: boolean;
  /** cone columns (tuning.coneEvery): the column being placed, if any; how many so far; when (in `time`) the next may come */
  cones: ConeColumn | null;
  /** markets (tuning.marketEvery): the one planned or being ridden, if any; how many so far; when (in `time`) the next may come */
  market: Market | null;
  marketCount: number;
  nextMarketT: number;
  coneCount: number;
  nextConeT: number;
}

/** A crystal tree the snake planted (SimState.plantings): where, across in lanes (fractional beside the road), and its look. */
export interface Planting {
  id: number;
  d: number;
  /** across, in lanes (the road's own numbering, carrying on beyond its edges) */
  x: number;
  /** how far the number had come when it was planted: 0 at hyperspace's entry, 1 at the transition, 2 at the ceiling */
  p: number;
  /** on the ribbon: its trunk's poles' ids, one a lane (Ed: a thick trunk is several lanes wide) */
  poles?: number[];
  /** its trunk's width in lanes, on the ribbon or off it (off it, kept clear of the ribbon's lanes: treeClear) */
  lanes?: number;
  /** past a split not yet taken: the half it stands beside */
  half?: 'left' | 'right';
  /** beside the half not taken: that split's distance; it stays where it was planted, carried up that branch as it bends away */
  away?: number;
}

/** A stretch of the critical strip. */
export interface Stretch {
  from: number;
  to: number;
  wipe?: boolean;
  /** the puzzle field: no poles and no jump's chevrons before here (tuning.puzzleQuietSeconds) */
  quietTo?: number;
  /** the puzzle field: the road has been grown over its quiet start (widenForPuzzle) */
  widened?: boolean;
  /** with arches: from here to the end the strip is calm, no poles and no fork (tuning.archExitCalmSeconds) */
  calmFrom?: number;
}

/** A pole's level: above any number, so nothing smashes it. */
export const POLE_LEVEL = Infinity;

/**
 * Move the corridor (the lanes the city's road keeps within) to lie round a road, as near its middle as whole lanes
 * allow, its width unchanged. The corridor is only numbers to the rules; the drawing slides the city's frame across
 * to it while the city is out of sight (view.ts laneShift).
 */
function rebaseCorridor(s: SimState, r: { left: number; right: number }): void {
  // (a road wider than the corridor, as the strip's may be with arches, overhangs it evenly)
  const room = s.corridorRight - s.corridorLeft + 1;
  const left = r.left - Math.floor((room - (r.right - r.left + 1)) / 2);
  s.corridorLeft = left;
  s.corridorRight = left + room - 1;
}

/**
 * With arches, the strip's calm exit takes the road back to the city's width (Ed, 2026-12-11: "pull the outer hyperspace
 * lanes in and shunt the bikers towards the middle during the leaving hyperspace transition"): each lane the road has
 * outside the corridor closes in turn, from the edges, evenly over the first four fifths of the calm stretch, as the
 * calm entry opened them. The formation is pushed in as at any narrowing (fitToRoad). Called once the end is placed and
 * no split is still to be taken.
 */
function closeForExit(s: SimState, x: Stretch): void {
  const from = x.calmFrom!;
  const at = roadAt(s, from);
  let nl = Math.max(0, s.corridorLeft - at.left);
  let nr = Math.max(0, at.right - s.corridorRight);
  const n = nl + nr;
  if (!n || s.road.some((r) => r.d > from)) return;
  const span = (x.to - from) * 0.8;
  let { left, right } = at;
  for (let i = 0; i < n; i++) {
    if (nl > 0 && (nl >= nr)) { left++; nl--; } else { right--; nr--; }
    s.road.push({ ...at, d: from + ((i + 0.5) / n) * span, left, right });
  }
}

/**
 * From d on, the road goes back within the city's corridor (hyperspace may have widened it past it, to
 * hyperspaceMaxLanes): a stretch starting at d, as the road there but no wider than the corridor, and every later stretch
 * held within it too. Where hyperspace ends, and at a wipeout. Nothing changes if the road is within it already.
 */
function narrowToCity(s: SimState, d: number): void {
  // (a free split still ahead settles the corridor itself when it is taken: takeFork)
  if (s.fork?.free) return;
  const within = (r: RoadSegment) => r.left >= s.corridorLeft && r.right <= s.corridorRight;
  const at = roadAt(s, d);
  const later = s.road.filter((r) => r.d > d);
  if (within(at) && later.every(within)) return;
  const clamp = (r: RoadSegment): RoadSegment => {
    if (r.left >= s.corridorLeft && r.right <= s.corridorRight) return r;
    // As many lanes as fit (lanes grown at one edge in hyperspace can leave a road mostly outside the room: it slides
    // back in rather than being cut down to a sliver), never fewer than minLanes where the room allows.
    const room = s.corridorRight - s.corridorLeft + 1;
    const w = Math.min(room, Math.max(r.right - r.left + 1, Math.min(room, 2)));
    const left = Math.max(s.corridorLeft, Math.min(s.corridorRight - w + 1, r.left));
    return { ...r, left, right: left + w - 1 };
  };
  s.road = [...s.road.filter((r) => r.d < d), clamp({ ...at, d }), ...later.filter((r) => r.d > d).map(clamp)];
  if (s.fork) {
    const f = s.fork;
    if (f.left < s.corridorLeft || f.right > s.corridorRight) {
      f.left = Math.max(f.left, s.corridorLeft);
      f.right = Math.min(f.right, s.corridorRight);
      f.boundary = Math.max(f.left + 1, Math.min(f.right - 2, f.boundary));
    }
  }
}

/** The largest power of two below `enter` (the number where hyperspace begins): where the /hyperspace page starts you. */
export function belowHyperspace(enter: number): number {
  let p = 2;
  while (p * 2 < enter) p *= 2;
  return p;
}

/**
 * Metres either side of hyperspace kept free of river crossings: beyond the 320 m over which the city sinks before
 * its start and the 260 m it takes to come back after its end (src/render/hyperspace.ts THIN_IN, THIN_OUT).
 */
export const HYPERSPACE_VOID = 400;

/** Whether anything from d0 to d1 metres along comes within HYPERSPACE_VOID of a stretch of hyperspace. */
export function nearHyperspace(s: Pick<SimState, 'hyperspace'>, d0: number, d1: number): boolean {
  return s.hyperspace.some((x) => d1 > x.from - HYPERSPACE_VOID && d0 < x.to + HYPERSPACE_VOID);
}

/** A river crossing's whole reach along the road: its approach and thinning city, the water, and the city building up again. */
export function crossingReach(c: Crossing): [number, number] {
  return [c.start - RIVER.bank - RIVER.approach, c.end + RIVER.bank + RIVER.exit];
}

/** Whether d metres along is in the critical strip. */
export function inHyperspace(s: Pick<SimState, 'hyperspace'>, d: number): boolean {
  for (const x of s.hyperspace) if (d >= x.from && d < x.to) return true;
  return false;
}

/** Move the whole formation one lane. */
export interface LaneIntent {
  type: 'lane';
  dir: -1 | 1;
}
/**
 * Change the score by one. `side` says where the other bikes should line up
 * relative to the lead bike: -1 left, 1 right, 0 keep the current side.
 */
export interface ShiftIntent {
  type: 'shift';
  delta: -1 | 1;
  side: -1 | 0 | 1;
}
/** What the player wants to do. Touch, keyboard and gamepad all produce these. */
export type Intent = LaneIntent | ShiftIntent;

/** Things that happened this step. Effects and sound listen to these. */
export type SimEvent =
  | { type: 'laneChange'; dir: -1 | 1 }
  | { type: 'edgeBump'; dir: -1 | 1 }
  | { type: 'transform'; from: number; to: number }
  | { type: 'blocked'; reason: 'floor' | 'tooWide' | 'ceiling' }
  | { type: 'smash'; prime: number; obstacle: Obstacle }
  | { type: 'hit'; prime: number; obstacle: Obstacle; score: number; lostBike: boolean }
  | { type: 'nearMiss'; obstacle: Obstacle }
  /** a mech's raised foot came down in its lane (`stomp`), or a foot lifted off its lane (`lift`): tuning.mechStomp, mechLift */
  | { type: 'stomp' | 'lift'; obstacle: Obstacle }
  /** the road narrowed and pushed the formation sideways */
  | { type: 'squeeze'; dir: -1 | 1 }
  /** the road narrowed, or forked, and this bike was left off it (at a fork, `fork`: it rides on up the branch not taken) */
  | { type: 'forcedOff'; prime: number; fork?: boolean; rift?: boolean }
  /**
   * bikes went over a jump ramp: each one's index in the formation (lead first) and its number before
   * and after; `score` is the new score. Through a ring row (`ramp.ring`, hyperspace) the same, with no flight (no 'land' follows)
   */
  | { type: 'jump'; ramp: Ramp; bikes: { index: number; from: number; to: number; riders: number }[]; score: number }
  /** a jumping bike came down again */
  | { type: 'land'; index: number }
  /** the bikes took one branch of a fork: -1 the left, 1 the right */
  | { type: 'fork'; side: -1 | 1 }
  /**
   * the bikes have gone through a smash wall without a hit (sent in the same step as their smashes):
   * `smashed` parts broken by the bikes, and the `rest` of the wall, which comes down with it (taken
   * off the road). Spectacle for now; a reward for clearing a wall would hang off this.
   */
  | { type: 'wallCleared'; wall: Wall; prime: number; smashed: number; rest: Obstacle[] }
  | { type: 'crash'; obstacle: Obstacle | null }
  /** after a wipeout, a new lone 2 rides in, in this lane, and leaps over the wreck (in the air, out of reach) */
  | { type: 'respawn'; lane: number }
  /** the new 2 has landed: the run goes on */
  | { type: 'landed' }
  /**
   * The ending (Ed, 2026-12-08): the number has reached the ceiling, MAX_SCORE = 2^53 - 1 (`how` 'reached'), or, with
   * tuning.provedOn 'pushed', a rise has been refused at it (`how` 'pushed'). Sent once; the run is over from here.
   */
  | { type: 'proved'; score: number; how: 'reached' | 'pushed' };

export function createState(seed: number, t: Tuning = defaultTuning): SimState {
  const mid = Math.floor((t.laneCount - 1) / 2);
  const score = Math.min(MAX_SCORE, Math.max(2, Math.floor(t.startScore)));
  // The widest the road can ever get, centred on where it starts.
  // (with arches, as wide as the strip's widest: the road leaves hyperspace as wide as it is, a wider street for a while;
  // Ed, 2026-12-11, "If hyperspace has more than city lanes when you leave, just allow a wider street at that time")
  const widest = Math.max(t.maxLanes, t.laneCount);
  const corridorLeft = -Math.floor((widest - t.laneCount) / 2);
  const s: SimState = {
    seed,
    rng: makeRng(seed),
    time: 0,
    dist: 0,
    speed: 0, // set below, once the number is known

    score,
    peak: score,
    factors: factorise(score),
    lead: mid,
    leadX: mid,
    facing: 1,
    cooldown: 0,
    queued: null,
    roadLeft: 0,
    roadRight: t.laneCount - 1,
    road: [{ d: -1000, left: 0, right: t.laneCount - 1, level: 0 }],
    fork: null,
    nextForkD: 0,
    forkGap: 0,
    aux: [],
    offRoad: [],
    corridorLeft,
    corridorRight: corridorLeft + widest - 1,
    prevDist: 0,
    prevLeadX: mid,
    obstacles: [],
    ramps: [],
    nextRampD: 0,
    // Ramps draw their own random numbers, so the obstacles of a seeded run come in the same order as before ramps.
    rampRng: makeRng(seed ^ 0x5a3c9e1),
    rampCount: 0,
    noRamp: [],
    walls: [],
    nextWallRow: 0,
    wallCount: 0,
    // Walls draw their own random numbers too, so switching them off leaves a seeded run exactly as it was.
    wallRng: makeRng(seed ^ 0x3d1f2b7),
    varietyRng: makeRng(seed ^ 0x7e11a95),
    trafficRng: makeRng(trafficSeed(seed)),
    laneRng: makeRng(seed ^ 0x51a7e5),
    nextLaneD: 0,
    mixedOwed: 0,
    mixedRowOwed: 0,
    noWall: [],
    nextRowD: t.firstRowDist,
    rows: 0,
    nextId: 1,
    alive: true,
    respawnIn: 0,
    leap: 0,
    respawns: 0,
    clearRoadTo: -Infinity,
    poleGap: null,
    hyperspace: [],
    crossings: [],
    crossingSeen: [],
    proved: false,
    cones: null,
    coneCount: 0,
    nextConeT: 0,
    market: null,
    marketCount: 0,
    nextMarketT: 0,
  };
  s.speed = targetSpeed(score, t);
  fitToRoad(s);
  s.leadX = s.prevLeadX = s.lead;
  s.nextForkD = t.firstForkDist + range(s.rng, 0, 300);
  s.nextRampD = t.rampFirstDist + range(s.rampRng, 0, t.rampMaxGap - t.rampMinGap);
  s.nextWallRow = t.wallFirstRow + int(s.wallRng, 0, Math.max(0, t.wallFirstSpread));
  s.nextConeT = coneWait(s, t);
  s.nextMarketT = marketWait(s, t);
  return s;
}

/** Where a run handed over from the tutorial starts (handOverState): enough to rebuild it exactly. */
export interface HandOver {
  /** distance along the road, millimetres */
  distMm: number;
  lead: number;
  facing: -1 | 1;
  /** the next id to give a thing on the road (carried on, so nothing new shares an id the drawing has seen) */
  nextId: number;
}

/** What to carry from the tutorial into the run: the state must be settled (alive, not leaping, no lane change under way). */
export function handOverOf(s: SimState): HandOver {
  return { distMm: Math.round(s.dist * 1000), lead: s.lead, facing: s.facing, nextId: s.nextId };
}

/** Whether the tutorial can hand over now: the rider alive and riding, not leaping, no lane change or swipe under way. */
export function canHandOver(s: SimState): boolean {
  return s.alive && s.leap <= 0 && s.respawnIn <= 0 && s.cooldown <= 0 && s.queued === null && s.leadX === s.lead;
}

/**
 * The run as the tutorial hands it over (Ed, 2026-12-08, question 536): a fresh run of the same seed (the starting
 * number, nothing banked, no respawns, the random numbers from the start), standing where the tutorial left the
 * rider. The tutorial holds the road (no forks, ramps or rows of its own), so the road there is the one a fresh run
 * has; everything it placed is gone. A replay rebuilds exactly this from the HandOver.
 */
export function handOverState(seed: number, t: Tuning, h: HandOver): SimState {
  const s = createState(seed, t);
  s.dist = s.prevDist = h.distMm / 1000;
  s.lead = s.leadX = s.prevLeadX = h.lead;
  s.facing = h.facing;
  s.nextId = h.nextId;
  fitToRoad(s);
  s.leadX = s.prevLeadX = s.lead;
  return s;
}

/**
 * The speed the bikes aim for on the number n: in the city, the city's curve (src/sim/citySpeed.ts: Ed, 2026-12-06,
 * startSpeed + k ln(n / 2), k about 5.95, no cap; flattened about 10% at the top from rules 25, question 626); past
 * hyperspaceEnter with hyperspace's own speed, that. Below 2 (no bikes, after a wipeout) it is the starting speed.
 */
export function targetSpeed(n: number, t: Tuning = defaultTuning): number {
  if (t.hyperspaceSpeed && n >= t.hyperspaceEnter) return hyperspaceSpeedAt(n, t);
  return citySpeed(n, t);
}

/** a change in the target speed larger than this (m/s) eases over tuning.hyperspaceSpeedEase: entering, dropping out */
export const HYPERSPACE_EASE_OVER = 25;
/** Hyperspace's own speed at the number n (tuning.hyperspaceSpeed): entry speed at hyperspaceEnter, final at MAX_SCORE. */
export function hyperspaceSpeedAt(n: number, t: Tuning = defaultTuning): number {
  const p = Math.max(0, Math.min(1, Math.log(Math.max(n, t.hyperspaceEnter) / t.hyperspaceEnter) / Math.log(MAX_SCORE / t.hyperspaceEnter)));
  const a = t.hyperspaceSpeedEntry;
  const b = t.hyperspaceSpeedFinal;
  return t.hyperspaceSpeedShape >= 0.5 ? a + (b - a) * p : a * Math.pow(b / a, p);
}

/**
 * How fast the bikes feel, for the drawing and the music: 0 at the starting speed, 1 at fullSpeed (the
 * speed at 1,000), then still rising past it, ever more gently (1.24 at a million, about 1.54 at 10^12).
 * Readers that must not grow without end (the camera's angle of view, its vibration) take at most 1.
 */
export function speedFeel(speed: number, t: Tuning = defaultTuning): number {
  const x = (speed - t.startSpeed) / Math.max(1e-6, t.fullSpeed - t.startSpeed);
  return x <= 1 ? Math.max(0, x) : 1 + 0.4 * Math.log(x);
}

/** Lane of each bike, in the same order as state.factors. Fractional mid-move. */
export function bikeLanes(s: SimState): number[] {
  return s.factors.map((_, i) => s.leadX + s.facing * i);
}

export function roadLaneCount(s: SimState): number {
  return s.roadRight - s.roadLeft + 1;
}

/** The stretch of road at a given distance. */
export function roadAt(s: SimState, d: number): RoadSegment {
  for (let i = s.road.length - 1; i > 0; i--) {
    if (s.road[i].d <= d) return s.road[i];
  }
  return s.road[0];
}

/** Advance the game by one fixed step. */
export function step(
  s: SimState,
  intents: readonly Intent[],
  t: Tuning = defaultTuning,
): SimEvent[] {
  const events: SimEvent[] = [];
  s.prevDist = s.dist;
  s.prevLeadX = s.leadX;
  s.time += STEP;

  // After the ending's trigger the run is over: the bikes ride on as they were, and nothing more happens to them. Asked
  // afresh each time, so a proof earlier in this very step (a swipe, a ring) counts at once: a pole met in the same
  // step is not a hit (Ed, 2026-12-08: "as soon as the ceiling is hit or surpassed the game ends, even if you hit a
  // pole immediately afterwards").
  const live = () => s.alive && !s.proved;
  if (s.alive) {
    s.cooldown = Math.max(0, s.cooldown - STEP);
    for (const intent of intents) {
      if (!live()) break;
      if (intent.type === 'lane') moveLane(s, intent, events);
      else if (s.cooldown > 0) s.queued = intent;
      else shiftScore(s, intent, t, events);
    }
    if (s.queued && s.cooldown <= 0 && live()) {
      const queued = s.queued;
      s.queued = null;
      shiftScore(s, queued, t, events);
    }
    // Ease towards the number's speed: a swipe up or a jump ramp opens the throttle, a hit brakes.
    // (hyperspace's own speed: in a strip the number has fallen back below its start, the entry speed)
    const target = t.hyperspaceSpeed && s.score < t.hyperspaceEnter && s.score >= t.hyperspaceLeave && inHyperspace(s, s.dist)
      ? t.hyperspaceSpeedEntry : targetSpeed(s.score, t);
    const tau = t.hyperspaceSpeed && Math.abs(target - s.speed) > HYPERSPACE_EASE_OVER ? t.hyperspaceSpeedEase : target > s.speed ? t.speedRiseTime : t.speedFallTime;
    s.speed += (target - s.speed) * (tau > 0 ? 1 - Math.exp(-STEP / tau) : 1);
  } else {
    // Scrub speed as the sliding wreck does, so the camera stays with it.
    s.speed = Math.max(0, s.speed - (t.crashDecel + t.crashDrag * s.speed) * STEP);
    s.respawnIn = Math.max(0, s.respawnIn - STEP);
  }

  // Slide toward the target lane at a constant rate. (In the puzzle field never slower than to arrive within
  // PUZZLE_SLIDE_MAX seconds, however many lanes away: Ed, 2026-12-09, on the wide, empty ribbon "lane changes can be
  // very slow - I think we should cap these"; a lane at a time took laneChangeTime each.)
  // (the pace is set when the slide is asked for, and held to the end, so it is a steady slide, not an easing)
  const delta = s.lead - s.leadX;
  if (t.hyperspacePuzzle && inHyperspace(s, s.dist) && delta !== 0) s.slide = Math.max(s.slide ?? 0, Math.abs(delta) / PUZZLE_SLIDE_MAX);
  const maxMove = STEP * Math.max(1 / t.laneChangeTime, s.slide ?? 0);
  s.leadX += Math.max(-maxMove, Math.min(maxMove, delta));
  if (s.leadX === s.lead) delete s.slide;

  s.dist += s.speed * STEP;
  if (s.alive) jumpRamps(s, t, events);
  if (s.alive && s.leap > 0) {
    s.leap = Math.max(0, s.leap - STEP);
    if (s.leap === 0) events.push({ type: 'landed' });
  }

  planRoad(s, t);
  if (s.fork && s.dist >= s.fork.d) takeFork(s, t, events);
  if (s.rifts?.length && live()) riftStep(s, t, events);
  const here = roadAt(s, s.dist);
  if (here.left !== s.roadLeft || here.right !== s.roadRight) {
    s.roadLeft = here.left;
    s.roadRight = here.right;
    if (live()) squeeze(s, t, events);
  }

  planCrossings(s, t);
  placeRamps(s, t);
  if (t.hyperspacePuzzle && !t.hyperspaceArches) {
    puzzleNarrowPole(s, t);
    puzzleZeroPoles(s, t);
  }
  spawnRows(s, t);
  snakePoles(s, t);
  moveRiders(s, t);
  moveWalkers(s, t);
  moveFeet(s, t, events);
  // With arches, nothing of the city's on the strip's ribbon: what is already there, or rides in, is a ghost from then on
  // (it hits nothing, and the drawing fades it away).
  if (t.hyperspaceArches && s.hyperspace.length) {
    for (const o of s.obstacles) {
      if (!o.ghost && o.kind !== 'pole' && s.hyperspace.some((x) => o.d >= x.from - t.archEntryClear && o.d < x.to)) o.ghost = true;
    }
    // (and the city's jump ramps and smash walls there, placed before the strip was: a ramp still ahead is taken away,
    // one being jumped is left to land its bikes; a wall is done with, its parts ghosts as above)
    const strip = (d: number) => s.hyperspace.some((x) => d >= x.from - t.archEntryClear && d < x.to);
    if (s.ramps.some((r) => !r.arch && !r.passed && r.d > s.dist && strip(r.d))) s.ramps = s.ramps.filter((r) => r.arch || r.passed || r.d <= s.dist || !strip(r.d));
    for (const w of s.walls) if (!w.done && w.d > s.dist && strip(w.d)) w.done = true;
  }
  if (live()) collide(s, t, events);
  passWalls(s);
  if (t.hyperspace) planHyperspace(s, t);

  // Drop obstacles that are well behind the bikes, or have ridden far off ahead.
  const behind = s.dist - t.despawnBehind;
  // (in hyperspace as far again as scattered rows are placed sooner, or their far poles would go as soon as placed)
  // (in hyperspace as far again as scattered rows are placed sooner, and as far as a leaving lane's pole is placed)
  const ahead = s.dist + t.spawnAhead + 200 + (t.hyperspace && t.hyperspaceScatter && s.hyperspace.some((x) => x.to > s.dist) ? rowGapNow(s, t) + 200 : 0);
  if (s.obstacles.some((o) => o.d < behind || o.d > ahead)) {
    s.obstacles = s.obstacles.filter((o) => o.d >= behind && o.d <= ahead);
  }
  if (s.ramps.length && s.ramps[0].d < s.dist - 60) s.ramps.shift();
  if (!s.alive && s.respawnIn <= 0) respawn(s, t, events);

  return events;
}

/**
 * The score has reached 1: no bikes left. The run goes on: a new 2 rides in after respawnDelay (2 s of
 * game time; Ed, 2026-12-06).
 */
function wipeOut(s: SimState, t: Tuning, events: SimEvent[], obstacle: Obstacle | null): void {
  s.score = 1;
  s.factors = [];
  s.alive = false;
  s.queued = null;
  s.respawnIn = Math.max(STEP, t.respawnDelay);
  s.leap = 0;
  // Hyperspace ends where the bikes crashed (and any planned beyond is forgotten): the new 2 rides in the city.
  if (s.hyperspace.length) {
    s.hyperspace = s.hyperspace.filter((x) => x.from <= s.dist);
    for (const x of s.hyperspace) if (x.to > s.dist) { x.to = s.dist; x.wipe = true; }
    // (a free split still ahead is a city fork now: each merge from the side with more room in the corridor, and no wider)
    if (s.fork?.free) {
      const f = s.fork;
      delete f.free;
      narrowToCity(s, s.dist + 30);
      for (const [j, l, r] of [[f.joins.left, f.left, f.boundary], [f.joins.right, f.boundary + 1, f.right]] as const) {
        const roomLeft = l - s.corridorLeft, roomRight = s.corridorRight - r;
        j.side = roomLeft > roomRight ? -1 : 1;
        j.lanes = Math.max(1, Math.min(j.lanes, Math.max(roomLeft, roomRight), t.maxLanes - (r - l + 1)));
      }
    }
    if (t.hyperspace) narrowToCity(s, s.dist + 30);
    ringsFollowStrip(s, t);
  }
  // Enemy riders (and running cars) behind the bikes are gone: through the wait (respawnDelay) they would ride up
  // past the wreck, into the stretch the new 2 rides in and lands on.
  if (s.obstacles.some((o) => moves(o) && o.d < s.dist + t.bikeHalfLength)) {
    s.obstacles = s.obstacles.filter((o) => !moves(o) || o.d >= s.dist + t.bikeHalfLength);
  }
  events.push({ type: 'crash', obstacle });
}

/**
 * A new lone 2 rides in where the formation was and leaps over the wreck: in the air (out of reach) for
 * leapTime, then on the road. The score (the peak) is kept; the number is 2, so the speed eases back to
 * the starting speed. Nothing stands on the road from here to respawnClear seconds of riding past the
 * landing (enemy riders just behind are taken away too, so none can overtake into it).
 */
export function respawn(s: SimState, t: Tuning, events: SimEvent[] = []): SimEvent[] {
  s.alive = true;
  s.respawnIn = 0;
  s.respawns++;
  s.poleGap = null;
  s.score = 2;
  s.factors = [{ p: 2, e: 1, air: t.leapTime }];
  s.leap = t.leapTime;
  s.cooldown = 0;
  s.queued = null;
  fitToRoad(s);
  s.leadX = s.prevLeadX = s.lead;
  const clearTo = s.dist + Math.max(s.speed, t.startSpeed) * t.leapTime + t.startSpeed * t.respawnClear + 10;
  const cleared = (o: Obstacle) => o.d >= s.dist - t.despawnBehind - 1 && o.d <= clearTo;
  s.obstacles = s.obstacles.filter((o) => !cleared(o));
  // The strip's poles ahead are gone with it, and everything placed after the first of them: rows are placed
  // afresh from there, in the city.
  const poles = s.obstacles.filter((o) => o.kind === 'pole');
  if (poles.length) {
    const from = Math.min(...poles.map((o) => o.d)) - t.rowJitter;
    s.obstacles = s.obstacles.filter((o) => o.d < from);
    s.nextRowD = Math.max(clearTo, from);
  }
  for (const w of s.walls) if (w.d <= clearTo) w.done = true;
  s.nextRowD = Math.max(s.nextRowD, clearTo + t.rowJitter + 1);
  // The clear road itself ends 10 m short of clearTo (its slack): big machines keep their whole length out of it.
  s.clearRoadTo = clearTo - 10;
  events.push({ type: 'respawn', lane: s.lead });
  return events;
}

function moveLane(s: SimState, intent: LaneIntent, events: SimEvent[]): void {
  const width = s.factors.length;
  const lead = s.lead + intent.dir;
  const far = lead + s.facing * (width - 1);
  if (Math.min(lead, far) < s.roadLeft || Math.max(lead, far) > s.roadRight) {
    events.push({ type: 'edgeBump', dir: intent.dir });
    return;
  }
  s.lead = lead;
  events.push({ type: 'laneChange', dir: intent.dir });
}

function shiftScore(s: SimState, intent: ShiftIntent, t: Tuning, events: SimEvent[]): void {
  const target = s.score + intent.delta;
  if (target < 2) {
    events.push({ type: 'blocked', reason: 'floor' });
    return;
  }
  // The ceiling: past 2^53 - 1 JavaScript can no longer hold every whole number exactly.
  if (target > MAX_SCORE) {
    events.push({ type: 'blocked', reason: 'ceiling' });
    if (t.provedOn === 'pushed') prove(s, events, 'pushed');
    return;
  }
  const factors = factorise(target);
  if (factors.length > roadLaneCount(s)) {
    events.push({ type: 'blocked', reason: 'tooWide' });
    return;
  }
  const from = s.score;
  const was = { bikes: s.factors, lead: s.lead, facing: s.facing };
  s.score = target;
  s.peak = Math.max(s.peak, target);
  // The new score is factorised afresh: any jumped bike becomes primes again.
  s.factors = factors;
  if (intent.side !== 0) s.facing = intent.side;
  fitToRoad(s);
  // A swipe in mid-air: whatever bike is now in a lane that was in the air is still in the air.
  s.factors.forEach((b, i) => {
    const lane = s.lead + s.facing * i;
    const k = was.bikes.findIndex((_, j) => was.lead + was.facing * j === lane);
    if (k >= 0 && was.bikes[k].air) b.air = was.bikes[k].air;
  });
  s.cooldown = t.transformTime;
  events.push({ type: 'transform', from, to: target });
  if (s.score === MAX_SCORE) prove(s, events, 'reached');
}

/** The ending's trigger: sent once, and the run is over from this step (SimState.proved). */
function prove(s: SimState, events: SimEvent[], how: 'reached' | 'pushed'): void {
  if (s.proved) return;
  s.proved = true;
  s.queued = null;
  events.push({ type: 'proved', score: s.score, how });
}

/**
 * Plan the road further ahead: now and then it forks. Each branch is at least
 * two lanes wide, and goes on to merge with another road so that the result
 * has between minLanes and maxLanes lanes.
 */
/** with arches, the least the strip's road runs on whole between a merge and the next split (metres; a fork is never planned nearer a change of the road) */
const ARCH_SETTLE = 200;
/** metres from a gauntlet's split to its merge (rules 31): sooner than archMergeMin, still past the true Y's 250 m */
const GAUNTLET_MERGE = [300, 420];
function planRoad(s: SimState, t: Tuning): void {
  if (t.hyperspace && t.hyperspaceLanes && !t.hyperspaceArches) planLanes(s, t);
  if (t.forks && !s.fork && s.nextForkD < s.dist + t.spawnAhead + 300) {
    const road = s.road[s.road.length - 1];
    const d = Math.max(s.nextForkD, road.d + 200);
    // No forks in or near hyperspace (Ed, 2026-12-08, question 485: "no more joining and splitting"): the fork waits
    // until the strip's end is known and well behind it (planning looks again each step).
    // (with arches, forks are the strip's road, but never in its calm entry or exit: Ed, 2026-12-11)
    const calm = t.hyperspace && t.hyperspaceArches ? calmZoneEnd(s, d - 300, d + t.archMergeMax + 300) : null;
    if (t.hyperspace && t.hyperspaceLanes && !t.hyperspaceArches && nearHyperspace(s, d - 300, d + t.connectorMax + 300)) {
      s.nextForkD = Math.max(s.nextForkD, s.dist + t.spawnAhead + 301);
    } else if (calm !== null) {
      s.nextForkD = Math.max(s.nextForkD, calm + 301); // (its first d - 300 must clear the calm stretch)
    } else if (t.hyperspace && t.hyperspaceArches && !inHyperspace(s, d) && nearHyperspace(s, d - 300, d + t.connectorMax + 300)) {
      // (with arches too, no city fork near the strip: one planned there is flat, as the strip's are, and in the city its
      // branch not taken and its merges lay on your road's own level, crossing it; Ed, 2026-12-12, "I see roads crossing
      // over/z-fighting with the main road". It waits until the strip is well behind, as without arches.)
      s.nextForkD = Math.max(s.nextForkD, s.dist + t.spawnAhead + 301);
    } else if (road.right - road.left + 1 >= 4) {
      // With arches, never an arch as wide as the last one scored until another width is scored (Ed, 2026-12-12): the
      // split falls where its wider half is some other width, wherever it can (the one random number either way).
      const archHere = t.hyperspaceArches && t.hyperspace && inHyperspace(s, d - t.archBefore) && inHyperspace(s, d + 50);
      const places: number[] = [];
      for (let b = road.left + 1; b <= road.right - 2; b++) places.push(b);
      const fresh = archHere && s.archScored !== undefined ? places.filter((b) => Math.max(b - road.left + 1, road.right - b) !== s.archScored) : places;
      const boundary = (fresh.length ? fresh : places)[Math.floor(rand(s.rng) * (fresh.length ? fresh : places).length)];
      // A merge in hyperspace may widen the road to hyperspaceMaxLanes, past the city's corridor by as much either side
      // (the same random numbers are drawn either way, so the rest of a seeded run is as it would have been).
      const reach = t.hyperspaceArches ? [t.archMergeMin, t.archMergeMax] : [t.connectorMin, t.connectorMax];
      const wide = t.hyperspace && inHyperspace(s, d + reach[1]) && inHyperspace(s, d + reach[0]);
      const wideMost = t.hyperspaceArches ? t.archMaxLanes : t.hyperspaceMaxLanes;
      // With arches a split in the strip is free of the corridor: the road may go anywhere across the floor, and the
      // corridor follows it (rebaseCorridor), so the city is built round wherever the road leaves the strip (Ed,
      // 2026-12-11: "Can't we rebase onto the lanes we have?"). Its merge comes in from either side.
      const arched = wide && t.hyperspaceArches;
      // (rules 31: each split of the strip begins an encounter, which says whether it has its arch and how long the
      // straight after its merge runs: encounters.ts)
      const enc = arched && t.encounters && archHere ? nextEncounter(s, t) : undefined;
      const extra = wide && !arched ? Math.max(0, Math.ceil((wideMost - (s.corridorRight - s.corridorLeft + 1)) / 2)) : 0;
      const joinFor = (left: number, right: number): RoadJoin => {
        const width = right - left + 1;
        const roomLeft = arched ? Infinity : left - (s.corridorLeft - extra);
        const roomRight = arched ? Infinity : s.corridorRight + extra - right;
        const side: -1 | 1 = roomLeft === roomRight ? (chance(s.rng, 0.5) ? -1 : 1) : roomLeft > roomRight ? -1 : 1;
        const room = side < 0 ? roomLeft : roomRight;
        const fewest = Math.max(2, t.minLanes - width);
        const most = Math.max(fewest, (wide ? wideMost : t.maxLanes) - width);
        let lanes = Math.max(1, Math.min(room, fewest + Math.floor(rand(s.rng) * (most - fewest + 1))));
        // With arches the merge always brings the road back to archMergeTo lanes, 7 to 9 (Ed, 2026-12-12: "we should set a
        // minimum size for the merge so that the road width stays wide, I suggest that it's always 7-9 lanes after a
        // merge, and we don't let 2 or 3 width arches appear"): a road that wide never splits with a wider half under 4.
        if (arched) {
          const least = Math.max(t.archMergeTo[0], width + 1);
          const to = least + Math.floor(rand(s.rng) * (Math.max(least, t.archMergeTo[1]) - least + 1));
          lanes = to - width;
        }
        return { side, lanes };
      };
      s.forkGap = range(s.rng, t.forkMinGap, t.forkMaxGap);
      // With arches the strip's splits come at varied gaps (Ed, 2026-12-12: "I want the frequency to vary ... You should
      // only ever see one arch on screen at a time"): from this split to the next, anything from archGapMin (further
      // than an arch is drawn from) to archGapMax; its merge comes first, after the branch not taken is out of sight,
      // and the road runs on whole for at least ARCH_SETTLE before it splits again.
      let archMerge = 0;
      if (arched) {
        const gap = range(s.rng, t.archGapMin, t.archGapMax);
        archMerge = Math.min(range(s.rng, t.archMergeMin, t.archMergeMax), gap - ARCH_SETTLE);
        s.forkGap = gap - archMerge;
        if (enc && enc !== 'split') s.forkGap = Math.max(ARCH_SETTLE, straightLength(s, t, enc));
        // (a gauntlet's merges sooner: splits and merges in a row, Ed: "many splits and merges in a row with no runs or
        // arches"; the branch not taken still out of sight first, about 250 m, a true Y)
        if (enc === 'gauntlet') archMerge = range(s.enc!.rng, GAUNTLET_MERGE[0], GAUNTLET_MERGE[1]);
      }
      // One branch ramps up or down a level; which, and which way, is the fork's own business.
      const up = road.level >= TOP_LEVEL ? false : road.level <= 0 ? true : chance(s.rng, 0.5);
      s.fork = {
        d,
        // (with arches, long enough after the split for the branch not taken to be out of sight before the merge shows)
        joinD: d + (arched ? archMerge : range(s.rng, t.connectorMin, t.connectorMax)),
        left: road.left,
        right: road.right,
        boundary,
        level: road.level,
        ramp: chance(s.rng, 0.5) ? 'left' : 'right',
        rampTo: road.level + (up ? 1 : -1),
        joins: { left: joinFor(road.left, boundary), right: joinFor(boundary + 1, road.right) },
      };
      // (rules 30: the branch not taken's inner joining road drawn as the branch you take; not in the strip with arches)
      if (t.joinsFromBranch && !arched) s.fork.joinsFromBranch = true;
      if (!t.forkMajority) s.fork.byLead = true;
      else if (t.forkLarger) s.fork.byLarger = true;
      if (arched) s.fork.free = true;
      // In hyperspace a fork changes no level (Ed, 2026-12-08: "a broken ribbon 'overpass' falling to a lower level ...
      // shouldn't be in there"): the strip floats in the void, so its branches part sideways only. The numbers are drawn
      // all the same, so the rest of a seeded run is as it would have been.
      if (t.hyperspace && nearHyperspace(s, d - 300, s.fork.joinD + 300)) s.fork.rampTo = road.level;
      // With arches, a fork in the strip has an arch over its wider branch's mouth (on a tie, either)
      // (no arch at all where every split there would make one of the width last scored: a road too narrow for another)
      if (enc) s.fork.enc = enc;
      // (a gauntlet's forest, from a little before each of its splits to the next: Ed, 2026-12-15, "Gauntlet should look
      // like a tree forest (scenery); the path splits around the trees")
      if (enc === 'gauntlet') (s.encSpans ??= []).push({ kind: 'gauntlet', d0: d - 150, d1: s.fork.joinD + s.forkGap });
      if (archHere && (!enc || enc === 'split') && Math.max(boundary - road.left + 1, road.right - boundary) !== s.archScored) {
        const wl = boundary - road.left + 1, wr = road.right - boundary;
        const left = wl > wr || (wl === wr && chance(s.rng, 0.5));
        const arch: Ramp = {
          id: s.nextId++, lane: left ? road.left : boundary + 1, d: d - t.archBefore, runup: 0, passed: false,
          ring: true, span: left ? wl : wr, sides: 0, arch: true, pace: Math.max(s.speed, targetSpeed(s.score, t)),
        };
        s.ramps.push(arch);
        s.ramps.sort((x, y) => x.d - y.d);
        // nothing already placed in its lanes over its clear stretch
        s.obstacles = s.obstacles.filter((o) => !inArchClear(s, t, o.lane, o.d));
      }
    } else {
      s.nextForkD = d + t.forkMaxGap;
    }
  }
  // Forget stretches, side roads and stranded things that are well behind.
  if (s.rifts?.length && s.rifts[0].d1 < s.dist - 200) s.rifts = s.rifts.filter((r) => r.d1 >= s.dist - 200);
  if (s.breathers?.length && s.breathers[0].d1 < s.dist - 200) s.breathers = s.breathers.filter((r) => r.d1 >= s.dist - 200);
  if (s.encSpans?.length && s.encSpans[0].d1 < s.dist - 400) s.encSpans = s.encSpans.filter((r) => r.d1 >= s.dist - 400);
  while (s.road.length > 1 && s.road[1].d < s.dist - 200) s.road.shift();
  if (s.aux.length && s.aux[0].d < s.dist - 500) s.aux.shift();
  if (s.offRoad.length) {
    for (const o of s.offRoad) o.d += o.v * STEP;
    if (s.offRoad.some((o) => o.d < s.dist - t.despawnBehind)) {
      s.offRoad = s.offRoad.filter((o) => o.d >= s.dist - t.despawnBehind);
    }
  }
}

/**
 * With arches (Ed, 2026-12-11, "Make the entry and exit calm; no obstacles or forks"): where a calm stretch that d0 to d1
 * overlaps ends, or null if none does. Each strip's entry, from a little before it to its quiet start's end, and, once
 * its end is placed, its exit, from archExitCalmSeconds of riding before the end to a little after it.
 */
function calmZoneEnd(s: SimState, d0: number, d1: number): number | null {
  let end: number | null = null;
  for (const x of s.hyperspace) {
    const zones: [number, number][] = [[x.from - 300, (x.quietTo ?? x.from) + 100]];
    if (x.to !== Infinity) zones.push([x.calmFrom ?? x.to, x.to + 300]);
    for (const [a, b] of zones) if (d1 > a && d0 < b) end = Math.max(end ?? -Infinity, b);
  }
  return end;
}

/** The two branches of a fork, and the road each becomes after its merge. */
export function forkBranches(f: Fork): Record<'left' | 'right', { road: RoadSegment; joined: RoadSegment; other: AuxRoad; joining: AuxRoad }> {
  const levelOf = (branch: 'left' | 'right') => (f.ramp === branch ? f.rampTo : f.level);
  /** a branch's lanes once its joining road has merged in */
  const widened = (branch: 'left' | 'right', left: number, right: number) => {
    const join = f.joins[branch];
    return { left: join.side < 0 ? left - join.lanes : left, right: join.side > 0 ? right + join.lanes : right };
  };
  const make = (branch: 'left' | 'right', left: number, right: number, join: RoadJoin, otherLeft: number, otherRight: number) => {
    const level = levelOf(branch);
    const otherBranch = branch === 'left' ? 'right' : 'left';
    const { left: joinedLeft, right: joinedRight } = widened(branch, left, right);
    return {
      road: { d: f.d, left, right, level },
      joined: { d: f.joinD, left: joinedLeft, right: joinedRight, level },
      other: {
        kind: 'split' as const, d: f.d, left: otherLeft, right: otherRight,
        side: (branch === 'left' ? 1 : -1) as -1 | 1, fromLevel: f.level, level: levelOf(otherBranch),
        joined: { d: f.joinD, ...widened(otherBranch, otherLeft, otherRight) },
      },
      joining: {
        kind: 'join' as const,
        d: f.joinD,
        left: join.side < 0 ? joinedLeft : right + 1,
        right: join.side < 0 ? left - 1 : joinedRight,
        side: join.side,
        fromLevel: level,
        level,
        fork: { d: f.d, level: f.level },
      },
    };
  };
  return {
    left: make('left', f.left, f.boundary, f.joins.left, f.boundary + 1, f.right),
    right: make('right', f.boundary + 1, f.right, f.joins.right, f.left, f.boundary),
  };
}

/**
 * Which branch of the coming fork the bikes are lined up for: the side whose bikes leave the larger number (Ed,
 * 2026-12-11, question 604; tuning.forkLarger): the product of the numbers of the bikes on each side of the divide,
 * riders and powers and all, so an 11 outweighs a 3 and a 2 (6), and a 31 a 5, a 3 and a 2 (30). Before rules 21,
 * majority rules (Ed, 2026-12-08, question 523): the side with more riders on it (a stacked bike counts each of its
 * riders). On a tie, the lead bike's side. Read from the lanes the bikes are steering for, so the branch drawn ahead,
 * the camera and the branch taken at the fork all agree.
 */
export function headingFor(s: SimState): 'left' | 'right' {
  if (!s.fork) return 'left';
  if (s.fork.byLead) return s.lead > s.fork.boundary ? 'right' : 'left';
  const boundary = s.fork.boundary;
  let right = s.fork.byLarger ? 1 : 0;
  let left = s.fork.byLarger ? 1 : 0;
  s.factors.forEach((f, i) => {
    // (a jumped bike counts as the number it carries, as a hit divides by it)
    const worth = s.fork!.byLarger ? f.p ** f.e : f.e;
    if (s.lead + s.facing * i > boundary) right = s.fork!.byLarger ? right * worth : right + worth;
    else left = s.fork!.byLarger ? left * worth : left + worth;
  });
  if (right !== left) return right > left ? 'right' : 'left';
  return s.lead > boundary ? 'right' : 'left';
}

/**
 * The side roads a fork adds, the same whichever branch is taken: the other
 * branch, and both branches' joining roads, yours first. Each joining road
 * stays drawn until it is out of sight, so none appears or vanishes when the
 * bikes change lane before the fork, or when they take it.
 */
function forkSideRoads(f: Fork, heading: 'left' | 'right'): AuxRoad[] {
  const all = forkBranches(f);
  const other = heading === 'left' ? 'right' : 'left';
  let theirs = all[other].joining;
  // The branch not taken's joining road, where it comes in on the side of yours and on your level, is your branch coming
  // back: it has your branch's lanes (Ed, 2026-12-15, question 648; rules 30). Its width was the fork's own draw for
  // that branch, and a lane wider it lay half off your branch (seed 18711). (On another level it is a road of its own,
  // over or under yours, and stays as drawn.) Only the side road: the road you ride is as planned.
  const inner = theirs.side === (other === 'right' ? -1 : 1) && theirs.level === all[heading].road.level;
  if (f.joinsFromBranch && inner) theirs = { ...theirs, left: all[heading].road.left, right: all[heading].road.right };
  return [all[heading].other, all[heading].joining, theirs];
}

/**
 * The road as it should be drawn: the stretches you are on (or, before a
 * fork, are lined up for), plus the side roads in view.
 */
export function roadView(s: SimState): { road: RoadSegment[]; aux: AuxRoad[]; fork: Fork | null } {
  if (!s.fork) return { road: s.road, aux: s.aux, fork: null };
  const heading = headingFor(s);
  const b = forkBranches(s.fork)[heading];
  return { road: [...s.road, b.road, b.joined], aux: [...s.aux, ...forkSideRoads(s.fork, heading)], fork: s.fork };
}

/** The bikes have reached the fork: the branch the bikes are lined up for becomes the road (headingFor). */
function takeFork(s: SimState, t: Tuning, events: SimEvent[]): void {
  const f = s.fork!;
  const heading = headingFor(s);
  const b = forkBranches(f)[heading];
  s.fork = null;
  s.road.push(b.road, b.joined);
  s.aux.push(...forkSideRoads(f, heading));
  if (f.free && f.enc && t.encounters) layStraight(s, t, f, b.joined);
  if (f.free) {
    rebaseCorridor(s, b.joined);
    for (const x of s.hyperspace) if (x.to !== Infinity && x.to > s.dist && x.calmFrom !== undefined) closeForExit(s, x);
  }
  // A merge widened in hyperspace still goes back within the city's corridor where hyperspace ends (once that is placed).
  if (t.hyperspace) for (const x of s.hyperspace) if (x.to !== Infinity && x.to > s.dist) narrowToCity(s, x.to);
  s.nextForkD = f.joinD + s.forkGap;
  s.noRamp.push({ from: f.d - t.rampForkClear, to: f.joinD + t.rampMergeClear });
  s.noWall.push({ from: f.d - t.wallForkClear, to: f.joinD + t.wallMergeClear });
  // Things on the other branch carry on up it, out of reach.
  const stranded = (o: Obstacle) => o.d >= f.d - 3 && (o.lane < b.road.left - 0.5 || o.lane > b.road.right + 0.5);
  s.offRoad.push(...s.obstacles.filter(stranded));
  s.obstacles = s.obstacles.filter((o) => !stranded(o));
  // (the trees beside the half not taken stay where they were planted, going up that branch as it bends away, as its
  // poles do; those beside the half taken are the road's now: Ed, 2026-12-12, "The trees can stay at their position
  // once they're placed")
  if (s.plantings) s.plantings = s.plantings.map((pl) => (pl.half === undefined ? pl : pl.half === heading ? { ...pl, half: undefined } : { ...pl, half: undefined, away: f.d }));
  events.push({ type: 'fork', side: b.other.side > 0 ? -1 : 1 });
  s.roadLeft = b.road.left;
  s.roadRight = b.road.right;
  if (s.alive && !s.proved) squeeze(s, t, events, true);
}

/** Put the score (and the best so far) back to the starting number, as at the end of the tutorial. */
export function resetScore(s: SimState, t: Tuning): SimEvent[] {
  const from = s.score;
  s.score = Math.min(MAX_SCORE, Math.max(2, Math.floor(t.startScore)));
  s.peak = s.score;
  s.factors = factorise(s.score);
  s.leap = 0;
  fitToRoad(s);
  return from === s.score ? [] : [{ type: 'transform', from, to: s.score }];
}

/** For forks switched off (a debug setting): the road is cut into stretches this long, each planned like the one between a merge and a fork. */
const NO_FORK_STRETCH = RIVER.window;

/**
 * Plan the river crossings as the road becomes known: one decision per stretch between a merge and the next
 * fork, from that stretch alone (planCrossing in crossings.ts), never changed. A stretch is known in full once
 * the fork before it is placed (planRoad): its merge, and the gap from there to the next fork, are set then,
 * when that fork is spawnAhead + 300 m ahead at the most. So its merge is known at least that much plus
 * connectorMin ahead (less a step's riding, to be safe), before any row or ramp can be placed beyond it.
 * Every crossing the drawing could show is planned (the drawing's share, look.rivers, only leaves some out).
 */
function planCrossings(s: SimState, t: Tuning): void {
  if (s.crossings.length && s.crossings[0].end + 1500 < s.dist) s.crossings.shift();
  const plan = (from: number, to: number, knownBefore: number) => {
    if (s.crossingSeen.includes(from)) return;
    s.crossingSeen.push(from);
    if (s.crossingSeen[0] < s.dist - 5000) s.crossingSeen = s.crossingSeen.filter((k) => k >= s.dist - 5000);
    const c = planCrossing(from, to, RIVER.share, knownBefore);
    if (!c) return;
    c.kind = kindAt(c.start, t.drawbridges, t.bridgeKind);
    // An open drawbridge is sized to the bikes' speed now, as it is placed (tuning.bridgeLeap; crossings.ts LEAP).
    if (c.kind === 'drawbridge' && t.bridgeLeap) shapeDrawbridge(c, s.speed, t.bridgeAirSlow, t.bridgeAirFast, crossingRoom(from, to, knownBefore));
    // No river in hyperspace (Ed, 2026-12-07): none whose reach, its thinning city included, comes near a stretch of it.
    if (nearHyperspace(s, ...crossingReach(c))) return;
    c.from = from;
    s.crossings.push(c);
    s.crossings.sort((a, b) => a.start - b.start);
  };
  if (t.forks) {
    const knownBefore = t.connectorMin + t.spawnAhead + 300 - 10;
    // The stretch since the last merge (none before the first fork: the run's opening stretch has no crossing),
    // and the one after the coming fork's merge. Either way the same two numbers decide it.
    const last = s.road[s.road.length - 1];
    if (last.d > 0) plan(last.d, s.nextForkD, knownBefore);
    if (s.fork) plan(s.fork.joinD, s.fork.joinD + s.forkGap, knownBefore);
  } else {
    // No forks: fixed stretches, each known well ahead.
    for (let k = Math.max(1, Math.floor(s.dist / NO_FORK_STRETCH)); k * NO_FORK_STRETCH < s.dist + 2 * RIVER.look; k++) {
      plan(k * NO_FORK_STRETCH, k * NO_FORK_STRETCH + NO_FORK_STRETCH * 0.999, RIVER.look);
    }
  }
}

/**
 * A crossing starting `start` metres along, whatever the plan (?river=near), and none planned on the stretch it is
 * on. Anything already placed on a drawbridge's bascule is taken away. Returns it.
 */
export function forceCrossing(s: SimState, start: number, t: Tuning = defaultTuning): Crossing {
  const c: Crossing = { start, end: start + RIVER.length, kind: kindAt(start, t.drawbridges, t.bridgeKind) };
  if (c.kind === 'drawbridge' && t.bridgeLeap) shapeDrawbridge(c, s.speed, t.bridgeAirSlow, t.bridgeAirFast);
  s.crossingSeen.push(s.road[s.road.length - 1].d);
  // One crossing at a time: any planned close to it gives way.
  s.crossings = s.crossings.filter((x) => x.end + RIVER.bank + RIVER.exit < c.start - RIVER.bank - RIVER.approach || x.start - RIVER.bank - RIVER.approach > c.end + RIVER.bank + RIVER.exit);
  s.crossings.push(c);
  s.crossings.sort((a, b) => a.start - b.start);
  if (c.kind === 'drawbridge') {
    const z = drawbridgeClear(c);
    s.obstacles = s.obstacles.filter((o) => o.d + reachOf(o.kind) < z.from || o.d - reachOf(o.kind) > z.to);
    s.ramps = s.ramps.filter((r) => r.d < z.from - rampClearAfter(s, t) || r.d - rampClearBefore(r, t) > z.to);
    for (const w of s.walls) if (w.d >= z.from && w.d <= z.to) w.done = true;
  }
  return c;
}

/**
 * Does [d - back, d + ahead] meet an open drawbridge's clear stretch (its bascule and the margins either side)?
 * Nothing is placed there (Ed, 2026-12-07: "just make sure no obstacles are placed on the bridges").
 */
export function onDrawbridge(s: SimState, t: Tuning, d: number, back: number, ahead = back): boolean {
  if (!t.drawbridges) return false;
  for (const c of s.crossings) {
    if (c.kind !== 'drawbridge') continue;
    const z = drawbridgeClear(c);
    if (d + ahead >= z.from && d - back <= z.to) return true;
  }
  return false;
}

/** Stand one obstacle of a given level on the road, d metres along (used by the tutorial). */
export function placeObstacle(s: SimState, lane: number, d: number, level: number, t: Tuning = defaultTuning): void {
  s.obstacles.push({
    id: s.nextId++,
    // A smash wall's parts keep the shapes they always had (no big machines in walls).
    kind: kindForLevel(level, bigMachines(t) ? { ...t, bigMachines: false } : t),
    row: s.rows,
    lane,
    d,
    level,
    size: sizeForLevel(level),
    passed: false,
    v: 0,
    targetV: 0,
    targetLane: lane,
    signal: 0,
    think: 0,
  });
}

/**
 * Stand one thing of prime `level` on the road, `d` along in `lane`, drawn as tuning.stages would draw it at the number
 * now (its stage's class for how its prime compares with your number), for review (`?stage=near`).
 */
export function placeStaged(s: SimState, t: Tuning, lane: number, d: number, level: number, row: number): Obstacle {
  const { stage, cls } = stageClassFor(s, t, level, s.score, row, lane);
  const o: Obstacle = {
    id: s.nextId++, kind: kindForClass(cls), row, lane, d, level, size: sizeForLevel(level), passed: false,
    v: 0, targetV: 0, targetLane: lane, signal: 0, think: 0, cls, stage,
  };
  s.obstacles.push(o);
  return o;
}

/**
 * Put one running car (tuning.carTraffic) on the road, d metres along at `v` m/s, for review (`?traffic=near`): it
 * makes no decisions of its own for `quiet` seconds (it still keeps to the road, slows for what is ahead, and
 * changes lane when told: `targetLane` and `signal`).
 */
export function placeTraffic(s: SimState, lane: number, d: number, level: number, v: number, quiet = 60): Obstacle {
  const o: Obstacle = {
    id: s.nextId++, kind: 'traffic', row: s.rows, lane, d, level, size: sizeForLevel(level), passed: false,
    v, targetV: v, targetLane: lane, signal: 0, think: quiet,
  };
  s.obstacles.push(o);
  return o;
}

/**
 * The road has just narrowed where the bikes are. Push the formation inward;
 * if it is now wider than the road, the bikes left off the edge are lost.
 * At a fork (`divided`) nothing can be pushed across the divide: any bike on
 * the far side of it is lost.
 */
function squeeze(s: SimState, t: Tuning, events: SimEvent[], divided = false): void {
  const offRoad = s.factors.some((_, i) => {
    const lane = s.lead + s.facing * i;
    return lane < s.roadLeft || lane > s.roadRight;
  });
  if (s.factors.length > roadLaneCount(s) || (divided && offRoad)) {
    const onRoad = (i: number) => {
      const lane = s.lead + s.facing * i;
      return lane >= s.roadLeft && lane <= s.roadRight;
    };
    const firstKept = s.factors.findIndex((_, i) => onRoad(i));
    s.factors.forEach((f, i) => {
      if (onRoad(i)) return;
      s.score /= Math.pow(f.p, f.e);
      events.push(divided ? { type: 'forcedOff', prime: f.p, fork: true } : { type: 'forcedOff', prime: f.p });
    });
    s.score = Math.round(s.score);
    if (firstKept < 0 || s.score <= 1) {
      wipeOut(s, t, events, null);
      return;
    }
    s.factors = s.factors.filter((_, i) => onRoad(i));
    s.lead += s.facing * firstKept;
    s.leadX += s.facing * firstKept;
    s.prevLeadX = s.leadX;
  }
  const before = s.lead;
  fitToRoad(s);
  if (s.lead !== before) events.push({ type: 'squeeze', dir: s.lead > before ? 1 : -1 });
}

/** Nudge the formation sideways if it would hang off the edge of the road. */
function fitToRoad(s: SimState): void {
  const reach = s.facing * (s.factors.length - 1);
  const lo = s.roadLeft - Math.min(0, reach);
  const hi = s.roadRight - Math.max(0, reach);
  s.lead = Math.max(lo, Math.min(hi, s.lead));
}

/**
 * The lane width the hit-boxes' widths are given at, metres. The lanes were 2.4 m until Ed widened them
 * to 3.0 m for the drawing's sake (2026-12-06) with play exactly unchanged: across the road every
 * hit-box scales with the lane, so the rules compare in lanes, never in metres, and a seeded run is
 * the same at any lane width (test/widerLanes.test.ts). The widths in OBSTACLE_SHAPE, CLASS_SHAPE and
 * `bikeHalfWidth` are what they measured on a 2.4 m lane; on today's 3.0 m lane each is 1.25 times
 * that. (Lengths along the road, and speeds, are not affected.)
 */
export const HIT_LANE = 2.4;

/**
 * How far either side of an obstacle's lane centre a bike's centre meets it, in lanes: the bike's
 * half width plus the obstacle's (never more than 0.46 of a lane), both scaled with the lane.
 */
export function hitWidthLanes(halfWidth: number, t: Tuning = defaultTuning): number {
  return (t.bikeHalfWidth + Math.min(HIT_LANE * 0.46, halfWidth)) / HIT_LANE;
}

function collide(s: SimState, t: Tuning, events: SimEvent[]): void {
  const lanes = bikeLanes(s);
  const struck: { bike: number; obstacle: Obstacle }[] = [];
  const gone = new Set<number>();

  for (const o of s.obstacles) {
    if (o.passed || o.ghost) continue;
    // A raised foot not yet stomped, or one lifted, is no obstacle (tuning.mechStomp, mechLift).
    if (footOpen(o)) {
      if (o.d - s.dist <= -(t.bikeHalfLength + OBSTACLE_SHAPE[o.kind].halfLength * OBSTACLE_SCALE)) o.passed = true;
      continue;
    }
    const along = o.d - s.dist;
    // Where it was relative to the bikes a step ago (a rider has moved on since). At high speed the bikes
    // can go from in front of something to past it in one step (3.3 m a step at 200 m/s; a cone is in
    // reach for 2.3 m): that counts as meeting it, so nothing is ridden through however fast the bikes go.
    const alongBefore = o.d - o.v * STEP - s.prevDist;
    const shape = OBSTACLE_SHAPE[o.kind];
    const reach = t.bikeHalfLength + shape.halfLength * (o.kind === 'rider' ? 1 : OBSTACLE_SCALE);
    // A smash wall is one barricade across the road: it can't be slipped through between lanes.
    const width = o.wall !== undefined ? 0.5 : hitWidthLanes(shape.halfWidth, t);
    if (Math.abs(along) < reach || (alongBefore >= reach && along <= -reach)) {
      // A bike in the air over a jump ramp passes over everything.
      // A two-lane piece: nothing slips between its halves. Toward its other column each half reaches
      // halfway (so a bike between the two meets both); away from it, as any one-lane obstacle.
      // A three-lane titan likewise: each lane reaches halfway toward its neighbours within the titan.
      // (Nor toward a lane whose foot is up: that lane is open.)
      const toward = o.pairLane === undefined || (o.foot && footOpen({ foot: o.foot, lane: o.pairLane })) ? 0 : Math.sign(o.pairLane - o.lane);
      // (A titan arch's outer lanes do not: its middle lane is the passage. A giant mech's lanes reach toward a lane of
      // the same mech that is solid now: not its open middle, nor a lane whose foot is up.)
      const left = spanSolid(s, o, -1);
      const right = spanSolid(s, o, 1);
      const bike = lanes.findIndex((lane, i) => {
        if (s.factors[i].air) return false;
        const dx = lane - o.lane;
        return Math.abs(dx) < width || (toward !== 0 && dx * toward > 0 && dx * toward <= 0.5) || (right && dx > 0 && dx <= 0.5) || (left && dx < 0 && dx >= -0.5);
      });
      if (bike >= 0) {
        gone.add(o.id);
        const wall = o.wall !== undefined ? s.walls.find((w) => w.id === o.wall) : undefined;
        if (o.level < s.factors[bike].p || t.noHits) {
          if (wall) wall.smashed++;
          events.push({ type: 'smash', prime: s.factors[bike].p, obstacle: o });
        } else {
          if (wall) wall.hits++;
          struck.push({ bike, obstacle: o });
        }
        continue;
      }
    }
    if (along <= -reach) {
      o.passed = true;
      // (not each cone of a column ridden past: a rattle of near misses)
      if (!o.cone && lanes.some((lane) => Math.abs(o.lane - lane) < t.nearMissLanes)) {
        events.push({ type: 'nearMiss', obstacle: o });
      }
    }
  }

  if (gone.size) s.obstacles = s.obstacles.filter((o) => !gone.has(o.id));
  const walls = s.walls.filter((w) => !w.done && w.smashed + w.hits > 0);
  if (!struck.length) {
    clearWalls(s, walls, events);
    return;
  }

  // Each struck bike loses one rider, and the score is divided by its number. A jumped bike is
  // divided out as the number it carries (a 6 divides the score by 6); nothing is re-factorised.
  const before = s.factors;
  const after = before.map((b) => ({ ...b }));
  for (const { bike, obstacle } of struck) {
    const b = after[bike];
    if (b.e <= 0) continue;
    s.score /= b.p;
    b.e--;
    events.push({ type: 'hit', prime: b.p, obstacle, score: s.score, lostBike: b.e === 0 });
  }
  s.score = Math.round(s.score);

  if (s.score <= 1) {
    wipeOut(s, t, events, struck[struck.length - 1].obstacle);
    return;
  }

  // Survivors close ranks on the new lead bike, which stays in its own lane.
  const newLeadWas = after.findIndex((b) => b.e > 0);
  s.factors = after.filter((b) => b.e > 0);
  s.lead += s.facing * newLeadWas;
  s.leadX += s.facing * newLeadWas;
  s.prevLeadX = s.leadX;
  fitToRoad(s);
  clearWalls(s, walls, events);
}

/**
 * The bikes ride abreast, so they all meet a smash wall in the same step. If none of it hit them, it
 * is cleared there and then: the rest of it comes down (taken off the road) and the drawing
 * celebrates. A wall that hit anyone is simply ridden past.
 */
function clearWalls(s: SimState, walls: Wall[], events: SimEvent[]): void {
  for (const w of walls) {
    w.done = true;
    if (w.hits > 0 || w.smashed === 0) continue;
    const rest = s.obstacles.filter((o) => o.wall === w.id);
    if (rest.length) s.obstacles = s.obstacles.filter((o) => o.wall !== w.id);
    events.push({ type: 'wallCleared', wall: w, prime: w.prime, smashed: w.smashed, rest });
  }
}

/**
 * Obstacles arrive in rows across the road. Each row blocks some lanes and
 * always leaves at least one open, but the things in a row are staggered so
 * they don't line up exactly. Each gets a prime, usually no bigger than the
 * score at the moment it is created and occasionally a little above it; the
 * prime decides what kind of thing it is.
 */
function spawnRows(s: SimState, t: Tuning): void {
  if (s.cones) placeCones(s, t);
  if (s.market) placeMarket(s, t);
  // Until a fork is taken, nobody knows what lies beyond its merge: plan rows only up to there. A scattered row in
  // hyperspace fills the stretch back to the last row's place, so it is placed that much sooner: no pole of it stands
  // nearer than spawnAhead when it appears (Ed, 2026-12-07: "hyperspace poles ... aren't drawn far enough away"; they
  // were appearing as close as 50 m at a billion, and on top of the bikes at top speed).
  // (Nor, while the next fork is still to be planned, beyond where it will stand: placed further ahead, a row could
  // otherwise come before the road there is decided.)
  while (
    s.nextRowD - scatterLead(s, t, s.nextRowD) < s.dist + t.spawnAhead &&
    !(s.fork && s.nextRowD >= s.fork.joinD - 30) &&
    !(t.forks && !s.fork && scatterLead(s, t, s.nextRowD) > 0 && s.nextRowD >= s.nextForkD - 30)
  ) {
    // Past a fork that has not been taken yet, each branch gets its own row.
    const branches: RoadSegment[] =
      s.fork && s.nextRowD >= s.fork.d
        ? [forkBranches(s.fork).left.road, forkBranches(s.fork).right.road]
        : [roadAt(s, s.nextRowD)];
    const places: number[] = [];
    // Use the speed the bikes will roughly have when they get there: the number's, if they are still easing up to it.
    const speedThen = Math.max(s.speed, targetSpeed(s.score, t)) + 4;
    const rowGap = rowGapNow(s, t);
    // In the critical strip everything is unsmashable: each road (each branch) leaves open a run of lanes as wide as the formation.
    const strip = t.hyperspace && inHyperspace(s, s.nextRowD);
    // Scattered (tuning.hyperspaceScatter): where each pole stands, at its own distance along this row's stretch.
    const spots: number[] = [];
    const scatter = strip && t.hyperspaceScatter;
    if (!strip) s.poleGap = null;
    for (const road of branches) {
      const laneCount = road.right - road.left + 1;
      const blocked = pickBlockedCount(s, laneCount);
      if (scatter) {
        for (const p of scatterPoles(s, t, road, laneCount, blocked, s.nextRowD - rowGap, s.nextRowD, speedThen, branches.length > 1)) {
          places.push(p.lane);
          spots.push(p.d);
        }
      } else if (strip) places.push(...hyperspacePlaces(s, road, laneCount, blocked));
      else for (const lane of shuffledLanes(s.rng, laneCount).slice(0, blocked)) places.push(road.left + lane);
    }
    // Now and then a cone column begins here (tuning.coneEvery), in the city on one road.
    // ... or a market (tuning.marketEvery), on the bottom level.
    if (t.marketEvery > 0 && !s.market && !s.cones && !strip && branches.length === 1 && s.time >= s.nextMarketT) planMarket(s, t, Math.max(branches[0].d + 2, s.nextRowD), speedThen);
    if (t.coneEvery > 0 && !s.cones && !s.market && branches.length === 1 && s.time >= s.nextConeT) planCones(s, t, Math.max(branches[0].d + 2, s.nextRowD), speedThen);
    // Now and then the row is a smash wall instead. The ordinary row's numbers are drawn all the
    // same (and thrown away), so every other row of a seeded run is as it would have been.
    const wallPrime = t.smashWalls && !strip && branches.length === 1 && s.rows >= s.nextWallRow ? chooseWall(s, t, Math.max(branches[0].d + 2, s.nextRowD)) : 0;
    const row: Obstacle[] = [];
    for (const [k, lane] of places.entries()) {
      const level = strip ? POLE_LEVEL : pickLevel(s, t);
      const isRider = !strip && s.rows >= t.ridersFromRow && chance(s.rng, t.riderChance);
      // With stages (tuning.stages), the drawn class from the stage and the prime's size against your number; running cars
      // only on the street and in industry (Ed: "all the cars have run away").
      const staged = !strip && !isRider && t.stages && t.sizeClasses ? stageClassFor(s, t, level, s.score, s.rows, lane) : null;
      const kind: ObstacleKind = strip ? 'pole' : isRider ? 'rider' : staged
        ? (staged.stage === 'street' || staged.stage === 'industry' ? trafficKind(s, t, kindForClass(staged.cls), s.rows, lane) : kindForClass(staged.cls))
        : trafficKind(s, t, machineKind(s, t, level, s.rows, lane), s.rows, lane);
      const car = kind === 'traffic';
      const v = isRider ? range(s.rng, t.riderSpeed[0], t.riderSpeed[1]) : car ? range(s.trafficRng, t.trafficSpeed[0], t.trafficSpeed[1]) : 0;
      // Staggered, but never back onto the stretch before this one began.
      const d = scatter ? spots[k] : Math.max(branches[0].d + 2, s.nextRowD + range(s.rng, -t.rowJitter, t.rowJitter));
      const think = isRider ? range(s.rng, 0.5, 2.5) : car ? range(s.trafficRng, 0.5, 2.5) : 0;
      // Nothing stands in a jump ramp's lane just before or after it (the numbers are drawn all the same,
      // so the rest of a seeded run is unchanged). An enemy rider moves, so it gets room to brake too.
      // A big machine counts its whole length: none of it in a ramp's clear stretch, nor back in the clear
      // road after a respawn.
      const big = isMachine(kind) ? reachOf(kind) : 0;
      // (A running car likewise, its whole length too.)
      if (nearRamp(s, t, lane, d, isRider ? 10 : car ? 10 + reachOf(kind) : big)) continue;
      // (the puzzle field: no scattered poles, only each jump's awkward ones: puzzlePoles; with arches, scattered again,
      // but never in an arch's lanes over its clear stretch)
      // (with arches the strip's poles are the snake's alone: snakePoles)
      if (t.hyperspacePuzzle && strip) continue;
      if (big && d - big <= s.clearRoadTo) continue;
      // Nothing on an open drawbridge's bascule, whatever its length (an enemy rider may still ride on to it).
      if (onDrawbridge(s, t, d, reachOf(kind))) continue;
      row.push({
        id: s.nextId++,
        kind,
        row: s.rows,
        lane,
        d,
        level,
        size: strip ? sizeForLevel(61) : sizeForLevel(level),
        passed: false,
        v,
        targetV: v,
        targetLane: lane,
        signal: 0,
        think,
        ...(staged ? { cls: staged.cls, stage: staged.stage } : {}),
      });
    }
    if (!wallPrime && !strip) addBigVariety(s, t, row, branches);
    if (wallPrime) {
      const wd = Math.max(branches[0].d + 2, s.nextRowD);
      const gate = chooseGate(s, t, wd, wallPrime, row);
      const mixed = gate ? null : chooseMixedRow(s, t, wd);
      if (mixed) placeMixedRow(s, wd, mixed);
      else placeWall(s, wd, wallPrime, t, gate);
      s.wallCount++;
      s.nextWallRow = s.rows + int(s.wallRng, t.wallGapMin, Math.max(t.wallGapMin, t.wallGapMax));
    } else {
      if (bigMachines(t) && !strip) trioUp(s, t, row, branches);
      if (t.wideVehicles > 0 && !strip) wideUp(s, t, row, branches);
      if (t.mechGiants > 0 && !strip) giantUp(s, t, row, branches);
      if (t.twoLane && !strip) pairUp(s, t, row, branches);
      if (bigMachines(t) && !strip && (t.mechStomp > 0 || t.mechLift > 0)) footUp(s, t, row, branches);
      if (bigMachines(t) && !strip && t.duelPairs > 0) duelUp(s, t, row, branches);
      if (bigMachines(t) && !strip && t.mechPairs > 0) mechPairUp(s, t, row, branches);
      if (t.mergeFair && !t.passable && !strip && branches.length === 1) keepReachableLane(s, t, row, speedThen);
      if (bigMachines(t) && !strip && t.mechWalk > 0) walkUp(s, t, row, branches);
      if (s.cones && !strip) fitConeRow(s, t, row);
      // (nothing of a row from a little before a market to past it: the market is the road there)
      // (and no rider or car too close before it to stop short of it: marketCap)
      if (s.market) dropPieces(row, (o) => moves(o) && o.d < s.market!.clearTo && !marketStoppable(s.market!, o));
      // Last, the one fairness check (tuning.passable): the road around the row can be got through.
      if (!strip) passRow(s, t, row);
      if (!(s.market && row.some((o) => o.d + reachAlong(o, t)[1] > s.market!.quietFrom && o.d - reachAlong(o, t)[0] < s.market!.clearTo))) s.obstacles.push(...row);
    }
    s.rows++;
    s.nextRowD += rowGap;
    if (s.cones && s.cones.placed >= s.cones.pieces.length && s.nextRowD > s.cones.clearTo + t.rowJitter + WAY_REACH) s.cones = null;
  }
  if (s.cones) placeCones(s, t);
  if (s.market) placeMarket(s, t);
  // (kept until the bikes are well past it: its sound fades by it)
  if (s.market && s.market.placed >= s.market.pieces.length && s.dist > s.market.clearTo + 200 && s.nextRowD > s.market.clearTo) s.market = null;
}

/**
 * The lanes of the road at `d` you can be in by then (tuning.mergeFair), when the road there gained lanes a short way
 * before it (a merge, or a road widening): those you rode in before the change, and as many beyond them either side as
 * there was time to cross (mergeReact seconds to see them, then a lane per laneChangeTime). Null where the road has
 * not changed within that reach, or every lane can be reached.
 */
export function reachableLanes(s: SimState, t: Tuning, d: number, speed: number): number[] | null {
  let i = s.road.length - 1;
  while (i > 0 && s.road[i].d > d) i--;
  if (i === 0) return null;
  const road = s.road[i];
  const before = s.road[i - 1];
  const time = (d - road.d) / Math.max(1, speed);
  const k = Math.max(0, Math.floor((time - t.mergeReact) / t.laneChangeTime));
  const lo = Math.max(road.left, before.left - k);
  const hi = Math.min(road.right, before.right + k);
  if (lo <= road.left && hi >= road.right) return null;
  const lanes: number[] = [];
  for (let l = lo; l <= hi; l++) lanes.push(l);
  return lanes;
}

/**
 * A row just past a merge (tuning.mergeFair; Ed, 2026-12-10: "Unfair lane block"): if it shuts every lane you can
 * reach in time (reachableLanes), the one of those nearest a lane it leaves open is cleared, whole pieces with it.
 * Until rules 11 a row could stand 2 m past a merge with its only open lane among the merge's new lanes.
 */
function keepReachableLane(s: SimState, t: Tuning, row: Obstacle[], speed: number): void {
  if (!row.length) return;
  const d = Math.min(...row.map((o) => o.d - reachOf(o.kind)));
  const lanes = reachableLanes(s, t, d, speed);
  if (!lanes) return;
  const shut = (l: number) => row.some((o) => Math.abs(o.lane - l) < 0.6 && passageOf(o) !== l);
  if (lanes.some((l) => !shut(l))) return;
  const road = roadAt(s, d);
  const open: number[] = [];
  for (let l = road.left; l <= road.right; l++) if (!shut(l)) open.push(l);
  const dist = (l: number) => (open.length ? Math.min(...open.map((x) => Math.abs(x - l))) : 0);
  const lane = lanes.reduce((a, b) => (dist(b) < dist(a) ? b : a));
  // Everything in that lane goes, and every lane of the pieces it belongs to.
  dropPieces(row, (o) => Math.abs(o.lane - lane) < 0.6);
}

/** A uniform number from 0 to 1 for cone column `k`'s choice `what`: its own dice, so nothing else in a seeded run moves. */
function coneDice(s: SimState, k: number, what: number): number {
  return hash3(s.seed ^ 0x2c0e5, k, what) / 2 ** 32;
}

/**
 * When the next cone column may begin, in `time` (tuning.coneEvery): the first within 0.4 to 1 of coneEvery from the
 * start, each after that 0.6 to 1.4 of it after the last began. Never with coneEvery 0.
 */
function coneWait(s: SimState, t: Tuning): number {
  if (!(t.coneEvery > 0)) return Infinity;
  const u = coneDice(s, s.coneCount, 0);
  return s.time + t.coneEvery * (s.coneCount === 0 ? 0.4 + 0.6 * u : 0.6 + 0.8 * u);
}

/** The lanes a thing on the road stands in or reaches into: every lane of its piece. */
function piecesLanes(o: Obstacle): number[] {
  return o.trioLanes ?? (o.pairLane !== undefined ? [o.lane, o.pairLane] : [o.lane]);
}

/** How far back and ahead along the road a thing reaches, metres from its place, a walking mech's whole walk included. */
function reachAlong(o: Obstacle, t: Tuning): [number, number] {
  const r = reachOf(o.kind);
  const walk = o.walk ? t.mechWalkReach : 0;
  return [r + (o.walk?.dir === -1 ? walk : 0), r + (o.walk?.dir === 1 ? walk : 0)];
}

/**
 * Whether a cone column may stand in `lanes` from `from` to `to` (tuning.coneEvery): on one road with no fork, merge or
 * widening from well before it to past it, clear of every jump ramp's clear stretches, of open drawbridges, of
 * hyperspace and of the clear road after a respawn, with no smash wall on it.
 */
export function coneSpanFree(s: SimState, t: Tuning, from: number, to: number, speed: number): boolean {
  if (from - 10 <= s.clearRoadTo) return false;
  // (nor near a market)
  if (s.market && to > s.market.quietFrom - 60 && from < s.market.clearTo + 60) return false;
  if (t.hyperspace && nearHyperspace(s, from, to)) return false;
  // No fork's split within a few seconds after it, and no merge (nor any change of the road) within a few seconds before it.
  const forkClear = Math.max(t.wallForkClear, 40 + 2.5 * speed);
  if (s.fork ? to + forkClear > s.fork.d : t.forks && to + forkClear > s.nextForkD) return false;
  const mergeClear = 30 + 3 * speed;
  for (const r of s.road) if (r.d > from - mergeClear && r.d <= to + forkClear) return false;
  const after = rampClearAfter(s, t);
  if (s.ramps.some((r) => !r.passed && r.d + after + 20 > from && r.d - rampClearBefore(r, t) - 20 < to)) return false;
  if (onDrawbridge(s, t, (from + to) / 2, (to - from) / 2 + 10)) return false;
  if (s.walls.some((w) => !w.done && w.d > from - 30 && w.d < to + 30)) return false;
  return true;
}

/**
 * A cone column is due (tuning.coneEvery): plan one from about `d` on, its cones spaced so that at `speed` the bikes
 * meet coneHitRate a second, in one lane or (coneTwinShare of them, on four lanes or more) two side by side, starting
 * past anything already standing in those lanes. If the road there will not take it, nothing: it is tried again at the
 * next row.
 */
function planCones(s: SimState, t: Tuning, d: number, speed: number): void {
  const road = roadAt(s, d);
  const width = road.right - road.left + 1;
  if (width < 3) return;
  const k = s.coneCount;
  const u = coneDice(s, k, 3);
  const of: ColumnKind = u < t.columnJamShare ? 'jam' : u < t.columnJamShare + t.columnPlatoonShare ? 'platoon' : 'cones';
  const twin = width >= 4 && coneDice(s, k, 1) < t.coneTwinShare;
  const n = twin ? 2 : 1;
  const left = road.left + Math.min(width - n, Math.floor(coneDice(s, k, 2) * (width - n + 1)));
  const lanes = twin ? [left, left + 1] : [left];
  // (past anything already standing in or reaching into those lanes, a walking mech's whole walk too)
  let from = d;
  for (const o of s.obstacles) {
    if (moves(o) || !piecesLanes(o).some((l) => lanes.includes(l))) continue;
    from = Math.max(from, o.d + reachAlong(o, t)[1] + 4);
  }
  if (!placeConeColumn(s, t, lanes, from, speed, true, of)) return;
  s.nextConeT = coneWait(s, t);
}

/** The kind a column's piece of drawn class `cls` stands as (its hit-box): the size class's. */
function columnKind(cls: SizeClass): ObstacleKind {
  return kindForClass(cls);
}

/**
 * The pieces of a column of `of` in `lanes` from `from` on, spaced for `speed`: cones coneCount a lane, `gap` apart; a
 * jam's vehicles (columnVehicles a lane: cars, a fifth vans, a fifth buses) and a platoon's tanks (battle tanks, a
 * quarter scout tanks) nose to tail, columnBumper metres between, each lane's run its own. Its own dice.
 */
function columnPieces(s: SimState, t: Tuning, of: ColumnKind, id: number, lanes: number[], from: number, gap: number): ColumnPiece[] {
  const pieces: ColumnPiece[] = [];
  lanes.forEach((_, k) => {
    if (of === 'cones') {
      const count = Math.max(1, Math.round(t.coneCount));
      for (let i = 0; i < count; i++) pieces.push({ d: from + i * gap + (k === 1 ? gap / 2 : 0), k, i, cls: 'cone', level: 2 });
      return;
    }
    const count = Math.max(1, Math.round(t.columnVehicles));
    // (the second lane's run starts half a car on, so the two are not side by side)
    let back = from + (k === 1 ? 2.5 : 0);
    for (let i = 0; i < count; i++) {
      const u = hash3(s.seed ^ 0x6a7c0, id * 8 + k, i) / 2 ** 32;
      const cls: SizeClass = of === 'jam' ? (u < 0.2 ? 'truck' : u < 0.4 ? 'van' : 'car') : u < 0.25 ? 'van' : 'truck';
      const reach = reachOf(columnKind(cls));
      // (its prime: one of its class's, by the column's own dice: 17 or 19 for a car, 23, 29 or 31 for a van or scout
      // tank, 37, 41 or 43 for a bus or battle tank)
      const primes = classPrimes(cls);
      const level = primes[hash3(s.seed ^ 0x6a7c1, id * 8 + k, i) % primes.length];
      pieces.push({ d: back + reach, k, i, cls, level });
      back += 2 * reach + t.columnBumper;
    }
  });
  return pieces.sort((a, b) => a.d - b.d);
}

/**
 * Plan a column of `of` (cones unless said) in `lanes` from `from` on, spaced for `speed` (tuning.coneEvery), if the road
 * takes it (coneSpanFree; `check` false stands it regardless, for review: `?cones=near`, `?jam=near`, `?platoon=near`).
 * No jump ramp is stood on it, nor a smash wall; its pieces are placed as the road ahead comes within spawnAhead.
 * Returns it, or null.
 */
export function placeConeColumn(s: SimState, t: Tuning, lanes: number[], from: number, speed: number, check = false, of: ColumnKind = 'cones'): ConeColumn | null {
  const gap = Math.max(t.coneMinGap, speed / Math.max(1, t.coneHitRate));
  const id = s.coneCount + 1;
  const pieces = columnPieces(s, t, of, id, lanes, from, gap);
  const last = pieces[pieces.length - 1];
  const to = last.d + reachOf(columnKind(last.cls)) - reachOf('cone');
  if (check && !coneSpanFree(s, t, from, to, speed)) return null;
  s.coneCount = id;
  const c: ConeColumn = { id, of, lanes: [...lanes], from, to, gap, pieces, clearTo: to + 0.6 * speed + 6, placed: 0 };
  s.cones = c;
  // No ramp whose run-up, lip or landing reaches it (the landing as the bikes may ride by then), and no smash wall.
  s.noRamp.push({ from: from - 1.5 * rampClearAfter(s, t) - 20, to: c.clearTo + 20 });
  s.noWall.push({ from: from - 40, to: c.clearTo + 20 });
  // Nothing already standing in its lanes over its length (at once only for review; planned, it starts past them).
  if (!check) s.obstacles = s.obstacles.filter((o) => !(lanes.includes(Math.round(o.lane)) && o.d + reachOf(o.kind) > from - 6 && o.d < c.clearTo));
  placeCones(s, t);
  return c;
}

/** Place the column's pieces as far as the road ahead is planned (spawnAhead): none on the clear road after a respawn. */
function placeCones(s: SimState, t: Tuning): void {
  const c = s.cones!;
  while (c.placed < c.pieces.length) {
    const p = c.pieces[c.placed];
    if (p.d > s.dist + t.spawnAhead) return;
    c.placed++;
    const kind = columnKind(p.cls);
    if (p.d - reachOf(kind) <= s.clearRoadTo || (t.hyperspace && inHyperspace(s, p.d))) continue;
    const lane = c.lanes[p.k];
    const piece: Obstacle = {
      id: s.nextId, kind, row: s.rows, lane, d: p.d, level: p.level, size: sizeForLevel(p.level), passed: false,
      v: 0, targetV: 0, targetLane: lane, signal: 0, think: 0, cls: p.cls, cone: { col: c.id, of: c.of, k: p.k, i: p.i },
    };
    // (tuning.passable: a piece that would shut the road where it could be got through is left out)
    if (t.passable && !passable(s, t, p.d, { extra: [piece] }) && passable(s, t, p.d)) {
      passCounts.piecesLeftOut++;
      continue;
    }
    s.nextId++;
    s.obstacles.push(piece);
  }
}

/**
 * A row alongside a cone column (tuning.coneEvery): nothing of it stands in the column's lanes (whole pieces go), and it
 * leaves a lane open beside them: if it shuts every other lane, the one nearest the column is cleared. So the column,
 * counted as shutting its lanes, never shuts the last way through.
 */
function fitConeRow(s: SimState, t: Tuning, row: Obstacle[]): void {
  const c = s.cones!;
  const into = (o: Obstacle) => {
    const [back, ahead] = reachAlong(o, t);
    return o.d + ahead > c.from - 4 && o.d - back < c.clearTo && piecesLanes(o).some((l) => c.lanes.includes(l));
  };
  dropPieces(row, into);
  // (with tuning.passable the row's own fairness is passRow's, which counts the column's pieces as they stand)
  if (t.passable || !row.some((o) => o.d - reachAlong(o, t)[0] < c.clearTo)) return;
  const d = Math.min(...row.map((o) => o.d));
  const road = roadAt(s, d);
  const shut = (l: number) => row.some((o) => Math.abs(o.lane - l) < 0.6 && passageOf(o) !== l);
  const others: number[] = [];
  for (let l = road.left; l <= road.right; l++) if (!c.lanes.includes(l)) others.push(l);
  if (!others.length || others.some((l) => !shut(l))) return;
  const near = (l: number) => Math.min(...c.lanes.map((x) => Math.abs(x - l)));
  const lane = others.reduce((a, b) => (near(b) < near(a) ? b : a));
  dropPieces(row, (o) => Math.abs(o.lane - lane) < 0.6 || piecesLanes(o).includes(lane));
}

/**
 * When the next market may begin, in `time` (tuning.marketEvery): the first within 0.5 to 1 of marketEvery from the
 * start, each after that 0.6 to 1.4 of it after the last began. Never with marketEvery 0. Its own dice.
 */
function marketWait(s: SimState, t: Tuning): number {
  if (!(t.marketEvery > 0)) return Infinity;
  const u = hash3(s.seed ^ 0x3a4e7, s.marketCount, 0) / 2 ** 32;
  return s.time + t.marketEvery * (s.marketCount === 0 ? 0.5 + 0.5 * u : 0.6 + 0.8 * u);
}

/**
 * A market's stalls, `rows` rows of `lanes` lanes (Ed: "irregular rows and blocks with empty lanes, little squares, etc"):
 * blocks one to three lanes wide (mostly one or two) and one to four rows long, dropped at random places by the market's
 * dice `u` until about 55% of the road is stall, never overlapping, half of them kept a cell clear of the others (so
 * small squares and gaps open between them), and never shutting a row's last open lane. A third of markets keep one lane
 * empty the whole way. Returns, for each row, which lanes have a stall.
 */
export function marketGrid(lanes: number, rows: number, u: (i: number) => number): boolean[][] {
  const grid = Array.from({ length: rows }, () => new Array<boolean>(lanes).fill(false));
  const empty = u(0) < 0.35 ? Math.floor(u(1) * lanes) : -1;
  const target = 0.55 * lanes * rows;
  let filled = 0;
  let n = 2;
  for (let tries = 0; tries < lanes * rows * 3 && filled < target; tries++) {
    const wu = u(n++);
    const w = Math.min(lanes - 1, wu < 0.55 ? 1 : wu < 0.92 ? 2 : 3);
    const len = 1 + Math.floor(u(n++) * 4);
    if (w < 1 || len > rows) continue;
    const l0 = Math.floor(u(n++) * (lanes - w + 1));
    const r0 = Math.floor(u(n++) * (rows - len + 1));
    const margin = u(n++) < 0.5 ? 1 : 0;
    let ok = true;
    for (let r = r0 - margin; r < r0 + len + margin && ok; r++) {
      for (let l = l0 - margin; l < l0 + w + margin && ok; l++) {
        if (r < 0 || r >= rows || l < 0 || l >= lanes) continue;
        if (grid[r][l] || ((l === empty) && r >= r0 && r < r0 + len && l >= l0 && l < l0 + w)) ok = false;
      }
    }
    // (every row keeps an open lane: as any row does)
    for (let r = r0; r < r0 + len && ok; r++) if (grid[r].filter((x, l) => !x && !(l >= l0 && l < l0 + w)).length === 0) ok = false;
    if (!ok) continue;
    for (let r = r0; r < r0 + len; r++) for (let l = l0; l < l0 + w; l++) grid[r][l] = true;
    filled += w * len;
  }
  return grid;
}

/**
 * A market is due (tuning.marketEvery): plan one from about `d` on, if the road there is on its bottom level, three
 * lanes or more, and will take it. Otherwise it is tried again at the next row.
 */
function planMarket(s: SimState, t: Tuning, d: number, speed: number): void {
  if (!placeMarket0(s, t, d, speed, true)) return;
  s.nextMarketT = marketWait(s, t);
}

/**
 * Plan a market from `from` on across the road there, by the rules (`check`: on the bottom level, three lanes or more,
 * coneSpanFree's rules for its whole stretch, clear of a column, and no river crossing near it, so never on a bridge)
 * or for review (`?market=near`): 14 to 22 rows, its stalls laid by its own dice (marketGrid). Rows stop a little before
 * it: riders and cars stop short of it (`stopAt`, 20 m and 0.8 s of riding before it), and rows from 10 m before that to
 * 0.6 s past it are not placed. No ramp or smash wall stands on it. Riders and cars that could not stop short, and
 * anything over it, are taken off the road (it is planned spawnAhead on). Returns it, or null.
 */
export function placeMarket0(s: SimState, t: Tuning, from: number, speed: number, check = false): Market | null {
  const road = roadAt(s, from);
  if (check && (road.level !== 0 || road.right - road.left < 2)) return null;
  const id = s.marketCount + 1;
  const u = (i: number) => hash3(s.seed ^ 0x3a4e8, id, i) / 2 ** 32;
  const stopAt = from - 20 - 0.8 * speed;
  const quietFrom = stopAt - 10;
  const rows = 14 + Math.floor(u(0) * 9);
  const grid = marketGrid(road.right - road.left + 1, rows, (i) => u(100 + i));
  const to = from + (rows - 1) * t.marketPitch;
  const clearTo = to + 0.6 * speed + 6;
  if (check) {
    if (!coneSpanFree(s, t, quietFrom, clearTo, speed)) return null;
    if (s.cones && clearTo > s.cones.from - 60 && quietFrom < s.cones.clearTo + 60) return null;
    // (nor over the tail of a column already placed)
    if (s.obstacles.some((o) => o.cone && o.d + 0.6 * speed + 66 > quietFrom)) return null;
    if (s.crossings.some((c) => { const [a, b] = crossingReach(c); return b > quietFrom - 40 && a < clearTo + 40; })) return null;
  }
  const pieces: Market['pieces'] = [];
  grid.forEach((row, r) => row.forEach((stall, l) => stall && pieces.push({ d: from + r * t.marketPitch, lane: road.left + l, i: r })));
  s.marketCount = id;
  const m: Market = { id, from, to, pitch: t.marketPitch, rows, left: road.left, right: road.right, grid, pieces, quietFrom, stopAt, clearTo, placed: 0 };
  s.market = m;
  s.noRamp.push({ from: quietFrom - 1.5 * rampClearAfter(s, t) - 20, to: clearTo + 20 });
  s.noWall.push({ from: quietFrom - 40, to: clearTo + 20 });
  s.obstacles = s.obstacles.filter((o) => !(moves(o) ? o.d < clearTo && !marketStoppable(m, o) : o.d + reachAlong(o, t)[1] > quietFrom && o.d - reachAlong(o, t)[0] < clearTo));
  placeMarket(s, t);
  return m;
}

/** Place the market's stalls as far as the road ahead is planned (spawnAhead): none on the clear road after a respawn. */
function placeMarket(s: SimState, t: Tuning): void {
  const m = s.market!;
  while (m.placed < m.pieces.length) {
    const p = m.pieces[m.placed];
    if (p.d > s.dist + t.spawnAhead) return;
    m.placed++;
    if (p.d - reachOf('skip') <= s.clearRoadTo || (t.hyperspace && inHyperspace(s, p.d))) continue;
    s.obstacles.push({
      id: s.nextId++, kind: 'skip', row: s.rows, lane: p.lane, d: p.d, level: 2, size: sizeForLevel(2), passed: false,
      v: 0, targetV: 0, targetLane: p.lane, signal: 0, think: 0, cls: 'skip', cone: { col: -m.id, of: 'market', k: p.lane - m.left, i: p.i },
    });
  }
}

/** Whether a rider or running car can still stop short of a market (`stopAt`), braking as marketCap lets it, with a margin. */
function marketStoppable(m: Market, o: Obstacle): boolean {
  return m.stopAt - (o.d + reachOf(o.kind)) > (o.v * o.v) / 12 + 5;
}

/** The most a rider or running car behind a market may go: it stops short of it (`stopAt`), never riding in. */
function marketCap(s: SimState, o: Obstacle, want: number): number {
  const m = s.market;
  if (!m || o.d > m.clearTo) return want;
  const clear = m.stopAt - (o.d + reachOf(o.kind));
  return Math.min(want, clear > 0 ? Math.sqrt(2 * 6 * clear) : 0);
}

/** Take out of a row everything `drop` picks, and every lane of the pieces each belongs to (a pair, a trio, a giant). */
function dropPieces(row: Obstacle[], drop: (o: Obstacle) => boolean): void {
  const gone = new Set<number>();
  const take = (o: Obstacle) => {
    if (gone.has(o.id)) return;
    gone.add(o.id);
    for (const id of [...(o.trio ?? []), ...(o.pair !== undefined ? [o.pair] : [])]) {
      const b = row.find((x) => x.id === id);
      if (b) take(b);
    }
  };
  for (const o of row) if (drop(o)) take(o);
  if (!gone.size) return;
  for (let i = row.length - 1; i >= 0; i--) if (gone.has(row[i].id)) row.splice(i, 1);
  for (const o of row) if (o.duel !== undefined && gone.has(o.duel)) delete o.duel;
}

/**
 * The chance, per ordinary obstacle, of one extra from the big tiers at the number n (tuning.bigVariety; Ed,
 * 2026-12-08, question 522): bigVarietyShare at 2, falling linearly in log n to 0 at bigVarietyUntil (6% at 2,
 * 3.8% at 20, 2.9% at 50, 2.2% at 100, 1.5% at 200, nothing from 980; until 2026-12-10 it ended at 200), times bigVariety.
 */
export function bigVarietyRate(n: number, t: Tuning): number {
  if (!(t.bigVariety > 0) || n >= t.bigVarietyUntil) return 0;
  const taper = 1 - Math.log(Math.max(2, n) / 2) / Math.log(t.bigVarietyUntil / 2);
  return Math.max(0, t.bigVariety * t.bigVarietyShare * taper);
}

/** A prime from the big tiers, bigVarietyMin to bigVarietyMax, on a log scale within them (r: 0 to 1). */
export function bigVarietyPrime(r: number, t: Tuning): number {
  return prevPrime(t.bigVarietyMin * Math.pow(t.bigVarietyMax / t.bigVarietyMin, Math.max(0, Math.min(1, r))));
}

/** The longest run of neighbouring lanes of a road open in a row, with `extra` lanes blocked as well. */
function longestOpenRun(road: RoadSegment, row: Obstacle[], extra: number[]): number {
  let best = 0;
  let run = 0;
  for (let l = road.left; l <= road.right; l++) {
    const shut = extra.includes(l) || row.some((o) => Math.abs(o.lane - l) < 0.6);
    run = shut ? 0 : run + 1;
    best = Math.max(best, run);
  }
  return best;
}

/**
 * Whether a row that leans on a lifting foot for its way through is fair (tuning.liftOpens; Ed, 2026-12-10: "if the lift
 * is fair"): with every lane in `shutAll` shut (lifted feet down) the road still has an open lane, or else, with only
 * `shut` shut (lifted feet up), every lane of the road is within two lanes of an open one: a reaction and two lane
 * changes (under a second) inside the foot's warning (`footLead`, 1.1 s at its cap).
 */
function liftFair(road: RoadSegment, row: Obstacle[], shut: number[], shutAll: number[]): boolean {
  if (longestOpenRun(road, row, shutAll) >= 1) return true;
  const open: number[] = [];
  for (let l = road.left; l <= road.right; l++) if (!shut.includes(l) && !row.some((o) => Math.abs(o.lane - l) < 0.6)) open.push(l);
  if (!open.length) return false;
  for (let l = road.left; l <= road.right; l++) if (!open.some((x) => Math.abs(x - l) <= 2)) return false;
  return true;
}

/**
 * Whether taking `taking` lanes of `road` in `row` keeps a long vehicle's open lanes (tuning.wideKeepsOpen): where the row
 * has a long vehicle across lanes on that road, at least wideOpen of its lanes stay open (enemy riders and running cars
 * counting as blocking). Always true without one, or with the rule off.
 */
function wideRoomKept(t: Tuning, road: RoadSegment, row: readonly Obstacle[], taking: readonly number[]): boolean {
  if (!t.wideKeepsOpen || !row.some((o) => o.slant !== undefined && o.trioLanes && o.lane >= road.left && o.lane <= road.right)) return true;
  let open = 0;
  for (let l = road.left; l <= road.right; l++) if (!taking.includes(l) && !row.some((o) => Math.abs(o.lane - l) < 0.6)) open++;
  return open >= t.wideOpen;
}

/**
 * Big variety below 200 (tuning.bigVariety): with chance bigVarietyRate × the row's ordinary obstacles, one more
 * obstacle in an open lane of the row, its prime from the big tiers (67 to 199), its kind as any such prime's
 * (so a titan may become three lanes and a pair of one class one piece, by their usual rules). Extra: nothing in
 * the row is replaced. Only where the road keeps an open run as wide as the formation (counting a titan's two
 * flanks as shut), never in the first bigVarietyFromRow rows, and by the same clear-road rules as every obstacle
 * (ramps' run-ups and landings, the road after a respawn, an open drawbridge).
 */
function addBigVariety(s: SimState, t: Tuning, row: Obstacle[], branches: RoadSegment[]): void {
  const rate = bigVarietyRate(s.score, t);
  if (!(rate > 0) || s.rows < t.bigVarietyFromRow || !row.length) return;
  const rng = s.varietyRng;
  if (!chance(rng, Math.min(1, rate * row.length))) return;
  const level = bigVarietyPrime(rand(rng), t);
  const road = branches[Math.floor(rand(rng) * branches.length)];
  const d = Math.max(branches[0].d + 2, s.nextRowD + range(rng, -t.rowJitter, t.rowJitter));
  const width = Math.max(1, Math.min(road.right - road.left, s.alive ? s.factors.length : 1));
  for (const k of shuffledLanes(rng, road.right - road.left + 1)) {
    const lane = road.left + k;
    if (row.some((o) => Math.abs(o.lane - lane) < 0.6)) continue;
    const kind = machineKind(s, t, level, s.rows, lane);
    const shut = kind === 'titan' ? [lane - 1, lane, lane + 1] : [lane];
    if (longestOpenRun(road, row, shut) < width) continue;
    // The road must be this road over the whole of its length (no lane ending under it).
    const reach = reachOf(kind) + 3;
    if ([-reach, 0, reach].some((dd) => {
      const r = s.fork && d + dd >= s.fork.d ? null : roadAt(s, d + dd);
      return r !== null && (lane < r.left || lane > r.right);
    })) continue;
    const big = isMachine(kind) ? reachOf(kind) : 0;
    if (nearRamp(s, t, lane, d, big) || d - Math.max(big, 3) <= s.clearRoadTo || onDrawbridge(s, t, d, reachOf(kind))) continue;
    const kept = keepIfPasses(s, t, row, () => {
      row.push({
        id: s.nextId++, kind, row: s.rows, lane, d, level, size: sizeForLevel(level), passed: false,
        v: 0, targetV: 0, targetLane: lane, signal: 0, think: 0, variety: true,
      });
    });
    if (kept) return;
  }
}

/**
 * Enemy riders travel the same way as you, more slowly, so you catch them up.
 * Now and then one speeds up, drops back, or changes lane. A lane change is
 * signalled first, and never starts when you are too close to react.
 * Running cars (tuning.carTraffic) are moved here too, by `moveCar`.
 */
function moveRiders(s: SimState, t: Tuning): void {
  let ranOff = false;
  gatherWay(s, t);
  for (const o of s.obstacles) {
    if (o.kind === 'traffic') {
      if (moveCar(s, t, o)) ranOff = true;
      continue;
    }
    if (o.kind !== 'rider') continue;
    // Keep to the road: move over in good time if this lane is about to end.
    const soon = lanesFor(s, o, 45);
    if (o.targetLane < soon.left || o.targetLane > soon.right) {
      o.targetLane = Math.max(soon.left, Math.min(soon.right, o.targetLane));
      o.signal = Math.min(o.signal > 0 ? o.signal : 0.3, 0.3);
    }
    const under = lanesFor(s, o, 0);
    if (o.lane < under.left - 0.6 || o.lane > under.right + 0.6) {
      o.d = -Infinity; // ran out of road: gone
      ranOff = true;
      continue;
    }
    const gap = o.d - s.dist;
    const closing = Math.max(1, s.speed - o.v);
    const timeToReach = gap / closing;

    // Something stopped in its lane ahead? Swerve round it, or brake. (A running car ahead is followed instead: below.)
    const blocker = s.obstacles.find(
      (b) => b !== o && !moves(b) && Math.abs(b.lane - o.targetLane) < 0.6 && b.d > o.d && b.d - o.d < 22,
    ) ?? (nearRamp(s, t, o.targetLane, o.d + 22, 22) ? o : undefined);
    if (blocker && o.signal <= 0 && o.lane === o.targetLane) {
      const dodge = freeLaneBeside(s, o, t);
      if (dodge !== null && timeToReach > t.riderSignalTime + 0.6) {
        o.targetLane = dodge;
        o.signal = t.riderSignalTime * 0.6;
      } else {
        o.targetV = 0;
      }
    }

    o.think -= STEP;
    if (o.think <= 0 && gap > 0 && gap < t.riderActiveRange) {
      o.think = range(s.rng, 1.2, 3.2);
      const r = rand(s.rng);
      if (r < 0.45) {
        const lane = freeLaneBeside(s, o, t);
        if (lane !== null && o.signal <= 0 && o.lane === o.targetLane && timeToReach > t.riderSignalTime + 1.0) {
          o.targetLane = lane;
          o.signal = t.riderSignalTime;
        }
      } else if (r < 0.7) {
        o.targetV = range(s.rng, t.riderFastSpeed[0], t.riderFastSpeed[1]);
      } else if (r < 0.92) {
        o.targetV = range(s.rng, t.riderSlowSpeed[0], t.riderSlowSpeed[1]);
      }
    }

    // Never as fast as you while you're riding: you always catch them eventually.
    const cap = s.alive ? Math.max(0, s.speed - t.riderBelow) : t.riderAfterCrash;
    // (and never into the back of a running car: tuning.carTraffic; none, with it off)
    const want = marketCap(s, o, wayCap(s, t, o, followCap(s, t, o, Math.min(o.targetV, cap), true)));
    o.v += Math.max(-9 * STEP, Math.min(5 * STEP, want - o.v));
    o.d += o.v * STEP;

    if (o.signal > 0) {
      o.signal = Math.max(0, o.signal - STEP);
    } else if (o.lane !== o.targetLane && Number.isInteger(o.lane) && !keepsWay(s, t, o, o.targetLane)) {
      // (the indicating is over, and the lane would now shut the last way through: called off)
      o.targetLane = o.lane;
    } else if (o.lane !== o.targetLane) {
      const move = STEP / t.riderLaneChangeTime;
      o.lane += Math.max(-move, Math.min(move, o.targetLane - o.lane));
    }
  }
  if (ranOff) s.obstacles = s.obstacles.filter((o) => o.d !== -Infinity);
}

/** How far ahead a running car looks for the end of its lane (and a fork's split), metres. */
const CAR_LOOKAHEAD = 60;

/**
 * One running car's step (tuning.carTraffic; Ed, 2026-12-10, question 569). As a rider, more deliberately: it indicates
 * trafficSignalTime (1.0 s) and takes trafficLaneChangeTime (0.7 s) to cross, at its own speeds, deciding with its own
 * random numbers. It never steers into a lane with anything close by in it (nor a ramp's lane, nor an arch's passage, nor
 * across a fork's split), and never starts moving into a lane one of your bikes is in while within trafficFairTime of
 * them at your speed (`unfairFor`): both are checked when it decides and again when the indicating ends; if either
 * fails then, it stays in its lane. It slows to stop short of anything still ahead in its lane, and follows anything
 * moving there (`followCap`). Where its lane ends (a fork taken, a lane leaving), it moves over, or stops short of the
 * end until it can. It does not drive into hyperspace: it stops short of the strip. Returns true if it ran off the road.
 */
function moveCar(s: SimState, t: Tuning, o: Obstacle): boolean {
  const rng = s.trafficRng;
  // (settled: no lane change at all, neither indicating nor crossing; crossing: on its way across, past indicating)
  const settled = o.lane === o.targetLane;
  const crossing = o.cross !== undefined;
  const reach = reachOf(o.kind);
  const under = lanesFor(s, o, 0);
  if (o.lane < under.left - 0.6 || o.lane > under.right + 0.6) {
    o.d = -Infinity; // ran out of road: gone
    return true;
  }
  const gap = o.d - s.dist;
  const closing = Math.max(1, s.speed - o.v);
  const timeToReach = gap / closing;
  const changeTime = t.trafficSignalTime + t.trafficLaneChangeTime;
  let stop = false;

  // Keep to the road: move over in good time where this lane is about to end, or stop short of its end.
  const soon = lanesFor(s, o, CAR_LOOKAHEAD);
  if (o.targetLane < soon.left || o.targetLane > soon.right) {
    const inside = Math.max(soon.left, Math.min(soon.right, o.targetLane));
    if (settled && o.signal <= 0 && carLaneFree(s, t, o, inside) && !unfairFor(s, t, o, inside)) {
      o.targetLane = inside;
      o.signal = t.trafficSignalTime;
    } else if (!crossing && o.signal > 0) {
      // (already indicating for a lane that is ending too: called off)
      o.targetLane = o.lane;
      o.signal = 0;
    }
    const end = lanesFor(s, o, reach + 25);
    if (o.lane < end.left || o.lane > end.right) stop = true;
  }

  // Something stopped in its lane ahead? Indicate and move round it if it can (it slows meanwhile: followCap).
  const blocker = s.obstacles.find((b) => {
    if (b === o || moves(b) || Math.abs(b.lane - o.lane) >= 0.6 || b.d <= o.d) return false;
    return b.d - reachOf(b.kind) - (o.d + reach) < 30;
  }) ?? (nearRamp(s, t, o.lane, o.d + 22, 22 + reach) ? o : undefined);
  if (blocker && o.signal <= 0 && settled) {
    const dodge = freeLaneBeside(s, o, t, rng);
    if (dodge !== null && timeToReach > changeTime + 0.6) {
      o.targetLane = dodge;
      o.signal = t.trafficSignalTime;
    }
  }

  o.think -= STEP;
  // It decides within riderActiveRange, or further at speed (time to indicate, cross and two seconds more, up to where
  // things are placed), so cars still change lane ahead of you at a hundred metres a second.
  const active = Math.min(t.spawnAhead, Math.max(t.riderActiveRange, closing * (changeTime + 2)));
  if (o.think <= 0 && gap > 0 && gap < active) {
    o.think = range(rng, 1.5, 3.5);
    const r = rand(rng);
    if (r < 0.4) {
      const lane = freeLaneBeside(s, o, t, rng);
      if (lane !== null && o.signal <= 0 && settled && timeToReach > changeTime + 1.0) {
        o.targetLane = lane;
        o.signal = t.trafficSignalTime;
      }
    } else if (r < 0.65) {
      o.targetV = range(rng, t.trafficFastSpeed[0], t.trafficFastSpeed[1]);
    } else if (r < 0.9) {
      o.targetV = range(rng, t.trafficSlowSpeed[0], t.trafficSlowSpeed[1]);
    }
  }

  // Never as fast as you while you're riding; short of anything ahead in its lane; never into hyperspace.
  const cap = s.alive ? Math.max(0, s.speed - t.riderBelow) : t.trafficAfterCrash;
  if (t.hyperspace && inHyperspace(s, o.d + reach + 20)) stop = true;
  const want = stop ? 0 : marketCap(s, o, wayCap(s, t, o, followCap(s, t, o, Math.min(o.targetV, cap), false)));
  o.v += Math.max(-9 * STEP, Math.min(4 * STEP, want - o.v));
  o.d += o.v * STEP;

  if (o.signal > 0) {
    o.signal = Math.max(0, o.signal - STEP);
  } else if (o.lane !== o.targetLane) {
    // The indicating is over: the move starts only if the lane is still free and it is still fair to you.
    if (!crossing && (!carLaneFree(s, t, o, o.targetLane) || unfairFor(s, t, o, o.targetLane) || !keepsWay(s, t, o, o.targetLane))) {
      o.targetLane = o.lane;
    } else {
      if (!crossing) {
        o.from = o.lane;
        o.cross = 0;
      }
      o.cross = Math.min(1, (o.cross ?? 0) + STEP / t.trafficLaneChangeTime);
      o.lane = carLaneAt(o.from ?? o.lane, o.targetLane, o.cross);
      if (o.cross >= 1) {
        delete o.from;
        delete o.cross;
      }
    }
  }
  return false;
}

/**
 * Where a running car is across the road `u` of the way (0 to 1) through a lane change from `from` to `to`: eased in
 * and out (smoothstep), so it pulls out gently and settles on the new lane's centre, never past it (Ed, 2026-12-10:
 * "cars don't swing the way that bikes do"). The drawing puts the car where the rules have it.
 */
export function carLaneAt(from: number, to: number, u: number): number {
  if (u >= 1) return to;
  const k = Math.max(0, u);
  return from + (to - from) * k * k * (3 - 2 * k);
}

/**
 * The fairness margin (tuning.trafficFairTime): whether a running car moving into `lane` now would be unfair to you:
 * one of your bikes is in that lane or moving to it (within a lane's width), and the car is alongside the formation or
 * ahead of it by less than trafficFairTime of riding at your speed (front wheels to its tail). Never while you are down.
 */
export function unfairFor(s: SimState, t: Tuning, o: Obstacle, lane: number): boolean {
  if (!s.alive || !s.factors.length) return false;
  const reach = reachOf(o.kind);
  if (o.d + reach < s.dist - t.bikeHalfLength) return false;
  const clear = o.d - reach - (s.dist + t.bikeHalfLength);
  if (clear >= s.speed * t.trafficFairTime) return false;
  for (let i = 0; i < s.factors.length; i++) {
    if (Math.abs(s.leadX + s.facing * i - lane) < 0.95 || Math.abs(s.lead + s.facing * i - lane) < 0.95) return true;
  }
  return false;
}

/**
 * The most a mover may go (`want` at most) not to run into the back of anything ahead in its lane: it can stop short of
 * a still thing, and settles behind a moving one at its speed, trafficFollowGap metres back. A rider minds only running
 * cars (`carsOnly`), so with tuning.carTraffic off nothing changes for it.
 */
function followCap(s: SimState, t: Tuning, o: Obstacle, want: number, carsOnly: boolean): number {
  const front = o.d + reachOf(o.kind);
  const crossing = o.signal <= 0 && o.lane !== o.targetLane;
  for (const b of s.obstacles) {
    if (b === o || b.d <= o.d) continue;
    if (carsOnly && b.kind !== 'traffic') continue;
    const inLane = Math.abs(b.lane - o.lane) < 0.9 || (crossing && Math.abs(b.lane - o.targetLane) < 0.9)
      || (moves(b) && b.signal <= 0 && Math.abs(b.targetLane - o.lane) < 0.6);
    if (!inLane) continue;
    const bv = moves(b) ? b.v : 0;
    const clear = b.d - reachOf(b.kind) - front - t.trafficFollowGap;
    want = Math.min(want, Math.max(0, bv + (clear > 0 ? Math.sqrt(2 * 6 * clear) : 0)));
  }
  return want;
}

/**
 * Everything solid on the road not yet passed, gathered once a step by moveRiders for shutPlaces (tuning.riderKeepsWay):
 * in order along the road, with where each was and its lane at the start of the step, and the lane of its passage
 * (a titan arch's or a giant mech's open middle; NaN for none).
 */
const wayPool: Obstacle[] = [];
let wayD = new Float64Array(64);
let wayLane = new Float64Array(64);
let wayPass = new Float64Array(64);
/** shutPlaces' scratch: which lanes of a road are shut (index from the road's left lane). */
const wayShut = new Uint8Array(64);

function gatherWay(s: SimState, t: Tuning): void {
  wayPool.length = 0;
  if (!t.riderKeepsWay || t.passable || !s.obstacles.some(moves)) return;
  // (A foot as it will be when the bikes meet it, tuning.wayFeet: a stomp to come already shut, a lift to come already open.)
  for (const c of s.obstacles) if (!c.passed && !(t.wayFeet ? footOpenWhenMet(c) : footOpen(c))) wayPool.push(c);
  const n = wayPool.length;
  if (wayD.length < n) {
    wayD = new Float64Array(n * 2);
    wayLane = new Float64Array(n * 2);
    wayPass = new Float64Array(n * 2);
  }
  // In order along the road (insertion: the obstacles are nearly in order already), ties by id.
  for (let i = 1; i < n; i++) {
    const c = wayPool[i];
    let j = i - 1;
    while (j >= 0 && (wayPool[j].d > c.d || (wayPool[j].d === c.d && wayPool[j].id > c.id))) {
      wayPool[j + 1] = wayPool[j];
      j--;
    }
    wayPool[j + 1] = c;
  }
  for (let i = 0; i < n; i++) {
    const c = wayPool[i];
    wayD[i] = c.d;
    wayLane[i] = c.lane;
    wayPass[i] = passageOf(c) ?? NaN;
  }
}

/** The first of wayPool at or past d along the road. */
function wayFrom(d: number): number {
  let lo = 0;
  let hi = wayPool.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (wayD[mid] < d) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/**
 * The places where everything else on the road shuts every lane but `lane` of the road `o` is on (tuning.riderKeepsWay),
 * between `lo` and `hi` along the road: for each, `each` is told where it is and how close `o` may come to it in `lane`
 * (the room to ride past `o` and change lane before it: riderWayTime of your riding, the two things' lengths and your
 * bike's).
 */
function shutPlaces(s: SimState, t: Tuning, o: Obstacle, lane: number, lo: number, hi: number, each: (d: number, room: number) => void): void {
  const base = reachOf(o.kind) + 2 * t.bikeHalfLength + s.speed * t.riderWayTime;
  const n = wayPool.length;
  for (let i = wayFrom(lo); i < n && wayD[i] < hi; i++) {
    const bd = wayD[i];
    if (bd <= lo || Math.abs(wayLane[i] - lane) < 0.6 || wayPool[i] === o) continue;
    const room = base + reachOf(wayPool[i].kind);
    const road = lanesFor(s, o, bd - o.d);
    if (lane < road.left || lane > road.right || road.left === road.right) continue;
    // (which lanes of the road something shuts near it; then whether that is every lane but `lane`)
    const need = road.right - road.left;
    let count = 0;
    wayShut.fill(0, 0, need + 1);
    for (let j = wayFrom(bd - room); j < n && wayD[j] < bd + room && count < need; j++) {
      if (wayD[j] - bd <= -room) continue;
      const cl = wayLane[j];
      for (let l = Math.ceil(cl - 0.6); l <= cl + 0.6 && l <= road.right; l++) {
        if (l === lane || l < road.left || wayShut[l - road.left] || Math.abs(cl - l) >= 0.6 || wayPass[j] === l || wayPool[j] === o) continue;
        wayShut[l - road.left] = 1;
        count++;
      }
    }
    if (count === need) each(bd, room);
  }
}

/**
 * How often the one fairness check changed something (tuning.passable), counted for the tests and the rates report: a
 * tally only, nothing in a run reads it.
 */
export const passCounts = { rowLanesCleared: 0, changesRefused: 0, piecesLeftOut: 0, swervesRefused: 0, holds: 0 };

/** The speed the rules judge passing at: the bikes' own, or their number's if they are still easing up to it (as rows are placed). */
function passSpeed(s: SimState, t: Tuning): number {
  return Math.max(s.speed, targetSpeed(s.score, t)) + 4;
}

/** What `passable` takes: the things to count (more than the road's own, some left out), and where to look. */
export interface PassOptions {
  /** things not (yet) on the road, counted as well; one with the id of a thing on the road stands in for it */
  extra?: readonly Obstacle[];
  /** things on the road to leave out */
  without?: ReadonlySet<number>;
  /** at a fork not yet taken, only this branch (else each branch must pass) */
  branch?: 'left' | 'right';
  /** where the stretch starts and ends along the road (by default a row's gap and more before `d`, a little past it) */
  lo?: number;
  hi?: number;
  /** things whose footprint reaches further ahead than they stand, by so many metres: a rider or car that may ride on */
  stretch?: ReadonlyMap<number, number>;
}

/**
 * The one fairness check (tuning.passable; Ed, 2026-12-10, question 598): can the bikes get through the road around `d`,
 * from any lane they could be in at the stretch's start, with everything as it will be when they meet it? Things count as
 * they will be when met: a stomp to come down, a lift to come up (but its lane only counted on from mergeReact seconds
 * after it lifts), a walking mech over the whole of its walk, a rider or car in both lanes while it changes; each padded
 * along the road by passPad seconds of riding and your bike's length; a piece's neighbouring lanes joined, as collide
 * judges them. A lane that comes onto the road (a merge, a widening) is counted on from mergeReact seconds after it
 * appears. Smash walls and mixed rows are left out, and so is any stretch near hyperspace (each has its own rules).
 * Always true with tuning.passable off.
 */
export function passable(s: SimState, t: Tuning, d: number, o: PassOptions = {}): boolean {
  if (!t.passable) return true;
  return passBlock(s, t, d, o) === null;
}

/** Where the road around `d` shuts (passable), or null if it can be got through. */
export function passBlock(s: SimState, t: Tuning, d: number, o: PassOptions = {}): number | null {
  const speed = passSpeed(s, t);
  const gap = rowGapNow(s, t);
  const lo = o.lo ?? d - 1.3 * gap - 20;
  const hi = o.hi ?? d + 0.6 * gap + 20;
  if (t.hyperspace && nearHyperspace(s, lo - 50, hi + 50)) return null;
  const fork = s.fork && s.fork.d < hi ? s.fork : null;
  const names: ('left' | 'right' | null)[] = fork ? (o.branch ? [o.branch] : ['left', 'right']) : [null];
  const items = passItems(s, o, lo, hi);
  for (const name of names) {
    const br = fork && name ? forkBranches(fork)[name] : null;
    const lanesAt = (x: number): RoadSegment => (br && fork && x >= fork.d ? (x < fork.joinD ? br.road : br.joined) : roadAt(s, x));
    const prints = passPrints(s, t, items, lo, hi, speed, lanesAt, fork ? [fork.d, fork.joinD] : [], o.stretch);
    const at = shutAt(lo, hi, speed, t.laneChangeTime, lanesAt, prints);
    if (at !== null) return at;
  }
  return null;
}

/** The things `passable` counts between lo and hi (a walking mech's whole walk; anything near enough to reach in). */
function passItems(s: SimState, o: PassOptions, lo: number, hi: number): Obstacle[] {
  const out: Obstacle[] = [];
  const replaced = new Set(o.extra?.map((x) => x.id) ?? []);
  const near = (x: Obstacle) => x.d + WAY_REACH + 30 + (o.stretch?.get(x.id) ?? 0) > lo && x.d - WAY_REACH - 30 < hi;
  for (const x of s.obstacles) if (!x.passed && !replaced.has(x.id) && !o.without?.has(x.id) && near(x)) out.push(x);
  for (const x of o.extra ?? []) if (!x.passed && near(x)) out.push(x);
  return out;
}

/** The ids of `row` that `pick` takes, with every lane of the pieces each belongs to (as dropPieces takes them). */
function pieceIds(row: readonly Obstacle[], pick: (o: Obstacle) => boolean): Set<number> {
  const ids = new Set<number>();
  const take = (o: Obstacle) => {
    if (ids.has(o.id)) return;
    ids.add(o.id);
    for (const id of [...(o.trio ?? []), ...(o.pair !== undefined ? [o.pair] : [])]) {
      const b = row.find((x) => x.id === id);
      if (b) take(b);
    }
  };
  for (const o of row) if (pick(o)) take(o);
  return ids;
}

/** Whether the road around the row being placed (at s.nextRowD) can be got through with `row` on it (passable). */
function rowPasses(s: SimState, t: Tuning, row: readonly Obstacle[]): boolean {
  return passable(s, t, s.nextRowD, { extra: row });
}

/**
 * A change to the row being placed (pairing, stomping, walking...), kept only if the road can still be got through with
 * it, or could not be without it either (tuning.passable; the row is made fair at the end, passRow). `undo` puts back
 * the caller's own bookkeeping. Returns whether it was kept. With passable off, the change is simply made.
 */
function keepIfPasses(s: SimState, t: Tuning, row: Obstacle[], change: () => void, undo?: () => void): boolean {
  if (!t.passable) {
    change();
    return true;
  }
  const before = row.slice();
  const fields = row.map((o) => ({ ...o }));
  const id = s.nextId;
  const restore = () => {
    row.length = 0;
    row.push(...before);
    before.forEach((o, i) => {
      for (const k of Object.keys(o)) if (!(k in fields[i])) delete (o as unknown as Record<string, unknown>)[k];
      Object.assign(o, fields[i]);
    });
    s.nextId = id;
    undo?.();
  };
  change();
  if (rowPasses(s, t, row)) return true;
  restore();
  if (rowPasses(s, t, row)) {
    passCounts.changesRefused++;
    return false;
  }
  // (the road was shut without it too: the change is made, and passRow sees to the row)
  change();
  return true;
}

/**
 * The row being placed is made fair (tuning.passable; Ed, 2026-12-10, question 598): while the road around it cannot be
 * got through, a lane of it is cleared, whole pieces with it: the one that opens a way if one does, else the one
 * nearest a lane the row leaves open, and again. Nothing is cleared where the road is shut without the row (the row is
 * not to blame). Stands in for mergeFair and the open-lane rule of a row beside a cone column.
 */
function passRow(s: SimState, t: Tuning, row: Obstacle[]): void {
  if (!t.passable || !row.length || row.some((o) => o.wall !== undefined)) return;
  if (rowPasses(s, t, row) || !rowPasses(s, t, [])) return;
  for (let guard = 0; guard < 16 && row.length && !rowPasses(s, t, row); guard++) {
    const lanes = [...new Set(row.map((o) => Math.round(o.lane)))].sort((a, b) => a - b);
    const open = (l: number) => !row.some((o) => Math.abs(o.lane - l) < 0.6);
    const nearOpen = (l: number) => {
      let best = Infinity;
      for (let k = 1; k < 12; k++) if (open(l - k) || open(l + k)) return k;
      return best;
    };
    lanes.sort((a, b) => nearOpen(a) - nearOpen(b) || a - b);
    let lane = lanes.find((l) => {
      const ids = pieceIds(row, (o) => Math.abs(o.lane - l) < 0.6);
      return rowPasses(s, t, row.filter((o) => !ids.has(o.id)));
    });
    if (lane === undefined) lane = lanes[0];
    const ids = pieceIds(row, (o) => Math.abs(o.lane - lane) < 0.6);
    dropPieces(row, (o) => ids.has(o.id));
    passCounts.rowLanesCleared++;
  }
}

/** The footprints of `items` (passable), and the stretches a new lane or a lifting foot's lane cannot yet be counted on. */
function passPrints(s: SimState, t: Tuning, items: readonly Obstacle[], lo: number, hi: number, speed: number, lanesAt: (x: number) => RoadSegment, cuts: number[], stretch?: ReadonlyMap<number, number>): Footprint[] {
  const prints: Footprint[] = [];
  const cell = (speed * t.laneChangeTime) / PASS_SPLIT;
  const pad = speed * t.passPad + t.bikeHalfLength + cell / 2;
  const edge = 1 / (2 * PASS_SPLIT);
  const react = speed * t.mergeReact;
  let byId: Map<number, Obstacle> | undefined;
  const openWhenMet = (x: Obstacle) => footOpenWhenMet(x);
  for (const x of items) {
    // (markets are left out, as smash walls are: Ed, 2026-12-10, question 599, "Markets aren't in the fairness check")
    if (x.wall !== undefined || x.kind === 'pole' || x.cone?.of === 'market') continue;
    if (x.foot && x.foot.lane === x.lane && openWhenMet(x)) {
      // A lift: its lane open, but only counted on from mergeReact after it lifts (and not in the second before).
      const lift = x.d - footDistance(speed, t);
      prints.push({ lo: lift - speed, hi: lift + react, left: x.lane - 0.5, right: x.lane + 0.5 });
      continue;
    }
    const [back, ahead] = reachAlong(x, t);
    const w = hitWidthLanes(OBSTACLE_SHAPE[x.kind].halfWidth, t);
    // (a rider or car changing lane: in both until it is over)
    const target = moves(x) && x.targetLane !== x.lane ? x.targetLane : x.lane;
    let left = Math.min(x.lane, target) - w - edge;
    let right = Math.max(x.lane, target) + w + edge;
    // A piece's neighbouring solid lane: nothing slips between the two.
    const mates = x.trio ?? (x.pair !== undefined ? [x.pair] : []);
    for (const id of mates) {
      // Only multi-lane pieces need the index.
      if (!byId) {
        byId = new Map();
        for (const item of items) byId.set(item.id, item);
      }
      const m = byId.get(id);
      if (!m || m === x || Math.abs(m.lane - x.lane) !== 1 || m.lane === passageOf(x) || (m.foot && m.foot.lane === m.lane && openWhenMet(m))) continue;
      if (m.lane > x.lane) right = Math.max(right, m.lane);
      else left = Math.min(left, m.lane);
    }
    prints.push({ lo: x.d - back - pad, hi: x.d + ahead + (stretch?.get(x.id) ?? 0) + pad, left, right });
  }
  // A lane that comes onto the road: not counted on until mergeReact after it appears.
  const points = [...s.road.map((r) => r.d), ...cuts].filter((x) => x > lo && x < hi);
  for (const x of points) {
    const before = lanesAt(x - 0.01);
    const after = lanesAt(x);
    for (let l = after.left; l <= after.right; l++) {
      if (l >= before.left && l <= before.right) continue;
      prints.push({ lo: x, hi: x + react, left: l - 0.5, right: l + 0.5 });
    }
  }
  return prints;
}

/**
 * Whether nothing but `o` stands near enough to it, in its lanes or the lanes beside them, from `lo` to `hi` along the road
 * (a lane change, two lengths of anything and the padding either side further), on a steady road of two lanes or more:
 * then a way past it is always there, round it, and passable need not be asked.
 */
function moverAlone(s: SimState, t: Tuning, o: Obstacle, lanes: readonly number[], lo: number, hi: number): boolean {
  if (s.fork && hi > s.fork.d - 60) return false;
  const speed = passSpeed(s, t);
  const R = 2 * speed * t.laneChangeTime + 2 * (speed * t.passPad + t.bikeHalfLength) + 2 * WAY_REACH;
  const a = roadAt(s, lo - R);
  for (const r of s.road) if (r.d > lo - R && r.d < hi + R) return false;
  if (a.right - a.left < 1) return false;
  const left = Math.min(...lanes) - 1.6;
  const right = Math.max(...lanes) + 1.6;
  for (const c of s.obstacles) {
    if (c === o || c.passed || c.wall !== undefined) continue;
    if (c.lane <= left || c.lane >= right) continue;
    const [back, ahead] = reachAlong(c, t);
    if (c.d + ahead > lo - R && c.d - back < hi + R) return false;
  }
  return true;
}

/**
 * The stretch a rider's or car's question looks at (passKeepsWay, wayStopOf): a second of riding before it (time to cross
 * five lanes and more) and its way on, with as much again as half a second of riding past that.
 */
function moverSpan(s: SimState, t: Tuning, d: number, L: number): { lo: number; hi: number } {
  const speed = passSpeed(s, t);
  return { lo: d - Math.max(40, speed), hi: d + L + Math.max(30, 0.6 * speed) };
}

/** The branch a rider or car at `o` is lined up for, at a fork not yet taken it may reach (passable looks at that one). */
function moverBranch(s: SimState, o: Obstacle, lane: number, ahead: number): 'left' | 'right' | undefined {
  if (!s.fork || o.d + ahead < s.fork.d - 60) return undefined;
  return lane > s.fork.boundary ? 'right' : 'left';
}

/**
 * Whether a rider or car may steer from its lane into `lane` (tuning.passable): only if the road can still be got through
 * with it in both lanes over as far as it could ride before it could stop (indicating, crossing, braking), or could not
 * be got through without it either (it is not to blame).
 */
function passKeepsWay(s: SimState, t: Tuning, o: Obstacle, lane: number): boolean {
  const car = o.kind === 'traffic';
  const change = car ? t.trafficSignalTime + t.trafficLaneChangeTime : t.riderSignalTime + t.riderLaneChangeTime;
  const L = o.v * change + (o.v * o.v) / 12 + 4;
  const lanes = [Math.round(o.lane), lane];
  if (moverAlone(s, t, o, lanes, o.d, o.d + L)) return true;
  const branch = moverBranch(s, o, lane, L);
  const trial: Obstacle = { ...o, lane: Math.round(o.lane), targetLane: lane };
  const near = moverSpan(s, t, o.d, L);
  if (passable(s, t, o.d, { ...near, extra: [trial], stretch: new Map([[o.id, L]]), branch })) return true;
  const ok = !passable(s, t, o.d, { ...near, without: new Set([o.id]), branch });
  if (!ok) passCounts.swervesRefused++;
  return ok;
}

/**
 * The fastest a rider or car may ride (tuning.passable): never on to where, in its lane (both, while it changes), the
 * road could no longer be got through; it slows to stop short of the first such place within its braking distance.
 * Free as it likes where the road is shut without it (it is not to blame).
 */
function passWayCap(s: SimState, t: Tuning, o: Obstacle, want: number): number {
  if (want <= 0) return want;
  const lanesKey = o.lane * 64 + o.targetLane;
  if (o.wayAt === undefined || s.time >= o.wayAt - 1e-9 || o.wayLanes !== lanesKey) {
    const { stop, good } = wayStopOf(s, t, o);
    o.wayAt = s.time + good;
    o.wayLanes = lanesKey;
    o.wayStop = stop;
  }
  const clear = (o.wayStop ?? Infinity) - o.d;
  return clear === Infinity ? want : Math.min(want, Math.sqrt(12 * Math.max(0, clear)));
}

/** How often a rider's or car's stop is worked out again (passWayCap), seconds; three times as long where it is far off. */
const WAY_EVERY = 0.2;

/**
 * Where a rider or car must stop short of (passWayCap): Infinity if nowhere within its braking distance at its top
 * speed and as far again as it could ride before it is looked at again; and for how long (seconds) that holds.
 */
function wayStopOf(s: SimState, t: Tuning, o: Obstacle): { stop: number; good: number } {
  const top = Math.max(o.v, o.kind === 'traffic' ? t.trafficFastSpeed[1] : t.riderFastSpeed[1]);
  const L = (top * top) / 12 + 4 + top * WAY_EVERY;
  const far = L + top * 2 * WAY_EVERY;
  const lanes = o.targetLane !== o.lane ? [o.lane, o.targetLane] : [o.lane];
  if (moverAlone(s, t, o, lanes, o.d, o.d + far)) return { stop: Infinity, good: 3 * WAY_EVERY };
  const branch = moverBranch(s, o, o.targetLane, far);
  const near = (d: number) => moverSpan(s, t, d, far);
  // (asked first for three times the stretch: where that passes, the answer holds three times as long)
  if (passable(s, t, o.d, { ...near(o.d), extra: [o], stretch: new Map([[o.id, far]]), branch })) return { stop: Infinity, good: 3 * WAY_EVERY };
  if (passable(s, t, o.d, { ...near(o.d), extra: [o], stretch: new Map([[o.id, L]]), branch })) return { stop: Infinity, good: WAY_EVERY };
  if (!passable(s, t, o.d, { ...near(o.d), without: new Set([o.id]), branch })) return { stop: Infinity, good: WAY_EVERY };
  // Where along the way it would first shut the road: it stops short of there.
  const step = 2;
  for (let x = 0; x <= L; x += step) {
    if (!passable(s, t, o.d + x, { ...near(o.d), extra: [{ ...o, d: o.d + x }], branch })) {
      passCounts.holds++;
      return { stop: o.d + Math.max(0, x - step), good: WAY_EVERY };
    }
  }
  return { stop: Infinity, good: WAY_EVERY };
}

/** The longest reach of anything in the road, metres (a bound for the stretch shutPlaces looks at). */
const WAY_REACH = Math.max(...(Object.keys(OBSTACLE_SHAPE) as ObstacleKind[]).map(reachOf));

/** Whether `o` may steer into `lane` (tuning.riderKeepsWay): not where it would shut the last lane through, nor too close to such a place. */
function keepsWay(s: SimState, t: Tuning, o: Obstacle, lane: number): boolean {
  if (t.passable) return passKeepsWay(s, t, o, lane);
  if (!t.riderKeepsWay) return true;
  const brake = (o.v * o.v) / 12 + 4;
  const ahead = reachOf(o.kind) + 2 * t.bikeHalfLength + s.speed * t.riderWayTime + WAY_REACH + brake;
  let ok = true;
  shutPlaces(s, t, o, lane, Math.max(s.dist, o.d - ahead), o.d + ahead, (d, room) => {
    if (d - o.d < room + brake && o.d - d < room) ok = false;
  });
  return ok;
}

/** The speed `o` may ride at in its lane (tuning.riderKeepsWay): it holds back short of a place where it would shut the last lane through. */
function wayCap(s: SimState, t: Tuning, o: Obstacle, want: number): number {
  if (t.passable) return passWayCap(s, t, o, want);
  if (!t.riderKeepsWay || want <= 0) return want;
  // (a place further on than the room plus the distance to slow from `want` could not lower it)
  const ahead = reachOf(o.kind) + 2 * t.bikeHalfLength + s.speed * t.riderWayTime + WAY_REACH + (want * want) / 12 + 1;
  const cap = (d: number, room: number) => {
    const clear = d - room - o.d;
    want = Math.min(want, clear > 0 ? Math.sqrt(2 * 6 * clear) : 0);
  };
  const here = Math.round(o.lane);
  shutPlaces(s, t, o, here, o.d, o.d + ahead, cap);
  if (o.targetLane !== here) shutPlaces(s, t, o, o.targetLane, o.d, o.d + ahead, cap);
  return want;
}

/**
 * Whether a running car may take `lane`: nothing in it (or moving into it) close enough to meet over the change, given
 * the speeds, and no titan arch's passage there.
 */
function carLaneFree(s: SimState, t: Tuning, o: Obstacle, lane: number): boolean {
  const changeTime = t.trafficSignalTime + t.trafficLaneChangeTime;
  const reach = reachOf(o.kind);
  for (const b of s.obstacles) {
    if (b === o || !(Math.abs(b.lane - lane) < 0.9 || (moves(b) && Math.abs(b.targetLane - lane) < 0.9))) continue;
    const bv = moves(b) ? b.v : 0;
    const room = reach + reachOf(b.kind) + t.trafficFollowGap + 4;
    const ahead = room + Math.max(0, o.v - bv) * changeTime + 8;
    const behind = room + Math.max(0, bv - o.v) * changeTime + 4;
    if (b.d - o.d < ahead && o.d - b.d < behind) return false;
  }
  return !underArch(s, lane, o.d);
}

/**
 * The lanes open to a rider `ahead` metres in front of where it is. Past a
 * fork that has not been taken yet, that is the branch it is lined up for.
 */
function lanesFor(s: SimState, o: Obstacle, ahead: number): RoadSegment {
  const d = o.d + ahead;
  if (s.fork && d >= s.fork.d) {
    const b = forkBranches(s.fork);
    return o.targetLane > s.fork.boundary ? b.right.road : b.left.road;
  }
  return roadAt(s, d);
}

/**
 * Whether a lane is a titan arch's passage, or a giant mech's open middle, within reach of `d` (an enemy rider never
 * steers into one there).
 */
function underArch(s: SimState, lane: number, d: number): boolean {
  return s.obstacles.some((b) => (b.arch || b.giant) && passageOf(b) === lane && Math.abs(b.d - d) < reachOf(b.kind) + 30);
}

/**
 * Whether the lane beside one lane of a piece across three or more lanes, toward `dir`, is a solid part of the same
 * piece now (so a bike between the two meets it): never an arch's or a giant's open middle, nor a giant's lane whose
 * foot is up.
 */
function spanSolid(s: SimState, o: Obstacle, dir: -1 | 1): boolean {
  if (!o.trioLanes || o.arch) return false;
  const lane = o.lane + dir;
  const i = o.trioLanes.indexOf(lane);
  if (i < 0 || lane === passageOf(o)) return false;
  if (!o.giant) return true;
  const n = s.obstacles.find((b) => b.id === o.trio![i]);
  return !!n && !footOpen(n);
}

/**
 * A neighbouring lane on the road with nothing close by in it, or null. A running car (tuning.carTraffic) asks more:
 * its own random numbers, a longer look ahead for its lane ending, room for its length over its slower change, and
 * fairness to you (`unfairFor`).
 */
function freeLaneBeside(s: SimState, o: Obstacle, t: Tuning, rng: Rng = s.rng): number | null {
  const car = o.kind === 'traffic';
  const options = shuffledLanes(rng, 2).map((i) => o.targetLane + (i === 0 ? -1 : 1));
  const here = lanesFor(s, o, 0);
  const soon = lanesFor(s, o, car ? CAR_LOOKAHEAD : 45);
  for (const lane of options) {
    if (lane < Math.max(here.left, soon.left) || lane > Math.min(here.right, soon.right)) continue;
    if (nearRamp(s, t, lane, o.d + 20, car ? 30 + reachOf(o.kind) + o.v * (t.trafficSignalTime + t.trafficLaneChangeTime) : 30)) continue;
    // (nor into a cone column's lane alongside or just ahead)
    if (s.obstacles.some((b) => b.cone && Math.abs(b.lane - lane) < 0.6 && b.d > o.d - 10 && b.d < o.d + 60)) continue;
    // (the last-lane rule, or the one fairness check, last: it is the dearest to ask, and every check here is pure)
    if (car) {
      if (carLaneFree(s, t, o, lane) && !unfairFor(s, t, o, lane) && keepsWay(s, t, o, lane)) return lane;
      continue;
    }
    const busy = s.obstacles.some(
      (b) => b !== o && Math.abs(b.d - o.d) < 14 && (Math.abs(b.lane - lane) < 0.6 || Math.abs(b.targetLane - lane) < 0.6),
    ) || underArch(s, lane, o.d);
    if (!busy && keepsWay(s, t, o, lane)) return lane;
  }
  return null;
}

/**
 * Band C of the obstacle pick (tuning.spreadChance): a prime from just past band B (the overLevelReach primes above n)
 * up to n × spreadTop (never past the largest prime the rules hold), at `r` (0 to 1) of the way along on a log scale.
 */
export function spreadPrime(n: number, r: number, t: Pick<Tuning, 'overLevelReach' | 'spreadTop'>): number {
  const lo = primeAbove(n, Math.max(1, t.overLevelReach));
  const hi = Math.min(LARGEST_PRIME, Math.max(2, n) * Math.max(1, t.spreadTop));
  if (!(hi > lo)) return lo;
  return Math.max(lo, prevPrime(lo * Math.pow(hi / lo, Math.max(0, Math.min(1, r)))));
}

export function pickLevel(s: SimState, t: Tuning): number {
  const n = Math.max(2, s.score);
  // Three bands (Ed, 2026-12-10, question 573): band B, overLevelChance of the time, one of the next overLevelReach
  // primes above your score; band C, spreadChance of the time, anything bigger than that up to spreadTop times your
  // score, evenly on a log scale (so each size class above you gets its share); band A, the rest, no bigger than your
  // score (below). One random number picks the band, as `chance` drew it before band C: with spreadChance 0 (Classic)
  // a seeded run is exactly as before.
  const band = rand(s.rng);
  if (band < t.overLevelChance) {
    return primeAbove(n, Math.floor(rand(s.rng) * Math.max(1, t.overLevelReach)));
  }
  if (band < t.overLevelChance + t.spreadChance) return spreadPrime(n, rand(s.rng), t);
  const r = Math.pow(rand(s.rng), 1 / Math.max(0.05, t.levelBias));
  // On a log scale (the default): a value evenly placed between log 2 and log n, then the largest prime
  // no bigger than it. Exact at every size, and cheap: the prime gaps are short even near the ceiling.
  if (t.levelScale !== 'index') return primeAtLogShare(n, r);
  // Exactly the prime at this share of the primes up to the score up to a million (EXACT_LEVELS);
  // above it, the same place found from an approximation of the count of primes (primes.ts).
  return primeAtShare(n, r);
}

/**
 * A row's blocked lanes on one road in the critical strip: an open run of lanes as wide as the formation (at
 * most all but one of the road's lanes) at a random place, and up to `blocked` of the other lanes blocked.
 */
function hyperspacePlaces(s: SimState, road: RoadSegment, laneCount: number, blocked: number): number[] {
  const width = Math.max(1, Math.min(laneCount - 1, s.alive ? s.factors.length : 1));
  const gap = int(s.rng, 0, laneCount - width);
  const others = shuffledLanes(s.rng, laneCount).filter((l) => l < gap || l >= gap + width);
  return others.slice(0, Math.min(blocked, others.length)).map((l) => road.left + l);
}

/**
 * Lanes grow and leave at the edges of the critical strip (Ed, 2026-12-08, question 485: "no more joining and splitting.
 * New lines just grow at the edges. Lines that leave have a pole at the end of them. The edge of the ribbon stays
 * smooth."). Every hyperspaceLaneMinGap to hyperspaceLaneMaxGap metres, well inside the strip and beyond the farthest
 * row placed (so the rows know of it), one lane is added at the left or right edge, or one leaves there, ending at a
 * pole standing in it just before it goes. The road stays between hyperspaceMinLanes (and always a lane more than the
 * formation) and hyperspaceMaxLanes, drifting about the middle of that. A lane never leaves where a jump ramp is in it.
 * The drawing tapers the ribbon's edge over the change (hyperspace.ts).
 */
function planLanes(s: SimState, t: Tuning): void {
  const ahead = s.dist + t.spawnAhead + rowGapNow(s, t) + 150;
  // (the puzzle field: from a strip's start still ahead, at least puzzleMinLanes)
  if (t.hyperspacePuzzle) {
    for (const x of s.hyperspace) {
      const at = x.from > s.dist ? roadAt(s, x.from) : null;
      if (at && !x.widened && at.right - at.left + 1 < t.puzzleMinLanes) widenForPuzzle(s, t, x);
    }
  }
  if (!s.hyperspace.some((x) => x.to > s.dist)) {
    s.nextLaneD = Math.max(s.nextLaneD, ahead);
    return;
  }
  while (s.nextLaneD < ahead) {
    let d = s.nextLaneD;
    s.nextLaneD += range(s.laneRng, t.hyperspaceLaneMinGap, t.hyperspaceLaneMaxGap);
    const growDraw = rand(s.laneRng);
    const sideDraw = rand(s.laneRng);
    // (the puzzle field: a lane grows or leaves only in a jump's breather, just after it, so the road's width never
    // changes in the middle of a phrase; with no jump known near, not at all)
    if (t.hyperspacePuzzle) {
      const r = s.ramps.find((x) => x.span && x.pace && x.d >= d - 400 && x.d < d + 600);
      if (!r) continue;
      d = r.d + PHRASE.breathe * r.pace! + 5;
    }
    // well inside the strip, and not before a change already made
    if (!inHyperspace(s, d - 200) || !inHyperspace(s, d + 400)) continue;
    const last = s.road[s.road.length - 1];
    if (last.d > d - 100) continue;
    const width = last.right - last.left + 1;
    const { most: maxLanes, least: minLanes } = stripLanes(t);
    const extra = Math.max(0, Math.ceil((maxLanes - (s.corridorRight - s.corridorLeft + 1)) / 2));
    const lo = s.corridorLeft - extra;
    const hi = s.corridorRight + extra;
    const fewest = Math.max(minLanes, (s.alive ? s.factors.length : 1) + 1);
    const mid = (fewest + maxLanes) / 2;
    // grow more likely when narrow, leave more likely when wide
    const grow = width <= fewest ? true : width >= maxLanes ? false : growDraw < 0.5 + (mid - width) / (maxLanes - fewest);
    let side: -1 | 1 = sideDraw < 0.5 ? -1 : 1;
    if (grow) {
      if (side < 0 && last.left - 1 < lo) side = 1;
      if (side > 0 && last.right + 1 > hi) side = -1;
      if ((side < 0 && last.left - 1 < lo) || (side > 0 && last.right + 1 > hi)) continue;
      s.road.push({ d, left: last.left - (side < 0 ? 1 : 0), right: last.right + (side > 0 ? 1 : 0), level: last.level });
      continue;
    }
    // leaving: the edge lane on that side (the other if a jump ramp is in this one), ending at a pole; never in the puzzle
    // field's quiet start, which has no poles (lanes may grow there: Ed, 2026-12-09, "During the clear 8 seconds, the
    // ribbon can grow lanes")
    if (s.hyperspace.some((x) => x.quietTo !== undefined && d >= x.from && d < x.quietTo + 200)) continue;
    const after = rampClearAfter(s, t);
    // (the pole, just before the lane goes, must be in neither a ramp's run-up ahead of it nor its flight and landing behind)
    const rampIn = (lane: number) => s.ramps.some((r) => inRampLanes(r, lane, 0.6) && r.d > d - after - 50 && r.d < d + rampClearBefore(r, t) + 50);
    let lane = side < 0 ? last.left : last.right;
    if (rampIn(lane)) {
      side = side < 0 ? 1 : -1;
      lane = side < 0 ? last.left : last.right;
      if (rampIn(lane)) continue;
    }
    s.road.push({ d, left: last.left + (side < 0 ? 1 : 0), right: last.right - (side > 0 ? 1 : 0), level: last.level });
    s.obstacles.push({
      id: s.nextId++, kind: 'pole', row: s.rows, lane, d: d - OBSTACLE_SHAPE.pole.halfLength - 1, level: POLE_LEVEL,
      size: sizeForLevel(61), passed: false, v: 0, targetV: 0, targetLane: lane, signal: 0, think: 0,
    });
  }
}

/** The gap to the next row, at the speed the bikes will roughly have when they get there (the number's, if they are still easing up to it). */
function rowGapNow(s: SimState, t: Tuning): number {
  return Math.max(t.minRowGap, (Math.max(s.speed, targetSpeed(s.score, t)) + 4) * t.rowGapSeconds);
}

/** How much sooner a row at d is placed: a row's gap where poles are scattered (it fills the stretch behind it), else 0. */
function scatterLead(s: SimState, t: Tuning, d: number): number {
  return t.hyperspace && t.hyperspaceScatter && inHyperspace(s, d) ? rowGapNow(s, t) : 0;
}

/**
 * Scattered poles on one road in the critical strip (Ed, 2026-12-07: "rather than in rows, they should be scattered
 * more evenly"): this row's stretch, from `d0` for `length` metres (but never past the next change of road, nor into
 * a fork or beyond its merge), filled with up to `blocked` poles, each at its own distance, spread evenly (one in each
 * equal share of the stretch, at a random place in it), in the lanes outside an open corridor as wide as the
 * formation (at most all but one of the road's lanes). Where the corridor moves from the last stretch's, every lane
 * from the old corridor to the new one is kept clear for the first part of the stretch: long enough to slide across at
 * `speed` (hyperspaceReact seconds to see it, then laneChangeTime a lane). With no corridor before on this road (the
 * strip's first stretch, a fork's branches, a road that changed), that first part is clear in every lane.
 */
function scatterPoles(s: SimState, t: Tuning, road: RoadSegment, laneCount: number, blocked: number, d0: number, d1: number, speed: number,
  forked: boolean): { lane: number; d: number }[] {
  const width = Math.max(1, Math.min(laneCount - 1, s.alive ? s.factors.length : 1));
  const prev = s.poleGap;
  const even = t.hyperspaceEvenPoles;
  // (even: the corridor is still known where the road only grew or lost a lane at an edge and the old corridor fits)
  const known =
    !forked && prev !== null &&
    ((prev.left === road.left && prev.right === road.right) || (even && prev.lane >= road.left && prev.lane + width - 1 <= road.right));
  // The corridor keeps to lanes that are still there over this stretch and the next (a lane leaving at the edge
  // ends at a pole: Ed, 2026-12-08, question 485), so it is off a leaving lane at least a stretch before its pole.
  let okL = road.left;
  let okR = road.right;
  for (const r of s.road) if (r.d > d0 && r.d <= d1 + (d1 - d0) + 50) { okL = Math.max(okL, r.left); okR = Math.min(okR, r.right); }
  if (okR - okL + 1 < width) { okL = road.left; okR = road.right; }
  // The corridor drifts at most hyperspaceDrift lanes from one stretch to the next (anywhere on a new road).
  const pick = int(s.rng, 0, laneCount - width);
  const gap = known
    ? Math.max(okL, Math.min(okR - width + 1, prev.lane + (pick % (2 * t.hyperspaceDrift + 1)) - t.hyperspaceDrift))
    : okL + (pick % (okR - okL - width + 2));
  const move = known ? Math.abs(gap - prev.lane) : laneCount - width;
  const lo = known ? Math.min(gap, prev.lane) : road.left;
  const hi = known ? Math.max(gap, prev.lane) + width - 1 : road.right;
  const slide = move === 0 ? 0 : speed * (t.hyperspaceReact + t.laneChangeTime * move) + 2 * OBSTACLE_SHAPE.pole.halfLength;
  s.poleGap = forked ? null : { lane: gap, left: road.left, right: road.right };
  // The stretch is the one since the last row's place, up to this row's (so nothing stands further ahead than a row
  // would have, and a ramp is always stood before the poles round it): never before this road began, the strip's
  // start, a fork's start (on a branch), or into the clear road after a respawn.
  const strip = s.hyperspace.find((x) => d1 >= x.from && d1 < x.to);
  // (even, in the strip where the road changes only at its edges: from the stretch's start even where the road changed
  // part-way, each pole in a lane that is there where it stands, so the part before the change is not left empty)
  const edgeOnly = even && !forked && t.hyperspaceLanes;
  const start = Math.max(d0, edgeOnly ? -Infinity : road.d + 2, strip ? strip.quietTo ?? strip.from : d0, s.clearRoadTo + 10, forked && s.fork ? s.fork.d + 2 : -Infinity);
  const end = d1;
  const others = shuffledLanes(s.rng, laneCount).map((l) => road.left + l).filter((l) => l < gap || l >= gap + width);
  // (even: as many in every stretch, by the lanes outside the corridor, not by the row's random count, which left some
  // stretches with one or two poles and long empty runs)
  const evenN = others.length * t.hyperspaceEvenDensity * Math.min(1, targetSpeed(t.hyperspaceEvenAt, t) / Math.max(1, speed));
  // (the puzzle field: puzzlePoleShare as many, the fraction left over a pole with that chance, so it averages out
  // rather than rounding up to one a stretch)
  const n = even && t.hyperspacePuzzle
    ? Math.floor(evenN * (t.hyperspaceArches ? t.archPoleShare : t.puzzlePoleShare) + rand(s.rng))
    : even
      ? Math.max(1, Math.round(evenN))
      : Math.max(1, Math.round(Math.min(blocked, others.length) * t.hyperspacePoleDensity));
  const out: { lane: number; d: number }[] = [];
  if (!(end > start) || !others.length || n <= 0) return out;
  const share = (end - start) / n;
  // (even: lanes outside the slide, for a pole that would stand in it)
  const outside = even ? others.filter((l) => l < lo || l > hi) : [];
  // (the slide is kept open from where this road begins: a corridor moving onto a lane the road has just gained cannot
  // start across before it is there)
  const slideFrom = edgeOnly ? Math.max(start, road.d + 2) : start;
  for (let i = 0; i < n; i++) {
    let lane = others[i % others.length];
    const d = start + share * (i + (even ? 0.25 + 0.5 * rand(s.rng) : rand(s.rng)));
    // the slide from the last corridor to this one stays open
    if (d < slideFrom + slide && lane >= lo && lane <= hi) {
      if (!outside.length) continue;
      lane = outside[i % outside.length];
    }
    if (edgeOnly && d < road.d + 2) {
      // before the road's change: a lane that is there (and outside the slide, if in it)
      const there = roadAt(s, d);
      // (only where this stretch's corridor is wholly on the road there too, else that part stays clear as before)
      if (gap < there.left || gap + width - 1 > there.right) continue;
      const fits = (l: number) => l >= there.left && l <= there.right && !(d < slideFrom + slide && l >= lo && l <= hi);
      if (!fits(lane)) {
        const alt = others.find(fits);
        if (alt === undefined) continue;
        lane = alt;
      }
    }
    out.push({ lane, d });
  }
  return out;
}

/**
 * Place where the critical strip starts and ends (tuning.hyperspace). The number reaching hyperspaceEnter places
 * a start hyperspaceAhead metres on (and at least hyperspaceCityGap past the last strip's end); falling below
 * hyperspaceLeave places the end hyperspaceEndSeconds of riding on at the new number's speed, never under hyperspaceEndMin
 * (and at least hyperspaceMinLength after the start). Decided once, never moved.
 */
/** with arches, once the strip's end is placed: a split further ahead than this never comes (metres) */
const ARCH_SPLIT_KEEP = 150;
/** ... and a merge still ahead comes no later than this far on (metres) */
const ARCH_MERGE_SOON = 300;
function planHyperspace(s: SimState, t: Tuning): void {
  if (s.hyperspace.length && s.hyperspace[0].to < s.dist - 1500) s.hyperspace.shift();
  if (!s.alive) return;
  const last = s.hyperspace[s.hyperspace.length - 1];
  if (last && last.to === Infinity) {
    if (s.score < t.hyperspaceLeave) {
      // In time, not metres (Ed, 2026-12-07, question 480): about hyperspaceEndSeconds of riding on at the speed the
      // new number gives (the bikes ease down to it in a fraction of a second), never under hyperspaceEndMin; so a big fall
      // no longer leaves twenty seconds of hyperspace at a crawl. (At least hyperspaceMinLength after the start, as ever.)
      let end = s.dist + Math.max(t.hyperspaceEndMin, targetSpeed(s.score, t) * t.hyperspaceEndSeconds);
      // With arches the strip ends whole: no split or merge beyond its last calm stretch. A split not yet close never
      // comes (its arch with it); a merge still ahead, a pending split's or one already taken, is brought nearer; and the
      // end is beyond it and a calm last stretch with nothing on it.
      const calmLen = t.archExitCalmSeconds * targetSpeed(s.score, t);
      if (t.hyperspaceArches) {
        const soon = s.dist + ARCH_MERGE_SOON;
        let merge = -Infinity;
        if (s.fork?.free && s.fork.d > s.dist + ARCH_SPLIT_KEEP) {
          const at = s.fork.d - t.archBefore;
          s.ramps = s.ramps.filter((r) => !(r.arch && !r.passed && Math.abs(r.d - at) < 1e-6));
          s.fork = null;
        }
        if (s.fork) {
          merge = s.fork.joinD = Math.min(s.fork.joinD, Math.max(s.fork.d + ARCH_MERGE_SOON, soon));
        } else {
          const ahead = s.aux.filter((a) => a.kind === 'join' && a.d > s.dist).map((a) => a.d);
          if (ahead.length) {
            const was = Math.max(...ahead);
            merge = Math.min(was, soon);
            for (const r of s.road) if (r.d === was) r.d = merge;
            for (const a of s.aux) {
              if (a.kind === 'join' && a.d === was) a.d = merge;
              if (a.joined?.d === was) a.joined.d = merge;
            }
          }
        }
        end = Math.max(end, merge + 50 + calmLen);
      }
      last.to = Math.max(last.from + t.hyperspaceMinLength, end);
      if (t.hyperspaceArches) {
        last.calmFrom = last.to - calmLen;
        if (!s.fork) {
          s.nextForkD = Math.max(s.nextForkD, last.to + 301);
          closeForExit(s, last);
        }
      }
      narrowToCity(s, last.to);
      // Poles already placed beyond the end would stand in the city, where nothing draws them: they are taken away (the
      // drawing fades them out), the corridor is forgotten, and the city's rows are placed afresh from the end on.
      // Jump ramps beyond it stay, as in the city: a ring row beyond it is a ramp again (its clear stretches the same).
      ringsFollowStrip(s, t);
      const beyond = (o: Obstacle) => o.kind === 'pole' && o.d >= (last.calmFrom ?? last.to);
      if (s.obstacles.some(beyond)) s.obstacles = s.obstacles.filter((o) => !beyond(o));
      if (s.offRoad.some(beyond)) s.offRoad = s.offRoad.filter((o) => !beyond(o));
      if (s.nextRowD > last.to) s.nextRowD = last.to + t.rowJitter + 1;
      s.poleGap = null;
    }
  } else if (s.score >= t.hyperspaceEnter) {
    let from = Math.max(s.dist + t.hyperspaceAhead, last ? last.to + t.hyperspaceCityGap : -Infinity);
    // A river crossing already planned stays as it is (anything placed before the start does): hyperspace starts beyond
    // it, its city built up again first.
    for (const c of s.crossings) {
      const b = crossingReach(c)[1];
      if (b > from - HYPERSPACE_VOID) from = b + HYPERSPACE_VOID;
    }
    // A cone column already begun stays as it is: hyperspace starts beyond it.
    if (s.cones && s.cones.clearTo > from - HYPERSPACE_VOID) from = s.cones.clearTo + HYPERSPACE_VOID;
    if (s.market && s.market.clearTo > from - HYPERSPACE_VOID) from = s.market.clearTo + HYPERSPACE_VOID;
    // A fork already planned stays as it is: hyperspace starts beyond its merge (no joining or splitting in it).
    if (t.hyperspaceLanes && s.fork && s.fork.joinD + 300 > from - HYPERSPACE_VOID) from = s.fork.joinD + 300 + HYPERSPACE_VOID;
    s.hyperspace.push({ from, to: Infinity });
    // No city jump ramp before it (tuning.hyperspaceClearsRamps; Ed, 2026-12-10, question 568): one not yet passed that
    // stands before the start is taken away (rampAllowedFrom stands none there), so the next jump is a ring row in the
    // strip and the ceiling can never be pushed in the city. (Crossing the threshold on a jump, the next ramp is at least
    // rampMinGap on and not yet stood, so nothing in sight goes; only a swipe or a ring row across it can find one there.)
    if (t.hyperspaceClearsRamps) s.ramps = s.ramps.filter((r) => r.passed || r.d >= from);
    // The puzzle field's quiet start: puzzleQuietSeconds of riding with no poles and no jump's chevrons; a jump already
    // stood whose chevrons would reach back into it is taken away (it is far beyond sight: the start is hyperspaceAhead on).
    if (t.hyperspacePuzzle) {
      const quietTo = from + t.puzzleQuietSeconds * targetSpeed(s.score, t);
      s.hyperspace[s.hyperspace.length - 1].quietTo = quietTo;
      s.ramps = s.ramps.filter((r) => r.passed || r.d < from || r.d - CHEVRON_LEAD * r.runup >= quietTo);
    }
    // (with arches: the road grows to archMaxLanes over the quiet start, a lane at a time at its edges, Ed, 2026-12-11:
    // "Widen to the max width during the quiet period (just gradually add lanes at the edges - don't merge them in)")
    if (t.hyperspaceArches) widenForPuzzle(s, t, s.hyperspace[s.hyperspace.length - 1], t.archMaxLanes);
    // A ramp already standing in the strip (far beyond sight: the start is hyperspaceAhead on) is a ring row there.
    ringsFollowStrip(s, t);
  }
}

/**
 * Whether each jump ramp still ahead is a ring row (tuning.hyperspaceRings): in the strip it is, outside it it is a
 * ramp. Called when a ramp is stood and whenever the strip's start or end is placed (or a wipeout cuts it short). Its
 * clear stretches are the same either way, so nothing else on the road changes.
 */
export function ringsFollowStrip(s: SimState, t: Tuning): void {
  // (an arch is the strip's alone: one left outside it, by a wipeout, is gone, not a jump ramp at a fork's mouth)
  if (s.ramps.some((r) => r.arch && !r.passed && !inHyperspace(s, r.d))) s.ramps = s.ramps.filter((r) => !r.arch || r.passed || inHyperspace(s, r.d));
  for (const r of s.ramps) {
    // (with arches the strip has no shape rows: an arch stays as it is, and nothing else is made one)
    if (r.passed || r.arch) continue;
    const ring = t.hyperspace && t.hyperspaceRings && inHyperspace(s, r.d);
    if (ring) r.ring = true;
    else delete r.ring;
    if (ring && t.hyperspacePuzzle && !t.hyperspaceArches) {
      if (!r.span) {
        shapeRow(s, t, r);
        clearRampLanes(s, t, r);
        puzzlePoles(s, r, t);
      }
    } else if (r.span) {
      s.obstacles = s.obstacles.filter((o) => o.guide !== r.id);
      delete r.span;
      delete r.sides;
      delete r.pace;
    }
  }
}

/** The least and most lanes the critical strip has: the puzzle field's (10 to 12) under tuning.hyperspacePuzzle. */
export function stripLanes(t: Tuning): { least: number; most: number } {
  return t.hyperspacePuzzle ? { least: t.puzzleMinLanes, most: t.puzzleMaxLanes } : { least: t.hyperspaceMinLanes, most: t.hyperspaceMaxLanes };
}

/**
 * The puzzle field: the road grows to puzzleMinLanes over the strip's quiet start, a lane at a time, evenly spaced from
 * the strip's start to the quiet start's end, alternately on the right and the left (Ed, 2026-12-09: "The ribbon gets
 * wider instantly ... this should happen gradually over the quiet 8 seconds"; it grew all at once at the start). From
 * there on it is at least puzzleMinLanes wide. The drawing tapers the ribbon's edge out over each lane, as for any lane
 * grown at an edge.
 */
function widenForPuzzle(s: SimState, t: Tuning, x: Stretch, most = t.puzzleMinLanes): void {
  x.widened = true;
  const from = x.from;
  const to = Math.max(from + 1, x.quietTo ?? from + t.puzzleQuietSeconds * targetSpeed(s.score, t));
  const at = roadAt(s, from);
  const add = Math.max(0, most - (at.right - at.left + 1));
  // where each lane grows, and how many have grown by d
  const steps = Array.from({ length: add }, (_, i) => from + ((i + 0.5) / add) * (to - from));
  const grown = (d: number) => (d >= to ? Infinity : steps.filter((e) => e <= d).length);
  const widen = (r: RoadSegment): RoadSegment => {
    const need = Math.min(most, r.right - r.left + 1 + grown(r.d));
    const more = Math.max(0, need - (r.right - r.left + 1));
    // (kept within the corridor with arches, whose corridor is as wide as the most lanes)
    let left = r.left - Math.floor(more / 2);
    if (t.hyperspaceArches) {
      // (within the corridor and as much either side of it as the most lanes need)
      const over = Math.max(0, Math.ceil((most - (s.corridorRight - s.corridorLeft + 1)) / 2));
      left = Math.max(s.corridorLeft - over, Math.min(s.corridorRight + over - Math.max(need, r.right - r.left + 1) + 1, left));
    }
    return { ...r, left, right: left + Math.max(need, r.right - r.left + 1) - 1 };
  };
  const later = s.road.filter((r) => r.d > from);
  const marks = [...new Set([...steps, ...later.map((r) => r.d)])].filter((d) => d > from).sort((p, q) => p - q);
  s.road = [...s.road.filter((r) => r.d < from), widen({ ...at, d: from }), ...marks.map((d) => widen({ ...roadAt(s, d), d }))];
}

/**
 * Make a ring row a shape row of the puzzle field: its size (puzzleSpan, from its id, never one of the last two scored) and the lanes it spans, moved left
 * where it would run off the road (any lane of it that leaves before the row's flight is over counts as off it).
 */
function shapeRow(s: SimState, t: Tuning, r: Ramp): void {
  // (never one of the last two sizes scored: puzzleSpan)
  const cycle = t.puzzleCycle?.length ? t.puzzleCycle : null;
  const sides = sidesOfSpan(cycle ? cycle[(s.puzzleCycleAt ?? 0) % cycle.length] : puzzleSpan(r.id, s.puzzleRecent ?? []));
  const road = roadAt(s, r.d);
  let lo = road.left;
  let hi = road.right;
  const after = rampClearAfter(s, t);
  for (const x of s.road) if (x.d > r.d - rampClearBefore(r, t) && x.d < r.d + after + 20) { lo = Math.max(lo, x.left); hi = Math.min(hi, x.right); }
  if (hi < lo) { lo = road.left; hi = road.right; }
  const span = Math.max(1, Math.min(spanOfSides(sides), hi - lo + 1));
  r.sides = sides;
  r.span = span;
  r.pace ??= Math.max(s.speed, targetSpeed(s.score, t));
  r.lane = Math.max(lo, Math.min(hi - span + 1, r.lane));
}

/**
 * The puzzle field: a row of `span` lanes was scored, and joins the last two sizes scored. Rows placed from now on are
 * never one of them (shapeRow); rows already on the road keep their size, so whatever is drawn is what it is (Ed,
 * 2026-12-09: "if something is drawn it should work the way you expect"; they were sized afresh while out of sight,
 * which kept rows from being placed far ahead).
 */
function puzzleScored(s: SimState, span: number): void {
  s.puzzleRecent = [...(s.puzzleRecent ?? []), span].slice(-2);
}

/**
 * The puzzle field's widths in order (tuning.puzzleCycle): a row of the width due was scored, so the next is due. Rows not
 * yet in sight (their chevrons further than RING_SHOW_RULES ahead) are sized afresh to it; whatever is drawn stays as it
 * is (Ed, 2026-12-09: "if something is drawn it should work the way you expect"), and still pays, but only the width due
 * moves the order on.
 */
const RING_SHOW_RULES = 660;
function puzzleCycleOn(s: SimState, t: Tuning, span: number): void {
  const cycle = t.puzzleCycle?.length ? t.puzzleCycle : null;
  if (!cycle) return;
  const at = (s.puzzleCycleAt ?? 0) % cycle.length;
  if (cycle[at] !== span) return;
  s.puzzleCycleAt = (at + 1) % cycle.length;
  for (const r of s.ramps) {
    if (r.arch || r.passed || !r.span || r.d - CHEVRON_LEAD * r.runup - s.dist <= RING_SHOW_RULES) continue;
    shapeRow(s, t, r);
    clearRampLanes(s, t, r);
    puzzlePoles(s, r, t);
  }
}

/**
 * How far ahead the puzzle field's rows are placed (Ed, 2026-12-09: is there "any reason we shouldn't place things far
 * ahead?"): far enough that a row's poles (3.2 s before it at most) are on the road by the time they come within
 * POLE_AHEAD, as every other pole is.
 */
export const PUZZLE_RAMP_AHEAD = 1500;

/**
 * The puzzle field's phrases (Ed, 2026-12-09: "try the full phrase", then "I think there should just be one or two poles
 * per jump, but in an awkward place"): every jump ends a phrase timed at its pace (seconds before it), and the strip has
 * no poles but these:
 * - read (PHRASE.read to PHRASE.awkward): nothing, to see the jump and swipe to fit it;
 * - the awkward poles (puzzlePoles): one in the lane just beside the jump's lanes on the road's middle side (the way you
 *   most likely come in from), PHRASE.awkward seconds before it, and on some jumps a second in the lane just beside on
 *   the other side, PHRASE.late seconds before it, so you have to be lined up early and stay lined up; and always one
 *   in the middle of its own lanes PHRASE.early seconds before it, so you cannot line up too soon either;
 * - pass (PHRASE.pass to 0): its lanes and either side of them clear;
 * - breathe (0 to PHRASE.breathe after it): nothing, and here alone the road may gain or lose a lane.
 * (A lane leaving at the edge still ends at its pole, in a breather.)
 */
export const PHRASE = { read: 6.5, outer: 5.0, outer2: 4.2, early: 3.2, awkward: 2.2, late: 1.25, pass: 1.0, breathe: 1.0, press: 6.0, react: 2.0 };

/**
 * A jump's one or two awkward poles (PHRASE), its old ones taken away first (a jump sized afresh moves them). A pole that
 * would leave no run of open lanes as wide as the formation where it stands is left out (the corridor rule; with ten
 * lanes or more and one pole across the road, never).
 */
function puzzlePoles(s: SimState, r: Ramp, t: Tuning): void {
  s.obstacles = s.obstacles.filter((o) => o.guide !== r.id);
  if (!r.span || !r.pace || !t.puzzlePolesOn) return;
  const span = r.span;
  const pace = r.pace;
  const road = roadAt(s, r.d);
  const mid = (road.left + road.right) / 2;
  const centreSide = r.lane + (span - 1) / 2 <= mid ? 1 : -1;
  const besideOn = (side: number) => (side > 0 ? r.lane + span : r.lane - 1);
  // (a second pole on about half the jumps, from its id, so a seeded run is the same every time)
  const two = ((Math.imul(r.id | 0, 0x2c1b3c6d) >>> 7) & 1) === 1;
  const spots: { lane: number; T: number }[] = [{ lane: besideOn(centreSide), T: PHRASE.awkward }];
  if (two) spots.push({ lane: besideOn(-centreSide), T: PHRASE.late });
  // (and always one more, in the middle of the jump's own lanes, early: you cannot line up too soon either. Ed,
  // 2026-12-09: "put one more pole")
  spots.push({ lane: r.lane + Math.floor((span - 1) / 2), T: PHRASE.early });
  // (and one in each outer lane of its chevron path, earlier still, which side first from its id: easy to dodge, but
  // they have to be dodged, so lining up early costs something; Ed, 2026-12-09, "the puzzle is clear, but actually it's
  // pretty easy! I think we should add extra poles, on the outer lanes of circle chevron paths")
  // (now and then, about one in four, one lane further in, on a circle of three lanes or more: Ed, 2026-12-09,
  // "occasionally they can be in the second-to-outer lane")
  const h = Math.imul(r.id | 0, 0x5bd1e995) >>> 0;
  const leftFirst = ((h >>> 11) & 1) === 1;
  const inL = span >= 3 && ((h >>> 13) & 3) === 0 ? 1 : 0;
  const inR = span >= 3 && ((h >>> 17) & 3) === 0 ? 1 : 0;
  const left = r.lane + inL;
  const right = r.lane + span - 1 - inR;
  spots.push({ lane: leftFirst ? left : right, T: PHRASE.outer });
  spots.push({ lane: leftFirst ? right : left, T: PHRASE.outer2 });
  const width = s.alive ? s.factors.length : 1;
  for (const { lane, T } of spots) {
    // (never before the chevrons start: at speed 5 s of riding is longer than the chevron path)
    const path = CHEVRON_LEAD * r.runup;
    const back = Math.min(T * pace, (T >= PHRASE.outer ? 0.9 : T >= PHRASE.outer2 ? 0.75 : 1) * path);
    placePuzzlePole(s, lane, r.d - back, pace, r.id, (d) => {
      const here = roadAt(s, d);
      return lane >= here.left && lane <= here.right && d < r.d - 0.2 * pace && d > r.d - path && Math.max(lane - here.left, here.right - lane) >= width;
    });
  }
}

/**
 * Once a phrase, a narrow formation is pushed (Ed, 2026-12-09: "Once per loop, if you are less than four lanes wide, put a
 * pole in one of the lanes you're in"): as the bikes come within PHRASE.press seconds of a jump, if fewer than
 * NARROW_BELOW bikes ride, a pole stands in one of their lanes (which one from the jump's id), PHRASE.react seconds
 * ahead of them, so there is time to move or widen; never in a jump's kept-clear lanes, nor outside the strip.
 */
export const NARROW_BELOW = 4;
function puzzleNarrowPole(s: SimState, t: Tuning): void {
  if (!t.puzzlePolesOn) return;
  for (const r of s.ramps) {
    if (r.passed || r.pressed || !r.span || !r.pace) continue;
    if ((r.d - s.dist) / r.pace > PHRASE.press) continue;
    r.pressed = true;
    if (!s.alive || s.factors.length >= NARROW_BELOW) continue;
    const lanes = bikeLanes(s);
    const lane = Math.round(lanes[(Math.imul(r.id | 0, 0x45d9f3b) >>> 9) % lanes.length]);
    // (as far ahead as the other poles appear, POLE_AHEAD: Ed, 2026-12-09, "make this appear as far ahead as poles
    // appear"; it was PHRASE.react seconds, which caught even careful players)
    placePuzzlePole(s, lane, s.dist + POLE_AHEAD, Math.max(s.speed, r.pace), r.id, (d) => {
      const here = roadAt(s, d);
      return lane >= here.left && lane <= here.right && !nearRamp(s, t, lane, d, 5);
    });
  }
}

/** the longest the formation takes to slide to its lane in the puzzle field, however many lanes away */
export const PUZZLE_SLIDE_MAX = 0.3;

/** how far ahead the puzzle field's poles appear: the zero poles, and the pole sent at a narrow formation */
export const POLE_AHEAD = 650;
/**
 * The puzzle field's poles, spaced out evenly in time (Ed, 2026-12-09: "Try and space out poles evenly in time"): no
 * two of them (in any lanes) closer than POLE_GAP seconds of riding at `pace`. One that would be slides to the nearest
 * spot that is far enough from every other, up to POLE_SLIDE seconds either way, where `ok` still holds (in its lane on
 * the road, and wherever its kind of pole may stand); if there is none it is left out.
 */
export const POLE_GAP = 0.8;
const POLE_SLIDE = 0.6;
function placePuzzlePole(s: SimState, lane: number, d: number, pace: number, guide: number | undefined, ok: (d: number) => boolean): boolean {
  const gap = POLE_GAP * pace;
  const poles = s.obstacles.filter((o) => o.kind === 'pole' && Math.abs(o.d - d) < gap + POLE_SLIDE * pace);
  const step = 0.1 * pace;
  for (let k = 0; k * step <= POLE_SLIDE * pace; k++) {
    for (const e of k ? [d + k * step, d - k * step] : [d]) {
      if (e - OBSTACLE_SHAPE.pole.halfLength <= s.clearRoadTo || e <= s.dist + 20 || !inHyperspace(s, e) || !ok(e)) continue;
      if (poles.some((o) => Math.abs(o.d - e) < gap)) continue;
      s.obstacles.push({
        id: s.nextId++, kind: 'pole', row: s.rows, lane, d: e, level: POLE_LEVEL,
        size: sizeForLevel(61), passed: false, v: 0, targetV: 0, targetLane: lane, signal: 0, think: 0, guide,
      });
      return true;
    }
  }
  return false;
}

/**
 * A pole at each zero of ζ (Ed, 2026-12-09: "let's just put a pole there", at the ribbon's hot mark): where the critical
 * line (σ = ½, the middle lane, or the one just right of the middle on an even number) meets a zero, ZERO_POLE_AHEAD metres
 * before the bikes reach it. Never in a jump's kept-clear lanes, in the quiet start, nor on a wipeout's stretch.
 */
const ZERO_POLE_AHEAD = POLE_AHEAD;
function puzzleZeroPoles(s: SimState, t: Tuning): void {
  const reach = s.dist + ZERO_POLE_AHEAD;
  const from = Math.max(s.puzzleZerosTo ?? -Infinity, s.dist);
  if (reach <= from) return;
  s.puzzleZerosTo = reach;
  for (const x of s.hyperspace) {
    if (x.wipe || x.to <= from || x.from >= reach) continue;
    const d0 = Math.max(from, x.from, x.quietTo ?? x.from);
    const d1 = Math.min(reach, x.to);
    if (d1 <= d0) continue;
    const tOf = (d: number) => STRIP_T0 + (d - x.from) / STRIP_METRES_PER_T;
    for (const z of t.puzzlePolesOn ? zerosBetween(tOf(d0), tOf(d1), 0.04) : []) {
      const d = x.from + (z - STRIP_T0) * STRIP_METRES_PER_T;
      const here = roadAt(s, d);
      const lane = here.left + Math.floor((here.right - here.left + 1) / 2);
      placePuzzlePole(s, lane, d, Math.max(s.speed, targetSpeed(s.score, t)), undefined, (e) => {
        const r = roadAt(s, e);
        return lane >= r.left && lane <= r.right && e >= (x.quietTo ?? x.from) && !nearRamp(s, t, lane, e, 5);
      });
    }
  }
}

/**
 * With arches, the strip's poles stand along a wave that snakes from one side of the road to the other and back (Ed,
 * 2026-12-12: "Poles should spawn in a sine wave shape across the hyperspace lanes, snaking back and forth. The wave
 * frequency and pole spawn rate can have max & min and drift between these limits"). One pole at a time, each in the
 * lane the wave is over where it stands; so many to each turn of the wave, evenly along it (archSnakePoles, times
 * archPoleShare over its 0.2), and how many turns of the wave a second (archSnakeHz), each drifting slowly between its
 * least and most, along the road (archSnakeDrift). None in the strip's calm entry or exit, in an arch's clear stretch, where the formation could not
 * pass beside it, or beyond a merge whose split is not yet taken. Placed up to POLE_AHEAD ahead, never nearer than 60 m.
 */
function snakePoles(s: SimState, t: Tuning): void {
  if (!t.hyperspace || !t.hyperspaceArches || !s.hyperspace.length || !s.alive) return;
  const TAU = Math.PI * 2;
  const k = (s.snake ??= { d: -Infinity, phase: rand(s.rng) * TAU, rate0: rand(s.rng) * TAU, wave0: rand(s.rng) * TAU });
  // (the trees behind are let go)
  if (s.plantings?.length && s.plantings[0].d < s.dist - 200) s.plantings = s.plantings.filter((pl) => pl.d >= s.dist - 200);
  const between = (lo: number, hi: number, a: number) => lo + (hi - lo) * (0.5 + 0.5 * Math.sin(a));
  const share = t.archPoleShare / 0.2;
  if (!(share > 0)) return;
  for (let guard = 0; guard < 64; guard++) {
    if (k.d < s.dist + 60) k.d = s.dist + 60;
    // (below the transition, on the beat: the planting reached on a beat of the rules' clock, Ed, 2026-12-12)
    const onBeat = t.archTrees && t.archTreeBeats > 0 && t.archTreeBpm > 0;
    const beatGap = onBeat ? (t.archTreeBeats * 60) / t.archTreeBpm : 0;
    // (the next planting's beat is counted, not found again each time: the speed changing between frames tipped a
    // re-snapped beat onto the next, and the planting crept away ahead of the bikes)
    if (onBeat) {
      const vb = Math.max(s.speed, targetSpeed(s.score, t), 20);
      if (k.beat === undefined || k.beat * beatGap < s.time + 60 / vb) k.beat = Math.ceil((s.time + (k.d - s.dist) / vb) / beatGap - 1e-6);
      k.d = s.dist + (k.beat * beatGap - s.time) * vb;
    } else k.beat = undefined;
    const d = k.d;
    if (d >= s.dist + POLE_AHEAD) break;
    // (beyond a merge whose split is not yet taken, or a split not yet planned, the road is not known: wait)
    if (s.fork ? d >= s.fork.joinD - 30 : t.forks && d >= s.nextForkD - 30) break;
    const v = Math.max(s.speed, targetSpeed(s.score, t), 20);
    // (so many poles to each turn of the wave, evenly along it: Ed, 2026-12-12, "about 6 or 7 poles approx equally
    // placed on each cycle"; how fast the wave turns drifts, and the poles' rate with it)
    // (the trees' wave: Ed's frequency knob, eased from the entry's to the transition's: archTreeHz)
    const way = towardsStarfield(s.score, t);
    // (and on past the transition to the ceiling, towards its end values: Ed, 2026-12-13, "Keep changing: add end knobs")
    const along = (v: [number, number], end: number) => (way < 1 ? v[0] + (v[1] - v[0]) * way : v[1] + (end - v[1]) * pastStarfield(s.score, t));
    const hz = t.archTrees ? along(t.archTreeHz, t.archTreeHzEnd) : between(t.archSnakeHz[0], t.archSnakeHz[1], d / t.archSnakeDrift[1] + k.wave0);
    const rate = hz * between(t.archSnakePoles[0], t.archSnakePoles[1], d / t.archSnakeDrift[0] + k.rate0) * share;
    const x = s.hyperspace.find((y) => d >= y.from && d < y.to);
    // (rules 31: the snake plants only along a straight with an arch, Ed, 2026-12-15: "Sine wave trees now only happen
    // during straights-with-an-arch"; its wave turns on all the same, so where it plants is as it would have been)
    const snakeHere = !t.encounters || !!s.encSpans?.some((e) => e.kind === 'straight' && d >= e.d0 && d < e.d1);
    if (x && snakeHere && d >= (x.quietTo ?? x.from) && !(x.calmFrom !== undefined && d >= x.calmFrom)) {
      // (past a split not yet taken each half has the whole wave across its own lanes, so whichever is taken the wave
      // goes on unbroken: across both together, half of it stood on the half not taken)
      const split = s.fork && d >= s.fork.d ? forkBranches(s.fork) : null;
      const roads = split ? [split.left.road, split.right.road] : [roadAt(s, d)];
      // (below the transition the snake plants crystal trees, swinging beyond the road and tightening as the number
      // climbs: Ed, 2026-12-12; tuning.starfieldAt, archTreeSwing)
      // (trees past the transition too, in the transition's look: Ed, 2026-12-12, "just use trees past the transition")
      const p = t.archTrees ? way + (way < 1 ? 0 : pastStarfield(s.score, t)) : -1;
      roads.forEach((road, i) => {
        const mid = (road.left + road.right) / 2;
        const reach = p < 0 ? (road.right - road.left) / 2 : ((road.right - road.left) / 2 + 0.5) * along(t.archTreeSwing, t.archTreeSwingEnd);
        const x = mid + reach * Math.sin(k.phase);
        const half = split ? (i === 0 ? 'left' : 'right') : undefined;
        // (a tree off the ribbon: its trunk as wide as one on it would be, archTreeTrunk)
        const trunk = trunkLanes(t, p, d, i);
        if (p >= 0 && (x < road.left - 0.5 || x > road.right + 0.5)) {
          // Beside the road: scenery, unless it would stand on another road here (the other half of a split).
          if (!roads.some((r) => x >= r.left - 0.5 && x <= r.right + 0.5) && !onJoiningRoad(s, x - 0.5, x + 0.5, d)) plantBeside(s, roads, { id: s.nextId++, d, x, p, half, lanes: trunk }, x < mid ? -1 : 1);
          return;
        }
        if (p < 0) {
          // (the poles before the trees: archTrees off)
          const lane = Math.max(road.left, Math.min(road.right, Math.round(x)));
          // (room for the whole formation on one side of it)
          const room = Math.max(lane - road.left, road.right - lane) >= s.factors.length;
          if (room && !inArchClear(s, t, lane, d) && !inEncounterClear(s, lane, d)) {
            s.obstacles.push({
              id: s.nextId++, kind: 'pole', row: s.rows, lane, d, level: POLE_LEVEL, size: sizeForLevel(61), passed: false,
              v: 0, targetV: 0, targetLane: lane, signal: 0, think: 0,
            });
          }
          return;
        }
        // A tree on the ribbon: its trunk `trunk` lanes wide, thinning as the number climbs, covering no more than `band`
        // lanes in from an edge, the band widening to the whole road by the transition (archTreeTrunk, archTreeEdge); a
        // trunk wider than the band overhangs the edge, the rest of it off the ribbon.
        const width = road.right - road.left + 1;
        const band = Math.max(1, Math.min(width, Math.round(t.archTreeEdge + (width / 2 - t.archTreeEdge) * p)));
        const L = road.left - 0.5;
        const R = road.right + 0.5;
        const hw = trunk / 2;
        let cx = x;
        if (cx < mid ? cx + hw - L > band : R - (cx - hw) > band) cx = cx < mid ? L + band - hw : R - band + hw;
        // (a trunk about a lane wide stands in the middle of its lane, so it covers one lane, never the line between two:
        // Ed, 2026-12-12, "Post transition trunks don't always seem to be one lane wide")
        if (trunk < 1.5 && cx >= L && cx <= R) cx = Math.max(road.left, Math.min(road.right, Math.round(cx)));
        // (a trunk of whole lanes stands on whole lanes: an odd width centred on a lane, an even one on the line between
        // two, so it covers just its width: Ed, 2026-12-13, "Quantise trunk widths to 1-4 lanes")
        else if (t.archTreeWhole && cx + hw > L && cx - hw < R) cx = trunk % 2 ? Math.round(cx) : Math.floor(cx) + 0.5;
        // (the lanes it covers: each more than a fifth under it)
        const lanes: number[] = [];
        for (let lane = road.left; lane <= road.right; lane++) if (lane + 0.5 > cx - hw + 0.2 && lane - 0.5 < cx + hw - 0.2) lanes.push(lane);
        if (!lanes.length) {
          if (!roads.some((r) => cx + hw > r.left - 0.5 && cx - hw < r.right + 0.5) && !onJoiningRoad(s, cx - hw, cx + hw, d)) plantBeside(s, roads, { id: s.nextId++, d, x: cx, p, half, lanes: trunk }, cx < mid ? -1 : 1);
          return;
        }
        // (room for the whole formation on one side of it, and none of it in an arch's clear stretch)
        const lo = lanes[0];
        const hi = lanes[lanes.length - 1];
        const room = Math.max(lo - road.left, road.right - hi) >= s.factors.length;
        if (!room || lanes.some((lane) => inArchClear(s, t, lane, d) || inEncounterClear(s, lane, d))) return;
        const poles = lanes.map((lane) => {
          const id = s.nextId++;
          s.obstacles.push({
            id, kind: 'pole', row: s.rows, lane, d, level: POLE_LEVEL, size: sizeForLevel(61), passed: false,
            v: 0, targetV: 0, targetLane: lane, signal: 0, think: 0, tree: p,
          });
          return id;
        });
        (s.plantings ??= []).push({ id: poles[0], d, x: cx, p, poles, lanes: trunk, half });
      });
    }
    const gap = onBeat ? beatGap * v : v / rate;
    if (onBeat) k.beat! += 1;
    k.phase = (k.phase + TAU * hz * (gap / v)) % TAU;
    k.d += gap;
  }
}

/**
 * A tree's trunk, in lanes: from archTreeTrunk's entry width to its transition width as the number climbs (`p`, 0 to 1),
 * and from the transition on its transition width. With tuning.archTreeWhole (rules 26), a whole number of lanes, 1 to 4
 * (Ed, 2026-12-13: "Quantise trunk widths to 1-4 lanes, getting narrower smoothly up to the starfield transition where
 * they become 1 lane"): of the two whole widths either side of the eased width, the wider as often as the eased width
 * is past the narrower (so at 3.4 lanes, 4 four times in ten, 3 otherwise), picked by a hash of where the tree stands
 * (no draw from the run's random numbers), so the shares slide from one width to the next with no jump.
 */
export function trunkLanes(t: Tuning, p: number, d: number, road: number): number {
  const w = Math.max(1, t.archTreeTrunk[0] + (t.archTreeTrunk[1] - t.archTreeTrunk[0]) * Math.min(1, Math.max(0, p)));
  if (!t.archTreeWhole) return w;
  if (p >= 1) return Math.max(1, Math.min(4, Math.round(t.archTreeTrunk[1])));
  const lo = Math.floor(w);
  let h = (Math.round(d * 16) * 2654435761 + road * 40503) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 2246822519) >>> 0;
  h = (h ^ (h >>> 13)) >>> 0;
  return Math.max(1, Math.min(4, lo + (h / 4294967296 < w - lo ? 1 : 0)));
}

/** How far a trunk off the ribbon keeps from every lane the ribbon has there, in lanes past its edge (TREE_CLEAR). */
export const TREE_CLEAR = 0.5;
/** How far along the road either side of a tree the lanes it keeps clear of are looked for (an edge lane tapering in or out). */
const TREE_CLEAR_ALONG = 80;

/**
 * Is a trunk from `lo` to `hi` (lanes, across) at `d` clear of every lane the riders' ribbon will have there, by TREE_CLEAR:
 * the road (and each half of a split) at `d` and a little either side, and any road joining a merge? (Ed, 2026-12-13: "In
 * hyperspace I still drive through non-obstacle trunks all the time. We decide where the ribbons go and where trunks are
 * placed so this doesn't need to happen. Trunks not destined to be obstacles shouldn't need to be in the path of the
 * ribbon.")
 */
export function treeClear(s: SimState, roads: RoadSegment[], lo: number, hi: number, d: number): boolean {
  const off = (r: { left: number; right: number }) => hi <= r.left - 0.5 - TREE_CLEAR || lo >= r.right + 0.5 + TREE_CLEAR;
  if (!roads.every(off)) return false;
  if (!roads.length || roads.length === 1) for (const dd of [d - TREE_CLEAR_ALONG, d + TREE_CLEAR_ALONG]) if (dd > s.dist && !(s.fork && dd >= s.fork.d) && !off(roadAt(s, dd))) return false;
  if (s.fork) {
    const b = forkBranches(s.fork);
    if (d >= s.fork.d - TREE_CLEAR_ALONG && d < s.fork.d && ![b.left.road, b.right.road].every(off)) return false;
  }
  return !onJoiningRoad(s, lo - TREE_CLEAR, hi + TREE_CLEAR, d);
}

/**
 * Plant a tree off the ribbon where the wave put it, or, if its trunk would reach the ribbon's lanes (its width in lanes
 * with TREE_CLEAR to spare), pushed out on its own side until it is clear; if it can't be within a few lanes (between the
 * halves of a split, say), not at all. Its id is taken either way, so every other id, and the run, are as before: a tree
 * off the ribbon is only scenery.
 */
function plantBeside(s: SimState, roads: RoadSegment[], pl: Planting, side: number): void {
  const hw = (pl.lanes ?? 1) / 2;
  const most = hw * 2 + 3;
  for (let push = 0; push <= most; push += 0.25) {
    const x = pl.x + side * push;
    if (treeClear(s, roads, x - hw, x + hw, pl.d)) {
      // (beside a split, a tree belongs to the half on whose side of the split it stands, whichever half's wave planted it:
      // one beside the half not taken goes off with that branch, so it must stand on that branch's side, or the branch
      // bending away would carry it across the road ridden. Ed, 2026-12-14: "a trunk in a lane you ride, with no hazard
      // colour, that you pass through without crashing. I just passed one on the left": the right half's wave had planted
      // it far out on the left, and when the left branch was taken it went right with the other, across the riders.)
      const half = roads.length === 2 ? (x < (roads[0].right + roads[1].left) / 2 ? 'left' : 'right') : pl.half;
      (s.plantings ??= []).push(push || half !== pl.half ? { ...pl, x, half } : pl);
      return;
    }
  }
}

/**
 * Would a tree from `lo` to `hi` (lanes, across) at `d` stand on a road joining a merge there, one already in view or one
 * of a split not yet taken (Ed, 2026-12-12: "if I take the smaller branch sometimes there are trees that look like they
 * cross the lanes but are not obstacles": the joining road's lanes came in under a tree planted beside the road)? Its
 * lanes count from well before it joins to where it does (past that they are the road's, checked as the road).
 */
function onJoiningRoad(s: SimState, lo: number, hi: number, d: number): boolean {
  const joins: AuxRoad[] = s.aux.filter((a) => a.kind === 'join');
  if (s.fork) {
    const b = forkBranches(s.fork);
    joins.push(b.left.joining, b.right.joining);
  }
  return joins.some((a) => d >= a.d - 900 && d <= a.d + 50 && hi > a.left - 0.5 && lo < a.right + 0.5);
}

/** How far the number has come from hyperspace's entry towards the transition (tuning.starfieldAt), 0 to 1, on its log scale. */
/** How far the number is from the transition (0) to the ceiling, MAX_SCORE (1), on the number's scale. */
export function pastStarfield(score: number, t: Tuning): number {
  const a = Math.log(Math.max(1, t.starfieldAt));
  const b = Math.log(MAX_SCORE);
  return b <= a ? 0 : Math.min(1, Math.max(0, (Math.log(Math.max(1, score)) - a) / (b - a)));
}

export function towardsStarfield(score: number, t: Tuning): number {
  const a = Math.log(Math.max(1, t.hyperspaceEnter));
  const b = Math.log(Math.max(t.hyperspaceEnter * 1.0001, t.starfieldAt));
  return Math.min(1, Math.max(0, (Math.log(Math.max(1, score)) - a) / (b - a)));
}

/** Hyperspace's next encounter (rules 31): a gauntlet's splits in turn, else a fresh pick (encounters.ts pickEncounter). */
function nextEncounter(s: SimState, t: Tuning): EncounterKind {
  const e = (s.enc ??= { last: null, gauntletLeft: 0, rng: makeRng((s.seed ^ 0x5eed0c1e) >>> 0) });
  if (e.gauntletLeft > 0) {
    e.gauntletLeft--;
    return 'gauntlet';
  }
  const kind = pickEncounter(e, towardsStarfield(s.score, t), t.encOnly);
  if (kind === 'gauntlet') e.gauntletLeft = int(e.rng, ENCOUNTER_SECONDS.gauntletSplits[0], ENCOUNTER_SECONDS.gauntletSplits[1]) - 1;
  e.last = kind;
  return kind;
}

/** A blend of a [mountains, starfield] pair of [least, most] seconds at how far the number has come, drawn from the encounters' own numbers. */
function encSeconds(s: SimState, t: Tuning, pair: [number, number][]): number {
  const w = towardsStarfield(s.score, t);
  const lo = pair[0][0] + (pair[1][0] - pair[0][0]) * w;
  const hi = pair[0][1] + (pair[1][1] - pair[0][1]) * w;
  return range(s.enc!.rng, lo, hi);
}

/** The pace an encounter is laid at: the speed now or the number's, whichever is faster. */
const encPace = (s: SimState, t: Tuning): number => Math.max(s.speed, targetSpeed(s.score, t), 20);

/** Metres the straight after an encounter's merge runs, to the next split. */
function straightLength(s: SimState, t: Tuning, enc: EncounterKind): number {
  const key = enc === 'straight' ? 'straight' : enc === 'gauntlet' ? 'gauntlet' : enc === 'rift' ? 'rift' : 'breather';
  return encSeconds(s, t, ENCOUNTER_SECONDS[key]) * encPace(s, t);
}

/**
 * Lay what an encounter's straight holds, as its split is taken (the road after the merge known now, `road`), from the
 * merge to the next split: a lone arch (`straight`), rifts (`rift`), or a breather's calm (`breather`). All of it is past
 * the merge, beyond where things are first drawn.
 */
function layStraight(s: SimState, t: Tuning, f: Fork, road: RoadSegment): void {
  const e = s.enc;
  if (!e) return;
  const v = encPace(s, t);
  const a = f.joinD;
  const b = f.joinD + s.forkGap;
  const width = road.right - road.left + 1;
  const starfield = s.score >= t.starfieldAt;
  if (f.enc !== 'gauntlet' && f.enc !== 'split') (s.encSpans ??= []).push({ kind: f.enc!, d0: a, d1: b });
  if (f.enc === 'straight') {
    // An arch standing alone partway along (Ed, 2026-12-15: "In mountains, arches can be separate from splits"), 4 to 7
    // lanes as today (q674), never the width last scored where another fits, at least archMargin seconds from either end.
    const most = Math.min(7, width);
    if (most < 2) return;
    const spans: number[] = [];
    for (let w = Math.min(4, most); w <= most; w++) spans.push(w);
    const fresh = spans.filter((w) => w !== s.archScored);
    const pool = fresh.length ? fresh : spans;
    const span = pool[Math.floor(rand(e.rng) * pool.length)];
    const lane = road.left + Math.floor(rand(e.rng) * (width - span + 1));
    const margin = ENCOUNTER_SECONDS.archMargin * v;
    const at = a + (b - a) * range(e.rng, 0.4, 0.65);
    const d = Math.min(Math.max(at, a + margin), Math.max(a + margin, b - margin));
    s.ramps.push({ id: s.nextId++, lane, d, runup: 0, passed: false, ring: true, span, sides: 0, arch: true, pace: v });
    s.ramps.sort((x, y) => x.d - y.d);
    s.obstacles = s.obstacles.filter((o) => !inArchClear(s, t, o.lane, o.d));
    return;
  }
  if (f.enc === 'rift') {
    // Rifts (Ed: "long fissures of one or two lane widths in the middle of a straight"): in the mountains one, in the
    // lanes the formation holds now, so missing it takes a deliberate move; in the starfield a field of them, staggered.
    const n = starfield ? Math.floor(range(e.rng, ENCOUNTER_SECONDS.fieldRifts[0], ENCOUNTER_SECONDS.fieldRifts[1] + 1)) : 1;
    let d0 = a + (b - a) * range(e.rng, 0.3, 0.45);
    const mine = s.factors.map((_, i) => s.lead + s.facing * i);
    for (let k = 0; k < n; k++) {
      const w = chance(e.rng, 0.5) ? 1 : 2;
      // (room for a lane of the road on either side of it, so a formation can span it)
      const fits: number[] = [];
      for (let L = road.left + 1; L + w - 1 <= road.right - 1; L++) fits.push(L);
      if (!fits.length) break;
      const held = fits.filter((L) => mine.some((m) => m > L - 0.5 && m < L + w - 0.5));
      const pool = !starfield && held.length ? held : fits;
      const left = pool[Math.floor(rand(e.rng) * pool.length)];
      const len = range(e.rng, ENCOUNTER_SECONDS.riftLength[0], ENCOUNTER_SECONDS.riftLength[1]) * v;
      const d1 = Math.min(d0 + len, b - 60);
      if (d1 > d0 + 30) (s.rifts ??= []).push({ id: s.nextId++, d0, d1, left, right: left + w - 1 });
      d0 += range(e.rng, ENCOUNTER_SECONDS.fieldGap[0], ENCOUNTER_SECONDS.fieldGap[1]);
      if (d0 > b - 120) break;
    }
    s.obstacles = s.obstacles.filter((o) => !inEncounterClear(s, o.lane, o.d));
    return;
  }
  if (f.enc === 'breather') {
    // A calm straight with nothing in the way and a setpiece (Ed: "Breathers can have some other visual setpiece ...";
    // "Aurora breather sounds good"; "Starfield setpiece can be a barrel roll").
    // (or, in either, a dive through a geode cave and a climb back out: Ed, 2026-12-15)
    let setpiece: BreathSetpiece = chance(e.rng, GEODE_SHARE) ? 'geode' : starfield ? 'roll' : 'aurora';
    if (t.breathOnly === 'geode' || (t.breathOnly === 'aurora' && !starfield) || (t.breathOnly === 'roll' && starfield)) setpiece = t.breathOnly;
    (s.breathers ??= []).push({ d0: a, d1: b, setpiece });
    s.obstacles = s.obstacles.filter((o) => !inEncounterClear(s, o.lane, o.d));
  }
}

/** Kept clear for an encounter (rules 31): a breather's straight, any lane; a rift's lanes along it and a little either side. */
function inEncounterClear(s: SimState, lane: number, d: number): boolean {
  if (s.breathers?.some((x) => d >= x.d0 - 20 && d <= x.d1)) return true;
  return !!s.rifts?.some((r) => d >= r.d0 - 30 && d <= r.d1 + 30 && lane > r.left - 1.5 && lane < r.right + 1.5);
}

/**
 * The rifts (rules 31; Ed, 2026-12-15): each bike, in its own lane at its own place (q674), over a rift that would take
 * it (riftTakes: in its lanes, the formation not spanning it) falls in, counted as a split's loss is (its number
 * divided out; the drawing breaks it up as one cut away at a split); every bike in, a wipeout (q674: "Yes, a wipeout").
 */
function riftStep(s: SimState, t: Tuning, events: SimEvent[]): void {
  // (?autopilot, tuning.noHits: nothing harms the bikes, a rift no more than a pole)
  if (t.noHits) return;
  for (const r of s.rifts!) {
    if (s.dist < r.d0 || s.dist > r.d1 || !s.factors.length) continue;
    const lanes = s.factors.map((_, i) => s.lead + s.facing * i);
    const taken = riftTakes(lanes, r);
    if (!taken.length) continue;
    if (taken.length >= s.factors.length) {
      wipeOut(s, t, events, null);
      return;
    }
    const gone = new Set(taken);
    s.factors.forEach((f, i) => {
      if (!gone.has(i)) return;
      s.score /= Math.pow(f.p, f.e);
      events.push({ type: 'forcedOff', prime: f.p, fork: true, rift: true });
    });
    s.score = Math.round(s.score);
    const firstKept = s.factors.findIndex((_, i) => !gone.has(i));
    s.factors = s.factors.filter((_, i) => !gone.has(i));
    s.lead += s.facing * firstKept;
    s.leadX += s.facing * firstKept;
    s.prevLeadX = s.leadX;
  }
}

/**
 * Is (lane, d) in an arch's clear stretch (tuning.hyperspaceArches): its lanes from archClearBeforeSeconds of riding
 * before it to archClearSeconds after (Ed, 2026-12-11: "The important fairness measure is poles immediately after arches;
 * if you fill an archway you shouldn't crash before you have time to change"). The riding is at its pace (the speed
 * when it was placed) or the number's, whichever is faster; a pole's own length either side.
 */
function inArchClear(s: SimState, t: Tuning, lane: number, d: number): boolean {
  for (const r of s.ramps) {
    if (!r.arch || !inRampLanes(r, lane, 0.6)) continue;
    const v = Math.max(r.pace ?? 0, s.speed, targetSpeed(s.score, t));
    const pad = OBSTACLE_SHAPE.pole.halfLength + 1;
    if (d > r.d - t.archClearBeforeSeconds * v - pad && d < r.d + t.archClearSeconds * v + pad) return true;
  }
  return false;
}

/** Clear a ramp's lanes of anything standing on its run-up, at it or over its flight (as placeRamp does). */
function clearRampLanes(s: SimState, t: Tuning, ramp: Ramp): void {
  const after = rampClearAfter(s, t);
  const before = rampClearBefore(ramp, t);
  const { d } = ramp;
  s.obstacles = s.obstacles.filter((o) => {
    // A big machine's whole length is kept out of the stretch.
    const room = 2 + (o.kind === 'rider' ? 10 : o.kind === 'traffic' ? 10 + reachOf(o.kind) : isMachine(o.kind) ? reachOf(o.kind) : 0);
    // A titan arch whose passage is the ramp's lane goes whole: no ramp, run-up or jumper under an arch.
    const open = passageOf(o);
    const inLane = inRampLanes(ramp, o.lane, 0.6) || (open !== undefined && inRampLanes(ramp, open, 0.6));
    return !(inLane && o.d >= d - before - room && o.d <= d + after + room);
  });
}

function pickBlockedCount(s: SimState, laneCount: number): number {
  const r = rand(s.rng);
  // Fractions of the road, so the same pacing works on any number of lanes.
  let share: number;
  if (s.rows < 8) share = r < 0.75 ? 0.2 : 0.4;
  else if (s.rows < 30) share = r < 0.45 ? 0.2 : r < 0.9 ? 0.4 : 0.6;
  else share = r < 0.3 ? 0.2 : r < 0.75 ? 0.4 : r < 0.95 ? 0.6 : 0.8;
  return Math.max(1, Math.min(laneCount - 1, Math.round(share * laneCount)));
}

function shuffledLanes(rng: Rng, count: number): number[] {
  const lanes = Array.from({ length: count }, (_, i) => i);
  for (let i = count - 1; i > 0; i--) {
    const j = Math.floor(rand(rng) * (i + 1));
    [lanes[i], lanes[j]] = [lanes[j], lanes[i]];
  }
  return lanes;
}

/**
 * How far past a ramp its lane is kept clear (Ed, 2026-12-07: the whole distance a jumper flies, so
 * it never comes down just in front of something): the air time plus `rampLandingClear` seconds of
 * riding, at the faster of the speed now and the speed the number would give doubled (a jump raises the
 * number, and with it the speed, in the air); never less than rampClear.
 */
export function rampClearAfter(s: SimState, t: Tuning): number {
  if (!(t.rampLandingClear > 0)) return t.rampClear;
  const fly = Math.max(s.speed, targetSpeed(Math.min(MAX_SCORE, s.score * 2), t));
  return Math.max(t.rampClear, fly * (t.rampAirTime + t.rampLandingClear));
}

/**
 * Is (lane, d) within a jump ramp's clear stretch of its own lane (rampClear before it, rampClearAfter
 * after it), widened by `margin` metres either way?
 */
function nearRamp(s: SimState, t: Tuning, lane: number, d: number, margin: number): boolean {
  if (!s.ramps.length) return false;
  const after = rampClearAfter(s, t);
  return s.ramps.some((r) => inRampLanes(r, lane, 0.6) && d > r.d - rampClearBefore(r, t) - margin && d < r.d + after + margin);
}

/**
 * How far before a ramp's lip its lane is kept clear: its whole run-up and a margin (Ed, 2026-12-07: no
 * obstacles on the run-up), or rampClear (40 m) for a ramp stood with rampRunupClear off.
 */
export function rampClearBefore(r: Ramp, t: Tuning): number {
  return r.runup > 0 ? Math.max(t.rampClear, runupClearBefore(r.runup)) : t.rampClear;
}

/** The run-up a ramp stood now gets: 2.5 s of riding at the speed the bikes have or are easing to; 0 with rampRunupClear off. */
function runupNow(s: SimState, t: Tuning): number {
  return t.rampRunupClear > 0 ? runupLength(Math.max(s.speed, targetSpeed(s.score, t))) : 0;
}

/** The score the bikes make: always the product of their numbers. */
export function formationScore(bikes: readonly Factor[]): number {
  return bikes.reduce((n, b) => n * Math.pow(b.p, b.e), 1);
}

/**
 * Stand a jump ramp in a lane, d metres along, and clear its lane of anything
 * standing just before or after it. Used by placeRamps, by tests and by the
 * ?ramp=near switch.
 */
export function placeRamp(s: SimState, lane: number, d: number, t: Tuning = defaultTuning, runup = runupNow(s, t)): Ramp {
  const ramp: Ramp = { id: ++s.rampCount, lane, d, runup, passed: false };
  if (t.hyperspace && t.hyperspaceRings && inHyperspace(s, d)) ramp.ring = true;
  // (the puzzle field: a ring row there spans its shape's lanes)
  if (ramp.ring && t.hyperspacePuzzle && !t.hyperspaceArches) shapeRow(s, t, ramp);
  s.ramps.push(ramp);
  s.ramps.sort((a, b) => a.d - b.d);
  // An enemy rider gets room to brake as well: one just outside the clear stretch would creep into it.
  clearRampLanes(s, t, ramp);
  if (ramp.span) puzzlePoles(s, ramp, t);
  return ramp;
}

/**
 * Where the next jump ramp may stand: the first distance from d that is clear of
 * every fork's approach, its branches (one of which ramps between levels) and
 * its merge, and more than wallRampClear from every smash wall. Infinity while
 * the next fork is still to come and could be close.
 */
function rampAllowedFrom(s: SimState, t: Tuning, d: number, runup: number): number {
  // A run-up kept clear never reaches back into a fork's stretch either (it would lie on a branch).
  const back = runup > 0 ? runupClearBefore(runup) : 0;
  for (const z of s.noRamp) if (d >= z.from && d - back <= z.to) return z.to + back + 1;
  // And no wall on that run-up, nor within rampClear of its far end.
  const wallBack = Math.max(t.wallRampClear, back > 0 ? back + t.rampClear : 0);
  for (const w of s.walls) if (w.d >= d - wallBack && w.d <= d + t.wallRampClear) return w.d + wallBack + 1;
  // Nor on an open drawbridge: not the ramp, its run-up, nor where a jumper lands.
  if (t.drawbridges) {
    const before = back > 0 ? back : t.rampClear;
    const after = rampClearAfter(s, t);
    for (const c of s.crossings) {
      if (c.kind !== 'drawbridge') continue;
      const z = drawbridgeClear(c);
      if (d + after >= z.from && d - before <= z.to) return z.to + before + 1;
    }
  }
  // The puzzle field's quiet start: no jump whose chevrons (CHEVRON_LEAD run-ups before it) reach back into it.
  if (t.hyperspacePuzzle) {
    const strip = s.hyperspace.find((x) => x.quietTo !== undefined && d >= x.from && d < x.to);
    if (strip && d - CHEVRON_LEAD * runup < strip.quietTo!) return strip.quietTo! + CHEVRON_LEAD * runup + 1;
  }
  // No city ramp before a strip whose start is placed (tuning.hyperspaceClearsRamps, question 568): the next is in the strip.
  if (t.hyperspace && t.hyperspaceClearsRamps) for (const x of s.hyperspace) if (d < x.from && x.from > s.dist) return x.from;
  if (s.fork) return d < s.fork.d - t.rampForkClear ? d : Infinity;
  // (no fork can come in or near hyperspace with lanes on: a ramp there need not wait for one)
  const strip = t.hyperspace && t.hyperspaceLanes ? s.hyperspace.find((x) => d >= x.from - HYPERSPACE_VOID && d < x.to + HYPERSPACE_VOID) : undefined;
  if (strip && d + t.rampForkClear < strip.to + HYPERSPACE_VOID + 300) return d;
  if (t.forks && d >= s.nextForkD - t.rampForkClear) return Infinity;
  return d;
}

/** Now and then, stand a jump ramp in a lane well ahead, before the obstacles there are planned, whatever the bikes carry. */
function placeRamps(s: SimState, t: Tuning): void {
  while (s.noRamp.length && s.noRamp[0].to < s.dist - 100) s.noRamp.shift();
  if (!t.ramps) return;
  // A run-up kept clear is planned before any row on it, so standing the ramp never takes away something
  // already on the road (rows are planned spawnAhead ahead).
  // (in hyperspace as much further as the scattered rows are placed sooner, so a ramp still comes before the poles round it)
  const horizon = s.dist + t.spawnAhead + (t.rampRunupClear > 0 ? RUNUP_CLEAR_MAX : t.rampClear) + 20 + scatterLead(s, t, s.nextRampD);
  // (the puzzle field's rows further, PUZZLE_RAMP_AHEAD, so their poles appear as far ahead as the others)
  const reach = () => (t.hyperspacePuzzle && t.hyperspace && inHyperspace(s, s.nextRampD) ? Math.max(horizon, s.dist + PUZZLE_RAMP_AHEAD) : horizon);
  while (s.nextRampD < reach()) {
    const runup = runupNow(s, t);
    const from = rampAllowedFrom(s, t, s.nextRampD, runup);
    if (from === Infinity) return; // wait until the fork ahead is planned and taken
    if (from > s.nextRampD) {
      s.nextRampD = from;
      continue;
    }
    // (with arches, the strip's only rows are its arches: Ed, 2026-12-11)
    if (t.hyperspaceArches && t.hyperspace && (inHyperspace(s, s.nextRampD) || nearHyperspace(s, s.nextRampD - 200, s.nextRampD + 200))) {
      s.nextRampD += 100;
      continue;
    }
    const road = roadAt(s, s.nextRampD);
    // (in hyperspace never in a lane that leaves before the jumper lands: only lanes still there past its landing)
    let lo = road.left;
    let hi = road.right;
    if (t.hyperspace && t.hyperspaceLanes && inHyperspace(s, s.nextRampD)) {
      const after = rampClearAfter(s, t);
      for (const r of s.road) if (r.d > s.nextRampD && r.d < s.nextRampD + after + 20) { lo = Math.max(lo, r.left); hi = Math.min(hi, r.right); }
      if (hi < lo) { lo = road.left; hi = road.right; }
    }
    const lane = lo + Math.floor(rand(s.rampRng) * (hi - lo + 1));
    placeRamp(s, lane, s.nextRampD, t, runup);
    // (the puzzle field: ring rows more often in the strip, puzzleRampMinGap to puzzleRampMaxGap apart)
    const puzzle = t.hyperspacePuzzle && t.hyperspace && inHyperspace(s, s.nextRampD);
    const gap = range(s.rampRng, puzzle ? t.puzzleRampMinGap : t.rampMinGap, puzzle ? t.puzzleRampMaxGap : t.rampMaxGap);
    // (the puzzle field: never so close that the next jump's chevrons, CHEVRON_LEAD run-ups before it, reach back over
    // this one's, which run CHEVRON_AFTER past it; Ed, 2026-12-09, "jump run-ups seem to overlap now - move them further
    // apart so that they don't overlap")
    s.nextRampD += puzzle ? Math.max(gap, CHEVRON_LEAD * Math.max(runup, runupNow(s, t)) * 1.1 + CHEVRON_AFTER + 60) : gap;
  }
}

/**
 * The bikes have reached a jump ramp: every bike in its lane jumps and lands
 * one number higher (each rider of a pack too). Nothing is re-factorised: the
 * bike keeps its new number until the next swipe. The score is the product of
 * the bikes, so it changes at once, and the peak with it. Through a ring row
 * (hyperspace) the same, but with no flight: the bikes stay on the ribbon.
 */
function jumpRamps(s: SimState, t: Tuning, events: SimEvent[]): void {
  s.factors.forEach((b, index) => {
    if (!b.air) return;
    b.air = Math.max(0, b.air - STEP);
    if (b.air === 0) {
      delete b.air;
      events.push({ type: 'land', index });
    }
  });
  // (After the ending's trigger a bike in the air still lands, but nothing more is jumped.)
  if (s.proved) return;
  for (const ramp of s.ramps) {
    if (ramp.passed || ramp.d > s.dist) continue;
    ramp.passed = true;
    if (ramp.d < s.prevDist) continue;
    const lanes = bikeLanes(s);
    const jumped: { index: number; from: number; to: number; riders: number }[] = [];
    let pushed = false;
    // A shape row in the puzzle field pays only to a formation that fits it exactly (Ed, 2026-12-09: "hyperspace jumps
    // should only give me the bonus if I go through them with the right number of lanes"): as many bikes as it spans
    // lanes, every one of them in its lanes, none in the air. Any other formation rides through it for nothing. (The
    // puzzle's scoring, the shapes taken in order circle to hexagon, will go here.)
    if (ramp.span && !(s.factors.length === ramp.span && s.factors.every((b, i) => !b.air && inRampLanes(ramp, lanes[i], 0.5)))) continue;
    s.factors.forEach((b, index) => {
      if (!inRampLanes(ramp, lanes[index], 0.5) || b.air) return;
      // At the ceiling: a bike whose +1 would take the score past MAX_SCORE rides over the ramp.
      if (formationScore(s.factors) / Math.pow(b.p, b.e) * Math.pow(b.p + 1, b.e) > MAX_SCORE) {
        pushed = true;
        return;
      }
      jumped.push({ index, from: b.p, to: b.p + 1, riders: b.e });
      b.jumpedFrom ??= b.p;
      b.p += 1;
      // A ring row gives the +1 with no flight: the bike stays on the ribbon.
      if (!ramp.ring) b.air = t.rampAirTime;
    });
    // The puzzle field: a scored row's size joins the last two, and rows not yet in sight are sized afresh, never one of them.
    if (jumped.length && ramp.arch) s.archScored = ramp.span;
    if (jumped.length && ramp.span) puzzleScored(s, ramp.span);
    if (jumped.length && ramp.span) puzzleCycleOn(s, t, ramp.span);
    if (jumped.length) {
      s.score = formationScore(s.factors);
      s.peak = Math.max(s.peak, s.score);
      events.push({ type: 'jump', ramp, bikes: jumped, score: s.score });
      if (s.score === MAX_SCORE) prove(s, events, 'reached');
    }
    if (pushed && t.provedOn === 'pushed') prove(s, events, 'pushed');
    if (s.proved) return;
  }
}

/** Does every bike of a formation break a wall of this prime? (A rider only smashes what is smaller than its own number.) */
export function clearsWall(bikes: readonly Bike[], prime: number): boolean {
  return bikes.length > 0 && bikes.every((b) => b.p > prime);
}

/**
 * The nearest score to `score`, no more than `maxSwipes` swipes away, whose formation breaks a wall
 * of `prime` cleanly and fits on `lanes` lanes: the score itself if it already does, otherwise one
 * swipe away (up first), then two, and so on. Null if there is none.
 */
export function wallSolution(score: number, prime: number, lanes: number, maxSwipes: number): number | null {
  for (let k = 0; k <= maxSwipes; k++) {
    for (const n of k === 0 ? [score] : [score + k, score - k]) {
      if (n < 2 || n > MAX_SCORE) continue;
      const f = factorise(n);
      if (f.length <= lanes && clearsWall(f, prime)) return n;
    }
  }
  return null;
}

/** Is d far enough from every fork, merge and jump ramp for a smash wall? */
function wallAllowedAt(s: SimState, t: Tuning, d: number): boolean {
  for (const z of s.noWall) if (d >= z.from && d <= z.to) return false;
  // Not on an open drawbridge (its biggest pieces reach 10 m either side).
  if (onDrawbridge(s, t, d, 12)) return false;
  if (s.fork ? d >= s.fork.d - t.wallForkClear : t.forks && d >= s.nextForkD - t.wallForkClear) return false;
  // Nor on a ramp's run-up kept clear, nor within rampClear of its far end.
  return !s.ramps.some((r) => d >= r.d - Math.max(t.wallRampClear, r.runup > 0 ? rampClearBefore(r, t) + t.rampClear : 0) && d <= r.d + t.wallRampClear);
}

/**
 * Whether a wall of `prime` at d can be broken cleanly in time by a formation of at most `width` bikes: the
 * formation already does, or a score within `wallMaxSwipes` swipes does, with time to see it (wallReactTime)
 * and swipe there at the speed the bikes will ride (which follows the number). The old fairness rule
 * (tuning.wallFairness); with it off, walls no longer wait for this, and the bots use it to count walls that
 * could not have been broken in time.
 */
export function wallFairAt(s: SimState, t: Tuning, d: number, prime: number, width: number): boolean {
  if (clearsWall(s.factors, prime) && s.factors.length <= width) return true;
  const n = wallSolution(s.score, prime, width, t.wallMaxSwipes);
  if (n === null) return false;
  const swipes = Math.abs(n - s.score);
  // Time to get there at the fastest the bikes will ride on the way: the speed of the faster of the
  // two numbers (the speed follows the number), or the speed now if that is higher still.
  const seconds = (d - s.dist) / Math.max(s.speed, targetSpeed(Math.max(n, s.score), t));
  return swipes === 0 || seconds >= t.wallReactTime + s.cooldown + (swipes - 1) * t.transformTime;
}

/**
 * A smash wall is due: if the road at d is clear of forks, merges and ramps, choose its prime; return
 * it, or 0 to try again at the next row. 2s for the first two walls, then 2s or 3s, and from the fifth
 * wall 2s, 3s or 5s. With tuning.wallFairness (off since Ed removed the rule, 2026-12-08) it must also be
 * fair (wallFairAt), a smaller prime tried if not.
 */
function chooseWall(s: SimState, t: Tuning, d: number): number {
  while (s.noWall.length && s.noWall[0].to < s.dist - 100) s.noWall.shift();
  if (!wallAllowedAt(s, t, d)) return 0;
  const choices = s.wallCount < 2 ? [2] : s.wallCount < 4 ? [2, 3] : [2, 3, 5];
  const first = choices[Math.floor(rand(s.wallRng) * choices.length)];
  if (!t.wallFairness) return first;
  const lanes = Math.min(roadLaneCount(s), roadAt(s, d).right - roadAt(s, d).left + 1);
  for (const prime of choices.filter((p) => p <= first).reverse()) {
    if (clearsWall(s.factors, prime) || wallFairAt(s, t, d, prime, lanes)) return prime;
  }
  return 0;
}

/**
 * Stand a smash wall across the whole road, d metres along: one thing of `prime` in every lane, in a
 * straight line. Used by spawnRows, by tests and by the ?wall=near switch.
 */
export function placeWall(s: SimState, d: number, prime: number, t: Tuning = defaultTuning, gate: Gate | null = null): Wall {
  const road = roadAt(s, d);
  const wall: Wall = { id: s.nextId++, d, prime, left: road.left, right: road.right, smashed: 0, hits: 0, done: false };
  if (gate) wall.gate = { left: gate.left, right: gate.right };
  s.walls.push(wall);
  s.walls.sort((a, b) => a.d - b.d);
  let big = 0;
  for (let lane = road.left; lane <= road.right; lane++) {
    // A mixed wall: the gate carries the wall's prime, every other lane an ordinary prime (the row's own).
    const inGate = !gate || (lane >= gate.left && lane <= gate.right);
    placeObstacle(s, lane, d, inGate ? prime : gate!.levels[big++ % gate!.levels.length], t);
    s.obstacles[s.obstacles.length - 1].wall = wall.id;
  }
  return wall;
}

/** A mixed wall's gate: its lanes, and the ordinary primes the big lanes either side of it carry. */
export interface Gate {
  left: number;
  right: number;
  levels: number[];
}

/**
 * Whether a smash wall about to be placed is a mixed one, and if so its gate (Ed, 2026-12-06): about
 * `mixedWallShare` of walls (each wall adds that much to what is owed; a fair mixed wall pays one off),
 * so a seeded run always has the same ones. The gate is two lanes wide on a road of five lanes or more, one otherwise, and
 * stands where the hash puts it. With tuning.wallFairness (off since 2026-12-08) it must also be fair, or it
 * is an ordinary wall: a score within the usual swipes breaks the wall's prime with a formation narrow
 * enough to fit through the gate, with time to swipe there. The big lanes carry the ordinary primes this row drew (and would have thrown away), so no
 * other number of the run moves; only those bigger than the wall's prime, so a big piece never carries
 * the gate's own number.
 */
function chooseGate(s: SimState, t: Tuning, d: number, prime: number, row: readonly Obstacle[]): Gate | null {
  if (!t.mixedWalls || !row.length) return null;
  // Owed a mixed wall `mixedWallShare` of a wall at a time; a wall that cannot be a fair mixed one leaves
  // it owed (at most two, so they never come in a long run of mixed walls once the gate can be fair).
  s.mixedOwed = Math.min(2, s.mixedOwed + t.mixedWallShare);
  if (s.mixedOwed < 1) return null;
  const road = roadAt(s, d);
  const lanes = road.right - road.left + 1;
  const width = lanes >= 5 ? 2 : 1;
  if (lanes <= width) return null;
  // With the old fairness rule only: a formation narrow enough for the gate breaks its prime in time.
  if (t.wallFairness && !wallFairAt(s, t, d, prime, width)) return null;
  const left = road.left + (hash3(s.seed, s.wallCount, 0x9a7e) % (lanes - width + 1));
  // Only primes bigger than the wall's: a big piece carrying the wall's own small prime would just be more
  // gate, and would not read as big. If the row drew none, the wall stays an ordinary one.
  const levels = row.map((o) => o.level).filter((l) => l > prime);
  if (!levels.length) return null;
  s.mixedOwed -= 1;
  return { left, right: left + width - 1, levels };
}

/**
 * The quickest way through a mixed row (tuning.mixedRows): what to swipe to, which way the new formation
 * faces, the lane its lead bike takes, and how many swipes and lane changes that is from where it stands.
 */
export interface RowSolution {
  score: number;
  facing: -1 | 1;
  lead: number;
  swipes: number;
  moves: number;
}

/** Does a formation led from `lead`, facing `facing`, break every lane of a mixed row that its bikes meet? */
export function clearsRow(bikes: readonly Bike[], lead: number, facing: -1 | 1, primes: readonly number[], left: number): boolean {
  return (
    bikes.length > 0 &&
    bikes.every((b, i) => {
      const k = lead + facing * i - left;
      return k >= 0 && k < primes.length && b.p > primes[k];
    })
  );
}

/**
 * The quickest way through a mixed row whose lanes, from `left`, carry `primes`, within `maxSwipes` swipes: the
 * formation as it is (facing as it does), then each score one, two... swipes away factorised afresh (a swipe
 * may turn the formation either way), each led from every lane that keeps it on the row. Quickest is fewest
 * swipes times transformTime plus lane changes times laneChangeTime, the lane changes counted from where the
 * formation would stand (a swipe keeps the lead bike's lane, nudged on to the road). Null if there is none.
 * `maxWidth`: the most bikes a swipe may make (the road's lanes where the bikes are).
 */
export function rowSolution(
  s: Pick<SimState, 'score' | 'factors' | 'lead' | 'facing'>,
  primes: readonly number[],
  left: number,
  maxSwipes: number,
  t: Tuning = defaultTuning,
  maxWidth = primes.length,
): RowSolution | null {
  const right = left + primes.length - 1;
  let best: RowSolution | null = null;
  let bestTime = Infinity;
  for (let k = 0; k <= maxSwipes; k++) {
    for (const n of k === 0 ? [s.score] : [s.score + k, s.score - k]) {
      if (n < 2 || n > MAX_SCORE) continue;
      const bikes = k === 0 ? s.factors : factorise(n);
      if (!bikes.length || bikes.length > primes.length || (k > 0 && bikes.length > maxWidth)) continue;
      for (const facing of k === 0 ? [s.facing] : ([1, -1] as const)) {
        const reach = facing * (bikes.length - 1);
        const lo = left - Math.min(0, reach);
        const hi = right - Math.max(0, reach);
        const from = Math.max(lo, Math.min(hi, s.lead));
        for (let lead = lo; lead <= hi; lead++) {
          if (!clearsRow(bikes, lead, facing, primes, left)) continue;
          const moves = Math.abs(lead - from);
          const time = k * t.transformTime + moves * t.laneChangeTime;
          if (time < bestTime) {
            bestTime = time;
            best = { score: n, facing, lead, swipes: k, moves };
          }
        }
      }
    }
    // Fewer swipes always win once a way is found with no lane change to make.
    const found = best as RowSolution | null;
    if (found && found.moves === 0) break;
  }
  return best;
}

/**
 * A mixed row's primes across `lanes` lanes, from a hash (no random numbers drawn): every prime of `set` once
 * (as many as there are lanes), the other lanes any of them, all in a shuffled order.
 */
export function mixedRowPrimes(seed: number, key: number, lanes: number, set: readonly number[]): number[] {
  const out = set.slice(0, Math.min(set.length, lanes));
  for (let i = out.length; i < lanes; i++) out.push(set[hash3(seed, key, 0x51d0 + i) % set.length]);
  for (let i = lanes - 1; i > 0; i--) {
    const j = hash3(seed, key, 0x7a11 + i) % (i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** The small primes a mixed row mixes, at any number: 2, 3 and 5 (Ed, 2026-12-08, question 484: no 7s). */
export const MIXED_ROW_PRIMES: readonly number[] = [2, 3, 5];

/**
 * Whether a one-prime smash wall about to be placed (not a gate wall) is a mixed row instead, and if so its
 * primes (Ed, 2026-12-08, question 483). About `mixedRowShare` of them, from the `mixedRowFrom`-th wall on: each
 * adds that much to what is owed, a mixed row placed pays one off (at most two owed). Since the wall fairness
 * rule went (Ed, 2026-12-08) it is the first hashed layout, whatever the formation can do. With
 * tuning.wallFairness on it must be fair, or it stays a one-prime wall: a formation within wallMaxSwipes swipes, led from a lane it can reach, breaks every
 * lane it meets, with time to see it, swipe and change lanes at the speed the bikes will ride (the swipes and
 * the lane changes counted one after the other, though the rules let them overlap). A few hashed layouts are
 * tried before giving up.
 */
function chooseMixedRow(s: SimState, t: Tuning, d: number): number[] | null {
  if (!t.mixedRows || s.wallCount < t.mixedRowFrom) return null;
  s.mixedRowOwed = Math.min(2, s.mixedRowOwed + t.mixedRowShare);
  if (s.mixedRowOwed < 1) return null;
  const road = roadAt(s, d);
  const lanes = road.right - road.left + 1;
  if (lanes < 3) return null;
  const set = MIXED_ROW_PRIMES;
  // Without the wall fairness rule (Ed removed it, 2026-12-08), the first layout, whatever the formation can do.
  if (!t.wallFairness) {
    s.mixedRowOwed -= 1;
    return mixedRowPrimes(s.seed, s.wallCount * 8, lanes, set);
  }
  for (let attempt = 0; attempt < 6; attempt++) {
    const primes = mixedRowPrimes(s.seed, s.wallCount * 8 + attempt, lanes, set);
    if (!rowFairAt(s, t, d, primes, road.left)) continue;
    s.mixedRowOwed -= 1;
    return primes;
  }
  return null;
}

/**
 * Whether a mixed row at d (its lanes from `left` carrying `primes`) can be broken in time: a formation within
 * wallMaxSwipes swipes, led from a lane it can reach, breaks every lane it meets, with time to see it
 * (wallReactTime), swipe and change lanes at the speed the bikes will ride. The old fairness rule for mixed rows
 * (tuning.wallFairness); the bots use it to count rows that could not have been broken in time.
 */
export function rowFairAt(s: SimState, t: Tuning, d: number, primes: readonly number[], left: number): boolean {
  const sol = rowSolution(s, primes, left, t.wallMaxSwipes, t, roadLaneCount(s));
  if (!sol) return false;
  if (!sol.swipes && !sol.moves) return true;
  const seconds = (d - s.dist) / Math.max(s.speed, targetSpeed(Math.max(sol.score, s.score), t));
  const swiping = sol.swipes ? s.cooldown + (sol.swipes - 1) * t.transformTime : 0;
  return seconds >= t.wallReactTime + swiping + sol.moves * t.laneChangeTime;
}

/**
 * Stand a mixed smash row across the whole road, d metres along: each lane its own small prime, `primes`
 * left to right (repeated if the road is wider). Used by spawnRows, by tests and by the ?wall=row switch.
 */
export function placeMixedRow(s: SimState, d: number, primes: readonly number[], t: Tuning = defaultTuning): Wall {
  const road = roadAt(s, d);
  const lanes = road.right - road.left + 1;
  const mine = Array.from({ length: lanes }, (_, i) => primes[i % primes.length]);
  const wall: Wall = { id: s.nextId++, d, prime: Math.max(...mine), left: road.left, right: road.right, smashed: 0, hits: 0, done: false, primes: mine };
  s.walls.push(wall);
  s.walls.sort((a, b) => a.d - b.d);
  for (let lane = road.left; lane <= road.right; lane++) {
    placeObstacle(s, lane, d, mine[lane - road.left], t);
    s.obstacles[s.obstacles.length - 1].wall = wall.id;
  }
  return wall;
}

/** A well-mixed hash of three whole numbers (no random numbers drawn, so nothing else in a seeded run moves). */
export function hash3(a: number, b: number, c: number): number {
  let h = (Math.imul(a | 0, 0x9e3779b1) ^ Math.imul(b | 0, 0x85ebca77) ^ Math.imul(c | 0, 0xc2b2ae3d)) >>> 0;
  h ^= h >>> 16;
  h = Math.imul(h, 0x7feb352d) >>> 0;
  h ^= h >>> 15;
  h = Math.imul(h, 0x846ca68b) >>> 0;
  h ^= h >>> 16;
  return h >>> 0;
}

/**
 * The chance that two same-class neighbours become one piece with the number at `n`: `twoLaneChance` picking by
 * place among the primes ('index'); on the log scale (the default) `twoLaneByNumber`, eased between its points on
 * a log scale of the number, held beyond its ends, never above 1 (Ed, 2026-12-07, question 478: two-lane pieces
 * about as often as before the log scale).
 */
export function twoLaneChanceAt(n: number, t: Tuning): number {
  const pts = t.twoLaneByNumber;
  if (t.levelScale === 'index' || !pts?.length) return t.twoLaneChance;
  const x = Math.log(Math.max(1, n));
  let c = pts[pts.length - 1][1];
  if (x <= Math.log(pts[0][0])) c = pts[0][1];
  else
    for (let i = 0; i + 1 < pts.length; i++) {
      const a = Math.log(pts[i][0]);
      const b = Math.log(pts[i + 1][0]);
      if (x <= b) {
        c = pts[i][1] + ((x - a) / (b - a)) * (pts[i + 1][1] - pts[i][1]);
        break;
      }
    }
  return Math.min(1, Math.max(0, c));
}

/**
 * Two-lane pieces (Ed, 2026-12-06): two neighbouring blocked lanes of a row whose things are of the same
 * size class (neither an enemy rider) become one piece `twoLaneChanceAt` the number of the time, decided by hash so
 * no random number is drawn. Each column keeps its own prime and its own judging; the second column is
 * moved level with the first. Never across a fork's split (each branch's lanes pair only among
 * themselves, and nothing pairs across the split near the fork), nor where the road's lanes change
 * within reach (a merge seam opening, a road narrowing).
 */
function pairUp(s: SimState, t: Tuning, row: Obstacle[], branches: RoadSegment[]): void {
  const sorted = row.filter((o) => !moves(o)).sort((a, b) => a.lane - b.lane);
  for (let i = 0; i + 1 < sorted.length; i++) {
    const a = sorted[i];
    const b = sorted[i + 1];
    if (b.lane !== a.lane + 1 || a.pair !== undefined || b.pair !== undefined) continue;
    if (a.trio || b.trio) continue;
    const cls = classOf(a, t);
    if (cls !== classOf(b, t)) continue;
    if (!branches.some((r) => a.lane >= r.left && b.lane <= r.right)) continue;
    if (s.fork && a.d >= s.fork.d - 60 && a.lane <= s.fork.boundary && b.lane > s.fork.boundary) continue;
    // In the huge band a pair with a colossus in it is one colossus across both lanes (two spires stay as they were).
    const colossus = (cls === 'huge' && (a.kind === 'colossus' || b.kind === 'colossus')) || cls === 'colossus';
    const machine = cls === 'industry' || cls === 'war' || cls === 'titan' || colossus;
    const reach = reachOf(colossus ? 'colossus' : machine ? (cls as 'industry' | 'war' | 'titan') : a.kind) + 3;
    let steady = true;
    for (const dd of [-reach, 0, reach]) {
      const r = s.fork && a.d + dd >= s.fork.d ? null : roadAt(s, a.d + dd);
      if (r && (a.lane < r.left || b.lane > r.right)) steady = false;
    }
    if (!steady) continue;
    if (nearRamp(s, t, b.lane, a.d, 0) || nearRamp(s, t, a.lane, a.d, 0)) continue;
    if (hash3(s.seed, a.row, a.lane) % 1000 >= twoLaneChanceAt(s.score, t) * 1000) continue;
    // A big machine's two lanes are one machine of its class (67 to 97: always a machine, never the ladder's
    // tower); each keeps its own prime. Its whole length stays out of ramps' stretches and the clear road.
    let pieceKind: ObstacleKind | null = null;
    if (machine) {
      const kind = colossus ? 'colossus' : (cls as 'industry' | 'war' | 'titan');
      const length = reachOf(kind);
      if (nearRamp(s, t, a.lane, a.d, length) || nearRamp(s, t, b.lane, a.d, length) || a.d - length <= s.clearRoadTo) continue;
      if (onDrawbridge(s, t, a.d, length)) continue;
      pieceKind = kind;
      // (made one piece below, kept only if the road can still be got through: tuning.passable)
      if (!t.passable) a.kind = b.kind = kind;
    }
    // A long vehicle (37 to 61) lies on a diagonal across the two lanes `diagonalPairs` of the time it can, at its full
    // size (Ed, 2026-12-10, question 566): each lane where the vehicle crosses it, the nearer `stagger` metres nearer the
    // bikes (diagonalStagger). Not near a fork ahead, and only where every lane's box is clear (diagonalClear).
    if (!machine && (a.kind === 'truck' || a.kind === 'heavy') && a.kind === b.kind && t.diagonalPairs > 0
      && hash3(s.seed, a.row, a.lane ^ 0x6d1a) % 1000 < t.diagonalPairs * 1000 && !(s.fork && a.d + reach >= s.fork.d - 60)) {
      const slant: 1 | -1 = hash3(s.seed, a.row, a.lane ^ 0x19c3) % 2 ? 1 : -1;
      const st = diagonalStagger(a.level, 2, slant, t, a.cls);
      if (st) {
        const ds = [a.d - st[0], a.d - st[1]];
        const near = Math.min(...ds) - reach;
        const r = roadAt(s, near);
        if (a.lane >= r.left && b.lane <= r.right && diagonalClear(s, t, [a.lane, b.lane], ds, reachOf(a.kind), [...s.obstacles, ...row], new Set([a.id, b.id]))) {
          const kept = keepIfPasses(s, t, row, () => {
            a.d = ds[0];
            b.d = ds[1];
            a.slant = b.slant = slant;
            a.pair = b.id;
            a.pairLane = b.lane;
            b.pair = a.id;
            b.pairLane = a.lane;
          });
          if (kept) {
            i++;
            continue;
          }
        }
      }
    }
    const kept = keepIfPasses(s, t, row, () => {
      if (pieceKind && t.passable) a.kind = b.kind = pieceKind;
      b.d = a.d;
      a.pair = b.id;
      a.pairLane = b.lane;
      b.pair = a.id;
      b.pairLane = a.lane;
    });
    if (!kept) continue;
    i++;
  }
}

/**
 * Three-lane titans (Ed, 2026-12-06 and 07): a titan in a row becomes the middle of one titan across its lane
 * and the lanes either side, `threeLaneChance` of the time (60%), decided by hash so no random number is
 * drawn. A neighbour lane the row had blocked (not with an enemy rider) joins it; an open one is taken only
 * if the row still leaves `threeLaneOpen` lanes open on that road (two: one more than any row leaves). Each
 * lane stays its own obstacle with its own hit-box, its outer lanes taking the titan primes either side of
 * the middle's (`titanFlanks`), all three level with the middle. Only on a road (or branch) of at least
 * `threeLaneMinRoad` lanes; never across a fork's split nor within 60 m before a fork; never where the road's
 * lanes change within its reach (a merge opening, a narrowing); none of its length in a jump ramp's clear
 * stretch, nor back in the clear road after a respawn. Runs before `pairUp`, which leaves its lanes alone.
 * `titanArches` of them (a third) are archways over their middle lane, which is then open (Ed, 2026-12-08).
 */
function trioUp(s: SimState, t: Tuning, row: Obstacle[], branches: RoadSegment[]): void {
  if (!(t.threeLaneChance > 0)) return;
  const byLane = new Map<number, Obstacle>();
  const riders = new Set<number>();
  for (const o of row) {
    if (moves(o)) riders.add(o.lane);
    else byLane.set(o.lane, o);
  }
  const sorted = [...byLane.values()].sort((x, y) => x.lane - y.lane);
  const reach = reachOf('titan');
  for (const m of sorted) {
    if (m.kind !== 'titan' || m.trio) continue;
    const L = m.lane - 1;
    const R = m.lane + 1;
    const road = branches.find((r) => L >= r.left && R <= r.right);
    if (!road || road.right - road.left + 1 < t.threeLaneMinRoad) continue;
    if (riders.has(L) || riders.has(R)) continue;
    const a0 = byLane.get(L);
    const b0 = byLane.get(R);
    if (a0?.trio || b0?.trio) continue;
    // An open neighbour lane is taken too only with threeLaneOpen, and only if the row still leaves that many
    // lanes open on this road (counting its enemy riders as blocking).
    const taking = (a0 ? 0 : 1) + (b0 ? 0 : 1);
    if (taking) {
      if (!(t.threeLaneOpen > 0)) continue;
      let blocked = 0;
      for (let l = road.left; l <= road.right; l++) if (byLane.has(l) || riders.has(l)) blocked++;
      if (road.right - road.left + 1 - blocked - taking < t.threeLaneOpen) continue;
    }
    if (s.fork && m.d >= s.fork.d - 60 && L <= s.fork.boundary && R > s.fork.boundary) continue;
    let steady = true;
    for (const dd of [-reach - 3, 0, reach + 3]) {
      const r = s.fork && m.d + dd >= s.fork.d ? null : roadAt(s, m.d + dd);
      if (r && (L < r.left || R > r.right || r.right - r.left + 1 < t.threeLaneMinRoad)) steady = false;
    }
    if (!steady) continue;
    if ([L, m.lane, R].some((lane) => nearRamp(s, t, lane, m.d, reach)) || m.d - reach <= s.clearRoadTo || onDrawbridge(s, t, m.d, reach)) continue;
    if (hash3(s.seed, m.row, m.lane ^ 0x3a7) % 1000 >= t.threeLaneChance * 1000) continue;
    const lanesBefore = new Map(byLane);
    keepIfPasses(s, t, row, () => {
      const column = (lane: number): Obstacle => {
        const o: Obstacle = { ...m, id: s.nextId++, lane, targetLane: lane };
        row.push(o);
        byLane.set(lane, o);
        return o;
      };
      const a = a0 ?? column(L);
      const b = b0 ?? column(R);
      // (a staged titan's flanks: the nearest primes either side of its own; tuning.stages)
      const [lo, , hi] = m.cls ? nearPrimes(m.level, 3, 1, prevPrime, nextPrimeAfter) : [...titanFlanks(m.level).slice(0, 1), 0, titanFlanks(m.level)[1]];
      a.level = lo;
      b.level = hi;
      const ids: [number, number, number] = [a.id, m.id, b.id];
      const lanes: [number, number, number] = [L, m.lane, R];
      for (const o of [a, m, b]) {
        o.kind = 'titan';
        if (m.cls) {
          o.cls = 'titan';
          o.stage = m.stage;
        } else {
          delete o.cls;
          delete o.stage;
        }
        o.size = sizeForLevel(o.level);
        o.d = m.d;
        o.trio = ids;
        o.trioLanes = lanes;
      }
      // A titan arch (tuning.titanArches): its middle lane is the passage, so the middle is no obstacle at all.
      // A three-lane mech (tuning.mechLanes, mechArches; Ed, 2026-12-12, question 608): an arch too, a foot in each
      // outer lane, drawn as a mech.
      const arch = t.titanArches > 0 && hash3(s.seed, m.row, m.lane ^ 0x5a1c) % 1000 < t.titanArches * 1000;
      const mech = !arch && t.mechLanes && t.mechArches > 0 && hash3(s.seed, m.row, m.lane ^ 0x3e9b) % 1000 < t.mechArches * 1000;
      if (arch || mech) {
        row.splice(row.indexOf(m), 1);
        byLane.delete(m.lane);
        a.arch = b.arch = true;
        if (mech) a.mech = b.mech = true;
      }
    }, () => {
      byLane.clear();
      for (const [k, v] of lanesBefore) byLane.set(k, v);
    });
  }
}

/**
 * Mechs whose feet move as the bikes come (Ed, 2026-12-10, question 564 and after; tuning.mechStomp, mechLift): heavy
 * industry and titans only, after the pairs are made, decided by hash (no random number drawn).
 * - Stomp: a one-lane mech (not part of a pair or a three-lane titan) with an open lane beside it on the same road
 *   holds a foot over that lane: a second column is added there, its own prime of the class (the next one up, or
 *   down at the top of the class), open until the foot comes down. Only if that road still leaves a lane open with
 *   the foot down (counting enemy riders), and an open run as wide as the formation where it had one (as big variety); never across a fork's split or within 60 m before one, where the lanes
 *   change within its reach, near hyperspace, on a drawbridge, nor any of it in a jump ramp's clear stretch or the
 *   clear road after a respawn.
 * - Lift: a two-lane mech piece lifts one foot (which, by hash): that lane opens when it moves. It only ever opens a
 *   lane, so the row stays fair.
 */
function footUp(s: SimState, t: Tuning, row: Obstacle[], branches: RoadSegment[]): void {
  const taken = new Set(row.map((o) => o.lane));
  const mech = (o: Obstacle): boolean => (o.kind === 'industry' || o.kind === 'titan') && !o.trio && o.wall === undefined && !o.foot;
  // Lifts: two-lane mech pieces.
  if (t.mechLift > 0) {
    for (const a of row) {
      if (!mech(a) || a.pair === undefined || a.pairLane === undefined || a.pairLane < a.lane) continue;
      const b = row.find((o) => o.id === a.pair);
      if (!b || b.foot) continue;
      const h = hash3(s.seed, a.row, a.lane ^ 0x1f7e);
      if (h % 1000 >= t.mechLift * 1000) continue;
      if (!footMayMove(s, t, a.row, a.d, a.kind, a.lane, b.lane)) continue;
      a.foot = b.foot = { kind: 'lift', lane: (h >> 10) % 2 ? b.lane : a.lane, done: false };
    }
  }
  if (!(t.mechStomp > 0)) return;
  for (const a of [...row]) {
    if (!mech(a) || a.pair !== undefined) continue;
    const h = hash3(s.seed, a.row, a.lane ^ 0x570d);
    if (h % 1000 >= t.mechStomp * 1000) continue;
    const cls = a.cls ?? classForLevel(a.level, true);
    if (cls !== 'industry' && cls !== 'titan') continue;
    const reach = reachOf(a.kind);
    const sides = (h >> 10) % 2 ? [1, -1] : [-1, 1];
    for (const side of sides) {
      const lane = a.lane + side;
      if (taken.has(lane)) continue;
      // (with tuning.mechLanes, never in an arch's or a giant's open middle: rules 22)
      if (t.mechLanes && row.some((o) => passageOf(o) === lane)) continue;
      const road = branches.find((r) => Math.min(a.lane, lane) >= r.left && Math.max(a.lane, lane) <= r.right);
      if (!road) continue;
      // The road keeps an open lane with the foot down, and an open run as wide as the formation where it had one.
      const width = Math.max(1, Math.min(road.right - road.left, s.alive ? s.factors.length : 1));
      const run = longestOpenRun(road, row, [lane]);
      // Where the stomp would leave the road shut (or too narrow for the formation), a lift counts as an open lane
      // (tuning.liftOpens; Ed, 2026-12-10): the mech takes the lane all the same, its foot planted there, lifting.
      const narrow = run < Math.min(width, longestOpenRun(road, row, []));
      const lifts = run < 1 || narrow;
      const canLift = t.liftOpens && t.mechLift > 0;
      // (with tuning.passable, whether the road can be got through is passable's to say, below: liftFair stands aside)
      if (!t.passable && lifts && !(canLift && liftFair(road, row, [], [lane]))) continue;
      if (t.passable && narrow && !canLift) continue;
      const lo = Math.min(a.lane, lane);
      if (s.fork && a.d >= s.fork.d - 60 && lo <= s.fork.boundary && lo + 1 > s.fork.boundary) continue;
      let steady = true;
      for (const dd of [-reach - 3, 0, reach + 3]) {
        const r = s.fork && a.d + dd >= s.fork.d ? null : roadAt(s, a.d + dd);
        if (r && (lo < r.left || lo + 1 > r.right)) steady = false;
      }
      if (!steady) continue;
      if (nearRamp(s, t, lane, a.d, reach) || nearRamp(s, t, a.lane, a.d, reach) || a.d - reach <= s.clearRoadTo || onDrawbridge(s, t, a.d, reach)) continue;
      if (t.hyperspace && nearHyperspace(s, a.d - reach - 50, a.d + reach + 50)) continue;
      if (!footMayMove(s, t, a.row, a.d, cls, lo, lo + 1)) continue;
      const up = primeAbove(a.level, 0);
      // (its foot lane the next prime of its class; a staged mech's, simply the next prime)
      const level = a.cls || classForLevel(up, true) === cls ? up : prevPrime(a.level - 1);
      const make = (kind: Foot['kind']) => () => {
        const b: Obstacle = { ...a, id: s.nextId++, lane, targetLane: lane, level, size: sizeForLevel(level) };
        a.kind = b.kind = cls;
        a.pair = b.id;
        a.pairLane = lane;
        b.pair = a.id;
        b.pairLane = a.lane;
        a.foot = b.foot = { kind, lane, done: false };
        row.push(b);
      };
      // (from rules 24, tuning.mechLiftShare of them, by hash, a lift first where it can be: Ed, 2026-12-13, question 629)
      const liftFirst = canLift && t.mechLiftShare > 0 && hash3(s.seed, a.row, a.lane ^ 0x41f7) % 1000 < t.mechLiftShare * 1000;
      if (!t.passable) make(lifts || (liftFirst && liftFair(road, row, [], [lane])) ? 'lift' : 'stomp')();
      // (tuning.passable: a stomp where it keeps the formation's run and the road can be got through, else a lift where
      // that can be; else none)
      else if (liftFirst) {
        if (!keepIfPasses(s, t, row, make('lift')) && !(!narrow && keepIfPasses(s, t, row, make('stomp')))) continue;
      } else if (!(!narrow && keepIfPasses(s, t, row, make('stomp'))) && !(canLift && keepIfPasses(s, t, row, make('lift')))) continue;
      taken.add(lane);
      break;
    }
  }
}

/**
 * Standing two-lane mechs (tuning.mechPairs; Ed, 2026-12-10, question 595, after the two- and three-lane mechs went on
 * tracks and almost none stood: "a share of the natural one-lane titans and industry become two-lane pieces"): a lone
 * one-lane heavy-industry machine or titan (no pair, foot, walk, duel, trio or wall), by hash (no random number drawn),
 * takes the lane beside it too: a second column there, its own prime of the class, as a stomping mech's foot lane is
 * made, but standing for good (`stands`: it never walks, nothing of it moves). Only where the stomps' rules hold: the
 * lane is free in the row, the road keeps an open lane and an open run as wide as the formation where it had one
 * (counting enemy riders and running cars), the road is steady along it and the piece is clear of a fork's divide, a
 * jump ramp's clear stretch, the clear road after a respawn, an open drawbridge and hyperspace.
 */
function mechPairUp(s: SimState, t: Tuning, row: Obstacle[], branches: RoadSegment[]): void {
  const taken = new Set(row.map((o) => Math.round(o.lane)));
  const kinds: ObstacleKind[] = t.mechLanes ? ['industry', 'titan', 'war', 'colossus'] : ['industry', 'titan'];
  const lone = (o: Obstacle): boolean => kinds.includes(o.kind) && !o.trio && o.pair === undefined && o.wall === undefined && !o.foot && !o.walk && o.duel === undefined && !o.variety;
  for (const a of [...row]) {
    if (!lone(a)) continue;
    const h = hash3(s.seed, a.row, a.lane ^ 0x2c6b);
    if (h % 1000 >= t.mechPairs * 1000) continue;
    const cls = a.cls ?? (a.kind === 'colossus' ? 'colossus' : classForLevel(a.level, true));
    // (with tuning.mechLanes the war machines and colossi too: no mech stands in one lane, so these stand over two)
    if (cls !== 'industry' && cls !== 'titan' && !(t.mechLanes && (cls === 'war' || cls === 'colossus'))) continue;
    const reach = reachOf(a.kind);
    const sides = (h >> 10) % 2 ? [1, -1] : [-1, 1];
    for (const side of sides) {
      const lane = a.lane + side;
      if (taken.has(lane)) continue;
      // (with tuning.mechLanes, never in an arch's or a giant's open middle: rules 22)
      if (t.mechLanes && row.some((o) => passageOf(o) === lane)) continue;
      const road = branches.find((r) => Math.min(a.lane, lane) >= r.left && Math.max(a.lane, lane) <= r.right);
      if (!road) continue;
      const width = Math.max(1, Math.min(road.right - road.left, s.alive ? s.factors.length : 1));
      const run = longestOpenRun(road, row, [lane]);
      if (run < 1 || run < Math.min(width, longestOpenRun(road, row, []))) continue;
      if (!wideRoomKept(t, road, row, [lane])) continue;
      const lo = Math.min(a.lane, lane);
      if (s.fork && a.d >= s.fork.d - 60 && lo <= s.fork.boundary && lo + 1 > s.fork.boundary) continue;
      let steady = true;
      for (const dd of [-reach - 3, 0, reach + 3]) {
        const r = s.fork && a.d + dd >= s.fork.d ? null : roadAt(s, a.d + dd);
        if (r && (lo < r.left || lo + 1 > r.right)) steady = false;
      }
      if (!steady) continue;
      if (nearRamp(s, t, lane, a.d, reach) || nearRamp(s, t, a.lane, a.d, reach) || a.d - reach <= s.clearRoadTo || onDrawbridge(s, t, a.d, reach)) continue;
      if (t.hyperspace && nearHyperspace(s, a.d - reach - 50, a.d + reach + 50)) continue;
      const up = primeAbove(a.level, 0);
      const level = a.cls || cls === 'colossus' || classForLevel(up, true) === cls ? up : prevPrime(a.level - 1);
      const kept = keepIfPasses(s, t, row, () => {
        const b: Obstacle = { ...a, id: s.nextId++, lane, targetLane: lane, level, size: sizeForLevel(level), stands: true };
        a.kind = b.kind = cls;
        a.stands = true;
        a.pair = b.id;
        a.pairLane = lane;
        b.pair = a.id;
        b.pairLane = a.lane;
        row.push(b);
      });
      if (!kept) continue;
      taken.add(lane);
      break;
    }
  }
}

/**
 * Fighting pairs placed on purpose (tuning.duelPairs; Ed, 2026-12-10): a lone one-lane big machine (heavy industry,
 * war machine, titan or colossus), by hash, is given an
 * opponent of its own class two lanes away in its row (and now and then, duelThree, a second on its other side), where
 * the row keeps its open run, the road is steady, and nothing is near a ramp, a respawn's clear road, an open drawbridge,
 * a fork's divide or hyperspace. The lane between is left as it was. Each knows the other (`duel`); the drawing makes
 * them live mechs or tanks fighting.
 */
function duelUp(s: SimState, t: Tuning, row: Obstacle[], branches: RoadSegment[]): void {
  const taken = new Set(row.map((o) => o.lane));
  const lone = (o: Obstacle): boolean => (o.kind === 'industry' || o.kind === 'war' || o.kind === 'titan' || o.kind === 'colossus') && !o.trio && o.pair === undefined && o.wall === undefined && !o.foot && o.duel === undefined && !o.variety;
  for (const a of [...row]) {
    if (!lone(a)) continue;
    const h = hash3(s.seed, a.row, a.lane ^ 0xd0e1);
    if (h % 1000 >= t.duelPairs * 1000) continue;
    const cls = a.cls ?? classForLevel(a.level, true);
    if (cls !== 'industry' && cls !== 'war' && cls !== 'titan' && cls !== 'colossus') continue;
    const reach = reachOf(a.kind);
    // Where the pair stands (tuning.duelDown, duelBeside; rules 28): down the road, one at the roadside, or side by side.
    const where = hash3(s.seed, a.row, a.lane ^ 0x2e57) % 1000;
    if (where < t.duelBeside * 1000) {
      // (the opponent at the roadside nearer it: nothing more on the road)
      const road = branches.find((r) => a.lane >= r.left && a.lane <= r.right);
      if (road) a.duelBeside = a.lane - road.left <= road.right - a.lane ? -1 : 1;
      continue;
    }
    if (where < (t.duelBeside + t.duelDown) * 1000) {
      duelDown(s, t, row, a, h, cls);
      continue;
    }
    const sides = (h >> 10) % 2 ? [2, -2] : [-2, 2];
    const want = (h >> 11) % 1000 < t.duelThree * 1000 ? 2 : 1;
    let placed = 0;
    for (const side of sides) {
      if (placed >= want) break;
      const lane = a.lane + side;
      if (taken.has(lane)) continue;
      // (never in a giant mech's open middle: tuning.mechGiants; with tuning.mechLanes, nor an arch's: rules 22)
      if (row.some((o) => (o.giant || (t.mechLanes && o.arch)) && passageOf(o) === lane)) continue;
      const road = branches.find((r) => Math.min(a.lane, lane) >= r.left && Math.max(a.lane, lane) <= r.right);
      if (!road) continue;
      // The road keeps an open run as wide as the formation where it had one (and at least one open lane).
      const width = Math.max(1, Math.min(road.right - road.left, s.alive ? s.factors.length : 1));
      const run = longestOpenRun(road, row, [lane]);
      if (run < 1 || run < Math.min(width, longestOpenRun(road, row, []))) continue;
      // (And the same with the enemy riders' lanes counted open, as they ride out of them: the stricter of the two.)
      const still = row.filter((o) => o.kind !== 'rider');
      if (longestOpenRun(road, still, [lane]) < Math.min(width, longestOpenRun(road, still, []))) continue;
      if (!wideRoomKept(t, road, row, [lane])) continue;
      if (s.fork && a.d >= s.fork.d - 60 && Math.min(a.lane, lane) <= s.fork.boundary && Math.max(a.lane, lane) > s.fork.boundary) continue;
      let steady = true;
      for (const dd of [-reach - 3, 0, reach + 3]) {
        const r = s.fork && a.d + dd >= s.fork.d ? null : roadAt(s, a.d + dd);
        if (r && (lane < r.left || lane > r.right)) steady = false;
      }
      if (!steady) continue;
      if (nearRamp(s, t, lane, a.d, reach) || a.d - reach <= s.clearRoadTo || onDrawbridge(s, t, a.d, reach)) continue;
      if (t.hyperspace && nearHyperspace(s, a.d - reach - 50, a.d + reach + 50)) continue;
      // Its own prime of the class: the next above (or below, at the class's top).
      const up = primeAbove(a.level, placed);
      const level = a.cls || classForLevel(up, true) === cls ? up : prevPrime(a.level - 1 - placed);
      const kept = keepIfPasses(s, t, row, () => {
        const b: Obstacle = { ...a, id: s.nextId++, lane, targetLane: lane, level, size: sizeForLevel(level), duel: a.id };
        if (a.duel === undefined) a.duel = b.id;
        row.push(b);
      });
      if (!kept) continue;
      taken.add(lane);
      placed++;
    }
  }
}

/**
 * A fighting pair down the road from each other (tuning.duelDown; Ed, 2026-12-13; rules 28): the opponent one to three
 * lanes across from `a` (either way, by hash) and 30 to 70 m nearer the riders, between the rows, where nothing stands
 * within reach of it in that lane, the road there is steady and has the lane, it is clear of a fork's divide, a jump
 * ramp's clear stretch, the clear road after a respawn, an open drawbridge, a market, a smash wall and hyperspace; kept
 * only if the road can still be got through (keepIfPasses). Tries the lanes in turn, and places none if none fits.
 */
function duelDown(s: SimState, t: Tuning, row: Obstacle[], a: Obstacle, h: number, cls: SizeClass): void {
  const reach = reachOf(a.kind);
  const back = 30 + ((h >>> 14) % 41);
  const bd = a.d - back;
  if (bd - reach <= s.clearRoadTo || onDrawbridge(s, t, bd, reach)) return;
  if (t.hyperspace && nearHyperspace(s, bd - reach - 50, bd + reach + 50)) return;
  if (s.market && bd + reach > s.market.from - 20 && bd - reach < s.market.clearTo) return;
  if (s.walls.some((w) => Math.abs(w.d - bd) < reach + 20)) return;
  const across = 1 + ((h >>> 18) % 3);
  const dir = (h >>> 20) % 2 ? 1 : -1;
  for (const side of [dir * across, -dir * across, dir * (across === 1 ? 2 : 1), -dir * (across === 1 ? 2 : 1)]) {
    const lane = a.lane + side;
    let steady = true;
    for (const dd of [-reach - 3, 0, reach + 3]) {
      const r = s.fork && bd + dd >= s.fork.d ? null : roadAt(s, bd + dd);
      if (!r || lane < r.left || lane > r.right) steady = false;
    }
    if (!steady) continue;
    if (s.fork && bd >= s.fork.d - 60 && Math.min(a.lane, lane) <= s.fork.boundary && Math.max(a.lane, lane) > s.fork.boundary) continue;
    if (nearRamp(s, t, lane, bd, reach)) continue;
    // (nothing in that lane within reach of it, on the road or in the row)
    if ([...s.obstacles, ...row].some((o) => Math.abs(o.lane - lane) < 0.6 && Math.abs(o.d - bd) < reach + reachOf(o.kind) + 4)) continue;
    const up = primeAbove(a.level, 0);
    const level = a.cls || classForLevel(up, true) === cls ? up : prevPrime(a.level - 1);
    const kept = keepIfPasses(s, t, row, () => {
      const b: Obstacle = { ...a, id: s.nextId++, lane, targetLane: lane, d: bd, level, size: sizeForLevel(level), duel: a.id };
      a.duel = b.id;
      row.push(b);
    });
    if (kept) return;
  }
}

/**
 * Giant mechs, the fortress class (tuning.mechGiants; Ed, 2026-12-10, question 567 and his mech rulings): a colossus in
 * a row becomes a walking platform across three, four or five lanes, decided by hash (no random number drawn), after the
 * three-lane titans and long vehicles and before the pairs. Which shapes fit, and where it stands, also by hash: three
 * lanes (a foot either side, the middle open), four (two two-lane feet) or five (two two-lane feet, the middle open),
 * every lane it spans on one road, and its own lane under a foot. Each foot stays, stomps down or lifts (a third each, by
 * hash), as a two-lane mech's foot does (moveFeet). A lane under a foot that the row had blocked joins it (not an enemy
 * rider, nor a lane of another piece); an open one is taken with a prime of its own; an obstacle in the open middle goes.
 * Fair: at the moment the bikes meet it (stomped feet down, lifted ones up: `liftOpens`; without it a lifted foot counts
 * as solid) the road keeps a lane open, and an open run as wide as the formation where it had one. A lifted foot opens
 * `footLead` seconds ahead (1.1 s at the cap), and on a road of five lanes or fewer every lane is within two of an open
 * one, so it can be reached in time (a reaction and two lane changes, under a second). Not across a fork's split or within
 * 60 m before one, nor where the lanes change within its reach, near hyperspace, on a drawbridge, nor any of it in a jump
 * ramp's clear stretch or the clear road after a respawn.
 */
function giantUp(s: SimState, t: Tuning, row: Obstacle[], branches: RoadSegment[]): void {
  const byLane = new Map<number, Obstacle>();
  const riders = new Set<number>();
  for (const o of row) {
    if (moves(o)) riders.add(o.lane);
    else byLane.set(o.lane, o);
  }
  const sorted = [...byLane.values()].sort((x, y) => x.lane - y.lane);
  for (const m of sorted) {
    // (from rules 24, tuning.mechGiantsLow, the lone titans and war machines too, across four or three lanes)
    const low = m.kind === 'titan' || m.kind === 'war';
    if ((m.kind !== 'colossus' && !(low && t.mechGiantsLow > 0)) || m.trio || m.pair !== undefined || m.foot || m.wall !== undefined || m.variety || !row.includes(m)) continue;
    const h = hash3(s.seed, m.row, m.lane ^ 0x6a17);
    if (h % 1000 >= (low ? t.mechGiantsLow : t.mechGiants) * 1000) continue;
    // (a titan's lanes titans, a war machine's war machines: each hit-box its class's)
    const kind: ObstacleKind = low ? m.kind : 'colossus';
    const reach = reachOf(kind);
    const road = branches.find((r) => m.lane >= r.left && m.lane <= r.right);
    if (!road) continue;
    if (m.d - reach <= s.clearRoadTo || onDrawbridge(s, t, m.d, reach)) continue;
    if (t.hyperspace && nearHyperspace(s, m.d - reach - 50, m.d + reach + 50)) continue;
    const width = Math.max(1, Math.min(road.right - road.left, s.alive ? s.factors.length : 1));
    const before = longestOpenRun(road, row, []);
    // Each foot: 0 stays, 1 stomps, 2 lifts.
    const dice = [(h >> 10) % 3, (h >> 12) % 3];
    // A giant always keeps one foot down (tuning.giantOneFootDown; Ed, 2026-12-14, question 642): where its dice give both
    // feet lifting, one stands, the one its dice say first (no random number drawn), the other if that leaves a lane out of
    // reach of the opening (below).
    const bothLift = t.giantOneFootDown && dice[0] === 2 && dice[1] === 2;
    let does = dice;
    if (!t.liftOpens && does.includes(2) && t.mechLift <= 0) continue;
    // The shape: five, four or three lanes a third of the time each (Ed, 2026-12-10: "three lane ones are fine, I just
    // want a variety between the different kinds"), narrower where the wanted one does not fit.
    // (below 211, four or three lanes, half each wanted: Ed, 2026-12-13, question 628)
    const want = low ? [4, 3][(h >> 14) % 2] : [5, 4, 3][(h >> 14) % 3];
    const shapes = ([5, 4, 3] as const).filter((n) => n <= want && n <= road.right - road.left + 1);
    let made = false;
    for (let k = 0; k < shapes.length && !made; k++) {
      const n = shapes[k];
      const shift0 = (h >> 16) % n;
      for (let j = 0; j < n && !made; j++) {
        const L = m.lane - ((shift0 + j) % n);
        const lanes = Array.from({ length: n }, (_, i) => L + i);
        if (lanes[0] < road.left || lanes[n - 1] > road.right) continue;
        const feet = giantFeet(n, lanes);
        const footLanes = feet.flat();
        if (!footLanes.includes(m.lane)) continue;
        const middle = n === 4 ? undefined : lanes[n === 3 ? 1 : 2];
        if (lanes.some((l) => riders.has(l))) continue;
        if (lanes.some((l) => { const o = byLane.get(l); return !!o && o !== m && (!!o.trio || o.pair !== undefined || !!o.foot || o.wall !== undefined); })) continue;
        if (s.fork && m.d >= s.fork.d - 60 && lanes[0] <= s.fork.boundary && lanes[n - 1] > s.fork.boundary) continue;
        let steady = true;
        for (const dd of [-reach - 3, 0, reach + 3]) {
          const r = s.fork && m.d + dd >= s.fork.d ? null : roadAt(s, m.d + dd);
          if (r && (lanes[0] < r.left || lanes[n - 1] > r.right)) steady = false;
        }
        if (!steady) continue;
        if (lanes.some((lane) => nearRamp(s, t, lane, m.d, reach))) continue;
        // The road when the bikes meet it: every foot lane shut but a lifted one's (when lifts count open), the middle
        // open, the rest of the row as it is.
        const others = row.filter((o) => !lanes.includes(o.lane));
        if (bothLift) {
          // (the foot left lifting is the only way through its side: every lane within reach of an opening, as liftFair)
          const first = (h >> 20) & 1;
          const fits = [first, 1 - first].map((stand) => dice.map((d, i) => (i === stand ? 0 : d))).find((g) => liftFair(road, others, feet.flatMap((f, i) => (g[i] === 2 && t.liftOpens ? [] : f)), footLanes));
          if (!fits) continue;
          does = fits;
        }
        const shut = feet.flatMap((f, i) => (does[i] === 2 && t.liftOpens ? [] : f));
        const run = longestOpenRun(road, others, shut);
        if (run < 1 || run < Math.min(width, before)) continue;
        if (!wideRoomKept(t, road, others, footLanes)) continue;
        // Without liftOpens a lifted foot is never relied on: the road is fair with it down too (as it is planted). With
        // it, a lift relied on must be within reach of every lane (liftFair).
        if (!t.liftOpens && longestOpenRun(road, others, footLanes) < 1) continue;
        // (with tuning.passable, whether the road can be got through is passable's to say: liftFair stands aside)
        if (!t.passable && !liftFair(road, others, shut, footLanes)) continue;
        // Its primes: the nearest colossi's either side of its own, each lane its own.
        // (a titan's or war machine's: the nearest primes of its own class, 101 to 199)
        const levels = low ? giantPrimes(m.level, footLanes.length, footLanes.indexOf(m.lane), 101, 199) : giantPrimes(m.level, footLanes.length, footLanes.indexOf(m.lane));
        const lanesBefore = new Map(byLane);
        const kept = keepIfPasses(s, t, row, () => {
          const ids: number[] = [];
          for (const lane of lanes) {
            if (lane === middle) {
              const o = byLane.get(lane);
              if (o) {
                row.splice(row.indexOf(o), 1);
                byLane.delete(lane);
              }
              ids.push(s.nextId++);
              continue;
            }
            let o = byLane.get(lane);
            if (!o) {
              o = { ...m, id: s.nextId++, lane, targetLane: lane };
              row.push(o);
              byLane.set(lane, o);
            }
            ids.push(o.id);
          }
          feet.forEach((f, i) => {
            for (const lane of f) {
              const o = byLane.get(lane)!;
              o.level = levels[footLanes.indexOf(lane)];
              o.size = sizeForLevel(o.level);
              o.kind = kind;
              if (m.cls) {
                o.cls = m.cls;
                o.stage = m.stage;
              } else {
                delete o.cls;
                delete o.stage;
              }
              o.d = m.d;
              o.trio = ids;
              o.trioLanes = lanes;
              o.giant = n;
              o.gait = does[0] * 3 + does[1];
              if (does[i] === 1) o.foot = { kind: 'stomp', lane, done: false };
              else if (does[i] === 2) o.foot = { kind: 'lift', lane, done: false };
              else delete o.foot;
            }
        });
        }, () => {
          byLane.clear();
          for (const [k, v] of lanesBefore) byLane.set(k, v);
        });
        if (!kept) continue;
        made = true;
      }
    }
  }
}

/**
 * The primes of a giant mech's foot lanes: its own at `at`, the rest the nearest primes to it from `floor` (the colossi's
 * 211 up) to `cap` (a titan's or war machine's: 101 to 199).
 */
function giantPrimes(level: number, n: number, at: number, floor = 211, cap = Infinity): number[] {
  const others: number[] = [];
  let lo = level;
  let hi = level;
  for (let guard = 0; others.length < n - 1 && guard < 16; guard++) {
    const down = lo > floor ? prevPrime(lo - 1) : 0;
    if (down >= floor && down < lo) {
      others.push(down);
      lo = down;
    }
    // (at the ceiling there is no prime above: the rest go below)
    const up = nextPrimeAfter(hi);
    if (others.length < n - 1 && up > hi && up <= cap) {
      others.push(up);
      hi = up;
    }
  }
  while (others.length < n - 1) others.push(level);
  others.sort((a, b) => a - b);
  const out = [...others];
  out.splice(at, 0, level);
  return out;
}

/**
 * For review (`?stomp=near`, `?lift=near`): a two-lane mech of `level` (and the next prime of its class) across `lane`
 * and the lane beside it toward `footLane`, `d` along, its foot in `footLane` stomping down or lifting as the bikes come.
 */
export function placeFootMech(s: SimState, lane: number, footLane: number, d: number, kind: Foot['kind'], level = 151, walk?: 1 | -1): void {
  const cls: ObstacleKind = classForLevel(level, true) === 'titan' ? 'titan' : 'industry';
  const up = primeAbove(level, 0);
  const foot: Foot = { kind, lane: footLane, done: false };
  const base = { kind: cls, row: s.rows, d, passed: false, v: 0, targetV: 0, signal: 0, think: 0, foot, ...(walk ? { walk: { dir: walk, from: d } } : {}) };
  const a: Obstacle = { ...base, id: s.nextId++, lane, targetLane: lane, level, size: sizeForLevel(level) };
  const b: Obstacle = { ...base, id: s.nextId++, lane: footLane, targetLane: footLane, level: up, size: sizeForLevel(up) };
  a.pair = b.id;
  a.pairLane = footLane;
  b.pair = a.id;
  b.pairLane = lane;
  s.obstacles.push(a, b);
}

/**
 * For review (`?giant=near`): a giant mech of `n` lanes from `left`, `d` along, its feet doing `gait` (3 × the left
 * foot's + the right's: 0 stays, 1 stomps, 2 lifts), its lanes primes of the colossi from `level`.
 */
export function placeGiant(s: SimState, n: 3 | 4 | 5, left: number, d: number, gait: number, level = 1000003): void {
  const lanes = Array.from({ length: n }, (_, i) => left + i);
  const feet = giantFeet(n, lanes);
  const footLanes = feet.flat();
  // (below 211, from rules 24, a titan's or war machine's: tuning.mechGiantsLow)
  const kind: ObstacleKind = level >= 211 ? 'colossus' : level >= 149 ? 'titan' : 'war';
  const levels = level >= 211 ? giantPrimes(level, footLanes.length, 0) : giantPrimes(level, footLanes.length, 0, 101, 199);
  const ids = lanes.map(() => s.nextId++);
  const does = [Math.floor(gait / 3) % 3, gait % 3];
  feet.forEach((foot, i) => {
    for (const lane of foot) {
      const lv = levels[footLanes.indexOf(lane)];
      const o: Obstacle = {
        id: ids[lanes.indexOf(lane)], kind, row: s.rows, lane, d, level: lv, size: sizeForLevel(lv), passed: false, v: 0, targetV: 0, targetLane: lane,
        signal: 0, think: 0, trio: ids, trioLanes: lanes, giant: n, gait,
      };
      if (does[i]) o.foot = { kind: does[i] === 1 ? 'stomp' : 'lift', lane, done: false };
      s.obstacles.push(o);
    }
  });
}

/** A three-lane mech (tuning.mechArches), for review (?mecharch=near): its feet in lanes `left` and `left + 2`, the middle open, at `d`. */
export function placeMechArch(s: SimState, left: number, d: number, level = 167): void {
  const [lo, hi] = titanFlanks(level);
  const ids = [s.nextId++, s.nextId++, s.nextId++];
  const lanes = [left, left + 1, left + 2];
  for (const [i, lv] of [[0, lo], [2, hi]] as const) {
    s.obstacles.push({
      id: ids[i], kind: 'titan', row: s.rows, lane: lanes[i], d, level: lv, size: sizeForLevel(lv), passed: false, v: 0, targetV: 0, targetLane: lanes[i],
      signal: 0, think: 0, trio: ids, trioLanes: lanes, arch: true, mech: true,
    });
  }
}

/**
 * Walking mechs (tuning.mechWalk; Ed, 2026-12-10): a two-lane mech piece of heavy industry or the titans (a foot moving
 * or not), by hash, walks toward the bikes or away from them. Its lanes and its foot's outcome are as decided; what has
 * to hold over the whole stretch it can walk (mechWalkReach either side of where it stands, the way it walks):
 * - nothing else in the row's way: no other obstacle within its reach of anywhere it can be (the rows either side stay
 *   their gap apart, less the walk; walking away only where the rows are far enough apart that the next one, placed
 *   later, stays clear of it);
 * - its whole length out of a jump ramp's clear stretch and the clear road after a respawn, off an open drawbridge,
 *   clear of hyperspace, and nowhere near a fork's split or where the road's lanes change.
 * The walk itself (moveWalkers) only moves it along its lanes, so every lane decision (a foot's, the fair lift's two lanes)
 * stands; it halts for good at its foot's distance, before anything is met.
 */
function walkUp(s: SimState, t: Tuning, row: Obstacle[], branches: RoadSegment[]): void {
  for (const a of row) {
    if ((a.kind !== 'industry' && a.kind !== 'titan') || a.pair === undefined || a.pairLane === undefined || a.pairLane < a.lane || a.walk || a.trio || a.wall !== undefined || a.stands) continue;
    const b = row.find((o) => o.id === a.pair);
    if (!b || b.walk) continue;
    const dir = walkWay(s, t, a.row, a.d, a.kind, a.lane, b.lane, t.mechWalk);
    if (dir === null) continue;
    void branches;
    keepIfPasses(s, t, row, () => {
      a.walk = { dir, from: a.d };
      b.walk = { dir, from: b.d };
    });
  }
}

/**
 * Which way a two-lane mech piece of row `rowIdx` at `d`, over lanes `lo` and `hi`, walks (walkUp), or null where it
 * stands: by hash, `share` of them, and only where every rule holds over the whole stretch it can walk.
 */
function walkWay(s: SimState, t: Tuning, rowIdx: number, d: number, kind: ObstacleKind, lo: number, hi: number, share: number): 1 | -1 | null {
  const W = t.mechWalkReach;
  const h = hash3(s.seed, rowIdx, lo ^ 0x3a1c);
  if (h % 1000 >= share * 1000) return null;
  const dir: 1 | -1 = (h >> 10) % 2 ? 1 : -1;
  const reach = reachOf(kind);
  const from = Math.min(d, d + dir * W);
  const to = Math.max(d, d + dir * W);
  // (away, only where the next row, placed a row's gap on, stays clear of it at its furthest)
  if (dir > 0 && rowGapNow(s, t) < W + 2 * reach + 10) return null;
  if (s.obstacles.some((o) => o.row !== rowIdx && o.d + reachOf(o.kind) + reach + 5 > from && o.d - reachOf(o.kind) - reach - 5 < to)) return null;
  if (from - reach - 3 <= s.clearRoadTo) return null;
  if ([lo, hi].some((lane) => nearRamp(s, t, lane, (from + to) / 2, reach + W / 2 + 3))) return null;
  if (onDrawbridge(s, t, (from + to) / 2, reach + W / 2 + 3)) return null;
  if (t.hyperspace && nearHyperspace(s, from - reach - 50, to + reach + 50)) return null;
  if (s.fork && to + reach + 3 >= s.fork.d - 60) return null;
  for (const dd of [from - reach - 3, (from + to) / 2, to + reach + 3]) {
    const r = roadAt(s, dd);
    if (lo < r.left || hi > r.right) return null;
  }
  return dir;
}

/**
 * Whether a two-lane mech piece of row `rowIdx` over lanes `lo` and `hi` may have a moving foot (footUp; Ed,
 * 2026-12-10: "Make the previous stomping and lifting machines much less common", "No, I mean just the previous machine
 * with the spinning light on it"): where it will walk (walkUp's own decision, by `mechWalk`), always; standing, only
 * `mechStandFoot` of them, by hash (otherwise it is a plain mech: no moving foot, no beacons). 1: every one, as before
 * rules 13.
 */
function footMayMove(s: SimState, t: Tuning, rowIdx: number, d: number, kind: ObstacleKind, lo: number, hi: number): boolean {
  if (t.mechStandFoot >= 1) return true;
  if (bigMachines(t) && t.mechWalk > 0 && walkWay(s, t, rowIdx, d, kind, lo, hi, t.mechWalk) !== null) return true;
  return hash3(s.seed, rowIdx, lo ^ 0x5fa7) % 1000 < t.mechStandFoot * 1000;
}

/**
 * The walking mechs walk (tuning.mechWalk): `mechWalkSpeed` along the road their way while the bikes are further than
 * their foot's distance, and no further than `mechWalkReach` from where they stood; then they stand for good. Every
 * lane of a piece walks alike.
 */
function moveWalkers(s: SimState, t: Tuning): void {
  if (!(t.mechWalk > 0)) return;
  const fd = footDistance(s.speed, t);
  for (const o of s.obstacles) {
    const w = o.walk;
    if (!w || o.d - s.dist <= fd) continue;
    const next = o.d + w.dir * t.mechWalkSpeed * STEP;
    o.d = w.dir > 0 ? Math.min(next, w.from + t.mechWalkReach) : Math.max(next, w.from - t.mechWalkReach);
  }
}

/** A foot that has yet to move moves once the bikes are within `footDistance` of it (tuning.mechStomp, mechLift). */
function moveFeet(s: SimState, t: Tuning, events: SimEvent[]): void {
  const reach = footDistance(s.speed, t);
  for (const o of s.obstacles) {
    const f = o.foot;
    if (!f || f.done || f.lane !== o.lane) continue;
    if (o.d - s.dist <= reach) {
      f.done = true;
      events.push({ type: f.kind, obstacle: o });
    }
  }
}

/** The lane width the rules lay a diagonal on (the game's, 3 m since 2026-12-06); the drawing lays it on its own. */
const DIAGONAL_LANE = 3.0;

/**
 * Where each lane of a long vehicle of `level`'s class lying on a diagonal across `lanes` lanes stands along the road
 * (diagonal.ts; Ed, 2026-12-10, question 566: at its full size, never shrunk): metres nearer to the bikes than its
 * farthest lane, left to right, its right end the nearer when `slant` is 1. Null for anything not of the large classes,
 * or a vehicle of its class too short to reach across that many lanes (37 to 43 across four).
 */
export function diagonalStagger(level: number, lanes: number, slant: 1 | -1, t: Tuning, drawn?: SizeClass): number[] | null {
  if (!t.sizeClasses) return null;
  const cls = drawn ?? classForLevel(level, bigMachines(t));
  if (cls !== 'truck' && cls !== 'heavy') return null;
  const box = CLASS_SHAPE[cls];
  // (On the game's lane width whatever the drawing's, so play is the same at any width: test/widerLanes.test.ts.)
  const d = diagonalOf(box.halfLength * 2, box.halfWidth * 2, lanes, DIAGONAL_LANE / OBSTACLE_SCALE, box.halfLength, slant);
  if (!d) return null;
  const far = Math.min(...d.boxes);
  return d.boxes.map((z) => (z - far) * OBSTACLE_SCALE);
}

/**
 * Whether a long vehicle's lanes, each at its own distance `ds[i]` in lane `lanes[i]`, are clear to stand there: none of
 * its lanes' boxes in a jump ramp's clear stretch, on a drawbridge, back in the clear road, near hyperspace, or within
 * reach of anything else already placed in that lane (`others`: the obstacles placed and the row's own, itself aside).
 */
function diagonalClear(s: SimState, t: Tuning, lanes: number[], ds: number[], reach: number, others: Obstacle[], self: Set<number>): boolean {
  for (let i = 0; i < lanes.length; i++) {
    const d = ds[i];
    if (d - reach <= s.clearRoadTo || nearRamp(s, t, lanes[i], d, reach) || onDrawbridge(s, t, d, reach) || nearHyperspace(s, d - reach - 40, d + reach + 40)) return false;
    for (const o of others) {
      if (self.has(o.id) || Math.abs(o.lane - lanes[i]) > 0.6) continue;
      if (Math.abs(o.d - d) < reach + reachOf(o.kind) + 2) return false;
    }
  }
  return true;
}

/**
 * Long vehicles across three or four lanes (Ed, 2026-12-10: "and long vehicles can also be across three or more lanes
 * if they are long / at different angles"): a thing of the large classes (37 to 61) in a row becomes one long vehicle
 * lying across its lane and its neighbours, `wideVehicles` of the time when it can, decided by hash so no random
 * number is drawn; four lanes `wideFour` of those times (the heavy class only: 47 to 61 has four primes, one for each
 * lane), else three. Modelled on the three-lane titans (trioUp): a neighbour lane the row had blocked (not with an enemy
 * rider) joins it; an open one is taken only if the row still leaves `wideOpen` lanes open on that road. Each lane stays
 * its own obstacle with its own hit-box and its own prime of the class (spanPrimes), all level with the first. Only
 * on a road of at least its lanes and `wideOpen` more; never within 60 m of a fork ahead nor beyond it (so never across
 * its split); never where the road's lanes change within its reach; none of its length in a jump ramp's clear stretch, on
 * a drawbridge, near hyperspace or back in the clear road after a respawn. Runs after trioUp and before pairUp,
 * which leaves its lanes alone. With wideVehicles 0 nothing changes: a seeded run is exactly as before.
 */
function wideUp(s: SimState, t: Tuning, row: Obstacle[], branches: RoadSegment[]): void {
  const byLane = new Map<number, Obstacle>();
  const riders = new Set<number>();
  for (const o of row) {
    if (o.kind === 'rider') riders.add(o.lane);
    else byLane.set(o.lane, o);
  }
  const sorted = [...byLane.values()].sort((x, y) => x.lane - y.lane);
  for (const m of sorted) {
    if (m.trio || m.pair !== undefined || m.variety) continue;
    const cls = classOf(m, t);
    if (cls !== 'truck' && cls !== 'heavy') continue;
    if (hash3(s.seed, m.row, m.lane ^ 0x71de) % 1000 >= t.wideVehicles * 1000) continue;
    const n = cls === 'heavy' && hash3(s.seed, m.row, m.lane ^ 0x4f0a) % 1000 < t.wideFour * 1000 ? 4 : 3;
    const reach = reachOf(m.kind);
    if (m.d - reach <= s.clearRoadTo || onDrawbridge(s, t, m.d, reach) || nearHyperspace(s, m.d - reach - 40, m.d + reach + 40)) continue;
    // Nowhere near a fork: not within 60 m before it, nor beyond it while it is still ahead (a branch's lanes are fewer).
    if (s.fork && m.d + reach + 3 >= s.fork.d - 60) continue;
    // Where it lies, from its lane leftward, the first that fits (in an order from the hash).
    const shift0 = hash3(s.seed, m.row, m.lane ^ 0x2b9) % n;
    let lanes: number[] | null = null;
    for (let k = 0; k < n && !lanes; k++) {
      const from = m.lane - ((shift0 + k) % n);
      const span = Array.from({ length: n }, (_, i) => from + i);
      const L = span[0];
      const R = span[n - 1];
      const road = branches.find((r) => L >= r.left && R <= r.right);
      if (!road || road.right - road.left + 1 < n + t.wideOpen) continue;
      if (span.some((l) => riders.has(l) || byLane.get(l)?.trio || byLane.get(l)?.pair !== undefined)) continue;
      // An open lane is taken only if the row still leaves wideOpen lanes open on this road (its riders blocking).
      const taking = span.filter((l) => !byLane.has(l)).length;
      let blocked = 0;
      for (let l = road.left; l <= road.right; l++) if (byLane.has(l) || riders.has(l)) blocked++;
      if (road.right - road.left + 1 - blocked - taking < t.wideOpen) continue;
      let steady = true;
      for (const dd of [-reach - 3, 0, reach + 3]) {
        const r = roadAt(s, m.d + dd);
        if (L < r.left || R > r.right || r.right - r.left + 1 < n + t.wideOpen) steady = false;
      }
      if (!steady) continue;
      if (span.some((lane) => nearRamp(s, t, lane, m.d, reach))) continue;
      lanes = span;
    }
    if (!lanes) continue;
    // On a diagonal across its lanes at its full size (Ed, 2026-12-10, question 566): each lane where the vehicle crosses
    // it (diagonalStagger), the farthest at the row's place; every lane's box clear of anything else in that lane.
    const slant: 1 | -1 = hash3(s.seed, m.row, m.lane ^ 0x19c3) % 2 ? 1 : -1;
    const st = diagonalStagger(m.level, n, slant, t, m.cls);
    if (!st) continue;
    const ds = st.map((x) => m.d - x);
    const span = lanes;
    const near = roadAt(s, Math.min(...ds) - reach - 3);
    if (span[0] < near.left || span[n - 1] > near.right || near.right - near.left + 1 < n + t.wideOpen) continue;
    const self = new Set(span.map((l) => byLane.get(l)?.id).filter((id): id is number => id !== undefined));
    if (!diagonalClear(s, t, span, ds, reach, [...s.obstacles, ...row], self)) continue;
    // (a staged vehicle's other lanes: the nearest primes either side of its own, each its own; tuning.stages)
    const levels = m.cls ? nearPrimes(m.level, n, lanes.indexOf(m.lane), prevPrime, nextPrimeAfter) : spanPrimes(m.level, n, lanes.indexOf(m.lane));
    const lanesBefore = new Map(byLane);
    const span0 = lanes;
    keepIfPasses(s, t, row, () => {
      const lanes = span0;
      const parts = lanes.map((lane, i) => {
        let o = byLane.get(lane);
        if (!o) {
          o = { ...m, id: s.nextId++, lane, targetLane: lane };
          row.push(o);
          byLane.set(lane, o);
        }
        o.level = levels[i];
        o.kind = m.cls ? m.kind : kindForLevel(o.level, t);
        if (m.cls) {
          o.cls = m.cls;
          o.stage = m.stage;
        } else {
          delete o.cls;
          delete o.stage;
        }
        o.size = sizeForLevel(o.level);
        o.slant = slant;
        return o;
    });
    parts.forEach((o, i) => {
      o.d = ds[i];
    });
    const ids = parts.map((o) => o.id);
    for (const o of parts) {
      o.trio = ids;
      o.trioLanes = lanes;
    }
    }, () => {
      byLane.clear();
      for (const [k, v] of lanesBefore) byLane.set(k, v);
    });
  }
}

/** Forget smash walls well behind the bikes (one ridden past without touching it is done with too). */
function passWalls(s: SimState): void {
  for (const w of s.walls) if (!w.done && w.d < s.dist - 20) w.done = true;
  while (s.walls.length && s.walls[0].done && s.walls[0].d < s.dist - 60) s.walls.shift();
}
