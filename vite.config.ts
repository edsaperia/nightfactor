/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';
import { offline } from './vite-offline';
// @ts-ignore: no Node types in this project; the config runs in Node all the same
import { execSync } from 'node:child_process';

// The commit the game was built from, for the pause screen's debug line.
// (NF_BUILD=... names it instead: scripts/offline-check.cjs makes two builds that differ only in it, to test an update)
// @ts-ignore: no Node types in this project
let build: string = process.env.NF_BUILD || 'dev';
if (build === 'dev') try {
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
// `vite build --mode fightlab` makes the fight sounds lab (fights.html) as one file in dist-fightlab/.
// `vite build --mode losslab` makes the loss lab (losses.html: the sounds of bikes lost at a split or a fork) as one file in dist-losslab/.
// `vite build --mode caveslab` makes the caves page (caves.html) as one file in dist-caveslab/ (scripts/caves-page.cjs).
// `vite build --mode cloudslab` makes the clouds page (clouds.html) as one file in dist-cloudslab/ (scripts/clouds-page.cjs).
// offline(): the service worker (sw.js) and the web app manifest, for the site's build only (vite-offline.ts; Ed,
// question 716, 2026-12-21).
// The game's two faces preloaded from the page's head (Ed, question 703, 2026-12-19: a first visit on his iPhone), so
// they download alongside the scripts rather than after them (src/render/font.ts and titleFont.ts ask for them only once
// the scripts have run), and Zen Dots declared there too, for the loading screen's word. The page only, in the site's
// build: the single-file builds inline the faces.
const preloadFonts = {
  name: 'nf-preload-fonts',
  transformIndexHtml: {
    order: 'post' as const,
    handler(_html: string, ctx: { path: string; bundle?: Record<string, { type: string; fileName: string }> }) {
      if (!ctx.bundle || ctx.path !== '/index.html') return;
      const faces = Object.values(ctx.bundle)
        .filter((f) => f.type === 'asset' && /^assets\/(zen-dots|mr-dafoe)-latin-400-normal-[\w-]+\.woff2$/.test(f.fileName))
        .sort((a, b) => (a.fileName.includes('zen-dots') ? -1 : b.fileName.includes('zen-dots') ? 1 : 0));
      const zen = faces.find((f) => f.fileName.includes('zen-dots'));
      return [
        ...faces.map((f) => ({ tag: 'link', attrs: { rel: 'preload', href: `./${f.fileName}`, as: 'font', type: 'font/woff2', crossorigin: '' }, injectTo: 'head-prepend' as const })),
        // (Zen Dots declared by the page as well, so the loading screen's LOADING, which waits for it, shows as soon as it
        // is in rather than once the scripts have run and registered it: src/render/font.ts adds the same file again)
        ...(zen ? [{ tag: 'style', children: `@font-face{font-family:'Zen Dots';src:url(./${zen.fileName}) format('woff2');font-weight:400;font-style:normal;font-display:block}`, injectTo: 'head-prepend' as const }] : []),
      ];
    },
  },
};

export default defineConfig(({ mode }) => ({
  base: './',
  // The rules tests ride long seeded runs; CI's machines are slower than ours (several sat just past 5 s).
  test: { testTimeout: 30000 },
  // NF_QUERY=... bakes an address's switches into a build (main.ts reads them in place of the address's own): a single-file
  // page for Ed, e.g. NF_QUERY='lights&harness' npx vite build --mode single (the tuning page for seeing the obstacles).
  // @ts-ignore: no Node types in this project
  define: { __BUILD__: JSON.stringify(build), ...(process.env.NF_QUERY ? { __QUERY__: JSON.stringify(process.env.NF_QUERY) } : {}) },
  plugins: mode === 'single' || mode === 'lab' || mode === 'whisperlab' || mode === 'leadlab' || mode === 'repriselab' || mode === 'losslab' || mode === 'fightlab' || mode === 'caveslab' || mode === 'cloudslab' ? [viteSingleFile()] : [preloadFonts, offline()],
  build: {
    outDir: mode === 'single' ? 'dist-single' : mode === 'lab' ? 'dist-lab' : mode === 'whisperlab' ? 'dist-whisperlab' : mode === 'leadlab' ? 'dist-leadlab' : mode === 'repriselab' ? 'dist-repriselab' : mode === 'losslab' ? 'dist-losslab' : mode === 'fightlab' ? 'dist-fightlab' : mode === 'caveslab' ? 'dist-caveslab' : mode === 'cloudslab' ? 'dist-cloudslab' : 'dist',
    chunkSizeWarningLimit: 1500,
    // The single-file build is just the game; the site also gets the garage and the workshop (workshop/index.html, served at
    // /workshop: Ed, 2026-12-11, question 602), and /cruise, the cruise bot's cycle (cruise/index.html; Ed, 2026-12-17).
    rollupOptions: mode === 'single' ? {} : mode === 'lab' ? { input: 'music.html' } : mode === 'whisperlab' ? { input: 'whisper.html' } : mode === 'leadlab' ? { input: 'lead.html' } : mode === 'repriselab' ? { input: 'reprise.html' } : mode === 'losslab' ? { input: 'losses.html' } : mode === 'fightlab' ? { input: 'fights.html' } : mode === 'caveslab' ? { input: 'caves.html' } : mode === 'cloudslab' ? { input: 'clouds.html' } : { input: ['index.html', 'garage.html', 'rhythm.html', 'crystals.html', 'whisper.html', 'lead.html', 'reprise.html', 'losses.html', 'fights.html', 'sounds.html', 'showroom.html', 'fightvars.html', 'music-lab.html', 'compare.html', 'caves.html', 'clouds.html', 'workshop/index.html', 'cruise/index.html'] },
  },
}));
