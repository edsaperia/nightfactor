#!/usr/bin/env node
/**
 * How much hyperspace flashes, for photosensitive players: rides it on a level, every frame drawn as the game draws it (arches, crashes,
 * lightning, lens and all), and counts flashes: over the whole picture; and, by riding the same again without the lightning, of what
 * the lightning alone adds. A pixel flashes as its light (relative luminance) rises by a tenth after falling by as much, the darker
 * under 0.8; a flash is a quarter or more of some ten degree square of the view doing so within three frames. The usual limit is three
 * in any second. This is our own measure, not a certified test.
 *
 *   npm run build && node scripts/flashes.cjs [--dist dist] [--seconds 20] [--size 220x476,480x270] [--palette ink,pastel,coral] [--night storm] [--level 2] [--seed 6] [--score N] [--jobs 2] [--show]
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
class Counter {
  constructor() { this.f = 0; this.flashes = []; this.last = -99; this.widest = 0; }
  frame(l, W, H, fov) {
    const n = W * H, k = this;
    if (!k.low) { k.low = new Float32Array(n).fill(1); k.high = new Float32Array(n); k.up = new Uint8Array(n); k.rose = new Int32Array(n).fill(-99); }
    for (let i = 0; i < n; i++) {
      const x = l[i];
      if (k.up[i]) { if (x > k.high[i]) k.high[i] = x; if (x < k.high[i] - 0.1) { k.up[i] = 0; k.low[i] = x; } } else { if (x < k.low[i]) k.low[i] = x; if (x > k.low[i] + 0.1 && k.low[i] < 0.8) { k.up[i] = 1; k.high[i] = x; k.rose[i] = k.f; } }
    }
    const w = Math.round((10 / fov) * H);
    let most = 0;
    if (k.f >= 5) for (let y = 0; y + w <= H; y += w >> 1) for (let x = 0; x + w <= W; x += w >> 1) { let c = 0; for (let j = y; j < y + w; j++) for (let i = x; i < x + w; i++) if (k.rose[j * W + i] > k.f - 3) c++; most = Math.max(most, c / (w * w)); }
    k.widest = Math.max(k.widest, most);
    if (most >= 0.25) { if (k.f - k.last > 3) k.flashes.push(k.f); k.last = k.f; }
    k.f++;
  }
  get text() { const at = this.flashes; return `${Math.max(0, ...at.map((a) => at.filter((c) => c >= a && c < a + 60).length))} at most in a second (${at.length} in all, the widest ${Math.round(this.widest * 100)}% of a square${process.argv.includes('--show') ? `, at ${at.join(' ')}` : ''})`; }
}
(async () => {
  const queue = arg('size', '220x476,480x270').split(',').flatMap((size) => arg('palette', 'ink,pastel,coral').split(',').flatMap((palette) => arg('night', 'storm').split(',').map((night) => ({ size, palette, night }))));
  await Promise.all(Array.from({ length: Math.min(Number(arg('jobs', 2)), queue.length) }, async () => {
    const h = await start({ dist });
    while (queue.length) {
      const o = queue.shift(), level = Number(arg('level', 2)), pages = [];
      for (const dark of [false, true]) {
        const s = await h.open(o.size);
        await s.load({ scene: 'custom', query: `seed=${arg('seed', 6)}&score=${score}&hyperspace=near&quality=3&palette=${o.palette}&noHits&level=${level}&night=${o.night}` });
        for (let k = 0; k < Number(arg('skip', 8)); k++) { await s.step(60, { draw: 'none' }); await s.page.evaluate(() => window.__bench.waitForGrove()); }
        pages.push({ s, dark });
      }
      const whole = new Counter(), alone = new Counter();
      let bolts = 0, struck = 0;
      for (let k = 0; k < seconds * 4; k++) {
        const [a, b] = await Promise.all(pages.map(async ({ s, dark }) => { const r = await s.page.evaluate(`(${ride.toString()})(${JSON.stringify([15, level, score, dark])})`); await s.page.evaluate(() => window.__bench.waitForGrove()); return { ...r, light: Buffer.from(r.light, 'base64') }; }));
        const n = a.W * a.H, l = new Float32Array(n), d = new Float32Array(n);
        for (let q = 0; q < 15; q++) {
          for (let i = 0; i < n; i++) { l[i] = a.light[q * n + i] / 255; d[i] = Math.max(0, l[i] - b.light[q * n + i] / 255); }
          whole.frame(l, a.W, a.H, a.fov);
          alone.frame(d, a.W, a.H, a.fov);
          bolts = Math.max(bolts, a.bolts[q]);
          if (a.bolts[q]) struck++;
        }
      }
      console.log(`${o.size} ${o.palette} ${o.night}: the lightning ${alone.text}; the whole picture ${whole.text}; ${seconds} s, up to ${bolts} bolts ahead, some for ${Math.round(struck / 60)} s`, pages.flatMap((p) => p.s.errors).slice(0, 2).join(' '));
      for (const p of pages) await p.s.close?.();
    }
    await h.close();
  }));
})().catch((e) => { console.error(e); process.exit(1); });
