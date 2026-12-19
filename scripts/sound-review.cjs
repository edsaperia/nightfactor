#!/usr/bin/env node
/**
 * The sound review's measurements (Ed, 2026-12-19, question 701): every sound and state of the music in the sound lab
 * (sounds.html, src/soundLab.ts) rendered offline through the game's own mix and limiter, and measured: the peak before
 * and after the limiter, the limiter's work, and the loudness (EBU R128). Prints a table and writes JSON.
 *
 *   npx vite --port 5199 &  node scripts/sound-review.cjs [--url http://localhost:5199] [--beds none,city,dnb,hyper] [--out file.json]
 *   (or on a build: npm run build && node scripts/sound-review.cjs --dist [dir])
 */
'use strict';
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

async function main() {
  const a = process.argv.slice(2);
  const opt = (k, d) => (a.includes(k) ? a[a.indexOf(k) + 1] : d);
  const beds = opt('--beds', 'none,city').split(',');
  let base = opt('--url', 'http://localhost:5199');
  let server = null;
  if (a.includes('--dist')) {
    const { serve } = require('./bench.cjs');
    server = await serve(path.resolve(opt('--dist', 'dist').startsWith('--') ? 'dist' : opt('--dist', 'dist')));
    base = `http://127.0.0.1:${server.address().port}`;
  }
  const browser = await chromium.launch();
  const page = await browser.newPage();
  page.on('pageerror', (e) => console.error('page error:', e.message));
  await page.goto(`${base}/sounds.html`);
  await page.waitForFunction(() => window.soundLab);
  const t = Date.now();
  const rows = await page.evaluate((b) => window.soundLab.measureAll(b), beds);
  const f = (x) => (x === null || x === undefined || !isFinite(x) ? '   –' : x.toFixed(1).padStart(6));
  console.log(`measured ${rows.length} renders in ${((Date.now() - t) / 1000).toFixed(1)} s`);
  console.log('bed   peakIn peakOut  limit   M max  S max    I   over  overs  sound');
  for (const r of rows) console.log(`${r.bed.padEnd(5)} ${f(r.peakIn)} ${f(r.peakOut)} ${f(r.limiter)} ${f(r.momentary)} ${f(r.short)} ${f(r.integrated)} ${f(r.overBed)} ${String(r.overs).padStart(6)}  ${r.id}: ${r.label}`);
  const out = opt('--out', null);
  if (out) fs.writeFileSync(out, JSON.stringify(rows, null, 1));
  await browser.close();
  server?.close();
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
