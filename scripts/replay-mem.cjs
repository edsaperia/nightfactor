#!/usr/bin/env node
/**
 * A player's run replayed, drawn from start to end, with the graphics memory logged along the way (Ed's iPhone
 * deaths of 2026-12-08/09, caught by the crash report: textures at 323 and 395 after a fall from a huge peak).
 *
 * Runs the built game on the bench's deterministic harness (scripts/bench.cjs) at 10 frames a second (0.1 s of game
 * time a frame), with `?replay=CODE` and the whole run played on screen (`replaylead` its length), loaded as an iPhone
 * loads (`&nodraw`). Every `--every` frames it records the distance, number, three.js's live geometries and
 * textures, shader programs, WebGL buffer and texture bytes (scripts/hyper-mem.cjs's counters), and with `--who`
 * the live textures grouped by where they were made (the biggest first; a non-minified build reads best: `npx vite build --minify false
 * --outDir DIR`, then `--dist DIR`).
 *
 * `--ride "seed=87757&score=387420489"` instead of a code rides from that address with soak.cjs's rider (a run whose
 * replay code was cut short), for `--frames` frames.
 *
 * `--fail-over geometries=1500,bufferMb=30` makes it a soak that fails (exit 1) when a sample passes a limit
 * after the first `--settle` seconds (default 30: the first bikes and models are being built), or when the last
 * third of the ride holds more than `--growth` (default 1.25) times the middle third's peak of any of them (a
 * steady climb, not a plateau). Keys: geometries, textures, bufferMb, textureMb, shapes (the scene's shapes).
 *
 *   node scripts/replay-mem.cjs CODE-OR-FILE|--ride ADDRESS [--frames 2000] [--hold] [--every 50] [--size 402x714@1.5] [--dist dist] [--query a=b] [--who] [--out DIR] [--fail-over k=v,…] [--settle 30] [--growth 1.25]
 */
'use strict';
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const { serve, harness, ready } = require('./bench.cjs');
const { counters } = require('./hyper-mem.cjs');
const { installRider } = require('./soak.cjs');

function args() {
  const a = process.argv.slice(2);
  const o = { frames: 2000, ride: null, every: 50, size: '402x714@1.5', dist: 'dist', query: '', who: false, out: null, lead: 600 };
  for (let i = 0; i < a.length; i++) {
    const k = a[i];
    const v = () => a[++i];
    if (k === '--every') o.every = Number(v());
    else if (k === '--size') o.size = v();
    else if (k === '--dist') o.dist = v();
    else if (k === '--query') o.query = v();
    else if (k === '--who') o.who = true;
    else if (k === '--out') o.out = v();
    else if (k === '--lead') o.lead = Number(v());
    else if (k === '--ride') o.ride = v();
    else if (k === '--frames') o.frames = Number(v());
    else if (k === '--hold') o.hold = true;
    else if (k === '--fail-over') o.failOver = Object.fromEntries(v().split(',').map((kv) => kv.split('=')).map(([a, b]) => [a, Number(b)]));
    else if (k === '--settle') o.settle = Number(v());
    else if (k === '--growth') o.growth = Number(v());
    else if (!o.code) o.code = k;
    else throw new Error(`unknown option ${k}`);
  }
  if (!o.code && !o.ride) throw new Error('give a replay code, or a file holding one, or --ride ADDRESS');
  return o;
}

/** In the page, before anything: each texture's birthplace, and its disposal. */
function textureBirths() {
  const born = (window.__texBorn = new Map());
  Object.defineProperty(Object.prototype, 'isTexture', {
    configurable: true,
    set(v) {
      Object.defineProperty(this, 'isTexture', { value: v, writable: true, configurable: true, enumerable: true });
      const stack = new Error().stack.split('\n').slice(3, 10).map((l) => l.trim().replace(/\(?https?:\/\/[^)]*\/assets\//, '(').replace(/^at /, '')).join(' < ');
      born.set(this, stack);
      const t = this;
      queueMicrotask(() => {
        const d = t.dispose;
        if (typeof d === 'function' && !t.__wrapped) {
          t.__wrapped = true;
          t.dispose = function () { born.delete(t); return d.call(t); };
        }
      });
    },
  });
}

function sample() {
  const bb = window.battlebike;
  const r = bb.renderer;
  return {
    dist: Math.round(bb.state.dist), score: bb.state.score, peak: bb.state.peak, hyper: !!bb.view.hyperspace.here,
    geometries: r.info.memory.geometries, textures: r.info.memory.textures, programs: (r.info.programs || []).length,
    gl: { ...window.__mem.gl },
    // the game's own estimate (src/render/gpuMemory.ts), as the crash report writes it
    est: bb.view.gpuMemory ? { ...bb.view.gpuMemory } : null,
    caches: bb.caches || '',
    inUse: (() => {
      // distinct number textures held by what is in the scene: 256x128 (holograms, labels) and 256x320 (jackets)
      const holo = new Set(), jacket = new Set();
      bb.view.sceneForChecks.traverse((o) => {
        const t = o.material && o.material.map;
        const img = t && t.image;
        if (!img || img.width !== 256) return;
        if (img.height === 128) holo.add(t);
        else if (img.height === 320) jacket.add(t);
      });
      const v = bb.view, ob = v.obstacles;
      const count = (m) => (m ? [...m.values()].reduce((n, l) => n + l.length, 0) : 0);
      return { holo: holo.size, jacket: jacket.size, obstacles: bb.state.obstacles.length, bikePool: count(v.bikePool), riderSpares: count(ob && ob.spareBikes), obstacleSpares: count(ob && ob.spare), riderKeys: ob && ob.spareBikes ? ob.spareBikes.size : 0 };
    })(),
  };
}

function who() {
  const r = window.battlebike.renderer;
  const by = {};
  for (const [t, k] of window.__texBorn) {
    // uploaded to the graphics card (three.js keeps its WebGL texture in the renderer's properties)
    const p = r.properties.get(t);
    if (!p || !p.__webglTexture) continue;
    const img = t.image;
    const bytes = img && img.width && img.height ? img.width * img.height * 4 : 0;
    const e = (by[k] ||= { n: 0, mb: 0 });
    e.n++;
    e.mb += bytes / 1048576;
  }
  return Object.entries(by).sort((a, b) => b[1].mb - a[1].mb).slice(0, 14);
}

(async () => {
  const o = args();
  const raw = !o.code ? '' : fs.existsSync(o.code) ? fs.readFileSync(o.code, 'utf8') : o.code;
  const code = raw.trim().replace(/[\s-]+/g, '-');
  const address = o.ride ? o.ride : `replay=${code}&replaylead=${o.lead}`;
  const m = /^(\d+)x(\d+)(?:@(\d+(?:\.\d+)?))?$/.exec(o.size);
  const server = await serve(path.resolve(o.dist));
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await (await browser.newContext({ viewport: { width: +m[1], height: +m[2] }, deviceScaleFactor: +(m[3] || 1) })).newPage();
  const problems = [];
  page.on('pageerror', (e) => problems.push(String(e)));
  await page.addInitScript(() => { window.__benchFps = 10; });
  await page.addInitScript(harness);
  await page.addInitScript(counters);
  if (o.who) await page.addInitScript(textureBirths);
  await page.addInitScript(() => { window.__noLoader = true; });
  // (the address, then the defaults, then --query: a later switch overrides an earlier one, e.g. --query quality=0)
  const q = new URLSearchParams(`${address}&nodraw&quality=3`);
  for (const [k, v] of new URLSearchParams(o.query)) q.set(k, v);
  await page.goto(`http://127.0.0.1:${server.address().port}/index.html?${q.toString().replace(/=(&|$)/g, '$1')}`);
  await ready(page);
  if (o.ride) await page.evaluate(installRider);
  // --hold: the rider only changes lanes, never the number (to stay on a pack, as Ed rode 3^18)
  if (o.hold) await page.evaluate(() => { const inp = window.battlebike.input; const push = inp.push.bind(inp); inp.push = (a) => (a.type === 'shift' ? 0 : push(a)); });
  const samples = [];
  let frames = 0;
  const paused = () => page.evaluate(() => getComputedStyle(document.getElementById('paused')).display !== 'none');
  for (;;) {
    await page.evaluate(([k, ride]) => {
      const H = window.__bench;
      if (!ride) return H.step(k);
      for (let i = 0; i < k; i++) { H.rider(); H.step(1); }
    }, [o.every, !!o.ride]);
    frames += o.every;
    const s = { frame: frames, ...(await page.evaluate(sample)) };
    samples.push(s);
    console.log(`${(frames / 10).toFixed(0)}s ${s.dist}m on ${s.score} peak ${s.peak}${s.hyper ? ' HYPER' : ''} geo ${s.geometries} tex ${s.textures} (${s.gl.textureMb.toFixed(1)} MB) prog ${s.programs} buf ${s.gl.bufferMb.toFixed(1)} MB${s.est ? ` (game's estimate: buf ${(s.est.buffers / 1048576).toFixed(1)}, tex ${(s.est.textures / 1048576).toFixed(1)}, targets ${(s.est.targets / 1048576).toFixed(1)} MB)` : ''} · in use: holo ${s.inUse.holo} jacket ${s.inUse.jacket} (obstacles ${s.inUse.obstacles}) · pools: bikes ${s.inUse.bikePool} riders ${s.inUse.riderSpares}/${s.inUse.riderKeys} keys, obstacle visuals ${s.inUse.obstacleSpares} · ${s.caches}`);
    if (!o.ride && (await paused())) break;
    if (o.ride && frames >= o.frames) break;
    if (frames > 20000) break;
  }
  const check = await page.evaluate(() => window.battlebike.where.split('\n').find((l) => /replay/i.test(l) && /match|differ|check/i.test(l)) || '');
  console.log('replay check:', check || '(none printed)');
  if (o.who) for (const [k, e] of await page.evaluate(who)) console.log(`${e.n} textures, ${e.mb.toFixed(1)} MB  ${k.slice(0, 500)}`);
  if (o.out) {
    fs.mkdirSync(o.out, { recursive: true });
    fs.writeFileSync(path.join(o.out, 'replay-mem.json'), JSON.stringify({ code, size: o.size, query: o.query, samples, problems }));
  }
  if (problems.length) console.log('problems:', problems.slice(0, 5));
  await browser.close();
  server.close();
  if (o.failOver) {
    const of = (x) => ({ geometries: x.geometries, textures: x.textures, bufferMb: x.gl.bufferMb, textureMb: x.gl.textureMb, shapes: Number((/scene shapes (\d+)/.exec(x.caches) || [])[1] || 0) });
    const settled = samples.filter((x) => x.frame / 10 >= (o.settle ?? 30));
    const fails = [];
    for (const x of settled) for (const [k, lim] of Object.entries(o.failOver)) if (of(x)[k] > lim) fails.push(`${k} ${of(x)[k].toFixed(0)} > ${lim} at ${(x.frame / 10).toFixed(0)} s`);
    const third = Math.floor(settled.length / 3);
    if (third >= 2) {
      const peak = (xs, k) => Math.max(...xs.map((x) => of(x)[k]));
      for (const k of Object.keys(o.failOver)) {
        const mid = peak(settled.slice(third, 2 * third), k), end = peak(settled.slice(2 * third), k);
        if (end > mid * (o.growth ?? 1.25)) fails.push(`${k} still climbing: ${end.toFixed(0)} in the last third against ${mid.toFixed(0)} in the middle`);
      }
    }
    if (fails.length) {
      console.log('SOAK FAILED:\n  ' + [...new Set(fails)].slice(0, 12).join('\n  '));
      process.exitCode = 1;
    } else console.log(`soak passed: ${Object.entries(o.failOver).map(([k, v]) => `${k} ≤ ${v}`).join(', ')}, no steady climb`);
  }
})().catch((e) => { console.error(e); process.exit(1); });
