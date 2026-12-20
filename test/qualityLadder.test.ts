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

  it('on iPhones, iPads and Safari has no light-bloom steps: 1x, 1.5x no reflection, 1.5x no lens, 1.5x everything, 2x (question 710)', () => {
    expect(ladderFor(3, 402 * 874, false)).toEqual([
      { ratio: 1, quality: 0 }, { ratio: 1.5, quality: 1 }, { ratio: 1.5, quality: 2 }, { ratio: 1.5, quality: 3 }, { ratio: 2, quality: 3 },
    ]);
    expect(ladderFor(3, 402 * 874, false).some((l) => l.liteBloom)).toBe(false);
    // (elsewhere unchanged)
    expect(ladderFor(3, 402 * 874)).toEqual(ladderFor(3, 402 * 874, true));
    expect(ladderFor(3, 402 * 874).filter((l) => l.liteBloom)).toHaveLength(4);
  });

  it('caps the pixel ratio at the screen and drops levels that come out the same', () => {
    expect(ladderFor(1)).toEqual([
      { ratio: 0.6, quality: 0, liteBloom: true }, { ratio: 0.75, quality: 0, liteBloom: true }, { ratio: 0.85, quality: 0, liteBloom: true },
      { ratio: 1, quality: 0, liteBloom: true }, { ratio: 1, quality: 2, liteBloom: true }, { ratio: 1, quality: 3, liteBloom: true }, { ratio: 1, quality: 3 },
    ]);
    expect(ladderFor(1.5).map((l) => l.ratio)).toEqual([0.6, 0.75, 0.85, 1, 1.5, 1.5, 1.5, 1.5]);
  });

  it('gives up, from the top: 2x, then the bloom\'s sharpness, then the lens, then the reflection, then 1.5x (question 657)', () => {
    expect(ladderFor(3).slice().reverse().map(describeLevel)).toEqual([
      '2x everything', '1.5x everything', '1.5x everything, light bloom', '1.5x no lens, light bloom', '1.5x no lens or reflection, light bloom', '1x no lens or reflection, light bloom',
      // (below 1x: question 665)
      '0.85x no lens or reflection, light bloom', '0.75x no lens or reflection, light bloom', '0.6x no lens or reflection, light bloom',
    ]);
  });

  it('starts phones at 1.5x with everything, and sharp desktops at 2x', () => {
    const levels = ladderFor(3);
    expect(levels[startLevel(levels, 1.5, 3)]).toEqual({ ratio: 1.5, quality: 3 });
    expect(levels[startLevel(levels, 2, 3)]).toEqual({ ratio: 2, quality: 3 });
  });

  it('steps down one level at a time while too slow, never below the bottom', () => {
    const l = new QualityLadder(ladderFor(3), 8);
    // (a level about every 5 s since question 687: each new level is judged 3 s before another step down)
    const { changes } = run(l, 0, 60, 1000 / 30);
    expect(changes.map((c) => c.to)).toEqual([7, 6, 5, 4, 3, 2, 1, 0]);
    for (let i = 1; i < changes.length; i++) expect(changes[i].at - changes[i - 1].at).toBeGreaterThanOrEqual(T.settleMs + T.downHoldMs);
    expect(l.level).toBe(0);
  });

  it('steps back up after a long smooth stretch, one level at a time (the stuck phone)', () => {
    // (from 1x, the bottom before question 665)
    const l = new QualityLadder(ladderFor(3), 3);
    // 58 frames a second, Ed's iPhone at the bottom.
    const first = run(l, 0, 9.5, 17);
    expect(first.changes).toHaveLength(0);
    const { changes } = run(l, first.now, 60, 17);
    expect(changes.map((c) => c.to)).toEqual([4, 5, 6, 7, 8]);
    expect(changes[0].why).toMatch(/smooth/);
    expect(l.highestHeld).toBe(8);
  });

  it('does not step up on a merely passable frame rate', () => {
    const l = new QualityLadder(ladderFor(3), 5);
    // 50 frames a second: not slow enough to step down, not comfortable enough to step up.
    const { changes } = run(l, 0, 120, 20);
    expect(changes).toHaveLength(0);
  });

  it('steps straight back down from a level that proves too much, and backs off trying it again', () => {
    const l = new QualityLadder(ladderFor(3), 3);
    let now = run(l, 0, 11, 16.7).now;
    expect(l.level).toBe(4);
    // Level 4 is too much: 30 frames a second (only until it steps back: from question 665 there are levels below to fall to).
    const fail = run(l, now, 2.4, 1000 / 30);
    expect(fail.changes.map((c) => c.to)).toEqual([3]);
    expect(fail.changes[0].why).toMatch(/after stepping up|far too slow/);
    now = fail.now;
    const firstBackOff = l.retryTime(4) - fail.changes[0].at;
    expect(firstBackOff).toBeCloseTo(T.backOffMs, 6);
    // Smooth again at the bottom: no retry until the back-off is over.
    const wait = run(l, now, (l.retryTime(4) - now - 500) / 1000, 16.7);
    expect(wait.changes).toHaveLength(0);
    const retry = run(l, wait.now, 5, 16.7);
    expect(retry.changes.map((c) => c.to)).toEqual([4]);
    // It fails again, the second time in this visit: locked for the back-off's cap, 10 minutes (questions 682, 686).
    // (fed until it steps down: the frames after would be the level below's)
    const again = { now: retry.now, changes: [] as ReturnType<QualityLadder['sample']>[] };
    while (!again.changes.length && again.now < retry.now + 4000) {
      again.now += 1000 / 30;
      const c = l.sample(again.now, 1000 / 30);
      if (c) again.changes.push(c);
    }
    expect(again.changes[0]!.failedClimb).toBe(true);
    expect(l.retryTime(4) - again.changes[0]!.at).toBeCloseTo(T.backOffCapMs, 6);
    const later = run(l, again.now, (T.backOffCapMs - 10000) / 1000, 16.7);
    expect(later.changes).toHaveLength(0);
    expect(l.level).toBe(3);
  });

  it('waits a minute after a failed climb before trying again (question 682: every 25 to 45 s was too often)', () => {
    expect(T.backOffMs).toBeGreaterThanOrEqual(60000);
    expect(T.triesPerVisit).toBe(2);
  });

  it('marks a step down from a level it climbed to as a failed climb, but not the steps down from where it started', () => {
    const cascade = new QualityLadder(ladderFor(3), 8);
    const down = run(cascade, 0, 8, 1000 / 30);
    expect(down.changes.length).toBeGreaterThan(0);
    expect(down.changes.every((c) => !c.failedClimb)).toBe(true);
    const l = new QualityLadder(ladderFor(3), 3);
    const up = run(l, 0, 11, 16.7);
    expect(l.level).toBe(4);
    const fail = run(l, up.now, 2.4, 1000 / 30);
    expect(fail.changes[0].failedClimb).toBe(true);
  });

  it('holds back its first try at a level that failed on earlier visits, by the back-off they earned (question 682)', () => {
    const past = ladderFor(3).map((_, i) => (i === 4 ? 2 : 0));
    const l = new QualityLadder(ladderFor(3), 3, T, past);
    expect(l.retryTime(4)).toBe(T.backOffMs * 2);
    // Smooth at 1x: no try at level 4 before then.
    const wait = run(l, 0, (T.backOffMs * 2 - 1000) / 1000, 16.7);
    expect(wait.changes).toHaveLength(0);
    const after = run(l, wait.now, 12, 16.7);
    expect(after.changes.map((c) => c.to)).toEqual([4]);
    // with nothing remembered, it tries after the usual smooth stretch
    const fresh = new QualityLadder(ladderFor(3), 3);
    expect(run(fresh, 0, 11, 16.7).changes.map((c) => c.to)).toEqual([4]);
  });

  it('judges nothing while a change settles', () => {
    const l = new QualityLadder(ladderFor(3), 7);
    const { changes } = run(l, 0, 3.05, 1000 / 30);
    // One step down from the first slow block, then the next not before the settle has passed and a block filled.
    expect(changes.length).toBeGreaterThanOrEqual(1);
    for (let i = 1; i < changes.length; i++) expect(changes[i].at - changes[i - 1].at).toBeGreaterThanOrEqual(T.settleMs);
  });

  it('records each change with its reason and frame times', () => {
    const l = new QualityLadder(ladderFor(3), 7);
    const { changes } = run(l, 0, 4, 40);
    expect(changes[0]).toMatchObject({ from: 7, to: 6 });
    expect(changes[0].meanMs).toBeCloseTo(40, 5);
    expect(changes[0].nextMs).toBe(-1);
    l.noteNextFrame(55);
    expect(l.log[l.log.length - 1].nextMs).toBe(55);
  });
});

describe('the GPU\'s load, not the CPU\'s hitches (Ed, 2026-12-15, question 657)', () => {
  /** Frames of `ms`, with a `hitch` ms frame every `every`th: a fast GPU whose JavaScript now and then stalls. */
  const hitchy = (l: QualityLadder, from: number, seconds: number, ms: number, hitch: number, every: number) => {
    let now = from;
    let i = 0;
    const changes = [];
    while (now < from + seconds * 1000) {
      const f = ++i % every === 0 ? hitch : ms;
      now += f;
      const c = l.sample(now, f);
      if (c) changes.push(c);
    }
    return { now, changes };
  };

  it('a fast GPU with periodic 100 ms CPU hitches stays at the top (Ed\'s RTX 4060 dropped to the bottom in 8 s)', () => {
    const l = new QualityLadder(ladderFor(3), ladderFor(3).length - 1);
    // 16 ms frames, a 100 ms hitch every tenth (the judged means were 40 to 58 ms, p95 up to 178): a minute
    const { changes } = hitchy(l, 0, 60, 16, 100, 10);
    expect(changes).toEqual([]);
    expect(l.level).toBe(ladderFor(3).length - 1);
  });

  it('and climbs back once smooth, hitches and all, from wherever it was', () => {
    const l = new QualityLadder(ladderFor(3), 3);
    const { changes } = hitchy(l, 0, 90, 16, 100, 10);
    expect(changes.map((c) => c.to)).toEqual(ladderFor(3).map((_, i) => i).slice(4));
  });

  it('a steadily slow GPU still steps down, and a very slow one too (the gaps over 500 ms counted as 250, #485)', () => {
    const slow = new QualityLadder(ladderFor(3), ladderFor(3).length - 1);
    expect(hitchy(slow, 0, 30, 40, 40, 1).changes.length).toBeGreaterThan(0);
    const verySlow = new QualityLadder(ladderFor(3), ladderFor(3).length - 1);
    expect(hitchy(verySlow, 0, 300, 250, 250, 1).changes.length).toBeGreaterThan(0);
  });
});

describe('below 1x: the picture drawn smaller and sharpened (Ed, 2026-12-15, question 665: "All three now")', () => {
  it('has 0.85x, 0.75x and 0.6x under the bottom of before, on every screen, at quality 0 with the light bloom', () => {
    for (const dpr of [1, 1.5, 2, 3]) {
      const below = ladderFor(dpr).filter((l) => l.ratio < 1);
      expect(below).toEqual([
        { ratio: 0.6, quality: 0, liteBloom: true }, { ratio: 0.75, quality: 0, liteBloom: true }, { ratio: 0.85, quality: 0, liteBloom: true },
      ]);
      expect(ladderFor(dpr)[3]).toEqual({ ratio: 1, quality: 0, liteBloom: true });
    }
  });

  it('never starts below 1x: a phone at 1.5x, a desktop at 1x or 2x, as before', () => {
    for (const [dpr, start] of [[1, 1], [1.5, 1.5], [3, 1.5], [2, 2]] as const) {
      const levels = ladderFor(dpr);
      expect(levels[startLevel(levels, start, 3)].ratio).toBe(start);
    }
  });

  it('a GPU bound by the pixels, as Ed\'s Intel at 2505x1343, steps down past 1x to a level it can hold', () => {
    // About 9 ms of GPU a million pixels, 3 ms beside (issue #494, report 1): 3.36 million at 1x on a 1.5x screen.
    const frame = (ratio: number) => Math.max(1000 / 60, 3 + 9 * 3.36 * ratio * ratio);
    const levels = ladderFor(1.5);
    const l = new QualityLadder(levels, startLevel(levels, 1.5, 3));
    let now = 0;
    for (let i = 0; i < 20000 && now < 120000; i++) {
      const ms = frame(levels[l.level].ratio);
      now += ms;
      l.sample(now, ms);
    }
    // 1x: 33 ms and 0.85x: 25 ms, too slow (a median over 1/45 s); 0.75x: 20 ms, about 50 frames a second, was held
    // (#490's thresholds); since question 685 every frame there misses a clean 60, so it goes on to 0.6x (15 ms)
    expect(levels[l.level].ratio).toBe(0.6);
    // (a try back at 0.75x after each back-off at most, each failed, and none after the second in the visit: #514's cap,
    // counted from failed climbs only since question 686; so no swinging between the two)
    const ups = l.log.filter((c) => c.to > c.from);
    expect(ups.length).toBeLessThanOrEqual(2);
    expect(l.log.filter((c) => c.failedClimb).length).toBe(ups.length);
  });

  it('a GPU that holds the frame at 1x climbs back from 0.6x', () => {
    const levels = ladderFor(1.5);
    const l = new QualityLadder(levels, 0);
    const { changes } = run(l, 0, 50, 16);
    expect(changes.map((c) => levels[c.to].ratio)).toEqual([0.75, 0.85, 1, 1.5]);
  });
});


describe('frames that miss a clean 60 (Ed, 2026-12-16, question 685: "All, ladder first"; the laptop\'s report 7)', () => {
  /** `seconds` of frames, `share` of them `slowMs` and the rest `fastMs`, spread evenly; changes made */
  function mixed(l: QualityLadder, at: number, seconds: number, fastMs: number, slowMs: number, share: number) {
    const changes = [];
    let now = at;
    let acc = 0;
    while (now < at + seconds * 1000) {
      acc += share;
      const slow = acc >= 1;
      if (slow) acc -= 1;
      const ms = slow ? slowMs : fastMs;
      now += ms;
      const c = l.sample(now, ms);
      if (c) changes.push(c);
    }
    return { now, changes };
  }

  it('steps down from a level where 30% of frames take a third refresh of a 120 Hz panel (25 ms), though the median is 16.7', () => {
    const l = new QualityLadder(ladderFor(1.25), ladderFor(1.25).length - 1);
    const { changes } = mixed(l, 0, 20, 1000 / 60, 25, 0.3);
    expect(changes.length).toBeGreaterThan(0);
    expect(changes[0].to).toBe(changes[0].from - 1);
    expect(changes[0].why).toMatch(/% of frames over 20 ms/);
  });

  it('does not climb from a level that misses 30% (70% at 17 ms, 30% at 25 ms)', () => {
    const levels = ladderFor(1.25);
    const l = new QualityLadder(levels, 5);
    // too many missed to stay: steps down, and never climbs back to where it was in this trace
    const { changes } = mixed(l, 0, 120, 17, 25, 0.3);
    expect(changes.every((c) => c.to < c.from)).toBe(true);
  });

  it('holds a clean 60 with rare hitches: no step down, and it still climbs (a hitch is 1 frame of 300)', () => {
    const l = new QualityLadder(ladderFor(3), 3);
    // a 25 ms frame one in fifty (2%) and a 120 ms hitch one in two hundred
    let now = 0;
    const changes = [];
    for (let i = 0; i < 60 * 60; i++) {
      const ms = i % 200 === 199 ? 120 : i % 50 === 49 ? 25 : 1000 / 60;
      now += ms;
      const c = l.sample(now, ms);
      if (c) changes.push(c);
    }
    expect(changes.length).toBeGreaterThan(0);
    expect(changes.every((c) => c.to > c.from)).toBe(true);
  });

  it('between the two (missing 8 to 20%): neither steps down nor climbs, so it does not swing', () => {
    const l = new QualityLadder(ladderFor(3), 5);
    const { changes } = mixed(l, 0, 120, 1000 / 60, 25, 0.14);
    expect(changes).toHaveLength(0);
  });

  // Question 705 (Ed, 2026-12-19: "1"): a frame made late by its own JavaScript is not a missed refresh.
  function cpuLate(l: QualityLadder, seconds: number, share: number, jsMs: number) {
    const changes = [];
    let now = 0;
    let acc = 0;
    while (now < seconds * 1000) {
      acc += share;
      const late = acc >= 1;
      if (late) acc -= 1;
      const ms = late ? 30 : 1000 / 60;
      now += ms;
      const c = l.sample(now, ms, late ? jsMs : 4);
      if (c) changes.push(c);
    }
    return changes;
  }

  it('does not step down for frames late from their own JavaScript (30% at 30 ms, each with 25 ms of it)', () => {
    const levels = ladderFor(3);
    expect(cpuLate(new QualityLadder(levels, 6), 30, 0.3, 25)).toHaveLength(0);
  });

  it('still steps down for the same frames when their JavaScript was short: the graphics card made them late', () => {
    const levels = ladderFor(3);
    const changes = cpuLate(new QualityLadder(levels, 6), 30, 0.3, 6);
    expect(changes[0]).toMatchObject({ from: 6, to: 5 });
    expect(changes[0].why).toMatch(/% of frames over 20 ms/);
  });

  it('climbs past frames late from their JavaScript, and ?ladderjs=0 (cpuFrameMs Infinity) counts them as before', () => {
    const levels = ladderFor(3);
    expect(cpuLate(new QualityLadder(levels, 4), 30, 0.12, 25).some((c) => c.to > c.from)).toBe(true);
    const before = { ...T, cpuFrameMs: Infinity };
    expect(cpuLate(new QualityLadder(levels, 6, before), 30, 0.3, 25)[0]).toMatchObject({ from: 6, to: 5 });
    expect(cpuLate(new QualityLadder(levels, 4, before), 30, 0.12, 25).some((c) => c.to > c.from)).toBe(false);
    expect(T.cpuFrameMs).toBe(16);
  });

  it('counts only missed refreshes: frames over 50 ms are the CPU\'s hitches, left to #490\'s rule', () => {
    expect(T.missedMs).toBe(20);
    expect(T.hitchMs).toBe(50);
    expect(T.missedDown).toBeGreaterThan(T.missedUp);
  });
});

describe('a level forced (battlebike.setLevel, for measuring a change\'s own cost)', () => {
  it('goes there at once, logged as a change, clamped to the ladder, and nothing if already there', () => {
    const l = new QualityLadder(LADDER, 3);
    const c = l.force(1000, 1);
    expect(c).toMatchObject({ from: 3, to: 1, why: 'forced', nextMs: -1 });
    expect(l.level).toBe(1);
    expect(l.log.length).toBe(1);
    expect(l.force(2000, 1)).toBeNull();
    expect(l.force(3000, 99)?.to).toBe(LADDER.length - 1);
    expect(l.force(4000, -5)?.to).toBe(0);
    // held there: nothing judged, however slow
    expect(l.sample(4500, 100)).toBeNull();
    expect(l.forced).toBe(true);
  });

  it('holds a forced step up until released (REPORT 11: it came back down 2 s later, "too slow after stepping up")', () => {
    const l = new QualityLadder(LADDER, 3);
    l.force(0, 6);
    // a minute of frames far too slow, and of smooth ones: no step either way, and nothing held to remember
    expect(run(l, 0, 60, 50).changes).toEqual([]);
    expect(run(l, 60000, 60, 10).changes).toEqual([]);
    expect([l.level, l.heldNow]).toEqual([6, false]);
    // forced again elsewhere: still held
    l.force(120000, 2);
    expect(run(l, 120000, 30, 50).changes).toEqual([]);
    // released: judged afresh from there, after the settle (and a step down is not counted a failed climb)
    l.release(150000);
    expect(l.forced).toBe(false);
    const down = run(l, 150000, 30, 50).changes;
    expect(down[0]).toMatchObject({ from: 2, to: 1 });
    expect(down[0].failedClimb).toBeUndefined();
  });
});
