#!/usr/bin/env node
/**
 * Frames of hyperspace (src/render/hyperspace.ts; rules `inHyperspace` in src/sim/sim.ts) in play, under the bench's
 * deterministic harness (fixed 60 Hz clock, seeded Math.random, SwiftShader), laid out as one labelled sheet per size.
 *
 *   node scripts/hyperspace-frames.cjs [--dist DIR] [--out DIR] [--only name,name] [--size desktop|phone|both] [--no-sheet]
 *
 * Every scene starts at 1,000,000,000,005 (3 · 5 · 66,666,666,667, about 188 m/s; hyperspace begins at a trillion) with `?hyperspace=near` (hyperspace 450 m on).
 * The bikes are kept from harm (whatever is about to meet one is taken off the road) except in the wipeout. Each
 * scene saves its frames when its own condition first holds, as <out>/<size>-<scene>-<n>.png, and the sheet
 * <out>/hyperspace-<size>.jpg.
 */
'use strict';
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const { build, serve, harness } = require('./bench.cjs');

const SIZES = {
  desktop: { width: 1280, height: 720, scale: 1 },
  phone: { width: 390, height: 844, scale: 2 },
};

/** shots: [label, test(info) => boolean], taken in order, each once its test first holds */
const ripple = { f0: null };
const SCENES = [
  {
    name: 'transition', group: '1 · City to strip, along the road', query: 'hyperspace=near',
    shots: [
      ['300 m before the strip: the city', (i) => i.toStart <= 330],
      ['200 m before: the towers ahead sink into the mist', (i) => i.toStart <= 200],
      ['100 m before: the road ahead falls away; the ribbon', (i) => i.toStart <= 100],
      ['at the start: the ribbon is the road', (i) => i.toStart <= 0],
      ['100 m in: the fog opens, the vortex rises', (i) => i.toStart <= -100],
      ['in the void: the critical strip', (i) => i.toStart <= -400],
    ],
  },
  {
    name: 'poles', group: '2 · The strip in play: poles, the formation dodging', query: 'hyperspace=near', steer: true,
    shots: [
      ['poles ahead in the hazard colour', (i) => i.toStart <= -500 && i.poleAhead < 80],
      ['dodging: a lane change between poles', (i) => i.toStart <= -500 && i.moving && i.poleAhead < 60],
      ['a pole passing beside the formation', (i) => i.toStart <= -500 && i.poleBeside],
    ],
  },
  {
    name: 'grow', group: '3 · A lane grows at the edge (no forks or merges in hyperspace)', query: 'hyperspace=near', steer: true,
    shots: [
      ['a lane growing ahead, the edge tapering out', (i) => i.inHyperspace && i.growAhead !== null && i.growAhead < 260 && i.growAhead > 120],
      ['the new lane opening beside the formation', (i) => i.inHyperspace && i.growAhead !== null && i.growAhead < 60],
      ['the strip one lane wider', (i) => i.inHyperspace && i.sinceGrow !== null && i.sinceGrow > 200],
    ],
  },
  {
    name: 'leave', group: '3 · A lane leaves at the edge, ending at a pole', query: 'hyperspace=near', steer: true,
    shots: [
      ['a lane ending ahead at its pole', (i) => i.inHyperspace && i.leaveAhead !== null && i.leaveAhead < 300 && i.leaveAhead > 160],
      ['the pole closing the lane, the edge tapering in', (i) => i.inHyperspace && i.leaveAhead !== null && i.leaveAhead < 90],
      ['past it: the strip one lane narrower', (i) => i.inHyperspace && i.sinceLeave !== null && i.sinceLeave > 120],
    ],
  },
  {
    // Ring rows (Ed, 2026-12-08, question 489): in hyperspace a jump ramp is a row of glowing rings round its lane.
    name: 'rings', group: '4 · A ring row in the strip (the +1, no flight; 188 m/s)', query: 'hyperspace=near&ramp=often', toRamp: true, score: 1000000000039,
    shots: [
      ['a ring row coming into view, about 600 m off', (i) => i.inHyperspace && i.ring && i.rampAhead < 600],
      ['about 300 m off', (i) => i.inHyperspace && i.ring && i.rampAhead < 300],
      ['the row ahead, 120 m to its last ring', (i) => i.inHyperspace && i.ring && i.rampAhead < 120 + 0],
      ['riding through: each ring flares', (i) => i.inHyperspace && i.ring && i.rampAhead < 40],
      ['through the last ring: +1, still on the ribbon', (i) => i.sinceRing !== null && i.sinceRing > 0.1],
    ],
  },
  {
    name: 'rings-fast', group: '4 · A ring row at top speed (9,007,199,254,740,881, about 242 m/s)', query: 'hyperspace=near&ramp=often', toRamp: true, score: 9007199254740881,
    shots: [
      ['a ring row coming into view, about 600 m off', (i) => i.inHyperspace && i.ring && i.rampAhead < 600],
      ['about 300 m off', (i) => i.inHyperspace && i.ring && i.rampAhead < 300],
      ['riding through', (i) => i.inHyperspace && i.ring && i.rampAhead < 60],
      ['through the last ring: +1', (i) => i.sinceRing !== null && i.sinceRing > 0.08],
    ],
  },
  {
    // The ripple: waves of light running along the row towards its last ring, ahead of the bikes. Frames 4 apart (1/15 s).
    name: 'ripple', group: '4 · The ripple along a ring row (frames 1/15 s apart)', query: 'hyperspace=near&ramp=often', toRamp: true, score: 1000000000039,
    shots: [0, 1, 2, 3, 4, 5].map((k) => [`+${k}/15 s`, (i) => {
      ripple.f0 ??= i.inHyperspace && i.ring && i.rampAhead < 160 ? i.f : null;
      return ripple.f0 !== null && i.f >= ripple.f0 + 4 * k;
    }]),
  },
  {
    // Each zero a gate of light (Ed, 2026-12-08, question 519): ahead, near, the flash going through, past.
    name: 'zero', group: '15 · A zero: a gate of light round the strip, flashing as the bikes go through', query: 'hyperspace=near', steer: true,
    shots: [
      ['a zero\'s gate of light ahead', (i) => i.inHyperspace && i.zeroAhead !== null && i.zeroAhead < 130 && i.zeroAhead > 90],
      ['nearing the gate', (i) => i.inHyperspace && i.zeroAhead !== null && i.zeroAhead < 30 && i.zeroAhead > 10],
      ['through it: the flash', (i) => i.inHyperspace && i.zeroAhead !== null && Math.abs(i.zeroAhead) < 4],
      ['past it', (i) => i.inHyperspace && i.zeroAhead !== null && i.zeroAhead < -50],
    ],
  },
  {
    // Ed, 2026-12-08 (build b684daf, 2⁴³): "I'm still seeing the close end of the ribbon". Forty-three 2s put the camera
    // about 45 m behind the front bikes; the strip reached 30 m behind them.
    name: 'pack', group: '17 · Behind a long pack (2⁴³, forty-three 2s): the strip reaches under and behind the camera', query: 'hyperspace=near&lanes=9', score: 8796093022208,
    shots: [
      ['the pack in the strip', (i) => i.toStart <= -400],
      ['a moment on', (i) => i.toStart <= -700],
    ],
  },
  {
    name: 'even', group: '16 · An even road: the critical line (doubled) on the lane right of the middle; ζ\'s colouring', query: 'hyperspace=near', steer: true,
    shots: [
      ['an even number of lanes', (i) => i.inHyperspace && i.roadEven],
      ['an odd number of lanes', (i) => i.inHyperspace && !i.roadEven],
    ],
  },
  {
    name: 'roll', group: '6 · A barrel roll: the strip turns over, the bikes stay in their lanes', query: 'hyperspace=near', clearAhead: true,
    shots: [
      ['seen coming, far ahead: at its full, gentle length', (i) => i.roll !== null && i.roll < -520],
      ['nearer', (i) => i.roll !== null && i.roll > -300 && i.roll < -200],
      ['the roll starts ahead', (i) => i.roll !== null && i.roll > -60 && i.roll < 0],
      ['a quarter of the way round', (i) => i.roll !== null && i.roll > 0.25],
      ['upside down', (i) => i.roll !== null && i.roll > 0.5],
      ['three quarters', (i) => i.roll !== null && i.roll > 0.75],
      ['coming out of it', (i) => i.roll !== null && i.roll > 0.95],
    ],
  },
  {
    name: 'dive', group: '7 · A dive: the strip curves downwards', query: 'hyperspace=near', clearAhead: true,
    shots: [
      ['a dive ahead', (i) => i.dive !== null && i.dive < -150],
      ['going over the edge', (i) => i.dive !== null && i.dive > -20],
      ['halfway down', (i) => i.dive !== null && i.dive > 0.5],
    ],
  },
  {
    name: 'bow', group: '7 · A U or a ^ across the strip', query: 'hyperspace=near', clearAhead: true, avoidRamps: true,
    shots: [
      // always bowed (Ed, 2026-12-07): a deep U and a deep ^ at the bikes, well inside hyperspace
      ['a U', (i) => i.toStart < -400 && i.bow > 0.032],
      ['a ^', (i) => i.toStart < -400 && i.bow < -0.016],
    ],
  },
  {
    name: 'lean', group: '7 · On the bow, poles and bikes standing to the surface (its normal)', query: 'hyperspace=near', steer: true, avoidRamps: true,
    shots: [
      ['a U: the outer poles and bikes lean in with the slope', (i) => i.toStart < -400 && i.bow > 0.02 && i.poleAhead < 260],
      ['a ^: they lean out', (i) => i.toStart < -400 && i.bow < -0.01 && i.poleAhead < 260],
    ],
  },
  {
    name: 'twist', group: '7 · The twist and the ripple', query: 'hyperspace=near',
    shots: [
      ['twisting', (i) => i.toStart <= -600],
      ['turning through space', (i) => i.toStart <= -850],
      ['further round', (i) => i.toStart <= -1100],
    ],
  },
  {
    name: 'vortex', group: '8 · The vortex, a tunnel: the prime spiral pouring past, its outer points nearest', query: 'hyperspace=near',
    shots: [
      ['at the start of hyperspace', (i) => i.toStart <= -60],
      ['the tunnel alone (the strip hidden)', (i) => i.toStart <= -300, true],
      ['in play, a moment on', (i) => i.toStart <= -310],
      ['deeper in, grown', (i) => i.toStart <= -1500],
    ],
  },
  {
    name: 'foot', group: '13 · A pole\'s foot on the ribbon, close', query: 'hyperspace=near', steer: true,
    shots: [
      ['a pole close ahead', (i) => i.toStart <= -450 && i.poleAhead > 28 && i.poleAhead < 40],
      ['another, closer', (i) => i.toStart <= -700 && i.poleAhead > 18 && i.poleAhead < 28],
    ],
  },
  {
    name: 'base', group: '14 · A pole\'s base, close: the ribbon\'s colour up to about a bike\'s height, then the hazard colour', query: 'hyperspace=near', steer: true,
    shots: [
      ['a pole two lanes or more aside, about 40 m ahead', (i) => i.toStart <= -450 && i.poleSide !== null && i.poleSide > 32 && i.poleSide < 48],
      ['another, about 25 m ahead', (i) => i.toStart <= -700 && i.poleSide !== null && i.poleSide > 20 && i.poleSide < 30],
    ],
  },
  {
    // a big fall (to 6) once well inside: the end placed about 5 s on, the city building back
    name: 'fall', group: '12 · A big fall: out of hyperspace in about 5 s (the end placed in time)', query: 'hyperspace=near', fallAt: -500, noHold: true,
    shots: [
      ['just before the fall', (i) => i.toStart <= -480 && !i.fallen],
      ['the number falls to 6: the end placed ahead', (i) => i.sinceFall !== null && i.sinceFall > 0.5],
      ['the city building back', (i) => i.sinceFall !== null && i.sinceFall > 4.5],
      ['back in the city', (i) => i.sinceFall !== null && i.sinceFall > 7.5],
    ],
  },
  {
    name: 'seen', group: '10 · Poles seen coming, just into hyperspace (188 m/s)', query: 'hyperspace=near',
    shots: [
      // (after a second or so of drawing: every pole fades in from when it is first drawn)
      ['the road ahead', (i) => i.f > 60 && i.toStart <= -450],
      ['a moment on', (i) => i.f > 90 && i.toStart <= -480],
    ],
  },
  {
    // the largest prime below 2^53, about 242 m/s: one bike, one rider (2^52 is a pack of 52, and the camera backs right off to fit it)
    name: 'seen-fast', group: '11 · Poles seen coming at top speed (9,007,199,254,740,881, about 242 m/s)', query: 'hyperspace=near', score: 9007199254740881,
    shots: [
      ['the road ahead', (i) => i.f > 60 && i.toStart <= -600],
      ['a moment on', (i) => i.f > 90 && i.toStart <= -640],
    ],
  },
  {
    // 2^52, about 238 m/s: one bike, so nothing is lost off the road
    name: 'tunnel-fast', group: '9 · The tunnel at top speed (2⁵², about 238 m/s)', query: 'hyperspace=near', score: 4503599627370496,
    shots: [
      ['at top speed', (i) => i.toStart <= -400],
      ['a moment on: the outer points sweeping past', (i) => i.toStart <= -415],
      ['the tunnel alone at top speed', (i) => i.toStart <= -700, true],
    ],
  },
  {
    name: 'wipeout', group: '5 · A wipeout: back to the city', query: 'hyperspace=near', crash: true,
    shots: [
      ['riding into a pole', (i) => i.crashIn !== null && i.crashIn < 0.25],
      // (Ed, 2026-12-08: the riders of light obliterated in a glittering flash of pure energy, no wreck)
      ['the hit: the riders of light obliterated', (i) => i.sinceCrash !== null && i.sinceCrash > 0.03],
      ['their glitter streaming on', (i) => i.sinceCrash !== null && i.sinceCrash > 0.15],
      ['the wipeout shot: the void gives way', (i) => i.sinceCrash !== null && i.sinceCrash > 0.5],
      ['the city back round the wreck', (i) => i.sinceCrash !== null && i.sinceCrash > 1.5],
      ['the new 2 rides in the city', (i) => i.landed],
    ],
  },
];
const MAX_FRAMES = 60 * 40;

function args() {
  const a = process.argv.slice(2);
  const o = { out: 'frames/hyperspace', only: null, size: 'both', sheet: true };
  for (let i = 0; i < a.length; i++) {
    const k = a[i];
    const v = () => a[++i];
    if (k === '--dist') o.dist = v();
    else if (k === '--quality') o.quality = v();
    else if (k === '--out') o.out = v();
    else if (k === '--only') o.only = v().split(',');
    else if (k === '--size') o.size = v();
    else if (k === '--no-sheet') o.sheet = false;
    else if (k === '--sheet-only') o.sheetOnly = true;
    else throw new Error(`unknown option ${k}`);
  }
  return o;
}

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');

async function sheet(browser, o, sizeName) {
  // Every frame of every scene found in the out folder, in the scenes' order (so scenes can be run a few at a time).
  const taken = [];
  for (const scene of SCENES) {
    scene.shots.forEach(([label], i) => {
      const file = path.join(o.out, `${sizeName}-${scene.name}-${i + 1}.png`);
      if (fs.existsSync(file)) taken.push({ file, label, group: scene.group });
    });
  }
  if (!taken.length) return;
  const size = SIZES[sizeName];
  const cellW = sizeName === 'desktop' ? 420 : 210;
  const cellH = Math.round((cellW * size.height) / size.width);
  const groups = [];
  for (const t of taken) {
    let g = groups.find((x) => x.name === t.group);
    if (!g) groups.push((g = { name: t.group, items: [] }));
    g.items.push({ ...t, src: path.basename(t.file) }); // by file, not inlined: the phone's frames inlined took the browser down
  }
  const cols = sizeName === 'desktop' ? 3 : 6;
  const html = `<!doctype html><meta charset="utf-8"><style>
    body { margin: 0; padding: 24px 28px 32px; background: #0b0814; color: #e8e2f0; font: 14px/1.35 system-ui, sans-serif; width: ${cols * (cellW + 14) + 40}px; }
    h1 { font-size: 22px; margin: 0 0 4px; } .sub { color: #b9b0c8; margin: 0 0 14px; }
    h2 { font-size: 16px; margin: 18px 0 8px; color: #f6d474; }
    .row { display: flex; flex-wrap: wrap; gap: 14px; }
    figure { margin: 0; width: ${cellW}px; } img { width: ${cellW}px; height: ${cellH}px; display: block; border-radius: 4px; }
    figcaption { margin-top: 5px; font-size: 12.5px; color: #d8d0e4; }
  </style>
  <h1>Night Factor — hyperspace in play (${sizeName === 'desktop' ? 'desktop 1280×720' : 'phone 390×844, upright'})</h1>
  <p class="sub">1,000,000,000,005 = 3 · 5 · 66,666,666,667 (about 188 m/s), <code>?hyperspace=near</code>. Heat surface (−log|ζ|), vortex, poles. SwiftShader frames under the bench's deterministic harness.</p>
  ${groups.map((g, n) => `<h2>${n + 1} · ${esc(g.name.replace(/^\d+ · /, ''))}</h2><div class="row">${g.items.map((it) => `<figure><img src="${it.src}"><figcaption>${esc(it.label)}</figcaption></figure>`).join('')}</div>`).join('')}`;
  const context = await browser.newContext({ viewport: { width: 800, height: 600 }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  const htmlFile = path.join(path.resolve(o.out), `hyperspace-${sizeName}.html`);
  fs.writeFileSync(htmlFile, html);
  await page.goto('file://' + htmlFile, { waitUntil: 'load' });
  const file = path.join(o.out, `hyperspace-${sizeName}.jpg`);
  await page.screenshot({ path: file, fullPage: true, type: 'jpeg', quality: 82 });
  await context.close();
  console.log(file);
}

async function main() {
  const o = args();
  const dist = path.resolve(o.dist || (o.sheetOnly ? '.' : build()));
  fs.mkdirSync(o.out, { recursive: true });
  const server = await serve(dist);
  const port = server.address().port;
  const browser = await chromium.launch({
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--disable-gpu-vsync'],
  });
  const sizes = o.size === 'both' ? ['desktop', 'phone'] : [o.size];
  for (const sizeName of sizes) {
    const size = SIZES[sizeName];
    const taken = [];
    for (const scene of SCENES) {
      if (o.sheetOnly || (o.only && !o.only.includes(scene.name))) continue;
      const context = await browser.newContext({ viewport: { width: size.width, height: size.height }, deviceScaleFactor: size.scale });
      const page = await context.newPage();
      page.on('pageerror', (e) => console.error(`${scene.name}: ${e}`));
      page.on('console', (m) => { if (m.type() === 'error') console.error(`${scene.name}: ${m.text()}`); });
      await page.addInitScript(harness);
      // (One bike on 1,000,000,007 for the ramp: nothing to leave off the road at a fork, and a jump keeps it in hyperspace.)
      await page.goto(`http://127.0.0.1:${port}/index.html?seed=3&quality=${o.quality ?? 3}&score=${scene.score || 1000000000005}&${scene.query}`);
      await page.waitForFunction(() => !!window.__bench);
      for (let i = 0; i < 3000; i++) {
        const done = await page.evaluate(() => {
          window.__bench.sync = () => {};
          const bb = window.battlebike;
          if (bb && bb.view && !(window.nfLoad && window.nfLoad.showing())) return true;
          // (the warm-up can step the game a while: nothing is hit before the scene starts)
          const s = bb && bb.state;
          if (s) {
            const lanes = s.factors.flatMap((_, k) => [s.leadX + s.facing * k, s.lead + s.facing * k]);
            s.obstacles = s.obstacles.filter((o) => o.d - s.dist > 12 || o.d - s.dist < -3 || !lanes.some((l) => Math.abs(l - o.lane) < 1.6));
          }
          window.__bench.step(1);
          // (and the number held, as the tests do: these scenes are about the look)
          if (s) {
            window.__hold ??= { score: s.score, factors: JSON.stringify(s.factors) };
            if (s.alive && s.score !== window.__hold.score) { s.score = window.__hold.score; s.factors = JSON.parse(window.__hold.factors); }
          }
          return false;
        });
        if (done) break;
        if (i < 20) await new Promise((r) => setTimeout(r, 100));
      }
      await page.evaluate((clear) => { window.__bench.frame = 0; window.__clearAhead = clear; document.getElementById('banner')?.classList.remove('show'); }, !!scene.clearAhead);
      const client = await context.newCDPSession(page);
      let shot = 0;
      for (let f = 1; f <= MAX_FRAMES && shot < scene.shots.length; f++) {
        const info = await page.evaluate(({ crash, toRamp, avoidRamps, steer, noHold, fallAt, f }) => {
          const bb = window.battlebike;
          const s = bb.state;
          const w = (window.__strip ??= { crashAt: null, crashD: null, forkD: null, landed: false });
          // where the bikes are drawn and the lanes they are moving into (the rules count both)
          const lanes = s.factors.flatMap((_, k) => [s.leadX + s.facing * k, s.lead + s.facing * k]);
          if (window.__clearAhead) s.obstacles = s.obstacles.filter((o) => o.kind !== 'pole');
          if (!crash || s.dist < s.hyperspace[0]?.from + 300) {
            s.obstacles = s.obstacles.filter((o) => o.d - s.dist > 12 || o.d - s.dist < -3 || !lanes.some((l) => Math.abs(l - o.lane) < 1.6));
          }
          // In the wipeout, steer into the nearest pole ahead.
          let target = null;
          // In the ramp scene, steer the lead bike onto the next ramp's lane.
          const next = s.ramps.find((r) => r.d > s.dist + 20);
          // (Before hyperspace it steers clear of ramps instead: after a jump no ramp is placed until the number changes.)
          const inside = s.hyperspace[0] && s.dist > s.hyperspace[0].from - 100;
          const onIt = next && Math.abs(next.lane - s.lead) < 0.5 + s.factors.length;
          if (toRamp && next && next.d - s.dist < 400) {
            if (inside) target = next.lane > s.lead ? 'ArrowRight' : next.lane < s.lead ? 'ArrowLeft' : null;
            else if (onIt) target = s.lead > s.roadLeft + 1 ? 'ArrowLeft' : 'ArrowRight';
          }
          // Steering round ramps altogether (a jump would hide what the scene is for).
          if (avoidRamps && next && next.d - s.dist < 400 && onIt) target = s.lead > s.roadLeft + 1 ? 'ArrowLeft' : 'ArrowRight';
          // Dodging (the poles scene): if a pole stands in the formation's lanes within 200 m, steer for the nearest lanes
          // that are clear that far (the scattered poles always leave a corridor as wide as the formation).
          if (steer && s.alive) {
            const n = s.factors.length;
            const clear = (lead) => {
              for (let k = 0; k < n; k++) {
                const l = lead + s.facing * k;
                if (l < s.roadLeft || l > s.roadRight) return false;
                if (s.obstacles.some((o) => o.kind === 'pole' && Math.round(o.lane) === l && o.d > s.dist - 2 && o.d < s.dist + 200)) return false;
              }
              return true;
            };
            if (!clear(s.lead)) {
              for (const dl of [-1, 1, -2, 2, -3, 3, -4, 4]) if (clear(s.lead + dl)) { target = dl < 0 ? 'ArrowLeft' : 'ArrowRight'; break; }
            }
          }
          if (crash && s.alive && s.dist > (s.hyperspace[0]?.from ?? Infinity) + 300) {
            const p = s.obstacles.filter((o) => o.kind === 'pole' && o.d - s.dist > 20).sort((a, b) => a.d - b.d)[0];
            if (p) target = p.lane > s.lead ? 'ArrowRight' : p.lane < s.lead ? 'ArrowLeft' : null;
          }
          // The fall scene: once that far into hyperspace, the number drops to 6 (a hit on a big bike, say).
          if (fallAt !== null && w.fallT === undefined && s.hyperspace[0] && s.dist - s.hyperspace[0].from >= -fallAt) {
            s.score = 6; s.factors = [{ p: 2, e: 1 }, { p: 3, e: 1 }]; w.fallT = s.time;
          }
          const evs = window.__bench.step(1) || [];
          // (through a ring row: a bike now carries the number it gave, on the ribbon)
          if (w.ringAt === undefined && s.factors.some((b) => b.jumpedFrom !== undefined) && s.ramps.some((r) => r.passed && r.ring)) w.ringAt = s.time;
          // The number held (not in the wipeout, nor once a jump has changed it on purpose): these scenes are about the look.
          if (!crash && !toRamp && !noHold && window.__hold && s.alive && s.score < window.__hold.score) { s.score = window.__hold.score; s.factors = JSON.parse(window.__hold.factors); }
          const strip = s.hyperspace[0];
          if (!s.alive && w.crashAt === null) { w.crashAt = s.time; w.crashD = s.dist; }
          if (w.crashAt !== null && s.alive && s.leap === 0 && s.respawns > 0) w.landed = true;
          if (s.fork) w.forkD = s.fork.d;
          // the next edge change ahead (a lane growing or leaving), and the last one passed
          let growAhead = null, leaveAhead = null;
          for (let k = 1; k < s.road.length; k++) {
            const a = s.road[k - 1], b = s.road[k];
            if (b.d <= s.dist) continue;
            const dw = (b.right - b.left) - (a.right - a.left);
            if (dw > 0 && growAhead === null) growAhead = b.d - s.dist;
            if (dw < 0 && leaveAhead === null) leaveAhead = b.d - s.dist;
          }
          if (growAhead !== null && growAhead < 8) w.growD = s.dist;
          if (leaveAhead !== null && leaveAhead < 8) w.leaveD = s.dist;
          const poles = s.obstacles.filter((o) => o.kind === 'pole');
          const ahead = poles.filter((o) => o.d > s.dist).map((o) => o.d - s.dist);
          const ramp = s.ramps.find((r) => r.d > s.dist);
          const roll = (bb.view.hyperspace.rolls || [])[0];
          const dv = (bb.view.hyperspace.dives || [])[0];
          return {
            toStart: strip ? strip.from - s.dist : Infinity,
            inHyperspace: !!strip && s.dist >= strip.from + 100 && s.dist < strip.to,
            poleAhead: ahead.length ? Math.min(...ahead) : Infinity,
            poleSide: (() => { const q = poles.filter((o) => o.d > s.dist && lanes.every((l) => Math.abs(l - o.lane) >= 2)).map((o) => o.d - s.dist); return q.length ? Math.min(...q) : null; })(),
            zeroAhead: (() => { const u = bb.view.hyperspace.mat.uniforms; let best = null; for (let k = 0; k < u.uZeroN.value; k++) { const z = u.uZeros.value[k]; if (z > -60 && (best === null || Math.abs(z) < Math.abs(best) || (best < -55 && z > best))) best = z; } return best; })(),
            roadEven: (s.roadRight - s.roadLeft + 1) % 2 === 0,
            poleBeside: poles.some((o) => Math.abs(o.d - s.dist) < 6 && !lanes.some((l) => Math.abs(l - o.lane) < 0.6)),
            moving: Math.abs(s.lead - s.leadX) > 0.2,
            forkAhead: s.fork ? s.fork.d - s.dist : null,
            growAhead, leaveAhead,
            sinceGrow: w.growD !== undefined ? s.dist - w.growD : null,
            sinceLeave: w.leaveD !== undefined ? s.dist - w.leaveD : null,
            sinceFork: !s.fork && w.forkD !== null ? s.dist - w.forkD : null,
            rampAhead: ramp ? ramp.d - s.dist : null,
            ring: !!(ramp && ramp.ring),
            sinceRing: w.ringAt !== undefined ? s.time - w.ringAt : null,
            inAir: s.factors.some((b) => b.air > 0.2 && b.air < 0.9) && s.leap === 0,
            crashIn: crash && s.alive ? (ahead.length ? Math.min(...ahead) / s.speed : null) : null,
            sinceCrash: w.crashAt !== null ? s.time - w.crashAt : null,
            landed: w.landed,
            target,
            roll: roll ? (s.dist < roll.d ? s.dist - roll.d : (s.dist - roll.d) / roll.length) : null,
            dive: dv ? (s.dist < dv.d ? s.dist - dv.d : (s.dist - dv.d) / dv.length) : null,
            bow: bb.view.hyperspace.bowAt(60),
            fallen: w.fallT !== undefined, sinceFall: w.fallT !== undefined ? s.time - w.fallT : null,
            score: s.score, speed: s.speed, f,
          };
        }, { crash: !!scene.crash, toRamp: !!scene.toRamp, avoidRamps: !!scene.avoidRamps, steer: !!scene.steer, noHold: !!scene.noHold, fallAt: scene.fallAt ?? null, f });
        if (f % 100 === 0) console.log(scene.name, f, JSON.stringify({ toStart: Math.round(info.toStart), poleAhead: Math.round(info.poleAhead), score: info.score }));
        if (info.target && f % (scene.steer ? 12 : 8) === 0) await page.keyboard.press(info.target);
        const [label, test, alone] = scene.shots[shot];
        if (test(info)) {
          await page.evaluate((alone) => {
            document.getElementById('banner')?.classList.remove('show');
            const v = window.battlebike.view;
            const scene = v.sceneForChecks;
            if (alone) {
              window.__hidden = scene.children.filter((c) => c.visible && c !== v.hyperspace.group);
              for (const c of window.__hidden) c.visible = false;
              // (The strip shows its own ribbons and poles each frame: their materials are hidden instead.)
              window.__hiddenStrip = v.hyperspace.group.children.filter((c) => c.material && c.name !== 'vortex').map((c) => c.material);
              for (const m of window.__hiddenStrip) m.visible = false;
              document.getElementById('hud').style.visibility = 'hidden';
              window.__bench.step(1);
            }
          }, !!alone);
          const png = await client.send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: size.width, height: size.height, scale: size.scale } });
          const file = path.join(o.out, `${sizeName}-${scene.name}-${shot + 1}.png`);
          fs.writeFileSync(file, Buffer.from(png.data, 'base64'));
          taken.push({ file, label, group: scene.group });
          if (alone) await page.evaluate(() => {
            for (const c of window.__hidden) c.visible = true;
            for (const m of window.__hiddenStrip) m.visible = true;
            document.getElementById('hud').style.visibility = '';
          });
          console.log(file, JSON.stringify({ f, score: info.score, speed: +info.speed.toFixed(1) }));
          shot++;
        }
      }
      if (shot < scene.shots.length) console.error(`${sizeName} ${scene.name}: only ${shot} of ${scene.shots.length} shots (next: ${scene.shots[shot][0]})`);
      await context.close();
    }
    if (o.sheet) await sheet(browser, o, sizeName);
  }
  await browser.close();
  server.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
