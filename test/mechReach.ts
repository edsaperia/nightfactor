/**
 * What the mechs' tests measure with: how far across a mech reaches, standing (`reach`) and in a fight (`reachDuel`). The tests are in
 * files of their own (mechs, mechConcepts, mechsFighting1, 2 and 3) so that they run beside each other: together in
 * mechs.test.ts they were most of the whole suite's length (question 753).
 */
import type { Model } from '../src/render/obstacleModels';
import { mechMove, MOTIONS, type Duel } from '../src/render/motion';

/** How far from `cx` anything below `under` reaches across, where, and how far anything at all reaches. */
export function reach(m: Model, cx: number, under: number): { low: number; at: string; span: number; high: number } {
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

/**
 * Fighting (Ed, 2026-12-10; src/render/duels.ts, motion.ts `Duel`): a mech turned to face its opponent anywhere round,
 * winding up and striking, raising its guard, flinching. Below 2.5 m drawn nothing leaves its lanes at any moment of
 * the fight, nothing rises above its top, and it reaches no further across than a spinning torso does with its arms
 * raised (at most 40% more than the torso spinning alone, as the idle motion).
 */
export const yaws = [-Math.PI, -2.2, -1.57, -0.9, -0.3, 0, 0.4, 1.0, 1.57, 2.4, 3.0];
export function reachDuel(m: Model, cx: number, under: number, t: number, duel: Duel, cam?: number[]): { low: number; at: string; span: number; high: number } {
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
export function spinReach(m: Model, cx: number): number {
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
export const beatTimes = (per: number): number[] => Array.from({ length: 26 }, (_, i) => (i / 26) * per);
