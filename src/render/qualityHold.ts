/**
 * Which frames the quality ladder judges (src/render/qualityLadder.ts): pure, so the rules of the hold can be tested
 * (Ed, 2026-12-15, question 657: on his laptop's Intel graphics the game ran at 6 to 8 frames a second for a minute
 * after Play with no step down, the hold reading on the whole time).
 *
 * A frame is not judged while the game holds still or runs slow on purpose (a hit-stop, the wipeout's slow motion) or
 * warms its shaders up, nor when the gap before it says nothing about the device (a pause, a hidden tab, lost
 * graphics). Two safeguards, so no device is left unjudged:
 * - A beat's hold (a hit-stop, slow motion) lets go after HOLD_MAX of real time on end. No beat in play is that long
 *   (the longest, the wipeout's slow motion with its hit-stop, about 1.6 s); one that outlasts it is stuck, and the
 *   device is judged again. The warm-up holds for as long as it lasts (its frames are slow on purpose).
 * - A long gap (LONG_GAP or more) is left out only when something stopped the game for it (`markGap`: a pause, a
 *   hidden tab, lost graphics). Before, every frame that long was taken for a pause, so a device too slow to draw two
 *   frames a second was never judged and never stepped down.
 */

/** A hold on end for longer than this (ms of real time) lets go: the device is judged again. */
export const HOLD_MAX = 4000;
/** A gap between frames of at least this (ms) is a pause, a hidden tab or lost graphics, if one was marked. */
export const LONG_GAP = 500;
/**
 * A long gap that is judged counts as this long (ms): a device that slow is still far too slow on average and steps down,
 * but one hitch on a smooth device (building a big model) cannot carry a block of frames over the line on its own.
 */
export const LONG_COUNTS = 250;

export class FrameJudge {
  /** when the hold, on end, began (ms), or null while it is off */
  private heldSince: number | null = null;
  /** the next long gap is a pause, a hidden tab or lost graphics (markGap) */
  private gapMarked = false;

  /** Something stopped the game (a pause, a hidden tab, lost graphics): the next long gap says nothing of the device. */
  markGap(): void {
    this.gapMarked = true;
  }

  /** Whether the ladder holds off judging now: `beat`, a hit-stop or slow motion; `warming`, the shader warm-up. */
  holding(beat: boolean, warming: boolean, now: number): boolean {
    if (!beat) this.heldSince = null;
    else this.heldSince ??= now;
    if (warming) return true;
    return beat && now - this.heldSince! < HOLD_MAX;
  }

  /** What a frame `gapMs` after the last one counts as for the ladder (ms), or null to leave it out. */
  judged(gapMs: number): number | null {
    const marked = this.gapMarked;
    this.gapMarked = false;
    if (gapMs <= 0) return null;
    if (gapMs < LONG_GAP) return gapMs;
    return marked ? null : LONG_COUNTS;
  }
}

/**
 * Seconds to take off a hit-stop or slow motion for a frame: the real time since the last one, never negative and not
 * capped as the game's step is (so a beat lasts its real length on a slow device; at 60 frames a second the same).
 */
export function beatElapsed(realMs: number): number {
  return Math.max(0, realMs) / 1000;
}
