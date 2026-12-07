#!/usr/bin/env node
/**
 * Frames of an open drawbridge approached, leapt and landed (Ed, 2026-12-07), under the bench's deterministic
 * harness (fixed 60 Hz clock, seeded Math.random, SwiftShader). Each scene loads ?river=near&bridge=drawbridge
 * (a drawbridge crossing 250 m ahead), holds the number (so the speed), fast-forwards the rules undrawn to
 * `from` metres before the near hinge, then draws every frame and saves one every `--every` frames until the
 * bikes are `to` metres past the far hinge.
 *
 *   node scripts/drawbridge-frames.cjs [--dist DIR] [--out DIR] [--only name,name] [--size desktop|phone|both] [--every N]
 *
 * Saves <out>/<size>-<scene>-<metres from the near hinge>.png and <out>/<size>-<scene>.json (heights, frame by frame).
 */
'use strict';
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const { build, serve, harness, ready } = require('./bench.cjs');

const SIZES = {
  desktop: { width: 1280, height: 720, scale: 1 },
  phone: { width: 390, height: 844, scale: 1 },
};

const SCENES = [
  { name: 'pack-44', query: 'seed=3&score=30', score: 30, from: 160, to: 40 },
  { name: 'lone-65', query: 'seed=5&score=1009', score: 1009, from: 160, to: 40 },
  { name: 'lone-65-near', query: 'seed=5&score=1009', score: 1009, from: 50, to: 30 },
  { name: 'pack-44-near', query: 'seed=3&score=30', score: 30, from: 30, to: 0 },
];

function args() {
  const a = process.argv.slice(2);
  const o = { out: 'drawbridge-out', only: null, size: 'both', every: 6 };
  for (let i = 0; i < a.length; i++) {
    const k = a[i];
    const v = () => a[++i];
    if (k === '--dist') o.dist = v();
    else if (k === '--out') o.out = v();
    else if (k === '--only') o.only = v().split(',');
    else if (k === '--size') o.size = v();
    else if (k === '--every') o.every = Number(v());
    else throw new Error(`unknown option ${k}`);
  }
  return o;
}

async function main() {
  const o = args();
  const dist = path.resolve(o.dist || build());
  fs.mkdirSync(o.out, { recursive: true });
  const server = await serve(dist);
  const port = server.address().port;
  const browser = await chromium.launch({
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--disable-gpu-vsync'],
  });
  const sizes = o.size === 'both' ? ['desktop', 'phone'] : [o.size];
  for (const sizeName of sizes) {
    const size = SIZES[sizeName];
    for (const scene of SCENES) {
      if (o.only && !o.only.includes(scene.name)) continue;
      const context = await browser.newContext({ viewport: { width: size.width, height: size.height }, deviceScaleFactor: size.scale });
      const page = await context.newPage();
      page.on('pageerror', (e) => console.error(`${scene.name}: ${e}`));
      page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') console.log(`${scene.name} console: ${m.text()}`); });
      await page.addInitScript(harness);
      await page.goto(`http://127.0.0.1:${port}/index.html?quality=3&palette=ink&river=near&bridge=drawbridge&${scene.query}`);
      await ready(page);
      await page.evaluate(() => document.fonts.ready);
      await page.evaluate(() => { window.__bench.sync = () => {}; });
      const client = await context.newCDPSession(page);
      const hold = `(s) => { s.alive = true; if (s.score !== ${scene.score}) { s.score = ${scene.score}; s.factors = window.__factors; } }`;
      // The bascule, from the rules' crossing (src/sim/crossings.ts: leaves 32 m at 15 degrees, a 56 m gap, mid-crossing).
      const span = await page.evaluate(([holdSrc, from]) => {
        window.__factors = window.battlebike.state.factors.map((b) => ({ ...b }));
        const c = window.battlebike.state.crossings.find((x) => x.kind === 'drawbridge');
        if (!c) return null;
        const run = 32 * Math.cos((15 * Math.PI) / 180);
        const mid = (c.start + c.end) / 2;
        const b = { nearHinge: mid - 28 - run, nearTip: mid - 28, farTip: mid + 28, farHinge: mid + 28 + run };
        const hold = eval(holdSrc);
        const bb = window.battlebike;
        while (bb.state.dist < b.nearHinge - from - 30) bb.advance(1, hold);
        return b;
      }, [hold, scene.from]);
      if (!span) { console.log(`${scene.name}: no drawbridge`); await context.close(); continue; }
      const log = [];
      let n = 0;
      for (let f = 1; f <= 60 * 20; f++) {
        const row = await page.evaluate((holdSrc) => {
          const bb = window.battlebike;
          eval(holdSrc)(bb.state);
          window.__bench.step(1);
          const s = bb.state;
          return { dist: s.dist, speed: s.speed, score: s.score, obstacles: s.obstacles.length, cam: bb.camera };
        }, hold);
        const x = row.dist - span.nearHinge;
        log.push({ frame: f, x: +x.toFixed(2), speed: +row.speed.toFixed(1), score: row.score });
        if (x > -scene.from && f % o.every === 0) {
          const shot = await client.send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: size.width, height: size.height, scale: 1 } });
          const name = `${sizeName}-${scene.name}-${String(n++).padStart(2, '0')}-${x < 0 ? 'm' : 'p'}${Math.abs(Math.round(x))}.png`;
          fs.writeFileSync(path.join(o.out, name), Buffer.from(shot.data, 'base64'));
        }
        if (row.dist > span.farHinge + scene.to) break;
      }
      fs.writeFileSync(path.join(o.out, `${sizeName}-${scene.name}.json`), JSON.stringify({ span, log }, null, 1));
      console.log(`${sizeName} ${scene.name}: ${n} frames`);
      await context.close();
    }
  }
  await browser.close();
  server.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
