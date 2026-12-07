#!/usr/bin/env node
/**
 * The score at your peak (Ed, 2026-12-07): frames of the neon score over a few beats and its ease out
 * when the number drops, and a check that the glow's pulse lands on the music's beat.
 *
 *   node scripts/peakfx-frames.cjs [--dist DIR] [--out DIR]
 *
 * Real time, not the bench's harness: the beat comes from the Web Audio clock, which the harness does not
 * drive. A key press starts the sound (the harness hears nothing). For each beat the music laid, the
 * glow's opacity as read back from the page (getComputedStyle) is sampled every animation frame against
 * the audio clock as heard; prints, per beat, how far from the beat the brightest sample fell.
 */
'use strict';
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const { build, serve } = require('./bench.cjs');

const SIZES = { desktop: { width: 1280, height: 720, scale: 1 }, phone: { width: 390, height: 844, scale: 2 } };
const PALETTES = ['ink', 'lantern'];

async function main() {
  const a = process.argv.slice(2);
  const o = { out: 'peakfx-out' };
  for (let i = 0; i < a.length; i++) {
    if (a[i] === '--dist') o.dist = a[++i];
    else if (a[i] === '--out') o.out = a[++i];
  }
  const dist = path.resolve(o.dist || build());
  fs.mkdirSync(o.out, { recursive: true });
  const server = await serve(dist);
  const port = server.address().port;
  const browser = await chromium.launch({
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'],
  });
  const report = [];
  for (const [sizeName, size] of Object.entries(SIZES)) {
    for (const palette of PALETTES) {
      const tag = `${sizeName}-${palette}`;
      const context = await browser.newContext({ viewport: { width: size.width, height: size.height }, deviceScaleFactor: size.scale });
      const page = await context.newPage();
      page.on('pageerror', (e) => console.error(`${tag}: ${e}`));
      await page.goto(`http://127.0.0.1:${port}/index.html?seed=3&quality=0&score=30&palette=${palette}&peakfx=log&nowarm`);
      await page.waitForFunction(() => window.battlebike && document.querySelector('#score.peakfx'), null, { timeout: 60000 });
      await page.keyboard.press('Shift'); // starts the sound
      await page.waitForFunction(() => window.battlebike.musicStatus() !== null, null, { timeout: 20000 });
      await page.waitForTimeout(2500);
      const clip = sizeName === 'desktop' ? { x: 0, y: size.height - 110, width: 360, height: 110 } : { x: 0, y: size.height - 100, width: 260, height: 100 };
      // Sample the glow's opacity as drawn, every animation frame, against the audio clock as heard.
      const samples = await page.evaluate(
        () =>
          new Promise((resolve) => {
            const glow = document.querySelector('#score .pfx .glow');
            const neon = document.querySelector('#score .pfx .neon');
            const out = [];
            const t0 = performance.now();
            const step = () => {
              const fx = window.nightfactorPeakFx;
              const last = fx.samples[fx.samples.length - 1];
              out.push({ heard: last[1], phase: last[2], glow: Number(getComputedStyle(glow).opacity), neon: Number(getComputedStyle(neon).opacity), color: getComputedStyle(neon).color, fromMusic: last[4] });
              if (performance.now() - t0 < 4000) requestAnimationFrame(step);
              else resolve({ out, beats: fx.beats(), status: window.battlebike.musicStatus() });
            };
            requestAnimationFrame(step);
          }),
      );
      // A few frames over the beats.
      for (let i = 0; i < 4; i++) {
        await page.screenshot({ path: path.join(o.out, `${tag}-peak-${i}.png`), clip });
        await page.waitForTimeout(140);
      }
      await page.screenshot({ path: path.join(o.out, `${tag}-full.png`) });
      // The ease out: one number down, below the peak.
      await page.keyboard.press('ArrowDown');
      const out = [];
      for (const ms of [100, 300, 600, 1200]) {
        await page.waitForTimeout(ms - (out.length ? [100, 300, 600, 1200][out.length - 1] : 0));
        const k = await page.evaluate(() => [Number(getComputedStyle(document.querySelector('#score .pfx .neon')).opacity), document.querySelector('#score').classList.contains('peakfx'), window.battlebike.state.score, window.battlebike.state.peak]);
        out.push({ ms, neon: k[0], shown: k[1], number: k[2], peak: k[3] });
        await page.screenshot({ path: path.join(o.out, `${tag}-out-${ms}ms.png`), clip });
      }
      // Each beat: the brightest drawn sample from 150 ms before to 250 ms after it.
      const { out: s, beats, status } = samples;
      const lo = s[0].heard;
      const hi = s[s.length - 1].heard;
      const offsets = [];
      for (const b of [...new Set(beats.beats)].sort((x, y) => x - y)) {
        if (b < lo + 0.15 || b > hi - 0.25) continue;
        let best = null;
        for (const x of s) if (x.heard >= b - 0.15 && x.heard <= b + 0.25 && (!best || x.glow > best.glow)) best = x;
        if (best) offsets.push(Math.round((best.heard - b) * 1000));
      }
      // At this frame rate (SwiftShader draws a few frames a second) the brightest sample need not fall on the
      // beat, so also: the phase each drawn frame used against the phase worked out here from the beats the music
      // laid, and the glow drawn against the glow that phase should give (the envelope in src/hud.ts, fully in).
      const sorted = [...new Set(beats.beats)].sort((x, y) => x - y);
      const env = (p) => Math.max(p > 0.93 ? ((p - 0.93) / 0.07) ** 2 : 0, Math.exp(-5 * p));
      let phaseErr = 0;
      let glowErr = 0;
      let n = 0;
      for (const x of s) {
        const i = sorted.findIndex((b, j) => b <= x.heard && (sorted[j + 1] ?? Infinity) > x.heard);
        if (i < 0 || i + 1 >= sorted.length) continue;
        const p = (x.heard - sorted[i]) / (sorted[i + 1] - sorted[i]);
        phaseErr = Math.max(phaseErr, Math.abs(p - x.phase) * (sorted[i + 1] - sorted[i]) * 1000);
        glowErr = Math.max(glowErr, Math.abs(0.15 + 0.85 * env(x.phase) - x.glow));
        n++;
      }
      const gaps = s.slice(1).map((x, i) => x.heard - s[i].heard).filter((g) => g > 0);
      const frame = Math.round((1000 * gaps.reduce((p, q) => p + q, 0)) / Math.max(1, gaps.length));
      const glows = s.map((x) => x.glow);
      const row = { tag, bpm: status && Math.round(status.bpm * 10) / 10, fromMusic: s.every((x) => x.fromMusic === 1), frameMs: frame, beatOffsetsMs: offsets, frames: n, maxPhaseErrMs: Math.round(phaseErr), maxGlowErr: glowErr.toFixed(3), glowMin: Math.min(...glows).toFixed(2), glowMax: Math.max(...glows).toFixed(2), colours: [...new Set(s.filter((_, i) => i % 15 === 0).map((x) => x.color))].slice(0, 6), easeOut: out };
      report.push(row);
      console.log(JSON.stringify(row));
      await context.close();
    }
  }
  fs.writeFileSync(path.join(o.out, 'report.json'), JSON.stringify(report, null, 2));
  await browser.close();
  server.close();
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
