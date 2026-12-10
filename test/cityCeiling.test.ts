/**
 * Ed's run of 2026-12-10 (build e6b10ec, #298, hyperspace moved to a trillion): "I jumped straight from the city to
 * the end". He rode a power of two up the ramps (16, 81, 256 = 2^8, ... 2^32 = 4,294,967,296, still the city now),
 * and the next ramp took the 2 to a 3: 3^32 = 1,853,020,188,851,841, past a trillion and only about four times
 * below the ceiling in one jump. The strip's start is placed hyperspaceAhead (720 m) on or further (past a fork's merge
 * or a river crossing), and a city ramp already standing before it stays a ramp: the 3's +1 there (4^32) would pass
 * 2^53 - 1, so with provedOn 'pushed' the ramp proves it, in the city, before hyperspace is ever reached. On the
 * billion's rules 2^32 was already hyperspace, whose shape rows a single bike never fits, so this could not happen.
 */
import { describe, expect, it } from 'vitest';
import { bikeLanes, createState, step, type SimEvent } from '../src/sim/sim';
import { tuning, type Tuning } from '../src/sim/tuning';

const T: Tuning = { ...tuning, hyperspacePuzzle: true, forks: false, smashWalls: false, riderChance: 0 };

describe("Ed's city-to-the-end run (3^32 in the city, a ramp before the strip)", () => {
  it('the strip is placed ahead, a city ramp still stands before it, and riding over it ends the run in the city', () => {
    const s = createState(1, { ...T, startScore: 3 ** 32 });
    s.obstacles = [];
    s.nextRowD = Infinity;
    s.ramps = [];
    s.nextRampD = Infinity;
    // The first step places the strip's start (the number is past a trillion).
    step(s, [], T);
    expect(s.hyperspace).toHaveLength(1);
    const from = s.hyperspace[0].from;
    expect(from).toBeGreaterThan(s.dist + 600);
    // A ramp standing before it, in the bike's lane: the city's own, as Ed's was.
    s.ramps.push({ id: ++s.rampCount, lane: bikeLanes(s)[0], d: s.dist + 300, runup: 1, passed: false });
    const events: SimEvent[] = [];
    for (let i = 0; i < 60 * 5 && !s.proved; i++) events.push(...step(s, [], T));
    expect(s.dist).toBeLessThan(from);
    expect(events.filter((e) => e.type === 'proved')).toEqual([{ type: 'proved', score: 3 ** 32, how: 'pushed' }]);
  });
});
