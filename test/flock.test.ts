import { describe, expect, it } from 'vitest';
import { FLOCK, FlockDrop, flockCap, flockLoose, flockTraits, packRoom, softRoom } from '../src/render/flock';
import { LaneBody } from '../src/render/laneMass';
import { keepApart, keepApartFrom, LOOSE, looseOffset, looseWander } from '../src/render/packLoose';
import { packPlace } from '../src/render/reach';

const LANE = 3;
const CHANGE = 0.18;
const LANE_SPEED = LANE / CHANGE;
const DRIFT = 0.1 * 0.5 * LANE;

/** A loose pack's spacing state, carried from frame to frame as view.ts carries it on each rider. */
function spacing(n: number) {
  return { sx: new Float64Array(n), sz: new Float64Array(n) };
}

/** A pack of n laid out as view.ts's `ridePack` does at `flock`: place, own offset, wander, kept in its room and apart. */
function lay(n: number, size: number, flock: number, t: number, sep = spacing(n), dt = 1 / 60) {
  const v = flockLoose(flock, { ...LOOSE });
  const room = packRoom(LANE, size, DRIFT);
  const x = new Float64Array(n);
  const z = new Float64Array(n);
  const o = { x: 0, z: 0 };
  const w = { x: 0, z: 0 };
  for (let k = 0; k < n; k++) {
    const id = 1000 + k * 7919;
    const at = packPlace(k, n, size);
    looseOffset(id, at.x, size, 1, o, v);
    looseWander(id, size, t, 1, w, v);
    x[k] = softRoom(at.x + o.x + w.x, room);
    z[k] = at.z + o.z + w.z;
  }
  keepApartFrom(x, z, sep.sx, sep.sz, n, size, Math.exp(-2 * dt), v, room);
  return { x, z };
}

/** A rider's speed across through one quick lane change, as the peel draws it: a bell over about 0.35 s, one lane in all. */
function across(t: number, start = 0): number {
  const d = 0.35;
  const u = (t - start) / d;
  if (u < 0 || u > 1) return 0;
  return (LANE / d) * 2 * Math.sin(Math.PI * u) ** 2;
}

describe('the flock: much looser packs (Ed, 2026-12-09: "The bike columns are still too neat")', () => {
  it('at 0 the loose settings are exactly the loose packs of before', () => {
    expect(flockLoose(0, { ...LOOSE })).toEqual(LOOSE);
    expect(flockLoose(1, { ...LOOSE })).toEqual(FLOCK.loose);
  });

  it('is much looser than before: offsets across up to about 0.4 m, gaps along about ±50%', () => {
    const v = flockLoose(1, { ...LOOSE });
    let maxX = 0;
    let maxZ = 0;
    const o = { x: 0, z: 0 };
    for (let id = 1; id < 400; id++) {
      looseOffset(id * 31, 0, 0.9, 1, o, v);
      maxX = Math.max(maxX, Math.abs(o.x));
      maxZ = Math.max(maxZ, Math.abs(o.z));
    }
    expect(maxX).toBeGreaterThan(0.35);
    expect(maxX).toBeLessThanOrEqual(0.4 + 1e-9);
    expect(maxZ / 1.75).toBeGreaterThan(0.45);
  });

  it("each rider's place and wander are its own and the same every time", () => {
    const sa = spacing(8);
    const sb = spacing(8);
    let a = { x: new Float64Array(8), z: new Float64Array(8) };
    let b = a;
    for (let t = 0; t < 5; t += 1 / 60) {
      a = lay(8, 0.9, 1, t, sa);
      b = lay(8, 0.9, 1, t, sb);
    }
    expect(Array.from(a.x)).toEqual(Array.from(b.x));
    expect(Array.from(a.z)).toEqual(Array.from(b.z));
  });

  it('wanders forward and back by a metre or more over several seconds', () => {
    const v = flockLoose(1, { ...LOOSE });
    const w = { x: 0, z: 0 };
    let lo = Infinity;
    let hi = -Infinity;
    for (let t = 0; t < 30; t += 0.05) {
      looseWander(4242, 0.9, t, 1, w, v);
      lo = Math.min(lo, w.z);
      hi = Math.max(hi, w.z);
    }
    expect(hi - lo).toBeGreaterThan(1.2);
  });

  it('keeps every rider inside its lane', () => {
    for (const size of [0.74, 0.9, 1.1, 1.2]) {
      const room = packRoom(LANE, size, DRIFT);
      // the room plus half the machine and the lane's wander is never past the lane's edge
      expect(room + 0.38 * Math.max(1, size / 0.9) + DRIFT).toBeLessThanOrEqual(LANE / 2 + 1e-9);
      const sep = spacing(12);
      for (let t = 0; t < 20; t += 1 / 30) {
        const { x } = lay(12, size, 1, t, sep, 1 / 30);
        for (const xi of x) expect(Math.abs(xi)).toBeLessThanOrEqual(room + 1e-9);
      }
    }
  });

  it('never puts two riders on top of each other, and nobody jumps as they drift past each other', () => {
    for (const n of [4, 6, 9, 20]) {
      const sep = spacing(n);
      let was = lay(n, 0.9, 1, 0, sep);
      let passes = 0;
      for (let t = 1 / 60; t < 40; t += 1 / 60) {
        const now = lay(n, 0.9, 1, t, sep);
        for (let i = 0; i < n; i++) {
          for (let j = i + 1; j < n; j++) {
            const overlap = Math.abs(now.x[i] - now.x[j]) < 0.45 && Math.abs(now.z[i] - now.z[j]) < 1.0;
            expect(overlap).toBe(false);
          }
          // (the first frame starts from nothing kept apart: it may move them)
          if (t > 0.1) {
            expect(Math.abs(now.z[i] - was.z[i])).toBeLessThan(0.06);
            expect(Math.abs(now.x[i] - was.x[i])).toBeLessThan(0.03);
          }
          // how far keeping apart has moved a rider stays sane
          expect(Math.hypot(sep.sx[i], sep.sz[i])).toBeLessThan(2);
        }
        for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) if ((i % 2 === j % 2) && Math.sign(now.z[i] - now.z[j]) !== Math.sign(was.z[i] - was.z[j])) passes++;
        was = now;
      }
      // now and then one rides past another of its own file (round it, not through it)
      if (n >= 6) expect(passes).toBeGreaterThan(0);
    }
  });

  it('at 0, keeping apart is exactly as before (the step, from nothing)', () => {
    const x1 = Float64Array.from([0, 0.1, -0.4, 0.42]);
    const z1 = Float64Array.from([0, 0.3, 1.7, 1.75]);
    const x2 = Float64Array.from(x1);
    const z2 = Float64Array.from(z1);
    keepApart(x1, z1, 4, 0.9);
    keepApart(x2, z2, 4, 0.9, flockLoose(0, { ...LOOSE }));
    expect(Array.from(z2)).toEqual(Array.from(z1));
    expect(Array.from(x2)).toEqual(Array.from(x1));
  });

  it('is not tidy rows: the gaps between one rider and the next along vary a lot', () => {
    const sep = spacing(12);
    let z = lay(12, 0.9, 1, 0, sep).z;
    for (let t = 0; t < 7.3; t += 1 / 30) z = lay(12, 0.9, 1, t, sep, 1 / 30).z;
    const s = Array.from(z).sort((a, b) => a - b);
    const gaps = s.slice(1).map((g, i) => g - s[i]);
    expect(Math.max(...gaps) - Math.min(...gaps)).toBeGreaterThan(0.5);
  });
});

describe('the flock: a lane change at any speed (Ed, 2026-12-09: "fall behind towards the back and then catch up, even at fast speeds")', () => {
  function run(amount: number, opts: { lanes?: number; cap?: number; timing?: number } = {}) {
    const d = new FlockDrop();
    const lanes = opts.lanes ?? 1;
    const dt = 1 / 60;
    const z: number[] = [];
    for (let t = 0; t < 3; t += dt) {
      let v = 0;
      for (let k = 0; k < lanes; k++) v += across(t, k * 0.2);
      z.push(d.step(dt, v, LANE_SPEED, amount, opts.timing ?? 1, opts.cap ?? FLOCK.max));
    }
    return z;
  }

  it('at 0 is nothing', () => {
    for (const z of run(0)) expect(z).toBe(0);
  });

  it('falls back noticeably in a lane change, then catches up within about a second', () => {
    const z = run(1);
    const peak = Math.max(...z);
    const at = z.indexOf(peak) / 60;
    expect(peak).toBeGreaterThan(1.3);
    expect(peak).toBeLessThan(FLOCK.max);
    // its deepest a moment after it moves across (the move is 0 to 0.35 s)
    expect(at).toBeGreaterThan(0.15);
    expect(at).toBeLessThan(0.6);
    // caught up to a tenth of that within about a second of its deepest
    expect(z[Math.round((at + 1.1) * 60)]).toBeLessThan(0.1 * peak);
    for (const zi of z) expect(zi).toBeGreaterThanOrEqual(0);
  });

  it('reads the same at 30 m/s and at 240 m/s, where the old drop back all but vanishes', () => {
    // The fall back has no forward speed in it at all; the old drop back (the real path's cost) does.
    const old = (forward: number) => {
      const b = new LaneBody();
      let peak = 0;
      for (let t = 0; t < 1.5; t += 1 / 60) peak = Math.max(peak, b.dropStep(1 / 60, across(t), forward, 1));
      return peak;
    };
    expect(old(240)).toBeLessThan(0.2 * old(30));
    expect(Math.max(...run(1))).toBeGreaterThan(5 * old(240));
  });

  it('each rider its own size and timing, the same every time; at 0 all the same', () => {
    const a = { size: 0, timing: 0 };
    const b = { size: 0, timing: 0 };
    flockTraits(77, 1, a);
    flockTraits(77, 1, b);
    expect(a).toEqual(b);
    const sizes = new Set<number>();
    for (let id = 1; id < 50; id++) {
      flockTraits(id, 1, a);
      sizes.add(Math.round(a.size * 100));
      expect(Math.abs(a.size - 1)).toBeLessThanOrEqual(FLOCK.size);
      expect(Math.abs(a.timing - 1)).toBeLessThanOrEqual(FLOCK.timing);
    }
    expect(sizes.size).toBeGreaterThan(10);
    flockTraits(77, 0, a);
    expect(a).toEqual({ size: 1, timing: 1 });
  });

  it('a run of lanes adds up, but never past the most it may be drawn behind', () => {
    for (const timing of [0.75, 1, 1.25]) {
      for (const zi of run(1 + FLOCK.size, { lanes: 6, timing })) expect(zi).toBeLessThanOrEqual(FLOCK.max);
    }
  });

  it('near anything about to be judged it pulls back to the tight cap within a few frames, never a snap', () => {
    const d = new FlockDrop();
    for (let t = 0; t < 0.35; t += 1 / 60) d.step(1 / 60, across(t), LANE_SPEED, 1, 1, FLOCK.max);
    const before = d.drawn();
    expect(before).toBeGreaterThan(0.5);
    // the danger comes on as view.ts eases it in (`TIGHTEN_ON`, 10 a second)
    expect(flockCap(1, 1)).toBe(FLOCK.tight);
    let last = before;
    let danger = 0;
    for (let f = 0; f < 30; f++) {
      danger += (1 - danger) * (1 - Math.exp(-10 / 60));
      const z = d.step(1 / 60, 0, LANE_SPEED, 1, 1, flockCap(danger, 1));
      expect(last - z).toBeLessThan(0.3);
      last = z;
    }
    expect(last).toBeLessThanOrEqual(FLOCK.tight + 0.05);
    expect(flockCap(0, 1)).toBe(FLOCK.max);
    expect(flockCap(1, 0)).toBe(FLOCK.max);
  });
});

describe('softRoom', () => {
  it('leaves small values alone and never passes the room', () => {
    expect(softRoom(0.3, 1)).toBe(0.3);
    expect(softRoom(-0.69, 1)).toBe(-0.69);
    for (const x of [0.8, 1, 2, 50]) {
      expect(softRoom(x, 1)).toBeLessThanOrEqual(1);
      expect(softRoom(-x, 1)).toBeGreaterThanOrEqual(-1);
    }
  });
});
