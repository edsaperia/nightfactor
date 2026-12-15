/**
 * The heavy mechs (Ed, 2026-12-08: "their shoulders, arms, etc would be thicker if they were designed free to
 * overhang other lanes"; question 537: all six designs). Above a bike they reach over the lanes beside them, but below
 * 2.5 m drawn (2.0 model units) nothing of them leaves the lanes their hit-boxes block, so nothing drawn seems to block
 * a lane it does not. A felled mech lies wholly inside its lanes.
 */
import { describe, expect, it } from 'vitest';
import { CATALOGUE, MECH_VARIANTS, variantModel, type Variant } from '../src/render/obstacleCatalogue';
import { COLUMN } from '../src/render/obstacleKit';
import type { Model } from '../src/render/obstacleModels';
import { MECH_CLEAR, MECH_LANE } from '../src/render/mechs';
import { FOOT_CYCLE, MECH_HEAD_MAX, MECH_TWIST_MAX, mechFoot, mechGait, mechMove, mechTemper, mechTorsoYaw, mechTurns, MOTIONS, packB, type Duel, type MechScene } from '../src/render/motion';
import { footDistance } from '../src/sim/sim';
import { tuning as base } from '../src/sim/tuning';
import type { SizeClass } from '../src/sim/sizeClasses';

const byId = (id: string): Variant => CATALOGUE.find((v) => v.id === id)!;

/** How far from `cx` anything below `under` reaches across, where, and how far anything at all reaches. */
function reach(m: Model, cx: number, under: number): { low: number; at: string; span: number; high: number } {
  let low = 0;
  let at = '';
  let span = 0;
  let high = 0;
  for (const g of Object.values(m.geos)) {
    if (!g) continue;
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = Math.abs(p.getX(i) - cx);
      const y = p.getY(i);
      span = Math.max(span, x);
      high = Math.max(high, y);
      if (y < under && x > low) {
        low = x;
        at = `(${p.getX(i).toFixed(2)}, ${y.toFixed(2)}, ${p.getZ(i).toFixed(2)})`;
      }
    }
  }
  return { low, at, span, high };
}

describe('heavy mechs', () => {
  for (const v of MECH_VARIANTS) {
    it(`${v.name}: below ${MECH_CLEAR} units it keeps to its lane, above it reaches over the next lanes`, () => {
      for (let b = 0; b < v.builds; b++) {
        const r = reach(variantModel(v, b, 'titan'), 0, MECH_CLEAR);
        expect(r.low, `build ${b}: below ${MECH_CLEAR} it reaches ${r.low.toFixed(2)} across at ${r.at}`).toBeLessThanOrEqual(MECH_LANE + 1e-3);
        // Broad: its shoulders and arms reach well over the lanes either side (a lane is 2.4 units).
        expect(r.span, `build ${b}`).toBeGreaterThan(3.5);
      }
    });
  }

  // [kind, class, colossus tier, centre, half width of its lanes]
  const cases: [string, SizeClass, number, number, number][] = [
    ['war-mech', 'titan', 0, 0, MECH_LANE], ['war-mech', 'colossus', 0, 0, MECH_LANE], ['war-mech', 'colossus', 8, 0, MECH_LANE],
    ['war-mech-striding', 'titan', 0, COLUMN / 2, COLUMN / 2 + MECH_LANE], ['war-mech-striding', 'colossus', 8, COLUMN / 2, COLUMN / 2 + MECH_LANE],
    // The light mechs of 67 to 97 (Ed, 2026-12-09), and as colossi.
    ['light-mech', 'industry', 0, 0, MECH_LANE], ['light-mech', 'colossus', 0, 0, MECH_LANE], ['light-mech', 'colossus', 8, 0, MECH_LANE],
    ['light-mech-striding', 'industry', 0, COLUMN / 2, COLUMN / 2 + MECH_LANE], ['light-mech-striding', 'colossus', 8, COLUMN / 2, COLUMN / 2 + MECH_LANE],
    // The scouts of 37 to 61 (Ed, 2026-12-10, question 567; the 67 to 97 ones are 'light-mech').
    ['scout-truck', 'truck', 0, 0, MECH_LANE], ['scout-heavy', 'heavy', 0, 0, MECH_LANE],
  ];
  for (const [id, cls, tier, cx, lane] of cases) {
    it(`${id} as ${cls}${tier ? ` (tier ${tier})` : ''}: every design and build keeps to its lanes below ${MECH_CLEAR}`, () => {
      for (let variation = 0; variation < 24; variation++) for (let b = 0; b < 3; b++) {
        const m = variantModel(byId(id), b, cls, variation, tier);
        const r = reach(m, cx, MECH_CLEAR);
        expect(r.low, `variation ${variation} build ${b}: ${r.low.toFixed(2)} at ${r.at}`).toBeLessThanOrEqual(lane + 1e-3);
        // Broad above a bike (the scouts are small: they need not be).
        if (!id.startsWith('scout')) expect(r.span).toBeGreaterThan(lane + 1);
        // Nothing drawn above its top (the number floats there; clearance.ts keeps footbridges off by it).
        expect(r.high, `variation ${variation} build ${b}`).toBeLessThanOrEqual(m.top + 1e-3);
      }
    });
  }

  it('a felled mech lies wholly inside its lanes, at every height', () => {
    for (const [id, lanes] of [['felled-titan-2', 2], ['felled-titan-3', 3]] as const) {
      const cx = ((lanes - 1) * COLUMN) / 2;
      for (let variation = 0; variation < 12; variation++) for (let b = 0; b < 3; b++) {
        const r = reach(variantModel(byId(id), b, 'titan', variation), cx, 1000);
        expect(r.low, `${id} variation ${variation} build ${b}: ${r.at}`).toBeLessThanOrEqual(cx + 1.1 + 1e-3);
      }
    }
  });
});

/**
 * The mechs moving (Ed, 2026-12-09: "animate the mechs so they're moving their arms and stepping and turning their
 * heads and torsos"). Drawing only, in the vertex shader; `mechMove` is its arithmetic, line for line. At every moment
 * sampled, with the head following a camera anywhere in front, nothing below 2.5 m leaves the mech's lanes, nothing
 * reaches further across than it does standing still (beyond a hair), and nothing rises above its top.
 */
describe('heavy mechs moving', () => {
  // Cameras either side, ahead and behind, and coming up the road from 200 m (where the torsos swing round toward them).
  const cams: (number[] | undefined)[] = [undefined, [-9, 3, -40], [9, 3, -40], [-6, 3, 40], [6, 3, 40], [0, 3, -12], [2.4, 3, 190], [-2.4, 3, 160], [0, 3, 120], [4.8, 3, 85], [-4.8, 3, 60], [2.4, 3, 20]];
  const scene: MechScene = { speed: 55, track: 1 };
  /** The reach of a model drawn at time t: as `reach`, with every moving vertex where the shader puts it. */
  function reachAt(m: Model, cx: number, under: number, t: number, cam?: number[]): { low: number; at: string; span: number; high: number } {
    let low = 0;
    let at = '';
    let span = 0;
    let high = 0;
    for (const g of Object.values(m.geos)) {
      if (!g) continue;
      const p = g.attributes.position;
      const A = g.attributes.aMoveA;
      const B = g.attributes.aMoveB;
      for (let i = 0; i < p.count; i++) {
        let q = [p.getX(i), p.getY(i), p.getZ(i)];
        if (A && A.getW(i) >= 1) q = mechMove([A.getX(i), A.getY(i), A.getZ(i), A.getW(i)], [B.getX(i), B.getY(i), B.getZ(i), B.getW(i)], q, t, 1, cam, scene);
        const x = Math.abs(q[0] - cx);
        span = Math.max(span, x);
        high = Math.max(high, q[1]);
        if (q[1] < under && x > low) {
          low = x;
          at = `(${q[0].toFixed(2)}, ${q[1].toFixed(2)}, ${q[2].toFixed(2)}) at ${t.toFixed(1)} s`;
        }
      }
    }
    return { low, at, span, high };
  }
  /**
   * How far across it may reach turned at the waist: standing, its torso, arms and head turned anywhere up to
   * `MECH_TWIST_MAX` either way about the waist (Ed, 2026-12-10: turning toward the riders, sweeping), or right round
   * if it spins. Moving it may reach further (an arm raised up the road while the torso is turned toward you swings out across with it), at most 40% (36% measured, a titan turned toward you with its rifle raised), all of it above 2.5 m.
   */
  function oldReach(m: Model, cx: number): number {
    let span = 0;
    const turns = Array.from({ length: 25 }, (_, i) => -MECH_TWIST_MAX + (i / 24) * 2 * MECH_TWIST_MAX);
    for (const g of Object.values(m.geos)) {
      if (!g) continue;
      const p = g.attributes.position;
      const A = g.attributes.aMoveA;
      for (let i = 0; i < p.count; i++) {
        let x = Math.abs(p.getX(i) - cx);
        const code = A ? Math.floor(A.getW(i)) : 0;
        if (code === MOTIONS.mechTorso.code || code === MOTIONS.mechTorsoHurt.code || code === MOTIONS.mechTorsoToward.code || code === MOTIONS.mechTorsoTowardHurt.code) {
          const dx = p.getX(i) - A!.getX(i);
          const dz = p.getZ(i) - A!.getZ(i);
          const spins = code % 2 === 0 && mechTemper(A!.getW(i) % 1) === 'spin';
          if (spins) x = Math.max(x, Math.abs(A!.getX(i) - cx) + Math.hypot(dx, dz));
          else for (const a of turns) x = Math.max(x, Math.abs(A!.getX(i) + dx * Math.cos(a) + dz * Math.sin(a) - cx));
        }
        span = Math.max(span, x);
      }
    }
    return span;
  }
  const times = (n: number, seed: number): number[] => Array.from({ length: n }, (_, i) => (i * 0.37 + seed * 1.13) % 1 * 60 + i * 0.05);

  it('every design and build, standing, burning, facing either way: its parts move (felled ones do not)', () => {
    for (const v of MECH_VARIANTS) for (let b = 0; b < v.builds; b++) {
      const m = variantModel(v, b, 'titan');
      expect(m.moves, `${v.name} build ${b}`).toBe(true);
      const codes = new Set<number>();
      for (const g of Object.values(m.geos)) {
        const A = g?.attributes.aMoveA;
        const B = g?.attributes.aMoveB;
        if (A) for (let i = 0; i < A.count; i++) { codes.add(Math.floor(A.getW(i))); codes.add(100 + Math.floor(B!.getW(i))); }
      }
      // The torso, pelvis and legs (as burning ones, their own codes), the steps, the head and some arm or weapon.
      // (no standing mech burns since 2026-12-15: its burning build stands as found, `upright`)
      const hurt = 0;
      const torso = codes.has(MOTIONS.mechTorso.code + hurt) || codes.has(MOTIONS.mechTorsoToward.code + hurt);
      expect(torso, `${v.name} build ${b}: a torso`).toBe(true);
      for (const c of [MOTIONS.mechPelvis.code + hurt, MOTIONS.mechLeg.code + hurt, 100 + MOTIONS.mechStep.code, 100 + MOTIONS.mechHead.code]) expect(codes.has(c), `${v.name} build ${b}: code ${c}`).toBe(true);
      expect([...codes].filter((c) => c > 121 && c < 130).length, `${v.name} build ${b}: an arm or weapon`).toBeGreaterThan(0);
    }
    for (let b = 0; b < 3; b++) expect(variantModel(byId('felled-titan-2'), b, 'titan', 3).moves, `felled ${b}`).toBeFalsy();
  });

  it('at mechMotion 0 nothing moves', () => {
    const m = variantModel(MECH_VARIANTS[4], 0, 'titan');
    const A = m.geos.paint!.attributes.aMoveA;
    const B = m.geos.paint!.attributes.aMoveB;
    const p = m.geos.paint!.attributes.position;
    for (let i = 0; i < p.count; i += 5) {
      const q = mechMove([A.getX(i), A.getY(i), A.getZ(i), A.getW(i)], [B.getX(i), B.getY(i), B.getZ(i), B.getW(i)], [p.getX(i), p.getY(i), p.getZ(i)], 17.3, 0, [5, 3, -30]);
      expect(Math.hypot(q[0] - p.getX(i), q[1] - p.getY(i), q[2] - p.getZ(i))).toBeLessThan(1e-9);
    }
  });

  for (const v of MECH_VARIANTS) {
    it(`${v.name}: moving, below ${MECH_CLEAR} units it keeps to its lane, reaches no further and rises no higher`, () => {
      for (let b = 0; b < v.builds; b++) {
        const m = variantModel(v, b, 'titan');
        const was = oldReach(m, 0);
        for (const [n, t] of times(40, b).entries()) {
          const r = reachAt(m, 0, MECH_CLEAR, t, cams[n % cams.length]);
          expect(r.low, `build ${b}: below ${MECH_CLEAR} it reaches ${r.low.toFixed(2)} across at ${r.at}`).toBeLessThanOrEqual(MECH_LANE + 1e-3);
          expect(r.span, `build ${b} at ${t.toFixed(1)} s`).toBeLessThanOrEqual(was * 1.4);
          expect(r.high, `build ${b} at ${t.toFixed(1)} s`).toBeLessThanOrEqual(m.top + 1e-3);
        }
      }
    });
  }

  // [kind, class, colossus tier, centre, half width of its lanes]
  const cases: [string, SizeClass, number, number, number][] = [
    ['war-mech', 'titan', 0, 0, MECH_LANE], ['war-mech', 'colossus', 0, 0, MECH_LANE], ['war-mech', 'colossus', 8, 0, MECH_LANE],
    ['war-mech-striding', 'titan', 0, COLUMN / 2, COLUMN / 2 + MECH_LANE], ['war-mech-striding', 'colossus', 8, COLUMN / 2, COLUMN / 2 + MECH_LANE],
    // The light mechs of 67 to 97 (Ed, 2026-12-09), and as colossi.
    ['light-mech', 'industry', 0, 0, MECH_LANE], ['light-mech', 'colossus', 0, 0, MECH_LANE], ['light-mech', 'colossus', 8, 0, MECH_LANE],
    ['light-mech-striding', 'industry', 0, COLUMN / 2, COLUMN / 2 + MECH_LANE], ['light-mech-striding', 'colossus', 8, COLUMN / 2, COLUMN / 2 + MECH_LANE],
    // The scouts of 37 to 61 (Ed, 2026-12-10, question 567; the 67 to 97 ones are 'light-mech').
    ['scout-truck', 'truck', 0, 0, MECH_LANE], ['scout-heavy', 'heavy', 0, 0, MECH_LANE],
  ];
  for (const [id, cls, tier, cx, lane] of cases) {
    it(`${id} as ${cls}${tier ? ` (tier ${tier})` : ''}, moving: every design and build keeps to its lanes below ${MECH_CLEAR} and under its top`, () => {
      for (let variation = 0; variation < 12; variation++) for (let b = 0; b < 3; b++) {
        const m = variantModel(byId(id), b, cls, variation, tier);
        const was = oldReach(m, cx);
        for (const [n, t] of times(12, variation * 3 + b).entries()) {
          const r = reachAt(m, cx, MECH_CLEAR, t, cams[n % cams.length]);
          expect(r.low, `variation ${variation} build ${b}: ${r.low.toFixed(2)} at ${r.at}`).toBeLessThanOrEqual(lane + 1e-3);
          expect(r.span, `variation ${variation} build ${b} at ${t.toFixed(1)} s`).toBeLessThanOrEqual(was * 1.4);
          expect(r.high, `variation ${variation} build ${b}`).toBeLessThanOrEqual(m.top + 1e-3);
        }
      }
    });
  }

  it('no two mechs move in unison: their phases, rates and whether they step come from the id', () => {
    const phases = new Set<number>();
    for (let variation = 0; variation < 16; variation++) {
      const A = variantModel(byId('war-mech'), 0, 'titan', variation).geos.paint!.attributes.aMoveA;
      for (let i = 0; i < A.count; i++) if (A.getW(i) >= 1) { phases.add(Math.round((A.getW(i) % 1) * 1000)); break; }
    }
    expect(phases.size).toBeGreaterThan(12);
    // A standing mech stands still (Ed, 2026-12-13: "Standing mecha don't walk"): no foot of it ever leaves the road,
    // nor turns at the hip.
    for (const p of phases) for (let t = 0; t < 8; t += 0.05) {
      expect(mechTurns([0, 4, 0, MOTIONS.mechLeg.code + p / 1000], [0, 4, 0, 0], t, 1).lift).toBe(0);
      expect(mechTurns([0, 4, 0, MOTIONS.mechLeg.code + p / 1000], [0, 4, 0, packB(MOTIONS.mechStep.code, 0, 0)], t, 1).inner).toBe(0);
    }
  });

  it('the head follows a camera in front of it, turned toward it, and never past its limit', () => {
    // A head at the origin facing -z (heading -π/2), the camera off to the right ahead: it turns right (a negative turn about the upright).
    const aA = [0, 5, 0, MOTIONS.mechTorso.code + 0.25];
    const aB = [0, 6, 0, packB(MOTIONS.mechHead.code, -Math.PI / 2, 0)];
    let turned = 0;
    for (let t = 0; t < 20; t += 0.5) {
      const q = mechTurns(aA, aB, t, 1, [8, 3, -12]);
      turned += q.inner + q.yaw;
      expect(Math.abs(q.inner)).toBeLessThanOrEqual(MECH_HEAD_MAX + 1e-9);
    }
    expect(turned / 40).toBeLessThan(-0.3);
  });

  /** A torso's turn for a mech of phase m, the camera `along` m up the road and `x` across, at time t. */
  const torsoAt = (m: number, toward: boolean, along: number, x: number, t: number, hurt = false, speed = 55): number =>
    mechTorsoYaw(m, hurt, toward, t, hurt ? 0.45 : 1, hurt ? 0.45 : 1, [x, 0, along], along, speed).yaw;
  const phases = Array.from({ length: 64 }, (_, i) => (i * 0.618034 + 0.05) % 1);

  it('some mechs turn toward the riders as they come (some late), some sweep, a few spin: each from its id', () => {
    const tempers = phases.map(mechTemper);
    for (const k of ['track', 'late', 'sweep', 'spin'] as const) expect(tempers.filter((x) => x === k).length, k).toBeGreaterThan(3);
    expect(tempers.filter((x) => x === 'track' || x === 'late').length).toBeGreaterThan(phases.length / 2);
  });

  it('a mech facing you swings round toward you over about a second as you come, clearly, then keeps turned toward you', () => {
    for (const m of phases.filter((p) => mechTemper(p) === 'track')) {
      // Far off it stands looking aside; ridden up to at 55 m/s it swings round, from 150 to 200 m out.
      const yawAt = (along: number): number => torsoAt(m, true, along, 4.8, along / 55);
      // Its idle twist alone, at the same moment (the camera out of reach).
      const idleAt = (along: number): number => torsoAt(m, true, 1e6, 4.8, along / 55);
      const before = yawAt(260);
      const after = yawAt(60);
      expect(Math.abs(after - before), `phase ${m.toFixed(3)}`).toBeGreaterThan(0.2);
      // Most of the swing within 1.5 s of riding.
      let start = 260;
      while (start > 0 && Math.abs(yawAt(start) - idleAt(start)) < 0.05) start -= 1;
      expect(start, `phase ${m.toFixed(3)} starts`).toBeGreaterThan(115);
      expect(start, `phase ${m.toFixed(3)} starts`).toBeLessThan(205);
      const done = yawAt(start - 1.5 * 55);
      expect(Math.abs(done - after), `phase ${m.toFixed(3)} done`).toBeLessThan(0.25 * Math.abs(after - before) + 0.1);
      // Turned toward the camera off to its right (+x): a facing-you torso's forward (+z) turns toward +x, a positive turn.
      expect(torsoAt(m, true, 20, 8, 3)).toBeGreaterThan(0.25);
      expect(torsoAt(m, true, 20, -8, 3)).toBeLessThan(-0.25);
    }
  });

  it('a mech facing away looks back over its shoulder toward the side you are on', () => {
    for (const m of phases.filter((p) => mechTemper(p) === 'track')) {
      // Forward is -z; the camera behind and to the right (+x): forward turns toward +x, a negative turn.
      expect(torsoAt(m, false, 40, 7, 3), `phase ${m.toFixed(3)}`).toBeLessThan(-0.3);
      expect(torsoAt(m, false, 40, -7, 3), `phase ${m.toFixed(3)}`).toBeGreaterThan(0.3);
    }
  });

  it('no torso turns past its limit but a spinner, which goes right round; burning ones never spin', () => {
    for (const m of phases) for (const toward of [false, true]) for (const hurt of [false, true]) {
      for (let t = 0; t < 30; t += 0.23) {
        const along = 260 - t * 12;
        const y = torsoAt(m, toward, along, ((t * 7) % 10) - 5, t, hurt);
        if (hurt || mechTemper(m) !== 'spin') expect(Math.abs(y), `phase ${m.toFixed(3)} at ${t.toFixed(2)}`).toBeLessThanOrEqual(MECH_TWIST_MAX + 1e-9);
      }
    }
    for (const m of phases.filter((p) => mechTemper(p) === 'spin')) expect(Math.abs(torsoAt(m, true, 300, 0, 20) - torsoAt(m, true, 300, 0, 0))).toBeGreaterThan(Math.PI * 2);
  });

  it('the idle twist reads at play speed: at mechTrack 0 a torso changes by a good part of its swing in a second', () => {
    let moved = 0;
    for (const m of phases) moved += Math.abs(mechTorsoYaw(m, false, true, 3.1, 1, 0, undefined, 300, 55).yaw - mechTorsoYaw(m, false, true, 2.1, 1, 0, undefined, 300, 55).yaw);
    expect(moved / phases.length).toBeGreaterThan(0.08);
    // And at mechTrack 0 it is the idle twist alone, never past the old limit.
    for (const m of phases) for (let t = 0; t < 20; t += 0.3) expect(Math.abs(mechTorsoYaw(m, false, true, t, 1, 0, [3, 0, 50], 50, 55).yaw)).toBeLessThanOrEqual(0.2 + 1e-9);
  });
});

/**
 * Striding mechs whose foot stomps down or lifts as you approach (Ed, 2026-12-10, question 564; tuning.mechStomp,
 * mechLift). Built planted, both lanes solid (as any striding mech: above); while the foot is up (a stomp's before it
 * lands, a lift's after it rises) nothing of it below 2.5 m drawn is in that lane.
 */
describe('striding mechs with a moving foot', () => {
  const FEET = ['war-mech-foot', 'light-mech-foot', 'hunch-foot-titan', 'hunch-foot-industry'];
  it('while the foot is up, its lane is open below 2.5 m; planted, it stands in it', () => {
    // Builds 4 to 11 walk (tuning.mechWalk), their feet the same.
    for (const id of FEET) for (let b = 0; b < 12; b++) for (let variation = 0; variation < (b < 4 ? 8 : 2); variation++) {
      const v = byId(id);
      const cls = v.classes[0];
      const m = variantModel(v, b, cls, variation);
      const right = b % 2 === 1;
      const stomp = b % 4 < 2;
      // After its last move, as the bikes come (Ed, 2026-12-13: the gait's steps before it): a lifted foot held up, a
      // stomped one down in its lane.
      const cam = [0, 3, 20];
      const scene: MechScene = { speed: 55, track: 1 };
      let inLaneUp = 0;
      let inLanePlanted = 0;
      let at = '';
      for (const g of Object.values(m.geos)) {
        if (!g) continue;
        const p = g.attributes.position;
        const A = g.attributes.aMoveA;
        const B = g.attributes.aMoveB;
        for (let i = 0; i < p.count; i++) {
          const q0 = [p.getX(i), p.getY(i), p.getZ(i)];
          const inFootLane = (x: number): boolean => (right ? x > COLUMN / 2 + 1e-3 : x < COLUMN / 2 - 1e-3);
          const q = A && A.getW(i) >= 1 ? mechMove([A.getX(i), A.getY(i), A.getZ(i), A.getW(i)], [B.getX(i), B.getY(i), B.getZ(i), B.getW(i)], q0, 7.3, 1, cam, scene) : q0;
          if (q[1] < MECH_CLEAR && q[1] > 0.03 && inFootLane(q[0])) inLanePlanted++;
          // Above the road's skin: the siege mech's shadow lies flat on the open lane (2 cm), blocking nothing.
          if (!stomp && q[1] < MECH_CLEAR && q[1] > 0.03 && inFootLane(q[0])) {
            inLaneUp++;
            at = `(${q.map((c) => c.toFixed(2)).join(', ')}) from (${q0.map((c) => c.toFixed(2)).join(', ')})`;
          }
        }
      }
      expect(inLaneUp, `${id} build ${b} variation ${variation}: ${at}`).toBe(0);
      if (stomp) expect(inLanePlanted, `${id} build ${b}`).toBeGreaterThan(20);
    }
  });

  it('the foot follows the rules: a stomp lands at footDistance (in the air just before), a lift lifts off then and is up in 0.6 s', () => {
    for (const speed of [30, 65, 150]) for (const hip of [3, 6, 11]) {
      const fd = footDistance(speed, base);
      expect(mechFoot(true, fd + speed * 0.05, speed, hip)).toBeGreaterThan(0);
      expect(mechFoot(true, fd, speed, hip)).toBe(0);
      expect(mechFoot(true, fd - speed * 0.5, speed, hip)).toBe(0);
      expect(mechFoot(false, fd + 1, speed, hip)).toBe(0);
      expect(mechFoot(false, fd - speed * 0.61, speed, hip)).toBe(1);
    }
  });
});

/**
 * Walking mechs (tuning.mechWalk; Ed, 2026-12-10: "a mech walking towards or away from you, and the stomping is their
 * walking cycle"): a foot down stays where it is on the road while the mech walks on (no sliding), one side or the other
 * is always down, and from footDistance on it stands. Nothing below 2.5 m ever leaves its two lanes.
 */
describe('walking mechs', () => {
  const FEET = ['war-mech-foot', 'light-mech-foot', 'hunch-foot-titan', 'hunch-foot-industry'];
  const lifted = (part: number, along: number, speed: number): number => mechGait(part, along, speed, 6).lift;

  it('a foot down stays put on the road as the mech walks on, and one side is always down', () => {
    const hip = 6;
    const walk = 2;
    for (const speed of [30, 65, 150]) {
      const fd = footDistance(speed, base);
      const dt = 1 / 120;
      for (const part of [8, 9, 10, 11, 12, 13]) {
        let planted = 0;
        let swung = 0;
        let prev: { world: number; down: boolean } | undefined;
        for (let t = 0; t < 6; t += dt) {
          const along = fd + 250 - speed * t;
          if (along <= fd + 1) break;
          const w = mechGait(part, along, speed, hip, walk);
          // Where its foot is along the way it walks: the body's walk, and the foot ahead of the hip.
          const world = walk * t + hip * Math.sin(w.angle);
          const down = w.lift === 0;
          if (prev && prev.down && down) {
            planted++;
            expect(Math.abs(world - prev.world) / dt, `part ${part} at ${speed} m/s, ${along.toFixed(1)} m`).toBeLessThan(walk * 0.08);
          }
          if (prev && !down) swung++;
          prev = { world, down };
        }
        expect(planted, `part ${part} at ${speed}`).toBeGreaterThan(20);
        expect(swung, `part ${part} at ${speed}`).toBeGreaterThan(10);
      }
      // One side or the other planted: the moving foot's legs and those stepping between them, or the two sides by turns.
      for (const [a, b] of [[8, 10], [9, 11], [12, 13]]) {
        for (let along = fd + 0.5; along < fd + 250; along += 0.37) {
          const downA = lifted(a, along, speed) < 0.02;
          const downB = lifted(b, along, speed) < 0.02;
          expect(downA || downB, `parts ${a} and ${b} at ${speed} m/s, ${along.toFixed(1)} m`).toBe(true);
        }
      }
      // From footDistance on it stands: every leg as its last step left it, its feet down but the moving one's last move.
      for (const part of [8, 9, 10, 11, 12, 13]) {
        const at = mechGait(part, fd, speed, hip, walk);
        if (part !== 9) for (const along of [fd - 1, fd - 20, 5]) expect(mechGait(part, along, speed, hip, walk)).toEqual(at);
        if (part !== 9) expect(at.lift).toBe(0);
      }
    }
    expect(FOOT_CYCLE.period.value).toBeGreaterThan(0);
  });

  it('below 2.5 m nothing of a walker leaves its two lanes at any step of its walk, toward or away', () => {
    for (const id of FEET) for (let b = 4; b < 14; b++) {
      const v = byId(id);
      const m = variantModel(v, b, v.classes[0], 1);
      const scene: MechScene = { speed: 55, track: 1, scale: 1.25 };
      let worst = 0;
      let at = '';
      for (let z = 300; z > 0; z -= 3.7) {
        const cam = [0, 3, z];
        for (const g of Object.values(m.geos)) {
          if (!g) continue;
          const p = g.attributes.position;
          const A = g.attributes.aMoveA;
          const B = g.attributes.aMoveB;
          for (let i = 0; i < p.count; i += 3) {
            const q0 = [p.getX(i), p.getY(i), p.getZ(i)];
            const q = A && A.getW(i) >= 1 ? mechMove([A.getX(i), A.getY(i), A.getZ(i), A.getW(i)], [B.getX(i), B.getY(i), B.getZ(i), B.getW(i)], q0, 7.3, 1, cam, scene) : q0;
            if (q[1] >= MECH_CLEAR) continue;
            const out = Math.max(-COLUMN / 2 - q[0], q[0] - 1.5 * COLUMN);
            if (out > worst) {
              worst = out;
              at = `camera at ${z.toFixed(0)}: (${q.map((c) => c.toFixed(2)).join(', ')})`;
            }
          }
        }
      }
      expect(worst, `${id} build ${b}: ${at}`).toBeLessThan(0.01);
    }
  });
});

/**
 * Fighting (Ed, 2026-12-10; src/render/duels.ts, motion.ts `Duel`): a mech turned to face its opponent anywhere round,
 * winding up and striking, raising its guard, flinching. Below 2.5 m drawn nothing leaves its lanes at any moment of
 * the fight, nothing rises above its top, and it reaches no further across than a spinning torso does with its arms
 * raised (at most 40% more than the torso spinning alone, as the idle motion).
 */
describe('heavy mechs fighting', () => {
  const yaws = [-Math.PI, -2.2, -1.57, -0.9, -0.3, 0, 0.4, 1.0, 1.57, 2.4, 3.0];
  function reachDuel(m: Model, cx: number, under: number, t: number, duel: Duel, cam?: number[]): { low: number; at: string; span: number; high: number } {
    let low = 0;
    let at = '';
    let span = 0;
    let high = 0;
    for (const g of Object.values(m.geos)) {
      if (!g) continue;
      const p = g.attributes.position;
      const A = g.attributes.aMoveA;
      const B = g.attributes.aMoveB;
      for (let i = 0; i < p.count; i++) {
        let q = [p.getX(i), p.getY(i), p.getZ(i)];
        if (A && A.getW(i) >= 1) q = mechMove([A.getX(i), A.getY(i), A.getZ(i), A.getW(i)], [B.getX(i), B.getY(i), B.getZ(i), B.getW(i)], q, t, 1, cam, { speed: 55, track: 1, duel });
        const x = Math.abs(q[0] - cx);
        span = Math.max(span, x);
        high = Math.max(high, q[1]);
        if (q[1] < under && x > low) {
          low = x;
          at = `(${q[0].toFixed(2)}, ${q[1].toFixed(2)}, ${q[2].toFixed(2)}) at ${t.toFixed(2)} s, yaw ${duel.yaw.toFixed(2)}, role ${duel.role}`;
        }
      }
    }
    return { low, at, span, high };
  }
  /** How far across it reaches with its torso (and all on it) spun right round about the waist, at rest. */
  function spinReach(m: Model, cx: number): number {
    let span = 0;
    for (const g of Object.values(m.geos)) {
      if (!g) continue;
      const p = g.attributes.position;
      const A = g.attributes.aMoveA;
      for (let i = 0; i < p.count; i++) {
        let x = Math.abs(p.getX(i) - cx);
        const code = A ? Math.floor(A.getW(i)) : 0;
        if (code === MOTIONS.mechTorso.code || code === MOTIONS.mechTorsoToward.code) x = Math.max(x, Math.abs(A!.getX(i) - cx) + Math.hypot(p.getX(i) - A!.getX(i), p.getZ(i) - A!.getZ(i)));
        span = Math.max(span, x);
      }
    }
    return span;
  }
  // Through a whole beat (both halves) at a fine step about the blow and the hit.
  const beatTimes = (per: number): number[] => Array.from({ length: 26 }, (_, i) => (i / 26) * per);

  for (const v of MECH_VARIANTS) {
    // (each walks four builds through every yaw, role and step of a beat: up to 20 s alone here since the new mechs landed,
    // past vitest's 30 s on the CI's two cores beside the other files, PR #316's merge run; the work is unchanged)
    it(`${v.name}: fighting, below ${MECH_CLEAR} units it keeps to its lane, under its top, no further than spinning`, () => {
      let worst = 0;
      for (const b of [0, 1, 3, 4]) {
        const m = variantModel(v, b, 'titan');
        expect(m.fight, `build ${b}`).toBeTruthy();
        const spun = spinReach(m, 0);
        for (const [n, yaw] of yaws.entries()) for (const role of [0, 1, 2]) {
          const duel: Duel = { yaw, off: 0.3, per: 3.0, role, eng: n % 4 === 3 ? 0.5 : 1 };
          for (const t of beatTimes(duel.per)) {
            const r = reachDuel(m, 0, MECH_CLEAR, t, duel, n % 2 ? [3, 3, 60] : undefined);
            expect(r.low, `build ${b}: below ${MECH_CLEAR} it reaches ${r.low.toFixed(2)} across at ${r.at}`).toBeLessThanOrEqual(MECH_LANE + 1e-3);
            expect(r.high, `build ${b}`).toBeLessThanOrEqual(m.top + 1e-3);
            worst = Math.max(worst, r.span / spun);
          }
        }
      }
      expect(worst, `reaches ${(100 * (worst - 1)).toFixed(0)}% further than spinning`).toBeLessThanOrEqual(1.4);
    }, 90_000);
  }

  for (const [id, cls, cx, lane] of [['light-mech', 'industry', 0, MECH_LANE], ['light-mech-striding', 'industry', COLUMN / 2, COLUMN / 2 + MECH_LANE], ['war-mech-striding', 'titan', COLUMN / 2, COLUMN / 2 + MECH_LANE], ['war-mech', 'colossus', 0, MECH_LANE]] as const) {
    it(`${id} as ${cls}, fighting: every design keeps to its lanes below ${MECH_CLEAR} and under its top`, () => {
      for (let variation = 0; variation < 8; variation++) for (const b of [0, 1]) {
        const m = variantModel(byId(id), b, cls as SizeClass, variation);
        for (const yaw of [-2.6, -1.57, 0.5, 1.57, 3.0]) for (const role of [0, 1]) {
          const duel: Duel = { yaw, off: variation * 0.7, per: 2.6 + variation * 0.1, role, eng: 1 };
          for (const t of beatTimes(duel.per).filter((_, i) => i % 2 === variation % 2)) {
            const r = reachDuel(m, cx, MECH_CLEAR, t, duel);
            expect(r.low, `variation ${variation} build ${b}: ${r.low.toFixed(2)} at ${r.at}`).toBeLessThanOrEqual(lane + 1e-3);
            expect(r.high, `variation ${variation} build ${b}`).toBeLessThanOrEqual(m.top + 1e-3);
          }
        }
      }
    });
  }

  it('in a fight the torso faces its opponent, winds up and strikes in its own half, and flinches in the other', () => {
    const torso = [0, 4, 0, MOTIONS.mechTorso.code + 0.31];
    const duel: Duel = { yaw: 1.2, off: 0, per: 3, role: 0, eng: 1 };
    // In its own half (the first), wound back before the blow and turned on through it; in the other, jolted.
    const at = (t: number): number => mechTurns(torso, [0, 4, 0, 0], t, 1, undefined, { duel }).yaw;
    expect(at(0.3 * 1.5) - 1.2).toBeLessThan(-0.1);
    expect(at(0.45 * 1.5) - 1.2).toBeGreaterThan(0.05);
    expect(Math.abs(at(1.5 + 0.49 * 1.5) - 1.2)).toBeGreaterThan(0.05);
    // At eng 0 it moves as before.
    const idle = mechTurns(torso, [0, 4, 0, 0], 2.2, 1);
    expect(mechTurns(torso, [0, 4, 0, 0], 2.2, 1, undefined, { duel: { ...duel, eng: 0 } }).yaw).toBeCloseTo(idle.yaw, 9);
  });
});

/**
 * Ed's five concepts (mechConcepts.ts; Ed, 2026-12-10: "Some other mech concepts you might like to make while you're at
 * it"): standing and moving, facing either way, every build, below 2.5 m drawn nothing leaves the lanes they block,
 * nothing rises above the top, and they move as mechs: a torso that turns, legs that step, a head or sensor.
 */
describe('Ed\'s mech concepts', () => {
  // [variant, class, centre, half width of its lanes]
  const CONCEPTS: [string, SizeClass, number, number][] = [
    ['bastion-mech-war', 'war', 0, MECH_LANE], ['bastion-mech-titan', 'titan', 0, MECH_LANE],
    ['hunker-mech-war', 'war', 0, MECH_LANE], ['hunker-mech-titan', 'titan', 0, MECH_LANE],
    ['ovoid-scout', 'industry', 0, MECH_LANE], ['ovoid-heavy', 'heavy', 0, MECH_LANE],
    ['hunch-mech-titan', 'titan', COLUMN / 2, COLUMN / 2 + MECH_LANE], ['hunch-mech-industry', 'industry', COLUMN / 2, COLUMN / 2 + MECH_LANE],
    ['stilt-lander', 'titan', COLUMN, COLUMN + MECH_LANE],
  ];
  const cams = [[0, 3, 40], [7, 3, 25], [-9, 3, 70], [2, 3, 160]];
  for (const [id, cls, cx, lane] of CONCEPTS) {
    it(`${id} as ${cls}: in its lanes below ${MECH_CLEAR}, standing and moving, and under its top`, () => {
      for (let variation = 0; variation < 6; variation++) for (let b = 0; b < 3; b++) {
        const m = variantModel(byId(id), b, cls, variation);
        expect(m.moves, `${id} build ${b}`).toBe(true);
        const r = reach(m, cx, MECH_CLEAR);
        expect(r.low, `variation ${variation} build ${b}: ${r.low.toFixed(2)} at ${r.at}`).toBeLessThanOrEqual(lane + 1e-3);
        expect(r.high, `variation ${variation} build ${b}`).toBeLessThanOrEqual(m.top + 1e-3);
        const scene: MechScene = { speed: 55, track: 1 };
        for (let n = 0; n < 12; n++) {
          const t = n * 2.37 + variation;
          const cam = cams[n % cams.length];
          for (const g of Object.values(m.geos)) {
            if (!g) continue;
            const p = g.attributes.position;
            const A = g.attributes.aMoveA;
            const B = g.attributes.aMoveB;
            for (let i = 0; i < p.count; i += 2) {
              const q0 = [p.getX(i), p.getY(i), p.getZ(i)];
              const q = A && A.getW(i) >= 1 ? mechMove([A.getX(i), A.getY(i), A.getZ(i), A.getW(i)], [B.getX(i), B.getY(i), B.getZ(i), B.getW(i)], q0, t, 1, cam, scene) : q0;
              if (q[1] < MECH_CLEAR) expect(Math.abs(q[0] - cx), `${id} variation ${variation} build ${b} at ${t.toFixed(1)} s: (${q.map((c) => c.toFixed(2)).join(', ')})`).toBeLessThanOrEqual(lane + 1e-3);
              expect(q[1], `${id} build ${b}`).toBeLessThanOrEqual(m.top + 1e-3);
            }
          }
        }
      }
    });
  }

  it('they move as mechs: a torso that turns, legs that step, a head or sensor, an arm or weapon', () => {
    // (the hunchback's pieces are drawn as walkers since rules 22: test/walkers.test.ts)
    for (const [id, cls] of CONCEPTS.filter(([id]) => !id.startsWith('hunch'))) for (let b = 0; b < 3; b++) {
      const m = variantModel(byId(id), b, cls, 1);
      const codes = new Set<number>();
      for (const g of Object.values(m.geos)) {
        const A = g?.attributes.aMoveA;
        const B = g?.attributes.aMoveB;
        if (A) for (let i = 0; i < A.count; i++) { codes.add(Math.floor(A.getW(i))); codes.add(100 + Math.floor(B!.getW(i))); }
      }
      // (no standing mech burns since 2026-12-15: `upright`)
      const hurt = 0;
      expect(codes.has(MOTIONS.mechTorso.code + hurt) || codes.has(MOTIONS.mechTorsoToward.code + hurt), `${id} build ${b}: a torso`).toBe(true);
      for (const c of [MOTIONS.mechLeg.code + hurt, 100 + MOTIONS.mechStep.code, 100 + MOTIONS.mechHead.code]) expect(codes.has(c), `${id} build ${b}: code ${c}`).toBe(true);
      expect([...codes].filter((c) => c > 121 && c < 131).length, `${id} build ${b}: an arm or weapon`).toBeGreaterThan(0);
    }
  });
});
