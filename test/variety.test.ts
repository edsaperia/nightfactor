/**
 * Obstacle variety (Ed, 2026-12-06): the size classes and their hit-boxes, two-lane obstacles, and
 * mixed smash walls whose small prime is only a gate of one or two lanes.
 *
 * - Size classes: every prime belongs to a class, and the class sets the hit-box (2 to 11 as before,
 *   cars from 17, vans 23 to 31, large 37 to 61, huge from 67: pillar, stacks, crane, billboard, rocket,
 *   then spires).
 * - Two-lane obstacles: two neighbouring blocked lanes of one row, of the same class, can be one piece.
 *   Each column keeps its own prime and is judged exactly as a one-lane obstacle in that lane would
 *   be, except that nothing can slip between the two halves. Never across a fork's split or a merge.
 * - Mixed walls: about one smash wall in four is big pieces either side of a gate of one or two lanes;
 *   the gate carries the wall's small prime, the big lanes ordinary primes. Fair: a score within the
 *   usual swipes clears the gate with a formation narrow enough to fit through it.
 * - All three switched off, seeded runs are exactly as on main (the other test files' fingerprints).
 */
import { describe, expect, it } from 'vitest';
import { factorise } from '../src/sim/primes';
import {
  createState, kindForLevel, OBSTACLE_SHAPE, obstacleHeight, reachOf, roadAt, sizeForLevel, step, STEP, wallSolution,
  type Intent, type Obstacle, type ObstacleKind, type SimEvent, type SimState,
} from '../src/sim/sim';
import { classForLevel, CLASS_SHAPE } from '../src/sim/sizeClasses';
import { tuning } from '../src/sim/tuning';
import { nthPrime, primeIndex } from '../src/sim/primes';

const LEFT: Intent = { type: 'lane', dir: -1 };
const RIGHT: Intent = { type: 'lane', dir: 1 };
const UP: Intent = { type: 'shift', delta: 1, side: 0 };

const OFF = { ...tuning, sizeClasses: false, twoLane: false, mixedWalls: false };
/** A fixed road and no riders. */
const STILL = { ...tuning, forks: false, laneCount: 5, riderChance: 0 };

function quiet(score: number, t = STILL): SimState {
  const s = createState(1, { ...t, startScore: score });
  s.nextRowD = Infinity;
  s.nextRampD = Infinity;
  return s;
}

function put(s: SimState, lane: number, ahead: number, level: number, extra: Partial<Obstacle> = {}): Obstacle {
  const o: Obstacle = {
    id: s.nextId++, kind: kindForLevel(level, STILL), row: -1, lane, d: s.dist + ahead, level, size: sizeForLevel(level),
    passed: false, v: 0, targetV: 0, targetLane: lane, signal: 0, think: 0, ...extra,
  };
  s.obstacles.push(o);
  return o;
}

/** A two-lane piece: two columns side by side, each with its own prime. */
function pair(s: SimState, lane: number, ahead: number, left: number, right: number): [Obstacle, Obstacle] {
  const a = put(s, lane, ahead, left);
  const b = put(s, lane + 1, ahead, right);
  a.pair = b.id;
  a.pairLane = b.lane;
  b.pair = a.id;
  b.pairLane = a.lane;
  return [a, b];
}

function run(s: SimState, seconds: number, t = STILL, intents: (i: number) => Intent[] = () => []): SimEvent[] {
  const events: SimEvent[] = [];
  for (let i = 0; i < seconds / STEP; i++) events.push(...step(s, intents(i), t));
  return events;
}

/** Ride seeded runs, kept alive, collecting every obstacle the rules place and the road and fork when each first appears. */
function collect(seed: number, t: typeof tuning, seconds: number, steer = true) {
  const s = createState(seed, t);
  const seen = new Map<number, { o: Obstacle; road: { left: number; right: number }; before: { left: number; right: number }; after: { left: number; right: number }; fork: { d: number; boundary: number } | null; score: number }>();
  for (let i = 0; i < seconds / STEP; i++) {
    s.alive = true;
    const score = s.score;
    const intents: Intent[] = steer ? (i % 97 === 0 ? [i % 2 ? RIGHT : LEFT] : i % 419 === 0 ? [UP] : []) : [];
    step(s, intents, t);
    for (const o of s.obstacles) {
      if (seen.has(o.id)) continue;
      // (before and after: over its own length and 3 m more either side, as pairUp keeps its road steady; till rules 13
      // this was a flat 8 m, more than a cone pair's 4 m, which a cone pair just past a widening came within)
      const m = reachOf(o.kind) + 3;
      const r = roadAt(s, o.d);
      const b = roadAt(s, o.d - m);
      const a = roadAt(s, o.d + m);
      seen.set(o.id, {
        o: { ...o }, road: { left: r.left, right: r.right }, before: { left: b.left, right: b.right }, after: { left: a.left, right: a.right },
        fork: s.fork ? { d: s.fork.d, boundary: s.fork.boundary } : null, score,
      });
    }
  }
  return { s, seen };
}

describe('size classes', () => {
  it('sets each prime its class and hit-box', () => {
    const expected: [number, ObstacleKind][] = [
      [2, 'cone'], [3, 'tyres'], [5, 'barrel'], [7, 'wreck'], [11, 'skip'], [13, 'skip'], [17, 'carClass'], [19, 'carClass'],
      [23, 'vanClass'], [31, 'vanClass'], [37, 'truck'], [43, 'truck'], [47, 'heavy'], [61, 'heavy'], [67, 'pillar'], [71, 'stack'],
      [73, 'stack'], [79, 'crane'], [83, 'billboard'], [89, 'stack'], [97, 'rocket'],
      // The big machines (2026-12-07): war machines and titans where spires stood (101 to 199), spires from 211.
      // (67 to 97 keep the huge ladder's kinds here: which of them are machines is the rules' hash, per row and lane.)
      [101, 'war'], [139, 'war'], [149, 'titan'], [199, 'titan'], [211, 'spire'], [997, 'spire'],
    ];
    for (const [p, kind] of expected) expect(kindForLevel(p, tuning), `prime ${p}`).toBe(kind);
    expect(kindForLevel(101, { ...tuning, bigMachines: false })).toBe('spire');
    expect(OBSTACLE_SHAPE.industry).toMatchObject({ halfLength: 6.5, halfWidth: 1.1 });
    expect(OBSTACLE_SHAPE.war).toMatchObject({ halfLength: 6.0, halfWidth: 1.1 });
    expect(OBSTACLE_SHAPE.titan).toMatchObject({ halfLength: 8.0, halfWidth: 1.1 });
    expect(OBSTACLE_SHAPE.carClass).toMatchObject({ halfLength: 1.75, halfWidth: 0.72 });
    expect(OBSTACLE_SHAPE.vanClass).toMatchObject({ halfLength: 2.5, halfWidth: 0.9 });
    expect(OBSTACLE_SHAPE.truck).toMatchObject({ halfLength: 4.25, halfWidth: 1.05 });
    expect(OBSTACLE_SHAPE.heavy).toMatchObject({ halfLength: 5.5, halfWidth: 1.1 });
    expect(OBSTACLE_SHAPE.wreck).toMatchObject({ halfLength: OBSTACLE_SHAPE.barrier.halfLength, halfWidth: OBSTACLE_SHAPE.barrier.halfWidth });
  });

  it('keeps the old ladder when switched off', () => {
    expect(kindForLevel(13, OFF)).toBe('car');
    expect(kindForLevel(17, OFF)).toBe('van');
    expect(kindForLevel(37, OFF)).toBe('stack');
    expect(kindForLevel(67, OFF)).toBe('spire');
  });

  it('stands each class taller than the class below, never a prime lower than the one before', () => {
    for (let i = 1; i < 60; i++) {
      const a = nthPrime(i - 1);
      const b = nthPrime(i);
      // With the big machines, 67 to 97 is a class of machines (CLASS_SHAPE.industry) that keeps the huge
      // ladder's things alongside; those still rise prime by prime (below), and the class is compared by its machines.
      const height = (p: number) => (classForLevel(p) === 'industry' ? CLASS_SHAPE.industry.height : obstacleHeight(p, tuning));
      const ha = height(a);
      const hb = height(b);
      if (classForLevel(a) === classForLevel(b) && classForLevel(a) !== 'huge') expect(hb, `${a} and ${b}`).toBe(ha);
      else expect(hb, `${a} then ${b}`).toBeGreaterThan(ha);
    }
    for (let i = primeIndex(67) + 1; i <= primeIndex(97); i++) {
      expect(obstacleHeight(nthPrime(i), tuning), `the ladder's ${nthPrime(i)}`).toBeGreaterThan(obstacleHeight(nthPrime(i - 1), tuning));
    }
  });
});

describe('two-lane obstacles', () => {
  it('judges each column by its own number', () => {
    // A lone 19 meets a piece of 17 | 19: in the 17's lane it smashes it, in the 19's lane it is hit.
    for (const [lane, kind] of [[1, 'smash'], [2, 'hit']] as const) {
      const s = quiet(19);
      s.lead = s.leadX = s.prevLeadX = lane;
      pair(s, 1, 6, 17, 19);
      const ev = run(s, 1);
      const met = ev.filter((e) => e.type === 'smash' || e.type === 'hit');
      expect(met.map((e) => e.type), `lane ${lane}`).toEqual([kind]);
      expect((met[0] as { obstacle: Obstacle }).obstacle.level).toBe(lane === 1 ? 17 : 19);
    }
  });

  it('lets nothing slip between the two halves, even halfway through a lane change', () => {
    // Held exactly between the two columns: both halves meet the bike.
    const s = quiet(2);
    s.lead = 1;
    s.leadX = s.prevLeadX = 1.5;
    s.factors = factorise(23);
    s.score = 23;
    pair(s, 1, 4, 17, 19);
    let met = 0;
    for (let i = 0; i < 60; i++) {
      s.leadX = s.prevLeadX = 1.5;
      for (const e of step(s, [], STILL)) if (e.type === 'smash' || e.type === 'hit') met++;
    }
    expect(met).toBeGreaterThan(0);
    // Crossing from one lane to the other just as the piece arrives, at every timing: always met.
    for (let lead = 0; lead < 30; lead++) {
      const r = quiet(23);
      r.lead = r.leadX = r.prevLeadX = 1;
      pair(r, 1, 12 + lead * 0.4, 17, 19);
      const ev = run(r, 1.5, STILL, (i) => (i === 0 ? [RIGHT] : []));
      expect(ev.some((e) => e.type === 'smash' || e.type === 'hit'), `lead ${lead}`).toBe(true);
    }
  });

  it('leaves at least one lane open in every row, pairs only blocked neighbours of one class, and appears as a minority', () => {
    let pairs = 0;
    let singles = 0;
    for (const seed of [3, 77, 1234, 9]) {
      const { seen } = collect(seed, tuning, 200);
      const rows = new Map<string, Set<number>>();
      for (const { o, road, fork } of seen.values()) {
        if (o.wall !== undefined) continue;
        const side = fork && o.d >= fork.d ? (o.lane > fork.boundary ? 'r' : 'l') : '';
        const key = `${o.row}${side}`;
        if (!rows.has(key)) rows.set(key, new Set());
        // (a lifting foot's lane counts open: tuning.liftOpens, Ed 2026-12-10)
        if (!(o.foot?.kind === 'lift' && o.foot.lane === o.lane)) rows.get(key)!.add(o.lane);
        void road;
        if (o.pair !== undefined) {
          pairs++;
          const other = seen.get(o.pair);
          expect(other, `partner of ${o.id}`).toBeDefined();
          expect(Math.abs(other!.o.lane - o.lane)).toBe(1);
          expect(other!.o.row).toBe(o.row);
          expect(other!.o.d).toBe(o.d);
          expect(classForLevel(other!.o.level)).toBe(classForLevel(o.level));
          expect(o.kind).not.toBe('rider');
        } else if (o.kind !== 'rider') singles++;
      }
      for (const [key, lanes] of rows) {
        const first = [...seen.values()].find((x) => `${x.o.row}${x.fork && x.o.d >= x.fork.d ? (x.o.lane > x.fork.boundary ? 'r' : 'l') : ''}` === key)!;
        const width = first.road.right - first.road.left + 1;
        expect(lanes.size, `row ${key}`).toBeLessThan(Math.max(2, width));
      }
    }
    expect(pairs).toBeGreaterThan(20);
    // A minority: well under a third of the obstacles are halves of two-lane pieces.
    expect(pairs / (pairs + singles)).toBeLessThan(0.33);
  });

  it('never straddles a fork\'s split or a merge seam', () => {
    for (const seed of [3, 77, 1234, 9, 42]) {
      const { seen } = collect(seed, tuning, 200);
      for (const { o, road, before, after, fork } of seen.values()) {
        if (o.pair === undefined) continue;
        const lanes = [o.lane, o.pairLane!];
        for (const r of [road, before, after]) for (const l of lanes) expect(l >= r.left && l <= r.right, `pair ${o.id} at ${o.d}`).toBe(true);
        if (fork && o.d >= fork.d - 60) expect(Math.min(...lanes) > fork.boundary || Math.max(...lanes) <= fork.boundary, `pair ${o.id} by the fork`).toBe(true);
      }
    }
  });

  it('keeps the jump ramps\' clear stretch, and never forms part of a smash wall', () => {
    for (const seed of [3, 77, 1234]) {
      const s = createState(seed, tuning);
      for (let i = 0; i < 200 / STEP; i++) {
        s.alive = true;
        step(s, [], tuning);
        for (const o of s.obstacles) {
          if (o.pair === undefined) continue;
          expect(o.wall).toBeUndefined();
          for (const r of s.ramps) if (Math.abs(o.lane - r.lane) < 0.6) expect(Math.abs(o.d - r.d)).toBeGreaterThanOrEqual(tuning.rampClear);
        }
      }
    }
  });

  it('is deterministic', () => {
    const a = collect(3, tuning, 120);
    const b = collect(3, tuning, 120);
    const sig = (m: typeof a.seen) => [...m.values()].map(({ o }) => `${o.id}:${o.lane}:${o.d.toFixed(3)}:${o.level}:${o.pair ?? ''}:${o.kind}`).join('|');
    expect(sig(a.seen)).toBe(sig(b.seen));
    expect(a.s.score).toBe(b.s.score);
  });
});

describe('mixed smash walls', () => {
  // (Without the extra big obstacles below 200, tuning.bigVariety: they came after this was measured.)
  const WALLS = { ...tuning, wallGapMin: 6, wallGapMax: 8, wallFirstRow: 4, wallFirstSpread: 2, bigVariety: 0 };

  it.each([
    ['with the old fairness rule, keeps it fair', true],
    ['without it (Ed, 2026-12-08), wherever the row has big primes for its sides', false],
  ])('makes about one wall in four a gate of the small prime among ordinary big lanes: %s', (_name, fairness) => {
    let walls = 0;
    let mixed = 0;
    for (const seed of [3, 77, 1234, 9, 42, 5]) {
      const s = createState(seed, { ...WALLS, wallFairness: fairness });
      const done = new Set<number>();
      for (let i = 0; i < 240 / STEP; i++) {
        s.alive = true;
        const score = s.score;
        step(s, [], { ...WALLS, wallFairness: fairness });
        for (const w of s.walls) {
          if (done.has(w.id)) continue;
          done.add(w.id);
          walls++;
          // A mixed row (test/mixedRows.test.ts) takes the place of a one-prime wall, never of a gate wall.
          if (w.primes) continue;
          const parts = s.obstacles.filter((o) => o.wall === w.id);
          if (!w.gate) {
            for (const o of parts) expect(o.level).toBe(w.prime);
            continue;
          }
          mixed++;
          const width = w.gate.right - w.gate.left + 1;
          expect(width === 1 || width === 2).toBe(true);
          expect(w.gate.left).toBeGreaterThanOrEqual(w.left);
          expect(w.gate.right).toBeLessThanOrEqual(w.right);
          // Two lanes wide on a road of five or more, one lane otherwise.
          expect(width).toBe(w.right - w.left + 1 >= 5 ? 2 : 1);
          // The gate carries the wall's prime; the big lanes ordinary primes, always bigger than it.
          for (const o of parts) {
            if (o.lane >= w.gate.left && o.lane <= w.gate.right) expect(o.level).toBe(w.prime);
            else expect(o.level).toBeGreaterThan(w.prime);
          }
          // Fair: a score within the usual swipes clears the gate with a formation that fits through it.
          if (fairness) expect(wallSolution(score, w.prime, width, WALLS.wallMaxSwipes), `wall ${w.id} at score ${score}`).not.toBeNull();
        }
      }
    }
    expect(walls).toBeGreaterThan(40);
    expect(mixed / walls).toBeGreaterThan(0.12);
    expect(mixed / walls).toBeLessThan(0.4);
  });

  it('is cleared by riding through the gate on a number that breaks it', () => {
    // A wall of 2s, gate in lane 2: a lone 3 lined up on the gate clears it and the rest comes down.
    const s = quiet(3, { ...STILL, mixedWalls: true });
    s.lead = s.leadX = s.prevLeadX = 2;
    const w = { id: s.nextId++, d: s.dist + 10, prime: 2, left: 0, right: 4, smashed: 0, hits: 0, done: false, gate: { left: 2, right: 2 } };
    s.walls.push(w);
    for (let lane = 0; lane <= 4; lane++) put(s, lane, 10, lane === 2 ? 2 : 37, { wall: w.id });
    const ev = run(s, 1);
    expect(ev.some((e) => e.type === 'wallCleared')).toBe(true);
    expect(ev.some((e) => e.type === 'hit')).toBe(false);
  });
});

describe('switched off', () => {
  it('places no two-lane pieces and no gates', () => {
    for (const seed of [3, 77]) {
      const { s, seen } = collect(seed, { ...OFF, wallGapMin: 6, wallGapMax: 8 }, 120);
      for (const { o } of seen.values()) expect(o.pair).toBeUndefined();
      for (const w of s.walls) expect(w.gate).toBeUndefined();
    }
  });
});

describe('variety on the road', () => {
  // Ed (2026-12-06): never the very same obstacle (the same variant, build, paint and angle) within 30 s.
  // Below the huge ones that holds by construction (two alike are VARIATIONS ids apart); the huge ladder has
  // 16 variations each, so the same tower can now and then come back sooner.
  it('never shows the same obstacle twice within 30 s below the huge ones, and rarely even those', async () => {
    const { pickVariant, variationOf, HUGE_VARIATIONS } = await import('../src/render/obstacleCatalogue');
    for (const score of [2, 15, 60, 210]) {
      let huge = 0;
      let hugeAgain = 0;
      for (const seed of [1, 2]) {
        const s = createState(seed, { ...tuning, startScore: score });
        const last = new Map<string, number>();
        const seen = new Set<number>();
        for (let i = 0; i < 180 / STEP; i++) {
          s.alive = true;
          if (s.score !== score) {
            s.score = score;
            s.factors = factorise(score);
          }
          step(s, [], tuning);
          const now = i * STEP;
          for (const o of s.obstacles) {
            if (seen.has(o.id) || o.kind === 'rider' || o.wall !== undefined) continue;
            seen.add(o.id);
            if (o.pair !== undefined && o.pairLane! < o.lane) continue;
            // A three-lane titan is drawn by its leftmost lane (and big machines are picked by their kind).
            if (o.trio && o.trio[0] !== o.id) continue;
            const p = pickVariant(o.level, o.id, o.trio ? 3 : o.pair !== undefined ? 2 : 1, o.kind);
            const cls = o.kind === 'industry' || o.kind === 'war' || o.kind === 'titan' ? o.kind : classForLevel(o.level);
            const key = p ? `${p.variant.id}:${p.build}:${cls}:${variationOf(o.id)}` : `huge:${o.level}:${variationOf(o.id) % HUGE_VARIATIONS}`;
            const prev = last.get(key);
            // Counted against everything from 67 up (big machines, 2026-12-07): the huge ladder's towers are now
            // a fifth of 67 to 97 (and spires only from 211), so it is the share of all the big things the eye
            // meets that is a tower seen again within 30 s.
            if (!p || o.level >= 67) huge++;
            if (prev !== undefined && now - prev < 30) {
              if (p) expect.fail(`${key} again after ${(now - prev).toFixed(1)} s at score ${score}`);
              hugeAgain++;
            }
            last.set(key, now);
          }
        }
      }
      if (huge) expect(hugeAgain / huge, `score ${score}`).toBeLessThan(0.05);
    }
  });
});
