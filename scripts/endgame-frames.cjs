#!/usr/bin/env node
/**
 * Frames of the endgame prototype (src/render/endgame.ts, `?endgame=`), under the bench's deterministic
 * harness (fixed 60 Hz clock, seeded Math.random, SwiftShader), laid out as one labelled showsheet per
 * screen size.
 *
 *   node scripts/endgame-frames.cjs [--dist DIR] [--out DIR] [--only name,name] [--size desktop|phone|both] [--no-sheet]
 *
 * Each scene loads the game with its own address, keeps the road clear but for the scene's own
 * obstacles (lanes counted from the lead bike, metres ahead), can press keys on given frames, and
 * saves <out>/<size>-<scene>.png; then <out>/showsheet-<size>.jpg puts them all on one sheet with
 * their captions.
 */
'use strict';
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const { build, serve, harness } = require('./bench.cjs');

const SIZES = {
  desktop: { width: 1280, height: 720, scale: 1 },
  phone: { width: 390, height: 844, scale: 2 },
};

// 3 · 5 · 66,666,667 (about a billion, 147 m/s) and 3 · 5 · 300,000,000,000,089 (4.5 quadrillion, 214 m/s)
const BILLION = 'score=1000000005';
const QUAD = 'score=4500000000001335';
// a dodge: singularities in the free lanes and, further on, across the formation's own lanes
const DODGE = [
  { lane: -1, ahead: 45 }, { lane: 4, ahead: 70 }, { lane: 5, ahead: 70 }, { lane: -1, ahead: 110 },
  { lane: 0, ahead: 150 }, { lane: 1, ahead: 150 }, { lane: 4, ahead: 190 }, { lane: 2, ahead: 240 }, { lane: 3, ahead: 240 },
];

const SCENES = [
  { group: '1 · City to void', name: 't0', query: `${BILLION}&endgame=proto&egfade=0`, caption: 'f = 0 — about a billion (147 m/s): the city as it is' },
  { group: '1 · City to void', name: 't1', query: `${BILLION}&endgame=proto&egfade=0.25`, caption: 'f = 0.25 — the towers sink into a thickening mist; the sky dims' },
  { group: '1 · City to void', name: 't2', query: `${BILLION}&endgame=proto&egfade=0.4`, caption: 'f = 0.4 — the city nearly gone; the ribbon shows through the road' },
  { group: '1 · City to void', name: 't3', query: `${BILLION}&endgame=proto&egfade=0.55`, caption: 'f = 0.55 — the road is the ribbon: rails σ = 0 and σ = 1, the critical line' },
  { group: '1 · City to void', name: 't4', query: `${BILLION}&endgame=proto&egfade=0.75`, caption: 'f = 0.75 — the mist opens onto the void; the spiral curtains come up' },
  { group: '1 · City to void', name: 't5', query: `${BILLION}&endgame=proto&egfade=1`, caption: 'f = 1 — the void: the critical strip, the spiral, the stars' },
  { group: '2 · The ribbon (the critical strip)', name: 'r-phase', query: `${BILLION}&endgame=ribbon,phase&egfade=1`, caption: 'A · phase: hue = arg ζ on the prime scale, sawtooth of log|ζ|; zeros where all colours meet (recommended)' },
  { group: '2 · The ribbon (the critical strip)', name: 'r-contour', query: `${BILLION}&endgame=ribbon,contour&egfade=1`, caption: 'B · contour: dark, lines of constant arg ζ (in colour) and |ζ| (pale) converge on each zero' },
  { group: '2 · The ribbon (the critical strip)', name: 'r-heat', query: `${BILLION}&endgame=ribbon,heat&egfade=1`, caption: 'C · heat: brightness from −log|ζ| as in the zeta range; each zero a hot spot on the line' },
  { group: '2 · The ribbon (the critical strip)', name: 'r-flat', query: `${BILLION}&endgame=ribbon,flat&egfade=1`, caption: 'D · no ζ: lanes of light, the rails, the line, zeros and Gram ticks only (baseline)' },
  { group: '3 · The spiral tunnel', name: 's-curtains', query: `${BILLION}&endgame=phase,curtains,nosing&egfade=1`, caption: 'A · curtains: Σ n^−s minus its tail every 60 m, each at its own t; it winds in to ζ(s), on the axis at a zero (recommended)' },
  { group: '3 · The spiral tunnel', name: 's-vortex', query: `${BILLION}&endgame=phase,vortex,nosing&egfade=1`, caption: 'B · vortex: one vast spiral on the horizon, turning as t climbs; its eye crosses the road at each zero' },
  { group: '4 · Singularities (formation dodging)', name: 'g-lens', query: `${QUAD}&endgame=phase,curtains,lens&egfade=1`, obstacles: DODGE, keys: { 52: 'ArrowLeft' }, caption: 'A · lens: dark core, photon ring in the hazard colour; the ribbon’s lines bend round it (recommended)' },
  { group: '4 · Singularities (formation dodging)', name: 'g-pole', query: `${QUAD}&endgame=phase,curtains,pole&egfade=1`, obstacles: DODGE, keys: { 52: 'ArrowLeft' }, caption: 'B · pole: a funnel of light |1/(s−a)|; the ribbon’s colours wind once round it' },
  { group: '4 · Singularities (formation dodging)', name: 'g-orb', query: `${QUAD}&endgame=phase,curtains,orb&egfade=1`, obstacles: DODGE, keys: { 52: 'ArrowLeft' }, caption: 'C · orb: a dark sphere with a hazard rim, nothing bent (cheapest)' },
  { group: '5 · Hero', name: 'hero', query: `${QUAD}&endgame=proto&egfade=1&palette=ink`, obstacles: DODGE, keys: { 50: 'ArrowLeft' }, caption: 'Everything at 4.5 quadrillion (214 m/s): phase ribbon, curtains, lens singularities — Ink and vermilion' },
  { group: '5 · Hero', name: 'hero-steel', query: `${QUAD}&endgame=proto&egfade=1&palette=steel`, obstacles: DODGE, keys: { 50: 'ArrowLeft' }, caption: 'The same in Steel to ember (the palette drift carries through the void)' },
];
const SHOT_AT = 58;

function args() {
  const a = process.argv.slice(2);
  const o = { out: 'frames/endgame', only: null, size: 'both', sheet: true };
  for (let i = 0; i < a.length; i++) {
    const k = a[i];
    const v = () => a[++i];
    if (k === '--dist') o.dist = v();
    else if (k === '--out') o.out = v();
    else if (k === '--only') o.only = v().split(',');
    else if (k === '--size') o.size = v();
    else if (k === '--no-sheet') o.sheet = false;
    else throw new Error(`unknown option ${k}`);
  }
  return o;
}

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');

async function sheet(browser, o, sizeName) {
  const size = SIZES[sizeName];
  const cols = sizeName === 'desktop' ? 3 : 6;
  const cellW = sizeName === 'desktop' ? 560 : 260;
  const cellH = Math.round((cellW * size.height) / size.width);
  const groups = [];
  for (const s of SCENES) {
    const file = path.resolve(o.out, `${sizeName}-${s.name}.png`);
    if (!fs.existsSync(file)) continue;
    let g = groups.find((x) => x.name === s.group);
    if (!g) groups.push((g = { name: s.group, items: [] }));
    g.items.push({ ...s, src: 'data:image/png;base64,' + fs.readFileSync(file).toString('base64') });
  }
  const html = `<!doctype html><meta charset="utf-8"><style>
    body { margin: 0; padding: 28px 32px 36px; background: #0b0814; color: #e8e2f0; font: 15px/1.35 system-ui, sans-serif; width: ${cols * (cellW + 16) + 48}px; }
    h1 { font-size: 26px; margin: 0 0 4px; } .sub { color: #b9b0c8; margin: 0 0 18px; max-width: 1500px; }
    h2 { font-size: 18px; margin: 22px 0 10px; color: #f6d474; }
    .row { display: flex; flex-wrap: wrap; gap: 16px; }
    figure { margin: 0; width: ${cellW}px; } img { width: ${cellW}px; height: ${cellH}px; display: block; border-radius: 4px; }
    figcaption { margin-top: 6px; font-size: ${sizeName === 'desktop' ? 14 : 12.5}px; color: #d8d0e4; }
    figcaption b { color: #fff; }
  </style>
  <h1>Night Factor — endgame mock-ups: riding the critical strip (${sizeName === 'desktop' ? 'desktop 1280×720' : 'phone 390×844, upright'})</h1>
  <p class="sub">Prototype in the game's own renderer (<code>?endgame=</code>, look only, not in play). The ribbon is the strip 0 &lt; Re s &lt; 1: σ = 0 the left rail, σ = 1 the right, the critical line σ = ½ down the middle; riding forward climbs t (36 m per unit, from t = 1,000). ζ by Euler–Maclaurin (N = t/3 + 15 terms, 10 Bernoulli corrections; checked against Riemann–Siegel and the count of 649 zeros below t = 1,000). Zeros (hot points and faint gates) and Gram points (ticks) are found from Hardy's Z. SwiftShader frames.</p>
  ${groups.map((g) => `<h2>${esc(g.name)}</h2><div class="row">${g.items.map((it) => `<figure><img src="${it.src}"><figcaption><b>${esc(it.name)}</b> — ${esc(it.caption)}</figcaption></figure>`).join('')}</div>`).join('')}`;
  const context = await browser.newContext({ viewport: { width: 800, height: 600 }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  await page.setContent(html);
  const file = path.join(o.out, `showsheet-${sizeName}.jpg`);
  await page.screenshot({ path: file, fullPage: true, type: 'jpeg', quality: 86 });
  await context.close();
  console.log(file);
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
  for (const sizeName of sizes) {
    const size = SIZES[sizeName];
    for (const scene of SCENES) {
      if (o.only && !o.only.includes(scene.name)) continue;
      const context = await browser.newContext({ viewport: { width: size.width, height: size.height }, deviceScaleFactor: size.scale });
      const page = await context.newPage();
      page.on('pageerror', (e) => console.error(`${scene.name}: ${e}`));
      page.on('console', (m) => { if (m.type() === 'error') console.error(`${scene.name}: ${m.text()}`); });
      await page.addInitScript(harness);
      await page.goto(`http://127.0.0.1:${port}/index.html?seed=3&quality=3&${scene.query}`);
      // ready() steps the game until it is up: keep the road clear meanwhile, so nothing is hit.
      await page.waitForFunction(() => !!window.__bench);
      for (let i = 0; i < 3000; i++) {
        const done = await page.evaluate(() => {
          const bb = window.battlebike;
          if (bb && bb.state) { bb.state.obstacles.length = 0; bb.state.nextRowD = bb.state.dist + 900; bb.state.nextForkD = Math.max(bb.state.nextForkD, bb.state.dist + 3000); bb.state.ramps.length = 0; bb.state.nextRampD = bb.state.dist + 900; if (bb.state.offRoad) bb.state.offRoad.length = 0; }
          if (bb && bb.view && !(window.nfLoad && window.nfLoad.showing())) return true;
          window.__bench.step(1);
          return false;
        });
        if (done) break;
        if (i < 20) await new Promise((r) => setTimeout(r, 100));
      }
      await page.evaluate(() => { window.__bench.frame = 0; });
      await page.evaluate(() => document.fonts.ready);
      await page.evaluate(() => { window.__bench.sync = () => {}; });
      const client = await context.newCDPSession(page);
      for (let f = 1; f <= SHOT_AT; f++) {
        await page.evaluate(({ obstacles, f }) => {
          const s = window.battlebike.state;
          for (let i = s.obstacles.length - 1; i >= 0; i--) if (!(s.obstacles[i].id >= 990000)) s.obstacles.splice(i, 1);
          s.walls && (s.walls.length = 0);
          s.nextRowD = s.dist + 900;
          s.nextForkD = Math.max(s.nextForkD, s.dist + 900);
          s.nextRampD = Math.max(s.nextRampD, s.dist + 900);
          s.ramps.length = 0;
          if (s.offRoad) s.offRoad.length = 0;
          if (obstacles && f === 2) {
            obstacles.forEach((ob, i) => {
              const lane = s.lead + s.facing * ob.lane;
              if (lane < s.corridorLeft || lane > s.corridorRight) return;
              s.obstacles.push({ id: 990000 + i, kind: 'barrel', row: -1, lane, d: s.dist + s.speed * 0.4 + ob.ahead, level: 2, size: 0.6, passed: false, v: 0, targetV: 0, targetLane: lane, signal: 0, think: 99 });
            });
          }
          window.__bench.step(1);
        }, { obstacles: scene.obstacles, f });
        const key = scene.keys && scene.keys[f];
        if (key) await page.keyboard.press(key);
      }
      await page.evaluate(() => document.getElementById('banner')?.classList.remove('show'));
      const shot = await client.send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: size.width, height: size.height, scale: size.scale } });
      const file = path.join(o.out, `${sizeName}-${scene.name}.png`);
      fs.writeFileSync(file, Buffer.from(shot.data, 'base64'));
      const info = await page.evaluate(() => ({ score: window.battlebike.state.score, speed: window.battlebike.state.speed, alive: window.battlebike.state.alive }));
      console.log(file, JSON.stringify(info));
      await context.close();
    }
    if (o.sheet) await sheet(browser, o, sizeName);
  }
  await browser.close();
  server.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
