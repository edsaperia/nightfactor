#!/usr/bin/env node
/**
 * Frames of the title card (no panel, the game veiled behind it): desktop (1280x720) and phone (390x844),
 * at rest under the bench's deterministic harness, and in the middle of the loading screen's handover
 * (the card sliding up over the curve, then the curve fading), taken on the real clock.
 *
 *   node scripts/title-frames.cjs [--dist DIR] [--out DIR]
 */
'use strict';
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const { build, serve, harness, ready } = require('./bench.cjs');

const SIZES = { desktop: { width: 1280, height: 720 }, phone: { width: 390, height: 844 } };

async function main() {
  const a = process.argv.slice(2);
  const opt = (k) => (a.includes(k) ? a[a.indexOf(k) + 1] : null);
  const dist = path.resolve(opt('--dist') || build());
  const out = opt('--out') || 'title-out';
  fs.mkdirSync(out, { recursive: true });
  const server = await serve(dist);
  const url = `http://127.0.0.1:${server.address().port}/index.html`;
  const browser = await chromium.launch({
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
  });
  for (const [name, size] of Object.entries(SIZES)) {
    // At rest: the harness, no loading screen, 90 frames of the title ride.
    {
      const context = await browser.newContext({ viewport: size, deviceScaleFactor: 1 });
      const page = await context.newPage();
      await page.addInitScript(harness);
      await page.addInitScript(() => { window.__noLoader = true; });
      await page.goto(url);
      await ready(page);
      await page.evaluate(() => document.fonts.ready);
      await page.evaluate(() => { window.__bench.sync = () => {}; window.__bench.step(90); });
      const client = await context.newCDPSession(page);
      const shot = await client.send('Page.captureScreenshot', { format: 'jpeg', quality: 72 });
      fs.writeFileSync(path.join(out, `${name}-title.jpg`), Buffer.from(shot.data, 'base64'));
      await context.close();
    }
    // The hand-over, on the real clock: the city fading in behind the curve, the curve fading away, the title card.
    {
      const context = await browser.newContext({ viewport: size, deviceScaleFactor: 1 });
      const page = await context.newPage();
      await page.goto(url);
      await page.waitForFunction(() => document.getElementById('loader').classList.contains('city'), null, { timeout: 120000 });
      let at = 0;
      for (const [label, wait] of [['handover-city', 500], ['handover-curve-fading', 1700], ['handover-title', 2600], ['handover-done', 3400]]) {
        await page.waitForTimeout(wait - at);
        at = wait;
        await page.screenshot({ path: path.join(out, `${name}-${label}.jpg`), type: 'jpeg', quality: 72 });
      }
      await context.close();
    }
    console.log(name);
  }
  await browser.close();
  server.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
