#!/usr/bin/env node
// A performance report from someone else's computer, on the live game (or any address), in any browser Playwright
// drives: the load line, a ride of a set length in 15 s windows, and the game's own perf report.
// How to use it and where the report goes: docs/OUTSIDE-REPORTS.md.
//   node scripts/outside-perf.cjs --browser firefox [--url https://nightf.actor/] [--seconds 180] [--out report.md]
// Headed (a real window, so the real graphics card), maximised, with a fresh profile each visit.
const { firefox, chromium, webkit } = require('playwright');
const fs = require('fs');
const os = require('os');

const arg = (name, dflt) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : dflt;
};
const browserName = arg('browser', 'firefox');
const base = arg('url', 'https://nightf.actor/');
const seconds = Number(arg('seconds', '180'));
const out = arg('out', `perf-reports/${new Date().toISOString().slice(0, 10)}-${browserName}-${os.hostname().replace(/[^A-Za-z0-9-]/g, '')}.md`);
const channel = arg('channel', undefined); // e.g. 'chrome' or 'msedge' with --browser chromium
const headless = process.argv.includes('--headless'); // only for testing the script: a headless browser may not use the graphics card
const types = { firefox, chromium, webkit };
// --cruise 1e9 (a number, or a schedule, 40,1e6,max@60; --cruise-loop to go round it): the cruise bot rides the run at that
// number, so at its speed (?cruise: src/cruise.ts), instead of the autopilot at whatever number: the report is at a speed chosen.
const cruise = arg('cruise', undefined);
const url = base + (base.includes('?') ? '&' : '?') + (cruise ? `perf&autopilot&cruise=${cruise}${process.argv.includes('--cruise-loop') ? '&cruiseLoop' : ''}` : 'perf&autopilot');

async function visit(context, ride) {
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  const t0 = Date.now();
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForSelector('#play', { state: 'visible', timeout: 180000 });
  const playAt = (Date.now() - t0) / 1000;
  // the load line is written once the title warm is done; give it a moment
  await page.waitForFunction(() => window.battlebike?.load?.line && /done at/.test(window.battlebike.load.line), null, { timeout: 60000 }).catch(() => {});
  const info = await page.evaluate(() => {
    const gl = document.createElement('canvas').getContext('webgl2') || document.createElement('canvas').getContext('webgl');
    const dbg = gl && gl.getExtension('WEBGL_debug_renderer_info');
    return {
      load: window.battlebike?.load?.line ?? '(no load line)',
      renderer: gl ? (dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)) : '(no WebGL)',
      ua: navigator.userAgent,
      screen: `${screen.width}x${screen.height} CSS at a pixel ratio of ${devicePixelRatio}; window ${innerWidth}x${innerHeight}`,
      cores: navigator.hardwareConcurrency,
    };
  });
  if (!ride) return { playAt, info, errors };
  await page.click('#play');
  const rode = await page.evaluate(
    (ms) =>
      new Promise((done) => {
        const ts = [];
        const cruise = [];
        const start = performance.now();
        const step = (t) => {
          ts.push(t);
          // (the cruise bot's line every 15 s: the speed wanted and ridden, the number)
          const g = window.battlebike;
          if (g?.cruise && t - start >= cruise.length * 15000) cruise.push(`${((t - start) / 1000).toFixed(0)} s: ${g.cruise.status(g.state)}`);
          if (t - start < ms) requestAnimationFrame(step);
          else done({ ts, cruise });
        };
        requestAnimationFrame(step);
      }),
    seconds * 1000,
  );
  const { ts: frames, cruise: cruiseLines } = rode;
  const report = await page.evaluate(() => window.battlebike?.perf?.data?.().report ?? '(no perf report)');
  const linkedInPlay = await page.evaluate(() => (window.battlebike?.perf?.links?.() ?? []).filter((l) => l.play).length);
  return { playAt, info, errors, frames, report, linkedInPlay, cruiseLines };
}

function windows(ts) {
  const rows = [];
  const t0 = ts[0];
  for (let w = 0; w * 15000 < ts[ts.length - 1] - t0; w++) {
    const gaps = [];
    let worst = 0, worstAt = 0;
    for (let i = 1; i < ts.length; i++) {
      if (ts[i] - t0 < w * 15000 || ts[i] - t0 >= (w + 1) * 15000) continue;
      const g = ts[i] - ts[i - 1];
      gaps.push(g);
      if (g > worst) { worst = g; worstAt = (ts[i] - t0) / 1000; }
    }
    if (gaps.length < 2) continue;
    const s = [...gaps].sort((a, b) => a - b);
    const sum = gaps.reduce((a, b) => a + b, 0);
    const p99 = s[Math.min(s.length - 1, Math.floor(s.length * 0.99))];
    rows.push(
      `| ${w * 15}–${(w + 1) * 15} s | ${((1000 * gaps.length) / sum).toFixed(1)} | ${(1000 / p99).toFixed(1)} | ${s[s.length >> 1].toFixed(1)} | ${((100 * gaps.filter((g) => g > 20).length) / gaps.length).toFixed(0)}% | ${gaps.filter((g) => g > 50).length} | ${worst.toFixed(0)} ms at ${worstAt.toFixed(1)} s |`,
    );
  }
  return rows;
}

(async () => {
  const type = types[browserName];
  if (!type) throw new Error(`--browser must be firefox, chromium or webkit`);
  const launch = { headless, args: browserName === 'chromium' ? ['--start-maximized'] : [] };
  if (channel) launch.channel = channel;
  const browser = await type.launch(launch);
  const ctxOpts = { viewport: null };
  // first visit: a fresh profile, loaded and ridden
  let ctx = await browser.newContext(ctxOpts);
  const first = await visit(ctx, true);
  // a reload in the same profile: the load line only
  const again = await visit(ctx, false);
  await ctx.close();
  const version = browser.version();
  await browser.close();

  const lines = [
    `# Night Factor performance report: ${browserName} ${version}`,
    '',
    `Made by \`scripts/outside-perf.cjs\` on ${new Date().toISOString()}, ${url}, ${seconds} s ridden ${cruise ? `by the cruise bot at ${cruise}` : 'on autopilot'} (nothing harms the bikes).`,
    '',
    '## The machine',
    `- OS: ${os.type()} ${os.release()} (${os.arch()}); CPU: ${os.cpus()[0]?.model ?? '?'} (${first.info.cores} threads); memory ${(os.totalmem() / 2 ** 30).toFixed(0)} GB`,
    `- Graphics, as the browser names it: ${first.info.renderer}`,
    `- Browser: ${first.info.ua}`,
    `- Screen: ${first.info.screen}`,
    '- Refresh rate, graphics card and anything the browser hides: *add them here by hand*',
    '',
    '## Loading',
    `- First visit (fresh profile): title card at ${first.playAt.toFixed(1)} s by the script's clock`,
    '```',
    first.info.load,
    '```',
    `- Reload (same profile): title card at ${again.playAt.toFixed(1)} s`,
    '```',
    again.info.load,
    '```',
    '',
    '## The ride, in 15 s windows',
    '| Window | fps | 1% low fps | median gap ms | frames > 20 ms | frames > 50 ms | worst |',
    '| --- | --- | --- | --- | --- | --- | --- |',
    ...windows(first.frames),
    '',
    ...(cruise ? ['', '## The cruise bot, every 15 s', '```', ...first.cruiseLines, '```', ''] : []),
    `Shader programs made during play: ${first.linkedInPlay} (should be 0).`,
    `Page errors: ${[...first.errors, ...again.errors].join('; ') || 'none'}.`,
    '',
    '## The game\'s own perf report',
    '```',
    first.report,
    '```',
    '',
    '## What was seen',
    '*Add by hand: what the game looked like and felt like (slow all the time, stutters, a slow load), and anything odd.*',
    '',
  ];
  fs.mkdirSync(require('path').dirname(out), { recursive: true });
  fs.writeFileSync(out, lines.join('\n'));
  console.log(`written ${out}`);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
