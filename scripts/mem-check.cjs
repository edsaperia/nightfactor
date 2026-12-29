#!/usr/bin/env node
/**
 * Load-time memory check (2026-12-07: the live game crashed on Ed's iPhone right after loading). Loads the
 * built game in Chromium as a phone (390x844 at 3x, an iPhone's user agent, touch, so the quality ladder
 * starts at 1.5x), taps Play once the loading screen has gone, and watches the first `--secs` seconds, and on until it has ridden 25:
 * the graphics memory (every texture, render target and buffer the game allocates, tallied by wrapping
 * WebGL's allocation calls: scripts/glmem.js), the JavaScript heap, 2D canvases, WebGL contexts and
 * shader programs. Three times: the city, hyperspace as it was before its levels (`?levels=0&hyperspace=near`), and hyperspace on its three levels ( with trees, caves, clouds and
 * their workers). Fails (exit 1) if any goes past its budget, so growth cannot slip in silently.
 *
 *   npm run build && node scripts/mem-check.cjs [--dist dist] [--secs 60] [--query '?nowarm' (that alone)] [--only city|hyperspace|levels] [--desktop]
 *
 *   --desktop   as a desktop instead (1280x720 at 1x, Chromium's own user agent, no touch): the same budgets
 *
 * Budgets are set well above what main measured on 2026-12-07 (peak graphics about 70 MB, heap about
 * 100 MB, 2D canvases about 31 MB, 112 programs, one context) and well under an iPhone's per-tab limit.
 * SwiftShader measures what is allocated, not what Safari's Metal driver adds on top (pipelines per
 * program and buffer kind), so a pass here does not prove a phone copes; a fail means look before merging.
 */
'use strict';
const { chromium } = require('playwright');
const http = require('http');
const fs = require('fs');
const path = require('path');

// (2D canvases: 44 since 2026-12-14, when freeing the painted textures' canvases brought the peak to about 30 from the
// start and 32 starting in hyperspace; it was 64, which let the figure creep from 32 to 61 unremarked)
// (programs 175 and contexts 2 since 2026-12-19, question 701: an iPhone gets the full warm-up, the pause screen's own
// context and its programs made at load, as a desktop has since 2026-12-15; here 146 programs and 2 contexts, against
// 117 and 1 with compiling alone, `--query '?nodraw'`. Ed's iPhone loaded and played that way, `?warm`, without a crash)
const BUDGET = { gpuMB: 160, heapMB: 220, canvas2dMB: 44, programs: 175, contexts: 2 };
// A figure within this share of its budget is called out (not a failure): creep shows before it breaks the budget.
const NEAR = 0.85;
// Seconds each ride is ridden at least, and the most it is waited for past `--secs`.
const RIDDEN = 25, MOST = 120;

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const dir = path.resolve(arg('dist', 'dist'));
const secs = +arg('secs', '60');
const RIDES = { city: '', hyperspace: '?levels=0&hyperspace=near&score=2100000006300063&autopilot&seed=6', levels: '?levels=1&hyperspace=near&score=2100000006300063&autopilot&seed=6' };
const only = arg('only', '');
const rides = process.argv.includes('--query') ? { asked: arg('query', '') } : only ? { [only]: RIDES[only] } : RIDES;
const desktop = process.argv.includes('--desktop');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.woff': 'font/woff', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json' };

const srv = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]);
  if (p.endsWith('/')) p += 'index.html';
  const f = path.join(dir, p);
  fs.readFile(f, (e, d) => {
    if (e) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' });
    res.end(d);
  });
});

/** One ride, from the page's load on: false if anything went past its budget. */
async function measure(name, query) {
  const browser = await chromium.launch({ args: ['--enable-precise-memory-info', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const ctx = await browser.newContext(desktop ? { viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 } : {
    viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true,
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.7 Mobile/15E148 Safari/604.1',
  });
  await ctx.addInitScript({ path: path.join(__dirname, 'glmem.js') });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  const t0 = Date.now();
  await page.goto(`http://localhost:${srv.address().port}/${query}`);
  let tapped = false, loadedAt = -1, heap = 0, started = false, rode = 0, inHyper = 0;
  // (`--secs` from the page's opening, and then on until it has been ridden RIDDEN seconds: a slow machine is half a minute drawing its first
  // frames after Play, and the hyperspace ride had not moved when its minute was up; no more than MOST in all)
  let from = NaN, movedAt = 0;
  const enough = () => { const t = (Date.now() - t0) / 1000; return t >= secs && ((movedAt && Date.now() - movedAt >= RIDDEN * 1000) || t >= secs + (started ? MOST : 0)); };
  while (!enough()) {
    const r = await page.evaluate(() => {
      const n = window.__glmem.now();
      const l = document.querySelector('#loader');
      n.loading = !!l && !l.classList.contains('gone');
      const b = window.battlebike;
      n.started = !!(b && b.view && b.state);
      n.dist = n.started ? b.state.dist : 0;
      // (under the title card the road goes by with nobody on it: the first bike leaps in as Play is chosen)
      n.playing = n.started && !b.view.bikesHidden;
      n.here = n.started ? b.view.hyperspace.here : 0;
      return n;
    }).catch(() => null);
    if (r) {
      heap = Math.max(heap, r.heap);
      // (a page with no game on it has no loading screen either: nothing is loaded until the game is there)
      started ||= r.started;
      if (!r.started) r.loading = true;
      if (tapped && r.playing) { if (Number.isNaN(from)) from = r.dist; rode = Math.max(rode, r.dist - from); if (rode > 0) movedAt ||= Date.now(); inHyper = Math.max(inHyper, r.here); }
      if (!r.loading && loadedAt < 0) loadedAt = (Date.now() - t0) / 1000;
      if (!r.loading && !tapped && (Date.now() - t0) / 1000 > loadedAt + 2) { tapped = true; await page.click('#play').catch(() => {}); }
    }
    await page.waitForTimeout(250);
  }
  const g = await page.evaluate(() => { const G = window.__glmem; const n = G.now(); return { peakGL: G.peak, peakHeap: G.peakHeap, peakC2: G.peakC2 || n.c2, programs: G.peakPrograms || 0, contexts: G.contexts, shaderKB: Math.round((G.srcBytes || 0) / 1024) }; });
  await browser.close();
  const MB = (x) => Math.round(x / 1048576);
  const got = { gpuMB: MB(g.peakGL), heapMB: MB(Math.max(heap, g.peakHeap)), canvas2dMB: MB(g.peakC2), programs: g.programs, contexts: g.contexts };
  console.log(`${name}${query ? ` (${query})` : ''}: ${loadedAt < 0 ? 'never loaded' : `loaded at ${loadedAt.toFixed(1)} s, rode ${Math.round(rode)} m`}; shader source compiled ${g.shaderKB} KB`);
  // (the ride must have been ridden, or figures of nothing pass: until 2026-12-23 a page with no game on it was "ok", 0 MB of everything)
  const not = !started ? 'the game never started: these are figures of nothing' : loadedAt < 0 ? 'the loading screen never went' : !(rode > 0) ? 'the game loaded but nobody rode' : !(g.peakGL > 0) || !g.programs ? 'nothing was ever drawn' : (name === 'hyperspace' || name === 'levels') && !(inHyper > 0) ? 'the ride never came into hyperspace' : '';
  if (not) console.log(`FAIL ${not}`);
  if (!started) { if (errors.length) console.log('FAIL page errors:', errors.slice(0, 3).join(' | ')); return false; }
  let fail = !!not;
  for (const k of Object.keys(BUDGET)) {
    const over = got[k] > BUDGET[k];
    if (over) fail = true;
    const near = !over && k !== 'contexts' && got[k] > BUDGET[k] * NEAR;
    console.log(`${over ? 'OVER' : near ? 'NEAR' : 'ok  '} ${k.padEnd(11)} ${String(got[k]).padStart(5)}  (budget ${BUDGET[k]})${near ? '  <- within 15% of its budget: find what grew before it fails' : ''}`);
  }
  if (errors.length) { fail = true; console.log('FAIL page errors:', errors.slice(0, 3).join(' | ')); }
  return !fail;
}

srv.listen(0, async () => {
  let ok = true;
  for (const [name, query] of Object.entries(rides)) ok = (await measure(name, query)) && ok;
  srv.close();
  process.exit(ok ? 0 : 1);
});
