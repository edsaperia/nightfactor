#!/usr/bin/env node
/**
 * The lane peel, measured: under the bench's deterministic harness (fixed 60 Hz clock, seeded
 * Math.random, SwiftShader) a formation changes lanes and, every frame, each bike's drawn lag behind
 * the rules' line is read from `battlebike.bikes` (in lanes; positive is behind, towards where it
 * came from). Frames are saved as JPEG and joined into one strip per scene.
 *
 *   node scripts/peel-frames.cjs [--dist DIR] [--out DIR] [--only name,name] [--label before|after] [--query peel=0]
 *
 * Scenes:
 *   six      six bikes (255255 = 3·5·7·11·13·17) on a 9-lane road, one lane left, road clear
 *   packs    360 = 5 · 3² · 2³ (three lanes, six riders), one lane left, road clear
 *   obstacle six bikes again, with a 2 standing 0.5 s ahead in the fifth bike's lane as they swipe
 *            (a 2 smashes on every one of them, so the run carries on and the swipe can be measured)
 *   double   six bikes, two lanes left in a row (a run across the lanes)
 *   two, six-run, two-run, sixteen, sixteen-run   2, 6 and 16 riders (2⁴·3⁴·5⁴·7⁴), one press or three
 *            0.13 s apart: the organic peel's comparison set (`--query peel=0` for the block peel before it)
 *
 * Writes <out>/<label>-<scene>.json (per-frame lags) and <out>/<label>-<scene>.jpg (the strip).
 */
'use strict';
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { build, serve, harness, ready } = require('./bench.cjs');

/** keys by frame after the swipe (`at`, default frame 60) */
const SCENES = [
  { name: 'six', query: 'score=255255&lanes=9', keys: { 0: 'ArrowLeft' } },
  // the organic peel's comparison set: 2, 6 and 16 riders, a single press and a run of three
  { name: 'two', query: 'score=6&lanes=6', keys: { 0: 'ArrowLeft' } },
  { name: 'two-run', query: 'score=6&lanes=6', keys: { 0: 'ArrowLeft', 8: 'ArrowLeft', 16: 'ArrowLeft' }, after: 72 },
  { name: 'six-run', query: 'score=255255&lanes=9', keys: { 0: 'ArrowLeft', 8: 'ArrowLeft', 16: 'ArrowLeft' }, after: 72 },
  // 16 riders: 2⁴ · 3⁴ · 5⁴ · 7⁴, four lanes of four
  { name: 'sixteen', query: 'score=1944810000&lanes=8', keys: { 0: 'ArrowLeft' } },
  { name: 'sixteen-run', query: 'score=1944810000&lanes=8', keys: { 0: 'ArrowLeft', 8: 'ArrowLeft', 16: 'ArrowLeft' }, after: 72 },
  { name: 'packs', query: 'score=360&lanes=6', keys: { 0: 'ArrowLeft' } },
  { name: 'obstacle', query: 'score=255255&lanes=9', keys: { 0: 'ArrowLeft' }, obstacle: { bike: 4, ahead: 0.5 } },
  { name: 'double', query: 'score=255255&lanes=9', keys: { 0: 'ArrowLeft', 4: 'ArrowLeft' } },
  // slow: 6 = 3 · 2 rides at 32 m/s
  { name: 'slow', query: 'score=6&lanes=6', keys: { 0: 'ArrowLeft' } },
  // a jumped bike: 30 = 5 · 3 · 2 over the near ramp (the 5 lands a 6), then a lane change
  { name: 'jumped', query: 'score=30&lanes=7&ramp=near', at: 300, keys: { 0: 'ArrowRight' }, keepRamps: true },
  // a forced shove: the rules' lead moved one lane with a squeeze, as when the road narrows
  { name: 'shove', query: 'score=255255&lanes=9', keys: {}, shove: true },
];
/** frames measured after the key, and every how many frames a picture goes into the strip */
const AFTER = 48;
const EVERY = 4;

function args() {
  const a = process.argv.slice(2);
  const o = { out: 'peel-out', only: null, label: 'after', query: '' };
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
    const KEY_AT = scene.at ?? 60;
    const context = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
    const page = await context.newPage();
    page.on('pageerror', (e) => console.error(`${scene.name}: ${e}`));
    await page.addInitScript(harness);
    await page.goto(`http://127.0.0.1:${port}/index.html?seed=3&quality=3&palette=ink&${scene.query}${o.query ? `&${o.query}` : ''}`);
    // The loading screen waits a frame before the game starts, and the harness holds frames until stepped.
      await ready(page);
    await page.evaluate(() => document.fonts.ready);
    await page.evaluate(() => { window.__bench.sync = () => {}; });
    const client = await context.newCDPSession(page);
    const rows = [];
    const shots = [];
    const after = scene.after ?? AFTER;
    /** each rider's set-off time after the first press, ms (the first frame its wait has run out) */
    const setOff = new Map();
    for (let f = 1; f <= KEY_AT + after; f++) {
      const row = await page.evaluate(({ f, KEY_AT, obstacle, keepRamps, shove }) => {
        const bb = window.battlebike;
        const s = bb.state;
        // Keep the road clear (bar our own obstacle), so nothing else is judged.
        for (let i = s.obstacles.length - 1; i >= 0; i--) if (s.obstacles[i].id !== 999999) s.obstacles.splice(i, 1);
        s.nextRowD = s.dist + 600;
        s.nextForkD = Math.max(s.nextForkD, s.dist + 600);
        if (!keepRamps) s.nextRampD = Math.max(s.nextRampD, s.dist + 600);
        if (shove && f === KEY_AT) {
          s.lead -= 1;
          bb.view.handle([{ type: 'squeeze', dir: -1 }], s);
        }
        if (obstacle && f === KEY_AT) {
          s.obstacles.push({
            id: 999999, kind: 'barrel', row: 0, lane: s.lead + s.facing * obstacle.bike,
            d: s.dist + s.speed * obstacle.ahead, level: 2, size: 0.6, passed: false, v: 0, targetV: 0,
            targetLane: s.lead + s.facing * obstacle.bike, signal: 0, think: 99,
          });
        }
        window.__bench.step(1);
        const lw = bb.tuning.laneWidth ?? 2.4;
        // every rider: its place (slot, across, back), whether it is still waiting, and its own lag
        const riders = [];
        bb.view.slots.forEach((slot, si) => slot.pack.forEach((r) => {
          if (r.leave < 0) riders.push({ si, ox: +r.ox.toFixed(2), oz: +r.oz.toFixed(2), head: r.head, wait: r.hold > 0, lag: +(r.lag / lw).toFixed(3) });
        }));
        const ob = s.obstacles.find((x) => x.id === 999999);
        return {
          f, t: +((f - KEY_AT) / 60).toFixed(4), score: s.score, alive: s.alive,
          obstacleAhead: ob ? +((ob.d - s.dist) / s.speed).toFixed(3) : null,
          // + is behind the line (towards where the bike came from) when moving left (x falling)
          lags: bb.bikes.map((b) => +((b.lag ?? 0) / lw).toFixed(3)),
          jackets: s.factors.map((x) => x.p),
          dirLags: bb.bikes.map((b) => b.lag),
          lineX: bb.bikes.map((b) => +b.lineX.toFixed(3)),
          riders,
        };
      }, { f, KEY_AT, obstacle: scene.obstacle, keepRamps: scene.keepRamps, shove: scene.shove });
      rows.push(row);
      if (f >= KEY_AT) for (const r of row.riders) {
        const k = `${r.si}:${r.head}`;
        if (!setOff.has(k) && !r.wait && Math.abs(r.lag) > 0.02) setOff.set(k, { ...r, ms: Math.round(((f - KEY_AT) * 1000) / 60) });
      }
      const key = scene.keys[f - KEY_AT];
      if (key) await page.keyboard.press(key);
      if (f >= KEY_AT && (f - KEY_AT) % EVERY === 0 && f - KEY_AT <= Math.min(after - 8, scene.after ? 56 : 40)) {
        const shot = await client.send('Page.captureScreenshot', { format: 'jpeg', quality: 70, clip: { x: 0, y: 300, width: W, height: 420, scale: 0.5 } });
        const file = path.join(tmp, `${scene.name}-${String(f).padStart(4, '0')}.jpg`);
        fs.writeFileSync(file, Buffer.from(shot.data, 'base64'));
        shots.push({ file, t: f - KEY_AT });
      }
    }
    // Label each frame with its time since the swipe, and stack them two across.
    const labelled = shots.map(({ file, t }) => {
      const out = file.replace('.jpg', '-l.jpg');
      execFileSync('convert', [file, '-fill', 'white', '-undercolor', '#000a', '-pointsize', '18', '-gravity', 'northwest', '-annotate', '+6+4',
        `${o.label}  ${scene.name}  +${((t / 60) * 1000).toFixed(0)} ms`, out]);
      return out;
    });
    const strip = path.join(o.out, `${o.label}-${scene.name}.jpg`);
    execFileSync('montage', [...labelled, '-tile', '2x', '-geometry', '+2+2', '-quality', '62', strip]);
    fs.writeFileSync(path.join(o.out, `${o.label}-${scene.name}.json`), JSON.stringify(rows.filter((r) => r.f >= KEY_AT - 1), null, 0));
    // A table of the lags, one row per two frames, in lanes.
    console.log(`\n${o.label} ${scene.name}: drawn lag behind the line, lanes (bike order front to back)`);
    for (const r of rows) {
      if (r.f < KEY_AT || (r.f - KEY_AT) % 2) continue;
      const ob = r.obstacleAhead === null ? '' : `  obstacle ${r.obstacleAhead}s`;
      console.log(`+${String(Math.round(r.t * 1000)).padStart(4)} ms  ${r.lags.map((x) => x.toFixed(2).padStart(6)).join('')}${ob}  score ${r.score} [${r.jackets.join(' ')}]${r.alive ? '' : ' (down)'}`);
    }
    const offs = [...setOff.values()].sort((a, b) => a.ms - b.ms);
    console.log(`set off (ms after the press, slot/across/back): ${offs.map((r) => `${r.ms}(${r.si}/${r.ox}/${r.oz})`).join(' ')}`);
    const peak = rows.reduce((m, r) => Math.max(m, ...r.lags.map(Math.abs)), 0);
    console.log(`peak |lag| ${peak.toFixed(3)} lanes; strip ${strip}`);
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
