#!/usr/bin/env node
/**
 * The sight-line check (Ed, 2026-12-15, questions 654 and 656; `npm run sight`, run by builders, not in CI): rides the
 * bench's bot (a swipe up every 1.5 s, a lane change now and then; nothing harms the bikes) at 1920x1080 over seeds 1 to 3
 * from 30, 2310 and 1024, 30 s each, reading View.sightReport every frame, and fails if your settled riders (no machine
 * changing, none leaving or right at the camera) hide SHARE or more of the road 60 to 150 m ahead in the formation's lanes
 * for a quarter of a second or more, outside jumps and drawbridges (Ed: "It's fine for this to happen during jumps and
 * drawbridges"). Every landscape screen frames alike (the rig knows only portrait or landscape), so one size stands for them.
 *
 *   npm run sight [-- --query sightfloor=0] [--seeds 1,2,3] [--scores 30,2310,1024] [--secs 30] [--size 1920x1080] [--dist DIR]
 */
const { start } = require('./scene.cjs');

const args = process.argv.slice(2);
const opt = (k, d) => (args.includes(k) ? args[args.indexOf(k) + 1] : d);
const seeds = opt('--seeds', '1,2,3').split(',').map(Number);
const scores = opt('--scores', '30,2310,1024').split(',').map(Number);
const secs = Number(opt('--secs', '30'));
const size = opt('--size', '1920x1080');
const extra = opt('--query', '');
/** the share of the road's samples hidden that counts, and the frames in a row it must last (a quarter of a second) */
const SHARE = 0.3;
const RUN = 15;

function ride([n, share, run]) {
  window.__benchBot = true;
  const bb = window.battlebike;
  const out = { frames: 0, episodes: [], lifted: 0, liftMax: 0 };
  let streak = [];
  const close = () => {
    if (streak.length >= run) out.episodes.push({ from: streak[0].frame, frames: streak.length, worst: streak.reduce((m, x) => (x.cover > m.cover ? x : m)) });
    streak = [];
  };
  for (let i = 0; i < n; i++) {
    window.nfScene.step(1, { draw: 'none' });
    const st = bb.state;
    if (!st.alive) { close(); continue; }
    const r = bb.view.sightReport(st);
    if (r.jump || r.drawbridge) { close(); continue; }
    out.frames++;
    if (r.lift > 0.01) out.lifted++;
    out.liftMax = Math.max(out.liftMax, r.lift);
    if (r.settledCover >= share) streak.push({ frame: window.__bench.frame, cover: +r.settledCover.toFixed(2), camHeight: +r.camHeight.toFixed(2), bikes: st.factors.length, dist: Math.round(st.dist) });
    else close();
  }
  close();
  return out;
}

(async () => {
  const h = await start({ dist: opt('--dist') });
  const s = await h.open(size);
  let failed = 0;
  let frames = 0;
  for (const seed of seeds) {
    for (const score of scores) {
      await s.load({ scene: 'custom', query: `seed=${seed}&score=${score}&quality=0&palette=ink&autopilot=1${extra ? `&${extra}` : ''}` });
      const r = await s.page.evaluate(ride, [secs * 60, SHARE, RUN]);
      frames += r.frames;
      failed += r.episodes.length;
      console.log(`seed ${seed} from ${score}: ${r.episodes.length} sustained (${r.frames} frames checked; camera lifted in ${(100 * r.lifted / Math.max(1, r.frames)).toFixed(0)}% of them, at most ${r.liftMax.toFixed(2)} m)`);
      for (const e of r.episodes) console.log(`  frame ${e.from}, ${(e.frames / 60).toFixed(2)} s: ${JSON.stringify(e.worst)}`);
      if (s.errors.length) { console.log(`  page errors: ${s.errors.join('; ')}`); failed++; }
    }
  }
  await h.close();
  console.log(`${failed ? 'FAIL' : 'ok'}: ${failed} times the riders hid the road ahead for a quarter of a second or more (${frames} frames at ${size}${extra ? `, ${extra}` : ''})`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
