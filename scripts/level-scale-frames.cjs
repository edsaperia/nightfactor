#!/usr/bin/env node
/**
 * Obstacle primes on a log scale (Ed, 2026-12-07, question 468): frames in play as it comes (no staging) at about
 * 10^4, 10^6 and just under a billion (hyperspace began at a billion until 2026-12-10; ten billion since), desktop and a phone held upright, on the
 * log scale and, for comparison, by place among the primes (?levels=index). Under the bench's deterministic
 * harness, as machine-frames.cjs; hits are shrugged off (the number put back) so the mix keeps coming.
 *
 *   node scripts/level-scale-frames.cjs [--dist DIR] [--out DIR] [--only name,name] [--size desktop|phone|both]
 */
'use strict';
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const { build, serve, harness } = require('./bench.cjs');

const SIZES = { desktop: { width: 1280, height: 720, scale: 1 }, phone: { width: 390, height: 844, scale: 2 } };

/**
 * Each shot: the road is cleared and ridden empty for a second (so no smash's light is left), then the rules plant
 * their own rows from 30 m ahead, as they
 * would anyway, only nearer, so the things in reading range are the rules' own mix (primes, kinds, two- and three-lane
 * pieces); the shot is taken `at` frames later. `count` shots a scene, each with fresh rows.
 */
const SHOTS = { at: 3, count: Number(process.env.SHOTS) || 3, from: 30 };
const SCENES = [];
for (const [label, n, palette] of [['1e4', 10007, 'ink'], ['1e6', 1000003, 'dusk'], ['1e9', 999999937, 'steel']]) {
  SCENES.push({ name: `log-${label}`, query: `score=${n}&palette=${palette}`, natural: true, stand: [] });
  SCENES.push({ name: `index-${label}`, query: `score=${n}&palette=${palette}&levels=index`, natural: true, stand: [], only: 'desktop' });
}

function args() {
  const a = process.argv.slice(2);
  const o = { out: 'level-scale-out', only: null, size: 'both' };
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
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--disable-gpu-vsync'] });
  const sizes = o.size === 'both' ? ['desktop', 'phone'] : [o.size];
  for (const sizeName of sizes) {
    const size = SIZES[sizeName];
    for (const scene of SCENES) {
      if (o.only && !o.only.includes(scene.name)) continue;
      if (scene.only && scene.only !== sizeName) continue;
      const context = await browser.newContext({ viewport: { width: size.width, height: size.height }, deviceScaleFactor: size.scale });
      const page = await context.newPage();
      page.on('pageerror', (e) => console.error(`${scene.name}: ${e}`));
      await page.addInitScript(harness);
      // The loading screen waits on frames and a worker the harness cannot hold: skip it (index.html honours this).
      await page.addInitScript(() => { window.__noLoader = true; });
      await page.goto(`http://127.0.0.1:${port}/index.html?seed=3&skip=600&quality=3&forks=0&${scene.query}`);
      await page.waitForFunction(() => window.battlebike && window.battlebike.view);
      await page.evaluate(() => document.fonts.ready);
      // The start banner (the controls) would cover the road in the first seconds.
      await page.addStyleTag({ content: '#banner { display: none !important; }' });
      await page.evaluate(() => { window.__bench.sync = () => {}; });
      // Let the first frames run (?skip rides the road on at the first one), then clear it (keeping a
      // smash wall) and stand the scene's things on it.
      await page.evaluate(() => window.__bench.step(5));
      if (!scene.natural) await page.evaluate(({ stand }) => {
        const s = window.battlebike.state;
        for (let i = s.obstacles.length - 1; i >= 0; i--) if (s.obstacles[i].wall === undefined) s.obstacles.splice(i, 1);
        const lane0 = s.lead;
        const put = (lane, ahead, level, kind) => {
          const o = { id: s.nextId++, kind, row: -1, lane, d: s.dist + ahead, level, size: 1, passed: false, v: 0, targetV: 0, targetLane: lane, signal: 0, think: 0 };
          s.obstacles.push(o);
          return o;
        };
        for (const [off, ahead, level, kind, ...more] of stand) {
          const lane = Math.max(s.roadLeft, Math.min(s.roadRight - more.length, lane0 + off));
          const cols = [put(lane, ahead, level, kind), ...more.map((p, i) => put(lane + 1 + i, ahead, p, kind))];
          if (cols.length === 2) {
            const [a, b] = cols;
            a.pair = b.id; a.pairLane = b.lane; b.pair = a.id; b.pairLane = a.lane;
          } else if (cols.length === 3) {
            for (const c of cols) { c.trio = cols.map((x) => x.id); c.trioLanes = cols.map((x) => x.lane); }
          }
        }
      }, { stand: scene.stand });
      const client = await context.newCDPSession(page);
      for (let k = 0; k < SHOTS.count; k++) {
        const clear = () => {
          const s = window.battlebike.state;
          s.obstacles.length = 0;
          s.walls.length = 0;
          s.nextRowD = s.dist + 1000;
        };
        for (let f = 0; f < 60; f++) await page.evaluate(clear).then(() => page.evaluate(() => window.__bench.step(1)));
        await page.evaluate((from) => {
          const s = window.battlebike.state;
          s.obstacles.length = 0;
          s.walls.length = 0;
          s.nextRowD = s.dist + from;
        }, SHOTS.from);
        for (let f = 1; f <= SHOTS.at; f++) {
          await page.evaluate(() => {
            const s = window.battlebike.state;
            window.__keep ??= { score: s.score, factors: JSON.stringify(s.factors) };
            if (s.score !== window.__keep.score) {
              s.score = window.__keep.score;
              s.factors = JSON.parse(window.__keep.factors);
            }
            s.alive = true;
            window.__bench.step(1);
          });
        }
        const shot = await client.send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: size.width, height: size.height, scale: size.scale } });
        const file = path.join(o.out, `${sizeName}-${scene.name}-${k + 1}.png`);
        fs.writeFileSync(file, Buffer.from(shot.data, 'base64'));
        const kinds = await page.evaluate(() => {
          const s = window.battlebike.state;
          return s.obstacles.filter((o) => o.d > s.dist && o.d < s.dist + 320).sort((a, b) => a.d - b.d).map((o) => `${o.kind} ${o.level} @${Math.round(o.d - s.dist)}m L${o.lane}`).join(', ');
        });
        console.log(`${file}: ${kinds}`);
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
