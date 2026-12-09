/**
 * Palette drift: during a run every colour eases from one palette into the next
 * (about two minutes), holds (about a minute), then moves on. These are the pure
 * parts: the blend in OKLab, the schedule, the colour remap that keeps every
 * prime matchable mid-blend, and the hazard colour keeping its distance from the
 * primes and the city lights on sampled mid-blends.
 */
import { describe, expect, it } from 'vitest';
import {
  chroma, deltaEHex, deuteranopiaHex, hexToLab, hexToRgb, hueGap, linearToSrgb, oklabToRgb, rgbToHex, rgbToOklab, srgbToLinear,
} from '../src/render/colorMath';
import { cityLights, PaletteChooser, PALETTES, paletteById, primeHex, type Palette } from '../src/render/palettes';
import {
  applyRemap, blendPalette, DRIFT_AVOID, DriftSchedule, driftPairAllowed, mixHex, primeHexAt, remapMatrix,
} from '../src/render/drift';
import { HUGE_SLOTS, hugeColours } from '../src/render/hugeColours';

/** A small seeded generator, so draws repeat. */
function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

const PRIMES_TO_37 = [2, 3, 5, 7, 11, 13, 17, 19, 23, 29, 31, 37];
const PRIMES_TO_101 = [...PRIMES_TO_37, 41, 43, 47, 53, 59, 61, 67, 71, 73, 79, 83, 89, 97, 101];
const MID = [0.25, 0.5, 0.75];
const pairs: [Palette, Palette][] = PALETTES.flatMap((a) => PALETTES.filter((b) => b !== a).map((b): [Palette, Palette] => [a, b]));

describe('OKLab', () => {
  it('round-trips sRGB colours', () => {
    for (const hex of ['#000000', '#ffffff', '#ff4b2b', '#2c3aa8', '#00ffe0', '#7f7f7f']) {
      expect(rgbToHex(oklabToRgb(rgbToOklab(hexToRgb(hex))))).toBe(hex);
    }
  });

  it('white is L 1 with no colour, black L 0', () => {
    const w = rgbToOklab([1, 1, 1]);
    expect(w[0]).toBeCloseTo(1, 4);
    expect(Math.hypot(w[1], w[2])).toBeLessThan(1e-4);
    expect(rgbToOklab([0, 0, 0])[0]).toBeCloseTo(0, 6);
  });
});

describe('the blend', () => {
  it('gives each end exactly at 0 and 1', () => {
    expect(mixHex('#ff4b2b', '#6fb8ff', 0)).toBe('#ff4b2b');
    expect(mixHex('#ff4b2b', '#6fb8ff', 1)).toBe('#6fb8ff');
  });

  it('a mid-blend is not washed out: its lightness is half way between the two, which mixing light is not', () => {
    for (const [a, b] of [['#ff4b2b', '#6fb8ff'], ['#ff5fc8', '#6fb8ff'], ['#b6ff3a', '#e8382c'], ['#2c3aa8', '#f6d474']]) {
      const mid = mixHex(a, b, 0.5);
      // What a plain crossfade on the graphics card gives: the average of the two in linear light.
      const la = srgbToLinear(hexToRgb(a));
      const lb = srgbToLinear(hexToRgb(b));
      const light = rgbToHex(linearToSrgb([(la[0] + lb[0]) / 2, (la[1] + lb[1]) / 2, (la[2] + lb[2]) / 2]));
      const L = (h: string) => hexToLab(h)[0];
      const even = (L(a) + L(b)) / 2;
      expect(Math.abs(L(mid) - even), `${a} to ${b}`).toBeLessThan(3);
      expect(Math.abs(L(mid) - even)).toBeLessThan(Math.abs(L(light) - even));
    }
  });

  it('a blended palette is each palette exactly at its own end', () => {
    for (const [a, b] of pairs.slice(0, 6)) {
      const at0 = blendPalette(a, b, 0);
      const at1 = blendPalette(a, b, 1);
      expect(at0.sky).toEqual(a.sky);
      expect(at0.primes).toEqual(a.primes);
      expect(at0.hazard).toBe(a.hazard);
      expect(at1.neon).toEqual(b.neon);
      expect(at1.hazard).toBe(b.hazard);
    }
  });

  it('a prime\'s colour mid-blend is the blend of its colour in each palette, beyond 37 too', () => {
    const ink = paletteById('ink')!;
    const steel = paletteById('steel')!;
    for (const p of [2, 13, 37, 41, 101]) {
      expect(primeHexAt(ink, steel, 0, p)).toBe(primeHex(ink, p));
      expect(primeHexAt(ink, steel, 1, p)).toBe(primeHex(steel, p));
      expect(primeHexAt(ink, steel, 0.5, p)).toBe(mixHex(primeHex(ink, p), primeHex(steel, p), 0.5));
    }
  });
});

describe('the drift schedule', () => {
  const HOLD = 60;
  const BLEND = 120;
  const STEP = HOLD + BLEND;

  it('holds the run\'s palette first, then eases into the next over the blend, then holds that', () => {
    const s = new DriftSchedule('ink', seeded(1));
    expect(s.at(0, STEP)).toEqual({ from: 'ink', to: 'ink', w: 0 });
    expect(s.at(HOLD - 1, STEP).w).toBe(0);
    const next = s.at(HOLD + 1, STEP).to;
    expect(next).not.toBe('ink');
    expect(s.at(HOLD + 1, STEP).from).toBe('ink');
    // Eased: slow at each end, half way at the middle, always rising.
    let last = 0;
    for (let t = HOLD; t < STEP; t += 2) {
      const w = s.at(t, STEP).w;
      expect(w).toBeGreaterThanOrEqual(last - 1e-12);
      last = w;
    }
    expect(s.at(HOLD + BLEND / 2, STEP).w).toBeCloseTo(0.5, 6);
    expect(s.at(HOLD + 2, STEP).w).toBeLessThan(0.01);
    // Then the next palette holds.
    expect(s.at(STEP + 1, STEP)).toEqual({ from: next, to: next, w: 0 });
  });

  it('a step of a different length keeps the same shape: a third holding, two thirds blending', () => {
    const s = new DriftSchedule('ink', seeded(2));
    expect(s.at(29, 90).w).toBe(0);
    expect(s.at(30 + 30, 90).w).toBeCloseTo(0.5, 6);
  });

  it('never moves on to a palette the run has just shown (the last three) while the hazard allows another, and never repeats one', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const s = new DriftSchedule(PALETTES[seed % PALETTES.length].id, seeded(seed));
      const shown: string[] = [];
      for (let k = 0; k < 30; k++) {
        const id = s.at(k * STEP + 1, STEP).from;
        if (shown.length) {
          const last = shown[shown.length - 1];
          expect(id).not.toBe(last);
          const fresh = PALETTES.map((p) => p.id).filter((p) => !shown.slice(-3).includes(p) && driftPairAllowed(last, p));
          if (fresh.length) expect(shown.slice(-3), `seed ${seed} step ${k}`).not.toContain(id);
        }
        shown.push(id);
      }
    }
  });

  it('only ever blends between pairs that keep the hazard colour apart', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const s = new DriftSchedule(PALETTES[seed % PALETTES.length].id, seeded(seed));
      for (let k = 0; k < 30; k++) {
        const { from, to } = s.at(k * STEP + HOLD + 1, STEP);
        expect(driftPairAllowed(from, to), `${from} to ${to}`).toBe(true);
      }
    }
  });

  it('is the same every time for the same random numbers', () => {
    const a = new DriftSchedule('ink', seeded(9));
    const b = new DriftSchedule('ink', seeded(9));
    for (let t = 0; t < 3000; t += 37) expect(a.at(t, STEP)).toEqual(b.at(t, STEP));
  });

  it('can be asked about any time, in any order', () => {
    const a = new DriftSchedule('jade', seeded(4));
    const later = a.at(2000, STEP);
    const b = new DriftSchedule('jade', seeded(4));
    for (let t = 0; t < 2000; t += 50) b.at(t, STEP);
    expect(b.at(2000, STEP)).toEqual(later);
  });
});

describe('primes stay matchable mid-blend', () => {
  it('the colour remap carries each prime\'s first-palette colour exactly onto its blended colour', () => {
    const base = paletteById('ink')!;
    const m = new Array<number>(9);
    for (const [a, b] of pairs) {
      for (const w of [0, ...MID, 1]) {
        for (const p of PRIMES_TO_101) {
          const c0 = srgbToLinear(hexToRgb(primeHex(base, p)));
          const c1 = srgbToLinear(hexToRgb(primeHexAt(a, b, w, p)));
          remapMatrix(c0, c1, m);
          const got = applyRemap(m, c0);
          for (let i = 0; i < 3; i++) expect(Math.abs(got[i] - c1[i]), `${a.id}-${b.id} ${w} prime ${p}`).toBeLessThan(1e-9);
        }
      }
    }
  });

  it('the remap leaves white white, and is exactly no change when the colour has not moved', () => {
    const m = new Array<number>(9);
    remapMatrix([0.8, 0.1, 0.05], [0.1, 0.3, 0.9], m);
    const white = applyRemap(m, [1, 1, 1]);
    for (const v of white) expect(v).toBeCloseTo(1, 9);
    remapMatrix([0.8, 0.1, 0.05], [0.8, 0.1, 0.05], m);
    expect(m).toEqual([1, 0, 0, 0, 1, 0, 0, 0, 1]);
  });

  it('a near-white prime (far beyond 37) still lands exactly on its blended colour', () => {
    const m = new Array<number>(9);
    const c0 = srgbToLinear(hexToRgb('#fffffe'));
    const c1 = srgbToLinear(hexToRgb('#c0e0ff'));
    remapMatrix(c0, c1, m);
    const got = applyRemap(m, c0);
    for (let i = 0; i < 3; i++) expect(got[i]).toBeCloseTo(c1[i], 9);
  });
});

/**
 * Mid-blend, the hazard colour cannot keep all of PR #29's rules (ΔE 25 from every prime and city
 * light, 10 under deuteranopia, 45° of hue): blending two palettes spreads the primes and city lights
 * across so many hues that, for nearly every pair, nothing stays that far from all of them (only
 * Ink and vermilion with Paper lantern does). So the drift blends only between pairs that keep the
 * weaker guarantees below all the way across, and never between the others (DRIFT_AVOID). At rest,
 * every palette still keeps the full rules (test/palettes.test.ts).
 */
const MID_HAZARD_MIN_DELTA_E = 10;
const MID_NEIGHBOUR_MIN_DELTA_E = 2;
/** every 5% of the blend */
const FINE = Array.from({ length: 19 }, (_, i) => (i + 1) * 0.05);

/** How a blend from a to b does at weight w: the closest the hazard comes to a prime and to a city light, and the closest two neighbouring primes come. */
function midBlend(a: Palette, b: Palette, w: number): { prime: number; city: number; neighbours: number } {
  const hz = mixHex(a.hazard, b.hazard, w);
  const primes = PRIMES_TO_101.map((p) => primeHexAt(a, b, w, p));
  const prime = Math.min(...primes.map((c) => deltaEHex(hz, c)));
  const mid = blendPalette(a, b, w);
  const city = Math.min(...cityLights(mid).map((c) => deltaEHex(mid.hazard, c)));
  let neighbours = Infinity;
  for (let i = 1; i < PRIMES_TO_37.length; i++) neighbours = Math.min(neighbours, deltaEHex(primes[i - 1], primes[i]));
  return { prime, city, neighbours };
}

/** The closest the blended hazard comes to a blended huge colour (test/hugeColours.test.ts holds the allowed pairs to ΔE 10). */
function hugeMid(a: Palette, b: Palette, w: number): number {
  const A = hugeColours(a);
  const B = hugeColours(b);
  const hz = mixHex(a.hazard, b.hazard, w);
  let d = Infinity;
  for (let i = 0; i < HUGE_SLOTS; i++) d = Math.min(d, deltaEHex(hz, mixHex(A[i], B[i], w)));
  return d;
}

const keepsApart = (a: Palette, b: Palette) =>
  FINE.every((w) => {
    const m = midBlend(a, b, w);
    return m.prime >= MID_HAZARD_MIN_DELTA_E && m.city >= MID_HAZARD_MIN_DELTA_E && m.neighbours >= MID_NEIGHBOUR_MIN_DELTA_E
      && hugeMid(a, b, w) >= MID_HAZARD_MIN_DELTA_E;
  });

describe('the hazard colour mid-blend', () => {
  const allowed = pairs.filter(([a, b]) => driftPairAllowed(a.id, b.id));

  it('every palette can drift into at least one other, and the avoided pairs are listed both ways round', () => {
    for (const p of PALETTES) expect(allowed.some(([a]) => a === p), p.name).toBe(true);
    for (const [a, b] of DRIFT_AVOID) {
      expect(driftPairAllowed(a, b)).toBe(false);
      expect(driftPairAllowed(b, a)).toBe(false);
    }
    expect(allowed.length).toBe(2 * (21 - DRIFT_AVOID.length));
  });

  it(`each avoided pair really does fail: the hazard comes within ΔE ${MID_HAZARD_MIN_DELTA_E} of a prime or a city light, or two neighbouring primes within ${MID_NEIGHBOUR_MIN_DELTA_E}`, () => {
    for (const [a, b] of DRIFT_AVOID) expect(keepsApart(paletteById(a)!, paletteById(b)!), `${a} to ${b}`).toBe(false);
  });

  for (const [a, b] of allowed) {
    it(`${a.name} to ${b.name}: the blended hazard stays ΔE ${MID_HAZARD_MIN_DELTA_E} from every blended prime and city light, and neighbouring primes ${MID_NEIGHBOUR_MIN_DELTA_E} apart, all the way across`, () => {
      for (const w of FINE) {
        const m = midBlend(a, b, w);
        expect(m.prime, `w ${w.toFixed(2)} prime`).toBeGreaterThanOrEqual(MID_HAZARD_MIN_DELTA_E);
        expect(m.city, `w ${w.toFixed(2)} city`).toBeGreaterThanOrEqual(MID_HAZARD_MIN_DELTA_E);
        expect(m.neighbours, `w ${w.toFixed(2)} neighbours`).toBeGreaterThanOrEqual(MID_NEIGHBOUR_MIN_DELTA_E);
      }
    });
  }

  it('Ink and vermilion with Paper lantern keeps every one of the rest rules all the way across', () => {
    const [a, b] = [paletteById('ink')!, paletteById('lantern')!];
    for (const w of FINE) {
      const hz = mixHex(a.hazard, b.hazard, w);
      for (const p of PRIMES_TO_101) {
        const c = primeHexAt(a, b, w, p);
        expect(deltaEHex(hz, c)).toBeGreaterThanOrEqual(25);
        expect(deltaEHex(deuteranopiaHex(hz), deuteranopiaHex(c))).toBeGreaterThanOrEqual(10);
        if (chroma(c) >= 20) expect(hueGap(hz, c)).toBeGreaterThanOrEqual(45);
      }
      const mid = blendPalette(a, b, w);
      for (const c of cityLights(mid)) {
        expect(deltaEHex(mid.hazard, c)).toBeGreaterThanOrEqual(25);
        if (chroma(c) >= 20) expect(hueGap(mid.hazard, c)).toBeGreaterThanOrEqual(45);
      }
    }
  });
});

describe('the restart chooser and the drift', () => {
  it('a restart can be told the palette on screen, and then never picks it', () => {
    for (let seed = 1; seed <= 30; seed++) {
      const chooser = new PaletteChooser(seeded(seed));
      chooser.next();
      for (let run = 0; run < 40; run++) {
        const showing = PALETTES[(seed + run) % PALETTES.length].id;
        expect(chooser.next(showing)).not.toBe(showing);
      }
    }
  });

  it('without being told, it behaves exactly as before', () => {
    const a = new PaletteChooser(seeded(5));
    const b = new PaletteChooser(seeded(5));
    for (let run = 0; run < 20; run++) expect(a.next()).toBe(b.next(undefined));
  });
});
