#!/usr/bin/env node
/**
 * The music's evidence clips (Ed, 2026-12-06), rendered offline (OfflineAudioContext) with the game's own
 * engine in the music lab page, saved as MP3 (needs ffmpeg) and measured: loudness each second, the peak,
 * and the tempo and gear every half second.
 *
 *   npm run build:lab && node scripts/music-clips.cjs [--out DIR] [--only NAME] [--wav] [--starfield]
 *
 * Clips: each drum & bass style for 15 s at the number 1,000,000; a sweep from 28 to 120 m/s and back;
 * the synthwave alone with the tempo following 28 to 65 m/s (normal play); and the same sweep with a
 * crossfade instead of the drop. --starfield renders only the starfield lead's clips (src/audio/starLead.ts; Ed,
 * 2026-12-12), one for each of its three takes: hyperspace from the start at its tempo, into the starfield at 10 s, out
 * again at 72 s, a breakdown asked for at 20 s (its rest from about 23 s, its build from about 34 s, the melody back at about 46 s), with the whisper reading over it as in play, to frames/starfield-lead/ unless --out says otherwise.
 */
'use strict';
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { serve } = require('./bench.cjs');

function wav(left, right, rate) {
  const n = left.length;
  const bytes = Buffer.alloc(44 + n * 4);
  bytes.write('RIFF', 0);
  bytes.writeUInt32LE(36 + n * 4, 4);
  bytes.write('WAVEfmt ', 8);
  bytes.writeUInt32LE(16, 16);
  bytes.writeUInt16LE(1, 20);
  bytes.writeUInt16LE(2, 22);
  bytes.writeUInt32LE(rate, 24);
  bytes.writeUInt32LE(rate * 4, 28);
  bytes.writeUInt16LE(4, 32);
  bytes.writeUInt16LE(16, 34);
  bytes.write('data', 36);
  bytes.writeUInt32LE(n * 4, 40);
  const s = (x) => Math.round(Math.max(-1, Math.min(1, x)) * 32767);
  for (let i = 0; i < n; i++) {
    bytes.writeInt16LE(s(left[i]), 44 + i * 4);
    bytes.writeInt16LE(s(right[i]), 46 + i * 4);
  }
  return bytes;
}

async function main() {
  const a = process.argv.slice(2);
  const starfield = a.includes('--starfield');
  const out = a.includes('--out') ? a[a.indexOf('--out') + 1] : starfield ? 'frames/starfield-lead' : 'frames/music-tempo';
  const only = a.includes('--only') ? a[a.indexOf('--only') + 1] : null;
  fs.mkdirSync(out, { recursive: true });
  const server = await serve(path.resolve('dist-lab'));
  const browser = await chromium.launch();
  const page = await browser.newPage();
  page.on('pageerror', (e) => console.error('page error:', e.message));
  await page.goto(`http://127.0.0.1:${server.address().port}/music.html`);
  await page.waitForFunction(() => window.musicLab);

  const million = 106.25;
  const hyperspace = 161;
  // (the whisper over them, as in play: Ed, 2026-12-12, "when you're making samples, please put the voiceover over them")
  const starClips = ['bright', 'harsh', 'raw'].map((lead) => ({
    name: `starfield-${lead}`, seconds: 80, speeds: [[0, hyperspace]], set: { starLead: lead }, hyper: [0, 999], star: [10, 72],
    voice: { from: 2, seed: 20261212, first: 4 }, breakdown: 20,
  }));
  const clips = starfield ? starClips : [
    ...['liquid', 'neuro', 'jumpup', 'amen'].map((style) => ({ name: `dnb-${style}`, seconds: style === 'liquid' ? 30 : 15, speeds: [[0, million]], set: { style } })),
    { name: 'sweep-28-120-28', seconds: 72, speeds: [[0, 28], [4, 28], [34, 120], [42, 120], [67, 28], [72, 28]], set: { style: 'liquid' } },
    { name: 'sweep-crossfade-neuro', seconds: 72, speeds: [[0, 28], [4, 28], [34, 120], [42, 120], [67, 28], [72, 28]], set: { style: 'neuro', transition: 'crossfade' } },
    { name: 'synth-tempo-28-65', seconds: 40, speeds: [[0, 28], [5, 28], [25, 65], [32, 65], [40, 28]], set: { dnbOn: false } },
  ];
  const chosen = clips.filter((c) => !only || c.name === only);

  for (const c of chosen) {
    const t0 = Date.now();
    const r = await page.evaluate(async (c) => {
      const settings = { ...window.musicLab.defaultMusicSettings(), ...c.set };
      const got = await window.musicLab.render({ seconds: c.seconds, speeds: c.speeds, settings, hyper: c.hyper, star: c.star, voice: c.voice, breakdown: c.breakdown });
      return { rate: got.rate, left: Array.from(got.left), right: Array.from(got.right), bpm: got.bpm };
    }, c);
    const ms = Date.now() - t0;
    const file = path.join(out, `${c.name}.wav`);
    fs.writeFileSync(file, wav(r.left, r.right, r.rate));
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', file, '-codec:a', 'libmp3lame', '-b:a', '96k', file.replace(/\.wav$/, '.mp3')]);
    if (!a.includes('--wav')) fs.unlinkSync(file);
    let peak = 0;
    const rms = [];
    for (let s = 0; s < c.seconds; s++) {
      let sum = 0;
      for (let i = s * r.rate; i < (s + 1) * r.rate && i < r.left.length; i++) {
        peak = Math.max(peak, Math.abs(r.left[i]), Math.abs(r.right[i]));
        sum += r.left[i] * r.left[i];
      }
      rms.push(Math.sqrt(sum / r.rate).toFixed(3));
    }
    console.log(`\n${c.name}: ${c.seconds} s rendered in ${(ms / 1000).toFixed(1)} s; peak ${peak.toFixed(3)}`);
    console.log(`rms each second: ${rms.join(' ')}`);
    console.log(`tempo and gear every 0.5 s: ${r.bpm.map(([t, b, g]) => `${t}:${b}${g === 'dnb' ? 'D' : ''}`).join(' ')}`);
  }
  await browser.close();
  server.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
