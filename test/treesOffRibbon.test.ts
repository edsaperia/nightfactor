import { describe, expect, it } from 'vitest';
import { createState, forkBranches, roadAt, step, STEP, TREE_CLEAR, trunkLanes, type Planting, type SimState } from '../src/sim/sim';
import { archesOn, decodeReplay, olderRules, Replayer, RULES } from '../src/replay';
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
      const t = { ...tuning, hyperspaceArches: true, hyperspacePuzzle: true, startScore: 10000000019, noHits: true, encounters: false };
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

  it('stand on trunks of whole lanes, 1 to 4, the shares stepping down smoothly to all 1 lane at the transition (rules 26)', () => {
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
    const t = { ...tuning, hyperspaceArches: true, hyperspacePuzzle: true, startScore: 10000000019, noHits: true, encounters: false };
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

  // Ed, 2026-12-14: "a trunk in a lane you ride, with no hazard colour, that you pass through without crashing. I just
  // passed one on the left." Beside a split each half's wave reaches far out, over the other half; a tree the right
  // half's wave planted out on the left went off with the right branch when the left was taken, and the drawing carried
  // it across the road ridden as that branch bent away. A tree beside a split belongs to the half on whose side it
  // stands, so one that goes off with a branch only ever moves away from the riders.
  const sideChecker = () => {
    const seen = new Set<number>();
    const bad: string[] = [];
    let checked = 0;
    return {
      check(s: SimState) {
        for (const pl of s.plantings ?? []) {
          if (seen.has(pl.id)) continue;
          seen.add(pl.id);
          if (pl.poles || !s.fork || pl.d < s.fork.d || pl.half === undefined) continue;
          const b = forkBranches(s.fork);
          const mid = (b.left.road.right + b.right.road.left) / 2;
          checked++;
          if ((pl.half === 'left') !== (pl.x < mid)) bad.push(`tree ${pl.id} d ${Math.round(pl.d)} x ${pl.x.toFixed(1)} on the ${pl.half} half, split ${b.left.road.left}..${b.left.road.right} | ${b.right.road.left}..${b.right.road.right}`);
        }
      },
      get checked() { return checked; },
      bad,
    };
  };

  it('beside a split, belong to the half on whose side they stand (many seeds)', () => {
    const c = sideChecker();
    for (let seed = 1; seed <= 12; seed++) {
      const t = { ...tuning, hyperspaceArches: true, hyperspacePuzzle: true, startScore: 10000000019, noHits: true, encounters: false };
      const s = createState(seed, t);
      const seconds = 50;
      for (let i = 0; i < Math.round(seconds / STEP); i++) {
        const n = nextPrime(Math.round(10 ** (10 + 3.6 * ((i * STEP) / seconds))));
        s.score = n;
        s.factors = factorise(n);
        step(s, [], t);
        c.check(s);
      }
    }
    expect(c.checked).toBeGreaterThan(50);
    expect(c.bad.slice(0, 6)).toEqual([]);
  });

  it('beside a split, belong to the half on whose side they stand: Ed’s run of 2026-12-14 (seed 60630, to 209 s)', () => {
    const replay = decodeReplay(ED_CODE);
    const arches = archesOn(replay.rules ?? RULES, !!replay.puzzle);
    const t = { ...tuning, ...olderRules(replay.rules ?? RULES), hyperspacePuzzle: !!replay.puzzle, hyperspaceArches: arches, hyperspaceSpeed: arches, startScore: replay.startScore, laneCount: replay.laneCount };
    const r = new Replayer(replay, t);
    const c = sideChecker();
    const reached = new Set<number>();
    const inLanes: string[] = [];
    let tree667: Planting | undefined;
    while (r.done < replay.steps) {
      r.stepOnce();
      const s = r.state;
      c.check(s);
      tree667 ??= s.plantings?.find((p) => p.id === 667);
      for (const pl of s.plantings ?? []) {
        if (pl.poles || reached.has(pl.id) || pl.d > s.dist || pl.away !== undefined) continue;
        reached.add(pl.id);
        const hw = (pl.lanes ?? 1) / 2;
        const rd = roadAt(s, pl.d);
        if (pl.x + hw > rd.left - 0.5 - TREE_CLEAR + 1e-6 && pl.x - hw < rd.right + 0.5 + TREE_CLEAR - 1e-6) inLanes.push(`tree ${pl.id}`);
      }
    }
    // (the run as Ed had it: the pause where his debug line was taken)
    expect(Math.round(r.state.dist)).toBe(32675);
    expect(c.checked).toBeGreaterThan(20);
    expect(c.bad).toEqual([]);
    expect(inLanes).toEqual([]);
    // the tree he passed: planted by the right half's wave out on the left, now the left half's, so it stayed put
    expect(tree667?.half).toBe('left');
  });
});

const ED_CODE = 'WE63Y DC000 00080 00000 94240 8F45S 7P4W2 J05N0 H0KQ2 6VGQ8 S0KS9 RJAJB 6304J GN48D M0GH9 8MR2A 552Z0 THN36 6M5C3 G70A0 500K1 63366 4XH80 FSXJH RYGV8 84NR2 85G3G 5F1K1 4KN7G A07R6 GWSXJ H8THN 3W7CW 9S3H7 6EMD0 THV5Y 0XH98 4668C 8RHH3 AE0VS QKJ3A 60B9R 3G6YE 4W9TH X34E8 X0SHQ 38DWY 05C3Y 7RM01 7GDRF S8G32 HM160 K0WKN 7G1BH 4Z0R4 11GMC F4DRV 1M13K H6WDW X8T1K 3E6MD 0TKJ7 06GCR SHK34 EGX9R 3K76E 0ME7C ERXHM 74E4V SS28P 704NJ FDE1X S06Z5 F5Q07 MWSA7 2B6NR XHN72 DMXPZ PDC24 3TFRW 8VKH3 6E8D9 490HC C8RHF 14HWS 86S9R J8G2E 3A1Z6 C9NVQ Q4SK4 5TKRS 76MHT XXS8C DQJ63 A2217 08EE4 W9PJH 99B5W 68DGR 1YSKP G055S YDYSF 6H0RH J2Y68 FP95Y G9C4W 1K883 45QQ2 Z7M7T W0CY';
