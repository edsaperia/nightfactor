/**
 * Ring rows (Ed, 2026-12-08, question 489): in hyperspace a jump ramp is a row of glowing rings round its lane. Riding
 * through gives every bike in the lane +1 exactly as a ramp's landing does, but with no flight; the lane is kept clear
 * as a ramp's; the poles' corridor is placed exactly as before; in the city ramps are unchanged.
 */
import { describe, expect, it } from 'vitest';
import { factorise } from '../src/sim/primes';
import {
  createState, inHyperspace, placeRamp, rampClearAfter, rampClearBefore, ringsFollowStrip, step,
  type Intent, type Obstacle, type Ramp, type SimEvent, type SimState,
} from '../src/sim/sim';
import { tuning } from '../src/sim/tuning';
import { ringFlare, ringOffsets, RING_CAP, RING_SPACING, ringSparse, RING_SPARSE_FAR, RING_SPARSE_NEAR } from '../src/render/rings';
import ringsSrc from '../src/render/rings.ts?raw';
import { RAMP_LENGTH } from '../src/sim/rampRunup';

type T = typeof tuning;
/** where hyperspace begins (a trillion since 2026-12-10; it was a billion, 1,000,000,005) */
const TEN_BILLION = 10000000005; // 3 · 5 · 666,666,667 (where hyperspace begins, question 568)

/** Ride with the number held at `score` (whatever is about to reach the bikes is taken away), recording what was placed. */
function held(seed: number, score: number, steps: number, t: T) {
  const s = createState(seed, { ...t, startScore: score });
  const obstacles = new Map<number, Obstacle>();
  const ramps = new Map<number, Ramp>();
  /** the ramps (and ring rows) standing when each obstacle was placed */
  const standing = new Map<number, Set<number>>();
  for (let i = 0; i < steps; i++) {
    s.alive = true;
    if (s.score !== score) { s.score = score; s.factors = factorise(score); }
    step(s, [], t);
    for (const o of s.obstacles) if (!obstacles.has(o.id)) { obstacles.set(o.id, { ...o }); standing.set(o.id, new Set(s.ramps.map((r) => r.id))); }
    for (const r of s.ramps) ramps.set(r.id, { ...r });
    s.obstacles = s.obstacles.filter((o) => !(o.d - s.dist < 12 && o.d - s.dist > -3));
  }
  return { s, obstacles: [...obstacles.values()], ramps: [...ramps.values()], standing };
}

/** Ride on (the number not held) until the bikes are `metres` into the strip. */
function intoStrip(seed = 7, metres = 60): SimState {
  const s = createState(seed, { ...tuning, startScore: TEN_BILLION });
  for (let i = 0; i < 20000 && !(s.hyperspace.length && s.dist > s.hyperspace[0].from + metres); i++) {
    s.alive = true;
    if (s.score !== TEN_BILLION) { s.score = TEN_BILLION; s.factors = factorise(TEN_BILLION); }
    s.obstacles = s.obstacles.filter((o) => !(o.d - s.dist < 12 && o.d - s.dist > -3));
    step(s, [], tuning);
  }
  expect(inHyperspace(s, s.dist)).toBe(true);
  return s;
}

describe('ring rows in hyperspace (Ed, 2026-12-08)', () => {
  it('a ramp stood in the strip is a ring row; riding through gives +1 with no flight', () => {
    const s = intoStrip();
    const lead = s.factors[0].p;
    const before = s.score;
    const r = placeRamp(s, s.lead, s.dist + 40, tuning);
    expect(r.ring).toBe(true);
    const events: SimEvent[] = [];
    let flying = false;
    for (let i = 0; i < 120 * 3; i++) {
      // (nothing else reaches the bikes: only the ring row changes the number; wide enough for a colossus, should the
      // three seconds run on past the strip into the city)
      s.obstacles = s.obstacles.filter((o) => !(o.d - s.dist < 30 && o.d - s.dist > -12));
      events.push(...step(s, [], tuning));
      if (s.factors.some((b) => b.air)) flying = true;
    }
    const jump = events.find((e) => e.type === 'jump');
    expect(jump && jump.type === 'jump' && jump.ramp.ring).toBe(true);
    expect(jump && jump.type === 'jump' && jump.bikes[0]).toMatchObject({ index: 0, from: lead, to: lead + 1 });
    // the same number change and "jumped bike" state as a ramp's landing, but never in the air and never a landing
    expect(s.factors[0].p).toBe(lead + 1);
    expect(s.factors[0].jumpedFrom).toBe(lead);
    expect(s.score).toBe(before / lead * (lead + 1));
    expect(s.peak).toBeGreaterThanOrEqual(s.score);
    expect(flying).toBe(false);
    expect(events.some((e) => e.type === 'land')).toBe(false);
  });

  it('a jump ramp in hyperspace still flies with ring rows switched off', () => {
    const t = { ...tuning, hyperspaceRings: false };
    const s = intoStrip();
    const r = placeRamp(s, s.lead, s.dist + 40, t);
    expect(r.ring).toBeUndefined();
    let flying = false;
    for (let i = 0; i < 120; i++) { step(s, [], t); if (s.factors.some((b) => b.air)) flying = true; }
    expect(flying).toBe(true);
  });

  it('keeps each ring row\'s lane clear as a ramp\'s: its run-up before, the flight and landing after', () => {
    const { s, obstacles, ramps, standing } = held(11, TEN_BILLION, 120 * 240, tuning);
    const rings = ramps.filter((r) => r.ring);
    expect(rings.length).toBeGreaterThan(3);
    const after = rampClearAfter(s, tuning);
    for (const r of rings) {
      // (only what was placed while the ring row stood: once ridden through it is forgotten, and at a trillion's 188 m/s
      // a pole placed spawnAhead on can then stand inside the stretch after it; a ring row has no flight to land from)
      const inside = obstacles.filter((o) => standing.get(o.id)?.has(r.id) && Math.abs(o.lane - r.lane) < 0.6 && o.d > r.d - rampClearBefore(r, tuning) && o.d < r.d + after);
      expect(inside, `ring row #${r.id} at ${Math.round(r.d)}`).toEqual([]);
    }
  });

  it('places the poles (and their corridor) exactly as it would with jump ramps', () => {
    const on = held(5, TEN_BILLION, 120 * 150, tuning);
    const off = held(5, TEN_BILLION, 120 * 150, { ...tuning, hyperspaceRings: false });
    expect(on.ramps.some((r) => r.ring)).toBe(true);
    expect(on.obstacles.map((o) => [o.id, o.kind, o.lane, o.d])).toEqual(off.obstacles.map((o) => [o.id, o.kind, o.lane, o.d]));
    expect(on.ramps.map((r) => [r.id, r.lane, r.d, r.runup])).toEqual(off.ramps.map((r) => [r.id, r.lane, r.d, r.runup]));
  });

  it('leaves the city\'s ramps as they were: a seeded city run is the same with or without ring rows', () => {
    const run = (t: T) => {
      const s = createState(3, t);
      const log: string[] = [];
      for (let i = 0; i < 120 * 90; i++) {
        const intents: Intent[] = i % 97 === 0 ? [{ type: 'shift', delta: 1, side: 0 }] : i % 61 === 0 ? [{ type: 'lane', dir: i % 2 ? 1 : -1 }] : [];
        const ev = step(s, intents, t);
        for (const e of ev) log.push(`${i}:${e.type}`);
      }
      return { s, log };
    };
    const a = run(tuning);
    const b = run({ ...tuning, hyperspaceRings: false });
    expect(a.log).toEqual(b.log);
    expect(a.s.score).toBe(b.s.score);
    expect(a.s.ramps.some((r) => r.ring)).toBe(false);
  });

  it('follows the strip: a ring row beyond its end is a ramp again, one before it stays rings', () => {
    const s = intoStrip(9, 60);
    const near = placeRamp(s, s.lead, s.dist + 120, tuning);
    const far = placeRamp(s, s.lead, s.dist + 3000, tuning);
    expect(near.ring && far.ring).toBe(true);
    // The number falls below hyperspaceLeave (5e11): the end is placed about 5 s of riding on, never under 200 m.
    s.score = 6; s.factors = factorise(6);
    step(s, [], tuning);
    const end = s.hyperspace[s.hyperspace.length - 1].to;
    expect(end).toBeLessThan(far.d);
    expect(end).toBeGreaterThan(near.d);
    expect(near.ring).toBe(true);
    expect(far.ring).toBeUndefined();
  });

  it('after a wipeout cuts the strip short, every ring row ahead is a ramp', () => {
    const s = intoStrip(9, 60);
    const r = placeRamp(s, s.lead, s.dist + 300, tuning);
    expect(r.ring).toBe(true);
    // as the crash does: the strip ends where the bikes are
    for (const x of s.hyperspace) if (x.to > s.dist) { x.to = s.dist; x.wipe = true; }
    ringsFollowStrip(s, tuning);
    expect(r.ring).toBeUndefined();
  });

  it('a ramp already standing where the strip is then planned becomes a ring row', () => {
    const s = createState(4, { ...tuning, startScore: 9000000000 });
    step(s, [], tuning);
    const r = placeRamp(s, s.lead, s.dist + tuning.hyperspaceAhead + 300, tuning);
    expect(r.ring).toBeUndefined();
    s.score = TEN_BILLION; s.factors = factorise(TEN_BILLION);
    step(s, [], tuning);
    expect(s.hyperspace.length).toBe(1);
    expect(r.ring).toBe(true);
  });
});

describe('ring rows, drawn (rings.ts)', () => {
  it('stand over the whole run-up, the last at the ramp\'s place, all inside the lane\'s clear stretch', () => {
    const r = { runup: 200 };
    const at = ringOffsets(r, 200);
    expect(at[0]).toBe(0);
    expect(at.length).toBeGreaterThanOrEqual(12);
    expect(at[1] - at[0]).toBe(RING_SPACING);
    expect(at[at.length - 1]).toBeGreaterThan(200 - RING_SPACING);
    const clear = rampClearBefore({ id: 1, lane: 0, d: 0, runup: 200, passed: false }, tuning);
    expect(Math.max(...at)).toBeLessThanOrEqual(200 + RAMP_LENGTH);
    expect(Math.max(...at)).toBeLessThan(clear);
  });

  it('flare as the bikes go through, and die away behind them', () => {
    expect(ringFlare(20)).toBe(0);
    expect(ringFlare(0)).toBe(1);
    expect(ringFlare(-5)).toBeGreaterThan(ringFlare(-20));
    expect(ringFlare(-40)).toBeLessThan(0.02);
  });
});

// Ed, 2026-12-08: "when there's a row of rings in the distance on the ribbon, they are so bright you can't see what's
// ahead" (question 494: no stacking, dimmer far off, thinner and sparser far ahead, always below the poles).
describe('ring rows never hide what is ahead', () => {
  it('overlapping rings take the brightest, not the sum (max blending, not additive)', () => {
    expect(ringsSrc).toContain('blendEquation: THREE.MaxEquation');
    expect(ringsSrc).not.toContain('blending: THREE.AdditiveBlending');
  });
  it('far ahead only every other ring is drawn, the others fading in as they near, never popping', () => {
    for (const ahead of [RING_SPARSE_FAR + 1, 500, 600]) {
      expect(ringSparse(1, ahead)).toBe(0);
      expect(ringSparse(0, ahead)).toBe(1);
    }
    expect(ringSparse(1, RING_SPARSE_NEAR - 1)).toBe(1);
    let prev = 0;
    for (let a = RING_SPARSE_FAR + 20; a >= RING_SPARSE_NEAR - 20; a -= 2) {
      const v = ringSparse(3, a);
      expect(v).toBeGreaterThanOrEqual(prev);
      expect(v - prev).toBeLessThan(0.05);
      prev = v;
    }
  });
  it('a far ring shrinks with distance like everything else (no least size on screen)', () => {
    // Ed, 2026-12-08: "the circles seem to get larger when they're far away"; they were grown to stay 44 pixels across
    expect(ringsSrc).not.toContain('px * 22.0 / uR');
    expect(ringsSrc).toContain('float grow = 1.0;');
  });
  it('a ring is never brighter than a pole: capped well under a pole\'s glowing beam but for the flare by the bikes', () => {
    // a pole's beam is its hot colour (the hazard colour towards white) times 2.6, past the bloom's threshold
    expect(RING_CAP).toBeLessThan(1);
    expect(ringsSrc).toContain('if (peak > cap) col *= cap / peak;');
    // and the far boost is gone: far off a ring is dimmer, not brighter
    expect(ringsSrc).not.toContain('(1.0 + 0.5 * vFar)');
  });
});
