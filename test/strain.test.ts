/** The machine shaking apart over the top half of the starfield (src/render/strain.ts; Ed, 2026-12-29, question 763). */
import { describe, expect, it } from 'vitest';
import { STRAIN, Strain, strainFrom, strainOf } from '../src/render/strain';
import { MAX_SCORE } from '../src/sim/primes';
import { tuning } from '../src/sim/tuning';

const FROM = strainFrom(tuning.starfieldAt, MAX_SCORE), DT = 1 / 60;
/** a minute at one place: how hard it shook, second by second and in all */
const minute = (far: number) => { const s = new Strain(), out: number[] = []; for (let i = 0; i < 3600; i++) { s.step(DT, far); out.push(s.now); } return out; };
const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;

describe('the strain near the end', () => {
  it('begins half way up the starfield, about 300 trillion, and grows to the ceiling', () => {
    expect(FROM).toBeGreaterThan(2.9e14);
    expect(FROM).toBeLessThan(3.1e14);
    expect(strainOf(FROM * 0.99, FROM, MAX_SCORE)).toBe(0);
    expect(strainOf(MAX_SCORE, FROM, MAX_SCORE)).toBe(1);
    const by = [0.02, 0.25, 0.5, 0.75, 1].map((f) => mean(minute(f)));
    for (let i = 1; i < by.length; i++) expect(by[i]).toBeGreaterThan(by[i - 1]);
  });
  it('comes in waves, with a lull between even at the last', () => {
    for (const far of [0.3, 0.7, 1]) {
      const m = minute(far), most = Math.max(...m);
      const lull = m.filter((v) => v < most * 0.25).length / m.length;
      expect(lull, `${far}`).toBeGreaterThan(0.25);
      // (never a jump from one frame to the next)
      for (let i = 1; i < m.length; i++) expect(Math.abs(m[i] - m[i - 1])).toBeLessThan(0.12);
    }
  });
  it('never carries a rider near the next lane, nor the dial far', () => {
    const s = new Strain(), out = { x: 0, y: 0, z: 0, lean: 0 };
    for (let i = 0; i < 3600; i++) {
      if (i % 200 === 0) s.jolt();
      s.step(DT, 1);
      for (let k = 0; k < 8; k++) { s.rider(k, out); expect(Math.abs(out.x)).toBeLessThan(0.2); expect(out.y).toBeGreaterThanOrEqual(0); expect(out.y).toBeLessThan(0.12); }
      for (const v of s.dial()) expect(Math.abs(v)).toBeLessThan(13);
    }
  });
  it('an arch is a jolt forward, gone in half a second; and none before the strain begins', () => {
    const s = new Strain(), out = { x: 0, y: 0, z: 0, lean: 0 };
    s.jolt();
    expect(s.kick).toBe(0);
    s.step(DT, 0.5); s.jolt();
    let most = 0;
    for (let i = 0; i < STRAIN.dies * 60 + 2; i++) { s.step(DT, 0.5); most = Math.min(most, s.rider(0, out).z); }
    expect(most).toBeLessThan(-0.5);
    expect(s.rider(0, out).z).toBeCloseTo(0, 6);
  });
  it('stops dead at the ending', () => {
    const s = new Strain();
    for (let i = 0; i < 200; i++) s.step(DT, 1);
    s.jolt(); s.step(DT, 1, true);
    expect([s.now, s.kick, s.far, s.slivers(1)]).toEqual([0, 0, 0, 0]);
  });
});
