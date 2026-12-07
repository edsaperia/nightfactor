import type { AuxRoad, Obstacle, SimState } from '../sim/sim';

/**
 * Whether an obstacle stands on the branch of a fork you did not take (`a`, a 'split' side road), and so is
 * drawn bending away with it, and out of sight once it has gone. Only what the rules have put there: things
 * stranded on it when the fork was taken (the state's `offRoad`), or, before the coming fork is taken
 * (`forkD`, its distance), things beyond it in its lanes, each branch having its own rows. Never something
 * in your own road's list: the lane numbers carry on across the corridor, so once your joining road has
 * merged in on the old branch's side its lanes have the same numbers as that branch, which stays in the
 * side roads until it is 500 m behind. Taking those for the old branch hid obstacles that were in play
 * (Ed, 2026-12-07: "I just hit an invisible obstacle").
 */
export function onOtherBranch(o: Pick<Obstacle, 'd' | 'lane'>, a: AuxRoad, stranded: boolean, forkD: number | null): boolean {
  if (a.kind !== 'split' || o.d < a.d - 1 || o.lane < a.left - 0.5 || o.lane > a.right + 0.5) return false;
  return stranded || a.d === forkD;
}

/** The side road an obstacle is drawn on, if it is on the branch you did not take (see `onOtherBranch`). */
export function otherBranchOf(s: Pick<SimState, 'offRoad' | 'fork'>, aux: readonly AuxRoad[], o: Obstacle): AuxRoad | null {
  const stranded = s.offRoad.includes(o);
  const forkD = s.fork ? s.fork.d : null;
  for (const a of aux) if (onOtherBranch(o, a, stranded, forkD)) return a;
  return null;
}
