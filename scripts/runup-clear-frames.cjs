#!/usr/bin/env node
/**
 * Frames of a jump ramp's run-up kept clear of obstacles (Ed, 2026-12-07), under the bench's deterministic
 * harness (fixed 60 Hz clock, seeded Math.random, SwiftShader). Each scene rides a seeded run held at one
 * number (so at its speed: 1,009 rides at about 65 m/s, 360,007 at about 100), the rules placing rows and
 * ramps as in play; the bikes move into the coming ramp's lane once it is placed. Frames are saved as the
 * ramp's foot comes 230, 150, 90 and 45 m ahead (the rules are fast-forwarded to 260 m first, undrawn). `old` scenes use ?runupclear=0 (the old 40 m) to compare.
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

// Seed 31, 3,500 m in: with the old 40 m a spire stands on the second ramp's run-up, 40 m before the ramp
// (found by riding the same seed in the rules); with the run-up kept clear, nothing does.
const SCENES = [
  { name: 'clear-65', query: 'seed=31&score=1009&skip=3500', score: 1009 },
  { name: 'old-65', query: 'seed=31&score=1009&skip=3500&runupclear=0', score: 1009 },
  { name: 'clear-100', query: 'seed=23&score=360007&skip=4500', score: 360007 },
];
const AT = [230, 150, 90, 45];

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
      // Fast-forward the rules (held at the scene's number) until the next ramp's foot is 260 m ahead, then draw.
      const hold = `(s) => { s.alive = true; if (s.score !== ${scene.score} || s.factors.length !== 1) { s.score = ${scene.score}; s.factors = [{ p: ${scene.score}, e: 1 }]; } }`;
      const found = await page.evaluate((holdSrc) => {
        const hold = eval(holdSrc);
        const bb = window.battlebike;
        for (let i = 0; i < 60 * 60; i++) {
          const s = bb.state;
          const r = s.ramps.find((x) => !x.passed && x.d - 4.2 - s.dist > 30);
          if (r && r.d - 4.2 - s.dist <= 262) return { id: r.id, lane: r.lane };
          bb.advance(1, hold);
        }
        return null;
      }, hold);
      if (!found) { console.log(`${scene.name}: no ramp found`); await context.close(); continue; }
      let next = 0;
      for (let f = 1; f <= 60 * 8 && next < AT.length; f++) {
        const row = await page.evaluate(([holdSrc, id]) => {
          const s = window.battlebike.state;
          eval(holdSrc)(s);
          const ramp = s.ramps.find((r) => r.id === id);
          // Into the ramp's lane, so the run-up is ridden.
          if (ramp && s.lead === Math.round(s.leadX) && ramp.lane !== s.lead) s.lead += ramp.lane > s.lead ? 1 : -1;
          window.__bench.step(1);
          if (!ramp) return null;
          const length = ramp.runup || 162.5;
          const onRunup = s.obstacles.filter((ob) => Math.abs(ob.lane - ramp.lane) < 0.6 && ob.d > ramp.d - 4.2 - length && ob.d < ramp.d).map((ob) => `${ob.kind}@${(ramp.d - ob.d).toFixed(0)}`);
          return { ahead: ramp.d - 4.2 - s.dist, length, lane: ramp.lane, lead: s.lead, speed: s.speed, onRunup };
        }, [hold, found.id]);
        if (!row) break;
        if (row.ahead <= AT[next]) {
          const shot = await client.send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: size.width, height: size.height, scale: 1 } });
          const file = path.join(o.out, `${sizeName}-${scene.name}-${AT[next]}m.png`);
          fs.writeFileSync(file, Buffer.from(shot.data, 'base64'));
          console.log(`${file}: foot ${row.ahead.toFixed(0)} m ahead, run-up ${row.length.toFixed(0)} m, ${row.speed.toFixed(1)} m/s, lead ${row.lead} ramp lane ${row.lane}, on the run-up: ${row.onRunup.join(' ') || 'nothing'}`);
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
