/**
 * A gauntlet's forest (rules 31; Ed, 2026-12-15: "Gauntlet should look like a tree forest (scenery); the path splits
 * around the trees"; then "Forests should be made out of the same crystal trees, and much fewer"): through a gauntlet's
 * run of splits, the grove's own crystal trees (grove.ts) stand on both banks and in each split's wedge as its halves
 * part, so the road visibly forks round them. Scenery only: never on a road as drawn (yours, a branch, a joining road),
 * so never in a lane, and nothing to the rules.
 *
 * This only chooses where they stand: fixed spots on the floor along the gauntlet, each a tree or not by a hash (so a
 * tree never moves, and the same spot is the same tree each frame), at most a couple to a row; the grove builds and draws
 * them as it does the snake's, in the phase's tree look (`p`, as the snake's trees take it). A spot that a road comes
 * over (a split's halves swapping as you change lanes) hides its tree.
 */
import type { EncounterKind } from '../sim/encounters';
import type { Planting } from '../sim/sim';

/** metres between rows of spots, how far ahead trees are chosen (the grove plants from its plantAt, 650 m) */
const ROW = 26;
const AHEAD = 700;
/** lanes either side of the road the spots reach out to */
const REACH = 16;
/** the most trees to a row, and a tree's chance on the banks and in a wedge */
const PER_ROW = 2;
const BANK = 0.09;
const WEDGE = 0.4;
/** metres a trunk keeps from any road as drawn (its branches spread above head height) */
const KEEP = 7;
/** forest trees' ids, apart from the rules' */
const ID0 = 2_000_000_000;

const hash = (a: number, b: number, c: number) => {
  const h = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453;
  return h - Math.floor(h);
};
const smooth = (a: number, b: number, v: number) => {
  const k = Math.max(0, Math.min(1, (v - a) / (b - a)));
  return k * k * (3 - 2 * k);
};

export interface ForestScene {
  dist: number;
  /** the encounters' stretches (SimState.encSpans) */
  spans: readonly { kind: EncounterKind; d0: number; d1: number }[];
  /** the trees' look: how far the number has come (0 at hyperspace's entry, 1 at the transition, 2 at the ceiling) */
  p: number;
  /** the road's middle at D (lanes), to centre the spots on */
  middle(D: number): number;
  /** metres to the nearest road as drawn at (lane x, D) (0: on one); and whether a branch is the nearest (a wedge) */
  clearance(x: number, D: number): { room: number; wedge: boolean };
}

export class Forest {
  /** the trees chosen, by spot, kept while in reach so each is the same object (and the grove's same tree) */
  private readonly trees = new Map<number, Planting>();
  private readonly list: Planting[] = [];

  /** The forest's trees in reach, those standing clear of every road now (to plant with the rules' own, grove.ts). */
  update(p: ForestScene): readonly Planting[] {
    this.list.length = 0;
    const gauntlets = p.spans.filter((s) => s.kind === 'gauntlet');
    if (!gauntlets.length) {
      this.trees.clear();
      return this.list;
    }
    const first = Math.ceil((p.dist - 80) / ROW);
    const last = Math.floor((p.dist + AHEAD) / ROW);
    for (const id of this.trees.keys()) {
      const j = Math.floor((id - ID0) / 1000);
      if (j < first || j > last) this.trees.delete(id);
    }
    for (let j = first; j <= last; j++) {
      const D0 = j * ROW;
      let w = 0;
      for (const s of gauntlets) w = Math.max(w, smooth(s.d0, s.d0 + 100, D0) * (1 - smooth(s.d1 - 80, s.d1, D0)));
      if (w <= 0.02) continue;
      const mid = Math.round(p.middle(D0));
      let inRow = 0;
      for (let c = mid - REACH; c <= mid + REACH && inRow < PER_ROW; c++) {
        const id = ID0 + j * 1000 + (((c % 1000) + 1000) % 1000);
        const x = c + (hash(j, c, 2) - 0.5) * 0.6;
        const D = D0 + (hash(j, c, 3) - 0.5) * ROW * 0.6;
        const known = this.trees.get(id);
        const { room, wedge } = p.clearance(known?.x ?? x, known?.d ?? D);
        if (known) {
          inRow++;
          if (room >= KEEP) this.list.push(known);
          continue;
        }
        if (room < KEEP) continue;
        if (hash(j, c, 1) > (wedge ? WEDGE : BANK) * w) continue;
        const pl: Planting = { id, d: D, x, p: p.p, lanes: 1 + Math.floor(hash(j, c, 4) * 2) };
        this.trees.set(id, pl);
        this.list.push(pl);
        inRow++;
      }
    }
    return this.list;
  }

  /** Whether a planting is one of the forest's. */
  static owns(pl: Planting): boolean {
    return pl.id >= ID0;
  }
}
