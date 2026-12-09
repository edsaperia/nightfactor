/**
 * The glitch look's shader pieces (Ed, 2026-12-09, question 547: the critical line as a pixel trace that breaks into a
 * datamosh burst at each zero; docs/HYPERSPACE.md). Plain GLSL with no uniforms of its own, so any shader can paste it
 * in (`${GLITCH_GLSL}` after its own uniforms and varyings) and draw in the same style: the critical line in the strip's
 * shader (hyperspace.ts), and the edges' studs and curtain to match it.
 *
 * - `glHash(p)`: a hash, 0..1, of a 2-vector (taken mod 1024, so large inputs keep their precision on phones).
 * - `glBand(x, hw)`: 1 within hw of 0, else 0 (hard edged: drawn from a quantised value, it comes out in blocks).
 * - `glPixQ(v, cell)`: the varying v's value at the middle of this fragment's screen cell of `cell` pixels (from v's
 *   screen derivatives), so anything drawn from it comes out in square blocks of that size. Call it in uniform control
 *   flow (it takes derivatives).
 * - `glStep(along, segLen, rate, time, chance)`: −1, 0 or +1: whether the segment of `segLen` (in `along`'s units) holding
 *   `along` is stepped a cell aside right now; re-rolled `rate` times a second; `chance` 0..1 the share stepped.
 * - `glSplit(x, stepX, hw)`: a band drawn three times, as red, white and cyan: red a step to one side, cyan to the other
 *   (stepX: how far x moves over one cell to the right, so the split is a cell wide on screen).
 * - `glBurst(d, before, after)`: 0..1, the datamosh burst's strength `d` past its centre (negative: still to come):
 *   rising over about `before`, settling over about `after` (Gaussian on each side).
 * - `glMosh(cellPx, strength, time)`: the burst's blocks at this fragment: x a hash for the block's colour, y whether this
 *   block is lit (0 or 1), z a hash of its row (for its ragged width). Blocks are two cells square, re-rolled 8 times a
 *   second; a row shares its colour, so the blocks smear sideways.
 */
export const GLITCH_GLSL = /* glsl */ `
float glHash(vec2 p) { p = mod(p, 1024.0); return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float glBand(float x, float hw) { return step(abs(x), hw); }
float glPixQ(float v, float cell) {
  vec2 f = gl_FragCoord.xy;
  return v + dot(vec2(dFdx(v), dFdy(v)), (floor(f / cell) + 0.5) * cell - f);
}
float glStep(float along, float segLen, float rate, float time, float chance) {
  float j = glHash(vec2(floor(along / segLen), floor(time * rate)));
  return j > 1.0 - chance ? (j > 1.0 - chance * 0.5 ? 1.0 : -1.0) : 0.0;
}
vec3 glSplit(float x, float stepX, float hw) {
  float r = glBand(x + stepX, hw);
  float cy = glBand(x - stepX, hw);
  return vec3(r, cy, cy);
}
float glBurst(float d, float before, float after) {
  float s = d < 0.0 ? before : after;
  return exp(-d * d / (2.0 * s * s));
}
vec3 glMosh(float cellPx, float strength, float time) {
  vec2 blk = floor(gl_FragCoord.xy / (cellPx * 2.0));
  float row = glHash(vec2(blk.y, floor(time * 4.0)));
  float lit = step(1.0 - strength * 0.95, glHash(vec2(blk.x, blk.y + floor(time * 8.0) * 13.0)));
  return vec3(glHash(vec2(blk.y, floor(time * 2.0))), lit, row);
}
`;

/** The size of a glitch block, in drawn pixels: about 1/200 of the picture's height, never under 3. */
export function glitchCell(drawHeight: number): number {
  return Math.max(3, Math.round(drawHeight / 200));
}
