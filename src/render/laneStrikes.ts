/**
 * When the lightning strikes in a lane (Ed, 2026-12-23: "just strikes the same spots on loop so you see it up ahead"; "by design; the
 * lightning strikes as you go through the spot"). A spot is shut the whole time, by the rules; here is only what is seen of it: it is
 * struck again and again, every third beat, counted back from the moment you ride through it, so the last strike falls just then.
 * The rules have each reached on a beat (hyperspaceTrees.ts), so all strikes fall on the beat, and those next to each other in turn.
 * Pure: no randomness but by the spot's own number.
 *
 * **For photosensitive players, always**: what a strike lights beside its own thin line (the cloud over it, the foot on the glass) begins
 * no sooner than BIG_GAP after the last such light, whichever spot's or distant stroke's it was, or together with it; a strike that
 * would is drawn without it. Its flicker is in the line alone (test/laneStrikes.test.ts).
 */

/** beats between a spot's strikes */
export const STRIKE_EVERY = 3;
/**
 * seconds: the leader comes down, the stroke lights and is gone in a moment; what stays is its after-image, `ghost` long (Ed, 2026-12-29: "it should be thinner and
 * brighter, and only stay for a moment but leave an after-image (which looks like the ghost effect of light riders crossing lanes)")
 */
export const STRIKE = { lead: 0.1, rise: 0.012, fade: 0.03, gone: 0.11, ghost: 0.6 };
/** it lights this much before you are at the spot, so that it is alight as you go through it */
export const STRIKE_EARLY = 0.03;
/** the least time between two lights larger than a line: at most two in any second */
export const BIG_GAP = 0.52;
/** ... unless they are as good as one */
const TOGETHER = 0.02;

export interface Spot { id: number; /** metres of road from the riders to it */ ahead: number; /** beside the road (besideBolts.ts), it strikes once only, this many seconds before the riders are level with it */ once?: number }
/** what is seen of a spot: its line, how far down it has come, the mark on the lane (0.5 always, to 1 as it is struck), the light on the cloud; and how many times it has been struck, for the shape of this one */
export interface Struck { line: number; /** its after-image */ ghost: number; reach: number; mark: number; glow: number; n: number }

interface State { /** which strike comes next, counted back from the last, 0 */ k: number; n: number; at: number; big: boolean; lit: number }

/** a strike's line, u seconds after it strikes */
export function strikeLine(u: number): number {
  if (u < -STRIKE.lead || u > STRIKE.gone) return 0;
  if (u < 0) return 0.22;
  return Math.max(0.22 * Math.max(0, 1 - u / 0.03), 2.8 * Math.min(1, u / STRIKE.rise) * Math.exp(-u / STRIKE.fade)) * Math.min(1, (STRIKE.gone - u) / 0.03);
}
/** ... and its after-image: there as the stroke goes, and fading out */
export function strikeGhost(u: number): number {
  if (!(u > 0) || u > STRIKE.ghost) return 0;
  return 0.6 * Math.min(1, u / 0.05) * Math.exp(-u / 0.2) * Math.min(1, (STRIKE.ghost - u) / 0.15);
}

export class LaneStrikes {
  private readonly spots = new Map<number, State>();
  /** when the larger lights began of late */
  private bigs: number[] = [];
  time = 0;
  clear(): void { this.spots.clear(); this.bigs = []; this.time = 0; }

  /** Each frame: the riders' speed, seconds a beat, the spots there are; and when, on this clock, distant strokes flash (those of late, and those to come). */
  step(dt: number, speed: number, beat: number, spots: readonly Spot[], far: readonly number[] = []): void {
    const t = (this.time += dt), every = STRIKE_EVERY * beat;
    this.bigs = this.bigs.filter((b) => b > t - 1);
    for (const s of spots) {
      // (seconds until the riders are there; standing still, never)
      const left = speed > 1 ? s.ahead / speed - STRIKE_EARLY : Infinity;
      let o = this.spots.get(s.id);
      if (!o) this.spots.set(s.id, (o = { k: left < Infinity ? Math.floor((left - STRIKE.lead) / every) : 0, n: 0, at: -Infinity, big: false, lit: -Infinity }));
      if (s.once !== undefined) { if (!o.n && s.ahead > 0 && left - s.once <= STRIKE.lead) this.strike(o, t + Math.max(0, left - s.once), far, 0); continue; }
      if (o.at > t) { if (o.k < 0 && left < Infinity) o.at = Math.max(t, t + left); continue; }
      // (ridden faster, one is let go rather than two run together)
      while (o.k > 0 && left < (o.k - 0.5) * every) o.k--;
      const due = o.k < 0 ? Infinity : left - o.k * every;
      if (due <= STRIKE.lead) this.strike(o, t + Math.max(0, due), far, 1);
      // (ridden slower, or after a fall, it does not stop)
      else if (s.ahead > 0 && t - o.at > 1.65 * every && due > 0.5 * every && o.n) this.strike(o, t + STRIKE.lead, far, 0);
    }
    if (this.spots.size > spots.length + 40) { const there = new Set(spots.map((s) => s.id)); for (const id of this.spots.keys()) if (!there.has(id)) this.spots.delete(id); }
  }
  private strike(o: State, at: number, far: readonly number[], down: number): void {
    o.at = at;
    o.n++;
    o.k -= down;
    const apart = (b: number) => Math.abs(b - at) >= BIG_GAP || Math.abs(b - at) <= TOGETHER;
    o.big = this.bigs.every(apart) && far.every(apart);
    if (o.big) { o.lit = at; if (!this.bigs.some((b) => Math.abs(b - at) <= TOGETHER)) this.bigs.push(at); }
  }

  /** What is seen of a spot now. */
  read(id: number, out: Struck): Struck {
    const o = this.spots.get(id), u = o ? this.time - o.at : Infinity;
    out.n = o?.n ?? 0;
    out.line = o && o.n ? strikeLine(u) : 0;
    out.ghost = o && o.n ? strikeGhost(u) : 0;
    out.reach = Math.max(0, Math.min(1, (u + STRIKE.lead) / STRIKE.lead));
    // (the light it leaves on the lane and in the cloud: one rise, and dimming until the next)
    const v = o ? this.time - o.lit : Infinity, rise = v < 0 ? 0 : Math.min(1, v / 0.04);
    out.mark = 0.5 + 0.5 * rise * Math.exp(-v / 0.45);
    out.glow = rise * Math.exp(-v / 0.16);
    if (!(out.mark >= 0)) out.mark = 0.5;
    if (!(out.glow >= 0)) out.glow = 0;
    return out;
  }
}
