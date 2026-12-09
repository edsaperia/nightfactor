#!/usr/bin/env node
/**
 * The ending's voice (Ed, 2026-12-09; src/ending.ts VoiceCue, src/audio/endingVoice.ts), checked headless by its state
 * and timestamps with ?ending=now on the built game: when the file is fetched (not on the loading path), that the
 * whisper is silent through the ending, that the voice starts VOICE_DELAY_S into the tracing, that the city fades in
 * only after its last word and a beat (and not before), that the Voice switch (the whisper's) does not silence it,
 * and the fallbacks: the Sound switch off, the file missing (each lets the city in on the old timing, never a hang).
 *
 *   node scripts/ending-voice-check.cjs [--dist DIR] [--only voice,sound-off,voice-off,missing]
 *
 * Takes a few minutes (the software renderer rides into hyperspace before each ending). Exits 1 on a failed check.
 */
'use strict';
const { chromium } = require('playwright');
const { build, serve } = require('./bench.cjs');

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : fallback;
};
let failed = 0;
const check = (what, ok, detail = '') => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${detail ? `  (${detail})` : ''}`);
  if (!ok) failed++;
};
const near = (a, b, tol) => a !== null && Math.abs(a - b) <= tol;

async function run(browser, base, name, { storage = {}, soundOff = false, missing = false } = {}) {
  console.log(`\n${name}`);
  const context = await browser.newContext({ viewport: { width: 960, height: 540 } });
  await context.addInitScript((s) => { for (const [k, v] of Object.entries(s)) localStorage.setItem(k, v); }, { 'battlebike.muted': '0', ...storage });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  const fetched = [];
  page.on('request', (r) => { if (/ending\/voice\.m4a/.test(r.url())) fetched.push(Date.now()); });
  if (missing) await page.route('**/ending/voice.m4a', (route) => route.fulfill({ status: 404, body: 'gone' }));
  await page.goto(`${base}/index.html?ending=now`);
  await page.waitForFunction(() => window.battlebike && !(window.nfLoad && window.nfLoad.showing()), null, { timeout: 120000 });
  await page.mouse.click(480, 270); // sound starts from a tap
  if (soundOff) await page.evaluate(() => window.battlebike.toggleSound());
  // A logger in the page on its own clock: the ending's start, the hand-over, the cue, the loader's city, the whisper.
  await page.evaluate(() => {
    const log = (window.__log = { whisperInEnding: [] });
    const t = () => performance.now() / 1000;
    const loader = document.getElementById('loader');
    const tick = () => {
      const b = window.battlebike, e = b.ending, v = b.endingVoice.status;
      if (log.begin === undefined && e.t >= 0) log.begin = t();
      if (log.begin !== undefined && log.handover === undefined && e.mode === 'title') log.handover = t();
      if (log.handover !== undefined) {
        if (log.spoke === undefined && v.spokeAt >= 0) log.spoke = t();
        if (log.heard === undefined && v.heardAt >= 0) log.heard = t();
        if (log.released === undefined && v.releasedAt >= 0) { log.released = t(); log.why = v.why; }
        if (log.city === undefined && loader.classList.contains('city')) log.city = t();
        if (log.gone === undefined && getComputedStyle(loader).display === 'none') log.gone = t();
      }
      // the voice's level, sampled while it speaks and before it is due
      if (log.handover !== undefined && log.gone === undefined) {
        const r = b.endingVoice.rms();
        if (v.spokeAt >= 0 && v.heardAt < 0) log.loudWhileSpeaking = Math.max(log.loudWhileSpeaking || 0, r);
        else if (v.spokeAt < 0) log.loudBefore = Math.max(log.loudBefore || 0, r);
      }
      const w = b.whisper.status();
      if (log.begin !== undefined && log.gone === undefined && w && w.playing) log.whisperInEnding.push(w.playing);
      log.status = v;
      requestAnimationFrame(tick);
    };
    tick();
  });
  const pageNow = await page.evaluate(() => performance.now());
  const wallAtPage0 = Date.now() - pageNow;
  await page.waitForFunction(() => window.__log.gone !== undefined, null, { timeout: 240000, polling: 200 });
  const log = await page.evaluate(() => window.__log);
  const rel = (x) => (x === undefined ? null : +(x - log.handover).toFixed(2));
  const fetchAt = fetched.length ? +((fetched[0] - wallAtPage0) / 1000 - log.begin).toFixed(2) : null;
  const row = { fetchedAfterBegin: fetchAt, fetches: fetched.length, spoke: rel(log.spoke), heard: rel(log.heard), released: rel(log.released), why: log.why, city: rel(log.city), gone: rel(log.gone), duration: log.status.duration, whisperInEnding: [...new Set(log.whisperInEnding)], rmsSpeaking: +(log.loudWhileSpeaking || 0).toFixed(4), rmsBefore: +(log.loudBefore || 0).toFixed(4) };
  console.log('  seconds after the hand-over:', JSON.stringify(row));
  check('no page errors', errors.length === 0, errors.join(' | '));
  check('the whisper is silent from the ending until the city is back', row.whisperInEnding.length === 0, row.whisperInEnding.join(','));
  // the loading screen's least: PROVED_SHOW_S (7.5) of tracing after the 1.8 s shrink
  check('the city never fades in before the old minimum (9.3 s after the hand-over)', row.city !== null && row.city >= 9.3 - 0.1, `city at ${row.city}`);
  await context.close();
  return row;
}

(async () => {
  const dist = arg('dist', null) || build();
  const only = arg('only', 'voice,sound-off,voice-off,missing').split(',');
  const server = await serve(dist);
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  try {
    if (only.includes('voice')) {
      const r = await run(browser, base, 'the voice, sound on');
      check('the file is fetched once the ending begins, not on the loading path', r.fetches === 1 && r.fetchedAfterBegin !== null && r.fetchedAfterBegin >= 0, `${r.fetchedAfterBegin} s after the ending began`);
      check('the voice starts about 3 s into the tracing (4.8 s after the hand-over)', near(r.spoke, 4.8, 0.4), `at ${r.spoke}`);
      check('heard to its end after its length (and the 0.35 s lead-in)', r.duration !== null && near(r.heard - r.spoke, r.duration + 0.35, 0.5), `${(r.heard - r.spoke).toFixed(2)} s for a ${r.duration?.toFixed(2)} s line`);
      check('the voice is heard (its output level while it speaks, silent before)', r.rmsSpeaking > 0.01 && r.rmsBefore < 0.002, `peak RMS ${r.rmsSpeaking} speaking, ${r.rmsBefore} before`);
      check('the hold goes a beat (1 s) after the last word', r.why === 'heard' && near(r.released - r.heard, 1, 0.25), `${r.why}, ${(r.released - r.heard).toFixed(2)} s after`);
      check('the city fades in only once the hold has gone', r.city !== null && r.city >= r.released - 0.05 && r.city - r.released < 1.5, `city ${r.city}, released ${r.released}`);
    }
    if (only.includes('voice-off')) {
      // (Ed, 2026-12-09: the ending's voice ignores the Voice switch, the whisper's)
      const r = await run(browser, base, 'the Voice switch off: the voice still speaks', { storage: { 'battlebike.whisper': '0' } });
      check('voice-off: the voice still speaks and the city waits for it', r.spoke !== null && r.why === 'heard' && r.rmsSpeaking > 0.01 && r.city >= r.released - 0.05, `spoke ${r.spoke}, ${r.why}, city ${r.city}`);
    }
    for (const [name, opts, why] of [
      ['sound-off', { soundOff: true }, 'off'],
      ['missing', { missing: true }, 'failed'],
    ]) {
      if (!only.includes(name)) continue;
      const r = await run(browser, base, `fallback: ${name}`, opts);
      check(`${name}: no voice; the hold goes at once (${why})`, r.spoke === null && r.why === why && r.released !== null && r.released < 0.5, `${r.why} at ${r.released}`);
      check(`${name}: the city on the old timing (about 9.3 s after the hand-over)`, near(r.city, 9.3, 1.2), `city at ${r.city}`);
    }
  } finally {
    await browser.close();
    server.close();
  }
  console.log(failed ? `\n${failed} failed` : '\nall passed');
  process.exit(failed ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
