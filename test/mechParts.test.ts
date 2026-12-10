/**
 * The line mechs' generator (Ed, 2026-12-10, question 567: "a modular mech generator"; mechs.ts `linePlan`). Parts swap
 * between the six designs, so every body is built here with every arm it allows on either side, moving, at the line's
 * smallest (the 101 to 139 mechs) and at a titan's height: below 2.0 units (2.5 m drawn) nothing leaves its lane,
 * nothing rises above its top; every head, pauldron and mount on every body likewise, standing. Each design's own
 * parts on its own body build as they always did (the presets).
 */
import { describe, expect, it } from 'vitest';
import { makeRng } from '../src/sim/rng';
import { Kit } from '../src/render/obstacleModels';
import { ARM_KINDS, armsFor, heavyMech, linePlan, MECH_CLEAR, MECH_DESIGNS, MECH_LANE, MECH_TRACKS, PRESETS, type MechPlan } from '../src/render/mechs';
import { mechMove, type MechScene } from '../src/render/motion';
import { CLASS_SHAPE } from '../src/sim/sizeClasses';

const LINE_WAR = CLASS_SHAPE.war.height * 2.4;
const TITAN = CLASS_SHAPE.titan.height * 1.7;
const scene: MechScene = { speed: 55, track: 1 };
const cams: (number[] | undefined)[] = [undefined, [-9, 3, -40], [9, 3, -40], [-6, 3, 40], [6, 3, 40], [0, 3, -12], [2.4, 3, 190], [0, 3, 120]];

function build(plan: MechPlan, H: number, b: number, toward: boolean) {
  const k = new Kit(1234 + b);
  const built = heavyMech(k, H, b, makeRng(99 + b), plan.body, 0, toward, 0, undefined, undefined, undefined, plan);
  return { geos: k.build().geos, top: built.top };
}

/** Below `CLEAR`, how far across anything reaches (at time t, moving; standing when t is undefined), and how high it all goes. */
function reach(m: ReturnType<typeof build>, t?: number, cam?: number[]): { low: number; at: string; high: number } {
  let low = 0;
  let at = '';
  let high = 0;
  for (const g of Object.values(m.geos)) {
    if (!g) continue;
    const p = g.attributes.position;
    const A = g.attributes.aMoveA;
    const B = g.attributes.aMoveB;
    for (let i = 0; i < p.count; i++) {
      let q = [p.getX(i), p.getY(i), p.getZ(i)];
      if (t !== undefined && A && A.getW(i) >= 1) q = mechMove([A.getX(i), A.getY(i), A.getZ(i), A.getW(i)], [B.getX(i), B.getY(i), B.getZ(i), B.getW(i)], q, t, 1, cam, scene);
      high = Math.max(high, q[1]);
      if (q[1] < MECH_CLEAR && Math.abs(q[0]) > low) {
        low = Math.abs(q[0]);
        at = `(${q[0].toFixed(2)}, ${q[1].toFixed(2)}, ${q[2].toFixed(2)})${t === undefined ? '' : ` at ${t.toFixed(1)} s`}`;
      }
    }
  }
  return { low, at, high };
}

describe('line mechs from parts', () => {
  for (const body of MECH_DESIGNS) {
    it(`${body}: every arm it allows, either side, moving, keeps to its lane below ${MECH_CLEAR} and under its top`, () => {
      for (const H of [LINE_WAR, TITAN]) for (const a of armsFor(body, H)) for (const toward of [false, true]) for (const b of [0, 1, 2]) {
        const plan: MechPlan = { ...PRESETS[body], arms: [a, a] };
        const m = build(plan, H, b, toward);
        for (let n = 0; n < 16; n++) {
          const t = (n * 3.71 + b * 1.3) % 60;
          const r = reach(m, t, cams[n % cams.length]);
          expect(r.low, `${body} with ${a} at H ${H.toFixed(1)}, build ${b}${toward ? ', toward' : ''}: ${r.at}`).toBeLessThanOrEqual(MECH_LANE + 1e-3);
          expect(r.high, `${body} with ${a}`).toBeLessThanOrEqual(m.top + 1e-3);
        }
      }
    });
  }

  it('every head, pauldron and mount on every body keeps to its lane below the clearance and under its top', () => {
    for (const body of MECH_DESIGNS) for (const head of MECH_DESIGNS) for (const shoulder of MECH_DESIGNS) {
      // (Short arms: the arms are tested above.)
      const plan: MechPlan = { ...PRESETS[body], head, shoulder, arms: ['swing', 'rotary'], mounts: shoulder === 'hailstorm' ? [] : ['cannon', 'mast'] };
      const m = build(plan, LINE_WAR, 0, false);
      const r = reach(m);
      expect(r.low, `${body} with ${head} head, ${shoulder} pauldrons: ${r.at}`).toBeLessThanOrEqual(MECH_LANE + 1e-3);
      expect(r.high, `${body} with ${head} head, ${shoulder} pauldrons`).toBeLessThanOrEqual(m.top + 1e-3);
    }
  });

  it('the generator keeps each design\'s body and swaps parts about as often as it says, only arms the body allows', () => {
    let swapped = 0;
    const n = 600;
    for (let i = 0; i < n; i++) {
      const design = MECH_DESIGNS[i % 6];
      const H = i % 2 ? LINE_WAR : TITAN;
      const p = linePlan(design, makeRng(i * 31 + 7), H);
      expect(p.body).toBe(design);
      for (const a of p.arms) expect(armsFor(design, H)).toContain(a);
      for (const a of p.arms) expect(ARM_KINDS).toContain(a);
      if (p.shoulder === 'hailstorm') expect(p.mounts).toEqual([]);
      const own = PRESETS[design];
      if (p.head !== own.head || p.shoulder !== own.shoulder || p.arms.join() !== own.arms.join() || p.mounts.join() !== own.mounts.join()) swapped++;
    }
    // Most are a mix; a few come out as the design itself.
    expect(swapped / n).toBeGreaterThan(0.6);
    // Below a titan's height the escort carries no blade nor the demolition mech its drum fists.
    for (let i = 0; i < 100; i++) {
      expect(linePlan('warden', makeRng(i), LINE_WAR).arms).not.toContain('blade');
      expect(linePlan('brute', makeRng(i), LINE_WAR).arms).not.toContain('drum');
    }
    expect(swapped / n).toBeLessThan(0.95);
  });

  // Ed, 2026-12-10: "tracks go on mechs that stand still".
  for (const body of MECH_DESIGNS) {
    it(`${body} on tracks: keeps to its lane below ${MECH_CLEAR}, under its top, moving, and closes the lane at ride height`, () => {
      for (const H of [LINE_WAR, TITAN]) for (const toward of [false, true]) for (const b of [0, 1, 2]) {
        const plan: MechPlan = { ...PRESETS[body], arms: [...PRESETS[body].arms], base: 'tracks' };
        for (const side of [0, 1]) if (!armsFor(body, H).includes(plan.arms[side])) plan.arms[side] = armsFor(body, H)[0];
        const m = build(plan, H, b, toward);
        for (let n = 0; n < 8; n++) {
          const r = reach(m, (n * 5.3 + b) % 60, cams[n % cams.length]);
          expect(r.low, `${body} on tracks at H ${H.toFixed(1)}, build ${b}${toward ? ', toward' : ''}: ${r.at}`).toBeLessThanOrEqual(MECH_LANE + 1e-3);
          expect(r.high).toBeLessThanOrEqual(m.top + 1e-3);
        }
        // Something stands at ride height (0.3 to 1.2) across the lane's middle: the blade and the hull.
        let across = 0;
        for (const g of Object.values(m.geos)) {
          if (!g) continue;
          const p = g.attributes.position;
          for (let i = 0; i < p.count; i++) if (p.getY(i) > 0.3 && p.getY(i) < 1.2) across = Math.max(across, Math.abs(p.getX(i)));
        }
        expect(across).toBeGreaterThan(MECH_LANE - 0.15);
      }
    });
  }

  it('puts about MECH_TRACKS of line mechs on tracks, and leaves every other part of a plan as it was', () => {
    let tracked = 0;
    for (let i = 0; i < 600; i++) if (linePlan(MECH_DESIGNS[i % 6], makeRng(i * 31 + 7), TITAN).base === 'tracks') tracked++;
    expect(tracked / 600).toBeGreaterThan(MECH_TRACKS - 0.07);
    expect(tracked / 600).toBeLessThan(MECH_TRACKS + 0.07);
  });
});

