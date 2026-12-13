import { describe, expect, it } from 'vitest';
import { createState, roadAt, step, STEP, TREE_CLEAR } from '../src/sim/sim';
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
});
