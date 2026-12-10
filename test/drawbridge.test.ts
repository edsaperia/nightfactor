/**
 * Open drawbridge jumps (Ed, 2026-12-07: "have an invisible road in the open part, and just make sure no
 * obstacles are placed on the bridges"). One river crossing in six is an open drawbridge: the bikes climb the near
 * leaf, leap the gap over an invisible hump of road (drawing only) and land on the far leaf. The rules plan the
 * crossings (src/sim/crossings.ts) and place nothing on a drawbridge's bascule or within its margins; every
 * other kind of bridge is as it was.
 */
import { describe, expect, it } from 'vitest';
import {
  bascule, BRIDGE_KINDS, DRAWBRIDGE, DRAWBRIDGE_SHARE, drawbridgeClear, hash01, kindAt, RIVER, type Crossing,
} from '../src/sim/crossings';
import { createState, forceCrossing, rampClearAfter, rampClearBefore, reachOf, step, type Intent, type SimState } from '../src/sim/sim';
import { tuning, type Tuning } from '../src/sim/tuning';
import { bridgeLift, HINGE_ROUND, hump, HUMP_TOP, roadCut, TIP_HEIGHT } from '../src/render/drawbridge';
import { RiverPlanner } from '../src/render/rivers';

const LEFT: Intent = { type: 'lane', dir: -1 };
const RIGHT: Intent = { type: 'lane', dir: 1 };
const UP: Intent = { type: 'shift', delta: 1, side: 0 };

describe('which crossings are drawbridges', () => {
  it('one in six, and every other crossing keeps the kind it had before drawbridges', () => {
    const old = ['suspension', 'cableStayed', 'arch', 'causeway', 'truss'];
    let drawbridges = 0;
    const n = 6000;
    for (let i = 0; i < n; i++) {
      const start = 4000 + i * 2711.37;
      const kind = kindAt(start, true);
      const before = old[Math.min(4, Math.floor(hash01(start, 43) * 5))];
      expect(kindAt(start, false)).toBe(before);
      if (kind === 'drawbridge') drawbridges++;
      else expect(kind).toBe(before);
    }
    expect(drawbridges / n).toBeGreaterThan(DRAWBRIDGE_SHARE * 0.85);
    expect(drawbridges / n).toBeLessThan(DRAWBRIDGE_SHARE * 1.15);
    expect(BRIDGE_KINDS).toContain('drawbridge');
    // ?bridge= forces a kind; a drawbridge only while they are on.
    expect(kindAt(5000, true, 'drawbridge')).toBe('drawbridge');
    expect(kindAt(5000, false, 'drawbridge')).not.toBe('drawbridge');
    expect(kindAt(5000, true, 'arch')).toBe('arch');
  });

  it('lies mid-crossing: leaves, gap and margins inside the 300 m of water', () => {
    const c: Crossing = { start: 10000, end: 10000 + RIVER.length, kind: 'drawbridge' };
    const b = bascule(c);
    expect(b.nearTip - b.nearHinge).toBeCloseTo(DRAWBRIDGE.leaf * Math.cos((DRAWBRIDGE.angle * Math.PI) / 180), 6);
    expect(b.farTip - b.nearTip).toBe(DRAWBRIDGE.gap);
    const z = drawbridgeClear(c);
    expect(z.from).toBeGreaterThan(c.start);
    expect(z.to).toBeLessThan(c.end);
    expect(roadCut(c)).toEqual({ from: b.nearHinge, to: b.farHinge });
    expect(roadCut({ ...c, kind: 'arch' })).toBeNull();
  });
});

describe('the invisible hump', () => {
  const c: Crossing = { start: 10000, end: 10000 + RIVER.length, kind: 'drawbridge' };
  const b = bascule(c);
  const at = (D: number) => hump(D, [c]);

  it('is continuous, and so is its slope, from the deck up the leaf, over the gap and down again', () => {
    const tan = Math.tan((DRAWBRIDGE.angle * Math.PI) / 180);
    const h = 0.01;
    let prev = at(b.nearHinge - 20);
    for (let D = b.nearHinge - 20 + h; D < b.farHinge + 20; D += h) {
      const p = at(D);
      // No step in height (never more than the steepest slope allows in one step), nor in slope.
      expect(Math.abs(p.y - prev.y)).toBeLessThan(tan * h * 1.01 + 1e-9);
      expect(Math.abs(p.slope - prev.slope)).toBeLessThan(0.002);
      prev = p;
    }
    expect(at(b.nearHinge - HINGE_ROUND - 0.01).y).toBe(0);
    expect(at(b.farHinge + HINGE_ROUND + 0.01).y).toBe(0);
  });

  it('runs along each leaf\'s surface, and tops out mid-gap', () => {
    const tan = Math.tan((DRAWBRIDGE.angle * Math.PI) / 180);
    for (const x of [HINGE_ROUND + 0.5, 10, 20, b.nearTip - b.nearHinge]) {
      expect(at(b.nearHinge + x).y).toBeCloseTo(x * tan, 6);
      expect(at(b.farHinge - x).y).toBeCloseTo(x * tan, 6);
    }
    expect(at(b.nearTip).y).toBeCloseTo(TIP_HEIGHT, 6);
    expect(at(b.farTip).y).toBeCloseTo(TIP_HEIGHT, 6);
    expect(at((b.nearTip + b.farTip) / 2).y).toBeCloseTo(HUMP_TOP, 6);
    expect(at((b.nearTip + b.farTip) / 2).slope).toBeCloseTo(0, 6);
    expect(HUMP_TOP).toBeGreaterThan(10);
  });

  it('raises the camera smoothly: from the climb, held over the gap, gone well past the far leaf', () => {
    expect(bridgeLift(b.nearHinge - 120, [c])).toBe(0);
    expect(bridgeLift((b.nearTip + b.farTip) / 2, [c])).toBe(1);
    expect(bridgeLift(b.farHinge + 80, [c])).toBe(0);
    let prev = bridgeLift(b.nearHinge - 120, [c]);
    for (let D = b.nearHinge - 120; D < b.farHinge + 120; D += 0.1) {
      const k = bridgeLift(D, [c]);
      expect(Math.abs(k - prev)).toBeLessThan(0.01);
      prev = k;
    }
  });

  it('is nothing on any other kind of bridge', () => {
    for (const kind of BRIDGE_KINDS.filter((k) => k !== 'drawbridge')) {
      for (let D = c.start; D < c.end; D += 5) expect(hump(D, [{ ...c, kind }]).y).toBe(0);
    }
  });
});

/** Every crossing a seeded run plans, and anything ever placed on a drawbridge's clear stretch. */
function ride(seed: number, t: Tuning, metres: number, score?: number, zoneOf = (c: Crossing) => c.kind === 'drawbridge') {
  const s: SimState = createState(seed, score ? { ...t, startScore: score } : t);
  const seen = new Set<number>();
  const onBridge: string[] = [];
  const crossings = new Map<number, Crossing>();
  const ramps = new Map<number, string>();
  for (let i = 0; s.dist < metres; i++) {
    s.alive = true;
    step(s, i % 97 === 0 ? [i % 2 ? RIGHT : LEFT] : i % 419 === 0 ? [UP] : [], t);
    for (const c of s.crossings) crossings.set(c.start, c);
    const zones = s.crossings.filter(zoneOf).map(drawbridgeClear);
    for (const o of s.obstacles) {
      // A thing standing still is checked all the time; an enemy rider where it was placed (it may ride on to it later).
      if (o.kind === 'rider' && seen.has(o.id)) continue;
      seen.add(o.id);
      const reach = reachOf(o.kind);
      for (const z of zones) if (o.d + reach >= z.from && o.d - reach <= z.to) onBridge.push(`${o.kind} ${o.level} at ${(o.d - z.from).toFixed(0)} m into ${z.from.toFixed(0)}-${z.to.toFixed(0)}${o.wall !== undefined ? ' (wall)' : ''}`);
    }
    for (const r of s.ramps) {
      if (ramps.has(r.id)) continue;
      ramps.set(r.id, '');
      const before = rampClearBefore(r, t);
      const after = rampClearAfter(s, t);
      for (const z of zones) if (r.d + after >= z.from && r.d - before <= z.to) onBridge.push(`ramp ${r.id} at ${r.d.toFixed(0)}`);
    }
  }
  return { s, onBridge, crossings: [...crossings.values()] };
}

describe('nothing is placed on an open drawbridge', () => {
  it('no obstacle, wall, machine or ramp on its bascule or margins (every crossing a drawbridge)', () => {
    let drawbridges = 0;
    for (const [seed, score] of [[1, 0], [2, 200], [3, 1009], [4, 0], [5, 30]]) {
      const run = ride(seed, { ...tuning, bridgeKind: 'drawbridge', rampMinGap: 400, rampMaxGap: 800 }, 30000, score || undefined);
      expect(run.onBridge, `seed ${seed}`).toEqual([]);
      drawbridges += run.crossings.filter((c) => c.kind === 'drawbridge').length;
    }
    expect(drawbridges).toBeGreaterThan(10);
  });

  it('with forks off too (crossings on fixed stretches)', () => {
    const run = ride(7, { ...tuning, forks: false, bridgeKind: 'drawbridge' }, 25000, 200);
    expect(run.crossings.length).toBeGreaterThan(3);
    expect(run.onBridge).toEqual([]);
  });

  it('the rule is real: with drawbridges off, things stand where a drawbridge would be (the test can fail)', () => {
    let standing = 0;
    for (const seed of [1, 2]) standing += ride(seed, { ...tuning, drawbridges: false }, 30000, undefined, () => true).onBridge.length;
    expect(standing).toBeGreaterThan(0);
  });

  it('leaves every other kind of bridge exactly as it was (a run of arches matches a run without drawbridges)', () => {
    const fingerprint = (t: Tuning) => {
      const s = createState(3, { ...t, startScore: 200 });
      const ids: string[] = [];
      const seen = new Set<number>();
      for (let i = 0; s.dist < 20000; i++) {
        s.alive = true;
        step(s, i % 97 === 0 ? [i % 2 ? RIGHT : LEFT] : [], t);
        for (const o of s.obstacles) if (!seen.has(o.id)) {
          seen.add(o.id);
          ids.push(`${o.id},${o.lane},${o.d.toFixed(3)},${o.level},${o.kind}`);
        }
      }
      return ids.join(';');
    };
    expect(fingerprint({ ...tuning, bridgeKind: 'arch' })).toBe(fingerprint({ ...tuning, drawbridges: false }));
  });

  it('?river=near with ?bridge=drawbridge: a drawbridge 250 m ahead, cleared of anything already there', () => {
    const t = { ...tuning, bridgeKind: 'drawbridge' };
    const s = createState(4, { ...t, startScore: 200 });
    for (let i = 0; i < 60 * 20; i++) {
      s.alive = true;
      step(s, [], t);
    }
    const c = forceCrossing(s, s.dist + 250, t);
    expect(c.kind).toBe('drawbridge');
    const z = drawbridgeClear(c);
    for (let i = 0; s.dist < c.end + 100; i++) {
      s.alive = true;
      step(s, [], t);
      for (const o of s.obstacles) if (o.kind !== 'rider') expect(o.d + reachOf(o.kind) < z.from || o.d - reachOf(o.kind) > z.to).toBe(true);
    }
  });

  it('the drawing draws the rules\' crossings, its share (look.rivers) leaving some out', () => {
    // (Recorded before the extra big obstacles below 200: on this seed they leave all three crossings in. And before riders
    // kept the last lane through, rules 14, which moves the forks and so the crossings: off here.)
    const t = { ...tuning, bigVariety: 0, riderKeepsWay: false };
    const run = ride(2, t, 40000);
    const all = new RiverPlanner();
    const half = new RiverPlanner();
    const s = createState(2, t);
    for (let i = 0; s.dist < 40000; i++) {
      s.alive = true;
      step(s, i % 97 === 0 ? [i % 2 ? RIGHT : LEFT] : i % 419 === 0 ? [UP] : [], t);
      all.update(s, t, 1);
      half.update(s, t, 0.5);
    }
    expect(all.all().map((c) => c.start)).toEqual(run.crossings.map((c) => c.start));
    expect(half.all().length).toBeLessThan(all.all().length);
    for (const c of half.all()) expect(all.all()).toContain(c);
  });
});
