/**
 * The title card's script, "Riemann's Revenge" (the `#title h2` in
 * index.html): Yellowtail (SIL Open Font License, from @fontsource/yellowtail).
 * Bundled with the game like Zen Dots (inlined in the single-file build), so it
 * looks the same on every device and nothing is fetched from Google. Until it
 * arrives, that line shows the CSS fallback.
 */
import yellowtailUrl from '@fontsource/yellowtail/files/yellowtail-latin-400-normal.woff2?url';

/** Resolves once Yellowtail is usable (or has failed and the fallback stays). */
export const titleFontLoaded: Promise<void> =
  typeof document === 'undefined' || typeof FontFace === 'undefined'
    ? Promise.resolve()
    : (() => {
        const face = new FontFace('Yellowtail', `url(${yellowtailUrl}) format('woff2')`, {
          weight: '400',
          style: 'normal',
          display: 'swap',
        });
        document.fonts.add(face);
        return face
          .load()
          .then(() => undefined)
          .catch((err) => console.warn('Yellowtail did not load; the title script uses the fallback font', err));
      })();
