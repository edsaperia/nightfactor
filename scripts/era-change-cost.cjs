#!/usr/bin/env node
/**
 * What a change of era costs (bikes in two dimensions, Ed, 2026-12-08, question 496), under the bench's
 * deterministic harness with the CPU slowed (Chromium only): the formation rides up to just below each era's
 * first number, waits long enough for the next era's bikes to be built ahead (View.prebuildEra), then is
 * swiped up across the boundary. For each crossing it records the JavaScript time of each frame of view.render
 * (`H.renderMs`) for 2 s before and 2 s after, the shader programs (renderer.info.programs) before and after,
 * and the draw calls and triangles of every pass in the frame before the change and once it has settled. Run
 * it on a build of main too (--dist) for the same swipes there: every era boundary is a power of ten,
 * 2ᵏ × 5ᵏ, reached from an odd number with no 5 in it, so going up no prime stays across the boundary and
 * main builds every bike of the formation on that swipe as well.
 *
 *   node scripts/era-change-cost.cjs [--dist DIR] [--throttle 4] [--out FILE] [--no-ahead]
 *
 * --no-ahead swipes across at once, before anything could be built ahead (the worst case).
 */
'use strict';
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const { build, serve, harness, instrument } = require('./bench.cjs');

function args() {
  const a = process.argv.slice(2);
  const o = { throttle: 4, out: 'era-change-cost.json' };
  for (let i = 0; i < a.length; i++) {
    const k = a[i];
    if (k === '--dist') o.dist = a[++i];
    else if (k === '--throttle') o.throttle = Number(a[++i]);
    else if (k === '--out') o.out = a[++i];
    else if (k === '--no-ahead') o.noAhead = true;
    else throw new Error(`unknown option ${k}`);
  }
  return o;
}

/** start just below each boundary: a number whose factors stay in the formation as it crosses */
const CROSSINGS = [
  // (each era two powers of ten, 2026-12-10: exo from 100, hover 10^4, phase 10^6, light 10^8, starship 10^10)
  { from: 99, to: 'exo' },
  { from: 9_999, to: 'hover' },
  { from: 999_999, to: 'phase' },
  { from: 99_999_999, to: 'light' },
  { from: 9_999_999_999, to: 'star' },
];

async function main() {
  const o = args();
  const dist = path.resolve(o.dist || build());
  const server = await serve(dist);
  const port = server.address().port;
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--disable-gpu-vsync'] });
  const results = [];
  for (const c of CROSSINGS) {
    const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const page = await context.newPage();
    page.on('pageerror', (e) => console.error(`${c.from}: ${e}`));
    await page.addInitScript(harness);
    await page.addInitScript(() => { window.__noLoader = true; });
    await page.goto(`http://127.0.0.1:${port}/index.html?seed=5&skip=600&quality=3&forks=0&palette=ink&score=${c.from}`);
    await page.waitForFunction(() => window.battlebike && window.battlebike.view);
    await page.evaluate(() => document.fonts.ready);
    await page.evaluate(instrument, false);
    const cdp = await context.newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: o.throttle });
    const frame = () => page.evaluate(() => {
      const s = window.battlebike.state;
      s.alive = true;
      s.obstacles.length = 0;
      s.nextRowD = Math.max(s.nextRowD, s.dist + 600);
      s.nextRampD = Math.max(s.nextRampD, s.dist + 600);
      // (no new forks or narrowings: one that squeezes bikes off would change the number before the swipe)
      s.nextForkD = Math.max(s.nextForkD, s.dist + 600);
      s.nextLaneD = Math.max(s.nextLaneD, s.dist + 600);
      const v = window.battlebike.view;
      const info = v.renderer.info;
      // Every pass of the frame counted (the reflection, the scene, the bloom...), not just the last.
      info.autoReset = false;
      info.reset();
      window.__bench.step(1);
      return { ms: window.__bench.renderMs, score: s.score, era: v.era ?? '', programs: info.programs.length, calls: info.render.calls, tris: info.render.triangles };
    });
    // Ride a while (the next era's bikes are built ahead in this time, unless --no-ahead).
    const settle = o.noAhead ? 20 : 120;
    let last;
    for (let f = 0; f < settle; f++) last = await frame();
    const before = [];
    for (let f = 0; f < 60; f++) before.push(await frame());
    if (before[before.length - 1].score !== c.from) {
      console.log(JSON.stringify({ from: c.from, skipped: `the number fell to ${before[before.length - 1].score} before the swipe` }));
      await context.close();
      continue;
    }
    // (A key press can go unseen under the slowed clock: press again until the number moves, up to three times.)
    const after = [];
    for (let tries = 0; tries < 3 && !after.some((x) => x.score > c.from); tries++) {
      await page.keyboard.press('ArrowUp');
      for (let f = 0; f < 40; f++) after.push(await frame());
      if (!after.some((x) => x.score > c.from)) after.length = 0;
    }
    for (let f = after.length; f < 180; f++) after.push(await frame());
    // (by the number: a build from before the eras has none)
    const crossed = after.findIndex((x) => x.score >= c.from + 1);
    const window2s = crossed >= 0 ? after.slice(crossed, crossed + 120) : [];
    const stat = (xs) => {
      const ms = xs.map((x) => x.ms).sort((a, b) => a - b);
      return { median: +ms[ms.length >> 1].toFixed(2), p95: +ms[Math.floor(ms.length * 0.95)].toFixed(2), worst: +ms[ms.length - 1].toFixed(2) };
    };
    const r = {
      from: c.from, to: c.to, crossedAtFrame: crossed, throttle: o.throttle, builtAhead: !o.noAhead,
      before: { ...stat(before), programs: before[before.length - 1].programs, calls: before[before.length - 1].calls, tris: before[before.length - 1].tris },
      after: window2s.length ? { ...stat(window2s), programs: after[after.length - 1].programs, calls: after[after.length - 1].calls, tris: after[after.length - 1].tris } : null,
      changeFrames: window2s.slice(0, 12).map((x) => +x.ms.toFixed(1)),
    };
    console.log(JSON.stringify(r));
    results.push(r);
    await context.close();
  }
  fs.writeFileSync(o.out, JSON.stringify(results, null, 1));
  await browser.close();
  server.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
