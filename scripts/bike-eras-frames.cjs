#!/usr/bin/env node
/**
 * Bikes in two dimensions (Ed, 2026-12-08, question 496: the prime sets the size, the number the era):
 * the sizes × eras sheet (garage.html?eras, from three-quarters behind and from the side), the build
 * times, draw calls and triangles per era and family (garage.html?eras&measure), and frames in play
 * under the bench's deterministic harness:
 *
 * - a formation crossing an era boundary: 99 (3² × 11, today's bikes) swiped up to 100 (2² × 5², the
 *   exo era; the eras are two powers of ten each since 2026-12-10), a frame every 0.05 s through the change,
 *   then swiped back down to 99 (it stays exo: the hysteresis: it goes back to today's bikes only below 90,
 *   which test/bikeLadder.test.ts checks);
 * - a pack of 2s against a lone big prime at the same number: 1,024 (2¹⁰) and 1,031 (a prime), exo bikes, and
 *   2³⁰ and 1,000,000,007 (light bikes, in the city: hyperspace begins at a trillion);
 *
 * on desktop (1280 × 720) and a phone held upright (390 × 844), as JPEG to keep them small.
 *
 *   node scripts/bike-eras-frames.cjs [--dist DIR] [--out DIR] [--skip-sheet] [--skip-play] [--size desktop|phone]
 */
'use strict';
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const { build, serve, harness } = require('./bench.cjs');

const SIZES = { desktop: { width: 1280, height: 720, scale: 1 }, phone: { width: 390, height: 844, scale: 2 } };

function args() {
  const a = process.argv.slice(2);
  const o = { out: 'eras-out' };
  for (let i = 0; i < a.length; i++) {
    const k = a[i];
    if (k === '--dist') o.dist = a[++i];
    else if (k === '--out') o.out = a[++i];
    else if (k === '--skip-sheet') o.skipSheet = true;
    else if (k === '--skip-play') o.skipPlay = true;
    else if (k === '--size') o.size = a[++i];
    else throw new Error(`unknown option ${k}`);
  }
  return o;
}

async function ride(browser, port, size, number, out, name, plan) {
  const context = await browser.newContext({ viewport: { width: size.width, height: size.height }, deviceScaleFactor: size.scale });
  const page = await context.newPage();
  page.on('pageerror', (e) => console.error(`${name}: ${e}`));
  await page.addInitScript(harness);
  await page.addInitScript(() => { window.__noLoader = true; });
  await page.goto(`http://127.0.0.1:${port}/index.html?seed=3&skip=600&quality=3&forks=0&palette=ink&score=${number}`);
  await page.waitForFunction(() => window.battlebike && window.battlebike.view);
  await page.evaluate(() => document.fonts.ready);
  await page.addStyleTag({ content: '#banner { display: none !important; }' });
  await page.evaluate(() => { window.__bench.sync = () => {}; });
  const client = await context.newCDPSession(page);
  const files = [];
  const last = Math.max(...Object.keys(plan).map(Number));
  for (let f = 1; f <= last; f++) {
    await page.evaluate(() => {
      const s = window.battlebike.state;
      s.alive = true;
      s.obstacles.length = 0;
      s.nextRowD = Math.max(s.nextRowD, s.dist + 600);
      s.nextRampD = Math.max(s.nextRampD, s.dist + 600);
      window.__bench.step(1);
    });
    const at = plan[f];
    if (!at) continue;
    if (at.key) await page.keyboard.press(at.key);
    if (at.shot) {
      const shot = await client.send('Page.captureScreenshot', { format: 'jpeg', quality: 78, clip: { x: 0, y: 0, width: size.width, height: size.height, scale: 1 } });
      const info = await page.evaluate(() => ({ score: window.battlebike.state.score, era: window.battlebike.view.era }));
      const file = path.join(out, `${name}-f${String(f).padStart(3, '0')}-${info.score}-${info.era}.jpg`);
      fs.writeFileSync(file, Buffer.from(shot.data, 'base64'));
      files.push(file);
      console.log(file);
    }
  }
  await context.close();
  return files;
}

async function main() {
  const o = args();
  const dist = path.resolve(o.dist || build());
  fs.mkdirSync(o.out, { recursive: true });
  const server = await serve(dist);
  const port = server.address().port;
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--disable-gpu-vsync'] });
  if (!o.skipSheet) {
    for (const [name, q] of [['grid', ''], ['grid-side', '&side'], ['grid-enemy', '&enemy']]) {
      const page = await browser.newPage({ viewport: { width: 1600, height: 1200 }, deviceScaleFactor: 1 });
      page.on('pageerror', (e) => console.error(`${name}: ${e}`));
      await page.goto(`http://127.0.0.1:${port}/garage.html?eras&palette=ink${q}`, { waitUntil: 'commit', timeout: 120000 });
      await page.waitForTimeout(9000);
      const file = path.join(o.out, `sheet-${name}.jpg`);
      await page.screenshot({ path: file, type: 'jpeg', quality: 82 });
      console.log(file);
      await page.close();
    }
    const page = await browser.newPage({ viewport: { width: 900, height: 700 } });
    page.on('pageerror', (e) => console.error(`measure: ${e}`));
    await page.goto(`http://127.0.0.1:${port}/garage.html?eras&measure`, { waitUntil: 'commit' });
    await page.waitForFunction(() => window.__eras, null, { timeout: 600000 });
    const result = await page.evaluate(() => window.__eras);
    fs.writeFileSync(path.join(o.out, 'measure.json'), JSON.stringify(result, null, 1));
    console.log(JSON.stringify(result));
    await page.close();
  }
  if (!o.skipPlay) {
    for (const sizeName of o.size ? [o.size] : ['desktop', 'phone']) {
      const size = SIZES[sizeName];
      // Across the boundary: up at frame 40, a frame every 3 (0.05 s) from the swipe through the change; back down at 160.
      const cross = { 38: { shot: true }, 40: { key: 'ArrowUp' } };
      for (let f = 42; f <= 84; f += 3) cross[f] = { shot: true };
      cross[160] = { key: 'ArrowDown' };
      cross[220] = { shot: true };
      await ride(browser, port, size, 99, o.out, `${sizeName}-cross`, cross);
      for (const n of [1024, 1031, 1073741824, 1000000007]) await ride(browser, port, size, n, o.out, `${sizeName}-same`, { 60: { shot: true } });
    }
  }
  await browser.close();
  server.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
