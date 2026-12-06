import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  buildFaceGear, EYE_Y, EYE_Z, faceGearFor, gearCovers, HEAD_RADIUS, HEAD_STRETCH, MOUTH_HALF_WIDTH, MOUTH_Y,
} from '../src/render/faceGear';
import { chance, makeRng } from '../src/sim/rng';

// Bare heads: no eyes or mouths to be seen (Ed, 2026-12-06). The bike decides a head is bare from the
// first draw of its seed's random numbers (`setHead` in bike.ts), and every bare head is given
// `faceGearFor(seed)`.
const isBare = (seed: number) => chance(makeRng(seed), 0.45);
const SEEDS = 3000;

describe('face gear', () => {
  it('gives every bare head something over the eyes and something over the mouth', () => {
    let bare = 0;
    for (let seed = 0; seed < SEEDS; seed++) {
      if (!isBare(seed)) continue;
      bare++;
      const covers = gearCovers(faceGearFor(seed));
      expect(covers, `seed ${seed}`).toEqual({ eyes: true, mouth: true });
    }
    expect(bare).toBeGreaterThan(SEEDS * 0.35);
  });

  it('varies: every eye piece and mouth piece turns up, and the full mask', () => {
    const eyes = new Set<string>();
    const mouths = new Set<string>();
    let full = 0;
    for (let seed = 0; seed < SEEDS; seed++) {
      const g = faceGearFor(seed);
      if (g.eyes) eyes.add(g.eyes);
      if (g.mouth) mouths.add(g.mouth);
      if (g.full) full++;
    }
    expect([...eyes].sort()).toEqual(['aviator', 'moto', 'round', 'visor', 'welding', 'wrap']);
    expect([...mouths].sort()).toEqual(['bandana', 'beard', 'collar', 'gaiter', 'longbeard', 'plate', 'respirator']);
    expect(full).toBeGreaterThan(SEEDS * 0.05);
  });

  it('is the same for the same seed and uses no shared random numbers', () => {
    const mats = { shades: new THREE.MeshBasicMaterial(), kit: new THREE.MeshBasicMaterial(), hair: new THREE.MeshBasicMaterial(), glow: new THREE.MeshBasicMaterial() };
    const before = Math.random;
    let calls = 0;
    Math.random = () => {
      calls++;
      return before();
    };
    try {
      for (let seed = 0; seed < 200; seed++) expect(faceGearFor(seed)).toEqual(faceGearFor(seed));
      for (let seed = 0; seed < 40; seed++) buildFaceGear(faceGearFor(seed), mats, (x) => x);
    } finally {
      Math.random = before;
    }
    expect(calls).toBe(0);
  });

  // The real test: build the gear on the skin ball and look at the eyes and the mouth from in front,
  // from three-quarters either side, from above and from below. The first thing each line of sight
  // meets must be gear, never skin.
  it('hides the eyes and the mouth from the front and from three-quarters, for every bare seed', { timeout: 60000 }, () => {
    const side = THREE.DoubleSide;
    const skin = new THREE.MeshBasicMaterial({ side });
    const mats = {
      shades: new THREE.MeshBasicMaterial({ side }),
      kit: new THREE.MeshBasicMaterial({ side }),
      hair: new THREE.MeshBasicMaterial({ side }),
      glow: new THREE.MeshBasicMaterial({ side }),
    };
    const [a, b, c] = HEAD_STRETCH.map((s) => s * HEAD_RADIUS);
    const surf = (y: number, z: number) => a * Math.sqrt(1 - (y / b) ** 2 - (z / c) ** 2);
    // Points just inside the skin where the eyes and mouth would be.
    const targets: [string, THREE.Vector3][] = [];
    for (const s of [-1, 1]) {
      for (const [dy, dz] of [[0, 0], [0.012, 0.012], [-0.012, -0.012], [0, 0.02], [0, -0.02]]) {
        targets.push([`eye ${s} ${dy} ${dz}`, new THREE.Vector3(surf(EYE_Y + dy, s * EYE_Z + dz) - 0.003, EYE_Y + dy, s * EYE_Z + dz)]);
      }
    }
    for (const z of [-MOUTH_HALF_WIDTH, 0, MOUTH_HALF_WIDTH]) {
      for (const dy of [-0.012, 0, 0.012]) targets.push([`mouth ${z} ${dy}`, new THREE.Vector3(surf(MOUTH_Y + dy, z) - 0.003, MOUTH_Y + dy, z)]);
    }
    const views = [
      new THREE.Vector3(1, 0, 0), new THREE.Vector3(1, 0, 1), new THREE.Vector3(1, 0, -1),
      new THREE.Vector3(1, 0.5, 0), new THREE.Vector3(1, -0.4, 0), new THREE.Vector3(1, 0.3, 0.8), new THREE.Vector3(1, 0.3, -0.8),
    ].map((d) => d.normalize());
    const ray = new THREE.Raycaster();
    let checked = 0;
    for (let seed = 0; seed < 600; seed++) {
      if (!isBare(seed)) continue;
      const g = faceGearFor(seed);
      const head = new THREE.Group();
      const face = new THREE.Mesh(new THREE.SphereGeometry(HEAD_RADIUS, 24, 18), skin);
      face.scale.set(...HEAD_STRETCH);
      head.add(face);
      head.add(buildFaceGear(g, mats, (x) => x));
      head.updateMatrixWorld(true);
      for (const [name, target] of targets) {
        for (const view of views) {
          // A target on the far side of the face from this view is hidden by the head itself.
          if (target.z * view.z < -0.0001 && Math.abs(view.z) > 0.5 && Math.abs(target.z) > 0.03) continue;
          const from = target.clone().addScaledVector(view, 2);
          ray.set(from, view.clone().negate());
          const hit = ray.intersectObject(head, true)[0];
          expect(hit, `seed ${seed} (${JSON.stringify(g)}): ${name} seen from ${view.toArray()}`).toBeDefined();
          expect(hit.object === face ? 'skin' : 'gear', `seed ${seed} (${g.eyes ?? 'full'}/${g.mouth ?? 'full'}): ${name} seen from ${view.toArray().map((x) => x.toFixed(2))}`).toBe('gear');
          checked++;
        }
      }
    }
    expect(checked).toBeGreaterThan(10000);
  });
});
