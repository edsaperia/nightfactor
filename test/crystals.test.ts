import { describe, expect, it } from 'vitest';
import { buildTree, grownAt, plantFor, PLANT_DEFAULTS } from '../src/render/crystalTree';

describe('crystal trees', () => {
  it('are the same tree for the same seed, and another for another', () => {
    const a = buildTree({ seed: 5, levels: 5, height: 40 });
    const b = buildTree({ seed: 5, levels: 5, height: 40 });
    const c = buildTree({ seed: 6, levels: 5, height: 40 });
    expect(Array.from(a.position)).toEqual(Array.from(b.position));
    expect(Array.from(a.position)).not.toEqual(Array.from(c.position));
  });

  it('grow deeper with more levels, and stay a size the frame can afford', () => {
    let last = 0;
    for (let levels = 1; levels <= 6; levels++) {
      const t = buildTree({ seed: 9, levels, height: 40 });
      expect(t.vertices).toBeGreaterThan(last);
      last = t.vertices;
    }
    // Six levels, every fork three-way: still under 40,000 triangles.
    const worst = buildTree({ seed: 9, levels: 6, height: 40, bushy: 1 });
    expect(worst.vertices / 3).toBeLessThan(40000);
  });

  it('stand on the ground at about their height, and never grow down into it', () => {
    for (let seed = 1; seed < 30; seed++) {
      const t = buildTree({ seed, levels: 5, height: 40 });
      expect(t.top).toBeGreaterThan(20);
      expect(t.top).toBeLessThan(70);
      for (let i = 0; i < t.vertices; i++) expect(t.position[i * 3 + 1]).toBeGreaterThan(-3);
    }
  });

  it('start as nothing, end as the whole tree, and the crystals come last', () => {
    const t = buildTree({ seed: 11, levels: 5, height: 40 });
    for (let i = 0; i < t.vertices; i++) {
      const at0 = grownAt(t, i, 0);
      // At the start every vertex is at its branch's foot (nothing is drawn: every triangle is a point).
      for (let k = 0; k < 3; k++) expect(at0[k]).toBeCloseTo(t.base[i * 3 + k], 4);
      const at1 = grownAt(t, i, 1);
      for (let k = 0; k < 3; k++) expect(at1[k]).toBeCloseTo(t.position[i * 3 + k], 4);
      expect(t.when[i * 4]).toBeGreaterThanOrEqual(0);
      expect(t.when[i * 4 + 1]).toBeLessThanOrEqual(1 + 1e-6);
    }
    const tipStarts: number[] = [];
    for (let i = 0; i < t.vertices; i++) if (t.when[i * 4 + 3] > 0) tipStarts.push(t.when[i * 4]);
    expect(tipStarts.length).toBeGreaterThan(0);
    expect(Math.min(...tipStarts)).toBeGreaterThan(0.6);
  });

  it('are planted big and deep when slow, small and few towards the starfield, and not at all in it', () => {
    const slow = plantFor(PLANT_DEFAULTS.plantAt / PLANT_DEFAULTS.fullTime - 1);
    const mid = plantFor(200);
    const fast = plantFor(PLANT_DEFAULTS.plantAt / PLANT_DEFAULTS.leastTime + 1);
    expect(slow.levels).toBe(PLANT_DEFAULTS.maxLevels);
    expect(slow.chance).toBe(1);
    expect(mid.levels).toBeLessThan(slow.levels);
    expect(mid.height).toBeLessThan(slow.height);
    expect(fast.chance).toBe(0);
    expect(fast.levels).toBe(PLANT_DEFAULTS.minLevels);
    expect(slow.growSeconds).toBeGreaterThan(mid.growSeconds);
  });

  it('grow roots downwards, under the ground, and the width knob spreads the branches out', () => {
    const roots = buildTree({ seed: 4, levels: 4, height: 18, down: true, stem: 0.3, crystals: 0, lift: -0.25 });
    for (let i = 0; i < roots.vertices; i++) expect(roots.position[i * 3 + 1]).toBeLessThan(1);
    const narrow = buildTree({ seed: 4, levels: 5, height: 40, width: 0.5 });
    const wide = buildTree({ seed: 4, levels: 5, height: 40, width: 2 });
    expect(wide.reach).toBeGreaterThan(narrow.reach * 1.5);
  });

  it('make branches longer with the branch length knob, the trunk left as it is', () => {
    const short = buildTree({ seed: 8, levels: 5, height: 40, reach: 1 });
    const long = buildTree({ seed: 8, levels: 5, height: 40, reach: 2 });
    expect(long.reach).toBeGreaterThan(short.reach * 1.5);
    expect(long.top).toBeGreaterThan(short.top * 1.3);
  });
});
