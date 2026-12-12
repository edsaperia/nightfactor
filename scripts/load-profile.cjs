#!/usr/bin/env node
/**
 * The load profile measured: the built game loaded on the real clock, loading screen and all, until the loading
 * screen hands over, then the profile's breakdown printed (src/loadProfile.ts; `battlebike.load`).
 *
 *   node scripts/load-profile.cjs [--dist dist] [--size 1864x983] [--query a=b] [--runs 1] [--angle default|swiftshader|gl|vulkan]
 *        [--takes SECONDS] [--fake-parallel] [--skip-draws] [--press SECONDS]
 *
 * Then waits for the title warm (the rest of the warm-up, behind the title card) and prints the load's line with it.
 * `--press S` presses Play S seconds after the hand-over, to see Play wait for the title warm (the button pulsing).
 *
 * SwiftShader here: its shader compiles and draws are a software renderer's, not a laptop's graphics chip's, so the
 * shape of the load (which phase, which programs) is what to read, not the seconds.
 */
'use strict';
const { chromium } = require('playwright');
const path = require('path');
const { serve } = require('./bench.cjs');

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
    else throw new Error(`unknown option ${k}`);
  }
  return o;
}

(async () => {
  const o = args();
  const [w, h] = o.size.split('x').map(Number);
  const server = await serve(path.resolve(o.dist));
  const flags = o.angle === 'default' ? ['--enable-unsafe-swiftshader'] : ['--ignore-gpu-blocklist', '--enable-unsafe-swiftshader', `--use-angle=${o.angle}`];
  if (o.angle === 'swiftshader') flags.push('--use-gl=angle');
  for (let run = 0; run < o.runs; run++) {
    const browser = await chromium.launch({ args: flags });
    const page = await browser.newPage({ viewport: { width: w, height: h } });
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
      const t = Date.now();
      await page.keyboard.press('Enter');
      const pulsing = await page.evaluate(() => !!document.querySelector('#play.readying'));
      await page.waitForFunction(() => !document.querySelector('#hud.titled'), null, { timeout: 120000, polling: 50 }).catch(() => {});
      console.log(`Play pressed ${o.press} s after the hand-over: ${pulsing ? 'the button pulsed, ' : ''}the ride began ${((Date.now() - t) / 1000).toFixed(2)} s later`);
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
