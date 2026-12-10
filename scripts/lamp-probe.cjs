#!/usr/bin/env node
/**
 * Does the street furniture stand still? (Ed, 2026-12-10: "I just saw some streetlights move between lanes, from right
 * fork to left fork".) Rides a scene on the scene harness (scene.cjs) and reads every lamp post's place each few steps
 * (`battlebike.lamps`), printing each move of a post that is in view, and a count. Moves more than 258 m ahead
 * (FURNITURE_UNSEEN, src/render/standStill.ts) are out in the far mist, not yet drawn, and allowed.
 *
 *   node scripts/lamp-probe.cjs --query "replay=CODE&replaylead=8" --steps 480 --every 3
 *   node scripts/lamp-probe.cjs --query "seed=3&score=30&fork=split" --steps 480 --inputs 80:right,160:left,240:right
 *
 *   --query   the address switches (a replay code with its spaces as dashes; `replaylead=S` plays its last S seconds)
 *   --steps N (480), --every N steps between reads (4), --inputs as scene.cjs's, --dist DIR a built game, --size desktop
 */
'use strict';
const { start } = require('./scene.cjs');
const UNSEEN = 258;
const o = { query: '', steps: 480, every: 4, inputs: '', size: 'desktop' };
for (let i = 2; i < process.argv.length; i += 2) o[process.argv[i].replace(/^--/, '')] = process.argv[i + 1];
(async () => {
  const h = await start({ dist: o.dist });
  const s = await h.open(o.size);
  await s.load({ scene: 'custom', query: `quality=3&palette=ink&${o.query}` });
  const steps = +o.steps, every = +o.every;
  const last = new Map();
  let seen = 0, far = 0;
  for (let n = 0; n < steps; n += every) {
    const ins = {};
    for (const e of o.inputs.split(',').filter(Boolean)) {
      const [k, a] = e.split(':');
      if (+k >= n && +k < n + every) (ins[+k - n] ||= []).push(a);
    }
    await s.step(every, { inputs: ins });
    const r = await s.page.evaluate(() => ({ lamps: window.battlebike.lamps, dist: window.battlebike.state.dist }));
    for (const l of r.lamps) {
      const ahead = l.D - r.dist;
      l.posts.forEach((p, j) => {
        const key = `${l.item}:${j}`;
        const prev = last.get(key);
        last.set(key, p);
        if (!p || !prev || ahead < 5) return;
        const move = Math.abs(p.x - prev.x) + Math.abs(p.y - prev.y);
        if (move < 0.05) return;
        if (ahead > UNSEEN) far++;
        else {
          seen++;
          console.log(`step ${n + every}: lamp ${l.item} post ${j}, ${ahead.toFixed(0)} m ahead, moved from (${prev.x.toFixed(2)}, ${prev.y.toFixed(2)}) to (${p.x.toFixed(2)}, ${p.y.toFixed(2)})`);
        }
      });
    }
  }
  console.log(`${seen} moves of lamps in view; ${far} out in the far mist (not drawn)`);
  await h.close();
})();
