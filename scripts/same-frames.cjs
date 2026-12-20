#!/usr/bin/env node
/**
 * Are two builds' pictures the same, byte for byte? (question 706, 2026-12-20: optimising the models with no visible
 * change.) Draws the same scenes on the scene harness and the same garage pages, under the bench's deterministic harness
 * (a fixed clock, Math.random seeded), from each build, and compares every shot's pixels.
 *
 *   node scripts/same-frames.cjs --before DIR --after DIR [--out DIR] [--only city,garage-tiny] [--size phone]
 *
 * Builds: `npx vite build --outDir DIR` on each checkout (or `--before main`: this script builds origin/main in a
 * worktree; `--only showroom-walls,showroom-cars` shoots only those of the showroom's sheets). Writes each shot as <name>-before.png / -after.png in --out (default frames/same) and, where they differ,
 * <name>-diff.png; exits 1 if any differ.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { start } = require('./scene.cjs');

const SHOTS = [
  // the scene harness's scenes (scene.cjs SCENES), and some of their own that show many models
  { name: 'city', scene: 'city', shots: [1, 240] },
  { name: 'wall', scene: 'wall', shots: [180] },
  { name: 'river', scene: 'river', shots: [200] },
  { name: 'fork', scene: 'fork', shots: [240] },
  { name: 'traffic', scene: 'traffic', shots: [120] },
  { name: 'hyperspace', scene: 'hyperspace', shots: [560] },
  { name: 'pause', scene: 'pause', shots: [30] },
  { name: 'cars-19', scene: 'custom', query: 'seed=5&score=19&skip=400&quality=3&palette=ink', shots: [60, 200] },
  { name: 'mechs-163', scene: 'custom', query: 'seed=3&score=163&skip=600&quality=3&palette=ink', shots: [60, 240] },
  { name: 'colossi', scene: 'custom', query: 'seed=7&score=1000003&skip=600&quality=3&palette=ink', shots: [60, 240] },
  { name: 'machines-89', scene: 'custom', query: 'seed=4&score=89&skip=600&quality=3&palette=ink', shots: [60, 240] },
];
// The garage's catalogue pages, drawn on the same fixed clock (garage.html; garageCatalogue.ts).
const GARAGE = ['tiny', 'small', 'cars', 'large', 'angles', 'across', 'wide', 'huge', 'machines', 'colossi', 'mechs', 'tanks', 'two', 'walls'].map((p) => ({ name: `garage-${p}`, garage: `catalogue&page=${p}` }))
  .concat([{ name: 'garage-ladder', garage: '' }, { name: 'garage-eras', garage: 'eras' }, { name: 'garage-obstacles', garage: 'obstacles' }])
  // The showroom's sheets (showroom.html; question 706), held still, each family's models in the game beside the new.
  .concat(['walls', 'mechs', 'tanks', 'crawlers', 'tiny', 'small', 'cars', 'large'].map((f) => ({ name: `showroom-${f}`, page: 'showroom.html', garage: `family=${f}&still` })));

function args() {
  const a = process.argv.slice(2);
  const o = { out: path.join('frames', 'same'), size: 'phone' };
  for (let i = 0; i < a.length; i++) {
    const k = a[i];
    const v = () => a[++i];
    if (k === '--before') o.before = v();
    else if (k === '--after') o.after = v();
    else if (k === '--out') o.out = v();
    else if (k === '--only') o.only = v().split(',');
    else if (k === '--size') o.size = v();
    else throw new Error(`unknown option ${k}`);
  }
  if (!o.before || !o.after) throw new Error('--before DIR --after DIR');
  return o;
}

async function shootAll(dist, o, tag) {
  const h = await start({ dist });
  const out = {};
  try {
    const s = await h.open(o.size);
    for (const spec of SHOTS) {
      if (o.only && !o.only.includes(spec.name)) continue;
      await s.load({ scene: spec.scene, query: spec.query });
      let at = 0;
      for (const n of spec.shots) {
        await s.step(n - at);
        at = n;
        const file = path.join(o.out, `${spec.name}-${n}-${tag}.png`);
        await s.shoot(file);
        out[`${spec.name}-${n}`] = file;
      }
      if (s.errors.length) console.error(spec.name, tag, s.errors.slice(0, 3));
    }
    const g = await h.open('desktop');
    for (const spec of GARAGE) {
      if (o.only && !o.only.includes(spec.name)) continue;
      await g.page.goto(`http://127.0.0.1:${h.port}/${spec.page ?? 'garage.html'}?${spec.garage}`);
      // (the page's modules load on the real clock; then a few frames on the fixed one, each drawn)
      await g.page.waitForFunction(() => !!window.__bench && document.readyState === 'complete', null, { timeout: 120000 });
      await g.page.waitForTimeout(300);
      await g.page.evaluate(() => window.__bench.step(3));
      const file = path.join(o.out, `${spec.name}-${tag}.png`);
      await g.shoot(file);
      out[spec.name] = file;
      if (g.errors.length) console.error(spec.name, tag, g.errors.slice(0, 3));
    }
  } finally {
    await h.close();
  }
  return out;
}

(async () => {
  const o = args();
  fs.mkdirSync(o.out, { recursive: true });
  const a = await shootAll(path.resolve(o.before), o, 'before');
  const b = await shootAll(path.resolve(o.after), o, 'after');
  const differ = [];
  for (const k of Object.keys(a)) {
    const same = b[k] && fs.readFileSync(a[k]).equals(fs.readFileSync(b[k]));
    console.log(same ? 'same  ' : 'DIFFER', k);
    if (!same) differ.push(k);
  }
  console.log(differ.length ? `${differ.length} of ${Object.keys(a).length} shots differ` : `all ${Object.keys(a).length} shots byte-identical`);
  process.exitCode = differ.length ? 1 : 0;
})().catch((e) => { console.error(e); process.exit(1); });
