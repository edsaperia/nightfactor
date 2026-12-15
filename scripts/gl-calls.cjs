#!/usr/bin/env node
/**
 * What the CPU sends the GPU each frame (question 665 (c), 2026-12-15: the laptop's profile on Intel was dominated by
 * three.js's program switches and uniform uploads, `setValueV4fArray` and `setValueV2fArray`): on the scene harness
 * (scripts/scene.cjs), every WebGL call of the drawn frames counted: draws, program switches (useProgram with another
 * program), uniform uploads by uniform name (calls and bytes), texture binds and buffer uploads; and the frames'
 * JavaScript milliseconds. Averaged per drawn frame, over `--frames` frames after `--skip` undrawn ones.
 *
 *   node scripts/gl-calls.cjs [--dist DIR] [--scene city,fork,hyperspace,fight] [--query "..."] [--frames 60] [--skip 120]
 *                             [--size 1280x720] [--top 15] [--json out.json]
 *
 * Counting wraps the context's methods, so the JavaScript times it reports are a little higher than in play: compare
 * one build with another under it, never with a real clock (bench.cjs --real-budgets for that).
 */
'use strict';
const fs = require('fs');
const { start } = require('./scene.cjs');

function args() {
  const a = process.argv.slice(2);
  const o = { scenes: ['city'], query: '', frames: 60, skip: 120, size: '1280x720', top: 15, json: null, dist: null };
  for (let i = 0; i < a.length; i++) {
    const v = () => a[++i];
    if (a[i] === '--dist') o.dist = v();
    else if (a[i] === '--scene') o.scenes = v().split(',');
    else if (a[i] === '--query') o.query = v();
    else if (a[i] === '--frames') o.frames = Number(v());
    else if (a[i] === '--skip') o.skip = Number(v());
    else if (a[i] === '--size') o.size = v();
    else if (a[i] === '--top') o.top = Number(v());
    else if (a[i] === '--json') o.json = v();
    else throw new Error(`unknown option ${a[i]}`);
  }
  return o;
}

/** In the page, before anything: wrap every WebGL2 context made, counting its calls into window.__gl. */
function counter() {
  const c = (window.__gl = { draws: 0, instanced: 0, programs: 0, useProgram: 0, uniformCalls: 0, uniformBytes: 0, byName: {}, textures: 0, bufferBytes: 0, floor: 0, blendedSwitches: 0 });
  // (the least switches there could be: each render's distinct programs, a render begun at each framebuffer bind;
  // and how many switches happen with blending on, the see-through draws, whose order is by distance)
  let inRender = new Set();
  let blend = false;
  const names = new WeakMap();
  const get = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (kind, ...rest) {
    const ctx = get.call(this, kind, ...rest);
    if (!ctx || (kind !== 'webgl2' && kind !== 'webgl') || ctx.__counted) return ctx;
    ctx.__counted = true;
    let current = null;
    const wrap = (name, fn) => {
      const orig = ctx[name];
      if (typeof orig !== 'function') return;
      ctx[name] = function (...a) {
        fn(a);
        return orig.apply(ctx, a);
      };
    };
    const loc = ctx.getUniformLocation;
    ctx.getUniformLocation = function (program, name) {
      const l = loc.call(ctx, program, name);
      if (l) names.set(l, name);
      return l;
    };
    for (const d of ['drawArrays', 'drawElements']) wrap(d, () => c.draws++);
    for (const d of ['drawArraysInstanced', 'drawElementsInstanced']) wrap(d, () => (c.draws++, c.instanced++));
    wrap('useProgram', ([p]) => {
      c.useProgram++;
      if (p !== current) {
        c.programs++;
        if (blend) c.blendedSwitches++;
        if (!inRender.has(p)) {
          inRender.add(p);
          c.floor++;
        }
      }
      current = p;
    });
    wrap('bindFramebuffer', () => (inRender = new Set()));
    wrap('enable', ([cap]) => cap === ctx.BLEND && (blend = true));
    wrap('disable', ([cap]) => cap === ctx.BLEND && (blend = false));
    const per = { 1: 1, 2: 2, 3: 3, 4: 4 };
    for (const n of [1, 2, 3, 4]) for (const t of ['f', 'i', 'ui']) {
      wrap(`uniform${n}${t}`, ([l]) => {
        c.uniformCalls++;
        c.uniformBytes += 4 * per[n];
        const k = names.get(l) || '?';
        const e = (c.byName[k] ??= { calls: 0, bytes: 0 });
        e.calls++;
        e.bytes += 4 * per[n];
      });
      wrap(`uniform${n}${t}v`, ([l, data]) => {
        c.uniformCalls++;
        const b = (data?.length ?? 0) * 4;
        c.uniformBytes += b;
        const k = names.get(l) || '?';
        const e = (c.byName[k] ??= { calls: 0, bytes: 0 });
        e.calls++;
        e.bytes += b;
      });
    }
    for (const m of ['uniformMatrix2fv', 'uniformMatrix3fv', 'uniformMatrix4fv']) wrap(m, ([l, , data]) => {
      c.uniformCalls++;
      const b = (data?.length ?? 0) * 4;
      c.uniformBytes += b;
      const k = names.get(l) || '?';
      const e = (c.byName[k] ??= { calls: 0, bytes: 0 });
      e.calls++;
      e.bytes += b;
    });
    wrap('bindTexture', () => c.textures++);
    wrap('bufferSubData', ([, , data]) => (c.bufferBytes += data?.byteLength ?? 0));
    return ctx;
  };
}

(async () => {
  const o = args();
  const h = await start(o.dist ? { dist: o.dist } : {});
  const s = await h.open(o.size);
  await s.page.addInitScript(counter);
  const out = {};
  for (const scene of o.scenes) {
    // ('fight': roadside mech pairs at 163 fighting, every pair that can)
    const fight = 'seed=3&score=163&skip=800&quality=3&palette=ink&duel=often&crossfire=often&roadside=often&roadscene=pair';
    await s.load({ scene: scene === 'fight' ? 'custom' : scene, query: scene === 'fight' ? `${fight}&${o.query}` : o.query });
    await s.step(o.skip, { draw: 'none' });
    await s.page.evaluate(() => {
      const c = window.__gl;
      for (const k of Object.keys(c)) c[k] = k === 'byName' ? {} : 0;
    });
    const r = await s.step(o.frames, { draw: 'all', times: true });
    const c = await s.page.evaluate(() => window.__gl);
    const n = o.frames;
    const js = r.times.map((t) => t.js).sort((a, b) => a - b);
    const q = (p) => js[Math.min(js.length - 1, Math.floor(p * js.length))];
    const top = Object.entries(c.byName).sort((a, b) => b[1].bytes - a[1].bytes).slice(0, o.top)
      .map(([k, v]) => ({ name: k, callsPerFrame: +(v.calls / n).toFixed(1), kBPerFrame: +(v.bytes / n / 1024).toFixed(1) }));
    const row = {
      scene, draws: +(c.draws / n).toFixed(1), instanced: +(c.instanced / n).toFixed(1), programSwitches: +(c.programs / n).toFixed(1),
      programFloor: +(c.floor / n).toFixed(1), blendedSwitches: +(c.blendedSwitches / n).toFixed(1),
      uniformCalls: +(c.uniformCalls / n).toFixed(0), uniformKB: +(c.uniformBytes / n / 1024).toFixed(1), textureBinds: +(c.textures / n).toFixed(0),
      bufferKB: +(c.bufferBytes / n / 1024).toFixed(1), jsMedian: +q(0.5).toFixed(2), jsP99: +q(0.99).toFixed(2), top,
    };
    out[scene] = row;
    console.log(JSON.stringify({ ...row, top: undefined }));
    for (const t of top) console.log(`   ${t.name.padEnd(28)} ${String(t.callsPerFrame).padStart(7)} calls ${String(t.kBPerFrame).padStart(7)} kB`);
  }
  if (o.json) fs.writeFileSync(o.json, JSON.stringify(out, null, 2));
  await h.close();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
