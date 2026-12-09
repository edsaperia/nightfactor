import { describe, expect, it } from 'vitest';
import { calmFade, calmShare, HAZARD_CALM } from '../src/render/hazardCalm';

// The calm hazard look (Ed, 2026-12-09, question 539): toned-down highlights far off, none close up.
describe('the calm hazard look', () => {
  it('at 0 is the old look: every part whole, nothing fading', () => {
    for (const v of [HAZARD_CALM.body, HAZARD_CALM.chevrons, HAZARD_CALM.edges, HAZARD_CALM.rim, HAZARD_CALM.wash, HAZARD_CALM.wall]) {
      expect(calmShare(v, 0)).toBe(1);
    }
    for (const d of [0, 10, 40, 200]) expect(calmFade(d, 0)).toBe(1);
  });

  it('at 1 keeps only highlights, toned down: no chevrons, no wash, edges and rim at most half', () => {
    expect(calmShare(HAZARD_CALM.chevrons, 1)).toBe(0);
    expect(calmShare(HAZARD_CALM.wash, 1)).toBe(0);
    expect(calmShare(HAZARD_CALM.edges, 1)).toBeLessThanOrEqual(0.5);
    expect(calmShare(HAZARD_CALM.rim, 1)).toBeLessThanOrEqual(0.5);
    expect(calmShare(HAZARD_CALM.body, 1)).toBeLessThanOrEqual(0.25);
  });

  it('at 1 fades out close up: none within fadeFrom, all of it past fadeTo, never rising as it nears', () => {
    expect(calmFade(0, 1)).toBe(0);
    expect(calmFade(HAZARD_CALM.fadeFrom, 1)).toBe(0);
    expect(calmFade(HAZARD_CALM.fadeTo, 1)).toBe(1);
    expect(calmFade(500, 1)).toBe(1);
    let last = 1;
    for (let d = 100; d >= 0; d -= 1) {
      const f = calmFade(d, 1);
      expect(f).toBeLessThanOrEqual(last);
      last = f;
    }
  });
});
