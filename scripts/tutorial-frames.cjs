#!/usr/bin/env node
/**
 * Frames of each tutorial card (Ed's script, 2026-12-08) and of the "High Score" label, under the bench's
 * deterministic harness. A pupil plays the tutorial with the arrow keys; each card is saved once it has
 * been up for a second. The phone is a touch screen (the cards say "swipe"), the desktop a keyboard.
 *
 *   node scripts/tutorial-frames.cjs [--dist DIR] [--out DIR] [--size desktop|phone|both]
 */
'use strict';
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const { build, serve, harness } = require('./bench.cjs');

const SIZES = {
  desktop: { width: 1280, height: 720, scale: 1, touch: false },
  phone: { width: 390, height: 844, scale: 2, touch: true },
};

function args() {
  const a = process.argv.slice(2);
  const o = { out: 'tutorial-out', size: 'both' };
  for (let i = 0; i < a.length; i++) {
    if (a[i] === '--dist') o.dist = a[++i];
    else if (a[i] === '--out') o.out = a[++i];
    else if (a[i] === '--size') o.size = a[++i];
    else throw new Error(`unknown option ${a[i]}`);
  }
  return o;
}

async function open(browser, port, size, query) {
  const context = await browser.newContext({
    viewport: { width: size.width, height: size.height }, deviceScaleFactor: size.scale, hasTouch: size.touch, isMobile: size.touch,
  });
  const page = await context.newPage();
  page.on('pageerror', (e) => console.error(`${query}: ${e}`));
  await page.addInitScript(harness);
  await page.goto(`http://127.0.0.1:${port}/index.html?${query}`);
  for (let i = 0; ; i++) {
    if (i > 300) throw new Error('the game did not start');
    await page.waitForTimeout(100);
    const up = await page.evaluate(() => {
      if (window.battlebike && window.battlebike.view) return true;
      if (window.__bench && window.__bench.step) window.__bench.step(1);
      return false;
    });
    if (up) break;
  }
  await page.evaluate(() => {
    if (window.nfLoad) window.nfLoad.showing = () => false;
    const loader = document.getElementById('loader');
    if (loader) loader.style.display = 'none';
    document.documentElement.classList.remove('nf-loading', 'nf-card');
    window.__bench.sync = () => {};
  });
  await page.evaluate(() => document.fonts.ready);
  return { context, page, client: await context.newCDPSession(page) };
}

async function shoot(page, client, size, file) {
  await page.waitForTimeout(450); // the banner's fade runs on the browser's clock
  const png = await client.send('Page.captureScreenshot', { format: 'jpeg', quality: 80, clip: { x: 0, y: 0, width: size.width, height: size.height, scale: size.scale } });
  fs.writeFileSync(file, Buffer.from(png.data, 'base64'));
  const info = await page.evaluate(() => {
    const r = (id) => { const b = document.getElementById(id).getBoundingClientRect(); return [b.left, b.top, b.right, b.bottom].map(Math.round); };
    const t = document.getElementById('banner').innerText.replace(/\n/g, ' / ');
    return { stage: window.battlebike.tutorial, number: window.battlebike.state.score, peak: window.battlebike.state.peak, card: t, score: r('score') };
  });
  console.log(file, JSON.stringify(info));
}

async function main() {
  const o = args();
  const dist = path.resolve(o.dist || build());
  fs.mkdirSync(o.out, { recursive: true });
  const server = await serve(dist);
  const port = server.address().port;
  const browser = await chromium.launch({
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--disable-gpu-vsync'],
  });
  const sizes = o.size === 'both' ? ['desktop', 'phone'] : [o.size];
  for (const name of sizes) {
    const size = SIZES[name];
    // The tutorial, card by card.
    {
      const { context, page, client } = await open(browser, port, size, 'tutorial&palette=ink&quality=3');
      const seen = new Map();
      let lastStage = null;
      let lastLane = -99;
      let n = 0;
      for (let f = 0; f < 60 * 120; f++) {
        const st = await page.evaluate(() => {
          window.__bench.step(1);
          const s = window.battlebike.state;
          return { stage: window.battlebike.tutorial, score: s.score, cooldown: s.cooldown, queued: !!s.queued, time: s.time, lead: s.lead, left: s.roadLeft, alive: s.alive };
        });
        if (st.stage === null && lastStage === 'luck') {
          await shoot(page, client, size, path.join(o.out, `${name}-${++n}-after.jpg`));
          break;
        }
        if (st.stage !== lastStage) seen.set(st.stage, f);
        lastStage = st.stage;
        // Each card a second after it came up (the fade done), and the wipeout the crash brings.
        if (f - seen.get(st.stage) === 60) await shoot(page, client, size, path.join(o.out, `${name}-${++n}-${st.stage}.jpg`));
        if (f - seen.get(st.stage) < 70) continue; // read it first
        const toward = (want) => (st.cooldown <= 0 && !st.queued && st.score !== want ? (st.score < want ? 'ArrowUp' : 'ArrowDown') : null);
        let key = null;
        if (st.stage === 'goal') key = toward(6);
        else if (st.stage === 'steer' && st.time - lastLane > 0.5) {
          lastLane = st.time;
          key = st.lead > st.left ? 'ArrowLeft' : 'ArrowRight';
        } else if (st.stage === 'factors') key = toward(30);
        else if (st.stage === 'thirty' && f - seen.get('thirty') > 300) key = toward(19);
        else if (st.stage === 'nineteen') key = toward(19);
        else if (st.stage === 'luck' && f - seen.get('luck') > 150) key = toward(8);
        if (key) await page.keyboard.press(key);
      }
      await context.close();
    }
    // The High Score label next to a long number, in play and on the pause screen.
    {
      const { context, page, client } = await open(browser, port, size, 'seed=3&quality=3&palette=ink&score=123456789012345');
      await page.evaluate(() => window.__bench.step(120));
      await shoot(page, client, size, path.join(o.out, `${name}-highscore-long.jpg`));
      await page.keyboard.press('Escape');
      await page.evaluate(() => window.__bench.step(30));
      await shoot(page, client, size, path.join(o.out, `${name}-highscore-paused.jpg`));
      await context.close();
    }
  }
  await browser.close();
  server.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
