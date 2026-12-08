/**
 * The title card's script, "Riemann's Revenge" (the `#title h2` and the pause screen's `#paused .logo h2`
 * in index.html): Mr Dafoe by Alejandro Paul (Sudtipos), from @fontsource/mr-dafoe, under the SIL Open
 * Font License 1.1 (Reserved Font Name "Mr Dafoe"; the licence is node_modules/@fontsource/mr-dafoe/LICENSE).
 * Ed chose it over Yellowtail, 2026-12-08. Bundled with the game like Zen Dots (inlined in the single-file
 * build), so it looks the same on every device and nothing is fetched from Google at play time. Until it
 * arrives, that line shows the CSS fallback.
 */
import mrDafoeUrl from '@fontsource/mr-dafoe/files/mr-dafoe-latin-400-normal.woff2?url';

/** Resolves once Mr Dafoe is usable (or has failed and the fallback stays). */
export const titleFontLoaded: Promise<void> =
  typeof document === 'undefined' || typeof FontFace === 'undefined'
    ? Promise.resolve()
    : (() => {
        const face = new FontFace('Mr Dafoe', `url(${mrDafoeUrl}) format('woff2')`, {
          weight: '400',
          style: 'normal',
          display: 'swap',
        });
        document.fonts.add(face);
        return face
          .load()
          .then(() => undefined)
          .catch((err) => console.warn('Mr Dafoe did not load; the title script uses the fallback font', err));
      })();
