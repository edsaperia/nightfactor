/** Lightning beside the road on the top level, now and then (src/render/besideBolts.ts; Ed, 2026-12-29): scenery alone, struck once, clear of every road. */
import { describe, expect, it } from 'vitest';
import { BESIDE, BesideBolts, type Roads } from '../src/render/besideBolts';
import { LaneStrikes, type Struck } from '../src/render/laneStrikes';
import type { Road } from '../src/render/levelRoads';

const road = (level: number) => ({ from: 0, to: 60000, level: () => level, lanes: () => ({ left: -3, right: 4 }) }) as unknown as Road;
const roads = (level: number, open = () => true): Roads => ({ on: road(level), open });
/** a ride at 180 m/s: where each stood */
const ride = (r: Roads, skies?: Parameters<BesideBolts['near']>[1], thick = 0.2) => {
  const b = new BesideBolts(), all = new Map<number, { d: number; lane: number }>();
  for (let d = 0; d < 54000; d += 3) for (const a of b.near(r, skies, 7, d, () => thick)) all.set(a.id, a);
  return [...all.values()];
};

describe('lightning beside the road', () => {
  it('is there now and then on the top level, some lanes out on either side, and nowhere else', () => {
    const all = ride(roads(2));
    // (one every few seconds)
    expect(54000 / 180 / all.length).toBeGreaterThan(1.3);
    expect(54000 / 180 / all.length).toBeLessThan(3);
    for (const a of all) expect(a.lane <= -3 - BESIDE.out[0] || a.lane >= 4 + BESIDE.out[0]).toBe(true);
    expect(all.some((a) => a.lane < 0) && all.some((a) => a.lane > 0)).toBe(true);
    expect(ride(roads(1))).toHaveLength(0);
    expect(ride(roads(0))).toHaveLength(0);
  });
  it('is rare in thin cloud and very stormy in the thickest', () => {
    const every = (thick: number) => 54000 / 180 / ride(roads(2), undefined, thick).length;
    expect(every(0)).toBeGreaterThan(4);
    expect(every(1)).toBeLessThan(0.7);
  });
  it('is not where another road is, nor under a clear sky', () => {
    expect(ride(roads(2, () => false))).toHaveLength(0);
    expect(ride(roads(2), [{ from: 0, to: 60000, free: 0, clear: true }] as never)).toHaveLength(0);
  });
  it('strikes once, ahead of the riders', () => {
    const s = new LaneStrikes(), out: Struck = { line: 0, ghost: 0, reach: 0, mark: 0, glow: 0, n: 0 };
    let at = 0;
    for (let d = 0; d < 800; d += 1.5) {
      s.step(1 / 120, 180, 0.4, [{ id: -4, ahead: 700 - d, once: 1.5 }]);
      if (s.read(-4, out).line > 1 && !at) at = d;
    }
    expect(out.n).toBe(1);
    expect((700 - at) / 180).toBeCloseTo(1.5, 1);
  });
});
