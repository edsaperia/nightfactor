#!/usr/bin/env node
/**
 * Contact sheets of the bare-headed riders' face gear (Ed, 2026-12-06: no visible eyes or mouths), from
 * the garage (garage.html?faces): each rider from the front and from three-quarters, in two palettes.
 *
 *   node scripts/face-frames.cjs [--dist DIR] [--out DIR] [--from SEED,SEED] [--palettes ink,steel] [--far]
 *
 * Saves <out>/faces-<palette>-<from>.jpg and helmets-<palette>-<from>.jpg (the newer helmets), and with
 * --far the same as made in play (faces-far-…, helmets-far-…).
 */
'use strict';
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const { build, serve } = require('./bench.cjs');

function args() {
  const a = process.argv.slice(2);
  const o = { out: 'face-out', from: '1', palettes: ['ink', 'steel'] };
  for (let i = 0; i < a.length; i++) {
    const k = a[i];
    const v = () => a[++i];
    if (k === '--dist') o.dist = v();
    else if (k === '--out') o.out = v();
    else if (k === '--from') o.from = v();
    else if (k === '--palettes') o.palettes = v().split(',');
    else if (k === '--far') o.far = true;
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
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
  page.on('pageerror', (e) => console.error('page error:', e.message));
  for (const palette of o.palettes) {
    for (const from of o.from.split(',')) {
      for (const [name, q] of [['faces', 'faces'], ['helmets', 'faces=helmets'], ...(o.far ? [['faces-far', 'faces&far'], ['helmets-far', 'faces=helmets&far']] : [])]) {
        await page.goto(`http://127.0.0.1:${port}/garage.html?${q}&palette=${palette}&from=${from}`);
        await page.waitForTimeout(2500);
        const file = path.join(o.out, `${name}-${palette}-${from}.jpg`);
        await page.screenshot({ path: file, type: 'jpeg', quality: 72 });
        console.log(file);
      }
    }
  }
  await browser.close();
  server.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
