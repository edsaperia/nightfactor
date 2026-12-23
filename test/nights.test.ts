/** The nights' dealing (src/render/nights.ts; Ed, question 736): as a shuffled pack, the newest first, changing in the fade between two palettes, never two at once. */
import { describe, expect, it } from 'vitest';
import { DriftSchedule } from '../src/render/drift';
import { joining, MAKE_WAY, NIGHT_PALETTES, nightRow, NIGHTS, Nights, REOPEN, REOPEN_AFTER, Reopening, SECOND_FROM, type Joined, type NightAt, type NightId } from '../src/render/nights';
import { nightNow, setNight, skyUniforms } from '../src/render/cloudLight';
import { tuning } from '../src/sim/tuning';

const STEP = 60, NIGHT = STEP * NIGHT_PALETTES;
const never: Joined = [0, Infinity, Infinity];
/** the nights of a run, in order, each asked for in its middle */
const run = (seed: number, many: number, joined: Joined) => { const s = new Nights(seed); return Array.from({ length: many }, (_, n) => s.at((n + 0.3) * NIGHT, STEP, joined).id); };
/** the same, by riding through them a second at a time, however long each lasts; with when each came */
const ride = (seed: number, many: number, joined: Joined) => {
  const s = new Nights(seed), got: NightId[] = [], came: number[] = [];
  for (let t = joined[0]; got.length < many; t++) { const a = s.at(t, STEP, joined); if (a.n === got.length) { got.push(a.id); came.push(t); } else expect(a.n).toBe(got.length - 1); }
  return { got, came };
};
const SEEDS = Array.from({ length: 60 }, (_, i) => i * 7919 + 1);

describe('the pack', () => {
  it('is twelve nights: six from the start, three from a trillion, three from the starfield', () => {
    expect([0, 1, 2].map((f) => NIGHTS.filter((n) => n.from === f).map((n) => n.name))).toEqual([['Layers', 'Crescent', 'Rising', 'Aurora', 'Sunset', 'Storm'], ['Twins', 'Nebula', 'Primes'], ['Broken', 'Black hole', 'Spiral']]);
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
      const both = ride(seed, 24, [0, at, 7.5 * NIGHT]).got;
      expect(both.slice(0, 8)).toEqual(got.slice(0, 8));
      expect(both[8]).toBe('spiral');
      expect(new Set(both.slice(9, 11))).toEqual(new Set<NightId>(['broken', 'hole']));
      expect(new Set(both.slice(0, 12)).size).toBe(12);
      expect(new Set(both.slice(12, 24)).size).toBe(12);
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

describe('the Spiral', () => {
  it('comes the moment the starfield opens, wherever in a night that is, and lasts to the end of its third palette', () => {
    for (const seed of SEEDS.slice(0, 6)) for (let into = 0; into < NIGHT; into += 7) {
      const opened = 4 * NIGHT + into, j: Joined = [0, 2 * NIGHT, opened], s = new Nights(seed), was = { ...s.at(opened - 0.01, STEP, [0, 2 * NIGHT, Infinity]) };
      // what was up makes way in a second, where it stands, the stars all there already
      const at0 = { ...s.at(opened, STEP, j) }, half = { ...s.at(opened + MAKE_WAY / 2, STEP, j) }, after = { ...s.at(opened + MAKE_WAY, STEP, j) };
      expect(at0).toMatchObject({ id: was.id, n: was.n, phase: was.phase, aside: was.aside, fade: 1, stars: 1 });
      expect(at0.up).toBeCloseTo(was.up, 2);
      expect(half.id).toBe(was.id);
      expect(half.up).toBe(at0.up);
      expect(half.fade).toBeCloseTo(0.5);
      expect(after).toMatchObject({ id: 'spiral', n: was.n + 1, up: 0, fade: 1, stars: 1 });
      const { got, came } = ride(seed, was.n + 3, j), n = got.indexOf('spiral'), long = came[n + 1] - opened;
      expect(n).toBe(was.n + 1);
      expect(long).toBeGreaterThan(2 * STEP - STEP / 3 - 2);
      expect(long).toBeLessThanOrEqual(3 * STEP - STEP / 3 + 1);
    }
  });
  it('is the first night of all, whole at once, if hyperspace opens already past the transition', () => {
    const s = new Nights(9), j: Joined = [100, 100, 100];
    expect(s.at(100, STEP, j)).toMatchObject({ id: 'spiral', n: 0, fade: 1, stars: 1 });
    expect(s.at(110, STEP, j)).toMatchObject({ id: 'spiral', up: 1, stars: 1 });
  });
  it('is dealt like the rest after that, fading in and out, with no stars on any other night', () => {
    const s = new Nights(9), j: Joined = [0, 0, 0];
    let last = 1, times = 0, n = -1;
    for (let t = 0; t < NIGHT * 40; t += 0.5) {
      const a = s.at(t, STEP, j);
      if (a.n !== n) { n = a.n; if (a.id === 'spiral') times++; }
      if (a.id !== 'spiral') expect(a.stars).toBe(0);
      expect(Math.abs(a.stars - last)).toBeLessThan(0.05);
      last = a.stars;
    }
    expect(times).toBeGreaterThan(2);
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

// (REVIEW 3 of PR #633, 1.4: they ran at the palettes' drift, three times too fast in hyperspace, and never with a palette pinned)
describe('what happens as hyperspace and the starfield open takes seconds of play, whatever the drift\'s clock does', () => {
  // (the game's clock runs three times as fast in hyperspace, and stands with a palette pinned)
  for (const rate of [1, 3, 0]) it(`the first night is up in eight seconds, and what was up goes in one, at ${rate} times the clock`, () => {
    const s = new Nights(3), joined: Joined = [100, Infinity, Infinity];
    const up = (play: number) => s.at(100 + play * rate, 180, joined, undefined, play, -Infinity).up;
    expect([up(0), up(8), up(12)]).toEqual([0, 1, 1]);
    expect(up(4)).toBeCloseTo(0.5, 5);
    // the starfield opens thirty seconds in
    // (levelSky.ts: a hair after it began, on a clock that stands)
    const at = Math.max(100 + 30 * rate, 100.001), open: Joined = [100, at, at], then = (play: number) => s.at(at + play * rate, 180, open, undefined, 30 + play, play);
    expect(then(0.5).fade).toBeCloseTo(0.5, 5);
    expect(then(0.5).id).toBe(s.at(at - 0.01, 180, joined, undefined, 30, -Infinity).id);
    expect([then(0.5).stars, then(1).id, then(1).up]).toEqual([1, 'spiral', 0]);
    expect(then(3).up).toBe(1);
  });
});

describe('the Spiral opening again (choice 747)', () => {
  const DT = 1 / 20;
  /** a ride from the starfield's second night on: in it, `below` seconds under it, in it again; every frame's night */
  const again = (on: boolean, below: number) => {
    REOPEN.on = on;
    const nights = new Nights(5), re = new Reopening(), joined: Joined = [0, 0, 0], seen: NightAt[] = [], first = NIGHT * 1.2;
    for (let s = 0; s < 40 + below; s += DT) {
      const t = first + s, out = { ...nights.at(t, STEP, joined, undefined, t, t) }, plain = { ...out };
      re.at(DT, s < 10 || s >= 10 + below, t, STEP, 5, true, out);
      if (!on) expect(out).toEqual(plain);
      seen.push(out);
    }
    REOPEN.on = false;
    return seen;
  };
  it('changes nothing while it is off, nor after less than a minute below', () => {
    expect(again(false, REOPEN_AFTER + 5).some((n) => n.id === 'spiral')).toBe(false);
    expect(again(true, REOPEN_AFTER - 5).some((n) => n.id === 'spiral')).toBe(false);
  });
  it('comes after a minute or more: the stars at once, what was up gone in a second with no step in it', () => {
    const seen = again(true, REOPEN_AFTER + 5), i = seen.findIndex((n) => n.stars > 0);
    expect(i * DT).toBeCloseTo(10 + REOPEN_AFTER + 5, 0);
    expect(seen[i].id).toBe(seen[i - 1].id);
    expect(seen[i].n).toBe(seen[i - 1].n);
    for (let k = i; k < seen.length; k++) {
      expect(seen[k].stars).toBe(1);
      if (seen[k].id !== 'spiral') { expect((k - i) * DT).toBeLessThan(MAKE_WAY + DT); expect(seen[k - 1].fade - seen[k].fade).toBeLessThan(0.1); }
      else if (seen[k - 1].id !== 'spiral') expect([seen[k - 1].fade < 0.02, seen[k].up < 0.02]).toEqual([true, true]);
      else expect(Math.abs(seen[k].up - seen[k - 1].up)).toBeLessThan(0.05);
    }
    expect(seen.at(-1)).toMatchObject({ id: 'spiral', up: 1 });
  });
  it('leaves the Spiral as it is if it is still up', () => {
    REOPEN.on = true;
    const re = new Reopening(), n: NightAt = { id: 'spiral', phase: 0, aside: 0, n: 3, up: 1, fade: 1, stars: 1 };
    re.below = 100;
    re.at(DT, true, 500, STEP, 5, true, n);
    REOPEN.on = false;
    expect(n.n).toBe(3);
  });
});
