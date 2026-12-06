#!/usr/bin/env node
/**
 * Frames of the zeta range far up the strip (src/render/zetaRange.ts), deterministic (a held clock
 * moved on 1/60 s a frame, seeded Math.random, SwiftShader). A run cannot ride far enough with
 * skip= to reach t of hundreds (an hour's riding), so each scene lifts the range alone to the t it
 * names by adding metres to the distance the view hands it, drawing only, the same as ?zetat= (which
 * this does by hand so that it works on builds from before ?zetat= too). The towers are hidden on the
 * shot frame so the whole range shows.
 *
 *   node scripts/zeta-frames.cjs [--dist DIR] [--out DIR] [--only name,name] [--size desktop|phone|small]
 *
 * Saves <out>/<size>-<scene>.png: the game's canvas as drawn (no HUD), read in the frame that drew it
 * (page screenshots here can show an earlier frame).
 */
'use strict';
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const { build, serve } = require('./bench.cjs');

/**
 * The clock, held: performance.now, Date.now and every timer stand still except when the script moves
 * them on by exactly 1/60 s, and Math.random is seeded. (The bench's harness runs the frames outside
 * the browser's own frames, and screenshots under it can show an older frame.)
 */
const CLOCK = `(() => {
  let now = 1000;
  let seed = 12345;
  Math.random = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
  performance.now = () => now;
  const dateNow = Date.now;
  const epoch = dateNow();
  Date.now = () => epoch + now;
  const timers = [];
  let id = 1;
  const add = (fn, ms, every) => { const t = { id: id++, fn, at: now + (ms || 0), every: every ? Math.max(1, ms || 0) : 0 }; timers.push(t); return t.id; };
  const clear = (i) => { const k = timers.findIndex((t) => t.id === i); if (k >= 0) timers.splice(k, 1); };
  window.setTimeout = (fn, ms, ...a) => add(() => fn(...a), ms, false);
  window.setInterval = (fn, ms, ...a) => add(() => fn(...a), ms, true);
  window.clearTimeout = clear;
  window.clearInterval = clear;
  const run = () => {
    for (;;) {
      timers.sort((a, b) => a.at - b.at || a.id - b.id);
      const t = timers[0];
      if (!t || t.at > now) return;
      if (t.every) t.at += t.every; else timers.shift();
      try { t.fn(); } catch (e) { console.error(e); }
    }
  };
  // The page's animation-frame callbacks are held, and run inside a real animation frame only when
  // the script moves the clock on, so the browser draws and composites each frame in its own time.
  const raf = window.requestAnimationFrame.bind(window);
  let queue = [];
  window.requestAnimationFrame = (fn) => { queue.push(fn); return queue.length; };
  window.cancelAnimationFrame = () => {};
  const next = () => new Promise((r) => raf(r));
  let grabbed = null;
  let grab = false;
  const runFrames = () => {
    const q = queue;
    queue = [];
    for (const fn of q) fn(now);
    // Read the game's canvas in the same task that drew it, before the browser takes the frame away.
    if (grab && q.length) { grabbed = document.getElementById('game').toDataURL('image/png'); grab = false; }
  };
  window.__clock = {
    /** one frame on: the clock 1/60 s on, due timers, the page's frame drawn and then shown */
    async frame() { now += 1000 / 60; run(); await next(); runFrames(); await next(); await next(); },
    /** due timers and the page's frame, the clock held (for start-up) */
    async tick() { run(); await next(); runFrames(); await next(); },
    /** a real frame or two with nothing drawn, so what is on screen is the last frame drawn */
    async still() { await next(); await next(); },
    /** one more frame on, and the game's canvas as drawn in it (a PNG data URL; the canvas only, no HUD) */
    async shot() { grab = true; await this.frame(); return grabbed; },
  };
})();`;

const SIZES = { desktop: { width: 1280, height: 720 }, phone: { width: 390, height: 844 }, small: { width: 640, height: 360 } };

/** name, t the near end of the range is lifted to (none: as ridden), frames ridden before the shot, towers kept */
const SCENES = [
  { name: 'start', frames: 30 },
  { name: 'start-city', frames: 30, city: true },
  { name: 't140', t: 140, frames: 30 },
  { name: 't300', t: 300, frames: 30 },
  { name: 't1000', t: 1000, frames: 30 },
  { name: 't5000', t: 5000, frames: 30 },
];

/** metres down the road the run starts: out in the open, under no bridge */
const SKIP = 1500;

// The smooth zero count, as src/render/zeta.ts has it, to turn a t into metres.
const zeroCount = (t) => ((t / 2) * Math.log(t / (2 * Math.PI)) - t / 2 - Math.PI / 8 + 1 / (48 * t) + 7 / (5760 * t * t * t)) / Math.PI + 1;
const metresFor = (t) => 650 * (zeroCount(t) - zeroCount(9)) - SKIP;

function args() {
  const a = process.argv.slice(2);
  const o = { out: 'zeta-out', only: null, size: 'desktop' };
  for (let i = 0; i < a.length; i++) {
    const k = a[i];
    const v = () => a[++i];
    if (k === '--dist') o.dist = v();
    else if (k === '--out') o.out = v();
    else if (k === '--only') o.only = v().split(',');
    else if (k === '--size') o.size = v();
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
  const browser = await chromium.launch({
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
  });
  const size = SIZES[o.size];
  for (const scene of SCENES) {
    if (o.only && !o.only.includes(scene.name)) continue;
    const page = await browser.newPage({ viewport: { width: size.width, height: size.height } });
    page.on('pageerror', (e) => console.error(`${scene.name}: ${e}`));
    await page.addInitScript(CLOCK);
    await page.goto(`http://127.0.0.1:${port}/index.html?seed=3&skip=${SKIP}&quality=3&palette=ink`);
    // The game waits for a frame and a timer behind the loading screen: move the clock on until it is up.
    for (let i = 0; i < 600; i++) {
      if (await page.evaluate(() => !!(window.battlebike && window.battlebike.view))) break;
      await page.evaluate(() => window.__clock && window.__clock.tick());
    }
    await page.evaluate(() => document.fonts.ready);
    const lift = scene.t ? metresFor(scene.t) : 0;
    await page.evaluate((lift) => {
      const z = window.battlebike.view.zeta;
      const orig = z.update.bind(z);
      z.update = (d, a) => orig(d + lift, a);
      // Far up the strip a fresh range is made over many frames, hidden until whole: made whole here first,
      // the clock held, so every scene rides the same frames.
      z.update(window.battlebike.state.dist, 1);
      for (let i = 0; i < 4000 && !z.mesh.visible; i++) z.update(window.battlebike.state.dist, 1);
      // The loading screen (its fade runs on the real clock) and the HUD out of the way: the range alone.
      const l = document.getElementById('loader');
      if (l) l.style.display = 'none';
      const hud = document.getElementById('hud');
      if (hud) hud.style.visibility = 'hidden';
      // No film grain: it differs from run to run, and hides the small differences being looked for.
      window.battlebike.look.grain = 0;
    }, lift);
    for (let f = 1; f <= scene.frames; f++) {
      await page.evaluate(() => {
        const s = window.battlebike.state;
        for (let i = s.obstacles.length - 1; i >= 0; i--) s.obstacles.splice(i, 1);
        s.nextRowD = s.dist + 600;
        s.nextForkD = Math.max(s.nextForkD, s.dist + 600);
        s.nextRampD = Math.max(s.nextRampD, s.dist + 600);
        return window.__clock.frame();
      });
    }
    const url = await page.evaluate((city) => {
      window.battlebike.view.world.city.group.visible = !!city;
      return window.__clock.shot();
    }, !!scene.city);
    if (!url) throw new Error(`${scene.name}: no frame drawn`);
    const file = path.join(o.out, `${o.size}-${scene.name}.png`);
    fs.writeFileSync(file, Buffer.from(url.split(',')[1], 'base64'));
    console.log(file);
    await page.close();
  }
  await browser.close();
  server.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
