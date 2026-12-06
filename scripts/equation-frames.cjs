#!/usr/bin/env node
/**
 * Frames of the equation HUD (the dial and the times signs) under the same deterministic harness
 * as bench.cjs: a fixed 60 Hz clock, seeded Math.random, SwiftShader.
 *
 *   node scripts/equation-frames.cjs [--dist DIR] [--out DIR] [--only name,name] [--size desktop|phone|both]
 *
 * Each scene loads the game with its own address, keeps the road clear of obstacles (so nothing
 * crashes the run before the frame), optionally holds the speed, presses keys on given frames, and
 * saves the frames it lists as <out>/<size>-<scene>-f<frame>.png.
 */
'use strict';
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const { build, serve, harness } = require('./bench.cjs');

const SIZES = {
  desktop: { width: 1280, height: 720, scale: 1 },
  phone: { width: 390, height: 844, scale: 2 },
};

/** name, address, frames to save, keys by frame, speed held (m/s), road kept clear */
const SCENES = [
  { name: 'ink-30-slow', query: 'score=30&palette=ink', shots: [100], clear: true },
  { name: 'ink-360', query: 'score=360&palette=ink', shots: [100], clear: true },
  { name: 'ink-1081080', query: 'score=1081080&palette=ink', shots: [100], clear: true },
  { name: 'ink-360-stagger', query: 'score=360&palette=ink', keys: { 90: 'ArrowLeft' }, shots: [93, 95], clear: true },
  { name: 'jade-360', query: 'score=360&palette=jade', shots: [100], clear: true },
  { name: 'jade-30-top', query: 'score=30&palette=jade', shots: [100], clear: true, speed: 65 },
  { name: 'dusk-48', query: 'score=48&palette=dusk', shots: [100], clear: true },
  { name: 'ink-58', query: 'score=58&palette=ink', shots: [100], clear: true },
  { name: 'ink-jump', query: 'score=30&palette=ink&ramp=near', shots: [250, 330], clear: true, keepRamps: true },
  { name: 'ink-pause', query: 'score=360&palette=ink', keys: { 90: 'Escape' }, shots: [95], clear: true },
  { name: 'tutorial', query: 'tutorial&palette=ink', shots: [60], clear: false, noSeedSkip: true },
];

function args() {
  const a = process.argv.slice(2);
  const o = { out: 'equation-out', only: null, size: 'both' };
  for (let i = 0; i < a.length; i++) {
    const k = a[i];
    const v = () => a[++i];
    if (k === '--dist') o.dist = v();
    else if (k === '--out') o.out = v();
    else if (k === '--only') o.only = v().split(',');
    else if (k === '--size') o.size = v();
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
      const context = await browser.newContext({ viewport: { width: size.width, height: size.height }, deviceScaleFactor: size.scale });
      const page = await context.newPage();
      page.on('pageerror', (e) => console.error(`${scene.name}: ${e}`));
      await page.addInitScript(harness);
      const q = `${scene.noSeedSkip ? '' : 'seed=3&skip=800&quality=3&'}${scene.query}`;
      await page.goto(`http://127.0.0.1:${port}/index.html?${q}`);
      await page.waitForFunction(() => window.battlebike && window.battlebike.view);
      await page.evaluate(() => document.fonts.ready);
      await page.evaluate(() => {
        // The bench's GL counters are not installed here: the per-frame sync is a no-op.
        window.__bench.sync = () => {};
      });
      const client = await context.newCDPSession(page);
      const last = Math.max(...scene.shots);
      for (let f = 1; f <= last; f++) {
        await page.evaluate(({ clear, speed, keepRamps }) => {
          const s = window.battlebike.state;
          if (clear) {
            for (let i = s.obstacles.length - 1; i >= 0; i--) s.obstacles.splice(i, 1);
            s.nextRowD = s.dist + 600;
            s.nextForkD = Math.max(s.nextForkD, s.dist + 600);
            if (!keepRamps) s.nextRampD = Math.max(s.nextRampD, s.dist + 600);
          }
          if (speed) s.speed = speed;
          window.__bench.step(1);
        }, scene);
        const key = scene.keys && scene.keys[f];
        if (key) await page.keyboard.press(key);
        if (scene.shots.includes(f)) {
          const shot = await client.send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: size.width, height: size.height, scale: size.scale } });
          const file = path.join(o.out, `${sizeName}-${scene.name}-f${f}.png`);
          fs.writeFileSync(file, Buffer.from(shot.data, 'base64'));
          console.log(file);
        }
      }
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
