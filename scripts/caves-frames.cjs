#!/usr/bin/env node
/**
 * Frames of the caves' test page (caves.html), for a PR.
 *
 *   node scripts/caves-frames.cjs [--out DIR] [--size 1280x720] [--scale 2] [--shots ravine:600,split-arches:700] [--query 'depth=100'] [--cost]
 *
 * A shot is a preset's id and metres along it, then, if wanted, a palette (ink, or ink>steel>0.5 part way) and a fill (strata, bands, lines). Without --shots: every case Ed's brief asks for. Starts its own dev server.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { chromium } = require('playwright');
const arg = (k, or) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : or; };
const out = path.resolve(arg('out', 'frames/caves'));
const [width, height] = arg('size', '1280x720').split('x').map(Number);
const ALL = 'ravine:700,arches:660,cavern:900,split-ravine:420,split-ravine:640,split-arches:400,split-arches:640,split-cavern:420,split-cavern:660,split-arches:850,climb-ravine:600,climb-ravine:900,climb-tunnel:640,climb-tunnel:860,dive-ravine:560,dive-ravine:800,dive-tunnel:560,dive-tunnel:900';
(async () => {
  fs.mkdirSync(out, { recursive: true });
  const port = 5300 + Math.floor(Math.random() * 500);
  const server = spawn('npx', ['vite', '--port', String(port), '--strictPort'], { cwd: path.join(__dirname, '..'), stdio: 'ignore', detached: true });
  try {
    const browser = await chromium.launch();
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: +arg('scale', 2) });
    page.on('pageerror', (e) => console.error('page error:', e.message));
    page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') console.error(m.text().slice(0, 300)); });
    const url = `http://localhost:${port}/caves.html?still&bare&${arg('query', '')}`;
    for (let i = 0; ; i++) try { await page.goto(url); break; } catch (e) { if (i > 40) throw e; await new Promise((r) => setTimeout(r, 250)); }
    await page.waitForFunction(() => window.cavesShot, null, { timeout: 60000 });
    for (const shot of arg('shots', ALL).split(',')) {
      const [id, d, palette, fill] = shot.split(':');
      const got = await page.evaluate((a) => window.cavesShot(...a), [id, +d, palette || undefined, fill || undefined]);
      await page.screenshot({ path: path.join(out, `${[id, d, palette, fill].filter(Boolean).join('-').replace(/>/g, '_')}.png`) });
      console.log(shot, JSON.stringify(got));
    }
    if (process.argv.includes('--cost')) console.log('cost', JSON.stringify(await page.evaluate(() => window.cavesCost(20))));
    await browser.close();
  } finally { process.kill(-server.pid); }
})().catch((e) => { console.error(e); process.exit(1); });
