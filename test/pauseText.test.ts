/**
 * The pause screen's debug text never throws (Ed's iPhone froze on the pause screen in hyperspace, 2026-12-08:
 * "TypeError: undefined is not an object (evaluating 't.trio[1]')"). The text named a three-lane titan's middle
 * lane for every obstacle ahead, three-lane or not (PR #162's arch label); any ordinary thing among the nearest four
 * made it throw.
 *
 * - Ed's own run, replayed past the crash, with the debug text built all the way.
 * - A soak over many seeds, in the city and in hyperspace, with every three-lane titan an arch or solid, wipeouts
 *   and swipes: the debug text and what each obstacle wears are worked out every few steps without an exception.
 */
import { describe, expect, it } from 'vitest';
import { debugLines, type DebugContext } from '../src/debugLine';
import { decodeReplay, olderRules, Replayer } from '../src/replay';
import { dressFor, dressReady } from '../src/render/obstacleCatalogue';
import { factorise } from '../src/sim/primes';
import { createState, step, STEP, trioParts, type Intent, type SimState } from '../src/sim/sim';
import { tuning } from '../src/sim/tuning';

// The debug text names the screen's size, as a browser has it.
Object.assign(globalThis, { innerWidth: 473, innerHeight: 840 });

const CONTEXT: DebugContext = {
  mode: 'play', tutorialStage: null, follow: 1, quality: 0, pixelRatio: 1, gpu: 'test', fps: 60, worstMs: 17, crossings: [], changed: [],
  replay: { off: 'test' }, near: '',
};

/** The debug text, and what every obstacle on the road wears (as the drawing asks), for this moment. */
function look(s: SimState): void {
  debugLines(s, CONTEXT);
  const present = new Set(s.obstacles.map((o) => o.id));
  for (const o of s.obstacles) {
    if (o.kind === 'rider' || o.kind === 'pole') continue;
    const partnerHere = o.trio ? trioParts(o).every((id) => present.has(id)) : o.pair !== undefined ? present.has(o.pair) : false;
    const wall = o.wall === undefined ? undefined : s.walls.find((w) => w.id === o.wall);
    dressReady(o, partnerHere, wall);
    dressFor(o, partnerHere, wall);
  }
}

/** Ed's run on build b4eb149 (seed 91687, from 536,870,912 into hyperspace), as his pause screen gave it. */
const ED = '42XH7 00000 20000 017JP K213W AH7GA D0QC7 G702B JW84V 6R8K2 391YJ M9DGX 9XHA2 GDWWG R1C6W 6RD1R 1G3MD GTGR1 F6T7M B8QKH 6MAV1 9HH72 7CC9Q KB762 26YDW BSNHF 3Y5RX RQ3C6 WD8MJ 237W2 13WDC C8B4B SP3R3 05CBG Q2SSY 2NGSK F4A6P J';

describe('the pause screen\'s debug text', () => {
  it('never throws on Ed\'s run, replayed past where it froze', () => {
    const replay = decodeReplay(ED.replace(/ /g, '-'));
    expect(replay.seed).toBe(91687);
    // (on the rules it was made on: the city's speed as it was then, rules 24 and on flattening its top)
    const r = new Replayer(replay, { ...tuning, speedTopFactor: olderRules(replay.rules ?? 0).speedTopFactor ?? tuning.speedTopFactor, startScore: replay.startScore, laneCount: replay.laneCount });
    let looked = 0;
    while (!r.finished) {
      r.stepOnce();
      if (r.done % 10 === 0) {
        look(r.state);
        looked++;
      }
    }
    look(r.state);
    // It reached the pause it was copied at: in hyperspace, about 9.3 km along.
    expect(r.state.dist).toBeGreaterThan(9000);
    expect(r.state.hyperspace.length).toBeGreaterThan(0);
    expect(looked).toBeGreaterThan(300);
    // And it names a titan's lanes, or an arch's passage, without a partner's id to hand.
    const titanAhead = r.state.obstacles.find((o) => o.trio);
    if (titanAhead) expect(debugLines(r.state, CONTEXT).join('\n')).toContain('titan');
  });

  it('never throws over many seeds, in the city and in hyperspace, arches on (a soak)', () => {
    // Every titan that can span three lanes does; half of those are arches; numbers among the titans, at a million,
    // just under a billion (riding on into hyperspace) and near the ceiling.
    const t = { ...tuning, threeLaneChance: 1, threeLaneOpen: 1, titanArches: 0.5 };
    const runs: [number, number, 'index' | 'log'][] = [];
    for (let seed = 1; seed <= 6; seed++) runs.push([seed, 200, 'index'], [seed + 20, 1000003, 'log'], [seed + 40, 999999937, 'log'], [seed + 60, 4500000000001335, 'log']);
    let looks = 0;
    let arches = 0;
    let hyper = 0;
    for (const [seed, score, levelScale] of runs) {
      const tt = { ...t, levelScale, startScore: score };
      const s = createState(seed, tt);
      for (let i = 0; i < 90 / STEP; i++) {
        // Hold the number, but let wipeouts happen now and then (every other run).
        if (seed % 2 === 0) s.alive = true;
        if (s.alive && s.score < score / 4) {
          s.score = score;
          s.factors = factorise(score);
        }
        const intents: Intent[] = i % 53 === 0 ? [{ type: 'lane', dir: (i / 53) % 3 === 0 ? 1 : -1 }] : i % 211 === 0 ? [{ type: 'shift', delta: 1, side: 0 }] : [];
        step(s, intents, tt);
        if (i % 7 === 0) {
          look(s);
          looks++;
          if (s.obstacles.some((o) => o.arch)) arches++;
          if (s.hyperspace.some((h) => s.dist >= h.from && s.dist < (h.to ?? Infinity))) hyper++;
        }
      }
    }
    expect(looks).toBeGreaterThan(5000);
    expect(arches).toBeGreaterThan(50);
    expect(hyper).toBeGreaterThan(300);
  }, 120000);
});
