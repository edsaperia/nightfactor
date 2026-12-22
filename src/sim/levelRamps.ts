/**
 * The climbs and dives between hyperspace's levels (rules 31): where one begins past its divide and how long it is, which
 * the drawing (src/render/elevation.ts) and what the rules plant on it both go by.
 */
import type { Fork, RoadSegment } from './road';
import type { SimState } from './sim';

/** metres past the divide a half begins to climb or dive: by then the two halves are a metre and a half apart */
export const LEVEL_RAMP_START = 45;
/** metres it takes: between the ground and the middle, and between the middle and the top, as far apart as each other */
export const LEVEL_RAMP: readonly [number, number] = [560, 560];
export const levelRamp = (from: number, to: number): number => LEVEL_RAMP[Math.min(1, Math.min(from, to))];

export interface LevelClimb { d: number; from: number; to: number; end: number }

/** The last climb or dive begun by `d` on the road it is on (past a split not yet taken, on that half), or null. */
export function climbAt(s: Pick<SimState, 'road' | 'aux' | 'fork'>, d: number, half?: 'left' | 'right'): LevelClimb | null {
  const f: Fork | null = s.fork;
  if (f && d >= f.d && half && half === f.ramp && f.rampTo !== f.level) return { d: f.d, from: f.level, to: f.rampTo, end: f.d + LEVEL_RAMP_START + levelRamp(f.level, f.rampTo) };
  let last: LevelClimb | null = null;
  s.road.forEach((r: RoadSegment, i) => {
    if (r.d > d) return;
    // (the stretch before the first one kept is known from the side road its split left behind)
    const from = i ? s.road[i - 1].level : s.aux.find((a) => a.kind === 'split' && a.d === r.d)?.fromLevel ?? r.level;
    if (from !== r.level) last = { d: r.d, from, to: r.level, end: r.d + LEVEL_RAMP_START + levelRamp(from, r.level) };
  });
  return last;
}
