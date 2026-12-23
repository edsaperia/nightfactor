/** A crystal tree's trunk smashed (only with `tuning.noHits`, `?autopilot`): no city model is built for it, whose number, Infinity, gave shapes of broken numbers ("Computed radius is NaN"). */
import { afterEach, expect, it, vi } from 'vitest';
import { bomps, catalogueStats } from '../src/render/obstacleCatalogue';
import { obstacleDebris } from '../src/render/obstacleParts';
import { createState, step, type Obstacle } from '../src/sim/sim';
import { tuning } from '../src/sim/tuning';

afterEach(() => vi.restoreAllMocks());

/** a trunk as the rules plant it, on a ride in hyperspace */
function trunk(): Obstacle {
  for (let seed = 1; seed < 20; seed++) {
    const s = createState(seed, { ...tuning, startScore: 1000000000039 });
    for (let i = 0; i < 60 * 40 && s.alive; i++) {
      step(s, [], { ...tuning, noHits: true });
      const o = s.obstacles.find((x) => x.kind === 'pole');
      if (o) return o;
    }
  }
  throw new Error('no trunk met');
}

it('a trunk smashed builds no tower, breaks into no city rubble, and is no traffic cone', () => {
  const o = trunk(), said = vi.spyOn(console, 'error').mockImplementation(() => {}), built = catalogueStats().built;
  expect(o.level).toBe(Infinity);
  expect(obstacleDebris(o)).toBeNull();
  expect(bomps(o)).toBe(false);
  expect(catalogueStats().built).toBe(built);
  expect(said).not.toHaveBeenCalled();
});
