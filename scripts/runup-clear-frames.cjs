#!/usr/bin/env node
/**
 * Frames of a jump ramp's run-up kept clear of obstacles (Ed, 2026-12-07), under the bench's deterministic
 * harness (fixed 60 Hz clock, seeded Math.random, SwiftShader). Each scene rides a seeded run held at one
 * number (so at its speed: 1,009 rides at about 65 m/s, 360,007 at about 100), the rules placing rows and
 * ramps as in play; the bikes move into the coming ramp's lane once it is placed. Frames are saved as the
 * ramp's foot comes 220, 150, 90 and 40 m ahead. `old` scenes use ?runupclear=0 (the old 40 m) to compare.
 *
 *   node scripts/runup-clear-frames.cjs [--dist DIR] [--out DIR] [--only name,name] [--size desktop|phone|both]
 *
 * Saves <out>/<size>-<scene>-<metres>m.png.
 */
'use strict';
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const { build, serve, harness, ready } = require('./bench.cjs');

const SIZES = {
  desktop: { width: 1280, height: 720, scale: 1 },
  phone: { width: 390, height: 844, scale: 1 },
};

const SCENES = [
  { name: 'clear-65', query: 'seed=11&score=1009', score: 1009 },
  { name: 'old-65', query: 'seed=11&score=1009&runupclear=0', score: 1009 },
  { name: 'clear-100', query: 'seed=11&score=360007', score: 360007 },
];
const AT = [220, 150, 90, 40];

function args() {
  const a = process.argv.slice(2);
  const o = { out: 'runup-clear-out', only: null, size: 'both' };
  for (let i = 0; i < a.length; i++) {
    const k = a[i];
    const v = () => a[++i];
    if (k === '--dist') o.dist = v();
    else if (k === '--out') o.out = v();
    else if (k === '--only') o.only = v().split(',');
    else if (k === '--size') o.size = v();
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
      const context = await browser.newContext({ viewport: { width: size.width, height: size.height }, deviceScaleFactor: size.scale });
      const page = await context.newPage();
      page.on('pageerror', (e) => console.error(`${scene.name}: ${e}`));
      await page.addInitScript(harness);
      await page.goto(`http://127.0.0.1:${port}/index.html?skip=1500&quality=3&palette=ink&${scene.query}`);
      await ready(page);
      await page.evaluate(() => document.fonts.ready);
      await page.evaluate(() => { window.__bench.sync = () => {}; });
      const client = await context.newCDPSession(page);
      let next = 0;
      let rampId = -1;
      for (let f = 1; f <= 60 * 120 && next < AT.length; f++) {
        const row = await page.evaluate((score) => {
          const s = window.battlebike.state;
          // Held at the scene's number: a hit is undone, so the speed stays put.
          s.alive = true;
          if (s.score !== score || s.factors.length !== 1) {
            s.score = score;
            s.factors = [{ p: score, e: 1 }];
          }
          const ramp = s.ramps.find((r) => !r.passed && r.d - s.dist > 30);
          if (ramp && s.lead === Math.round(s.leadX) && ramp.lane !== s.lead && ramp.d - s.dist < 330) s.lead += ramp.lane > s.lead ? 1 : -1;
          window.__bench.step(1);
          if (!ramp) return null;
          const onRunup = s.obstacles.filter((ob) => Math.abs(ob.lane - ramp.lane) < 0.6 && ob.d > ramp.d - 4.2 - (ramp.runup || 162) && ob.d < ramp.d).length;
          return { id: ramp.id, ahead: ramp.d - 4.2 - s.dist, runup: ramp.runup, lane: ramp.lane, lead: s.lead, speed: s.speed, onRunup };
        }, scene.score);
        if (!row) continue;
        if (rampId < 0 && row.ahead > AT[0] + 20) rampId = row.id;
        if (row.id !== rampId) continue;
        if (row.ahead <= AT[next]) {
          const shot = await client.send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: size.width, height: size.height, scale: 1 } });
          const file = path.join(o.out, `${sizeName}-${scene.name}-${AT[next]}m.png`);
          fs.writeFileSync(file, Buffer.from(shot.data, 'base64'));
          console.log(`${file}: foot ${row.ahead.toFixed(0)} m ahead, run-up ${row.runup.toFixed(0)} m, ${row.speed.toFixed(1)} m/s, lead ${row.lead} ramp lane ${row.lane}, ${row.onRunup} on the run-up`);
          next++;
        }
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
