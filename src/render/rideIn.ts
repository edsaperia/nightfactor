/**
 * The pause screen's ride-in (Ed, 2026-12-07: "the bikes drive in and stop in front of the camera"): each
 * rider comes up the road out of the dark, headlights first, brakes, and slides the back wheel out into its
 * pose with a little skid, then settles. Pure, so the tests can check it without a browser.
 *
 * Times are seconds since the ride began (the pause, or the moment the models were ready, whichever is
 * later); distances are metres behind the rider's place, along the way it rides (towards the camera).
 */

/** how far back a rider starts when the models are ready at once (metres) */
export const RIDE_FROM = 34;
/** how long the approach and stop take, the skid included, from `RIDE_FROM` (seconds) */
export const RIDE_TIME = 1.55;
/** the gap between one rider setting off and the next (seconds) */
export const RIDE_STAGGER = 0.09;
/** the settle after the stop (seconds) */
export const SETTLE_TIME = 0.7;

/** While the models are still building: the headlights' distance, creeping in from far off but never near. */
export function waitingDistance(t: number): number {
  return 46 + 34 * Math.exp(-t / 1.4);
}

/** How long a ride takes from `from` metres (a longer way in is a little longer, not proportionally). */
export function rideTime(from: number): number {
  return RIDE_TIME * Math.sqrt(Math.max(1, from) / RIDE_FROM);
}

export interface RideFrame {
  /** metres still to go to the rider's place (0 once stopped) */
  dist: number;
  /** speed (m/s), for the wheels */
  speed: number;
  /** turned this much of the way into the pose's turn (0 riding straight at the camera, 1 posed; past 1 in the skid's overshoot) */
  turn: number;
  /** leaned into the slide (radians, sign set by the caller from the turn's side) */
  roll: number;
  /** nose down under the brakes (radians, + is down), springing back */
  dive: number;
  /** the rider: 0 tucked in for speed, 1 sat up posed */
  sit: number;
  /** 0..1 how far through (1 once settled) */
  done: number;
}

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * Where a rider is `t` seconds after setting off, having started `from` metres back. The distance falls
 * with a braking curve (fast at first, easing to a stop); in the last stretch the back steps out, turning
 * the bike past its pose, and it springs back and settles.
 */
export function rideFrame(t: number, from: number): RideFrame {
  const T = rideTime(from);
  if (t <= 0) return { dist: from, speed: (from * 2.4) / T, turn: 0, roll: 0, dive: 0, sit: 0, done: 0 };
  const u = Math.min(1, t / T);
  // distance: (1 - u)^2.4, so the speed falls off steadily to nothing at the stop
  const k = 2.4;
  const dist = from * Math.pow(1 - u, k);
  const speed = ((from * k) / T) * Math.pow(1 - u, k - 1);
  // the skid: through the last 40% the back steps out, a little past the pose
  const skid = smooth(0.55, 1, u);
  const after = Math.max(0, t - T);
  const spring = Math.exp(-after * 6) * Math.cos(after * 11);
  const turn = skid * (1 + 0.28 * (u >= 1 ? spring : skid));
  const roll = 0.22 * Math.sin(Math.PI * skid) + (u >= 1 ? 0.04 * spring : 0);
  // the brakes bite as it slows: nose down, then up again past level and settling
  const dive = 0.07 * Math.sin(Math.PI * smooth(0.45, 1, u)) - (u >= 1 ? 0.025 * Math.exp(-after * 5) * Math.sin(after * 12) : 0);
  const sit = smooth(0.7, 1, u) * 0.6 + smooth(0, SETTLE_TIME, after) * 0.4;
  const done = Math.min(1, (t / (T + SETTLE_TIME)));
  return { dist, speed, turn, roll, dive, sit, done };
}
