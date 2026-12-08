#!/usr/bin/env node
/**
 * The loading screen (ζ(½ + it) looping through the origin), in real time: frames from the first paint to
 * the hand-over (the city fading in behind the curve, the curve fading away, the title card), the time to
 * first paint, and when each step came, on a fast connection and a throttled one (Chromium's network and
 * CPU throttling).
 *
 *   node scripts/loader-frames.cjs [--dist DIR] [--out DIR] [--query 'seed=3']
 *
 * Prints a JSON summary: the timings of real loads (ms in page time: ready, city starting to show, title card
 * starting to fade in, screen put away), then clean strips of the curve alone, the game held back and the
 * hand-over asked for by hand: early (<out>/fast-<size>-NN.jpg) and late (slow-…, its tail of a few loops
 * fading); then the real hand-over to the title card, a frame every 250 ms (handover-<size>-NN.jpg).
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
      const ready = l.ready;
      l.ready = (q) => { window.__marks.push(['ready', performance.now()]); ready(q); };
      const seen = {};
      const look = () => {
        const el = document.getElementById('loader');
        const now = performance.now();
        const note = (name, yes) => { if (yes && !seen[name]) { seen[name] = true; window.__marks.push([name, now]); } };
        note('city', el.classList.contains('city'));
        note('handover', el.classList.contains('gone'));
        note('end', el.style.display === 'none');
        if (!seen.end) requestAnimationFrame(look);
      };
      look();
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
  await page.evaluate(() => window.nfLoad.probe());
  await page.waitForTimeout(100);
  const result = await page.evaluate(() => ({
    firstPaint: performance.getEntriesByType('paint').map((p) => [p.name, Math.round(p.startTime)]),
    marks: window.__marks.map(([s, t]) => [s, Math.round(t)]),
    problem: document.getElementById('problem').textContent,
  }));
  await context.close();
  return { size, net, wall: Date.now() - start, frames: frames.length, ...result };
}

// A clean strip of the curve alone: the game's scripts are held back and "ready" is given by hand at
// readyAt ms, so each frame is taken without the game's start-up slowing the screenshots.
async function strip(browser, url, size, out, name, readyAt, every, query = '') {
  const context = await browser.newContext(SIZES[size]);
  const page = await context.newPage();
  await page.route('**/assets/*.js', (route) => route.abort());
  await page.route('**/src/**', (route) => route.abort());
  await page.goto(url + query);
  const t0 = Date.now();
  let readied = false;
  for (let i = 0; i < 60; i++) {
    while (Date.now() - t0 < i * every) await page.waitForTimeout(10);
    if (!readied && Date.now() - t0 >= readyAt) {
      readied = true;
      await page.evaluate(() => { window.nfLoad.ready(false); window.nfLoad.city(); });
    }
    await page.screenshot({ path: path.join(out, `${name}-${size}-${String(i).padStart(2, '0')}.jpg`), type: 'jpeg', quality: 55 });
    const done = await page.evaluate(() => getComputedStyle(document.getElementById('loader')).display === 'none');
    if (done) break;
  }
  await page.evaluate(() => window.nfLoad.probe());
  await page.waitForTimeout(100);
  const probe = await page.evaluate(() => window.nfLoadProbe);
  await context.close();
  return { name, size, readyAt, cityAt: probe && probe.cityAt, tailFrom: probe && probe.tailFrom, t: probe && probe.t };
}

// The hand-over for real: a frame every 250 ms from the game's ready until the screen has gone, and one after.
async function handover(browser, url, size, out) {
  const real = await browser.newContext(SIZES[size]);
  const p2 = await real.newPage();
  await p2.addInitScript(() => {
    const watch = () => {
      const l = window.nfLoad;
      if (!l) return requestAnimationFrame(watch);
      const ready = l.ready;
      l.ready = (q) => { window.__ready = true; ready(q); };
    };
    watch();
  });
  await p2.goto(url);
  await p2.waitForFunction(() => window.__ready, null, { timeout: 60000 });
  for (let i = 0; i < 40; i++) {
    await p2.screenshot({ path: path.join(out, `handover-${size}-${String(i).padStart(2, '0')}.jpg`), type: 'jpeg', quality: 55 });
    if (await p2.evaluate(() => document.getElementById('loader').style.display === 'none')) break;
    await p2.waitForTimeout(250);
  }
  await p2.waitForTimeout(800);
  await p2.screenshot({ path: path.join(out, `handover-${size}-title.jpg`), type: 'jpeg', quality: 55 });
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
  if (arg('strip', 'yes') === 'yes') {
    for (const size of ['desktop', 'phone']) {
      results.push(await strip(browser, url, size, out, 'fast', 800, 200));
      results.push(await strip(browser, url, size, out, 'slow', 9000, 600));
      await handover(browser, url, size, out);
    }
  }
  await browser.close();
  server.close();
  console.log(JSON.stringify(results, null, 1));
}
main().catch((e) => { console.error(e); process.exit(1); });
