#!/usr/bin/env node
/**
 * The fights review (Ed, 2026-12-20; docs/FIGHTS-REVIEW.md): rides the road on the scene harness, the number held (the
 * obstacles within 12 m of the bikes taken away, as duel-census.cjs does), and for every fighting pair seen records how
 * long it fights in view, how many shots it fires and lands, what kinds, how far ahead and how far across its hits land,
 * and what stood in the riders' way when a big near hit punched the camera (the punch, `thumpIn`, within 70 m).
 *
 *   node scripts/fight-review.cjs census [--seeds 3,5,11] [--km 2] [--scores 71,163,...] [--query "..."] [--out FILE]
 *   node scripts/fight-review.cjs film   [--seeds 3] [--scores 163] [--sizes phone,desktop] [--query "..."] [--per 4]
 *                                       [--out DIR] [--steps 2400] [--on hit|fire|near] [--at -10,2,12] [--clear 40]
 *   node scripts/fight-review.cjs cost   [--scores 163,1000003] [--query "..."] [--size phone]
 *
 * census: one JSON row a number. film: frames around the moments a shot is fired or lands in view (`near`: a heavy one within 70 m, the camera's punch) (`--at` steps from it), `--per`
 * a size, number and seed; `--clear` m of road ahead of the bikes kept clear (so the fight is not hidden behind the
 * next obstacle). cost: draw calls and triangles on the frames with fights against the same frames with `fights=0`
 * and with no fights at all (`duel=0&crossfire=0`).
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { start } = require('./scene.cjs');

const mode = process.argv[2];
const a = process.argv.slice(3);
const o = { seeds: [3, 5, 11], km: 2, scores: [13, 71, 163, 400, 20000, 1000003], query: '', sizes: ['phone'], size: 'phone', per: 4, out: '', steps: 2400, at: [4], on: 'hit', clear: 12 };
for (let i = 0; i < a.length; i++) {
  const v = () => a[++i];
  if (a[i] === '--seeds') o.seeds = v().split(',').map(Number);
  else if (a[i] === '--km') o.km = Number(v());
  else if (a[i] === '--scores') o.scores = v().split(',').map(Number);
  else if (a[i] === '--query') o.query = v();
  else if (a[i] === '--sizes') o.sizes = v().split(',');
  else if (a[i] === '--size') o.size = v();
  else if (a[i] === '--per') o.per = Number(v());
  else if (a[i] === '--out') o.out = v();
  else if (a[i] === '--steps') o.steps = Number(v());
  else if (a[i] === '--at') o.at = v().split(',').map(Number).sort((x, y) => x - y);
  else if (a[i] === '--on') o.on = v();
  else if (a[i] === '--dist') o.dist = v();
  else if (a[i] === '--clear') o.clear = Number(v());
  else throw new Error(`unknown option ${a[i]}`);
}

/** In the page: hooks on the fights, kept in window.__r. */
function hook() {
  const view = window.battlebike.view;
  const duels = view.obstacles.duels;
  const r = (window.__r = { t: 0, pairs: {}, events: {}, punches: 0, punchBlocked: 0, punchNear: [], hits: [], shots: new WeakSet(), shotN: 0, framesFight: 0, frames: 0, placed: {} });
  const was = view.onFight;
  view.onFight = (e) => {
    r.events[e.type] = (r.events[e.type] || 0) + 1;
    if (/Hit$|^blow$|^block$/.test(e.type) && e.ahead > 0) {
      r.hits.push({ type: e.type, ahead: Math.round(e.ahead), x: Math.round(e.x * 10) / 10, impact: e.impact, t: r.t });
      // (a big near hit punches the camera, WEAPONS in duels.ts: within about 70 m and heavy)
      if ((e.impact || 0) >= 0.8 && e.ahead < 70) {
        r.punches++;
        // what stood in the riders' way then: the nearest obstacle ahead in the lead bike's lane within 2 s
        const st = window.battlebike.state;
        const lane = st.leadX;
        const speed = st.speed || 50;
        let near = Infinity;
        for (const ob of st.obstacles) {
          const ahead = ob.d - st.dist;
          if (ahead > 0 && ahead < speed * 2 && Math.abs(ob.lane - lane) < 1.5) near = Math.min(near, ahead / speed);
        }
        if (near < 2) r.punchBlocked++;
        r.punchNear.push(near === Infinity ? null : Math.round(near * 100) / 100);
      }
    }
    if (was) was(e);
  };
  r.step = () => {
    const pairs = duels.pairs;
    let any = false;
    for (const [id, p] of pairs) {
      if (id !== p.a) continue;
      const fa = duels.byId.get(p.a);
      const fb = duels.byId.get(p.b);
      if (!fa || !fb) continue;
      const ahead = -Math.max(fa.z, fb.z);
      const key = `${p.a}:${p.b}`;
      let q = r.pairs[key];
      if (!q) {
        q = r.pairs[key] = {
          cross: !!p.cross, forced: !!p.forced, beside: p.a < 0 || p.b < 0, kinds: [fa.fight.kind, fb.fight.kind].sort().join('-'),
          guns: [fa.fight.gun ? 1 : 0, fb.fight.gun ? 1 : 0].join(''), quiet: p.quiet !== undefined, firstAhead: Math.round(ahead), seen: 0, active: 0, shots: 0, kindsFired: {}, gap: Math.round(Math.hypot(fa.x - fb.x, fa.z - fb.z)),
          across: Math.round(Math.abs(fa.x - fb.x)),
        };
      }
      if (ahead <= 240 && ahead >= 4) {
        q.seen += 1 / 60;
        if (p.e > 0.6) {
          q.active += 1 / 60;
          any = true;
        }
      }
    }
    for (const s of duels.shots) {
      if (r.shots.has(s)) continue;
      r.shots.add(s);
      r.shotN++;
      const key = s.by < s.at ? `${s.by}:${s.at}` : `${s.at}:${s.by}`;
      const q = r.pairs[key];
      if (q) {
        q.shots++;
        q.kindsFired[s.kind] = (q.kindsFired[s.kind] || 0) + 1;
      }
    }
    // The rules' placed pairs (Obstacle.duel, duelBeside) in view: did the drawing make them fight, and if not, why.
    const st = window.battlebike.state;
    for (const ob of st.obstacles) {
      if (ob.duel === undefined && ob.duelBeside === undefined) continue;
      const ahead = ob.d - st.dist;
      if (ahead > 240 || ahead < 4) continue;
      const key = ob.duelBeside !== undefined ? `b${ob.id}` : `p${Math.min(ob.id, ob.duel)}`;
      let q = r.placed[key];
      if (!q) q = r.placed[key] = { beside: ob.duelBeside !== undefined, down: false, fighters: 0, fought: false, kind: ob.kind };
      const other = ob.duel !== undefined ? st.obstacles.find((x) => x.id === ob.duel) : null;
      if (other && Math.abs(other.d - ob.d) > 5) q.down = true;
      const f = duels.byId.has(ob.id) ? 1 : 0;
      const g = ob.duelBeside !== undefined ? [...duels.byId.keys()].some((id) => id < 0 && duels.pairs.get(id) && (duels.pairs.get(id).a === ob.id || duels.pairs.get(id).b === ob.id)) : other && duels.byId.has(other.id);
      q.fighters = Math.max(q.fighters, f + (g ? 1 : 0));
      if (duels.pairs.has(ob.id)) q.fought = true;
    }
    r.frames++;
    if (any) r.framesFight++;
  };
}

function median(xs) {
  if (!xs.length) return null;
  const s = [...xs].sort((x, y) => x - y);
  return s[Math.floor(s.length / 2)];
}

async function census() {
  const h = await start(o.dist ? { dist: o.dist } : {});
  const s = await h.open('400x300');
  const rows = [];
  for (const score of o.scores) {
    const all = { placed: [], seconds: 0, pairs: [], hits: [], punches: 0, punchBlocked: 0, punchNear: [], events: {}, framesFight: 0, frames: 0 };
    for (const seed of o.seeds) {
      await s.load({ scene: 'custom', query: `seed=${seed}&skip=800&quality=1&palette=ink&score=${score}&${o.query}` });
      await s.page.evaluate(hook);
      const from = await s.page.evaluate(() => window.battlebike.state.dist);
      let d = from;
      while (d - from < o.km * 1000) {
        d = await s.page.evaluate(() => {
          const st = window.battlebike.state;
          window.battlebike.view.drawFrames = false;
          for (let k = 0; k < 30; k++) {
            for (let j = st.obstacles.length - 1; j >= 0; j--) if (st.obstacles[j].d - st.dist < 12 && st.obstacles[j].d - st.dist > -40) st.obstacles.splice(j, 1);
            st.alive = true;
            window.__bench.step(1);
            window.__r.t += 1 / 60;
            window.__r.step();
          }
          return st.dist;
        });
      }
      const r = await s.page.evaluate(() => ({ t: window.__r.t, pairs: Object.values(window.__r.pairs), hits: window.__r.hits, punches: window.__r.punches, punchBlocked: window.__r.punchBlocked, punchNear: window.__r.punchNear, events: window.__r.events, framesFight: window.__r.framesFight, frames: window.__r.frames, placed: Object.values(window.__r.placed) }));
      all.seconds += r.t;
      all.pairs.push(...r.pairs.filter((p) => p.seen > 0));
      all.hits.push(...r.hits);
      all.punches += r.punches;
      all.punchBlocked += r.punchBlocked;
      all.punchNear.push(...r.punchNear);
      for (const [k, v] of Object.entries(r.events)) all.events[k] = (all.events[k] || 0) + v;
      all.framesFight += r.framesFight;
      all.placed.push(...r.placed);
      all.frames += r.frames;
    }
    const min = all.seconds / 60;
    const per = (n) => +(n / min).toFixed(2);
    const fired = all.pairs.filter((p) => p.shots > 0);
    const silent = all.pairs.filter((p) => p.shots === 0 && p.guns !== '00');
    const by = (f) => {
      const m = {};
      for (const p of all.pairs) m[f(p)] = +(((m[f(p)] || 0) * min + 1) / min).toFixed(2);
      return m;
    };
    const row = {
      score,
      minutes: +min.toFixed(1),
      pairsSeenPerMin: per(all.pairs.length),
      pairsFiringPerMin: per(fired.length),
      silentGunPairsPerMin: per(silent.length),
      byPlace: by((p) => (p.cross ? 'crossfire' : p.forced ? 'placed' : 'duel') + (p.beside ? '+beside' : '')),
      byKinds: by((p) => p.kinds),
      shareOfTimeAFightIsOn: +(all.framesFight / Math.max(1, all.frames)).toFixed(3),
      secondsActiveMedian: median(all.pairs.map((p) => +p.active.toFixed(1))),
      shotsPerFiringPairMedian: median(fired.map((p) => p.shots)),
      kindsFired: fired.reduce((m, p) => {
        for (const [k, v] of Object.entries(p.kindsFired)) m[k] = (m[k] || 0) + v;
        return m;
      }, {}),
      hitsPerMin: per(all.hits.length),
      hitAheadMedian: median(all.hits.map((x) => x.ahead)),
      hitsWithin60PerMin: per(all.hits.filter((x) => x.ahead < 60).length),
      hitsBesideShare: +(all.hits.filter((x) => Math.abs(x.x) > 9.6).length / Math.max(1, all.hits.length)).toFixed(2),
      punchesPerMin: per(all.punches),
      punchesWithSomethingInLaneWithin2sShare: +(all.punchBlocked / Math.max(1, all.punches)).toFixed(2),
      punchTimeToObstacleMedian: median(all.punchNear.filter((x) => x !== null)),
      placedInView: (() => {
        const m = {};
        for (const q of all.placed) {
          const k = q.beside ? 'beside' : q.down ? 'down' : 'side';
          m[k] = m[k] || { perMin: 0, fought: 0, noFighter: 0 };
          m[k].perMin++;
          if (q.fought) m[k].fought++;
          else if (q.fighters < 2 && !q.beside) m[k].noFighter++;
        }
        for (const v of Object.values(m)) {
          v.fought = +(v.fought / v.perMin).toFixed(2);
          v.noFighter = +(v.noFighter / v.perMin).toFixed(2);
          v.perMin = per(v.perMin);
        }
        return m;
      })(),
      eventsPerMin: Object.fromEntries(Object.entries(all.events).map(([k, v]) => [k, per(v)])),
    };
    rows.push(row);
    console.log(JSON.stringify(row));
  }
  if (o.out) fs.writeFileSync(o.out, JSON.stringify(rows, null, 1));
  await h.close();
}

async function film() {
  // Two passes on the deterministic harness: the first rides undrawn and notes the steps at which a shot is fired
  // (`--on fire`) or lands (`--on hit`) 25 to 200 m ahead, at least 90 steps apart; the second loads the same ride again
  // and shoots at each of those steps plus `--at` (negative before it).
  const out = o.out || path.join('frames', 'fight-review');
  fs.mkdirSync(out, { recursive: true });
  const h = await start(o.dist ? { dist: o.dist } : {});
  const log = [];
  const ride = (C) => {
    const st = window.battlebike.state;
    for (let j = st.obstacles.length - 1; j >= 0; j--) if (st.obstacles[j].d - st.dist < C && st.obstacles[j].d - st.dist > -40) st.obstacles.splice(j, 1);
    st.alive = true;
  };
  for (const size of o.sizes) {
    const s = await h.open(size);
    for (const score of o.scores) {
      for (const seed of o.seeds) {
        const query = `seed=${seed}&skip=800&quality=3&palette=ink&score=${score}&${o.query}`;
        await s.load({ scene: 'custom', query });
        const marks = await s.page.evaluate(
          ([C, on, per, steps, ride]) => {
            const clear = new Function('C', `return (${ride})(C)`);
            const view = window.battlebike.view;
            const was = view.onFight;
            let step = 0;
            const marks = [];
            view.onFight = (e) => {
              const fire = /^(shell|laser|burst|rocket)$/.test(e.type) && (e.index === undefined || e.index === 0) && !(e.type !== 'burst' && (e.count || 1) > 1);
              const hit = /Hit$|^blow$/.test(e.type) && (on === 'near' || e.index === undefined || e.index === (e.count || 1) - 1);
              if ((on === 'fire' ? fire : hit) && e.ahead > 25 && e.ahead < (on === 'fire' ? 400 : on === 'near' ? 70 : 200) && (on !== 'near' || (e.impact || 0) >= 0.8) && (!marks.length || step - marks[marks.length - 1].step > 90)) marks.push({ step, type: e.type, ahead: Math.round(e.ahead), x: Math.round(e.x) });
              if (was) was(e);
            };
            window.battlebike.view.drawFrames = false;
            while (step < steps && marks.length < per) {
              clear(C);
              window.__bench.step(1);
              step++;
            }
            view.onFight = was;
            return marks;
          },
          [o.clear, o.on, o.per, o.steps, ride.toString()],
        );
        console.error(`${size} ${score} ${seed}: ${marks.length} marks`);
        if (!marks.length) continue;
        await s.load({ scene: 'custom', query });
        let step = 0;
        for (const [n, m] of marks.entries()) {
          for (const at of o.at) {
            const want = m.step + at;
            if (want <= step) continue;
            await s.page.evaluate(
              ([k, C, ride]) => {
                const clear = new Function('C', `return (${ride})(C)`);
                for (let i = 0; i < k; i++) {
                  clear(C);
                  window.nfScene.step(1, { draw: i === k - 1 ? 'last' : 'none' });
                }
              },
              [want - step, o.clear, ride.toString()],
            );
            step = want;
            const file = path.join(out, `${score}-s${seed}-${s.size.name}-${String(n).padStart(2, '0')}-${m.type}-${m.ahead}m-${at < 0 ? 'm' : 'p'}${String(Math.abs(at)).padStart(2, '0')}.jpg`);
            await s.shoot(file);
            log.push({ file, size: s.size.name, score, seed, step, at, ...m });
            console.log(file);
          }
        }
      }
    }
  }
  fs.writeFileSync(path.join(out, 'film.json'), JSON.stringify(log, null, 1));
  await h.close();
}

async function cost() {
  const h = await start(o.dist ? { dist: o.dist } : {});
  const s = await h.open(o.size);
  const variants = [['now', ''], ['fights=0', 'fights=0'], ['no fights', 'duel=0&crossfire=0']];
  for (const score of o.scores) {
    for (const [name, q] of variants) {
      let calls = 0, tris = 0, n = 0, most = 0;
      for (const seed of o.seeds) {
        await s.load({ scene: 'custom', query: `seed=${seed}&skip=800&quality=3&palette=ink&score=${score}&${o.query}&${q}` });
        const r = await s.page.evaluate((steps) => {
          const st = window.battlebike.state;
          const out = [];
          for (let i = 0; i < steps; i++) {
            for (let j = st.obstacles.length - 1; j >= 0; j--) if (st.obstacles[j].d - st.dist < 12 && st.obstacles[j].d - st.dist > -40) st.obstacles.splice(j, 1);
            st.alive = true;
            const draw = i % 20 === 19;
            const rec = window.nfScene.step(1, { draw: draw ? 'last' : 'none', times: draw });
            if (draw && rec.times && rec.times[0]) out.push(rec.times[0]);
          }
          return out;
        }, o.steps);
        for (const x of r) {
          calls += x.calls || 0;
          tris += x.tris || 0;
          most = Math.max(most, x.calls || 0);
          n++;
        }
      }
      console.log(JSON.stringify({ score, variant: name, frames: n, callsMean: +(calls / Math.max(1, n)).toFixed(1), callsMost: most, trianglesMean: Math.round(tris / Math.max(1, n)) }));
    }
  }
  await h.close();
}

(mode === 'census' ? census() : mode === 'film' ? film() : mode === 'cost' ? cost() : Promise.reject(new Error('mode: census, film or cost')))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
