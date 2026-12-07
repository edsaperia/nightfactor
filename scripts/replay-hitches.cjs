#!/usr/bin/env node
/**
 * Replays a run from its replay code (the pause screen's debug text) on the bench's deterministic harness,
 * with the perf overlay's notes on, and lists every frame whose JavaScript took longer than a threshold
 * with what happened in it: how Ed's freeze of 2026-12-07 was found (the sky's light leaving the scene in
 * hyperspace, every lit shader compiled again in one frame).
 *
 *   node scripts/replay-hitches.cjs CODE-OR-FILE [--lead 12] [--over 100] [--query nowarm] [--dist DIR] [--size 236x420@2]
 *
 * CODE-OR-FILE is the replay code (groups with spaces or dashes) or a file holding it. --lead is the seconds
 * played on screen before the pause (the rest is caught up quietly, as `&replaylead=` does). The harness
 * holds the clock still within a frame, so anything that times itself against `performance.now` (the build
 * budgets) does all its work in one frame here: a long "pause rider detail" line is that, not a hitch.
 */
'use strict';
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const { build, serve, harness, ready } = require('./bench.cjs');

function args() {
  const a = process.argv.slice(2);
  const o = { lead: 12, over: 100, query: '', size: '236x420@2' };
  for (let i = 0; i < a.length; i++) {
    const k = a[i];
    const v = () => a[++i];
    if (k === '--lead') o.lead = Number(v());
    else if (k === '--over') o.over = Number(v());
    else if (k === '--query') o.query = v();
    else if (k === '--dist') o.dist = v();
    else if (k === '--size') o.size = v();
    else if (!o.code) o.code = k;
    else throw new Error(`unknown option ${k}`);
  }
  if (!o.code) throw new Error('give a replay code, or a file holding one');
  return o;
}

(async () => {
  const o = args();
  const raw = fs.existsSync(o.code) ? fs.readFileSync(o.code, 'utf8') : o.code;
  const code = raw.trim().replace(/[\s-]+/g, '-');
  const m = /^(\d+)x(\d+)(?:@(\d+(?:\.\d+)?))?$/.exec(o.size);
  if (!m) throw new Error(`bad size ${o.size}`);
  const dist = path.resolve(o.dist || build());
  const server = await serve(dist);
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await (await browser.newContext({ viewport: { width: +m[1], height: +m[2] }, deviceScaleFactor: +(m[3] || 1) })).newPage();
  page.on('pageerror', (e) => console.log('page error:', String(e)));
  await page.addInitScript(harness);
  await page.addInitScript(() => { window.__noLoader = true; window.__benchHitches = true; });
  await page.goto(`http://127.0.0.1:${server.address().port}/index.html?replay=${code}&replaylead=${o.lead}&perf${o.query ? `&${o.query}` : ''}`);
  await ready(page);
  const frames = [];
  // Until the replay has paused (and a second past it), in small steps so promises and timers run between.
  for (let i = 0; i < 400; i++) {
    const out = await page.evaluate(() => ({
      r: window.__bench.step(10),
      paused: getComputedStyle(document.getElementById('paused')).display !== 'none',
    }));
    frames.push(...out.r);
    if (out.paused) {
      frames.push(...(await page.evaluate(() => window.__bench.step(60))));
      break;
    }
  }
  const pausedAt = frames.length - 70;
  console.log(`replayed ${frames.length} frames on screen; paused within the 10 frames from ${pausedAt}`);
  for (const f of frames) {
    if (f.frame > 1 && f.js > o.over) console.log(`${f.frame}${f.frame >= pausedAt ? ' (paused)' : ''}  ${f.js.toFixed(0)} ms  ${f.what || 'nothing noted'}`);
  }
  await browser.close();
  server.close();
})().catch((e) => { console.error(e); process.exit(1); });
