#!/usr/bin/env node
/**
 * The loading screen (ζ(½ + it) drawing itself until the first zero), in real time: frames from the
 * first paint to the handover, the time to first paint, and how long the screen shows, on a fast
 * connection and a throttled one (Chromium's network and CPU throttling).
 *
 *   node scripts/loader-frames.cjs [--dist DIR] [--out DIR] [--query 'seed=3']
 *
 * Saves <out>/<size>-<network>-NN.jpg and prints a JSON summary of the timings. Then a clean strip of
 * the curve alone (<out>/strip-<size>-NN.jpg): the game's scripts are held back and its milestones
 * given by hand, so each frame is taken without the game's start-up slowing the screenshots, then the
 * real page is loaded for the handover to the title card (<out>/strip-<size>-title.jpg).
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
// "Fast": no throttling. "Slow": about a slow 4G line (1.6 Mbit/s down, 150 ms round trip) and a CPU four times slower.
const NETWORKS = {
  fast: null,
  slow: { latency: 150, downloadThroughput: (1.6e6 / 8) | 0, uploadThroughput: (750e3 / 8) | 0, cpu: 4 },
};

async function run(browser, url, size, net, out, shots) {
  const context = await browser.newContext(SIZES[size]);
  const page = await context.newPage();
  page.on('pageerror', (e) => console.error('pageerror', size, net, e.stack));
  const cdp = await context.newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
  const n = NETWORKS[net];
  if (n) {
    await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: n.latency, downloadThroughput: n.downloadThroughput, uploadThroughput: n.uploadThroughput });
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: n.cpu });
  }
  // Log the moments the loading screen goes through, in page time.
  await page.addInitScript(() => {
    window.__marks = [];
    const watch = () => {
      const l = window.nfLoad;
      if (!l) return requestAnimationFrame(watch);
      const step = l.step, ready = l.ready;
      l.step = (s) => { window.__marks.push([s, performance.now()]); step(s); };
      l.ready = (q) => { window.__marks.push(['ready', performance.now()]); ready(q); };
      const gone = () => {
        const el = document.getElementById('loader');
        if (el && el.classList.contains('gone')) window.__marks.push(['handover', performance.now()]);
        else requestAnimationFrame(gone);
      };
      gone();
    };
    watch();
  });
  const start = Date.now();
  await page.goto(url, { waitUntil: 'commit' });
  const frames = [];
  if (shots) {
    // A frame about every 250 ms until the loader has gone (and one after).
    for (let i = 0; i < 80; i++) {
      const file = path.join(out, `${size}-${net}-${String(i).padStart(2, '0')}.jpg`);
      await page.screenshot({ path: file, type: 'jpeg', quality: 60 }).catch(() => {});
      frames.push(file);
      const gone = await page.evaluate(() => (window.__marks || []).some((m) => m[0] === 'handover')).catch(() => false);
      if (gone) {
        await page.waitForTimeout(900);
        const f = path.join(out, `${size}-${net}-${String(i + 1).padStart(2, '0')}.jpg`);
        await page.screenshot({ path: f, type: 'jpeg', quality: 60 });
        frames.push(f);
        break;
      }
      await page.waitForTimeout(200);
    }
  } else {
    await page.waitForFunction(() => (window.__marks || []).some((m) => m[0] === 'handover'), null, { timeout: 120000 });
  }
  const result = await page.evaluate(() => ({
    firstPaint: performance.getEntriesByType('paint').map((p) => [p.name, Math.round(p.startTime)]),
    marks: window.__marks.map(([s, t]) => [s, Math.round(t)]),
    problem: document.getElementById('problem').textContent,
  }));
  await context.close();
  return { size, net, wall: Date.now() - start, frames: frames.length, ...result };
}

async function strip(browser, url, size, out) {
  const context = await browser.newContext(SIZES[size]);
  const page = await context.newPage();
  await page.route('**/assets/*.js', (route) => route.abort());
  await page.route('**/src/**', (route) => route.abort());
  await page.goto(url);
  const plan = [[300, 'download'], [700, 'modules'], [1000, 'city'], [1300, 'frame'], [1500, 'ready']];
  const t0 = Date.now();
  let shot = 0;
  for (let i = 0; i < 16; i++) {
    const at = i * 220;
    while (Date.now() - t0 < at) await page.waitForTimeout(10);
    for (const [when, stage] of plan) {
      if (when <= at && !plan[stage]) {
        plan[stage] = true;
        await page.evaluate((s) => (s === 'ready' ? window.nfLoad.ready(false) : window.nfLoad.step(s)), stage);
      }
    }
    await page.screenshot({ path: path.join(out, `strip-${size}-${String(shot++).padStart(2, '0')}.jpg`), type: 'jpeg', quality: 55 });
  }
  await context.close();
  // The handover, for real: the title card as the loading screen fades and after.
  const real = await browser.newContext(SIZES[size]);
  const p2 = await real.newPage();
  await p2.goto(url);
  await p2.waitForFunction(() => document.getElementById('loader').classList.contains('gone'), null, { timeout: 60000 });
  await p2.waitForTimeout(250);
  await p2.screenshot({ path: path.join(out, `strip-${size}-fade.jpg`), type: 'jpeg', quality: 55 });
  await p2.waitForTimeout(1200);
  await p2.screenshot({ path: path.join(out, `strip-${size}-title.jpg`), type: 'jpeg', quality: 55 });
  await real.close();
}

async function main() {
  const dist = arg('dist', null) || build();
  const out = arg('out', path.join(__dirname, '..', 'frames', 'loading-screen'));
  fs.mkdirSync(out, { recursive: true });
  const server = await serve(path.resolve(dist));
  const url = `http://127.0.0.1:${server.address().port}/?${arg('query', '')}`;
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const results = [];
  if (arg('timing', 'yes') === 'yes') for (const size of ['desktop', 'phone']) for (const net of ['fast', 'slow']) results.push(await run(browser, url, size, net, out, arg('shots', 'no') === 'yes'));
  if (arg('strip', 'yes') === 'yes') for (const size of ['desktop', 'phone']) await strip(browser, url, size, out);
  await browser.close();
  server.close();
  console.log(JSON.stringify(results, null, 1));
}
main().catch((e) => { console.error(e); process.exit(1); });
