/**
 * The clouds' and the sky's colours from the live palette (Ed, 2026-12-22, of the caves: "Actually we have palette cycling
 * still? how will that feature here?"): deep cloud from the palette's lowest prime, warmer and brighter up through its
 * middle ones to its highest where light comes through. As the caves' (caveColours.ts; both by offRed.ts): the same
 * brightnesses whatever the palette, or a blend of two, and turned to plum or amber as they near the hazard's red. Worked out palette by palette (`skyIn`) and mixed as the drift goes (colors.ts PaletteColours).
 */
import { paletteRgb } from './colors';
import { AMBER, PLUM, RED, tame, type RGB } from './offRed';
import { primeHex, type Palette } from './palettes';

/** the primes the four tones are taken from: the sketch's own */
export const CLOUD_PRIMES = [2, 7, 23, 37] as const;
/** how bright each is, linear luminance: lane dots, riders, arches and lightning in a lane are all brighter than the third, and only a thin edge against the sun comes near the last */
export const CLOUD_TONES = [0.038, 0.115, 0.27, 0.56] as const;
const GREEN: RGB = [0.22, 1.25, 0.72];

export interface CloudColours { tones: [RGB, RGB, RGB, RGB]; aurora: RGB; auroraTop: RGB }
/** The tones from four of the palette's colours (linear), low to high, the warm ones kept as far off red as the deep, for cloud fills the sky; and the aurora's two: its foot leaning `green` of the way to green, its top the palette's own. */
export function cloudColours(c: readonly RGB[], green = 0.65): CloudColours {
  const tones = c.map((v, i) => tame(v, CLOUD_TONES[i], i < 2 ? PLUM : AMBER, i < 2 ? 1 : 1.1, RED.plum)) as CloudColours['tones'];
  const foot = tame(c[2], 1, AMBER, 1, RED.plum), own = foot.map((v, i) => v + (GREEN[i] - v) * green) as RGB;
  return { tones, aurora: tame(own, 0.42, AMBER, 1, RED.plum), auroraTop: tame(c[1], 0.16, PLUM) };
}
/** The same in one palette, in a row: the four tones, the aurora and its top. */
export function skyIn(p: Palette, green: number): RGB[] {
  const { tones, aurora, auroraTop } = cloudColours(CLOUD_PRIMES.map((q) => paletteRgb(primeHex(p, q))), green);
  return [...tones, aurora, auroraTop];
}
