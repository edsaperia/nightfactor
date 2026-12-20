#!/usr/bin/env node
/**
 * Night Factor performance benchmark and frame capture.
 *
 * Runs the built game in Chromium on the SwiftShader software renderer under a
 * deterministic harness: a fixed 60 Hz clock (every frame is exactly 1/60 s;
 * timers run on it too),
 * Math.random seeded (and reseeded at the first frame, so building the page
 * draws nothing from the sequence the run sees), and the address
 * `?seed=3&score=30&skip=800&quality=3`. Same build in, same frames out.
 *
 *   node scripts/bench.cjs [options]
 *
 *   --dist DIR        a built game (default: build this checkout into a temp folder, with source maps)
 *   --build           build first (default when --dist is not given)
 *   --size desktop|phone|WxH[@scale]   desktop = 1280x720@1, phone = 390x844@2 with touch (default desktop)
 *   --frames N        frames to run (default 400)
 *   --warm N          frames before measuring starts (default 60)
 *   --shots 12,120,360   save PNG frames at these frame numbers into --out
 *   --out DIR         where shots and the JSON report go (default ./bench-out)
 *   --grove           count submitted trees and triangles, time builds and uploads (use with arches=1)
 *   --profile         take a CPU profile and attribute JavaScript time to source files (needs source maps)
 *   --passes          time each render pass on its own (scene, reflection, bloom, flare, lens, output)
 *   --restart         time a restart (View.reset and the next frames)
 *   --pause           pause after the warm-up and measure the pause screen instead of play
 *   --query "a=b&c"   extra address parameters
 *   --label NAME      name for the report
 *   --auto            leave the graphics quality to adjust itself (no quality=3 in the address), and record each step it takes
 *   --fps N           run the fixed clock at N frames a second instead of 60 (with --auto: a slow device)
 *   --ablate          at the last frame, hide each part of the scene in turn and time the scene and reflection
 *                     passes without it (the same frame drawn again), to see where the GPU time goes
 *   --breakdown       for the last frame, list what each draw call drew (by the View or World field it belongs to) and in which pass
 *   --alloc           sample the JavaScript allocations over the measured frames (the heap profiler's sampling) and say
 *                     which source files and functions allocate the most, in kB per frame (needs source maps)
 *   --eval "code"     run this JavaScript in the page once the game has started (e.g. "battlebike.look.paletteStep = 15")
 *   --hitches         turn on the perf overlay's notes (?perf, overlay hidden) and list every frame whose JavaScript took over
 *                     50 ms, with what happened in it (models built, shaders compiled...), from the first frame on
 *   --real-budgets    let the game's own work budgets (a rider's body sculpted 2 ms at a time, the frame's build budget, the
 *                     bikes built ahead) read the real clock, as they do in play; without it the harness's still clock makes
 *                     every budget endless and that work lands in one frame (perf.ts budgetNow). Frames then vary run to run
 *   --cruise 1e9      the cruise bot (?cruise=1e9: src/cruise.ts) rides at that number (and its speed): it plays ahead, undrawn, until it
 *                     holds it, then holds it through the measured frames (nothing harms the bikes). A schedule too
 *                     (40,1e6,max@60; max one below the ceiling), --cruise-loop to go round it. The usual score=30 is left out (the bot plays up
 *                     from 2). The report's `cruise` lists the bot's line every 10 s of frames: speed wanted, ridden, number
 *   --bot             a simple rider: a swipe up every 1.5 s and a lane change now and then (its own dice), so the
 *                     number climbs and new obstacles, walls and bikes keep arriving
 *
 * What it reports, per frame (medians over the measured frames):
 *   draw calls, triangles (counted from the WebGL calls, all passes together),
 *   programs (shader programs alive and used this frame), textures (alive),
 *   render targets (framebuffers alive, and switched to this frame);
 *   JavaScript time per frame (the whole frame callback, and inside it the
 *   render), split by source file when --profile is given, with garbage
 *   collection on its own line;
 *   GPU-side cost per pass when --passes is given: each pass is timed between
 *   two waits for the GPU (a one-pixel read-back), so the software renderer's work is counted where it
 *   is done. On SwiftShader that is CPU time in the GPU process: a proxy for a
 *   real GPU, not a measurement of one.
 */
'use strict';
const { chromium } = require('playwright');
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { execFileSync } = require('child_process');

function args() {
  const a = process.argv.slice(2);
  const o = { size: 'desktop', frames: 400, warm: 60, shots: [], out: 'bench-out', profile: false, passes: false, restart: false, query: '', label: '' };
  for (let i = 0; i < a.length; i++) {
    const k = a[i];
    const v = () => a[++i];
    if (k === '--dist') o.dist = v();
    else if (k === '--build') o.build = true;
    else if (k === '--size') o.size = v();
    else if (k === '--frames') o.frames = Number(v());
    else if (k === '--warm') o.warm = Number(v());
    else if (k === '--shots') o.shots = v().split(',').map(Number);
    else if (k === '--out') o.out = v();
    else if (k === '--profile') o.profile = true;
    else if (k === '--passes') o.passes = true;
    else if (k === '--restart') o.restart = true;
    else if (k === '--pause') o.pause = true;
    else if (k === '--query') o.query = v();
    else if (k === '--label') o.label = v();
    else if (k === '--breakdown') o.breakdown = true;
    else if (k === '--ablate') o.ablate = true;
    else if (k === '--fps') o.fps = Number(v());
    else if (k === '--auto') o.auto = true;
    else if (k === '--grove') o.grove = true;
    else if (k === '--hitches') o.hitches = true;
    else if (k === '--real-budgets') o.realBudgets = true;
    else if (k === '--alloc') o.alloc = true;
    else if (k === '--eval') o.eval = v();
    else if (k === '--bot') o.bot = true;
    else if (k === '--cruise') o.cruise = v();
    else if (k === '--cruise-loop') o.cruiseLoop = true;
    else throw new Error(`unknown option ${k}`);
  }
  return o;
}

function sizeOf(s) {
  if (s === 'desktop') return { width: 1280, height: 720, scale: 1, name: 'desktop' };
  if (s === 'phone') return { width: 390, height: 844, scale: 2, name: 'phone' };
  const m = /^(\d+)x(\d+)(?:@(\d+(?:\.\d+)?))?$/.exec(s);
  if (!m) throw new Error(`bad size ${s}`);
  return { width: +m[1], height: +m[2], scale: +(m[3] || 1), name: s };
}

function build() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nf-bench-'));
  execFileSync('npx', ['vite', 'build', '--sourcemap', '--outDir', dir, '--emptyOutDir'], { stdio: 'inherit', cwd: path.join(__dirname, '..') });
  return dir;
}

function serve(dir) {
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.woff': 'font/woff', '.map': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml' };
  const server = http.createServer((req, res) => {
    const p = path.join(dir, decodeURIComponent(req.url.split('?')[0]));
    const file = p.endsWith('/') ? path.join(p, 'index.html') : p;
    if (!file.startsWith(dir) || !fs.existsSync(file)) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'content-type': types[path.extname(file)] || 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)));
}

/**
 * Runs in the page before anything else: the fixed clock, the seeded random,
 * and counters wrapped round the WebGL context.
 */
function harness() {
  // --- Seeded Math.random (mulberry32), reseeded at the first frame ---------
  let seed = 12345;
  const rand = () => {
    seed = (seed + 0x6d2b79f5) >>> 0;
    let t = seed;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  Math.random = rand;
  // --- Fixed clock: frames run only when the harness asks, 1/60 s apart ----
  let now = 1000;
  const realNow = performance.now.bind(performance);
  const realTimeout = window.setTimeout.bind(window);
  performance.now = () => now;
  Date.now = () => 1.7e12 + now;
  let queue = [];
  window.requestAnimationFrame = (cb) => { queue.push(cb); return queue.length; };
  window.cancelAnimationFrame = () => {};
  // Timers run on the same clock (the hint that hides itself after 3.2 s, for one), so page text is the same every run.
  let timers = [];
  let timerId = 1;
  window.setTimeout = (fn, ms = 0, ...a) => { const id = timerId++; timers.push({ id, at: now + (Number(ms) || 0), fn: () => (typeof fn === 'function' ? fn(...a) : 0) }); return id; };
  window.clearTimeout = (id) => { timers = timers.filter((t) => t.id !== id); };
  const runTimers = () => {
    for (;;) {
      const due = timers.filter((t) => t.at <= now).sort((x, y) => x.at - y.at || x.id - y.id);
      if (!due.length) return;
      timers = timers.filter((t) => t.at > now);
      for (const t of due) t.fn();
    }
  };
  // Page text fades on the browser's own clock, which the harness cannot hold: no fades (the same for every build).
  document.addEventListener('DOMContentLoaded', () => {
    const style = document.createElement('style');
    style.textContent = '*, *::before, *::after { transition: none !important; animation: none !important; }';
    document.head.appendChild(style);
  });
  const H = (window.__bench = {
    frame: 0,
    realNow,
    // (--real-budgets: the game's own work budgets read the real clock, as in play: perf.ts budgetNow)
    realBudgets: !!window.__benchRealBudgets,
    async waitForGrove() {
      const deadline = realNow() + 30000;
      while (window.battlebike.view.grove?.building) {
        if (realNow() > deadline) throw Error('Timed out waiting for trees');
        await new Promise(resolve => realTimeout(resolve, 5));
        runTimers(); // includes the fallback for browsers blocking workers
      }
    },
    /** per-frame counts, filled by the GL wrappers */
    c: null,
    /** live GL objects */
    live: { textures: 0, framebuffers: 0, programs: 0, buffers: 0, renderbuffers: 0 },
    passTimes: null,
    step(n) {
      const out = [];
      for (let i = 0; i < n; i++) {
        if (H.frame === 0) seed = 12345;
        const cbs = queue;
        queue = [];
        now += 1000 / (window.__benchFps || 60);
        runTimers();
        H.c = { calls: 0, tris: 0, points: 0, lines: 0, fbSwitch: 0, programs: new Set(), fbs: new Set(), instanced: 0 };
        const bb0 = window.battlebike;
        if (window.__benchBot && bb0 && bb0.input) {
          // Its own dice (never Math.random, which the game's frames draw on).
          H.botSeed = ((H.botSeed || 7) * 1103515245 + 12345) >>> 0;
          if (H.frame % 90 === 45) bb0.input.push({ type: 'shift', delta: 1, side: 0 });
          else if (H.frame % 37 === 0) bb0.input.push({ type: 'lane', dir: H.botSeed & 1024 ? 1 : -1 });
        }
        const t0 = realNow();
        for (const cb of cbs) cb(now);
        const t1 = realNow();
        // Then wait for the renderer to finish the frame: JavaScript plus GPU work, end to end.
        H.sync();
        const t2 = realNow();
        H.frame++;
        const bb = window.battlebike;
        const rec = { frame: H.frame, js: t1 - t0, whole: t2 - t0, quality: bb && bb.look.quality, ratio: bb && bb.view.renderer.getPixelRatio(), calls: H.c.calls, tris: H.c.tris, instanced: H.c.instanced, programsUsed: H.c.programs.size, fbsUsed: H.c.fbs.size, fbSwitch: H.c.fbSwitch, ...H.live, render: H.renderMs };
        // With the perf overlay's notes on (--hitches): what happened in this frame.
        if (bb && bb.perf && bb.perf.last && window.__benchHitches) {
          const l = bb.perf.last();
          if (l.what) rec.what = l.what;
          if (bb.state) { rec.dist = Math.round(bb.state.dist); rec.score = bb.state.score; }
        }
        if (H.c.trees) rec.trees = H.c.trees;
        // (?cruise: the cruise bot's line every 10 s of frames)
        if (bb && bb.cruise && bb.state && H.frame % 600 === 1) rec.cruise = bb.cruise.status(bb.state);
        out.push(rec);
      }
      return out;
    },
    renderMs: 0,
    /**
     * Wait until the GPU has done everything asked of it so far. gl.finish() does not wait
     * in Chrome, so read one pixel back from a framebuffer of our own (ANGLE then waits for all
     * submitted work), and put the read binding back as it was.
     */
    sync() {
      const gl = H.gl;
      if (!gl) return;
      const was = H.c;
      H.c = null;
      if (!H.syncFb) {
        H.syncFb = gl.createFramebuffer();
        const t = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, t);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        H.syncTex = t;
      }
      const prevRead = gl.getParameter(gl.READ_FRAMEBUFFER_BINDING);
      const prevTex = gl.getParameter(gl.TEXTURE_BINDING_2D);
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, H.syncFb);
      gl.framebufferTexture2D(gl.READ_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, H.syncTex, 0);
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, H.syncPx ||= new Uint8Array(4));
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, prevRead);
      gl.bindTexture(gl.TEXTURE_2D, prevTex);
      H.c = was;
    },
  });
  // --- WebGL counters --------------------------------------------------------
  const wrap = (proto) => {
    const tri = (mode, count) => (mode === 4 ? count / 3 : mode === 5 || mode === 6 ? Math.max(0, count - 2) : 0);
    const orig = {};
    for (const k of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced', 'useProgram', 'bindFramebuffer',
      'createTexture', 'deleteTexture', 'createFramebuffer', 'deleteFramebuffer', 'createProgram', 'deleteProgram',
      'createBuffer', 'deleteBuffer', 'createRenderbuffer', 'deleteRenderbuffer']) orig[k] = proto[k];
    proto.drawArrays = function (mode, first, count) { if (H.c) { H.c.calls++; H.c.tris += tri(mode, count); } return orig.drawArrays.call(this, mode, first, count); };
    proto.drawElements = function (mode, count, type, off) { if (H.c) { H.c.calls++; H.c.tris += tri(mode, count); } return orig.drawElements.call(this, mode, count, type, off); };
    proto.drawArraysInstanced = function (mode, first, count, n) { if (H.c) { H.c.calls++; H.c.instanced++; H.c.tris += tri(mode, count) * n; } return orig.drawArraysInstanced.call(this, mode, first, count, n); };
    proto.drawElementsInstanced = function (mode, count, type, off, n) { if (H.c) { H.c.calls++; H.c.instanced++; H.c.tris += tri(mode, count) * n; } return orig.drawElementsInstanced.call(this, mode, count, type, off, n); };
    proto.useProgram = function (p) { if (H.c && p) H.c.programs.add(p); return orig.useProgram.call(this, p); };
    proto.bindFramebuffer = function (t, fb) { if (H.c) { H.c.fbSwitch++; H.c.fbs.add(fb); } return orig.bindFramebuffer.call(this, t, fb); };
    const count = (make, del, key) => {
      proto[make] = function () { H.live[key]++; return orig[make].call(this); };
      proto[del] = function (x) { if (x) H.live[key]--; return orig[del].call(this, x); };
    };
    count('createTexture', 'deleteTexture', 'textures');
    count('createFramebuffer', 'deleteFramebuffer', 'framebuffers');
    count('createProgram', 'deleteProgram', 'programs');
    count('createBuffer', 'deleteBuffer', 'buffers');
    count('createRenderbuffer', 'deleteRenderbuffer', 'renderbuffers');
  };
  if (window.WebGL2RenderingContext) wrap(WebGL2RenderingContext.prototype);
  wrap(WebGLRenderingContext.prototype);
}

/** Measure actual tree submissions (including child meshes) and construction on the real clock. */
function trackGrove() {
  const { view } = window.battlebike, H = window.__bench;
  const g = view.grove;
  if (!g) throw Error('No grove');
  const tracked = new WeakSet();
  H.grove = { builds: [], uploads: [] };
  const update = g.update.bind(g);
  g.update = (...args) => {
    update(...args);
    H.c.trees = { count: 0, calls: 0, triangles: 0 };
    for (const entry of g.shown.values()) {
      const tree = entry.tree || entry;
      if (tracked.has(tree)) continue;
      tracked.add(tree);
      tree.mesh.traverse(m => {
        const after = m.onAfterRender;
        m.onAfterRender = (...args) => {
          after.apply(m, args);
          if (!H.c.trees) return;
          if (m === tree.mesh) H.c.trees.count++;
          H.c.trees.calls++;
          const geo = m.geometry;
          H.c.trees.triangles += Math.min(geo.drawRange.count, geo.attributes.position.count) / 3;
        };
      });
    }
  };
  // Also run against an unmodified production build for the comparison.
  if (g.build) {
    const build = g.build.bind(g);
    g.build = (...args) => {
      const t = H.realNow();
      const tree = build(...args);
      H.grove.builds.push(H.realNow() - t);
      return tree;
    };
  } else {
    const receive = g.receive.bind(g);
    g.receive = (reply) => {
      const t = H.realNow();
      receive(reply);
      H.grove.builds.push(reply.ms);
      H.grove.uploads.push(H.realNow() - t);
    };
  }
}

/** In the page, after load: time View.render and, on request, each pass between waits for the GPU. */
function instrument(passes) {
  const H = window.__bench;
  const view = window.battlebike.view;
  H.gl = view.renderer.getContext();
  const render = view.render.bind(view);
  view.render = (...a) => {
    const t0 = H.realNow();
    render(...a);
    H.renderMs = H.realNow() - t0;
  };
  if (!passes) return;
  const gl = view.renderer.getContext();
  H.passTimes = {};
  const timed = (name, fn) => function (...a) {
    if (!H.timing) return fn.apply(this, a);
    H.sync();
    const t0 = H.realNow();
    const r = fn.apply(this, a);
    H.sync();
    (H.passTimes[name] ||= []).push(H.realNow() - t0);
    return r;
  };
  view.renderMirror = timed('reflection', view.renderMirror.bind(view));
  const names = ['scene', 'bloom', 'flare', 'lens', 'output'];
  view.composer.passes.forEach((p, i) => { p.render = timed(names[i] || `pass${i}`, p.render.bind(p)); });
  // Whatever runs before the passes (JavaScript, buffer uploads) up to the first pass.
  const vr = view.render;
  view.render = (...a) => {
    if (H.timing) H.sync();
    const t0 = H.realNow();
    vr(...a);
    if (H.timing) { H.sync(); (H.passTimes.wholeFrameFinished ||= []).push(H.realNow() - t0); }
  };
}

/** In the page: one frame with every draw recorded, by pass and by the field of View/World/City it hangs from. */
function breakdown() {
  const H = window.__bench;
  const view = window.battlebike.view;
  const tag = (owner, name) => {
    if (!owner) return;
    for (const [k, v] of Object.entries(owner)) {
      if (v && v.isObject3D && !v.userData.benchTag) v.userData.benchTag = `${name}.${k}`;
      else if (Array.isArray(v)) v.forEach((x, i) => {
        if (x && x.isObject3D && !x.userData.benchTag) x.userData.benchTag = `${name}.${k}[]`;
        else if (x && typeof x === 'object') for (const [k2, v2] of Object.entries(x)) if (v2 && v2.isObject3D && !v2.userData.benchTag) v2.userData.benchTag = `${name}.${k}[].${k2}`;
      });
    }
  };
  const w = view.world;
  tag(w.city, 'city');
  (w.city.layers || []).forEach((l, i) => { tag(l, `city.layer${i}`); (l.attachments || []).forEach((a) => { a.mesh.userData.benchTag ||= `city.layer${i}.attachments`; }); });
  for (const s of w.strips || []) for (const m of s.meshes) m.userData.benchTag ||= 'world.strips';
  tag(w, 'world');
  tag(view.obstacles, 'obstacles');
  tag(view.ramps, 'ramps');
  tag(view.bursts, 'bursts');
  tag(view.wrecks, 'wrecks');
  tag(view, 'view');
  const r = view.renderer;
  const orig = r.renderBufferDirect;
  const rows = {};
  const tris = {};
  r.renderBufferDirect = function (camera, scene, geometry, material, object, group) {
    const rt = r.getRenderTarget();
    const pass = rt === view.mirrorTarget ? 'reflection' : scene && scene.isScene && scene === view.scene ? 'scene' : 'post';
    let o = object;
    let t = null;
    while (o && !(t = o.userData.benchTag)) o = o.parent;
    const key = `${pass} | ${t || object.type}${material.transparent ? ' (transparent)' : ''}`;
    rows[key] = (rows[key] || 0) + 1;
    // (its triangles: the draw range's, times its instances; question 706's census of the models)
    const n = Math.min(geometry.drawRange.count, geometry.index ? geometry.index.count : geometry.attributes.position.count);
    const count = group ? Math.min(group.count, n) : n;
    tris[key] = (tris[key] || 0) + Math.floor(count / 3) * (object.isInstancedMesh ? object.count : 1);
    return orig.call(this, camera, scene, geometry, material, object, group);
  };
  H.step(1);
  r.renderBufferDirect = orig;
  window.__breakdownTris = tris;
  return Object.fromEntries(Object.entries(rows).sort((a, b) => b[1] - a[1]));
}

/** In the page: the same frame drawn again with each part of the scene hidden in turn. */
function ablate() {
  const H = window.__bench;
  const view = window.battlebike.view;
  const w = view.world;
  // The city's children: the near layer's merged meshes, its signs and screens, then the middle and far layers' merged meshes.
  const kids = w.city.group.children;
  const signs = new Set(w.city.layers.flatMap((l) => l.attachments.map((a) => a.mesh)));
  const firstSign = kids.findIndex((k) => signs.has(k));
  const lastSign = kids.length - 1 - [...kids].reverse().findIndex((k) => signs.has(k));
  const parts = {
    'city: near towers (merged)': kids.slice(0, firstSign),
    'city: near shop signs and screens': [...signs],
    'city: middle and far towers (merged)': kids.slice(lastSign + 1),
    'road surface (your road)': [w.strips[0].meshes[0]],
    'barriers and light strips (your road)': w.strips[0].meshes.slice(1),
    'side roads (all their meshes)': w.strips.slice(1).flatMap((s) => s.meshes),
    'lamps (posts, heads, halos, pools, piers)': w.lamps,
    'gantries': w.gantries,
    'footbridges': w.skybridges,
    'ground': [w.ground],
    'sky': [w.skyMesh],
    'obstacles': [view.obstacles.group],
    'ramps': [view.ramps.group],
    'bursts': [view.bursts.group],
    'bikes (formation roots)': view.slots.map((s) => s.root),
    'ground glows under bikes': view.slots.map((s) => s.under),
    'trails': view.spareTrails.concat(view.slots.flatMap((s) => s.pack.map((r) => r.trail))).map((t) => t.mesh),
    'headlight cones': [view.headlights.cones],
  };
  const time = () => {
    // The fastest of five redraws: other work on the machine only ever makes a draw slower.
    const t = [];
    for (let i = 0; i < 5; i++) {
      H.sync();
      const t0 = H.realNow();
      view.renderMirror();
      H.sync();
      const t1 = H.realNow();
      view.composer.passes[0].render(view.renderer, null, view.composer.readBuffer, 0, false);
      H.sync();
      t.push([t1 - t0, H.realNow() - t1]);
    }
    return { reflection: Math.min(...t.map((x) => x[0])), scene: Math.min(...t.map((x) => x[1])) };
  };
  time();
  const out = { all: time() };
  for (const [name, objs] of Object.entries(parts)) {
    if (!objs || !objs.length) continue;
    // The whole frame again just before, so slow drift in the machine's speed does not read as a saving.
    const base = time();
    const was = objs.map((o) => o.visible);
    objs.forEach((o) => (o.visible = false));
    const t = time();
    objs.forEach((o, i) => (o.visible = was[i]));
    out[name] = { scene: t.scene, reflection: t.reflection, savesScene: base.scene - t.scene, savesReflection: base.reflection - t.reflection };
  }
  return out;
}

// --- Source maps: attribute profile samples to source files ------------------
function decodeVlq(str) {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  const out = [];
  let value = 0, shift = 0;
  for (const ch of str) {
    let d = chars.indexOf(ch);
    const more = d & 32;
    d &= 31;
    value += d << shift;
    if (more) shift += 5;
    else {
      out.push(value & 1 ? -(value >>> 1) : value >>> 1);
      value = 0; shift = 0;
    }
  }
  return out;
}
function loadMap(file) {
  const map = JSON.parse(fs.readFileSync(file, 'utf8'));
  const lines = [];
  let src = 0;
  let srcLine = 0;
  map.mappings.split(';').forEach((line, li) => {
    let col = 0;
    const segs = [];
    if (line) for (const seg of line.split(',')) {
      const v = decodeVlq(seg);
      col += v[0];
      if (v.length > 1) { src += v[1]; srcLine += v[2]; segs.push([col, src, srcLine]); }
    }
    lines[li] = segs;
  });
  return { sources: map.sources, lines };
}
/** The source file and line (1-based) a place in the built code comes from. */
function sourceLineAt(map, line, col) {
  const segs = map.lines[line];
  if (!segs || !segs.length) return null;
  let lo = 0, hi = segs.length - 1, best = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (segs[mid][0] <= col) { best = mid; lo = mid + 1; } else hi = mid - 1;
  }
  const s = segs[best < 0 ? 0 : best];
  return `${map.sources[s[1]].replace(/^.*?(src\/|node_modules\/)/, '$1')}:${s[2] + 1}`;
}
function sourceAt(map, line, col) {
  const segs = map.lines[line];
  if (!segs || !segs.length) return null;
  let lo = 0, hi = segs.length - 1, best = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (segs[mid][0] <= col) { best = mid; lo = mid + 1; } else hi = mid - 1;
  }
  return map.sources[segs[best < 0 ? 0 : best][1]];
}
function category(src) {
  if (!src) return 'other JavaScript';
  const s = src.replace(/^.*?(src\/|node_modules\/)/, '$1');
  if (s.startsWith('src/sim/')) return 'sim step (src/sim)';
  if (/three\/examples\/jsm\/postprocessing/.test(s)) return 'three.js post-processing';
  if (s.startsWith('node_modules/three')) return 'three.js renderer';
  if (s.startsWith('src/render/view')) return 'view sync (view.ts)';
  if (/src\/render\/(world|city|signs|uneven|bend|elevation)/.test(s)) return 'city & world';
  if (/src\/render\/(obstacles|obstacleModels|labels|hazardEdges|ramps|wrecks)/.test(s)) return 'obstacles, ramps, labels';
  if (/src\/render\/(bike|jacket|trail|bursts)/.test(s)) return 'bikes, trails, bursts';
  if (s.startsWith('src/render/director')) return 'director';
  if (s.startsWith('src/render/lens')) return 'lens setup';
  if (/src\/render\/(colors|drift|colorMath|palettes|remap)/.test(s)) return 'palette';
  if (s.startsWith('src/hud') || s.startsWith('src/tutorial')) return 'HUD';
  if (s.startsWith('src/audio')) return 'audio';
  if (s.startsWith('src/main')) return 'main loop';
  return 'other JavaScript';
}
function attribute(profile, maps) {
  const byId = new Map(profile.nodes.map((n) => [n.id, n]));
  const self = new Map();
  const dts = profile.timeDeltas;
  for (let i = 0; i < profile.samples.length; i++) {
    const n = byId.get(profile.samples[i]);
    self.set(n.id, (self.get(n.id) || 0) + (dts[i] || 0) / 1000);
  }
  const cats = {};
  const files = {};
  // (and by function, where it starts in the source: question 665, to find which of three.js's own costs the most)
  const fns = {};
  for (const [id, ms] of self) {
    const n = byId.get(id);
    const f = n.callFrame;
    let cat;
    if (f.functionName === '(garbage collector)') cat = 'garbage collection';
    else if (f.functionName === '(idle)' || f.functionName === '(program)' || f.functionName === '(root)') cat = f.functionName;
    else if (!f.url) cat = 'native / browser';
    else {
      const base = f.url.split('/').pop().split('?')[0];
      const map = maps[base];
      const src = map ? sourceAt(map, f.lineNumber, f.columnNumber) : null;
      cat = category(src);
      if (src) {
        const key = src.replace(/^.*?(src\/|node_modules\/)/, '$1');
        files[key] = (files[key] || 0) + ms;
        const at = sourceLineAt(map, f.lineNumber, f.columnNumber);
        const fk = `${(at || key).replace(/node_modules\/three\/build\//, '')} ${f.functionName || ''}`.trim();
        fns[fk] = (fns[fk] || 0) + ms;
      }
    }
    cats[cat] = (cats[cat] || 0) + ms;
  }
  return { cats, files, fns };
}

const median = (xs) => { const s = [...xs].sort((a, b) => a - b); return s.length ? (s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : NaN; };
const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;

async function main() {
  const o = args();
  const size = sizeOf(o.size);
  const dist = path.resolve(o.dist || build());
  fs.mkdirSync(o.out, { recursive: true });
  const server = await serve(dist);
  const port = server.address().port;
  const browser = await chromium.launch({
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--disable-gpu-vsync'],
  });
  const context = await browser.newContext({
    viewport: { width: size.width, height: size.height }, deviceScaleFactor: size.scale,
    hasTouch: size.name === 'phone', isMobile: size.name === 'phone',
  });
  const page = await context.newPage();
  const problems = [];
  page.on('pageerror', (e) => problems.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') problems.push(m.text()); });
  if (o.fps) await page.addInitScript((fps) => { window.__benchFps = fps; }, o.fps);
  if (o.bot) await page.addInitScript(() => { window.__benchBot = true; });
  if (o.hitches) await page.addInitScript(() => { window.__benchHitches = true; });
  if (o.realBudgets) await page.addInitScript(() => { window.__benchRealBudgets = true; });
  await page.addInitScript(harness);
  // The loading screen waits on frames and a worker the harness cannot hold: skip it (index.html honours this).
  await page.addInitScript(() => { window.__noLoader = true; });
  // A --query that gives its own skip= or score= replaces the usual 800 m or 30 (the first value of a parameter wins).
  const skip = /(^|&)skip=/.test(o.query) ? '' : '&skip=800';
  const score = /(^|&)score=/.test(o.query) || o.cruise ? '' : '&score=30';
  // (with nothing to hit the bikes, so the speed is held for the measuring: &autopilot)
  const cruise = o.cruise ? `&cruise=${o.cruise}${o.cruiseLoop ? '&cruiseLoop' : ''}&autopilot` : '';
  const q = `seed=3${score}${skip}${o.auto ? '' : '&quality=3'}${o.hitches ? '&perf' : ''}${cruise}${o.query ? `&${o.query}` : ''}`;
  await page.goto(`http://127.0.0.1:${port}/index.html?${q}`);
  // The loading screen waits a frame before the game starts, and the harness holds frames until stepped.
      await ready(page);
  // Fonts settle before the first frame, so text is drawn the same every time.
  await page.evaluate(() => document.fonts.ready);
  await page.evaluate(instrument, o.passes);
  if (o.grove) await page.evaluate(trackGrove);
  if (o.eval) await page.evaluate(o.eval);
  // The overlay itself stays out of the frames (only its notes are wanted).
  if (o.hitches) await page.evaluate(() => { const p = document.getElementById('perf'); if (p) p.style.display = 'none'; });

  let pauseAt = null;
  const frames = [];
  const shots = new Set(o.shots);
  const step = async (n) => frames.push(...(await page.evaluate((k) => window.__bench.step(k), n)));
  const total = Math.max(o.frames, ...o.shots);
  let client = null;
  // Run in chunks, stopping at each frame to be saved.
  const until = async (target, during) => {
    while (frames.length < target) {
      const next = Math.min(target, ...[...shots].filter((s) => s > frames.length));
      if (o.grove) {
        // Do not starve the worker by stepping a whole ride in a single JS task.
        // Let all pending replies through between frames, outside frame timing.
        while (frames.length < next) {
          await step(1);
          await page.evaluate(() => window.__bench.waitForGrove());
        }
      } else await step(next - frames.length);
      if (shots.has(frames.length)) {
        const name = `${o.label ? `${o.label}-` : ''}${size.name}-f${frames.length}.png`;
        // Straight from the compositor: Playwright's own screenshot waits on requestAnimationFrame, which the harness holds.
        client ||= await context.newCDPSession(page);
        // At the device's full resolution (a phone at 2x is 780x1688), not the page's size.
        const shot = await client.send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: size.width, height: size.height, scale: size.scale } });
        fs.writeFileSync(path.join(o.out, name), Buffer.from(shot.data, 'base64'));
      }
      if (during) await during();
    }
  };
  await until(Math.min(total, o.warm));
  if (o.pause) {
    // Measure the pause screen: pause after the warm-up and let the riders fade in before measuring.
    // (and what the pause costs: the frames from the pause on, and the shader programs either graphics context links for
    // it. The warm-up behind the loading screen opens the pause screen once, so a pause should link none: Ed, question 663.)
    const programs = () => page.evaluate(() => { const b = window.battlebike; return { game: b.renderer.info.programs.length, pause: b.pauseScene ? b.pauseScene.programCount : 0, warm: b.pauseWarm }; });
    pauseAt = { frame: frames.length, before: await programs() };
    await page.evaluate(() => window.battlebike.pause());
    await step(45);
  }
  if (o.profile) {
    client ||= await context.newCDPSession(page);
    await client.send('Profiler.enable');
    await client.send('Profiler.setSamplingInterval', { interval: 200 });
    await client.send('Profiler.start');
  }
  if (o.alloc) {
    client ||= await context.newCDPSession(page);
    await client.send('HeapProfiler.enable');
    await client.send('HeapProfiler.startSampling', { samplingInterval: 1024, includeObjectsCollectedByMajorGC: true, includeObjectsCollectedByMinorGC: true });
  }
  const measureFrom = frames.length;
  await until(total);
  let profile = null;
  if (o.profile) profile = (await client.send('Profiler.stop')).profile;
  let allocProfile = null;
  if (o.alloc) allocProfile = (await client.send('HeapProfiler.stopSampling')).profile;
  const measured = frames.slice(measureFrom);

  const targets = await page.evaluate(() => {
    const { renderer, mirrorTarget } = window.battlebike.view;
    return {
      coarse: matchMedia('(pointer: coarse)').matches,
      pixelRatio: renderer.getPixelRatio(),
      canvas: [renderer.domElement.width, renderer.domElement.height],
      mirror: [mirrorTarget.width, mirrorTarget.height],
    };
  });

  let passTimes = null;
  if (o.passes) {
    // Separately from the frames above, so the waits do not change their timing.
    await page.evaluate(() => { window.__bench.timing = true; });
    // Synchronisation blocks JS artificially. Exclude these frames from the hitch log.
    await page.evaluate(() => { window.__bench.step(30); });
    passTimes = await page.evaluate(() => window.__bench.passTimes);
    await page.evaluate(() => { window.__bench.timing = false; });
  }

  if (o.ablate) {
    const a = await page.evaluate(ablate);
    console.log('scene and reflection pass (ms) with each part hidden:');
    for (const [k, v] of Object.entries(a)) console.log(`${v.scene.toFixed(0).padStart(6)} ${v.reflection.toFixed(0).padStart(6)}  ${k}${k === 'all' ? '' : `  (saves ${v.savesScene.toFixed(0)} + ${v.savesReflection.toFixed(0)})`}`);
    fs.writeFileSync(path.join(o.out, `${o.label ? `${o.label}-` : ''}${size.name}-ablate.json`), JSON.stringify(a, null, 1));
  }
  if (o.breakdown) {
    const b = await page.evaluate(breakdown);
    fs.writeFileSync(path.join(o.out, `${o.label ? `${o.label}-` : ''}${size.name}-breakdown.json`), JSON.stringify(b, null, 1));
    const t = await page.evaluate(() => window.__breakdownTris);
    fs.writeFileSync(path.join(o.out, `${o.label ? `${o.label}-` : ''}${size.name}-breakdown-tris.json`), JSON.stringify(t, null, 1));
    console.log('draw calls and triangles by pass and owner (one frame):');
    for (const [k, v] of Object.entries(b)) console.log(`${String(v).padStart(5)} ${String(t[k]).padStart(8)}  ${k}`);
  }

  let restart = null;
  if (o.restart) {
    // A wipeout's restart: View.reset plus the first frames of the new run, three times.
    restart = [];
    for (let r = 0; r < 3; r++) {
      const t = await page.evaluate(() => {
        const H = window.__bench;
        const t0 = H.realNow();
        window.battlebike.palette.restart();
        const t1 = H.realNow();
        const f = H.step(3);
        // JavaScript, and the whole frame with the GPU's work (the first frame builds and uploads the new run's models).
        return { reset: t1 - t0, first: f[0].js, firstWhole: f[0].whole, second: f[1].js, secondWhole: f[1].whole, third: f[2].js, thirdWhole: f[2].whole };
      });
      restart.push(t);
      await step(60);
    }
  }

  const rep = {
    targets,
    label: o.label, size: size.name, url: q, frames: measured.length, from: measureFrom + 1,
    drawCalls: median(measured.map((f) => f.calls)),
    drawCallsRange: [Math.min(...measured.map((f) => f.calls)), Math.max(...measured.map((f) => f.calls))],
    triangles: median(measured.map((f) => f.tris)),
    instancedCalls: median(measured.map((f) => f.instanced)),
    programsUsed: median(measured.map((f) => f.programsUsed)),
    programsAlive: measured[measured.length - 1].programs,
    textures: measured[measured.length - 1].textures,
    buffers: measured[measured.length - 1].buffers,
    framebuffersAlive: measured[measured.length - 1].framebuffers,
    framebuffersUsed: median(measured.map((f) => f.fbsUsed)),
    framebufferSwitches: median(measured.map((f) => f.fbSwitch)),
    jsFrameMedian: median(measured.map((f) => f.js)),
    jsFrameMean: mean(measured.map((f) => f.js)),
    jsFrameP95: [...measured.map((f) => f.js)].sort((a, b) => a - b)[Math.floor(measured.length * 0.95)],
    jsFrameP99: [...measured.map((f) => f.js)].sort((a, b) => a - b)[Math.min(measured.length - 1, Math.floor(measured.length * 0.99))],
    renderMedian: median(measured.map((f) => f.render)),
    wholeFrameMedian: median(measured.map((f) => f.whole)),
    // Hitches: frames whose JavaScript alone took over 50 ms (the first frame, which builds and compiles
    // everything in view behind the loading screen, aside), from the first frame on, warm-up included.
    jsOver50: frames.filter((f) => f.frame > 1 && f.js > 50).length,
    jsOver100: frames.filter((f) => f.frame > 1 && f.js > 100).length,
    jsWorst: Math.max(...frames.filter((f) => f.frame > 1).map((f) => f.js)),
    problems,
  };
  if (o.grove) rep.grove = {
    ...await page.evaluate(() => window.__bench.grove),
    stateHash: require('node:crypto').createHash('sha256').update(await page.evaluate(() => JSON.stringify(window.battlebike.state))).digest('hex'),
    samples: measured.map(f => f.trees),
  };
  // The pause screen's riders, built in the background of play (src/render/pauseScene.ts), must never cost a long frame
  // (Ed, 2026-12-15, question 657): the frames in which they took over 1 ms, the worst, and a problem when one passes 25 ms.
  if (o.hitches) {
    const ms = frames.map((f) => +((/pause riders \(background\) (\d+)ms/.exec(f.what || '') || [])[1] || 0)).filter((x) => x > 0);
    rep.pauseRiders = { frames: ms.length, worstMs: ms.length ? Math.max(...ms) : 0, totalMs: ms.reduce((n, x) => n + x, 0) };
    if (rep.pauseRiders.worstMs > 25) problems.push(`pause riders (background) took ${rep.pauseRiders.worstMs} ms in one frame of play (25 at most)`);
  }
  // (the riders' bodies sculpted in play: how long their longest step, their fitting onto a rider and the bike's re-merge took)
  rep.gameBodies = await page.evaluate(() => ({ ...(window.battlebike.gameBodies || {}) }));
  rep.catalogue = await page.evaluate(() => window.battlebike.catalogue || null);
  // Shader programs linked in play (Ed's laptop, issue #494: whole programs were still being linked while riding): every
  // program the game's renderer made after the warm frames, with what draws with it. None should be: a problem each.
  {
    const links = await page.evaluate(() => (window.battlebike.perf.links ? window.battlebike.perf.links().map((l) => ({ ...l })) : []));
    const late = links.filter((l) => l.frame > o.warm && (!pauseAt || l.frame <= pauseAt.frame));
    rep.programsLinked = { atLoad: links.length - late.length, inPlay: late.length, list: late.map((l) => ({ frame: l.frame, type: l.type, name: l.name, uses: l.uses, key: l.key })) };
    // (and those linked before but first used in play: three waits for a program's link at its first use, so a program
    // compiled aside at load and first drawn in play stalls there: 61 ms once on the Intel chip, REPORT 5)
    const used = links.filter((l) => l.usedFrame > o.warm && l.frame <= o.warm && (!pauseAt || l.usedFrame <= pauseAt.frame));
    rep.programsLinked.unusedAtEnd = links.filter((l) => l.usedAt < 0).length;
    rep.programsLinked.firstUsedInPlay = used.map((l) => ({ frame: l.usedFrame, type: l.type, name: l.name, uses: l.uses }));
    if (used.length) problems.push(`${used.length} shader programs first used in play (after frame ${o.warm}): ${[...new Set(used.map((l) => `${l.type.replace('Material', '')}${l.name ? ` ${l.name}` : ''}${l.uses ? ` (${l.uses})` : ''}`))].join('; ')}`);
    if (late.length) problems.push(`${late.length} shader programs linked in play (after frame ${o.warm}): ${[...new Set(late.map((l) => `${l.type.replace('Material', '')}${l.name ? ` ${l.name}` : ''}${l.uses ? ` (${l.uses})` : ''}`))].join('; ')}`);
  }
  if (pauseAt) {
    const after = await page.evaluate(() => { const b = window.battlebike; return { game: b.renderer.info.programs.length, pause: b.pauseScene ? b.pauseScene.programCount : 0, ride: b.pauseScene ? b.pauseScene.rideState : null }; });
    const paused = frames.slice(pauseAt.frame);
    const js = paused.map((f) => f.js);
    rep.pauseOpened = {
      warm: pauseAt.before.warm,
      firstFrameMs: +js[0].toFixed(1),
      worstFrameMs: +Math.max(...js).toFixed(1),
      framesOver33: js.filter((x) => x > 33).length,
      programsLinked: { game: after.game - pauseAt.before.game, pause: after.pause - pauseAt.before.pause },
      ridersIn: !!(after.ride && after.ride.ready),
    };
    // (the frame budget only means something on a clock that moves: --real-budgets)
    if (o.realBudgets && rep.pauseOpened.framesOver33) problems.push(`opening the pause screen: ${rep.pauseOpened.framesOver33} frames over 33 ms of JavaScript, the worst ${rep.pauseOpened.worstFrameMs} ms`);
    const linked = rep.pauseOpened.programsLinked;
    if (linked.game + linked.pause > 0) problems.push(`opening the pause screen linked ${linked.game + linked.pause} shader programs (${linked.game} in the game's context, ${linked.pause} in its own): the warm-up should have`);
  }
  // What the slower frames were doing (--hitches): every measured frame whose JavaScript took over half as long again as
  // the median, its notes added up by kind (how many such frames each kind was in, and the ms it noted there). The p95 and
  // p99 are what keep a ride off 60 when the median fits (Ed's laptop, issue #494).
  if (o.hitches) {
    const js = measured.map((f) => f.js).sort((a, b) => a - b);
    const q = (p) => (js.length ? js[Math.min(js.length - 1, Math.floor(js.length * p))] : 0);
    const over = q(0.5) * 1.5;
    const slow = measured.filter((f) => f.js > over);
    const kinds = {};
    for (const f of slow) {
      for (const part of (f.what || '(nothing noted)').split(', ')) {
        const m = /^(?:(\d+)× )?(.*?)(?: (\d+)ms)?$/.exec(part);
        if (!m || !m[2]) continue;
        const k = m[2].replace(/^\+\d+ /, '+N ').replace(/ ?\(.*$/, '').replace(/: .*$/, '');
        const a = (kinds[k] ||= { frames: 0, ms: 0, worst: 0 });
        a.frames++;
        a.ms += +(m[3] || 0);
        a.worst = Math.max(a.worst, +(m[3] || 0));
      }
    }
    rep.slowFrames = { median: +q(0.5).toFixed(1), p95: +q(0.95).toFixed(1), p99: +q(0.99).toFixed(1), over: +over.toFixed(1), frames: slow.length, ms: Math.round(slow.reduce((n, f) => n + f.js, 0)), kinds: Object.fromEntries(Object.entries(kinds).sort((x, y) => y[1].ms - x[1].ms || y[1].frames - x[1].frames)) };
  }
  if (o.hitches) rep.hitches = frames.filter((f) => f.frame > 1 && f.js > 50).map((f) => ({ frame: f.frame, js: +f.js.toFixed(1), dist: f.dist, score: f.score, what: f.what || '' }));
  if (profile) {
    const maps = {};
    for (const f of fs.readdirSync(path.join(dist, 'assets'))) if (f.endsWith('.js.map')) maps[f.replace(/\.map$/, '')] = loadMap(path.join(dist, 'assets', f));
    const { cats, files, fns } = attribute(profile, maps);
    rep.profileTopFunctions = Object.fromEntries(Object.entries(fns).sort((a, b) => b[1] - a[1]).slice(0, 30).map(([k, v]) => [k, +(v / measured.length).toFixed(2)]));
    const per = (x) => +(x / measured.length).toFixed(2);
    rep.profileMsPerFrame = Object.fromEntries(Object.entries(cats).sort((a, b) => b[1] - a[1]).map(([k, v]) => [k, per(v)]));
    rep.profileTopFiles = Object.fromEntries(Object.entries(files).sort((a, b) => b[1] - a[1]).slice(0, 25).map(([k, v]) => [k, per(v)]));
    if (!Object.keys(maps).length) rep.profileNote = 'no source maps in the build: everything is "other JavaScript"';
  }
  if (allocProfile) {
    const maps = {};
    for (const f of fs.readdirSync(path.join(dist, 'assets'))) if (f.endsWith('.js.map')) maps[f.replace(/\.map$/, '')] = loadMap(path.join(dist, 'assets', f));
    // Each sampled allocation, put down to the source file and function that made it.
    const files = {};
    const fns = {};
    const walk = (n) => {
      const f = n.callFrame;
      if (n.selfSize) {
        let key = f.url ? f.url.split('/').pop() : '(native)';
        const base = f.url ? f.url.split('/').pop().split('?')[0] : '';
        const map = maps[base];
        const src = map ? sourceAt(map, f.lineNumber, f.columnNumber) : null;
        if (src) key = src.replace(/^.*?(src\/|node_modules\/)/, '$1');
        files[key] = (files[key] || 0) + n.selfSize;
        // The function by where it starts in the source (the built code's names are minified).
        const at = map ? sourceLineAt(map, f.lineNumber, f.columnNumber) : null;
        const fk = at ? `${at} ${f.functionName || ''}` : `${key} ${f.functionName || '(anonymous)'}`;
        fns[fk] = (fns[fk] || 0) + n.selfSize;
      }
      for (const c of n.children || []) walk(c);
    };
    walk(allocProfile.head);
    // Who calls the biggest allocators (three levels up), to find where the garbage really comes from.
    const callers = {};
    const up = (n, chain) => {
      const f = n.callFrame;
      const base = f.url ? f.url.split('/').pop().split('?')[0] : '';
      const at = maps[base] ? sourceLineAt(maps[base], f.lineNumber, f.columnNumber) : f.functionName || '(native)';
      const here = [...chain, at].slice(-4);
      if (n.selfSize) { const k = here.join(' < ').replace(/node_modules\/three\/build\//g, ''); callers[k] = (callers[k] || 0) + n.selfSize; }
      for (const c of n.children || []) up(c, here);
    };
    up(allocProfile.head, []);
    const per = (x) => +(x / 1024 / measured.length).toFixed(1);
    const total = Object.values(files).reduce((a, b) => a + b, 0);
    rep.allocKbPerFrame = per(total);
    rep.allocTopFiles = Object.fromEntries(Object.entries(files).sort((a, b) => b[1] - a[1]).slice(0, 15).map(([k, v]) => [k, per(v)]));
    rep.allocTopFunctions = Object.fromEntries(Object.entries(fns).sort((a, b) => b[1] - a[1]).slice(0, 25).map(([k, v]) => [k, per(v)]));
    rep.allocTopStacks = Object.fromEntries(Object.entries(callers).sort((a, b) => b[1] - a[1]).slice(0, 15).map(([k, v]) => [k, per(v)]));
  }
  if (o.auto) {
    // Every change of quality or resolution, and the frame it happened on.
    rep.qualitySteps = [];
    let last = null;
    for (const f of frames) {
      const k = `${f.quality}@${f.ratio}`;
      if (k !== last) rep.qualitySteps.push({ frame: f.frame, quality: f.quality, pixelRatio: f.ratio });
      last = k;
    }
  }
  if (o.cruise) rep.cruise = frames.filter((f) => f.cruise).map((f) => `f${f.frame}: ${f.cruise}`);
  if (passTimes) rep.passMs = Object.fromEntries(Object.entries(passTimes).map(([k, v]) => [k, +median(v).toFixed(1)]));
  if (restart) rep.restart = restart;
  const json = path.join(o.out, `${o.label ? `${o.label}-` : ''}${size.name}.json`);
  fs.writeFileSync(json, JSON.stringify({ report: rep, frames }, null, 1));
  console.log(JSON.stringify(rep, null, 2));
  await browser.close();
  server.close();
}

/**
 * Wait for the game to start and the loading screen to hand over. The loading screen waits a frame
 * before the game is built, and draws the game only once it hands over; the harness holds frames
 * until they are stepped, so step until both have happened (frame 0 is then the first frame drawn).
 */
async function ready(page) {
  await page.waitForFunction(() => !!window.__bench);
  for (let i = 0; i < 3000; i++) {
    const done = await page.evaluate(() => {
      const started = !!(window.battlebike && window.battlebike.view);
      const covered = !!(window.nfLoad && window.nfLoad.showing());
      if (started && !covered) return true;
      window.__bench.step(1);
      return false;
    });
    if (done) {
      await page.evaluate(() => { window.__bench.frame = 0; });
      return;
    }
    if (i < 20) await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('the game did not start');
}

module.exports = { sizeOf, build, serve, harness, ready, instrument, breakdown, attribute, loadMap, sourceLineAt };
if (require.main === module) main().catch((e) => { console.error(e); process.exit(1); });
