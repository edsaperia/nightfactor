#!/usr/bin/env node
/**
 * Timings for the pause screen's detailed riders, in real time (not the bench's frozen clock): how long the
 * background building takes per rider and its worst single step, play frame times while it builds, and the
 * pause screen's frame times once the riders have stopped. Desktop, and a phone held upright with the CPU
 * slowed fourfold (a rough stand-in for a phone; the drawing is SwiftShader's, so absolute frame times are
 * only comparable with each other, before and after).
 *
 *   node scripts/pause-detail-perf.cjs [--dist DIR] [--score N] [--size desktop|phone|both]
 */
'use strict';
const { chromium } = require('playwright');
const path = require('path');
const { build, serve } = require('./bench.cjs');

const SIZES = { desktop: { width: 1280, height: 720, scale: 1, cpu: 1 }, phone: { width: 390, height: 844, scale: 2, cpu: 4 } };

function args() {
  const a = process.argv.slice(2);
  const o = { score: 360, size: 'both', play: 20 };
  for (let i = 0; i < a.length; i++) {
    const k = a[i];
    const v = () => a[++i];
    if (k === '--dist') o.dist = v();
    else if (k === '--score') o.score = Number(v());
    else if (k === '--size') o.size = v();
    else if (k === '--play') o.play = Number(v());
    else throw new Error(`unknown option ${k}`);
  }
  return o;
}

const sample = (seconds) => new Promise((resolve) => {
  const out = [];
  let last = performance.now();
  const end = last + seconds * 1000;
  const tick = (now) => {
    out.push(now - last);
    last = now;
    if (now < end) requestAnimationFrame(tick);
    else resolve(out);
  };
  requestAnimationFrame(tick);
});

function stats(xs) {
  const s = [...xs].sort((a, b) => a - b);
  const q = (p) => s[Math.min(s.length - 1, Math.floor(p * s.length))];
  const mean = s.reduce((a, b) => a + b, 0) / s.length;
  return `n=${s.length} mean ${mean.toFixed(1)} ms, median ${q(0.5).toFixed(1)}, p95 ${q(0.95).toFixed(1)}, worst ${s[s.length - 1].toFixed(1)}`;
}

async function main() {
  const o = args();
  const dist = path.resolve(o.dist || build());
  const server = await serve(dist);
  const port = server.address().port;
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  for (const name of o.size === 'both' ? ['desktop', 'phone'] : [o.size]) {
    const size = SIZES[name];
    const context = await browser.newContext({ viewport: { width: size.width, height: size.height }, deviceScaleFactor: size.scale });
    const page = await context.newPage();
    page.on('pageerror', (e) => console.error(`${name}: ${e}`));
    await page.addInitScript(() => { window.__noLoader = true; });
    await page.goto(`http://127.0.0.1:${port}/index.html?seed=3&skip=800&quality=3&score=${o.score}`);
    await page.waitForFunction(() => window.battlebike && window.battlebike.state, null, { timeout: 120000 });
    const client = await context.newCDPSession(page);
    if (size.cpu > 1) await client.send('Emulation.setCPUThrottlingRate', { rate: size.cpu });
    // play, the riders building in the background
    const play = await page.evaluate(sample, o.play);
    const log = await page.evaluate(() => (window.battlebike.pauseScene && window.battlebike.pauseScene.buildLog) || null);
    const built = await page.evaluate(() => { const p = window.battlebike.pauseScene; return p && p.isBuilt ? p.isBuilt(window.battlebike.state.peak) : 'n/a'; });
    console.log(`${name}: play frames while building: ${stats(play)}`);
    console.log(`${name}: built before the pause: ${built}`);
    if (log) for (const l of log) console.log(`${name}:   rider ${l.key}: ${l.ms} ms in ${l.steps} steps, worst step ${l.worstStep} ms, triangles ${l.trisBefore} -> ${l.trisAfter}${l.bodyParts ? ` (sculpted: body ${l.bodyParts.body}, gloves ${l.bodyParts.gloves}, boots ${l.bodyParts.boots})` : ''}${l.energy ? ' (energy)' : ''}`);
    const phases = await page.evaluate(() => (window.battlebike.pauseScene && window.battlebike.pauseScene.phaseWorst) || null);
    if (phases) console.log(`${name}: slowest step of each phase (ms): ${JSON.stringify(phases)}`);
    await page.keyboard.press('Escape');
    // the ride-in, then the riders standing
    const ride = await page.evaluate(sample, 3);
    const still = await page.evaluate(sample, 5);
    console.log(`${name}: pause frames during the ride-in (3 s): ${stats(ride)}`);
    console.log(`${name}: pause frames, riders posed (5 s): ${stats(still)}`);
    const st = await page.evaluate(() => window.battlebike.pauseScene && window.battlebike.pauseScene.rideState);
    console.log(`${name}: pause screen state: ${JSON.stringify(st)}`);
    await context.close();
  }
  await browser.close();
  server.close();
}

main().catch((e) => { console.error(e); process.exit(1); });
