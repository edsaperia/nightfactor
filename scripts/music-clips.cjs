#!/usr/bin/env node
/**
 * The music's evidence clips (Ed, 2026-12-06), rendered offline (OfflineAudioContext) with the game's own
 * engine in the music lab page, saved as MP3 (needs ffmpeg) and measured: loudness each second, the peak,
 * and the tempo and gear every half second.
 *
 *   npm run build:lab && node scripts/music-clips.cjs [--out DIR] [--only NAME] [--wav] [--starfield] [--lightriders] [--reprise] [--mechs] [--fights]
 *
 * Clips: each drum & bass style for 15 s at the number 1,000,000; a sweep from 28 to 120 m/s and back;
 * the synthwave alone with the tempo following 28 to 65 m/s (normal play); and the same sweep with a
 * crossfade instead of the drop. --starfield renders only the starfield lead's clips (src/audio/starLead.ts; Ed,
 * 2026-12-12), one for each of its three takes: hyperspace from the start at its tempo, into the starfield at 10 s, out
 * again at 72 s, with the whisper reading over it as in play, to frames/starfield-lead/ unless --out says otherwise.
 * --lightriders renders the light riders' sounds (Ed, 2026-12-13: "light riders sounds need to all be hyperspace sounds
 * instead of city sounds"): a few seconds in the city with the city's lane changes and swipe, the crossing (both voices
 * at half), then a stretch of hyperspace with lane changes, swipes, arches scored, a blocked steer, a near miss, pole
 * hits and a wipeout, the whisper over it, to frames/light-riders/. --reprise renders the city reprise lab's pairs (Ed,
 * 2026-12-13: "Make a few variations of all these ideas in a new music lab"): eight bars of the city's synthwave with
 * its hook (the same hook in every clip: one seed), then hyperspace and the starfield lead reprising it, a different
 * colour and its repeat, climb and resolve in each, the whisper over it, to frames/city-reprise/.
 * --mechs renders the mechs' footfalls (Ed, 2026-12-13): a small walker and a giant, each near, mid and far, and a giant
 * walking in from 400 m, over the city's synthwave and the whisper, to frames/mech-footfalls/.
 * --fights renders the fights between machines (Ed, 2026-12-13): a tank shell exchange, a laser duel, a rocket salvo and
 * bolt bursts, each near (30 m) and far (220 m), over the city's synthwave and the whisper, to frames/fight-sounds/.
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
  const lightriders = a.includes('--lightriders');
  const reprise = a.includes('--reprise');
  const mechs = a.includes('--mechs');
  const fights = a.includes('--fights');
  const out = a.includes('--out') ? a[a.indexOf('--out') + 1] : starfield ? 'frames/starfield-lead' : lightriders ? 'frames/light-riders' : reprise ? 'frames/city-reprise' : mechs ? 'frames/mech-footfalls' : fights ? 'frames/fight-sounds' : 'frames/music-tempo';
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
    voice: { from: 2, seed: 20261212, first: 4 },
  }));
  // (the light riders: a ten-billion-and-up score for the swipes' pitch; the crossing at 4 s, both voices at half)
  const n = 2e10;
  const city = (at, call, args) => ({ at, call, args });
  const light = (at, call, args) => ({ at, call, args });
  const lightClips = [{
    name: 'light-riders', seconds: 34, speeds: [[0, hyperspace]], set: { starLead: 'off' }, hyper: [0.5, 999],
    voice: { from: 2, seed: 20261212, first: 4 },
    sfx: [
      city(1.0, 'lane', [n]), city(1.6, 'lane', [n]), city(2.4, 'transform', [true, n, false]), city(3.2, 'nearMiss'),
      { at: 4.2, call: 'lane', args: [n], level: 0.5 }, { at: 4.2, call: 'laneLight', args: [1], level: 0.5 },
      light(6.0, 'laneLight', [1]), light(6.6, 'laneLight', [-1]), light(7.4, 'transform', [true, n, true]),
      light(9.0, 'jumpLight'), light(9.0, 'ringGate'), light(11.0, 'blockedLight'), light(12.5, 'nearMissLight'),
      light(14.0, 'laneLight', [1]), light(15.0, 'transform', [false, n, true]), light(17.0, 'poleCrash', ['pack']),
      light(19.0, 'laneLight', [-1]), light(20.5, 'jumpLight'), light(20.5, 'ringGate'), light(22.0, 'transform', [true, n, true]),
      light(23.5, 'poleCrash', ['bike']), light(26.0, 'laneLight', [1]), light(26.6, 'laneLight', [1]), light(28.5, 'poleCrash', ['wipeout']),
    ],
  }];
  // (the reprise: eight city bars at 108 a minute, about 17.8 s, then the throttle up into hyperspace and the starfield)
  const cityEnd = 8 * 4 * 60 / 108;
  const pair = (name, take, seconds = 54) => ({
    name: `reprise-${name}`, seconds, speeds: [[0, 28], [cityEnd, 28], [cityEnd + 0.05, hyperspace]], set: { starLead: 'harsh', dnbOn: false },
    hyper: [cityEnd, 999], star: [cityEnd, 999], voice: { from: 2, seed: 20261213, first: 4 },
    seed: 32, skipIntro: true, synthOnly: true, take: { reprise: 1, repriseFrom: 0, reprisePlace: 3, ...take },
  });
  const repriseClips = [
    pair('eighths-resolve-down', { repriseColour: 1 }),
    pair('doubles', { repriseColour: 1, repriseRepeat: 2 }),
    pair('speeding-up', { repriseColour: 1, repriseRepeat: 6 }),
  ];
  // (the mechs' footfalls, Ed 2026-12-13: a small walker and a giant, each near, mid and far, over the city's synthwave
  // and the whisper; and a giant walking in from 400 m)
  const steps = (size, dists, gap) => dists.map((dist, i) => ({ at: 2 + i * gap, call: 'footfall', args: [size, dist] }));
  const mechClips = [
    ...[['small', 0.25, 1.1], ['giant', 1, 1.8]].flatMap(([who, size, gap]) =>
      [['near', 25], ['mid', 110], ['far', 300]].map(([where, dist]) => ({
        name: `footfall-${who}-${where}`, seconds: 14, speeds: [[0, 28]], set: { dnbOn: false },
        voice: { from: 3, seed: 20261213, first: 4 }, sfx: steps(size, Array(Math.floor(10 / gap)).fill(dist), gap),
      }))),
    { name: 'footfall-giant-walking-in', seconds: 26, speeds: [[0, 28]], set: { dnbOn: false }, voice: { from: 3, seed: 20261213, first: 4 },
      sfx: steps(1, Array.from({ length: 12 }, (_, i) => 400 - i * 34), 1.8) },
  ];
  // (the fights between machines, Ed 2026-12-13, Duels.onEvent: each exchange near and far, over the city's synthwave and
  // the whisper; Sfx.fight(kind, size, distance, machine))
  const hit = (at, kind, size, dist, machine) => ({ at, call: 'fight', args: [kind, size, dist, machine] });
  const exchange = {
    tanks: (d) => [hit(1, 'aim', 0, d, 'tank'), hit(1.2, 'aim', 0, d + 8, 'tank'),
      ...[2.2, 5.0, 7.8].flatMap((t, i) => {
        const [from, to] = i % 2 ? [d + 8, d] : [d, d + 8];
        return [hit(t, 'shell', 0.45, from, 'tank'), hit(t, 'shellHit', 0.45, to, 'tank'), hit(t, 'jolt', 0, to, 'tank')];
      }),
      hit(10.4, 'burst', 0, d, 'tank'), ...[0, 0.3, 0.6].flatMap((k) => [hit(10.4 + k, 'shell', 0.45, d, 'tank'), hit(10.4 + k, 'shellHit', 0.45, d + 8, 'tank'), hit(10.4 + k, 'jolt', 0, d + 8, 'tank')])],
    lasers: (d) => [hit(1, 'aim', 0.4, d, 'mech'), hit(1.3, 'aim', 0.4, d + 10, 'mech'),
      ...[2, 3.4, 4.6, 6.2, 7.3, 9, 10.2, 11.5].flatMap((t, i) => {
        const [from, to] = i % 2 ? [d + 10, d] : [d, d + 10];
        return [hit(t, 'laser', 0.4, from, 'mech'), hit(t + 0.12, 'laserHit', 0.4, to, 'mech'), hit(t + 0.12, 'jolt', 0.4, to, 'mech')];
      })],
    rockets: (d) => [hit(1, 'aim', 0.8, d, 'mech'),
      ...[2, 7].flatMap((t0) => [hit(t0, 'burst', 0.8, d, 'mech'), ...[0, 0.25, 0.5, 0.75].flatMap((k) => [hit(t0 + k, 'rocket', 0.8, d, 'mech'), hit(t0 + k + 0.35, 'rocketHit', 0.8, d + 12, 'mech'), hit(t0 + k + 0.35, 'jolt', 0.5, d + 12, 'mech')])])],
    bolts: (d) => [hit(1, 'aim', 0.35, d, 'mech'),
      ...[2, 5, 8.5].flatMap((t0, j) => [hit(t0, 'burst', 0.35, d, 'mech'), ...Array.from({ length: 4 + j }, (_, k) => [hit(t0 + k * 0.09, 'bolt', 0.35, d, 'mech'), hit(t0 + k * 0.09 + 0.06, 'boltHit', 0.35, d + 10, 'mech')]).flat(), hit(t0 + 0.1, 'jolt', 0.35, d + 10, 'mech')])],
  };
  const fightClips = Object.entries(exchange).flatMap(([name, make]) => [['near', 30], ['far', 220]].map(([where, d]) => ({
    name: `fight-${name}-${where}`, seconds: 14, speeds: [[0, 28]], set: { dnbOn: false }, voice: { from: 3, seed: 20261213, first: 4 }, sfx: make(d),
  })));
  const clips = starfield ? starClips : lightriders ? lightClips : reprise ? repriseClips : mechs ? mechClips : fights ? fightClips : [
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
      const got = await window.musicLab.render({ seconds: c.seconds, speeds: c.speeds, settings, hyper: c.hyper, star: c.star, voice: c.voice, sfx: c.sfx, seed: c.seed, skipIntro: c.skipIntro, synthOnly: c.synthOnly, take: c.take, tranceFrom: c.tranceFrom });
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
