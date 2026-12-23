/**
 * Colours kept off the hazard's red through the drift (src/render/colors.ts PaletteColours; the coordinator, 2026-12-23: "a small change
 * of palette must give a small change of colour"). Worked out of the half-way colours, some went most of the way across in one step.
 */
import { afterAll, describe, expect, it } from 'vitest';
import { rockIn } from '../src/render/caveColours';
import { skyIn } from '../src/render/cloudColours';
import { forceBlend, PaletteColours, setPalette } from '../src/render/colors';
import { glassIn } from '../src/render/grove';
import { AMBER, luminance, PLUM, REDDEST, redness, type RGB } from '../src/render/offRed';
import { PALETTES, type Palette } from '../src/render/palettes';
import { rangeIn } from '../src/render/zetaRange';

afterAll(() => { forceBlend(null); setPalette('ink'); });
const USERS: Record<string, (p: Palette) => RGB[]> = {
  rock: rockIn,
  'clouds and sky': (p) => skyIn(p, 0.75),
  'trees and crystals': glassIn,
  'mountains, amber': (p) => rangeIn(p, AMBER),
  'mountains, plum': (p) => rangeIn(p, PLUM),
};
/** the drift's own steps (colors.ts advance): a change of palette is 40 s in hyperspace, 2,400 frames, and the colours move in this many */
const STEPS = 512;

describe('a colour kept off red, through every change from one palette to another', () => {
  setPalette('ink');
  for (const [name, make] of Object.entries(USERS)) it(name, { timeout: 60000 }, () => {
    const live = new PaletteColours(make);
    let step = 0, red = 0, where = '';
    for (const a of PALETTES) {
      forceBlend(a.id);
      // (while a palette holds, exactly what is worked out of it)
      expect(live.get()).toEqual(make(a));
      // (none of them so red that the way to another would begin with a step)
      for (const c of make(a)) expect(redness(c)).toBeLessThanOrEqual(REDDEST);
      for (const b of PALETTES) {
        if (a === b) continue;
        let was = make(a);
        for (let k = 1; k <= STEPS; k++) {
          forceBlend(a.id, b.id, k / STEPS);
          const now = live.get();
          now.forEach((c, i) => {
            // (as the jump watcher has it: the square root, about as the eye does. It calls 0.08 in one frame a jump)
            for (let j = 0; j < 3; j++) step = Math.max(step, Math.abs(Math.sqrt(c[j]) - Math.sqrt(was[i][j])));
            const r = redness(c);
            if (r > red) { red = r; where = `${a.id} to ${b.id} at ${(k / STEPS).toFixed(2)}, ${i}`; }
          });
          was = now as RGB[];
        }
        was.forEach((c, i) => c.forEach((v, j) => expect(v).toBeCloseTo(make(b)[i][j], 9)));
      }
    }
    expect(step).toBeLessThan(0.05);
    expect(`${where}: ${red.toFixed(2)} ${red <= REDDEST + 1e-6}`).toContain('true');
  });
  it('two of one brightness keep it all the way', () => {
    const live = new PaletteColours(rockIn);
    forceBlend('acid', 'poppy', 0.41);
    expect(luminance(live.get()[0] as RGB)).toBeCloseTo(luminance(rockIn(PALETTES[0])[0]), 6);
  });
});
