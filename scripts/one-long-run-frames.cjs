#!/usr/bin/env node
/**
 * Frames of one long run (Ed, 2026-12-06) under the bench's deterministic harness (a fixed 60 Hz
 * clock, seeded Math.random, SwiftShader): the wipeout, the new 2's leap over the wreck and its
 * landing; the bikes at about 30 m/s and about 150 m/s; and the score (the peak) kept across two
 * wipeouts.
 *
 *   node scripts/one-long-run-frames.cjs [--dist DIR] [--out DIR] [--only name,name] [--size desktop|phone|both]
 *
 * Saves <out>/<size>-<scene>-f<frame>.png and <out>/<size>-<scene>.json (the state, frame by frame).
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

/**
 * name, address, the last frame, frames to save, and what to do on given frames: `crash` stands the
 * next prime above the biggest bike in each lane the formation covers, 14 m ahead (a wipeout); a key
 * is pressed as it is.
 */
const SCENES = [
  { name: 'leap', query: '', last: 270, crash: [40], every: 3 },
  { name: 'speed-30', query: 'score=3&palette=ink', last: 100, shots: [100] },
  // About 150 m/s is the speed of 1.6 billion, but a number that big stalls the game while it lists the
  // primes up to it (a limit of the obstacle levels, not of the speed): the speed is held instead, on
  // 1001 = 13 x 11 x 7 (three bikes, which this seed's three-lane road at 800 m takes whole).
  { name: 'speed-150', query: 'score=1001&palette=ink', last: 100, shots: [100], speed: 150 },
  {
    name: 'peak-kept', query: 'score=29', last: 600,
    keys: { 20: 'ArrowUp', 250: 'ArrowUp', 285: 'ArrowUp', 320: 'ArrowUp', 355: 'ArrowUp', 390: 'ArrowUp' },
    crash: [60, 430], shots: [55, 210, 420, 590],
  },
];

function args() {
  const a = process.argv.slice(2);
  const o = { out: 'one-long-run-out', only: null, size: 'both' };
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
      await page.goto(`http://127.0.0.1:${port}/index.html?seed=3&skip=800&quality=3&${scene.query}`);
      await page.waitForFunction(() => window.battlebike && window.battlebike.view);
      await page.evaluate(() => document.fonts.ready);
      await page.evaluate(() => {
        window.__bench.sync = () => {};
      });
      const client = await context.newCDPSession(page);
      const log = [];
      for (let f = 1; f <= scene.last; f++) {
        const row = await page.evaluate(({ crash, speed }) => {
          const bb = window.battlebike;
          const s = bb.state;
          if (speed) s.speed = speed;
          // Keep the road clear of everything but what the scene stands on it.
          for (let i = s.obstacles.length - 1; i >= 0; i--) if (!s.obstacles[i].scene) s.obstacles.splice(i, 1);
          s.nextRowD = s.dist + 600;
          s.nextForkD = Math.max(s.nextForkD, s.dist + 600);
          s.nextRampD = Math.max(s.nextRampD, s.dist + 600);
          if (crash) {
            const kinds = { 3: 'tyres', 5: 'barrel', 7: 'barrier', 11: 'skip', 13: 'car' };
            const top = Math.max(...s.factors.map((b) => b.p));
            const level = [3, 5, 7, 11, 13].find((p) => p > top);
            s.factors.forEach((_, i) => {
              const lane = s.lead + s.facing * i;
              s.obstacles.push({
                id: 900000 + s.nextId++, kind: kinds[level], row: -1, lane, d: s.dist + 14, level, size: 0.8,
                passed: false, v: 0, targetV: 0, targetLane: lane, signal: 0, think: 0, scene: true,
              });
            });
          }
          window.__bench.step(1);
          return {
            alive: s.alive, respawns: s.respawns, leap: +s.leap.toFixed(3), score: s.score, peak: s.peak,
            speed: +s.speed.toFixed(2), time: +s.time.toFixed(3), palette: bb.look.palette,
            letterbox: +bb.view.director.moves.letterbox.toFixed(3),
          };
        }, { crash: !!(scene.crash && scene.crash.includes(f)), speed: scene.speed });
        log.push({ frame: f, ...row });
        const key = scene.keys && scene.keys[f];
        if (key) await page.keyboard.press(key);
        const shoot = scene.shots ? scene.shots.includes(f) : scene.every && f >= (scene.crash ? scene.crash[0] : 0) && f % scene.every === 0;
        if (shoot) {
          const shot = await client.send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: size.width, height: size.height, scale: size.scale } });
          const file = path.join(o.out, `${sizeName}-${scene.name}-f${f}.png`);
          fs.writeFileSync(file, Buffer.from(shot.data, 'base64'));
        }
      }
      fs.writeFileSync(path.join(o.out, `${sizeName}-${scene.name}.json`), JSON.stringify(log, null, 1));
      console.log(`${sizeName} ${scene.name}: ${log.length} frames`);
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
