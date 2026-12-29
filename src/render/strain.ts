/**
 * The machine straining near the end (Ed, 2026-12-29: "As you get closer to the end, top half of starfield, I want things to shake more and more as if the vehicle
 * you're in is breaking apart. We need to keep the road legible"; question 763, "1; but scoring an arch is a jolt since you're accelerating!"). What shakes is the
 * vehicle: the riders with their trails, the dial, and the edges of the glass, which cracks from its corners. The camera, the road and all that stands on it hold still.
 * It comes in waves with a lull between, longer and harder the higher the number; an arch kicks the riders forward and the glass with them; and at the ending it all
 * stops at once. Drawing and sound only, by the time ridden: pure, no randomness.
 */
/** the number it begins at: half way up the starfield on the number's own (log) scale, to the ceiling */
export const strainFrom = (starfieldAt: number, ceiling: number): number => Math.sqrt(starfieldAt * ceiling);
/** 0 below `from`, 1 at the ceiling */
export const strainOf = (score: number, from: number, ceiling: number): number => Math.max(0, Math.min(1, Math.log(Math.max(1, score) / from) / Math.log(ceiling / from)));

export const STRAIN = {
  /** seconds from one wave to the next, and the share of it that shakes: as it begins, and at the ceiling */
  every: [10, 6.5], share: [0.4, 0.75],
  /** how hard a wave is as it begins and at the ceiling; and what is left in the lulls, at the ceiling */
  hard: [0.3, 1], lull: 0.12,
  /** the riders, at the hardest: metres across and up, and radians of lean */
  across: 0.13, up: 0.07, lean: 0.09,
  /** the dial: CSS pixels, and degrees */
  dial: 5, turn: 1.6,
  /** an arch's jolt: metres forward, and the seconds it takes to die away */
  surge: 1.5, dies: 0.45,
  /** slivers of light torn off the riders a second, at the hardest */
  slivers: 16,
};
/** turned down for those who ask their device for less motion */
export const CALMER = 0.25;

const ease = (x: number): number => { const u = Math.max(0, Math.min(1, x)); return u * u * (3 - 2 * u); };
const between = (r: readonly number[], k: number): number => r[0] + (r[1] - r[0]) * k;
/** a rattle, -1 to 1: three notes that never fall together, the quickest well under half the frames of a slow screen */
export const rattle = (t: number, phase: number): number => 0.5 * Math.sin(t * 45.6 + phase) + 0.32 * Math.sin(t * 71.3 + phase * 2.3) + 0.18 * Math.sin(t * 93.7 + phase * 3.1);

export class Strain {
  /** how far up it is, 0 to 1; how hard it shakes now, a wave's worth and an arch's on top; and the arch's jolt alone, 1 dying away */
  far = 0;
  now = 0;
  kick = 0;
  private t = 0;
  private wave = 0;
  private owed = 0;
  clear(): void { this.far = this.now = this.kick = this.wave = this.owed = 0; }
  /** Each frame: `far` by strainOf, times how much of it is wanted; stopped dead by the ending. */
  step(dt: number, far: number, stopped = false): void {
    if (stopped || far <= 0) { this.clear(); return; }
    this.t += dt;
    this.far = far;
    this.wave = (this.wave + dt / between(STRAIN.every, far)) % 1;
    const share = between(STRAIN.share, far), u = this.wave / share;
    // (in over a third of the wave, out over the last fifth)
    const wave = u < 1 ? ease(u / 0.35) * ease((1 - u) / 0.2) : 0;
    this.kick = Math.max(0, this.kick - dt / STRAIN.dies);
    // (it comes in from nothing over the first tenth of the way, not all at once at a number)
    this.now = Math.min(1.3, (Math.max(wave * between(STRAIN.hard, far), STRAIN.lull * far)) * ease(far / 0.1) + 0.6 * this.kick * this.kick);
  }
  /** An arch scored: the riders are faster by it. */
  jolt(): void { if (this.far > 0) this.kick = 1; }
  /** A rider's place in the shaking: metres across, up and forward, and how far it leans. Each its own. */
  rider(i: number, out: { x: number; y: number; z: number; lean: number }): typeof out {
    const p = i * 2.1, k = this.now;
    out.x = STRAIN.across * k * rattle(this.t, p);
    out.y = STRAIN.up * k * Math.abs(rattle(this.t, p + 1.3));
    out.z = -STRAIN.surge * Math.sin(Math.PI * Math.min(1, 1 - this.kick)) * this.kick;
    out.lean = STRAIN.lean * k * rattle(this.t, p + 4.4);
    return out;
  }
  /** The dial's: pixels across and down, and degrees. */
  dial(): [number, number, number] {
    const k = this.now;
    return [STRAIN.dial * k * rattle(this.t, 0.7), STRAIN.dial * 0.7 * k * rattle(this.t, 3.9) + 6 * this.kick * this.kick, STRAIN.turn * k * rattle(this.t, 5.2)];
  }
  /** How many slivers of light come off the riders this frame. */
  slivers(dt: number): number {
    this.owed += this.now > 0.2 ? STRAIN.slivers * this.now * dt : 0;
    const n = Math.floor(this.owed);
    this.owed -= n;
    return n;
  }
}
