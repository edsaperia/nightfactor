/**
 * Bikes in two dimensions, in the garage (Ed, 2026-12-08, question 496: "smashing power is the size of the
 * bike, and speed is how futuristic it is"): garage.html?eras shows every size in every era, one row per era
 * (from the whole number) and one column per prime (its size family and size), all from the same distance
 * so the sizes compare. `&side` from the side, `&front` from three-quarters in front, `&enemy` as enemy
 * riders, `&palette=` another palette, `&primes=2,997` other columns. `&pose=up` poses every rider (`up` sitting
 * up, `tuck`, `fist`, `pipe`, `sway`, `twist`, `fly` the superman, `heels` the heel clicker, `hands` the no-hander;
 * see POSES), and `&close` moves the camera in on each rider: to see the hands on the grips.
 *
 * garage.html?eras&measure builds each era's bikes (each family, and the bike the old ladder gave that era)
 * and prints the build time, draw calls and triangles of one bike alone, as JSON in the page (and in
 * `window.__eras`), for the PR.
 */
import * as THREE from 'three';
import { generateBike, type Bike, type RiderPose } from './render/bike';
import { bikeForPrime } from './render/bikeBuild';
import { ERAS, eraForTier, type Era } from './render/bikeLadder';
import { livePrime, primeTier } from './render/colors';
import { figureGlitter, figureTilt } from './render/lightFigure';

const REST: RiderPose = { lean: 0, sway: 0, twist: 0, head: 0, tilt: 0, nod: 0, fist: 0, pipe: 0 };
/** `&pose=`: the riders' poses as play gives them (view.ts, nextPose and the tricks), the biggest of each. */
const POSES: Record<string, Partial<RiderPose>> = {
  rest: {},
  up: { lean: 0.26, nod: -0.12 },
  tuck: { lean: -0.24, nod: 0.18 },
  fist: { lean: 0.16, fist: 1 },
  pipe: { lean: 0.08, sway: 0.1, head: 0.35, pipe: 1 },
  sway: { lean: 0.06, sway: 0.12, twist: 0.07 },
  twist: { twist: 0.12, sway: -0.08 },
  fly: { fly: 1 },
  heels: { heels: 1 },
  hands: { hands: 1 },
};

/** The columns: a prime of each size family, then titans growing on past 997. */
export const ERA_PRIMES = [2, 7, 17, 29, 97, 997, 999_983, 1_000_000_000_039];

function build(prime: number, era: Era, enemy: boolean): Bike {
  if (!enemy) return bikeForPrime(prime, era);
  const bike = generateBike(prime, { tier: primeTier(prime), era, neonColor: livePrime(prime).baseColor.getHex(), hostile: true });
  bike.setJacket(String(prime), livePrime(prime).baseColor);
  return bike;
}

export function erasSheet(renderer: THREE.WebGLRenderer, scene: THREE.Scene, params: URLSearchParams): void {
  if (params.has('measure')) {
    void measure(renderer, scene);
    return;
  }
  const primes = params.get('primes')?.split(',').map(Number).filter((p) => p >= 2) ?? ERA_PRIMES;
  const all: Era[] = [...ERAS.map((e) => e.era), 'figure'];
  const eras = params.get('only')?.split(',').filter((e) => all.includes(e as Era)) as Era[] | undefined ?? all;
  const enemy = params.has('enemy');
  const bikes: { bike: Bike; row: number; col: number }[] = [];
  eras.forEach((era, row) => primes.forEach((prime, col) => {
    const bike = build(prime, era, enemy);
    bike.setHead(prime * 7919 + row);
    // Hyperspace's figures leaning as at ten billion, where it begins, or at the number given (&n=).
    bike.setTilt?.(figureTilt(Number(params.get('n')) || 1e10));
    bike.setGlitter?.(figureGlitter(Number(params.get('n')) || 1e10));
    const pose = POSES[params.get('pose') ?? ''];
    if (pose) bike.setPose({ ...REST, ...pose });
    bike.group.position.set(col * 200, 0, row * 200);
    scene.add(bike.group);
    bikes.push({ bike, row, col });
  }));
  const view = params.has('side') ? Math.PI / 2 : params.has('front') ? Math.PI * 0.78 : Math.PI * 0.16;
  document.querySelector('p')!.textContent = `Sizes × eras${enemy ? ' (enemy riders)' : ''}: the prime sets the size, the number the era`;
  const cam = new THREE.PerspectiveCamera(28, 1, 0.1, 80);
  const label = (text: string, css: string) => {
    const c = document.createElement('div');
    c.textContent = text;
    c.style.cssText = `position:fixed;font:12px system-ui,sans-serif;color:#ddd;pointer-events:none;text-shadow:0 1px 2px #000;${css}`;
    document.body.appendChild(c);
    return c;
  };
  const rowLabels = eras.map((era) => label(ERAS.find((e) => e.era === era)?.name ?? 'hyperspace: figures of light', ''));
  const colLabels = primes.map((p) => label(p.toLocaleString('en-GB'), 'text-align:center'));
  let last = performance.now();
  const draw = () => {
    // (the jackets' clock: an overloaded number steps through its pages, glitching)
    const now = performance.now();
    for (const { bike } of bikes) bike.tick?.(Math.min(0.1, (now - last) / 1000));
    last = now;
    const w = window.innerWidth;
    const h = window.innerHeight;
    renderer.setSize(w, h, false);
    renderer.setScissorTest(true);
    const top = 44;
    const left = 0;
    const cw = (w - left) / primes.length;
    const ch = (h - top) / eras.length;
    cam.aspect = cw / ch;
    cam.updateProjectionMatrix();
    for (const { bike, row, col } of bikes) {
      const at = bike.group.position;
      // The same distance for every cell, so a 2 looks as small beside a titan as it is.
      // (or, &close, near each rider, framed on its shoulders and hands)
      const close = params.has('close');
      const dist = close ? Math.max(2.4, bike.height * 1.9) : 11.5;
      const lookY = close ? bike.height * 0.72 : 1.1;
      cam.position.set(at.x + Math.sin(view) * dist, close ? lookY + dist * 0.25 : 2.6, at.z + Math.cos(view) * dist);
      cam.lookAt(at.x, lookY, at.z);
      const vy = h - top - (row + 1) * ch;
      renderer.setViewport(left + col * cw, vy, cw, ch);
      renderer.setScissor(left + col * cw, vy, cw, ch);
      renderer.render(scene, cam);
    }
    rowLabels.forEach((c, row) => {
      c.style.left = '6px';
      c.style.top = `${top + row * ch + 4}px`;
    });
    colLabels.forEach((c, col) => {
      c.style.left = `${left + col * cw}px`;
      c.style.width = `${cw}px`;
      c.style.top = '26px';
    });
    renderer.setScissorTest(false);
    renderer.setViewport(0, 0, w, h);
  };
  renderer.setAnimationLoop(draw);
}

/** Per era: each family's bike (and the one the old ladder drew for that era), its build time, draw calls and triangles. */
async function measure(renderer: THREE.WebGLRenderer, scene: THREE.Scene): Promise<void> {
  /** a breath between eras, so the page loads and stays responsive */
  const breathe = () => new Promise((resolve) => setTimeout(resolve, 0));
  await breathe();
  const cam = new THREE.PerspectiveCamera(30, 1, 0.1, 80);
  cam.position.set(0, 2.6, 11.5);
  cam.lookAt(0, 1.1, 0);
  renderer.setSize(400, 300, false);
  /** the old ladder's first prime of each new class (its bike then was titan-sized; the old ladder's, not the eras' thresholds) */
  const OLD: Record<Era, number> = { today: 41, exo: 1009, hover: 100_003, phase: 10_000_019, light: 1_000_000_007, star: 1_000_000_000_039, figure: 1_000_000_007 };
  const one = (prime: number, era: Era) => {
    const t0 = performance.now();
    const b = bikeForPrime(prime, era);
    const ms = performance.now() - t0;
    // One head for all (heads differ by thousands of triangles; the machines are what is compared).
    b.setHead(7);
    scene.add(b.group);
    renderer.info.reset();
    renderer.info.autoReset = false;
    renderer.render(scene, cam);
    const r = { ms, calls: renderer.info.render.calls, tris: renderer.info.render.triangles };
    renderer.info.autoReset = true;
    scene.remove(b.group);
    b.dispose();
    return r;
  };
  // Warm up: shaders, textures, the jacket font.
  for (const era of [...ERAS.map((e) => e.era), 'figure'] as Era[]) {
    for (const p of ERA_PRIMES) one(p, era);
    await breathe();
  }
  const programs = renderer.info.programs?.length ?? 0;
  const out: Record<string, unknown>[] = [];
  for (const era of [...ERAS.map((e) => e.era), 'figure'] as Era[]) {
    const old = one(OLD[era], eraForTier(primeTier(OLD[era])));
    const row: Record<string, unknown> = { era, oldLadder: { prime: OLD[era], calls: old.calls, tris: old.tris } };
    for (const p of ERA_PRIMES) {
      const runs = [0, 1, 2, 3, 4].map(() => one(p, era));
      runs.sort((a, b) => a.ms - b.ms);
      row[String(p)] = { ms: +runs[2].ms.toFixed(2), calls: runs[0].calls, tris: runs[0].tris };
    }
    out.push(row);
    await breathe();
  }
  const result = { programs, programsAfter: renderer.info.programs?.length ?? 0, eras: out };
  (window as unknown as { __eras: unknown }).__eras = result;
  const pre = document.createElement('pre');
  pre.style.cssText = 'position:fixed;left:10px;top:30px;font:11px monospace;color:#cfe';
  pre.textContent = JSON.stringify(result, null, 1);
  document.body.appendChild(pre);
}
