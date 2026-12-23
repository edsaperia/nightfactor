#!/usr/bin/env node
/**
 * Rides hyperspace's levels and checks the horizon and what is solid (Ed, 2026-12-22: "It doesn't stay level how I expect, and
 * I can see 'through the floor' to see it and road ahead"):
 *
 * - every frame: the camera rolls as the road under the bikes does and by nothing else (Ed, 2026-12-23: "the camera rolls with the
 *   road"; only the top's rolls), and the mountains stand upright with their feet at the camera's own height, so the horizon on
 *   the screen is the true one, tilted by that roll;
 * - twice a second: the scene drawn with and without the mountains. Where a
 *   pixel differs, the camera must be looking above the level line, and past no solid road nearer by.
 *
 *   npm run build && node scripts/horizon.cjs [--dist dist] [--seconds 40] [--jobs 3] [--seed 700]
 */
'use strict';
const path = require('path');
const { start } = require('./scene.cjs');
const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const dist = path.resolve(arg('dist', 'dist')), seconds = Number(arg('seconds', 40)), jobs = Number(arg('jobs', 3)), seed0 = Number(arg('seed', 700));

async function ride(r) {
  const b = window.battlebike, v = b.view, gl = v.renderer;
  const out = { frames: 0, tilt: [9, -9], roll: 0, off: 0, late: 0, flat: 0, foot: 0, looks: 0, seen: 0, under: 0, through: 0, levels: new Set() };
  const W = 90, H = 195;
  const RT = v.composer.readBuffer.constructor, V3 = v.camera.position.constructor;
  const rt = new RT(W, H), buf = [0, 1].map(() => new Uint8Array(W * H * 4));
  const zeta = v.zeta.mesh, deck = v.hyperspace.deck;
  const shot = (n) => { const was = gl.getRenderTarget(); gl.setRenderTarget(rt); gl.clear(); gl.render(v.scene, v.camera); gl.readRenderTargetPixels(rt, 0, 0, W, H, buf[n]); gl.setRenderTarget(was); };
  // every solid road's quads on the screen, with how far off each is, from the deck's own vertices carried as the shader carries them
  const solidAt = () => {
    const at = deck.mesh.geometry.attributes, range = deck.mesh.geometry.drawRange.count, idx = deck.mesh.geometry.index.array, quads = [], p = new V3();
    const pt = (i) => { p.set(at.position.getX(i), at.position.getY(i), at.position.getZ(i)); window.nfTwist(p, v.camera, Math.round((at.aRow.getX(i) - 1) * 16384)); p.applyMatrix4(v.camera.matrixWorldInverse); return [p.x, p.y, p.z]; };
    for (let k = 0; k < range; k += 3) {
      const t = [idx[k], idx[k + 1], idx[k + 2]];
      if (t.some((i) => at.aRow.getY(i) < 0.999 || at.aRow.getW(i) < 0.9 || -at.position.getZ(i) > 480 || -at.position.getZ(i) < -5)) continue;
      const q = t.map(pt);
      if (q.some((c) => c[2] > -1)) continue;
      const P = v.camera.projectionMatrix.elements;
      quads.push(q.map((c) => [(P[0] * c[0]) / -c[2], (P[5] * c[1]) / -c[2]]));
    }
    return quads;
  };
  // (a hair inside, so an edge's own pixels are not counted)
  const inside = (q, x, y) => { const s = (a, c) => (a[0] - x) * (c[1] - y) - (c[0] - x) * (a[1] - y); const A = s(q[0], q[1]), B = s(q[1], q[2]), C = s(q[2], q[0]), e = 2e-3; return (A > e && B > e && C > e) || (A < -e && B < -e && C < -e); };
  const draw = v.composer.render.bind(v.composer);
  let i = 0;
  v.composer.render = (dt) => {
    if (i % 30 !== 0 || !(v.hyperspace.here >= 1) || !v.levelRoads.way || v.levelRoads.ended !== null) return;
    const cam = v.camera;
    shot(0);
    zeta.visible = false;
    shot(1);
    zeta.visible = true;
    const quads = solidAt(), dir = new V3();
    out.looks++;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const k = (y * W + x) * 4;
      if (Math.abs(buf[0][k] - buf[1][k]) + Math.abs(buf[0][k + 1] - buf[1][k + 1]) + Math.abs(buf[0][k + 2] - buf[1][k + 2]) < 9) continue;
      out.seen++;
      const nx = ((x + 0.5) / W) * 2 - 1, ny = ((y + 0.5) / H) * 2 - 1;
      dir.set(nx, ny, 0.5).unproject(cam).sub(cam.position).normalize();
      if (dir.y < -0.006) out.under++;
      if (quads.some((q) => inside(q, nx, ny))) out.through++;
    }
  };
  // (the camera is rolled only while a frame is made: looked at then, by way of the jump watcher)
  let e = null, foot = 0;
  const watch = v.jumps.frame.bind(v.jumps);
  v.jumps.frame = (...a) => { e = v.unrolled ? v.camera.matrixWorld.elements.slice() : null; foot = Math.max(Math.abs(zeta.position.y - v.camera.position.y), Math.abs(zeta.quaternion.x), Math.abs(zeta.quaternion.z)); return watch(...a); };
  let h = r.seed * 7919 + 13;
  const rnd = () => { h = (Math.imul(h ^ (h >>> 15), 2246822519) + 0x9e3779b9) >>> 0; return h / 2 ** 32; };
  for (i = 0; i < r.seconds * 60; i++) {
    const s = b.state;
    for (const o of s.obstacles) if (o.d - s.dist < 40) o.ghost = true;
    s.obstacles = s.obstacles.filter((o) => o.d - s.dist > 30);
    if (!s.alive) break;
    if (rnd() < 0.03) window.nfScene.act(rnd() < 0.5 ? 'left' : 'right');
    window.nfScene.step(1, { draw: i % 30 === 0 ? 'last' : 'none' });
    if (!(v.hyperspace.here >= 1) || !v.levelRoads.way || v.levelRoads.ended !== null || !e) continue;
    const road = v.levelRoads.way.at(b.state.dist, 3), roll = Math.asin(e[1]);
    out.frames++;
    out.levels.add(Math.round(v.levelNow));
    out.roll = Math.max(out.roll, Math.abs(roll));
    out.off = Math.max(out.off, Math.abs(roll - v.camRoll));
    out.late = Math.max(out.late, Math.abs(roll - road));
    if (v.levelNow < 0.99) out.flat = Math.max(out.flat, Math.abs(roll));
    out.foot = Math.max(out.foot, foot);
    const tilt = Math.asin(-e[9]);
    out.tilt = [Math.min(out.tilt[0], tilt), Math.max(out.tilt[1], tilt)];
  }
  v.composer.render = draw;
  out.levels = [...out.levels];
  return out;
}

(async () => {
  const queue = [];
  for (let i = 0; i < 6; i++) queue.push({ level: i % 3, seed: seed0 + i, seconds });
  let bad = 0;
  const work = async () => {
    const h = await start({ dist });
    try {
      while (queue.length) {
        const r = queue.shift();
        const s = await h.open('phone');
        await s.load({ scene: 'custom', query: `seed=${r.seed}&score=1000000000039&autopilot&levels=1&hyperspace=near&quality=2&palette=ink&jumps&level=${r.level}` });
        const o = await s.page.evaluate(`(${ride.toString()})(${JSON.stringify(r)})`);
        const ok = o.off < 8e-3 && o.late < 0.08 && o.flat < 3e-3 && o.foot < 1e-3 && o.under === 0 && o.through === 0 && o.frames > 0 && o.looks > 0;
        if (!ok) bad++;
        console.log(`${ok ? 'ok  ' : 'FAIL'} from level ${r.level}, seed ${r.seed}: ${o.frames} frames on levels ${o.levels.join(', ')}; rolled at most ${(o.roll * 57.3).toFixed(1)} degrees, ${(o.late * 57.3).toFixed(1)} from the road's, ${(o.off * 57.3).toFixed(2)} from what it was set, ${(o.flat * 57.3).toFixed(2)} at most below the middle; mountains off the level line at most ${o.foot.toFixed(5)}, camera tilted ${(o.tilt[0] * 57.3).toFixed(1)} to ${(o.tilt[1] * 57.3).toFixed(1)} degrees; ${o.looks} pictures, ${o.seen} mountain pixels, ${o.under} below the horizon, ${o.through} through a solid road`);
      }
    } finally { await h.close(); }
  };
  await Promise.all(Array.from({ length: jobs }, work));
  process.exit(bad ? 1 : 0);
})();
