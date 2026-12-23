/**
 * Duels (Ed, 2026-12-10: "have ones that are fighting each other while you drive past them ... they hit or shoot each
 * other, block attacks ... They don't all need to be fighting when we see them"; src/render/duels.ts). Drawing only.
 * Who fights whom comes from the ids and where they stand; burning, abandoned and wrecked machines never fight; a
 * fighter turns to face its opponent; a tank's turret stays within its idle swing; nothing a fight draws crosses an
 * open lane at ride height (tracers 3 m up or more, a tank's muzzle flash over its own lane, a blow's sparks high).
 * The mechs' fight poses are checked against their lanes in `mechsFighting1`, `2` and `3.test.ts`.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { tuning } from '../src/sim/tuning';
import * as THREE from 'three';
import { catalogueModel, ROADSIDE_MECH, variantModel } from '../src/render/obstacleCatalogue';
import { FOES, foeFor, ROADSIDE } from '../src/render/roadside';
import type { Model } from '../src/render/obstacleModels';
import { BIG, canDuel, Duels, FIGHT_FLASHES, thumpIn, WEAPONS, fighterPoint, pairHash, PRONOUNCED, TRACER_FLOOR, yawToward, type FightEvent, type Fighter, type Pose } from '../src/render/duels';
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
    // (as before 2026-12-14, and as pronounced: look.fights, question 644; its pools of light, backblasts, rings of dust
    // and shards may reach across other lanes: Ed, 2026-12-14, "they can go outside the lane")
    for (const strength of [0, 1, 2]) for (const fighters of scenes) {
      const d = new Duels();
      d.share = 1;
      d.strength = strength;
      const flashes: { x: number; y: number; who: Fighter | undefined }[] = [];
      // (a pool of light or a backblast, the only flashes flattened or stretched, may go outside the lane)
      d.flash = (x, y, _d, _c, _s, _l, opts) => {
        if (opts?.tall === undefined) flashes.push({ x, y, who: fighters.find((f) => Math.abs(f.x - x) < 1.6) });
      };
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

/**
 * The fights made more pronounced (Ed, 2026-12-14: "Fights need to be much more pronounced; brighter flash and recoil,
 * heavier impact", question 644: "projectile velocity must be high"): look.fights, `Duels.strength`, 0 as before.
 */
/** a hit's flash before 2026-12-14 (6.5 m): a big fight's fireball is never smaller */
const FIGHT_HIT_MIN = 6.5;
describe('pronounced fights', () => {
  /** A live tank of the war machines, its turret built pointing up the road (-1) or down it (1), as crossfire.test.ts. */
  const tank = (facing: -1 | 1): Model => {
    for (let id = 1; id < 6000; id++) {
      const m = catalogueModel(113, id, 1, 'war' as never);
      if (m.fight?.kind !== 'tank' || !m.fight.gun) continue;
      if (Math.abs(Math.atan2(Math.sin(m.fight.front - (facing * Math.PI) / 2), Math.cos(m.fight.front - (facing * Math.PI) / 2))) < 0.2) return m;
    }
    throw new Error('no tank');
  };
  /** Two tanks trading shells in crossfire, rows apart and lanes apart, turrets toward each other. */
  const tanks = (): Fighter[] => [stand(1, tank(-1), 0, 60), stand(2, tank(1), 2, 160)];
  /** A fight over 20 s at `strength`: every flash, shard, ring and event, and each fighter's poses. */
  function run(strength: number, fighters: Fighter[] = tanks(), duel = false) {
    const d = new Duels();
    d.share = duel ? 1 : 0;
    d.cross = duel ? 0 : 1;
    d.strength = strength;
    const flashes: { size: number; life: number; core: number; color: THREE.Color; t: number }[] = [];
    let t = 0;
    d.flash = (_x, _y, _d, color, size, life, opts) => flashes.push({ size, life, core: opts?.core ?? 1.1, color: color.clone(), t });
    let shards = 0;
    let rings = 0;
    d.shards = (_x, _y, _d, _c, n) => (shards += n);
    d.ring = () => rings++;
    const events: (FightEvent & { t: number })[] = [];
    d.onEvent = (e) => events.push({ ...e, t });
    const poses: { id: number; t: number; p: Pose }[] = [];
    let alive = 0;
    for (let i = 0; i < 60 * 20; i++) {
      t = i / 60;
      d.update(fighters, t, 1 / 60, 0);
      for (const f of fighters) {
        const p = d.pose(f.id, { x: 0, z: 0, tilt: 0, slide: 0 });
        if (p) poses.push({ id: f.id, t, p: { ...p } });
      }
      alive = Math.max(alive, flashes.filter((f) => f.t + f.life > t).length);
    }
    return { d, flashes, shards, rings, events, poses, alive, kick: d.table.kick.value };
  }

  it('at 0 the fights look as before: no shards, rings, recoil of the whole machine or flight; a shell lands as it is fired', () => {
    const r = run(0);
    expect(r.events.some((e) => e.type === 'shellHit')).toBe(true);
    expect(r.shards + r.rings + r.poses.length + r.kick).toBe(0);
    for (const e of r.events.filter((e) => e.type === 'shell')) expect(r.events.some((h) => h.type === 'shellHit' && h.t === e.t)).toBe(true);
    // (the flashes as they were: the white-hot core the view's own, nothing bigger than a hit's 6.5 m)
    for (const f of r.flashes) expect(f.core).toBe(1.1);
    expect(Math.max(...r.flashes.map((f) => f.size))).toBeLessThanOrEqual(7);
  });

  /** the muzzle flashes' biggest size (a muzzle flash: MUZZLE's colour, the first flash of each shot) */
  const muzzle = (x: ReturnType<typeof run>) => Math.max(...x.flashes.filter((f) => f.color.r === 1 && Math.abs(f.color.g - 0.86) < 1e-6).map((f) => f.size));

  it('at 0.5 (pronounced, as it shipped 2026-12-14): muzzle flashes over twice as big with a white-hot core past the bloom, sparks, chunks, rings, recoil, the shader kicked; no fireball', () => {
    const before = run(0);
    const r = run(0.5);
    expect(muzzle(r)).toBeGreaterThanOrEqual(2 * muzzle(before));
    expect(Math.max(...r.flashes.map((f) => f.core))).toBeGreaterThan(2.5);
    expect(r.shards).toBeGreaterThan(0);
    expect(r.rings).toBeGreaterThan(0);
    expect(r.kick).toBe(1);
    // The brightest part brief: every white-hot flash (core past 1.6) gone within about a tenth of a second at its core.
    for (const f of r.flashes) if (f.core > 1.6) expect(f.life / 2.2).toBeLessThanOrEqual(PRONOUNCED.bright + 0.01);
    expect(r.events.some((e) => e.blast)).toBe(false);
  });

  it('at 1 (made big, 2026-12-15, question 658): bigger muzzle flashes, longer brightest part, fireballs as big as a good part of the target, more shards', () => {
    const half = run(0.5);
    const r = run(1);
    expect(muzzle(r)).toBeGreaterThanOrEqual(1.3 * muzzle(half));
    // the brightest part about a quarter of a second
    const longest = Math.max(...r.flashes.filter((f) => f.core > 1.6).map((f) => f.life / 2.2));
    expect(longest).toBeGreaterThanOrEqual(BIG.bright - 0.01);
    expect(longest).toBeLessThanOrEqual(BIG.bright + 0.05);
    // every shell's hit explodes: the last of a burst (or a single shell) a fireball never smaller than the old hit's flash
    const hits = r.events.filter((e) => e.type === 'shellHit');
    expect(hits.length).toBeGreaterThan(0);
    // (a burst's lesser shells a smaller one)
    for (const h of hits) expect(h.blast ?? 0).toBeGreaterThanOrEqual(h.index === (h.count ?? 1) - 1 ? FIGHT_HIT_MIN : 0.6 * FIGHT_HIT_MIN);
    expect(r.shards).toBeGreaterThan(1.5 * half.shards);
    // the aftermath lingers two seconds and more (the smoke column, the burning glow)
    expect(Math.max(...r.flashes.map((f) => f.life))).toBeGreaterThanOrEqual(2);
    expect(r.kick).toBeGreaterThan(1);
  });

  it('fire and fire only in white, yellow and orange: no bright red glow (the hazard is red); red only as a dim ember', () => {
    for (const f of run(1).flashes) {
      const { r, g, b } = f.color;
      const bright = Math.max(r, g, b);
      if (g < 0.45 * r) expect(bright, 'a red flash is only a dim ember').toBeLessThan(0.5);
    }
  });

  it('shells cross in a few frames, rockets fast, lasers at once (the events keep their order: the shot, then its hit)', () => {
    const r = run(1);
    const shots = r.events.filter((e) => e.type === 'shell');
    expect(shots.length).toBeGreaterThan(0);
    for (const e of shots) {
      const hit = r.events.find((h) => h.type === 'shellHit' && h.t >= e.t && h.index === e.index);
      expect(hit).toBeTruthy();
      expect(hit!.t - e.t).toBeGreaterThan(0);
      expect(hit!.t - e.t).toBeLessThanOrEqual(PRONOUNCED.fly + 1 / 60 + 1e-9);
      expect(hit!.impact).toBe(1);
    }
  });

  it('a gun rocks its machine back, away from its target, and a hit jolts the target away from the shot; both come back', () => {
    const fighters = tanks();
    const r = run(1, fighters);
    expect(r.poses.length).toBeGreaterThan(0);
    for (const { id, p } of r.poses) {
      expect(p.slide).toBeLessThanOrEqual(0.6);
      expect(Math.abs(p.tilt)).toBeLessThan(0.2);
      const me = fighters.find((f) => f.id === id)!;
      const them = fighters.find((f) => f.id !== id)!;
      // shoved away from the other (fired at it, or hit by it)
      expect(p.x * (me.x - them.x) + p.z * (me.z - them.z)).toBeGreaterThan(0);
    }
    // ...and back: each at rest much of the time (it fires or is hit every two to three seconds).
    for (const f of fighters) expect(r.poses.filter((q) => q.id === f.id).length).toBeLessThan(60 * 20 * 0.7);
  });

  it("the fights' flashes alive at once stay within their cap", () => {
    const fighters = [
      stand(1, model(163, 60000, 'titan'), 1, 62), stand(2, model(163, 60045, 'titan'), 3, 62), stand(3, model(163, 60013, 'titan'), -3, 70), stand(4, model(163, 60024, 'titan'), -2, 82),
    ];
    const r = run(2, fighters, true);
    expect(r.flashes.length).toBeGreaterThan(10);
    expect(r.alive).toBeLessThanOrEqual(FIGHT_FLASHES);
  });
});

/**
 * Weapons of war going off nearby (Ed, 2026-12-15: "The tank shells, lasers, bolts, and blows - they are not big or
 * heavy enough" and "I want to hear cannons go "boom" and lasers go "bvvvvvvt" instead of "pew pew"", question 660).
 */
describe('weapons of war', () => {
  it("a fight event's thump comes when its sound is heard: the sound's own delay (sfx.ts fightLag), capped", async () => {
    const { fightLag, FIGHT_STYLE } = await import('../src/audio/sfx');
    const { fightDistance } = await import('../src/audio/audio');
    for (const [ahead, x] of [[0, 0], [20, 3], [45, -12], [120, 30], [400, 0]]) {
      expect(thumpIn(ahead, x)).toBeCloseTo(fightLag(fightDistance({ ahead, x }), FIGHT_STYLE), 6);
    }
  });

  /** Two gunner mechs beside the road trading shots (crossfire.test.ts's), at `strength`: beams each frame, sprays, events. */
  function lasers(strength: number) {
    let m: Model | undefined;
    for (let id = 1; id < 3000 && !m; id++) {
      const c = catalogueModel(163, id, 1, 'titan' as never);
      if (c.fight?.kind === 'mech' && c.fight.gun && !c.fight.rockets) m = c;
    }
    const fighters: Fighter[] = [
      { id: -11, x: -20, y: 0, z: -80, sx: 2, sy: 2, sz: 2, fight: m!.fight!, beside: true, turn: Math.PI / 2 },
      { id: -12, x: 20, y: 0, z: -140, sx: 2, sy: 2, sz: 2, fight: m!.fight!, beside: true, turn: -Math.PI / 2 },
    ];
    const d = new Duels();
    d.share = 0;
    d.cross = 1;
    d.strength = strength;
    d.flash = () => {};
    const events: (FightEvent & { t: number })[] = [];
    let t = 0;
    d.onEvent = (e) => events.push({ ...e, t });
    let sprays = 0;
    d.shards = () => sprays++;
    const beamFrames: number[] = [];
    for (let i = 0; i < 60 * 60; i++) {
      t = i / 60;
      d.update(fighters, t, 1 / 60, 0);
      if (d.fx.mesh.count >= 3) beamFrames.push(i);
    }
    expect(events.some((e) => e.type === 'laser')).toBe(true);
    return { events, sprays, beamFrames };
  }

  it('a laser holds its beam (bvvvvvvt), thick and flickering, sparks spraying at its hit the whole time; its events say how long', () => {
    const r = lasers(1);
    const shot = r.events.find((e) => e.type === 'laser')!;
    expect(shot.duration).toBeCloseTo(WEAPONS.laserHold);
    expect(r.events.find((e) => e.type === 'laserHit')!.duration).toBeCloseTo(WEAPONS.laserHold);
    // the beam drawn (outer, core and sheath) every frame of its hold
    const from = Math.round(shot.t * 60);
    for (let f = from + 1; f < from + Math.floor(WEAPONS.laserHold * 60) - 1; f++) expect(r.beamFrames).toContain(f);
    expect(r.sprays).toBeGreaterThanOrEqual(Math.floor(WEAPONS.laserHold / WEAPONS.sprayEvery) - 1);
  });

  it('a salvo of bolts is three times as long when big (Ed: "the salvos should be three times longer"), as it was at 0.5; its count told', () => {
    const salvos = (strength: number) => {
      const r = lasers(strength);
      return r.events.filter((e) => e.type === 'burst' && e.machine === 'mech').map((b) => {
        // (its own bolts: from where it began, the other mech's apart)
        const bolts = r.events.filter((e) => e.type === 'bolt' && Math.abs(e.x - b.x) < 1 && e.t >= b.t && e.t < b.t + (b.count ?? 0) * 0.2 + 0.01);
        return { count: b.count ?? 0, fired: bolts.length };
      });
    };
    const big = salvos(1);
    const half = salvos(0.5);
    expect(big.length).toBeGreaterThan(0);
    expect(half.length).toBeGreaterThan(0);
    for (const s of half) expect(s.count).toBeGreaterThanOrEqual(3), expect(s.count).toBeLessThanOrEqual(6);
    // three times the bolts (a fifth of a second apart, so three times as long), unless cut to what lands in view
    expect(Math.max(...big.map((s) => s.count))).toBeGreaterThanOrEqual(9);
    for (const s of big) expect(s.count).toBeLessThanOrEqual(18), expect(s.fired).toBe(s.count);
  });

  it('at 0.5 a laser is the brief beam it was', () => {
    const r = lasers(0.5);
    expect(r.events.find((e) => e.type === 'laser')!.duration).toBeUndefined();
  });
});
