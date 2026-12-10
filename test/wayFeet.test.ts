import { describe, expect, it } from 'vitest';
import { decodeReplay, olderRules, Replayer } from '../src/replay';
import { footOpenWhenMet, roadAt, type Obstacle } from '../src/sim/sim';
import { tuning, type Tuning } from '../src/sim/tuning';

// Ed, 2026-12-10 ("Unfair"): seed 4753, build 1f0762c (rules 15). A lone 22 on a four-lane road (lanes 2 to 5) met row 109:
// a van of 31 in lane 2 and a two-lane mech over lanes 4 and 5 whose foot stomped into lane 4 at 63 m, leaving lane 3. A
// 29 rider (#258, row 108) had swerved into lane 3 before the stomp, the foot then not yet down (so lane 4 still counted
// open), and when it came down the rider held back in lane 3, 13 m short of the row: every lane shut, and a wipeout.
const ED = 'WZ52J 69G14 J98DC 28RPH 7VXVF J0S4C GP834 1J1VX J1S1W V6974 FJR54 C5M08 0FGMR 647AB 65KGG G2R0F C140M WA04J R3FG5 Y2CC1 G9V3J 6WF0D 0R0J1 AC18R M43E0 QWKPJ CGB51 61G09 5S2ER SB4Z6 WCG6X XZVXQ ZF6AM MG64Y H9CNA 261K0 8GAF5 FGGEX CX8S0 Q8695 WG432 2FCK1 HY3J8 Q2BY1 H2492 DT2W3 E377R BG0QR JCGDT 70V15 C1F2Y 8684V 0MW8Z M291M 0Y161 1YJHR S0402 863F5 9JAC9 ARE4H JC3B2 4T05P J5XJ8 M261X JPS4B 3RDM1 0BFEX XZS0D ZVXQV D6JX4';
const RIDER = 258;
const MECH = 262;

/**
 * Ed's run until the bikes are 15 m from the mech; `from` seconds on, tuning.wayFeet as given (before that, the rules it
 * was made on). The lanes the 29 rode in from then, the road there, and what stood in lane 3 within 20 m short of the row.
 */
function edsRun(wayFeet: boolean, from = 214) {
  const replay = decodeReplay(ED);
  const t: Tuning = { ...tuning, hyperspacePuzzle: !!replay.puzzle, startScore: replay.startScore, laneCount: replay.laneCount, ...olderRules(replay.rules!) };
  const r = new Replayer(replay, t);
  const riderLanes = new Set<number>();
  while (r.done < replay.steps) {
    if (r.state.time >= from) t.wayFeet = wayFeet;
    r.stepOnce();
    const s = r.state;
    const rider = s.obstacles.find((o) => o.id === RIDER);
    if (rider && s.time >= from) riderLanes.add(Math.round(rider.lane));
    const mech = s.obstacles.find((o) => o.id === MECH);
    if (mech && mech.d - s.dist < 15) {
      const lane3 = s.obstacles.filter((o) => Math.abs(o.lane - 3) < 0.6 && o.d < mech.d && mech.d - o.d < 20);
      return { riderLanes: [...riderLanes].sort(), road: roadAt(s, mech.d), score: s.score, mech, lane3 };
    }
  }
  throw new Error('never reached the mech');
}

describe('a rider or car keeping the last lane through judges a foot as it will be when you meet it (tuning.wayFeet)', () => {
  it('counts a stomp to come as shut and a lift to come as open, whether the foot has moved yet or not', () => {
    const at = (kind: 'stomp' | 'lift', done: boolean): Pick<Obstacle, 'foot' | 'lane'> => ({ lane: 4, foot: { kind, lane: 4, done } });
    expect(footOpenWhenMet(at('stomp', false))).toBe(false);
    expect(footOpenWhenMet(at('stomp', true))).toBe(false);
    expect(footOpenWhenMet(at('lift', false))).toBe(true);
    expect(footOpenWhenMet(at('lift', true))).toBe(true);
    expect(footOpenWhenMet({ lane: 5, foot: { kind: 'stomp', lane: 4, done: false } })).toBe(false);
    expect(footOpenWhenMet({ lane: 3 })).toBe(false);
  });

  it('Ed\'s run, on the rules it was made on: the 29 rides up lane 3, the one lane the stomp leaves, and stops there', () => {
    const replay = decodeReplay(ED);
    expect(replay.rules).toBe(15);
    expect(olderRules(17).wayFeet).toBe(false);
    const { riderLanes, road, score, mech, lane3 } = edsRun(false);
    expect(score).toBe(22);
    expect(road).toMatchObject({ left: 2, right: 5 });
    expect(mech.foot).toEqual({ kind: 'stomp', lane: 4, done: true });
    expect(riderLanes).toEqual([2, 3]);
    expect(lane3.map((o) => o.id)).toEqual([RIDER]);
  });

  it('with the rule, the 29 stays in lane 2 and lane 3 is open to the row', () => {
    const { riderLanes, road, lane3 } = edsRun(true);
    expect(road).toMatchObject({ left: 2, right: 5 });
    expect(riderLanes).toEqual([2]);
    expect(lane3).toEqual([]);
  });
});
