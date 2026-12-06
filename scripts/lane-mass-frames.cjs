#!/usr/bin/env node
/**
 * Lane changes with mass, measured (src/render/laneMass.ts). Under the bench's deterministic harness
 * (fixed 60 Hz clock, seeded Math.random, SwiftShader) the formation changes lanes and, every frame,
 * each bike's drawn place across the road (its wander and any closing-ranks slide left out) is read
 * from `battlebike.bikes` and set against where the rules have it. Frames are saved as small JPEGs
 * and joined into one strip per scene.
 *
 *   node scripts/lane-mass-frames.cjs [--dist DIR] [--out DIR] [--only name,name] [--label before|after]
 *                                     [--size desktop|phone] [--query "look=..."]
 *
 * Scenes:
 *   single   one bike (7), one lane right (towards the middle of the road, so it stays in frame)
 *   sweep3   one bike (7), three lanes right, presses 0.2 s apart (the rules' line stops between them)
 *   gap3     one bike (7), three lanes right, presses 0.25 s apart (the rules' line stops for 0.07 s between them)
 *   fast3    one bike (7), three lanes right, presses 0.1 s apart (the rules' line never stops)
 *   six      six bikes (255255 = 3·5·7·11·13·17) on a 9-lane road, one lane left
 *   packs3   360 = 5 · 3² · 2³ on a 9-lane road, three lanes left, presses 0.2 s apart
 *   danger   one bike, three lanes right 0.2 s apart, with a 2 in the second lane crossed, judged 0.4 s after the
 *            first press, as the bike passes through it (the danger tighten)
 *
 * Writes <out>/<label>-<size>-<scene>.json (per frame: time, the rules' place and the drawn place of
 * each bike, in lanes) and <out>/<label>-<size>-<scene>.jpg (the strip), and prints the worst gap.
 */
'use strict';
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { build, serve, harness, ready } = require('./bench.cjs');

const SCENES = [
  { name: 'single', query: 'score=7&lanes=6', keys: { 0: 'ArrowRight' }, after: 48 },
  { name: 'sweep3', query: 'score=7&lanes=6', keys: { 0: 'ArrowRight', 12: 'ArrowRight', 24: 'ArrowRight' }, after: 72 },
  { name: 'gap3', query: 'score=7&lanes=6', keys: { 0: 'ArrowRight', 15: 'ArrowRight', 30: 'ArrowRight' }, after: 84 },
  { name: 'fast3', query: 'score=7&lanes=6', keys: { 0: 'ArrowRight', 6: 'ArrowRight', 12: 'ArrowRight' }, after: 60 },
  { name: 'six', query: 'score=255255&lanes=9', keys: { 0: 'ArrowLeft' }, after: 60 },
  { name: 'packs3', query: 'score=360&lanes=9', keys: { 0: 'ArrowLeft', 12: 'ArrowLeft', 24: 'ArrowLeft' }, after: 84 },
  { name: 'danger', query: 'score=7&lanes=6', keys: { 0: 'ArrowRight', 12: 'ArrowRight', 24: 'ArrowRight' }, after: 72, obstacle: { lanes: 2, ahead: 0.4 } },
];
const SIZES = { desktop: { w: 1280, h: 720, scale: 1 }, phone: { w: 390, h: 844, scale: 2 } };

function args() {
  const a = process.argv.slice(2);
  const o = { out: 'lane-mass-out', only: null, label: 'after', size: 'desktop', query: '' };
  for (let i = 0; i < a.length; i++) {
    const k = a[i];
    const v = () => a[++i];
    if (k === '--dist') o.dist = v();
    else if (k === '--out') o.out = v();
    else if (k === '--only') o.only = v().split(',');
    else if (k === '--label') o.label = v();
    else if (k === '--size') o.size = v();
    else if (k === '--query') o.query = v();
    else throw new Error(`unknown option ${k}`);
  }
  return o;
}

async function main() {
  const o = args();
  const size = SIZES[o.size];
  const dist = path.resolve(o.dist || build());
  fs.mkdirSync(o.out, { recursive: true });
  const tmp = fs.mkdtempSync(path.join(o.out, 'tmp-'));
  const server = await serve(dist);
  const port = server.address().port;
  const browser = await chromium.launch({
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--disable-gpu-vsync'],
  });
  const KEY_AT = 60;
  for (const scene of SCENES) {
    if (o.only && !o.only.includes(scene.name)) continue;
    const context = await browser.newContext({ viewport: { width: size.w, height: size.h }, deviceScaleFactor: size.scale });
    const page = await context.newPage();
    page.on('pageerror', (e) => console.error(`${scene.name}: ${e}`));
    await page.addInitScript(() => { window.__noLoader = true; });
    await page.addInitScript(harness);
    await page.goto(`http://127.0.0.1:${port}/index.html?seed=3&quality=3&palette=ink&${scene.query}${o.query ? `&${o.query}` : ''}`);
    await ready(page);
    await page.evaluate(() => document.fonts.ready);
    await page.evaluate(() => { window.__bench.sync = () => {}; });
    const client = await context.newCDPSession(page);
    const rows = [];
    const shots = [];
    const every = scene.after > 48 ? 6 : 4;
    for (let f = 1; f <= KEY_AT + scene.after; f++) {
      const row = await page.evaluate(({ f, KEY_AT, obstacle }) => {
        const bb = window.battlebike;
        const s = bb.state;
        for (let i = s.obstacles.length - 1; i >= 0; i--) if (s.obstacles[i].id !== 999999) s.obstacles.splice(i, 1);
        s.nextRowD = s.dist + 600;
        s.nextForkD = Math.max(s.nextForkD, s.dist + 600);
        s.nextRampD = Math.max(s.nextRampD, s.dist + 600);
        if (obstacle && f === KEY_AT) {
          const lane = s.lead + obstacle.lanes;
          s.obstacles.push({
            id: 999999, kind: 'barrel', row: 0, lane, d: s.dist + s.speed * obstacle.ahead, level: 2, size: 0.6,
            passed: false, v: 0, targetV: 0, targetLane: lane, signal: 0, think: 99,
          });
        }
        window.__bench.step(1);
        const lw = 2.4;
        return {
          f, t: +((f - KEY_AT) / 60).toFixed(4), score: s.score, alive: s.alive,
          // the rules' place of each bike, and where it is drawn (wander and closing-ranks slide left out), in lanes
          // (the rules' place at this frame's moment, between their last two steps, as the formation's line is drawn;
          // the bikes' drawn place apart from that line is their trail and overshoot)
          rules: bb.bikes.map((b) => +((b.lineX ?? b.laneX) / lw).toFixed(4)),
          drawn: bb.bikes.map((b) => +((b.x - b.drift - (b.settle ?? 0)) / lw).toFixed(4)),
          mass: bb.bikes.map((b) => +((b.mass ?? 0) / lw).toFixed(4)),
          tight: bb.bikes.map((b) => +(b.tight ?? 0).toFixed(3)),
          lag: bb.bikes.map((b) => +((b.lag ?? 0) / lw).toFixed(4)),
          obstacleAhead: (() => { const ob = s.obstacles.find((x) => x.id === 999999); return ob ? +((ob.d - s.dist) / s.speed).toFixed(3) : null; })(),
        };
      }, { f, KEY_AT, obstacle: scene.obstacle });
      rows.push(row);
      const key = scene.keys[f - KEY_AT];
      if (key) await page.keyboard.press(key);
      if (f >= KEY_AT && (f - KEY_AT) % every === 0) {
        const clip = o.size === 'phone'
          ? { x: 0, y: size.h * 0.45, width: size.w, height: size.h * 0.5, scale: 0.5 }
          : { x: 0, y: 300, width: size.w, height: 420, scale: 0.4 };
        const shot = await client.send('Page.captureScreenshot', { format: 'jpeg', quality: 70, clip });
        const file = path.join(tmp, `${scene.name}-${String(f).padStart(4, '0')}.jpg`);
        fs.writeFileSync(file, Buffer.from(shot.data, 'base64'));
        shots.push({ file, t: f - KEY_AT });
      }
    }
    const tag = `${o.label}-${o.size}-${scene.name}`;
    const labelled = shots.map(({ file, t }) => {
      const out = file.replace('.jpg', '-l.jpg');
      execFileSync('convert', [file, '-fill', 'white', '-undercolor', '#000a', '-pointsize', o.size === 'phone' ? '13' : '15', '-gravity', 'northwest', '-annotate', '+4+3',
        `${o.label} ${scene.name} +${((t / 60) * 1000).toFixed(0)} ms`, out]);
      return out;
    });
    const strip = path.join(o.out, `${tag}.jpg`);
    execFileSync('montage', [...labelled, '-tile', o.size === 'phone' ? '6x' : '3x', '-geometry', '+2+2', '-quality', '60', strip]);
    const kept = rows.filter((r) => r.f >= KEY_AT - 1);
    fs.writeFileSync(path.join(o.out, `${tag}.json`), JSON.stringify(kept));
    let worst = 0;
    let worstBike = 0;
    for (const r of kept) r.rules.forEach((x, i) => { const g = Math.abs(r.drawn[i] - x); if (g > worst) { worst = g; worstBike = i; } });
    const worstFront = kept.reduce((m, r) => Math.max(m, Math.abs(r.drawn[0] - r.rules[0])), 0);
    const past = kept.reduce((m, r) => Math.max(m, ...r.mass.map(Math.abs)), 0);
    // with an obstacle: the gap on the frame the rules judge it (the last it is on the road), and 0.1 s before
    const at = kept.findIndex((r, k) => k > 0 && r.obstacleAhead === null && kept[k - 1].obstacleAhead !== null);
    if (at > 6) {
      const gap = (r) => Math.max(...r.rules.map((x, i) => Math.abs(r.drawn[i] - x)));
      console.log(`${tag}: gap as the obstacle is judged ${gap(kept[at - 1]).toFixed(3)} lanes (0.1 s before: ${gap(kept[at - 7]).toFixed(3)})`);
    }
    console.log(`${tag}: worst gap drawn vs rules ${worst.toFixed(3)} lanes (bike ${worstBike}); front bike ${worstFront.toFixed(3)}; most overshoot ${past.toFixed(3)} lanes; strip ${strip}`);
    await context.close();
  }
  fs.rmSync(tmp, { recursive: true, force: true });
  await browser.close();
  server.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
