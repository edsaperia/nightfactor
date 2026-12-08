#!/usr/bin/env node
/**
 * Frames of the HUD layout (Ed, 2026-12-06: the dial at the top centre, the score bottom left) under
 * the bench's deterministic harness (a fixed 60 Hz clock, seeded Math.random, SwiftShader).
 *
 *   node scripts/hud-frames.cjs [--dist DIR] [--out DIR] [--only name,name] [--size desktop|phone|landscape|both|all]
 *
 * The dial's slide is a CSS transition, which runs on the browser's own clock, not the harness's: a
 * shot can hold it at a given time (`hold`, ms), or finish it. The dial's change (pop, roll, sweep)
 * is drawn on the harness's clock, so it steps with the frames (scripts/dial-change-frames.cjs).
 * Saves <out>/<size>-<scene>-f<frame>.png, and prints where the dial and the score stand.
 */
'use strict';
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const { build, serve, harness } = require('./bench.cjs');

const SIZES = {
  desktop: { width: 1280, height: 720, scale: 1 },
  phone: { width: 390, height: 844, scale: 2 },
  // a phone on its side: the dial at the left middle, as on a desktop
  landscape: { width: 844, height: 390, scale: 2 },
};

/** name, address, the frames to save ({ f, hold } holds the HUD's animations at `hold` ms), keys by frame, a crash */
const SCENES = [
  { name: 'small-7', query: 'score=7&palette=ink', shots: [{ f: 100 }] },
  { name: 'six-360360', query: 'score=360360&palette=ink', shots: [{ f: 100 }], noSkip: true },
  // No skip for the huge ones: a hit while skipping would leave the number below the ceiling.
  { name: 'ceiling', query: 'score=9007199254740991&palette=ink', shots: [{ f: 100 }], noSkip: true },
  // The change: a swipe up on frame 90, five frames in (about 0.1 s), and at rest.
  { name: 'pulse', query: 'score=30&palette=ink', keys: { 90: 'ArrowUp' }, shots: [{ f: 95 }, { f: 130 }] },
  // The slide: 15 digits up to 16, held part way and at rest.
  { name: 'slide', query: 'score=999999999999999&palette=ink', keys: { 90: 'ArrowUp' }, shots: [{ f: 89 }, { f: 91, hold: 150 }, { f: 130 }], noSkip: true },
  { name: 'tutorial', query: 'tutorial&palette=ink', shots: [{ f: 60 }, { f: 400 }], raw: true, keepRoad: true },
  { name: 'title', query: 'palette=ink', shots: [{ f: 30 }], raw: true, keepRoad: true },
  // Play from the title card: the opening hint, with the dial above it.
  { name: 'hint', query: 'palette=ink', keys: { 20: 'Enter' }, shots: [{ f: 70 }], raw: true, keepRoad: true },
  { name: 'wipeout', query: 'score=30&palette=ink', crash: 40, shots: [{ f: 90 }, { f: 200 }, { f: 250 }, { f: 300 }] },
];

function args() {
  const a = process.argv.slice(2);
  const o = { out: 'hud-out', only: null, size: 'both' };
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
  const sizes = o.size === 'both' ? ['desktop', 'phone'] : o.size === 'all' ? ['desktop', 'phone', 'landscape'] : [o.size];
  for (const sizeName of sizes) {
    const size = SIZES[sizeName];
    for (const scene of SCENES) {
      if (o.only && !o.only.includes(scene.name)) continue;
      const context = await browser.newContext({ viewport: { width: size.width, height: size.height }, deviceScaleFactor: size.scale });
      const page = await context.newPage();
      page.on('pageerror', (e) => console.error(`${scene.name}: ${e}`));
      await page.addInitScript(harness);
      const q = `${scene.raw ? '' : scene.noSkip ? 'seed=3&quality=3&' : 'seed=3&skip=800&quality=3&'}${scene.query}`;
      await page.goto(`http://127.0.0.1:${port}/index.html?${q}`);
      // The loading screen waits for one frame before the game starts (src/main.ts), and the harness runs
      // frames only when asked: step until the game is up.
      for (let i = 0; ; i++) {
        if (i > 300) throw new Error('the game did not start');
        await page.waitForTimeout(100);
        const up = await page.evaluate(() => {
          if (window.battlebike && window.battlebike.view) return true;
          if (window.__bench && window.__bench.step) window.__bench.step(1);
          return false;
        });
        if (up) break;
      }
      // The loading screen's curve runs in a worker on the real clock, not the harness's: take it down at
      // once, so every scene starts in the game (or on the title card) whatever the machine's speed.
      await page.evaluate(() => {
        if (window.nfLoad) window.nfLoad.showing = () => false;
        const loader = document.getElementById('loader');
        if (loader) loader.style.display = 'none';
        document.documentElement.classList.remove('nf-loading', 'nf-card');
      });
      await page.evaluate(() => document.fonts.ready);
      await page.evaluate(() => { window.__bench.sync = () => {}; });
      const client = await context.newCDPSession(page);
      const shots = new Map(scene.shots.map((s) => [s.f, s]));
      const last = Math.max(...shots.keys());
      for (let f = 1; f <= last; f++) {
        await page.evaluate(({ keepRoad, crash }) => {
          const s = window.battlebike.state;
          if (!keepRoad) {
            for (let i = s.obstacles.length - 1; i >= 0; i--) if (!s.obstacles[i].scene) s.obstacles.splice(i, 1);
            s.nextRowD = s.dist + 600;
            s.nextForkD = Math.max(s.nextForkD, s.dist + 600);
            s.nextRampD = Math.max(s.nextRampD, s.dist + 600);
          }
          if (crash) {
            const top = Math.max(...s.factors.map((b) => b.p));
            const level = [3, 5, 7, 11, 13].find((p) => p > top);
            s.factors.forEach((_, i) => {
              const lane = s.lead + s.facing * i;
              s.obstacles.push({
                id: 900000 + s.nextId++, kind: 'barrier', row: -1, lane, d: s.dist + 14, level, size: 0.8,
                passed: false, v: 0, targetV: 0, targetLane: lane, signal: 0, think: 0, scene: true,
              });
            });
          }
          window.__bench.step(1);
        }, { keepRoad: !!scene.keepRoad, crash: scene.crash === f });
        const key = scene.keys && scene.keys[f];
        if (key) await page.keyboard.press(key);
        const shot = shots.get(f);
        if (!shot) continue;
        // One more step so the HUD has drawn what the key did, then hold or finish its animations.
        if (key) await page.evaluate(() => window.__bench.step(1));
        const info = await page.evaluate((hold) => {
          for (const a of document.getAnimations()) {
            if (hold !== undefined) { a.pause(); a.currentTime = hold; } else a.finish();
          }
          const r = (id) => { const b = document.getElementById(id).getBoundingClientRect(); return [b.left, b.top, b.right, b.bottom].map(Math.round); };
          const banner = document.getElementById('banner');
          return { dial: r('dial'), score: r('score'), banner: banner.classList.contains('show') ? r('banner') : null, number: window.battlebike.state.score };
        }, shot.hold);
        await page.waitForTimeout(50);
        const png = await client.send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: size.width, height: size.height, scale: size.scale } });
        const file = path.join(o.out, `${sizeName}-${scene.name}-f${f}${shot.hold !== undefined ? `-${shot.hold}ms` : ''}.png`);
        fs.writeFileSync(file, Buffer.from(png.data, 'base64'));
        console.log(file, JSON.stringify(info));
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
