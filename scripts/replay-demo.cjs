#!/usr/bin/env node
/**
 * The replay code, end to end (src/replay.ts): play a run from the title card with a bot pressing keys,
 * pause it after a fork and a wipeout (a respawn), read the pause screen's debug text and its replay code,
 * then open ?replay=CODE in a fresh page (on a desktop and on a phone) and wait for it to pause by itself.
 * Saves the pause screens and prints whether the replayed state matches. Under the bench's fixed clock.
 *
 *   node scripts/replay-demo.cjs [--dist DIR] [--out DIR] [--replay '?replay=CODE']  (--replay: skip the playing, only replay)
 */
'use strict';
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const { build, serve, harness, ready } = require('./bench.cjs');

const SIZES = { small: { width: 480, height: 270, scale: 1 }, desktop: { width: 1280, height: 720, scale: 1 }, phone: { width: 390, height: 844, scale: 3 } };
const KEYS = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowUp', 'ArrowDown', 'q', 'e', 'z', 'c'];

async function open(browser, port, size, query) {
  const s = SIZES[size];
  const page = await browser.newPage({ viewport: { width: s.width, height: s.height }, deviceScaleFactor: s.scale });
  page.on('pageerror', (e) => console.log(`  page error: ${e.message}`));
  await page.addInitScript(harness);
  await page.goto(`http://127.0.0.1:${port}/${query}`);
  await ready(page);
  return page;
}

async function main() {
  const a = process.argv.slice(2);
  const opt = { out: 'replay-out' };
  for (let i = 0; i < a.length; i++) if (a[i] === '--dist') opt.dist = a[++i]; else if (a[i] === '--out') opt.out = a[++i]; else if (a[i] === '--replay') opt.replay = a[++i];
  const dist = path.resolve(opt.dist || build());
  fs.mkdirSync(opt.out, { recursive: true });
  const server = await serve(dist);
  const port = server.address().port;
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  try {
    let query = opt.replay;
    let firstLines = null;
    if (!query) {
    // 1. Play from the title card: a while on the title, then Play, then a bot at its own fixed times.
    const page = await open(browser, port, 'small', '');
    await page.evaluate(() => window.__bench.step(90));
    await page.evaluate(() => document.getElementById('play').click());
    let bot = 7;
    const next = () => ((bot = (bot * 1103515245 + 12345) % 2147483648) / 2147483648);
    let forks = 0;
    let wasFork = false;
    let landedAt = -1;
    for (let f = 0; f < 60 * 400; f += 6) {
      const r = next();
      const key = r < 0.25 ? KEYS[Math.floor(next() * KEYS.length)] : null;
      const s = await page.evaluate((key) => {
        if (key) window.dispatchEvent(new KeyboardEvent('keydown', { key }));
        window.__bench.step(6);
        const st = window.battlebike.state;
        return { fork: !!st.fork, respawns: st.respawns, alive: st.alive, leap: st.leap, dist: st.dist };
      }, key);
      if (wasFork && !s.fork) forks++;
      wasFork = s.fork;
      if (s.respawns > 0 && s.alive && s.leap === 0 && landedAt < 0) landedAt = f;
      if (f % 1800 === 0) console.log(`  ${f / 60} s: ${Math.round(s.dist)} m, ${forks} forks, ${s.respawns} respawns`);
      if (forks >= 1 && landedAt >= 0 && f - landedAt > 60 * 4) break;
    }
    await page.evaluate(() => window.battlebike.pause());
    await page.evaluate(() => window.__bench.step(40));
    const where = await page.evaluate(() => document.querySelector('#paused .debug').textContent);
    const url = await page.evaluate(() => window.battlebike.replay);
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.evaluate(() => window.__bench.step(10));
    await page.screenshot({ path: path.join(opt.out, 'played-desktop.png') });
    console.log(`played: ${forks} forks taken\n${where}\n`);
    if (!url.includes('?replay=')) throw new Error(`no replay: ${url}`);
    query = url.slice(url.indexOf('?'));
    fs.writeFileSync(path.join(opt.out, 'replay-address.txt'), `${query}\n`);
    firstLines = where.split('\n').slice(0, 3).join('\n');
    await page.close();
    }

    // 2. The replay, on a desktop and on a phone: it plays on its own and pauses at the same step.
    for (const size of ['desktop', 'phone']) {
      const p = await open(browser, port, size, query);
      let paused = false;
      for (let i = 0; i < 600 && !paused; i++) {
        paused = await p.evaluate(() => {
          window.__bench.step(5);
          return document.getElementById('hud').classList.contains('paused');
        });
      }
      await p.evaluate(() => window.__bench.step(40));
      const again = await p.evaluate(() => document.querySelector('#paused .debug').textContent);
      await p.screenshot({ path: path.join(opt.out, `replayed-${size}.png`) });
      firstLines ??= again.split('\n').slice(0, 3).join('\n');
      const same = again.split('\n').slice(0, 3).join('\n') === firstLines;
      console.log(`replayed on ${size}: paused ${paused}; the run, road and things ahead ${same ? 'are the same' : 'DIFFER'}`);
      console.log(again.split('\n').filter((l) => l.startsWith('replay')).join('\n'));
      if (!same) console.log(again);
      await p.close();
    }
  } finally {
    await browser.close();
    server.close();
  }
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
