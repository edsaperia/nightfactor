#!/usr/bin/env node
/**
 * Rides hyperspace's levels with the jump watcher on (src/render/jumpWatch.ts) and lists what jumped: what of the roads,
 * trees, crystals, bolts, arches and the horizon moved, came, went or changed in one frame. Nothing is drawn, so it is
 * quick; it exits 1 if anything jumped.
 *
 *   npm run build && node scripts/jumps.cjs [--dist dist] [--minutes 6] [--jobs 3] [--only levels,entry,exit,starfield,hits,again,before,tilted,drift] [--show 12] [--choices 740:1,741:1 (Ed's choices, src/choices.ts)]
 *
 * levels: a ride on each level, changing lanes often (most of all before a split) and swiping now and then; entry: into
 * hyperspace, on each level; exit: a big fall, on each level; starfield: crossing to it; hits: with real hits;
 * again: a crash, and hyperspace once more; before: a crash just before hyperspace starts (300, 150 and 30 m), its road in sight; tilted: a
 * crash on the top with the road and the camera rolled well over; drift: a ride on each level with the palette drifting as in play.
 */
'use strict';
const path = require('path');
const { start } = require('./scene.cjs');
const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const dist = path.resolve(arg('dist', 'dist'));
const minutes = Number(arg('minutes', 6));
const show = Number(arg('show', 12));
const only = arg('only', 'levels,entry,exit,starfield,hits,again,before,tilted,drift').split(',');
const choices = arg('choices', '');
const seed0 = Number(arg('seed', 100));

const EARLY = 1000000000039, LATE = 9999999999971;
// (five bikes, the largest a prime that keeps the ride in hyperspace whatever a split takes)
const MANY = 210 * 10000000019;
const rides = [];
if (only.includes('levels')) for (let i = 0; i < Math.max(3, Math.round(minutes)); i++) rides.push({ kind: 'levels', level: i % 3, seed: seed0 + i, score: i % 2 ? EARLY : MANY, seconds: 60 });
if (only.includes('entry')) for (const level of [0, 1, 2]) rides.push({ kind: 'entry', level, seed: seed0 + 50 + level, score: EARLY, seconds: 14, how: 'soon' });
if (only.includes('exit')) for (const level of [0, 1, 2]) rides.push({ kind: 'exit', level, seed: seed0 + 60 + level, score: EARLY, seconds: 26 });
if (only.includes('starfield')) rides.push({ kind: 'starfield', level: 1, seed: seed0 + 70, score: LATE, seconds: 30 });
if (only.includes('hits')) for (const level of [0, 1, 2]) rides.push({ kind: 'hits', level, seed: seed0 + 80 + level, score: MANY, seconds: 40 });

if (only.includes('again')) for (const level of [0, 1, 2]) rides.push({ kind: 'again', level, seed: seed0 + 90 + level, score: EARLY, seconds: 60 });
if (only.includes('before')) for (const level of [0, 1, 2]) rides.push({ kind: 'before', level, seed: seed0 + 50 + level, score: EARLY, seconds: 14, how: 'soon', short: [300, 150, 30][level] });
if (only.includes('tilted')) rides.push({ kind: 'tilted', level: 2, seed: seed0 + 4, score: EARLY, seconds: 40 });

// (the palette drifting, as the game's does, a whole change of it in each ride: every colour hyperspace has moves, and none may jump. Faster, and colours that only pass quickly by grey look like jumps)
if (only.includes('drift')) for (const level of [0, 1, 2]) rides.push({ kind: 'drift', level, seed: seed0 + 110 + level, score: MANY, seconds: 60 });

/** in the page: one ride, a step at a time, the trees' worker waited for */
async function ride(r) {
  const b = window.battlebike, w = b.view.jumps;
  w.all = true;
  w.jumps.length = 0;
  let h = r.seed * 7919 + 13;
  const rnd = () => { h = (Math.imul(h ^ (h >>> 15), 2246822519) + 0x9e3779b9) >>> 0; return h / 2 ** 32; };
  const notes = [];
  const levels = [0, 0, 0];
  let fork = null, taken = 0, start = null, since = 0, swiped = 0;
  const act = (a) => window.nfScene.act(a);
  let dead = 0, here = 0;
  const planned = r.kind === 'before' || r.kind === 'tilted';
  for (let i = 0; i < r.seconds * 60; i++) {
    const s = b.state;
    // (a wipeout is watched for its fade back to the city, and ends the ride)
    if (r.kind !== 'again' && !planned && !s.alive && ++dead > 90) break;
    // (this one on past the new 2 riding in, to where the stretch called off is forgotten)
    if (planned && (dead || !s.alive)) { if (++dead > 420) break; s.obstacles = s.obstacles.filter((o) => o.id >= 0); }
    if (r.kind === 'again' && s.alive && s.score < 5) { s.score = 1000000000039; s.factors = [{ p: s.score, e: 1 }]; notes.push([s.dist, 'back into hyperspace']); }
    if (dead === 1) notes.push([s.dist, 'wipeout']);
    const f = s.fork;
    if (fork && f?.d !== fork.d && s.dist >= fork.d) { taken++; notes.push([s.dist, 'split taken']); }
    fork = f;
    // (a pole across the road just ahead, with a number, for the city to draw it by in the frame of the crash)
    if (planned && !dead && s.alive && i > 30 && !s.obstacles.some((o) => o.id < 0) && (r.kind === 'tilted' ? Math.abs(b.view.levelRoads.way?.at(s.dist, 3) ?? 0) > 0.28 : s.hyperspace.some((x) => x.from > s.dist && x.from - s.dist < r.short))) {
      for (let lane = s.roadLeft; lane <= s.roadRight; lane++) s.obstacles.push({ id: -1 - lane, kind: 'pole', row: s.rows, lane, d: s.dist + 6, level: 9007199254740881, size: 'huge', passed: false, v: 0, targetV: 0, targetLane: lane, signal: 0, think: 0 });
    }
    if (r.kind !== 'entry' && !planned && s.alive) {
      const near = f && f.d - s.dist < 400;
      if (rnd() < (near ? 0.06 : 0.02)) act(rnd() < 0.5 ? 'left' : 'right');
      if (swiped && i === swiped + 40) { act('down'); swiped = 0; notes.push([s.dist, 'swipe back']); }
      else if (!swiped && !(f && f.d - s.dist < 400) && rnd() < 1 / 200) { act('up'); swiped = i; notes.push([s.dist, 'swipe']); }
    }
    if (r.kind === 'exit' && i === 60 * 12) { s.score = 1009; s.factors = [{ p: 1009, e: 1 }]; notes.push([s.dist, 'fell to 1009']); }
    if (r.kind === 'starfield' && i === 60 * 8) { s.score = 30000000000011; s.factors = [{ p: 30000000000011, e: 1 }]; notes.push([s.dist, 'to the starfield']); }
    // (a ride kept in hyperspace: the number put back a second after a split has taken some of it, or a hit)
    if (r.kind === 'levels' || r.kind === 'hits' || r.kind === 'drift') {
      start ??= { score: s.score, factors: s.factors.map((x) => ({ ...x })) };
      const low = s.alive && (s.score < 9e9 || (s.score !== start.score && s.factors.length < start.factors.length));
      since = low ? since + 1 : 0;
      if (s.alive && (s.score < 9e9 || since > 90) && s.roadRight - s.roadLeft + 1 >= start.factors.length && !(f && f.d - s.dist < 60)) {
        s.factors = start.factors.map((x) => ({ ...x }));
        s.score = start.score;
        s.facing = 1;
        s.lead = Math.max(s.roadLeft, Math.min(s.roadRight - s.factors.length + 1, s.lead));
        since = 0;
        notes.push([s.dist, 'number put back']);
      }
    }
    window.nfScene.step(1, { draw: 'none' });
    // (the ride is begun with hyperspace a few hundred metres off, already in sight: what is laid as it opens has not come into it)
    if (i === 30) w.jumps.length = 0;
    here = Math.max(here, b.view.hyperspace.here);
    if (b.view.grove?.building) await window.__bench.waitForGrove();
    levels[Math.max(0, Math.min(2, Math.round(b.view.levelNow)))]++;
  }
  return { here, most: b.view.levelRoads.most, jumps: w.jumps.slice(), frames: w.frames, ms: w.ms, notes, taken, levels: levels.map((x) => Math.round(x / 60)) };
}

(async () => {
  const jobs = Number(arg('jobs', 3));
  const queue = rides.slice();
  const totals = new Map();
  let frames = 0, ms = 0, taken = 0, most = 0;
  const secs = [0, 0, 0];
  let failed = false;
  const work = async () => {
    const h = await start({ dist });
    try {
      while (queue.length) {
        const r = queue.shift();
        const s = await h.open('phone');
        await s.load({ scene: 'custom', query: `seed=${r.seed}&score=${r.score}${choices ? `&choices=${choices}` : ''}&levels=1&jumps&hyperspace=${r.how || 'near'}&quality=2${r.kind === 'drift' ? '' : '&palette=ink'}&level=${r.level}${r.kind === 'hits' || r.kind === 'again' || r.kind === 'before' || r.kind === 'tilted' ? '' : '&autopilot'}` });
        const out = await s.page.evaluate(`(${ride.toString()})(${JSON.stringify(r)})`);
        most = Math.max(most, out.most);
        // (a ride that watched nothing, or never came into hyperspace, says nothing of jumps)
        if (!out.frames || (!(out.here > 0) && r.kind !== 'before')) { failed = true; console.log(`FAIL ${r.kind} level ${r.level} seed ${r.seed}: ${out.frames ? 'never came into hyperspace' : 'no frame watched'}`); }
        frames += out.frames; ms += out.ms; taken += out.taken;
        out.levels.forEach((x, i) => { secs[i] += x; });
        // (one event a frame and kind: the many edges that jump together count once)
        const events = new Map();
        for (const j of out.jumps) {
          const kind = j.thing.startsWith('material ') ? j.thing : j.thing.split(' ')[0];
          const key = `${j.t.toFixed(3)} ${j.what} ${kind}`;
          const e = events.get(key);
          if (!e) events.set(key, { ...j, n: 1, kind }); else { e.n++; if (Math.abs(j.by) > Math.abs(e.by)) Object.assign(e, j); }
        }
        for (const e of events.values()) {
          const last = out.notes.filter((x) => x[0] <= e.dist + 5).pop();
          const near = last && e.dist - last[0] < 60 ? ` (${(e.dist - last[0]).toFixed(0)} m after: ${last[1]})` : '';
          const key = `${e.kind} ${e.what}`;
          const t = totals.get(key) || { events: 0, list: [] };
          t.events++;
          t.list.push({ by: Math.abs(e.by), text: `${r.kind} level ${r.level} seed ${r.seed} at ${e.dist.toFixed(0)} m: ${e.thing} ${e.what} ${e.by.toFixed(2)}, ${e.ahead.toFixed(0)} m ahead, ${e.n} at once${near}` });
          totals.set(key, t);
        }
        if (s.errors.length) { failed = true; console.log(r.kind, r.level, s.errors.slice(0, 2)); }
        await s.close?.();
      }
    } finally { await h.close(); }
  };
  await Promise.all(Array.from({ length: jobs }, work));
  console.log(`${rides.length} rides, ${(frames / 3600).toFixed(1)} minutes watched (${secs.map((x) => `${x} s`).join(' / ')} on the ground, middle and top), ${taken} splits taken, at most ${most} roads in sight at once; the watcher took ${(ms / Math.max(1, frames)).toFixed(2)} ms a frame`);
  let n = 0;
  for (const [key, t] of [...totals].sort((a, b) => b[1].events - a[1].events)) {
    n += t.events;
    console.log(`${key}: ${t.events}`);
    for (const x of t.list.sort((a, b) => b.by - a.by).slice(0, show)) console.log(`   ${x.text}`);
  }
  if (!rides.length) { failed = true; console.log(`FAIL no rides: --only ${only.join()} names none`); }
  console.log(n ? `${n} jumps` : failed ? 'FAIL: no jumps found, but not every ride was a ride' : 'nothing jumped');
  process.exit(n || failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
