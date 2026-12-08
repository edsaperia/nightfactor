#!/usr/bin/env node
/**
 * The speed check (Ed's housekeeping plan, question 505): what a busy hyperspace scene and a busy city scene cost
 * to draw on the software renderer (SwiftShader), against a stored baseline, failing only if it grows a lot.
 *
 *   node scripts/speed-check.cjs             measure and compare with scripts/speed-baseline.json
 *   node scripts/speed-check.cjs --update    measure and save the result as the new baseline
 *
 *   --dist DIR     a built game (default: build this checkout)
 *   --margin F     fail when a scene costs more than F times its baseline (default 1.6)
 *   --frames N     frames drawn and timed per scene (default 20, after 10 not counted)
 *   --repeat N     measure each scene N times and keep the fastest (default 3: other work on the machine only
 *                  ever makes a frame slower)
 *
 * Each scene is reached on the scene harness (scripts/scene.cjs) undrawn, then N frames are drawn one by one and
 * timed whole: JavaScript and the GPU's work, waited for after each frame (a one-pixel read-back). Machines differ
 * in speed, so every run also times a fixed WebGL workload (a full-screen shader drawn 20 times, the same every
 * build) and the check compares each scene's cost as a multiple of that, not in milliseconds. Draw calls and
 * triangles are counted too (they do not depend on the machine); more than 1.25 times the baseline's is reported,
 * but only the time can fail the check.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { start } = require('./scene.cjs');

const SCENES = [
  // A busy city: 800 m down the road at 30, towers, signs, traffic and the wet road's reflection.
  { name: 'city', scene: 'city', at: 120 },
  // A busy hyperspace: deep in it, the ribbon, poles, vortex and stars.
  { name: 'hyperspace', scene: 'hyperspace', at: 640 },
];
const BASELINE = path.join(__dirname, 'speed-baseline.json');

function args() {
  const a = process.argv.slice(2);
  const o = { margin: 1.6, frames: 20, repeat: 3 };
  for (let i = 0; i < a.length; i++) {
    const k = a[i];
    const v = () => a[++i];
    if (k === '--update') o.update = true;
    else if (k === '--dist') o.dist = v();
    else if (k === '--margin') o.margin = Number(v());
    else if (k === '--frames') o.frames = Number(v());
    else if (k === '--repeat') o.repeat = Number(v());
    else throw new Error(`unknown option ${k}`);
  }
  return o;
}

const median = (xs) => { const s = [...xs].sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : 0; };

/** In the page: a fixed WebGL workload, the machine's yardstick (ms per draw, the fastest of three rounds). */
function yardstick() {
  const c = document.createElement('canvas');
  c.width = 1280;
  c.height = 720;
  const gl = c.getContext('webgl2');
  const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
  const p = gl.createProgram();
  gl.attachShader(p, sh(gl.VERTEX_SHADER, '#version 300 es\nin vec2 a; void main(){ gl_Position = vec4(a, 0.0, 1.0); }'));
  gl.attachShader(p, sh(gl.FRAGMENT_SHADER, `#version 300 es
    precision highp float; uniform float t; out vec4 o;
    void main() {
      vec2 u = gl_FragCoord.xy / 720.0; vec3 c = vec3(0.0);
      for (int i = 0; i < 24; i++) { u = abs(u) / dot(u, u) - 0.7 + 0.01 * t; c += vec3(u, length(u)) * 0.04; }
      o = vec4(c, 1.0);
    }`));
  gl.linkProgram(p);
  gl.useProgram(p);
  const b = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, b);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  const px = new Uint8Array(4);
  const now = window.__bench ? window.__bench.realNow : () => performance.now();
  const rounds = [];
  for (let r = 0; r < 3; r++) {
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    const t0 = now();
    for (let i = 0; i < 20; i++) {
      gl.uniform1f(gl.getUniformLocation(p, 't'), i);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    }
    rounds.push((now() - t0) / 20);
  }
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return Math.min(...rounds);
}

async function main() {
  const o = args();
  const t0 = Date.now();
  const h = await start({ dist: o.dist });
  const s = await h.open('desktop');
  const out = { chromium: h.browser.version(), made: new Date().toISOString(), size: '1280x720@1', frames: o.frames, scenes: {} };
  const yards = [];
  for (const sc of SCENES) {
    const tries = [];
    for (let r = 0; r < o.repeat; r++) {
      await s.load({ scene: sc.scene });
      yards.push(await s.page.evaluate(yardstick));
      await s.page.evaluate(() => { window.__bench.gl = window.battlebike.view.renderer.getContext(); });
      await s.step(sc.at - 10, { draw: 'none' });
      // Ten frames drawn first (shaders compile at their first draw), then the timed ones.
      const r1 = await s.step(10 + o.frames, { draw: 'all', times: true });
      const timed = r1.times.slice(10);
      tries.push({ ms: median(timed.map((t) => t.whole)), js: median(timed.map((t) => t.js)), calls: median(timed.map((t) => t.calls)), tris: median(timed.map((t) => t.tris)) });
    }
    const best = tries.reduce((x, y) => (y.ms < x.ms ? y : x));
    out.scenes[sc.name] = { ...best, tries: tries.map((t) => +t.ms.toFixed(1)) };
  }
  await h.close();
  out.yardstickMs = Math.min(...yards);
  for (const v of Object.values(out.scenes)) {
    v.ratio = +(v.ms / out.yardstickMs).toFixed(2);
    v.ms = +v.ms.toFixed(1);
    v.js = +v.js.toFixed(1);
  }
  out.yardstickMs = +out.yardstickMs.toFixed(2);
  out.seconds = (Date.now() - t0) / 1000;
  for (const [k, v] of Object.entries(out.scenes)) console.log(`${k}: ${v.ms} ms a frame (JavaScript ${v.js} ms), ${v.ratio} yardsticks; ${v.calls} draw calls, ${Math.round(v.tris)} triangles; tries ${v.tries.join(', ')} ms`);
  console.log(`yardstick: ${out.yardstickMs} ms a draw`);
  if (o.update) {
    fs.writeFileSync(BASELINE, `${JSON.stringify(out, null, 1)}\n`);
    console.log(`baseline saved in ${path.relative(process.cwd(), BASELINE)} (${out.seconds.toFixed(0)} s)`);
    return;
  }
  if (!fs.existsSync(BASELINE)) throw new Error('no baseline: run with --update');
  const base = JSON.parse(fs.readFileSync(BASELINE, 'utf8'));
  let failed = 0;
  for (const [k, v] of Object.entries(out.scenes)) {
    const b = base.scenes[k];
    if (!b) { console.log(`${k}: no baseline`); continue; }
    const grew = v.ratio / b.ratio;
    const bad = grew > o.margin;
    if (bad) failed++;
    console.log(`${k}: ${bad ? 'FAIL' : 'pass'}, ${grew.toFixed(2)} times the baseline's cost (${v.ratio} against ${b.ratio} yardsticks; fails over ${o.margin})`);
    if (v.calls > b.calls * 1.25) console.log(`  draw calls ${v.calls} against ${b.calls}`);
    if (v.tris > b.tris * 1.25) console.log(`  triangles ${Math.round(v.tris)} against ${Math.round(b.tris)}`);
  }
  console.log(`${failed ? `${failed} scene(s) FAILED` : 'speed check passes'} in ${out.seconds.toFixed(0)} s`);
  process.exit(failed ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
