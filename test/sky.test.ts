import { describe, expect, it } from 'vitest';
import {
  BOLT_SEGMENTS, blendSky, dirichletSums, galaxyDensity, GALAXY_N, GALAXY_T, Lightning, makeBolt, makeSkyNow,
  PALETTE_SKY, SKIES, skyColours, skyFor, skyRandom,
} from '../src/render/skyLook';
import { PALETTES } from '../src/render/palettes';
import { chroma, deltaEHex, hueGap } from '../src/render/colorMath';

const DEG = Math.PI / 180;

describe('the Dirichlet galaxy', () => {
  it('sums n^-(1/2 + it) term by term', () => {
    const s = dirichletSums(GALAXY_T, 3);
    expect(s[0]).toBeCloseTo(1, 12);
    expect(s[1]).toBeCloseTo(0, 12);
    const re2 = 1 + Math.cos(-GALAXY_T * Math.log(2)) / Math.SQRT2;
    expect(s[2]).toBeCloseTo(re2, 12);
    // At t = 0 the sums are plain sums of 1/sqrt(n).
    const z = dirichletSums(0, 4);
    expect(z[6]).toBeCloseTo(1 + 1 / Math.SQRT2 + 1 / Math.sqrt(3) + 0.5, 12);
    expect(z[7]).toBe(0);
  });

  it('closes on zeta(1/2 + 1000i) once the Euler-Maclaurin tail is added (it is computed properly)', () => {
    const t = GALAXY_T;
    // ζ(s) ≈ S_N + N^(1−s)/(s−1) − N^(−s)/2, with s = ½ + it: the same value from 1,500 terms and from 6,000.
    const estimate = (n: number) => {
      const s = dirichletSums(t, n);
      const lnN = Math.log(n);
      const a = Math.sqrt(n);
      const nr = a * Math.cos(-t * lnN);
      const ni = a * Math.sin(-t * lnN);
      const den = 0.25 + t * t;
      const b = 0.5 / Math.sqrt(n);
      return [
        s[(n - 1) * 2] + (nr * -0.5 + ni * t) / den - b * Math.cos(-t * lnN),
        s[(n - 1) * 2 + 1] + (ni * -0.5 - nr * t) / den - b * Math.sin(-t * lnN),
        s[(n - 1) * 2],
        s[(n - 1) * 2 + 1],
      ];
    };
    const a = estimate(GALAXY_N);
    const b = estimate(6000);
    expect(Math.hypot(a[0] - b[0], a[1] - b[1])).toBeLessThan(0.005);
    // Without the tail the partial sums themselves still wander (the curve's last whorl).
    expect(Math.hypot(a[2] - b[2], a[3] - b[3])).toBeGreaterThan(0.01);
  });

  it('makes a picture with its light in whorls, not at the edges', () => {
    const size = 64;
    const g = galaxyDensity(size);
    let total = 0;
    let max = 0;
    let edge = 0;
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const v = g[y * size + x];
      expect(Number.isFinite(v)).toBe(true);
      total += v;
      max = Math.max(max, v);
      if (x < 3 || y < 3 || x >= size - 3 || y >= size - 3) edge += v;
    }
    expect(total).toBeGreaterThan(0);
    expect(edge).toBe(0);
    // The whorls are many turns of the curve laid over each other: far denser than the arms.
    expect(max).toBeGreaterThan((total / (size * size)) * 50);
  });
});

describe('the skies', () => {
  it('gives every palette a sky of its own, and every named sky is one of them or a test sky', () => {
    for (const p of PALETTES) {
      expect(PALETTE_SKY[p.id], p.id).toBeDefined();
      expect(SKIES[PALETTE_SKY[p.id]], p.id).toBeDefined();
    }
    expect(skyFor('dusk')).toBe(SKIES.sunset);
    expect(skyFor('moon')).toBe(SKIES.night);
    expect(skyFor('storm')).toBe(SKIES.storm);
    for (const name of ['sunset', 'night', 'storm']) expect(SKIES[name]).toBeDefined();
  });

  it('keeps the sun low on the horizon, its lower part below it (readability: obstacles appear at the vanishing point)', () => {
    for (const [name, s] of Object.entries(SKIES)) {
      if (s.sun <= 0) continue;
      expect(s.sunEl, name).toBeLessThan(8 * DEG);
      expect(s.sunEl - s.sunR, name).toBeLessThan(0);
    }
  });

  it("never uses its palette's hazard colour (at least ΔE 25 from it, and 45° round the hue circle from every hued colour)", () => {
    for (const p of PALETTES) {
      for (const c of skyColours(skyFor(p.id))) {
        expect(deltaEHex(p.hazard, c), `${p.id} ${c}`).toBeGreaterThanOrEqual(25);
        if (chroma(c) >= 20) expect(hueGap(p.hazard, c), `${p.id} ${c}`).toBeGreaterThanOrEqual(45);
      }
    }
  });

  it('blends from one sky into the next: exactly each at the ends, part way between', () => {
    const a = SKIES.sunset;
    const b = SKIES.night;
    const out = makeSkyNow();
    blendSky(a, b, 0, out);
    expect(out.sun).toBe(a.sun);
    expect(out.moonEl).toBe(a.moonEl);
    blendSky(a, b, 1, out);
    expect(out.moon).toBe(b.moon);
    expect(out.galaxy).toBe(b.galaxy);
    blendSky(a, b, 0.5, out);
    expect(out.sun).toBeCloseTo(0.5, 9);
    // The moon rises as the night comes in: from below the horizon to its place.
    expect(out.moonEl).toBeGreaterThan(a.moonEl);
    expect(out.moonEl).toBeLessThan(b.moonEl);
    for (const c of out.sunTop) expect(c).toBeGreaterThanOrEqual(0);
  });
});

describe('the lightning', () => {
  it('draws a forked bolt from the cloud base down to the horizon, within the shader’s segments', () => {
    const r = skyRandom(7);
    for (let i = 0; i < 50; i++) {
      const b = makeBolt(r, 0);
      expect(b.count).toBeLessThanOrEqual(BOLT_SEGMENTS);
      expect(b.main).toBeGreaterThan(8);
      expect(b.count).toBeGreaterThan(b.main);
      // The main channel runs downwards, from high up to just below the horizon.
      expect(b.seg[1]).toBeGreaterThan(15 * DEG);
      expect(b.seg[(b.main - 1) * 4 + 3]).toBeLessThan(0);
      for (let k = 0; k < b.main; k++) expect(b.seg[k * 4 + 3]).toBeLessThan(b.seg[k * 4 + 1]);
    }
  });

  it('strikes every 6 to 16 s in a full storm, never with no storm, and the thunder follows each flash', () => {
    const dt = 1 / 60;
    const quiet = new Lightning(skyRandom(1));
    for (let i = 0; i < 60 * 60; i++) {
      expect(quiet.update(dt, 0)).toBe(0);
      expect(quiet.flash).toBe(0);
    }
    const l = new Lightning(skyRandom(2));
    const strikes: number[] = [];
    const thunders: number[] = [];
    let was = 0;
    for (let i = 0; i < 60 * 120; i++) {
      const th = l.update(dt, 1);
      const f = l.flash;
      expect(f).toBeLessThanOrEqual(1);
      if (f >= 0.99 && was < 0.99) strikes.push(i * dt);
      if (th > 0) thunders.push(i * dt);
      was = f;
    }
    expect(strikes.length).toBeGreaterThanOrEqual(120 / 16 - 1);
    expect(strikes.length).toBeLessThanOrEqual(120 / 6 + 1);
    for (let k = 1; k < strikes.length; k++) {
      const gap = strikes[k] - strikes[k - 1];
      expect(gap).toBeGreaterThanOrEqual(6 - 0.02);
      expect(gap).toBeLessThanOrEqual(16 + 0.02);
    }
    // Each thunder comes 0.8 to 2.4 s after a strike.
    for (const t of thunders) {
      const d = t - Math.max(...strikes.filter((s) => s <= t));
      expect(d).toBeGreaterThanOrEqual(0.8 - 0.02);
      expect(d).toBeLessThanOrEqual(2.4 + 0.02);
    }
  });

  it('flashes briefly: gone a little over a second after the strike', () => {
    const l = new Lightning(skyRandom(3));
    l.strike();
    expect(l.flash).toBe(1);
    for (let i = 0; i < 75; i++) l.update(1 / 60, 0);
    expect(l.flash).toBe(0);
  });
});
