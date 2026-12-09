#!/usr/bin/env node
/**
 * The load profile measured: the built game loaded on the real clock, loading screen and all, until the loading
 * screen hands over, then the profile's breakdown printed (src/loadProfile.ts; `battlebike.load`).
 *
 *   node scripts/load-profile.cjs [--dist dist] [--size 1864x983] [--query a=b] [--runs 1] [--angle swiftshader|gl|vulkan]
 *
 * SwiftShader here: its shader compiles and draws are a software renderer's, not a laptop's graphics chip's, so the
 * shape of the load (which phase, which programs) is what to read, not the seconds.
 */
'use strict';
const { chromium } = require('playwright');
const path = require('path');
const { serve } = require('./bench.cjs');

function args() {
  const a = process.argv.slice(2);
  const o = { dist: 'dist', size: '1864x983', query: '', runs: 1, angle: 'swiftshader' };
  for (let i = 0; i < a.length; i++) {
    const k = a[i];
    const v = () => a[++i];
    if (k === '--dist') o.dist = v();
    else if (k === '--size') o.size = v();
    else if (k === '--query') o.query = v();
    else if (k === '--runs') o.runs = Number(v());
    else if (k === '--angle') o.angle = v();
    else if (k === '--takes') o.takes = Number(v());
    else throw new Error(`unknown option ${k}`);
  }
  return o;
}

(async () => {
  const o = args();
  const [w, h] = o.size.split('x').map(Number);
  const server = await serve(path.resolve(o.dist));
  const flags = ['--ignore-gpu-blocklist', '--enable-unsafe-swiftshader', `--use-angle=${o.angle}`];
  if (o.angle === 'swiftshader') flags.push('--use-gl=angle');
  for (let run = 0; run < o.runs; run++) {
    const browser = await chromium.launch({ args: flags });
    const page = await browser.newPage({ viewport: { width: w, height: h } });
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    const t0 = Date.now();
    await page.goto(`http://127.0.0.1:${server.address().port}/index.html?loadprofile${o.query ? `&${o.query}` : ''}`);
    await page.waitForFunction(() => window.battlebike && window.battlebike.load && window.battlebike.load.done, null, { timeout: 300000, polling: 200 });
    const text = await page.evaluate(() => window.battlebike.load.text + '\nmarks: ' + performance.getEntriesByType('mark').map((m) => m.name + ' ' + (m.startTime / 1000).toFixed(1)).join(', '));
    const where = await page.evaluate(() => window.battlebike.where.split('\n').filter((l) => l.startsWith('load ') || l.startsWith('last load')).join('\n'));
    console.log(`debug text: ${where}`);
    console.log(`--- run ${run + 1} (${((Date.now() - t0) / 1000).toFixed(1)} s on the wall clock)\n${text}`);
    if (o.takes) { await page.waitForTimeout(o.takes * 1000); console.log('sound takes rendered after', o.takes, 's:', await page.evaluate(() => window.battlebike.sfxTakes)); }
    if (errors.length) console.log('page errors:', errors.slice(0, 3));
    await browser.close();
  }
  server.close();
})().catch((e) => { console.error(e); process.exit(1); });
