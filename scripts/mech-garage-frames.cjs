#!/usr/bin/env node
/**
 * The heavy mechs moving in the garage (garage.html?catalogue&page=mechs), close up: the motion's clock is set to
 * chosen times (seconds) and each is shot, so a strip shows the steps, arms and heads over a few seconds.
 *
 *   node scripts/mech-garage-frames.cjs [--dist DIR] [--out DIR] [--query "face=toward&only=4"] [--times 0,0.5,1]
 */
'use strict';
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const { build, serve } = require('./bench.cjs');

function args() {
  const a = process.argv.slice(2);
  const o = { out: 'frames/mech-garage', query: 'face=toward', times: [0, 0.6, 1.2, 1.8, 2.4, 3.0], name: 'garage' };
  for (let i = 0; i < a.length; i++) {
    const k = a[i];
    const v = () => a[++i];
    if (k === '--dist') o.dist = v();
    else if (k === '--out') o.out = v();
    else if (k === '--query') o.query = v();
    else if (k === '--name') o.name = v();
    else if (k === '--times') o.times = v().split(',').map(Number);
    else throw new Error(`unknown option ${k}`);
  }
  return o;
}

(async () => {
  const o = args();
  const dist = path.resolve(o.dist || build());
  fs.mkdirSync(o.out, { recursive: true });
  const server = await serve(dist);
  const port = server.address().port;
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.on('pageerror', (e) => console.error(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') console.error(m.text()); });
  await page.goto(`http://127.0.0.1:${port}/garage.html?catalogue&page=mechs&${o.query}`);
  await page.waitForFunction(() => window.garageObstacles, null, { timeout: 120000 });
  await page.waitForTimeout(4000);
  // Hold the clock: after every frame it is set back to the time asked, so the next frame draws it (plus one frame's dt).
  await page.evaluate(() => {
    window.__holdT = 0;
    const hold = () => { window.garageObstacles.time.value = window.__holdT; requestAnimationFrame(hold); };
    requestAnimationFrame(hold);
  });
  for (const t of o.times) {
    await page.evaluate((t) => { window.__holdT = t; }, t);
    await page.waitForTimeout(500);
    const file = path.join(o.out, `${o.name}-t${t.toFixed(1)}.png`);
    await page.screenshot({ path: file });
    console.log(file);
  }
  await browser.close();
  server.close();
})().catch((e) => { console.error(e); process.exit(1); });
