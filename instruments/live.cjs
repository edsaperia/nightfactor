// Instrument: real play with real key presses across a fork's dividing lane and
// on through the fork. Each sample logs which side roads are drawn (kind, level,
// lanes), and the heights of the lamps, gantries and footbridges beyond the fork,
// and saves a screenshot. A pop shows as a side road that comes and goes, or a
// height that jumps between consecutive samples.
// usage: node live.cjs <label> <w> <h> <query> <aheadOfFork> <keys>
const { chromium } = require('playwright');
const fs = require('fs');
const [label, W, H, query, ahead, keys] = process.argv.slice(2);
const outdir = `/tmp/claude-0/s/499688121969/scratchpad/out/${label}`;
fs.mkdirSync(outdir, { recursive: true });

(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ viewport: { width: +W, height: +H }, deviceScaleFactor: 1 });
  page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
  await page.goto(`http://localhost:${process.env.PORT || 4173}/?${query}`);
  await page.waitForFunction(() => window.battlebike && window.battlebike.state && window.battlebike.state.dist > 5);
  await page.evaluate((m) => { window.__minLevel = m; setInterval(() => { window.battlebike.state.obstacles.length = 0; }, 20); }, process.env.MINLEVEL || 0);
  await page.waitForFunction((a) => { const s = window.battlebike.state; return s.fork && s.fork.level >= (+window.__minLevel || 0) && s.fork.d - s.dist < a; }, +ahead, { timeout: 300000, polling: 16 });
  const forkInfo = await page.evaluate(() => { const f = window.battlebike.state.fork; window.__fork = f; return f; });
  console.log('FORK', JSON.stringify(forkInfo));
  const sample = () => page.evaluate(() => {
    const bb = window.battlebike, s = bb.state, w = bb.view.world, f = window.__fork;
    const strips = w.strips.slice(1).map((st) => st.meshes[0].visible);
    // the side roads drawn: the world's inView list is local, so recompute what it sees from the strip textures
    const seen = w.strips.slice(1).map((st) => {
      if (!st.meshes[0].visible) return '-';
      let n = 0, rise = 0;
      for (let i = 0; i < 256; i++) { const a = st.data[i * 4 + 3]; if (a) { n++; } }
      return `on(${n})`;
    });
    const beyond = (g) => g.position.z < -(f.d - s.dist) - 30;
    const furn = [];
    w.lamps.forEach((g) => { if (beyond(g)) furn.push(['lamp', Math.round(-g.position.z), +g.position.y.toFixed(2)]); });
    w.gantries.forEach((g) => { if (beyond(g)) furn.push(['gantry', Math.round(-g.position.z), +g.position.y.toFixed(2)]); });
    w.skybridges.forEach((g) => { if (beyond(g)) furn.push(['footbridge', Math.round(-g.position.z), +g.position.y.toFixed(2)]); });
    return { dist: +s.dist.toFixed(1), toFork: +(f.d - s.dist).toFixed(1), lead: s.lead, heading: s.fork ? (s.lead > s.fork.boundary ? 'R' : 'L') : 'taken', aux: s.aux.length, sideStrips: seen.join(' '), furn };
  });
  const rows = [];
  let n = 0;
  const shoot = async (tag) => {
    const r = await sample();
    r.tag = tag;
    r.n = n;
    await page.screenshot({ path: `${outdir}/${String(n).padStart(3, '0')}.png` });
    n++;
    rows.push(r);
    console.log(JSON.stringify(r));
  };
  for (const k of keys) {
    if (k === '.') { await shoot('.'); continue; }
    await shoot(`before ${k}`);
    await page.keyboard.press(k === 'L' ? 'ArrowLeft' : 'ArrowRight');
    await shoot(`after ${k}`);
  }
  // keep riding until well past the fork
  while (rows.at(-1).toFork > -(+process.env.END || 150)) await shoot('.');
  fs.writeFileSync(`${outdir}/rows.json`, JSON.stringify(rows, null, 1));
  await browser.close();
})();
