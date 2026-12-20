/**
 * The showroom's new variations (Ed, 2026-12-20, question 706; `src/render/showroomModels.ts`, `/showroom.html`): every
 * one builds in every build and a few of its variations, costs no more to draw than its family's dearest model in the
 * game (with a little room), and none is registered in play (the overnight rule: nothing new appears in the game).
 */
import { describe, expect, it } from 'vitest';
import { modelTriangles, type Model } from '../src/render/obstacleModels';
import { barricadeModel, CATALOGUE, MACHINES, variantModel, type Variant } from '../src/render/obstacleCatalogue';
import { BARRICADES } from '../src/render/obstacleKit';
import { FAMILY_NOW, NEW_BARRICADES, newBarricadeModel, SHOWROOM } from '../src/render/showroomModels';
import { colossusTier } from '../src/sim/sizeClasses';

const build = (v: Variant, b: number, variation = 0): Model => variantModel(v, b, v.classes[0], variation, v.classes[0] === 'colossus' ? colossusTier(1009) : 0);
const draws = (m: Model): number => Object.values(m.geos).filter(Boolean).length + (m.flames ? 1 : 0);
const find = (id: string): Variant => [...CATALOGUE, ...MACHINES].find((v) => v.id === id)!;

describe('the showroom', () => {
  it('registers nothing in play: no new variant is in the catalogue, no new barricade among the walls', () => {
    const ids = new Set([...CATALOGUE, ...MACHINES].map((v) => v.id));
    for (const v of SHOWROOM) expect(ids.has(v.id), v.id).toBe(false);
    for (const d of NEW_BARRICADES) expect((BARRICADES as readonly string[]).includes(d), d).toBe(false);
  });

  it('every family it shows beside is in the game', () => {
    for (const ids of Object.values(FAMILY_NOW)) for (const id of ids) expect(find(id), id).toBeTruthy();
  });

  it('every new variant builds, in every build and a few variations, within its family\'s cost', () => {
    for (const v of SHOWROOM) {
      const dearest = Math.max(...FAMILY_NOW[v.fam].map((id) => modelTriangles(build(find(id), 0))));
      const mostDraws = Math.max(...FAMILY_NOW[v.fam].map((id) => draws(build(find(id), 0))));
      for (let b = 0; b < v.builds; b++) for (const variation of [0, 7, 51]) {
        const m = build(v, b, variation);
        expect(m.geos.paint, `${v.id} ${b}`).toBeTruthy();
        expect(m.top, `${v.id} ${b}`).toBeGreaterThan(0);
        expect(modelTriangles(m), `${v.id} ${b}: triangles against ${dearest}`).toBeLessThanOrEqual(dearest * 1.5);
        expect(draws(m), `${v.id} ${b}: draw calls against ${mostDraws}`).toBeLessThanOrEqual(mostDraws + 1);
      }
    }
  });

  it('every new barricade builds its gate and its big lanes, within the walls\' cost', () => {
    const wall = (lane: (l: number) => Model) => Array.from({ length: 6 }, (_, l) => lane(l)).reduce((n, m) => n + modelTriangles(m), 0);
    const parts = ['block', 'one', 'left', 'right'] as const;
    let dearest = 0;
    for (const d of BARRICADES) for (const p of parts) dearest = Math.max(dearest, wall((l) => barricadeModel(d, l, p)));
    for (const d of NEW_BARRICADES) for (const p of parts) {
      const tris = wall((l) => newBarricadeModel(d, l, p));
      expect(tris, `${d} ${p}`).toBeGreaterThan(0);
      expect(tris, `${d} ${p}: triangles against ${dearest}`).toBeLessThanOrEqual(dearest * 1.5);
    }
  });
});
