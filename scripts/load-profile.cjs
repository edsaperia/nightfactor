#!/usr/bin/env node
/**
 * The load profile measured: the built game loaded on the real clock, loading screen and all, until the loading
 * screen hands over, then the profile's breakdown printed (src/loadProfile.ts; `battlebike.load`).
 *
 *   node scripts/load-profile.cjs [--dist dist] [--size phone|desktop|WxH[@scale]] [--query a=b] [--runs 1] [--angle default|swiftshader|gl|vulkan]
 *        [--takes SECONDS] [--fake-parallel] [--skip-draws] [--press SECONDS] [--ride-frames N] [--gaps] [--browser chromium|firefox] [--headed]
 *
 * --ride-frames N records the first N animation-frame gaps and shader links after the title closes.
 * Then waits for the title warm (the rest of the warm-up, behind the title card) and prints the load's line with it.
 * `--press S` presses Play S seconds after the hand-over, to see Play wait for the title warm (the button pulsing).
 * `--gaps` (with --press) lists every animation-frame gap over 50 ms on the title card (from the hand-over to Play) and
 * in the first 3 s after Play, with the game's hitch lines when the address has ?perf: the title card and Play's first
 * frames as the laptop's REPORT 9 measured them (issue #494).
 * `--sync` times every WebGL call that waits for the graphics side's answer (link and compile status, logs, uniform and
 * attribute queries, getError, readPixels...) up to the hand-over: how many, the time in all, the longest, by call; then
 * those over 5 ms by the load phase they fell in, and the longest first asks about a program after its link (how long
 * after, in which phase, what asked). Firefox links in its graphics process in order, so a first ask waits for every
 * link handed over before it: where the waits fall says where the linking is.
 *
 * SwiftShader here: its shader compiles and draws are a software renderer's, not a laptop's graphics chip's, so the
 * shape of the load (which phase, which programs) is what to read, not the seconds.
 */
'use strict';
const { chromium, firefox } = require('playwright');
const path = require('path');
const { serve, sizeOf } = require('./bench.cjs');

function args() {
  const a = process.argv.slice(2);
  const o = { dist: 'dist', size: '1864x983', query: '', runs: 1, angle: 'swiftshader' };
  for (let i = 0; i < a.length; i++) {
    const k = a[i];
    const v = () => a[++i];
    if (k === '--dist') o.dist = v();
    else if (k === '--size') o.size = v();
    else if (k === '--query') o.query = v();
    else if (k === '--runs') o.runs = Number(v());
    else if (k === '--angle') o.angle = v();
    else if (k === '--takes') o.takes = Number(v());
    else if (k === '--skip-draws') o.skipDraws = true;
    else if (k === '--fake-parallel') o.fakeParallel = true;
    else if (k === '--press') o.press = Number(v());
    else if (k === '--ride-frames') o.rideFrames = Number(v());
    else if (k === '--gaps') o.gaps = true;
    else if (k === '--sync') o.sync = true;
    else if (k === '--browser') o.browser = v();
    else if (k === '--headed') o.headed = true;
    else throw new Error(`unknown option ${k}`);
  }
  if (o.rideFrames !== undefined && (!Number.isSafeInteger(o.rideFrames) || o.rideFrames < 1 || o.press === undefined))
    throw new Error('--ride-frames requires a positive integer and --press');
  return o;
}

(async () => {
  const o = args();
  const { width, height, scale, name } = sizeOf(o.size);
  const server = await serve(path.resolve(o.dist));
  const flags = o.angle === 'default' ? ['--enable-unsafe-swiftshader'] : ['--ignore-gpu-blocklist', '--enable-unsafe-swiftshader', `--use-angle=${o.angle}`];
  if (o.angle === 'swiftshader') flags.push('--use-gl=angle');
  for (let run = 0; run < o.runs; run++) {
    // (--browser firefox: Playwright's Firefox, `npx playwright install firefox` once; no ANGLE flags, its own WebGL. On
    // Linux headless Firefox finds no GL: `xvfb-run -a node scripts/load-profile.cjs --browser firefox --headed`, llvmpipe)
    const browser = o.browser === 'firefox' ? await firefox.launch({ headless: !o.headed, firefoxUserPrefs: { 'webgl.force-enabled': true } }) : await chromium.launch({ args: flags });
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: scale, isMobile: name === 'phone', hasTouch: name === 'phone' });
    const errors = [];
    if (o.skipDraws) {
      console.log('WebGL draws disabled. Compare sample construction and program counts only.');
      await page.addInitScript(() => {
        for (const name of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced']) {
          WebGL2RenderingContext.prototype[name] = () => {};
        }
      });
    }
    page.on('pageerror', (e) => errors.push(String(e)));
    // --sync: the WebGL calls that wait for an answer, timed (on the prototypes, so three.js's calls and ours alike)
    if (o.sync) await page.addInitScript(() => {
      const w = (window.__sync = { by: {}, stop: false, long: [], slow: [] });
      // (each program's link handed to the graphics side, and whether it has been asked about since: the longest first
      // asks listed with how long after its link they came and what asked)
      const linkedAt = new Map();
      for (const P of [WebGLRenderingContext.prototype, WebGL2RenderingContext.prototype]) {
        const link = P.linkProgram;
        P.linkProgram = function (p) {
          if (!w.stop) linkedAt.set(p, performance.now());
          return link.call(this, p);
        };
      }
      const names = ['getProgramParameter', 'getShaderParameter', 'getProgramInfoLog', 'getShaderInfoLog', 'getUniformLocation', 'getAttribLocation', 'getActiveUniform', 'getActiveAttrib', 'getError', 'getParameter', 'readPixels', 'getUniformBlockIndex', 'getSyncParameter', 'clientWaitSync', 'getQueryParameter'];
      for (const P of [WebGLRenderingContext.prototype, WebGL2RenderingContext.prototype]) {
        for (const n of names) {
          const f = P[n];
          if (typeof f !== 'function') continue;
          P[n] = function (...a) {
            if (w.stop) return f.apply(this, a);
            const t0 = performance.now();
            const r = f.apply(this, a);
            const ms = performance.now() - t0;
            const k = n === 'getProgramParameter' ? `${n}(${a[1] === 0x8b82 ? 'LINK_STATUS' : a[1] === 0x91b1 ? 'COMPLETION' : a[1]})` : n;
            const e = (w.by[k] ??= { n: 0, ms: 0, max: 0, over5: 0 });
            e.n++;
            e.ms += ms;
            e.max = Math.max(e.max, ms);
            if (ms > 5) {
              e.over5++;
              w.long.push([t0, ms]);
            }
            const at = typeof WebGLProgram !== 'undefined' && a[0] instanceof WebGLProgram ? linkedAt.get(a[0]) : undefined;
            if (at !== undefined) {
              linkedAt.delete(a[0]);
              if (ms > 50) w.slow.push({ t0, ms, k, after: t0 - at, stack: (new Error().stack || '').split('\n').slice(1, 7).map((l) => l.replace(/@.*\//, '@').replace(/\?[^:]*/, '')).join(' < ') });
            }
            return r;
          };
        }
      }
    });
    // --gaps: every animation-frame gap over 50 ms from the page's start, stamped on its clock
    if (o.gaps) await page.addInitScript(() => {
      const g = (window.__gaps = []);
      let last = 0;
      const tick = (t) => {
        if (last && t - last > 50) g.push({ at: last, ms: t - last });
        last = t;
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    // --fake-parallel: a stand-in for KHR_parallel_shader_compile (every compile reported complete), so the code
    // paths a browser with it takes run here, where SwiftShader has none (the timings mean nothing).
    if (o.fakeParallel) await page.addInitScript(() => {
      for (const P of [WebGLRenderingContext.prototype, WebGL2RenderingContext.prototype]) {
        const ge = P.getExtension, gp = P.getProgramParameter, gs = P.getShaderParameter;
        P.getExtension = function (n) { return n === 'KHR_parallel_shader_compile' ? { COMPLETION_STATUS_KHR: 0x91b1, maxShaderCompilerThreadsKHR() {} } : ge.call(this, n); };
        P.getProgramParameter = function (p, n) { return n === 0x91b1 ? true : gp.call(this, p, n); };
        P.getShaderParameter = function (s, n) { return n === 0x91b1 ? true : gs.call(this, s, n); };
      }
    });
    const t0 = Date.now();
    await page.goto(`http://127.0.0.1:${server.address().port}/index.html?loadprofile${o.query ? `&${o.query}` : ''}`);
    await page.waitForFunction(() => window.battlebike && window.battlebike.load && window.battlebike.load.done, null, { timeout: 300000, polling: 200 });
    const text = await page.evaluate(() => window.battlebike.load.text + '\nmarks: ' + performance.getEntriesByType('mark').map((m) => m.name + ' ' + (m.startTime / 1000).toFixed(1)).join(', '));
    const where = await page.evaluate(() => window.battlebike.where.split('\n').filter((l) => l.startsWith('load ') || l.startsWith('last load')).join('\n'));
    console.log(`debug text: ${where}`);
    if (o.sync) {
      const { by, phases, slow } = await page.evaluate(() => {
        window.__sync.stop = true;
        // (each wait over 5 ms set in the innermost load phase it fell in: the latest begun of those not yet ended)
        const marks = performance.getEntriesByType('mark').filter((m) => / (start|end)$/.test(m.name));
        const spans = [];
        for (const m of marks) {
          const name = m.name.replace(/^nf /, '').replace(/ (start|end)$/, '');
          if (m.name.endsWith(' start')) spans.push({ name, a: m.startTime, b: Infinity });
          else for (const s of spans) if (s.name === name && s.b === Infinity) s.b = m.startTime;
        }
        const phases = {};
        for (const [t, ms] of window.__sync.long) {
          let best = null;
          for (const s of spans) if (s.a <= t && t < s.b && !['fonts', 'sounds'].includes(s.name) && (!best || s.a >= best.a)) best = s;
          const k = best ? best.name : 'before the phases';
          const e = (phases[k] ??= { n: 0, ms: 0, max: 0 });
          e.n++;
          e.ms += ms;
          e.max = Math.max(e.max, ms);
        }
        const phaseAt = (t) => {
          let best = null;
          for (const s of spans) if (s.a <= t && t < s.b && !['fonts', 'sounds'].includes(s.name) && (!best || s.a >= best.a)) best = s;
          return best ? best.name : '-';
        };
        const slow = window.__sync.slow.sort((a, b) => b.ms - a.ms).slice(0, 15).map((x) => ({ ...x, phase: phaseAt(x.t0) }));
        return { by: window.__sync.by, phases, slow };
      });
      const rows = Object.entries(by).sort((a, b) => b[1].ms - a[1].ms);
      const total = rows.reduce((t, [, e]) => t + e.ms, 0);
      console.log(`WebGL calls that wait, up to the hand-over: ${(total / 1000).toFixed(2)} s in all`);
      for (const [k, e] of rows) console.log(`  ${k}: ${e.n} calls, ${Math.round(e.ms)} ms, longest ${Math.round(e.max)} ms, ${e.over5} over 5 ms`);
      console.log('  those over 5 ms, by the load phase they fell in:');
      for (const [k, e] of Object.entries(phases).sort((a, b) => b[1].ms - a[1].ms)) console.log(`    ${k}: ${e.n}, ${Math.round(e.ms)} ms, longest ${Math.round(e.max)} ms`);
      console.log('  the longest first asks about a program after its link (ms waited, ms after the link, phase, what asked):');
      for (const x of slow) console.log(`    ${Math.round(x.ms)} ms, ${Math.round(x.after)} ms after, at ${(x.t0 / 1000).toFixed(1)} s in ${x.phase}, ${x.k}: ${x.stack}`);
    }
    console.log(`--- run ${run + 1} (${((Date.now() - t0) / 1000).toFixed(1)} s on the wall clock)\n${text}`);
    if (o.press !== undefined) {
      await page.waitForTimeout(o.press * 1000);
      // Observe the transition in the page. Polling from Node can miss the first slow frame entirely.
      await page.evaluate((frames) => {
        const hud = document.querySelector('#hud');
        if (!hud?.classList.contains('titled')) throw new Error('--press requires a title screen');
        const result = window.rideProfile = { pressed: performance.now(), pulsing: false, gaps: [], links: 0 };
        const composer = window.battlebike.view.composer;
        const render = composer.render;
        result.cityFrames = 0;
        const watch = new MutationObserver(() => {
          if (hud.classList.contains('titled')) return;
          watch.disconnect();
          composer.render = render;
          let last = performance.now();
          result.delay = last - result.pressed;
          result.warming = window.battlebike.view.warming;
          if (!frames) return;
          const gl = window.battlebike.renderer.getContext();
          const link = gl.linkProgram;
          gl.linkProgram = function (...args) {
            result.links++;
            return link.apply(this, args);
          };
          const sample = () => {
            const now = performance.now();
            result.gaps.push(Math.round(now - last));
            last = now;
            if (result.gaps.length < frames) requestAnimationFrame(sample);
            else gl.linkProgram = link;
          };
          requestAnimationFrame(sample);
        });
        watch.observe(hud, { attributes: true, attributeFilter: ['class'] });
        window.addEventListener('keydown', () => {
          composer.render = function (...args) {
            result.cityFrames++;
            return render.apply(this, args);
          };
          result.pressed = performance.now();
          const done = performance.getEntriesByName('nf load done', 'mark')[0];
          if (done) result.afterLoad = (result.pressed - done.startTime) / 1000;
        }, { once: true, capture: true });
        window.addEventListener('keydown', () => {
          result.pulsing = !!document.querySelector('#play.readying');
        }, { once: true });
      }, o.rideFrames);
      await page.keyboard.press('Enter');
      await page.waitForFunction((n) => window.rideProfile.delay !== undefined && window.rideProfile.gaps.length === n,
        o.rideFrames ?? 0, { timeout: 300000, polling: 100 });
      const { delay, pulsing, gaps, links, warming, afterLoad, cityFrames } = await page.evaluate(() => window.rideProfile);
      console.log(`Play pressed ${afterLoad?.toFixed(2) ?? '?'} s after the hand-over (requested ${o.press} s): ${pulsing ? 'the button pulsed, ' : ''}the ride began ${(delay / 1000).toFixed(2)} s later (${cityFrames} city frames)`);
      if (gaps.length) console.log(`Ride RAF gaps from title exit (ms): ${gaps.join(', ')}. Still warming at exit: ${warming}. Program links: ${links}`);
      if (o.gaps) {
        await page.waitForTimeout(3500);
        const r = await page.evaluate(() => {
          const done = performance.getEntriesByName('nf load done', 'mark')[0]?.startTime ?? 0;
          const pressed = window.rideProfile.pressed;
          const at = (x) => x.at + x.ms;
          const line = (x, from) => `${((at(x) - from) / 1000).toFixed(2)} s ${Math.round(x.ms)} ms`;
          const title = window.__gaps.filter((x) => at(x) > done && at(x) <= pressed);
          const play = window.__gaps.filter((x) => at(x) > pressed && at(x) < pressed + 3000);
          const hitches = window.battlebike.perf?.data().hitches ?? [];
          return { title: title.map((x) => line(x, done)), play: play.map((x) => line(x, pressed)), titleWorst: Math.round(Math.max(0, ...title.map((x) => x.ms))), playWorst: Math.round(Math.max(0, ...play.map((x) => x.ms))), hitches: hitches.map((h) => `${h.at.toFixed(2)}s ${Math.round(h.ms)}ms (js ${Math.round(h.js)}) ${h.what}`) };
        });
        console.log(`title card (hand-over to Play): worst ${r.titleWorst} ms; gaps over 50 ms after the hand-over: ${r.title.join(', ') || 'none'}`);
        console.log(`Play's first 3 s: worst ${r.playWorst} ms; gaps over 50 ms after Play: ${r.play.join(', ') || 'none'}`);
        if (r.hitches.length) console.log(`hitch log (perf clock):\n  ${r.hitches.join('\n  ')}`);
      }
    }
    await page.waitForFunction(() => window.battlebike.load.warmed !== false, null, { timeout: 300000, polling: 200 });
    console.log(`with the title warm: ${await page.evaluate(() => window.battlebike.load.line)}`);
    console.log(await page.evaluate(() => window.battlebike.load.text.split('\n').filter((l, i, a) => i >= a.findIndex((x) => x.includes('after the load'))).join('\n')));
    if (o.takes) { await page.waitForTimeout(o.takes * 1000); console.log('sound takes rendered after', o.takes, 's:', await page.evaluate(() => window.battlebike.sfxTakes)); }
    if (errors.length) console.log('page errors:', errors.slice(0, 3));
    await browser.close();
  }
  server.close();
})().catch((e) => { console.error(e); process.exit(1); });
