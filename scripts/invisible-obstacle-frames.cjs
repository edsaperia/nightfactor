#!/usr/bin/env node
/**
 * Frames of Ed's invisible obstacle (2026-12-07): a replay played on screen under the bench harness (fixed
 * 60 Hz clock, seeded Math.random, SwiftShader), with one frame saved every `--every` frames and, per
 * frame, where the obstacle `--id` is drawn (visible, hidden, its model) and how far ahead it is.
 *
 *   node scripts/invisible-obstacle-frames.cjs --replay CODE --id 162 [--lead 3] [--quality 0]
 *     [--size 1280x720] [--frames 80] [--every 4] [--out DIR] [--label NAME] [--dist DIR]
 */
'use strict';
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const { build, serve, harness, ready } = require('./bench.cjs');

function args() {
  const a = process.argv.slice(2);
  const o = { out: 'invisible-out', label: 'q0', lead: 3, quality: 0, size: '1280x720', frames: 80, every: 4, id: -1 };
  for (let i = 0; i < a.length; i++) {
    const k = a[i];
    const v = () => a[++i];
    if (k === '--dist') o.dist = v();
    else if (k === '--out') o.out = v();
    else if (k === '--label') o.label = v();
    else if (k === '--replay') o.replay = v();
    else if (k === '--lead') o.lead = Number(v());
    else if (k === '--quality') o.quality = Number(v());
    else if (k === '--size') o.size = v();
    else if (k === '--frames') o.frames = Number(v());
    else if (k === '--every') o.every = Number(v());
    else if (k === '--id') o.id = Number(v());
    else throw new Error(`unknown option ${k}`);
  }
  return o;
}

async function main() {
  const o = args();
  const dist = path.resolve(o.dist || build());
  fs.mkdirSync(o.out, { recursive: true });
  const server = await serve(dist);
  const [width, height] = o.size.split('x').map(Number);
  const browser = await chromium.launch({
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--disable-gpu-vsync'],
  });
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  page.on('pageerror', (e) => console.error(`${e}`));
  await page.addInitScript(harness);
  await page.addInitScript(() => { window.__noLoader = true; });
  const q = `replay=${o.replay.replace(/ /g, '-')}&replaylead=${o.lead}&quality=${o.quality}`;
  await page.goto(`http://127.0.0.1:${server.address().port}/index.html?${q}`);
  await ready(page);
  await page.evaluate(() => document.fonts.ready);
  for (let f = 0; f < o.frames; f++) {
    if (f > 0) await page.evaluate((k) => window.__bench.step(k), o.every);
    const r = await page.evaluate((id) => {
      const bb = window.battlebike;
      const s = bb.state;
      const ob = s.obstacles.find((x) => x.id === id);
      const v = bb.view.obstacles.live.get(id);
      const aux = bb.view.sideRoads.filter((a) => a.kind === 'split').map((a) => `split d${a.d.toFixed(0)} lanes ${a.left}..${a.right}`).join('; ');
      const vis = v ? `group ${v.group.visible ? 'shown' : 'HIDDEN'} model ${v.model ? 'yes' : 'none'} label ${v.label.visible}` : 'no visual';
      return `d ${s.dist.toFixed(1)} lead ${s.lead} | #${id} ${ob ? `${(ob.d - s.dist).toFixed(1)} m ahead lane ${ob.lane} ${vis}` : 'gone'} | ${aux || 'no split roads'}`;
    }, o.id);
    const name = path.join(o.out, `${o.label}-f${String(f * o.every).padStart(3, '0')}.png`);
    await page.screenshot({ path: name });
    console.log(`f${f * o.every}: ${r}`);
  }
  await browser.close();
  server.close();
}

main().catch((e) => { console.error(e); process.exit(1); });
