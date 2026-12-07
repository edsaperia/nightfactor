#!/usr/bin/env node
/**
 * Calm lane changes, measured (src/render/calmLane.ts): under the bench's deterministic harness (fixed
 * 60 Hz clock, seeded Math.random, SwiftShader) the formation changes lanes and, every frame, each
 * bike's drawn lane and its rules lane are read (lanes across the road), with the calm (0..1). Frames
 * are saved as JPEG and joined into one strip per scene.
 *
 *   node scripts/calm-frames.cjs [--dist DIR] [--out DIR] [--only name,name] [--label before|after] [--query calm=0]
 *
 * Scenes (the road is kept clear, bar each scene's own obstacle):
 *   one       one bike (7), one press left
 *   six       six bikes (255255 = 3·5·7·11·13·17) on a 9-lane road, one press left
 *   six-run   six bikes, three presses left 0.13 s apart
 *   obstacle  six bikes, a 2 standing 1.2 s ahead in the lead bike's lane (the lane it leaves) as they swipe:
 *             the change stays quick
 *   appear    six bikes, one press on a clear road; 0.3 s in, a 2 appears 1.5 s ahead in the lane the lead
 *             is entering: the drift speeds up smoothly
 *
 * Writes <out>/<label>-<scene>.json (per frame: t, calm, rules[] and drawn[] lanes) and <out>/<label>-<scene>.jpg.
 */
'use strict';
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { build, serve, harness, ready } = require('./bench.cjs');

const SCENES = [
  { name: 'one', query: 'score=7&lanes=6', keys: { 0: 'ArrowLeft' } },
  { name: 'six', query: 'score=255255&lanes=9', keys: { 0: 'ArrowLeft' } },
  { name: 'six-run', query: 'score=255255&lanes=9', keys: { 0: 'ArrowLeft', 8: 'ArrowLeft', 16: 'ArrowLeft' } },
  { name: 'obstacle', query: 'score=255255&lanes=9', keys: { 0: 'ArrowLeft' }, obstacle: { at: 0, bike: 0, ahead: 1.2, target: false } },
  { name: 'appear', query: 'score=255255&lanes=9', keys: { 0: 'ArrowLeft' }, obstacle: { at: 18, bike: 0, ahead: 1.5, target: true } },
];
const KEY_AT = 60;
const AFTER = 150;
const EVERY = 9;
const SHOTS_TO = 108;

function args() {
  const a = process.argv.slice(2);
  const o = { out: 'calm-out', only: null, label: 'after', query: '' };
  for (let i = 0; i < a.length; i++) {
    const k = a[i];
    const v = () => a[++i];
    if (k === '--dist') o.dist = v();
    else if (k === '--out') o.out = v();
    else if (k === '--only') o.only = v().split(',');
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
  const tmp = fs.mkdtempSync(path.join(o.out, 'tmp-'));
  const server = await serve(dist);
  const port = server.address().port;
  const browser = await chromium.launch({
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--disable-gpu-vsync'],
  });
  const W = 1280;
  const H = 720;
  for (const scene of SCENES) {
    if (o.only && !o.only.includes(scene.name)) continue;
    const context = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
    const page = await context.newPage();
    page.on('pageerror', (e) => console.error(`${scene.name}: ${e}`));
    await page.addInitScript(harness);
    await page.goto(`http://127.0.0.1:${port}/index.html?seed=3&quality=3&palette=ink&${scene.query}${o.query ? `&${o.query}` : ''}`);
    await ready(page);
    await page.evaluate(() => document.fonts.ready);
    await page.evaluate(() => { window.__bench.sync = () => {}; });
    const client = await context.newCDPSession(page);
    const rows = [];
    const shots = [];
    for (let f = 1; f <= KEY_AT + AFTER; f++) {
      const row = await page.evaluate(({ f, KEY_AT, obstacle }) => {
        const bb = window.battlebike;
        const s = bb.state;
        // Keep the road clear (bar our own obstacle), so nothing else is judged.
        for (let i = s.obstacles.length - 1; i >= 0; i--) if (s.obstacles[i].id !== 999999) s.obstacles.splice(i, 1);
        s.nextRowD = s.dist + 600;
        s.nextForkD = Math.max(s.nextForkD, s.dist + 600);
        s.nextRampD = Math.max(s.nextRampD, s.dist + 600);
        s.ramps.length = 0;
        if (obstacle && f === KEY_AT + obstacle.at) {
          const lane = (obstacle.target ? s.lead : Math.round(s.leadX)) + s.facing * obstacle.bike;
          s.obstacles.push({
            id: 999999, kind: 'barrel', row: 0, lane, d: s.dist + s.speed * obstacle.ahead, level: 2, size: 0.6,
            passed: false, v: 0, targetV: 0, targetLane: lane, signal: 0, think: 99,
          });
        }
        window.__bench.step(1);
        const lw = bb.tuning.laneWidth;
        const ob = s.obstacles.find((x) => x.id === 999999);
        const bikes = bb.bikes;
        return {
          f, t: +((f - KEY_AT) / 60).toFixed(4), score: s.score, alive: s.alive,
          calm: +(bb.view.calm ?? 0).toFixed(3),
          obstacleAhead: ob ? +((ob.d - s.dist) / s.speed).toFixed(3) : null,
          // lanes across the road: where the rules have each bike, and where it is drawn (its wander left out)
          rules: bikes.map((b) => +(b.laneX / lw).toFixed(4)),
          drawn: bikes.map((b) => +((b.x - b.drift) / lw).toFixed(4)),
          lean: bb.view.slots.map((sl) => +sl.lean.toFixed(4)),
          camX: +(bb.camera.position[0] / lw).toFixed(4),
        };
      }, { f, KEY_AT, obstacle: scene.obstacle });
      rows.push(row);
      const key = scene.keys[f - KEY_AT];
      if (key) await page.keyboard.press(key);
      if (f >= KEY_AT && (f - KEY_AT) % EVERY === 0 && f - KEY_AT <= SHOTS_TO) {
        const shot = await client.send('Page.captureScreenshot', { format: 'jpeg', quality: 70, clip: { x: 0, y: 300, width: W, height: 420, scale: 0.5 } });
        const file = path.join(tmp, `${scene.name}-${String(f).padStart(4, '0')}.jpg`);
        fs.writeFileSync(file, Buffer.from(shot.data, 'base64'));
        shots.push({ file, t: f - KEY_AT });
      }
    }
    const labelled = shots.map(({ file, t }) => {
      const out = file.replace('.jpg', '-l.jpg');
      execFileSync('convert', [file, '-fill', 'white', '-undercolor', '#000a', '-pointsize', '18', '-gravity', 'northwest', '-annotate', '+6+4',
        `${o.label}  ${scene.name}  +${((t / 60) * 1000).toFixed(0)} ms`, out]);
      return out;
    });
    const strip = path.join(o.out, `${o.label}-${scene.name}.jpg`);
    execFileSync('montage', [...labelled, '-tile', '3x', '-geometry', '+2+2', '-quality', '60', strip]);
    fs.writeFileSync(path.join(o.out, `${o.label}-${scene.name}.json`), JSON.stringify(rows.filter((r) => r.f >= KEY_AT - 1), null, 0));
    console.log(`\n${o.label} ${scene.name}: drawn minus rules lane (bike order front to back), calm`);
    for (const r of rows) {
      if (r.f < KEY_AT || (r.f - KEY_AT) % 6) continue;
      const ob = r.obstacleAhead === null ? '' : `  obstacle ${r.obstacleAhead}s`;
      console.log(`+${String(Math.round(r.t * 1000)).padStart(4)} ms  calm ${r.calm.toFixed(2)} ${r.drawn.map((x, i) => (x - r.rules[i]).toFixed(2).padStart(6)).join('')}${ob}  ${r.alive ? '' : ' (down)'}`);
    }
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
