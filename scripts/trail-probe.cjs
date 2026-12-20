#!/usr/bin/env node
/**
 * The trail probe: rides a scene on the scene harness with lane changes and, every step, measures how far each
 * bike's tail-light streak (src/render/trail.ts) starts from the tail light as drawn (the bike's own world
 * matrix: its lane's roll and turn, its own lean and nose; riders mid-trick are skipped, their streak leaves the trick
 * out on purpose). Prints the worst and mean gap sideways, and the worst in height, in centimetres; --rows every step.
 *
 *   node scripts/trail-probe.cjs [--scene city] [--fps 30] [--query speed=150] [--inputs 30:left,60:right] [--steps 200] [--dist DIR]
 */
'use strict';
const { start } = require('./scene.cjs');

function arg(name, def) {
  const i = process.argv.indexOf('--' + name);
  return i >= 0 ? process.argv[i + 1] : def;
}

(async () => {
  const scene = arg('scene', 'city');
  const query = arg('query', '');
  const steps = Number(arg('steps', 240));
  const inputs = {};
  for (const p of arg('inputs', '30:left,70:right,74:right,120:left,160:right').split(',')) {
    const [k, a] = p.split(':');
    (inputs[k] ??= []).push(a);
  }
  const h = await start({ dist: arg('dist') });
  const s = await h.open(arg('size', 'phone'));
  // --fps 30: the fixed clock at that rate (a slow phone), for this page from its next load
  if (arg('fps')) await s.page.addInitScript((fps) => { window.__benchFps = fps; }, Number(arg('fps')));
  await s.load({ scene, query });
  const out = await s.page.evaluate(({ steps, inputs }) => {
    const v = window.battlebike.view;
    const rows = [];
    const parted = []; // [step, slot, rider, gap in metres] wherever a streak starts 2 cm or more from its light
    for (let i = 0; i < steps; i++) {
      for (const a of inputs[i] || []) window.nfScene.act(a);
      window.nfScene.step(1, { draw: 'none' });
      v.scene.updateMatrixWorld();
      let worst = 0;
      let worstY = 0;
      for (const slot of v.slots) {
        for (const r of slot.pack) {
          if (!r.trail.mesh.visible || r.old || slot.untrick?.on) continue;
          const g = r.bike.group;
          const sc = r.bike.spec.scale;
          const t = r.bike.tailLight;
          const lx = t.x / sc, ly = t.y / sc, lz = (t.z + 0.05) / sc;
          const e = g.matrixWorld.elements;
          const wx = e[0] * lx + e[4] * ly + e[8] * lz + e[12];
          const wy = e[1] * lx + e[5] * ly + e[9] * lz + e[13];
          const p = r.trail.mesh.geometry.getAttribute('position').array;
          const tx = (p[0] + p[3]) / 2;
          const ty = p[1];
          if (Math.abs(tx - wx) > 0.02) parted.push([i, v.slots.indexOf(slot), slot.pack.indexOf(r), +(tx - wx).toFixed(3)]);
          worst = Math.max(worst, Math.abs(tx - wx));
          worstY = Math.max(worstY, Math.abs(ty - wy));
        }
      }
      rows.push({ i, x: worst, y: worstY, lean: v.slots[0]?.rollNow ?? 0 });
    }
    return { rows, parted };
  }, { steps, inputs }).then((o) => {
    if (o.parted.length) console.log('parted (step, slot, rider, metres):', JSON.stringify(o.parted.slice(0, 20)));
    return o.rows;
  });
  const max = Math.max(...out.map((r) => r.x));
  const mean = out.reduce((a, r) => a + r.x, 0) / out.length;
  const maxY = Math.max(...out.map((r) => r.y));
  const at = out.find((r) => r.x === max);
  console.log(JSON.stringify({ scene, query, sideways_cm: { worst: +(max * 100).toFixed(1), mean: +(mean * 100).toFixed(2), atStep: at.i, leanThen: +at.lean.toFixed(3) }, height_cm: +(maxY * 100).toFixed(1) }));
  if (process.argv.includes('--rows')) for (const r of out) console.log(r.i, (r.x * 100).toFixed(1), (r.y * 100).toFixed(1), r.lean.toFixed(3));
  await h.close();
})();
