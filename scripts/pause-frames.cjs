#!/usr/bin/env node
/**
 * Frames of the pause screen (your high score's riders posed in front of the frozen game) under the
 * bench's deterministic harness: peaks 2, 360, 30,030 and 2⁴⁰ in two palettes, the score as a number alone,
 * a pause mid-tutorial and a pause in the wipeout shot. JPEGs, desktop (1280x720) and phone (390x844).
 *
 *   node scripts/pause-frames.cjs [--dist DIR] [--out DIR] [--only a,b] [--size desktop|phone|both]
 */
'use strict';
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const { build, serve, harness, ready } = require('./bench.cjs');

const SIZES = { desktop: { width: 1280, height: 720, scale: 1 }, phone: { width: 390, height: 844, scale: 2 } };
const PAUSE_AT = 90;
const SCENES = [
  { name: 'ink-2', query: 'score=2&palette=ink' },
  { name: 'ink-360', query: 'score=360&palette=ink' },
  { name: 'ink-30030', query: 'score=30030&palette=ink' },
  { name: 'ink-2pow40', query: 'score=1099511627776&palette=ink' },
  { name: 'jade-2', query: 'score=2&palette=jade' },
  { name: 'jade-360', query: 'score=360&palette=jade' },
  { name: 'jade-30030', query: 'score=30030&palette=jade' },
  { name: 'jade-2pow40', query: 'score=1099511627776&palette=jade' },
  { name: 'ink-ceiling', query: 'score=9007199254740991&palette=ink' },
  // Few riders with one big machine (Ed's bug, 2026-12-06: peak 253 = 11 × 23 on a phone).
  { name: 'ink-253', query: 'score=253&palette=ink' },
  { name: 'ink-46', query: 'score=46&palette=ink' },
  { name: 'ink-23', query: 'score=23&palette=ink' },
  { name: 'ink-138', query: 'score=138&palette=ink' },
  { name: 'ink-titan2', query: 'score=146&palette=ink' },
  { name: 'tutorial', query: 'tutorial&palette=ink', noSeedSkip: true, pauseAt: 700, clear: false },
  // A lone 2 rides into a smash wall of 2s: paused 20 frames into the wipeout shot.
  { name: 'wipeout', query: 'score=2&palette=ink&wall=near', clear: false, pauseWhenDown: 20, pauseAt: 9999 },
];

function args() {
  const a = process.argv.slice(2);
  const o = { out: 'pause-out', only: null, size: 'both', png: false };
  for (let i = 0; i < a.length; i++) {
    const k = a[i];
    const v = () => a[++i];
    if (k === '--dist') o.dist = v();
    else if (k === '--out') o.out = v();
    else if (k === '--only') o.only = v().split(',');
    else if (k === '--size') o.size = v();
    else if (k === '--png') o.png = true;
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
      page.on('console', (m) => m.type() === 'warning' || m.type() === 'error' ? console.error(`${scene.name}: ${m.text()}`) : null);
      await page.addInitScript(harness);
      await page.addInitScript(() => { window.__noLoader = true; });
      const q = `${scene.noSeedSkip ? '' : 'seed=3&skip=800&quality=3&'}${scene.query}`;
      await page.goto(`http://127.0.0.1:${port}/index.html?${q}`);
      await ready(page);
      await page.evaluate(() => document.fonts.ready);
      await page.evaluate(() => {
        window.__bench.sync = () => {};
      });
      const client = await context.newCDPSession(page);
      let pauseAt = scene.pauseAt || PAUSE_AT;
      const clear = scene.clear !== false;
      let shot = pauseAt + 60;
      for (let f = 1; f <= Math.min(shot, 2000); f++) {
        const down = await page.evaluate((clear) => {
          const s = window.battlebike.state;
          if (clear) {
            for (let i = s.obstacles.length - 1; i >= 0; i--) s.obstacles.splice(i, 1);
            s.nextRowD = s.dist + 600;
            s.nextForkD = Math.max(s.nextForkD, s.dist + 600);
            s.nextRampD = Math.max(s.nextRampD, s.dist + 600);
          }
          window.__bench.step(1);
          return !s.alive;
        }, clear);
        if (scene.pauseWhenDown && down && pauseAt === 9999) {
          pauseAt = f + scene.pauseWhenDown;
          shot = pauseAt + 60;
        }
        if (f === pauseAt) await page.keyboard.press('Escape');
        if (f === shot) {
          const img = await client.send('Page.captureScreenshot', { format: o.png ? 'png' : 'jpeg', quality: 72, clip: { x: 0, y: 0, width: size.width, height: size.height, scale: 1 } });
          const file = path.join(o.out, `${sizeName}-${scene.name}.${o.png ? 'png' : 'jpg'}`);
          fs.writeFileSync(file, Buffer.from(img.data, 'base64'));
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
