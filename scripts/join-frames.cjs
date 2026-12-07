#!/usr/bin/env node
/**
 * Frames of joining roads coming in from where they start (curveAway.ts): a ground road through a gap between the
 * towers, a raised road out of a gate's tunnel mouth, a crumbled end in the open. Same deterministic harness as
 * bench.cjs (a fixed 60 Hz clock, seeded Math.random, SwiftShader). Rides from an address with `?join=` (which brings
 * the first fork to 400 m on), clears the obstacles near the bikes so nothing ends the ride, and saves frames.
 *
 *   node scripts/join-frames.cjs [--dist DIR] [--out DIR] [--label NAME] [--size phone|desktop]
 *     [--query "seed=3&join=portal&palette=ink"] [--start 0] [--frames 12] [--every 30] [--lane -1|1] [--report]
 *
 * `--lane` keeps the lead bike swiping toward that side every few seconds (to ride next to one side's joining road).
 * `--top 300` also saves an overhead view of the 300 m ahead (no fog), to check where things stand.
 * `--aim x,y,z` also saves the view turned to look at that point (metres, relative to the bikes), from the camera's place or `--cam x,y,z`.
 * `--report` prints, per frame, the distance and each joining road's plan: kind, start, merge, swing and the gaps.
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
  const o = { out: 'join-out', label: 'run', size: 'desktop', start: 0, frames: 12, every: 30, query: '', report: false, lane: 0 };
  for (let i = 0; i < a.length; i++) {
    const k = a[i];
    const v = () => a[++i];
    if (k === '--dist') o.dist = v();
    else if (k === '--out') o.out = v();
    else if (k === '--label') o.label = v();
    else if (k === '--size') o.size = v();
    else if (k === '--query') o.query = v();
    else if (k === '--start') o.start = Number(v());
    else if (k === '--frames') o.frames = Number(v());
    else if (k === '--every') o.every = Number(v());
    else if (k === '--lane') o.lane = Number(v());
    else if (k === '--report') o.report = true;
    else if (k === '--fork') o.fork = Number(v());
    else if (k === '--top') o.top = Number(v());
    else if (k === '--aim') o.aim = v().split(',').map(Number);
    else if (k === '--cam') o.cam = v().split(',').map(Number);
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
  await page.goto(`http://127.0.0.1:${port}/index.html?quality=3&${o.query}`);
  await ready(page);
  await page.evaluate(() => document.fonts.ready);
  if (o.fork) await page.evaluate((f) => { const s = window.battlebike.state; if (!s.fork) s.nextForkD = s.dist + f; }, o.fork);
  const client = await context.newCDPSession(page);
  let stepped = 0;
  const step = async (n) => {
    await page.evaluate(([k, lane, from]) => {
      for (let done = 0; done < k; done += 6) {
        const s = window.battlebike.state;
        s.obstacles = s.obstacles.filter((ob) => ob.d - s.dist > 90 || ob.d < s.dist);
        s.ramps = s.ramps.filter((r) => r.d - s.dist > 90 || r.d < s.dist);
        if (lane && (from + done) % 120 === 0) window.battlebike.input.push({ type: 'lane', dir: lane });
        window.__bench.step(Math.min(6, k - done));
      }
    }, [n, o.lane, stepped]);
    stepped += n;
  };
  if (o.start > 60) {
    await page.setViewportSize({ width: 160, height: 90 });
    await step(o.start - 30);
    await page.setViewportSize({ width: size.width, height: size.height });
    await step(30);
  } else if (o.start) await step(o.start);
  const names = [];
  for (let f = 0; f < o.frames; f++) {
    if (f > 0) await step(o.every);
    const n = o.start + f * o.every;
    const name = path.join(o.out, `${o.label}-f${String(n).padStart(4, '0')}.png`);
    const shot = await client.send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: size.width, height: size.height, scale: size.scale } });
    fs.writeFileSync(name, Buffer.from(shot.data, 'base64'));
    names.push(name);
    if (o.top) {
      const url = await page.evaluate((span) => {
        const v = window.battlebike.view;
        const cam = v.camera.clone();
        // An overhead camera: a copy of the view's, turned to look straight down over the road ahead.
        const h = 150;
        cam.position.set(0, h, -span / 2);
        cam.up.set(0, 0, -1);
        cam.lookAt(0, 0, -span / 2);
        cam.fov = 2 * Math.atan(span / 2 / h) * 180 / Math.PI;
        cam.aspect = 1;
        cam.near = 1;
        cam.far = h + 60;
        cam.updateProjectionMatrix();
        const fog = v.scene.fog;
        v.scene.fog = null;
        const r = v.renderer;
        const was = { w: r.domElement.width, h: r.domElement.height };
        r.setRenderTarget(null);
        r.render(v.scene, cam);
        v.scene.fog = fog;
        const c = document.createElement('canvas');
        c.width = 600;
        c.height = 600;
        const side = Math.min(was.w, was.h);
        c.getContext('2d').drawImage(r.domElement, (was.w - side) / 2, (was.h - side) / 2, side, side, 0, 0, 600, 600);
        return c.toDataURL('image/png');
      }, o.top);
      fs.writeFileSync(name.replace('.png', '-top.png'), Buffer.from(url.split(',')[1], 'base64'));
    }
    if (o.aim) {
      const url = await page.evaluate(([aim, at]) => {
        const v = window.battlebike.view;
        const cam = v.camera.clone();
        if (at) cam.position.set(at[0], at[1], at[2]);
        cam.lookAt(aim[0], aim[1], aim[2]);
        cam.updateMatrixWorld();
        const r = v.renderer;
        r.setRenderTarget(null);
        r.render(v.scene, cam);
        const c = document.createElement('canvas');
        c.width = r.domElement.width;
        c.height = r.domElement.height;
        c.getContext('2d').drawImage(r.domElement, 0, 0);
        return c.toDataURL('image/png');
      }, [o.aim, o.cam]);
      fs.writeFileSync(name.replace('.png', '-aim.png'), Buffer.from(url.split(',')[1], 'base64'));
    }
    if (o.report) {
      const r = await page.evaluate(() => {
        const bb = window.battlebike;
        const w = bb.view.world;
        const s = bb.state;
        const plans = [...(w.joinPlans ?? new Map()).entries()].map(([k, p]) => `[${k} ${p.kind} start ${(p.start - s.dist).toFixed(0)} reach ${p.reach.toFixed(1)} len ${p.length.toFixed(0)} clear ${(p.clear[0] - s.dist).toFixed(0)}..${(p.clear[1] - s.dist).toFixed(0)}${p.gate ? ` gate wall ${p.gate.wall.toFixed(1)}` : ''}]`);
        return `d ${s.dist.toFixed(0)} lead ${s.lead} level ${s.road[s.road.length - 1].level} fork ${s.fork ? (s.fork.d - s.dist).toFixed(0) : '-'} ${plans.join(' ')}`;
      });
      console.log(`f${n}: ${r}`);
    }
  }
  try {
    execFileSync('magick', [...names, '-resize', o.size === 'phone' ? '25%' : '50%', '+append', path.join(o.out, `${o.label}-strip.png`)]);
  } catch {
    try { execFileSync('convert', [...names, '-resize', o.size === 'phone' ? '25%' : '50%', '+append', path.join(o.out, `${o.label}-strip.png`)]); } catch { /* no ImageMagick */ }
  }
  await browser.close();
  server.close();
}

main().catch((e) => { console.error(e); process.exit(1); });
