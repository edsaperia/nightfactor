// Instrument (measures, asserts nothing): ride through a fork taking a chosen branch,
// then record every frame from 140 m past the fork to 560 m past it, which spans the
// point where the rules drop the branch not taken (500 m). For each frame it counts
// the pixels that belong to side roads, by drawing the frame twice with time and
// randomness held still, once with the side-road strips hidden, and counting the
// pixels that differ (as PR #22 did). Saves a frame strip of the curve away.
// usage: node drop.cjs <label> <port> <w> <h> <seed> <take: ramp|straight>
const { chromium } = require('playwright');
const fs = require('fs');
const [label, port, W, H, seed, take] = process.argv.slice(2);
const outdir = `/tmp/claude-0/s/823067108414/scratchpad/out/${label}`;
fs.mkdirSync(outdir, { recursive: true });

(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ viewport: { width: +W, height: +H }, deviceScaleFactor: 1 });
  page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
  await page.goto(`http://localhost:${port}/?seed=${seed}&skip=${process.env.SKIP || 480}&slow=${process.env.SLOW || 0.35}&quality=${process.env.QUALITY || 1}`);
  await page.waitForFunction(() => window.battlebike && window.battlebike.state && window.battlebike.state.dist > 5);
  await page.evaluate(([take, FORKN, TAKE1]) => {
    const bb = window.battlebike, v = bb.view;
    setInterval(() => { bb.state.obstacles.length = 0; bb.state.alive || 0; }, 20);
    window.__rec = { rows: [], shots: [], fork: null, take };
    window.__forkN = FORKN; window.__take1 = TAKE1;
    const orig = v.render.bind(v);
    const strips = () => v.world.strips.slice(1).flatMap((st) => st.meshes);
    v.render = (s, alpha, dt) => {
      // Steer onto the chosen branch on the approach.
      const f = s.fork;
      if (f && f.d - s.dist < 200) {
        const rec = window.__rec;
        rec.seen = rec.seen || [];
        if (!rec.seen.includes(f.d)) rec.seen.push(f.d);
        const target = rec.seen.length >= window.__forkN;
        if (target) rec.fork = { d: f.d, level: f.level, ramp: f.ramp, rampTo: f.rampTo, boundary: f.boundary, left: f.left, right: f.right, joinD: f.joinD };
        const wantRight = ((target ? take : window.__take1) === 'ramp') === (f.ramp === 'right');
        const lane = wantRight ? f.boundary + 1 : f.boundary;
        if (s.lead !== lane) { s.lead = lane; s.leadX = s.prevLeadX = lane; }
      }
      orig(s, alpha, dt);
      const rec = window.__rec;
      if (!rec.fork || s.fork) return;
      const x = s.dist - rec.fork.d;
      if (x < 140 || x > 560 || rec.done) { if (x > 560) rec.done = true; return; }
      const r = v.renderer, gl = r.getContext();
      const Wb = gl.drawingBufferWidth, Hb = gl.drawingBufferHeight;
      const read = () => { r.setRenderTarget(null); const b = new Uint8Array(Wb * Hb * 4); gl.readPixels(0, 0, Wb, Hb, gl.RGBA, gl.UNSIGNED_BYTE, b); return b; };
      const realNow = performance.now, realRandom = Math.random;
      const t0 = realNow.call(performance);
      performance.now = () => t0;
      const draw = (hide) => {
        let sd = 1;
        Math.random = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
        const prev = v.scene.onBeforeRender;
        if (hide) v.scene.onBeforeRender = () => strips().forEach((m) => (m.visible = false));
        orig(s, alpha, 0);
        v.scene.onBeforeRender = prev;
        return read();
      };
      // Which strips draw the branch not taken (and its joining road), as world.update fills them.
      const from = s.dist - 40, to = s.dist + 440;
      const inView = v.sideRoads.filter((q) => (q.kind === 'split' ? q.d < to && q.d + 440 > from : q.d > from && q.d - 440 < to));
      const split = v.sideRoads.find((q) => q.kind === 'split' && q.d === rec.fork.d);
      const theirs = (q) => q && (q.kind === 'split' || (split && q.fork && q.fork.d === split.d && q.level === split.level));
      const stripMeshes = (pick) => v.world.strips.slice(1).flatMap((st, i) => (pick(inView[i]) ? st.meshes : []));
      const a = draw(false), b = draw(true);
      const onlyTheirs = (() => {
        const prev = v.scene.onBeforeRender;
        let sd = 1;
        Math.random = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
        v.scene.onBeforeRender = () => stripMeshes(theirs).forEach((m) => (m.visible = false));
        orig(s, alpha, 0);
        v.scene.onBeforeRender = prev;
        return read();
      })();
      performance.now = realNow;
      Math.random = realRandom;
      const diff = (p, q) => { let n = 0; for (let i = 0; i < p.length; i += 4) if (Math.max(Math.abs(p[i] - q[i]), Math.abs(p[i + 1] - q[i + 1]), Math.abs(p[i + 2] - q[i + 2])) > 40) n++; return n; };
      const n = diff(a, b), nt = diff(a, onlyTheirs);
      rec.rows.push({ x: +x.toFixed(1), split: s.aux.some((q) => q.kind === 'split' && q.d === rec.fork.d), sidePx: n, theirsPx: nt, roles: inView.map((q) => (theirs(q) ? 'T' : 'Y')).join('') });
      // A frame strip: one picture every 30 m from 140 m on.
      const due = 140 + rec.shots.length * 30;
      if (x >= due && rec.shots.length < 15) {
        const c = document.createElement('canvas'); c.width = Wb; c.height = Hb;
        const ctx = c.getContext('2d'); const img = ctx.createImageData(Wb, Hb);
        for (let y = 0; y < Hb; y++) img.data.set(a.subarray((Hb - 1 - y) * Wb * 4, (Hb - y) * Wb * 4), y * Wb * 4);
        ctx.putImageData(img, 0, 0);
        rec.shots.push({ x: Math.round(x), url: c.toDataURL('image/png') });
      }
    };
  }, [take, +(process.env.FORKN || 1), process.env.TAKE1 || 'ramp']);
  await page.waitForFunction(() => window.__rec.done, null, { timeout: 900000, polling: 500 });
  const rec = await page.evaluate(() => window.__rec);
  console.log(`${label}: fork ${JSON.stringify(rec.fork)} took ${take}`);
  let lastSplit = null;
  for (const r of rec.rows) {
    const mark = lastSplit !== null && lastSplit !== r.split ? '   <-- rules drop the branch' : '';
    console.log(`  x=${r.x}  split=${r.split ? 'Y' : '-'}  branchNotTakenPx=${r.theirsPx}  allSideRoadsPx=${r.sidePx}  strips=${r.roles}${mark}`);
    lastSplit = r.split;
  }
  fs.writeFileSync(`${outdir}/rows.json`, JSON.stringify({ fork: rec.fork, rows: rec.rows }, null, 1));
  for (const s of rec.shots) fs.writeFileSync(`${outdir}/x${String(s.x).padStart(3, '0')}.png`, Buffer.from(s.url.split(',')[1], 'base64'));
  await browser.close();
})();
