#!/usr/bin/env node
/**
 * Frames of the camera (Ed, 2026-12-06: "the camera goes through big obstacles even when your bikes
 * don't; it should move more with the bikes") under the bench's deterministic harness (a fixed 60 Hz
 * clock, seeded Math.random, SwiftShader).
 *
 *   pass-<kind>  the bikes move to the edge lane, then a big obstacle stands in the next lane in
 *                (towards the road's middle, where the old camera sat) and is ridden past
 *   swing        three lane changes one way, then three back
 *
 *   node scripts/camera-frames.cjs [--dist DIR] [--out DIR] [--only name,name] [--size desktop|phone|both]
 *                                  [--follow 0,0.6,1] [--fade 0|1]
 *
 * Saves <out>/<size>-<scene>-follow<f>-f<frame>.png, and the camera's position and the nearest
 * obstacle part's distance from it, frame by frame, in <out>/<size>-<scene>-follow<f>.json.
 * (Against a build without `cinematic.follow` the follow setting does nothing: that is the old camera.)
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

/** bus 23, container 19, tanker 29, stack of two 37 */
const LEFT3 = { 5: 'ArrowLeft', 25: 'ArrowLeft', 45: 'ArrowLeft' };
const SCENES = [
  // in the next lane: the old camera, in the road's middle, passes a metre from its side
  { name: 'pass-bus', level: 23, lane: 1, keys: LEFT3, place: 80, last: 170, shots: [120, 140, 148, 153, 158, 163] },
  // two lanes over: the old camera rides straight through it
  { name: 'pass-bus2', level: 23, lane: 2, keys: LEFT3, place: 80, last: 170, shots: [120, 140, 148, 153, 158, 163] },
  // a stack of two freight pods, 5 m tall, in the next lane
  { name: 'pass-stack', level: 37, lane: 1, keys: LEFT3, place: 80, last: 170, shots: [140, 150, 156, 162] },
  // three lane changes one way, then three back
  { name: 'swing', level: 0, keys: { 20: 'ArrowLeft', 26: 'ArrowLeft', 32: 'ArrowLeft', 90: 'ArrowRight', 96: 'ArrowRight', 102: 'ArrowRight' }, last: 150, shots: [18, 30, 40, 60, 88, 100, 110, 130] },
];

function args() {
  const a = process.argv.slice(2);
  const o = { out: 'camera-out', only: null, size: 'both', follow: [null], fade: null };
  for (let i = 0; i < a.length; i++) {
    const k = a[i];
    const v = () => a[++i];
    if (k === '--dist') o.dist = v();
    else if (k === '--out') o.out = v();
    else if (k === '--only') o.only = v().split(',');
    else if (k === '--size') o.size = v();
    else if (k === '--follow') o.follow = v().split(',').map(Number);
    else if (k === '--fade') o.fade = Number(v());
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
      for (const follow of o.follow) {
        const tag = follow === null ? 'default' : `follow${follow}`;
        const context = await browser.newContext({ viewport: { width: size.width, height: size.height }, deviceScaleFactor: size.scale });
        const page = await context.newPage();
        page.on('pageerror', (e) => console.error(`${scene.name}: ${e}`));
        await page.addInitScript(harness);
        await page.goto(`http://127.0.0.1:${port}/index.html?seed=3&skip=800&quality=3&score=2`);
  await ready(page);
        await page.evaluate(() => document.fonts.ready);
        await page.evaluate(({ follow, fade }) => {
          window.__bench.sync = () => {};
          if (follow !== null) window.battlebike.cinematic.follow = follow;
          if (fade !== null && 'nearFade' in window.battlebike.cinematic) window.battlebike.cinematic.nearFade = fade;
        }, { follow, fade: o.fade });
        const client = await context.newCDPSession(page);
        const log = [];
        for (let f = 1; f <= scene.last; f++) {
          const row = await page.evaluate(({ place, level, laneOff }) => {
            const bb = window.battlebike;
            const s = bb.state;
            s.speed = 30;
            for (let i = s.obstacles.length - 1; i >= 0; i--) if (!s.obstacles[i].scene) s.obstacles.splice(i, 1);
            s.nextRowD = s.dist + 600;
            s.nextForkD = Math.max(s.nextForkD, s.dist + 600);
            s.nextRampD = Math.max(s.nextRampD, s.dist + 600);
            if (place) {
              const lane = s.lead + laneOff;
              s.obstacles.push({
                id: 900000 + s.nextId++, kind: { 19: 'container', 23: 'bus', 29: 'tanker', 37: 'stack' }[level], row: -1, lane, d: s.dist + 30, level,
                size: 1, passed: false, v: 0, targetV: 0, targetLane: lane, signal: 0, think: 0, scene: true,
              });
            }
            window.__bench.step(1);
            const c = bb.view.camera.position;
            const o = s.obstacles.find((x) => x.scene);
            return {
              lead: s.lead, alive: s.alive, cam: [c.x, c.y, c.z].map((v) => +v.toFixed(2)),
              ahead: o ? +(o.d - s.dist).toFixed(2) : null,
            };
          }, { place: scene.place === f, level: scene.level, laneOff: scene.lane || 1 });
          log.push({ frame: f, ...row });
          const key = scene.keys[f];
          if (key) await page.keyboard.press(key);
          if (scene.shots.includes(f)) {
            const shot = await client.send('Page.captureScreenshot', { format: 'jpeg', quality: 70, clip: { x: 0, y: 0, width: size.width, height: size.height, scale: 1 } });
            fs.writeFileSync(path.join(o.out, `${sizeName}-${scene.name}-${tag}-f${f}.jpg`), Buffer.from(shot.data, 'base64'));
          }
        }
        fs.writeFileSync(path.join(o.out, `${sizeName}-${scene.name}-${tag}.json`), JSON.stringify(log));
        console.log(`${sizeName} ${scene.name} ${tag}: ${log.length} frames, alive at end: ${log[log.length - 1].alive}`);
        await context.close();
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
