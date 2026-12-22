/**
 * The caves' rock in the palette's colours (Ed, 2026-12-22: "blue and orange? Actually we have palette cycling still? how will
 * that feature here?"): deep rock cool, from the palette's lowest prime, and rock near the light warm, from a high one, with
 * the palette's own middle between them. Whatever the palette, or a blend of two, they are brought to the same three
 * brightnesses, so crystals, riders and scoring arches stand out of all of them alike, and kept off the hazard's red: the
 * nearer to it one comes, the more of plum (deep) or amber (warm) is in it, so nothing jumps as the palette drifts. Pure.
 */
export type RGB = [number, number, number];

/** the primes the rock takes its cool, middle and warm colours from (29, not 23: dusk's 23, darkened, is a red) */
export const CAVE_PRIMES = [2, 13, 29] as const;
/** how bright each is, linear luminance; everything on the road is far brighter */
export const CAVE_TONES = { cool: 0.026, mid: 0.06, warm: 0.17 };

const light = (c: RGB) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
/** how near a colour is to pure red, 0 to 1, from linear RGB: it is red over both the others, and they are alike */
export function redness(c: RGB): number {
  const [r, g, b] = c, top = Math.max(r, g, b);
  if (top <= 0 || r < top) return 0;
  // (as the eye has it: by the screen's own values)
  const s = (v: number) => Math.pow(v / top, 1 / 2.2);
  return Math.max(0, 1 - Math.max(s(g), s(b)));
}
/** what a colour near red is turned towards, at luminance 1 */
const PLUM: RGB = [0.95, 0.55, 5.6], AMBER: RGB = [1.75, 0.86, 0.17];
/** how red the rock may be (redness), turned each way: a dark crimson reads as the hazard sooner than an orange does */
const RED = { plum: 0.14, amber: 0.36 };
/** a colour (linear) at luminance `to`, `rich` times its colour, and turned aside as it nears the hazard's red */
export function tame(c: RGB, to: number, aside: RGB = PLUM, rich = 1): RGB {
  const l = Math.max(1e-6, light(c));
  const most = aside === AMBER ? RED.amber : RED.plum;
  let out = c.map((v) => Math.max(0, 1 + (v / l - 1) * rich)) as RGB;
  for (let i = 0; i < 40 && redness(out) > most; i++) {
    const k = Math.min(0.2, (redness(out) - most) * 0.4 + 0.004);
    out = out.map((v, j) => v + (aside[j] - v) * k) as RGB;
  }
  const m = light(out);
  return out.map((v) => (v / m) * to) as RGB;
}
/** The rock's three colours from three of the palette's (linear RGB). */
export function caveColours(low: RGB, middle: RGB, high: RGB): { cool: RGB; mid: RGB; warm: RGB } {
  const cool = tame(low, CAVE_TONES.cool), warm = tame(high, CAVE_TONES.warm, AMBER, 1.5);
  const own = tame(middle, CAVE_TONES.mid, PLUM);
  const between = tame([cool[0] + warm[0], cool[1] + warm[1], cool[2] + warm[2]], CAVE_TONES.mid);
  return { cool, mid: tame([own[0] + between[0], own[1] + between[1], own[2] + between[2]], CAVE_TONES.mid), warm };
}
