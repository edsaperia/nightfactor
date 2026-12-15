/**
 * Which frames the quality ladder judges (src/render/qualityHold.ts; Ed, 2026-12-15, question 657: on his laptop's
 * Intel graphics, 6 to 8 frames a second for a minute after Play and no step down, the hold on the whole time).
 */
import { describe, expect, it } from 'vitest';
import { beatElapsed, FrameJudge, HOLD_MAX, LONG_COUNTS, LONG_GAP } from '../src/render/qualityHold';
import { LADDER, QualityLadder } from '../src/render/qualityLadder';

/** Ride `seconds` of frames `ms` apart through the judge and the ladder, `hold` asked at each; the changes made. */
function ride(ms: number, seconds: number, hold: (t: number) => boolean, judge = new FrameJudge()) {
  const ladder = new QualityLadder(LADDER, LADDER.length - 1);
  const changes = [];
  for (let now = ms; now <= seconds * 1000; now += ms) {
    const real = judge.judged(ms);
    if (real === null || judge.holding(hold(now), false, now)) continue;
    const c = ladder.sample(now, real);
    if (c) changes.push(c);
  }
  return { ladder, changes };
}

/** The rule before question 657 (view.ts): no frame judged while the hold is on, nor any gap of 500 ms or more. The changes it made. */
function mainRule(ms: number, seconds: number, hold: (t: number) => boolean): number {
  const ladder = new QualityLadder(LADDER, LADDER.length - 1);
  let changes = 0;
  for (let now = ms; now <= seconds * 1000; now += ms) {
    if (ms >= 500 || hold(now)) continue;
    if (ladder.sample(now, ms)) changes++;
  }
  return changes;
}

describe('the quality ladder judges frames in play (question 657)', () => {
  it('a hold that never ends lets go after HOLD_MAX: a device at 7 frames a second steps down', () => {
    const { changes } = ride(1000 / 7, 60, () => true);
    expect(changes.length).toBeGreaterThan(0);
    expect(changes[0].at).toBeLessThan(HOLD_MAX + 6000);
    // (main's rule: never judged while the hold is on)
    expect(mainRule(1000 / 7, 60, () => true)).toBe(0);
  });

  it('still holds through a real beat (a wipeout\'s slow motion and hit-stop) and the whole warm-up', () => {
    const judge = new FrameJudge();
    // on for 1.6 s, off, on again for 3.5 s: held throughout each
    for (let t = 0; t < 1600; t += 16) expect(judge.holding(true, false, t)).toBe(true);
    expect(judge.holding(false, false, 1700)).toBe(false);
    for (let t = 2000; t < 5500; t += 16) expect(judge.holding(true, false, t)).toBe(true);
    // the warm-up holds for as long as it lasts (a slow device's title warm can take a minute)
    for (let t = 6000; t < 90000; t += 100) expect(judge.holding(false, true, t)).toBe(true);
    expect(judge.holding(false, false, 90000)).toBe(false);
  });

  it('judges a device too slow to draw two frames a second (it never was: every gap over 500 ms was taken for a pause)', () => {
    const { changes } = ride(2500, 300, () => false);
    expect(changes.length).toBeGreaterThan(0);
    expect(changes.every((c) => c.to < c.from)).toBe(true);
    // (main's rule: every one of those frames left out)
    expect(mainRule(2500, 300, () => false)).toBe(0);
  });

  it('leaves out the gap after a pause, a hidden tab or lost graphics, however long', () => {
    const judge = new FrameJudge();
    judge.markGap();
    expect(judge.judged(30000)).toBeNull();
    // and only that one: the next long gap is the device's own
    expect(judge.judged(800)).toBe(LONG_COUNTS);
    // (a mark spent on a short frame does not linger)
    judge.markGap();
    expect(judge.judged(16)).toBe(16);
    expect(judge.judged(LONG_GAP)).toBe(LONG_COUNTS);
  });

  it('one hitch on a smooth device does not step it down', () => {
    const judge = new FrameJudge();
    const ladder = new QualityLadder(LADDER, LADDER.length - 1);
    let now = 0;
    for (let i = 0; i < 2000; i++) {
      const ms = i === 500 ? 900 : 1000 / 60;
      now += ms;
      expect(ladder.sample(now, judge.judged(ms)!)).toBeNull();
    }
  });

  it('a hit-stop and slow motion count down in real time, never backwards, at any frame rate', () => {
    expect(beatElapsed(16.7)).toBeCloseTo(0.0167, 6);
    expect(beatElapsed(140)).toBeCloseTo(0.14, 6);
    expect(beatElapsed(2500)).toBeCloseTo(2.5, 6);
    expect(beatElapsed(-5)).toBe(0);
  });
});
