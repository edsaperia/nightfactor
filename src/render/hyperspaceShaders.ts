/**
 * Hyperspace's shaders (src/render/hyperspace.ts builds its materials from them): the ribbon (inner and outer), the
 * critical line, the zeros and the light dots, the poles and their skirts' tint, the gates, the vortex's stars, and the
 * edge curtains.
 */
import { RING_CAP } from './rings';
import { MAX_SING, SKIRT_GLSL, SKIRT_HEIGHT } from './skirtShape';
import { GLITCH_GLSL } from './glitch';
import { LIGHT_DOTS_GLSL } from './lightDots';
import { switches } from '../urlParams';
import { SIGMA_LO, SIGMA_HI, MARGIN, COLS, ROWS, AHEAD_MIN, AHEAD_MAX, MAX_MARKS, MARGIN_CUT, TUNNEL_CURVE, EDGE_STUD_SPACING, EDGE_STUD_LEN, EDGE_STUD_W, EDGE_STUD_IN, EDGE_STUD_FADE, EDGE_CURTAIN_DEPTH, EDGE_WRAP, CURTAIN_COL, SKIRT_TINT, SKIRT_TINT_R, SKIRT_TINT_STRETCH, SKIRT_TINT_BRIGHT } from './hyperspaceParts';

/**
 * The ribbon's colour over the poles' skirts: tinted towards each pole's top colour by how high its skirt stands there
 * (SKIRT_TINT), to nothing at the skirt's foot; near poles' tints blend by their heights.
 */
export const SKIRT_TINT_GLSL = /* glsl */ `
vec3 skirtTint(vec3 col, float x, float ahead) {
  vec3 sum = vec3(0.0);
  float wsum = 0.0;
  float keep = 1.0;
  for (int i = 0; i < ${MAX_SING}; i++) {
    if (i >= uSingN) break;
    float dx = x - uSing[i].x;
    float dz = (ahead - uSing[i].y) / ${SKIRT_TINT_STRETCH.toFixed(1)};
    float r2 = dx * dx + dz * dz;
    // (past four of its radii a tint is under 0.04%: skip its exp)
    if (r2 > ${(16 * SKIRT_TINT_R * SKIRT_TINT_R).toFixed(2)}) continue;
    float h = uSing[i].w * exp(-r2 / ${(2 * SKIRT_TINT_R * SKIRT_TINT_R).toFixed(2)});
    keep *= 1.0 - h;
    sum += uSingCol[i] * h;
    wsum += h;
  }
  float hh = 1.0 - keep;
  if (wsum < 1e-4) return col;
  return mix(col, sum / wsum * ${SKIRT_TINT_BRIGHT.toFixed(2)}, ${SKIRT_TINT.toFixed(2)} * hh);
}
`;

export const RIBBON_VERT = /* glsl */ `
#define TWIST_SURFACE
uniform vec4 uSing[${MAX_SING}];
uniform int uSingN;
attribute float aShift;
varying float vLaneS;
attribute float aAhead;
attribute float aSigma;
attribute float aLanes;
attribute float aAlpha;
attribute float aWidth;
attribute float aEdge;
attribute float aField;
varying float vField;
varying float vEdge;
varying float vWidth;
varying float vAhead;
varying float vSigma;
varying float vLanes;
varying float vAlpha;
varying float vX;
${SKIRT_GLSL}
void main() {
  vAhead = aAhead;
  // σ of ζ: on an even number of lanes slid half a lane, so σ = ½ runs down the lane just right of the middle (Ed,
  // 2026-12-08, question 500); the lanes are counted from the road's own σ (vLaneS) and stay put
  vSigma = aSigma - aShift;
  vLaneS = aSigma;
  vField = aField;
  vLanes = aLanes;
  vAlpha = aAlpha;
  vWidth = aWidth;
  vEdge = aEdge;
  vX = position.x;
  // the poles' skirts: the ribbon swells up round each pole's foot (skirtHeight); near poles' swells merge smoothly into
  // one raised surface (Ed, 2026-12-08: "poles that are nearby, their skirts merge as part of the surface"): a soft union,
  // H (1 − Π (1 − h / H)), with no crease between them and never higher than one skirt (skirtUnion)
  vec3 p = position;
  float keep = 1.0;
  for (int i = 0; i < ${MAX_SING}; i++) {
    if (i >= uSingN) break;
    vec4 c = uSing[i];
    keep *= 1.0 - c.w * skirtF(p.x - c.x, aAhead - c.y);
  }
  p.y += ${SKIRT_HEIGHT.toFixed(1)} * (1.0 - keep);
  vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mvPosition;
}
`;

/**
 * The surface beyond the rails (Ed, 2026-12-08: "the edges of the ribbon should fade out wider, so it looks like part of
 * an infinite surface rather than a ribbon"): the heat of ζ carried on at its real values past σ = 0 and σ = 1 for
 * about a road's width each side, dimmer than the strip and with none of its lines, fading smoothly to nothing, so it
 * never reads as road. Cheap: one texture read, no poles' winding, no marks. Drawn after the vortex, writing no depth,
 * so the vortex shows through where it fades.
 */
export const RIBBON_OUTER_FRAG = /* glsl */ `
uniform sampler2D uZeta;
uniform float uRowNow, uRowsPerM;
uniform vec3 uC0, uC2, uNight, uHot, uHeat;
uniform float uEdgeK;
uniform int uSingN;
uniform vec4 uSing[${MAX_SING}];
uniform vec3 uSingCol[${MAX_SING}];
varying float vAhead;
varying float vSigma;
varying float vField;
varying float vAlpha;
varying float vWidth;
varying float vX;
${SKIRT_GLSL}
${SKIRT_TINT_GLSL}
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
  col = skirtTint(col, vX, vAhead);
  col *= 1.0 - 0.6 * smoothstep(200.0, 700.0, vAhead);
  float fade = 1.0 - smoothstep(0.0, ${(MARGIN - 0.02).toFixed(2)}, out1);
  // (from just past the rails, so the rails stay the strip's own bright edges)
  // (with the studs there is no rail glow to fill a gap there, so it meets the strip almost at once: look.ribbonEdge)
  float a = fade * sqrt(fade) * smoothstep(0.0, mix(0.04, 0.004, uEdgeK), out1) * vAlpha * (1.0 - smoothstep(350.0, ${AHEAD_MAX - 20}.0, vAhead));
  gl_FragColor = vec4(col, a);
  if (any(isnan(gl_FragColor)) || any(isinf(gl_FragColor))) gl_FragColor = vec4(0.0);
}
`;

/**
 * The critical line (Ed, 2026-12-09, question 547: "1 + 5", a pixel trace breaking into a burst at each zero; it was one
 * thin silvery line): drawn in blocks of screen pixels (glPixQ, a block about 1/200 of the picture's height), a stretch
 * of it now and then stepping a block aside, split red and cyan either side of a white core. Nearing each zero it breaks
 * up into a datamosh band of blocks in the strip's own colours, smeared across the line, worst right at the zero (under
 * its gate), settling after. Drawn in the strip's own shader (no draw call of its own), added over the surface along
 * σ = ½ only, so it never covers a pole. look.critLine 0 draws the thin silvery line instead (`?critline=0`).
 */
export const CRIT_GLSL = /* glsl */ `
${GLITCH_GLSL}
uniform float uCritLine, uTime, uCell, uDist;
// dcs: metres from σ = ½ (signed)
vec3 critLine(float dcs) {
  float cell = uCell;
  float dcsC = glPixQ(dcs, cell);   // at the middle of this screen cell: the line in blocks
  float aC = glPixQ(vAhead, cell);
  float mpp = max(length(vec2(dFdx(dcs), dFdy(dcs))), 1e-5); // metres across per pixel
  float cellM = cell * mpp;
  float sx = dFdx(dcs) * cell;      // how far σ's metres move over one cell to the right
  float wpos = aC + uDist;          // metres along the road, fixed to it
  vec3 tint = mix(vec3(0.82, 0.86, 0.94), uHot, 0.35);
  // the nearest zero, metres past it (negative: still to come)
  float zs = 1e4;
  for (int i = 0; i < ${MAX_MARKS}; i++) {
    if (i >= uZeroN) break;
    float dz = aC - uZeros[i];
    if (abs(dz) < abs(zs)) zs = dz;
  }
  // the burst: rising over about 22 m before the zero, settling over about 12 m after it (the riders meet it first ahead)
  float b = glBurst(zs, 22.0, 12.0);
  float hw = max(0.05, 0.55 * cellM);
  // the trace: a stretch of 2.5 m stepping a block aside now and then (two blocks, and more often, near a zero)
  float x = dcsC - glStep(wpos, 2.5, 5.0, uTime, mix(0.2, 0.45, b)) * cellM * (1.0 + step(0.5, b));
  vec3 c = glSplit(x, sx, hw) * 0.75 + glBand(x, hw) * tint * (0.55 + 0.6 * b);
  // the burst's blocks, in the strip's colours (now and then white), the band ragged and wandering row by row
  vec3 m = glMosh(cell, b, uTime);
  float hwB = mix(hw, 0.4 + 0.8 * m.z, b);
  float inBand = glBand(dcsC + (m.z - 0.5) * 0.5 * b, hwB);
  vec3 bc = cyc(m.x + floor(wpos) * 0.01);
  bc = mix(bc, vec3(1.0), step(0.92, glHash(floor(gl_FragCoord.xy / (cell * 2.0)) + 3.0)));
  return c + bc * inBand * m.y * b * 0.9;
}
`;

/** The nearest zero to a point `a` metres ahead (metres past it, negative while still to come) and its swell (as the pixel style's burst). */
export const ZERO_GLSL = /* glsl */ `
// metres past the nearest zero (negative: still to come), at a metres ahead
float zeroPast(float a) {
  float zs = 1e4;
  for (int i = 0; i < ${MAX_MARKS}; i++) {
    if (i >= uZeroN) break;
    float dz = a - uZeros[i];
    if (abs(dz) < abs(zs)) zs = dz;
  }
  return zs;
}
// the zero's swell, as the pixel style's burst: rising over about 22 m before it, settling over 12 m after
float zeroSwell(float zs) {
  float k = zs < 0.0 ? 22.0 : 12.0;
  return exp(-zs * zs / (2.0 * k * k));
}
`;

/**
 * The smooth light language for the critical line and the edges (Ed, 2026-12-09: "Pixellated style for the critical line
 * and edges feels wrong mixed with the rest of the ribbon which is smooth. Instead let's look at a dots and studs and
 * motes direction"; look.ribbonDots; Ed chose beads, 2026-12-09: "beads it is"): round, soft, anti-aliased in world space (lightDots.ts), in three
 * variants, each the critical line, the edges and the curtains together. 1 beads: the line a row of round silver beads,
 * swelling and pulsing into a big bead ringed with light at each zero; the edges rows of round dots. 2 cat's eyes: the line
 * a fine smooth thread with a white road stud every 12 m, a pulse of light running along it into each zero and the studs
 * flaring; the edges rows of glowing domed studs. 3 motes: the line a fine stream of drifting specks over a faint thread,
 * a ring of motes opening round each zero; the edges streams of twinkling motes over a soft glow. Drawn in the strip's
 * own shader, so no draw call or pass of their own; only the chosen variant's branch runs.
 */
export const DOTS_GLSL = /* glsl */ `
${LIGHT_DOTS_GLSL}
uniform float uDots;
${ZERO_GLSL}
vec3 dotsCrit(float dcs, float sAl, float zs) {
  float fwX = max(fwidth(dcs), 1e-5);
  float fwA = max(fwidth(sAl), 1e-5);
  float fwM = max(fwX, fwA);
  vec3 tint = mix(vec3(0.82, 0.86, 0.94), uHot, 0.3);
  float b = zeroSwell(zs);
  float thr = clamp(1.0 - (abs(dcs) - 0.02) / (fwX * 1.2), 0.0, 1.0) * min(1.0, 0.04 / fwX + 0.3);
  vec3 c = vec3(0.0);
  vec2 oz = vec2(dcs, zs);
  if (uDots < 1.5) {
    // beads every 1.5 m; a pulse runs along them into each zero, where a big bead stands ringed with light
    float P = 1.5;
    float ph = (fract(sAl / P) - 0.5) * P;
    float seen = ldSeen(P, fwA);
    float pulse = b * (0.5 + 0.5 * sin(zs * 0.8 + uTime * 9.0));
    float bead = ldDot(vec2(dcs, ph), 0.07 + 0.05 * pulse, fwM);
    c += tint * (bead * (1.4 + 2.0 * pulse) + ldGlow(vec2(dcs, ph), 0.22) * 0.25 * seen) * seen + tint * thr * 0.1;
    float near = step(abs(zs), 60.0);
    c += uHot * (ldDot(oz, 0.45, fwM) * 2.2 + ldGlow(oz, 1.1) * 0.4) * near;
    float ring = abs(length(oz) - (1.9 + 0.2 * sin(uTime * 5.0)));
    c += uHot * (1.0 - smoothstep(0.0, 0.05 + fwM, ring)) * (0.4 + 0.8 * b) * near;
  } else if (uDots < 2.5) {
    // a fine smooth thread, a white cat's eye every 12 m; at a zero the studs flare and a pulse runs along into it
    c += tint * thr * 0.5;
    float P = 12.0;
    float ph = (fract(sAl / P) - 0.5) * P;
    float seen = ldSeen(P, fwA);
    vec2 o = vec2(dcs, max(abs(ph) - 0.22, 0.0));
    float dome = ldDot(o, 0.08, fwM);
    float hi = ldDot(vec2(dcs, ph), 0.035, fwM);
    c += (tint * dome * 1.6 + vec3(hi) * 1.5 + tint * ldGlow(o, 0.3) * 0.3) * seen * (1.0 + 2.5 * b);
    float run = -45.0 + fract(uTime * 0.9) * 45.0;
    c += uHot * thr * exp(-sq((zs - run) / 2.5)) * 2.0 * step(-60.0, zs) * step(zs, 0.0);
    c += uHot * (ldDot(oz, 0.2, fwM) * 1.8 + ldGlow(oz, 0.7) * 0.35) * step(abs(zs), 60.0);
  } else {
    // a fine stream of motes drifting along the line over a faint thread; a ring of motes opens round each zero
    c += tint * thr * 0.18;
    vec2 p = vec2(dcs + 0.15, sAl + mod(uTime * 4.0, 2400.0));
    float m = ldMotes(p, vec2(0.3, 0.4), 0.03, fwM, uTime, 0.75, 1.0, vec2(0.3, 2400.0)) * step(abs(dcs), 0.15);
    c += tint * m * 1.8 * ldSeen(0.4, fwA);
    float R = 1.8 + max(0.0, zs) * 0.3;
    float ang = atan(oz.y, oz.x) / 6.2832 * 28.0;
    float ca = floor(ang);
    float jr = ldH(vec2(ca, 5.0)) - 0.5;
    vec2 om = vec2((fract(ang) - 0.5) * 6.2832 / 28.0 * R, length(oz) - R - jr * 0.35);
    float tw = clamp(0.5 + 0.6 * sin(uTime * (2.0 + 3.0 * ldH(vec2(ca, 9.0))) + ca), 0.0, 1.0);
    c += uHot * (ldDot(om, 0.08, fwM) * tw * 2.4 * b + ldGlow(oz, 0.6) * 0.6 * b);
  }
  return c;
}
// the edges: the edge colours' brightness at each edge (studL, studR) and any light of their own colour
vec3 dotsEdges(float dm, float dr, float sAl, float zs, out float studL, out float studR) {
  float fwX = max(fwidth(dm), 1e-5);
  float fwA = max(fwidth(sAl), 1e-5);
  float fwM = max(fwX, fwA);
  float b = zeroSwell(zs);
  float xL = dm - ${EDGE_STUD_IN.toFixed(2)};
  float xR = dr - ${EDGE_STUD_IN.toFixed(2)};
  vec3 extra = vec3(0.0);
  if (uDots < 1.5) {
    // round dots every 3 m, swelling a little at each zero
    float P = 3.0;
    float ph = (fract(sAl / P) - 0.5) * P;
    float seen = ldSeen(P, fwA);
    float r = 0.16 * (1.0 + 0.6 * b);
    studL = (ldDot(vec2(xL, ph), r, fwM) * 2.4 + ldGlow(vec2(xL, ph), 0.45) * 0.35) * seen * (1.0 + b);
    studR = (ldDot(vec2(xR, ph), r, fwM) * 2.4 + ldGlow(vec2(xR, ph), 0.45) * 0.35) * seen * (1.0 + b);
  } else if (uDots < 2.5) {
    // cat's-eye studs every 6 m: a glowing dome (drawn a frame's travel longer at speed) with a white glint, flaring at a zero
    float P = ${EDGE_STUD_SPACING.toFixed(1)};
    float ph = (fract(sAl / P) - 0.5) * P;
    float seen = ldSeen(P, fwA);
    float hl = max(uStudLen * 0.5 - 0.14, 0.0);
    float r = 0.14;
    vec2 oL = vec2(xL, max(abs(ph) - hl, 0.0));
    vec2 oR = vec2(xR, max(abs(ph) - hl, 0.0));
    float shL = sqrt(max(0.0, 1.0 - dot(oL, oL) / (r * r)));
    float shR = sqrt(max(0.0, 1.0 - dot(oR, oR) / (r * r)));
    float flare = 1.0 + 1.5 * b;
    studL = (ldDot(oL, r, fwM) * (1.0 + 1.6 * shL) + ldGlow(oL, 0.4) * 0.3) * seen * flare;
    studR = (ldDot(oR, r, fwM) * (1.0 + 1.6 * shR) + ldGlow(oR, 0.4) * 0.3) * seen * flare;
    extra += vec3(ldDot(vec2(xL, ph), 0.045, fwM) + ldDot(vec2(xR, ph), 0.045, fwM)) * 1.2 * seen * flare;
  } else {
    // streams of twinkling motes drifting back along each edge over a soft glow, thicker at a zero
    float drift = mod(uTime * 1.5, 2400.0);
    float dens = mix(0.55, 0.95, b);
    vec2 g = vec2(0.3, 0.5);
    float mL = ldMotes(vec2(xL + 0.45, sAl + drift), g, 0.045, fwM, uTime, dens, 3.0, vec2(0.9, 2400.0)) * step(abs(xL), 0.45);
    float mR = ldMotes(vec2(xR + 0.45, sAl + drift), g, 0.045, fwM, uTime, dens, 8.0, vec2(0.9, 2400.0)) * step(abs(xR), 0.45);
    float seen = ldSeen(0.5, fwA);
    studL = mL * 2.6 * seen * (1.0 + b) + exp(-xL * xL * 10.0) * 0.45;
    studR = mR * 2.6 * seen * (1.0 + b) + exp(-xR * xR * 10.0) * 0.45;
  }
  return extra;
}
`;

// ?zeroshift=M (checks only): the zeros (their gates and bursts) come M metres sooner, to see one pass at once
export const ZERO_SHIFT = typeof location !== 'undefined' ? Number(switches(location.search).get('zeroshift')) || 0 : 0;

export const RIBBON_FRAG = /* glsl */ `
uniform sampler2D uZeta;
uniform float uRowNow, uRowsPerM;
uniform int uSingN, uZeroN, uGramN;
uniform vec3 uC0, uC1, uC2, uC3, uRailL, uRailR, uNight, uHot, uHazard, uHeat;
uniform vec4 uSing[${MAX_SING}];
uniform vec3 uSingCol[${MAX_SING}];
uniform float uZeros[${MAX_MARKS}];
uniform float uEdgeK, uEdgeAlong, uStudLen, uFlat;
varying float vEdge;
varying float vLaneS;
varying float vAhead;
varying float vSigma;
uniform float uFieldMirror;
varying float vField;
varying float vLanes;
varying float vAlpha;
varying float vWidth;
varying float vX;
const float TAU = 6.2831853;

vec3 cyc(float h) {
  float k = fract(h) * 4.0;
  float f = smoothstep(0.0, 1.0, fract(k));
  if (k < 1.0) return mix(uC0, uC1, f);
  if (k < 2.0) return mix(uC1, uC2, f);
  if (k < 3.0) return mix(uC2, uC3, f);
  return mix(uC3, uC0, f);
}
float sq(float x) { return x * x; }
${SKIRT_GLSL}
${SKIRT_TINT_GLSL}
${CRIT_GLSL}
${DOTS_GLSL}

void main() {
  if (vAlpha <= 0.001) discard;
  // (the wide surface beyond the rails is RIBBON_OUTER_FRAG's: this, the costly one, stops 2 m past them)
  if (vSigma * vWidth < -2.0 || (1.0 - vSigma) * vWidth < -2.0) discard;
  // (no gap at the zeros any more: each is a gate of light standing round the strip, GATE_VERT; Ed, question 519)
  // Poles: ζ/(s − a) near each, so the lines wind once round it and the modulus climbs.
  float wind = 0.0;
  float lift = 0.0;
  for (int i = 0; i < ${MAX_SING}; i++) {
    if (i >= uSingN) break;
    vec4 c = uSing[i];
    vec2 v = vec2(vX, vAhead) - c.xy;
    v.y *= 0.5; // stretched along the road, so it reads in perspective
    float r = max(length(v), 1e-3);
    // (beyond six of its radii a pole adds nothing visible here, its winding under 0.3%: skip its atan, log and exps, most of
    // this shader's cost)
    if (r > c.z * 6.0) continue;
    float near = exp(-r * r / (c.z * c.z * 6.0)) * c.w;
    wind += atan(v.y, v.x) * near;
    lift += max(0.0, -log(r / (c.z * 2.5))) * 1.5 * c.w;
    // (no pool of the hazard colour round the foot any more: Ed, 2026-12-09, "I see a little pool of different colour at
    // the base"; the skirt carries the pole's colour down into the ribbon's instead, skirtTint)
  }
  float row = uRowNow + vAhead * uRowsPerM;
  // (on one floor the colour carries on past the corridor's edges, turned back on itself each time, so the floor's wide
  // margins are coloured too and nowhere is there a seam: uFieldMirror)
  float fieldIn = uFieldMirror > 0.5 ? 1.0 - abs(1.0 - mod(vField, 2.0)) : clamp(vField, 0.0, 1.0);
  vec2 uv = vec2(((fieldIn - (${SIGMA_LO.toFixed(1)})) / ${(SIGMA_HI - SIGMA_LO).toFixed(1)} * ${COLS - 1}.0 + 0.5) / ${COLS}.0, (row + 0.5) / ${ROWS}.0);
  vec2 w = texture2D(uZeta, uv).rg * 2.0 - 1.0;
  float lw = min(length(w), 0.995);
  float m = lw / (1.0 - lw);
  float arg = atan(w.y, w.x) - wind;
  float logm = log(max(m, 1e-4)) + lift;
  float inside = step(0.0, vSigma) * step(vSigma, 1.0);
  // overlays thin out into the distance, so they never pile up into a glare at the vanishing point
  float farK = mix(1.0, 0.2, smoothstep(80.0, 600.0, vAhead));

  // the heat of ζ: −log |ζ|, dark where ζ is large, bright towards its zeros (capped, so a zero never blooms into a disc)
  float k = clamp((-logm + 2.2) / 5.0, 0.0, 1.0);
  vec3 col = mix(uNight * 0.6, uC0 * 0.7, smoothstep(0.0, 0.35, k));
  col = mix(col, uC2 * 0.85, smoothstep(0.35, 0.72, k));
  col = mix(col, uHeat * 0.9, smoothstep(0.78, 1.0, k));
  // ζ's direction as a soft tint of the surface (domain colouring; Ed, 2026-12-08: a curve of constant arg is only the
  // edge between colour regions now, not a line)
  col *= mix(vec3(1.0), 0.55 + 0.9 * cyc(arg / TAU + 0.5), 0.4 * farK);
  // over a pole's skirt, its colour, from its crown down to none at its foot
  col = skirtTint(col, vX, vAhead);
  col *= inside;

  float W = vWidth; // metres across the strip
  float dm = vSigma * W;
  float dr = (1.0 - vSigma) * W;
  float dc = abs(vSigma - 0.5) * W;
  // No lane lines (Ed, 2026-12-08: "remove the lane lines"; they ran down the middle of each lane, and before that
  // between lanes): the lanes read from the poles standing in them and the riders. The critical line stays, the one line.
  float onRoad = step(0.0, vLaneS) * step(vLaneS, 1.0);
  // The critical line: always a lane's own line (on an even road the surface is slid half a lane); one thin silvery line
  // (Ed, 2026-12-08: "critical line should be single, not double, and it should be thin and silvery"; it was a double
  // line in the zeros' colour), silver tinted a little with the zeros' colour, so it still drifts with the palette.
  // About 5 cm wide, never under a pixel and a bit, so it stays a fine thread far off.
  float clW = max(fwidth(dc), 1e-4);
  float cl = clamp(1.0 - (dc - 0.025) / (clW * 1.2), 0.0, 1.0) * min(1.0, 0.05 / clW + 0.35);
  // (below 0 no critical line at all: the puzzle field, Ed 2026-12-09, "Remove the central line")
  if (uCritLine < -0.5) {}
  else if (uCritLine < 0.5) col += mix(vec3(0.82, 0.86, 0.94), uHot, 0.22) * cl * 0.6 * onRoad * farK;
  else if (uDots < 0.5) col += critLine((vSigma - 0.5) * W) * onRoad * farK;
  else col += dotsCrit((vSigma - 0.5) * W, vAhead + uEdgeAlong, zeroPast(vAhead)) * onRoad * farK;
  // The edges: the continuous rails (look.ribbonEdge 0), or rows of studs of light (1; EDGE_STUD_SPACING), with only a
  // faint wash of the edge colour between them.
  float railL = exp(-dm * dm * 18.0) * 1.8;
  float railR = exp(-dr * dr * 18.0) * 1.8;
  if (uEdgeK > 0.0 && uDots > 0.5) {
    float studL, studR;
    col += dotsEdges(dm, dr, vAhead + uEdgeAlong, zeroPast(vAhead), studL, studR) * uEdgeK * farK * (1.0 - uFlat);
    railL = mix(railL, studL, uEdgeK);
    railR = mix(railR, studR, uEdgeK);
  } else if (uEdgeK > 0.0) {
    // In the critical line's pixel style (Ed, 2026-12-09: "and in a style to match the centre line"; question 547's pixel
    // trace, glitch.ts): each stud a crisp block of whole screen cells (glPixQ), split red and cyan a cell to either side,
    // now and then one stepping a cell aside, and breaking into the datamosh burst as each zero passes.
    float cell = uCell;
    float sAl = vAhead + uEdgeAlong;
    float fa = max(fwidth(sAl), 1e-4);
    // (faded out as the studs near a few cells apart far off, so they never shimmer or run into a line)
    float seen = 1.0 - smoothstep(${(EDGE_STUD_FADE[0] * EDGE_STUD_SPACING).toFixed(2)}, ${(EDGE_STUD_FADE[1] * EDGE_STUD_SPACING).toFixed(2)}, fa);
    float sQ = glPixQ(sAl, cell);
    float dmQ = glPixQ(dm, cell);
    float drQ = W - dmQ;
    float cellA = cell * max(length(vec2(dFdx(dm), dFdy(dm))), 1e-5);
    float cellL = cell * max(length(vec2(dFdx(sAl), dFdy(sAl))), 1e-5);
    float hl = max(uStudLen * 0.5, 0.55 * cellL);
    float hw = max(${(EDGE_STUD_W / 2).toFixed(3)}, 0.55 * cellA);
    float idx = floor(sQ / ${EDGE_STUD_SPACING.toFixed(1)});
    float ph = sQ - (idx + 0.5) * ${EDGE_STUD_SPACING.toFixed(1)};
    float stL = glStep(idx, 1.0, 5.0, uTime, 0.18) * cellA;
    float stR = glStep(idx + 517.0, 1.0, 5.0, uTime, 0.18) * cellA;
    float sx = dFdx(dm) * cell;
    float sxa = dFdx(sAl) * cell;
    float xL = dmQ - ${EDGE_STUD_IN.toFixed(2)} - stL;
    float xR = drQ - ${EDGE_STUD_IN.toFixed(2)} - stR;
    float coreL = glBand(xL, hw) * glBand(ph, hl);
    float coreR = glBand(xR, hw) * glBand(ph, hl);
    vec3 splitL = vec3(glBand(xL + sx, hw) * glBand(ph + sxa, hl), vec2(glBand(xL - sx, hw) * glBand(ph - sxa, hl)));
    vec3 splitR = vec3(glBand(xR - sx, hw) * glBand(ph + sxa, hl), vec2(glBand(xR + sx, hw) * glBand(ph - sxa, hl)));
    // a blocky glow a cell round each
    float ringL = glBand(xL, hw + cellA) * glBand(ph, hl + cellL);
    float ringR = glBand(xR, hw + cellA) * glBand(ph, hl + cellL);
    float studL = (coreL * 2.4 + ringL * 0.35) * seen;
    float studR = (coreR * 2.4 + ringR * 0.35) * seen;
    col += (splitL * (1.0 - coreL) + splitR * (1.0 - coreR)) * 0.7 * seen * uEdgeK * farK;
    // the burst as each zero passes, in step with the critical line's (the nearest zero, metres past it)
    float aC = glPixQ(vAhead, cell);
    float zs = 1e4;
    for (int i = 0; i < ${MAX_MARKS}; i++) {
      if (i >= uZeroN) break;
      float dz = aC - uZeros[i];
      if (abs(dz) < abs(zs)) zs = dz;
    }
    float bz = glBurst(zs, 22.0, 12.0);
    if (bz > 0.01) {
      vec3 mo = glMosh(cell, bz, uTime);
      float hwB = mix(hw, 0.35 + 0.9 * mo.z, bz);
      float jit = (mo.z - 0.5) * 0.6 * bz;
      vec3 bc = mix(cyc(mo.x + idx * 0.01), vec3(1.0), step(0.9, mo.x));
      col += bc * (glBand(xL + jit, hwB) + glBand(xR - jit, hwB)) * mo.y * bz * 0.9 * uEdgeK * farK;
    }
    railL = mix(railL, studL, uEdgeK);
    railR = mix(railR, studR, uEdgeK);
  }
  col += uRailL * (railL + exp(-abs(dm) * 1.1) * 0.2) * farK;
  col += uRailR * (railR + exp(-abs(dr) * 1.1) * 0.2) * farK;
  // each zero's hot spot on the critical line, under its gate (the Gram ticks are gone: Ed, 2026-12-08)
  for (int i = 0; i < ${MAX_MARKS}; i++) {
    if (i >= uZeroN) break;
    float dz = vAhead - uZeros[i];
    // (none in the puzzle field, which has no gates: "They also have a little mark on the ribbon in their centre")
    col += farK * farK * uHot * exp(-(dz * dz * 0.6 + dc * dc * 8.0)) * 0.9 * (1.0 - uFlat);
  }
  col *= 1.0 - 0.6 * smoothstep(200.0, 700.0, vAhead);
  // Outside the rails the strip is only the rails' glow: there it is as opaque as it is bright, and where that is faint it
  // is not drawn at all, so it writes no depth. (Its margin was drawn dark and wrote depth for metres beyond the rail:
  // invisible over the void, but where a fork's branch lies level with the road, as it has since forks in hyperspace keep
  // their level, the margin hid the branch behind it and left ragged black holes onto the void beside the bikes; the
  // coordinator's live check, 2026-12-08; test/stripMath.test.ts keeps the rule.)
  float glowA = clamp(max(col.r, max(col.g, col.b)) * 1.5, 0.0, 1.0);
  float edgeA = max(inside, min(glowA, max(exp(-abs(dm) * 0.9), exp(-abs(dr) * 0.9))));
  // (between the studs that glow is faint, and drawn that opaque it would lay a dark seam along the edge over the
  // surface beyond: there it fades as its square instead)
  edgeA = mix(edgeA, max(inside, edgeA * glowA), uEdgeK);
  if (inside < 0.5 && edgeA < ${MARGIN_CUT}) discard;
  gl_FragColor = vec4(col, edgeA * vAlpha * (1.0 - smoothstep(350.0, ${AHEAD_MAX - 20}.0, vAhead)));
  if (any(isnan(gl_FragColor)) || any(isinf(gl_FragColor))) gl_FragColor = vec4(0.0);
  gl_FragColor.rgb = clamp(gl_FragColor.rgb, 0.0, 8.0);
}
`;

export const POLE_VERT = /* glsl */ `
uniform vec2 uSize;
uniform float uPixel;
attribute float aFade;
attribute vec3 aFoot;
attribute vec3 aTop;
attribute float aHit;
attribute float aGrow;
varying vec2 vUv;
varying float vDepth;
varying float vWide;
varying float vFade;
varying vec3 vFoot;
varying vec3 vTop;
varying float vHit;
varying float vGrow;
void main() {
  vUv = position.xy * 2.0;
  // growing (poleRise): its height scaled from its base, the base staying 0.3 m under its foot
  vGrow = max(aGrow, 0.001);
  float h = uSize.y * vGrow;
  vFade = aFade;
  vFoot = aFoot;
  vTop = aTop;
  vHit = aHit;
  vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4(0.0, h * 0.5 - 0.3, 0.0, 1.0);
  // Never thinner on screen than about 26 pixels across (its glowing spine a few), so a far pole still reads on a
  // phone: far off the quad widens and the drawing inside keeps its spine a few pixels wide (vWide > 1).
  float depth = max(1.0, -mvPosition.z);
  float least = depth * uPixel * 26.0;
  vWide = max(1.0, least / uSize.x);
  mvPosition.x += position.x * uSize.x * vWide;
  mvPosition.y += position.y * h;
  vDepth = -mvPosition.z;
  gl_Position = projectionMatrix * mvPosition;
}
`;

export const POLE_FRAG = /* glsl */ `
float sq(float x) { return x * x; }
uniform float uTime;
uniform float uGlow;
uniform float uSizeY;
varying vec2 vUv;
varying float vDepth;
varying float vWide;
varying float vFade;
varying vec3 vFoot;
varying vec3 vTop;
varying float vHit;
varying float vGrow;
void main() {
  // (its height in metres as it grows: the drawing stretches with it, so its bands and top keep their places along it)
  float sizeY = uSizeY * vGrow;
  // its top colour (by how far ahead it is: poleTopStep), the hazard colour once it is close; whiter in its hot core
  vec3 uRing = vTop;
  vec3 uHot = mix(vTop, vec3(1.0), 0.6);
  // a funnel of light, |1/(s − a)| climbing to the pole: its outline, a spine and a dark core (its rings removed)
  vec2 q = vUv;
  // far off the quad is widened (vWide): the funnel is drawn at its own width in the middle, the glow fills the rest
  vec2 qf = vec2(q.x * vWide, q.y);
  float y = q.y * 0.5 + 0.5; // 0 at the ribbon, 1 at the top
  // The base is the ribbon's own colour (Ed, 2026-12-08: "poles should be much more ribbon coloured at the base, up to
  // about the height of a bike, then fade to hazard"): its heat colour where the pole stands (vFoot, worked out from the
  // same ζ and palette as the ribbon) up to about a metre, blending to the hazard colour by about 1.8 m.
  float ym = y * sizeY - 0.3;
  // (Ed, 2026-12-08: "the colour fade at the bottom of the poles should be smoother, so they only become their colour
  // towards the top": a long, smooth ramp from the ribbon's colour at the foot to the hazard colour, fully reached only in
  // the top fifth or so, no band; the top and the beam carry the hazard far off. It was ribbon to 0.9 m, hazard by 1.8 m.)
  float haz = smoothstep(0.04, 0.82, y);
  haz *= haz * (3.0 - 2.0 * haz);
  // (Ed, 2026-12-09: the foot is the colour of the skirt's crown it stands in, the ribbon's heat tinted with its own top
  // colour as the ribbon's is there (skirtTint), so no pool of another colour shows where they meet; it was the ribbon's
  // heat made half as bright again)
  vec3 crown = mix(vFoot, vTop * ${SKIRT_TINT_BRIGHT.toFixed(2)}, ${SKIRT_TINT.toFixed(2)});
  vec3 ringC = mix(crown, uRing, haz);
  vec3 hotC = mix(crown, uHot, haz);
  float rad = 0.07 / (y + 0.07) * 0.95;
  float x = abs(qf.x);
  float edge = exp(-sq((x - rad) / 0.03));
  // (no bright spine up the middle any more: Ed, 2026-12-09, "remove the line that's drawn vertically in the middle of
  // poles")
  // (No rings down the funnel: Ed, 2026-12-09, "Remove them", of the horizontal bands drifting down to the foot. In their
  // place an even fill inside the funnel at their average strength, so the pole keeps its body without the stripes.)
  float body = 0.16 * step(x, rad);
  vec3 col = ringC * (edge * 2.0 + body * 0.45);
  float a = clamp(edge + body * 0.35, 0.0, 1.0) * smoothstep(1.0, 0.6, y);
  // The glow (Ed, 2026-12-07: "poles need to be more visible; glow probably will do the trick"): a bright beam up the
  // middle, past the bloom's threshold so it blooms, and a soft halo round it, in the hazard colour, the whole height;
  // far off (widened) the beam keeps a few pixels' width, so a pole reads as a beacon well ahead.
  // (q: across the drawn quad, 1 at its edge. Close up the beam is about 13 cm wide and the halo about 1.3 m; far off,
  // where the quad is 26 pixels wide, they settle at about 1.5 and 5 pixels.)
  float bx = abs(q.x);
  float far = 1.0 - 1.0 / vWide;
  float beamW = 0.03 / vWide + 0.11 * far;
  float haloW = 0.3 / vWide + 0.38 * far;
  // (the beam only far off, where the whole pole is a few pixels wide and the beam is the pole: close up it drew a line
  // up the pole's middle, which Ed asked to be taken away, 2026-12-09)
  float beam = exp(-bx * bx / (beamW * beamW)) * smoothstep(1.0, 0.75, y) * smoothstep(0.75, 0.95, far);
  float halo = exp(-bx * bx / (haloW * haloW)) * smoothstep(1.0, 0.5, y) * (0.55 + 0.45 * smoothstep(0.0, 0.3, y));
  col += uGlow * (hotC * beam * 2.6 + ringC * halo * 0.9);
  a = max(a, clamp(uGlow * (beam + halo * 0.6), 0.0, 1.0));
  // A bike ridden into it (Ed, 2026-12-08: "more 'laser beam' like"): the whole pole sears, a white-hot beam its full
  // height in a wide flare of its colour, dying away over POLE_SEAR seconds.
  float searW = 0.05 + 0.1 * vHit;
  float sear = vHit * exp(-bx * bx / (searW * searW)) * smoothstep(1.0, 0.85, y);
  col += vec3(1.0) * sear * 4.0 + uHot * vHit * exp(-bx * bx / 0.25) * 1.5;
  a = max(a, clamp(sear + vHit * exp(-bx * bx / 0.25) * 0.7, 0.0, 1.0));
  // The foot melts into the ribbon (Ed, 2026-12-08: "the bottom of poles should merge more smoothly into the ribbon,
  // colour-wise; they look very stuck on"): the funnel fades out over its lowest two metres or so, down to nothing at the
  // ribbon (the quad's foot is 0.3 m under it), so no edge shows where they meet; the ribbon pools the hazard colour
  // softly round it instead (RIBBON_FRAG). It was a hard, flared outline with a dark disc at the foot.
  // (Now over its lowest 0.4 m only, so the ribbon-coloured base shows; it was about two metres.)
  float foot = smoothstep(0.3 / sizeY, 0.7 / sizeY, y);
  a *= foot * foot;
  col *= foot;
  // nothing in the camera's face: gone within 4 m, whole from 12 m; and fading in once placed
  a *= smoothstep(4.0, 12.0, vDepth) * vFade;
  col *= vFade;
  gl_FragColor = vec4(col, a);
  if (any(isnan(gl_FragColor)) || any(isinf(gl_FragColor))) gl_FragColor = vec4(0.0);
}
`;

/**
 * A zero's gate of light (GATE_OVER): a thin band round a circle across the road, made as a ring of quads (only the band
 * is drawn, never the circle's inside, so it costs a few pixels however near), its centre on the strip's middle at the
 * ribbon. Always a circle (Ed, 2026-12-08: "the zero gate arch should be a circle"): turned rigidly with the strip (bend.ts
 * TWIST_RIGID), never bent by its bow, wide enough that the bowed strip's rails lie inside it; the part of it under the
 * surface is not drawn (Ed: "you shouldn't see the parts of the circle that are below the ribbon"), cut off along the
 * bowed surface itself, beyond the rails too, so the circle stands round the road and goes down into the surface each
 * side. (It was bent with the bow as a surface, and read as an arch.) The band's half-width keeps a few pixels far off, its line about a pixel and a bit.
 */
export const GATE_VERT = /* glsl */ `
#define TWIST_RIGID
uniform float uPixel;
attribute vec2 aG; // angle round the circle (radians), across the band (-1 inside to 1 outside)
attribute vec4 aGate; // radius (m), flash, fade, 1 for a burst
attribute float aBow; // the strip's bow there (its surface stands bow · x² above its middle, x metres across)
varying float vAcross, vAng, vFlash, vFade, vDepth, vFar, vLine, vBurst, vAbove;
void main() {
  vec4 c = modelViewMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
  float depth = max(1.0, -c.z);
  float px = depth * uPixel;
  // the band: a glow about 0.9 m either side close up, never under 4 pixels far off; its line a fifth of a metre or 1.2 pixels
  float hw = max(0.9, px * 4.0) * (1.0 + 2.0 * aGate.w);
  vLine = max(0.1, px * 1.2) * (1.0 + 3.0 * aGate.w) / hw;
  vAcross = aG.y;
  vAng = aG.x;
  vFlash = aGate.y;
  vFade = aGate.z;
  vBurst = aGate.w;
  vFar = smoothstep(80.0, 450.0, depth);
  float r = aGate.x + aG.y * hw;
  vec2 q = vec2(cos(aG.x), sin(aG.x)) * r;
  // how far above the bowed surface (the ribbon and the surface beyond its rails) this point of the circle is
  vAbove = q.y - aBow * q.x * q.x;
  vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4(q, 0.0, 1.0);
  vDepth = -mvPosition.z;
  gl_Position = projectionMatrix * mvPosition;
}
`;

export const GATE_FRAG = /* glsl */ `
uniform vec3 uColor;
uniform float uTime;
uniform float uOpen;
varying float vAcross, vAng, vFlash, vFade, vDepth, vFar, vLine, vBurst, vAbove;
void main() {
  // none of it below the surface (Ed, 2026-12-08: "you shouldn't see the parts of the circle that are below the ribbon");
  // but in the ending (uOpen up to 1), as the ribbon fades, each gate is revealed as the full circle (Ed, 2026-12-08:
  // "one thing that shouldn't disappear when you win are the circle arcs ... they should be revealed as full circles")
  float below = vAbove < 0.0 ? uOpen : 1.0;
  if (below <= 0.0) discard;
  float a = abs(vAcross);
  float line = exp(-a * a / (vLine * vLine));
  float halo = exp(-a * a * 4.0) * 0.3;
  // the shimmer: sparkles running round the ring, two patterns against each other
  float sh = 0.55 + 0.45 * sin(vAng * 13.0 + uTime * 7.0) * sin(vAng * 5.0 - uTime * 3.1);
  float near = 1.0 - vFar;
  // dim far off, a thin outline (like the ring rows), up as the bikes near it, flashing as they go through
  float lit = mix(0.3, 0.9, near) * mix(0.6, 1.0, sh) + 3.0 * vFlash;
  vec3 col = uColor * (line * 1.7 + halo) * lit;
  col = mix(col, vec3(lit * line), clamp(0.25 * sh * near + 0.7 * vFlash, 0.0, 0.85));
  // fading out over its last 4 m down to the surface, rather than stopping at it (Ed, 2026-12-08: "the circular arc gate
  // should fade out when it meets the ribbon instead of just stop")
  float meet = mix(smoothstep(0.0, 4.0, vAbove), 1.0, uOpen);
  col *= vFade * smoothstep(2.0, 7.0, vDepth) * meet * meet * below;
  // never brighter than a ring row's cap far off (so never over a pole), but for the flash as the bikes go through
  float cap = mix(${(RING_CAP * 0.8).toFixed(3)}, 3.0, clamp(vFlash, 0.0, 1.0));
  float peak = max(col.r, max(col.g, col.b));
  if (peak > cap) col *= cap / peak;
  gl_FragColor = vec4(col, 1.0);
  if (any(isnan(gl_FragColor)) || any(isinf(gl_FragColor))) gl_FragColor = vec4(0.0);
}
`;

// Each dot is drawn as a streak (Ed, 2026-12-07: "the dirichlet dots should streak", a jump to hyperspace): a thin quad
// pointing straight out from the centre, its head at the dot, its tail reaching back towards the centre, longer the
// further out it is and the faster the bikes go, brightest at the head.
export const PTS_VERT = /* glsl */ `
#define TUNNEL_CURVE ${TUNNEL_CURVE.toFixed(2)}
attribute float aP;
attribute vec2 aDir;
uniform float uCount, uTurn, uFlow, uLen, uNear, uFar, uR0, uR1, uWidthPx, uOpen;
uniform float uWinkT, uWinkDur, uDotScale;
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

/**
 * The light curtains hanging below the ribbon's edges (EDGE_CURTAIN_DEPTH; Ed, 2026-12-09, question 546). Each row of
 * the strip gives two points down each edge, at the rail and EDGE_CURTAIN_DEPTH metres below it; as a surface of the
 * twist (TWIST_SURFACE) the depth below is taken along the bowed strip's normal, so the curtain hangs off whichever way
 * the strip is turned. It rides up over a pole's skirt with the strip.
 */
export const CURTAIN_VERT = /* glsl */ `
#define TWIST_SURFACE
uniform vec4 uSing[${MAX_SING}];
uniform int uSingN;
attribute float aAhead;
attribute float aAlpha;
attribute float aSide;
attribute float aDown;
varying float vAhead;
varying float vAlpha;
varying float vSide;
varying float vDown;
${SKIRT_GLSL}
void main() {
  vAhead = aAhead;
  vAlpha = aAlpha;
  vSide = aSide;
  vDown = aDown;
  vec3 p = position;
  float keep = 1.0;
  for (int i = 0; i < ${MAX_SING}; i++) {
    if (i >= uSingN) break;
    vec4 c = uSing[i];
    keep *= 1.0 - c.w * skirtF(p.x - c.x, aAhead - c.y);
  }
  p.y += ${SKIRT_HEIGHT.toFixed(1)} * (1.0 - keep);
  vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mvPosition;
}
`;

/**
 * The curtain's light: added (no depth written), the edge colour brightest at the rail and fading to nothing at the
 * foot, with streaks falling down it in columns CURTAIN_COL metres wide, each at its own pace; the streaks fade into the
 * even veil where a column gets near a pixel wide, and the whole curtain fades into the distance as the strip does.
 */
export const CURTAIN_FRAG = /* glsl */ `
uniform vec3 uRailL, uRailR;
uniform float uEdgeK, uEdgeAlong, uTime, uStudLen, uCell;
uniform float uZeros[${MAX_MARKS}];
uniform int uZeroN;
varying float vAhead;
varying float vAlpha;
varying float vSide;
varying float vDown;
${GLITCH_GLSL}
${LIGHT_DOTS_GLSL}
${ZERO_GLSL}
uniform float uDots;
// The curtains in the smooth language (look.ribbonDots 1 to 3): a soft veil pouring from each edge light, with motes of
// light drifting down it (beads: gathered under the dots; motes: all along) or soft streaks running down under each
// cat's eye; fuller at a zero.
vec3 dotsCurtain() {
  float v = clamp(vDown, 0.0, 1.0);
  float m = v * ${EDGE_CURTAIN_DEPTH.toFixed(1)};
  float sAl = vAhead + uEdgeAlong;
  float fwA = max(fwidth(sAl), 1e-5);
  float fwM = max(fwA, max(fwidth(m), 1e-5));
  vec3 c = mix(uRailL, uRailR, vSide);
  float b = zeroSwell(zeroPast(vAhead));
  float P = uDots < 1.5 ? 3.0 : ${EDGE_STUD_SPACING.toFixed(1)};
  float ph = (fract(sAl / P) - 0.5) * P;
  float seen = ldSeen(P, fwA);
  float spread = 0.25 + m * 0.6;
  float fan = exp(-ph * ph / (spread * spread)) * 0.5 / spread;
  float pour = uDots > 2.5 ? 0.5 : mix(0.3, fan, seen);
  float veil = exp(-m * 0.55) * (1.0 - smoothstep(0.55, 1.0, v));
  float lip = exp(-m * m * 6.0);
  float k;
  if (uDots < 1.5 || uDots > 2.5) {
    // motes falling at 1.1 m/s, swaying a little as they go
    float fall = mod(uTime * 1.1, 60.0);
    vec2 p = vec2(sAl + 0.12 * sin(m * 1.3 + uTime * 0.7), m - fall + 60.0);
    float dens = (uDots < 1.5 ? 0.4 : 0.6) + 0.35 * b;
    float mo = ldMotes(p, vec2(0.5, 0.6), 0.04, fwM, uTime, dens, 21.0 + vSide * 13.0, vec2(2400.0, 60.0));
    float wgt = uDots < 1.5 ? mix(1.0, clamp(fan * 2.5, 0.0, 1.6), seen) : 1.0;
    float lipK = uDots < 1.5 ? fan * seen * 1.4 : 0.35;
    k = veil * 0.26 * (0.5 + pour) + lip * lipK + mo * ldSeen(0.5, fwA) * wgt * 2.2 * (0.25 + veil);
  } else {
    // soft streaks of light running down under the studs, round-ended, each column at its own pace
    float colN = floor(sAl / ${CURTAIN_COL.toFixed(2)});
    float h = ldH(vec2(mod(colN, ${(EDGE_WRAP / CURTAIN_COL).toFixed(1)}), vSide * 97.0));
    float pace = 0.5 * (1.0 + floor(h * 3.0));
    float fall = fract(v * 0.9 - mod(uTime, 20.0) * pace + h * 7.0);
    float streak = smoothstep(0.0, 0.08, fall) * (1.0 - smoothstep(0.08, 0.55, fall));
    float across = 1.0 - abs(fract(sAl / ${CURTAIN_COL.toFixed(2)}) - 0.5) * 2.0;
    float sharp = 1.0 - smoothstep(${(CURTAIN_COL * 0.25).toFixed(2)}, ${(CURTAIN_COL * 0.8).toFixed(2)}, fwA);
    streak = mix(0.35, streak * smoothstep(0.1, 0.7, across) * (0.4 + 0.6 * h), sharp);
    k = veil * (0.32 + 0.9 * streak) * (0.45 + pour) + lip * fan * seen * 1.5;
  }
  return c * k * (1.0 + b);
}
float hash1(float n) { return fract(sin(n * 12.9898 + 4.1414) * 43758.5453); }
void main() {
  if (vAlpha <= 0.001) discard;
  if (uDots > 0.5) {
    vec3 rgb = dotsCurtain();
    rgb *= mix(1.0, 0.35, smoothstep(80.0, 600.0, vAhead)) * (1.0 - 0.6 * smoothstep(200.0, 700.0, vAhead)) * (1.0 - smoothstep(350.0, ${AHEAD_MAX - 20}.0, vAhead));
    rgb *= smoothstep(${(AHEAD_MIN).toFixed(1)}, ${(AHEAD_MIN + 40).toFixed(1)}, vAhead);
    gl_FragColor = vec4(clamp(rgb * vAlpha * uEdgeK, 0.0, 4.0), 1.0);
    if (any(isnan(gl_FragColor)) || any(isinf(gl_FragColor))) gl_FragColor = vec4(0.0);
    return;
  }
  // In the critical line's pixel style (glitch.ts): everything worked out at the middle of its screen cell, so the
  // curtain comes out in blocks, its streaks falling blocks of light a cell at a time.
  float cell = uCell;
  float v = clamp(vDown, 0.0, 1.0);
  float mQ = clamp(glPixQ(v, cell), 0.0, 1.0) * ${EDGE_CURTAIN_DEPTH.toFixed(1)}; // metres below the edge
  float sAl = vAhead + uEdgeAlong;
  float sQ = glPixQ(sAl, cell);
  float fa = max(fwidth(sAl), 1e-4);
  float sxa = dFdx(sAl) * cell;
  float colN = floor(sQ / ${CURTAIN_COL.toFixed(2)});
  float h = hash1(mod(colN, ${(EDGE_WRAP / CURTAIN_COL).toFixed(1)}) + vSide * 97.0);
  // (paces of 0.5, 1 or 1.5 falls a second, so the clock can wrap every 20 s without a jump; the strip's own clock, so
  // the bursts keep in step with the studs' and the critical line's)
  float pace = 0.5 * (1.0 + floor(h * 3.0));
  float fall = fract(mQ / ${EDGE_CURTAIN_DEPTH.toFixed(1)} * 0.9 - mod(uTime, 20.0) * pace + h * 7.0);
  // a block falling down each column: a bright head and a dimmer block of trail, a gap between columns
  float blk = glBand(fall - 0.06, 0.06) + glBand(fall - 0.24, 0.12) * 0.4;
  float cx = fract(sQ / ${CURTAIN_COL.toFixed(2)}) - 0.5;
  float inCol = glBand(cx, 0.3);
  // split red and cyan a cell to either side on screen
  vec3 split = vec3(glBand(fract((sQ + sxa) / ${CURTAIN_COL.toFixed(2)}) - 0.5, 0.3), vec2(glBand(fract((sQ - sxa) / ${CURTAIN_COL.toFixed(2)}) - 0.5, 0.3)));
  float sharp = 1.0 - smoothstep(${(CURTAIN_COL * 0.25).toFixed(2)}, ${(CURTAIN_COL * 0.8).toFixed(2)}, fa);
  float streak = mix(0.3, blk * inCol * (0.4 + 0.6 * h), sharp);
  // The veil pours from the studs (so the edge stays a row of lights, never a line): under each stud a bright lip and a
  // fan of light spreading as it falls, merging lower down into an even veil fading to nothing at the foot; where the
  // studs are faded out (far off) only the even veil is left.
  float ph = (fract(sQ / ${EDGE_STUD_SPACING.toFixed(1)}) - 0.5) * ${EDGE_STUD_SPACING.toFixed(1)};
  float spread = uStudLen * 0.5 + mQ * 0.7;
  float fan = exp(-ph * ph / (spread * spread)) * ${(EDGE_STUD_LEN * 0.8).toFixed(2)} / spread;
  float seen = 1.0 - smoothstep(${(EDGE_STUD_FADE[0] * EDGE_STUD_SPACING).toFixed(2)}, ${(EDGE_STUD_FADE[1] * EDGE_STUD_SPACING).toFixed(2)}, fa);
  float pour = mix(0.3, fan, seen);
  float veil = exp(-mQ * 0.55) * (1.0 - smoothstep(0.55, 1.0, mQ / ${EDGE_CURTAIN_DEPTH.toFixed(1)}));
  float lip = exp(-mQ * mQ * 6.0);
  float farK = mix(1.0, 0.35, smoothstep(80.0, 600.0, vAhead));
  vec3 c = mix(uRailL, uRailR, vSide);
  float k = veil * (0.32 + 0.9 * streak) * (0.45 + pour) + lip * fan * seen * 1.5;
  vec3 rgb = c * k + split * blk * veil * (1.0 - inCol) * 0.35 * sharp;
  // the burst as each zero passes (as the critical line's and the studs'): blocks of light lit at random down the curtain
  float aC = glPixQ(vAhead, cell);
  float zs = 1e4;
  for (int i = 0; i < ${MAX_MARKS}; i++) {
    if (i >= uZeroN) break;
    float dz = aC - uZeros[i];
    if (abs(dz) < abs(zs)) zs = dz;
  }
  float bz = glBurst(zs, 22.0, 12.0);
  if (bz > 0.01) {
    vec3 mo = glMosh(cell, bz, uTime);
    rgb += mix(c, vec3(1.0), step(0.75, mo.x)) * mo.y * bz * (1.0 - smoothstep(0.0, 0.6, v)) * 0.8;
  }
  rgb *= farK * (1.0 - 0.6 * smoothstep(200.0, 700.0, vAhead)) * (1.0 - smoothstep(350.0, ${AHEAD_MAX - 20}.0, vAhead));
  // (fades in from the strip's near end behind the camera)
  rgb *= smoothstep(${(AHEAD_MIN).toFixed(1)}, ${(AHEAD_MIN + 40).toFixed(1)}, vAhead);
  gl_FragColor = vec4(rgb * vAlpha * uEdgeK, 1.0);
  if (any(isnan(gl_FragColor)) || any(isinf(gl_FragColor))) gl_FragColor = vec4(0.0);
  gl_FragColor.rgb = clamp(gl_FragColor.rgb, 0.0, 4.0);
}
`;
