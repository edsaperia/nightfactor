/**
 * The ending (Ed, 2026-12-08; question 521): the rules' trigger at the ceiling, 2^53 - 1 (src/sim/sim.ts, 'proved'),
 * and the ending's clock (src/ending.ts) that main.ts, the view, the HUD and the sound read.
 */
import { describe, expect, it } from 'vitest';
import {
  Ending, endingAt, FADE_S, GLOW_MAX, HANDOVER_AT, nextProved, PROVED_SHOW_S, PROVED_WORD, QED, SHRINK_S, VOICE_AT,
  VOICE_DELAY_S, VOICE_MAX_S, VOICE_TAIL_S, VOICE_WAIT_S, VoiceCue, WHITE_AT, type VoiceReadiness,
} from '../src/ending';
import { factorise, MAX_SCORE } from '../src/sim/primes';
import { bikeLanes, createState, formationScore, kindForLevel, placeRamp, sizeForLevel, step, STEP, type Intent, type SimEvent, type SimState } from '../src/sim/sim';
import { tuning, type Tuning } from '../src/sim/tuning';

const UP: Intent = { type: 'shift', delta: 1, side: 0 };
const DOWN: Intent = { type: 'shift', delta: -1, side: 0 };
/** a fixed road of eight lanes (2^53 - 2 has eight primes), nothing coming */
const WIDE: Tuning = { ...tuning, forks: false, laneCount: 8, maxLanes: 8, ramps: false, smashWalls: false, riderChance: 0, hyperspace: false };
const PUSHED: Tuning = { ...WIDE, provedOn: 'pushed' };
const EXACT: Tuning = { ...WIDE, provedOn: 'exact' };

function quiet(score: number, t: Tuning = WIDE): SimState {
  const s = createState(1, { ...t, startScore: score });
  s.nextRowD = Infinity;
  s.obstacles = [];
  return s;
}
function run(s: SimState, t: Tuning, frames: number, first: Intent[] = []): SimEvent[] {
  const events = [...step(s, first, t)];
  for (let i = 1; i < frames; i++) events.push(...step(s, [], t));
  return events;
}
const proofs = (events: SimEvent[]) => events.filter((e) => e.type === 'proved');

describe('the trigger: the number reaching 2^53 - 1', () => {
  it('2^53 - 2 has eight primes and 2^53 - 1 three: a swipe up onto the ceiling needs a road of eight lanes', () => {
    expect(factorise(MAX_SCORE - 1).map((f) => f.p).sort((a, b) => a - b)).toEqual([2, 3, 5, 53, 157, 1613, 2731, 8191]);
    expect(factorise(MAX_SCORE).map((f) => f.p).sort((a, b) => a - b)).toEqual([6361, 69431, 20394401]);
  });

  it('a swipe up from 2^53 - 2 reaches it: proved, once, and the run is over', () => {
    const s = quiet(MAX_SCORE - 1);
    expect(s.proved).toBe(false);
    const events = run(s, WIDE, 60, [UP]);
    expect(s.score).toBe(MAX_SCORE);
    expect(s.peak).toBe(MAX_SCORE);
    expect(proofs(events)).toEqual([{ type: 'proved', score: MAX_SCORE, how: 'reached' }]);
    expect(s.proved).toBe(true);
    // Input has stopped: a swipe down (or a lane change) does nothing, and no second proof comes.
    const lead = s.lead;
    const after = run(s, WIDE, 60, [DOWN, { type: 'lane', dir: -1 }]);
    expect(s.score).toBe(MAX_SCORE);
    expect(s.lead).toBe(lead);
    expect(proofs(after)).toEqual([]);
  });

  it('a ramp landing exactly on it proves it too', () => {
    // 6361 × 69431 × 20394400: the last bike's +1 makes 2^53 - 1 exactly (a jumped bike may carry any number).
    const s = quiet(6361 * 69431 * 20394400, { ...WIDE, ramps: true });
    s.factors = [{ p: 6361, e: 1 }, { p: 69431, e: 1 }, { p: 20394400, e: 1 }];
    s.score = formationScore(s.factors);
    s.ramps = [];
    s.nextRampD = Infinity;
    placeRamp(s, bikeLanes(s)[2], s.dist + 30, WIDE);
    const events = run(s, WIDE, 120);
    expect(s.score).toBe(MAX_SCORE);
    expect(proofs(events)).toEqual([{ type: 'proved', score: MAX_SCORE, how: 'reached' }]);
  });

  it('starting at it is not proving it', () => {
    const s = quiet(MAX_SCORE);
    expect(proofs(run(s, WIDE, 30))).toEqual([]);
    expect(s.proved).toBe(false);
  });

  it("is set off by a rise refused at the ceiling by default (Ed, PR #196); with provedOn 'exact' that proves nothing", () => {
    expect(tuning.provedOn).toBe('pushed');
    const s = quiet(MAX_SCORE, EXACT);
    const events = run(s, EXACT, 30, [UP]);
    expect(events).toContainEqual({ type: 'blocked', reason: 'ceiling' });
    expect(proofs(events)).toEqual([]);
  });

  it("with provedOn 'pushed' a swipe up refused at the ceiling proves it", () => {
    const s = quiet(MAX_SCORE, PUSHED);
    const events = run(s, PUSHED, 30, [UP]);
    expect(proofs(events)).toEqual([{ type: 'proved', score: MAX_SCORE, how: 'pushed' }]);
  });

  it("with provedOn 'pushed' a bike riding over a ramp because its +1 would pass the ceiling proves it", () => {
    const t: Tuning = { ...PUSHED, ramps: true };
    // 2 × the largest prime below half the ceiling: the 2 jumping to a 3 would pass it.
    const s = quiet(2 * 4503599627370449, t);
    s.ramps = [];
    s.nextRampD = Infinity;
    placeRamp(s, bikeLanes(s)[1], s.dist + 30, t);
    const events = run(s, t, 120);
    expect(events.some((e) => e.type === 'jump')).toBe(false);
    expect(proofs(events)).toEqual([{ type: 'proved', score: 2 * 4503599627370449, how: 'pushed' }]);
    // ... and not with 'exact'
    const e = quiet(2 * 4503599627370449, { ...EXACT, ramps: true });
    e.ramps = [];
    e.nextRampD = Infinity;
    placeRamp(e, bikeLanes(e)[1], e.dist + 30, EXACT);
    expect(proofs(run(e, EXACT, 120))).toEqual([]);
  });

  it('the proof wins over a pole in the same step: an arch that proves it, with a pole right there, is no hit (Ed, PR #196)', () => {
    const t: Tuning = { ...WIDE, ramps: true };
    const s = quiet(6361 * 69431 * 20394400, t);
    // (an arch pays every bike of a formation that fills it: each a step below the ceiling's own three primes)
    s.factors = [{ p: 6360, e: 1 }, { p: 69430, e: 1 }, { p: 20394400, e: 1 }];
    s.score = formationScore(s.factors);
    s.ramps = [];
    s.nextRampD = Infinity;
    // An arch (no flight: the bikes stay on the road) ahead; just before the step that passes it, something no bike
    // breaks is set down in every lane right where the bikes will be in that step.
    const ring = placeRamp(s, Math.min(...bikeLanes(s)), s.dist + 30, t);
    Object.assign(ring, { arch: true, span: 3 });
    while (s.dist + s.speed * STEP < ring.d) step(s, [], t);
    expect(s.score).toBeLessThan(MAX_SCORE);
    for (const lane of bikeLanes(s)) {
      s.obstacles.push({
        id: s.nextId++, kind: kindForLevel(1e12), row: -1, lane, d: s.dist + s.speed * STEP, level: 1e12, size: sizeForLevel(1e12),
        passed: false, v: 0, targetV: 0, targetLane: lane, signal: 0, think: 0,
      });
    }
    const events = run(s, t, 120);
    expect(proofs(events)).toHaveLength(1);
    expect(events.some((e) => e.type === 'hit' || e.type === 'crash')).toBe(false);
    expect(s.score).toBe(MAX_SCORE);
    expect(s.alive).toBe(true);
  });

  it('the proof wins over a pole in the same step: a swipe refused at the ceiling, then a pole, is no hit', () => {
    const s = quiet(MAX_SCORE);
    for (const lane of bikeLanes(s)) {
      s.obstacles.push({
        id: s.nextId++, kind: kindForLevel(1e12), row: -1, lane, d: s.dist + 3, level: 1e12, size: sizeForLevel(1e12),
        passed: false, v: 0, targetV: 0, targetLane: lane, signal: 0, think: 0,
      });
    }
    // The swipe and the meeting in the very first step (the pole is already within reach).
    const events = run(s, WIDE, 60, [UP]);
    expect(proofs(events)).toEqual([{ type: 'proved', score: MAX_SCORE, how: 'pushed' }]);
    expect(events.some((e) => e.type === 'hit' || e.type === 'crash')).toBe(false);
    expect(s.score).toBe(MAX_SCORE);
  });

  it('after it nothing more happens to the bikes: no hit, no wipeout, they ride on', () => {
    const s = quiet(MAX_SCORE - 1);
    run(s, WIDE, 2, [UP]);
    expect(s.proved).toBe(true);
    // Something no bike breaks, in every bike's lane, just ahead.
    for (const lane of bikeLanes(s)) {
      s.obstacles.push({
        id: s.nextId++, kind: kindForLevel(1e12), row: -1, lane, d: s.dist + 3, level: 1e12, size: sizeForLevel(1e12),
        passed: false, v: 0, targetV: 0, targetLane: lane, signal: 0, think: 0,
      });
    }
    const d = s.dist;
    const events = run(s, WIDE, 120);
    expect(events.some((e) => e.type === 'hit' || e.type === 'crash' || e.type === 'smash')).toBe(false);
    expect(s.alive).toBe(true);
    expect(s.score).toBe(MAX_SCORE);
    expect(s.dist).toBeGreaterThan(d + 100 * STEP * 60 * 0.5);
  });
});

describe("the ending's clock", () => {
  it('fades the world out, builds steadily to full white, holds, then hands over once', () => {
    const at = endingAt;
    expect(at(0).fade).toBe(0);
    expect(at(FADE_S).fade).toBe(1);
    expect(at(0).white).toBe(0);
    expect(at(FADE_S).white).toBe(0);
    expect(at(WHITE_AT).white).toBe(1);
    expect(at(WHITE_AT).glow).toBeCloseTo(GLOW_MAX);
    // Steady: the glow and the white never fall, and the music never rises, on the way.
    let prev = at(0);
    for (let t = 0.05; t <= HANDOVER_AT + 1; t += 0.05) {
      const f = at(t);
      expect(f.glow).toBeGreaterThanOrEqual(prev.glow);
      expect(f.white).toBeGreaterThanOrEqual(prev.white);
      expect(f.music).toBeLessThanOrEqual(prev.music);
      prev = f;
    }
    expect(at(WHITE_AT - 0.5).riser).toBeGreaterThan(0.5);
    expect(at(WHITE_AT).riser).toBe(0);
    expect(at(WHITE_AT).music).toBe(0);
    expect(['fade', 'build', 'white', 'handover'].map((p) => p)).toEqual([at(0.1).phase, at(3).phase, at(WHITE_AT + 0.1).phase, at(HANDOVER_AT).phase]);
    // a few seconds of build: long, but not tedious
    expect(WHITE_AT).toBeGreaterThan(4);
    expect(WHITE_AT).toBeLessThan(9);
  });

  it('runs on screen time and hands over on exactly one frame', () => {
    const e = new Ending();
    expect(e.running).toBe(false);
    expect(e.advance(1).handover).toBe(false);
    e.begin();
    let handovers = 0;
    for (let i = 0; i < 600; i++) if (e.advance(1 / 60).handover) handovers++;
    expect(handovers).toBe(1);
    e.begin(); // already running: no restart
    expect(e.t).toBeGreaterThan(HANDOVER_AT);
    e.finish();
    expect(e.running).toBe(false);
  });

  it('says what Ed asked for', () => {
    expect(PROVED_WORD).toBe('RIEMANN HYPOTHESIS: PROVED!');
    expect(QED).toBe('QED');
  });

  it("keeps this browser's proofs: how many, the first and the last", () => {
    const a = nextProved(null, new Date('2026-12-08T10:00:00Z'));
    expect(a).toEqual({ count: 1, first: '2026-12-08T10:00:00.000Z', last: '2026-12-08T10:00:00.000Z' });
    const b = nextProved(JSON.stringify(a), new Date('2026-12-09T11:00:00Z'));
    expect(b).toEqual({ count: 2, first: '2026-12-08T10:00:00.000Z', last: '2026-12-09T11:00:00.000Z' });
    expect(nextProved('not json', new Date('2026-12-08T10:00:00Z')).count).toBe(1);
  });
});

describe('the voice over the PROVED curve (Ed, 2026-12-09)', () => {
  /** run the cue at 60 fps with the voice's readiness from `voice(t)`, until it lets go or `until` seconds */
  function run(voice: (t: number, c: VoiceCue) => VoiceReadiness, until = 120) {
    const c = new VoiceCue();
    c.start();
    let spoke = 0;
    while (c.running && c.t < until) if (c.step(1 / 60, voice(c.t, c)).speak) spoke++;
    return { c, spoke };
  }

  it('speaks a few seconds into the tracing, and lets the city in a beat after the last word', () => {
    const LINE = 17.8;
    const { c, spoke } = run((t, c) => (c.spokeAt < 0 ? 'ready' : t < c.spokeAt + LINE ? 'playing' : 'heard'));
    expect(spoke).toBe(1);
    expect(VOICE_AT).toBe(SHRINK_S + VOICE_DELAY_S);
    expect(c.spokeAt).toBeCloseTo(VOICE_AT, 1);
    expect(c.heardAt).toBeCloseTo(VOICE_AT + LINE, 1);
    expect(c.releasedAt).toBeCloseTo(VOICE_AT + LINE + VOICE_TAIL_S, 1);
    expect(c.why).toBe('heard');
    // later than the loading screen's own least (which still holds besides)
    expect(c.releasedAt).toBeGreaterThan(SHRINK_S + PROVED_SHOW_S);
  });

  it('waits for a voice still loading when due, then gives up for the old timing', () => {
    const late = run(() => 'loading');
    expect(late.spoke).toBe(0);
    expect(late.c.why).toBe('late');
    expect(late.c.releasedAt).toBeCloseTo(VOICE_AT + VOICE_WAIT_S, 1);
    const arrives = run((t, c) => (c.spokeAt < 0 ? (t < VOICE_AT + 1 ? 'loading' : 'ready') : t < c.spokeAt + 5 ? 'playing' : 'heard'));
    expect(arrives.c.spokeAt).toBeCloseTo(VOICE_AT + 1, 1);
    expect(arrives.c.why).toBe('heard');
  });

  it('never hangs: sound off, a failed file, switched off mid-line, or a line that never ends', () => {
    for (const r of ['off', 'failed'] as const) {
      const { c, spoke } = run(() => r);
      expect(spoke).toBe(0);
      expect(c.why).toBe(r);
      expect(c.releasedAt).toBeLessThan(0.05);
    }
    const cut = run((t, c) => (c.spokeAt < 0 ? 'ready' : t < c.spokeAt + 4 ? 'playing' : 'off'));
    expect(cut.c.why).toBe('off');
    expect(cut.c.releasedAt).toBeCloseTo(VOICE_AT + 4, 1);
    const stuck = run((_t, c) => (c.spokeAt < 0 ? 'ready' : 'playing'));
    expect(stuck.c.why).toBe('stuck');
    expect(stuck.c.releasedAt).toBeCloseTo(VOICE_AT + VOICE_MAX_S, 1);
  });
});
