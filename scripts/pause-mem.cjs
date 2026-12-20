#!/usr/bin/env node
/**
 * The pause screen's leak check (issue #538, finding 1: every pause left the bloom's 11 render targets on the pause
 * screen's own context, about 15 MB at phone size). Loads the built game as an iPhone (390x844 at 3x, its user agent,
 * touch), taps Play, then pauses and resumes `--pauses` times, reading the pause screen renderer's live textures
 * (`battlebike.pauseScene.riders.info.memory.textures`), its shader programs (`programCount`) and its graphics memory
 * estimate after each resume. Fails (exit 1) if the textures or the programs after the last resume are more than after
 * the second (the first pause builds what is kept; the programs since #558: every pause had linked 8 more).
 *
 *   npm run build && node scripts/pause-mem.cjs [--dist dist] [--pauses 12]
 */
'use strict';
const { chromium } = require('playwright');
const http = require('http');
const fs = require('fs');
const path = require('path');

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const dir = path.resolve(arg('dist', 'dist'));
const N = Math.max(3, +arg('pauses', '12'));
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.woff': 'font/woff', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json' };

const srv = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]);
  if (p.endsWith('/')) p += 'index.html';
  const f = path.join(dir, p);
  fs.readFile(f, (e, d) => {
    if (e) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' });
    res.end(d);
  });
});

srv.listen(0, async () => {
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true,
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.7 Mobile/15E148 Safari/604.1',
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(`http://localhost:${srv.address().port}/?seed=3`);
  await page.waitForFunction(() => { const l = document.querySelector('#loader'); return !l || l.classList.contains('gone'); }, null, { timeout: 180000 });
  await page.waitForTimeout(1500);
  await page.click('#play').catch(() => {});
  await page.waitForTimeout(3000);
  const textures = [];
  const programs = [];
  for (let i = 1; i <= N; i++) {
    await page.keyboard.press('Escape');
    await page.waitForTimeout(2500);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(800);
    const r = await page.evaluate(() => {
      const p = window.battlebike.pauseScene;
      const g = p && p.gpuMemory;
      return { textures: p && p.riders ? p.riders.info.memory.textures : -1, programs: p ? p.programCount : -1, mb: g ? (g.buffers + g.textures + g.targets) / 1048576 : -1 };
    });
    textures.push(r.textures);
    programs.push(r.programs);
    console.log(`pause ${String(i).padStart(2)}: textures ${r.textures}, programs ${r.programs}, pause screen graphics ~${r.mb.toFixed(1)} MB`);
  }
  await browser.close();
  srv.close();
  // (textures, and the shader programs the pause renderer keeps for good: PauseScene.keepPrograms; #558)
  const grew = textures[N - 1] - textures[1];
  const linked = programs[N - 1] - programs[1];
  let fail = grew > 0 || textures[1] < 0 || linked > 0;
  console.log(grew > 0 ? `FAIL textures grew by ${grew} over ${N - 2} pauses` : 'ok   textures flat after the first pause');
  console.log(linked > 0 ? `FAIL shader programs grew by ${linked} over ${N - 2} pauses` : 'ok   shader programs flat after the first pause');
  if (errors.length) { fail = true; console.log('FAIL page errors:', errors.slice(0, 3).join(' | ')); }
  process.exit(fail ? 1 : 0);
});
