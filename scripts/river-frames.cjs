#!/usr/bin/env node
/**
 * Frames of a river crossing (?river=near) at chosen distances from its near quay, under the same
 * deterministic harness as bench.cjs: a fixed 60 Hz clock, seeded Math.random, SwiftShader.
 *
 *   node scripts/river-frames.cjs [--dist DIR] [--out DIR] [--at -200,-20,160,400] [--size desktop|phone|both]
 *                                 [--query "palette=ink&bridge=arch"] [--label NAME] [--jpeg]
 *
 * Loads `?seed=3&score=30&quality=3&river=near&<query>` (no skip, so no fork is coming), steps one frame
 * at a time and saves the first frame at which the bikes are at or past each distance from the near
 * quay (negative: before it; 320 is the far quay), as <out>/<label->size-<distance>m.png (or .jpg).
 * The bikes are kept whole (anything about to hit them is taken away just before it does), so the run
 * keeps its number and speed. Prints where each frame was taken and the kind of bridge.
 */
'use strict';
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const { build, serve, harness } = require('./bench.cjs');

const SIZES = {
  desktop: { width: 1280, height: 720, scale: 1 },
  phone: { width: 390, height: 844, scale: 2 },
};

function args() {
  const a = process.argv.slice(2);
  const o = { out: 'river-out', at: [-200, -20, 160, 400], size: 'both', label: '', query: 'palette=ink', jpeg: false };
  for (let i = 0; i < a.length; i++) {
    const k = a[i];
    const v = () => a[++i];
    if (k === '--dist') o.dist = v();
    else if (k === '--out') o.out = v();
    else if (k === '--at') o.at = v().split(',').map(Number);
    else if (k === '--size') o.size = v();
    else if (k === '--label') o.label = v();
    else if (k === '--query') o.query = v();
    else if (k === '--jpeg') o.jpeg = true;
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
    const context = await browser.newContext({ viewport: { width: size.width, height: size.height }, deviceScaleFactor: size.scale });
    const page = await context.newPage();
    page.on('pageerror', (e) => console.error(`${sizeName}: ${e}`));
    await page.addInitScript(harness);
    // The loading screen waits on frames and a worker the harness cannot hold: skip it (index.html honours this).
    await page.addInitScript(() => { window.__noLoader = true; });
    await page.goto(`http://127.0.0.1:${port}/index.html?seed=3&score=30&quality=3&river=near&${o.query}`);
    await page.waitForFunction(() => window.battlebike && window.battlebike.view, null, { timeout: 120000 });
    await page.evaluate(() => document.fonts.ready);
    await page.evaluate(() => { window.__bench.sync = () => {}; });
    const client = await context.newCDPSession(page);
    const left = [...o.at].sort((x, y) => x - y);
    for (let f = 1; f <= 3000 && left.length; f++) {
      const at = await page.evaluate(() => {
        window.__bench.step(1);
        const bb = window.battlebike;
        const s = bb.state;
        s.alive = true;
        s.obstacles = s.obstacles.filter((ob) => ob.d - s.dist > 6 || ob.d < s.dist - 2);
        const c = bb.view.riverCrossings[0];
        return c ? { d: s.dist - c.start, speed: s.speed, score: s.score } : null;
      });
      if (!at || at.d < left[0]) continue;
      const target = left.shift();
      const shot = await client.send('Page.captureScreenshot', { format: o.jpeg ? 'jpeg' : 'png', quality: o.jpeg ? 80 : undefined, clip: { x: 0, y: 0, width: size.width, height: size.height, scale: size.scale } });
      const file = path.join(o.out, `${o.label ? `${o.label}-` : ''}${sizeName}-${target}m.${o.jpeg ? 'jpg' : 'png'}`);
      fs.writeFileSync(file, Buffer.from(shot.data, 'base64'));
      console.log(`${file}  frame ${f}, ${at.d.toFixed(1)} m from the near quay, ${at.speed.toFixed(1)} m/s, on ${at.score}`);
    }
    if (left.length) console.error(`${sizeName}: never reached ${left.join(', ')} m`);
    await context.close();
  }
  await browser.close();
  server.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
