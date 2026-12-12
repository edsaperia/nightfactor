import { describe, expect, it } from 'vitest';
import { decodeReplay, LARGER_RULES, olderRules, Replayer, RULES, stateCheck } from '../src/replay';
import { createState, headingFor, step, type Bike, type SimEvent, type SimState } from '../src/sim/sim';
import { factorise } from '../src/sim/primes';
import { tuning, type Tuning } from '../src/sim/tuning';

// At a fork, the branch taken is the side whose bikes leave the larger number (Ed, 2026-12-11, question 604; rules 21):
// the product of the numbers of the bikes lined up for each side, riders and powers and all; the lead bike's side on a
// tie. Before rules 21, the side with more riders (question 523).

/** A state with `bikes` (lead first, the others to its right) and a fork whose divide runs just right of the lead bike. */
function atFork(bikes: Bike[], rule: 'larger' | 'majority'): SimState {
  const s = createState(1, tuning);
  s.factors = bikes;
  s.score = bikes.reduce((n, b) => n * b.p ** b.e, 1);
  s.lead = 1;
  s.leadX = 1;
  s.facing = 1;
  s.fork = {
    d: s.dist + 200, joinD: s.dist + 600, left: 0, right: 5, boundary: 1, level: 0, ramp: 'left', rampTo: 1,
    joins: { left: { side: -1, lanes: 2 }, right: { side: 1, lanes: 2 } },
    ...(rule === 'larger' ? { byLarger: true } : {}),
  };
  return s;
}

describe('the branch at a fork: the side leaving the larger number (tuning.forkLarger)', () => {
  it('11 alone against a 3 and a 2: the 11\'s side (6 is smaller), where the majority took the other', () => {
    const bikes = factorise(66);
    expect(bikes.map((b) => b.p)).toEqual([11, 3, 2]);
    expect(headingFor(atFork(bikes, 'larger'))).toBe('left');
    expect(headingFor(atFork(bikes, 'majority'))).toBe('right');
  });

  it('31 alone against a 5, a 3 and a 2: the 31\'s side (30 is smaller), where the majority took the other', () => {
    const bikes = factorise(930);
    expect(headingFor(atFork(bikes, 'larger'))).toBe('left');
    expect(headingFor(atFork(bikes, 'majority'))).toBe('right');
  });

  it('a 7 alone against a 5 and a 3: their side (15), as the majority\'s', () => {
    const bikes = factorise(105);
    expect(headingFor(atFork(bikes, 'larger'))).toBe('right');
    expect(headingFor(atFork(bikes, 'majority'))).toBe('right');
  });

  it('a pack counts its riders as its power: a 5 against a 2 carrying two riders (4) takes the 5\'s side; against three (8), the pack\'s', () => {
    expect(headingFor(atFork(factorise(20), 'larger'))).toBe('left');
    expect(headingFor(atFork(factorise(20), 'majority'))).toBe('right');
    expect(headingFor(atFork(factorise(40), 'larger'))).toBe('right');
  });

  it('on a tie, the lead bike\'s side: a jumped 6 against a 3 and a 2', () => {
    const bikes: Bike[] = [{ p: 6, e: 1, jumpedFrom: 5 }, { p: 3, e: 1 }, { p: 2, e: 1 }];
    expect(headingFor(atFork(bikes, 'larger'))).toBe('left');
    // (and the lead's side when it sits on the right of the divide)
    const s = atFork(bikes, 'larger');
    s.lead = s.leadX = 4;
    s.facing = -1;
    s.fork!.boundary = 3;
    expect(headingFor(s)).toBe('right');
  });

  it('in a run: the bikes reach the fork and those on the smaller side are lost, the score divided by them', () => {
    const t: Tuning = { ...tuning, startScore: 66 };
    const s = atFork(factorise(66), 'larger');
    const events: SimEvent[] = [];
    s.alive = true;
    for (let i = 0; i < 60 * 10 && s.fork; i++) {
      s.alive = true;
      events.push(...step(s, [], t));
    }
    expect(s.fork).toBeNull();
    expect(events.some((e) => e.type === 'fork')).toBe(true);
    expect(s.score).toBe(11);
    expect(s.factors.map((b) => b.p)).toEqual([11]);
  });

  it('is rules 21: a fork planned on older rules keeps the majority\'s rule, and an older code plays back as it was', () => {
    expect(RULES).toBeGreaterThanOrEqual(LARGER_RULES);
    expect(LARGER_RULES).toBe(21);
    expect(olderRules(LARGER_RULES - 1).forkLarger).toBe(false);
    expect(olderRules(LARGER_RULES)).not.toHaveProperty('forkLarger');
    const planned = (t: Tuning) => {
      const s = createState(3, t);
      for (let i = 0; i < 60 * 60 && !s.fork; i++) {
        s.alive = true;
        step(s, [], t);
      }
      return s.fork!;
    };
    expect(planned(tuning).byLarger).toBe(true);
    expect(planned({ ...tuning, ...olderRules(20) }).byLarger).toBeUndefined();
    // Ed's code from seed 4753 (rules 15): forks and all, it reaches the state it was recorded with.
    const code = 'WZ52J 69G14 J98DC 28RPH 7VXVF J0S4C GP834 1J1VX J1S1W V6974 FJR54 C5M08 0FGMR 647AB 65KGG G2R0F C140M WA04J R3FG5 Y2CC1 G9V3J 6WF0D 0R0J1 AC18R M43E0 QWKPJ CGB51 61G09 5S2ER SB4Z6 WCG6X XZVXQ ZF6AM MG64Y H9CNA 261K0 8GAF5 FGGEX CX8S0 Q8695 WG432 2FCK1 HY3J8 Q2BY1 H2492 DT2W3 E377R BG0QR JCGDT 70V15 C1F2Y 8684V 0MW8Z M291M 0Y161 1YJHR S0402 863F5 9JAC9 ARE4H JC3B2 4T05P J5XJ8 M261X JPS4B 3RDM1 0BFEX XZS0D ZVXQV D6JX4';
    const replay = decodeReplay(code);
    const t: Tuning = { ...tuning, hyperspacePuzzle: !!replay.puzzle, startScore: replay.startScore, laneCount: replay.laneCount, ...olderRules(replay.rules!) };
    const r = new Replayer(replay, t);
    let forks = 0;
    while (r.done < replay.steps) if (r.stepOnce().events.some((e) => e.type === 'fork')) forks++;
    expect(forks).toBeGreaterThan(2);
    expect(stateCheck(r.state)).toBe(replay.check);
  });
});
