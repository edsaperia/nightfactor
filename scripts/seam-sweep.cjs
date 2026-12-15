#!/usr/bin/env node
/**
 * The seam sweep (Ed, 2026-12-15, question 675: "see if there are other bugs like this in similar situations"): rides
 * the places where two pieces of the road meet (joins, forks, merges, ramps, broken decks, rivers and their bridges,
 * hyperspace's strip) on the scene harness, reads the canvas straight from WebGL every few steps, and flags thin
 * near-black seams across the road: a run of near-black pixels a few rows tall, with brighter road just above and below
 * it (the black line of seed 99580's join was 0 between road of 20 to 40). Each flagged frame is saved (the seams'
 * rows and columns are in the JSON summary).
 *
 *   node scripts/seam-sweep.cjs [--dist DIR] [--out DIR] [--sizes phone75,phone1,desk1,desk75] [--only city,fork,...]
 *                               [--seeds 3,7,11] [--every 3] [--steps N]
 *
 * Sizes: phone75 (402x714 touch at ?scale=0.75), phone1 (the same at quality 0, 1x of the CSS size: ?scale=1),
 * desk1 (1280x720, ?scale=1), desk75 (1280x720, ?scale=0.75); all quality 0 with the light bloom, as the bottom levels.
 * A flag is a lead to look at, not a verdict: a shadow's thin edge can pass the test too; look at the saved frame.
 */
const fs = require('fs');
const path = require('path');
const { start } = require('./scene.cjs');

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const SIZES = {
  phone75: { width: 402, height: 714, scale: 3, touch: true, query: 'scale=0.75' },
  phone1: { width: 402, height: 714, scale: 3, touch: true, query: 'scale=1' },
  desk1: { width: 1280, height: 720, scale: 1, touch: false, query: 'scale=1' },
  desk75: { width: 1280, height: 720, scale: 1, touch: false, query: 'scale=0.75' },
};
/** Each situation: the address that puts it close ahead, and how many steps to ride through it. */
const SITUATIONS = {
  city: { query: 'score=30&skip=800', steps: 1500 },
  fork: { query: 'score=30&fork=split', steps: 700 },
  drop: { query: 'score=30&drop=near', steps: 700 },
  ramp: { query: 'score=30&ramp=near', steps: 500 },
  river: { query: 'score=30&river=near', steps: 700 },
  drawbridge: { query: 'score=1024&river=near&bridge=drawbridge', steps: 700 },
  hyperspace: { query: 'score=30&hyperspace=near', steps: 1400 },
  portal: { query: 'score=30&skip=800&join=portal', steps: 1500 },
  crumbled: { query: 'score=30&skip=800&join=crumbled', steps: 1500 },
  // Ed's join (question 675): seed 99580 played back to 2,260 m, its join at 2,321 m about step 70
  join99580: { query: 'replay=WF71JKY97VFERDH6S550RW5HJ4VZJ1S1CHE9751JN4KCN7K9S4CN0EGMHJ8S8XW6Y90GAM583V7JEWKEGAP2Y0QR18M72BQ5K269HHK8EE', steps: 110 },
};

/** Thin near-black seams in an RGBA canvas: rows (y) holding a run of near-black pixels with brighter road above and below. */
function seams(px, W, H) {
  const lum = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) lum[i] = 0.3 * px[i * 4] + 0.59 * px[i * 4 + 1] + 0.11 * px[i * 4 + 2];
  const minRun = Math.max(12, Math.round(W * 0.08));
  const gapRows = Math.max(3, Math.round(H / 180));
  const found = [];
  // (the lower half of the screen: the near road, where a seam is drawn at a size to see; the far road near the horizon
  // is a pixel or two of distant things, whose gaps pass the test without being a seam)
  for (let y = Math.round(H * 0.5); y < Math.round(H * 0.93); y++) {
    let run = 0, best = 0, bestEnd = 0;
    for (let x = Math.round(W * 0.03); x < Math.round(W * 0.97); x++) {
      const here = lum[y * W + x];
      const above = lum[(y - gapRows) * W + x];
      const below = lum[(y + gapRows) * W + x];
      const seam = here <= 1.5 && above >= 4.5 && below >= 4.5;
      run = seam ? run + 1 : 0;
      if (run > best) { best = run; bestEnd = x; }
    }
    if (best >= minRun) found.push({ y, x0: bestEnd - best + 1, x1: bestEnd, run: best });
  }
  // rows next to each other are one seam
  const merged = [];
  for (const f of found) {
    const last = merged[merged.length - 1];
    if (last && f.y - last.y1 <= 2) { last.y1 = f.y; last.run = Math.max(last.run, f.run); last.x0 = Math.min(last.x0, f.x0); last.x1 = Math.max(last.x1, f.x1); } else merged.push({ y0: f.y, y1: f.y, x0: f.x0, x1: f.x1, run: f.run });
  }
  return merged;
}

async function main() {
  const out = path.resolve(arg('out', path.join('frames', 'seam-sweep')));
  fs.mkdirSync(out, { recursive: true });
  const sizes = arg('sizes', 'phone75,desk1').split(',');
  const only = arg('only', Object.keys(SITUATIONS).join(',')).split(',');
  const seeds = arg('seeds', '3').split(',').map(Number);
  const every = Number(arg('every', '3'));
  const h = await start({ dist: arg('dist') });
  const report = [];
  for (const sizeName of sizes) {
    const size = SIZES[sizeName];
    const s = await h.open({ width: size.width, height: size.height, scale: size.scale, touch: size.touch });
    for (const name of only) {
      const sit = SITUATIONS[name];
      for (const seed of seeds) {
        const query = `seed=${seed}&${sit.query}&${size.query}&quality=0&bloom=lite&palette=ink`;
        await s.load({ scene: 'custom', query });
        const steps = Number(arg('steps', sit.steps));
        const flags = [];
        for (let at = every; at <= steps; at += every) {
          const r = await s.page.evaluate(([k, seamsSrc]) => {
            window.nfScene.step(k - 1, { draw: 'none' });
            window.nfScene.step(1);
            const R = window.battlebike.view.renderer;
            const gl = R.getContext();
            const W = gl.drawingBufferWidth, H = gl.drawingBufferHeight;
            const raw = new Uint8Array(W * H * 4);
            gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, raw);
            // (readPixels is bottom-up: flipped to screen rows)
            const px = new Uint8Array(W * H * 4);
            for (let y = 0; y < H; y++) px.set(raw.subarray((H - 1 - y) * W * 4, (H - y) * W * 4), y * W * 4);
            const found = (0, eval)(`(${seamsSrc})`)(px, W, H);
            const st = window.battlebike.state;
            // the frame itself only when something is found (it is large)
            return { W, H, found, png: found.length ? R.domElement.toDataURL('image/png') : null, dist: st.dist };
          }, [every, seams.toString()]);
          const found = r.found;
          if (found.length) {
            const file = `${sizeName}-${name}-seed${seed}-step${at}.png`;
            flags.push({ step: at, dist: Math.round(r.dist * 10) / 10, seams: found, file });
            fs.writeFileSync(path.join(out, file), Buffer.from(r.png.split(',')[1], 'base64'));
          }
        }
        report.push({ size: sizeName, situation: name, seed, steps, flagged: flags.length, flags });
        console.log(`${sizeName} ${name} seed ${seed}: ${flags.length} frames flagged${flags.length ? ` (steps ${flags.map((f) => f.step).join(', ')})` : ''}`);
        fs.writeFileSync(path.join(out, 'report.json'), JSON.stringify(report, null, 1));
      }
    }
    await s.close();
  }
  await h.close();
}

if (require.main === module) main().catch((e) => { console.error(e); process.exit(1); });
module.exports = { seams };
