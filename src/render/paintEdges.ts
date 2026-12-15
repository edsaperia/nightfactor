/**
 * Where the road's paint takes the road's edges from (Ed, 2026-12-14, question 643: the fix for "Graphical glitch in
 * the road, the full width... Looks like a narrow row of z-fighting", seed 73259).
 *
 * The road's edges are samples about 1.7 m apart (world.ts, EDGE_SAMPLES over EDGE_SPAN), read with linear filtering.
 * Where the road's width jumps (a fork's start, where your road narrows to your branch), the blend between the two
 * samples either side slid the edge line, the lane dashes (measured from the left edge) and the darkening off the road
 * sideways across the lanes within that 1.7 m: lines much thinner than a pixel that broke into stipple on a phone.
 *
 * So the paint reads the two samples either side itself: where they differ by more than PAINT_JUMP metres it takes the
 * nearer one, and the lines step cleanly from the old width to the new; anywhere else it blends them exactly as the
 * texture did (a road bending away moves its edges far less than that a sample), so nothing else changes. A road's
 * start or end (its code going to 0) steps at the same midpoint (question 675). Only the paint: the surface's height and the barriers read the edges as before. One more texture read per road pixel.
 */

/** An edge moving more than this (metres) between neighbouring samples is a jump, painted as a step. */
export const PAINT_JUMP = 1.0;
/**
 * A sample whose road code (edge.a: 1, 0.9, 0.8 or 0.7 with its barriers, world.ts OPEN_CODE) is under this has no
 * road. Where a road starts or ends its presence steps at the midpoint too, as the edges do: blended, a road coded 0.8
 * ended at 0.375 of the way (its code fell under the 0.5 the paint needs), while the road it joins took its new width
 * at half way, and between them a strip a fifth to two fifths of a metre across the joining lanes was painted as off
 * the road, black (Ed, 2026-12-15, question 675: "A visual bug on the road in the last merge and join; a horizontal
 * black line", seed 99580 at 2321 m).
 */
export const PRESENT_MIN = 0.05;

/**
 * GLSL for `vec4 paintEdges(float D)`: the road's edges D metres along as the paint reads them. Needs EDGE_GLSL's
 * `tEdges` and `uEdgeDist` (world.ts) declared first; `samples`, `behind` and `span` are its constants.
 */
export function paintEdgesGlsl(samples: number, behind: number, span: number): string {
  return /* glsl */ `
  vec4 paintEdges(float D) {
    float t = (D - uEdgeDist + ${behind.toFixed(1)}) / ${span.toFixed(1)} * ${samples.toFixed(1)} - 0.5;
    float i = clamp(floor(t), 0.0, ${(samples - 2).toFixed(1)});
    float f = clamp(t - i, 0.0, 1.0);
    vec4 a = texture2D(tEdges, vec2((i + 0.5) / ${samples.toFixed(1)}, 0.5));
    vec4 b = texture2D(tEdges, vec2((i + 1.5) / ${samples.toFixed(1)}, 0.5));
    vec4 e = mix(a, b, f);
    // A jump: the nearer sample's edges, so the paint steps instead of sweeping across the lanes.
    if (max(abs(b.x - a.x), abs(b.y - a.y)) > ${PAINT_JUMP.toFixed(2)}) e.xy = f < 0.5 ? a.xy : b.xy;
    // A road starting or ending (no road on one side, edge.a 0): it starts or ends at the same midpoint, so it meets
    // the road it joins or leaves exactly (question 675).
    if (min(a.a, b.a) < ${PRESENT_MIN.toFixed(2)}) e.a = f < 0.5 ? a.a : b.a;
    return e;
  }
`;
}

/**
 * The same as the shader, for the tests: an edge's position at sample position `t` (in samples, as the shader's `t`),
 * from the samples `xs` of that edge.
 */
export function paintEdgeAt(xs: ArrayLike<number>, t: number): number {
  const i = Math.max(0, Math.min(xs.length - 2, Math.floor(t)));
  const f = Math.max(0, Math.min(1, t - i));
  const a = xs[i];
  const b = xs[i + 1];
  if (Math.abs(b - a) > PAINT_JUMP) return f < 0.5 ? a : b;
  return a + (b - a) * f;
}

/** How the texture blends them (the paint before question 643, and still the surface and the barriers). */
export function blendedEdgeAt(xs: ArrayLike<number>, t: number): number {
  const i = Math.max(0, Math.min(xs.length - 2, Math.floor(t)));
  const f = Math.max(0, Math.min(1, t - i));
  return xs[i] + (xs[i + 1] - xs[i]) * f;
}

/** The same as the shader, for the tests: a road's code (edge.a) at sample position `t`, from its samples `as`. */
export function paintPresenceAt(as: ArrayLike<number>, t: number): number {
  const i = Math.max(0, Math.min(as.length - 2, Math.floor(t)));
  const f = Math.max(0, Math.min(1, t - i));
  const a = as[i];
  const b = as[i + 1];
  if (Math.min(a, b) < PRESENT_MIN) return f < 0.5 ? a : b;
  return a + (b - a) * f;
}
