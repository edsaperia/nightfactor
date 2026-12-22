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
import { levelHeight, roadLevel, sideRoadLevel, tallStrip } from './elevation';
import { besideRoad, edgesAt } from './hyperspaceRibbon';
import { BRANCH_GONE_MOST, JOIN_FADE, JOIN_FAR, JOIN_GAP, JOIN_SHOW, JOIN_SLIDE } from './hyperspaceParts';
import { FOREST, roadEdgeColour } from './levelLook';

/** a split's two halves fade out from this many metres before their merges to that many */
export const HALF_FADE: readonly [number, number] = [230, 70];
/** seconds a split's halves take to come in when it is first seen; and, once it is taken, what lies past its merge and the road's new shape */
const BORN = 0.6;
const SETTLE = 1.4;
/** seconds the road as it was takes to give way to the road as it is, where the rules change it ahead (hyperspace's end placed, a split called off) */
const CROSS = 0.6;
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
  sign?: { d: number; side: 'left' | 'right'; to: number; w?: number };
  /** the road the rules have just changed, going out as the new one comes in (LevelRoads.ghosts): its alpha is whole, whatever the strip's end does */
  ghost?: boolean;
  /** its name at d for the jump watcher: its key, and how many times the rules have changed the road there */
  name(d: number): string;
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
  /** the rules' road as it was this frame (its own copy: the rules change theirs in place) */
  private state!: Road;
  /** each stretch's key by where it starts, kept after the rules forget the split it came from (or every tree below, placed by it, changed at once) */
  private readonly keys = new Map<number, string>();
  /** the roads as they were before the rules last changed them ahead, from where, and when */
  private ghosts: { roads: Strand[]; from: number; at: number; up: number } | null = null;
  /** how the road's far end, up to a split not yet known or known, is seen: to be, before, and since when */
  private tail: { to: number; known: boolean; goal(d: number): number; from(d: number): number; at: number; deep: number; far: number } = { to: Infinity, known: false, goal: () => 1, from: () => 1, at: -Infinity, deep: 0, far: Infinity };
  /** the last split the rules called off: what stood on its halves fades out where it stood */
  private calledOff = Infinity;
  get offD(): number { return this.calledOff === Infinity ? -Infinity : this.calledOff - 1e9 * (this.calledOff < this.dist ? 1 : 0); }
  /** where the rules have changed the road ahead, each time */
  private changes: number[] = [];
  private dist = 0;
  private up = 0;

  /** @param up how high the bikes are, metres */
  update(now: SimState, dist: number, up: number, dt: number, forks: boolean, laneToX: (lane: number) => number): void {
    this.time += dt;
    const was = this.state as Road | undefined;
    const state: Road = {
      road: now.road.map((x) => ({ ...x })), aux: now.aux.map((a) => ({ ...a, joined: a.joined && { ...a.joined } })),
      // (a crash makes a city fork of a split ahead: it is drawn as it was while the strip fades)
      fork: now.fork && { ...now.fork, free: now.fork.free || this.born.has(now.fork.d) }, nextForkD: now.nextForkD,
    };
    const old = this.strands.filter((x) => !x.ghost), oldUp = this.up;
    this.state = state;
    this.dist = dist;
    this.up = up;
    const heights = tallStrip.now;
    const f = state.fork?.free ? state.fork : null;
    if (f && !this.born.has(f.d)) this.born.set(f.d, this.time);
    const splits = state.aux.filter((a) => a.kind === 'split');
    for (const a of splits) if (!this.taken.has(a.d)) this.taken.set(a.d, this.born.has(a.d) ? this.time : -Infinity);
    for (const m of [this.born, this.taken]) for (const d of m.keys()) if (d < dist - 2000 || d > dist + 5000) m.delete(d);

    const road = state.road;
    const out: Strand[] = [];
    const y = (l: number, d: number) => levelHeight(l, d, heights) - up;
    const changes = this.changes.slice();
    const naming = (key: string) => (d: number) => `${key}${changes.reduce((n, c) => n + (d >= c ? 1 : 0), 0) || ''}`;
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
    // (where the next split will be can move before it is planned, and is known once it is: how the road's end looks goes
    // over from however it looked to that, never at once)
    if (known !== this.tail.to || !!f !== this.tail.known) {
      const at = this.time, w = Math.min(1, (this.time - this.tail.at) / BORN), last = this.tail;
      const from = last.to <= dist + 5 ? null : last.deep < 6 && w < 1 && last.from ? (d: number) => last.goal(d) * w + last.from!(d) * (1 - w) : last.goal;
      const goal = f || known === Infinity ? () => 1 : (d: number) => 1 - ease(known - 200, known - 40, d);
      this.tail = { to: known, known: !!f, goal, from: from ?? goal, at, deep: w < 1 ? last.deep + 1 : 0, far: Math.max(known, last.to) };
    }
    const tail = this.tail, tailW = Math.min(1, (this.time - tail.at) / BORN);
    const known0 = f ? Math.min(1, (this.time - (this.born.get(f.d) ?? 0)) / BORN) : 1;
    let key = '';
    starts.forEach((i, n) => {
      const next = starts[n + 1];
      const part = road.slice(i, next);
      const cut = splitAt(i);
      const side = cut ? (cut.side < 0 ? 'right' as const : 'left' as const) : null;
      if (side) key = strandKey(road[i].d, side);
      else key = this.keys.get(road[i].d) ?? key;
      for (let j = i; j < (next ?? road.length); j++) this.keys.set(road[j].d, key);
      const ends = n === starts.length - 1;
      const to = ends ? (tailW < 1 && !f ? tail.far : known) : road[next].d;
      // (the level the split this stretch comes from took it to, all the way to the next)
      const climbs = splits.filter((a) => a.d <= road[i].d).pop();
      const tint = climbs && road[i].level !== climbs.fromLevel ? road[i].level : undefined;
      // the next split along it, taken or ahead, and which side of it changes level
      const after = starts.slice(n + 1).map(splitAt).find((a) => a);
      const mine = after ? road.find((r) => r.d === after.d)!.level : 0;
      const sign = after
        ? after.level !== after.fromLevel ? { d: after.d, side: sideOf(after), to: after.level }
          : mine !== after.fromLevel ? { d: after.d, side: after.side < 0 ? 'right' as const : 'left' as const, to: mine } : undefined
        : f && f.rampTo !== f.level ? { d: f.d, side: f.ramp, to: f.rampTo, w: known0 } : undefined;
      out.push({
        key, from: i === 0 && !cut ? -Infinity : road[i].d, to, part, own: 0,
        edges: (d) => edgesAt(part, d), shift: none, level: (d) => roadLevel(road, d, state.aux),
        y: (d) => y(roadLevel(road, d, state.aux), d),
        // (a road whose next split is not known yet fades out short of where it will be)
        alpha: (d) => (last && d >= last.d ? pastMerge(d) : 1) * (ends ? tail.goal(d) * tailW + tail.from(d) * (1 - tailW) : 1),
        over: side ? parted(side, road[i].d) : outer, tint, sign, name: naming(key),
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
        over: parted(sideOf(a), a.d), name: naming(strandKey(a.d, sideOf(a))), ...(a.level !== a.fromLevel ? { tint: a.level } : {}),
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
          alpha: (d) => w * halfFade(joined.d, d), over: parted(side, f.d), name: naming(strandKey(f.d, side)), ...(r.level !== f.level ? { tint: r.level } : {}),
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
        // (to the centimetre: a tie in it, the lanes sliding by less than that, moved the whole road 20 m along and back frame by frame)
        const wide = Math.round((laneToX(split.right + 0.5) - laneToX(split.left - 0.5)) * 100) / 100 + 0.005;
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
        over: () => (a.side < 0 ? [OVERHANG, -OVERHANG] : [-OVERHANG, OVERHANG]), name: naming(`join:${a.d}:${a.side}`),
      });
    }
    for (const d of this.keys.keys()) if (d < dist - 3000) this.keys.delete(d);

    // The rules changing the road ahead under the bikes: from the first place it differs, the road as it was goes out as
    // the road as it is comes in, never one for the other at once.
    if (was?.fork && !state.fork && !splits.some((a) => a.d === was.fork!.d)) this.calledOff = was.fork.d;
    if (was && changed(was, state, dist)) {
      // (a split just taken is measured from the half that is now your road, which stood half the parting aside before)
      const t = was.fork && !state.fork ? splits.find((a) => a.d === was.fork!.d) : undefined;
      const moved = (d: number) => (t ? -0.5 * t.side * yPart(d - t.d) : 0);
      const from = firstDifference(old, out, dist, up - oldUp, moved);
      const g = this.ghosts;
      if (from < dist + 1000 && g && this.time - g.at < CROSS / 2) {
        // (changed again before the last had hardly begun, as at a crash: from the same roads as they were then)
        this.ghosts = { ...g, from: Math.min(g.from, from), ...(t ? { roads: g.roads.map((x) => ({ ...x, shift: (d: number) => x.shift(d) - moved(d) })) } : {}) };
      } else if (from < dist + 1000) {
        this.changes = [...this.changes.filter((c) => c > dist - 500), from];
        this.ghosts = { roads: t ? old.map((x) => ({ ...x, shift: (d: number) => x.shift(d) - moved(d) })) : old, from, at: this.time, up: oldUp };
        const names = this.changes.slice();
        for (const x of out) x.name = (d) => `${x.key}${names.reduce((n, c) => n + (d >= c ? 1 : 0), 0) || ''}`;
      }
    }
    const g = this.ghosts;
    if (g) {
      const w = ease(0, CROSS, this.time - g.at);
      if (w >= 1) this.ghosts = null;
      else {
        for (const x of out) { const a = x.alpha; x.alpha = (d) => a(d) * (d >= g.from ? w : 1); }
        for (const x of g.roads) out.push({ ...x, ghost: true, from: Math.max(x.from, g.from), y: (d) => x.y(d) + g.up - up, alpha: (d) => x.alpha(d) * (1 - w) });
      }
    }
    this.strands = out;
  }

  /** Where the middle of the road you are on is at D, in lanes, drifting over from one stretch's to the next's: the line the half-pipe and the roll are about. */
  centre(D: number): number {
    const road = this.state.road;
    const mid = (i: number) => (road[i].left + road[i].right) / 2;
    let c = mid(0);
    for (let i = 1; i < road.length; i++) c += (mid(i) - mid(i - 1)) * ease(road[i].d, road[i].d + 75, D);
    return c;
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

  /** How far aside a thing at d stood on a half of the split last called off. */
  offShift(half: 'left' | 'right', d: number): number {
    return (half === 'left' ? -0.5 : 0.5) * yPart(d - this.calledOff);
  }

  /** How far across the road `key` runs at d from where its lanes would lie on yours. */
  shiftOf(key: string, d: number): number {
    const s = this.strands.find((x) => !x.ghost && x.key === key);
    return s ? s.shift(d) : 0;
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
    return this.strands.find((x) => !x.ghost && x.own === 0 && d >= x.from && d <= x.to && x.shift(d) === 0);
  }

  /** Where a side road (the half not taken) is at D, for what rides on up it. */
  aside(a: AuxRoad, D: number): Place {
    return { shift: a.kind === 'split' ? a.side * yPart(D - a.d) : 0, y: levelHeight(sideRoadLevel(a, D), D) - this.up };
  }

  /** Where the middle's trees stand below the top road (levelLook.ts FOREST), within `reach` metres ahead: the same whichever lanes the bikes are in. */
  forest(reach: number): { id: number; d: number; x: number; y: number; key: string; alpha: number }[] {
    const out: { id: number; d: number; x: number; y: number; key: string; alpha: number }[] = [];
    const first = Math.floor((this.dist - 60) / FOREST.every);
    for (let i = first; i * FOREST.every < this.dist + reach; i++) {
      for (let j = 0; j < this.strands.length; j++) {
        const s = this.strands[j];
        const d0 = i * FOREST.every;
        if (s.own || s.ghost || d0 < s.from || d0 > s.to || s.level(d0) < FOREST.from) continue;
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
          if (s.y(d) - y > FOREST.clear && this.strands.every((r) => r.ghost || d < r.from - 60 || d > r.to || r.y(d) - y > FOREST.clear || clear(r, d, x, shift))) out.push({ id, d, x, y, key: s.key, alpha: s.alpha(d) });
        }
      }
    }
    return out;
  }

  /** Whether any road runs higher than `y` metres from the bikes at d. */
  overhead(d: number, y: number): boolean {
    return this.strands.some((r) => d >= r.from && d <= r.to && r.y(d) > y);
  }

  /** Whether scenery at lane `x`, `shift` metres across, would stand on another road than its own. */
  onAnother(own: Strand, d: number, x: number, shift: number, laneToX: (lane: number) => number): boolean {
    const at = laneToX(x) + shift;
    return this.strands.some((r) => {
      if (r === own || r.ghost || d < r.from || d > r.to || r.alpha(d) < 0.02) return false;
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

type Road = Pick<SimState, 'road' | 'aux' | 'fork' | 'nextForkD'>;

/** Whether the rules have changed the road ahead of the bikes since last frame, other than by planning a split or taking one. */
function changed(a: Road, b: Road, dist: number): boolean {
  const key = (r: RoadSegment) => `${r.d}:${r.left}:${r.right}:${r.level}`;
  const now = new Set(b.road.map(key));
  if (a.road.some((r) => r.d > dist && !now.has(key(r)))) return true;
  const f = a.fork, g = b.fork;
  if (f && g) return f.d === g.d && (f.joinD !== g.joinD || f.rampTo !== g.rampTo);
  if (!f) return !g && b.road.some((r) => r.d > dist && !a.road.some((x) => x.d === r.d));
  // (gone; or taken, when anything may have been changed with it)
  return true;
}

/** The first place ahead where the roads as they were and as they are differ. */
function firstDifference(a: readonly Strand[], b: readonly Strand[], dist: number, rose: number, moved: (d: number) => number): number {
  const like = (x: Strand | undefined, y: Strand | undefined, d: number): boolean => {
    if (!x || !y) return !(x ?? y) || ((x ?? y)!.alpha(d) < 0.02);
    const e = x.edges(d), g = y.edges(d);
    const same = (side: 'left' | 'right') => { const p = roadEdgeColour(x, d, side), q = roadEdgeColour(y, d, side); return p.every((v, i) => Math.abs(v - q[i]) < 0.1); };
    return same('left') && same('right') && Math.abs(e.left - g.left) + Math.abs(e.right - g.right) < 0.05 && Math.abs(x.y(d) - y.y(d) - rose) < 0.3 && Math.abs(x.shift(d) - y.shift(d) - moved(d)) < 0.1 && Math.abs(x.alpha(d) - y.alpha(d)) < 0.1;
  };
  const keys = new Set([...a, ...b].map((x) => x.key));
  for (let d = dist; d < dist + 1000; d += 10) {
    for (const k of keys) {
      const at = (l: readonly Strand[]) => l.find((x) => x.key === k && d >= x.from && d <= x.to);
      if (!like(at(a), at(b), d)) return d;
    }
  }
  return Infinity;
}
