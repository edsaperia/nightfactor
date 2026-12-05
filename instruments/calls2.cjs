// Instrument: draw calls per frame broken down by group, paused at the same distance on both builds.
const { chromium } = require('playwright');
(async () => {
  for (const [name, port] of [['main', 4174], ['branch', 4173]]) {
    for (const ahead of [0, 200]) {
      const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
      const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
      await page.goto(`http://localhost:${port}/?seed=3&quality=3&skip=${ahead ? 450 : 150}`);
      await page.waitForFunction(() => window.battlebike && window.battlebike.state && window.battlebike.state.dist > 5);
      await page.evaluate(() => setInterval(() => { window.battlebike.state.obstacles.length = 0; }, 20));
      if (ahead) await page.waitForFunction((a) => { const s = window.battlebike.state; return s.fork && s.fork.d - s.dist < a; }, ahead, { timeout: 300000, polling: 16 });
      else await page.waitForFunction(() => window.battlebike.state.dist > 200, null, { polling: 16 });
      await page.keyboard.press('Escape');
      const r = await page.evaluate(() => {
        const bb = window.battlebike, v = bb.view, w = v.world, rr = v.renderer;
        const tag = new Map();
        w.strips.forEach((s, i) => s.meshes.forEach((m) => tag.set(m, i ? 'side' + i : 'mainroad')));
        const counts = {};
        const all = [];
        v.scene.traverse((o) => { if (o.isMesh || o.isSprite) all.push(o); });
        all.forEach((o) => { const f = o.onBeforeRender; o.onBeforeRender = function (...a) { const t = tag.get(o) || 'rest'; counts[t] = (counts[t] || 0) + 1; return f.apply(this, a); }; });
        bb.look.quality = 3;
        rr.info.autoReset = false; rr.info.reset(); v.render(bb.state, 1, 0); const calls = rr.info.render.calls; rr.info.autoReset = true;
        return { dist: Math.round(bb.state.dist), forkAhead: bb.state.fork ? Math.round(bb.state.fork.d - bb.state.dist) : null, calls, counts };
      });
      console.log(name, JSON.stringify(r));
      await browser.close();
    }
  }
})();
