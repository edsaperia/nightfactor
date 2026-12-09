import { describe, expect, it } from 'vitest';
import { chroma, deltaE2000, deltaEHex, deuteranopiaHex, hexToLab, hueGap, warmth } from '../src/render/colorMath';
import { cityLights, FIRST_PALETTE, PaletteChooser, PALETTES, paletteById, primeHex } from '../src/render/palettes';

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

      it('41 to 59 keep brightening towards its top colour, and are never the same twice running', () => {
        const beyond = [37, 41, 43, 47, 53, 59].map((p) => primeHex(palette, p));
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

/**
 * The hazard colour: what obstacles carry so they stand out (edge strips, hazard stripes, a rim
 * that reads through the haze). It must sit opposite the palette's own hues, so nothing else in
 * the picture is that colour: no prime (bikes, accents, holograms) and no city light (windows,
 * neon, barrier strips, streetlights, the sky's glow, the beams between bikes).
 */
const HAZARD_MIN_DELTA_E_PRIME = 25;
const HAZARD_MIN_DELTA_E_PRIME_DEUTERANOPIA = 10;
const HAZARD_MIN_DELTA_E_CITY = 25;
/** hue at least this far (CIELAB degrees) from every city light that has a hue of its own */
const HAZARD_MIN_HUE_GAP = 45;
/**
 * Eased for one palette (Ed, 2026-12-09, questions 540-541: a red hazard where it doesn't clash): Sodium and jade's
 * red-orange keeps 30° (not 45°) from its city lights and the ramp colour, the warm sodium windows (33°) and amber ramp
 * being the nearest. Every other rule, and every other palette, is as before.
 */
const HAZARD_CITY_HUE_GAP: Record<string, number> = { jade: 30 };
const cityHueGap = (id: string) => HAZARD_CITY_HUE_GAP[id] ?? HAZARD_MIN_HUE_GAP;
/** below this chroma a colour is near grey or white and its hue means little */
const HUED = 20;
const PRIMES_TO_101 = [...PRIMES_TO_37, 41, 43, 47, 53, 59, 61, 67, 71, 73, 79, 83, 89, 97, 101];

describe('colour helpers for the hazard colour', () => {
  it('hueGap is the shorter way round the hue circle, in degrees', () => {
    expect(hueGap('#ff0000', '#ff0000')).toBeCloseTo(0, 6);
    // red (about 40°) and a cyan opposite it (about 200°) are far apart, whichever comes first
    expect(hueGap('#ff0000', '#00ffff')).toBeGreaterThan(150);
    expect(hueGap('#00ffff', '#ff0000')).toBeCloseTo(hueGap('#ff0000', '#00ffff'), 6);
    // across 0°: magenta-red and a slightly yellower red are close
    expect(hueGap('#ff0040', '#ff2000')).toBeLessThan(40);
  });

  it('chroma is 0 for greys and large for vivid colours', () => {
    expect(chroma('#808080')).toBeCloseTo(0, 3);
    expect(chroma('#ffffff')).toBeCloseTo(0, 3);
    expect(chroma('#00ff00')).toBeGreaterThan(100);
  });

  it('cityLights lists the palette\'s light colours, the sky glow and the accent if there is one', () => {
    const ink = paletteById('ink')!;
    const lights = cityLights(ink);
    for (const c of [...ink.windows, ...ink.neon, ...ink.edge, ink.sodium, ink.sky[ink.sky.length - 1]]) expect(lights).toContain(c);
    const dusk = paletteById('dusk')!;
    expect(cityLights(dusk)).toContain(dusk.accent);
  });
});

describe('the hazard colour of every palette', () => {
  for (const palette of PALETTES) {
    describe(palette.name, () => {
      const hazard = palette.hazard;

      it('is a well-formed, vivid and bright colour', () => {
        expect(hazard).toMatch(/^#[0-9a-f]{6}$/);
        expect(chroma(hazard)).toBeGreaterThanOrEqual(50);
        expect(hexToLab(hazard)[0]).toBeGreaterThanOrEqual(60);
      });

      it(`is at least ΔE ${HAZARD_MIN_DELTA_E_PRIME} from every prime's colour (2 to 101)`, () => {
        for (const p of PRIMES_TO_101) {
          expect(deltaEHex(hazard, primeHex(palette, p)), `prime ${p}`).toBeGreaterThanOrEqual(HAZARD_MIN_DELTA_E_PRIME);
        }
      });

      it(`is at least ΔE ${HAZARD_MIN_DELTA_E_PRIME_DEUTERANOPIA} from every prime's colour under simulated deuteranopia`, () => {
        for (const p of PRIMES_TO_101) {
          const d = deltaEHex(deuteranopiaHex(hazard), deuteranopiaHex(primeHex(palette, p)));
          expect(d, `prime ${p}`).toBeGreaterThanOrEqual(HAZARD_MIN_DELTA_E_PRIME_DEUTERANOPIA);
        }
      });

      it(`is at least ΔE ${HAZARD_MIN_DELTA_E_CITY} from every city light, and ${cityHueGap(palette.id)}° round the hue circle from every hued one`, () => {
        for (const c of cityLights(palette)) {
          expect(deltaEHex(hazard, c), c).toBeGreaterThanOrEqual(HAZARD_MIN_DELTA_E_CITY);
          if (chroma(c) >= HUED) expect(hueGap(hazard, c), c).toBeGreaterThanOrEqual(cityHueGap(palette.id));
        }
      });

      it('is never the jump ramps\' colour (Ed, 2026-12-07: a ramp must not look like an obstacle)', () => {
        const ramp = palette.accent ?? palette.neon[1];
        expect(deltaEHex(hazard, ramp)).toBeGreaterThanOrEqual(HAZARD_MIN_DELTA_E_CITY);
        if (chroma(ramp) >= HUED) expect(hueGap(hazard, ramp)).toBeGreaterThanOrEqual(cityHueGap(palette.id));
      });

      it(`is ${HAZARD_MIN_HUE_GAP}° round the hue circle from every hued prime colour`, () => {
        for (const p of PRIMES_TO_101) {
          const c = primeHex(palette, p);
          if (chroma(c) >= HUED) expect(hueGap(hazard, c), `prime ${p}`).toBeGreaterThanOrEqual(HAZARD_MIN_HUE_GAP);
        }
      });
    });
  }
});
