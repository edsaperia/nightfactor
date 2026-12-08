#!/usr/bin/env node
/**
 * Frames of the big machines in play (Ed, 2026-12-06), under the same deterministic harness as bench.cjs:
 * a fixed 60 Hz clock, seeded Math.random, SwiftShader. Like variety-frames.cjs: each scene clears the
 * road, stands chosen machines on it and keeps new rows away.
 *
 *   node scripts/machine-frames.cjs [--dist DIR] [--out DIR] [--only name,name] [--size desktop|phone|both]
 *
 * A thing stands as [lane offset from the lead bike, metres ahead, prime, kind] (one lane), with one more
 * prime for a two-lane piece (the column to its right), or two more for a three-lane titan.
 */
'use strict';
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const { build, serve, harness } = require('./bench.cjs');

const SIZES = { desktop: { width: 1280, height: 720, scale: 1 }, phone: { width: 390, height: 844, scale: 2 } };

const SCENES = [
  { name: 'industry-ink', query: 'score=97&palette=ink', shots: [6, 20], stand: [[-2, 40, 71, 'industry'], [1, 60, 73, 'industry'], [-1, 90, 79, 'industry'], [2, 115, 83, 'industry'], [-2, 140, 89, 'industry', 97]] },
  { name: 'industry-steel', query: 'score=97&palette=steel', shots: [6, 20], stand: [[1, 40, 67, 'industry'], [-2, 62, 71, 'industry', 73], [2, 90, 89, 'industry'], [-1, 118, 83, 'stack'], [1, 140, 79, 'industry']] },
  { name: 'war-ink', query: 'score=139&palette=ink', shots: [6, 20], stand: [[-2, 40, 101, 'war'], [1, 58, 103, 'war'], [-1, 82, 107, 'war', 109], [2, 110, 113, 'war'], [-2, 132, 127, 'war', 131]] },
  { name: 'war-jade', query: 'score=139&palette=jade', shots: [6, 20], stand: [[1, 40, 113, 'war'], [-2, 58, 127, 'war'], [1, 82, 131, 'war', 137], [-1, 110, 139, 'war'], [2, 132, 101, 'war']] },
  { name: 'titans-ink', query: 'score=200&palette=ink&lanes=7', shots: [8, 24], stand: [[-3, 46, 149, 'titan', 151, 157], [2, 70, 163, 'titan'], [-1, 100, 167, 'titan', 173], [1, 130, 179, 'titan', 181, 191]] },
  { name: 'titans-steel', query: 'score=200&palette=steel&lanes=7', shots: [8, 24], stand: [[1, 46, 193, 'titan', 197, 199], [-3, 66, 151, 'titan', 157], [-1, 100, 163, 'titan'], [-3, 130, 167, 'titan', 173, 179]] },
  // The formation riding past a three-lane titan: a pack of bikes in the open lanes beside it.
  { name: 'titan-pass', query: 'score=30&palette=ink&lanes=7', shots: [40, 62, 76, 86], stand: [[-3, 60, 151, 'titan', 157, 163], [-3, 130, 167, 'titan', 173, 179]] },
  // As it comes, no staging: titans spanning three lanes whenever they can (?trio=often), riding on at 200.
  // Colossi at a million with the footbridges and gantries standing aside (Ed, 2026-12-08, question 525): one every
  // 25 m from 40 m ahead, so some stand where a footbridge or gantry would be.
  { name: 'colossi-bridges', query: 'score=1000003&palette=ink', shots: [4, 60, 120], stand: Array.from({ length: 12 }, (_, i) => [i % 3 - 1, 40 + i * 25, 1000003, 'colossus']) },
  { name: 'natural-colossi', query: 'score=1000003&palette=dusk', natural: true, shots: [200, 320, 440, 560], stand: [] },
  { name: 'natural-titans', query: 'score=200&palette=dusk&trio=often', natural: true, shots: [200, 320, 440], stand: [] },
];

function args() {
  const a = process.argv.slice(2);
  const o = { out: 'machine-out', only: null, size: 'both' };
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
      const last = Math.max(...scene.shots);
      for (let f = 1; f <= last; f++) {
        await page.evaluate((natural) => {
          const s = window.battlebike.state;
          // Riding on as it comes: hits are shrugged off (the number and bikes put back), so the titans keep coming.
          if (natural) {
            window.__keep ??= { score: s.score, factors: JSON.stringify(s.factors), lead: s.lead };
            if (s.score !== window.__keep.score) {
              s.score = window.__keep.score;
              s.factors = JSON.parse(window.__keep.factors);
            }
          }
          if (!natural) {
            s.nextRowD = Math.max(s.nextRowD, s.dist + 600);
            s.nextRampD = Math.max(s.nextRampD, s.dist + 600);
          }
          s.alive = true;
          window.__bench.step(1);
        }, !!scene.natural);
        if (scene.shots.includes(f)) {
          const shot = await client.send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: size.width, height: size.height, scale: size.scale } });
          const file = path.join(o.out, `${sizeName}-${scene.name}-f${f}.png`);
          fs.writeFileSync(file, Buffer.from(shot.data, 'base64'));
          console.log(file);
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
