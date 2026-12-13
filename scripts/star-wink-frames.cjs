#!/usr/bin/env node
/**
 * The starfield's stars winking in at the transition (Ed, 2026-12-13; hyperspace.ts STARS): rides into hyperspace's
 * mountains just below the transition, moves the transition under the number (view.t.starfieldAt, the rules' own
 * tuning, for looking only), and shoots the wink-in across its second, then the starfield just after the transition,
 * mid-way and near the ceiling.
 *
 *   node scripts/star-wink-frames.cjs [--size phone] [--out frames/star-wink] [--dist DIR]
 */
const fs = require('fs');
const path = require('path');
const { start } = require('./scene.cjs');

const args = process.argv.slice(2);
const opt = (k, d) => (args.includes(k) ? args[args.indexOf(k) + 1] : d);
const out = opt('--out', path.join('frames', 'star-wink'));
const size = opt('--size', 'phone');
fs.mkdirSync(out, { recursive: true });

(async () => {
  const h = await start({ dist: opt('--dist') });
  const s = await h.open(size);
  const shoot = (name) => s.shoot(path.join(out, `${name}-${size}.png`));
  // The mountains, just below the transition (10^13), in the void from about step 400.
  await s.load({ scene: 'hyperspace', score: 9000000000037, query: 'autopilot=1' });
  await s.step(520, { draw: 'last' });
  await shoot('0-before');
  // The transition comes under the number: the stars wink in over the next second (60 steps).
  await s.page.evaluate(() => { window.battlebike.view.t.starfieldAt = window.battlebike.state.score * 0.999; });
  let at = 0;
  for (const n of [1, 6, 15, 30, 45, 60, 90, 180]) {
    await s.step(n - at, { draw: 'last' });
    at = n;
    await shoot(`1-wink-${String(n).padStart(3, '0')}`);
  }
  // Mid-starfield and near the ceiling: the stage set (?stars=), the same ride.
  for (const [name, stage] of [['2-mid', 0.5], ['3-late', 0.8], ['4-near-ceiling', 0.97]]) {
    await s.load({ scene: 'hyperspace', score: 9000000000037, query: `autopilot=1&stars=${stage}` });
    await s.step(520, { draw: 'none' });
    await s.page.evaluate(() => { window.battlebike.view.t.starfieldAt = window.battlebike.state.score * 0.999; });
    await s.step(120, { draw: 'last' });
    await shoot(name);
  }
  if (s.errors.length) console.error(`page errors:\n  ${s.errors.join('\n  ')}`);
  await h.close();
  console.log(`saved in ${out}`);
})().catch((e) => { console.error(e); process.exit(1); });
