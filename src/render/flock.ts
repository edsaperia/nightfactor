/**
 * The flock (drawing only; Ed, 2026-12-09: "The bike columns are still too neat", and "changing lanes at
 * speed still looks like a stick instead of a flock. The bikes should fall behind towards the back and then
 * catch up, even at fast speeds"). With `look.flock` at 1:
 *
 * - **much looser packs**: the loose packs' offsets (src/render/packLoose.ts) grow from `LOOSE` to
 *   `FLOCK.loose`: up to about ±0.4 m across (most of the lane's room, kept inside it by `packRoom`), the row
 *   gaps varying about ±50%, and a livelier wander of each rider's own: forward and back by a metre or more over
 *   several seconds (two sines at unrelated periods), so riders drift past one another now and then. They are
 *   still kept apart (`keepApart`, with a smooth, elliptical spacing so nobody jumps as two drift by).
 * - **a flock lane change at every speed**: each rider that moves across falls back along the road
 *   (`FlockDrop`), as a bird does when it banks out of a flock, then accelerates to catch up over about 0.5 to
 *   1 s. The fall back is set by how fast the rider moves across relative to the rules' lane change, in
 *   seconds and lanes, not by the forward speed, so it reads the same at 30 m/s and at 240 m/s (the old drop
 *   back, `MASS.drop`, is the real path's cost, which shrinks at speed). Each rider its own size and timing.
 *   The peel's spread grows to `FLOCK.spread` seconds, a rider may trail up to `FLOCK.trail` lanes, and a
 *   rider whose line has run its whole trail ahead sets off then rather than being dragged across rigidly.
 *
 * Near anything about to be judged it all pulls back to the rules' line (the fall back to `FLOCK.tight`
 * metres), so hits still read. At 0 it is exactly as before. These are the pure parts; `src/render/view.ts`
 * applies them (`ridePack`, the slots' update, `trail`, `organicStart`).
 */
import { LOOSE, softRoom } from './packLoose';

export { softRoom };
import { riderHash } from './peel';

export const FLOCK = {
  /** the loose packs at `look.flock` 1, in place of `LOOSE` (the same fields; see src/render/packLoose.ts) */
  loose: {
    ...LOOSE,
    across: 0.4,
    outward: 0.3,
    along: 0.5,
    wanderX: 0.14,
    wanderZ: 0.6,
    wanderZ2: 0.45,
    periodMin: 5,
    periodMax: 11,
    apartX: 0.75,
    apartZ: 0.82,
    smooth: 1,
  },
  /**
   * The fall back in a lane change: a rider moving across at the rules' lane-change speed (a lane in
   * `laneChangeTime`) is pulled back at `fall` metres a second, on a critically damped spring of stiffness
   * `omega` (rad/s): for one lane, about `fall` × `laneChangeTime` × `omega` / e behind (about 1.9 m), at its
   * deepest about 1/`omega` s after it moves, caught up to a tenth of that about a second later.
   */
  fall: 7.5,
  omega: 5,
  /** the most a rider is drawn behind its place by the fall back, metres (a run of lanes: softly limited) */
  max: 3,
  /** ...and never more than this far behind the back of its own pack (a long pack's last riders fall back less) */
  past: 1.3,
  /** ...and in full danger (anything about to be judged in the lanes it is crossing) */
  tight: 0.25,
  /** each rider's own fall back, ± share, and its own catch-up timing, ± share */
  size: 0.4,
  timing: 0.25,
  /** the longest the peel's wave takes from first rider to last, seconds (the organic peel's own is 0.6) */
  spread: 0.85,
  /** how far a rider may trail the rules' line across, lanes (the peel's own is 1) */
  trail: 1.35,
  /**
   * Long packs (Ed, 2026-12-09: "As bike group sizes in a lane grow longer, make the 'fall behind' when changing
   * lanes effect much more pronounced (e.g. the back riders take a full 2 seconds to catch up)"; then "Even near
   * danger, the back of large packs can fall behind a long way, far off the screen, before catching up to the
   * front of the pack"): a pack of `from` riders or fewer falls back as above; from there to `full` riders the
   * effect grows, and within a pack it grows from nothing at the front to all of it at the back (`flockLength`).
   * All of it, at the back of a long pack: the fall back `size` times as deep, caught up `slow` times as slowly,
   * at most `max` metres behind its place and `past` metres past the back of its pack. The camera never chases
   * the tail: a rider is kept `camera` metres short of it, and the danger pulls it in, only as far as the effect
   * is not on it (`flockFree`): the back of a long pack falls on past the camera, off the screen, even near danger.
   */
  long: { from: 1, full: 8, size: 5.5, slow: 2.5, max: 20, past: 16, camera: 3.5 },
};

/** How much of the long pack's fall back a rider gets: 0 to 1, by its pack's size `n` and its place `rank` (0 the front). */
export function flockLength(rank: number, n: number): number {
  const L = FLOCK.long;
  if (n <= 1) return 0;
  const long = Math.min(1, Math.max(0, (n - L.from) / (L.full - L.from)));
  const share = Math.min(1, Math.max(0, rank / (n - 1)));
  return long * share;
}

/**
 * How far behind the front a rider of long-pack share `k` may be drawn, metres, with the camera `back` metres
 * behind the front: `FLOCK.long.camera` short of the camera with none of the effect, no limit with all of it.
 */
export function flockFree(k: number, back: number): number {
  const a = Math.min(1, Math.max(0, k));
  if (a >= 1) return Infinity;
  return back - FLOCK.long.camera + (a / (1 - a)) * 10;
}

/** A rider's long-pack multipliers at `k` (`flockLength`): its fall back's size and slowness, and its caps (metres). */
export function flockLong(k: number, out: { size: number; slow: number; max: number; past: number }): { size: number; slow: number; max: number; past: number } {
  const L = FLOCK.long;
  const a = Math.min(1, Math.max(0, k));
  out.size = 1 + (L.size - 1) * a;
  out.slow = 1 + (L.slow - 1) * a;
  out.max = FLOCK.max + (L.max - FLOCK.max) * a;
  out.past = FLOCK.past + (L.past - FLOCK.past) * a;
  return out;
}

/** The loose pack settings at `amount` (0: `LOOSE` exactly; 1: `FLOCK.loose`), written into `out`. */
export function flockLoose(amount: number, out: typeof LOOSE): typeof LOOSE {
  const a = Math.min(1, Math.max(0, amount));
  const b = FLOCK.loose as typeof LOOSE;
  for (const k of Object.keys(LOOSE) as (keyof typeof LOOSE)[]) out[k] = LOOSE[k] + (b[k] - LOOSE[k]) * a;
  return out;
}

/**
 * The room a pack's rider has across, metres either side of its lane's centre: the half lane, less half the
 * machine's width and the lane's own wander, so a rider never leaves its lane.
 */
export function packRoom(laneWidth: number, size: number, laneDrift: number): number {
  return Math.max(0.25, laneWidth / 2 - 0.38 * Math.max(1, size / 0.9) - laneDrift);
}

/** One rider's own fall back size and catch-up timing (multipliers, 1 the shared), at `amount` 0..1. */
export function flockTraits(id: number, amount: number, out: { size: number; timing: number }): { size: number; timing: number } {
  const a = Math.min(1, Math.max(0, amount));
  out.size = 1 + FLOCK.size * a * (2 * riderHash(id, 31) - 1);
  out.timing = 1 + FLOCK.timing * a * (2 * riderHash(id, 32) - 1);
  return out;
}

/** the longest step the spring takes at once, seconds */
const SUB = 0.004;

/**
 * One rider's fall back along the road in a lane change, metres behind its place (`z`, growing backwards).
 * Not the forward speed: the fall back is in the rider's own time and the lane's width, so it reads the same
 * however fast the road goes by.
 */
export class FlockDrop {
  z = 0;
  v = 0;

  /**
   * @param across how fast the rider moves across, metres a second
   * @param laneSpeed the rules' lane-change speed, metres a second (a lane in `laneChangeTime`)
   * @param amount 0..1 (`look.flock`, times the rider's own size)
   * @param timing the rider's own catch-up timing (1 the shared)
   * @param cap the most it may be behind now, metres (`flockCap`): past it, drawn in quickly
   * @param slow how many times as slowly it catches up (a long pack's back riders, `flockLong`; 1 as usual):
   *   pulled back as much harder, so it falls back as deep before catching up
   * @param max the most it is drawn behind (`drawn`)
   */
  step(dt: number, across: number, laneSpeed: number, amount: number, timing: number, cap: number, slow = 1, max = FLOCK.max): number {
    if (dt <= 0) return this.drawn(max);
    const u = laneSpeed > 0 ? Math.abs(across) / laneSpeed : 0;
    const target = amount > 0 ? amount * slow * FLOCK.fall * u : 0;
    const w = (FLOCK.omega * timing) / Math.max(1, slow);
    const n = Math.max(1, Math.ceil(dt / SUB));
    const h = dt / n;
    for (let i = 0; i < n; i++) {
      this.v += (w * w * (target - this.z) - 2 * w * this.v) * h;
      this.z += this.v * h;
    }
    // Never in front of its place.
    if (this.z < 0) {
      this.z = 0;
      if (this.v < 0) this.v = 0;
    }
    // Near danger, drawn in to the tightened cap over a few frames, never a snap.
    if (this.z > cap) {
      const was = this.z;
      this.z = cap + (this.z - cap) * Math.exp(-dt * 18);
      this.v = Math.min(this.v, (this.z - was) / dt);
    }
    return this.drawn(max);
  }

  /** Metres behind its place as drawn: a run of lanes adds up, softly kept within `max` (`FLOCK.max`; more at the back of a long pack). */
  drawn(max = FLOCK.max): number {
    return softRoom(this.z, max);
  }

  reset(): void {
    this.z = this.v = 0;
  }
}

/** The most a rider may be drawn behind its place by the fall back: `FLOCK.max`, down to `FLOCK.tight` in full danger. */
export function flockCap(danger: number, tighten: number, max = FLOCK.max): number {
  const k = Math.min(1, Math.max(0, danger * tighten));
  return max + (FLOCK.tight - max) * k;
}

/**
 * The ripple (Ed, 2026-12-09: "The bikes all start leaning in sync too much; there should be a clear ripple from
 * front to back, even at high speeds"): in a pack each rider follows the path its front took (the convoy,
 * src/render/convoy.ts), and looked up by distance alone that delay collapses at speed (16 m back is half a
 * second at 30 m/s, 0.07 s at 240 m/s). On top of it each rider waits `perMetre` seconds for every metre its
 * place is behind the front, up to `max`, the same at any speed: its set-off across, its lean and its nose all
 * come that much later, a wave from the front to the back.
 */
export const RIPPLE = { perMetre: 0.09, max: 1.2 };

/** How much later than the convoy alone a rider whose place is `placeZ` metres behind its front sets off and leans, seconds (`amount` 0..1). */
export function rippleDelay(placeZ: number, amount: number): number {
  const a = Math.min(1, Math.max(0, amount));
  return a * Math.min(RIPPLE.max, RIPPLE.perMetre * Math.max(0, placeZ));
}
