#!/usr/bin/env node
/**
 * How often a fight between machines is seen (src/render/duels.ts; Ed, 2026-12-13: "Note that 'tanks and gunner mechs
 * firing at each other' - I have never seen this!"): rides the road on the scene harness at each number, the obstacles
 * within 12 m of the bikes taken away so the number holds, and counts per minute ridden the pairs fighting (road and
 * beside the road), and the shots and hits that make their effects (within 240 m ahead: the flashes and tracers).
 *
 *   node scripts/duel-census.cjs [--seeds 3,5,11] [--km 2] [--scores 13,30,...] [--query "..."] [--size phone] [--dist DIR]
 *
 * It also counts the hits per minute (each shot or blow landing, from `Duels.onEvent`), road and beside the road apart
 * (a hit beside the road: more than three lanes and a little out, |x| > 9.6 m): the flashes per minute grew when
 * each hit was given more of them (2026-12-14, 2026-12-15), the hits did not. `--dist` a built game (another branch's).
 */
'use strict';
const { start } = require('./scene.cjs');

(async () => {
  const a = process.argv.slice(2);
  const o = { seeds: [3, 5, 11], km: 2, scores: [13, 30, 71, 113, 167, 400, 900, 1000003], query: '', size: '400x300' };
  for (let i = 0; i < a.length; i++) {
    const v = () => a[++i];
    if (a[i] === '--seeds') o.seeds = v().split(',').map(Number);
    else if (a[i] === '--km') o.km = Number(v());
    else if (a[i] === '--scores') o.scores = v().split(',').map(Number);
    else if (a[i] === '--query') o.query = v();
    else if (a[i] === '--size') o.size = v();
    else if (a[i] === '--dist') o.dist = v();
    else throw new Error(`unknown option ${a[i]}`);
  }
  const h = await start(o.dist ? { dist: o.dist } : {});
  const s = await h.open(o.size);
  const out = [];
  for (const score of o.scores) {
    const total = { seconds: 0, road: 0, beside: 0, flashes: 0, tracerFrames: 0, fighters: 0, frames: 0, hitsRoad: 0, hitsBeside: 0 };
    for (const seed of o.seeds) {
      await s.load({ scene: 'custom', query: `seed=${seed}&skip=800&quality=1&palette=ink&score=${score}&${o.query}` });
      await s.page.evaluate(() => {
        const duels = window.battlebike.view.obstacles.duels;
        window.__c = { pairs: new Set(), t: 0, flashes: 0, tracerFrames: 0, fighters: 0, frames: 0, hitsRoad: 0, hitsBeside: 0 };
        const view = window.battlebike.view;
        const was = view.onFight;
        view.onFight = (e) => {
          if (/Hit$|^blow$|^block$/.test(e.type) && e.ahead > 0) {
            if (Math.abs(e.x) > 9.6) window.__c.hitsBeside++;
            else window.__c.hitsRoad++;
          }
          if (was) was(e);
        };
        const f = duels.flash;
        duels.flash = (...args) => { window.__c.flashes++; f && f(...args); };
        const up = duels.update.bind(duels);
        duels.update = (fighters, ...rest) => { window.__c.fighters += fighters.length; window.__c.frames++; up(fighters, ...rest); };
      });
      const from = await s.page.evaluate(() => window.battlebike.state.dist);
      let d = from;
      while (d - from < o.km * 1000) {
        d = await s.page.evaluate(() => {
          const st = window.battlebike.state;
          window.battlebike.view.drawFrames = false;
          const duels = window.battlebike.view.obstacles.duels;
          for (let k = 0; k < 30; k++) {
            for (let j = st.obstacles.length - 1; j >= 0; j--) if (st.obstacles[j].d - st.dist < 12 && st.obstacles[j].d - st.dist > -40) st.obstacles.splice(j, 1);
            st.alive = true;
            window.__bench.step(1);
            window.__c.t += 1 / 60;
            if (duels.fx.mesh.count > 0) window.__c.tracerFrames++;
            for (const [x, y] of duels.fighting) window.__c.pairs.add(`${x}:${y}`);
          }
          return st.dist;
        });
      }
      const r = await s.page.evaluate(() => ({ ...window.__c, pairs: [...window.__c.pairs] }));
      total.seconds += r.t;
      total.flashes += r.flashes;
      total.tracerFrames += r.tracerFrames;
      total.fighters += r.fighters;
      total.frames += r.frames;
      total.hitsRoad += r.hitsRoad;
      total.hitsBeside += r.hitsBeside;
      for (const p of r.pairs) if (p.includes('-')) total.beside++; else total.road++;
    }
    const min = total.seconds / 60;
    const row = { score, minutes: +min.toFixed(1), roadPairs: +(total.road / min).toFixed(2), besidePairs: +(total.beside / min).toFixed(2), flashesPerMin: +(total.flashes / min).toFixed(1), tracerSecondsPerMin: +(total.tracerFrames / 60 / min).toFixed(1), fightersInView: +(total.fighters / Math.max(1, total.frames)).toFixed(2), hitsRoadPerMin: +(total.hitsRoad / min).toFixed(1), hitsBesidePerMin: +(total.hitsBeside / min).toFixed(1) };
    out.push(row);
    console.log(JSON.stringify(row));
  }
  await h.close();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
