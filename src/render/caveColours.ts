/**
 * The caves' rock in the palette's colours (Ed, 2026-12-22: "blue and orange? Actually we have palette cycling still? how will
 * that feature here?"): deep rock cool, from the palette's lowest prime, and rock near the light warm, from a high one, with
 * the palette's own middle between them. Whatever the palette, or a blend of two, they are brought to the same three
 * brightnesses, so crystals, riders and scoring arches stand out of all of them alike, and kept off the hazard's red: the
 * nearer to it one comes, the more of plum (deep) or amber (warm) is in it. Worked out palette by palette (`rockIn`) and mixed as the
 * drift goes (colors.ts PaletteColours), so nothing jumps.
 */
import { paletteRgb } from './colors';
import { AMBER, PLUM, tame, type RGB } from './offRed';
import { primeHex, type Palette } from './palettes';

/** the primes the rock takes its cool, middle and warm colours from (29, not 23: dusk's 23, darkened, is a red) */
export const CAVE_PRIMES = [2, 13, 29] as const;
/** how bright each is, linear luminance; everything on the road is far brighter */
export const CAVE_TONES = { cool: 0.026, mid: 0.06, warm: 0.17 };

/** The rock's three colours from three of the palette's (linear RGB). */
export function caveColours(low: RGB, middle: RGB, high: RGB): { cool: RGB; mid: RGB; warm: RGB } {
  const cool = tame(low, CAVE_TONES.cool), warm = tame(high, CAVE_TONES.warm, AMBER, 1.5);
  const own = tame(middle, CAVE_TONES.mid, PLUM);
  const between = tame([cool[0] + warm[0], cool[1] + warm[1], cool[2] + warm[2]], CAVE_TONES.mid);
  return { cool, mid: tame([own[0] + between[0], own[1] + between[1], own[2] + between[2]], CAVE_TONES.mid), warm };
}

/** The rock's colours in one palette: cool, middle, warm, and that of the openings' edges, the warm most of the way to white. */
export function rockIn(p: Palette): RGB[] {
  const { cool, mid, warm } = caveColours(...(CAVE_PRIMES.map((q) => paletteRgb(primeHex(p, q))) as [RGB, RGB, RGB]));
  return [cool, mid, warm, tame(warm, 1).map((v) => 0.42 + 0.3 * v) as RGB];
}
