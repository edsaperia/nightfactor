#!/usr/bin/env node
/**
 * Frames of a jump ramp and its run-up in play (src/render/ramps.ts, runup.ts), under the bench's deterministic
 * harness (fixed 60 Hz clock, seeded Math.random, SwiftShader): at a low number in the city and in hyperspace.
 * Each scene holds its number (one bike, a prime) until the jump, steers into the coming ramp's lane, keeps the
 * bikes from harm (whatever is about to meet the lead bike is taken off the road), and saves:
 * - frames as the ramp's foot comes 150, 60 and 15 m ahead;
 * - a strip of six frames, 3 frames (1/20 s) apart, from 75 m ahead, cropped to the lane ahead, to show the ripple moving;
 * - a frame 0.9 s after the jump lands (the jumped bike's jacket).
 *
 *   node scripts/ramp-ripple-frames.cjs [--dist DIR] [--out DIR] [--only name,name] [--size desktop|phone|both] [--tag before]
 *
 * Saves <out>/<tag>-<size>-<scene>-<what>.jpg and the strip <out>/<tag>-<size>-<scene>-strip.jpg.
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

const SCENES = [
  { name: 'low', query: 'seed=7&score=5', score: 5, hyper: false },
  { name: 'hyper', query: 'seed=7&score=1000000000039&hyperspace=near', score: 1000000000039, hyper: true },
];
const AT = [150, 60, 15];
const STRIP_AT = 75;
const STRIP_N = 6;
const STRIP_GAP = 3;

function args() {
  const a = process.argv.slice(2);
  const o = { out: 'frames/ramp-ripple', only: null, size: 'both', tag: 'after' };
  for (let i = 0; i < a.length; i++) {
    const k = a[i];
    const v = () => a[++i];
    if (k === '--dist') o.dist = v();
    else if (k === '--out') o.out = v();
    else if (k === '--only') o.only = v().split(',');
    else if (k === '--size') o.size = v();
    else if (k === '--tag') o.tag = v();
    else throw new Error(`unknown option ${k}`);
  }
  return o;
}

async function main() {
  const o = args();
  const dist = path.resolve(o.dist || build());
  fs.mkdirSync(o.out, { recursive: true });
  const tmp = fs.mkdtempSync(path.join(require('os').tmpdir(), 'ramp-ripple-'));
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
      await page.goto(`http://127.0.0.1:${port}/index.html?quality=3&palette=ink&notitle=1&${scene.query}`);
      await ready(page);
      await page.evaluate(() => document.fonts.ready);
      await page.evaluate(() => { window.__bench.sync = () => {}; });
      const client = await context.newCDPSession(page);
      const shoot = async (file) => {
        const shot = await client.send('Page.captureScreenshot', { format: 'jpeg', quality: 80, clip: { x: 0, y: 0, width: size.width, height: size.height, scale: 1 } });
        fs.writeFileSync(file, Buffer.from(shot.data, 'base64'));
      };
      // Held at the number (until the jump), kept from harm, and (in hyperspace) well into the strip before a ramp counts.
      const setup = `window.__hold = (s) => {
        s.alive = true;
        if (!window.__jumped && (s.score !== ${scene.score} || s.factors.length !== 1)) { s.score = ${scene.score}; s.factors = [{ p: ${scene.score}, e: 1 }]; }
        s.obstacles = s.obstacles.filter((ob) => !(ob.d - s.dist > -5 && ob.d - s.dist < 300));
      };
      window.__eligible = (s, r) => r.d - 4.2 - s.dist > 30 && (!${scene.hyper} || (s.hyperspace.length && r.d - 300 - (r.runup || 160) > s.hyperspace[0].from));`;
      await page.evaluate(setup);
      const found = await page.evaluate(() => {
        const bb = window.battlebike;
        for (let i = 0; i < 60 * 240; i++) {
          const s = bb.state;
          const r = s.ramps.find((x) => !x.passed && window.__eligible(s, x));
          if (r && r.d - 4.2 - s.dist <= 262) return { id: r.id, lane: r.lane };
          bb.advance(1, window.__hold);
        }
        return null;
      });
      if (!found) { console.log(`${sizeName} ${scene.name}: no ramp found`); await context.close(); continue; }
      let next = 0;
      let strip = -1;
      const stripFiles = [];
      let landedAt = -1;
      for (let f = 1; f <= 60 * 12; f++) {
        const row = await page.evaluate((id) => {
          const s = window.battlebike.state;
          window.__hold(s);
          const ramp = s.ramps.find((r) => r.id === id);
          if (ramp && !window.__jumped && s.lead === Math.round(s.leadX) && ramp.lane !== s.lead) s.lead += ramp.lane > s.lead ? 1 : -1;
          window.__bench.step(1);
          if (s.factors.some((b) => b.jumpedFrom !== undefined)) window.__jumped = true;
          const air = s.factors.some((b) => b.air > 0);
          return { ahead: ramp ? ramp.d - 4.2 - s.dist : -999, speed: s.speed, jumped: !!window.__jumped, air, score: s.score, respawns: s.respawns };
        }, found.id);
        if (next < AT.length && row.ahead <= AT[next]) {
          const file = path.join(o.out, `${o.tag}-${sizeName}-${scene.name}-${AT[next]}m.jpg`);
          await shoot(file);
          console.log(`${file}: foot ${row.ahead.toFixed(0)} m ahead, ${row.speed.toFixed(1)} m/s${row.respawns ? `, after ${row.respawns} wipeout(s)` : ''}`);
          next++;
        }
        if (strip < 0 && row.ahead <= STRIP_AT) strip = f;
        if (strip > 0 && stripFiles.length < STRIP_N && (f - strip) % STRIP_GAP === 0) {
          const file = path.join(tmp, `${stripFiles.length}.png`);
          await shoot(file);
          stripFiles.push(file);
        }
        if (row.jumped && landedAt < 0 && row.ahead < -40) landedAt = f;
        if (landedAt > 0 && f - landedAt === 54) {
          const file = path.join(o.out, `${o.tag}-${sizeName}-${scene.name}-landed.jpg`);
          await shoot(file);
          console.log(`${file}: after the jump, score ${row.score}`);
          break;
        }
      }
      if (stripFiles.length === STRIP_N) {
        const file = path.join(o.out, `${o.tag}-${sizeName}-${scene.name}-strip.jpg`);
        // Each frame cropped to the road ahead (the middle of the screen) and laid side by side.
        const crop = sizeName === 'phone' ? '280x380+55+380' : '520x330+380+370';
        const resize = '100%';
        execFileSync('convert', [...stripFiles.flatMap((p) => ['(', p, '-crop', crop, '+repage', '-resize', resize, ')']), '+append', '-quality', '78', file]);
        console.log(`${file}: ${STRIP_N} frames ${STRIP_GAP} apart`);
      }
      await context.close();
    }
  }
  await browser.close();
  server.close();
  fs.rmSync(tmp, { recursive: true, force: true });
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
