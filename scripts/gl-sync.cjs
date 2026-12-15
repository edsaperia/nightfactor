#!/usr/bin/env node
/**
 * Every WebGL call that can make the CPU wait for the GPU, counted and timed frame by frame, on a real clock (no bench
 * harness, whose own one-pixel read each frame would be one of them). Made for the laptop's question (issue #494, report 4,
 * 2026-12-15): on Intel graphics the frame takes the JavaScript's time plus the GPU's, not the larger of the two, as if
 * something made the CPU wait for the GPU every frame.
 *
 *   node scripts/gl-sync.cjs [--url URL | --dist DIR] [--query "notitle&seed=3&scale=0.75"] [--size 1280x720@1]
 *                             [--settle 8] [--secs 10] [--bot] [--gpu intel] [--out DIR]
 *
 * Counted: the calls that hand data back (get*, is*, check*, read*), finish, flush, fence and query reads, and texture
 * uploads from a canvas, image or video (which can wait on the other canvas's drawing). For each: how many a frame, how
 * long they took (a call that waits on the GPU takes milliseconds, not microseconds), and where from (the first stacks).
 * Writes <out>/gl-sync.json and prints a table. Without --url it builds this checkout and serves it.
 */
'use strict';
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

function args() {
  const a = process.argv.slice(2);
  const o = { query: 'notitle&seed=3', size: '1280x720@1', settle: 8, secs: 10, bot: false, out: 'gl-sync-out' };
  for (let i = 0; i < a.length; i++) {
    const k = a[i];
    const v = () => a[++i];
    if (k === '--url') o.url = v();
    else if (k === '--dist') o.dist = v();
    else if (k === '--query') o.query = v();
    else if (k === '--size') o.size = v();
    else if (k === '--settle') o.settle = Number(v());
    else if (k === '--secs') o.secs = Number(v());
    else if (k === '--bot') o.bot = true;
    else if (k === '--gpu') o.gpu = v();
    else if (k === '--out') o.out = v();
    else throw new Error(`unknown option ${k}`);
  }
  return o;
}

/** Runs in the page before anything else. */
function wrapGL() {
  const SYNC = [
    'getError', 'getParameter', 'getProgramParameter', 'getShaderParameter', 'getProgramInfoLog', 'getShaderInfoLog',
    'getActiveUniform', 'getActiveAttrib', 'getUniformLocation', 'getAttribLocation', 'getUniform', 'getVertexAttrib',
    'getTexParameter', 'getBufferParameter', 'getRenderbufferParameter', 'getFramebufferAttachmentParameter',
    'getContextAttributes', 'getSupportedExtensions', 'getExtension', 'getShaderPrecisionFormat', 'isContextLost',
    'checkFramebufferStatus', 'readPixels', 'finish', 'flush', 'fenceSync', 'clientWaitSync', 'getSyncParameter',
    'getQueryParameter', 'getQuery', 'getBufferSubData', 'getInternalformatParameter', 'getIndexedParameter',
    'getUniformBlockIndex', 'getActiveUniforms', 'getUniformIndices', 'getFragDataLocation', 'getTransformFeedbackVarying',
    'isProgram', 'isShader', 'isTexture', 'isBuffer', 'isFramebuffer', 'isRenderbuffer', 'isEnabled',
  ];
  const UPLOAD = ['texImage2D', 'texSubImage2D', 'texImage3D', 'texSubImage3D'];
  const S = (window.__gl = { frame: { counts: {}, ms: {} }, frames: [], stacks: {}, recording: false });
  const now = () => performance.now();
  const note = (name, ms) => {
    if (!S.recording) return;
    S.frame.counts[name] = (S.frame.counts[name] || 0) + 1;
    S.frame.ms[name] = (S.frame.ms[name] || 0) + ms;
    const list = (S.stacks[name] ||= {});
    if (Object.keys(list).length < 4) {
      const st = (new Error().stack || '').split('\n').slice(3, 9).map((l) => l.trim()).join(' < ');
      list[st] = (list[st] || 0) + 1;
    } else {
      const st = (new Error().stack || '').split('\n').slice(3, 9).map((l) => l.trim()).join(' < ');
      if (list[st] !== undefined) list[st]++;
    }
  };
  const isPicture = (x) => x && typeof x === 'object' && !(ArrayBuffer.isView(x)) && (
    (typeof HTMLCanvasElement !== 'undefined' && x instanceof HTMLCanvasElement) || (typeof OffscreenCanvas !== 'undefined' && x instanceof OffscreenCanvas) ||
    (typeof HTMLImageElement !== 'undefined' && x instanceof HTMLImageElement) || (typeof ImageBitmap !== 'undefined' && x instanceof ImageBitmap) ||
    (typeof HTMLVideoElement !== 'undefined' && x instanceof HTMLVideoElement) || (typeof ImageData !== 'undefined' && x instanceof ImageData));
  for (const C of [window.WebGLRenderingContext, window.WebGL2RenderingContext]) {
    if (!C) continue;
    for (const name of SYNC) {
      const f = C.prototype[name];
      if (typeof f !== 'function') continue;
      C.prototype[name] = function (...a) {
        const t0 = now();
        const r = f.apply(this, a);
        note(name, now() - t0);
        return r;
      };
    }
    for (const name of UPLOAD) {
      const f = C.prototype[name];
      if (typeof f !== 'function') continue;
      C.prototype[name] = function (...a) {
        const t0 = now();
        const r = f.apply(this, a);
        const src = a[a.length - 1];
        const what = isPicture(src) ? `${name}(${src.constructor.name})` : `${name}(data)`;
        note(what, now() - t0);
        return r;
      };
    }
  }
  // Frames: each animation frame's callbacks, timed, and the calls made in them.
  const raf = window.requestAnimationFrame.bind(window);
  let pending = [];
  let scheduled = false;
  let last = 0;
  let botFrame = 0;
  const run = (t) => {
    scheduled = false;
    const cbs = pending;
    pending = [];
    const gap = last ? t - last : 0;
    last = t;
    const t0 = now();
    if (window.__glBot && window.battlebike && window.battlebike.input) {
      botFrame++;
      if (botFrame % 90 === 45) window.battlebike.input.push({ type: 'shift', delta: 1, side: 0 });
      else if (botFrame % 37 === 0) window.battlebike.input.push({ type: 'lane', dir: botFrame % 74 ? 1 : -1 });
    }
    for (const cb of cbs) {
      try {
        cb(t);
      } catch (e) {
        setTimeout(() => { throw e; });
      }
    }
    const js = now() - t0;
    if (S.recording) {
      S.frames.push({ gap, js, counts: S.frame.counts, ms: S.frame.ms });
    }
    S.frame = { counts: {}, ms: {} };
  };
  window.requestAnimationFrame = (cb) => {
    pending.push(cb);
    if (!scheduled) {
      scheduled = true;
      raf(run);
    }
    return pending.length;
  };
}

async function main() {
  const o = args();
  let server = null;
  let base = o.url;
  if (!base) {
    const { build, serve } = require('./bench.cjs');
    const dist = path.resolve(o.dist || build());
    server = await serve(dist);
    base = `http://127.0.0.1:${server.address().port}/index.html`;
  }
  const m = /^(\d+)x(\d+)(?:@(\d+(?:\.\d+)?))?$/.exec(o.size);
  const size = { width: +m[1], height: +m[2], scale: +(m[3] || 1) };
  // (--gpu: a window on the machine's own graphics, as the laptop measures; else headless on SwiftShader)
  const launch = o.gpu ? { headless: false } : { args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] };
  const browser = await chromium.launch(launch);
  const context = await browser.newContext({ viewport: { width: size.width, height: size.height }, deviceScaleFactor: size.scale });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.addInitScript(wrapGL);
  if (o.bot) await page.addInitScript(() => { window.__glBot = true; });
  const url = `${base}${base.includes('?') ? '&' : '?'}${o.query}`;
  await page.goto(url);
  await page.waitForFunction(() => !!(window.battlebike && window.battlebike.view), null, { timeout: 180000 });
  await page.waitForFunction(() => !(window.nfLoad && window.nfLoad.showing()), null, { timeout: 180000 });
  await page.waitForTimeout(o.settle * 1000);
  await page.evaluate(() => { window.__gl.recording = true; window.__gl.frames = []; window.__gl.stacks = {}; });
  await page.waitForTimeout(o.secs * 1000);
  const S = await page.evaluate(() => { window.__gl.recording = false; return { frames: window.__gl.frames, stacks: window.__gl.stacks, ratio: window.battlebike.view.renderer.getPixelRatio(), quality: window.battlebike.look.quality }; });
  const n = S.frames.length;
  const names = new Set();
  for (const f of S.frames) for (const k of Object.keys(f.counts)) names.add(k);
  const rows = [...names].map((k) => {
    const counts = S.frames.map((f) => f.counts[k] || 0);
    const ms = S.frames.map((f) => f.ms[k] || 0);
    const inFrames = counts.filter((c) => c > 0).length;
    const sorted = [...ms].sort((a, b) => a - b);
    return { call: k, perFrame: +(counts.reduce((a, b) => a + b, 0) / n).toFixed(2), framesWithIt: inFrames, msPerFrame: +(ms.reduce((a, b) => a + b, 0) / n).toFixed(3), worstMs: +sorted[sorted.length - 1].toFixed(2) };
  }).sort((a, b) => b.msPerFrame - a.msPerFrame || b.perFrame - a.perFrame);
  const med = (xs) => { const s = [...xs].sort((a, b) => a - b); return s[Math.floor(s.length / 2)] || 0; };
  const report = {
    url, size: o.size, ratio: S.ratio, quality: S.quality, frames: n, gapMedian: +med(S.frames.map((f) => f.gap)).toFixed(2), jsMedian: +med(S.frames.map((f) => f.js)).toFixed(2),
    calls: rows, stacks: S.stacks, errors,
  };
  fs.mkdirSync(o.out, { recursive: true });
  fs.writeFileSync(path.join(o.out, 'gl-sync.json'), JSON.stringify(report, null, 1));
  console.log(`${url}\n${n} frames, gap median ${report.gapMedian} ms, JS median ${report.jsMedian} ms, ratio ${S.ratio}, quality ${S.quality}`);
  console.log('call'.padEnd(44), 'per frame', 'in frames', 'ms/frame', 'worst ms');
  for (const r of rows) console.log(r.call.padEnd(44), String(r.perFrame).padStart(9), String(r.framesWithIt).padStart(9), String(r.msPerFrame).padStart(8), String(r.worstMs).padStart(8));
  await browser.close();
  if (server) server.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
