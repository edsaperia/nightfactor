/**
 * The signs' atlas (Ed, 2026-12-12, question 610: adverts, warning signs and mathematics on the billboards): every
 * face's cell lies inside the one texture and no two overlap, and the billboards wear each face.
 */
import { describe, expect, it } from 'vitest';
import { SIGN_ATLAS_H, SIGN_ATLAS_W, SIGN_SQUARE, SIGN_TALL, signCell } from '../src/render/obstacleModels';
import { SQUARE_FACES, TALL_FACES } from '../src/render/billboards';
import { CATALOGUE } from '../src/render/obstacleCatalogue';

describe('the signs’ atlas', () => {
  it('holds every face in its own cell, inside the texture', () => {
    const cells = [...Array(SIGN_TALL).keys()].map((f) => signCell(f, false)).concat([...Array(SIGN_SQUARE).keys()].map((f) => signCell(f, true)));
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
});
