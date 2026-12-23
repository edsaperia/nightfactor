#!/usr/bin/env node
/**
 * Pictures of hyperspace's sky in the real game (src/render/levelSky.ts): rides the levels undrawn to a place, waits for its clouds and shoots it.
 *
 *   npm run build && node scripts/level-sky-frames.cjs [--dist dist] [--out frames/sky] [--size desktop,phone] [--scale 2 (sharp)] [--jobs 3]
 *     --shots 'NAME=level:2,at:1200,night:layers,palette:ink,seed:3;...'
 *
 * Each shot's parts: level 0 to 2; at, metres past hyperspace's start (below 0 before it); night, one of nights.ts's (none: the run's own); palette;
 * (`run`: the run's own, drifting); step, seconds a palette lasts; seed; score; q, the quality; want, `climb`, `clear`, `storm` (bolts ahead), `change` (of night), `opens`
 * (the starfield; with no night given), `out` (a big fall, and hyperspace's end in sight): on from there until it is met; more:N, N more steps at the end; seq:N,by:M, N pictures M steps apart.
 */
'use strict';
const path = require('path');
const fs = require('fs');
const { start } = require('./scene.cjs');
const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const dist = path.resolve(arg('dist', 'dist')), out = path.resolve(arg('out', 'frames/sky')), scale = Number(arg('scale', 1));
const shots = arg('shots', 'top=level:2,at:1200').split(';').map((s) => s.trim()).filter(Boolean).map((s) => { const [name, rest] = s.split('='); return { name, ...Object.fromEntries(rest.split(',').map((p) => { const [k, v] = p.split(':'); return [k, Number.isNaN(+v) ? v : +v]; })) }; });

/** in the page: up to n steps undrawn, until the place is met */
function go([o, n]) {
  const b = window.battlebike, v = b.view;
  if (o.step) b.look.paletteStep = o.step;
  for (let i = 0; i < n; i++) {
    const s = b.state, x = s.hyperspace[0];
    if (!s.alive) return { dead: true };
    if (x && s.dist >= x.from + o.at) {
      const r = v.levelRoads.on, l = r ? r.level(s.dist) : 1, k = (s.skies || []).find((q) => s.dist >= q.from && s.dist < q.to);
      const ok = ((o.want && o.want !== 'clear' && o.want !== 'storm') || !r || Math.abs(l - o.level) < 0.02) && (!o.want || (o.want === 'climb' ? l > (o.up || 1.3) && l < 1.95 && r.levels[1] === 2 : o.want === 'clear' ? k && k.clear && s.dist > k.from + 420 : o.want === 'change' ? v.levelSky.night.up < 0.85 && v.levelSky.night.n > 0 && s.dist > x.from + o.at + 300 : o.want === 'opens' ? v.levelSky.night.stars > 0 : o.want === 'out' ? x.to < s.dist + (o.before ?? 500) : v.levelSky.bolts.length > 1 && v.levelSky.bolts.some((a) => a.ahead > 300 && a.ahead < 600)));
      if (ok) return { dist: Math.round(s.dist - x.from), level: +l.toFixed(2), speed: Math.round(s.speed) };
    }
    if (o.want === 'out' && x && s.dist > x.from + o.at && x.to === Infinity) { s.score = 5000011; s.factors = [{ p: 5000011, e: 1 }]; }
    const f = s.fork;
    // (steering for the climb, or to stay on the level asked for, on the half with more of the bikes' room)
    if (f?.free && f.d - s.dist < 500 && f.d - s.dist > 60 && i % 12 === 0 && v.levelRoads.on?.halves) {
      const h = v.levelRoads.on.halves, to = o.want === 'climb' ? 2 : o.level, off = (q) => Math.abs(h[q].levels[1] - to), best = off('left') < off('right') ? 'left' : 'right', on = s.lead + s.factors.length / 2 > f.boundary + 1 ? 'right' : 'left';
      if (on !== best) window.nfScene.act(best);
      else if (s.factors.length > 1 && (best === 'left' ? s.lead + s.factors.length - 1 > f.boundary : s.lead <= f.boundary)) window.nfScene.act(best);
    }
    // (nothing met on the way: what is drawn of it stays)
    for (const q of s.obstacles) if (q.d - s.dist < 40) q.ghost = true;
    s.obstacles = s.obstacles.filter((q) => q.d - s.dist > 8);
    window.nfScene.step(1, { draw: 'none' });
  }
  return null;
}
(async () => {
  fs.mkdirSync(out, { recursive: true });
  const queue = arg('size', 'desktop').split(',').flatMap((size) => shots.map((s) => ({ ...s, size })));
  await Promise.all(Array.from({ length: Math.min(Number(arg('jobs', 3)), queue.length) }, async () => {
    const h = await start({ dist });
    try {
      while (queue.length) {
        const o = { at: 1200, level: 2, palette: 'ink', seed: 3, q: 3, ...queue.shift() };
        const s = await h.open(o.size, { final: scale > 1 });
        await s.load({ scene: 'custom', query: `seed=${o.seed}&score=${o.score || 210 * 10000000019}&levels=1&hyperspace=near&quality=${o.q}${o.palette === 'run' ? '' : `&palette=${o.palette}`}&autopilot&level=${o.level}${o.night ? `&night=${o.night}` : ''}` });
        let got = null;
        for (let k = 0; k < 90 && !got; k++) { got = await s.page.evaluate(`(${go.toString()})(${JSON.stringify([o, 60])})`); await s.page.evaluate(() => window.__bench.waitForGrove()); }
        // (its clouds, a tile a frame; the bikes hardly move meanwhile)
        await s.page.waitForFunction(() => window.battlebike.view.levelSky.whole || (window.battlebike.view.levelSky.clouds.ready.length > 0 && !window.battlebike.view.levelSky.clouds.asked.size), null, { timeout: 20000 }).catch(() => {});
        await s.step(1 + (o.more || 0), { draw: 'last' });
        const file = path.join(out, `${o.name}${o.size === 'desktop' ? '' : `-${o.size}`}.png`);
        await s.shoot(file);
        for (let q = 1; q < (o.seq || 1); q++) { await s.step(o.by || 6, { draw: 'last' }); await s.shoot(file.replace('.png', `-${String(q).padStart(2, '0')}.png`)); }
        console.log(o.name, o.size, JSON.stringify(got), JSON.stringify(await s.page.evaluate(() => { const v = window.battlebike.view, c = v.levelSky.clouds.stats; return { night: v.levelSky.night.id, tiles: c.tiles, k: Math.round(c.triangles / 1000), full: c.full, bolts: v.levelSky.bolts.length }; })), s.errors.length ? s.errors.slice(0, 3) : '');
        await s.close?.();
      }
    } finally { await h.close(); }
  }));
})().catch((e) => { console.error(e); process.exit(1); });
