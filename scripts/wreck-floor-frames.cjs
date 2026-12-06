#!/usr/bin/env node
/**
 * Does a wreck ever sink into the road? (Ed, 2026-12-06: "wipeout bike clips into the floor".)
 * Under the bench's deterministic harness: ride until the scene's condition holds (on the flat, on a
 * ramp between levels, up on a deck, on a bend, with a whole formation or a pack), stand an obstacle
 * the formation cannot break in every lane it covers, and after the crash measure, every frame, each
 * wreck's lowest drawn point (every vertex of every visible mesh, as placed) against the road's height
 * at the wreck. Frames of the side shot are saved on the way.
 *
 *   node scripts/wreck-floor-frames.cjs [--dist DIR] [--out DIR] [--only name,name] [--size desktop|phone]
 *
 * Saves <out>/<size>-<scene>-f<frame>.png (and in the summary where the first wreck is on each, 0..1 across
 * and down, for close-ups) and prints, per scene, the deepest any wreck went below the
 * road (negative: under it) and on which frame.
 */
'use strict';
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const { build, serve, harness, ready } = require('./bench.cjs');

const SIZES = {
  desktop: { width: 1280, height: 720, scale: 1 },
  phone: { width: 390, height: 844, scale: 2 },
};

/** `when`: what to wait for before the crash (checked every frame, up to `wait` frames). */
// The skips are where seed 3 has the road so (found by running the rules alone): 2646 m just before a
// ramp up a level, 2926 m up on a deck 18 m high, 3300 m where the road's bend is near its strongest.
const SCENES = [
  { name: 'flat', query: 'skip=800', when: 'flat' },
  { name: 'slope', query: 'skip=2646', when: 'slope' },
  { name: 'deck', query: 'skip=2926', when: 'deck' },
  { name: 'bend', query: 'skip=3300', when: 'bend' },
  { name: 'formation', query: 'skip=800&score=30', when: 'flat' },
  { name: 'pack', query: 'skip=800&score=8', when: 'flat' },
  { name: 'drop', query: 'skip=800&drop=near', when: 'drop', wait: 3000 },
];

function args() {
  const a = process.argv.slice(2);
  const o = { out: 'wreck-out', only: null, size: 'desktop' };
  for (let i = 0; i < a.length; i++) {
    const k = a[i];
    const v = () => a[++i];
    if (k === '--dist') o.dist = v();
    else if (k === '--out') o.out = v();
    else if (k === '--only') o.only = v().split(',');
    else if (k === '--size') o.size = v();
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
  const browser = await chromium.launch({
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--disable-gpu-vsync'],
  });
  const size = SIZES[o.size];
  const summary = [];
  for (const scene of SCENES) {
    if (o.only && !o.only.includes(scene.name)) continue;
    const context = await browser.newContext({ viewport: { width: size.width, height: size.height }, deviceScaleFactor: size.scale });
    const page = await context.newPage();
    page.on('pageerror', (e) => console.error(`${scene.name}: ${e}`));
    await page.addInitScript(harness);
    await page.goto(`http://127.0.0.1:${port}/index.html?seed=3&quality=3&${scene.query}`);
    await ready(page);
    await page.evaluate(() => { window.__bench.sync = () => {}; });
    // Ride until the condition holds, many frames per call; nothing is drawn worth keeping yet.
    const found = await page.evaluate(({ when, wait }) => {
      const bb = window.battlebike;
      const v = bb.view;
      for (let f = 0; f < wait; f++) {
        const s = bb.state;
        for (let i = s.obstacles.length - 1; i >= 0; i--) if (!s.obstacles[i].scene) s.obstacles.splice(i, 1);
        s.nextRowD = s.dist + 600;
        s.nextRampD = Math.max(s.nextRampD, s.dist + 600);
        window.__bench.step(1);
        if (f < 30) continue;
        const ahead = (d) => v.lift(s.dist + d);
        const slope = (ahead(18) - ahead(10)) / 8;
        const ok = when === 'flat' ? Math.abs(slope) < 0.002
          : when === 'slope' ? Math.abs(slope) > 0.04
          : when === 'deck' ? v.elevation > 17 && Math.abs(slope) < 0.002
          : when === 'bend' ? Math.abs(Math.sin(s.dist / 410) * 0.55 + Math.sin(s.dist / 173 + 1.3) * 0.3 + Math.sin(s.dist / 97 + 4.1) * 0.15) > 0.85
          : when === 'drop' ? v.drops && v.drops.size > 0 && ahead(14) < -1
          : true;
        if (ok) return { frame: f, dist: s.dist, elevation: v.elevation, slope };
      }
      return null;
    }, { when: scene.when, wait: scene.wait ?? 600 });
    if (!found) {
      console.log(`${scene.name}: condition never held`);
      summary.push({ scene: scene.name, found: false });
      await context.close();
      continue;
    }
    const client = await context.newCDPSession(page);
    let worst = { depth: Infinity, frame: -1 };
    const depths = [];
    const ats = {};
    for (let f = 0; f <= 150; f++) {
      const row = await page.evaluate((crash) => {
        const bb = window.battlebike;
        const s = bb.state;
        const v = bb.view;
        for (let i = s.obstacles.length - 1; i >= 0; i--) if (!s.obstacles[i].scene) s.obstacles.splice(i, 1);
        s.nextRowD = s.dist + 600;
        s.nextRampD = Math.max(s.nextRampD, s.dist + 600);
        if (crash) {
          const kinds = { 3: 'tyres', 5: 'barrel', 7: 'barrier', 11: 'skip', 13: 'car' };
          const top = Math.max(...s.factors.map((b) => b.p));
          const level = [3, 5, 7, 11, 13].find((p) => p > top);
          s.factors.forEach((_, i) => {
            const lane = s.lead + s.facing * i;
            s.obstacles.push({
              id: 900000 + s.nextId++, kind: kinds[level], row: -1, lane, d: s.dist + 14, level, size: 0.8,
              passed: false, v: 0, targetV: 0, targetLane: lane, signal: 0, think: 0, scene: true,
            });
          });
        }
        window.__bench.step(1);
        // Every vertex of every visible mesh of every wreck, as drawn, against the road at the wreck.
        const out = [];
        const p = new (v.camera.position.constructor)();
        for (const w of v.wrecks.live) {
          w.holder.updateMatrixWorld(true);
          let low = Infinity;
          // The distance the frame was drawn at (between two steps of the rules, not the rules' own).
          const drawn = w.d + w.holder.position.z;
          w.holder.traverseVisible((m) => {
            const pos = m.isMesh && m.geometry && m.geometry.attributes.position;
            if (!pos) return;
            for (let i = 0; i < pos.count; i++) {
              p.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld);
              // the road's height where this point is, along the road (z = -(d - dist))
              const road = v.lift(drawn - p.z);
              if (p.y - road < low) low = p.y - road;
            }
          });
          out.push(+low.toFixed(3));
        }
        // Where the first wreck is on the screen, for a close-up crop.
        let at = null;
        if (v.wrecks.live.length) {
          const c = v.wrecks.live[0].holder.getWorldPosition(p).project(v.camera);
          if (Math.abs(c.x) < 1 && Math.abs(c.y) < 1 && c.z < 1) at = [(c.x + 1) / 2, (1 - c.y) / 2];
        }
        return { alive: s.alive, wrecks: out, at };
      }, f === 0);
      const low = Math.min(...row.wrecks, Infinity);
      depths.push(low === Infinity ? null : +low.toFixed(3));
      if (low < worst.depth) worst = { depth: +low.toFixed(3), frame: f };
      if (f >= 6 && f % 8 === 0 && f <= 120) {
        const shot = await client.send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: size.width, height: size.height, scale: size.scale } });
        fs.writeFileSync(path.join(o.out, `${o.size}-${scene.name}-f${f}.png`), Buffer.from(shot.data, 'base64'));
        ats[f] = row.at;
      }
    }
    const line = { scene: scene.name, at: found, worst, depths, screen: ats };
    summary.push(line);
    console.log(`${scene.name}: crash at dist ${found.dist.toFixed(0)} (elevation ${found.elevation.toFixed(1)}, slope ${found.slope.toFixed(3)}); deepest ${worst.depth} m on frame ${worst.frame}`);
    await context.close();
  }
  fs.writeFileSync(path.join(o.out, `${o.size}-summary.json`), JSON.stringify(summary, null, 1));
  await browser.close();
  server.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
