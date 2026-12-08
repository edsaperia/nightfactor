/**
 * The social preview (Ed, 2026-12-08: "a nice social preview for the site with the logo"): the title card
 * as the game draws it, over the live city, at 1200x630 (shot at twice that), with the buttons and the rule
 * under the logo hidden, the logo a little larger and centred, and NIGHTF.ACTOR under it.
 *
 *   node scripts/og-image.cjs [address switches] [out.png]
 *   OG_URL=http://localhost:5173/ node scripts/og-image.cjs "" og.png
 *
 * Then scale it to 1200x630 as a JPEG for public/og.jpg (index.html's og:image and twitter:image), e.g.
 *   python3 -c "from PIL import Image; Image.open('og.png').convert('RGB').resize((1200,630), Image.LANCZOS).save('public/og.jpg', quality=88, optimize=True, progressive=True)"
 */
const { chromium } = require('playwright');

(async () => {
  const query = process.argv[2] || '';
  const out = process.argv[3] || 'og.png';
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 2 });
  await page.goto((process.env.OG_URL || 'https://nightf.actor/') + '?' + query, { waitUntil: 'load' });
  // The loading curve, then the title card fading in over the city.
  await page.waitForTimeout(24000);
  await page.addStyleTag({
    content: `button { visibility: hidden !important; }
      #title .rule, #title .buttons { display: none !important; }
      #title .card { transform: translateY(-14px) scale(1.12) !important; }
      #ogurl { position: fixed; left: 0; right: 0; bottom: 30px; text-align: center; z-index: 99;
        font: 600 22px 'Zen Dots', sans-serif; letter-spacing: 0.32em; color: #9fe8ff;
        text-shadow: 0 0 12px #2ad4ff, 0 0 2px #fff; }`,
  });
  await page.evaluate(() => {
    const d = document.createElement('div');
    d.id = 'ogurl';
    d.textContent = 'NIGHTF.ACTOR';
    document.body.appendChild(d);
  });
  await page.waitForTimeout(500);
  await page.screenshot({ path: out });
  await browser.close();
  console.log(out);
})();
