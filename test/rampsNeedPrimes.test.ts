/**
 * No new jump ramps while a jumped bike carries a composite number (Ed, 2026-12-06). Ramps already on
 * the road stay and work as before; placing resumes, from that moment and with the usual gaps, once
 * every bike carries a prime again (a swipe re-factorises the score, or a further jump lands on one).
 */
import { describe, expect, it } from 'vitest';
import { createState, placeRamp, rampsHeld, resetScore, step, STEP, type Intent, type SimEvent, type SimState } from '../src/sim/sim';
import { tuning as gameTuning } from '../src/sim/tuning';

// Obstacle variety (size classes, two-lane pieces, mixed walls) off: these runs pin what was on main.
const tuning = { ...gameTuning, sizeClasses: false, twoLane: false, mixedWalls: false };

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
  const already = new Set(s.ramps.map((r) => r.id));
  const events: SimEvent[] = [];
  for (let i = 0; i < seconds / STEP; i++) {
    s.alive = true;
    s.nextRowD = Infinity;
    events.push(...step(s, intents ? intents(i) : [], t));
    for (const r of s.ramps) if (!already.has(r.id) && !seen.has(r.id)) seen.set(r.id, r.d);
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
    // About 13 km: 36 (6 x 3 x 2) rides at about 45 m/s (it was 18 km at the old top speed of 65 m/s).
    const { seen } = rampsSeen(s, 300);
    expect(s.dist).toBeGreaterThan(13000);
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
    // (Bikes may jump the new ramps and hold placing again: only the first one counts here.)
    const { seen } = rampsSeen(s, 120);
    const next = Math.min(...seen.values());
    expect(seen.size).toBeGreaterThan(0);
    expect(next).toBeGreaterThanOrEqual(swipedAt + ROAD.rampMinGap);
    expect(next).toBeLessThanOrEqual(swipedAt + ROAD.rampMaxGap + 1);
  });

  it('does not stop ramps when a jump lands on a prime (2 to 3, or a 6 on to 7)', () => {
    const two = at(2);
    placeRamp(two, two.lead, two.dist + 5, ROAD);
    ride(two, 1.3);
    expect(two.factors[0].p).toBe(3);
    expect(rampsHeld(two)).toBe(false);
    // Never held: the next ramp comes as scheduled before the jump, 1 to 2 km after the last.
    const scheduled = two.nextRampD;
    const twos = rampsSeen(two, 120).seen;
    expect(Math.min(...twos.values())).toBe(scheduled);

    const six = at(30);
    placeRamp(six, 2, six.dist + 5, ROAD);
    placeRamp(six, 2, six.dist + 120, ROAD);
    ride(six, 1.3);
    expect(rampsHeld(six)).toBe(true);
    ride(six, 4); // over the second: 6 on to 7, every bike prime again
    expect(six.factors.map((b) => b.p)).toEqual([7, 3, 2]);
    expect(rampsHeld(six)).toBe(false);
    const resumedAt = six.dist;
    const sixes = rampsSeen(six, 120).seen;
    expect(sixes.size).toBeGreaterThan(0);
    expect(Math.min(...sixes.values())).toBeLessThanOrEqual(resumedAt + ROAD.rampMaxGap + 1);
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
    const on = play(often);
    expect(off.jumps).toBeGreaterThan(10); // the exploit, as it was
    expect(off.s.peak).toBeGreaterThan(10000); // three 2s jumped on to three 35s
    expect(on.onRoadAtHold).toBeGreaterThanOrEqual(0);
    // 2s to 3s (prime) then 3s to 4s (composite): from then on only the ramps already standing.
    expect(on.jumpsAfterHold).toBeLessThanOrEqual(on.onRoadAtHold);
    expect(on.jumps).toBeLessThanOrEqual(2 + on.onRoadAtHold);
    expect(on.s.peak).toBeLessThan(1000);
  });

  it('gives the same run for the same seed, holds and resumes included', () => {
    const t = { ...tuning, rampMinGap: 150, rampMaxGap: 300, forks: false };
    const a = createState(99, t);
    const b = createState(99, t);
    let jumps = 0;
    let held = 0;
    for (let i = 0; i < 60 * 120; i++) {
      const intents: Intent[] = i % 1500 === 0 ? [UP] : chaser(a)();
      a.alive = b.alive = true;
      jumps += step(a, intents, t).filter((e) => e.type === 'jump').length;
      step(b, intents, t);
      if (rampsHeld(a)) held++;
    }
    expect(jumps).toBeGreaterThan(0);
    expect(held).toBeGreaterThan(0);
    expect(a).toEqual(b);
  });

  it('still lets a ramp be stood directly (the tutorial, ?ramp=near) while placing is held', () => {
    const s = at(30);
    placeRamp(s, 2, s.dist + 5, ROAD);
    ride(s, 1.3);
    expect(rampsHeld(s)).toBe(true);
    const direct = placeRamp(s, 2, s.dist + 50, ROAD);
    const events = ride(s, 3);
    expect(events.some((e) => e.type === 'jump' && e.ramp.id === direct.id)).toBe(true);
  });

  it('forgets a hold when the score is reset (the run proper after the tutorial schedules its own first ramp)', () => {
    const s = at(30);
    placeRamp(s, 2, s.dist + 5, ROAD);
    ride(s, 1.3);
    ride(s, 1);
    expect(s.rampHold).toBe(true);
    resetScore(s, ROAD);
    expect(s.rampHold).toBe(false);
    s.nextRampD = s.dist + 900;
    step(s, [], ROAD);
    expect(s.nextRampD).toBe(s.dist - s.speed * STEP + 900);
  });

  it('keeps smash walls coming during a hold, each placed clear of the ramps on the road', () => {
    const t = { ...tuning, forks: false, laneCount: 5, riderChance: 0 };
    const s = createState(8, { ...t, startScore: 30 });
    placeRamp(s, s.lead, s.dist + 30, t);
    const ramps = s.rampCount;
    const walls = new Set<number>();
    for (let i = 0; i < 60 * 180; i++) {
      s.alive = true;
      // Keep a jumped composite bike riding whatever it meets, so the hold lasts the whole ride.
      if (i > 60 && !rampsHeld(s)) {
        s.factors = [{ p: 4, e: 1, jumpedFrom: 3 }];
        s.score = 4;
      }
      step(s, [], t);
      for (const w of s.walls) {
        if (walls.has(w.id)) continue;
        walls.add(w.id);
        for (const r of s.ramps) expect(Math.abs(w.d - r.d)).toBeGreaterThan(t.wallRampClear);
      }
    }
    expect(s.rampCount).toBe(ramps);
    expect(walls.size).toBeGreaterThan(2);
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
    // Recorded on main at 092f3de, before this rule (240 s, forced alive, scripted steering and swipes):
    // the usual tuning, and ramps every 150 to 300 m on a road with no forks and no smash walls.
    // Re-recorded on 2026-12-06 (one-long-run) when the speed began to follow the number: every row's
    // spacing and the distance ridden follow the speed, so the old recording could no longer match.
    // Still recorded with the rule switched off, so it still pins that switching it off changes nothing
    // else. Re-recorded again on respawn-side-view (2026-12-06): a wipeout now takes away the enemy
    // riders behind the bikes, and these runs are forced on through their wipeouts (one-long-run had
    // 299:943399001 / 269:3385187745, 347:14597390 / unchanged, 333:808436973 / 259:3802016616). (On 092f3de: 362:3236580166 / 326:1343555897, 373:4235873913 / 312:1320854330,
    // 381:2031129450 / 319:1224091601, each at 14459.475 m.) Re-recorded on landing-clear (Ed, 2026-12-07: a
    // ramp's lane kept clear for the whole flight, so fewer obstacles stand after a ramp): before it they were
    // 348:476895963 / 255:4076957989, 398:3097865968 / 271:3856153342, 296:1988282089 / 259:3239232722.
    const GOLDEN: Record<number, [string, string]> = {
      3: ['351:2622697167:4:6943.098', '251:3585774769:2:7094.053'],
      1234: ['398:3097865968:1:7076.792', '272:1387358057:2:7307.992'],
      77: ['296:1988282089:3:6835.283', '261:3408472559:1:7034.254'],
    };
    // All recorded with the obstacle primes picked by place among the primes (levelScale 'index'); on the log
    // scale (Ed, 2026-12-07, the default) the rows differ: GOLDEN_LOG, recorded then.
    // All with mixed smash rows off (Ed, 2026-12-08, question 483), which came later: with them on, some walls are
    // mixed rows, each lane its own prime, and the run differs from there (GOLDEN_ROWS, recorded then).
    const IDX = { ...tuning, levelScale: 'index' as const, mixedRows: false };
    const crowded = { ...IDX, rampMinGap: 150, rampMaxGap: 300, forks: false, rampsNeedPrimes: false };
    // GOLDEN still holds with the run-up clear off as well (no-obstacles-on-the-run-up, 2026-12-07); with it on,
    // every ramp's run-up is clear and its ramp stood further ahead, recorded then in GOLDEN_RUNUP.
    const GOLDEN_RUNUP: Record<number, [string, string]> = {
      3: ['336:3491767552:3:6932.323', '234:3094922213:2:7444.842'],
      1234: ['374:2318151797:2:6951.129', '253:1298508152:6:7288.374'],
      77: ['362:3176921890:3:6818.809', '270:2834684728:3:6874.338'],
    };
    const GOLDEN_ROWS: Record<number, string> = { 3: '346:2572610952:2:6975.611', 1234: '350:2102821470:2:6997.349', 77: '359:4085437808:2:6849.417' };
    const GOLDEN_LOG: Record<number, string> = { 3: '346:2572610952:2:6975.611', 1234: '358:3641835360:1:7040.249', 77: '362:3073917874:3:6818.809' };
    for (const seed of [3, 1234, 77]) {
      expect(fingerprint(seed, { ...IDX, rampsNeedPrimes: false, rampRunupClear: 0 })).toBe(GOLDEN[seed][0]);
      expect(fingerprint(seed, { ...crowded, smashWalls: false, rampRunupClear: 0 })).toBe(GOLDEN[seed][1]);
      expect([fingerprint(seed, { ...IDX, rampsNeedPrimes: false }), fingerprint(seed, { ...crowded, smashWalls: false })]).toEqual(GOLDEN_RUNUP[seed]);
      expect(fingerprint(seed, { ...tuning, rampsNeedPrimes: false, mixedRows: false })).toBe(GOLDEN_LOG[seed]);
      expect(fingerprint(seed, { ...tuning, rampsNeedPrimes: false })).toBe(GOLDEN_ROWS[seed]);
    }
    // With smash walls as well, ramps that close together now move on past a wall rather than stand
    // within 120 m of it (ramp-wall-clearance), so these were re-recorded then: on 092f3de they were
    // 341:2201499507, 337:1544926765 and 344:1554997789, each run having had a ramp too close to a wall.
    // Re-recorded again on one-long-run (the speed follows the number): on main they were
    // 349:1542449013, 347:885452292 and 328:2095889194, at 14459.475 m. And on respawn-side-view (riders
    // behind taken away at a wipeout): one-long-run had 269:301504135 and 289:4128695457 for seeds 3 and 77.
    // And on jump-tricks (Ed, 2026-12-06: longer air, rampAirTime 0.8 -> 1.5 s): seed 1234 was
    // 277:2138718194:2:7335.419 (a bike in the air longer meets different things; the other two seeds are unchanged).
    // And on landing-clear (the whole flight kept clear): they were 277:2657438055, 282:2273070452 and 286:1692585458.
    // And on no-obstacles-on-the-run-up (2026-12-07): these three still hold with the run-up clear off.
    const old = { ...crowded, rampRunupClear: 0 };
    expect(fingerprint(3, old)).toBe('256:799223172:1:7037.167');
    expect(fingerprint(1234, old)).toBe('278:811883135:2:7192.795');
    expect(fingerprint(77, old)).toBe('289:4285052048:2:7225.999');
    // With it on, ramps 150 to 300 m apart leave no room for a wall off their run-ups (up to 252 m before each),
    // so seed 1234 meets none and matches its run without walls above.
    expect([fingerprint(3, crowded), fingerprint(1234, crowded), fingerprint(77, crowded)]).toEqual([
      '231:3921573494:2:7469.969', '253:1298508152:6:7288.374', '270:4192557184:2:7014.966',
    ]);
  });
});
