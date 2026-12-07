#!/usr/bin/env node
/**
 * Frames of the far city as towers come into view (src/render/city.ts), under the same deterministic
 * harness as bench.cjs: a fixed 60 Hz clock, seeded Math.random, SwiftShader. For each palette and size it
 * rides the same stretch twice, with the towers coming out of the mist (the default) and growing out of the
 * ground the old way (?cityfade=0), and saves a strip of consecutive frames 0.1 s apart, plus a crop of the
 * band where towers appear, zoomed.
 *
 *   node scripts/city-fade-frames.cjs [--dist DIR] [--out DIR] [--only ink,dusk] [--size desktop|phone|both]
 *     [--frames 8] [--every 6] [--start 60] [--speed 60]
 *
 * Saves <out>/<size>-<palette>-<mode>-f<frame>.png, <out>/<size>-<palette>-<mode>-crop-f<frame>.png, and
 * strips <out>/strip-<size>-<palette>-<mode>.png and crop strips (montage, from ImageMagick, if installed).
 */
'use strict';
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { build, serve, harness, ready } = require('./bench.cjs');

const SIZES = {
  desktop: { width: 1280, height: 720, scale: 1 },
  phone: { width: 390, height: 844, scale: 2 },
};

/** palette (and so its sky); a held drift between two as well */
const PALETTES = [
  { name: 'ink', query: 'palette=ink' },
  { name: 'dusk', query: 'palette=dusk' },
  { name: 'moon', query: 'palette=moon' },
  { name: 'lantern', query: 'palette=lantern' },
  { name: 'acid', query: 'palette=acid' },
  { name: 'steel', query: 'palette=steel' },
  { name: 'jade', query: 'palette=jade' },
  { name: 'drift', query: 'blend=dusk,moon,0.5' },
];
const MODES = [
  { name: 'mist', query: '' },
  { name: 'grow', query: '&cityfade=0' },
];

function args() {
  const a = process.argv.slice(2);
  const o = { out: 'city-fade-out', only: null, size: 'both', frames: 8, every: 6, start: 60, speed: 60, skip: 2000, extra: '' };
  for (let i = 0; i < a.length; i++) {
    const k = a[i];
    const v = () => a[++i];
    if (k === '--dist') o.dist = v();
    else if (k === '--out') o.out = v();
    else if (k === '--only') o.only = v().split(',');
    else if (k === '--size') o.size = v();
    else if (k === '--frames') o.frames = Number(v());
    else if (k === '--every') o.every = Number(v());
    else if (k === '--start') o.start = Number(v());
    else if (k === '--speed') o.speed = Number(v());
    else if (k === '--skip') o.skip = Number(v());
    else if (k === '--query') o.extra = v();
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
  const shots = Array.from({ length: o.frames }, (_, i) => o.start + i * o.every);
  for (const sizeName of sizes) {
    const size = SIZES[sizeName];
    // The band where towers appear: the middle of the frame, a little above the horizon.
    const crop = sizeName === 'desktop'
      ? { x: 440, y: 120, width: 400, height: 220 }
      : { x: 0, y: 200, width: 390, height: 260 };
    for (const pal of PALETTES) {
      if (o.only && !o.only.includes(pal.name)) continue;
      for (const mode of MODES) {
        const context = await browser.newContext({ viewport: { width: size.width, height: size.height }, deviceScaleFactor: size.scale });
        const page = await context.newPage();
        page.on('pageerror', (e) => console.error(`${pal.name}: ${e}`));
        await page.addInitScript(harness);
        await page.goto(`http://127.0.0.1:${port}/index.html?seed=3&skip=${o.skip}&quality=3&score=30&${pal.query}${mode.query}${o.extra}`);
        await ready(page);
        await page.evaluate(() => document.fonts.ready);
        await page.evaluate(() => {
          window.__bench.sync = () => {};
        });
        const client = await context.newCDPSession(page);
        const files = [];
        const crops = [];
        for (let f = 1; f <= shots[shots.length - 1]; f++) {
          await page.evaluate(({ speed }) => {
            const s = window.battlebike.state;
            for (let i = s.obstacles.length - 1; i >= 0; i--) s.obstacles.splice(i, 1);
            s.nextRowD = s.dist + 600;
            s.nextForkD = Math.max(s.nextForkD, s.dist + 600);
            s.nextRampD = Math.max(s.nextRampD, s.dist + 600);
            s.speed = speed;
            window.__bench.step(1);
          }, { speed: o.speed });
          if (!shots.includes(f)) continue;
          const base = `${sizeName}-${pal.name}-${mode.name}-f${f}`;
          const full = await client.send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: size.width, height: size.height, scale: size.scale } });
          const file = path.join(o.out, `${base}.png`);
          fs.writeFileSync(file, Buffer.from(full.data, 'base64'));
          files.push(file);
          const zoom = await client.send('Page.captureScreenshot', { format: 'png', clip: { ...crop, scale: size.scale * 2 } });
          const cfile = path.join(o.out, `${base}-crop.png`);
          fs.writeFileSync(cfile, Buffer.from(zoom.data, 'base64'));
          crops.push(cfile);
          console.log(file);
        }
        await context.close();
        try {
          const tag = `${sizeName}-${pal.name}-${mode.name}`;
          const tile = sizeName === 'desktop' ? `${Math.min(4, files.length)}x` : `${files.length}x1`;
          execFileSync('montage', [...files, '-tile', tile, '-geometry', sizeName === 'desktop' ? '640x360+2+2' : '195x422+2+2', path.join(o.out, `strip-${tag}.jpg`)]);
          execFileSync('montage', [...crops, '-tile', `${Math.min(4, crops.length)}x`, '-geometry', '+2+2', path.join(o.out, `crop-${tag}.jpg`)]);
        } catch (e) {
          console.error(`montage: ${e.message}`);
        }
      }
    }
  }
  await browser.close();
  server.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
