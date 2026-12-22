#!/usr/bin/env node
/**
 * Frames of the clouds' test page (clouds.html), for a PR.
 *
 *   node scripts/clouds-frames.cjs [--out DIR] [--size 1280x720] [--scale 2] [--query 'seed=4'] --shots 'NAME=clouds:towers,light:storm,ride:split,level:2,d:600,palette:ink,stroke:ground,t:0.06; ...'
 *
 * Each shot's parts are the page's own (src/clouds/main.ts Shot); all but d may be left out. `look.shafts:1` sets one of CLOUD_LOOK. `t` is seconds after
 * the stroke strikes. Starts its own dev server; `--at URL` uses one already running.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { chromium } = require('playwright');
const arg = (k, or) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : or; };
const out = path.resolve(arg('out', 'frames/clouds'));
const [width, height] = arg('size', '1280x720').split('x').map(Number);
const shots = arg('shots', 'sea=d:400').split(';').map((s) => s.trim()).filter(Boolean).map((s) => {
  const [name, rest] = s.split('=');
  const o = { look: {} };
  for (const p of rest.split(',')) { const [k, v] = p.split(':'), n = v === '' || Number.isNaN(+v) ? v : +v; if (k.startsWith('look.')) o.look[k.slice(5)] = n; else o[k] = n; }
  return [name, o];
});
(async () => {
  fs.mkdirSync(out, { recursive: true });
  let base = arg('at', ''), server = null;
  if (!base) {
    const port = 5300 + Math.floor(Math.random() * 500);
    server = spawn('npx', ['vite', '--port', String(port), '--strictPort'], { cwd: path.join(__dirname, '..'), stdio: 'ignore', detached: true });
    base = `http://localhost:${port}`;
  }
  try {
    const browser = await chromium.launch();
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: +arg('scale', 2) });
    page.on('pageerror', (e) => console.error('page error:', e.message));
    page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') console.error(m.text().slice(0, 600)); });
    for (let i = 0; ; i++) try { await page.goto(`${base}/clouds.html?still&bare&${arg('query', '')}`); break; } catch (e) { if (i > 40) throw e; await new Promise((r) => setTimeout(r, 250)); }
    await page.waitForFunction(() => window.cloudsShot, null, { timeout: 60000 });
    for (const [name, s] of shots) {
      const got = await page.evaluate((a) => window.cloudsShot(a), s);
      await page.screenshot({ path: path.join(out, `${name}.png`) });
      if (!process.argv.includes('--quiet')) console.log(name, JSON.stringify(got));
    }
    await browser.close();
  } finally { if (server) process.kill(-server.pid); }
})().catch((e) => { console.error(e); process.exit(1); });
