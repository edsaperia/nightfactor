#!/usr/bin/env node
/**
 * The bike ladder (Ed, 2026-12-07): the showsheet of every class (garage.html?tiers), in two palettes
 * and as enemy riders; the build times and draw calls per class (garage.html?tiers&measure, real
 * clock); and frames in play at chosen numbers, desktop and a phone held upright, under the bench's
 * deterministic harness (as machine-frames.cjs).
 *
 *   node scripts/bike-ladder-frames.cjs [--dist DIR] [--out DIR] [--skip-play] [--skip-sheet] [--pause | --pause-only] [--numbers 2,101] [--size desktop|phone]
 *
 * --pause also saves the pause screen at two numbers mixing classes (2 × 1,009 × 100,003; 3 × a starship).
 */
'use strict';
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const { build, serve, harness } = require('./bench.cjs');

const SIZES = { desktop: { width: 1280, height: 720, scale: 1 }, phone: { width: 390, height: 844, scale: 2 } };
/** numbers to ride: primes near 100, 10^4, 10^7, 10^10, 10^13, and 6 × a light bike's prime (a mixed pack) */
let NUMBERS = [2, 101, 10007, 10000019, 10000000019, 10000000000037, 60000000114];
const SHOTS = [40];
/** numbers for the pause screen: 2 × 1,009 × 100,003 (scooter, exo, hover) and 3 × 10,000,000,000,037 (a starship) */
const PAUSED = [201806054, 30000000000111];

function args() {
  const a = process.argv.slice(2);
  const o = { out: 'ladder-out' };
  for (let i = 0; i < a.length; i++) {
    const k = a[i];
    if (k === '--dist') o.dist = a[++i];
    else if (k === '--out') o.out = a[++i];
    else if (k === '--skip-play') o.skipPlay = true;
    else if (k === '--skip-sheet') o.skipSheet = true;
    else if (k === '--pause-only') { o.skipPlay = true; o.skipSheet = true; o.pause = true; }
    else if (k === '--pause') o.pause = true;
    else if (k === '--numbers') NUMBERS = a[++i].split(',').map(Number);
    else if (k === '--size') o.size = a[++i];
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
  if (!o.skipSheet) {
    for (const [name, q] of [['ink', 'palette=ink'], ['steel', 'palette=steel'], ['ink-enemy', 'palette=ink&enemy']]) {
      const page = await browser.newPage({ viewport: { width: 1400, height: 2400 }, deviceScaleFactor: 1 });
      page.on('pageerror', (e) => console.error(`${name}: ${e}`));
      await page.goto(`http://127.0.0.1:${port}/garage.html?tiers&${q}`);
      await page.waitForTimeout(6000);
      const file = path.join(o.out, `sheet-${name}.png`);
      await page.screenshot({ path: file });
      console.log(file);
      await page.close();
    }
    const page = await browser.newPage({ viewport: { width: 800, height: 600 } });
    page.on('pageerror', (e) => console.error(`measure: ${e}`));
    await page.goto(`http://127.0.0.1:${port}/garage.html?tiers&measure`);
    await page.waitForFunction(() => window.__tiers, null, { timeout: 300000 });
    const result = await page.evaluate(() => window.__tiers);
    fs.writeFileSync(path.join(o.out, 'measure.json'), JSON.stringify(result, null, 1));
    console.table(result);
    await page.close();
  }
  if (!o.skipPlay) {
    for (const sizeName of o.size ? [o.size] : ['desktop', 'phone']) {
      const size = SIZES[sizeName];
      for (const n of NUMBERS) {
        const context = await browser.newContext({ viewport: { width: size.width, height: size.height }, deviceScaleFactor: size.scale });
        const page = await context.newPage();
        page.on('pageerror', (e) => console.error(`${n}: ${e}`));
        await page.addInitScript(harness);
        await page.addInitScript(() => { window.__noLoader = true; });
        await page.goto(`http://127.0.0.1:${port}/index.html?seed=3&skip=600&quality=3&forks=0&palette=ink&score=${n}`);
        await page.waitForFunction(() => window.battlebike && window.battlebike.view);
        await page.evaluate(() => document.fonts.ready);
        await page.addStyleTag({ content: '#banner { display: none !important; }' });
        await page.evaluate(() => { window.__bench.sync = () => {}; });
        const client = await context.newCDPSession(page);
        for (let f = 1; f <= Math.max(...SHOTS); f++) {
          // Nothing ends the ride, and the road is kept clear so the bikes are seen as they are.
          await page.evaluate(() => {
            const s = window.battlebike.state;
            s.alive = true;
            s.nextRowD = Math.max(s.nextRowD, s.dist + 600);
            s.nextRampD = Math.max(s.nextRampD, s.dist + 600);
            window.__bench.step(1);
          });
          if (SHOTS.includes(f)) {
            const shot = await client.send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: size.width, height: size.height, scale: size.scale } });
            const file = path.join(o.out, `${sizeName}-${n}-f${f}.png`);
            fs.writeFileSync(file, Buffer.from(shot.data, 'base64'));
            console.log(file);
          }
        }
        await context.close();
      }
    }
  }
  if (o.pause) {
    for (const sizeName of ['desktop', 'phone']) {
      const size = SIZES[sizeName];
      for (const n of PAUSED) {
        const context = await browser.newContext({ viewport: { width: size.width, height: size.height }, deviceScaleFactor: 1 });
        const page = await context.newPage();
        page.on('pageerror', (e) => console.error(`pause ${n}: ${e}`));
        await page.addInitScript(harness);
        await page.addInitScript(() => { window.__noLoader = true; });
        await page.goto(`http://127.0.0.1:${port}/index.html?seed=3&skip=600&quality=3&forks=0&palette=ink&score=${n}`);
        await page.waitForFunction(() => window.battlebike && window.battlebike.view);
        await page.evaluate(() => document.fonts.ready);
        await page.evaluate(() => { window.__bench.sync = () => {}; });
        const client = await context.newCDPSession(page);
        for (let f = 1; f <= 100; f++) {
          await page.evaluate(() => {
            const s = window.battlebike.state;
            s.obstacles.length = 0;
            s.nextRowD = s.dist + 600;
            s.nextRampD = Math.max(s.nextRampD, s.dist + 600);
            window.__bench.step(1);
          });
          if (f === 40) await page.keyboard.press('Escape');
        }
        const shot = await client.send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: size.width, height: size.height, scale: 1 } });
        const file = path.join(o.out, `pause-${sizeName}-${n}.png`);
        fs.writeFileSync(file, Buffer.from(shot.data, 'base64'));
        console.log(file);
        await context.close();
      }
    }
  }
  await browser.close();
  server.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
