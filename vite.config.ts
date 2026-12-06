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
export default defineConfig(({ mode }) => ({
  base: './',
  define: { __BUILD__: JSON.stringify(build) },
  plugins: mode === 'single' ? [viteSingleFile()] : [],
  build: {
    outDir: mode === 'single' ? 'dist-single' : 'dist',
    chunkSizeWarningLimit: 1500,
    // The single-file build is just the game; the site also gets the garage.
    rollupOptions: mode === 'single' ? {} : { input: ['index.html', 'garage.html'] },
  },
}));
