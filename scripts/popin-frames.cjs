#!/usr/bin/env node
/**
 * Frames of roadside and overhead things coming into view (lamps, gantries, footbridges, the other levels'
 * roads and decks), under the same deterministic harness as bench.cjs: a fixed 60 Hz clock, seeded
 * Math.random, SwiftShader. Either replays a run (`--replay CODE`, with `replaylead` seconds of it played
 * on screen before its pause) or rides from an address (`--query`), and saves consecutive frames.
 *
 *   node scripts/popin-frames.cjs [--dist DIR] [--out DIR] [--label NAME] [--size phone|desktop]
 *     [--replay CODE --lead 8] [--query "seed=3&score=30&skip=800&palette=ink"]
 *     [--start 0] [--frames 40] [--every 6] [--crop x,y,w,h] [--report] [--clear]
 *
 * Saves <out>/<label>-f<frame>.png (and -crop- frames with --crop, in page pixels) and, with ImageMagick,
 * strips <out>/<label>-strip.png. `--report` prints, per frame, the distance and what stands ahead: each
 * lamp, gantry and footbridge, and each side road, with its distance and depth from the camera. `--clear`
 * takes away whatever comes within 60 m ahead every 0.1 s, so no wipeout changes where the run goes.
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

function args() {
  const a = process.argv.slice(2);
  const o = { out: 'popin-out', label: 'run', size: 'phone', lead: 8, start: 0, frames: 40, every: 6, query: '', report: false };
  for (let i = 0; i < a.length; i++) {
    const k = a[i];
    const v = () => a[++i];
    if (k === '--dist') o.dist = v();
    else if (k === '--out') o.out = v();
    else if (k === '--label') o.label = v();
    else if (k === '--size') o.size = v();
    else if (k === '--replay') o.replay = v();
    else if (k === '--lead') o.lead = Number(v());
    else if (k === '--query') o.query = v();
    else if (k === '--start') o.start = Number(v());
    else if (k === '--frames') o.frames = Number(v());
    else if (k === '--every') o.every = Number(v());
    else if (k === '--crop') { const [x, y, width, height] = v().split(',').map(Number); o.crop = { x, y, width, height }; }
    else if (k === '--report') o.report = true;
    else if (k === '--clear') o.clear = true;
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
  const size = SIZES[o.size];
  const context = await browser.newContext({ viewport: { width: size.width, height: size.height }, deviceScaleFactor: size.scale });
  const page = await context.newPage();
  page.on('pageerror', (e) => console.error(`${e}`));
  await page.addInitScript(harness);
  await page.addInitScript(() => { window.__noLoader = true; });
  const q = o.replay
    ? `replay=${o.replay.replace(/ /g, '-')}&replaylead=${o.lead}&quality=3${o.query ? `&${o.query}` : ''}`
    : `quality=3&${o.query}`;
  await page.goto(`http://127.0.0.1:${port}/index.html?${q}`);
  await ready(page);
  await page.evaluate(() => document.fonts.ready);
  const client = await context.newCDPSession(page);
  const step = (n) => page.evaluate(([k, clear]) => {
    for (let done = 0; done < k; done += 6) {
      window.__bench.step(Math.min(6, k - done));
      if (!clear) continue;
      const s = window.battlebike.state;
      s.obstacles = s.obstacles.filter((ob) => ob.d - s.dist > 60 || ob.d < s.dist);
    }
  }, [n, !!o.clear]);
  // A long way in, ride drawn tiny (much quicker on the software renderer), then at full size for the last
  // half second so the camera and the HUD have settled.
  if (o.start > 60) {
    await page.setViewportSize({ width: 160, height: 90 });
    await step(o.start - 30);
    await page.setViewportSize({ width: size.width, height: size.height });
    await step(30);
  } else if (o.start) await step(o.start);
  const names = [];
  const crops = [];
  for (let f = 0; f < o.frames; f++) {
    if (f > 0) await step(o.every);
    const n = o.start + f * o.every;
    const name = path.join(o.out, `${o.label}-f${String(n).padStart(4, '0')}.png`);
    const shot = await client.send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: size.width, height: size.height, scale: size.scale } });
    fs.writeFileSync(name, Buffer.from(shot.data, 'base64'));
    names.push(name);
    if (o.crop) {
      const c = path.join(o.out, `${o.label}-crop-f${String(n).padStart(4, '0')}.png`);
      const cs = await client.send('Page.captureScreenshot', { format: 'png', clip: { ...o.crop, scale: size.scale } });
      fs.writeFileSync(c, Buffer.from(cs.data, 'base64'));
      crops.push(c);
    }
    if (o.report) {
      const r = await page.evaluate(() => {
        const bb = window.battlebike;
        const w = bb.view.world;
        const cam = bb.view.camera;
        const v = new (cam.position.constructor)();
        const depth = (obj) => { obj.getWorldPosition(v); v.applyMatrix4(cam.matrixWorldInverse); return Math.round(-v.z); };
        const s = bb.state;
        const on = (g) => g.visible ? depth(g) : '-';
        return `d ${s.dist.toFixed(0)} t ${s.time?.toFixed?.(2)} lamps ${w.lamps.map(on).filter((x) => x !== '-' && x > 200).join(',')}`
          + ` gantries ${w.gantries.map(on).join(',')} bridges ${w.skybridges.map(on).join(',')}`
          + ` decks ${w.strips.map((st) => (st.deck.soffit.visible ? 'D' : '.') + (st.meshes[0].visible ? 'R' : '.')).join(' ')}`;
      });
      console.log(`f${n}: ${r}`);
    }
  }
  try {
    execFileSync('montage', [...names, '-tile', `${Math.min(10, names.length)}x`, '-geometry', o.size === 'phone' ? '195x422+2+2' : '320x180+2+2', path.join(o.out, `${o.label}-strip.png`)]);
    if (crops.length) execFileSync('montage', [...crops, '-tile', `${Math.min(10, crops.length)}x`, '-geometry', '+2+2', path.join(o.out, `${o.label}-crop-strip.png`)]);
  } catch (e) {
    console.error(`no strip (ImageMagick montage): ${e.message}`);
  }
  await browser.close();
  server.close();
}

main().catch((e) => { console.error(e); process.exit(1); });
