/**
 * Sparks never go into the floor (Ed, 2026-12-07: "Sparks from pipes being dragged on the street (and perhaps
 * similar things) clip into the floor"). Every shard the bursts throw (the pipe's sparks, landing sparks, smash
 * debris, a wreck's sparks), every flash and every ring on the road stays on or above the surface as drawn: flat
 * road, a road ramp between levels, a broken deck's edge, an open drawbridge's leaves (and nothing over its
 * channel), a jump ramp's face and the barriers along the road's edges. Drawing only; no browser: the shards' instance matrices are read back.
 */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { Bursts, GLOW_REACH, restOnFloor } from '../src/render/bursts';
import { BARRIER, roadFloor, type Floor } from '../src/render/sparkFloor';
import { hump } from '../src/render/drawbridge';
import { bascule, type Crossing } from '../src/sim/crossings';
import type { Ramp } from '../src/sim/sim';

const SPARK = new THREE.Color(2.2, 1.5, 0.6);
const CORNERS: THREE.Vector3[] = [];
for (const x of [-0.5, 0.5]) for (const y of [-0.175, 0.175]) for (const z of [-0.35, 0.35]) CORNERS.push(new THREE.Vector3(x, y, z));

/** a seeded Math.random, so a failure can be replayed */
function seeded(seed: number): () => void {
  const real = Math.random;
  let s = seed >>> 0;
  Math.random = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
  return () => {
    Math.random = real;
  };
}

/**
 * Runs the bursts along a road for `seconds`, the bikes riding at `speed`, throwing what `throwAt` throws each
 * frame, and returns how far the lowest point of any shard, flash or ring ever went below the surface (0: never).
 */
function deepest(
  floor: Floor,
  lift: (d: number) => number,
  throwAt: (b: Bursts, dist: number, frame: number) => void,
  { speed = 60, seconds = 4, base = () => 0 }: { speed?: number; seconds?: number; base?: (dist: number) => number } = {},
): { below: number; shardsSeen: number; landed: number } {
  const b = new Bursts(new THREE.Texture());
  const dt = 1 / 60;
  const m = new THREE.Matrix4();
  const p = new THREE.Vector3();
  let below = 0;
  let shardsSeen = 0;
  let landed = 0;
  let dist = 0;
  const shards = (b as unknown as { shards: THREE.InstancedMesh }).shards;
  for (let f = 0; f < seconds * 60; f++) {
    dist += speed * dt;
    // Relative to the bikes: everything drawn is offset by their height, as View.lift is.
    const at = base(dist);
    const rel = (d: number) => lift(d) - at;
    const relFloor: Floor = (x, d) => floor(x, d) - at;
    b.update(dist, dt, rel, relFloor, at);
    throwAt(b, dist, f);
    for (let i = 0; i < shards.count; i++) {
      shards.getMatrixAt(i, m);
      if (Math.abs(m.elements[0]) + Math.abs(m.elements[1]) + Math.abs(m.elements[2]) < 1e-6) continue;
      shardsSeen++;
      let low = Infinity;
      for (const c of CORNERS) {
        p.copy(c).applyMatrix4(m);
        // Each corner against the surface under that corner: the surface is not flat on a slope.
        const ground = relFloor(p.x, dist - p.z);
        if (!Number.isFinite(ground)) continue;
        low = Math.min(low, p.y - ground);
      }
      if (low === Infinity) continue;
      if (low < 0.03) landed++;
      if (-low > below) {
        below = -low;
      }
    }
    for (const o of b.group.children) {
      if (!o.visible) continue;
      if (o instanceof THREE.Sprite) {
        const d = dist - o.position.z;
        const ground = relFloor(o.position.x, Math.abs(o.position.z) < 1e-9 ? dist : d);
        if (!Number.isFinite(ground)) continue;
        below = Math.max(below, ground - (o.position.y - (GLOW_REACH * o.scale.y) / 2));
      } else if (o instanceof THREE.Mesh && !(o instanceof THREE.InstancedMesh)) {
        // a ring: points round its outer edge and across it, against the road (a jump ramp stands up through it)
        o.updateMatrix();
        for (let a = 0; a < 32; a++) {
          for (const rad of [1, 0.82, 0.5]) {
            p.set(rad * Math.cos((a / 32) * Math.PI * 2), 0, rad * Math.sin((a / 32) * Math.PI * 2)).applyMatrix4(o.matrix);
            const d = dist - p.z;
            if (!Number.isFinite(relFloor(p.x, d))) continue;
            below = Math.max(below, rel(d) - p.y);
          }
        }
      }
    }
  }
  return { below, shardsSeen, landed };
}

/** the pipe's sparks, a landing's, a smash's debris and chunks, and their flashes and rings, as the view throws them */
function everything(b: Bursts, dist: number, frame: number): void {
  b.debris(1.2, 0.06, dist - 0.4, SPARK, 3, 25, 0.05);
  if (frame % 2 === 0) b.spawn(1.2, 0.1, dist - 0.4, SPARK, 1.3, 0.14);
  if (frame % 20 === 0) {
    const d = dist + 12;
    b.debris(-1, 0.1, dist, SPARK, 20, 24, 0.05);
    b.debris(0, 0.8, d, SPARK, 26, 70, 0.16 * 1.6);
    b.debris(0, 1.0, d, SPARK, 14, 60, 0.22 * 1.6, false);
    b.spawn(0, 1.2, d, SPARK, 11 * 1.6, 0.4);
    b.spawn(0, 2.0, d, SPARK, 5 * 1.6, 0.55, { tall: 2.4 });
    b.spawn(0, 1.0, d, SPARK, 7 * 1.6, 0.3, { follow: true });
    b.ring(0, d, SPARK, 9 * 1.6);
  }
}

describe('sparks and debris never go into the road', () => {
  it('on a flat road: they bounce and skid on it, and none goes below', () => {
    const restore = seeded(1);
    try {
      const flat = (_d: number) => 0;
      const r = deepest((_x, d) => flat(d), flat, everything);
      expect(r.shardsSeen).toBeGreaterThan(1000);
      expect(r.landed).toBeGreaterThan(100);
      expect(r.below).toBeLessThan(0.002);
    } finally {
      restore();
    }
  });

  it('big chunks rest on their lowest corner, not their middle (they used to sink up to 0.2 m)', () => {
    const restore = seeded(2);
    try {
      const flat = (_d: number) => 0;
      const r = deepest((_x, d) => flat(d), flat, (b, dist, f) => {
        if (f % 10 === 0) b.debris(0, 1.0, dist + 5, SPARK, 20, 60, 0.22 * 2, false);
      });
      expect(r.landed).toBeGreaterThan(50);
      expect(r.below).toBeLessThan(0.002);
    } finally {
      restore();
    }
  });

  it('up a road ramp between levels and down again', () => {
    const restore = seeded(3);
    try {
      // a steep stand-in for a level's ramp: 18 m over 120 m, then back down
      const lift = (d: number) => 18 * THREE.MathUtils.smoothstep(d, 40, 160) - 18 * THREE.MathUtils.smoothstep(d, 200, 320);
      const r = deepest((_x, d) => lift(d), lift, everything, { seconds: 6, base: (dist) => lift(dist) });
      expect(r.below).toBeLessThan(0.002);
    } finally {
      restore();
    }
  });

  it('off a broken deck: what falls past the edge falls to the road below, and nothing pokes through the deck', () => {
    const restore = seeded(4);
    try {
      const lift = (d: number) => (d < 150 ? 18 : 0);
      const r = deepest((_x, d) => lift(d), lift, everything, { seconds: 4, base: () => 18 });
      expect(r.below).toBeLessThan(0.002);
    } finally {
      restore();
    }
  });

  it('over an open drawbridge: on its leaves, and none skids on the invisible hump over the channel', () => {
    const restore = seeded(5);
    try {
      const c: Crossing = { start: 100, end: 400, kind: 'drawbridge' };
      const lift = (d: number) => hump(d, [c]).y;
      const floor = roadFloor(lift, [c], [], (l) => l * 3, { width: 2.5, length: 4.2, height: 0.95 });
      const r = deepest(floor, lift, everything, { seconds: 6, base: (dist) => lift(dist) });
      // Within a centimetre: a shard tumbling off a leaf's very tip over the channel can graze the tip's edge.
      expect(r.below).toBeLessThan(0.01);
      const b = bascule(c);
      expect(floor(0, (b.nearTip + b.farTip) / 2)).toBe(-Infinity);
      expect(floor(0, b.nearTip - 1)).toBeCloseTo(lift(b.nearTip - 1), 6);
    } finally {
      restore();
    }
  });

  it('on a jump ramp: its face in its lane is part of the surface, and what flies into its side dies there', () => {
    const restore = seeded(6);
    try {
      const ramps: Ramp[] = [];
      for (let i = 0; i < 12; i++) ramps.push({ id: i, lane: (i % 3) - 1, d: 30 + i * 18, runup: 0, passed: false });
      const flat = (_d: number) => 0;
      const floor = roadFloor(flat, [], ramps, (l) => l * 3, { width: 2.5, length: 4.2, height: 0.95 });
      expect(floor(0, ramps[1].d - 0.01)).toBeCloseTo(0.95, 2);
      expect(floor(0, ramps[1].d - 4.2 / 2)).toBeCloseTo(0.95 / 2, 2);
      expect(floor(3, ramps[1].d - 1)).toBe(0);
      const r = deepest(floor, flat, everything, { speed: 40 });
      expect(r.below).toBeLessThan(0.002);
    } finally {
      restore();
    }
  });

  it('at the road\'s edge: thrown sideways, they bounce off the barrier rather than flying through it', () => {
    const restore = seeded(7);
    try {
      const flat = (_d: number) => 0;
      // the barriers' inner faces 5 m either side, none on the left beyond d = 60 (a fork open on that side)
      const barriers = (d: number) => ({ left: d > 60 ? null : -5, right: 5 });
      const floor = roadFloor(flat, [], [], (l) => l * 3, { width: 2.5, length: 4.2, height: 0.95 }, barriers);
      expect(floor(5.2, 10)).toBe(BARRIER.height);
      expect(floor(5.6, 10)).toBe(0);
      expect(floor(-5.2, 10)).toBe(BARRIER.height);
      expect(floor(-5.2, 70)).toBe(0);
      let bounced = 0;
      const was: number[] = [];
      const life: number[] = [];
      const r = deepest(floor, flat, (b, dist) => {
        // the pipe dragged along the right-hand barrier, and sparks thrown hard to each side
        b.debris(4.6, 0.06, dist - 0.4, SPARK, 3, 25, 0.05);
        // ...and right up against it, so some are thrown out from where the barrier stands
        b.debris(4.85, 0.06, dist - 0.4, SPARK, 2, 25, 0.05);
        b.debris(-4.6, 0.06, dist - 0.4, SPARK, 2, 25, 0.05);
        // a bounce: heading out towards a barrier one frame, back in the next
        const shards = (b as unknown as { shard: { life: number; x: number; vx: number }[] }).shard;
        shards.forEach((s, i) => {
          // (the same shard as last frame, not one thrown afresh in its place)
          const same = s.life > 0 && s.life < life[i];
          if (same && was[i] * s.x > 0 && Math.abs(s.x) > 4 && s.vx * s.x < 0) bounced++;
          was[i] = s.life > 0 ? s.vx : 0;
          life[i] = s.life;
        });
      });
      expect(r.below).toBeLessThan(0.002);
      expect(bounced).toBeGreaterThan(20);
    } finally {
      restore();
    }
  });
});

describe('a flash near the road rests on it rather than being cut by it', () => {
  it('keeps its glow above the surface, up to where its top was', () => {
    const s = new THREE.Sprite();
    restOnFloor(s, 0.1, 0, 1.3, 1.3);
    expect(s.position.y - (GLOW_REACH * s.scale.y) / 2).toBeGreaterThanOrEqual(0);
    expect(s.position.y + (GLOW_REACH * s.scale.y) / 2).toBeCloseTo(0.1 + (GLOW_REACH * 1.3) / 2, 6);
    expect(s.scale.x).toBe(1.3);
  });

  it('leaves a flash well clear of the road, or over no road, as it was', () => {
    const s = new THREE.Sprite();
    restOnFloor(s, 5, 0, 2, 2);
    expect(s.position.y).toBe(5);
    expect(s.scale.y).toBe(2);
    restOnFloor(s, 0.1, -Infinity, 2, 2);
    expect(s.position.y).toBe(0.1);
    expect(s.scale.y).toBe(2);
  });
});
