#!/usr/bin/env node
/**
 * Frames of mechs and tanks fighting each other as the riders pass (Ed, 2026-12-10: "have ones that are fighting each
 * other while you drive past them"; src/render/duels.ts), from the riders' camera, under the bench's deterministic
 * harness (a fixed 60 Hz clock, seeded Math.random, SwiftShader). Like mech-frames.cjs it clears the road and stands
 * the machines on it, with `?duel=often` so every pair that can fight does; `hold` keeps them the same distance ahead
 * (a strip of the fight's beat at one framing), without it the riders ride up to them and past (the approach strip).
 *
 *   node scripts/duel-frames.cjs [--dist DIR] [--out DIR] [--only name,name] [--size desktop|phone|both] [--query "duel=0"] [--shots 60,62,64] [--events]
 *
 * `--events` logs every fight event (duels.ts FightEvent) with the frame it came on, to find a shot's and a hit's frames.
 *
 * A machine stands as [lane offset from the lead bike, metres ahead, obstacle id]; each scene has its number and the
 * obstacles' kind. The ids pick a live mech or a sound tank (see the scene's comment). The numbers over them are hidden
 * in these frames, so the fights show.
 */
'use strict';
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const { build, serve, harness } = require('./bench.cjs');

const SIZES = { desktop: { width: 1280, height: 720, scale: 1 }, phone: { width: 390, height: 844, scale: 2 } };
const EVERY = (n, step, from = 0) => Array.from({ length: n }, (_, i) => from + (i + 1) * step);

const SCENES = [
  // Two pairs of titans (163): a Longbow-or-Hailstorm gunner facing away and a brawler facing you, two lanes apart in
  // one row on the right; and a gunner facing you with a brawler facing away 12 m beyond it, a lane over, on the left. Held 36 to 52 m ahead, off to either side.
  { name: 'mechs-held', level: 163, kind: 'titan', hold: true, shots: EVERY(16, 10), stand: [[1, 36, 60000], [3, 36, 60036], [-3, 40, 60013], [-2, 52, 60024]] },
  // The same riding up from 150 m and past.
  { name: 'mechs-pass', level: 163, kind: 'titan', hold: false, shots: EVERY(24, 8, 40), stand: [[1, 150, 60000], [3, 150, 60036], [-3, 158, 60013], [-2, 170, 60024]] },
  // Tanks (79): a land fortress facing away shelling one facing you 20 m beyond it a lane over; a heavy tank facing
  // away shelling a light mech facing you up the road from it. Held, then riding past.
  { name: 'tanks-held', level: 79, kind: 'industry', hold: true, shots: EVERY(16, 10), stand: [[-2, 36, 60019], [-3, 56, 60025], [2, 62, 60013], [1, 46, 60078]] },
  // A lone gunner on the road (163) and the opponent the roadside gives it (roadside.ts FOES), riding up from 260 m and past.
  { name: 'beside-pass', level: 163, kind: 'titan', hold: false, shots: EVERY(30, 8, 20), stand: [[-2, 260, 60000]] },
  { name: 'tanks-pass', level: 79, kind: 'industry', hold: false, shots: EVERY(24, 8, 40), stand: [[-2, 150, 60019], [-3, 170, 60025], [2, 176, 60013], [1, 160, 60078]] },
  // Crossfire (Ed, 2026-12-13): two war machines' tanks (113) two rows apart, lanes apart, turrets toward each other (the
  // nearer's built up the road, the farther's down it), trading shots on their long beat; the duels off, so only the
  // crossfire. Held 50 and 150 m ahead, then riding up from 220 m and past.
  { name: 'cross-held', level: 113, kind: 'war', hold: true, query: 'duel=0&crossfire=often', shots: EVERY(40, 15), stand: [[-1, 50, 60024], [1, 150, 60041]] },
  { name: 'cross-pass', level: 113, kind: 'war', hold: false, query: 'duel=0&crossfire=often', shots: EVERY(30, 8, 20), stand: [[-1, 220, 60024], [1, 320, 60041]] },
  // Crossfire across the roadside: road tanks (113) held 120 and 200 m ahead while roadside scenes made batteries of
  // gunners (every scene's place taken) come by them.
  // Two gunner mechs fighting across the road (roadside pairs only, every scene's place taken), ridden up to: a mech
  // shooting and a mech hit (the fights made pronounced, 2026-12-14, question 644: `--query "fights=0"` for before).
  { name: 'mech-pair', level: 163, kind: 'titan', hold: false, query: 'duel=often&crossfire=often&roadside=often&roadscene=pair', shots: EVERY(30, 20), stand: [] },
  // Tanks parked beside the road (roadside scenes of tanks only) trading shots with a road tank, ridden up to (2026-12-15).
  { name: 'tank-roadside', level: 113, kind: 'war', hold: false, query: 'duel=0&crossfire=often&roadside=often&roadscene=tanks', shots: EVERY(30, 20), stand: [[-1, 400, 60024]] },
  { name: 'cross-beside', level: 113, kind: 'war', hold: true, query: 'duel=0&crossfire=often&roadside=often&roadscene=battery', shots: EVERY(40, 20, 200), stand: [[-1, 120, 60024], [1, 200, 60117]] },
];
function args() {
  const a = process.argv.slice(2);
  const o = { out: 'frames/duels', only: null, size: 'desktop', query: '' };
  for (let i = 0; i < a.length; i++) {
    const k = a[i];
    const v = () => a[++i];
    if (k === '--dist') o.dist = v();
    else if (k === '--out') o.out = v();
    else if (k === '--only') o.only = v().split(',');
    else if (k === '--size') o.size = v();
    else if (k === '--query') o.query = v();
    else if (k === '--shots') o.shots = v().split(',').map(Number);
    else if (k === '--events') o.events = true;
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
      await page.goto(`http://127.0.0.1:${port}/index.html?seed=3&skip=600&quality=3&forks=0&score=${scene.level}&palette=ink&lanes=7&${o.query.includes('duel=') || scene.query ? '' : 'duel=often&'}${scene.query ? `${scene.query}&` : ''}${o.query}`);
      await page.waitForFunction(() => window.battlebike && window.battlebike.view);
      await page.evaluate(() => document.fonts.ready);
      await page.addStyleTag({ content: '#banner { display: none !important; }' });
      await page.evaluate(() => { window.__bench.sync = () => {}; });
      await page.evaluate(() => window.__bench.step(5));
      await page.evaluate(({ stand, level, kind }) => {
        const s = window.battlebike.state;
        for (let i = s.obstacles.length - 1; i >= 0; i--) if (s.obstacles[i].wall === undefined) s.obstacles.splice(i, 1);
        const lane0 = s.lead;
        window.__mechs = [];
        const put = (id, lane, ahead) => {
          const o = { id, kind, row: -1, lane, d: s.dist + ahead, level, size: 1, passed: false, v: 0, targetV: 0, targetLane: lane, signal: 0, think: 0 };
          s.obstacles.push(o);
          window.__mechs.push([o, ahead]);
          return o;
        };
        for (const [off, ahead, id] of stand) {
          const lane = Math.max(s.roadLeft, Math.min(s.roadRight, lane0 + off));
          put(id, lane, ahead);
        }
      }, { stand: scene.stand, level: scene.level, kind: scene.kind });
      // Every fight event (FightEvent), logged with the frame it came on: to find the frames of a shot and its hit.
      await page.evaluate(() => {
        const v = window.battlebike.view;
        const was = v.onFight;
        window.__ev = [];
        v.onFight = (e) => {
          window.__ev.push(`${e.type}(${e.machine},${Math.round(e.ahead)}m)`);
          if (was) was(e);
        };
      });
      const client = await context.newCDPSession(page);
      const shots = o.shots || scene.shots;
      const last = Math.max(...shots);
      for (let f = 1; f <= last; f++) {
        await page.evaluate(([hold, draw]) => {
          const s = window.battlebike.state;
          // (drawn only on the steps shot, as scripts/scene.cjs: everything else still updates every step)
          window.battlebike.view.drawFrames = draw;
          s.nextRowD = Math.max(s.nextRowD, s.dist + 600);
          s.nextRampD = Math.max(s.nextRampD, s.dist + 600);
          if (hold) for (const [o, ahead] of window.__mechs) o.d = s.dist + ahead;
          // The numbers hidden, so the fights show (frames only).
          for (const v of window.battlebike.view.obstacles.live.values()) v.label.visible = false;
          s.alive = true;
          window.__bench.step(1);
        }, [scene.hold, shots.includes(f)]);
        const ev = await page.evaluate(() => window.__ev.splice(0));
        if (o.events && ev.length) console.log(`f${f}: ${ev.join(' ')}`);
        if (shots.includes(f)) {
          const shot = await client.send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: size.width, height: size.height, scale: size.scale } });
          const file = path.join(o.out, `${sizeName}-${scene.name}-f${String(f).padStart(3, '0')}.png`);
          fs.writeFileSync(file, Buffer.from(shot.data, 'base64'));
          console.log(file);
        }
      }
      // Which pairs fought (the duel table's rows in use), for the log.
      console.log(scene.name, JSON.stringify(await page.evaluate(() => { const d = window.battlebike.view.obstacles.duels; return { pairs: d.fighting, rows: d.table.n.value, foes: [...window.battlebike.view.roadside.foes.keys()] }; })));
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
