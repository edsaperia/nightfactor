/**
 * Footbridges and sign gantries stand aside (Ed, 2026-12-08, question 525): none is drawn over a stretch of road
 * where something taller than it passes (a colossus, a titan, the huge ladder's crane, billboard or rocket), so
 * nothing clips through one. Drawing only: the rules place the obstacles as ever, and the world leaves out the
 * gantry or footbridge that would stand over a tall one (`World.update`).
 *
 * The obstacles are the rules' own, known from 320 m ahead (`spawnAhead`), before any gantry or footbridge over them
 * comes out of the far mist, so one is never seen to vanish. How tall each is drawn comes from its kind (and for a
 * colossus its number), never from building its model, so this costs nothing to work out.
 */
import { CLASS_SHAPE, colossusTier, hugeStackHeight, PILLAR_DECK, type SizeClass } from '../sim/sizeClasses';
import { classOf, OBSTACLE_SCALE, OBSTACLE_SHAPE, reachOf, type Obstacle } from '../sim/sim';
import { CATALOGUE, colossusBox, ownTopOf } from './obstacleCatalogue';
import { CONTAINER_H } from './obstacleModels';
import { numberReach } from './numberPlace';

/** A stretch of road something tall stands over: from and to (road distance, metres), and how tall it is drawn. */
export interface TallSpan {
  from: number;
  to: number;
  top: number;
}

/** The tallest colossus at a tier, model units (each is built to its box's height, a little more at most). */
const colossusTops = new Map<number, number>();
function colossusTop(tier: number): number {
  let top = colossusTops.get(tier);
  if (top === undefined) {
    top = 0;
    for (const v of CATALOGUE) if (v.classes.includes('colossus')) top = Math.max(top, colossusBox(v, tier).H * (v.tallness ?? 1.15));
    colossusTops.set(tier, top);
  }
  return top;
}

/**
 * The tallest of a class's kinds, model units: the war mechs stand well over their box, and so do the scout mechs
 * among the trucks and heavies (drawn up to about 7.5 against a box of 2.5).
 */
const classTops = new Map<string, number>();
export function classTop(cls: Exclude<SizeClass, 'huge' | 'colossus'>): number {
  let top = classTops.get(cls);
  if (top === undefined) {
    top = 0;
    for (const v of CATALOGUE) if (v.classes.includes(cls) && v.ownTop === undefined) top = Math.max(top, CLASS_SHAPE[cls].height * (v.tallness ?? 1.15));
    classTops.set(cls, top);
  }
  return top;
}

/** An obstacle's own drawn top where the kind it wears stands far over its class (`ownTopOf`), worked out once. */
const ownTops = new WeakMap<Obstacle, number | undefined>();

/** How tall a thing in the road is drawn at most, model units (before the drawing's scale). */
export function modelTop(o: Obstacle): number {
  // (a giant mech, wherever it stands: from rules 24 titans and war machines too, drawn as the colossi's giants)
  if (o.giant) return colossusTop(colossusTier(o.level));
  switch (o.kind) {
    case 'colossus':
      return colossusTop(colossusTier(o.level));
    case 'titan':
    case 'industry':
    case 'war':
      return classTop(o.kind);
    case 'pillar':
      return PILLAR_DECK + 1.5;
    case 'stack':
      return hugeStackHeight(o.level) * CONTAINER_H + 1.5;
    case 'crane':
      return 9;
    case 'billboard':
      return 11.7;
    case 'rocket':
      return 16;
    case 'spire':
      return 55.2;
    default: {
      // Drawn as its class (a staged thing's own, else its prime's), whose kinds may stand well over their box.
      const cls = classOf(o);
      const own = OBSTACLE_SHAPE[o.kind].height * 1.15;
      if (cls === 'huge' || cls === 'colossus') return own;
      // (one of a tiny thing's kinds, the old ladder's billboard, stands far over the rest: counted where it is worn)
      if ((cls === 'cone' || cls === 'tyres' || cls === 'barrel') && !o.cone) {
        let tall = ownTops.get(o);
        if (!ownTops.has(o)) ownTops.set(o, (tall = ownTopOf(o)));
        if (tall !== undefined) return Math.max(own, tall);
      }
      return Math.max(own, classTop(cls));
    }
  }
}

/**
 * The stretches of road where something stands taller than `least` metres as drawn, its floating number included
 * (`scale`: metres drawn per model unit, the drawing's 1.25 and the hazard look's 30% taller), into `out` (cleared first). Each reaches as far along
 * the road as its hit-box and 3 m more (guns, booms and arms reach past it).
 */
export function tallSpans(obstacles: readonly Obstacle[], scale: number, least: number, out: TallSpan[] = []): TallSpan[] {
  out.length = 0;
  for (const o of obstacles) {
    if (o.kind === 'rider') continue;
    // Its number floats over its top (question 583; numberPlace.ts), the same height above it however it is stretched,
    // every second lane's lifted over a three-lane piece or a two-lane one of three digits or more (as obstacles.ts).
    const model = modelTop(o);
    const top = model * scale + numberReach(model, !!o.trio || (o.pair !== undefined && o.level >= 100)) * OBSTACLE_SCALE;
    if (top < least) continue;
    const reach = reachOf(o.kind) + 3;
    out.push({ from: o.d - reach, to: o.d + reach, top });
  }
  return out;
}

/** Whether a crossing `half` metres deep at road distance `d`, its underside `height` metres up, is clear of them all. */
export function clearOver(spans: readonly TallSpan[], d: number, half: number, height: number): boolean {
  for (const s of spans) if (s.top > height && s.to > d - half && s.from < d + half) return false;
  return true;
}
