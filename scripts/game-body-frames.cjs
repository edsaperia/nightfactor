#!/usr/bin/env node
/**
 * Frames of the riders in play with the sculpted bodies (src/render/gameBodies.ts; Ed, 2026-12-08, question
 * 487), under the bench's deterministic harness: a lone rider doing a trick over a ramp, a pack, and a
 * formation at speed. A body goes on only while a rider is flying together as it changes machine, so each
 * scene changes the number once near the start. With --before, the same scenes with ?bodies=0.
 *
 *   node scripts/game-body-frames.cjs [--dist DIR] [--out DIR] [--only a,b] [--size desktop|phone|both] [--before]
 *
 * (Under the harness the clock stands still within a frame, so a body is sculpted in the frame it is wanted
 * and goes on at the very change of machine; in real time it takes some frames and goes on at the next one.)
 * Prints, per scene: the renderer's shader programs, triangles and draw calls, and what the bodies cost.
 */
'use strict';
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const { build, serve, harness, ready } = require('./bench.cjs');

const SIZES = { desktop: { width: 1280, height: 720, scale: 1 }, phone: { width: 390, height: 844, scale: 1 } };
const SCENES = [
  // 6 (a 2 and a 3) up to a lone 7, which does a superman over the ramp
  { name: 'trick', query: 'score=6&ramp=near&trick=superman', keys: [[20, 'ArrowUp']], shots: 'air' },
  // 7 up to 8: a pack of three 2s
  { name: 'pack', query: 'score=7', keys: [[20, 'ArrowUp']], shots: [90, 150] },
  // 1009 up to 1010 (2 × 5 × 101): three lanes at about 65 m/s
  { name: 'speed', query: 'score=1009', keys: [[20, 'ArrowUp']], shots: [90, 150] },
];

function args() {
  const a = process.argv.slice(2);
  const o = { out: 'game-body-out', only: null, size: 'both', before: false };
  for (let i = 0; i < a.length; i++) {
    const k = a[i];
    const v = () => a[++i];
    if (k === '--dist') o.dist = v();
    else if (k === '--out') o.out = v();
    else if (k === '--only') o.only = v().split(',');
    else if (k === '--size') o.size = v();
    else if (k === '--before') o.before = true;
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
  const tag = o.before ? 'before' : 'after';
  for (const sizeName of o.size === 'both' ? ['desktop', 'phone'] : [o.size]) {
    const size = SIZES[sizeName];
    for (const scene of SCENES) {
      if (o.only && !o.only.includes(scene.name)) continue;
      const context = await browser.newContext({ viewport: { width: size.width, height: size.height }, deviceScaleFactor: size.scale });
      const page = await context.newPage();
      page.on('pageerror', (e) => console.error(`${scene.name}: ${e}`));
      await page.addInitScript(harness);
      await page.addInitScript(() => { window.__noLoader = true; });
      await page.goto(`http://127.0.0.1:${port}/index.html?seed=3&skip=800&quality=3&palette=ink&${scene.query}${o.before ? '&bodies=0' : ''}`);
      await ready(page);
      await page.evaluate(() => document.fonts.ready);
      await page.evaluate(() => { window.__bench.sync = () => {}; });
      const client = await context.newCDPSession(page);
      let took = -1;
      const saved = [];
      for (let f = 1; f <= 600; f++) {
        for (const [at, key] of scene.keys) if (at === f) await page.keyboard.press(key);
        const air = await page.evaluate(() => {
          const s = window.battlebike.state;
          s.alive = true;
          // the road clear, but for the scene's ramp
          s.obstacles.length = 0;
          s.nextRowD = s.dist + 600;
          s.nextForkD = Math.max(s.nextForkD, s.dist + 600);
          window.__bench.step(1);
          return s.factors.some((b) => (b.air ?? 0) > 0);
        });
        if (air && took < 0) took = f;
        const shoot = scene.shots === 'air' ? took >= 0 && [12, 30, 48].includes(f - took) : scene.shots.includes(f);
        if (shoot) {
          const file = path.join(o.out, `${tag}-${sizeName}-${scene.name}-f${String(f).padStart(3, '0')}.png`);
          const shot = await client.send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: size.width, height: size.height, scale: 1 } });
          fs.writeFileSync(file, Buffer.from(shot.data, 'base64'));
          saved.push(file);
        }
        if (scene.shots === 'air' ? took >= 0 && f - took > 50 : f > Math.max(...scene.shots)) break;
      }
      // one more frame, counted whole (every pass: the scene, its reflection, the bloom)
      const info = await page.evaluate(() => {
        const r = window.battlebike.renderer;
        r.info.autoReset = false;
        r.info.reset();
        window.__bench.step(1);
        const out = { programs: r.info.programs.length, triangles: r.info.render.triangles, calls: r.info.render.calls, geometries: r.info.memory.geometries };
        r.info.autoReset = true;
        return { render: out, bodies: window.battlebike.gameBodies };
      });
      console.log(`${tag} ${sizeName} ${scene.name}: ${JSON.stringify(info)}`);
      for (const f of saved) console.log(`  ${f}`);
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
