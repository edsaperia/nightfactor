/** The ravines across the middle level's road, leapt (src/sim/rifts.ts; Ed, question 727): known before sight, and nothing near them. */
import { describe, expect, it } from 'vitest';
import { GRID } from '../src/render/bend';
import { LevelRoads } from '../src/render/levelRoads';
import { createState, step, type SimState } from '../src/sim/sim';
import { inRift, RIFT_LEAP, RIFT_SPEED, riftLeap, riftRise, type Rift } from '../src/sim/rifts';
import { tuning as base } from '../src/sim/tuning';

const env = (globalThis as unknown as { process: { env: Record<string, string | undefined>; stderr: { write(x: string): void } } }).process;
const ride = (seed: number, score: number, seconds: number, each: (s: SimState) => void) => {
  const t = { ...structuredClone(base), startScore: score, noHits: true };
  const s = createState(seed, t);
  for (let i = 0; i < seconds * 60; i++) {
    step(s, i % 47 === 0 ? [{ type: 'lane', dir: (i * 7919 + seed) % 3 ? 1 : -1 }] : [], t);
    each(s);
  }
};

describe('a ravine across the road', () => {
  it('is known 1,540 m ahead, on the middle level only, with nothing near it; an event, but not a rare one', { timeout: 60000 }, () => {
    let leapt = 0, minutes = 0;
    const list: string[] = [];
    for (const score of [1000000000039, 30000000000011]) for (let seed = 1; seed <= 12; seed++) {
      const seen = new Map<number, Rift>(), over = new Set<number>();
      ride(seed, score, 60, (s) => {
        const x = s.hyperspace[0];
        if (!s.alive || !x || x.wipe || x.to !== Infinity || s.dist < x.from) return;
        minutes += 1 / 3600;
        const halves = [s.fork, s.fork?.next?.left, s.fork?.next?.right].flatMap((f) => (f ? [f.rifts?.left, f.rifts?.right] : []));
        for (const r of halves) if (r && !seen.has(r.from)) { seen.set(r.from, r); expect(r.from).toBeGreaterThan(s.dist + 1540); }
        for (const g of s.road) {
          const r = g.rift;
          if (!r) continue;
          expect(seen.has(r.from)).toBe(true);
          expect(g.level).toBe(1);
          for (const pl of s.plantings ?? []) if (pl.away === undefined && !pl.half) expect(inRift(r, pl.d)).toBe(false);
          for (const o of s.obstacles) expect(o.d > r.from - RIFT_LEAP.clearBefore && o.d < r.to + RIFT_LEAP.clearAfter, `${o.kind} at ${o.d}`).toBe(false);
          for (const a of s.ramps) if (a.away === undefined) expect(a.d > r.from - RIFT_LEAP.clearBefore && a.d < r.to + RIFT_LEAP.clearAfter).toBe(false);
          if (s.fork) expect(s.fork.d < r.from || s.fork.d > r.to + 150).toBe(true);
          if (s.dist > r.from && s.dist < r.to) {
            expect(s.speed).toBeGreaterThan(RIFT_SPEED * r.speed);
            if (!over.has(r.from)) { over.add(r.from); leapt++; list.push(`seed ${seed} score ${score} step ${Math.round(s.time * 60)}: ${Math.round(r.from)} to ${Math.round(r.to)} m at ${Math.round(s.speed)} m/s`); }
          }
        }
      });
    }
    if (env.env.WARN) env.stderr.write(`${list.join('\n')}\n${leapt} in ${minutes.toFixed(1)} minutes\n`);
    expect(minutes / leapt).toBeGreaterThan(0.8);
    expect(minutes / leapt).toBeLessThan(5);
  });

  it('never leaves a fallen number crawling over it, and hyperspace never ends in one', { timeout: 60000 }, () => {
    let falls = 0;
    for (let seed = 1; seed <= 24; seed++) {
      let fell = false;
      const at = 40 + (seed * 53) % 460;
      ride(seed, 1000000000039, 60, (s) => {
        const r = s.road.find((g) => g.rift && g.rift.to > s.dist)?.rift, x = s.hyperspace[0];
        if (!fell && r && x && r.from - s.dist < at) { fell = true; falls++; s.score = 1009; s.factors = [{ p: 1009, e: 1 }]; }
        if (!fell || !x || x.to === Infinity) return;
        for (const g of s.road) if (g.rift && g.rift.to > s.dist) expect(x.to < g.rift.from - 250 || x.to > g.rift.to + 100, `end at ${x.to}, ravine ${g.rift.from} to ${g.rift.to}`).toBe(true);
        for (const g of s.road) if (g.rift && x.to > g.rift.to && s.dist > g.rift.from && s.dist < g.rift.to && s.alive) expect(s.speed).toBeGreaterThan(0.75 * g.rift.speed);
      });
    }
    expect(falls).toBeGreaterThan(5);
  });

  it('is flown as the drawing\'s road rises: up to the lip, a true arc, and down, with no step or kink', () => {
    for (const speed of [120, 195, 270]) {
      const { gap, air } = riftLeap(speed), r: Rift = { from: 1000, to: 1000 + gap, speed };
      expect(riftRise(r, 700)).toBe(0);
      expect(riftRise(r, r.from)).toBeCloseTo(RIFT_LEAP.lip, 6);
      expect(riftRise(r, r.to)).toBeCloseTo(RIFT_LEAP.lip, 6);
      expect(riftRise(r, (r.from + r.to) / 2) - RIFT_LEAP.lip).toBeCloseTo((9.81 * air * air) / 8, 1);
      for (let d = 800; d < r.to + 200; d += 1) expect(Math.abs(riftRise(r, d + 1) - 2 * riftRise(r, d) + riftRise(r, d - 1))).toBeLessThan(0.004);
    }
    expect(GRID).toBe(25);
  });

  it('is a gap in the road drawn, just there', { timeout: 60000 }, () => {
    let seen = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const roads = new LevelRoads();
      ride(seed, 1000000000039, 60, (s) => {
        roads.update(s, s.dist, 1 / 60, true, 3);
        const r = s.road.find((g) => g.rift && g.rift.from > s.dist && g.rift.from < s.dist + 600)?.rift;
        if (!r || !roads.on || roads.ended !== null || Math.round(s.time * 60) % 20) return;
        const mine = roads.strands.filter((x) => x.road === roads.on);
        for (const [d, on] of [[r.from - 1, true], [r.from + 1, false], [r.to - 1, false], [r.to + 1, true]] as const) expect(mine.some((x) => d >= x.from && d <= x.to)).toBe(on);
        seen++;
      });
    }
    expect(seen).toBeGreaterThan(3);
  });
});
