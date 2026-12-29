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

/** metres from each level to the next (Ed, 2026-12-22: "When I go to the top level I should see trees below", "The bottom level should be deeper") */
export const STOREY = 140;
/**
 * With tuning.levelHeights (Ed, 2026-12-29: "Not all ravines should be/stay the same depth, and not all flights should be/stay the same height"; "Transitions between
 * heights can be slow"): metres a level may be further from the middle, or nearer, as its roads go on, and over how many metres of road
 * it comes and goes: two slow waves together, never steeper than 5 metres in a hundred, and so gently curved that no brow hides a split (test/levelsWarning.test.ts).
 */
export const WANDER = { most: 45, waves: [[32, 1200], [13, 800]] } as const;
/** ... how much further from the middle than STOREY, `s` metres along; `turn` sets where in the waves it begins */
export const wander = (s: number, turn: number): number => WANDER.waves.reduce((m, [up, long], i) => m + up * Math.sin(s / long + turn * (i + 1)), 0);
/** a road through the ground: open to the sky until it is this many metres under */
export const OPEN_DEEP = 32;
/** where the drawing's camera is, near enough, for what the rules keep in sight: behind the lead bike and over the road, metres */
const EYE = { back: 13.4, over: 5.6 };
/** metres past a divide the sums below go to: past there a climb's or a dive's crest hides nothing any more */
export const CREST_OVER = 1700;
const STEP_X = 10;

/**
 * From how far a thing `up` metres tall, `x` metres past the divide of a climb or a dive, is seen without a break from there on
 * (Ed, 2026-12-22: the roads and the ground are solid, so a crest hides what is past it): the line to its top from the camera,
 * clear of the road between, and of the ground where the road is well under it. Worked out once for each.
 */
export function seenFrom(from: number, to: number, x: number, up: number, storey = STOREY): number {
  const key = `${from}>${to}:${Math.round(x / STEP_X)}:${up}:${storey}`;
  let m = SEEN.get(key);
  if (m === undefined) {
    const long = levelRamp(from, to), ground = storey * (1 - from);
    const y = (d: number) => { const u = Math.max(0, Math.min(1, (d - LEVEL_RAMP_START) / long)); return storey * (to - from) * u * u * (3 - 2 * u); };
    const clear = (e: number): boolean => {
      const slope = (y(e + 3) - y(e - 3)) / 6, eye = y(e) + EYE.over - slope * EYE.back, at = e - EYE.back, top = y(x) + up;
      for (let q = e + 3; q < x - 4; q += 8) {
        const line = eye + ((top - eye) * (q - at)) / (x - at);
        if (line < y(q) || ((line - ground) * (eye - ground) < 0 && Math.abs(y(q) - ground) > OPEN_DEEP)) return false;
      }
      return true;
    };
    m = 0;
    while (m < 700 && clear(x - m - STEP_X)) m += STEP_X;
    SEEN.set(key, m);
  }
  return m;
}
const SEEN = new Map<string, number>();
