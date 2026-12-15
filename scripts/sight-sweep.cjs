#!/usr/bin/env node
/**
 * The sight line over the riders (Ed, 2026-12-15: "On wide screens the camera can get very low in some situations, to the
 * extent that your formation blocks the road ahead. How can we find these and prevent this from happening?"): rides the
 * bench's bot (a swipe up every 1.5 s, a lane change now and then; nothing harms the bikes) over seeds and starting
 * numbers at each screen size, and reads View.sightReport every frame: how much of the road 60 to 150 m ahead in the
 * formation's lanes the riders hide, the camera's height over the road and how far it looks down. Jumps and drawbridges
 * are left out (Ed, question 654). Writes <out>/sight.json (every flagged frame and each run's summary).
 *
 *   node scripts/sight-sweep.cjs [--sizes 1920x1080,2560x1080,1440x900@2,402x714t] [--seeds 1,2,3] [--secs 60]
 *        [--scores 30,2310,1024] [--hyper 10010000005005] [--flag 0.3] [--out frames/sight] [--dist DIR]
 */
const fs = require('fs');
const path = require('path');
const { start } = require('./scene.cjs');

const args = process.argv.slice(2);
const opt = (k, d) => (args.includes(k) ? args[args.indexOf(k) + 1] : d);
const sizes = opt('--sizes', '1920x1080,2560x1080,1440x900@2,402x714t').split(',');
const seeds = opt('--seeds', '1,2,3').split(',').map(Number);
const scores = opt('--scores', '30,2310,30030,1024,999983').split(',').filter(Boolean).map(Number);
const hyper = opt('--hyper', '10010000005005,30030000000019').split(',').filter(Boolean).map(Number);
const secs = Number(opt('--secs', '60'));
const flag = Number(opt('--flag', '0.3'));
const out = opt('--out', path.join('frames', 'sight'));
fs.mkdirSync(out, { recursive: true });

/** In the page: n steps undrawn, the sight report read after each; the flagged frames and a summary back. */
function ride([n, flagAt]) {
  window.__benchBot = true;
  const bb = window.battlebike;
  const flagged = [];
  const sum = { frames: 0, excluded: 0, over: 0, worst: 0, lowest: 99, coverSum: 0 };
  for (let i = 0; i < n; i++) {
    window.nfScene.step(1, { draw: 'none' });
    const st = bb.state;
    if (!st.alive) continue;
    const r = bb.view.sightReport(st);
    sum.frames++;
    if (r.jump || r.drawbridge) { sum.excluded++; continue; }
    sum.coverSum += r.cover;
    sum.lowest = Math.min(sum.lowest, r.camHeight);
    if (r.cover > sum.worst) sum.worst = r.cover;
    if (r.cover >= flagAt || r.lanesBlocked > 0) {
      sum.over++;
      flagged.push({
        frame: window.__bench.frame, t: +(window.__bench.frame / 60).toFixed(2), dist: Math.round(st.dist), score: st.score,
        bikes: st.factors.length, riders: r.riders, pack: Math.max(...st.factors.map((f) => f.e)), speed: Math.round(st.speed),
        cover: +r.cover.toFixed(2), lanesBlocked: r.lanesBlocked, camHeight: +r.camHeight.toFixed(2), lookDown: +r.lookDown.toFixed(1),
        hyper: +r.hyper.toFixed(2), fork: r.fork, packDepth: +r.packDepth.toFixed(1), skirt: +r.skirt.toFixed(2), fit: +r.fit.toFixed(1),
        tallest: +r.tallest.toFixed(2), nearest: +r.nearest.toFixed(1),
        moods: Object.fromEntries(Object.entries(r.moods).filter(([, v]) => v > 0.05).map(([k, v]) => [k, +v.toFixed(2)])),
        offsets: Object.fromEntries(Object.entries(r.offsets).map(([k, v]) => [k, +v.toFixed(2)])),
      });
    }
  }
  return { flagged, sum };
}

(async () => {
  const h = await start({ dist: opt('--dist') });
  const report = { flag, secs, runs: [] };
  for (const sizeName of sizes) {
    const [wh, sc] = sizeName.split('@');
    const s = await h.open(wh, { scale: sc ? Number(sc) : 1 });
    const runs = [
      ...seeds.flatMap((seed) => scores.map((score) => ({ seed, score, query: `seed=${seed}&score=${score}&quality=0&palette=ink&autopilot=1` }))),
      ...seeds.flatMap((seed) => hyper.map((score) => ({ seed, score, query: `seed=${seed}&score=${score}&quality=0&palette=ink&autopilot=1&hyperspace=near` }))),
    ];
    for (const run of runs) {
      await s.load({ scene: 'custom', query: run.query });
      const all = { flagged: [], sum: null };
      for (let left = secs * 60; left > 0; left -= 600) {
        const r = await s.page.evaluate(ride, [Math.min(600, left), flag]);
        all.flagged.push(...r.flagged);
        if (!all.sum) all.sum = r.sum;
        else for (const k of Object.keys(r.sum)) all.sum[k] = k === 'worst' ? Math.max(all.sum[k], r.sum[k]) : k === 'lowest' ? Math.min(all.sum[k], r.sum[k]) : all.sum[k] + r.sum[k];
      }
      const mean = all.sum.frames - all.sum.excluded > 0 ? all.sum.coverSum / (all.sum.frames - all.sum.excluded) : 0;
      console.log(`${sizeName} seed ${run.seed} from ${run.score}${run.query.includes('hyperspace') ? ' (hyperspace)' : ''}: ${all.sum.over}/${all.sum.frames - all.sum.excluded} frames flagged, worst ${all.sum.worst.toFixed(2)}, mean ${mean.toFixed(3)}, lowest camera ${all.sum.lowest.toFixed(2)} m${s.errors.length ? `, ${s.errors.length} page errors` : ''}`);
      report.runs.push({ size: sizeName, ...run, summary: { ...all.sum, mean }, flagged: all.flagged, errors: [...s.errors] });
    }
    await s.close();
  }
  fs.writeFileSync(path.join(out, 'sight.json'), JSON.stringify(report));
  await h.close();
})().catch((e) => { console.error(e); process.exit(1); });
