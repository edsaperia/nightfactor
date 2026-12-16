/**
 * Phones back at their sharpness (Ed, 2026-12-16, question 686: "Fix all three (Recommended)", after "frame rate on mobile
 * is now very good but resolution is too low"; his iPhone at 0.6x at a steady 59 frames a second, 584 s into a ride).
 */
import { describe, expect, it } from 'vitest';
import { BELOW_1X_FROM_PIXELS, describeLevel, LADDER_TIMING as T, ladderFor, QualityLadder, startLevel } from '../src/render/qualityLadder';
import { qualityKey } from '../src/render/qualityMemory';
import { startTestWanted } from '../src/render/startProbe';
import viewSource from '../src/render/view.ts?raw';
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
    expect(viewSource).toContain('const now = this.frameStamp ?? performance.now();');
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
  it('ten minutes at a steady 60 with four 5 s bursts at 25 frames a second: never at the bottom, nothing locked, the top again later', () => {
    const levels = ladderFor(3, 390 * 844);
    const l = new QualityLadder(levels, startLevel(levels, 1.5, 3));
    let now = 0;
    const heavy = (t: number) => [90, 200, 330, 450].some((b) => t >= b && t < b + 5);
    while (now < 600000) {
      const ms = heavy(now / 1000) ? 40 : 1000 / 60;
      now += ms;
      l.sample(now, ms);
    }
    // not at the bottom, and nothing locked for the visit (before, every level it had left twice was: it ended at 0.85x)
    expect(levels[l.level].ratio).toBe(1.5);
    expect(levels.every((_, i) => l.retryTime(i) !== Infinity)).toBe(true);
    // the heavy moments did step it down (it judges play)
    expect(l.log.some((c) => c.to < c.from && !c.failedClimb)).toBe(true);
    // and once their back-offs are over (they double: 60 s, 120 s, 240 s...) it climbs to the top again
    const later = now + 10 * 60000;
    while (now < later) {
      now += 1000 / 60;
      l.sample(now, 1000 / 60);
    }
    expect(l.level).toBe(levels.length - 1);
  });

  it('a climb that fails twice in a visit is still not tried a third time (#514)', () => {
    const levels = ladderFor(3, 390 * 844);
    const l = new QualityLadder(levels, 0);
    let now = 0;
    for (let k = 0; k < 2; k++) {
      // smooth until it climbs to 1.5x, then too slow there
      while (l.level === 0) { now += 1000 / 60; l.sample(now, 1000 / 60); }
      while (l.level === 1) { now += 40; l.sample(now, 40); }
      now = Math.max(now, l.retryTime(1));
    }
    expect(l.retryTime(1)).toBe(Infinity);
    expect(T.triesPerVisit).toBe(2);
  });
});
