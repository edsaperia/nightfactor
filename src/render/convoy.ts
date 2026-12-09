/**
 * The convoy (Ed, 2026-12-08): a long train of bikes (a prime's power, ridden one behind another in its
 * lane) follows the path its front bike took, like a convoy, rather than swinging as a rigid rod about it.
 *
 * Each lane keeps a short history of where its front was across the road, and how it was turned and
 * leaning, against the distance along the road it was there (`PathTrail`). A rider z metres behind the
 * front looks up the entry from z metres ago: so it crosses into the new lane at the very spot the front
 * did, turned and leaning as the front was there, and the line snakes across one bike after another,
 * never swinging out past where the front went. Drawing only: the rules' lanes and hit-boxes are unchanged.
 */

/**
 * how far back the history reaches, metres (the longest train, 2^43 in titans' single file, is under 120 m, and the
 * ripple adds up to a second of riding: 240 m at hyperspace speeds; src/render/flock.ts `RIPPLE`)
 */
export const TRAIL_REACH = 400;
/** samples closer than this along the road replace the last one rather than adding another, metres */
const TRAIL_STEP = 0.25;
/** samples kept: enough for TRAIL_REACH at TRAIL_STEP, with room to spare */
const TRAIL_SIZE = 2048;

/** One point of the front's path: across the road, its yaw and its lean. */
export interface TrailPoint {
  x: number;
  yaw: number;
  roll: number;
}

export class PathTrail {
  private d = new Float64Array(TRAIL_SIZE);
  private x = new Float32Array(TRAIL_SIZE);
  private yaw = new Float32Array(TRAIL_SIZE);
  private roll = new Float32Array(TRAIL_SIZE);
  /** index of the newest sample, and how many there are */
  private head = -1;
  private count = 0;

  /** Forget the path (a new formation, a wipeout's new 2). */
  reset(): void {
    this.head = -1;
    this.count = 0;
  }

  /** Where the front is now: `dist` along the road (growing), `x` across it, its yaw and lean. */
  record(dist: number, x: number, yaw: number, roll: number): void {
    if (this.count > 0) {
      const last = this.d[this.head];
      // The road only runs forward; a jump back (a new run, a replay) starts the path again.
      if (dist < last - 1) this.reset();
      else if (dist - last < TRAIL_STEP && this.count > 1) {
        // Too close to the last sample: move it here instead (the newest is always the front's now).
        this.x[this.head] = x;
        this.yaw[this.head] = yaw;
        this.roll[this.head] = roll;
        this.d[this.head] = Math.max(dist, last);
        return;
      }
    }
    this.head = (this.head + 1) % TRAIL_SIZE;
    this.count = Math.min(TRAIL_SIZE, this.count + 1);
    this.d[this.head] = dist;
    this.x[this.head] = x;
    this.yaw[this.head] = yaw;
    this.roll[this.head] = roll;
  }

  /**
   * Where the front was when it stood at `dist` along the road (interpolated), into `out`. Past the
   * newest sample it is the newest; before the oldest (a path not yet that long), the oldest. False with
   * no path at all (`out` untouched).
   */
  at(dist: number, out: TrailPoint): boolean {
    if (this.count === 0) return false;
    let i = this.head;
    if (dist >= this.d[i]) return this.copy(i, out);
    for (let n = 1; n < this.count; n++) {
      const j = (i - 1 + TRAIL_SIZE) % TRAIL_SIZE;
      if (this.d[j] <= dist) {
        const span = this.d[i] - this.d[j];
        const f = span > 1e-6 ? (dist - this.d[j]) / span : 1;
        out.x = this.x[j] + (this.x[i] - this.x[j]) * f;
        out.yaw = this.yaw[j] + (this.yaw[i] - this.yaw[j]) * f;
        out.roll = this.roll[j] + (this.roll[i] - this.roll[j]) * f;
        return true;
      }
      i = j;
    }
    return this.copy(i, out);
  }

  private copy(i: number, out: TrailPoint): boolean {
    out.x = this.x[i];
    out.yaw = this.yaw[i];
    out.roll = this.roll[i];
    return true;
  }
}
