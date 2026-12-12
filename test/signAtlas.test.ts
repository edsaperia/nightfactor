/**
 * The signs' atlas (Ed, 2026-12-12, question 610: adverts, warning signs and mathematics on the billboards): every
 * face's cell lies inside the one texture and no two overlap, and the billboards wear each face.
 */
import { describe, expect, it } from 'vitest';
import { SIGN_ATLAS_H, SIGN_ATLAS_W, SIGN_FACES, SIGN_RECT, SIGN_SQUARE, SIGN_TALL, SIGN_WIDE, signCell, type SignShape } from '../src/render/obstacleModels';
import { RECT_FACES, SQUARE_FACES, TALL_FACES, WIDE_FACES } from '../src/render/billboards';
import { CATALOGUE } from '../src/render/obstacleCatalogue';

describe('the signs’ atlas', () => {
  it('holds every face in its own cell, inside the texture', () => {
    const cells = (['tall', 'square', 'wide', 'rect'] as SignShape[]).flatMap((shape) => [...Array(SIGN_FACES[shape]).keys()].map((f) => signCell(f, shape)));
    for (const [x, y, w, h] of cells) {
      expect(x >= 0 && y >= 0 && x + w <= SIGN_ATLAS_W && y + h <= SIGN_ATLAS_H).toBe(true);
    }
    for (let i = 0; i < cells.length; i++) for (let j = i + 1; j < cells.length; j++) {
      const [a, b] = [cells[i], cells[j]];
      const apart = a[0] + a[2] <= b[0] || b[0] + b[2] <= a[0] || a[1] + a[3] <= b[1] || b[1] + b[3] <= a[1];
      expect(apart, `cells ${i} and ${j}`).toBe(true);
    }
    expect(TALL_FACES.length).toBe(SIGN_TALL);
    expect(SQUARE_FACES.length).toBe(SIGN_SQUARE);
    expect(WIDE_FACES.length).toBe(SIGN_WIDE);
    expect(RECT_FACES.length).toBe(SIGN_RECT);
    // (wide twice as wide as tall, a tall rectangle half as tall again as wide: Ed, "wide, square, tall rectangles")
    for (let f = 0; f < SIGN_WIDE; f++) { const [, , w, h] = signCell(f, 'wide'); expect(w / h).toBe(2); }
    for (let f = 0; f < SIGN_RECT; f++) { const [, , w, h] = signCell(f, 'rect'); expect(h / w).toBe(1.5); }
  });

  it('has adverts, warnings and mathematics among both kinds, and both billboards in the tiny classes', () => {
    for (const faces of [TALL_FACES, SQUARE_FACES]) for (const kind of ['advert', 'warning', 'maths'] as const) expect(faces.some((f) => f.kind === kind)).toBe(true);
    const tower = CATALOGUE.find((v) => v.id === 'billboard')!;
    const wide = CATALOGUE.find((v) => v.id === 'billboard-wide')!;
    for (const v of [tower, wide]) expect(v.classes).toEqual(['cone', 'tyres', 'barrel']);
    expect(tower.lanes).toBe(1);
    expect(wide.lanes).toBe(2);
    expect(tower.builds).toBe(TALL_FACES.length);
  });

  it('carries every brand Ed approved, and the three warnings (2026-12-12)', () => {
    const names = [TALL_FACES, SQUARE_FACES, WIDE_FACES, RECT_FACES].flat().map((f) => f.name).join(' | ');
    for (const brand of ['ZETA COLA', 'Quadratic Twists', 'Theta Lift', 'von Mangoldt', 'Mellin Transform', 'Rubinstein', 'Quadratic Large Sieve', 'Dyadic Blocks',
      'Fourth-Power Quadrature', 'Möbius Inversion', 'Euler Product', 'Bessel Period', 'Hermitian Norm', 'Real Abelian Field', 'Off-Line Zero', 'Holomorphic',
      'Supremum Norm', 'Saturated Lattices', 'Landau & Partners', 'ZERO-FREE LINE AHEAD', 'INERT PRIME — DO NOT ADJOIN', 'CONTRADICTION AHEAD']) expect(names).toContain(brand);
    // The two-lane billboard has a build for every two-lane face.
    const wide = CATALOGUE.find((v) => v.id === 'billboard-wide')!;
    expect(wide.builds).toBeGreaterThanOrEqual(SQUARE_FACES.length + WIDE_FACES.length + RECT_FACES.length);
  });
});
