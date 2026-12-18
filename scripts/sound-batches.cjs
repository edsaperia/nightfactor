#!/usr/bin/env node
/**
 * The effects' takes rendered both ways and compared, sample by sample (question 697; the laptop's REPORT 13, issue #494):
 * the way before (`?soundchain`: each take on an OfflineAudioContext of its own, one at a time) against the new
 * (src/audio/sfx.ts `prepareSfxTakes`: batches, or in Firefox each take's context rendering at once), in a real browser,
 * on a blank page served by Vite (src/audio/sfx.ts alone, no game).
 * Prints, for each take, the largest difference between the two ways' samples, and how long each way took.
 *
 *   node scripts/sound-batches.cjs [--browser chromium|firefox] [--way auto|batches|parallel] [--pause 30] [--runs 1] [--self WAY]
 *
 * --way is the new way compared with the chain: `auto` (the game's: parallel in Firefox, batches elsewhere) by default.
 * --pause is the chain's wait between takes (ms; 30 as in the game, 0 to time the rendering alone).
 * --self WAY renders that way twice and compares it with itself: how far a way differs from run to run.
 * Exits 1 if any take differs by more than 1e-4 (80 dB under full scale). In Chromium neither way is the same to the sample
 * from one run to the next (the chain against itself differs by up to about 7e-7, a float's last bit or two), so its batches
 * are held to that noise, not to 0; in Firefox both ways repeat exactly, and parallel matches the chain to 0.
 */
'use strict';
const playwright = require('playwright');
const path = require('path');

function args() {
  const a = process.argv.slice(2);
  const o = { browser: 'chromium', pause: 30, runs: 1, self: '', way: 'auto' };
  for (let i = 0; i < a.length; i++) {
    if (a[i] === '--browser') o.browser = a[++i];
    else if (a[i] === '--pause') o.pause = Number(a[++i]);
    else if (a[i] === '--runs') o.runs = Number(a[++i]);
    else if (a[i] === '--self') o.self = a[++i];
    else if (a[i] === '--way') o.way = a[++i];
  }
  return o;
}

(async () => {
  const o = args();
  const { createServer } = await import('vite');
  const server = await createServer({ root: path.join(__dirname, '..'), logLevel: 'error', server: { port: 0, host: '127.0.0.1' } });
  await server.listen();
  const url = server.resolvedUrls.local[0];
  const browser = await playwright[o.browser].launch();
  let worst = 0;
  try {
    for (let run = 0; run < o.runs; run++) {
      const page = await browser.newPage();
      await page.goto(`${url}package.json`);
      const r = await page.evaluate(async ([pause, self, way]) => {
        const m = await import('/src/audio/sfx.ts');
        const grab = () => {
          const out = {};
          for (const k of m.takeKeys()) out[k] = m.takesOf(k).map((b) => Array.from({ length: b.numberOfChannels }, (_, c) => b.getChannelData(c)));
          return out;
        };
        m.clearSfxTakes();
        let t = performance.now();
        await m.prepareSfxTakes(self || 'chain', pause);
        const chainMs = performance.now() - t;
        const chain = grab();
        m.clearSfxTakes();
        t = performance.now();
        await m.prepareSfxTakes(self || way, pause);
        const batchMs = performance.now() - t;
        const used = m.takeWay();
        const batch = grab();
        const rows = [];
        for (const k of Object.keys(chain)) {
          chain[k].forEach((a, i) => {
            const b = batch[k][i];
            let diff = 0;
            let peak = 0;
            let differing = 0;
            let same = !!b && a.length === b.length && a[0].length === b[0].length;
            if (same) {
              for (let c = 0; c < a.length; c++) {
                for (let j = 0; j < a[c].length; j++) {
                  const d = Math.abs(a[c][j] - b[c][j]);
                  if (d > 0) differing++;
                  if (d > diff) diff = d;
                  if (Math.abs(a[c][j]) > peak) peak = Math.abs(a[c][j]);
                }
              }
            }
            rows.push({ key: `${k}#${i}`, frames: a[0].length, channels: a.length, peak, diff: same ? diff : Infinity, differing });
          });
        }
        return { chainMs, batchMs, rows, ua: navigator.userAgent, used };
      }, [o.pause, o.self, o.way]);
      console.log(`${o.browser} (${r.ua})`);
      if (o.self) console.log(`(--self ${o.self}: that way against itself)`);
      console.log(`run ${run + 1}: the chain (pause ${o.pause} ms) ${(r.chainMs / 1000).toFixed(2)} s; ${r.used} ${(r.batchMs / 1000).toFixed(2)} s`);
      let identical = 0;
      for (const row of r.rows) {
        if (row.diff === 0) identical++;
        worst = Math.max(worst, row.diff);
        const db = row.diff > 0 && row.peak > 0 ? ` (${(20 * Math.log10(row.diff / row.peak)).toFixed(1)} dB under its peak, ${row.differing} samples differ)` : '';
        console.log(`  ${row.key.padEnd(22)} ${String(row.channels)}ch ${String(row.frames).padStart(6)} frames  peak ${row.peak.toFixed(4)}  largest difference ${row.diff === 0 ? '0' : row.diff.toExponential(2)}${db}`);
      }
      console.log(`${r.rows.length} takes: ${identical} identical to the sample, the largest difference ${worst === 0 ? '0' : worst.toExponential(2)}`);
      await page.close();
    }
  } finally {
    await browser.close();
    await server.close();
  }
  process.exit(worst > 1e-4 ? 1 : 0);
})().catch((err) => {
  console.error(err);
  process.exit(2);
});
