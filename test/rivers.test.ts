import { describe, expect, it } from 'vitest';
import { BRIDGE_KINDS, bridgeKind, bridgeSpan, cityOpen, crossingAt, inWindow, planCrossing, RIVER, RiverPlanner, towerHash, towerScale, type Crossing } from '../src/render/rivers';
import { createState, resetScore, step, type SimState } from '../src/sim/sim';
import { tuning as baseTuning } from '../src/sim/tuning';

/** How far ahead of the bikes the city's towers first rise into view (the far end of the middle row's rise, the latest of the three). */
const TOWERS_VISIBLE = 560;
/** The least distance ahead a stretch's merge is known at (see RiverPlanner): connectorMin + spawnAhead + 300, less a step's riding. */
const KNOWN = 360 + 320 + 300 - 10;
/** Stretch starts (merges) where a crossing may fall: spread through the windows of RIVER.every. */
const merge = (i: number) => RIVER.phase + Math.floor(i / 50) * RIVER.every + ((i % 50) / 50) * RIVER.window + 0.37;

describe('where river crossings fall', () => {
  it('decides from the stretch between a merge and the next fork alone, the same every time', () => {
    for (let i = 0; i < 300; i++) {
      const from = merge(i);
      const to = from + 700 + ((i * 97) % 700);
      expect(planCrossing(from, to, 0.6, KNOWN)).toEqual(planCrossing(from, to, 0.6, KNOWN));
    }
  });

  it('puts the whole crossing, thinning city included, inside the stretch, clear of the merge and the next fork', () => {
    let n = 0;
    for (let i = 0; i < 2000; i++) {
      const from = merge(i);
      const to = from + 700 + ((i * 131) % 701);
      const c = planCrossing(from, to, 1, KNOWN);
      if (!c) continue;
      n++;
      expect(c.end - c.start).toBeCloseTo(RIVER.length, 6);
      expect(c.start - RIVER.bank - RIVER.approach).toBeGreaterThan(from);
      expect(c.end + RIVER.bank + RIVER.exit + RIVER.forkClear).toBeLessThanOrEqual(to + 1e-9);
    }
    expect(n).toBeGreaterThan(1300);
  });

  it('only falls on stretches whose merge is in the window of each RIVER.every metres', () => {
    let n = 0;
    for (let i = 0; i < 4000; i++) {
      const from = 1000 + i * 913.37;
      if (planCrossing(from, from + 1400, 1, KNOWN)) {
        n++;
        expect(inWindow(from)).toBe(true);
      }
    }
    expect(n / 4000).toBeGreaterThan((RIVER.window / RIVER.every) * 0.85);
    expect(n / 4000).toBeLessThan((RIVER.window / RIVER.every) * 1.15);
  });

  it('is known before the first tower it thins could have risen into view', () => {
    for (let i = 0; i < 2000; i++) {
      const from = merge(i);
      const c = planCrossing(from, from + 1400, 1, KNOWN);
      if (!c) continue;
      expect(c.start - RIVER.bank - RIVER.approach - (from - KNOWN)).toBeGreaterThanOrEqual(TOWERS_VISIBLE);
    }
  });

  it('has none where the stretch is too short, none at a share of 0, and a bigger share keeps every crossing of a smaller one', () => {
    expect(planCrossing(merge(3), merge(3) + 700, 1, KNOWN)).toBeNull();
    for (let i = 0; i < 500; i++) {
      const from = merge(i);
      const to = from + 1400;
      expect(planCrossing(from, to, 0, KNOWN)).toBeNull();
      const small = planCrossing(from, to, 0.3, KNOWN);
      if (small) expect(planCrossing(from, to, 0.7, KNOWN)).toEqual(small);
    }
  });

  it('comes at about the share asked where there is room', () => {
    let n = 0;
    for (let i = 0; i < 4000; i++) if (planCrossing(merge(i), merge(i) + 1400, 0.5, KNOWN)) n++;
    expect(n / 4000).toBeGreaterThan(0.45);
    expect(n / 4000).toBeLessThan(0.55);
  });
});

describe('the kind of bridge', () => {
  it('comes from the crossing alone, and every kind turns up about as often', () => {
    const count = new Map<string, number>();
    for (let i = 0; i < 3000; i++) {
      const c = { start: 4000 + i * 3123.7, end: 4000 + i * 3123.7 + RIVER.length };
      expect(bridgeKind(c)).toBe(bridgeKind({ ...c }));
      count.set(bridgeKind(c), (count.get(bridgeKind(c)) ?? 0) + 1);
    }
    for (const k of BRIDGE_KINDS) expect(count.get(k)! / 3000).toBeGreaterThan(0.8 / BRIDGE_KINDS.length);
  });
});

describe('how the city thins towards the river', () => {
  const c: Crossing = { start: 10000, end: 10000 + RIVER.length };

  it('is the full city far from a crossing and wide open over it, banks included', () => {
    expect(cityOpen(5000, [c])).toBe(0);
    expect(cityOpen(c.start - RIVER.bank - RIVER.approach - 1, [c])).toBe(0);
    expect(cityOpen(c.end + RIVER.bank + RIVER.exit + 1, [c])).toBe(0);
    for (let D = c.start - RIVER.bank; D <= c.end + RIVER.bank; D += 7) expect(cityOpen(D, [c])).toBe(1);
    expect(cityOpen(5000, [])).toBe(0);
  });

  it('opens and closes smoothly, never jumping', () => {
    let last = 0;
    for (let D = c.start - 400; D < c.start; D += 0.5) {
      const k = cityOpen(D, [c]);
      expect(k).toBeGreaterThanOrEqual(last - 1e-12);
      expect(Math.abs(k - last)).toBeLessThan(0.01);
      last = k;
    }
    for (let D = c.end; D < c.end + 400; D += 0.5) {
      const k = cityOpen(D, [c]);
      expect(k).toBeLessThanOrEqual(last + 1e-12);
      expect(Math.abs(k - last)).toBeLessThan(0.01);
      last = k;
    }
  });

  it('thins tower by tower: untouched at 0, some gone and some standing (lower) part way, every one gone at 1', () => {
    const hashes = Array.from({ length: 400 }, (_, i) => towerHash(i * 30, i % 2 ? 1 : -1));
    for (const h of hashes) {
      expect(h).toBeGreaterThanOrEqual(0);
      expect(h).toBeLessThan(1);
      // Exactly 1 with nothing open, so the city draws as it always did.
      expect(towerScale(0, h)).toBe(1);
      expect(towerScale(1, h)).toBe(0);
    }
    const half = hashes.map((h) => towerScale(0.5, h));
    const gone = half.filter((k) => k === 0).length;
    const standing = half.filter((k) => k > 0.5).length;
    expect(gone).toBeGreaterThan(40);
    expect(standing).toBeGreaterThan(40);
    // Spread evenly: about half below one half.
    const low = hashes.filter((h) => h < 0.5).length;
    expect(low).toBeGreaterThan(160);
    expect(low).toBeLessThan(240);
    // Each tower only ever gets lower as the city opens.
    for (const h of hashes.slice(0, 50)) {
      let last = 1;
      for (let k = 0; k <= 1.0001; k += 0.01) {
        const s = towerScale(k, h);
        expect(s).toBeLessThanOrEqual(last + 1e-12);
        last = s;
      }
    }
  });

  it('gives each side of the road its own towers', () => {
    let differ = 0;
    for (let i = 0; i < 100; i++) if (towerHash(i * 30, -1) !== towerHash(i * 30, 1)) differ++;
    expect(differ).toBeGreaterThan(95);
  });

  it('finds the crossing a distance is on, deck and banks', () => {
    expect(crossingAt(c.start + 10, [c])).toBe(c);
    expect(crossingAt(c.start - 5, [c], RIVER.bank)).toBe(c);
    expect(crossingAt(c.start - 50, [c])).toBeNull();
  });
});

describe('river crossings over seeded runs', () => {
  /** Ride a seeded run to `far` metres, planning crossings as the drawing would, and note every fork. */
  function ride(seed: number, far: number, from = 0) {
    // (Held at the obstacles of rules 9: the crossings follow the merges, which follow the run's random numbers, so any
    // rule that changes a row moves them. With the giant mechs and lifts counted open, rules 10, these twelve runs had a
    // crossing every 8.6 km rather than about 7; the river's own rules are unchanged. Register #12, "Forks share the
    // obstacle rows' random numbers". Likewise riders keeping the last lane through, rules 14: off here;
    // and hyperspace's easing of a fall in speed, rules 23, which moves these twelve runs from 7.9 to 9.8 km a crossing and
    // the next twelve from 7.9 to 8.1: over 36 seeds 7.4 and 8.0.)
    const t = { ...baseTuning, hyperspaceEaseOver: Infinity, mechGiants: 0, liftOpens: false, riderKeepsWay: false, passable: false, wideKeepsOpen: false };
    const s: SimState = createState(seed, t);
    const planner = new RiverPlanner();
    const forks = new Map<number, number>();
    const plannedAt: number[] = [];
    while (s.dist < far) {
      if (s.fork) forks.set(s.fork.d, s.fork.joinD);
      if (s.dist >= from) {
        const before = planner.all().length;
        planner.update(s, t, 1);
        for (let k = before; k < planner.all().length; k++) plannedAt.push(s.dist);
      }
      const events = step(s, [], t);
      if (events.some((e) => e.type === 'hit' || e.type === 'forcedOff')) resetScore(s, t);
    }
    return { crossings: planner.all(), forks, plannedAt };
  }

  it('never crosses a fork or a merge, and keeps the thinning city clear of both', () => {
    let total = 0;
    let metres = 0;
    // Twelve seeds (six until no-obstacles-on-the-run-up, 2026-12-07): crossings follow the merges, which follow
    // the run's random numbers, so six 40 km runs swung between about 6 and 10 km a crossing as other rules moved
    // those numbers (34 crossings on main, 25 with run-ups kept clear); twelve give 64 and 65.
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]) {
      const { crossings, forks, plannedAt } = ride(seed, 40000);
      metres += 40000;
      total += crossings.length;
      crossings.forEach((c, i) => {
        // Decided before the first tower it thins could have risen into view.
        expect(c.start - RIVER.bank - RIVER.approach - plannedAt[i]).toBeGreaterThanOrEqual(TOWERS_VISIBLE);
      });
      for (const c of crossings) {
        const lo = c.start - RIVER.bank - RIVER.approach;
        const hi = c.end + RIVER.bank + RIVER.exit + RIVER.forkClear;
        for (const [d, joinD] of forks) {
          // Neither the fork, nor its merge, nor anything between them (ramps, broken decks, the branch bending away).
          expect(joinD < lo || d > hi).toBe(true);
        }
      }
      // Crossings never overlap one another.
      // Crossings never come close together: about RIVER.every apart, never under every − window.
      for (let i = 1; i < crossings.length; i++) expect(crossings[i].start - crossings[i - 1].start).toBeGreaterThan(RIVER.every - RIVER.window);
    }
    // About one every 5 to 8 km (a couple of minutes at a typical 45 to 55 m/s).
    const every = metres / total;
    expect(every).toBeGreaterThan(5000);
    expect(every).toBeLessThan(8000);
  }, 60000);

  it('is the same run after run with the same seed, and the same when the drawing starts part way', () => {
    // Seed 11: with obstacle variety (2026-12-06) seed 7's road no longer reaches a crossing in 30 km.
    // The planner reads only the road, but the road's forks and merges come from the same random
    // numbers as the rows, so anything that changes the rows' spacing (the speed follows the number,
    // and two-lane pieces and mixed walls change what hits you) moves them. Over 12 other seeds the
    // count of crossings was 61 with obstacle variety and 50 without: none lost, only moved.
    const a = ride(11, 30000);
    const b = ride(11, 30000);
    expect(b.crossings).toEqual(a.crossings);
    const late = ride(11, 30000, 9000);
    // Every crossing still ahead when the late planner started is planned just the same.
    const ahead = a.crossings.filter((c) => c.start - RIVER.bank - RIVER.approach > 9000 + 2000);
    expect(ahead.length).toBeGreaterThan(0);
    for (const c of ahead) expect(late.crossings).toContainEqual(c);
  }, 60000);

  it('plans nothing at all at a slider of 0', () => {
    const t = { ...baseTuning };
    const s = createState(3, t);
    const planner = new RiverPlanner();
    while (s.dist < 20000) {
      expect(planner.update(s, t, 0)).toEqual([]);
      step(s, [], t);
    }
    expect(planner.all()).toEqual([]);
  }, 60000);
});

describe('a bridge is as wide as the road that crosses it (Ed, 2026-12-10, seed 6046: "a strange empty lane on the right")', () => {
  it('spans the road\'s lanes and its margins, centred on it', () => {
    const corridor = { lanes: 9, origin: -1, laneWidth: 4 };
    // The whole corridor: half its width, at its centre (as every bridge was built before).
    expect(bridgeSpan([{ d: 0, left: -1, right: 7 }], { start: 100 }, corridor)).toEqual({ half: 9 * 4 / 2 + 0.7, x: 0 });
    // Ed's road, lanes -1 to 2 of -1 to 7: four lanes wide, its centre 10 m left of the corridor's.
    expect(bridgeSpan([{ d: 0, left: -1, right: 7 }, { d: 50, left: -1, right: 2 }], { start: 100 }, corridor)).toEqual({ half: 8.7, x: -10 });
  });

  it('carries one road, with one set of edges, from quay to quay, on every crossing of long runs', () => {
    // So a bridge built for the road where it starts fits that road all the way across.
    let crossed = 0;
    let narrower = 0;
    // (five seeds: crossings follow the merges, and since the one fairness check, rules 20, four gave five crossings)
    for (const seed of [6046, 1, 2, 3, 4]) {
      const t = { ...baseTuning };
      const s: SimState = createState(seed, t);
      const planner = new RiverPlanner();
      const checked = new Set<number>();
      while (s.dist < 30000) {
        const events = step(s, [], t);
        if (events.some((e) => e.type === 'hit' || e.type === 'forcedOff')) resetScore(s, t);
        for (const c of planner.update(s, t, 1)) {
          if (checked.has(c.start) || s.dist < c.start - 50) continue;
          checked.add(c.start);
          crossed++;
          const span = bridgeSpan(s.road, c, { lanes: t.maxLanes, origin: 0, laneWidth: t.laneWidth });
          for (let D = c.start - RIVER.bank; D <= c.end + RIVER.bank; D += 5) {
            const here = bridgeSpan(s.road, { start: D }, { lanes: t.maxLanes, origin: 0, laneWidth: t.laneWidth });
            expect(here, `seed ${seed}: the crossing at ${c.start.toFixed(0)} m, ${D.toFixed(0)} m along`).toEqual(span);
          }
          if (span.half < (t.maxLanes * t.laneWidth) / 2 + 0.7 - 0.01) narrower++;
        }
      }
    }
    expect(crossed).toBeGreaterThan(5);
    // Roads narrower than the corridor cross rivers (Ed's case), so this matters.
    expect(narrower).toBeGreaterThan(0);
  });
});
