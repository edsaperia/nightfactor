#!/usr/bin/env node
/**
 * Night Factor soak test: one long automated ride, to catch leaks, caches that grow without limit and
 * slow decay over a long run.
 *
 * Runs the built game under the bench's deterministic harness (scripts/bench.cjs: Chromium on the
 * SwiftShader software renderer, seeded Math.random, a fixed clock) with the clock at 10 frames a second,
 * so every frame is 0.1 s of game time (the longest frame the game takes at once) and an hour of riding
 * is 36,000 frames. A simple rider plays: it dodges what would hurt it, swipes up when the way is clear,
 * and rides on through wipeouts (one long run, as players do). Every few seconds of game time it samples
 * the frame time, draw calls, triangles, live geometries, textures, shader programs and WebGL buffers, and
 * the JavaScript heap; every minute it forces a garbage collection first, so the heap line shows what is
 * really kept.
 *
 *   node scripts/soak.cjs [--minutes 60] [--size 480x270] [--dpr 1] [--every 50] [--out frames/perf-soak] [--dist DIR]
 *                         [--base seed=3&score=30&quality=3] [--query a=b]
 *
 * Writes soak.json (every sample), soak.html (the charts, inline SVG) and soak.png (a picture of them).
 * Timings on a software renderer are a proxy for a real graphics chip; the counts are exact.
 */
'use strict';
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const { build, serve, harness, ready, instrument } = require('./bench.cjs');

function args() {
  const a = process.argv.slice(2);
  const o = { minutes: 60, size: '480x270', every: 50, out: 'frames/perf-soak', query: '', dpr: 1, base: 'seed=3&score=30&quality=3' };
  for (let i = 0; i < a.length; i++) {
    const k = a[i];
    const v = () => a[++i];
    if (k === '--minutes') o.minutes = Number(v());
    else if (k === '--size') o.size = v();
    else if (k === '--every') o.every = Number(v());
    else if (k === '--out') o.out = v();
    else if (k === '--dist') o.dist = v();
    else if (k === '--query') o.query = v();
    else if (k === '--dpr') o.dpr = Number(v());
    else if (k === '--base') o.base = v();
    else throw new Error(`unknown option ${k}`);
  }
  return o;
}

/**
 * In the page: the rider. Each frame it weighs moving a lane either way, or the number one up or down,
 * against what is coming in the lanes the formation would take, and does whichever leaves it in least
 * trouble; with the way clear it now and then swipes up. Its own dice.
 */
function installRider() {
  const H = window.__bench;
  let dice = 99;
  const roll = () => ((dice = (dice * 1103515245 + 12345) >>> 0) / 4294967296);
  /** distinct primes of n, and how many bikes (lanes) they take */
  const primes = (n) => {
    const out = [];
    for (let p = 2; p * p <= n && p < 2e5; p++) if (n % p === 0) { out.push(p); while (n % p === 0) n /= p; }
    if (n > 1) out.push(n);
    return out;
  };
  H.rider = () => {
    const bb = window.battlebike;
    const s = bb && bb.state;
    if (!s || !s.alive) return;
    const trouble = (shift, ps) => {
      const weakest = Math.min(...ps);
      let t = 0;
      for (let i = 0; i < ps.length; i++) {
        const lane = s.lead + shift + s.facing * i;
        if (lane < s.roadLeft || lane > s.roadRight) return Infinity;
        for (const o of s.obstacles) {
          const ahead = o.d - s.dist;
          if (ahead < 3 || ahead > 30 + s.speed * 1.2) continue;
          if (Math.abs(o.lane - lane) < 0.6 && o.level >= weakest) t += 1 + 60 / ahead;
        }
      }
      return t;
    };
    const now = s.factors.map((f) => f.p);
    const options = [
      { t: trouble(0, now), act: null },
      { t: trouble(-1, now) + 0.01, act: { type: 'lane', dir: -1 } },
      { t: trouble(1, now) + 0.01, act: { type: 'lane', dir: 1 } },
    ];
    // The number up to three swipes either way (a smash wall wants one whose every prime beats it), one
    // swipe a frame towards the best; up is preferred a little, as a player climbing would.
    for (let d = -3; d <= 3; d++) {
      if (d === 0 || s.score + d < 2) continue;
      options.push({ t: trouble(0, primes(s.score + d)) + 0.02 * Math.abs(d) - (d > 0 ? 0.005 : 0), act: { type: 'shift', delta: d > 0 ? 1 : -1, side: 0 } });
    }
    options.sort((a, b) => a.t - b.t);
    const best = options[0];
    const stay = options.find((x) => x.act === null).t;
    if (best.act && best.t < stay) bb.input.push(best.act);
    else if (stay === 0 && roll() < 0.12) bb.input.push({ type: 'shift', delta: 1, side: 0 });
  };
}

/** In the page: one sample of everything counted. */
function sample() {
  const H = window.__bench;
  const bb = window.battlebike;
  const r = bb.view.renderer;
  const mem = performance.memory;
  return {
    dist: Math.round(bb.state.dist), score: bb.state.score, peak: bb.state.peak, respawns: bb.state.respawns,
    geometries: r.info.memory.geometries, textures: r.info.memory.textures, programs: (r.info.programs || []).length,
    glBuffers: H.live.buffers, glTextures: H.live.textures, glPrograms: H.live.programs, glFramebuffers: H.live.framebuffers,
    heap: mem ? mem.usedJSHeapSize : 0, quality: bb.look.quality,
  };
}

const median = (xs) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : NaN; };

async function main() {
  const o = args();
  const m = /^(\d+)x(\d+)$/.exec(o.size);
  if (!m) throw new Error(`bad size ${o.size}`);
  const dist = path.resolve(o.dist || build());
  fs.mkdirSync(o.out, { recursive: true });
  const server = await serve(dist);
  const browser = await chromium.launch({
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--disable-gpu-vsync',
      '--enable-precise-memory-info', '--js-flags=--expose-gc'],
  });
  const context = await browser.newContext({ viewport: { width: +m[1], height: +m[2] }, deviceScaleFactor: o.dpr });
  const page = await context.newPage();
  const problems = [];
  page.on('pageerror', (e) => problems.push(String(e)));
  page.on('console', (msg) => { if (msg.type() === 'error') problems.push(msg.text()); });
  await page.addInitScript(() => { window.__benchFps = 10; });
  await page.addInitScript(harness);
  await page.addInitScript(() => { window.__noLoader = true; });
  const q = `${o.base}${o.query ? `&${o.query}` : ''}`;
  await page.goto(`http://127.0.0.1:${server.address().port}/index.html?${q}`);
  await ready(page);
  await page.evaluate(() => document.fonts.ready);
  // The bench's timing of each frame to the end of the GPU's work.
  await page.evaluate(instrument, false);
  await page.evaluate(installRider);
  const client = await context.newCDPSession(page);

  const totalFrames = Math.round(o.minutes * 60 * 10);
  const samples = [];
  const started = Date.now();
  let gcHeap = null;
  for (let f = 0; f < totalFrames; f += o.every) {
    const t = await page.evaluate((k) => {
      const H = window.__bench;
      const out = [];
      for (let i = 0; i < k; i++) {
        H.rider();
        const [rec] = H.step(1);
        out.push([rec.whole, rec.js, rec.calls, rec.tris]);
      }
      return out;
    }, Math.min(o.every, totalFrames - f));
    const s = await page.evaluate(sample);
    const minute = Math.floor((f + o.every) / 600);
    // Once a game minute: a full garbage collection, then the heap that is really kept.
    if (minute !== Math.floor(f / 600) || f === 0) {
      await client.send('HeapProfiler.collectGarbage');
      gcHeap = (await client.send('Runtime.getHeapUsage')).usedSize;
    }
    samples.push({
      t: +((f + o.every) / 10).toFixed(1),
      frameMs: +median(t.map((x) => x[0])).toFixed(1),
      frameMax: +Math.max(...t.map((x) => x[0])).toFixed(1),
      jsMs: +median(t.map((x) => x[1])).toFixed(2),
      jsMax: +Math.max(...t.map((x) => x[1])).toFixed(1),
      calls: median(t.map((x) => x[2])),
      tris: median(t.map((x) => x[3])),
      ...s, gcHeap,
    });
    if (samples.length % 24 === 0) {
      const last = samples[samples.length - 1];
      const mins = ((Date.now() - started) / 60000).toFixed(1);
      console.log(`${(last.t / 60).toFixed(1)} game min (${mins} real): ${last.dist} m, on ${last.score}, peak ${last.peak}, ${last.respawns} respawns, frame ${last.frameMs} ms, calls ${last.calls}, geo ${last.geometries}, tex ${last.textures}, prog ${last.programs}, heap ${(last.gcHeap / 1e6).toFixed(1)} MB`);
      fs.writeFileSync(path.join(o.out, 'soak.json'), JSON.stringify({ query: q, size: o.size, samples, problems }, null, 0));
    }
  }
  fs.writeFileSync(path.join(o.out, 'soak.json'), JSON.stringify({ query: q, size: o.size, samples, problems }, null, 0));
  const html = chart(samples, q, o);
  fs.writeFileSync(path.join(o.out, 'soak.html'), html);
  const shot = await browser.newPage({ viewport: { width: 1100, height: 1180 }, deviceScaleFactor: 1 });
  await shot.setContent(html);
  await shot.screenshot({ path: path.join(o.out, 'soak.png'), fullPage: true });
  console.log(JSON.stringify(summary(samples), null, 1));
  if (problems.length) console.log('problems:', problems.slice(0, 10));
  await browser.close();
  server.close();
}

/** First and last minute compared, and the largest each count reached. */
function summary(samples) {
  const first = samples.filter((s) => s.t <= 120 && s.t > 30);
  const last = samples.filter((s) => s.t > samples[samples.length - 1].t - 90);
  const keys = ['frameMs', 'jsMs', 'calls', 'tris', 'geometries', 'textures', 'programs', 'glBuffers', 'glTextures', 'gcHeap'];
  const out = {};
  for (const k of keys) out[k] = { early: median(first.map((s) => s[k])), late: median(last.map((s) => s[k])), max: Math.max(...samples.map((s) => s[k] || 0)) };
  const end = samples[samples.length - 1];
  out.ride = { minutes: +(end.t / 60).toFixed(1), metres: end.dist, peak: end.peak, respawns: end.respawns };
  return out;
}

/** The charts: one small line chart per measure against game minutes, inline SVG. */
function chart(samples, q, o) {
  const series = [
    ['frame time, ms (median of each sample, SwiftShader)', 'frameMs', '#2a7ab8'],
    ['JavaScript per frame, ms', 'jsMs', '#2a7ab8'],
    ['draw calls', 'calls', '#2a7ab8'],
    ['triangles', 'tris', '#2a7ab8'],
    ['live geometries (three.js)', 'geometries', '#b85a2a'],
    ['live textures (three.js)', 'textures', '#b85a2a'],
    ['WebGL buffers', 'glBuffers', '#b85a2a'],
    ['shader programs', 'programs', '#b85a2a'],
    ['JS heap after a forced GC, MB', 'gcHeap', '#3a8a4a', 1e-6],
    ['peak number (log10)', 'peak', '#6a4a9a', 'log'],
  ];
  const W = 520, Hh = 190, P = { l: 52, r: 12, t: 26, b: 28 };
  const tmax = samples[samples.length - 1].t / 60;
  const one = ([title, key, colour, scale]) => {
    const val = (s) => (scale === 'log' ? Math.log10(Math.max(1, s[key])) : (s[key] || 0) * (scale || 1));
    const ys = samples.map(val);
    let lo = Math.min(...ys), hi = Math.max(...ys);
    if (key !== 'peak') lo = Math.min(lo, 0);
    if (hi - lo < 1e-9) hi = lo + 1;
    const x = (t) => P.l + (t / 60 / tmax) * (W - P.l - P.r);
    const y = (v) => Hh - P.b - ((v - lo) / (hi - lo)) * (Hh - P.t - P.b);
    const pts = samples.map((s, i) => `${x(s.t).toFixed(1)},${y(ys[i]).toFixed(1)}`).join(' ');
    const ticks = [lo, (lo + hi) / 2, hi].map((v) => `<text x="${P.l - 6}" y="${y(v) + 4}" text-anchor="end">${v >= 1000 ? Math.round(v).toLocaleString('en-GB') : +v.toFixed(1)}</text><line x1="${P.l}" x2="${W - P.r}" y1="${y(v)}" y2="${y(v)}" class="grid"/>`).join('');
    const xt = [];
    for (let mnt = 0; mnt <= tmax + 1e-9; mnt += tmax > 30 ? 10 : 5) xt.push(`<text x="${x(mnt * 60)}" y="${Hh - 8}" text-anchor="middle">${mnt}</text>`);
    return `<svg width="${W}" height="${Hh}" viewBox="0 0 ${W} ${Hh}"><text x="${P.l}" y="16" class="t">${title}</text>${ticks}${xt.join('')}<polyline points="${pts}" fill="none" stroke="${colour}" stroke-width="1.5"/></svg>`;
  };
  const s = summary(samples);
  return `<!doctype html><meta charset="utf-8"><title>Night Factor soak</title>
<style>body{font:13px system-ui,sans-serif;margin:16px;background:#fff;color:#222}svg text{font-size:11px;fill:#555}svg .t{font-size:12px;fill:#222;font-weight:600}.grid{stroke:#e4e4e4}.g{display:grid;grid-template-columns:repeat(2,520px);gap:8px 24px}</style>
<h2 style="margin:0 0 4px">Night Factor soak: ${s.ride.minutes} minutes of game time, one long run</h2>
<p style="margin:0 0 10px">${s.ride.metres.toLocaleString('en-GB')} m ridden, peak ${s.ride.peak.toLocaleString('en-GB')}, ${s.ride.respawns} respawns. ?${q}, ${o.size}, SwiftShader, fixed 10 Hz clock. x axis: game minutes.</p>
<div class="g">${series.map(one).join('')}</div>`;
}

module.exports = { installRider };

if (require.main === module) main().catch((e) => { console.error(e); process.exit(1); });
