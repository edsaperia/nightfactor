import { describe, expect, it } from 'vitest';
import { deltaE2000, deltaEHex, deuteranopiaHex, hexToLab, warmth } from '../src/render/colorMath';
import { FIRST_PALETTE, PaletteChooser, PALETTES, paletteById, primeHex } from '../src/render/palettes';

/** A small seeded generator, so the chooser's draws repeat. */
function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

const PRIMES_TO_37 = [2, 3, 5, 7, 11, 13, 17, 19, 23, 29, 31, 37];
/** Neighbouring primes must differ by at least this much (CIEDE2000), and by this much under deuteranopia. */
const MIN_DELTA_E = 8;
const MIN_DELTA_E_DEUTERANOPIA = 4.5;

describe('colour science', () => {
  it('CIEDE2000 matches the published test pairs (Sharma, Wu and Dalal 2005)', () => {
    expect(deltaE2000([50, 2.6772, -79.7751], [50, 0, -82.7485])).toBeCloseTo(2.0425, 4);
    expect(deltaE2000([50, -1.3802, -84.2814], [50, 0, -82.7485])).toBeCloseTo(1.0, 4);
    expect(deltaE2000([50, 2.5, 0], [73, 25, -18])).toBeCloseTo(27.1492, 4);
    expect(deltaE2000([60.2574, -34.0099, 36.2677], [60.4626, -34.1751, 39.4387])).toBeCloseTo(1.2644, 4);
  });

  it('white is L* 100 and black L* 0', () => {
    expect(hexToLab('#ffffff')[0]).toBeCloseTo(100, 2);
    expect(hexToLab('#000000')[0]).toBeCloseTo(0, 2);
  });

  it('deuteranopia leaves greys alone and makes red and green alike', () => {
    expect(deuteranopiaHex('#808080')).toBe('#808080');
    expect(deltaEHex(deuteranopiaHex('#d04040'), deuteranopiaHex('#709020'))).toBeLessThan(deltaEHex('#d04040', '#709020') / 3);
  });
});

describe('choosing a palette for each run', () => {
  it('the first run of a page load is always Ink and vermilion', () => {
    expect(FIRST_PALETTE).toBe('ink');
    for (let seed = 1; seed <= 20; seed++) expect(new PaletteChooser(seeded(seed)).next()).toBe('ink');
  });

  it('a restart never repeats the palette just used, over many restarts and seeds', () => {
    for (let seed = 1; seed <= 50; seed++) {
      const chooser = new PaletteChooser(seeded(seed));
      let previous = chooser.next();
      for (let run = 0; run < 60; run++) {
        const next = chooser.next();
        expect(next).not.toBe(previous);
        previous = next;
      }
    }
  });

  it('every palette comes round within the first seven runs', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const chooser = new PaletteChooser(seeded(seed));
      const seen = new Set(Array.from({ length: PALETTES.length }, () => chooser.next()));
      expect(seen.size).toBe(PALETTES.length);
    }
  });

  it('there are the four chosen directions and three more, each with its own id', () => {
    expect(PALETTES.map((p) => p.id)).toEqual(['ink', 'steel', 'jade', 'dusk', 'acid', 'moon', 'lantern']);
    expect(paletteById('ink')!.name).toBe('Ink and vermilion');
    expect(paletteById('nope')).toBeUndefined();
  });
});

describe('the prime scale of every palette', () => {
  for (const palette of PALETTES) {
    describe(palette.name, () => {
      const scale = PRIMES_TO_37.map((p) => primeHex(palette, p));

      it('has twelve well-formed colours, for the primes 2 to 37', () => {
        expect(palette.primes).toHaveLength(12);
        for (const c of [...palette.primes, palette.beyond, ...palette.sky, ...palette.neon, ...palette.windows]) {
          expect(c).toMatch(/^#[0-9a-f]{6}$/);
        }
      });

      it('is ordered: each prime brighter or warmer than the one below', () => {
        for (let i = 1; i < scale.length; i++) {
          const a = hexToLab(scale[i - 1]);
          const b = hexToLab(scale[i]);
          expect(b[0] > a[0] || warmth(b) > warmth(a), `${PRIMES_TO_37[i]} after ${PRIMES_TO_37[i - 1]}`).toBe(true);
        }
      });

      it(`keeps neighbouring primes at least ΔE ${MIN_DELTA_E} apart`, () => {
        for (let i = 1; i < scale.length; i++) {
          expect(deltaEHex(scale[i - 1], scale[i]), `${PRIMES_TO_37[i - 1]}-${PRIMES_TO_37[i]}`).toBeGreaterThanOrEqual(MIN_DELTA_E);
        }
      });

      it(`keeps neighbouring primes at least ΔE ${MIN_DELTA_E_DEUTERANOPIA} apart under simulated deuteranopia`, () => {
        for (let i = 1; i < scale.length; i++) {
          const d = deltaEHex(deuteranopiaHex(scale[i - 1]), deuteranopiaHex(scale[i]));
          expect(d, `${PRIMES_TO_37[i - 1]}-${PRIMES_TO_37[i]}`).toBeGreaterThanOrEqual(MIN_DELTA_E_DEUTERANOPIA);
        }
      });

      it('the smallest prime is light enough to read against the night (L* at least 28)', () => {
        expect(hexToLab(scale[0])[0]).toBeGreaterThanOrEqual(28);
      });

      it('beyond 37 keeps brightening towards its top colour, and is never the same twice running', () => {
        const beyond = [37, 41, 43, 47, 53, 59, 61, 67, 71].map((p) => primeHex(palette, p));
        for (let i = 1; i < beyond.length; i++) {
          const a = hexToLab(beyond[i - 1]);
          const b = hexToLab(beyond[i]);
          const target = hexToLab(palette.beyond);
          // Closer to the target than the one before (or already there, for a top colour of pure white).
          expect(deltaE2000(b, target)).toBeLessThanOrEqual(deltaE2000(a, target) + 1e-9);
        }
        expect(primeHex(palette, 41)).not.toBe(primeHex(palette, 37));
      });
    });
  }

  it('a number that is not a prime takes the colour of the prime below it', () => {
    const ink = paletteById('ink')!;
    expect(primeHex(ink, 4)).toBe(primeHex(ink, 3));
    expect(primeHex(ink, 1)).toBe(primeHex(ink, 2));
  });
});
