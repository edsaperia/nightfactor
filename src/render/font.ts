/**
 * The game's typeface for numbers and the HUD: Zen Dots (SIL Open Font
 * License, from @fontsource/zen-dots). The font file is bundled with the game
 * (inlined in the single-file build), so nothing is fetched from Google.
 *
 * Canvas textures drawn before the font arrives would keep the fallback face,
 * so code that draws text into a texture registers a redraw with
 * `onNumberFontReady`, which runs once the font has loaded.
 */
import zenDotsUrl from '@fontsource/zen-dots/files/zen-dots-latin-400-normal.woff2?url';

/** CSS font-family list for numbers: Zen Dots, then a bold sans as fallback. */
export const NUMBER_FONT = "'Zen Dots', 'Arial Black', system-ui, sans-serif";

/** A canvas `font` string in Zen Dots at the given pixel size. */
export const numberFont = (px: number): string => `400 ${px}px ${NUMBER_FONT}`;

let ready = false;
const waiting: Array<() => void> = [];

/** Whether the font has loaded (or failed and the fallback stays): nothing registered with onNumberFontReady will run again. */
export const numberFontSettled = (): boolean => ready;

/** Run `redraw` once the font has loaded (never, if it already has: what was drawn is already in it). */
export function onNumberFontReady(redraw: () => void): void {
  if (ready) return;
  waiting.push(redraw);
}

function settle(): void {
  if (ready) return;
  ready = true;
  for (const f of waiting.splice(0)) f();
}

/** Resolves once Zen Dots is usable (or has failed and the fallback stays). */
export const numberFontLoaded: Promise<void> =
  typeof document === 'undefined' || typeof FontFace === 'undefined'
    ? Promise.resolve()
    : (() => {
        const face = new FontFace('Zen Dots', `url(${zenDotsUrl}) format('woff2')`, {
          weight: '400',
          style: 'normal',
          display: 'block',
        });
        document.fonts.add(face);
        return face
          .load()
          .then(() => undefined)
          .catch((err) => console.warn('Zen Dots did not load; numbers use the fallback font', err))
          .finally(settle);
      })();
