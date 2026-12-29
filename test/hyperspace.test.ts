/**
 * The critical strip (Ed, 2026-12-07, questions 449 to 456): past ten billion (a trillion for a few hours on 2026-12-10, a billion before; question 568) the road becomes the critical strip.
 *
 * - It starts at a place along the road: the number reaching 1e10 places the start hyperspaceAhead metres on, beyond
 *   anything already placed; anything placed before it stays as it is.
 * - It ends on a wipeout (where the bikes crashed; the new 2 rides in the city) or when the number falls below 5e9
 *   (Ed, 2026-12-09, question 543, then moved with the start, 2026-12-10; it was 1e8), the end placed about 5 s of riding on. Between 5e9 and 1e10 nothing
 *   changes either way: no flicker.
 * - In it every obstacle is a pole (a crystal tree in a lane): no number, unsmashable; riding into one is a hit like any
 *   too-big obstacle, and each leaves room beside it for the formation.
 * - No smash walls, no enemy riders and no jump ramps in it (its road, splits and arches: test/hyperspaceArches.test.ts).
 * - Switched off, seeded runs are exactly as on main.
 */
import { describe, expect, it } from 'vitest';
import { CITY_ONLY } from '../src/replay';
import { factorise } from '../src/sim/primes';
import {
  belowHyperspace, createState, firstInHyperspace, HYPERSPACE_SLIDE_MAX, STEP, crossingReach, forceCrossing, forkBranches, HYPERSPACE_VOID, inHyperspace, nearHyperspace, POLE_LEVEL, roadAt, step, type Intent, type Obstacle, type Stretch,
  type SimEvent, type SimState,
} from '../src/sim/sim';
import { BILLION_LADDERS, TRILLION_LADDERS, tuning } from '../src/sim/tuning';
import { targetSpeed } from '../src/sim/sim';
import type { Crossing } from '../src/sim/crossings';

const BILLION = 1000000005; // 3 · 5 · 66,666,667 (the seeded runs switched off, recorded at a billion)
/** where hyperspace begins (Ed, 2026-12-10, question 568: ten billion; a trillion for a few hours before, a billion before that) */
const TEN_BILLION = 10000000005; // 3 · 5 · 666,666,667
// (its recordings are from before moving traffic, tuning.carTraffic, 2026-12-10: off here)
// (fighting pairs placed on purpose, tuning.duelPairs, came after every recording here: off; and the giant mechs, with a
// lifting foot never relied on, rules 10: off)
// (and the city's speed curve as it was before rules 25 flattened its top)
// (hyperspace switched off as a code from before today's hyperspace plays: the city alone, at its own speeds)
const OFF = { ...tuning, ...CITY_ONLY, speedTopFactor: 1, carTraffic: 0, duelPairs: 0, mechGiants: 0, liftOpens: false, mechWalk: 0, mechStandFoot: 1, mechPairs: 0, passable: false, wideKeepsOpen: false, forkLarger: false, mechLanes: false, mechArches: 0, mechGiantsLow: 0, mechLiftShare: 0 };
const LEFT: Intent = { type: 'lane', dir: -1 };
const RIGHT: Intent = { type: 'lane', dir: 1 };

/**
 * Ride with the number held (a bike left off the road is put back), calling `each` after every step. Held, nothing is ever hit: whatever is about to meet a
 * bike (within 12 m ahead, in a bike's lane) is taken off the road first, after it has been placed and seen.
 */
function ride(s: SimState, steps: number, t = tuning, each?: (events: SimEvent[], i: number) => void, hold = true): void {
  const score = s.score;
  for (let i = 0; i < steps; i++) {
    if (hold) {
      // A bike left off the road at a narrowing or a fork is put back.
      if (s.alive && s.score !== score) {
        s.score = score;
        s.factors = factorise(score);
      }
      const lanes = s.factors.map((_, k) => s.leadX + s.facing * k);
      s.obstacles = s.obstacles.filter((o) => o.d - s.dist > 12 || o.d - s.dist < -3 || !lanes.some((l) => Math.abs(l - o.lane) < 1.6));
    }
    const intents: Intent[] = i % 97 === 0 ? [i % 2 ? RIGHT : LEFT] : [];
    const events = step(s, intents, t);
    each?.(events, i);
  }
}

describe('where the strip starts and ends', () => {
  it('starts hyperspaceAhead metres on once the number reaches ten billion, after everything already placed', () => {
   // (with its levels a thousand metres, for their rock and clouds to be ready; before them, hyperspaceAhead)
   for (const [t, ahead] of [[tuning, 1000], [{ ...tuning, hyperLevels: false }, tuning.hyperspaceAhead]] as const) {
    const s = createState(1, { ...t, startScore: TEN_BILLION });
    const placedBefore = () => Math.max(...s.obstacles.map((o) => o.d), s.nextRowD);
    expect(s.hyperspace).toEqual([]);
    step(s, [], t);
    expect(s.hyperspace.length).toBe(1);
    expect(s.hyperspace[0].from).toBeCloseTo(s.dist + ahead, 6);
    expect(s.hyperspace[0].to).toBe(Infinity);
    // Rows are placed spawnAhead (320 m) ahead: none yet at the strip's start.
    expect(placedBefore()).toBeLessThanOrEqual(s.hyperspace[0].from);
    expect(s.obstacles.every((o) => o.kind !== 'pole')).toBe(true);
   }
  });

  it('is not planned below ten billion, and a planned start never moves', () => {
    const s = createState(2, { ...tuning, startScore: 9999999967 });
    ride(s, 600);
    expect(s.hyperspace).toEqual([]);
    const t = createState(2, { ...tuning, startScore: TEN_BILLION });
    step(t, [], tuning);
    const from = t.hyperspace[0].from;
    // Fall back to just under ten billion (still above hyperspaceLeave, 5e9): the strip comes all the same, where it was placed.
    t.score = 7000000001;
    t.factors = factorise(t.score);
    ride(t, 400);
    expect(t.hyperspace.length).toBe(1);
    expect(t.hyperspace[0].from).toBe(from);
    expect(t.hyperspace[0].to).toBe(Infinity);
  });

  it('ends about hyperspaceEndSeconds of riding on once the number falls below hyperspaceLeave (5e9) (never under hyperspaceEndMin), at least hyperspaceMinLength after its start', () => {
    // (one bike: a split would cut some of three away, and the number below hyperspaceLeave with them)
    const s = createState(3, { ...tuning, startScore: 10000000019 });
    ride(s, 60 * 10);
    expect(inHyperspace(s, s.dist)).toBe(true);
    s.score = 999999937;
    s.factors = factorise(s.score);
    const at = s.dist;
    step(s, [], tuning);
    const end = s.hyperspace[0].to;
    // 5 s at the new number's speed (about 147 m/s on 999,999,937: some 740 m), not the old fixed 720 m
    // (from where the bikes were before the step that placed it: within a step's riding)
    // (further only for a merge still ahead: up to 300 m on, then the calm exit)
    const plain = at + Math.max(tuning.hyperspaceEndMin, targetSpeed(999999937, tuning) * tuning.hyperspaceEndSeconds);
    const merge = Math.max(0, ...(s.fork ? [s.fork.joinD] : []), ...s.aux.filter((a) => a.kind === 'join').map((a) => a.d));
    expect(Math.abs(end - Math.max(plain, merge ? merge + 50 + tuning.archExitCalmSeconds * targetSpeed(999999937, tuning) : 0))).toBeLessThan(4);
    expect(end - s.hyperspace[0].from).toBeGreaterThanOrEqual(tuning.hyperspaceMinLength);
    // nothing of the strip stands beyond its end: no pole there, then or after
    expect(s.obstacles.filter((o) => o.kind === 'pole' && o.d >= end)).toEqual([]);
    // Rows placed beyond the end are the city's again.
    ride(s, 60 * 12);
    const after = s.obstacles.filter((o) => o.d >= end);
    expect(after.length).toBeGreaterThan(0);
    expect(after.every((o) => o.kind !== 'pole')).toBe(true);
    // Coming back above ten billion starts a new strip, at least hyperspaceCityGap past the last one's end.
    s.score = TEN_BILLION;
    s.factors = factorise(s.score);
    // (once the city's obstacles are behind the riders: tuning.hyperspaceClear)
    for (let i = 0; i < 60 * 15 && s.hyperspace[s.hyperspace.length - 1].to !== Infinity; i++) ride(s, 1, { ...tuning, noHits: true });
    expect(s.hyperspace[s.hyperspace.length - 1].to).toBe(Infinity);
    expect(s.hyperspace[s.hyperspace.length - 1].from).toBeGreaterThanOrEqual(end + tuning.hyperspaceCityGap);
  });

  it('ends where the bikes crashed on a wipeout; the new 2 rides in the city', () => {
    // (a lone bike, a prime past ten billion, so the first hit is the wipeout: with three bikes a first hit now drops
    // below 5 billion and places the end before any wipeout, Ed 2026-12-09, question 543)
    const s = createState(4, { ...tuning, startScore: 10000000019 });
    ride(s, 60 * 12);
    expect(inHyperspace(s, s.dist)).toBe(true);
    // Ride into poles until wiped out.
    let crashAt = -1;
    for (let i = 0; i < 60 * 180 && crashAt < 0; i++) {
      // (steered into the next one: they keep to the outer lanes until the starfield)
      const next = s.obstacles.find((o) => o.kind === 'pole' && o.d > s.dist + 20 && o.d < s.dist + 60 && o.lane >= s.roadLeft && o.lane <= s.roadRight);
      if (next) s.lead = s.leadX = next.lane;
      const ev = step(s, [], tuning);
      if (ev.some((e) => e.type === 'crash')) crashAt = s.dist;
    }
    expect(crashAt).toBeGreaterThan(0);
    expect(s.hyperspace[s.hyperspace.length - 1].to).toBeCloseTo(crashAt, 6);
    expect(s.hyperspace[s.hyperspace.length - 1].wipe).toBe(true);
    let respawned = false;
    for (let i = 0; i < 60 * 4 && !respawned; i++) respawned = step(s, [], tuning).some((e) => e.type === 'respawn');
    expect(respawned).toBe(true);
    expect(s.obstacles.some((o) => o.kind === 'pole')).toBe(false);
    expect(inHyperspace(s, s.dist)).toBe(false);
    // The road ahead fills with the city's rows again. (Within 20 s: from ten billion's 161 m/s the leap and the clear
    // road after it are longer, and the strip's next row was planned further on, at its speed; the 2 rides at 28 m/s.)
    for (let i = 0; i < 20 && s.obstacles.length === 0; i++) ride(s, 60, tuning, undefined, false);
    expect(s.obstacles.length).toBeGreaterThan(0);
    expect(s.obstacles.every((o) => o.kind !== 'pole')).toBe(true);
  });
});

describe('in the strip', () => {
  /** Every obstacle placed in the strip in a long held ride at ten billion, and every tree in a lane as it was planted. */
  function placed(seed: number, minutes = 3, score = TEN_BILLION) {
    const s = createState(seed, { ...tuning, startScore: score });
    const seen = new Map<number, Obstacle>();
    const trees = new Map<number, { room: number; width: number }>();
    ride(s, 60 * 60 * minutes, tuning, () => {
      const strip = (d: number) => s.hyperspace.some((x) => d >= x.from && d < x.to);
      for (const o of s.obstacles) if (!seen.has(o.id) && !o.ghost && strip(o.d)) seen.set(o.id, { ...o });
      for (const p of s.plantings ?? []) {
        if (!p.poles || trees.has(p.id)) continue;
        const b = s.fork && p.d >= s.fork.d ? forkBranches(s.fork) : null;
        // (past its merge a half is as wide as both roads)
        const half = b && (p.half === 'left' ? b.left : b.right), road = half ? (p.d >= s.fork!.joinD ? half.joined : half.road) : roadAt(s, p.d);
        const lanes = s.obstacles.filter((o) => p.poles!.includes(o.id)).map((o) => o.lane);
        if (lanes.length) trees.set(p.id, { room: Math.max(Math.min(...lanes) - road.left, road.right - Math.max(...lanes)), width: s.factors.length });
      }
    });
    return { s, seen: [...seen.values()], trees: [...trees.values()] };
  }

  it('places only poles, every one a crystal tree: no number, unsmashable; no walls, no enemy riders and no jump ramps', () => {
    let poles = 0;
    for (const seed of [1, 2, 3, 4]) {
      const { s, seen } = placed(seed, 3, 9000000000059);
      poles += seen.length;
      for (const o of seen) {
        expect(o.kind).toBe('pole');
        expect(o.tree).toBeDefined();
        expect(o.level).toBe(POLE_LEVEL);
        expect(o.wall).toBeUndefined();
        expect(o.pair).toBeUndefined();
        expect(o.trio).toBeUndefined();
      }
      expect(s.walls.filter((w) => !w.done && inHyperspace(s, w.d))).toEqual([]);
      expect(s.ramps.filter((r) => !r.arch && inHyperspace(s, r.d))).toEqual([]);
    }
    expect(poles).toBeGreaterThan(100);
  });

  it('leaves room beside every tree for the whole formation, on each road and each half of a split', () => {
    let n = 0;
    for (const seed of [1, 2, 3, 4, 5]) for (const x of placed(seed, 3, 9000000000059).trees) {
      n++;
      expect(x.room).toBeGreaterThanOrEqual(x.width);
    }
    expect(n).toBeGreaterThan(100);
  });

  it('judges a pole as a hit, whatever the number', () => {
    // (nothing else on the strip: no trees, no splits)
    const t = { ...tuning, startScore: 2 * 3 * 10000000019, archTreeBeats: 0, forks: false };
    const s = createState(6, t);
    s.obstacles = [];
    s.nextRowD = 1e9;
    s.hyperspace = [{ from: 0, to: Infinity }];
    const lane = s.lead;
    s.obstacles.push({
      id: 999, kind: 'pole', row: 0, lane, d: s.dist + 30, level: POLE_LEVEL, size: 2, passed: false,
      v: 0, targetV: 0, targetLane: lane, signal: 0, think: 0,
    });
    const before = s.score;
    const events: SimEvent[] = [];
    for (let i = 0; i < 60; i++) events.push(...step(s, [], t));
    expect(events.some((e) => e.type === 'smash')).toBe(false);
    const hit = events.find((e) => e.type === 'hit');
    expect(hit).toBeDefined();
    expect(s.score).toBe(before / 10000000019);
  });

  it('slides the formation to its lane within HYPERSPACE_SLIDE_MAX seconds however far, one lane as quick as ever (Ed, 2026-12-09)', () => {
    const t = { ...tuning, startScore: 10000000019, archTreeBeats: 0, forks: false, laneCount: 9 };
    const s = createState(3, t);
    s.hyperspace = [{ from: 0, to: Infinity, quietTo: 1e9 }];
    s.obstacles = [];
    s.lead = s.leadX = 0;
    for (let i = 0; i < 30; i++) step(s, [], t);
    const timeFor = (n: number, dir: -1 | 1) => {
      step(s, Array.from({ length: n }, () => ({ type: 'lane', dir }) as Intent), t);
      let k = 1;
      for (; s.leadX !== s.lead && k < 600; k++) step(s, [], t);
      return k * STEP;
    };
    expect(timeFor(1, 1)).toBeCloseTo(tuning.laneChangeTime, 1);
    expect(timeFor(1, -1)).toBeCloseTo(tuning.laneChangeTime, 1);
    expect(timeFor(6, 1)).toBeLessThanOrEqual(HYPERSPACE_SLIDE_MAX + 2 * STEP);
  });
});

describe('the end placed in time (Ed, 2026-12-07, question 480)', () => {
  it('after a big fall the bikes are out of hyperspace within a few seconds, not twenty; the city rows fill in from the end', () => {
    // (one bike: a split would cut some of three away, and the number below hyperspaceLeave with them)
    const s = createState(3, { ...tuning, startScore: 10000000019 });
    ride(s, 60 * 10);
    expect(inHyperspace(s, s.dist)).toBe(true);
    s.score = 6000000002;
    s.factors = factorise(s.score);
    ride(s, 60 * 2);
    // a big fall: 6,000,000,002 (still above hyperspaceLeave, 5 billion) to 6 (the speed eases down from about 158 to 37 m/s over the next fraction of a second)
    s.score = 6;
    s.factors = factorise(6);
    // (no split or merge still ahead, which it would wait for: test/hyperspaceArches.test.ts)
    s.fork = null;
    s.aux = [];
    const t0 = s.time;
    step(s, [], tuning);
    const end = s.hyperspace[0].to;
    expect(end - s.dist).toBeGreaterThanOrEqual(tuning.hyperspaceEndMin - 5);
    expect(s.obstacles.some((o) => o.kind === 'pole' && o.d >= end)).toBe(false);
    let out = -1;
    for (let i = 0; i < 60 * 30 && out < 0; i++) {
      s.obstacles = s.obstacles.filter((o) => !(o.d - s.dist < 12 && o.d - s.dist > -3));
      step(s, [], tuning);
      if (!inHyperspace(s, s.dist)) out = s.time - t0;
    }
    // (about 2 s since rules 23, not the 5 of question 480: the end is placed for the fallen number's speed, but from
    // hyperspace's own the bikes ease down over hyperspaceSpeedEase, 3 s, where they braked in a third of a second)
    expect(out).toBeGreaterThan(1.5);
    expect(out).toBeLessThan(7);
    // the city's rows again from the end on
    for (let i = 0; i < 60 * 6; i++) { s.obstacles = s.obstacles.filter((o) => !(o.d - s.dist < 12 && o.d - s.dist > -3)); step(s, [], tuning); }
    expect(s.obstacles.length).toBeGreaterThan(0);
    expect(s.obstacles.every((o) => o.kind !== 'pole')).toBe(true);
  });

  it('a small fall from top speed still gives about 5 s: the end is never placed for the old speed', () => {
    const s = createState(5, { ...tuning, startScore: 9007199254740881 });
    ride(s, 60 * 10);
    s.score = 999999937;
    s.factors = factorise(s.score);
    const at = s.dist;
    step(s, [], tuning);
    // placed for the new number's speed (about 147 m/s), not the 242 m/s still being ridden
    expect(s.hyperspace[0].to - at).toBeLessThan(targetSpeed(999999937, tuning) * tuning.hyperspaceEndSeconds + 5);
  });
});

describe('a crash just before hyperspace starts', () => {
  const crashBefore = (over: Partial<typeof tuning>) => {
    const t = { ...tuning, startScore: 10000000019, ...over };
    const s = createState(3, t);
    for (let i = 0; i < 60 * 60 && !(s.hyperspace[0] && s.hyperspace[0].from - s.dist < 300); i++) step(s, [], t);
    const from = s.hyperspace[0].from;
    expect(from).toBeGreaterThan(s.dist);
    for (let lane = s.roadLeft; lane <= s.roadRight; lane++) s.obstacles.push({
      id: s.nextId++, kind: 'pole', row: s.rows, lane, d: s.dist + 8, level: POLE_LEVEL, size: 1, passed: false, v: 0, targetV: 0, targetLane: lane, signal: 0, think: 0,
    });
    let crashed = false;
    for (let i = 0; i < 120 && !crashed; i++) crashed = step(s, [], t).some((e) => e.type === 'crash');
    expect(crashed).toBe(true);
    return { s, t, from };
  };

  it('on the levels calls the stretch off, kept a few seconds for its fade and holding nothing, and hyperspace can come again', () => {
    const { s, t, from } = crashBefore({ hyperLevels: true });
    expect(s.hyperspace).toHaveLength(1);
    expect(s.hyperspace[0]).toMatchObject({ from, wipe: true });
    for (let d = s.dist; d < from + 2000; d += 10) expect(inHyperspace(s, d)).toBe(false);
    const at = s.time;
    while (s.hyperspace.length && s.time < at + 10) step(s, [], t);
    expect(s.time - at).toBeGreaterThan(1.5);
    expect(s.time - at).toBeLessThan(5);
    expect(s.alive).toBe(true);
    s.score = 10000000019;
    s.factors = [{ p: s.score, e: 1 }];
    for (let i = 0; i < 60 * 15 && !s.hyperspace.length; i++) step(s, [], { ...t, noHits: true });
    expect(s.hyperspace).toHaveLength(1);
    expect(s.hyperspace[0].to).toBe(Infinity);
  });

  it('without them forgets it at once, as older codes have it', () => {
    expect(crashBefore({ hyperLevels: false }).s.hyperspace).toHaveLength(0);
  });
});

describe('the road and the city\'s corridor', () => {
  it('goes back within the city corridor at a wipeout, a split still ahead and all', () => {
    let checked = 0;
    for (const seed of [2, 3, 4, 5, 6, 7]) {
      const s = createState(seed, { ...tuning, startScore: 10000000019 });
      for (let i = 0; i < 60 * 60 * 2 && !(s.fork?.free && inHyperspace(s, s.dist)); i++) ride(s, 1);
      if (!s.fork?.free) continue;
      // a pole straight ahead of the one bike, so the wipeout comes now
      s.obstacles.push({
        id: s.nextId++, kind: 'pole', row: s.rows, lane: s.lead, d: s.dist + 15, level: POLE_LEVEL, size: 1, passed: false,
        v: 0, targetV: 0, targetLane: s.lead, signal: 0, think: 0,
      });
      let crashed = false;
      for (let i = 0; i < 120 && !crashed; i++) crashed = step(s, [], tuning).some((e) => e.type === 'crash');
      expect(crashed).toBe(true);
      checked++;
      const after = [roadAt(s, s.dist + 30), ...s.road.filter((r) => r.d >= s.dist + 30)];
      if (s.fork) for (const b of Object.values(forkBranches(s.fork))) after.push(b.road, b.joined);
      for (const r of after) {
        expect(r.left).toBeGreaterThanOrEqual(s.corridorLeft);
        expect(r.right).toBeLessThanOrEqual(s.corridorRight);
      }
    }
    expect(checked).toBeGreaterThan(3);
  });
});

describe('rivers and hyperspace (#121 planned crossings in the rules)', () => {
  it('plans no river crossing whose reach comes near a stretch of hyperspace, in or out of it', () => {
    let seenCrossings = 0;
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
      // From just under the start, through a long stay, out below hyperspaceLeave (5 billion), and on in the city.
      const s = createState(seed, { ...tuning, startScore: 9999999967 });
      const crossings = new Map<number, Crossing>();
      const stretches = new Map<number, Stretch>();
      const note = () => {
        for (const c of s.crossings) crossings.set(c.start, c);
        for (const x of s.hyperspace) stretches.set(x.from, { ...x });
      };
      ride(s, 60 * 30, tuning, note);
      s.score = TEN_BILLION; s.factors = factorise(TEN_BILLION);
      ride(s, 60 * 60 * 2, tuning, note);
      s.score = 666666667; s.factors = factorise(666666667);
      ride(s, 60 * 60 * 2, tuning, note);
      const all = { hyperspace: [...stretches.values()] };
      expect(all.hyperspace.length).toBeGreaterThan(0);
      for (const c of crossings.values()) {
        seenCrossings++;
        expect(nearHyperspace(all, ...crossingReach(c))).toBe(false);
      }
    }
    expect(seenCrossings).toBeGreaterThan(0);
  });

  it('leaves a crossing planned before the start as it is, and starts hyperspace beyond it', () => {
    const s = createState(4, { ...tuning, startScore: 9999999967 });
    ride(s, 60 * 5);
    const c = forceCrossing(s, s.dist + 500);
    const before = { ...c };
    // (a lone bike: a narrowing at the crossing that squeezed a bike off would drop a formation below hyperspaceLeave)
    s.score = 10000000019; s.factors = factorise(s.score);
    for (let i = 0; i < 60 * 15 && !s.hyperspace.length; i++) ride(s, 1, { ...tuning, noHits: true });
    expect(s.hyperspace.length).toBe(1);
    expect(s.hyperspace[0].from).toBeGreaterThanOrEqual(crossingReach(before)[1] + HYPERSPACE_VOID);
    expect(s.crossings.find((x) => x.start === before.start)).toEqual(expect.objectContaining({ start: before.start, end: before.end, kind: before.kind }));
  });
});

describe('the /hyperspace page', () => {
  it('starts on the largest power of two below where hyperspace begins, whatever that is', () => {
    expect(belowHyperspace(tuning.hyperspaceEnter)).toBe(2 ** 33);
    expect(belowHyperspace(1e6)).toBe(2 ** 19);
    expect(belowHyperspace(1024)).toBe(512);
    // (?hyperspace=first: the first prime past it, one bike)
    expect(firstInHyperspace(tuning.hyperspaceEnter)).toBe(10_000_000_019);
    expect(createState(1, { ...tuning, startScore: firstInHyperspace(tuning.hyperspaceEnter) }).factors.length).toBe(1);
  });
});

describe('switched off', () => {
  function fingerprint(seed: number, score: number, t: typeof tuning): string {
    const s = createState(seed, { ...t, startScore: score });
    const seen = new Set<number>();
    let h = 2166136261;
    const mix = (v: string) => {
      for (const c of v + ';') h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
    };
    // The same ride as recorded on main: the number put back after every step, the bikes kept alive.
    for (let i = 0; i < 60 * 120; i++) {
      s.alive = true;
      if (s.score !== score) {
        s.score = score;
        s.factors = factorise(score);
      }
      step(s, i % 97 === 0 ? [i % 2 ? RIGHT : LEFT] : [], t);
      for (const o of s.obstacles) if (!seen.has(o.id)) {
        seen.add(o.id);
        mix(`${o.id},${o.kind},${o.lane},${o.d.toFixed(3)},${o.level}`);
      }
    }
    return `${seen.size}:${h}:${s.dist.toFixed(3)}`;
  }

  it('leaves seeded runs at a billion exactly as on main', () => {
    const lead = <T extends object>(t: T): T & { forkMajority: boolean } => ({ ...t, forkMajority: false });
    // Recorded on main at 4c2fbe8 (after #120's run-up clears and #121's drawbridges, the same as at 839c2de; first recorded at 3c78802, before the strip), the same runs
    // held at 1,000,000,005 and 4,500,000,000,001,335. Re-record on main when main changes placement.
    // With the obstacle primes picked by place among the primes (levelScale 'index'), as recorded; on the log scale
    // (Ed, 2026-12-07, the default) the rows' primes differ: GOLDEN_LOG, recorded then.
    // (All of them from before titan arches and the huge band's vehicles, Ed 2026-12-08, questions 490 and 491: they
    // hold with those off; with them, as the game has them, GOLDEN_COLOSSI, recorded then.)
    // (and all from before the number-keyed obstacle ladders were stretched to a trillion and then ten billion, 2026-12-10: PRE)
    // (and from before mechs stomped and lifted their feet, 2026-12-10: they hold with those off)
    // (and from before long vehicles on a diagonal across two to four lanes, 2026-12-10: they hold with those off)
    // (and from before fighting pairs were placed, 2026-12-10)
    // (and from before lone mechs stood over two lanes, rules 16)
    const PRE = { ...OFF, ...BILLION_LADDERS, mechStomp: 0, mechLift: 0, wideVehicles: 0, diagonalPairs: 0, duelPairs: 0, mechPairs: 0 };
    const BEFORE = { ...PRE, titanArches: 0, hugeVehicles: 0 };
    const OFF_IDX = { ...BEFORE, levelScale: 'index' as const };
    expect([fingerprint(1, BILLION, lead(OFF_IDX)), fingerprint(3, 4500000000001335, lead(OFF_IDX))]).toEqual(GOLDEN_MAIN);
    // GOLDEN_LOG with two-lane pieces at the flat 35% they had then; by the number (question 478) GOLDEN_TWO_LANE.
    const FLAT = { ...BEFORE, twoLaneByNumber: [] as [number, number][] };
    expect([fingerprint(1, BILLION, lead(FLAT)), fingerprint(3, 4500000000001335, lead(FLAT))]).toEqual(GOLDEN_LOG);
    expect([fingerprint(1, BILLION, lead(BEFORE)), fingerprint(3, 4500000000001335, lead(BEFORE))]).toEqual(GOLDEN_TWO_LANE);
    const COLOSSI = { ...PRE, hugeVehicles: 0.65 };
    expect([fingerprint(1, BILLION, lead(COLOSSI)), fingerprint(3, 4500000000001335, lead(COLOSSI))]).toEqual(GOLDEN_COLOSSI);
    // Majority rules at a fork (Ed, 2026-12-08, question 523): the recordings above hold with the lead bike's side
    // deciding (lead); with the majority's, recorded then.
    expect([fingerprint(1, BILLION, COLOSSI), fingerprint(3, 4500000000001335, COLOSSI)]).toEqual(GOLDEN_MAJORITY);
    // No spires (Ed, 2026-12-08: every huge thing a colossus), as the game has it: GOLDEN_NO_SPIRES, recorded then.
    expect([fingerprint(1, BILLION, PRE), fingerprint(3, 4500000000001335, PRE)]).toEqual(GOLDEN_NO_SPIRES);
    // The ladders stretched to ten billion (Ed, 2026-12-10), the game's tuning: recorded then (at 4.5 quadrillion the
    // ladders are held at their last point, as before, so only the billion's run changes).
    const TRILLION = { ...OFF, ...TRILLION_LADDERS, mechStomp: 0, mechLift: 0, wideVehicles: 0, diagonalPairs: 0 };
    expect([fingerprint(1, BILLION, TRILLION), fingerprint(3, 4500000000001335, TRILLION)]).toEqual(GOLDEN_TRILLION);
    // Mechs that stomp and lift their feet (Ed, 2026-12-10, question 564), on the trillion's rules: recorded then.
    const FEET = { ...OFF, ...TRILLION_LADDERS, wideVehicles: 0, diagonalPairs: 0 };
    expect([fingerprint(1, BILLION, FEET), fingerprint(3, 4500000000001335, FEET)]).toEqual(GOLDEN_FEET);
    // The ladders stretched to ten billion instead (question 568), the game's tuning: recorded then (it holds with long
    // vehicles on a diagonal, 2026-12-10: nothing of 37 to 61 comes up in these runs).
    expect([fingerprint(1, BILLION, OFF), fingerprint(3, 4500000000001335, OFF)]).toEqual(GOLDEN_TEN_BILLION);
    // The giant mechs, and a lifting foot counted as an open lane (Ed, 2026-12-10, rules 10): recorded then.
    const GIANTS = { ...OFF, mechGiants: tuning.mechGiants, liftOpens: true, giantOneFootDown: false };
    expect([fingerprint(1, BILLION, GIANTS), fingerprint(3, 4500000000001335, GIANTS)]).toEqual(GOLDEN_GIANTS);
    // The walking mechs (Ed, 2026-12-10, rules 11): recorded then.
    const WALK = { ...GIANTS, mechWalk: tuning.mechWalk };
    expect([fingerprint(1, BILLION, WALK), fingerprint(3, 4500000000001335, WALK)]).toEqual(GOLDEN_WALK);
    const s = createState(1, { ...OFF, startScore: BILLION });
    ride(s, 600, OFF);
    expect(s.hyperspace).toEqual([]);
  });

  it('changes nothing in a run that stays below ten billion (or a billion, where it began until 2026-12-10)', () => {
    // (OFF has moving traffic off as well, for its recordings: put back as the game has it; and the fairness check, which
    // at rules 25's speeds changes one obstacle in the run at 9,999,999,967 whether hyperspace is on or off)
    const OFF_HERE = { ...OFF, carTraffic: tuning.carTraffic, duelPairs: tuning.duelPairs, mechGiants: tuning.mechGiants, liftOpens: tuning.liftOpens, mechWalk: tuning.mechWalk, mechStandFoot: tuning.mechStandFoot, mechPairs: tuning.mechPairs, mechLanes: tuning.mechLanes, mechArches: tuning.mechArches, mechGiantsLow: tuning.mechGiantsLow, mechLiftShare: tuning.mechLiftShare, speedTopFactor: tuning.speedTopFactor, passable: tuning.passable, wideKeepsOpen: tuning.wideKeepsOpen, forkLarger: tuning.forkLarger };
    expect(fingerprint(2, 999999937, tuning)).toBe(fingerprint(2, 999999937, OFF_HERE));
    expect(fingerprint(2, 9999999967, tuning)).toBe(fingerprint(2, 9999999967, OFF_HERE));
  });
});

// Re-recorded when ramps-need-primes was taken out (Ed, 2026-12-07, question 481): ramps now come while a jumped bike
// carries a composite number, and every row after one moves. Before it: GOLDEN_MAIN ['205:3382182724:17670.432',
// '170:3600033874:28615.446'] (main at 4c2fbe8), GOLDEN_LOG ['148:2671908256:17670.432', '169:3685287242:28615.446'],
// GOLDEN_TWO_LANE ['148:2759726199:17670.432', '169:352842333:28615.446'].
const GOLDEN_MAIN = ['187:1278205393:17670.432', '165:4079461929:28615.446'];

/** On the log scale (2026-12-07, the default): a billion's rows carry small and middling primes as well as spires. */
const GOLDEN_LOG = ['162:751197068:17670.432', '158:4159216641:28615.446'];
const GOLDEN_TWO_LANE = ['162:4018483316:17670.432', '158:2423881542:28615.446'];
/** The huge band's vehicles (Ed, 2026-12-08, question 491): two in three huge things a colossus, the length of a titan. */
const GOLDEN_COLOSSI = ['162:1125252706:17670.432', '158:615463366:28615.446'];
const GOLDEN_NO_SPIRES = ['219:2453706510:17670.432', '173:3979197658:28615.446'];

/** Majority rules at a fork (Ed, 2026-12-08, question 523): the branch with more riders on it is taken. */
const GOLDEN_MAJORITY = ['219:2446671202:17670.432', '173:745146334:28615.446'];
const GOLDEN_FEET = ['219:1077644863:17670.432', '174:1135278426:28615.446'];
const GOLDEN_TRILLION = ['219:1077644863:17670.432', '173:3979197658:28615.446'];
const GOLDEN_TEN_BILLION = ['219:3371380381:17670.432', '174:1135278426:28615.446'];

/** The giant mechs and a lifting foot counted as an open lane (Ed, 2026-12-10, rules 10). */
const GOLDEN_GIANTS = ['224:1303949525:17670.432', '181:1568297296:28615.446'];

/** The walking mechs (Ed, 2026-12-10, rules 11). */
const GOLDEN_WALK = ['224:1303949525:17670.432', '181:2691101612:28615.446'];
