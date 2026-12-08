// The music through main-thread stalls (Ed, question 532, 2026-12-08; after Witch's tools/music-lab/flight.cjs):
//   node scripts/music-stall.cjs [seconds]        (default 34; about a minute in all)
//   AHEAD=0 node scripts/music-stall.cjs          (the music played live, as ?ahead=0; by default drawn ahead)
//   AHEAD=0 FIXED=1 node scripts/music-stall.cjs  (live with the old fixed 0.35 s look-ahead, to compare)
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
const live = process.env.AHEAD === '0';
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
    async ({ secs, fixed, live }) => {
      const { GameAudio } = await import('/src/audio/audio.ts');
      const ga = new GameAudio();
      ga.muted = false;
      if (live) ga.musicOptions = { ...ga.musicOptions, ahead: false };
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
      const heardHyper = new Set();
      const t0 = performance.now();
      await wait(1000);
      const startSilence = (await silence()).silent; // (before the first bar: drawn ahead, it starts 0.3 s in)
      const sweep = setInterval(() => {
        const t = ((performance.now() - t0) / 1000) % 20;
        ga.music.setSpeed(28 + 42 * (t < 10 ? t / 10 : 2 - t / 10));
        // hyperspace from 18 s to 30 s (in and out over two bars each, through two of the stalls)
        const T = (performance.now() - t0) / 1000;
        ga.setHyperspace(T > 18 && T < 30);
        heardHyper.add(ga.music.playingAt(ctx.currentTime).hyper);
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
        const layAt = () => {
          const a = ga.music.lookahead.stats.ahead;
          return ga.music.ahead ? ga.music.barLength() + 0.5 + Math.max(0, a - 0.35) : a;
        };
        while (performance.now() < until && ga.music.nextStart - ctx.currentTime > layAt() + 0.08) await wait(5);
        const before = { ...ga.music.lookahead.stats, aheadLate: ga.music.ahead?.stats.late ?? 0 };
        const silentBefore = (await silence()).silent;
        busy(s);
        await wait(Math.max(400, 2500 - s * 1000));
        const after = ga.music.lookahead.stats;
        stalls.push({
          at,
          s,
          aheadBefore: before.ahead,
          gap: after.gap - before.gap,
          late: after.late - before.late + (ga.music.ahead?.stats.late ?? 0) - before.aheadLate,
          resyncs: after.resyncs - before.resyncs,
          silent: (await silence()).silent - silentBefore,
          gear: ga.music.gear,
          bpm: Math.round(ga.music.bpm),
        });
      }
      while ((performance.now() - t0) / 1000 < secs) await wait(100);
      const stats = { ...ga.music.lookahead.stats };
      const drawn = ga.music.ahead ? { ...ga.music.ahead.stats } : null;
      // the main thread's cost over the run (ms of scheduling a second, as the debug readout has it)
      const cost = ga.musicStatus();
      // the live graph's own rendering cost, a proxy for what live play asks of the real-time audio thread: 20 s of the
      // soundtrack at drum & bass speed rendered offline, timed
      const { Music } = await import('/src/audio/music.ts');
      const off = new OfflineAudioContext(2, 44100 * 20, 44100);
      const lm = new Music(off, off.destination);
      lm.dnbEnabled = true;
      lm.setSpeed(60);
      lm.setEnergy(0.8);
      lm.scheduleUntil(20);
      const r0 = performance.now();
      await off.startRendering();
      const liveRenderMsPerSec = (performance.now() - r0) / 20;
      const heard = await silence();
      heard.silent -= startSilence;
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
      // the same music either way: 24 s at drum & bass speed (the gear change, then Liquid) rendered live and drawn
      // ahead bar by bar, with the same song (the same seed), their loudness compared in 250 ms windows; against the
      // music's own variation, the same live music started 0.25 s later (the detuned oscillators beat differently)
      const { stemContext, playStems, TAIL } = await import('/src/audio/ahead.ts');
      const AB = 24, sr = 44100;
      const make = (oc, t0 = 0.1) => {
        const m = new Music(oc, oc.destination);
        m.seed = 12345;
        m.dnbEnabled = true;
        m.setSpeed(45);
        m.setEnergy(0.8);
        m.begin(t0);
        return m;
      };
      const liveOc = new OfflineAudioContext(2, sr * AB, sr);
      make(liveOc).scheduleUntil(AB - 3);
      const shiftOc = new OfflineAudioContext(2, sr * AB, sr);
      make(shiftOc, 0.35).scheduleUntil(AB - 2.75);
      const aheadOc = new OfflineAudioContext(2, sr * AB, sr);
      const am = make(aheadOc);
      const bars = [];
      while (am.nextStart < AB - 3) {
        const { oc, stems } = stemContext(sr, am.maxNextBar() + TAIL);
        const plan = am.layBarInto(oc, stems);
        bars.push([plan.beats[0], await oc.startRendering()]);
      }
      for (const [at, buf] of bars) playStems(aheadOc, buf, at, am.stemInputs.dry, am.stemInputs.wet);
      const [a, b, c] = await Promise.all([liveOc.startRendering(), aheadOc.startRendering(), shiftOc.startRendering()]);
      const win = (buf) => {
        const d = buf.getChannelData(0), n = sr / 4, out = [];
        for (let i = 0; i + n <= d.length; i += n) {
          let e = 0;
          for (let k = i; k < i + n; k++) e += d[k] * d[k];
          out.push(10 * Math.log10(e / n + 1e-12));
        }
        return out;
      };
      const wa = win(a), wb = win(b), wc = win(c).slice(1);
      const apart = (x, y) => {
        let sum = 0, worst = 0, n = 0;
        for (let i = 4; i < x.length - 12; i++) { // (from 1 s in, to 3 s before the end)
          const d = Math.abs(x[i] - y[i]);
          sum += d; worst = Math.max(worst, d); n++;
        }
        return { mean: sum / n, worst };
      };
      const mean = (x) => x.slice(4, -12).reduce((p, q) => p + q, 0) / (x.length - 16);
      const ab = { bars: bars.length, ahead: apart(wa, wb), itself: apart(wa, wc), liveDb: mean(wa), aheadDb: mean(wb) };
      return { stalls, stats, heard, rebuilds: status.rebuilds, mends: status.mends, rebuiltAfter, quietAfter, cost: cost.msPerSec, sources: cost.sourcesPerSec, drawn, liveRenderMsPerSec, ab, hyper: [...heardHyper], mode: ga.music.ahead ? 'ahead' : 'live' };
    },
    { secs, fixed, live },
  );

  console.log(`music ${r.mode === 'ahead' ? 'drawn ahead (each bar rendered offline and queued)' : 'played live'}; look-ahead ${fixed ? 'fixed 0.35 s (the old way)' : 'grows after a stall (0.35 s up to 2 s)'}`);
  for (const s of r.stalls)
    console.log(
      `  stall ${s.s.toFixed(1)} s at ${s.at} s (${s.gear} ${s.bpm} bpm): laid ahead ${s.aheadBefore.toFixed(2)} s before; left unlaid ${s.gap.toFixed(2)} s, heard silent ${s.silent.toFixed(2)} s, bars held late ${s.late}, re-syncs ${s.resyncs}`,
    );
  const st = r.stats;
  console.log(`  in all: unlaid ${st.gap.toFixed(2)} s, heard silent ${r.heard.silent.toFixed(2)} s (${r.heard.runs} stretches of 50 ms or more), bars held late ${st.late}, re-syncs ${st.resyncs}, longest tick ${Math.round(st.worstTick * 1000)} ms`);
  console.log(`  hyperspace (asked for from 18 s to 30 s), heard: ${r.hyper.join(', ')}`);
  console.log(`  main thread: ${r.cost.toFixed(2)} ms of scheduling a second (${Math.round(r.sources)} sources made a second)`);
  if (r.drawn) console.log(`  drawn ahead: ${r.drawn.rendered} bars rendered, ${r.drawn.dropped} dropped and drawn again, ${r.drawn.late} late (a cut), ${r.drawn.stale} stale (drawn again too late, the old version played); laying ${(r.drawn.layMs / Math.max(1, r.drawn.rendered + r.drawn.dropped)).toFixed(1)} ms a bar on the main thread, rendered in ${(r.drawn.renderMs / Math.max(1, r.drawn.rendered)).toFixed(0)} ms a bar off it`);
  console.log(`  the live graph rendered offline costs ${r.liveRenderMsPerSec.toFixed(1)} ms a second of music (what live play asks of the audio thread; drawn ahead it plays one buffer a bar through the reverb and limiter)`);
  console.log(`  watchdog: music silenced inside its graph, rebuilt ${r.rebuilds} time(s) after ${r.rebuiltAfter.toFixed(1)} s (${r.mends.join(', ') || 'no mends'}); silent ${r.quietAfter.toFixed(2)} s in the 2 s after`);
  const ab = r.ab;
  console.log(`  the same music, live and drawn ahead (24 s, ${ab.bars} bars, one seed): loudness ${ab.liveDb.toFixed(1)} and ${ab.aheadDb.toFixed(1)} dB; in 250 ms windows ${ab.ahead.mean.toFixed(2)} dB apart on average (at most ${ab.ahead.worst.toFixed(2)}); live against itself started 0.25 s later ${ab.itself.mean.toFixed(2)} (at most ${ab.itself.worst.toFixed(2)})`);
  // The first long stall comes with only the base look-ahead laid: its excess may be heard. None after it.
  const first = r.stalls[0];
  const allowed = first ? Math.max(0, first.s - 0.35) + 0.05 : 0.05;
  const later = r.stalls.slice(1).reduce((a, s) => a + s.gap, 0);
  const checks = [
    [st.gap <= allowed, `unlaid ${st.gap.toFixed(2)} s in all, at most ${allowed.toFixed(2)} s (the first stall's excess over 0.35 s)`],
    [later <= 0.05, `the stalls after the first left ${later.toFixed(2)} s unlaid`],
    [r.heard.silent <= allowed + 0.1, `heard silent ${r.heard.silent.toFixed(2)} s, at most ${(allowed + 0.1).toFixed(2)} s`],
    [r.rebuilds >= 1 && r.quietAfter < 0.5, `the watchdog rebuilt the silenced music and it was heard again`],
    [Math.abs(ab.liveDb - ab.aheadDb) < 0.5 && ab.ahead.mean < ab.itself.mean + 0.3, `drawn ahead as loud as live (within 0.5 dB) and no further from it than live is from itself (+0.3 dB)`],
    [!r.drawn || r.drawn.late === 0, `no bar drawn ahead came back after its downbeat (a cut)`],
    [['entering', 'on', 'leaving'].every((h) => r.hyper.includes(h)), `hyperspace came in, played and went out`],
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
