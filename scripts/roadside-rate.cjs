#!/usr/bin/env node
/**
 * How often mechs beside the road are actually seen (src/render/roadside.ts; Ed, question 577: "about twice as often as we
 * see bridges"): rides a cleared road on the scene harness for `--km` kilometres on each seed and counts the roadside
 * scenes placed (after the roadside's exclusions) and the river crossings' set pieces, per kilometre ridden.
 *
 *   node scripts/roadside-rate.cjs [--dist DIR] [--seeds 3,5,11] [--km 6] [--query "score=113"]
 */
'use strict';
const path = require('path');
const { start } = require('./scene.cjs');

(async () => {
  const a = process.argv.slice(2);
  const o = { seeds: [3, 5, 11], km: 6, query: 'score=113' };
  for (let i = 0; i < a.length; i++) {
    const v = () => a[++i];
    if (a[i] === '--dist') o.dist = v();
    else if (a[i] === '--seeds') o.seeds = v().split(',').map(Number);
    else if (a[i] === '--km') o.km = Number(v());
    else if (a[i] === '--query') o.query = v();
    else throw new Error(`unknown option ${a[i]}`);
  }
  const h = await start(o.dist ? { dist: path.resolve(o.dist) } : {});
  const s = await h.open('desktop');
  const total = { km: 0, roadside: 0, river: 0, crossings: 0 };
  for (const seed of o.seeds) {
    await s.load({ scene: 'custom', query: `seed=${seed}&skip=800&quality=3&palette=ink&${o.query}` });
    await s.page.evaluate(() => { window.__rs = new Set(); window.__rv = new Set(); window.__cx = new Set(); });
    const from = await s.page.evaluate(() => window.battlebike.state.dist);
    let d = from;
    while (d - from < o.km * 1000) {
      d = await s.page.evaluate(() => {
        const st = window.battlebike.state;
        const r = window.battlebike.view.roadside;
        window.battlebike.view.drawFrames = false;
        for (let k = 0; k < 30; k++) {
          st.obstacles.length = 0;
          st.alive = true;
          window.__bench.step(1);
          for (const item of r.accepted.keys()) window.__rs.add(item);
          for (const [c, x] of r.rivers) if (x.scene.members.length) window.__rv.add(c);
          for (const c of window.battlebike.view.crossings) window.__cx.add(Math.round(c.start));
        }
        return st.dist;
      });
    }
    const n = await s.page.evaluate(() => ({ roadside: window.__rs.size, river: window.__rv.size, crossings: window.__cx.size }));
    const km = (d - from) / 1000;
    console.log(`seed ${seed}: ${km.toFixed(1)} km, ${n.roadside} roadside scenes, ${n.river} river set pieces of ${n.crossings} crossings`);
    total.km += km;
    total.roadside += n.roadside;
    total.river += n.river;
    total.crossings += n.crossings;
  }
  const all = total.roadside + total.river;
  console.log(`all: ${total.km.toFixed(1)} km, ${total.roadside} roadside + ${total.river} river = ${all} scenes: one every ${(total.km / Math.max(1, all)).toFixed(2)} km (roadside one every ${(total.km / Math.max(1, total.roadside)).toFixed(2)} km; crossings one every ${(total.km / Math.max(1, total.crossings)).toFixed(2)} km)`);
  await h.close();
})().catch((e) => { console.error(e); process.exit(1); });
