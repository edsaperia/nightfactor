#!/usr/bin/env node
/**
 * Frames of the approach to a broken deck (?drop=near) at chosen distances from its edge, under the
 * same deterministic harness as bench.cjs: a fixed 60 Hz clock, seeded Math.random, SwiftShader.
 *
 *   node scripts/drop-frames.cjs [--dist DIR] [--out DIR] [--at 250,200,130] [--size desktop|phone|both] [--label NAME]
 *
 * Loads `?seed=3&score=30&skip=800&quality=3&drop=near&palette=ink`, steps one frame at a time and
 * saves the first frame at which the drop's earliest edge is no further than each distance, as
 * <out>/<label->size-<distance>m.png. It prints the distance each frame was actually taken at.
 */
'use strict';
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const { build, serve, harness, ready } = require('./bench.cjs');

const SIZES = {
  desktop: { width: 1280, height: 720, scale: 1 },
  phone: { width: 390, height: 844, scale: 2 },
};

function args() {
  const a = process.argv.slice(2);
  const o = { out: 'drop-out', at: [250, 200, 130], size: 'both', label: '', query: 'drop=near&palette=ink' };
  for (let i = 0; i < a.length; i++) {
    const k = a[i];
    const v = () => a[++i];
    if (k === '--dist') o.dist = v();
    else if (k === '--out') o.out = v();
    else if (k === '--at') o.at = v().split(',').map(Number);
    else if (k === '--size') o.size = v();
    else if (k === '--label') o.label = v();
    else if (k === '--query') o.query = v();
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
    await page.goto(`http://127.0.0.1:${port}/index.html?seed=3&score=30&skip=800&quality=3&${o.query}`);
    // The loading screen waits a frame before the game starts, and the harness holds frames until stepped.
      await ready(page);
    await page.evaluate(() => document.fonts.ready);
    await page.evaluate(() => { window.__bench.sync = () => {}; });
    const client = await context.newCDPSession(page);
    const left = [...o.at].sort((x, y) => y - x);
    for (let f = 1; f <= 1200 && left.length; f++) {
      // How far the earliest edge of the drop in view is, once it is decided (null until then).
      const ahead = await page.evaluate(() => {
        window.__bench.step(1);
        const bb = window.battlebike;
        const s = bb.state;
        s.alive = true;
        let best = null;
        for (const p of bb.view.drops.values()) if (p.edge > s.dist && (best === null || p.edge < best)) best = p.edge;
        return best === null ? null : best - s.dist;
      });
      if (ahead === null || ahead > left[0]) continue;
      const target = left.shift();
      const shot = await client.send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: size.width, height: size.height, scale: size.scale } });
      const file = path.join(o.out, `${o.label ? `${o.label}-` : ''}${sizeName}-${target}m.png`);
      fs.writeFileSync(file, Buffer.from(shot.data, 'base64'));
      console.log(`${file}  frame ${f}, edge ${ahead.toFixed(1)} m ahead`);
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
