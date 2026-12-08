const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
  const p = await b.newPage({ viewport: { width: 390, height: 844 } });
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.addInitScript(() => { setInterval(() => { const s = window.battlebike?.state; if (!s || !s.obstacles) return;
    const lanes = s.factors.flatMap((_, k) => [s.leadX + s.facing * k, s.lead + s.facing * k]);
    s.obstacles = s.obstacles.filter((o) => o.d - s.dist > 30 || o.d - s.dist < -3 || !lanes.some((l) => Math.abs(l - o.lane) < 1.6)); }, 30); });
  await p.goto('https://edsaperia.github.io/nightfactor/?nowarm&seed=3&hyperspace=near&score=1000000005', { waitUntil: 'load' });
  await p.waitForTimeout(40000);
  await p.screenshot({ path: 'l8-hyper.jpg', quality: 60 });
  await p.keyboard.press('Escape');
  await p.waitForTimeout(30000);
  await p.screenshot({ path: 'l8-pause.jpg', quality: 60 });
  const s = await p.evaluate(() => { const s = window.battlebike?.state; return { score: s?.score, respawns: s?.respawns }; });
  console.log(JSON.stringify(s), JSON.stringify(errs));
  await b.close();
})();
