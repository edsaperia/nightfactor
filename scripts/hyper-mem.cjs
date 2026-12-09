#!/usr/bin/env node
/**
 * Memory over a long ride in real time, sound on (Ed's iPhone crash in hyperspace, 2026-12-08).
 *
 * Unlike soak.cjs (a fixed clock, no sound), this runs the built game on the real clock with the sound unlocked, so the
 * music drawn ahead renders bar after bar as it would on a phone. Every `--every` seconds it forces a garbage collection
 * and samples: the JavaScript heap, three.js's live geometries and textures, shader programs, live WebGL buffers,
 * textures and framebuffers, and the Web Audio objects still alive (OfflineAudioContexts and rendered AudioBuffers,
 * counted with a FinalizationRegistry) against those made. `--safe` takes the obstacles within a few metres away each
 * frame, so the ride never wipes out and stays in hyperspace.
 *
 *   node scripts/hyper-mem.cjs [--seconds 240] [--size 402x714] [--dpr 1.5] [--every 10] [--dist dist]
 *        [--query "seed=54178&score=1073741824&quality=3"] [--safe] [--out DIR]
 *
 * Writes mem.json (every sample) and prints a line per sample. SwiftShader: the counts are exact, the timings are not a phone's.
 */
'use strict';
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const { serve } = require('./bench.cjs');

function args() {
  const a = process.argv.slice(2);
  const o = { seconds: 240, size: '402x714', dpr: 1.5, every: 10, dist: 'dist', query: 'seed=54178&score=1073741824&quality=3', safe: false, out: null };
  for (let i = 0; i < a.length; i++) {
    const k = a[i];
    const v = () => a[++i];
    if (k === '--seconds') o.seconds = Number(v());
    else if (k === '--size') o.size = v();
    else if (k === '--dpr') o.dpr = Number(v());
    else if (k === '--every') o.every = Number(v());
    else if (k === '--dist') o.dist = v();
    else if (k === '--query') o.query = v();
    else if (k === '--safe') o.safe = true;
    else if (k === '--out') o.out = v();
    else throw new Error(`unknown option ${k}`);
  }
  return o;
}

/** In the page, before anything: counters round WebGL and Web Audio. */
function counters() {
  const C = (window.__mem = { made: {}, live: {}, gl: { buffers: 0, textures: 0, framebuffers: 0, renderbuffers: 0 } });
  const reg = new FinalizationRegistry((k) => C.live[k]--);
  const track = (k, obj) => {
    C.made[k] = (C.made[k] || 0) + 1;
    C.live[k] = (C.live[k] || 0) + 1;
    reg.register(obj, k);
    return obj;
  };
  const Off = window.OfflineAudioContext;
  if (Off) {
    window.OfflineAudioContext = function (...a) {
      const oc = new Off(...a);
      track('offlineContexts', oc);
      const sr = oc.startRendering.bind(oc);
      oc.startRendering = () => sr().then((b) => { track(b.numberOfChannels === 4 ? 'barBuffers' : 'renderedBuffers', b); C.made.renderedBytes = (C.made.renderedBytes || 0) + b.length * b.numberOfChannels * 4; return b; });
      return oc;
    };
    window.OfflineAudioContext.prototype = Off.prototype;
  }
  const Ctx = window.AudioContext;
  if (Ctx) {
    window.AudioContext = function (...a) { return track('audioContexts', new Ctx(...a)); };
    window.AudioContext.prototype = Ctx.prototype;
    const cb = BaseAudioContext.prototype.createBuffer;
    BaseAudioContext.prototype.createBuffer = function (...a) { return track('createdBuffers', cb.apply(this, a)); };
    const bs = BaseAudioContext.prototype.createBufferSource;
    BaseAudioContext.prototype.createBufferSource = function (...a) { return track('bufferSources', bs.apply(this, a)); };
  }
  // bytes held in WebGL buffers (bufferData sizes, freed on deleteBuffer)
  const sizes = new WeakMap();
  const bound = new WeakMap();
  C.gl.bufferMb = 0;
  for (const P of [WebGLRenderingContext.prototype, window.WebGL2RenderingContext && WebGL2RenderingContext.prototype].filter(Boolean)) {
    const bb = P.bindBuffer, bd = P.bufferData, db = P.deleteBuffer;
    P.bindBuffer = function (t, b) { let m = bound.get(this); if (!m) bound.set(this, (m = {})); m[t] = b; return bb.call(this, t, b); };
    P.bufferData = function (t, d, ...a) {
      const b = bound.get(this) && bound.get(this)[t];
      const n = typeof d === 'number' ? d : d ? d.byteLength : 0;
      if (b) { C.gl.bufferMb += (n - (sizes.get(b) || 0)) / 1048576; sizes.set(b, n); }
      return bd.call(this, t, d, ...a);
    };
    P.deleteBuffer = function (b) { if (b && sizes.has(b)) { C.gl.bufferMb -= sizes.get(b) / 1048576; sizes.delete(b); } return db.call(this, b); };
  }
  // bytes held in textures and renderbuffers (an estimate from their sizes and formats; mipmaps counted as a third more)
  const bpp = { 0x881A: 8, 0x8D62: 2, 0x8058: 4, 0x8051: 3, 0x8814: 16, 0x8815: 12, 0x822E: 4, 0x822D: 2, 0x8229: 1, 0x822B: 2, 0x88F0: 4, 0x81A6: 4, 0x8CAC: 4, 0x81A5: 3, 0x8C3A: 4, 0x8C43: 4, 0x1908: 4, 0x1907: 3, 0x1906: 1, 0x1909: 1, 0x190A: 2, 0x8CAD: 8, 0x8C41: 3 };
  const texSize = new WeakMap(), boundTex = new WeakMap(), rbSize = new WeakMap(), boundRb = new WeakMap();
  C.gl.textureMb = 0;
  C.gl.renderbufferMb = 0;
  const setTex = (gl, target, n) => {
    const t = boundTex.get(gl) && boundTex.get(gl)[target === 0x8513 || (target >= 0x8515 && target <= 0x851A) ? 0x8513 : target];
    if (!t) return;
    const key = target >= 0x8515 && target <= 0x851A ? target : 'all';
    let m = texSize.get(t); if (!m) texSize.set(t, (m = {}));
    C.gl.textureMb += (n - (m[key] || 0)) / 1048576;
    m[key] = n;
  };
  for (const P of [WebGLRenderingContext.prototype, window.WebGL2RenderingContext && WebGL2RenderingContext.prototype].filter(Boolean)) {
    const bt = P.bindTexture, dt = P.deleteTexture, ti = P.texImage2D, ts = P.texStorage2D, br = P.bindRenderbuffer, rs = P.renderbufferStorage, rsm = P.renderbufferStorageMultisample, dr = P.deleteRenderbuffer;
    P.bindTexture = function (t, x) { let m = boundTex.get(this); if (!m) boundTex.set(this, (m = {})); m[t] = x; return bt.call(this, t, x); };
    P.deleteTexture = function (x) { const m = x && texSize.get(x); if (m) { for (const v of Object.values(m)) C.gl.textureMb -= v / 1048576; texSize.delete(x); } return dt.call(this, x); };
    P.texImage2D = function (target, level, ifmt, ...a) {
      if (level === 0) {
        let w, h;
        if (a.length >= 6) { w = a[0]; h = a[1]; } else { const src = a[a.length - 1]; w = src && (src.videoWidth || src.naturalWidth || src.width); h = src && (src.videoHeight || src.naturalHeight || src.height); }
        if (w && h) setTex(this, target, w * h * (bpp[ifmt] || 4));
      }
      return ti.call(this, target, level, ifmt, ...a);
    };
    if (ts) P.texStorage2D = function (target, levels, ifmt, w, h) { setTex(this, target, w * h * (bpp[ifmt] || 4) * (levels > 1 ? 4 / 3 : 1)); return ts.call(this, target, levels, ifmt, w, h); };
    P.bindRenderbuffer = function (t, x) { boundRb.set(this, x); return br.call(this, t, x); };
    const setRb = (gl, n) => { const r = boundRb.get(gl); if (!r) return; C.gl.renderbufferMb += (n - (rbSize.get(r) || 0)) / 1048576; rbSize.set(r, n); };
    P.renderbufferStorage = function (t, f, w, h) { setRb(this, w * h * (bpp[f] || 4)); return rs.call(this, t, f, w, h); };
    if (rsm) P.renderbufferStorageMultisample = function (t, smp, f, w, h) { setRb(this, w * h * (bpp[f] || 4) * Math.max(1, smp)); return rsm.call(this, t, smp, f, w, h); };
    P.deleteRenderbuffer = function (x) { if (x && rbSize.has(x)) { C.gl.renderbufferMb -= rbSize.get(x) / 1048576; rbSize.delete(x); } return dr.call(this, x); };
  }
  for (const P of [WebGLRenderingContext.prototype, window.WebGL2RenderingContext && WebGL2RenderingContext.prototype].filter(Boolean)) {
    for (const [mk, del, k] of [['createBuffer', 'deleteBuffer', 'buffers'], ['createTexture', 'deleteTexture', 'textures'], ['createFramebuffer', 'deleteFramebuffer', 'framebuffers'], ['createRenderbuffer', 'deleteRenderbuffer', 'renderbuffers']]) {
      const m = P[mk], d = P[del];
      P[mk] = function (...a) { C.gl[k]++; return m.apply(this, a); };
      P[del] = function (x, ...a) { if (x) C.gl[k]--; return d.call(this, x, ...a); };
    }
  }
}

function sample() {
  const bb = window.battlebike;
  const r = bb.view.renderer;
  const m = bb.musicStatus && bb.musicStatus();
  return {
    dist: Math.round(bb.state.dist), score: bb.state.score, alive: bb.state.alive, hyper: !!bb.view.hyperspace.here,
    geometries: r.info.memory.geometries, textures: r.info.memory.textures, programs: (r.info.programs || []).length,
    gl: { ...window.__mem.gl }, made: { ...window.__mem.made }, live: { ...window.__mem.live },
    pool: [...bb.view.bikePool.values()].reduce((n, l) => n + l.length, 0), bars: m && m.drawnAhead ? m.drawnAhead.rendered : null, quality: bb.look.quality, ratio: r.getPixelRatio(),
  };
}

async function main() {
  const o = args();
  const [w, h] = o.size.split('x').map(Number);
  const server = await serve(path.resolve(o.dist));
  const browser = await chromium.launch({
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist',
      '--enable-precise-memory-info', '--js-flags=--expose-gc', '--autoplay-policy=no-user-gesture-required'],
  });
  const context = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: o.dpr, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  const problems = [];
  page.on('pageerror', (e) => problems.push(String(e)));
  await page.addInitScript(counters);
  await page.goto(`http://127.0.0.1:${server.address().port}/index.html?${o.query}`);
  await page.waitForFunction(() => window.battlebike && window.battlebike.state, null, { timeout: 120000 });
  await page.waitForTimeout(3000);
  await page.mouse.click(w / 2, h / 2);
  if (o.safe) {
    await page.evaluate(() => {
      const bb = window.battlebike;
      const clear = () => {
        const s = bb.state;
        for (let i = s.obstacles.length - 1; i >= 0; i--) if (s.obstacles[i].d - s.dist < 20 + s.speed * 0.4 && s.obstacles[i].d - s.dist > -2) s.obstacles.splice(i, 1);
        requestAnimationFrame(clear);
      };
      requestAnimationFrame(clear);
    });
  }
  const client = await context.newCDPSession(page);
  const samples = [];
  const t0 = Date.now();
  while ((Date.now() - t0) / 1000 < o.seconds) {
    await page.waitForTimeout(o.every * 1000);
    await client.send('HeapProfiler.collectGarbage');
    await page.waitForTimeout(200); // finalizers
    const heap = (await client.send('Runtime.getHeapUsage')).usedSize;
    const s = { t: Math.round((Date.now() - t0) / 1000), heapMb: +(heap / 1048576).toFixed(1), ...(await page.evaluate(sample)) };
    samples.push(s);
    console.log(`${s.t}s ${s.dist}m on ${s.score}${s.hyper ? ' HYPER' : ''}${s.alive ? '' : ' (wipeout)'} q${s.quality}@${s.ratio} heap ${s.heapMb}MB geo ${s.geometries} tex ${s.textures} prog ${s.programs} pool ${s.pool} gl buf ${s.gl.buffers} (${s.gl.bufferMb.toFixed(1)} MB) tex ${s.gl.textures} (${s.gl.textureMb.toFixed(1)} MB) rb ${s.gl.renderbufferMb.toFixed(1)} MB fb ${s.gl.framebuffers} | offline ctx ${s.live.offlineContexts ?? 0}/${s.made.offlineContexts ?? 0} bars ${s.live.barBuffers ?? 0}/${s.made.barBuffers ?? 0} other ${s.live.renderedBuffers ?? 0}/${s.made.renderedBuffers ?? 0} (${((s.made.renderedBytes ?? 0) / 1048576).toFixed(0)} MB made) created ${s.live.createdBuffers ?? 0}/${s.made.createdBuffers ?? 0} sources ${s.live.bufferSources ?? 0}/${s.made.bufferSources ?? 0}`);
  }
  if (o.out) {
    fs.mkdirSync(o.out, { recursive: true });
    fs.writeFileSync(path.join(o.out, 'mem.json'), JSON.stringify({ query: o.query, size: o.size, dpr: o.dpr, safe: o.safe, samples, problems }));
  }
  if (problems.length) console.log('problems:', problems.slice(0, 5));
  await browser.close();
  server.close();
}

module.exports = { counters };

if (require.main === module) main().catch((e) => { console.error(e); process.exit(1); });
