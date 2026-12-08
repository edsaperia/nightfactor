#!/usr/bin/env node
/**
 * What a smash costs: frame times, shader compiles and allocations in the frames around every smash.
 *
 * Runs the built game in Chromium (SwiftShader) under the bench's deterministic harness (scripts/bench.cjs:
 * a fixed 60 Hz clock, seeded Math.random), with sound unlocked so the smash sounds are made too, and a
 * simple rider that changes lane now and then so the bikes keep ploughing through things. Every frame it
 * records the frame callback's JavaScript time (real time, on the CPU), the whole frame with the GPU's work,
 * the smash events handled, and how many shader programs, GL textures and buffers, three.js materials,
 * geometries and Object3Ds, and Web Audio nodes were created. Then it sets the frames in which a smash
 * was handled against the rest.
 *
 *   node scripts/smash-frames.cjs [--dist DIR] [--frames 2400] [--throttle 4] [--size WxH[@scale]]
 *                                  [--query "a=b"] [--label NAME] [--out FILE.json] [--mute] [--webkit PATH/pw_run.sh]
 *
 * Without --dist it builds this checkout into a temporary folder. --throttle slows the page's CPU
 * (Chromium's DevTools CPU throttling), a stand-in for a phone. SwiftShader draws on the CPU, so the whole
 * frame includes software drawing; compare runs with each other, not with a real phone.
 */
'use strict';
const { chromium, webkit } = require('playwright');
const fs = require('fs');
const path = require('path');
const { build, serve, harness, ready, instrument } = require('./bench.cjs');

function args() {
  const a = process.argv.slice(2);
  const o = { frames: 2400, throttle: 1, size: '320x568@1', query: '', label: '', out: '' };
  for (let i = 0; i < a.length; i++) {
    const k = a[i];
    const v = () => a[++i];
    if (k === '--dist') o.dist = v();
    else if (k === '--frames') o.frames = Number(v());
    else if (k === '--throttle') o.throttle = Number(v());
    else if (k === '--size') o.size = v();
    else if (k === '--query') o.query = v();
    else if (k === '--label') o.label = v();
    else if (k === '--out') o.out = v();
    else if (k === '--mute') o.mute = true;
    else if (k === '--webkit') o.webkit = v();
    else throw new Error(`unknown option ${k}`);
  }
  return o;
}

/** In the page, before anything runs: count Web Audio nodes made. */
function countAudio() {
  window.__audioNodes = 0;
  const P = window.BaseAudioContext && BaseAudioContext.prototype;
  if (!P) return;
  for (const m of ['createOscillator', 'createGain', 'createBiquadFilter', 'createBufferSource', 'createBuffer', 'createConvolver', 'createWaveShaper']) {
    const o = P[m];
    if (o) P[m] = function (...a) { window.__audioNodes++; return o.apply(this, a); };
  }
  // Time spent in Web Audio calls (making, wiring, scheduling and starting nodes).
  window.__audioMs = 0;
  const now = () => (window.__bench ? window.__bench.realNow() : 0);
  const time = (proto, names) => { for (const k of names) { const o = proto && proto[k]; if (typeof o !== 'function') continue; proto[k] = function (...a) { const t0 = now(); try { return o.apply(this, a); } finally { window.__audioMs += now() - t0; } }; } };
  time(P, ['createOscillator', 'createGain', 'createBiquadFilter', 'createBufferSource']);
  time(window.AudioNode && AudioNode.prototype, ['connect']);
  time(window.AudioParam && AudioParam.prototype, ['setValueAtTime', 'linearRampToValueAtTime', 'exponentialRampToValueAtTime']);
  time(window.AudioScheduledSourceNode && AudioScheduledSourceNode.prototype, ['start', 'stop']);
}

/** In the page, after the game has started: count smashes and three.js objects made. */
function hook() {
  const bb = window.battlebike;
  const view = bb.view;
  window.__smashes = 0;
  const handle = view.handle.bind(view);
  window.__viewMs = 0;
  view.handle = (events, state) => {
    for (const e of events) if (e.type === 'smash') window.__smashes++;
    const t0 = window.__bench.realNow();
    handle(events, state);
    window.__viewMs += window.__bench.realNow() - t0;
  };
  // three.js hands every material, geometry and Object3D the next number of its own sequence: make one
  // of each to read where the sequences are (and subtract that one again).
  let Mat = null;
  view.scene.traverse((c) => { if (!Mat && c.material && !Array.isArray(c.material)) Mat = c.material.constructor; });
  const Obj = Object.getPrototypeOf(view.scene.constructor); // Scene extends Object3D
  const Geo = Object.getPrototypeOf(view.bursts.ringGeo.constructor); // RingGeometry extends BufferGeometry
  window.__ids = () => {
    const m = new Mat();
    const g = new Geo();
    const o = new Obj();
    const r = { mat: m.id, geo: g.id, obj: o.id };
    m.dispose();
    g.dispose();
    return r;
  };
  // Sound on, as after a tap.
  window.dispatchEvent(new Event('click'));
}

/** In the page: n frames, each with what it made. */
function run({ n, bot }) {
  const H = window.__bench;
  const out = [];
  for (let i = 0; i < n; i++) {
    const bb = window.battlebike;
    if (bot && bb.state.alive && H.frame % 12 === 0) {
      // Steer for the nearest thing ahead that the lead bike can smash, keeping out of the way of anything bigger.
      const st = bb.state;
      const lead = st.factors[0] ? st.factors[0].p : 2;
      const ahead = st.obstacles.filter((ob) => !ob.passed && ob.d > st.dist + 8 && ob.d < st.dist + 260).sort((x, y) => x.d - y.d);
      const target = ahead.find((ob) => ob.level < lead && ob.kind !== 'pole');
      if (target) {
        const lane = Math.round(target.lane);
        const blocked = ahead.some((ob) => ob.level >= lead && Math.round(ob.lane) === Math.round(st.leadX) + Math.sign(lane - st.leadX) && ob.d < target.d);
        if (lane !== Math.round(st.leadX) && !blocked) bb.input.push({ type: 'lane', dir: lane > st.leadX ? 1 : -1 });
      }
    }
    const s0 = window.__smashes;
    const v0 = window.__viewMs;
    const am0 = window.__audioMs;
    const a0 = window.__audioNodes;
    const g0 = { ...H.live };
    const id0 = window.__ids();
    const [rec] = H.step(1);
    const id1 = window.__ids();
    out.push({
      frame: rec.frame, js: rec.js, whole: rec.whole, render: rec.render,
      smash: window.__smashes - s0,
      programs: Math.max(0, H.live.programs - g0.programs),
      textures: Math.max(0, H.live.textures - g0.textures),
      buffers: Math.max(0, H.live.buffers - g0.buffers),
      materials: id1.mat - id0.mat - 1,
      geometries: id1.geo - id0.geo - 1,
      objects: id1.obj - id0.obj - 1,
      audio: window.__audioNodes - a0,
      viewMs: window.__viewMs - v0,
      audioMs: window.__audioMs - am0,
      what: rec.what || '',
      score: bb.state.score,
      alive: bb.state.alive,
    });
  }
  return out;
}

const report = {};
async function main() {
  const o = args();
  const m = /^(\d+)x(\d+)(?:@(\d+(?:\.\d+)?))?$/.exec(o.size);
  if (!m) throw new Error(`bad size ${o.size}`);
  const dist = path.resolve(o.dist || build());
  const server = await serve(dist);
  const port = server.address().port;
  // --webkit PATH: Playwright's WebKit (its pw_run.sh), the nearest thing here to Safari on an iPhone.
  const browser = o.webkit
    ? await webkit.launch({ executablePath: o.webkit })
    : await chromium.launch({
      args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--disable-gpu-vsync', '--autoplay-policy=no-user-gesture-required'],
    });
  const context = await browser.newContext({ viewport: { width: +m[1], height: +m[2] }, deviceScaleFactor: +(m[3] || 1) });
  const page = await context.newPage();
  const problems = [];
  page.on('pageerror', (e) => problems.push(String(e)));
  page.on('crash', () => process.stderr.write('the page crashed\n'));
  page.on('console', (m) => { if (m.type() === 'error') process.stderr.write(`console: ${m.text()}\n`); });
  await page.addInitScript(() => { window.__benchHitches = true; window.__noLoader = true; });
  await page.addInitScript(countAudio);
  if (o.mute) await page.addInitScript(() => { try { localStorage.setItem('battlebike.muted', '1'); } catch { /* none */ } });
  await page.addInitScript(harness);
  const qp = new URLSearchParams('seed=3&score=997&skip=400&quality=3&perf');
  for (const [k, v] of new URLSearchParams(o.query)) qp.set(k, v);
  const q = qp.toString().replace(/=(&|$)/g, '$1');
  await page.goto(`http://127.0.0.1:${port}/index.html?${q}`);
  await ready(page);
  await page.evaluate(() => document.fonts.ready);
  await page.evaluate(instrument, false);
  await page.evaluate(() => { const p = document.getElementById('perf'); if (p) p.style.display = 'none'; });
  await page.evaluate(hook);
  // A real click as well (WebKit starts sound only from a trusted gesture).
  await page.mouse.click(5, 5);
  // Past the first frames (which build what is in view), and until the smash sounds' takes are ready
  // (src/audio/sfx.ts renders them at load; they are not there on a build from before that).
  await page.evaluate(run, { n: 120, bot: true });
  for (let i = 0; i < 60; i++) {
    const st = await page.evaluate(() => window.battlebike.musicStatus());
    if (!st || st.sfxTakes === undefined || st.sfxTakes >= 35) break;
    await page.waitForTimeout(500);
    await page.evaluate(run, { n: 10, bot: true });
  }
  if (o.throttle > 1) {
    const cdp = await context.newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: o.throttle });
  }
  const f = [];
  for (let done = 0; done < o.frames; done += 100) {
    f.push(...(await page.evaluate(run, { n: Math.min(100, o.frames - done), bot: true })));
    process.stderr.write(`${f.length} frames, ${f.reduce((a, x) => a + x.smash, 0)} smashes\n`);
  }
  // Whether sound ran, and how many smash takes were ready (src/audio/sfx.ts).
  report.sound = await page.evaluate(() => window.battlebike.musicStatus());
  await browser.close();
  server.close();

  const near = new Set();
  f.forEach((x, i) => { if (x.smash) for (let k = 0; k < 3 && i + k < f.length; k++) near.add(i + k); });
  const sorted = (arr, key) => arr.map((x) => x[key]).sort((a, b) => a - b);
  const pct = (s, p) => (s.length ? +s[Math.min(s.length - 1, Math.floor(p * s.length))].toFixed(1) : 0);
  const summary = (arr) => {
    const j = sorted(arr, 'js');
    const w = sorted(arr, 'whole');
    const v = sorted(arr, 'viewMs');
    const am = sorted(arr, 'audioMs');
    return { frames: arr.length, viewHandleMedian: pct(v, 0.5), audioCallsMedian: pct(am, 0.5), audioCallsMax: pct(am, 1), jsMedian: pct(j, 0.5), jsP90: pct(j, 0.9), jsMax: pct(j, 1), wholeMedian: pct(w, 0.5), wholeMax: pct(w, 1) };
  };
  const sum = (arr, key) => arr.reduce((s, x) => s + x[key], 0);
  const smashFrames = f.filter((x) => x.smash);
  const others = f.filter((_, i) => !near.has(i));
  const keys = ['programs', 'textures', 'buffers', 'materials', 'geometries', 'objects', 'audio'];
  const n = Math.max(1, sum(smashFrames, 'smash'));
  Object.assign(report, {
    label: o.label, browser: o.webkit ? 'webkit' : 'chromium', url: q, throttle: o.throttle, size: o.size, frames: f.length,
    smashes: sum(f, 'smash'),
    smashFrames: summary(smashFrames),
    twoFramesAfter: summary(f.filter((x, i) => near.has(i) && !x.smash)),
    otherFrames: summary(others),
    madePerSmash: Object.fromEntries(keys.map((k) => [k, +(sum(smashFrames, k) / n).toFixed(2)])),
    madePerOtherFrame: Object.fromEntries(keys.map((k) => [k, +(sum(others, k) / Math.max(1, others.length)).toFixed(3)])),
    worstSmashFrames: smashFrames.slice().sort((a, b) => b.js - a.js).slice(0, 6).map((x) => ({ ...x, js: +x.js.toFixed(1), whole: +x.whole.toFixed(1) })),
    problems,
  });
  console.log(JSON.stringify(report, null, 1));
  if (o.out) fs.writeFileSync(o.out, JSON.stringify({ report, frames: f }, null, 1));
}

main().catch((e) => { console.error(e); process.exit(1); });
