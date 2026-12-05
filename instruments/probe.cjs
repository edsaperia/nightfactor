// Instrument: drives lane changes and, at each sample, renders the same frame
// twice — with three.js's normal frustum culling and with culling off — and
// counts the pixels that differ (anything drawn only with culling off was
// wrongly culled). Also names which scenery group is responsible.
// usage: node probe.cjs <label> <w> <h> <query> <keys> [outdir]
const { chromium } = require('playwright');
const fs = require('fs');
const [label, W, H, query, keys, outdir = '/tmp/claude-0/s/499688121969/scratchpad/out'] = process.argv.slice(2);
fs.mkdirSync(outdir, { recursive: true });

(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ viewport: { width: +W, height: +H }, deviceScaleFactor: 1 });
  page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
  await page.goto(`http://localhost:${process.env.PORT || 4173}/?${query}`);
  await page.waitForFunction(() => window.battlebike && window.battlebike.state);
  await page.evaluate(() => {
    const bb = window.battlebike;
    // No obstacles, so nothing crashes and the run stays on the road.
    setInterval(() => { bb.state.obstacles.length = 0; }, 20);
    const v = bb.view;
    const w = v.world;
    const roots = [];
    w.gantries.forEach((g) => roots.push([g, 'gantry']));
    w.skybridges.forEach((g) => roots.push([g, 'footbridge']));
    w.lamps.forEach((g) => roots.push([g, 'lamp']));
    roots.push([w.city.group, 'city']);
    w.strips.forEach((s) => s.meshes.forEach((m) => roots.push([m, 'roadstrip'])));
    for (const [r, tag] of roots) r.traverse((o) => (o.userData.tag = tag));
    window.__probe = (shoot) => {
      const r = v.renderer, gl = r.getContext(), scene = v.scene;
      const W = gl.drawingBufferWidth, H = gl.drawingBufferHeight;
      const pn = performance.now.bind(performance);
      const t0 = pn();
      performance.now = () => t0;
      const rnd = Math.random;
      let seed = 1;
      Math.random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
      const read = () => { r.setRenderTarget(null); const b = new Uint8Array(W * H * 4); gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, b); return b; };
      const draw = () => { seed = 1; v.render(bb.state, 1, 0); return read(); };
      const all = [];
      scene.traverse((o) => { if (o.isMesh || o.isSprite || o.isPoints || o.isLine) all.push(o); });
      const saved = all.map((o) => o.frustumCulled);
      const diff = (a, b) => { let n = 0; for (let i = 0; i < a.length; i += 4) if (Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2])) > 12) n++; return n; };
      // which tagged meshes the normal render draws
      const drawn = {};
      const hooks = all.map((o) => { const f = o.onBeforeRender; o.onBeforeRender = function (...a) { const t = o.userData.tag || 'other'; drawn[t] = (drawn[t] || 0) + 1; return f.apply(this, a); }; return f; });
      const A = draw();
      all.forEach((o, i) => (o.onBeforeRender = hooks[i]));
      const A2 = draw();
      all.forEach((o) => (o.frustumCulled = false));
      const B = draw();
      const wrong = diff(A, B);
      const noise = diff(A, A2);
      // blame: uncull one group at a time and see how many wrong pixels it accounts for
      const blame = {};
      if (wrong > noise + 20) {
        for (const tag of ['gantry', 'footbridge', 'lamp', 'city', 'roadstrip', 'other']) {
          all.forEach((o, i) => (o.frustumCulled = (o.userData.tag || 'other') === tag ? false : saved[i]));
          const C = draw();
          blame[tag] = wrong - diff(C, B);
        }
      }
      all.forEach((o, i) => (o.frustumCulled = saved[i]));
      let shots;
      if (shoot) {
        const toURL = (buf) => { const c = document.createElement('canvas'); c.width = W; c.height = H; const ctx = c.getContext('2d'); const img = ctx.createImageData(W, H); for (let y = 0; y < H; y++) img.data.set(buf.subarray((H - 1 - y) * W * 4, (H - y) * W * 4), y * W * 4); ctx.putImageData(img, 0, 0); return c.toDataURL('image/png'); };
        shots = { culled: toURL(A), unculled: toURL(B) };
      }
      draw(); // leave the canvas showing the normal frame
      performance.now = pn;
      Math.random = rnd;
      const s = bb.state;
      return { dist: +s.dist.toFixed(1), lead: +s.leadX.toFixed(2), road: [s.roadLeft, s.roadRight], camX: +v.camX.toFixed(2), turn: +v.camTurn.toFixed(3), wrong, noise, blame, drawn, shots };
    };
  });
  await page.waitForFunction(() => window.battlebike.state.dist > 120, null, { timeout: 120000 });
  const rows = [];
  let worst = null;
  const sample = async (note) => {
    const res = await page.evaluate(() => window.__probe(false));
    res.note = note;
    rows.push(res);
    console.log(JSON.stringify({ ...res, shots: undefined }));
    if (!worst || res.wrong > worst.wrong) worst = res;
  };
  // keys: e.g. "LLLLLL RRRRRR" ; each char a key press, space = pause; samples between
  for (const k of keys) {
    if (k === ' ') { for (let i = 0; i < 3; i++) await sample('hold'); continue; }
    await page.keyboard.press(k === 'L' ? 'ArrowLeft' : 'ArrowRight');
    for (let i = 0; i < 3; i++) await sample(k);
  }
  // Re-shoot the worst moment for a picture pair
  const pops = rows.filter((r) => r.wrong > r.noise + 20).length;
  console.log(`SUMMARY ${label}: samples=${rows.length} withWrongCulling=${pops} maxWrongPixels=${worst.wrong} at dist=${worst.dist}`);
  fs.writeFileSync(`${outdir}/${label}.json`, JSON.stringify(rows.map((r) => ({ ...r, shots: undefined })), null, 1));
  // take a picture pair at the first sample that has wrong culling, by sampling until one appears
  for (let i = 0; i < 40; i++) {
    const res = await page.evaluate(() => window.__probe(true));
    if (res.wrong > res.noise + 200 || i === 39) {
      for (const k of ['culled', 'unculled']) fs.writeFileSync(`${outdir}/${label}-${k}.png`, Buffer.from(res.shots[k].split(',')[1], 'base64'));
      console.log(`PAIR ${label}: dist=${res.dist} wrong=${res.wrong} blame=${JSON.stringify(res.blame)}`);
      break;
    }
    await page.keyboard.press(i % 6 < 3 ? 'ArrowLeft' : 'ArrowRight');
  }
  await browser.close();
})();
