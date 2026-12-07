/**
 * How the branch you did not take leaves: it bends away sideways, out of the
 * corridor and behind the near row of towers, the way a motorway splits, and
 * ends there, out of sight, before the rules forget it. Drawing only; pure
 * functions, so the tests can reach them without Three.js.
 */

/** The branch runs on beside yours this far past its fork, then starts to bend away. */
export const AWAY_START = 170;
/** By this far past its fork it has made its whole sideways move, and it ends there, behind the towers. */
export const AWAY_END = 420;
/**
 * How far beyond the edge of the corridor its nearest edge is by then. The near
 * row of towers starts 10 to 17 m beyond that edge and is 32 to 40 m deep.
 */
export const AWAY_CLEAR = 36;

/**
 * Share of its whole sideways move the branch has made x metres past its fork:
 * none until AWAY_START, then a bend that tightens as it goes (an arc, so it
 * leaves your road's line without a kink), all of it by AWAY_END.
 */
export function awayShare(x: number): number {
  if (x <= AWAY_START) return 0;
  const u = Math.min(1, (x - AWAY_START) / (AWAY_END - AWAY_START));
  return u * u;
}

/**
 * How far sideways a branch must move so that its nearest edge ends AWAY_CLEAR
 * beyond the corridor's edge.
 * @param left x of its left edge, metres from the corridor's centre (its widest, once its own joining road is in)
 * @param right x of its right edge
 * @param side the way it leaves: -1 left, 1 right
 * @param halfWidth half the corridor's width
 */
export function awayDistance(left: number, right: number, side: -1 | 1, halfWidth: number): number {
  const nearest = side > 0 ? left : -right;
  return Math.max(0, halfWidth + AWAY_CLEAR - nearest);
}

/** Whether a branch that has gone (fully) away is still drawn x metres past its fork. */
export function awayGone(x: number): boolean {
  return x >= AWAY_END;
}

/**
 * A joining road that first comes into reach while the bikes ride (its fork has just been planned, a
 * road on another level that would otherwise appear whole, overhead, in one frame) comes in the other
 * way: from behind the near row of towers, starting this far ahead of where the bikes were when it
 * first came into reach (beyond the mist), and swinging in over IN_LENGTH metres.
 */
export const IN_FROM = 300;
export const IN_LENGTH = AWAY_END - AWAY_START;

/**
 * Share of its whole sideways move a joining road still has to make x metres past where it starts
 * (1 at its start, out of sight; 0 once it runs in its own line, reached without a kink).
 * @param length the metres it takes (IN_LENGTH, or less where it must be in line sooner)
 */
export function inShare(x: number, length = IN_LENGTH): number {
  if (x <= 0) return 1;
  const u = Math.min(1, x / Math.max(1, length));
  return (1 - u) * (1 - u);
}
