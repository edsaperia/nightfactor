/**
 * Crossfire (Ed, 2026-12-13: "I'd also like to see tanks and mechs shoot from their guns occasionally ... Crossfire
 * between machines only, not at you ... Machines can hit each other but not other scenery"; src/render/duels.ts):
 * armed machines not already fighting trade shots with the nearest machine they can shoot at, on a long beat; every
 * shot leaves one machine and lands on another.
 */
import { describe, expect, it } from 'vitest';
import { catalogueModel } from '../src/render/obstacleCatalogue';
import { canCross, Duels, fighterPoint, targetFight, type Fighter, type FightEvent, type Flash } from '../src/render/duels';
import { tuning } from '../src/sim/tuning';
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
  it('two armed machines in rows apart trade shots in turn, every shell landing; none with crossfire off', () => {
    const fs = PAIR();
    const d = new Duels();
    d.share = 0;
    d.cross = 1;
    const flashes = run(d, fs, 30);
    expect(d.fighting).toEqual([[1, 2]]);
    // shells, singly or in bursts: a muzzle flash (5.5) each, and a hit (6.5) each on the other tank
    const muzzles = flashes.filter((f) => f.size === 5.5);
    const hits = flashes.filter((f) => f.size === 6.5);
    expect(muzzles.length).toBeGreaterThanOrEqual(8);
    expect(hits.length).toBe(muzzles.length);
    // both fire, in turn (their beat's halves): from near the one and near the other
    const at = fs.map((f) => -fighterPoint(f, f.fight.muzzle)[2]);
    for (const a of at) expect(muzzles.some((m) => Math.abs(m.d - a) < 15)).toBe(true);
    const off = new Duels();
    off.share = 0;
    off.cross = 0;
    expect(run(off, PAIR(), 30)).toEqual([]);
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

  it('fires shells, lasers, bursts and rockets, and tells each step to the sound hook (silent by default)', () => {
    // (gunner mechs, as drawn for codes before rules 22, beside the road: a missile mech among them fires rockets)
    tuning.mechLanes = false;
    const mechs: Model[] = [];
    try {
      for (let id = 1; id < 3000 && mechs.filter((m) => m.fight?.rockets).length < 1; id++) {
        const m = catalogueModel(163, id, 1, 'titan' as never);
        if (m.fight?.kind === 'mech' && m.fight.gun && (m.fight.rockets || mechs.length < 2)) mechs.push(m);
      }
    } finally {
      tuning.mechLanes = true;
    }
    const rockets = mechs.find((m) => m.fight?.rockets)!;
    const laser = mechs.find((m) => !m.fight?.rockets)!;
    expect(rockets).toBeDefined();
    const events: (FightEvent & { t: number })[] = [];
    let now = 0;
    const d = new Duels();
    d.share = 0;
    d.cross = 1;
    const fs: Fighter[] = [
      { id: -11, x: -20, y: 0, z: -80, sx: 2, sy: 2, sz: 2, fight: rockets.fight!, beside: true, turn: Math.PI / 2 },
      { id: -12, x: 20, y: 0, z: -140, sx: 2, sy: 2, sz: 2, fight: laser.fight!, beside: true, turn: -Math.PI / 2 },
    ];
    d.flash = () => {};
    for (let t = 0; t < 60; t += 1 / 60) {
      now = t;
      if (t > 1) d.onEvent = (e) => events.push({ ...e, t: now });
      d.update(fs, t, 1 / 60, 0);
    }
    expect(d.fighting).toEqual([[-12, -11]]);
    const types = new Set(events.map((e) => e.type));
    for (const k of ['rocket', 'rocketHit', 'laser', 'laserHit', 'jolt']) expect(types.has(k as FightEvent['type']), k).toBe(true);
    // a rocket lands 0.35 s after it leaves; a laser at once
    const r = events.find((e) => e.type === 'rocket')!;
    const rh = events.find((e) => e.type === 'rocketHit' && e.index === r.index && e.t > r.t)!;
    expect(rh.t - r.t).toBeCloseTo(0.35, 1);
    const l = events.find((e) => e.type === 'laser')!;
    expect(events.find((e) => e.type === 'laserHit' && Math.abs(e.t - l.t) < 1e-9)).toBeDefined();
    // every event says what, how big, where and how far ahead
    for (const e of events) {
      expect(['tank', 'mech']).toContain(e.machine);
      expect(e.size).toBeGreaterThan(0);
      expect(Number.isFinite(e.x + e.y + e.d + e.ahead)).toBe(true);
    }
    // silent by default
    expect(new Duels().onEvent).toBeNull();
  });

  it('never fires a shot whose hit would land with a machine out of sight or behind you', () => {
    // (riding at 60 m/s toward a pair 30 and 130 m ahead: within half a second the nearer is under 10 m ahead)
    const d = new Duels();
    d.share = 0;
    d.cross = 1;
    // (a pair 60 and 160 m up the road; the riders at 60 m/s reach the nearer within a second)
    const fs = [stand(1, 0, 60, false, undefined, UP), stand(2, 2, 160, false, undefined, DOWN)];
    const ahead: number[] = [];
    let dist = 0;
    d.flash = (_x, _y, dd, _c, size) => size === 6.5 && ahead.push(Math.min(dd, 60, 160) - dist);
    for (let t = 0; t < 1.2; t += 1 / 60) {
      dist += 1;
      d.update(fs.map((f) => ({ ...f, z: f.z + dist })), t, 1 / 60, dist);
    }
    // every hit landed with both still 10 m or more ahead (the nearer at 60 m along the road)
    for (const a of ahead) expect(a).toBeGreaterThanOrEqual(9.5);
  });
});
