#!/usr/bin/env node
/**
 * Obstacle drift instrument: does every obstacle sit in its lane from the moment it
 * comes into view until it is passed?
 *
 * Runs the built game under the same deterministic harness as bench.cjs (fixed 60 Hz
 * clock, seeded Math.random, SwiftShader) and, every frame, for every obstacle in view:
 *
 *   - projects its lane's centre at the obstacle's distance through the camera, bent
 *     the way the road's own shader bends it (bend.ts), which is where the lane is drawn;
 *   - projects the obstacle's anchor the way each of its materials actually draws it:
 *     bent if that material's compiled program carries the bend (read back from the
 *     renderer: its uniforms and its vertex shader source), straight if not;
 *   - logs the sideways difference in pixels, per part (body paint, metal, lights, sign,
 *     graffiti, hologram number, glow), and the obstacle's sideways place in metres
 *     against its lane (laneToX), with any curve-away shift on a split road.
 *
 * A correct obstacle has offsets near zero all the way in.
 *
 *   node scripts/obstacle-drift.cjs [--dist DIR] [--frames N] [--query "seed=3&skip=800"]
 *        [--size desktop] [--out DIR] [--label NAME] [--keys "frame:key,frame:key"]
 *        [--fork-swerve S]   press a lane change S seconds before each fork (left, then right)
 *
 * Prints a summary by distance band and situation, and writes every row to
 * <out>/<label>-drift.json.
 */
'use strict';
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const { build, serve, harness, ready } = require('./bench.cjs');

function args() {
  const a = process.argv.slice(2);
  const o = { frames: 900, query: 'seed=3&score=30&skip=800', size: 'desktop', out: 'drift-out', label: 'run', keys: '', swerve: null };
  for (let i = 0; i < a.length; i++) {
    const k = a[i];
    const v = () => a[++i];
    if (k === '--dist') o.dist = v();
    else if (k === '--frames') o.frames = Number(v());
    else if (k === '--query') o.query = v();
    else if (k === '--size') o.size = v();
    else if (k === '--out') o.out = v();
    else if (k === '--label') o.label = v();
    else if (k === '--keys') o.keys = v();
    else if (k === '--fork-swerve') o.swerve = Number(v());
    else throw new Error(`unknown option ${k}`);
  }
  return o;
}

/** In the page, after a frame: one row per obstacle in view. */
function measure() {
  const bb = window.battlebike;
  const view = bb.view;
  const state = bb.state;
  const R = view.renderer;
  const gl = R.getContext();
  const cam = view.camera;
  cam.updateMatrixWorld();
  const W = R.domElement.width;
  const BEND_START = 28;
  // The live bend, as the road's compiled program has it.
  const M = window.__drift || (window.__drift = { bend: null, hasBend: new Map() });
  if (!M.bend) {
    view.scene.traverse((o) => {
      if (M.bend || !o.material) return;
      for (const m of [].concat(o.material)) {
        const u = R.properties.get(m).uniforms;
        if (u && u.uBend) { M.bend = u.uBend; break; }
      }
    });
  }
  const bend = M.bend ? M.bend.value : { x: 0, y: 0 };
  /** Whether a material's compiled program bends: its uniforms and its vertex source both say so. */
  const bends = (m) => {
    const p = R.properties.get(m);
    const prog = p.currentProgram;
    if (!prog) return null;
    const key = prog;
    if (M.hasBend.has(key)) return M.hasBend.get(key);
    const src = gl.getShaderSource(prog.vertexShader) || '';
    const b = !!(p.uniforms && p.uniforms.uBend) && src.includes('uBend');
    M.hasBend.set(key, b);
    return b;
  };
  const V = cam.matrixWorldInverse.elements.constructor;
  const tmp = [0, 0, 0];
  const toView = (x, y, z) => {
    const e = cam.matrixWorldInverse.elements;
    return [e[0] * x + e[4] * y + e[8] * z + e[12], e[1] * x + e[5] * y + e[9] * z + e[13], e[2] * x + e[6] * y + e[10] * z + e[14]];
  };
  const project = (mv, bent) => {
    const p = [mv[0], mv[1], mv[2]];
    if (bent) {
      const d = Math.max(0, -p[2] - BEND_START);
      p[0] += bend.x * d * d;
      p[1] += bend.y * d * d;
    }
    const e = cam.projectionMatrix.elements;
    const cx = e[0] * p[0] + e[4] * p[1] + e[8] * p[2] + e[12];
    const cw = e[3] * p[0] + e[7] * p[1] + e[11] * p[2] + e[15];
    return ((cx / cw) + 1) / 2 * W;
  };
  const live = view.obstacles.live;
  const rows = [];
  const byId = new Map(state.obstacles.map((o) => [o.id, o]));
  const wp = { x: 0, y: 0, z: 0 };
  for (const [id, v] of live) {
    if (!v.group.visible) continue;
    const o = byId.get(id);
    if (!o) continue;
    v.group.updateMatrixWorld();
    const e = v.group.matrixWorld.elements;
    const gx = e[12], gy = e[13], gz = e[14];
    const mv = toView(gx, gy, gz);
    const depth = -mv[2];
    if (depth < 2) continue;
    const laneX = view.laneToX(o.lane);
    const placed = view.placeObstacle ? view.placeObstacle(o) : { x: laneX };
    // Where the lane is drawn at this distance: the road surface bends.
    const laneMv = toView(placed.x, gy, gz);
    const lanePx = project(laneMv, true);
    if (lanePx < -0.2 * W || lanePx > 1.2 * W) continue;
    const parts = {};
    const add = (name, obj) => {
      if (!obj || !obj.material) return;
      // Only parts actually drawn this frame.
      let p = obj, shown = true;
      while (p) { if (!p.visible) { shown = false; break; } p = p.parent; }
      if (!shown) return;
      const b = bends(obj.material);
      if (b === null) return;
      parts[name] = { px: project(mv, b) - lanePx, bent: b };
    };
    if (v.parts) for (const [slot, mesh] of Object.entries(v.parts)) add(slot, mesh);
    else {
      // Builds before #25 had no named parts: every mesh of the model, and the worst of them as the body.
      let i = 0;
      v.group.traverse((m) => { if (m.isMesh && m !== v.pool) add(`mesh${i++}`, m); });
      const worst = Object.values(parts).sort((a, b) => Math.abs(b.px) - Math.abs(a.px))[0];
      if (worst) parts.paint = worst;
    }
    add('label', v.label);
    add('glow', v.glow);
    add('pool', v.pool);
    rows.push({
      frame: window.__bench.frame, id, kind: o.kind, lanePx: +(lanePx / R.getPixelRatio()).toFixed(1),
      anchorY: +(((() => { const e2 = cam.projectionMatrix.elements; const d = Math.max(0, depth - BEND_START); const y = mv[1] + bend.y * d * d; return 1 - ((e2[1] * mv[0] + e2[5] * y + e2[9] * mv[2] + e2[13]) / (e2[3] * mv[0] + e2[7] * y + e2[11] * mv[2] + e2[15]) + 1) / 2; })()) * R.domElement.height / R.getPixelRatio()).toFixed(1), level: o.level, depth: +depth.toFixed(1),
      ahead: +(o.d - state.dist).toFixed(1),
      lane: o.lane, metres: +(gx - laneX).toFixed(3), away: +(placed.x - laneX).toFixed(3), hidden: !!placed.hidden,
      bend: [+(bend.x * 1e4).toFixed(3), +(bend.y * 1e4).toFixed(3)],
      fork: state.fork ? +(state.fork.d - state.dist).toFixed(1) : null,
      sideRoads: view.sideRoads ? view.sideRoads.length : 0, elevation: +(view.elevation || 0).toFixed(2),
      parts,
    });
  }
  return rows;
}

async function main() {
  const o = args();
  const dist = path.resolve(o.dist || build());
  fs.mkdirSync(o.out, { recursive: true });
  const server = await serve(dist);
  const port = server.address().port;
  const browser = await chromium.launch({
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--disable-gpu-vsync'],
  });
  const size = o.size === 'phone' ? { width: 390, height: 844, scale: 2 } : { width: 1280, height: 720, scale: 1 };
  const context = await browser.newContext({ viewport: { width: size.width, height: size.height }, deviceScaleFactor: size.scale });
  const page = await context.newPage();
  const problems = [];
  page.on('pageerror', (e) => problems.push(String(e)));
  await page.addInitScript(harness);
  await page.goto(`http://127.0.0.1:${port}/index.html?quality=3&${o.query}`);
  // The loading screen waits a frame before the game starts, and the harness holds frames until stepped.
      await ready(page);
  await page.evaluate(() => document.fonts.ready);
  const keys = new Map(o.keys ? o.keys.split(',').map((s) => { const [f, k] = s.split(':'); return [Number(f), k]; }) : []);
  const rows = [];
  let swerved = new Set();
  let dir = 0;
  for (let f = 0; f < o.frames; f++) {
    await page.evaluate(() => window.__bench.step(1));
    if (keys.has(f)) await page.keyboard.press(keys.get(f));
    if (o.swerve !== null) {
      const s = await page.evaluate(() => { const st = window.battlebike.state; return st.fork ? { d: st.fork.d, ahead: st.fork.d - st.dist, speed: st.speed } : null; });
      if (s && !swerved.has(s.d) && s.ahead <= s.speed * o.swerve) {
        swerved.add(s.d);
        await page.keyboard.press(dir++ % 2 ? 'ArrowRight' : 'ArrowLeft');
      }
    }
    rows.push(...(await page.evaluate(measure)));
  }
  await browser.close();
  server.close();
  fs.writeFileSync(path.join(o.out, `${o.label}-drift.json`), JSON.stringify(rows));
  summarise(rows, o.label);
  if (problems.length) console.log('page problems:', problems.slice(0, 5));
}

function summarise(rows, label) {
  const bands = [[0, 50], [50, 100], [100, 200], [200, 400], [400, 1000]];
  const situation = (r) => {
    const t = [];
    if (Math.abs(r.bend[0]) > 2) t.push('bend');
    else t.push('straight');
    if (Math.abs(r.elevation) > 0.5) t.push('raised');
    if (r.fork !== null && r.fork < 400) t.push('fork-ahead');
    if (r.sideRoads) t.push('side-road');
    if (r.away) t.push('curve-away');
    return t;
  };
  const parts = ['paint', 'label'];
  console.log(`\n${label}: ${rows.length} obstacle-frames, ${new Set(rows.map((r) => r.id)).size} obstacles`);
  console.log('max |offset| from the lane, pixels (body paint / hologram number), by distance ahead of the camera:');
  const tags = ['all', 'straight', 'bend', 'raised', 'fork-ahead', 'side-road', 'curve-away'];
  console.log('situation'.padEnd(12) + bands.map(([a, b]) => `${a}-${b} m`.padStart(16)).join('') + '   metres off lane (max)');
  for (const tag of tags) {
    const rs = rows.filter((r) => tag === 'all' || situation(r).includes(tag));
    if (!rs.length) continue;
    const cells = bands.map(([a, b]) => {
      const inb = rs.filter((r) => r.depth >= a && r.depth < b);
      if (!inb.length) return '-'.padStart(16);
      const mx = (p) => Math.max(0, ...inb.filter((r) => r.parts[p]).map((r) => Math.abs(r.parts[p].px)));
      return `${mx('paint').toFixed(1)} / ${mx('label').toFixed(1)}`.padStart(16);
    });
    const metres = Math.max(...rs.map((r) => Math.abs(r.metres - r.away)));
    console.log(tag.padEnd(12) + cells.join('') + `   ${metres.toFixed(2)}`);
  }
  const bentBy = {};
  for (const r of rows) for (const [p, v] of Object.entries(r.parts)) { bentBy[p] ||= new Set(); bentBy[p].add(v.bent); }
  console.log('parts drawn with the road bend:', Object.entries(bentBy).map(([p, s]) => `${p}=${[...s].join('/')}`).join(' '));
}

if (require.main === module) main().catch((e) => { console.error(e); process.exit(1); });
module.exports = { measure, summarise };
