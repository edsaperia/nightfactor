#!/usr/bin/env node
/**
 * Where each scene's frame goes (the overnight performance push, question 706, 2026-12-20): every era and scene the
 * game has, at a phone setting and a desktop one, measured on the scene harness (scripts/scene.cjs): draw calls,
 * triangles, shader programs used and alive, framebuffers (passes) switched to, the frame's JavaScript (median and p95)
 * and by source file (a CPU profile through the source maps), the whole frame with the GPU waited for, and each
 * pass's GPU time between waits (scene, reflection, bloom, flare, lens, output: bench.cjs's --passes). On SwiftShader the
 * GPU's times are the CPU's time doing the GPU's work: proportions between passes and scenes, not a real chip's ms.
 *
 *   node scripts/scene-costs.cjs [--dist DIR] [--only city-today,fork] [--sizes phone,phone0,desktop] [--frames 30]
 *                                [--json out.json] [--md out.md] [--draws] [--query "ridermerge=1"]
 *
 *   --sizes     phone: 402x714 touch at 1.5x, quality 3; phone0: the same at 1x, quality 0; desktop: 1280x720 at 2x, quality 3
 *   --frames    drawn frames measured per scene (default 30), after the scene's own undrawn lead-in
 *   --draws     also list one frame's draws by pass and owner (bench.cjs --breakdown), top 12
 *   --query     switches added to every scene's address (to measure a switch: scripts/switch-diff.cjs measures how it looks)
 *
 * Every frame is drawn on the harness's fixed clock, so counts are the same run to run; times vary by a fifth or so.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { start } = require('./scene.cjs');
const { instrument, breakdown, attribute, loadMap } = require('./bench.cjs');

const base = 'seed=3&quality=3&palette=ink';
const city = (score) => `${base}&score=${score}&skip=800`;
/** Each scene: its address and how many undrawn steps lead in to the measured frames. */
const SCENES = [
  { name: 'city-today', query: city(30), skip: 120, what: 'the city at 30, today\'s bikes (the bench)' },
  { name: 'city-exo', query: city(1009), skip: 120, what: 'the city at 1,009, exo-bikes' },
  { name: 'city-hover', query: city(10007), skip: 120, what: 'the city at 10,007, hover bikes' },
  { name: 'city-phase', query: city(1000003), skip: 120, what: 'the city at 1,000,003, phase bikes' },
  { name: 'city-light', query: city(10000019), skip: 120, what: 'the city at 10,000,019, light bikes' },
  { name: 'city-starship', query: city(1000000007), skip: 120, what: 'the city at 1,000,000,007, starships' },
  { name: 'city-top', query: city(8589934592), skip: 120, what: 'the city\'s top end, 2^33 (a pack of 2s)' },
  { name: 'pack-1024', query: city(1024), skip: 120, what: 'a pack of ten 2s (1,024)' },
  { name: 'convoy-2^20', query: city(1048576), skip: 120, what: 'the 2^20 convoy, twenty 2s' },
  { name: 'fork', query: `${base}&score=30&fork=split`, skip: 280, what: 'a fork, the formation split' },
  { name: 'broken-deck', query: `${base}&score=30&drop=near`, skip: 230, what: 'a broken deck (the road down a level)' },
  ...['suspension', 'cableStayed', 'arch', 'causeway', 'truss', 'drawbridge'].map((k) => ({
    name: `river-${k}`, query: `${base}&score=30&river=near&bridge=${k}`, skip: 260, what: `a river crossing, ${k}`,
  })),
  { name: 'market', query: `${base}&score=15&market=near`, skip: 300, what: 'a market across the road, inside it' },
  { name: 'columns', query: `${base}&score=30&cones=near2`, skip: 200, what: 'a cone column in two lanes' },
  { name: 'fight', query: `${base}&score=163&skip=800&duel=often&crossfire=often&roadside=often&roadscene=pair`, skip: 120, what: 'mechs fighting beside the road (163)' },
  { name: 'giant', query: `${base}&score=30&giant=near`, skip: 240, what: 'a giant mech across five lanes' },
  { name: 'hyper-entry', query: `${base}&score=30&hyperspace=near`, skip: 380, what: 'hyperspace entered' },
  { name: 'hyper-ridden', query: `${base}&score=30&hyperspace=near`, skip: 900, what: 'hyperspace ridden, 8 s in' },
  { name: 'hyper-light', query: `${base}&score=10000000019`, skip: 300, what: 'hyperspace at 10,000,000,019 (light era, arches)' },
  { name: 'starfield', query: `${base}&score=4503599627370496`, skip: 300, what: 'near the ceiling, 2^52: the starfield' },
  { name: 'ending', query: `${base}&score=30&ending=now`, skip: 240, what: 'the ending' },
  { name: 'pause', query: `${base}&score=30&skip=800`, skip: 60, pause: true, what: 'the pause screen' },
];

const SIZES = {
  phone: { size: '402x714t', scale: 1.5, quality: 3, label: 'phone 402x714 1.5x q3' },
  phone0: { size: '402x714t', scale: 1, quality: 0, label: 'phone 402x714 1x q0' },
  desktop: { size: '1280x720', scale: 2, quality: 3, label: 'desktop 1280x720 2x q3' },
};

function args() {
  const a = process.argv.slice(2);
  const o = { only: null, sizes: ['phone', 'phone0', 'desktop'], frames: 30, json: null, md: null, draws: false, dist: null, query: '' };
  for (let i = 0; i < a.length; i++) {
    const v = () => a[++i];
    if (a[i] === '--dist') o.dist = v();
    else if (a[i] === '--only') o.only = v().split(',');
    else if (a[i] === '--sizes') o.sizes = v().split(',');
    else if (a[i] === '--frames') o.frames = Number(v());
    else if (a[i] === '--json') o.json = v();
    else if (a[i] === '--md') o.md = v();
    else if (a[i] === '--draws') o.draws = true;
    else if (a[i] === '--query') o.query = v();
    else throw new Error(`unknown option ${a[i]}`);
  }
  return o;
}

const med = (xs) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : NaN; };
const pct = (xs, p) => { const s = [...xs].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; };

/** A source file's group for the table: three.js, the rules, or the file's own name. */
function group(file) {
  if (file.startsWith('node_modules/three/examples')) return 'three post';
  if (file.startsWith('node_modules/three')) return 'three.js';
  if (file.startsWith('src/sim/')) return 'sim';
  return file.replace(/^src\/(render\/)?/, '').replace(/\.ts$/, '');
}

(async () => {
  const o = args();
  const h = await start(o.dist ? { dist: o.dist } : {});
  const maps = {};
  for (const f of fs.readdirSync(path.join(h.dist, 'assets'))) if (f.endsWith('.js.map')) maps[f.replace(/\.map$/, '')] = loadMap(path.join(h.dist, 'assets', f));
  const out = [];
  for (const sizeKey of o.sizes) {
    const sz = SIZES[sizeKey];
    const s = await h.open(sz.size, { scale: sz.scale });
    const client = await s.page.context().newCDPSession(s.page);
    await client.send('Profiler.enable');
    await client.send('Profiler.setSamplingInterval', { interval: 200 });
    for (const sc of SCENES) {
      if (o.only && !o.only.includes(sc.name)) continue;
      const t0 = Date.now();
      try {
        await s.load({ scene: 'custom', query: `${sc.query}&quality=${sz.quality}${o.query ? `&${o.query}` : ''}` });
        await s.page.evaluate(instrument, true);
        if (sc.pause) {
          await s.step(sc.skip, { draw: 'none' });
          await s.act('pause');
          await s.step(45, { draw: 'none' });
        } else await s.step(sc.skip, { draw: 'none' });
        // Two drawn frames first, so anything built or compiled at the first drawn frame stays out of the measure.
        await s.page.evaluate(() => { window.battlebike.view.drawFrames = true; window.__bench.step(2); });
        await client.send('Profiler.start');
        const recs = await s.page.evaluate((n) => { window.battlebike.view.drawFrames = true; return window.__bench.step(n); }, o.frames);
        const { profile } = await client.send('Profiler.stop');
        // Each pass's GPU time, between waits, over 4 frames.
        const passes = await s.page.evaluate(() => {
          const H = window.__bench;
          for (const k of Object.keys(H.passTimes)) H.passTimes[k] = [];
          H.timing = true;
          H.step(4);
          H.timing = false;
          const r = {};
          for (const [k, v] of Object.entries(H.passTimes)) if (v.length) r[k] = +([...v].sort((a, b) => a - b)[Math.floor(v.length / 2)]).toFixed(1);
          return r;
        });
        const alive = await s.page.evaluate(() => window.battlebike.view.renderer.info.programs.length);
        const info = await s.info();
        const { cats, files, fns } = attribute(profile, maps);
        const n = recs.length;
        const groups = {};
        for (const [f, ms] of Object.entries(files)) groups[group(f)] = (groups[group(f)] || 0) + ms;
        const topParts = Object.entries(groups).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, v]) => [k, +(v / n).toFixed(2)]);
        const row = {
          scene: sc.name, what: sc.what, size: sizeKey, sizeLabel: sz.label,
          number: info.number, dist: info.dist, hyperspace: info.hyperspace, paused: info.paused,
          draws: med(recs.map((r) => r.calls)), drawsMax: Math.max(...recs.map((r) => r.calls)),
          tris: med(recs.map((r) => r.tris)), instanced: med(recs.map((r) => r.instanced)),
          programsUsed: med(recs.map((r) => r.programsUsed)), programsAlive: alive,
          fbsUsed: med(recs.map((r) => r.fbsUsed)), fbSwitches: med(recs.map((r) => r.fbSwitch)),
          js: +med(recs.map((r) => r.js)).toFixed(2), jsP95: +pct(recs.map((r) => r.js), 0.95).toFixed(2),
          render: +med(recs.map((r) => r.render)).toFixed(2),
          whole: +med(recs.map((r) => r.whole)).toFixed(1),
          gc: +((cats['garbage collection'] || 0) / n).toFixed(2),
          topParts, passes,
          topFunctions: Object.entries(fns).sort((a, b) => b[1] - a[1]).slice(0, 12).map(([k, v]) => [k, +(v / n).toFixed(2)]),
          seconds: (Date.now() - t0) / 1000,
        };
        if (o.draws) {
          const b = await s.page.evaluate(breakdown);
          row.drawsByOwner = Object.entries(b).slice(0, 12);
        }
        if (s.errors.length) row.errors = [...s.errors];
        out.push(row);
        console.log(JSON.stringify({ ...row, drawsByOwner: undefined }));
      } catch (e) {
        console.error(`${sc.name} ${sizeKey}: ${e.message}`);
        out.push({ scene: sc.name, size: sizeKey, error: e.message });
      }
      if (o.json) fs.writeFileSync(o.json, JSON.stringify(out, null, 1));
    }
    await s.close();
  }
  if (o.md) {
    const lines = ['| scene | size | draws | triangles | programs used / alive | framebuffer switches | JS ms (p95) | GC ms | whole frame ms | GPU passes ms | JS by part ms |', '| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |'];
    for (const r of out) {
      if (r.error) { lines.push(`| ${r.scene} | ${r.size} | error: ${r.error} |`); continue; }
      const p = Object.entries(r.passes).filter(([k]) => k !== 'wholeFrameFinished').map(([k, v]) => `${k} ${v}`).join(', ');
      const parts = r.topParts.slice(0, 5).map(([k, v]) => `${k} ${v}`).join(', ');
      lines.push(`| ${r.scene} | ${r.size} | ${r.draws} | ${Math.round(r.tris / 1000)}k | ${r.programsUsed} / ${r.programsAlive} | ${r.fbSwitches} | ${r.js} (${r.jsP95}) | ${r.gc} | ${r.whole} | ${p} | ${parts} |`);
    }
    fs.writeFileSync(o.md, `${lines.join('\n')}\n`);
  }
  await h.close();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
