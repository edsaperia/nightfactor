#!/usr/bin/env node
/**
 * Frames of the elevated roads (flyovers), under the same deterministic harness as bench.cjs: a fixed
 * 60 Hz clock, seeded Math.random, SwiftShader.
 *
 *   node scripts/flyover-frames.cjs [--dist DIR] [--out DIR] [--query "a=b"] [--size desktop|phone|both]
 *                                   [--at 300,900] [--label NAME] [--scan N] [--jpeg]
 *
 * Loads `?seed=3&score=30&skip=800&quality=3&<query>` and steps one frame at a time, keeping the bikes
 * alive (a wipeout would change the shot). `--at` saves those frame numbers as
 * <out>/<label->size-f<frame>.png (or .jpg with --jpeg). `--scan N` instead prints, every N frames,
 * the road's level under the bikes, how high the road is, and each side road in view with its level,
 * to find the moments worth a frame.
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
  const o = { out: 'flyover-out', at: [], size: 'both', label: '', query: 'palette=ink', scan: 0, jpeg: false, frames: 3000 };
  for (let i = 0; i < a.length; i++) {
    const k = a[i];
    const v = () => a[++i];
    if (k === '--dist') o.dist = v();
    else if (k === '--out') o.out = v();
    else if (k === '--at') o.at = v().split(',').map(Number);
    else if (k === '--size') o.size = v();
    else if (k === '--label') o.label = v();
    else if (k === '--query') o.query = v();
    else if (k === '--scan') o.scan = Number(v());
    else if (k === '--frames') o.frames = Number(v());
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
  const sizes = o.scan ? ['desktop'] : o.size === 'both' ? ['desktop', 'phone'] : [o.size];
  for (const sizeName of sizes) {
    const size = SIZES[sizeName];
    const context = await browser.newContext({ viewport: { width: size.width, height: size.height }, deviceScaleFactor: size.scale });
    const page = await context.newPage();
    page.on('pageerror', (e) => console.error(`${sizeName}: ${e}`));
    await page.addInitScript(harness);
    await page.goto(`http://127.0.0.1:${port}/index.html?seed=3&score=30&skip=800&quality=3&${o.query}`);
    await ready(page);
    await page.evaluate(() => document.fonts.ready);
    await page.evaluate(() => { window.__bench.sync = () => {}; });
    const client = await context.newCDPSession(page);
    const left = [...o.at].sort((x, y) => x - y);
    const last = o.scan ? o.frames : left[left.length - 1] ?? 0;
    for (let f = 1; f <= last; f++) {
      const info = await page.evaluate((scan) => {
        window.__bench.step(1);
        const bb = window.battlebike;
        const s = bb.state;
        s.alive = true;
        if (!scan) return null;
        const seg = [...s.road].reverse().find((r) => r.d <= s.dist) ?? s.road[0];
        return {
          d: Math.round(s.dist),
          level: seg.level,
          lanes: `${seg.left}-${seg.right}`,
          up: Math.round(bb.view.elevation ?? 0),
          aux: (s.aux ?? []).map((a) => `${a.kind}@${Math.round(a.d - s.dist)} L${a.fromLevel ?? '?'}>${a.level} ${a.left}-${a.right}`).join(' | '),
          fork: s.fork ? `fork@${Math.round(s.fork.d - s.dist)}` : '',
        };
      }, o.scan > 0 && f % o.scan === 0);
      if (info) console.log(`f${f}`, JSON.stringify(info));
      if (left.length && f === left[0]) {
        left.shift();
        const shot = await client.send('Page.captureScreenshot', {
          format: o.jpeg ? 'jpeg' : 'png', quality: o.jpeg ? 72 : undefined,
          clip: { x: 0, y: 0, width: size.width, height: size.height, scale: size.scale },
        });
        const file = path.join(o.out, `${o.label ? `${o.label}-` : ''}${sizeName}-f${f}.${o.jpeg ? 'jpg' : 'png'}`);
        fs.writeFileSync(file, Buffer.from(shot.data, 'base64'));
        console.log(file);
      }
    }
    await context.close();
  }
  await browser.close();
  server.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
