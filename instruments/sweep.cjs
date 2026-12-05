// Instrument: with the game paused at a fixed distance, slides the camera sideways
// in small steps (what a lane change does to it) and measures how much of the
// picture changes between neighbouring steps. A smooth slide changes a little;
// something popping in or out shows as a spike. Spikes are blamed on a scenery
// group by hiding one group at a time.
// usage: node sweep.cjs <label> <w> <h> <query> <camFrom> <camTo> <step> [shoot]
const { chromium } = require('playwright');
const fs = require('fs');
const [label, W, H, query, from, to, stepArg, shoot] = process.argv.slice(2);
const outdir = '/tmp/claude-0/s/499688121969/scratchpad/out';
fs.mkdirSync(outdir, { recursive: true });

(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ viewport: { width: +W, height: +H }, deviceScaleFactor: 1 });
  page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
  await page.goto(`http://localhost:${process.env.PORT || 4173}/?${query}`);
  await page.waitForFunction(() => window.battlebike && window.battlebike.state && window.battlebike.state.dist > 5);
  await page.evaluate(() => setInterval(() => { window.battlebike.state.obstacles.length = 0; }, 20));
  await page.waitForTimeout(1500);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  const res = await page.evaluate(([from, to, step]) => {
    const bb = window.battlebike, v = bb.view, w = v.world;
    const roots = [];
    w.gantries.forEach((g) => roots.push([g, 'gantry']));
    w.skybridges.forEach((g) => roots.push([g, 'footbridge']));
    w.lamps.forEach((g) => roots.push([g, 'lamp']));
    roots.push([w.city.group, 'city']);
    w.strips.forEach((s, i) => s.meshes.forEach((m) => roots.push([m, i ? 'sideroad' : 'road'])));
    for (const [r, tag] of roots) r.traverse((o) => (o.userData.tag = tag));
    const r = v.renderer, gl = r.getContext(), scene = v.scene;
    const W = gl.drawingBufferWidth, H = gl.drawingBufferHeight;
    const t0 = performance.now();
    performance.now = () => t0;
    let seed = 1;
    Math.random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const read = () => { r.setRenderTarget(null); const b = new Uint8Array(W * H * 4); gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, b); return b; };
    const draw = (x) => { seed = 1; v.camX = x; v.camTurn = 0; v.render(bb.state, 1, 0); return read(); };
    const diff = (a, b) => { let n = 0; for (let i = 0; i < a.length; i += 4) if (Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2])) > 40) n++; return n; };
    const rows = [];
    let prev = draw(from);
    for (let x = from + step; x <= to + 1e-9; x += step) {
      const cur = draw(x);
      rows.push([+x.toFixed(3), diff(prev, cur)]);
      prev = cur;
    }
    return { dist: bb.state.dist, rows, W, H };
  }, [+from, +to, +stepArg]);
  const vals = res.rows.map((r) => r[1]).sort((a, b) => a - b);
  const median = vals[Math.floor(vals.length / 2)];
  const spikes = res.rows.filter((r) => r[1] > Math.max(3 * median, median + 300));
  console.log(`SWEEP ${label}: dist=${res.dist.toFixed(1)} steps=${res.rows.length} medianChanged=${median} spikes=${spikes.length}`);
  for (const s of spikes.slice(0, 30)) console.log('  spike at camX', s[0], 'changed', s[1]);
  // blame each spike
  for (const s of spikes.slice(0, 12)) {
    const blame = await page.evaluate(([a, b]) => {
      const bb = window.battlebike, v = bb.view, r = v.renderer, gl = r.getContext(), scene = v.scene;
      const W = gl.drawingBufferWidth, H = gl.drawingBufferHeight;
      let seed = 1;
      const read = () => { r.setRenderTarget(null); const buf = new Uint8Array(W * H * 4); gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, buf); return buf; };
      const draw = (x) => { seed = 1; v.camX = x; v.camTurn = 0; v.render(bb.state, 1, 0); return read(); };
      const diff = (p, q) => { let n = 0; for (let i = 0; i < p.length; i += 4) if (Math.max(Math.abs(p[i] - q[i]), Math.abs(p[i + 1] - q[i + 1]), Math.abs(p[i + 2] - q[i + 2])) > 40) n++; return n; };
      const all = [];
      scene.traverse((o) => { if (o.isMesh || o.isSprite || o.isPoints || o.isLine) all.push(o); });
      const out = { base: diff(draw(a), draw(b)) };
      // which objects change their drawn state between the two steps
      const drawnAt = (x) => { const set = new Set(); const hooks = all.map((o) => { const f = o.onBeforeRender; o.onBeforeRender = function (...q) { set.add(o); return f.apply(this, q); }; return f; }); draw(x); all.forEach((o, i) => (o.onBeforeRender = hooks[i])); return set; };
      const da = drawnAt(a), db = drawnAt(b);
      const flips = {};
      for (const o of all) if (da.has(o) !== db.has(o)) { const t = o.userData.tag || 'other'; flips[t] = (flips[t] || 0) + 1; }
      out.flips = flips;
      for (const tag of ['gantry', 'footbridge', 'lamp', 'city', 'road', 'sideroad', 'other']) {
        const hidden = all.filter((o) => (o.userData.tag || 'other') === tag && o.visible);
        hidden.forEach((o) => (o.visible = false));
        out[tag] = diff(draw(a), draw(b));
        hidden.forEach((o) => (o.visible = true));
      }
      return out;
    }, [+(s[0] - +stepArg).toFixed(3), s[0]]);
    console.log('  blame', s[0], JSON.stringify(blame));
  }
  if (shoot && spikes.length) {
    const s = spikes[0];
    const shots = await page.evaluate(([a, b]) => {
      const bb = window.battlebike, v = bb.view, r = v.renderer, gl = r.getContext();
      const W = gl.drawingBufferWidth, H = gl.drawingBufferHeight;
      const read = () => { r.setRenderTarget(null); const buf = new Uint8Array(W * H * 4); gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, buf); return buf; };
      const toURL = (buf) => { const c = document.createElement('canvas'); c.width = W; c.height = H; const ctx = c.getContext('2d'); const img = ctx.createImageData(W, H); for (let y = 0; y < H; y++) img.data.set(buf.subarray((H - 1 - y) * W * 4, (H - y) * W * 4), y * W * 4); ctx.putImageData(img, 0, 0); return c.toDataURL('image/png'); };
      const out = [];
      for (const x of [a, b]) { v.camX = x; v.camTurn = 0; v.render(bb.state, 1, 0); out.push(toURL(read())); }
      return out;
    }, [+(s[0] - +stepArg).toFixed(3), s[0]]);
    shots.forEach((u, i) => fs.writeFileSync(`${outdir}/${label}-pop${i}.png`, Buffer.from(u.split(',')[1], 'base64')));
    console.log(`  pair saved: ${outdir}/${label}-pop0.png / pop1.png (camX ${(s[0] - +stepArg).toFixed(3)} -> ${s[0]})`);
  }
  fs.writeFileSync(`${outdir}/${label}-sweep.json`, JSON.stringify(res.rows));
  await browser.close();
})();
