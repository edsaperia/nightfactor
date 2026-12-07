#!/usr/bin/env node
/**
 * Huge primes' colours (question 463): frames in play of formations of large primes, each its own
 * colour from the prime, in several palettes, desktop and a phone held upright, under the bench's
 * deterministic harness (as bike-ladder-frames.cjs). One run per palette keeps the road's obstacles,
 * so their numbers (holograms) and accents in huge primes' colours are seen too.
 *
 *   node scripts/huge-colour-frames.cjs [--dist DIR] [--out DIR] [--palettes ink,jade] [--numbers n,...] [--size desktop|phone]
 */
'use strict';
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const { build, serve, harness } = require('./bench.cjs');

const SIZES = { desktop: { width: 1280, height: 720, scale: 1 }, phone: { width: 390, height: 844, scale: 2 } };
/**
 * 10,007 × 10,009 × 10,037 (three 5-digit primes, hover bikes); 1,009 × 1,013 × 1,019 × 1,021 (four
 * 4-digit primes); 1,000,000,007 × 1,009 × 1,013 (a light bike between two); 7 × 101 × 10,000,000,000,037 (a starship)
 */
let NUMBERS = [1005306552331, 1063409504683, 1022117007154819, 7070000000026159];
let PALETTES = ['ink', 'jade', 'moon'];
const SHOT = 40;
/** with obstacles: ridden longer, so the road's rows come into view */
const SHOT_OBSTACLES = 150;

function args() {
  const a = process.argv.slice(2);
  const o = { out: 'huge-colour-out' };
  for (let i = 0; i < a.length; i++) {
    const k = a[i];
    if (k === '--dist') o.dist = a[++i];
    else if (k === '--out') o.out = a[++i];
    else if (k === '--numbers') NUMBERS = a[++i].split(',').map(Number);
    else if (k === '--palettes') PALETTES = a[++i].split(',');
    else if (k === '--size') o.size = a[++i];
    else throw new Error(`unknown option ${k}`);
  }
  return o;
}

async function shoot(browser, port, out, sizeName, palette, n, obstacles) {
  const size = SIZES[sizeName];
  const context = await browser.newContext({ viewport: { width: size.width, height: size.height }, deviceScaleFactor: size.scale });
  const page = await context.newPage();
  page.on('pageerror', (e) => console.error(`${palette} ${n}: ${e}`));
  await page.addInitScript(harness);
  await page.addInitScript(() => { window.__noLoader = true; });
  await page.goto(`http://127.0.0.1:${port}/index.html?seed=3&skip=600&quality=3&forks=0&palette=${palette}&score=${n}`);
  await page.waitForFunction(() => window.battlebike && window.battlebike.view);
  await page.evaluate(() => document.fonts.ready);
  await page.addStyleTag({ content: '#banner { display: none !important; }' });
  await page.evaluate(() => { window.__bench.sync = () => {}; });
  const client = await context.newCDPSession(page);
  const last = obstacles ? SHOT_OBSTACLES : SHOT;
  for (let f = 1; f <= last; f++) {
    await page.evaluate((keep) => {
      const s = window.battlebike.state;
      s.alive = true;
      if (!keep) {
        s.nextRowD = Math.max(s.nextRowD, s.dist + 600);
        s.nextRampD = Math.max(s.nextRampD, s.dist + 600);
      }
      window.__bench.step(1);
    }, obstacles);
  }
  const shot = await client.send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: size.width, height: size.height, scale: size.scale } });
  const file = path.join(out, `${sizeName}-${palette}-${n}${obstacles ? '-road' : ''}.png`);
  fs.writeFileSync(file, Buffer.from(shot.data, 'base64'));
  console.log(file);
  await context.close();
}

async function main() {
  const o = args();
  const dist = path.resolve(o.dist || build());
  fs.mkdirSync(o.out, { recursive: true });
  const server = await serve(dist);
  const port = server.address().port;
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--disable-gpu-vsync'] });
  for (const sizeName of o.size ? [o.size] : ['desktop', 'phone']) {
    for (const palette of PALETTES) {
      for (const n of NUMBERS) await shoot(browser, port, o.out, sizeName, palette, n, false);
      await shoot(browser, port, o.out, sizeName, palette, NUMBERS[0], true);
    }
  }
  await browser.close();
  server.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
