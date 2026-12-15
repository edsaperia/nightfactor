import { describe, expect, it } from 'vitest';
import { describeLevel, LADDER, LADDER_TIMING as T, ladderFor, QualityLadder, startLevel } from '../src/render/qualityLadder';

/** Feed `seconds` of frames `ms` long, from `at` (ms); returns the clock after, and every change made. */
function run(l: QualityLadder, at: number, seconds: number, ms: number) {
  const changes = [];
  let now = at;
  while (now < at + seconds * 1000) {
    now += ms;
    const c = l.sample(now, ms);
    if (c) changes.push(c);
  }
  return { now, changes };
}

describe('the quality ladder', () => {
  it('runs 1x, 1.5x without reflection or lens, 1.5x without reflection, 1.5x everything, 2x everything', () => {
    expect(ladderFor(3)).toEqual([...LADDER]);
    expect(ladderFor(2)).toEqual([...LADDER]);
  });

  it('caps the pixel ratio at the screen and drops levels that come out the same', () => {
    expect(ladderFor(1)).toEqual([
      { ratio: 1, quality: 0, liteBloom: true }, { ratio: 1, quality: 2, liteBloom: true }, { ratio: 1, quality: 3, liteBloom: true }, { ratio: 1, quality: 3 },
    ]);
    expect(ladderFor(1.5).map((l) => l.ratio)).toEqual([1, 1.5, 1.5, 1.5, 1.5]);
  });

  it('gives up, from the top: 2x, then the bloom\'s sharpness, then the lens, then the reflection, then 1.5x (question 657)', () => {
    expect(ladderFor(3).slice().reverse().map(describeLevel)).toEqual([
      '2x everything', '1.5x everything', '1.5x everything, light bloom', '1.5x no lens, light bloom', '1.5x no lens or reflection, light bloom', '1x no lens or reflection, light bloom',
    ]);
  });

  it('starts phones at 1.5x with everything, and sharp desktops at 2x', () => {
    const levels = ladderFor(3);
    expect(levels[startLevel(levels, 1.5, 3)]).toEqual({ ratio: 1.5, quality: 3 });
    expect(levels[startLevel(levels, 2, 3)]).toEqual({ ratio: 2, quality: 3 });
  });

  it('steps down one level at a time while too slow, never below the bottom', () => {
    const l = new QualityLadder(ladderFor(3), 5);
    const { changes } = run(l, 0, 30, 1000 / 30);
    expect(changes.map((c) => c.to)).toEqual([4, 3, 2, 1, 0]);
    expect(l.level).toBe(0);
  });

  it('steps back up after a long smooth stretch, one level at a time (the stuck phone)', () => {
    const l = new QualityLadder(ladderFor(3), 0);
    // 58 frames a second, Ed's iPhone at the bottom.
    const first = run(l, 0, 9.5, 17);
    expect(first.changes).toHaveLength(0);
    const { changes } = run(l, first.now, 60, 17);
    expect(changes.map((c) => c.to)).toEqual([1, 2, 3, 4, 5]);
    expect(changes[0].why).toMatch(/smooth/);
    expect(l.highestHeld).toBe(5);
  });

  it('does not step up on a merely passable frame rate', () => {
    const l = new QualityLadder(ladderFor(3), 2);
    // 50 frames a second: not slow enough to step down, not comfortable enough to step up.
    const { changes } = run(l, 0, 120, 20);
    expect(changes).toHaveLength(0);
  });

  it('steps straight back down from a level that proves too much, and backs off trying it again', () => {
    const l = new QualityLadder(ladderFor(3), 0);
    let now = run(l, 0, 11, 16.7).now;
    expect(l.level).toBe(1);
    // Level 1 is too much: 30 frames a second.
    const fail = run(l, now, 4, 1000 / 30);
    expect(fail.changes.map((c) => c.to)).toEqual([0]);
    expect(fail.changes[0].why).toMatch(/after stepping up|far too slow/);
    now = fail.now;
    const firstBackOff = l.retryTime(1) - fail.changes[0].at;
    expect(firstBackOff).toBe(T.backOffMs);
    // Smooth again at the bottom: no retry until the back-off is over.
    const wait = run(l, now, (l.retryTime(1) - now - 500) / 1000, 16.7);
    expect(wait.changes).toHaveLength(0);
    const retry = run(l, wait.now, 5, 16.7);
    expect(retry.changes.map((c) => c.to)).toEqual([1]);
    // It fails again: the back-off doubles.
    const again = run(l, retry.now, 4, 1000 / 30);
    expect(l.retryTime(1) - again.changes[0].at).toBe(T.backOffMs * 2);
  });

  it('judges nothing while a change settles', () => {
    const l = new QualityLadder(ladderFor(3), 4);
    const { changes } = run(l, 0, 3.05, 1000 / 30);
    // One step down from the first slow block, then the next not before the settle has passed and a block filled.
    expect(changes.length).toBeGreaterThanOrEqual(1);
    for (let i = 1; i < changes.length; i++) expect(changes[i].at - changes[i - 1].at).toBeGreaterThanOrEqual(T.settleMs);
  });

  it('records each change with its reason and frame times', () => {
    const l = new QualityLadder(ladderFor(3), 4);
    const { changes } = run(l, 0, 4, 40);
    expect(changes[0]).toMatchObject({ from: 4, to: 3 });
    expect(changes[0].meanMs).toBeCloseTo(40, 5);
    expect(changes[0].nextMs).toBe(-1);
    l.noteNextFrame(55);
    expect(l.log[l.log.length - 1].nextMs).toBe(55);
  });
});
