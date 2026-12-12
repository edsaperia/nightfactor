/**
 * Frames of the crystal trees' test page (crystals.html; Ed, 2026-12-12, question 617): one tree at several points of
 * its growth, and the ride past them at a slow and a fast speed, at phone and desktop size.
 *
 *   node scripts/crystals-frames.cjs [--base http://localhost:5173] [--out frames/crystals] [--size phone,desktop]
 *                                     [--query 'ring=spectral'] [--views one,ride] [--grows 0.25,1] [--speeds 120,230]
 *
 * Starts its own Vite dev server unless --base is given. Writes PNGs to --out (git-ignored: put them on frames-store
 * with scripts/push-frames.sh).
 */
const { chromium } = require('playwright');
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const arg = (k, d) => {
  const i = process.argv.indexOf(`--${k}`);
  return i > 0 ? process.argv[i + 1] : d;
};
const OUT = arg('out', 'frames/crystals');
const SIZES = arg('size', 'phone,desktop').split(',');
const EXTRA = arg('query', '');
const VIEWS = arg('views', 'one,ride').split(',');
const GROWS = arg('grows', '0.08,0.25,0.5,0.75,1').split(',').map(Number);
const SPEEDS = arg('speeds', '120,170,230').split(',').map(Number);
const VIEWPORTS = { phone: { width: 390, height: 844 }, desktop: { width: 1280, height: 800 } };

async function server() {
  const base = arg('base', '');
  if (base) return { base, stop: () => {} };
  const vite = spawn(path.join(__dirname, '..', 'node_modules', '.bin', 'vite'), ['--port', '5179', '--strictPort'], { stdio: ['ignore', 'pipe', 'pipe'] });
  await new Promise((res, rej) => {
    vite.stdout.on('data', (d) => String(d).includes('5179') && res());
    vite.on('exit', rej);
  });
  return { base: 'http://localhost:5179', stop: () => vite.kill() };
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const { base, stop } = await server();
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const shots = [];
  try {
    for (const size of SIZES) {
      const page = await browser.newPage({ viewport: VIEWPORTS[size], deviceScaleFactor: 1 });
      page.on('console', (m) => m.type() === 'error' && console.log(`[${size}] console:`, m.text()));
      page.on('pageerror', (e) => console.log(`[${size}] page error:`, e.message));
      const go = async (q) => {
        await page.goto(`${base}/crystals.html?still&${q}${EXTRA ? `&${EXTRA}` : ''}`);
        await page.waitForFunction(() => typeof window.crystalStep === 'function');
        await page.evaluate(() => localStorage.clear());
        // The knobs' panel off: headless Chromium leaves a dark box on the canvas under its scroll area.
        await page.evaluate(() => document.getElementById('knobs').classList.add('hidden'));
      };
      if (VIEWS.includes('one')) for (const g of GROWS) {
        await go(`one&grow=${g}&seed=3${arg('one', '') ? '&' + arg('one', '') : ''}`);
        await page.evaluate(() => window.crystalStep(0.02));
        const f = path.join(OUT, `${size}-one-grow${String(Math.round(g * 100)).padStart(3, '0')}.png`);
        await page.screenshot({ path: f });
        shots.push(f);
      }
      if (VIEWS.includes('ride')) for (const speed of SPEEDS) {
        await go(`speed=${speed}&seed=2`);
        for (const t of [0, 2, 4]) {
          await page.evaluate((s) => window.crystalStep(s), t === 0 ? 0.02 : 2);
          const f = path.join(OUT, `${size}-ride${speed}-t${t}.png`);
          await page.screenshot({ path: f });
          shots.push(f);
        }
      }
      await page.close();
    }
  } finally {
    await browser.close();
    stop();
  }
  console.log(shots.join('\n'));
})();
