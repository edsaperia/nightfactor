#!/usr/bin/env node
/**
 * Mixed smash rows (Ed, 2026-12-08, question 483), under the bench's deterministic harness: a row of 3, 2, 2, 5...
 * stood 150 m ahead (?wall=row3225) with the number at 45 = 5 · 3², the formation steering to the lanes where the
 * 5 meets a 3 and the pack of 3s meets a 2, and breaking it. Frames as JPEG, desktop (1280 x 720) and phone
 * (390 x 844), saved as <out>/<device>-<k>-<what>.jpg.
 *
 *   node scripts/mixed-row-frames.cjs OUT [score=45] [row=3225]
 */
'use strict';
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const { build, serve, harness } = require('./bench.cjs');
const out = process.argv[2];
const score = process.argv[3] ?? '45';
const row = process.argv[4] ?? '3225';
const DEVICES = [
  { name: 'desktop', viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 },
  { name: 'phone', viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
];
// Frames at these distances to the row (metres; negative is past it, the pieces breaking).
const SHOTS = [
  { ahead: 140, what: 'ahead' },
  { ahead: 105, what: 'steering' },
  { ahead: 35, what: 'lined-up' },
  { ahead: 9, what: 'close' },
  { ahead: -4, what: 'breaking' },
  { ahead: -14, what: 'broken' },
];
(async () => {
  const dist = path.resolve(build());
  fs.mkdirSync(out, { recursive: true });
  const server = await serve(dist);
  const port = server.address().port;
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--disable-gpu-vsync'] });
  for (const device of DEVICES) {
    const context = await browser.newContext({ viewport: device.viewport, deviceScaleFactor: device.deviceScaleFactor, isMobile: !!device.isMobile, hasTouch: !!device.hasTouch });
    const page = await context.newPage();
    page.on('pageerror', (e) => console.error(`${e}`));
    await page.addInitScript(harness);
    await page.addInitScript(() => { window.__noLoader = true; });
    await page.goto(`http://127.0.0.1:${port}/index.html?seed=5&skip=600&quality=3&palette=ink&score=${score}&wall=row${row}`);
    await page.waitForFunction(() => window.battlebike && window.battlebike.view);
    await page.evaluate(() => document.fonts.ready);
    await page.addStyleTag({ content: '#banner { display: none !important; }' });
    await page.evaluate(() => { window.__bench.sync = () => {}; });
    // One frame: only the row on the road (and nothing new coming), the formation steered to its way through.
    const frame = () => page.evaluate(() => {
      const s = window.battlebike.state;
      s.nextRowD = Math.max(s.nextRowD, s.dist + 1e6);
      for (let i = s.obstacles.length - 1; i >= 0; i--) if (s.obstacles[i].wall === undefined) s.obstacles.splice(i, 1);
      const w = s.walls.find((w) => w.primes && !w.done) ?? s.walls.find((w) => w.primes);
      if (!w) return null;
      const ahead = w.d - s.dist;
      if (!w.done && ahead < 110 && !window.__steered) {
        // The lead lane where every bike is bigger than the prime it meets, as it faces now.
        for (let lead = w.left; lead <= w.right; lead++) {
          const ok = s.factors.every((b, i) => { const k = lead + s.facing * i - w.left; return k >= 0 && k < w.primes.length && b.p > w.primes[k]; });
          if (ok) { s.lead = lead; window.__steered = lead; break; }
        }
      }
      window.__bench.step(1);
      return { ahead, primes: w.primes, lead: s.leadX, facing: s.facing, factors: s.factors.map((b) => `${b.p}^${b.e}`).join(' '), score: s.score, smashed: w.smashed, hits: w.hits };
    });
    let k = 0;
    let info = await frame();
    for (const shot of SHOTS) {
      for (let f = 0; f < 3000 && info && info.ahead > shot.ahead; f++) info = await frame();
      k++;
      const file = path.join(out, `${device.name}-${k}-${shot.what}.jpg`);
      await page.screenshot({ path: file, type: 'jpeg', quality: 78 });
      console.log(file, JSON.stringify(info));
    }
    await context.close();
  }
  await browser.close();
  server.close();
})().catch((e) => { console.error(e); process.exit(1); });
