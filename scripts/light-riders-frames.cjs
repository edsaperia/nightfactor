#!/usr/bin/env node
/**
 * The riders in hyperspace (Ed, 2026-12-08, question 497: the bikes fade out and the riders are figures of
 * pure light): frames under the bench's deterministic harness, on desktop (1280 × 720) and a phone held
 * upright (390 × 844), as JPEG:
 *
 * - entering at ten billion, where hyperspace begins since 2026-12-10, question 568 (`?hyperspace=near&score=10000000005`):
 *   the machines streaming away tail first and the figures gathering, then riding, leaning about 18°;
 * - at 100 trillion (flat, half turned to glitter) and at the top (`score=9007199254740881`, all glitter);
 * - leaving below 5 billion (`score=999999937`, the strip's end follows about 740 m on): the bikes re-forming
 *   round the figures, in the era the number has fallen to;
 * - the pause screen in hyperspace.
 *
 * Nothing in the road within 40 m of the bikes (so the formation keeps its number while it is filmed). Each
 * file is named by frame, number and the drawing's era; `programs.json` has the shader programs before and
 * after the riders change into figures (renderer.info.programs).
 *
 *   node scripts/light-riders-frames.cjs [--dist DIR] [--out DIR] [--size desktop|phone]
 */
'use strict';
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const { build, serve, harness } = require('./bench.cjs');

const SIZES = { desktop: { width: 1280, height: 720, scale: 1 }, phone: { width: 390, height: 844, scale: 2 } };
const RIDES = [
  { name: 'enter-1e10', score: 10000000005, shots: [150, 200, 215, 225, 240, 280] },
  { name: 'glitter-1e14', score: 100000000000031, shots: [300] },
  { name: 'top', score: 9007199254740881, shots: [300] },
  { name: 'leave-below-5e9', score: 999999937, shots: [280, 480, 510, 530, 550, 580, 640] },
  { name: 'pause', score: 10000000005, shots: [], pauseAt: 300 },
];

function args() {
  const a = process.argv.slice(2);
  const o = { out: 'frames/light-riders' };
  for (let i = 0; i < a.length; i++) {
    const k = a[i];
    if (k === '--dist') o.dist = a[++i];
    else if (k === '--out') o.out = a[++i];
    else if (k === '--size') o.size = a[++i];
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
  const programs = [];
  for (const sizeName of o.size ? [o.size] : ['desktop', 'phone']) {
    const size = SIZES[sizeName];
    for (const ride of RIDES) {
      const context = await browser.newContext({ viewport: { width: size.width, height: size.height }, deviceScaleFactor: size.scale });
      const page = await context.newPage();
      page.on('pageerror', (e) => console.error(`${ride.name}: ${e}`));
      await page.addInitScript(harness);
      await page.addInitScript(() => { window.__noLoader = true; });
      await page.goto(`http://127.0.0.1:${port}/index.html?seed=5&quality=3&forks=0&palette=ink&hyperspace=near&score=${ride.score}`);
      await page.waitForFunction(() => window.battlebike && window.battlebike.view);
      await page.evaluate(() => document.fonts.ready);
      await page.addStyleTag({ content: '#banner { display: none !important; }' });
      await page.evaluate(() => { window.__bench.sync = () => {}; });
      const client = await context.newCDPSession(page);
      const shot = async (label) => {
        const info = await page.evaluate(() => ({ score: window.battlebike.state.score, era: window.battlebike.view.era }));
        const s = await client.send('Page.captureScreenshot', { format: 'jpeg', quality: 78, clip: { x: 0, y: 0, width: size.width, height: size.height, scale: 1 } });
        const file = path.join(o.out, `${sizeName}-${ride.name}-${label}-${info.score}-${info.era}.jpg`);
        fs.writeFileSync(file, Buffer.from(s.data, 'base64'));
        console.log(file);
      };
      const last = Math.max(...ride.shots, ride.pauseAt ? ride.pauseAt + 90 : 0);
      let wasEra = '';
      let before = 0;
      for (let f = 1; f <= last; f++) {
        const st = await page.evaluate(() => {
          const s = window.battlebike.state;
          s.alive = true;
          s.obstacles = s.obstacles.filter((x) => x.d > s.dist + 40);
          window.__bench.step(1);
          const v = window.battlebike.view;
          return { era: v.era, programs: v.renderer.info.programs.length };
        });
        if (st.era === 'figure' && wasEra && wasEra !== 'figure') before = st.programs;
        if (st.era === 'figure' && before && f % 60 === 0) programs.push({ size: sizeName, ride: ride.name, frame: f, programsBefore: before, programsNow: st.programs });
        wasEra = st.era;
        if (ride.shots.includes(f)) await shot(`f${String(f).padStart(4, '0')}`);
        if (ride.pauseAt === f) await page.keyboard.press('Escape');
      }
      if (ride.pauseAt) await shot('paused');
      await context.close();
    }
  }
  fs.writeFileSync(path.join(o.out, 'programs.json'), JSON.stringify(programs, null, 1));
  await browser.close();
  server.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
