#!/usr/bin/env node
/**
 * The workshop (/workshop, src/workshop.ts) checked at phone size (390 x 844, touch) and on a desktop: a siege mech
 * walking with its beacons, the same turned by a one-finger drag and zoomed by a pinch (the camera's place printed
 * before and after), a car, a bike, two comments typed, the picker (a dot on each commented model), a search, the
 * copied text (also written to copied.txt), a swipe across the panel, the comments kept over a reload; then a giant
 * mech and a stilt lander on a desktop, turned and zoomed by the mouse. Page errors are printed.
 *
 *   node scripts/workshop-frames.cjs [--dist DIR] [--out DIR]
 */
'use strict';
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const { build, serve } = require('./bench.cjs');

function args() {
  const a = process.argv.slice(2);
  const o = { out: 'frames/workshop' };
  for (let i = 0; i < a.length; i++) {
    if (a[i] === '--dist') o.dist = a[++i];
    else if (a[i] === '--out') o.out = a[++i];
    else throw new Error(`unknown option ${a[i]}`);
  }
  return o;
}

(async () => {
  const o = args();
  const dist = path.resolve(o.dist || build());
  fs.mkdirSync(o.out, { recursive: true });
  const server = await serve(dist);
  const B = `http://127.0.0.1:${server.address().port}/workshop/`;
  const out = o.out;
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const errs = [];
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, permissions: ['clipboard-read', 'clipboard-write'] });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errs.push(String(e)));
  const wait = (ms) => page.waitForTimeout(ms);
  const cdp = await ctx.newCDPSession(page);
  const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], id) => ({ x, y, id })) });
  const cam = () => page.evaluate(() => { const c = window.__workshop.camera.position; return [c.x, c.y, c.z].map((v) => +v.toFixed(2)); });

  await page.goto(`${B}?m=obstacle:war-mech-foot@titan&b=4`);
  await wait(2500);
  await page.screenshot({ path: `${out}/01-phone-siege-walker.png` });
  const before = await cam();
  await touch('touchStart', [[200, 300]]);
  for (let i = 1; i <= 10; i++) await touch('touchMove', [[200 - i * 12, 300 + i * 3]]);
  await touch('touchEnd', []);
  await wait(800);
  const turned = await cam();
  await touch('touchStart', [[170, 300], [230, 300]]);
  for (let i = 1; i <= 10; i++) await touch('touchMove', [[170 - i * 4, 300], [230 + i * 4, 300]]);
  await touch('touchEnd', []);
  await wait(800);
  console.log('camera', before, '-> one-finger drag', turned, '-> pinch', await cam());
  await page.screenshot({ path: `${out}/02-phone-siege-walker-turned-zoomed.png` });
  await page.screenshot({ path: `${out}/03-phone-siege-walker-panel.png`, fullPage: true });
  await page.goto(`${B}?m=obstacle:car@car&b=0`);
  await wait(2000);
  await page.screenshot({ path: `${out}/04-phone-car.png` });
  await page.goto(`${B}?m=bike:exo&b=8`);
  await wait(2000);
  await page.screenshot({ path: `${out}/05-phone-bike-exo-41.png` });

  await page.goto(`${B}?m=obstacle:car@car&b=0`);
  await wait(1200);
  await page.fill('#note', 'Make the headlights warmer.\nAnd a dent in the bonnet.');
  await page.locator('#note').blur();
  await page.goto(`${B}?m=obstacle:war-mech-foot@titan&b=4`);
  await wait(1500);
  await page.fill('#note', 'Beacon could spin faster.');
  await page.locator('#note').blur();
  await wait(300);
  await page.locator('#note').scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${out}/06-phone-comment.png` });
  await page.click('#openPicker');
  await wait(400);
  await page.screenshot({ path: `${out}/07-phone-picker.png` });
  await page.fill('#search', 'mech');
  await wait(300);
  await page.screenshot({ path: `${out}/08-phone-picker-search-mech.png` });
  await page.click('#closePicker');
  await page.click('#copyAll');
  await wait(500);
  await page.screenshot({ path: `${out}/09-phone-copied.png` });
  const clip = await page.evaluate(() => navigator.clipboard.readText());
  fs.writeFileSync(`${out}/copied.txt`, clip);
  console.log(`--- copied ---\n${clip}\n---`);
  await page.click('#sheetClose');
  await page.evaluate(() => window.scrollTo(0, 0));
  await wait(200);
  const y = await page.evaluate(() => document.getElementById('nav').getBoundingClientRect().top + 20);
  const name = await page.textContent('#name');
  // (two moves only: each waits for a frame, slow in software rendering, and a swipe must be quick)
  await touch('touchStart', [[330, y]]);
  await touch('touchMove', [[200, y + 2]]);
  await touch('touchMove', [[90, y + 4]]);
  await touch('touchEnd', []);
  await wait(800);
  console.log('swipe left:', name, '->', await page.textContent('#name'));
  await page.reload();
  await wait(1200);
  console.log('comments after a reload:', await page.textContent('#countAll'));
  console.log('page width (no horizontal scroll at 390):', await page.evaluate(() => document.documentElement.scrollWidth));

  const desk = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  desk.on('pageerror', (e) => errs.push(String(e)));
  await desk.goto(`${B}?m=obstacle:giant-mech-5@colossus&b=4`);
  await desk.waitForTimeout(2500);
  await desk.screenshot({ path: `${out}/10-desktop-giant-mech.png` });
  await desk.goto(`${B}?m=obstacle:stilt-lander@titan&b=0`);
  await desk.waitForTimeout(2500);
  await desk.mouse.move(500, 400);
  await desk.mouse.down();
  await desk.mouse.move(350, 380, { steps: 8 });
  await desk.mouse.up();
  await desk.mouse.wheel(0, -300);
  await desk.waitForTimeout(800);
  await desk.screenshot({ path: `${out}/11-desktop-stilt-lander-turned.png` });
  console.log('page errors:', errs.length ? errs : 'none');
  await browser.close();
  server.close();
})();
