#!/usr/bin/env node
/**
 * The title card's striped sun against the lettering (Ed, 2026-12-08: no bar edge of the sun may touch the
 * top or bottom of NIGHT or FACTOR, at any screen size). At each size it loads the title card under the
 * bench's harness, measures where the real glyphs' tops and bottoms fall on screen (a zero-size inline box
 * on each line's baseline, plus the canvas's ink extents for that line's text in the h1's own font), reads
 * the sun's bar edges from its computed mask, and prints the nearest bar edge to each; it fails (exit 1) if
 * any is closer than --min px. It also checks "Riemann's Revenge" fits inside the screen. With --shots it
 * saves a frame of the card at each size into --out.
 *
 *   node scripts/title-sun.cjs [--dist DIR] [--sizes 360x740,390x844,...] [--min 3] [--shots] [--out DIR]
 */
'use strict';
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const { build, serve, harness, ready } = require('./bench.cjs');

const DEFAULT_SIZES = '320x568,360x740,390x844,412x915,740x360,844x390,768x1024,1024x768,1280x720,1920x1080';

async function main() {
  const a = process.argv.slice(2);
  const opt = (k, d) => (a.includes(k) ? a[a.indexOf(k) + 1] : d);
  const dist = path.resolve(opt('--dist') || build());
  const min = +opt('--min', 3);
  const shots = a.includes('--shots');
  const out = opt('--out', path.join('frames', 'title-sun'));
  if (shots) fs.mkdirSync(out, { recursive: true });
  const server = await serve(dist);
  const url = `http://127.0.0.1:${server.address().port}/index.html`;
  const browser = await chromium.launch({
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
  });
  let bad = 0;
  for (const s of opt('--sizes', DEFAULT_SIZES).split(',')) {
    const [width, height] = s.split('x').map(Number);
    const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: shots ? 2 : 1, hasTouch: width < 900 });
    const page = await context.newPage();
    await page.addInitScript(harness);
    await page.addInitScript(() => { window.__noLoader = true; });
    await page.goto(url);
    await ready(page);
    await page.evaluate(() => document.fonts.ready);
    await page.evaluate(() => { window.__bench.sync = () => {}; window.__bench.step(30); });
    const m = await page.evaluate(() => {
      const h1 = document.querySelector('#title h1');
      const cs = getComputedStyle(h1);
      const ctx = document.createElement('canvas').getContext('2d');
      ctx.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
      const lines = [...h1.querySelectorAll('span')].map((span) => {
        const mark = document.createElement('i');
        mark.style.cssText = 'display:inline-block;width:0;height:0;vertical-align:baseline';
        span.appendChild(mark);
        const baseline = mark.getBoundingClientRect().top;
        mark.remove();
        const text = span.textContent.toUpperCase();
        const t = ctx.measureText(text);
        return { text, top: baseline - t.actualBoundingBoxAscent, bottom: baseline + t.actualBoundingBoxDescent };
      });
      const sun = document.querySelector('#title .sun');
      const r = sun.getBoundingClientRect();
      const mask = getComputedStyle(sun).maskImage || getComputedStyle(sun).webkitMaskImage;
      // The mask's stops, resolved to px by the browser; each length is an edge between bar and gap.
      const em = parseFloat(getComputedStyle(sun).fontSize);
      const lengths = [...mask.matchAll(/(-?[\d.]+)(px|em)/g)].map((x) => +x[1] * (x[2] === 'em' ? em : 1));
      const edges = [...new Set(lengths.filter((v) => v > 0 && v < r.height).map((v) => Math.round(v * 100) / 100))].map((v) => r.top + v);
      // The script's own glyphs (a range over its text, rotation included), not its block's full width.
      const range = document.createRange();
      range.selectNodeContents(document.querySelector('#title h2'));
      const h2 = range.getBoundingClientRect();
      return { font: cs.fontFamily, size: cs.fontSize, lines, edges, mask, sun: { top: r.top, height: r.height }, h2: { left: h2.left, right: h2.right }, vw: innerWidth };
    });
    if (!m.edges.length) throw new Error(`could not read the sun's mask: ${m.mask}`);
    const near = (y) => Math.min(...m.edges.map((e) => Math.abs(e - y)));
    const parts = [];
    for (const l of m.lines) {
      for (const [k, y] of [['top', l.top], ['bottom', l.bottom]]) {
        const d = near(y);
        if (d < min) bad++;
        parts.push(`${l.text} ${k} ${d.toFixed(1)}px${d < min ? ' (TOO CLOSE)' : ''}`);
      }
    }
    const fits = m.h2.left >= 0 && m.h2.right <= m.vw;
    if (!fits) bad++;
    console.log(`${s} h1 ${m.size}: ${parts.join(', ')}; script ${Math.round(m.h2.left)}..${Math.round(m.h2.right)} of ${m.vw}${fits ? '' : ' (CLIPPED)'}`);
    if (shots) {
      const box = await page.evaluate(() => {
        const r = document.querySelector('#title .card').getBoundingClientRect();
        return { x: 0, y: Math.max(0, r.top - 10), width: innerWidth, height: Math.min(innerHeight, r.height + 20) };
      });
      await page.screenshot({ path: path.join(out, `title-${s}.jpg`), type: 'jpeg', quality: 80, clip: box });
    }
    await context.close();
  }
  await browser.close();
  server.close();
  if (bad) {
    console.error(`${bad} problem(s)`);
    process.exit(1);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
