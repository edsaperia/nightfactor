/**
 * Huge primes' colours (src/render/hugeColours.ts): each prime from HUGE_FROM up takes a colour of its
 * own, from the prime, within its palette's family (Ed, question 463).
 */
import { describe, expect, it } from 'vitest';
import {
  chroma, deltaE2000, deltaEHex, deuteranopiaHex, hexToLab, hexToRgb, hueGap, linearToOklab, srgbToLinear,
} from '../src/render/colorMath';
import { driftPairAllowed, mixHex } from '../src/render/drift';
import {
  HUGE_FROM, HUGE_HAZARD_MIN_DELTA_E, HUGE_HAZARD_MIN_DELTA_E_DEUTERANOPIA, HUGE_HAZARD_MIN_HUE_GAP, HUGE_SLOTS,
  hugeColours, hugeHex, hugeSlot, makeHugeColours,
} from '../src/render/hugeColours';
import { cityLights, PALETTES, primeHex } from '../src/render/palettes';
import { LARGEST_PRIME, nextPrime } from '../src/sim/primes';

/** runs of consecutive primes, from a few starting points up to near the ceiling */
const RUNS = [100, 10_000, 1_000_000, 1e9, 1e12, 1e15].map((start) => {
  const run: number[] = [];
  let p = nextPrime(start);
  for (let i = 0; i < 200; i++) {
    run.push(p);
    p = nextPrime(p + 1);
  }
  return run;
});

const okL = (hex: string) => linearToOklab(srgbToLinear(hexToRgb(hex)))[0];

describe('a huge prime\'s colour comes from the prime', () => {
  it('is the same every time it is asked for, and worked out afresh gives the same colours', () => {
    for (const pal of PALETTES) {
      expect(makeHugeColours(pal)).toEqual(hugeColours(pal));
      for (const p of [61, 10007, 1000003, 1000000007, LARGEST_PRIME]) expect(primeHex(pal, p)).toBe(primeHex(pal, p));
    }
    // Pinned, so a change to the scheme is a deliberate one.
    expect(primeHex(PALETTES[0], 10007)).toBe('#cd720d');
    expect(hugeSlot(10007)).toBe(hugeSlot(10007 + HUGE_SLOTS));
  });

  it(`each palette has ${HUGE_SLOTS} well-formed colours, all different`, () => {
    for (const pal of PALETTES) {
      const cs = hugeColours(pal);
      expect(cs).toHaveLength(HUGE_SLOTS);
      for (const c of cs) expect(c).toMatch(/^#[0-9a-f]{6}$/);
      expect(new Set(cs).size).toBe(HUGE_SLOTS);
    }
  });

  it('the small primes keep their colours: 2 to 37 the scale, 41 to 59 brightening towards beyond', () => {
    for (const pal of PALETTES) {
      [2, 3, 5, 7, 11, 13, 17, 19, 23, 29, 31, 37].forEach((p, i) => expect(primeHex(pal, p)).toBe(pal.primes[i]));
      expect(HUGE_FROM).toBe(61);
      // the old ramp: a fifth of the remaining way from the top of the scale to beyond, per prime
      const top = hexToRgb(pal.primes[11]);
      const to = hexToRgb(pal.beyond);
      [41, 43, 47, 53, 59].forEach((p, i) => {
        const k = 1 - 0.8 ** (i + 1);
        const want = '#' + top.map((v, j) => Math.round((v + (to[j] - v) * k) * 255).toString(16).padStart(2, '0')).join('');
        expect(primeHex(pal, p), `${pal.id} ${p}`).toBe(want);
      });
    }
  });

  it('any two of a palette\'s huge colours are at least ΔE 5 apart', () => {
    for (const pal of PALETTES) {
      const cs = hugeColours(pal).map(hexToLab);
      for (let i = 0; i < cs.length; i++) {
        for (let j = i + 1; j < cs.length; j++) expect(deltaE2000(cs[i], cs[j]), `${pal.id} ${i}-${j}`).toBeGreaterThanOrEqual(5);
      }
    }
  });

  it('consecutive primes differ visibly: never the same colour unless 62 or more apart, and nearly always plainly different', () => {
    for (const pal of PALETTES) {
      let plain = 0;
      let pairs = 0;
      for (const run of RUNS) {
        for (let i = 1; i < run.length; i++) {
          const gap = run[i] - run[i - 1];
          const d = deltaEHex(primeHex(pal, run[i - 1]), primeHex(pal, run[i]));
          if (gap % (2 * HUGE_SLOTS) !== 0) expect(d, `${pal.id} ${run[i - 1]}-${run[i]}`).toBeGreaterThanOrEqual(5);
          pairs++;
          if (d >= 8) plain++;
        }
      }
      expect(plain / pairs, pal.id).toBeGreaterThanOrEqual(0.9);
    }
  });
});

describe('a huge prime\'s colour stays within its palette\'s family', () => {
  for (const pal of PALETTES) {
    describe(pal.name, () => {
      const cs = hugeColours(pal);
      // the scale, sampled finely, in CIELAB
      const scale: ReturnType<typeof hexToLab>[] = [];
      for (let i = 1; i < pal.primes.length; i++) {
        for (let k = 0; k < 20; k++) scale.push(hexToLab(mixHex(pal.primes[i - 1], pal.primes[i], k / 20)));
      }
      const maxChroma = Math.max(...pal.primes.map(chroma));

      it('reads against the night and is never white (CIELAB L* 40 to 97, OKLab L 0.56 to 0.94)', () => {
        for (const c of cs) {
          expect(hexToLab(c)[0], c).toBeGreaterThanOrEqual(40);
          expect(hexToLab(c)[0], c).toBeLessThanOrEqual(97);
          expect(okL(c), c).toBeGreaterThanOrEqual(0.555);
          expect(okL(c), c).toBeLessThanOrEqual(0.945);
        }
      });

      it('lies near the palette\'s own scale (within ΔE 24 of it: a shade lighter or darker at most) and is no more colourful than the scale', () => {
        for (const c of cs) {
          const lab = hexToLab(c);
          expect(Math.min(...scale.map((s) => deltaE2000(lab, s))), c).toBeLessThanOrEqual(24);
          expect(chroma(c), c).toBeLessThanOrEqual(maxChroma * 1.1);
        }
      });

      it(`is never the hazard colour: ΔE ${HUGE_HAZARD_MIN_DELTA_E} from it (${HUGE_HAZARD_MIN_DELTA_E_DEUTERANOPIA} under deuteranopia), ${HUGE_HAZARD_MIN_HUE_GAP}° round the hue circle`, () => {
        for (const c of cs) {
          expect(deltaEHex(c, pal.hazard), c).toBeGreaterThanOrEqual(HUGE_HAZARD_MIN_DELTA_E);
          expect(deltaEHex(deuteranopiaHex(c), deuteranopiaHex(pal.hazard)), c).toBeGreaterThanOrEqual(HUGE_HAZARD_MIN_DELTA_E_DEUTERANOPIA);
          if (chroma(c) >= 20) expect(hueGap(c, pal.hazard), c).toBeGreaterThanOrEqual(HUGE_HAZARD_MIN_HUE_GAP);
        }
      });

      it('is not one of the city\'s light colours', () => {
        const lights = new Set(cityLights(pal));
        for (const c of cs) expect(lights.has(c), c).toBe(false);
      });
    });
  }
});

describe('huge colours follow the palette drift', () => {
  const pairs = PALETTES.flatMap((a) => PALETTES.filter((b) => b !== a && driftPairAllowed(a.id, b.id)).map((b) => [a, b] as const));

  it('mid-blend, every huge colour stays ΔE 10 from the blended hazard colour, on every pair the drift blends', () => {
    for (const [a, b] of pairs) {
      const A = hugeColours(a);
      const B = hugeColours(b);
      for (let k = 1; k < 20; k++) {
        const w = k / 20;
        const hz = mixHex(a.hazard, b.hazard, w);
        for (let i = 0; i < HUGE_SLOTS; i++) {
          expect(deltaEHex(hz, mixHex(A[i], B[i], w)), `${a.id}-${b.id} w ${w} slot ${i}`).toBeGreaterThanOrEqual(10);
        }
      }
    }
  });

  it('a huge prime blends smoothly: no step of 5% moves it more than ΔE 8', () => {
    for (const [a, b] of pairs) {
      for (const p of [10007, 1000003, 1000000007]) {
        let prev = primeHex(a, p);
        for (let k = 1; k <= 20; k++) {
          const c = mixHex(hugeHex(a, p), hugeHex(b, p), k / 20);
          expect(deltaEHex(prev, c), `${a.id}-${b.id} ${p}`).toBeLessThanOrEqual(8);
          prev = c;
        }
      }
    }
  });
});
