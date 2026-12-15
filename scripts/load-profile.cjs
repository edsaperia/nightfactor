#!/usr/bin/env node
/**
 * The load profile measured: the built game loaded on the real clock, loading screen and all, until the loading
 * screen hands over, then the profile's breakdown printed (src/loadProfile.ts; `battlebike.load`).
 *
 *   node scripts/load-profile.cjs [--dist dist] [--size phone|desktop|WxH[@scale]] [--query a=b] [--runs 1] [--angle default|swiftshader|gl|vulkan]
 *        [--takes SECONDS] [--fake-parallel] [--skip-draws] [--press SECONDS] [--ride-frames N]
 *
 * --ride-frames N records the first N animation-frame gaps and shader links after the title closes.
 * Then waits for the title warm (the rest of the warm-up, behind the title card) and prints the load's line with it.
 * `--press S` presses Play S seconds after the hand-over, to see Play wait for the title warm (the button pulsing).
 *
 * SwiftShader here: its shader compiles and draws are a software renderer's, not a laptop's graphics chip's, so the
 * shape of the load (which phase, which programs) is what to read, not the seconds.
 */
'use strict';
const { chromium } = require('playwright');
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
    const browser = await chromium.launch({ args: flags });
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
