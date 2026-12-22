/**
 * Every road drawn on hyperspace's levels (rules 31): yours, both halves of the split ahead, the halves not taken and the
 * roads merging in, each a Strand with its own lanes, place across, height, level and colour. The decks (levelDeck.ts), the
 * lane dots (rowLanes.ts) and whatever stands on a road (the trees, the lightning, the arches) are all placed by it.
 *
 * **Nothing ahead depends on the lanes the bikes are in** (Ed, 2026-12-22: "The things ahead changed as I swapped lanes
 * between two sides of a split"). Your road is only the road you are on, up to the divide. Past it are the two halves, each
 * drawn alike, turning equally away from the line you came along, until they fade out short of their merges, which are not
 * known to be yours until you are through. Only when the bikes pass the divide is one of them your road; then the drawing
 * turns to follow it (`bend`), what lies past its merge comes in, and the other half fades as it leaves.
 *
 * **The halves never lie over each other** (Ed: "I saw lanes overlapping instead of two sides coming apart"): each is its own
 * lanes wide from the divide on, their inner edges starting at one point and only ever moving apart (curveAway.ts yPart).
 *
 * Pure, but for the times it keeps (when each split was first seen, and when it was taken): no Three.js.
 */
import { forkBranches, type AuxRoad, type RoadSegment, type SimState } from '../sim/sim';
import { yPart, ySlope } from './curveAway';
import { levelHeight, roadLevel, sideRoadLevel } from './elevation';
import { besideRoad, edgesAt } from './hyperspaceRibbon';
import { BRANCH_GONE_MOST, JOIN_FADE, JOIN_FAR, JOIN_GAP, JOIN_SHOW, JOIN_SLIDE } from './hyperspaceParts';
import { FOREST } from './levelLook';

/** a split's two halves fade out from this many metres before their merges to that many */
export const HALF_FADE: readonly [number, number] = [230, 70];
/** seconds a split's halves take to come in when it is first seen; and, once it is taken, what lies past its merge and the road's new shape */
const BORN = 0.6;
const SETTLE = 1.4;
/** metres each deck reaches past its outer lanes */
export const OVERHANG = 0.5;

export interface Strand {
  /** which road: the split it comes from and its side of it, the same before the divide and after; '' for the road from before any split known */
  key: string;
  from: number;
  to: number;
  /** its stretches, for its lane lines */
  part: readonly RoadSegment[];
  /** 0 your road or a split's half, 1 a road merging in (its lane dots their own) */
  own: 0 | 1;
  edges(d: number): { left: number; right: number };
  /** metres across from where its lanes would lie on your road */
  shift(d: number): number;
  /** metres up from the bikes */
  y(d: number): number;
  level(d: number): number;
  alpha(d: number): number;
  /** how far its deck reaches past its lanes, on the left and on the right */
  over(d: number): [number, number];
  /** the level whose colour its edges are, all along (a half that changes level); none: its own level's by height */
  tint?: number;
  /** a split ahead of it where a half changes level: that side's edge goes over to the colour of the level it leads to */
  sign?: { d: number; side: 'left' | 'right'; to: number };
}
export interface Place { shift: number; y: number }

const ease = (a: number, b: number, x: number) => { const k = Math.max(0, Math.min(1, (x - a) / (b - a))); return k * k * (3 - 2 * k); };
const sideOf = (a: { side: number }): 'left' | 'right' => (a.side < 0 ? 'left' : 'right');
export const strandKey = (d: number, side: 'left' | 'right'): string => `${d}:${side}`;

export class LevelRoads {
  strands: Strand[] = [];
  private time = 0;
  private readonly born = new Map<number, number>();
  private readonly taken = new Map<number, number>();
  private state!: SimState;
  private dist = 0;
  private up = 0;

  /** @param up how high the bikes are, metres */
  update(state: SimState, dist: number, up: number, dt: number, forks: boolean, laneToX: (lane: number) => number): void {
    this.time += dt;
    this.state = state;
    this.dist = dist;
    this.up = up;
    const f = state.fork?.free ? state.fork : null;
    if (f && !this.born.has(f.d)) this.born.set(f.d, this.time);
    const splits = state.aux.filter((a) => a.kind === 'split');
    for (const a of splits) if (!this.taken.has(a.d)) this.taken.set(a.d, this.born.has(a.d) ? this.time : -Infinity);
    for (const m of [this.born, this.taken]) for (const d of m.keys()) if (d < dist - 2000 || d > dist + 5000) m.delete(d);

    const road = state.road;
    const out: Strand[] = [];
    const y = (l: number, d: number) => levelHeight(l, d) - up;
    const none = () => 0;
    const outer = (): [number, number] => [OVERHANG, OVERHANG];
    /** a half's inner edge reaches past its lanes only as the gap leaves room */
    const parted = (side: 'left' | 'right', at: number) => (d: number): [number, number] => {
      const inner = Math.min(OVERHANG, 0.3 * yPart(d - at));
      return side === 'left' ? [OVERHANG, inner] : [inner, OVERHANG];
    };

    // Your road, a strand from each split taken to the next, and a new one where another road merges in, whose lanes are
    // yours from there on: the joining road brings them all at once, so the road is not widened gently there.
    const joins = state.aux.filter((a) => a.kind === 'join' && besideRoad(road, a));
    const splitAt = (i: number) => splits.find((a) => a.d === road[i].d);
    const starts = road.map((_, i) => i).filter((i) => i === 0 || splitAt(i) || joins.some((a) => a.d === road[i].d));
    const last = splits.length ? splits[splits.length - 1] : null;
    const settled = last ? this.settle(last.d) : 1;
    // (what is past the last split's merge comes in once it is taken)
    const pastMerge = last?.joined ? (d: number) => { const a = halfFade(last.joined!.d, d); return a + (1 - a) * settled; } : () => 1;
    const known = f ? f.d : forks ? state.nextForkD : Infinity;
    let key = '';
    starts.forEach((i, n) => {
      const next = starts[n + 1];
      const part = road.slice(i, next);
      const cut = splitAt(i);
      const side = cut ? (cut.side < 0 ? 'right' as const : 'left' as const) : null;
      if (side) key = strandKey(road[i].d, side);
      const ends = n === starts.length - 1;
      const to = ends ? known : road[next].d;
      // (the level the split this stretch comes from took it to, all the way to the next)
      const climbs = splits.filter((a) => a.d <= road[i].d).pop();
      const tint = climbs && road[i].level !== climbs.fromLevel ? road[i].level : undefined;
      // the next split along it, taken or ahead, and which side of it changes level
      const after = starts.slice(n + 1).map(splitAt).find((a) => a);
      const mine = after ? road.find((r) => r.d === after.d)!.level : 0;
      const sign = after
        ? after.level !== after.fromLevel ? { d: after.d, side: sideOf(after), to: after.level }
          : mine !== after.fromLevel ? { d: after.d, side: after.side < 0 ? 'right' as const : 'left' as const, to: mine } : undefined
        : f && f.rampTo !== f.level ? { d: f.d, side: f.ramp, to: f.rampTo } : undefined;
      out.push({
        key, from: i === 0 && !cut ? -Infinity : road[i].d, to, part, own: 0,
        edges: (d) => edgesAt(part, d), shift: none, level: (d) => roadLevel(road, d, state.aux),
        y: (d) => y(roadLevel(road, d, state.aux), d),
        // (a road whose next split is not known yet fades out short of where it will be)
        alpha: (d) => (last && d >= last.d ? pastMerge(d) : 1) * (!ends || f || to === Infinity ? 1 : 1 - ease(to - 200, to - 40, d)),
        over: side ? parted(side, road[i].d) : outer, tint, sign,
      });
    });

    // The halves not taken, fading as they leave.
    for (const a of splits.filter((x) => x.d > dist - 400).slice(-2)) {
      const part = half(a, a.fromLevel);
      const w = this.settle(a.d);
      const across = laneToX(a.right + 0.5) - laneToX(a.left - 0.5);
      out.push({
        key: strandKey(a.d, sideOf(a)), from: a.d, to: a.d + BRANCH_GONE_MOST, part, own: 0,
        edges: (d) => edgesAt(part, d), shift: (d) => a.side * yPart(d - a.d), level: (d) => sideRoadLevel(a, d), y: (d) => y(sideRoadLevel(a, d), d),
        alpha: (d) => {
          const gone = 1 - Math.min(1, Math.max(0, (yPart(d - a.d) / Math.max(1, across) - 1) / 2)) ** 2;
          return (a.joined ? halfFade(a.joined.d, d) : 1) * (1 + (gone - 1) * w);
        },
        over: parted(sideOf(a), a.d), ...(a.level !== a.fromLevel ? { tint: a.level } : {}),
      });
    }

    // The split ahead: both halves alike, whichever the bikes are lined up for.
    if (f) {
      const b = forkBranches(f);
      const w = Math.min(1, (this.time - (this.born.get(f.d) ?? 0)) / BORN);
      for (const side of ['left', 'right'] as const) {
        const { road: r, joined } = b[side];
        const part = [r, joined];
        const whole = [...road, r];
        const s = side === 'left' ? -0.5 : 0.5;
        out.push({
          key: strandKey(f.d, side), from: f.d, to: joined.d, part, own: 0,
          edges: (d) => edgesAt(part, d), shift: (d) => s * yPart(d - f.d), level: (d) => roadLevel(whole, d, state.aux), y: (d) => y(roadLevel(whole, d, state.aux), d),
          alpha: (d) => w * halfFade(joined.d, d), over: parted(side, f.d), ...(r.level !== f.level ? { tint: r.level } : {}),
        });
      }
    }

    // The roads merging into the road you are on, each in from its side; never one whose split is still ahead.
    for (const a of joins.filter((x) => x.d > dist - 20).slice(0, 2)) {
      const across = laneToX(a.right + 0.5) - laneToX(a.left - 0.5);
      const split = splits.find((x) => x.d === a.fork?.d);
      // (on the side the other half left by, only from where that half is out of sight)
      let from = a.d - JOIN_SHOW;
      if (split && split.side === a.side) {
        const wide = laneToX(split.right + 0.5) - laneToX(split.left - 0.5);
        let d = split.d;
        while (d < split.d + BRANCH_GONE_MOST && yPart(d - split.d) < 3 * wide) d += 20;
        from = Math.max(from, d + 20);
      }
      const start = Math.max(from, split ? split.d : -Infinity);
      const w = split ? this.settle(split.d) : 1;
      const part = [{ d: start, left: a.left, right: a.right, level: a.level }];
      out.push({
        key: `join:${a.d}:${a.side}`, from: start, to: a.d, part, own: 1, edges: () => a,
        shift: (d) => { const u = Math.min(1, Math.max(0, (a.d - d) / Math.max(JOIN_SLIDE, a.d - start))); return a.side * (across + JOIN_GAP + JOIN_FAR) * u * u * (3 - 2 * u); },
        level: (d) => roadLevel(road, d, state.aux), y: (d) => y(roadLevel(road, d, state.aux), d),
        alpha: (d) => w * Math.max(0, Math.min(1, (d - start) / JOIN_FADE)),
        // (its inner edge runs up to your road's, not under it)
        over: () => (a.side < 0 ? [OVERHANG, -OVERHANG] : [-OVERHANG, OVERHANG]),
      });
    }
    this.strands = out;
  }

  /** How far what a split leads to has settled in since it was taken, 0 to 1 (0 while it is ahead). */
  settle(d: number): number {
    const at = this.taken.get(d);
    return at === undefined ? 0 : ease(0, SETTLE, this.time - at);
  }

  /** The last split at or before D, taken or ahead: where, and how far settled. */
  splitBefore(D: number): { d: number; settled: number } | null {
    const s = this.state;
    let d = s.fork?.free && s.fork.d <= D ? s.fork.d : -Infinity;
    for (const a of s.aux) if (a.kind === 'split' && a.d <= D) d = Math.max(d, a.d);
    return d === -Infinity ? null : { d, settled: this.settle(d) };
  }

  /** How far sideways the way ahead is turned at D, relative to the bikes and the way they head: along the halves taken. */
  bend(D: number): number {
    let x = 0;
    for (const a of this.state.aux) if (a.kind === 'split') x -= 0.5 * a.side * (yPart(D - a.d) - yPart(this.dist - a.d) - ySlope(this.dist - a.d) * (D - this.dist));
    return x;
  }

  /** Where the road `key` is at d, or null where it is not. */
  at(key: string, d: number): Place | null {
    const s = this.strands.find((x) => x.key === key && d >= x.from && d <= x.to);
    return s ? { shift: s.shift(d), y: s.y(d) } : null;
  }

  /** Which road a thing at `d` stands on or beside: gone up the split `away`'s half not taken, on a `half` of the split ahead, or on yours (undefined: forgotten). */
  strandOf(d: number, half: 'left' | 'right' | undefined, away: number | undefined): Strand | undefined {
    const s = this.state;
    if (away !== undefined) {
      const a = s.aux.find((x) => x.kind === 'split' && x.d === away);
      return a && this.strands.find((x) => x.key === strandKey(a.d, sideOf(a)));
    }
    const f = s.fork;
    if (f?.free && d >= f.d && half) return this.strands.find((x) => x.key === strandKey(f.d, half));
    return this.strands.find((x) => x.own === 0 && d >= x.from && d <= x.to && x.shift(d) === 0);
  }

  /** Where a side road (the half not taken) is at D, for what rides on up it. */
  aside(a: AuxRoad, D: number): Place {
    return { shift: a.kind === 'split' ? a.side * yPart(D - a.d) : 0, y: levelHeight(sideRoadLevel(a, D), D) - this.up };
  }

  /** Where the middle's trees stand below the top road (levelLook.ts FOREST), within `reach` metres ahead: the same whichever lanes the bikes are in. */
  forest(reach: number): { id: number; d: number; x: number; shift: number; y: number }[] {
    const out: { id: number; d: number; x: number; shift: number; y: number }[] = [];
    const first = Math.floor((this.dist - 60) / FOREST.every);
    for (let i = first; i * FOREST.every < this.dist + reach; i++) {
      for (let j = 0; j < this.strands.length; j++) {
        const s = this.strands[j];
        const d0 = i * FOREST.every;
        if (s.own || d0 < s.from || d0 > s.to || s.level(d0) < FOREST.from) continue;
        // (its own numbers, by the road's split and side: the same before the divide and after)
        let h = 2166136261;
        for (const c of `${s.key}|${i}`) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
        const rnd = () => { h = Math.imul(h ^ (h >>> 15), 2246822519) + 0x9e3779b9 | 0; const v = h ^ (h >>> 13); return (v >>> 0) / 2 ** 32; };
        const mid = Math.round((s.part[0].left + s.part[0].right) / 2);
        for (let k = 0; k < FOREST.each; k++) {
          const d = d0 + rnd() * FOREST.every * 0.9;
          const x = mid + (k % 2 ? 1 : -1) * rnd() * FOREST.out;
          const id = -1 - Math.floor(rnd() * 2 ** 31);
          if (d > s.to) continue;
          const shift = s.shift(d);
          const y = levelHeight(1, d) - this.up;
          // (never up through a road or beside one that is not far above it)
          if (s.y(d) - y > FOREST.clear && this.strands.every((r) => d < r.from - 60 || d > r.to || r.y(d) - y > FOREST.clear || clear(r, d, x, shift))) out.push({ id, d, x, shift, y });
        }
      }
    }
    return out;
  }

  /** Whether scenery at lane `x`, `shift` metres across, would stand on another road than its own. */
  onAnother(own: Strand, d: number, x: number, shift: number, laneToX: (lane: number) => number): boolean {
    const at = laneToX(x) + shift;
    return this.strands.some((r) => {
      if (r === own || d < r.from || d > r.to || r.alpha(d) < 0.02) return false;
      const e = r.edges(d);
      return at >= laneToX(e.left - 0.5) + r.shift(d) && at <= laneToX(e.right + 0.5) + r.shift(d);
    });
  }
}

/** a half's alpha as it nears its merge, at `joinD` */
const halfFade = (joinD: number, d: number): number => 1 - ease(joinD - HALF_FADE[0], joinD - HALF_FADE[1], d);
/** a half not taken, as stretches of road */
const half = (a: AuxRoad, _from: number): RoadSegment[] => [
  { d: a.d, left: a.left, right: a.right, level: a.level },
  ...(a.joined ? [{ d: a.joined.d, left: a.joined.left, right: a.joined.right, level: a.level }] : []),
];
/** metres a lane is, near enough, for keeping the forest off a low road */
const LANE = 3;
const clear = (r: Strand, d: number, x: number, shift: number): boolean => {
  const e = r.edges(Math.max(r.from, d));
  const at = x * LANE + shift, s = r.shift(Math.max(r.from, d));
  return at < (e.left - 0.5 - FOREST.beside) * LANE + s || at > (e.right + 0.5 + FOREST.beside) * LANE + s;
};
