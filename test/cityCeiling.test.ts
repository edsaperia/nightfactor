/**
 * Ed's run of 2026-12-10 (build e6b10ec, #298, hyperspace at a trillion): "I jumped straight from the city to the end".
 * He rode a power of two up the ramps (16, 81, 256 = 2^8, ... 2^32 = 4,294,967,296, the city then), and the next ramp
 * took the 2 to a 3: 3^32 = 1,853,020,188,851,841, past a trillion and only about five times below the ceiling. The
 * strip's start was placed 720 m on or further (past a fork's merge or a river crossing), a city ramp already standing
 * before it stayed a ramp, and the 3's +1 there (4^32) would pass 2^53 - 1: with provedOn 'pushed' that ramp set off
 * the ending in the city. Ed, question 568: "we should move the threshold until this doesn't happen anymore"; "surely
 * powers of two are the worst case for a jump?".
 *
 * The rules now (RULES 3): hyperspace begins at ten billion (tuning.hyperspaceEnter), and from the moment the strip's
 * start is placed no city jump ramp stands before it (tuning.hyperspaceClearsRamps). Why that is enough: a jump takes
 * one bike (a city ramp is one lane wide) from p^e to (p+1)^e, multiplying the number by ((p+1)/p)^e, which is at most
 * (p^e)^0.585 (p = 2 the worst: 2^k to 3^k), so a number n becomes at most n^1.585. Below about 1.17e10 that is below
 * 2^53 - 1: no city ramp below the threshold can push (or reach) the ceiling, and none is passed at or above it.
 */
import { describe, expect, it } from 'vitest';
import { MAX_SCORE } from '../src/sim/primes';
import { bikeLanes, createState, inHyperspace, step, type Intent, type SimEvent, type SimState } from '../src/sim/sim';
import { tuning, TRILLION_RULES, type Tuning } from '../src/sim/tuning';

/** The game's rules with nothing to crash into (forks, rivers and ramps as ever), so a run is about its jumps. */
const T: Tuning = { ...tuning, hyperspacePuzzle: true, smashWalls: false, riderChance: 0 };
const H = T.hyperspaceEnter;
const clear = (s: SimState) => {
  s.obstacles = [];
  s.nextRowD = Infinity;
};

describe('the threshold is low enough that no city ramp can reach or push the ceiling', () => {
  it('hyperspace begins at ten billion, and leaves at half that', () => {
    expect(H).toBe(1e10);
    expect(T.hyperspaceLeave).toBe(5e9);
    expect(T.hyperspaceClearsRamps).toBe(true);
  });

  it('a jump from any number below the threshold lands below 2^53 - 1 (every bike p^e, p any whole number from 2)', () => {
    // The number is the bike's p^e times the rest; the rest is at most (H - 1) / p^e, so the jump lands at most at
    // (H - 1) / p^e · (p + 1)^e. The worst is a pack of 2s.
    let worst = 0;
    let at = '';
    for (let p = 2; p < H; p++) {
      if (p * p >= H) {
        // e = 1: (H - 1) · (p + 1) / p, largest for the smallest p here
        const n = Math.floor((H - 1) / p) * (p + 1);
        if (n > worst) [worst, at] = [n, `${p}^1`];
        break;
      }
      for (let e = 1, pe = p; pe < H; e++, pe *= p) {
        const n = Math.floor((H - 1) / pe) * Math.pow(p + 1, e);
        if (n > worst) [worst, at] = [n, `${p}^${e}`];
      }
    }
    expect(at).toBe('2^33');
    expect(worst).toBeLessThan(MAX_SCORE);
    // ... and the threshold is not needlessly low: from 2^34 (just past 1.7e10) a jump would pass the ceiling.
    expect(3 ** 34).toBeGreaterThan(MAX_SCORE);
  });
});

describe("Ed's run: 3^32 with a city ramp before the strip", () => {
  /** 3^32 in the city, its strip placed, and a ramp 300 m on in the bike's lane: the moment Ed's run ended. */
  function edsMoment(t: Tuning): { s: SimState; from: number; events: SimEvent[] } {
    const s = createState(1, { ...t, startScore: 3 ** 32, forks: false });
    clear(s);
    s.nextRampD = Infinity;
    // A city ramp already standing (the city's own, stood before the number crossed the threshold).
    s.ramps = [{ id: ++s.rampCount, lane: bikeLanes(s)[0], d: s.dist + 300, runup: 1, passed: false }];
    // The first step places the strip's start (the number is past the threshold).
    const events = step(s, [], t);
    expect(s.hyperspace).toHaveLength(1);
    const from = s.hyperspace[0].from;
    expect(from).toBeGreaterThan(s.dist + 600);
    for (let i = 0; i < 60 * 5 && !s.proved; i++) events.push(...step(s, [], t));
    return { s, from, events };
  }

  it('on the trillion rules (2) the ramp set off the ending in the city', () => {
    const t = { ...T, ...TRILLION_RULES, forks: false };
    const { s, from, events } = edsMoment(t);
    expect(s.dist).toBeLessThan(from);
    expect(events.filter((e) => e.type === 'proved')).toEqual([{ type: 'proved', score: 3 ** 32, how: 'pushed' }]);
  });

  it('now the ramp is taken away when the strip is placed: no ending, and the bikes ride on into hyperspace', () => {
    const { s, from, events } = edsMoment({ ...T, forks: false });
    expect(s.ramps.filter((r) => r.d < from)).toEqual([]);
    expect(events.some((e) => e.type === 'proved' || e.type === 'jump')).toBe(false);
    expect(s.proved).toBe(false);
    while (s.dist < from + 50) step(s, [], T);
    expect(inHyperspace(s, s.dist)).toBe(true);
    expect(s.score).toBe(3 ** 32);
  });
});

/**
 * A player who takes every ramp: steers onto the next one, and between ramps refactors a jumped bike into its primes
 * (a swipe up and down: Ed's "refactored to powers of two") or swipes a little either way. Played on the full rules
 * (forks, rivers, drawbridges, ramps; no obstacles) until well into the strip, it records each ramp passed, and any
 * proof set off in the city (`proofs`; one in the strip, by a ring row whose +1 would pass the ceiling, is the ending as
 * meant, counted in `hyperProofs`).
 */
function jumper(seed: number, start: number, t: Tuning, swipes: number): { passed: { d: number; score: number; city: boolean }[]; proofs: SimEvent[]; entered: boolean; peak: number; hyperProofs: number } {
  const s = createState(seed, { ...t, startScore: start });
  let rng = seed * 9301 + 49297;
  const rand = () => ((rng = (rng * 9301 + 49297) % 233280) / 233280);
  const passed: { d: number; score: number; city: boolean }[] = [];
  const proofs: SimEvent[] = [];
  const queue: Intent[] = [];
  let entered = false;
  let hyperProofs = 0;
  // (four minutes; a run that has reached the threshold rides on up to 30 s more, to meet the strip: since rules 21 one
  // run here reaches it 2.5 s before the four minutes are up)
  let reachedAt = Infinity;
  for (let i = 0; (i < 60 * 240 || (s.peak >= H && !entered && i < reachedAt + 60 * 30)) && !s.proved; i++) {
    if (s.peak >= H && reachedAt === Infinity) reachedAt = i;
    clear(s);
    let intents: Intent[] = [];
    if (s.cooldown <= 0 && !s.factors.some((b) => b.air)) {
      if (!queue.length && s.factors.some((b) => b.jumpedFrom !== undefined)) queue.push({ type: 'shift', delta: 1, side: 0 }, { type: 'shift', delta: -1, side: 0 });
      if (!queue.length && swipes > 0 && rand() < 0.01) for (let k = 0; k < swipes; k++) queue.push({ type: 'shift', delta: rand() < 0.5 ? 1 : -1, side: 0 });
      if (queue.length) intents = [queue.shift()!];
    }
    if (!intents.length && i % 10 === 0) {
      const r = s.ramps.find((x) => !x.passed && x.d > s.dist);
      const lanes = bikeLanes(s);
      if (r && !lanes.some((l) => Math.abs(l - r.lane) < 0.5)) intents = [{ type: 'lane', dir: r.lane > lanes[0] ? 1 : -1 }];
    }
    const before = s.score;
    const open = s.ramps.filter((r) => !r.passed);
    const events = step(s, intents, t);
    for (const r of open) if (r.passed) passed.push({ d: r.d, score: before, city: !inHyperspace(s, r.d) });
    if (events.some((e) => e.type === 'proved')) {
      if (inHyperspace(s, s.dist)) hyperProofs++;
      else proofs.push(...events.filter((e) => e.type === 'proved'));
    }
    if (inHyperspace(s, s.dist)) entered = true;
    if (entered && s.hyperspace.some((x) => s.dist > x.from + 3000)) break;
  }
  return { passed, proofs, entered, peak: s.peak, hyperProofs };
}

describe('a search over jumpers near the threshold: the ceiling is never pushed in the city, hyperspace always comes first', () => {
  // Powers of two (Ed's worst case), packs of 2s with other bikes, numbers a swipe or two below the threshold.
  const starts = [2 ** 30, 2 ** 31, 2 ** 32, 2 ** 33, 3 * 2 ** 31, 5 * 2 ** 30, 3 ** 4 * 2 ** 26, 6 ** 12, 2 ** 20 * 3 ** 8, H - 2, H - 1];

  it('on the trillion rules the same search does find city endings (the search can see the bug)', () => {
    const t = { ...T, ...TRILLION_RULES };
    let cityEndings = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const r = jumper(seed, 2 ** 32, t, 0);
      if (r.proofs.length && r.passed.some((p) => p.city && p.score >= t.hyperspaceEnter)) cityEndings++;
    }
    expect(cityEndings).toBeGreaterThan(0);
  });

  it('now: no proof, no city ramp passed at or past the threshold, and every run that reaches it rides into the strip', () => {
    let reached = 0;
    for (const start of starts) {
      for (let seed = 1; seed <= 6; seed++) {
        for (const swipes of [0, 2]) {
          const r = jumper(seed * 7919 + start % 1000, start, T, swipes);
          const label = `start ${start}, seed ${seed}, swipes ${swipes}`;
          expect(r.proofs, label).toEqual([]);
          expect(r.passed.filter((p) => p.city && p.score >= H), label).toEqual([]);
          // (stray swipes can lose bikes, and with them the number: those runs may never get there)
          if (r.peak >= H) {
            reached++;
            expect(r.entered, label).toBe(true);
          }
        }
      }
    }
    expect(reached).toBeGreaterThan(starts.length * 6);
  }, 120_000);
});
