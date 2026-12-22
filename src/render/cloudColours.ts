/**
 * The clouds' and the sky's colours from the live palette (Ed, 2026-12-22, of the caves: "Actually we have palette cycling
 * still? how will that feature here?"): deep cloud from the palette's lowest prime, warmer and brighter up through its
 * middle ones to its highest where light comes through. As the caves' (caveColours.ts, whose `tame` this uses): the same
 * brightnesses whatever the palette, or a blend of two, and turned to plum or amber as they near the hazard's red. Pure.
 */
import { tame, type RGB } from './caveColours';

/** the primes the four tones are taken from: the sketch's own */
export const CLOUD_PRIMES = [2, 7, 23, 37] as const;
/** how bright each is, linear luminance: lane dots, riders, arches and lightning in a lane are all brighter than the third, and only a thin edge against the sun comes near the last */
export const CLOUD_TONES = [0.038, 0.115, 0.27, 0.56] as const;
const PLUM: RGB = [0.95, 0.55, 5.6], AMBER: RGB = [1.75, 0.86, 0.17], GREEN: RGB = [0.22, 1.25, 0.72];

export interface CloudColours { tones: [RGB, RGB, RGB, RGB]; aurora: RGB; auroraTop: RGB }
/** The tones from four of the palette's colours (linear), low to high; and the aurora's two: its foot leaning `green` of the way to green, its top the palette's own. */
export function cloudColours(c: readonly RGB[], green = 0.65): CloudColours {
  const tones = c.map((v, i) => tame(v, CLOUD_TONES[i], i < 2 ? PLUM : AMBER, i < 2 ? 1 : 1.1)) as CloudColours['tones'];
  const foot = tame(c[2], 1, AMBER), own = foot.map((v, i) => v + (GREEN[i] - v) * green) as RGB;
  return { tones, aurora: tame(own, 0.42, AMBER), auroraTop: tame(c[1], 0.16, PLUM) };
}
