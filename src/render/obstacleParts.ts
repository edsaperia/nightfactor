/**
 * The obstacles' numbers and helpers (src/render/obstacles.ts draws with them): names and debris, the flame shader,
 * the falling and burnt machines' timings and colours, how obstacles are lit (OBSTACLE_LIGHT, BEACON_LIGHT, their own
 * lights, the white cap), cars' look and pose, the arrow and sign textures, decay, the hazard uniforms (HAZARD), riders'
 * paint, and which lanes a struck obstacle blocks. obstacles.ts re-exports what the rest of the game imports from it.
 */
import { freeCanvasOnceUploaded } from './freeCanvas';
import * as THREE from 'three';
import { HAZARD_CALM } from './hazardCalm';
import { kindForLevel, stackHeight, trioParts, type LadderKind, type Obstacle, type ObstacleKind } from '../sim/sim';
import { tuning } from '../sim/tuning';
import { dressFor } from './obstacleCatalogue';
import { type Bike } from './bike';
import { basePalette, live, livePrime } from './colors';
import { type HoleUniforms } from './burnHoles';
import { drawnTop } from './numberPlace';
import { modelFor, SIGN_ATLAS_H, SIGN_ATLAS_W, type Model, type Slot } from './obstacleModels';
import { paintSignAtlas } from './billboards';
import { cjkWorks } from './signs';
import { BRIGHT_PAINTS, CAMO_GLSL, camoPaletteTexture, camoPatternTexture, clearOfHazard } from './camo';


export const REAL_LIGHTS = 3;
/** The shape an undressed part holds (nothing): a part keeps no model alive while it waits to be used again. */
export const NO_SHAPE = new THREE.BufferGeometry();
/** Enemy riders' bikes kept for the next rider of the same prime, at most. */
export const SPARE_RIDER_BIKES = 6;
/**
 * Keep at most `most` things in pools keyed by kind (a Map's oldest keys first, emptied keys dropped), handing
 * each one let go to `free`.
 */
export function trimSpares<T>(pools: Map<string, T[]>, most: number, free: (t: T) => void): void {
  let kept = 0;
  for (const l of pools.values()) kept += l.length;
  for (const [k, list] of pools) {
    while (list.length && kept > most) {
      free(list.shift()!);
      kept--;
    }
    if (!list.length) pools.delete(k);
    if (kept <= most) break;
  }
}

/** How long a frame may spend building obstacle models and enemy bikes (ms); see `setLevel`. */
export const BUILD_BUDGET = 4;
/** How brightly the prime-coloured accents burn (above 1, so the bloom catches them). */
export const ACCENT = 3;

export const NAMES: Record<ObstacleKind, string> = {
  cone: 'battered holo-cone', tyres: 'dead drone on a rubbish heap', barrel: 'leaking power cell', barrier: 'scrap barricade',
  skip: 'street-food cart', car: 'burning hover-taxi', van: 'stripped delivery pod', container: 'rusting freight pod',
  bus: 'derelict robo-bus', tanker: 'leaking tanker', transporter: 'scrap transporter', stack: 'squatted freight pods',
  crane: 'abandoned crane', mech: 'derelict walker mech', billboard: 'dying holo-billboard', rocket: 'decommissioned rocket',
  spire: 'decaying mega-spire', rider: 'enemy rider', traffic: 'running car',
  wreck: 'wreck', carClass: 'car', vanClass: 'van', truck: 'truck or bus', heavy: 'lorry or tanker', pillar: 'overpass pillar',
  industry: 'heavy industrial machine', war: 'war machine', titan: 'titan', colossus: 'colossal vehicle', pole: 'pole (hyperspace)',
};

/** What stands for a prime, in words (for the garage). */
export function obstacleName(level: number): string {
  const kind = kindForLevel(level);
  return kind === 'stack' ? `${stackHeight(level)} ${NAMES.stack}` : NAMES[kind];
}

/**
 * The colour a smashed obstacle breaks into: chunks of whatever it was made of. None for a rider, nor for a crystal tree's trunk (smashed
 * only with nothing to harm the bikes, `?autopilot`): it is no thing of the city's, and its number, beyond any, would build a tower of no height.
 */
export function obstacleDebris(o: Obstacle): THREE.Color | null {
  if (o.kind === 'rider' || o.kind === 'pole') return null;
  return tuning.sizeClasses ? dressFor(o, true, undefined).model.debris : modelFor(o.kind as LadderKind, o.level).debris;
}

export const flameVertex = /* glsl */ `
  attribute float aSeed;
  varying vec2 vUv;
  varying float vSeed;
  varying float vNearDist;
  void main() {
    vUv = uv;
    vSeed = aSeed;
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    vNearDist = length(mvPosition.xyz);
    gl_Position = projectionMatrix * mvPosition;
  }
`;

export const flameFragment = /* glsl */ `
  uniform float uTime;
  uniform float uSeed;
  uniform vec3 uColor;
  uniform vec2 uNearFade;
  varying vec2 vUv;
  varying float vSeed;
  varying float vNearDist;

  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
               mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
  }
  float fbm(vec2 p) {
    float v = 0.0, a = 0.5;
    for (int i = 0; i < 3; i++) { v += a * noise(p); p *= 2.03; a *= 0.5; }
    return v;
  }

  void main() {
    float seed = uSeed + vSeed;
    float y = vUv.y;
    float x = (vUv.x - 0.5) * 2.0;
    float n = fbm(vec2(vUv.x * 3.0 + seed, y * 2.6 - uTime * 2.4));
    float sway = (fbm(vec2(seed * 3.1, y * 1.5 - uTime * 1.3)) - 0.5) * 0.9 * y;
    float width = mix(0.95, 0.1, pow(y, 1.1));
    float body = 1.0 - smoothstep(width * 0.35, width, abs(x + sway));
    float heat = body * (n * 1.5 + 0.25) * (1.0 - y * 0.85);
    heat = smoothstep(0.1, 0.75, heat * 1.5);
    vec3 col = mix(uColor * 0.5, mix(uColor, vec3(1.0), 0.12), heat);
    col += vec3(0.2) * smoothstep(0.85, 1.0, heat) * (1.0 - y);
    // Fades out close to the camera, like the rest of the obstacle (nearFade in bend.ts), over twice the
    // distance: a fire column is tall and bright, and blooms across the screen as it rushes past.
    heat *= clamp((vNearDist - 2.0 * uNearFade.x) / max(0.001, 2.0 * (uNearFade.y - uNearFade.x)), 0.0, 1.0);
    gl_FragColor = vec4(col * heat * 0.8, heat);
  }
`;

export interface Visual {
  kind: ObstacleKind;
  group: THREE.Group;
  /** how much the hazard look stretches the model across and up (1, 1 without it) */
  stretch: THREE.Vector2;
  label: THREE.Sprite;
  glow: THREE.Sprite;
  pool: THREE.Mesh;
  /** the model's parts, one mesh per material; stacks and spires swap geometry with their number */
  parts: Partial<Record<Slot, THREE.Mesh>>;
  flame: THREE.Mesh | null;
  model: Model | null;
  phase: number;
  level: number;
  /** the obstacle it is dressed for (a catalogue model depends on the id as well as the number) */
  oid: number;
  /** a number with no model under it: how tall the model it stands over is */
  bareTop: number;
  /** a two-lane column: whether its partner was on the road when it was dressed */
  pairHere: boolean;
  /** its number drawn smaller: a big piece of a mixed smash wall, so the gate's number stands out */
  small: boolean;
  /**
   * a lane of a two- or three-lane piece drawn whole: its place across it (0 the leftmost), and whether its
   * number is long (three digits or more), so the numbers over neighbouring lanes never overlap
   */
  spanIndex: number;
  spanLong: boolean;
  /** whether its number is currently shown as a threat (null: not yet decided) */
  danger: boolean | null;
  /** how lit its number is now, 0 to 1 (easeLit toward its place among its lane's lit numbers; undefined: not yet drawn) */
  lit?: number;
  /** riders only */
  bike: Bike | null;
  /** an enemy rider's bike's paint (an index into BRIGHT_PAINTS; enemyPaintOf) */
  paint?: number;
  bikeHolder: THREE.Group | null;
  arrow: THREE.Sprite | null;
  /** a mech in its gait: where it was in it last frame (seconds before its last move: motion.ts `gaitSteps`) */
  gaitTau: number;
  lastLane: number;
  /** how far a ghost has faded away (Obstacle.ghost: 0 not at all, 1 gone), sinking out of sight */
  ghost?: number;
  lean: number;
  /** a fighting pair placed on purpose (tuning.duelPairs): the obstacle it fights */
  duel?: number;
  /** a mech's foot about to move in its lane (tuning.mechStomp, mechLift): its pool lit in the hazard colour, and what it was */
  footGlow?: { visible: boolean; color: THREE.Color };
  /** running cars only (tuning.carTraffic): the indicator on the side it is moving to, and the two brake lights */
  lamps: { turn: THREE.Sprite; brakes: [THREE.Sprite, THREE.Sprite] } | null;
  /** running cars only: its speed last frame, and how long its brake lights stay lit */
  lastV: number;
  braking: number;
  /**
   * a felled mech (Model.fall): seconds since the shot that fells it was fired (-1 standing yet, Infinity already
   * down; NaN not decided), and whether it has landed (its thud made)
   */
  fallT?: number;
  fallLanded?: boolean;
  /** how far it has fallen (0 standing, 1 down), last frame: for its number's height */
  fallQ?: number;
}

/**
 * A mech's footfall in its gait (Ed, 2026-12-13: "screenshake on heavy steps (bigger for bigger robots, and nearer you
 * are to their foot landing)"; `Obstacles.footfalls`): how big the mech is (its hips' height, metres), where the foot
 * came down (across, metres, and along the road), how far that is from the camera (metres), and whether it is the rules'
 * stomp itself (its last move). The view jolts the camera and throws up dust; `View.onFootfall` hands it on (the sound).
 */
export interface Footfall {
  /** the mech's obstacle (the lane that draws it) */
  obstacle: Obstacle;
  size: number;
  x: number;
  d: number;
  distance: number;
  stomp: boolean;
}

/** a rider's hole through a burnt model (Obstacles.burn) */
export interface BurnCut {
  /** metres across, as obstacles are placed */
  x: number;
  /** metres: its middle's height above the road, and its half width and half height */
  y: number;
  rx: number;
  ry: number;
  color: THREE.Color;
  /**
   * a smash, not a burn (Ed, 2026-12-13: "Can we have just part of the mech that was hit be destroyed when struck?
   * Similar to burning holes logic but more like a normal smash effect"; `strikeLanes`): what stands in its lane at
   * the riders' height broken away (Ed, 2026-12-13: "ideally the parts of the model in the crash area, so e.g. on a
   * big mech it would just be a foot"; `STRUCK_HIGH`), its edge scorched dark with no glowing rim; `y` and `ry` unused
   */
  lane?: boolean;
}

/** a model burnt through and kept (Obstacles.burn) */
export interface Burnt {
  v: Visual;
  /** the obstacle it is drawn for, and every lane of the piece (one for a one-lane thing) */
  id: number;
  ids: number[];
  /** where along the road it stands */
  d: number;
  holes: HoleUniforms;
  /** each hole's rider's colour, and its age when burnt */
  cuts: { color: THREE.Color; born: number; smash?: boolean }[];
  /** seconds since the first burn */
  age: number;
  /** its age already counted this frame (settled from a piece) */
  counted?: boolean;
  /** its parts' own materials, and the copies with its holes they wear meanwhile */
  worn: { mesh: THREE.Mesh; own: THREE.Material; copy: THREE.Material }[];
}

/** the most burnt models kept at once */
export const BURNT_MOST = 8;
/**
 * A felled mech's fall (`Obstacles.stepFalls`; Ed, 2026-12-15, question 659): it is shot `lead` seconds ahead of the
 * riders, never nearer than `near` metres nor farther than `far`; the shot flies `flight` s, it staggers `stagger` s and
 * topples over `topple` s. The shot comes from a live fighter on the road within `shooterReach` m, or from off to the side.
 */
export const FALL = { lead: 3.6, near: 200, far: 400, flight: 0.4, stagger: 0.55, topple: 1.35, shooterReach: 160 };
/** Scenery falls (`Obstacles.sceneFalls`): the share of scenery mechs felled at look.sceneFall 1, and how far ahead they are shot (m). */
export const SCENE_FALL = { share: 0.12, at: 330 };
export const FALL_ROCKET = new THREE.Color(2.2, 1.5, 0.7);
export const FALL_FIRE = new THREE.Color(1.0, 0.55, 0.18);
export const FALL_SMOKE = new THREE.Color(0.18, 0.16, 0.15);
export const FALL_CHUNK = new THREE.Color(0.3, 0.28, 0.26);
export const FALL_DUST = new THREE.Color(0.34, 0.3, 0.25);
/** metres behind the bikes (toward the camera and past it) a burnt model is let go */
export const BURNT_BEHIND = 15;
/** seconds a burnt model is kept at most (stopped, the road never takes it behind the camera) */
export const BURNT_LONGEST = 12;
/** seconds after which a rim has gone out, and no longer needs painting */
export const RIM_PAINTED = 2;

/**
 * Seeing the obstacles (Ed, 2026-12-12: "I'd like to remove the hazard highlight on obstacles in the city - I think the
 * numbers lighting up is enough to highlight upcoming hazards - but I find many of the models are too dark so you can't
 * see the detail, and I was relying on this highlight to make them out"; then "can we have all four plus the hazard
 * highlight as four sliders"). Five look values (look.obstacleHighlight, obstacleWash, obstacleRim, obstacleFill,
 * obstacleSelfLit, 0 to 2) scale these, all in the obstacles' own shaders (uniforms; no program added).
 */
export const WHITE_LIGHT = new THREE.Color(1, 1, 1);
/**
 * The five values' defaults: Ed's, from the tuning page (2026-12-12: "hzlight=0 wash=0 rim=0.1 fill=0.1 selflit=0.5");
 * until then 1, 0, 0, 0, 0. The game's look (view.ts), the garage and the workshop all start from these.
 */
export const OBSTACLE_LIGHT_DEFAULTS = { highlight: 0, wash: 0, rim: 0.1, fill: 0.1, selfLit: 0.5 };
/**
 * How bright a white light on an obstacle may go, before the bloom (Ed, 2026-12-13: "white light on obstacles in the city
 * seem to bloom more than before ... Most noticeable with white billboards. Need to tune this down a bit"). Since the
 * self-lit 0.5 of 2026-12-12 a sign's white went in at 2.25 (the sign's 1.5 times 1.5) and a white lamp's at 1.5,
 * against the bloom's threshold of 1.0. In the obstacles' lights shader (signs, lamps, panels, accents), a light's
 * brightness is held to this as far as it is white (a saturated colour, the neon's, keeps all of its own); 0 or less
 * holds nothing. `?whitecap=`, look.obstacleWhiteCap.
 */
export const OBSTACLE_WHITE_CAP = 1.2;
export const OBSTACLE_LIGHT = {
  /** the headlight wash at 1: its strength, half strength this far ahead (m), how much less beside the formation, over how far (m) */
  wash: 1.6, washHalf: 70, washSide: 0.7, washLaneFade: 8,
  /** the neutral rim at 1: its strength, how sharp (power), its share close up, how much reads through the haze */
  rim: 0.9, rimPower: 3, rimNear: 0.45, rimThroughFog: 0.5,
  /** the fill at 1: its strength; the darkest paint counted as at least this bright for the fill and the wash */
  fill: 1.2, fillFloor: 0.05,
};

/**
 * Moving traffic's look (tuning.carTraffic; Ed, 2026-12-10, question 569: "note that cars don't swing the way that
 * bikes do"): no lean into the turn and no swing past the lane centre. A running car is drawn where the rules have it
 * (their path eases onto the new lane's centre, never past it: carLaneAt in sim.ts); its body yaws a few degrees into
 * the move and back, and rolls a little away from it, on its suspension.
 */
export const CAR_LOOK = {
  /** yaw, radians per lane a second sideways, at most `yawMax` (5.5 degrees at the change's quickest, 2.1 lanes a second) */
  yaw: 0.045,
  yawMax: 0.1,
  /** roll away from the move, radians per lane a second, at most `rollMax` (about 1.7 degrees at the quickest) */
  roll: 0.014,
  rollMax: 0.035,
  /** how quickly the pose follows the car's sideways speed, per second */
  follow: 12,
  /** indicator flashes a second, and the share of each flash lit */
  blinkRate: 1.5,
  blinkOn: 0.55,
  /** brake lights come on slowing faster than this (m/s each second) or stopped, and stay on this long, seconds */
  brakeDecel: 1,
  brakeHold: 0.3,
  /** the lamps' glow, metres across, and where they sit on the model (its units: tail at +z) */
  turnSize: 1.1,
  brakeSize: 0.75,
  lampY: 0.52,
  lampZ: 1.8,
  turnX: 0.62,
  brakeX: 0.5,
};

/**
 * A running car's body as it moves across at `lateral` lanes a second (+ to the right): its yaw (turned into the move;
 * + turns the nose left, as three.js turns about the upright) and roll (away from the move: + tips the roof left).
 */
export function carPose(lateral: number): { yaw: number; roll: number } {
  const c = THREE.MathUtils.clamp;
  return { yaw: -c(CAR_LOOK.yaw * lateral, -CAR_LOOK.yawMax, CAR_LOOK.yawMax), roll: c(CAR_LOOK.roll * lateral, -CAR_LOOK.rollMax, CAR_LOOK.rollMax) };
}

/**
 * The mechs' rotating warning beacons' light (Obstacles.beaconLight): turning `spin` radians a second (the idle motion's
 * beacon), its beam `beam` of the machine's height long and `width` of that wide, its dome's glow `glow` of that across
 * and up to `flareSize` more as the beam sweeps toward you, in hazard yellow at these brightnesses; drawn out to `far`
 * metres ahead, at most `most` beacons at once.
 */
export const BEACON_LIGHT = {
  spin: 6, beam: 0.9, width: 0.2, glow: 0.16, flareSize: 1.2, beamBright: 1.6, glowBright: 1.0, flareBright: 4.5,
  color: new THREE.Color(1.0, 0.78, 0.12), far: 340, most: 12,
  /**
   * On a walking mech while it walks (tuning.mechWalk, until its foot's distance) the beam is this much as long and
   * bright and the flare this much as big and bright, so its glare does not hide the stride at 50 to 100 m (the
   * coordinator, 2026-12-10); from the foot's distance, where it stands and its foot makes its last move, full.
   */
  walkDim: 0.5,
};

export function makeArrowTexture(): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = '#ffb020';
  g.shadowColor = '#ff8000';
  g.shadowBlur = 12;
  for (const x of [20, 56]) {
    g.beginPath();
    g.moveTo(x, 24);
    g.lineTo(x + 44, 64);
    g.lineTo(x, 104);
    g.lineTo(x + 14, 64);
    g.closePath();
    g.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export const SIGN_FONT = `'PingFang SC', 'Hiragino Sans GB', 'Noto Sans SC', 'Noto Sans CJK SC', 'Microsoft YaHei', 'Heiti SC', sans-serif`;

/**
 * The signs' atlas (obstacleModels.ts `signCell`): the billboard tower's "Riemann's revenge" in Chinese (made-up glyphs
 * where the device has no Chinese font) and the billboards' other faces (billboards.ts: adverts, warnings,
 * mathematics), in the page's first palette, carried onto the live one by a remap (its first neon's). One texture.
 */
export function makeSignTexture(): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = SIGN_ATLAS_W;
  c.height = SIGN_ATLAS_H;
  const g = c.getContext('2d')!;
  g.fillStyle = '#07050d';
  g.fillRect(0, 0, c.width, c.height);
  paintSignAtlas(g, basePalette().neon, cjkWorks(), SIGN_FONT);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  // (painted once: its 15.5 MB canvas goes as soon as the card has it)
  freeCanvasOnceUploaded(tex);
  return tex;
}

/**
 * Paint and metal left to the weather: rust blooming in patches and running
 * in streaks, heavier low down; grime toward the ground. Rust spares the
 * darkest parts (glass, rubber) and makes what it covers rough and dull.
 */
export function decay(amount: number, hazard: HazardUniforms, stripes: boolean): (shader: THREE.WebGLProgramParametersWithUniforms) => void {
  return (shader) => {
    shader.uniforms.uRust = { value: amount };
    shader.uniforms.uHazard = hazard.uHazard;
    shader.uniforms.uHazardColor = hazard.uHazardColor;
    shader.uniforms.uTintColor = TINT;
    shader.uniforms.uStripeYellow = hazard.uStripeYellow;
    shader.uniforms.uHzMix = hazard.uHzMix;
    shader.uniforms.uHzMix2 = hazard.uHzMix2;
    shader.uniforms.uLightLook = hazard.uLightLook;
    shader.uniforms.uWash = hazard.uWash;
    shader.uniforms.uWashCol = hazard.uWashCol;
    shader.uniforms.uRimCol = hazard.uRimCol;
    shader.uniforms.uFillCol = hazard.uFillCol;
    // The paint's whole-body patterns (camo.ts): the code rides in aTint, whole numbers on the tint's fraction.
    if (stripes) {
      shader.uniforms.uCamoTex = { value: camoPatternTexture() };
      shader.uniforms.uCamoPal = { value: camoPaletteTexture() };
    }
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vObj;\nvarying vec3 vObjW;\nattribute vec3 aEdge;\nvarying vec3 vEdge;\nvarying vec3 vObjN;\nattribute float aTint;\nvarying float vTint;\nattribute float aTrim;\nvarying float vTrim;\n${stripes ? CAMO_GLSL.vertexHead : ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvObj = position;\nvObjW = (modelMatrix * vec4(position, 1.0)).xyz;\nvEdge = aEdge;\nvObjN = normal;\nvTint = aTint;\nvTrim = aTrim;\n${stripes ? CAMO_GLSL.vertexMain : ''}`);
    if (stripes) shader.fragmentShader = shader.fragmentShader
      .replace('#include <map_fragment>', GLOSS_GLSL.map)
      .replace('#include <normal_fragment_maps>', GLOSS_GLSL.normal);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec3 vObj;
varying vec3 vEdge;
varying vec3 vObjN;
varying float vTint;
varying float vTrim;
${stripes ? CAMO_GLSL.fragmentHead : ''}
uniform vec3 uTintColor;
uniform float uStripeYellow;
uniform float uRust;
uniform float uHazard;
uniform vec3 uHazardColor;
// The calm hazard look (look.hazardCalm, HAZARD_CALM): each part's share (body lift, chevrons, edge strips, rim; far wash,\n// edge width), what is left close up, and how calm (which turns the fade with distance on).
uniform vec4 uHzMix;
uniform vec4 uHzMix2;
// Seeing the obstacles (OBSTACLE_LIGHT): x the hazard highlight's share, y the headlight wash, z the neutral rim, w the fill;
// the formation (x across, half its width, metres), and the wash's, rim's and fill's colours.
uniform vec4 uLightLook;
uniform vec4 uWash;
uniform vec3 uWashCol;
uniform vec3 uRimCol;
uniform vec3 uFillCol;
varying vec3 vObjW;
float hzNearK() { return mix(uHzMix2.z, 1.0, smoothstep(${HAZARD_CALM.fadeFrom.toFixed(1)}, ${HAZARD_CALM.fadeTo.toFixed(1)}, length(vViewPosition))); }
float dHash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float dNoise(vec3 x) {
  vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(dHash(i), dHash(i + vec3(1, 0, 0)), f.x), mix(dHash(i + vec3(0, 1, 0)), dHash(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(dHash(i + vec3(0, 0, 1)), dHash(i + vec3(1, 0, 1)), f.x), mix(dHash(i + vec3(0, 1, 1)), dHash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
${stripes ? CAMO_GLSL.fragmentMain : ''}
// Faded paint (the catalogue's) takes some of the palette's light, its brightness kept.
if (vTint > 0.0) {
  float tLum = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));
  vec3 tDir = uTintColor / max(1e-4, dot(uTintColor, vec3(0.2126, 0.7152, 0.0722)));
  diffuseColor.rgb = mix(diffuseColor.rgb, tLum * tDir, vTint * ${TINT_AMOUNT.toFixed(2)});
}
// Concrete road barriers (a trim of 2): bold diagonal stripes, in the hazard colour or (as a call) always yellow.
float hzStr = 0.0;
vec3 hzStrCol = uStripeYellow > 0.5 ? vec3(0.95, 0.66, 0.04) : uHazardColor;
if (vTrim > 1.5) {
  float sCoord = abs(vObjN.x) > 0.5 ? (vObj.z + vObj.y) : (vObj.x + vObj.y);
  hzStr = step(0.5, fract(sCoord * ${HAZARD.barrierStripes.toFixed(2)})) * step(0.06, vObj.y) * (1.0 - step(0.6, abs(vObjN.y)));
  // Dimmed here: the hazard look brightens every body twice over below, and the stripes must stay coloured, not white.
  diffuseColor.rgb = mix(diffuseColor.rgb, hzStrCol * 0.32, hzStr);
}
float dN = dNoise(vObj * 1.3) * 0.65 + dNoise(vObj * 4.1) * 0.35;
float dS = dNoise(vec3(vObj.x * 7.0 + vObj.z * 7.0, vObj.y * 0.4, 3.0));
float dLow = 1.0 - smoothstep(0.0, 1.6, vObj.y);
float rust = smoothstep(0.66, 0.84, dN * 0.8 + dS * 0.25 + dLow * 0.32) * uRust * (1.0 - 0.8 * vTint);
#ifdef USE_COLOR
rust *= smoothstep(0.015, 0.06, max(vColor.r, max(vColor.g, vColor.b)));
#endif
${stripes ? '// A pattern is fresh paint: a third of the rust; a bright vehicle\'s gloss paint (question 605) a tenth.\nif (vCamoK.x > 0.5) rust *= vCamoK.x > 5.5 ? 0.1 : 0.35;' : ''}
vec3 rustCol = mix(vec3(0.16, 0.06, 0.025), vec3(0.36, 0.15, 0.05), dNoise(vObj * 9.0));
float hzStripe = 0.0;
float dFloor = 0.45;
if (uHazard > 0.0) {
  // Brighter bodies: the paint lifted, the grime toward the ground kept as a tint rather than darkness.
  diffuseColor.rgb *= 1.0 + ${HAZARD.body.toFixed(2)} * uHazard * uHzMix.x * uLightLook.x;
  dFloor = mix(0.45, ${HAZARD.groundFloor.toFixed(2)}, uHazard);
  ${stripes ? `// Hazard chevrons in a band low across the end facing you, worn by the rust like everything else.
  float hzFacing = smoothstep(0.55, 0.8, vObjN.z);
  float hzBand = step(${HAZARD.bandLow.toFixed(2)}, vObj.y) * step(vObj.y, ${HAZARD.bandHigh.toFixed(2)});
  // A lighter hand on vehicles: the chevrons only a small patch in the middle of the end facing you.
  // (A trim under a quarter, the UK cones, has no chevrons at all: its own white sleeves are its stripes.)
  hzBand *= vTrim > 0.999 ? 1.0 : vTrim >= 0.25 ? step(abs(vObj.x), ${HAZARD.patchHalfWidth.toFixed(2)}) * step(vObj.y, ${HAZARD.patchTop.toFixed(2)}) : 0.0;
  float hzChev = step(0.5, fract((abs(vObj.x) - vObj.y) * ${HAZARD.chevrons.toFixed(2)}));
  hzStripe = hzFacing * hzBand * hzChev * uHazard * uHzMix.y;
  diffuseColor.rgb = mix(diffuseColor.rgb, uHazardColor, hzStripe);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.04), hzFacing * hzBand * (1.0 - hzChev) * uHazard * uHzMix.y);` : ''}
}
diffuseColor.rgb = mix(diffuseColor.rgb, rustCol, rust);
hzStripe *= 1.0 - rust;
diffuseColor.rgb *= 1.0 - 0.3 * smoothstep(0.6, 0.95, dS) * uRust;
diffuseColor.rgb *= mix(dFloor, 1.0, smoothstep(0.0, 1.1, vObj.y));`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
float hzLine = 0.0;
float hzRim = 0.0;
totalEmissiveRadiance += hzStrCol * hzStr * ${HAZARD.barrierGlow.toFixed(2)};
if (uHazard > 0.0) {
  // Glowing hyperspace along the creases and outlines, a fixed width close up and never thinner than a
  // pixel or so far off; a rim where the surface turns away from you.
  float eD = min(min(vEdge.x, vEdge.y), vEdge.z);
  float eW = max(${HAZARD.edgeWidth.toFixed(3)} * uHzMix2.y, ${HAZARD.edgePixels.toFixed(2)} * uHzMix2.y * fwidth(eD));
  hzLine = (1.0 - smoothstep(eW * 0.5, eW, eD)) * (1.0 - rust * 0.7) * uHazard * mix(${HAZARD.lightEdges.toFixed(2)}, 1.0, step(0.999, vTrim)) * uHzMix.z * hzNearK() * uLightLook.x;
  hzRim = pow(1.0 - saturate(abs(dot(normal, normalize(vViewPosition)))), 4.0) * uHazard * uHzMix.w * hzNearK() * uLightLook.x;
  totalEmissiveRadiance += uHazardColor * (hzLine * ${HAZARD.edgeGlow.toFixed(2)} + hzRim * ${HAZARD.rim.toFixed(2)} + hzStripe * ${HAZARD.stripeGlow.toFixed(2)});
}
// The neutral rim: a soft edge light in the sky's colour (never the hazard colour), stronger far off, outlining shapes.
float nRim = 0.0;
if (uLightLook.z > 0.0) {
  nRim = pow(1.0 - saturate(abs(dot(normal, normalize(vViewPosition)))), ${OBSTACLE_LIGHT.rimPower.toFixed(1)}) * uLightLook.z * (1.0 - rust * 0.5);
  totalEmissiveRadiance += uRimCol * nRim * mix(${OBSTACLE_LIGHT.rimNear.toFixed(2)}, 1.0, smoothstep(15.0, 120.0, length(vViewPosition))) * ${OBSTACLE_LIGHT.rim.toFixed(2)};
}`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
// The fill: more of the sky's light on the obstacles alone, so dark paint and metal show their detail (whatever the metal).
if (uLightLook.w > 0.0) reflectedLight.indirectDiffuse += uFillCol * max(diffuseColor.rgb, vec3(${OBSTACLE_LIGHT.fillFloor.toFixed(3)})) * (uLightLook.w * ${OBSTACLE_LIGHT.fill.toFixed(2)});
// The headlight wash: the faces turned toward the bikes lit as they come, most in the formation's lanes, less farther off.
if (uLightLook.y > 0.0 && vObjW.z < 0.0) {
  float wAcross = max(0.0, abs(vObjW.x - uWash.x) - uWash.y);
  float wLane = 1.0 - ${OBSTACLE_LIGHT.washSide.toFixed(2)} * smoothstep(0.0, ${OBSTACLE_LIGHT.washLaneFade.toFixed(1)}, wAcross);
  float wFall = 1.0 / (1.0 + vObjW.z * vObjW.z / ${(OBSTACLE_LIGHT.washHalf * OBSTACLE_LIGHT.washHalf).toFixed(1)});
  vec3 wTo = normalize(vec3(uWash.x - vObjW.x, 1.0 - vObjW.y, -vObjW.z));
  float wNdl = max(dot(inverseTransformDirection(normal, viewMatrix), wTo), 0.0);
  reflectedLight.indirectDiffuse += uWashCol * max(diffuseColor.rgb, vec3(${OBSTACLE_LIGHT.fillFloor.toFixed(3)})) * (uLightLook.y * ${OBSTACLE_LIGHT.wash.toFixed(2)} * wNdl * wLane * wFall);
}`)
      .replace('#include <fog_fragment>', `#include <fog_fragment>
#ifdef USE_FOG
// The hyperspace and rim keep some of their light through the haze, so the shape still reads far off.
// Far off, where an obstacle is a few pixels, a faint wash of the colour over the whole body as well.
if (uHazard > 0.0) {
  float hzFar = smoothstep(0.03, 0.3, fogFactor);
  gl_FragColor.rgb += uHazardColor * ((hzLine * ${HAZARD.edgeGlow.toFixed(2)} + hzRim * ${HAZARD.farRim.toFixed(2)}) * ${HAZARD.throughFog.toFixed(2)} + ${HAZARD.farWash.toFixed(2)} * uHazard * uHzMix2.x * uLightLook.x) * hzFar;
}
// (the neutral rim reads through the haze too)
gl_FragColor.rgb += uRimCol * nRim * ${OBSTACLE_LIGHT.rimThroughFog.toFixed(2)} * smoothstep(0.03, 0.3, fogFactor);
#endif`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n${stripes ? GLOSS_GLSL.roughness : ''}\nroughnessFactor = mix(roughnessFactor, 1.0, rust);`)
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor *= 1.0 - rust;');
  };
}

/**
 * A bright vehicle's gloss paint (Ed, 2026-12-12, question 605: "they can be as glossy as the bikes"): on the paint
 * that carries a livery code (camo.ts), the worn finish's colour, roughness and bumps kept to a trace (light wear) and
 * the surface smooth, as a bike's gloss (roughness 0.2). In the one paint program: no program or draw call added.
 */
export const GLOSS_GLSL = {
  map: `vec4 glossPre = diffuseColor;
#include <map_fragment>
if (vCamoK.x > 5.5) diffuseColor = mix(glossPre, diffuseColor, 0.15);`,
  roughness: 'if (vCamoK.x > 5.5) roughnessFactor = mix(0.2, roughnessFactor, 0.12);',
  normal: `vec3 glossN = normal;
#include <normal_fragment_maps>
if (vCamoK.x > 5.5) normal = normalize(mix(glossN, normal, 0.15));`,
};

/** The palette light that faded paint is tinted toward (the live haze), and how far at most. */
export const TINT = { value: live.haze.color };
export const TINT_AMOUNT = 0.3;

/** The hazard look's shared uniforms: how much of it (\`look.hazard\`) and the palette's hazard colour. */
export interface HazardUniforms {
  uHazard: { value: number };
  uHazardColor: { value: THREE.Color };
  /** concrete road barriers' stripes: 0 in the hazard colour, 1 always yellow (a call for Ed) */
  uStripeYellow: { value: number };
  /** the calm look's shares: body lift, chevrons, edge strips, rim */
  uHzMix: { value: THREE.Vector4 };
  /** far wash, edge width, the share left close up, and how calm (0..1) */
  uHzMix2: { value: THREE.Vector4 };
  /** seeing the obstacles (OBSTACLE_LIGHT): the hazard highlight's share, the headlight wash, the neutral rim, the fill */
  uLightLook: { value: THREE.Vector4 };
  /** the formation, for the wash: x its middle across, y half its width (metres) */
  uWash: { value: THREE.Vector4 };
  uWashCol: { value: THREE.Color };
  uRimCol: { value: THREE.Color };
  uFillCol: { value: THREE.Color };
}

/** The hazard look, at \`look.hazard\` 1. */
export const HAZARD = {
  /** bodies this much brighter (1 = twice as bright) */
  body: 1.0,
  /** the darkening toward the ground goes down to this, not 0.45 */
  groundFloor: 0.85,
  /** the chevron band on the end facing you, metres above the ground (model units), and chevrons per metre */
  bandLow: 0.12, bandHigh: 0.5, chevrons: 2.4,
  /** edge hyperspace: width close up (model metres), least width far off (pixels), how brightly they glow */
  edgeWidth: 0.045, edgePixels: 1.8, edgeGlow: 1.5,
  /** the rim where a surface turns away, and the chevrons' own glow */
  rim: 0.12, stripeGlow: 0.6,
  /** how much of the hyperspace' and rim's light survives the fog */
  throughFog: 0.9,
  /** far off: a stronger rim, and a faint wash of the colour over the whole body */
  farRim: 0.6, farWash: 0.18,
  /** this much taller (the garage frames by it too), and wider where the lane allows */
  taller: 0.3,
  /**
   * drawn half-width at most this far from the lane's centre, in lanes: without the hazard look `inLane`
   * (1.14 m on the old 2.4 m lane), with it `halfWidth` (Ed: up to 5% out of its lane; 1.26 m on 2.4 m)
   */
  inLane: 0.475, halfWidth: 0.525,
  /** vehicles (a lighter hand): the chevron patch's half width and top (model metres), and how bright their edge hyperspace are */
  patchHalfWidth: 0.32, patchTop: 0.4, lightEdges: 0.6,
  /** concrete road barriers: diagonal stripes per metre, and their own faint glow */
  barrierStripes: 2.2, barrierGlow: 0.25,
  /** the glow under an enemy rider, in the hazard colour */
  riderPool: 0.35,
};

/** An enemy rider's bike in its prime's live colours. */
export function recolourRider(bike: Bike, level: number): void {
  const lp = livePrime(level);
  bike.recolour(lp.identity ? null : lp.remap);
}

/**
 * Enemy riders' bodies (Ed, 2026-12-13: "They should have colourful bodies like cars do"; until then the palette's hazard
 * colour, question 563): each rider's machine one of the vehicles' bright paints (BRIGHT_PAINTS, camo.ts) from its own
 * dice (its obstacle's id), never black (it would vanish at night), and, as the vehicles do, swapped for another while
 * the live palette's hazard colour is near it (clearOfHazard), so no enemy bike is near the hazard colour of the palette
 * it is seen in. A wet gloss lit a little from within (ENEMY_PAINT), as before.
 */
export const ENEMY_BLACK = BRIGHT_PAINTS.indexOf(0x111114);
export function enemyPaintOf(id: number): number {
  let h = Math.imul(id ^ 0x5bd1e995, 0x2c1b3c6d) >>> 0;
  h ^= h >>> 15;
  const n = BRIGHT_PAINTS.length - 1;
  const i = (h >>> 0) % n;
  return i >= ENEMY_BLACK ? i + 1 : i;
}
/** The bright paint an enemy painted BRIGHT_PAINTS[i] wears under the live hazard colour: clear of it, and never black. */
export function enemyPaintUnder(i: number, hazard: number): number {
  let j = clearOfHazard(i, hazard);
  // (black is skipped: a step on through the list, cleared again)
  if (j === ENEMY_BLACK) j = clearOfHazard((ENEMY_BLACK + 1) % BRIGHT_PAINTS.length, hazard);
  return BRIGHT_PAINTS[j];
}
export function paintRider(bike: Bike, i: number): void {
  bike.paint?.(enemyPaintUnder(i, live.hazard.color.getHex()));
}

/** A scenery mech's meshes (roadside.ts): made once, dressed with whichever model it shows. */
export const NO_PARTNERS: ReadonlyMap<number, number> = new Map();

export interface SceneryHolder {
  group: THREE.Group;
  parts: Partial<Record<Slot, THREE.Mesh>>;
  model: Model | null;
  /**
   * It fights (duels.ts) when given a fighter id (`fid`, negative, never an obstacle's) and its model can: the hook for
   * scenery that stages its own fights. With a `partner` (a road obstacle's id, or another holder's `fid`) it fights
   * that one; without, it stands as before (scenery never picks a fight on its own).
   */
  fid?: number;
  partner?: number;
  /** what it shows (roadside.ts: the scene's own key for the mech), for a scenery fall that lasts while it is in view (`Obstacles.sceneFalls`) */
  key?: string;
}

/** A struck lane's cut has no glowing rim (`BurnCut.lane`). */
export const STRUCK = new THREE.Color(0, 0, 0);

/** Where an obstacle's own light hangs (`OWN_LIGHT_Y` up, `OWN_LIGHT_AHEAD` in front of its middle), metres. */
export const OWN_LIGHT_Y = 2.6;
export const OWN_LIGHT_AHEAD = 1.5;
/** how far clear of a tall model's near end its own light hangs, metres (`placeOwnLight`) */
export const OWN_LIGHT_CLEAR = 4;

/** a model's middle across and how far it reaches toward you (or away), its own units: measured once each */
export const ownLightReach = new WeakMap<Model, { mid: number; reach: number }>();

/**
 * Hang a lit obstacle's own light. On a low thing (a car, a bike) the light is over it, 1.5 m on from its middle, as it
 * always was. On a thing taller than the light (a mech, a walker, a giant, a truck), that place is inside its height,
 * a hand's width from a leg or a track unit: a light of 45 to 70 there burnt a white patch on the paint (Ed, 2026-12-13:
 * "I have seen very bright shins on mechs"). There it hangs over the model's middle across, `OWN_LIGHT_CLEAR` (4 m)
 * clear of its near end instead, lighting the road before it and its front from where the riders come (a light of 70
 * gives a face 4 m off what a car's 20 gives its roof from 1.2 m).
 */
export function placeOwnLight(light: THREE.Object3D, group: THREE.Object3D, model: Model): void {
  const p = group.position;
  const sy = Math.abs(group.scale.y) || 1;
  if (drawnTop(model) * sy <= OWN_LIGHT_Y) {
    light.position.set(p.x, OWN_LIGHT_Y, p.z + OWN_LIGHT_AHEAD);
    return;
  }
  let m = ownLightReach.get(model);
  if (!m) {
    const box = new THREE.Box3();
    for (const geo of Object.values(model.geos)) {
      if (!geo) continue;
      if (!geo.boundingBox) geo.computeBoundingBox();
      box.union(geo.boundingBox!);
    }
    m = box.isEmpty() ? { mid: 0, reach: 0 } : { mid: (box.min.x + box.max.x) / 2, reach: Math.max(-box.min.z, box.max.z) };
    ownLightReach.set(model, m);
  }
  const turned = Math.cos(group.rotation.y) < 0 ? -1 : 1;
  light.position.set(p.x + m.mid * group.scale.x * turned, OWN_LIGHT_Y, p.z + m.reach * (Math.abs(group.scale.z) || 1) + OWN_LIGHT_CLEAR);
}

/**
 * How high a struck lane is broken away, model units: a little over `CLEAR` (2.0, the lowest anything outside the lane
 * reaches down to), so the cut takes what stands in the lane at the riders' height and nothing above it.
 */
export const STRUCK_HIGH = 2.4;

/**
 * The lanes of pieces drawn whole that a bike struck (hit, or smashed without burning through) since last frame: gone
 * from the road while another lane of the same piece is still on it, and not burnt through already (Obstacles
 * `strikeLanes`). `whole`: whether a lane's visual draws the piece whole.
 */
export function struckLanes(before: ReadonlyMap<number, Obstacle>, present: ReadonlySet<number>, burnt: ReadonlySet<number>, whole: (id: number) => boolean): Obstacle[] {
  const out: Obstacle[] = [];
  for (const [id, o] of before) {
    if (present.has(id) || burnt.has(id) || (!o.trio && o.pair === undefined) || !whole(id)) continue;
    const others = o.trio ? trioParts(o).filter((p) => p !== id) : [o.pair!];
    if (others.some((p) => present.has(p))) out.push(o);
  }
  return out;
}

/** an enemy rider's bike gets this long of a frame (ms) */
export const RIDER_SLICE = 3;

/** the building a rehearsal's frame may do beside the obstacles (the rider's body, bikes ahead), ms */
export const REHEARSAL_ROOM = 60;
