#!/usr/bin/env node
/**
 * Frames for the solid big machines, the titans' arches and the huge band's vehicles (Ed, 2026-12-08,
 * questions 490 and 491), under the deterministic harness of bench.cjs (a fixed 60 Hz clock, seeded
 * Math.random, SwiftShader), from the riding camera.
 *
 *   node scripts/solid-frames.cjs [--dist DIR] [--out DIR] [--ids FILE] [--only name,name] [--size desktop|phone|both]
 *
 * `--ids` is a JSON map from a catalogue variant's id to an obstacle id that wears it (build 0), so a
 * scene can stand a chosen model: `IDS_OUT=ids.json npx vitest run scripts/solidFrameIds.test.ts` writes one.
 * A staged thing stands as { off: lane offset from the lead bike, ahead: metres, level, kind, model:
 * a variant id from the map, more: the primes of its other columns, arch: true for an arch titan }.
 */
'use strict';
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const { build, serve, harness } = require('./bench.cjs');

const SIZES = { desktop: { width: 1280, height: 720, scale: 1 }, phone: { width: 390, height: 844, scale: 2 } };

const SCENES = [
  // Riding up behind the machines that showed daylight between their legs or under their bodies.
  { name: 'gap-industry', query: 'score=97&palette=ink', shots: [50, 70, 82], stand: [
    { off: 1, ahead: 72, level: 97, kind: 'industry', model: 'light-mech' },
    { off: -1, ahead: 88, level: 89, kind: 'industry', model: 'heavy-tank' },
    { off: 2, ahead: 100, level: 83, kind: 'industry', model: 'land-fortress' },
    { off: -2, ahead: 120, level: 79, kind: 'industry', model: 'light-mech' },
  ] },
  // The old huge ladder's pieces brought back (Ed, 2026-12-12, question 609): the crane and the rocket among the industry
  // machines, the tall billboard among the tiny things.
  { name: 'ladder-returns', query: 'score=97&palette=ink', shots: [30, 55, 75], stand: [
    { off: -1, ahead: 80, level: 2, kind: 'cone', model: 'billboard' },
    { off: 1, ahead: 95, level: 79, kind: 'industry', model: 'ladder-crane' },
    { off: -2, ahead: 125, level: 89, kind: 'industry', model: 'ladder-rocket' },
  ] },
  // 67 to 97 since Ed, 2026-12-09 ("remove the industrial machinery, replace with smaller mechs / bigger tanks"): every
  // one-lane and two-lane piece of the class.
  { name: 'industry-mechs-tanks', query: 'score=97&palette=ink&lanes=7', shots: [20, 50, 70], stand: [
    { off: 0, ahead: 80, level: 97, kind: 'industry', model: 'light-mech' },
    { off: -3, ahead: 95, level: 89, kind: 'industry', model: 'heavy-tank' },
    { off: 2, ahead: 105, level: 83, kind: 'industry', model: 'land-fortress' },
    { off: -2, ahead: 135, level: 79, kind: 'industry', model: 'light-mech-striding', more: [83] },
    { off: 1, ahead: 150, level: 71, kind: 'industry', model: 'fortress-two', more: [73] },
  ] },
  { name: 'gap-war', query: 'score=139&palette=steel', shots: [50, 70, 84], stand: [
    { off: 1, ahead: 76, level: 127, kind: 'war', model: 'line-mech' },
    { off: -1, ahead: 92, level: 113, kind: 'war', model: 'line-mech' },
    { off: 1, ahead: 112, level: 131, kind: 'war', model: 'super-tank', more: [137] },
    { off: -3, ahead: 124, level: 107, kind: 'war', model: 'artillery', more: [109] },
  ] },
  { name: 'gap-titan', query: 'score=200&palette=dusk&lanes=7', shots: [50, 70, 86], stand: [
    { off: 1, ahead: 80, level: 163, kind: 'titan', model: 'war-mech' },
    { off: -3, ahead: 104, level: 149, kind: 'titan', model: 'landship', more: [151, 157] },
    { off: 0, ahead: 128, level: 167, kind: 'titan', model: 'mobile-factory', more: [173, 179] },
  ] },
  { name: 'gap-heavy', query: 'score=61&palette=jade', shots: [50, 70, 82], stand: [
    { off: 1, ahead: 70, level: 53, kind: 'heavy', model: 'old-tanker' },
    { off: 1, ahead: 100, level: 47, kind: 'heavy', model: 'tank', more: [53] },
    { off: -2, ahead: 104, level: 59, kind: 'heavy', model: 'apc', more: [61] },
    { off: -1, ahead: 132, level: 47, kind: 'heavy', model: 'scout-heavy' },
  ] },
  // A titan's arch over the lead bike's lane, ridden through.
  { name: 'arch-ride', query: 'score=193&palette=ink&lanes=7', shots: [20, 44, 62, 70], stand: [
    { off: -1, ahead: 72, level: 157, kind: 'titan', model: 'gatehouse-crawler', more: [163, 167], arch: true },
  ] },
  { name: 'arch-ride-steel', query: 'score=193&palette=steel&lanes=7', shots: [20, 44, 62, 70], stand: [
    { off: -1, ahead: 72, level: 173, kind: 'titan', model: 'bridge-layer', more: [179, 181], arch: true },
  ] },
  { name: 'arch-ride-jade', query: 'score=193&palette=jade&lanes=7', shots: [20, 44, 62, 70], stand: [
    { off: -1, ahead: 72, level: 191, kind: 'titan', model: 'straddle-crane', more: [193, 197], arch: true },
  ] },
  // An arch beside a solid three-lane titan, as Ed would meet them: which is the way through?
  { name: 'arch-and-solid', query: 'score=193&palette=dusk&lanes=9', shots: [20, 40], stand: [
    { off: -4, ahead: 90, level: 149, kind: 'titan', model: 'landship', more: [151, 157] },
    { off: -1, ahead: 90, level: 163, kind: 'titan', model: 'gatehouse-crawler', more: [167, 173], arch: true },
    { off: 2, ahead: 90, level: 179, kind: 'titan', model: 'crawler-transporter', more: [181, 191] },
  ] },
  // The huge band's colossi standing in the road (each id picked for its model), grown for their numbers.
  { name: 'colossi-1e6', query: 'score=1000003&palette=steel&lanes=7', shots: [30, 60], stand: [
    { off: -2, ahead: 100, level: 999983, kind: 'colossus', model: 'c1:launch-crawler' },
    { off: 1, ahead: 118, level: 999979, kind: 'colossus', model: 'c1:heavy-tank' },
    { off: -3, ahead: 150, level: 999961, kind: 'colossus', model: 'c2:military-transporter', more: [999959] },
    { off: 2, ahead: 160, level: 999953, kind: 'colossus', model: 'c1:siege-tower' },
    { off: 0, ahead: 190, level: 999931, kind: 'colossus', model: 'c1:radar-crawler' },
  ] },
  { name: 'colossi-1e4', query: 'score=10007&palette=ink&lanes=7', shots: [30, 60], stand: [
    { off: -2, ahead: 100, level: 9973, kind: 'colossus', model: 'c1:light-mech' },
    { off: 1, ahead: 118, level: 9967, kind: 'colossus', model: 'c1:war-mech' },
    { off: -3, ahead: 150, level: 9949, kind: 'colossus', model: 'c2:super-tank', more: [9941] },
    { off: 2, ahead: 160, level: 9931, kind: 'colossus', model: 'c1:heavy-tank' },
    { off: 0, ahead: 190, level: 9929, kind: 'colossus', model: 'c1:walker' },
  ] },
  // As it comes at high numbers: the huge band's mix (hits shrugged off so the run keeps its number).
  { name: 'mix-1e4', query: 'score=10007&palette=ink', natural: true, shots: [240, 420, 600], stand: [] },
  { name: 'mix-1e6', query: 'score=1000003&palette=steel', natural: true, shots: [240, 420, 600], stand: [] },
  { name: 'mix-1e9', query: 'score=999999937&palette=dusk', natural: true, shots: [240, 420, 600], stand: [] },
];

function args() {
  const a = process.argv.slice(2);
  const o = { out: 'solid-out', only: null, size: 'both', ids: null };
  for (let i = 0; i < a.length; i++) {
    const k = a[i];
    const v = () => a[++i];
    if (k === '--dist') o.dist = v();
    else if (k === '--out') o.out = v();
    else if (k === '--ids') o.ids = v();
    else if (k === '--only') o.only = v().split(',');
    else if (k === '--size') o.size = v();
    else throw new Error(`unknown option ${k}`);
  }
  return o;
}

async function main() {
  const o = args();
  const ids = o.ids ? JSON.parse(fs.readFileSync(o.ids, 'utf8')) : {};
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
      if (scene.stand.some((t) => t.model && !(t.model in ids))) {
        console.log(`${scene.name}: skipped (no id for ${scene.stand.filter((t) => !(t.model in ids)).map((t) => t.model)})`);
        continue;
      }
      const context = await browser.newContext({ viewport: { width: size.width, height: size.height }, deviceScaleFactor: size.scale });
      const page = await context.newPage();
      page.on('pageerror', (e) => console.error(`${scene.name}: ${e}`));
      await page.addInitScript(harness);
      await page.addInitScript(() => { window.__noLoader = true; });
      await page.goto(`http://127.0.0.1:${port}/index.html?seed=3&skip=600&quality=3&forks=0&${scene.query}`);
      await page.waitForFunction(() => window.battlebike && window.battlebike.view);
      await page.evaluate(() => document.fonts.ready);
      await page.addStyleTag({ content: '#banner { display: none !important; }' });
      await page.evaluate(() => { window.__bench.sync = () => {}; });
      await page.evaluate(() => window.__bench.step(5));
      if (!scene.natural) await page.evaluate(({ stand, ids }) => {
        const s = window.battlebike.state;
        for (let i = s.obstacles.length - 1; i >= 0; i--) if (s.obstacles[i].wall === undefined) s.obstacles.splice(i, 1);
        const lane0 = s.lead;
        const put = (id, lane, ahead, level, kind) => {
          const o = { id, kind, row: -1, lane, d: s.dist + ahead, level, size: 1, passed: false, v: 0, targetV: 0, targetLane: lane, signal: 0, think: 0 };
          s.obstacles.push(o);
          return o;
        };
        for (const t of stand) {
          const more = t.more ?? [];
          const lane = Math.max(s.roadLeft, Math.min(s.roadRight - more.length, lane0 + t.off));
          const first = put(ids[t.model], lane, t.ahead, t.level, t.kind);
          const cols = [first, ...more.map((p, i) => put(s.nextId++ + 100000, lane + 1 + i, t.ahead, p, t.kind))];
          if (cols.length === 2) {
            const [a, b] = cols;
            a.pair = b.id; a.pairLane = b.lane; b.pair = a.id; b.pairLane = a.lane;
          } else if (cols.length === 3) {
            for (const c of cols) { c.trio = cols.map((x) => x.id); c.trioLanes = cols.map((x) => x.lane); }
            if (t.arch) {
              // The middle lane is the passage: open in the rules, so it is not an obstacle at all.
              const mid = cols[1];
              s.obstacles.splice(s.obstacles.indexOf(mid), 1);
              for (const c of [cols[0], cols[2]]) c.arch = true;
            }
          }
        }
      }, { stand: scene.stand, ids });
      const client = await context.newCDPSession(page);
      const last = Math.max(...scene.shots);
      for (let f = 1; f <= last; f++) {
        await page.evaluate((natural) => {
          const s = window.battlebike.state;
          if (natural) {
            window.__keep ??= { score: s.score, factors: JSON.stringify(s.factors), lead: s.lead };
            if (s.score !== window.__keep.score) {
              s.score = window.__keep.score;
              s.factors = JSON.parse(window.__keep.factors);
            }
          } else {
            s.nextRowD = Math.max(s.nextRowD, s.dist + 600);
            s.nextRampD = Math.max(s.nextRampD, s.dist + 600);
          }
          s.alive = true;
          window.__bench.step(1);
        }, !!scene.natural);
        if (scene.shots.includes(f)) {
          const shot = await client.send('Page.captureScreenshot', { format: 'jpeg', quality: 80, clip: { x: 0, y: 0, width: size.width, height: size.height, scale: size.scale } });
          const file = path.join(o.out, `${sizeName}-${scene.name}-f${f}.jpg`);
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
