/**
 * The title card's way out, at Play: it fades and grows by 6% over 0.55 s (index.html, #title). The grow is set from
 * here each frame, not left to a CSS transition (Ed, 2026-12-16, question 685, the laptop's REPORT 7 in issue #494: one
 * frame of 175 ms about 0.2 s after Play with 3 ms of JavaScript, two reports running).
 *
 * Why: when a transition on `transform` starts, the browser draws the whole layer again at the size it will reach,
 * and the title card's layer is the logo with its glows and shadows. Where the browser draws the page with the
 * graphics chip (the laptop's Intel UHD), that drawing is done by the same graphics process as the game's frames,
 * which wait for it. A transform set by the page, on a layer marked `will-change: transform`, only stretches the picture
 * the layer already has. Two more things drew the logo again at Play, both now also avoided in index.html: the card
 * became a layer of its own only as its fade began (it is one while it shows now), and a pressed button's scale and
 * brightness repainted the card (the buttons are layers of their own).
 *
 * The pure parts, tested in test/titleExit.test.ts.
 */

/** seconds the title card takes to go (the same as its opacity's transition in index.html) */
export const TITLE_EXIT_S = 0.55;
/** how much bigger it is as it goes */
export const TITLE_EXIT_GROW = 0.06;

/** CSS's `ease-out`, cubic-bezier(0, 0, 0.58, 1): progress at fraction `x` of the time. */
export function easeOut(x: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  // x(t) = 3(1-t)t²·0.58 + t³ (the first control point is at 0); solved for t by bisection, then y(t) = 3(1-t)t² + t³.
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 30; i++) {
    const t = (lo + hi) / 2;
    if (3 * (1 - t) * t * t * 0.58 + t * t * t < x) lo = t;
    else hi = t;
  }
  const t = (lo + hi) / 2;
  return 3 * (1 - t) * t * t + t * t * t;
}

/** The title card's scale `ms` after it began to go. */
export function titleExitScale(ms: number): number {
  return 1 + TITLE_EXIT_GROW * easeOut(ms / (TITLE_EXIT_S * 1000));
}
