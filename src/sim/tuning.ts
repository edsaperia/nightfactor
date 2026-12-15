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
  /**
   * At a fork, the branch taken is the side of the divide with more riders on it, the lead bike's side on a tie (Ed,
   * 2026-12-08, question 523). Off, the lead bike's side, as before it: kept so the seeded runs recorded before stay checkable.
   */
  forkMajority: true,
  /**
   * At a fork, the branch taken is the side whose bikes leave the larger number: the product of the numbers of the bikes
   * lined up for it, riders and powers and all (a 2 carrying three riders counts 8); the lead bike's side on a tie (Ed,
   * 2026-12-11, question 604). It stands in for forkMajority. Off for codes made before rules 21 (the majority's, as before).
   */
  forkLarger: true,
  /**
   * At a fork, the branch not taken's joining road, where it comes in on the side of yours, is your branch coming back,
   * with your branch's lanes (Ed, 2026-12-15, question 648; rules 30). Only that side road: the road you ride is as
   * planned. Off, its width the fork's own draw, as before rules 30 (it could be a lane wider than your branch: seed
   * 18711). Not in the strip with arches. The drawing leaves it out anyway (fitJoins, question 647).
   */
  joinsFromBranch: true,
  /**
   * Hyperspace as a sequence of encounters (rules 31; Ed, 2026-12-15, questions 670 to 674; src/sim/encounters.ts):
   * straights with a lone arch, arches at splits, gauntlets, rifts and breathers, never the same twice running, the mix
   * shifting from the mountains to the starfield. Off: the one loop of rules 23 to 30 (split with its arch, merge, again).
   * With arches only.
   */
  encounters: true,
  /** ride one encounter on repeat (`?enc=rift` ...), for looking and tuning; '' the sequence */
  encOnly: '' as '' | 'straight' | 'split' | 'gauntlet' | 'rift' | 'breather',
  /** ?enc=aurora, roll or geode: every breather that setpiece (where it can be: no aurora in the starfield, no roll in the mountains) */
  breathOnly: '' as '' | 'aurora' | 'roll' | 'geode',
  /** metres to the first fork, and from each merge to the next fork: at least, and at most */
  firstForkDist: 700,
  forkMinGap: 700,
  forkMaxGap: 1400,
  /** metres from a fork to where its branch merges with another road */
  connectorMin: 360,
  connectorMax: 540,
  /**
   * metres: 3.0 since Ed widened the lanes for the drawing's sake (2026-12-06; 2.4 before; the
   * `?lanew` switch to compare was removed once he had). The rules compare everything across the road in
   * lanes (hit-boxes scale with the lane, see HIT_LANE in sim.ts), so play is the same at any width.
   */
  laneWidth: 3.0,

  startScore: 2,
  /** seconds you must wait between score changes */
  transformTime: 0.5,
  /**
   * How an obstacle's prime is picked from the primes up to your score (Ed, 2026-12-07, question 468):
   * 'log' picks a value evenly on a log scale between 2 and the score (v = 2 (n / 2)^u, u even in 0 to 1)
   * and takes the largest prime no bigger than it, so each size band (small things, cars, big machines,
   * spires) gets about the same share at any score; 'index' picks evenly by place among the primes, as
   * before, where the spires crowd out everything else past a few thousand.
   */
  levelScale: 'log' as 'log' | 'index',
  /**
   * The bias on that pick: u (or, for 'index', the share along the primes) is a random number to the power
   * 1 / levelBias. 1 = evenly. Higher values favour primes close to your score.
   */
  levelBias: 1,
  /**
   * The obstacle pick's three bands (Ed, 2026-12-10, questions 573 and 574; src/obstacleMix.ts names the sets).
   * Band B: share of obstacles whose prime is one of the next overLevelReach primes above your score.
   * Band C: share whose prime is anything bigger than that, up to spreadTop times your score, evenly on a log scale.
   * Band A: the rest, no bigger than your score (levelScale, levelBias). These defaults are Classic (12% above, no band
   * C, bigVariety's extras on), the rules as they were; the game rides Spread (60/30/10, no extras), set in main.ts.
   */
  overLevelChance: 0.12,
  overLevelReach: 3,
  spreadChance: 0,
  spreadTop: 1000,
  /**
   * Stages and size by comparison (Ed, 2026-12-10, question 578: "At very high numbers you're in a mech war zone flying a
   * spaceship and all the cars have run away. It's just whether the journey there makes sense."; src/sim/stages.ts).
   * On, an obstacle's drawn class (its model and its hit-box) is chosen by the stage your number is in (street, industry,
   * military, war zone; from 10^stageFrom[i], blended over stageBlend decades) and by how its prime compares with your
   * number (far smaller, somewhat smaller (the top midShare of band A on its log scale), just above (band B), far above
   * (band C)), not by its prime's value. Its prime and how it is judged are unchanged. Off (Classic, these defaults): the
   * class by the prime's value, as before, and a seeded run exactly as before.
   */
  stages: false,
  stageFrom: [3, 5, 7] as [number, number, number],
  stageBlend: 0.5,
  midShare: 0.25,
  /**
   * Big variety below 200 (Ed, 2026-12-08, question 522): on top of the usual row, now and then one extra obstacle
   * from the big tiers, bigVarietyMin to bigVarietyMax (67 to 199: heavy industry, war machines, titans), picked on a
   * log scale within that range. The chance a row gets one is bigVarietyShare (6%) times the row's ordinary
   * obstacles at 2, falling linearly in log n to nothing at bigVarietyUntil (see `bigVarietyRate`), times
   * bigVariety: 0 = off (a seeded run exactly as before), 1 = as Ed asked, more for review (?variety=often is 5).
   * Never in the first bigVarietyFromRow rows (about 15 s of riding), and only where the row still leaves an open
   * run of lanes as wide as the formation. Drawn from its own random numbers.
   */
  bigVariety: 1,
  bigVarietyShare: 0.06,
  /** (200, stretched up the log scale with the ladder, as twoLaneByNumber: 2 · 100^1.115 ≈ 340 since hyperspace is at ten billion; 980 at a trillion) */
  bigVarietyUntil: 340,
  bigVarietyMin: 67,
  bigVarietyMax: 199,
  bigVarietyFromRow: 6,

  /**
   * Speed follows the number you are on, on a log scale, with no cap (Ed, 2026-12-06; it used to
   * build with time, 28 to 65 m/s over about a minute): the bikes aim for
   * startSpeed + k ln(n / 2), where k makes the number fullSpeedAt ride at fullSpeed. So 2 rides at
   * 28 m/s, 30 at about 44, 360 at 59, 1,000 at 65 (src/sim/citySpeed.ts).
   * fullSpeed is also where the drawing's speed effects (camera, streaks, music) reach full.
   */
  startSpeed: 28,
  fullSpeed: 65,
  fullSpeedAt: 1000,
  /**
   * The top flattened, a little (Ed, 2026-12-13, question 626: "Flatten the top but only by less than the
   * recommendation (~10%)"; rules 25): the same speed up to speedEaseFrom; above it the speed is multiplied by a share
   * that eases from 1 (no kink) to speedTopFactor, over speedEaseWidth e-folds of the number (a Gaussian in ln n), so
   * 10,000 rides at 76.5 (was 78.7), a million at 96 (106), a billion at 132 (147) and 10^12 at 170 (188), still rising.
   * 1 is the curve as it was (codes made before rules 25). `?topspeed=0.85` tries another factor (no replay code).
   */
  speedTopFactor: 0.9,
  speedEaseFrom: 1000,
  speedEaseWidth: 4,
  /**
   * The bikes ease towards that speed, like a throttle: seconds to close about two thirds of the gap
   * when speeding up (a swipe up, a jump ramp's kick), and more quickly when slowing down (a hit is
   * a jolt; slowing never shortens the time to react).
   */
  speedRiseTime: 0.5,
  speedFallTime: 0.3,

  /** seconds to cross one lane (was 0.11 before the slower pace) */
  laneChangeTime: 0.18,
  /**
   * A row just past a merge leaves a lane open that you can reach from the lanes you rode in before it (Ed, 2026-12-10,
   * "Unfair lane block"): mergeReact seconds to see the new lanes, then a lane per laneChangeTime. Off for codes made on
   * rules before 11.
   */
  mergeFair: true,
  mergeReact: 0.4,

  /** distance to the first row of obstacles, metres */
  firstRowDist: 160,
  /** rows are spaced by this much riding time, but never closer than minRowGap */
  rowGapSeconds: 1.8,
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
  /**
   * Riders' speeds, m/s, as [slowest, fastest]: when they appear, when one speeds up, and when one
   * drops back. Scaled with the bikes' speed for the slower pace (they were 7-15, 15-23 and 2-8 at
   * 38 to 95 m/s), so you catch them up at the same rate relative to your own speed.
   */
  riderSpeed: [5, 11] as [number, number],
  riderFastSpeed: [11, 16] as [number, number],
  riderSlowSpeed: [1.5, 6] as [number, number],
  /** a rider never rides faster than this many m/s below you; after a wipeout they ride on at riderAfterCrash */
  riderBelow: 4.5,
  riderAfterCrash: 21,
  /** riders only make decisions within this distance ahead of you, metres */
  riderActiveRange: 220,
  /**
   * Moving traffic (Ed, 2026-12-10, question 569: "look into it - note that cars don't swing the way that bikes do"):
   * this share of the car class's obstacles (17 and 19, with the size classes) are running cars, chosen by a hash of the
   * seed, row and lane (no random number drawn). They use the riders' machinery (travel your way more slowly, speed up,
   * drop back, change lane after indicating, from ridersFromRow, deciding within riderActiveRange, never faster than
   * riderBelow under you) with their own numbers and their own random numbers (`SimState.trafficRng`), keeping the
   * car's prime and hit-box. 0 = off: a seeded run exactly as before.
   */
  carTraffic: 0.5,
  /** seconds a car indicates before it starts across, and how long the move takes (a rider's: 0.7 and 0.4) */
  trafficSignalTime: 1.0,
  trafficLaneChangeTime: 0.7,
  /** cars' speeds, m/s, [slowest, fastest]: when they appear, when one speeds up, when one drops back (brake lights) */
  trafficSpeed: [6, 12] as [number, number],
  trafficFastSpeed: [12, 16] as [number, number],
  trafficSlowSpeed: [3, 7] as [number, number],
  /** after a wipeout, cars drive on at this */
  trafficAfterCrash: 16,
  /**
   * The fairness margin: a car never starts moving into a lane one of your bikes is in (or moving to) while the clear
   * road between your front wheels and its tail is less than this many seconds of riding at your speed (or it is
   * alongside you). Checked again when the indicating ends and the move would start; if it fails then, the change is called off.
   */
  trafficFairTime: 1.0,
  /** metres of clear road a car keeps to anything ahead in its lane: it slows to stop short of a still thing, or to follow a moving one */
  trafficFollowGap: 4,
  /**
   * An enemy rider or a running car never shuts the last lane through (Ed, 2026-12-10, "Another unfair placement": seed
   * 51996, a 7 swerved out from behind a 67 truck into the only other lane of a two-lane branch and rode up to 4 m short
   * of the truck's row, so a pack of 2s met both lanes shut at once). Where everything else ahead shuts every other lane
   * of its road, it does not steer into the lane left open within `riderWayTime` seconds of your riding (plus the
   * things' and your bike's lengths) of that place, nor ride up that close to it in that lane: it brakes behind what it
   * meant to swerve round, or holds back. Off for codes made on rules before 14.
   */
  riderKeepsWay: true,
  riderWayTime: 0.5,
  /**
   * ...judging a mech's foot as it will be when you meet it (Ed, 2026-12-10, "Unfair": seed 4753, a 29 rode up the one
   * lane a stomp was about to leave open, then stopped in it when the foot came down, so a lone 22 met every lane shut):
   * a stomp to come counts as shut and a lift to come as open. Off for codes made before rules 18.
   */
  wayFeet: true,
  /**
   * The one fairness check (Ed, 2026-12-10, question 598): every placement and every rider's or car's decision asks
   * whether the road around it can still be got through, from any lane the bikes could be in a row's gap and a bit
   * before it, riding as the rules move them (src/sim/passable.ts, sim.ts `passable`). Things are padded along the road
   * by `passPad` seconds of riding either side; a lane coming onto the road, or one a lifting foot will open, can be
   * counted on from mergeReact seconds after it appears or lifts. Smash walls and mixed rows are left out (they come when
   * due: Ed, 2026-12-08), and markets (Ed, question 599), and so is the critical strip (hyperspace has its own rules). Where it is on, it stands in for
   * mergeFair, the open-lane rule of a row beside a cone column, liftFair, and the last-lane rule for riders and cars
   * (riderKeepsWay, wayFeet), which stay as they were for older codes. Off for codes made before rules 20.
   */
  passable: true,
  passPad: 0.15,
  /**
   * A row with a long vehicle across lanes keeps the `wideOpen` lanes it left open (the register's wideVehicles seed 5
   * row 80: a fighting pair placed after it took one): pieces placed later in the row (fighting pairs, standing two-lane
   * mechs, giant mechs) never take a lane where that would leave fewer. A stomp still may (its own rule). Off for codes
   * made before rules 20.
   */
  wideKeepsOpen: true,
  /**
   * Columns (Ed, 2026-12-10: "A fun occasional setpiece would be a column of cones; it would be fun to plow through
   * them"; then "It would be nice to also occasionally have columns of cars/buses (traffic jams) as well. And columns of
   * tanks too (tank platoon). They can be 2s; no 1s in this game"): now and then a long column runs down one lane, or two
   * side by side, for a bike to plough through one after another: close-set traffic cones, a traffic jam (cars, vans and
   * buses nose to tail; `columnJamShare` of columns) or a tank platoon (`columnPlatoonShare`). Cones carry 2; a jam's and a
   * platoon's pieces their class's own primes (Ed, question 592: "real walls you steer round or smash only if your bike is
   * bigger"); smashing changes nothing. For fairness a column counts as shutting its lanes:
   * the rows alongside always leave another lane open. Rare: one every `coneEvery` seconds of play on average (0: none;
   * the options panel's "columns", in minutes), only in the city, never across a fork's split or a merge, a jump ramp's
   * clear stretch, an open drawbridge, hyperspace or the clear road after a respawn (sim.ts, planCones). Off for codes
   * made on rules before 15. The rules' own default is none, so the tests' seeded runs are as before; the game sets it
   * from its options (src/obstacleMix.ts, cones: 3 minutes, so 180).
   */
  coneEvery: 0,
  /** cones in a column (each lane of a pair has this many) */
  coneCount: 32,
  /** cones a second the bikes plough through at the speed the column is planned for (the cones are spaced to it), and the closest they stand, metres */
  coneHitRate: 8,
  coneMinGap: 2.8,
  /** the share of columns that run two lanes side by side (on a road of four lanes or more) */
  coneTwinShare: 0.35,
  /** the share of columns that are traffic jams, and tank platoons (the rest are cones) */
  columnJamShare: 0.3,
  columnPlatoonShare: 0.2,
  /** vehicles or tanks in a lane of a jam or platoon, and the metres between one and the next */
  columnVehicles: 14,
  columnBumper: 1.5,
  /**
   * Markets (Ed, 2026-12-10, question 597: "I saw there's a market stall in obstacles; we should make it an actual
   * market; appears on the bottom level only, quite rare, rectangular arrangements of stalls with 1 or 2 width columns,
   * all 2s, no motion stall, appropriate sound, continuing into the side scenery, lit with little colourful lights"; no
   * freeze on a hit, "as markets aren't solid and so you can plough through them"; no people; any stage; "It should go
   * right across the street, with multiple blocks, and left-right gaps as well (an irregular grid)"; "it's a size check,
   * like a row - you can make it in irregular rows and blocks with empty lanes, little squares, etc, no need to have
   * gaps"): now and then an irregular field of stall blocks across the whole road on its bottom level, rows `marketPitch`
   * metres apart, every row leaving a lane open as any row does (sim.ts, marketGrid). Every stall carries 2: a bike above
   * 2 ploughs through, a 2 steers for the open lanes. One due every `marketEvery` seconds of play on average (0: none;
   * the options panel's "markets, due every", in minutes; the game's 3 minutes, so 180); a market due waits for a row on
   * the bottom level whose road will take it, so in play one comes about every 7 to 9 minutes. Never on a flyover or a
   * bridge, nor across a fork's split or a merge, a ramp's clear stretches, a drawbridge, hyperspace, the clear road after
   * a respawn or a column; riders and running cars stop short of it, and no row stands over it (sim.ts, planMarket). Off
   * for codes made on rules before 17. The rules' own default is none.
   */
  marketEvery: 0,
  marketPitch: 4,

  /** a bike's own collision box: half length, metres, and half width, metres on a 2.4 m lane (it scales with the lane: HIT_LANE in sim.ts) */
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
  /**
   * seconds a jumping bike is in the air, out of reach of anything in the road. 1.5 (Ed, 2026-12-06:
   * "air time can be longer - prioritise the jump being cool"; it was 0.8): room for a big arc and a
   * double flip.
   */
  rampAirTime: 1.5,
  /** metres of the ramp's own lane kept clear of obstacles before and after it (after it, at least: see rampLandingClear) */
  rampClear: 40,
  /**
   * After a ramp its lane is kept clear for the whole flight, not just rampClear (Ed, 2026-12-07): the
   * air time plus this many seconds of riding, at the speed a jumper would fly (rampClearAfter). 0 with
   * rampClear alone is the old fixed stretch.
   */
  rampLandingClear: 0.5,
  /**
   * No obstacles on a ramp's run-up (Ed, 2026-12-07): 1 keeps the ramp's lane clear for its whole run-up,
   * the chevrons painted before it (2.5 s of riding at the speed when the ramp is stood, 100 to 200 m,
   * src/sim/rampRunup.ts), and the rules fix the run-up's length so the paint matches; no smash wall stands
   * on it or within rampClear of its far end (and never within wallRampClear of the ramp); the run-up never reaches back into a fork's no-ramp
   * stretch. 0 is the old rampClear (40 m) alone, the drawing fixing the length as before: a seeded run is
   * then exactly as before.
   */
  rampRunupClear: 1,
  /** no ramp this many metres before a fork, nor from the fork to this far past its merge */
  rampForkClear: 250,
  rampMergeClear: 120,

  /**
   * Smash walls (Ed, 2026-12-06): now and then a row fills every lane with one small prime. Only a
   * formation whose every bike is bigger than that prime breaks it cleanly. Switch them off
   * altogether (a seeded run is then exactly as before walls), or set when they come, in rows:
   * the first no earlier than wallFirstRow (plus up to wallFirstSpread more), then every
   * wallGapMin to wallGapMax rows. Rows are 1.8 s apart: the first wall after 30 to 50 s, then
   * one every 36 to 54 s.
   */
  smashWalls: true,
  /**
   * Obstacle variety (Ed, 2026-12-06). `sizeClasses`: each prime belongs to a size class that sets its
   * hit-box (2 to 11 as before, cars from 17, vans 23 to 31, large 37 to 61, huge from 67; see
   * src/sim/sizeClasses.ts). `twoLane`: two neighbouring blocked lanes of a row, of one class, become
   * one piece `twoLaneChance` of the time (each column keeps its own prime); on the log scale of levels (the
   * default) the chance follows the number instead, `twoLaneByNumber` (see `twoLaneChanceAt`). `mixedWalls`: about
   * `mixedWallShare` of smash walls are big pieces round a gate of one or two lanes that carries the
   * wall's prime, the big lanes carrying ordinary primes. All three off: a seeded run is exactly as before.
   */
  sizeClasses: true,
  twoLane: true,
  twoLaneChance: 0.35,
  /**
   * Two-lane pieces on the log scale (Ed, 2026-12-07, question 478: "raise their chance so two-lane pieces come
   * about as often as before"). Same-class neighbours are rarer on the log scale than by place among the primes
   * (which paired spire with spire), so the chance is raised to bring the rate per minute back to the old one:
   * [number, chance] points, eased between on a log scale of the number, held beyond both ends. From about 1,000
   * to 10,000 even every same-class pair joined falls short of the old rate (about 75%, 70% and 87% of it at 1,000,
   * 3,000 and 10,000).
   *
   * Stretched evenly up the log scale with hyperspace (Ed, 2026-12-10: the whole ladder of number-keyed obstacle
   * thresholds re-spaced evenly from 2 to where hyperspace begins, as the bike eras are): each point n of the old
   * ladder (20, 100, 300, 1,000, 30,000, 10^5, 10^6, 10^7, 10^8, 10^9) moved to 2 · (n / 2)^k, k = log(5 · 10^9) /
   * log(5 · 10^8) ≈ 1.115, rounded to three figures; so 10^9 is now 10^10, where hyperspace begins (question 568;
   * at a trillion, TRILLION_RULES, k was 1.345). (The rate per minute at a given number is no longer matched to the
   * old one: the ladder's shape is kept, spread over more numbers.)
   */
  twoLaneByNumber: [[26.1, 0.35], [157, 0.6], [534, 0.55], [2040, 1], [90600, 1], [347000, 0.9], [4.52e6, 0.7], [5.89e7, 0.7], [7.67e8, 0.58], [1e10, 0.5]] as [number, number][],
  mixedWalls: true,
  mixedWallShare: 0.25,
  /**
   * Mixed smash rows (Ed, 2026-12-08, question 483): a smash wall that is not a gate wall is, about
   * `mixedRowShare` of the time, a **mixed row** instead: every lane its own small prime, 2, 3 and 5 all
   * present (so a pack of 3s finds a 2, a 5 or bigger breaks anything, a power of two must reshape first).
   * Fair as walls are: placed only where a formation within wallMaxSwipes swipes, in lanes it can reach in
   * time, breaks every lane it meets; otherwise the wall stays a one-prime wall and the mixed row is owed.
   * From the `mixedRowFrom`-th wall on (counting from 0: the first walls teach the one-prime wall).
   * Always 2, 3 and 5, at any number (Ed, 2026-12-08, question 484: no 7s).
   * Off: a seeded run is exactly as before.
   */
  mixedRows: true,
  mixedRowShare: 0.5,
  mixedRowFrom: 2,
  /**
   * The big machines (Ed, 2026-12-06 and 07; with sizeClasses). Heavy industry from 67 to 97: each thing of
   * those primes is a machine `industryShare` of the time (decided by hash), otherwise the huge ladder's
   * thing as before. War machines from 101 to 139 and titans from 149 to 199, where spires used to stand
   * (spires from 200). A titan becomes a three-lane titan `threeLaneChance` of the time (Ed: 60%) when it can:
   * on a road of at least `threeLaneMinRoad` lanes, its neighbours either side blocked or open, an open one
   * taken only if its row still leaves `threeLaneOpen` lanes open on that road (Ed: two, one more than every
   * row leaves; 0 = never take an open lane). Its outer lanes take the titan primes either side of its own.
   * Off: a seeded run is exactly as before.
   */
  bigMachines: true,
  industryShare: 0.8,
  threeLaneChance: 0.6,
  threeLaneMinRoad: 5,
  threeLaneOpen: 2,
  /**
   * Mechs that stomp a foot down or lift one as you approach (Ed, 2026-12-10, question 564: "two-lane mechs that stomp
   * one of their feet into one of the lanes as you approach", and "the opposite; mechs with two feet on the ground and
   * one of their feet lifts as you approach"). Heavy industry (67 to 97) and titans (149 to 199) only.
   * - `mechStomp`: the chance (by hash) that a one-lane mech with an open lane beside it, on a steady stretch, holds a
   *   foot raised over that lane: open until the riders are `footLead` seconds away, then stomped down, a two-lane piece
   *   whose new lane has its own prime of the class. Only if the row still leaves a lane open with it down.
   * - `mechLift`: the chance (by hash) that a two-lane mech piece lifts one of its feet `footLead` seconds ahead: that lane
   *   stops being an obstacle (lifting only opens a lane, so the row stays fair).
   * The foot moves `footLead` seconds ahead at the bikes' speed, but never further than `footReach` of the distance
   * things appear at (`spawnAhead`), so it is always seen first. 0 for both: a seeded run is exactly as before.
   */
  mechStomp: 0.6,
  mechLift: 0.6,
  /**
   * Fighting pairs placed on purpose (Ed, 2026-12-10: "we can just place scenes or one, two, rarely three mechs
   * fighting"; src/render/duels.ts draws the fight): the chance (by hash, never the dice) that a lone one-lane big machine
   * (heavy industry, war machines, titans, colossi) is given an opponent of its own class two lanes away in its row, the lane
   * between left as it was, and now and then (`duelThree` of those) a second on its other side. Only where the row
   * keeps an open run as wide as the formation (as wide as it had), on a steady stretch, clear of ramps, a respawn's clear
   * road, an open drawbridge, a fork's divide and hyperspace. The pair are drawn as live mechs or tanks fighting each
   * other. 0: a seeded run exactly as before.
   */
  duelPairs: 0.35,
  duelThree: 0.15,
  /**
   * Where a fighting pair stands (Ed, 2026-12-13: "I noticed there were lots of tanks two lanes apart. fighting pairs can
   * be down the road from each other, and/or one is standing off the side of the road"; rules 28): of the pairs, by hash,
   * `duelDown` have the opponent down the road (one to three lanes across, 30 to 70 m nearer the riders, where it fits and
   * the road can be got through), `duelBeside` have none on the road (the drawing stands one at the roadside, firing
   * across: `Obstacle.duelBeside`), and the rest stand side by side two lanes apart in the row, as before. 0 and 0 for codes
   * made before rules 28.
   */
  duelDown: 0.45,
  duelBeside: 0.35,
  /**
   * A lifting foot counts as an open lane (Ed, 2026-12-10, to the mech builder: "a lift counts as an open lane, so lifting
   * mechs may fill a road that just fits them (2 on 2, 4 on 4) if the lift is fair"): where a stomp would leave its road
   * no open lane (or too narrow a run for the formation), the mech still takes that lane, its foot planted there and
   * lifting `footLead` seconds ahead instead. False: as before (rules 3 to 9).
   */
  liftOpens: true,
  /**
   * Giant mechs, the fortress class (Ed, 2026-12-10, question 567 and his mech rulings to the builder: "five-lane mechs
   * with two-lane feet either side and the middle open; three-lane mechs with one-lane feet either side and the middle
   * open; every foot stays, lifts or stomps", and the four-lane ones on two two-lane feet): this share of the colossi
   * (211 up; decided by hash, no random number drawn) becomes a walking platform across five, four or three lanes (a third
   * each wanted, Ed: "a variety between the different kinds"; narrower where the wanted one does not fit), a
   * foot either side, each foot staying, stomping down or lifting as the bikes come (as `mechStomp`, `mechLift`). Each
   * lane under a foot is its own obstacle with its own prime of the colossi; the middle of a three- or five-lane one is
   * open (nothing under it, no enemy rider steering into it near it). Only where the road keeps a lane open at the moment
   * the bikes meet it (a lifted foot's lanes counting open, `liftOpens`) and an open run as wide as the formation where
   * it had one; never across a fork's split or within 60 m before one, where the lanes change within its reach, near
   * hyperspace, on a drawbridge, nor any of it in a jump ramp's clear stretch or the clear road after a respawn.
   * 0: none, and a seeded run is exactly as before (rules 9 and older).
   */
  mechGiants: 0.12,
  /**
   * Bigger mechs lower (Ed, 2026-12-13, question 628: "Bring them lower"; rules 24): this share (by hash) of the lone
   * titans (149 to 199) and war machines (101 to 139) become a giant mech across four lanes (two two-lane feet) or
   * three (a foot either side, the middle open), half each wanted, as the colossi's giants are made (giantUp): its lanes
   * of its own class, each foot staying, stomping or lifting, drawn as the giant of its lanes at 20 or 15 m. 0 for codes made
   * before rules 25.
   */
  mechGiantsLow: 0.15,
  /**
   * A giant always keeps one foot down (Ed, 2026-12-14, question 642: a giant never lifts both feet; rules 29): where its
   * dice give both feet lifting, one lifts and the other stands, which one by the same dice (no random number drawn), its
   * lane shut as a standing foot's. False: both may lift, nothing of it on the road (rules 28 and older).
   */
  giantOneFootDown: true,
  /**
   * More lifts (Ed, 2026-12-13, question 629: "More lifts only"; rules 24): this share (by hash) of the walkers' moving
   * feet (footUp) plant the foot in the lane beside them and lift it as you come (that lane solid until then, open when
   * you meet it) instead of holding it over the lane and stomping, where the road can be got through so; the rest
   * stomp, as before. 0 for codes made before rules 25 (a lift only where a stomp would leave the road too narrow).
   */
  mechLiftShare: 0.5,
  /**
   * Walking mechs (Ed, 2026-12-10: "With the stomping machines I was thinking it would be more like a mech walking
   * towards or away from you, and the stomping is their walking cycle"; "We choose which lanes are open or closed in
   * advance, then the mech walk is timed so the lane is open or closed when you get there. Some are just standing.
   * They walk towards or away, but they walk pretty slowly"): this share of the two-lane mech pieces (heavy industry and
   * titans: the siege mechs, a foot moving or not; decided by hash) walks toward you or away, `mechWalkSpeed` metres a
   * second, its obstacles moving in the rules as it does, until the riders are within its foot's distance (footDistance),
   * where it halts for good as its foot makes its last move; never more than `mechWalkReach` metres in all. Its lanes,
   * and whether a foot's lane is open when you get there, are decided in advance as before. Placed only where every
   * fairness rule holds over the whole stretch it can walk (sim.ts walkUp). 0: none, and a seeded run is as before.
   */
  mechWalk: 0.5,
  /**
   * The share of the standing stomping and lifting mechs (those that do not walk) which keep their moving foot and
   * its spinning beacons (Ed, 2026-12-10: "Make the previous stomping and lifting machines much less common", "No, I
   * mean just the previous machine with the spinning light on it"; rules 13): a fifth. The rest stand as plain mechs,
   * no foot moving. Walking mechs are unchanged. 1: every one, as before rules 13. Since rules 19 none (Ed, 2026-12-10:
   * "Original stomping machine with spinning light: remove this from the roster"): only a walker has a moving foot and
   * beacons; codes made on rules 13 to 18 play back with 0.2.
   */
  mechStandFoot: 0,
  /**
   * The share of lone one-lane heavy-industry machines and titans that stand over two lanes (mechPairUp; Ed, 2026-12-10,
   * question 595), by hash; 0 for codes made before rules 16.
   */
  mechPairs: 0.75,
  /**
   * Every mech spans two to five lanes (Ed, 2026-12-12, questions 607 and 608; rules 22): no mech is drawn in one lane
   * (a one-lane piece is drawn as its class's other things: vehicles, machines, tanks); a standing two-lane mech
   * (mechPairUp) is always drawn as a mech, and stands among the war machines and colossi too; a three-lane mech is an
   * arch (mechArches), its middle lane open. False for codes made before rules 22.
   */
  mechLanes: true,
  /**
   * With mechLanes, the share of the three-lane titans that are not arches (titanArches) that become three-lane mechs,
   * by hash: arches, a foot in each outer lane and the middle lane open, drawn as mechs. 0.27 is the share of the
   * three-lane titans drawn as mechs before (the siege mech and the stilt lander, 2 of 7.5 by weight).
   */
  mechArches: 0.27,
  mechWalkSpeed: 2,
  mechWalkReach: 20,
  footLead: 1.5,
  footReach: 0.7,
  /**
   * Long vehicles across three or four lanes (Ed, 2026-12-10, through the coordinator: "and long vehicles can also be
   * across three or more lanes if they are long / at different angles"; a rules change he asked for): a thing of the
   * large classes (37 to 61) becomes one long vehicle across its lane and its neighbours this share of the time when it
   * can (decided by hash, no random number drawn), across four lanes `wideFour` of those times (the heavy class, 47 to
   * 61, only), else three; an open lane taken only if its row still leaves `wideOpen` lanes open on that road (sim.ts,
   * wideUp). 0: none, and a seeded run is exactly as before. `?longwreck=often` makes it every time it can.
   */
  wideVehicles: 0.3,
  /**
   * Long vehicles on a diagonal across two lanes (Ed, 2026-12-10, question 566: "why would you shrink a vehicle? if they
   * want to fit on two lanes, they can sit on a diagonal"): this share of the pairs of the large classes (37 to 61; decided
   * by hash) is one long vehicle at its full size lying on a shallow diagonal across both lanes, each lane at its own
   * distance where the vehicle crosses it (diagonal.ts); the rest stay level pieces (tanks, armoured cars, a jackknifed
   * lorry...). The vehicles across three or four lanes always lie so. 0: none, and a seeded run is exactly as before.
   */
  diagonalPairs: 0.5,
  wideFour: 0.4,
  wideOpen: 2,
  /**
   * Titan arches (Ed, 2026-12-08, question 490, a rules change he asked for): this share of three-lane titans
   * (decided by hash, apart from the three-lane decision, so no random number is drawn) is an archway over its
   * middle lane: that lane is open (nothing of the titan in it, nothing else placed under it, no enemy rider
   * steering into it near the titan), its outer lanes are hit-boxes of their own that no longer reach toward
   * the middle. 0: every three-lane titan solid, and a seeded run is exactly as before.
   */
  titanArches: 1 / 3,
  /**
   * Vehicles in the huge band (Ed, 2026-12-08, question 491): from 211 up, this share of things (decided by hash, no
   * random number drawn) is a colossus, a heavy vehicle or machine on the titans' box (mechs, tanks,
   * war machines, titans and the huge band's own: launch crawler, radar crawler), the rest a
   * spire. Since Ed, 2026-12-08 ("ditch the spires and just use the other big things - it just doesn't make sense for
   * permanent structures to be on roads"), every one: 1, no spires. A colossus counts its whole length like every
   * machine; two neighbours of the huge band pair as one colossus across both lanes. 0.65 was two in three (spires
   * about a third of the big things); 0: spires all the way up, and a seeded run is exactly as before them.
   */
  hugeVehicles: 1,
  wallFirstRow: 15,
  wallFirstSpread: 10,
  wallGapMin: 20,
  wallGapMax: 30,
  /**
   * The wall fairness rule, removed (Ed, 2026-12-08, a rules change he asked for: "The fairness rule only places
   * walls that some move within three swipes can clear — let's remove this rule"). Off (the default), a smash wall
   * is placed when it falls due, of the prime its schedule draws (2s, then 2s or 3s, then 2s, 3s or 5s), whatever
   * the formation can clear, and a gate wall whenever one is owed. On, the old rule: a wall only if the formation
   * breaks it or a score within wallMaxSwipes swipes does in time (wallReactTime to see it), a smaller prime tried
   * if not, and a gate only if a formation that fits through it does; a seeded run is then exactly as before.
   */
  wallFairness: false,
  /** with wallFairness, a wall is only placed if a score this many swipes away (or fewer) breaks it cleanly */
  wallMaxSwipes: 3,
  /** with wallFairness, seconds to see a wall and start swiping, on top of the swipes themselves */
  wallReactTime: 2,
  /** no wall this many metres before a fork, nor from the fork to this far past its merge */
  wallForkClear: 200,
  wallMergeClear: 150,
  /** no wall this close to a jump ramp, before it or after it, metres */
  wallRampClear: 120,

  /**
   * Open drawbridges (Ed, 2026-12-07): one river crossing in six is an open drawbridge whose bikes leap the
   * gap over an invisible hump of road (drawing only; in the rules the road stays continuous). Nothing is
   * placed on its bascule or within a margin of it (src/sim/crossings.ts, drawbridgeClear): no obstacle,
   * wall, ramp (nor its run-up or landing) or machine. Off: no drawbridges, and a seeded run is exactly as before.
   * `bridgeKind` (?bridge=) makes every crossing that kind ('' = chosen per crossing).
   */
  drawbridges: true,
  /**
   * An open drawbridge sized to the bikes' speed when it is placed (Ed, 2026-12-13; rules 27; crossings.ts LEAP): a true
   * parabola under real gravity, the air time `bridgeAirSlow` seconds at 30 m/s rising to `bridgeAirFast` at 145 (by the
   * log of the speed), the leaves raised to the angle that gives it and the tips that leap apart, the crossing as long
   * as the bascule needs. Off: the fixed bridge of before (56 m at 15°), and a seeded run is as it was.
   */
  bridgeLeap: true,
  bridgeAirSlow: 1.6,
  bridgeAirFast: 3.0,
  bridgeKind: '' as string,

  /**
   * A wipeout no longer ends the game (Ed, 2026-12-06): one long run. After a wipeout the bikes' point
   * of view scrubs speed like the sliding wreck does (crashDecel plus crashDrag times the speed, m/s per
   * second, the wreck's own friction, so the camera stays with it at any speed); respawnDelay seconds
   * of game time later (2 s, Ed 2026-12-06; the slow motion of the wipeout shot stretches that to about 3 s on screen)
   * a new lone 2 rides in and leaps over the wreck, in the air (out of reach) for leapTime seconds.
   * The road ahead is kept clear for respawnClear seconds of riding at the starting speed after the
   * landing. The score (the peak) is kept.
   */
  /**
   * Hyperspace (Ed, 2026-12-07; his name for it): past ten billion (Ed, 2026-12-10, question 568: "we should move the
   * threshold until this doesn't happen anymore", the ending set off by a city ramp; it was a trillion for a few hours
   * that day, and a billion before, the drop back 500 million) the city goes out and the road becomes the critical
   * strip. When the number reaches `hyperspaceEnter` the strip's start is placed `hyperspaceAhead` metres down the road
   * (beyond anything that can be seen; anything placed before it stays as it is); when it falls below
   * `hyperspaceLeave` its end is placed `hyperspaceEndSeconds` of riding on (never under `hyperspaceEndMin`), at least `hyperspaceMinLength` after the start. A wipeout ends it
   * where the bikes crashed: the new 2 rides in the city. A new strip starts at least `hyperspaceCityGap` after the
   * last one ended. In the strip: every obstacle is a pole (no number, unsmashable: riding into one is a hit),
   * each row leaves open a run of lanes as wide as the formation, there are no smash walls and no enemy
   * riders, and jump ramps and forks go on as ever. Off: a seeded run is exactly as before.
   */
  hyperspace: true,
  hyperspaceEnter: 1e10,
  hyperspaceLeave: 5e9,
  /**
   * Hyperspace's own speed (Ed, 2026-12-11: "rebase the speed, so the start of hyperspace is actually quite slow ... and
   * then it gets faster as you get towards the end"): from hyperspaceEnter to MAX_SCORE the speed runs from
   * `hyperspaceSpeedEntry` to `hyperspaceSpeedFinal` by progress on the log scale, the same share per doubling
   * (`hyperspaceSpeedShape` 0) or straight in log n (1); a strip the number has fallen back below its start rides at the
   * entry speed. A change of more than HYPERSPACE_EASE_OVER m/s (entering, dropping out) eases over
   * `hyperspaceSpeedEase` seconds. Off: as before (the game switches it on while it is tried).
   */
  hyperspaceSpeed: false,
  hyperspaceSpeedEntry: 120,
  hyperspaceSpeedFinal: 270,
  hyperspaceSpeedShape: 0,
  hyperspaceSpeedEase: 3,
  /** the puzzle field's poles (the rows' own, the zeros', the one at a narrow formation); off while the speed is tuned (Ed, 2026-12-11) */
  puzzlePolesOn: true,
  /**
   * Hyperspace as forks and arches (Ed, 2026-12-11: "We have the normal ribbon as before. It splits and joins like the city
   * road"; "there are arches across several lanes. If you have bikers at the end of each arch, it lights up, and you get
   * the bonus when you go through it"; "Arches line up with splits to stop you from being too wide, so you have to be
   * exact"): the road forks and merges in the strip as in the city (no level changes), up to archMaxLanes lanes; at each
   * fork an arch (a shape row, Ramp.arch) stands over the wider branch's mouth, paying +1 to every bike that fills it
   * exactly; no other ring rows, and the strip's poles scattered as before the puzzle field, never in an arch's lanes
   * for archClearSeconds of riding after it. Off: hyperspace as it was.
   * The strip is one flat floor, every road on it only its lane dots (hyperspace.ts). Its entry is calm (the quiet start:
   * no split or pole, the road growing a lane at a time at its edges to archMaxLanes) and so is its exit (the last
   * archExitCalmSeconds: no split, merge, arch or pole, the lanes the road has outside the city's corridor closing a
   * lane at a time from its edges, closeForExit). Between them it is splits and merges taking turns: a merge comes
   * archMergeMin to archMergeMax metres after each split, from either side, and the corridor (the city's width, as ever)
   * is moved to lie round the road each time a split is taken (sim.ts rebaseCorridor), so the city is built round
   * wherever the road leaves the strip.
   */
  hyperspaceArches: false,
  /**
   * The crystal trees' trial's autopilot (?autopilot, or its panel; Ed, 2026-12-12: "an autopilot so I can adjust them
   * without having to steer at the same time"): every bike smashes whatever it meets, so the ride goes on untouched. A
   * look-only aid, off in play; a run with it on keeps no replay code.
   */
  noHits: false,
  /** the most lanes a merge makes in the strip with arches (Ed: "increase the max lane number slightly because the numbers are bigger") */
  // (9, the city's most, again: Ed, 2026-12-12, "It's almost impossible for players to fill arches that are 7, 8, or 9
  // wide"; it was 11 from 2026-12-11, when the widest arch was 9 lanes; it is 7 now)
  archMaxLanes: 9,
  /** metres before a fork's divide its arch stands, so it is passed before the branch is taken */
  archBefore: 4,
  /** seconds of riding after an arch kept clear of poles in its lanes (Ed: "if you fill an archway you shouldn't crash before you have time to change") */
  archClearSeconds: 1.5,
  /** and before it, so the way into it is clear to line up */
  archClearBeforeSeconds: 0.5,
  /** the scattered poles' density in the strip with arches, as a share of hyperspace's even density */
  archPoleShare: 0.2,
  /** seconds of riding before the strip's end kept calm with arches: no poles, and no fork reaching into it (Ed, 2026-12-11: "Make the entry and exit calm") */
  archExitCalmSeconds: 4,
  /**
   * Metres before a strip's start from which, with arches, nothing of the city's stands in the bikes' way (Ed,
   * 2026-12-12: "City obstacles should [not] appear after going into hyperspace; if they've already been drawn, fade
   * them out and make them not collide with you"): the ribbon is drawn from this far before the start (hyperspace.ts
   * THIN_IN), so that is where hyperspace begins to the eye. What is there is a ghost (Obstacle.ghost).
   */
  archEntryClear: 320,
  /**
   * With arches, how wide the strip's road is after each merge, least and most (Ed, 2026-12-12: "always 7-9 lanes after
   * a merge, and we don't let 2 or 3 width arches appear"): an arch stands over the wider half of a split, so on a road
   * of 7 to 9 lanes it is 4 to 7 lanes.
   */
  archMergeTo: [7, 9] as [number, number],
  /**
   * The strip's poles with arches, a snake (sim.ts snakePoles; Ed, 2026-12-12): poles to each turn of the wave from
   * side to side and back, least and most ("about 6 or 7 poles approx equally placed on each cycle"; times
   * archPoleShare over 0.2); turns of the wave a second, least and most (a turn every 8 to 20 s; half as fast
   * as first set, so half the poles a second: Ed, 2026-12-12, "Halve the pole frequency"); and the metres of
   * road over which each drifts from one to the other and back (times 2π: about 14 and 23 km).
   */
  archSnakePoles: [6, 7] as [number, number],
  archSnakeHz: [0.05, 0.125] as [number, number],
  archSnakeDrift: [2300, 3700] as [number, number],
  /**
   * With arches, the transition from the mountains to the starfield (Ed, 2026-12-12: "a more defined transition between
   * mountains and starfield, like we have in the city between synthwave and liquid ... The transition happens at a set
   * number partway through hyperspace"): below it the snake's crystal trees change towards their slim, one-lane look,
   * which they keep past it (Ed, 2026-12-12: "Actually we should just use trees past the transition instead of poles");
   * the mountains give way to the Dirichlet dots at it. A knob on the ?crystals panel for now (Ed's choice);
   * the music marks it too: a lead comes in over hyperspace's music while the number is at or past it (src/audio/starLead.ts).
   */
  starfieldAt: 1e13,
  /** with arches, the snake plants crystal trees (Ed, 2026-12-12); off, the poles it stood before them (the arches' own tests) */
  archTrees: true,
  /**
   * Below the transition, how far the snake swings beyond the road: its half-width as a multiple of the road's, at
   * hyperspace's entry and at the transition, eased between them on the number's scale (Ed: "They're scattered in a sine
   * wave pattern across the whole strip (including outside the lanes). At the start, hardly any of them fall within the
   * lanes. As you go faster, the pattern tightens and more fall in the lanes"). A tree in a lane is a pole to the rules.
   */
  archTreeSwing: [40, 10] as [number, number],
  /** the wave's half-width at the ceiling, eased to from the transition's (Ed, 2026-12-13: "Keep changing: add end knobs") */
  archTreeSwingEnd: 3,
  /**
   * The trees' wave's frequency: turns across and back a second, at hyperspace's entry and at the transition, eased
   * between on the number's scale (Ed, 2026-12-12: "The key parameter is the sine frequency - how often it crosses the
   * ribbon"); past the transition, on towards archTreeHzEnd at the ceiling.
   */
  archTreeHz: [0.0875, 0.5] as [number, number],
  /** the wave's frequency at the ceiling, eased to from the transition's (Ed, 2026-12-13) */
  archTreeHzEnd: 0.9,
  /**
   * Below the transition the snake plants on the beat (Ed, 2026-12-12: "I think we should have trees spawn on the beat,
   * or every other beat. This still gives us control over where they land because we control the curve"): one every
   * `archTreeBeats` beats at `archTreeBpm`, the hyperspace music's tempo (the top of the tempo curve, src/audio/tempo.ts),
   * counted on the rules' clock (SimState.time) and timed to be reached on its beat at the speed then. The music lines
   * its beat up with that clock to land on them.
   */
  /**
   * Below the transition, a tree on the ribbon (Ed, 2026-12-12: "start with trees with thick trunks ... When they
   * intersect with the ribbon, they can be on the outer 1 or 2 lanes. As you go faster, the trunks get thinner and
   * thinner, until the transition to starfield, when the trunks are only one lane wide, and can land anywhere on the
   * ribbon"; "it can start wider, but we choose to place it only covering the outer two lanes"): its trunk's width in
   * lanes at hyperspace's entry and at the transition; and how many lanes in from either edge it may cover at the entry,
   * widening to the whole road by the transition. A trunk wider than that stands overhanging the edge, the rest of it off
   * the ribbon; one the wave would set further in is moved out until it covers no more than that, keeping the beat. Each
   * lane it covers is a pole to the rules.
   */
  archTreeTrunk: [4, 1] as [number, number],
  /**
   * every trunk a whole number of lanes, 1 to 4, the shares of each width sliding with the number (sim.ts trunkLanes;
   * Ed, 2026-12-13: "Quantise trunk widths to 1-4 lanes, getting narrower smoothly up to the starfield transition where
   * they become 1 lane"); rules 26, off for older replay codes (the eased, in-between widths)
   */
  archTreeWhole: true,
  archTreeEdge: 2,
  archTreeBeats: 1,
  archTreeBpm: 167.5,
  /**
   * Metres from one split in the strip to the next, with arches, each gap drawn afresh between these (Ed, 2026-12-12:
   * "I want the frequency to vary. The current distance feels quite long but is okay for the very top of the range. You
   * should only ever see one arch on screen at a time"): the least is further than an arch is first drawn from (640 m,
   * rings.ts RING_SHOW), so the next arch comes into sight only once the last is behind; the most is what every gap
   * was about before (1,800 m).
   */
  archGapMin: 660,
  archGapMax: 1800,
  /**
   * Metres from a split in the strip to the merge after it, with arches (the city's is connectorMin to connectorMax):
   * long enough for the branch not taken to be out of sight (250 m, a true Y) and the merging road to sweep in after
   * (Ed, 2026-12-11); never so long that the road has less than 200 m whole before the next split.
   */
  archMergeMin: 450,
  archMergeMax: 650,
  /**
   * The puzzle field's widths in a known order (Ed, 2026-12-11: "we could make them predictable; e.g. 2 then 3 then 4
   * then 5 then 6? Then you can 'plan'", and "it should only move on when you score, so that you have to change"):
   * every row is placed at the width now due, and the next width is due only once a row of it is scored. null: the
   * widths at random, never one of the last two scored, as before.
   */
  puzzleCycle: null as readonly number[] | null,
  /**
   * No city jump ramp before the strip (Ed, 2026-12-10, question 568): from the moment the strip's start is placed,
   * every jump ramp not yet passed that stands before it is taken away, and none is stood there, so the next jump
   * after the number reaches hyperspaceEnter is a ring row in the strip. With this and hyperspaceEnter no higher than
   * about 1.17e10, the ceiling can never be pushed (nor reached) in the city: a jump multiplies the number by at most
   * n^0.585 (2^k to 3^k), so from below 1.17e10 it lands below 2^53 - 1 (test/cityCeiling.test.ts). Off: older rules.
   */
  hyperspaceClearsRamps: true,
  hyperspaceAhead: 720,
  hyperspaceMinLength: 600,
  /**
   * The end, once the number falls below hyperspaceLeave, is placed this many seconds of riding on at the new number's
   * speed, never under hyperspaceEndMin metres (Ed, 2026-12-07, question 480: in time, not metres; it was placed
   * hyperspaceAhead, 720 m, on, which at a fallen number's 35 m/s took twenty seconds to reach).
   */
  hyperspaceEndSeconds: 5,
  hyperspaceEndMin: 200,
  hyperspaceCityGap: 400,
  /** in hyperspace a merge may widen the road to this many lanes (Ed, 2026-12-07: 13; the city stays at minLanes to maxLanes) */
  hyperspaceMaxLanes: 13,
  /**
   * No forks or merges in hyperspace (Ed, 2026-12-08, question 485): lanes grow and leave at the edges instead, one at a
   * time, every hyperspaceLaneMinGap to hyperspaceLaneMaxGap metres (about every 6 s at a billion, 4.4 s at a trillion; as often as forks and
   * merges changed the width there before: two changes a fork), between hyperspaceMinLanes and hyperspaceMaxLanes.
   * Off: forks and merges as before.
   */
  hyperspaceLanes: true,
  hyperspaceLaneMinGap: 550,
  hyperspaceLaneMaxGap: 1100,
  hyperspaceMinLanes: 5,
  /**
   * Poles scattered, not in rows (Ed, 2026-12-07: "rather than in rows, they should be scattered more evenly"): each
   * row's stretch of road is filled with its poles, each at its own distance, spread evenly, in the lanes outside an
   * open corridor as wide as the formation; where the corridor moves from one stretch to the next, the lanes between
   * the two are kept clear for long enough to slide across (a lane per laneChangeTime, after hyperspaceReact seconds
   * to see it), at the speed the bikes will have there. Off: poles in rows, as first built.
   */
  hyperspaceScatter: true,
  hyperspaceReact: 0.4,
  /** poles in a scattered stretch, as a share of the poles a row would have had: 2.5 gives about the rows' 11 a kilometre at a billion, some being left out where the corridor moves */
  hyperspacePoleDensity: 2.5,
  /** lanes the open corridor may move from one scattered stretch to the next */
  hyperspaceDrift: 2,
  /**
   * Ring rows (Ed, 2026-12-08, question 489: a ramp is "too hard to see at such speed"): in hyperspace each jump ramp is a
   * row of glowing rings standing round its lane instead. Riding through gives every bike in the lane +1, as a ramp's
   * landing does, but with no flight; the lane is kept clear exactly as a ramp's (its run-up before, rampClearAfter after).
   * Whether a ramp is a ring row follows the strip: one standing in it when it is planned, ended or cut short by a wipeout
   * is a ring row, one outside it a ramp. Off: jump ramps in hyperspace, as before.
   */
  hyperspaceRings: true,
  /**
   * Fewer poles, and no empty gaps (Ed, 2026-12-08: "poles should be less dense but not have empty gaps"; a rules change
   * he asked for): two thirds as many (hyperspaceEvenDensity in place of hyperspacePoleDensity), each kept to the middle
   * half of its own equal share of the stretch rather than anywhere in it, and a pole that would stand in the slide
   * between two corridors moved to a lane outside it rather than left out; so the poles come at an even beat, never in
   * clumps with long empty stretches between. Off: as before (a seeded run exactly as it was).
   */
  hyperspaceEvenPoles: true,
  hyperspaceEvenDensity: 0.65,
  /**
   * The number whose speed sets the even poles' beat: as many a kilometre as hyperspaceEvenDensity gives up to that speed,
   * fewer above it so they come no faster in time. A billion, where hyperspace began when it was tuned (it was
   * hyperspaceEnter itself); kept there when hyperspace moved to a trillion (2026-12-10), so the strip's poles are
   * placed exactly as before at every number it now covers (Ed: "try the faster city before we start moving objects").
   */
  hyperspaceEvenAt: 1e9,
  /**
   * The puzzle field (Ed, 2026-12-09; `?puzzle=1`, off by default; docs/HYPERSPACE.md, "The puzzle field"): a field to
   * try the shape puzzle on. In hyperspace each ring row is a shape (circle, triangle, square, pentagon, hexagon: Ramp.sides)
   * spanning 2 to 6 neighbouring lanes (Ramp.span; "circles are two, triangles are three, squares are four, pentagons
   * are five, hexagons are six"), all of them kept clear as a ramp's lane is; the strip is puzzleMinLanes to
   * puzzleMaxLanes wide (widened to the least at its start); poles are puzzlePoleShare as common; ring rows come every
   * puzzleRampMinGap to puzzleRampMaxGap metres. Riding through gives each bike in its lanes the +1, as now (the
   * scoring comes later). Off: a seeded run exactly as before.
   */
  hyperspacePuzzle: false,
  // (10 to 12, then wider: Ed, 2026-12-09, "increase to 16 lanes", after the bots' trials showed a wide formation
  // boxed in by a pole in the middle lane)
  puzzleMinLanes: 14,
  // (20 at first: Ed, 2026-12-09, "Reduce the max lane number to 12"; then "increase to 16 lanes")
  puzzleMaxLanes: 16,
  puzzlePoleShare: 0.1,
  puzzleRampMinGap: 500,
  puzzleRampMaxGap: 900,
  /**
   * Seconds of riding at the start of the strip with no poles and no jump's chevrons (Ed, 2026-12-09: "put a period of 8
   * seconds when you enter hyperspace before there are poles or run-ups to jumps"), at the speed of the number that
   * entered it.
   */
  puzzleQuietSeconds: 8,
  /**
   * What sets off the ending (Ed, 2026-12-08: "If you hit the speed limit ... the game ends"; then, on PR #196, "end the
   * game the first time a rise is refused at the ceiling"): 'pushed', the number reaching the ceiling, MAX_SCORE =
   * 2^53 - 1, or a rise refused at it (a swipe up at 2^53 - 1, or a bike riding over a ramp or ring because its +1 would
   * pass it); 'exact', only reaching it exactly (all but impossible in play). See docs/RULES.md, "The ending".
   */
  provedOn: 'pushed' as 'exact' | 'pushed',

  crashDecel: 16,
  crashDrag: 0.35,
  respawnDelay: 2.0,
  leapTime: 0.9,
  respawnClear: 4,
};

export type Tuning = typeof tuning;

/**
 * The rules as they were with hyperspace at a billion (before 2026-12-10): hyperspace's thresholds and the number-keyed
 * obstacle ladders before they were stretched evenly up the log scale to a trillion. A replay code made then plays back
 * with these (src/replay.ts, olderRules), and the tests that pin older seeded runs use them.
 */
export const BILLION_RULES = {
  hyperspaceEnter: 1e9,
  hyperspaceLeave: 5e8,
  bigVarietyUntil: 200,
  twoLaneByNumber: [[20, 0.35], [100, 0.6], [300, 0.55], [1000, 1], [30000, 1], [1e5, 0.9], [1e6, 0.7], [1e7, 0.7], [1e8, 0.58], [1e9, 0.5]] as [number, number][],
  hyperspaceClearsRamps: false,
};
/**
 * The rules as they were with hyperspace at a trillion (#298, 2026-12-10, for a few hours, until question 568): its
 * thresholds, the obstacle ladders stretched to it, and city ramps still standing before the strip. Replay codes of
 * rules 2 play back with these.
 */
export const TRILLION_RULES = {
  hyperspaceEnter: 1e12,
  hyperspaceLeave: 5e11,
  bigVarietyUntil: 980,
  twoLaneByNumber: [[44, 0.35], [385, 0.6], [1690, 0.55], [8530, 1], [827000, 1], [4.17e6, 0.9], [9.23e7, 0.7], [2.04e9, 0.7], [4.52e10, 0.58], [1e12, 0.5]] as [number, number][],
  hyperspaceClearsRamps: false,
};
/** The obstacle ladders alone as they were (BILLION_RULES without hyperspace's thresholds). */
export const BILLION_LADDERS = { bigVarietyUntil: BILLION_RULES.bigVarietyUntil, twoLaneByNumber: BILLION_RULES.twoLaneByNumber };
