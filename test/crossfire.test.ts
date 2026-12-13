/**
 * Crossfire (Ed, 2026-12-13: "I'd also like to see tanks and mechs shoot from their guns occasionally ... Crossfire
 * between machines only, not at you ... Machines can hit each other but not other scenery"; src/render/duels.ts):
 * armed machines not already fighting trade shots with the nearest machine they can shoot at, on a long beat; every
 * shot leaves one machine and lands on another.
 */
import { describe, expect, it } from 'vitest';
import { catalogueModel } from '../src/render/obstacleCatalogue';
import { canCross, Duels, fighterPoint, targetFight, type Fighter, type Flash } from '../src/render/duels';
import type { Model } from '../src/render/obstacleModels';
import { OBSTACLE_SCALE } from '../src/sim/sim';

/**
 * A live tank of the war machines (rules 22: one-lane machines are tanks), found by id, its turret as built pointing up
 * the road (`facing` -1, away from the riders) or down it (1): a tank's turret turns only so far from where it was built.
 */
function tank(facing: -1 | 1): Model {
  for (let id = 1; id < 6000; id++) {
    const m = catalogueModel(113, id, 1, 'war' as never);
    if (m.fight?.kind !== 'tank' || !m.fight.gun) continue;
    const off = Math.atan2(Math.sin(m.fight.front - facing * Math.PI / 2), Math.cos(m.fight.front - facing * Math.PI / 2));
    if (Math.abs(off) < 0.2) return m;
  }
  throw new Error('no tank');
}
const UP = tank(-1);
const DOWN = tank(1);
const stand = (id: number, lane: number, ahead: number, beside = false, x?: number, m: Model = UP): Fighter => ({
  id, x: x ?? lane * 3, y: 0, z: -ahead, sx: OBSTACLE_SCALE, sy: OBSTACLE_SCALE, sz: OBSTACLE_SCALE, fight: m.fight!, ...(beside ? { beside: true } : {}),
});

/** Run the fights for `seconds`, the fighters riding toward the camera at `speed`, gathering the flashes. */
function run(d: Duels, fighters: Fighter[], seconds: number, speed = 0): { x: number; y: number; d: number; size: number }[] {
  const out: { x: number; y: number; d: number; size: number }[] = [];
  const flash: Flash = (x, y, dd, _c, size) => out.push({ x, y, d: dd, size });
  d.flash = flash;
  for (let t = 0; t < seconds; t += 1 / 60) {
    for (const f of fighters) f.z += speed / 60;
    d.update(fighters, t, 1 / 60, 0);
  }
  return out;
}

/** Two tanks rows apart, lanes apart, turrets toward each other: the nearer's up the road, the farther's down it. */
const PAIR = (): Fighter[] => [stand(1, 0, 60, false, undefined, UP), stand(2, 2, 160, false, undefined, DOWN)];

describe('crossfire', () => {
  it('two armed machines in rows apart trade shots on a long beat; none with crossfire off', () => {
    // (a tank's turret turns only so far: two in lanes apart, rows apart, can face each other)
    const pair = PAIR;
    const d = new Duels();
    d.share = 0;
    d.cross = 1;
    const flashes = run(d, pair(), 30);
    expect(d.fighting).toEqual([[1, 2]]);
    // each fires once a beat (8 to 12 s), the two in turn: in 30 s, 2 to 4 shots each (a muzzle flash and a puff of smoke)
    const smoke = flashes.filter((f) => f.size === 7);
    expect(smoke.length).toBeGreaterThanOrEqual(4);
    expect(smoke.length).toBeLessThanOrEqual(8);
    const off = new Duels();
    off.share = 0;
    off.cross = 0;
    expect(run(off, pair(), 30)).toEqual([]);
    expect(off.fighting).toEqual([]);
  });

  it('every shot lands on the other machine: the sparks at its chest', () => {
    const fs = PAIR();
    const d = new Duels();
    d.share = 0;
    d.cross = 1;
    const sparks = run(d, fs, 30).filter((f) => f.size === 5);
    expect(sparks.length).toBeGreaterThan(4);
    const chests = fs.map((f) => fighterPoint(f, f.fight.chest));
    for (const s of sparks) {
      // a tank's sparks are kept within its own lane (x clamped); along the road they are at one of the two
      expect(chests.some((c) => Math.abs(-c[2] - s.d) < 0.01 && Math.abs(c[0] - s.x) <= 0.61)).toBe(true);
    }
  });

  it('a target that cannot answer takes the shots and never fires', () => {
    // (the farther tank's turret built up the road too: it cannot turn back to the nearer one)
    const fs = [stand(1, 0, 60, false, undefined, UP), stand(2, 2, 160, false, undefined, UP)];
    const d = new Duels();
    d.share = 0;
    d.cross = 1;
    const flashes = run(d, fs, 30);
    expect(d.fighting).toEqual([[1, 2]]);
    const smoke = flashes.filter((f) => f.size === 7);
    const near = -fighterPoint(fs[0], fs[0].fight.muzzle)[2];
    expect(smoke.length).toBeGreaterThan(0);
    // every shot from the nearer one's gun (about its place along the road), none from the farther
    for (const f of smoke) expect(Math.abs(f.d - near)).toBeLessThan(15);
  });

  it('a big machine that cannot fight is a target: shot at, sparking, never firing, never in a duel', () => {
    const shooter = stand(1, 0, 60, false, undefined, UP);
    const target: Fighter = { id: 2, x: 6, y: 0, z: -160, sx: OBSTACLE_SCALE, sy: OBSTACLE_SCALE, sz: OBSTACLE_SCALE, fight: targetFight(3), target: true };
    const d = new Duels();
    d.share = 1;
    d.cross = 0;
    run(d, [shooter, target], 10);
    expect(d.fighting).toEqual([]);
    d.cross = 1;
    const flashes = run(d, [shooter, target], 30);
    expect(d.fighting).toEqual([[1, 2]]);
    const at = fighterPoint(target, target.fight.chest);
    const sparks = flashes.filter((f) => f.size === 5);
    expect(sparks.length).toBeGreaterThan(1);
    for (const f of sparks) expect(Math.abs(f.d + at[2])).toBeLessThan(0.01);
    const near = -fighterPoint(shooter, shooter.fight.muzzle)[2];
    for (const f of flashes.filter((x) => x.size === 7)) expect(Math.abs(f.d - near)).toBeLessThan(15);
  });

  it('never between two beside the road on the same side; across the road, yes', () => {
    expect(canCross(stand(1, 0, 100, true, -20), stand(2, 0, 160, true, -24))).toBe(false);
    expect(canCross(stand(1, 0, 100, true, -20), stand(2, 0, 160, true, 20))).toBe(true);
  });
});
