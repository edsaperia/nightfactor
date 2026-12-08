/**
 * How far ahead the music is queued, and what happens when the page stalls (Ed, question 532, 2026-12-08: the
 * safeguards of the live engine in Ed's game Witch, `src/platform/audio/musicEngine.ts` there).
 *
 * The music is laid a whole bar at a time on the audio clock (src/audio/music.ts): a bar is laid when its downbeat
 * comes within `ahead` seconds of now, from a main-thread timer. Once laid, its notes are the audio thread's and
 * play on time whatever the page does. A stall of the main thread is only heard if it runs past the end of what is
 * laid: the next bar's downbeat goes by before anyone lays it.
 *
 * - **Look-ahead that grows after a stall.** `ahead` is 0.35 s normally (the tempo follows the speed bar by bar, so
 *   the less is laid ahead, the sooner a new speed is heard). After a long tick it is 1.5 times that tick, up to
 *   `MAX_AHEAD` (2 s), easing back by `AHEAD_EASE` (0.1 s) a second. Stalls come in runs (a new place's first
 *   frames, shaders compiling), so a run of them cuts the music once, not every time.
 * - **Held, not dropped.** A bar whose downbeat has gone by is played from now, whole, rather than with its first
 *   notes started in the past (squashed into one moment) or cut off (stopped before they began): the bar clock is
 *   moved on by the lateness. Nothing else keeps time by the music but the music (the HUD's beat reads it back from
 *   the bars laid), so there is no other clock to slew back into step with: the bars carry on from the new place.
 * - **Re-synced only on a real jump.** Later than `MAX_AHEAD` (a tab left in the background, a stall of seconds),
 *   the bar is also laid straight at the speed's tempo, as at the start, rather than gliding there from the tempo of
 *   long ago.
 * - **Counted.** `stats`: bars held late (`late`), re-syncs (`resyncs`), seconds of audio with nothing laid (`gap`),
 *   the look-ahead now (`ahead`) and the longest tick (`worstTick`, s). Shown in ?audiocheck and by
 *   `battlebike.musicStatus()`.
 *
 * Pure arithmetic over the two clocks it is given, so it is tested without a browser (test/scheduler.test.ts).
 */

/** The look-ahead when nothing has stalled (s). */
export const BASE_AHEAD = 0.35;
/** The most it grows to after a stall (s). */
export const MAX_AHEAD = 2;
/** How fast it eases back down (s of look-ahead a second). */
export const AHEAD_EASE = 0.1;
/** A downbeat this close to now (s) or closer is late: it could not be laid in time for its first note. */
export const LATE_MARGIN = 0.01;

export interface ScheduleStats {
  late: number;
  resyncs: number;
  gap: number;
  ahead: number;
  worstTick: number;
}

export function emptyStats(): ScheduleStats {
  return { late: 0, resyncs: 0, gap: 0, ahead: BASE_AHEAD, worstTick: 0 };
}

export class Lookahead {
  /** false: always `BASE_AHEAD`, the old fixed look-ahead (the stall test's comparison, FIXED=1) */
  grows = true;
  private lastTick = -1;
  constructor(public stats: ScheduleStats = emptyStats()) {}

  /** A tick of the scheduler at `wallNow` (s, the page's clock): how far ahead to lay the music now. */
  tick(wallNow: number): number {
    const dt = this.lastTick < 0 ? 0 : Math.max(0, wallNow - this.lastTick);
    this.lastTick = wallNow;
    const s = this.stats;
    if (dt > s.worstTick) s.worstTick = dt;
    s.ahead = this.grows ? Math.min(MAX_AHEAD, Math.max(BASE_AHEAD, dt * 1.5, s.ahead - dt * AHEAD_EASE)) : BASE_AHEAD;
    return s.ahead;
  }

  /** Forget the last tick (after a pause: the time paused is not a stall). */
  rest(): void {
    this.lastTick = -1;
  }

  /**
   * Before laying a bar whose downbeat is `downbeat` (s, the audio clock) at audio time `now`: how far to move it on
   * (0 when it is in time), and whether to re-sync (lay it straight at the speed's tempo). Counts what it finds.
   */
  lateness(downbeat: number, now: number): { shift: number; resync: boolean } {
    const shift = now + LATE_MARGIN - downbeat;
    if (!(shift > 0)) return { shift: 0, resync: false };
    const resync = shift > MAX_AHEAD;
    if (resync) this.stats.resyncs++;
    else this.stats.late++;
    this.stats.gap += shift;
    return { shift, resync };
  }
}
