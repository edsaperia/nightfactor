/**
 * The View's parts that are not the View: its timings and distances, a drawn bike's slot and riders (Slot,
 * Rider), a rider's next pose, the sharpen shader and small helpers.
 */
import * as THREE from 'three';
import { type SimState, type Stretch } from '../sim/sim';
import type { Tuning } from '../sim/tuning';
import { type Bike, type RiderPose } from './bike';
import { type PackJumpPoint, type Trick, type TrickFrame, type TrickKind } from './jumpMotion';
import { THIN_IN, THIN_OUT } from './hyperspace';
import { Trail } from './trail';
import { PathTrail } from './convoy';
import { ORGANIC } from './peel';
import { LaneBody, LEAN_CAP, RiderBody, type Sweep } from './laneMass';
import { LOOSE } from './packLoose';
import { FlockDrop } from './flock';
import { look } from './look';

/**
 * A contrast-adaptive sharpen (after AMD's CAS, as FSR 1's RCAS is), for the picture drawn below 1x (question 665): the
 * pixel and its four neighbours; each colour channel pulled away from its neighbours by as much as their spread allows
 * without overshoot, judged on the colours squashed into 0..1 (c / (1 + c)), as the buffer is HDR before tone mapping.
 * Four more reads a pixel, at the smaller size, in the pass that runs anyway: no pass of its own.
 */
export const SHARPEN_GLSL = /* glsl */ `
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
export function rendererName(gl: WebGLRenderingContext | WebGL2RenderingContext): string {
  try {
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    return String(info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
  } catch {
    return 'unknown';
  }
}

/**
 * A rider never holds a perfectly straight line. Each bike wanders within its lane on three slow
 * sines at unrelated periods (about 15, 9 and 5.5 s), each with its own phase, so no two bikes move
 * in step and the pattern never visibly repeats. The weights add up to 1, so the result stays
 * within -1..1 and `look.drift` is the true limit.
 */
export function wander(t: number, phase: number): number {
  return (
    0.55 * Math.sin(t * 0.41 + phase) +
    0.3 * Math.sin(t * 0.69 + phase * 2.3 + 1.7) +
    0.15 * Math.sin(t * 1.13 + phase * 3.7 + 4.1)
  );
}

/** the puzzle field: metres ahead the vortex centres on the road's middle (it is drawn well beyond: it follows the road's far turn) */
export const ROAD_AIM = 700;
/** the puzzle field: metres ahead the camera reads a dive's drop from, to tilt down with it */
export const DIVE_LOOK = 300;
/** A new bike rides up from this far behind, in this many seconds; a leaving one drops back the same way. */
export const ARRIVE_FROM = 15;
/**
 * A rider's footprint over the poles' skirts (hyperspace), metres either side of its middle and either way along the
 * road, at scale 1: a figure of light and the bike it rides, a little generous, so it rides on top of the highest swell
 * anywhere under it (Hyperspace.rideFoot).
 */
export const RIDE_HALF_W = 0.5;
export const RIDE_HALF_L = 1.1;
export const ARRIVE_TIME = 0.34;
export const LEAVE_TIME = 0.36;
/** A bike left on the branch not taken is let go once it is this far ahead, metres (by then it is a speck in the mist, if not already out of sight behind the towers). */
export const DEPART_GONE = 600;
/** How far in from the edge of the picture (metres, at the bikes) the outermost bike is kept. */
export const CAMERA_MARGIN = 1.4;
/** wider lanes: the camera backs off to keep the outermost bikes' centres this far inside the frame's sides (at the bikes' depth), metres */
export const CAMERA_FIT_MARGIN = 0.9;
/** metres more of it on hyperspace's wider lanes (ribbonWidth.ts), at their full width */
export const CAMERA_FIT_WIDE = 0.8;
/**
 * The camera tilts and turns a little with the formation only on a sustained sideways run. It reads
 * the formation's sideways speed through two low-passes of this many seconds each; one lane change
 * barely moves that, a quick run across several lanes builds it up. The response grows with the
 * fourth power of it, up to full at CAMERA_SWAY_FULL m/s: about 0.03° of tilt for one lane change,
 * 1.5° for three in a row, never more than CAMERA_ROLL. (6.8 rather than 7.1 since the slower lane
 * change of 0.18 s, so three lanes in a row still tilt it 1.5°.)
 */
export const CAMERA_SWAY_TIME = 0.4;
export const CAMERA_SWAY_FULL = 6.8;
export const CAMERA_ROLL = 0.035;
/** at full sway the camera turns to look this far (metres, 16 m ahead) towards the move */
export const CAMERA_TURN = 0.3;
/** where the camera has had to pan off the road's middle (outer lanes), it turns this share of the pan further */
export const CAMERA_TURN_PAN = 0.12;
/** the same on a tall phone screen, when the camera follows the bikes (`cinematic.follow`) */
export const CAMERA_TURN_PAN_TALL = 0.3;
/** how readily the camera's idea of where the formation is follows it across the road (per second) */
export const CAMERA_FOLLOW_RATE = 4.5;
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
export const STAGGER_JITTER = 0.012;
/** the organic peel's settings, with the look's knobs copied in at each lane change */
export const PEEL_PLAN = { ...ORGANIC };
/** how quickly a bike's danger tighten comes on and lets go, per second */
export const TIGHTEN_ON = 10;
export const TIGHTEN_OFF = 4;
/** how quickly a bike past its tightened cap is drawn in to it, per second (above the hard cap: at once) */
export const TIGHTEN_PULL = 22;
/** how quickly a rider moved aside to keep a loose pack apart eases back to its own place, per second (the flock) */
export const SEP_EASE = 2;
/** how quickly a pack rider eases into its own lean in a lane change, per second (Ed, 2026-12-09: "The bike lean can be dampened a bit"; was 14) */
export const OWN_LEAN_EASE = 9;
/** the most a pack rider's whole roll (its lane's lean and its own) reaches in a lane change, radians: the lean cap and 2° */
export const RIDER_ROLL_CAP = LEAN_CAP + (2 * Math.PI) / 180;
/** how much faster a bike's wait runs out in full danger */
export const TIGHTEN_HOLD = 8;
/** after a forced shove (the road narrowing) the peel stays tight this long, seconds */
export const SHOVE_TIGHT = 0.6;
/** how far back a bike swings, metres, crossing at the speed of a plain lane change */
export const PEEL_ARC = 0.9;
/** the sweep is never further than this from the rules' line, lanes (it keeps within about 0.27 by itself) */
export const SWEEP_GAP = 0.35;
/** on the crane-up at the top of a climb, the focus pulls out this far (metres): the city below */
export const CRANE_FOCUS = 160;
/** the most depth-of-field blur at the lead bike's usual focus, as a radius in screen heights */
export const DOF_MAX = 0.0025;

/**
 * The riders' chromatic aberration as they reform in hyperspace (look.ca; lens.ts CA_GLSL): the split at the start, in
 * riders' widths on the screen (each colour that far off), settling to nothing over `settle` seconds (eased out), with a light
 * flicker (`flicker` of it, on a fixed beat from the clock, so seeded runs are untouched).
 */
/** how far from the camera a mech's footfall jolts it half as hard (metres) */
export const FOOT_JOLT_REACH = 28;
/** A fight's hit: the camera's jolt for the heaviest at the riders, and how far ahead (m) it is down to half (fightJolt). */
export const FIGHT_JOLT = 0.45;
export const FIGHT_JOLT_REACH = 45;
/** the dust a mech's foot throws up as it lands */
export const FOOT_DUST = new THREE.Color(0x6d665c);
/** seconds over which the riders' headlights go out as they turn to light in hyperspace, and come back after (placeHeadlights) */
export const LAMP_EASE = 0.8;

export const CA = { start: 1, settle: 0.35, flicker: 0.3 };
/** metres ahead at which sightReport samples the road in the formation's lanes (Ed, 2026-12-15) */
export const SIGHT_AHEAD = [60, 75, 90, 105, 120, 135, 150];
/** riders nearer the camera than this (riding in past it, a pack falling back) are left out of the sight-line floor */
export const SIGHT_NEAR = 2.5;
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
export const LOSS_TINTS = [new THREE.Color(2.2, 0.25, 0.15), new THREE.Color(0.2, 2, 0.3), new THREE.Color(0.2, 0.35, 2.4)];
/**
 * how much of the formation's own speed a following bike matches outright: below 1, so it is still
 * a little behind when the line stops and eases in rather than running past its lane
 */
export const STAGGER_CARRY = 0.8;

/** A bike changing into another in the same lane takes this long. */
export const MORPH_TIME = 0.46;
/** going into hyperspace, how long a machine takes to stream away into light (seconds) */
export const STREAM_TIME = 1.0;
/** how quickly the figures of light follow the lean the number asks for (seconds) */
export const TILT_EASE = 0.6;
/** the most bikes of one prime built ahead of a change of era (a longer pack builds the rest at the change) */
export const PREBUILD_MOST = 12;
/** the most bikes built ahead for the number one swipe up (each one held is a whole bike in the pool) */
export const AHEAD_MOST = 4;
/**
 * The most time (ms) a frame spends building the formation's bikes at a change of number (question 701): past it, a
 * pack's other riders take their new bikes in the frames after (viewBikes.ts, deferBike); each lane's front rider always
 * takes its own at once. Ed's iPhone built 18 at a change, 94 ms, in one frame (`?levelcycle` run on 801d14e).
 */
export const FORMATION_BUILD_MS = 8;
/** A rider still to get the bike of its pack's new prime, or a pack's rider still to ride up (deferBike). */
export interface DeferredBike {
  slot: Slot;
  prime: number;
  /** a rider already in the pack, changing machine; or null: a new rider, the k-th of n */
  rider: Rider | null;
  k: number;
  n: number;
}
/** Bikes kept in the pool for each prime and era not being built ahead for, and how many primes and eras before the unused are forgotten. */
export const POOL_EACH = 2;
export const POOL_KEYS = 10;
/** in a change of era, how long each rider waits after the one before (seconds) */
export const ERA_RIPPLE = 0.07;

/** Smashed things burst in sparks of their own colour, not their prime's. */
export const WRECKAGE = new THREE.Color(1.0, 0.5, 0.14);

/** ?trick=backflip (and so on) forces every lone jumper's trick, for review. */
export const jumpReview: { trick?: TrickKind } = {};
/** how far above the road a bike turns about in a trick, per unit of the bike's scale, metres */
export const TRICK_PIVOT = 0.75;
/** How far into the jump (0..1) its jacket number ticks up. */
export const JUMP_TICK = 0.45;

/**
 * The leap after a wipeout: the new 2 comes from at least this far behind the wreck (metres), flies
 * this high at the top (metres), front wheel up this far at the start (radians, a wheelie), and comes
 * across from the wreck's line into its lane.
 */
export const LEAP_FROM = 9;
/** the furthest back a leap takes off to be out of sight (metres) */
export const UNSEEN_MAX = 160;
export const LEAP_HEIGHT = 2.6;
export const LEAP_WHEELIE = 0.55;
/**
 * Before the leap the new 2 is seen riding in (drawing only; the rules bring it in at the respawn):
 * for the last APPROACH_TIME seconds of the wait it rides up from behind in the wreck's line,
 * speeding up at APPROACH_ACCEL m/s², front wheel coming up over the last WHEELIE_RISE seconds, so
 * that it reaches the leap's start just as the leap begins, at the leap's own speed. (APPROACH_TIME is
 * shared with the sound: src/approach.ts.)
 */
export const APPROACH_ACCEL = 12;
/** whether the ride-up before a leap is drawn (no: the take-off is never seen, Ed 2026-12-08) */
export const RIDE_UP_SHOWN: boolean = false;
export const WHEELIE_RISE = 0.5;
/** how far behind its middle a bike pivots up onto its back wheel, metres */
export const WHEELIE_PIVOT = 0.75;
/**
 * The side shot of a wipeout and the new 2's leap: how far from the action the camera stands (wide
 * screens, tall screens), how high, how high it looks, and its angle of view (degrees), by screen shape.
 */
export const SIDE_RANGE: [number, number] = [11, 14];
export const SIDE_HEIGHT = 2.3;
export const SIDE_LOOK_Y = 1.0;
export const SIDE_FOV: [number, number] = [50, 64];
/** room left beyond the road's edge for the side camera (the pavement), metres */
export const SIDE_KERB = 2.5;

/** One bike of the formation as drawn. */
export interface Slot {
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
  /**
   * The trick's own share of the root's turn and place this frame (`on` false: none), taken back out where the
   * tail-light streak is laid (src/render/tailLightAt.ts): a flip, barrel roll or spin leaves the streak where it was.
   */
  untrick?: { on: boolean; flip: number; spin: number; roll: number; x: number; y: number; z: number };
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
export interface Rider {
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

export const REST: RiderPose = { lean: 0, sway: 0, twist: 0, head: 0, tilt: 0, nod: 0, fist: 0, pipe: 0 };
/** the pose handed to a bike, with the rider's lag added (reused, so nothing is allocated per frame) */
export const LAGGED: RiderPose = { ...REST };
/** scratch for a rider's loose offset (src/render/packLoose.ts) */
export const LOOSE_OFF = { x: 0, z: 0 };
/** scratch for `unroll` */
export const UNROLLED = { x: 0, y: 0 };


/** scratch: the loose pack settings at `look.flock` (src/render/flock.ts), and a rider's flock traits */
export const FLOCK_LOOSE = { ...LOOSE };
export const FLOCK_TRAITS = { size: 1, timing: 1 };
export const FLOCK_LONG = { size: 1, slow: 1, max: 0, past: 0 };
export const SPARK = new THREE.Color(2.2, 1.5, 0.6);

/**
 * What a rider does next, and for how long (seconds). Nearly always a small
 * shift in the saddle; now and then something with more character.
 */
export function nextPose(pipeAllowed = true): { pose: RiderPose; hold: number } {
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

/** the share of a lane change's lean a figure of light shows (Ed, 2026-12-09: "hardly lean at all") */
export const FIGURE_LEAN = 0.15;

/** What a smashed market stall throws: oranges, apples, limes, lemons (small and many), crates' wood (bigger). */
export const MARKET_DEBRIS: [THREE.Color, number, number][] = [
  [new THREE.Color(0xe07a1a), 8, 0.09], [new THREE.Color(0xb8261c), 7, 0.09], [new THREE.Color(0x6aa82a), 6, 0.08],
  [new THREE.Color(0xe8c82a), 5, 0.08], [new THREE.Color(0x8a5a2a), 7, 0.22],
];
export const MARKET_BULB = new THREE.Color(2.0, 1.2, 0.5);
/** a burn through (burnThrough): its sparks (in the rider's colour, half white-hot) and its molten drips */
export const BURN_SPARK = new THREE.Color();
export const WHITE_HOT = new THREE.Color(1.6, 1.6, 1.6);
export const BURN_DRIP = new THREE.Color(1.8, 0.55, 0.08);

/** how fast laneShift eases out, per second (a moved corridor is all but settled in three seconds) */
export const LANE_SHIFT_RATE = 1.5;
/** the furthest past a split the floor takes to come round under the half the bikes took (metres) */
export const SPLIT_ROUND_MOST = 2000;

/** The lane edges the strip's floor and its colour lie across with arches: the corridor's (which the rules move round the road) and as many lanes either side as archMaxLanes needs. */
export function stripField(state: SimState, t: Tuning): [number, number] {
  const extra = Math.max(0, Math.ceil((t.archMaxLanes - (state.corridorRight - state.corridorLeft + 1)) / 2));
  return [state.corridorLeft - extra - 0.5, state.corridorRight + extra + 0.5];
}

/** a bike built ahead gets this long of a frame (ms) */
export const AHEAD_SLICE = 3;
/** the rehearsal behind the loading screen is drawn this many pixels wide at most */
export const REHEARSAL_WIDTH = 480;
/** the start test (question 682): frames drawn at each level before timing (new buffers, first draws), and frames timed */
export const START_TEST = { settle: 1, timed: 2 };

export const WHITE_LIGHT = new THREE.Color(1, 1, 1);

/** Whether anything from d0 to d1 comes near a stretch of the critical strip (its thinning city included). */
export function nearStrip(hyperspace: readonly Stretch[], d0: number, d1: number): boolean {
  return hyperspace.some((x) => d1 > x.from - THIN_IN && d0 < x.to + THIN_OUT);
}
