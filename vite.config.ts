/// <reference types="vitest/config" />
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
// a tool to tune the music in the coordinator's session, not a page on the site).
// `vite build --mode whisperlab` makes the whisper lab (whisper.html) as one file in dist-whisperlab/, to send to Ed;
// the first 20 lines are built in (src/whisperLabLines.ts).
// `vite build --mode leadlab` makes the starfield lead lab (lead.html) as one file in dist-leadlab/, the same 20 lines built in.
// `vite build --mode repriselab` makes the city reprise lab (reprise.html) as one file in dist-repriselab/, the same 20 lines built in.
// `vite build --mode playerlab` makes the music player (player.html) as one file in dist-playerlab/.
// `vite build --mode melodylab` makes the melody lab (melody.html) as one file in dist-melodylab/.
// `vite build --mode fightlab` makes the fight sounds lab (fights.html) as one file in dist-fightlab/.
// `vite build --mode losslab` makes the loss lab (losses.html: the sounds of bikes lost at a split or a fork) as one file in dist-losslab/.
export default defineConfig(({ mode }) => ({
  base: './',
  // The rules tests ride long seeded runs; CI's machines are slower than ours (several sat just past 5 s).
  test: { testTimeout: 30000 },
  // NF_QUERY=... bakes an address's switches into a build (main.ts reads them in place of the address's own): a single-file
  // page for Ed, e.g. NF_QUERY='lights&harness' npx vite build --mode single (the tuning page for seeing the obstacles).
  // @ts-ignore: no Node types in this project
  define: { __BUILD__: JSON.stringify(build), ...(process.env.NF_QUERY ? { __QUERY__: JSON.stringify(process.env.NF_QUERY) } : {}) },
  plugins: mode === 'single' || mode === 'lab' || mode === 'whisperlab' || mode === 'leadlab' || mode === 'repriselab' || mode === 'losslab' || mode === 'fightlab' || mode === 'playerlab' || mode === 'melodylab' ? [viteSingleFile()] : [],
  build: {
    outDir: mode === 'single' ? 'dist-single' : mode === 'lab' ? 'dist-lab' : mode === 'whisperlab' ? 'dist-whisperlab' : mode === 'leadlab' ? 'dist-leadlab' : mode === 'repriselab' ? 'dist-repriselab' : mode === 'losslab' ? 'dist-losslab' : mode === 'fightlab' ? 'dist-fightlab' : mode === 'playerlab' ? 'dist-playerlab' : mode === 'melodylab' ? 'dist-melodylab' : 'dist',
    chunkSizeWarningLimit: 1500,
    // The single-file build is just the game; the site also gets the garage and the workshop (workshop/index.html, served at
    // /workshop: Ed, 2026-12-11, question 602).
    rollupOptions: mode === 'single' ? {} : mode === 'lab' ? { input: 'music.html' } : mode === 'whisperlab' ? { input: 'whisper.html' } : mode === 'leadlab' ? { input: 'lead.html' } : mode === 'repriselab' ? { input: 'reprise.html' } : mode === 'losslab' ? { input: 'losses.html' } : mode === 'fightlab' ? { input: 'fights.html' } : mode === 'playerlab' ? { input: 'player.html' } : mode === 'melodylab' ? { input: 'melody.html' } : { input: ['index.html', 'garage.html', 'rhythm.html', 'crystals.html', 'whisper.html', 'lead.html', 'reprise.html', 'losses.html', 'fights.html', 'player.html', 'melody.html', 'workshop/index.html'] },
  },
}));
