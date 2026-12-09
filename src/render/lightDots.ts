/**
 * The smooth light language's shader pieces (Ed, 2026-12-09: "Pixellated style for the critical line and edges feels
 * wrong mixed with the rest of the ribbon which is smooth. Instead let's look at a dots and studs and motes direction";
 * look.ribbonDots, docs/HYPERSPACE.md). Plain GLSL with no uniforms of its own, pasted into the strip's shader and the
 * curtains' (hyperspace.ts) after their own uniforms. Everything is round in world space (metres on the surface) and
 * anti-aliased by the pixel's footprint there, never quantised to screen cells.
 *
 * - `ldH(p)`, `ldH2(p)`: hashes, 0..1, of a 2-vector (taken mod 1024, so large inputs keep their precision on phones).
 * - `ldDot(o, r, fwMax)`: a soft-edged round dot of radius `r` metres, `o` the offset from its centre in metres; `fwMax`
 *   the most metres a pixel spans there. Once smaller than a pixel it keeps a pixel's size and dims by its area, so a
 *   far dot fades rather than flickering on and off.
 * - `ldGlow(o, r)`: a soft halo (Gaussian) of radius about `r`.
 * - `ldSeen(P, fw)`: 1 while a pattern of period `P` metres is over about 8 pixels apart, 0 by 3: faded out far off, so
 *   a row never shimmers or runs together into a line.
 * - `ldMotes(p, g, r, fwMax, t, dens, seed, wrap)`: fine specks of light scattered over a grid of cells `g` metres at
 *   `p`: a share `dens` of the cells holds one mote of radius `r`, kept inside its cell, twinkling at its own pace.
 *   `wrap` (metres, a whole number of cells each way) is where `p`'s coordinates repeat, so the scatter has no seam
 *   where they wrap. Move `p` with time for drifting motes.
 */
export const LIGHT_DOTS_GLSL = /* glsl */ `
float ldH(vec2 p) { p = mod(p, 1024.0); return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
vec2 ldH2(vec2 p) { return vec2(ldH(p), ldH(p + 19.19)); }
float ldDot(vec2 o, float r, float fwMax) {
  float R = max(r, 0.75 * fwMax);
  float d = length(o);
  // (the dot's own edge sharpness; capped, as d jumps where a grid of dots changes cell, far from any dot)
  float fw = min(fwidth(d), fwMax * 1.5) + 1e-5;
  return (r * r) / (R * R) * (1.0 - smoothstep(R - 0.5 * fw, R + 0.5 * fw, d));
}
float ldGlow(vec2 o, float r) { return exp(-dot(o, o) / (r * r)); }
float ldSeen(float P, float fw) { return 1.0 - smoothstep(P / 8.0, P / 3.0, fw); }
float ldMotes(vec2 p, vec2 g, float r, float fwMax, float t, float dens, float seed, vec2 wrap) {
  vec2 c = floor(p / g);
  vec2 f = p - (c + 0.5) * g;
  c = mod(c, wrap / g);
  vec2 h = ldH2(c + seed);
  vec2 o = f - (h - 0.5) * max(g - 6.0 * r, vec2(0.0));
  float on = step(1.0 - dens, ldH(c + seed + 7.7));
  float tw = clamp(0.5 + 0.6 * sin(t * (1.5 + 3.0 * h.x) + 6.2832 * h.y), 0.0, 1.0);
  float halo = ldGlow(o, r * 3.0) * 0.3 * clamp(3.0 * r / fwMax - 1.0, 0.0, 1.0);
  return on * tw * (ldDot(o, r, fwMax) + halo);
}
`;

/** The variants of look.ribbonDots: 0 the pixel style (question 547), 1 beads (the default: Ed, 2026-12-09, "beads it is"), 2 cat's eyes, 3 motes. */
export const RIBBON_DOTS_VARIANTS = ['pixel', 'beads', "cat's eyes", 'motes'] as const;
