/**
 * Hyperspace's shaders (src/render/hyperspace.ts builds its materials from them): the floor (the strip and the surface
 * beyond it) and the vortex's stars.
 */
import { SIGMA_LO, SIGMA_HI, MARGIN, COLS, ROWS, AHEAD_MAX, TUNNEL_CURVE } from './hyperspaceParts';

export const RIBBON_VERT = /* glsl */ `
#define TWIST_SURFACE
attribute float aAhead;
attribute float aSigma;
attribute float aAlpha;
attribute float aField;
varying float vField;
varying float vAhead;
varying float vSigma;
varying float vAlpha;
void main() {
  vAhead = aAhead;
  vSigma = aSigma;
  vField = aField;
  vAlpha = aAlpha;
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mvPosition;
}
`;

/**
 * The surface beyond the rails (Ed, 2026-12-08: "the edges of the ribbon should fade out wider, so it looks like part of
 * an infinite surface rather than a ribbon"): the heat of ζ carried on at its real values past σ = 0 and σ = 1 for
 * about a road's width each side, dimmer than the strip and with none of its lines, fading smoothly to nothing, so it
 * never reads as road. Cheap: one texture read. Drawn after the vortex, writing no depth,
 * so the vortex shows through where it fades.
 */
export const RIBBON_OUTER_FRAG = /* glsl */ `
uniform sampler2D uZeta;
uniform float uRowNow, uRowsPerM;
uniform vec3 uC0, uC2, uNight, uHeat;
varying float vAhead;
varying float vSigma;
varying float vField;
varying float vAlpha;
void main() {
  if (vAlpha <= 0.001) discard;
  // how far out past the nearer rail, in road widths (0 at the rail)
  float out1 = max(-vSigma, vSigma - 1.0);
  if (out1 <= 0.0 || out1 >= ${(MARGIN - 0.02).toFixed(2)}) discard;
  float row = uRowNow + vAhead * uRowsPerM;
  vec2 uv = vec2(((vField - (${SIGMA_LO.toFixed(1)})) / ${(SIGMA_HI - SIGMA_LO).toFixed(1)} * ${COLS - 1}.0 + 0.5) / ${COLS}.0, (row + 0.5) / ${ROWS}.0);
  vec2 w = texture2D(uZeta, uv).rg * 2.0 - 1.0;
  float lw = min(length(w), 0.995);
  float logm = log(max(lw / (1.0 - lw), 1e-4));
  float k = clamp((-logm + 2.2) / 5.0, 0.0, 1.0);
  vec3 col = mix(uNight * 0.6, uC0 * 0.7, smoothstep(0.0, 0.35, k));
  col = mix(col, uC2 * 0.85, smoothstep(0.35, 0.72, k));
  col = mix(col, uHeat * 0.9, smoothstep(0.78, 1.0, k));
  // a little dimmer than the strip, fading out over a road and a half (and into the distance, as the strip does)
  col *= 0.72;
  col *= 1.0 - 0.6 * smoothstep(200.0, 700.0, vAhead);
  float fade = 1.0 - smoothstep(0.0, ${(MARGIN - 0.02).toFixed(2)}, out1);
  // (it meets the strip almost at once)
  float a = fade * sqrt(fade) * smoothstep(0.0, 0.004, out1) * vAlpha * (1.0 - smoothstep(350.0, ${AHEAD_MAX - 20}.0, vAhead));
  gl_FragColor = vec4(col, a);
  if (any(isnan(gl_FragColor)) || any(isinf(gl_FragColor))) gl_FragColor = vec4(0.0);
}
`;

/**
 * The strip's surface: the heat of ζ, brightest at its zeros, tinted by ζ's direction. No lines, no edges and no marks of
 * its own: the lanes are the dots of light along them (rowLanes.ts).
 */
export const RIBBON_FRAG = /* glsl */ `
uniform sampler2D uZeta;
uniform float uRowNow, uRowsPerM;
uniform vec3 uC0, uC1, uC2, uC3, uNight, uHeat;
varying float vAhead;
varying float vSigma;
varying float vField;
varying float vAlpha;
const float TAU = 6.2831853;

vec3 cyc(float h) {
  float k = fract(h) * 4.0;
  float f = smoothstep(0.0, 1.0, fract(k));
  if (k < 1.0) return mix(uC0, uC1, f);
  if (k < 2.0) return mix(uC1, uC2, f);
  if (k < 3.0) return mix(uC2, uC3, f);
  return mix(uC3, uC0, f);
}

void main() {
  if (vAlpha <= 0.001) discard;
  // (the wide surface beyond is RIBBON_OUTER_FRAG's)
  if (vSigma < 0.0 || vSigma > 1.0) discard;
  float row = uRowNow + vAhead * uRowsPerM;
  // (the colour carries on past the corridor's edges, turned back on itself each time, so the floor's wide margins are
  // coloured too and nowhere is there a seam)
  float fieldIn = 1.0 - abs(1.0 - mod(vField, 2.0));
  vec2 uv = vec2(((fieldIn - (${SIGMA_LO.toFixed(1)})) / ${(SIGMA_HI - SIGMA_LO).toFixed(1)} * ${COLS - 1}.0 + 0.5) / ${COLS}.0, (row + 0.5) / ${ROWS}.0);
  vec2 w = texture2D(uZeta, uv).rg * 2.0 - 1.0;
  float lw = min(length(w), 0.995);
  float m = lw / (1.0 - lw);
  float arg = atan(w.y, w.x);
  float logm = log(max(m, 1e-4));
  // the tint thins out into the distance, so it never piles up into a glare at the vanishing point
  float farK = mix(1.0, 0.2, smoothstep(80.0, 600.0, vAhead));

  // the heat of ζ: −log |ζ|, dark where ζ is large, bright towards its zeros (capped, so a zero never blooms into a disc)
  float k = clamp((-logm + 2.2) / 5.0, 0.0, 1.0);
  vec3 col = mix(uNight * 0.6, uC0 * 0.7, smoothstep(0.0, 0.35, k));
  col = mix(col, uC2 * 0.85, smoothstep(0.35, 0.72, k));
  col = mix(col, uHeat * 0.9, smoothstep(0.78, 1.0, k));
  // ζ's direction as a soft tint of the surface (domain colouring; Ed, 2026-12-08: a curve of constant arg is only the
  // edge between colour regions now, not a line)
  col *= mix(vec3(1.0), 0.55 + 0.9 * cyc(arg / TAU + 0.5), 0.4 * farK);
  col *= 1.0 - 0.6 * smoothstep(200.0, 700.0, vAhead);
  gl_FragColor = vec4(col, vAlpha * (1.0 - smoothstep(350.0, ${AHEAD_MAX - 20}.0, vAhead)));
  if (any(isnan(gl_FragColor)) || any(isinf(gl_FragColor))) gl_FragColor = vec4(0.0);
  gl_FragColor.rgb = clamp(gl_FragColor.rgb, 0.0, 8.0);
}
`;

/** The vortex's stars: one streak a prime (hyperspaceVortex.ts places them). */
export const PTS_VERT = /* glsl */ `
#define TUNNEL_CURVE ${TUNNEL_CURVE.toFixed(2)}
attribute float aP;
attribute vec2 aDir;
uniform float uCount, uTurn, uFlow, uLen, uNear, uFar, uR0, uR1, uWidthPx, uOpen;
//@levels
uniform float uWinkT, uWinkDur, uDotScale, uBehind;
//@else
uniform float uWinkT, uWinkDur, uDotScale;
//@end
uniform vec2 uViewport;
varying float vB;
varying vec2 vUv;
varying float vA;
varying float vEdge;
varying float vSpark;
varying float vDot;
// Where a prime stands in the tunnel, u from 0 (its far centre) to 1 (beside the camera): depth falls and the radius
// widens as u grows, so the further a point is from the spiral's centre, the nearer it is (Ed, 2026-12-07: "can we
// make it 3D and the further out points are closer?"). In the mesh's own frame, -z ahead along the camera's line of sight.
vec3 tunnel(vec2 d, float u) {
  float z = uNear + (uFar - uNear) * pow(1.0 - u, TUNNEL_CURVE);
  float r = uR0 + (uR1 - uR0) * pow(u, 0.6);
  return vec3(d * r, -z);
}
void main() {
  vUv = position.xy;
  vA = 0.0;
  vDot = 0.0;
  if (aP > uCount) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vB = 0.0; return; }
  // The wink-in at the transition (STARS; Ed, 2026-12-13: "The dirichilet dots winks into existence when the transition
  // into starfield happens"): each star comes out at its own moment in the first uWinkDur seconds, in an order from a
  // hash of its prime, with a little twinkle (brighter and bigger, flickering, gone in about a quarter of a second).
  float age = uWinkT - fract(sin(aP * 45.164) * 24634.6345) * uWinkDur;
  if (age < 0.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vB = 0.0; return; }
  float twinkle = exp(-age * 9.0);
  float pop = smoothstep(0.0, 0.03, age) * (1.0 + 2.5 * twinkle * (0.65 + 0.35 * cos(age * 50.0)));
  float c = cos(uTurn), s = sin(uTurn);
  vec2 d = vec2(c * aDir.x - s * aDir.y, s * aDir.x + c * aDir.y);
  // streaming towards the camera along its arm, coming round again at the far centre
  float u = fract(aP / uCount + uFlow);
  // each its own length, so they do not march in step
  float len = uLen * (0.55 + 0.9 * fract(sin(aP * 78.233) * 12345.678));
  vec4 head = projectionMatrix * modelViewMatrix * vec4(tunnel(d, u), 1.0);
  vec4 tail = projectionMatrix * modelViewMatrix * vec4(tunnel(d, max(0.0, u - len)), 1.0);
  vec2 hs = head.xy / max(head.w, 1e-3);
  vec2 ts = tail.xy / max(tail.w, 1e-3);
  vec2 along = (hs - ts) * uViewport * 0.5;
  float L = length(along);
  // (straight out from the centre, the way the tunnel carries it, when it has no length yet)
  vec2 out2 = hs * uViewport;
  vec2 dir = L > 1e-3 ? along / L : (length(out2) > 1e-3 ? normalize(out2) : vec2(1.0, 0.0));
  // A streak shorter than a star is drawn as a star: a round dot on the head (vDot 1), going over to the streak as it
  // grows past that (so just after the transition the sky is a still field of points, streaking only towards the end).
  float w = uWidthPx * (1.0 + 1.2 * twinkle);
  float dotW = w * uDotScale;
  vDot = 1.0 - smoothstep(dotW, 2.5 * dotW, L);
  w = mix(w, dotW, vDot);
  // (built in clip space from the head and the tail, as the streaks always were, so their light still falls off
  // towards the far tail with depth; a star's quad is a w-square on the head)
  vec2 px = 2.0 / uViewport;
  vec4 hC = head;
  hC.xy += dir * (0.5 * w * vDot) * px * head.w;
  vec4 tD = head;
  tD.xy -= dir * (0.5 * w * vDot) * px * head.w;
  vec4 tC = mix(tail, tD, vDot);
  vec4 at = mix(tC, hC, position.x);
  at.xy += vec2(-dir.y, dir.x) * position.y * w * px * at.w;
  gl_Position = at;
  // (once they streak, one too far in to streak on the screen stays as faint as its sliver of a streak would be, not a
  // whole star: the thousands crowded at the far centre, where the road heads, would add up to a glare)
  float streaking = smoothstep(0.0, 0.01, uLen);
  pop *= mix(1.0, clamp(L / dotW, 0.15, 1.0), streaking * vDot);
  // brighter towards the dense centre; a few in every hundred brighter still
  vB = 0.6 + 0.6 * (1.0 - aP / uCount) + (fract(sin(aP * 12.9898) * 43758.5453) > 0.96 ? 0.8 : 0.0);
  // fading in at the far centre and out before it reaches the camera, so nothing pops; and thinner where the road is
  // (below the middle of the screen, close by), so the floor of the tunnel is the strip
  vec3 vd = (modelViewMatrix * vec4(d, 0.0, 0.0)).xyz;
  float floorK = mix(1.0, smoothstep(-0.8, -0.3, vd.y), smoothstep(0.35, 0.65, u));
  // (and dimmer far in, where thousands crowd together, so the centre never piles up into a glare)
  // Never competing with the strip (Ed, 2026-12-08: "the dirichlet spiral is so bright you can't see anything coming
  // up"): almost nothing round the middle of the screen, where the road heads and the poles and ramps appear, and
  // dimmer in the lower half, where the strip ahead lies; the tunnel's light is its walls at the screen's edges.
  float rs = length(hs * vec2(uViewport.x / uViewport.y, 1.0));
  float clearMiddle = smoothstep(0.12, 0.75, rs);
  float clearRoad = mix(0.35, 1.0, smoothstep(-0.55, 0.05, hs.y));
  // Off every edge of the screen, and bright towards the edges (Ed, 2026-12-08: "the spiral should go off the edge of the
  // screen, and be bright towards the edges"): the points reach the screen's edges about 0.95 of the way along, where they
  // used to have faded out (by 0.96); now they carry on whole until they are past the edges and beside the camera, and
  // brighten towards the edges, the faint middle kept so the poles ahead stand out.
  // Harder still towards the screen's long edges (Ed, 2026-12-08: "dirichlet dots glow and bloom harder as they get nearer
  // the edges of the screen (i.e. left and right of the screen on wide, top and bottom on narrow)"): measured across the
  // screen's long way (x on a wide screen, y on one held upright; 1 at its edge), so the glow gathers at those two edges.
  float longWay = uViewport.x >= uViewport.y ? abs(hs.x) : abs(hs.y);
  // (one streak in five a spark that goes on past the bloom's threshold there; all of them past the rest would add up to
  // a wash of light along the edge, on a phone held upright most of all)
  vEdge = max(smoothstep(0.55, 1.15, rs) * 0.6, smoothstep(0.6, 1.05, longWay));
  vSpark = fract(sin(aP * 3.7) * 9431.3) > 0.8 ? 1.0 : 0.0;
  // (the ending, uOpen 1: no strip left to keep clear, so the floor, the middle and the lower half fill in)
  float open = uOpen;
  vA = pop * smoothstep(0.0, 0.06, u) * (1.0 - smoothstep(0.988, 0.999, u)) * mix(floorK, 1.0, open) * mix(0.03, 1.0, smoothstep(0.04, 0.5, u)) * mix(clearMiddle * clearRoad, 1.0, open) * (1.0 + vEdge * (1.6 + 2.4 * vSpark));
  // (a streak too faint to see is not drawn at all: moved off the screen, so none of its pixels are shaded; all four corners
  // share the head's fade, so a streak goes whole. Many in the faint middle and over the strip go this way, which keeps
  // the vortex cheap now it is drawn before the strip, where the strip cannot hide them from the GPU)
  if (vA < 0.004) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  //@levels
  // (on the levels, as far off as the stars: clouds, mountains and rock stand before it)
  gl_Position.z = mix(gl_Position.z, gl_Position.w * 0.99999, uBehind);
  //@end
}
`;

export const PTS_FRAG = /* glsl */ `
uniform vec3 uA, uHot;
uniform float uOpacity;
varying float vB;
varying vec2 vUv;
varying float vA;
varying float vEdge;
varying float vSpark;
varying float vDot;
void main() {
  // bright at the head, fading along the tail, soft across; a star (vDot) round, as soft along as across
  float x = vUv.x - 0.5;
  float d = mix(pow(vUv.x, 1.6), exp(-x * x * 9.0), vDot) * exp(-vUv.y * vUv.y * 9.0);
  vec3 col = mix(uA, uHot, clamp(vB * 0.6, 0.0, 1.0));
  // capped well under the bloom's threshold even where several streaks cross: the poles and ramps stay the brightest
  // (towards the screen's long edges, beside the camera where no pole stands, they go brighter, 0.6 as before, and the sparks to 1.6, past it, so they bloom)
  gl_FragColor = vec4(min(col * d * uOpacity * vA * clamp(vB * 1.2, 0.5, 1.2), vec3(mix(0.22, mix(0.6, 1.6, vSpark), vEdge))), 1.0);
}
`;

