/**
 * The collection (Ed, 2026-12-09: "the basic idea of the puzzle should be around the order that you collect some
 * polygons. I think we can show the order of what you've collected by making the arches into your collection, front to
 * back, slowly spinning", then "start with no arch at all, and add one each time you go through a shape row (hyperspace
 * jump)", then "no, these appear over the zeros, like the arches do currently", then "each arch becomes a series of all
 * shapes that you have collected so far during this stint in hyperspace (the collection resets if you go back to the
 * city)"): the shapes of the ring rows the bikes have ridden through in this stretch of hyperspace, in order. rings.ts
 * draws the whole of it at each zero, where the zero's gate stands: a short series of shapes front to back, the first
 * collected nearest. Drawing only: the rules never see it, and a seeded run is unchanged.
 *
 * - Empty on entering hyperspace (no series at any zero); a shape is appended each time the bikes go through a shape
 *   row's last ring (its +1), growing in at the back of every series in view.
 * - Only the last ARCH_MAX are shown (a cap on what is drawn): one more pushes the oldest out, and it fades where it
 *   stood while the rest move up. `total` counts them all.
 * - Cleared (every shape fading) when hyperspace ends. A wipeout in hyperspace ends it where the bikes crashed (sim.ts
 *   wipeOut), so a wipeout clears it too.
 * - Each shape's slot (0 the nearest, the first collected) is eased, so the series closes up smoothly when one goes.
 */

/** most shapes shown in a series: the last ARCH_MAX collected */
export const ARCH_MAX = 8;
/** seconds an arch takes to grow in at the back of the line, and to fade out when it leaves */
export const ARCH_GROW = 0.6;
export const ARCH_FADE = 0.6;
/** how fast an arch moves up to its new slot when one in front of it has gone (per second, exponential) */
const ARCH_CLOSE = 3;

export interface Arch {
  /** the row's shape: its number of sides (0 a circle), rings.ts rowSides */
  sides: number;
  /** when it was collected (the collection's own clock, seconds) */
  at: number;
  /** its place in the line as drawn, eased towards its slot among the arches still kept (0 the nearest) */
  slot: number;
  /** when it began to leave (dropped off the front, or hyperspace ended), or -1 while kept */
  gone: number;
}

export class Collection {
  /** every arch drawn: those kept, in order collected, and those still fading out */
  readonly arches: Arch[] = [];
  /** how many shapes were collected in this stretch of hyperspace, those dropped off the front too */
  total = 0;
  private time = 0;

  /** the shapes kept, oldest first (what the puzzle will read) */
  get shapes(): number[] {
    return this.arches.filter((a) => a.gone < 0).map((a) => a.sides);
  }

  /** The bikes went through a shape row's last ring: its shape joins the back of the line. */
  add(sides: number): void {
    const kept = this.arches.filter((a) => a.gone < 0);
    if (kept.length >= ARCH_MAX) kept[0].gone = this.time;
    // at the back of the line (behind the last when one is dropping off the front, moving up with the rest)
    const slot = kept.length;
    this.total++;
    this.arches.push({ sides, at: this.time, slot, gone: -1 });
  }

  /** Hyperspace ended: every arch fades. */
  clear(): void {
    this.total = 0;
    for (const a of this.arches) if (a.gone < 0) a.gone = this.time;
  }

  /** Advance the clock: the arches still kept close up, and those faded out are forgotten. */
  step(dt: number): void {
    this.time += dt;
    let i = 0;
    for (const a of this.arches) {
      if (a.gone >= 0) continue;
      a.slot = i + (a.slot - i) * Math.exp(-ARCH_CLOSE * dt);
      i++;
    }
    for (let k = this.arches.length - 1; k >= 0; k--) {
      const a = this.arches[k];
      if (a.gone >= 0 && this.time - a.gone >= ARCH_FADE) this.arches.splice(k, 1);
    }
  }

  /** How much of an arch is drawn (0 to 1): its grow-in, and its fade as it leaves. */
  shown(a: Arch): number {
    const grow = Math.min(1, (this.time - a.at) / ARCH_GROW);
    const fade = a.gone < 0 ? 1 : Math.max(0, 1 - (this.time - a.gone) / ARCH_FADE);
    const g = grow * grow * (3 - 2 * grow);
    return g * fade * fade;
  }

  /** how far into its grow-in an arch is (0 to 1), for its size */
  grown(a: Arch): number {
    const t = Math.min(1, (this.time - a.at) / ARCH_GROW);
    return 1 - (1 - t) * (1 - t) * (1 - t);
  }

  /** the collection's clock (seconds), for the arches' spin */
  get now(): number {
    return this.time;
  }
}
