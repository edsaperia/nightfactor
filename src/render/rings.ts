/**
 * The arches of light over a split's wider half (Ed, 2026-12-11; the rules' `Ramp.arch`, src/sim/hyperspace.ts): a zero's
 * gate of light standing half out of the floor over the arch's lanes, its +1 at its top, and before it a count-in of
 * polygons (archPolySides). Each side is white-hot while the bikes fill that edge of its lanes exactly, and glows in the
 * hazard colour while the formation overlaps it across the split; filled exactly, it bursts as the bikes go through.
 *
 * It shimmers, and it comes in from RING_SHOW metres, fading in. It is drawn in the zeros' near-white (`color`), under
 * RING_CAP but where it is lit, so it never hides what is ahead.
 *
 * One draw call (an instanced quad, the shape drawn in its shader) and the +1's sprite, compiled with the scene at load
 * (the mesh is always in it, with no instances while there is no arch). Drawing only: where the arches are, and what they
 * pay, is the rules'. The rows of rings and of polygons this grew out of are in docs/HYPERSPACE-IDEAS.md.
 */
import { rowW, standOn } from './bend';
import { levelsText } from '../levelsOn';
import * as THREE from 'three';
import type { Ramp } from '../sim/sim';
import { inRampLanes } from '../sim/rampLanes';
import { live, quietly } from './colors';
import { RUNUP_MAX_LENGTH } from './runupPattern';

/** the bikes' flash as they go through an arch they filled */
export const ARCH_BLUE = 0x2f7bff;
/** the through-the-arch burst: how long it lasts (seconds) */
const RING_BURST_TIME = 0.55;
/** an arch's radius over one lane, as a share of the lane's width (a little wider than the lane); ringScale for more */
export const RING_RADIUS = 0.63;
/** metres ahead an arch is first drawn, and over how many metres nearer it fades in */
export const RING_SHOW = 640;
const RING_SHOW_FADE = 140;
/** seconds an arch takes to fade in if it appears nearer */
const RING_FADE_IN = 0.35;
/** most shapes drawn at once (arches, their polygons and their bursts) */
const MAX_RINGS = 160;
/** an arch's +1 unlit: the grey of the number over an obstacle the bikes can ride through */
/** An arch's colour on the levels, its chevrons' and its +1's: the city's jump ramps' (ramps.ts rampColor), the palette's own, as bright as a colour goes. */
export function archColour(out: THREE.Color): THREE.Color {
  const c = live.ramp.color, top = Math.max(0.05, c.r, c.g, c.b);
  return out.copy(c).multiplyScalar(1 / top);
}
export const PLUS_GREY = new THREE.Color(0.42, 0.44, 0.5);
/** an arch's burst: how far it grows, and how bright it flashes (times a ring's) */
const ARCH_BURST_GROW = 1.35;
const ARCH_BURST = 0.3;
/** how much an arch flares as the bikes go through it (times a ring's), and the brightest its lit sides are drawn */
const ARCH_FLARE = 0.12;
const ARCH_LIT_CAP = 1.5;
// (the flash of an arch's half as it lights: how much brighter, how far past the cap, and how long it takes to settle)
const ARCH_FLASH = 3;
const ARCH_FLASH_CAP = 1.6;
const ARCH_FLASH_TIME = 0.22;
/** metres ahead of the bikes a burst is drawn, carried with them */
const BURST_AHEAD = 2;
/** the brightest an arch is drawn in any channel where it is not lit */
export const RING_CAP = 0.85;

/**
 * How much an arch flares, `ahead` metres in front of the bikes (negative once they are through it): nothing until the
 * front of the formation reaches it, a flash as they go through, dying away over the next twenty metres or so.
 */
export function ringFlare(ahead: number): number {
  if (ahead > 1.5) return 0;
  if (ahead > 0) return 1 - ahead / 1.5;
  return Math.exp(ahead / 9);
}

/** How many times a one-lane arch's size one over `span` lanes is: half their width and the one-lane arch's margin. */
export function ringScale(span: number | undefined): number {
  return !span || span <= 1 ? 1 : (0.5 * span + (RING_RADIUS - 0.5)) / RING_RADIUS;
}
/** the middle of an arch's lanes */
export function rowMid(r: Pick<Ramp, 'lane' | 'span'>): number {
  return r.lane + ((r.span ?? 1) - 1) / 2;
}

/** how far the shape's centre stands above its instance's place, in radii (the rise the arch's size is worked out from) */
const RISE = String(Math.SQRT1_2);

const VERT = /* glsl */ `
//@levels
uniform float uR, uPixel, uUp;
//@else
uniform float uR, uPixel;
//@end
attribute vec4 aRing; // metres before the arch, flare, fade, 1 for the arch itself, 2 for a burst
attribute vec2 aShape; // -2 the arch, -(10 + n) a polygon of n sides; its size (times a one-lane arch's)
attribute float aFill; // how the bikes fill it (ArchLight)
varying float vFill;
varying vec2 vQ;
varying float vS, vFlare, vFade, vLast, vLine, vDepth, vFar, vSides, vScale, vThin;
varying float vUp; // metres above the floor (the floor is where the shape's centre is: the instance is lowered by the rise)
void main() {
  vScale = aShape.y;
  vFill = aFill;
  vSides = aShape.x;
  vS = aRing.x;
  vFlare = aRing.y;
  vFade = aRing.z;
  vLast = aRing.w;
  vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4(0.0, uR * ${RISE}, 0.0, 1.0);
  float depth = max(1.0, -mvPosition.z);
  // Its line keeps about a pixel and a bit however far off, so it stays faintly visible; the shape itself shrinks with
  // distance like everything else.
  float px = depth * uPixel;
  // (a bigger one, over several lanes, a little thicker line: by the root of its size)
  vLine = min(0.45, max(0.06 * sqrt(aShape.y), px * 1.1) / (uR * aShape.y));
  // (a big one far off: its line held to an eighth of its radius, dimmed as it would have widened past that, so it stays
  // a thin ring of light rather than a thick band)
  vThin = 1.0;
  if (aShape.y > 1.01) { vThin = min(1.0, 0.12 / vLine); vLine = min(vLine, 0.12); }
  vFar = smoothstep(80.0, 400.0, depth);
  vQ = position.xy * 2.0 * 1.25;
  vec4 local = vec4(position.x * 2.0 * 1.25 * uR, uR * ${RISE} + position.y * 2.0 * 1.25 * uR, 0.0, 1.0);
  //@levels
  // (raised on the levels: the floor is uUp of its radius below its centre)
  vUp = (instanceMatrix * local).y - (instanceMatrix[3].y + uR * ${RISE} * aShape.y) + uR * uUp * aShape.y;
  //@else
  vUp = (instanceMatrix * local).y - (instanceMatrix[3].y + uR * ${RISE} * aShape.y);
  //@end
  mvPosition = modelViewMatrix * instanceMatrix * local;
  vDepth = -mvPosition.z;
  gl_Position = projectionMatrix * mvPosition;
}
`;

const FRAG = /* glsl */ `
uniform vec3 uColorBase, uHazard;
uniform float uTime, uR;
varying float vFill;
varying vec2 vQ;
varying float vS, vFlare, vFade, vLast, vLine, vDepth, vFar, vSides, vScale, vThin;
varying float vUp;
void main() {
  // An arch (Ed, 2026-12-11): a zero's gate of light in its own colour, each side white-hot while the bikes fill that edge
  // of its lanes exactly (vFill 3 + left + 2 right), fading out towards its top, where its +1 stands
  vec3 uColor = uColorBase;
  float aL = 0.0;
  float aR = 0.0;
  // (and a side glows in the hazard colour, plus 4 its left and plus 8 its right, while the formation overlaps that edge:
  // bikes in the arch's lanes and bikes beyond that edge of it, across the split; Ed, 2026-12-12. Only that side.)
  float code = floor(vFill + 0.005);
  float f = code - 3.0;
  // (the flash of a side just lit, in the hundredths: the left's in the units, the right's in the tens, each 0 to 9)
  float fr = (vFill - code) * 100.0 + 0.5;
  float qR = floor(fr / 10.0);
  float aFlash = (vQ.x < 0.0 ? floor(fr - 10.0 * qR) : qR) / 9.0;
  float hR = step(7.5, f);
  f -= 8.0 * hR;
  float hL = step(3.5, f);
  f -= 4.0 * hL;
  aR = step(1.5, f);
  aL = step(0.5, f - 2.0 * aR);
  float aWide = vQ.x < 0.0 ? hL : hR;
  if (aWide > 0.5) uColor = uHazard;
  float sideLit = aWide < 0.5 ? (vQ.x < 0.0 ? aL : aR) : 0.0;
  // (a half flashes brighter at the moment it lights, then settles: Ed, 2026-12-12, "When arch-halves light up, they
  // should flash brighter")
  float flash = aFlash * sideLit;
  float r = length(vQ);
  float ang = atan(vQ.y, vQ.x) - ${(Math.PI / 2).toFixed(10)}; // (a polygon stands with a corner straight up)
  // An arch's count-in polygon (archPolys; sides -(10 + n), n sides), standing and halved as the arch is: r becomes the
  // distance out in units of the polygon's own outline (1 on it), so the line and halo below draw it as a circle's.
  float nSides = vSides < -9.5 ? -vSides - 10.0 : 0.0;
  if (nSides > 2.5) {
    float seg = 6.2831853 / nSides;
    float local = mod(ang, seg) - 0.5 * seg;
    r = r * cos(local) / cos(0.5 * seg);
  }
  // the arch itself (1), a polygon before it (0), and a burst through it (2)
  float last = step(0.5, vLast) * (1.0 - step(1.5, vLast));
  float burst = step(1.5, vLast);
  // the ring's line, and a soft halo round it (wider in a burst)
  float d = abs(r - 1.0);
  float w = vLine * (1.0 + 0.6 * last + 3.0 * burst) * (1.0 + 1.3 * sideLit + 0.8 * aWide + 0.9 * flash);
  float line = exp(-d * d / (w * w)) * vThin;
  // (the halo kept within its quad: far off, where the line is widened to stay a pixel and more, a halo as wide grew
  // past the quad's edges and was cut off square, its corners showing; Ed, 2026-12-09)
  float wh = min(w, 0.06);
  // (faded by the distance out from the centre, not the square's edges, so whatever is cut off is cut round: the far
  // circle's thick line was cut square at the quad, its glow showing corners; Ed, 2026-12-09, with a picture)
  float edgeQ = 1.0 - smoothstep(1.06, 1.24, length(vQ));
  float halo = exp(-d * d / (0.02 + 4.0 * wh * wh)) * 0.25 * edgeQ;
  // Centred on the floor, nothing of it below, its line fading out over its last metres down to it (Ed, 2026-12-09, "The
  // way the zero arches are drawn is that the centre is at the ribbon level, and the line fades out when they hit the
  // ribbon. Make the hyperspace jump shapes the same"): 4 m, or less on a small one, burst and all.
  float above = vUp;
  if (above < 0.0) discard;
  float meet = smoothstep(0.0, min(4.0, 0.45 * uR * vScale), above);
  float under = meet * meet;
  float level = 0.55 + 0.45 * smoothstep(${RUNUP_MAX_LENGTH.toFixed(1)}, 0.0, vS);
  // Dimmer far off, brighter near (Ed, 2026-12-08: "so bright you can't see what's ahead").
  float near = 1.0 - vFar;
  float lit = (level * mix(0.15, 0.35, near) + 2.2 * vFlare + 0.4 * last * near);
  // The shimmer (Ed, 2026-12-09, "b"): sparkles running round, two patterns against each other, dimming and whitening the
  // line by turns
  float round_ = atan(vQ.y, vQ.x);
  float sh = 0.55 + 0.45 * sin(round_ * 13.0 + uTime * 7.0) * sin(round_ * 5.0 - uTime * 3.1);
  lit *= mix(0.6, 1.0, sh);
  lit += 1.6 * sideLit + 1.3 * aWide + ${ARCH_FLASH.toFixed(2)} * flash;
  vec3 col = uColor * (line * 1.8 + halo) * lit * edgeQ;
  // (the white part cut round as the rest is, edgeQ: a lit arch far off, its line widened, was cut square at its quad,
  // its glow showing corners; Ed, 2026-12-12)
  //@levels
  vec3 whitest = mix(uColor, vec3(1.0), 0.2);
  //@else
  vec3 whitest = vec3(1.0);
  //@end
  col = mix(col, whitest * lit * line * edgeQ, clamp(0.6 * vFlare + 0.25 * sh * near + 0.55 * sideLit, 0.0, 0.9));
  float up = vQ.y / max(length(vQ), 0.001);
  col *= 1.0 - smoothstep(0.55, 0.97, up) * (1.0 - 0.6 * burst);
  // nothing in the camera's face: gone within 3 m, whole from 9 m (added to what is behind: the colour carries the shape)
  float k = under * smoothstep(3.0, 9.0, vDepth) * vFade;
  col *= k;
  // Never brighter than RING_CAP in any channel but where a side is lit, so nothing ahead is lost behind it.
  float cap = mix(sideLit > 0.5 || aWide > 0.5 ? ${ARCH_LIT_CAP.toFixed(2)} : ${RING_CAP.toFixed(2)}, ${ARCH_LIT_CAP.toFixed(2)}, clamp(vFlare, 0.0, 1.0)) + ${ARCH_FLASH_CAP.toFixed(2)} * flash;
  float peak = max(col.r, max(col.g, col.b));
  if (peak > cap) col *= cap / peak;
  gl_FragColor = vec4(col, 1.0);
  if (any(isnan(gl_FragColor)) || any(isinf(gl_FragColor))) gl_FragColor = vec4(0.0);
  gl_FragColor.rgb = clamp(gl_FragColor.rgb, 0.0, 8.0);
}
`;

/**
 * The count-in before an arch (Ed, 2026-12-13: "the number of polygons is the number of lanes in the arch", then "The
 * arch should count as one. Our max is 7 I think; only 7s should have triangles, 6s start with squares, etc. They have no
 * +1. They light up and also show hazard if split like the circle. They're not dimmer but more translucent the further
 * forward from the arch they are", amended 2026-12-14, "Polygons don't need to be fainter than the circle": every one at
 * the arch's full strength): an arch of n lanes is the last of n shapes. The sides of the polygons before it,
 * nearest the arch first: an octagon, a heptagon, and so on down, so a 7-lane arch's first is a triangle, a 6-lane's a
 * square, a 4-lane's a hexagon. (A wider arch than 7, which the rules do not make, would only have more octagons.)
 */
export function archPolySides(span: number): number[] {
  return Array.from({ length: Math.max(0, Math.round(span) - 1) }, (_, i) => Math.max(3, 8 - i - Math.max(0, Math.round(span) - 7)));
}
/** seconds of riding before an arch over which its polygons stand, the first that far ahead of it */
export const ARCH_POLY_SECONDS = 2.25;
/** metres over which a polygon fades once the bikes have passed it */
const ARCH_POLY_GONE = 6;

/**
 * An arch's state as the rings draw it this frame, for what else lights with it (the chevrons on its outer lanes,
 * rowLanes.ts): `fill` the arch's own code (3, plus 1 its left half lit, plus 2 its right; or plus 4 and 8 for a side the
 * formation overlaps across the split, nothing lit), `flashL` and `flashR` each half's flash as it lights (1 at once, dying
 * away over ARCH_FLASH_TIME), and the arch's colour.
 */
export interface ArchLight { fill: number; flashL: number; flashR: number; color: THREE.Color }

/**
 * On hyperspace's levels an arch and its polygons stand two thirds of their height above the road (Ed, 2026-12-22, question
 * 721: "Okay, 2/3."): the centre a third of the radius up, and the radius this much more, so each still meets the road at
 * the outer edges of its lanes. (Without the levels, half of it is below the floor.)
 */
const RAISED = 1 / 3;
const RAISED_SCALE = 1 / Math.sqrt(1 - RAISED * RAISED);

/** Where an arch's road is at d: how far aside of your road's lanes, and how high; null where its lanes are not on it. */
export type ArchPlace = (r: Ramp, d: number) => { row: number; y: number; fade?: number } | null;

export class RingRows {
  /**
   * On hyperspace's levels (rules 31): arches raised (RAISED), and never red: a side is lit when it is filled and unlit when
   * it is not (Ed, 2026-12-22: "I don't think we need red lights on arches anymore, since they don't line up with splits").
   */
  levels = false;
  private readonly own = new THREE.Color();
  /** an arch pays a formation wider than it (tuning.archWider) */
  wider = false;
  /** each arch ahead's state as last drawn, by its ramp's id (ArchLight) */
  readonly archLights = new Map<number, ArchLight>();
  /** the count-in of polygons before each arch (look.polys, ?polys=1; archPolySides) */
  archPolys = false;
  // Three.js ids draw on Math.random: everything here is made quietly, so a seeded run is otherwise unchanged.
  readonly group = quietly(() => new THREE.Group());
  private readonly mesh: THREE.InstancedMesh;
  private readonly mat: THREE.ShaderMaterial;
  private readonly info: THREE.InstancedBufferAttribute;
  private readonly m4 = new THREE.Matrix4();
  /** when each arch (by its ramp's id) was first drawn, for its fade-in */
  private seen = new Map<number, number>();
  /** When each side of each arch last lit (-1 while it is not), by the arch's id: the flash. */
  private litAt = new Map<number, { l: number; r: number }>();
  private time = 0;
  /** the bursts through an arch: its middle's x, when, its size */
  private bursts: { x: number; at: number; scale: number }[] = [];
  private shape: THREE.InstancedBufferAttribute;
  private fill: THREE.InstancedBufferAttribute;
  /** an arch's +1, standing at its top (tuning.hyperspaceArches): one sprite, at the nearest arch ahead */
  private readonly plus: THREE.Sprite;
  private labelUsed = false;
  private archLabel(row: number, x: number, y: number, z: number, fade: number, fill: number): void {
    if (this.labelUsed) return;
    this.labelUsed = true;
    // Its two states (Ed, 2026-12-12): unlit, grey like the number over an obstacle smaller than you; lit, only when both
    // sides of the arch are filled, bright white like the arch (its glow less than the arch's, the sprite at white and
    // no more) and larger. With one side filled, or the formation overlapping an edge, it is unlit.
    const both = fill === 6;
    this.plus.position.set(x, y, z);
    standOn(this.plus, row);
    // (larger: Ed, 2026-12-12; it was 1.15 to 1.6 lanes across)
    const w = this.laneWidth * (both ? 3.4 : 2.5);
    this.plus.scale.set(w, w * 0.5, 1);
    const m = this.plus.material;
    if (this.levels) archColour(m.color).multiplyScalar(both ? 1 : 0.6);
    else if (both) m.color.setRGB(1, 1, 1);
    else m.color.copy(PLUS_GREY);
    m.opacity = fade * (both ? 1 : 0.6);
  }

  /** The bikes went through an arch they filled (its middle at x, `scale` its size): its light bursts round them. */
  burst(x: number, scale: number): void {
    this.bursts.push({ x, at: this.time, scale: scale * (this.levels ? RAISED_SCALE : 1) });
  }

  /** metres a lane is drawn: the tuning's, widened in hyperspace (ribbonWidth.ts; view.ts sets it every frame) */
  laneWidth: number;
  /** `color`: the arches' colour, by reference (Hyperspace.hot) */
  constructor(laneWidth: number, private readonly color: THREE.Color) {
    this.laneWidth = laneWidth;
    const geo = quietly(() => new THREE.PlaneGeometry(1, 1, 4, 4));
    this.info = new THREE.InstancedBufferAttribute(new Float32Array(MAX_RINGS * 4), 4);
    geo.setAttribute('aRing', this.info);
    this.shape = new THREE.InstancedBufferAttribute(new Float32Array(MAX_RINGS * 2), 2);
    geo.setAttribute('aShape', this.shape);
    this.fill = new THREE.InstancedBufferAttribute(new Float32Array(MAX_RINGS), 1);
    geo.setAttribute('aFill', this.fill);
    this.mat = quietly(() => new THREE.ShaderMaterial({
      vertexShader: levelsText(VERT),
      fragmentShader: levelsText(FRAG),
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      // No stacking (Ed, 2026-12-08): where shapes overlap the brightest is kept, not the sum, so a distant count-in reads
      // as thin outlines rather than a solid flare.
      blending: THREE.CustomBlending,
      blendEquation: THREE.MaxEquation,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneFactor,
      uniforms: {
        uColorBase: { value: new THREE.Color() },
        uHazard: { value: new THREE.Color() },
        uTime: { value: 0 },
        uR: { value: RING_RADIUS * laneWidth },
        uPixel: { value: 0.001 },
        uUp: { value: 0 },
      },
    }));
    this.mesh = quietly(() => new THREE.InstancedMesh(geo, this.mat, MAX_RINGS));
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 3;
    this.mesh.name = 'arches';
    this.group.add(this.mesh);
    this.plus = quietly(() => {
      const c = document.createElement('canvas');
      c.width = 256;
      c.height = 128;
      const tex = new THREE.CanvasTexture(c);
      // Drawn, not set in a face (Ed, 2026-12-12, after trying Audiowide: "we only use the +1 so maybe you can just draw
      // it instead of installing the font"): wide, even strokes in that manner, a plus and a 1 with a short flag and no
      // foot; white, tinted by the sprite for each of its states (archLabel).
      const x = c.getContext('2d');
      if (x) {
        // (square blocks: sharp corners, nothing slanted; Ed, 2026-12-12. The 1 is a stem with a short level flag.)
        x.fillStyle = '#ffffff';
        x.shadowColor = 'rgba(255,255,255,.85)';
        x.shadowBlur = 5;
        const T = 15;
        // the plus
        x.fillRect(62, 66 - T / 2, 52, T);
        x.fillRect(88 - T / 2, 40, T, 52);
        // the 1
        x.fillRect(156, 36, T, 64);
        x.fillRect(156 - 13, 36, 13, T);
      }
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 0 }));
      sp.renderOrder = 3;
      sp.name = 'arch +1';
      return sp;
    });
    this.group.add(this.plus);
  }

  /** for jumpWatch.ts, while it watches: where each arch (k 0) and polygon is this frame */
  watched = false;
  private last: Ramp[] = [];
  /** how much is left of each that has lost its road */
  private readonly lost = new Map<string, number>();
  /** where each arch and polygon was last frame, for one whose road has gone with it */
  private placed = new Map<string, { row: number; y: number; fade?: number }>();
  /** the arches fading out where the rules have taken them away */
  readonly leaving = new Map<number, { r: Ramp; k: number }>();
  /** Another run: nothing of the last one's arches is left to fade out in it. */
  reset(): void {
    this.last = [];
    this.placed.clear();
    this.leaving.clear();
    this.lost.clear();
  }
  readonly spots: { id: number; k: number; x: number; row: number; ahead: number; fade: number }[] = [];

  /**
   * Match the drawn arches to the rules'.
   * @param bikeLanes the lanes the bikes are in now (for the sides they light, and the flare as they pass through)
   * @param pixel metres a pixel covers at 1 m from the camera, for a far one's least line
   */
  update(
    ramps: readonly Ramp[], dist: number, speed: number, dt: number, bikeLanes: readonly number[], pixel: number,
    laneToX: (lane: number) => number, lift: (d: number) => number, place: ArchPlace = (_r, d) => ({ row: 0, y: lift(d) }),
  ): void {
    this.time += dt;
    const up = this.levels ? RAISED : 0;
    const u = this.mat.uniforms;
    // (on the levels in the city's own ramp colour, as its chevrons are: Ed, 2026-12-29, "Make it all the same colour as chevrons in the city")
    u.uColorBase.value.copy(this.levels ? archColour(this.own) : this.color);
    u.uHazard.value.copy(live.hazard.color);
    u.uTime.value = this.time;
    u.uPixel.value = pixel;
    u.uUp.value = up;
    u.uR.value = RING_RADIUS * this.laneWidth;
    this.spots.length = 0;
    const info = this.info.array as Float32Array;
    const shape = this.shape.array as Float32Array;
    const seenNow = new Map<number, number>();
    const litNow = new Map<number, { l: number; r: number }>();
    const lightsNow = new Set<number>();
    const placedNow = new Map<string, { row: number; y: number; fade?: number }>();
    let n = 0;
    // (on the levels an arch the rules have taken away ahead fades out where it stood)
    if (this.levels) {
      const there = new Set(ramps.map((r) => r.id));
      for (const r of this.last) if (!there.has(r.id) && r.d > dist + 8 && !this.leaving.has(r.id)) this.leaving.set(r.id, { r: { ...r }, k: 1 });
      for (const [id, x] of this.leaving) if ((x.k -= dt / 0.5) <= 0 || there.has(id) || x.r.d < dist) this.leaving.delete(id);
      this.last = ramps.filter((r) => r.arch);
    } else if (this.leaving.size) this.leaving.clear();
    for (const r of this.leaving.size ? [...ramps, ...[...this.leaving.values()].map((x) => x.r)] : ramps) {
      if (!r.arch || r.d - dist > RING_SHOW + 20 || r.d - dist < -30) continue;
      const first = this.seen.get(r.id) ?? this.time;
      seenNow.set(r.id, first);
      const timeFade = Math.min(1, (this.time - first) / RING_FADE_IN);
      let through = false;
      if (r.away === undefined) for (const lane of bikeLanes) if (inRampLanes(r, lane, 0.5)) through = true;
      // (an arch: 3, plus 1 while a bike is in its left edge lane and none beyond it, plus 2 likewise on the right)
      const archFill = () => {
        const hi = r.lane + (r.span ?? 1) - 1;
        const inside = bikeLanes.some((l) => l > r.lane - 0.5 && l < hi + 0.5);
        const pastL = bikeLanes.some((l) => l < r.lane - 0.5);
        const pastR = bikeLanes.some((l) => l > hi + 0.5);
        // (the formation overlaps an edge of the arch, across the split: that side glows in the hazard colour, plus 4 the
        // left and plus 8 the right, and nothing of the arch is lit)
        if (r.away !== undefined) return 3;
        if (!this.levels && inside && (pastL || pastR)) return 3 + (pastL ? 4 : 0) + (pastR ? 8 : 0);
        // (nor does a bike beyond it keep a side dark, where the arch pays a wider formation)
        const L = bikeLanes.some((l) => Math.abs(l - r.lane) < 0.5) && (!pastL || this.wider);
        const R = bikeLanes.some((l) => Math.abs(l - hi) < 0.5) && (!pastR || this.wider);
        return 3 + (L ? 1 : 0) + (R ? 2 : 0);
      };
      const fillState = archFill();
      const was = this.litAt.get(r.id) ?? { l: -1, r: -1 };
      const code = fillState - 3;
      const onL = code === 1 || code === 3;
      const onR = code === 2 || code === 3;
      const at = { l: onL ? (was.l < 0 ? this.time : was.l) : -1, r: onR ? (was.r < 0 ? this.time : was.r) : -1 };
      litNow.set(r.id, at);
      const q = (t0: number) => (t0 < 0 ? 0 : Math.round(9 * Math.exp(-(this.time - t0) / ARCH_FLASH_TIME)));
      const flashPart = (q(at.l) + 10 * q(at.r)) / 100;
      const fl = (t0: number) => (t0 < 0 ? 0 : Math.exp(-(this.time - t0) / ARCH_FLASH_TIME));
      const light = this.archLights.get(r.id) ?? { fill: 3, flashL: 0, flashR: 0, color: new THREE.Color() };
      light.fill = fillState;
      light.flashL = fl(at.l);
      light.flashR = fl(at.r);
      light.color.copy(u.uColorBase.value);
      lightsNow.add(r.id);
      this.archLights.set(r.id, light);
      // (an arch bursts only when it pays, filled exactly: the rules' +1 bursts it, burst(); Ed, 2026-12-12)
      const x = laneToX(rowMid(r));
      const scale = ringScale(r.span) * (this.levels ? RAISED_SCALE : 1);
      // (with the count-in, archPolys: as many shapes as the arch has lanes, the arch its last; its polygons stand before
      // it over its lanes, spread by time over ARCH_POLY_SECONDS of riding, so the same rhythm at any speed; on the levels by
      // the speed it was placed for, so they stand still as the speed changes)
      const countIn = this.archPolys ? archPolySides(r.span ?? 1) : [];
      for (let k = 0; k <= countIn.length; k++) {
        const s = k === 0 ? 0 : ((this.levels ? r.pace ?? speed : speed) * ARCH_POLY_SECONDS * k) / countIn.length;
        if (n >= MAX_RINGS) break;
        const ahead = r.d - s - dist;
        if (ahead > RING_SHOW || ahead < -30) continue;
        const far = Math.max(0, Math.min(1, (RING_SHOW - ahead) / RING_SHOW_FADE));
        // (a polygon: at the arch's full strength, every one, Ed, 2026-12-14, "Polygons don't need to be fainter than the
        // circle"; and gone within a few metres once passed, with no burst)
        const passed = k > 0 ? Math.max(0, Math.min(1, 1 + ahead / ARCH_POLY_GONE)) : 1;
        let fade = far * far * (3 - 2 * far) * timeFade * timeFade * (3 - 2 * timeFade) * passed * (this.leaving.get(r.id)?.k ?? 1) * Math.max(0, this.lost.get(`${r.id}:${k}`) ?? 1);
        // (on its own road, wherever that is; a polygon only where the arch's lanes are on the road there)
        const here = place(r, r.d - s);
        const at = here ?? (this.levels ? this.placed.get(`${r.id}:${k}`) : null);
        if (!at) continue;
        // (its road gone from under it, up the half not taken: it fades where it was)
        if (!here && !this.leaving.has(r.id)) {
          const f = this.lost.get(`${r.id}:${k}`) ?? 1;
          if (f <= 0) continue;
          this.lost.set(`${r.id}:${k}`, f - dt / 0.5);
        }
        if (this.levels) placedNow.set(`${r.id}:${k}`, at);
        const y = at.y + RING_RADIUS * this.laneWidth * scale * up;
        if (k > 0 && at.fade !== undefined) fade *= at.fade;
        this.m4.makeScale(scale, scale, 1).setPosition(x, y - RING_RADIUS * this.laneWidth * Math.SQRT1_2 * scale, -ahead);
        this.m4.elements[15] = rowW(at.row);
        this.mesh.setMatrixAt(n, this.m4);
        // (its middle on the arch's top, where the arch's line would run if it did not fade out there: Ed, 2026-12-12;
        // the arch alone has it: its polygons have no +1)
        // (raised, it would pass through the camera, a grey slab over half the screen: gone as the bikes reach it)
        if (k === 0) this.archLabel(at.row, x, y + RING_RADIUS * this.laneWidth * scale, -ahead, fade * (this.levels ? Math.min(1, Math.max(0, (ahead + 2) / 14)) : 1), fillState);
        info[n * 4] = s;
        // (it hardly flares: a branch's width of white-hot light by the camera washed the view out through the bloom)
        info[n * 4 + 1] = through && k === 0 ? ringFlare(ahead) * ARCH_FLARE : 0;
        info[n * 4 + 2] = fade;
        if (this.watched) this.spots.push({ id: r.id, k, x, row: at.row, ahead, fade });
        info[n * 4 + 3] = k === 0 ? 1 : 0;
        shape[n * 2] = k === 0 ? -2 : -(10 + countIn[k - 1]);
        shape[n * 2 + 1] = scale;
        (this.fill.array as Float32Array)[n] = fillState + flashPart;
        n++;
      }
    }
    for (const id of this.archLights.keys()) if (!lightsNow.has(id)) this.archLights.delete(id);
    if (!this.labelUsed) this.plus.material.opacity = 0;
    this.labelUsed = false;
    this.placed = placedNow;
    if (this.lost.size > 60) this.lost.clear();
    this.seen = seenNow;
    this.litAt = litNow;
    // through an arch: its light bursts outward round the bikes, carried with them (its centre kept where it was)
    this.bursts = this.bursts.filter((b) => this.time - b.at < RING_BURST_TIME);
    for (const b of this.bursts) {
      if (n >= MAX_RINGS) break;
      const k = (this.time - b.at) / RING_BURST_TIME;
      const g = b.scale * (1 + (ARCH_BURST_GROW - 1) * (1 - (1 - k) * (1 - k)));
      const R = RING_RADIUS * this.laneWidth;
      this.m4.makeScale(g, g, 1).setPosition(b.x, lift(dist + BURST_AHEAD) + b.scale * R * up - (g - b.scale) * R * Math.SQRT1_2 - b.scale * R * Math.SQRT1_2, -BURST_AHEAD);
      this.mesh.setMatrixAt(n, this.m4);
      info[n * 4] = 0;
      info[n * 4 + 1] = (1 - k) * (1 - k) * ARCH_BURST;
      info[n * 4 + 2] = 1;
      info[n * 4 + 3] = 2;
      shape[n * 2] = -2;
      shape[n * 2 + 1] = b.scale;
      (this.fill.array as Float32Array)[n] = 6;
      n++;
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = n > 0;
    this.info.needsUpdate = n > 0;
    this.shape.needsUpdate = n > 0;
    this.fill.needsUpdate = n > 0;
  }
}
