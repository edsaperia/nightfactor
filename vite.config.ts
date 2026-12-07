import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';
// @ts-ignore: no Node types in this project; the config runs in Node all the same
import { execSync } from 'node:child_process';

// The commit the game was built from, for the pause screen's debug line.
let build = 'dev';
try {
  build = execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
} catch {
  /* not a git checkout */
}

// `vite build` makes the normal site (used by GitHub Pages).
// `vite build --mode single` makes one self-contained HTML file in dist-single/.
// `vite build --mode lab` makes the music lab as one self-contained file in dist-lab/ (Ed, 2026-12-06:
// a tool to tune the music in the coordinator's session, not a page on the site); `--mode mixer` makes
// the sequencer mixer the same way, in dist-mixer/.
export default defineConfig(({ mode }) => ({
  base: './',
  define: { __BUILD__: JSON.stringify(build) },
  plugins: mode === 'single' || mode === 'lab' || mode === 'mixer' ? [viteSingleFile()] : [],
  build: {
    outDir: mode === 'single' ? 'dist-single' : mode === 'lab' ? 'dist-lab' : mode === 'mixer' ? 'dist-mixer' : 'dist',
    chunkSizeWarningLimit: 1500,
    // The single-file build is just the game; the site also gets the garage.
    rollupOptions: mode === 'single' ? {} : mode === 'lab' ? { input: 'music.html' } : mode === 'mixer' ? { input: 'seqmix.html' } : { input: ['index.html', 'garage.html'] },
  },
}));
