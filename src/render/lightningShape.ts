/**
 * The shape of lightning (Ed, 2026-12-22: "the lightning striking is similar to the trees growing, just different parameters?"):
 * yes. A bolt is a crystal tree (crystalTree.ts `plan`: the same branching, and the same plan of when each branch grows)
 * upside down, growing from the cloud in a fraction of a second where a tree grows over seconds of riding; its growing ends are
 * the leader's. The two sorts, far off and in a lane, are two rows of one table. What is its own is the drawing
 * (lightning.ts): flat ribbons of light with a white core rather than prisms of glass, kinked smaller than a branch is long. Pure.
 */
import { plan, type TreeOptions } from './crystalTree';

export interface BoltRow { tree: TreeOptions; pieces: number }
/** the two sorts, as trees 100 m high: more jagged than a tree (`spread`), its forks held to its own way (`lift`), its trunk hardly thinning (`thin`) */
export const BOLTS: Record<'far' | 'lane', BoltRow> = {
  far: { tree: { seed: 6, levels: 6, height: 100, spread: 0.9, shrink: 0.76, thin: 0.84, lift: 0.75, girth: 0.01, crystals: 0, bushy: 0.2, width: 1, reach: 1, stem: 0.7 }, pieces: 9 },
  lane: { tree: { seed: 12, levels: 5, height: 100, spread: 0.6, shrink: 0.88, thin: 0.86, lift: 0.8, girth: 0.01, crystals: 0, bushy: 0.2, width: 1, reach: 1, stem: 0.7 }, pieces: 12 },
};

export interface BoltShape {
  /** four numbers a point: where its branch starts (along the bolt 0 to 1, and to the sides, 1 the furthest any goes); along the branch 0 to 1 */
  foot: Float32Array;
  /** four: the way from the branch's foot to its end; the ribbon's side, -1 or 1 */
  way: Float32Array;
  /** four: when the branch starts and ends in the growth; how thick it is here, a share of the trunk; 1 on the trunk's own line, 0 on a fork */
  when: Float32Array;
  index: number[];
  branches: number;
  /** how far to the sides the furthest fork goes, a share of the bolt's length: what 1 to a side stands for in the tree's own proportions */
  wide: number;
}

export function boltShape({ tree, pieces }: BoltRow): BoltShape {
  const all = plan(tree);
  // Set straight, so that its trunk's line runs from (0, 0, 0) to (1, 0, 0): slid sideways the more the further along.
  const line = all.filter((p) => p.main), last = line[line.length - 1], from = all[0].foot;
  const tip = [0, 1, 2].map((k) => last.foot[k] + last.d[k] * last.length - from[k]);
  const put = (p: readonly number[]) => { const t = (p[1] - from[1]) / tip[1]; return [t, p[0] - from[0] - tip[0] * t, p[2] - from[2] - tip[2] * t]; };
  const ends = all.map((p) => [put(p.foot), put([0, 1, 2].map((k) => p.foot[k] + p.d[k] * p.length))]);
  let most = 1e-6;
  for (const e of ends) for (const q of e) most = Math.max(most, Math.hypot(q[1], q[2]));
  const foot: number[] = [], way: number[] = [], when: number[] = [], index: number[] = [];
  all.forEach((p, n) => {
    const [a, b] = ends[n];
    // (none goes on past the bolt's own end: into the ground, or through the glass)
    const k = b[0] > 1 && b[0] > a[0] && !p.main ? Math.max(0, (0.99 - a[0]) / (b[0] - a[0])) : 1;
    if (k < 0.05) return;
    for (let i = 0; i <= pieces; i++) for (const side of [-1, 1]) {
      const u = i / pieces;
      foot.push(a[0], a[1] / most, a[2] / most, u);
      way.push((b[0] - a[0]) * k, ((b[1] - a[1]) * k) / most, ((b[2] - a[2]) * k) / most, side);
      // (a fork thins to nothing; the trunk only as the tree's does)
      when.push(p.t0, p.t1, ((p.r0 + (p.r1 - p.r0) * u) / all[0].r0) * (p.main ? 1 : 0.62 * (1 - 0.75 * u)), p.main ? 1 : 0);
      const v = foot.length / 4 - 1;
      if (i < pieces && side < 0) index.push(v, v + 1, v + 2, v + 1, v + 3, v + 2);
    }
  });
  return { foot: Float32Array.from(foot), way: Float32Array.from(way), when: Float32Array.from(when), index, branches: all.length, wide: most / tip[1] };
}
