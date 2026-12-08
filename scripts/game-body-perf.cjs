#!/usr/bin/env node
/**
 * Timings for the sculpted bodies in play (src/render/gameBodies.ts), in real time: play frame times while
 * the number changes every 1.5 s (each change a change of machine, when bodies are sculpted and put on),
 * the bodies' build steps, and the renderer's shader programs before and after. Desktop, and a phone held
 * upright with the CPU slowed fourfold. Run with --off for the same with ?bodies=0. (SwiftShader draws:
 * absolute frame times are only comparable with each other.)
 *
 *   node scripts/game-body-perf.cjs [--dist DIR] [--size desktop|phone|both] [--off] [--seconds N]
 */
'use strict';
const { chromium } = require('playwright');
const path = require('path');
const { build, serve } = require('./bench.cjs');

const SIZES = { desktop: { width: 1280, height: 720, scale: 1, cpu: 1 }, phone: { width: 390, height: 844, scale: 2, cpu: 4 } };

function args() {
  const a = process.argv.slice(2);
  const o = { size: 'both', off: false, seconds: 24 };
  for (let i = 0; i < a.length; i++) {
    const k = a[i];
    const v = () => a[++i];
    if (k === '--dist') o.dist = v();
    else if (k === '--size') o.size = v();
    else if (k === '--off') o.off = true;
    else if (k === '--seconds') o.seconds = Number(v());
    else throw new Error(`unknown option ${k}`);
  }
  return o;
}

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
    await page.goto(`http://127.0.0.1:${port}/index.html?seed=3&skip=800&quality=3&score=6${o.off ? '&bodies=0' : ''}`);
    await page.waitForFunction(() => window.battlebike && window.battlebike.state, null, { timeout: 120000 });
    const client = await context.newCDPSession(page);
    if (size.cpu > 1) await client.send('Emulation.setCPUThrottlingRate', { rate: size.cpu });
    // settle past the warm-up
    await page.waitForTimeout(3000);
    const programsBefore = await page.evaluate(() => window.battlebike.renderer.info.programs.length);
    // play: the number up and down every 1.5 s, frame times sampled meanwhile
    const frames = page.evaluate((seconds) => new Promise((resolve) => {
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
    }), o.seconds);
    const keys = ['ArrowUp', 'ArrowUp', 'ArrowDown', 'ArrowUp', 'ArrowDown', 'ArrowDown'];
    for (let i = 0; i < Math.floor(o.seconds / 1.5); i++) {
      await page.waitForTimeout(1500);
      await page.keyboard.press(keys[i % keys.length]);
      await page.evaluate(() => { const s = window.battlebike.state; s.alive = true; s.obstacles.length = 0; });
    }
    const times = await frames;
    const after = await page.evaluate(() => ({ programs: window.battlebike.renderer.info.programs.length, bodies: window.battlebike.gameBodies }));
    console.log(`${name}${o.off ? ' (bodies off)' : ''}: play frames: ${stats(times)}`);
    console.log(`${name}: shader programs ${programsBefore} before play, ${after.programs} after`);
    console.log(`${name}: bodies: ${JSON.stringify(after.bodies)}`);
    await context.close();
  }
  await browser.close();
  server.close();
}

main().catch((e) => { console.error(e); process.exit(1); });
