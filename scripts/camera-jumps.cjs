#!/usr/bin/env node
/**
 * Replays a run from its replay code on the bench's deterministic harness and logs the camera every frame (position,
 * direction, fov, roll, the director's offsets) and where the road is drawn on the screen 30 m and 150 m ahead, then
 * lists each measure's biggest changes in one frame against its median: a jump of the whole view shows as a change of
 * the camera's direction far above the rest (Ed, 2026-12-10: "I just saw the entire screen jump").
 *
 *   node scripts/camera-jumps.cjs CODE-OR-FILE [--lead 15] [--top 3] [--size 402x714] [--out frames/camera-jumps] [--shots 100,101]
 *
 * --lead is the seconds played on screen before the replay's pause (the rest is caught up quietly). The per-frame log
 * goes to <out>/camera.json; --shots draws and saves those frames (counted from the first frame on screen).
 */
'use strict';
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const { build, serve, harness, ready } = require('./bench.cjs');

function args() {
  const a = process.argv.slice(2);
  const o = { lead: 15, top: 3, size: '402x714', out: 'frames/camera-jumps', shots: [], query: '' };
  for (let i = 0; i < a.length; i++) {
    const k = a[i];
    const v = () => a[++i];
    if (k === '--lead') o.lead = Number(v());
    else if (k === '--top') o.top = Number(v());
    else if (k === '--size') o.size = v();
    else if (k === '--out') o.out = v();
    else if (k === '--dist') o.dist = v();
    else if (k === '--query') o.query = v();
    else if (k === '--shots') o.shots = v().split(',').map(Number);
    else if (!o.code) o.code = k;
    else throw new Error(`unknown option ${k}`);
  }
  if (!o.code) throw new Error('give a replay code, or a file holding one');
  return o;
}

/** In the page: this frame's camera and the road on the screen. */
function sample() {
  const bb = window.battlebike;
  const v = bb.view;
  const cam = v.camera;
  const r = bb.camera;
  const d = new cam.position.constructor(0, 0, -1).applyQuaternion(cam.quaternion);
  const s = bb.state;
  return {
    t: s.time, dist: s.dist, score: s.score, alive: s.phase,
    pos: cam.position.toArray(), dir: d.toArray(), fov: cam.fov, roll: cam.rotation.z,
    offsets: r.offsets, road: r.road.map((x) => [...x.left, ...x.right]),
    elevation: v.elevation, camX: v.camX, lane: v.lane, roadCentre: v.roadCentre,
    world: v.world && v.world.group.position.toArray(),
  };
}

(async () => {
  const o = args();
  const raw = fs.existsSync(o.code) ? fs.readFileSync(o.code, 'utf8') : o.code;
  const code = raw.trim().replace(/[\s-]+/g, '-');
  const m = /^(\d+)x(\d+)(?:@(\d+(?:\.\d+)?))?$/.exec(o.size);
  if (!m) throw new Error(`bad size ${o.size}`);
  fs.mkdirSync(o.out, { recursive: true });
  const dist = path.resolve(o.dist || build());
  const server = await serve(dist);
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await (await browser.newContext({ viewport: { width: +m[1], height: +m[2] }, deviceScaleFactor: +(m[3] || 1), hasTouch: true, isMobile: true })).newPage();
  page.on('pageerror', (e) => console.log('page error:', String(e)));
  await page.addInitScript(harness);
  await page.addInitScript(() => { window.__noLoader = true; });
  await page.goto(`http://127.0.0.1:${server.address().port}/index.html?replay=${code}&replaylead=${o.lead}${o.query ? `&${o.query}` : ''}`);
  await ready(page);
  const log = [];
  for (let i = 0; i < 6000; i++) {
    const out = await page.evaluate((src) => {
      // eslint-disable-next-line no-new-func
      const f = new Function(`return (${src})()`);
      window.__bench.step(1);
      return { s: f(), paused: window.battlebike.paused };
    }, sample.toString());
    out.s.frame = i;
    log.push(out.s);
    if (o.shots.includes(i)) await page.screenshot({ path: path.join(o.out, `frame-${i}.png`) });
    if (out.paused) break;
  }
  fs.writeFileSync(path.join(o.out, 'camera.json'), JSON.stringify(log));
  // The biggest per-frame changes of each measure. (The road's edges are where the rules' road is, state.roadLeft and
  // roadRight, so they also step when the road narrows at a fork or a merge; the fov steps up on purpose with each kick,
  // fovKick in view.ts, and eases off. The camera's direction is the one to read for a turn of the whole view.)
  const dist2 = (a, b) => Math.hypot(...a.map((x, i) => x - b[i]));
  const measures = {
    dir: (f) => f.dir, pos: (f) => f.pos, roll: (f) => [f.roll], fov: (f) => [f.fov],
    road30: (f) => f.road[0], road150: (f) => f.road[1],
  };
  console.log(`logged ${log.length} frames, t ${log[0].t.toFixed(1)}–${log[log.length - 1].t.toFixed(1)} s`);
  for (const [name, get] of Object.entries(measures)) {
    const dd = log.map((f, i) => ({ i, d: i ? dist2(get(f), get(log[i - 1])) : 0 })).sort((a, b) => b.d - a.d).slice(0, o.top);
    const sorted = log.map((f, i) => (i ? dist2(get(f), get(log[i - 1])) : 0)).sort((a, b) => a - b);
    console.log(`${name}: median ${sorted[sorted.length >> 1].toFixed(4)} a frame; biggest ${dd.map((x) => `${x.d.toFixed(4)} (frame ${x.i}, t ${log[x.i].t.toFixed(2)})`).join(', ')}`);
  }
  await browser.close();
  server.close();
})().catch((e) => { console.error(e); process.exit(1); });
