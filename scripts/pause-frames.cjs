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
const { build, serve, harness, waitForGame } = require('./bench.cjs');

const SIZES = { desktop: { width: 1280, height: 720, scale: 1 }, phone: { width: 390, height: 844, scale: 2 } };
const PAUSE_AT = 90;
const SCENES = [
  { name: 'ink-2', query: 'score=2&palette=ink' },
  { name: 'ink-360', query: 'score=360&palette=ink' },
  { name: 'ink-360-number', query: 'score=360&palette=ink&pausescore=number' },
  { name: 'ink-30030', query: 'score=30030&palette=ink' },
  { name: 'ink-2pow40', query: 'score=1099511627776&palette=ink' },
  { name: 'jade-2', query: 'score=2&palette=jade' },
  { name: 'jade-360', query: 'score=360&palette=jade' },
  { name: 'jade-30030', query: 'score=30030&palette=jade' },
  { name: 'jade-2pow40', query: 'score=1099511627776&palette=jade' },
  { name: 'ink-ceiling', query: 'score=9007199254740991&palette=ink' },
  { name: 'tutorial', query: 'tutorial&palette=ink', noSeedSkip: true, pauseAt: 700, clear: false },
  { name: 'wipeout', query: 'score=30&palette=ink', crash: 80, pauseAt: 120 },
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
      const q = `${scene.noSeedSkip ? '' : 'seed=3&skip=800&quality=3&'}${scene.query}`;
      await page.goto(`http://127.0.0.1:${port}/index.html?${q}`);
      await waitForGame(page);
      await page.evaluate(() => document.fonts.ready);
      await page.evaluate(() => {
        window.__bench.sync = () => {};
      });
      const client = await context.newCDPSession(page);
      const pauseAt = scene.pauseAt || PAUSE_AT;
      const shots = [pauseAt + 2, pauseAt + 60];
      const clear = scene.clear !== false;
      for (let f = 1; f <= shots[1]; f++) {
        await page.evaluate(({ clear, crash, f }) => {
          const s = window.battlebike.state;
          if (clear) {
            for (let i = s.obstacles.length - 1; i >= 0; i--) s.obstacles.splice(i, 1);
            s.nextRowD = s.dist + 600;
            s.nextForkD = Math.max(s.nextForkD, s.dist + 600);
            s.nextRampD = Math.max(s.nextRampD, s.dist + 600);
          }
          if (crash && f === crash) {
            // A wall of 2s in every lane just ahead: on 30 = 5·3·2 the 2 is hit... keep hitting until wipeout.
            s.score = 2;
          }
          window.__bench.step(1);
        }, { clear, crash: scene.crash, f });
        if (scene.crash && f === scene.crash) {
          await page.evaluate(() => {
            const s = window.battlebike.state;
            // A 2 right in front of the lone 2: the wipeout.
            s.obstacles.push({ ...(s.obstacles[0] || {}), d: s.dist + 3, lane: s.lead, level: 2, size: 1, kind: 'cone', hit: false, id: 999999 });
          });
        }
        if (f === pauseAt) await page.keyboard.press('Escape');
        if (shots.includes(f)) {
          const shot = await client.send('Page.captureScreenshot', {
            format: o.png ? 'png' : 'jpeg', quality: 72,
            clip: { x: 0, y: 0, width: size.width, height: size.height, scale: size.scale === 2 ? 1 : 1 },
          });
          const file = path.join(o.out, `${sizeName}-${scene.name}-f${f}.${o.png ? 'png' : 'jpg'}`);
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
