#!/usr/bin/env node
/**
 * The shader audit (Ed, 2026-12-09: "Are they all the same weight, or can we prioritise the heaviest ones to see if we
 * can live without them? Or maybe we can see which ones change the least pixels?").
 *
 * Loads the built game on the bench's deterministic harness at several places (the city at the start, a busy city, the
 * city at a million, hyperspace) and, for every shader program the renderer has made:
 * - what it is: its material type and name, the defines it was built with, which other programs share its source but
 *   for defines (near-duplicates), and what in the scene uses it (object names and kinds);
 * - its weight: the vertex and fragment source as compiled (after #includes and defines), and the time to compile and
 *   link it alone in a fresh WebGL2 context (SwiftShader here: a proxy for a graphics driver's, not its seconds);
 * - where it is seen: which of the sampled frames draw with it;
 * - its visual impact: in each sampled frame that draws with it, everything drawn with it hidden and the frame drawn
 *   again (its materials hidden: the game sets many objects' visibility itself each frame), compared with the frame as it is: the pixels that change, the mean change over the frame and over those
 *   pixels, and the largest.
 *
 *   node scripts/shader-audit.cjs [--dist dist] [--size 1280x720] [--out shader-audit.json] [--only city-start,hyperspace] [--no-impact]
 *
 * Writes the JSON the audit page is built from.
 */
'use strict';
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const { serve, harness, ready } = require('./bench.cjs');

function args() {
  const a = process.argv.slice(2);
  const o = { dist: 'dist', size: '1280x720', out: 'shader-audit.json' };
  for (let i = 0; i < a.length; i++) {
    const k = a[i];
    const v = () => a[++i];
    if (k === '--dist') o.dist = v();
    else if (k === '--size') o.size = v();
    else if (k === '--out') o.out = v();
    else if (k === '--only') o.only = v().split(',');
    else if (k === '--no-impact') o.noImpact = true;
    else throw new Error(`unknown option ${k}`);
  }
  return o;
}

/** The places sampled: an address, frames to run there, and (optionally) a condition to run on until. */
const SCENES = [
  { id: 'city-start', label: 'City, start of a run (on 30)', query: 'seed=3&score=30&quality=3', frames: 240 },
  { id: 'city-busy', label: 'City, busy (the bench address)', query: 'seed=3&score=30&skip=800&quality=3', frames: 120 },
  { id: 'city-million', label: 'City at a million (hover bikes, big machines)', query: 'seed=7&score=1000003&skip=1500&quality=3', frames: 200 },
  { id: 'city-sunset', label: 'City, sunset sky and steel palette', query: 'seed=5&score=210&skip=400&quality=3&sky=sunset&palette=steel', frames: 160 },
  { id: 'hyperspace', label: 'Hyperspace', query: 'seed=3&score=1000000007&hyperspace=near&quality=3', frames: 200, until: 'hyper' },
];

/** In the page: record which programs a draw uses while `window.__rec` is set. */
function recorder() {
  window.__used = new Set();
  for (const P of [WebGLRenderingContext.prototype, WebGL2RenderingContext.prototype]) {
    const u = P.useProgram;
    P.useProgram = function (p) {
      if (window.__rec && p) window.__used.add(p);
      return u.call(this, p);
    };
  }
}

/** In the page: every program's description (by its WebGLProgram), its users in the scene, and its compile time alone. */
function describe() {
  const bb = window.battlebike;
  const r = bb.renderer;
  const gl = r.getContext();
  const hash = (s) => {
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619) >>> 0;
    return h.toString(36);
  };
  const users = new Map();
  const label = (o) => {
    const names = [];
    for (let x = o; x && names.length < 3; x = x.parent) if (x.name && x.type !== 'Scene') names.push(x.name);
    const m = Array.isArray(o.material) ? o.material[0] : o.material;
    return `${names.length ? names.join(' < ') : '(unnamed)'} · ${o.type}${m && m.name ? ` · ${m.name}` : ''}`;
  };
  bb.view.sceneForChecks.traverse((o) => {
    const mats = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
    for (const m of mats) {
      const p = r.properties.get(m).currentProgram;
      if (!p) continue;
      const u = users.get(p.program) || new Map();
      const l = label(o);
      u.set(l, (u.get(l) || 0) + 1);
      users.set(p.program, u);
    }
  });
  // compile and link each program's sources alone, in a context of its own
  const probe = document.createElement('canvas').getContext('webgl2');
  // (the harness holds performance.now still within a frame: its real clock)
  const clock = (window.__bench && window.__bench.realNow) || (() => performance.now());
  const time = (vs, fs) => {
    const t0 = clock();
    const v = probe.createShader(probe.VERTEX_SHADER);
    probe.shaderSource(v, vs);
    probe.compileShader(v);
    const f = probe.createShader(probe.FRAGMENT_SHADER);
    probe.shaderSource(f, fs);
    probe.compileShader(f);
    const p = probe.createProgram();
    probe.attachShader(p, v);
    probe.attachShader(p, f);
    probe.linkProgram(p);
    const ok = probe.getProgramParameter(p, probe.LINK_STATUS);
    const ms = clock() - t0;
    probe.deleteProgram(p);
    probe.deleteShader(v);
    probe.deleteShader(f);
    return { ms, ok };
  };
  return r.info.programs.map((p) => {
    const shaders = gl.getAttachedShaders(p.program) || [];
    let vs = '';
    let fs = '';
    for (const s of shaders) {
      const src = gl.getShaderSource(s) || '';
      if (gl.getShaderParameter(s, gl.SHADER_TYPE) === gl.VERTEX_SHADER) vs = src;
      else fs = src;
    }
    const defines = [...new Set((vs + '\n' + fs).split('\n').filter((l) => /^\s*#define /.test(l)).map((l) => l.trim().replace(/^#define\s+/, '')))];
    // (the source but for its defines: programs alike in this differ only by defines)
    const body = hash((vs + fs).split('\n').filter((l) => !/^\s*#define /.test(l)).join('\n'));
    const t = time(vs, fs);
    const u = users.get(p.program);
    // the game's own uniforms (uHazard, tMirror…): what its hooks add, which says what it is for
    const own = [...new Set([...(vs + fs).matchAll(/uniform\s+\w+\s+([ut][A-Z]\w*)/g)].map((m) => m[1]))];
    return {
      // (the same program from page to page: its kind, name, source and defines; three.js's cache key carries ids)
      key: hash(`${p.type}|${p.name}|${body}|${[...defines].sort().join(';')}`), id: p.id, type: p.type, name: p.name || '', body,
      vsChars: vs.length, fsChars: fs.length, vsLines: vs.split('\n').length, fsLines: fs.split('\n').length,
      defines, own, compileMs: +t.ms.toFixed(1), linked: t.ok,
      users: u ? [...u].sort((a, b) => b[1] - a[1]).map(([l, n]) => ({ l, n })) : [],
    };
  });
}

/** In the page: the frame as it is, then with each program's draws hidden in turn, compared. */
function impact() {
  const bb = window.battlebike;
  const r = bb.renderer;
  const gl = r.getContext();
  const hash = (s) => {
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619) >>> 0;
    return h.toString(36);
  };
  const keyOf = new Map(r.info.programs.map((p) => {
    let vs = '';
    let fs = '';
    for (const sh of gl.getAttachedShaders(p.program) || []) {
      const src = gl.getShaderSource(sh) || '';
      if (gl.getShaderParameter(sh, gl.SHADER_TYPE) === gl.VERTEX_SHADER) vs = src;
      else fs = src;
    }
    const defines = [...new Set((vs + '\n' + fs).split('\n').filter((l) => /^\s*#define /.test(l)).map((l) => l.trim().replace(/^#define\s+/, '')))];
    const body = hash((vs + fs).split('\n').filter((l) => !/^\s*#define /.test(l)).join('\n'));
    return [p.program, hash(`${p.type}|${p.name}|${body}|${[...defines].sort().join(';')}`)];
  }));
  const W = gl.drawingBufferWidth;
  const H = gl.drawingBufferHeight;
  const draw = () => {
    bb.view.render(bb.state, 0, 0);
    const px = new Uint8Array(W * H * 4);
    gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, px);
    return px;
  };
  // which programs this frame uses
  window.__used.clear();
  window.__rec = true;
  const base = draw();
  window.__rec = false;
  const used = [...window.__used].map((p) => keyOf.get(p)).filter(Boolean);
  const again = draw();
  // (pixels that differ between two draws of the same frame, something animated by the clock or chance, are left out)
  let noise = 0;
  const still = new Uint8Array(base.length / 4);
  for (let i = 0, j = 0; i < base.length; i += 4, j++) {
    const d = Math.max(Math.abs(base[i] - again[i]), Math.abs(base[i + 1] - again[i + 1]), Math.abs(base[i + 2] - again[i + 2]));
    if (d > 8) noise++;
    else still[j] = 1;
  }
  // the materials drawn with each program (hidden by the material: the game sets many objects' own visibility each frame)
  const mats = new Map();
  const objs = new Map();
  bb.view.sceneForChecks.traverse((o) => {
    const list = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
    for (const m of list) {
      const p = r.properties.get(m).currentProgram;
      if (!p) continue;
      const k = keyOf.get(p.program);
      if (!mats.has(k)) mats.set(k, new Set());
      mats.get(k).add(m);
      if (o.visible) objs.set(k, (objs.get(k) || 0) + 1);
    }
  });
  const out = {};
  for (const k of used) {
    const set = mats.get(k);
    if (!set) {
      out[k] = { hidden: 0 }; // a pass (bloom, lens, output) or a quad: not a material in the scene
      continue;
    }
    const was = [...set].map((m) => m.visible);
    for (const m of set) m.visible = false;
    const px = draw();
    [...set].forEach((m, i) => (m.visible = was[i]));
    let changed = 0;
    let sum = 0;
    let sumChanged = 0;
    let max = 0;
    for (let i = 0; i < px.length; i += 4) {
      if (!still[i / 4]) continue;
      const d = Math.max(Math.abs(px[i] - base[i]), Math.abs(px[i + 1] - base[i + 1]), Math.abs(px[i + 2] - base[i + 2]));
      sum += d;
      if (d > 8) {
        changed++;
        sumChanged += d;
      }
      if (d > max) max = d;
    }
    const n = px.length / 4;
    out[k] = { hidden: set.size, objects: objs.get(k) || 0, changedShare: changed / n, meanFrame: sum / n, meanChanged: changed ? sumChanged / changed : 0, max };
  }
  return { used, noise, impact: out, size: [W, H] };
}

(async () => {
  const o = args();
  const [w, h] = o.size.split('x').map(Number);
  const server = await serve(path.resolve(o.dist));
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const result = { scenes: [], programs: {} };
  for (const sc of SCENES.filter((x) => !o.only || o.only.includes(x.id))) {
    const page = await (await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1 })).newPage();
    page.on('pageerror', (e) => console.log('page error:', String(e)));
    await page.addInitScript(() => { window.__benchFps = 30; });
    await page.addInitScript(harness);
    await page.addInitScript(recorder);
    await page.addInitScript(() => { window.__noLoader = true; });
    await page.goto(`http://127.0.0.1:${server.address().port}/index.html?${sc.query}`);
    await ready(page);
    for (let f = 0; f < sc.frames; f += 20) {
      await page.evaluate(() => window.__bench.step(20));
      if (sc.until === 'hyper' && (await page.evaluate(() => !!window.battlebike.view.hyperspace.here)) && f > 60) break;
    }
    const progs = await page.evaluate(describe);
    for (const p of progs) {
      const e = (result.programs[p.key] ||= { ...p, users: [], scenes: {} });
      for (const u of p.users) if (!e.users.some((x) => x.l === u.l)) e.users.push(u);
      e.compileMs = Math.min(e.compileMs || Infinity, p.compileMs || Infinity);
      if (!Number.isFinite(e.compileMs)) e.compileMs = 0;
    }
    const im = o.noImpact ? { used: [], impact: {}, noise: 0, size: [w, h] } : await page.evaluate(impact);
    for (const k of im.used) {
      const e = result.programs[k];
      if (e) e.scenes[sc.id] = im.impact[k];
    }
    result.scenes.push({ ...sc, used: im.used.length, noise: im.noise, size: im.size });
    console.log(`${sc.id}: ${progs.length} programs made, ${im.used.length} drawn with; pixels that differ between two draws of the frame (left out): ${im.noise}`);
    await page.close();
  }
  fs.writeFileSync(o.out, JSON.stringify(result, null, 1));
  console.log(`${Object.keys(result.programs).length} programs in all → ${o.out}`);
  await browser.close();
  server.close();
})().catch((e) => { console.error(e); process.exit(1); });
