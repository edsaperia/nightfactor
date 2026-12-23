/**
 * Hyperspace's obstacles: the crystal trees planted along one wave across its road (docs/HYPERSPACE.md, "The transition").
 * A tree in a lane is a pole to the rules, one in each lane its trunk covers; one beside the road is scenery, kept clear of
 * every lane the riders' road will have (SimState.plantings, which the drawing reads: src/render/grove.ts).
 */
import { inArchClear, targetSpeed } from './hyperspace';
import { MAX_SCORE } from './primes';
import { rand } from './rng';
import { forkBranches, roadAt, type AuxRoad, type RoadSegment } from './road';
import { inRift } from './rifts';
import type { Tuning } from './tuning';
import { sizeForLevel } from './sizeClasses';
import { CLIMB_SIGHT, inPlainSight, type LevelObstacle, standsAt, stormy } from './hyperspaceLevels';
import { climbAt, LEVEL_RAMP_START, levelRamp } from './levelRamps';
import type { SimState } from './sim';

/** A pole's level: above any number, so nothing smashes it. */
export const POLE_LEVEL = Infinity;

/** A crystal tree the wave planted (SimState.plantings): where, across in lanes (fractional beside the road), and its look. */
export interface Planting {
  id: number;
  d: number;
  /** across, in lanes (the road's own numbering, carrying on beyond its edges) */
  x: number;
  /** how far the number had come when it was planted: 0 at hyperspace's entry, 1 at the transition, 2 at the ceiling */
  p: number;
  /** on the ribbon: its trunk's poles' ids, one a lane (Ed: a thick trunk is several lanes wide) */
  poles?: number[];
  /** its trunk's width in lanes, on the ribbon or off it (off it, kept clear of the ribbon's lanes: treeClear) */
  lanes?: number;
  /** on hyperspace's levels, what stands there (hyperspaceLevels.ts); without them, a tree */
  form?: LevelObstacle;
  /** past a split not yet taken: the half it stands beside */
  half?: 'left' | 'right';
  /** beside the half not taken: that split's distance; it stays where it was planted, carried up that branch as it bends away */
  away?: number;
}

/** how far ahead hyperspace's trees (its poles) are planted */
export const POLE_AHEAD = 650;

/**
 * Hyperspace's obstacles: crystal trees along a wave that snakes from one side of the road to the other and back (Ed,
 * 2026-12-12: "They're scattered in a sine wave pattern across the whole strip (including outside the lanes). At the
 * start, hardly any of them fall within the lanes. As you go faster, the pattern tightens and more fall in the lanes"),
 * one every archTreeBeats beats, each reached on its beat (none with archTreeBeats 0). A tree in a lane is a pole to the
 * rules, one in each lane its trunk covers; one beside the road is scenery (SimState.plantings). None in the strip's calm
 * entry or exit, in an arch's clear stretch, where the formation could not pass beside it (all but one of four or more: tuning.crowdObstacles), or beyond a merge whose split
 * is not yet taken. Planted up to POLE_AHEAD ahead, never nearer than 60 m.
 */
export function plantTrees(s: SimState, t: Tuning): void {
  if (!s.hyperspace.length || !s.alive) return;
  const TAU = Math.PI * 2;
  if (!s.treeWave) {
    s.treeWave = { d: -Infinity, phase: rand(s.rng) * TAU };
    // (two more numbers the wave's drifts were begun by, before the trees: still drawn, so a seeded run is as it was)
    rand(s.rng);
    rand(s.rng);
  }
  const k = s.treeWave;
  // (the trees behind are let go)
  if (s.plantings?.length && s.plantings[0].d < s.dist - 200) s.plantings = s.plantings.filter((pl) => pl.d >= s.dist - 200);
  if (!(t.archTreeBeats > 0 && t.archTreeBpm > 0)) return;
  // On the beat (Ed, 2026-12-12: "I think we should have trees spawn on the beat, or every other beat"): each is reached on
  // a beat of the rules' clock at the speed now.
  const beatGap = (t.archTreeBeats * 60) / t.archTreeBpm;
  const v = Math.max(s.speed, targetSpeed(s.score, t), 20);
  // (how far the number has come: to the transition, and on past it to the ceiling)
  const way = towardsStarfield(s.score, t);
  const p = way + (way < 1 ? 0 : pastStarfield(s.score, t));
  const along = (at: [number, number], end: number) => (way < 1 ? at[0] + (at[1] - at[0]) * way : at[1] + (end - at[1]) * pastStarfield(s.score, t));
  const hz = along(t.archTreeHz, t.archTreeHzEnd);
  const swing = along(t.archTreeSwing, t.archTreeSwingEnd);
  for (let guard = 0; guard < 64; guard++) {
    if (k.d < s.dist + 60) k.d = s.dist + 60;
    // (the next planting's beat is counted, not found again each time: the speed changing between frames tipped a
    // re-snapped beat onto the next, and the planting crept away ahead of the bikes)
    if (k.beat === undefined || k.beat * beatGap < s.time + 60 / v) k.beat = Math.ceil((s.time + (k.d - s.dist) / v) / beatGap - 1e-6);
    k.d = s.dist + (k.beat * beatGap - s.time) * v;
    const d = k.d;
    if (d >= s.dist + POLE_AHEAD) break;
    // (beyond a merge whose split is not yet taken, or a split not yet planned, the road is not known: wait)
    // (on the levels both halves are known past their merges, as far as the next split, and planted alike)
    if (s.fork ? d >= s.fork.joinD + (t.hyperLevels ? s.forkGap : 0) - 30 : t.forks && d >= s.nextForkD - 30) break;
    const strip = s.hyperspace.find((y) => d >= y.from && d < y.to);
    if (strip && d >= (strip.quietTo ?? strip.from) && !(strip.calmFrom !== undefined && d >= strip.calmFrom)) {
      // (past a split not yet taken each half has the whole wave across its own lanes, so whichever is taken the wave
      // goes on unbroken: across both together, half of it stood on the half not taken)
      const split = s.fork && d >= s.fork.d ? forkBranches(s.fork) : null;
      const roads = split ? d >= s.fork!.joinD ? [split.left.joined, split.right.joined] : [split.left.road, split.right.road] : [roadAt(s, d)];
      roads.forEach((_, i) => plantTree(s, t, roads, i, d, p, swing, k.phase));
    }
    const gap = beatGap * v;
    k.beat += 1;
    k.phase = (k.phase + TAU * hz * (gap / v)) % TAU;
    k.d += gap;
  }
}

/** tuning.crowdObstacles: from how many bikes an obstacle may cost one (three always ride safely), and the least seconds between two that do */
const CROWD = 4;
export const CROWD_GAP = 3;

/** One planting of the wave, at `phase` round it, `d` metres along, on `roads[i]` (a split not yet taken has two). */
function plantTree(s: SimState, t: Tuning, roads: RoadSegment[], i: number, d: number, p: number, swing: number, phase: number): void {
  const road = roads[i];
  // (nothing near a ravine to leap)
  if (inRift(road.rifts, d, 10)) return;
  const mid = (road.left + road.right) / 2;
  const x = mid + ((road.right - road.left) / 2 + 0.5) * swing * Math.sin(phase);
  const half = roads.length > 1 ? (i === 0 ? 'left' : 'right') : undefined;
  // (on the levels, what stands here is the road's level's, and on a climb or a dive never a tree: hyperspaceLevels.ts standsAt)
  const level = t.hyperLevels ? standsAt(s, road.level, d, half) : null;
  if (level?.obstacle === 'bolt' && !stormy(s, d)) return;
  const form = level ? { form: level.obstacle } : {};
  const trunk = level?.wide ? widthOf(level.wide, d, i) : trunkLanes(t, p, d, i);
  const onRoad = (lo: number, hi: number) => roads.some((r) => hi > r.left - 0.5 && lo < r.right + 0.5);
  if (x < road.left - 0.5 || x > road.right + 0.5) {
    // Beside the road: scenery, unless it would stand on another road here (the other half of a split).
    if (level && !level.scenery) return;
    if (!roads.some((r) => x >= r.left - 0.5 && x <= r.right + 0.5) && !onJoiningRoad(s, x - 0.5, x + 0.5, d)) plantBeside(s, roads, { id: s.nextId++, d, x, p, half, lanes: trunk, ...form }, x < mid ? -1 : 1);
    return;
  }
  // A tree on the ribbon: its trunk `trunk` lanes wide, thinning as the number climbs, covering no more than `band`
  // lanes in from an edge, the band widening to the whole road by the transition (archTreeTrunk, archTreeEdge); a
  // trunk wider than the band overhangs the edge, the rest of it off the ribbon.
  const width = road.right - road.left + 1;
  // (on the levels the band does not widen: the outer two lanes until the starfield, then anywhere; Ed, 2026-12-22,
  // "Obstacles should stay in the outer two lanes before starfield")
  const band = level ? (p < 1 ? Math.min(width, t.archTreeEdge) : width)
    : Math.max(1, Math.min(width, Math.round(t.archTreeEdge + (width / 2 - t.archTreeEdge) * p)));
  const L = road.left - 0.5;
  const R = road.right + 0.5;
  const hw = trunk / 2;
  // (four bikes or more, tuning.crowdObstacles: where they would have no room past it, moved out until it covers no more than leaves
  // room for all but one; not within CROWD_GAP seconds of the last that did)
  const ride = Math.min(s.factors.length, width), spare = width - (ride - 1);
  const apart = s.crowdD === undefined || d === s.crowdD || d > s.crowdD + CROWD_GAP * Math.max(s.speed, targetSpeed(s.score, t));
  const crowd = t.crowdObstacles && level && ride >= CROWD && spare - 1 < Math.min(band, trunk) && spare > 0 && apart;
  const most = crowd ? Math.min(band, spare) : band;
  let cx = x;
  if (cx < mid ? cx + hw - L > most : R - (cx - hw) > most) cx = cx < mid ? L + most - hw : R - most + hw;
  // (a trunk about a lane wide stands in the middle of its lane, so it covers one lane, never the line between two:
  // Ed, 2026-12-12, "Post transition trunks don't always seem to be one lane wide")
  if (trunk < 1.5 && cx >= L && cx <= R) cx = Math.max(road.left, Math.min(road.right, Math.round(cx)));
  // (a trunk of whole lanes stands on whole lanes: an odd width centred on a lane, an even one on the line between
  // two, so it covers just its width: Ed, 2026-12-13, "Quantise trunk widths to 1-4 lanes")
  else if (t.archTreeWhole && cx + hw > L && cx - hw < R) cx = trunk % 2 ? Math.round(cx) : Math.floor(cx) + 0.5;
  // (the lanes it covers: each more than a fifth under it)
  const lanes: number[] = [];
  for (let lane = road.left; lane <= road.right; lane++) if (lane + 0.5 > cx - hw + 0.2 && lane - 0.5 < cx + hw - 0.2) lanes.push(lane);
  if (!lanes.length) {
    if (level && !level.scenery) return;
    if (!onRoad(cx - hw, cx + hw) && !onJoiningRoad(s, cx - hw, cx + hw, d)) plantBeside(s, roads, { id: s.nextId++, d, x: cx, p, half, lanes: trunk, ...form }, cx < mid ? -1 : 1);
    return;
  }
  // (room for the whole formation on one side of it, and none of it in an arch's clear stretch)
  const room = Math.max(lanes[0] - road.left, road.right - lanes[lanes.length - 1]) >= (crowd ? ride - 1 : s.factors.length);
  if (!room || lanes.some((lane) => inArchClear(s, t, lane, d))) return;
  // (climbing out of the ground the middle's trees come into view as you rise: none in a lane until each has been seen for
  // CLIMB_SIGHT seconds, from halfway up)
  const climb = level && road.level === 1 ? climbAt(s, d, half) : null;
  if (climb && climb.from === 0 && d < climb.d + LEVEL_RAMP_START + levelRamp(0, 1) / 2 + CLIMB_SIGHT * Math.max(s.speed, targetSpeed(s.score, t))) return;
  // (nor past a crest that would hide it too long)
  if (level && !inPlainSight(s, t, d, half, level.obstacle)) return;
  if (crowd && Math.max(lanes[0] - road.left, road.right - lanes[lanes.length - 1]) < ride) s.crowdD = d;
  const poles = lanes.map((lane) => {
    const id = s.nextId++;
    s.obstacles.push({
      id, kind: 'pole', row: s.rows, lane, d, level: POLE_LEVEL, size: sizeForLevel(61), passed: false,
      v: 0, targetV: 0, targetLane: lane, signal: 0, think: 0, tree: p,
    });
    return id;
  });
  (s.plantings ??= []).push({ id: poles[0], d, x: cx, p, poles, lanes: trunk, half, ...form });
}

/**
 * A tree's trunk, in lanes: from archTreeTrunk's entry width to its transition width as the number climbs (`p`, 0 to 1),
 * and from the transition on its transition width. With tuning.archTreeWhole (rules 26), a whole number of lanes, 1 to 4
 * (Ed, 2026-12-13: "Quantise trunk widths to 1-4 lanes, getting narrower smoothly up to the starfield transition where
 * they become 1 lane"): of the two whole widths either side of the eased width, the wider as often as the eased width
 * is past the narrower (so at 3.4 lanes, 4 four times in ten, 3 otherwise), picked by a hash of where the tree stands
 * (no draw from the run's random numbers), so the shares slide from one width to the next with no jump.
 */
export function trunkLanes(t: Tuning, p: number, d: number, road: number): number {
  const w = Math.max(1, t.archTreeTrunk[0] + (t.archTreeTrunk[1] - t.archTreeTrunk[0]) * Math.min(1, Math.max(0, p)));
  if (!t.archTreeWhole) return w;
  if (p >= 1) return Math.max(1, Math.min(4, Math.round(t.archTreeTrunk[1])));
  const lo = Math.floor(w);
  let h = (Math.round(d * 16) * 2654435761 + road * 40503) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 2246822519) >>> 0;
  h = (h ^ (h >>> 13)) >>> 0;
  return Math.max(1, Math.min(4, lo + (h / 4294967296 < w - lo ? 1 : 0)));
}

/** A whole number of lanes from the least to the most, by where it stands (no draw from the run's random numbers). */
function widthOf([least, most]: readonly [number, number], d: number, road: number): number {
  let h = (Math.round(d * 16) * 2654435761 + road * 40503) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 2246822519) >>> 0;
  h = (h ^ (h >>> 13)) >>> 0;
  return least + Math.floor((h / 4294967296) * (most - least + 1));
}

/** How far a trunk off the ribbon keeps from every lane the ribbon has there, in lanes past its edge (TREE_CLEAR). */
export const TREE_CLEAR = 0.5;

/** How far along the road either side of a tree the lanes it keeps clear of are looked for (an edge lane tapering in or out). */
const TREE_CLEAR_ALONG = 80;

/**
 * Is a trunk from `lo` to `hi` (lanes, across) at `d` clear of every lane the riders' ribbon will have there, by TREE_CLEAR:
 * the road (and each half of a split) at `d` and a little either side, and any road joining a merge? (Ed, 2026-12-13: "In
 * hyperspace I still drive through non-obstacle trunks all the time. We decide where the ribbons go and where trunks are
 * placed so this doesn't need to happen. Trunks not destined to be obstacles shouldn't need to be in the path of the
 * ribbon.")
 */
export function treeClear(s: SimState, roads: RoadSegment[], lo: number, hi: number, d: number): boolean {
  const off = (r: { left: number; right: number }) => hi <= r.left - 0.5 - TREE_CLEAR || lo >= r.right + 0.5 + TREE_CLEAR;
  if (!roads.every(off)) return false;
  if (!roads.length || roads.length === 1) for (const dd of [d - TREE_CLEAR_ALONG, d + TREE_CLEAR_ALONG]) if (dd > s.dist && !(s.fork && dd >= s.fork.d) && !off(roadAt(s, dd))) return false;
  if (s.fork) {
    const b = forkBranches(s.fork);
    if (d >= s.fork.d - TREE_CLEAR_ALONG && d < s.fork.d && ![b.left.road, b.right.road].every(off)) return false;
    if (s.fork.gap !== undefined && Math.abs(d - s.fork.joinD) < TREE_CLEAR_ALONG && ![b.left.joined, b.right.joined].every(off)) return false;
  }
  return !onJoiningRoad(s, lo - TREE_CLEAR, hi + TREE_CLEAR, d);
}

/**
 * Plant a tree off the ribbon where the wave put it, or, if its trunk would reach the ribbon's lanes (its width in lanes
 * with TREE_CLEAR to spare), pushed out on its own side until it is clear; if it can't be within a few lanes (between the
 * halves of a split, say), not at all. Its id is taken either way, so every other id, and the run, are as before: a tree
 * off the ribbon is only scenery.
 */
function plantBeside(s: SimState, roads: RoadSegment[], pl: Planting, side: number): void {
  const hw = (pl.lanes ?? 1) / 2;
  const most = hw * 2 + 3;
  for (let push = 0; push <= most; push += 0.25) {
    const x = pl.x + side * push;
    if (treeClear(s, roads, x - hw, x + hw, pl.d)) {
      // (beside a split, a tree belongs to the half on whose side of the split it stands, whichever half's wave planted it:
      // one beside the half not taken goes off with that branch, so it must stand on that branch's side, or the branch
      // bending away would carry it across the road ridden. Ed, 2026-12-14: "a trunk in a lane you ride, with no hazard
      // colour, that you pass through without crashing. I just passed one on the left": the right half's wave had planted
      // it far out on the left, and when the left branch was taken it went right with the other, across the riders.)
      const half = roads.length === 2 ? (x < (roads[0].right + roads[1].left) / 2 ? 'left' : 'right') : pl.half;
      // (nor in a ravine's clear stretch there: plantTree has looked only at the half whose wave this is)
      if (half !== pl.half && half && inRift(roads[half === 'left' ? 0 : 1].rifts, pl.d, 10)) return;
      // (and on the levels it is what stands on that half's own level, if anything does)
      const other = pl.form && half !== pl.half && half ? standsAt(s, roads[half === 'left' ? 0 : 1].level, pl.d, half) : null;
      if (other && !other.scenery) return;
      (s.plantings ??= []).push(push || half !== pl.half ? { ...pl, x, half, ...(other ? { form: other.obstacle } : {}) } : pl);
      return;
    }
  }
}

/**
 * Would a tree from `lo` to `hi` (lanes, across) at `d` stand on a road joining a merge there, one already in view or one
 * of a split not yet taken (Ed, 2026-12-12: "if I take the smaller branch sometimes there are trees that look like they
 * cross the lanes but are not obstacles": the joining road's lanes came in under a tree planted beside the road)? Its
 * lanes count from well before it joins to where it does (past that they are the road's, checked as the road).
 */
function onJoiningRoad(s: SimState, lo: number, hi: number, d: number): boolean {
  const joins: AuxRoad[] = s.aux.filter((a) => a.kind === 'join');
  if (s.fork) {
    const b = forkBranches(s.fork);
    joins.push(b.left.joining, b.right.joining);
  }
  return joins.some((a) => d >= a.d - 900 && d <= a.d + 50 && hi > a.left - 0.5 && lo < a.right + 0.5);
}

/** How far the number is from the transition (0) to the ceiling, MAX_SCORE (1), on the number's scale. */
export function pastStarfield(score: number, t: Tuning): number {
  const a = Math.log(Math.max(1, t.starfieldAt));
  const b = Math.log(MAX_SCORE);
  return b <= a ? 0 : Math.min(1, Math.max(0, (Math.log(Math.max(1, score)) - a) / (b - a)));
}

/** How far the number has come from hyperspace's entry towards the transition (tuning.starfieldAt), 0 to 1, on its log scale. */
export function towardsStarfield(score: number, t: Tuning): number {
  const a = Math.log(Math.max(1, t.hyperspaceEnter));
  const b = Math.log(Math.max(t.hyperspaceEnter * 1.0001, t.starfieldAt));
  return Math.min(1, Math.max(0, (Math.log(Math.max(1, score)) - a) / (b - a)));
}
