#!/usr/bin/env node
/**
 * Frames of the heavy mechs moving (Ed, 2026-12-09: "animate the mechs so they're moving their arms and stepping and
 * turning their heads and torsos"), from the riders' camera, under the bench's deterministic harness (a fixed 60 Hz
 * clock, seeded Math.random, SwiftShader). Like machine-frames.cjs it clears the road and stands mechs on it; `hold`
 * keeps them the same distance ahead every frame, so a strip of shots shows the motion over a few seconds at one
 * framing; without it the riders close in and pass them (the heads turn to follow).
 *
 *   node scripts/mech-frames.cjs [--dist DIR] [--out DIR] [--only name,name] [--size desktop|phone|both] [--query "mechmotion=0"]
 *
 * A mech stands as [lane offset from the lead bike, metres ahead, obstacle id, two-lane? (or 3: three lanes)]. At 163 every titan is a
 * heavy mech; its id picks the design, paint, build and facing (`?mech=brute` and `&mechface=toward` force them).
 */
'use strict';
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const { build, serve, harness } = require('./bench.cjs');

const SIZES = { desktop: { width: 1280, height: 720, scale: 1 }, phone: { width: 390, height: 844, scale: 2 } };
const EVERY = (n, step) => Array.from({ length: n }, (_, i) => (i + 1) * step);

const SCENES = [
  // Three mechs facing you, held 30 to 50 m ahead, over three seconds.
  { name: 'toward', query: 'mechface=toward', hold: true, shots: EVERY(12, 15), stand: [[-2, 30, 50004], [2, 36, 50006], [-1, 50, 50011, true]] },
  // The same from behind (thrusters lit).
  { name: 'away', query: 'mechface=away', hold: true, shots: EVERY(12, 15), stand: [[-2, 30, 50013], [2, 36, 50014], [1, 50, 50018]] },
  // One design each, facing you, close.
  ...['bulwark', 'longbow', 'stevedore', 'warden', 'brute', 'hailstorm'].map((d) => ({ name: d, query: `mech=${d}&mechface=toward`, hold: true, shots: EVERY(8, 20), stand: [[-2, 24, 50020], [2, 30, 50021]] })),
  // Scout mechs in play (the scout class): three at 53 (where the delivery mech was) and three at 79 (the light mechs' place).
  { name: 'scouts53', kind: 'heavy', level: 53, query: '', hold: true, shots: [20, 40], stand: [[-2, 26, 60006], [2, 34, 60021], [0, 48, 60033]] },
  { name: 'scouts79', kind: 'industry', level: 79, query: '', hold: true, shots: [20, 40], stand: [[-2, 26, 60001], [2, 34, 60006], [0, 48, 60008]] },
  // Five mechs 40 to 110 m ahead, held, each in its faction's livery and pattern (camo.ts; `--query faction=legion` for one).
  { name: 'liveries', query: '', hold: true, shots: [20, 40], stand: [[-2, 40, 50050], [2, 48, 50051], [-1, 70, 50052], [1, 85, 50053], [0, 110, 50054]] },
  // Riding up to and past two mechs facing you: their heads follow the riders.
  { name: 'pass', query: 'mechface=toward', hold: false, shots: EVERY(10, 12), stand: [[-2, 70, 50022], [2, 78, 50023]] },
  // Riding up from 200 to 260 m out (Ed, 2026-12-10: "I also don't see enough mechs turning at the waist as I
  // approach"): their torsos swing round toward the riders, or sweep, or spin.
  { name: 'approach', query: 'mechface=toward', hold: false, shots: EVERY(18, 15), stand: [[-2, 200, 50030], [2, 215, 50031], [-1, 235, 50032], [1, 250, 50033], [-2, 262, 50034]] },
  { name: 'approachaway', query: 'mechface=away', hold: false, shots: EVERY(18, 15), stand: [[-2, 200, 50040], [2, 215, 50041], [-1, 235, 50042], [1, 250, 50043]] },
  // A felled mech two lanes wide 520 m ahead, ridden toward: stood up, shot and toppling about 300 m out (obstacles.ts
  // `stepFalls`; Ed, 2026-12-15, question 659). With ?mechfall=0 it is down from the start.
  { name: 'fall', query: 'concept=felled', hold: false, shots: EVERY(20, 30), stand: [[-1, 520, 80001, true]] },
  // Ed's concepts (mechConcepts.ts; with --query concept=bastion, hunker, hunch or stilt): two in one lane, one over two
  // lanes and one over three, held 34 to 100 m ahead; `concepts79` two at 79 (the egg walker: concept=ovoid).
  { name: 'concepts', query: '', hold: true, shots: [20, 60], stand: [[-2, 34, 70001], [2, 42, 70002], [-1, 62, 70003, 2], [-1, 96, 70004, 3]] },
  // The lower bodies from the rider's seat (Ed, 2026-12-10: "The standing mechs I have seen look like their feet are
  // blocks"): line mechs and siege mechs at 25 and 60 m, and scouts (`legs79`), held.
  { name: 'legs', query: '', hold: true, shots: [30], stand: [[-1, 25, 50060], [1, 25, 50061], [-2, 60, 50062], [1, 60, 50063, 2]] },
  { name: 'legs79', kind: 'industry', level: 79, query: '', hold: true, shots: [30], stand: [[-1, 25, 60051], [1, 25, 60052], [0, 60, 60053], [-2, 60, 60054, 2]] },
  { name: 'concepts79', kind: 'industry', level: 79, query: '', hold: true, shots: [20, 60], stand: [[-1, 28, 70011], [1, 38, 70012], [0, 56, 70013]] },
];

function args() {
  const a = process.argv.slice(2);
  const o = { out: 'frames/mechs', only: null, size: 'desktop', query: '' };
  for (let i = 0; i < a.length; i++) {
    const k = a[i];
    const v = () => a[++i];
    if (k === '--dist') o.dist = v();
    else if (k === '--out') o.out = v();
    else if (k === '--only') o.only = v().split(',');
    else if (k === '--size') o.size = v();
    else if (k === '--query') o.query = v();
    else throw new Error(`unknown option ${k}`);
  }
  return o;
}

async function main() {
  const o = args();
  const dist = path.resolve(o.dist || build());
  fs.mkdirSync(o.out, { recursive: true });
  const server = await serve(dist);
  const port = server.address().port;
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--disable-gpu-vsync'] });
  const sizes = o.size === 'both' ? ['desktop', 'phone'] : [o.size];
  for (const sizeName of sizes) {
    const size = SIZES[sizeName];
    for (const scene of SCENES) {
      if (o.only && !o.only.includes(scene.name)) continue;
      const context = await browser.newContext({ viewport: { width: size.width, height: size.height }, deviceScaleFactor: size.scale });
      const page = await context.newPage();
      page.on('pageerror', (e) => console.error(`${scene.name}: ${e}`));
      await page.addInitScript(harness);
      await page.addInitScript(() => { window.__noLoader = true; });
      await page.goto(`http://127.0.0.1:${port}/index.html?seed=3&skip=600&quality=3&forks=0&score=${scene.level ?? 163}&palette=ink&lanes=7&${scene.query}&${o.query}`);
      await page.waitForFunction(() => window.battlebike && window.battlebike.view);
      await page.evaluate(() => document.fonts.ready);
      await page.addStyleTag({ content: '#banner { display: none !important; }' });
      await page.evaluate(() => { window.__bench.sync = () => {}; });
      await page.evaluate(() => window.__bench.step(5));
      await page.evaluate(({ stand, kind, level }) => {
        const s = window.battlebike.state;
        for (let i = s.obstacles.length - 1; i >= 0; i--) if (s.obstacles[i].wall === undefined) s.obstacles.splice(i, 1);
        const lane0 = s.lead;
        window.__mechs = [];
        const put = (id, lane, ahead) => {
          const o = { id, kind: kind ?? 'titan', row: -1, lane, d: s.dist + ahead, level: level ?? 163, size: 1, passed: false, v: 0, targetV: 0, targetLane: lane, signal: 0, think: 0 };
          s.obstacles.push(o);
          window.__mechs.push([o, ahead]);
          return o;
        };
        for (const [off, ahead, id, two] of stand) {
          const n = two === 3 ? 3 : two ? 2 : 1;
          const lane = Math.max(s.roadLeft, Math.min(s.roadRight - (n - 1), lane0 + off));
          if (n === 3) {
            const os = [0, 1, 2].map((i) => put(id + i * 100000, lane + i, ahead));
            for (const x of os) { x.trio = os.map((y) => y.id); x.trioLanes = os.map((y) => y.lane); }
          } else if (two) {
            const a = put(id, lane, ahead);
            const b = put(id + 100000, lane + 1, ahead);
            a.pair = b.id; a.pairLane = b.lane; b.pair = a.id; b.pairLane = a.lane;
          } else put(id, lane, ahead);
        }
      }, { stand: scene.stand, kind: scene.kind, level: scene.level });
      const client = await context.newCDPSession(page);
      const last = Math.max(...scene.shots);
      for (let f = 1; f <= last; f++) {
        await page.evaluate((hold) => {
          const s = window.battlebike.state;
          s.nextRowD = Math.max(s.nextRowD, s.dist + 600);
          s.nextRampD = Math.max(s.nextRampD, s.dist + 600);
          if (hold) for (const [o, ahead] of window.__mechs) o.d = s.dist + ahead;
          s.alive = true;
          window.__bench.step(1);
        }, scene.hold);
        if (scene.shots.includes(f)) {
          const shot = await client.send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: size.width, height: size.height, scale: size.scale } });
          const file = path.join(o.out, `${sizeName}-${scene.name}-f${String(f).padStart(3, '0')}.png`);
          fs.writeFileSync(file, Buffer.from(shot.data, 'base64'));
          console.log(file);
        }
      }
      await context.close();
    }
  }
  await browser.close();
  server.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
