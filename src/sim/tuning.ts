/**
 * Every gameplay number lives here, so mechanics can be tuned (and exposed in
 * the debug panel) without touching the rules.
 */
export const tuning = {
  /** lanes on the road at the start of a run; any number works */
  laneCount: 6,
  /**
   * The road forks now and then. You take one branch, and it merges with
   * another road. After a merge the road has between this many lanes:
   */
  minLanes: 4,
  maxLanes: 9,
  /** switch forks off altogether (the road keeps its starting width) */
  forks: true,
  /** metres to the first fork, and from each merge to the next fork: at least, and at most */
  firstForkDist: 700,
  forkMinGap: 700,
  forkMaxGap: 1400,
  /** metres from a fork to where its branch merges with another road */
  connectorMin: 360,
  connectorMax: 540,
  /** metres */
  laneWidth: 2.4,

  startScore: 2,
  /** seconds you must wait between score changes */
  transformTime: 0.4,
  /**
   * How barrel levels are picked from the primes up to your score.
   * 1 = evenly. Higher values favour primes close to your score.
   */
  levelBias: 1,
  /** share of obstacles whose prime is above your score, and how many primes above it they can be */
  overLevelChance: 0.12,
  overLevelReach: 3,

  /** metres per second */
  startSpeed: 38,
  maxSpeed: 95,
  /** m/s gained per second of riding */
  accel: 0.9,

  /** seconds to cross one lane */
  laneChangeTime: 0.11,

  /** distance to the first row of obstacles, metres */
  firstRowDist: 160,
  /** rows are spaced by this much riding time, but never closer than minRowGap */
  rowGapSeconds: 1.5,
  minRowGap: 44,
  /** obstacles are created this far ahead and removed this far behind */
  spawnAhead: 320,
  despawnBehind: 14,

  /** rows are staggered: each obstacle sits up to this far before or behind its row, metres */
  rowJitter: 5,

  /** share of obstacles that are enemy riders, once a few rows have gone by */
  riderChance: 0.25,
  ridersFromRow: 3,
  /** seconds a rider indicates before changing lane, and how long the move takes */
  riderSignalTime: 0.7,
  riderLaneChangeTime: 0.4,
  /** riders only make decisions within this distance ahead of you, metres */
  riderActiveRange: 220,

  /** a bike's own collision box: half length and half width, metres */
  bikeHalfLength: 0.85,
  bikeHalfWidth: 0.3,
  /** passing an obstacle closer than this (in lanes) counts as a near miss */
  nearMissLanes: 1.2,

  /**
   * Jump ramps (Ed, 2026-12-05): a ramp stands in one lane, and the bikes in that lane jump and land
   * one number higher. Switch them off altogether, or set how far apart they are, metres.
   */
  ramps: true,
  rampFirstDist: 900,
  rampMinGap: 1000,
  rampMaxGap: 2000,
  /** seconds a jumping bike is in the air, out of reach of anything in the road */
  rampAirTime: 0.8,
  /** metres of the ramp's own lane kept clear of obstacles before and after it */
  rampClear: 40,
  /** no ramp this many metres before a fork, nor from the fork to this far past its merge */
  rampForkClear: 250,
  rampMergeClear: 120,

  /** how quickly the bikes scrub speed after a wipeout, m/s per second */
  crashDecel: 34,
};

export type Tuning = typeof tuning;
