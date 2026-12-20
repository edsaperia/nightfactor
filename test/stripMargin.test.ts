import { describe, expect, it } from 'vitest';
import { MARGIN_CUT, marginAlpha } from '../src/render/hyperspace';
/** hyperspace's source: hyperspace.ts and the files split out of it (src/render/hyperspace*.ts) */
const src = Object.values(import.meta.glob<string>('../src/render/hyperspace*.ts', { query: '?raw', import: 'default', eager: true })).join('\n');

// The critical strip's margin outside its rails (the coordinator's live check, 2026-12-08): it was drawn dark and wrote
// depth for metres beyond the rail, so where a fork's branch lay level with the road it hid the branch and left ragged
// black holes onto the void beside the bikes. Outside the rails the strip is now only the rails' glow, drawn as opaque as
// it is bright, and not drawn at all (so writing no depth) where that is faint.
describe("the strip's margin never hides what lies beside it", () => {
  it('a dark margin is not drawn at all, however close to the rail', () => {
    for (const dm of [0.05, 0.3, 1, 3, 6]) expect(marginAlpha(dm, 0.05)).toBe(0);
  });
  it('the bright rail glow is drawn just outside the rail, and gone within a metre and a half', () => {
    expect(marginAlpha(0.1, 2)).toBeGreaterThan(0.9);
    expect(marginAlpha(1.5, 2)).toBe(0);
    for (const dm of [0, 0.2, 0.5, 1, 1.4, 2, 4]) {
      const a = marginAlpha(dm, 2);
      expect(a === 0 || a >= MARGIN_CUT).toBe(true);
    }
  });
  it('the shader discards the faint margin (so it writes no depth) by the same rule', () => {
    expect(src).toContain('float glowA = clamp(max(col.r, max(col.g, col.b)) * 1.5, 0.0, 1.0);');
    expect(src).toContain('if (inside < 0.5 && edgeA < ${MARGIN_CUT}) discard;');
  });
});

describe('the far end of the strip never reads as an edge', () => {
  it('the vortex is drawn before the strip, so the strip fades over it rather than cutting it away', () => {
    expect(src).toContain('this.vortex.renderOrder = 0.5;');
  });
});

// Ed, 2026-12-08 (question 499): "the edges of the ribbon should fade out wider, so it looks like part of an infinite
// surface rather than a ribbon".
describe('the surface carries on past the rails', () => {
  // (a road and a half each side since Ed, 2026-12-08: "increase the 'ribbon is part of an infinite surface' effect")
  it('works ζ out from σ = −1.5 to 2.5 and draws it past the rails with a cheap shader that writes no depth', () => {
    expect(src).toContain('const SIGMA_LO = -1.5;');
    expect(src).toContain('const SIGMA_HI = 2.5;');
    expect(src).toContain('zetaRowComplex(T0 + k * DT, SIGMA_LO, SIGMA_HI,');
    expect(src).toContain('fragmentShader: RIBBON_OUTER_FRAG');
    expect(src).toMatch(/RIBBON_OUTER_FRAG,\s*transparent: true,\s*depthWrite: false/);
    // a road and a half beyond each rail, and the strip's own shader stops 2 m past them
    expect(src).toContain('const margin = w * MARGIN;');
    expect(src).toContain('if (vSigma * vWidth < -2.0 || (1.0 - vSigma) * vWidth < -2.0) discard;');
  });
});
