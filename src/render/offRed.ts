/**
 * A palette's colour, kept off the hazard's red and brought to a set brightness: red is only for what you will hit. One function
 * for everything of the scenery that needs it: the rock (caveColours.ts), the clouds and the sky (cloudColours.ts), the air far off
 * (levelLight.ts), the mountains (zetaRange.ts) and the trees and crystals (grove.ts). Pure.
 *
 * `tame` steps: a colour just within its limit stays as it is, and one just past it goes most of the way over. So it is only ever given
 * a palette's own colours, never the drift's half way from one to the next: colors.ts `PaletteColours` works each palette's out whole
 * and mixes the two, which cannot jump, and leaves every settled palette as it is.
 */
export type RGB = [number, number, number];

export const luminance = (c: Readonly<RGB>): number => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
/** how near a colour is to pure red, 0 to 1, from linear RGB: it is red over both the others, and they are alike */
export function redness(c: RGB): number {
  const [r, g, b] = c, top = Math.max(r, g, b);
  if (top <= 0 || r < top) return 0;
  // (as the eye has it: by the screen's own values)
  const s = (v: number) => Math.pow(v / top, 1 / 2.2);
  return Math.max(0, 1 - Math.max(s(g), s(b)));
}
/** what a colour near red is turned towards, at luminance 1: plum for the deep ones, amber for the warm */
export const PLUM: RGB = [0.95, 0.55, 5.6], AMBER: RGB = [1.75, 0.86, 0.17];
/** how red it may be (redness), turned each way: a dark crimson reads as the hazard sooner than an orange does */
export const RED = { plum: 0.14, amber: 0.36 };
/** a colour (linear) at luminance `to`, `rich` times its colour, and turned `aside` as it nears the hazard's red, to be no redder than about `most` */
export function tame(c: RGB, to: number, aside: RGB = PLUM, rich = 1, most = aside === AMBER ? RED.amber : RED.plum): RGB {
  const l = Math.max(1e-6, luminance(c));
  let out = c.map((v) => Math.max(0, 1 + (v / l - 1) * rich)) as RGB;
  for (let i = 0; i < 40 && redness(out) > most; i++) {
    const k = Math.min(0.2, (redness(out) - most) * 0.4 + 0.004);
    out = out.map((v, j) => v + (aside[j] - v) * k) as RGB;
  }
  const m = luminance(out);
  return out.map((v) => (v / m) * to) as RGB;
}
/** as red as anything `tame` has made may be, half way between two palettes too */
export const REDDEST = 0.42;
/** A colour (linear) no redder than REDDEST, as bright as it was: what green and blue it has is raised alike, only as far as it must be, so this never steps. */
export function easeOffRed(c: RGB): RGB {
  if (redness(c) <= REDDEST) return c;
  const add = c[0] * Math.pow(1 - REDDEST, 2.2) - Math.max(c[1], c[2]), out: RGB = [c[0], c[1] + add, c[2] + add], k = luminance(c) / luminance(out);
  return out.map((v) => v * k) as RGB;
}
