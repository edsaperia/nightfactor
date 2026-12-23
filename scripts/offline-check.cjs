#!/usr/bin/env node
/**
 * Playing offline, checked end to end in headless Chromium (Ed, question 716, 2026-12-21; docs/DEVELOPING.md):
 *
 *   node scripts/offline-check.cjs [--prefix /nightfactor/] [--keep]
 *
 * Makes two builds that differ only in their name (NF_BUILD=offline-a and offline-b, in dist-offline-a/ and -b/), serves
 * them under --prefix (default /, as at nightf.actor; /nightfactor/ is GitHub's own address) with GitHub Pages' ten
 * minutes of HTTP caching, and in one browser profile:
 *
 *   1. loads build A online (?sw: automation registers no worker otherwise) and waits for the worker to cache it all;
 *   2. goes offline, reloads: the game loads, plays (Play pressed, the whisper's lines fetched), and says offline-a;
 *      (hyperspace's levels, ?levels=1, are in no copy until asked for: offline then, the game says so and plays without
 *      them; opened once online they are kept, play offline, and come along with the next version);
 *   3. offline, ?ending=now: the ending's voice fetched from the cache;
 *   4. back online, the server now serving build B: the page still runs A whole (offline-a), the new worker caches B
 *      behind it and the title card says "New version: tap to update"; A still plays offline before the tap;
 *   5. taps it: the page reloads as offline-b; only B's cache and the one before it are left; offline, B plays;
 *   6. a fresh launch with a newer build waiting (C) and no page open takes C up without a tap;
 *   7. ?nosw removes the worker and its caches.
 *
 * Every step prints PASS or FAIL; the exit code is the number of failures.
 */
'use strict';
const { chromium } = require('playwright');
const { execSync } = require('child_process');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');

const argv = process.argv.slice(2);
const prefix = argv.includes('--prefix') ? argv[argv.indexOf('--prefix') + 1] : '/';
const keep = argv.includes('--keep');
const root = path.resolve(__dirname, '..');

const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.png': 'image/png', '.json': 'application/json', '.m4a': 'audio/mp4', '.webmanifest': 'application/manifest+json', '.jpg': 'image/jpeg' };
let dir = '';
const requests = [];
const server = http.createServer((req, res) => {
  const url = decodeURIComponent(req.url.split('?')[0]);
  requests.push(url);
  if (!url.startsWith(prefix)) return res.writeHead(404).end();
  const p = path.join(dir, url.slice(prefix.length));
  const file = p.endsWith(path.sep) || url.endsWith('/') ? path.join(p, 'index.html') : p;
  if (!file.startsWith(dir) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) return res.writeHead(404).end();
  // (as GitHub Pages: ten minutes)
  res.writeHead(200, { 'content-type': types[path.extname(file)] || 'application/octet-stream', 'cache-control': 'max-age=600' });
  fs.createReadStream(file).pipe(res);
});

function build(name) {
  const out = path.join(root, `dist-offline-${name.slice(-1)}`);
  if (!fs.existsSync(path.join(out, 'sw.js')) || !keep) execSync(`npx vite build --outDir ${out} --emptyOutDir`, { cwd: root, stdio: 'ignore', env: { ...process.env, NF_BUILD: name } });
  return out;
}

let failures = 0;
const check = (ok, what) => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${what}`);
  if (!ok) failures++;
};

const version = (page) => page.evaluate(() => (window.battlebike?.where ?? '').split('\n')[0].split(' · ')[0]);
const offlineLine = (page) => page.evaluate(() => (window.battlebike?.where ?? '').split('\n').find((l) => l.startsWith('offline:')) ?? '');
/** the worker's caches and how many files each holds */
const cacheReport = (page) =>
  page.evaluate(async () => {
    const out = {};
    for (const k of await caches.keys()) out[k] = (await (await caches.open(k)).keys()).length;
    return out;
  });
const precacheCount = (d) => JSON.parse(fs.readFileSync(path.join(d, 'sw.js'), 'utf8').match(/const PRECACHE = (\[.*?\]);/s)[1]).length;
const laterOf = (d) => JSON.parse(fs.readFileSync(path.join(d, 'sw.js'), 'utf8').match(/const LATER = (\[.*?\]);/s)[1]).map(([n]) => n);
/** how many of the levels' files the newest cache of `ver` holds */
const laterKept = (page, ver, names) => page.evaluate(async ([k, names]) => { const c = await caches.open(k); let n = 0; for (const x of names) if (await c.match(new URL(x, (await navigator.serviceWorker.getRegistration()).scope).href)) n++; return n; }, [`nf-${ver}`, names]);
/** ride hyperspace's levels: whether they are on, where the ride is, and whether it is in hyperspace */
async function rideLevels(page, base) {
  const failed = [], errors = [];
  const onFail = (r) => failed.push(r.url()), onError = (e) => errors.push(String(e));
  page.on('requestfailed', onFail); page.on('pageerror', onError);
  await page.goto(`${base}?sw&levels=1&hyperspace=near&score=2100000006300063&autopilot&quality=0`);
  // (a number given skips the title card)
  await page.waitForFunction(() => window.battlebike?.view && !document.documentElement.classList.contains('nf-loading'), null, { timeout: 120000 });
  await page.waitForFunction(() => window.battlebike.view.hyperspace.here > 0.5, null, { timeout: 180000 }).catch(() => {});
  page.off('requestfailed', onFail); page.off('pageerror', onError);
  return page.evaluate(() => { const v = window.battlebike.view, s = window.battlebike.state; return { sky: !!v.levelSky, here: v.hyperspace.here, dist: Math.round(s.dist) }; }).then((r) => ({ ...r, failed, errors }));
}
const versionOf = (d) => JSON.parse(fs.readFileSync(path.join(d, 'sw.js'), 'utf8').match(/const VERSION = ("[0-9a-f]+");/)[1]);

async function waitTitle(page) {
  await page.waitForFunction(() => document.getElementById('hud')?.classList.contains('titled') && !document.documentElement.classList.contains('nf-loading'), null, { timeout: 120000 });
}
/** wait until the worker of `ver` is activated (state) and its cache holds every file */
async function waitCached(page, ver, count, state = 'activated') {
  await page.waitForFunction(
    async ([ver, count, state]) => {
      const reg = await navigator.serviceWorker.getRegistration();
      const w = state === 'activated' ? reg?.active : reg?.waiting;
      if (!w || w.state !== state) return false;
      const k = 'nf-' + ver;
      if (!(await caches.has(k))) return false;
      return (await (await caches.open(k)).keys()).length >= count + 1;
    },
    [ver, count, state],
    { timeout: 180000, polling: 500 },
  );
}

/** Press Play and ride a while; the whisper's lines fetched in that time, and whether each came from the worker. */
async function play(page, seconds) {
  const lines = [];
  const onResponse = (r) => {
    if (/\/whisper\/l\w+\.m4a$/.test(r.url())) lines.push({ url: r.url(), ok: r.ok(), sw: r.fromServiceWorker() });
  };
  const failed = [];
  const onFail = (r) => failed.push(r.url());
  page.on('response', onResponse);
  page.on('requestfailed', onFail);
  await page.click('#play');
  await page.waitForFunction(() => !document.getElementById('hud')?.classList.contains('titled'), null, { timeout: 60000 });
  await page.waitForTimeout(seconds * 1000);
  page.off('response', onResponse);
  page.off('requestfailed', onFail);
  const st = await page.evaluate(() => ({ dist: window.battlebike.state.dist, peak: window.battlebike.state.peak }));
  return { lines, failed, st };
}

(async () => {
  console.log(`building offline-a, offline-b and offline-c (served at ${prefix})…`);
  const A = build('offline-a');
  const B = build('offline-b');
  const C = build('offline-c');
  const [vA, vB, vC] = [A, B, C].map(versionOf);
  check(vA !== vB && vB !== vC, `three builds, three versions (${vA}, ${vB}, ${vC})`);
  dir = A;
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}${prefix}`;
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'nf-offline-'));
  const ctx = await chromium.launchPersistentContext(profile, {
    viewport: { width: 390, height: 844 },
    args: ['--autoplay-policy=no-user-gesture-required', '--enable-unsafe-swiftshader', '--use-angle=swiftshader'],
  });
  try {
    // 1. online, first visit
    let page = await ctx.newPage();
    const t0 = Date.now();
    await page.goto(`${base}?sw`);
    await waitTitle(page);
    const firstLoad = Date.now() - t0;
    check(!(await page.evaluate(() => !!navigator.serviceWorker.controller)), `first visit: loaded from the network, no worker in the way (title card in ${(firstLoad / 1000).toFixed(1)} s)`);
    await waitCached(page, vA, precacheCount(A));
    check(true, `build A cached: ${precacheCount(A)} files in nf-${vA}`);
    // (as Ed would: wait for the title card's note before going offline)
    await page.waitForFunction(() => document.getElementById('update').textContent === 'Ready to play offline', null, { timeout: 60000 }).catch(() => {});
    const ready = await page.evaluate(() => ({ hidden: document.getElementById('update').hidden, text: document.getElementById('update').textContent, line: (window.battlebike?.where ?? '').split('\n').find((l) => l.startsWith('offline:')) }));
    check(!ready.hidden && ready.text === 'Ready to play offline', `the title card says "Ready to play offline" (${JSON.stringify(ready)})`);
    const manifest = await page.evaluate(async () => (await fetch('manifest.webmanifest')).json());
    check(manifest.name === 'Night Factor' && manifest.icons.length === 3, 'the manifest is served');

    // 2. offline, reload, play
    await ctx.setOffline(true);
    await page.goto(`${base}?sw`);
    await waitTitle(page);
    check(await page.evaluate(() => !!navigator.serviceWorker.controller), 'offline: the page loads, from the worker');
    check((await version(page)) === 'Night Factor offline-a', `offline: it says ${await version(page)}`);
    const run = await play(page, 25);
    check(run.st.dist > 100, `offline: a run rides (${Math.round(run.st.dist)} m, peak ${run.st.peak})`);
    check(run.lines.length > 0 && run.lines.every((l) => l.ok && l.sw), `offline: the whisper's lines come from the worker (${run.lines.length} fetched: ${run.lines.map((l) => path.basename(l.url)).join(' ')})`);
    check(run.failed.length === 0, `offline: no request failed${run.failed.length ? ` (${run.failed.join(' ')})` : ''}`);
    check((await offlineLine(page)).startsWith('offline: playing from the offline copy'), `debug text: ${await offlineLine(page)}`);
    const code = await page.evaluate(() => {
      const lines = window.battlebike.where.split('\n');
      const i = lines.findIndex((l) => l.startsWith('replay ('));
      return i < 0 ? '' : lines[i + 1].trim().replace(/ /g, '-');
    });

    // the levels: in no copy until asked for, then kept
    const later = laterOf(A);
    check(later.length > 3 && (await laterKept(page, vA, later)) === 0, `the levels' ${later.length} files are not in the copy`);
    const none = await rideLevels(page, base);
    check(!none.sky && none.dist > 100 && none.errors.length === 0, `offline, ?levels=1 never opened before: the game plays without them (${none.dist} m)`);
    await ctx.setOffline(false);
    await page.goto(`${base}?sw&levels=1`);
    await waitTitle(page);
    for (let i = 0; i < 120 && (await laterKept(page, vA, later)) < later.length; i++) await page.waitForTimeout(500);
    check((await laterKept(page, vA, later)) === later.length, '?levels=1 opened online: their files are kept');
    await page.waitForTimeout(2000);
    await ctx.setOffline(true);
    const theirs = await rideLevels(page, base);
    check(theirs.sky && theirs.here > 0.5 && !theirs.failed.length && !theirs.errors.length, `offline, ?levels=1: the levels are ridden (${JSON.stringify(theirs).slice(0, 300)})`);

    // 3. offline, the ending's voice
    const voice = [];
    const onVoice = (r) => r.url().endsWith('ending/voice.m4a') && voice.push({ ok: r.ok(), sw: r.fromServiceWorker() });
    page.on('response', onVoice);
    await page.goto(`${base}?sw&ending=now`);
    await waitTitle(page);
    await page.click('#play');
    await page.waitForFunction(() => window.battlebike?.state?.proved, null, { timeout: 180000 }).catch(() => {});
    await page.waitForTimeout(15000);
    page.off('response', onVoice);
    check(voice.length > 0 && voice.every((v) => v.ok && v.sw), `offline, ?ending=now: the ending's voice comes from the worker (${voice.length} fetched)`);

    // a ?replay= link and the hyperspace page, offline
    // (a real code, from the run ridden above; the game takes it up and starts riding it)
    await page.goto(`${base}?sw&replay=${encodeURIComponent(code)}`);
    await page.waitForFunction(() => window.battlebike?.where, null, { timeout: 120000 });
    check(!!code && (await version(page)) === 'Night Factor offline-a', `offline: a ?replay= address loads the game (${code.slice(0, 24)}…)`);
    await page.goto(`${base}hyperspace/?sw`);
    await page.waitForURL(/hyperspace=below/);
    await page.waitForFunction(() => window.battlebike?.state, null, { timeout: 120000 });
    const hyper = await page.evaluate(() => window.battlebike.state.score);
    check(hyper > 1e8, `offline: the hyperspace page loads and passes on to the game (riding ${hyper})`);
    const garage = await page.goto(`${base}garage.html`).then((r) => r?.status() ?? 0, () => -1);
    check(garage !== 200, `offline: the garage is not cached (online-only), as meant (${garage === -1 ? 'no network' : garage})`);

    // 4. online, a new deploy
    await ctx.setOffline(false);
    dir = B;
    const before = requests.length;
    // (the HTTP cache would hold sw.js ten minutes, but the worker is registered with updateViaCache: 'none')
    await page.goto(`${base}?sw`);
    await waitTitle(page);
    check((await version(page)) === 'Night Factor offline-a', 'a deploy later: the open page still runs A whole');
    await waitCached(page, vB, precacheCount(B), 'installed');
    const fetched = requests.slice(before).filter((u) => !u.endsWith('sw.js'));
    check(!fetched.some((u) => /\/(whisper|ending|icons)\//.test(u)), `the update downloads only what changed (${fetched.length} requests: ${fetched.map((u) => path.basename(u)).join(' ')})`);
    await page.waitForFunction(() => !document.getElementById('update').hidden, null, { timeout: 30000 }).catch(() => {});
    check(await page.evaluate(() => document.getElementById('update').textContent === 'New version: tap to update'), 'the title card says "New version: tap to update"');
    await ctx.setOffline(true);
    await page.goto(`${base}?sw`);
    await waitTitle(page);
    check((await version(page)) === 'Night Factor offline-a', 'offline before the tap: still A, whole');
    await ctx.setOffline(false);

    // 5. tap it
    await page.waitForFunction(() => !document.getElementById('update').hidden, null, { timeout: 30000 });
    await Promise.all([page.waitForEvent('load', { timeout: 60000 }), page.click('#update')]);
    await waitTitle(page);
    check((await version(page)) === 'Night Factor offline-b', `after the tap: ${await version(page)}`);
    const caches1 = await cacheReport(page);
    check(Object.keys(caches1).sort().join() === [`nf-${vA}`, `nf-${vB}`].sort().join(), `caches: ${JSON.stringify(caches1)}`);
    await ctx.setOffline(true);
    await page.goto(`${base}?sw`);
    await waitTitle(page);
    check((await laterKept(page, vB, laterOf(B))) === laterOf(B).length, 'B kept the levels\' files too');
    const runB = await play(page, 10);
    check((await version(page)) === 'Night Factor offline-b' && runB.failed.length === 0 && runB.st.dist > 30, `offline: B plays (${Math.round(runB.st.dist)} m)`);
    await ctx.setOffline(false);

    // 6. C waits; every page closed; a fresh launch takes it up
    dir = C;
    await page.goto(`${base}?sw`);
    await waitTitle(page);
    await waitCached(page, vC, precacheCount(C), 'installed');
    check((await version(page)) === 'Night Factor offline-b', 'C cached behind B, the page still B');
    await page.close();
    await new Promise((r) => setTimeout(r, 1500));
    page = await ctx.newPage();
    await ctx.setOffline(true);
    await page.goto(`${base}?sw`);
    await waitTitle(page);
    check((await version(page)) === 'Night Factor offline-c', `a fresh launch, offline: ${await version(page)}`);
    const caches2 = await cacheReport(page);
    check(Object.keys(caches2).sort().join() === [`nf-${vB}`, `nf-${vC}`].sort().join(), `old caches cleaned up: ${JSON.stringify(caches2)}`);
    await ctx.setOffline(false);

    // 7. ?nosw
    await page.goto(`${base}?nosw`);
    await waitTitle(page);
    await page.waitForTimeout(1000);
    const left = await page.evaluate(async () => ({ regs: (await navigator.serviceWorker.getRegistrations()).length, caches: (await caches.keys()).length }));
    check(left.regs === 0 && left.caches === 0, `?nosw: worker and caches removed (${JSON.stringify(left)})`);
  } catch (e) {
    check(false, `stopped: ${e.message}`);
  } finally {
    await ctx.close();
    server.close();
    fs.rmSync(profile, { recursive: true, force: true });
    if (!keep) for (const d of ['a', 'b', 'c']) fs.rmSync(path.join(root, `dist-offline-${d}`), { recursive: true, force: true });
  }
  console.log(failures ? `${failures} failed` : 'all passed');
  process.exit(failures);
})();
