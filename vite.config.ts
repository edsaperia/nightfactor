import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

// `vite build` makes the normal site (used by GitHub Pages).
// `vite build --mode single` makes one self-contained HTML file in dist-single/.
// `vite build --mode lab` makes the music lab as one self-contained file in dist-lab/ (Ed, 2026-12-06:
// a tool to tune the music in the coordinator's session, not a page on the site).
export default defineConfig(({ mode }) => ({
  base: './',
  plugins: mode === 'single' || mode === 'lab' ? [viteSingleFile()] : [],
  build: {
    outDir: mode === 'single' ? 'dist-single' : mode === 'lab' ? 'dist-lab' : 'dist',
    chunkSizeWarningLimit: 1500,
    // The single-file build is just the game; the site also gets the garage.
    rollupOptions: mode === 'single' ? {} : mode === 'lab' ? { input: 'music.html' } : { input: ['index.html', 'garage.html'] },
  },
}));
