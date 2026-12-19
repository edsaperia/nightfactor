/**
 * Phones back at their sharpness (Ed, 2026-12-16, question 686: "Fix all three (Recommended)", after "frame rate on mobile
 * is now very good but resolution is too low"; his iPhone at 0.6x at a steady 59 frames a second, 584 s into a ride).
 */
import { describe, expect, it } from 'vitest';
import { BELOW_1X_FROM_PIXELS, describeLevel, LADDER_TIMING as T, ladderFor, QualityLadder, startLevel } from '../src/render/qualityLadder';
import { qualityKey } from '../src/render/qualityMemory';
import { startTestWanted } from '../src/render/startProbe';
import qualitySource from '../src/render/viewQuality.ts?raw';
import mainSource from '../src/main.ts?raw';

/** a steady seeded generator */
function rng(seed: number) {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) / 2147483647);
}
const gauss = (r: () => number) => Math.sqrt(-2 * Math.log(r() + 1e-12)) * Math.cos(2 * Math.PI * r());

describe('a phone is not held low by its own JavaScript', () => {
  it('judges frames by the display\'s refresh (the rAF timestamp), not by when the frame\'s work ends', () => {
    expect(mainSource).toContain('view.frameStamp = now;');
    expect(qualitySource).toContain('const now = v.frameStamp ?? performance.now();');
  });

  it('a steady 60 whose JavaScript swings climbs and never steps down, timed by the refresh; timed by the work\'s end it sank', () => {
    const levels = ladderFor(3, 390 * 844);
    const r = rng(7);
    let lastJs = 8;
    const refresh = new QualityLadder(levels, startLevel(levels, 1.5, 3) - 2);
    const work = new QualityLadder(levels, startLevel(levels, 1.5, 3) - 2);
    let tr = 0;
    let tw = 0;
    for (let i = 0; i < 60 * 120; i++) {
      const js = 8 + 2.5 * gauss(r);
      // the refresh: always 16.7; the end of the work: 16.7 plus this frame's JavaScript less the last one's
      const byRefresh = 1000 / 60;
      const byWork = Math.max(4, 1000 / 60 + js - lastJs);
      lastJs = js;
      tr += byRefresh;
      tw += byWork;
      refresh.sample(tr, byRefresh);
      work.sample(tw, byWork);
    }
    expect(refresh.log.every((c) => c.to > c.from)).toBe(true);
    expect(refresh.level).toBe(levels.length - 1);
    // (the fault it fixes: about a fifth of the frames read as missing a refresh, so it stepped down)
    expect(work.log.some((c) => c.to < c.from)).toBe(true);
  });
});

describe('the start on a phone, and its floor', () => {
  it('on a touch device with no timer on its graphics card (Safari), no start test: the usual 1.5x with everything', () => {
    expect(startTestWanted(true, false)).toBe(false);
    expect(startTestWanted(true, true)).toBe(true);
    expect(startTestWanted(false, false)).toBe(true);
    const levels = ladderFor(3, 390 * 844);
    expect(levels[startLevel(levels, 1.5, 3)]).toEqual({ ratio: 1.5, quality: 3 });
  });

  it('a phone\'s ladder has no levels below 1x; a large window keeps them', () => {
    for (const [w, h] of [[390, 844], [402, 714], [430, 932], [844, 390], [1024, 1366]]) {
      const levels = ladderFor(3, w * h);
      expect(levels.every((l) => l.ratio >= 1), `${w}x${h}`).toBe(true);
      expect(describeLevel(levels[0])).toBe('1x no lens or reflection, light bloom');
    }
    // Ed's laptop at 2505x1343 (3.4 million pixels at 1x), for which they were made
    expect(ladderFor(1.5, 2505 * 1343).filter((l) => l.ratio < 1).map((l) => l.ratio)).toEqual([0.6, 0.75, 0.85]);
    expect(BELOW_1X_FROM_PIXELS).toBe(1.5e6);
  });

  it('what was remembered before is not read: every device learns its level again', () => {
    expect(qualityKey('Apple GPU', 402, 874, 3)).toMatch(/^nightfactor\.quality2\|/);
  });
});

describe('a long ride with a few heavy moments does not lock a phone low (question 686)', () => {
  it('ten minutes at a steady 60 with four 5 s bursts at 25 frames a second (heavy moments): it ends at its best level', () => {
    const levels = ladderFor(3, 390 * 844);
    const l = new QualityLadder(levels, startLevel(levels, 1.5, 3));
    let now = 0;
    const heavy = (t: number) => [90, 200, 330, 450].some((b) => t >= b && t < b + 5);
    while (now < 600000) {
      const ms = heavy(now / 1000) ? 40 : 1000 / 60;
      now += ms;
      l.sample(now, ms);
    }
    // (before: each burst cost three levels, every level left twice was locked for the visit, and it ended at 0.85x)
    expect(l.level).toBe(levels.length - 1);
    // the heavy moments did step it down (it judges play), one level each, none of them a failed climb
    const downs = l.log.filter((c) => c.to < c.from);
    expect(downs.length).toBeGreaterThan(0);
    expect(downs.every((c) => !c.failedClimb)).toBe(true);
  });

  it('a 5 s burst costs at most one level (Ed, question 687: "Yes, one level a burst (Recommended)")', () => {
    for (const burstMs of [40, 60, 100]) {
      const levels = ladderFor(3, 390 * 844);
      const l = new QualityLadder(levels, levels.length - 1);
      let now = 0;
      // held smooth first, then the burst, then smooth again for 2 s
      while (now < 20000) { now += 1000 / 60; l.sample(now, 1000 / 60); }
      const before = l.level;
      while (now < 25000) { now += burstMs; l.sample(now, burstMs); }
      while (now < 27000) { now += 1000 / 60; l.sample(now, 1000 / 60); }
      expect(before - l.level, `${burstMs} ms frames`).toBeLessThanOrEqual(1);
    }
    // a device that really is far too slow still comes all the way down, a level every few seconds
    const slow = new QualityLadder(ladderFor(3), ladderFor(3).length - 1);
    let t = 0;
    while (t < 60000) { t += 1000 / 20; slow.sample(t, 1000 / 20); }
    expect(slow.level).toBe(0);
  });

  it('a climb that fails twice in a visit is locked for 10 minutes (#514), not the rest of the visit', () => {
    const levels = ladderFor(3, 390 * 844);
    const l = new QualityLadder(levels, 0);
    let now = 0;
    for (let k = 0; k < 2; k++) {
      // smooth until it climbs to 1.5x, then too slow there
      while (l.level === 0) { now += 1000 / 60; l.sample(now, 1000 / 60); }
      while (l.level === 1) { now += 40; l.sample(now, 40); }
      now = Math.max(now, l.retryTime(1));
    }
    // locked for the back-off's cap (10 minutes), no longer the rest of the visit (question 686)
    const last = l.log[l.log.length - 1];
    expect(last.failedClimb).toBe(true);
    expect(l.retryTime(1) - last.at).toBeCloseTo(T.backOffCapMs, 6);
    expect(l.retryTime(1)).toBeLessThan(Infinity);
    expect(T.triesPerVisit).toBe(2);
  });
});
