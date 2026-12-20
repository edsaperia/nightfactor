#!/usr/bin/env node
/**
 * How visible is a switch? (Ed, 2026-12-20: candidates that cut the riders' draws and the shader programs while changing
 * nothing a human would notice.) Draws the same scenes on the scene harness from one build, once as the game is and once
 * with the switch's address added, and compares every shot: the largest difference in any channel (0-255), the mean,
 * how many pixels differ at all and by more than 3 and 8 levels, and SSIM (on the luma, 8×8 windows; 1 is the same
 * picture). Also writes, for each shot, the default, the switch's and an amplified difference side by side.
 *
 *   node scripts/switch-diff.cjs --switch "ridermerge=1" [--dist DIR] [--out DIR] [--size phone,desktop] [--only city,pack]
 *                                [--set same|riders|all] [--json FILE]
 *
 *   --set same     the scenes of scripts/same-frames.cjs (the 55-frame set's scene shots)
 *   --set riders   scenes heavy with riders: every era's city, a pack of ten, the 2^20 convoy, the city's top end, the starfield
 *   --set all      both (default)
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { start } = require('./scene.cjs');

const B = 'seed=3&quality=3&palette=ink';
const SAME = [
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
const city = (n) => `${B}&score=${n}&skip=800`;
const RIDERS = [
  { name: 'pack-1024', scene: 'custom', query: city(1024), shots: [120, 240] },
  { name: 'convoy-2^20', scene: 'custom', query: city(1048576), shots: [120] },
  { name: 'top-2^33', scene: 'custom', query: city(8589934592), shots: [120] },
  { name: 'exo-1009', scene: 'custom', query: city(1009), shots: [120] },
  { name: 'hover-10007', scene: 'custom', query: city(10007), shots: [120] },
  { name: 'phase-1000003', scene: 'custom', query: city(1000003), shots: [120] },
  { name: 'light-10000019', scene: 'custom', query: city(10000019), shots: [120] },
  { name: 'starship-1e9', scene: 'custom', query: city(1000000007), shots: [120] },
  { name: 'starfield-2^52', scene: 'custom', query: `${B}&score=4503599627370496`, shots: [300] },
  { name: 'change-30-31', scene: 'custom', query: city(30), shots: [20, 40], inputs: { 5: ['up'] } },
];

function args() {
  const a = process.argv.slice(2);
  const o = { out: path.join('frames', 'switch'), sizes: ['phone', 'desktop'], set: 'all', only: null, json: null, dist: null, sw: null };
  for (let i = 0; i < a.length; i++) {
    const k = a[i];
    const v = () => a[++i];
    if (k === '--switch') o.sw = v();
    else if (k === '--dist') o.dist = v();
    else if (k === '--out') o.out = v();
    else if (k === '--size') o.sizes = v().split(',');
    else if (k === '--set') o.set = v();
    else if (k === '--only') o.only = v().split(',');
    else if (k === '--json') o.json = v();
    else throw new Error(`unknown option ${k}`);
  }
  if (!o.sw) throw new Error('--switch "name=value"');
  return o;
}

/** In the page: the statistics of two frames and a side-by-side picture (default | switch | difference ×16). */
async function compare(page, fa, fb, outFile) {
  const url = (f) => `data:image/png;base64,${fs.readFileSync(f).toString('base64')}`;
  const r = await page.evaluate(async ({ ua, ub }) => {
    const load = (u) => new Promise((res) => { const i = new Image(); i.onload = () => res(i); i.src = u; });
    const [ia, ib] = await Promise.all([load(ua), load(ub)]);
    const w = ia.width, h = ia.height;
    const px = (img) => { const c = new OffscreenCanvas(w, h); const g = c.getContext('2d'); g.drawImage(img, 0, 0); return g.getImageData(0, 0, w, h); };
    const da = px(ia).data, db = px(ib).data;
    let max = 0, sum = 0, any = 0, over3 = 0, over8 = 0;
    const side = new OffscreenCanvas(w * 3, h);
    const g = side.getContext('2d');
    g.drawImage(ia, 0, 0);
    g.drawImage(ib, w, 0);
    const diff = g.createImageData(w, h);
    const la = new Float32Array(w * h), lb = new Float32Array(w * h);
    for (let i = 0, p = 0; i < da.length; i += 4, p++) {
      let d = 0;
      for (let c = 0; c < 3; c++) { const x = Math.abs(da[i + c] - db[i + c]); sum += x; if (x > d) d = x; }
      if (d > max) max = d;
      if (d > 0) any++;
      if (d > 3) over3++;
      if (d > 8) over8++;
      const v = Math.min(255, d * 16);
      diff.data[i] = v; diff.data[i + 1] = v; diff.data[i + 2] = v; diff.data[i + 3] = 255;
      la[p] = 0.299 * da[i] + 0.587 * da[i + 1] + 0.114 * da[i + 2];
      lb[p] = 0.299 * db[i] + 0.587 * db[i + 1] + 0.114 * db[i + 2];
    }
    g.putImageData(diff, w * 2, 0);
    // SSIM on the luma, 8×8 windows stepped by 4
    const C1 = (0.01 * 255) ** 2, C2 = (0.03 * 255) ** 2;
    let ssim = 0, n = 0;
    for (let y = 0; y + 8 <= h; y += 4) for (let x = 0; x + 8 <= w; x += 4) {
      let ma = 0, mb = 0;
      for (let j = 0; j < 8; j++) for (let k = 0; k < 8; k++) { const q = (y + j) * w + x + k; ma += la[q]; mb += lb[q]; }
      ma /= 64; mb /= 64;
      let va = 0, vb = 0, cv = 0;
      for (let j = 0; j < 8; j++) for (let k = 0; k < 8; k++) { const q = (y + j) * w + x + k; const a = la[q] - ma, b = lb[q] - mb; va += a * a; vb += b * b; cv += a * b; }
      va /= 63; vb /= 63; cv /= 63;
      ssim += ((2 * ma * mb + C1) * (2 * cv + C2)) / ((ma * ma + mb * mb + C1) * (va + vb + C2));
      n++;
    }
    const blob = await side.convertToBlob({ type: 'image/png' });
    const buf = new Uint8Array(await blob.arrayBuffer());
    let bin = '';
    for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
    return { w, h, max, mean: sum / (w * h * 3), any, over3, over8, ssim: ssim / n, png: btoa(bin) };
  }, { ua: url(fa), ub: url(fb) });
  fs.writeFileSync(outFile, Buffer.from(r.png, 'base64'));
  delete r.png;
  return r;
}

async function main() {
  const o = args();
  fs.mkdirSync(o.out, { recursive: true });
  const list = (o.set === 'same' ? SAME : o.set === 'riders' ? RIDERS : [...SAME, ...RIDERS]).filter((s) => !o.only || o.only.includes(s.name));
  const h = await start({ dist: o.dist });
  const rows = [];
  try {
    const cmp = await (await h.browser.newContext()).newPage();
    for (const size of o.sizes) {
      const s = await h.open(size);
      for (const spec of list) {
        const files = {};
        for (const tag of ['default', 'switch']) {
          const query = [spec.query || '', tag === 'switch' ? o.sw : ''].filter(Boolean).join('&');
          await s.load({ scene: spec.scene, query });
          let at = 0;
          for (const n of spec.shots) {
            const inputs = {};
            for (const [k, v] of Object.entries(spec.inputs || {})) if (Number(k) >= at && Number(k) < n) inputs[Number(k) - at] = v;
            await s.step(n - at, { inputs });
            at = n;
            const f = path.join(o.out, `${spec.name}-${size}-${n}-${tag}.png`);
            await s.shoot(f);
            (files[n] ||= {})[tag] = f;
          }
          if (s.errors.length) console.error(spec.name, size, tag, s.errors.slice(0, 3));
        }
        for (const n of spec.shots) {
          const r = await compare(cmp, files[n].default, files[n].switch, path.join(o.out, `${spec.name}-${size}-${n}-side.png`));
          const row = { shot: `${spec.name}-${size}-${n}`, ...r, ssim: Number(r.ssim.toFixed(5)), mean: Number(r.mean.toFixed(4)) };
          rows.push(row);
          console.log(JSON.stringify(row));
        }
      }
      await s.close();
    }
  } finally {
    await h.close();
  }
  const px = rows.reduce((a, r) => a + r.w * r.h, 0);
  const summary = {
    switch: o.sw, shots: rows.length, identical: rows.filter((r) => r.any === 0).length,
    max: Math.max(...rows.map((r) => r.max)), meanOfMeans: Number((rows.reduce((a, r) => a + r.mean, 0) / rows.length).toFixed(4)),
    pixelsOver3: rows.reduce((a, r) => a + r.over3, 0), pixelsOver8: rows.reduce((a, r) => a + r.over8, 0), pixels: px,
    worstSsim: Math.min(...rows.map((r) => r.ssim)), meanSsim: Number((rows.reduce((a, r) => a + r.ssim, 0) / rows.length).toFixed(5)),
  };
  console.log(JSON.stringify(summary));
  if (o.json) fs.writeFileSync(o.json, JSON.stringify({ summary, rows }, null, 1));
}

main().catch((e) => { console.error(e); process.exit(1); });
