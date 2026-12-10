/**
 * An independent check of the road ahead (for the tests; not the rules' own `passable`): can a bike get through, at all,
 * from anywhere on the road? It rides the road as collide judges it: a grid of where the bike can be across the road
 * (a tenth of a lane) and along it (a tenth of a lane change), settled in a lane or sliding to the next at the lane-change rate,
 * and meeting a thing where collide would (its reach along the road, its hit width across, a piece's lanes joined
 * between them). Everything as it will be when the bikes get there: feet moved, riders and cars where they will have
 * ridden to. No margins, no reaction time: a road that fails this cannot be passed by anyone.
 *
 * Left out, as the rules leave them out: smash walls and mixed rows (meant to be smashed: Ed, 2026-12-08), markets (like
 * rows, they need no path through: Ed, 2026-12-10), and the
 * critical strip's poles (hyperspace has its own rules).
 */
import { footOpenWhenMet, forkBranches, hitWidthLanes, OBSTACLE_SHAPE, OBSTACLE_SCALE, passageOf, roadAt, type Obstacle, type RoadSegment, type SimState } from '../src/sim/sim';
import type { Tuning } from '../src/sim/tuning';

const ACROSS = 10; // cells a lane

export interface Block {
  /** where along the road the bike could get no further */
  d: number;
  /** the branch, at a fork not yet taken */
  branch: 'road' | 'left' | 'right';
  /** what stood within reach of it */
  ids: number[];
}

/** Where a thing will be when the bikes meet it (a rider or car rides on meanwhile), and the lanes it will be in. */
function asMet(s: SimState, o: Obstacle): { d: number; lane: number } {
  if (!(o.v > 0)) return { d: o.d, lane: o.lane };
  const T = Math.max(0, o.d - s.dist) / Math.max(1, s.speed - o.v);
  const lane = o.signal > 0 || o.lane !== o.targetLane ? o.targetLane : o.lane;
  // (never through a still thing in its lane: it stops 4 m short, as followCap has it)
  let d = o.d + o.v * T;
  for (const b of s.obstacles) {
    if (b === o || b.v > 0 || b.passed || Math.abs(b.lane - lane) >= 0.6 || b.d <= o.d) continue;
    const stop = b.d - OBSTACLE_SHAPE[b.kind].halfLength * OBSTACLE_SCALE - OBSTACLE_SHAPE[o.kind].halfLength - 4;
    d = Math.min(d, Math.max(o.d, stop));
  }
  return { d, lane };
}

/**
 * Whether the road from just ahead of the bikes to `ahead` metres on can be got through. Null if so; else where it
 * shuts. `ahead` should stay within the feet's distance, where every foot has moved and every walker stands. `markets`: count
 * market stalls too (for tuning.passMarkets).
 */
export function roadBlock(s: SimState, t: Tuning, ahead: number, markets = false): Block | null {
  const x0 = s.dist + 1;
  const x1 = s.dist + ahead;
  const branches: { name: Block['branch']; lanesAt: (x: number) => RoadSegment }[] = [];
  if (s.fork && s.fork.d < x1) {
    const b = forkBranches(s.fork);
    for (const name of ['left', 'right'] as const) {
      branches.push({ name, lanesAt: (x) => (x < s.fork!.d ? roadAt(s, x) : x < s.fork!.joinD ? b[name].road : b[name].joined) });
    }
  } else branches.push({ name: 'road', lanesAt: (x) => roadAt(s, x) });
  for (const br of branches) {
    const block = blockOn(s, t, x0, x1, br.lanesAt, markets);
    if (block) return { ...block, branch: br.name };
  }
  return null;
}

function blockOn(s: SimState, t: Tuning, x0: number, x1: number, lanesAt: (x: number) => RoadSegment, markets: boolean): Omit<Block, 'branch'> | null {
  // One cell across a cell along, at the lane-change rate: so a bike changing lane moves exactly one cell across a step.
  const along = Math.max(0.05, (Math.max(1, s.speed) * t.laneChangeTime) / ACROSS);
  const n = Math.ceil((x1 - x0) / along) + 1;
  let lo = Infinity;
  let hi = -Infinity;
  const roads: RoadSegment[] = [];
  for (let i = 0; i < n; i++) {
    const r = lanesAt(x0 + i * along);
    roads.push(r);
    lo = Math.min(lo, r.left);
    hi = Math.max(hi, r.right);
  }
  const W = (hi - lo) * ACROSS + 1;
  const col = (lane: number) => Math.round((lane - lo) * ACROSS);
  // free[i * W + j]: the bike at cell j across, cell i along, meets nothing and is on the road
  const free = new Uint8Array(n * W);
  for (let i = 0; i < n; i++) {
    const r = roads[i];
    for (let j = col(r.left); j <= col(r.right); j++) free[i * W + j] = 1;
  }
  const near: number[] = [];
  for (const o of s.obstacles) {
    if (o.passed || o.wall !== undefined || o.kind === 'pole' || (!markets && o.cone?.of === 'market')) continue;
    if (o.foot && footOpenWhenMet(o)) continue;
    const { d, lane } = asMet(s, o);
    const shape = OBSTACLE_SHAPE[o.kind];
    const reach = t.bikeHalfLength + shape.halfLength * (o.kind === 'rider' ? 1 : OBSTACLE_SCALE);
    if (d + reach < x0 || d - reach > x1) continue;
    near.push(o.id);
    const width = hitWidthLanes(shape.halfWidth, t);
    // Across: its hit width either side; toward another solid lane of its piece, all the way (nothing slips between).
    let left = lane - width;
    let right = lane + width;
    const mates = o.trioLanes ?? (o.pairLane !== undefined ? [o.lane, o.pairLane] : []);
    for (const m of mates) {
      if (m === o.lane || Math.abs(m - o.lane) !== 1 || m === passageOf(o)) continue;
      const other = s.obstacles.find((x) => x !== o && Math.round(x.lane) === m && (x.trio === o.trio || x.pair === o.id) && !x.passed);
      if (!other || (other.foot && footOpenWhenMet(other))) continue;
      if (m > o.lane) right = Math.max(right, m);
      else left = Math.min(left, m);
    }
    const i0 = Math.max(0, Math.ceil((d - reach - x0) / along));
    const i1 = Math.min(n - 1, Math.floor((d + reach - x0) / along));
    for (let i = i0; i <= i1; i++) {
      for (let j = Math.max(0, Math.ceil((left - lo) * ACROSS + 1e-9)); j <= Math.min(W - 1, Math.floor((right - lo) * ACROSS - 1e-9)); j++) free[i * W + j] = 0;
    }
  }
  // States: where across (cell j), and which way the bike is sliding (0: settled in a lane, only at a lane's cell; -1 or 1:
  // sliding a cell a step, as the bikes do between lanes). A lane change once begun is finished (a bike could turn back
  // mid-change, but not again and again a few frames apart to hover between two things).
  const at = (j: number, dir: number) => j * 3 + dir + 1;
  let reach = new Uint8Array(W * 3);
  for (let j = 0; j < W; j++) if (free[j]) {
    if (j % ACROSS === 0) reach[at(j, 0)] = 1;
  }
  for (let i = 1; i < n; i++) {
    const next = new Uint8Array(W * 3);
    let any = false;
    const r = roads[i];
    const a = col(r.left);
    const b = col(r.right);
    const put = (j: number, dir: number) => {
      if (j < 0 || j >= W || !free[i * W + j]) return;
      // (settled only in a lane)
      if (dir === 0 && j % ACROSS !== 0) return;
      if (!next[at(j, dir)]) {
        next[at(j, dir)] = 1;
        any = true;
      }
    };
    for (let j = 0; j < W; j++) {
      for (const dir of [-1, 0, 1]) {
        if (!reach[at(j, dir)]) continue;
        // (a lane that ends: a bike in it is squeezed over to the road's edge, as squeeze does)
        if (j < a || j > b) {
          put(Math.min(b, Math.max(a, j)), 0);
          continue;
        }
        if (dir === 0) {
          put(j, 0);
          put(j - 1, -1);
          put(j + 1, 1);
        } else {
          const k = j + dir;
          put(k, dir);
          if (k % ACROSS === 0) put(k, 0);
        }
      }
    }
    if (!any) return { d: x0 + i * along, ids: near };
    reach = next;
  }
  return null;
}
