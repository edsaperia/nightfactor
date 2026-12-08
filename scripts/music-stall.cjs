// The music through main-thread stalls (Ed, question 532, 2026-12-08; after Witch's tools/music-lab/flight.cjs):
//   node scripts/music-stall.cjs [seconds]        (default 34; about a minute in all)
//   FIXED=1 node scripts/music-stall.cjs          (the old fixed 0.35 s look-ahead, to compare)
//
// Serves the source through Vite, opens a blank page in headless Chromium with sound allowed, and starts the game's
// own sound engine there (GameAudio from src/audio/audio.ts: the real Music, look-ahead and watchdog, on a real
// AudioContext; no game, no drawing). The speed sweeps up and down through the drum & bass switch, so the tempo
// changes as it would in play. Then it busies the page's main thread: 1.5 s four times (4 s apart), and 0.3 s twice,
// each at the worst moment (just before the next bar would be laid, so no more than the look-ahead is laid past now).
// An AudioWorklet on the music's bus counts, on the audio thread, the stretches of 50 ms or more with no sound at all.
// Last, it silences the music inside its graph and checks the watchdog rebuilds it.
//
// It fails if the music was left unlaid for longer than the first 1.5 s stall's excess over the look-ahead (that one
// comes unannounced, with 0.35 s laid ahead; the stalls after it should find 2 s laid and leave no gap), if it heard
// silence beyond that, if the watchdog did not mend the silenced music, or on a page error. Not in the CI checks: it
// takes a minute and needs Chromium.
const http = require('http');
const path = require('path');
const playwright = require('playwright');

const secs = Number(process.argv[2] || 34);
const fixed = process.env.FIXED === '1';
const root = path.resolve(__dirname, '..');

(async () => {
  const { createServer } = await import('vite');
  const vite = await createServer({ root, configFile: false, appType: 'custom', logLevel: 'error', server: { middlewareMode: true } });
  const server = http.createServer((req, res) => {
    if (req.url === '/' || req.url.startsWith('/?')) {
      res.writeHead(200, { 'content-type': 'text/html' });
      res.end('<!doctype html><title>stall</title><body>music stall test</body>');
      return;
    }
    vite.middlewares(req, res, () => {
      res.writeHead(404);
      res.end();
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const browser = await playwright.chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  const r = await page.evaluate(
    async ({ secs, fixed }) => {
      const { GameAudio } = await import('/src/audio/audio.ts');
      const ga = new GameAudio();
      ga.muted = false;
      ga.unlock();
      const ctx = ga.ctx;
      for (let i = 0; i < 50 && ctx.state !== 'running'; i++) await new Promise((r) => setTimeout(r, 100));
      if (fixed) ga.music.lookahead.grows = false;
      // the silence counter, on the audio thread (it keeps counting while the page is busy)
      const code = `registerProcessor('nf-silence', class extends AudioWorkletProcessor {
        constructor() { super(); this.run = 0; this.silent = 0; this.runs = 0; this.n = 0;
          this.port.onmessage = () => this.port.postMessage({ silent: this.silent + (this.run >= 0.05 ? this.run : 0), runs: this.runs }); }
        process(inputs) {
          const x = inputs[0][0]; let peak = 0;
          if (x) for (let k = 0; k < x.length; k++) { const a = Math.abs(x[k]); if (a > peak) peak = a; }
          const dt = 128 / sampleRate;
          if (peak < 1e-5) this.run += dt; else { if (this.run >= 0.05) { this.silent += this.run; this.runs++; } this.run = 0; }
          return true;
        }
      });`;
      await ctx.audioWorklet.addModule(URL.createObjectURL(new Blob([code], { type: 'text/javascript' })));
      const meter = new AudioWorkletNode(ctx, 'nf-silence', { numberOfInputs: 1, numberOfOutputs: 0 });
      ga.musicBus.connect(meter);
      const silence = () =>
        new Promise((res) => {
          meter.port.onmessage = (e) => res(e.data);
          meter.port.postMessage(0);
        });
      const wait = (ms) => new Promise((r) => setTimeout(r, ms));
      const busy = (s) => {
        const end = performance.now() + s * 1000;
        while (performance.now() < end) {
          /* busy */
        }
      };
      // the speed: up from 28 m/s through the switch to 70 and back, over 20 s, round and round
      const t0 = performance.now();
      const sweep = setInterval(() => {
        const t = ((performance.now() - t0) / 1000) % 20;
        ga.music.setSpeed(28 + 42 * (t < 10 ? t / 10 : 2 - t / 10));
      }, 100);
      const plan = [
        [4, 1.5],
        [8, 1.5],
        [12, 1.5],
        [16, 1.5],
        [22, 0.3],
        [26, 0.3],
      ];
      const stalls = [];
      for (const [at, s] of plan) {
        if (at > secs) break;
        while ((performance.now() - t0) / 1000 < at) await wait(50);
        // the worst moment: just before the next bar would be laid, so only the look-ahead is laid past now
        const until = performance.now() + 3000;
        while (performance.now() < until && ga.music.clock.nextStart - ctx.currentTime > ga.music.lookahead.stats.ahead + 0.08) await wait(5);
        const before = { ...ga.music.lookahead.stats };
        const silentBefore = (await silence()).silent;
        busy(s);
        await wait(Math.max(400, 2500 - s * 1000));
        const after = ga.music.lookahead.stats;
        stalls.push({
          at,
          s,
          aheadBefore: before.ahead,
          gap: after.gap - before.gap,
          late: after.late - before.late,
          resyncs: after.resyncs - before.resyncs,
          silent: (await silence()).silent - silentBefore,
          gear: ga.music.gear,
          bpm: Math.round(ga.music.bpm),
        });
      }
      while ((performance.now() - t0) / 1000 < secs) await wait(100);
      const stats = { ...ga.music.lookahead.stats };
      const heard = await silence();
      // the watchdog: the music silenced inside its graph (its output gain to nothing) should be rebuilt within ~5 s
      ga.music.out.gain.value = 0;
      const silencedAt = performance.now();
      while (ga.musicStatus().rebuilds === 0 && performance.now() - silencedAt < 8000) await wait(100);
      const rebuiltAfter = (performance.now() - silencedAt) / 1000;
      const quietBefore = (await silence()).silent;
      await wait(2000);
      const quietAfter = (await silence()).silent - quietBefore;
      clearInterval(sweep);
      const status = ga.musicStatus();
      return { stalls, stats, heard, rebuilds: status.rebuilds, mends: status.mends, rebuiltAfter, quietAfter, cost: status.msPerSec };
    },
    { secs, fixed },
  );

  console.log(`look-ahead: ${fixed ? 'fixed 0.35 s (the old way)' : 'grows after a stall (0.35 s up to 2 s)'}`);
  for (const s of r.stalls)
    console.log(
      `  stall ${s.s.toFixed(1)} s at ${s.at} s (${s.gear} ${s.bpm} bpm): laid ahead ${s.aheadBefore.toFixed(2)} s before; left unlaid ${s.gap.toFixed(2)} s, heard silent ${s.silent.toFixed(2)} s, bars held late ${s.late}, re-syncs ${s.resyncs}`,
    );
  const st = r.stats;
  console.log(`  in all: unlaid ${st.gap.toFixed(2)} s, heard silent ${r.heard.silent.toFixed(2)} s (${r.heard.runs} stretches of 50 ms or more), bars held late ${st.late}, re-syncs ${st.resyncs}, longest tick ${Math.round(st.worstTick * 1000)} ms`);
  console.log(`  watchdog: music silenced inside its graph, rebuilt ${r.rebuilds} time(s) after ${r.rebuiltAfter.toFixed(1)} s (${r.mends.join(', ') || 'no mends'}); silent ${r.quietAfter.toFixed(2)} s in the 2 s after`);
  // The first long stall comes with only the base look-ahead laid: its excess may be heard. None after it.
  const first = r.stalls[0];
  const allowed = first ? Math.max(0, first.s - 0.35) + 0.05 : 0.05;
  const later = r.stalls.slice(1).reduce((a, s) => a + s.gap, 0);
  const checks = [
    [st.gap <= allowed, `unlaid ${st.gap.toFixed(2)} s in all, at most ${allowed.toFixed(2)} s (the first stall's excess over 0.35 s)`],
    [later <= 0.05, `the stalls after the first left ${later.toFixed(2)} s unlaid`],
    [r.heard.silent <= allowed + 0.1, `heard silent ${r.heard.silent.toFixed(2)} s, at most ${(allowed + 0.1).toFixed(2)} s`],
    [r.rebuilds >= 1 && r.quietAfter < 0.5, `the watchdog rebuilt the silenced music and it was heard again`],
    [!errors.length, `no page errors${errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''}`],
  ];
  for (const [ok, what] of checks) console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  await browser.close();
  server.close();
  await vite.close();
  process.exit(checks.every(([ok]) => ok) ? 0 : 1);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
