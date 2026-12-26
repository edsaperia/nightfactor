/**
 * The road as the rules keep it: stretches of so many lanes at a level, the fork coming, and the roads beside yours. Pure:
 * it reads the state and changes nothing. Planning it is sim.ts's (the city) and hyperspace.ts's (the strip).
 */
import type { Rift } from './rifts';
import type { SimState } from './sim';

/**
 * A stretch of road: from distance d onward it covers lanes left..right
 * inclusive, at a given level (0 = the ground, 1 and 2 = elevated). Where the
 * level differs from the stretch before, the road ramps up or down just
 * after d.
 */
export interface RoadSegment {
  d: number;
  left: number;
  right: number;
  level: number;
  /** on hyperspace's middle level: a ravine across it, leapt (rifts.ts) */
  rifts?: readonly Rift[];
}

/** Roads run at ground level or on one of this many levels above it. */
export const TOP_LEVEL = 2;

/**
 * A fork coming up. At distance d the road divides between lane `boundary`
 * and the lane to its right. Whichever side the lead bike is on, that branch
 * becomes the road; it runs on alone as far as joinD, where it merges with
 * another road. What it merges with depends on the branch taken.
 */
export interface Fork {
  d: number;
  joinD: number;
  /** the road as it arrives at the fork */
  left: number;
  right: number;
  /** last lane of the left-hand branch */
  boundary: number;
  /** the level the road is on as it arrives */
  level: number;
  /** one branch is a ramp to another level; the other carries straight on */
  ramp: 'left' | 'right';
  rampTo: number;
  /** for each branch: which side the other road joins from, and how many lanes it brings */
  joins: { left: RoadJoin; right: RoadJoin };
  /** the branch taken is the lead bike's, not the majority's (tuning.forkMajority off: the rule before question 523) */
  byLead?: boolean;
  /** the branch taken is the side leaving the larger number, not the majority's (tuning.forkLarger; question 604) */
  byLarger?: boolean;
  /**
   * A split in the strip: its merges come in from either side whatever room the corridor has, and when it
   * is taken the corridor is moved to lie round the road it makes (rebaseCorridor; Ed, 2026-12-11).
   */
  free?: boolean;
  /**
   * The joining road of the branch not taken, where it comes in on the side of yours, is your branch coming back, with
   * your branch's lanes (rules 30, tuning.joinsFromBranch; forkSideRoads). Set when a city fork is planned.
   */
  joinsFromBranch?: boolean;
  /**
   * On hyperspace's levels: metres from its merges to the next split, whichever half is taken, and that split as it will be
   * on each half, planned while this one is still ahead (planNextSplits), so the road past both merges is known before it
   * comes into sight and never changes there (Ed, 2026-12-22: "we just don't want things to change while we can see them").
   */
  gap?: number;
  next?: { left: Fork; right: Fork };
  /** the ravines across each half past its merge, nearest first, where either has any (rifts.ts) */
  rifts?: { left: readonly Rift[]; right: readonly Rift[] };
}

export interface RoadJoin {
  side: -1 | 1;
  lanes: number;
}

/**
 * A road that is not the one you are on, for drawing: the branch you did not
 * take climbing away after a fork ('split'), or the road coming down to merge
 * with yours ('join'). `side` is which side of your road it is on.
 */
export interface AuxRoad {
  kind: 'split' | 'join';
  d: number;
  left: number;
  right: number;
  side: -1 | 1;
  /** the level it starts on, and the level it ends up on (a branch may ramp; a joining road is level) */
  fromLevel: number;
  level: number;
  /** a branch only: where its own joining road merges into it, and the lanes it has from there on */
  joined?: { d: number; left: number; right: number };
  /** a joining road only: the fork it belongs to, and the level the road arrived on there */
  fork?: { d: number; level: number };
}

/** The stretch of road at a given distance. */
export function roadAt(s: SimState, d: number): RoadSegment {
  for (let i = s.road.length - 1; i > 0; i--) {
    if (s.road[i].d <= d) return s.road[i];
  }
  return s.road[0];
}

/** The two branches of a fork, and the road each becomes after its merge. */
export function forkBranches(f: Fork): Record<'left' | 'right', { road: RoadSegment; joined: RoadSegment; other: AuxRoad; joining: AuxRoad }> {
  const levelOf = (branch: 'left' | 'right') => (f.ramp === branch ? f.rampTo : f.level);
  /** a branch's lanes once its joining road has merged in */
  const widened = (branch: 'left' | 'right', left: number, right: number) => {
    const join = f.joins[branch];
    return { left: join.side < 0 ? left - join.lanes : left, right: join.side > 0 ? right + join.lanes : right };
  };
  const make = (branch: 'left' | 'right', left: number, right: number, join: RoadJoin, otherLeft: number, otherRight: number) => {
    const level = levelOf(branch);
    const otherBranch = branch === 'left' ? 'right' : 'left';
    const { left: joinedLeft, right: joinedRight } = widened(branch, left, right);
    return {
      road: { d: f.d, left, right, level },
      joined: { d: f.joinD, left: joinedLeft, right: joinedRight, level, ...(f.rifts?.[branch].length ? { rifts: f.rifts[branch] } : {}) },
      other: {
        kind: 'split' as const, d: f.d, left: otherLeft, right: otherRight,
        side: (branch === 'left' ? 1 : -1) as -1 | 1, fromLevel: f.level, level: levelOf(otherBranch),
        joined: { d: f.joinD, ...widened(otherBranch, otherLeft, otherRight) },
      },
      joining: {
        kind: 'join' as const,
        d: f.joinD,
        left: join.side < 0 ? joinedLeft : right + 1,
        right: join.side < 0 ? left - 1 : joinedRight,
        side: join.side,
        fromLevel: level,
        level,
        fork: { d: f.d, level: f.level },
      },
    };
  };
  return {
    left: make('left', f.left, f.boundary, f.joins.left, f.boundary + 1, f.right),
    right: make('right', f.boundary + 1, f.right, f.joins.right, f.left, f.boundary),
  };
}

/**
 * Which branch of the coming fork the bikes are lined up for: the side whose bikes leave the larger number (Ed,
 * 2026-12-11, question 604; tuning.forkLarger): the product of the numbers of the bikes on each side of the divide,
 * riders and powers and all, so an 11 outweighs a 3 and a 2 (6), and a 31 a 5, a 3 and a 2 (30). Before rules 21,
 * majority rules (Ed, 2026-12-08, question 523): the side with more riders on it (a stacked bike counts each of its
 * riders). On a tie, the lead bike's side. Read from the lanes the bikes are steering for, so the branch drawn ahead,
 * the camera and the branch taken at the fork all agree.
 */
export function headingFor(s: SimState): 'left' | 'right' {
  if (!s.fork) return 'left';
  if (s.fork.byLead) return s.lead > s.fork.boundary ? 'right' : 'left';
  const boundary = s.fork.boundary;
  let right = s.fork.byLarger ? 1 : 0;
  let left = s.fork.byLarger ? 1 : 0;
  s.factors.forEach((f, i) => {
    // (a jumped bike counts as the number it carries, as a hit divides by it)
    const worth = s.fork!.byLarger ? f.p ** f.e : f.e;
    if (s.lead + s.facing * i > boundary) right = s.fork!.byLarger ? right * worth : right + worth;
    else left = s.fork!.byLarger ? left * worth : left + worth;
  });
  if (right !== left) return right > left ? 'right' : 'left';
  return s.lead > boundary ? 'right' : 'left';
}

/**
 * The side roads a fork adds, the same whichever branch is taken: the other
 * branch, and both branches' joining roads, yours first. Each joining road
 * stays drawn until it is out of sight, so none appears or vanishes when the
 * bikes change lane before the fork, or when they take it.
 */
export function forkSideRoads(f: Fork, heading: 'left' | 'right'): AuxRoad[] {
  const all = forkBranches(f);
  const other = heading === 'left' ? 'right' : 'left';
  let theirs = all[other].joining;
  // The branch not taken's joining road, where it comes in on the side of yours and on your level, is your branch coming
  // back: it has your branch's lanes (Ed, 2026-12-15, question 648; rules 30). Its width was the fork's own draw for
  // that branch, and a lane wider it lay half off your branch (seed 18711). (On another level it is a road of its own,
  // over or under yours, and stays as drawn.) Only the side road: the road you ride is as planned.
  const inner = theirs.side === (other === 'right' ? -1 : 1) && theirs.level === all[heading].road.level;
  if (f.joinsFromBranch && inner) theirs = { ...theirs, left: all[heading].road.left, right: all[heading].road.right };
  return [all[heading].other, all[heading].joining, theirs];
}

/**
 * The road as it should be drawn: the stretches you are on (or, before a
 * fork, are lined up for), plus the side roads in view.
 */
export function roadView(s: SimState): { road: RoadSegment[]; aux: AuxRoad[]; fork: Fork | null } {
  if (!s.fork) return { road: inOrder(s.road), aux: s.aux, fork: null };
  const heading = headingFor(s);
  const b = forkBranches(s.fork)[heading];
  return { road: inOrder([...s.road, b.road, b.joined]), aux: [...s.aux, ...forkSideRoads(s.fork, heading)], fork: s.fork };
}

/**
 * The stretches the bikes will ride, nearest first: without any that one added later lies before. Hyperspace's widening road is
 * kept as it is planned, and a fork of the city's still ahead then adds its branch after it. The rules go by the last added
 * (roadAt); drawn as they came, the branch was as wide as the road before the fork, all the way to its merge.
 */
function inOrder(road: RoadSegment[]): RoadSegment[] {
  let least = Infinity, over = false;
  for (let i = road.length - 1; i >= 0; i--) { if (road[i].d > least) over = true; least = Math.min(least, road[i].d); }
  return over ? road.filter((r, i) => !road.some((q, k) => k > i && q.d < r.d)) : road;
}
