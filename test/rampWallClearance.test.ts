/**
 * Jump ramps keep their distance from smash walls (Ed, 2026-12-06): a wall already kept 120 m from
 * the ramps on the road; a ramp placed after a wall now keeps 120 m from it too, so the two are never
 * closer than `wallRampClear`, whichever came first. A ramp that would fall too close is moved on past
 * the wall, as ramps already are past forks.
 */
import { describe, expect, it } from 'vitest';
import { createState, rampsHeld, step, type Intent, type SimState } from '../src/sim/sim';
import { tuning, type Tuning } from '../src/sim/tuning';

const UP: Intent = { type: 'shift', delta: 1, side: 0 };
const LEFT: Intent = { type: 'lane', dir: -1 };
const RIGHT: Intent = { type: 'lane', dir: 1 };

/** Every ramp and wall a seeded run places in five minutes, forced alive, with scripted steering and swipes. */
export function placed(seed: number, t: Tuning = tuning, seconds = 300) {
  const s: SimState = createState(seed, t);
  const ramps = new Map<number, number>();
  const walls = new Map<number, number>();
  let held = 0;
  for (let i = 0; i < seconds * 60; i++) {
    const intents: Intent[] = i % 97 === 0 ? [i % 2 ? RIGHT : LEFT] : i % 419 === 0 ? [UP] : [];
    s.alive = true;
    step(s, intents, t);
    if (rampsHeld(s)) held++;
    for (const r of s.ramps) if (!ramps.has(r.id)) ramps.set(r.id, r.d);
    for (const w of s.walls) if (!walls.has(w.id)) walls.set(w.id, w.d);
  }
  return { ramps: [...ramps.values()], walls: [...walls.values()], dist: s.dist, held };
}

/** The closest any ramp comes to any wall, metres. */
function closest(p: { ramps: number[]; walls: number[] }): number {
  let min = Infinity;
  for (const w of p.walls) for (const r of p.ramps) min = Math.min(min, Math.abs(w - r));
  return min;
}

const SEEDS = Array.from({ length: 40 }, (_, i) => i + 1);

describe('jump ramps and smash walls keep their distance', () => {
  it('never stand within 120 m of each other, whichever was placed first (40 seeded five-minute runs)', () => {
    let walls = 0;
    for (const seed of SEEDS) {
      const p = placed(seed);
      walls += p.walls.length;
      expect(closest(p), `seed ${seed}`).toBeGreaterThan(tuning.wallRampClear);
    }
    expect(walls).toBeGreaterThan(40 * 4);
  });

  it('holds with ramps and walls crowded together, ramps-need-primes off too', () => {
    // Ramps every 300 to 600 m (200 to 400 until no-obstacles-on-the-run-up, 2026-12-07): a wall now keeps off a
    // ramp's run-up too, up to 252 m before it, so ramps closer than that crowded the walls out.
    const crowded = { ...tuning, rampMinGap: 300, rampMaxGap: 600, wallGapMin: 6, wallGapMax: 8 };
    for (const t of [crowded, { ...crowded, rampsNeedPrimes: false }, { ...crowded, forks: false }]) {
      for (const seed of [3, 11, 77, 1234]) {
        // 360 s (it was 240): the speed follows the number since one-long-run, and these small numbers
        // ride at about 30 m/s rather than building to 65, so the same time covers half the road.
        const p = placed(seed, t, 360);
        expect(p.walls.length).toBeGreaterThan(5);
        expect(p.ramps.length).toBeGreaterThan(5);
        expect(closest(p), `seed ${seed}`).toBeGreaterThan(t.wallRampClear);
      }
    }
  });

  it('still brings ramps at their usual rate', () => {
    // The usual gap is 1 to 2 km, less what forks, merges and holds take; walls take little more.
    let ramps = 0;
    let km = 0;
    for (const seed of SEEDS) {
      const p = placed(seed);
      ramps += p.ramps.length;
      km += p.dist / 1000;
      expect(p.ramps.length, `seed ${seed}`).toBeGreaterThan(0);
    }
    const off = SEEDS.map((seed) => placed(seed, { ...tuning, smashWalls: false }));
    const rampsOff = off.reduce((n, p) => n + p.ramps.length, 0);
    expect(ramps / km).toBeGreaterThan(0.3);
    expect(ramps).toBeGreaterThan(rampsOff * 0.9);
  }, 30000);

  it('gives the same run for the same seed', () => {
    for (const seed of [5, 17]) expect(placed(seed)).toEqual(placed(seed));
  });
});
