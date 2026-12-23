#!/usr/bin/env node
/**
 * Pictures of the caves in the real game: rides hyperspace's levels undrawn, steering for what is wanted, until it comes, and
 * shoots it. Each wanted thing is a ride of its own, several at once.
 *
 *   npm run build && node scripts/level-caves-frames.cjs [--dist dist] [--want slot,ravine,arches,cavern,hall,hallLeft,hallRight,dive,climb,split,crystals,leap,top]
 *     [--size phone] [--scale 2 (sharp)] [--palette ink] [--out frames/caves] [--jobs 3] [--seed 1] [--score N]
 *
 * leap is seven frames, from the run-up to the landing; dive, climb and top (a climb from the middle) are four each.
 */
'use strict';
const path = require('path');
const fs = require('fs');
const { start } = require('./scene.cjs');
const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const dist = path.resolve(arg('dist', 'dist')), out = path.resolve(arg('out', 'frames/caves'));
const want = arg('want', 'slot,ravine,arches,cavern,hall,hallLeft,hallRight,dive,climb,split,crystals,leap,top').split(',');
const size = arg('size', 'phone'), scale = Number(arg('scale', 1)), palette = arg('palette', 'ink'), seed0 = Number(arg('seed', 1)), jobs = Number(arg('jobs', 3)), score = arg('score', '315000000210');

/** in the page: one step, steering for `w`; what is here */
function go([w, n]) {
  const b = window.battlebike, v = b.view, s = b.state, r = v.levelRoads, c = v.hyperspace.caves;
  let got = null;
  for (let i = 0; i < n && !got; i++) {
    const f = s.fork, h = r.on?.halves;
    if (f?.free && h && f.d - s.dist < 500 && f.d - s.dist > 60 && i % 12 === 0) {
      const goes = (q) => h[q].levels[1], from = f.level;
      const rift = f.rifts;
      const best = w === 'leap' ? (rift?.left ? 'left' : rift?.right ? 'right' : goes('left') === 1 ? 'left' : 'right')
        : w === 'dive' ? (from === 1 && goes('left') === 0 ? 'left' : from === 1 && goes('right') === 0 ? 'right' : goes('left') === 1 ? 'left' : 'right')
        : w === 'top' ? (from === 1 && goes('left') === 2 ? 'left' : from === 1 && goes('right') === 2 ? 'right' : goes('left') > goes('right') ? 'left' : 'right')
        : w === 'climb' ? (from === 0 && goes('left') === 1 ? 'left' : from === 0 && goes('right') === 1 ? 'right' : goes('left') < goes('right') ? 'left' : 'right')
        : (goes('left') < goes('right') ? 'left' : 'right');
      const on = s.lead + s.factors.length / 2 > f.boundary + 1 ? 'right' : 'left';
      if (on !== best) window.nfScene.act(best);
      else if (s.factors.length > 1 && (best === 'left' ? s.lead + s.factors.length - 1 > f.boundary : s.lead <= f.boundary)) window.nfScene.act(best);
    }
    window.nfScene.step(1, { draw: 'none' });
    if (!s.alive) return { dead: true };
    const x = s.hyperspace[0];
    if (!x || s.dist < x.from + 500 || !r.on) continue;
    const l = r.on.level(s.dist), ahead = s.fork ? s.fork.d - s.dist : 1e9;
    if (w === 'leap') { const g = s.road.flatMap((q) => q.rifts || []).find((q) => q.from > s.dist); if (g && g.from - s.dist < 260) got = { rift: g }; }
    else if (w === 'dive') { if (l < 0.995 && l > 0.9 && r.on.levels[1] === 0) got = {}; }
    else if (w === 'climb') { if (l > 0.3 && l < 0.4 && r.on.levels[1] === 1) got = {}; }
    else if (w === 'top') { if (l > 1.25 && l < 1.4 && r.on.levels[1] === 2) got = {}; }
    else if (w === 'crystals') { if (l < 0.01 && (s.plantings || []).filter((p) => p.form === 'crystals' && p.away === undefined && p.d - s.dist > 18 && p.d - s.dist < 75 && !v.standOf(p).hidden && Math.abs(p.x - s.leadX) < 9).length > 0) got = {}; }
    else if (w === 'split') { if (l < 0.01 && ahead < 170 && ahead > 90) got = {}; }
    else if (l < 0.01 && ahead > 330 && c.kind(s.dist + 60) === w && c.kind(s.dist + 300) === w) got = {};
  }
  return got && { ...got, dist: s.dist, speed: s.speed, seed: s.seed };
}

(async () => {
  fs.mkdirSync(out, { recursive: true });
  const queue = want.slice();
  const work = async () => {
    const h = await start({ dist });
    try {
      while (queue.length) {
        const w = queue.shift();
        let ok = false;
        for (let seed = seed0; seed < seed0 + 12 && !ok; seed++) {
          const s = await h.open(size, { final: scale > 1 });
          await s.load({ scene: 'custom', query: `seed=${seed}&score=${score}&levels=1&hyperspace=near&quality=3&palette=${palette}&autopilot&level=${w === 'leap' || w === 'dive' || w === 'top' ? 1 : 0}` });
          let got = null;
          for (let k = 0; k < 60 && !got; k++) { got = await s.page.evaluate(`(${go.toString()})(${JSON.stringify([w, 60])})`); await s.page.evaluate(() => window.__bench.waitForGrove()); }
          if (got && !got.dead) {
            ok = true;
            const at = w === 'leap' ? [-200, -60, -8, 0.25, 0.5, 0.8, 1.15] : w === 'top' ? [0, 120, 260, 420] : w === 'dive' || w === 'climb' ? [0, 60, 120, 200] : [0];
            let n = 0;
            for (const q of at) {
              const g = got.rift, to = !g ? got.dist + q * (got.speed / 60) : q <= 0 ? g.from + q : g.from + q * (g.to - g.from);
              const now = (await s.page.evaluate(() => window.battlebike.state.dist));
              await s.step(Math.max(0, Math.round(((to - now) / got.speed) * 60)), { draw: 'none' });
              await s.step(1, { draw: 'last' });
              const file = path.join(out, `${w}${at.length > 1 ? `-${++n}` : ''}.png`);
              await s.shoot(file);
            }
            console.log(`${w}: seed ${seed} at ${Math.round(got.dist)} m, ${Math.round(got.speed)} m/s`);
          }
          if (s.errors.length) console.log(w, s.errors.slice(0, 2));
          await s.close?.();
        }
        if (!ok) console.log(`${w}: not met`);
      }
    } finally { await h.close(); }
  };
  await Promise.all(Array.from({ length: Math.min(jobs, want.length) }, work));
})().catch((e) => { console.error(e); process.exit(1); });
