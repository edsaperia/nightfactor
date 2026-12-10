#!/usr/bin/env node
/**
 * Sheets of the mech family from the garage (garage.html?catalogue&page=family...), for review: each NAME=QUERY is
 * loaded, left to settle and shot as <out>/<NAME>.png. With no sheets given it shoots the factions and the three
 * pages of whole-body patterns (camo.ts), the mechs held still.
 *
 *   node scripts/family-frames.cjs [--dist DIR] [--out DIR] [--size WxH] ["NAME=page=family&camo=0&cols=4" ...]
 */
'use strict';
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const { build, serve } = require('./bench.cjs');

const DEFAULT = [
  'factions=page=family&factions&mechmotion=0',
  'camo0=page=family&camo=0&cols=4&mechmotion=0',
  'camo1=page=family&camo=1&cols=4&mechmotion=0',
  'camo2=page=family&camo=2&cols=4&mechmotion=0',
];

(async () => {
  const a = process.argv.slice(2);
  const o = { out: 'frames/family', size: '1600x1000', sheets: [] };
  for (let i = 0; i < a.length; i++) {
    if (a[i] === '--dist') o.dist = a[++i];
    else if (a[i] === '--out') o.out = a[++i];
    else if (a[i] === '--size') o.size = a[++i];
    else o.sheets.push(a[i]);
  }
  const sheets = o.sheets.length ? o.sheets : DEFAULT;
  const [width, height] = o.size.split('x').map(Number);
  const dist = path.resolve(o.dist || build());
  fs.mkdirSync(o.out, { recursive: true });
  const server = await serve(dist);
  const port = server.address().port;
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  for (const s of sheets) {
    const at = s.indexOf('=');
    const name = s.slice(0, at);
    const page = await browser.newPage({ viewport: { width, height } });
    page.on('pageerror', (e) => console.error(String(e)));
    await page.goto(`http://127.0.0.1:${port}/garage.html?catalogue&${s.slice(at + 1)}`);
    await page.waitForFunction(() => window.garageObstacles, null, { timeout: 180000 });
    await page.waitForTimeout(5000);
    const file = path.join(o.out, `${name}.png`);
    await page.screenshot({ path: file });
    console.log(file);
    await page.close();
  }
  await browser.close();
  server.close();
})().catch((e) => { console.error(e); process.exit(1); });
