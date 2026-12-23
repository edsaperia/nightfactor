#!/usr/bin/env node
/**
 * Frames of the skies behind the zeta range (src/render/sky.ts) under the same deterministic harness
 * as bench.cjs: a fixed 60 Hz clock, seeded Math.random, SwiftShader.
 *
 *   node scripts/sky-frames.cjs [--dist DIR] [--out DIR] [--only name,name] [--size desktop|phone|both]
 *
 * Each scene loads the game with its own address (each palette's own sky, a held blend between two,
 * the sky off), keeps the road clear of obstacles, can strike lightning on a given frame, and saves
 * the frames it lists as <out>/<size>-<scene>-f<frame>.png.
 */
'use strict';
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const { build, serve, harness, ready } = require('./bench.cjs');

const SIZES = {
  desktop: { width: 1280, height: 720, scale: 1 },
  phone: { width: 390, height: 844, scale: 2 },
};

/** name, address, frames to save, keys by frame, speed held (m/s), road kept clear */
const SCENES = [
  { name: 'dusk-sunset', query: 'score=30&palette=dusk', shots: [40, 42], hide: 41 },
  { name: 'ink-afterglow', query: 'score=30&palette=ink', shots: [40, 42], hide: 41 },
  { name: 'moon-night', query: 'score=30&palette=moon', shots: [40, 42], hide: 41 },
  { name: 'lantern', query: 'score=30&palette=lantern', shots: [40, 42], hide: 41 },
  { name: 'acid-aurora', query: 'score=30&palette=acid', shots: [40, 42], hide: 41 },
  { name: 'jade-crescent', query: 'score=30&palette=jade', shots: [40, 42], hide: 41 },
  { name: 'poppy-petals', query: 'score=30&palette=poppy', shots: [40, 42], hide: 41 },
  { name: 'violet-curtains', query: 'score=30&palette=violet', shots: [40, 42], hide: 41 },
  { name: 'lake-rose', query: 'score=30&palette=lake', shots: [40, 42], hide: 41 },
  { name: 'signal-smog', query: 'score=30&palette=signal', shots: [40, 42], hide: 41 },
  { name: 'cabernet', query: 'score=30&palette=cabernet', shots: [40, 42], hide: 41 },
  { name: 'vine', query: 'score=30&palette=vine', shots: [40, 42], hide: 41 },
  { name: 'pastel', query: 'score=30&palette=pastel', shots: [40, 42], hide: 41 },
  { name: 'neon', query: 'score=30&palette=neon', shots: [40, 42], hide: 41 },
  { name: 'mesa', query: 'score=30&palette=mesa', shots: [40, 42], hide: 41 },
  { name: 'mulberry', query: 'score=30&palette=mulberry', shots: [40, 42], hide: 41 },
  { name: 'coral', query: 'score=30&palette=coral', shots: [40, 42], hide: 41 },
  { name: 'steel-storm', query: 'score=30&palette=steel', strikes: [36, 96], shots: [37, 40, 60, 98], hide: 97 },
  { name: 'drift-dusk-moon', query: 'score=30&blend=dusk,moon,0.5', shots: [40, 42], hide: 41 },
  { name: 'sunset-on-ink', query: 'score=30&palette=ink&sky=sunset', shots: [40, 42], hide: 41 },
  { name: 'sunset-no-range', query: 'score=30&palette=dusk&zeta=0', shots: [42], hide: 41 },
  { name: 'ink-sky-off', query: 'score=30&palette=ink&sky=0', shots: [40, 42], hide: 41 },
];

function args() {
  const a = process.argv.slice(2);
  const o = { out: 'sky-out', only: null, size: 'both' };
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
await ready(page);
      await page.evaluate(() => document.fonts.ready);
      await page.evaluate(() => {
        // The bench's GL counters are not installed here: the per-frame sync is a no-op.
        window.__bench.sync = () => {};
      });
      const client = await context.newCDPSession(page);
      const last = Math.max(...scene.shots);
      for (let f = 1; f <= last; f++) {
        await page.evaluate(({ speed, keepRamps, strikes, hide, f }) => {
          const s = window.battlebike.state;
          if (strikes && strikes.includes(f)) window.battlebike.view.sky.strike();
          // The towers hidden, to see the whole sky (they hide most of it while riding).
          window.battlebike.view.world.city.group.visible = !(hide && f >= hide);
          {
            for (let i = s.obstacles.length - 1; i >= 0; i--) s.obstacles.splice(i, 1);
            s.nextRowD = s.dist + 600;
            s.nextForkD = Math.max(s.nextForkD, s.dist + 600);
            if (!keepRamps) s.nextRampD = Math.max(s.nextRampD, s.dist + 600);
          }
          if (speed) s.speed = speed;
          window.__bench.step(1);
        }, { ...scene, f });
        const key = scene.keys && scene.keys[f];
        if (key) await page.keyboard.press(key);
        if (scene.shots.includes(f)) {
          const shot = await client.send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: size.width, height: size.height, scale: size.scale } });
          const file = path.join(o.out, `${sizeName}-${scene.name}-f${f}${scene.hide && f >= scene.hide ? '-city-hidden' : ''}.png`);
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
