import { describe, expect, it } from 'vitest';
import { createState, roadAt, step, STEP, TREE_CLEAR, trunkLanes } from '../src/sim/sim';
import { tuning } from '../src/sim/tuning';
import { factorise, nextPrime } from '../src/sim/primes';

// Ed, 2026-12-13: "In hyperspace I still drive through non-obstacle trunks all the time. We decide where the ribbons go
// and where trunks are placed so this doesn't need to happen. Trunks not destined to be obstacles shouldn't need to be in
// the path of the ribbon." A tree that is not a pole (off the ribbon) never stands within the ribbon's lanes, nor within
// TREE_CLEAR of them, where the riders are when they reach it: the road then (whichever half of a split was taken) and any
// road joining it there.
describe('trees off the ribbon', () => {
  it('never stand in the ribbon’s lanes when the riders reach them, over many seeds through the mountains and the transition', () => {
    let checked = 0;
    const bad: string[] = [];
    for (let seed = 1; seed <= 8; seed++) {
      const t = { ...tuning, hyperspaceArches: true, hyperspacePuzzle: true, startScore: 10000000019, noHits: true };
      const s = createState(seed, t);
      const done = new Set<number>();
      const seconds = 50;
      for (let i = 0; i < Math.round(seconds / STEP); i++) {
        // (the number climbing from hyperspace's entry to past the transition, 10^10 to 10^13.6, as the viewer sweeps it)
        const n = nextPrime(Math.round(10 ** (10 + 3.6 * ((i * STEP) / seconds))));
        s.score = n;
        s.factors = factorise(n);
        step(s, [], t);
        for (const pl of s.plantings ?? []) {
          if (pl.poles || done.has(pl.id) || pl.d > s.dist) continue;
          done.add(pl.id);
          // (a tree that went off with the branch not taken is nowhere near the riders)
          if (pl.away !== undefined || pl.half !== undefined) continue;
          checked++;
          const hw = (pl.lanes ?? 1) / 2;
          const spans = [roadAt(s, pl.d), ...s.aux.filter((a) => pl.d >= a.d - 900 && pl.d <= a.d + 50)];
          for (const r of spans) {
            if (pl.x + hw > r.left - 0.5 - TREE_CLEAR + 1e-6 && pl.x - hw < r.right + 0.5 + TREE_CLEAR - 1e-6) bad.push(`seed ${seed} d ${Math.round(pl.d)} x ${pl.x.toFixed(2)} ±${hw.toFixed(2)} vs lanes ${r.left}..${r.right}`);
          }
        }
      }
    }
    expect(checked).toBeGreaterThan(200);
    expect(bad.slice(0, 8)).toEqual([]);
  });

  it('stand on trunks of whole lanes, 1 to 4, the shares stepping down smoothly to all 1 lane at the transition (rules 24)', () => {
    // (Ed, 2026-12-13: "Quantise trunk widths to 1-4 lanes, getting narrower smoothly up to the starfield transition where
    // they become 1 lane")
    const shares = (p: number) => {
      const n = [0, 0, 0, 0, 0];
      for (let i = 0; i < 4000; i++) n[trunkLanes(tuning, p, 1000 + i * 37.3, i & 1)]++;
      return n.slice(1).map((c) => c / 4000);
    };
    for (let p = 0; p < 1; p += 0.05) for (let i = 0; i < 200; i++) expect([1, 2, 3, 4]).toContain(trunkLanes(tuning, p, 500 + i * 11.7, 0));
    expect(shares(0)[3]).toBe(1);
    expect(shares(1)[0]).toBe(1);
    expect(shares(1.6)[0]).toBe(1);
    // (the mean width eases evenly: no jump between neighbouring numbers)
    const mean = (p: number) => shares(p).reduce((a, c, k) => a + c * (k + 1), 0);
    for (let p = 0; p < 0.99; p += 0.05) {
      expect(Math.abs(mean(p) - (4 - 3 * p))).toBeLessThan(0.06);
      expect(Math.abs(mean(p + 0.05) - mean(p))).toBeLessThan(0.25);
    }
    // older codes: the eased, in-between widths
    expect(trunkLanes({ ...tuning, archTreeWhole: false }, 0.5, 1000, 0)).toBe(2.5);
    // and in play every trunk is whole lanes, on the ribbon or off it
    const t = { ...tuning, hyperspaceArches: true, hyperspacePuzzle: true, startScore: 10000000019, noHits: true };
    const s = createState(5, t);
    const seen = new Map<number, number>();
    for (let i = 0; i < Math.round(40 / STEP); i++) {
      const n = nextPrime(Math.round(10 ** (10 + 3 * ((i * STEP) / 40))));
      s.score = n;
      s.factors = factorise(n);
      step(s, [], t);
      for (const pl of s.plantings ?? []) seen.set(pl.id, pl.lanes ?? 0);
    }
    expect(seen.size).toBeGreaterThan(40);
    for (const w of seen.values()) expect([1, 2, 3, 4]).toContain(w);
  });
});
