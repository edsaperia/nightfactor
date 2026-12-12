/**
 * Poles growing out of the ribbon (Ed, 2026-12-09: "rise from the ribbon smoothly (fast then easing in), over a longer
 * period. Vary the easing and appearance distance ... Don't have more than one appear simultaneously"; then "They should
 * be flat and then stretch up rather than rigid and rise up"). Drawing only: planRise and riseAt in hyperspace.ts.
 *
 * Driven as the view drives it: each frame (60 a second, the bikes at a held speed) the poles first drawn that frame are
 * planned nearest first against the starts already taken, and every pole's growth is sampled as it comes in.
 */
import { describe, expect, it } from 'vitest';
import {
  planRise, planRises, riseAt, riseSlot, RISE_DONE_BY, RISE_DUR, RISE_MIN, RISE_STAGGER, type PoleRise,
} from '../src/render/hyperspace';

interface Pole { id: number; d: number; rise?: PoleRise; placed?: number; grown?: number; last: number }

/** a stretch of hyperspace at `speed`: poles placed 320 to 900 m ahead, often several in one frame */
function drive(speed: number, seconds: number, seed = 1) {
  let r = seed;
  const rand = () => ((r = (r * 16807) % 2147483647) / 2147483647);
  const dt = 1 / 60;
  let dist = 0;
  let id = 1;
  const poles: Pole[] = [];
  let worstLate = Infinity;
  let worstLateFar = Infinity;
  let monotonic = true;
  let farSeen = 0;
  const starts: number[] = [];
  for (let f = 0; f * dt < seconds; f++) {
    const now = f * dt;
    dist += speed * dt;
    // now and then a batch of 1 to 5 poles in one frame (a row, or the far end of a stretch placed at once): about two
    // poles a second on average, more than the rules' beat of poles places
    if (rand() < 0.012) {
      const k = 1 + Math.floor(rand() * 5);
      for (let j = 0; j < k; j++) poles.push({ id: id++, d: dist + 320 + rand() * 580, last: 0 });
    }
    // as the view does: when new poles come, they and those not yet started are planned again together (planRises)
    if (poles.some((p) => !p.rise)) {
      const started: number[] = [];
      const todo: { id: number; ahead: number }[] = [];
      for (const p of poles) {
        if (p.rise && p.rise.start <= now) {
          if (p.rise.start > now - 1) started.push(p.rise.start);
        } else {
          if (!p.rise) p.placed = p.d - dist;
          todo.push({ id: p.id, ahead: p.d - dist });
        }
      }
      for (const [pid, r] of planRises(todo, now, speed, started)) (poles.find((p) => p.id === pid) as Pole).rise = r;
    }
    for (const p of poles) {
      const g = riseAt(p.rise as PoleRise, now);
      if (g < p.last - 1e-12) monotonic = false;
      p.last = g;
      const ahead = p.d - dist;
      if (g >= 1 && p.grown === undefined) p.grown = ahead;
    }
    for (const p of poles) {
      if (p.d - dist < 0) {
        worstLate = Math.min(worstLate, p.grown ?? -Infinity);
        // (far enough out for its longest growth and a batch's staggering before RISE_DONE_BY)
        if ((p.placed as number) > RISE_DONE_BY + (RISE_DUR[1] + 5 * RISE_STAGGER) * speed) farSeen++, worstLateFar = Math.min(worstLateFar, p.grown ?? -Infinity);
      }
    }
    for (let i = poles.length - 1; i >= 0; i--) if (poles[i].d - dist < 0) starts.push((poles.splice(i, 1)[0].rise as PoleRise).start);
  }
  return { starts, worstLate, worstLateFar, monotonic, farSeen };
}

describe('poles growing from flat', () => {
  it('grow eased at both ends, never going back, whole at the end', () => {
    const r: PoleRise = { start: 2, dur: 1.5, k: 3 };
    expect(riseAt(r, 1.9)).toBe(0);
    expect(riseAt(r, 2)).toBe(0);
    expect(riseAt(r, 3.5)).toBe(1);
    expect(riseAt(r, 9)).toBe(1);
    // eased at both ends (Ed, 2026-12-12): about half grown half way through the time, and slow at its start and its end
    expect(riseAt(r, 2.75)).toBeGreaterThan(0.35);
    expect(riseAt(r, 2.75)).toBeLessThan(0.65);
    expect(riseAt(r, 2.15)).toBeLessThan(0.06);
    expect(riseAt(r, 3.5) - riseAt(r, 3.35)).toBeLessThan(0.04);
    let prev = 0;
    for (let t = 1.9; t < 3.6; t += 0.01) {
      const g = riseAt(r, t);
      expect(g).toBeGreaterThanOrEqual(prev);
      prev = g;
    }
  });

  it('each pole its own: the time it takes, its ease and where it starts vary from pole to pole', () => {
    const plans = Array.from({ length: 40 }, (_, i) => planRise(i + 1, 0, 900, 147, []));
    const durs = new Set(plans.map((p) => p.dur.toFixed(2)));
    const ks = new Set(plans.map((p) => p.k.toFixed(2)));
    const startsAt = new Set(plans.map((p) => p.start.toFixed(2)));
    expect(durs.size).toBeGreaterThan(20);
    expect(ks.size).toBeGreaterThan(20);
    expect(startsAt.size).toBeGreaterThan(20);
    for (const p of plans) {
      expect(p.dur).toBeGreaterThanOrEqual(RISE_DUR[0] - 1e-9);
      expect(p.dur).toBeLessThanOrEqual(RISE_DUR[1] + 1e-9);
    }
    // the same pole always the same
    expect(planRise(7, 0, 900, 147, [])).toEqual(planRise(7, 0, 900, 147, []));
  });

  it('never two starting together: every start at least RISE_STAGGER from every other', () => {
    for (const speed of [147, 242]) {
      const { starts } = drive(speed, 120, speed);
      const s = [...starts].sort((a, b) => a - b);
      expect(s.length).toBeGreaterThan(100);
      for (let i = 1; i < s.length; i++) expect(s[i] - s[i - 1]).toBeGreaterThanOrEqual(RISE_STAGGER - 1e-9);
    }
    expect(riseSlot(1, [1, 1.1, 1.2])).toBeCloseTo(1.32, 9);
    expect(riseSlot(1, [0.5, 2])).toBe(1);
  });

  it(`at top speed (242 m/s) every pole is whole by ${RISE_DONE_BY} m ahead when placed far enough for its whole growth, and well ahead of the bikes always`, () => {
    for (const speed of [147, 242]) {
      const { worstLate, worstLateFar, monotonic, farSeen } = drive(speed, 120, 7 + speed);
      expect(monotonic).toBe(true);
      // placed far enough out for its whole growth (at 147 m/s; at 242 the rules never place one that far), whole before it
      // is nearer than RISE_DONE_BY
      if (speed === 147) expect(farSeen).toBeGreaterThan(20);
      // (sampled once a frame: within a frame's travel)
      expect(worstLateFar).toBeGreaterThanOrEqual(RISE_DONE_BY - speed / 60);
      // placed as near as the rules ever place one (320 m), and a batch's staggering on top: whole a long way ahead still
      expect(worstLate).toBeGreaterThan(RISE_DONE_BY - (RISE_MIN + 6 * RISE_STAGGER) * speed - speed / 60);
      expect(worstLate).toBeGreaterThan(100);
    }
  });

  it('a pole placed too near for its whole growth grows quicker, never in under RISE_MIN seconds', () => {
    const p = planRise(3, 0, 330, 242, []);
    expect(p.start).toBe(0);
    expect(p.dur).toBeCloseTo(RISE_MIN, 9);
    const q = planRise(3, 0, 330 + 242 * 0.6, 242, []);
    expect(q.dur).toBeGreaterThan(RISE_MIN);
    expect(330 + 242 * 0.6 - (q.start + q.dur) * 242).toBeGreaterThanOrEqual(RISE_DONE_BY - 1e-6);
  });
});
