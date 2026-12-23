#!/usr/bin/env node
/**
 * How much hyperspace flashes, for photosensitive players: rides it on a level, every frame drawn as the game draws it (arches, crashes,
 * lightning, lens and all), and counts flashes: over the whole picture; and, by riding the same again without the lightning, of what
 * the lightning alone adds. A pixel flashes as its light (relative luminance) rises by a tenth after falling by as much, the darker
 * under 0.8; what is counted is how many times a quarter or more of some ten degree square of the view did so within one second. The
 * usual limit is three. This is our own measure, not a certified test.
 *
 *   npm run build && node scripts/flashes.cjs [--dist dist] [--seconds 20] [--size 220x476,480x270] [--palette ink,pastel,coral] [--night storm] [--level 2] [--seed 6] [--score N] [--jobs 2]  [--whole (the picture alone: a build with no such sky)]
 */
'use strict';
const path = require('path');
const { start } = require('./scene.cjs');
const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const dist = path.resolve(arg('dist', 'dist')), seconds = Number(arg('seconds', 20)), score = Number(arg('score', 2100000006300063));

/** in the page: some frames ridden, and each one's light, a byte a pixel */
function ride([frames, level, score, dark]) {
  const b = window.battlebike, v = b.view, gl = v.renderer.getContext(), W = gl.drawingBufferWidth, H = gl.drawingBufferHeight, n = W * H;
  const k = (window.__fl ??= { f: 0, px: new Uint8Array(n * 4), first: b.state.factors.map((f) => ({ ...f })), lin: Float32Array.from({ length: 256 }, (_, i) => (i / 255 <= 0.04045 ? i / 255 / 12.92 : ((i / 255 + 0.055) / 1.055) ** 2.4)) });
  if (dark && !k.dark) {
    k.dark = true;
    const l = v.levelSky.lightning, old = l.update.bind(l);
    l.update = (...a) => { old(...a); l.group.visible = false; for (const g of v.levelSky.clouds.material.uniforms.uGlow.value) g.w = 0; };
  }
  const out = new Uint8Array(n * frames), bolts = [];
  for (let q = 0; q < frames; q++, k.f++) {
    const s = b.state, f = s.fork;
    if (s.alive && s.score !== score) { s.score = score; s.factors = k.first.map((x) => ({ ...x })); }
    if (f?.free && v.levelRoads.on?.halves && f.d - s.dist < 500 && f.d - s.dist > 60 && k.f % 12 === 0) {
      const h = v.levelRoads.on.halves, off = (x) => Math.abs(h[x].levels[1] - level), best = off('left') < off('right') ? 'left' : 'right';
      if ((s.lead + s.factors.length / 2 > f.boundary + 1 ? 'right' : 'left') !== best) window.nfScene.act(best);
    }
    window.__bench.step(1);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, k.px);
    v.renderer.resetState();
    bolts.push(v.levelSky ? v.levelSky.bolts.filter((a) => a.ahead > 0).length : 0);
    for (let i = 0; i < n; i++) out[q * n + i] = Math.round(255 * Math.min(1, 0.2126 * k.lin[k.px[i * 4]] + 0.7152 * k.lin[k.px[i * 4 + 1]] + 0.0722 * k.lin[k.px[i * 4 + 2]]));
  }
  let str = '';
  for (let i = 0; i < out.length; i += 32768) str += String.fromCharCode(...out.subarray(i, i + 32768));
  return { W, H, fov: v.camera.fov, bolts, light: btoa(str) };
}
/** The most times any quarter of a ten degree square flashed within one second. */
class Counter {
  constructor() { this.f = 0; this.most = 0; this.when = 0; this.over = 0; }
  frame(l, W, H, fov) {
    const n = W * H, k = this, R = 8;
    if (!k.low) { k.low = new Float32Array(n).fill(1); k.high = new Float32Array(n); k.up = new Uint8Array(n); k.rose = new Int32Array(n * R).fill(-999); k.many = new Uint8Array(n); }
    for (let i = 0; i < n; i++) {
      const x = l[i];
      if (k.up[i]) { if (x > k.high[i]) k.high[i] = x; if (x < k.high[i] - 0.1) { k.up[i] = 0; k.low[i] = x; } } else { if (x < k.low[i]) k.low[i] = x; if (x > k.low[i] + 0.1 && k.low[i] < 0.8) { k.up[i] = 1; k.high[i] = x; if (k.f > 5) { k.rose.copyWithin(i * R + 1, i * R, i * R + R - 1); k.rose[i * R] = k.f; } } }
    }
    if (++k.f % 6) return;
    // (each pixel's flashes in the last second, up to eight)
    for (let i = 0; i < n; i++) { let c = 0; while (c < R && k.rose[i * R + c] > k.f - 60) c++; k.many[i] = c; }
    const w = Math.round((10 / fov) * H), by = new Int32Array(R + 1);
    let most = 0;
    for (let y = 0; y + w <= H; y += w >> 1) for (let x = 0; x + w <= W; x += w >> 1) {
      by.fill(0);
      for (let j = y; j < y + w; j++) for (let i = x; i < x + w; i++) by[k.many[j * W + i]]++;
      let c = 0;
      for (let q = R; q > most; q--) if ((c += by[q]) >= 0.25 * w * w) { most = q; break; }
    }
    if (most > k.most) { k.most = most; k.when = k.f; }
    if (most > 3) k.over++;
  }
  get text() { return `${this.most}${this.most >= 8 ? ' or more' : ''} at most in a second${this.most > 3 ? `, over three for ${Math.round((100 * this.over) / Math.max(1, this.f / 6))}% of the time` : ''}`; }
}
(async () => {
  const queue = arg('size', '220x476,480x270').split(',').flatMap((size) => arg('palette', 'ink,pastel,coral').split(',').flatMap((palette) => arg('night', 'storm').split(',').map((night) => ({ size, palette, night }))));
  await Promise.all(Array.from({ length: Math.min(Number(arg('jobs', 2)), queue.length) }, async () => {
    const h = await start({ dist });
    while (queue.length) {
      const o = queue.shift(), level = Number(arg('level', 2)), pages = [];
      for (const dark of process.argv.includes('--whole') ? [false] : [false, true]) {
        const s = await h.open(o.size);
        await s.load({ scene: 'custom', query: `seed=${arg('seed', 6)}&score=${score}&hyperspace=near&quality=3&palette=${o.palette}&noHits&level=${level}&night=${o.night}` });
        for (let k = 0; k < Number(arg('skip', 8)); k++) { await s.step(60, { draw: 'none' }); await s.page.evaluate(() => window.__bench.waitForGrove()); }
        pages.push({ s, dark });
      }
      const whole = new Counter(), alone = new Counter();
      let bolts = 0, struck = 0;
      for (let k = 0; k < seconds * 4; k++) {
        const [a, b = a] = await Promise.all(pages.map(async ({ s, dark }) => { const r = await s.page.evaluate(`(${ride.toString()})(${JSON.stringify([15, level, score, dark])})`); await s.page.evaluate(() => window.__bench.waitForGrove()); return { ...r, light: Buffer.from(r.light, 'base64') }; }));
        const n = a.W * a.H, l = new Float32Array(n), d = new Float32Array(n);
        for (let q = 0; q < 15; q++) {
          for (let i = 0; i < n; i++) { l[i] = a.light[q * n + i] / 255; d[i] = Math.max(0, l[i] - b.light[q * n + i] / 255); }
          whole.frame(l, a.W, a.H, a.fov);
          alone.frame(d, a.W, a.H, a.fov);
          bolts = Math.max(bolts, a.bolts[q]);
          if (a.bolts[q]) struck++;
        }
      }
      console.log(`${o.size} ${o.palette} ${o.night}: ${pages.length > 1 ? `the lightning ${alone.text}; ` : ''}the whole picture ${whole.text}; ${seconds} s, up to ${bolts} bolts ahead, some for ${Math.round(struck / 60)} s`, pages.flatMap((p) => p.s.errors).slice(0, 2).join(' '));
      for (const p of pages) await p.s.close?.();
    }
    await h.close();
  }));
})().catch((e) => { console.error(e); process.exit(1); });
