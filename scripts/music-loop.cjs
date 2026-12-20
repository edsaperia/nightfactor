#!/usr/bin/env node
/**
 * The music improvement loop's measurements (Ed, 2026-12-20, question 706): every state of the music in the music lab
 * (music-lab.html, src/musicVarLab.ts) rendered offline, deterministically, and measured, as it is now and with each
 * variation (?musicvar=). Prints a table and writes JSON.
 *
 *   node scripts/music-loop.cjs [--states title,liquid] [--vars all|none|a,b] [--jobs 3] [--out file.json] [--write] [--hash] [--effects]
 *                               [--wav state:var:from:secs:file]
 * --write keeps the measures in src/musicLabResults.json, which the page shows before anything is rendered.
 *   (builds the site into a folder of its own and serves that, so editing the code while it measures changes nothing; or
 *   --url http://localhost:5173 to measure a running server)
 *
 * --hash measures each state with no variation on (its last column is a hash of the samples): run it on main and on a
 * branch to prove the default renders are the same, sample for sample.
 */
'use strict';
const { chromium } = require('playwright');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

async function main() {
  const a = process.argv.slice(2);
  const opt = (k, d) => (a.includes(k) ? a[a.indexOf(k) + 1] : d);
  if (a.includes('--compare')) return compare(opt('--compare'), a[a.indexOf('--compare') + 2]);
  let base = opt('--url', null);
  let server = null;
  if (!base) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'music-loop-'));
    execFileSync('npx', ['vite', 'build', '--outDir', dir, '--emptyOutDir', '--logLevel', 'error'], { stdio: 'inherit' });
    const { serve } = require('./bench.cjs');
    server = await serve(dir);
    base = `http://127.0.0.1:${server.address().port}`;
  }
  const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const page = await browser.newPage();
  page.on('pageerror', (e) => console.error('page error:', e.message));
  await page.goto(`${base}/music-lab.html`);
  await page.waitForFunction(() => window.musicLab, null, { timeout: 60000 });
  const states = (await page.evaluate(() => window.musicLab.states())).map((s) => s.id);
  const variations = await page.evaluate(() => window.musicLab.variations());
  const want = opt('--states', null)?.split(',') ?? states;
  const f = (x, d = 1) => (x === null || x === undefined || !isFinite(x) ? '–' : x.toFixed(d));

  for (const spec of a.filter((x, i) => a[i - 1] === '--wav')) {
    const [state, v, from, secs, file] = spec.split(':');
    const b64 = await page.evaluate(([s, vv, fr, se]) => window.musicLab.wav(s, vv ? vv.split('+') : [], Number(fr), Number(se)), [state, v, from, secs]);
    fs.writeFileSync(file, Buffer.from(b64, 'base64'));
    console.log(`wrote ${file}`);
  }
  if (a.includes('--wav')) return finish();

  const which = a.includes('--hash') ? 'none' : opt('--vars', 'all');
  const jobs = [];
  for (const s of want) {
    const vs = which === 'none' ? [] : which === 'all' ? variations.filter((v) => v.states.includes(s)).map((v) => v.name) : which.split(',').filter((v) => variations.find((x) => x.name === v)?.states.includes(s));
    for (const v of [null, ...vs]) jobs.push([s, v]);
  }
  // (several pages at once, one render each: each render is one thread of the browser's audio)
  const pages = [page];
  const n = Math.max(1, Math.min(jobs.length, Number(opt('--jobs', 3))));
  for (let i = 1; i < n; i++) {
    const p = await browser.newPage();
    p.on('pageerror', (e) => console.error('page error:', e.message));
    await p.goto(`${base}/music-lab.html`);
    await p.waitForFunction(() => window.musicLab, null, { timeout: 60000 });
    pages.push(p);
  }
  const rows = new Array(jobs.length);
  let next = 0;
  await Promise.all(pages.map(async (p) => {
    while (next < jobs.length) {
      const i = next++;
      const [s, v] = jobs[i];
      const t = Date.now();
      rows[i] = await p.evaluate(([id, vv]) => window.musicLab.measure(id, vv ? [vv] : []), [s, v]);
      rows[i].wall = (Date.now() - t) / 1000;
      console.error(`  measured ${s} ${v ?? 'now'} (${rows[i].wall.toFixed(0)} s)`);
    }
  }));
  console.log('state     version            LUFS  range step  heard  nothing-new  new  melody  m/min  clash/min layer/min  ms/s  src/s  hash');
  for (const m of rows) {
    const v = m.vars[0];
    console.log(`${m.state.padEnd(9)} ${(v ?? 'now').padEnd(16)} ${f(m.integrated).padStart(6)} ${f(m.range).padStart(5)} ${f(m.step).padStart(4)} ${(Math.round(m.rep.repeated * 100) + '%').padStart(6)} ${f(m.rep.longestNothingNew, 0).padStart(8)} s ${f(m.rep.newness, 2).padStart(5)} ${(Math.round(m.melody * 100) + '%').padStart(6)} ${f(m.melodyVariety).padStart(6)} ${f(m.clash.harshPerMin).padStart(8)} ${f(m.clash.layerClashPerMin).padStart(8)} ${f(m.msPerSec, 0).padStart(6)} ${f(m.sourcesPerSec, 0).padStart(6)}  ${m.hash}`);
    if (m.clash.worst.length) console.log(`          clashes: ${m.clash.worst.map(([k, x]) => `${k} ${x.toFixed(1)} s`).join(', ')}`);
  }
  if (a.includes('--effects')) {
    const fx = await page.evaluate(() => window.musicLab.effectBands());
    console.log('effects (band shares dB: sub, bass, low mids, presence, air):');
    for (const e of fx) console.log(`  ${e.label.padEnd(26)} ${e.bands.map((x) => f(x).padStart(6)).join('')}   loudest ${f(e.loudest)} LUFS`);
    for (const r of rows.filter((r) => !r.vars.length)) console.log(`  music: ${r.state.padEnd(19)} ${r.bands.map((x) => f(x).padStart(6)).join('')}`);
  }
  const out = opt('--out', null);
  if (out) fs.writeFileSync(out, JSON.stringify(rows, null, 1));
  // --write: the measures the page shows before anything is rendered (src/musicLabResults.json), merged over what is there
  if (a.includes('--write')) {
    const file = path.join(__dirname, '..', 'src', 'musicLabResults.json');
    const had = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
    const r1 = (x) => (typeof x === 'number' ? Math.round(x * 1000) / 1000 : x);
    for (const m of rows) {
      const { nearest, ...rep } = m.rep; // eslint-disable-line no-unused-vars
      had[`${m.state}|${m.vars.join(',')}`] = {
        state: m.state, vars: m.vars, seconds: m.seconds, integrated: r1(m.integrated), momentaryMax: r1(m.momentaryMax), range: r1(m.range), step: r1(m.step), peak: r1(m.peak),
        bands: m.bands.map(r1), rep: Object.fromEntries(Object.entries(rep).map(([k, v]) => [k, r1(v)])), melody: r1(m.melody), melodyVariety: r1(m.melodyVariety),
        clash: { ...m.clash, harshPerMin: r1(m.clash.harshPerMin), harshShare: r1(m.clash.harshShare), layerClashPerMin: r1(m.clash.layerClashPerMin), seconds: r1(m.clash.seconds), worst: m.clash.worst.map(([k, v]) => [k, r1(v)]) },
        msPerSec: r1(m.msPerSec), sourcesPerSec: r1(m.sourcesPerSec), hash: m.hash,
      };
    }
    fs.writeFileSync(file, JSON.stringify(had, null, 0).replace(/\},"/g, '},\n"') + '\n');
    console.error(`wrote ${file}`);
  }
  return finish();

  async function finish() {
    await browser.close();
    server?.close();
  }
}
/**
 * --compare a.json b.json (two --hash --out files, say main's and a branch's): for each state, whether every call the
 * music made was the same, and the largest difference in level of any 50 ms between the two renders (dB).
 */
function compare(fa, fb) {
  const A = JSON.parse(fs.readFileSync(fa, 'utf8'));
  const B = JSON.parse(fs.readFileSync(fb, 'utf8'));
  let same = true;
  for (const x of A.filter((r) => !r.vars.length)) {
    const y = B.find((r) => r.state === x.state && !r.vars.length);
    if (!y) continue;
    let most = 0;
    for (let i = 0; i < Math.min(x.blocks.length, y.blocks.length); i++) if (x.blocks[i] > -90) most = Math.max(most, Math.abs(x.blocks[i] - y.blocks[i]));
    const ok = x.hash === y.hash;
    same &&= ok;
    console.log(`${x.state.padEnd(9)} calls ${x.hash} ${ok ? '=' : '≠'} ${y.hash}   largest 50 ms level difference ${most.toFixed(5)} dB`);
  }
  console.log(same ? 'every state laid exactly the same' : 'DIFFERENT');
  if (!same) process.exitCode = 1;
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
