#!/usr/bin/env node
/**
 * Frames of the bigger jumps and the lone jumper's tricks (Ed, 2026-12-06), under the bench's
 * deterministic harness (a fixed 60 Hz clock, seeded Math.random, SwiftShader). Each scene stands a
 * jump ramp in the lead bike's lane (?ramp=near), keeps the rest of the road clear, and saves a frame
 * every few frames from take-off until the landing has settled.
 *
 *   node scripts/jump-frames.cjs [--dist DIR] [--out DIR] [--only name,name] [--size desktop|phone|both] [--every N]
 *
 * The `fast-road` scene (a lone 1009, about 65 m/s) clears only the road before the ramp and leaves everything the rules
 * place after it, to show the ramp's lane clear for the whole flight.
 *
 * Saves <out>/<size>-<scene>-f<frame>.png and <out>/<size>-<scene>.json (air, frame by frame).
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

/** name and address; every scene starts on a lone 7 unless it says otherwise */
const SCENES = [
  { name: 'plain-pack', query: 'score=4' },
  // Packs take the ramp one rider after another (Ed, 2026-12-07): three riders, and five.
  { name: 'pack-3', query: 'score=8' },
  { name: 'pack-5', query: 'score=32' },
  { name: 'old-height', query: 'score=4&jump=0' },
  { name: 'backflip', query: 'score=7&trick=backflip' },
  { name: 'barrel', query: 'score=7&trick=barrel' },
  { name: 'spin', query: 'score=7&trick=spin' },
  { name: 'superman', query: 'score=7&trick=superman' },
  { name: 'nohander', query: 'score=7&trick=nohander' },
  { name: 'heelclick', query: 'score=7&trick=heelclick' },
  { name: 'formation', query: 'score=30&trick=barrel' },
  { name: 'fast-road', query: 'score=1009', keep: true },
  // The bike ladder's new classes (Ed, 2026-12-07): a trick on each.
  { name: 'exo-heelclick', query: 'score=1009&trick=heelclick' },
  { name: 'hover-superman', query: 'score=100003&trick=superman' },
  { name: 'phase-spin', query: 'score=10000019&trick=spin' },
  { name: 'light-backflip', query: 'score=10000000019&trick=backflip' },
  { name: 'star-barrel', query: 'score=10000000000037&trick=barrel' },
];

function args() {
  const a = process.argv.slice(2);
  const o = { out: 'jump-out', only: null, size: 'both', every: 3 };
  for (let i = 0; i < a.length; i++) {
    const k = a[i];
    const v = () => a[++i];
    if (k === '--dist') o.dist = v();
    else if (k === '--out') o.out = v();
    else if (k === '--only') o.only = v().split(',');
    else if (k === '--size') o.size = v();
    else if (k === '--every') o.every = Number(v());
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
      await page.goto(`http://127.0.0.1:${port}/index.html?seed=3&skip=800&quality=3&palette=ink&ramp=near&${scene.query}`);
      await ready(page);
      await page.evaluate(() => document.fonts.ready);
      await page.evaluate(() => { window.__bench.sync = () => {}; });
      const client = await context.newCDPSession(page);
      const log = [];
      let took = -1;
      let landed = -1;
      for (let f = 1; f <= 2400; f++) {
        const row = await page.evaluate((keep) => {
          const s = window.battlebike.state;
          s.alive = true;
          // Keep the road clear of everything but the ramp the scene stands on it (unless the scene keeps the road).
          if (keep) {
            // Only the road before the ramp is cleared (so nothing stops the bike reaching it); what stands after it is the rules' own.
            const ramp = s.ramps.find((r) => !r.passed);
            if (ramp) for (let i = s.obstacles.length - 1; i >= 0; i--) if (s.obstacles[i].d < ramp.d - 1) s.obstacles.splice(i, 1);
          } else {
            s.obstacles.length = 0;
            s.nextRowD = s.dist + 600;
            s.nextForkD = Math.max(s.nextForkD, s.dist + 600);
            s.nextRampD = Math.max(s.nextRampD, s.dist + 600);
          }
          window.__bench.step(1);
          return { air: s.factors.map((b) => +(b.air ?? 0).toFixed(3)), score: s.score, speed: +s.speed.toFixed(2) };
        }, !!scene.keep);
        log.push({ frame: f, ...row });
        const inAir = row.air.some((a) => a > 0);
        if (inAir && took < 0) took = f;
        if (!inAir && took >= 0 && landed < 0) landed = f;
        if (took >= 0 && (f - took) % o.every === 0) {
          const shot = await client.send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: size.width, height: size.height, scale: 1 } });
          fs.writeFileSync(path.join(o.out, `${sizeName}-${scene.name}-f${String(f - took).padStart(3, '0')}.png`), Buffer.from(shot.data, 'base64'));
        }
        if (landed >= 0 && f > landed + 36) break;
      }
      fs.writeFileSync(path.join(o.out, `${sizeName}-${scene.name}.json`), JSON.stringify({ took, landed, log }, null, 1));
      console.log(`${sizeName} ${scene.name}: take-off at frame ${took}, landing at ${landed}`);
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
