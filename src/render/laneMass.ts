/**
 * Lane changes with mass (drawing only; Ed, 2026-12-06). The rules move the formation a lane in
 * `laneChangeTime` (0.18 s) at a steady rate and judge hits on that; that timing and the hit-boxes
 * are untouched. On top of the lane peel (src/render/peel.ts) the bikes are drawn as heavy things:
 *
 * - **the sweep**: the line the bikes chase speeds up and slows down instead of starting and stopping
 *   dead, and carries its speed through a run of lane changes (presses up to about a quarter second
 *   apart), so three lanes in a row are one continuous sweep, not stop-start-stop. It never goes
 *   faster than the rules' line and stays within about a quarter of a lane of it (`look.laneSweep`).
 * - **overshoot and settle**: each bike hangs off where the peel puts it on a damped spring, so it
 *   holds back a little as it sets off and runs a few centimetres past its new lane's centre before
 *   springing back, settled in about 0.3 s. It is never more than `MASS.overshoot.limit` of a lane
 *   (24 cm) off, no further than a bike already wanders within its lane, so a bike never looks as if
 *   it is in a lane it is not (`look.laneOvershoot`).
 * - **a springier lean**: a tiny counter-steer flick away as it sets off, a deeper lean into the
 *   move, a lean back past upright as it brakes into the new lane, and a small wobble as it settles
 *   (`look.laneLean`).
 * - **the real shape** (Ed, 2026-12-08, question 529): the lean from the sideways acceleration rather
 *   than the speed, an S through the change, and the nose turned along the path (`look.laneLeanModel`,
 *   `MASS.real`).
 * - **the swing past the centre** (Ed, 2026-12-08, question 531): the line carries its momentum about 70 cm
 *   past the new lane's centre and curves back to it once, slowly, in place of the glide's brake-and-creep
 *   ending (`look.laneSwing`, `MASS.swing`).
 * - **the rider lags the bike**: the shoulders follow the bike's roll a beat late, the head a beat
 *   after them, and both catch up and run slightly past (`look.riderLag`).
 *
 * These are the pure parts; `src/render/view.ts` calls them from the slots' update.
 */

/**
 * The lane width the metre values here were tuned on (2.4 m). The lanes are 3.0 m now (Ed, 2026-12-06),
 * and every move is kept the same in lanes: the View turns metres into lanes against this (the sweep's
 * m/s², the lean's m/s), so a lane change looks the same, lane for lane, at any lane width.
 */
export const MASS_LANE = 2.4;

/**
 * The most a bike leans in a lane change, radians: 16° (Ed, 2026-12-09: "The bike lean can be dampened a bit"; it was
 * 20° from question 530, 2026-12-08, and 0.6, about 34°, before that).
 */
export const LEAN_CAP = (16 * Math.PI) / 180;

export const MASS = {
  /** the overshoot: how stiff the spring a bike hangs from (rad/s), its damping, how strongly it swings, and its limit in lanes */
  overshoot: { omega: 17, zeta: 0.6, gain: 0.35, limit: 0.1 },
  /**
   * the sweep: how hard the drawn line may speed up, and slow down, m/s² (0.07 s from rest to a lane
   * change's speed, 0.19 s to stop from it: it brakes gently, so a press soon after finds it still moving)
   */
  sweep: { accel: 180, brake: 70 },
  /**
   * The glide into the lane (Ed, 2026-12-08: "the bikes can take longer to centre in the lane"): the
   * sweep crosses most of the way as fast as the rules' line, then eases the last `reach` of a lane into
   * the lane's centre, no faster than the distance left over `tail` seconds (about `tail` × 3 to
   * settle), with a `crawl` (lanes per second) so it arrives. Before the glide it brakes at up to
   * `brake` m/s² (firmer than the sweep's own), so the glide begins close behind the rules' line.
   * With it, a heavier settle: the overshoot's swing cut to `overshoot` of today's and damped to `zeta`,
   * and the lean-out as it brakes into the lane read from `leanOut` of the braking. Off in a calm change, whose own ease is already slow.
   */
  glide: { tail: 0.22, reach: 0.25, brake: 140, crawl: 0.03, overshoot: 0.45, zeta: 0.8, leanOut: 0.5 },
  /**
   * The swing past the centre (Ed, 2026-12-08, question 531: "they can swing past and curve back to the
   * middle"; `look.laneSwing`, metres): in place of the glide's brake-and-creep ending, the line the bikes
   * chase carries its momentum through the new lane's centre and curves back to it in one arc. It brakes
   * (at the glide's `brake`) only down to the speed that carries it `look.laneSwing` past, crosses the centre
   * at that speed, and from there hangs from the centre on a critically damped spring of stiffness `omega`
   * (rad/s): out to the peak in 1/`omega` seconds, then back in, slowly, without crossing again (settled to
   * a couple of centimetres in about 1 s). A calm drift swings `calm` as far. The line swings `line` of
   * `look.laneSwing`: the bikes chasing it on their own springs carry on the last few centimetres, so the
   * bikes as drawn swing the full `look.laneSwing`.
   */
  swing: { omega: 6.5, calm: 0.4, line: 0.85 },
  /**
   * the lean: radians per m/s of sideways speed and the most it leans (as before), how stiff and
   * damped its spring is, and the counter-steer flick (rad/s, kicked away from the move as a bike
   * sets off after at least `rest` seconds still; it counts as moving above `moving` m/s)
   */
  lean: { perSpeed: 0.022, max: LEAN_CAP, omega: 15, zeta: 0.4, flick: 1.6, rest: 0.1, moving: 1.5, still: 0.5 },
  /**
   * The real shape (Ed, 2026-12-08, question 529: "Real shape, same timing"; `look.laneLeanModel`): the
   * lean set by the drawn bike's sideways ACCELERATION, as a real motorbike's is (tan θ = a / g), not its
   * speed. `rate` (1/s) is how quickly the acceleration is read from the speed (a filtered derivative),
   * `perAccel` radians per m/s² (about 1/g: a gentle move leans as a real bike would), `max` the most it
   * leans; `omega`, `zeta` its spring (stiffer than the speed lean's: the lean has to lead the move, not
   * trail it). The nose turns along the path: `yawMax` the most it turns (radians), `yawRate` (1/s) how
   * quickly it eases there. Physics magnitudes are impossible in a 0.18 s change (55 g, 89°): the shape
   * is real, the magnitudes capped. A calm change (src/render/calmLane.ts) is gentle enough to lean
   * nearer the real amount for its acceleration (`calmPerAccel`, about 0.8/g), on a softer spring.
   */
  real: { rate: 45, perAccel: 0.0065, max: LEAN_CAP, omega: 24, zeta: 0.75, flick: 6, calmPerAccel: 0.08, calmOmega: 22, calmZeta: 0.9, yawMax: 0.24, yawRate: 18 },
  /**
   * The drop back (Ed, 2026-12-08: "If really fast change a bike could fall backwards and catch up"): a
   * bike moving across at v m/s while riding on at f m/s spends its speed along a longer, angled path,
   * so it falls behind its place by sqrt(f² + v²) − f each second, and catches up again over about
   * `catchUp` seconds; never more than `max` metres behind. That alone is 0.37 m in a quick change at
   * 28 m/s, hard to see from the camera, so it is drawn `gain` times as far (the shape real, the size
   * made to read, as with the lean): about 0.9 m in a quick change, 1.9 m at the end of a run of three,
   * 0.2 m in a calm drift; at speed the same move costs far less.
   */
  drop: { gain: 2.5, catchUp: 0.3, max: 2 },
  /** the rider: how stiff and damped the shoulders follow the bike's roll, and the head the shoulders */
  rider: { torsoOmega: 13, torsoZeta: 0.55, headOmega: 11, headZeta: 0.5 },
};

/** the longest step the springs take at once, seconds: small, so the stiff ones stay steady however long the frame */
const SUB = 0.004;

export interface Spring { x: number; v: number }

/** The sweep's state: a spring, and the goal it has swung past and is curving back to (`MASS.swing`), if any. */
export interface Sweep extends Spring { past?: number }

/**
 * Move `s` towards `target` (itself moving at `targetV`) on a damped spring of stiffness `omega`
 * (rad/s) and damping ratio `zeta` (1 critical, below 1 runs past and springs back), over `dt`.
 */
export function springTo(s: Spring, target: number, targetV: number, omega: number, zeta: number, dt: number): void {
  if (dt <= 0) return;
  const n = Math.max(1, Math.ceil(dt / SUB));
  const h = dt / n;
  const k = omega * omega;
  const c = 2 * zeta * omega;
  for (let i = 0; i < n; i++) {
    s.v += (k * (target - s.x) + c * (targetV - s.v)) * h;
    s.x += s.v * h;
  }
}

/** `x`, smoothly kept within ±`limit`: unchanged when small, never past the limit. */
export function softLimit(x: number, limit: number): number {
  if (limit <= 0) return 0;
  return limit * Math.tanh(x / limit);
}

/**
 * The sweep: move `s` towards `goal` no faster than `vmax`, speeding up by at most `accel` and
 * slowing by at most `brake` m/s², braking in time to stop exactly on it. When the goal moves on
 * before it arrives (another press), it simply speeds up again: one continuous sweep. `swing` (lanes)
 * carries it that far past the goal and back on a critically damped spring of stiffness `omega`
 * (`MASS.swing`; a rider's own, src/render/riderVariety.ts, may be softer or stiffer).
 */
export function sweepStep(s: Sweep, goal: number, vmax: number, accel: number, brake: number, dt: number, tail = 0, tailBrake = brake, swing = 0, omega = MASS.swing.omega): void {
  if (dt <= 0) return;
  const n = Math.max(1, Math.ceil(dt / SUB));
  const h = dt / n;
  const G = MASS.glide;
  const swinging = swing > 0;
  const gliding = tail > 0 && !swinging;
  const stop = gliding || swinging ? Math.max(brake, tailBrake) : brake;
  const w = omega;
  // The speed through the centre that carries it `swing` past on the spring (its peak is v / (ω e)).
  const through = swing * Math.E * w;
  for (let i = 0; i < n; i++) {
    const d = goal - s.x;
    if (d === 0 && s.v === 0) {
      s.past = undefined;
      return;
    }
    const ad = Math.abs(d);
    if (swinging && s.past === goal) {
      // Past the centre: hanging from it on a critically damped spring, out to the peak and back in once.
      s.v += (w * w * d - 2 * w * s.v) * h;
      s.x += s.v * h;
      if (Math.abs(goal - s.x) < 1e-4 && Math.abs(s.v) < 2e-3) {
        s.x = goal;
        s.v = 0;
        s.past = undefined;
        return;
      }
      continue;
    }
    // (A new press while it swings: the goal has moved on, and it chases that as before.)
    s.past = undefined;
    if (swinging) {
      // Braking only down to the speed that carries it the swing past the centre.
      const speed = Math.min(vmax, Math.sqrt(through * through + 2 * stop * 0.9 * ad));
      const want = Math.sign(d) * speed;
      const dv = want - s.v;
      const lim = (s.v === 0 || Math.sign(dv) === Math.sign(s.v) ? accel : stop) * h;
      s.v += Math.max(-lim, Math.min(lim, dv));
      s.x += s.v * h;
      // Through the centre: from here the swing.
      if ((goal - s.x) * d <= 0) s.past = goal;
      continue;
    }
    // Planned on a little less than the brakes can do, so they always keep up.
    let speed: number;
    if (!gliding) speed = Math.min(vmax, Math.sqrt(2 * brake * 0.9 * ad));
    else if (ad <= G.reach) {
      // The glide: the last of the way it eases into the lane's centre, no faster than the distance left
      // over `tail`, plus a crawl so it arrives rather than creeping for ever.
      speed = Math.min(vmax, ad / tail + G.crawl);
    } else {
      // Before it: braking (firmly, `tailBrake`) down to the glide's speed by the time it is `reach` from the centre.
      speed = Math.min(vmax, Math.sqrt(2 * stop * 0.9 * (ad - G.reach)) + G.reach / tail + G.crawl);
    }
    const want = Math.sign(d) * speed;
    const dv = want - s.v;
    const lim = (s.v === 0 || Math.sign(dv) === Math.sign(s.v) ? accel : stop) * h;
    s.v += Math.max(-lim, Math.min(lim, dv));
    s.x += s.v * h;
    // Arrived: stop on the goal.
    if ((goal - s.x) * d <= 0) {
      s.x = goal;
      s.v = 0;
    }
  }
}

/** One bike's mass in a lane change: the overshoot and settle, and its lean. */
export class LaneBody {
  /** where the bike's body is relative to where the peel has it (metres), and its own sideways speed (m/s) */
  private rel = 0;
  private bv = 0;
  /** the offset drawn now, metres */
  offset = 0;
  /** the lean as it was (eased towards the speed), the springier lean, and how long it has been still */
  private plain = 0;
  private lean: Spring = { x: 0, v: 0 };
  private still = 1;
  /** the real shape: the speed as filtered to read the acceleration from, the lean eased and sprung towards it, and the nose's turn */
  private vf = 0;
  private rStill = 1;
  private aPlain = 0;
  private aLean: Spring = { x: 0, v: 0 };
  /** the nose's turn along the drawn path (radians, as `rotation.y`) */
  yaw = 0;
  /** how far behind its place along the road it has fallen in a fast change (metres, positive behind) */
  drop = 0;

  /**
   * The bike, as placed by the peel, moved `dp` metres across this frame (closing ranks and other
   * jumps are not moves and are left out). It hangs from that place on a damped spring: returns
   * how far from it it is drawn (metres), `gain` (0..1) times the spring's swing, within ±`limit`.
   */
  step(dt: number, dp: number, gain: number, limit: number, laneWidth = MASS_LANE, zeta = MASS.overshoot.zeta): number {
    if (dt <= 0) return this.offset;
    const { omega } = MASS.overshoot;
    const n = Math.max(1, Math.ceil(dt / SUB));
    const h = dt / n;
    const pv = dp / dt;
    const k = omega * omega;
    const c = 2 * zeta * omega;
    for (let i = 0; i < n; i++) {
      this.bv += (-k * this.rel + c * (pv - this.bv)) * h;
      this.rel += this.bv * h - dp / n;
    }
    // However violent the move, the body never winds up far: it is only a sway.
    const wind = (4 * MASS.overshoot.limit * laneWidth) / MASS.overshoot.gain;
    if (Math.abs(this.rel) > wind) this.rel = Math.sign(this.rel) * wind;
    this.offset = gain > 0 ? softLimit(gain * MASS.overshoot.gain * this.rel, limit) : 0;
    return this.offset;
  }

  /**
   * The lean (radians, about the direction of travel, as `rotation.z`) for a bike moving across at
   * `v` m/s. `amount` 0 is the lean as it was: easing towards `perSpeed` times the speed; 1 is the
   * springier lean, flick and all. `flick` scales the counter-steer flick and `omega`, `zeta` set the
   * lean's spring (a calm lane change, src/render/calmLane.ts, passes a smaller flick and a softer,
   * critically damped spring; the defaults are today's).
   *
   * `model` (0..1, `look.laneLeanModel`) blends in the real shape: 0 is exactly the lean above, 1 the
   * lean from the sideways acceleration (`MASS.real`): the counter-steer flick away, then deep into the
   * move as it sets off, through upright at the middle of the move (its fastest), out the other way as
   * it brakes into the new lane, and upright again once there: an S. `calm` (0..1) is how calm the
   * change is: a calm drift leans nearer the real amount for its gentle acceleration. `out` scales the
   * lean-out as it brakes into the lane (the glide's `leanOut`; 1 as before).
   */
  /**
   * The plain lean `leanStep` keeps: into the sideways speed alone, eased, with no flick, spring or swing back. The
   * figures of light lean this way (Ed, 2026-12-09: "light riders should lean in the way they're travelling, but not
   * lean back when slowing down; they don't have mass like motorbikes do").
   */
  get plainLean(): number {
    return this.plain;
  }

  leanStep(dt: number, v: number, amount: number, flick = 1, omega = MASS.lean.omega, zeta = MASS.lean.zeta, model = 0, calm = 0, out = 1): number {
    const L = MASS.lean;
    const target = Math.min(L.max, Math.max(-L.max, -v * L.perSpeed));
    this.plain += (target - this.plain) * Math.min(1, dt * 14);
    let kick = 0;
    if (Math.abs(v) < L.still) this.still += dt;
    else if (Math.abs(v) > L.moving) {
      // Setting off after a moment still: a tiny counter-steer flick away from the move first.
      if (this.still >= L.rest) kick = Math.sign(v) * L.flick * flick;
      this.still = 0;
    }
    this.lean.v += kick;
    springTo(this.lean, target, 0, omega, zeta, dt);
    const was = amount <= 0 ? this.plain : this.plain + amount * (this.lean.x - this.plain);
    if (model <= 0 || dt <= 0) {
      if (dt > 0) this.realStep(dt, v, flick, calm, 1, out);
      return was;
    }
    const now = this.realStep(dt, v, flick, calm, amount, out);
    return was + Math.min(1, model) * (now - was);
  }

  /** The real shape's lean (see `leanStep`), kept up to date whether it is drawn or not, so the knob blends smoothly. */
  private realStep(dt: number, v: number, flick: number, calm: number, amount = 1, out = 1): number {
    const R = MASS.real;
    const c = Math.max(0, Math.min(1, calm));
    // The acceleration, read from the speed through a short filter (exact for a steady acceleration).
    let a = (v - this.vf) * R.rate;
    // Braking into the lane (the acceleration against the motion) leans `out` as far: a weighty bike's lean-out.
    if (a * this.vf < 0) a *= out;
    this.vf += (v - this.vf) * Math.min(1, dt * R.rate);
    // Leaning into the acceleration, as tan θ = a / g would, within the cap.
    const per = R.perAccel + (R.calmPerAccel - R.perAccel) * c;
    const target = -R.max * Math.tanh((a * per) / R.max);
    this.aPlain += (target - this.aPlain) * Math.min(1, dt * 14);
    // Its spring, softer in a calm change.
    // The counter-steer: the very first frame it moves after a moment still, a flick away from the move.
    if (Math.abs(v) < MASS.lean.still) this.rStill += dt;
    else {
      if (this.rStill >= MASS.lean.rest) this.aLean.v += Math.sign(v) * R.flick * flick;
      this.rStill = 0;
    }
    springTo(this.aLean, target, 0, R.omega + (R.calmOmega - R.omega) * c, R.zeta + (R.calmZeta - R.zeta) * c, dt);
    const x = amount <= 0 ? this.aPlain : this.aPlain + amount * (this.aLean.x - this.aPlain);
    return Math.max(-R.max, Math.min(R.max, x));
  }

  /**
   * The nose's turn into the drawn path (radians, as `rotation.y`; Ed, question 529): the heading of a
   * bike moving across at `v` m/s while riding on at `forward` m/s, atan(v / forward), within ±`yawMax`
   * and eased, `amount` (0..1) of it. Visible at 28 m/s; small at speed, where the same move is a
   * shallower line.
   */
  yawStep(dt: number, v: number, forward: number, amount: number): number {
    const R = MASS.real;
    const heading = amount > 0 ? -amount * softLimit(Math.atan2(v, Math.max(1, forward)), R.yawMax) : 0;
    this.yaw += (heading - this.yaw) * Math.min(1, dt * R.yawRate);
    return this.yaw;
  }

  /**
   * The drop back (`MASS.drop`): moving across at `v` m/s while riding on at `forward` m/s, the bike falls
   * behind its place by the speed its longer path costs, then catches up. `amount` 0..1 (0: none).
   * Returns metres behind its place.
   */
  dropStep(dt: number, v: number, forward: number, amount: number): number {
    if (dt <= 0) return this.drop;
    const D = MASS.drop;
    const f = Math.max(1, forward);
    const loss = amount > 0 ? amount * D.gain * (Math.hypot(f, v) - f) : 0;
    // Exact for this step: fall behind at `loss`, catch up with time constant `catchUp`.
    const k = Math.exp(-dt / D.catchUp);
    this.drop = Math.min(D.max, this.drop * k + loss * D.catchUp * (1 - k));
    return this.drop;
  }

  /** Back to rest, upright, where the peel has it. */
  reset(): void {
    this.rel = this.bv = this.offset = this.plain = 0;
    this.lean.x = this.lean.v = 0;
    this.still = 1;
    this.vf = this.aPlain = this.yaw = this.drop = 0;
    this.rStill = 1;
    this.aLean.x = this.aLean.v = 0;
  }
}

/** A rider's body following their bike's roll: the shoulders a beat late, the head a beat after them. */
export class RiderBody {
  private t: Spring = { x: 0, v: 0 };
  private h: Spring = { x: 0, v: 0 };
  private fresh = true;
  /** the shoulders' roll and the head's, relative to the bike and to the shoulders (radians, as `rotation.z`) */
  torso = 0;
  head = 0;

  step(dt: number, roll: number, amount: number): void {
    if (this.fresh) {
      this.t.x = this.h.x = roll;
      this.fresh = false;
    }
    const R = MASS.rider;
    springTo(this.t, roll, 0, R.torsoOmega, R.torsoZeta, dt);
    springTo(this.h, this.t.x, 0, R.headOmega, R.headZeta, dt);
    this.torso = amount > 0 ? amount * (this.t.x - roll) : 0;
    this.head = amount > 0 ? amount * (this.h.x - this.t.x) : 0;
  }

  reset(): void {
    this.fresh = true;
    this.t.v = this.h.v = 0;
    this.torso = this.head = 0;
  }
}
