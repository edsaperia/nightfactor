#!/usr/bin/env node
/**
 * Checks the whisper (src/audio/whisper.ts) in headless Chromium, by its state (no ears here):
 *   - lines play in order with gaps (?whisper=now: gaps of 3 to 6 s),
 *   - the sound button mutes it (no line plays while muted),
 *   - pausing stops it (the context is suspended, so no line starts while paused),
 *   - the pause screen's switch turns it off and on, and is saved,
 *   - it never plays on the title card or in the tutorial,
 *   - the place in the reading is saved and carried on after a reload.
 *
 *   node scripts/whisper-check.cjs [--dist DIR] [--fixture FILE.m4a]
 *
 * With --fixture, any whisper file the build does not have is served from that file instead (so the
 * check runs before the lines are rendered). Prints a log and PASS or FAIL per check.
 */
'use strict';
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const { build, serve } = require('./bench.cjs');

function args() {
  const a = process.argv.slice(2);
  const o = { dist: null, fixture: null };
  for (let i = 0; i < a.length; i++) {
    if (a[i] === '--dist') o.dist = a[++i];
    else if (a[i] === '--fixture') o.fixture = a[++i];
  }
  return o;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
function check(name, ok, detail = '') {
  results.push({ name, ok });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
}

async function open(browser, base, query, storage) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  if (storage) await context.addInitScript((s) => { for (const [k, v] of Object.entries(s)) localStorage.setItem(k, v); }, storage);
  const page = await context.newPage();
  page.on('pageerror', (e) => console.log('page error:', e.message));
  if (opts.fixture) {
    const bytes = fs.readFileSync(opts.fixture);
    await page.route('**/whisper/*.m4a', async (route) => {
      const name = route.request().url().split('/').pop();
      if (fs.existsSync(path.join(dist, 'whisper', name))) return route.continue();
      fetched.push(name);
      return route.fulfill({ status: 200, contentType: 'audio/mp4', body: bytes });
    });
  } else page.on('request', (r) => { if (/whisper\/.*\.m4a/.test(r.url())) fetched.push(r.url().split('/').pop()); });
  await page.goto(`${base}/index.html?${query}`);
  await page.waitForFunction(() => window.battlebike && window.battlebike.view && !(window.nfLoad && window.nfLoad.showing()), null, { timeout: 120000 });
  // Sound starts from a tap.
  await page.mouse.click(640, 360);
  return { context, page };
}

const status = (page) => page.evaluate(() => window.battlebike.whisper.status());

/** Watch for `ms`, logging each line as it starts; returns the starts [{id, t}]. */
async function watch(page, ms, label) {
  const starts = [];
  let last = null;
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    const s = await status(page);
    const playing = s && s.playing;
    if (playing && playing !== last) {
      starts.push({ id: playing, t: (Date.now() - t0) / 1000 });
      console.log(`  ${label}: ${playing} starts at ${((Date.now() - t0) / 1000).toFixed(1)} s`);
    }
    last = playing;
    await sleep(100);
  }
  return starts;
}

const opts = args();
let dist;
const fetched = [];

(async () => {
  dist = opts.dist || build();
  const server = await serve(dist);
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  try {
    // 1. The title card: nothing plays.
    {
      const { context, page } = await open(browser, base, 'whisper=now', { 'battlebike.whisperAt': '0' });
      await sleep(6000);
      const s = await status(page);
      check('no line on the title card', !!s && !s.active && s.played.length === 0, JSON.stringify({ active: s && s.active, played: s && s.played }));
      check('nothing fetched on the title card (never on the loading path)', fetched.length === 0, fetched.join(','));
      await context.close();
    }
    // 1b. The tutorial: nothing until it is over (Ed, 2026-12-08).
    {
      fetched.length = 0;
      const { context, page } = await open(browser, base, 'tutorial&whisper=now', { 'battlebike.whisperAt': '0' });
      await sleep(8000);
      const s = await status(page);
      const stage = await page.evaluate(() => window.battlebike.tutorial);
      check('no line in the tutorial', stage !== null && !!s && !s.active && s.played.length === 0 && fetched.length === 0, `tutorial stage ${stage}, played ${s && s.played.length}, fetched ${fetched.length}`);
      await context.close();
    }
    // 2. In play: in order, with gaps; mute; pause; the switch.
    {
      fetched.length = 0;
      const { context, page } = await open(browser, base, 'notitle&seed=3&whisper=now', { 'battlebike.whisperAt': '0', 'battlebike.whisper': '1', 'battlebike.muted': '0' });
      // Long enough for three real lines (up to about 10 s each) and their gaps.
      const starts = await watch(page, 40000, 'play');
      const ids = starts.map((s) => s.id);
      check('lines play in order from the first', ids.length >= 3 && ids.every((id, i) => id === `l${String(i + 1).padStart(3, '0')}`), ids.join(' '));
      const gaps = starts.slice(1).map((s, i) => s.t - starts[i].t);
      check('a gap between lines', gaps.length > 0 && gaps.every((g) => g > 3), gaps.map((g) => g.toFixed(1)).join(', ') + ' s apart (line + gap)');
      const s1 = await status(page);
      check('only a few lines fetched ahead', fetched.length <= s1.played.length + 3, `${fetched.length} fetched, ${s1.played.length} played`);

      // Mute: nothing plays.
      await page.click('#mute');
      const muted = await watch(page, 9000, 'muted');
      check('muted: no line plays', muted.length === 0 && (await status(page)).playing === null);
      await page.click('#mute');

      // Pause: the clock stops, no line starts; the switch on the pause screen.
      await page.keyboard.press('Escape');
      await sleep(300);
      const before = await status(page);
      const pausedStarts = await watch(page, 8000, 'paused');
      check('paused: no line starts', pausedStarts.length === 0 && (await status(page)).played.length === before.played.length);
      const label = await page.textContent('#paused .whisper');
      check('the pause screen shows the switch, on', /whisper on/i.test(label || ''), label);
      const credit = await page.textContent('#paused .credit');
      check('the pause screen shows the credit', /オルガ・ホルツ/.test(credit || '') && /The Riemann Hypothesis for humans/.test(credit || '') && /CC\s*BY\s*4\.0/.test((credit || '').replace(/ /g, ' ')), credit);
      await page.click('#paused .whisper');
      check('the switch turns it off (and stays paused)', /whisper off/i.test((await page.textContent('#paused .whisper')) || '') && (await page.evaluate(() => document.getElementById('hud').classList.contains('paused'))));
      check('the switch is saved', (await page.evaluate(() => localStorage.getItem('battlebike.whisper'))) === '0');
      await page.keyboard.press('Escape');
      const off = await watch(page, 9000, 'off');
      check('switched off: no line plays', off.length === 0);
      await page.keyboard.press('Escape');
      await page.click('#paused .whisper');
      await page.keyboard.press('Escape');
      const back = await watch(page, 9000, 'on again');
      // It carries on with the next line (or the one interrupted by the mute, heard again): never back to the start.
      const lastHeard = Number((await page.evaluate(() => window.battlebike.whisper.status().played)).slice(-2)[0]?.slice(1) || 0);
      check('switched on again: the reading carries on', back.length > 0 && Number(back[0].id.slice(1)) >= lastHeard, back.map((b) => b.id).join(' '));
      // A dramatic moment cues the next line: with the latest put 25 to 30 s off, a cue brings it in a few seconds.
      await page.evaluate(() => window.battlebike.whisper.gaps(3, 30));
      // The new window applies from the next line's end: wait for a line to start, then to finish.
      for (let i = 0; i < 300 && !(await status(page)).playing; i++) await sleep(100);
      for (let i = 0; i < 400 && (await status(page)).playing; i++) await sleep(100);
      await sleep(3500);
      const waiting = await status(page);
      await page.evaluate(() => window.battlebike.whisper.cue('test', 0.5));
      const cued = await watch(page, 8000, 'cued');
      check('a dramatic moment cues the next line', waiting.nextIn > 15 && cued.length === 1 && (await status(page)).cue === 'test',
        `${waiting.nextIn && waiting.nextIn.toFixed(1)} s to go before the cue; ${cued.map((c) => `${c.id} at ${c.t.toFixed(1)} s`).join(' ')}`);
      await page.evaluate(() => window.battlebike.whisper.gaps(3, 6));
      const at = await page.evaluate(() => localStorage.getItem('battlebike.whisperAt'));
      console.log(`  saved place: ${at}`);
      await context.close();

      // 3. A new visit carries on where it left off.
      fetched.length = 0;
      const again = await open(browser, base, 'notitle&seed=4&whisper=now', { 'battlebike.whisperAt': at, 'battlebike.whisper': '1' });
      const next = await watch(again.page, 6000, 'next visit');
      const want = `l${String(Number(at) + 1).padStart(3, '0')}`;
      check('the next visit carries on where it left off', next.length > 0 && next[0].id === want, `${next.map((n) => n.id).join(' ')}, wanted ${want}`);
      await again.context.close();
    }
  } finally {
    await browser.close();
    server.close();
  }
  const failed = results.filter((r) => !r.ok).length;
  console.log(failed ? `${failed} of ${results.length} checks FAILED` : `all ${results.length} checks passed`);
  process.exit(failed ? 1 : 0);
})();
