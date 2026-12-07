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

/**
 * The organic peel (Ed, 2026-12-06: "more pronounced and organic", not "by sub-column"). With
 * `look.peel` at 1 the turns above are replaced by a plan made once per lane change (`planPeel`):
 *
 * - **ripple**: each rider's start follows its own place on the road: how far it is from the side of
 *   travel, plus a little for how far back it rides (`depth`), as a share of the formation's width,
 *   so the peel runs through the formation as a wave rather than pack by pack, column by column;
 * - **reflexes**: each rider has its own reaction delay (0 to `reflex` seconds) and eagerness (how
 *   hard it pulls across, within ±`eager`), from its identity, the same every time;
 * - **follow the rider ahead**: each rider reacts to its nearest neighbour on the side of travel: it
 *   never sets off before that one (plus `react`), and a share `follow` of that one's lateness or
 *   promptness carries on to it, so a slow rider holds up the ones behind it;
 * - **varied lines**: while the line is moving each rider runs a little wide or tight of it, within
 *   ±`lines` of a lane, back to nothing as the line stops (`peelBias`), so it still settles dead on
 *   its lane and never more than the overshoot's tenth of a lane past it;
 * - **spread by size**: the whole peel takes longer the more riders there are, up to `spreadMax`
 *   seconds (`peelSpread`), the last start never later than `peelLatest`.
 */
export const ORGANIC = {
  /** the longest the wave takes from first rider to last, seconds, reached by a big formation */
  spreadMax: 0.6,
  /** how quickly the spread grows with the number of riders (riders for about two thirds of it) */
  grow: 5,
  /** metres of riding further back that count as one metre further from the side of travel */
  depth: 0.35,
  /** each rider's own reaction delay, up to this many seconds */
  reflex: 0.05,
  /** how much harder or softer a rider pulls across than the rest, ± share */
  eager: 0.22,
  /** the share of the rider ahead's lateness that carries on to the one behind it */
  follow: 0.5,
  /** the least a rider waits after the one ahead of it has gone, seconds */
  react: 0.012,
  /** how far wide or tight of the line a rider runs while it moves, ± lanes */
  lines: 0.06,
  /** a rider counts as ahead of another on the side of travel only when this much nearer it, metres */
  ahead: 0.1,
};

/** A steady number in [0, 1) from a rider's identity and a salt: the same every frame and every run. */
export function riderHash(id: number, salt: number): number {
  let h = (Math.imul((id | 0) ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(salt + 1, 0xc2b2ae35)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b) >>> 0;
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** One rider's own reaction delay, seconds (0 to `reflex`). */
export function peelReflex(id: number, reflex: number): number {
  return reflex * riderHash(id, 1);
}

/** How hard one rider pulls across, as a multiple of the usual (1 ± `eager`). */
export function peelEagerness(id: number, eager: number): number {
  return 1 + eager * (2 * riderHash(id, 2) - 1);
}

/**
 * How far wide (positive: further behind the line) or tight one rider runs, lanes, while the line
 * moves at `moving` (0 still, 1 a lane change's full speed): never more than `lines`, nothing when still.
 */
export function peelBias(id: number, lines: number, moving: number): number {
  const m = Math.min(1, Math.max(0, Math.abs(moving)));
  return lines * (2 * riderHash(id, 3) - 1) * m;
}

/** How long the wave takes from first rider to last for `n` riders: grows with `n`, never past `spreadMax`. */
export function peelSpread(n: number, spreadMax: number, grow: number): number {
  if (n <= 1 || spreadMax <= 0) return 0;
  return spreadMax * (1 - Math.exp(-(n - 1) / Math.max(0.1, grow)));
}

/** The latest any rider of `n` may set off: the spread, plus the most the reflexes can add along a chain. */
export function peelLatest(n: number, o: typeof ORGANIC): number {
  const f = Math.min(0.9, Math.max(0, o.follow));
  return peelSpread(n, o.spreadMax, o.grow) + o.reflex / (1 - f);
}

let order = new Int32Array(64);
let leader = new Int32Array(64);
let wave = new Float64Array(64);

/**
 * Plan a lane change's peel: for each of `n` riders at `x` (metres across the road) and `z` (metres
 * back from the front), with identity `id`, heading `dir` (+1 or -1), write into `start` how long it
 * waits before setting off (seconds). Called once a lane change, not every frame; it allocates only
 * when a formation is bigger than any before.
 */
export function planPeel(
  x: ArrayLike<number>, z: ArrayLike<number>, id: ArrayLike<number>, n: number, dir: number,
  o: typeof ORGANIC, start: { [i: number]: number },
): void {
  if (n <= 0) return;
  if (order.length < n) {
    const size = Math.max(n, order.length * 2);
    order = new Int32Array(size);
    leader = new Int32Array(size);
    wave = new Float64Array(size);
  }
  // How far each rider is from the side of travel (the leading edge is 0).
  let edge = -Infinity;
  for (let i = 0; i < n; i++) edge = Math.max(edge, dir * x[i]);
  let far = 0;
  for (let i = 0; i < n; i++) far = Math.max(far, edge - dir * x[i] + o.depth * Math.max(0, z[i]));
  const spread = peelSpread(n, o.spreadMax, o.grow);
  for (let i = 0; i < n; i++) {
    const w = edge - dir * x[i] + o.depth * Math.max(0, z[i]);
    wave[i] = far > 0 ? (spread * w) / far : 0;
    order[i] = i;
  }
  // Riders nearest the side of travel first (then front to back): insertion sort, n is small.
  const key = (i: number) => edge - dir * x[i];
  for (let a = 1; a < n; a++) {
    const v = order[a];
    let b = a - 1;
    while (b >= 0 && (key(order[b]) > key(v) || (key(order[b]) === key(v) && z[order[b]] > z[v]))) {
      order[b + 1] = order[b];
      b--;
    }
    order[b + 1] = v;
  }
  const f = Math.min(0.9, Math.max(0, o.follow));
  const latest = peelLatest(n, o);
  for (let a = 0; a < n; a++) {
    const i = order[a];
    // The rider ahead: the nearest already placed that is on the side of travel of this one.
    let best = -1;
    let bestD = Infinity;
    for (let b = 0; b < a; b++) {
      const j = order[b];
      const du = key(i) - key(j);
      if (du < o.ahead) continue;
      const dz = z[i] - z[j];
      const d = du * du + dz * dz;
      if (d < bestD) {
        bestD = d;
        best = j;
      }
    }
    leader[i] = best;
    let s = wave[i] + peelReflex(id[i], o.reflex);
    if (best >= 0) {
      s += f * (start[best] - wave[best]);
      s = Math.max(s, start[best] + o.react);
    }
    start[i] = Math.min(latest, Math.max(0, s));
  }
}

/** The rider each rider of the last plan reacted to (-1: none, it led), for checks. */
export function peelLeader(i: number): number {
  return leader[i];
}
