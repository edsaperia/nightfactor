/**
 * The caves in the game (Ed, 2026-12-22; the rock: caveRock.ts, its drawing: caves.ts): the levels' roads (levelRoads.ts) given to
 * the rock as they are laid, with the land's own hollows and the ravines the bikes leap, and the rock put where the camera sees it.
 *
 * The rock's world is the roads' own: x across, -z the metres along, y 0 the ground. A road's cross-section there lies at one
 * distance along, as the game draws it, so a CaveRoad's heading is 0 throughout and its line does the turning.
 *
 * **Nothing changes in sight.** A piece is laid once, from what the rules know that far ahead (LAID), before any rock within its
 * reach is built (caves.ts CAVE_BUILT), and forgotten behind the camera. The hollows go by the seed and the road, and keep clear
 * of every road known; the ravines are the rules' (src/sim/rifts.ts).
 */
import * as THREE from 'three';
import { CAVE_REACH, CAVE_CLEAR, caveHash, CaveRock, CAVES, kindAt, PART, smooth, STATION, type CaveRoad, type CaveSettings } from './caveRock';
import { bedrock, CELL, pieceAdrift } from './caveAdrift';
import { hollowAlong } from './caveRoads';
import { yPart } from './curveAway';
import { CAVE_FAR, Caves } from './caves';
import { LAID, OVERHANG, type LevelRoads, type Road } from './levelRoads';
import { type RoofCrystal, ROOF_CRYSTAL, ROOF_FEET, RoofCrystals } from './roofCrystals';
import { riftStraight, type Rift } from '../sim/rifts';

/** metres the ground lies under the roads on it */
export const GROUND_UNDER = 0.6;
/** the rock's floor is kept this much further under a road than the road says, for its deck is drawn a tenth of a metre down and set back a hair (levelDeck.ts) */
const DECK_UNDER = 0.3;
/** the caves as the game has them: a kind of cave lasts longer than on the test page, for the bikes are faster */
export const GAME_CAVES: CaveSettings = { ...CAVES, lasts: 1500, change: 200 };
/** the road into hyperspace is given a piece this long at a time, as far as it is known */
const PIECE = 160;
/** ... and a hollow this long at a time, looking this far on for roads to keep clear of */
const HOLLOW = 120;
const LOOK = 100;
/** metres behind the bikes a piece still shapes what is drawn */
const BEHIND = 170 + CAVE_REACH;
/** metres from the camera to what it must see: over two seconds at the ceiling's speed */
const SIGHT_LINE = 560;
/** ... from how far over the road, to how far over it: the top of a wide arch */
const EYE_TO: readonly [number, number] = [5.6, 11];
/** how much of the picture's height shows to its sides when the camera leans as far as it does, 22 degrees */
const LEAN = 0.38;
/** a stretch of road this high or higher all along is no part of the ground */
const HIGH = 40;

/**
 * The land's hollows on the middle, by the roads there: metres from the end of one to the start of the next; and each kind's
 * share, how long, how wide each way from its line, how deep, how far off the road's edge its near side keeps, how far it wanders,
 * and how high its far rim stands.
 */
export const HOLLOWS = {
  apart: [70, 330] as const,
  kinds: [
    { name: 'sinkhole', share: 0.5, long: [110, 210], half: [30, 66], deep: [60, 135], off: [26, 95], wander: 0, rim: 4.4 },
    { name: 'ravine', share: 0.32, long: [420, 900], half: [15, 25], deep: [100, 120], off: [24, 60], wander: 34, rim: 3.8 },
    { name: 'canyon', share: 0.18, long: [600, 1100], half: [80, 118], deep: [150, 165], off: [34, 60], wander: 22, rim: 5 },
  ] as const,
};

interface Hollow { from: number; to: number; side: -1 | 1; half: number; deep: number; off: number; wander: number; turn: number; rim: number; round: boolean }
interface Piece { id: number; from: number; to: number }
/** where a thing stands: how far above its road's own surface there, and whether at all */
export interface Stand { up: number; hidden: boolean }

const textHash = (s: string): number => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h; };

/** places looked at for each crystal that hangs, across from the first, metres; and how much the roof may rise from one side of it to the other */
const HANG_TRIES = [0, 17, -17, 34], HANG_LEVEL = 2.5;
/** ... and how far ahead they are looked for: further than they are seen (roofCrystals.ts), and near enough that no road still to be laid reaches there */
const HANG_FROM = 1150;
/** Where a crystal of this size hangs from a cave's roof at (x, z), as high as the highest of the roof across it, so that none of it hangs clear; NaN where there is no such roof, or it slopes too much, or is itself joined to nothing. */
export function hangsAt(rock: CaveRock, x: number, z: number, from: number, turn: number, size: number): number {
  const [w, t] = ROOF_FEET, c = Math.cos(turn) * size, s = Math.sin(turn) * size;
  let low = Infinity, high = -Infinity;
  for (const [a, b] of [[0, 0], [-w, 0], [w, 0], [0, -t], [0, t]]) {
    const y = rock.roofAt(x + a * c + b * s, z - a * s + b * c, from);
    if (Number.isNaN(y)) return NaN;
    low = Math.min(low, y);
    high = Math.max(high, y);
    if (high - low > HANG_LEVEL) return NaN;
  }
  if (low - ROOF_CRYSTAL * size <= from) return NaN;
  // (the first of the grid's points in the rock over it)
  const i = Math.round(x / CELL), k = Math.round(z / CELL), floor = bedrock(rock, x, z, CAVE_REACH);
  const j = Math.floor(-high / CELL), up = [j, j - 1].find((q) => q >= 0 && rock.field(rock.column(i * CELL, k * CELL), i * CELL, -q * CELL, k * CELL) > 0);
  return up === undefined || pieceAdrift(rock, [i, up, k], floor) ? NaN : high;
}

/** a half is given this much at a time at the most, metres, or about: it may be 7 km to the next split */
const LONG = 1300;
/** Where the piece of a road that begins at `a` ends: at the road's own end if that is near, and never in a ravine across it or near one, nor past one and on to another. */
export function pieceEnd(r: Road, a: number): number {
  const rifts = (r.part[1]?.rifts ?? []).map(riftStraight).filter((q) => q[1] > a), end = r.to - a < LONG * 1.4 ? r.to : a + LONG;
  // (past the first, and short of the second)
  if (rifts[1] && end > rifts[1][0]) return (rifts[0][1] + rifts[1][0]) / 2;
  return end < r.to && rifts[0] && end > rifts[0][0] && end < rifts[0][1] ? rifts[0][1] : end;
}

/** A road's cross-sections from `from` to `to`, for the rock and the clouds to go by: as they are laid, each at one distance along; and how low it comes, metres over the ground. */
export function sections(r: Road, from: number, to: number, ground: number, lane: number): { c: CaveRoad; low: number } {
  const n = Math.max(3, Math.round((to - from) / STATION) + 1), step = (to - from) / (n - 1), a = () => new Float64Array(n);
  const c: CaveRoad = { id: 0, d: from, pace: step / STATION, line: true, even: true, x: a(), y: a(), z: a(), heading: a(), bow: a(), bank: a(), left: a(), right: a() };
  let low = Infinity;
  for (let i = 0; i < n; i++) {
    const d = i === n - 1 ? to : from + i * step, axis = r.at(d, 5), e = r.lanes(Math.min(d, to - 1e-6));
    c.x[i] = r.at(d, 0) + axis * lane;
    c.y[i] = r.at(d, 1) + r.at(d, 2) - ground + GROUND_UNDER - DECK_UNDER;
    c.z[i] = -d;
    c.bow[i] = r.at(d, 4);
    c.bank[i] = r.at(d, 3);
    c.left[i] = (e.left - 0.5 - axis) * lane - OVERHANG;
    c.right[i] = (e.right + 0.5 - axis) * lane + OVERHANG;
    low = Math.min(low, c.y[i]);
  }
  return { c, low };
}
/** A road's edges at d, in lanes, going over to the whole road's at a divide and at a merge as its hollow does (caveRock.ts PART), so that nothing measured from them steps there. */
function wholeEdges(r: Road, d: number): { left: number; right: number } {
  let { left, right } = r.lanes(Math.min(d, r.to - 1e-6));
  const to = (e: { left: number; right: number } | undefined, near: number) => { if (!e || near < 0) return; const k = 1 - smooth(0, PART, near); left += (e.left - left) * k; right += (e.right - right) * k; };
  if (!r.whole) { to(r.part[1], (r.part[1]?.d ?? -1) - d); if (r.parent) to(r.parent.lanes(r.from - 1e-6), d - r.from); }
  return { left, right };
}
/**
 * How far past its edges a road is kept clear (at `m` places along it) so that nothing on it is hidden round a bend for longer than the rules allow: the
 * straight lines from anywhere on it to anywhere SIGHT_LINE on, up to its next split and out along both halves, over how
 * far each runs outside the road's own edge (`whole`: outside wholeEdges).
 */
export function roadSight(r: Road, m: number, from: number, to: number, lane: number, whole = false): NonNullable<CaveRoad['seen']> {
  const edges = (d: number) => (whole ? wholeEdges(r, d) : r.lanes(Math.min(d, to - 1e-6)));
  const G = 20, a0 = Math.floor((from - SIGHT_LINE) / G), n = Math.ceil((to + SIGHT_LINE) / G) - a0 + 1;
  const x = (d: number) => (d < r.from && r.parent ? r.at(d, 0) : r.making.x(Math.max(d, r.from)));
  // (past its end: straight on, and off to each side as a split's halves go)
  const ways = r.to < to + SIGHT_LINE ? [-0.5, 0, 0.5] : [0];
  const L = ways.map((w) => Float64Array.from({ length: n }, (_, i) => { const d = (a0 + i) * G; return x(d) + (edges(d).left - 0.5) * lane + (d > r.to ? w * yPart(d - r.to) : 0); }));
  const R = ways.map((w) => Float64Array.from({ length: n }, (_, i) => { const d = (a0 + i) * G; return x(d) + (edges(d).right + 0.5) * lane + (d > r.to ? w * yPart(d - r.to) : 0); }));
  const far = Math.round(SIGHT_LINE / G), left = new Float64Array(n), right = new Float64Array(n), up = new Float64Array(n);
  const y = Float64Array.from({ length: n }, (_, i) => { const d = (a0 + i) * G; return d < r.from && r.parent ? r.at(d, 1) : r.making.y(Math.max(d, r.from)); });
  ways.forEach((_, w) => {
    for (let e = 0; e < n; e++) for (let q = e + 2; q <= e + far && q < n; q++) for (let i = e + 1; i < q; i++) {
      const k = (i - e) / (q - e);
      left[i] = Math.max(left[i], L[w][i] - (L[w][e] + (L[w][q] - L[w][e]) * k));
      if (!w) up[i] = Math.max(up[i], y[e] + EYE_TO[0] + (y[q] + EYE_TO[1] - y[e] - EYE_TO[0]) * k - y[i]);
      right[i] = Math.max(right[i], R[w][e] + (R[w][q] - R[w][e]) * k - R[w][i]);
    }
  });
  const out = { left: new Float64Array(m), right: new Float64Array(m), up: new Float64Array(m) };
  for (let i = 0; i < m; i++) {
    const f = (from + ((to - from) * i) / (m - 1)) / G - a0, j = Math.min(n - 2, Math.floor(f)), t = f - j;
    out.left[i] = Math.min(90, left[j] + (left[j + 1] - left[j]) * t + 4);
    out.up[i] = Math.min(70, up[j] + (up[j + 1] - up[j]) * t + 3);
    out.right[i] = Math.min(90, right[j] + (right[j + 1] - right[j]) * t + 4);
  }
  return out;
}

/** two ravines leapt side by side: each runs this share of the way to the other's road, so that they meet between; and the share of a side cut short over which its floor comes up */
const RIFT_SHARE = 0.56, RIFT_UP = 0.4;

/** The roads and hollows of one stretch of hyperspace, as the rock is to have them. No drawing: the tests ride on it too. */
export class CavePlan {
  /** laid and not yet forgotten */
  pieces: Piece[] = [];
  private id = 0;
  /** pieces still to be worked out: one a frame, for a split brings six at once, and there are 300 m to spare */
  private readonly jobs: (() => void)[] = [];
  private begun = false;
  /** how far along each road has been given; and its hollows */
  private readonly given = new Map<string, { road: Road; to: number; hollows: { list: Hollow[]; to: number }[]; bare: number }>();

  constructor(private readonly roads: LevelRoads, private readonly lane: number, readonly seed: number, private readonly lay: (r: CaveRoad) => void, private readonly drop: (id: number) => void) {}

  update(dist: number): void {
    const known = dist + LAID;
    for (const r of this.roads.roads) {
      if (r.bare) continue;
      let g = this.given.get(r.key);
      if (!g) {
        // (one that comes in from the city begins a little before hyperspace does)
        const from = Math.max(r.from, this.roads.strip - 60);
        this.given.set(r.key, (g = { road: r, to: from, hollows: [{ list: [], to: from }, { list: [], to: from }], bare: from }));
      }
      if (!r.left || g.to === r.from) this.stretch(r, g, known);
      if (!r.own) this.hollows(r, g, known);
    }
    for (let n = this.begun ? 1 : Infinity; n > 0 && this.jobs.length; n--) this.jobs.shift()!();
    this.begun = true;
    if (this.pieces.length && this.pieces[0].to < dist - BEHIND - 200) {
      this.pieces = this.pieces.filter((p) => { if (p.to > dist - BEHIND) return true; this.drop(p.id); return false; });
    }
    for (const [k, g] of this.given) if (g.to < dist - BEHIND && !this.roads.roads.includes(g.road)) this.given.delete(k);
  }

  private add(r: CaveRoad, from: number, to: number): void {
    r.id = ++this.id;
    this.pieces.push({ id: r.id, from, to });
    this.pieces.sort((a, b) => a.to - b.to);
    this.lay(r);
  }

  /** A road's own pieces: a half whole at once, up to its merge and on; the road into hyperspace, whose end is not known yet, bit by bit. */
  private stretch(r: Road, g: { to: number }, known: number): void {
    if (r.to !== Infinity && g.to === r.from && !r.whole) {
      const joined = r.part[1], whole = r.parent ? r.parent.lanes(r.from - 1e-6) : null;
      if (joined && joined.d < r.to) {
        this.jobs.push(() => this.piece(r, r.from, joined.d, { from: whole, into: joined }));
        this.on(r, g, joined.d, known);
        return;
      } else { const { to } = r, into = r.own ? this.wholeOf(r) : null; this.jobs.push(() => this.piece(r, r.from, to, { from: r.own ? null : whole, into, loose: !!r.own })); }
      g.to = r.to;
      return;
    }
    if (r.to !== Infinity && !r.whole && r.part[1]) return this.on(r, g, g.to, known);
    while (g.to < r.to) {
      const end = r.to - g.to < PIECE * 1.4 ? r.to : g.to + PIECE;
      if (end > known) break;
      this.piece(r, g.to, end, {});
      g.to = end;
    }
  }
  /** A half on from its merge, as much of it as is within reach (pieceEnd). */
  private on(r: Road, g: { to: number }, from: number, known: number): void {
    for (g.to = from; g.to < r.to && g.to < known;) {
      const a = g.to, b = pieceEnd(r, a);
      this.jobs.push(() => this.piece(r, a, b, { rift: r.part[1].rifts?.find((q) => q.from > a && q.to < b) }));
      g.to = b;
    }
  }
  /** the road a merging one runs into, as wide as both */
  private wholeOf(j: Road): { left: number; right: number } | null {
    const r = this.roads.roads.find((q) => q.joins.includes(j));
    return r?.part[1] ?? null;
  }

  private piece(r: Road, from: number, to: number, o: { from?: { left: number; right: number } | null; into?: { left: number; right: number } | null; rift?: Rift; loose?: boolean }): void {
    if (!(to - from > 1)) return;
    const lane = this.lane, { c, low } = sections(r, from, to, this.roads.ground, lane);
    if (low > HIGH) return;
    const edges = (e: { left: number; right: number }, d: number) => { const axis = r.at(d, 5); return { left: (e.left - 0.5 - axis) * lane - OVERHANG, right: (e.right + 0.5 - axis) * lane + OVERHANG }; };
    if (o.from) c.from = edges(o.from, from);
    if (o.into) c.into = edges(o.into, to);
    // (between the ground and the middle: an open cut, or a tunnel)
    const [p, q] = r.levels;
    if (p !== q && p + q === 1 && o.from) c.way = caveHash(this.seed + 5, textHash(r.key)) < 0.5 ? 'ravine' : 'tunnel';
    // (any of it under the ground, or the next stretch's would begin with a step)
    if (low < 0.25) c.seen = roadSight(r, c.x.length, from, to, lane, true);
    if (o.loose) c.loose = true;
    if (o.rift) this.leap(r, c, from, o.rift);
    this.add(c, from, to);
  }

  /** The ravine the bikes leap: open just where the road stops, and the ground up to its lips with the road. */
  private leap(r: Road, c: CaveRoad, from: number, rift: Rift): void {
    const n = c.x.length, pace = c.pace!;
    c.gap = { from: (rift.from - from) / pace, to: (rift.to - from) / pace };
    c.swell = new Float64Array(n);
    for (let i = 0; i < n; i++) c.swell[i] = Math.min(2, Math.max(0, c.y[i] + DECK_UNDER - GROUND_UNDER));
    const mid = (rift.from + rift.to) / 2, slope = (r.at(mid + 5, 0) - r.at(mid - 5, 0)) / 10, slant = 0.07, turn = caveHash(this.seed + 6, Math.round(mid)) < 0.5 ? -1 : 1;
    const i = Math.round((mid - from) / pace / STATION), cx = c.x[i] + (c.left[i] + c.right[i]) / 2, h = Math.atan(slope) + Math.PI / 2 - slant * turn;
    // (short of a road beside that leaps one of its own near here, a split's other half: the two ran on under each other's road, and
    // where they overlapped a road's end stood in the other's ravine on a square block of its own)
    const pts: [number, number][] = [], reach = 520, out = this.reaches(r, mid, reach);
    for (let k = -1; k <= 1.0001; k += 0.01) {
      const along = k * reach;
      if (along < -out[0] || along > out[1]) continue;
      const aside = turn * 0.13 * reach * (Math.sin(k * 3.6) - 3.6 * k * Math.exp(-((k / 0.25) ** 2)) * 0.9);
      pts.push([cx + Math.sin(h) * along + Math.cos(h) * aside, -mid - Math.cos(h) * along + Math.sin(h) * aside]);
    }
    // (half as wide as makes it open just so far along the road, a metre inside each edge of the deck: a wall is not quite upright, RIFT_OPEN)
    const wide = ((rift.to - rift.from - 2) * Math.cos(slant)) / (2 * RIFT_OPEN * Math.cos(Math.atan(slope)));
    const long = out[0] + out[1], short = long < 2 * reach;
    // (how far along it is of its own side, so that it is as wide as it should be where the road is)
    const of = (k: number) => { if (!short) return k; const a = k * long - out[0]; return 0.5 + (0.5 * a) / (a < 0 ? out[0] : out[1]); };
    const ravine = hollowAlong(pts, (k) => wide * (0.35 + 0.65 * Math.sin(Math.PI * Math.min(1, Math.max(0, of(k)))) ** 0.5), 140, { left: 0, right: 0, rough: 0.8 }, mid, short ? [(RIFT_UP * out[0]) / long, (RIFT_UP * out[1]) / long] : undefined);
    this.add(ravine, -Math.max(...ravine.z) - 30, -Math.min(...ravine.z) + 30);
    c.gap.by = ravine.id;
  }

  /** How far to its left and right the ravine across `r` at `mid` runs, metres, `most` at the most. */
  private reaches(r: Road, mid: number, most: number): [number, number] {
    const out: [number, number] = [most, most];
    for (const o of this.roads.roads) {
      if (o === r || o.bare || o.from > mid || o.to < mid || !o.part.some((p) => p.rifts?.some((q) => Math.abs((q.from + q.to) / 2 - mid) < most))) continue;
      const away = o.at(mid, 0) - r.at(mid, 0), k = away < 0 ? 0 : 1;
      out[k] = Math.min(out[k], RIFT_SHARE * Math.abs(away));
    }
    return out;
  }

  /** The hollows beside a road where it is on the middle or over it, on both sides, each made up a while before it could be seen. */
  private hollows(r: Road, g: { hollows: { list: Hollow[]; to: number }[]; bare: number }, known: number): void {
    const seed = this.seed + textHash(r.key);
    while (g.bare + HOLLOW + LOOK <= known && g.bare < r.to) {
      const a = g.bare, b = Math.min(r.to, a + HOLLOW);
      g.bare = b;
      if (b - a < 8) continue;
      for (const [k, side] of [[0, -1], [1, 1]] as const) {
        const s = g.hollows[k];
        while (s.to < b) {
          const n = s.list.length, rnd = (i: number) => caveHash(seed + 31 * side + i, n), at = (p: readonly [number, number] | readonly number[], i: number) => p[0] + (p[1] - p[0]) * rnd(i);
          let pick = rnd(1);
          const kind = HOLLOWS.kinds.find((q) => (pick -= q.share) < 0) ?? HOLLOWS.kinds[0];
          const from = s.to + at(HOLLOWS.apart, 2), half = at(kind.half, 4);
          const long = kind.wander ? at(kind.long, 3) : half * 2 * (1 + 0.9 * rnd(3));
          s.list.push({ from, to: from + long, side, half, deep: at(kind.deep, 5), off: at(kind.off, 6), wander: kind.wander, turn: rnd(7) * 6.28, rim: kind.rim, round: !kind.wander });
          s.to = from + long;
        }
        for (const h of s.list) if (h.from < b && h.to > a) this.hollow(r, h, Math.max(a, h.from), Math.min(b, h.to));
      }
    }
  }
  private hollow(r: Road, h: Hollow, a: number, b: number): void {
    if (b - a < 6) return;
    const n = Math.max(3, Math.round((b - a) / STATION) + 1), step = (b - a) / (n - 1), arr = () => new Float64Array(n);
    const c: CaveRoad = { id: 0, d: a, pace: step / STATION, even: true, x: arr(), y: arr(), z: arr(), heading: arr(), bow: arr(), bank: arr(), left: arr(), right: arr(), bare: { left: h.side < 0 ? h.rim : 0.4, right: h.side > 0 ? h.rim : 0.4, rough: 0.8, runs: true } };
    let deep = 0;
    for (let i = 0; i < n; i++) {
      const d = i === n - 1 ? b : a + i * step, k = (d - h.from) / (h.to - h.from);
      const x = this.middle(r, h, d);
      // (open as far as there is room: gone before any road, and before its own road ends)
      let room = 0;
      for (let q = -LOOK; q <= LOOK; q += 20) room += this.clear(r, h, d + q) ? 1 / 11 : 0;
      const free = smooth(0.5, 1, room) * smooth(0, 120, r.to - d) * smooth(0, 120, d - Math.max(r.from, this.roads.strip + 260));
      const end = h.round ? Math.sqrt(Math.max(0, 1 - (2 * k - 1) ** 2)) : smooth(0, 0.16, k) * (1 - smooth(0.84, 1, k));
      const open = end * free, w = Math.max(2, h.half * (h.round ? open : 0.3 + 0.7 * open));
      c.x[i] = x;
      c.z[i] = -d;
      c.left[i] = -w;
      c.right[i] = w;
      c.y[i] = 3 - (h.deep + 3) * smooth(0.02, 0.6, open);
      deep = Math.min(deep, c.y[i]);
    }
    // (any of it under the ground: a piece left out would end the next in a straight line)
    if (deep < 0) this.add(c, a, b);
  }
  /** a hollow's line at d, across */
  private middle(r: Road, h: Hollow, d: number): number {
    const u = d - h.from;
    // (from the road's middle, half as far again as it is ever wide, so that lanes joining do not shift it)
    return r.at(d, 0) + r.at(d, 5) * this.lane + h.side * (13.5 + h.off + h.half + h.wander * (0.5 + 0.35 * Math.sin(u / 74 + h.turn) + 0.15 * Math.sin(u / 31 - h.turn)));
  }
  /** Whether a hollow has the ground to itself at d. */
  private clear(own: Road, h: Hollow, d: number): boolean {
    if (d < own.from || own.level(d) < 0.999) return d < own.from;
    const x = this.middle(own, h, d), lane = this.lane;
    for (const r of this.roads.roads) {
      if (r.bare) continue;
      if (r.part.some((p) => p.rifts?.some((q) => d > q.from - 260 && d < q.to + 260)) && Math.abs(r.at(d, 0) - x) < 620) return false;
      if (d < r.from || d > r.to || (r === own ? r.level(d) >= 1.3 : r.at(d, 1) - this.roads.ground > HIGH)) continue;
      if (r.at(d, 1) - this.roads.ground < -60) continue;
      const e = r.lanes(d), at = r.at(d, 0);
      if (x + h.half + 20 > at + (e.left - 0.5) * lane && x - h.half - 20 < at + (e.right + 0.5) * lane) return false;
    }
    return true;
  }
}
/** how far out a leapt ravine's wall is at the ground, of its half-width at the floor (caveRock.ts hollow: a superellipse, its roof 2.4 times its depth) */
const RIFT_OPEN = (1 - (1 / 2.4) ** 2.6) ** (1 / 2.6);

/** The rock in the game: its plan followed as the bikes ride, on the page and in the worker alike. */
export class LevelCaves {
  readonly group = new THREE.Group();
  readonly caves: Caves;
  readonly roof = new RoofCrystals();
  /** what the worker has of the rock, for what stands in it or hangs from it */
  rock = new CaveRock(GAME_CAVES, 0);
  private readonly moved = new THREE.Group();
  private plan: CavePlan | null = null;
  private strip = NaN;
  private seed = NaN;
  private readonly todo: CaveRoad[] = [];
  private readonly hang: { x: number; z: number; from: number; h: number }[] = [];
  private hung: RoofCrystal[] = [];
  private shownAt = NaN;
  private readonly stood = new Map<number, Stand>();

  constructor(land: THREE.ShaderMaterial) {
    this.caves = new Caves(land);
    this.moved.matrixAutoUpdate = false;
    this.moved.add(this.caves.group, this.roof.mesh);
    this.group.add(this.moved, this.caves.curtain);
    this.group.name = 'level caves';
    this.group.visible = false;
  }

  reset(): void {
    this.plan = null;
    this.strip = this.seed = NaN;
    this.todo.length = 0;
    this.group.visible = false;
  }
  /** Whether the rock is up: until then the ground is whole. */
  get up(): boolean { return this.plan !== null && this.caves.shown; }
  /** Whether nothing is still to come (for a picture). */
  get whole(): boolean { return !this.plan || (!this.todo.length && this.caves.whole); }

  /** Lay what has come within reach, once the roads are (levelRoads.ts update). */
  update(roads: LevelRoads, seed: number, dist: number, lane: number): void {
    if (!roads.way) { if (this.plan) this.reset(); return; }
    let begun = roads.strip !== this.strip || seed !== this.seed;
    // (hyperspace come again before the last of it is out of sight: the same rock goes on)
    if (begun && this.plan && seed === this.seed && roads.again) { this.strip = roads.strip; begun = false; }
    if (begun) {
      this.strip = roads.strip;
      this.seed = seed;
      this.rock = new CaveRock(GAME_CAVES, seed);
      this.caves.start(GAME_CAVES, seed);
      this.todo.length = this.hang.length = 0;
      this.hung = [];
      this.stood.clear();
      this.shownAt = NaN;
      this.plan = new CavePlan(roads, lane, seed, (r) => this.todo.push(r), (id) => { this.rock.forget(id); this.caves.forget(id); });
    }
    this.plan!.update(dist);
    // (one a frame, so that none is felt: they come 300 m sooner than any rock near them)
    for (let n = begun ? Infinity : 1; n > 0 && this.todo.length; n--) this.give(this.todo.shift()!);
    this.hanging(dist);
  }

  private give(r: CaveRoad): void {
    this.rock.lay(r);
    this.caves.lay(r);
    if (r.bare) return;
    // where crystals may hang, once there is time to look
    for (let i = 6; i < r.x.length; i += 10) {
      const h = caveHash(this.seed + 60, Math.round(r.d + i * STATION) + r.id * 7);
      if (r.y[i] > -45 || h < 0.3) continue;
      this.hang.push({ x: r.x[i] + (caveHash(this.seed + 61, Math.round(-r.z[i]) + r.id) - 0.5) * 124, z: r.z[i], from: r.y[i] + CAVE_CLEAR.up + 1, h });
    }
  }

  private hanging(dist: number): void {
    // (once all the roads near it are laid: one laid after it may open the roof it would hang from)
    const n = this.hang.findIndex((q) => -q.z < dist + HANG_FROM), [p] = n < 0 ? [] : this.hang.splice(n, 1);
    let more = false;
    if (p) {
      const size = 0.75 + 0.75 * ((p.h * 71) % 1), turn = p.h * 9;
      for (const off of HANG_TRIES) {
        const y = hangsAt(this.rock, p.x + off, p.z, p.from, turn, size);
        if (Number.isNaN(y)) continue;
        this.hung.push({ x: p.x + off, y: y + 0.8, z: p.z, turn, size });
        more = true;
        break;
      }
    }
    if (!more && Math.abs(dist - this.shownAt) < 40) return;
    this.shownAt = dist;
    this.hung = this.hung.filter((c) => -c.z > dist - 60);
    this.roof.set(this.hung.filter((c) => -c.z < dist + 960).sort((a, b) => b.z - a.z), Math.round((this.hung[0]?.x ?? 0) / 80) * 80, -Math.round(dist / 80) * 80);
  }

  /**
   * Where a planting stands on the rock: on the land's rise or a cave's floor beside its road, out of sight where a wall or an
   * opening is. Worked out once for each, ever after the same. `lane` across its road, `wide` metres each way it needs.
   */
  stand(id: number, road: Road, roads: LevelRoads, lane: number, d: number, wide: number, tree: boolean): Stand {
    let s = this.stood.get(id);
    if (s) return s;
    const at = roads.place(road, lane, d), y = at.y - roads.ground + GROUND_UNDER, z = -d, rock = this.rock;
    let floor: number;
    let ok = true;
    const under = tree || y > -3;
    if (under) {
      floor = rock.land(at.x, z);
      ok = [[0, 0], [wide, 0], [-wide, 0], [0, wide], [0, -wide]].every(([a, b]) => rock.field(rock.column(at.x + a, z + b), at.x + a, 0, z + b) > 9);
      // (nor on a piece of rock that hangs in the air, and is not drawn)
      if (ok) ok = !pieceAdrift(rock, [Math.round(at.x / CELL), 0, Math.round(z / CELL)], bedrock(rock, at.x, z, CAVE_REACH));
    } else {
      floor = rock.floorAt(at.x, z, y + 7);
      ok = !Number.isNaN(floor) && [-wide, wide].every((a) => { const f = rock.floorAt(at.x + a, z, floor + 5); return Math.abs(f - floor) < 3; });
      if (!ok) floor = y;
    }
    s = { up: floor - y, hidden: !ok };
    this.stood.set(id, s);
    if (this.stood.size > 900) for (const k of [...this.stood.keys()].slice(0, 400)) this.stood.delete(k);
    return s;
  }

  /**
   * Put the rock where the camera sees it: the world slid along by `dist`, across by the way the camera heads (`head`, metres a
   * metre) and `across`, and up by `up`, the ground's height as the camera sees it; `dt` for its light coming up; `leans` where the camera may roll with the top's road, and so see further to the sides.
   */
  frame(cam: THREE.PerspectiveCamera, g: { up: number; head: number; across: number; dist: number; fade: number; tall: number }, dt: number, leans = false): void {
    if (!this.plan) return;
    this.moved.matrix.set(1, 0, g.head, g.head * g.dist - g.across, 0, 1, 0, g.up, 0, 0, 1, g.dist, 0, 0, 0, 1);
    this.moved.matrixWorldNeedsUpdate = true;
    const p = cam.position, z = p.z - g.dist;
    this.caves.update(p.x - g.head * p.z + g.across, p.y - g.up, z, 0, -1, g.tall / (2 * Math.tan(THREE.MathUtils.degToRad(cam.fov / 2))), dt, g.head, Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)) * (Math.max(cam.aspect, 1 / 3) + (leans ? LEAN : 0)));
    this.caves.curtain.position.set(p.x, g.up, p.z);
    this.roof.frame(dt, g.fade);
    this.roof.mesh.visible = this.up;
    this.group.visible = true;
  }
  /** A point of the rock's world, as it stands in the view (jumpWatch.ts). */
  toView(p: THREE.Vector3): THREE.Vector3 { return p.applyMatrix4(this.moved.matrix); }
  /** how far its light has come up, 0 to 1 */
  get lit(): number { return this.caves.material.uniforms.uLit.value as number; }
  /** The kind of cave d metres along (for frames and the debug text). */
  kind(d: number): string { const [a, b, k] = kindAt(GAME_CAVES, this.seed || 0, d); return k < 0.5 ? a : b; }
  /** how far out the rock is drawn in the ground's place, metres */
  get near(): number { return this.up ? CAVE_FAR + 5 : 0; }
}
