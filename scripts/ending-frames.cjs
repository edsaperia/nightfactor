#!/usr/bin/env node
/**
 * The ending (src/ending.ts), in real time, with ?ending=now: the bikes start at the ceiling, ride into hyperspace, the
 * game swipes up by itself and the rules refuse it (provedOn 'pushed' for the switch), and the ending plays. Frames
 * from the moment it starts: the world fading, the vortex brightening, full white, the white shrinking to the dot, the
 * PROVED loading screen, the hand-over and the title card with the high score reading QED. Then Play, to see the
 * score count again from 2.
 *
 *   node scripts/ending-frames.cjs [--dist DIR] [--out DIR] [--size desktop|phone]
 *
 * Prints what it saw (the loading screen's word, the high score's text, the stored proof) as JSON.
 */
'use strict';
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const { build, serve } = require('./bench.cjs');

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : fallback;
};
const SIZES = {
  desktop: { viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 },
  phone: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
};
// seconds of the ending's own clock (it runs on frames, so a slow software renderer stretches it in real time)
const AT = [0.1, 0.8, 1.2, 1.6, 2.2, 3, 4.5, 5.6, 6.5];
// then real seconds after the loading screen takes over (it draws at its own pace)
const AFTER = [0.2, 0.7, 1.3, 2.0, 3.5, 6, 9, 11, 12.5, 14];
(async () => {
  const dist = arg('dist', null) || build();
  const out = arg('out', path.join(__dirname, '..', 'frames', 'ending'));
  const size = arg('size', 'desktop');
  fs.mkdirSync(out, { recursive: true });
  const server = await serve(dist);
  const url = `http://127.0.0.1:${server.address().port}/?ending=now`;
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const context = await browser.newContext(SIZES[size]);
  const page = await context.newPage();
  const seen = { errors: [] };
  page.on('pageerror', (e) => seen.errors.push(String(e.stack || e)));
  await page.goto(url);
  // Wait for the ending to start (the HUD's ending class), up to two minutes.
  await page.waitForFunction(() => document.getElementById('hud').classList.contains('ending'), null, { timeout: 120000, polling: 50 });
  const shoot = async (name) => {
    await page.screenshot({ path: path.join(out, name), type: 'jpeg', quality: 80 });
    seen[name] = await page.evaluate(() => ({
      t: window.battlebike.ending.t,
      word: document.querySelector('#loader .word')?.textContent,
      loader: getComputedStyle(document.getElementById('loader')).display,
      score: document.querySelector('#score .n')?.textContent,
      hud: document.getElementById('hud').className,
    }));
  };
  for (let i = 0; i < AT.length; i++) {
    // (or the hand-over already done: a slow software renderer can step past a moment between two polls)
    await page.waitForFunction((t) => window.battlebike.ending.t >= t || window.battlebike.ending.mode === 'title', AT[i], { timeout: 120000, polling: 16 });
    await shoot(`${size}-${String(i).padStart(2, '0')}-end-${AT[i].toFixed(1)}s.jpg`);
  }
  await page.waitForFunction(() => window.battlebike.ending.mode === 'title', null, { timeout: 120000, polling: 16 });
  const t0 = Date.now();
  for (let i = 0; i < AFTER.length; i++) {
    const wait = t0 + AFTER[i] * 1000 - Date.now();
    if (wait > 0) await page.waitForTimeout(wait);
    await shoot(`${size}-${String(AT.length + i).padStart(2, '0')}-load-${AFTER[i].toFixed(1)}s.jpg`);
  }
  // The title card: Play, and the score counts this run again.
  await page.waitForFunction(() => getComputedStyle(document.getElementById('loader')).display === 'none', null, { timeout: 30000 });
  await page.click('#play');
  await page.waitForTimeout(2500);
  await page.screenshot({ path: path.join(out, `${size}-99-play.jpg`), type: 'jpeg', quality: 80 });
  seen.afterPlay = await page.evaluate(() => ({ score: document.querySelector('#score .n')?.textContent, hud: document.getElementById('hud').className }));
  seen.stored = await page.evaluate(() => localStorage.getItem('nightfactor.proved'));
  console.log(JSON.stringify(seen, null, 1));
  await browser.close();
  server.close();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
