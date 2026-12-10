#!/usr/bin/env node
/**
 * How often fights are seen (src/render/duels.ts, roadside.ts `FOES`; Ed, 2026-12-10): rides the road on the scene
 * harness for `--km` kilometres on each seed at each number, the obstacles left standing but for those within 12 m of
 * the bikes (taken away so the riders never crash and the number holds), and counts the pairs that fought: two on the
 * road, or one on the road and its opponent beside it. Per minute ridden.
 *
 *   node scripts/duel-rate.cjs [--dist DIR] [--seeds 3,5,11] [--km 4] [--scores 163,20000,3000000] [--query "duel=0.35"]
 */
'use strict';
const path = require('path');
const { start } = require('./scene.cjs');

(async () => {
  const a = process.argv.slice(2);
  const o = { seeds: [3, 5, 11], km: 4, scores: [163, 20000, 3000000], query: '' };
  for (let i = 0; i < a.length; i++) {
    const v = () => a[++i];
    if (a[i] === '--dist') o.dist = v();
    else if (a[i] === '--seeds') o.seeds = v().split(',').map(Number);
    else if (a[i] === '--km') o.km = Number(v());
    else if (a[i] === '--scores') o.scores = v().split(',').map(Number);
    else if (a[i] === '--query') o.query = v();
    else throw new Error(`unknown option ${a[i]}`);
  }
  const h = await start(o.dist ? { dist: path.resolve(o.dist) } : {});
  const s = await h.open('400x300');
  for (const score of o.scores) {
    const total = { seconds: 0, km: 0, road: 0, beside: 0 };
    for (const seed of o.seeds) {
      await s.load({ scene: 'custom', query: `seed=${seed}&skip=800&quality=1&palette=ink&score=${score}&${o.query}` });
      await s.page.evaluate(() => { window.__pairs = new Set(); window.__t = 0; });
      const from = await s.page.evaluate(() => window.battlebike.state.dist);
      let d = from;
      while (d - from < o.km * 1000) {
        d = await s.page.evaluate(() => {
          const st = window.battlebike.state;
          window.battlebike.view.drawFrames = false;
          for (let k = 0; k < 30; k++) {
            for (let j = st.obstacles.length - 1; j >= 0; j--) if (st.obstacles[j].d - st.dist < 12 && st.obstacles[j].d - st.dist > -40) st.obstacles.splice(j, 1);
            st.alive = true;
            window.__bench.step(1);
            window.__t += 1 / 60;
            for (const [x, y] of window.battlebike.view.obstacles.duels.fighting) window.__pairs.add(`${x}:${y}`);
          }
          return st.dist;
        });
      }
      const r = await s.page.evaluate(() => ({ pairs: [...window.__pairs], t: window.__t }));
      total.seconds += r.t;
      total.km += (d - from) / 1000;
      for (const p of r.pairs) if (p.includes('-')) total.beside++; else total.road++;
    }
    const min = total.seconds / 60;
    console.log(JSON.stringify({ score, minutes: +min.toFixed(1), km: +total.km.toFixed(1), roadPairs: total.road, besidePairs: total.beside, perMinute: +((total.road + total.beside) / min).toFixed(2) }));
  }
  await h.close();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
