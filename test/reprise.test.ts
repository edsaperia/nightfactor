import { describe, expect, it } from 'vitest';
import { Am, Em, F } from '../src/audio/harmony';
import { makeHook } from '../src/audio/music';
import { REPRISE_SHAPES, REPRISE_SPACES, reprisePhrase, reprisePlays } from '../src/audio/starLead';

/** a seeded rnd for hooks */
const rng = (seed: number) => () => {
  seed = (seed * 16807) % 2147483647;
  return seed / 2147483647;
};

describe('the reprise of the city hook (src/audio/starLead.ts; the reprise lab, Ed 2026-12-13)', () => {
  it('keeps the chord\'s last bar a rest in every repeat, climb, resolve and colour', () => {
    // (every combination, 2700 a hook, over 20 hooks: checked in plain code and asserted once, since an expect per note
    // was some 14 million calls and timed out on CI)
    const bad: string[] = [];
    for (let seed = 1; seed <= 20; seed++) {
      const hook = makeHook(rng(seed));
      for (let repeat = 0; repeat < 9; repeat++) for (let climb = 0; climb < 3; climb++) for (let resolve = 0; resolve < 5; resolve++)
      for (let colour = 0; colour < 5; colour++) for (let slot = 0; slot < 4; slot++) {
        const notes = reprisePhrase(hook, [Am, F, Em, Em][slot], slot, colour, repeat, climb, resolve);
        const wrong = !notes.length || notes.some(([s, l]) => !(s >= 0 && s < 48 && l > 0));
        if (wrong) bad.push(`seed ${seed} repeat ${repeat} climb ${climb} resolve ${resolve} colour ${colour} slot ${slot}`);
      }
    }
    expect(bad).toEqual([]);
  });

  it('repeat and climb: a step higher each phrase of the set, the fourth resolving onto its chord\'s root', () => {
    for (let seed = 1; seed < 60; seed++) {
      const hook = makeHook(rng(seed));
      const first = (slot: number) => reprisePhrase(hook, Am, slot, 1, 0)[0][2];
      expect(first(1)).toBeGreaterThan(first(0));
      expect(first(2)).toBeGreaterThan(first(1));
      const fourth = reprisePhrase(hook, Em, 3, 1, 0);
      expect(fourth[fourth.length - 1][2] % 12).toBe(4);
      expect(fourth[fourth.length - 1][3]).toBe(false);
    }
  });

  it('colours: pentatonic as in the city, natural minor on all seven, harmonic\'s G sharp over E, Phrygian\'s B flat', () => {
    for (let seed = 1; seed < 80; seed++) {
      const hook = makeHook(rng(seed));
      for (const [, , m] of reprisePhrase(hook, Am, 0, 0, 0)) expect([9, 0, 2, 4, 7]).toContain(m % 12);
      for (const [, , m] of reprisePhrase(hook, Am, 0, 1, 0)) expect([9, 11, 0, 2, 4, 5, 7]).toContain(m % 12);
      for (const [, , m] of reprisePhrase(hook, Em, 3, 3, 0)) expect(m % 12).not.toBe(7);
      for (const [, , m] of reprisePhrase(hook, Am, 0, 4, 0)) expect(m % 12).not.toBe(11);
      const third = reprisePhrase(hook, Am, 0, 2, 0);
      expect(third[third.length - 1][2] % 12).toBe(0);
    }
  });

  it('every repeat, climb and resolve ends its set on the chord\'s root; resolving up lands above resolving down', () => {
    for (let seed = 1; seed < 60; seed++) {
      const hook = makeHook(rng(seed));
      for (let repeat = 0; repeat < 9; repeat++) for (let climb = 0; climb < 3; climb++) for (let resolve = 0; resolve < 5; resolve++) {
        const fourth = reprisePhrase(hook, Em, 3, 1, repeat, climb, resolve);
        const end = fourth[fourth.length - 1];
        expect(end[2] % 12).toBe(4);
        if (resolve !== 4) expect(end[3]).toBe(false);
      }
      const up = reprisePhrase(hook, Em, 3, 1, 0, 0, 1);
      const down = reprisePhrase(hook, Em, 3, 1, 0);
      expect(up[up.length - 1][2]).toBeGreaterThan(down[down.length - 1][2]);
      // repeated notes: one pitch until the last (straight eighths), a step up and back in the stepping pattern
      const plain = reprisePhrase(hook, Am, 0, 1, 0);
      expect(new Set(plain.slice(0, -1).map((x) => x[2])).size).toBe(1);
      expect(new Set(reprisePhrase(hook, Am, 0, 1, 8).map((x) => x[2])).size).toBe(2);
      // climbing two steps a phrase lifts further than one
      expect(reprisePhrase(hook, Am, 2, 1, 0, 1)[0][2]).toBeGreaterThan(reprisePhrase(hook, Am, 2, 1, 0)[0][2]);
    }
  });

  it('plays where it is set: the first set after the crash, every other set, only at the crash, every set', () => {
    // (landed at hyperspace's bar 20: its set 1, bar 4 of it)
    expect(reprisePlays(0, 20, 20)).toBe(true);
    expect(reprisePlays(0, 40, 20)).toBe(true);
    expect(reprisePlays(0, 48, 20)).toBe(false);
    expect(reprisePlays(1, 50, 20)).toBe(true);
    expect(reprisePlays(1, 40, 20)).toBe(false);
    expect(reprisePlays(2, 23, 20)).toBe(true);
    expect(reprisePlays(2, 24, 20)).toBe(false);
    expect(reprisePlays(3, 999, 20)).toBe(true);
  });
});

describe('more space, more varied (Ed, 2026-12-14: "introduce variations with more rests and entirely quiet phrases. Make variations more varied")', () => {
  it('every shape and space stays in its phrase: the chord\'s last bar a rest, silent phrases silent, the set still resolving', () => {
    const bad: string[] = [];
    for (let seed = 1; seed <= 20; seed++) {
      const hook = makeHook(rng(seed));
      for (let shape = 0; shape < REPRISE_SHAPES.length; shape++) for (let space = 0; space < REPRISE_SPACES.length; space++)
      for (let climb = 0; climb < 3; climb++) for (let resolve = 0; resolve < 5; resolve++) for (let slot = 0; slot < 4; slot++) {
        const notes = reprisePhrase(hook, [Am, F, Em, Em][slot], slot, 1, 0, climb, resolve, 'minor', shape, space);
        const silent = (space === 2 && slot === 1) || (space === 3 && (slot === 1 || slot === 2)) || (space === 4 && slot < 3);
        const where = `seed ${seed} shape ${shape} space ${space} climb ${climb} resolve ${resolve} slot ${slot}`;
        if (silent !== (notes.length === 0)) bad.push(`${where}: silent ${silent}, ${notes.length} notes`);
        if (notes.some(([st, l]) => !(st >= 0 && st < 48 && l > 0))) bad.push(`${where}: out of the phrase`);
        if (slot === 3 && notes.length && notes[notes.length - 1][2] % 12 !== 4) bad.push(`${where}: does not resolve`);
      }
    }
    expect(bad).toEqual([]);
  });

  it('rests inside a phrase leave out every other note', () => {
    const hook = makeHook(rng(7));
    for (let shape = 0; shape < REPRISE_SHAPES.length; shape++) {
      const full = reprisePhrase(hook, Am, 0, 1, 0, 0, 0, 'minor', shape, 0);
      const rests = reprisePhrase(hook, Am, 0, 1, 0, 0, 0, 'minor', shape, 1);
      if (full.length > 2) expect(rests.length).toBe(Math.ceil(full.length / 2) + (full.length % 2 === 0 ? 1 : 0));
    }
  });

  it('the hook recast: upside down mirrors its contour, leaping octaves jumps twelve, the fragment is its first two notes', () => {
    for (let seed = 1; seed <= 30; seed++) {
      const hook = makeHook(rng(seed));
      const n = hook.rhythm.length;
      const plain = reprisePhrase(hook, Am, 0, 0, 0, 0, 0, 'minor', 4).slice(0, n).map((x) => x[2]);
      const up = (xs: number[]) => xs.slice(1).map((x, i) => Math.sign(x - xs[i]));
      const asIs = reprisePhrase(hook, Am, 0, 0, 0, 0, 0, 'minor', 2).slice(0, n).map((x) => x[2]);
      expect(up(plain)).toEqual(up(asIs).map((d) => -d || 0));
      const leaps = reprisePhrase(hook, Am, 0, 0, 0, 0, 0, 'minor', 6).slice(0, n).map((x) => x[2]);
      if (n > 1) expect(leaps[1] - asIs[1]).toBe(12);
      const frag = new Set(reprisePhrase(hook, Am, 0, 0, 0, 0, 0, 'minor', 5).slice(0, -1).map((x) => x[2]));
      expect(frag.size).toBeLessThanOrEqual(2);
    }
  });
});
