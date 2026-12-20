#!/usr/bin/env node
/**
 * The soak guard (Ed, question 703, 2026-12-19): a few minutes of play in headless Chromium, on the real clock with the
 * sound on, paused and resumed again and again, through wipeouts and changes of era, that fails (exit 1) when anything
 * the game holds keeps growing. It was written to catch the pause screen's leak (#538 finding 1: every pause left the
 * bloom's render targets behind in the pause screen's own WebGL context) and anything like it.
 *
 * What it counts, after a forced garbage collection at each resume:
 * - in each WebGL context, the game's and the pause screen's (`#posed`): live textures, framebuffers, renderbuffers,
 *   buffers and shader programs, and the bytes held (scripts/glmem.js, as `npm run mem` counts them);
 * - three.js's own count of geometries and textures in each renderer;
 * - Web Audio: nodes alive on the live audio context and on offline ones, and OfflineAudioContexts alive (counted with
 *   a FinalizationRegistry, so a node the browser has let go of is not counted);
 * - the JavaScript heap.
 * The first `--settle` seconds (120) are left out (the first pause builds its riders; the game's textures fill for
 * about the first 3 to 4 minutes of riding, then hold, as measured over 10 minutes on 2026-12-20). Then
 * each count's lowest over the last third of the cycles is compared with its highest over the first third: more than
 * its bound (GROWTH below), having risen at a quarter of the pauses or more (RISES), is a leak. A cache that fills
 * and stays full passes, even in one big step (a new high score's riders built for the pause screen); something that
 * grows every pause does not.
 *
 *   npm run build && npm run soak-guard -- [--minutes 4] [--dist dist] [--size 360x640@1] [--as phone|desktop]  [--strict] [--settle 60] [--out DIR]
 *
 * The ride: `--query` (by default `seed=3&score=44&nowarm`: no warm-up behind the loading screen. Its draw, which iPhones
 * get since #561, held GitHub's runner's SwiftShader for minutes; without it the runner loads in about 20 s, 2026-12-20),
 * ridden by installRider: the number swung across an era's first number and back, and wipeouts on purpose.
 *
 * It prints each phase as it goes, stamped with the seconds since the start. A page that does not answer in 30 s is
 * reported, the load has `--load-limit` seconds (300), and the whole run `--deadline` seconds (the ride plus the load
 * limit plus two minutes): past it, it says where it stopped (and with `--out`, saves stuck.png) and fails.
 *
 * --as phone (the default) loads with an iPhone's user agent, so the music is played live note by note as on an
 * iPhone; --as desktop draws the music ahead in OfflineAudioContexts, as Chromium does. --strict fails on the open
 * findings too (OPEN below). --out writes every sample as soak-guard.json.
 *
 * SwiftShader: the counts are exact; the timings are not a phone's. Chromium frees finished audio nodes that are still
 * connected, so the live-music node leak WebKit may have (#538 finding 4, unconfirmed) cannot show here.
 */
'use strict';
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const { serve, loadMap, sourceLineAt } = require('./bench.cjs');

/**
 * How much each count may grow from the first third of the run to the last (after the settle). Set from runs of main
 * (2026-12-19), with room for caches that fill and are pruned.
 */
const GROWTH = {
  // (the game's buffers and geometries swing with how many bikes are ridden, by about 1,000 and 300 between a small
  // number and 45, and rise and are pruned as caches fill: wide bounds; programs
  // the warm-up missed are compiled as things are first seen)
  'game GL textures': 20, 'game GL framebuffers': 6, 'game GL renderbuffers': 6, 'game GL buffers': 1000, 'game GL programs': 40, 'game GL MB': 24,
  'game three geometries': 250, 'game three textures': 20,
  // (the pause screen poses your high score's formation: a new peak builds its riders, up to the few kept (pauseScene.ts),
  // about 400 buffers, 80 geometries and 9 MB a formation at 360x640; its textures, framebuffers and programs stay put)
  'pause GL textures': 6, 'pause GL framebuffers': 4, 'pause GL renderbuffers': 4, 'pause GL buffers': 2000, 'pause GL programs': 4, 'pause GL MB': 48,
  'pause three geometries': 400, 'pause three textures': 6,
  'audio nodes (live)': 400, 'audio nodes (offline)': 400, 'offline audio contexts': 4,
  'heap MB': 24,
};

/**
 * Leaks known and not yet fixed: a count listed here may grow without failing the guard, and when none of its counts
 * grows any more the guard fails with "fixed?", so whoever fixes it takes it out of this list (and the guard then holds
 * it for good). --strict ignores the list.
 */
const OPEN = [
  // (#538 finding 1, the bloom's 11 render targets left at every pause, was held here until #549 fixed it, 2026-12-19)
  // (and the 8 shader programs kept at every pause after #549, held here until the composer was kept across pauses, 2026-12-19)
];

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.7 Mobile/15E148 Safari/604.1';
/** The eras' first numbers (docs/GLOSSARY.md, era): a crossing of one is an era change (installRider has its own copy). */
const ERAS = [46, 2150, 1e5, 4.64e6, 2.15e8, 1e10];

function args() {
  const a = process.argv.slice(2);
  const o = { minutes: 4, dist: 'dist', size: '360x640@1', as: 'phone', strict: false, out: null, settle: 120, answer: 20, loadLimit: 300, deadline: 0, query: 'seed=3&score=44&nowarm' };
  for (let i = 0; i < a.length; i++) {
    const k = a[i];
    const v = () => a[++i];
    if (k === '--minutes') o.minutes = Number(v());
    else if (k === '--dist') o.dist = v();
    else if (k === '--size') o.size = v();
    else if (k === '--as') o.as = v();
    else if (k === '--strict') o.strict = true;
    else if (k === '--out') o.out = v();
    else if (k === '--settle') o.settle = Number(v());
    else if (k === '--load-limit') o.loadLimit = Number(v());
    else if (k === '--answer') o.answer = Number(v());
    else if (k === '--deadline') o.deadline = Number(v());
    else if (k === '--query') o.query = v();
    else throw new Error(`unknown option ${k}`);
  }
  // (the whole run's limit, by default the ride plus the load's limit plus two minutes for the rest)
  if (!o.deadline) o.deadline = Math.round(o.minutes * 60 + o.loadLimit + 120);
  return o;
}

/** In the page, before anything (after scripts/glmem.js): live objects per WebGL context, and Web Audio's alive. */
function counters() {
  const C = (window.__soak = { gl: [], audio: { live: 0, offline: 0, offlineContexts: 0, made: 0 } });
  // --- WebGL: live objects per context ---
  for (const P of [window.WebGL2RenderingContext && WebGL2RenderingContext.prototype, WebGLRenderingContext.prototype].filter(Boolean)) {
    if (Object.prototype.hasOwnProperty.call(P, '__soakWrapped')) continue;
    P.__soakWrapped = true;
    const of = (gl) => {
      if (!Object.prototype.hasOwnProperty.call(gl, '__live')) {
        gl.__live = { textures: 0, framebuffers: 0, renderbuffers: 0, buffers: 0, programs: 0 };
        C.gl.push(gl);
      }
      return gl.__live;
    };
    for (const [mk, del, k] of [['createTexture', 'deleteTexture', 'textures'], ['createFramebuffer', 'deleteFramebuffer', 'framebuffers'],
      ['createRenderbuffer', 'deleteRenderbuffer', 'renderbuffers'], ['createBuffer', 'deleteBuffer', 'buffers'], ['createProgram', 'deleteProgram', 'programs']]) {
      const m = P[mk], d = P[del];
      P[mk] = function (...a) { const x = m.apply(this, a); if (x) of(this)[k]++; return x; };
      P[del] = function (x, ...a) { if (x) of(this)[k]--; return d.call(this, x, ...a); };
    }
  }
  // --- Web Audio: nodes and offline contexts alive ---
  const reg = new FinalizationRegistry((k) => { C.audio[k]--; });
  const seen = new WeakSet();
  const track = (n) => {
    if (!n || typeof n !== 'object' || seen.has(n)) return n;
    seen.add(n);
    const k = window.OfflineAudioContext && n.context instanceof OfflineAudioContext ? 'offline' : 'live';
    C.audio[k]++;
    C.audio.made++;
    reg.register(n, k);
    return n;
  };
  const Base = window.BaseAudioContext;
  if (Base) {
    for (const name of Object.getOwnPropertyNames(Base.prototype)) {
      if (!/^create/.test(name) || name === 'createBuffer' || name === 'createPeriodicWave') continue;
      const f = Base.prototype[name];
      if (typeof f !== 'function') continue;
      Base.prototype[name] = function (...a) { return track(f.apply(this, a)); };
    }
  }
  if (window.AudioContext && AudioContext.prototype.createMediaElementSource) {
    for (const name of ['createMediaElementSource', 'createMediaStreamSource', 'createMediaStreamDestination']) {
      const f = AudioContext.prototype[name];
      if (f) AudioContext.prototype[name] = function (...a) { return track(f.apply(this, a)); };
    }
  }
  for (const name of Object.getOwnPropertyNames(window)) {
    if (!/Node$/.test(name) || name === 'AudioNode' || name === 'AudioScheduledSourceNode') continue;
    const Cls = window[name];
    if (typeof Cls !== 'function' || !window.AudioNode || !(Cls.prototype instanceof AudioNode)) continue;
    window[name] = new Proxy(Cls, { construct: (t, a, nt) => track(Reflect.construct(t, a, nt)) });
  }
  const Off = window.OfflineAudioContext;
  if (Off) {
    window.OfflineAudioContext = new Proxy(Off, {
      construct: (t, a, nt) => {
        const oc = Reflect.construct(t, a, nt);
        C.audio.offlineContexts++;
        reg.register(oc, 'offlineContexts');
        return oc;
      },
    });
  }
}

/** In the page: one sample of every count. */
function sample() {
  const bb = window.battlebike;
  const G = window.__glmem;
  const S = window.__soak;
  const out = { score: bb.state.score, alive: bb.state.alive, respawns: bb.state.respawns, paused: bb.paused };
  for (const gl of S.gl) {
    const who = gl.canvas && gl.canvas.id === 'posed' ? 'pause' : gl.canvas === bb.renderer.domElement ? 'game' : null;
    if (!who) continue;
    const c = gl.__live;
    out[`${who} GL textures`] = c.textures;
    out[`${who} GL framebuffers`] = c.framebuffers;
    out[`${who} GL renderbuffers`] = c.renderbuffers;
    out[`${who} GL buffers`] = c.buffers;
    out[`${who} GL programs`] = c.programs;
    out[`${who} GL MB`] = +((gl.__m ? gl.__m.total : 0) / 1048576).toFixed(2);
  }
  const mem = (r) => r && r.info && r.info.memory;
  const g = mem(bb.renderer);
  if (g) { out['game three geometries'] = g.geometries; out['game three textures'] = g.textures; }
  const p = bb.pauseScene && mem(bb.pauseScene.riders);
  if (p) { out['pause three geometries'] = p.geometries; out['pause three textures'] = p.textures; }
  out['audio nodes (live)'] = S.audio.live;
  out['audio nodes (offline)'] = S.audio.offline;
  out['offline audio contexts'] = S.audio.offlineContexts;
  out.audioMade = S.audio.made;
  const m = bb.musicStatus && bb.musicStatus();
  out.music = m ? { bpm: m.bpm, gear: m.gear, sourcesPerSec: m.sourcesPerSec, drawnAhead: !!m.drawnAhead } : null;
  out.contexts = G ? G.contexts : null;
  return out;
}

/**
 * In the page: the rider, on the game's own inputs (the same swipes and lane changes as the keys). It swings the number
 * across the second era's first number, 46, a swipe at a time (up to 48, down to 41, below 41.4 where the game goes
 * back an era), with nothing hitting the bikes (tuning.noHits), until two era changes; then it rides recklessly into
 * real hits until a wipeout: the number down until the biggest thing coming is bigger than every bike, and into it;
 * and again. Each phase ends on what it was for, not on the clock (capped at 150 s and 60 s), so a slow machine's few
 * frames a second only make it take longer.
 */
function installRider() {
  const bb = window.battlebike;
  const ERAS = [46, 2150, 1e5, 4.64e6, 2.15e8, 1e10];
  let reckless = false;
  let up = true;
  let phaseFor = 0;
  let acted = 0;
  let respawnsAt = 0;
  let erasAt = 0;
  let last = performance.now();
  let era = -1;
  window.__eraChanges = 0;
  const ride = () => {
    requestAnimationFrame(ride);
    const t = performance.now();
    if (bb.state) {
      const e = ERAS.filter((x) => bb.state.score >= x).length;
      if (era >= 0 && e !== era) window.__eraChanges++;
      era = e;
    }
    const dt = Math.min(1, (t - last) / 1000);
    last = t;
    const s = bb.state;
    if (!s || bb.paused) return;
    phaseFor += dt;
    // (each phase ends on what it was for, not on the clock, so a slow machine only takes longer: two era changes, then
    // a wipeout; with a cap on each in case it cannot)
    if (!reckless && ((window.__eraChanges - erasAt >= 2 && phaseFor >= 20) || phaseFor >= 150)) {
      reckless = true;
      phaseFor = 0;
      respawnsAt = s.respawns;
    } else if (reckless && (s.respawns > respawnsAt || !s.alive || phaseFor >= 60)) {
      reckless = false;
      phaseFor = 0;
      erasAt = window.__eraChanges;
    }
    window.__reckless = reckless;
    // (nothing hits the bikes while the bot rides, so it gets across the era's line; the reckless ride meets real hits)
    bb.tuning.noHits = !reckless;
    if (!s.alive || t - acted < 150) return;
    acted = t;
    if (!reckless) {
      // Across 46 and back, a swipe at a time.
      if (s.score >= 48) up = false;
      else if (s.score <= 41) up = true;
      if (s.cooldown <= 0 && !s.queued) bb.input.push({ type: 'shift', delta: up ? 1 : -1, side: 0 });
      return;
    }
    // The biggest thing coming: into it if it is bigger than every bike, or the number down until it is.
    let best = null;
    for (const o of s.obstacles) if (o.d - s.dist > 8 && o.d - s.dist < 90 && (!best || o.level > best.level)) best = o;
    const biggest = Math.max(...s.factors.map((f) => f.p));
    if (best && best.level > biggest) {
      if (Math.round(best.lane) !== s.lead) bb.input.push({ type: 'lane', dir: best.lane > s.lead ? 1 : -1 });
    } else if (s.score > 2) bb.input.push({ type: 'shift', delta: -1, side: 0 });
  };
  requestAnimationFrame(ride);
}

const COUNTS = Object.keys(GROWTH);
/** A count leaks if it grows past its bound and rose at this share of the pauses or more (a step or two is a cache). */
const RISES = 0.25;

/** Each count's growth: its lowest over the last third of the cycles less its highest over the first third. */
function judge(samples, settle) {
  const used = samples.filter((s) => s.t >= settle);
  const third = Math.max(1, Math.floor(used.length / 3));
  const early = used.slice(0, third);
  const late = used.slice(-third);
  const rows = [];
  for (const k of COUNTS) {
    if (!used.some((s) => s[k] !== undefined)) continue;
    const e = Math.max(...early.map((s) => s[k] ?? 0));
    const l = Math.min(...late.map((s) => s[k] ?? 0));
    const first = used[0][k] ?? 0;
    const last = used[used.length - 1][k] ?? 0;
    // (how often it rose from one pause to the next: a leak rises at most pauses, a cache filling (the pause screen
    // building a new high score's riders, say) in a step or two)
    let rises = 0;
    for (let i = 1; i < used.length; i++) if ((used[i][k] ?? 0) > (used[i - 1][k] ?? 0)) rises++;
    const share = used.length > 1 ? rises / (used.length - 1) : 0;
    rows.push({ k, first, last, early: e, late: l, growth: +(l - e).toFixed(2), bound: GROWTH[k], share: +share.toFixed(2), grows: l - e > GROWTH[k] && share >= RISES });
  }
  return rows;
}

async function main() {
  const o = args();
  const m = /^(\d+)x(\d+)(?:@(\d+(?:\.\d+)?))?$/.exec(o.size);
  if (!m) throw new Error(`bad size ${o.size}`);
  const dist = path.resolve(o.dist);
  if (!fs.existsSync(path.join(dist, 'index.html'))) throw new Error(`no build in ${dist}: run npm run build first`);
  // Progress as it goes, each line stamped with the seconds since the start, so a run that stops shows where.
  const began = Date.now();
  let phase = 'starting';
  const say = (msg) => console.log(`[${((Date.now() - began) / 1000).toFixed(0).padStart(4)} s] ${msg}`);
  const step = (p) => { phase = p; say(p); };
  const problems = [];
  const consoleLines = [];
  let page = null;
  // A deadline for the whole run: rather than be cut off silently by the job's own limit, say where it stopped and fail.
  const deadline = setTimeout(async () => {
    say(`FAIL: not finished in ${o.deadline} s, stopped at: ${phase}`);
    say(`page errors: ${problems.slice(0, 5).join(' | ') || 'none'}`);
    say(`console (last 20):\n${consoleLines.slice(-20).join('\n') || 'nothing'}`);
    if (o.out && page) {
      fs.mkdirSync(o.out, { recursive: true });
      await page.screenshot({ path: path.join(o.out, 'stuck.png'), timeout: 10000 }).catch(() => {});
    }
    process.exit(1);
  }, o.deadline * 1000);
  deadline.unref();
  /** page.evaluate with a limit: a page whose main thread does not answer for `ms` is reported, not waited on for ever. */
  const limit = (promise, ms = 30000) => Promise.race([
    promise,
    new Promise((_, no) => setTimeout(() => no(new Error(`the page did not answer in ${ms / 1000} s (${phase})`)), ms).unref()),
  ]);
  const ask = (fn, arg, ms) => limit(page.evaluate(fn, arg), ms);
  const server = await serve(dist);
  step('launching Chromium');
  const browser = await chromium.launch({
    // (WebGL on SwiftShader, and nothing else on it: on GitHub's runner Chromium also put its compositing, rasterization
    // and 2D canvases on SwiftShader, and the page's main thread waited on that one slow graphics process from the
    // first second of the load, never answering, 2026-12-20; here they are software anyway)
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist',
      '--disable-gpu-compositing', '--disable-gpu-rasterization', '--disable-accelerated-2d-canvas',
      '--enable-precise-memory-info', '--js-flags=--expose-gc', '--autoplay-policy=no-user-gesture-required'],
  });
  let closing = false;
  browser.on('disconnected', () => { if (!closing) say(`the browser went away (${phase})`); });
  const phone = o.as === 'phone';
  const context = await browser.newContext({
    viewport: { width: +m[1], height: +m[2] }, deviceScaleFactor: +(m[3] || 1), hasTouch: phone, isMobile: phone,
    ...(phone ? { userAgent: IPHONE } : {}),
  });
  page = await context.newPage();
  // A page whose main thread is busy for long: the debugger stops it where it is and the stack is printed, mapped to the
  // source where the build has source maps (`vite build --sourcemap`, as the soak job builds).
  const maps = new Map();
  const placeOf = (url, line, col) => {
    const file = url && /\/assets\/[^/?]+\.js/.exec(url) ? path.join(dist, 'assets', url.split('/assets/')[1].split('?')[0]) : null;
    if (file && fs.existsSync(`${file}.map`)) {
      if (!maps.has(file)) maps.set(file, loadMap(`${file}.map`));
      const at = sourceLineAt(maps.get(file), line, col);
      if (at) return at;
    }
    return `${(url || '?').replace(/^.*\//, '')}:${line + 1}:${col + 1}`;
  };
  // (a session kept for it: one made while the page is stuck may itself wait on the page)
  const debug = await context.newCDPSession(page);
  const scripts = new Map();
  debug.on('Debugger.scriptParsed', (e) => scripts.set(e.scriptId, e.url));
  await debug.send('Debugger.enable');
  const stackNow = async (why) => {
    try {
      const paused = new Promise((ok) => debug.once('Debugger.paused', ok));
      await limit(debug.send('Debugger.pause'), 10000);
      const ev = await limit(paused, 15000);
      say(`${why}: the page is busy in`);
      for (const f of ev.callFrames.slice(0, 14)) console.log(`    ${f.functionName || '(anonymous)'}  ${placeOf(f.url || scripts.get(f.location.scriptId), f.location.lineNumber, f.location.columnNumber || 0)}`);
      await limit(debug.send('Debugger.resume'), 10000).catch(() => {});
    } catch (e) {
      // (the debugger stops JavaScript; a main thread held in the browser's own code, waiting on the graphics process
      // say, cannot be stopped, and does not answer)
      say(`${why}: no stack: the page is not running JavaScript (held in the browser's own code?): ${e.message}`);
    }
  };
  page.on('pageerror', (e) => { problems.push(String(e)); say(`page error: ${String(e).slice(0, 300)}`); });
  page.on('crash', () => say(`the page crashed (${phase})`));
  // (errors, and warnings once each: three and ANGLE repeat theirs)
  const seenWarnings = new Set();
  page.on('console', (msg) => {
    const line = `${msg.type()}: ${msg.text()}`.slice(0, 300);
    if (msg.type() === 'error') consoleLines.push(line);
    else if (msg.type() === 'warning' && !seenWarnings.has(line)) { seenWarnings.add(line); consoleLines.push(line); }
  });
  await page.addInitScript({ path: path.join(__dirname, 'glmem.js') });
  await page.addInitScript(counters);
  const t0 = Date.now();
  step(`opening ${o.query} as ${o.as} at ${o.size}`);
  await page.goto(`http://127.0.0.1:${server.address().port}/index.html?${o.query}`);
  step('loading');
  let busyLooks = 0;
  // (what the page is doing while it loads, every 10 s; a page busy in one long piece of work says so)
  for (;;) {
    const waited = (Date.now() - t0) / 1000;
    const where = await ask(() => ({
      started: !!(window.battlebike && window.battlebike.state),
      loading: !!(window.nfLoad && window.nfLoad.showing()),
      loader: (document.querySelector('#loader')?.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 120),
    }), undefined, o.answer * 1000).catch((e) => ({ busy: e.message }));
    if (where.started && !where.loading) break;
    // (a page that does not answer: where it is, now and then)
    if (where.busy && busyLooks === 0) {
      const info = await limit(browser.newBrowserCDPSession().then((b) => b.send('SystemInfo.getInfo')), 10000).catch((e) => ({ error: e.message }));
      const gpu = info.gpu ? { devices: info.gpu.devices?.map((d) => `${d.vendorString} ${d.deviceString}`), status: info.gpu.featureStatus, driverBugs: info.gpu.driverBugWorkarounds?.length } : info;
      say(`the browser's graphics: ${JSON.stringify(gpu).slice(0, 1500)}`);
    }
    if (where.busy && (busyLooks++ % 3 === 0)) await stackNow(`loading, ${waited.toFixed(0)} s`);
    if (waited >= o.loadLimit) {
      say(`FAIL: the game did not load in ${o.loadLimit} s: ${JSON.stringify(where)}`);
      say(`page errors: ${problems.slice(0, 5).join(' | ') || 'none'}`);
      say(`console (last 20):\n${consoleLines.slice(-20).join('\n') || 'nothing'}`);
      process.exit(1);
    }
    say(`loading, ${waited.toFixed(0)} s: ${JSON.stringify(where)}`);
    await page.waitForTimeout(10000);
  }
  // A key press unlocks the sound (as a player's first tap does); then the rider takes over.
  await limit(page.keyboard.press('Shift'));
  await ask(installRider);
  const client = await context.newCDPSession(page);
  const gc = async () => {
    await limit(client.send('HeapProfiler.collectGarbage'));
    await page.waitForTimeout(150);
    await limit(client.send('HeapProfiler.collectGarbage'));
    await page.waitForTimeout(150);
    return (await limit(client.send('Runtime.getHeapUsage'))).usedSize;
  };
  step(`loaded in ${((Date.now() - t0) / 1000).toFixed(1)} s; riding ${o.minutes} min, paused every few seconds`);
  const samples = [];
  let dice = 7;
  const roll = () => ((dice = (dice * 1103515245 + 12345) >>> 0) / 4294967296);
  const start = Date.now();
  let eraChanges = 0;
  let pauses = 0;
  let respawns0 = null;
  let music = null;
  // (counted in the page at every frame, installRider: a quick crossing between two looks from here is not missed)
  const watchEra = async () => {
    eraChanges = await ask(() => window.__eraChanges || 0);
  };
  while ((Date.now() - start) / 60000 < o.minutes) {
    // Ride 3 to 9 s, watching the era each second.
    const ride = 3000 + roll() * 6000;
    for (let t = 0; t < ride; t += 1000) {
      await page.waitForTimeout(Math.min(1000, ride - t));
      await watchEra();
    }
    // Pause (Esc, as a player does), look at the pause screen for 1 to 2.5 s, resume.
    await limit(page.keyboard.press('Escape'));
    await page.waitForTimeout(1000 + roll() * 1500);
    phase = `pause ${pauses + 1}`;
    const wasPaused = await ask(() => window.battlebike.paused);
    if (wasPaused) {
      pauses++;
      await limit(page.keyboard.press('Escape'));
    }
    await page.waitForTimeout(300);
    const heap = await gc();
    const s = { t: +((Date.now() - start) / 1000).toFixed(1), 'heap MB': +(heap / 1048576).toFixed(1), ...(await ask(sample)) };
    if (respawns0 === null) respawns0 = s.respawns;
    if (s.music) music = s.music;
    samples.push(s);
    const show = (k) => (s[k] === undefined ? '-' : s[k]);
    console.log(`${String(s.t).padStart(6)} s  on ${s.score}${s.alive ? '' : ' (wipeout)'}  pauses ${pauses}  eras changed ${eraChanges}  respawns ${s.respawns - respawns0}  | game tex ${show('game GL textures')} fb ${show('game GL framebuffers')} ${show('game GL MB')} MB  | pause tex ${show('pause GL textures')} fb ${show('pause GL framebuffers')} ${show('pause GL MB')} MB three ${show('pause three textures')}  | audio live ${s['audio nodes (live)']} offline ${s['audio nodes (offline)']} ctx ${s['offline audio contexts']}  | heap ${s['heap MB']} MB`);
  }
  closing = true;
  await browser.close();
  server.close();

  const rows = judge(samples, o.settle);
  const respawns = samples.length ? samples[samples.length - 1].respawns - respawns0 : 0;
  if (o.out) {
    fs.mkdirSync(o.out, { recursive: true });
    fs.writeFileSync(path.join(o.out, 'soak-guard.json'), JSON.stringify({ options: o, samples, rows, problems }, null, 1));
  }
  console.log('\ncount                       first    last   early peak  late low  growth  bound  rose at');
  const failures = [];
  const expected = [];
  const open = o.strict ? [] : OPEN;
  for (const r of rows) {
    const known = open.find((x) => x.counts.includes(r.k));
    const verdict = !r.grows ? 'ok' : known ? 'GROWS (open)' : 'GROWS';
    console.log(`${r.k.padEnd(26)} ${String(r.first).padStart(7)} ${String(r.last).padStart(7)} ${String(r.early).padStart(11)} ${String(r.late).padStart(9)} ${String(r.growth).padStart(7)} ${String(r.bound).padStart(6)}  ${String(Math.round(r.share * 100)).padStart(5)}%  ${verdict}`);
    if (r.grows && known) expected.push(r.k);
    else if (r.grows) failures.push(`${r.k} grew by ${r.growth} (bound ${r.bound}): ${r.early} early, ${r.late} late`);
  }
  for (const x of open) {
    const seen = rows.filter((r) => x.counts.includes(r.k));
    if (seen.length && !seen.some((r) => r.grows)) failures.push(`${x.finding} is listed as open, but none of its counts grew: fixed? Take it out of OPEN in scripts/soak-guard.cjs`);
    else if (seen.some((r) => r.grows)) console.log(`(expected, still open: ${x.finding})`);
  }
  // The ride must have gone where it should, or a pass means nothing.
  if (pauses < 10) failures.push(`only ${pauses} pauses`);
  if (eraChanges < 2) failures.push(`only ${eraChanges} era changes`);
  if (respawns < 1) failures.push('no wipeout');
  if (!music) failures.push('no music status (sound never started?)');
  else console.log(`music: ${music.drawnAhead ? 'drawn ahead (offline contexts)' : 'live'}, ${music.sourcesPerSec} sources a second at ${music.bpm} bpm`);
  if (samples.filter((s) => s.t >= o.settle).length < 9) failures.push(`only ${samples.length} samples: ride longer (--minutes)`);
  if (problems.length) failures.push(`page errors: ${problems.slice(0, 3).join(' | ')}`);
  console.log(`${pauses} pauses, ${eraChanges} era changes, ${respawns} wipeouts in ${((Date.now() - start) / 60000).toFixed(1)} min`);
  if (failures.length) {
    console.log(`\nFAIL\n- ${failures.join('\n- ')}`);
    process.exit(1);
  }
  console.log('\nok: nothing kept growing');
}

module.exports = { counters, judge, GROWTH, OPEN };
if (require.main === module) main().catch((e) => { console.error(e); process.exit(1); });
