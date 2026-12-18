/**
 * The social preview (Ed, 2026-12-08: "a nice social preview for the site with the logo"): the title card
 * as the game draws it, over the live city, at 1200x630 (shot at twice that), with the buttons and the rule
 * under the logo hidden, the logo a little larger and centred, and NIGHTF.ACTOR under it.
 *
 *   node scripts/og-image.cjs [address switches] [out.png]
 *   OG_URL=http://localhost:5173/ node scripts/og-image.cjs "" og.png
 *   OG_DIST=dist node scripts/og-image.cjs "" og.png
 *
 * OG_DIST shoots a build under the bench's deterministic harness instead (no loading screen, 90 frames of
 * the title ride, as scripts/title-frames.cjs does). Use it without a graphics chip: there, a page left to
 * load on the real clock drew the city with no veil (no blur, little dimming) behind the logo.
 *
 * Then scale it to 1200x630 as a JPEG for public/og.jpg (index.html's og:image and twitter:image), e.g.
 *   python3 -c "from PIL import Image; Image.open('og.png').convert('RGB').resize((1200,630), Image.LANCZOS).save('public/og.jpg', quality=88, optimize=True, progressive=True)"
 */
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const OG_STYLE = `button { visibility: hidden !important; }
      #title .rule, #title .buttons { display: none !important; }
      #title .card { transform: translateY(-14px) scale(1.12) !important; }
      #ogurl { position: fixed; left: 0; right: 0; bottom: 30px; text-align: center; z-index: 99;
        font: 600 22px 'Zen Dots', sans-serif; letter-spacing: 0.32em; color: #9fe8ff;
        text-shadow: 0 0 12px #2ad4ff, 0 0 2px #fff; }`;

async function dress(page) {
  await page.addStyleTag({ content: OG_STYLE });
  await page.evaluate(() => {
    const d = document.createElement('div');
    d.id = 'ogurl';
    d.textContent = 'NIGHTF.ACTOR';
    document.body.appendChild(d);
  });
}

(async () => {
  const query = process.argv[2] || '';
  const out = process.argv[3] || 'og.png';
  if (process.env.OG_DIST) {
    const { serve, harness, ready } = require('./bench.cjs');
    const server = await serve(path.resolve(process.env.OG_DIST));
    const browser = await chromium.launch({
      args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
    });
    const context = await browser.newContext({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 2 });
    const page = await context.newPage();
    await page.addInitScript(harness);
    await page.addInitScript(() => { window.__noLoader = true; });
    await page.goto(`http://127.0.0.1:${server.address().port}/index.html?${query}`);
    await ready(page);
    await page.evaluate(() => document.fonts.ready);
    await dress(page);
    await page.evaluate(() => { window.__bench.sync = () => {}; window.__bench.step(90); });
    const client = await context.newCDPSession(page);
    const shot = await client.send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(out, Buffer.from(shot.data, 'base64'));
    await browser.close();
    server.close();
    console.log(out);
    return;
  }
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 2 });
  await page.goto((process.env.OG_URL || 'https://nightf.actor/') + '?' + query, { waitUntil: 'load' });
  // The loading curve, then the title card fading in over the city.
  await page.waitForTimeout(24000);
  await dress(page);
  await page.waitForTimeout(500);
  await page.screenshot({ path: out });
  await browser.close();
  console.log(out);
})();
