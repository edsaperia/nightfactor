/**
 * The poles' skirts' shape, shared by the ribbon (hyperspace.ts, where the skirts are described) and the things that
 * ride on it or stand in it (rowLanes.ts, rings.ts). In a file of its own so rings.ts can read it without importing
 * hyperspace.ts, which imports rings.ts.
 */
/** most poles (and their skirts) the ribbon's shaders take at once */
export const MAX_SING = 12;
// (Ed, 2026-12-08: "increase the amount of skirt": higher and wider, 5.5 m at the pole, about 3.2 m in the next lane,
// 1.5 m two lanes over, under a metre three lanes out, gone by four; it was 4 m, 1.7 m, 0.7 m and nothing three out)
// (Ed, 2026-12-09: "make them join the ribbon even more smoothly / bigger skirt / lower curvature": 7 m at the pole and
// half as wide again, so its crown is about two-thirds as sharply curved, and it dies away over its last 7 m, out to
// 20 m, where it ended over 3 m at 12 m)
// (Ed, 2026-12-09: "Make the pole skirts smaller": about two thirds, 4.5 m at the pole, under 3 m a lane over, gone by 14 m, its crown
// as gently curved as before; it was 7 m, out to 20 m)
// (Ed, 2026-12-12: "can you make these the size they were originally (very flat)": the footprint of the first skirts
// (2026-12-08: gone three lanes out, dying away over their last 3 m) and 1.5 m at the pole, under 0.7 m a lane over. The
// first ones kept in the history stood 4 m, already after "you can make the skirt a bit higher"; how low they were
// before that was never kept. It was 4.5 m, gone by 14 m.)
export const SKIRT_HEIGHT = 1.5;
/** metres behind the bikes a passed pole's skirt has eased away to nothing by (its pole is gone from 15 m) */
export const SKIRT_BEHIND = 90;
export const SKIRT_WIDTH = 2.6;
export const SKIRT_STRETCH = 10;
export const SKIRT_REACH = 9;
/** metres over which the skirt dies away to nothing at its edge */
export const SKIRT_EDGE = 3;

/** a skirt's height over SKIRT_HEIGHT dx metres across and dz along the road from its pole's foot (skirtHeight) */
export const SKIRT_GLSL = /* glsl */ `
float skirtF(float dx, float dzRoad) {
  float dz = dzRoad / ${SKIRT_STRETCH.toFixed(1)};
  float r = sqrt(dx * dx + dz * dz);
  float t = clamp((r - ${(SKIRT_REACH - SKIRT_EDGE).toFixed(1)}) / ${SKIRT_EDGE.toFixed(1)}, 0.0, 1.0);
  return (1.0 - t * t * (3.0 - 2.0 * t)) / (1.0 + r * r / ${(SKIRT_WIDTH * SKIRT_WIDTH).toFixed(2)});
}
`;
