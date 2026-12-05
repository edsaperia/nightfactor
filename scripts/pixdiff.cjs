#!/usr/bin/env node
/**
 * Compares two frames pixel by pixel (in Chromium, so it needs nothing beyond Playwright).
 *
 *   node scripts/pixdiff.cjs a.png b.png [amplified-diff.png] [--gain 16]
 *
 * Prints how many pixels differ, the largest difference in any channel (0-255),
 * a histogram of the differences, and the bounding box of the differing pixels.
 * The optional third file shows the differences amplified (by --gain, default 16)
 * over a darkened copy of the first frame.
 */
'use strict';
const { chromium } = require('playwright');
const fs = require('fs');

(async () => {
  const a = process.argv.slice(2);
  const gi = a.indexOf('--gain');
  const gain = gi >= 0 ? Number(a.splice(gi, 2)[1]) : 16;
  const [fa, fb, out] = a;
  const browser = await chromium.launch();
  const page = await browser.newPage();
  const url = (f) => `data:image/png;base64,${fs.readFileSync(f).toString('base64')}`;
  const r = await page.evaluate(async ({ ua, ub, gain, wantOut }) => {
    const load = (u) => new Promise((res) => { const i = new Image(); i.onload = () => res(i); i.src = u; });
    const [ia, ib] = await Promise.all([load(ua), load(ub)]);
    if (ia.width !== ib.width || ia.height !== ib.height) return { error: `sizes differ: ${ia.width}x${ia.height} vs ${ib.width}x${ib.height}` };
    const w = ia.width, h = ia.height;
    const px = (img) => { const c = new OffscreenCanvas(w, h); const g = c.getContext('2d'); g.drawImage(img, 0, 0); return g.getImageData(0, 0, w, h); };
    const da = px(ia).data, db = px(ib).data;
    const outC = new OffscreenCanvas(w, h);
    const og = outC.getContext('2d');
    const od = og.createImageData(w, h);
    let n = 0, max = 0;
    const hist = {};
    let x0 = w, y0 = h, x1 = -1, y1 = -1;
    for (let i = 0; i < w * h; i++) {
      let d = 0;
      for (let c = 0; c < 3; c++) d = Math.max(d, Math.abs(da[i * 4 + c] - db[i * 4 + c]));
      const k = i * 4;
      if (d > 0) {
        n++; max = Math.max(max, d);
        const b = d <= 2 ? '1-2' : d <= 4 ? '3-4' : d <= 8 ? '5-8' : d <= 16 ? '9-16' : d <= 32 ? '17-32' : '33+';
        hist[b] = (hist[b] || 0) + 1;
        const x = i % w, y = (i / w) | 0;
        x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
        od.data[k] = 255; od.data[k + 1] = Math.min(255, d * gain); od.data[k + 2] = Math.min(255, d * gain); od.data[k + 3] = 255;
      } else {
        od.data[k] = da[k] * 0.25; od.data[k + 1] = da[k + 1] * 0.25; od.data[k + 2] = da[k + 2] * 0.25; od.data[k + 3] = 255;
      }
    }
    let png = null;
    if (wantOut) {
      og.putImageData(od, 0, 0);
      const blob = await outC.convertToBlob({ type: 'image/png' });
      const bytes = new Uint8Array(await blob.arrayBuffer());
      let bin = '';
      for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      png = btoa(bin);
    }
    return { width: w, height: h, pixels: w * h, differ: n, maxDiff: max, histogram: hist, box: n ? [x0, y0, x1, y1] : null, png };
  }, { ua: url(fa), ub: url(fb), gain, wantOut: !!out });
  if (r.png) { fs.writeFileSync(out, Buffer.from(r.png, 'base64')); delete r.png; }
  console.log(JSON.stringify(r));
  await browser.close();
  process.exit(r.error ? 2 : 0);
})();
