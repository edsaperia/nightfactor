/**
 * Hyperspace's rules (docs/HYPERSPACE.md): where the strip starts and ends, its speed, its road (the calm entry growing to
 * its width, splits and merges with an arch over each split's wider half, the calm exit back to the city's), and what of
 * the city's it clears away. Its obstacles, the crystal trees, are in hyperspaceTrees.ts; sim.ts calls both from its step.
 * An arch is paid as a jump ramp is, in sim.ts (jumpRamps).
 */
import { RIFT_HOLD, RIFT_SPEED } from './rifts';
import { citySpeed } from './citySpeed';
import { crossingReach } from './crossings';
import { MAX_SCORE, nextPrime } from './primes';
import { chance, rand, range } from './rng';
import { roadAt, TOP_LEVEL, type RoadJoin, type RoadSegment } from './road';
import { ARCH_OFF_MERGE } from './hyperspaceLevels';
import { inRampLanes } from './rampLanes';
import { tuning as defaultTuning, type Tuning } from './tuning';
import type { Obstacle, Ramp, SimState } from './sim';

/** a pole's own length either way, metres (sim.ts OBSTACLE_SHAPE) */
export const POLE_HALF_LENGTH = 0.6;

/** A stretch of the critical strip. */
export interface Stretch {
  from: number;
  to: number;
  wipe?: boolean;
  /** on the levels: a crash called it off before its start (which stays past its end, so it holds nothing); kept until this time, for the drawing to fade what was in sight of it */
  calledOff?: number;
  /** its entry is calm up to here: no split and no pole, the road growing at its edges (tuning.hyperspaceQuietSeconds) */
  quietTo?: number;
  /** from here to the end its exit is calm: no split, merge, arch or pole (tuning.archExitCalmSeconds) */
  calmFrom?: number;
}

/**
 * Metres either side of hyperspace kept free of river crossings: beyond the 320 m over which the city sinks before
 * its start and the 260 m it takes to come back after its end (src/render/hyperspace.ts THIN_IN, THIN_OUT).
 */
export const HYPERSPACE_VOID = 400;

/** Whether d metres along is in the critical strip. */
export function inHyperspace(s: Pick<SimState, 'hyperspace'>, d: number): boolean {
  for (const x of s.hyperspace) if (d >= x.from && d < x.to) return true;
  return false;
}

/** Whether anything from d0 to d1 metres along comes within HYPERSPACE_VOID of a stretch of hyperspace. */
export function nearHyperspace(s: Pick<SimState, 'hyperspace'>, d0: number, d1: number): boolean {
  return s.hyperspace.some((x) => d1 > x.from - HYPERSPACE_VOID && d0 < x.to + HYPERSPACE_VOID);
}

/** The largest power of two below `enter` (the number where hyperspace begins): where the /hyperspace page starts you. */
export function belowHyperspace(enter: number): number {
  let p = 2;
  while (p * 2 < enter) p *= 2;
  return p;
}

/** The first prime past `enter`: one bike, just where hyperspace begins (`?hyperspace=first`; 10,000,000,019 past ten billion). */
export const firstInHyperspace = (enter: number): number => nextPrime(Math.floor(enter));

/**
 * The speed the bikes aim for on the number n: in the city, the city's curve (src/sim/citySpeed.ts: Ed, 2026-12-06,
 * startSpeed + k ln(n / 2), k about 5.95, no cap; flattened about 10% at the top from rules 25, question 626); past
 * hyperspaceEnter, hyperspace's own. Below 2 (no bikes, after a wipeout) it is the starting speed.
 */
export function targetSpeed(n: number, t: Tuning = defaultTuning): number {
  if (n >= t.hyperspaceEnter) return hyperspaceSpeedAt(n, t);
  return citySpeed(n, t);
}

/**
 * The speed the bikes are easing towards now: the number's (targetSpeed), or, in a hyperspace strip the number has
 * fallen back below its start, hyperspace's entry speed. (The cruise bot, src/cruise.ts, reads it too.)
 */
export function aimSpeed(s: Pick<SimState, 'score' | 'dist' | 'hyperspace'> & Partial<Pick<SimState, 'road'>>, t: Tuning = defaultTuning): number {
  const aim = aimAt(s, t);
  // (a ravine is never leapt slowly, however the number has fallen: rifts.ts)
  const rift = s.road?.flatMap((r) => r.rifts ?? []).find((r) => r.to > s.dist && r.from < s.dist + RIFT_HOLD);
  return rift && s.hyperspace.some((x) => !x.wipe && x.to > rift.to && x.from < rift.from) ? Math.max(aim, RIFT_SPEED * rift.speed) : aim;
}
function aimAt(s: Pick<SimState, 'score' | 'dist' | 'hyperspace'>, t: Tuning): number {
  return s.score < t.hyperspaceEnter && s.score >= t.hyperspaceLeave && inHyperspace(s, s.dist)
    ? t.hyperspaceSpeedEntry : targetSpeed(s.score, t);
}

/** Hyperspace's own speed at the number n: entry speed at hyperspaceEnter, final at MAX_SCORE. */
export function hyperspaceSpeedAt(n: number, t: Tuning = defaultTuning): number {
  const p = Math.max(0, Math.min(1, Math.log(Math.max(n, t.hyperspaceEnter) / t.hyperspaceEnter) / Math.log(MAX_SCORE / t.hyperspaceEnter)));
  const a = t.hyperspaceSpeedEntry;
  const b = t.hyperspaceSpeedFinal;
  return t.hyperspaceSpeedShape >= 0.5 ? a + (b - a) * p : a * Math.pow(b / a, p);
}

/** the longest the formation takes to slide to its lane in hyperspace, however many lanes away */
export const HYPERSPACE_SLIDE_MAX = 0.3;

/** once the strip's end is placed: a split further ahead than this never comes (metres) */
const ARCH_SPLIT_KEEP = 150;

/** ... and a merge still ahead comes no later than this far on (metres) */
const ARCH_MERGE_SOON = 300;

/** Whether the number is high enough for hyperspace but its start waits for the city's last obstacles to be passed: no more are placed (tuning.hyperspaceClear, rules 33). */
export function awaitingHyperspace(s: SimState, t: Tuning): boolean {
  return t.hyperspace && t.hyperspaceClear && s.alive && s.score >= t.hyperspaceEnter && s.hyperspace[s.hyperspace.length - 1]?.to !== Infinity;
}
/** Whether anything that could cost the riders a bike is still ahead: a thing to hit (not a rider quicker than they are, who is never passed), more of a cone column or market, a fork, or the road narrowing. */
function cityAhead(s: SimState): boolean {
  return s.obstacles.some((o) => !o.passed && o.d > s.dist && o.v < s.speed) || s.walls.some((w) => w.d > s.dist)
    || (s.cones?.clearTo ?? 0) > s.dist || (s.market?.clearTo ?? 0) > s.dist
    || (s.fork?.d ?? 0) > s.dist || s.road.some((r) => r.d > s.dist && (r.left > s.roadLeft || r.right < s.roadRight));
}

/**
 * Place where the critical strip starts and ends (tuning.hyperspace). The number reaching hyperspaceEnter places
 * a start hyperspaceAhead metres on (and at least hyperspaceCityGap past the last strip's end); falling below
 * hyperspaceLeave places the end hyperspaceEndSeconds of riding on at the new number's speed, never under hyperspaceEndMin
 * (and at least hyperspaceMinLength after the start). Decided once, never moved.
 */
export function planHyperspace(s: SimState, t: Tuning): void {
  if (s.hyperspace.length && s.hyperspace[0].to < s.dist - 1500) s.hyperspace.shift();
  if (s.hyperspace.some((x) => x.calledOff! < s.time)) s.hyperspace = s.hyperspace.filter((x) => !(x.calledOff! < s.time));
  if (!s.alive) return;
  const last = s.hyperspace[s.hyperspace.length - 1];
  if (last && last.to === Infinity) {
    if (s.score < t.hyperspaceLeave) {
      // In time, not metres (Ed, 2026-12-07, question 480): about hyperspaceEndSeconds of riding on at the speed the
      // new number gives (the bikes ease down to it in a fraction of a second), never under hyperspaceEndMin; so a big fall
      // no longer leaves twenty seconds of hyperspace at a crawl. (At least hyperspaceMinLength after the start, as ever.)
      let end = s.dist + Math.max(t.hyperspaceEndMin, targetSpeed(s.score, t) * t.hyperspaceEndSeconds);
      // The strip ends whole: no split or merge beyond its last calm stretch. A split not yet close never
      // comes (its arch with it); a merge still ahead, a pending split's or one already taken, is brought nearer; and the
      // end is beyond it and a calm last stretch with nothing on it.
      const calmLen = t.archExitCalmSeconds * targetSpeed(s.score, t);
      if (t.hyperLevels) { endLevels(s, t, last, end); return; }
      const soon = s.dist + ARCH_MERGE_SOON;
      let merge = -Infinity;
      if (s.fork?.free && s.fork.d > s.dist + ARCH_SPLIT_KEEP) {
        const f = s.fork;
        // (its arch with it; on the levels, any beyond it, which stood on one of its halves)
        s.ramps = s.ramps.filter((r) => !(r.arch && !r.passed && (t.hyperLevels ? r.d > f.d : Math.abs(r.d - (f.d - t.archBefore)) < 1e-6)));
        s.fork = null;
      }
      if (s.fork) {
        merge = s.fork.joinD = Math.min(s.fork.joinD, Math.max(s.fork.d + ARCH_MERGE_SOON, soon));
      } else {
        const ahead = s.aux.filter((a) => a.kind === 'join' && a.d > s.dist).map((a) => a.d);
        if (ahead.length) {
          const was = Math.max(...ahead);
          merge = Math.min(was, soon);
          for (const r of s.road) if (r.d === was) r.d = merge;
          for (const a of s.aux) {
            if (a.kind === 'join' && a.d === was) a.d = merge;
            if (a.joined?.d === was) a.joined.d = merge;
          }
        }
      }
      end = Math.max(end, merge + 50 + calmLen);
      last.to = Math.max(last.from + t.hyperspaceMinLength, end);
      last.calmFrom = last.to - calmLen;
      if (!s.fork) {
        s.nextForkD = Math.max(s.nextForkD, last.to + 301);
        closeForExit(s, last);
      }
      narrowToCity(s, last.to);
      // Poles already placed beyond the end would stand in the city, where nothing draws them: they are taken away (the
      // drawing fades them out), and the city's rows are placed afresh from the end on.
      dropStrayArches(s);
      // (and on the levels none in the calm exit, nor over a merge brought nearer)
      if (t.hyperLevels) s.ramps = s.ramps.filter((r) => !r.arch || r.passed || (r.d < last.calmFrom! && !(r.d > merge - ARCH_OFF_MERGE[0] && r.d < merge + ARCH_OFF_MERGE[1])));
      const beyond = (o: Obstacle) => o.kind === 'pole' && o.d >= last.calmFrom!;
      if (s.obstacles.some(beyond)) s.obstacles = s.obstacles.filter((o) => !beyond(o));
      if (s.offRoad.some(beyond)) s.offRoad = s.offRoad.filter((o) => !beyond(o));
      if (s.nextRowD > last.to) s.nextRowD = last.to + t.rowJitter + 1;
    }
  } else if (awaitingHyperspace(s, t) && cityAhead(s)) {
    // (no city jump ramp either, as below)
    if (s.ramps.some((r) => !r.passed)) s.ramps = s.ramps.filter((r) => r.passed);
  } else if (s.score >= t.hyperspaceEnter) {
    // (on the levels, whose roads are never seen to change, beyond where they are first seen)
    let from = Math.max(s.dist + (t.hyperLevels ? Math.max(t.hyperspaceAhead, LEVELS_AHEAD) : t.hyperspaceAhead), last ? last.to + t.hyperspaceCityGap : -Infinity);
    // A river crossing already planned stays as it is (anything placed before the start does): hyperspace starts beyond
    // it, its city built up again first.
    for (const c of s.crossings) {
      const b = crossingReach(c)[1];
      if (b > from - HYPERSPACE_VOID) from = b + HYPERSPACE_VOID;
    }
    // A cone column already begun stays as it is: hyperspace starts beyond it.
    if (s.cones && s.cones.clearTo > from - HYPERSPACE_VOID) from = s.cones.clearTo + HYPERSPACE_VOID;
    if (s.market && s.market.clearTo > from - HYPERSPACE_VOID) from = s.market.clearTo + HYPERSPACE_VOID;
    // A fork already planned stays as it is: hyperspace starts beyond its merge.
    if (s.fork && s.fork.joinD + 300 > from - HYPERSPACE_VOID) from = s.fork.joinD + 300 + HYPERSPACE_VOID;
    // Its entry is calm for hyperspaceQuietSeconds of riding: no split, no pole.
    const quietTo = from + t.hyperspaceQuietSeconds * targetSpeed(s.score, t);
    const x: Stretch = { from, to: Infinity, quietTo };
    s.hyperspace.push(x);
    // (and no city row between here and it: tuning.hyperspaceClear)
    if (t.hyperspaceClear) s.nextRowD = Math.max(s.nextRowD, from);
    // No city jump ramp before it (Ed, 2026-12-10, question 568: "we should move the threshold until this doesn't happen
    // anymore"): one not yet passed that stands before the start is taken away (rampAllowedFrom stands none there), so the
    // ceiling can never be pushed (nor reached) in the city: a jump multiplies the number by at most n^0.585 (2^k to 3^k),
    // so from below hyperspaceEnter it lands below 2^53 - 1 (test/cityCeiling.test.ts). None in the strip either.
    s.ramps = s.ramps.filter((r) => r.passed);
    // The road grows to archMaxLanes over the calm entry, a lane at a time at its edges (Ed, 2026-12-11: "Widen to the max
    // width during the quiet period (just gradually add lanes at the edges - don't merge them in)").
    widenAtEntry(s, t, x);
  }
}

/**
 * The end placed on hyperspace's levels: as soon as ever (`end`), but nothing before it is changed, for it is all in sight
 * (Ed, 2026-12-22: "we just don't want things to change while we can see them"). A split it would come after is called off
 * with the end just short of it, or, too near for that, ridden, and the end is past its merge, as it is past a merge already
 * ahead. What stands before the end stays; the road goes back to the city's width beyond it.
 */
function endLevels(s: SimState, t: Tuning, x: Stretch, end: number): void {
  end = Math.max(end, x.from + t.hyperspaceMinLength);
  const f = s.fork?.free ? s.fork : null;
  // (never so near that the city is there at once: from about two thirds of the way)
  const least = Math.max(s.dist + Math.max(t.hyperspaceEndMin, LEVEL_END_LEAST * (end - s.dist)), x.from + t.hyperspaceMinLength);
  if (f && f.d - LEVEL_END_SHORT >= least) {
    end = Math.min(end, f.d - LEVEL_END_SHORT);
    s.fork = null;
  } else if (f) {
    end = Math.max(end, f.joinD + LEVEL_END_PAST);
    delete f.next;
  }
  for (const a of s.aux) if (a.kind === 'join' && a.d > s.dist) end = Math.max(end, a.d + LEVEL_END_PAST);
  // (nor over a ravine to leap, nor just before or after one)
  for (const r of s.road.flatMap((g) => g.rifts ?? [])) if (r.to > s.dist && end > r.from - LEVEL_END_RIFT[0] && end < r.to + LEVEL_END_RIFT[1]) {
    const before = r.from - LEVEL_END_RIFT[0];
    end = before >= least ? before : r.to + LEVEL_END_RIFT[1];
  }
  x.to = x.calmFrom = end;
  if (!s.fork) {
    s.nextForkD = Math.max(s.nextForkD, end + 301);
    closePastEnd(s, x);
  }
  dropStrayArches(s);
  const beyond = (o: Obstacle) => o.kind === 'pole' && o.d >= end;
  s.obstacles = s.obstacles.filter((o) => !beyond(o));
  s.offRoad = s.offRoad.filter((o) => !beyond(o));
  s.plantings = s.plantings?.filter((pl) => pl.d < end);
  if (s.nextRowD > end) s.nextRowD = rowsFrom(s, t, end);
}
/** metres past hyperspace's end over which the city comes back (the drawing's THIN_OUT, src/render/hyperspaceParts.ts) */
export const CITY_BACK = 260;
/**
 * Where the city's next row may stand, one being due at `d`: on the levels never in the stretch past hyperspace's end where the
 * city is still coming back, for what stood there showed only about a second before it was reached. Anywhere else, `d`.
 */
export function rowsFrom(s: Pick<SimState, 'hyperspace'>, t: Tuning, d: number): number {
  if (t.hyperLevels) for (const x of s.hyperspace) if (!x.wipe && d >= x.to && d < x.to + CITY_BACK + t.rowJitter + 1) return x.to + CITY_BACK + t.rowJitter + 1;
  return d;
}
/** metres ahead hyperspace on its levels is placed: past where any of it is first seen */
const LEVELS_AHEAD = 1000;
/** On the levels: the road back to the city's width, a lane at a time, over the first metres past hyperspace's end (at once when no split is still ahead, or as the last is taken). */
export function closePastEnd(s: SimState, x: Stretch): void {
  // (the road of the next stretch, if it is placed already, stays as it is)
  const next = s.hyperspace.find((z) => z.from > x.to)?.from ?? Infinity;
  const kept = s.road.filter((r) => r.d >= next);
  s.road = s.road.filter((r) => r.d < next);
  closeForExit(s, x, LEVEL_CLOSES);
  narrowToCity(s, x.to + LEVEL_CLOSES);
  s.road.push(...kept);
}
const LEVEL_CLOSES = 300;
/** metres before a split called off, and past a merge, hyperspace's end may be */
const LEVEL_END_SHORT = 10;
const LEVEL_END_PAST = 60;
/** ... and never this near a ravine across the road, before it and past it */
const LEVEL_END_RIFT: readonly [number, number] = [300, 140];
const LEVEL_END_LEAST = 0.65;

/** Hyperspace begun `ahead` metres on with its calm entry cut to `quiet` seconds (`?hyperspace=soon`, for trying it out; not the game's own way in). */
export function hyperspaceSoon(s: SimState, t: Tuning, ahead: number, quiet: number): void {
  const from = s.dist + ahead;
  const x: Stretch = { from, to: Infinity, quietTo: from + quiet * targetSpeed(s.score, t) };
  s.hyperspace = [x];
  widenAtEntry(s, t, x);
}

/** An arch is the strip's alone: one left outside it, its end placed or a wipeout cutting it short, is gone. */
function dropStrayArches(s: SimState): void {
  if (s.ramps.some((r) => r.arch && !r.passed && !inHyperspace(s, r.d))) s.ramps = s.ramps.filter((r) => !r.arch || r.passed || inHyperspace(s, r.d));
}

/**
 * The road grows to archMaxLanes over the strip's calm entry, a lane at a time, evenly spaced from the strip's start to
 * the calm's end, alternately on the right and the left (Ed, 2026-12-09: "The ribbon gets wider instantly ... this should
 * happen gradually over the quiet 8 seconds").
 */
export function widenAtEntry(s: SimState, t: Tuning, x: Stretch): void {
  const most = t.archMaxLanes;
  const from = x.from;
  const to = Math.max(from + 1, x.quietTo!);
  const at = roadAt(s, from);
  const add = Math.max(0, most - (at.right - at.left + 1));
  // where each lane grows, and how many have grown by d
  const steps = Array.from({ length: add }, (_, i) => from + ((i + 0.5) / add) * (to - from));
  const grown = (d: number) => (d >= to ? Infinity : steps.filter((e) => e <= d).length);
  // (within the corridor and as much either side of it as the most lanes need)
  const over = Math.max(0, Math.ceil((most - (s.corridorRight - s.corridorLeft + 1)) / 2));
  const widen = (r: RoadSegment): RoadSegment => {
    const need = Math.min(most, r.right - r.left + 1 + grown(r.d));
    const more = Math.max(0, need - (r.right - r.left + 1));
    const width = Math.max(need, r.right - r.left + 1);
    const left = Math.max(s.corridorLeft - over, Math.min(s.corridorRight + over - width + 1, r.left - Math.floor(more / 2)));
    return { ...r, left, right: left + width - 1 };
  };
  const later = s.road.filter((r) => r.d > from);
  const marks = [...new Set([...steps, ...later.map((r) => r.d)])].filter((d) => d > from).sort((p, q) => p - q);
  s.road = [...s.road.filter((r) => r.d < from), widen({ ...at, d: from }), ...marks.map((d) => widen({ ...roadAt(s, d), d }))];
  // (on the levels: no ravine of the last stretch's, laid past where it ended, is on this one's road, which has none before its first split)
  // (nor, now that it is placed later, on the city's road before it)
  const past = t.hyperspaceClear ? s.dist : from;
  if (s.road.some((r) => r.rifts)) s.road = s.road.map((r) => (r.rifts?.some((q) => q.to > past) ? { ...r, rifts: r.rifts.filter((q) => q.to <= past) } : r));
}

/**
 * Hyperspace's calm (Ed, 2026-12-11, "Make the entry and exit calm; no obstacles or forks"): where a calm stretch that d0 to d1
 * overlaps ends, or null if none does. Each strip's entry, from a little before it to its quiet start's end, and, once
 * its end is placed, its exit, from archExitCalmSeconds of riding before the end to a little after it.
 */
export function calmZoneEnd(s: SimState, d0: number, d1: number): number | null {
  let end: number | null = null;
  for (const x of s.hyperspace) {
    if (x.calledOff) continue;
    const zones: [number, number][] = [[x.from - 300, (x.quietTo ?? x.from) + 100]];
    if (x.to !== Infinity) zones.push([x.calmFrom ?? x.to, x.to + 300]);
    for (const [a, b] of zones) if (d1 > a && d0 < b) end = Math.max(end ?? -Infinity, b);
  }
  return end;
}

/** the least the strip's road runs on whole between a merge and the next split (metres; a fork is never planned nearer a change of the road) */
const ARCH_SETTLE = 200;

/**
 * A split in the strip, `d` metres along `road` (Ed, 2026-12-11: "It splits and joins like the city road"), its merge after
 * it, and the arch over its wider half. The numbers are drawn in the order the city's fork draws them.
 */
export function planSplit(s: SimState, t: Tuning, road: RoadSegment, d: number): void {
  // Never an arch as wide as the last one scored until another width is scored (Ed, 2026-12-12): the split falls where its
  // wider half is some other width, wherever it can (the one random number either way).
  const places: number[] = [];
  for (let b = road.left + 1; b <= road.right - 2; b++) places.push(b);
  const widerAt = (b: number) => Math.max(b - road.left + 1, road.right - b);
  const fresh = places.filter((b) => widerAt(b) !== s.archScored);
  const from = fresh.length ? fresh : places;
  const boundary = from[Math.floor(rand(s.rng) * from.length)];
  // (the city's gap to its next fork, drawn and not used)
  rand(s.rng);
  // The strip's splits come at varied gaps (Ed, 2026-12-12: "I want the frequency to vary ... You should only ever see one
  // arch on screen at a time"): from this split to the next, anything from archGapMin (further than an arch is drawn from)
  // to archGapMax; its merge comes first, after the branch not taken is out of sight, and the road runs on whole for at
  // least ARCH_SETTLE before it splits again.
  const gap = range(s.rng, t.archGapMin, t.archGapMax);
  const merge = Math.min(range(s.rng, t.archMergeMin, t.archMergeMax), gap - ARCH_SETTLE);
  s.forkGap = gap - merge;
  // A half changes no level here (Ed, 2026-12-08: "a broken ribbon 'overpass' falling to a lower level ... shouldn't be in
  // there"). The city's numbers for which half does, and which way, are drawn all the same.
  if (road.level > 0 && road.level < TOP_LEVEL) chance(s.rng, 0.5);
  const ramp = chance(s.rng, 0.5) ? 'left' as const : 'right' as const;
  // A split is free of the corridor: the road may go anywhere across the floor, and the corridor follows it (splitTaken), so
  // the city is built round wherever the road leaves the strip (Ed, 2026-12-11: "Can't we rebase onto the lanes we have?").
  // Its merge comes in from either side, and always brings the road back to archMergeTo lanes, 7 to 9 (Ed, 2026-12-12: "we
  // should set a minimum size for the merge so that the road width stays wide, I suggest that it's always 7-9 lanes after a
  // merge, and we don't let 2 or 3 width arches appear"): a road that wide never splits with a wider half under 4.
  const joinFor = (width: number): RoadJoin => {
    const side: -1 | 1 = chance(s.rng, 0.5) ? -1 : 1;
    rand(s.rng); // (the city's draw of a merge's width)
    const least = Math.max(t.archMergeTo[0], width + 1);
    const to = least + Math.floor(rand(s.rng) * (Math.max(least, t.archMergeTo[1]) - least + 1));
    return { side, lanes: to - width };
  };
  const wl = boundary - road.left + 1;
  const wr = road.right - boundary;
  s.fork = {
    d, joinD: d + merge, left: road.left, right: road.right, boundary, level: road.level, ramp, rampTo: road.level,
    joins: { left: joinFor(wl), right: joinFor(wr) }, free: true,
  };
  if (!t.forkMajority) s.fork.byLead = true;
  else if (t.forkLarger) s.fork.byLarger = true;
  // The arch over its wider half's mouth (on a tie, either); none where every split there would make one of the width last
  // scored, a road too narrow for another.
  if (Math.max(wl, wr) === s.archScored) return;
  const left = wl > wr || (wl === wr && chance(s.rng, 0.5));
  s.ramps.push({
    id: s.nextId++, lane: left ? road.left : boundary + 1, d: d - t.archBefore, runup: 0, passed: false,
    span: left ? wl : wr, arch: true, pace: Math.max(s.speed, targetSpeed(s.score, t)),
  });
  s.ramps.sort((x, y) => x.d - y.d);
  // nothing already placed in its lanes over its clear stretch
  s.obstacles = s.obstacles.filter((o) => !inArchClear(s, t, o.lane, o.d));
}

/** A split has been taken, its half the road, `joined` where its merge will be: the corridor moves to lie round it, and a strip ending ahead closes for its exit. */
export function splitTaken(s: SimState, joined: RoadSegment, levels = false): void {
  rebaseCorridor(s, joined);
  // (on the levels, past the end: closePastEnd)
  if (!levels) for (const x of s.hyperspace) if (x.to !== Infinity && x.to > s.dist && x.calmFrom !== undefined) closeForExit(s, x);
}

/**
 * Is (lane, d) in an arch's clear stretch: its lanes from archClearBeforeSeconds of riding
 * before it to archClearSeconds after (Ed, 2026-12-11: "The important fairness measure is poles immediately after arches;
 * if you fill an archway you shouldn't crash before you have time to change"). The riding is at its pace (the speed
 * when it was placed) or the number's, whichever is faster; a pole's own length either side.
 */
export function inArchClear(s: SimState, t: Tuning, lane: number, d: number): boolean {
  for (const r of s.ramps) {
    if (!r.arch || r.away !== undefined || !inRampLanes(r, lane, 0.6)) continue;
    const v = Math.max(r.pace ?? 0, s.speed, targetSpeed(s.score, t));
    const pad = POLE_HALF_LENGTH + 1;
    if (d > r.d - t.archClearBeforeSeconds * v - pad && d < r.d + t.archClearSeconds * v + pad) return true;
  }
  return false;
}

/**
 * Move the corridor (the lanes the city's road keeps within) to lie round a road, as near its middle as whole lanes
 * allow, its width unchanged. The corridor is only numbers to the rules; the drawing slides the city's frame across
 * to it while the city is out of sight (view.ts laneShift).
 */
function rebaseCorridor(s: SimState, r: { left: number; right: number }): void {
  // (a road wider than the corridor, as the strip's may be, overhangs it evenly)
  const room = s.corridorRight - s.corridorLeft + 1;
  const left = r.left - Math.floor((room - (r.right - r.left + 1)) / 2);
  s.corridorLeft = left;
  s.corridorRight = left + room - 1;
}

/**
 * The strip's calm exit takes the road back to the city's width (Ed, 2026-12-11: "pull the outer hyperspace
 * lanes in and shunt the bikers towards the middle during the leaving hyperspace transition"): each lane the road has
 * outside the corridor closes in turn, from the edges, evenly over the first four fifths of the calm stretch, as the
 * calm entry opened them. The formation is pushed in as at any narrowing (fitToRoad). Called once the end is placed and
 * no split is still to be taken.
 */
function closeForExit(s: SimState, x: Stretch, past = 0): void {
  // (on the levels, `past` its end)
  const from = past ? x.to : x.calmFrom!;
  const at = roadAt(s, from);
  let nl = Math.max(0, s.corridorLeft - at.left);
  let nr = Math.max(0, at.right - s.corridorRight);
  const n = nl + nr;
  if (!n || s.road.some((r) => r.d > from)) return;
  const span = (past || x.to - from) * 0.8;
  let { left, right } = at;
  for (let i = 0; i < n; i++) {
    if (nl > 0 && (nl >= nr)) { left++; nl--; } else { right--; nr--; }
    s.road.push({ ...at, d: from + ((i + 0.5) / n) * span, left, right });
  }
}

/**
 * From d on, the road goes back within the city's corridor (hyperspace may have widened it past it, to
 * archMaxLanes): a stretch starting at d, as the road there but no wider than the corridor, and every later stretch
 * held within it too. Where hyperspace ends, and at a wipeout. Nothing changes if the road is within it already.
 */
export function narrowToCity(s: SimState, d: number): void {
  // (a free split still ahead settles the corridor itself when it is taken: takeFork)
  if (s.fork?.free) return;
  const within = (r: RoadSegment) => r.left >= s.corridorLeft && r.right <= s.corridorRight;
  const at = roadAt(s, d);
  const later = s.road.filter((r) => r.d > d);
  if (within(at) && later.every(within)) return;
  const clamp = (r: RoadSegment): RoadSegment => {
    if (r.left >= s.corridorLeft && r.right <= s.corridorRight) return r;
    // As many lanes as fit (a road wider than the corridor in hyperspace can leave a road mostly outside the room: it slides
    // back in rather than being cut down to a sliver), never fewer than minLanes where the room allows.
    const room = s.corridorRight - s.corridorLeft + 1;
    const w = Math.min(room, Math.max(r.right - r.left + 1, Math.min(room, 2)));
    const left = Math.max(s.corridorLeft, Math.min(s.corridorRight - w + 1, r.left));
    return { ...r, left, right: left + w - 1 };
  };
  s.road = [...s.road.filter((r) => r.d < d), clamp({ ...at, d }), ...later.filter((r) => r.d > d).map(clamp)];
  if (s.fork) {
    const f = s.fork;
    if (f.left < s.corridorLeft || f.right > s.corridorRight) {
      f.left = Math.max(f.left, s.corridorLeft);
      f.right = Math.min(f.right, s.corridorRight);
      f.boundary = Math.max(f.left + 1, Math.min(f.right - 2, f.boundary));
    }
  }
}

/** seconds a stretch called off by a crash is kept: as long as its fade can take (src/render/hyperspaceParts.ts WIPE_FADE, and the wait for the road to settle) */
const CALLED_OFF = 4;

/** A wipeout ends hyperspace where the bikes crashed (and any planned beyond is forgotten): the new 2 rides in the city. */
export function endAtWipeout(s: SimState, t: Tuning): void {
  if (!s.hyperspace.length) return;
  if (t.hyperLevels) for (const x of s.hyperspace) if (x.from > s.dist) x.calledOff = s.time + CALLED_OFF;
  s.hyperspace = s.hyperspace.filter((x) => x.from <= s.dist || x.calledOff);
  for (const x of s.hyperspace) if (x.to > s.dist) { x.to = s.dist; x.wipe = true; }
  // (a free split still ahead is a city fork now: each merge from the side with more room in the corridor, and no wider)
  if (s.fork?.free) {
    const f = s.fork;
    delete f.free;
    delete f.gap;
    delete f.next;
    narrowToCity(s, s.dist + 30);
    for (const [j, l, r] of [[f.joins.left, f.left, f.boundary], [f.joins.right, f.boundary + 1, f.right]] as const) {
      const roomLeft = l - s.corridorLeft, roomRight = s.corridorRight - r;
      j.side = roomLeft > roomRight ? -1 : 1;
      j.lanes = Math.max(1, Math.min(j.lanes, Math.max(roomLeft, roomRight), t.maxLanes - (r - l + 1)));
    }
  }
  narrowToCity(s, s.dist + 30);
  dropStrayArches(s);
}

/**
 * Nothing of the city's on the strip's ribbon, from archEntryClear before it (Ed, 2026-12-12): what is already there, or
 * rides in, is a ghost from then on (it hits nothing, and the drawing fades it away); its jump ramps still ahead there,
 * placed before the strip was, are taken away (one being jumped is left to land its bikes), and its smash walls are done with.
 */
export function clearStrip(s: SimState, t: Tuning): void {
  if (!s.hyperspace.length) return;
  const strip = (d: number) => s.hyperspace.some((x) => d >= x.from - t.archEntryClear && d < x.to);
  for (const o of s.obstacles) if (!o.ghost && o.kind !== 'pole' && strip(o.d)) o.ghost = true;
  const gone = (r: Ramp) => !r.arch && !r.passed && r.d > s.dist && strip(r.d);
  if (s.ramps.some(gone)) s.ramps = s.ramps.filter((r) => !gone(r));
  for (const w of s.walls) if (!w.done && w.d > s.dist && strip(w.d)) w.done = true;
}

/**
 * Hyperspace stands no rows: its obstacles are the wave's trees (plantTrees). But a row there still draws the random
 * numbers it drew when it was filled with scattered poles (docs/HYPERSPACE-IDEAS.md): since the splits and arches
 * (rules 23) every run has drawn them and stood nothing, and every number after them in a seeded run (the next split,
 * the city's rows once out) depends on how many were drawn. So they are drawn and thrown away, for each road (each half
 * of a split): the blocked lanes' one, the corridor's one, the shuffle's one a lane, the count's one, then one a pole.
 */
export function stripRowDice(s: SimState, t: Tuning, branches: readonly RoadSegment[], d0: number, d1: number, speed: number): void {
  const skip = (n: number) => { for (let i = 0; i < n; i++) rand(s.rng); };
  for (const road of branches) {
    const lanes = road.right - road.left + 1;
    const others = lanes - Math.max(1, Math.min(lanes - 1, s.alive ? s.factors.length : 1));
    skip(2 + lanes - 1);
    const poles = Math.floor(others * 0.65 * Math.min(1, targetSpeed(1e9, t) / Math.max(1, speed)) * 0.2 + rand(s.rng));
    const strip = s.hyperspace.find((x) => d1 >= x.from && d1 < x.to);
    const start = Math.max(d0, strip ? strip.quietTo ?? strip.from : d0, s.clearRoadTo + 10, branches.length > 1 && s.fork ? s.fork.d + 2 : -Infinity);
    if (d1 > start && others > 0) skip(poles);
  }
}
