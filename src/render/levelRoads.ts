/**
 * The roads of hyperspace's levels (rules 31), each laid down once at real places in space (Ed, 2026-12-22: "We can throw away
 * what's behind the camera. We don't need continuity; we just don't want things to change while we can see them / are heading
 * towards them").
 *
 * **The rule: a road is laid before it can be seen, stays exactly as laid while it is ahead, and is forgotten behind the
 * camera.** The rules know every divide and merge further ahead than anything is seen (tuning.splitAhead), past the merges
 * of both halves of a split; from them each Road here is worked out once, a sample every GRID metres along (its lanes' line
 * across, its height, its bank, its half-pipe and the line they are about), and never again. The camera only travels.
 *
 * **One function gives the place of a point on a road** (`place`: which road, how far across, how far along, how high over it).
 * The shaders have the same one (bend.ts, TWIST): everything on a road says which row of the table is its
 * road's (`Road.row`), and is carried to where that road goes. So decks, dots, edges, crystals, trees,
 * lightning, arches, riders and the camera all agree, whatever they stand on.
 *
 * A ravine across the middle's road (src/sim/rifts.ts) is a gap in its strands; its height goes on over it as the bikes fly, so
 * they, the camera and all else on the road rise to its lip, cross and come down with nothing more said.
 *
 * The bikes' own row, 0, is the way they ride: the road they are on, those behind it, and, where the rules end hyperspace (or a
 * crash does), a last piece laid from there, straightening out, that the city stands on.
 */
import { LEVEL_RAMP, LEVEL_RAMP_START, levelRamp, wander } from '../sim/levelRamps';
import { riftRise, riftStraight, type Rift } from '../sim/rifts';
import { forkBranches, targetSpeed, type AuxRoad, type Fork, type RoadSegment, type SimState } from '../sim/sim';
import { bowRise, GRID, ROWS } from './bend';
import { yPart, ySlope } from './curveAway';
import { JOIN_FADE, JOIN_FAR, JOIN_GAP, JOIN_SHOW, JOIN_SLIDE, SWEEP_TIGHT } from './hyperspaceParts';
import { cupAlong, edgesAt } from './hyperspaceRibbon';
import { FOREST, LEVEL_LOOK, LEVELS, STOREY } from './levelLook';
import { type Bend, bendOf, ease5, rollBack, rollOver } from './levelRoll';

/** metres each deck reaches past its outer lanes */
export const OVERHANG = 0.5;
/** metres ahead anything of a road is seen at all (levelDeck.ts, and every other thing on it, fade out by here) */
export const SIGHT = 960;
/** ... and to where a road's places are asked for, a sample or two past that: less than the rules know ahead (tuning.splitAhead), with a split's flat stretch before it */
export const SPAN = SIGHT + 2 * GRID;
/** metres ahead every road is laid, seen or not: what is built round one (the caves, #632) needs it that far off */
export const LAID = 1540;
/** metres behind the bikes a road is still needed: the camera backs off as far as this */
const BEHIND = 150;
/** a half not taken, and what is known past it, ends past all that was in sight as it was left, fading over this many metres */
const TAIL = 180;
/** metres the last piece takes to straighten out, where hyperspace ends */
const STRAIGHTEN = 200;
/** a split's two halves part, and the half-pipe eases away for it, over these metres from the divide, and come back over those */
const PART: readonly [number, number, number, number] = [-130, -30, 230, 350];
/** a half's turn off the way it came is mostly undone past its merge (this share of its heading, over this many metres from this many past the merge; before a ravine, from no nearer the divide than `apart`), so the roads never wander round for good, and neither do the mountains */
const BACK = { share: 0.6, from: 60, over: 240, apart: 300 };
/** seconds what was laid past hyperspace's end takes to fade where it lies, once the end is placed */
const ENDING = 1.4;
/** seconds after a crash in which the roads fading there lie flat to the one under the bikes */
const TIP_FADE = 1.2;
/** metres the line the half-pipe and the roll are about takes to go over to a new stretch's middle */
const CENTRE = 75;
/** the roll goes by the speed a road is laid at and this share over, for the number grows before it is ridden */
const FASTER = 1.05;
/** the roll begins this many metres past a split onto a road that stays on the top (a move's first metres are all but flat), and this share of the way up a climb onto it */
const ROLLS = { past: 90, up: 0.35 };
/** the swings ease out before a road is straight for a ravine and back in after it over this many seconds, no less than the metres, and begin no nearer a divide than `off` */
const EASES = { seconds: 2.5, least: 420, off: 30 };
/** metres apart the swings eased out for a ravine are added up */
const SUM = 12.5;

const smooth = (a: number, b: number, x: number): number => { const k = Math.max(0, Math.min(1, (x - a) / (b - a))); return k * k * (3 - 2 * k); };
/** `smooth`, added up from a to x */
const smoothSum = (a: number, b: number, x: number): number => { const u = Math.max(0, Math.min(1, (x - a) / (b - a))); return (b - a) * (u * u * u - (u * u * u * u) / 2) + Math.max(0, x - b); };
const other = (h: Half): Half => (h === 'left' ? 'right' : 'left');
const signOf = (h: Half): -1 | 1 => (h === 'left' ? -1 : 1);

export type Half = 'left' | 'right';
/** a half's name: the split it comes from and its side of it, after the half that split is on (both halves of one have their next at the same distance) */
export const strandKey = (on: string, d: number, side: Half): string => `${on.slice(on.lastIndexOf('/') + 1)}/${d}:${side}`;

/** a road's place every GRID metres: its lane 0's line across, its height, the gentle rise and fall on it, its bank (radians), its half-pipe, and the lane they are about */
type Sample = readonly [x: number, y: number, ripple: number, angle: number, bow: number, axis: number];

/** What makes a road: everything about it that never changes. */
interface Making { x(d: number): number; y(d: number): number; ripple(d: number): number; angle(d: number): number; bow(d: number): number; axis(d: number): number; swings?: Swings; leant?: -1 | 1 }

export class Road {
  /** its row of the shaders' table, this frame (0: out of sight) */
  row = 0;
  /** where it ends: its next split, known as it is laid (Infinity for the road into hyperspace until its first is planned) */
  to: number;
  /** the split at its end, once planned */
  split: { d: number; boundary: number; side: Half; from: number; to: number } | null = null;
  halves: { left: Road; right: Road } | null = null;
  /** the roads merging into it */
  joins: Road[] = [];
  /** a half not taken, or a road past one */
  left = false;
  /** where it begins to fade out, for a half not taken */
  fades = Infinity;
  /** ... and the bikes were on the road it left: the half beside the one they took */
  passed = false;
  /** no road of its own, only what stands there: the middle's floor under a road above it (`floor`, that road's) */
  bare = false;
  floor: Road | null = null;
  /** the middle of the road it comes from, in lanes, where it begins */
  centre: number | null = null;
  /** the way out past an end of hyperspace: the road that ended there, which it is there instead of as that one's own fades (null after a crash: the city comes back at once) */
  after: Road | null = null;
  /** the way out: metres past the end until it is straight, flat and level again */
  straight = STRAIGHTEN;
  /** what its swings are, and those of the ravines behind and on it: see Swings */
  swings: Swings | null = null;
  /** which side it last leant to, for the next to begin with the other */
  leant: -1 | 1 = -1;
  /** hyperspace ended at `d` along it (or a crash did it), `at` this time: what of it is past there fades where it lies */
  over: { d: number; at: number } | null = null;
  private readonly laid = new Map<number, Sample>();

  constructor(
    readonly key: string,
    public parent: Road | null,
    readonly from: number,
    to: number,
    /** its lanes, a stretch at a time */
    readonly part: RoadSegment[],
    /** the level it comes from, and the level it is on (a half climbs or dives from one to the other) */
    readonly levels: readonly [number, number],
    readonly making: Making,
    readonly own: 0 | 1 = 0,
  ) {
    this.to = to;
    this.swings = making.swings ?? null;
    this.leant = making.leant ?? -1;
  }

  level(d: number): number {
    const [a, b] = this.levels;
    if (this.parent && d < this.from) return this.parent.level(d);
    return a === b ? a : a + (b - a) * smooth(this.from + LEVEL_RAMP_START, this.from + LEVEL_RAMP_START + levelRamp(a, b), d);
  }

  /** Its place at the k-th sample: laid the first time it is asked for, the same ever after. Before it begins, the road it comes from's. */
  sample(k: number): Sample {
    if (this.parent && k * GRID < this.from) return this.parent.sample(k);
    let s = this.laid.get(k);
    if (!s) {
      const d = k * GRID, m = this.making;
      this.laid.set(k, (s = [m.x(d), m.y(d), m.ripple(d), m.angle(d), m.bow(d), m.axis(d)]));
    }
    return s;
  }

  /** One of its places' numbers at any distance: a smooth curve through between the samples, exactly as the shaders draw it (bend.ts). */
  at(d: number, i: 0 | 1 | 2 | 3 | 4 | 5): number {
    const f = d / GRID, k = Math.round(f), t = f - k;
    return this.sample(k - 1)[i] * 0.5 * (0.5 - t) ** 2 + this.sample(k)[i] * (0.75 - t * t) + this.sample(k + 1)[i] * 0.5 * (0.5 + t) ** 2;
  }

  /** The lanes it has at d (before it begins, those of the road it comes from). */
  lanes(d: number): { left: number; right: number } {
    if (this.parent && d < this.from) return this.parent.lanes(d);
    return this.whole ? edgesAt(this.part, d) : this.part.reduce((a, p) => (p.d <= d ? p : a));
  }
  /** its lanes widen gently where a stretch changes them (the road into hyperspace, and out); a half's come all at once, with the road merging in */
  whole = false;

  forget(before: number): void { for (const k of this.laid.keys()) if (k * GRID < before) this.laid.delete(k); }
}

const mid = (p: RoadSegment): number => (p.left + p.right) / 2;

/** How much of a road is there at d, for a half not taken: all, or fading at its end. */
const gone = (r: Road, d: number): number => (r.fades === Infinity ? 1 : 1 - smooth(r.fades, r.fades + TAIL, d));

/** a road's roll: its angle at d, the side it leans to last, and its bend */
interface Rolled { at(d: number): number; last: -1 | 1; bend: Bend | null }

/** One stretch of a road as drawn, between two of its divides and merges. */
export interface Strand {
  key: string;
  road: Road;
  from: number;
  to: number;
  part: readonly RoadSegment[];
  /** 0 a road the bikes may ride, 1 one merging in (its lane dots their own) */
  own: 0 | 1;
  /** its road's row of the shaders' table */
  row: number;
  edges(d: number): { left: number; right: number };
  level(d: number): number;
  alpha(d: number): number;
  /** how far its deck reaches past its lanes, on the left and on the right */
  over(d: number): [number, number];
}

/** where a road is dead straight for a ravine, `from` to `to`, its swings easing out over `ease` metres before and in after */
interface Straight { from: number; to: number; ease: [number, number] }
/**
 * How far a road's swings carry it aside. Through a ravine's jump they stop (Ed, 2026-12-23: "The road should be straight during
 * ravine jumps on the middle level"): the road goes on as it heads, never drawn back, so it bends nowhere more than it would
 * have. How far that leaves it from where its swings alone would have it is added up along it, and handed on to its halves.
 */
interface Swings { straights: readonly Straight[]; at(d: number): number; off(d: number): number }
function swingsOf(swing: (d: number) => number, from: number, straights: readonly Straight[], start: number): Swings {
  const still = (d: number) => 1 - straights.reduce((p, s) => p * (1 - ease5((d - s.from + s.ease[0]) / s.ease[0]) * (1 - ease5((d - s.to) / s.ease[1]))), 1);
  const sums = [start];
  const add = (a: number, b: number) => { const m = (a + b) / 2, k = still(m); return k ? k * (swing(b) - swing(a)) : 0; };
  const off = (d: number) => {
    if (!straights.length || d <= from) return start;
    const n = Math.floor((d - from) / SUM);
    while (sums.length <= n) sums.push(sums[sums.length - 1] - add(from + (sums.length - 1) * SUM, from + sums.length * SUM));
    return sums[n] - add(from + n * SUM, d);
  };
  return { straights, off, at: (d) => swing(d) + off(d) };
}

/**
 * The way out past an end of hyperspace at `d`, ridden at `v` and heading `h`: each thing about the road there, given as what it is and how steep,
 * carried on as it was going, its slope and then what is left of it easing to nothing; the roll coming back by `tip` (null: flat at once, a crash's),
 * and the road bending with it. Of numbers alone: the next stretch goes on from it (begin), and would keep whatever it kept.
 */
function wayOut(d: number, v: number, h: number, [x0, sx]: Going, [y0, sy]: Going, [q0, sq]: Going, [b0, sb]: Going, axis: number, tip: ((t: number) => number) | null): { making: Making; line: { x(d: number): number; slope(d: number): number } } {
  const run = (s: number) => (x: number) => s * (x - d - smoothSum(d, d + STRAIGHTEN, x));
  const away = (x: number) => 1 - smooth(d, d + STRAIGHTEN, x);
  const angle = (x: number) => (!tip || x < d ? 0 : tip((x - d) / v)), bend = bendOf(angle, d, v);
  const line = { x: (x: number) => x0 + h * (x - d) + run(sx)(x) + bend.x(x), slope: (x: number) => h + bend.slope(x) };
  return { line, making: { x: line.x, y: (x) => y0 + run(sy)(x), ripple: (x) => q0 + run(sq)(x), angle, bow: (x) => Math.max(0, b0 + run(sb)(x)) * away(x), axis: () => axis } };
}
type Going = readonly [now: number, slope: number];

export class LevelRoads {
  /** every road known, ahead and not yet behind the camera */
  roads: Road[] = [];
  strands: Strand[] = [];
  /** the road the bikes are on, as drawn; and the way they ride, which goes on past hyperspace's end */
  on: Road | null = null;
  way: Road | null = null;
  /** where hyperspace ends (or a crash ended it), once it is known */
  ended: number | null = null;
  /** the height of the ground, which the middle's roads and trees stand on */
  ground = 0;
  private time = 0;
  private dist = 0;
  private speed = 0;
  /** ... and the one they are to have, if it is more: a road is laid well before it is ridden, and on the way in the bikes are still getting up to it */
  private aim = 0;
  /** ... and the frame before, for a crash stops the bikes */
  private rode = 0;
  /** a crash's: how the roll there was, road and camera, comes back upright in its own time, for the bikes may be stopped (tipped) */
  private tip: { at: number; here: number; seconds: number; angle(t: number): number } | null = null;
  /** where the stretch of hyperspace they are in began */
  strip = NaN;
  private lane = 3;
  /** where each thing the rules put beside a road or on it was first seen to stand, kept until it is well behind (`d`: where it was last) */
  private readonly stood = new Map<number, { road: Road; hidden: boolean; d: number }>();
  private readonly woods = new Map<string, { id: number; d: number; x: number; road: Road }[]>();

  reset(): void {
    this.roads = [];
    this.strands = [];
    this.on = this.way = null;
    this.ended = null;
    this.tip = null;
    this.strip = NaN;
    this.stood.clear();
    this.woods.clear();
  }

  /** @param upright a tall screen, where the road rises and falls less */
  update(s: SimState, dist: number, dt: number, forks: boolean, laneWidth: number, upright = true): void {
    this.dist = dist;
    this.time += dt;
    this.lane = laneWidth;
    this.rode = this.speed;
    this.speed = s.speed;
    this.aim = Math.max(s.speed, targetSpeed(s.score));
    // (the stretch begun last, or, once its end is known, the next; not before it can be seen, for a city fork may lie before it)
    let x = s.hyperspace.find((z) => z.from === this.strip) ?? null;
    const next = s.hyperspace.find((z) => !z.wipe && z.to > dist && z.from < dist + SPAN && (Number.isNaN(this.strip) || (z.from > this.strip && this.ended !== null)));
    if (next) this.begin(s, (x = next).from, upright);
    if (!this.on) return;
    if (this.ended === null) {
      // the split the bikes have just passed: the half they took is the road they are on
      while (this.on.halves && this.on.split) {
        const a = s.aux.find((q) => q.kind === 'split' && q.d === this.on!.split!.d);
        if (!a) break;
        const took: Half = a.side < 0 ? 'right' : 'left';
        this.leave(this.on.halves[other(took)]);
        this.on.halves[other(took)].passed = true;
        this.on = this.on.halves[took];
      }
      if (x && (x.wipe || x.to !== Infinity)) this.end(s, x.wipe ? dist : x.to, !!x.wipe);
      else if (s.fork?.free && forks) this.plan(this.on, s.fork);
      this.way = this.ended === null ? this.on : this.way;
    } else if (s.fork?.free && s.fork.d < this.ended && x && !x.wipe) this.plan(this.on, s.fork);
    else if (this.on.halves && this.on.split && this.on.split.d <= dist && this.on.split.d < this.ended) {
      // (one ridden after the end was placed, which is past its merge; not the city's first, which may stand where one called off did)
      const a = s.aux.find((q) => q.kind === 'split' && q.d === this.on!.split!.d);
      if (a) {
        const took: Half = a.side < 0 ? 'right' : 'left';
        this.leave(this.on.halves[other(took)]);
        this.on.halves[other(took)].passed = true;
        this.on = this.on.halves[took];
        this.end(s, this.ended, false);
      }
    }
    // (what lies past the end fades once it is known which way goes there: not while a split before it is still ahead)
    if (this.ended !== null) {
      const at = s.fork?.free && s.fork.d < this.ended && x && !x.wipe ? Infinity : this.time;
      for (const r of this.roads) if (!r.over || r.over.at === Infinity) r.over = { d: this.ended, at };
    }
    for (const r of this.roads) r.row = 0;
    const had = this.roads.length;
    // (one hyperspace ended on is kept a while past its end: what stands along it still fades where it is)
    this.roads = this.roads.filter((r) => {
      if (r === this.on || Math.min(r.to, (r.over?.d ?? Infinity) + SIGHT) > dist - BEHIND) return true;
      // (it lets go of the roads it led to: else whatever still held this one would hold every road after it too)
      r.halves = null;
      return false;
    });
    for (const r of this.roads) r.forget(dist - BEHIND - 4 * GRID);
    for (let r = this.way; r; r = r.parent) if (r.parent && r.from < dist - BEHIND - 4 * GRID) { r.parent = null; break; }
    this.rows();
    this.strands = [...this.roads.flatMap((r) => (r.row ? this.stretches(r) : [])), ...this.between()];
    // (with a road gone, so is what stood along it: else it would be kept by them)
    if (this.roads.length < had) for (const [k, t] of this.stood) if (t.d < dist - SIGHT) this.stood.delete(k);
    for (const k of this.woods.keys()) if (Number(k.slice(k.lastIndexOf('|') + 1)) * FOREST.every < dist - 200) this.woods.delete(k);
  }

  /** Whether anything is out of the straight within reach of the camera: else nothing need be carried anywhere. */
  get bent(): boolean {
    return !!this.way && this.dist + SPAN > this.first && (this.ended === null || this.leaving);
  }
  /** the way out of hyperspace is not yet straight and behind, or not yet upright (and the camera, a moment later) */
  private get leaving(): boolean {
    return this.dist - BEHIND < this.ended! + this.way!.straight + 2 * GRID || (!!this.tip && this.time - this.tip.at < this.tip.seconds + 0.5);
  }
  /**
   * The angle of road `r`'s k-th sample as it is now: as laid, or after a crash (from where it was, easing upright: `tip`)
   * the way under the bikes tipping back with the city on it, and the roads fading over it flat to it.
   */
  angleNow(r: Road, k: number): number {
    const a = r.sample(k)[3], c = this.tip;
    if (!c) return a;
    const t = this.time - c.at;
    return c.angle(t) + (r === this.way && k * GRID >= r.from ? 0 : (a - c.here) * (1 - ease5(t / TIP_FADE)));
  }
  /** The way's angle under the bikes, or anywhere near them. */
  lean(d: number): number { return this.tip ? this.tip.angle(this.time - this.tip.at) : this.way ? this.way.at(d, 3) : 0; }
  /** this stretch began with some of the last still about: the ground is the same */
  again = false;
  /** where the first of the stretches still about began */
  private first = Infinity;

  private add(r: Road): Road {
    this.roads.push(r);
    return r;
  }

  /** Hand out the table's rows to the roads within sight (a row is only this frame's: everything on a road is put on it again each frame). */
  private rows(): void {
    let row = 1;
    for (const r of this.roads) r.row = r.from < this.dist + SPAN && r.to > this.dist - BEHIND ? row++ : 0;
    this.most = Math.max(this.most, row - 1);
    // (never so many: test/levelRoads.test.ts; past the table's end the last are left out)
    if (row > ROWS) for (const r of this.roads) if (r.row >= ROWS) r.row = 0;
  }
  /** the most rows ever wanted at once */
  most = 0;

  /** The road into hyperspace, from its start on: level with the city's there, and straight until well inside. */
  private begin(s: SimState, from: number, upright: boolean): void {
    // (the way out of the last one, if it is not yet straight and behind)
    const before = this.way && this.ended !== null && this.leaving ? this.way : null;
    if (!before) this.first = from;
    // (what is left of the last one is behind, or fading where it lies)
    if (!before) this.roads = [];
    this.strip = from;
    this.ended = null;
    this.tip = null;
    this.upright = upright;
    const seg = s.road.reduce((a, r) => (r.d <= from ? r : a));
    const level = seg.level;
    const y0 = before ? before.at(from, 1) : 0;
    // (the ground stays where it was if any of the last stretch is still about: the road eases to its own height over it, were it
    // left part of the way up or down a climb)
    if (!before) this.ground = y0 - STOREY * (level - 1);
    const off = this.ground + STOREY * (level - 1) - y0;
    this.again = !!before;
    const part = s.road.filter((r) => r.d >= seg.d).map((r) => ({ ...r, d: before ? Math.max(from, r.d) : r.d }));
    // (no split before the calm entry's end; past that the first is not known in time, so it is flat from there)
    // (the last one's way out goes on under it: where it heads, what is left of its lean, and its rise, which eases away)
    const still = before ? before.from + before.straight : -Infinity, out = before?.making, was = before ? this.lines.get(before) : undefined;
    const roll = this.rolling(level > 1 ? Math.max(from + ROLLS.past, still) : null, s.hyperspace.find((z) => z.from === from)?.quietTo ?? from, -1), bend = roll.bend;
    const line = { x: (d: number) => (was?.x(d) ?? 0) + (bend?.x(d) ?? 0), slope: (d: number) => (was?.slope(d) ?? 0) + (bend?.slope(d) ?? 0) };
    const root: Road = new Road(`in:${from}`, before, before ? from : -Infinity, Infinity, part, [level, level], this.shaped(
      from, upright, line.x, (d) => y0 + STOREY * (root.level(d) - level) + off * smooth(from, from + LEVEL_RAMP[0], d), () => root, null, roll,
    ));
    root.whole = true;
    if (before && out) {
      const { ripple, angle } = root.making;
      root.making.ripple = (d) => ripple(d) + out.ripple(d) * (1 - smooth(from, from + Math.max(STRAIGHTEN, LEVELS.heights ? 1100 : 0), d));
      root.making.angle = (d) => angle(d) + out.angle(d);
      root.centre = before.at(from, 5);
    }
    this.lines.set(root, line);
    this.on = this.add(root);
    this.way = root;
  }

  /** each road's own line, without the swings of its level on it, and how it heads: what the camera's heading and the roads after it go by */
  private readonly lines = new WeakMap<Road, { x(d: number): number; slope(d: number): number }>();
  private lineOf(r: Road, d: number): number { return r.parent && d < r.from ? this.lineOf(r.parent, d) : this.lines.get(r)!.x(d); }
  private headingOf(r: Road, d: number): number { return r.parent && d < r.from ? this.headingOf(r.parent, d) : this.lines.get(r)!.slope(d); }

  /** How a road rolls from `from` to `to`, or not at all, the last having leant to `leant`; and how it bends for it. */
  private rolling(from: number | null, to: number, leant: -1 | 1): Rolled {
    if (from === null || !(to > from)) return { at: () => 0, last: leant, bend: null };
    const pace = FASTER * Math.max(1, this.aim), roll = rollOver((to - from) / pace, leant === -1 ? 1 : -1);
    const at = (d: number) => (d <= from || d >= to ? 0 : roll.at((d - from) / pace));
    return { at, last: roll.last, bend: bendOf(at, from, this.aim) };
  }

  /** A road along `line`, with its level's shape on it: its swings, its rise and fall, its roll and its half-pipe, by its level at each place. */
  private shaped(strip: number, upright: boolean, line: (d: number) => number, height: (d: number) => number, road: () => Road, split: number | null, roll: Rolled, was: Road | null = null, rifts: readonly Rift[] = []): Making {
    const env = (d: number) => smooth(strip + 150, strip + 450, d);
    const look = (d: number, k: 'cup' | 'sweep' | 'swell') => {
      const l = Math.max(0, Math.min(LEVEL_LOOK.length - 1, road().level(d))), i = Math.min(LEVEL_LOOK.length - 2, Math.floor(l));
      return LEVEL_LOOK[i].shape[k] + (LEVEL_LOOK[i + 1].shape[k] - LEVEL_LOOK[i].shape[k]) * (l - i);
    };
    // (where a split's halves part, both flat and level, so neither is lifted over the other)
    const whole = (d: number) => {
      let p = split !== null ? smooth(split + PART[2], split + PART[3], d) : 1;
      const r = road();
      if (r.to !== Infinity) p *= 1 - smooth(r.to + PART[0], r.to + PART[1], d);
      return p;
    };
    const sw = (d: number) => (d - strip) * SWEEP_TIGHT;
    const straights = [...(was?.swings?.straights.filter((q) => q.to + q.ease[1] > split!) ?? [])];
    if (split !== null) for (const rift of rifts) {
      const [from, to] = riftStraight(rift), most = Math.max(EASES.least, EASES.seconds * rift.speed);
      straights.push({ from, to, ease: [Math.min(most, from - split - EASES.off), most] });
    }
    const swings = swingsOf((d) => env(d) * look(d, 'sweep') * (24 * Math.sin(sw(d) / 520 + 1) + 7 * Math.sin(sw(d) / 170) + 0.7 * Math.sin(sw(d) / 95 + 1.3)), split ?? 0, straights, was?.swings?.off(split!) ?? 0);
    return {
      swings, leant: roll.last,
      x: (d) => line(d) + swings.at(d),
      y: height,
      // (only the top's: the middle's roads lie on the ground; and how far the levels are apart comes in slowly, being so much more)
      ripple: (d) => { const s0 = d - strip; return smooth(1.1, 1.7, road().level(d)) * env(d) * (upright ? 0.6 : 1) * look(d, 'swell') * (14 * Math.sin(s0 / 430) + 4 * Math.sin(s0 / 120 + 0.5) + 1.2 * Math.sin(s0 / 48)) + (LEVELS.heights ? smooth(150, 1350, s0) * (road().level(d) - 1) * wander(s0, strip % (2 * Math.PI)) : 0); },
      angle: roll.at,
      bow: (d) => env(d) * look(d, 'cup') * cupAlong(d - strip) * whole(d),
      axis: (d) => this.middle(road(), d),
    };
  }

  /** The middle of a road at d, in lanes, drifting over from one stretch's to the next's. */
  private middle(r: Road, d: number): number {
    let was = r.centre ?? mid(r.part[0]), c = was;
    for (const p of r.part) {
      c += (mid(p) - was) * smooth(p.d, p.d + CENTRE, d);
      was = mid(p);
    }
    return c;
  }

  /** Lay both halves of the split at a road's end, and the next split on each once the rules have it. */
  private plan(r: Road, f: Fork): void {
    r.to = f.d;
    r.split ??= { d: f.d, boundary: f.boundary, side: f.ramp, from: f.level, to: f.rampTo };
    // (its halves are laid a little before they can be seen)
    if (!r.halves) {
      if (f.d > this.dist + LAID + GRID) return;
      const b = forkBranches(f);
      r.halves = { left: this.half(r, f, 'left', b.left), right: this.half(r, f, 'right', b.right) };
    }
    if (f.next && r.halves && f.d === r.split.d) for (const h of ['left', 'right'] as const) if (!r.halves[h].halves || f.next[h].next) this.plan(r.halves[h], f.next[h]);
  }
  /**
   * One half of a split. What makes a road is functions, and a function keeps all that any function beside it uses: so none here, nor in `shaped`, may
   * use the road it comes from (`r`), or each would keep the one before, and so every road of the ride (test/levelRoadsKept.test.ts).
   */
  private half(r: Road, f: Fork, h: Half, { road, joined, joining }: ReturnType<typeof forkBranches>[Half]): Road {
    // (the line it carries on: the road's it comes from, straight on past its end, turning off it; and its height)
    const from = f.d, level = f.level, rifts = joined.rifts ?? [];
    const s = 0.5 * signOf(h), x0 = this.lineOf(r, from), h0 = this.headingOf(r, from), y0 = this.heightOf(r, from);
    const to = f.joinD + (f.gap ?? Infinity), straight = rifts.length ? riftStraight(rifts[0]) : null;
    // (with a ravine across it, it turns back before that, the halves by then well apart, for there it is straight)
    const b1 = Math.min(straight ? straight[0] : f.joinD + BACK.from + BACK.over, to), b0 = straight ? Math.max(from + BACK.apart, b1 - BACK.over) : f.joinD + BACK.from;
    const turn = -BACK.share * (h0 + s * ySlope(1e6));
    // (and it bends as it leans, on the top)
    const roll = this.rolling(road.level < 2 ? null : from + (level === 2 ? ROLLS.past : LEVEL_RAMP_START + ROLLS.up * levelRamp(level, 2)), to, r.leant), bend = roll.bend;
    const line = {
      x: (d: number) => x0 + h0 * (d - from) + s * yPart(d - from) + turn * smoothSum(b0, b1, d) + (bend?.x(d) ?? 0),
      slope: (d: number) => h0 + s * ySlope(d - from) + turn * smooth(b0, b1, d) + (bend?.slope(d) ?? 0),
    };
    const half: Road = new Road(strandKey(r.key, from, h), r, from, to, [{ ...road }, { ...joined }], [level, road.level], this.shaped(
      this.strip, this.upright, line.x, (d) => y0 + STOREY * (half.level(d) - level) + rifts.reduce((y, q) => y + riftRise(q, d), 0), () => half, from,
      roll, r, rifts,
    ));
    half.centre = mid(r.part[r.part.length - 1]);
    this.lines.set(half, line);
    this.add(half);
    half.joins.push(this.merging(half, joining));
    return half;
  }
  private upright = true;
  private heightOf(r: Road, d: number): number { return r.parent && d < r.from ? this.heightOf(r.parent, d) : r.making.y(d); }

  /** A road merging into `r`, in from its outer side over all the way it is seen. */
  private merging(r: Road, a: AuxRoad): Road {
    const start = Math.max(a.d - JOIN_SHOW, r.from);
    const across = (a.right - a.left + 1) * this.lane;
    const aside = (d: number) => { const u = Math.min(1, Math.max(0, (a.d - d) / Math.max(JOIN_SLIDE, a.d - start))); return a.side * (across + JOIN_GAP + JOIN_FAR) * u * u * (3 - 2 * u); };
    const its = (i: 0 | 1 | 2 | 3 | 4 | 5) => (d: number) => r.sample(Math.round(d / GRID))[i];
    const j = new Road(`join:${r.key}`, null, start, a.d, [{ d: start, left: a.left, right: a.right, level: a.level }], [a.level, a.level], {
      x: (d) => its(0)(d) + aside(d), y: its(1), ripple: its(2), angle: its(3), bow: its(4), axis: its(5),
    }, 1);
    j.level = (d) => r.level(d);
    return this.add(j);
  }

  /** A half not taken, and all that is known past it: seen on until it is behind, and ending past all that was in sight as it was left. */
  private leave(r: Road, end = Math.min(r.from, this.dist) + SIGHT): void {
    r.left = true;
    r.fades = Math.min(end, r.to);
    r.to = Math.min(r.to, end + TAIL);
    for (const j of [...r.joins, ...(r.floor ? [r.floor] : [])]) j.fades = end;
    if (r.halves) { this.leave(r.halves.left, end); this.leave(r.halves.right, end); }
  }

  /** Hyperspace ends at `d` (or did, in a crash there): the way goes on from there and straightens out, for the city to stand on. What was laid past it fades where it lies. */
  private end(s: SimState, d: number, crash: boolean): void {
    const r = this.on!;
    this.ended = d;
    const g = GRID / 2;
    const at = (i: 0 | 1 | 2 | 3 | 4 | 5) => r.at(d, i), v = Math.max(20, this.rode), slope = (i: 0 | 1 | 2 | 3 | 4 | 5) => (r.at(d + g, i) - r.at(d - g, i)) / GRID;
    const h = this.headingOf(r, d), a0 = at(3), c0 = at(5);
    // (the roll's own way back: in time, for it must be no quicker than it ever is, and longer than the rest)
    const tip = rollBack(a0, slope(3) * v, ((r.at(d + GRID, 3) - 2 * a0 + r.at(d - GRID, 3)) / GRID ** 2) * v * v);
    const { making, line } = wayOut(d, v, h, [at(0), slope(0) - h], [at(1), slope(1)], [at(2), slope(2)], [at(4), slope(4)], c0, crash ? null : tip.at);
    // (its lanes the rules' own from there, closing to the city's)
    const part = [{ ...s.road.reduce((a, p) => (p.d <= d ? p : a)), d }, ...s.road.filter((p) => p.d > d).map((p) => ({ ...p }))];
    const last = new Road(`out:${d}`, r, d, Infinity, crash ? [{ ...r.part[r.part.length - 1], d }] : part, [r.level(d), r.level(d)], making);
    if (!crash) { last.whole = true; last.after = r; last.straight = Math.max(STRAIGHTEN, Math.abs(a0) + Math.abs(slope(3)) > 1e-6 ? tip.seconds * v : 0); }
    this.tip = crash ? { at: this.time, here: a0, seconds: tip.seconds, angle: tip.at } : null;
    this.lines.set(last, line);
    this.way = last;
  }

  /** How much is left of what was laid past hyperspace's end, fading where it lies. */
  private lasts(r: Road): number { return r.over ? 1 - smooth(0, ENDING, this.time - r.over.at) : 1; }

  /**
   * **Which road the way is on at `d`**: hyperspace's own, or between its end and the next one's start the way out of the last,
   * which the next goes on from (one hyperspace comes from the city alone is its own road all the way back).
   */
  wayAt(d: number): Road | null {
    let r = this.way;
    while (r?.parent && d < r.from) r = r.parent;
    return r;
  }

  /**
   * What is drawn of the way where it is none of hyperspace's own roads: past an end, and on to the next start. All of it is
   * there: how much is seen is the void's to say (hyperspace.ts roadVoid), going with it past the end and coming with it before
   * the next start, so the bikes are never on nothing. It is on the way's own row of the shaders' table.
   */
  private between(): Strand[] {
    const out: Strand[] = [];
    for (let r = this.way, to = Infinity; r; to = r.from, r = r.parent) {
      const was = r.after, end = Math.min(to, this.dist + SPAN);
      if (!was || !(end > r.from) || end < this.dist - BEHIND) continue;
      const road = r, part = r.part;
      out.push({ key: r.key, road, from: r.from, to: end, part, own: 0, row: 0, alpha: () => 1 - this.lasts(was), over: () => [OVERHANG, OVERHANG], level: (d) => road.level(d), edges: (d) => edgesAt(part, d) });
    }
    return out;
  }

  /** A road's stretches as drawn: up to its merge, on from it, and to its end. */
  private stretches(r: Road): Strand[] {
    const out: Strand[] = [];
    if (r.bare || r.from > this.dist + SPAN) return out;
    const outer = (): [number, number] => [OVERHANG, OVERHANG];
    const h = r.own ? null : (r.key.endsWith(':left') ? 'left' as const : r.key.endsWith(':right') ? 'right' as const : null);
    // (a half's inner edge reaches past its lanes only as the gap leaves room; a merging road's runs up to yours, not under it)
    const over = r.own ? (): [number, number] => (r.key.endsWith('left') ? [OVERHANG, -OVERHANG] : [-OVERHANG, OVERHANG])
      : h ? (d: number): [number, number] => { const inner = Math.min(OVERHANG, 0.3 * yPart(d - r.from)); return h === 'left' ? [OVERHANG, inner] : [inner, OVERHANG]; } : outer;
    const past = this.lasts(r);
    if (r.over && r.from >= r.over.d && past <= 0) return out;
    const own = r.own ? (d: number) => Math.max(0, Math.min(1, (d - r.from) / JOIN_FADE)) * gone(r, d)
      : (d: number) => gone(r, d);
    // (a stretch with a ravine across it is two, one up to its edge and one on from the far edge: rifts.ts)
    const cuts = r.whole ? [r.from] : r.part.flatMap((p) => [p.d, ...(p.rifts ?? []).map((q) => q.to)]);
    const alpha = r.over ? (d: number) => own(d) * (d >= r.over!.d ? past : 1) : own;
    cuts.forEach((from, i) => {
      const at = r.whole ? 0 : r.part.reduce((a, p, k) => (p.d <= from ? k : a), 0), rift = r.whole ? undefined : r.part[at].rifts?.find((q) => q.from > from);
      const to = Math.min(rift ? rift.from : cuts[i + 1] ?? Infinity, r.to, past <= 0 ? r.over!.d : Infinity);
      if (!(to > from) || to < this.dist - BEHIND || from > this.dist + SPAN) return;
      const part = r.whole ? r.part : [r.part[at]];
      out.push({
        key: r.key, road: r, from, to, part, own: r.own, row: r.row, alpha, over, level: (d) => r.level(d),
        edges: r.whole ? (d) => edgesAt(part, d) : () => part[0],
      });
    });
    return out;
  }

  /** **The place of a point on a road**, in the world the roads are laid in: `lane` across, `d` along, `up` metres over it. */
  place(r: Road, lane: number, d: number, up = 0): { x: number; y: number } {
    const c = r.at(d, 5), a = r.at(d, 3), across = (lane - c) * this.lane, h = up + r.at(d, 4) * bowRise(across);
    return { x: r.at(d, 0) + c * this.lane + Math.cos(a) * across - Math.sin(a) * h, y: r.at(d, 1) + r.at(d, 2) + Math.sin(a) * across + Math.cos(a) * h };
  }

  /** How far the half not taken at `d0` lies from the way ahead at d, across and up, for the riders who went that way; null: forgotten. */
  aside(d0: number, d: number): { x: number; y: number } | null {
    const r = this.roads.find((q) => q.passed && q.from === d0), way = this.way;
    return r && way ? { x: r.at(d, 0) - way.at(d, 0), y: r.at(d, 1) - way.at(d, 1) } : null;
  }

  /** Which way the camera heads: along the road's own line, without its swings (so they are seen). */
  heading(d: number): number { return this.way ? this.headingOf(this.way, d) : 0; }

  /** How far the way ahead rises from where the bikes are to d, and how steep it is there. */
  rise(d: number): number { return this.way ? this.way.at(d, 1) - this.way.at(this.dist, 1) : 0; }
  steep(d: number): number { return this.way ? (this.way.at(d + 3, 1) - this.way.at(d - 3, 1)) / 6 : 0; }

  /** The road a thing at `d` stands on or beside: on a `half` of the split ahead, gone up the half not taken at `away`, or on yours. */
  roadOf(d: number, half: Half | undefined, away: number | undefined): Road | null {
    if (away !== undefined) {
      const r = this.roads.find((q) => q.passed && q.from === away);
      return r ? this.past(r, d) : null;
    }
    const r = this.on;
    if (!r) return null;
    if (half && r.halves && d >= r.split!.d) return r.halves[half];
    // (one on a road behind yours: its place is the same by yours)
    return r;
  }
  private past(r: Road, d: number): Road { return r.halves && d >= r.split!.d ? this.past(r.halves.left, d) : r; }

  /** Where the thing `id` stands, by the road it was first seen on; null: its road is forgotten. */
  standsOn(id: number, d: number, half: Half | undefined, away: number | undefined, lane: number, scenery: boolean): { road: Road; hidden: boolean } | null {
    let s = this.stood.get(id);
    if (!s) {
      const road = this.roadOf(d, half, away);
      if (!road) return null;
      this.stood.set(id, (s = { road, hidden: scenery && this.onAnother(road, d, lane), d }));
    }
    s.d = d;
    return s;
  }

  /** Whether scenery beside a road would stand on another, at about its height. */
  private onAnother(own: Road, d: number, lane: number): boolean {
    const p = this.place(own, lane, d);
    return this.roads.some((r) => {
      if (r === own || r.bare || r === own.parent || d < r.from || d > r.to) return false;
      const e = r.lanes(d), a = this.place(r, e.left - 1.5, d), b = this.place(r, e.right + 1.5, d);
      return p.x > a.x && p.x < b.x && Math.abs(p.y - (a.y + b.y) / 2) < 40;
    });
  }

  /** Whether nothing but sky is over and under a place beside a road, `clear` lanes each side: no other road there at any height. */
  open(own: Road, d: number, lane: number, clear: number): boolean {
    const p = this.place(own, lane, d);
    return !this.roads.some((r) => {
      if (r === own || d < r.from - 30 || d > r.to + 30) return false;
      const at = Math.max(r.from, Math.min(r.to, d)), e = r.lanes(at);
      return p.x > this.place(r, e.left - clear, at).x && p.x < this.place(r, e.right + clear, at).x;
    });
  }

  /** Whether any road runs more than `clear` metres higher than this one at d. */
  overhead(own: Road, d: number, clear: number): boolean {
    const y = own.at(d, 1);
    return this.roads.some((r) => r !== own && !r.bare && d >= r.from && d <= r.to && r.at(d, 1) - y > clear);
  }

  /** The middle's trees below the top road (levelLook.ts FOREST), within `reach` metres ahead: each stand worked out once, by its road. */
  forest(reach: number): { id: number; d: number; x: number; on: Road; alpha: number }[] {
    const out: { id: number; d: number; x: number; on: Road; alpha: number }[] = [];
    for (let i = Math.floor((this.dist - 60) / FOREST.every); i * FOREST.every < this.dist + reach; i++) {
      for (const r of this.roads.slice()) {
        const d0 = i * FOREST.every;
        if (r.own || r.bare || d0 < r.from || d0 > r.to || r.level(d0) < FOREST.from) continue;
        const key = `${r.key}|${i}`;
        let w = this.woods.get(key);
        if (!w) {
          w = [];
          let h = 2166136261;
          for (const c of key) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
          const rnd = () => { h = Math.imul(h ^ (h >>> 15), 2246822519) + 0x9e3779b9 | 0; const v = h ^ (h >>> 13); return (v >>> 0) / 2 ** 32; };
          const mid = Math.round((r.part[0].left + r.part[0].right) / 2);
          for (let k = 0; k < FOREST.each; k++) {
            const d = d0 + rnd() * FOREST.every * 0.9;
            const x = mid + (k % 2 ? 1 : -1) * rnd() * FOREST.out;
            const id = -1 - Math.floor(rnd() * 2 ** 31);
            if (d <= r.to && this.below(r, d) > FOREST.clear && this.roads.every((q) => q === r || q.bare || this.clearOf(q, r, d, x))) w.push({ id, d, x, road: r });
          }
          this.woods.set(key, w);
        }
        for (const t of w) {
          const alpha = gone(r, t.d) * (r.over && t.d >= r.over.d ? this.lasts(r) : 1);
          if (alpha > 0) out.push({ id: t.id, d: t.d, x: t.x, on: this.floorOf(r), alpha });
        }
      }
    }
    return out;
  }
  /** The middle's own floor below a road that climbs to the top: along with it, level, so what stands there stands upright however the road above rolls. */
  private floorOf(r: Road): Road {
    if (r.floor) return r.floor;
    const y0 = r.making.y(r.from) - STOREY * (r.level(r.from) - 1);
    const f = new Road(`floor:${r.key}`, null, r.from, r.to, r.part, [1, 1], { x: (d) => r.sample(Math.round(d / GRID))[0], y: () => y0, ripple: () => 0, angle: () => 0, bow: () => 0, axis: () => 0 });
    f.bare = true;
    this.add(f);
    this.rows();
    for (const x of this.strands) x.row = x.road.row;
    return (r.floor = f);
  }
  /** how far under a road the middle is at d */
  private below(r: Road, d: number): number { return STOREY * (r.level(d) - 1); }
  /** (never up through a road, or beside one that is not far above it) */
  private clearOf(q: Road, r: Road, d: number, lane: number): boolean {
    if (d < q.from - 60 || d > q.to || this.below(q, d) > FOREST.clear) return true;
    const x = r.at(d, 0) + lane * this.lane, e = q.lanes(d), at = q.at(d, 0);
    return x < at + (e.left - 0.5 - FOREST.beside) * this.lane || x > at + (e.right + 0.5 + FOREST.beside) * this.lane;
  }
}
