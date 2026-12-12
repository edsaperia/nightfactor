/**
 * Whole-body patterns on the mechs (Ed, 2026-12-10: "Large pattern camo in various colours ... black/yellow hazard
 * stripes across the whole body"; src/render/camo.ts). The code rides in the paint's `aTint` on top of the tint, so
 * it must come back out exactly; the patterns must tile and use all four colours; a camouflaged mech's painted armour
 * carries it, its dark joints and its marks do not, and the hazard stripes are always the yellow and black set.
 */
import { describe, expect, it } from 'vitest';
import { CAMO_COLOUR_SETS, CAMO_PATTERNS, CAMO_SETS, camoPatternData, camoSet, HAZARD_SET, packCamo, packTint, unpackCamo } from '../src/render/camo';
import { CAMO_PREVIEW, LINE_PREVIEW, variantModel } from '../src/render/obstacleCatalogue';
import { CAMO_FACTION, FACTION_COUNT, FACTION_IDS } from '../src/render/mechs';

describe('mech patterns', () => {
  it('a code packed with a tint comes back out whole, and the tint with it (float32, as the shader reads it)', () => {
    for (const pattern of CAMO_PATTERNS) for (const set of [0, 5, HAZARD_SET]) for (const s of [0.5, 1, 1.7, 4, 12]) for (const seed of [0, 7]) {
      const code = packCamo(pattern, set, s, seed);
      for (const tint of [0, 0.2, 0.6, 1]) {
        const a = Math.fround(packTint(tint, code));
        expect(Math.floor(a)).toBe(code);
        expect(Math.abs(a - code - Math.min(tint, 0.98))).toBeLessThan(0.01);
      }
      const u = unpackCamo(code);
      expect(u.pattern).toBe(pattern);
      expect(u.set).toBe(set);
      expect(u.seed).toBe(seed);
      expect(Math.abs(Math.log2(u.s / s))).toBeLessThanOrEqual(1 / 16 + 1e-9);
    }
    // No pattern: the tint as it was.
    expect(packTint(0.3, 0)).toBe(0.3);
  });

  it('the four patterns use all four colours, the base the commonest, and tile without a seam', () => {
    const d = camoPatternData();
    const N = 256;
    for (let ch = 0; ch < 4; ch++) {
      const count = [0, 0, 0, 0];
      for (let i = 0; i < N * N; i++) count[d[i * 4 + ch] / 85]++;
      for (const c of count) expect(c / (N * N), `channel ${ch}: ${count}`).toBeGreaterThan(0.03);
      expect(count[0]).toBe(Math.max(...count));
      // Across the wrap, neighbours agree about as often as anywhere inside.
      let inside = 0;
      let seam = 0;
      for (let y = 0; y < N; y++) {
        inside += d[(y * N + 127) * 4 + ch] === d[(y * N + 128) * 4 + ch] ? 1 : 0;
        seam += d[(y * N + N - 1) * 4 + ch] === d[(y * N) * 4 + ch] ? 1 : 0;
      }
      expect(seam / N, `channel ${ch}`).toBeGreaterThan(inside / N - 0.15);
    }
  });

  it('the hazard set is a yellow and a black', () => {
    const [y, k] = CAMO_SETS[HAZARD_SET].colours;
    expect((y >> 16) & 255).toBeGreaterThan(200);
    expect((y >> 8) & 255).toBeGreaterThan(150);
    expect(y & 255).toBeLessThan(80);
    expect(Math.max((k >> 16) & 255, (k >> 8) & 255, k & 255)).toBeLessThan(40);
  });

  /** The codes a model's painted parts carry (the whole numbers of aTint), and the share of its paint they cover. */
  function codes(b: number, v = CAMO_PREVIEW): { codes: Set<number>; share: number; metal: number; tint: number } {
    const m = variantModel(v, b, 'titan');
    const t = m.geos.paint!.attributes.aTint;
    const found = new Set<number>();
    let coded = 0;
    let tint = 0;
    for (let i = 0; i < t.count; i++) {
      const c = Math.floor(t.getX(i));
      if (c) {
        found.add(c);
        coded++;
        tint = Math.max(tint, t.getX(i) - c);
      }
    }
    const mt = m.geos.metal?.attributes.aTint;
    let metal = 0;
    if (mt) for (let i = 0; i < mt.count; i++) metal = Math.max(metal, mt.getX(i));
    return { codes: found, share: coded / t.count, metal, tint };
  }

  it('a patterned mech wears one pattern over most of its paint, its dark parts and marks bare, nothing on its metal', () => {
    for (const b of [0, 5, 10, 15, 16, 19]) {
      const r = codes(b);
      expect(r.codes.size, `build ${b}`).toBe(1);
      expect(r.share, `build ${b}`).toBeGreaterThan(0.5);
      expect(r.share, `build ${b}`).toBeLessThan(1);
      expect(r.metal).toBeLessThan(1);
      const u = unpackCamo([...r.codes][0]);
      expect(u.pattern).toBe(CAMO_PATTERNS[Math.floor(b / 4)]);
      if (u.pattern === 'hazard') expect(u.set).toBe(HAZARD_SET);
      else expect(u.set).not.toBe(HAZARD_SET);
    }
  });

  it('each faction wears its own pattern (questions 576, 613): each camouflage faction its own colour set in a camouflage pattern, works hazard, Spire white digital, garrison parade-blue splinter, neon dark digital; scrap none', () => {
    const want: Record<string, [string[], number[]] | null> = {
      ...Object.fromEntries(CAMO_FACTION.map((f, i) => [f, [['digital', 'fleck', 'splinter', 'woodland'], [CAMO_COLOUR_SETS[i]]]])),
      works: [['hazard'], [HAZARD_SET]],
      spire: [['digital'], [camoSet('spire white')]],
      garrison: [['splinter'], [camoSet('parade blue')]],
      neon: [['digital'], [camoSet('neon night')]],
      scrap: null,
    };
    expect(FACTION_IDS.length).toBe(17);
    for (let b = 0; b < 12 * FACTION_COUNT; b++) {
      const faction = FACTION_IDS[Math.floor(b / 6) % FACTION_COUNT];
      const r = codes(b, LINE_PREVIEW);
      const w = want[faction];
      if (!w) {
        expect(r.codes.size, `${faction} build ${b}`).toBe(0);
        continue;
      }
      expect(r.codes.size, `${faction} build ${b}`).toBe(1);
      expect(r.share, `${faction} build ${b}`).toBeGreaterThan(0.5);
      const u = unpackCamo([...r.codes][0]);
      expect(w[0], `${faction} build ${b}`).toContain(u.pattern);
      expect(w[1], `${faction} build ${b}`).toContain(u.set);
      // The hazard stripes are never tinted by the palette, on any part (each part goes back to its faction's tint).
      if (faction === 'works') expect(r.tint, `${faction} build ${b}`).toBeLessThan(0.01);
    }
});
});
