/**
 * The hedgehogs and gapped barricades (Ed, 2026-12-10, question 593) are the military's and the war zone's only (question
 * 596: "military and war zone only, including when stages are off"): a stage-only look (`Variant.stageOnly`) is worn only
 * where `STAGE_VARIANTS` names it, never with stages off (Classic) nor in another stage. Drawing only: which look a class
 * wears; the rules never read it.
 */
import { describe, expect, it } from 'vitest';
import { CATALOGUE, pickVariant } from '../src/render/obstacleCatalogue';
import { STAGE_VARIANTS, type Stage } from '../src/sim/stages';
import type { SizeClass } from '../src/sim/sizeClasses';

const only = CATALOGUE.filter((v) => v.stageOnly);
const N = 6000;
const count = (level: number, cls: SizeClass, lanes: 1 | 2, stage?: Stage): number => {
  let n = 0;
  for (let id = 0; id < N; id++) if (pickVariant(level, id, lanes, undefined, false, undefined, stage ? cls : undefined, stage)?.variant.stageOnly) n++;
  return n;
};
const cases: [number, SizeClass, 1 | 2][] = [[7, 'wreck', 1], [7, 'wreck', 2], [41, 'truck', 1], [53, 'heavy', 1]];

describe('stage-only looks (question 596)', () => {
  it('are the hedgehogs, the hedgehog line and field, and the gapped barricades, each named by the military or the war zone', () => {
    expect(only.map((v) => v.id).sort()).toEqual(['gap-barricade', 'gap-barricade-two', 'hedgehog-field', 'hedgehog-line', 'hedgehogs']);
    for (const v of only) {
      const named = (['military', 'warzone'] as Stage[]).some((s) => v.classes.some((c) => STAGE_VARIANTS[s]?.[c]?.includes(v.id)));
      expect(named, v.id).toBe(true);
    }
  });

  it('are never worn with stages off, nor on the street or in industry', () => {
    for (const [level, cls, lanes] of cases) {
      expect(count(level, cls, lanes), `${cls} ${lanes} classic`).toBe(0);
      for (const stage of ['street', 'industry'] as Stage[]) expect(count(level, cls, lanes, stage), `${cls} ${lanes} ${stage}`).toBe(0);
    }
  });

  it('are worn in the military and the war zone where they are named', () => {
    for (const [level, cls, lanes] of cases) for (const stage of ['military', 'warzone'] as Stage[]) {
      const named = only.some((v) => v.lanes === lanes && v.classes.includes(cls) && STAGE_VARIANTS[stage]?.[cls]?.includes(v.id));
      if (named) expect(count(level, cls, lanes, stage), `${cls} ${lanes} ${stage}`).toBeGreaterThan(0);
    }
  });
});
