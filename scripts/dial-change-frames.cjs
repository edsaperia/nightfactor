#!/usr/bin/env node
/**
 * Frames of the dial changing (Ed, 2026-12-08, question 509: pop, rolling digits, and a light sweeping
 * round the ticks), under the bench's deterministic harness (a fixed 60 Hz clock, so the dial's own
 * animation, timed by performance.now, steps with it).
 *
 *   node scripts/dial-change-frames.cjs [--dist DIR] [--out DIR] [--only name,name] [--size desktop|phone|landscape|both|all] [--query a=b] [--canvas]
 *
 * Scenes: updown, carry, lap2, long, palette (a palette change at rest, then a change in it), hyper (hyperspace).
 * To compare two builds (the dial must look the same: src/dialGlow.ts), shoot both into two folders and
 * `node scripts/pixdiff.cjs` each pair (with --canvas: the dial's own canvas over a plain dark ground, at its own pixels,
 * so the city behind, which can differ from run to run, does not count); `--query dialshadow` on a build draws the dial's glow as before 2026-12-17.
 *
 * Each scene presses keys at the 0.5 s limit (every 30 frames) and saves every frame of a window as a
 * crop round the dial, then a strip of them (<out>/<size>-<scene>-strip.png, if ImageMagick is there),
 * and one full screen at the end (<out>/<size>-<scene>-full.png) to see where the dial stands.
 */
'use strict';
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { build, serve, harness } = require('./bench.cjs');

const SIZES = {
  desktop: { width: 1280, height: 720, scale: 1 },
  phone: { width: 390, height: 844, scale: 2 },
  landscape: { width: 844, height: 390, scale: 2 },
};

/** name, address, keys by frame, the frames to save (from, to, every), and the strip's columns */
const SCENES = [
  // Up and down at the limit: 29 → 30 → 31 → 30 → 29 (ticks, a digit rolling each way, a lap's middle).
  { name: 'updown', query: 'score=29&palette=ink', keys: { 90: 'ArrowUp', 120: 'ArrowUp', 150: 'ArrowDown', 180: 'ArrowDown' }, from: 88, to: 210, every: 2, cols: 8 },
  // 99 → 100 → 99: a digit appearing and going, every digit rolling.
  { name: 'carry', query: 'score=99&palette=ink', keys: { 90: 'ArrowUp', 120: 'ArrowDown' }, from: 88, to: 140, every: 2, cols: 9 },
  // A second lap: 61 → 62 (the sweep in the second lap's colour).
  { name: 'lap2', query: 'score=118&palette=ink', keys: { 90: 'ArrowUp' }, from: 89, to: 112, every: 1, cols: 8 },
  // A long number running out of the ring, 15 digits to 16 (the slide) and back.
  { name: 'long', query: 'score=999999999999999&palette=ink', keys: { 90: 'ArrowUp', 120: 'ArrowDown' }, from: 88, to: 140, every: 2, cols: 3, noSkip: true },
  // A palette change at rest (ink to jade, then halfway back) and a change in the new colours (the glows retinted).
  { name: 'palette', query: 'score=29&palette=ink', acts: { 90: ['ink', 'jade', 1], 100: ['jade', 'ink', 0.5] }, keys: { 110: 'ArrowUp' }, from: 88, to: 124, every: 2, cols: 6 },
  // In hyperspace: the liquid crystals, the glow faded out under them, and a change.
  { name: 'hyper', query: 'score=30&palette=ink&hyperspace=near', keys: { 330: 'ArrowUp' }, from: 300, to: 352, every: 4, cols: 7, noSkip: true },
];

function args() {
  const a = process.argv.slice(2);
  const o = { out: 'dial-out', only: null, size: 'both' };
  for (let i = 0; i < a.length; i++) {
    const k = a[i];
    const v = () => a[++i];
    if (k === '--dist') o.dist = v();
    else if (k === '--out') o.out = v();
    else if (k === '--only') o.only = v().split(',');
    else if (k === '--size') o.size = v();
    else if (k === '--query') o.query = v();
    else if (k === '--canvas') o.canvas = true;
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
      const q = `${scene.noSkip ? 'seed=3&quality=3&' : 'seed=3&skip=800&quality=3&'}${scene.query}${o.query ? `&${o.query}` : ''}`;
      await page.goto(`http://127.0.0.1:${port}/index.html?${q}`);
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
      await page.evaluate(() => {
        if (window.nfLoad) window.nfLoad.showing = () => false;
        const loader = document.getElementById('loader');
        if (loader) loader.style.display = 'none';
        document.documentElement.classList.remove('nf-loading');
        window.__bench.sync = () => {};
      });
      const client = await context.newCDPSession(page);
      const files = [];
      const numbers = [];
      for (let f = 1; f <= scene.to; f++) {
        await page.evaluate(() => {
          const s = window.battlebike.state;
          for (let i = s.obstacles.length - 1; i >= 0; i--) if (!s.obstacles[i].scene) s.obstacles.splice(i, 1);
          s.nextRowD = s.dist + 600;
          s.nextForkD = Math.max(s.nextForkD, s.dist + 600);
          s.nextRampD = Math.max(s.nextRampD, s.dist + 600);
          window.__bench.step(1);
        });
        const act = scene.acts && scene.acts[f];
        if (act) await page.evaluate((a) => window.battlebike.palette.forceBlend(a[0], a[1], a[2]), act);
        const key = scene.keys[f];
        if (key) await page.keyboard.press(key);
        if (f < scene.from || (f - scene.from) % scene.every) continue;
        // The dial's slide is a CSS transition on the browser's clock: finish it so the crop finds the dial.
        const box = await page.evaluate(() => {
          for (const a of document.getAnimations()) a.finish();
          const b = document.querySelector('#dial canvas').getBoundingClientRect();
          return { x: b.left, y: b.top, w: b.width, h: b.height, n: window.battlebike.state.score };
        });
        await page.waitForTimeout(30);
        const x = Math.max(0, Math.floor(box.x - 8));
        const y = Math.max(0, Math.floor(box.y - 8));
        const clip = { x, y, width: Math.min(size.width - x, Math.ceil(box.w + 16)), height: Math.min(size.height - y, Math.ceil(box.h + 16)), scale: size.scale };
        const png = o.canvas
          ? {
              data: await page.evaluate(() => {
                const d = document.querySelector('#dial canvas');
                const c = document.createElement('canvas');
                c.width = d.width;
                c.height = d.height;
                const g = c.getContext('2d');
                g.fillStyle = '#120e16';
                g.fillRect(0, 0, c.width, c.height);
                g.drawImage(d, 0, 0);
                return c.toDataURL('image/png').split(',')[1];
              }),
            }
          : await client.send('Page.captureScreenshot', { format: 'png', clip });
        const file = path.join(o.out, `${sizeName}-${scene.name}-f${String(f).padStart(3, '0')}.png`);
        fs.writeFileSync(file, Buffer.from(png.data, 'base64'));
        files.push(file);
        numbers.push(box.n);
      }
      const full = await client.send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: size.width, height: size.height, scale: size.scale } });
      fs.writeFileSync(path.join(o.out, `${sizeName}-${scene.name}-full.png`), Buffer.from(full.data, 'base64'));
      try {
        const strip = path.join(o.out, `${sizeName}-${scene.name}-strip.png`);
        execFileSync('montage', [...files, '-tile', `${scene.cols}x`, '-geometry', '+2+2', '-background', '#202020', strip]);
        console.log(strip, numbers.join(' '));
      } catch {
        console.log(`${sizeName}-${scene.name}: ${files.length} frames (no montage)`, numbers.join(' '));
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
