#!/usr/bin/env node
/**
 * Flashes, counted by the published rule (WCAG 2.2, success criterion 2.3.1), as near as it can be computed from the drawn picture, for
 * photosensitive players: rides hyperspace with every frame drawn as the game draws it (arches, lightning, lens and all). By the rule:
 *
 *   a general flash   a pair of opposing changes of relative luminance of a tenth or more, the darker state under 0.80
 *   a red flash       a pair of opposing changes to and from a saturated red (R / (R + G + B) of 0.8 or more, in linear light), the two
 *                     states more than 0.2 apart in CIE 1976 u'v'
 *   how much of it    counts only as a quarter or more of some ten degree field changes the same way AT ONCE, within one frame (`--window` for more):
 *                     341 x 256 of a 1024 x 768 screen (the rule's own estimate), either way up; on a phone, of its CSS pixels
 *
 * More than three in any one second fails (exit 1). Ours, not a certified test. (The first `npm run flashes`, until 2026-12-23, added up
 * each pixel's own flashes though they came at different moments, so it said "over three" of rides on which nothing flashes together.)
 *
 *   npm run build && npm run flashes                      the rides below: an arch the riders fill, the storm, each palette
 *   node scripts/flash-wcag.cjs --level 2 --seed 6        one ride [--dist dist] [--secs 10] [--skip 360 (frames ridden first, undrawn)] [--night layers] [--palette ink]
 *                                                         [--score N] [--size 220x476] [--query '&x=1'] [--hits (nothing steers round, crashes and all)] [--cross N (this number, a second in)]
 *   --arches                                              ridden into every arch, by as many bikes as fill it (else nothing steers for one, and the worst goes unseen)
 *   --hide arch_chevrons                                  without what has a name that begins so (_ for a space, | between several)
 *   --look '{"grain":0}'                                  with these settings of the debug panel
 */
'use strict';
const path = require('path');
const { start } = require('./scene.cjs');
const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const has = (k) => process.argv.includes(`--${k}`);

const MANY = 2100000006300063;
const one = ['level', 'seed', 'night', 'palette', 'score', 'cross', 'query'].some(has);
const base = { level: Number(arg('level', 2)), seed: Number(arg('seed', 6)), night: arg('night', 'layers'), palette: arg('palette', 'ink'), score: Number(arg('score', MANY)), secs: Number(arg('secs', 10)), skip: Number(arg('skip', 360)), size: arg('size', '220x476') };
const rides = one ? [base] : [
  { ...base },
  { ...base, night: 'storm', palette: 'pastel' },
  { ...base, level: 1, night: 'storm' },
  { ...base, level: 0, palette: 'coral' },
  { ...base, size: '480x270' },
];

/** in the page: a meter that is given each frame as it is drawn */
function meter({ css, cell: C, win }) {
  const v = window.battlebike.view, gl = v.renderer.getContext(), PW = gl.drawingBufferWidth, PH = gl.drawingBufferHeight;
  const W = Math.floor(PW / C), H = Math.floor(PH / C), n = W * H, px = new Uint8Array(PW * PH * 4), NEVER = -999;
  const lin = Float32Array.from({ length: 256 }, (_, i) => (i / 255 <= 0.04045 ? i / 255 / 12.92 : ((i / 255 + 0.055) / 1.055) ** 2.4));
  const k = H > W ? W / css : W / 1024;
  const fields = [[341, 256], [256, 341]].map(([a, b]) => [Math.min(W, Math.round(a * k)), Math.min(H, Math.round(b * k))]);
  const at = () => new Int32Array(n).fill(NEVER);
  // (each pixel's last turn, the way it went, and the frames it last rose, fell, turned red and turned from red)
  const ext = new Float32Array(n).fill(-1), dir = new Int8Array(n), rose = at(), fell = at(), toRed = at(), fromRed = at();
  const U = new Float32Array(n), V = new Float32Array(n), wasRed = new Uint8Array(n);
  const sum = new Float64Array((W + 1) * (H + 1));
  const kinds = { general: [rose, fell], red: [toRed, fromRed] };
  const M = { frames: 0, got: {} };
  for (const t in kinds) M.got[t] = { most: 0, when: 0, where: null, over: 0, area: 0, fields: new Map() };
  const count = (t, d, since) => {
    const g = M.got[t], a = kinds[t][d > 0 ? 0 : 1], f = M.frames;
    for (let y = 0; y < H; y++) { let r = 0; for (let x = 0; x < W; x++) { if (a[y * W + x] > since) r++; sum[(y + 1) * (W + 1) + x + 1] = sum[y * (W + 1) + x + 1] + r; } }
    let over = false;
    fields.forEach(([w, h], b) => {
      const sx = Math.max(1, w >> 2), sy = Math.max(1, h >> 2);
      for (let y0 = 0; ; y0 += sy) {
        const y = Math.min(y0, H - h);
        for (let x0 = 0; ; x0 += sx) {
          const x = Math.min(x0, W - w);
          const share = (sum[(y + h) * (W + 1) + x + w] - sum[y * (W + 1) + x + w] - sum[(y + h) * (W + 1) + x] + sum[y * (W + 1) + x]) / (w * h);
          if (share > g.area) g.area = share;
          if (share >= 0.25) {
            const id = b * 1e8 + y * 1e4 + x;
            let e = g.fields.get(id);
            if (!e) g.fields.set(id, (e = { d: 0, at: [] }));
            if (e.d !== d) {
              e.d = d;
              e.at = e.at.filter((q) => q > f - 60);
              e.at.push(f);
              const flashes = e.at.length >> 1;
              if (flashes > g.most) Object.assign(g, { most: flashes, when: f, where: [x / W, y / H, w / W, h / H] });
              if (flashes > 3) over = true;
            }
          }
          if (x === W - w) break;
        }
        if (y === H - h) break;
      }
    });
    if (over) g.over++;
  };
  M.frame = () => {
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.readPixels(0, 0, PW, PH, gl.RGBA, gl.UNSIGNED_BYTE, px);
    v.renderer.resetState();
    const f = M.frames;
    for (let i = 0; i < n; i++) {
      let R = 0, G = 0, B = 0;
      const cx = (i % W) * C, cy = Math.floor(i / W) * C;
      for (let b = 0; b < C; b++) for (let a = 0; a < C; a++) { const j = ((cy + b) * PW + cx + a) * 4; R += lin[px[j]]; G += lin[px[j + 1]]; B += lin[px[j + 2]]; }
      R /= C * C; G /= C * C; B /= C * C;
      const L = 0.2126 * R + 0.7152 * G + 0.0722 * B;
      if (ext[i] < 0) ext[i] = L;
      const d = dir[i];
      if (d >= 0) { if (L > ext[i]) ext[i] = L; else if (ext[i] - L >= 0.1 && L < 0.8) { dir[i] = -1; ext[i] = L; fell[i] = f; } }
      if (d <= 0) { if (L < ext[i]) ext[i] = L; else if (L - ext[i] >= 0.1 && ext[i] < 0.8) { dir[i] = 1; ext[i] = L; rose[i] = f; } }
      const s = R + G + B, red = s > 0.02 && R / s >= 0.8 ? 1 : 0;
      const X = 0.4124 * R + 0.3576 * G + 0.1805 * B, Z = 0.0193 * R + 0.1192 * G + 0.9505 * B, D = X + 15 * L + 3 * Z;
      const u = D > 1e-3 ? (4 * X) / D : 0.1978, w = D > 1e-3 ? (9 * L) / D : 0.4683;
      if (red !== wasRed[i]) { if (Math.hypot(u - U[i], w - V[i]) > 0.2) { (red ? toRed : fromRed)[i] = f; wasRed[i] = red; U[i] = u; V[i] = w; } } else { U[i] = u; V[i] = w; }
    }
    if (f < 2) for (const a of [rose, fell, toRed, fromRed]) a.fill(NEVER);
    else for (const t in kinds) { count(t, 1, f - win); count(t, -1, f - win); }
    M.frames++;
  };
  M.report = () => Object.fromEntries(Object.entries(M.got).map(([t, g]) => [t, { most: g.most, when: g.when, where: g.where, over: g.over, area: g.area }]));
  window.__meter = M;
}

/** in the page: before each step, as many bikes as the next arch is wide, steered into it */
function fill(n) {
  const s = window.battlebike.state;
  const a = s.ramps.filter((r) => r.arch && !r.passed && r.away === undefined && r.d > s.dist && r.d - s.dist < 1100).sort((x, y) => x.d - y.d)[0];
  if (!s.alive) return;
  const span = a?.span ?? Math.max(4, s.factors.length);
  // (nor may a hit on the way take the number down, and the ride out of hyperspace)
  if ((a && s.factors.length !== span) || s.score < n / 2) {
    // (the first primes, one a bike, the last a large one: a number of the same size however many ride)
    const ps = [2, 3, 5, 7, 11, 13, 17, 19, 23, 29].slice(0, span - 1), k = ps.reduce((x, y) => x * y, 1), prime = (x) => { for (let i = 2; i * i <= x; i++) if (x % i === 0) return false; return true; };
    let p = Math.floor(n / k);
    while (!prime(p)) p++;
    s.factors = [...ps, p].map((q) => ({ p: q, e: 1 }));
    s.score = k * p;
    s.peak = Math.max(s.peak, s.score);
  }
  if (!a) return;
  const to = s.facing > 0 ? a.lane : a.lane + a.span - 1;
  if (s.lead !== to && window.__bench.frame % 6 === 0) window.nfScene.act(s.lead < to ? 'right' : 'left');
}

/** in the page: a quarter of a second, kept on its level and at its number, each frame drawn and measured */
async function ride({ score, level, hide, cross, look, k, arches }) {
  const b = window.battlebike, v = b.view, K = (window.__ride ??= { first: b.state.factors.map((f) => ({ ...f })), width: b.state.archScored, before: b.state.ramps.filter((r) => r.passed).map((r) => r.id) });
  if (cross && k === 4) { b.state.score = cross; b.state.peak = Math.max(b.state.peak, cross); }
  for (let i = 0; i < 15; i++) {
    const s = b.state, f = s.fork, h = v.levelRoads?.on?.halves;
    if (arches) window.__fill(cross && k >= 4 ? cross : score);
    else if (s.alive && !(cross && k >= 4) && s.score !== score) { s.score = score; s.factors = K.first.map((x) => ({ ...x })); }
    if (f?.free && h && f.d - s.dist < 500 && f.d - s.dist > 60 && i % 12 === 0) {
      const off = (x) => Math.abs(h[x].levels[1] - level), best = off('left') < off('right') ? 'left' : 'right';
      if ((s.lead + s.factors.length / 2 > f.boundary + 1 ? 'right' : 'left') !== best) window.nfScene.act(best);
    }
    if (hide) v.scene.traverse((o) => { if (o.name && hide.some((x) => o.name.startsWith(x))) o.layers.mask = 0; });
    if (look) Object.assign(b.look, look);
    window.__bench.step(1);
    window.__meter.frame();
    K.here = Math.max(K.here ?? 0, v.hyperspace.here);
    for (const r of s.ramps) if (r.arch && r.passed && !K.before.includes(r.id)) (K.arches ??= new Set()).add(r.id);
    if (s.archScored !== K.width) { K.width = s.archScored; K.filled = (K.filled ?? 0) + 1; }
  }
  await window.__bench.waitForGrove();
}

(async () => {
  const h = await start({ dist: path.resolve(arg('dist', 'dist')) });
  const hide = arg('hide', '') && arg('hide', '').split('|').map((x) => x.replace(/_/g, ' '));
  let failed = false;
  try {
    for (const r of rides) {
      const s = await h.open(r.size), [w, hh] = r.size.split('x').map(Number), t0 = Date.now();
      await s.load({ scene: 'custom', query: `seed=${r.seed}&score=${r.score}&quality=${arg('quality', 3)}&palette=${r.palette}${has('hits') ? '' : '&autopilot'}&levels=1&hyperspace=near&level=${r.level}&night=${r.night}${arg('query', '')}` });
      await s.page.evaluate(`window.__fill = ${fill.toString()}`);
      for (let k = 0; k < r.skip; k += 20) { await s.page.evaluate(([n, arches]) => { for (let i = 0; i < 20; i++) { if (arches) window.__fill(n); window.nfScene.step(1, { draw: 'none' }); } }, [r.score, has('arches')]); await s.page.evaluate(() => window.__bench.waitForGrove()); }
      await s.page.evaluate(`(${meter.toString()})(${JSON.stringify({ css: Number(arg('css', hh > w ? 390 : 1280)), cell: Number(arg('cell', 2)), win: Number(arg('window', 1)) })})`);
      for (let k = 0; k < r.secs * 4; k++) await s.page.evaluate(`(${ride.toString()})(${JSON.stringify({ score: r.score, level: r.level, hide, cross: Number(arg('cross', 0)), look: JSON.parse(arg('look', 'null')), k, arches: has('arches') })})`);
      const got = await s.page.evaluate(() => ({ ...window.__meter.report(), frames: window.__meter.frames, here: window.__ride?.here ?? 0, arches: window.__ride?.arches?.size ?? 0, filled: window.__ride?.filled ?? 0, on: window.battlebike.view.levelRoads?.on?.level(window.battlebike.state.dist), alive: window.battlebike.state.alive }));
      const say = (t) => { const g = got[t]; if (g.most > 3) failed = true; return `${t} ${g.most}${g.most > 3 ? ` FAILS (${g.over} frames over)` : ''}${g.most > 1 ? ` (by ${(g.when / 60).toFixed(1)} s)` : ''}, most of a field at once ${Math.round(100 * g.area)}%`; };
      console.log(`level ${r.level} seed ${r.seed} ${r.night} ${r.palette} ${r.size}, ${r.secs} s: flashes in the worst second: ${say('general')}; ${say('red')}  [ended on level ${Number(got.on ?? -1).toFixed(1)}${got.alive ? '' : ', wiped out'}; ${got.arches} arches passed${has('arches') ? `, ${got.filled} filled` : ''}; ${Math.round((Date.now() - t0) / 1000)} s]`);
      // (a ride with no frames, or none in hyperspace, says nothing of its flashes)
      if (!got.frames || !(got.here > 0)) { failed = true; console.log(`  FAIL: ${got.frames ? 'never came into hyperspace' : 'no frame measured'}`); }
      if (has('arches') && !got.filled) { failed = true; console.log('  FAIL: no arch was filled, so nothing is said of one (another --seed, or more --secs)'); }
      if (s.errors.length) { failed = true; console.log('  page errors:', s.errors.slice(0, 3).join(' | ')); }
      await s.close?.();
    }
  } finally { await h.close(); }
  console.log(failed ? 'FAILS: more than three flashes in a second (or an error, or nothing measured) somewhere above' : 'ok: never more than three in a second');
  process.exitCode = failed ? 1 : 0;
})().catch((e) => { console.error(e); process.exit(1); });
