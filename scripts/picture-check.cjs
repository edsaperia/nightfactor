#!/usr/bin/env node
/**
 * The picture check (Ed's housekeeping plan, question 505): a handful of fixed scenes drawn on the scene
 * harness (scripts/scene.cjs: a fixed clock, seeded random, so the same build draws the same pixels) and
 * compared with saved reference pictures, with a tolerance. It catches the regressions nobody asked for:
 * black patches, a missing city, the hyperspace ribbon seen from below.
 *
 *   node scripts/picture-check.cjs              draw the scenes and compare them with the references
 *   node scripts/picture-check.cjs --update     draw them and save them as the new references (frames-store)
 *
 *   --only city,wall   just these checks
 *   --refs DIR         references from a folder instead of the frames-store branch
 *   --out DIR          where the pictures, the differences and report.json go (default frames/picture-check)
 *   --dist DIR         a built game (default: build this checkout)
 *   --tol N            a pixel differs when a channel differs by more than N of 255 (default 40)
 *   --max F            a check fails when more than this share of its pixels differ (default 0.005: 0.5%)
 *   --no-push          with --update: save the references in <out>/ref but do not push them
 *
 * The references live on the frames-store branch (frames/picture-check/, never on main) and are fetched by
 * their raw URL. A failure writes <name>-diff.png (the differences in red over a darkened copy of the
 * reference) next to the new picture. When a change to the look is meant, run --update and say so in the PR.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { chromium } = require('playwright');
const { start } = require('./scene.cjs');

/** Each check: a scene, a size and the step it is shot at (60 a second). */
const CHECKS = [
  { name: 'city-phone', scene: 'city', size: 'phone', at: 120 },
  { name: 'wall-phone', scene: 'wall', size: 'phone', at: 190 },
  { name: 'river-phone', scene: 'river', size: 'phone', at: 330 },
  { name: 'hyperspace-phone', scene: 'hyperspace', size: 'phone', at: 640 },
  { name: 'pause-phone', scene: 'pause', size: 'phone', at: 30 },
  { name: 'hyperspace-desktop', scene: 'hyperspace', size: 'desktop', at: 640 },
];
const RAW = 'https://raw.githubusercontent.com/edsaperia/nightfactor/frames-store/frames/picture-check';

function args() {
  const a = process.argv.slice(2);
  const o = { out: path.join('frames', 'picture-check'), tol: 40, max: 0.005, push: true };
  for (let i = 0; i < a.length; i++) {
    const k = a[i];
    const v = () => a[++i];
    if (k === '--update') o.update = true;
    else if (k === '--only') o.only = v().split(',');
    else if (k === '--refs') o.refs = v();
    else if (k === '--out') o.out = v();
    else if (k === '--dist') o.dist = v();
    else if (k === '--tol') o.tol = Number(v());
    else if (k === '--max') o.max = Number(v());
    else if (k === '--no-push') o.push = false;
    else throw new Error(`unknown option ${k}`);
  }
  return o;
}

/** A reference picture: from --refs, or fetched from frames-store (curl, which goes through any proxy). */
function reference(o, file) {
  if (o.refs) {
    const p = path.join(o.refs, file);
    return fs.existsSync(p) ? fs.readFileSync(p) : null;
  }
  try {
    return execFileSync('curl', ['-fsSL', '--retry', '3', `${RAW}/${file}`], { maxBuffer: 64 << 20 });
  } catch {
    return null;
  }
}

/** In a plain page: compare two PNGs (base64) and draw the differences. */
async function compare(page, a, b, tol) {
  return page.evaluate(async ([a64, b64, t]) => {
    const load = async (s) => {
      const img = new Image();
      img.src = `data:image/png;base64,${s}`;
      await img.decode();
      return img;
    };
    const [ia, ib] = [await load(a64), await load(b64)];
    if (ia.width !== ib.width || ia.height !== ib.height) return { sizeDiffers: [ia.width, ia.height, ib.width, ib.height] };
    const w = ia.width;
    const h = ia.height;
    const px = (img) => {
      const c = new OffscreenCanvas(w, h);
      const g = c.getContext('2d');
      g.drawImage(img, 0, 0);
      return g.getImageData(0, 0, w, h).data;
    };
    const da = px(ia);
    const db = px(ib);
    const out = new ImageData(w, h);
    let differ = 0;
    let sum = 0;
    let maxDiff = 0;
    let box = null;
    for (let i = 0; i < w * h; i++) {
      const d = Math.max(Math.abs(da[i * 4] - db[i * 4]), Math.abs(da[i * 4 + 1] - db[i * 4 + 1]), Math.abs(da[i * 4 + 2] - db[i * 4 + 2]));
      sum += d;
      if (d > maxDiff) maxDiff = d;
      const o = out.data;
      if (d > t) {
        differ++;
        o[i * 4] = 255; o[i * 4 + 1] = 40; o[i * 4 + 2] = 40;
        const x = i % w;
        const y = Math.floor(i / w);
        if (!box) box = [x, y, x, y];
        else { box[0] = Math.min(box[0], x); box[1] = Math.min(box[1], y); box[2] = Math.max(box[2], x); box[3] = Math.max(box[3], y); }
      } else {
        o[i * 4] = da[i * 4] * 0.3; o[i * 4 + 1] = da[i * 4 + 1] * 0.3; o[i * 4 + 2] = da[i * 4 + 2] * 0.3;
      }
      o[i * 4 + 3] = 255;
    }
    let diffPng = null;
    if (differ) {
      const c = new OffscreenCanvas(w, h);
      c.getContext('2d').putImageData(out, 0, 0);
      const blob = await c.convertToBlob({ type: 'image/png' });
      const bytes = new Uint8Array(await blob.arrayBuffer());
      let s = '';
      for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      diffPng = btoa(s);
    }
    return { pixels: w * h, differ, share: differ / (w * h), meanDiff: sum / (w * h), maxDiff, box, diffPng };
  }, [a.toString('base64'), b.toString('base64'), tol]);
}

async function main() {
  const o = args();
  const t0 = Date.now();
  const checks = CHECKS.filter((c) => !o.only || o.only.includes(c.name) || o.only.includes(c.scene));
  fs.mkdirSync(o.out, { recursive: true });
  const h = await start({ dist: o.dist });
  const pages = {};
  const shots = {};
  for (const c of checks) {
    pages[c.size] ||= await h.open(c.size);
    const s = pages[c.size];
    await s.load({ scene: c.scene });
    await s.step(c.at);
    shots[c.name] = await s.shoot(path.join(o.out, `${c.name}.png`), 'png');
    if (s.errors.length) console.error(`${c.name}: page errors:\n  ${s.errors.join('\n  ')}`);
  }
  const version = h.browser.version();
  await h.close();

  if (o.update) {
    const ref = path.join(o.out, 'ref');
    fs.mkdirSync(ref, { recursive: true });
    for (const c of checks) fs.writeFileSync(path.join(ref, `${c.name}.png`), shots[c.name]);
    let commit = '?';
    try { commit = execFileSync('git', ['rev-parse', '--short', 'HEAD']).toString().trim(); } catch { /* not a clone */ }
    fs.writeFileSync(path.join(ref, 'manifest.json'), JSON.stringify({ commit, chromium: version, made: new Date().toISOString(), checks }, null, 1));
    console.log(`references saved in ${ref}`);
    if (o.only) console.log('(only some checks: pushing them replaces the whole frames/picture-check folder; push all of them, or use --refs)');
    else if (o.push) {
      execFileSync(path.join(__dirname, 'push-frames.sh'), [ref, 'picture-check'], { stdio: 'inherit' });
      console.log(`(raw URLs are cached for up to five minutes: until then compare with --refs ${ref})`);
    }
    return;
  }

  const browser = await chromium.launch();
  const page = await browser.newPage();
  const rows = [];
  let failed = 0;
  const manifest = reference(o, 'manifest.json');
  const refChromium = manifest ? JSON.parse(manifest.toString()).chromium : null;
  for (const c of checks) {
    const ref = reference(o, `${c.name}.png`);
    if (!ref) {
      rows.push({ name: c.name, result: 'no reference' });
      failed++;
      console.log(`${c.name}: no reference picture (run --update)`);
      continue;
    }
    const r = await compare(page, ref, shots[c.name], o.tol);
    if (r.sizeDiffers) {
      failed++;
      rows.push({ name: c.name, result: 'size differs', sizes: r.sizeDiffers });
      console.log(`${c.name}: FAIL, the picture is ${r.sizeDiffers[2]}x${r.sizeDiffers[3]}, the reference ${r.sizeDiffers[0]}x${r.sizeDiffers[1]}`);
      continue;
    }
    const ok = r.share <= o.max;
    if (!ok) failed++;
    if (r.diffPng) fs.writeFileSync(path.join(o.out, `${c.name}-diff.png`), Buffer.from(r.diffPng, 'base64'));
    else fs.rmSync(path.join(o.out, `${c.name}-diff.png`), { force: true });
    delete r.diffPng;
    rows.push({ name: c.name, result: ok ? 'pass' : 'FAIL', ...r });
    console.log(`${c.name}: ${ok ? 'pass' : 'FAIL'}, ${(r.share * 100).toFixed(2)}% of pixels differ (mean ${r.meanDiff.toFixed(2)}, most ${r.maxDiff})${r.box ? `, in ${r.box.join(',')}` : ''}`);
  }
  await browser.close();
  const seconds = (Date.now() - t0) / 1000;
  fs.writeFileSync(path.join(o.out, 'report.json'), JSON.stringify({ chromium: version, refChromium, tol: o.tol, max: o.max, seconds, checks: rows }, null, 1));
  if (refChromium && refChromium !== version) console.log(`(the references were drawn by Chromium ${refChromium}, this is ${version})`);
  console.log(`${failed ? `${failed} of ${checks.length} checks FAILED` : `all ${checks.length} checks pass`} in ${seconds.toFixed(0)} s; pictures and differences in ${o.out}`);
  process.exit(failed ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
