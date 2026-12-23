/**
 * The top level's sky (rules 31, src/sim/hyperspaceLevels.ts planSkies; Ed, 2026-12-22: "We can just not have lightning when
 * there are no clouds around."): stretches of cloud, with lightning, and of clear sky, with nothing in the way.
 */
import { describe, expect, it } from 'vitest';
import { createState, inHyperspace, roadAt, SKY_AHEAD, SKY_FREE, type Sky, step } from '../src/sim/sim';
import { tuning as defaults, type Tuning } from '../src/sim/tuning';

const SCORE = 1000000000039;
const ride = (seed: number, minutes: number) => {
  const t: Tuning = { ...structuredClone(defaults), startScore: SCORE, laneCount: 7, noHits: true };
  const s = createState(seed, t);
  const skies = new Map<number, Sky>(), bolts = new Map<number, number>(), known: number[] = [];
  let arches = 0, top = 0, clearTop = 0;
  const seen = new Set<number>();
  for (let i = 0; i < 3600 * minutes; i++) {
    step(s, [], t);
    // (the number held: arches and jumps would carry it off)
    if (s.alive && s.score !== SCORE) { s.score = SCORE; s.factors = structuredClone(createState(seed, t).factors); }
    for (const k of s.skies ?? []) { const was = skies.get(k.from); if (was) expect(k).toEqual(was); else skies.set(k.from, { ...k }); }
    if (!inHyperspace(s, s.dist)) continue;
    known.push(s.skies![s.skies!.length - 1].to - s.dist);
    const sky = s.skies!.find((k) => s.dist >= k.from && s.dist < k.to)!;
    if (roadAt(s, s.dist).level === 2) { top++; if (sky.clear) clearTop++; }
    for (const pl of s.plantings ?? []) if (pl.form === 'bolt') bolts.set(pl.id, pl.d);
    for (const r of s.ramps) if (r.arch && !seen.has(r.id) && [...skies.values()].some((k) => k.clear && r.d >= k.from && r.d < k.to)) { seen.add(r.id); arches++; }
  }
  return { skies: [...skies.values()].sort((a, b) => a.from - b.from), bolts: [...bolts.values()], known: Math.min(...known), arches, top, clearTop, v: s.speed };
};

describe('the sky of the top level', () => {
  it('about a quarter of it is clear, 8 to 15 s at a time, never two running, with no lightning there nor 3 s either side; known far ahead and never changed', { timeout: 60000 }, () => {
    let clear = 0, all = 0, bolts = 0, arches = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const r = ride(seed, 4);
      bolts += r.bolts.length;
      arches += r.arches;
      expect(r.known).toBeGreaterThanOrEqual(SKY_AHEAD - 1);
      r.skies.forEach((k, i) => {
        all += k.to - k.from;
        if (k.clear) clear += k.to - k.from;
        const v = k.free / SKY_FREE;
        expect((k.to - k.from) / v).toBeGreaterThanOrEqual(8 - 1e-6);
        expect((k.to - k.from) / v).toBeLessThanOrEqual(15 + 1e-6);
        if (i && r.skies[i - 1].to === k.from) expect(k.clear && r.skies[i - 1].clear).toBe(false);
        if (k.clear) for (const d of r.bolts) expect(d > k.from - k.free && d < k.to + k.free).toBe(false);
      });
    }
    expect(clear / all).toBeGreaterThan(0.2);
    expect(clear / all).toBeLessThan(0.3);
    expect(bolts).toBeGreaterThan(50);
    expect(arches).toBeGreaterThan(20);
  });

  it('comes from the seed: the same ride twice has the same sky, and without the levels there is none', () => {
    expect(ride(3, 0.5).skies).toEqual(ride(3, 0.5).skies);
    expect(ride(3, 0.5).skies).not.toEqual(ride(4, 0.5).skies);
    const t: Tuning = { ...structuredClone(defaults), startScore: SCORE, laneCount: 7, hyperLevels: false };
    const s = createState(3, t);
    for (let i = 0; i < 1200; i++) step(s, [], t);
    expect(s.skies).toBeUndefined();
  });
});
