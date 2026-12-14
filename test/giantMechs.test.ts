/**
 * The giant mechs, the fortress class (Ed, 2026-12-10, question 567 and his mech rulings to the builder: "a lift counts
 * as an open lane, so lifting mechs may fill a road that just fits them (2 on 2, 4 on 4) if the lift is fair; five-lane
 * mechs with two-lane feet either side and the middle open; three-lane mechs with one-lane feet either side and the
 * middle open; every foot stays, lifts or stomps"). tuning.mechGiants, liftOpens; sim.ts giantUp, liftFair.
 */
import { describe, expect, it } from 'vitest';
import { createState, footOpen, giantFeet, passageOf, roadAt, step, STEP, trioParts, type Obstacle, type SimEvent, type SimState } from '../src/sim/sim';
import { isPrime } from '../src/sim/primes';
import { tuning as base, type Tuning } from '../src/sim/tuning';

/** Ride a seeded run on at its number with nothing happening to the bikes, gathering obstacles as first placed. */
function ride(seed: number, t: Tuning, steps: number, watch?: (s: SimState, ev: SimEvent[]) => void): { s: SimState; seen: Map<number, Obstacle>; roads: Map<number, { left: number; right: number }> } {
  const s = createState(seed, t);
  s.proved = true;
  const seen = new Map<number, Obstacle>();
  const roads = new Map<number, { left: number; right: number }>();
  for (let i = 0; i < steps; i++) {
    const ev = step(s, [], t);
    for (const o of s.obstacles) {
      if (seen.has(o.id)) continue;
      seen.set(o.id, { ...o, foot: o.foot ? { ...o.foot } : undefined });
      const r = roadAt(s, o.d);
      roads.set(o.id, { left: r.left, right: r.right });
    }
    watch?.(s, ev);
  }
  return { s, seen, roads };
}

// Colossi from 211: numbers where the rows are full of them. Giants every time they can, for the shapes and the rules.
// (the colossi's giants: from rules 24 the titans and war machines have their own, tuning.mechGiantsLow, test/mechsLower.test.ts)
// (recorded before the city's top speed was flattened, rules 25: with the curve as it was)
const OFTEN = { ...base, speedTopFactor: 1, mechGiants: 1, hyperspace: false, mechGiantsLow: 0 };
const NUMBERS = [1e4, 1e6, 3e9];

function giants(seen: Map<number, Obstacle>): Map<string, Obstacle[]> {
  const out = new Map<string, Obstacle[]>();
  for (const o of seen.values()) if (o.giant) out.set(o.trio!.join(','), [...(out.get(o.trio!.join(',')) ?? []), o]);
  return out;
}

describe('giant mechs: placing', () => {
  const runs = NUMBERS.flatMap((n) => [1, 2, 3].map((seed) => ride(seed, { ...OFTEN, startScore: n }, 60 * 90)));

  it('come up across three, four and five lanes, a foot either side, each lane a colossus of its own prime', () => {
    const shapes = new Set<number>();
    let count = 0;
    for (const r of runs) {
      for (const parts of giants(r.seen).values()) {
        count++;
        const o = parts[0];
        const n = o.giant!;
        shapes.add(n);
        const lanes = o.trioLanes!;
        expect(lanes.length).toBe(n);
        expect(o.trio!.length).toBe(n);
        for (let i = 1; i < n; i++) expect(lanes[i]).toBe(lanes[0] + i);
        // The lanes under its feet, and only those, are obstacles; the middle of a three- or five-lane one is open.
        const feet = giantFeet(n, lanes).flat();
        expect(parts.map((p) => p.lane).sort((a, b) => a - b)).toEqual(feet);
        const middle = passageOf(o);
        expect(middle === undefined).toBe(n === 4);
        expect(trioParts(o).length).toBe(feet.length);
        for (const p of parts) {
          expect(p.kind).toBe('colossus');
          expect(p.level).toBeGreaterThanOrEqual(211);
          expect(isPrime(p.level)).toBe(true);
          expect(p.d).toBe(o.d);
          expect(p.giant).toBe(n);
          expect(p.trio).toEqual(o.trio);
        }
        expect(new Set(parts.map((p) => p.level)).size).toBe(parts.length);
        // On one road, the whole of it on the road.
        const road = r.roads.get(o.id)!;
        expect(lanes[0]).toBeGreaterThanOrEqual(road.left);
        expect(lanes[n - 1]).toBeLessThanOrEqual(road.right);
        // Nothing else in the row stands in its open middle.
        if (middle !== undefined) {
          // (nothing at all, the fighting pairs' opponents included: tuning.duelPairs)
          // (beside it in its row: a fighting pair's opponent down the road, rules 27, keeps its row's number 30 m and more nearer)
          for (const x of r.seen.values()) if (x.row === o.row && x.kind !== 'rider' && !x.giant && Math.abs(x.d - o.d) < 20) expect(Math.abs(x.lane - middle)).toBeGreaterThan(0.5);
        }
      }
    }
    expect(count).toBeGreaterThan(30);
    expect([...shapes].sort()).toEqual([3, 4, 5]);
  });

  it('each foot stays, stomps or lifts, both lanes of a two-lane foot alike', () => {
    const kinds = { stay: 0, stomp: 0, lift: 0 };
    for (const r of runs) {
      for (const parts of giants(r.seen).values()) {
        for (const foot of giantFeet(parts[0].giant!, parts[0].trioLanes!)) {
          const here = foot.map((lane) => parts.find((p) => p.lane === lane)!);
          const kind = here[0].foot?.kind ?? 'stay';
          kinds[kind]++;
          for (const p of here) {
            expect(p.foot?.kind ?? 'stay').toBe(kind);
            if (p.foot) expect(p.foot.lane).toBe(p.lane);
          }
        }
      }
    }
    for (const k of ['stay', 'stomp', 'lift'] as const) expect(kinds[k], k).toBeGreaterThan(10);
  });

  it('leaves its road a way through when the bikes meet it, a lifted foot counting open only within reach of every lane', () => {
    let leaning = 0;
    // (and on the rules before 30, where a giant could lift both feet: most of the rows leaning on a lift were those)
    const older = NUMBERS.flatMap((n) => [1, 2, 3].map((seed) => ride(seed, { ...OFTEN, giantOneFootDown: false, startScore: n }, 60 * 90)));
    for (const r of [...runs, ...older]) {
      const rows = new Map<string, Obstacle[]>();
      for (const o of r.seen.values()) {
        if (o.wall !== undefined) continue;
        const road = r.roads.get(o.id)!;
        const key = `${o.row}:${road.left}:${road.right}`;
        rows.set(key, [...(rows.get(key) ?? []), o]);
      }
      for (const [key, os] of rows) {
        if (!os.some((o) => o.giant)) continue;
        const [, left, right] = key.split(':').map(Number);
        const shut = (l: number, lifted: boolean): boolean => os.some((o) => Math.abs(o.lane - l) < 0.6 && !(lifted && o.foot?.kind === 'lift' && o.foot.lane === o.lane));
        const open: number[] = [];
        let openDown = 0;
        for (let l = left; l <= right; l++) {
          if (!shut(l, true)) open.push(l);
          if (!shut(l, false)) openDown++;
        }
        expect(open.length, key).toBeGreaterThan(0);
        if (openDown === 0) {
          leaning++;
          for (let l = left; l <= right; l++) expect(open.some((x) => Math.abs(x - l) <= 2), `${key} lane ${l}`).toBe(true);
        }
      }
    }
    // Some rows lean on a lift (a road that just fits the mech): Ed's "4 on 4".
    expect(leaning).toBeGreaterThan(0);
  });

  it('switched off, none; and none below the colossi', () => {
    for (const r of [ride(1, { ...base, mechGiants: 0, startScore: 1e6 }, 60 * 60), ride(1, { ...OFTEN, startScore: 160 }, 60 * 60)]) {
      expect([...r.seen.values()].some((o) => o.giant)).toBe(false);
    }
  });
});

describe('giant mechs: meeting one', () => {
  /**
   * A giant mech of `n` lanes standing `ahead` metres before the bike (a 2, alone), the bike under its lane `at` (0 its
   * left lane), its feet doing `does`, moved already when `done`.
   */
  function meets(n: 3 | 4 | 5, at: number, does: ('stay' | 'stomp' | 'lift')[], done: boolean): { met: boolean; s: SimState } {
    const t = { ...base, mechGiants: 0, mechStomp: 0, mechLift: 0, hyperspace: false, laneCount: 9, startScore: 2 };
    const s = createState(3, t);
    s.obstacles = [];
    s.nextRowD = 1e9;
    const L = Math.round(s.lead) - at;
    const lanes = Array.from({ length: n }, (_, i) => L + i);
    const ids = lanes.map((_, i) => 9000 + i);
    giantFeet(n, lanes).forEach((foot, i) => {
      for (const lane of foot) {
        const o: Obstacle = {
          id: ids[lanes.indexOf(lane)], kind: 'colossus', row: 0, lane, d: s.dist + 8, level: 1000003, size: 1, passed: false, v: 0, targetV: 0, targetLane: lane, signal: 0, think: 0,
          trio: ids, trioLanes: lanes, giant: n,
        };
        if (does[i] !== 'stay') o.foot = { kind: does[i] as 'stomp' | 'lift', lane, done };
        s.obstacles.push(o);
      }
    });
    const before = s.obstacles.map((o) => ({ ...o, foot: o.foot && { ...o.foot } }));
    const ev: SimEvent[] = [];
    for (let i = 0; i < 1 / STEP; i++) ev.push(...step(s, [], t));
    s.obstacles = before;
    return { met: ev.some((e) => (e.type === 'hit' || e.type === 'smash') && e.obstacle.id >= 9000), s };
  }

  it('a bike in the open middle rides under it; under a planted foot it meets it', () => {
    expect(meets(3, 1, ['stay', 'stay'], false).met).toBe(false);
    expect(meets(5, 2, ['stay', 'stay'], false).met).toBe(false);
    for (const n of [3, 4, 5] as const) for (const at of [0, n - 1]) expect(meets(n, at, ['stay', 'stay'], false).met, `${n} at ${at}`).toBe(true);
  });

  it('a lifted foot\'s lanes are open, both lanes of a two-lane foot; a stomped one\'s are solid', () => {
    const { s } = meets(4, 0, ['lift', 'stay'], true);
    expect(s.obstacles.filter((o) => footOpen(o)).map((o) => o.lane - s.obstacles[0].lane)).toEqual([0, 1]);
    for (const at of [0, 1]) expect(meets(4, at, ['lift', 'stay'], true).met, `lifted, lane ${at}`).toBe(false);
    for (const at of [2, 3]) expect(meets(4, at, ['lift', 'stay'], true).met, `planted, lane ${at}`).toBe(true);
    // A stomp not yet down is open (it comes down once the bikes are within footDistance: mechFeet.test.ts); down, solid.
    const raised = meets(5, 4, ['stay', 'stomp'], false).s;
    expect(raised.obstacles.filter((o) => footOpen(o)).map((o) => o.lane - raised.obstacles[0].lane)).toEqual([3, 4]);
    expect(meets(5, 4, ['stay', 'stomp'], true).met).toBe(true);
  });
});
