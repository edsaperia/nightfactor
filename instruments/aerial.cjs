// Instrument (measures nothing): ride through a fork taking a chosen branch, keeping only the
// obstacles on the branch not taken, and at chosen distances past the fork draw the scene from
// a high camera behind and above, to see the shape of the branch as it leaves, how it meets
// the towers, and whether the things on it follow. No bloom (drawn straight with the renderer).
// usage: node aerial.cjs <label> <port> <seed> <take: ramp|straight>
const { chromium } = require('playwright');
const fs = require('fs');
const [label, port, seed, take] = process.argv.slice(2);
const outdir = `/tmp/claude-0/s/823067108414/scratchpad/out/aerial-${label}`;
fs.mkdirSync(outdir, { recursive: true });
const AT = [150, 200, 250, 300, 350, 400, 450];

(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
  page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
  await page.goto(`http://localhost:${port}/?seed=${seed}&skip=480&slow=0.35&quality=1`);
  await page.waitForFunction(() => window.battlebike && window.battlebike.state && window.battlebike.state.dist > 5);
  await page.evaluate(([take, AT]) => {
    const bb = window.battlebike, v = bb.view;
    const rec = (window.__rec = { fork: null, shots: [], take, offRoad: [] });
    // Keep only obstacles on the other side of the fork's divide, beyond it: the branch not taken.
    setInterval(() => {
      const s = bb.state, f = s.fork || rec.fork;
      if (!f) { s.obstacles.length = 0; return; }
      const mineRight = (take === 'ramp') === (f.ramp === 'right');
      const theirs = (o) => o.d > f.d + 5 && (mineRight ? o.lane <= f.boundary : o.lane > f.boundary);
      s.obstacles = s.obstacles.filter(theirs);
    }, 20);
    const orig = v.render.bind(v);
    v.render = (s, alpha, dt) => {
      const f = s.fork;
      if (f && f.d - s.dist < 200) {
        rec.fork = { d: f.d, level: f.level, ramp: f.ramp, rampTo: f.rampTo, boundary: f.boundary, left: f.left, right: f.right, joinD: f.joinD };
        const wantRight = (take === 'ramp') === (f.ramp === 'right');
        const lane = wantRight ? f.boundary + 1 : f.boundary;
        if (s.lead !== lane) { s.lead = lane; s.leadX = s.prevLeadX = lane; }
      }
      orig(s, alpha, dt);
      if (!rec.fork || s.fork) return;
      const x = s.dist - rec.fork.d;
      const due = AT[rec.shots.length];
      if (due === undefined) { rec.done = true; return; }
      if (x < due) return;
      const cam = v.camera, r = v.renderer;
      const saved = { p: cam.position.clone(), q: cam.quaternion.clone(), fov: cam.fov, far: cam.far };
      cam.position.set(0, 140, 90);
      cam.fov = 60; cam.far = 2000; cam.updateProjectionMatrix();
      cam.lookAt(0, -30, -220);
      const fog = v.scene.fog; v.scene.fog = null;
      r.setRenderTarget(null);
      r.render(v.scene, cam);
      v.scene.fog = fog;
      const url = r.domElement.toDataURL('image/png');
      cam.position.copy(saved.p); cam.quaternion.copy(saved.q); cam.fov = saved.fov; cam.far = saved.far; cam.updateProjectionMatrix();
      const off = [...s.obstacles, ...s.offRoad].map((o) => Math.round(o.d - rec.fork.d) + '@' + o.lane).join(' ');
      rec.shots.push({ x: Math.round(x), url, off });
    };
  }, [take, AT]);
  await page.waitForFunction(() => window.__rec.done, null, { timeout: 1500000, polling: 500 });
  const rec = await page.evaluate(() => window.__rec);
  console.log(`${label}: fork ${JSON.stringify(rec.fork)} took ${take}`);
  for (const s of rec.shots) {
    console.log(`  x=${s.x} obstacles (m past fork @ lane): ${s.off}`);
    fs.writeFileSync(`${outdir}/x${String(s.x).padStart(3, '0')}.png`, Buffer.from(s.url.split(',')[1], 'base64'));
  }
  await browser.close();
})();
