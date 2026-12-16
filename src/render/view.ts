/**
 * Draws the simulation. It reads the state and listens to events; it never
 * changes the rules. Swap anything in here without touching src/sim.
 */
import { Aurora } from './aurora';
import { Canyon } from './canyon';
import { Forest } from './forest';
import { Geode } from './geode';
import { RoadDeck } from './roadDeck';
import { ringColours } from './crystals';
import { FrameJudge } from './qualityHold';
import { watchGpuMemory, type GpuMemory } from './gpuMemory';
import { shareReport } from './geometryShare';
import { GameBodies, type BodyCandidate } from './gameBodies';
import { setModelLane } from './obstacleKit';
import * as THREE from 'three';
import { skipHidden, trackRenderer } from './uploadOnce';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import type { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { CA_GLSL, FlarePass, makeLensPass, lensSwitches } from './lens';
import { APPROACH_TIME } from '../approach';
import { headingFor, inHyperspace, OBSTACLE_SCALE, pastStarfield, roadView, towardsStarfield, speedFeel, STEP, type AuxRoad, type Obstacle, type Planting, type RoadSegment, type SimEvent, type SimState, type Stretch } from '../sim/sim';
import { Wrecks } from './wrecks';
import type { Tuning } from '../sim/tuning';
import { ribbonLaneScale } from './ribbonWidth';
import { factorise, MAX_SCORE } from '../sim/primes';
import { guardedEnvironment, noteGraphics } from './graphicsHealth';
import { bikeDetail, generateBike, makeBikeEnvironment, setBikeEnvironment, type Bike, type RiderPose, generateBikeSteps } from './bike';
import { Bursts } from './bursts';
import { BIG, WEAPONS, type DuelSound, type FightEvent } from './duels';
import { hugeColours } from './hugeColours';
import { PALETTES } from './palettes';
import { aside, quietly, currentPalette, baseColorOf, live, liveColorVersion, livePrime, primeColor, primeTier } from './colors';
import { HAZARD, OBSTACLE_LIGHT_DEFAULTS, OBSTACLE_WHITE_CAP, obstacleDebris, Obstacles, type BurnCut, type Footfall } from './obstacles';
import { columnShift } from './coneColumns';
import { Roadside } from './roadside';
import { tallSpans, type TallSpan } from './clearance';
import { rampColor, Ramps, RAMP_HEIGHT, RAMP_LENGTH, RAMP_WIDTH } from './ramps';
import { roadFloor, type Floor } from './sparkFloor';
import { carryOldMachine, chooseTrick, isLoneJump, JUMP, jumpArc, landingBounce, packJump, packJumpDone, trickFrame, trickPivot, type PackJumpPoint, type Trick, type TrickFrame, type TrickKind } from './jumpMotion';
import { Walls } from './walls';
import { RunUps } from './runup';
import { ARCH_POLY_SECONDS, ringScale, RingRows, rowMid, sidesOf } from './rings';
import { RowLanes } from './rowLanes';
import { PUZZLE_BLUE } from './puzzleColours';
import { bend, BEND_START, installBend, keepUntwisted, nearFade, setOnRoad, sinkIntoVoid, twistBow, twistCam, twistFloor, twistOn, twistTable, TWIST_FROM, TWIST_SAMPLES, TWIST_STEP, updateBend, voidCam, voidFade, voidZone } from './bend';
import { fitJoins } from './curveAway';
import { edgesAt, FLOOR_MARGIN, followRoll, GEODE_CAVE, Hyperspace, starStage, THIN_IN, THIN_OUT } from './hyperspace';
import { groveX } from './groveX';
import { birthLane } from './birthLane';
import { Grove, groveDim } from './grove';
import { SURFACES } from './surfaces';
import { makeLabel } from './labels';
import { Trail } from './trail';
import { LEVEL_HEIGHT, makeGlowTexture, makeGroundGlow, NO_REFLECT, roadElevation, sideRoadElevation, World } from './world';
import { rideElevation } from './elevation';
import { DROP, DropPlanner, farSide, laneJag, NO_DROPS, type DropPlan, type Drops } from './drops';
import { BrokenDecks, type DropPlace } from './brokenDeck';
import { ZetaRange } from './zetaRange';
import { cityOpen, NO_CROSSINGS, RiverPlanner, type Crossing } from './rivers';
import { bascule } from '../sim/crossings';
import { bridgeLift, drawbridgeAt, humpY, landing, setLeapSpeed } from './drawbridge';
import { SkyDome } from './sky';
import { HEADLIGHT_WHITE, Headlights } from './headlights';
import { eraAhead, eraOf, isEnergy, nextEra, type Era } from './bikeLadder';
import { figureGlitter, figureTilt } from './lightFigure';
import { joinDrift, yPart } from './world';
import { PathTrail, type TrailPoint } from './convoy';
import { MAX_TIMES, TIMES_HEIGHT, TimesSigns, timesPlaces, type TimesPlace, type TimesRider } from './times';
import { CameraDirector, cinematic } from './director';
import { BURN_FROM, burnsThrough } from './burnHoles';
import { packColumns, packPlace, rigBack, SIZE_CAMERA_BACK, SIZE_CAMERA_FROM, SIZE_CAMERA_UP } from './reach';
import { sightFloor, SIGHT_TARGET_UP } from './sightLine';
import { CALM, calmBody, calmLoose, calmStep, clearDanger, sweepLimits } from './calmLane';
import { laneNext, onLine } from './laneHop';
import { LightSmear } from './lightSmear';
import { laneDanger, ORGANIC, PEEL, peelBias, peelCap, peelEagerness, peelGap, planPeel } from './peel';
import { LaneBody, LEAN_CAP, MASS, MASS_LANE, RiderBody, type Sweep, sweepStep } from './laneMass';
import { keepApart, keepApartFrom, LOOSE, looseOffset, looseWander } from './packLoose';
import { unroll } from './unroll';
import { FlockDrop, flockCap, flockFree, rippleDelay, flockLength, flockLong, flockLoose, flockTraits, FLOCK, packRoom, softRoom } from './flock';
import { riderLean, riderSwingLanes, type RiderTraits, riderTraits, spreadPacks, varietyAmount, varietyReflex } from './riderVariety';
import { budgetNow, perf, perfEnd, perfNote, perfSlow, perfStart } from '../perf';
import { describeLevel, LADDER_TIMING, ladderFor, QualityLadder, startLevel, type Level } from './qualityLadder';
import { forgetFailedClimbs, qualityKey, readFailedClimbs, readRemembered, remember, rememberedStart, rememberFailedClimb } from './qualityMemory';
import { chooseStart, GpuTimer, medianMs, START_BUDGET, startTestWanted, type Timed } from './startProbe';
import { otherBranchOf } from './otherBranch';
import { TextureCache } from './textureCache';
import { shareBloomBlurs, shareUnder } from './programShare';
import { foldBloomBlend, frameGlsl } from './bloomFold';
import { begin as loadBegin, count as loadCount, doing as loadDoing, end as loadEnd } from '../loadProfile';

/**
 * A contrast-adaptive sharpen (after AMD's CAS, as FSR 1's RCAS is), for the picture drawn below 1x (question 665): the
 * pixel and its four neighbours; each colour channel pulled away from its neighbours by as much as their spread allows
 * without overshoot, judged on the colours squashed into 0..1 (c / (1 + c)), as the buffer is HDR before tone mapping.
 * Four more reads a pixel, at the smaller size, in the pass that runs anyway: no pass of its own.
 */
const SHARPEN_GLSL = /* glsl */ `
uniform float uSharpen;
uniform vec2 uTexel;
vec3 sharpened( sampler2D tex, vec2 uv, vec3 e ) {
  vec3 b = texture2D( tex, uv + vec2( 0.0, uTexel.y ) ).rgb;
  vec3 d = texture2D( tex, uv - vec2( uTexel.x, 0.0 ) ).rgb;
  vec3 f = texture2D( tex, uv + vec2( uTexel.x, 0.0 ) ).rgb;
  vec3 h = texture2D( tex, uv - vec2( 0.0, uTexel.y ) ).rgb;
  vec3 sb = b / ( 1.0 + b ), sd = d / ( 1.0 + d ), se = e / ( 1.0 + e ), sf = f / ( 1.0 + f ), sh = h / ( 1.0 + h );
  vec3 mn = min( se, min( min( sb, sd ), min( sf, sh ) ) );
  vec3 mx = max( se, max( max( sb, sd ), max( sf, sh ) ) );
  vec3 amp = sqrt( clamp( min( mn, 1.0 - mx ) / max( mx, vec3( 1e-4 ) ), 0.0, 1.0 ) );
  vec3 w = -amp / mix( 8.0, 5.0, clamp( uSharpen, 0.0, 1.0 ) );
  return max( ( e + ( b + d + f + h ) * w ) / ( 1.0 + 4.0 * w ), vec3( 0.0 ) );
}
`;

/** The graphics renderer's name (unmasked where the browser allows), read once: the key for the remembered quality level. */
function rendererName(gl: WebGLRenderingContext | WebGL2RenderingContext): string {
  try {
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    return String(info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
  } catch {
    return 'unknown';
  }
}

export const look = {
  /** the crystal trees in hyperspace (Ed, 2026-12-12: "great - ship it"; ?crystals=0 off; src/render/grove.ts) */
  crystals: true,
  /** the nearest riders in the sculpted bodies, as rigid pieces (Ed, 2026-12-08, question 487; ?bodies=0 off; src/render/gameBodies.ts) */
  riderBodies: true,
  bloomStrength: 0.42,
  bloomRadius: 0.5,
  bloomThreshold: 1.0,
  exposure: 1.0,
  trailLength: 11,
  shake: 1,
  /** the camera's jolt on a mech's heavy footfall (Ed, 2026-12-13; `?shake=`, 0 to 1): 0 none */
  footShake: 1,
  /** the sky reflected in the river water (Ed, 2026-12-15, question 655; `?riversky=`, 0 to 1): 0 the water as before */
  riverSky: 1,
  /** felled mechs seen falling (Ed, 2026-12-15, question 659; `?mechfall=`, 0 to 1): the share first seen standing, shot and toppling; 0 all already down */
  mechFall: 1,
  /** scenery mechs beside the road or far off now and then hit and falling (Ed, 2026-12-15, question 659; `?scenefall=`): 0 none, 1 the usual, up to 4 */
  sceneFall: 1,
  /**
   * The bloom from quarter resolution instead of half (question 657, fix 4: on a weak GPU bloom costs far more than the
   * reflection). Set by the quality ladder; `?bloom=lite` or `?bloom=full` pins it.
   */
  bloomLite: false,
  /** wet-road reflection strength; 0 = dry */
  wet: 0.6,
  /** edge streaking at speed, colour fringing, corner darkening, film grain */
  rush: 1,
  /**
   * Fewer lens reads where the speed streak is short (Ed, 2026-12-13: "Merge and activate #415, #417 and #419 (not opt
   * in)"; docs/PHONE-PERFORMANCE.md). Chosen when the lens pass is made, before shader warm-up. `?streak=full` for the
   * five reads everywhere, as before.
   */
  adaptiveStreak: true,
  fringe: 1,
  /**
   * Your riders' chromatic aberration as they reform in hyperspace (Ed, 2026-12-12; `?ca=0` off): how strong (1 the
   * default: red and blue each about a rider's width off at the start, settling over CA.settle seconds).
   */
  ca: 1,
  /**
   * The riders of light cross lanes with the rules' line, with none of the bikes' trailing, drift, arc or lean (Ed,
   * 2026-12-13; laneHop.ts; `?hop=0` they move as the bikes do), and how strong the reform split is on each lane crossed
   * (a share of look.ca's; `?hopsplit=`).
   */
  hop: 1,
  hopSplit: 0.5,
  /**
   * A count-in of polygons before each arch, as many shapes as the arch has lanes, the arch its last (Ed, 2026-12-13;
   * rings.ts archPolySides). On for everyone (Ed, 2026-12-14: "They're good, make them default"); `?polys=0` off.
   */
  polys: 1,
  /** trees off the road: their light, times this, and below 1 their points unlit (grove.ts groveDim; `?treedim=0.35`) */
  treeDim: 1,
  vignette: 1,
  grain: 1,
  /**
   * Depth of field: the far city slightly soft, the lead bike in focus. 0 = off. The road ahead,
   * out to `dofClear` metres, and the floating numbers are never blurred. Off by default: Ed wants
   * no blur in the distance (2026-12-06); kept as a debug slider.
   */
  dof: 0,
  /** never blurred out to this distance ahead (metres): as far as the road is read */
  dofClear: 110,
  /**
   * Focus pulls on events: to the obstacle just passed on a near miss, out to the city below on the
   * crane-up at the top of a climb. 0 = the focus stays on the lead bike. Needs `dof`.
   */
  focusPull: 1,
  /** widescreen flares: thin horizontal streaks from bright lights, in their own colour. 0 = off. None in hyperspace (Ed, 2026-12-09) */
  flare: 0.35,
  /**
   * 3 = everything, 2 = no reflections, 1 = also no lens pass (nor its depth of field and
   * flares), 0 = also lower
   * resolution. Drops by itself if the frame rate is poor.
   */
  quality: 3,
  autoQuality: true,
  /**
   * How hard the picture is sharpened when drawn below 1x (the quality ladder's lowest levels: question 665), 0 to 1: a
   * contrast-adaptive sharpen (after AMD's CAS) in the output pass, as the picture is drawn, before the browser stretches it.
   */
  upscaleSharpen: 0.6,
  /** ?scale=0.75: the picture drawn at this share of the window's CSS pixels, pinned (0 = the ladder's or the screen's) */
  renderScale: 0,
  /**
   * Wet-road target as a fraction of each scene dimension: a third (Ed, 2026-12-13, activating #415 for everyone).
   * `?mirror=half` for half, as before.
   */
  mirrorScale: 1 / 3,
  /** how strongly the road curves and rolls in the distance; 0 = dead straight */
  bend: 1,
  /**
   * How uneven the lane markings and street furniture are: worn paint, varied spacing, the odd
   * dead lamp. 0 = perfectly regular, as the road used to be.
   */
  uneven: 1,
  /**
   * Asphalt relief from the colour sample's screen-space derivatives instead of three more reads (Ed, 2026-12-13,
   * activating #419 for everyone). Chosen when the world is built, before warm-up. `?asphalt=texture` for the old reads.
   */
  asphaltGradient: true,
  /**
   * How much obstacles stand out: edge hyperspace, chevrons and a rim in the palette's hazard colour,
   * brighter bodies, and drawn taller and a little wider (the rules' sizes do not change).
   * 0 = the look before it.
   */
  hazard: 1,
  /**
   * How calm the hazard look is (Ed, 2026-12-09, question 539; HAZARD_CALM in obstacles.ts): 1 = only the highlights
   * (edge strips and rim) at about half far off, fading out from 120 m to 50 m, so close up an obstacle shows its own
   * paint and lights; the smash wall's panel likewise. 0 = the full hazard look as before.
   */
  hazardCalm: 1,
  /**
   * Seeing the obstacles (Ed, 2026-12-12; OBSTACLE_LIGHT in obstacles.ts), each 0 to 2: the hazard highlight on the
   * obstacle models (1: the look until 2026-12-12, 0: none, Ed's choice; the numbers are left alone), the bikes' headlight wash on the faces turned
   * toward them, a neutral rim in the sky's colour, more fill light, and their own lamps, panels and screens brighter.
   */
  // (Ed's values from the tuning page: OBSTACLE_LIGHT_DEFAULTS)
  obstacleHighlight: OBSTACLE_LIGHT_DEFAULTS.highlight,
  obstacleWash: OBSTACLE_LIGHT_DEFAULTS.wash,
  obstacleRim: OBSTACLE_LIGHT_DEFAULTS.rim,
  obstacleFill: OBSTACLE_LIGHT_DEFAULTS.fill,
  obstacleSelfLit: OBSTACLE_LIGHT_DEFAULTS.selfLit,
  /** how bright a white light on an obstacle may go before the bloom (OBSTACLE_WHITE_CAP; Ed, 2026-12-13); 0 holds nothing */
  obstacleWhiteCap: OBSTACLE_WHITE_CAP,
  /**
   * The ramp run-up: chevrons painted along a jump ramp's lane for the last 100 m before it,
   * closer together and brighter as it nears, with ripples of light running toward it. 0 = none.
   */
  rampRunup: 1,
  /**
   * Broken decks (src/render/drops.ts): how many of the roads coming down a level end in a collapsed
   * edge the bikes fall from, as a share of the usual. 0 = none, and the picture is exactly as before them.
   */
  drops: 1,
  /**
   * The zeta range (src/render/zetaRange.ts): the landscape −log |ζ| as a mountain range in the sky
   * behind the city, its zeros standing as spires. 0 = none, and the picture is exactly as before it.
   */
  zetaRange: 1,
  /**
   * Hyperspace (src/render/hyperspace.ts). `stripTwist`: how fast the strip's wandering twist turns, as a share of
   * the first build's (Ed, 2026-12-07: "the twisting or barrel rolling speed is too high ... turn them down a bit"):
   * 0.35 (Ed, 2026-12-08: "lower max twist"): at most 0.0020 rad a metre, 0.29 rad/s at 147 m/s and 0.48 at 240 (0.5
   * before that: 0.0028 rad a metre, 0.42 and 0.68 rad/s; 1 at first, 0.0057 and 0.83).
   * `stripRoll`: seconds of riding a barrel roll takes (6, never over less than ROLL_MIN, so at most 0.007 rad a metre,
   * about 1.4 rad/s at 200 m/s; it was 4.4 s and 0.010 rad a metre, 2.0 rad/s, and 2.2 s at first).
   * `poleHeight`: metres a pole stands (52, Ed 2026-12-08: "50% taller"; 35 before that, then 22, and 11 at first). `poleGlow`: how bright a pole glows (1; 0 is the first build's,
   * with no glow).
   */
  stripTwist: 0.35,
  /**
   * The wider ribbon (Ed, 2026-12-09; src/render/ribbonWidth.ts): how many times the city's lane width the lanes are
   * drawn in hyperspace, eased in as the city sinks and out as it returns; the riders' lane changes and packs widen
   * with it. Drawing only: the rules compare in lanes. 1 = off, the picture as before (`?ribbonwidth=1`).
   */
  ribbonWidth: 1.5,
  /**
   * The puzzle field's ribbon shape (the hyperspace now; `?puzzle=0` the one before; Ed, 2026-12-09: "much much more gentle than they were before ... Let's
   * reintroduce them one by one"): each part as a share of the full hyperspace's, 0 none. Brought back one at a time:
   * the long sweeps first, at a quarter ("that's fine"); then the bow, at a quarter ("good"); then the twist, at a fifth, and
   * then half ("stronger twist"), twice the full to see what it does, then none ("let's turn off twist for now"); then the
   * dives, at a quarter of their depth (12 to 22 m, not 50 to 90), anywhere in the field; then "less curve": the sweeps
   * at a tenth, and the road's own curve (look.bend) at `bend` in hyperspace. Set on an on-screen panel while it was
   * tried, and fixed here at Ed's last settings when it went live (the panel removed: Ed, 2026-12-09, "Don't forget to
   * remove the ribbon control settings").
   */
  // (rolls, rises and dives, and the road's curve and its rate as Ed set them on the sliders, 2026-12-09: "road curve 0.55,
  // curve rate 0.15, rises and dives 1.5, barrel rolls 1. Fix those")
  // (then the last three, from the sliders: "twist 0, bow 0.35, sweeps 0.65")
  // (and the rolls halved: "halve the barrel rolls", a turn over twice as long)
  // (and then as Ed set them on the sliders, 2026-12-09, with a picture: rolls 0.2, rises and dives 0.85, road curve 1.1)
  // (and tamer, so the poles stay in sight further ahead; Ed, 2026-12-09, copied from the panel: "sweeps 0.40, bow 0.30,
  // twist 0.00, barrel rolls 0.10, rises & dives 0.60, road curve 0.80, curve rate 0.15")
  puzzleShape: { sweep: 0.4, bow: 0.3, twist: 0, roll: 0.1, dive: 0.6, bend: 0.8, bendRate: 0.15 },
  stripRoll: 6,
  /**
   * The lead-in to and out of hyperspace on the horizon (Ed, 2026-12-09: "at least I should see the horizon start
   * changing as soon as I go above or below the threshold"; hyperspace.ts LEAD_SPAN): how far the sky, the zeta range
   * and the fog's and background's colour go over to the void (or back to the city) ahead of the void itself, from the
   * moment the number crosses. 0 = none, and the horizon follows the void alone, as before.
   */
  hyperLead: 0.6,
  poleHeight: 52,
  poleGlow: 1,
  /**
   * `poleRise`: poles grow from flat, stretching up from their base with their skirts swelling, fast then settling, over
   * 1 to 1.9 s times this, each its own and never two starting together (Ed, 2026-12-09: "They should be flat and then
   * stretch up rather than rigid and rise up"; hyperspace.ts planRise); 0 is the 0.35 s fade in of before.
   */
  poleRise: 1,
  /**
   * `critLine`: the critical line in hyperspace as a pixel trace, in blocks of screen pixels with a red and cyan split,
   * a stretch stepping a block aside now and then, breaking into a datamosh burst of the strip's colours at each zero
   * (Ed, 2026-12-09, question 547; hyperspace.ts CRIT_GLSL, the pieces in glitch.ts); 0 is the thin silvery line of
   * before (`?critline=0`).
   */
  critLine: 1,
  /**
   * The ribbon's edges in hyperspace (Ed, 2026-12-09, question 546: "A low light curtain but going down instead of up,
   * and studs instead of a line"; hyperspace.ts EDGE_STUD_SPACING): 1 = each rail a row of studs of light, with a curtain
   * of light hanging below each edge; 0 = the continuous rails before, and no curtains; a share between.
   */
  ribbonEdge: 1,
  /**
   * The critical line's and the edges' language in hyperspace (Ed, 2026-12-09: "Pixellated style for the critical line
   * and edges feels wrong mixed with the rest of the ribbon which is smooth. Instead let's look at a dots and studs and
   * motes direction"; hyperspace.ts DOTS_GLSL, lightDots.ts): 1 beads, Ed's choice ("beads it is", 2026-12-09); 0 the
   * pixel style of question 547, 2 cat's eyes, 3 motes, kept for comparison (`?dots=0`).
   */
  ribbonDots: 1,
  /**
   * River crossings (src/render/rivers.ts, river.ts): now and then the towers end and the road crosses a
   * river on a bridge, the sky and the zeta range open over the water. The share of the usual crossings:
   * 0 = none, and the picture is exactly as before them.
   */
  rivers: 1,
  /**
   * The flyovers' decks (src/render/deck.ts): the slab's thickness in metres under the elevated roads and
   * their ramps, with its fascia and strip light, the underside's girders, cross-beams and lamps, and the
   * piers. 0 = none, and the picture is exactly as before them (paper-thin roads on single square piers).
   */
  deckThickness: 1.5,
  /**
   * The sky behind the zeta range (src/render/sky.ts): each palette's own, a sunset, a night with the
   * moon, the Milky Way and the Dirichlet galaxy, an aurora, a storm. 0 = none, and the picture is
   * exactly as before it.
   */
  sky: 1,
  /** for looking at the rare rider poses: 'pipe' or 'fist' makes every rider do it */
  forcePose: '',
  /**
   * The palette this run is drawn in (src/render/palettes.ts). Chosen afresh at each
   * restart after a wipeout; `?palette=` or the debug panel pins it.
   */
  palette: 'ink',
  /**
   * Palette drift: how fast the palette drifts from one into the next during a run
   * (1 as designed, 0 never: the palette then changes only at a restart).
   */
  paletteDrift: 1,
  /** seconds per drift step: the first third holding the palette, the rest easing into the next */
  paletteStep: 180,
  /**
   * How much faster the palette drifts while you are in hyperspace (Ed, 2026-12-13, question 620: hyperspace should drift
   * through the palettes as the city does, "yes it should"; `?hyperdrift=`): it always drifted there, at the city's pace,
   * but at a step of three minutes and under the ribbon's heat it hardly showed. 3: a step a minute in the void, eased
   * with the crossing (view.hyperspace.here). 1 = the city's pace.
   */
  hyperDrift: 3,
  /**
   * How far each bike wanders from side to side within its lane, as a share of
   * the lane's width (the most it can ever be off centre); 0 = dead on the line.
   */
  drift: 0.1,
  /** how quickly the bikes wander; 1 = a slow amble of several seconds per sway */
  driftSpeed: 1,
  /**
   * The lane peel: the most the last bike of a big formation waits before following a lane change,
   * seconds (0 = every bike sets off together). Fewer bikes wait less, 0.07 s more per bike
   * (`PEEL.step`), so six bikes peel off over 0.35 s (Ed, 2026-12-06: "much more pronounced"; was
   * 0.085 s, 0.025 s a bike, before).
   */
  staggerSpread: PEEL.spread,
  /**
   * How hard a bike pulls after the formation once it sets off, per second (a critically damped
   * spring): lower eases across more softly and settles later (was 55 before the slower pace).
   */
  staggerEase: 24,
  /**
   * The danger tighten: near something the rules are about to judge (an obstacle, a wall part, a
   * ramp, within about a second of riding) in a lane a bike is leaving or entering, that bike's
   * peel tightens back to the rules' line. 1 as designed (a bike then trails at most `PEEL.tight`
   * of a lane), 0 never tightens (bikes may trail up to a lane even as a hit is judged).
   */
  peelTighten: 1,
  /**
   * The organic peel (src/render/peel.ts, `ORGANIC`; Ed, 2026-12-06): 1 a wave through the formation
   * by each rider's place, with its own reflexes, reacting to the rider ahead, on its own line,
   * spread over longer the bigger the formation; 0 the block peel before it (`?peel=0`).
   */
  peel: 1,
  /** the longest the organic wave takes from first rider to last, seconds (a big formation) */
  peelSpreadMax: ORGANIC.spreadMax,
  /** each rider's own reaction delay, up to this many seconds */
  peelReflex: ORGANIC.reflex,
  /** how much harder or softer each rider pulls across, ± share */
  peelEager: ORGANIC.eager,
  /** the share of the rider ahead's lateness passed on to the one behind (0 to 0.9) */
  peelFollow: ORGANIC.follow,
  /** how far wide or tight of the line each rider runs while it moves, ± lanes */
  peelLines: ORGANIC.lines,
  /**
   * Lane changes with mass (src/render/laneMass.ts; Ed, 2026-12-06), each 0 to 1, 0 exactly as
   * before. The sweep: the line the bikes chase speeds up and brakes instead of starting and stopping
   * dead, and carries its speed through a run of lane changes, staying within about a quarter of a
   * lane of the rules' line.
   */
  laneSweep: 1,
  /** overshoot and settle: a bike runs a few centimetres past its new lane and springs back (never more than a tenth of a lane) */
  laneOvershoot: 1,
  /** the springier lean: a counter-steer flick away, a deeper lean in, back past upright, a small wobble */
  laneLean: 1,
  /** the rider's shoulders, then head, follow the bike's roll a beat late and run slightly past */
  riderLag: 1,
  /**
   * The real shape of a lane change (src/render/laneMass.ts `MASS.real`; Ed, 2026-12-08, question 529:
   * "Real shape, same timing"), drawing only: 1 leans from the drawn bike's sideways acceleration (into
   * the move as it sets off, upright at its middle, out as it brakes, upright in the new lane) and turns
   * its nose along its path; 0 is exactly as before (the lean from its sideways speed, `?leanmodel=0`).
   */
  laneLeanModel: 1,
  /**
   * The drop back (src/render/laneMass.ts `MASS.drop`; Ed, 2026-12-08: "If really fast change a bike could
   * fall backwards and catch up"), drawing only: in a fast change a bike falls a little behind its place
   * along the road, the speed its angled path costs, and catches up. 0 is none (`?dropback=0`).
   */
  laneDropBack: 1,
  /**
   * Calm lane changes (src/render/calmLane.ts; Ed, 2026-12-07), drawing only: with nothing close ahead
   * in the lanes being left and entered, the bikes drift across slowly and softly, and speed up
   * smoothly the moment something comes close. 1 as designed, 0 today's quick change always (`?calm=0`).
   */
  laneCalm: 1,
  /** a calm lane change's time per lane, seconds */
  laneCalmTime: CALM.perLane,
  /** calm only while nothing is within this many seconds of riding ahead in those lanes */
  laneCalmAhead: CALM.ahead,
  /**
   * The glide into the lane (src/render/laneMass.ts `MASS.glide`; Ed, 2026-12-08: "Lane changing is a bit too
   * floppy right now because they're going for the lane center very fast; the bikes can take longer to
   * centre in the lane"), drawing only: a quick change crosses most of the way at the rules' pace, then
   * eases the last quarter lane into the centre, its time constant this many seconds (about three times
   * that to settle), with a heavier, less springy settle. 0 is the snap into the lane before (`?glide=0`).
   */
  laneGlide: MASS.glide.tail,
  /**
   * The swing past the new lane's centre, metres (src/render/laneMass.ts `MASS.swing`; Ed, 2026-12-08, question
   * 531: about 70 cm): the bikes carry their momentum through the centre and curve back to it in one arc, in
   * place of the glide's brake-and-creep ending. Within a quarter of a lane; 0 is the glide exactly (`?swing=0`).
   */
  laneSwing: 0.7,
  /**
   * Clearly individual riders (src/render/riderVariety.ts; Ed, 2026-12-08, question 534), drawing only: 1 gives
   * each rider, from its identity, its own swing size (±35%) and timing (±25%), reaction delay (up to 0.15 s),
   * lean (±20%) and drop back, and the riders of a pack set off a full bike's gap apart; all of it shrinks back
   * to the shared tight line near anything about to be judged. 0 is exactly as before (`?individual=0`).
   */
  riderVariety: 1,
  /**
   * Loose packs (src/render/packLoose.ts; Ed, 2026-12-08: "Columns of riders line up too neatly"), drawing only:
   * 1 gives each rider of a pack, from its identity, its own place off the grid (about ±18 cm across, row gaps
   * ±30%, a pair's two not exactly abreast) and a slow wander of its own on top, never overlapping and keeping
   * to about the pack's room. 0 is exactly the grid as before (`?loose=0`).
   */
  packLoose: 1,
  /**
   * The flock (src/render/flock.ts; Ed, 2026-12-09: "The bike columns are still too neat", and "changing lanes
   * at speed still looks like a stick instead of a flock"), drawing only: 1 makes packs much looser (about
   * ±0.4 m across, row gaps ±50%, each rider wandering forward and back a metre or more) and every lane change a
   * flock's: a longer peel, and each rider that moves across falls back along the road (about 2 m a lane, at
   * most 3 m) and catches up over about a second, the same at any speed; all of it pulled back to the rules'
   * line near anything about to be judged. 0 is exactly as before (`?flock=0`).
   */
  flock: 1,
  /**
   * The ripple (src/render/flock.ts `RIPPLE`; Ed, 2026-12-09: "The bikes all start leaning in sync too much; there
   * should be a clear ripple from front to back, even at high speeds"), drawing only: 1 makes each rider of a pack
   * set off and lean 0.05 s later for every metre it rides behind its front (up to a second), the same at any
   * speed, on top of the convoy's own delay; 0 the convoy alone, as before (`?ripple=0`).
   */
  ripple: 1,
  /**
   * The heavy mechs moving (src/render/motion.ts `mechTurns`; Ed, 2026-12-09: "animate the mechs so they're moving
   * their arms and stepping and turning their heads and torsos"), drawing only: 1 the full motion (torsos twisting
   * and dipping, steps, arms by design, heads following the riders), 0 still (`?mechmotion=0`).
   */
  mechMotion: 1,
  /**
   * The heavy mechs' torsos turning (src/render/motion.ts `mechTorsoYaw`; Ed, 2026-12-10: "I also don't see enough
   * mechs turning at the waist as I approach" and "Some mechs can just be rotating back and forth, or simply
   * spinning"): 1 most swing round toward the riders as they come, some sweep side to side, a few spin; 0 the idle
   * twist alone (`?mechtrack=0`). Under `mechMotion`, which scales it too.
   */
  mechTrack: 1,
  /**
   * Mechs and tanks fighting each other as you ride past (src/render/duels.ts; Ed, 2026-12-10: "have ones that are
   * fighting each other while you drive past them ... They don't all need to be fighting when we see them"), drawing
   * only: the share of the neighbouring pairs of live mechs and tanks that fight, picked from their ids. 0.35 by
   * default, 0 none (`?duel=0`), 1 every pair that can (`?duel=often`).
   */
  duels: 0.35,
  /**
   * How pronounced the fights are (src/render/duels.ts `PRONOUNCED`, `RECOIL`; Ed, 2026-12-14, question 644: "Fights
   * need to be much more pronounced; brighter flash and recoil, heavier impact"): bigger, white-hot muzzle flashes with a
   * pool of light and hanging smoke, recoil and jolts of the whole machine, white-orange-smoke hits with sparks, chunks,
   * an ember and a ring of dust, a small camera shake on a hit near the riders, faster shells, bolts and rockets. Then
   * made big (Ed, 2026-12-15: "they still feel weedy", question 658: "lets make them very big and dial it back if
   * necessary"; duels.ts `BIG`): fireballs, shockwaves, lingering smoke, fire and embers, bigger flashes, a harder shake.
   * 1 by default (big), 0.5 the pronounced look of 2026-12-14, 0 the look before either (`?fights=`), up to 2.
   */
  fights: 1,
  /**
   * Crossfire (src/render/duels.ts; Ed, 2026-12-13: "I'd also like to see tanks and mechs shoot from their guns
   * occasionally ... Crossfire between machines only, not at you ... Machines can hit each other but not other scenery"),
   * drawing only: the share of the neighbouring pairs of armed machines not already fighting (on the road, the road and
   * beside it, or across the road beside it) that trade a shot every few seconds; below the military stage (100,000)
   * three fifths of it. 0 none (`?crossfire=0`), 1 every pair that can (`?crossfire=often`).
   */
  crossfire: 0.7,
  /**
   * Mechs beside the road (src/render/roadside.ts; Ed, 2026-12-10, question 571: "mechs can also be placed off to the
   * side of the road, towering over it"), drawing only: how many scenes there are, as a share of the usual (1); 0 none
   * (`?roadside=0`), and the picture is then as before them; `?roadside=often` 2.5.
   */
  roadside: 1,
  /**
   * How fast the obstacles' idle motion runs (src/render/motion.ts; Ed, 2026-12-09: "Moving obstacles are
   * imperceptible; please make the movement faster"): 1 the faster motion of 2026-12-09, about 0.3 to 0.4 the slow motions' old rates
   * (the swings are a little larger than before even so), 0 still (`?obstaclemotion=0`). The mechs have their own,
   * `mechMotion`.
   */
  obstacleMotion: 1,
  /**
   * Jumps (src/render/jumpMotion.ts; Ed, 2026-12-06), drawing only: the rules' air time and landing are
   * unchanged. jumpHeight 1 is the bigger arc (about 3 m above the lane at the top, more hang, a harder
   * landing), 0 exactly the old one. jumpTricks 0 turns off the trick a rider alone over a ramp does.
   */
  jumpHeight: 1,
  jumpTricks: 1,
  /**
   * The times signs between the bikes (src/render/times.ts): 0 puts one only between lanes, so a
   * pack reads as one factor (Ed, 2026-12-06); 1 between every two riders, packs included.
   */
  timesPerRider: 0,
  /** how big a times sign is, metres across, and how bright (0 hides them) */
  timesSize: 0.46,
  timesGlow: 1.6,
};

/**
 * A rider never holds a perfectly straight line. Each bike wanders within its lane on three slow
 * sines at unrelated periods (about 15, 9 and 5.5 s), each with its own phase, so no two bikes move
 * in step and the pattern never visibly repeats. The weights add up to 1, so the result stays
 * within -1..1 and `look.drift` is the true limit.
 */
function wander(t: number, phase: number): number {
  return (
    0.55 * Math.sin(t * 0.41 + phase) +
    0.3 * Math.sin(t * 0.69 + phase * 2.3 + 1.7) +
    0.15 * Math.sin(t * 1.13 + phase * 3.7 + 4.1)
  );
}

/** the puzzle field: metres ahead the vortex centres on the road's middle (it is drawn well beyond: it follows the road's far turn) */
const ROAD_AIM = 700;
/** the puzzle field: metres ahead the camera reads a dive's drop from, to tilt down with it */
const DIVE_LOOK = 300;
/** A new bike rides up from this far behind, in this many seconds; a leaving one drops back the same way. */
const ARRIVE_FROM = 15;
/**
 * A rider's footprint over the poles' skirts (hyperspace), metres either side of its middle and either way along the
 * road, at scale 1: a figure of light and the bike it rides, a little generous, so it rides on top of the highest swell
 * anywhere under it (Hyperspace.rideFoot).
 */
const RIDE_HALF_W = 0.5;
const RIDE_HALF_L = 1.1;
const ARRIVE_TIME = 0.34;
const LEAVE_TIME = 0.36;
/** A bike left on the branch not taken is let go once it is this far ahead, metres (by then it is a speck in the mist, if not already out of sight behind the towers). */
const DEPART_GONE = 600;
/** How far in from the edge of the picture (metres, at the bikes) the outermost bike is kept. */
const CAMERA_MARGIN = 1.4;
/** wider lanes: the camera backs off to keep the outermost bikes' centres this far inside the frame's sides (at the bikes' depth), metres */
const CAMERA_FIT_MARGIN = 0.9;
/** metres more of it on hyperspace's wider lanes (ribbonWidth.ts), at their full width */
const CAMERA_FIT_WIDE = 0.8;
/**
 * The camera tilts and turns a little with the formation only on a sustained sideways run. It reads
 * the formation's sideways speed through two low-passes of this many seconds each; one lane change
 * barely moves that, a quick run across several lanes builds it up. The response grows with the
 * fourth power of it, up to full at CAMERA_SWAY_FULL m/s: about 0.03° of tilt for one lane change,
 * 1.5° for three in a row, never more than CAMERA_ROLL. (6.8 rather than 7.1 since the slower lane
 * change of 0.18 s, so three lanes in a row still tilt it 1.5°.)
 */
const CAMERA_SWAY_TIME = 0.4;
const CAMERA_SWAY_FULL = 6.8;
const CAMERA_ROLL = 0.035;
/** at full sway the camera turns to look this far (metres, 16 m ahead) towards the move */
const CAMERA_TURN = 0.3;
/** where the camera has had to pan off the road's middle (outer lanes), it turns this share of the pan further */
const CAMERA_TURN_PAN = 0.12;
/** the same on a tall phone screen, when the camera follows the bikes (`cinematic.follow`) */
const CAMERA_TURN_PAN_TALL = 0.3;
/** how readily the camera's idea of where the formation is follows it across the road (per second) */
const CAMERA_FOLLOW_RATE = 4.5;
/**
 * Lane changes, as drawn: the lane peel (src/render/peel.ts). The rules move the whole formation at
 * once, at a steady rate, and judge hits on its lanes; drawn that way every bike sets off and stops
 * on the same frame, like one rigid piece. So each bike waits its turn before following, the one on
 * the side it is heading for first, clearly one after another like a squad breaking (riders of one
 * pack close together), then swings after the formation's line, leaning and dropping back a little
 * as it goes, and eases into its new lane in the order they set off. None of this reaches the rules:
 * it is only where the bikes are drawn. A bike never trails the line by more than `PEEL.loose` of a
 * lane; near something about to be judged in a lane it is leaving or entering it tightens back to
 * within `PEEL.tight` of a lane (`look.peelTighten`), easing in over a few frames, never a snap.
 */
/** a little randomness on top, so it never looks drilled */
const STAGGER_JITTER = 0.012;
/** the organic peel's settings, with the look's knobs copied in at each lane change */
const PEEL_PLAN = { ...ORGANIC };
/** how quickly a bike's danger tighten comes on and lets go, per second */
const TIGHTEN_ON = 10;
const TIGHTEN_OFF = 4;
/** how quickly a bike past its tightened cap is drawn in to it, per second (above the hard cap: at once) */
const TIGHTEN_PULL = 22;
/** how quickly a rider moved aside to keep a loose pack apart eases back to its own place, per second (the flock) */
const SEP_EASE = 2;
/** how quickly a pack rider eases into its own lean in a lane change, per second (Ed, 2026-12-09: "The bike lean can be dampened a bit"; was 14) */
const OWN_LEAN_EASE = 9;
/** the most a pack rider's whole roll (its lane's lean and its own) reaches in a lane change, radians: the lean cap and 2° */
const RIDER_ROLL_CAP = LEAN_CAP + (2 * Math.PI) / 180;
/** how much faster a bike's wait runs out in full danger */
const TIGHTEN_HOLD = 8;
/** after a forced shove (the road narrowing) the peel stays tight this long, seconds */
const SHOVE_TIGHT = 0.6;
/** how far back a bike swings, metres, crossing at the speed of a plain lane change */
const PEEL_ARC = 0.9;
/** the sweep is never further than this from the rules' line, lanes (it keeps within about 0.27 by itself) */
const SWEEP_GAP = 0.35;
/** on the crane-up at the top of a climb, the focus pulls out this far (metres): the city below */
const CRANE_FOCUS = 160;
/** the most depth-of-field blur at the lead bike's usual focus, as a radius in screen heights */
const DOF_MAX = 0.0025;

/**
 * The riders' chromatic aberration as they reform in hyperspace (look.ca; lens.ts CA_GLSL): the split at the start, in
 * riders' widths on the screen (each colour that far off), settling to nothing over `settle` seconds (eased out), with a light
 * flicker (`flicker` of it, on a fixed beat from the clock, so seeded runs are untouched).
 */
/** how far from the camera a mech's footfall jolts it half as hard (metres) */
const FOOT_JOLT_REACH = 28;
/** A fight's hit: the camera's jolt for the heaviest at the riders, and how far ahead (m) it is down to half (fightJolt). */
const FIGHT_JOLT = 0.45;
const FIGHT_JOLT_REACH = 45;
/** the dust a mech's foot throws up as it lands */
const FOOT_DUST = new THREE.Color(0x6d665c);
/** seconds over which the riders' headlights go out as they turn to light in hyperspace, and come back after (placeHeadlights) */
export const LAMP_EASE = 0.8;

export const CA = { start: 1, settle: 0.35, flicker: 0.3 };
/** metres ahead at which sightReport samples the road in the formation's lanes (Ed, 2026-12-15) */
export const SIGHT_AHEAD = [60, 75, 90, 105, 120, 135, 150];
/** riders nearer the camera than this (riding in past it, a pack falling back) are left out of the sight-line floor */
const SIGHT_NEAR = 2.5;
/**
 * Your riders lost at a split in hyperspace, made unmissable (Ed, 2026-12-14: "the riders that are going to be lost start
 * getting chromatic aberration once you're in the polygon tunnel, which increases rapidly once they get sliced off, making
 * them disintegrate"). Drawing only: what is lost, and when, is the rules' (headingFor, takeFork).
 * - `on`: 0 none of it, the lost riding off whole up the other branch as before (`?splitloss=0`).
 * - `warn`: the split at the divide, in riders' widths (as CA.start), from nothing where the count-in's first polygon
 *   stands (ARCH_POLY_SECONDS of riding before the arch, whether the polygons are drawn or not), building as its square.
 * - `peak`: the split as they are cut away, rising to this many riders' widths over `time` seconds as they come apart
 *   into motes of red, green and blue light.
 */
export const LOSS = { on: 1, warn: 0.6, peak: 3, time: 0.5 };
const LOSS_TINTS = [new THREE.Color(2.2, 0.25, 0.15), new THREE.Color(0.2, 2, 0.3), new THREE.Color(0.2, 0.35, 2.4)];
/**
 * how much of the formation's own speed a following bike matches outright: below 1, so it is still
 * a little behind when the line stops and eases in rather than running past its lane
 */
const STAGGER_CARRY = 0.8;

/** A bike changing into another in the same lane takes this long. */
const MORPH_TIME = 0.46;
/** going into hyperspace, how long a machine takes to stream away into light (seconds) */
const STREAM_TIME = 1.0;
/** how quickly the figures of light follow the lean the number asks for (seconds) */
const TILT_EASE = 0.6;
/** the most bikes of one prime built ahead of a change of era (a longer pack builds the rest at the change) */
const PREBUILD_MOST = 12;
/** the most bikes built ahead for the number one swipe up (each one held is a whole bike in the pool) */
const AHEAD_MOST = 4;
/** Bikes kept in the pool for each prime and era not being built ahead for, and how many primes and eras before the unused are forgotten. */
const POOL_EACH = 2;
const POOL_KEYS = 10;
/** in a change of era, how long each rider waits after the one before (seconds) */
const ERA_RIPPLE = 0.07;

/** Smashed things burst in sparks of their own colour, not their prime's. */
const WRECKAGE = new THREE.Color(1.0, 0.5, 0.14);

/** ?trick=backflip (and so on) forces every lone jumper's trick, for review. */
export const jumpReview: { trick?: TrickKind } = {};
/** how far above the road a bike turns about in a trick, per unit of the bike's scale, metres */
const TRICK_PIVOT = 0.75;
/** How far into the jump (0..1) its jacket number ticks up. */
const JUMP_TICK = 0.45;

/**
 * The leap after a wipeout: the new 2 comes from at least this far behind the wreck (metres), flies
 * this high at the top (metres), front wheel up this far at the start (radians, a wheelie), and comes
 * across from the wreck's line into its lane.
 */
const LEAP_FROM = 9;
/** the furthest back a leap takes off to be out of sight (metres) */
const UNSEEN_MAX = 160;
const LEAP_HEIGHT = 2.6;
const LEAP_WHEELIE = 0.55;
/**
 * Before the leap the new 2 is seen riding in (drawing only; the rules bring it in at the respawn):
 * for the last APPROACH_TIME seconds of the wait it rides up from behind in the wreck's line,
 * speeding up at APPROACH_ACCEL m/s², front wheel coming up over the last WHEELIE_RISE seconds, so
 * that it reaches the leap's start just as the leap begins, at the leap's own speed. (APPROACH_TIME is
 * shared with the sound: src/approach.ts.)
 */
const APPROACH_ACCEL = 12;
/** whether the ride-up before a leap is drawn (no: the take-off is never seen, Ed 2026-12-08) */
const RIDE_UP_SHOWN: boolean = false;
const WHEELIE_RISE = 0.5;
/** how far behind its middle a bike pivots up onto its back wheel, metres */
const WHEELIE_PIVOT = 0.75;
/**
 * The side shot of a wipeout and the new 2's leap: how far from the action the camera stands (wide
 * screens, tall screens), how high, how high it looks, and its angle of view (degrees), by screen shape.
 */
const SIDE_RANGE: [number, number] = [11, 14];
const SIDE_HEIGHT = 2.3;
const SIDE_LOOK_Y = 1.0;
const SIDE_FOV: [number, number] = [50, 64];
/** room left beyond the road's edge for the side camera (the pavement), metres */
const SIDE_KERB = 2.5;

/** One bike of the formation as drawn. */
interface Slot {
  /** the prime whose machine this lane rides (a jumped bike keeps the machine it had) */
  prime: number;
  /** the number it carries, and whether it got it from a jump ramp (until the next swipe) */
  number: number;
  /** how far the pack's riders were drawn left and right of the slot this frame, metres, as seen from the camera (ridePack; the camera's fit) */
  reachL?: number;
  reachR?: number;
  jumped: boolean;
  /** the number on its riders' jackets now: ticks up part way through a jump */
  shown: number;
  /** seconds since it left a jump ramp, or -1 on the ground; and how high it is flying now (metres) */
  jumpT: number;
  air: number;
  /** the height its root rides at over the poles' skirts (hyperspace), which each rider of its pack corrects for its own place */
  ride?: number;
  /**
   * A pack over a jump ramp (Ed, 2026-12-07): seconds since its front left the lip, until its last rider
   * has landed (-1 or unset: not jumping as a pack). Each rider then takes the ramp in its own turn (packJump).
   */
  packT?: number;
  /**
   * The convoy (src/render/convoy.ts): the path the lane's front has taken, so each rider behind follows
   * it rather than swinging with the lane as a rigid line; whether it was recorded this frame (a bike
   * leaving the formation is not), and the lean recorded now (each rider's own lean is the difference).
   */
  trail?: PathTrail;
  convoy?: boolean;
  rollNow?: number;
  /** its nose's turn along its drawn path in a lane change (radians, as `rotation.y`; src/render/laneMass.ts) */
  yaw?: number;
  /** how far it has fallen behind its place in a fast lane change (metres; src/render/laneMass.ts) */
  drop?: number;
  /** a lone jumper's trick (null: a plain jump), where it is now, and seconds since touching down (-1: not landing) */
  trick?: Trick | null;
  trickNow?: TrickFrame;
  touchT?: number;
  power: number;
  /** the pack's front bike (lights and trail are taken from it) */
  bike: Bike;
  /** every bike in this lane: one for each time the prime divides the score */
  pack: Rider[];
  root: THREE.Group;
  label: THREE.Sprite;
  under: THREE.Mesh;
  color: THREE.Color;
  /** leftover sideways offset, eased away, so bikes slide into new places */
  settle: number;
  /** 0..1 while a newly arrived bike rides up from behind into its place */
  pop: number;
  x: number;
  /** this bike's own rhythm for wandering within its lane */
  phase: number;
  /** the sideways wander drawn last frame, in metres, and how freely it wanders now (0..1) */
  drift: number;
  calm: number;
  /** how far its riders, on average, trail the formation's line in a lane change (metres) */
  lag: number;
  /** how far it leans into its own sideways movement */
  lean: number;
  /** its mass in a lane change (src/render/laneMass.ts), and the overshoot that puts on it now (metres) */
  body?: LaneBody;
  mass?: number;
  /** the lane peel: how tightened it is now near danger (0..1), and how far back it has swung (0..1) */
  tight?: number;
  arc?: number;
  /** off a broken deck: how high it was above the road last frame, and seconds since it landed (-1: not landing) */
  above?: number;
  landT?: number;
  /** how far it is drawn above (or below) the lead bike's height, metres: off a broken deck the lanes fall in turn */
  fallY?: number;
  /** the new 2 after a wipeout: seconds into its leap over the wreck (-1: not leaping), where it starts across (metres), and how far behind */
  leapT?: number;
  leapX?: number;
  leapFrom?: number;
}

/** One bike of a lane's pack. */
interface Rider {
  bike: Bike;
  /** how far into a trick's pose the rider is now (0..1): superman, no-hander, heel clicker */
  fly?: number;
  hands?: number;
  heels?: number;
  /** where it rides within the lane: across, and back from the front */
  ox: number;
  oz: number;
  /** 0..1 while it rides up from behind to join */
  pop: number;
  /** -1 while it belongs to the pack; 0..1 while it drops back out of it */
  leave: number;
  /** the bike this one is changing from, on the spot, and how far through (0..1) */
  old: Bike | null;
  morph: number;
  /** how long its change of machine takes (seconds), and whether the old one streams away (into hyperspace) */
  morphTime?: number;
  stream?: boolean;
  /**
   * seconds until this rider's turn to change era (restyle): its new machine is built only then, so a change of era
   * builds the formation's machines a few a frame along the ripple, not all in one frame (Ed's frame drops on the
   * last jumps, 2026-12-10: a pack of 16 crossing an era built 16 bikes in one frame, about 0.3 s here)
   */
  eraWait?: number;
  trail: Trail;
  /** each rider drifts about its place to its own rhythm */
  phase: number;
  /** how the rider is sitting now, what they are moving towards, and when they next shift */
  pose: RiderPose;
  want: RiderPose;
  shiftIn: number;
  /** which head this rider has; it stays theirs whatever they ride */
  head: number;
  /**
   * In a lane change: how far the rider trails the formation's line (metres), their own sideways
   * speed (metres per second), how long they still wait before setting off, and the lean of their
   * own move, apart from the pack's
   */
  lag: number;
  lagSpeed: number;
  hold: number;
  lean: number;
  /** how far apart from the pack's middle that put them last frame (metres) */
  apart: number;
  /**
   * Their own sweep (src/render/riderVariety.ts): the line this rider chases in a lane change, in lanes, with
   * their own swing size and timing, and how far it was from the rules' line last frame (metres). Unset with
   * `look.riderVariety` at 0, when every rider chases the formation's one sweep.
   */
  sweep?: Sweep;
  sweepGap?: number;
  /** their fall back along the road in a lane change (the flock, src/render/flock.ts) */
  flock?: FlockDrop;
  /** how far keeping the pack apart moved them last frame, across and along (the flock: `keepApartFrom`) */
  sepX?: number;
  sepZ?: number;
  /** what is on the back of their jacket now ("6*" for a jumped bike's number) */
  jacket: string;
  /** their body following the bike's roll a beat late (src/render/laneMass.ts) */
  sway?: RiderBody;
  /** over a jump ramp in a pack: where this rider is in its own jump, and its height above the pack's root (metres) */
  hop?: PackJumpPoint;
  airY?: number;
  /** how much higher than its pack's root this rider rides over the poles' skirts where it is (hyperspace; may be below 0) */
  rideY?: number;
}

const REST: RiderPose = { lean: 0, sway: 0, twist: 0, head: 0, tilt: 0, nod: 0, fist: 0, pipe: 0 };
/** the pose handed to a bike, with the rider's lag added (reused, so nothing is allocated per frame) */
const LAGGED: RiderPose = { ...REST };
/** scratch for a rider's loose offset (src/render/packLoose.ts) */
const LOOSE_OFF = { x: 0, z: 0 };
/** scratch for `unroll` */
const UNROLLED = { x: 0, y: 0 };


/** scratch: the loose pack settings at `look.flock` (src/render/flock.ts), and a rider's flock traits */
const FLOCK_LOOSE = { ...LOOSE };
const FLOCK_TRAITS = { size: 1, timing: 1 };
const FLOCK_LONG = { size: 1, slow: 1, max: 0, past: 0 };
const SPARK = new THREE.Color(2.2, 1.5, 0.6);

/**
 * What a rider does next, and for how long (seconds). Nearly always a small
 * shift in the saddle; now and then something with more character.
 */
function nextPose(pipeAllowed = true): { pose: RiderPose; hold: number } {
  const r = () => Math.random() * 2 - 1;
  let roll = look.forcePose === 'pipe' ? 0.99 : look.forcePose === 'fist' ? 0.97 : Math.random();
  // Only the back rider of a pack, and only one rider at a time, trails the pipe (Ed, 2026-12-09): anyone else
  // who would have taken it shifts in the saddle instead.
  if (roll >= 0.98 && !pipeAllowed) roll = Math.random() * 0.8;
  const small: RiderPose = {
    lean: r() * 0.06, sway: r() * 0.05, twist: r() * 0.07, head: r() * 0.22, tilt: r() * 0.06, nod: r() * 0.08, fist: 0, pipe: 0,
  };
  if (roll < 0.8) return { pose: small, hold: 1.2 + Math.random() * 2.8 };
  // A long look to one side, or back over the shoulder.
  if (roll < 0.88) return { pose: { ...small, head: (r() > 0 ? 1 : -1) * (0.7 + Math.random() * 0.5), twist: r() * 0.15 }, hold: 0.9 + Math.random() * 1.2 };
  // Tucked right down over the tank.
  if (roll < 0.92) return { pose: { ...small, lean: -0.24, nod: 0.18 }, hold: 2 + Math.random() * 2.5 };
  // Sitting up, stretching.
  if (roll < 0.955) return { pose: { ...small, lean: 0.26, nod: -0.12 }, hold: 1.5 + Math.random() * 2 };
  // A fist in the air.
  if (roll < 0.98) return { pose: { ...small, lean: 0.16, fist: 1 }, hold: 1 + Math.random() * 0.8 };
  // Trailing a steel pipe along the road in a shower of sparks.
  return { pose: { ...REST, lean: 0.08, sway: 0.1, head: 0.35, pipe: 1 }, hold: 4 + Math.random() * 4 };
}

/** The layers the warm-up's draw sees its copies on (View.drawOnce): the camera's, and the reflection's. */
const WARM_SEEN = 30;
const WARM_REFLECTED = 31;
/** How long a frame of the warm-up's draw may take once Play is waiting for it (View.hurryWarmUp; at least one copy). */
const WARM_HURRY_MS = 200;
/** How many meshes the warm-up draws a frame behind the loading screen (View.drawOnce). */
const WARM_DRAW_BATCH = 8;
/** How many it draws a frame before the first frame (View.drawAhead): few, so each frame's first draws hold the graphics process briefly. */
const AHEAD_DRAW_BATCH = 2;

/** A material's graphics state: blending, depth, culling, colour writes, stencil and polygon offset. */
function materialState(m: THREE.Material): string {
  return [
    m.blending, m.blendSrc, m.blendDst, m.blendEquation, m.blendSrcAlpha, m.blendDstAlpha, m.blendEquationAlpha, m.premultipliedAlpha ? 1 : 0,
    m.transparent ? 1 : 0, m.depthTest ? 1 : 0, m.depthWrite ? 1 : 0, m.depthFunc, m.side, m.colorWrite ? 1 : 0,
    m.stencilWrite ? 1 : 0, m.polygonOffset ? 1 : 0, m.alphaToCoverage ? 1 : 0,
  ].join(':');
}

/**
 * What decides which shader and graphics state a draw needs (the warm-up draw's copies, one per key): the kind of
 * object, its materials (each its own shader, blending and depth state), its shape's attributes (names, sizes,
 * types, normalised) and index, and whether it takes shadows.
 */
export function pipelineKey(o: THREE.Object3D, programOf: (m: THREE.Material) => string | undefined = () => undefined): string {
  const r = o as THREE.Mesh & { isInstancedMesh?: boolean; isSkinnedMesh?: boolean; isBatchedMesh?: boolean };
  const kind = r.isInstancedMesh ? 'inst' : r.isSkinnedMesh ? 'skin' : r.isBatchedMesh ? 'batch' : (o as THREE.Sprite).isSprite ? 'sprite' : (o as THREE.Points).isPoints ? 'points' : (o as THREE.LineSegments).isLineSegments ? 'segs' : (o as THREE.Line).isLine ? 'line' : 'mesh';
  // (a material by its compiled program where known, and the graphics state it draws with: many materials share both)
  const mats = (Array.isArray(r.material) ? r.material : [r.material]).map((m) => (m ? `${programOf(m) ?? m.uuid}:${materialState(m)}` : '-')).join(',');
  const g = r.geometry;
  let shape = '';
  if (g) {
    shape = Object.keys(g.attributes).sort().map((n) => {
      const a = g.attributes[n] as THREE.BufferAttribute;
      return `${n}:${a.itemSize}:${a.array?.constructor?.name ?? 'i'}:${a.normalized ? 1 : 0}`;
    }).join('|');
    shape += `|idx:${g.index ? g.index.array.constructor.name : '-'}|morph:${Object.keys(g.morphAttributes).length}|groups:${g.groups.length}`;
  }
  return `${kind}/${mats}/${shape}/${o.receiveShadow ? 1 : 0}`;
}

/**
 * Throwaway bikes for shader warm-up. These 17 samples cover the pipelineKeys of the original
 * 37 bodies plus heads 1–100 after shareUnder and compile. Pin the heads as well as the bodies:
 * the generator otherwise chooses helmets and face gear at random. Recheck for new materials.
 */
const WARM_BIKES: [number, Era, number][] = [
  [2, 'today', 1], [3, 'today', 2], [5, 'today', 3], [11, 'today', 4], [13, 'today', 5],
  [17, 'today', 6], [19, 'today', 7], [29, 'exo', 8], [1009, 'exo', 9], [29, 'hover', 10],
  [3, 'phase', 11], [29, 'phase', 12], [3, 'light', 13], [3, 'figure', 14], [7, 'today', 15],
  [3, 'today', 52], [3, 'today', 97],
];

/** Where a bike is kept in the pools: its prime (its size) and its era. */
export const bikeKey = (prime: number, era: Era): string => `${prime}/${era}`;

/**
 * The bike for a prime in an era is always the same: the prime is its seed and sets its size, the era (from
 * the whole number) how futuristic it is (Ed, 2026-12-08, question 496).
 */
export function bikeForPrime(prime: number, era: Era = 'today', share = false, headSeed?: number | null): Bike {
  // Built in the prime's colour in the page's first palette; Bike.recolour carries it onto the live one.
  // The game's riders share their shapes with every other bike of the same prime and era (geometryShare.ts).
  const base = livePrime(prime).baseColor;
  const bike = generateBike(prime, { tier: primeTier(prime), era, neonColor: base.getHex(), paint: base.getHex(), share, headSeed });
  bike.setJacket(String(prime), base);
  return bike;
}

/** `bikeForPrime` in steps (bike.ts, buildBikeSteps): for a bike that is not needed this frame. */
export function* bikeForPrimeSteps(prime: number, era: Era = 'today', share = false, headSeed?: number | null): Generator<void, Bike> {
  const base = livePrime(prime).baseColor;
  const bike = yield* generateBikeSteps(prime, { tier: primeTier(prime), era, neonColor: base.getHex(), paint: base.getHex(), share, headSeed });
  bike.setJacket(String(prime), base);
  return bike;
}

/** A bike in its prime's live colours. */
export function recolourBike(bike: Bike, prime: number): void {
  const lp = livePrime(prime);
  bike.recolour(lp.identity ? null : lp.remap);
}

/** the share of a lane change's lean a figure of light shows (Ed, 2026-12-09: "hardly lean at all") */
export const FIGURE_LEAN = 0.15;

/** What a smashed market stall throws: oranges, apples, limes, lemons (small and many), crates' wood (bigger). */
const MARKET_DEBRIS: [THREE.Color, number, number][] = [
  [new THREE.Color(0xe07a1a), 8, 0.09], [new THREE.Color(0xb8261c), 7, 0.09], [new THREE.Color(0x6aa82a), 6, 0.08],
  [new THREE.Color(0xe8c82a), 5, 0.08], [new THREE.Color(0x8a5a2a), 7, 0.22],
];
const MARKET_BULB = new THREE.Color(2.0, 1.2, 0.5);
/** a burn through (burnThrough): its sparks (in the rider's colour, half white-hot) and its molten drips */
const BURN_SPARK = new THREE.Color();
const WHITE_HOT = new THREE.Color(1.6, 1.6, 1.6);
const BURN_DRIP = new THREE.Color(1.8, 0.55, 0.08);

/** how fast laneShift eases out, per second (a moved corridor is all but settled in three seconds) */
const LANE_SHIFT_RATE = 1.5;
/** the furthest past a split the floor takes to come round under the half the bikes took (metres) */
const SPLIT_ROUND_MOST = 2000;

/** The lane edges the strip's floor and its colour lie across with arches: the corridor's (which the rules move round the road) and as many lanes either side as archMaxLanes needs. */
/** lanes the strip's floor reaches past its field along a rift's ridge (ridgeEdges) */
const RIDGE_MARGIN = 1.2;


function stripField(state: SimState, t: Tuning): [number, number] {
  const extra = Math.max(0, Math.ceil((t.archMaxLanes - (state.corridorRight - state.corridorLeft + 1)) / 2));
  return [state.corridorLeft - extra - 0.5, state.corridorRight + extra + 0.5];
}

/** a bike built ahead gets this long of a frame (ms) */
const AHEAD_SLICE = 3;
/** the rehearsal behind the loading screen is drawn this many pixels wide at most */
const REHEARSAL_WIDTH = 480;
/** the start test (question 682): frames drawn at each level before timing (new buffers, first draws), and frames timed */
const START_TEST = { settle: 1, timed: 2 };

export class View {
  readonly renderer: THREE.WebGLRenderer;
  /** the graphics memory held, estimated (src/render/gpuMemory.ts; the crash report) */
  readonly gpuMemory: GpuMemory;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(65, 1, 0.1, 900);
  private composer: EffectComposer;
  /** the bloom's blend over the frame is done by the pass that reads the frame (bloomFold.ts) */
  private bloomFolded = false;
  private bloom: UnrealBloomPass;
  private lens: ShaderPass;
  /** tone mapping and encoding for the screen: only while the lens is off (the lens does it itself) */
  private output = new OutputPass();
  private flare = new FlarePass();
  /** the distance in focus (metres), eased; and the near-miss focus pull under way */
  private focus = 8;
  private pull: { id: number; t: number; depth: number } | null = null;
  private mirrorCam = new THREE.PerspectiveCamera();
  private mirrorTarget = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType });
  /** the reflection's buffer is let go below quality 2, where nothing draws into it (renderMirror) */
  private mirrorFreed = false;
  private time = 0;
  /** camera drift after a wipeout */
  private swing = 0;
  private glowTex = makeGlowTexture();
  private world!: World;
  private obstacles: Obstacles;
  /** mechs beside the road, scenery (roadside.ts) */
  private roadside: Roadside;
  private ramps: Ramps;
  private walls: Walls;
  private runups: RunUps;
  /** in hyperspace, the ring rows that stand for jump ramps (rings.ts) */
  private rings: RingRows;
  /** a shape row's lanes marked on the ribbon (the puzzle field) */
  private rowLanes = new RowLanes();
  /** the breathers' aurora over the zeta range (rules 31; aurora.ts) */
  private readonly aurora = new Aurora();
  /** a gauntlet's forest and a rift's canyon (rules 31; forest.ts, canyon.ts) */
  private readonly forest = new Forest();
  /** a geode breather's cave (rules 31; geode.ts) */
  private readonly geode = new Geode();
  /** the road's deck where it rises off the floor, and its glow on the floor below (roadDeck.ts; Ed, 2026-12-16) */
  private readonly deck = new RoadDeck();
  private readonly deckEdge = new THREE.Color();
  private readonly deckBody = new THREE.Color();
  private readonly agate = [new THREE.Color(), new THREE.Color(), new THREE.Color()];
  private readonly canyon = new Canyon();
  private readonly sceneryColours = [new THREE.Color(), new THREE.Color(), new THREE.Color(), new THREE.Color()];
  private readonly strata = [new THREE.Color(), new THREE.Color(), new THREE.Color()];
  private readonly canyonHaze = new THREE.Color();
  private readonly canyonGlow = new THREE.Color();
  private sceneryPalette: unknown = null;
  /** the music's beat position (beats; below 0 none), set each frame by main.ts for the aurora's pulse */
  beat = -1;
  private bursts: Bursts;
  /** spare bike models, by prime */
  private bikePool = new Map<string, Bike[]>();
  /** bikes built ahead (prebuildEra) not yet ridden: no rider body goes onto them in the pool (gameBodies) */
  private readonly builtAhead = new WeakSet<Bike>();
  /**
   * the era the formation is drawn in: the number's (`numberEra`, with a little hysteresis: bikeLadder.ts
   * nextEra), or in hyperspace `figure`, the riders as figures of light (lightFigure.ts)
   */
  era: Era = 'today';
  numberEra: Era = 'today';
  /** the share of a lane change's roll drawn: 1 on machines, FIGURE_LEAN for figures of light (eased) */
  private leanScale = 1;
  /** how far the figures of light lean forward now (radians, eased towards figureTilt of the number) */
  private tilt = 0;
  /** how far the figures have turned into streams of glittering light (eased towards figureGlitter) */
  private glitter = 0;
  /** the era the number is about to bring (its bikes are built ahead, into the pool), and the time spent on that this frame (ms) */
  /** bikes are being built ahead (prebuildEra): for a coming era, or for refactoring a jumped formation */
  private prebuilding = false;
  private prebuildSpent = 0;
  /** the bike being built ahead, a slice a frame (prebuildEra) */
  private aheadJob: { key: string; prime: number; ahead: boolean; run: Generator<void, Bike> } | null = null;
  /** the bikes wanted ready for it (worked out once per number) */
  private prebuildWant: { prime: number; era: Era; n: number; ahead?: boolean }[] = [];
  private prebuildKey = '';
  /** the sculpted bodies of the nearest riders (src/render/gameBodies.ts) */
  readonly gameBodies = new GameBodies();
  private bodyCandidates: BodyCandidate[] = [];
  private bodyProbe = new THREE.Vector3();
  private primeOfBike = new WeakMap<Bike, number>();
  /** primes that took a hit since the formation was last matched up */
  private hitPrimes = new Set<number>();
  /** how far back the longest pack reaches, eased (the camera gives it room) */
  private packDepth = 0;
  /** how far the biggest machine in the formation is past a titan's size, eased (the camera backs off for it) */
  private camSize = 0;
  private slots: Slot[] = [];
  /** the light smear behind your riders of light as they cross lanes in hyperspace (lightSmear.ts) */
  readonly smear = new LightSmear();
  private smearRiders: { bike: Bike; color: THREE.Color }[] = [];
  /** seconds since your number last changed in hyperspace (the riders' chromatic aberration), and the number then */
  private caAge = Infinity;
  /** how strong this split is, a share of look.ca's: 1 for a reform, look.hopSplit for a hop across lanes */
  private caK = 1;
  /** the riders of light set off for another lane this frame, and the lane the front one was last making for (laneNext) */
  private hopped = false;
  private hopNext: number | null = null;
  private caScore = -1;
  private caBox = new THREE.Box3();
  private caCorner = new THREE.Vector3();

  /**
   * Your riders reforming in hyperspace (Ed, 2026-12-12): when the number changes (a swipe, a jump or arch, a hit) while
   * they are figures of light, their image splits into red, green and blue for a moment (CA, CA_GLSL), in their box on
   * the screen only. Drawing only.
   */
  private reformSplit(state: SimState, dt: number): void {
    if (state.score !== this.caScore) {
      if (this.era === 'figure' && this.caScore >= 0) {
        this.caAge = 0;
        this.caK = 1;
      }
      this.caScore = state.score;
    } else this.caAge += dt;
    // (and a lighter one on each lane crossed, unless a reform's own is still plain: Ed, 2026-12-13)
    if (this.hopped && look.hopSplit > 0 && (this.caK <= look.hopSplit || this.caAge > CA.settle * 0.5)) {
      this.caAge = 0;
      this.caK = look.hopSplit;
    }
    this.hopped = false;
    const t = this.caAge / CA.settle;
    const outputs = [this.lens.uniforms, this.output.uniforms] as { uCA: { value: number }; uCARect: { value: THREE.Vector4 } }[];
    if (t >= 1 || look.ca <= 0 || this.era !== 'figure' || !this.slots.length) {
      for (const u of outputs) u.uCA.value = 0;
      return;
    }
    // The riders' box on the screen, from each rider's own bounds.
    let widths = 0;
    let riders = 0;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    const box = this.caBox;
    const c = this.caCorner;
    for (const slot of this.slots) {
      for (const r of slot.pack) {
        if (!r.bike.group.visible) continue;
        box.setFromObject(r.bike.group);
        if (box.isEmpty()) continue;
        // As tall and wide as the rider will stand once gathered (it gathers out of light from the feet up).
        const g = r.bike.group;
        const k = g.getWorldScale(c).y / Math.max(1e-6, g.scale.y);
        const tall = r.bike.height * k;
        const half = Math.max((box.max.x - box.min.x) / 2, tall * 0.2);
        const mid = (box.min.x + box.max.x) / 2;
        box.max.y = Math.max(box.max.y, box.min.y + tall);
        box.min.x = Math.min(box.min.x, mid - half);
        box.max.x = Math.max(box.max.x, mid + half);
        let rx0 = Infinity, rx1 = -Infinity;
        for (let k = 0; k < 8; k++) {
          c.set(k & 1 ? box.max.x : box.min.x, k & 2 ? box.max.y : box.min.y, k & 4 ? box.max.z : box.min.z).project(this.camera);
          if (c.z > 1) continue;
          x0 = Math.min(x0, c.x); x1 = Math.max(x1, c.x); y0 = Math.min(y0, c.y); y1 = Math.max(y1, c.y);
          rx0 = Math.min(rx0, c.x); rx1 = Math.max(rx1, c.x);
        }
        // its width on the screen (a share of the frame's), for the split's size
        if (rx1 > rx0) {
          widths += (rx1 - rx0) / 2;
          riders++;
        }
      }
    }
    if (!(x1 > x0)) {
      for (const u of outputs) u.uCA.value = 0;
      return;
    }
    const ease = (1 - t) * (1 - t);
    const beat = Math.floor(this.caAge * 30) % 3 === 1 ? 1 - CA.flicker : 1;
    // About a rider's width (the riders' average on the screen) at the start (Ed, 2026-12-12: "make it clearly visible - the
    // aberration should be around the width of a rider").
    const amount = look.ca * this.caK * CA.start * (riders ? widths / riders : 0.03) * ease * beat;
    for (const u of outputs) {
      u.uCA.value = amount;
      u.uCARect.value.set(x0 * 0.5 + 0.5, y0 * 0.5 + 0.5, x1 * 0.5 + 0.5, y1 * 0.5 + 0.5);
    }
  }
  /**
   * A rider of light cut away at a split comes apart (LOSS; Ed, 2026-12-14): over LOSS.time seconds the figure thins
   * away (its gathering run backwards) while motes of red, green and blue light and of its own colour tear off it, carried
   * on up the lost branch as they fade; its split on the screen rises meanwhile (lossSplit). True once it is gone.
   */
  private disintegrate(g: { slot: Slot; d: number; v: number; cut?: number; motes?: number }, away: number, y: number, dt: number): boolean {
    const t = (g.cut = (g.cut ?? 0) + dt);
    const k = Math.min(1, t / Math.max(0.05, LOSS.time));
    const slot = g.slot;
    slot.under.visible = k < 0.5;
    for (const r of slot.pack) r.bike.setAssembly(Math.max(0, 1 - k * k));
    // the motes: a burst as it is cut, then more torn off it as it goes (every 0.08 s)
    const due = Math.floor(t / 0.08) + 1;
    const col = livePrime(slot.number).color;
    while ((g.motes ?? 0) < due && k < 1) {
      const first = !g.motes;
      g.motes = (g.motes ?? 0) + 1;
      for (const r of slot.pack) {
        const x = slot.x + away + r.ox;
        const h = (r.bike.height || 1.8) * (0.3 + 0.6 * Math.random());
        const at = g.d - r.oz;
        for (const tint of LOSS_TINTS) this.bursts.debris(x, y + h, at, tint, first ? 14 : 4, g.v * 1.02, 0.05, true);
        this.bursts.debris(x, y + h, at, col, first ? 16 : 4, g.v * 1.02, 0.06, true);
      }
    }
    return k >= 1;
  }

  /** the screen box and the rider width lossSplit found (scratch) */
  private lossBox = new THREE.Vector4();

  /**
   * The split over your riders about to be lost at a split, and torn apart as they are (LOSS; lens.ts CA_GLSL, its
   * second box). Warning: from where the count-in's first polygon stands before the split's arch, each rider that would
   * be lost if the split came now, read as the rules read it (headingFor: the lanes the bikes are steering for and the
   * larger number), so a rider crossing to the safe side, or the formation changing which side wins, settles at once.
   */
  private lossSplit(state: SimState): void {
    const outputs = [this.lens.uniforms, this.output.uniforms] as { uCA2: { value: number }; uCA2Rect: { value: THREE.Vector4 } }[];
    let amount = 0;
    const riders: Rider[] = [];
    if (LOSS.on > 0 && this.era === 'figure') {
      const f = state.fork;
      if (f && f.free && state.alive) {
        const divide = f.d;
        const from = divide - this.t.archBefore - Math.max(1, state.speed) * ARCH_POLY_SECONDS;
        const w = Math.max(0, Math.min(1, (state.dist - from) / Math.max(1, divide - from)));
        if (w > 0) {
          const heading = headingFor(state);
          state.factors.forEach((fa, i) => {
            const lane = state.lead + state.facing * i;
            const right = lane > f.boundary;
            if ((heading === 'right') === right) return;
            const slot = this.slots.find((sl) => sl.number === fa.p);
            if (slot) for (const r of slot.pack) if (r.leave < 0) riders.push(r);
          });
          if (riders.length) amount = LOSS.warn * w * w * (0.85 + 0.15 * Math.sin(state.dist * 0.9));
        }
      }
      for (const g of this.departing) {
        if (g.cut === undefined) continue;
        const k = Math.min(1, g.cut / Math.max(0.05, LOSS.time));
        amount = Math.max(amount, LOSS.warn + (LOSS.peak - LOSS.warn) * Math.sqrt(k)) * (Math.floor(g.cut * 30) % 3 === 1 ? 0.75 : 1);
        for (const r of g.slot.pack) riders.push(r);
      }
    }
    const width = amount > 0 ? this.screenBox(riders, this.lossBox) : 0;
    for (const u of outputs) {
      u.uCA2.value = width > 0 ? amount * CA.start * width : 0;
      if (width > 0) u.uCA2Rect.value.copy(this.lossBox);
    }
  }

  /** The riders' box on the screen (0 to 1 each way) into `out`, as reformSplit finds it; their average width on the screen, 0 if none shows. */
  private screenBox(riders: readonly Rider[], out: THREE.Vector4): number {
    let widths = 0;
    let n = 0;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    const box = this.caBox;
    const c = this.caCorner;
    for (const r of riders) {
      const g = r.bike.group;
      if (!g.visible) continue;
      g.updateWorldMatrix(true, false);
      box.setFromObject(g);
      if (box.isEmpty()) continue;
      // (as tall as the rider stands whole, so the box does not shrink with it as it comes apart)
      const k = g.getWorldScale(c).y / Math.max(1e-6, g.scale.y);
      const tall = r.bike.height * k;
      const half = Math.max((box.max.x - box.min.x) / 2, tall * 0.2);
      const mid = (box.min.x + box.max.x) / 2;
      box.max.y = Math.max(box.max.y, box.min.y + tall);
      box.min.x = Math.min(box.min.x, mid - half);
      box.max.x = Math.max(box.max.x, mid + half);
      let rx0 = Infinity, rx1 = -Infinity;
      for (let j = 0; j < 8; j++) {
        c.set(j & 1 ? box.max.x : box.min.x, j & 2 ? box.max.y : box.min.y, j & 4 ? box.max.z : box.min.z).project(this.camera);
        if (c.z > 1) continue;
        x0 = Math.min(x0, c.x); x1 = Math.max(x1, c.x); y0 = Math.min(y0, c.y); y1 = Math.max(y1, c.y);
        rx0 = Math.min(rx0, c.x); rx1 = Math.max(rx1, c.x);
      }
      if (rx1 > rx0) {
        widths += (rx1 - rx0) / 2;
        n++;
      }
    }
    if (!(x1 > x0) || !n) return 0;
    out.set(x0 * 0.5 + 0.5, y0 * 0.5 + 0.5, x1 * 0.5 + 0.5, y1 * 0.5 + 0.5);
    return widths / n;
  }
  private spareRoots: { root: THREE.Group; label: THREE.Sprite; under: THREE.Mesh }[] = [];
  private spareTrails: Trail[] = [];
  private formationKey = '';
  /** bikes that have left the formation and are dropping back out of sight */
  private leavers: { slot: Slot; t: number }[] = [];
  /** primes whose bikes were destroyed since the formation was last matched up */
  private lostPrimes = new Set<number>();
  /**
   * Bikes left on the other side of a fork's divide (Ed, 2026-12-08, question 523: "they should drive off, not crash"),
   * by prime, with the branch not taken: when their lane goes, they ride on up that branch, out of sight with it.
   */
  private forkLost = new Map<number, AuxRoad>();
  private departing: { slot: Slot; d: number; v: number; branch: AuxRoad | null; cut?: number; motes?: number }[] = [];
  /** riders fallen into a rift this step (rules 31): they sink into it, coming apart, where they were */
  private riftLost = new Set<number>();
  private wrecks = new Wrecks();
  private sideRoads: readonly AuxRoad[] = [];
  /** the state being drawn this frame, for where its obstacles stand (placeObstacle) */
  private branchState: Pick<SimState, 'offRoad' | 'fork'> = { offRoad: [], fork: null };
  /** how high above the ground the bikes are, and the road's height elsewhere relative to that */
  private elevation = 0;
  private lift: (d: number) => number = () => 0;
  /** how far the camera has risen over a pole's skirt (hyperspace), eased */
  private camSkirt = 0;
  /** the drawn surface the sparks and debris land on (sparkFloor.ts), relative to the bikes */
  private floor: Floor = (_x, d) => this.lift(d);
  /** how steeply the road is climbing under the bikes (rise over run) */
  private slope = 0;
  /** the slope the camera follows: eased through a fall off a broken deck, otherwise the slope itself */
  private camSlope = 0;
  /** broken decks: which roads coming down a level end in one, the ones in play, and their drawing */
  private dropPlanner = new DropPlanner();
  private riverPlanner = new RiverPlanner();
  private crossings: readonly Crossing[] = NO_CROSSINGS;
  /** the critical strip, drawn (hyperspace.ts) */
  readonly hyperspace = new Hyperspace();
  private voidMarked = 0;
  private readonly spaceTint = new THREE.Color();
  private readonly noPoles = (o: Obstacle) => o.kind !== 'pole';
  private drops: Drops = NO_DROPS;
  private brokenDecks: BrokenDecks;
  /** the zeta range in the sky; made last, so everything else is made exactly as before it */
  readonly zeta: ZetaRange;
  /** the sky behind the range; made after it, so everything else is made exactly as before it */
  readonly sky: SkyDome;
  /** a lightning flash lit the haze last frame (so it is put back exactly once it has gone) */
  private flashLit = false;
  private flashTint = new THREE.Color(0.55, 0.6, 0.85);
  /** metres the lead bike has fallen off the broken deck it is going over (0 = none), for the camera director */
  private fallen = 0;
  /** the height of the road under the lead bike relative to it (below it in a fall), for the reflection */
  private mirrorY = 0;
  /** the glowing "×" between neighbouring riders, and the scratch they are worked out in (no allocation per frame) */
  private times = new TimesSigns();
  private timesRiders: TimesRider[] = Array.from({ length: MAX_TIMES + 1 }, () => ({ x: 0, y: 0, z: 0, w: 0, lane: 0 }));
  private timesSorted: TimesRider[] = [];
  private timesOut: TimesPlace[] = Array.from({ length: MAX_TIMES }, () => ({ x: 0, y: 0, z: 0, w: 0 }));
  /**
   * The tutorial's equation (Ed, 2026-12-08, question 518): an "=" in the times signs' style where the next
   * "×" would float to the left of the formation, so the dial (moved beside it by src/hud.ts) reads
   * [number] = 5 × 3 × 2. `equalsAnchor` is where it stands on screen (CSS pixels), how big it is drawn
   * (pixels across) and how far it has faded in (0..1, eased; the dial's move follows it).
   */
  private equals = new TimesSigns('equals');
  private equalsPlace: TimesPlace[] = [{ x: 0, y: 0, z: 0, w: 0 }];
  private equationOn = false;
  private equationK = 0;
  private equationLast = -1;
  private equationAt = new THREE.Vector3();
  readonly equalsAnchor = { x: 0, y: 0, size: 0, w: 0 };
  /**
   * How far from the screen's left edge the "=" must stand for the dial to fit beside it (CSS pixels; set
   * by src/hud.ts each frame), and how far the camera has moved to give it that room (metres): on a narrow
   * screen the equation stays on one line (Ed, 2026-12-08: "If the equation can't fit on a narrow screen in
   * one line, the camera can move back"). It slides left first, up to two lanes, which carries the formation
   * right on screen without shrinking it; only past that does it pull back, up to 12 m (back alone shrinks
   * everything towards the vanishing point and gains little room beside a formation in the far left lanes).
   */
  equationRoom = 0;
  private equationShift = 0;
  /** how far the camera can slide left and still keep the whole formation in frame (metres; set by the camera each frame) */
  private equationShiftRoom = 0;
  private equationPull = 0;
  /** scratch for the convoy's look-ups */
  private trailPoint: TrailPoint = { x: 0, yaw: 0, roll: 0 };
  /** the sky light and ground bounce, in the palette's colours */
  private hemi = new THREE.HemisphereLight(0x5a58b8, 0x1a0e18, 1.5);
  /** the live colours the bikes were last painted in (see liveColorVersion) */
  private painted = -1;
  private roadCentre = 0;
  /** the crystal trees in hyperspace (?crystals) */
  grove: Grove | null = null;
  /**
   * Lanes everything drawn by lane still stands off its place in the corridor, after the rules moved the corridor to lie
   * round the road (sim.ts rebaseCorridor, a split taken in hyperspace with arches): nothing jumps when the corridor
   * moves, and this eases to nothing (LANE_SHIFT_RATE), sliding the floor and the unseen city across under the road.
   */
  private laneShift = 0;
  /** the front bike of each lane lights the road ahead of itself (headlights.ts) */
  private headlights = new Headlights();
  private lampColor = new THREE.Color();
  private tailGlow = new THREE.PointLight(0xff1a2e, 3, 7, 1.6);
  private shake = 0;
  /** a heavy footfall's jolt: how hard (0 to 1) and how long ago (s); mostly vertical, a quarter of a second (`footfalls`) */
  private jolt = 0;
  private joltT = 1;
  /** each footfall of a mech in its gait, as it lands (for the sound: obstacles.ts `Footfall`) */
  onFootfall: ((f: Footfall) => void) | null = null;
  private fovKick = 0;
  private crashTime = -1;
  /** a new 2 has ridden in after a wipeout: its slot, when made, leaps over the wreck */
  private leapPending = false;
  /**
   * No bikes on the road (the title card, until Play or Tutorial; Ed, 2026-12-08): the formation is drawn as
   * empty. Drawing only; the rules' bikes ride on. Set it false and the first bike leaps in, as after a wipeout.
   */
  bikesHidden = false;
  private wasHidden = false;
  /**
   * The ending (src/ending.ts): a veil in the void's own colour over the whole scene (drawn last, writing no depth),
   * as opaque as the ending's fade, with the vortex drawn over it; so the ribbon, poles, rings and riders fade out
   * entirely and the vortex alone is left, brightening (Hyperspace.endGlow). In the city, where there is no vortex, the
   * scene fades to the night's colour. Hidden when not fading.
   */
  private veil = new THREE.Mesh(
    new THREE.PlaneGeometry(2, 2),
    new THREE.ShaderMaterial({
      vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: 'uniform vec3 uColor; uniform float uAlpha; void main() { gl_FragColor = vec4(uColor, uAlpha); }',
      uniforms: { uColor: { value: new THREE.Color() }, uAlpha: { value: 0 } },
      transparent: true,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    }),
  );
  /** the first bike's leap onto the road as play begins: when it lands (sparks, a jolt, onEntry('land')) */
  private entryLeap = false;
  /** the first bike leaps onto the road as play begins ('off') and lands ('land'), for the sound */
  onEntry: ((phase: 'off' | 'land') => void) | null = null;
  /** the lead bike's dip as it lands a jump (metres, negative), which the camera follows a little */
  private landDip = 0;
  /** over an open drawbridge's gap last frame (the bikes leap it: drawbridge.ts) */
  private bridgeAir = false;
  /** called as the bikes leave an open drawbridge's near leaf ('off') and come down on the far one ('land'), for the sound */
  onBridgeLeap: ((phase: 'off' | 'land') => void) | null = null;
  /** a fight near the riders (duels.ts): a shot, a blow on armour or a blow blocked, as loud as \`level\` (0 to 0.3) */
  onDuel: ((kind: DuelSound, level: number) => void) | null = null;
  /** every step of the fights (render/duels.ts FightEvent), for their sounds (main.ts: audio.fight) */
  onFight: ((e: FightEvent) => void) | null = null;
  private pivotScratch = { x: 0, y: 0, z: 0 };
  /** from a wipeout until the new 2 has landed: the base rig's swing holds, and the side shot plays */
  private wipeShot = false;
  /** metres the sight-line floor lifts the camera, eased (sightFloorLift) */
  private sightLift = 0;
  /** each model's true top over its group's origin, a share of its nominal height (measured once from its vertices) */
  private readonly modelTop = new WeakMap<Bike, number>();
  /** seconds since the new 2 landed (the base rig's swing easing back), or -1; and the swing it eases from */
  private swingBackT = -1;
  private swingFrom = 0;
  /** the new 2 riding in before its leap (drawing only), or null */
  private incoming: { bike: Bike; root: THREE.Group; z: number; x: number } | null = null;
  /** the side shot: which side of the road the camera is on (+1 right, -1 left), and what it looks at */
  private sideSign = 1;
  private sideAim = new THREE.Vector3();
  private sideAimSet = false;
  private sideTarget = new THREE.Vector3();
  /** how far into the side shot the camera is, 0..1 (for the focus) */
  private sideW = 0;
  private lastLeadX = 0;
  /** the drawn lane width lastLeadX and sweepGap were taken at (ribbonWidth.ts) */
  private lastLane = 0;
  /** the formation is between lanes */
  private changing = false;
  /** the sweep (src/render/laneMass.ts): the line the bikes chase in a lane change, in lanes, and its speed */
  private sweep: Sweep = { x: 0, v: 0 };
  private sweepLane = 0;
  private sweepGap = 0;
  /** calm lane changes (src/render/calmLane.ts): how calm the formation's move is now (0..1), and scratch */
  private calm = 0;
  private sweepLim = { v: 0, accel: 0, brake: 0, gap: 0 };
  private sweepQuick = { v: 0, accel: 0, brake: 0, gap: SWEEP_GAP };
  private calmB = { pull: 1, stretch: 1, overshoot: 1, flick: 1, leanOmega: MASS.lean.omega, leanZeta: MASS.lean.zeta };
  /** scratch for the organic peel's plan, reused every lane change */
  /** scratch for a pack's drawn places, and those of its riders still in it (loose packs, src/render/packLoose.ts) */
  private packX = new Float64Array(64);
  private packZ = new Float64Array(64);
  /** scratch: each pack rider's place behind its front, metres (the ripple) */
  private packPlaceZ = new Float64Array(64);
  private liveX = new Float64Array(64);
  private liveZ = new Float64Array(64);
  private liveSX = new Float64Array(64);
  /** how far behind the front a rider may be drawn by the flock's fall back, metres (the camera's distance, less a margin) */
  private flockBack = 20;
  private liveSZ = new Float64Array(64);
  private peelPlan = { riders: [] as Rider[], x: new Float64Array(64), z: new Float64Array(64), id: new Float64Array(64), start: new Float64Array(64), lane: new Float64Array(64), at: new Float64Array(64) };
  /** scratch for one rider's traits (src/render/riderVariety.ts) */
  private traits: RiderTraits = { swing: 1, omega: 1, lean: 1, drop: 1 };
  /** seconds left of a forced shove (the road narrowing), during which the peel stays tight */
  private shoved = 0;
  private lean = 0;
  /** the puzzle field's circles' blue (puzzleColours.ts), for the bikes' flash through a filled one */
  private readonly puzzleBlue = new THREE.Color(PUZZLE_BLUE);
  /** the clock the bikes wander to; runs at `look.driftSpeed` */
  private driftTime = 0;
  /** the camera's sideways position, and the middle of the road it eases towards */
  private camX = 0;
  private camRoad = 0;
  /** the middle of the formation, eased, that the camera follows by `cinematic.follow` */
  private camFollow = 0;
  /** the formation's sideways speed, smoothed twice (m/s), and the camera's eased turn (metres at the look point) */
  /** how far the camera has backed off to keep a wide formation in frame (wider lanes), metres */
  private camFit = 0;
  private camSwayA = 0;
  private camSwayB = 0;
  private camTurn = 0;
  private camPos = new THREE.Vector3();
  private camAim = new THREE.Vector3();
  /** moves the camera with the situation and reacts to events (src/render/director.ts) */
  readonly director = new CameraDirector();
  private letterbox = document.getElementById('letterbox');
  /** river crossings planned at the last frame (for the perf overlay's notes) */
  private perfRivers = 0;
  /** the stretches of road where something tall stands, reused each frame (clearance.ts) */
  private tallBuf: TallSpan[] = [];
  private lastFrameAt = 0;
  /** which frames the ladder judges: the hold lets go if it never ends, and a long gap is left out only after a pause (qualityHold.ts) */
  private frameJudge = new FrameJudge();
  /** Something stopped the game (a pause, a hidden tab, lost graphics): the next long gap says nothing of the device. */
  markFrameGap(): void {
    this.frameJudge.markGap();
  }
  /** the graphics quality, stepping down and back up (src/render/qualityLadder.ts) */
  private ladder!: QualityLadder;
  /** where the level this device holds is remembered (qualityMemory.ts), and the level last written there */
  private qualityKey = '';
  private rememberedLevel = -1;
  /** frames are judged for the ladder from this time on (ms; main sets it once loading and the warm-up are over) */
  private judgeFrom = Infinity;
  /** set by main each frame: slow motion or a hit-stop, whose frames say nothing about the device */
  /** a hit-stop or slow motion: the ladder holds off judging (main.ts); the warm-up holds it too, on its own (qualityHold.ts) */
  qualityHold = false;
  /**
   * Draw the picture (the GPU passes) as well as updating everything. Only the scene harness (`?harness`,
   * scripts/scene.cjs) turns it off, to step many frames fast and draw just the ones it shoots: every update
   * (camera, peel, city, hyperspace) still runs each frame, so the frame it draws is the same either way.
   */
  drawFrames = true;
  /** a change was made last frame: time the next one, as the cost of the change */
  private timeNextFrame = false;

  constructor(canvas: HTMLCanvasElement, private t: Tuning, state: SimState) {
    // The number caches (holograms, labels, jackets) never free what this scene still holds (src/render/textureCache.ts).
    TextureCache.roots.add(this.scene);
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    // (the shared uniform tables uploaded once per program per render: uploadOnce.ts, question 665)
    trackRenderer(this.renderer);
    // (the graphics memory held, estimated from the uploads, for the crash report: src/render/gpuMemory.ts)
    this.gpuMemory = watchGpuMemory(this.renderer.getContext());
    // Phones and tablets (a coarse pointer) start at 1.5x: much cheaper, and hard to tell apart on a
    // small screen (Ed, 2026-12-05). Desktops keep up to 2x.
    const touch = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
    const startRatio = Math.min(window.devicePixelRatio || 1, touch ? 1.5 : 2);
    this.renderer.setPixelRatio(startRatio);
    // The ladder it steps down and back up (2x only after a long smooth stretch on a phone).
    // (the levels below 1x only where 1x is a large picture: question 686)
    const levels = ladderFor(window.devicePixelRatio || 1, window.innerWidth * window.innerHeight);
    this.touch = touch;
    // (from the level this device last held, if lower: on Intel graphics every visit used to start at the top and
    // take half a minute to come down; keyed by the renderer and the screen: qualityMemory.ts)
    this.qualityKey = qualityKey(rendererName(this.renderer.getContext()), screen?.width ?? 0, screen?.height ?? 0, window.devicePixelRatio || 1);
    const usual = startLevel(levels, startRatio, look.quality);
    const remembered = look.autoQuality ? readRemembered(this.qualityKey) : null;
    this.startRemembered = !!remembered;
    // (and each level's failed climbs on earlier visits, which hold its first try back: question 682)
    this.ladder = new QualityLadder(levels, look.autoQuality ? rememberedStart(levels, remembered, usual) : usual, LADDER_TIMING, readFailedClimbs(this.qualityKey, levels));
    if (look.autoQuality) {
      look.quality = levels[this.ladder.level].quality;
      look.bloomLite = !!levels[this.ladder.level].liteBloom;
      this.renderer.setPixelRatio(levels[this.ladder.level].ratio);
    }
    // (?scale=: the picture drawn at that share of the window, whatever the ladder would choose)
    if (look.renderScale > 0) this.renderer.setPixelRatio(look.renderScale);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    try {
      // (should its shaders not link, the bikes go without reflections and the debug text says so: graphicsHealth.ts)
      if (bikeDetail.reflections) {
        setBikeEnvironment(guardedEnvironment(this.renderer, 'env map failed: fallback', () => makeBikeEnvironment(this.renderer), (env) => env.dispose()));
      }
    } catch (err) {
      // Not worth losing the game over: the bikes just go without reflections.
      console.warn('No reflections on the bikes:', err);
      setBikeEnvironment(null);
    }
    canvas.addEventListener('webglcontextlost', (e) => {
      // (prevented, so the browser may give the context back; the game holds still meanwhile and says so calmly: src/main.ts)
      e.preventDefault();
      noteGraphics('context lost');
      window.dispatchEvent(new CustomEvent('battlebike-graphics', { detail: 'lost' }));
    });
    canvas.addEventListener('webglcontextrestored', () => {
      noteGraphics('context restored');
      window.dispatchEvent(new CustomEvent('battlebike-graphics', { detail: 'restored' }));
    });
    this.renderer.toneMappingExposure = look.exposure;

    this.scene.fog = new THREE.Fog(0, 45, 290);
    this.scene.add(this.hemi);
    this.paintScene();

    installBend();
    // Obstacle models are built for this lane width (two-lane pieces span it); before any is built.
    this.lane = this.t.laneWidth;
    setModelLane(this.t.laneWidth);
    this.obstacles = new Obstacles(this.glowTex);
    // (its sign atlas put on the card at once, so its 15.5 MB canvas is let go before the rest of the loading's canvases
    // are made: freeCanvas.ts; it was kept until the first billboard was drawn)
    for (const texture of this.obstacles.warmUpTextures()) this.renderer.initTexture(texture);
    this.roadside = new Roadside(this.obstacles);
    this.ramps = new Ramps(this.glowTex, this.t.laneWidth);
    this.walls = new Walls(this.glowTex, this.t.laneWidth);
    this.runups = new RunUps(this.t.laneWidth);
    this.rings = new RingRows(this.t.laneWidth);
    this.rowLanes.useSkirts(this.hyperspace.skirtUniforms());
    // (an arch's chevrons light with the arch, from the rings' own state of it: rowLanes.ts ARCHCHEV)
    this.rowLanes.arches = this.rings.archLights;
    // (?lanesolid=1: the lane dots as thick solid lines, for checking)
    if (typeof location !== "undefined" && /[?&]lanesolid=1/.test(location.search)) this.rowLanes.solid = true;
    this.rings.useSkirts(this.hyperspace.skirtUniforms());
    this.rings.gateColor = this.hyperspace.gateColor();
    this.bursts = new Bursts(this.glowTex);
    // The fights' flashes are the impact effects' own, small (duels.ts); their sounds go to the audio (main.ts).
    this.obstacles.duels.flash = (x, y, d, color, size, life, opts) => this.bursts.spawn(x, y, d, color, size, life, { core: opts?.core ?? 1.1, tall: opts?.tall, grow: opts?.grow });
    // (the pronounced fights' sparks and chunks, and their rings of dust: look.fights, 2026-12-14)
    this.obstacles.duels.shards = (x, y, d, color, count, size, glow, spread, linger) => this.bursts.debris(x, y, d, color, count, 3, size, glow, spread, linger);
    this.obstacles.duels.ring = (x, d, color, size, life) => this.bursts.ring(x, d, color, size, life);
    // (every step of a fight to the audio: Duels.onEvent; the old three sounds, onSound, no longer wired)
    this.obstacles.duels.onEvent = (e) => {
      this.fightJolt(e);
      this.onFight?.(e);
    };
    this.brokenDecks = new BrokenDecks(this.t.laneWidth);
    this.scene.add(this.obstacles.group, this.ramps.group, this.walls.group, this.runups.group, this.rings.group, this.rowLanes.group, this.bursts.group, this.wrecks.group, this.aurora.mesh, this.geode.group, this.deck.group, this.canyon.group);
    this.scene.add(this.brokenDecks.group);
    this.scene.add(this.headlights.cones, this.tailGlow);
    this.scene.add(this.times.mesh, this.equals.mesh);
    this.scene.add(this.smear.mesh);

    // The composer's buffers keep their depth as a texture, for the lens's depth of field (at quality 3 only: frameDepth).
    const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthTexture: new THREE.DepthTexture(1, 1) });
    this.composer = new EffectComposer(this.renderer, target);
    // (named, so the perf overlay knows the frame's buffers with or without their depth texture: perf.ts watchDraws)
    this.composer.renderTarget1.texture.name = this.composer.renderTarget2.texture.name = 'frame';
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), look.bloomStrength, look.bloomRadius, look.bloomThreshold);
    // (its five blurs one program: programShare.ts)
    shareBloomBlurs(this.bloom.separableBlurMaterials);
    this.composer.addPass(this.bloom);
    this.flare.source = this.bloom.renderTargetBright.texture;
    this.composer.addPass(this.flare);
    this.lens = makeLensPass(look.adaptiveStreak);
    this.lens.uniforms.tBloom.value = this.bloom.renderTargetsHorizontal[0].texture;
    this.lens.uniforms.tFlare.value = this.flare.texture;
    this.composer.addPass(this.lens);
    // The riders' chromatic aberration (CA_GLSL) in the plain output pass too, so it is there below the lens level.
    // It reads the frame as the lens does (frameAt): with the bloom added there, its blend over the frame skipped (bloomFold.ts).
    // Below 1x the picture is sharpened as it is drawn, before the browser stretches it to the window (SHARPEN_GLSL): the
    // scene's colour only, before the bloom is added, so the glow is not sharpened.
    Object.assign(this.output.uniforms, {
      uCA: { value: 0 }, uCARect: { value: new THREE.Vector4() }, uCA2: { value: 0 }, uCA2Rect: { value: new THREE.Vector4() },
      uSharpen: { value: 0 }, uTexel: { value: new THREE.Vector2(1, 1) },
      tBloom: { value: this.bloom.renderTargetsHorizontal[0].texture }, uBloomAdd: { value: 0 },
    });
    this.output.material.fragmentShader = this.output.material.fragmentShader
      .replace('uniform sampler2D tDiffuse;', `uniform sampler2D tDiffuse;\n${frameGlsl(false)}\n${CA_GLSL}\n${SHARPEN_GLSL}`)
      .replace('gl_FragColor = texture2D( tDiffuse, vUv );', [
        'gl_FragColor = texture2D( tDiffuse, vUv );',
        '\t\t\tif ( uSharpen > 0.0 ) gl_FragColor.rgb = sharpened( tDiffuse, vUv, gl_FragColor.rgb );',
        '\t\t\tif ( uBloomAdd > 0.0 ) gl_FragColor += texture2D( tBloom, vUv );',
        '\t\t\tif ( uCA > 0.0 || uCA2 > 0.0 ) gl_FragColor.rgb += caSplit( vUv, gl_FragColor.rgb );',
      ].join('\n'));
    this.composer.addPass(this.output);
    // Below the lens level the bloom's blend over the whole frame is left to the output pass, which reads the frame once
    // (bloomFold.ts). The lens reads the frame up to fifteen times a pixel, and a bloom read added to each cost more than
    // the blend saved (the bench, SwiftShader: lens 749 to 1335 ms against bloom 160 to 90 at 2505x1343 and 1.5), so with
    // the lens on the blend stays.
    this.bloomFolded = foldBloomBlend(this.bloom, () => this.bloom.enabled && !this.lens.enabled);
    this.camera.layers.enable(NO_REFLECT);
    this.mirrorCam.matrixAutoUpdate = false;

    this.reset(state);
    this.zeta = new ZetaRange();
    this.scene.add(this.zeta.mesh);
    if (look.crystals) {
      this.grove = new Grove(currentPalette(), this.renderer.getContext());
      this.scene.add(this.grove.group);
    }
    this.sky = new SkyDome();
    this.scene.add(this.sky.mesh, this.sky.light, this.sky.light.target);
    this.scene.add(this.hyperspace.group, this.hyperspace.skyGroup);
    this.veil.frustumCulled = false;
    this.veil.renderOrder = 1000;
    this.veil.visible = false;
    keepUntwisted(this.veil.material);
    this.scene.add(this.veil);
    // The twist reads the camera's own world matrix (by reference: never a frame behind); the far scenery is not twisted.
    twistCam.value = this.camera.matrixWorld;
    voidCam.value = this.camera.matrixWorld;
    for (const m of [this.sky.mesh.material, this.zeta.mesh.material].flat()) keepUntwisted(m as THREE.Material);
    // Names, for the perf overlay's notes (what a newly compiled shader is for).
    this.obstacles.group.name = 'obstacles';
    this.walls.group.name = 'walls';
    this.ramps.group.name = 'ramps';
    this.runups.group.name = 'run-ups';
    this.bursts.group.name = 'bursts';
    this.wrecks.group.name = 'wrecks';
    this.brokenDecks.group.name = 'broken decks';
    this.world.group.name = 'world';
    this.zeta.mesh.name = 'zeta range';
    this.sky.mesh.name = 'sky';
    this.times.mesh.name = 'times signs';
    this.equals.mesh.name = 'equals sign';
    // Half a lane left of the far-left lane is the roadside barrier: the "=" is drawn over it, never hidden.
    (this.equals.mesh.material as THREE.Material).depthTest = false;
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  /** Start drawing a fresh run. Rebuilds the road if the lane count changed. */
  /**
   * The ending (src/ending.ts), each frame while it runs: `fade` how far the ribbon, poles, rings and riders have faded
   * out (0 to 1), `glow` the vortex's glow and `widen` its streaks' width (times their usual). setEnding(0, 1) puts
   * everything back as usual.
   */
  setEnding(fade: number, glow: number, widen = 1): void {
    const on = fade > 0;
    this.veil.visible = on;
    const m = this.veil.material as THREE.ShaderMaterial;
    m.uniforms.uAlpha.value = Math.min(1, Math.max(0, fade));
    if (this.scene.background instanceof THREE.Color) (m.uniforms.uColor.value as THREE.Color).copy(this.scene.background);
    this.hyperspace.endOnTop(on);
    this.hyperspace.endGlow = glow;
    this.hyperspace.endOpen = Math.min(1, Math.max(0, fade));
    this.hyperspace.endWiden = widen;
  }

  /**
   * The first seconds of the ride, rehearsed behind the loading screen (Ed, 2026-12-15, question 663: "Building obstacles
   * during the loading screen is ok I think"). `ghost` is a copy of the run with play begun; each call draws one frame
   * of it, for real and at full size, with the frame's build budgets lifted: the obstacles that come first have their
   * models built, the rider's bike is fetched and its body sculpted, buffers and textures are sent to the graphics card,
   * and every program they are drawn with is used for the first time, here, where a long frame costs nothing. Nothing of
   * it is seen (the loading screen covers it) or heard (`onEntry` is held back). Afterwards `endRehearsal` puts the
   * view back where the real run is; the models, the bikes in their pool and what was uploaded stay.
   */
  rehearse(ghost: SimState, dt: number): void {
    if (!this.rehearsing) {
      this.rehearsing = { hidden: this.bikesHidden, onEntry: this.onEntry, ratio: this.renderer.getPixelRatio() };
      this.onEntry = null;
      // Drawn small (Ed's laptop, 2026-12-15, issue #494: twelve full-size frames took the Intel chip 3.5 to 4.8 s of the
      // load): the models, the uploads and the programs are the same at any size; only the picture's own buffers are not.
      const small = Math.min(this.rehearsing.ratio, REHEARSAL_WIDTH / Math.max(1, window.innerWidth));
      if (small < this.rehearsing.ratio) {
        this.renderer.setPixelRatio(small);
        this.resize();
      }
      this.bikesHidden = false;
      this.obstacles.unbudgeted = true;
    }
    this.render(ghost, 1, dt);
  }

  /** The rehearsal over: the view as it was, on the real run's `state`. */
  endRehearsal(state: SimState): void {
    if (!this.rehearsing) return;
    this.obstacles.unbudgeted = false;
    this.bikesHidden = this.rehearsing.hidden;
    this.onEntry = this.rehearsing.onEntry;
    if (this.renderer.getPixelRatio() !== this.rehearsing.ratio) {
      this.renderer.setPixelRatio(this.rehearsing.ratio);
      this.resize();
    }
    this.rehearsing = null;
    this.reset(state);
  }
  private rehearsing: { hidden: boolean; onEntry: View['onEntry']; ratio: number } | null = null;

  reset(state: SimState): void {
    // The scenery is built round the widest the road can get this run.
    const lanes = state.corridorRight - state.corridorLeft + 1;
    // (A new palette rebuilds nothing: everything follows the live colours.)
    if (!this.world || this.world.laneCount !== lanes) {
      this.world?.dispose();
      this.world = new World(lanes, this.t, this.glowTex, look.asphaltGradient);
      this.scene.add(this.world.group);
      // Marked from the start, so the void's variant of every shader is compiled with the rest while loading.
      sinkIntoVoid(this.world.group);
      // And the world's spare materials, which are on nothing in its tree yet: a river bridge's (on a mesh only once a
      // crossing is built) and the sky's blend (swapped in while the palette drifts). Unmarked, each was compiled plain
      // while loading and then marked the first time it was drawn in hyperspace, which made its program again in play
      // (Ed's iPhone, 2026-12-16: "3 programs linked in play", the bridge's structure, its lights and the sky).
      for (const spare of quietly(() => this.world.warmUpSamples())) sinkIntoVoid(spare);
    }
    for (const slot of this.slots) this.releaseSlot(slot);
    for (const l of this.leavers) this.releaseSlot(l.slot);
    this.slots = [];
    this.leavers = [];
    this.aheadJob = null;
    this.lostPrimes.clear();
    this.hitPrimes.clear();
    this.wrecks.clear();
    this.world.laneOrigin = state.corridorLeft;
    this.roadCentre = (state.corridorLeft + state.corridorRight) / 2;
    this.laneShift = 0;
    this.crashTime = -1;
    this.leapPending = false;
    this.entryLeap = false;
    this.wipeShot = false;
    this.swingBackT = -1;
    this.sideAimSet = false;
    this.dropIncoming();
    this.swing = 0;
    this.shake = 0;
    this.lean = 0;
    this.changing = false;
    this.calm = 0;
    this.sweep.x = this.sweepLane = state.leadX;
    this.sweep.v = 0;
    this.sweepGap = 0;
    this.shoved = 0;
    this.formationKey = '';
    this.lastLeadX = this.laneToX(state.leadX);
    this.lastLane = this.lane;
    this.camRoad = this.laneToX((state.roadLeft + state.roadRight) / 2);
    this.camFollow = this.lastLeadX;
    this.camX = THREE.MathUtils.lerp(this.camRoad, this.camFollow, THREE.MathUtils.clamp(cinematic.follow, 0, 1));
    this.camSwayA = this.camSwayB = this.camTurn = this.camFit = 0;
    this.pull = null;
    this.director.reset();
    this.dropPlanner.reset();
    this.drops = NO_DROPS;
    this.riverPlanner.reset();
    this.hyperspace.reset();
    this.grove?.clear();
    voidFade.value = 0;
    this.crossings = NO_CROSSINGS;
    this.fallen = 0;
    this.mirrorY = 0;
    this.sky?.reset();
  }

  /**
   * Compile every shader the game can need, now, while the loading screen is up, so none is compiled in
   * play (a first sight of a smash wall, a fire, a wreck or a new kind of bike used to hold a frame for up
   * to a tenth of a second while its shader was made). Everything already in the scene is compiled, seen
   * or not (the bridges, the broken decks, the wreck's parts), and so are samples of what is made only when
   * first needed: an obstacle's parts, its number and fire, an enemy rider, the walls, the ramps, the
   * run-ups, the bursts, and bikes of several kinds. The samples are made aside (no Math.random, nor the
   * quiet generator, moved on) and thrown away, never pooled, so what play makes, and when, is exactly as before: no visual change.
   * Drawn as the scene and its reflection are, into a render target, so the shaders are the very ones play uses.
   */
  /** The warm-up is still under way (spread over frames). */
  get warming(): boolean {
    return this.warmState === 'going';
  }

  private warmState: 'idle' | 'going' | 'done' = 'idle';
  /** the warm-up's remaining work should be done as fast as it can be (View.hurryWarmUp) */
  private warmHurry = false;

  /**
   * Finish the warm-up as fast as it can be: up to 200 ms of drawing a frame instead of 12 (the player has pressed Play
   * on the title card while it was still going; still in frames, so the button's pulse shows).
   */
  hurryWarmUp(): void {
    this.warmHurry = true;
  }

  /** a full-screen pass's shape (position and uv), for compiling a pass's material aside */
  private quadShape: THREE.BufferGeometry | null = null;

  /** Full-screen passes' materials compiled aside, for the buffer bound now (a pass is drawn as a scene of its own, unlit). */
  private compileQuads(materials: THREE.Material[]): Promise<unknown> {
    if (!this.quadShape) {
      this.quadShape = new THREE.BufferGeometry();
      this.quadShape.setAttribute('position', new THREE.Float32BufferAttribute([-1, 3, 0, -1, -1, 0, 3, -1, 0], 3));
      this.quadShape.setAttribute('uv', new THREE.Float32BufferAttribute([0, 2, 0, 0, 2, 0], 2));
    }
    return Promise.all(materials.map((m) => this.renderer.compileAsync(new THREE.Mesh(this.quadShape!, m), this.camera)));
  }

  /**
   * The scene's own programs compiled aside, for the buffer bound now. A shape's attributes are part of which shader it
   * needs. Anything in the scene still waiting for its shape, or holding a placeholder without normals, would be compiled
   * for that placeholder: a program nothing ever draws with (its real shape has normals), while its material on the
   * stand-in gets the one that is drawn. So for the compile such a mesh borrows the stand-in's shape, and has its own
   * back straight after (three.js picks the programs as compileAsync is called; only the linking is waited for).
   */
  private compileScene(stub: THREE.BufferGeometry): Promise<unknown> {
    const borrowed: [THREE.Mesh, THREE.BufferGeometry][] = [];
    this.scene.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh || !mesh.geometry || mesh === (this.runups as unknown as { mesh?: THREE.Mesh }).mesh) return;
      if (mesh.geometry.getAttribute('position') && mesh.geometry.getAttribute('normal')) return;
      const lit = (Array.isArray(mesh.material) ? mesh.material : [mesh.material]).some((m) => m && !(m as THREE.MeshBasicMaterial).isMeshBasicMaterial && !(m as THREE.ShaderMaterial).isShaderMaterial);
      if (!lit && mesh.geometry.getAttribute('position')) return;
      borrowed.push([mesh, mesh.geometry]);
      mesh.geometry = stub;
    });
    const done = this.renderer.compileAsync(this.scene, this.camera);
    for (const [mesh, shape] of borrowed) mesh.geometry = shape;
    return done;
  }

  /**
   * Before the first frame is drawn, behind the loading screen: the programs it will draw with, compiled aside (Ed,
   * 2026-12-16, question 683: "Fix first-visit jerks"). Drawn straight away, each program was compiled and linked as
   * it was first drawn with, the graphics process held for each one: with a cold shader cache the loading screen's
   * curve stalled seven to nine times for over 100 ms, 0.5 s at worst (the laptop's REPORT 6, issue #494). Compiled
   * aside they are worked on off the graphics process's own thread, a few at a time (compileQueue.ts), and the first
   * frame is drawn once they are in. Call after one render with nothing drawn (holdPicture), so the scene is as the
   * first frame will find it. The scene's programs and the passes' (the bloom, the flare, the lens or the output);
   * what it cannot reach (the shadows' depth programs) is compiled at the first draw as before.
   */
  compileAhead(): Promise<void> {
    loadDoing('compile ahead');
    const stub = new THREE.BufferGeometry();
    stub.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0], 3));
    stub.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1], 3));
    stub.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1], 2));
    stub.setAttribute('color', new THREE.Float32BufferAttribute([1, 1, 1, 1, 1, 1, 1, 1, 1], 3));
    shareUnder(this.scene);
    const was = this.renderer.getRenderTarget();
    this.renderer.setRenderTarget(this.mirrorTarget);
    // (every material a pass holds, one level down: the bloom's blurs are in a list)
    // (the last pass is drawn to the screen, tone-mapped: another program than into a buffer. Not the output pass: it
    // sets its own switches at its first draw, so compiled now it would be a program nothing draws with.)
    lensSwitches(this.lens, this.renderer);
    const enabled = this.composer.passes.filter((x) => x.enabled);
    const last = enabled[enabled.length - 1];
    const inner = new Set<THREE.Material>();
    const outer = new Set<THREE.Material>();
    let found = inner;
    const take = (v: unknown) => {
      if (v && (v as THREE.Material).isMaterial) found.add(v as THREE.Material);
    };
    for (const pass of enabled) {
      if (pass === this.output) continue;
      found = pass === last ? outer : inner;
      for (const v of Object.values(pass as unknown as Record<string, unknown>)) {
        take(v);
        if (Array.isArray(v)) v.forEach(take);
        else if (v && typeof v === 'object' && (v as { material?: unknown }).material) take((v as { material?: unknown }).material);
      }
    }
    const done = aside(() => {
      const buffered = [this.compileScene(stub), this.compileQuads([...inner])];
      this.renderer.setRenderTarget(null);
      return Promise.all([...buffered, this.compileQuads([...outer])]);
    });
    this.renderer.setRenderTarget(was);
    return done.then(
      () => undefined,
      () => undefined,
    );
  }

  /**
   * `gate`: the draw waits for it (the title card: the loading screen gone, so its smooth frames are not held up).
   * `budgetMs`: behind the title card, each frame's draw stops once it has taken this long (at least one copy a
   * frame), so the city behind the card keeps moving; 0, a batch of WARM_DRAW_BATCH a frame (behind the loading screen).
   * `compiled` (if given) is told once the shaders are compiled, before the draw.
   */
  warmUp(spread: boolean, draw = true, opts: { gate?: Promise<unknown>; budgetMs?: number; compiled?: () => void } = {}): Promise<void> {
    this.warmState = spread ? 'going' : 'done';
    this.warmHurry = false;
    let stage!: THREE.Group;
    let stub!: THREE.BufferGeometry;
    const steps: (() => void)[] = [
      () => {
        stage = new THREE.Group();
        stub = new THREE.BufferGeometry();
        stub.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0], 3));
        stub.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1], 3));
        stub.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1], 2));
        stub.setAttribute('color', new THREE.Float32BufferAttribute([1, 1, 1, 1, 1, 1, 1, 1, 1], 3));
        stage.add(
          ...this.obstacles.warmUpSamples(stub),
          ...this.walls.warmUpSamples(stub),
          ...this.ramps.warmUpSamples(stub, this.glowTex),
          // The run-ups' strip has positions alone (a geometry without normals is another shader).
          this.runups.warmUpSample(new THREE.BufferGeometry().setAttribute('position', stub.getAttribute('position'))),
          ...this.bursts.warmUpSamples(stub),
          ...this.world.warmUpSamples(),
          // A bike's trail: from the title card the first is made as play begins, and was compiled then.
          new Trail(0xffffff).mesh,
        );
        // Anything in the scene still waiting for its shape (a broken deck is built when one is planned):
        // its material on the stand-in, as a shape's attributes are part of which shader it needs.
        this.scene.traverse((o) => {
          const mesh = o as THREE.Mesh;
          if (mesh.isMesh && !mesh.geometry.getAttribute('position')) stage.add(new THREE.Mesh(stub, mesh.material));
        });
      },
      // Bikes come in many kinds (helmets, face gear, frames), each kind its own set of shaders. Each with a
      // blank jacket: a jacket of a number would go in the jackets' cache, which play would then find.
      ...WARM_BIKES.map(([prime, era, head]) => () => {
        const base = livePrime(prime).baseColor;
        const bike = generateBike(prime, { tier: primeTier(prime), era, headSeed: head, neonColor: base.getHex(), paint: base.getHex() });
        bike.setJacket(' ', base);
        stage.add(bike.group);
      }),
      // Every palette's colours for huge primes, worked out now rather than the first time the drift reaches it.
      ...PALETTES.map((p) => () => void hugeColours(p)),
    ];
    // Compiled into a render target, as the scene and its reflection are drawn, so the shaders are the very
    // ones play uses; aside too, should compiling make anything with an id of its own.
    const compile = (): Promise<unknown> => {
      // (the switches that change nothing drawn evened out first, so what is compiled is what is drawn: programShare.ts)
      shareUnder(stage);
      shareUnder(this.scene);
      const was = this.renderer.getRenderTarget();
      this.renderer.setRenderTarget(this.mirrorTarget);
      loadDoing('warm-up textures');
      for (const texture of this.world.warmUpTextures()) this.renderer.initTexture(texture);
      loadDoing('warm-up compile');
      // A shape's attributes are part of which shader it needs. Anything in the scene still waiting for its shape, or
      // holding a placeholder without normals, would be compiled for that placeholder: a program nothing ever draws
      // with (its real shape has normals), while its material on the stand-in above gets the one that is drawn. So
      // for the compile such a mesh borrows the stand-in's shape, and has its own back straight after (three.js picks
      // the programs as compileAsync is called; only the linking is waited for).
      const done = aside(() => Promise.all([
        this.renderer.compileAsync(stage, this.camera, this.scene),
        this.compileScene(stub),
      ]));
      // The last pass to the screen is the lens at quality 2 and over and the plain output below it (updateQuality);
      // whichever is not in use now was compiled in play, the first time the quality ladder crossed 2. Each is drawn
      // once here, into a scrap of a target, so both programs exist before play.
      // Spread behind the loading screen, each is compiled aside first and drawn only once everything asked for is in:
      // drawn at once it waited behind every program just asked for, and held the graphics process the whole time, the
      // loading screen's curve with it (1.1 s on Intel UHD with a cold shader cache: the laptop's REPORT 6, issue #494).
      const scrap = new THREE.WebGLRenderTarget(4, 4);
      const drawPasses = () => {
        loadDoing('spare passes drawn');
        const before = this.renderer.getRenderTarget();
        for (const pass of [this.lens, this.output]) {
          const toScreen = pass.renderToScreen;
          pass.renderToScreen = false;
          pass.render(this.renderer, scrap, this.composer.readBuffer, 0, false);
          pass.renderToScreen = toScreen;
        }
        scrap.dispose();
        this.renderer.setRenderTarget(before);
      };
      if (!spread) {
        drawPasses();
        this.renderer.setRenderTarget(was);
        return done;
      }
      // (not the output pass: it sets its own switches at its first draw, so compiled now it would be another program)
      lensSwitches(this.lens, this.renderer);
      this.renderer.setRenderTarget(scrap);
      const passes = aside(() => this.compileQuads([this.lens.material]));
      this.renderer.setRenderTarget(was);
      return Promise.all([done, passes]).then(drawPasses, drawPasses);
    };
    if (!spread) {
      for (const step of steps) aside(step);
      void compile();
      opts.compiled?.();
      if (draw) this.drawOnce(stage, false);
      return Promise.resolve();
    }
    // Yield between CPU batches so the loader can paint. A busy GPU can hold animation frames
    // for seconds, but building the next bike needs no completed draw. The GPU batches below
    // still wait for frames to bound the number of new pipelines per frame on mobile.
    // (each part timed for the load profile, src/loadProfile.ts)
    loadBegin('samples');
    loadDoing('warm-up samples');
    const finished = new Promise<void>((resolve) => {
      const run = () => {
        const t0 = performance.now();
        while (steps.length && performance.now() - t0 < 12) aside(steps.shift()!);
        if (steps.length) setTimeout(run, 0);
        else {
          loadEnd('samples');
          loadBegin('compile');
          const compiled = () => {
            loadEnd('compile');
            opts.compiled?.();
          };
          compile().then(
            () => {
              compiled();
              // Once compiled, the draw (the next frame, so the curve keeps drawing), once the gate opens.
              if (!draw) resolve();
              else {
                const done = () => {
                  loadEnd('draw');
                  resolve();
                };
                const go = () => {
                  loadBegin('draw');
                  requestAnimationFrame(() => void this.drawOnce(stage, true, opts.budgetMs ?? 0).then(done, done));
                };
                (opts.gate ?? Promise.resolve()).then(go, go);
              }
            },
            () => {
              compiled();
              resolve();
            },
          );
        }
      };
      setTimeout(run, 0);
    });
    return finished.then(() => {
      this.warmState = 'done';
    });
  }

  /**
   * Draw everything once, offscreen and tiny, into buffers made like the scene's and the reflection's, and
   * the plain output pass once (used only when the lens is off). Some graphics drivers (Metal, on iPhones
   * and Macs) finish a shader only at its first real draw, and for each kind of buffer and blending it is
   * drawn with, so compiling alone leaves a stutter for the first sight of each thing. Every mesh in the
   * scene, seen or not, and the warm-up's samples, are drawn by shallow copies (their own shapes and
   * materials, nothing new uploaded but what play would upload anyway), all made aside and thrown away.
   */
  /** pipelines already drawn once before the first frame (drawAhead): the warm-up's own draw leaves them out */
  private drawnAhead = new Set<string>();

  /**
   * Before the first frame, after compileAhead: one copy of each distinct pipeline the scene shows now is drawn
   * offscreen, two a frame (Ed, 2026-12-16, question 685; the laptop's REPORT 7 in issue #494: with its programs
   * compiled aside the first frame still held the curve 278 ms on a cold Intel UHD). A program's first draw is not
   * free even when it is linked: the driver finishes it for the shape and the buffer it is drawn with, and its
   * textures are uploaded. Drawn in one frame, all of that was one stretch; a couple a frame, each stretch is short and
   * the loading screen's curve is shown between them. The warm-up's own draw (drawOnce) then leaves these out.
   */
  drawAhead(): Promise<void> {
    loadDoing('draw ahead');
    return this.drawOnce(null, true);
  }

  private drawOnce(stage: THREE.Group | null, spread: boolean, budgetMs = 0): Promise<void> {
    // (no stage: before the first frame, only what the scene shows now, a couple a frame: drawAhead)
    const ahead = stage === null;
    const copies: THREE.Object3D[] = [];
    // One copy for each distinct pipeline: the same materials on a shape with the same attributes, drawn the same
    // way, make the same shader and the same graphics state, so a thousand lamp posts need drawing once, not a
    // thousand times (Ed's laptop's 30 s load, 2026-12-09: every mesh was drawn, 8 a frame, 20 s here).
    const seen = new Set<string>();
    const programOf = (m: THREE.Material): string | undefined => {
      const p = (this.renderer.properties.get(m) as { currentProgram?: { cacheKey?: string; id?: number } }).currentProgram;
      return p ? `p${p.id}` : undefined;
    };
    aside(() => {
      const add = (o: THREE.Object3D) => {
        const r = o as THREE.Mesh;
        if (!(r.isMesh || (o as THREE.Sprite).isSprite || (o as THREE.Points).isPoints || (o as THREE.Line).isLine)) return;
        const key = pipelineKey(o, programOf);
        if (seen.has(key) || this.drawnAhead.has(key)) return;
        seen.add(key);
        if (ahead) this.drawnAhead.add(key);
        let c: THREE.Object3D;
        try {
          c = o.clone(false);
        } catch {
          return; // something that cannot be copied this way: it is compiled, only not drawn ahead
        }
        c.visible = true;
        c.frustumCulled = false;
        // Seen by the warm-up's cameras alone (so a draw is of its copies, not the whole scene again), each copy by the
        // ones that see the original: the camera's layer, and the reflection's where the reflection shows it.
        c.layers.mask = (1 << WARM_SEEN) | (o.layers.test(this.mirrorCam.layers) ? 1 << WARM_REFLECTED : 0);
        copies.push(c);
      };
      if (ahead) this.scene.traverseVisible(add);
      else this.scene.traverse(add);
      stage?.traverse(add);
    });
    loadCount(ahead ? 'ahead' : 'draws', copies.length);
    const scene = new THREE.WebGLRenderTarget(16, 16, { type: THREE.HalfFloatType, depthTexture: new THREE.DepthTexture(16, 16) });
    const mirror = new THREE.WebGLRenderTarget(16, 16, { type: THREE.HalfFloatType });
    // A layer mask filters draws, but Three still walks and updates the whole city twice per batch
    // (often just one copy). Give the samples their own small scene with the same fog and light types
    // so they exercise the same programs without touching the live lights.
    const samples = aside(() => {
      const world = new THREE.Scene();
      world.fog = this.scene.fog;
      world.environment = this.scene.environment;
      this.scene.traverseVisible((o) => {
        if (!(o as THREE.Light).isLight) return;
        const light = o.clone(false);
        light.layers.mask = (1 << WARM_SEEN) | (1 << WARM_REFLECTED);
        world.add(light);
      });
      return world;
    });
    const drawBatch = (batch: THREE.Object3D[]) => {
      const t0 = perfStart();
      aside(() => {
        samples.add(...batch);
        const was = this.renderer.getRenderTarget();
        const autoClear = this.renderer.autoClear;
        const cameraMask = this.camera.layers.mask;
        const mirrorMask = this.mirrorCam.layers.mask;
        try {
          this.camera.layers.set(WARM_SEEN);
          this.mirrorCam.layers.set(WARM_REFLECTED);
          this.renderer.setRenderTarget(scene);
          this.renderer.render(samples, this.camera);
          this.renderer.setRenderTarget(mirror);
          this.renderer.render(samples, this.mirrorCam);
        } finally {
          samples.remove(...batch);
          this.camera.layers.mask = cameraMask;
          this.mirrorCam.layers.mask = mirrorMask;
          this.renderer.setRenderTarget(was);
          this.renderer.autoClear = autoClear;
        }
      });
      perfEnd(t0, 'warm-up draw');
    };
    const finish = () => {
      aside(() => {
        scene.dispose();
        mirror.dispose();
        if (!stage) return;
        // The samples' own shapes (a stand-in, the thrown-away bikes) are let go again on the graphics card;
        // their materials are kept, so their shaders stay compiled.
        const inScene = new Set<THREE.BufferGeometry>();
        this.scene.traverse((o) => { const g = (o as THREE.Mesh).geometry; if (g) inScene.add(g); });
        stage.traverse((o) => { const g = (o as THREE.Mesh).geometry; if (g && !inScene.has(g)) g.dispose(); });
        // The output pass, as the last pass to the screen (under the loading screen, or overdrawn by the next frame).
        const toScreen = this.output.renderToScreen;
        this.output.renderToScreen = true;
        this.output.render(this.renderer, null as unknown as THREE.WebGLRenderTarget, this.composer.readBuffer, 0, false);
        this.output.renderToScreen = toScreen;
      });
    };
    if (!spread) {
      drawBatch(copies);
      finish();
      return Promise.resolve();
    }
    // Behind the loading screen, a few copies a frame (Ed's iPhone, 2026-12-07: the live game crashed
    // after loading once the warm-up drew everything in one frame, every graphics pipeline made at once;
    // spread out, no frame makes more than a handful).
    // Behind the title card, by time instead: copies until the frame's budget is spent (at least one), so the city
    // behind it keeps moving; much more a frame once the player has pressed Play (hurryWarmUp), though still in frames,
    // so the button's pulse shows.
    return new Promise((resolve) => {
      const run = () => {
        const budget = this.warmHurry ? WARM_HURRY_MS : budgetMs;
        if (ahead) drawBatch(copies.splice(0, AHEAD_DRAW_BATCH));
        else if (budget <= 0) drawBatch(copies.splice(0, WARM_DRAW_BATCH));
        else {
          const t0 = performance.now();
          do drawBatch(copies.splice(0, 1));
          while (copies.length && performance.now() - t0 < budget);
        }
        if (copies.length) requestAnimationFrame(run);
        else {
          finish();
          resolve();
        }
      };
      requestAnimationFrame(run);
    });
  }

  /**
   * What the crash report's breadcrumb carries about memory beyond the renderer's counts: your riders, the bikes
   * kept for the next (yours and the enemy riders'), the obstacle visuals kept, and the vertex and index data of
   * every shape the scene holds, MB (what the graphics card holds for it, give or take; Safari tells no heap).
   */
  memoryReport(): string {
    let pooled = 0;
    for (const l of this.bikePool.values()) pooled += l.length;
    let riders = 0;
    for (const s of this.slots) riders += s.pack.length;
    const seen = new Set<THREE.BufferGeometry>();
    let bytes = 0;
    this.scene.traverse((o) => {
      const g = (o as THREE.Mesh).geometry;
      if (!g || seen.has(g)) return;
      seen.add(g);
      for (const a of Object.values(g.attributes)) bytes += (a as THREE.BufferAttribute).array?.byteLength ?? 0;
      if (g.index) bytes += g.index.array.byteLength;
    });
    const sp = this.obstacles.spares;
    const sh = shareReport();
    return `riders ${riders}, bikes pooled ${pooled}, enemy bikes pooled ${sp.bikes}, obstacle visuals pooled ${sp.visuals}, scene shapes ${seen.size} (${(bytes / 1048576).toFixed(0)} MB), bike shapes shared ${sh.live} (${sh.mb.toFixed(0)} MB, ${sh.saved} copies saved)`;
  }

  /** The scene, for automated checks and the perf overlay (which says what a newly compiled shader is for). */
  get sceneForChecks(): THREE.Scene {
    return this.scene;
  }

  /** ?drop=near: the next road coming down a level is a broken deck if a fair one fits at all. */
  forceDrop(): void {
    this.dropPlanner.forceNext = true;
  }


  /** The river crossings planned this run (debug readout and the frame scripts). */
  get riverCrossings(): readonly Crossing[] {
    return this.riverPlanner.all();
  }

  /** How many broken decks have been planned this run (debug readout). */
  get dropCount(): number {
    return this.dropPlanner.count;
  }

  /** Sky, fog and light in the live palette's colours, and the bikes in their primes' (when the colours have moved). */
  private paintScene(): void {
    const v = liveColorVersion();
    if (v === this.painted) return;
    this.painted = v;
    if (!(this.scene.background instanceof THREE.Color)) this.scene.background = new THREE.Color();
    (this.scene.background as THREE.Color).copy(live.night.color);
    (this.scene.fog as THREE.Fog).color.copy(live.haze.color);
    this.hemi.color.copy(live.hemiSky.color);
    this.hemi.groundColor.copy(live.hemiGround.color);
    for (let i = 0; i < this.slots.length; i++) this.repaintSlot(this.slots[i]);
    for (let i = 0; i < this.leavers.length; i++) this.repaintSlot(this.leavers[i].slot);
  }

  private repaintSlot(slot: Slot): void {
    for (let k = 0; k < slot.pack.length; k++) {
      const r = slot.pack[k];
      const prime = this.primeOfBike.get(r.bike) ?? slot.prime;
      recolourBike(r.bike, prime);
      if (r.old) recolourBike(r.old, this.primeOfBike.get(r.old) ?? prime);
      r.trail.setColor(livePrime(prime).color.getHex());
    }
  }

  /**
   * The colour of the beams between your bikes and the glow under them: the prime's own,
   * or the palette's accent if it has one (as much of it as the blend has).
   */
  private beamColor(target: THREE.Color, prime: THREE.Color): THREE.Color {
    const w = live.accentWeight;
    if (w >= 1) return target.copy(live.accent.color);
    if (w <= 0) return target.copy(prime);
    return target.copy(prime).lerp(live.accent.color, w);
  }

  resize(): void {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.composer.setPixelRatio(this.renderer.getPixelRatio());
    this.composer.setSize(w, h);
    // Light bloom (a step of the quality ladder, question 657): its buffers from quarter resolution, not half.
    if (look.bloomLite) {
      const r = this.renderer.getPixelRatio();
      this.bloom.setSize(Math.max(2, Math.round((w * r) / 2)), Math.max(2, Math.round((h * r) / 2)));
    }
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    const ratio = this.renderer.getPixelRatio();
    // (drawn below 1x, smaller than the window: sharpened in the output pass, the step to the next pixel across the picture)
    this.output.uniforms.uSharpen.value = ratio < 1 ? look.upscaleSharpen : 0;
    (this.output.uniforms.uTexel.value as THREE.Vector2).set(1 / Math.max(1, Math.round(w * ratio)), 1 / Math.max(1, Math.round(h * ratio)));
    this.mirrorTarget.setSize(Math.max(4, Math.floor(w * ratio * look.mirrorScale)), Math.max(4, Math.floor(h * ratio * look.mirrorScale)));
  }

  /**
   * The frame's depth as a texture only while the lens reads it (its depth of field, quality 3); below that, a plain
   * depth buffer, which nothing reads back (Ed, 2026-12-15, question 665). Both of the composer's buffers are made again
   * when this changes, at their size, the next time they are drawn into: a change of quality level, as the ladder makes.
   */
  private frameDepth(texture: boolean): void {
    const targets = [this.composer.renderTarget1, this.composer.renderTarget2];
    if (targets.every((t) => !!t.depthTexture === texture)) return;
    for (const t of targets) {
      t.dispose();
      t.depthTexture?.dispose();
      t.depthTexture = texture ? new THREE.DepthTexture(t.width, t.height) : null;
    }
  }

  /** Render the scene as the road would mirror it, for the wet-road reflection. */
  private renderMirror(): void {
    const wet = this.world.wet;
    // (the reflection from quality 2: the lens goes first, question 657)
    if (look.quality < 2 || look.wet <= 0) {
      wet.uWet.value = 0;
      // Below quality 2 its buffer is let go on the graphics card (made again, at its size, the first frame it is drawn).
      if (look.quality < 2 && !this.mirrorFreed) {
        this.mirrorTarget.dispose();
        this.mirrorFreed = true;
      }
      return;
    }
    this.mirrorFreed = false;
    // Reflect the camera through the road surface (y = 0, or the road below in a fall off a broken deck), keeping it right-handed.
    const flipY = new THREE.Matrix4().makeScale(1, -1, 1);
    if (this.mirrorY !== 0) flipY.elements[13] = 2 * this.mirrorY;
    this.camera.updateMatrixWorld();
    this.mirrorCam.matrix.copy(flipY).multiply(this.camera.matrixWorld).multiply(flipY);
    this.mirrorCam.projectionMatrix.copy(this.camera.projectionMatrix);
    this.mirrorCam.projectionMatrixInverse.copy(this.camera.projectionMatrixInverse);
    this.mirrorCam.updateMatrixWorld(true);
    wet.uMirrorView.value.copy(this.mirrorCam.matrixWorldInverse);
    wet.tMirror.value = this.mirrorTarget.texture;
    wet.uWet.value = look.wet;
    this.renderer.setRenderTarget(this.mirrorTarget);
    this.renderer.render(this.scene, this.mirrorCam);
    this.renderer.setRenderTarget(null);
  }

  /** Judge frames for the quality ladder from `at` (ms) on: main calls it once loading and the warm-up are over. */
  startJudging(at: number): void {
    this.judgeFrom = at;
  }

  /**
   * The quality ladder (src/render/qualityLadder.ts): down a level when the device cannot keep up, back up
   * after a long smooth stretch. Judged on the real time between frames, not the game's clock, which stands
   * still in a hit-stop and slows in slow motion (Ed, 2026-12-05); a gap of half a second or more (a pause, a
   * hidden tab) says nothing about the device and is skipped, as are slow motion and hit-stops, and
   * everything before `judgeFrom`.
   */
  /**
   * The display's refresh time of the frame being drawn (requestAnimationFrame's timestamp), set by the main loop. The
   * ladder judges the gaps between these, not between the ends of the frames' work: those swing by the frame's
   * JavaScript (16.7 ms plus this frame's minus the last one's), and a phone at a steady 60 had a fifth of its frames
   * read as missing it (#517's rule), stepped down to 0.6x and never climbed back (Ed, 2026-12-16, question 686).
   */
  frameStamp: number | null = null;

  private adaptQuality(): void {
    const now = this.frameStamp ?? performance.now();
    this.frameStamp = null;
    const gap = this.lastFrameAt ? now - this.lastFrameAt : 0;
    this.lastFrameAt = now;
    // (a long gap only after a pause, a hidden tab or lost graphics is left out, and counts as LONG_COUNTS: qualityHold.ts)
    const real = this.frameJudge.judged(gap);
    if (real === null) return;
    if (this.timeNextFrame) {
      this.timeNextFrame = false;
      this.ladder.noteNextFrame(gap);
      if (gap > 50) perfNote(`after the quality change: a ${gap.toFixed(0)} ms frame`);
    }
    if (!look.autoQuality || now < this.judgeFrom || this.frameJudge.holding(this.qualityHold, this.warming, now)) return;
    const change = this.ladder.sample(now, real);
    // (a level held is remembered for the next visit on this device: qualityMemory.ts)
    if (this.ladder.heldNow && this.rememberedLevel !== this.ladder.level) {
      this.rememberedLevel = this.ladder.level;
      remember(this.qualityKey, this.ladder.levels[this.ladder.level]);
      forgetFailedClimbs(this.qualityKey, this.ladder.levels[this.ladder.level]);
    }
    if (!change) return;
    // (a failed climb, remembered for this device's later visits: question 682)
    if (change.failedClimb) rememberFailedClimb(this.qualityKey, this.ladder.levels[change.from]);
    const level = this.ladder.levels[change.to];
    perfNote(`quality ${change.to > change.from ? 'up' : 'down'} to ${describeLevel(level)} (${change.why}: mean ${change.meanMs.toFixed(1)} ms, p95 ${change.p95Ms.toFixed(1)} ms)`);
    this.applyLevel(level);
    this.timeNextFrame = true;
  }

  /** Draw at `level` from the next frame on. */
  private applyLevel(level: Level): void {
    look.quality = level.quality;
    const lite = !!level.liteBloom;
    if (level.ratio !== this.renderer.getPixelRatio() || lite !== look.bloomLite) {
      look.bloomLite = lite;
      this.renderer.setPixelRatio(level.ratio);
      this.resize();
    }
  }

  /** a coarse pointer (a phone or tablet) */
  private touch = false;
  /** the start level came from this device's memory: no start test (question 682) */
  private startRemembered = false;
  /** what the start test did (null: it did not run), for the checks and the perf report */
  startTest: { timed: Timed[]; chosen: number; from: number; ms: number; gpu: boolean } | null = null;

  /**
   * The first visit's start level, from a quick test behind the loading screen (Ed, 2026-12-16, question 682: "Quick test
   * at load"; startProbe.ts). Only when nothing is remembered for this device and the ladder is on: a few frames of
   * `state` are drawn at the top level and at 1x, the last few of each timed on the graphics card (timer queries) or, where
   * there are none, as whole frames; the ladder then starts at the highest level whose estimated cost fits the budget.
   */
  async testStart(state: SimState): Promise<void> {
    if (!look.autoQuality || this.startRemembered || look.renderScale > 0 || this.startTest) return;
    const levels = this.ladder.levels;
    const top = levels.length - 1;
    const oneX = levels.findIndex((l) => l.ratio === 1);
    const probe = oneX >= 0 && oneX < top ? [top, oneX] : [top];
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const timer = new GpuTimer(gl);
    // (a phone with no timer on its graphics card, so Safari: whole frames, its JavaScript and a stall in them, chose 1x or
    // lower; it starts where phones always did, at 1.5x with everything, and the ladder judges play: question 686)
    if (!startTestWanted(this.touch, timer.available)) return;
    const from = this.ladder.level;
    const t0 = performance.now();
    const timed: Timed[] = [];
    const onEntry = this.onEntry;
    this.onEntry = null;
    const px = new Uint8Array(4);
    try {
      for (const i of probe) {
        this.applyLevel(levels[i]);
        const wall: number[] = [];
        for (let k = 0; k < START_TEST.settle + START_TEST.timed; k++) {
          const timedFrame = k >= START_TEST.settle;
          const a = performance.now();
          // (quietly: nothing it makes draws on the run's random numbers, as the rehearsal)
          const draw = () => quietly(() => this.render(state, 1, 0));
          if (timedFrame && timer.available) timer.time(draw);
          else draw();
          if (timedFrame && !timer.available) {
            // (no timer: the whole frame, waited for)
            gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
            wall.push(performance.now() - a);
          }
          // (a frame of the loading screen after each: its curve keeps moving, question 681)
          await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
        }
        const gpu = timer.available ? await timer.results() : null;
        const ms = gpu ?? wall;
        if (ms.length) timed.push({ level: i, ms: medianMs(ms) });
      }
    } catch (err) {
      console.warn('The start test failed:', err);
    } finally {
      this.onEntry = onEntry;
    }
    const gpu = timer.available && timed.length === probe.length;
    const chosen = chooseStart(levels, timed, window.innerWidth, window.innerHeight, gpu ? START_BUDGET.gpuMs : START_BUDGET.frameMs);
    // (never above where this device would start: a phone starts at most at 1.5x, as before the test; question 686)
    const to = Math.min(chosen ?? from, from);
    this.ladder.level = to;
    this.applyLevel(levels[to]);
    this.startTest = { timed, chosen: to, from, ms: performance.now() - t0, gpu };
    perfNote(`start test: ${timed.map((t) => `${describeLevel(levels[t.level])} ${t.ms.toFixed(1)} ms`).join(', ')} (${gpu ? 'GPU' : 'whole frames'}): start at ${describeLevel(levels[to])}`);
  }

  /** The ladder for the perf report: its levels, where it is, the best it has held, and the last changes. */
  qualityReport(): string[] {
    const l = this.ladder;
    const name = (i: number) => (i >= 0 ? describeLevel(l.levels[i]) : 'none yet');
    const t = (ms: number) => `${(ms / 1000).toFixed(1)}s`;
    const lines = [
      `quality ladder: ${l.levels.map(describeLevel).join(' < ')}; now ${name(l.level)}${look.autoQuality ? '' : ' (pinned)'}; highest held ${name(l.highestHeld)}${l.level < l.levels.length - 1 && l.retryTime(l.level + 1) > performance.now() ? `; next level up backed off for ${t(l.retryTime(l.level + 1) - performance.now())}` : ''}`,
    ];
    if (l.log.length) lines.push('quality changes:');
    for (const c of l.log) {
      lines.push(`  ${t(c.at)} ${c.to > c.from ? 'up' : 'down'} ${name(c.from)} -> ${name(c.to)}: ${c.why} (mean ${c.meanMs.toFixed(1)} ms, p95 ${c.p95Ms.toFixed(1)} ms; next frame ${c.nextMs < 0 ? '?' : `${c.nextMs.toFixed(0)} ms`})`);
    }
    return lines;
  }

  /**
   * Metres a lane is drawn this frame: the tuning's lane width, widened in hyperspace (ribbonWidth.ts, look.ribbonWidth),
   * eased with how far into the void the camera is. Every lanes-to-metres conversion in the drawing goes through it.
   */
  private lane = 0;
  private laneToX = (lane: number): number => (lane - this.roadCentre + this.laneShift) * this.lane;
  /** the state being drawn this frame's obstacles, for exitRowAt */
  private rowsNow: readonly Obstacle[] = [];
  /** Where the city's first row after a strip's end at `to` stands (the exit row, where the strip's lane dots stop), or null while none is placed. */
  private exitRowAt = (to: number): number | null => {
    // (remembered once seen: the row is smashed or left behind, and the next one on is not the exit row)
    const known = this.exitRows.get(to);
    if (known !== undefined) return known;
    let d = Infinity;
    for (const o of this.rowsNow) if (o.kind !== 'pole' && o.d >= to && o.d < d) d = o.d;
    if (d === Infinity) return null;
    if (this.exitRows.size > 8) this.exitRows.clear();
    this.exitRows.set(to, d);
    return d;
  };
  private readonly exitRows = new Map<number, number>();
  /**
   * With arches, how far the strip's backdrop has gone over from the mountains phase (the slow end: the zeta range as
   * the horizon) to the starfield phase (the fast end: the vortex, the Dirichlet spirals; Ed's names, 2026-12-12, in
   * GLOSSARY): none at hyperspace's entry speed, all of it at its last (Ed, 2026-12-12: "start with the horizon
   * and no dirichlet backdrop and fade from one to the other as the speed increases").
   */
  private backdropMix(_speed?: number): number {
    // (no longer the speed: the transition, at tuning.starfieldAt, eased in `starfield`; Ed, 2026-12-12, "a more defined
    // transition between mountains and starfield")
    const u = this.starfield;
    return u * u * (3 - 2 * u);
  }
  /** with arches: 0 the mountains, 1 the starfield, easing across the transition (tuning.starfieldAt) */
  private starfield = 0;
  /** the bikes' distance along as drawn this frame (splitBend) */
  private bendDist = 0;
  /**
   * With arches, how far sideways the whole strip is swung d metres along, floor and all, for a split's two halves to
   * curve apart equally (Ed, 2026-12-11: "each half curves apart equally"; by the strip's own side-to-side turn, "an
   * effect that made the ribbon look like it curved left and right"): half the parting, the other way from the half not
   * taken, which is drawn its whole parting off the floor and so is left with half; measured from where the bikes are,
   * so the strip bends ahead of them and is straight under them.
   */
  private splitBend = (d: number): number =>
    // (a true Y: your half keeps its new heading, and the view turns with it, so measured from the bikes and from the
    // way the road heads under them: once they are through the turn the strip is straight ahead again)
    this.t.hyperspaceArches
      ? -0.5 * (this.world.splitApart(d) - this.world.splitApart(this.bendDist) - this.world.splitSlope(this.bendDist) * (d - this.bendDist))
      : 0;
  /**
   * How far the floor has gone over to the bikes' half of a split (0 while the split is still ahead: the floor runs
   * straight on between the two halves, which part over it the same whichever the bikes are lined up for; 1 once it
   * is taken and the floor has swung round under their half, eased: SPLIT_COMMIT_RATE).
   */
  private splitCommit = 1;
  /** the split still ahead (its d, and which way its other half goes, -1 or 1), and the last one taken (and where the floor has come round by) */
  private splitAhead: { d: number; sign: number } | null = null;
  private splitTaken: { d: number; sign: number; until: number } | null = null;
  /**
   * The floor alone, d metres along: how far it stands off the strip's swing (splitBend), which follows the bikes' half.
   * Ahead of a split the floor runs straight on between the two halves; once one is taken it comes round under that half
   * gradually, as the bikes ride on, and is there as they cross the next arch (Ed, 2026-12-12: "make it happen gradually,
   * finishing when the next arch is crossed"; it took about a second).
   */
  private floorBend = (d: number): number => {
    if (!this.t.hyperspaceArches) return 0;
    let x = this.splitAhead && this.world.splitD === this.splitAhead.d ? 0.5 * this.world.splitApart(d) : 0;
    const k = this.splitTaken;
    // (about the bikes: the floor is always under them, and it is its heading that comes round, so until it has, the
    // bikes ride across it at a slant)
    if (k && this.splitCommit < 1) x += (1 - this.splitCommit) * 0.5 * k.sign * (yPart(Math.max(0, d - k.d)) - yPart(Math.max(0, this.bendDist - k.d)));
    return x;
  };
  /** where a lane of the corridor itself lies (the strip's floor, the city's frame): laneToX less the shift still easing out */
  private corridorToX = (lane: number): number => (lane - this.roadCentre) * this.lane;

  private cuts: BurnCut[] = [];

  /**
   * Burnt through on a phase bike or later (Ed, 2026-12-12, question 612: "When you're on a phase bike and above, and
   * you smash through an obstacle smaller than you, it would be cool if instead of knocking it out of the way you just
   * burned a hole straight through it, leaving the model there but with a glowing hole, with no motion stop"; and "if
   * there are multiple bikes colliding they will all cut holes"; burnHoles.ts). The model stays where it stood with a
   * hole for every rider whose lane goes through it; sparks and molten drips at the rims; a light shake, no flash, no
   * jump of the view (and no stillness: main.ts; nor the director's punch-in: smashWeight).
   */
  private burnThrough(o: Obstacle, state: SimState): void {
    this.shake = Math.max(this.shake, 0.15);
    // Every rider in its lane went through it (each lane of a two- or three-lane piece is smashed on its own, and the
    // piece stays whole, burnt in the lanes burnt through: Ed, 2026-12-12, question 615).
    const cuts = this.cuts;
    cuts.length = 0;
    const laneX = this.laneToX(o.lane);
    for (const slot of this.slots) {
      if (slot.air > 0.3) continue;
      if (Math.abs(laneX - slot.x) >= this.lane * 0.5) continue;
      const h = Math.max(1, slot.bike.height);
      cuts.push({ x: slot.x, y: h * 0.5, rx: 0.62 * (slot.pack.length > 1 ? 1.15 : 1), ry: h * 0.6, color: slot.color });
    }
    this.obstacles.burn(o, cuts);
    // Sparks thrown off the rims, white-hot in the rider's colour, and molten drips falling where it stands.
    for (const c of cuts) {
      const spark = BURN_SPARK.copy(c.color).lerp(WHITE_HOT, 0.5);
      this.bursts.debris(c.x, c.y, o.d, spark, 12, state.speed * 0.45, 0.05);
      this.bursts.debris(c.x, c.y * 0.6, o.d, BURN_DRIP, 8, state.speed * 0.08, 0.06);
      this.bursts.spawn(c.x, c.y, o.d, spark, 2.2, 0.18, { core: 0.6 });
    }
  }

  handle(events: readonly SimEvent[], state: SimState): void {
    this.director.handle(events, state);
    for (const e of events) {
      if (e.type === 'edgeBump' || e.type === 'blocked') this.shake = Math.max(this.shake, 0.14);
      else if (e.type === 'squeeze') {
        this.shake = Math.max(this.shake, 0.35);
        // The road is closing on the lane the bikes are in: no lingering in it.
        this.shoved = SHOVE_TIGHT;
      }
      else if (e.type === 'forcedOff' && e.rift) this.riftLost.add(e.prime);
      else if (e.type === 'forcedOff' && e.fork) {
        // Left on the branch not taken: no wreck, it rides on up that branch (placeDeparting).
        const branch = [...state.aux].reverse().find((a) => a.kind === 'split');
        if (branch) this.forkLost.set(e.prime, branch);
        else this.lostPrimes.add(e.prime);
      }
      else if (e.type === 'forcedOff') {
        this.shake = Math.max(this.shake, 0.6);
        this.lostPrimes.add(e.prime);
        const slot = this.slots.find((sl) => sl.number === e.prime);
        if (slot) this.bursts.spawn(slot.x, 1.0, state.dist, slot.color, 6, 0.35);
      }
      else if (e.type === 'nearMiss') {
        this.fovKick = Math.max(this.fovKick, 1.2);
        this.pull = { id: e.obstacle.id, t: 0, depth: this.focus };
      }
      else if (e.type === 'transform') this.fovKick = Math.max(this.fovKick, 2.5);
      else if (e.type === 'stomp' || e.type === 'lift') {
        // A mech's foot ahead (tuning.mechStomp, mechLift): stomped down, dust and grit thrown up and a jolt of the
        // camera the nearer it is; lifted off, a puff of dust.
        const x = this.laneToX(e.obstacle.lane);
        const big = e.obstacle.size;
        const dust = new THREE.Color(0x9a8f80);
        if (e.type === 'stomp') {
          // (the camera's jolt is the footfall's own: `footfalls`)
          this.bursts.spawn(x, 0.4, e.obstacle.d, dust, 10 * big, 0.6, { tall: 1.2 });
          this.bursts.debris(x, 0.3, e.obstacle.d, dust, Math.round(30 * big), 14, 0.14 * big, false);
          this.bursts.spawn(x, 0.2, e.obstacle.d, live.hazard.color.clone(), 4 * big, 0.25);
        } else this.bursts.spawn(x, 0.3, e.obstacle.d, dust, 5 * big, 0.5);
      }
      else if (e.type === 'smash' && e.obstacle.cone?.of === 'market') {
        // A market stall ploughed through (Ed, 2026-12-10, question 597: markets "aren't solid"): a light shake and no jolt
        // of the view; produce, crates and awning cloth thrown ahead with the bikes, and a little of the stall's bulbs' light.
        this.shake = Math.max(this.shake, 0.12);
        const x = this.laneToX(e.obstacle.lane);
        const d = e.obstacle.d;
        for (const [colour, count, size] of MARKET_DEBRIS) this.bursts.debris(x, 0.9, d, colour, count, state.speed * 1.05, size, false);
        const cloth = obstacleDebris(e.obstacle);
        if (cloth) this.bursts.debris(x, 1.8, d, cloth, 6, state.speed * 0.9, 0.16, false);
        this.bursts.spawn(x, 1.6, d, MARKET_BULB, 3, 0.2, { follow: true });
      } else if (e.type === 'smash' && e.obstacle.cone) {
        // A column's piece (tuning.coneEvery): cones eight or so a second, a jam's cars or a platoon's tanks four or five: a
        // small flash in the bike's colour and chunks of it flung ahead (more and bigger for a vehicle), no white flash or
        // pillar of fire (a strobe at that rate), the camera barely shaken.
        const vehicle = e.obstacle.cone.of !== 'cones';
        this.shake = Math.max(this.shake, vehicle ? 0.35 : 0.22);
        this.fovKick = Math.max(this.fovKick, vehicle ? 3.5 : 2.5);
        const x = this.laneToX(e.obstacle.lane) + columnShift(e.obstacle);
        this.bursts.spawn(x, 0.8, e.obstacle.d, primeColor(e.prime), vehicle ? 6.5 : 4.5, 0.25, { follow: true });
        this.bursts.debris(x, 0.6, e.obstacle.d, WRECKAGE, vehicle ? 16 : 8, state.speed * 1.1, vehicle ? 0.16 : 0.1);
        const chunks = obstacleDebris(e.obstacle);
        if (chunks) this.bursts.debris(x, 0.7, e.obstacle.d, chunks, vehicle ? 18 : 12, state.speed * 1.05, vehicle ? 0.22 : 0.2, false);
      } else if (e.type === 'smash' && burnsThrough(e.obstacle, state.score)) {
        this.burnThrough(e.obstacle, state);
      } else if (e.type === 'smash') {
        const big = e.obstacle.size;
        this.shake = Math.max(this.shake, 0.5 + 0.22 * big);
        this.fovKick = Math.max(this.fovKick, 4 + 2 * big);
        const x = this.laneToX(e.obstacle.lane);
        const c = WRECKAGE;
        const mine = primeColor(e.prime);
        // A flash, a pillar of fire, and wreckage thrown forward with the bikes (no shock rings on the road: Ed, 2026-12-08).
        this.bursts.spawn(x, 1.2, e.obstacle.d, c, 11 * big, 0.4);
        this.bursts.spawn(x, 1.0, e.obstacle.d, mine, 7 * big, 0.3, { follow: true });
        this.bursts.spawn(x, 2.0, e.obstacle.d, c, 5 * big, 0.55, { tall: 2.4 });
        this.bursts.debris(x, 0.8, e.obstacle.d, c, Math.round(26 * big), state.speed * 1.15, 0.16 * big);
        this.bursts.debris(x, 1.4, e.obstacle.d, mine, Math.round(8 * big), state.speed * 0.8, 0.09 * big);
        // And chunks of whatever it was: painted panels, metal, glass.
        const chunks = obstacleDebris(e.obstacle);
        if (chunks) this.bursts.debris(x, 1.0, e.obstacle.d, chunks, Math.round(14 * big), state.speed * 1.0, 0.22 * big, false);
        // An enemy rider you ram goes down and slides.
        this.wipeOutRider(e.obstacle, state.speed * 0.8, state);
      } else if (e.type === 'wallCleared') {
        // The whole wall comes down: every part left standing breaks up, wreckage and torn hazard
        // panels thrown forward (no shock ring across the road: Ed, 2026-12-08, "expanding circles under a smash, please remove"). (The bikes' own smashes have
        // already flashed: no more flashes, so the bikes stay in sight.)
        // (burnt through, on a phase bike or later: a lighter jolt and no jump of the view, Ed's "no motion stop")
        const burnt = state.score >= BURN_FROM;
        this.shake = Math.max(this.shake, burnt ? 0.3 : 1.1);
        if (!burnt) this.fovKick = Math.max(this.fovKick, 9);
        const hazard = live.hazard.color.clone();
        const mid = this.laneToX(state.leadX + state.facing * (state.factors.length - 1) * 0.5);
        for (const o of e.rest) {
          const x = this.laneToX(o.lane);
          const big = o.size;
          this.bursts.debris(x, 0.8, o.d, WRECKAGE, Math.round(12 * big), state.speed * 1.1, 0.15 * big, false);
          this.bursts.debris(x, 0.6, o.d, hazard, 10, state.speed * 0.9, 0.12, false);
          const chunks = obstacleDebris(o);
          if (chunks) this.bursts.debris(x, 1.0, o.d, chunks, Math.round(10 * big), state.speed, 0.2 * big, false);
        }
        // The panels behind the parts the bikes smashed go too.
        this.bursts.debris(mid, 0.5, e.wall.d, hazard, 12 * e.smashed, state.speed * 1.2, 0.14, false);
      } else if (e.type === 'hit' && e.obstacle.kind === 'pole') {
        // A pole in hyperspace (Ed, 2026-12-08: "the sound and effect of crashing into a pole should be different,
        // something more 'laser beam' like"): no wreckage; the pole sears white-hot its whole height, a beam of its light
        // stands up where the bike was, and the rider's light scatters.
        this.hitPrimes.add(e.prime);
        if (e.lostBike) this.lostPrimes.add(e.prime);
        const slot = this.slots.find((s) => s.number === e.prime);
        this.poleSear(slot ? slot.x : this.laneToX(e.obstacle.lane), e.obstacle, state.speed, e.lostBike ? 1 : 0.7);
      } else if (e.type === 'hit') {
        this.shake = Math.max(this.shake, 1.0);
        this.fovKick = Math.max(this.fovKick, 5);
        this.hitPrimes.add(e.prime);
        if (e.lostBike) this.lostPrimes.add(e.prime);
        // A rider that hits you goes down too.
        this.wipeOutRider(e.obstacle, e.obstacle.v, state);
        const slot = this.slots.find((s) => s.number === e.prime);
        const x = slot ? slot.x : this.laneToX(e.obstacle.lane);
        const c = primeColor(e.prime);
        this.bursts.spawn(x, 1.0, e.obstacle.d, c, e.lostBike ? 12 : 9, 0.5);
        this.bursts.spawn(x, 1.6, e.obstacle.d, WRECKAGE, 6, 0.6, { tall: 2.2 });
        // (no ring on the ground: Ed, 2026-12-15, "remove ground circles on collisions with obstacles")
        this.bursts.debris(x, 0.8, e.obstacle.d, c, e.lostBike ? 30 : 18, state.speed * 0.6, 0.15);
        this.bursts.debris(x, 0.6, e.obstacle.d, WRECKAGE, 14, state.speed * 0.9, 0.12);
      } else if (e.type === 'jump' && e.ramp.ring) {
        // Through a ring row's last ring (hyperspace): the +1 with no flight, in a flash of the ramp's light round each bike,
        // and the last ring's light bursting outward round them (Ed, 2026-12-08: "some kind of effect when you go through
        // the last one"; rings.ts).
        // (in the puzzle field the circle's own blue, so the bikes' flash matches the circle they filled: Ed, 2026-12-09)
        const c = e.ramp.span && e.ramp.span > 1 ? this.puzzleBlue.clone() : rampColor();
        for (const b of e.bikes) {
          const slot = this.slots[b.index];
          if (!slot) continue;
          this.bursts.spawn(slot.x, 1.2, e.ramp.d, c, 8, 0.45, { follow: true });
          this.bursts.ring(slot.x, e.ramp.d, c, 9, 0.5);
        }
        this.rings.burst(this.laneToX(rowMid(e.ramp)), e.ramp.id, sidesOf(e.ramp), ringScale(e.ramp.span));
        this.fovKick = Math.max(this.fovKick, 5);
      } else if (e.type === 'jump') {
        // Off the lip: each bike in the ramp's lane takes off, in a spray of the ramp's light.
        const c = rampColor();
        const lone = isLoneJump(e.bikes) && look.jumpTricks > 0;
        for (const b of e.bikes) {
          const slot = this.slots[b.index];
          if (!slot) continue;
          slot.jumpT = 0;
          slot.touchT = -1;
          // A pack takes the ramp one rider after another, each as it reaches the lip (packs jump plain).
          slot.packT = b.riders > 1 ? 0 : -1;
          // One rider alone over the ramp does a trick (packs and anything else jump plain).
          slot.trick = lone ? chooseTrick(e.ramp.id, this.t.rampAirTime, slot.pack[0]?.bike.hasLegs ?? false, jumpReview.trick) : null;
          this.bursts.spawn(slot.x, 0.6, e.ramp.d, c, 5, 0.3, { follow: true });
          this.bursts.debris(slot.x, 0.9, e.ramp.d, c, 14, state.speed * 0.9, 0.06);
        }
        this.fovKick = Math.max(this.fovKick, 3);
      } else if (e.type === 'land') {
        // Touchdown: harder the bigger the jump, with sparks off the tyres and a kick of the camera to match.
        const slot = this.slots[e.index];
        const h = Math.max(0, look.jumpHeight);
        this.shake = Math.max(this.shake, 0.3 + 0.45 * h);
        this.fovKick = Math.max(this.fovKick, 2.5 * h);
        if (slot) {
          this.bursts.debris(slot.x, 0.1, state.dist, SPARK, Math.round(12 + 18 * h), state.speed * 0.4, 0.05);
          if (h > 0.3) this.bursts.debris(slot.x, 0.25, state.dist, WRECKAGE, Math.round(6 * h), state.speed * 0.3, 0.08);
        }
      } else if (e.type === 'crash') {
        this.shake = 1.5;
        this.crashTime = state.time;
        this.wipeShot = true;
        this.swingBackT = -1;
        this.sideAimSet = false;
        // The side shot goes to the side of the road with more room.
        const x = this.laneToX(state.leadX);
        const roomRight = this.laneToX(state.roadRight) - x;
        const roomLeft = x - this.laneToX(state.roadLeft);
        this.sideSign = roomRight >= roomLeft ? 1 : -1;
        if (e.obstacle?.kind === 'pole') {
          // Into a pole (hyperspace): the laser's sear, bigger, and no wreckage thrown (poleSear).
          this.poleSear(x, e.obstacle, state.speed, 1.5);
          continue;
        }
        // One big blast, though no longer one that whites out the screen (Ed, 2026-12-06): the size of
        // a smash's flash or smaller, with a dimmer core, so the wreck and the road stay in sight through it.
        // (It goes off right in front of the camera, nearer than any smash, so it is smaller than a smash's.)
        this.bursts.spawn(x, 1.5, state.dist, WRECKAGE, 8, 0.6, { core: 0.5 });
        this.bursts.spawn(x, 2.5, state.dist, WRECKAGE, 4.5, 0.8, { tall: 3, core: 0.45 });
        // No ring of light across the road at the crash (Ed, 2026-12-06).
        this.bursts.debris(x, 1.0, state.dist, WRECKAGE, 50, state.speed * 0.7, 0.2);
      } else if (e.type === 'respawn') {
        // One long run: a new 2 rides in and leaps over the wreck (its slot is made in the next frame).
        this.crashTime = -1;
        this.leapPending = true;
      } else if (e.type === 'landed') {
        if (this.wipeShot) {
          // The new 2 is down: the camera eases back behind it.
          this.wipeShot = false;
          this.swingBackT = 0;
          this.swingFrom = this.swing;
        }
        const slot = this.slots[0];
        this.shake = Math.max(this.shake, 0.7);
        this.fovKick = Math.max(this.fovKick, 3);
        if (slot) {
          // No ring of light on the road where it lands (Ed, 2026-12-06): sparks and a jolt are enough.
          this.bursts.debris(slot.x, 0.15, state.dist, SPARK, 24, state.speed * 0.5, 0.06);
        }
      }
    }
  }

  /**
   * The new 2 riding in before its leap (drawing only: in the rules it arrives at the respawn). Over the
   * last APPROACH_TIME seconds of the wait it rides up from behind in the wreck's line, speeding up, its
   * front wheel coming up, to reach the leap's start just as the rules bring it in, at the leap's speed;
   * then the formation's own new 2 takes over from exactly there.
   */
  private rideIncoming(state: SimState, alpha: number, dist: number, dt: number): void {
    // The ride-up before the leap is no longer drawn (Ed, 2026-12-08): the take-off is never seen, the new 2
    // comes into the picture already in the air (unseenFrom). Kept off rather than taken out, for its sound's timing.
    if (RIDE_UP_SHOWN === false || state.alive || !this.wipeShot || state.respawnIn > APPROACH_TIME) {
      this.dropIncoming();
      return;
    }
    if (!this.incoming) {
      const bike = this.getBike(2, 'random', eraOf(2));
      const root = new THREE.Group();
      root.add(bike.group);
      this.scene.add(root);
      this.incoming = { bike, root, z: 0, x: 0 };
    }
    const inc = this.incoming;
    const r = Math.max(0, state.respawnIn - alpha * STEP);
    const wreck = this.wrecks.nearest(dist);
    // Where and how fast the leap will start (as the formation's new 2 works it out at the respawn).
    const from = Math.max(LEAP_FROM, (wreck ? dist - wreck.d : 0) + LEAP_FROM);
    const v0 = (2 * from) / Math.max(0.1, this.t.leapTime);
    inc.z = from + v0 * r - 0.5 * APPROACH_ACCEL * r * r;
    inc.x = wreck ? wreck.x : this.laneToX(state.lead);
    const v = Math.max(0, v0 - APPROACH_ACCEL * r);
    const pitch = LEAP_WHEELIE * THREE.MathUtils.smoothstep(WHEELIE_RISE - r, 0, WHEELIE_RISE);
    inc.root.position.set(inc.x, this.lift(dist - inc.z) + WHEELIE_PIVOT * Math.sin(pitch), inc.z);
    inc.root.rotation.set(pitch, 0, 0);
    const b = inc.bike;
    for (let w = 0; w < 2; w++) b.wheels[w].rotation.z -= ((v + state.speed) * dt) / b.wheelRadii[w];
  }

  /**
   * How far behind (metres, at least `from`) a leap must take off for the camera not to see the take-off:
   * the first distance back, in steps of 4 m up to UNSEEN_MAX, where the bike's place on the road is outside
   * the camera's view (as last placed).
   */
  private unseenFrom(slot: Slot, x: number, from: number): number {
    const parent = slot.root.parent ?? this.scene;
    parent.updateMatrixWorld();
    this.camera.updateMatrixWorld();
    this.unseenMat.multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse);
    this.unseenFrustum.setFromProjectionMatrix(this.unseenMat);
    for (let z = from; z < UNSEEN_MAX; z += 4) {
      this.unseenSphere.center.set(x, 0.8, z).applyMatrix4(parent.matrixWorld);
      this.unseenSphere.radius = 1.6;
      if (!this.unseenFrustum.intersectsSphere(this.unseenSphere)) return z;
    }
    return UNSEEN_MAX;
  }
  private unseenMat = new THREE.Matrix4();
  private unseenFrustum = new THREE.Frustum();
  private unseenSphere = new THREE.Sphere();

  private dropIncoming(): void {
    if (!this.incoming) return;
    this.putBike(this.incoming.bike);
    this.incoming.root.removeFromParent();
    this.incoming = null;
  }

  /**
   * The side shot of a wipeout (Ed, 2026-12-06): the camera stands off to one side of the action, the
   * wreck and then the new 2 riding in and leaping over it, and watches from there until the new 2 has
   * landed. `w` (0..1) blends from the rig's camera to the side camera, round an arc, not across a
   * straight line. Moves `camPos` and `aim`, and returns the angle of view.
   */
  private sideShot(state: SimState, dist: number, camPos: THREE.Vector3, aim: THREE.Vector3, fov: number,
    w: number, orbit: number, tall: number, dt: number): number {
    const wreck = this.wrecks.nearest(dist);
    const wz = wreck ? -(wreck.d - dist) : 0;
    const wx = wreck ? wreck.x : this.laneToX(state.leadX);
    // What it looks at: the wreck; then halfway between it and the new 2 as the new 2 rides in and leaps;
    // then the new 2.
    const lead = this.slots[0];
    let fx = wx;
    let fz = wz;
    if (this.incoming) fz = (this.incoming.z + wz) / 2;
    else if (state.alive && lead) {
      fx = lead.x;
      const lz = lead.root.position.z;
      // (The leap now takes off out of sight, far back: the aim does not follow it there, or it would be seen.)
      fz = (lead.leapT ?? -1) >= 0 && wreck ? (Math.min(lz, wz + LEAP_FROM) + wz) / 2 : lz;
    }
    const goal = this.sideTarget.set(fx, SIDE_LOOK_Y + this.lift(dist - fz), fz);
    if (!this.sideAimSet) {
      this.sideAim.copy(goal);
      this.sideAimSet = true;
    } else this.sideAim.lerp(goal, Math.min(1, dt * 4));
    // Where it stands: off to the side with more room, as far round as the road leaves room for.
    let range = THREE.MathUtils.lerp(SIDE_RANGE[0], SIDE_RANGE[1], tall);
    let angle = Math.max(0.3, cinematic.sideAngle + orbit);
    const edge = this.sideSign > 0
      ? this.laneToX(state.roadRight) + this.lane / 2 + SIDE_KERB
      : this.laneToX(state.roadLeft) - this.lane / 2 - SIDE_KERB;
    const room = Math.max(1, Math.abs(edge - this.sideAim.x));
    // Short of room it first comes round less far (keeping its distance, so the action stays in frame,
    // which matters most on a tall screen), and only then comes closer.
    if (range * Math.sin(angle) > room) angle = Math.max(0.55, Math.asin(Math.min(1, room / range)));
    if (range * Math.sin(angle) > room) range = Math.max(6, room / Math.sin(angle));
    const height = SIDE_HEIGHT + tall * 0.8 - SIDE_LOOK_Y;
    // Round an arc from the rig's camera to the side camera.
    const u = w * w * (3 - 2 * w);
    this.sideW = u;
    const dx = camPos.x - aim.x;
    const dy = camPos.y - aim.y;
    const dz = camPos.z - aim.z;
    const fromAngle = Math.atan2(dx, dz);
    let turn = this.sideSign * angle - fromAngle;
    turn = Math.atan2(Math.sin(turn), Math.cos(turn));
    const a = fromAngle + turn * u;
    const r = THREE.MathUtils.lerp(Math.hypot(dx, dz), range, u);
    aim.lerp(this.sideAim, u);
    camPos.set(aim.x + r * Math.sin(a), aim.y + THREE.MathUtils.lerp(dy, height, u), aim.z + r * Math.cos(a));
    return THREE.MathUtils.lerp(fov, THREE.MathUtils.lerp(SIDE_FOV[0], SIDE_FOV[1], tall), u);
  }

  /** If that obstacle was an enemy rider, turn it into a sliding wreck. */
  private wipeOutRider(o: Obstacle, speed: number, state: SimState): void {
    if (o.kind !== 'rider') return;
    const taken = this.obstacles.surrenderRider(o.id);
    if (!taken) return;
    // Thrown away from the middle of your formation.
    const side = taken.x >= this.laneToX(state.leadX + state.facing * (state.factors.length - 1) * 0.5) ? 1 : -1;
    // (Its height above the road under it: it was drawn on the road, which may be a side road's ramp.)
    this.wrecks.add(taken.bike, taken.x, taken.y - this.lift(o.d), o.d, speed, side);
  }

  /** Turn one bike of a pack into a sliding wreck. */
  private wreckRider(slot: Slot, rider: Rider, state: SimState, side: number): void {
    // A figure of light (hyperspace) is no machine to wreck: it is obliterated, in a glittering flash of pure energy.
    if (rider.bike.spec.era === 'figure') {
      this.obliterate(slot, rider, state);
      return;
    }
    const bike = rider.bike;
    bike.group.removeFromParent();
    bike.group.position.set(0, 0, 0);
    bike.group.rotation.x = 0;
    bike.setAssembly(1);
    bike.group.scale.setScalar(bike.spec.scale);
    if (rider.old) this.putBike(rider.old);
    this.dropTrail(rider.trail);
    // The model is the wreck's now: a fresh one is built if that prime comes back.
    // It goes over from wherever it was: on the road, in the air over a ramp, or falling off a broken deck.
    const d = state.dist - rider.oz;
    this.wrecks.add(bike, slot.x + rider.ox, slot.air + (rider.airY ?? 0) - this.lift(d), d, state.speed, side);
  }

  private readonly glitterCol = new THREE.Color();

  /**
   * A figure of light lost (Ed, 2026-12-08: "light riders hitting poles should be obliterated in a 'pure energy' kind of way
   * instead of a physical collision; a glittering flash and a new sound"): no wreck, nothing tumbling or sliding; the
   * figure is gone at once in a white-hot flash in its own colour, and bursts into a cloud of glittering motes of its
   * light, thrown out all round and carried on with the bikes' speed, streaming past and falling behind as they fade.
   * (The sound, on a pole: Sfx.poleCrash, explosive glass and the power going down, from the audio's own events.)
   */
  private obliterate(slot: Slot, rider: Rider, state: SimState): void {
    const c = this.glitterCol.copy(livePrime(slot.number).color);
    const x = slot.x + rider.ox;
    const y = slot.air + (rider.airY ?? 0) + 1.0;
    const d = state.dist - rider.oz;
    this.retire(rider);
    // the flash, carried with the bikes so it is seen at any speed: its colour round a white-hot core
    this.bursts.spawn(x, y, d, c, 6, 0.32, { follow: rider.oz < 3, core: 2.6 });
    this.bursts.spawn(x, y, d, WHITE_LIGHT, 2.5, 0.16, { follow: rider.oz < 3, core: 3 });
    // the glitter: tiny glowing motes of its colour and of white, thrown out round it at about the bikes' own speed
    this.bursts.debris(x, y - 0.4, d, c, 64, state.speed * 1.15, 0.07, true);
    this.bursts.debris(x, y - 0.2, d, WHITE_LIGHT, 30, state.speed * 1.1, 0.05, true);
  }

  /** Turn every bike in a lane into sliding wrecks. */
  private wipeOutSlot(slot: Slot, state: SimState, side: number): void {
    slot.pack.forEach((r, k) => {
      if (r.leave >= 0) this.retire(r);
      else this.wreckRider(slot, r, state, slot.pack.length > 1 ? (k % 2 ? 1 : -1) : side);
    });
    slot.pack = [];
    slot.root.visible = false;
    slot.under.visible = false;
    this.spareRoots.push({ root: slot.root, label: slot.label, under: slot.under });
  }

  /** Whether the road as drawn takes the branch that comes down at the fork at `forkD`. */
  private onDrop(road: readonly RoadSegment[], forkD: number): boolean {
    const k = road.findIndex((r) => r.d === forkD);
    return k >= 0 && (k === 0 || road[k].level < road[k - 1].level);
  }

  /** Metres the lead bike has fallen off the broken deck it is going over, until a little after it lands; 0 otherwise. */
  private fallenNow(roads: { road: RoadSegment[]; aux: AuxRoad[] }, dist: number, leadLane: number): number {
    for (const [forkD, p] of this.drops) {
      const edge = p.edge + laneJag(leadLane, forkD) * DROP.skew;
      if (p.morph < 1 || dist < edge || dist > edge + p.length + 90 || !this.onDrop(roads.road, forkD)) continue;
      return Math.max(0, roadElevation(roads.road, p.edge - 0.01, roads.aux, this.drops) - this.elevation);
    }
    return 0;
  }

  /** Where to draw the broken deck in view (the nearest ahead), relative to the bikes. */
  private placeDrop(roads: { road: RoadSegment[]; aux: AuxRoad[] }, dist: number): DropPlace | null {
    let best: [number, DropPlan] | null = null;
    for (const [forkD, p] of this.drops) {
      if (p.edge < dist - 90 || p.edge > dist + 470 || p.left === undefined || p.right === undefined) continue;
      if (!best || p.edge < best[1].edge) best = [forkD, p];
    }
    if (!best) return null;
    const [forkD, p] = best;
    const left = p.left!;
    const right = p.right!;
    // On your road, or the branch you are not lined up for (which may be bending away).
    let x = this.laneToX((left + right) / 2);
    let deck: number;
    const split = roads.aux.find((a) => a.kind === 'split' && a.d === forkD && a.level < a.fromLevel);
    if (split && !this.onDrop(roads.road, forkD)) {
      const away = this.world.awayShift(split, p.edge);
      if (away === null) return null;
      x += away;
      deck = sideRoadElevation(split, p.edge - 0.01, this.drops);
    } else deck = roadElevation(roads.road, p.edge - 0.01, roads.aux, this.drops);
    // The far side of the span: the joining road on the deck's level, where it runs over the branch that drops.
    let far: DropPlace['far'] = null;
    const join = roads.aux.find((a) => a.kind === 'join' && a.fork?.d === forkD && a.level === a.fork.level && a.left <= right + 0.5 && a.right >= left - 0.5);
    if (join) {
      const D = farSide(p);
      const away = this.world.awayShift(join, D);
      // The road below it: the branch that drops, shifted across the road there if it is bending away (not yours).
      const shift = split && !this.onDrop(roads.road, forkD) ? this.world.awayShift(split, D) ?? 0 : 0;
      if (away !== null) {
        far = {
          x: this.laneToX((join.left + join.right) / 2) + joinDrift(join.d - D) * join.side + away,
          y: sideRoadElevation(join, D, this.drops) - this.elevation,
          z: -(D - dist),
          width: (join.right - join.left + 1) * this.lane + 1.4,
          below: { left: this.laneToX(left) - this.lane / 2 + shift, right: this.laneToX(right) + this.lane / 2 + shift },
        };
      }
    }
    return { forkD, plan: p, left, right, x, y: deck - this.elevation, z: -(p.edge - dist), far };
  }

  /** Whether any rider but `me` is trailing the pipe, or about to (only one at a time: Ed, 2026-12-09). */
  private pipeInUse(me: unknown): boolean {
    for (const slot of this.slots) for (const r of slot.pack) if (r !== me && (r.want.pipe > 0 || r.pose.pipe > 0.05)) return true;
    return false;
  }

  /**
   * Where an obstacle is drawn: across the road, and up in the air if it is on a side road climbing away.
   * On the branch you did not take it goes where that branch bends away, and out of sight with it.
   */
  private placeObstacle = (o: Obstacle): { x: number; y: number; hidden?: boolean } => {
    // (a column's cones zigzag across their lane: drawing only, coneColumns.ts)
    const x = this.laneToX(o.lane) + (o.cone ? columnShift(o) : 0);
    const a = otherBranchOf(this.branchState, this.sideRoads, o);
    if (a) {
      const away = this.world.awayShift(a, o.d);
      return { x: x + (away ?? 0), y: sideRoadElevation(a, o.d, this.drops) - this.elevation, hidden: away === null };
    }
    return { x, y: this.lift(o.d) };
  };

  // --- Formation --------------------------------------------------------------

  private takeRoot() {
    const spare = this.spareRoots.pop();
    if (spare) {
      spare.root.visible = true;
      return spare;
    }
    const root = new THREE.Group();
    root.name = 'bike';
    const label = makeLabel(1.05);
    // (stretched along a long pack's length: a few segments, to lie on the road as it slopes)
    const under = makeGroundGlow(this.glowTex, 0xffffff, 2.2, 4.0, 1, 6);
    under.name = 'glow under a bike';
    root.add(label);
    this.scene.add(root, under);
    return { root, label, under };
  }

  private releaseSlot(slot: Slot): void {
    for (const r of slot.pack) this.retire(r);
    slot.pack = [];
    slot.root.visible = false;
    slot.under.visible = false;
    this.spareRoots.push({ root: slot.root, label: slot.label, under: slot.under });
  }

  private getBike(prime: number, head: 'random' | 'defer', era: Era = this.era): Bike {
    // (the pool's own bikes first, as they always were taken, and only then one built ahead, which stands in for a bike
    // built now: so the riders come out of the pool as they did before anything was built ahead)
    const list = this.bikePool.get(bikeKey(prime, era));
    let pooled: Bike | undefined;
    if (list?.length) {
      let i = list.length - 1;
      while (i >= 0 && this.builtAhead.has(list[i])) i--;
      pooled = list.splice(i >= 0 ? i : list.length - 1, 1)[0];
    }
    // (the one being built ahead, if it is this very bike: finished now, the rest of its build in this frame, and not a
    // second one built whole beside it)
    if (!pooled && this.aheadJob && this.aheadJob.key === bikeKey(prime, era)) {
      const job = this.aheadJob;
      this.aheadJob = null;
      pooled = aside(() => {
        for (;;) {
          const step = job.run.next();
          if (step.done) return step.value;
        }
      });
    }
    const bike = pooled ?? bikeForPrime(prime, era, true, head === 'defer' ? null : undefined);
    this.primeOfBike.set(bike, prime);
    recolourBike(bike, prime);
    // A bike from the pool was out of the scene, so the number cache may have freed its jacket's texture: put it on again.
    if (pooled) bike.setJacket(String(prime), livePrime(prime).baseColor);
    this.builtAhead.delete(bike);
    return bike;
  }

  /** Hand a bike model back, ready to be used again. */
  private putBike(bike: Bike): void {
    this.builtAhead.delete(bike);
    bike.group.removeFromParent();
    bike.group.position.set(0, 0, 0);
    bike.setAssembly(1);
    bike.setPose(REST);
    bike.group.rotation.set(0, 0, 0);
    bike.group.scale.setScalar(bike.spec.scale);
    // A jumped bike's number comes off its jacket before the model is used again.
    const own = this.primeOfBike.get(bike) ?? 0;
    if (own) bike.setJacket(String(own), livePrime(own).baseColor);
    const prime = this.primeOfBike.get(bike) ?? 0;
    const key = bikeKey(prime, bike.spec.era);
    const spare = this.bikePool.get(key) ?? [];
    // A key being built ahead for (the coming era's) keeps what the prebuild wants; any other, two at most: each
    // pooled bike holds a whole bike on the graphics card (Ed's iPhone crash of 2026-12-09: 31 pooled).
    const wanted = this.prebuilding ? this.prebuildWant.find((w) => bikeKey(w.prime, w.era) === key) : undefined;
    const most = wanted ? Math.max(POOL_EACH, Math.min(PREBUILD_MOST, wanted.n)) : POOL_EACH;
    if (spare.length >= most) bike.dispose();
    else spare.push(bike);
    this.bikePool.set(key, spare);
    // Keep the pool small: forget primes that are not on the road, and eras the formation is not in.
    if (this.bikePool.size > POOL_KEYS) {
      const inUse = new Set([
        ...this.slots.map((sl) => bikeKey(sl.prime, this.era)),
        ...(this.prebuilding ? this.prebuildWant.map((w) => bikeKey(w.prime, w.era)) : []),
      ]);
      for (const [p, list] of this.bikePool) {
        if (inUse.has(p)) continue;
        list.forEach((b) => b.dispose());
        this.bikePool.delete(p);
      }
    }
  }

  private takeTrail(color: THREE.Color): Trail {
    let trail = this.spareTrails.pop();
    if (!trail) {
      trail = new Trail(0xffffff);
      trail.mesh.name = 'trail';
      this.scene.add(trail.mesh);
    }
    trail.reset();
    trail.setColor(color.getHex());
    trail.mesh.visible = true;
    return trail;
  }

  private dropTrail(trail: Trail): void {
    trail.mesh.visible = false;
    this.spareTrails.push(trail);
  }

  /** A rider has gone: hand back its models and its trail. */
  private retire(r: Rider): void {
    this.putBike(r.bike);
    if (r.old) this.putBike(r.old);
    r.old = null;
    this.dropTrail(r.trail);
  }

  private makeRider(slot: { root: THREE.Group }, prime: number, k: number, n: number, pop: number): Rider {
    const bike = this.getBike(prime, 'defer');
    const head = Math.floor(Math.random() * 1e9);
    bike.setHead(head);
    const at = packPlace(k, n, bike.spec.scale, this.lane / this.t.laneWidth, packColumns(prime, bike.spec.scale, this.lane / this.t.laneWidth));
    slot.root.add(bike.group);
    return {
      bike, ox: at.x, oz: at.z, pop, leave: -1, old: null, morph: 1,
      trail: this.takeTrail(livePrime(prime).color), phase: Math.random() * 100,
      pose: { ...REST }, want: { ...REST }, shiftIn: Math.random() * 2, head,
      lag: 0, lagSpeed: 0, hold: 0, lean: 0, apart: 0, jacket: String(prime),
    };
  }

  /**
   * Bring a lane's pack to n bikes of a prime.
   * - Bikes already there stay; if the prime has changed, each changes into the new machine where it is.
   * - Extra ones ride up from behind.
   * - Surplus ones drop back, or wipe out if the pack was hit.
   */
  private setPack(slot: Slot, prime: number, n: number, hit: boolean, state: SimState): void {
    const staying = slot.pack.filter((r) => r.leave < 0);
    if (prime !== slot.prime) {
      for (const r of staying.slice(0, n)) {
        if (r.old) this.putBike(r.old);
        r.old = r.bike;
        r.old.setAssembly(1);
        r.morph = 0;
        r.bike = this.getBike(prime, 'defer');
        r.jacket = String(prime);
        r.bike.setHead(r.head);
        r.bike.setAssembly(0);
        slot.root.add(r.bike.group);
        r.trail.setColor(livePrime(prime).color.getHex());
      }
    }
    for (let k = staying.length; k < n; k++) slot.pack.push(this.makeRider(slot, prime, k, n, 0));
    for (let k = staying.length - 1; k >= n; k--) {
      const r = staying[k];
      if (hit) {
        slot.pack.splice(slot.pack.indexOf(r), 1);
        this.wreckRider(slot, r, state, r.ox >= 0 ? 1 : -1);
      } else r.leave = 0;
    }
    slot.prime = prime;
    slot.power = n;
    slot.bike = slot.pack.find((r) => r.leave < 0)!.bike;
  }

  /**
   * The era follows the whole number (Ed, 2026-12-08, question 496): when it changes, every bike of the
   * formation changes machine together where it rides, the old one flying apart as the new one flies
   * together (the change of machine on a swipe), each rider a beat after the one nearer the middle so the
   * change ripples across rather than popping. A number hovering at a boundary never flickers (nextEra).
   */
  private followEra(state: SimState, dt: number): void {
    this.numberEra = nextEra(state.score, this.numberEra);
    this.obstacles.era = this.numberEra;
    // In hyperspace the bikes fade out and the riders are figures of light (Ed, question 497): from the moment
    // the formation's front crosses into the strip until it leaves it, and so never flickering.
    this.era = inHyperspace(state, state.dist) ? 'figure' : this.numberEra;
    // How far the figures lean: by the number, eased (no jumps).
    this.tilt += (figureTilt(state.score) - this.tilt) * Math.min(1, dt / TILT_EASE);
    // Figures of light hardly lean into a lane change (Ed, 2026-12-09: "Light riders should hardly lean at all when
    // changing lane"): every lane-change roll is scaled by FIGURE_LEAN while they are figures, eased in and out.
    this.leanScale += ((this.era === 'figure' ? FIGURE_LEAN : 1) - this.leanScale) * Math.min(1, dt * 3);
    // and how far past flat they have turned into streams of glittering light
    this.glitter += (figureGlitter(state.score) - this.glitter) * Math.min(1, dt / TILT_EASE);
  }

  /**
   * As the number nears an era's boundary (bikeLadder.ts eraAhead), build that era's bikes for the
   * formation's primes ahead of time, one a frame and only with room in the frame's build budget, so the
   * change itself takes them from the pool rather than building the whole formation in one frame. And at any
   * number, the bikes of the number one swipe up, AHEAD_MOST of them at most:
   * every change of number used to build its new primes' bikes in the frame of the swipe, 60 to 145 ms on Ed's
   * laptop (2026-12-15, question 657).
   */
  private prebuildEra(state: SimState, changed = false): void {
    this.prebuildSpent = 0;
    // In hyperspace: the bikes the riders will re-form into as they leave it, in the number's era.
    const era = this.era === 'figure' ? this.numberEra : eraAhead(state.score, this.era);
    // A jumped formation (a bike carrying a number its machine is not) is usually refactored next, a swipe up and
    // down that puts every bike back into its primes: those machines are built ahead too, so a long pack of 2s
    // (Ed's 4^16 refactored to 2^32, 2026-12-10) does not build every rider in the frame of the swipe.
    const refactor = this.era !== 'figure' && this.slots.some((sl) => sl.jumped);
    // (in hyperspace a swipe brings figures of light, built at once: they are cheap)
    const ahead = this.era !== 'figure';
    this.prebuilding = !!era || refactor || ahead;
    if (!this.prebuilding || !state.alive) return;
    // What to have ready: the formation's own primes in the coming era, and the bikes of the numbers one
    // swipe either way in the era each would bring (across a boundary every prime changes: 99 to 100).
    if (this.prebuildKey !== `${state.score}/${this.era}/${era}/${refactor}/${this.bikesHidden}`) {
      this.prebuildKey = `${state.score}/${this.era}/${era}/${refactor}/${this.bikesHidden}`;
      const want = new Map<string, { prime: number; era: Era; n: number; ahead?: boolean }>();
      const add = (prime: number, e: Era, n: number, ahead = false) => {
        const key = bikeKey(prime, e);
        const had = want.get(key);
        want.set(key, { prime, era: e, n: Math.max(n, had?.n ?? 0), ahead: ahead && (!had || !!had.ahead) });
      };
      // On the title card no bikes ride yet: the starting number's own are built now, so the frame Play is pressed takes
      // them from the pool (Ed, 2026-12-15, question 663: the first seconds after Play; that frame built its bike itself).
      if (this.bikesHidden && this.era !== 'figure') for (const f of state.factors) add(f.jumpedFrom ?? f.p, this.era, f.e);
      if (era) {
        for (const slot of this.slots) add(slot.prime, era, slot.power);
        for (const next of [state.score + 1, state.score - 1]) {
          // (in hyperspace a swipe brings figures of light, built at once: they are cheap)
          if (this.era === 'figure') continue;
          const e = nextEra(next, this.era);
          if (e === this.era || next < 2 || next > MAX_SCORE) continue;
          for (const f of factorise(next)) add(f.p, e, f.e);
        }
      }
      // (the refactored formation: the number's own primes, in the era it is in; those already ridden need no more)
      if (refactor) {
        const e = nextEra(state.score, this.era);
        for (const f of factorise(state.score)) {
          const riding = this.slots.filter((sl) => !sl.jumped && sl.prime === f.p && e === this.era).reduce((c, sl) => c + sl.power, 0);
          if (f.e > riding) add(f.p, e, f.e - riding);
        }
      }
      // (the number one swipe up, the way most swipes go, in the era it would bring: its primes past what the formation
      // already rides in that era, which stays as it is, and no more than AHEAD_MOST bikes; one swipe down builds at
      // the change, as before)
      if (ahead) {
        let room = AHEAD_MOST;
        for (const next of [state.score + 1]) {
          if (next < 2 || next > MAX_SCORE) continue;
          const e = nextEra(next, this.era);
          for (const f of factorise(next)) {
            const riding = e === this.era ? this.slots.filter((sl) => !sl.jumped && sl.prime === f.p).reduce((c, sl) => c + sl.power, 0) : 0;
            const n = Math.min(room, f.e - riding);
            if (n <= 0) continue;
            add(f.p, e, n, true);
            room -= n;
          }
        }
      }
      this.prebuildWant = [...want.values()];
    }
    // (never in the frame the formation changed: that frame has built or fetched its own bikes already)
    if (changed || this.buildRoom() < 1) return;
    // A bike under way: a few milliseconds more of it this frame (bike.ts, buildBikeSteps). Built whole in one frame, a
    // bike ahead was 10 to 20 ms of it, the commonest of the slow frames (issue #494).
    if (!this.aheadJob) {
      for (const w of this.prebuildWant) {
        const key = bikeKey(w.prime, w.era);
        const pool = this.bikePool.get(key) ?? [];
        if (pool.length >= Math.min(PREBUILD_MOST, w.n)) continue;
        // (head-less, as a bike built at the change is: the rider takes its own head when it rides, getBike and makeRider)
        this.aheadJob = { key, prime: w.prime, ahead: !!w.ahead, run: bikeForPrimeSteps(w.prime, w.era, true, null) };
        break;
      }
    }
    // (begun in the frame it is chosen, as when it was built whole: a bike takes the next paint as its build begins, and
    // the paints go round in the order the builds begin)
    if (this.aheadJob) {
      const job = this.aheadJob;
      const t0 = budgetNow();
      const p0 = perfStart();
      // (all of it aside: nothing drawn on the run's random numbers, so what is on the screen is as without it)
      const bike = aside(() => {
        for (;;) {
          const step = job.run.next();
          if (step.done) {
            recolourBike(step.value, job.prime);
            return step.value;
          }
          if (budgetNow() - t0 >= AHEAD_SLICE) return null;
        }
      });
      perfEnd(p0, 'bike ahead');
      this.prebuildSpent = budgetNow() - t0;
      if (!bike) return;
      this.aheadJob = null;
      if (job.ahead) this.builtAhead.add(bike);
      this.primeOfBike.set(bike, job.prime);
      const pool = this.bikePool.get(job.key) ?? [];
      pool.push(bike);
      this.bikePool.set(job.key, pool);
      return;
    }
  }

  /**
   * Every rider still on a machine of another era changes into this era's, where it rides (a rider whose
   * prime changed at the same swipe already has: syncFormation builds new bikes in the new era).
   */
  private restyle(): void {
    let k = 0;
    for (const slot of this.slots) {
      for (const r of slot.pack) {
        if (r.leave >= 0 || r.bike.spec.era === this.era || r.eraWait !== undefined) continue;
        // (each rider a beat after the one before, ERA_RIPPLE apart: its machine changes, and is built, at its turn)
        r.eraWait = ERA_RIPPLE * k++;
        if (r.eraWait <= 0) this.changeEra(slot, r);
      }
    }
  }

  /** A rider's turn has come: its machine changes into this era's where it rides, the old one flying apart. */
  private changeEra(slot: Slot, r: Rider): void {
    r.eraWait = undefined;
    if (r.leave >= 0 || r.bike.spec.era === this.era) return;
    if (r.old) this.putBike(r.old);
    r.old = r.bike;
    r.old.setAssembly(1);
    // Into hyperspace each machine streams away into light, tail first, over about a second, as the
    // rider gathers out of light; out of it the machine flies together round the rider.
    r.morphTime = this.era === 'figure' ? STREAM_TIME : MORPH_TIME;
    r.stream = this.era === 'figure' && !!r.old.streamAway;
    r.morph = 0;
    r.bike = this.getBike(slot.prime, 'defer');
    r.bike.setHead(r.head);
    r.bike.setAssembly(0);
    // (a new bike wears its own prime: a jumped bike's number goes back on)
    const wore = r.jacket;
    r.jacket = String(slot.prime);
    if (wore !== r.jacket) this.putJacket(slot, r, slot.shown);
    slot.root.add(r.bike.group);
    const front = slot.pack.find((x) => x.leave < 0);
    if (front) slot.bike = front.bike;
  }

  /**
   * Match the drawn bikes to the state's prime factors, lane by lane:
   * - a lane that stays occupied changes its bike on the spot;
   * - a lane that becomes occupied gets a bike riding up from behind;
   * - a lane that empties has its bike drop back;
   * - a destroyed bike wipes out.
   */
  private syncFormation(state: SimState, leadX: number): boolean {
    // On the title card no bikes are drawn; when they come back, the first leaps in (below).
    if (this.wasHidden && !this.bikesHidden) {
      this.leapPending = true;
      this.entryLeap = true;
      this.onEntry?.('off');
    }
    this.wasHidden = this.bikesHidden;
    if (this.bikesHidden) {
      const had = this.slots.length > 0;
      for (const slot of this.slots) this.releaseSlot(slot);
      this.slots = [];
      this.formationKey = 'hidden';
      return had;
    }
    const key = state.factors.map((f) => `${f.p}^${f.e}${f.jumpedFrom ? `j${f.jumpedFrom}` : ''}`).join('.') + (state.facing > 0 ? '>' : '<');
    /** the machine a bike rides: a jumped bike keeps the one it had before the jump */
    const machine = (f: { p: number; jumpedFrom?: number }) => f.jumpedFrom ?? f.p;
    if (key === this.formationKey) return false;
    this.formationKey = key;
    // Bikes caught part way through a lane change slide on from where they are drawn (their `settle`,
    // below, takes in how far they trailed), so nobody trails the formation any more.
    for (const slot of this.slots) {
      slot.lag = 0;
      for (const r of slot.pack) this.stopTrailing(r);
    }

    const targets = state.factors.map((_, i) => this.laneToX(leadX + state.facing * i));
    const next: (Slot | undefined)[] = state.factors.map(() => undefined);
    const free = new Set(this.slots);
    const fresh = this.slots.length === 0 && this.leavers.length === 0;

    // First, bikes that are still in the formation keep their models (they may slide to a new lane).
    state.factors.forEach((f, i) => {
      let kept = [...free].find((sl) => sl.prime === machine(f));
      if (kept) free.delete(kept);
      else {
        // Was it just dropping back? Then it comes forward again.
        const returning = this.leavers.findIndex((l) => l.slot.prime === machine(f));
        if (returning >= 0) {
          kept = this.leavers[returning].slot;
          kept.pop = 1 - this.leavers[returning].t;
          kept.x = targets[i];
          kept.drift = 0;
          this.leavers.splice(returning, 1);
        }
      }
      if (!kept) return;
      // (Its wander is added back on top of the settle, so take it out here or the bike would jump.)
      kept.settle = kept.x - kept.drift - targets[i];
      this.setPack(kept, machine(f), f.e, this.hitPrimes.has(f.p), state);
      kept.number = f.p;
      kept.jumped = f.jumpedFrom !== undefined;
      next[i] = kept;
    });

    state.factors.forEach((f, i) => {
      if (next[i]) return;
      const color = livePrime(machine(f)).color;
      // Is there already a bike in this lane? Then it changes into the new one where it is.
      const here = [...free].find(
        (sl) => !this.lostPrimes.has(sl.number) && Math.abs(sl.x - targets[i]) < this.lane * 0.5,
      );
      let slot: Slot;
      if (here) {
        free.delete(here);
        slot = here;
        this.setPack(slot, machine(f), f.e, false, state);
        slot.color = color;
        slot.settle = slot.x - slot.drift - targets[i];
        this.bursts.spawn(targets[i], 0.9, 0, color, 3.2, 0.26, { follow: true });
      } else {
        // An empty lane: a new bike rides up into it (the first bikes of a run are simply there).
        const parts = this.takeRoot();
        const pack = Array.from({ length: f.e }, (_, k) => this.makeRider(parts, machine(f), k, f.e, 1));
        slot = {
          prime: machine(f), number: f.p, jumped: false, shown: f.p, jumpT: -1, air: 0, power: f.e, bike: pack[0].bike, pack, color, settle: 0, pop: fresh ? 1 : 0, x: targets[i],
          phase: Math.random() * 100, drift: 0, calm: 0, lag: 0, lean: 0, ...parts,
        };
        // (on the road, never past its edge: where the rules push the formation in as it is born, it starts where they
        // put it and the formation's ease across is taken up by its settle; birthLane.ts)
        slot.x = this.laneToX(birthLane(leadX + state.facing * i, state.roadLeft, state.roadRight));
        slot.settle = slot.x - targets[i];
      }
      this.beamColor((slot.under.material as THREE.MeshBasicMaterial).color, color).multiplyScalar(0.4);
      slot.number = f.p;
      slot.jumped = f.jumpedFrom !== undefined;
      if (this.leapPending && i === 0) {
        // The new 2 after a wipeout: it starts behind the wreck, in its line, and leaps over it.
        this.leapPending = false;
        const wreck = this.wrecks.nearest(state.dist);
        slot.pop = 1;
        slot.leapT = 0;
        slot.leapX = wreck ? wreck.x : targets[i];
        // It takes off out of sight (Ed, 2026-12-08): never closer than its usual start, and further back until
        // the camera cannot see the take-off, so it comes into the picture already in the air.
        slot.leapFrom = this.unseenFrom(slot, slot.leapX, Math.max(LEAP_FROM, (wreck ? state.dist - wreck.d : 0) + LEAP_FROM));
      }
      next[i] = slot;
    });

    // Whatever is left has no lane any more.
    let n = 0;
    for (const gone of free) {
      const branch = this.forkLost.get(gone.number);
      // (a figure of light comes apart as it is cut away: LOSS; Ed, 2026-12-14)
      if (branch && state.alive) this.departing.push({ slot: gone, d: state.dist, v: state.speed, branch, ...(LOSS.on > 0 && this.era === 'figure' ? { cut: 0, motes: 0 } : {}) });
      // (fallen into a rift: it sinks into it where it was and comes apart, as one cut away at a split does)
      else if (this.riftLost.has(gone.number) && state.alive) this.departing.push({ slot: gone, d: state.dist, v: state.speed, branch: null, cut: 0, motes: 0 });
      else if (this.lostPrimes.has(gone.number) || !state.alive) this.wipeOutSlot(gone, state, n++ % 2 ? -1 : 1);
      else this.leavers.push({ slot: gone, t: 0 });
    }
    this.lostPrimes.clear();
    this.forkLost.clear();
    this.riftLost.clear();
    this.hitPrimes.clear();
    this.slots = next as Slot[];
    return true;
  }

  private stopTrailing(r: Rider): void {
    r.lag = 0;
    r.lagSpeed = 0;
    r.hold = 0;
  }

  /**
   * The formation has just set off for another lane, heading `dir`: decide when each bike and rider
   * follows. The bike nearest the side it is heading for goes first, the far one last; within a pack,
   * the rider on that side first. Each bike adds `PEEL.step` (a pack's riders `PEEL.rider` of that),
   * until a wide formation is squeezed into `look.staggerSpread`.
   */
  private staggerStart(dir: number): void {
    if (look.peel > 0) {
      this.organicStart(dir);
      return;
    }
    const bikes = [...this.slots].sort((a, b) => dir * (b.x - a.x));
    const turns: { r: Rider; turn: number }[] = [];
    bikes.forEach((slot, rank) => {
      const riders = slot.pack.filter((r) => r.leave < 0).sort((a, b) => dir * (b.ox - a.ox) || a.oz - b.oz);
      riders.forEach((r, k) => turns.push({ r, turn: rank + k * PEEL.rider }));
    });
    const last = turns.reduce((m, x) => Math.max(m, x.turn), 0);
    const gap = peelGap(last, look.staggerSpread, PEEL.step);
    for (const { r, turn } of turns) r.hold = turn * gap + (gap > 0 ? Math.random() * STAGGER_JITTER : 0);
  }

  /** The organic peel's plan (src/render/peel.ts, `planPeel`): each rider's wait from its place, reflexes and the rider ahead. */
  private organicStart(dir: number): void {
    const p = this.peelPlan;
    let n = 0;
    let lane = 0;
    for (const slot of this.slots) {
      for (const r of slot.pack) {
        if (r.leave >= 0) continue;
        if (n >= p.x.length) {
          const grow = (a: Float64Array) => { const b = new Float64Array(a.length * 2); b.set(a); return b; };
          p.x = grow(p.x); p.z = grow(p.z); p.id = grow(p.id); p.start = grow(p.start); p.lane = grow(p.lane); p.at = grow(p.at);
        }
        p.riders[n] = r;
        p.x[n] = slot.x + r.ox;
        p.z[n] = r.oz;
        p.id[n] = r.head;
        p.lane[n] = lane;
        n++;
      }
      lane++;
    }
    // Clearly individual riders (question 534): longer reflexes, and a pack's riders a bike's gap apart,
    // shrunk back near anything about to be judged.
    let tight = 0;
    for (const slot of this.slots) tight = Math.max(tight, slot.tight ?? 0);
    const vary = varietyAmount(look.riderVariety, this.shoved > 0 ? 1 : tight);
    const o = PEEL_PLAN;
    // The flock: a longer wave through the formation (src/render/flock.ts).
    const flock = Math.min(1, Math.max(0, look.flock));
    o.spreadMax = look.peelSpreadMax + Math.max(0, FLOCK.spread - look.peelSpreadMax) * flock;
    o.reflex = varietyReflex(look.peelReflex, vary);
    o.follow = look.peelFollow;
    spreadPacks(p.x, p.z, p.lane, n, dir, this.lane, vary, p.at);
    planPeel(p.at, p.z, p.id, n, dir, o, p.start);
    // (The ripple: a rider further back sets off that much later again, in seconds: src/render/flock.ts `RIPPLE`.)
    for (let i = 0; i < n; i++) p.riders[i].hold = p.start[i] + rippleDelay(p.z[i], look.ripple * (1 - tight));
    p.riders.length = 0;
  }

  /** How far a rider may trail the rules' line across, lanes: the peel's own, more with the flock (src/render/flock.ts). */
  private peelLoose(): number {
    const flock = Math.min(1, Math.max(0, look.flock));
    return PEEL.loose + Math.max(0, FLOCK.trail - PEEL.loose) * flock;
  }

  /** A bike's identity for its own lean and drop back: its front rider's (0 for an empty pack). */
  private slotId(slot: Slot): number {
    for (const r of slot.pack) if (r.leave < 0) return r.head;
    return 0;
  }

  /**
   * One rider's own sweep (clearly individual riders, src/render/riderVariety.ts; question 534): the line it
   * chases, stepped as the formation's sweep is (same limits, glide and brake) but with its own swing size and
   * timing at `vary` (0..1), and waiting while the rider waits its turn. Started from the formation's sweep. Returns how far it is from the rules' line, metres.
   */
  private riderSweep(r: Rider, lead: number, leadLane: number, shift: number, vary: number, dt: number, glide: number, firm: number, swingCalm: number): number {
    const lw = this.lane;
    let s = r.sweep;
    if (!s) s = r.sweep = { x: this.sweep.x, v: this.sweep.v, past: this.sweep.past };
    else {
      if (shift !== 0) {
        s.x += shift;
        if (s.past !== undefined) s.past += shift;
      }
      const tr = riderTraits(r.head, vary, this.traits);
      const lim = this.sweepLim;
      const swing = riderSwingLanes(look.laneSwing, tr.swing, lw, MASS.swing.line, swingCalm, tr.omega);
      // While the rider still waits its turn its sweep waits too (held within its gap of the line), so the
      // swing comes at the rider's own time: a late rider swings as far as an early one, just later.
      if (r.hold <= 0) sweepStep(s, lead, lim.v, lim.accel, lim.brake, dt, glide, firm, swing, MASS.swing.omega * tr.omega);
      const off = s.x - leadLane;
      if (Math.abs(off) > lim.gap) s.x = leadLane + Math.sign(off) * lim.gap;
    }
    return look.laneSweep * (s.x - leadLane) * lw;
  }

  /**
   * One rider's share of a lane change: it waits out its hold where it is, then pulls after the
   * formation's line on a critically damped spring, so it eases away rather than jumping off, and
   * eases into the lane after the line has stopped. Near danger (`tight`, 0..1) its wait runs out
   * sooner and it is drawn in close to the line.
   * @param moved how far the formation moved across this frame (metres)
   * @param togo how far the formation still has to go (metres)
   * @param rest where the sweep is, from the line (metres): the rider chases that, not the line itself
   * @param chase how far the sweep moved across this frame (metres)
   */
  private trail(r: Rider, moved: number, togo: number, dt: number, tight: number, rest = 0, chase = moved): void {
    if (dt <= 0) return;
    // Once the line has arrived the bikes still set off in their turns: the last of a big formation
    // waits longer than the line takes to cross.
    if (togo <= 0 && r.hold <= 0 && rest === 0) {
      if (Math.abs(r.lag) < 0.002 && Math.abs(r.lagSpeed) < 0.05) {
        this.stopTrailing(r);
        return;
      }
    }
    // Small steps, so the stiff spring stays steady however long the frame.
    const n = Math.max(1, Math.ceil(dt / 0.004));
    const h = dt / n;
    const step = moved / n;
    // Near danger the sweep is held to the tightened cap too, and the rider matches the line's own speed.
    // (A calm lane change lets a rider trail further, pull more softly and wait out its turn for longer.)
    const loose = calmLoose(this.calm, this.peelLoose());
    const cap = peelCap(this.lane, loose, PEEL.tight, tight, look.peelTighten);
    const k = Math.min(1, Math.max(0, tight * look.peelTighten));
    // The organic peel: each rider runs a little wide or tight while the line moves, and pulls its own way.
    const organic = look.peel > 0;
    if (organic) {
      const lw = this.lane;
      const moving = (chase / dt) * this.t.laneChangeTime / lw;
      rest -= Math.sign(chase) * peelBias(r.head, look.peelLines, moving) * lw;
    }
    rest = Math.max(-cap, Math.min(cap, rest)) * (1 - k);
    const formation = ((chase + (moved - chase) * k) / dt) * STAGGER_CARRY;
    const pull = Math.max(1, look.staggerEase * this.calmB.pull * (organic ? peelEagerness(r.head, look.peelEager) : 1));
    const drain = (1 + TIGHTEN_HOLD * tight) / this.calmB.stretch;
    // In a calm change a rider still waiting its turn when the line has run its full trail ahead sets
    // off now, rather than being dragged along and stopping again once the line stops.
    // (The flock: so does any rider, so nobody is dragged across rigidly at the end of its trail.)
    if (r.hold > 0 && (this.calm > 0 || look.flock > 0) && Math.abs(r.lag) >= 0.9 * cap) r.hold = 0;
    for (let i = 0; i < n; i++) {
      if (r.hold > 0) {
        r.hold -= h * drain;
        r.lagSpeed = 0;
      } else {
        r.lagSpeed += (-pull * pull * (r.lag - rest) - 2 * pull * (r.lagSpeed - formation)) * h;
      }
      r.lag += r.lagSpeed * h - step;
    }
    // With the sweep on, its extra trail is drawn in quickly near danger, even when the press that
    // turned the bike towards it came late: what is seen as a hit or smash is judged stays the rules'.
    const quick = k * look.laneSweep;
    if (quick > 0) {
      const was = r.lag;
      r.lag = rest + (r.lag - rest) * Math.exp(-dt * TIGHTEN_PULL * quick);
      r.lagSpeed += (r.lag - was) / dt;
    }
    // Never more than a lane behind; near danger, drawn in to the tightened cap over a few frames.
    const hard = loose * this.lane;
    let held = THREE.MathUtils.clamp(r.lag, -hard, hard);
    if (Math.abs(held) > cap) held = Math.sign(held) * (cap + (Math.abs(held) - cap) * Math.exp(-dt * TIGHTEN_PULL));
    if (held !== r.lag) {
      r.lagSpeed += (held - r.lag) / dt;
      r.lag = held;
    }
  }

  /**
   * Put `shown` on a rider's jacket, if it is not there already. A jumped bike's number is plain like any other (Ed,
   * 2026-12-07: its ring in the ramp's colour taken out); `jacket` still reads "6*" for it, for the debug text.
   */
  private putJacket(slot: Slot, r: Rider, shown: number): void {
    const jacket = `${shown}${slot.jumped && shown === slot.number ? '*' : ''}`;
    if (r.jacket === jacket) return;
    r.jacket = jacket;
    r.bike.setJacket(String(shown), baseColorOf(slot.color));
  }

  /**
   * Move the bikes of one lane's pack to their places, turn their wheels and lay their trails.
   * @returns how far back the pack reaches, in metres
   */
  private ridePack(slot: Slot, speed: number, dt: number, dist: number, rootBack: number, streak: number, alive: boolean): number {
    const n = slot.pack.reduce((c, r) => c + (r.leave < 0 ? 1 : 0), 0);
    let k = 0;
    let depth = 0;
    // how far the pack's riders are drawn either side of the slot (for the camera's fit on the wider ribbon)
    let reachL = 0;
    let reachR = 0;
    const rippling = (slot.packT ?? -1) >= 0;
    const air = this.t.rampAirTime;
    let packBack = 0;
    // Riders whose turn to change era has come (restyle): before anything is placed, so the new machine is placed this frame.
    for (const r of slot.pack) {
      if (r.eraWait === undefined) continue;
      r.eraWait -= dt;
      if (r.eraWait <= 0) this.changeEra(slot, r);
    }
    for (let i = slot.pack.length - 1; i >= 0; i--) {
      const r = slot.pack[i];
      if (r.leave < 0) continue;
      r.leave += dt / LEAVE_TIME;
      if (r.leave >= 1) {
        slot.pack.splice(i, 1);
        this.retire(r);
      }
    }
    // Where each rider is drawn, before the convoy and its own lane-change move: its place (loose, below), how far
    // it has still to ride up or has dropped back, and its jockeying. Worked out for the whole pack first, so
    // loose packs can be kept apart (src/render/packLoose.ts).
    const loosen = look.packLoose;
    // The flock (src/render/flock.ts): much looser, each rider within its lane's room, and its own fall back.
    const flock = Math.min(1, Math.max(0, look.flock));
    const lv = flock > 0 ? flockLoose(flock, FLOCK_LOOSE) : LOOSE;
    const room = packRoom(this.lane, slot.bike.spec.scale, look.drift * 0.5 * this.lane);
    const m = slot.pack.length;
    if (this.packX.length < m) {
      this.packX = new Float64Array(m * 2);
      this.packZ = new Float64Array(m * 2);
      this.packPlaceZ = new Float64Array(m * 2);
      this.liveX = new Float64Array(m * 2);
      this.liveZ = new Float64Array(m * 2);
    }
    let live = 0;
    // (The flock's fall back is towards the back of the pack: none falls more than `FLOCK.past` behind its tail.)
    // (On the wider ribbon the pack spreads across with the lane, and the small primes ride three abreast: reach.ts.)
    const wide = this.lane / this.t.laneWidth;
    const cols = packColumns(slot.number, slot.bike.spec.scale, wide);
    const tail = n > 0 ? packPlace(n - 1, n, slot.bike.spec.scale, wide, cols).z : 0;
    for (let i = 0; i < m; i++) {
      const r = slot.pack[i];
      let back = 0;
      let placeZ = 0;
      let rank = 0;
      this.packPlaceZ[i] = 0;
      if (r.leave < 0) {
        // Close up or spread out as the pack changes size.
        rank = k;
        const at = packPlace(k++, n, r.bike.spec.scale, wide, cols);
        placeZ = at.z;
        this.packPlaceZ[i] = at.z;
        // Loose packs (Ed, 2026-12-08: "Columns of riders line up too neatly"): each rider a little off its place, its own way.
        const off = loosen > 0 ? looseOffset(r.head, at.x, r.bike.spec.scale, loosen, LOOSE_OFF, lv) : null;
        const ax = at.x + (off ? off.x * wide : 0);
        const az = at.z + (off ? off.z : 0);
        const ease = Math.min(1, dt * 12);
        r.ox += (ax - r.ox) * ease;
        r.oz += (az - r.oz) * ease;
        r.pop = Math.min(1, r.pop + dt / ARRIVE_TIME);
        back = (1 - r.pop) * (1 - r.pop) * ARRIVE_FROM;
        depth = Math.max(depth, az);
      } else back = r.leave * r.leave * ARRIVE_FROM;
      // In a pack nobody holds a perfect line: each rider drifts about its place, jockeying a little.
      const loose = n > 1 || r.leave >= 0 ? 1 : 0;
      const t = this.time;
      let z = r.oz + back + loose * (0.3 * Math.sin(r.phase * 13) + 0.32 * Math.sin(t * 0.6 + r.phase * 2.1) + 0.14 * Math.sin(t * 1.7 + r.phase * 0.6));
      let x = r.ox + loose * (0.05 * Math.sin(r.phase * 7) + 0.07 * Math.sin(t * 0.9 + r.phase) + 0.04 * Math.sin(t * 2.3 + r.phase * 1.7));
      if (loosen > 0 && loose > 0) {
        // ...and a slow wander of its own on top, so the loose shape breathes.
        const w = looseWander(r.head, r.bike.spec.scale, t, loosen, LOOSE_OFF, lv);
        x += w.x * wide;
        z += w.z;
      }
      if (flock > 0) {
        if (n > 1) x += (softRoom(x, room) - x) * flock;
        if (r.leave < 0 && r.flock) {
          // (Further at the back of a long pack, but never nearer the camera than `FLOCK.long.camera`: it never chases the tail.)
          const kl = flockLength(rank, n);
          const fl = flockLong(kl, FLOCK_LONG);
          const room = Math.min(Math.max(fl.past, tail - placeZ + fl.past), Math.max(FLOCK.tight, flockFree(kl, this.flockBack) - placeZ));
          z += softRoom(r.flock.drawn(fl.max), room);
        }
      }
      this.packX[i] = x;
      this.packZ[i] = z;
      if (r.leave < 0) {
        // (With the flock, where it is across in its own lane change too: two a lane apart in mid-move can pass.)
        this.liveX[live] = x + (flock > 0 ? r.lag - slot.lag : 0);
        this.liveZ[live] = z;
        live++;
      }
    }
    // Loose, but never on top of one another nor exactly abreast (the riders still in the pack; one dropping back is left be).
    if (loosen > 0 && live > 1 && flock > 0) {
      // The flock: kept apart from where they were last frame, so riders drift past one another without a jump.
      if (this.liveSX.length < live) {
        this.liveSX = new Float64Array(live * 2);
        this.liveSZ = new Float64Array(live * 2);
      }
      for (let i = 0, j = 0; i < m; i++) {
        const r = slot.pack[i];
        if (r.leave >= 0) continue;
        this.liveSX[j] = r.sepX ?? 0;
        this.liveSZ[j++] = r.sepZ ?? 0;
      }
      keepApartFrom(this.liveX, this.liveZ, this.liveSX, this.liveSZ, live, slot.bike.spec.scale, Math.exp(-dt * SEP_EASE), lv);
      for (let i = 0, j = 0; i < m; i++) {
        const r = slot.pack[i];
        if (r.leave >= 0) continue;
        const x = this.liveX[j] - (r.lag - slot.lag);
        this.packX[i] += (softRoom(x, room) - this.packX[i]) * flock + (x - this.packX[i]) * (1 - flock);
        // (Never nearer the camera than `FLOCK.long.camera`, even when kept apart, but for the back of a long pack:
        // `flockFree`.)
        const zz = this.liveZ[j];
        const free = flockFree(flockLength(j, live), this.flockBack);
        this.packZ[i] = zz > 0 && free < Infinity ? softRoom(zz, free) : zz;
        r.sepX = this.liveSX[j];
        r.sepZ = this.liveSZ[j++];
      }
    } else if (loosen > 0 && live > 1) {
      keepApart(this.liveX, this.liveZ, live, slot.bike.spec.scale, lv);
      for (let i = 0, j = 0; i < m; i++) if (slot.pack[i].leave < 0) this.packZ[i] = this.liveZ[j++];
    }
    // The back rider of the pack: the one riding furthest back (the only one who may trail the pipe).
    let backI = -1;
    for (let i = 0; i < m; i++) if (slot.pack[i].leave < 0 && (backI < 0 || this.packZ[i] > this.packZ[backI])) backI = i;
    for (let i = 0; i < m; i++) {
      const r = slot.pack[i];
      const loose = n > 1 || r.leave >= 0 ? 1 : 0;
      const t = this.time;
      // In a lane change each rider of a pack sets off in their own turn, a little apart from the pack's middle.
      const apart = r.leave < 0 ? r.lag - slot.lag : 0;
      const z = this.packZ[i];
      // The convoy: where the front was, across the road, turned and leaning, when it stood where this rider is now.
      let convoyX = 0;
      let yaw = 0;
      let roll = 0;
      // (The ripple: each rider a little later again for its place behind the front, in seconds, so the wave from
      // front to back is as clear at 240 m/s as at 30: src/render/flock.ts `RIPPLE`.)
      const ripple = r.leave < 0 ? rippleDelay(this.packPlaceZ[i], look.ripple) * speed : 0;
      if (slot.convoy && slot.trail && slot.trail.at(dist - z - ripple, this.trailPoint)) {
        convoyX = this.trailPoint.x - slot.x;
        yaw = this.trailPoint.yaw;
        roll = this.trailPoint.roll - (slot.rollNow ?? 0);
      }
      const x = this.packX[i] + apart + convoyX;
      // Over a jump ramp in a pack, each rider takes it as it reaches it: up the face, its own flight and
      // landing, the same arc through space as the front's, so the pack ripples over (src/render/jumpMotion.ts).
      let hopY = 0;
      let hopPitch = 0;
      let hopSquash = 1;
      if (rippling) {
        const was = r.hop?.phase;
        const hop = (r.hop = packJump(slot.packT!, rootBack + z, speed, air, look.jumpHeight, RAMP_HEIGHT, RAMP_LENGTH, r.hop));
        hopY = hop.y;
        hopPitch = hop.pitch;
        hopSquash = hop.squash;
        packBack = Math.max(packBack, rootBack + z);
        // Each rider's own touchdown throws its own sparks (the front's come with the rules' landing).
        if (hop.phase === 'land' && was === 'air' && rootBack + z > 0.5 && alive) {
          this.bursts.debris(slot.x + x, 0.1, dist - (rootBack + z), SPARK, Math.round(6 + 8 * Math.max(0, look.jumpHeight)), speed * 0.4, 0.05);
        }
        // The jacket number ticks up part way through its own flight.
        this.putJacket(slot, r, hop.t >= JUMP_TICK * air ? slot.number : slot.shown);
      } else if (r.hop) r.hop = undefined;
      // Over the poles' skirts each rider rides its own swell, where it is in the pack, across its whole footprint: the
      // root rides the front's, and a rider beside it or far behind it (the flock falls back many metres) met a
      // different swell and sank into it (Ed, 2026-12-09: "Light riders go into the ribbon (probably pole skirts again)").
      const sc = r.bike.spec.scale;
      r.rideY = this.hyperspace.rideFoot(slot.x + x, -(rootBack + z), speed, RIDE_HALF_W * sc, RIDE_HALF_L * sc) - (slot.ride ?? 0);
      r.airY = hopY + r.rideY;
      // The lane's lean rolls its root about the lane's own line; a rider out to the side of it (a loose pack, a rider
      // still lagging across in its own turn, a few metres out) would ride up and down with that roll like a seesaw,
      // sinking into the road and bobbing (Ed, 2026-12-09: "Bikers now appear to be sinking into the floor when changing
      // lanes"; "the bikes look like they bob up and down as if on the surface of water"). So each rider is placed in
      // the rolled root where it stands on the road (`unroll`), and leans about its own wheels.
      unroll(x, r.airY, slot.rollNow ?? 0, UNROLLED);
      r.bike.group.position.set(UNROLLED.x, UNROLLED.y, z);
      if (r.leave < 0) {
        // (as wide as it looks from the camera: a rider dropped back towards it stands further out on screen)
        const camD = Math.max(2, this.camera.position.z);
        const near = camD / Math.max(camD * 0.4, camD - (rootBack + z));
        const wx = this.camX + (slot.root.position.x + x - this.camX) * near - slot.root.position.x;
        reachL = Math.min(reachL, wx);
        reachR = Math.max(reachR, wx);
      }
      r.bike.group.rotation.x = hopPitch;
      r.bike.group.rotation.y = yaw;
      // ...and leans into their own move on top of the pack's lean.
      const ownLean = n > 1 && dt > 0 ? THREE.MathUtils.clamp(-((apart - r.apart) / dt) * 0.022, -0.3, 0.3) : 0;
      r.apart = apart;
      r.lean += (ownLean - r.lean) * Math.min(1, dt * OWN_LEAN_EASE);
      // (The whole of a rider's roll, its lane's and its own, never past the lean cap and a little: Ed, 2026-12-09.)
      const ownRoll = (loose * 0.05 * Math.sin(t * 1.3 + r.phase * 3.1) + r.lean + roll) * this.leanScale;
      const laneRoll = slot.rollNow ?? 0;
      r.bike.group.rotation.z = THREE.MathUtils.clamp(laneRoll + ownRoll, -RIDER_ROLL_CAP, RIDER_ROLL_CAP) - laneRoll;
      // The rider's body follows the bike's roll a beat late, shoulders then head (src/render/laneMass.ts).
      // (A barrel roll's own turn is left out: the body rides round with the bike, and only the lean lags.)
      if (r.leave < 0) (r.sway ??= new RiderBody()).step(dt, slot.root.rotation.z - (slot.trickNow?.roll ?? 0) + r.bike.group.rotation.z, alive ? look.riderLag : 0);
      // Changing machine on the spot: the old one shrinks away as the new one swells, with a little bounce.
      let grow = 1;
      if (r.old) {
        r.morph += dt / (r.morphTime ?? MORPH_TIME);
        const m = Math.max(0, Math.min(1, r.morph));
        // The old machine flies apart, part by part, as the new one's parts fly in and lock together
        // (or, going into hyperspace, streams away tail first as the figure of light gathers).
        // It flies apart where the rider is, in the air too: over a ramp it rides the rider's own hop (carryOldMachine).
        carryOldMachine(r.old.group, r.bike.group, r.old.spec.scale, hopSquash);
        // (the machine may have been swapped since the stream began, for one that cannot stream: it flies apart instead)
        if (r.stream && r.old.streamAway) r.old.streamAway(1 - m);
        else r.old.setAssembly(Math.max(0, 1 - m / 0.6));
        r.bike.setAssembly(Math.min(1, m / 0.92));
        grow = r.stream ? 1 : 1 + Math.sin(m * Math.PI) * 0.06;
        if (m >= 1) {
          r.bike.setAssembly(1);
          this.putBike(r.old);
          r.old = null;
          r.stream = false;
          r.morphTime = MORPH_TIME;
        }
      }
      r.bike.setTilt?.(this.tilt);
      r.bike.setGlitter?.(this.glitter);
      r.bike.tick?.(dt);
      r.bike.group.scale.setScalar(r.bike.spec.scale * grow);
      r.bike.group.scale.y *= hopSquash;
      // The rider shifts about, easing from one way of sitting to the next.
      r.shiftIn -= dt;
      if (r.want.pipe > 0 && i !== backI) {
        // No longer at the back (the pack re-formed): put the pipe away.
        r.want = { ...r.want, pipe: 0 };
      }
      if (r.shiftIn <= 0) {
        const next = nextPose(i === backI && !this.pipeInUse(r));
        r.want = next.pose;
        r.shiftIn = next.hold;
      }
      const ease = Math.min(1, dt * 3.5);
      for (const key of Object.keys(REST) as (keyof typeof REST)[]) r.pose[key]! += (r.want[key]! - r.pose[key]!) * ease;
      // A trick's pose (superman, no-hander, heel clicker): the body follows the trick a beat late with the
      // rider lag on, never so late that it is not back on the bike, wheels down, for the landing.
      const tk = slot.trickNow;
      const follow = look.riderLag > 0 ? Math.min(1, dt * 25) : 1;
      const onGround = slot.jumpT < 0;
      r.fly = onGround ? 0 : (r.fly ?? 0) + ((tk?.fly ?? 0) - (r.fly ?? 0)) * follow;
      r.hands = onGround ? 0 : (r.hands ?? 0) + ((tk?.hands ?? 0) - (r.hands ?? 0)) * follow;
      r.heels = onGround ? 0 : (r.heels ?? 0) + ((tk?.heels ?? 0) - (r.heels ?? 0)) * follow;
      const tricking = r.fly > 1e-4 || r.hands > 1e-4 || r.heels > 1e-4;
      if (tricking || (r.leave < 0 && r.sway && (r.sway.torso !== 0 || r.sway.head !== 0))) {
        // (sway and tilt roll the other way to the bike's roll: the rider is built side on, then turned)
        Object.assign(LAGGED, r.pose);
        if (r.leave < 0 && r.sway) {
          LAGGED.sway -= r.sway.torso;
          LAGGED.tilt -= r.sway.head;
        }
        LAGGED.fly = r.fly;
        LAGGED.hands = r.hands;
        LAGGED.heels = r.heels;
        // Hands off the bars: no fist in the air and no pipe on the road at the same time.
        if (r.hands > 0 || r.fly > 0) LAGGED.fist *= 1 - Math.max(r.hands, r.fly);
        if (r.hands > 0 || r.fly > 0) LAGGED.pipe *= 1 - Math.max(r.hands, r.fly);
        r.bike.setPose(LAGGED);
      } else r.bike.setPose(r.pose);
      // The pipe throws sparks only where it is on the road: not with the bike in the air (a jump, the drop off a
      // broken deck, a pack's ripple over a ramp) nor over an open drawbridge's channel, where there is no road.
      const tipX = slot.x + x + r.bike.pipeTip.x;
      const tipD = dist - (rootBack + z + r.bike.pipeTip.z);
      const flying = slot.jumpT >= 0 || (slot.leapT ?? -1) >= 0 || (slot.above ?? 0) > 0.05 || hopY > 0.05;
      if (r.pose.pipe > 0.9 && alive && !flying && Number.isFinite(this.floor(tipX, tipD))) {
        this.bursts.debris(tipX, 0.06, tipD, SPARK, 2 + Math.floor(Math.random() * 3), speed * 0.35, 0.05);
        if (Math.random() < 0.5) this.bursts.spawn(tipX, 0.1, tipD, SPARK, 1.3, 0.14);
      }
      for (let w = 0; w < 2; w++) r.bike.wheels[w].rotation.z -= (speed * dt) / r.bike.wheelRadii[w];
      const tail = r.bike.tailLight;
      r.trail.mesh.visible = alive;
      r.trail.update(dist, slot.x + x, tail.y + (slot.air ?? 0) + (r.airY ?? hopY), tail.z + 0.05 + rootBack + z, r.bike.tailWidth * 1.15, streak);
    }
    // The pack's jump is over once its last rider has landed and settled: every jacket shows the new number.
    if (rippling && slot.packT! >= packJumpDone(packBack, speed, air)) {
      slot.packT = -1;
      slot.shown = slot.number;
      for (const r of slot.pack) {
        r.hop = undefined;
        r.airY = r.rideY ?? 0;
        r.bike.group.position.y = r.airY;
        r.bike.group.rotation.x = 0;
        this.putJacket(slot, r, slot.number);
      }
    }
    slot.reachL = reachL;
    slot.reachR = reachR;
    return depth;
  }

  /**
   * The headlights (headlights.ts): the front bike of each lane, where it is drawn this frame, so the
   * light follows its wander, drift, peel, lean, jumps and tricks. The bikes of light and the starships
   * shine in their prime's colour. Nothing is allocated.
   */
  /**
   * How much of the headlights the riders have (1 bikes, 0 figures of light): Ed, 2026-12-13, "I think light riders have
   * headlights - they probably don't need these". Eased over LAMP_EASE seconds as the riders turn to light and back, so it
   * never pops.
   */
  private lampFade = 1;

  private placeHeadlights(alive: boolean, dt: number): void {
    const lights = this.headlights;
    const want = this.era === 'figure' ? 0 : 1;
    this.lampFade += Math.sign(want - this.lampFade) * Math.min(Math.abs(want - this.lampFade), Math.max(0, dt) / LAMP_EASE);
    const fade = this.lampFade * this.lampFade * (3 - 2 * this.lampFade);
    lights.begin();
    for (const slot of this.slots) {
      let front: Rider | null = null;
      for (const r of slot.pack) {
        if (r.leave >= 0) continue;
        if (!front || r.bike.group.position.z < front.bike.group.position.z) front = r;
      }
      if (!front) continue;
      const strength = (alive ? 1 : 0.35) * Math.min(slot.pop, front.pop) * fade;
      if (strength <= 0) continue;
      const color = isEnergy(front.bike.spec.style) ? this.lampColor.copy(slot.color).lerp(HEADLIGHT_WHITE, 0.25) : HEADLIGHT_WHITE;
      lights.add(slot.root, front.bike.group, front.bike.headLight, color, strength, alive ? strength : 0);
    }
    lights.end();
  }

  /**
   * The times signs between the riders, once the camera is placed (they face it). Nothing is allocated.
   */
  private placeTimes(alive: boolean): void {
    const riders = this.timesRiders;
    let count = 0;
    for (let i = 0; i < this.slots.length; i++) {
      const slot = this.slots[i];
      const root = slot.root.position;
      if (look.timesPerRider < 0.5) {
        if (count >= riders.length) break;
        const r = riders[count++];
        r.x = slot.x;
        r.y = root.y + (slot.pack[0]?.airY ?? 0);
        r.z = root.z;
        r.w = slot.pop;
        r.lane = i;
      }
      for (const rider of slot.pack) {
        if (rider.leave >= 0) continue;
        const at = rider.bike.group.position;
        const x = root.x + at.x;
        if (look.timesPerRider >= 0.5 && count < riders.length) {
          const r = riders[count++];
          r.x = x;
          r.y = root.y + (rider.airY ?? 0);
          r.z = root.z + at.z;
          r.w = Math.min(slot.pop, rider.pop);
          r.lane = i;
        }
      }
    }
    const sorted = this.timesSorted;
    sorted.length = count;
    for (let i = 0; i < count; i++) sorted[i] = riders[i];
    const n = alive && look.timesGlow > 0 ? timesPlaces(sorted, count, this.timesOut) : 0;
    if (n > 0) this.times.update(this.timesOut, n, this.camera, live.accent.color, look.timesGlow, look.timesSize);
    else this.times.hide();
    this.placeEquals(alive, count);
  }

  /** Show the tutorial's equation (the "=" left of the formation, and the dial beside it) or take it away, eased. */
  setEquation(on: boolean): void {
    this.equationOn = on;
  }

  /**
   * The "=": half a lane left of the leftmost lane, at the height and depth a "×" between two lanes takes,
   * so it stands where the next "×" to the left would. It fades in and out over about half a second (on
   * the browser's clock, so a pause or slow motion does not hold it), and its place on screen is worked out
   * for the dial.
   */
  private placeEquals(alive: boolean, count: number): void {
    const now = performance.now();
    const dt = this.equationLast < 0 ? 0 : Math.min(0.1, (now - this.equationLast) / 1000);
    this.equationLast = now;
    const want = this.equationOn && alive && count > 0 ? 1 : 0;
    this.equationK += (want - this.equationK) * (1 - Math.exp(-dt / 0.2));
    if (want === 0 && this.equationK < 0.004) this.equationK = 0;
    if (want === 1 && this.equationK > 0.996) this.equationK = 1;
    const a = this.equalsAnchor;
    const k = this.equationK;
    // The camera's pull-back for the equation: while it shows, back while the "=" is short of the room the
    // dial needs beside it, in again once there is room to spare (so it settles, not hunting); home after.
    const shiftMax = Math.min(2 * this.lane, this.equationShiftRoom);
    if (want === 1 && a.w > 0.5 && this.equationRoom > 0) {
      const short = this.equationRoom - a.x;
      if (short > 0) {
        if (this.equationShift < shiftMax) this.equationShift += short * 0.05 * dt;
        else this.equationPull += short * 0.08 * dt;
      } else if (short < -40) {
        // Room to spare: in again first, then back across.
        if (this.equationPull > 0) this.equationPull += (short + 40) * 0.08 * dt;
        else this.equationShift += (short + 40) * 0.03 * dt;
      }
    } else {
      this.equationPull *= Math.exp(-dt / 0.35);
      this.equationShift *= Math.exp(-dt / 0.35);
    }
    this.equationShift = THREE.MathUtils.clamp(this.equationShift, 0, shiftMax);
    this.equationPull = THREE.MathUtils.clamp(this.equationPull, 0, 12);
    if (this.equationPull < 0.01) this.equationPull = 0;
    if (this.equationShift < 0.005) this.equationShift = 0;
    a.w = k * k * (3 - 2 * k);
    if (k <= 0 || count === 0) {
      a.w = count === 0 ? 0 : a.w;
      this.equals.hide();
      return;
    }
    let left = this.timesRiders[0];
    for (let i = 1; i < count; i++) {
      const r = this.timesRiders[i];
      if (r.w > 0.01 && (left.w <= 0.01 || r.x < left.x)) left = r;
    }
    const p = this.equalsPlace[0];
    p.x = left.x - this.lane / 2;
    p.y = left.y + TIMES_HEIGHT;
    p.z = left.z;
    p.w = a.w;
    this.equals.update(this.equalsPlace, 1, this.camera, live.accent.color, look.timesGlow, look.timesSize);
    // On screen: the sign's middle, and its size across in CSS pixels.
    const v = this.equationAt.set(p.x, p.y, p.z);
    const dist = v.distanceTo(this.camera.position);
    v.project(this.camera);
    const el = this.renderer.domElement;
    const cw = el.clientWidth || window.innerWidth;
    const ch = el.clientHeight || window.innerHeight;
    a.x = ((v.x + 1) / 2) * cw;
    a.y = ((1 - v.y) / 2) * ch;
    a.size = (look.timesSize * ch) / (2 * Math.max(0.1, dist) * Math.tan(THREE.MathUtils.degToRad(this.camera.fov) / 2));
  }

  /**
   * Where each bike of the formation is drawn across the road (metres) and where its lane's centre
   * is, front bike first. For automated checks in the browser console; changes nothing.
   */
  /** What stood on the road ahead last frame drawn without its number (obstacles.ts `unnumbered`; for checks). */
  unnumbered(): ReturnType<Obstacles['unnumbered']> {
    return this.obstacles.unnumbered();
  }

  /** The streetlights as drawn last frame (World.lampReport), for checks. */
  lampReport(): ReturnType<World['lampReport']> {
    return this.world ? this.world.lampReport() : [];
  }

  drawnBikes(state: SimState): { prime: number; x: number; laneX: number; lineX: number; lag: number; mass: number; tight: number; drift: number; settle: number; lean: number; yaw: number; drop: number; calm: number; riders: number[]; heights: number[]; backs: number[]; falls: number[]; leans: number[]; olds: number[]; packT: number; jumpT: number }[] {
    return this.slots.map((slot, i) => ({
      prime: slot.prime,
      x: slot.x,
      laneX: this.laneToX(state.leadX + state.facing * i),
      // where the formation's line puts this bike this frame, before its own wander and late start
      lineX: slot.x - slot.drift - slot.lag - slot.settle - (slot.mass ?? 0),
      // how far its riders, on average, trail that line in a lane change (metres), its overshoot (metres), and its own wander
      lag: slot.lag,
      mass: slot.mass ?? 0,
      tight: slot.tight ?? 0,
      drift: slot.drift,
      settle: slot.settle,
      // its lean (radians, as rotation.z) and its nose's turn (as rotation.y), and how calm the formation's move is
      lean: slot.lean,
      yaw: slot.yaw ?? 0,
      drop: slot.drop ?? 0,
      calm: this.calm,
      // each rider of its pack, across the road (lean and roll left out)
      riders: slot.pack.filter((r) => r.leave < 0).map((r) => slot.x + r.bike.group.position.x),
      // each rider's height above the road and distance behind the front (metres), for the jump checks
      heights: slot.pack.filter((r) => r.leave < 0).map((r) => slot.root.position.y + r.bike.group.position.y),
      backs: slot.pack.filter((r) => r.leave < 0).map((r) => slot.root.position.z + r.bike.group.position.z),
      // each rider's flock fall back, metres behind its place (src/render/flock.ts), before the pack's caps
      falls: slot.pack.filter((r) => r.leave < 0).map((r) => r.flock?.drawn(FLOCK.long.max) ?? 0),
      // each rider's roll as drawn (its lane's and its own), radians as rotation.z: for the ripple's checks
      leans: slot.pack.filter((r) => r.leave < 0).map((r) => slot.root.rotation.z + r.bike.group.rotation.z),
      olds: slot.pack.filter((r) => r.leave < 0).map((r) => (r.old ? slot.root.position.y + r.old.group.position.y : -1)),
      packT: slot.packT ?? -1,
      jumpT: slot.jumpT,
    }));
  }

  /**
   * The camera as drawn last frame, what the camera director is doing, and where the road's two
   * edges land on screen 30 m ahead and 150 m ahead (about where obstacles become readable), in
   * screen units: -1..1 across and up is in frame. For the debug console and automated checks.
   */
  cameraReport(state: SimState): {
    position: number[]; fov: number; roll: number; aspect: number;
    moods: Record<string, number>; holding: boolean; moves: Record<string, number>; offsets: Record<string, number>;
    road: { ahead: number; left: number[]; right: number[]; inFrame: boolean }[];
  } {
    const cam = this.camera;
    cam.updateMatrixWorld();
    const road = [30, 150].map((ahead) => {
      const edge = (lane: number) => {
        const p = new THREE.Vector3(this.laneToX(lane), this.lift(state.dist + ahead), -ahead).applyMatrix4(cam.matrixWorldInverse);
        // The distant road is curved in the vertex shaders: do the same here.
        const depth = Math.max(0, -p.z - BEND_START);
        p.x += bend.value.x * depth * depth;
        p.y += bend.value.y * depth * depth;
        p.applyMatrix4(cam.projectionMatrix);
        return [Number(p.x.toFixed(3)), Number(p.y.toFixed(3))];
      };
      const left = edge(state.roadLeft - 0.5);
      const right = edge(state.roadRight + 0.5);
      const inFrame = [left, right].every(([x, y]) => Math.abs(x) <= 1 && Math.abs(y) <= 1);
      return { ahead, left, right, inFrame };
    });
    return {
      position: cam.position.toArray(),
      fov: cam.fov,
      roll: cam.rotation.z,
      aspect: cam.aspect,
      moods: { ...this.director.moodWeights },
      holding: this.director.holding,
      moves: this.director.moves,
      offsets: { ...this.director.out },
      road,
    };
  }

  /**
   * The sight line over the riders (Ed, 2026-12-15: "On wide screens the camera can get very low in some situations, to
   * the extent that your formation blocks the road ahead"): how much of the road ahead in the formation's lanes, SIGHT_AHEAD
   * metres on, the riders hide on the screen (each rider's box projected; the road's points bent as the vertex shaders
   * bend them), with the camera's height over the road under it and how far it looks down. For checks
   * (scripts/sight-sweep.cjs); `jump` and `drawbridge` say when Ed allows it (question 654).
   */
  sightReport(state: SimState, ahead: readonly number[] = SIGHT_AHEAD): {
    cover: number; settledCover: number; lift: number; lanesBlocked: number; laneCover: number[]; camHeight: number; lookDown: number; riders: number;
    jump: boolean; drawbridge: boolean; hyper: number; fork: boolean; packDepth: number; skirt: number; fit: number;
    moods: Record<string, number>; offsets: Record<string, number>; tallest: number; nearest: number;
    boxes: number[][]; points: number[][];
  } {
    const cam = this.camera;
    cam.updateMatrixWorld();
    const boxes: number[][] = [];
    /** the settled riders' boxes alone (sightFloorLift's riders: no machine change, none leaving or right at the camera) */
    const still: number[][] = [];
    const box = this.caBox;
    const c = this.caCorner;
    let tallest = 0;
    let nearest = Infinity;
    for (const slot of this.slots) {
      for (const r of slot.pack) {
        const g = r.bike.group;
        if (!g.visible || !slot.root.visible) continue;
        // (its parts too: in frames stepped undrawn their matrices are a frame or more old)
        g.updateWorldMatrix(true, true);
        // (exact, from its vertices: a leaning bike's box from its parts' boxes stands much taller than the bike)
        box.setFromObject(g, true);
        if (box.isEmpty()) continue;
        tallest = Math.max(tallest, box.max.y - box.min.y);
        let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, z = Infinity;
        for (let j = 0; j < 8; j++) {
          c.set(j & 1 ? box.max.x : box.min.x, j & 2 ? box.max.y : box.min.y, j & 4 ? box.max.z : box.min.z).applyMatrix4(cam.matrixWorldInverse);
          z = Math.min(z, -c.z);
          c.applyMatrix4(cam.projectionMatrix);
          x0 = Math.min(x0, c.x); x1 = Math.max(x1, c.x); y0 = Math.min(y0, c.y); y1 = Math.max(y1, c.y);
        }
        nearest = Math.min(nearest, z);
        if (z > 0.1) boxes.push([x0, y0, x1, y1]);
        if (z > 0.1 && this.settled(slot, r, cam.position.z)) still.push([x0, y0, x1, y1]);
      }
    }
    const lanes = state.factors.map((_, i) => state.lead + state.facing * i);
    const points: number[][] = [];
    let stillHidden = 0;
    const laneCover = lanes.map((lane) => {
      let hidden = 0;
      for (const a of ahead) {
        const p = new THREE.Vector3(this.laneToX(lane), this.lift(state.dist + a) + 0.5, -a).applyMatrix4(cam.matrixWorldInverse);
        const depth = Math.max(0, -p.z - BEND_START);
        p.x += bend.value.x * depth * depth;
        p.y += bend.value.y * depth * depth;
        p.applyMatrix4(cam.projectionMatrix);
        const inside = ([x0, y0, x1, y1]: number[]) => p.x >= x0 && p.x <= x1 && p.y >= y0 && p.y <= y1;
        const hid = boxes.some(inside);
        if (still.some(inside)) stillHidden++;
        if (hid) hidden++;
        points.push([p.x, p.y, hid ? 1 : 0]);
      }
      return hidden / ahead.length;
    });
    const cover = laneCover.length ? laneCover.reduce((t, v) => t + v, 0) / laneCover.length : 0;
    const fwd = cam.getWorldDirection(c);
    const lookDown = THREE.MathUtils.radToDeg(Math.asin(Math.max(-1, Math.min(1, -fwd.y))));
    const under = this.lift(state.dist - cam.position.z);
    const ex = this.sightExempt(state);
    return {
      cover, settledCover: lanes.length ? stillHidden / (lanes.length * ahead.length) : 0, lift: this.sightLift, lanesBlocked: laneCover.filter((v) => v >= 0.99).length, laneCover, camHeight: cam.position.y - under, lookDown,
      riders: boxes.length,
      jump: ex.jump,
      drawbridge: ex.drawbridge,
      hyper: this.hyperspace.here, fork: !!state.fork, packDepth: this.packDepth, skirt: this.camSkirt, fit: this.camFit,
      moods: { ...this.director.moodWeights }, offsets: { y: this.director.out.y, z: this.director.out.z, aimY: this.director.out.aimY, fov: this.director.out.fov },
      tallest, nearest, boxes, points,
    };
  }

  /** Whether Ed lets the riders hide the road now (question 654): a jump (airborne, leaping, a ramp in the formation's lanes within 1.2 s of riding) or a drawbridge. */
  private sightExempt(state: SimState): { jump: boolean; drawbridge: boolean } {
    const lanes = state.factors.map((_, i) => state.lead + state.facing * i);
    const jump = state.leap > 0 || state.factors.some((f) => ((f as { air?: number }).air ?? 0) > 0)
      || state.ramps.some((r) => r.d > state.dist - 30 && r.d < state.dist + state.speed * 1.2 && lanes.some((l) => Math.abs(l - r.lane) < 0.6));
    return { jump, drawbridge: this.crossings.length > 0 && !!drawbridgeAt(state.dist, this.crossings, 160) };
  }

  /** A rider whose machine is not changing, not leaving the formation, and at least SIGHT_NEAR metres ahead of the camera. */
  private settled(slot: Slot, r: Rider, camZ: number): boolean {
    return slot.root.visible && r.leave < 0 && !r.old && camZ - (slot.root.position.z + r.bike.group.position.z) >= SIGHT_NEAR;
  }

  /** A rider's top, world height: its model's true top (measured once, from its vertices) over where it rides. */
  private riderTop(slot: Slot, r: Rider): number {
    const bike = r.bike;
    let share = this.modelTop.get(bike);
    if (share === undefined) {
      const g = bike.group;
      g.updateWorldMatrix(true, true);
      this.caBox.setFromObject(g, true);
      const base = this.caCorner.setFromMatrixPosition(g.matrixWorld).y;
      share = this.caBox.isEmpty() || !(bike.height > 0) ? 1 : Math.max(1, (this.caBox.max.y - base) / bike.height);
      this.modelTop.set(bike, share);
    }
    return slot.root.position.y + bike.group.position.y + bike.height * share;
  }

  /**
   * The sight-line floor (cinematic.sightFloor; Ed, 2026-12-15, questions 654 and 656): how far to lift the camera so the
   * straight line from it to the road SIGHT_TARGET metres ahead (SIGHT_TARGET_UP over the road, climbs and dips included)
   * clears every settled rider's true top by cinematic.sightMargin; eased up over about a quarter of a second and down
   * over about a second. None during jumps, drawbridges or the wipeout's shot. The aim is left where it was.
   */
  private sightFloorLift(state: SimState, camPos: THREE.Vector3, alive: boolean, swing: number, dt: number): number {
    let want = 0;
    const ahead = cinematic.sightFloor;
    if (ahead > 0 && alive && !this.wipeShot && swing < 0.01 && this.slots.length) {
      const ex = this.sightExempt(state);
      if (!ex.jump && !ex.drawbridge) {
        const targetDepth = camPos.z + ahead;
        const targetY = this.lift(state.dist + ahead) + SIGHT_TARGET_UP;
        for (const slot of this.slots) {
          for (const r of slot.pack) {
            if (!this.settled(slot, r, camPos.z)) continue;
            const depth = camPos.z - (slot.root.position.z + r.bike.group.position.z);
            want = Math.max(want, sightFloor(this.riderTop(slot, r), depth, targetDepth, targetY, cinematic.sightMargin) - camPos.y);
          }
        }
      }
    }
    this.sightLift += (Math.max(0, want) - this.sightLift) * Math.min(1, dt * (want > this.sightLift ? 8 : 1));
    return this.sightLift;
  }

  /** how far ahead of the camera the lead bike is (metres along the view), last frame */
  private leadDepth = 8;
  private forward = new THREE.Vector3();
  private horizonPoint = new THREE.Vector3();
  /** how far the crane-up has pulled the focus out, 0..1 */
  private craneFocus = 0;

  /** distance from the camera, along its view, to a point (metres) */
  private depthOf(x: number, y: number, z: number): number {
    const c = this.camera.position;
    return (x - c.x) * this.forward.x + (y - c.y) * this.forward.y + (z - c.z) * this.forward.z;
  }

  /**
   * Where the lens focuses: on the lead bike, pulled briefly to the obstacle just passed on a near
   * miss, and out to the city below while the camera cranes up at the top of a climb.
   */
  private updateFocus(state: SimState, dist: number, leadX: number, amount: number, dt: number): void {
    this.camera.getWorldDirection(this.forward);
    this.leadDepth = Math.max(1, this.depthOf(leadX, 0.9, 0));
    let target = this.leadDepth;
    // In the side shot of a wipeout: on what it looks at.
    if (this.sideW > 0) {
      const side = Math.max(1, this.depthOf(this.sideAim.x, this.sideAim.y, this.sideAim.z));
      target = Math.exp(THREE.MathUtils.lerp(Math.log(target), Math.log(side), this.sideW));
    }
    const pullK = Math.max(0, look.focusPull);
    if (this.pull) {
      const p = this.pull;
      p.t += dt;
      const o = state.obstacles.find((ob) => ob.id === p.id);
      // Follow it as it rushes past; once it is gone, hold where it was last seen.
      if (o) p.depth = Math.max(2, this.depthOf(this.laneToX(o.lane), 1, dist - o.d));
      // In fast (0.12 s), hold, and ease back to the bike: 0.8 s in all.
      const w = p.t < 0.12 ? THREE.MathUtils.smoothstep(p.t, 0, 0.12)
        : p.t < 0.35 ? 1 : 1 - THREE.MathUtils.smoothstep(p.t, 0.35, 0.8);
      if (p.t >= 0.8) this.pull = null;
      else target = Math.exp(THREE.MathUtils.lerp(Math.log(target), Math.log(p.depth), Math.min(1, w * pullK)));
    }
    // The crane-up: out to the city below, as far as the camera has risen.
    const crane = this.director.crane * Math.min(1, amount) * Math.min(1, pullK);
    this.craneFocus = crane;
    if (crane > 0) target = Math.exp(THREE.MathUtils.lerp(Math.log(target), Math.log(CRANE_FOCUS), crane));
    // Eased, but quickly: a pull should read as a pull, not a cut.
    this.focus = Math.exp(THREE.MathUtils.lerp(Math.log(this.focus), Math.log(target), Math.min(1, dt * 14)));
  }

  /**
   * Over an open drawbridge every bike leaves the near leaf's tip together and comes down on the far one: a
   * kick of the lens as they go, and on landing the suspension squashing (as off a jump ramp), sparks off the
   * tyres and a jolt of the camera. The leap itself is the hump (drawbridge.ts), drawn as part of the road.
   */
  private bridgeLeap(state: SimState, dist: number, crossings: readonly Crossing[]): void {
    const c = crossings.length ? drawbridgeAt(dist, crossings) : null;
    const b = c ? bascule(c) : null;
    // (the flight is drawn for the speed the bikes leave the near tip at: drawbridge.ts flight)
    if (c && b && dist <= b.nearTip) setLeapSpeed(c, state.speed);
    const down = c ? landing(c) : 0;
    const inAir = !!b && dist > b.nearTip && dist < down;
    if (state.alive && !this.wipeShot) {
      if (inAir && !this.bridgeAir) {
        this.fovKick = Math.max(this.fovKick, 3);
        this.onBridgeLeap?.('off');
      } else if (!inAir && this.bridgeAir && b && dist >= down) {
        this.shake = Math.max(this.shake, 0.75);
        this.fovKick = Math.max(this.fovKick, 3.5);
        for (const slot of this.slots) {
          slot.touchT = 0;
          this.bursts.debris(slot.x, 0.1, dist, SPARK, 26, state.speed * 0.4, 0.05);
          this.bursts.debris(slot.x, 0.25, dist, WRECKAGE, 6, state.speed * 0.3, 0.08);
        }
        this.onBridgeLeap?.('land');
      }
    }
    this.bridgeAir = inAir;
  }

  /** @param alpha how far we are between the last two simulation steps, 0..1 */
  /** What is left of this frame's model-building budget (ms), after the obstacles have had theirs. */
  buildRoom(): number {
    return Math.max(0, this.obstacles.buildRoom() - this.gameBodies.spent - this.prebuildSpent);
  }

  render(state: SimState, alpha: number, dt: number, holdPicture = false): void {
    // The wider ribbon (ribbonWidth.ts): the drawn lane eases wider with the void (strip.here, as of the last frame).
    this.lane = this.t.laneWidth * ribbonLaneScale(this.hyperspace.here, look.ribbonWidth);
    this.rings.laneWidth = this.lane;
    this.rings.sunk = this.t.hyperspacePuzzle;
    this.rings.archPolys = look.polys > 0;
    groveDim.offRoad = look.treeDim;
    const dist = state.prevDist + (state.dist - state.prevDist) * alpha;
    const leadLane = state.prevLeadX + (state.leadX - state.prevLeadX) * alpha;

    this.bloom.strength = look.bloomStrength;
    this.bloom.radius = look.bloomRadius;
    this.bloom.threshold = look.bloomThreshold;
    this.renderer.toneMappingExposure = look.exposure;

    // the rules moved the corridor (a split taken in hyperspace with arches): taken up at once, the lanes held where they
    // were drawn and eased across after
    const corridorMid = (state.corridorLeft + state.corridorRight) / 2;
    if (corridorMid !== this.roadCentre) {
      this.laneShift += corridorMid - this.roadCentre;
      this.roadCentre = corridorMid;
      this.world.laneOrigin = state.corridorLeft;
    }
    if (this.laneShift !== 0) {
      this.laneShift *= Math.exp(-Math.max(0, dt) * LANE_SHIFT_RATE);
      if (Math.abs(this.laneShift) < 1e-3) this.laneShift = 0;
    }
    this.world.quickSplits = this.t.hyperspaceArches ? state.hyperspace : null;
    this.bendDist = dist;
    // the split ahead, and the one last taken: how far the floor has come round under its half
    if (this.t.hyperspaceArches) {
      const f = state.fork;
      if (f) {
        // (which way its other half goes, once it is the split in view: World.splitD)
        const sign = this.world.splitD === f.d ? Math.sign(this.world.splitApart(f.d + 400)) : 0;
        this.splitAhead = { d: f.d, sign: sign || (this.splitAhead?.d === f.d ? this.splitAhead.sign : 0) };
      } else if (this.splitAhead) {
        // (taken as the bikes reached it; one called off, the strip ending first, leaves nothing)
        if (dist >= this.splitAhead.d - 2 && this.splitAhead.sign) this.splitTaken = { ...this.splitAhead, until: 0 };
        this.splitAhead = null;
      }
      const k = this.splitTaken;
      if (k) {
        // (round by the next arch: the split ahead's, or where the rules will stand the next; never more than SPLIT_ROUND_MOST on)
        k.until = Math.min(k.d + SPLIT_ROUND_MOST, Math.max(k.d + 200, (f ? f.d : state.nextForkD) - this.t.archBefore));
        const u = Math.max(0, Math.min(1, (dist - k.d) / (k.until - k.d)));
        this.splitCommit = u * u * (3 - 2 * u);
        if (u >= 1) this.splitTaken = null;
      } else this.splitCommit = 1;
    }
    this.rowsNow = state.obstacles;
    const roads = roadView(state);
    // (your own branch coming in, as the branch not taken's joining road, drawn only as your road: curveAway.ts fitJoins, question 647)
    roads.aux = fitJoins(roads.aux, roads.road);
    this.sideRoads = roads.aux;
    let drops = (this.drops = this.dropPlanner.update(state, this.t, look.drops, dt));
    // Hyperspace: no broken deck anywhere near it (Ed, 2026-12-07; the rules keep river crossings away, planCrossings,
    // and make no level change there at all). Taken out before anything is drawn from them.
    if (state.hyperspace.length && drops.size) {
      const kept = new Map([...drops].filter(([, p]) => !nearStrip(state.hyperspace, p.edge - 200, p.edge + p.length + 100)));
      if (kept.size !== drops.size) drops = this.drops = kept;
    }
    const crossings = (this.crossings = this.riverPlanner.update(state, this.t, look.rivers));
    // Over an open drawbridge everything on the road rides the invisible hump (drawbridge.ts): up the near leaf,
    // over the gap, down the far leaf. It is drawn as part of the road's height, so the bikes, the camera and
    // anything else on the road follow it; the road itself is cut away there (the leaves are the bridge's own).
    const humpAt = (d: number) => humpY(d, crossings);
    if (drops.size) {
      // Off a broken deck the bikes fall in an arc: everything is drawn relative to the lead bike's height.
      const ride = (d: number) => rideElevation(roads.road, d, roads.aux, drops, (f) => laneJag(leadLane, f)) + humpAt(d);
      this.elevation = ride(dist);
      this.lift = (d) => roadElevation(roads.road, d, roads.aux, drops) + humpAt(d) - this.elevation;
      this.slope = (ride(dist + 3) - ride(dist - 3)) / 6;
      this.mirrorY = roadElevation(roads.road, dist, roads.aux, drops) - this.elevation;
    } else {
      const deck = roadElevation(roads.road, dist, roads.aux);
      const up = humpAt(dist);
      this.elevation = deck + up;
      this.lift = drawbridgeAt(dist, crossings, 500)
        ? (d) => roadElevation(roads.road, d, roads.aux) + humpAt(d) - this.elevation
        : (d) => roadElevation(roads.road, d, roads.aux) - this.elevation;
      this.slope = (this.lift(dist + 3) - this.lift(dist - 3)) / 6;
      // The wet road's reflection mirrors the road's own plane, the deck below the hump.
      this.mirrorY = -up;
    }
    this.world.uneven.uUneven.value = look.uneven;
    this.world.deckThickness = look.deckThickness;
    this.world.waterSky.uWaterSky.value = look.riverSky;
    this.obstacles.hazard = look.hazard;
    this.obstacles.hazardCalm = look.hazardCalm;
    this.obstacles.setLight({ highlight: look.obstacleHighlight, wash: look.obstacleWash, rim: look.obstacleRim, fill: look.obstacleFill, selfLit: look.obstacleSelfLit, whiteCap: look.obstacleWhiteCap });
    if (this.slots.length) {
      let lo = Infinity;
      let hi = -Infinity;
      for (const sl of this.slots) {
        lo = Math.min(lo, sl.x);
        hi = Math.max(hi, sl.x);
      }
      this.obstacles.setWash((lo + hi) / 2, (hi - lo) / 2 + this.lane * 0.5);
    }
    this.walls.calmK = look.hazardCalm;
    this.obstacles.mechMotion.value = look.mechMotion;
    this.obstacles.mechTrack.value = look.mechTrack;
    this.obstacles.duels.share = look.duels;
    this.obstacles.mechFall = look.mechFall;
    this.obstacles.sceneFall = look.sceneFall;
    this.obstacles.duels.strength = look.fights;
    // (crossfire: more from the military stage up; at 1, ?crossfire=often, every pair that can)
    this.obstacles.duels.cross = look.crossfire >= 1 ? 1 : look.crossfire * (state.score >= 1e5 ? 1 : 0.6);
    this.obstacles.idleRate = look.obstacleMotion;
    this.paintScene();
    let pt = perfStart();
    if (perf.on && crossings.length !== this.perfRivers) {
      perfNote(crossings.length > this.perfRivers ? 'river planned' : 'river passed');
      this.perfRivers = crossings.length;
    }
    // Gantries and footbridges stand aside for anything taller passing under them (question 525; clearance.ts).
    const tallThings = state.offRoad.length ? [...state.obstacles, ...state.offRoad] : state.obstacles;
    this.world.tall = tallSpans(tallThings, OBSTACLE_SCALE * (1 + HAZARD.taller * Math.min(1, Math.max(0, look.hazard))), 8, this.tallBuf);
    if (drops.size) this.world.update(dist, roads, drops, this.elevation, crossings);
    else this.world.update(dist, roads, NO_DROPS, this.mirrorY !== 0 ? this.elevation : undefined, crossings);
    this.bridgeLeap(state, dist, crossings);
    this.brokenDecks.update(drops.size ? this.placeDrop(roads, dist) : null, dt);
    pt = perfSlow(pt, 'world update');
    // (the puzzle field's road curves less in hyperspace, easing with the void: Ed, 2026-12-09, "less curve")
    // (and changes more slowly there, by `bendRate`: the curve's wander is followed at that share of the distance ridden,
    // added up so a change of rate never jumps it; Ed, 2026-12-09, "I don't mind the curve, but it changes too quickly")
    if (this.t.hyperspacePuzzle) {
      const rate = 1 - (1 - look.puzzleShape.bendRate) * this.hyperspace.here;
      const step = dist - this.bendLast;
      this.bendAlong += Number.isFinite(step) && Math.abs(step) < 500 ? step * rate : 0;
      if (!Number.isFinite(this.bendAlong) || !Number.isFinite(step) || Math.abs(step) >= 500) this.bendAlong = dist;
      this.bendLast = dist;
    }
    updateBend(this.t.hyperspacePuzzle ? this.bendAlong : dist, look.bend * (this.t.hyperspacePuzzle ? 1 - (1 - look.puzzleShape.bend) * this.hyperspace.here : 1));
    this.drawStrip(state, roads, dist, dt);
    // (only with arches, where the strip is one flat floor to stand them on: without, the ribbon twists and rolls with
    // nothing beside it, and a tree would hang in space)
    // (with arches: the trees the rules planted, beside the road and in its lanes, never on a side road)
    this.grove?.update({
      dist, here: this.t.hyperspaceArches ? this.hyperspace.here : 0,
      // (and a gauntlet's forest: the same trees, chosen here, scenery only; forest.ts)
      plantings: this.withForest(state, roads, dist),
      lane: this.lane,
      hazard: live.hazard.color,
      starfield: state.score >= this.t.starfieldAt,
      // (a tree in a lane a bike is in: lit in the hazard colour, as a pole is; Ed, 2026-12-12)
      threats: new Set(state.obstacles.filter((o) => o.tree !== undefined && state.factors.some((_, i) => Math.abs(o.lane - (state.lead + state.facing * i)) < 0.5)).map((o) => o.id)),
      // (placed as the poles are, by lane: the strip's swing at a split comes with the twist, for everything alike; once
      // placed a tree stays put, those beside a branch not taken going up it as it bends away, as its poles do)
      // (never an obstacle tree hidden; a scenery tree never on a side road: groveX.ts)
      toX: (pl) => Forest.owns(pl) ? this.laneToX(pl.x) : groveX(pl, { forkD: state.fork ? state.fork.d : null, aux: roads.aux, awayShift: (a, d) => this.world.awayShift(a, d), laneToX: this.laneToX }),
    }, dt);
    // (the transition: below tuning.starfieldAt the mountains alone, from it the Dirichlet dots, eased over a couple of
    // seconds: Ed, 2026-12-12, "Before the transition there's no starfield at all. When the transition happens, the
    // mountains fade away and the sky fills with dirichlet dots")
    const toStarfield = state.score >= this.t.starfieldAt ? 1 : 0;
    this.starfield += (toStarfield - this.starfield) * Math.min(1, dt * 0.7);
    if (Math.abs(toStarfield - this.starfield) < 1e-3) this.starfield = toStarfield;
    // (the horizon: the void at the bikes with the lead-in, which starts the moment a strip's start or end is placed)
    const strip = this.hyperspace.horizon;
    pt = perfSlow(pt, 'hyperspace update');
    // (with arches the range stays as the strip's horizon, the mountains phase, and gives way to the vortex, the
    // starfield phase, as the bikes' speed climbs from hyperspace's entry speed to its last: backdropMix; Ed, 2026-12-12)
    this.zeta.update(dist, look.zetaRange * (1 - strip * (this.t.hyperspaceArches ? this.backdropMix(state.speed) : 1)));
    pt = perfSlow(pt, 'zeta update');
    this.sky.update(dt, look.sky * (1 - strip), this.camera, this.renderer.domElement.height);
    this.lightFlash(Math.max(this.sky.flash, look.quality >= 3 ? 0 : this.punch));
    pt = perfSlow(pt, 'sky update');
    this.obstacles.walls = state.walls;
    this.branchState = state;
    // The strip's poles are drawn by the strip (hyperspace.ts), not as obstacle models.
    const things = state.offRoad.length ? [...state.obstacles, ...state.offRoad] : state.obstacles;
    this.obstacles.update(
      state.hyperspace.length ? things.filter(this.noPoles) : things,
      dist, this.placeObstacle, dt,
      // Lit (in the hazard colour) only if it would harm the bike in its lane if you don't steer: a pack of yours is
      // in its lane right now and the number is at least that pack's prime (Ed, 2026-12-10). A smash wall the same,
      // lane by lane: each bike meets only the part in its own lane (sim.ts), so each part says whether it would
      // harm the pack that meets it (until 2026-12-10 the whole wall lit if it would hurt any pack).
      (o) => state.factors.some((f, i) => Math.abs(o.lane - (state.lead + state.facing * i)) < 0.5 && o.level >= f.p),
    );
    this.footfalls();
    // A market's stalls along the pavements and lights across the road (market.ts), on the obstacles' materials.
    this.obstacles.marketScenery.update(state.market, dist, this.placeObstacle, this.lane);
    pt = perfSlow(pt, 'obstacles update');
    // Mechs beside the road, after the obstacles so they take only what is left of the build budget.
    this.roadside.update(dist, dt, this.world, state, look.roadside, crossings);
    // Mechs and tanks fight (duels.ts), once the roadside has placed its mechs (some of them opponents for the road's).
    this.obstacles.fight(this.roadside.partners);
    pt = perfSlow(pt, 'roadside update');
    this.walls.update(
      state.walls, state.obstacles, dist,
      (lane, d) => ({ x: this.laneToX(lane), y: this.lift(d) }),
      (prime) => state.factors.some((f) => prime >= f.p),
      dt,
    );
    this.ramps.update(state.ramps, dist, (r) => ({ x: this.laneToX(r.lane), y: this.lift(r.d) }), dt);
    this.runups.update(state.ramps, dist, state.speed, dt, look.rampRunup, look.uneven, this.laneToX, this.lift);
    this.rings.update(
      state.ramps, dist, state.speed, dt, state.factors.map((_, i) => state.leadX + state.facing * i),
      (2 * Math.tan(THREE.MathUtils.degToRad(this.camera.fov) / 2)) / Math.max(1, this.renderer.domElement.height),
      this.laneToX, this.lift, (x, ahead) => this.hyperspace.skirtAt(x, ahead),
    );
    // (with arches, your road as you are lined up for it, past a fork not yet taken, as the strip draws it)
    // (a breather's aurora, in the mountains: coming in as it nears, gone as it ends; rules 31, aurora.ts)
    let auroraWant = 0;
    for (const b of state.breathers ?? []) {
      if (b.setpiece !== 'aurora') continue;
      const inK = THREE.MathUtils.smoothstep(dist, b.d0 - 500, b.d0 + 100);
      const outK = 1 - THREE.MathUtils.smoothstep(dist, b.d1 - 250, b.d1 + 50);
      auroraWant = Math.max(auroraWant, inK * outK);
    }
    this.aurora.update(dt, auroraWant * this.hyperspace.here, this.beat, this.camera, this.hyperspace.climbAt(0));
    this.encounterScenery(state, roads, dist, dt);
    // (the rifts, and the lanes your bikes are steering for: the rules' own reading, for their red: rowLanes.ts)
    this.rowLanes.rifts = state.rifts ?? [];
    this.rowLanes.steerLanes = state.factors.map((_, i) => state.lead + state.facing * i);
    this.rowLanes.update(this.t.hyperspacePuzzle, this.t.hyperspaceArches ? roads.road : state.road, state.hyperspace, state.ramps, state.factors.map((_, i) => state.leadX + state.facing * i), dist, state.speed, dt, this.lane, this.laneToX, this.lift, this.t.hyperspaceArches, undefined, this.t.hyperspaceArches ? this.exitRowAt : undefined);
    // the lane dots on the side ribbons as the strip drew them this frame (the branch not taken, the roads merging in)
    if (this.t.hyperspaceArches) this.rowLanes.addSides(this.t.hyperspacePuzzle, this.hyperspace.sides, dist);
    this.wrecks.update(dist, dt, this.bursts, !state.alive || this.wipeShot, this.lift);
    // Sparks, debris and flashes rest on the surface as drawn: the road's levels and ramps, a broken deck, the
    // drawbridge's leaves (none over its channel), a jump ramp's face and the barriers (Ed, 2026-12-07: sparks clipped into the floor).
    this.floor = roadFloor(this.lift, crossings, state.ramps, this.laneToX, { width: RAMP_WIDTH * this.lane, length: RAMP_LENGTH, height: RAMP_HEIGHT },
      (d) => this.world.barriersAt(d),
    );
    this.bursts.update(dist, dt, this.lift, this.floor, this.elevation);
    pt = perfSlow(pt, 'walls, ramps, wrecks update');
    // The era first, so bikes new to the formation come in it; then whoever still rides the old era changes.
    this.followEra(state, dt);
    const formed = budgetNow();
    const rebuilt = this.syncFormation(state, leadLane);
    // (a formation rebuilt has built or fetched its bikes: that is this frame's building done, so the riders' bodies, the
    // bikes built ahead and the pause screen's riders wait for the next)
    if (rebuilt) this.obstacles.spendBuild(formed);
    this.restyle();
    this.rideIncoming(state, alpha, dist, dt);
    pt = perfSlow(pt, 'formation update');
    // The nearest riders' sculpted bodies, in what is left of the frame's build budget, before they are posed.
    this.gameBodies.enabled = look.riderBodies;
    this.bodyCandidates.length = 0;
    for (const slot of this.slots) {
      for (const r of slot.pack) {
        if (r.leave >= 0 || !r.bike.group.parent) continue;
        r.bike.group.getWorldPosition(this.bodyProbe);
        this.bodyCandidates.push({ bike: r.bike, key: bikeKey(slot.prime, r.bike.spec.era), dist: this.bodyProbe.distanceTo(this.camera.position) });
      }
    }
    // (a bike built ahead for the next number, never yet ridden, takes no body in the pool: it rides in as one built at
    // the change would, so building ahead changes nothing on the screen)
    this.gameBodies.update(this.bodyCandidates, (key) => (this.bikePool.get(key) ?? []).filter((b) => !this.builtAhead.has(b)), this.obstacles.buildRoom());
    this.prebuildEra(state, rebuilt);
    pt = perfSlow(pt, 'rider bodies');

    // --- Bikes --------------------------------------------------------------
    const alive = this.crashTime < 0;
    const leadX = this.laneToX(leadLane);
    // The drawn lane widening or narrowing (ribbonWidth.ts) is not a move across: last frame's place and the sweep's
    // gap are taken at this frame's lane width (exactly as before when the width holds).
    if (this.lastLane !== this.lane) {
      const r = this.lastLane > 0 ? this.lane / this.lastLane : 1;
      this.lastLeadX *= r;
      this.sweepGap *= r;
      this.lastLane = this.lane;
    }
    const lateralSpeed = dt > 0 ? (leadX - this.lastLeadX) / dt : 0;
    // How far the formation moved across this frame, and still has to go. When the formation has
    // just closed ranks its line jumps a lane; that is not a move, and `settle` slides the bikes over.
    const moved = rebuilt ? 0 : leadX - this.lastLeadX;
    this.lastLeadX = leadX;
    const goal = this.laneToX(state.lead) - leadX;
    const togo = alive ? Math.abs(goal) : 0;
    // The sweep (src/render/laneMass.ts): the line the bikes chase, in lanes. It follows the rules'
    // lane no faster than they move, but speeds up and brakes rather than starting and stopping dead,
    // and carries its speed through a run of presses. Closing ranks moves it with the line.
    const lw = this.lane;
    // (Closing ranks moves each rider's own sweep with the line too: src/render/riderVariety.ts.)
    const ranksShift = rebuilt ? leadLane - this.sweepLane : 0;
    if (rebuilt) {
      this.sweep.x += leadLane - this.sweepLane;
      if (this.sweep.past !== undefined) this.sweep.past += leadLane - this.sweepLane;
    }
    this.sweepLane = leadLane;
    // Calm (src/render/calmLane.ts): is anything close ahead in the lanes the formation is leaving,
    // entering or drawn in? Nothing: it drifts across slowly; something: today's quick change.
    {
      const n = this.slots.length;
      let lo = Math.min(state.leadX, state.lead, this.sweep.x);
      let hi = Math.max(state.leadX, state.lead, this.sweep.x);
      let reach = 0;
      for (let i = 0; i < n; i++) reach = Math.max(reach, Math.abs(this.slots[i].lag) / lw);
      const end = state.facing * Math.max(0, state.factors.length - 1);
      lo = Math.min(lo, lo + end) - reach;
      hi = Math.max(hi, hi + end) + reach;
      const danger = !alive || look.laneCalm <= 0 ? 1 : Math.max(
        this.shoved > 0 ? 1 : 0,
        clearDanger(lo, hi, state.obstacles, state.obstacles.length, state.dist, state.speed, look.laneCalmAhead, CALM.fade),
        clearDanger(lo, hi, state.ramps, state.ramps.length, state.dist, state.speed, look.laneCalmAhead, CALM.fade),
      );
      const moving = this.changing || state.lead !== state.leadX;
      this.calm = calmStep(this.calm, danger, dt, moving, Math.min(1, look.laneCalm));
    }
    calmBody(this.calm, MASS.lean.omega, MASS.lean.zeta, this.calmB);
    // The sweep's settings, kept for each rider's own sweep (clearly individual riders, question 534).
    let sweepGlide = 0;
    let sweepFirm = 0;
    let swingCalm = 1;
    if (!alive) {
      this.sweep.x = leadLane;
      this.sweep.v = 0;
      this.sweep.past = undefined;
    } else {
      const q = this.sweepQuick;
      q.v = 1 / Math.max(0.01, this.t.laneChangeTime);
      q.accel = MASS.sweep.accel / MASS_LANE;
      q.brake = MASS.sweep.brake / MASS_LANE;
      const lim = sweepLimits(this.calm, q, look.laneCalmTime, state.lead - this.sweep.x, this.sweepLim);
      // The glide into the lane, for a quick change (a calm one's own ease is already slow).
      const glide = look.laneGlide > 0 ? look.laneGlide * (1 - this.calm) : 0;
      // Or, in its place, the swing past the centre and back (question 531): in lanes, within a quarter of a
      // lane, gentler in a calm drift, whose brake is its own.
      swingCalm = 1 + (MASS.swing.calm - 1) * this.calm;
      const swing = riderSwingLanes(look.laneSwing, 1, lw, MASS.swing.line, swingCalm);
      const firm = MASS.glide.brake / MASS_LANE;
      sweepGlide = glide;
      sweepFirm = swing > 0 ? firm + (lim.brake - firm) * this.calm : firm;
      sweepStep(this.sweep, state.lead, lim.v, lim.accel, lim.brake, dt, glide, sweepFirm, swing);
      const off = this.sweep.x - leadLane;
      if (Math.abs(off) > lim.gap) this.sweep.x = leadLane + Math.sign(off) * lim.gap;
    }
    // How far the sweep is from the rules' line (metres), and how far it moved this frame.
    const sweepGapWas = this.sweepGap;
    this.sweepGap = alive ? look.laneSweep * (this.sweep.x - leadLane) * lw : 0;
    const chase = moved + this.sweepGap - sweepGapWas;
    const sweeping = alive && look.laneSweep > 0 && (this.sweep.v !== 0 || this.sweep.x !== state.lead);
    // A press while the sweep is still under way carries on the same move: nobody waits their turn again.
    if (togo > 0 && !this.changing) this.staggerStart(Math.sign(goal));
    this.shoved = Math.max(0, this.shoved - dt);
    this.changing = togo > 0 || sweeping;
    const targetLean = alive ? THREE.MathUtils.clamp(-lateralSpeed * (MASS_LANE / this.lane) * 0.022, -0.6, 0.6) : 0;
    this.lean += (targetLean - this.lean) * Math.min(1, dt * 14);
    // How fast it feels: 0 at the start, 1 at 65 m/s (the number 1,000), still growing, gently, past it.
    const feel = speedFeel(state.speed, this.t);
    const fullK = this.t.startSpeed / this.t.fullSpeed;
    // Up to 65 m/s exactly as before (0.5 + speed / 65); past it the streaks keep lengthening, more and more slowly.
    const streak = alive ? look.trailLength * (0.5 + fullK + (1 - fullK) * feel) : 0.01;

    const pitch = Math.atan(this.slope);
    // How far the lead bike is above the road under it: more than nothing only in a fall off a broken deck.
    const leadAbove = drops.size ? Math.max(0, -this.mirrorY) : 0;
    let left = Infinity;
    let right = -Infinity;
    // where the bikes are drawn, wander and late start and all (for the camera's fit on the wider ribbon)
    let drawnLeft = Infinity;
    let drawnRight = -Infinity;
    let leadSlot: Slot | undefined;
    let deepest = 0;
    // The formation is changing lanes: nobody wanders while that happens.
    const shifting = Math.abs(lateralSpeed) > 0.5 * (this.lane / MASS_LANE);
    this.driftTime += dt * look.driftSpeed;
    this.landDip = 0;
    this.bridgeAir = false;
    this.slots.forEach((slot, i) => {
      let driftLean = 0;
      if (alive && this.era === 'figure' && look.hop > 0) {
        // The riders of light cross with the rules' line (laneHop.ts): drawn where the rules have them, arriving as the
        // rules arrive, with no trailing in their turns, no slow drift, no arc, no mass, no lean, no falling back.
        const lagWas = slot.lag;
        slot.lag = onLine(slot.lag, dt);
        if (i === 0) {
          const next = laneNext(leadLane, state.lead);
          if (this.hopNext !== null && next !== this.hopNext && !rebuilt) this.hopped = true;
          this.hopNext = next;
        }
        for (const r of slot.pack) {
          r.sweep = r.sweepGap = undefined;
          r.lag = slot.lag;
          r.lagSpeed = 0;
          r.hold = 0;
          if (r.flock) r.flock.step(dt, 0, 1, 0, 1, FLOCK.max);
        }
        slot.mass = 0;
        slot.tight = 0;
        slot.arc = 0;
        slot.lean += (0 - slot.lean) * Math.min(1, dt * 14);
        slot.yaw = slot.body ? slot.body.yawStep(dt, 0, state.speed, 0) : 0;
        slot.drop = slot.body ? slot.body.dropStep(dt, 0, state.speed, 0) : 0;
        slot.settle *= Math.exp(-dt * 16);
        // They still float about within their lane, holding their line only while they cross or change.
        const busy = shifting || slot.lag !== lagWas || Math.abs(slot.settle) > 0.05 || slot.pop < 1
          || slot.pack.some((r) => r.old !== null || r.pop < 1 || r.leave >= 0);
        slot.calm = busy ? Math.max(0, slot.calm - dt * 6) : Math.min(1, slot.calm + dt * 1.5);
        const calm = slot.calm * slot.calm * (3 - 2 * slot.calm);
        const drift = look.drift * (slot.power > 1 ? 0.5 : 1) * this.lane * calm * wander(this.driftTime, slot.phase);
        slot.drift = drift;
        slot.x = leadX + state.facing * i * this.lane + slot.settle + drift + slot.lag;
      } else if (alive) {
        if (i === 0) this.hopNext = null;
        // Each rider follows the formation into the next lane in their turn; the bike sits where
        // its riders are on average, and leans into its own move rather than the formation's.
        const lagWas = slot.lag;
        // Danger: anything about to be judged in the lanes between where this bike is drawn, where
        // the rules have it now and where it is heading.
        const real = state.leadX + state.facing * i;
        const drawn = real + slot.lag / lw;
        const target = state.lead + state.facing * i;
        const lo = Math.min(real, drawn, target);
        const hi = Math.max(real, drawn, target);
        const danger = slot.lag !== 0 || togo > 0
          ? Math.max(
            this.shoved > 0 ? 1 : 0,
            laneDanger(lo, hi, state.obstacles, state.obstacles.length, state.dist, state.speed, PEEL.near, PEEL.far),
            laneDanger(lo, hi, state.ramps, state.ramps.length, state.dist, state.speed, PEEL.near, PEEL.far),
          )
          : 0;
        const tightWas = slot.tight ?? 0;
        const tight = (slot.tight = tightWas + (danger - tightWas) * Math.min(1, dt * (danger > tightWas ? TIGHTEN_ON : TIGHTEN_OFF)));
        let sum = 0;
        let count = 0;
        // Clearly individual riders (src/render/riderVariety.ts): each chases a sweep of its own, its swing
        // its own size and timing, all of it shrinking back to the shared one near anything about to be judged.
        const vary = look.laneSweep > 0 ? varietyAmount(look.riderVariety, tight) : 0;
        // The flock (src/render/flock.ts): each rider moving across falls back along the road and catches up.
        const flock = Math.min(1, Math.max(0, look.flock));
        const laneSpeed = lw / Math.max(0.01, this.t.laneChangeTime);
        // (A long pack's back riders fall back further and catch up more slowly: `flockLong`.)
        let packN = 0;
        for (const r of slot.pack) if (r.leave < 0) packN++;
        let rank = 0;
        for (const r of slot.pack) {
          if (r.leave >= 0) continue;
          const riderLagWas = r.lag;
          const fl = flockLong(flockLength(rank++, packN), FLOCK_LONG);
          if (slot.pop < 1) {
            // (a bike still riding up into its place follows no lane change until it is there: one the formation
            // made as it was born, pushed in off an edge, left it trailing off the road; Ed, 2026-12-15, question 649)
            r.sweep = r.sweepGap = undefined;
            this.stopTrailing(r);
          } else if (look.riderVariety > 0 && look.laneSweep > 0) {
            const gap = this.riderSweep(r, state.lead, leadLane, ranksShift, vary, dt, sweepGlide, sweepFirm, swingCalm);
            const was = r.sweepGap ?? gap;
            r.sweepGap = gap;
            this.trail(r, moved, togo, dt, tight, gap, moved + gap - was);
          } else {
            r.sweep = r.sweepGap = undefined;
            this.trail(r, moved, togo, dt, tight, this.sweepGap, chase);
          }
          if (flock > 0 || r.flock) {
            const ft = flockTraits(r.head, vary, FLOCK_TRAITS);
            const across = dt > 0 ? (moved + r.lag - riderLagWas) / dt : 0;
            (r.flock ??= new FlockDrop()).step(dt, across, laneSpeed, flock * ft.size * fl.size, ft.timing, flockCap(tight, look.peelTighten * (1 - flockLength(rank - 1, packN)), fl.max), fl.slow, fl.max);
          }
          sum += r.lag;
          count++;
        }
        slot.lag = count ? sum / count : 0;
        const ownMove = moved + slot.lag - lagWas;
        const ownSpeed = dt > 0 ? ownMove / dt : 0;
        // Mass (src/render/laneMass.ts): the bike hangs from where the peel puts it on a damped
        // spring, so it holds back as it sets off and runs a little past its lane before settling...
        const body = (slot.body ??= new LaneBody());
        const massWas = slot.mass ?? 0;
        // (With the glide on, a heavier settle: less swing, more damping.)
        const heavy = look.laneGlide > 0;
        let mass = body.step(dt, ownMove, look.laneOvershoot * this.calmB.overshoot * (heavy ? MASS.glide.overshoot : 1), MASS.overshoot.limit * lw, lw, heavy ? MASS.glide.zeta : MASS.overshoot.zeta);
        // ...never adding to a trail past what the danger tighten allows.
        const cap = peelCap(lw, calmLoose(this.calm, this.peelLoose()), PEEL.tight, tight, look.peelTighten);
        if (mass * slot.lag > 0 && Math.abs(slot.lag + mass) > cap) mass = Math.sign(mass) * Math.max(0, cap - Math.abs(slot.lag));
        slot.mass = mass;
        // It leans into its own move: a flick away first, deeper in, back past upright, a small wobble.
        // (In lanes: the lean is as it was on 2.4 m lanes, lane for lane, however wide they are.)
        const cb = this.calmB;
        const pathV = dt > 0 ? (ownMove + mass - massWas) / dt : 0;
        // (Each bike its own lean and drop back, clearly individual riders: its front rider's traits.)
        const tr = riderTraits(this.slotId(slot), vary, this.traits);
        const massLean = body.leanStep(dt, pathV * (MASS_LANE / lw), look.laneLean, cb.flick, cb.leanOmega, cb.leanZeta, look.laneLeanModel, this.calm, look.laneGlide > 0 && look.laneSwing <= 0 ? 1 + (MASS.glide.leanOut - 1) * (1 - this.calm) : 1);
        // (the figures of light have no mass: they lean into their sideways speed and straighten as it eases, never
        // flicking away first nor leaning back as they stop; Ed, 2026-12-09)
        slot.lean = riderLean(this.era === 'figure' ? body.plainLean : massLean, tr.lean, LEAN_CAP);
        // ...and turns its nose along its drawn path (the real shape, question 529), in real metres per second.
        slot.yaw = body.yawStep(dt, pathV, state.speed, Math.min(1, look.laneLeanModel));
        // ...and in a fast change falls a little behind its place, then catches up (held in near anything being judged).
        // (With the flock each rider falls back on its own instead, the same at any speed: src/render/flock.ts.)
        slot.drop = body.dropStep(dt, pathV, state.speed, Math.max(0, look.laneDropBack) * (1 - tight) * tr.drop * (1 - flock));
        // ...and swings back a little as it crosses, an arc into the move rather than a slide.
        const swing = Math.min(1, Math.abs(ownSpeed) * this.t.laneChangeTime / lw);
        slot.arc = (slot.arc ?? 0) + (swing - (slot.arc ?? 0)) * Math.min(1, dt * 9);
        slot.settle *= Math.exp(-dt * 16);
        // Each bike wanders a little within its lane, and holds its line while it changes lane,
        // slides into a new place, rides up or changes machine, so it never fights those moves.
        const busy = shifting || Math.abs(slot.settle) > 0.05 || slot.pop < 1
          || slot.pack.some((r) => r.old !== null || r.pop < 1 || r.leave >= 0 || r.hold > 0 || Math.abs(r.lag) > 0.01);
        slot.calm = busy ? Math.max(0, slot.calm - dt * 6) : Math.min(1, slot.calm + dt * 1.5);
        const calm = slot.calm * slot.calm * (3 - 2 * slot.calm);
        // A pack drifts as one, and only half as far: its riders already sit to either side of the line.
        const room = slot.power > 1 ? 0.5 : 1;
        const drift = look.drift * room * this.lane * calm * wander(this.driftTime, slot.phase);
        // Lean a touch into the drift, as into a lane change.
        if (dt > 0) driftLean = THREE.MathUtils.clamp(-((drift - slot.drift) / dt) * (MASS_LANE / this.lane) * 0.15, -0.08, 0.08);
        slot.drift = drift;
        slot.x = leadX + state.facing * i * this.lane + slot.settle + drift + slot.lag + mass;
      } else {
        slot.lean += (0 - slot.lean) * Math.min(1, dt * 14);
        for (const r of slot.pack) {
          r.sweep = r.sweepGap = undefined;
          if (r.flock) r.flock.step(dt, 0, 1, 0, 1, FLOCK.max);
        }
        slot.yaw = slot.body ? slot.body.yawStep(dt, 0, state.speed, 0) : 0;
        slot.drop = slot.body ? slot.body.dropStep(dt, 0, state.speed, 0) : 0;
        slot.arc = 0;
        slot.tight = 0;
      }
      // Off a broken deck each lane leaves the ragged edge at its own place, falls in an arc, and lands
      // hard: down on its suspension and back, in a shower of sparks.
      let fallY = 0;
      let fallPitch = 0;
      let above = 0;
      if (drops.size) {
        const lane = slot.x / this.lane + this.roadCentre - this.laneShift;
        const jag = (f: number) => laneJag(lane, f);
        const h = rideElevation(roads.road, dist, roads.aux, drops, jag);
        above = Math.max(0, h - roadElevation(roads.road, dist, roads.aux, drops));
        fallY = h - this.elevation;
        // Nose down with the arc, never as steep as the path itself.
        fallPitch = above > 0.05 ? Math.atan(rideElevation(roads.road, dist + 1, roads.aux, drops, jag) - h) * 0.55 : leadAbove > 0.05 ? 0 : pitch;
        if ((slot.above ?? 0) > 0.3 && above <= 0.05 && alive) {
          slot.landT = 0;
          this.bursts.debris(slot.x, 0.15, dist, SPARK, 28, state.speed * 0.5, 0.06);
          this.bursts.debris(slot.x, 0.3, dist, WRECKAGE, 10, state.speed * 0.35, 0.12);
          this.bursts.ring(slot.x, dist, SPARK, 6, 0.35);
          if (i === 0) {
            this.shake = Math.max(this.shake, 0.95);
            this.fovKick = Math.max(this.fovKick, 4);
          }
        }
        if ((slot.landT ?? -1) >= 0) {
          const t = (slot.landT = slot.landT! + dt);
          if (t > 1.2) slot.landT = -1;
          else {
            fallY -= 0.34 * Math.exp(-5 * t) * Math.sin(17 * t);
            fallPitch += 0.09 * Math.exp(-5 * t) * Math.sin(17 * t + 0.6);
          }
        }
      }
      slot.above = above;
      slot.fallY = fallY;
      // A new bike rides up from behind into its place.
      slot.pop = Math.min(1, slot.pop + dt / ARRIVE_TIME);
      const back = (1 - slot.pop) * (1 - slot.pop) * ARRIVE_FROM + PEEL_ARC * (slot.arc ?? 0) * (slot.arc ?? 0);
      // Over a jump ramp: up the face, a flight in an arc, nose high then dipping to land.
      // (Drawing only, src/render/jumpMotion.ts: the rules' air time and landing are kept; a lone rider does a trick.)
      let air = 0;
      let airPitch = 0;
      let squash = 1;
      const trick = (slot.trickNow ??= trickFrame(null, 0));
      trickFrame(null, 0, trick);
      if (slot.jumpT >= 0) {
        slot.jumpT += dt;
        const u = slot.jumpT / Math.max(0.1, this.t.rampAirTime);
        if (u >= 1) {
          slot.jumpT = -1;
          slot.trick = null;
          slot.touchT = 0;
        } else {
          const arc = jumpArc(u, look.jumpHeight, RAMP_HEIGHT);
          air = arc.y;
          airPitch = arc.pitch;
          if (slot.trick) trickFrame(slot.trick, u, trick);
        }
      }
      if ((slot.touchT ?? -1) >= 0) {
        // The landing: the suspension squashes and rebounds, the nose nods.
        slot.touchT! += dt;
        const land = landingBounce(slot.touchT!, look.jumpHeight);
        if (slot.touchT! >= JUMP.landTime) slot.touchT = -1;
        airPitch += land.pitch;
        squash = land.squash;
        if (i === 0) this.landDip = land.dy;
      }
      // A pack is not one rigid block: each of its riders climbs, flies and lands in its own turn (in
      // ridePack), so the lane's root carries none of the jump. (The camera still dips with the front's landing.)
      const rippling = (slot.packT ?? -1) >= 0;
      if (rippling) {
        slot.packT! += dt;
        air = 0;
        airPitch = 0;
        squash = 1;
      }
      // After a wipeout, the new 2's leap: in from behind the wreck, front wheel high, over it, and down into its lane.
      let leapBack = 0;
      if ((slot.leapT ?? -1) >= 0) {
        slot.leapT! += dt;
        const u = slot.leapT! / Math.max(0.1, this.t.leapTime);
        if (u >= 1) {
          slot.leapT = -1;
          if (this.entryLeap) {
            // Play has begun: the first bike is down (as the 'landed' event does after a wipeout).
            this.entryLeap = false;
            this.shake = Math.max(this.shake, 0.7);
            this.fovKick = Math.max(this.fovKick, 3);
            this.bursts.debris(slot.x, 0.15, state.dist, SPARK, 24, state.speed * 0.5, 0.06);
            this.onEntry?.('land');
          }
        } else {
          leapBack = (slot.leapFrom ?? LEAP_FROM) * (1 - u) * (1 - u);
          air += LEAP_HEIGHT * 4 * u * (1 - u);
          const across = 1 - THREE.MathUtils.smoothstep(u, 0.35, 0.95);
          slot.x += ((slot.leapX ?? slot.x) - slot.x) * across;
          // It takes off on its back wheel (the wheelie it rode in on), holds it up the climb, and levels out to land.
          const wheelie = LEAP_WHEELIE * (1 - THREE.MathUtils.smoothstep(u, 0.3, 0.72));
          airPitch += wheelie - (u > 0.7 ? 0.1 * Math.sin((Math.PI * (u - 0.7)) / 0.3) : 0);
          air += WHEELIE_PIVOT * Math.sin(wheelie);
        }
      }
      // The jacket number ticks up part way through the flight (in a pack, each rider's part way through its own: ridePack).
      if (!rippling) {
        if (slot.jumpT < 0 || slot.jumpT >= JUMP_TICK * this.t.rampAirTime) slot.shown = slot.number;
        for (const r of slot.pack) this.putJacket(slot, r, slot.shown);
      }
      // A jumped bike rides in a ring of the ramp's light until a swipe makes it primes again.
      const underMat = slot.under.material as THREE.MeshBasicMaterial;
      if (slot.jumped) underMat.color.copy(live.ramp.color).multiplyScalar(0.55 + 0.25 * Math.sin(this.time * 6 + slot.phase));
      else this.beamColor(underMat.color, slot.color).multiplyScalar(0.4);
      // Over a pole's skirt (hyperspace; drawing only): the rider lifts off ahead of the swell and glides down past it
      // (Ed, 2026-12-08: "to smooth out going over bumps in the ribbon at high speed, the bikes can raise off the surface").
      // (Over the highest swell anywhere under the front rider, not only under its middle; each rider of a pack rides its
      // own, where it is: ridePack. Ed, 2026-12-09: "Light riders go into the ribbon (probably pole skirts again)".)
      const sc = slot.bike.spec.scale;
      slot.ride = this.hyperspace.rideFoot(slot.x, -(back + leapBack), state.speed, RIDE_HALF_W * sc, RIDE_HALF_L * sc);
      air += slot.ride;
      if (drops.size) {
        slot.air = air + fallY;
        slot.root.position.set(slot.x, air + fallY, back + leapBack + (slot.drop ?? 0));
      } else {
        slot.air = air;
        slot.root.position.set(slot.x, air, back + leapBack + (slot.drop ?? 0));
      }
      // A trick turns the bike about its middle, not about the road under its wheels.
      if (trick.flip || trick.roll) {
        const off = trickPivot(trick, TRICK_PIVOT * slot.bike.spec.scale, this.pivotScratch);
        slot.root.position.x += off.x;
        slot.root.position.y += off.y;
        slot.root.position.z += off.z;
      }
      slot.root.scale.set(1, squash, 1);
      // Nose up on a climb, down on a descent. The turn into a lane change is each rider's own (ridePack),
      // not the lane's: turned as one, a long train swung about its front like a rod (Ed, 2026-12-08).
      const roll = (slot.lean + driftLean) * this.leanScale;
      // (Its nose: turned by the lean as before, or along its drawn path with the real shape on, question 529.)
      const m = Math.max(0, Math.min(1, look.laneLeanModel));
      (slot.trail ??= new PathTrail()).record(dist, slot.x, roll * 0.35 * (1 - m) + (slot.yaw ?? 0) * m, roll);
      slot.convoy = true;
      slot.rollNow = roll;
      slot.root.rotation.set((drops.size ? fallPitch : pitch) + airPitch + trick.flip, trick.spin, roll + trick.roll);
      slot.label.visible = false;
      const depth = this.ridePack(slot, state.speed, dt, dist, back + leapBack + (slot.drop ?? 0), streak, alive);
      deepest = Math.max(deepest, depth);
      slot.under.visible = above < 0.4;
      slot.under.position.set(slot.x, drops.size ? 0.03 + fallY - above : 0.03, back + (slot.drop ?? 0) + depth / 2);
      slot.under.scale.set(slot.power > 1 ? 1.5 : 1, 1 + depth / 4, 1);
      setOnRoad(slot.under.material as THREE.Material, true);
      // The camera and the headlight follow the lanes, not each bike's wander or late start, so those show.
      left = Math.min(left, slot.x - slot.drift - slot.lag - (slot.mass ?? 0));
      right = Math.max(right, slot.x - slot.drift - slot.lag - (slot.mass ?? 0));
      drawnLeft = Math.min(drawnLeft, slot.x + (slot.reachL ?? 0));
      drawnRight = Math.max(drawnRight, slot.x + (slot.reachR ?? 0));
      if (i === 0) leadSlot = slot;
    });
    // Bikes that have left the formation ease off and drop back out of sight.
    for (let i = this.leavers.length - 1; i >= 0; i--) {
      const l = this.leavers[i];
      l.t += dt / LEAVE_TIME;
      if (l.t >= 1) {
        this.releaseSlot(l.slot);
        this.leavers.splice(i, 1);
        continue;
      }
      const slot = l.slot;
      const back = l.t * l.t * ARRIVE_FROM;
      slot.ride = 0;
      slot.root.position.set(slot.x, 0, back);
      slot.root.rotation.set(0, 0, 0);
      slot.convoy = false;
      slot.label.visible = false;
      slot.under.position.set(slot.x, SURFACES.glowPool.lift, back);
      setOnRoad(slot.under.material as THREE.Material, true);
      if ((slot.packT ?? -1) >= 0) slot.packT! += dt;
      this.ridePack(slot, state.speed * 0.7, dt, dist, back, streak * 0.5, true);
    }

    // Bikes left on the branch not taken ride on up it, bending away and out of sight with it.
    for (let i = this.departing.length - 1; i >= 0; i--) {
      const g = this.departing[i];
      g.d += g.v * dt;
      const away = g.branch ? this.world.awayShift(g.branch, g.d) : 0;
      const back = dist - g.d;
      if (away === null || back < -DEPART_GONE || back > ARRIVE_FROM) {
        this.releaseSlot(g.slot);
        this.departing.splice(i, 1);
        continue;
      }
      const slot = g.slot;
      const ahead = g.branch ? this.world.awayShift(g.branch, g.d + 2) ?? away : away;
      // (into a rift: down into it, faster and faster)
      const sink = g.branch ? 0 : 7 * (g.cut ?? 0) * (g.cut ?? 0);
      const y = g.branch ? sideRoadElevation(g.branch, g.d, this.drops) - this.elevation : this.lift(g.d) - sink;
      slot.root.position.set(slot.x + away, y, back);
      // Turned to follow the branch's bend (and leaning into it).
      const yaw = Math.atan2(ahead - away, 2);
      slot.root.rotation.set(0, -yaw, -yaw * 0.6);
      slot.convoy = false;
      slot.label.visible = false;
      slot.under.visible = true;
      slot.under.position.set(slot.x + away, y + SURFACES.glowPool.lift, back);
      // On the branch not taken, not on your road: left flat, as the road's samples it lies on are your road's.
      setOnRoad(slot.under.material as THREE.Material, false);
      this.ridePack(slot, g.v, dt, dist, back, streak, true);
      if (g.cut !== undefined && this.disintegrate(g, away, y, dt)) {
        this.releaseSlot(g.slot);
        this.departing.splice(i, 1);
      }
    }

    // On the wider ribbon (ribbonWidth.ts) a lane change's trailing riders and the spread packs reach further out in
    // metres, so the camera frames where every rider is drawn as well as the lanes, by how far the lane has widened (0 in
    // the city: exactly as before, where it follows the lanes only, so a bike's wander and late start show).
    const widened = Math.min(1, Math.max(0, (this.lane / this.t.laneWidth - 1) / 0.4));
    const fitLeft = this.slots.length ? Math.min(left, left + (drawnLeft - left) * widened) : left;
    const fitRight = this.slots.length ? Math.max(right, right + (drawnRight - right) * widened) : right;
    const centre = this.slots.length ? (left + right) / 2 : leadX;
    const span = this.slots.length ? right - left : 0;

    // --- Bike lights: a headlight on the front bike of each lane, and one tail glow for the formation --
    this.placeHeadlights(alive, dt);
    // The light smear: your riders of light as they cross lanes (lightSmear.ts); none outside hyperspace.
    const smearing = this.smearRiders;
    smearing.length = 0;
    if (alive && this.era === 'figure') for (const slot of this.slots) for (const r of slot.pack) if (r.leave < 0) smearing.push({ bike: r.bike, color: slot.color });
    this.smear.update(dt, smearing, this.lane);
    this.tailGlow.position.set(centre, 0.8, 1.6);
    if (leadSlot) this.tailGlow.color.copy(leadSlot.color);

    // --- Camera -------------------------------------------------------------
    // Tall phone screens get a higher, further camera so more lanes stay in view.
    const tall = 1 - THREE.MathUtils.clamp((this.camera.aspect - 0.5) / 0.9, 0, 1);
    // The camera stops at what it had at 65 m/s: a wider angle or a closer camera past that would distort the picture.
    const speedK = Math.min(1, feel);
    // Pull back a little when the formation is wide.
    // (`cinematic.laneFit` 1: by its width in lanes, as on 2.4 m lanes, so the bikes keep their size on screen.)
    const spanFit = span * THREE.MathUtils.lerp(1, MASS_LANE / this.lane, THREE.MathUtils.clamp(cinematic.laneFit, 0, 1));
    const wide = spanFit * THREE.MathUtils.lerp(0.25, 0.55, tall);
    // Low and close behind the bikes: the nearer the road, the faster it feels.
    // Back and up for big machines (the size is the prime's: Ed, 2026-12-08, question 496), so a hulking
    // titan is seen whole rather than filling the screen: nothing up to 41's size, eased.
    let biggest = 0;
    for (const slot of this.slots) biggest = Math.max(biggest, slot.bike.spec.scale);
    this.camSize += (Math.max(0, biggest - SIZE_CAMERA_FROM) - this.camSize) * Math.min(1, dt * 2);
    const camY = THREE.MathUtils.lerp(2.2, 3.9, tall) + wide * 0.35 + this.camSize * SIZE_CAMERA_UP;
    // Pull back when a pack trails a long way behind its front bikes, so the whole of it stays in view.
    this.packDepth += (deepest - this.packDepth) * Math.min(1, dt * 4);
    // (The road reaches far enough behind for the longest pack the game can hold: reach.ts.)
    let camZ = rigBack(tall, speedK, wide, this.packDepth) + this.camSize * SIZE_CAMERA_BACK;
    // Wider lanes (Ed, 2026-12-06): the pull-back above counts the formation in lanes, so the bikes keep
    // their size on screen, but the camera never comes so close that the formation leaves the frame (on a
    // phone held upright a wide formation of 3.0 m lanes would): it backs off only as far as that needs,
    // eased, judged by the angle of view before its kicks so a kick never moves it.
    if (this.slots.length) {
      const baseFov = THREE.MathUtils.lerp(68, 84, tall) + speedK * 14;
      const across = Math.tan(THREE.MathUtils.degToRad(baseFov / 2)) * this.camera.aspect;
      // (On the wider ribbon, ribbonWidth.ts, the bikes stay their size on screen (Ed, question 544: "1.5x, bikes stay
      // big"): the camera does not back off for the ribbon's extra width, whose edges spill past the frame, only as far
      // as the formation itself needs, framed where its riders are drawn: fitLeft and fitRight.)
      // (and a little more room at the edges there, CAMERA_FIT_WIDE: the riders' own sway and the director's moves reach
      // further on the wider lanes)
      const need = Math.max(0, ((fitRight - fitLeft) / 2 + CAMERA_FIT_MARGIN + CAMERA_FIT_WIDE * widened) / across - camZ);
      this.camFit += (need - this.camFit) * Math.min(1, dt * 4);
    } else this.camFit += (0 - this.camFit) * Math.min(1, dt * 4);
    camZ += this.camFit;
    camZ += this.equationPull;
    // (The flock's fall back keeps clear of the camera: src/render/flock.ts, `FLOCK.long.camera`.)
    this.flockBack = camZ - FLOCK.long.camera;
    // The camera follows the bikes across the road (Ed, 2026-12-06), by `cinematic.follow`: 0 is the old
    // camera, which kept to the road's middle and slid sideways only as far as it must to keep the whole
    // formation in frame; 1 rides right behind the middle of the formation. It swings after them: the
    // formation's middle is eased (about a quarter of a second) and then the camera eases to it, so a
    // lane change carries the camera over in a short arc, not a snap. It drifts over with the road
    // itself too (at forks and merges), and it still always keeps the whole formation in frame.
    this.camRoad += (this.laneToX((state.roadLeft + state.roadRight) / 2) - this.camRoad) * Math.min(1, dt * 1.5);
    if (this.slots.length) this.camFollow += (centre - this.camFollow) * Math.min(1, dt * CAMERA_FOLLOW_RATE);
    const follow = THREE.MathUtils.clamp(cinematic.follow, 0, 1);
    const reach = camZ * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)) * this.camera.aspect - CAMERA_MARGIN;
    const camTarget = this.slots.length === 0 ? this.camX
      : fitRight - fitLeft > 2 * reach ? (fitLeft + fitRight) / 2
      : THREE.MathUtils.clamp(THREE.MathUtils.lerp(this.camRoad, this.camFollow, follow), fitRight - reach, fitLeft + reach);
    // The equation's slide left never takes the formation's right side out of frame.
    this.equationShiftRoom = this.slots.length ? Math.max(0, camTarget - (right - reach)) : 0;
    this.camX += (camTarget - Math.min(this.equationShift, this.equationShiftRoom) - this.camX) * Math.min(1, dt * 9);
    // A sustained run across the lanes builds a gentle tilt and turn that eases in and out.
    const ease = Math.min(1, dt / CAMERA_SWAY_TIME);
    // (In lanes per second, as on 2.4 m lanes: the same run across the lanes sways it the same at any lane width.)
    this.camSwayA += ((alive && dt > 0 ? (moved / dt) * (MASS_LANE / this.lane) : 0) - this.camSwayA) * ease;
    this.camSwayB += (this.camSwayA - this.camSwayB) * ease;
    const sway = Math.sign(this.camSwayB) * Math.min(1, (this.camSwayB / CAMERA_SWAY_FULL) ** 4);
    // Off the road's middle it turns a little back towards it, more on a tall screen, so the lanes on
    // the far side stay in view to plan by.
    const turnPan = CAMERA_TURN_PAN + (CAMERA_TURN_PAN_TALL - CAMERA_TURN_PAN) * tall * follow;
    this.camTurn += (sway * CAMERA_TURN + (this.camX - this.camRoad) * turnPan - this.camTurn) * ease;
    this.shake = Math.max(0, this.shake - dt * 1.8);
    const s = Math.min(1.6, this.shake * this.shake) * look.shake;
    const sx = (Math.random() - 0.5) * s;
    const sy = (Math.random() - 0.5) * s;
    // After a wipeout the camera drifts up and round to look at the wreckage, and stays there until the
    // new 2 has leapt over it and landed; then it eases back behind the bikes.
    if (this.wipeShot) this.swing += (1 - this.swing) * Math.min(1, dt * 1.6);
    else if (this.swingBackT >= 0) {
      this.swingBackT += dt;
      const u = Math.min(1, this.swingBackT / Math.max(0.05, cinematic.sideOut));
      this.swing = this.swingFrom * (1 - u * u * (3 - 2 * u));
      if (u >= 1) this.swingBackT = -1;
    } else this.swing += (0 - this.swing) * Math.min(1, dt * 1.6);
    const sw = this.swing;
    // Through a fall off a broken deck the camera eases into the dive and back out of it, rather than snapping on landing.
    // Off a broken deck, and over an open drawbridge's hump, the camera's pitch follows the slope gently.
    if (drops.size || drawbridgeAt(dist, this.crossings, 20)) this.camSlope += (this.slope - this.camSlope) * Math.min(1, dt * 4);
    else this.camSlope = this.slope;
    const camSlope = this.camSlope;
    // On a ramp the camera sits back down the slope and looks up it (or the reverse).
    // (A jump's landing dips the camera with the lead bike's suspension, harder the bigger the jump.)
    // Over a pole's skirt (hyperspace) the camera rides up with the surface as the riders do, so the swell never rises
    // over its eye (Ed, 2026-12-08: "seeing the underneath of a ribbon here": the skirts lifted the ribbon up to 4 m and
    // the camera stayed put). The highest of the swell under it and between it and the bikes, eased in quickly.
    // In hyperspace it also sits higher (cinematic.hyperLift, Ed: "Raise it about 1 m"), by how far the city has sunk.
    const skX = this.camX + sx;
    // (and as high as the riders lift off over it, so the camera glides with them)
    const skirt = Math.max(this.hyperspace.skirtAt(skX, -camZ), this.hyperspace.skirtAt(skX, -camZ * 0.5), this.hyperspace.rideAt(skX, 0, state.speed));
    this.camSkirt += (skirt - this.camSkirt) * Math.min(1, dt * (skirt > this.camSkirt ? 12 : 4));
    // A heavy footfall's jolt: down and back up, a quarter of a second (`footfalls`).
    this.punchesNow(dt);
    this.joltT += dt;
    const jolt = this.jolt * look.footShake * Math.exp(-this.joltT / 0.07) * Math.sin(Math.min(1, this.joltT / 0.25) * Math.PI * 3) * 0.32;
    const camPos = this.camPos.set(this.camX + sx + sw * 4.5, camY + sy - jolt + sw * 1.6 - camSlope * camZ + this.landDip * 0.6 + this.camSkirt + cinematic.hyperLift * strip, camZ - sw * 2.5);
    this.obstacles.camera.copy(camPos);
    // Nearly straight down the road: turning or tilting with every lane change would swing the whole city.
    const aim = this.camAim.set(
      this.camX + this.camTurn - sw * 1.5,
      THREE.MathUtils.lerp(1.3, 1.7, tall) * (1 - sw * 0.6) + camSlope * 16 * (1 - sw),
      THREE.MathUtils.lerp(-16, -3, sw),
    );
    this.fovKick = Math.max(0, this.fovKick - dt * 6);
    let fov = THREE.MathUtils.lerp(68, 84, tall) + speedK * 14 + this.fovKick;
    // The camera director's moods and moves, added to the rig above. At 0 nothing is added.
    const fork = roads.fork;
    this.fallen = drops.size ? this.fallenNow(roads, dist, leadLane) : 0;
    this.director.jumpScale = 1 + 1.2 * Math.max(0, look.jumpHeight);
    const k = this.director.update(state, {
      elevation: this.elevation, levelHeight: LEVEL_HEIGHT, slope: camSlope, speedK, camX: this.camX, dist, alive, fallen: this.fallen,
      open: this.crossings.length ? cityOpen(dist, this.crossings) : 0,
      drawbridge: this.crossings.length && drawbridgeAt(dist, this.crossings, 160) ? 1 : 0,
      drawbridgeLift: this.crossings.length ? bridgeLift(dist, this.crossings) : 0,
      goreX: fork ? this.laneToX(fork.boundary + 0.5) : null,
    }, dt);
    const amount = THREE.MathUtils.clamp(cinematic.amount, 0, 1);
    this.sideW = 0;
    if (amount > 0) {
      camPos.x += k.x * amount;
      camPos.y += k.y * amount;
      camPos.z += k.z * amount;
      aim.x += k.aimX * amount;
      aim.y += k.aimY * amount;
      aim.z += k.aimZ * amount;
      fov += k.fov * amount;
      if (k.side > 0) fov = this.sideShot(state, dist, camPos, aim, fov, k.side * amount, k.orbit, tall, dt);
    }
    // The sight-line floor: never so low that your riders hide the road ahead (Ed, 2026-12-15; sightFloorLift).
    camPos.y += this.sightFloorLift(state, camPos, alive, sw, dt);
    this.camera.position.copy(camPos);
    this.camera.lookAt(aim);
    const fadeFrom = Math.max(0, cinematic.nearFade);
    nearFade.value.set(fadeFrom * 0.4, fadeFrom);
    this.camera.rotation.z += sway * CAMERA_ROLL;
    // The puzzle field: over a dive the camera tilts down with the road, so the lanes beyond the crest stay in view (Ed,
    // 2026-12-09: "dives where the camera tilts"): by the road's drop DIVE_LOOK metres ahead (the strip's shape, as last
    // drawn), easing in and out.
    if (this.t.hyperspacePuzzle) {
      const strip = this.hyperspace;
      const drop = strip.here > 0 ? strip.twistAt(DIVE_LOOK).w - strip.twistAt(-camPos.z * 0.5).w : 0;
      const want = drop < 0 ? Math.atan2(drop, DIVE_LOOK + camPos.z) : 0;
      this.diveTilt += (want - this.diveTilt) * (1 - Math.exp(-dt / 0.35));
      this.camera.rotateX(this.diveTilt);
    }
    if (amount > 0) {
      this.camera.rotation.z += k.roll * amount;
      this.camera.rotateX(k.pitch * amount);
      this.camera.rotateY(k.yaw * amount);
    }
    if (this.letterbox) {
      const bars = k.letterbox * amount;
      if (bars > 0.002 || this.letterbox.style.display !== 'none') {
        this.letterbox.style.display = bars > 0.002 ? 'block' : 'none';
        // The HUD hides the dial at the top centre while the bars are up: the side shot watches the leap there.
        document.documentElement.classList.toggle('letterboxed', bars > 0.002);
        // On the root, so the HUD can keep the dial and the score clear of the bars too.
        document.documentElement.style.setProperty('--bars', (bars * cinematic.letterbox * 100).toFixed(2) + 'vh');
      }
    }
    if (Math.abs(fov - this.camera.fov) > 0.01) {
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
    }

    this.time += dt;
    const lens = this.lens.uniforms;
    // (the lens only at quality 3: on a weak GPU it costs about twice the reflection, so it goes first: question 657)
    // a near hit's screen flash (punchesNow); without the lens (quality 2 and below) the haze and the light flash instead
    lens.uPunch.value.set(this.punchColor.r, this.punchColor.g, this.punchColor.b).multiplyScalar(WEAPONS.flash * this.punch);
    this.lens.enabled = look.quality >= 3;
    this.output.enabled = !this.lens.enabled;
    this.frameDepth(this.lens.enabled);
    // (the bloom added by the output pass, its blend skipped, below the lens level: bloomFold.ts; the lens's own stays 0)
    lens.uBloomAdd.value = 0;
    this.output.uniforms.uBloomAdd.value = this.bloomFolded && this.bloom.enabled && !this.lens.enabled ? 1 : 0;
    this.updateFocus(state, dist, leadSlot ? leadSlot.x : leadX, amount, dt);
    const dof = this.lens.enabled ? Math.max(0, look.dof) : 0;
    lens.uDof.value = dof;
    lens.uFocus.value = this.focus;
    // As with a real lens, focusing closer blurs the rest more: a near-miss pull reads as a pull.
    lens.uDofMax.value = DOF_MAX * THREE.MathUtils.clamp(this.leadDepth / this.focus, 1, 2.5);
    // On the crane-up the bikes, now nearer than the focus, go fully soft.
    lens.uNearScale.value = 0.6 + 0.4 * this.craneFocus;
    lens.uGuard.value.set(this.leadDepth + 2.5, Math.max(this.leadDepth + 4, look.dofClear));
    lens.uCamNear.value = this.camera.near;
    lens.uCamFar.value = this.camera.far;
    lens.uAspect.value = this.camera.aspect;
    lens.uHeight.value = this.renderer.domElement.height;
    // (none in hyperspace, easing out with the void: its many bright pinpoints each threw a line across the screen; Ed,
    // 2026-12-09, "turn off the widescreen flare in hyperspace")
    const flare = look.flare * (1 - this.hyperspace.here);
    this.flare.enabled = this.lens.enabled && flare > 0.001;
    lens.uFlare.value = this.flare.enabled ? flare : 0;
    lens.uCut.value = this.era === 'figure' ? 1 : 0;
    if (this.flare.enabled) {
      // The horizon: where the ground far ahead appears on the screen.
      const far = this.horizonPoint.set(this.camera.position.x, 0, this.camera.position.z - 600).project(this.camera);
      this.flare.horizon = THREE.MathUtils.clamp(far.y * 0.5 + 0.5, 0, 1);
    }
    lens.uTime.value = this.time;
    // The edge streaking keeps growing past 65 m/s, gently, up to half as much again at about 190 m/s.
    lens.uRush.value = look.rush * (0.5 + 0.9 * Math.min(1.6, feel)) * (alive ? 1 : 0.2) + this.fovKick * 0.06;
    lens.uFringe.value = look.fringe * (1 + this.shake * 4);
    lens.uVignette.value = look.vignette;
    lens.uGrain.value = look.grain;
    this.reformSplit(state, dt);
    this.lossSplit(state);

    this.placeTimes(alive);

    this.sky.aim(this.camera);
    pt = perfSlow(pt, 'bikes and camera');
    // In the void there is no wet road to reflect anything: the reflection pass is skipped.
    const draw = this.drawFrames && !holdPicture;
    // (hidden things skip the matrix walk: uploadOnce.ts skipHidden, question 665)
    if (draw) skipHidden(this.scene);
    if (this.hyperspace.here < 0.6 && draw) this.renderMirror();
    pt = perfSlow(pt, 'reflection pass', 12);
    const twisted = this.twistCamera(dt);
    if (draw) this.composer.render(dt);
    if (twisted) this.untwistCamera();
    perfSlow(pt, 'render passes', 25);
    this.adaptQuality();
  }

  /**
   * Hyperspace (hyperspace.ts): the world sinks into the void where the rules' strip covers the road; the
   * ribbon, the poles, the vortex and the stars; the fog opens and the background deepens to space while the bikes
   * are in it.
   */
  private drawStrip(state: SimState, roads: ReturnType<typeof roadView>, dist: number, dt: number): void {
    const strip = this.hyperspace;
    // (still updated while a lead-in eases away: a wipeout before the strip was reached forgets it)
    if (!state.hyperspace.length && !strip.current && strip.horizon <= 0) return;
    // Every material of the world sinks into the void (marked again whenever the world gains things).
    // (Checked a few times a second: the towers' signs and the side roads come and go deep in the world's tree.)
    if (++this.voidMarked % 30 === 0) sinkIntoVoid(this.world.group);
    strip.update({
      dist, dt,
      hyperspace: state.hyperspace,
      score: state.score,
      speed: state.speed,
      lanes: state.factors.map((_, i) => state.lead + state.facing * i),
      ramps: state.ramps.map((r) => r.d),
      fork: state.fork ? { d: state.fork.d, joinD: state.fork.joinD } : null,
      upright: this.camera.aspect < 1,
      poleLanes: state.obstacles.filter((o) => o.kind === 'pole'),
      road: roads.road,
      aux: roads.aux,
      // (with arches, one field of the strip across the whole corridor, as wide as the most lanes a merge makes: Ed, 2026-12-11)
      field: this.t.hyperspaceArches ? stripField(state, this.t) : null,
      floor: this.t.hyperspaceArches,
      floorToX: this.corridorToX,
      floorEdgesAt: state.encSpans?.length ? (d) => this.ridgeEdges(state, roads.road, d) : undefined,
      holdWipe: Math.abs(this.laneShift) > 0.05,
      // (with arches the starfield is shown whole from the transition, its stars winking in one by one there, not faded
      // in as a field; only going back below it does it fade: Ed, 2026-12-13, STARS in hyperspace.ts)
      breathers: state.breathers,
      vortexShare: this.t.hyperspaceArches ? (state.score >= this.t.starfieldAt ? 1 : this.backdropMix(state.speed)) : 1,
      starStage: this.t.hyperspaceArches ? starStage(state.score, this.t.starfieldAt) : undefined,
      bendAt: this.t.hyperspaceArches ? this.splitBend : undefined,
      floorBendAt: this.t.hyperspaceArches ? this.floorBend : undefined,
      laneToX: this.laneToX,
      lift: this.lift,
      auxAt: (a, d) => {
        const shift = this.world.awayShift(a, d);
        return shift === null ? null : { shift, y: sideRoadElevation(a, d, this.drops) - this.elevation };
      },
      // (a pole can't be smashed: it would harm any bike in its lane if you don't steer, and then glows in the hazard colour)
      // (a pole planted as a crystal tree is drawn as the tree, grove.ts)
      poles: [...state.obstacles, ...state.offRoad].filter((o) => o.kind === 'pole' && o.tree === undefined).map((o) => ({
        ...this.placeObstacle(o), d: o.d, id: o.id,
        threat: state.factors.some((_, i) => Math.abs(o.lane - (state.lead + state.facing * i)) < 0.5),
      })),
      twistRate: look.stripTwist,
      rollTime: look.stripRoll,
      flat: this.t.hyperspacePuzzle,
      gentle: look.puzzleShape,
      poleHeight: look.poleHeight,
      poleGlow: look.poleGlow,
      poleRise: look.poleRise,
      critLine: look.critLine,
      drawHeight: this.renderer.domElement.height,
      pixel: (2 * Math.tan(THREE.MathUtils.degToRad(this.camera.fov) / 2)) / Math.max(1, this.renderer.domElement.height),
      lead: look.hyperLead,
      ribbonEdge: look.ribbonEdge,
      ribbonDots: look.ribbonDots,
    });
    // Through a zero's gate of light (Ed, question 519): a soft flash of its light round the formation, and a small kick.
    if (strip.gatesNow > 0) {
      const mid = this.laneToX(state.leadX + state.facing * (state.factors.length - 1) * 0.5);
      this.gateFlash.copy(primeColor(59)).lerp(WHITE_LIGHT, 0.5);
      this.bursts.spawn(mid, 2.0, dist, this.gateFlash, 9, 0.4, { follow: true, core: 0.8 });
      this.fovKick = Math.max(this.fovKick, 3);
    }
    voidZone.value.copy(strip.zone);
    voidFade.value = strip.fade;
    const far = strip.group.visible ? 2400 : 900;
    if (this.camera.far !== far) {
      this.camera.far = far;
      this.camera.updateProjectionMatrix();
    }
    const k = strip.here;
    // The horizon (the lead-in, Ed 2026-12-09): the fog's and background's colour go over to space from the moment the
    // number crosses, and on the way in the mist closes a little on the far city (as far as the lead-in is ahead of the
    // void), before the void opens it.
    const h = strip.horizon;
    const mist = Math.max(0, h - k);
    const fog = this.scene.fog as THREE.Fog;
    if (k <= 0 && h <= 0 && fog.far === 290) return;
    const ss = THREE.MathUtils.smoothstep;
    fog.near = THREE.MathUtils.lerp(45, 320, ss(k, 0.2, 1)) - 20 * mist;
    fog.far = (k <= 0 ? 290 : THREE.MathUtils.lerp(290, 1500, ss(k, 0.2, 1))) - 90 * mist;
    this.spaceTint.copy(live.night.color).multiplyScalar(0.16);
    const tint = Math.min(1, ss(h, 0, 0.9));
    fog.color.copy(live.haze.color).lerp(this.spaceTint, tint);
    if (this.scene.background instanceof THREE.Color) this.scene.background.copy(live.night.color).lerp(this.spaceTint, tint);
  }

  private camRoll = 0;
  private readonly gateFlash = new THREE.Color();

  /**
   * The camera rolls with the critical strip's twist (hyperspace.ts `shape`), so the road and the bikes stay mostly upright
   * on screen while the void, the stars and the vortex wheel round and up and down is lost: in effect it is carried about
   * the strip's centre line as the strip is at the camera's own distance, and rolled as the strip is at the bikes, lagging
   * a touch (0.07 s, never more than 0.12 rad), so the near strip stays level with the bottom of the screen. The camera
   * itself never moves: the twist table is made relative to it (so nothing near it is culled by where it would be
   * untwisted, and the camera rig is untouched), and the far scenery is turned against the roll instead.
   */
  /**
   * A gauntlet's forest and a rift's canyon (rules 31; Ed, 2026-12-15: "Gauntlet should look like a tree forest
   * (scenery); the path splits around the trees. Rifts should look like a canyon area (scenery)"; forest.ts, canyon.ts).
   */
  private encounterScenery(state: SimState, roads: ReturnType<typeof roadView>, dist: number, dt: number): void {
    const spans = state.encSpans ?? [];
    const here = this.t.hyperspaceArches ? this.hyperspace.here : 0;
    const pal = currentPalette();
    if (pal !== this.sceneryPalette) {
      this.sceneryPalette = pal;
      ringColours(pal, 'spectral').forEach((c, i) => this.sceneryColours[i].set(c));
      const pr = pal.primes;
      this.strata[0].set(pr[Math.floor(pr.length * 0.45)]);
      this.strata[1].set(pr[Math.floor(pr.length * 0.75)]);
      this.strata[2].set(pr[Math.floor(pr.length * 0.15)]);
      this.canyonHaze.set(pal.sky[3] ?? pal.sky[0]).multiplyScalar(0.6);
      this.canyonGlow.set(pr[pr.length - 1]);
      // (amethyst: the palette's violets and blues, a seam of its neon)
      this.agate[0].set(pr[0]);
      this.agate[1].set(pr[Math.floor(pr.length * 0.2)]);
      this.agate[2].set(pal.neon[0]);
    }
    // (the road's deck and its glow on the floor, wherever the road stands off the floor)
    this.deckEdge.copy(this.sceneryColours[0]).lerp(WHITE_LIGHT, 0.35);
    this.deckBody.copy(this.agate[0]).multiplyScalar(0.6);
    this.deck.update({
      dist, here, riseAhead: (a) => this.hyperspace.riseAhead(a),
      edges: (D) => { const e = edgesAt(roads.road, D); return [this.laneToX(e.left - 0.5), this.laneToX(e.right + 0.5)]; },
      edge: this.deckEdge, body: this.deckBody,
    }, dt);
    // (where the road dives under the floor, a hole in the floor round it: from where it first goes under to where it is
    // back up, as wide as the road and a little more; hyperspace.ts hole)
    let h0 = Infinity, h1 = -Infinity;
    for (let a = -100; a <= 1500; a += 10) {
      if (this.hyperspace.riseAhead(a) < -0.6) {
        h0 = Math.min(h0, a);
        h1 = Math.max(h1, a);
      }
    }
    if (h1 > h0) {
      const e = edgesAt(roads.road, dist + (h0 + h1) / 2);
      this.hyperspace.hole(h0 - 8, h1 + 8, this.laneToX(e.left - 0.5) - 3, this.laneToX(e.right + 0.5) + 3);
    } else this.hyperspace.hole(0, 0, 0, 0);
    if (!spans.length && !this.canyon.group.visible && !this.geode.group.visible) return;
    // (a geode breather's cave, from mouth to mouth: geode.ts)
    const g = (state.breathers ?? []).find((b) => b.setpiece === 'geode' && b.d1 > dist - 50 && b.d0 < dist + 1500);
    const cave = g ? { d0: g.d0 + (g.d1 - g.d0) * GEODE_CAVE[0], d1: g.d0 + (g.d1 - g.d0) * GEODE_CAVE[1] } : null;
    this.geode.update({
      dist, cave, here,
      edges: (D) => { const e = edgesAt(roads.road, D); return [this.laneToX(e.left - 0.5), this.laneToX(e.right + 0.5)]; },
      agate: this.agate, colours: this.sceneryColours,
    }, dt);
    const ridge = (D: number): [number, number] => {
      const e = edgesAt(roads.road, D);
      return [this.corridorToX(e.left - 0.5 - RIDGE_MARGIN), this.corridorToX(e.right + 0.5 + RIDGE_MARGIN)];
    };
    this.canyon.update({ dist, spans, here, edges: ridge, colours: this.strata, haze: this.canyonHaze, glow: this.canyonGlow }, dt, this.camera);
  }

  /**
   * The rules' plantings and a gauntlet's forest (forest.ts; Ed, 2026-12-15: "Forests should be made out of the same
   * crystal trees, and much fewer"), each forest tree standing only where no road as drawn comes within its reach.
   */
  private withForest(state: SimState, roads: ReturnType<typeof roadView>, dist: number): readonly Planting[] {
    const own = state.plantings ?? [];
    if (!this.t.hyperspaceArches || !state.encSpans?.some((s) => s.kind === 'gauntlet')) return own;
    const way = towardsStarfield(state.score, this.t);
    const trees = this.forest.update({
      dist, spans: state.encSpans,
      p: way + (way < 1 ? 0 : pastStarfield(state.score, this.t)),
      middle: (D) => { const e = edgesAt(roads.road, D); return (e.left + e.right) / 2; },
      clearance: (x, D) => {
        const X = this.laneToX(x);
        const e = edgesAt(roads.road, D);
        const l = this.laneToX(e.left - 0.5), r = this.laneToX(e.right + 0.5);
        let room = X < l ? l - X : X > r ? X - r : -1;
        if (room < 0) return { room: 0, wedge: false };
        let wedge = false;
        for (const a of roads.aux) {
          const near = a.kind === 'split' ? D >= a.d - 20 : D <= a.d + 20 && D > a.d - 900;
          if (!near) continue;
          const shift = this.world.awayShift(a, D);
          if (shift === null) continue;
          const al = this.laneToX(a.left - 0.5) + shift, ar = this.laneToX(a.right + 0.5) + shift;
          const gap = X < al ? al - X : X > ar ? X - ar : -1;
          if (gap < 0) return { room: 0, wedge: false };
          // (between your road and a branch: in the wedge)
          if (a.kind === 'split' && (X - r) * (al - X) > 0 || a.kind === 'split' && (l - X) * (X - ar) > 0) wedge = true;
          room = Math.min(room, gap);
        }
        return { room, wedge };
      },
    });
    return trees.length ? [...own, ...trees] : own;
  }

  /**
   * The strip's floor's edges (lanes) at d, through a rift's straight: it narrows to a ridge a little wider than the road,
   * the canyon's cliffs falling away from its edges (canyon.ts; Ed, 2026-12-15, "Rift: a canyon, with cliffs falling on
   * either side like the Grand Canyon"), drawn in over 200 m and back out over the same; null elsewhere (as it was).
   */
  private ridgeEdges(state: SimState, road: readonly RoadSegment[], d: number): { left: number; right: number } | null {
    let w = 0;
    for (const s of state.encSpans ?? []) {
      if (s.kind !== 'rift' || d < s.d0 - 10 || d > s.d1 + 10) continue;
      w = Math.max(w, THREE.MathUtils.smoothstep(d, s.d0, s.d0 + 200) * (1 - THREE.MathUtils.smoothstep(d, s.d1 - 200, s.d1)));
    }
    if (w <= 0) return null;
    const field = stripField(state, this.t);
    const e = edgesAt(road, d);
    const wide = { left: field[0] + 0.5 - FLOOR_MARGIN, right: field[1] - 0.5 + FLOOR_MARGIN };
    return { left: wide.left + (e.left - RIDGE_MARGIN - wide.left) * w, right: wide.right + (e.right + RIDGE_MARGIN - wide.right) * w };
  }

  /** metres the road is above the floor where the camera is carried (twistCamera; 0 where the road lies on the floor) */
  private riseCam = 0;

  private twistCamera(dt: number): boolean {
    const strip = this.hyperspace;
    twistOn.value = strip.twisting && strip.group.visible ? 1 : 0;
    if (!twistOn.value) {
      this.camRoll = 0;
      this.riseCam = 0;
      this.zeta.sink = 0;
      strip.below = 0;
      strip.far.rotation.z = 0;
      const aim0 = this.roadAim(false);
      strip.pinVortex(this.camera, 0, this.renderer.domElement.width, this.renderer.domElement.height, aim0);
      this.zeta.pin(this.camera, this.t.hyperspaceArches ? aim0 : null, strip.here);
      return false;
    }
    const cam = this.camera;
    // the strip's centre line across where the camera is (the road's own middle, smoothed)
    const axisX = strip.axisAt(-cam.position.z * 0.5);
    // The camera rolls as the strip is at the bikes, a touch late; it is carried as the strip is where the camera is.
    this.camRoll = followRoll(this.camRoll, strip.twistAt(0).x, dt);
    // Carried as the strip is halfway from the camera to the bikes (it was where the camera is): through a roll the
    // strip turns between the two, and carried at the camera the bikes, rolled into view, were thrown across the
    // screen by the turn between; halfway halves that, and keeps the strip under the camera close to how it lies.
    const carry = -cam.position.z * 0.5;
    // (how high the camera's road is above the floor there: the range and the horizon are the floor's)
    this.riseCam = strip.riseAhead(carry);
    strip.below = 0.75 * THREE.MathUtils.smoothstep(this.riseCam, 5, 160);
    this.zeta.sink = this.riseCam;
    const c = strip.twistAt(carry);
    const cy = c.y, rx = c.z, ry = c.w;
    // (the camera rides up and down a U or a ^ with the formation, at its own place across)
    const lift = strip.bowAt(carry) * (cam.position.x - axisX) ** 2;
    // Everything relative to the camera: o = C_cam + R(-roll)(C(d) - C_cam + r(d) - r_cam) - lift_cam; the shader adds
    // R(angle - roll)(p - C(d) + bow · across²), C(d) the strip's centre line there.
    const cr = Math.cos(-this.camRoll), sr = Math.sin(-this.camRoll);
    for (let i = 0; i < strip.shapeTable.length; i++) {
      const a = strip.shapeTable[i];
      const vx = a.z - rx + strip.axisTable[i] - axisX;
      const vy = a.y - cy + a.w - ry;
      twistTable.value[i].set(a.x - this.camRoll, a.y, axisX + cr * vx - sr * vy, cy + sr * vx + cr * vy - lift);
      // (the floor the same way, from the same camera: where the road has risen off it, it is that much lower here)
      const f = strip.floorTable[i];
      const fx = f.z - rx + strip.axisTable[i] - axisX;
      const fy = f.y - cy + f.w - ry;
      twistFloor.value[i].set(f.x - this.camRoll, f.y, axisX + cr * fx - sr * fy, cy + sr * fx + cr * fy - lift);
      twistBow.value[i].set(strip.bowTable[i], strip.axisTable[i]);
    }
    // The void wheels round instead: the vortex and the stars turned against the roll.
    strip.far.rotation.z = -this.camRoll;
    const aim1 = this.roadAim(true);
    strip.pinVortex(this.camera, this.camRoll, this.renderer.domElement.width, this.renderer.domElement.height, aim1);
    this.zeta.pin(this.camera, this.t.hyperspaceArches ? aim1 : null, strip.here);
    return true;
  }

  /**
   * The puzzle field: the direction, in the camera's frame, to the road's middle ROAD_AIM metres ahead, carried by the
   * twist table (twisting) and bent as the world is (bend.ts), for the vortex to centre on; null elsewhere.
   */
  private roadAim(twisting: boolean): THREE.Vector3 | null {
    if (!this.t.hyperspacePuzzle) return null;
    const cam = this.camera;
    cam.updateMatrixWorld();
    const D = ROAD_AIM;
    const v = this.aimV;
    if (twisting) {
      const f = Math.max(0, Math.min(TWIST_SAMPLES - 1.001, (D - TWIST_FROM) / TWIST_STEP));
      const i = Math.floor(f);
      // (the horizon is the floor's: where the road rises off it, the range and the vortex stay with the floor below)
      const a = twistFloor.value[i], b = twistFloor.value[i + 1];
      // (on where the floor goes, which runs straight on while a split is ahead: not swung to whichever half the bikes are lined up for)
      // (aimed from the floor under the camera, not from the camera: up off the floor, the horizon stays level, below)
      v.set(a.z + (b.z - a.z) * (f - i) + this.floorBend(this.bendDist + D), a.w + (b.w - a.w) * (f - i) + this.riseCam, -D);
    } else v.set(this.hyperspace.axisAt(D), 0, -D);
    v.applyMatrix4(cam.matrixWorldInverse);
    const k = Math.max(0, -v.z - BEND_START);
    v.x += bend.value.x * k * k;
    v.y += bend.value.y * k * k;
    return v.normalize();
  }
  private readonly aimV = new THREE.Vector3();
  /** the puzzle field: the distance the road's curve is followed at (its rate slowed in hyperspace), and the last frame's distance */
  private bendAlong = NaN;
  private bendLast = NaN;
  /** the camera's tilt down over a dive (puzzle field), radians */
  private diveTilt = 0;

  private untwistCamera(): void {
    // Nothing drawn after this frame (the pause screen's riders, a reflection) is twisted.
    twistOn.value = 0;
  }

  private readonly searHot = new THREE.Color();

  /**
   * A bike ridden into a pole in hyperspace (Ed, 2026-12-08: "more 'laser beam' like"; `size` 0.7 a pack's rider, 1 a
   * lost bike, 1.5 the wipeout): the pole sears white-hot its whole height (hyperspace.ts, POLE_SEAR), a beam of its light
   * the pole's height flares up where the bike was and a hard white flash at the contact (no ring across the road); the rider of light is
   * obliterated in a glittering flash of its own (obliterate). No wreckage, no fireball: nothing of a city crash.
   */
  /**
   * The mechs' footfalls this frame (obstacles.ts `Footfall`; Ed, 2026-12-13: "We can have screenshake on heavy steps
   * (bigger for bigger robots, and nearer you are to their foot landing)"): a short, sharp jolt of the camera, mostly
   * down and back, as big as the mech (its hips' height) and falling off fast with how far the foot came down from the
   * camera; several at once never add up (the hardest wins). A little dust thrown up where it landed (the rules' stomp
   * has its own, bigger: `handle`). Each is handed on to `onFootfall` (the sound).
   */
  /**
   * A hit in a fight near the riders shakes the camera a little (2026-12-14, question 644; look.fights): as the
   * footfalls' jolt, as hard as the hit is heavy (`FightEvent.impact`) and falling off fast with how far ahead it
   * landed; `?shake=` (look.footShake) turns it down or off with them.
   */
  private fightJolt(e: FightEvent): void {
    const blow = e.type === 'blow' || e.type === 'block';
    if (look.fights <= 0 || !(e.type.endsWith('Hit') || blow)) return;
    // (look.fights 0.5 the shake as it was pronounced; above it, made big, stronger and reaching further: duels.ts BIG)
    const K = look.fights * 2;
    const B = Math.max(0, K - 1);
    // (a blow shakes only when made big: before, only shots did)
    if (blow && B <= 0) return;
    const near = 1 / (1 + (Math.max(0, e.ahead) / (FIGHT_JOLT_REACH + BIG.joltReach * B)) ** 2);
    // (weapons of war, 2026-12-15, question 660: the punch much stronger, WEAPONS.jolt)
    const hard = FIGHT_JOLT * (e.impact ?? 0.5) * near * Math.min(1, K) * (1 + (BIG.jolt + WEAPONS.jolt) * Math.min(1, B) + BIG.jolt * Math.max(0, B - 1));
    if (hard <= 0.02) return;
    // Timed with the thump: when the sound is heard (FightEvent.thumpIn), not when the shot lands.
    this.punches.push({ in: e.thumpIn ?? 0, hard, b: Math.min(1, B), heavy: (e.impact ?? 0.5) >= 0.8 });
  }

  /** near big hits waiting for their thump (fightJolt): seconds to go, how hard, how big the fights are, a heavy one */
  private punches: { in: number; hard: number; b: number; heavy: boolean }[] = [];
  /** the screen's flash from a near hit now (0 to 1) and its colour, fading over WEAPONS.flashFor */
  private punch = 0;
  private punchColor = new THREE.Color();

  /**
   * A near big hit lands (its thump heard): the camera jolts (as a footfall, the hardest wins), and, made big, the
   * whole camera shakes a little, the field of view kicks out with the lens's edge streak (a brief radial blur) and
   * the frame flashes, white for a heavy one going orange: each by how hard, `?shake=` turning the shake down.
   */
  private punchesNow(dt: number): void {
    for (let i = this.punches.length - 1; i >= 0; i--) {
      const p = this.punches[i];
      p.in -= dt;
      if (p.in > 0) continue;
      this.punches.splice(i, 1);
      const now = this.jolt * Math.exp(-this.joltT / 0.07);
      if (p.hard > now) {
        this.jolt = Math.min(1, p.hard);
        this.joltT = 0;
      }
      if (p.b <= 0) continue;
      const h = Math.min(1, p.hard) * p.b;
      this.shake = Math.max(this.shake, 0.55 * h * look.footShake);
      this.fovKick = Math.max(this.fovKick, WEAPONS.kick * h);
      if (h > this.punch) {
        this.punch = h;
        this.punchColor.setRGB(1, p.heavy ? 0.82 : 0.9, p.heavy ? 0.6 : 0.8);
      }
    }
    this.punch = Math.max(0, this.punch - dt / WEAPONS.flashFor);
  }

  private footfalls(): void {
    for (const f of this.obstacles.footfalls) {
      const near = 1 / (1 + (f.distance / FOOT_JOLT_REACH) ** 2);
      const hard = Math.min(1, Math.max(0.25, f.size / 9)) * near;
      const now = this.jolt * Math.exp(-this.joltT / 0.07);
      if (hard > now && hard > 0.02) {
        this.jolt = Math.min(1, hard);
        this.joltT = 0;
      }
      if (!f.stomp && f.distance < 160) this.bursts.spawn(f.x, 0.3, f.d, FOOT_DUST, 2 + f.size * 0.5, 0.45, { tall: 0.6 });
      this.onFootfall?.(f);
    }
  }

  private poleSear(x: number, pole: Obstacle, speed: number, size: number): void {
    this.hyperspace.poleHitBy(pole.id);
    const hot = this.searHot.copy(live.hazard.color).lerp(WHITE_LIGHT, 0.55);
    const H = look.poleHeight;
    const w = 6 * size;
    // (carried with the bikes: at these speeds the pole itself is behind the camera in a tenth of a second)
    this.bursts.spawn(x, H * 0.45, pole.d, hot, w, 0.45, { follow: true, tall: H / (1.3 * w), core: 2.2 });
    this.bursts.spawn(x, 1.4, pole.d, hot, 5 * size, 0.22, { follow: true, core: 2.4 });
    // (the rider itself is obliterated in its own glittering flash: obliterate)
    this.bursts.debris(x, 1.6, pole.d, live.hazard.color, Math.round(12 * size), speed * 0.7, 0.06, true);
    // (no ring of light across the road: Ed, 2026-12-06, at the city's crash; it read as a thick white hoop on the ribbon)
    this.shake = Math.max(this.shake, 0.5 * size);
    this.fovKick = Math.max(this.fovKick, 6 * size);
  }

  /** A lightning flash lights the haze over the city and the riders, gently; put back exactly after. */
  private lightFlash(flash: number): void {
    if (flash <= 0 && !this.flashLit) return;
    const fog = this.scene.fog as THREE.Fog;
    fog.color.copy(live.haze.color);
    this.hemi.intensity = 1.5;
    this.flashLit = flash > 0;
    if (!this.flashLit) return;
    fog.color.lerp(this.flashTint, flash * 0.16);
    this.hemi.intensity = 1.5 * (1 + 0.6 * flash);
  }
}

const WHITE_LIGHT = new THREE.Color(1, 1, 1);

/** Whether anything from d0 to d1 comes near a stretch of the critical strip (its thinning city included). */
function nearStrip(hyperspace: readonly Stretch[], d0: number, d1: number): boolean {
  return hyperspace.some((x) => d1 > x.from - THIN_IN && d0 < x.to + THIN_OUT);
}
