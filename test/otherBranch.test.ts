/**
 * Ed's invisible obstacle (2026-12-07: "I just hit an invisible obstacle"). After a fork, the branch you did
 * not take stays in the side roads until it is 500 m behind, and the view drew anything in its lanes beyond
 * the fork as on that branch: bending away with it, and hidden once it had gone. But lane numbers carry on
 * across the corridor, so when your own joining road merges in on that side its lanes have the old branch's
 * numbers, and obstacles there, in play, were hidden. In Ed's run (seed 40455) he took the right branch at
 * 4295 m (lanes 3 to 6), the joining road came in on the left (lanes -1 to 2), and a burnt car (#162, a 19,
 * lane 2) at 4795 m was hidden all the way in, and hit.
 *
 * The rule now (`onOtherBranch`): only what the rules have on the other branch is drawn on it. Checked here
 * on Ed's replay, and on long seeded runs with a restless bot: nothing that hits you is drawn on a branch
 * you did not take, in the frame before the hit, and after the roads join nothing on your road is drawn on
 * the old branch, so nothing is hidden and then pops into view when the rules forget that branch.
 */
import { describe, expect, it } from 'vitest';
import { createState, roadView, step, type AuxRoad, type Intent, type Obstacle, type SimEvent, type SimState } from '../src/sim/sim';
import { tuning } from '../src/sim/tuning';
import { isPrime } from '../src/sim/primes';
import { range } from '../src/sim/rng';
import { CITY_ONLY, decodeReplay, Replayer } from '../src/replay';
import { otherBranchOf } from '../src/render/otherBranch';

/** Ed's pause screen, build 4c2fbe8 (read off reference/invisible-obstacle-pause.png on claude/bug-reference). */
const ED =
  '65E0Y 9AA5X 0H2B8 RJZF9 Q3E5D 1F306 C2EKR 5Q2Q0 AG50A B11G9 PBS1B 2410B P3B58 0WSDR 4JB11 6JPGA B6GAH 7BJFV ' +
  'QGHM7 F4NJ2 S0WAJ AKS7C JHX2A 7JESK W6P08 QJBS3 XYS0C HPBZ4 FK172 BP2Y6 C3PHH S5WR6 8F4BK KS2CM Y46TY DMTHP ' +
  'CJPAB 4DP88 8D828 JME9N JRJ42 JM8YG THQKD 6J940 P1D2M 326Y9 088W4 82D48 J1A2X 18RKV GF6AY 5PJS0 QHC2Y 5WAYY ' +
  'DSV3P TRFP';

/** The old rule, before the fix: any split side road whose lanes it is in, beyond the fork. */
function oldRule(aux: readonly AuxRoad[], o: Obstacle): boolean {
  return aux.some((a) => a.kind === 'split' && o.d >= a.d - 1 && o.lane >= a.left - 0.5 && o.lane <= a.right + 0.5);
}

/** Every obstacle the view would draw this frame (as view.ts hands them over), and whether each is on a branch you did not take. */
function judge(s: SimState): Map<number, { now: boolean; old: boolean }> {
  const aux = roadView(s).aux;
  const out = new Map<number, { now: boolean; old: boolean }>();
  for (const o of [...s.obstacles, ...s.offRoad]) out.set(o.id, { now: otherBranchOf(s, aux, o) !== null, old: oldRule(aux, o) });
  return out;
}

function lcg(seed: number): () => number {
  let x = (seed * 2654435761) >>> 0 || 1;
  return () => {
    x = (Math.imul(x, 1664525) + 1013904223) >>> 0;
    return x / 4294967296;
  };
}

/**
 * Ed's run was recorded under "ramps need primes" (taken out on 2026-12-07, question 481): he jumped a 3 into a 4 at
 * 1,536 m, and from then until he swiped no new ramp was placed. Replayed without it, ramps come where they did not
 * and his run goes another way. This puts the old rule back for this replay alone, after each step, as it was: while a
 * bike carries a composite number no ramp is placed (and, as the hold began, ramps beyond the old horizon were taken
 * back); once every bike is prime again the next comes a usual gap on.
 */
function oldRampHold(s: SimState, t: typeof tuning): () => void {
  let held = false;
  return () => {
    if (s.factors.some((b) => !isPrime(b.p))) {
      if (!held && t.rampRunupClear > 0) {
        const horizon = s.dist + t.spawnAhead + t.rampClear + 20;
        s.ramps = s.ramps.filter((x) => x.passed || x.d <= horizon);
      }
      held = true;
      s.nextRampD = Infinity;
    } else if (held) {
      held = false;
      const last = s.ramps.length ? s.ramps[s.ramps.length - 1].d : -Infinity;
      s.nextRampD = Math.max(s.dist, last) + range(s.rampRng, t.rampMinGap, t.rampMaxGap);
    }
  };
}

function botIntents(rand: () => number, s: SimState): Intent[] {
  const out: Intent[] = [];
  const r = rand();
  if (r < 0.025) out.push({ type: 'lane', dir: -1 });
  else if (r < 0.05) out.push({ type: 'lane', dir: 1 });
  const q = rand();
  if (q < (s.score < 400 ? 0.03 : 0.012)) out.push({ type: 'shift', delta: 1, side: rand() < 0.5 ? -1 : 1 } as Intent);
  else if (q < 0.04) out.push({ type: 'shift', delta: -1, side: 0 } as Intent);
  return out;
}

describe('nothing that hits you is drawn on the branch you did not take', () => {
  it("Ed's run: the burnt car #162 is drawn on his road all the way in (the old rule hid it)", () => {
    const r = decodeReplay(ED);
    // Recorded before the log scale (2026-12-07): replayed with the primes picked by place among the primes, as then
    // (and before moving traffic, 2026-12-10: the 19 it hit is a car that would now drive; and before long vehicles on a diagonal, and riders keeping the last lane through, rules 14).
    const t = { ...tuning, ...CITY_ONLY, levelScale: 'index' as const, bigVariety: 0, carTraffic: 0, wideVehicles: 0, diagonalPairs: 0, riderKeepsWay: false, passable: false, wideKeepsOpen: false, startScore: r.startScore, laneCount: r.laneCount };
    const p = new Replayer(r, t);
    const holdRamps = oldRampHold(p.state, t);
    let hit: Obstacle | null = null;
    let seenNow = 0;
    let seenOld = 0;
    while (!p.finished) {
      const before = judge(p.state);
      const car = before.get(162);
      if (car) {
        if (car.now) seenNow++;
        if (car.old) seenOld++;
      }
      const { events } = p.stepOnce();
      holdRamps();
      for (const e of events) {
        if (e.type !== 'hit') continue;
        expect(before.get(e.obstacle.id)?.now, `#${e.obstacle.id} drawn on the other branch as it hit`).toBe(false);
        if (e.obstacle.id === 162) hit = e.obstacle;
      }
    }
    // It is the hit Ed saw: a 19, lane 2, on the road after the fork at 4295 m, whose joining road came in on the left.
    expect(hit).not.toBeNull();
    expect(hit!.level).toBe(19);
    expect(hit!.lane).toBe(2);
    expect(seenOld).toBeGreaterThan(100);
    expect(seenNow).toBe(0);
  });

  it('long seeded runs: every hit was drawn on your road the frame before', () => {
    let hits = 0;
    let oldHidden = 0;
    let forks = 0;
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const s = createState(seed, tuning);
      const rand = lcg(seed);
      for (let i = 0; i < 30000; i++) {
        const before = judge(s);
        const events: SimEvent[] = step(s, botIntents(rand, s), tuning);
        for (const e of events) {
          if (e.type === 'fork') forks++;
          if (e.type !== 'hit') continue;
          hits++;
          const j = before.get(e.obstacle.id);
          if (j?.old) oldHidden++;
          expect(j?.now, `seed ${seed} step ${i}: #${e.obstacle.id} drawn on the other branch as it hit`).toBe(false);
        }
      }
    }
    expect(forks).toBeGreaterThan(20);
    expect(hits).toBeGreaterThan(50);
    console.log(`otherBranch soak: ${forks} forks, ${hits} hits, ${oldHidden} of them drawn on the other branch by the old rule`);
  }, 60000);

  // Ed, 2026-12-07: "obstacles suddenly appear or are invisible after when the roads join". The same cause: hidden
  // with the old branch, then popping into view, often close ahead, the moment the rules forgot it (500 m past the fork).
  it('after the roads join, nothing on your road is drawn on the old branch, so nothing pops in', () => {
    let oldHidden = 0;
    let oldPops = 0;
    let looked = 0;
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const s = createState(seed, tuning);
      const rand = lcg(seed);
      let prevOld = new Set<number>();
      for (let i = 0; i < 30000; i++) {
        const aux = roadView(s).aux;
        const nowOld = new Set<number>();
        // No fork coming: every obstacle in the state's list is on your road.
        if (!s.fork) {
          for (const o of s.obstacles) {
            const ahead = o.d - s.dist;
            if (ahead < 0 || ahead > 250) continue;
            looked++;
            expect(otherBranchOf(s, aux, o), `seed ${seed} step ${i}: #${o.id} ${ahead.toFixed(0)} m ahead drawn on the old branch`).toBeNull();
            if (oldRule(aux, o)) {
              nowOld.add(o.id);
              oldHidden++;
            } else if (prevOld.has(o.id)) oldPops++;
          }
        }
        prevOld = nowOld;
        step(s, botIntents(rand, s), tuning);
      }
    }
    expect(looked).toBeGreaterThan(100000);
    // The old rule did it often in these runs (191 pop-ins), so the check above has something to catch.
    expect(oldPops).toBeGreaterThan(50);
    console.log(`otherBranch after the join: old rule hid ${oldHidden} obstacle-frames on your road, ${oldPops} popped in`);
  }, 60000);
});
