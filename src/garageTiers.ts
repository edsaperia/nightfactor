/**
 * The bike ladder in the garage, for review: garage.html?tiers shows every class of machine
 * (`bikeLadder.ts`), one row each, two of its primes (the first of the class and one high in it), each
 * from behind (as you see your own bikes) and from three-quarters in front. &palette= picks the palette,
 * &enemy draws them as enemy riders, &close dresses the heads as the pause screen does.
 *
 * garage.html?tiers&measure builds each class's bikes many times and prints the build time (median
 * and worst, ms) and the draw calls and triangles of one bike alone, as JSON in the page (and in
 * `window.__tiers`), for the PR.
 */
import * as THREE from 'three';
import { generateBike, type Bike } from './render/bike';
import { bikeForPrime } from './render/bikeBuild';
import { eraForTier, LADDER } from './render/bikeLadder';
import { livePrime, primeTier } from './render/colors';
import { nextPrime, prevPrime } from './sim/primes';

/** Two primes for each class: its first, and one high up its band (a twentieth of the way below the next class). */
export function tierPrimes(): { name: string; primes: [number, number] }[] {
  return LADDER.map((c, i) => {
    const next = LADDER[i + 1]?.from ?? 9_007_199_254_740_881;
    const first = c.from === 2 ? 2 : nextPrime(c.from - 1);
    const high = prevPrime(Math.floor(Math.exp(Math.log(c.from) + 0.85 * (Math.log(next) - Math.log(c.from)))));
    return { name: c.name, primes: [first, Math.max(first, high)] as [number, number] };
  });
}

/** (Each prime in the era the old ladder gave it, so this page shows the ladder as it was; garage.html?eras shows every size in every era.) */
function build(prime: number, enemy: boolean): Bike {
  const era = eraForTier(primeTier(prime));
  if (!enemy) return bikeForPrime(prime, era);
  const bike = generateBike(prime, { tier: primeTier(prime), era, neonColor: livePrime(prime).baseColor.getHex(), hostile: true });
  bike.setJacket(String(prime), livePrime(prime).baseColor);
  return bike;
}

export function tiersSheet(renderer: THREE.WebGLRenderer, scene: THREE.Scene, params: URLSearchParams): void {
  const rows = tierPrimes();
  const enemy = params.has('enemy');
  if (params.has('measure')) return measure(renderer, scene, rows);
  const bikes: { bike: Bike; row: number; col: number }[] = [];
  rows.forEach((r, row) => r.primes.forEach((prime, k) => {
    const bike = build(prime, enemy);
    if (params.has('close')) bike.setHead(prime * 7919, true);
    bike.group.position.set(k * 40, 0, row * 40);
    scene.add(bike.group);
    bikes.push({ bike, row, col: k });
  }));
  document.querySelector('p')!.textContent = `Bike ladder${enemy ? ' (enemy riders)' : ''}: each class, from behind and from three-quarters`;
  const cam = new THREE.PerspectiveCamera(30, 1, 0.1, 60);
  const caption = rows.map((r) => {
    const c = document.createElement('div');
    c.textContent = `${r.name}: ${r.primes[0].toLocaleString('en-GB')} and ${r.primes[1].toLocaleString('en-GB')}`;
    c.style.cssText = 'position:fixed;font:12px system-ui,sans-serif;color:#ddd;pointer-events:none;text-shadow:0 1px 2px #000';
    document.body.appendChild(c);
    return c;
  });
  const draw = () => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    renderer.setSize(w, h, false);
    renderer.setScissorTest(true);
    const top = 26;
    const cw = w / 4;
    const ch = (h - top) / rows.length;
    cam.aspect = cw / ch;
    cam.updateProjectionMatrix();
    bikes.forEach(({ bike, row, col }) => {
      const at = bike.group.position;
      for (const [k, turn] of [[0, 0], [1, Math.PI * 0.78]] as const) {
        const dist = 6.2;
        cam.position.set(at.x + Math.sin(turn) * dist, 1.9, at.z + Math.cos(turn) * dist);
        cam.lookAt(at.x, 0.85, at.z);
        const c = col * 2 + k;
        const vy = h - top - (row + 1) * ch;
        renderer.setViewport(c * cw, vy, cw, ch);
        renderer.setScissor(c * cw, vy, cw, ch);
        renderer.render(scene, cam);
      }
    });
    rows.forEach((_, row) => {
      caption[row].style.left = '8px';
      caption[row].style.top = `${top + row * ch + 4}px`;
    });
    renderer.setScissorTest(false);
    renderer.setViewport(0, 0, w, h);
  };
  renderer.setAnimationLoop(draw);
}

/** Build times and draw calls per class. */
function measure(renderer: THREE.WebGLRenderer, scene: THREE.Scene, rows: ReturnType<typeof tierPrimes>): void {
  const cam = new THREE.PerspectiveCamera(30, 1, 0.1, 60);
  cam.position.set(0, 1.9, 6.2);
  cam.lookAt(0, 0.85, 0);
  renderer.setSize(400, 300, false);
  const out: Record<string, unknown>[] = [];
  // Warm up: shaders, textures, the jacket font.
  for (const r of rows) for (const p of r.primes) {
    const b = bikeForPrime(p, eraForTier(primeTier(p)));
    scene.add(b.group);
    renderer.render(scene, cam);
    scene.remove(b.group);
    b.dispose();
  }
  const N = 24;
  for (const r of rows) {
    const times: number[] = [];
    let calls = 0;
    let tris = 0;
    let parts = 0;
    for (let i = 0; i < N; i++) {
      // A different prime of the class each time (each a new seed), from its first upward.
      let p = r.primes[0];
      for (let k = 0; k < i; k++) p = nextPrime(p + Math.max(1, Math.floor(p * 0.003)));
      const t0 = performance.now();
      const b = bikeForPrime(p, eraForTier(primeTier(p)));
      times.push(performance.now() - t0);
      if (i === 0) b.group.traverse((o) => { if ((o as THREE.Mesh).isMesh) parts++; });
      if (i < 6) {
        scene.add(b.group);
        renderer.info.reset();
        renderer.info.autoReset = false;
        renderer.render(scene, cam);
        calls = Math.max(calls, renderer.info.render.calls);
        tris = Math.max(tris, renderer.info.render.triangles);
        renderer.info.autoReset = true;
        scene.remove(b.group);
      }
      b.dispose();
    }
    times.sort((a, b) => a - b);
    out.push({ class: r.name, from: r.primes[0], medianMs: +times[N >> 1].toFixed(2), worstMs: +times[N - 1].toFixed(2), drawCalls: calls, triangles: tris, meshes: parts });
  }
  (window as unknown as { __tiers: unknown }).__tiers = out;
  const pre = document.createElement('pre');
  pre.style.cssText = 'position:fixed;left:10px;top:30px;font:12px monospace;color:#cfe';
  pre.textContent = JSON.stringify(out, null, 1);
  document.body.appendChild(pre);
}
