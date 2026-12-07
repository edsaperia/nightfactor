#!/usr/bin/env node
/**
 * The pause screen's detailed riders and their ride-in (src/render/closeDetail.ts, src/render/rideIn.ts),
 * under the bench's deterministic harness: a strip of frames from the pause on, and a close-up crop of the
 * posed riders, desktop (1280x720) and a phone held upright (390x844, at twice the density).
 *
 *   node scripts/pause-detail-frames.cjs [--dist DIR] [--out DIR] [--only a,b] [--size desktop|phone|both]
 *     [--frames 2,12,24,...] [--cold]   (--cold: pause before the background has built anything)
 */
'use strict';
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const { build, serve, harness, ready } = require('./bench.cjs');

const SIZES = { desktop: { width: 1280, height: 720, scale: 1 }, phone: { width: 390, height: 844, scale: 2 } };
const SCENES = [
  { name: 'p30', query: 'score=30&palette=ink' },
  { name: 'p77', query: 'score=77&palette=ink' },
  { name: 'p146', query: 'score=146&palette=jade' },
  { name: 'p360', query: 'score=360&palette=ink' },
];

function args() {
  const a = process.argv.slice(2);
  const o = { out: 'pause-detail-out', only: null, size: 'both', frames: [2, 14, 26, 38, 50, 62, 80, 110], cold: false, pauseAt: 150 };
  for (let i = 0; i < a.length; i++) {
    const k = a[i];
    const v = () => a[++i];
    if (k === '--dist') o.dist = v();
    else if (k === '--out') o.out = v();
    else if (k === '--only') o.only = v().split(',');
    else if (k === '--size') o.size = v();
    else if (k === '--frames') o.frames = v().split(',').map(Number);
    else if (k === '--cold') o.cold = true;
    else if (k === '--pause') o.pauseAt = Number(v());
    else if (k === '--scale') o.scale = Number(v());
    else throw new Error(`unknown option ${k}`);
  }
  return o;
}

async function main() {
  const o = args();
  const dist = path.resolve(o.dist || build());
  fs.mkdirSync(o.out, { recursive: true });
  const server = await serve(dist);
  const port = server.address().port;
  const browser = await chromium.launch({
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--disable-gpu-vsync'],
  });
  const sizes = o.size === 'both' ? ['desktop', 'phone'] : [o.size];
  for (const sizeName of sizes) {
    const size = SIZES[sizeName];
    for (const scene of SCENES) {
      if (o.only && !o.only.includes(scene.name)) continue;
      const context = await browser.newContext({ viewport: { width: size.width, height: size.height }, deviceScaleFactor: o.scale || size.scale });
      const page = await context.newPage();
      page.on('pageerror', (e) => console.error(`${scene.name}: ${e}`));
      page.on('console', (m) => (m.type() === 'warning' || m.type() === 'error' ? console.error(`${scene.name}: ${m.text()}`) : null));
      await page.addInitScript(harness);
      await page.addInitScript(() => { window.__noLoader = true; });
      await page.goto(`http://127.0.0.1:${port}/index.html?seed=3&skip=800&quality=3&${scene.query}`);
      await ready(page);
      await page.evaluate(() => document.fonts.ready);
      await page.evaluate(() => { window.__bench.sync = () => {}; });
      const client = await context.newCDPSession(page);
      const pauseAt = o.cold ? 3 : o.pauseAt;
      const last = pauseAt + Math.max(...o.frames);
      for (let f = 1; f <= last; f++) {
        await page.evaluate(() => {
          const s = window.battlebike.state;
          for (let i = s.obstacles.length - 1; i >= 0; i--) s.obstacles.splice(i, 1);
          s.nextRowD = s.dist + 600;
          s.nextForkD = Math.max(s.nextForkD, s.dist + 600);
          s.nextRampD = Math.max(s.nextRampD, s.dist + 600);
          window.__bench.step(1);
        });
        if (f === pauseAt) {
          const built = await page.evaluate(() => {
            const ps = window.battlebike.pauseScene;
            return ps && ps.isBuilt ? ps.isBuilt(window.battlebike.state.peak) : "n/a";
          });
          console.log(`${scene.name} ${sizeName}: built before the pause: ${built}`);
          await page.keyboard.press('Escape');
        }
        const k = f - pauseAt;
        if (o.frames.includes(k)) {
          const img = await client.send('Page.captureScreenshot', { format: 'jpeg', quality: 80, clip: { x: 0, y: 0, width: size.width, height: size.height, scale: 1 } });
          const file = path.join(o.out, `${sizeName}-${scene.name}-f${String(k).padStart(3, '0')}.jpg`);
          fs.writeFileSync(file, Buffer.from(img.data, 'base64'));
          const st = await page.evaluate(() => window.battlebike.pauseScene && window.battlebike.pauseScene.rideState || null);
          console.log(file, JSON.stringify(st));
        }
      }
      const log = await page.evaluate(() => window.battlebike.pauseScene && window.battlebike.pauseScene.buildLog || null);
      console.log(`${scene.name} build log: ${JSON.stringify(log)}`);
      await context.close();
    }
  }
  await browser.close();
  server.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
