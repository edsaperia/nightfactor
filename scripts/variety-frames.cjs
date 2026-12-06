#!/usr/bin/env node
/**
 * Frames of the obstacle catalogue in play (obstacle variety, Ed 2026-12-06), under the same deterministic
 * harness as bench.cjs: a fixed 60 Hz clock, seeded Math.random, SwiftShader.
 *
 *   node scripts/variety-frames.cjs [--dist DIR] [--out DIR] [--only name,name] [--size desktop|phone|both]
 *
 * Each scene clears the road, stands chosen obstacles on it (cars at whatever angle their ids give
 * them, two-lane pieces, a mixed smash wall), keeps new rows away, and saves the frames it lists as
 * <out>/<size>-<scene>-f<frame>.png.
 */
'use strict';
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const { build, serve, harness } = require('./bench.cjs');

const SIZES = { desktop: { width: 1280, height: 720, scale: 1 }, phone: { width: 390, height: 844, scale: 2 } };
const KIND = { 2: 'cone', 3: 'tyres', 5: 'barrel', 7: 'wreck', 11: 'skip', 13: 'skip', 17: 'carClass', 19: 'carClass', 23: 'vanClass', 29: 'vanClass', 31: 'vanClass', 37: 'truck', 41: 'truck', 43: 'truck', 47: 'heavy', 53: 'heavy' };

/**
 * name, address, frames to save, and what to stand on the road: [lane offset from the lead bike, metres
 * ahead, prime] for one-lane things, or [lane offset, metres ahead, prime, prime of the column to its right].
 */
const SCENES = [
  { name: 'cars-ink', query: 'score=23&palette=ink', shots: [12, 32], stand: [[-2, 32, 17], [1, 38, 19], [2, 52, 17], [-1, 62, 19], [-2, 75, 17], [1, 86, 19], [2, 100, 17], [-1, 114, 19], [1, 128, 17]] },
  { name: 'cars-steel', query: 'score=23&palette=steel', shots: [12, 32], stand: [[-2, 32, 19], [1, 38, 17], [2, 52, 19], [-1, 62, 17], [-2, 75, 19], [1, 86, 17], [2, 100, 19], [-1, 114, 17], [1, 128, 19]] },
  { name: 'two-lane-ink', query: 'score=47&palette=ink', shots: [12, 34], stand: [[1, 34, 17, 19], [-2, 52, 37, 41], [1, 74, 11, 13], [-2, 94, 23, 29], [1, 116, 5, 5]] },
  { name: 'two-lane-steel', query: 'score=47&palette=steel', shots: [12, 34], stand: [[1, 34, 37, 43], [-2, 52, 17, 17], [1, 74, 7, 7], [-2, 94, 47, 53], [1, 116, 2, 2]] },
  // The catalogue on a river bridge (?river=near: the near quay 250 m on, 300 m of bridge), without ?skip so the river is still ahead.
  { name: 'bridge-ink', query: 'score=23&palette=ink&river=near', noSkip: true, shots: [380, 420], stand: [[-2, 330, 17], [1, 345, 19], [-1, 370, 23, 29], [2, 395, 17], [-2, 420, 37]] },
  { name: 'mixed-wall-ink', query: 'score=15&palette=ink&wall=mixed', shots: [20, 40], stand: [] },
  { name: 'mixed-wall-steel', query: 'score=15&palette=steel&wall=mixed', shots: [20, 40], stand: [] },
];

function args() {
  const a = process.argv.slice(2);
  const o = { out: 'variety-out', only: null, size: 'both' };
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
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--disable-gpu-vsync'] });
  const sizes = o.size === 'both' ? ['desktop', 'phone'] : [o.size];
  for (const sizeName of sizes) {
    const size = SIZES[sizeName];
    for (const scene of SCENES) {
      if (o.only && !o.only.includes(scene.name)) continue;
      const context = await browser.newContext({ viewport: { width: size.width, height: size.height }, deviceScaleFactor: size.scale });
      const page = await context.newPage();
      page.on('pageerror', (e) => console.error(`${scene.name}: ${e}`));
      await page.addInitScript(harness);
      // The loading screen waits on frames and a worker the harness cannot hold: skip it (index.html honours this).
      await page.addInitScript(() => { window.__noLoader = true; });
      await page.goto(`http://127.0.0.1:${port}/index.html?seed=3&${scene.noSkip ? '' : 'skip=600&'}quality=3&forks=0&${scene.query}`);
      await page.waitForFunction(() => window.battlebike && window.battlebike.view);
      await page.evaluate(() => document.fonts.ready);
      await page.evaluate(() => { window.__bench.sync = () => {}; });
      // Let the first frames run (?skip rides the road on at the first one), then clear it (keeping a
      // smash wall) and stand the scene's things on it.
      await page.evaluate(() => window.__bench.step(5));
      await page.evaluate(({ stand, KIND }) => {
        const s = window.battlebike.state;
        for (let i = s.obstacles.length - 1; i >= 0; i--) if (s.obstacles[i].wall === undefined) s.obstacles.splice(i, 1);
        // A smash wall (?wall=mixed) is brought to 60 m ahead, so the frames see it close.
        for (const w of s.walls) {
          w.d = s.dist + 60;
          for (const o of s.obstacles) if (o.wall === w.id) o.d = w.d;
        }
        const lane0 = s.lead;
        const put = (lane, ahead, level) => {
          const o = { id: s.nextId++, kind: KIND[level] || 'carClass', row: -1, lane, d: s.dist + ahead, level, size: 1, passed: false, v: 0, targetV: 0, targetLane: lane, signal: 0, think: 0 };
          s.obstacles.push(o);
          return o;
        };
        for (const [off, ahead, level, right] of stand) {
          const lane = Math.max(s.roadLeft, Math.min(s.roadRight - (right ? 1 : 0), lane0 + off));
          const a = put(lane, ahead, level);
          if (right) {
            const b = put(lane + 1, ahead, right);
            a.pair = b.id; a.pairLane = b.lane; b.pair = a.id; b.pairLane = a.lane;
          }
        }
      }, { stand: scene.stand, KIND });
      const client = await context.newCDPSession(page);
      const last = Math.max(...scene.shots);
      for (let f = 1; f <= last; f++) {
        await page.evaluate(() => {
          const s = window.battlebike.state;
          s.nextRowD = Math.max(s.nextRowD, s.dist + 600);
          s.nextRampD = Math.max(s.nextRampD, s.dist + 600);
          s.alive = true;
          window.__bench.step(1);
        });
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
