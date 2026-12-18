#!/usr/bin/env node
/**
 * The dial's drawing timed, old against new (issue #494, REPORT 10: in Firefox most of the long frames in play were
 * the dial's `shadowBlur` fills; src/dialGlow.ts): loads the built game in Chromium (not on the bench's clock, which
 * stands still within a frame) and runs `battlebike.dialBench()` (src/dial.ts) at each size asked for, printing its
 * report: per redraw, the script alone (`js`) and with the canvas made to finish drawing (`done`), in milliseconds.
 *
 *   node scripts/dial-time.cjs [--size desktop,phone] [--digits 5,12] [--changes 40] [--dist DIR] [--browser firefox]
 *
 * The same in any browser: open the game, then in the console `await battlebike.dialBench({ digits: 5 })`.
 */
'use strict';
const playwright = require('playwright');
const path = require('path');
const { build, serve } = require('./bench.cjs');

const SIZES = { desktop: { width: 1280, height: 720, scale: 1 }, phone: { width: 390, height: 844, scale: 2 } };

function args() {
  const a = process.argv.slice(2);
  const o = { size: 'desktop,phone', digits: '5,12', changes: 40, browser: 'chromium' };
  for (let i = 0; i < a.length; i++) {
    const k = a[i];
    const v = () => a[++i];
    if (k === '--size') o.size = v();
    else if (k === '--digits') o.digits = v();
    else if (k === '--changes') o.changes = Number(v());
    else if (k === '--dist') o.dist = v();
    else if (k === '--browser') o.browser = v();
    else throw new Error(`unknown option ${k}`);
  }
  return o;
}

(async () => {
  const o = args();
  const dist = path.resolve(o.dist || build());
  const server = await serve(dist);
  const browser = await playwright[o.browser].launch();
  for (const name of o.size.split(',')) {
    const size = SIZES[name];
    const page = await browser.newPage({ viewport: { width: size.width, height: size.height }, deviceScaleFactor: size.scale });
    page.on('pageerror', (e) => console.error(String(e)));
    await page.goto(`http://127.0.0.1:${server.address().port}/index.html?seed=3`);
    await page.waitForFunction(() => window.battlebike && window.battlebike.dialBench, null, { timeout: 120000 });
    for (const digits of o.digits.split(',').map(Number)) {
      const r = await page.evaluate((x) => window.battlebike.dialBench(x), { digits, changes: o.changes });
      console.log(`${o.browser} ${name} (ratio ${r.ratio}), ${r.digits} digits:`);
      for (const k of ['shadowBlur', 'madeAhead']) console.log(`  ${k.padEnd(10)} ${JSON.stringify(r[k])}`);
    }
    await page.close();
  }
  await browser.close();
  server.close();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
