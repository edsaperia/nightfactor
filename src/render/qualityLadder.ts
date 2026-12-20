/**
 * The quality ladder (Ed, 2026-12-07, 441-1: "the quality steps back up"). The graphics quality is a
 * ladder of levels, cheapest first. A device that cannot hold the frame rate steps down one level at a
 * time; once it has been smooth for a long stretch it tries the level above, and if that proves too much it
 * steps straight back down and leaves that level alone for a while (a back-off that doubles each time it
 * fails). Before, it only ever stepped down: one slow stretch early on (the first draws after loading) left
 * a phone at the bottom for good, though it held 58 frames a second there.
 *
 * The levels, cheapest first, and why in this order (each step down gives up what shows least for what
 * it saves; reordered for weak GPUs, Ed, 2026-12-15, question 657, fix 4: on his laptop's Intel graphics at 4K
 * the bloom took 21 ms, the lens 13 and the wet-road reflection, at a third of the size since 2026-12-13, 7):
 *   1x, no lens or reflection, light bloom - the bottom: everything at the screen's lowest sharpness; 1x on a
 *                                  phone's sharp screen is the most visible loss of all, so it goes last
 *   1.5x, no lens or reflection, light bloom - the wet-road reflection: it draws the scene a second time, and
 *                                  shows (the wet road is the city's look), so it goes after the lens
 *   1.5x, no lens, light bloom  - the lens pass (grain, fringe, edge streak, flares): about twice the reflection's
 *                                  cost on a weak GPU and the more subtle, so it goes before it
 *   1.5x, everything, light bloom - the bloom from quarter resolution, not half: most of the bloom's cost for a glow
 *                                  a little softer; kept light on every level below
 *   1.5x, everything
 *   2x, everything              - 2x over 1.5x is hard to see on a small screen, so it goes first
 * Below the bottom (Ed, 2026-12-15, question 665: "All three now", part (a); on his laptop's Intel graphics at
 * 2505x1343 the frame is bound by the pixels drawn, about 9 ms of the GPU a million, and even 1x was 3.4 million, 30 ms):
 *   0.85x, 0.75x, 0.6x           - the picture drawn at that share of the window's CSS pixels and stretched to it by the
 *                                  browser, sharpened as it is drawn (look.upscaleSharpen, a CAS in the output pass); the
 *                                  HUD and the dial are the page's own, so they stay sharp. Only a device that cannot hold
 *                                  the frame at 1x gets there: a softer picture, not a slower one.
 * On iPhones, iPads and Safari every step has the full bloom and the light-bloom steps are gone (Ed, 2026-12-20, question 710:
 * "Drop them now": there 1.5x with light bloom measured 33 ms a frame against 19 with full bloom; `?applebloom=lite`).
 * A screen with fewer pixels to the inch than a level asks for (a desktop at 1x) has that level capped,
 * and levels that come out the same are dropped.
 *
 * Only real frame times are judged (the caller leaves out loading and the warm-up, pauses, hidden tabs,
 * slow motion and hit-stops). This module is only the decisions, so it can be tested on its own.
 */

export interface Level {
  /** the renderer's pixel ratio (below 1, the picture is drawn smaller than the window and stretched to it, sharpened) */
  ratio: number;
  /** look.quality: 3 everything, 2 no lens pass, 1 no wet-road reflection either, 0 the same at 1x (question 657) */
  quality: number;
  /** the bloom from quarter resolution, not half (look.bloomLite; question 657) */
  liteBloom?: boolean;
}

/** Cheapest first. */
export const LADDER: readonly Level[] = [
  { ratio: 0.6, quality: 0, liteBloom: true },
  { ratio: 0.75, quality: 0, liteBloom: true },
  { ratio: 0.85, quality: 0, liteBloom: true },
  { ratio: 1, quality: 0, liteBloom: true },
  { ratio: 1.5, quality: 1, liteBloom: true },
  { ratio: 1.5, quality: 2, liteBloom: true },
  { ratio: 1.5, quality: 3, liteBloom: true },
  { ratio: 1.5, quality: 3 },
  { ratio: 2, quality: 3 },
];

/** A level in words, for the perf report. */
export function describeLevel(l: Level): string {
  const what = l.quality >= 3 ? 'everything' : l.quality === 2 ? 'no lens' : 'no lens or reflection';
  return `${l.ratio}x ${what}${l.liteBloom ? ', light bloom' : ''}`;
}

/**
 * The levels below 1x are for large pictures only: where 1x is over this many pixels (Ed's laptop, for which they were
 * made, drew 3.4 million at 1x). A phone at 1x is about a third of a million, already soft; below it the picture was too
 * soft to play (Ed, 2026-12-16, question 686: "frame rate on mobile is now very good but resolution is too low").
 */
export const BELOW_1X_FROM_PIXELS = 1.5e6;

/**
 * The ladder for a screen of this device pixel ratio, in a window of `pixels1x` CSS pixels (the picture's size at 1x): no
 * level sharper than the screen, none twice, and none below 1x unless 1x is a large picture. `liteBloom` false: every
 * step with the full bloom (iPhones, iPads and Safari: Ed, 2026-12-20, question 710, "Drop them now").
 */
export function ladderFor(dpr: number, pixels1x = Infinity, liteBloom = true): Level[] {
  const out: Level[] = [];
  // (without light bloom, Apple's WebKit, question 710: each step drawn with the full bloom, so 1.5x everything with light
  // bloom comes out as 1.5x everything and is dropped as a repeat)
  for (const step of LADDER) {
    const l: Level = liteBloom || !step.liteBloom ? step : { ratio: step.ratio, quality: step.quality };
    if (l.ratio < 1 && pixels1x <= BELOW_1X_FROM_PIXELS) continue;
    const ratio = Math.min(l.ratio, Math.max(1, dpr));
    // Quality 0 and 1 differ only in the ratio, so at the same ratio they are the same level.
    const quality = l.quality === 0 && ratio > 1 ? 1 : l.quality;
    const last = out[out.length - 1];
    if (last && last.ratio === ratio && Math.max(1, last.quality) === Math.max(1, quality) && !!last.liteBloom === !!l.liteBloom) continue;
    out.push(l.liteBloom ? { ratio, quality, liteBloom: true } : { ratio, quality });
  }
  return out;
}

/** The level a ladder starts on: the best one no sharper than `ratio` and no better than `quality`. */
export function startLevel(levels: readonly Level[], ratio: number, quality: number): number {
  let best = 0;
  levels.forEach((l, i) => {
    if (l.ratio <= ratio + 1e-9 && l.quality <= quality) best = i;
  });
  return best;
}

export interface Change {
  /** ms on the caller's clock */
  at: number;
  from: number;
  to: number;
  why: string;
  /** the frames that decided it: mean and 95th percentile (ms) */
  meanMs: number;
  p95Ms: number;
  /** how long the frame after the change took (ms): the cost of the change itself; -1 until known */
  nextMs: number;
  /** a step down from a level the ladder had climbed to and not yet held: a failed climb (remembered: qualityMemory.ts) */
  failedClimb?: boolean;
}

export const LADDER_TIMING = {
  /** too slow: a block of this many frames whose median is over 1/45 s steps down (the median since question 657) */
  block: 90,
  slowMs: 1000 / 45,
  /** just after stepping up, the first blocks are shorter, so a level that proves too much goes quickly */
  trialBlock: 45,
  trialMs: 5000,
  /** far too slow: this many frames whose median is over 1/30 s steps down at once */
  heavyBlock: 30,
  heavyMs: 1000 / 30,
  /** smooth: this long (ms of judged frames) with the median, the third quartile and the long frames all comfortable */
  // (smoothMeanMs is the median's bound and smoothP95Ms the third quartile's since question 657; names kept)
  smoothFor: 10000,
  smoothMeanMs: 1000 / 55,
  smoothP95Ms: 25,
  /**
   * at most this share of the frames over 50 ms (CPU hitches, a number change rebuilding bikes and riders, come a few a
   * second early in a ride and say nothing of the GPU: question 657, 2026-12-15; it was 0.01)
   */
  smoothLongShare: 0.15,
  /**
   * A frame over this (ms) missed a clean 60: on Ed's laptop's 120 Hz panel it is a third refresh (25 ms), on a 60 Hz
   * screen a second (33 ms). The median does not see them while most frames still make it (Ed, 2026-12-16, question
   * 685; the laptop's report 7: at the top level the median held at 16.7 ms while 10 to 30% of frames took 25 ms, 51 to
   * 55 frames a second, and the ladder stayed there for 3 minutes).
   */
  missedMs: 20,
  /** frames over this are the CPU's hitches, not a missed refresh: left to `smoothLongShare`, as #490 decided */
  hitchMs: 50,
  /**
   * a frame whose own JavaScript (the frame callback before it, start to end) took over this (ms) is not a missed refresh
   * either: it was late for the CPU's work (bikes built at a number change, rider bodies, sounds), which says nothing of
   * the level's pixels (Ed, 2026-12-19, question 705: "1"). Infinity: the rule before, every frame counted (`?ladderjs=0`).
   */
  cpuFrameMs: 16,
  /** more than this share of the last `missedWindow` frames missed (`missedTrialWindow` just after stepping up) steps down */
  missedDown: 0.2,
  missedWindow: 300,
  missedTrialWindow: 120,
  /** and no climbing unless at most this share of the smooth stretch missed (between the two: stay) */
  missedUp: 0.08,
  /** frames left unjudged after a change (the resize, new buffers) */
  settleMs: 1000,
  /**
   * a level that failed is not tried again for this long, doubled each time it fails, up to the cap (60 s since question
   * 682: at 20 s Ed's laptop's Intel chip tried 1.5x every 25 to 45 s and failed every time, its worst seconds)
   */
  backOffMs: 60000,
  backOffCapMs: 600000,
  /**
   * a level whose climb failed this many times in one visit is locked for the back-off's cap (10 min), not tried before
   * (questions 682, 686: it was locked for the rest of the visit)
   */
  triesPerVisit: 2,
  /**
   * after a step down, no further step down until the new level has been judged this long (ms): a heavy moment (a burst of
   * hyperspace or a big pack, a few seconds) costs one level, not three (Ed, 2026-12-16, question 687: "Yes, one level a
   * burst (Recommended)")
   */
  downHoldMs: 3000,
  /** a level held this long (ms of judged frames) counts as held */
  heldFor: 10000,
};

const mean = (xs: readonly number[]): number => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
/** The middle frame: what the GPU's load sets, which a few long JavaScript hitches do not move (question 657). */
function median(xs: readonly number[]): number {
  return quantile(xs, 0.5);
}
function quantile(xs: readonly number[], q: number): number {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(s.length * q))];
}
function p95(xs: readonly number[]): number {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(s.length * 0.95))];
}

export class QualityLadder {
  level: number;
  /** the best level that has run smoothly for `heldFor` (-1: none yet) */
  highestHeld = -1;
  /** the last 20 changes, oldest first */
  readonly log: Change[] = [];
  private block: number[] = [];
  /** the last `missedWindow` frames at this level: missed (1) or not (0) */
  private missed: number[] = [];
  /** the frames of the last `smoothFor` ms (for stepping up) */
  private recent: number[] = [];
  /** for each of `recent`: whether it missed a clean 60 (1) or not (0), its JavaScript left out (cpuFrameMs) */
  private recentMissed: number[] = [];
  private recentMs = 0;
  /** judged time at this level since it was reached */
  private here = 0;
  private settleUntil = -Infinity;
  private trialUntil = -Infinity;
  private lastUpCheck = -Infinity;
  /** how many times each level has been left: in all (with the failed climbs of earlier visits), and in this visit */
  private fails: number[];
  private visitFails: number[];
  private retryAt: number[];
  /** the level now was reached by climbing (a step down from it before it is held is a failed climb) */
  private climbed = false;
  /** the level now was reached by stepping down (another step down waits `downHoldMs`: question 687) */
  private steppedDown = false;
  /** forced (battlebike.setLevel): held there, nothing judged, until `release` or another `force` */
  forced = false;

  /**
   * `pastFails`: each level's failed climbs on earlier visits to this device (qualityMemory.ts, question 682): its first
   * try in this visit waits the back-off they earned, from the start of the visit.
   */
  constructor(readonly levels: readonly Level[], start: number, private t = LADDER_TIMING, pastFails: readonly number[] = []) {
    this.level = Math.max(0, Math.min(levels.length - 1, start));
    this.fails = levels.map((_, i) => Math.max(0, pastFails[i] ?? 0));
    this.visitFails = levels.map(() => 0);
    this.retryAt = this.fails.map((n) => (n > 0 ? Math.min(t.backOffCapMs, t.backOffMs * 2 ** (n - 1)) : -Infinity));
  }

  /** Whether the level now has been held, run on for `heldFor` of judged time (to be remembered: qualityMemory.ts). */
  get heldNow(): boolean {
    return this.here >= this.t.heldFor;
  }

  /** When a level that failed may be tried again (ms on the caller's clock; -Infinity: any time). */
  retryTime(level: number): number {
    return this.retryAt[level] ?? -Infinity;
  }

  /** The length of the frame just after a change, once known (the caller times it). */
  noteNextFrame(ms: number): void {
    const last = this.log[this.log.length - 1];
    if (last && last.nextMs < 0) last.nextMs = ms;
  }

  /**
   * One judged frame: `ms` long, ending at `now` (ms), its own JavaScript `jsMs` (the frame callback that began it; 0 if
   * not known). Returns the change to make, if any (already applied to `level`).
   */
  sample(now: number, ms: number, jsMs = 0): Change | null {
    const t = this.t;
    if (this.forced || now < this.settleUntil) return null;
    // Missed a clean 60 for the graphics: over `missedMs`, not a hitch, and not late for its JavaScript (question 705).
    const miss = ms > t.missedMs && ms <= t.hitchMs && !(jsMs > t.cpuFrameMs) ? 1 : 0;
    this.block.push(ms);
    this.recent.push(ms);
    this.recentMissed.push(miss);
    this.recentMs += ms;
    while (this.recent.length > 1 && this.recentMs - this.recent[0] >= t.smoothFor) {
      this.recentMs -= this.recent.shift()!;
      this.recentMissed.shift();
    }
    this.here += ms;
    if (this.here >= t.heldFor && this.level > this.highestHeld) this.highestHeld = this.level;

    // (just stepped down: the new level is judged for a few seconds before another step down, so a burst costs one level;
    // the frames of the hold are not kept for the next decision, which is made on the new level's own frames)
    if (this.steppedDown && this.here < t.downHoldMs) {
      this.block = [];
      this.missed = [];
      return null;
    }
    // Down: far too slow at once; too slow over a block (a shorter one just after stepping up).
    const heavy = this.block.slice(-t.heavyBlock);
    // (judged on the median, not the mean: a fast GPU with CPU hitches, bikes rebuilt at a number change, kept dropping to
    // the bottom on Ed's RTX 4060, its frames 16 ms with 100 ms spikes; a steadily slow GPU raises the median: question 657)
    if (heavy.length >= t.heavyBlock && median(heavy) > t.heavyMs) return this.down(now, 'far too slow', heavy);
    // Too many frames missing a clean 60 (question 685): a share of a window, so one hitch is nothing (1 of 300).
    this.missed.push(miss);
    if (this.missed.length > t.missedWindow) this.missed.shift();
    const window = now < this.trialUntil ? t.missedTrialWindow : t.missedWindow;
    if (this.missed.length >= window) {
      let n = 0;
      for (let i = this.missed.length - window; i < this.missed.length; i++) n += this.missed[i];
      if (n / window > t.missedDown) return this.down(now, `${Math.round((100 * n) / window)}% of frames over ${t.missedMs} ms`, this.recent.slice(-window));
    }
    const size = now < this.trialUntil ? t.trialBlock : t.block;
    if (this.block.length >= size) {
      const block = this.block;
      this.block = [];
      if (median(block) > t.slowMs) return this.down(now, now < this.trialUntil ? 'too slow after stepping up' : 'too slow', block);
    }

    // Up: a long smooth stretch, the level above not backed off. Looked at once a second.
    if (this.level < this.levels.length - 1 && this.recentMs >= t.smoothFor && now - this.lastUpCheck >= 1000) {
      this.lastUpCheck = now;
      const r = this.recent;
      const long = r.filter((x) => x > 50).length / r.length;
      const missedShare = this.recentMissed.reduce((a, b) => a + b, 0) / r.length;
      // (the median and the third quartile, not the mean and the 95th percentile: hitches of the CPU do not hold a fast GPU
      // down; a level that proves too much is caught by the shorter blocks just after stepping up)
      if (median(r) <= t.smoothMeanMs && quantile(r, 0.75) <= t.smoothP95Ms && long <= t.smoothLongShare && missedShare <= t.missedUp && now >= this.retryAt[this.level + 1]) {
        return this.change(now, this.level + 1, `smooth for ${Math.round(t.smoothFor / 1000)} s`, r);
      }
    }
    return null;
  }

  /**
   * Go to `to` now, whatever the frames say (battlebike.setLevel, for measuring a change's own cost: DEVELOPING.md), and
   * stay there: logged as a change like any other, then nothing judged (no step up or down, nothing held to remember)
   * until `release` or another `force`. Before 2026-12-17 the ladder judged on at once, and a forced step up came back
   * down about 2 s later, "too slow after stepping up" (the laptop's REPORT 11). Null if already there (still held).
   */
  force(now: number, to: number, why = 'forced'): Change | null {
    const level = Math.max(0, Math.min(this.levels.length - 1, Math.round(to)));
    this.forced = true;
    if (level === this.level) return null;
    const c = this.change(now, level, why, []);
    // (not a climb or a step down of the ladder's own: released, the level is judged afresh)
    this.climbed = false;
    this.steppedDown = false;
    return c;
  }

  /** The ladder judges again, from the level it is at, its frames counted afresh after `settleMs` (battlebike.setLevel(null)). */
  release(now: number): void {
    if (!this.forced) return;
    this.forced = false;
    this.block = [];
    this.missed = [];
    this.recent = [];
    this.recentMissed = [];
    this.recentMs = 0;
    this.here = 0;
    this.trialUntil = -Infinity;
    this.settleUntil = now + this.t.settleMs;
  }

  private down(now: number, why: string, frames: readonly number[]): Change | null {
    if (this.level <= 0) {
      this.block = [];
      return null;
    }
    const failed = this.level;
    const failedClimb = this.climbed && this.here < this.t.heldFor;
    // Only a failed climb counts: it doubles the level's back-off, and two in a visit lock the level for the back-off's cap
    // (question 682). A step down in a heavy moment from a level it had been holding waits the plain back-off, doubled
    // only by the failed climbs before it (question 686: every heavy moment of a long ride used to lock the levels it left).
    if (failedClimb) {
      this.fails[failed]++;
      this.visitFails[failed]++;
    }
    const wait = this.visitFails[failed] >= this.t.triesPerVisit
      ? this.t.backOffCapMs
      : Math.min(this.t.backOffCapMs, this.t.backOffMs * 2 ** Math.max(0, this.fails[failed] - 1));
    this.retryAt[failed] = now + wait;
    const c = this.change(now, failed - 1, why, frames);
    if (failedClimb) c.failedClimb = true;
    return c;
  }

  private change(now: number, to: number, why: string, frames: readonly number[]): Change {
    const c: Change = { at: now, from: this.level, to, why, meanMs: mean(frames), p95Ms: p95(frames), nextMs: -1 };
    this.trialUntil = to > this.level ? now + this.t.settleMs + this.t.trialMs : -Infinity;
    this.climbed = to > this.level;
    this.steppedDown = to < this.level;
    this.level = to;
    this.block = [];
    this.missed = [];
    this.recent = [];
    this.recentMissed = [];
    this.recentMs = 0;
    this.here = 0;
    this.settleUntil = now + this.t.settleMs;
    this.log.push(c);
    if (this.log.length > 20) this.log.shift();
    return c;
  }
}
