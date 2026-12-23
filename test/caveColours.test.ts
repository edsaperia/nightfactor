/** The caves' colours (src/render/caveColours.ts) in every palette and in the blends the drift passes through. */
import '../src/levelsPage'; // (hyperspace's levels, asked for)
import { describe, expect, it } from 'vitest';
import { CAVE_PRIMES, CAVE_TONES, caveColours } from '../src/render/caveColours';
import { redness, type RGB } from '../src/render/offRed';
import { forceBlend, live, primeColor } from '../src/render/colors';
import { PALETTES } from '../src/render/palettes';

const now = () => { const [a, b, c] = CAVE_PRIMES.map((p) => { const k = primeColor(p); return [k.r, k.g, k.b] as RGB; }); return caveColours(a, b, c); };
const light = (c: RGB) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const mix = (a: RGB, b: RGB, t: number) => a.map((v, i) => v + (b[i] - v) * t) as RGB;

describe('the rock in the palette', () => {
  it('is as dark in every palette and blend, never near the hazard red, and moves without a jump', () => {
    forceBlend('ink');
    const red = live.hazard.color;
    expect(redness([red.r, red.g, red.b])).toBeGreaterThan(0.95);
    let most = 0, step = 0, where = '';
    for (const a of PALETTES) for (const b of PALETTES) {
      if (a === b) continue;
      let last: RGB[] | null = null;
      for (let w = 0; w <= 1.0001; w += 0.05) {
        forceBlend(a.id, b.id, w);
        const { cool, mid, warm } = now();
        expect(light(cool)).toBeCloseTo(CAVE_TONES.cool, 6);
        expect(light(mid)).toBeCloseTo(CAVE_TONES.mid, 6);
        expect(light(warm)).toBeCloseTo(CAVE_TONES.warm, 6);
        // (what the shader makes between them, too)
        for (let t = 0; t <= 1; t += 0.25) for (const c of [mix(cool, mid, t), mix(mid, warm, t)]) if (redness(c) > most) { most = redness(c); where = `${a.id} ${b.id} ${w.toFixed(2)}`; }
        const all = [cool, mid, warm];
        if (last) all.forEach((c, i) => c.forEach((v, k) => { step = Math.max(step, Math.abs(v - last![i][k]) / [CAVE_TONES.cool, CAVE_TONES.mid, CAVE_TONES.warm][i]); }));
        last = all;
      }
    }
    forceBlend(null);
    // (the palettes' own orange, prime 23 of ink, is 0.51; pure red 1)
    expect(`${where}: ${most.toFixed(3)} ${most < 0.45}`).toContain('true');
    expect(step).toBeLessThan(1.2);
  });
});
