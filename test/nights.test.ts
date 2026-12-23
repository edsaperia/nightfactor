/** The nights' dealing (src/render/nights.ts; Ed, question 736): as a shuffled pack, the newest first, changing in the fade between two palettes, never two at once. */
import { describe, expect, it } from 'vitest';
import { DriftSchedule } from '../src/render/drift';
import { joining, NIGHT_PALETTES, nightRow, NIGHTS, Nights, SECOND_FROM, type Joined, type NightId } from '../src/render/nights';
import { nightNow, setNight, skyUniforms } from '../src/render/cloudLight';
import { tuning } from '../src/sim/tuning';

const STEP = 60, NIGHT = STEP * NIGHT_PALETTES;
const never: Joined = [0, Infinity, Infinity];
/** the nights of a run, in order, each asked for in its middle */
const run = (seed: number, many: number, joined: Joined) => { const s = new Nights(seed); return Array.from({ length: many }, (_, n) => s.at((n + 0.3) * NIGHT, STEP, joined).id); };
const SEEDS = Array.from({ length: 60 }, (_, i) => i * 7919 + 1);

describe('the pack', () => {
  it('is eleven nights: six from the start, three from a trillion, two from the starfield', () => {
    expect([0, 1, 2].map((f) => NIGHTS.filter((n) => n.from === f).map((n) => n.name))).toEqual([['Layers', 'Crescent', 'Rising', 'Aurora', 'Sunset', 'Storm'], ['Twins', 'Nebula', 'Primes'], ['Broken', 'Black hole']]);
  });
  it('each comes once before any comes again, never one twice running, by turns a body and what fills the sky where that can be', () => {
    for (const seed of SEEDS) {
      const got = run(seed, 24, never);
      for (let r = 0; r < 4; r++) expect(new Set(got.slice(r * 6, r * 6 + 6)).size).toBe(6);
      for (let i = 1; i < got.length; i++) { expect(got[i]).not.toBe(got[i - 1]); if (i % 6) expect(nightRow(got[i]).body).not.toBe(nightRow(got[i - 1]).body); }
    }
  });
  it('another order for another seed, and the same for the same, however it is asked', () => {
    expect(new Set(SEEDS.map((s) => run(s, 6, never).join())).size).toBeGreaterThan(25);
    const s = new Nights(5), back = Array.from({ length: 20 }, (_, i) => 19 - i).map((n) => s.at((n + 0.3) * NIGHT, STEP, never).id).reverse();
    expect(back).toEqual(run(5, 20, never));
  });
  it('newcomers come first, from the next night on, and then what was left; nothing already shown or showing changes', () => {
    for (const seed of SEEDS) {
      const before = run(seed, 40, never), at = 2.4 * NIGHT, got = run(seed, 40, [0, at, Infinity]);
      expect(got.slice(0, 3)).toEqual(before.slice(0, 3));
      expect(got.slice(3, 6).map((id) => nightRow(id).from)).toEqual([1, 1, 1]);
      // the three not yet seen of the first six are still to come before any repeats
      expect(new Set(got.slice(0, 9)).size).toBe(9);
      const both = run(seed, 40, [0, at, 7.5 * NIGHT]);
      expect(both.slice(0, 8)).toEqual(got.slice(0, 8));
      expect(new Set(both.slice(8, 10))).toEqual(new Set<NightId>(['broken', 'hole']));
      expect(new Set(both.slice(0, 11)).size).toBe(11);
      expect(new Set(both.slice(11, 22)).size).toBe(11);
    }
  });
  it('what joined stays joined when the number falls', () => {
    const s = tuning.starfieldAt;
    let j: Joined = never;
    expect(joining(j, SECOND_FROM - 1, s, 10)).toBe(j);
    j = joining(j, SECOND_FROM, s, 50);
    expect(j).toEqual([0, 50, Infinity]);
    expect(joining(j, 5, s, 90)).toBe(j);
    expect(joining(j, s, s, 120)).toEqual([0, 50, 120]);
  });
  it('Layers and Twins show another phase each time', () => {
    for (const seed of SEEDS.slice(0, 12)) for (const id of ['layers', 'twins'] as const) {
      const s = new Nights(seed), got: number[] = [];
      for (let n = 0; n < 60; n++) { const a = s.at((n + 0.3) * NIGHT, STEP, [0, 0, 0]); if (a.id === id) got.push(a.phase); }
      expect(got.length).toBeGreaterThan(3);
      for (let i = 1; i < got.length; i++) expect(got[i]).not.toBe(got[i - 1]);
    }
  });
});

describe('the change', () => {
  it('falls in the fade between two palettes, one gone before the next comes, without a step', () => {
    const s = new Nights(3), drift = new DriftSchedule('ink', () => 0.4);
    let last = s.at(20, STEP, never).up, n = 0, changes = 0;
    for (let t = 20; t < NIGHT * 9; t += 0.1) {
      const a = s.at(t, STEP, never), w = drift.at(t, STEP).w;
      if (a.up < 1) expect(w).toBeGreaterThan(0);
      expect(Math.abs(a.up - last)).toBeLessThan(0.02);
      if (a.n !== n) { expect(a.n).toBe(n + 1); expect(a.up).toBeLessThan(0.001); expect(last).toBeLessThan(0.001); n = a.n; changes++; }
      last = a.up;
    }
    expect(changes).toBe(9);
  });
  it('the first comes as hyperspace opens, whenever that is, and lasts to the end of the third palette', () => {
    const s = new Nights(3), j: Joined = [250, Infinity, Infinity];
    expect(s.at(250, STEP, j).up).toBe(0);
    expect(s.at(262, STEP, j)).toMatchObject({ up: 1, n: 0 });
    expect(s.at(250 - 10 + NIGHT + 5, STEP, j).n).toBe(1);
  });
});

describe('each night is the light', () => {
  const u = skyUniforms, read = () => [u.uLampA, u.uLampB, u.uLampC].flatMap((v) => v.value.toArray()).concat(u.uFill.value.toArray(), u.uHalo.value.x);
  it('lights the clouds its own way, and when it has gone leaves the same dark as any other', () => {
    const lit = new Set<string>(), dark = new Set<string>();
    for (const { id } of NIGHTS) { setNight(id, 1, 0, 0); lit.add(read().map((v) => v.toFixed(4)).join()); setNight(id, 0, 0, 0); dark.add(read().map((v) => v.toFixed(4)).join()); }
    expect(lit.size).toBe(NIGHTS.length);
    expect(dark.size).toBe(1);
  });
  it('a body goes down until all of it is behind the ground, and what fills the sky stays where it is', () => {
    for (const { id, body } of NIGHTS) {
      setNight(id, 1, 0, 0.3);
      const high = nightNow.high;
      let last = high;
      for (let up = 1; up >= 0; up -= 0.05) { setNight(id, up, 0, 0.3); expect(nightNow.high).toBeLessThanOrEqual(last + 1e-9); last = nightNow.high; }
      setNight(id, 0, 0, 0.3);
      if (body) expect(nightNow.high + nightNow.size).toBeLessThan(0.001); else expect(nightNow.high).toBe(high);
    }
  });
});
