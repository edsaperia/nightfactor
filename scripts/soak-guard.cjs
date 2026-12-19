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
 * The first `--settle` seconds (60) are left out (the first pause builds its riders; caches fill). Then
 * each count's lowest over the last third of the cycles is compared with its highest over the first third: more than
 * its bound (GROWTH below), having risen at a quarter of the pauses or more (RISES), is a leak. A cache that fills
 * and stays full passes, even in one big step (a new high score's riders built for the pause screen); something that
 * grows every pause does not.
 *
 *   npm run build && npm run soak-guard -- [--minutes 4] [--dist dist] [--size 360x640@1] [--as phone|desktop]  [--strict] [--settle 60] [--out DIR]
 *
 * The ride: `--query` (by default `seed=3&cruise=40,60@6&cruiseLoop`: the cruise bot rides 40 and 60 by turns, 6 s each,
 * across the second era's first number, 46, on the game's own inputs), with wipeouts on purpose (installRider).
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
const { serve } = require('./bench.cjs');

/**
 * How much each count may grow from the first third of the run to the last (after the settle). Set from runs of main
 * (2026-12-19), with room for caches that fill and are pruned.
 */
const GROWTH = {
  'game GL textures': 20, 'game GL framebuffers': 6, 'game GL renderbuffers': 6, 'game GL buffers': 60, 'game GL programs': 6, 'game GL MB': 24,
  'game three geometries': 80, 'game three textures': 20,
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
  {
    finding: 'shader programs kept at every pause since #549 (pause GL programs +8 a pause: PauseScene.keepPrograms pins every program the pause renderer makes, and each pause now makes a new bloom and composite)',
    counts: ['pause GL programs'],
  },
];

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.7 Mobile/15E148 Safari/604.1';
/** The eras' first numbers (docs/GLOSSARY.md, era): a crossing of one is an era change. */
const ERAS = [46, 2150, 1e5, 4.64e6, 2.15e8, 1e10];
const eraOf = (n) => ERAS.filter((x) => n >= x).length;

function args() {
  const a = process.argv.slice(2);
  const o = { minutes: 4, dist: 'dist', size: '360x640@1', as: 'phone', strict: false, out: null, settle: 60, query: 'seed=3&cruise=40,60@6&cruiseLoop' };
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
    else if (k === '--query') o.query = v();
    else throw new Error(`unknown option ${k}`);
  }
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
 * In the page: wipeouts on purpose. The game's cruise bot (`?cruise=…&cruiseLoop`, src/cruise.ts) rides, across an era's
 * first number and back, on the game's own inputs, with nothing hitting the bikes (tuning.noHits, so it gets there on a
 * software renderer's few frames a second); every 40 s of riding (pauses not counted) it stands aside for 9 s while this
 * rides recklessly into real hits: the number down until the biggest thing coming is bigger than every bike, and into it.
 */
function installRider() {
  const bb = window.battlebike;
  let reckless = false;
  // (the cruise bot stands aside while reckless: its own step, on the same object the game calls)
  if (bb.cruise) {
    const step = bb.cruise.step.bind(bb.cruise);
    bb.cruise.step = (...a) => (reckless ? [] : step(...a));
  }
  let frame = 0;
  let rode = 0;
  let last = performance.now();
  const ride = () => {
    requestAnimationFrame(ride);
    const t = performance.now();
    const dt = Math.min(0.1, (t - last) / 1000);
    last = t;
    const s = bb.state;
    if (!s || !s.alive || bb.paused) return;
    rode += dt;
    frame++;
    reckless = rode % 40 >= 31;
    // (nothing hits the bikes while the bot rides, so it gets across the era's line; the bursts meet real hits)
    bb.tuning.noHits = !reckless;
    if (!reckless) return;
    if (frame % 6) return;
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
  const server = await serve(dist);
  const browser = await chromium.launch({
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist',
      '--enable-precise-memory-info', '--js-flags=--expose-gc', '--autoplay-policy=no-user-gesture-required'],
  });
  const phone = o.as === 'phone';
  const context = await browser.newContext({
    viewport: { width: +m[1], height: +m[2] }, deviceScaleFactor: +(m[3] || 1), hasTouch: phone, isMobile: phone,
    ...(phone ? { userAgent: IPHONE } : {}),
  });
  const page = await context.newPage();
  const problems = [];
  page.on('pageerror', (e) => problems.push(String(e)));
  await page.addInitScript({ path: path.join(__dirname, 'glmem.js') });
  await page.addInitScript(counters);
  const t0 = Date.now();
  await page.goto(`http://127.0.0.1:${server.address().port}/index.html?${o.query}`);
  // (what the page is doing while it loads, every 15 s, so a load that never ends says where it stopped)
  const consoleLines = [];
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') consoleLines.push(`${m.type()}: ${m.text()}`.slice(0, 300)); });
  for (let waited = 0; ; waited += 15) {
    const where = await page.evaluate(() => ({
      started: !!(window.battlebike && window.battlebike.state),
      loading: !!(window.nfLoad && window.nfLoad.showing()),
      loader: (document.querySelector('#loader')?.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 200),
      gl: !!document.createElement('canvas').getContext('webgl2'),
    })).catch((e) => ({ error: String(e) }));
    if (where.started && !where.loading) break;
    if (waited >= 300) {
      console.log(`the game did not load in ${waited} s: ${JSON.stringify(where)}`);
      console.log(`page errors: ${problems.slice(0, 5).join(' | ') || 'none'}`);
      console.log(`console:\n${consoleLines.slice(-20).join('\n') || 'nothing'}`);
      throw new Error('the game did not load');
    }
    if (waited && waited % 15 === 0) console.log(`loading, ${waited} s: ${JSON.stringify(where)}${problems.length ? ` errors: ${problems.length}` : ''}`);
    await page.waitForTimeout(15000);
  }
  // A key press unlocks the sound (as a player's first tap does); then the rider takes over.
  await page.keyboard.press('Shift');
  await page.evaluate(installRider);
  const client = await context.newCDPSession(page);
  const gc = async () => {
    await client.send('HeapProfiler.collectGarbage');
    await page.waitForTimeout(150);
    await client.send('HeapProfiler.collectGarbage');
    await page.waitForTimeout(150);
    return (await client.send('Runtime.getHeapUsage')).usedSize;
  };
  console.log(`loaded in ${((Date.now() - t0) / 1000).toFixed(1)} s; riding ${o.minutes} min as ${o.as} at ${o.size}, paused every few seconds`);
  const samples = [];
  let dice = 7;
  const roll = () => ((dice = (dice * 1103515245 + 12345) >>> 0) / 4294967296);
  const start = Date.now();
  let eraChanges = 0;
  let era = null;
  let pauses = 0;
  let respawns0 = null;
  let music = null;
  const watchEra = async () => {
    const n = await page.evaluate(() => window.battlebike.state.score);
    const e = eraOf(n);
    if (era !== null && e !== era) eraChanges++;
    era = e;
  };
  while ((Date.now() - start) / 60000 < o.minutes) {
    // Ride 3 to 9 s, watching the era each second.
    const ride = 3000 + roll() * 6000;
    for (let t = 0; t < ride; t += 1000) {
      await page.waitForTimeout(Math.min(1000, ride - t));
      await watchEra();
    }
    // Pause (Esc, as a player does), look at the pause screen for 1 to 2.5 s, resume.
    await page.keyboard.press('Escape');
    await page.waitForTimeout(1000 + roll() * 1500);
    const wasPaused = await page.evaluate(() => window.battlebike.paused);
    if (wasPaused) {
      pauses++;
      await page.keyboard.press('Escape');
    }
    await page.waitForTimeout(300);
    const heap = await gc();
    const s = { t: +((Date.now() - start) / 1000).toFixed(1), 'heap MB': +(heap / 1048576).toFixed(1), ...(await page.evaluate(sample)) };
    if (respawns0 === null) respawns0 = s.respawns;
    if (s.music) music = s.music;
    samples.push(s);
    const show = (k) => (s[k] === undefined ? '-' : s[k]);
    console.log(`${String(s.t).padStart(6)} s  on ${s.score}${s.alive ? '' : ' (wipeout)'}  pauses ${pauses}  eras changed ${eraChanges}  respawns ${s.respawns - respawns0}  | game tex ${show('game GL textures')} fb ${show('game GL framebuffers')} ${show('game GL MB')} MB  | pause tex ${show('pause GL textures')} fb ${show('pause GL framebuffers')} ${show('pause GL MB')} MB three ${show('pause three textures')}  | audio live ${s['audio nodes (live)']} offline ${s['audio nodes (offline)']} ctx ${s['offline audio contexts']}  | heap ${s['heap MB']} MB`);
  }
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
