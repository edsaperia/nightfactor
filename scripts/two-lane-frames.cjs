#!/usr/bin/env node
/**
 * Two-lane pieces as they come (Ed, 2026-12-07, question 478), under the bench's deterministic harness: rides a
 * seeded run with the number held (hits shrugged off) and saves a frame each time a two-lane piece is about 20 m
 * ahead, as <out>/two-lane-<number>-<k>.png.
 *
 *   node scripts/two-lane-frames.cjs OUT [number=1000003] [frames=3]
 */
'use strict';
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const { build, serve, harness } = require('./bench.cjs');
const out = process.argv[2];
const score = process.argv[3] ?? '1000003';
const want = Number(process.argv[4] ?? 3);
(async () => {
  const dist = path.resolve(build());
  fs.mkdirSync(out, { recursive: true });
  const server = await serve(dist);
  const port = server.address().port;
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--disable-gpu-vsync'] });
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  page.on('pageerror', (e) => console.error(`${e}`));
  await page.addInitScript(harness);
  await page.addInitScript(() => { window.__noLoader = true; });
  await page.goto(`http://127.0.0.1:${port}/index.html?seed=5&skip=600&quality=3&palette=ink&score=${score}`);
  await page.waitForFunction(() => window.battlebike && window.battlebike.view);
  await page.evaluate(() => document.fonts.ready);
  await page.addStyleTag({ content: '#banner { display: none !important; }' });
  await page.evaluate(() => { window.__bench.sync = () => {}; });
  const client = await context.newCDPSession(page);
  // One frame of the game: the number held (hits shrugged off), and the nearest two-lane piece ahead.
  const frame = (k) => page.evaluate((k) => {
    const s = window.battlebike.state;
    window.__keep ??= { score: s.score, factors: JSON.stringify(s.factors) };
    if (s.score !== window.__keep.score) { s.score = window.__keep.score; s.factors = JSON.parse(window.__keep.factors); }
    s.alive = true;
    // Only what is above the number can hit a lone prime rider: taken away, so no wipeout shot gets in the way.
    for (let i = s.obstacles.length - 1; i >= 0; i--) if (s.obstacles[i].level > s.score && s.obstacles[i].pair === undefined) s.obstacles.splice(i, 1);
    window.__bench.step(k);
    // Below the spires (a car, a lorry, a machine pair) by preference; spires too after a while.
    const o = s.obstacles.filter((o) => o.pair !== undefined && !o.trio && o.pairLane > o.lane && o.d > s.dist + 12 && (o.level < 200 || window.__bench.frame > 4000)).sort((a, b) => a.d - b.d)[0];
    if (!o) return null;
    const p = s.obstacles.find((x) => x.id === o.pair);
    return { id: o.id, kind: o.kind, levels: [o.level, p && p.level], ahead: o.d - s.dist, lane: o.lane, lead: s.leadX };
  }, k);
  let n = 0;
  const taken = new Set();
  // Software GL draws a full frame in about half a second: seek small and coarse (15 frames a second, 320 x 180),
  // then ride the last stretch at full size.
  for (let f = 0; f < 20000 && n < want; f++) {
    await page.setViewportSize({ width: 320, height: 180 });
    await page.evaluate(() => { window.__benchFps = 15; });
    let hit = await frame(1);
    if (!hit || taken.has(hit.id) || hit.ahead > 220) continue;
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.evaluate(() => { window.__benchFps = 60; });
    while (hit && hit.ahead > 20) hit = await frame(1);
    if (!hit) continue;
    taken.add(hit.id);
    await frame(1);
    n++;
    const shot = await client.send('Page.captureScreenshot', { format: 'png' });
    const file = path.join(out, `two-lane-${score}-${n}.png`);
    fs.writeFileSync(file, Buffer.from(shot.data, 'base64'));
    console.log(file, JSON.stringify(hit));
  }
  await browser.close();
  server.close();
})().catch((e) => { console.error(e); process.exit(1); });
