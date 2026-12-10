/**
 * Where an obstacle's floating number sits, and how big it is drawn: shared by the obstacles' drawing
 * (src/render/obstacles.ts) and the gantries' and footbridges' clearance (src/render/clearance.ts), so a number over a
 * tall thing never pokes through a gantry or footbridge. Model units (before the drawing's 1.25 scale).
 *
 * Every number floats over its own thing's top, centred over it, tall machines' too (Ed, 2026-12-10, question 583:
 * "always above the top, for every tall machine"; before, anything taller than 4.2 carried its number 5.2 up on the
 * end facing you, over the mechs' chests).
 */

import type { Model } from './obstacleModels';

/** The floating numbers' size against what it was on 2.4 m lanes (Ed, 2026-12-07: about 10% smaller). */
export const NUMBER_SCALE = 0.9;

/** Taller than this a thing's number is drawn larger. */
export const TALL_TOP = 4.2;

/** How far above its thing's top a number's centre floats: about 0.7 clear of the top either way. */
export const NUMBER_ABOVE = { small: 1.8, tall: 2.2 } as const;

/**
 * Over a piece of two or three lanes, every second lane's number floats this much higher, so neighbours one lane
 * apart never overlap.
 */
export const NUMBER_LIFT = { small: 1.6, tall: 2.1 } as const;

/** A number's width and height before NUMBER_SCALE. */
export const NUMBER_SIZE = { small: [5, 2.5], tall: [6.8, 3.4] } as const;

/**
 * How far a number reaches above its thing's top at most, model units: its centre's height above the top, the lift
 * if it can be lifted (`lifted`: it is part of a piece over two or more lanes), and half its height.
 */
export function numberReach(top: number, lifted: boolean): number {
  const size = top > TALL_TOP ? 'tall' : 'small';
  return NUMBER_ABOVE[size] + (lifted ? NUMBER_LIFT[size] : 0) + (NUMBER_SIZE[size][1] * NUMBER_SCALE) / 2;
}

const drawnTops = new WeakMap<Model, number>();

/**
 * How tall a model is really drawn, model units: the highest point of its shapes, or its recorded `top` if that is
 * higher. Some machines have parts above their recorded top (a heavy tank's turret gear: 6.65 against 4.8), and the
 * number must clear them. Worked out once per model (the shapes' bounds), then kept while the model lives.
 */
export function drawnTop(model: Model): number {
  let top = drawnTops.get(model);
  if (top === undefined) {
    top = model.top;
    for (const geo of Object.values(model.geos)) {
      if (!geo) continue;
      if (!geo.boundingBox) geo.computeBoundingBox();
      top = Math.max(top, geo.boundingBox!.max.y);
    }
    drawnTops.set(model, top);
  }
  return top;
}
