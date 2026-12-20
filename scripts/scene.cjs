#!/usr/bin/env node
/**
 * The fast scene harness (Ed, question 515, 2026-12-08): jump straight to a scene, step it on a fixed
 * clock without waiting in real time, and draw only the frames it shoots.
 *
 * It runs the built game in Chromium (SwiftShader) under the bench's deterministic harness (a fixed 60 Hz
 * clock, timers on it, Math.random seeded: scripts/bench.cjs) with `?harness` in the address (no title card).
 * Between shots the game steps with its drawing turned off (`view.drawFrames`, src/render/view.ts): the rules,
 * the camera, the peel, the city and everything else still update every step, so the frame it does draw is
 * the one it would have drawn anyway, but software rendering's few frames a second are spent only on shots.
 * Chromium starts once and one page per size is reused across scenes.
 *
 *   node scripts/scene.cjs --scene hyperspace --steps 600 --shots 120,300,600 --size phone
 *   node scripts/scene.cjs --scene city,wall,river,pause --size phone,desktop
 *   node scripts/scene.cjs --scene tutorial --card smash --shots 0,60 --inputs 30:back,45:next
 *
 *   --scene a,b       scenes, run in turn (see SCENES below): city, wall, river, fork, hyperspace, traffic, pause, tutorial;
 *                     or any address with --query alone (--scene custom)
 *   --steps N         steps to run after the scene is loaded (default: the last shot, or 120)
 *   --shots 0,60,120  shoot at these steps (counted from the loaded scene; default: the last step)
 *   --size phone      phone (390x844, touch), desktop (1280x720), landscape (844x390, touch), or WxH (WxHt: touch);
 *                     several, comma separated
 *   --scale 1         device pixel ratio (default 1: quick to draw; --final uses 2 on phone and landscape)
 *   --final           full-size pictures (phone and landscape at scale 2)
 *   --query "a=b&c"   extra address switches (e.g. wall=near5, palette=jade, sky=storm, quality=2)
 *   --seed N, --palette NAME, --quality N, --score N   shortcuts for the same switches
 *   --cruise 1e9      the cruise bot (?cruise=1e9: src/cruise.ts) plays the run to that number and holds it; a schedule
 *                     40,1e6,max@60 too (max: one below the ceiling), --cruise-loop to go round it. The scene's own score is dropped (the bot plays
 *                     up from 2) unless --score is given; the bot plays ahead, undrawn, until it holds the first speed
 *                     (--query cruiseAhead=0 to watch the climb). Each shot's line carries the bot's status.
 *   --card NAME       tutorial: play the tutorial (a pupil steering with the arrow intents) until this card is up
 *                     (goal, steer, factors, thirty, smash, crash, luck); NAME:done plays on until its task is done (> lit)
 *   --inputs 30:up,90:left,200:pause   inputs at steps: up, down, left, right, upleft, upright, downleft,
 *                     downright (the swipes and keys), pause, resume, next and back (the tutorial card's > and <)
 *   --draw last|all   draw only the step before each shot (default), or every step (slow; for a rare look at
 *                     something drawn frame by frame)
 *   --warm            do the full shader warm-up at load, as players get (about 15 s more a scene; the pictures
 *                     are the same, but sparks and other random things fall differently)
 *   --format png|jpeg (default png)
 *   --out DIR         where the frames and the JSON go (default frames/scene)
 *   --dist DIR        a built game (default: build this checkout into a temp folder; under a second)
 *
 * Each shot is <out>/<scene>-<size>-<step>.<ext>; <out>/scenes.json holds the state at every shot (number,
 * peak, distance, tutorial card, paused...) and how long each part took.
 *
 * As a module: `const { start } = require('./scene.cjs'); const h = await start({ dist }); const s = await
 * h.open('phone'); await s.load({ scene: 'wall' }); await s.step(120); await s.shoot('a.png'); await h.close();`
 */
'use strict';
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const { build, serve, harness } = require('./bench.cjs');

/** Each scene: the address it loads and what is done once it is loaded. */
const SCENES = {
  // The bench's address: the city at 30, 800 m down the road.
  city: { query: 'seed=3&score=30&skip=800&quality=3&palette=ink' },
  // A smash wall of 2s 150 m ahead (it arrives at about step 150 at 30).
  wall: { query: 'seed=3&score=30&quality=3&palette=ink&wall=near' },
  // A river crossing, its near quay 250 m on.
  river: { query: 'seed=3&score=30&quality=3&palette=ink&river=near' },
  // A fork 220 m ahead whose divide leaves the lead bike (the 5) alone: the 3 and the 2 take the other branch (about step 300).
  fork: { query: 'seed=3&score=30&quality=3&palette=ink&fork=split' },
  // Hyperspace 450 m ahead, at a number with poles and rings (in it from about step 400).
  hyperspace: { query: 'seed=3&score=30&quality=3&palette=ink&hyperspace=near' },
  // A running car (tuning.carTraffic) 120 m ahead beside the middle bike, indicating, then moving across into that bike's
  // lane 1.5 s in (step 90), settled by about step 132; the bikes reach it at about step 210.
  traffic: { query: 'seed=3&score=30&quality=3&palette=ink&traffic=near' },
  // The city, paused (the pause screen with its posed riders).
  pause: { query: 'seed=3&score=30&skip=800&quality=3&palette=ink', pause: 60 },
  // The tutorial from its first card (with --card, from that card).
  tutorial: { query: 'tutorial&quality=3&palette=ink' },
  custom: { query: '' },
};

const SIZES = {
  phone: { width: 390, height: 844, touch: true, final: 2 },
  desktop: { width: 1280, height: 720, touch: false, final: 1 },
  landscape: { width: 844, height: 390, touch: true, final: 2 },
};

function sizeOf(name, scale, final) {
  let s = SIZES[name];
  if (!s) {
    // WxH, or WxHt for a touch screen (a phone or tablet, drawn at scale 2 for the final pictures).
    const m = /^(\d+)x(\d+)(t?)$/.exec(name);
    if (!m) throw new Error(`bad size ${name}`);
    s = { width: +m[1], height: +m[2], touch: !!m[3], final: m[3] ? 2 : 1 };
  }
  return { ...s, name, scale: scale || (final ? s.final : 1) };
}

/**
 * In the page, after the bench's harness: window.nfScene, the scene API.
 *   nfScene.step(n, { draw: 'last' | 'all' | 'none', inputs: { 3: ['up'] }, times: true })  n fixed steps,
 *                                synchronously (times: each step's JavaScript and whole-frame milliseconds, with the
 *                                GPU waited for, and its draw calls and triangles)
 *   nfScene.act('up')            one input now (see --inputs)
 *   nfScene.info()               the state now
 *   nfScene.draw()               draw the frame now, without moving time on
 *   nfScene.pupil('smash')       play the tutorial until that card is up ('smash:done': until its task is done; 'end')
 */
function sceneApi() {
  const INTENTS = {
    up: { type: 'shift', delta: 1, side: 0 },
    down: { type: 'shift', delta: -1, side: 0 },
    left: { type: 'lane', dir: -1 },
    right: { type: 'lane', dir: 1 },
    upleft: { type: 'shift', delta: 1, side: -1 },
    upright: { type: 'shift', delta: 1, side: 1 },
    downleft: { type: 'shift', delta: -1, side: -1 },
    downright: { type: 'shift', delta: -1, side: 1 },
  };
  const bb = () => window.battlebike;
  window.__noLoader = true;
  // Animations made with element.animate() (the tutorial card's slides and pulse) run on the fixed clock too:
  // each is held paused and set to its time at every step, so a shot mid-slide is the same every run.
  const anims = new Set();
  const animate = Element.prototype.animate;
  Element.prototype.animate = function (...a) {
    const anim = animate.apply(this, a);
    anim.pause();
    anims.add({ anim, t0: performance.now() });
    return anim;
  };
  const tickAnims = () => {
    for (const x of anims) {
      const t = performance.now() - x.t0;
      const end = x.anim.effect ? x.anim.effect.getComputedTiming().endTime : 0;
      if (x.anim.playState === 'idle') anims.delete(x);
      else if (t >= end) { anims.delete(x); x.anim.finish(); }
      else x.anim.currentTime = t;
    }
  };
  /** One step of the game's frame loop, drawn or not. */
  const one = (draw) => {
    const view = bb() && bb().view;
    if (view) view.drawFrames = draw;
    const rec = window.__bench.step(1)[0];
    if (view) view.drawFrames = true;
    tickAnims();
    return rec;
  };
  const card = () => {
    const lesson = document.getElementById('lesson');
    const el = document.querySelector('#lesson .slide:not(.out) .card');
    const up = !!(lesson && lesson.classList.contains('show') && el);
    return {
      text: up ? el.innerText.replace(/\n/g, ' / ') : '',
      done: up && el.classList.contains('done'),
      ready: !!document.querySelector('#lesson .slide:not(.out) .next.ready'),
    };
  };
  const S = (window.nfScene = {
    act(a) {
      const g = bb();
      if (INTENTS[a]) g.input.push({ ...INTENTS[a] });
      else if (a === 'pause') g.pause();
      else if (a === 'resume') g.resume();
      else if (a === 'next') g.nav(1);
      else if (a === 'back') g.nav(-1);
      else throw new Error(`unknown input ${a}`);
    },
    step(n, opts = {}) {
      const draw = opts.draw || 'last';
      const inputs = opts.inputs || {};
      const times = [];
      for (let i = 0; i < n; i++) {
        for (const a of inputs[i] || []) S.act(a);
        const rec = one(draw === 'all' || (draw === 'last' && i === n - 1));
        if (opts.times) times.push({ js: rec.js, whole: rec.whole, calls: rec.calls, tris: rec.tris });
      }
      return opts.times ? { ...S.info(), times } : S.info();
    },
    draw() {
      const g = bb();
      g.view.render(g.state, 0, 0);
    },
    info() {
      const g = bb();
      const s = g.state;
      return {
        step: window.__bench.frame,
        number: s.score, peak: s.peak, dist: Math.round(s.dist * 10) / 10, speed: Math.round(s.speed * 10) / 10,
        alive: s.alive, lead: s.lead, factors: s.factors,
        paused: g.paused, tutorial: g.tutorial, card: card(),
        hyperspace: Math.round(g.view.hyperspace.here * 100) / 100,
        quality: g.look.quality, palette: g.look.palette,
        // (obstacles ahead drawn without their numbers: battlebike.unnumbered, where the build has it)
        unnumbered: g.unnumbered,
        // (?cruise: the cruise bot's line, the speed wanted and ridden)
        cruise: g.cruise ? g.cruise.status(s) : undefined,
      };
    },
    /**
     * Play the tutorial as a pupil would, undrawn, until `until`: a card's name (it is up), 'name:done'
     * (its task is done, > lit) or 'end' (the tutorial is over). The pupil moves each done card on with > at once.
     */
    pupil(until, max = 30000) {
      const [want, tick] = until.split(':');
      const order = ['steer', 'goal', 'factors', 'thirty', 'smash', 'crash', 'score', 'proof', 'luck'];
      let stage = null;
      let since = 0;
      let lastLane = -99;
      let movedOn = null;
      for (let f = 0; f < max; f++) {
        const g = bb();
        const s = g.state;
        const now = g.tutorial;
        if (now !== stage) { stage = now; since = 0; }
        since++;
        if (want === 'end' ? now === null : now === want && (!tick || card().ready || card().done)) return S.info();
        if (now === null) throw new Error(`the tutorial ended before ${until}`);
        if (order.indexOf(now) > order.indexOf(want) && want !== 'end') throw new Error(`the tutorial is past ${want}`);
        const c = card();
        if (c.ready && movedOn !== now && since > 2) {
          movedOn = now;
          g.nav(1);
        } else {
          const toward = (n) => (s.cooldown <= 0 && !s.queued && s.score !== n ? (s.score < n ? 'up' : 'down') : null);
          let a = null;
          if (now === 'goal') a = toward(s.score >= 6 ? 5 : 6);
          else if (now === 'steer' && s.time - lastLane > 0.5) { lastLane = s.time; a = s.lead > s.roadLeft ? 'left' : 'right'; }
          else if (now === 'factors') a = toward(30);
          else if (now === 'thirty' && since > 60) a = toward(19);
          else if (now === 'smash') a = toward(19);
          else if (now === 'luck' && since > 60) a = toward(8);
          if (a) S.act(a);
        }
        one(false);
      }
      throw new Error(`the pupil did not reach ${until} in ${max} steps`);
    },
  });
}

/** Start Chromium (once) and serve the build. */
async function start(o = {}) {
  const dist = path.resolve(o.dist || build());
  const server = await serve(dist);
  const port = server.address().port;
  const browser = await chromium.launch({
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--disable-gpu-vsync'],
  });
  const pages = [];
  return {
    dist,
    port,
    browser,
    /** A page at this size, reused for every scene loaded in it. */
    async open(sizeName, opts = {}) {
      const size = typeof sizeName === 'string' ? sizeOf(sizeName, opts.scale, opts.final) : sizeName;
      const context = await browser.newContext({
        viewport: { width: size.width, height: size.height }, deviceScaleFactor: size.scale, hasTouch: size.touch, isMobile: size.touch,
      });
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', (e) => errors.push(String(e)));
      page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
      await page.addInitScript(harness);
      await page.addInitScript(sceneApi);
      const client = await context.newCDPSession(page);
      const s = {
        size, page, errors,
        /** Load a scene: { scene: 'wall', query: 'palette=jade', card: 'smash' } or a scene's name. */
        async load(spec) {
          if (typeof spec === 'string') spec = { scene: spec };
          const base = SCENES[spec.scene || 'custom'];
          if (!base) throw new Error(`unknown scene ${spec.scene} (${Object.keys(SCENES).join(', ')})`);
          const q = new URLSearchParams(base.query);
          for (const [k, v] of new URLSearchParams(spec.query || '')) q.set(k, v);
          if (spec.cruise !== undefined) {
            q.set('cruise', String(spec.cruise));
            if (spec.cruiseLoop) q.set('cruiseLoop', '');
            if (spec.score === undefined && !new URLSearchParams(spec.query || '').has('score')) q.delete('score');
          }
          for (const k of ['seed', 'palette', 'quality', 'score']) if (spec[k] !== undefined) q.set(k, String(spec[k]));
          q.set('harness', '');
          // The full shader warm-up costs about 15 s a load under SwiftShader and changes no picture (each shader
          // compiles at its first draw instead): off unless asked for (--warm).
          if (!spec.warm && !q.has('warm')) q.set('nowarm', '');
          const url = `http://127.0.0.1:${port}/index.html?${q.toString().replace(/=(&|$)/g, '$1')}`;
          errors.length = 0;
          await page.goto(url);
          await page.waitForFunction(() => !!window.nfScene);
          // Step (undrawn, except the first frame, which compiles what it draws) until the game is up and the
          // loading screen has handed over.
          for (let i = 0; ; i++) {
            if (i > 400) throw new Error(`${url}: the game did not start`);
            const up = await page.evaluate(() => {
              const g = window.battlebike;
              if (g && g.view && !(window.nfLoad && window.nfLoad.showing())) return true;
              for (let k = 0; k < 20; k++) {
                if (window.battlebike && window.battlebike.view) window.battlebike.view.drawFrames = window.__bench.frame === 0;
                window.__bench.step(1);
              }
              if (window.battlebike && window.battlebike.view) window.battlebike.view.drawFrames = true;
              return false;
            });
            if (up) break;
            if (i < 50) await page.waitForTimeout(20); // the page's module scripts load on the real clock
          }
          await page.evaluate(() => document.fonts.ready);
          await page.evaluate(() => { window.__bench.frame = 0; });
          if (spec.card || base.card) await page.evaluate((c) => window.nfScene.pupil(c), spec.card || base.card);
          if (base.pause) await page.evaluate((n) => { window.nfScene.step(n, { draw: 'none' }); window.nfScene.act('pause'); }, base.pause);
          await page.evaluate(() => { window.__bench.frame = 0; });
          return this.info();
        },
        /** n steps; `inputs` maps a step (counted from now) to input names; `draw` 'last' (default), 'all' or 'none'. */
        step(n, opts = {}) {
          return page.evaluate(async ([k, o]) => {
            const info = window.nfScene.step(k, o);
            // A fast-forward can cross a whole grove without letting the worker answer.
            // Redraw the same instant for a still, leaving timed runs alone.
            if (!o.times && o.draw !== 'none' && window.battlebike.view.grove?.building) {
              await window.__bench.waitForGrove();
              window.nfScene.draw();
            }
            return info;
          }, [n, opts]);
        },
        info() {
          return page.evaluate(() => window.nfScene.info());
        },
        act(a) {
          return page.evaluate((x) => window.nfScene.act(x), a);
        },
        /** Save what is on the screen now (the last frame drawn, and the page over it). */
        async shoot(file, format) {
          const fmt = format || (file.endsWith('.jpg') || file.endsWith('.jpeg') ? 'jpeg' : 'png');
          const shot = await client.send('Page.captureScreenshot', { format: fmt, ...(fmt === 'jpeg' ? { quality: 85 } : {}) });
          const buf = Buffer.from(shot.data, 'base64');
          if (file) fs.writeFileSync(file, buf);
          return buf;
        },
        close: () => context.close(),
      };
      pages.push(s);
      return s;
    },
    async close() {
      for (const p of pages) await p.page.context().close().catch(() => {});
      await browser.close();
      server.close();
    },
  };
}

function args() {
  const a = process.argv.slice(2);
  const o = { scene: 'city', size: 'phone', out: path.join('frames', 'scene'), draw: 'last', format: 'png', inputs: {} };
  for (let i = 0; i < a.length; i++) {
    const k = a[i];
    const v = () => a[++i];
    if (k === '--scene') o.scene = v();
    else if (k === '--steps') o.steps = Number(v());
    else if (k === '--shots') o.shots = v().split(',').map(Number);
    else if (k === '--size') o.size = v();
    else if (k === '--scale') o.scale = Number(v());
    else if (k === '--final') o.final = true;
    else if (k === '--warm') o.warm = true;
    else if (k === '--query') o.query = v();
    else if (k === '--seed') o.seed = v();
    else if (k === '--palette') o.palette = v();
    else if (k === '--quality') o.quality = v();
    else if (k === '--score') o.score = v();
    else if (k === '--card') o.card = v();
    else if (k === '--cruise') o.cruise = v();
    else if (k === '--cruise-loop') o.cruiseLoop = true;
    else if (k === '--inputs') {
      for (const pair of v().split(',')) {
        const [at, what] = pair.split(':');
        (o.inputs[Number(at)] ||= []).push(what);
      }
    } else if (k === '--draw') o.draw = v();
    else if (k === '--format') o.format = v();
    else if (k === '--out') o.out = v();
    else if (k === '--dist') o.dist = v();
    else throw new Error(`unknown option ${k}`);
  }
  return o;
}

async function main() {
  const o = args();
  const t0 = Date.now();
  fs.mkdirSync(o.out, { recursive: true });
  const h = await start({ dist: o.dist });
  const tStarted = Date.now();
  const report = { started: (tStarted - t0) / 1000, scenes: [] };
  const ext = o.format === 'jpeg' ? 'jpg' : 'png';
  for (const sizeName of o.size.split(',')) {
    const s = await h.open(sizeName, { scale: o.scale, final: o.final });
    for (const scene of o.scene.split(',')) {
      const t1 = Date.now();
      await s.load({ scene, query: o.query, seed: o.seed, palette: o.palette, quality: o.quality, score: o.score, card: o.card, warm: o.warm, cruise: o.cruise, cruiseLoop: o.cruiseLoop });
      const loaded = (Date.now() - t1) / 1000;
      const shots = [...(o.shots || [o.steps ?? 120])].sort((x, y) => x - y);
      const steps = Math.max(o.steps ?? 0, shots[shots.length - 1]);
      const marks = [...new Set([...shots, steps])].sort((x, y) => x - y);
      let at = 0;
      const rows = [];
      for (const m of marks) {
        // The inputs that fall in this stretch, counted from its start.
        const inputs = {};
        for (const [k, v] of Object.entries(o.inputs)) if (+k >= at && +k < m) inputs[+k - at] = v;
        const info = m > at ? await s.step(m - at, { draw: o.draw, inputs }) : await s.info();
        at = m;
        if (shots.includes(m)) {
          const file = path.join(o.out, `${scene}${o.card ? `-${o.card.replace(':', '-')}` : ''}-${s.size.name}-${String(m).padStart(4, '0')}.${ext}`);
          await s.shoot(file, o.format);
          rows.push({ file, ...info });
          console.log(file, JSON.stringify({ number: info.number, dist: info.dist, alive: info.alive, card: info.card.text || undefined, tutorial: info.tutorial || undefined, paused: info.paused || undefined, hyperspace: info.hyperspace || undefined, cruise: info.cruise }));
        }
      }
      const secs = (Date.now() - t1) / 1000;
      if (s.errors.length) console.error(`${scene} ${s.size.name}: page errors:\n  ${s.errors.join('\n  ')}`);
      report.scenes.push({ scene, size: s.size, loadSeconds: loaded, totalSeconds: secs, errors: [...s.errors], shots: rows });
    }
  }
  report.totalSeconds = (Date.now() - t0) / 1000;
  fs.writeFileSync(path.join(o.out, 'scenes.json'), JSON.stringify(report, null, 1));
  console.log(`done in ${report.totalSeconds.toFixed(1)} s (Chromium and the build: ${report.started.toFixed(1)} s)`);
  await h.close();
}

module.exports = { start, SCENES, SIZES, sizeOf, sceneApi };
if (require.main === module) main().catch((e) => { console.error(e); process.exit(1); });
