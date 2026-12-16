/**
 * The first visit's start level, from a quick test at load (Ed, 2026-12-16, question 682: "Quick test at load";
 * src/render/startProbe.ts). The figures are the laptop's (issue #494): report 6 on the Intel chip's built-in panel
 * (1440x765 CSS at 2: 1x took 5.6 ms of the GPU, 1.5x 15 or so, 2x 27 at quality 1 and more with everything), report 1
 * for the RTX 4060 on a 4K monitor (the top level about 14 ms).
 */
import { describe, expect, it } from 'vitest';
import { ladderFor } from '../src/render/qualityLadder';
import { chooseStart, levelLoad, START_BUDGET } from '../src/render/startProbe';

const panel = ladderFor(2);
const top = panel.length - 1;
const oneX = panel.findIndex((l) => l.ratio === 1);

describe('the start level from a quick test at load', () => {
  it('starts a weak GPU at 1x on the panel, where the ladder settled on its own after 19 s', () => {
    // the top level (2x, everything) about 35 ms on the Intel chip; 1x 5.6 ms
    const at = chooseStart(panel, [{ level: top, ms: 35 }, { level: oneX, ms: 5.6 }], 1440, 765, START_BUDGET.gpuMs);
    expect(panel[at!]).toEqual({ ratio: 1, quality: 0, liteBloom: true });
  });

  it('starts a fast GPU at the top', () => {
    expect(chooseStart(panel, [{ level: top, ms: 6 }, { level: oneX, ms: 1.5 }], 1440, 765, START_BUDGET.gpuMs)).toBe(top);
    expect(chooseStart(panel, [{ level: top, ms: 9 }], 1920, 1080, START_BUDGET.gpuMs)).toBe(top);
  });

  it('starts in between where the estimate allows: never above a level timed over budget', () => {
    // a middling GPU: the top 20 ms, 1x 3 ms (the 1.5x levels fit)
    const at = chooseStart(panel, [{ level: top, ms: 20 }, { level: oneX, ms: 3 }], 1440, 765, START_BUDGET.gpuMs)!;
    expect(at).toBeGreaterThan(oneX);
    expect(at).toBeLessThan(top);
    // 1x itself over budget: below 1x
    expect(chooseStart(panel, [{ level: top, ms: 90 }, { level: oneX, ms: 20 }], 2505, 1343, START_BUDGET.gpuMs)!).toBeLessThan(oneX);
    // far too slow everywhere: the bottom
    expect(chooseStart(panel, [{ level: top, ms: 400 }, { level: oneX, ms: 100 }], 1440, 765, START_BUDGET.gpuMs)).toBe(0);
  });

  it('starts as before when nothing could be timed', () => {
    expect(chooseStart(panel, [], 1440, 765, START_BUDGET.gpuMs)).toBeNull();
    expect(chooseStart(panel, [{ level: top, ms: NaN }], 1440, 765, START_BUDGET.gpuMs)).toBeNull();
  });

  it('weighs a level by its pixels and what each costs', () => {
    expect(levelLoad({ ratio: 1, quality: 0, liteBloom: true }, 1000, 1000)).toBeCloseTo(1, 9);
    expect(levelLoad({ ratio: 2, quality: 3 }, 1000, 1000)).toBeCloseTo(4 * 1.29, 9);
    expect(START_BUDGET.gpuMs).toBeLessThan(1000 / 60);
  });
});
