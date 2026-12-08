#!/usr/bin/env node
/**
 * The High Score as a dot matrix, and its flames at your peak (Ed, 2026-12-08, question 512): frames of
 * the bottom left at the peak (flames), on leaving it (dying down), off it (dots alone), on coming back
 * (the flare), with a long number at the ceiling, and in hyperspace (the neon glitch), on a phone, a desktop and a phone on its side.
 *
 *   node scripts/peakfx-frames.cjs [--dist DIR] [--out DIR] [--size phone|desktop|landscape|all]
 *
 * Real time, not the bench's harness (the flames step on the page's own clock). Saves
 * <out>/<size>-<scene>.png (the bottom left, cropped) and <size>-full.png, and prints the dot grid
 * (src/scoreDots.ts) and whether the flames were alight for each.
 */
'use strict';
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const { build, serve } = require('./bench.cjs');

const SIZES = {
  phone: { width: 390, height: 844, scale: 3 },
  desktop: { width: 1280, height: 720, scale: 1 },
  landscape: { width: 844, height: 390, scale: 2 },
};

async function main() {
  const a = process.argv.slice(2);
  const o = { out: 'frames/peakfx', size: 'all' };
  for (let i = 0; i < a.length; i++) {
    if (a[i] === '--dist') o.dist = a[++i];
    else if (a[i] === '--out') o.out = a[++i];
    else if (a[i] === '--size') o.size = a[++i];
  }
  const dist = path.resolve(o.dist || build());
  fs.mkdirSync(o.out, { recursive: true });
  const server = await serve(dist);
  const port = server.address().port;
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  for (const [sizeName, size] of Object.entries(SIZES)) {
    if (o.size !== 'all' && o.size !== sizeName) continue;
    const context = await browser.newContext({ viewport: { width: size.width, height: size.height }, deviceScaleFactor: size.scale });
    const page = await context.newPage();
    page.on('pageerror', (e) => console.error(`${sizeName}: ${e}`));
    const clip = { x: 0, y: size.height - 150, width: Math.min(size.width, 420), height: 150 };
    const shot = async (name) => {
      await page.screenshot({ path: path.join(o.out, `${sizeName}-${name}.png`), clip });
      const info = await page.evaluate(() => window.battlebike.scoreDots);
      console.log(`${sizeName} ${name}: ${JSON.stringify(info)}`);
    };
    const open = async (query) => {
      await page.goto(`http://127.0.0.1:${port}/index.html?seed=3&quality=0&palette=ink&nowarm&${query}`);
      await page.waitForFunction(() => window.battlebike && window.battlebike.scoreDots.cols > 0, null, { timeout: 60000 });
      await page.waitForTimeout(1500);
    };
    await open('score=30');
    // At the peak: a few frames of the flames.
    for (let i = 0; i < 3; i++) {
      await shot(`peak-${i}`);
      await page.waitForTimeout(120);
    }
    await page.screenshot({ path: path.join(o.out, `${sizeName}-full.png`) });
    // Leaving it: one down. Dying down, then the dots alone.
    await page.keyboard.press('ArrowDown');
    let t = 0;
    for (const ms of [150, 350, 900]) {
      await page.waitForTimeout(ms - t);
      t = ms;
      await shot(`out-${ms}ms`);
    }
    // Back up to the peak: the flare.
    await page.keyboard.press('ArrowUp');
    await page.waitForTimeout(120);
    await shot('flare-120ms');
    // A long number, at the ceiling.
    await open('score=9007199254740991');
    await shot('ceiling');
    // In hyperspace: the neon bands, once the void has come in.
    await open('score=1000000005&hyperspace=near');
    await page.waitForFunction(() => window.battlebike.scoreDots.voidK > 0.95, null, { timeout: 120000 }).catch(() => console.log(`${sizeName}: hyperspace not reached`));
    await shot('hyperspace-calm');
    // A burst: the page stops drawing on the next one (a screenshot is slower than a burst lasts), which ends the page's run.
    const caught = await page
      .waitForFunction(
        () => {
          if (!window.battlebike.scoreDots.burst) return false;
          window.requestAnimationFrame = () => 0;
          return true;
        },
        null,
        { timeout: 30000, polling: 'raf' },
      )
      .then(() => true, () => false);
    if (caught) await shot('hyperspace-burst');
    else console.log(`${sizeName}: no glitch burst caught`);
    await context.close();
  }
  await browser.close();
  server.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
