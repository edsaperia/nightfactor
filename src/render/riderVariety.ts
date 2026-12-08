/**
 * Clearly individual riders (drawing only; Ed, 2026-12-08, question 534: "Swing: the bikes all move too
 * much in sync, both within lanes and across lanes"). The organic peel (src/render/peel.ts) staggers the
 * starts a little, but the swing past the new lane's centre, its timing, the lean and the drop back
 * (src/render/laneMass.ts) were the same for every rider, so every rider traced the same arc a moment
 * apart. With `look.riderVariety` at 1 each rider has, from its identity (`riderHash`, the same every
 * frame and every run):
 *
 * - its own **swing size**, ±`swing` of `look.laneSwing`: on 3 m lanes about 45 to 95 cm about the gang's
 *   70 cm, past the quarter lane for the swing only (Ed, question 535) and never more than a third of a
 *   lane as drawn (`riderSwingLanes`);
 * - its own **swing timing**: the stiffness of the spring it swings back on, ±`omega`;
 * - its own **reaction delay**, up to `reflex` seconds (in place of the organic peel's 0.05);
 * - in a **pack**, its riders set off `packGap` of a full bike's gap apart, one after another as if each
 *   were in a lane of its own (in place of a pack's riders setting off almost together);
 * - its own **lean**, ±`lean` (still within the 20° cap), and **drop back**, ±`drop`.
 *
 * All of it shrinks back to the shared, tight behaviour near anything about to be judged (`varietyAmount`),
 * and at `look.riderVariety` 0 it is exactly as before. These are the pure parts; `src/render/view.ts`
 * applies them (`organicStart`, `riderSweep`, the slots' update).
 */
import { riderHash } from './peel';

export const VARIETY = {
  /** each rider's swing past the centre, ± share of `look.laneSwing` */
  swing: 0.35,
  /** each rider's swing timing: the stiffness of the spring it swings back on, ± share */
  omega: 0.25,
  /** each rider's reaction delay, up to this many seconds (the organic peel's own is 0.05) */
  reflex: 0.15,
  /** the riders of one pack set off this share of a full bike's gap apart */
  packGap: 1,
  /** each bike's lean, ± share (within the cap) */
  lean: 0.2,
  /** each bike's drop back in a fast change, ± share */
  drop: 0.15,
  /** the shared swing is kept within this share of a lane (as it was) */
  quarter: 0.25,
  /**
   * a rider's own swing may go past the quarter lane (Ed, 2026-12-08, question 535: "Allow past the limit"),
   * for the swing only, up to this share of a lane as the line it chases has it: with the bikes' own carry
   * past that line, no rider as drawn swings more than a third of a lane past the centre (1 m on 3 m lanes)
   */
  reach: 0.315,
  /** the most any rider, as drawn, swings past the centre: a third of a lane */
  third: 1 / 3,
  /** how much a stiffer rider's swing is trimmed for the extra its bike carries past the line (a power of its `omega`) */
  stiffCarry: 0.15,
};

/** One rider's own multipliers: 1 is the shared, everyday value. */
export interface RiderTraits {
  swing: number;
  omega: number;
  lean: number;
  drop: number;
}

/**
 * How much of the variety applies: the knob (0..1), shrunk to nothing in full danger (`tight` 1, a bike
 * near something about to be judged), so what is seen as a hit or smash is judged is the gang's tight line.
 */
export function varietyAmount(knob: number, tight: number): number {
  const k = Math.min(1, Math.max(0, knob));
  const t = Math.min(1, Math.max(0, tight));
  return k * (1 - t);
}

/** ±1 from a rider's identity and a salt. */
function signed(id: number, salt: number): number {
  return 2 * riderHash(id, salt) - 1;
}

/**
 * One rider's traits at `amount` (0..1, from `varietyAmount`): each 1 ± its range × amount, the same for
 * the same rider every frame and every run. Written into `out` (no allocation: called every frame).
 */
export function riderTraits(id: number, amount: number, out: RiderTraits, v = VARIETY): RiderTraits {
  const a = Math.min(1, Math.max(0, amount));
  out.swing = 1 + v.swing * a * signed(id, 11);
  out.omega = 1 + v.omega * a * signed(id, 12);
  out.lean = 1 + v.lean * a * signed(id, 13);
  out.drop = 1 + v.drop * a * signed(id, 14);
  return out;
}

/**
 * The swing (lanes) the line a rider chases carries past the centre: `line` of the rider's own swing
 * (`laneSwing` metres × its `swing` trait), gentler in a calm drift (`calmShare`, 1 quick). The shared swing
 * keeps within the quarter lane as before; a rider's own may go past it (Ed, question 535), up to
 * `VARIETY.reach` of a lane, so on 3 m lanes the gang's 70 cm runs from about 45 to 95 cm, rider by rider,
 * never more than a third of a lane as drawn. A rider on a stiffer spring (`omega` trait above 1) carries a
 * little further past the line it chases, so its swing is trimmed by `omega`^`VARIETY.stiffCarry`.
 * With the traits at 1 this is exactly the shared swing.
 */
export function riderSwingLanes(laneSwing: number, trait: number, laneWidth: number, line: number, calmShare: number, omega = 1): number {
  if (laneSwing <= 0) return 0;
  const shared = Math.min(VARIETY.quarter, laneSwing / laneWidth);
  let own = trait === 1 ? shared : Math.min(Math.max(shared, VARIETY.reach), shared * trait);
  // A stiffer rider whips round harder and its bike carries further past the line: a touch less swing for it.
  if (omega > 1) own /= Math.pow(omega, VARIETY.stiffCarry);
  return line * own * calmShare;
}

/** A lean scaled by a rider's trait, kept within ±`cap`; at the trait 1 exactly the lean given. */
export function riderLean(lean: number, trait: number, cap: number): number {
  if (trait === 1) return lean;
  return Math.max(-cap, Math.min(cap, lean * trait));
}

/** The organic peel's reaction delay with the variety at `amount`: from the usual `reflex` up to `VARIETY.reflex`. */
export function varietyReflex(reflex: number, amount: number): number {
  const a = Math.min(1, Math.max(0, amount));
  return reflex + Math.max(0, VARIETY.reflex - reflex) * a;
}

let rank = new Float64Array(64);
let lead = new Int32Array(64);

/**
 * Space the riders of each pack out for the peel's plan: each rider is placed (for planning only)
 * `amount` × `packGap` of a lane further from the side of travel for every rider set off before it in
 * its own pack and for every extra rider in the packs nearer that side, so the riders of one lane set
 * off a full bike's gap apart, one after another, and the lanes beyond follow on after them.
 * `x` metres across, `z` metres back, `lane` which pack each rider is in, heading `dir`; writes `out`.
 * At `amount` 0, `out` is `x` exactly.
 */
export function spreadPacks(
  x: ArrayLike<number>, z: ArrayLike<number>, lane: ArrayLike<number>, n: number, dir: number,
  laneWidth: number, amount: number, out: { [i: number]: number },
): void {
  const a = Math.min(1, Math.max(0, amount)) * VARIETY.packGap;
  if (a <= 0) {
    for (let i = 0; i < n; i++) out[i] = x[i];
    return;
  }
  if (rank.length < n) {
    rank = new Float64Array(Math.max(n, rank.length * 2));
    lead = new Int32Array(rank.length);
  }
  // Each rider's place in its own pack (riders nearer the side of travel first, then front to back),
  // and each pack's extra riders, counted for the packs beyond it.
  for (let i = 0; i < n; i++) {
    let r = 0;
    for (let j = 0; j < n; j++) {
      if (j === i || lane[j] !== lane[i]) continue;
      const dj = dir * x[j];
      const di = dir * x[i];
      if (dj > di || (dj === di && (z[j] < z[i] || (z[j] === z[i] && j < i)))) r++;
    }
    rank[i] = r;
  }
  // The pack's front rider (rank 0) stands for the pack's place across the road.
  for (let i = 0; i < n; i++) {
    lead[i] = i;
    for (let k = 0; k < n; k++) if (lane[k] === lane[i] && rank[k] === 0) lead[i] = k;
  }
  for (let i = 0; i < n; i++) {
    // The extra riders of the packs nearer the side of travel than this rider's.
    let before = 0;
    for (let j = 0; j < n; j++) {
      if (lane[j] !== lane[i] && rank[j] > 0 && dir * x[lead[j]] > dir * x[lead[i]]) before++;
    }
    out[i] = x[i] - dir * a * laneWidth * (rank[i] + before);
  }
}
