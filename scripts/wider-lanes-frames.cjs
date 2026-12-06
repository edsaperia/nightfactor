#!/usr/bin/env node
/**
 * Frames for the wider lanes (Ed, 2026-12-06: 2.4 m to 3.0 m, play unchanged), under the same
 * deterministic harness as bench.cjs: a fixed 60 Hz clock, seeded Math.random, SwiftShader.
 *
 *   node scripts/wider-lanes-frames.cjs [--dist DIR] [--out DIR] [--query "lanew=2.4"] [--label NAME]
 *                                       [--only name,name] [--size desktop|phone|both] [--png] [--measure]
 *
 * Each scene loads `?seed=3&quality=3&<scene query>&<--query>`, optionally stands chosen obstacles on a
 * cleared road, steps (drawn tiny) until its condition holds, settles at full size and saves
 * <out>/<label->size-scene.jpg. `--measure` also prints, for the floating numbers on screen, each one's
 * box in CSS pixels and the overlap between neighbours (the numbers scene is the crowded one).
 */
'use strict';
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const { build, serve, harness, ready } = require('./bench.cjs');

const SIZES = {
  desktop: { width: 1280, height: 720, scale: 1 },
  phone: { width: 390, height: 844, scale: 2 },
  tiny: { width: 160, height: 90, scale: 1 },
};
const KIND = { 2: 'cone', 3: 'tyres', 5: 'barrel', 7: 'wreck', 11: 'skip', 13: 'skip', 17: 'carClass', 19: 'carClass', 23: 'vanClass', 29: 'vanClass', 31: 'vanClass', 37: 'truck', 41: 'truck', 43: 'truck', 47: 'heavy', 53: 'heavy', 59: 'heavy', 61: 'heavy' };
const SETTLE = 40;

/**
 * name; address; `stand`: [lane offset from the lead bike (or absolute with `abs`), metres ahead, prime,
 * prime of the column to its right]; `clear`: keep the road empty but for what is stood; `until`: a
 * condition (JavaScript over `s`, the state, and `bb`) checked each frame, else `frames`; `after`:
 * frames more once it holds; `crash`: frame at which to stand a wall of bigger primes before the bikes.
 */
const SCENES = [
  { name: 'ride9', pin: true, query: 'lanes=9&score=30030&forks=0&skip=600&palette=ink', clear: true, frames: 200, stand: [[-3, 90, 13], [1, 110, 7], [3, 130, 17], [-1, 150, 11], [2, 170, 23]] },
  // The formation against the left edge of nine lanes: the far lanes are on the right.
  { name: 'edge9', pin: true, query: 'lanes=9&score=30030&forks=0&skip=600&palette=ink', clear: true, frames: 120, leftEdge: true, stand: [[0, 60, 13], [6, 70, 7], [8, 90, 17], [7, 110, 11]], abs: true },
  { name: 'fork', query: 'score=30&skip=300&palette=ink', clear: true, until: 's.fork && s.fork.d - s.dist < 100', after: 0 },
  { name: 'bridge', query: 'score=23&palette=ink&river=near&forks=0', clear: true, frames: 400, stand: [[-2, 345, 17], [1, 360, 19], [-1, 380, 23, 29], [2, 400, 17], [-2, 420, 37]], standAt: 1 },
  { name: 'flyover', query: 'score=30&skip=800&palette=steel', clear: true, until: 'bb.view.elevation > 6', after: 0 },
  { name: 'wall', query: 'score=15&skip=600&forks=0&palette=ink&wall=near', frames: 60, wallAt: 55 },
  { name: 'mixed-wall', query: 'score=15&skip=600&forks=0&palette=ink&wall=mixed', frames: 60, wallAt: 55 },
  { name: 'two-lane', pin: true, query: 'score=47&skip=600&forks=0&palette=steel', clear: true, frames: 30, stand: [[1, 34, 37, 43], [-2, 52, 17, 17], [1, 74, 23, 29], [-2, 94, 47, 53], [1, 116, 11, 13]] },
  { name: 'cars', pin: true, query: 'score=23&skip=600&forks=0&palette=ink', clear: true, frames: 20, stand: [[-2, 32, 17], [1, 38, 19], [2, 52, 17], [-1, 62, 19], [-2, 75, 17], [1, 86, 19], [2, 100, 17], [-1, 114, 19], [1, 128, 17]] },
  // Nine lanes, a row of nine different primes across them and another behind: the floating numbers crowd.
  {
    name: 'numbers', pin: true, query: 'lanes=9&score=30030&skip=600&forks=0&palette=ink', clear: true, frames: 20, abs: true,
    stand: [[0, 46, 17], [1, 46, 19], [2, 46, 23], [3, 46, 29], [4, 46, 31], [5, 46, 37], [6, 46, 41], [7, 46, 43], [8, 46, 47],
      [0, 70, 13], [1, 70, 11], [2, 70, 7], [3, 70, 5], [4, 70, 3], [5, 70, 2], [6, 70, 53], [7, 70, 59], [8, 70, 61]],
  },
  { name: 'wipeout', query: 'score=30&skip=800&forks=0&palette=ink', clear: true, frames: 150, crash: 20 },
];

/**
 * In the page: the floating numbers' ink on screen (each label's texture scanned for the columns its
 * digits and glow cover, then projected), the overlap between neighbours of one row, in CSS pixels;
 * and the camera: which lane centres are on screen 30, 60 and 90 m ahead, and how tall the lead bike is.
 */
function measure() {
  const bb = window.battlebike;
  const view = bb.view;
  const cam = view.camera;
  const W = innerWidth;
  const H = innerHeight;
  const THREEV = cam.position.constructor;
  const toScreen = (v) => { const p = v.clone().project(cam); return { x: (p.x + 1) / 2 * W, y: (1 - p.y) / 2 * H, front: p.z < 1 }; };
  const inkCache = new Map();
  const ink = (canvas) => {
    if (inkCache.has(canvas)) return inkCache.get(canvas);
    const g = canvas.getContext('2d');
    const d = g.getImageData(0, 0, canvas.width, canvas.height).data;
    let lo = canvas.width, hi = -1;
    for (let x = 0; x < canvas.width; x++) for (let y = 0; y < canvas.height; y++) if (d[(y * canvas.width + x) * 4 + 3] > 60) { lo = Math.min(lo, x); hi = Math.max(hi, x); break; }
    const r = hi < 0 ? null : [lo / canvas.width - 0.5, (hi + 1) / canvas.width - 0.5];
    inkCache.set(canvas, r);
    return r;
  };
  const s = bb.state;
  const rows = new Map();
  for (const [id, v] of view.obstacles.live) {
    const o = s.obstacles.find((q) => q.id === id);
    if (!o || !v.group.visible || !v.label.visible) continue;
    const span = ink(v.label.material.map.image);
    if (!span) continue;
    v.label.updateWorldMatrix(true, false);
    const c = new THREEV(); v.label.getWorldPosition(c);
    const sc = new THREEV(); v.label.getWorldScale(sc);
    const right = new THREEV(1, 0, 0).applyQuaternion(cam.quaternion);
    const a = toScreen(c.clone().addScaledVector(right, span[0] * sc.x));
    const b = toScreen(c.clone().addScaledVector(right, span[1] * sc.x));
    if (!a.front) continue;
    const key = Math.round(o.d - s.dist);
    if (!rows.has(key)) rows.set(key, []);
    rows.get(key).push({ lane: o.lane, level: o.level, l: Math.min(a.x, b.x), r: Math.max(a.x, b.x) });
  }
  const pairs = [];
  for (const [ahead, list] of rows) {
    list.sort((p, q) => p.lane - q.lane);
    for (let i = 1; i < list.length; i++) if (list[i].lane - list[i - 1].lane === 1) pairs.push({ ahead, lanes: `${list[i - 1].lane}-${list[i].lane}`, overlap: +(list[i - 1].r - list[i].l).toFixed(1), widthA: +(list[i - 1].r - list[i - 1].l).toFixed(1) });
  }
  const lanesSeen = {};
  for (const ahead of [30, 60, 90]) {
    const seen = [];
    for (let lane = s.roadLeft; lane <= s.roadRight; lane++) {
      // The whole lane: both its edges on screen.
      const lw = bb.tuning.laneWidth;
      const a = toScreen(new THREEV(view.laneToX(lane) - lw / 2, 0, -ahead));
      const b = toScreen(new THREEV(view.laneToX(lane) + lw / 2, 0, -ahead));
      if (a.front && a.x >= 0 && b.x <= W && a.y >= 0 && a.y <= H) seen.push(lane);
    }
    lanesSeen[ahead] = `${seen.length}/${s.roadRight - s.roadLeft + 1}`;
  }
  const bikes = bb.bikes;
  const lead = bikes && bikes[0];
  let bikePx = null;
  if (lead) {
    const x = lead.x ?? lead.drawnX ?? 0;
    const p0 = toScreen(new THREEV(x, 0, 0));
    const p1 = toScreen(new THREEV(x, 1.5, 0));
    bikePx = +(p0.y - p1.y).toFixed(1);
  }
  // The formation in frame: the outermost bikes, half a metre either side, at the bikes' depth; the least room to the screen's sides, px.
  let formationRoom = null;
  if (bikes && bikes.length) {
    const xs = bikes.map((b) => b.x);
    const l = toScreen(new THREEV(Math.min(...xs) - 0.5, 0.6, 0));
    const r = toScreen(new THREEV(Math.max(...xs) + 0.5, 0.6, 0));
    formationRoom = +Math.min(l.x, W - r.x).toFixed(1);
  }
  const ov = pairs.map((p) => p.overlap);
  return {
    camera: { fov: +cam.fov.toFixed(1), pos: cam.position.toArray().map((v) => +v.toFixed(2)), lanesSeen, bikePx, formationRoom },
    numbers: { pairs: pairs.length, overlapping: ov.filter((v) => v > 0).length, meanOverlapPx: ov.length ? +(ov.reduce((a, b) => a + Math.max(0, b), 0) / ov.length).toFixed(1) : 0, maxOverlapPx: ov.length ? Math.max(...ov) : 0, detail: pairs },
  };
}

function args() {
  const a = process.argv.slice(2);
  const o = { out: 'wider-out', only: null, size: 'both', query: '', label: '', png: false, measure: false };
  for (let i = 0; i < a.length; i++) {
    const k = a[i];
    const v = () => a[++i];
    if (k === '--dist') o.dist = v();
    else if (k === '--out') o.out = v();
    else if (k === '--only') o.only = v().split(',');
    else if (k === '--size') o.size = v();
    else if (k === '--query') o.query = v();
    else if (k === '--label') o.label = v();
    else if (k === '--png') o.png = true;
    else if (k === '--measure') o.measure = true;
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
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--disable-gpu-vsync'] });
  const sizes = o.size === 'both' ? ['desktop', 'phone'] : [o.size];
  for (const sizeName of sizes) {
    const size = SIZES[sizeName];
    for (const scene of SCENES) {
      if (o.only && !o.only.includes(scene.name)) continue;
      const context = await browser.newContext({ viewport: { width: SIZES.tiny.width, height: SIZES.tiny.height }, deviceScaleFactor: size.scale });
      const page = await context.newPage();
      page.on('pageerror', (e) => console.error(`${scene.name}: ${e}`));
      await page.addInitScript(harness);
      await page.goto(`http://127.0.0.1:${port}/index.html?seed=3&quality=3&${scene.query}${o.query ? `&${o.query}` : ''}`);
      await ready(page);
      await page.evaluate(() => document.fonts.ready);
      await page.evaluate(() => { window.__bench.sync = () => {}; window.__bench.step(5); });
      const stand = (stand, abs) => page.evaluate(({ stand, KIND, abs }) => {
        const s = window.battlebike.state;
        for (let i = s.obstacles.length - 1; i >= 0; i--) if (s.obstacles[i].wall === undefined) s.obstacles.splice(i, 1);
        const put = (lane, ahead, level) => {
          const o = { id: s.nextId++, kind: KIND[level] || 'carClass', row: -1, lane, d: s.dist + ahead, level, size: 1, passed: false, v: 0, targetV: 0, targetLane: lane, signal: 0, think: 0, scene: true, ahead };
          s.obstacles.push(o);
          return o;
        };
        for (const [off, ahead, level, right] of stand) {
          const lane = abs ? s.roadLeft + off : Math.max(s.roadLeft, Math.min(s.roadRight - (right ? 1 : 0), s.lead + off));
          const a = put(lane, ahead, level);
          if (right) {
            const b = put(lane + 1, ahead, right);
            a.pair = b.id; a.pairLane = b.lane; b.pair = a.id; b.pairLane = a.lane;
          }
        }
      }, { stand, KIND, abs });
      if (scene.stand && !scene.standAt) await stand(scene.stand, scene.abs);
      const client = await context.newCDPSession(page);
      let f = 0;
      let holdsAt = scene.until ? null : (scene.frames ?? 60);
      let big = false;
      for (;;) {
        f++;
        if (scene.standAt === f) await stand(scene.stand, scene.abs);
        const holds = await page.evaluate(({ scene, f }) => {
          const bb = window.battlebike;
          const s = bb.state;
          if (scene.clear) {
            for (let i = s.obstacles.length - 1; i >= 0; i--) if (!s.obstacles[i].scene && s.obstacles[i].wall === undefined) s.obstacles.splice(i, 1);
            s.ramps.length = 0;
            if (!scene.wallAt) s.walls.length = 0;
          }
          if (!scene.keepRows) s.nextRowD = Math.max(s.nextRowD, s.dist + 600);
          s.nextRampD = Math.max(s.nextRampD, s.dist + 600);
          if (scene.wallAt === f) for (const w of s.walls) { w.d = s.dist + 70; for (const o of s.obstacles) if (o.wall === w.id) o.d = w.d; }
          if (scene.crash === f) {
            const top = Math.max(...s.factors.map((b) => b.p));
            const level = [3, 5, 7, 11, 13].find((p) => p > top) || 13;
            s.factors.forEach((_, i) => {
              const lane = s.lead + s.facing * i;
              s.obstacles.push({ id: 900000 + s.nextId++, kind: { 3: 'tyres', 5: 'barrel', 7: 'wreck', 11: 'skip', 13: 'skip' }[level], row: -1, lane, d: s.dist + 14, level, size: 0.8, passed: false, v: 0, targetV: 0, targetLane: lane, signal: 0, think: 0, scene: true });
            });
          }
          if (!scene.crash) s.alive = true;
          if (scene.leftEdge && f === 2) { const n = s.factors.length; s.lead = s.facing > 0 ? s.roadLeft : s.roadLeft + n - 1; s.leadX = s.lead; }
          // Pinned scenes keep what they stand the same distance ahead, so the frame does not depend on the speed.
          if (scene.pin) for (const o of s.obstacles) if (o.scene) o.d = s.dist + o.ahead;
          window.__bench.step(1);
          // eslint-disable-next-line no-new-func
          return scene.until ? !!new Function('s', 'bb', `return (${scene.until});`)(s, bb) : false;
        }, { scene, f });
        if (holdsAt === null && holds) holdsAt = f + SETTLE + (scene.after ?? 0);
        if (holdsAt !== null && !big && f >= holdsAt - SETTLE) {
          await page.setViewportSize({ width: size.width, height: size.height });
          big = true;
        }
        if (holdsAt !== null && f >= holdsAt) break;
        if (f > 6000) throw new Error(`${scene.name}: the condition never held`);
      }
      // The start's key hint (it goes by itself after 3.2 s) is not part of any scene.
      await page.evaluate(() => { for (const el of document.querySelectorAll('.show')) if (/steer/i.test(el.textContent)) el.classList.remove('show'); });
      const ext = o.png ? 'png' : 'jpg';
      const shot = await client.send('Page.captureScreenshot', { format: o.png ? 'png' : 'jpeg', quality: o.png ? undefined : 70, clip: { x: 0, y: 0, width: size.width, height: size.height, scale: size.scale } });
      const file = path.join(o.out, `${o.label ? `${o.label}-` : ''}${sizeName}-${scene.name}.${ext}`);
      fs.writeFileSync(file, Buffer.from(shot.data, 'base64'));
      console.log(file, `frame ${f}`);
      if (o.measure) {
        const m = await page.evaluate(measure);
        if (m) console.log(JSON.stringify({ scene: scene.name, size: sizeName, ...m }));
      }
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
