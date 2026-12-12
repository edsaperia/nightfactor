/**
 * Duels (Ed, 2026-12-10: "have ones that are fighting each other while you drive past them ... they hit or shoot each
 * other, block attacks ... They don't all need to be fighting when we see them"; src/render/duels.ts). Drawing only.
 * Who fights whom comes from the ids and where they stand; burning, abandoned and wrecked machines never fight; a
 * fighter turns to face its opponent; a tank's turret stays within its idle swing; nothing a fight draws crosses an
 * open lane at ride height (tracers 3 m up or more, a tank's muzzle flash over its own lane, a blow's sparks high).
 * The mechs' fight poses are checked against their lanes in `mechs.test.ts`.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { tuning } from '../src/sim/tuning';
import * as THREE from 'three';
import { catalogueModel, ROADSIDE_MECH, variantModel } from '../src/render/obstacleCatalogue';
import { FOES, foeFor, ROADSIDE } from '../src/render/roadside';
import type { Model } from '../src/render/obstacleModels';
import { canDuel, Duels, fighterPoint, pairHash, TRACER_FLOOR, yawToward, type Fighter } from '../src/render/duels';
import { DUEL_SLOTS, DUEL_TANK_REACH, motionAngle, tankDuel, type Duel } from '../src/render/motion';
import { OBSTACLE_SCALE } from '../src/sim/sim';

/** Models by obstacle id, as the road draws them (see scripts/duel-frames.cjs for what each id picks). */
// (The one-lane mechs as drawn for codes made before rules 22: since then no mech stands in one lane, tuning.mechLanes,
// and a fighting pair is two tanks, test/duelPairs.test.ts. Ed, 2026-12-12, question 607.)
beforeAll(() => {
  tuning.mechLanes = false;
});
afterAll(() => {
  tuning.mechLanes = true;
});
const model = (level: number, id: number, kind: string): Model => catalogueModel(level, id, 1, kind as never);
/** A fighter of a model standing in a lane (3 m lanes), `ahead` metres up the road. */
function stand(id: number, m: Model, lane: number, ahead: number): Fighter {
  return { id, x: lane * 3, y: 0, z: -ahead, sx: OBSTACLE_SCALE, sy: OBSTACLE_SCALE, sz: OBSTACLE_SCALE, fight: m.fight! };
}

describe('who can fight', () => {
  it('live mechs and sound tanks carry what they need to fight; burning, abandoned and wrecked ones never do', () => {
    let mechs = 0;
    let tanks = 0;
    for (const [level, kind] of [[79, 'industry'], [163, 'titan'], [47, 'heavy'], [113, 'war'], [29, 'van']] as const) {
      for (let id = 70000; id < 70300; id++) {
        const m = model(level, id, kind);
        const name = m.name ?? '';
        const dead = /burning|abandoned|burnt|blown|wreck|felled/.test(name);
        if (dead) expect(m.fight, name).toBeUndefined();
        if (/mech/.test(name) && !/delivery|felled/.test(name) && !dead) expect(m.fight?.kind, name).toBe('mech');
        if (/(drone|scout|battle|siege|heavy) tank|land fortress/.test(name) && !/super/.test(name) && !dead) expect(m.fight?.kind, name).toBe('tank');
        if (m.fight?.kind === 'mech') mechs++;
        if (m.fight?.kind === 'tank') tanks++;
      }
    }
    expect(mechs).toBeGreaterThan(50);
    expect(tanks).toBeGreaterThan(50);
  });

  it('line mechs built from parts fight too: gunners by their arms and mounts, brawlers by theirs', () => {
    let gun = 0;
    let fist = 0;
    for (let id = 71000; id < 71200; id++) {
      const m = model(113, id, 'war');
      if (!/line mech/.test(m.name ?? '') || /burning/.test(m.name ?? '')) continue;
      expect(m.fight?.kind, m.name).toBe('mech');
      if (m.fight!.gun) gun++;
      else fist++;
    }
    expect(gun).toBeGreaterThan(3);
    expect(fist).toBeGreaterThan(3);
  });

  it('neighbours fight: with a gun within 130 m along (across a row), hand to hand within 24 m, three lanes across; never side by side', () => {
    // A gunner and a brawler, and two brawlers (60045 a brawler among the heavy mechs; 60036 was until Ed's concepts joined the titans).
    const gun = model(163, 60000, 'titan');
    const fist = model(163, 60045, 'titan');
    expect(gun.fight!.gun).toBe(true);
    expect(fist.fight!.gun).toBe(false);
    expect(canDuel(stand(1, gun, 0, 60), stand(2, fist, 2, 60))).toBe(true);
    expect(canDuel(stand(1, gun, 0, 60), stand(2, fist, 1, 72))).toBe(true);
    expect(canDuel(stand(1, gun, 0, 60), stand(2, fist, 3, 140))).toBe(true);
    expect(canDuel(stand(1, gun, 0, 60), stand(2, fist, 0, 165))).toBe(true);
    expect(canDuel(stand(1, gun, 0, 60), stand(2, fist, 0, 200))).toBe(false);
    expect(canDuel(stand(1, gun, 0, 60), stand(2, fist, 4, 80))).toBe(false);
    // Side by side in neighbouring lanes: never.
    expect(canDuel(stand(1, gun, 0, 60), stand(2, fist, 1, 60))).toBe(false);
    // Two brawlers only close.
    expect(canDuel(stand(1, fist, 0, 60), stand(2, fist, 1, 80))).toBe(true);
    expect(canDuel(stand(1, fist, 0, 60), stand(2, fist, 1, 90))).toBe(false);
  });

  it('a tank only fights what its turret can face within its idle swing', () => {
    // A land fortress facing away, its gun up the road, and one facing you 20 m beyond it a lane over.
    const away = stand(1, model(79, 60019, 'industry'), 0, 40);
    const toward = stand(2, model(79, 60045, 'industry'), -1, 60);
    expect(canDuel(away, toward)).toBe(true);
    // Behind it, its turret would have to swing round.
    expect(canDuel(away, stand(3, model(79, 60045, 'industry'), -1, 20))).toBe(false);
  });

  it('pairs are picked from the ids, a share of them (look.duels): none at 0, every one that can at 1', () => {
    const m = model(163, 60000, 'titan');
    const row = (n: number): Fighter[] => Array.from({ length: n }, (_, i) => stand(80000 + i, m, (i % 2) * 2 - 1, 40 + Math.floor(i / 2) * 20));
    const d = new Duels();
    d.share = 0;
    d.update(row(12), 0, 1 / 60, 0);
    expect(d.fighting.length).toBe(0);
    d.share = 1;
    d.update(row(12), 0, 1 / 60, 0);
    expect(d.fighting.length).toBe(6);
    // The same fighters give the same pairs, whatever order they come in.
    const e = new Duels();
    e.share = 1;
    e.update(row(12).reverse(), 0, 1 / 60, 0);
    expect(e.fighting).toEqual(d.fighting);
    // At the default share, some pairs and not others, by the hash of their ids.
    let picked = 0;
    for (let i = 0; i < 4000; i++) if (pairHash(i, i + 1) < 0.35) picked++;
    expect(picked / 4000).toBeCloseTo(0.35, 1);
  });

  it('a pair ends when either goes; the table holds no more than its rows', () => {
    const m = model(163, 60000, 'titan');
    const d = new Duels();
    d.share = 1;
    const many = Array.from({ length: 40 }, (_, i) => stand(90000 + i, m, (i % 2) * 2 - 1, 30 + Math.floor(i / 2) * 15));
    d.update(many, 0, 1 / 60, 0);
    expect(d.table.n.value).toBe(DUEL_SLOTS);
    d.update(many.slice(1), 0.1, 1 / 60, 0);
    for (const [a, b] of d.fighting) expect(a !== 90000 && b !== 90000).toBe(true);
  });
});

describe('fighting', () => {
  it('each turns its torso or turret to face its opponent', () => {
    const f = stand(1, model(163, 60000, 'titan'), 1, 62);
    const g = stand(2, model(163, 60045, 'titan'), 3, 62);
    for (const [s, o] of [[f, g], [g, f]] as const) {
      const target = fighterPoint(o, o.fight.chest);
      const yaw = yawToward(s, target);
      // Its front, turned by that yaw about its pivot, points at the opponent's chest.
      const p = fighterPoint(s, s.fight.pivot, yaw);
      const ahead = fighterPoint(s, [s.fight.pivot[0] + Math.cos(s.fight.front) * 5, s.fight.pivot[1], s.fight.pivot[2] + Math.sin(s.fight.front) * 5], yaw);
      const want = Math.atan2(target[2] - p[2], target[0] - p[0]);
      const got = Math.atan2(ahead[2] - p[2], ahead[0] - p[0]);
      expect(Math.abs(Math.atan2(Math.sin(want - got), Math.cos(want - got)))).toBeLessThan(0.02);
    }
  });

  it("a dueling tank's turret and gun stay within their idle swing (it sweeps nothing a tank does not already)", () => {
    let maxIdleT = 0;
    let lo = 0;
    for (let t = 0; t < 60; t += 0.01) {
      maxIdleT = Math.max(maxIdleT, Math.abs(motionAngle('A', 1, 0.3, t)));
      lo = Math.min(lo, motionAngle('B', 1, 0.3, t));
    }
    for (const yaw of [-2, -0.6, -0.3, 0, 0.4, 0.6, 3]) for (const role of [0, 1]) for (const eng of [0, 0.5, 1]) {
      const d: Duel = { yaw, off: 1.7, per: 3.1, role, eng };
      for (let t = 0; t < 20; t += 0.013) {
        const r = tankDuel(motionAngle('A', 1, 0.3, t), motionAngle('B', 1, 0.3, t), t, d);
        expect(Math.abs(r.traverse)).toBeLessThanOrEqual(maxIdleT + 1e-6);
        expect(r.lift).toBeGreaterThanOrEqual(lo - 1e-6);
        expect(r.lift).toBeLessThanOrEqual(0.22 + 1e-6);
      }
    }
    expect(DUEL_TANK_REACH).toBeLessThan(maxIdleT);
  });

  it('nothing a fight draws crosses an open lane at ride height: tracers high, a tank\'s flash over its lane, sparks high', () => {
    const scenes: Fighter[][] = [
      [stand(1, model(163, 60000, 'titan'), 1, 62), stand(2, model(163, 60045, 'titan'), 3, 62), stand(3, model(163, 60013, 'titan'), -3, 70), stand(4, model(163, 60024, 'titan'), -2, 82)],
      [stand(5, model(79, 60019, 'industry'), -2, 36), stand(6, model(79, 60045, 'industry'), -3, 56), stand(7, model(79, 60013, 'industry'), 2, 44), stand(8, model(79, 60078, 'industry'), 1, 60)],
    ];
    for (const fighters of scenes) {
      const d = new Duels();
      d.share = 1;
      const flashes: { x: number; y: number; who: Fighter | undefined }[] = [];
      d.flash = (x, y) => flashes.push({ x, y, who: fighters.find((f) => Math.abs(f.x - x) < 1.6) });
      let streaks = 0;
      const m = new THREE.Matrix4();
      const p = new THREE.Vector3();
      const q = new THREE.Quaternion();
      const s = new THREE.Vector3();
      for (let i = 0; i < 60 * 12; i++) {
        d.update(fighters, i / 60, 1 / 60, 0);
        for (let k = 0; k < d.fx.mesh.count; k++) {
          d.fx.mesh.getMatrixAt(k, m);
          m.decompose(p, q, s);
          const dir = new THREE.Vector3(0, 0, 1).applyQuaternion(q).multiplyScalar(s.z / 2);
          // Both ends of every streak 3 m or more above the road.
          expect(Math.min(p.y + dir.y, p.y - dir.y)).toBeGreaterThanOrEqual(TRACER_FLOOR - 1e-6);
          streaks++;
        }
      }
      expect(flashes.length).toBeGreaterThan(5);
      for (const f of flashes) {
        // Low down, a flash is over a fighter's own lane (within 1.2 m of its middle).
        if (f.y < 2.5) expect(f.who, `a flash ${f.y.toFixed(2)} m up at ${f.x.toFixed(2)} across`).toBeTruthy();
      }
      if (fighters[0].fight.gun || fighters.some((f) => f.fight.kind === 'tank')) expect(streaks).toBeGreaterThan(0);
    }
  });
});

/**
 * Opponents beside the road (Ed, 2026-12-10, through the coordinator: road fighters are too few to meet, so a lone live
 * mech or tank on the road fights a scenery mech beside it; roadside.ts `FOES`, duels.ts staged pairs).
 */
describe('fighting a mech beside the road', () => {
  const beside = (id: number, x: number, ahead: number, turn: number): Fighter => {
    const m = variantModel(ROADSIDE_MECH, foeFor(7, x).builds[0], 'titan', 3);
    const s = OBSTACLE_SCALE * ROADSIDE.scale;
    return { id, x, y: 0, z: -ahead, sx: s, sy: s, sz: s, fight: m.fight!, turn, beside: true };
  };

  it("an opponent is a gunner, on the road fighter's own side, the same every time from its id", () => {
    for (let id = 0; id < 200; id++) {
      const a = foeFor(id, -4);
      expect(a).toEqual(foeFor(id, -4));
      expect(a.side).toBe(-1);
      expect(foeFor(id, 5).side).toBe(1);
      for (const b of a.builds) expect(FOES.gunners).toContain(b % 6);
    }
    let guns = 0;
    for (let id = 0; id < 30; id++) if (variantModel(ROADSIDE_MECH, foeFor(id, 1).builds[0], 'titan', 0).fight?.gun) guns++;
    expect(guns).toBeGreaterThan(20);
  });

  it('a turned scenery fighter turns its torso to face its opponent', () => {
    const road = stand(1, model(163, 60000, 'titan'), 1, 60);
    for (const turn of [-2.84, 2.84, 0, 1]) {
      const s = beside(-2, 24, 100, turn);
      const target = fighterPoint(road, road.fight.chest);
      const yaw = yawToward(s, target);
      const p = fighterPoint(s, s.fight.pivot, yaw);
      const ahead = fighterPoint(s, [s.fight.pivot[0] + Math.cos(s.fight.front) * 5, s.fight.pivot[1], s.fight.pivot[2] + Math.sin(s.fight.front) * 5], yaw);
      const want = Math.atan2(target[2] - p[2], target[0] - p[0]);
      const got = Math.atan2(ahead[2] - p[2], ahead[0] - p[0]);
      expect(Math.abs(Math.atan2(Math.sin(want - got), Math.cos(want - got))), `turn ${turn}`).toBeLessThan(0.02);
    }
  });

  it('scenery fights only the partner it is given; a staged pair fights whatever the share picks, never at 0', () => {
    const road = stand(1, model(163, 60000, 'titan'), 1, 60);
    const s = beside(-2, 24, 100, 2.84);
    const d = new Duels();
    d.share = 0.0001;
    d.update([road, s], 0, 1 / 60, 0);
    expect(d.fighting).toEqual([]);
    d.update([{ ...road, partner: -2 }, s], 0, 1 / 60, 0);
    expect(d.fighting).toEqual([[-2, 1]]);
    d.share = 0;
    d.update([{ ...road, partner: -2 }, s], 0, 1 / 60, 0);
    expect(d.fighting).toEqual([]);
    // Two hand-to-hand fighters never fight across the roadside.
    expect(canDuel(stand(1, model(163, 60045, 'titan'), 1, 60), { ...s, fight: { ...s.fight, gun: false } })).toBe(false);
  });
});
