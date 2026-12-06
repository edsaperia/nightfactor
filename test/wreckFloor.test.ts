import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import type { Bike } from '../src/render/bike';
import type { Bursts } from '../src/render/bursts';
import { Wrecks } from '../src/render/wrecks';

/**
 * "Wipeout bike clips into the floor" (Ed, 2026-12-06). A wreck goes over, rolls and slides to a stop;
 * no part of it may ever be drawn below the road under it, on the flat or on a ramp between levels.
 */

/** A stand-in bike: a block 0.7 m wide, 1.5 m tall (rider included) and 2 m long, standing on y = 0. */
function boxBike(): Bike {
  const group = new THREE.Group();
  const geo = new THREE.BoxGeometry(0.7, 1.5, 2.0);
  geo.translate(0, 0.75, 0);
  group.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial()));
  const wheels: [THREE.Object3D, THREE.Object3D] = [new THREE.Object3D(), new THREE.Object3D()];
  group.add(wheels[0], wheels[1]);
  return { group, wheels, wheelRadii: [0.33, 0.33], dispose() {} } as unknown as Bike;
}

const noBursts = { debris() {} } as unknown as Bursts;

/** Seeded stand-in for Math.random, so every run of the test sees the same tumbles. */
function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

/** The deepest any vertex of any wreck goes below the road, over a whole tumble and slide (negative: under it). */
function deepest(lift: (d: number) => number, seed: number, speed: number): number {
  const random = Math.random;
  Math.random = seeded(seed);
  try {
    const wrecks = new Wrecks();
    const dist = 1000;
    wrecks.add(boxBike(), -2, 0, dist, speed, 1);
    wrecks.add(boxBike(), 2, 0, dist + 3, speed, -1);
    let low = Infinity;
    const p = new THREE.Vector3();
    for (let f = 0; f < 60 * 8; f++) {
      wrecks.update(dist, 1 / 60, noBursts, true, lift);
      wrecks.group.updateMatrixWorld(true);
      wrecks.group.traverse((m) => {
        if (!(m as THREE.Mesh).isMesh) return;
        const pos = (m as THREE.Mesh).geometry.attributes.position;
        for (let i = 0; i < pos.count; i++) {
          p.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld);
          low = Math.min(low, p.y - lift(dist - p.z));
        }
      });
    }
    return low;
  } finally {
    Math.random = random;
  }
}

describe('a wreck and the road', () => {
  it('never goes below the road on the flat, at any speed', () => {
    for (const speed of [28, 45, 65, 100]) {
      for (let seed = 1; seed <= 6; seed++) expect(deepest(() => 0, seed, speed)).toBeGreaterThan(-0.01);
    }
  });

  it('never goes below the road on a ramp between levels, up or down', () => {
    for (const grade of [0.1, -0.1]) {
      for (let seed = 1; seed <= 4; seed++) expect(deepest((d) => grade * (d - 1000), seed, 50)).toBeGreaterThan(-0.01);
    }
  });

  it('slides off the edge of a broken deck and falls, never sinking into the deck or the road below', () => {
    // The deck ends 6 m ahead of where the wreck starts; the road below is 18 m down.
    const deck = (d: number) => (d < 1006 ? 0 : -18);
    for (let seed = 1; seed <= 4; seed++) expect(deepest(deck, seed, 30)).toBeGreaterThan(-0.01);
  });

  it('comes to rest on the road rather than above it', () => {
    // Lying on its side, the block's half width (0.35 m) is the lowest point: it should touch.
    const random = Math.random;
    Math.random = seeded(3);
    try {
      const wrecks = new Wrecks();
      wrecks.add(boxBike(), 0, 0, 0, 40, 1);
      for (let f = 0; f < 60 * 8; f++) wrecks.update(0, 1 / 60, noBursts, true);
      wrecks.group.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(wrecks.group, true);
      expect(box.min.y).toBeGreaterThan(-0.01);
      expect(box.min.y).toBeLessThan(0.03);
    } finally {
      Math.random = random;
    }
  });
});

describe('a new wreck', () => {
  it('is not drawn until it has been placed', () => {
    const wrecks = new Wrecks();
    wrecks.add(boxBike(), 3, 0, 1010, 40, 1);
    const holder = wrecks.group.children[0];
    expect(holder.visible).toBe(false);
    wrecks.update(1000, 1 / 60, noBursts, true);
    expect(holder.visible).toBe(true);
    expect(Math.abs(holder.position.x - 3)).toBeLessThan(0.2);
  });
});
