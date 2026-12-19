/**
 * Face gear in the garage, for review: garage.html?faces shows bare-headed riders close up, each from
 * the front and from three-quarters, with what they wear; garage.html?faces=helmets the newer helmets.
 * &from=40 starts at another seed, &palette= picks the palette (glows are in its accent or the rider's
 * prime colour), &far shows the heads as they are made in play (at most four materials a head).
 */
import * as THREE from 'three';
import type { Bike } from './render/bike';
import { bikeForPrime } from './render/bikeBuild';
import { faceGearFor } from './render/faceGear';
import { helmetFor } from './render/helmets';
import { chance, makeRng } from './sim/rng';
import { nthPrime } from './sim/primes';

/** Whether a head seed gives a bare head (the first draw of its random numbers, as in `setHead`). */
const bare = (seed: number) => chance(makeRng(seed), 0.45);

export function facesSheet(renderer: THREE.WebGLRenderer, scene: THREE.Scene, params: URLSearchParams): void {
  const PER_ROW = Number(params.get('cols')) || 4;
  const ROWS = Number(params.get('rows')) || 4;
  const helmets = params.get('faces') === 'helmets';
  const close = !params.has('far');
  const seeds: number[] = [];
  for (let seed = Number(params.get('from')) || 1; seeds.length < PER_ROW * ROWS; seed++) {
    if (helmets ? !bare(seed) && helmetFor(seed) : bare(seed)) seeds.push(seed);
  }
  const bikes: Bike[] = seeds.map((seed, i) => {
    const bike = bikeForPrime(nthPrime(i % 12));
    bike.setHead(seed, close);
    bike.group.position.set(i * 6, 0, 0);
    scene.add(bike.group);
    return bike;
  });
  const cam = new THREE.PerspectiveCamera(26, 1, 0.05, 30);
  const captions = seeds.map((seed) => {
    const g = faceGearFor(seed);
    const h = helmetFor(seed);
    const c = document.createElement('div');
    const words = helmets && h ? `${h.kind} ${'abc'[h.variant]}` : g.full ? `full mask, ${g.filters} filter${g.filters > 1 ? 's' : ''}` : `${g.eyes} + ${g.mouth}${g.mouth === 'respirator' ? ` (${g.filters})` : ''}`;
    c.textContent = `#${seed} ${words}${!helmets && g.cracked ? ', cracked' : ''}${!helmets && g.taped ? ', taped' : ''}`;
    c.style.cssText = 'position:fixed;font:11px system-ui,sans-serif;color:#ddd;text-align:center;pointer-events:none;text-shadow:0 1px 2px #000';
    document.body.appendChild(c);
    return c;
  });
  document.querySelector('p')!.textContent = `${helmets ? 'Helmets' : 'Face gear'}: from the front and from three-quarters${close ? '' : ', as made in play'}`;
  const at = new THREE.Vector3();
  const fwd = new THREE.Vector3();
  const up = new THREE.Vector3();
  const draw = () => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    renderer.setSize(w, h, false);
    renderer.setScissorTest(true);
    const top = 28;
    const cw = w / (PER_ROW * 2);
    const ch = (h - top) / ROWS;
    cam.aspect = cw / (ch - 16);
    cam.updateProjectionMatrix();
    scene.updateMatrixWorld(true);
    bikes.forEach((bike, i) => {
      const a = bike.faceAnchor;
      a.getWorldPosition(at);
      fwd.set(1, 0, 0).applyQuaternion(a.getWorldQuaternion(new THREE.Quaternion()));
      up.set(0, 1, 0);
      fwd.y = 0;
      fwd.normalize();
      const row = Math.floor(i / PER_ROW);
      for (const [k, turn] of [[0, 0], [1, Math.PI / 4]] as const) {
        const dir = fwd.clone().applyAxisAngle(up, turn);
        cam.position.copy(at).addScaledVector(dir, 1.25).addScaledVector(up, 0.08);
        cam.lookAt(at.x, at.y + 0.02, at.z);
        const col = (i % PER_ROW) * 2 + k;
        const vy = h - top - (row + 1) * ch + 16;
        renderer.setViewport(col * cw, vy, cw, ch - 16);
        renderer.setScissor(col * cw, vy, cw, ch - 16);
        renderer.render(scene, cam);
      }
      const c = captions[i];
      c.style.left = `${(i % PER_ROW) * 2 * cw}px`;
      c.style.width = `${cw * 2}px`;
      c.style.top = `${top + (row + 1) * ch - 15}px`;
    });
    renderer.setScissorTest(false);
    renderer.setViewport(0, 0, w, h);
  };
  renderer.setAnimationLoop(draw);
}
