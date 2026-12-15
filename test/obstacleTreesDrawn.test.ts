import { describe, expect, it } from 'vitest';
import { createState, roadView, step, STEP, type AuxRoad, type Planting, type SimState } from '../src/sim/sim';
import { archesOn, decodeReplay, olderRules, Replayer, RULES } from '../src/replay';
import { tuning } from '../src/sim/tuning';
import { factorise, nextPrime } from '../src/sim/primes';
import { groveX, isObstacleTree, type GroveXScene } from '../src/render/groveX';

// Ed, 2026-12-14: "I wiped out for unclear reasons". Seed 18711 at t 335.65 s: both bikes rode into a crystal tree on
// the ribbon (poles 781 and 782) that was never drawn. The drawing took it for a tree on a joining road (the merge after
// the next split, 587 m on), though that split was still ahead and its branch was the road being ridden. Ed, question
// 646: "yes" to: a tree that can hit you is always drawn, and a joining road hides scenery only past its split.
const ED_CODE = 'WEQ5J 5WJG2 5ZZ89 661VN QZEE8 745J1 S3CJ6 YGGHX JJP83 50241 8CNEX KMRMC NR1PS 8RX9C G4C1K 95V0N W3M1R 0YWJR JAJ70 709Z9 5G0J4 XHP2R 0XG5T J9P1X SRJDG 10H3D RACF8 XGWSA M72BE 1DJ2D 4JB3J 70AHS 164XG GGXG4 31M1M 3T4NM JC0VS 4A2Y6 09R2B 9YKE5 V1K32 3H72D RQ2FW GQ50P 7CK57 50J96 7C421 KS5T0 HGYG2 ER765 8KP5E 0AC15 8414G 4JA1G 305G2 P2J85 W76B7 5SHN0 GW6GE 0JW2D T9AGD 82W3B 5WHJ1 Z1D0W 4KQ3F 4844N 823HD 1R3N4 99500 S0B0V H3FEP 4KSAR 3AJJG 84C09 4124X 9Q3B7 2A218 1F301 X9P3N 05QGX 0HHW3 J3860 BRQHF 0WK22 2H0BC ZGX1R 3PFW5 DT62W 5GA06 HS2XZ D5CGY B8C8Z HJ367 85QJV BWF0X GQGJP 8NM4E WCR9R CRA34 WJ2VJ 3M92H P346Q 4AJK3 RDMX9 RKG7B KCCG0 4M70E 1X1V7 PEGD8 B8WSQ HK34E 0V9Q3 QSAPH 8XGJ8 QKM7T 2954G P99R5 AB650 WDWTF 3T307 2ECCG PHD13 1VAWD 7';

/** The harshest drawing: every side road drawn right on top of yours (World.awayShift 0), lanes as metres. */
const scene = (s: SimState): GroveXScene => ({
  forkD: s.fork ? s.fork.d : null, aux: roadView(s).aux, awayShift: () => 0, laneToX: (l) => l,
});

/** How far ahead the grove shows a tree (grove.ts groveKnobs.plantAt). */
const SHOWN_FROM = 650;

/** Every obstacle tree the riders approach, each step, is given a place (never hidden): the ones that were not, and how many were checked. */
function approach(s: SimState, hidden: string[], checked: Set<number>): void {
  const c = scene(s);
  for (const pl of s.plantings ?? []) {
    const ahead = pl.d - s.dist;
    if (!isObstacleTree(pl) || ahead < 0 || ahead > SHOWN_FROM) continue;
    checked.add(pl.id);
    if (groveX(pl, c) === null) hidden.push(`tree ${pl.id} at ${ahead.toFixed(0)} m`);
  }
}

describe('a tree that can hit you is always drawn', () => {
  it('in Ed’s run (seed 18711), every obstacle tree all the way in, the one he hit with a joining road ahead of it', () => {
    const replay = decodeReplay(ED_CODE.replace(/\s+/g, ''));
    const arches = archesOn(replay.rules ?? RULES, !!replay.puzzle);
    const t = { ...tuning, ...olderRules(replay.rules ?? RULES), hyperspacePuzzle: !!replay.puzzle, hyperspaceArches: arches, hyperspaceSpeed: arches, startScore: replay.startScore, laneCount: replay.laneCount };
    const r = new Replayer(replay, t);
    const hidden: string[] = [];
    const checked = new Set<number>();
    let joinBefore = false;
    while (r.done < replay.steps) {
      r.stepOnce();
      const s = r.state;
      approach(s, hidden, checked);
      // (the case of the wipeout: a joining road within reach beyond the tree, its split still ahead of the tree)
      const tree = s.plantings?.find((p) => p.id === 781);
      if (tree && tree.d > s.dist && roadView(s).aux.some((a) => a.kind === 'join' && a.fork && a.d > tree.d && a.d - tree.d < 700 && a.fork.d > tree.d)) joinBefore = true;
    }
    // (the run as Ed had it: the wipeout on tree 781, and the pause after the respawn)
    expect(r.state.respawns).toBe(1);
    expect(Math.round(r.state.dist)).toBe(30699);
    expect(checked.has(781)).toBe(true);
    expect(joinBefore).toBe(true);
    expect(hidden).toEqual([]);
  });

  it('over many seeds through hyperspace, never hidden while the riders approach it', () => {
    const hidden: string[] = [];
    const checked = new Set<number>();
    for (let seed = 1; seed <= 8; seed++) {
      const t = { ...tuning, hyperspaceArches: true, hyperspacePuzzle: true, hyperspaceSpeed: true, startScore: 10000000019, noHits: true, encounters: false };
      const s = createState(seed, t);
      const seconds = 50;
      for (let i = 0; i < Math.round(seconds / STEP); i++) {
        // (the number climbing from hyperspace's entry to past the transition, as treesOffRibbon does)
        const n = nextPrime(Math.round(10 ** (10 + 3.6 * ((i * STEP) / seconds))));
        s.score = n;
        s.factors = factorise(n);
        step(s, [], t);
        approach(s, hidden.length < 5 ? hidden : [], checked);
      }
    }
    expect(checked.size).toBeGreaterThan(30);
    expect(hidden).toEqual([]);
  });
});

describe('a scenery tree is hidden on a side road only where it has left your road', () => {
  const join: AuxRoad = { kind: 'join', d: 1000, left: -6, right: -1, side: -1, level: 1, fromLevel: 1, fork: { d: 500, level: 1 } } as AuxRoad;
  const c: GroveXScene = { forkD: 500, aux: [join], awayShift: () => 0, laneToX: (l) => l };
  const tree = (d: number, poles?: number[]): Planting => ({ id: 1, d, x: -3, p: 0.4, lanes: 1, ...(poles ? { poles } : {}) });
  it('before the split that makes the joining road, its branch is your road: drawn', () => {
    expect(groveX(tree(400), c)).toBe(-3);
  });
  it('past the split, on the joining road before it joins: hidden', () => {
    expect(groveX(tree(700), c)).toBeNull();
  });
  it('an obstacle tree there is drawn all the same', () => {
    expect(groveX(tree(700, [5]), c)).toBe(-3);
  });
});
