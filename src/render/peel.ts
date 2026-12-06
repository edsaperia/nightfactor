/**
 * The lane peel (drawing only). The rules move the whole formation across at once and judge hits on
 * that; drawn so, the bikes would move like one rigid piece. Instead each bike sets off in its turn,
 * the one on the side of travel first, clearly one after another like a squad breaking, and may trail
 * the rules' line by up to about a lane. Near something the rules are about to judge (an obstacle, a
 * wall part, a jump ramp) in a lane a bike is leaving or entering, that bike tightens back towards the
 * line, so what is seen when a hit or smash is judged matches the rules.
 *
 * These are the pure parts; `src/render/view.ts` applies them (`staggerStart`, `trail`).
 */

export const PEEL = {
  /** seconds each next bike waits after the one before (riders of one pack wait `rider` of that) */
  step: 0.07,
  /** riders of one pack set off this share of a bike's wait apart: close together */
  rider: 0.3,
  /** the last bike sets off at most this long after the first, seconds (`look.staggerSpread`) */
  spread: 0.35,
  /** how far a drawn bike may trail the line, in lanes: away from danger, and in full danger */
  loose: 1,
  tight: 0.12,
  /** danger is full this many seconds of riding ahead (or nearer), and gone at `far` */
  near: 0.35,
  far: 1.0,
  /** once a thing is this many seconds behind the bikes it no longer counts */
  behind: 0.15,
};

/**
 * The wait between one turn and the next: `step`, unless the formation is so wide (the last turn so
 * late) that it has to be squeezed into `spread` seconds.
 * @param lastTurn the last bike's turn number (0 for the first; fractional for pack riders)
 */
export function peelGap(lastTurn: number, spread: number, step: number): number {
  if (lastTurn <= 0 || spread <= 0) return 0;
  return Math.min(step, spread / lastTurn);
}

/**
 * How much a thing `ahead` seconds of riding away should tighten the peel: 1 from just behind the
 * bikes to `near` seconds ahead, easing smoothly (smoothstep) down to 0 at `far`.
 */
export function dangerWeight(ahead: number, near: number, far: number): number {
  if (ahead < -PEEL.behind || ahead >= far) return 0;
  if (ahead <= near) return 1;
  const u = (far - ahead) / (far - near);
  return u * u * (3 - 2 * u);
}

/**
 * The worst danger among the first `n` items in any lane from `lo` to `hi` (either way round,
 * fractional lanes read as the lane they are in), at `dist` metres along the road, riding at `speed`.
 * No allocation: it is called for every bike, every frame.
 */
export function laneDanger(
  lo: number, hi: number,
  items: ArrayLike<{ lane: number; d: number }>, n: number,
  dist: number, speed: number, near: number, far: number,
): number {
  const a = Math.round(Math.min(lo, hi)) - 0.5;
  const b = Math.round(Math.max(lo, hi)) + 0.5;
  const v = Math.max(1, speed);
  let worst = 0;
  for (let i = 0; i < n; i++) {
    const it = items[i];
    if (it.lane < a || it.lane > b) continue;
    const w = dangerWeight((it.d - dist) / v, near, far);
    if (w > worst) worst = w;
  }
  return worst;
}

/**
 * How far (metres) a drawn bike may trail the line: `loose` lanes away from danger, `tight` lanes
 * in full danger, scaled by the tighten slider `amount` (0 never tightens, 1 as designed).
 */
export function peelCap(laneWidth: number, loose: number, tight: number, danger: number, amount: number): number {
  const k = Math.min(1, Math.max(0, danger * amount));
  return laneWidth * (loose + (tight - loose) * k);
}
