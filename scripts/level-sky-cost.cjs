#!/usr/bin/env node
/**
 * What hyperspace's sky costs a frame in the real game (src/render/levelSky.ts): the same ride in two builds, one before it, at the
 * same places on each level; each frame drawn and waited for, turn about. Milliseconds (this machine's: to compare, not to believe), draw calls, triangles, programs.
 *
 *   node scripts/level-sky-cost.cjs --a DIST --b DIST [--size 390x844] [--quality 3,1,0] [--frames 24] [--night layers]
 */
'use strict';
const path = require('path');
const { start } = require('./scene.cjs');
const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const frames = Number(arg('frames', 24)), mid = (a) => [...a].sort((x, y) => x - y)[a.length >> 1];
(async () => {
  const builds = [['before', arg('a')], ['with the sky', arg('b')]];
  const open = [];
  for (const [name, dist] of builds) { const h = await start({ dist: path.resolve(dist) }); open.push({ name, h }); }
  for (const quality of arg('quality', '3').split(',')) for (const level of [0, 1, 2]) {
    const at = [];
    for (const o of open) {
      const s = await o.h.open(arg('size', '390x844'));
      await s.load({ scene: 'custom', query: `seed=5&score=${210 * 10000000019}&levels=1&hyperspace=near&quality=${quality}&palette=ink&autopilot&level=${level}&night=${arg('night', 'layers')}` });
      for (let k = 0; k < 9; k++) { await s.step(60, { draw: 'none' }); await s.page.evaluate(() => window.__bench.waitForGrove()); }
      await s.step(30, { draw: 'last' });
      at.push({ o, s, recs: [] });
    }
    for (let r = 0; r < 4; r++) for (const x of at) x.recs.push(...(await x.s.page.evaluate((n) => { const out = []; const gl = window.battlebike.view.renderer.getContext(), px = new Uint8Array(4), t = window.__bench.realNow; for (let i = 0; i < n; i++) { const t0 = t(), [f] = window.__bench.step(1); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); out.push({ ...f, whole: t() - t0 }); } return out; }, frames / 4)));
    for (const x of at) {
      const q = x.recs, where = await x.s.page.evaluate(() => { const s = window.battlebike.state, v = window.battlebike.view; return { d: Math.round(s.dist), level: +(v.levelRoads.on?.level(s.dist) ?? -1).toFixed(2), programs: v.renderer.info.programs.length, tiles: v.levelSky?.clouds.stats.tiles, k: v.levelSky ? Math.round(v.levelSky.clouds.stats.triangles / 1000) : 0 }; });
      console.log(`q${quality} level ${level} ${x.o.name.padEnd(12)} ${mid(q.map((f) => f.whole)).toFixed(1)} ms (js ${mid(q.map((f) => f.js)).toFixed(1)}), ${mid(q.map((f) => f.calls))} calls, ${Math.round(mid(q.map((f) => f.tris)) / 1000)}k triangles, ${JSON.stringify(where)}`);
      await x.s.close?.();
    }
  }
  for (const o of open) await o.h.close();
})().catch((e) => { console.error(e); process.exit(1); });
