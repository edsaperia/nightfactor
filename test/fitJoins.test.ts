/**
 * Your own branch coming in drawn only as your road, where the rules planned its joining road a lane wider (Ed, 2026-12-15, question
 * 647; src/render/curveAway.ts fitJoins). At a fork the branch not taken has a joining road on its inner side that stands
 * for the branch you took; where the rules planned it wider than that branch it failed joinsRoad and was drawn as the
 * other branch's road, swinging in across your lanes with its hatched seam and barrier (Ed's seed 18711, 30,650–30,700 m).
 */
import { describe, expect, it } from 'vitest';
import { fitJoins, joinsRoad } from '../src/render/curveAway';
import { decodeReplay, olderRules, Replayer } from '../src/replay';
import { createState, roadView, step, type AuxRoad, type RoadSegment, type SimState } from '../src/sim/sim';
import { tuning } from '../src/sim/tuning';

/** Ed's run, seed 18711, as his pause screen gave it (build 82cc5ab). */
const ED = 'WEQ5J-5WJG2-5ZZ89-661VN-QZEE8-745J1-S3CJ6-YGGHX-JJP83-50241-8CNEX-KMRMC-NR1PS-8RX9C-G4C1K-95V0N-W3M1R-0YWJR-JAJ70-709Z9-5G0J4-XHP2R-0XG5T-J9P1X-SRJDG-10H3D-RACF8-XGWSA-M72BE-1DJ2D-4JB3J-70AHS-164XG-GGXG4-31M1M-3T4NM-JC0VS-4A2Y6-09R2B-9YKE5-V1K32-3H72D-RQ2FW-GQ50P-7CK57-50J96-7C421-KS5T0-HGYG2-ER765-8KP5E-0AC15-8414G-4JA1G-305G2-P2J85-W76B7-5SHN0-GW6GE-0JW2D-T9AGD-82W3B-5WHJ1-Z1D0W-4KQ3F-4844N-823HD-1R3N4-99500-S0B0V-H3FEP-4KSAR-3AJJG-84C09-4124X-9Q3B7-2A218-1F301-X9P3N-05QGX-0HHW3-J3860-BRQHF-0WK22-2H0BC-ZGX1R-3PFW5-DT62W-5GA06-HS2XZ-D5CGY-B8C8Z-HJ367-85QJV-BWF0X-GQGJP-8NM4E-WCR9R-CRA34-WJ2VJ-3M92H-P346Q-4AJK3-RDMX9-RKG7B-KCCG0-4M70E-1X1V7-PEGD8-B8WSQ-HK34E-0V9Q3-QSAPH-8XGJ8-QKM7T-2954G-P99R5-AB650-WDWTF-3T307-2ECCG-PHD13-1VAWD-7';

/** the rules before 30 (fitJoins is kept for their replays) */
const T29 = { ...tuning, joinsFromBranch: false };
const before = (a: AuxRoad, road: readonly RoadSegment[]) => road.filter((r) => r.d < a.d).pop();
/** a joining road lying over your road just before it merges, on your level */
const overYours = (a: AuxRoad, road: readonly RoadSegment[]) => {
  const b = before(a, road);
  return a.kind === 'join' && !!b && b.level === a.level && a.left <= b.right && a.right >= b.left;
};

describe('a joining road over your own branch is drawn as your road, not as a road of its own (question 647)', () => {
  it('on Ed\'s run at about 30,650 to 30,700 m: your branch, not a road swinging in across it', () => {
    const replay = decodeReplay(ED);
    const t = { ...tuning, hyperspacePuzzle: !!replay.puzzle, hyperspaceArches: !!replay.puzzle, hyperspaceSpeed: !!replay.puzzle, startScore: replay.startScore, laneCount: replay.laneCount, ...olderRules(replay.rules!) };
    const r = new Replayer(replay, t);
    let checked = 0;
    while (!r.finished) {
      r.stepOnce();
      const s = r.state;
      if (s.dist < 30650 || s.dist > 30700) continue;
      const view = roadView(s);
      const raw = view.aux.find((a) => a.kind === 'join' && a.d > 31000 && a.side < 0)!;
      // (as the rules plan it: a lane wider than your branch, so not taken for yours)
      expect([raw.left, raw.right]).toEqual([-6, -1]);
      expect(joinsRoad(raw, view.road)).toBe(false);
      const fitted = fitJoins(view.aux, view.road);
      // not drawn again over your branch; the branch not taken (the split) and the road really merging in still drawn
      expect(fitted).not.toContain(raw);
      expect(fitted.some((a) => a.kind === 'split')).toBe(true);
      const merging = fitted.find((a) => a.kind === 'join' && a.d === raw.d)!;
      expect([merging.left, merging.right, merging.side]).toEqual([0, 2, 1]);
      expect(joinsRoad(merging, view.road)).toBe(true);
      checked++;
    }
    expect(checked).toBeGreaterThan(30);
  });

  it('wherever the rules plan one, at the branch\'s width or another, it is not drawn over your road; nothing else changes', () => {
    let mismatched = 0;
    let forks = 0;
    for (const flatten of [true, false]) for (const seed of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]) {
      // (on the rules before 30, which planned the branch not taken's inner joining road at its own width, so some come
      // out at another width than your branch, as on Ed's run; since rules 30 they are your branch's: joinsFromBranch.test)
      const s: SimState = createState(seed, { ...T29, startScore: 30 });
      const seen = new Set<string>();
      for (let i = 0; i < 60 * 150; i++) {
        s.alive = true;
        // Every fork flat, as the rules plan one near hyperspace (sim.ts: rampTo = the road's level), where both
        // branches and their joining roads stay on your level: the case on Ed's run. (A fork that changes level has
        // the branch not taken, and its joining road, on another level: a separate road, untouched below.)
        if (s.fork && flatten && s.fork.d > s.dist + 50) s.fork.rampTo = s.fork.level;
        // now and then a lane change, so both branches get taken
        step(s, i % 211 === 0 ? [{ type: 'lane', dir: i % 422 === 0 ? 1 : -1 }] : [], T29);
        if (i % 30) continue;
        const view = roadView(s);
        const fitted = fitJoins(view.aux, view.road);
        // splits (the branch not taken, which bends away) and roads really coming in from the side: as they were
        expect(fitted).toEqual(view.aux.filter((a) => !overYours(a, view.road)));
        for (const a of view.aux) {
          if (!overYours(a, view.road)) continue;
          // your own branch coming in: not drawn again over it
          expect(fitted).not.toContain(a);
          const key = `${a.d}:${a.left}:${a.right}`;
          if (seen.has(key)) continue;
          seen.add(key);
          forks++;
          const b = before(a, view.road)!;
          if (a.left !== b.left || a.right !== b.right) mismatched++;
        }
      }
    }
    expect(forks).toBeGreaterThan(5);
    // (and some of them at another width than the branch, as on Ed's run)
    expect(mismatched).toBeGreaterThan(0);
  });
});
