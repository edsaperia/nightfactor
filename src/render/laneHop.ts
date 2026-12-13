/**
 * The riders of light hop across lanes in hyperspace (drawing only; Ed, 2026-12-13: "instead of moving like motorbikes,
 * they move like beings of pure energy with no momentum. They still float around in their groups within a lane, they
 * just move across lanes differently"). The rules are untouched: the formation slides a lane in `laneChangeTime` and
 * every hit is judged on that line. The moment the rules set off for the next lane, the lane's riders hop to it in
 * `hopTime` seconds and wait there for the rules; a run of lanes is a hop for each. So they are drawn ahead of the
 * rules' line, by about half a lane at most (0.65 of one at 0.08 s a hop).
 */
export interface Hop {
  /** the lane it left and the lane it makes for */
  from: number;
  to: number;
  /** how far through the hop, 0 to 1 */
  t: number;
}

/** A hop at rest where the riders are drawn now (lanes): the first step carries them to their lane from there. */
export function hopFrom(drawn: number): Hop {
  return { from: drawn, to: drawn, t: 1 };
}

/** Where the hop has its riders now (lanes): quick away, easing in. */
export function hopAt(h: Hop): number {
  return h.from + (h.to - h.from) * (1 - (1 - h.t) * (1 - h.t));
}

/**
 * Step a lane's hop: `real` is where the rules have its bike, `target` where they are taking it (lanes), `jumped` the
 * rules' line itself having jumped (closing ranks), which is no move across. True when a new hop began.
 */
export function hopStep(h: Hop, real: number, target: number, dt: number, hopTime: number, jumped = false): boolean {
  // the lane it makes for: the next one on the way, or where the rules have it once they are there
  const dir = Math.sign(target - real);
  const next = dir > 0 ? Math.min(target, Math.floor(real + 1e-6) + 1) : dir < 0 ? Math.max(target, Math.ceil(real - 1e-6) - 1) : target;
  let began = false;
  if (jumped || Math.abs(real - h.to) > 1.5) {
    h.from = h.to = next;
    h.t = 1;
  } else if (next !== h.to) {
    h.from = hopAt(h);
    h.to = next;
    // (a hair's breadth is no hop: riders coming into hyperspace all but in their lane)
    began = Math.abs(h.from - next) > 0.05;
    h.t = began ? 0 : 1;
  }
  h.t = Math.min(1, h.t + dt / Math.max(0.01, hopTime));
  return began;
}
