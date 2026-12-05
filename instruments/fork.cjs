// Instrument: paused on the approach to a fork, put the lead bike either side of
// the fork's dividing line (and, as a control, one lane apart on the same side),
// render each, and measure how much of the picture changes, blamed per scenery
// group by hiding one group at a time. Also lists the height of every footbridge
// and gantry, and which side roads are drawn.
// usage: node fork.cjs <label> <w> <h> <query> <aheadOfFork>
const { chromium } = require('playwright');
const fs = require('fs');
const [label, W, H, query, ahead] = process.argv.slice(2);
const outdir = '/tmp/claude-0/s/499688121969/scratchpad/out';
fs.mkdirSync(outdir, { recursive: true });

(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ viewport: { width: +W, height: +H }, deviceScaleFactor: 1 });
  page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
  await page.goto(`http://localhost:${process.env.PORT || 4173}/?${query}`);
  await page.waitForFunction(() => window.battlebike && window.battlebike.state && window.battlebike.state.dist > 5);
  await page.evaluate((m) => { window.__minLevel = m; setInterval(() => { window.battlebike.state.obstacles.length = 0; }, 20); }, process.env.MINLEVEL || 0);
  // run until the fork is the right distance ahead
  await page.waitForFunction((a) => { const s = window.battlebike.state; return s.fork && s.fork.level >= (+window.__minLevel || 0) && s.fork.d - s.dist < a; }, +ahead, { timeout: 300000, polling: 16 });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  const out = await page.evaluate(() => {
    const bb = window.battlebike, v = bb.view, w = v.world, s = bb.state;
    const roots = [];
    w.gantries.forEach((g) => roots.push([g, 'gantry']));
    w.skybridges.forEach((g) => roots.push([g, 'footbridge']));
    w.lamps.forEach((g) => roots.push([g, 'lamp']));
    roots.push([w.city.group, 'city']);
    w.strips.forEach((st, i) => st.meshes.forEach((m) => roots.push([m, i ? 'sideroad' : 'road'])));
    for (const [r, tag] of roots) r.traverse((o) => (o.userData.tag = tag));
    const r = v.renderer, gl = r.getContext(), scene = v.scene;
    const W = gl.drawingBufferWidth, H = gl.drawingBufferHeight;
    const t0 = performance.now();
    performance.now = () => t0;
    let seed = 1;
    Math.random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const read = () => { r.setRenderTarget(null); const b = new Uint8Array(W * H * 4); gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, b); return b; };
    const cam = v.camX;
    const setLead = (lane) => { s.lead = lane; s.leadX = s.prevLeadX = lane; };
    const draw = (lane) => { setLead(lane); seed = 1; v.camX = cam; v.camTurn = 0; v.render(s, 1, 0); v.camX = cam; v.camTurn = 0; v.render(s, 1, 0); return read(); };
    const diff = (a, b) => { let n = 0; for (let i = 0; i < a.length; i += 4) if (Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2])) > 40) n++; return n; };
    const all = [];
    scene.traverse((o) => { if (o.isMesh || o.isSprite || o.isPoints || o.isLine) all.push(o); });
    const toURL = (buf) => { const c = document.createElement('canvas'); c.width = W; c.height = H; const ctx = c.getContext('2d'); const img = ctx.createImageData(W, H); for (let y = 0; y < H; y++) img.data.set(buf.subarray((H - 1 - y) * W * 4, (H - y) * W * 4), y * W * 4); ctx.putImageData(img, 0, 0); return c.toDataURL('image/png'); };
    const f = s.fork;
    const b = f.boundary;
    // Keep the bike away from the fork line's own drawing: compare b-1 -> b (same side) with b -> b+1 (across).
    const furniture = (lane) => { draw(lane); return { footbridgeY: w.skybridges.map((g) => +g.position.y.toFixed(1) + '@' + g.position.z.toFixed(0)), gantryY: w.gantries.map((g) => +g.position.y.toFixed(1) + '@' + g.position.z.toFixed(0)) }; };
    const pair = (a, c) => {
      const res = { lanes: [a, c], changed: diff(draw(a), draw(c)) };
      for (const tag of ['gantry', 'footbridge', 'lamp', 'city', 'road', 'sideroad', 'other']) {
        const hidden = all.filter((o) => (o.userData.tag || 'other') === tag && o.visible);
        const hideAll = () => all.forEach((o) => { if ((o.userData.tag || 'other') === tag) o.visible = false; });
        // hide after world.update has set visibility (render sets it), so hook onBeforeRender of the scene
        const prev = scene.onBeforeRender;
        scene.onBeforeRender = () => hideAll();
        res['without_' + tag] = diff(draw(a), draw(c));
        scene.onBeforeRender = prev;
        draw(a);
        hidden.forEach((o) => (o.visible = true));
      }
      return res;
    };
    const info = { dist: +s.dist.toFixed(1), forkD: f.d, joinD: f.joinD, left: f.left, right: f.right, boundary: b, level: f.level, ramp: f.ramp, rampTo: f.rampTo, joins: f.joins };
    const same = pair(b - 1, b);
    const across = pair(b, b + 1);
    const furnL = furniture(b), furnR = furniture(b + 1);
    const shots = [toURL(draw(b)), toURL(draw(b + 1))];
    draw(b);
    return { info, same, across, furnL, furnR, shots };
  });
  console.log(`FORK ${label}:`, JSON.stringify(out.info));
  console.log('  same side (control):', JSON.stringify(out.same));
  console.log('  across the divide:  ', JSON.stringify(out.across));
  console.log('  furniture, lined up left :', JSON.stringify(out.furnL));
  console.log('  furniture, lined up right:', JSON.stringify(out.furnR));
  out.shots.forEach((u, i) => fs.writeFileSync(`${outdir}/${label}-${i ? 'right' : 'left'}.png`, Buffer.from(u.split(',')[1], 'base64')));
  await browser.close();
})();
