#!/usr/bin/env node
/**
 * Close-ups of the pause screen's riders (src/render/riderBody.ts), under the bench's deterministic harness:
 * after the ride-in has settled, the pause screen's camera is moved in on one rider at a time, from the front
 * three-quarters and from the side, and the frame saved. Run it on two builds to compare them.
 *
 *   node scripts/pause-rider-closeups.cjs [--dist DIR] [--out DIR] [--tag before|after] [--only p30,...]
 */
'use strict';
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const { build, serve, harness, ready } = require('./bench.cjs');

// Which rider in each formation (0 is the leader, who raises a fist).
const SHOTS = [
  { name: 'p30', query: 'score=30&palette=ink', rider: 0 },
  { name: 'p77', query: 'score=77&palette=jade', rider: 1 },
  { name: 'light', query: 'score=1000000007&palette=ink', rider: 0 },
  { name: 'p360', query: 'score=360&palette=ink', rider: 3 },
];
const VIEWS = [
  { name: 'front34', yaw: 0.6, dist: 2.6, rise: 0.25 },
  { name: 'side', yaw: Math.PI / 2, dist: 2.8, rise: 0.15 },
  { name: 'close', yaw: 0.45, dist: 1.7, rise: 0.15 },
  // the legs, low and from the side the knee faces
  { name: 'legs', yaw: 0.95, dist: 1.5, rise: 0.25, legs: true },
];

function args() {
  const a = process.argv.slice(2);
  const o = { out: 'closeups', tag: 'after', only: null };
  for (let i = 0; i < a.length; i++) {
    const k = a[i];
    const v = () => a[++i];
    if (k === '--dist') o.dist = v();
    else if (k === '--out') o.out = v();
    else if (k === '--tag') o.tag = v();
    else if (k === '--only') o.only = v().split(',');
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
  for (const shot of SHOTS) {
    if (o.only && !o.only.includes(shot.name)) continue;
    const context = await browser.newContext({ viewport: { width: 900, height: 900 }, deviceScaleFactor: 1 });
    const page = await context.newPage();
    page.on('pageerror', (e) => console.error(`${shot.name}: ${e}`));
    await page.addInitScript(harness);
    await page.addInitScript(() => { window.__noLoader = true; });
    await page.goto(`http://127.0.0.1:${port}/index.html?seed=3&skip=800&quality=3&${shot.query}`);
    await ready(page);
    await page.evaluate(() => { window.__bench.sync = () => {}; });
    const clear = () => page.evaluate(() => {
      const s = window.battlebike.state;
      s.obstacles.length = 0;
      s.nextRowD = s.dist + 600;
      s.nextForkD = Math.max(s.nextForkD, s.dist + 600);
      s.nextRampD = Math.max(s.nextRampD, s.dist + 600);
      window.__bench.step(1);
    });
    for (let f = 0; f < 60; f++) await clear();
    await page.keyboard.press('Escape');
    for (let f = 0; f < 2000; f++) {
      await page.evaluate(() => window.__bench.step(1));
      const st = await page.evaluate(() => window.battlebike.pauseScene.rideState);
      if (st.ready && st.riding > 7) break;
    }
    for (const view of VIEWS) {
      await page.evaluate(({ rider, view }) => {
        const ps = window.battlebike.pauseScene;
        const p = ps.posed[rider] || ps.posed[0];
        const g = p.bike.group;
        // (three.js's own classes, from objects that are made of them)
        const THREE = { Vector3: g.position.constructor, Quaternion: g.quaternion.constructor };
        g.updateMatrixWorld(true);
        const head = p.bike.faceAnchor.getWorldPosition(new THREE.Vector3());
        const scale = p.bike.spec.scale || 1;
        let target = head.clone().add(new THREE.Vector3(0, -0.42 * scale, 0));
        if (view.legs) {
          // between the hip and the boot of the leg nearer the camera's side
          let hip = null, boot = null;
          g.traverse((o) => {
            if (o.userData.bone === 'legR') {
              hip = o.getWorldPosition(new THREE.Vector3());
              for (const c of o.children) if (c.isMesh && c.geometry.attributes.position.count > 500) boot = c.getWorldPosition(new THREE.Vector3()).clone();
              if (o.children.length) {
                const last = o.children[o.children.length - 1];
                last.geometry.computeBoundingBox();
                boot = last.geometry.boundingBox.getCenter(new THREE.Vector3()).applyMatrix4(last.matrixWorld);
              }
            }
          });
          if (hip && boot) target = hip.clone().lerp(boot, 0.45);
        }
        // the bike's forward (−z in its own space), turned by the view's yaw
        const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(g.getWorldQuaternion(new THREE.Quaternion()));
        fwd.y = 0;
        fwd.normalize().applyAxisAngle(new THREE.Vector3(0, 1, 0), view.yaw);
        const cam = ps.camera;
        cam.fov = 34;
        cam.position.copy(target).addScaledVector(fwd, view.dist * scale).add(new THREE.Vector3(0, view.rise * scale, 0));
        cam.lookAt(target);
        cam.updateProjectionMatrix();
        ps.fog.near = 50;
        ps.fog.far = 90;
      }, { rider: shot.rider, view });
      await page.evaluate(() => window.__bench.step(1));
      await page.evaluate(() => window.__bench.step(1));
      const file = path.join(o.out, `${o.tag}-${shot.name}-r${shot.rider}-${view.name}.jpg`);
      await page.screenshot({ path: file, type: 'jpeg', quality: 88 });
      console.log(file);
    }
    await context.close();
  }
  await browser.close();
  server.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
