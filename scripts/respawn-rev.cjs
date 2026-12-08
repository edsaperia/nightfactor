#!/usr/bin/env node
/**
 * The new 2's long rev after a wipeout (Ed, 2026-12-06), rendered offline (OfflineAudioContext) in the
 * game's own page, saved as a WAV and measured: its length, how loud it is against the score-up rev,
 * and how its pitch moves, every 0.1 s, by autocorrelation (which finds the firing rate: the throb and
 * the square an octave down; the engine's fundamental is twice it). Below 25 Hz it reads 25.
 *
 *   node scripts/respawn-rev.cjs [--dist DIR] [--out FILE.wav]
 */
'use strict';
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const { build, serve } = require('./bench.cjs');

function wav(samples, rate) {
  const bytes = Buffer.alloc(44 + samples.length * 2);
  bytes.write('RIFF', 0);
  bytes.writeUInt32LE(36 + samples.length * 2, 4);
  bytes.write('WAVEfmt ', 8);
  bytes.writeUInt32LE(16, 16);
  bytes.writeUInt16LE(1, 20);
  bytes.writeUInt16LE(1, 22);
  bytes.writeUInt32LE(rate, 24);
  bytes.writeUInt32LE(rate * 2, 28);
  bytes.writeUInt16LE(2, 32);
  bytes.writeUInt16LE(16, 34);
  bytes.write('data', 36);
  bytes.writeUInt32LE(samples.length * 2, 40);
  for (let i = 0; i < samples.length; i++) bytes.writeInt16LE(Math.round(Math.max(-1, Math.min(1, samples[i])) * 32767), 44 + i * 2);
  return bytes;
}

/** The strongest period between 25 and 160 Hz in a window, by autocorrelation. */
function pitch(x, rate) {
  let best = 0;
  let bestLag = 0;
  for (let lag = Math.floor(rate / 160); lag <= Math.ceil(rate / 25); lag++) {
    let sum = 0;
    for (let i = 0; i + lag < x.length; i++) sum += x[i] * x[i + lag];
    sum /= x.length - lag;
    if (sum > best) {
      best = sum;
      bestLag = lag;
    }
  }
  return bestLag ? rate / bestLag : 0;
}

function stats(x, from, to) {
  let peak = 0;
  let sum = 0;
  for (let i = from; i < to; i++) {
    peak = Math.max(peak, Math.abs(x[i]));
    sum += x[i] * x[i];
  }
  return { peak, rms: Math.sqrt(sum / Math.max(1, to - from)) };
}

async function main() {
  const a = process.argv.slice(2);
  const distArg = a.includes('--dist') ? a[a.indexOf('--dist') + 1] : null;
  const out = a.includes('--out') ? a[a.indexOf('--out') + 1] : 'respawn-rev.wav';
  const dist = path.resolve(distArg || build());
  const server = await serve(dist);
  const browser = await chromium.launch();
  const page = await browser.newPage();
  await page.goto(`http://127.0.0.1:${server.address().port}/index.html?notitle`);
  await page.waitForFunction(() => window.battlebike && window.battlebike.renderEffect);
  const got = await page.evaluate(async () => {
    const r = await window.battlebike.renderEffect('respawn');
    const u = await window.battlebike.renderEffect('up');
    return { rate: r.rate, respawn: Array.from(r.samples), up: Array.from(u.samples) };
  });
  await browser.close();
  server.close();

  const { rate, respawn, up } = got;
  fs.writeFileSync(out, wav(respawn, rate));
  let last = 0;
  for (let i = 0; i < respawn.length; i++) if (Math.abs(respawn[i]) > 0.003) last = i;
  const r = stats(respawn, 0, respawn.length);
  const u = stats(up, 0, up.length);
  console.log(`saved ${out}: ${(respawn.length / rate).toFixed(2)} s rendered, audible for ${(last / rate).toFixed(2)} s`);
  console.log(`peak ${r.peak.toFixed(3)} (score-up rev ${u.peak.toFixed(3)})`);
  const loudest = [];
  console.log('time s   firing Hz   rms   (fundamental = 2 x firing)');
  for (let t = 0; t + 0.1 <= last / rate; t += 0.1) {
    const from = Math.floor(t * rate);
    const to = Math.floor((t + 0.1) * rate);
    const w = respawn.slice(from, to);
    const s = stats(respawn, from, to);
    loudest.push(s.rms);
    console.log(`${t.toFixed(1).padStart(5)}   ${pitch(w, rate).toFixed(1).padStart(8)}   ${s.rms.toFixed(3)}`);
  }
  console.log(`loudest 0.1 s: rms ${Math.max(...loudest).toFixed(3)} (score-up rev, loudest 0.1 s: ${Math.max(...Array.from({ length: 7 }, (_, k) => stats(up, Math.floor(k * 0.1 * rate), Math.floor((k + 1) * 0.1 * rate)).rms)).toFixed(3)})`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
