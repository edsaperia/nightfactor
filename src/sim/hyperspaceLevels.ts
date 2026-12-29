/**
 * Hyperspace on three levels (rules 31, tuning.hyperLevels; docs/HYPERSPACE.md, "Three levels"): the road runs on the
 * ground, the middle or the top as the city's does, each level with its own obstacle; at half of the splits one half climbs or
 * dives to the next; and arches stand anywhere, apart from the splits. What each level is to the rules is one table,
 * LEVEL_RULES; how each is drawn is the drawing's table (src/render/levelLook.ts).
 */
import { inArchClear, targetSpeed } from './hyperspace';
import { climbAt, CREST_OVER, LEVEL_RAMP_START, levelRamp, seenFrom, STOREY, WANDER } from './levelRamps';
import { MAX_SCORE } from './primes';
import { chance, rand, range } from './rng';
import { planRifts, RIFT_LEAP } from './rifts';
import { type Fork, forkBranches, roadAt, TOP_LEVEL, type RoadJoin, type RoadSegment } from './road';
import type { Tuning } from './tuning';
import type { SimState } from './sim';

/** what stands in the lanes on a level: each a pole to the rules (no number, unsmashable) */
export type LevelObstacle = 'crystals' | 'tree' | 'bolt';

export interface LevelRules {
  name: string;
  /** what stands in its lanes */
  obstacle: LevelObstacle;
  /** the wave's points beside the road stand the same thing there, as scenery */
  scenery: boolean;
  /** how many lanes wide what stands there is, the least and the most, each its own; null: as wide as a tree's trunk is at that number (trunkLanes) */
  wide: readonly [number, number] | null;
}

/** The levels, from the ground up: the one table of what each is. */
export const LEVEL_RULES: readonly LevelRules[] = [
  { name: 'ground', obstacle: 'crystals', scenery: true, wide: [2, 4] },
  { name: 'middle', obstacle: 'tree', scenery: true, wide: null },
  { name: 'top', obstacle: 'bolt', scenery: false, wide: [1, 1] },
];
/** the rules of a road's level */
export const levelRules = (level: number): LevelRules => LEVEL_RULES[Math.max(0, Math.min(TOP_LEVEL, level))];

/** seconds a tree in a lane is seen before it is reached, coming up from the ground, where no trees are in view (as long as lightning is at top speed) */
export const CLIMB_SIGHT = 1.7;

/**
 * What stands at `d` on a road going to `level` (`half`: on that half of a split not yet taken). Trees are the middle's
 * alone, so on a climb or a dive, which is no longer the middle or not yet, stands what the other level it joins has (Ed,
 * 2026-12-22: "I saw trees on levels that weren't the middle one").
 */
export function standsAt(s: SimState, level: number, d: number, half?: 'left' | 'right'): LevelRules {
  const c = climbAt(s, d, half);
  return levelRules(c && c.to === level && d < c.end ? (c.from === 1 ? c.to : c.from) : level);
}

/** seconds everything in the way is seen for before it is reached, whatever crest it stands past: as long as CLIMB_SIGHT, and a little over for the road's own rise and fall and the number growing */
export const CREST_SIGHT = CLIMB_SIGHT + 0.2;
/** a divide is a line on the road, metres up, and is worked out for this much longer than CREST_SIGHT, for the top road's own swells, which seenFrom leaves out */
const SPLIT_SHOWS = 0.3;
const SPLIT_SPARE = 0.15;
/** how much of what stands in a lane must show to be seen, metres up: of a crystal still growing, a tree, a bolt */
const SHOWS: Record<LevelObstacle, number> = { crystals: 2, tree: 20, bolt: 80 };

/** the furthest a level may be from the middle: what is kept in sight is by the steepest climb there may be */
const storeyAtMost = (t: Tuning): number => STOREY + (t.levelHeights ? WANDER.most : 0);

/** Whether a thing `up` metres tall at `d` is seen for CREST_SIGHT seconds before it is reached (`half`: on that half of a split not yet taken). */
export function inPlainSight(s: SimState, t: Tuning, d: number, half: 'left' | 'right' | undefined, up: LevelObstacle | number): boolean {
  const c = climbAt(s, d, half);
  if (!c || d - c.d > CREST_OVER) return true;
  return seenFrom(c.from, c.to, d - c.d, typeof up === 'number' ? up : SHOWS[up], storeyAtMost(t)) >= CREST_SIGHT * Math.max(s.speed, targetSpeed(s.score, t));
}

/**
 * A stretch of hyperspace's sky (Ed, 2026-12-22: "We can just not have lightning when there are no clouds around."): cloudy, with
 * lightning in the top level's lanes, or clear, where nothing stands in them. By distance, whatever road is ridden; the drawing's
 * clouds read it and never decide it.
 */
export interface Sky { from: number; to: number; clear: boolean; /** metres kept free of lightning either side of its ends */ free: number }

/** seconds of riding a stretch lasts, the least and the most, at the speed when it is laid */
export const SKY_SECONDS: readonly [number, number] = [8, 15];
/** how often the stretch after a cloudy one is clear, never two running: a quarter of them all in the long run (p / (1 + p)) */
export const SKY_CLEAR = 1 / 3;
/** seconds either side of a change with no lightning */
export const SKY_FREE = 3;
/** metres ahead the sky is known to at the least: well past all that can be seen */
export const SKY_AHEAD = 3000;

/** Lay the sky ahead, stretch by stretch, from hyperspace's start: from the seed and where each begins (no draw from the run's random numbers). */
export function planSkies(s: SimState, t: Tuning): void {
  const x = s.hyperspace[s.hyperspace.length - 1];
  if (!x || x.wipe) { s.skies = undefined; return; }
  if (!s.skies || s.skies[s.skies.length - 1].to < x.from) s.skies = [];
  const v = Math.max(s.speed, targetSpeed(s.score, t));
  while (!s.skies.length || s.skies[s.skies.length - 1].to < s.dist + SKY_AHEAD) {
    const last = s.skies[s.skies.length - 1], from = last ? last.to : x.from;
    const [a, b] = [hash01(s.seed, from, 1), hash01(s.seed, from, 2)];
    s.skies.push({ from, to: from + v * (SKY_SECONDS[0] + a * (SKY_SECONDS[1] - SKY_SECONDS[0])), clear: !!last && !last.clear && b < SKY_CLEAR, free: v * SKY_FREE });
  }
  if (s.skies[0].to < s.dist - 500) s.skies = s.skies.filter((k) => k.to >= s.dist - 500);
}

/** The stretch of sky at `d`, if it is laid that far. */
export const skyAt = (s: SimState, d: number): Sky | undefined => s.skies?.find((k) => d >= k.from && d < k.to);

/** Whether lightning may stand at `d`: under cloud, and SKY_FREE seconds or more from a clear stretch. */
export const stormy = (s: Pick<SimState, 'skies'>, d: number): boolean => !s.skies?.some((k) => k.clear && d >= k.from - k.free && d < k.to + k.free);

function hash01(seed: number, d: number, n: number): number {
  let h = Math.imul(seed ^ Math.round(d * 16), 2654435761) + Math.imul(n, 40503) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 2246822519) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 3266489917) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** metres either side of a divide where no arch stands, so none is across it */
export const ARCH_OFF_DIVIDE = 60;
/** metres before a merge, and after it (its new lanes taper in: EDGE_TAPER), where no arch stands */
export const ARCH_OFF_MERGE: readonly [number, number] = [60, 190];
/** seconds of riding before an arch over which its count-in stands on the road (src/render/rings.ts) */
const ARCH_COUNT_IN = 2.3;
/** an arch is placed this far ahead (past the trees already planted and its own clear stretch), and never nearer than the second */
export const ARCH_PLACED: readonly [number, number] = [1200, 500];

/**
 * A split on the levels, `d` metres along `road`: a true Y anywhere across the road, both halves two lanes or more. At half of
 * the splits (tuning.splitChange) one half climbs or dives to the next level and the other stays; the merge after it is from a
 * road on the half's own level, and brings it back to archMergeTo lanes.
 */
export function planLevelSplit(s: SimState, t: Tuning, road: RoadSegment, d: number): void {
  s.fork = levelSplit(s, t, road, d);
  s.forkGap = s.fork.gap!;
}

/** The next split on each half of the one ahead, once it is near enough to be seen before that one is taken (tuning.splitAhead). */
export function planNextSplits(s: SimState, t: Tuning): void {
  if (!s.fork?.free || s.hyperspace.some((x) => x.to !== Infinity && x.to > s.dist)) return;
  const after = (f: Fork): void => {
    if (f.gap === undefined || f.joinD + f.gap >= s.dist + t.splitAhead) return;
    const b = forkBranches(f);
    f.next ??= { left: levelSplit(s, t, b.left.joined, f.joinD + f.gap), right: levelSplit(s, t, b.right.joined, f.joinD + f.gap) };
    after(f.next.left);
    after(f.next.right);
  };
  after(s.fork);
}

function levelSplit(s: SimState, t: Tuning, road: RoadSegment, d: number): Fork {
  const boundary = road.left + 1 + Math.floor(rand(s.rng) * (road.right - road.left - 2));
  const change = chance(s.rng, t.splitChange);
  const ramp = chance(s.rng, 0.5) ? 'left' as const : 'right' as const;
  const up = road.level <= 0 || (road.level < TOP_LEVEL && chance(s.rng, 0.5));
  const speed = Math.max(s.speed, targetSpeed(s.score, t)), most = t.splitSeconds[1] * speed;
  let gap = Math.max(t.splitGapMin, range(s.rng, t.splitSeconds[0], t.splitSeconds[1]) * speed);
  // (past the crest of a climb or a dive the next divide is far enough on to be seen in time)
  if (change) while (gap < most && seenFrom(road.level, road.level + (up ? 1 : -1), gap, SPLIT_SHOWS, storeyAtMost(t)) < (CREST_SIGHT + SPLIT_SPARE) * targetSpeed(s.score, t)) gap += 20;
  const joinD = d + Math.min(range(s.rng, t.archMergeMin, t.archMergeMax), gap - 200);
  // (from the outer side, away from the other half, so the road coming in never crosses it, in sight together)
  const joinFor = (side: -1 | 1, width: number): RoadJoin => {
    const least = Math.max(t.archMergeTo[0], width + 1);
    const to = least + Math.floor(rand(s.rng) * (Math.max(least, t.archMergeTo[1]) - least + 1));
    return { side, lanes: to - width };
  };
  // (ravines to leap on either half, once in a while: no draw from the run's random numbers)
  const to = change ? road.level + (up ? 1 : -1) : road.level;
  const rift = (side: 'left' | 'right', n: number) => planRifts(d, joinD, d + gap, road.level, side === ramp ? to : road.level, speed, (i) => hash01(s.seed, d, n + (i < 2 ? i : 100 + i)));
  const rifts = { left: rift('left', 11), right: rift('right', 13) };
  return {
    ...(rifts.left.length || rifts.right.length ? { rifts } : {}),
    d, joinD, gap: d + gap - joinD, left: road.left, right: road.right, boundary, level: road.level, ramp,
    rampTo: change ? road.level + (up ? 1 : -1) : road.level,
    joins: { left: joinFor(-1, boundary - road.left + 1), right: joinFor(1, road.right - boundary) }, free: true, byLarger: true,
  };
}

/**
 * The arches, on their own spacing (tuning.levelArchGap from one to the next, so only one is ever on screen) whatever
 * the splits do (Ed, 2026-12-22: "I think we should disassociate splits from arches; arches are just placed in random lanes,
 * not necessarily near or far from splits"): any run of archWidths lanes on the road, never the width last scored, and
 * wholly on one road: off every divide and merge (ARCH_OFF_DIVIDE, ARCH_OFF_MERGE), on one half where it falls between a
 * split and its merge, or past the merges of one not yet taken. Where the road is not yet known (past the next split) it waits.
 */
export function planArches(s: SimState, t: Tuning): void {
  const x = s.hyperspace[s.hyperspace.length - 1];
  if (!x || !s.alive || x.wipe || x.to <= s.dist || s.score >= MAX_SCORE) return;
  const start = x.quietTo ?? x.from;
  if (s.nextArchD === undefined || s.nextArchD < start) s.nextArchD = start + range(s.rng, 0, t.levelArchGap[1] - t.levelArchGap[0]);
  if (t.climbArches) climbArch(s, t, start);
  for (let guard = 0; guard < 24; guard++) {
    let d = Math.max(s.nextArchD, s.dist + ARCH_PLACED[1]);
    // off the merges and the divides of the road ahead
    for (const r of s.road) {
      if (r.d <= x.from || s.aux.some((a) => a.kind === 'split' && a.d === r.d)) continue;
      if (d > r.d - ARCH_OFF_MERGE[0] && d < r.d + ARCH_OFF_MERGE[1]) d = r.d + ARCH_OFF_MERGE[1];
    }
    if (s.fork && Math.abs(d - s.fork.d) < ARCH_OFF_DIVIDE) d = s.fork.d + ARCH_OFF_DIVIDE;
    if (s.fork && d > s.fork.joinD - ARCH_OFF_MERGE[0] && d < s.fork.joinD + ARCH_OFF_MERGE[1]) d = s.fork.joinD + ARCH_OFF_MERGE[1];
    s.nextArchD = d;
    if (d > s.dist + ARCH_PLACED[0]) return;
    if (x.calmFrom !== undefined && d >= x.calmFrom) return;
    if (s.fork ? d > s.fork.joinD + s.forkGap - ARCH_OFF_DIVIDE : t.forks && d > s.nextForkD - ARCH_OFF_DIVIDE) return;
    const [least, most] = t.archWidths;
    // (never the width last scored, nor that of one still ahead, which may be the last scored by the time this one is reached)
    const taken = new Set([s.archScored, ...s.ramps.filter((r) => r.arch && !r.passed && r.away === undefined).map((r) => r.span)]);
    const widthsOn = (r: { left: number; right: number }) => {
      const out: number[] = [];
      for (let w = least; w <= Math.min(most, r.right - r.left + 1); w++) if (!taken.has(w)) out.push(w);
      return out;
    };
    const b = s.fork && d > s.fork.d ? forkBranches(s.fork) : null;
    // (nor past a crest that would hide it too long)
    const plain = (r: RoadSegment) => inPlainSight(s, t, d, b ? (r === b.left.road || r === b.left.joined ? 'left' : 'right') : undefined, 6);
    const roads = (b ? (d > s.fork!.joinD ? [b.left.joined, b.right.joined] : [b.left.road, b.right.road]) : [roadAt(s, d)]).filter((r) => widthsOn(r).length && plain(r));
    if (!roads.length) {
      // (no road here is wide enough, or none in plain sight: a little further on)
      s.nextArchD = d + 50;
      continue;
    }
    // (nor in the air over a ravine, nor its count-in there, which stands on the road before it)
    const rift = roads.flatMap((r) => r.rifts ?? []).find((r) => d > r.from - RIFT_LEAP.clearBefore - 20 && d < r.to + RIFT_LEAP.clearAfter + ARCH_COUNT_IN * r.speed);
    if (rift) { s.nextArchD = rift.to + RIFT_LEAP.clearAfter + ARCH_COUNT_IN * rift.speed; continue; }
    const road = roads[Math.floor(rand(s.rng) * roads.length)];
    const widths = widthsOn(road);
    const span = widths[Math.floor(rand(s.rng) * widths.length)];
    const lane = road.left + Math.floor(rand(s.rng) * (road.right - road.left + 2 - span));
    standArch(s, t, lane, d, span);
    s.nextArchD = d + range(s.rng, t.levelArchGap[0], t.levelArchGap[1]) * archSpread(s, t);
  }
}

/** The faster the bikes the further apart in metres the splits, which hold the arches off: spaced out so that about as many come a minute as when each split had one. */
const archSpread = (s: SimState, t: Tuning): number => Math.max(1, Math.max(s.speed, targetSpeed(s.score, t)) / t.hyperspaceSpeedEntry) ** ARCH_SPREAD;
const ARCH_SPREAD = 0.45;

function standArch(s: SimState, t: Tuning, lane: number, d: number, span: number): void {
  s.ramps.push({ id: s.nextId++, lane, d, runup: 0, passed: false, span, arch: true, pace: Math.max(s.speed, targetSpeed(s.score, t)) });
  s.ramps.sort((p, q) => p.d - q.d);
  // (one placed late, once a split was taken: what was already planted in its clear stretch goes)
  const gone = new Set(s.obstacles.filter((o) => o.kind === 'pole' && inArchClear(s, t, o.lane, o.d)).map((o) => o.id));
  if (gone.size) {
    s.obstacles = s.obstacles.filter((o) => !gone.has(o.id));
    s.plantings = s.plantings?.filter((pl) => !pl.poles?.some((id) => gone.has(id)));
  }
}

/** metres an arch is first drawn from (src/render/rings.ts RING_SHOW): two nearer each other than that would be on screen together */
const ARCH_SHOW = 640;
/**
 * tuning.climbArches: once the next split's climb or dive is near enough to stand an arch on, and none is on it, one is, at the
 * first place on it from where it is seen in time (inPlainSight); an arch too near it that is not yet in sight goes for it, and
 * the next comes its usual distance on. No draw from the run's random numbers but the next one's distance is changed.
 */
function climbArch(s: SimState, t: Tuning, start: number): void {
  const f = s.fork;
  if (!f?.free || f.rampTo === f.level || s.climbLooked === f.d || f.d > s.dist + ARCH_PLACED[0] - 500) return;
  s.climbLooked = f.d;
  const road = forkBranches(f)[f.ramp].road, on = (lane: number) => lane >= road.left && lane <= road.right;
  const lo = Math.max(start, f.d + ARCH_OFF_DIVIDE, s.dist + ARCH_PLACED[1]), hi = Math.min(f.d + LEVEL_RAMP_START + levelRamp(f.level, f.rampTo), f.joinD - ARCH_OFF_MERGE[0]);
  const arches = s.ramps.filter((r) => r.arch && !r.passed && r.away === undefined);
  if (arches.some((r) => r.d >= lo && r.d <= hi && on(r.lane))) return;
  const wide = road.right - road.left + 1, [least, most] = t.archWidths;
  for (let d = lo; d <= hi; d += 10) {
    if (!inPlainSight(s, t, d, f.ramp, 6)) continue;
    const near = arches.filter((r) => Math.abs(r.d - d) < ARCH_SHOW);
    if (near.some((r) => r.d < s.dist + ARCH_SHOW + 40)) continue;
    const taken = new Set([s.archScored, ...arches.filter((r) => !near.includes(r)).map((r) => r.span)]);
    const widths = Array.from({ length: Math.max(0, Math.min(most, wide) - least + 1) }, (_, i) => least + i).filter((w) => !taken.has(w));
    if (!widths.length) return;
    s.ramps = s.ramps.filter((r) => !near.includes(r));
    const span = widths[Math.floor(hash01(s.seed, f.d, 21) * widths.length)];
    standArch(s, t, road.left + Math.floor(hash01(s.seed, f.d, 22) * (wide - span + 1)), d, span);
    s.nextArchD = Math.max(s.nextArchD!, d + t.levelArchGap[0]);
    return;
  }
}
