import { describe, expect, it } from 'vitest';
import { decodeReplay, olderRules, olderRulesText, PASS_RULES, Replayer, RULES } from '../src/replay';
import { createState, footDistance, inHyperspace, passBlock, passable, placeObstacle, step, type Intent, type SimState } from '../src/sim/sim';
import { shutAt, type Footprint } from '../src/sim/passable';
import { factorise } from '../src/sim/primes';
import { tuning, type Tuning } from '../src/sim/tuning';
import { CLASSIC, DEFAULT_SET, mixTuning } from '../src/obstacleMix';
import { roadBlock } from './passOracle';

// The one fairness check (tuning.passable; Ed, 2026-12-10, question 598): every placement and every rider's and car's
// decision asks whether the road can still be got through. Judged here by an independent check (passOracle.ts): a bike
// riding as collide judges hits, no margins, everything as it will be when the bikes get there.

const SPREAD: Tuning = { ...tuning, ...mixTuning(DEFAULT_SET.options) };
const NUMBERS = [2, 22, 300, 3e4, 3e6, 2e9];
// (and the fork's branch the majority's, as those runs were recorded with it: rules 21 came after)
const OFF = { speedTopFactor: 1, bridgeLeap: false, passable: false, wideKeepsOpen: false, forkLarger: false, mechLanes: false, mechArches: 0, mechGiantsLow: 0, mechLiftShare: 0 };

/** Every moment (a fifth of a second apart) the road just ahead of the bikes could not be got through, in one run. */
function shutMoments(t: Tuning, seed: number, n: number, held: boolean, seconds = 150): string[] {
  const tt = { ...t, startScore: n };
  const s = createState(seed, tt);
  const out: string[] = [];
  for (let i = 0; i < 60 * seconds; i++) {
    if (held) {
      s.alive = true;
      if (s.score !== n) {
        s.score = n;
        s.factors = factorise(n);
      }
    }
    const intents: Intent[] = i % 97 === 0 ? [{ type: 'lane', dir: i % 2 ? 1 : -1 }] : [];
    step(s, intents, tt);
    if (i % 12 || i < 120 || !s.alive) continue;
    if (tt.hyperspace && (inHyperspace(s, s.dist) || inHyperspace(s, s.dist + 200))) continue;
    const b = roadBlock(s, tt, 0.9 * footDistance(s.speed, tt));
    if (b) out.push(`seed ${seed} at ${n}: ${s.time.toFixed(1)} s, ${(b.d - s.dist).toFixed(0)} m ahead (${b.branch})`);
  }
  return out;
}

/** Every run's shut moments over seeds `seeds` and the numbers, held at each (or free: wipeouts, respawns and all). */
function allShut(t: Tuning, seeds: number[], held = true, numbers = NUMBERS): string[] {
  const out: string[] = [];
  for (const seed of seeds) for (const n of numbers) out.push(...shutMoments(t, seed * 7 + (n % 97), n, held));
  return out;
}

describe('the road can always be got through (tuning.passable)', () => {
  it('over seeded runs at every stage, from 2 to two billion: forks, merges, widenings, columns, markets, walkers, giants', () => {
    expect(allShut(SPREAD, [1, 2, 3, 4, 5, 6])).toEqual([]);
  }, 120000);

  it('in free play too: wipeouts, respawns, the number rising and falling', () => {
    expect(allShut(SPREAD, [1, 2, 3, 4, 5], false)).toEqual([]);
  }, 120000);

  it('on the Classic mix', () => {
    expect(allShut({ ...tuning, ...mixTuning(CLASSIC) }, [1, 2, 3, 4])).toEqual([]);
  }, 120000);

  it('with every feature that can shut a road made common: giants, walkers, wide vehicles, fighting and standing pairs, columns, markets, forks', () => {
    const busy: Tuning = { ...SPREAD, mechGiants: 1, mechWalk: 1, wideVehicles: 1, duelPairs: 1, mechPairs: 1, coneEvery: 0.5, marketEvery: 0.5, forkMinGap: 300, forkMaxGap: 500 };
    expect(allShut(busy, [1, 2, 3, 4])).toEqual([]);
    // (and without the check, the same runs shut: so the test can fail)
    expect(allShut({ ...busy, ...OFF }, [1]).length).toBeGreaterThan(5);
  }, 120000);

  it('leaves markets out (Ed, question 599: "Markets aren\'t in the fairness check"): a road of stalls alone is never shut', () => {
    const s: SimState = createState(1, tuning);
    s.obstacles = [];
    const d = s.dist + 150;
    for (let l = s.roadLeft; l <= s.roadRight; l++) placeObstacle(s, l, d, 2, tuning);
    expect(passable(s, tuning, d)).toBe(false);
    s.obstacles.forEach((o, k) => (o.cone = { col: -1, of: 'market', k, i: 0 }));
    expect(passable(s, tuning, d)).toBe(true);
  });

  it('where the rules before it shut the road (found by the check over these runs), it no longer does', () => {
    // Titans and machines on a fork's branch (3 million; 300); two lanes of trucks (two billion, free play); two riders abreast (3 million, free play); a giant among titans
    // (30,000, Classic).
    const cases: [Tuning, number, number, boolean][] = [
      [SPREAD, 193, 3e6, true], [SPREAD, 177, 300, true],
      [SPREAD, 89, 2e9, false], [SPREAD, 130, 3e6, false], [{ ...tuning, ...mixTuning(CLASSIC) }, 132, 30000, true],
    ];
    for (const [t, seed, n, held] of cases) {
      expect(shutMoments({ ...t, ...OFF }, seed, n, held).length, `seed ${seed} at ${n}, before`).toBeGreaterThan(0);
      expect(shutMoments(t, seed, n, held), `seed ${seed} at ${n}`).toEqual([]);
    }
  }, 120000);
});

// Ed's three reports (test/mergeFair.test.ts, riderWay.test.ts, wayFeet.test.ts): each road shut, on the rules it was made
// on, at the moment he met it. With the one check from 20 s before, no road is shut from then to where he paused.
const REPORTS: { name: string; code: string; rules: number; at: number }[] = [
  {
    name: 'seed 14404, "Unfair lane block" (a row just past a merge)', rules: 10, at: 162.4,
    code: 'WMWJ24J8AB0VB08M6MY9K22CPHBZ4G7C6R15EC8P9HM1ZG4BJ9J19H6S5KGG05E513Y551K13G83JD0G8X9581XGG9X3Z54JV88GZGTJG0AGP4331MJP8BC2S0C49684X4M428K97ZTR5J',
  },
  {
    name: 'seed 51996, "Another unfair placement" (a rider swerving beside a truck)', rules: 13, at: 218.5,
    code: 'WTWDP 74JKN 47GRJ 0V74N JFS8J GPDV5 FHQG4 XS4WM 89F5Q J751W EJAT1 3CMEX C8SJB 0HZ5A 8GJB1 571P3 P0QCE MHMC1 JGKDJ B092G D46WB R5KGT H9MDR V0SHS 24VGG ETPMG WJ8M5 G3G3M 5RG23 0JF05 WKR4K R446G C0SG4 4240J FWB35 M0FA1 B980M 2AD3W B3130 P1453 09C9Y KZ4J0 546RC R737P 95R4S 5CKK7 Y6M4J A93WE GQWB7 V2TM0 E44K4 4E0G4 15EA9 Z1QKK 4EV3G 6M6WE WJJJ2 EW6J1 FR2Z9 4JQ2T 50X8M P7ASG 9E',
  },
  {
    name: 'seed 4753, "Unfair" (a rider stopped in the lane a stomp left)', rules: 15, at: 220.6,
    code: 'WZ52J 69G14 J98DC 28RPH 7VXVF J0S4C GP834 1J1VX J1S1W V6974 FJR54 C5M08 0FGMR 647AB 65KGG G2R0F C140M WA04J R3FG5 Y2CC1 G9V3J 6WF0D 0R0J1 AC18R M43E0 QWKPJ CGB51 61G09 5S2ER SB4Z6 WCG6X XZVXQ ZF6AM MG64Y H9CNA 261K0 8GAF5 FGGEX CX8S0 Q8695 WG432 2FCK1 HY3J8 Q2BY1 H2492 DT2W3 E377R BG0QR JCGDT 70V15 C1F2Y 8684V 0MW8Z M291M 0Y161 1YJHR S0402 863F5 9JAC9 ARE4H JC3B2 4T05P J5XJ8 M261X JPS4B 3RDM1 0BFEX XZS0D ZVXQV D6JX4',
  },
];

/**
 * Ed's run played back, the check switched on from `from` seconds (never, if Infinity): the moments from `watch` seconds
 * on that the road was shut.
 */
function replayShut(code: string, from: number, watch = from): number[] {
  const replay = decodeReplay(code);
  const t: Tuning = { ...tuning, hyperspacePuzzle: !!replay.puzzle, startScore: replay.startScore, laneCount: replay.laneCount, ...olderRules(replay.rules!) };
  const r = new Replayer(replay, t);
  const shut: number[] = [];
  while (r.done < replay.steps) {
    if (r.state.time >= from) t.passable = t.wideKeepsOpen = true;
    r.stepOnce();
    const s = r.state;
    if (r.done % 12 || !s.alive || s.time < watch) continue;
    if (roadBlock(s, t, 0.9 * footDistance(s.speed, t))) shut.push(Math.round(s.time * 10) / 10);
  }
  return shut;
}

describe('Ed\'s reported runs', () => {
  for (const report of REPORTS) {
    it(`${report.name}: shut when he met it; with the check, never`, () => {
      expect(decodeReplay(report.code).rules).toBe(report.rules);
      const before = replayShut(report.code, Infinity, report.at - 20);
      expect(before.some((x) => Math.abs(x - report.at) < 0.5), `shut at ${before.join(', ')}`).toBe(true);
      expect(replayShut(report.code, report.at - 20)).toEqual([]);
    }, 60000);
  }
});

describe('the check itself', () => {
  const lanes = (left: number, right: number) => () => ({ left, right });
  const at = (lo: number, hi: number, lane: number, w = 0.6): Footprint => ({ lo, hi, left: lane - w, right: lane + w });

  it('a way round one thing, none past a row of them across the road', () => {
    expect(shutAt(0, 100, 40, 0.18, lanes(0, 2), [at(40, 50, 1)])).toBeNull();
    expect(shutAt(0, 100, 40, 0.18, lanes(0, 2), [at(40, 50, 0), at(40, 50, 1), at(40, 50, 2)])).not.toBeNull();
  });

  it('two things in neighbouring lanes, one just after the other: the bike must clear the edge of each as it crosses', () => {
    // At 40 m/s a lane change takes 7.2 m, so crossing the 0.2 lanes between the two hit-boxes' edges takes 1.44 m: from
    // lane 1 past the first (in lane 0, to 44 m) into lane 0 before the second (in lane 1).
    const road = lanes(0, 1);
    expect(shutAt(0, 100, 40, 0.18, road, [at(40, 44, 0), at(44.5, 48, 1)])).not.toBeNull();
    expect(shutAt(0, 100, 40, 0.18, road, [at(40, 44, 0), at(47, 50, 1)])).toBeNull();
  });

  it('no hovering between two lanes to slip between two things that leave only a sliver', () => {
    // Lane 0 shut to 0.3 and lane 1 from 0.45: a sliver at 0.35 to 0.45, but a bike there is moving across at full rate.
    expect(shutAt(0, 100, 40, 0.18, lanes(0, 1), [{ lo: 40, hi: 60, left: -0.6, right: 0.3 }, { lo: 40, hi: 60, left: 0.45, right: 1.6 }])).not.toBeNull();
  });

  it('a lane that ends squeezes a bike in it over, as squeeze does', () => {
    const narrowing = (x: number) => (x < 50 ? { left: 0, right: 2 } : { left: 0, right: 1 });
    expect(shutAt(0, 100, 40, 0.18, narrowing, [])).toBeNull();
  });

  it('leaves out smash walls (they come when due) and judges a foot as it will be when met', () => {
    const s: SimState = createState(1, tuning);
    const t = tuning;
    s.obstacles = [];
    const d = s.dist + 150;
    const road = { left: s.roadLeft, right: s.roadRight };
    for (let l = road.left; l <= road.right; l++) placeObstacle(s, l, d, 3, t);
    expect(passable(s, t, d)).toBe(false);
    for (const o of s.obstacles) o.wall = 1;
    expect(passable(s, t, d)).toBe(true);
    // A row of things with one lane left to a mech's foot: shut if it will stomp, open if it will lift.
    for (const o of s.obstacles) delete o.wall;
    const foot = s.obstacles.find((o) => o.lane === road.right)!;
    foot.foot = { kind: 'stomp', lane: foot.lane, done: false };
    expect(passable(s, t, d)).toBe(false);
    foot.foot = { kind: 'lift', lane: foot.lane, done: false };
    expect(passBlock(s, t, d)).toBeNull();
    // (and with the check off, always true)
    foot.foot.kind = 'stomp';
    expect(passable(s, { ...t, passable: false }, d)).toBe(true);
  });

  it('is on from rules 20, and older codes play with each feature\'s own checks as before', () => {
    expect(RULES).toBeGreaterThanOrEqual(PASS_RULES);
    expect(PASS_RULES).toBe(20);
    expect(olderRules(PASS_RULES - 1)).toMatchObject(OFF);
    expect(olderRules(PASS_RULES)).not.toHaveProperty('passable');
    expect(olderRulesText(PASS_RULES - 1)).toContain('fairness check');
    expect(tuning.passable).toBe(true);
    expect(tuning.wideKeepsOpen).toBe(true);
  });
});
