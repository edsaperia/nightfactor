#!/usr/bin/env node
/**
 * The playtest bot (Ed, question 706, 2026-12-20): many long sessions of the real game in headless Chromium, one after
 * another on several workers, for hours, watching for anything going wrong, and a findings file a report is made from
 * (scripts/playtest-report.cjs). docs/DEVELOPING.md, "The playtest bot".
 *
 *   npm run build && node scripts/playtest.cjs [--hours 4] [--workers 3] [--minutes 12] [--seed 1] [--out frames/playtest]
 *       [--kinds rider,cruise,tutorial,title,ending,often,river] [--devices phone,desktop] [--frame-every 20] [--replays 3]
 *       [--sessions N] [--dist dist]
 *   node scripts/playtest-report.cjs frames/playtest [--frames-url URL]
 *
 * Each session is drawn from `--seed` and its number: a kind of ride, a seed, a device (a phone: an iPhone's user agent,
 * touch, 390x844; or a desktop: 1280x720) and a starting number. The kinds:
 * - rider: from a number (2 up to the ceiling's neighbourhood), the bot's own rider plays through the keys' inputs
 *   (dodging, swiping to the number that suits what is coming, climbing when the way is clear), so the run keeps its
 *   replay code; now and then it rides recklessly into the biggest thing coming (a wipeout).
 * - cruise: the game's cruise bot (`?cruise=…&cruiseLoop`, real hits) up and down between numbers to just below the
 *   ceiling, through hyperspace, with the reckless bursts as well.
 * - tutorial: `?tutorial`; a pupil works through the cards to the hand-over, then the rider plays on.
 * - title: the address a player opens (no switches): the title card, Enter, and the rider.
 * - ending: from a few below the ceiling the rider pushes up into the ending (or `?ending=now`); after it the title
 *   card, Enter, and a fresh run.
 * - often / river: walls, ramps, cone columns, markets or rivers often (`?wall=often` and the like), with the rider.
 * In every session it pauses (Esc) every 15 to 70 s, reads the replay code there and a print of the state, looks at the
 * pause screen, now and then ends or restarts the tutorial from it (T, Y), and resumes. After the ride it replays up
 * to `--replays` of the codes copied (`?replay=CODE&replaylead=…`, in a fresh page) and compares the state arrived at
 * with the print taken at the pause.
 *
 * What it watches (each a finding, with the session, the time, the number, the replay code of the run so far and a
 * frame):
 * - page errors, console errors, a crashed page;
 * - a hang: the page not answering for 30 s, or the rules not moving on while in play;
 * - long frames: over 100 ms (the perf overlay's hitch log, hidden, gives what happened in them); SwiftShader draws
 *   every frame slowly, so only those over 100 ms and three times the usual frame are kept;
 * - shader programs linked in play (not behind the loading screen, not on the pause screen);
 * - memory: at each resume, after a forced garbage collection, the soak guard's counts (both WebGL contexts' live
 *   objects and bytes, three.js's, Web Audio's nodes and offline contexts, the heap), judged as the soak guard judges;
 * - replay mismatches, and codes refused;
 * - the state: NaN anywhere in the rules' numbers, the camera or the bikes drawn; a bike drawn far off its lane;
 *   obstacles off the corridor;
 * - frames: one every `--frame-every` seconds, checked for blank (one colour), mostly black, frozen (the picture the same
 *   while the rules and the renderer moved on) or a frozen renderer (the rules moving, nothing drawn).
 *
 * Everything goes in `--out`: sessions/<id>.json (the session, its findings, samples, pauses and replays),
 * findings.jsonl (as they come), frames/<id>/*.png|jpg.
 */
'use strict';
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const { serve } = require('./bench.cjs');
const { counters, judge, GROWTH } = require('./soak-guard.cjs');
const { decodePng, frameStats, gridDiff } = require('./pngGrid.cjs');

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.7 Mobile/15E148 Safari/604.1';
const DEVICES = {
  phone: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, hasTouch: true, isMobile: true, userAgent: IPHONE },
  desktop: { viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 },
};
const MAX = 2 ** 53 - 1;
/** A frame longer than this (ms), and three times the usual, is a long frame. */
const LONG_MS = 100;

function args() {
  const a = process.argv.slice(2);
  const o = {
    hours: 4, workers: 3, minutes: 12, seed: 1, out: 'frames/playtest', dist: 'dist', frameEvery: 20, replays: 3,
    kinds: ['rider', 'rider', 'cruise', 'cruise', 'tutorial', 'title', 'ending', 'often', 'river'],
    devices: ['phone', 'desktop'], sessions: Infinity, first: 0,
  };
  for (let i = 0; i < a.length; i++) {
    const k = a[i];
    const v = () => a[++i];
    if (k === '--hours') o.hours = Number(v());
    else if (k === '--workers') o.workers = Number(v());
    else if (k === '--minutes') o.minutes = Number(v());
    else if (k === '--seed') o.seed = Number(v());
    else if (k === '--out') o.out = v();
    else if (k === '--dist') o.dist = v();
    else if (k === '--frame-every') o.frameEvery = Number(v());
    else if (k === '--replays') o.replays = Number(v());
    else if (k === '--kinds') o.kinds = v().split(',');
    else if (k === '--devices') o.devices = v().split(',');
    else if (k === '--sessions') o.sessions = Number(v());
    else if (k === '--first') o.first = Number(v());
    else throw new Error(`unknown option ${k}`);
  }
  return o;
}

/** A small seeded random (the same sessions for the same --seed). */
function dice(seed) {
  let x = (seed * 2654435761) >>> 0 || 1;
  return () => {
    x ^= x << 13; x >>>= 0;
    x ^= x >> 17;
    x ^= x << 5; x >>>= 0;
    return x / 4294967296;
  };
}
const pick = (r, xs) => xs[Math.floor(r() * xs.length)];

/** Session number `i` of the night: what it rides, where, on what. */
function plan(o, i) {
  const r = dice(o.seed * 100003 + i * 7919 + 17);
  const kind = o.kinds[i % o.kinds.length];
  const device = o.devices[Math.floor(i / o.kinds.length + i) % o.devices.length];
  const seed = 1 + Math.floor(r() * 99999);
  let query = '';
  let rider = 'rider';
  const start = pick(r, [2, 2, 7, 30, 46, 210, 2150, 30030, 1e5, 4.64e6, 2.15e8, 1e9, 2e10, 6e12, 1e15, 2 ** 52]);
  if (kind === 'rider') query = `seed=${seed}${start > 2 ? `&score=${start}` : ''}`;
  else if (kind === 'cruise') {
    const list = pick(r, ['max,2@40', '1e6,1e12,max@60', '40,4e11@30', '1e10,2e10,1e9@45', '2,1e15,30@50', 'cycle']);
    query = `seed=${seed}&cruise=${list}${list === 'cycle' ? '' : '&cruiseLoop'}`;
    rider = 'cruise';
  } else if (kind === 'tutorial') {
    query = `tutorial&seed=${seed}${r() < 0.3 ? `&score=${pick(r, [30, 1e6, 2e10])}` : ''}`;
    rider = 'pupil';
  } else if (kind === 'title') {
    query = '';
    rider = 'title';
  } else if (kind === 'ending') {
    query = r() < 0.4 ? 'ending=now' : `seed=${seed}&score=${MAX - 1 - Math.floor(r() * 8)}`;
    rider = 'ending';
  } else if (kind === 'often') {
    const what = pick(r, ['wall=often', 'ramp=often', 'cones=often', 'market=often', 'trio=often', 'longwreck=often']);
    query = `seed=${seed}&${what}${start > 2 ? `&score=${start}` : ''}`;
  } else if (kind === 'river') {
    query = `seed=${seed}&rivers=5${r() < 0.5 ? `&bridge=${pick(r, ['drawbridge', 'broken', 'arch', 'suspension'])}` : ''}&score=${pick(r, [2, 30, 1024, 1e6, 1e9])}`;
  }
  return { id: `s${String(i).padStart(3, '0')}-${kind}-${device}`, i, kind, device, seed, query, rider, minutes: o.minutes, dice: Math.floor(r() * 1e9) };
}

// ---------------------------------------------------------------------------------------------------------------
// In the page

/** In the page, before anything: the long-frame watch, shader programs linked, errors. */
function monitor(LONG) {
  const P = (window.__pt = { long: [], links: [], frames: 0, usual: 0, ring: [], hitchesSeen: 0, loaded: false });
  let last = 0;
  const frame = (now) => {
    requestAnimationFrame(frame);
    P.frames++;
    const bb = window.battlebike;
    const gap = last ? now - last : 0;
    last = now;
    if (!bb || !P.loaded || bb.paused || document.visibilityState !== 'visible') return;
    if (gap > 0 && gap < 5000) {
      P.ring.push(gap);
      if (P.ring.length > 120) P.ring.shift();
      if (P.ring.length % 20 === 0) P.usual = [...P.ring].sort((a, b) => a - b)[P.ring.length >> 1];
    }
    if (gap > LONG && P.usual && gap > 3 * P.usual) {
      let cause = '';
      try {
        const d = bb.perf.data();
        const h = d.hitches[d.hitches.length - 1];
        if (h && d.hitches.length !== P.hitchesSeen) cause = `${h.ms.toFixed(0)}ms (js ${h.js.toFixed(0)}) ${h.what}`;
        P.hitchesSeen = d.hitches.length;
        if (!cause) cause = `last frame: js ${bb.perf.last().js.toFixed(0)} ${bb.perf.last().what}`;
      } catch (e) {
        cause = `(no hitch log: ${e})`;
      }
      P.long.push({ at: now, ms: Math.round(gap), usual: Math.round(P.usual), score: bb.state.score, mode: bb.ending.mode, cause: cause.slice(0, 400) });
    }
  };
  requestAnimationFrame(frame);
  // The view's frame time as main.ts hands it over (negative or not a number: a finding), from its first frame.
  P.dts = [];
  let bb;
  Object.defineProperty(window, 'battlebike', {
    configurable: true,
    get: () => bb,
    set: (x) => {
      bb = x;
      const v = x && x.view;
      if (!v || !v.render) return;
      const render = v.render.bind(v);
      let n = 0;
      v.render = (s, a, dt, ...rest) => {
        n++;
        if (!(dt >= 0) && P.dts.length < 200) P.dts.push({ n, dt, at: Math.round(performance.now()), paused: x.paused, score: s && s.score });
        return render(s, a, dt, ...rest);
      };
    },
  });
  // Programs linked: in play, or not.
  for (const Proto of [window.WebGL2RenderingContext && WebGL2RenderingContext.prototype, WebGLRenderingContext.prototype].filter(Boolean)) {
    const link = Proto.linkProgram;
    Proto.linkProgram = function (p) {
      const bb = window.battlebike;
      if (P.loaded && bb && bb.state) {
        const where = this.canvas && this.canvas.id === 'posed' ? 'pause screen' : 'game';
        P.links.push({ at: performance.now(), where, paused: bb.paused, mode: bb.ending.mode, score: bb.state.score, hyper: bb.view && bb.view.hyperspace ? +bb.view.hyperspace.here.toFixed(2) : null });
      }
      return link.call(this, p);
    };
  }
}

/**
 * In the page: the bot's hands. Modes: rider (dodges and climbs, as scripts/soak.cjs's rider, through the keys'
 * inputs), pupil (the tutorial's cards, then the rider), ending (the rider pushing the number up into the ceiling),
 * cruise (the game's cruise bot rides; the hands only take over for the reckless bursts), and reckless bursts into the
 * biggest thing coming, for wipeouts. Its own dice.
 */
function hands(seed) {
  const bb = window.battlebike;
  const H = (window.__hands = { mode: 'rider', reckless: false, rode: 0, recklessEvery: 70 + (seed % 50), recklessFor: 8, pushes: 0 });
  let d = seed >>> 0 || 7;
  const roll = () => ((d = (d * 1103515245 + 12345) >>> 0) / 4294967296);
  if (bb.cruise) {
    const step = bb.cruise.step.bind(bb.cruise);
    bb.cruise.step = (...a) => (H.reckless ? [] : step(...a));
  }
  const primes = (n) => {
    const out = [];
    if (n > 1e12) return [n]; // (too big to factor here every frame: weighed as one bike)
    for (let p = 2; p * p <= n && p < 2e6; p++) if (n % p === 0) { out.push(p); while (n % p === 0) n /= p; }
    if (n > 1) out.push(n);
    return out;
  };
  const free = (s) => s.cooldown <= 0 && !s.queued;
  const rider = (s, climb) => {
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
    if (free(s)) {
      for (let k = -3; k <= 3; k++) {
        if (k === 0 || s.score + k < 2 || s.score + k > MAX_N) continue;
        options.push({ t: trouble(0, primes(s.score + k)) + 0.02 * Math.abs(k) - (k > 0 ? 0.005 : 0), act: { type: 'shift', delta: k > 0 ? 1 : -1, side: 0 } });
      }
    }
    options.sort((a, b) => a.t - b.t);
    const best = options[0];
    const stay = options.find((x) => x.act === null).t;
    if (best.act && best.t < stay) bb.input.push(best.act);
    else if (stay === 0 && free(s) && roll() < climb) bb.input.push({ type: 'shift', delta: 1, side: 0 });
    else if (stay === 0 && roll() < 0.01) bb.input.push({ type: 'lane', dir: roll() < 0.5 ? -1 : 1 });
  };
  const MAX_N = 2 ** 53 - 1;
  let goalUp = false;
  let frame = 0;
  let last = performance.now();
  const tick = () => {
    requestAnimationFrame(tick);
    const t = performance.now();
    const dt = Math.min(0.1, (t - last) / 1000);
    last = t;
    const s = bb.state;
    if (!s || bb.paused || bb.ending.mode === 'title') return;
    frame++;
    if (!s.alive) return;
    H.rode += dt;
    H.reckless = H.mode !== 'pupil' && H.mode !== 'ending' && H.mode !== 'off' && H.rode % H.recklessEvery >= H.recklessEvery - H.recklessFor;
    if (H.reckless) {
      if (frame % 4) return;
      let best = null;
      for (const o of s.obstacles) if (o.d - s.dist > 8 && o.d - s.dist < 90 && (!best || o.level > best.level)) best = o;
      const biggest = Math.max(...s.factors.map((f) => f.p));
      if (best && best.level > biggest) {
        if (Math.round(best.lane) !== s.lead) bb.input.push({ type: 'lane', dir: best.lane > s.lead ? 1 : -1 });
      } else if (s.score > 2 && free(s)) bb.input.push({ type: 'shift', delta: -1, side: 0 });
      return;
    }
    if (H.mode === 'pupil') {
      const stage = bb.tutorial;
      if (!stage || stage === 'done') {
        H.mode = 'rider';
        return;
      }
      if (frame % 3 === 0) bb.nav(1);
      if (stage === 'goal' && s.score >= 4) goalUp = true;
      const want = ({ goal: goalUp ? 3 : 4, factors: 30, thirty: 19, luck: 8 })[stage];
      if (stage === 'steer' && frame % 20 === 0) bb.input.push({ type: 'lane', dir: s.lead > s.roadLeft ? -1 : 1 });
      else if (want !== undefined && free(s) && s.score !== want) bb.input.push({ type: 'shift', delta: s.score < want ? 1 : -1, side: 0 });
      else if (stage === 'smash' || stage === 'crash') rider(s, 0);
      return;
    }
    if (H.mode === 'ending') {
      if (free(s) && s.score >= MAX_N - 40) {
        bb.input.push({ type: 'shift', delta: 1, side: 0 });
        H.pushes++;
      } else rider(s, 0.5);
      return;
    }
    if (H.mode === 'rider') rider(s, 0.12);
  };
  requestAnimationFrame(tick);
}

/** In the page: everything the watch reads every couple of seconds. */
function snapshot() {
  const bb = window.battlebike;
  const P = window.__pt;
  const s = bb.state;
  const bad = [];
  const num = (k, v) => { if (typeof v === 'number' && !Number.isFinite(v)) bad.push(k); };
  for (const k of ['score', 'peak', 'dist', 'speed', 'time', 'lead', 'leadX', 'facing', 'respawns']) num(k, s[k]);
  s.factors.forEach((f, i) => num(`factors[${i}].p`, f.p));
  let offCorridor = 0;
  let worstOff = null;
  for (const o of s.obstacles) {
    if (!Number.isFinite(o.d) || !Number.isFinite(o.lane)) { bad.push(`obstacle ${o.id} ${o.kind} d ${o.d} lane ${o.lane}`); continue; }
    if (o.lane < s.corridorLeft - 1.01 || o.lane > s.corridorRight + 1.01) {
      offCorridor++;
      worstOff = { id: o.id, kind: o.kind, level: o.level, lane: o.lane, ahead: Math.round(o.d - s.dist), corridor: [s.corridorLeft, s.corridorRight] };
    }
  }
  const scan = (name, v, depth) => {
    if (depth > 3 || v === null || v === undefined) return;
    if (typeof v === 'number') { if (!Number.isFinite(v)) bad.push(name); return; }
    if (typeof v === 'object') for (const k of Object.keys(v).slice(0, 60)) scan(`${name}.${k}`, v[k], depth + 1);
  };
  let cameraError = null;
  try { scan('camera', bb.camera, 0); } catch (e) { cameraError = String(e).slice(0, 200); }
  let bikeOff = 0;
  let bikeWorst = null;
  try {
    for (const b of bb.bikes) {
      for (const k of ['x', 'laneX', 'lean', 'yaw', 'drop']) num(`bike ${b.prime}.${k}`, b[k]);
      const off = Math.abs(b.x - b.laneX);
      if (off > bikeOff) { bikeOff = off; bikeWorst = { prime: b.prime, x: +b.x.toFixed(2), laneX: +b.laneX.toFixed(2), jumpT: b.jumpT, drop: b.drop }; }
    }
  } catch (e) { bad.push(`bikes threw ${String(e).slice(0, 100)}`); }
  const r = bb.renderer;
  return {
    score: s.score, peak: s.peak, dist: s.dist, time: s.time, alive: s.alive, respawns: s.respawns, seed: s.seed, proved: !!s.proved,
    lanes: s.factors.length, leadX: s.leadX, lead: s.lead, changing: s.leadX !== s.lead, leap: s.leap,
    mode: bb.ending.mode, endingT: bb.ending.t, paused: bb.paused, tutorial: bb.tutorial,
    hyper: bb.view && bb.view.hyperspace ? +bb.view.hyperspace.here.toFixed(3) : null,
    renderFrame: r && r.info ? r.info.render.frame : null,
    programs: r && r.info && r.info.programs ? r.info.programs.length : null,
    frames: P.frames, usual: P.usual,
    bad, cameraError, offCorridor,
    slots: bad.length ? bb.view.slots.map((x) => ({ p: x.prime, x: x.x, calm: x.calm, drift: x.drift, lag: x.lag, settle: x.settle, mass: x.mass, lean: x.lean, yaw: x.yaw, drop: x.drop, riders: x.pack.length, packT: x.packT, jumpT: x.jumpT })) : null,
    state: bad.length ? { leadX: s.leadX, lead: s.lead, facing: s.facing, leap: s.leap, respawnIn: s.respawnIn, factors: s.factors.map((f) => f.p).join(','), speed: s.speed } : null, worstOff, bikeOff: +bikeOff.toFixed(2), bikeWorst,
    cruise: bb.cruise ? bb.cruise.status(s, bb.tuning) : null,
    hands: window.__hands ? { mode: window.__hands.mode, reckless: window.__hands.reckless } : null,
    long: P.long.splice(0), links: P.links.splice(0), dts: P.dts.splice(0),
  };
}

/** In the page: the state's print, compared between a pause and the replay that arrives there. */
function fingerprint() {
  const s = window.battlebike.state;
  return {
    score: s.score, peak: s.peak, dist: +s.dist.toFixed(6), time: +s.time.toFixed(6), lead: s.lead, leadX: s.leadX, facing: s.facing,
    alive: s.alive, respawns: s.respawns, rows: s.rows, nextId: s.nextId, rng: s.rng.s, rampRng: s.rampRng.s, wallRng: s.wallRng.s,
    trafficRng: s.trafficRng ? s.trafficRng.s : null, factors: s.factors.map((f) => f.p).join(','), obstacles: s.obstacles.length,
    nextRowD: s.nextRowD, nextForkD: s.nextForkD, nextRampD: s.nextRampD, cooldown: s.cooldown, queued: !!s.queued, proved: !!s.proved,
  };
}

// ---------------------------------------------------------------------------------------------------------------
// In Node

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/** page.evaluate that gives up after `ms` (a hang). */
async function within(promise, ms, what) {
  let timer;
  const t = new Promise((_, rej) => { timer = setTimeout(() => rej(new Error(`HANG: ${what} did not answer in ${ms / 1000} s`)), ms); });
  try {
    return await Promise.race([promise, t]);
  } finally {
    clearTimeout(timer);
  }
}

const LAUNCH = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist',
  '--enable-precise-memory-info', '--js-flags=--expose-gc', '--autoplay-policy=no-user-gesture-required'];

/** Open the game in a fresh context and wait for it to load (and, on the title card, for the card). */
async function open(browser, device, url, problems, label, untilLoaded = true) {
  const context = await browser.newContext({ ...DEVICES[device] });
  const page = await context.newPage();
  page.on('pageerror', (e) => problems.push({ type: 'pageerror', text: String(e && e.stack ? e.stack : e).slice(0, 1200), label }));
  page.on('console', (m) => {
    if (m.type() === 'error') problems.push({ type: 'console', text: m.text().slice(0, 1200), label });
  });
  page.on('crash', () => problems.push({ type: 'crash', text: 'the page crashed', label }));
  await page.addInitScript({ path: path.join(__dirname, 'glmem.js') });
  await page.addInitScript(counters);
  await page.addInitScript(monitor, LONG_MS);
  // (the perf overlay keeps the hitch log; it is on but hidden, so the frames show the game as played)
  await page.addInitScript(() => {
    const css = () => { const st = document.createElement('style'); st.textContent = '#perf{display:none!important}'; document.head.appendChild(st); };
    if (document.head) css(); else document.addEventListener('DOMContentLoaded', css);
  });
  const t0 = Date.now();
  await page.goto(url, { timeout: 120000 });
  if (!untilLoaded) return { context, page, loadS: null };
  await page.waitForFunction(() => window.battlebike && window.battlebike.state && !(window.nfLoad && window.nfLoad.showing()), null, { timeout: 360000, polling: 1000 });
  const loadS = (Date.now() - t0) / 1000;
  await page.evaluate(() => {
    window.battlebike.perf.set(true);
    window.__pt.loaded = true;
  });
  return { context, page, loadS };
}

/** One session: open, ride, pause, watch; then replay the codes copied. */
async function runSession(browser, base, o, S, log) {
  const dir = path.join(o.out, 'frames', S.id);
  fs.mkdirSync(dir, { recursive: true });
  const problems = [];
  const findings = [];
  const samples = [];
  const pauses = [];
  const shots = [];
  const replays = [];
  const r = dice(S.dice);
  let snap = null;
  let lastCode = null;
  const t0 = Date.now();
  const tNow = () => +((Date.now() - t0) / 1000).toFixed(1);
  const url = `${base}/index.html${S.query ? `?${S.query}` : ''}`;
  let page, context, loadS;
  try {
    ({ page, context, loadS } = await open(browser, S.device, url, problems, 'play'));
  } catch (e) {
    findings.push({ kind: 'load failed', severity: 1, t: tNow(), detail: String(e).slice(0, 600), problems: problems.slice(0, 5) });
    return { S, findings, samples, pauses, shots, replays, problems, loadS: null };
  }
  log(`${S.id} loaded in ${loadS.toFixed(0)} s: ${url}`);
  const client = await context.newCDPSession(page);
  const gc = async () => {
    await client.send('HeapProfiler.collectGarbage');
    await sleep(150);
    await client.send('HeapProfiler.collectGarbage');
    return (await client.send('Runtime.getHeapUsage')).usedSize;
  };
  // (in full where the build has battlebike.replayFull; else the pause screen's, which stops at about ten minutes)
  const code = async () => within(page.evaluate(() => {
    const bb = window.battlebike;
    if (bb.replayFull) return bb.replayFull;
    const r = String(bb.replay || '');
    const m = /[?&]replay=([^&]+)/.exec(r);
    return m ? { code: m[1], off: null } : { code: null, off: r || 'none' };
  }), 30000, 'replay code').catch(() => ({ code: null, off: 'unreadable' }));
  let frameNo = 0;
  /** A frame: saved (png for an anomaly, jpeg otherwise) and checked. */
  const shoot = async (tag, keep) => {
    const png = await within(page.screenshot({ type: 'png' }), 30000, 'screenshot');
    const img = decodePng(png);
    // (the 3D view without the HUD's top and bottom bands)
    const st = frameStats(img, { region: [0, 0.12, 1, 0.88] });
    // (the middle of the view, where the road runs: no HUD there)
    st.middle = frameStats(img, { region: [0.3, 0.35, 0.7, 0.8], cols: 8, rows: 8 });
    const name = `${String(++frameNo).padStart(3, '0')}-${Math.round(tNow())}s-${tag}.${keep === 'png' ? 'png' : 'jpg'}`;
    if (keep) {
      if (keep === 'png') fs.writeFileSync(path.join(dir, name), png);
      else fs.writeFileSync(path.join(dir, name), await page.screenshot({ type: 'jpeg', quality: 60 }));
    }
    return { name: keep ? `${S.id}/${name}` : null, st };
  };
  const finding = async (kind, severity, detail, extra = {}) => {
    const c = await code();
    if (c.code) lastCode = c.code;
    let frame = null;
    try { frame = (await shoot(kind.replace(/[^a-z]+/gi, '-'), 'png')).name; } catch { /* a hung page takes none */ }
    const f = { kind, severity, t: tNow(), score: snap ? snap.score : null, mode: snap ? snap.mode : null, hyper: snap ? snap.hyper : null, seed: snap ? snap.seed : S.seed, code: c.code, codeOff: c.off, frame, detail, ...extra };
    findings.push(f);
    fs.appendFileSync(path.join(o.out, 'findings.jsonl'), `${JSON.stringify({ session: S.id, query: S.query, device: S.device, ...f })}\n`);
    log(`${S.id} FINDING ${kind} at ${f.t} s on ${f.score}: ${String(detail).slice(0, 200)}`);
  };

  try {
    // Into play: the title card wants Enter; the hands go on.
    await page.keyboard.press('Shift');
    await page.evaluate(hands, S.dice);
    await page.evaluate((m) => { window.__hands.mode = m; }, ({ cruise: 'off', title: 'rider', pupil: 'pupil', ending: 'ending' })[S.rider] ?? 'rider');
    let nextPause = 15 + r() * 40;
    let nextShot = 5;
    let nextKeep = 0;
    let prevShot = null;
    let titleSince = null;
    let stuckSince = null;
    let lastDist = null;
    let lastFrameCount = null;
    let frozenSince = null;
    let reportedNaN = new Set();
    let offCount = 0;
    let bikeOffCount = 0;
    let longSeen = 0;
    let linkSeen = 0;
    let dtSeen = 0;
    let errorsSeen = 0;
    const errorCounts = new Map();
    let endings = 0;
    let wasEnding = false;
    let stopAt = Date.now() + S.minutes * 60000;
    while (Date.now() < stopAt) {
      await sleep(2000);
      const prev = snap;
      snap = await within(page.evaluate(snapshot), 30000, 'the page');
      samples.length < 2000 && samples.push({ t: tNow(), score: snap.score, mode: snap.mode, hyper: snap.hyper, alive: snap.alive, respawns: snap.respawns, frames: snap.frames, usual: snap.usual, programs: snap.programs });
      // Errors from the page, as they come.
      while (errorsSeen < problems.length) {
        const p = problems[errorsSeen++];
        const key = `${p.type}:${p.text.slice(0, 80)}`;
        errorCounts.set(key, (errorCounts.get(key) || 0) + 1);
        if (errorCounts.get(key) > 3) continue;
        await finding(p.type === 'crash' ? 'page crashed' : p.type === 'pageerror' ? 'page error' : 'console error', p.type === 'console' ? 2 : 1, p.text);
        if (p.type === 'crash') throw new Error('the page crashed');
      }
      // The title card: Enter (after the ending, and for the title kind).
      if (snap.mode === 'title') {
        titleSince ??= Date.now();
        if (Date.now() - titleSince > 4000) {
          await page.keyboard.press('Enter');
          titleSince = null;
          if (S.rider === 'ending' || S.rider === 'title') await page.evaluate(() => { window.__hands.mode = 'rider'; });
        }
      } else titleSince = null;
      // The ending: counted, and watched to its end.
      if (snap.endingT >= 0 && !wasEnding) { endings++; log(`${S.id} the ending began at ${tNow()} s`); await shoot('ending', 'jpg'); }
      wasEnding = snap.endingT >= 0;
      // NaN anywhere.
      for (const b of [...snap.bad, ...(snap.cameraError ? [`camera threw: ${snap.cameraError}`] : [])]) {
        const key = b.replace(/\d+/g, '#');
        if (reportedNaN.has(key)) continue;
        reportedNaN.add(key);
        await finding('NaN in state', 1, b, { snap: { mode: snap.mode, lanes: snap.lanes, hyper: snap.hyper, slots: snap.slots, state: snap.state, cruise: snap.cruise } });
      }
      // Obstacles off the corridor, a bike drawn far from its lane (two looks running).
      offCount = snap.offCorridor ? offCount + 1 : 0;
      if (offCount === 2) await finding('obstacle off the corridor', 3, JSON.stringify(snap.worstOff));
      bikeOffCount = snap.bikeOff > 4.5 && snap.alive && !snap.changing && !(snap.leap > 0) ? bikeOffCount + 1 : 0;
      if (bikeOffCount === 2) await finding('bike drawn off its lane', 3, JSON.stringify(snap.bikeWorst));
      // Long frames and programs linked in play.
      for (const l of snap.long) {
        longSeen++;
        if (longSeen <= 60) await finding('long frame', l.ms > 1000 ? 2 : 3, `${l.ms} ms (usual ${l.usual}) in ${l.mode} on ${l.score}: ${l.cause}`, { ms: l.ms, cause: l.cause });
      }
      for (const d of snap.dts) {
        dtSeen++;
        if (dtSeen <= 5 || d.dt < -0.05 || !Number.isFinite(d.dt)) await finding('negative frame time', d.dt < -0.05 || !Number.isFinite(d.dt) ? 2 : 3, `the view was handed dt ${d.dt} s (frame ${d.n}${d.paused ? ', paused' : ''}, on ${d.score})`, { dt: d.dt });
      }
      for (const l of snap.links) {
        if (l.paused || l.where !== 'game' || l.mode === 'title') continue;
        linkSeen++;
        if (linkSeen <= 30) await finding('program linked in play', 3, `${l.where}, ${l.mode} on ${l.score}, hyperspace ${l.hyper}`);
      }
      // A hang of the rules: in play, alive, not paused, and the distance not moving.
      const playing = snap.mode !== 'title' && !snap.paused && snap.alive && snap.endingT < 0;
      if (playing && lastDist !== null && Math.abs(snap.dist - lastDist) < 0.01) {
        stuckSince ??= Date.now();
        if (Date.now() - stuckSince > 20000) {
          await finding('rules stalled', 1, `distance ${snap.dist} unchanged for 20 s in ${snap.mode}`);
          stuckSince = Date.now() + 1e9;
          // (the game is dead: a minute more for the frames, then on to the next session)
          if (problems.some((x) => x.type === 'pageerror')) stopAt = Math.min(stopAt, Date.now() + 60000);
        }
      } else stuckSince = null;
      // A frozen renderer: the rules move on and nothing is drawn.
      if (playing && lastDist !== null && snap.dist - lastDist > 1 && lastFrameCount !== null && snap.renderFrame === lastFrameCount) {
        frozenSince ??= Date.now();
        if (Date.now() - frozenSince > 6000) { await finding('renderer frozen', 1, `the rules moved ${Math.round(snap.dist - lastDist)} m and nothing was drawn for 6 s`); frozenSince = Date.now() + 1e9; }
      } else frozenSince = null;
      lastDist = snap.dist;
      lastFrameCount = snap.renderFrame;

      // A frame now and then: checked; kept every minute or so.
      if (tNow() >= nextShot && snap.mode !== 'title') {
        nextShot = tNow() + o.frameEvery;
        const keep = tNow() >= nextKeep ? 'jpg' : null;
        if (keep) nextKeep = tNow() + 60;
        const shot = await shoot('play', keep);
        const st = shot.st;
        const entry = { t: tNow(), score: snap.score, mode: snap.mode, hyper: snap.hyper, name: shot.name, commonest: +st.commonest.toFixed(3), black: +st.black.toFixed(3), mean: st.mean, spread: st.spread, colours: st.colours };
        shots.push(entry);
        const mid = st.middle;
        entry.middle = { commonest: +mid.commonest.toFixed(3), spread: mid.spread, colours: mid.colours };
        if (snap.endingT < 0 && (st.commonest > 0.97 || st.colours < 4 || mid.commonest > 0.98 || mid.spread < 1.5)) await finding('blank frame', 1, `the middle of the view one colour (${(mid.commonest * 100).toFixed(1)}%, spread ${mid.spread}, ${mid.colours} colours; whole view ${(st.commonest * 100).toFixed(1)}%, mean ${st.mean})`, { stats: entry });
        else if (st.black > 0.6 && snap.endingT < 0 && (snap.hyper ?? 0) < 0.5) await finding('mostly black frame', 2, `${(st.black * 100).toFixed(0)}% exactly black in the city`, { stats: entry });
        if (prevShot && !snap.paused && playing && snap.dist - prevShot.dist > 50 && snap.renderFrame !== prevShot.renderFrame && gridDiff(st.grid, prevShot.grid) < 0.3) {
          await finding('frozen picture', 1, `the view the same after ${Math.round(snap.dist - prevShot.dist)} m and ${snap.renderFrame - prevShot.renderFrame} renders (difference ${gridDiff(st.grid, prevShot.grid).toFixed(2)})`, { stats: entry });
        }
        prevShot = { grid: st.grid, dist: snap.dist, renderFrame: snap.renderFrame };
      }

      // A pause: the code, the print, the pause screen; now and then the tutorial from it; resume; count.
      if (tNow() >= nextPause && snap.mode !== 'title' && snap.endingT < 0) {
        nextPause = tNow() + 15 + r() * 55;
        await page.keyboard.press('Escape');
        await sleep(1000 + r() * 2000);
        const at = await within(page.evaluate(() => ({ paused: window.battlebike.paused, where: window.battlebike.where })), 30000, 'pause');
        if (!at.paused) { prevShot = null; continue; }
        const c = await code();
        const print = await page.evaluate(fingerprint);
        if (c.code) lastCode = c.code;
        const p = { t: tNow(), score: snap.score, mode: snap.mode, tutorial: snap.tutorial, code: c.code, off: c.off, print, codeLength: c.code ? c.code.length : 0 };
        if (pauses.length % 4 === 0) {
          const ps = await shoot('pause', 'jpg');
          p.frame = ps.name;
          if (ps.st.commonest > 0.97) await finding('blank pause screen', 2, `one colour over ${(ps.st.commonest * 100).toFixed(1)}%`);
        }
        pauses.push(p);
        // The tutorial from the pause screen: in it, T ends it; in play past 12, T and Y start it again (rarely).
        const roll = r();
        if (snap.tutorial && snap.tutorial !== 'done' && roll < 0.25) {
          await page.keyboard.press('t');
          p.action = 'ended the tutorial';
          await sleep(500);
        } else if (!snap.tutorial && snap.mode === 'play' && roll < 0.04 && S.rider !== 'cruise') {
          await page.keyboard.press('t');
          await sleep(400);
          await page.keyboard.press('y');
          await sleep(400);
          p.action = 'tutorial again';
          await page.evaluate(() => { window.__hands.mode = 'pupil'; });
        }
        if (await page.evaluate(() => window.battlebike.paused)) await page.keyboard.press('Escape');
        await sleep(300);
        const heap = await gc();
        const m = await page.evaluate(sampleCounts);
        samples.push({ t: tNow(), kind: 'memory', 'heap MB': +(heap / 1048576).toFixed(1), ...m });
        prevShot = null;
      }
    }
    for (const [key, n] of errorCounts) if (n > 3) findings.push({ kind: 'repeats', severity: 3, t: tNow(), detail: `${key} came ${n} times in all (the first 3 are findings of their own)` });
    log(`${S.id} rode ${S.minutes} min: ${pauses.length} pauses, ${endings} endings, on ${snap && snap.score}, ${findings.length} findings`);
  } catch (e) {
    const hang = /HANG/.test(String(e));
    const text = String(e && e.stack ? e.stack : e).slice(0, 800);
    log(`${S.id} ${hang ? 'HANG' : 'harness error'}: ${text.slice(0, 300)}`);
    await finding(hang ? 'hang' : 'harness error', hang ? 1 : 2, text).catch(() => findings.push({ kind: hang ? 'hang' : 'harness error', severity: hang ? 1 : 2, t: tNow(), detail: text }));
  }
  // The memory over the session, judged as the soak guard judges.
  const mem = samples.filter((s) => s.kind === 'memory');
  let memory = null;
  if (mem.length >= 9) {
    memory = judge(mem, 60);
    for (const row of memory.filter((x) => x.grows)) {
      findings.push({ kind: 'memory grows', severity: 2, t: mem[mem.length - 1].t, score: snap && snap.score, detail: `${row.k} grew by ${row.growth} (bound ${row.bound}): ${row.early} early, ${row.late} late, rose at ${Math.round(row.share * 100)}% of pauses`, count: row.k, code: lastCode });
    }
  }
  await context.close().catch(() => {});

  // The replays: the last code and some others, each in a fresh page.
  const withCode = pauses.filter((p) => p.code);
  const chosen = [];
  if (withCode.length) chosen.push(withCode[withCode.length - 1]);
  while (chosen.length < Math.min(o.replays, withCode.length)) {
    const p = withCode[Math.floor(r() * withCode.length)];
    if (!chosen.includes(p)) chosen.push(p);
  }
  for (const p of chosen) {
    const lead = pick(r, [0, 2, 5, 9]);
    const rp = [];
    const rurl = `${base}/index.html?replay=${p.code}&replaylead=${lead}`;
    let got = null;
    const t1 = Date.now();
    try {
      const x = await open(browser, S.device, rurl, rp, 'replay', false);
      // (arrived: paused where it was paused, the check in the debug text; whether the loading screen has gone too)
      await x.page.waitForFunction(() => window.battlebike && window.battlebike.state && /replayed: /.test(window.battlebike.where) && window.battlebike.paused, null, { timeout: 360000, polling: 500 });
      let loading = await x.page.evaluate(() => !!(window.nfLoad && window.nfLoad.showing()));
      if (loading) {
        await x.page.waitForFunction(() => !(window.nfLoad && window.nfLoad.showing()), null, { timeout: 90000, polling: 1000 }).catch(() => {});
        loading = await x.page.evaluate(() => !!(window.nfLoad && window.nfLoad.showing()));
        if (loading) {
          const png = await x.page.screenshot({ type: 'png' }).catch(() => null);
          const frame = png ? `${S.id}/replay-loading-${Math.round(p.t)}s.png` : null;
          if (png) fs.writeFileSync(path.join(o.out, 'frames', frame), png);
          const f = { kind: 'replay stuck on the loading screen', severity: 1, t: p.t, score: p.score, code: p.code, frame, detail: `?replay=…&replaylead=${lead}: arrived and paused behind the loading screen, which was still up 90 s later` };
          findings.push(f);
          fs.appendFileSync(path.join(o.out, 'findings.jsonl'), `${JSON.stringify({ session: S.id, query: S.query, device: S.device, ...f })}\n`);
          log(`${S.id} FINDING replay stuck on the loading screen at ${p.t} s (lead ${lead})`);
        }
      }
      got = await x.page.evaluate(fingerprint);
      const where = await x.page.evaluate(() => window.battlebike.where);
      const same = /replayed: same state/.test(where);
      const diff = Object.keys(p.print).filter((k) => JSON.stringify(p.print[k]) !== JSON.stringify(got[k]));
      const res = { at: p.t, lead, same, diff, seconds: (Date.now() - t1) / 1000, codeLength: p.code.length, errors: rp.length };
      replays.push(res);
      if (!same || diff.length) {
        let frame = null;
        try {
          const png = await x.page.screenshot({ type: 'png' });
          frame = `${S.id}/replay-${Math.round(p.t)}s.png`;
          fs.writeFileSync(path.join(o.out, 'frames', frame), png);
        } catch { /* none */ }
        const f = { kind: 'replay mismatch', severity: 1, t: p.t, score: p.score, mode: p.mode, seed: snap ? snap.seed : S.seed, code: p.code, frame, detail: `replayed with replaylead=${lead}: ${same ? 'check same' : 'check DIFFERS'}; fields differing: ${diff.map((k) => `${k} ${JSON.stringify(p.print[k])} → ${JSON.stringify(got[k])}`).join('; ')}` };
        findings.push(f);
        fs.appendFileSync(path.join(o.out, 'findings.jsonl'), `${JSON.stringify({ session: S.id, query: S.query, device: S.device, ...f })}\n`);
        log(`${S.id} FINDING replay mismatch at ${p.t} s: ${f.detail.slice(0, 200)}`);
      } else log(`${S.id} replay of the pause at ${p.t} s (lead ${lead}, ${p.code.length} chars): same`);
      for (const e of rp) findings.push({ kind: e.type === 'console' ? 'console error' : 'page error', severity: e.type === 'console' ? 2 : 1, t: p.t, detail: `in the replay: ${e.text}`, code: p.code });
      await x.context.close().catch(() => {});
    } catch (e) {
      const f = { kind: 'replay failed', severity: 1, t: p.t, score: p.score, code: p.code, detail: `${String(e).slice(0, 400)} ${rp.map((x) => x.text).join(' | ').slice(0, 400)}` };
      findings.push(f);
      fs.appendFileSync(path.join(o.out, 'findings.jsonl'), `${JSON.stringify({ session: S.id, query: S.query, device: S.device, ...f })}\n`);
      log(`${S.id} FINDING replay failed at ${p.t} s: ${f.detail.slice(0, 200)}`);
    }
  }
  // Codes refused at pauses (other than the reasons a run keeps none on purpose).
  const offs = [...new Set(pauses.filter((p) => !p.code && p.off).map((p) => p.off))];
  return { S, loadS, findings, samples, pauses, shots, replays, problems, memory, offs, lastCode };
}

/** In the page: the soak guard's counts (as scripts/soak-guard.cjs samples them). */
function sampleCounts() {
  const bb = window.battlebike;
  const G = window.__glmem;
  const S = window.__soak;
  const out = { score: bb.state.score };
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
  void G;
  return out;
}

async function main() {
  const o = args();
  const dist = path.resolve(o.dist);
  if (!fs.existsSync(path.join(dist, 'index.html'))) throw new Error(`no build in ${dist}: run npm run build first`);
  fs.mkdirSync(path.join(o.out, 'sessions'), { recursive: true });
  const server = await serve(dist);
  const base = `http://127.0.0.1:${server.address().port}`;
  const started = Date.now();
  const deadline = started + o.hours * 3600000;
  const logFile = path.join(o.out, 'playtest.log');
  const log = (s) => {
    const line = `[${new Date().toISOString().slice(11, 19)}] ${s}`;
    console.log(line);
    fs.appendFileSync(logFile, `${line}\n`);
  };
  fs.writeFileSync(path.join(o.out, 'options.json'), JSON.stringify({ ...o, started: new Date(started).toISOString(), commit: process.env.GIT_COMMIT || null }, null, 1));
  let next = o.first;
  let done = 0;
  const worker = async (w) => {
    while (Date.now() + o.minutes * 60000 * 0.5 < deadline && next < o.first + o.sessions) {
      const S = plan(o, next++);
      const browser = await chromium.launch({ args: LAUNCH });
      log(`worker ${w}: ${S.id} (${S.query || 'no switches'}) for ${S.minutes} min`);
      let res;
      try {
        res = await runSession(browser, base, o, { ...S, minutes: Math.min(S.minutes, Math.max(2, (deadline - Date.now()) / 60000 - 2)) }, log);
      } catch (e) {
        res = { S, findings: [{ kind: 'harness error', severity: 2, detail: String(e && e.stack ? e.stack : e).slice(0, 800) }] };
        log(`${S.id} harness error: ${e}`);
      }
      await browser.close().catch(() => {});
      fs.writeFileSync(path.join(o.out, 'sessions', `${S.id}.json`), JSON.stringify(res, null, 1));
      done++;
    }
  };
  await Promise.all(Array.from({ length: o.workers }, (_, w) => worker(w)));
  server.close();
  log(`done: ${done} sessions in ${((Date.now() - started) / 3600000).toFixed(2)} h. Report: node scripts/playtest-report.cjs ${o.out}`);
}

module.exports = { plan, snapshot, fingerprint, hands, monitor };
if (require.main === module) main().catch((e) => { console.error(e); process.exit(1); });
