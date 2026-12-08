#!/usr/bin/env node
/**
 * Frames of each tutorial card (Ed's script, 2026-12-08) and of the "High Score" label, under the bench's
 * deterministic harness. A pupil plays the tutorial with the arrow keys and moves each ticked card on the
 * way a player would (Ed, question 508: the card waits): on the phone by a touch swipe on the card, on the
 * desktop by a mouse drag, a click on > or the full-stop key in turn. Each card is saved once it has been up
 * for a second and again once ticked; a swipe is saved mid-slide; and at the smash card the pupil swipes
 * back two cards and forward again. The phone is a touch screen (the cards say "swipe"), the desktop a keyboard.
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

async function shoot(page, client, size, file, wait = 450) {
  await page.waitForTimeout(wait); // the banner's fade runs on the browser's clock
  const png = await client.send('Page.captureScreenshot', { format: 'jpeg', quality: 80, clip: { x: 0, y: 0, width: size.width, height: size.height, scale: size.scale } });
  fs.writeFileSync(file, Buffer.from(png.data, 'base64'));
  const info = await page.evaluate(() => {
    const r = (id) => { const b = document.getElementById(id).getBoundingClientRect(); return [b.left, b.top, b.right, b.bottom].map(Math.round); };
    const card = document.querySelector('#lesson .slide:not(.out) .card');
    const t = document.getElementById('lesson').classList.contains('show') ? card.innerText.replace(/\n/g, ' / ') : '';
    const nav = [...document.querySelectorAll('#lesson .nav')].map((b) => (b.disabled ? 'off' : b.classList.contains('ready') ? 'ready' : 'on'));
    const ticked = card.classList.contains('done');
    return { stage: window.battlebike.tutorial, number: window.battlebike.state.score, peak: window.battlebike.state.peak, card: t, ticked, nav, box: r('lesson'), score: r('score') };
  });
  console.log(file, JSON.stringify(info));
}

/** The middle of the card's row (it stays put while the card in it slides). */
async function cardMiddle(page) {
  return page.evaluate(() => {
    const b = document.querySelector('#lesson .row').getBoundingClientRect();
    return { x: b.left + b.width / 2, y: b.top + b.height / 2 };
  });
}

/** A finger (touch) or the mouse drawn across the card, dir 1 to the left (on), -1 to the right (back) (Ed, 2026-12-08). */
async function swipeCard(page, client, touch, dir) {
  const { x, y } = await cardMiddle(page);
  const steps = 8;
  if (touch) {
    const at = (i) => [{ x: x - (dir * 140 * i) / steps, y, id: 1 }];
    await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(0) });
    for (let i = 1; i <= steps; i++) {
      await client.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(i) });
      await page.waitForTimeout(16);
    }
    await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  } else {
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x - dir * 140, y, { steps });
    await page.mouse.up();
  }
}

/** Move the ticked card on: a swipe on the phone; on the desktop a drag, a click on > or the full-stop key, in turn. */
async function moveOn(page, client, size, n) {
  if (size.touch || n % 3 === 0) return swipeCard(page, client, size.touch, 1);
  if (n % 3 === 1) return page.click('#lesson .next');
  return page.keyboard.press('.');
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
      const ticked = new Map();
      let lastStage = null;
      let lastLane = -99;
      let n = 0;
      let moves = 0;
      let lookedBack = false;
      const tag = (s) => path.join(o.out, `${name}-${String(++n).padStart(2, '0')}-${s}.jpg`);
      // Two steps a look (software rendering is slow); the counts below are in steps.
      for (let f = 0; f < 60 * 160; f += 2) {
        const st = await page.evaluate(() => {
          window.__bench.step(2);
          const s = window.battlebike.state;
          const ready = !!document.querySelector('#lesson .next.ready');
          return { stage: window.battlebike.tutorial, score: s.score, cooldown: s.cooldown, queued: !!s.queued, time: s.time, lead: s.lead, left: s.roadLeft, alive: s.alive, ready };
        });
        if (st.stage === null && lastStage === 'luck') {
          await shoot(page, client, size, tag('after'));
          break;
        }
        if (st.stage !== lastStage) seen.set(st.stage, f);
        lastStage = st.stage;
        const since = f - seen.get(st.stage);
        // Each card a second after it came up (the slide done).
        if (since === 60 || since === 61) await shoot(page, client, size, tag(st.stage));
        if (since < 70) continue; // read it first
        if (st.ready) {
          if (!ticked.has(st.stage)) {
            ticked.set(st.stage, f);
            await shoot(page, client, size, tag(`${st.stage}-ticked-pulse`), 180);
            await shoot(page, client, size, tag(`${st.stage}-ticked`));
          }
          // A ticked card waits: three seconds on, it is still there.
          if (f - ticked.get(st.stage) === 180) await shoot(page, client, size, tag(`${st.stage}-still-waiting`));
          if (f - ticked.get(st.stage) < 200) continue;
          await moveOn(page, client, size, moves++);
          await page.evaluate(() => window.__bench.step(1));
          await page.waitForTimeout(170);
          await shoot(page, client, size, tag(`${st.stage}-moving-on`));
          continue;
        }
        // At the smash, look back two cards, then forward again.
        if (st.stage === 'smash' && !lookedBack && since >= 90) {
          lookedBack = true;
          for (let k = 0; k < 2; k++) {
            await swipeCard(page, client, size.touch, -1);
            await page.evaluate(() => window.__bench.step(1));
            await page.waitForTimeout(170);
            await shoot(page, client, size, tag(`back-${k + 1}-sliding`));
            await page.waitForTimeout(400);
            await shoot(page, client, size, tag(`back-${k + 1}`));
          }
          // A stiff drag on a closed way (none here: > is open on an old card), then forward twice.
          for (let k = 0; k < 2; k++) {
            await swipeCard(page, client, size.touch, 1);
            await page.evaluate(() => window.__bench.step(1));
            await page.waitForTimeout(600);
          }
          await shoot(page, client, size, tag('forward-again'));
          continue;
        }
        const toward = (want) => (st.cooldown <= 0 && !st.queued && st.score !== want ? (st.score < want ? 'ArrowUp' : 'ArrowDown') : null);
        let key = null;
        if (st.stage === 'goal') key = toward(6);
        else if (st.stage === 'steer' && st.time - lastLane > 0.5) {
          lastLane = st.time;
          key = st.lead > st.left ? 'ArrowLeft' : 'ArrowRight';
        } else if (st.stage === 'factors') key = toward(30);
        else if (st.stage === 'thirty' && since > 300) key = toward(19);
        else if (st.stage === 'smash') key = toward(19);
        else if (st.stage === 'luck' && since > 150) key = toward(8);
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
