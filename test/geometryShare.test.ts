import { describe, expect, it } from 'vitest';
import * as THREE from 'three';

// The bike generator paints a few textures on 2D canvases: a canvas that takes every call and draws nothing.
const ctx: object = new Proxy(function () {}, {
  get: (_t, k) => (k === 'measureText' ? () => ({ width: 10 }) : k === 'getImageData' || k === 'createImageData'
    ? (_a: number, _b: number, w = 4, h = 4) => ({ data: new Uint8ClampedArray(4 * w * h), width: w, height: h }) : ctx),
  set: () => true,
  apply: () => ctx,
});
(globalThis as { document?: unknown }).document ??= { createElement: () => ({ width: 1, height: 1, style: {}, getContext: () => ctx }) };

const { generateBike, bikeDetail } = await import('../src/render/bike');
const { primeTier } = await import('../src/render/colors');
const { shareShapes, shareReport } = await import('../src/render/geometryShare');
type Bike = ReturnType<typeof generateBike>;

function shapes(...roots: THREE.Object3D[]): Set<THREE.BufferGeometry> {
  const s = new Set<THREE.BufferGeometry>();
  for (const r of roots) r.traverse((o) => { if ((o as THREE.Mesh).isMesh) s.add((o as THREE.Mesh).geometry); });
  return s;
}

describe('shapes shared between bikes (geometryShare.ts)', () => {
  it('shares equal shapes, counts them, and frees one only when the last owner lets go', () => {
    const before = shareReport().live;
    const a = new THREE.Mesh(new THREE.BoxGeometry(1, 2, 3));
    const b = new THREE.Mesh(new THREE.BoxGeometry(1, 2, 3));
    const c = new THREE.Mesh(new THREE.BoxGeometry(1, 2, 3.0001));
    const ownB = b.geometry;
    shareShapes(a);
    shareShapes(b);
    shareShapes(c);
    expect(b.geometry).toBe(a.geometry);
    expect(c.geometry).not.toBe(a.geometry);
    expect(shareReport().live).toBe(before + 2);
    let freed = 0;
    a.geometry.addEventListener('dispose', () => freed++);
    // b's own copy, freed by its owner, lets go once however often it is freed
    ownB.dispose();
    ownB.dispose();
    expect(freed).toBe(0);
    a.geometry.dispose();
    expect(freed).toBe(1);
    c.geometry.dispose();
    expect(shareReport().live).toBe(before);
  });

  it('twenty riders of 3 in the phase era hold about one bike\'s shapes, all freed with the last', () => {
    const before = shareReport().live;
    const opts = { tier: primeTier(3), era: 'phase' as const, share: true };
    const one = generateBike(3, { tier: primeTier(3), era: 'phase' });
    const alone = shapes(one.group).size;
    const pack: Bike[] = [];
    for (let i = 0; i < 20; i++) pack.push(generateBike(3, opts));
    const held = shapes(...pack.map((b) => b.group)).size;
    // every rider has a head of its own (a seed each), the rest of the machine is the same
    expect(held).toBeLessThan(alone * 3);
    expect(alone * 20).toBeGreaterThan(held * 6);
    // a head changed on a riding bike shares too, and frees what it had
    pack[0].setHead(1234);
    pack[1].setHead(1234);
    const heads = (b: Bike) => shapes(b.faceAnchor.parent!);
    const h0 = heads(pack[0]), h1 = heads(pack[1]);
    expect([...h0].every((g) => h1.has(g))).toBe(true);
    for (const b of pack) b.dispose();
    one.dispose();
    expect(shareReport().live).toBe(before);
  });

  it('does not grow over a long ride: packs come and go through primes and eras, heads change, all freed', () => {
    const before = shareReport().live;
    const eras = ['today', 'exo', 'phase', 'light', 'star'] as const;
    const primes = [2, 3, 5, 7];
    const alive: Bike[] = [];
    let peak = 0;
    for (let i = 0; i < 160; i++) {
      // a pack of one machine at a time (as the formation rides), the last 24 bikes kept (riders and the pools)
      const p = primes[Math.floor(i / 8) % primes.length], era = eras[Math.floor(i / 32) % eras.length];
      const bike = generateBike(p, { tier: primeTier(p), era, share: true });
      bike.setHead(i % 5);
      alive.push(bike);
      if (alive.length > 24) alive.shift()!.dispose();
      if (i % 7 === 0) alive[0].setHead(1000 + i);
      peak = Math.max(peak, shareReport().live - before);
    }
    // 24 bikes of at most four machines alive at once: a few machines' shapes, not 24 bikes' (about 130 each)
    expect(peak).toBeLessThan(4 * 400);
    for (const b of alive) b.dispose();
    expect(shareReport().live).toBe(before);
  });

  it('gives a shape of its own to a mesh about to change it in place (a game body\'s number plate)', async () => {
    const { ownShape } = await import('../src/render/geometryShare');
    const opts = { tier: primeTier(7), era: 'today' as const, share: true };
    const a = generateBike(7, opts), b = generateBike(7, opts);
    const plate = (bike: Bike) => {
      let m: THREE.Mesh | null = null;
      bike.group.traverse((o) => { if (!m && o.userData.detail === 'number') m = o as THREE.Mesh; });
      return m! as THREE.Mesh;
    };
    expect(plate(a).geometry).toBe(plate(b).geometry);
    const own = ownShape(plate(a))!;
    expect(own).toBe(plate(a).geometry);
    expect(own).not.toBe(plate(b).geometry);
    (own.attributes.position.array as Float32Array)[0] += 1;
    expect((plate(b).geometry.attributes.position.array as Float32Array)[0]).not.toBe((own.attributes.position.array as Float32Array)[0]);
    expect(ownShape(plate(a))).toBe(null);
    own.dispose();
    a.dispose();
    b.dispose();
  });

  it('leaves alone a bike that does not share (the pause screen\'s)', () => {
    const a = generateBike(5, { tier: primeTier(5), era: 'today' });
    const b = generateBike(5, { tier: primeTier(5), era: 'today' });
    const sa = shapes(a.group), sb = shapes(b.group);
    expect([...sa].some((g) => sb.has(g))).toBe(false);
    a.dispose();
    b.dispose();
  });
});

it.each([2, 3])('batches the wheels of %i separately, keeping their surfaces, spin and shared lifetime', (prime) => {
  const before = shareReport().live;
  const opts = { tier: primeTier(prime), era: 'today' as const, share: true };
  const pack: Bike[] = [];
  const drawn = (wheel: THREE.Object3D) => {
    let draws = 0, triangles = 0;
    wheel.traverseVisible(o => {
      if (!(o instanceof THREE.Mesh)) return;
      draws++;
      triangles += (o.geometry.index?.count ?? o.geometry.attributes.position.count) / 3;
    });
    return { draws, triangles };
  };
  const previous = bikeDetail.batchWheels;
  try {
    const original = generateBike(prime, opts);
    pack.push(original);
    bikeDetail.batchWheels = true;
    for (let i = 0; i < 2; i++) {
      const bike = generateBike(prime, opts);
      pack.push(bike);
      bike.setAssembly(0);
      bike.wheels[0].rotation.z = 0.75;
      bike.setAssembly(1);
      expect(bike.wheels[0].rotation.z).toBeCloseTo(0.75);
      bike.wheels.forEach((wheel, index) => {
        const full = drawn(original.wheels[index]);
        expect(drawn(wheel).draws).toBeLessThan(full.draws);
        expect(drawn(wheel).triangles).toBe(full.triangles);
      });
    }
  } finally {
    bikeDetail.batchWheels = previous;
    for (const bike of pack) bike.dispose();
  }
  expect(shareReport().live).toBe(before);
});
