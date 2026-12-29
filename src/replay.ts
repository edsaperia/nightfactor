/**
 * Replays (Ed, 2026-12-06: "put enough debug information on the pause page such that you can debug
 * things"). The rules are deterministic: a run is its seed, its starting number and lanes, how long the
 * title card held the road, and the player's inputs with the step each reached the rules on. That is
 * recorded here as the run goes, written as a short code that can be read off a screenshot of the pause
 * screen, and `?replay=` plays it back to the same step and pauses there.
 *
 * The code: Crockford's base 32 (digits and capital letters without I, L, O and U), so nothing is
 * ambiguous; reading it back, O is taken as 0 and I or L as 1, lower case as upper, and anything else
 * (spaces, dashes, dots) is ignored. It carries a check of its own (a typo is caught) and a check of the
 * state it should arrive at (a replay that drifts from the run is caught: say, a browser whose Math.log
 * differs in the last bit). Grouped in fives for reading.
 *
 * Recording costs one array push per input; nothing draws on Math.random.
 */
import { LEVELS_ARE_THE_GAME } from './levelsOn';
import { createState, handOverState, hyperspaceSoon, step, trafficSeed, type HandOver, type Intent, type SimEvent, type SimState } from './sim/sim';
import { BILLION_HYPERSPACE, BILLION_LADDERS, TRILLION_HYPERSPACE, TRILLION_LADDERS, tuning, type Tuning } from './sim/tuning';
import { holdRoad } from './tutorial';
import { CLASSIC, mixTuning, NAMED_SETS, sameOptions, type MixOptions } from './obstacleMix';

const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
/** 1: a run from the title card or an address; 2: a run handed over from the tutorial (`from`). Both are read. */
const VERSION = 1;
const VERSION_FROM = 2;
/**
 * The puzzle field, a hyperspace before today's (docs/HYPERSPACE-IDEAS.md), or what was built on it: a run with it on is
 * written as version 1 or 2 plus this. Today's hyperspace was, so every code written now has it (`Replay.puzzle`).
 */
const VERSION_PUZZLE = 2;
/**
 * The build's rules, where they changed what a seeded run does in a way no flag covers. 1: hyperspace began at a billion
 * (and ended below 500 million): every code made before 2026-12-10, which carries no number for it. 2: hyperspace at a
 * trillion (Ed, 2026-12-10: "let's move hyperspace to a trillion"), and the number-keyed obstacle ladders
 * (twoLaneByNumber, bigVarietyUntil) stretched evenly up the log scale with it. 3: mechs that stomp a foot down or lift
 * one as you approach (Ed, 2026-12-10, question 564; tuning.mechStomp, mechLift). 4: hyperspace at ten billion, the
 * ladders stretched to that instead, and no city jump ramp left before a placed strip (Ed, 2026-12-10, question 568:
 * "we should move the threshold until this doesn't happen anymore", a city ramp setting off the ending). 5: moving traffic
 * (tuning.carTraffic; Ed, 2026-12-10, question 569): half the car class drive and change lane. 6:
 * the obstacle mix and the road's width as options (src/obstacleMix.ts; Ed, 2026-12-10, questions 573
 * and 574): the code carries the options the run started with and every change made while it was played (MIX_RULES). A code from rules 2 on starts with ESCAPE in the
 * version's place, then its rules (golomb), then the version as before; so an older build refuses it (as a version 7
 * code) rather than playing it wrongly, and this build plays an older code with the rules it was made on (olderRules).
 * 7: long vehicles on a diagonal across two, three or four lanes at their full size, each lane where the vehicle crosses it
 * (tuning.diagonalPairs, wideVehicles; Ed, 2026-12-10, question 566). 8: obstacles drawn by stage and by size against
 * your number (tuning.stages; Ed, 2026-12-10, question 578): Spread draws by stage, and a code's options carry the
 * stages' settings (STAGE_RULES); an older code's Spread is Spread as it was, its classes by value. 9: fighting pairs
 * placed on purpose (tuning.duelPairs, duelThree; Ed, 2026-12-10): a lone big machine now and then given an opponent of its
 * class two lanes away in its row. 10: the giant mechs
 * across three, four and five lanes, each foot staying, stomping or lifting, and a lifting foot counted as an open lane
 * (tuning.mechGiants, liftOpens; Ed, 2026-12-10, question 567 and his mech rulings). 11: a row just past a
 * merge keeps a lane open you can reach (tuning.mergeFair; Ed, 2026-12-10). 12: walking mechs, two-lane mech pieces
 * walking slowly toward or away from you until their foot's last move (tuning.mechWalk; Ed, 2026-12-10). 13: only a
 * fifth of the standing (not walking) stomping and lifting mechs keep their moving foot (tuning.mechStandFoot; Ed,
 * 2026-12-10: "Make the previous stomping and lifting machines much less common"). 14: an enemy rider or running car never
 * shuts the last lane through, by swerving into it or riding up into it beside what shuts the rest (tuning.riderKeepsWay;
 * Ed, 2026-12-10, "Another unfair placement"). 15: cone columns now and then, a long column of cones of 2 down a lane
 * or two to plough through (tuning.coneEvery; Ed, 2026-12-10, "A fun occasional setpiece would be a column of cones"),
 * and a code's obstacle-mix options carry how often (CONE_RULES). 16: standing two-lane mechs, a share of the lone
 * one-lane heavy-industry machines and titans taking the lane beside them too (tuning.mechPairs; Ed, 2026-12-10,
 * question 595). 17: markets now and then, an irregular field of stalls of 2 across the bottom road, each row open
 * (tuning.marketEvery; Ed, 2026-12-10, question 597), and a code's obstacle-mix options carry how often (MARKET_RULES).
 * 18: a rider or car keeping the last lane through judges a mech's foot as it will be when you meet it, a stomp to come
 * shut and a lift to come open (tuning.wayFeet; Ed, 2026-12-10, "Unfair"). 19: no standing mech keeps a moving foot
 * and its spinning beacons, only walkers do (tuning.mechStandFoot 0; Ed, 2026-12-10: "Original stomping machine with
 * spinning light: remove this from the roster"; STOMPER_RULES). 20: the one fairness check, every placement and every
 * rider's and car's decision asking whether the road can still be got through (tuning.passable, src/sim/passable.ts;
 * Ed, 2026-12-10, question 598), and rows keep a wide vehicle's open lanes (tuning.wideKeepsOpen). 21: at a fork, the
 * branch taken is the side whose bikes leave the larger number, not the majority of riders' (tuning.forkLarger; Ed,
 * 2026-12-11, question 604; LARGER_RULES). 22: every mech spans two to five lanes, none in one; a three-lane mech is an
 * arch, its middle lane open; lone war machines and colossi stand over two lanes as mechs too (tuning.mechLanes,
 * mechArches; Ed, 2026-12-12, questions 607 and 608; MECH_LANES_RULES). 23: hyperspace is the strip of splits and arches,
 * at its own speed (ARCHES_RULES). 24: bigger mechs lower, and more lifts (LOWER_MECH_RULES). 25: the city's top speed
 * flattened about 10% above 1,000 (tuning.speedTopFactor; Ed, 2026-12-13, question 626; CITY_SPEED_RULES). 26: every
 * crystal tree's trunk a whole number of lanes, 1 to 4, narrowing in steps to 1 at the transition (tuning.archTreeWhole;
 * Ed, 2026-12-13: "Quantise trunk widths to 1-4 lanes"; TRUNK_RULES). 27: an open drawbridge sized to the bikes' speed
 * (BRIDGE_LEAP_RULES). 28: fighting pairs down the road from each other or with one at the roadside, far fewer side by
 * side (tuning.duelDown, duelBeside; Ed, 2026-12-13; DUEL_PLACE_RULES). 29: a giant always keeps one foot down
 * (GIANT_FOOT_RULES). 30: at a fork, the branch not taken's joining road on the side of yours has your branch's lanes
 * (tuning.joinsFromBranch; Ed, 2026-12-15, question 648; JOINS_RULES). 31: hyperspace on three levels, its arches apart from its splits
 * (tuning.hyperLevels; Ed, 2026-12-22; LEVELS_RULES): the game since 2026-12-29. 32: an arch pays a formation wider than it, the bikes under it
 * (tuning.archWider; Ed, 2026-12-29; WIDE_ARCH_RULES). 33: hyperspace's start waits until the city's obstacles are passed
 * (tuning.hyperspaceClear; Ed, 2026-12-29; CLEAR_ENTRY_RULES). 34: hyperspace slower, things nearer, ravines and flights of varying
 * depth and height (Ed's choices 758 to 760, 2026-12-29; BALANCE_RULES).
 */
export const RULES = 34;
/**
 * The rules a run recorded now is made on, where this page's hyperspace is the game's own; and those of a Replay that says none (a code
 * always says). With `?levels=1`, still a draft, 31 (main.ts, replayFlags): src/levelsOn.ts decides which is the game.
 */
export const TODAYS_RULES = LEVELS_ARE_THE_GAME ? RULES : 30;
/** The rules from which hyperspace is on three levels, its arches apart from its splits (tuning.hyperLevels; Ed, 2026-12-22). */
export const LEVELS_RULES = 31;
/** The rules from which an arch pays a formation wider than it, the bikes under it (tuning.archWider; Ed, 2026-12-29). */
export const WIDE_ARCH_RULES = 32;
/** The rules from which hyperspace starts only once the city's obstacles are passed (tuning.hyperspaceClear; Ed, 2026-12-29). */
export const CLEAR_ENTRY_RULES = 33;
/** The rules from which hyperspace goes from 110 to 190 m/s, things stand nearer, and ravines and flights vary (Ed's choices 758 to 760, 2026-12-29). */
export const BALANCE_RULES = 34;
/** ... and what they were before */
export const UNBALANCED = { hyperspaceSpeedEntry: 120, hyperspaceSpeedFinal: 270, archTreeSwing: [40, 10] as [number, number], archTreeSwingEnd: 3, levelHeights: false };
/** The rules from which the branch not taken's inner joining road has your branch's lanes (tuning.joinsFromBranch; Ed, 2026-12-15, question 648). */
export const JOINS_RULES = 30;
/**
 * the first rules on which an open drawbridge is sized to the bikes' speed when it is placed, its leap a true parabola
 * (tuning.bridgeLeap; Ed, 2026-12-13: "Is it possible to make raising bridge jumps wider based on the speed you're going
 * when they're placed?"); before, every one was 56 m at 15°
 */
export const BRIDGE_LEAP_RULES = 27;
/** The rules from which a fighting pair stands down the road or with one at the roadside (tuning.duelDown, duelBeside; Ed, 2026-12-13). */
export const DUEL_PLACE_RULES = 28;
/** The rules from which a giant always keeps one foot down (tuning.giantOneFootDown; Ed, 2026-12-14, question 642). */
export const GIANT_FOOT_RULES = 29;
/**
 * the first rules on which titans and war machines become giant mechs across three and four lanes (tuning.mechGiantsLow;
 * Ed, 2026-12-13, question 628: "Bring them lower") and half the walkers' moving feet lift instead of stomping
 * (tuning.mechLiftShare; question 629: "More lifts only")
 */
export const LOWER_MECH_RULES = 24;
/** 25: the city's top speed flattened about 10% above 1,000 (tuning.speedTopFactor; Ed, 2026-12-13, question 626). */
export const CITY_SPEED_RULES = 25;
/**
 * the first rules on which hyperspace is the strip of splits and arches (Ed, 2026-12-13: "Works well on my phone, please
 * put arches live"), ridden at its own speed: today's hyperspace, the only one this build has (oldHyperspaceAt)
 */
export const ARCHES_RULES = 23;
/** Today's hyperspace, as the build has it (taken here, before a replay's rules are put into the page's tuning). */
export const TODAYS_HYPERSPACE = { hyperspace: tuning.hyperspace, hyperspaceEnter: tuning.hyperspaceEnter, hyperspaceEaseOver: tuning.hyperspaceEaseOver };
/**
 * The city alone, on for ever, at its own speeds and with none of hyperspace's easing: how a code whose hyperspace this
 * build no longer has plays (olderRules before rules 23, replayTuning), and the tests' older seeded runs.
 */
export const CITY_ONLY = { hyperspace: false, hyperspaceEnter: 2 ** 53, hyperspaceEaseOver: Infinity };
/**
 * The number at which a replay rides into a hyperspace this build no longer has, or null if there is none: a code made
 * before rules 23, or since then with `?puzzle=0` (which had the puzzle field, and so the splits and arches, off). Such a
 * code plays exactly as it was made for as long as its run is in the city, with nothing kept for it but where that
 * hyperspace began: a billion (rules 1), a trillion (rules 2 and 3), or ten billion. The moment its number gets there the
 * replay stops and says so (Replayer.stopped), rather than play on wrongly.
 */
export function oldHyperspaceAt(r: Pick<Replay, 'rules' | 'puzzle'>): number | null {
  const rules = r.rules ?? TODAYS_RULES;
  if (rules >= ARCHES_RULES && r.puzzle) return null;
  return rules < 2 ? BILLION_HYPERSPACE : rules < 4 ? TRILLION_HYPERSPACE : TODAYS_HYPERSPACE.hyperspaceEnter;
}
/** The rules a replay plays with, over the build's: its start, its road's width, and what its older rules change. */
export function replayTuning(r: Pick<Replay, 'rules' | 'puzzle' | 'startScore' | 'laneCount'>): Partial<Tuning> {
  return {
    startScore: r.startScore, laneCount: r.laneCount,
    ...(r.rules !== undefined ? olderRules(r.rules) : {}), ...(oldHyperspaceAt(r) !== null ? CITY_ONLY : {}),
    // (whichever the page's own is)
    hyperLevels: (r.rules ?? TODAYS_RULES) >= LEVELS_RULES,
  };
}
/** Rules 26: every crystal tree's trunk a whole number of lanes, 1 to 4 (tuning.archTreeWhole; Ed, 2026-12-13). */
export const TRUNK_RULES = 26;
/** The rules from which the branch taken at a fork is the side leaving the larger number (older codes: the majority's). */
export const LARGER_RULES = 21;
/** Rules 22: every mech spans two to five lanes, the three-lane ones arches (tuning.mechLanes, mechArches; Ed, 2026-12-12, questions 607 and 608). */
export const MECH_LANES_RULES = 22;
/** The rules from which the one fairness check stands (older codes: each feature's own checks, as they were). */
export const PASS_RULES = 20;
/** The rules from which a code's obstacle-mix options carry how often cone columns come (older: none). */
export const CONE_RULES = 15;
/** The rules from which a code's obstacle-mix options carry how often markets come (older: none). */
export const MARKET_RULES = 17;
/** The rules from which no standing mech keeps a moving foot (tuning.mechStandFoot 0; older: a fifth of them did). */
export const STOMPER_RULES = 19;
/** The rules from which a code's obstacle-mix options carry the stages' settings (older: classes by value). */
export const STAGE_RULES = 8;
/** The rules from which a code carries its obstacle-mix options (older codes: Classic, and no changes). */
export const MIX_RULES = 6;
const ESCAPE = 7;
/** What a code made on older rules changes in the tuning so it plays back as it was made (its hyperspace apart: oldHyperspaceAt). */
export function olderRules(rules: number): Partial<Tuning> {
  // (no moving traffic before rules 5)
  const noFeet: Partial<Tuning> = { ...(rules < 3 ? { mechStomp: 0, mechLift: 0 } : {}), ...(rules < 5 ? { carTraffic: 0 } : {}) };
  // (Before rules 7 no long vehicle lay on a diagonal across two lanes, nor across three or four.)
  const noDiagonals: Partial<Tuning> = { ...(rules < 7 ? { diagonalPairs: 0, wideVehicles: 0 } : {}), ...(rules < 9 ? { duelPairs: 0 } : {}), ...(rules < 10 ? { mechGiants: 0, liftOpens: false } : {}), ...(rules < 11 ? { mergeFair: false } : {}), ...(rules < 13 ? { mechStandFoot: 1 } : rules < STOMPER_RULES ? { mechStandFoot: 0.2 } : {}), ...(rules < 12 ? { mechWalk: 0 } : {}), ...(rules < 14 ? { riderKeepsWay: false } : {}), ...(rules < CONE_RULES ? { coneEvery: 0 } : {}), ...(rules < 16 ? { mechPairs: 0 } : {}), ...(rules < MARKET_RULES ? { marketEvery: 0 } : {}), ...(rules < 18 ? { wayFeet: false } : {}), ...(rules < PASS_RULES ? { passable: false, wideKeepsOpen: false } : {}), ...(rules < LARGER_RULES ? { forkLarger: false } : {}), ...(rules < MECH_LANES_RULES ? { mechLanes: false, mechArches: 0 } : {}) };
  // (before rules 23: its hyperspace is gone, so its city alone)
  if (rules < ARCHES_RULES) Object.assign(noFeet, CITY_ONLY);
  // (before rules 24: giant mechs only among the colossi, and a walker lifts a foot only where a stomp would not do)
  if (rules < LOWER_MECH_RULES) Object.assign(noFeet, { mechGiantsLow: 0, mechLiftShare: 0 });
  // (before rules 25: the city's speed curve unflattened)
  if (rules < CITY_SPEED_RULES) Object.assign(noFeet, { speedTopFactor: 1 });
  // (before rules 26: the trees' trunks eased through in-between widths)
  if (rules < TRUNK_RULES) Object.assign(noFeet, { archTreeWhole: false });
  if (rules < BRIDGE_LEAP_RULES) Object.assign(noFeet, { bridgeLeap: false });
  // (before rules 28: every fighting pair side by side in its row)
  if (rules < DUEL_PLACE_RULES) Object.assign(noFeet, { duelDown: 0, duelBeside: 0 });
  // (before rules 29: a giant could lift both feet, nothing of it on the road)
  if (rules < GIANT_FOOT_RULES) Object.assign(noFeet, { giantOneFootDown: false });
  // (before rules 30: the branch not taken's inner joining road as wide as the fork drew it, sometimes wider than yours)
  if (rules < JOINS_RULES) Object.assign(noFeet, { joinsFromBranch: false });
  // (before rules 31: hyperspace on one level, an arch over each split's wider half)
  if (rules < LEVELS_RULES) Object.assign(noFeet, { hyperLevels: false });
  // (before rules 32: an arch paid only as many bikes as it had lanes)
  if (rules < WIDE_ARCH_RULES) Object.assign(noFeet, { archWider: false });
  if (rules < CLEAR_ENTRY_RULES) Object.assign(noFeet, { hyperspaceClear: false });
  if (rules < BALANCE_RULES) Object.assign(noFeet, { ...UNBALANCED, archTreeSwing: [...UNBALANCED.archTreeSwing] });
  const was = rules < 2 ? BILLION_LADDERS : rules < 4 ? TRILLION_LADDERS : null;
  return was ? { ...was, twoLaneByNumber: was.twoLaneByNumber.map((p) => [...p] as [number, number]), ...noFeet, ...noDiagonals } : { ...noFeet, ...noDiagonals };
}
/** In words, for the pause screen: what an older code's rules were. */
export function olderRulesText(rules: number): string {
  if (rules < 2) return 'made on an older build (hyperspace at a billion, the obstacle ladders as they were)';
  if (rules < 3) return 'made on an older build (hyperspace at a trillion, before mechs stomped and lifted their feet)';
  if (rules < 4) return 'made on an older build (hyperspace at a trillion, the obstacle ladders stretched to it, city ramps before the strip)';
  if (rules < 5) return 'made on an older build (no moving traffic)';
  if (rules < MIX_RULES) return 'made on an older build (the Classic obstacle mix)';
  if (rules < 7) return 'made on an older build (before long vehicles lay on a diagonal across two to four lanes)';
  if (rules < STAGE_RULES) return 'made on an older build (obstacles drawn by the value of their primes)';
  if (rules < 9) return 'made on an older build (before fighting pairs of machines were placed)';
  if (rules < 10) return 'made on an older build (before the giant mechs, and lifting feet that open a full road)';
  if (rules < 11) return 'made on an older build (before a row just past a merge kept a lane open you could reach)';
  if (rules < 12) return 'made on an older build (before mechs walked)';
  if (rules < 13) return 'made on an older build (before the standing stomping and lifting mechs were made rarer)';
  if (rules < 14) return 'made on an older build (before riders and cars kept the last lane through open)';
  if (rules < CONE_RULES) return 'made on an older build (before cone columns)';
  if (rules < 16) return 'made on an older build (before lone mechs stood over two lanes)';
  if (rules < MARKET_RULES) return 'made on an older build (before markets)';
  if (rules < 18) return 'made on an older build (before riders and cars counted a stomp to come as shut)';
  if (rules < STOMPER_RULES) return 'made on an older build (before the standing stomping machine was taken off the roster)';
  if (rules < PASS_RULES) return 'made on an older build (before the one fairness check)';
  if (rules < LARGER_RULES) return 'made on an older build (the branch at a fork the majority of riders\' side)';
  if (rules < MECH_LANES_RULES) return 'made on an older build (mechs in one lane, three-lane mechs solid across)';
  if (rules < ARCHES_RULES) return 'made on an older build (hyperspace before its splits and arches, which this build cannot replay)';
  if (rules < LOWER_MECH_RULES) return 'made on an older build (giant mechs only from 211, walkers mostly stomping)';
  if (rules < CITY_SPEED_RULES) return 'made on an older build (the city\'s top speed before it was flattened)';

  if (rules < TRUNK_RULES) return 'made on an older build (crystal trees\' trunks of in-between widths)';
  if (rules < BRIDGE_LEAP_RULES) return 'made on an older build (every open drawbridge 56 m wide)';
  if (rules < DUEL_PLACE_RULES) return 'made on an older build (every fighting pair side by side in its row)';
  if (rules < GIANT_FOOT_RULES) return 'made on an older build (a giant mech could lift both feet)';
  return rules < JOINS_RULES ? 'made on an older build (the branch not taken\'s joining road as wide as the fork drew it)' : '';
}
/**
 * What runs recorded now are written with: the rules they are made on, and whether hyperspace is today's (the code's
 * puzzle flag: false only while a code from an older hyperspace is carried on from, so its code stays its own).
 */
export const replayFlags = { puzzle: true, rules: TODAYS_RULES };

/** What starts a run, and what the player did. Steps count every call of `step` since the run was made. */
export interface Replay {
  seed: number;
  startScore: number;
  laneCount: number;
  /** whether the run began on the title card (and play proper began after `holdSteps` steps of it) */
  title: boolean;
  /** steps the road was held (title card) before play began */
  holdSteps: number;
  /** the step count at the pause: the replay stops after this many steps */
  steps: number;
  /** inputs in order: the step index (0-based) each reached the rules on, and the intent */
  inputs: { at: number; intent: Intent }[];
  /** a check of the state after `steps` steps (12 bits), if known */
  check?: number;
  /**
   * A run handed over from the tutorial (Ed, 2026-12-08, question 536): where it starts (handOverState), instead of a
   * fresh run at the start of the road; then, as after the title card, `holdSteps` held while the last card is up.
   */
  from?: HandOver;
  /** the puzzle field, or today's hyperspace, which was built on it, was on (oldHyperspaceAt) */
  puzzle?: boolean;
  /** the rules it was made on (RULES); absent, today's (TODAYS_RULES) */
  rules?: number;
  /** the obstacle-mix options it started with (src/obstacleMix.ts); absent, Classic (every code before MIX_RULES) */
  options?: MixOptions;
  /** options changed while it was played: the step each reached the rules on (before that step ran), and the options */
  tunes?: { at: number; options: MixOptions }[];
  /** how a ride started from an address began */
  start?: RideStart;
}

/**
 * How a ride started from an address began (`?level=`, `?hyperspace=soon`; the levels' page): on which level, and whether
 * just before hyperspace with a short calm. Its code says so in front, as `U` and a digit (`U` is not in a code's alphabet,
 * so an older build says it cannot read it), and a replay begins the same way.
 */
export interface RideStart { level?: number; soon?: boolean }

/** Begin a fresh run as `start` says (the game, before the first step; a replay of it, the same). */
export function startRide(s: SimState, t: Tuning, start: RideStart): void {
  if (start.soon) hyperspaceSoon(s, t, 400, 3);
  if (start.level !== undefined) for (const r of s.road) r.level = start.level;
}

/** Records a run as it is played. `spoilt` says why it cannot be replayed (null when it can). */
export class Recorder {
  readonly inputs: { at: number; intent: Intent }[] = [];
  holdSteps = 0;
  title = false;
  /** steps so far */
  steps = 0;
  spoilt: string | null = null;
  /** where a run handed over from the tutorial starts */
  from?: HandOver;
  /** how a ride started from an address began (startRide) */
  start?: RideStart;
  /** obstacle-mix options changed while playing (src/obstacleMix.ts) */
  readonly tunes: { at: number; options: MixOptions }[] = [];
  /** `options`: the obstacle-mix options the run starts with */
  constructor(readonly seed: number, readonly startScore: number, readonly laneCount: number, public options: MixOptions = CLASSIC) {
    if (!Number.isInteger(seed) || seed < 0 || seed >= 2 ** 32) this.spoilt = 'seed';
  }

  /** The obstacle-mix options change now, before the next step runs (a code on rules before MIX_RULES cannot say so). */
  tune(options: MixOptions): void {
    if (replayFlags.rules < MIX_RULES) this.spoil('options changed on an older build\'s replay');
    if (replayFlags.rules < STAGE_RULES && options.stages) this.spoil('stages turned on in an older build\'s replay');
    if (replayFlags.rules < CONE_RULES && options.cones) this.spoil('cone columns turned on in an older build\'s replay');
    if (replayFlags.rules < MARKET_RULES && options.market) this.spoil('markets turned on in an older build\'s replay');
    this.tunes.push({ at: this.steps, options: { ...options } });
  }

  /** Play proper begins after the steps so far (the title card's hold ends). */
  beginPlay(): void {
    this.title = true;
    this.holdSteps = this.steps;
  }

  /** One step is about to run with these intents. */
  step(intents: readonly Intent[]): void {
    for (const intent of intents) this.inputs.push({ at: this.steps, intent });
    this.steps++;
  }

  spoil(why: string): void {
    this.spoilt ??= why;
  }

  /** The replay of the run so far, checked against `state`. */
  replay(state: SimState): Replay {
    return {
      seed: this.seed, startScore: this.startScore, laneCount: this.laneCount, title: this.title,
      holdSteps: this.holdSteps, steps: this.steps, inputs: this.inputs.slice(), check: stateCheck(state),
      ...(this.from ? { from: { ...this.from } } : {}),
      ...(this.start ? { start: { ...this.start } } : {}),
      ...(replayFlags.puzzle ? { puzzle: true } : {}),
      ...(replayFlags.rules !== TODAYS_RULES ? { rules: replayFlags.rules } : {}),
      options: { ...this.options },
      ...(this.tunes.length ? { tunes: this.tunes.map((x) => ({ at: x.at, options: { ...x.options } })) } : {}),
    };
  }
}

/** The named sets as a code of rules before STAGE_RULES has them: their classes by value. */
// (and before CONE_RULES, no cone columns)
const setsOn = (rules: number): MixOptions[] => NAMED_SETS.map((x) => ({ ...x.options, ...(rules >= STAGE_RULES ? {} : { stages: false }), ...(rules >= CONE_RULES ? {} : { cones: 0 }), ...(rules >= MARKET_RULES ? {} : { market: 0 }) }));

/** Write obstacle-mix options: a named set's place in NAMED_SETS, or past the end and the options in full. */
function writeOptions(w: BitWriter, o: MixOptions, rules: number): void {
  const k = setsOn(rules).findIndex((x) => sameOptions(x, o));
  if (k >= 0) {
    w.golomb(k, 0);
    return;
  }
  w.golomb(NAMED_SETS.length, 0);
  w.golomb(o.below, 5);
  w.golomb(o.above, 5);
  w.golomb(o.spread, 4);
  w.golomb(o.reach - 1, 1);
  w.golomb(o.top, 10);
  w.golomb(Math.round(o.lanes * 2), 3);
  w.golomb(o.maxLanes, 2);
  w.put(o.extras ? 1 : 0, 1);
  // (from STAGE_RULES: by stage or by value, and the stages' settings)
  if (rules >= STAGE_RULES) {
    w.put(o.stages ? 1 : 0, 1);
    if (o.stages) {
      for (const b of o.stageFrom) w.golomb(Math.round(b * 2), 3);
      w.golomb(o.mid, 4);
    }
  }
  // (from CONE_RULES: how often cone columns come, in half minutes)
  if (rules >= CONE_RULES) w.golomb(Math.round(o.cones * 2), 3);
  // (from MARKET_RULES: how often markets come, in minutes)
  if (rules >= MARKET_RULES) w.golomb(Math.round(o.market), 3);
}

function readOptions(r: BitReader, rules: number): MixOptions {
  const k = r.golomb(0);
  const sets = setsOn(rules);
  if (k < sets.length) return { ...sets[k], stageFrom: [...sets[k].stageFrom] as [number, number, number] };
  if (k > sets.length) throw new Error('the code names an obstacle mix this build does not know');
  const o: MixOptions = {
    below: r.golomb(5), above: r.golomb(5), spread: r.golomb(4), reach: r.golomb(1) + 1, top: r.golomb(10),
    lanes: r.golomb(3) / 2, maxLanes: r.golomb(2), extras: r.get(1) === 1, stages: false, stageFrom: [3, 5, 7], mid: 25, cones: 0, market: 0,
  };
  if (rules >= STAGE_RULES && r.get(1) === 1) {
    o.stages = true;
    o.stageFrom = [r.golomb(3) / 2, r.golomb(3) / 2, r.golomb(3) / 2];
    o.mid = r.golomb(4);
  }
  if (rules >= CONE_RULES) o.cones = r.golomb(3) / 2;
  if (rules >= MARKET_RULES) o.market = r.golomb(3);
  return o;
}

/**
 * A 12-bit check of the state: the decisions the rules have made (the score, peak, lanes, the random
 * number generators, how many things have been made, respawns) and the distance to a tenth of a metre.
 */
export function stateCheck(s: SimState): number {
  const parts = [
    s.score % 2 ** 32, Math.floor(s.score / 2 ** 32), s.peak % 2 ** 32, Math.floor(s.peak / 2 ** 32),
    s.lead + 1000, s.facing + 2, s.rng.s, s.rampRng.s, s.wallRng.s, s.nextId, s.respawns, s.rows,
    Math.round(s.dist * 10) % 2 ** 32, s.alive ? 1 : 0,
    // Moving traffic's own numbers, once it has drawn any (so every code made before it, which drew none, checks as before).
    ...(s.trafficRng.s !== trafficSeed(s.seed) ? [s.trafficRng.s] : []),
  ];
  let h = 0x811c9dc5;
  for (const p of parts) {
    h = Math.imul(h ^ (p >>> 0), 0x01000193) >>> 0;
    h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) >>> 0;
  }
  return (h ^ (h >>> 12) ^ (h >>> 24)) & 0xfff;
}

// Intents as 3 bits: 0 left, 1 right, then score down (side left, keep, right), then score up.
function intentCode(i: Intent): number {
  if (i.type === 'lane') return i.dir < 0 ? 0 : 1;
  return 2 + (i.delta > 0 ? 3 : 0) + (i.side + 1);
}
function codeIntent(c: number): Intent {
  if (c === 0) return { type: 'lane', dir: -1 };
  if (c === 1) return { type: 'lane', dir: 1 };
  const k = c - 2;
  return { type: 'shift', delta: k >= 3 ? 1 : -1, side: ((k % 3) - 1) as -1 | 0 | 1 };
}

class BitWriter {
  bits: number[] = [];
  put(value: number, n: number): void {
    for (let i = n - 1; i >= 0; i--) this.bits.push(Math.floor(value / 2 ** i) % 2);
  }
  /** Exponential-Golomb of order k: short for values below about 2^k, any size up to 2^53. */
  golomb(value: number, k: number): void {
    const w = value + 2 ** k;
    let len = 1;
    while (2 ** len <= w) len++;
    for (let i = 0; i < len - k - 1; i++) this.bits.push(0);
    this.put(w, len);
  }
}
class BitReader {
  i = 0;
  constructor(private bits: number[]) {}
  get(n: number): number {
    if (this.i + n > this.bits.length) throw new Error('the code is too short');
    let v = 0;
    for (let j = 0; j < n; j++) v = v * 2 + this.bits[this.i++];
    return v;
  }
  golomb(k: number): number {
    let zeros = 0;
    while (this.i < this.bits.length && this.bits[this.i] === 0) {
      zeros++;
      this.i++;
      if (zeros > 60) throw new Error('the code is garbled');
    }
    return this.get(zeros + k + 1) - 2 ** k;
  }
}

/** A 10-bit check of the code's own characters, so a mistyped character is caught. */
function codeCheck(values: number[]): number {
  let h = 0x2f1;
  for (const v of values) h = (Math.imul(h, 31) + v + 7) % 1048573;
  return h % 1024;
}

/** The replay as a code: groups of five characters joined by `sep`. */
export function encodeReplay(r: Replay, sep = '-'): string {
  const w = new BitWriter();
  const rules = r.rules ?? TODAYS_RULES;
  if (rules >= 2) {
    w.put(ESCAPE, 3);
    w.golomb(rules - 2, 1);
  }
  w.put((r.from ? VERSION_FROM : VERSION) + (r.puzzle ? VERSION_PUZZLE : 0), 3);
  w.put(r.title ? 1 : 0, 1);
  w.golomb(r.seed, 12);
  w.golomb(r.startScore - 2, 1);
  w.golomb(r.laneCount - 1, 2);
  if (r.title) w.golomb(r.holdSteps, 8);
  if (r.from) {
    w.golomb(r.from.distMm, 20);
    w.golomb(r.from.lead + 16, 3);
    w.put(r.from.facing > 0 ? 1 : 0, 1);
    w.golomb(r.from.nextId, 6);
  }
  w.golomb(r.steps, 12);
  w.golomb(r.inputs.length, 4);
  // Gaps between inputs, from the end of the title card's hold (nothing is taken during it); a handed-over run is
  // played during its hold (the last card: up past 7), so from its first step.
  let at = r.from ? 0 : r.holdSteps;
  for (const { at: a, intent } of r.inputs) {
    // (a negative gap, an input stamped before the hold ended or out of order, would be written as nonsense bits and the
    // code fail its own check when read: refused here instead; issue #538, finding 13)
    if (!(a - at >= 0) || !Number.isInteger(a)) throw new Error(`replay input at step ${a} comes before step ${at}`);
    w.golomb(a - at, 5);
    w.put(intentCode(intent), 3);
    at = a;
  }
  // (from MIX_RULES: the options it started with, and every change while it was played)
  if (rules >= MIX_RULES) {
    writeOptions(w, r.options ?? CLASSIC, rules);
    w.golomb(r.tunes?.length ?? 0, 0);
    let prev = 0;
    for (const x of r.tunes ?? []) {
      w.golomb(x.at - prev, 8);
      writeOptions(w, x.options, rules);
      prev = x.at;
    }
  }
  w.put(r.check ?? 0, 12);
  while (w.bits.length % 5) w.bits.push(0);
  const values: number[] = [];
  for (let i = 0; i < w.bits.length; i += 5) values.push(w.bits.slice(i, i + 5).reduce((v, b) => v * 2 + b, 0));
  const check = codeCheck(values);
  values.push(check >> 5, check & 31);
  const text = values.map((v) => ALPHABET[v]).join('');
  const begun = r.start ? `U${(r.start.level ?? 3) + (r.start.soon ? 4 : 0)}${sep}` : '';
  return begun + text.match(/.{1,5}/g)!.join(sep);
}

/** Read a code back (forgiving about case, O for 0, I or L for 1, and separators). Throws if it is wrong. */
export function decodeReplay(given: string): Replay {
  const begun = /^\s*U([0-7])/i.exec(given);
  const code = begun ? given.slice(begun[0].length) : given;
  const begins = begun ? Number(begun[1]) : 0;
  const start: RideStart | null = begun ? { ...(begins % 4 < 3 ? { level: begins % 4 } : {}), ...(begins >= 4 ? { soon: true } : {}) } : null;
  const values: number[] = [];
  for (const ch of code.toUpperCase()) {
    const c = ch === 'O' ? '0' : ch === 'I' || ch === 'L' ? '1' : ch;
    const v = ALPHABET.indexOf(c);
    if (v >= 0) values.push(v);
    else if (/[A-Z0-9]/.test(c)) throw new Error(`"${ch}" is not in the code's alphabet`);
  }
  if (values.length < 4) throw new Error('the code is too short');
  const body = values.slice(0, -2);
  const check = values[values.length - 2] * 32 + values[values.length - 1];
  if (codeCheck(body) !== check) throw new Error('the code does not check: a character is wrong or missing');
  const bits: number[] = [];
  for (const v of body) for (let i = 4; i >= 0; i--) bits.push((v >> i) & 1);
  const r = new BitReader(bits);
  let raw = r.get(3);
  // (rules 1, hyperspace at a billion: every code before the escape was written)
  let rules = 1;
  if (raw === ESCAPE) {
    rules = r.golomb(1) + 2;
    if (rules > RULES) throw new Error(`a code made on a newer build (rules ${rules}); this build reads rules 1 to ${RULES}`);
    raw = r.get(3);
  }
  const puzzle = raw > VERSION_FROM;
  const version = puzzle ? raw - VERSION_PUZZLE : raw;
  if (version !== VERSION && version !== VERSION_FROM) throw new Error(`a version ${raw} code; this build reads versions 1 to 4`);
  const title = r.get(1) === 1;
  const seed = r.golomb(12);
  const startScore = r.golomb(1) + 2;
  const laneCount = r.golomb(2) + 1;
  const holdSteps = title ? r.golomb(8) : 0;
  let from: HandOver | undefined;
  if (version === VERSION_FROM) {
    const distMm = r.golomb(20);
    const lead = r.golomb(3) - 16;
    const facing = r.get(1) ? 1 : -1;
    from = { distMm, lead, facing, nextId: r.golomb(6) };
  }
  const steps = r.golomb(12);
  const n = r.golomb(4);
  const inputs: Replay['inputs'] = [];
  let at = from ? 0 : holdSteps;
  for (let i = 0; i < n; i++) {
    at += r.golomb(5);
    inputs.push({ at, intent: codeIntent(r.get(3)) });
  }
  let options: MixOptions | undefined;
  const tunes: { at: number; options: MixOptions }[] = [];
  if (rules >= MIX_RULES) {
    options = readOptions(r, rules);
    const count = r.golomb(0);
    let prev = 0;
    for (let i = 0; i < count; i++) {
      prev += r.golomb(8);
      tunes.push({ at: prev, options: readOptions(r, rules) });
    }
  }
  const stateChk = r.get(12);
  return {
    ...(options ? { options } : {}), ...(tunes.length ? { tunes } : {}),
    seed, startScore, laneCount, title, holdSteps, steps, inputs, check: stateChk, ...(from ? { from } : {}), ...(puzzle ? { puzzle } : {}),
    ...(rules !== TODAYS_RULES ? { rules } : {}), ...(start ? { start } : {}),
  };
}

/** What the game does to the state when play proper begins (after the title card): the first things appear out of the haze. */
export function startPlay(s: SimState, t: Tuning): void {
  s.nextRowD = s.dist + 250;
  s.nextForkD = s.dist + t.firstForkDist;
  s.nextRampD = s.dist + t.rampFirstDist;
}

/**
 * Plays a replay into a state, as the game loop does: the title card's hold, the start of play, and the
 * inputs at their steps, into the state given (or a new one from the replay's seed). `advance(n)` runs on
 * quietly to step n; `take()` hands the next step's inputs to a game loop that runs the step itself.
 */
export class Replayer {
  readonly state: SimState;
  /** steps run so far */
  done = 0;
  private next = 0;
  /** the last change of options this replay made (to record again), taken by `takeTune` */
  private tuned: MixOptions | null = null;
  private nextTune = 0;
  /**
   * Why the replay stopped before its end, or null: its run went on into a hyperspace this build no longer has
   * (oldHyperspaceAt). Its city up to there was replayed exactly; there is no state to check, and nothing more to play.
   */
  stopped: string | null = null;
  constructor(readonly replay: Replay, readonly tuning: Tuning, state?: SimState) {
    // The obstacle-mix options it started with, before the road is made (a code from before MIX_RULES has none: the
    // game plays it on Classic, src/main.ts, and the tuning given is left as it is).
    if (replay.options) Object.assign(tuning, mixTuning(replay.options));
    const start = replay.from ? handOverState(replay.seed, tuning, replay.from) : createState(replay.seed, tuning);
    if (replay.start) startRide(start, tuning, replay.start);
    // Into the state given (the game's own), so everything holding it sees the replay.
    this.state = state ? Object.assign(state, start) : start;
    this.lookAhead();
  }

  /** Stop where the number has reached an old hyperspace's start (called once each step has run). */
  lookAhead(): void {
    const at = oldHyperspaceAt(this.replay);
    if (at === null || this.stopped || this.state.score < at) return;
    this.stopped = `this run went on into an older hyperspace that this build no longer has (rules ${this.replay.rules ?? TODAYS_RULES}, ${this.done} of ${this.replay.steps} steps replayed)`;
  }

  /** Apply any change of options due before the step about to run. */
  private tunesNow(): void {
    const list = this.replay.tunes ?? [];
    while (this.nextTune < list.length && list[this.nextTune].at === this.done) {
      Object.assign(this.tuning, mixTuning(list[this.nextTune].options));
      this.tuned = { ...list[this.nextTune++].options };
    }
  }

  /** The options this replay changed to before the step about to run, once (for the game to record), or null. */
  takeTune(): MixOptions | null {
    const t = this.tuned;
    this.tuned = null;
    return t;
  }

  /** The inputs for the step about to run (step index `done`). */
  intentsNow(): Intent[] {
    this.tunesNow();
    const out: Intent[] = [];
    while (this.next < this.replay.inputs.length && this.replay.inputs[this.next].at === this.done) {
      out.push(this.replay.inputs[this.next++].intent);
    }
    return out;
  }

  /**
   * The inputs for the next step, counting it as run (the game loop runs the step itself, straight after). The road is
   * held, or play begins, first, as the game loop did when the run was recorded (`holdNow`), so a pause within a step of
   * pressing Play replays exactly too (issue #538, finding 5).
   */
  take(): Intent[] {
    this.holdNow();
    const intents = this.intentsNow();
    this.done++;
    return intents;
  }

  /**
   * The title card's hold and the start of play, for the step about to run. The road is held while `done` is below
   * `holdSteps`, and play begins at `holdSteps`. A run handed over from the tutorial whose play never began (paused
   * while the last card was up: `title` false) was held at every step, since the game holds the road in the tutorial
   * (issue #538, finding 3).
   */
  private holdNow(): void {
    const r = this.replay;
    if (r.title && this.done === r.holdSteps) startPlay(this.state, this.tuning);
    if (r.title ? this.done < r.holdSteps : !!r.from) holdRoad(this.state, this.tuning);
  }

  /** Run steps (quietly, no drawing) until `upTo` steps have run. */
  advance(upTo: number): SimState {
    while (this.done < upTo && !this.stopped) this.stepOnce();
    this.arrive();
    return this.state;
  }

  /**
   * At the pause, once every step has run: a run paused on the very step play began (`steps === holdSteps`: Play, then
   * Esc before the next frame, or the code taken where a handed-over run's replay arrives) began play there, after its
   * last step, which `take()` would only do before the next one (#558, 'play-0'). The game calls it when the replay
   * arrives, before its check; `advance` and `stepOnce` call it themselves. Once only.
   */
  arrive(): void {
    const r = this.replay;
    if (this.arrived || this.stopped || !this.finished || !r.title || this.done !== r.holdSteps) return;
    this.arrived = true;
    startPlay(this.state, this.tuning);
  }
  private arrived = false;

  /** Run the next step as the game loop did: the title card's hold, the start of play, the inputs. */
  stepOnce(): { intents: Intent[]; events: SimEvent[] } {
    const intents = this.take();
    const events = step(this.state, intents, this.tuning);
    this.lookAhead();
    this.arrive();
    return { intents, events };
  }

  /** Whether it has reached the pause, or has stopped before it (`stopped`). */
  get finished(): boolean {
    return this.done >= this.replay.steps || this.stopped !== null;
  }
}
