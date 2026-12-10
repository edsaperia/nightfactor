#!/usr/bin/env node
/**
 * Frames of the mechs beside the road (src/render/roadside.ts; Ed, 2026-12-10, question 571), from the riders' camera,
 * on the scene harness: the road kept clear of obstacles (so the ride never ends), the run stepped and shot every
 * `--every` steps while any scenery mech is in view, with how many are shown and which pairs fight (duels.ts).
 *
 *   node scripts/roadside-frames.cjs [--dist DIR] [--out DIR] [--size desktop|phone] [--query "score=113&roadside=often"] [--steps 1800] [--every 120]
 */
'use strict';
const path = require('path');
const fs = require('fs');
const { start } = require('./scene.cjs');

(async () => {
  const a = process.argv.slice(2);
  const o = { out: 'frames/roadside', size: 'desktop', query: 'score=113&roadside=often', steps: 1800, every: 120 };
  for (let i = 0; i < a.length; i++) {
    const v = () => a[++i];
    if (a[i] === '--dist') o.dist = v();
    else if (a[i] === '--out') o.out = v();
    else if (a[i] === '--size') o.size = v();
    else if (a[i] === '--query') o.query = v();
    else if (a[i] === '--steps') o.steps = Number(v());
    else if (a[i] === '--every') o.every = Number(v());
    else throw new Error(`unknown option ${a[i]}`);
  }
  fs.mkdirSync(o.out, { recursive: true });
  const h = await start(o.dist ? { dist: path.resolve(o.dist) } : {});
  const s = await h.open(o.size);
  await s.load({ scene: 'custom', query: `${/(^|&)seed=/.test(o.query) ? '' : 'seed=3&'}skip=800&quality=3&palette=ink&${o.query}` });
  for (let step = 0; step < o.steps; step += 10) {
    await s.page.evaluate(() => { const st = window.battlebike.state; st.obstacles.length = 0; st.alive = true; });
    await s.step(10);
    if ((step + 10) % o.every) continue;
    const n = await s.page.evaluate(() => window.battlebike.view.roadside.shown);
    if (!n) continue;
    // (and the fights among them: duels.ts's pairs, fighter ids)
    const fights = await s.page.evaluate(() => window.battlebike.view.obstacles.duels.fighting);
    const file = path.join(o.out, `${o.size}-${String(step + 10).padStart(4, '0')}.png`);
    await s.shoot(file);
    console.log(file, `${n} shown`, fights.length ? `fighting ${JSON.stringify(fights)}` : '');
  }
  await h.close();
})().catch((e) => { console.error(e); process.exit(1); });
