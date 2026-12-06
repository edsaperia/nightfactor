/**
 * No new jump ramps while a jumped bike carries a composite number (Ed, 2026-12-06). Ramps already on
 * the road stay and work as before; placing resumes, from that moment and with the usual gaps, once
 * every bike carries a prime again (a swipe re-factorises the score, or a further jump lands on one).
 */
import { describe, expect, it } from 'vitest';
import { createState, placeRamp, rampsHeld, step, STEP, type Intent, type SimEvent, type SimState } from '../src/sim/sim';
import { tuning } from '../src/sim/tuning';

const UP: Intent = { type: 'shift', delta: 1, side: 0 };
const DOWN: Intent = { type: 'shift', delta: -1, side: 0 };
const LEFT: Intent = { type: 'lane', dir: -1 };
const RIGHT: Intent = { type: 'lane', dir: 1 };

/** A fixed road, no forks and nothing in the road but ramps. */
const ROAD = { ...tuning, forks: false, laneCount: 5, smashWalls: false };

function ride(s: SimState, seconds: number, t = ROAD, intents: (i: number) => Intent[] = () => []): SimEvent[] {
  const events: SimEvent[] = [];
  for (let i = 0; i < seconds / STEP; i++) {
    s.alive = true;
    s.nextRowD = Infinity;
    events.push(...step(s, intents(i), t));
  }
  return events;
}

/** A state at a chosen score with no ramp due for a while (so the test places its own first). */
function at(score: number, t = ROAD): SimState {
  const s = createState(1, { ...t, startScore: score });
  s.nextRowD = Infinity;
  s.nextRampD = s.dist + 3000;
  return s;
}

/** Every ramp the rules stand on the road while riding, by id. */
function rampsSeen(s: SimState, seconds: number, t = ROAD, intents?: (i: number) => Intent[]) {
  const seen = new Map<number, number>();
  const events: SimEvent[] = [];
  for (let i = 0; i < seconds / STEP; i++) {
    s.alive = true;
    s.nextRowD = Infinity;
    events.push(...step(s, intents ? intents(i) : [], t));
    for (const r of s.ramps) if (!seen.has(r.id)) seen.set(r.id, r.d);
  }
  return { seen, events };
}

describe('ramps need primes (Ed, 2026-12-06)', () => {
  it('is on by default', () => {
    expect(tuning.rampsNeedPrimes).toBe(true);
  });

  it('holds only while a bike carries a composite number', () => {
    const s = at(30); // 5-3-2 in lanes 2, 3, 4
    expect(rampsHeld(s)).toBe(false);
    placeRamp(s, 2, s.dist + 5, ROAD); // the 5 lands as a 6
    ride(s, 1.3);
    expect(s.factors.map((b) => b.p)).toEqual([6, 3, 2]);
    expect(rampsHeld(s)).toBe(true);
  });

  it('places no new ramp after a jump leaves a composite bike, however far you ride', () => {
    const s = at(30);
    placeRamp(s, 2, s.dist + 5, ROAD);
    ride(s, 1.3);
    expect(s.factors[0].p).toBe(6);
    const before = s.rampCount;
    const { seen } = rampsSeen(s, 300); // about 18 km
    expect(s.dist).toBeGreaterThan(15000);
    expect(s.rampCount).toBe(before);
    expect(seen.size).toBe(0);
  });

  it('lets a ramp already on the road work as before', () => {
    const s = at(30);
    placeRamp(s, 2, s.dist + 5, ROAD);
    const second = placeRamp(s, 2, s.dist + 200, ROAD);
    ride(s, 1.3);
    expect(s.factors[0].p).toBe(6);
    expect(s.ramps).toContain(second);
    const events = ride(s, 6);
    expect(events.some((e) => e.type === 'jump' && e.ramp.id === second.id)).toBe(true);
    expect(s.factors.map((b) => b.p)).toEqual([7, 3, 2]);
  });

  it('places ramps again, a usual gap on, once a swipe re-forms the formation into primes', () => {
    const s = at(30);
    placeRamp(s, 2, s.dist + 5, ROAD);
    ride(s, 1.3);
    rampsSeen(s, 60);
    expect(rampsHeld(s)).toBe(true);
    step(s, [DOWN], ROAD); // 36 to 35 = 7 x 5
    expect(rampsHeld(s)).toBe(false);
    const swipedAt = s.dist;
    const { seen } = rampsSeen(s, 120);
    const next = Math.min(...seen.values());
    expect(seen.size).toBeGreaterThan(2);
    expect(next).toBeGreaterThanOrEqual(swipedAt + ROAD.rampMinGap);
    expect(next).toBeLessThanOrEqual(swipedAt + ROAD.rampMaxGap + 1);
  });

  it('does not stop ramps when a jump lands on a prime (2 to 3, or a 6 on to 7)', () => {
    const two = at(2);
    placeRamp(two, two.lead, two.dist + 5, ROAD);
    ride(two, 1.3);
    expect(two.factors[0].p).toBe(3);
    expect(rampsHeld(two)).toBe(false);
    expect(rampsSeen(two, 120).seen.size).toBeGreaterThan(2);

    const six = at(30);
    placeRamp(six, 2, six.dist + 5, ROAD);
    placeRamp(six, 2, six.dist + 120, ROAD);
    ride(six, 1.3);
    expect(rampsHeld(six)).toBe(true);
    ride(six, 4); // over the second: 6 on to 7, every bike prime again
    expect(six.factors.map((b) => b.p)).toEqual([7, 3, 2]);
    expect(rampsHeld(six)).toBe(false);
    expect(rampsSeen(six, 120).seen.size).toBeGreaterThan(2);
  });

  /** A rider who never swipes and steers the lead bike into the lane of the nearest ramp ahead. */
  const chaser = (s: SimState) => (): Intent[] => {
    const r = s.ramps.find((x) => !x.passed && x.d > s.dist);
    if (!r || r.lane === s.lead || s.lead !== Math.round(s.leadX)) return [];
    return [r.lane > s.lead ? RIGHT : LEFT];
  };

  it('stops a never-swipe, keep-jumping rider chaining more than the ramps already on the road', () => {
    const often = { ...ROAD, rampMinGap: 300, rampMaxGap: 500 };
    const play = (t: typeof often) => {
      const s = createState(5, { ...t, startScore: 8 }); // three 2s
      let jumps = 0;
      let onRoadAtHold = -1;
      let jumpsAfterHold = 0;
      for (let i = 0; i < (60 * 240) / 1; i++) {
        s.alive = true;
        s.nextRowD = Infinity;
        const events = step(s, chaser(s)(), t);
        for (const e of events) if (e.type === 'jump') {
          jumps++;
          if (onRoadAtHold >= 0) jumpsAfterHold++;
        }
        if (onRoadAtHold < 0 && rampsHeld(s)) onRoadAtHold = s.ramps.filter((r) => !r.passed).length;
      }
      return { s, jumps, onRoadAtHold, jumpsAfterHold };
    };
    const off = play({ ...often, rampsNeedPrimes: false });
    expect(off.jumps).toBeGreaterThan(10); // the exploit, as it was
    expect(off.s.score).toBeGreaterThan(1e6);
    const on = play(often);
    expect(on.onRoadAtHold).toBeGreaterThanOrEqual(0);
    // 2s to 3s (prime) then 3s to 4s (composite): from then on only the ramps already standing.
    expect(on.jumpsAfterHold).toBeLessThanOrEqual(on.onRoadAtHold);
    expect(on.jumps).toBeLessThanOrEqual(2 + on.onRoadAtHold);
    expect(on.s.score).toBeLessThan(1000);
  });

  it('gives the same run for the same seed, holds and resumes included', () => {
    const t = { ...tuning, rampMinGap: 150, rampMaxGap: 300, forks: false };
    const a = createState(99, t);
    const b = createState(99, t);
    let jumps = 0;
    let held = 0;
    for (let i = 0; i < 60 * 120; i++) {
      const intents: Intent[] = i % 61 === 0 ? [i % 2 ? RIGHT : LEFT] : i % 977 === 0 ? [UP] : [];
      a.alive = b.alive = true;
      jumps += step(a, intents, t).filter((e) => e.type === 'jump').length;
      step(b, intents, t);
      if (rampsHeld(a)) held++;
    }
    expect(jumps).toBeGreaterThan(0);
    expect(held).toBeGreaterThan(0);
    expect(a).toEqual(b);
  });

  /** A hash of every obstacle, ramp and jump of a seeded run with scripted steering and swipes. */
  function fingerprint(seed: number, t: typeof tuning): string {
    const s = createState(seed, t);
    const seen = new Set<string>();
    let h = 2166136261;
    const mix = (v: string) => {
      for (const c of v + ';') h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
    };
    for (let i = 0; i < 60 * 240; i++) {
      const intents: Intent[] = i % 97 === 0 ? [i % 2 ? RIGHT : LEFT] : i % 419 === 0 ? [UP] : [];
      s.alive = true;
      for (const e of step(s, intents, t)) if (e.type === 'jump') mix(`j${e.ramp.id},${e.score}`);
      for (const o of s.obstacles) if (!seen.has('o' + o.id)) {
        seen.add('o' + o.id);
        mix(`o${o.id},${o.row},${o.lane},${o.d.toFixed(3)},${o.level}`);
      }
      for (const r of s.ramps) if (!seen.has('r' + r.id)) {
        seen.add('r' + r.id);
        mix(`r${r.id},${r.lane},${r.d.toFixed(3)}`);
      }
    }
    return `${seen.size}:${h}:${s.score}:${s.dist.toFixed(3)}`;
  }

  it('leaves seeded runs exactly as on main when switched off', () => {
    // Recorded on main at 092f3de, before this rule (240 s, forced alive, scripted steering and swipes).
    const GOLDEN: Record<number, [string, string]> = {
      3: ['362:3236580166:2:14459.475', '341:2201499507:5:14459.475'],
      1234: ['373:4235873913:2:14459.475', '337:1544926765:1:14459.475'],
      77: ['381:2031129450:2:14459.475', '344:1554997789:2:14459.475'],
    };
    for (const seed of [3, 1234, 77]) {
      expect(fingerprint(seed, { ...tuning, rampsNeedPrimes: false })).toBe(GOLDEN[seed][0]);
      expect(fingerprint(seed, { ...tuning, rampMinGap: 150, rampMaxGap: 300, forks: false, rampsNeedPrimes: false })).toBe(GOLDEN[seed][1]);
    }
  });
});
