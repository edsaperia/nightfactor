#!/usr/bin/env node
/**
 * The headlights, seen: under the bench's deterministic harness (fixed 60 Hz clock, seeded Math.random,
 * SwiftShader) a formation rides a clear road and changes lane one to the left; a frame is taken riding
 * straight and two during the lane change (the peel), for each scene, screen and palette, labelled and
 * joined into one sheet per screen and palette.
 *
 *   node scripts/headlight-frames.cjs [--dist DIR] [--out DIR] [--label before|after] [--only one,three]
 *     [--screens desktop,phone] [--palettes ink,moon] [--query a=b] [--keep (the full-size frames too)]
 *
 * Scenes: one (a lone 2), three (30 = 2·3·5), wide (30030, six lanes), packs (453600 = 2⁵·3⁴·5²·7, twelve riders).
 * Screens: desktop 1280x720, phone 390x844 (held upright). Palettes: ink, moon.
 */
'use strict';
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { build, serve, harness, ready } = require('./bench.cjs');

const SCENES = [
  { name: 'one', query: 'score=2&lanes=5' },
  { name: 'three', query: 'score=30&lanes=6' },
  { name: 'wide', query: 'score=30030&lanes=9' },
  // (past ten billion is hyperspace, whose strip takes no lighting)
  { name: 'packs', query: 'score=453600&lanes=7' },
];
const SCREENS = [
  { name: 'desktop', w: 1280, h: 720 },
  { name: 'phone', w: 390, h: 844 },
];
const PALETTES = ['ink', 'moon'];
/** frames after the start: riding straight, then the key, then two frames into the lane change */
const STRAIGHT = 60;
const SHOTS = [STRAIGHT, STRAIGHT + 8, STRAIGHT + 16];

function args() {
  const a = process.argv.slice(2);
  const o = { out: 'headlight-out', label: 'after', only: null, keep: false, screens: null, palettes: null };
  for (let i = 0; i < a.length; i++) {
    const k = a[i];
    const v = () => a[++i];
    if (k === '--dist') o.dist = v();
    else if (k === '--out') o.out = v();
    else if (k === '--label') o.label = v();
    else if (k === '--only') o.only = v().split(',');
    else if (k === '--keep') o.keep = true;
    else if (k === '--screens') o.screens = v().split(',');
    else if (k === '--palettes') o.palettes = v().split(',');
    else if (k === '--query') o.query = v();
    else throw new Error(`unknown option ${k}`);
  }
  return o;
}

async function main() {
  const o = args();
  const dist = path.resolve(o.dist || build());
  fs.mkdirSync(o.out, { recursive: true });
  const tmp = fs.mkdtempSync(path.join(o.out, 'tmp-'));
  const server = await serve(dist);
  const port = server.address().port;
  const browser = await chromium.launch({
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--disable-gpu-vsync'],
  });
  for (const screen of SCREENS) {
    if (o.screens && !o.screens.includes(screen.name)) continue;
    for (const palette of PALETTES) {
      if (o.palettes && !o.palettes.includes(palette)) continue;
      const tiles = [];
      for (const scene of SCENES) {
        if (o.only && !o.only.includes(scene.name)) continue;
        const context = await browser.newContext({ viewport: { width: screen.w, height: screen.h }, deviceScaleFactor: 1 });
        const page = await context.newPage();
        page.on('pageerror', (e) => console.error(`${scene.name}: ${e}`));
        await page.addInitScript(harness);
        await page.goto(`http://127.0.0.1:${port}/index.html?seed=3&quality=3&skip=800&palette=${palette}&${scene.query}${o.query ? `&${o.query}` : ''}`);
        await ready(page);
        await page.evaluate(() => document.fonts.ready);
        await page.evaluate(() => { window.__bench.sync = () => {}; });
        const client = await context.newCDPSession(page);
        for (let f = 1; f <= SHOTS[SHOTS.length - 1]; f++) {
          await page.evaluate(() => {
            const s = window.battlebike.state;
            // A clear road, so the light on it is what shows.
            s.obstacles.length = 0;
            s.nextRowD = s.dist + 600;
            s.nextForkD = Math.max(s.nextForkD, s.dist + 600);
            s.nextRampD = Math.max(s.nextRampD, s.dist + 600);
            window.__bench.step(1);
          });
          if (f === STRAIGHT) await page.keyboard.press('ArrowLeft');
          if (SHOTS.includes(f)) {
            const shot = await client.send('Page.captureScreenshot', { format: 'jpeg', quality: 72 });
            const file = path.join(tmp, `${screen.name}-${palette}-${scene.name}-${f}.jpg`);
            fs.writeFileSync(file, Buffer.from(shot.data, 'base64'));
            const out = file.replace('.jpg', '-l.jpg');
            const when = f === STRAIGHT ? 'straight' : `lane change +${Math.round(((f - STRAIGHT) * 1000) / 60)} ms`;
            execFileSync('convert', [file, '-fill', 'white', '-undercolor', '#000a', '-pointsize', screen.w > 600 ? '22' : '15',
              '-gravity', 'southwest', '-annotate', '+6+6', `${o.label} ${scene.name} ${palette} ${when}`, out]);
            tiles.push(out);
          }
        }
        await context.close();
      }
      const sheet = path.join(o.out, `${o.label}-${screen.name}-${palette}.jpg`);
      execFileSync('montage', [...tiles, '-tile', `${SHOTS.length}x`, '-geometry', screen.w > 600 ? '640x360+2+2' : '260x563+2+2', '-quality', '70', sheet]);
      console.log(sheet);
    }
  }
  if (!o.keep) fs.rmSync(tmp, { recursive: true, force: true });
  await browser.close();
  server.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
