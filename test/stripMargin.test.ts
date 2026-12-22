import { describe, expect, it } from 'vitest';
/** hyperspace's source: hyperspace.ts and the files split out of it (src/render/hyperspace*.ts) */
const src = Object.values(import.meta.glob<string>('../src/render/hyperspace*.ts', { query: '?raw', import: 'default', eager: true })).join('\n');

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
    // a road and a half beyond each side, and the strip's own shader stops at them (so it writes no depth out there)
    expect(src).toContain('const margin = w * MARGIN;');
    expect(src).toContain('if (vSigma < 0.0 || vSigma > 1.0) discard;');
  });
});
