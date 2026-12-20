/**
 * Duels (Ed, 2026-12-10: "The obvious extension with our mechs (and other things like tanks!) is to have ones that are
 * fighting each other while you drive past them; simple scripted setpiece attacks, nothing fancy, they hit or shoot
 * each other, block attacks, etc ... They don't all need to be fighting when we see them"). Drawing only: nothing here
 * touches the rules, the hit-boxes, where anything stands or the seeded runs (no Math.random).
 *
 * Each frame the obstacles hand over the live mechs and tanks on the road (`Fighter`: where each stands, its scale and
 * what its model says about fighting, `Model.fight`). Neighbours pair up: within `REACH_ALONG` metres of each other
 * along the road when either has a gun (`MELEE_ALONG` when both fight hand to hand) and three lanes across (never side
 * by side in neighbouring lanes, where their shoulders already meet), chosen from their ids (a share of the pairs, `share`,
 * `look.duels`); a pair stays a pair while both stand. A tank only fights what its turret can turn to face within
 * `DUEL_TANK_REACH`. Some pairs are already fighting when they come into view; the rest start as you come within 110
 * to 210 m, easing in over most of a second.
 *
 * Each fighter's row of the duel table (motion.ts `Duel`) turns its torso or turret toward its opponent and gives it
 * its beat; the shader does the rest. The flashes are the impact effects' own (bursts.ts), small: a muzzle flash as
 * a shot leaves, sparks where a blow or a shot lands. The tracers are one instanced draw (`DuelFx`) in the same
 * material as the debris, so no new shader. Nothing is drawn across an open lane at ride height: a tracer is drawn
 * only where it is 3 m or more above the road, a tank's muzzle flash only over its own lane (or above 2.5 m), the
 * sparks of a blow 3 m up or more and those on a tank within its own lane.
 *
 * Crossfire (Ed, 2026-12-13: "I'd also like to see tanks and mechs shoot from their guns occasionally ... Crossfire
 * between machines only, not at you ... Machines can hit each other but not other scenery"): an armed machine (a tank, a
 * gunner mech) that is not already fighting is paired, a share `cross` of the time, with the nearest machine it can
 * shoot at: on the road across the rows, between the road and beside it, or across the road between two beside it (never
 * two on the same side). Its gun swings onto its target over about a second, fires (the kick, the flash and a puff of
 * smoke, the tracer or lobbed shell), and the target jolts and sparks; then the other answers, if it has a gun. A
 * crossfire pair's beat is long (`CROSS_PER`), so each fires every four to six seconds. Shots go from one machine to
 * another and land on it, never at the riders nor at anything else. The same table, flashes and tracers as the duels.
 */
import * as THREE from 'three';
import { uploadOnce } from './uploadOnce';
import type { Fight } from './obstacleModels';
import { DUEL_FIRE, DUEL_HIT, DUEL_SLOTS, DUEL_TANK_REACH, duelBeat, duelTwist, emptyDuels, type Duel, type DuelTable } from './motion';

/**
 * A live mech or tank, as drawn this frame: where its model stands (world), its scale, its fight. A road fighter is an
 * obstacle's (its id the obstacle's); a fighter beside the road (`beside`) is scenery (roadside.ts: a scene's mech, or the
 * opponent a road fighter is given), turned about the upright by `turn` (its group's rotation), and fights only the
 * `partner` it is given. Any two fighters whose `partner` names the other fight each other whatever stands near them:
 * the hook for scenes that stage their own fights (`Obstacles.fight`, a scenery holder's `fid` and `partner`).
 */
export interface Fighter {
  id: number;
  x: number;
  y: number;
  z: number;
  sx: number;
  sy: number;
  sz: number;
  fight: Fight;
  turn?: number;
  beside?: boolean;
  partner?: number;
  /**
   * only a target for crossfire (a big machine on the road that cannot fight: artillery, a carrier, a crawler, a two-lane
   * mech): it is shot at, sparks and stands as it is, and never fights or fires
   */
  target?: boolean;
}

/** A target-only fighter's fight (`Fighter.target`): hit at `chest` (its model's frame), low and boxy as a vehicle is. */
export function targetFight(chestY: number): Fight {
  return { kind: 'tank', gun: false, pivot: [0, 0, 0], front: -Math.PI / 2, muzzle: [0, chestY, 0], chest: [0, chestY, 0] };
}

/**
 * How far apart along the road two fighters may be (m), and across (m: three lanes and a little), when either has a
 * gun (a tank, Longbow, Hailstorm); two that fight hand to hand must be within `MELEE_ALONG` along. Live mechs and tanks
 * are few on the road (fewer than one in view on average, even in the millions) and the rows that hold them stand
 * about 100 m apart, so two seldom stand within 30 m: gun fights reach across a row.
 */
export const REACH_ALONG = 130;
export const REACH_ACROSS = 9.6;
/** A road fighter and an opponent beside the road: how far apart along the road and across it (m). */
export const BESIDE_ALONG = 90;
export const BESIDE_ACROSS = 60;
/**
 * Two fighters both beside the road (a roadside scene's pair, a river standoff's lines across the water: roadside.ts):
 * how far apart along the road they may be (m), across a river crossing's 300 m of water and its quays.
 */
export const SCENE_ALONG = 400;
const MELEE_ALONG = 24;
/** Closer than this along the road, two fighters must be at least this far apart across (m): two lanes, not one. */
const SIDE_ALONG = 6;
const SIDE_ACROSS = 5;
/** A fist reaches its opponent within this (m); further off a hand-to-hand fighter only feints. */
const MELEE = 14;
/** No tracer is drawn lower than this above the road (m), nor a blow's sparks. */
export const TRACER_FLOOR = 3;
/** Fights nearer than this ahead (m) make their flashes and tracers; nearer than `HEARD`, their sounds. */
const SEEN = 240;
const HEARD = 110;
/** the tracers drawn at once at most */
const TRACERS = 48;
/**
 * A crossfire pair's beat (s): its least, and how much longer its hash may make it. Each fires once a beat, the two in
 * turn; short, as the duels', so the target's jolt follows the shot (Ed, 2026-12-13: "We should see one shooting and the
 * other getting hit"), and a pair is in sight only a few seconds at speed.
 */
const CROSS_PER = 3;
const CROSS_MORE = 1;
/** A gun duel starts this far ahead (m) and up to this much further (from its ids), its first shot this soon after (s). */
const GUN_START = 170;
const GUN_START_MORE = 50;
const GUN_FIRST = 0.35;
/** A crossfire pair's first shot this soon after it is made (s), and up to 0.4 s more. */
const CROSS_FIRST = 0.3;
/** A crossfire pair is made only once the nearer of the two is this near ahead (m), within the flashes' reach. */
const CROSS_SEEN = 220;
/** Crossfire's reach along the road (m): a gun reaches further than a duel's pair stands apart, on the road and to beside it. */
const CROSS_ALONG = 200;
const CROSS_BESIDE_ALONG = 160;
/** How big the flashes are, and how thick the streaks (m): seen at phone size from 100 m and more (Ed, 2026-12-13). */
const FLASH = { tank: 5.5, mech: 4.5, sparks: 5, hit: 6.5, hitSmoke: 6, smoke: 7, tracer: 0.7, beam: 0.45, bolt: 0.35, trail: 0.45 };
/**
 * The shots (Ed, 2026-12-13: "They can be shells which flash and hit instantly, or lasers which briefly show a beam", "Or
 * several shells / bolts in a row as you go past", "I think some mechs have shoulder rockets too"): how long a laser's
 * beam and a bolt show (s), a burst's shots apart (s), a rocket's flight (s) and a salvo's rockets apart (s).
 */
const SHOT = { streak: 0.05, beam: 0.12, bolt: 0.06, burstGap: 0.2, rocket: 0.35, salvoGap: 0.09 };
/** A shot is fired only if both machines will still be this far ahead (m) when its last hit lands: seen, never behind you. */
const IN_VIEW = 10;

/**
 * The fights made more pronounced (Ed, 2026-12-14: "Fights need to be much more pronounced; brighter flash and recoil,
 * heavier impact, deeper and more intense sound", question 644: "let's try it. Remember that these will only be on
 * screen very briefly so the sound can't delay that much and projectile velocity must be high"). Everything here is
 * scaled by `Duels.strength` (look.fights, `?fights=`): 0 is the look before it, 1 the default.
 *
 * - `flash`: a muzzle flash this many times bigger (on top of 1), with a white-hot core this much brighter (past the
 *   bloom's threshold), its brightest part `bright` s, drawn `toward` m nearer the riders than the muzzle (a gun firing
 *   up the road would otherwise hide its own flash behind its machine); a pool of light on the ground under it (`pool`
 *   times the flash, flattened to `poolTall`); the smoke `smoke` times bigger and hanging `smokeLife` s longer, with no
 *   white middle (smoke is not fire).
 * - `hit`: on the target, a white flash first (`white` times the hit's size, `whiteLife` s), the orange flash (`hitSize`
 *   bigger for the heaviest, its middle orange rather than white) and the smoke made bigger, sparks and chunks thrown (the impact effects' own shards: `sparks`, `chunks`, `spread` m/s
 *   across at most), an ember (`ember` s, the only red: a dying glow, never bright), a ring of dust on the ground
 *   (`ring`). These, the pool of light and a rocket's backblast may reach across other lanes, on the road too (Ed,
 *   2026-12-14: "they can go outside the lane").
 * - `fly`: how long a shell or a bolt takes to cross (s, at most): a few frames (Ed: "projectile velocity must be
 *   high"); a rocket's flight cut to `rocket` s. Lasers stay instant.
 * - `near`: within this far ahead (m), a flash over the road is dimmed, down to `dim` of itself at the riders, so the
 *   fights never upstage the road.
 */
export const PRONOUNCED = {
  flash: 1.5, core: 1.9, bright: 0.1, pool: 1.7, poolTall: 0.2, smoke: 0.45, smokeLife: 0.45,
  white: 0.75, whiteLife: 0.09, hitSize: 0.45, toward: 2.5, sparks: 7, chunks: 3, spread: 5, ember: 1.6, ring: 4,
  fly: 0.07, rocket: 0.18,
  near: 90, dim: 0.5,
} as const;
/**
 * The fights made big (Ed, 2026-12-15: "I am now seeing fights, but they still feel weedy", question 658: "2 - lets
 * make them very big and dial it back if necessary"). `look.fights` was rescaled: 0.5 is the look of `PRONOUNCED` as it
 * shipped (2026-12-14), 1 the new default, 2 the most. Inside, `K` = 2 × look.fights runs `PRONOUNCED` as before (0 to
 * 1), and everything here grows with `B` = K − 1 above it (0 at 0.5, 1 at the default, 3 at 2):
 *
 * - `flash`: the muzzle flash this much bigger again (times B); its brightest part `bright` s (from 0.1).
 * - `fireball`: a shell's or rocket's hit is a fireball as big as `fireball` times the target's chest height (never
 *   smaller than the old hit), white-hot at its middle, then orange, swelling over `fireLife` s, a second, darker,
 *   taller one rising after it; a shockwave: a ring on the ground `shock` m out and a flattened glow in the air.
 * - `chunks` more chunks of armour, tumbling `linger` times as long; `embers` glowing shards drifting down over
 *   `emberLife` s; a column of smoke (`column` s) and the wreck's burning glow (`burn` s) where it struck.
 * - `grow`: a flash swells to its size within this (s), however long it lasts (a long life swelled slowly before).
 * - `near`, `dim`: the dimming near the riders loosened to (from 90 m and a half); but within `close` m, down by up to
 *   `closeDim` more at the riders: a blast just ahead whited out the road.
 * - `jolt`, `joltReach`: the camera's shake on a near hit, this much stronger (times B) and reaching further (m, times B).
 */
export const BIG = {
  flash: 0.9, bright: 0.25,
  fireball: 1.4, fireLife: 0.55, shock: 9, shockLife: 0.5,
  chunks: 6, linger: 2.2, embers: 8, emberLife: 3, column: 2.6, burn: 2.5,
  near: 60, dim: 0.72, close: 45, closeDim: 0.55, grow: 0.12,
  jolt: 1, joltReach: 25,
} as const;
/** A fight beside the road, made big: its effects up to `more` bigger by `reach` m beyond the road's lanes (`Duels.offRoad`). */
export const BESIDE_GROW = { more: 0.5, reach: 30 } as const;
/**
 * Weapons of war going off nearby (Ed, 2026-12-15: "The tank shells, lasers, bolts, and blows - they are not big or
 * heavy enough. Can you rethink how you're designing these so they feel like big weapons of war going off nearby?" and
 * "I want to hear cannons go "boom" and lasers go "bvvvvvvt" instead of "pew pew"", question 660, a full redesign,
 * the sound the music builder's). All above look.fights 0.5, as `BIG`:
 *
 * - A salvo of bolts `salvo` times as long: as many times the bolts, at the same gap (Ed: "bolts are good (though I
 *   think the salvos should be three times longer)").
 * - A laser holds its beam `laserHold` s (from a 0.12 s blip): `beamWidth` times as thick, flickering, a searing core,
 *   a shimmering sheath (`Duels.heldBeam`), sparks spraying at its hit (`spray` every `sprayEvery` s); all of it glowing
 *   in the laser's own cyan (Ed: "the laser should glow in its colour"): the beam bright enough for the bloom, and
 *   `glows` + 1 soft cyan glows `glowSize` m along it, renewed as it holds.
 * - A blow: a heavy metal crash (`Duels.crash`): `blowSparks` sparks, `panels` panels of armour flying, the one struck
 *   rocked hard (`blowShove`: tilt, slide, back), a stagger.
 * - The impact of a blow and a block for the camera and the sound (`FightEvent.impact`).
 * - On a near big hit the camera's punch (View.fightJolt): the jolt `jolt` times stronger, the field of view kicked out
 *   `kick` degrees with the lens's edge streak (a brief radial blur), and a screen flash, white to orange, at most
 *   `flash` added, for `flashFor` s; each scaled by the hit's impact and falling off with how near it is.
 */
export const WEAPONS = {
  salvo: 3, laserHold: 0.55, beamWidth: 2.4, flicker: 0.5, sheath: 3, shimmer: 0.35, spray: 3, sprayEvery: 0.06, glows: 5, glowSize: 9,
  blowSparks: 16, panels: 4, blowShove: [0.12, 0.45, 0.35] as readonly [number, number, number],
  blowImpact: 0.9, blockImpact: 0.5,
  jolt: 2.5, kick: 5, flash: 0.16, flashFor: 0.09,
} as const;
/** How heavy each shot is (`FightEvent.impact`). */
const IMPACT: Record<ShotKind, number> = { shell: 1, rocket: 0.8, laser: 0.5, bolt: 0.35 };
/**
 * The recoil and the jolt, the whole machine (`Duels.pose`): how far it tips (radians) and slides (m) as it fires
 * (away from its target) or is hit (away from the shot), and how fast it comes back (s). A tank's shell rocks it back on
 * its tracks and slides it a little; a mech braces, shifting a foot back; a heavy hit (a shell, a rocket) staggers.
 * Slides stay within 0.6 m: the shader finds a fighter's row of the table within 0.7 m (motion.ts nfFindDuel).
 */
export const RECOIL = {
  fire: { shell: [0.06, 0.28, 0.22], rocket: [0.03, 0.15, 0.3], laser: [0.015, 0.08, 0.25], bolt: [0.02, 0.1, 0.2] } as Record<ShotKind, readonly [number, number, number]>,
  brace: 0.3,
  hit: { shell: [0.09, 0.4, 0.32], rocket: [0.08, 0.35, 0.32], laser: [0.04, 0.15, 0.22], bolt: [0.035, 0.12, 0.18] } as Record<ShotKind, readonly [number, number, number]>,
};
/**
 * The fights' flashes alive at once at most (each counted for its life), beyond which the lesser ones are not made: 28
 * until they were made big (2026-12-15), now 44 (bursts.ts keeps 64 made up front).
 */
export const FIGHT_FLASHES = 44;

/**
 * The fights review's proposals (docs/FIGHTS-REVIEW.md, Ed, 2026-12-20), each off unless named in `?fightvar=`
 * (look.fightVar): `tell`, a gunner's thin aim line to its target and a glint at its muzzle for `lead` s before it fires;
 * `scar`, a machine hit keeps a column of smoke and a dim burning glow where it was struck, renewed `every` s while in
 * view, bigger with each hit up to `most`; `far`, a fight's flashes and streaks up to `more` bigger from `from` m ahead
 * to `to` m.
 */
export const FIGHT_VARS = {
  tell: { lead: 0.42, width: 0.55, glint: 4.5 },
  scar: { every: 0.32, smoke: 3.6, grow: 1.1, most: 4, glow: 3.2, life: 1.5 },
  far: { from: 60, to: 200, more: 0.8 },
} as const;
const AIM_WARM = new THREE.Color(1.5, 1.05, 0.5);
const AIM_COOL = new THREE.Color(0.35, 1.25, 1.6);
const GLINT = new THREE.Color(1.6, 1.5, 1.3);

interface Pair {
  a: number;
  b: number;
  off: number;
  per: number;
  /** already fighting when it came into view */
  already: boolean;
  /** how far ahead (m) it starts fighting, if not already */
  at: number;
  /** how far in the fight, 0 to 1 (eased when handed to the shader) */
  e: number;
  /** staged (a partner given): fights whatever the share's pick */
  forced: boolean;
  /** crossfire (`Duels.cross`): a long beat, guns only */
  cross: boolean;
  /** crossfire: the one that cannot shoot back (no gun, or a turret that cannot turn to the other), if either */
  quiet?: number;
  /** its guns have been heard turning onto each other (FightEvent 'aim') */
  aimed?: boolean;
}

/** The kinds of shot: a shell (flash and hit at once), a laser's beam, one of a burst's bolts, a rocket of a salvo. */
export type ShotKind = 'shell' | 'laser' | 'bolt' | 'rocket';

/**
 * A shot: from the muzzle to where it lands, in road coordinates (x, height, distance along the road), fired at `t0`,
 * landing at `t1` (at once but for a rocket), lobbed or not; what fired it and what it hits, for the effects and events.
 */
interface Shot {
  kind: ShotKind;
  /** who fired it, and at whom (fighter ids: the recoil and the jolt) */
  by: number;
  at: number;
  from: [number, number, number];
  to: [number, number, number];
  /** where its hit shows: across, height above the target's ground, along */
  hit: [number, number, number];
  ground: number;
  t0: number;
  t1: number;
  lob: number;
  fired: boolean;
  landed: boolean;
  machine: 'tank' | 'mech';
  target: 'tank' | 'mech';
  size: number;
  /** the target's size: the height of its chest above its ground (m), for its fireball */
  tsize: number;
  /** a laser's beam held this long (s; made big), 0 the brief beam of before */
  hold: number;
  index: number;
  count: number;
  /** a held laser: the last spray of sparks made at its hit (its step of `WEAPONS.sprayEvery`) */
  sprayed?: number;
}

/**
 * Everything that happens in a fight that a sound could follow (Ed, 2026-12-13: "This will all needs sounds; get the
 * builder to make a list of events and we can make sounds for them when its done"): `Duels.onEvent`, silent until the
 * music builder hooks it. Road coordinates (x across, y height above the road, d along the road); `ahead` metres from
 * the riders. The table in docs/LOOK.md, *Sounds of the fights*, says when each fires and what it might sound like.
 */
export interface FightEvent {
  type: 'aim' | 'shell' | 'shellHit' | 'laser' | 'laserHit' | 'burst' | 'bolt' | 'boltHit' | 'rocket' | 'rocketHit' | 'jolt' | 'blow' | 'block';
  /** what fires, strikes or turns (for a hit or a jolt, what was hit) */
  machine: 'tank' | 'mech';
  /** how big it is: the height of its chest above its ground, m */
  size: number;
  x: number;
  y: number;
  d: number;
  ahead: number;
  /** a burst's or salvo's shot, from 0, and how many */
  index?: number;
  count?: number;
  /**
   * how heavy a shot or its hit is, 0 to 1 (2026-12-14, question 644: for the deeper sounds): a tank's shell 1, a rocket
   * 0.8, a laser 0.5, a bolt 0.35; on a shot, its hit, and the jolt
   */
  impact?: number;
  /** on a hit that explodes (made big, look.fights above 0.5): how big its fireball is across, m */
  blast?: number;
  /**
   * a laser's beam and its hit (made big): how long the beam holds, s (Ed, 2026-12-15: lasers go "bvvvvvvt" instead of
   * "pew pew")
   */
  duration?: number;
  /**
   * how long after this event its sound is heard (s): the speed of sound from the camera (`fightDistance` in audio.ts),
   * capped at `THUMP_LAG_CAP` as the sound's own delay is (sfx.ts `fightLag`); the view times the camera's jolt and the
   * screen's punch to it, so the shake lands with the thump (Ed, 2026-12-15, question 660). Agreed through the event:
   * the sound may play it at this time.
   */
  thumpIn?: number;
}

/** The longest a fight's sound comes after its event (s): sfx.ts FIGHT_LAG_CAP in the styles in play (a test holds them equal). */
export const THUMP_LAG_CAP = 0.15;
/** A fight event's sound delay (s): the speed of sound over its distance from the camera, capped (`FightEvent.thumpIn`). */
export function thumpIn(ahead: number, x: number): number {
  return Math.min(THUMP_LAG_CAP, Math.max(0, Math.hypot(ahead + 6, x)) / 343);
}

/** How far through its shove a fighter is at `t`: 0 to 1 out and back (a stagger swings past 0), 0 once it is over. */
function shoveEnvelope(s: Shove, t: number): number {
  const u = t - s.t;
  if (u < 0 || u > s.back * 6) return 0;
  const e = Math.min(1, u / 0.035) * Math.exp(-u / s.back);
  return s.stagger ? e * Math.cos(u * 9) : e;
}
/** What is left of a shove's slide at `t` (m). */
function shoveLeft(s: Shove, t: number): number {
  return s.slide * Math.abs(shoveEnvelope(s, t));
}

/** A well-mixed hash of two whole numbers, 0 to 1 (picks never touch Math.random). */
export function pairHash(a: number, b: number, salt = 0): number {
  let h = (Math.imul(Math.min(a, b) | 0, 0x9e3779b1) ^ Math.imul(Math.max(a, b) | 0, 0x85ebca77) ^ Math.imul(salt + 1, 0xc2b2ae3d)) >>> 0;
  h ^= h >>> 16;
  h = Math.imul(h, 0x7feb352d) >>> 0;
  h ^= h >>> 15;
  h = Math.imul(h, 0x846ca68b) >>> 0;
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

const wrap = (x: number): number => Math.atan2(Math.sin(x), Math.cos(x));
const sstep = (x: number): number => {
  const u = Math.min(1, Math.max(0, x));
  return u * u * (3 - 2 * u);
};

/** Where a point of a fighter's model (its own frame) is in the world, turned about its pivot by `yaw` (the motion's sense). */
export function fighterPoint(f: Fighter, p: readonly number[], yaw = 0): [number, number, number] {
  const [px, , pz] = f.fight.pivot;
  const dx = p[0] - px;
  const dz = p[2] - pz;
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  const lx = (px + dx * c + dz * s) * f.sx;
  const lz = (pz + dz * c - dx * s) * f.sz;
  // Its group's own turn about the upright (scenery; three.js's rotation.y, the motion's sense).
  const C = Math.cos(f.turn ?? 0);
  const S = Math.sin(f.turn ?? 0);
  return [f.x + lx * C + lz * S, f.y + p[1] * f.sy, f.z + lz * C - lx * S];
}

/** The turn (the motion's sense) that faces a fighter's front toward a point in the world. */
export function yawToward(f: Fighter, at: readonly number[]): number {
  const wx = at[0] - f.x;
  const wz = at[2] - f.z;
  const C = Math.cos(f.turn ?? 0);
  const S = Math.sin(f.turn ?? 0);
  const x = (wx * C - wz * S) / f.sx - f.fight.pivot[0];
  const z = (wz * C + wx * S) / f.sz - f.fight.pivot[2];
  return wrap(f.fight.front - Math.atan2(z, x));
}

/** Can these two fight (where they stand, and a tank's turret able to turn to the other)? */
export function canDuel(f: Fighter, g: Fighter): boolean {
  if (!inReach(f, g)) return false;
  for (const [s, o] of [[f, g], [g, f]] as const) if (!canAim(s, o)) return false;
  return true;
}

/** Whether `s` can turn its gun or torso onto `o` (a tank's turret only so far: `DUEL_TANK_REACH`). */
function canAim(s: Fighter, o: Fighter): boolean {
  return s.fight.kind !== 'tank' || Math.abs(yawToward(s, fighterPoint(o, o.fight.chest))) <= DUEL_TANK_REACH;
}

/** Whether two fighters stand near enough, and far enough apart, to fight (whichever can aim); `cross`: crossfire's reach. */
function inReach(f: Fighter, g: Fighter, cross = false): boolean {
  const pf = fighterPoint(f, f.fight.pivot);
  const pg = fighterPoint(g, g.fight.pivot);
  const along = Math.abs(pf[2] - pg[2]);
  const across = Math.abs(pf[0] - pg[0]);
  if (f.beside || g.beside) {
    // A road fighter and one beside the road: a gun fight across the roadside, never two hand-to-hand fighters.
    if (!f.fight.gun && !g.fight.gun) return false;
    if (along > (f.beside && g.beside ? SCENE_ALONG : cross ? CROSS_BESIDE_ALONG : BESIDE_ALONG) || across > BESIDE_ACROSS) return false;
  } else {
    if (along > (cross ? CROSS_ALONG : f.fight.gun || g.fight.gun ? REACH_ALONG : MELEE_ALONG) || across > REACH_ACROSS) return false;
    if (along < SIDE_ALONG && across < SIDE_ACROSS) return false;
  }
  return true;
}

/**
 * Can `f` (armed) shoot at `g` across the crossfire's reach: as `canDuel`, but never two beside the road on the same side
 * (a shot along the roadside would cross whatever stands there), and only a fighter with a gun shoots.
 */
export function canCross(f: Fighter, g: Fighter): boolean {
  if (!f.fight.gun) return false;
  if (f.beside && g.beside && Math.sign(f.x) === Math.sign(g.x)) return false;
  // (only the shooter need turn to its target: a target that cannot answer takes the shots and jolts)
  return inReach(f, g, true) && canAim(f, g);
}

/** Sounds of a fight: a shot, a blow on armour, a blow blocked. */
export type DuelSound = 'shot' | 'thud' | 'clang';

/**
 * The flashes a fight makes (bursts.ts's `spawn`, in road coordinates: across, height above the road, along); `core` how
 * bright its white-hot middle is (the view's own unless given), `tall` stretched up (or flattened, below 1).
 */
export type Flash = (x: number, y: number, d: number, color: THREE.Color, size: number, life: number, opts?: { core?: number; tall?: number; grow?: number }) => void;
/** Shards thrown from a hit (bursts.ts's `debris`, road coordinates): glowing sparks or dark chunks, `spread` m/s across. */
export type Shards = (x: number, y: number, d: number, color: THREE.Color, count: number, size: number, glow: boolean, spread: number, linger?: number) => void;
/** A ring on the ground (bursts.ts's `ring`, road coordinates). */
export type GroundRing = (x: number, d: number, color: THREE.Color, size: number, life: number) => void;

/** How a fighter is rocked and slid this frame (`Duels.pose`): tipped `tilt` radians toward (x, z), slid `slide` m along it. */
export interface Pose {
  x: number;
  z: number;
  tilt: number;
  slide: number;
}

/** A shove on a fighter: when, which way (world, unit), how far it tips and slides, how fast it comes back, and a stagger. */
interface Shove {
  t: number;
  x: number;
  z: number;
  tilt: number;
  slide: number;
  back: number;
  stagger: boolean;
}

const MUZZLE = new THREE.Color(1.0, 0.86, 0.66);
const SMOKE = new THREE.Color(0.32, 0.3, 0.28);
const SPARKS = new THREE.Color(0.75, 0.88, 1.0);
const TRACER = new THREE.Color(2.2, 1.95, 1.6);
const LASER = new THREE.Color(0.7, 2.0, 2.4);
const LASER_FLASH = new THREE.Color(0.6, 0.95, 1.0);
const EXHAUST = new THREE.Color(2.4, 1.2, 0.35);
const HIT = new THREE.Color(1.0, 0.62, 0.3);
/** the pronounced fights' colours: white, yellow and orange (no bright red: the hazard is red, #468), red only as embers */
const WHITE_HOT = new THREE.Color(1.6, 1.55, 1.45);
const POOL = new THREE.Color(1.0, 0.62, 0.28);
const HOT_SPARKS = new THREE.Color(1.0, 0.78, 0.4);
const HIT_ORANGE = new THREE.Color(0.85, 0.42, 0.12);
const HOT_GLOW = new THREE.Color(0.7, 0.5, 0.2);
const CHUNK = new THREE.Color(0.3, 0.28, 0.26);
const EMBER = new THREE.Color(0.42, 0.11, 0.03);
const DUST = new THREE.Color(0.34, 0.3, 0.25);
/** the fights made big (BIG): the fireball's white-hot middle, its orange, the darker one rising, the shockwave, embers, the burning glow */
const FIRE_CORE = new THREE.Color(1.5, 1.35, 1.0);
const FIREBALL = new THREE.Color(1.0, 0.46, 0.1);
const FIRE_DARK = new THREE.Color(0.45, 0.18, 0.04);
const SHOCK = new THREE.Color(0.38, 0.27, 0.16);
const SHOCK_AIR = new THREE.Color(0.35, 0.28, 0.2);
const SMOKE_COLUMN = new THREE.Color(0.2, 0.19, 0.18);
/** a held laser's searing core, its shimmering sheath, and the scorch glowing at its hit */
// (all in the laser's own cyan, bright enough for the bloom to glow it in that colour: Ed, 2026-12-15, "the laser should
// glow in its colour"; the core a pale cyan, not white)
// (kept below the tone curve's shoulder, so the hue holds: a brighter beam showed a pale, near-white cyan)
const BEAM = new THREE.Color(0.1, 1.25, 1.7);
const BEAM_CORE = new THREE.Color(0.55, 1.9, 2.1);
const SHEATH = new THREE.Color(0.04, 0.5, 0.7);
const LASER_SCORCH = new THREE.Color(0.1, 0.75, 1.0);
const LASER_GLOW = new THREE.Color(0.05, 0.55, 0.8);
const EMBERS = new THREE.Color(0.75, 0.24, 0.05);
const BURN = new THREE.Color(0.4, 0.13, 0.03);
/** smoke has no white-hot middle (pronounced) */
const SMOKY = { core: 0 } as const;

/**
 * The tracers: one instanced draw of thin boxes, each a streak along a shot's path, in the debris's material
 * (bursts.ts: an instanced MeshBasicMaterial, white, coloured per instance), so the same shader program.
 */
export class DuelFx {
  readonly mesh: THREE.InstancedMesh;
  private used = 0;
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private v = new THREE.Vector3();
  private s = new THREE.Vector3();
  private dir = new THREE.Vector3();
  private static readonly Z = new THREE.Vector3(0, 0, 1);
  private static readonly HIDE = new THREE.Matrix4().makeScale(0, 0, 0);

  constructor() {
    this.mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: 0xffffff }), TRACERS);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.name = 'duel tracers';
    for (let i = 0; i < TRACERS; i++) {
      this.mesh.setMatrixAt(i, DuelFx.HIDE);
      this.mesh.setColorAt(i, TRACER);
    }
    this.mesh.count = 0;
  }

  /** Start a frame's streaks. */
  begin(): void {
    this.used = 0;
  }

  /** A streak from a to b (world), `width` thick, in `color` (the tracer's white-hot by default). */
  streak(a: readonly number[], b: readonly number[], width: number, color: THREE.Color = TRACER): void {
    if (this.used >= TRACERS) return;
    this.mesh.setColorAt(this.used, color);
    this.dir.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const len = this.dir.length();
    if (len < 1e-3) return;
    this.q.setFromUnitVectors(DuelFx.Z, this.dir.divideScalar(len));
    this.v.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
    this.s.set(width, width, len);
    this.m.compose(this.v, this.q, this.s);
    this.mesh.setMatrixAt(this.used++, this.m);
  }

  /** Finish the frame: draw only the streaks made. */
  end(): void {
    this.mesh.count = this.used;
    this.mesh.visible = this.used > 0;
    if (this.used) {
      this.mesh.instanceMatrix.needsUpdate = true;
      if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    }
  }
}

/** The pairs, the duel table for the shader, and the fights' flashes, tracers and sounds. */
export class Duels {
  readonly table: DuelTable = emptyDuels();
  readonly fx = new DuelFx();
  constructor() {
    // (the table uploaded once per program per render, and not at all while no one fights: uploadOnce.ts, question 665)
    uploadOnce(this.table.a, () => this.table.n.value < 0.5);
    uploadOnce(this.table.b, () => this.table.n.value < 0.5);
  }
  /** the share of the pairs that fight (`look.duels`: 0 none) */
  share = 0.35;
  /** the share of the armed machines' other neighbours they trade shots with (`look.crossfire`: 0 none) */
  cross = 0;
  /** where the flashes go (the view's impact effects), and the sounds */
  flash: Flash | null = null;
  /** the shards a hit throws, and the ring of dust under it (the view's impact effects) */
  shards: Shards | null = null;
  ring: GroundRing | null = null;
  /**
   * how pronounced the fights are (look.fights: 0 as before 2026-12-14, 0.5 as `PRONOUNCED` shipped then, 1 the default
   * since they were made big, 2 the most; `PRONOUNCED`, `RECOIL`, `BIG`)
   */
  strength = 0;
  /** `PRONOUNCED`'s strength, 0 to 1 (and on, as it was, up to 4): twice look.fights */
  private get K(): number {
    return this.strength * 2;
  }
  /** `BIG`'s: how far above 0.5 look.fights is, 0 to 3 */
  private get B(): number {
    return Math.max(0, this.strength * 2 - 1);
  }
  /** a shove's and the shader's recoil scale: PRONOUNCED's up to 1, then a little more for the big */
  private get push(): number {
    return Math.min(1, this.K) * (1 + 0.4 * Math.min(1, this.B));
  }
  onSound: ((kind: DuelSound, level: number) => void) | null = null;
  /** every event of the fights a sound could follow (`FightEvent`): silent (null) until the music builder hooks it */
  onEvent: ((e: FightEvent) => void) | null = null;
  /** the riders' speed (m/s), from how far they came since the last frame: so a shot is fired only if it lands in view */
  private speed = 0;
  private lastDist = 0;
  private pairs = new Map<number, Pair>();
  private shots: Shot[] = [];
  private lastSound = -1;
  private byId = new Map<number, Fighter>();
  private order: Fighter[] = [];
  private rows: { f: Fighter; o: Fighter; p: Pair; role: number; ahead: number }[] = [];
  /** the last shove on each fighter (its id), and the fights' flashes alive (when each ends, the motion's clock) */
  private shoves = new Map<number, Shove>();
  private flashEnds: number[] = [];
  private now = 0;
  private tmp = new THREE.Color();
  /** the fights review's switches on (look.fightVar: FIGHT_VARS), and the scars left on machines hit (`scar`) */
  private vars = '';
  private tell = false;
  private scarOn = false;
  private farOn = false;
  private scars = new Map<number, { x: number; y: number; d: number; n: number; next: number }>();

  /** The fights review's switches (look.fightVar, `?fightvar=tell,scar,far`): none by default. */
  setVars(v: string): void {
    if (v === this.vars) return;
    this.vars = v;
    const on = new Set(v.split(',').map((x) => x.trim()));
    this.tell = on.has('tell');
    this.scarOn = on.has('scar');
    this.farOn = on.has('far');
    if (!this.scarOn) this.scars.clear();
  }

  /** The pairs fighting now, as [id, id] (for tests and the debug line). */
  get fighting(): [number, number][] {
    const out: [number, number][] = [];
    for (const [id, p] of this.pairs) if (id === p.a) out.push([p.a, p.b]);
    return out;
  }

  /** Forget every pair (a new run). */
  clear(): void {
    this.pairs.clear();
    this.shots.length = 0;
    this.shoves.clear();
    this.flashEnds.length = 0;
    this.scars.clear();
    this.table.n.value = 0;
  }

  /**
   * Pair the fighters, fill the table and make this frame's effects. `t` is the motion's clock (uMoveTime), `dist` how
   * far the riders have come (road distance = dist - z).
   */
  update(fighters: readonly Fighter[], t: number, dt: number, dist: number): void {
    this.table.kick.value = this.push;
    this.now = t;
    this.byId.clear();
    for (const f of fighters) this.byId.set(f.id, f);
    // Pairs end when either is gone (smashed, passed, or no longer a live fighter) or the share is turned down.
    for (const [id, p] of this.pairs) {
      const off = p.cross ? pairHash(p.a, p.b, 7) >= this.cross : (!p.forced && pairHash(p.a, p.b) >= this.share) || this.share <= 0;
      if (!this.byId.has(p.a) || !this.byId.has(p.b) || off) this.pairs.delete(id);
    }
    for (const id of this.shoves.keys()) if (!this.byId.has(id)) this.shoves.delete(id);
    // New pairs: nearest first, each with its nearest free neighbour that can fight it and whose pair is picked.
    this.order.length = 0;
    for (const f of fighters) if (!this.pairs.has(f.id)) this.order.push(f);
    this.order.sort((a, b) => b.z - a.z || a.id - b.id);
    // Staged pairs first: a fighter given a partner fights it, if both are here (and the share is not 0).
    if (this.share > 0) for (const f of this.order) {
      if (this.pairs.has(f.id) || f.partner === undefined) continue;
      const g = this.byId.get(f.partner);
      if (!g || this.pairs.has(g.id) || !canDuel(f, g)) continue;
      this.pair(f.id, g.id, true);
    }
    for (const f of this.order) {
      // (Scenery fights only the partner it is given.)
      if (f.beside) continue;
      if (this.pairs.has(f.id)) continue;
      let best: Fighter | null = null;
      let bestD = Infinity;
      if (f.target) continue;
      for (const g of this.order) {
        if (g === f || g.beside || g.target || this.pairs.has(g.id) || pairHash(f.id, g.id) >= this.share || !canDuel(f, g)) continue;
        const d = Math.hypot(g.x - f.x, g.z - f.z);
        if (d < bestD || (d === bestD && best && g.id < best.id)) {
          best = g;
          bestD = d;
        }
      }
      if (!best) continue;
      this.pair(f.id, best.id, false);
    }
    // Crossfire: an armed machine still free, with the nearest free machine it can shoot at, a share of the time.
    // (made only within sight, `CROSS_SEEN` ahead, so its first shot, soon after, is seen)
    if (this.cross > 0) for (const f of this.order) {
      if (this.pairs.has(f.id) || !f.fight.gun || f.target) continue;
      let best: Fighter | null = null;
      let bestD = Infinity;
      for (const g of this.order) {
        if (g === f || this.pairs.has(g.id) || -Math.max(f.z, g.z) > CROSS_SEEN || pairHash(f.id, g.id, 7) >= this.cross || !canCross(f, g)) continue;
        const d = Math.hypot(g.x - f.x, g.z - f.z);
        if (d < bestD || (d === bestD && best && g.id < best.id)) {
          best = g;
          bestD = d;
        }
      }
      if (best) this.pair(f.id, best.id, false, true, best.fight.gun && canCross(best, f) ? undefined : best.id, t, f.id);
    }
    // Their rows: the nearest pairs first, as many as the table holds.
    this.rows.length = 0;
    for (const [id, p] of this.pairs) {
      if (id !== p.a) continue;
      const fa = this.byId.get(p.a)!;
      const fb = this.byId.get(p.b)!;
      const ahead = -Math.max(fa.z, fb.z);
      if (!p.already && ahead <= p.at) {
        // (a gun duel's first shot soon after it starts: Duels.rephase)
        if (p.e === 0 && !p.cross && (fa.fight.gun || fb.fight.gun)) this.rephase(p, t, fa.fight.gun ? 0 : 1);
        p.e = Math.min(1, p.e + dt / 0.7);
      }
      this.rows.push({ f: fa, o: fb, p, role: 0, ahead }, { f: fb, o: fa, p, role: 1, ahead });
    }
    this.rows.sort((r, s) => r.ahead - s.ahead || r.p.a - s.p.a || r.role - s.role);
    const n = Math.min(this.rows.length, DUEL_SLOTS);
    const A = this.table.a.value;
    const B = this.table.b.value;
    for (let i = 0; i < n; i++) {
      const { f, o, p, role } = this.rows[i];
      const yaw = yawToward(f, fighterPoint(o, o.fight.chest));
      const far = f.fight.kind === 'mech' && !f.fight.gun && Math.hypot(o.x - f.x, o.z - f.z) > MELEE;
      A.set([f.x, f.y, f.z, yaw], i * 4);
      // (the quiet one of a crossfire pair only half turns to it, and never fires: effects)
      B.set([p.off, p.per, role + (far ? 2 : 0), sstep(p.e) * (p.quiet === f.id ? 0.4 : 1)], i * 4);
    }
    this.table.n.value = n;
    this.effects(t, dt, dist, n);
  }

  /** Pair two fighters: their beat and whether they are already fighting, from their ids. */
  private pair(x: number, y: number, forced: boolean, cross = false, quiet?: number, t = 0, first?: number): void {
    const [a, b] = x < y ? [x, y] : [y, x];
    // (crossfire: already trading shots when made, within sight, on its long beat)
    const already = cross || pairHash(a, b, 1) < 0.45;
    const per = cross ? CROSS_PER + CROSS_MORE * pairHash(a, b, 3) : 2.6 + pairHash(a, b, 3);
    // (a gun duel starts within the flashes' reach, 170 to 220 m ahead, so at speed it fires before it is passed: Ed,
    // 2026-12-15, "I also haven't seen any involving combatants that are beside the road"; hand to hand 110 to 210 m)
    const guns = this.byId.get(a)?.fight.gun || this.byId.get(b)?.fight.gun;
    const at = cross ? 140 + 90 * pairHash(a, b, 4) : guns ? GUN_START + GUN_START_MORE * pairHash(a, b, 4) : 110 + 100 * pairHash(a, b, 4);
    // (crossfire: the shooter's first shot 0.3 to 0.7 s after the pair is made, its gun swinging round meanwhile: at
    // speed a pair is in range only a few seconds, less than its long beat)
    let off = pairHash(a, b, 2) * 10;
    if (cross) {
      const half = first === b ? 0.5 : 0;
      // (0.3 to 0.7 s, from 0.6 to 1.6 until 2026-12-15: at a million a pair is made only about 140 m ahead and is on
      // screen under a second and a half, and most were passed before their first shot)
      off = (((half + DUEL_FIRE / 2) * per - CROSS_FIRST - 0.4 * pairHash(a, b, 5) - t) % per + per) % per;
    }
    const p: Pair = { a, b, off, per, already, at, e: already ? 1 : 0, forced, cross, quiet };
    this.pairs.set(a, p);
    this.pairs.set(b, p);
  }

  /**
   * A gun duel just starting (its fighters still idle, so nothing jumps): its beat moved on so that the first to fire
   * (`role`, its gunner) fires `GUN_FIRST` to `GUN_FIRST` + 0.45 s from now. Before (2026-12-15) its beat ran from its
   * ids alone, and at speed a pair beside the road was often passed before its first shot: the census at 113 saw
   * about one such pair a minute and no flash from any of them.
   */
  private rephase(p: Pair, t: number, role: number): void {
    const delay = GUN_FIRST + 0.45 * pairHash(p.a, p.b, 6);
    const at = (role * 0.5 + DUEL_FIRE / 2) * p.per - delay;
    p.off = (((at - t) % p.per) + p.per) % p.per;
  }

  /** This frame's flashes, streaks, events and sounds, from where each fighter is in its beat now and a frame ago. */
  private effects(t: number, dt: number, dist: number, n: number): void {
    this.fx.begin();
    if (dt > 0) this.speed = Math.max(0, (dist - this.lastDist) / dt);
    this.lastDist = dist;
    if (dt > 0) for (let i = 0; i < n; i++) {
      const { f, o, p, role, ahead } = this.rows[i];
      const eng = sstep(p.e);
      // (the guns heard turning onto each other, once a pair begins: its gunners')
      if (!p.aimed && eng > 0.05 && ahead <= SEEN && role === 0) {
        p.aimed = true;
        for (const g of [f, o]) if (g.fight.gun && p.quiet !== g.id) this.event('aim', g, fighterPoint(g, g.fight.pivot), dist);
      }
      if (eng < 0.6 || ahead > SEEN || ahead < 4 || p.quiet === f.id) continue;
      const d: Duel = { yaw: 0, off: p.off, per: p.per, role, eng };
      const now = duelBeat(t, d).atk;
      const was = duelBeat(t - dt, d).atk;
      if (now < 0 || was < 0 || was > now) continue;
      const yaw = this.table.a.value[i * 4 + 3];
      const ground = (f.y + o.y) / 2;
      const target = fighterPoint(o, o.fight.chest);
      const far = this.table.b.value[i * 4 + 2] >= 2;
      // (the fights review's `tell`: the gunner's aim line and a glint at its muzzle just before it fires)
      if (this.tell && f.fight.gun && now < DUEL_FIRE && now >= DUEL_FIRE - FIGHT_VARS.tell.lead / (p.per / 2)) this.aimTell(f, target, ground, yaw, now, was, p, dist);
      if (f.fight.gun && was < DUEL_FIRE && now >= DUEL_FIRE) {
        const turn = f.fight.kind === 'tank' ? Math.min(DUEL_TANK_REACH, Math.max(-DUEL_TANK_REACH, yaw)) : yaw + duelTwist(now);
        this.fire(f, o, p, fighterPoint(f, f.fight.muzzle, turn), target, ground, t, dist);
        if (ahead < HEARD) this.sound('shot', ahead);
      }
      if (!f.fight.gun && was < DUEL_HIT && now >= DUEL_HIT && !far) {
        // A blow: where a fist meets the opponent, a little toward the striker.
        const hit = [target[0] + (f.x - o.x) * 0.25, target[1], target[2] + (f.z - o.z) * 0.25];
        let y = hit[1] - o.y;
        let x = hit[0];
        if (o.fight.kind === 'tank') x = o.x + Math.max(-0.6, Math.min(0.6, x - o.x));
        else y = Math.max(y, TRACER_FLOOR + 0.2);
        this.flash?.(x, y, dist - hit[2], SPARKS, 2.8, 0.25);
        const blocked = pairHash(p.a, p.b, Math.floor((t + p.off) / p.per)) < 0.5;
        // (made big: a heavy metal crash, Duels.crash)
        if (this.B > 0) this.crash(f, o, x, y, dist - hit[2], blocked);
        this.event(blocked ? 'block' : 'blow', f, [x, o.y + y, hit[2]], dist, { impact: blocked ? WEAPONS.blockImpact : WEAPONS.blowImpact });
        if (ahead < HEARD) this.sound(blocked ? 'clang' : 'thud', ahead);
      }
    }
    // The shots: each fired at its time (a flash at the muzzle), drawn while it shows (a shell's brief streak, a laser's
    // beam, a bolt, a rocket and its trail), landing at its time (a flash, sparks and smoke on the target, which jolts).
    for (let i = this.shots.length - 1; i >= 0; i--) {
      const s = this.shots[i];
      if (t < s.t0) continue;
      if (!s.fired) {
        s.fired = true;
        const [mx, my, md] = s.from;
        const low = my - s.ground < 2.5 && s.machine === 'tank';
        const k = Math.min(1, this.K);
        const B = this.B;
        const b = Math.min(1, B);
        // (the lesser effects of a burst's or salvo's shots, all but its last, are left out when pronounced: a cap)
        const lead = s.index === s.count - 1;
        // (a tank's flash and smoke over its own lane: its muzzle is always over it, below 2.5 m)
        if (s.kind === 'rocket') {
          this.glow(mx, my - s.ground, md, SMOKE, FLASH.smoke * 0.7 * (1 + PRONOUNCED.smoke * k), 0.7 + PRONOUNCED.smokeLife * k, 1, k > 0 ? SMOKY : undefined);
          // (its backblast: dust thrown up behind the launcher, on the ground)
          if (k > 0 && lead) this.backblast(s, k);
        } else {
          const size = (s.machine === 'tank' ? FLASH.tank : FLASH.mech) * (1 + PRONOUNCED.flash * k + BIG.flash * B);
          // (its brightest part, the white-hot core's, lasts life / 2.2: 0.1 s pronounced, BIG.bright made big)
          const life = 0.2 + (BIG.bright - PRONOUNCED.bright) * 2.2 * b;
          this.glow(mx, my - s.ground, md - PRONOUNCED.toward * k, s.kind === 'shell' ? MUZZLE : LASER_FLASH, size, life, 0, k > 0 ? { core: Math.min(3, 1.1 + PRONOUNCED.core * k + 0.6 * b) } : undefined);
          // (a pool of its light on the ground under it, brief: no real light)
          if (k > 0 && (lead || s.kind === 'shell')) this.glow(mx, 0.2, md, POOL, size * PRONOUNCED.pool, (PRONOUNCED.bright + (BIG.bright - PRONOUNCED.bright) * b) * 1.6, 1, { core: 0, tall: PRONOUNCED.poolTall });
          const smoke = FLASH.smoke * (low ? 0.6 : 1) * (1 + PRONOUNCED.smoke * k);
          if (s.kind === 'shell') this.glow(mx, my - s.ground, md, SMOKE, smoke, 0.9 + PRONOUNCED.smokeLife * k, 1, k > 0 ? SMOKY : undefined);
        }
        if (k > 0) this.shove(s.by, s.at, RECOIL.fire[s.kind], this.push, false, s.machine === 'mech' && s.index === 0);
        this.emit(s.kind, s, s.from, dist);
      }
      // What shows of it now, only where it is 3 m or more over the road.
      if (s.kind === 'rocket') {
        if (t <= s.t1) {
          const k = (t - s.t0) / (s.t1 - s.t0);
          this.clipped(this.along(s, Math.max(0, k - 0.3), dist), this.along(s, k, dist), s.ground, FLASH.trail, EXHAUST);
        }
      } else if (s.t1 > s.t0) {
        // A shell or bolt in flight (pronounced): a streak racing from the muzzle to the target in a few frames.
        if (t <= s.t1) {
          const k = (t - s.t0) / (s.t1 - s.t0);
          this.clipped(this.along(s, Math.max(0, k - 0.45), dist), this.along(s, k, dist), s.ground, (s.kind === 'shell' ? FLASH.tracer : FLASH.bolt) * 1.3, s.kind === 'shell' ? TRACER : LASER);
        }
      } else if (s.hold > 0) {
        // A laser held (made big): a thick, flickering beam for its whole hold, a searing white core in it, a faint
        // wider sheath shimmering about it like heat; the hit glowing and spraying sparks all the while (laserHold).
        if (t <= s.t0 + s.hold) this.heldBeam(s, t, dist);
      } else {
        const show = s.kind === 'laser' ? SHOT.beam : s.kind === 'bolt' ? SHOT.bolt : SHOT.streak;
        const left = 1 - (t - s.t0) / show;
        if (left > 0) this.clipped(this.along(s, 0, dist), this.along(s, 1, dist), s.ground, (s.kind === 'shell' ? FLASH.tracer : s.kind === 'laser' ? FLASH.beam : FLASH.bolt) * (0.4 + 0.6 * left), s.kind === 'shell' ? TRACER : LASER);
      }
      if (!s.landed && t >= s.t1) {
        s.landed = true;
        const [hx, hy, hd] = s.hit;
        const k = Math.min(1, this.K);
        const B = this.B;
        const b = Math.min(1, B);
        const heavy = IMPACT[s.kind];
        const lead = s.index === s.count - 1;
        const big = 1 + PRONOUNCED.hitSize * k * heavy + 0.5 * B * heavy;
        // White, then orange, then smoke (pronounced: the white first, brief and past the bloom's threshold; made big,
        // lasting BIG.bright at its brightest).
        // A shell's or rocket's hit made big: a fireball over a good part of the target (its own white-hot middle in
        // place of the white flash), a shockwave, the aftermath.
        let blast = 0;
        if (B > 0 && heavy >= 0.8) blast = this.explode(s, hx, hy, hd, B, lead);
        else if (k > 0) this.glow(hx, hy, hd, WHITE_HOT, FLASH.hit * PRONOUNCED.white * big, PRONOUNCED.whiteLife + 0.05 + (BIG.bright - PRONOUNCED.bright) * 2.2 * b, 0, { core: Math.min(3, 1.1 + PRONOUNCED.core * k + 0.6 * b) });
        // (pronounced: the orange and the sparks' glow kept below white, so the white flash turns orange as it fades)
        this.glow(hx, hy, hd, k > 0 ? HIT_ORANGE : HIT, FLASH.hit * big, 0.3 + 0.1 * k, 0, k > 0 ? { core: 0.35 } : undefined);
        if (k > 0) this.glow(hx, hy, hd, HOT_GLOW, FLASH.sparks * 0.8, 0.35, 1, { core: 0.3 });
        else this.glow(hx, hy, hd, SPARKS, FLASH.sparks, 0.35, 1);
        this.glow(hx, hy, hd, SMOKE, FLASH.hitSmoke * (1 + PRONOUNCED.smoke * k), 0.7 + PRONOUNCED.smokeLife * k * 1.3, 1, k > 0 ? SMOKY : undefined);
        if (k > 0) {
          // Sparks and a few chunks of armour thrown off (the impact effects' own shards), an ember where it struck
          // (the scorch: the only red, a dying glow) and a ring of dust on the ground under it.
          const o = this.byId.get(s.at);
          const spread = PRONOUNCED.spread;
          this.shards?.(hx, hy, hd, HOT_SPARKS, Math.round(PRONOUNCED.sparks * k * (0.5 + heavy / 2) * (1 + b)), 0.32, true, spread);
          if (lead && heavy >= 0.5) this.shards?.(hx, hy, hd, CHUNK, Math.round(PRONOUNCED.chunks * k), 0.6, false, spread);
          if (lead) this.glow(hx, hy, hd, EMBER, 1.6 * big, PRONOUNCED.ember, 2, { core: 0 });
          if (o && lead && heavy >= 0.5) this.groundRing(o.x, hd, DUST, PRONOUNCED.ring * (0.6 + 0.4 * heavy) * Math.min(1.5, this.K), 0.6);
          this.shove(s.at, s.by, RECOIL.hit[s.kind], this.push, heavy >= 0.8);
        }
        if (this.scarOn) {
          const sc = this.scars.get(s.at);
          if (sc) Object.assign(sc, { x: hx, y: hy, d: hd, n: sc.n + (lead ? 1 : 0) });
          else this.scars.set(s.at, { x: hx, y: hy, d: hd, n: 1, next: t + 0.6 });
        }
        this.emit(`${s.kind}Hit` as FightEvent['type'], s, [hx, hy, hd], dist, true, blast);
        this.emit('jolt', s, [hx, hy, hd], dist, true, blast);
      }
      if (s.landed && t > s.t1 + Math.max(SHOT.beam, s.hold)) this.shots.splice(i, 1);
    }
    if (this.scarOn) this.scarsNow(t, dist);
    this.fx.end();
  }

  /**
   * The fights review's `tell` (`?fightvar=tell`): for `FIGHT_VARS.tell.lead` s before a gunner fires, a thin line from
   * its muzzle to its target (warm for a tank, cyan for a mech), brightening, and a glint at the muzzle as it starts, so
   * the eye finds who is about to shoot whom before the flash. The line only 3 m or more over the road, as every streak.
   */
  private aimTell(f: Fighter, target: [number, number, number], ground: number, yaw: number, now: number, was: number, p: Pair, dist: number): void {
    const w = FIGHT_VARS.tell.lead / (p.per / 2);
    const turn = f.fight.kind === 'tank' ? Math.min(DUEL_TANK_REACH, Math.max(-DUEL_TANK_REACH, yaw)) : yaw + duelTwist(now);
    const m = fighterPoint(f, f.fight.muzzle, turn);
    const k = Math.max(0, Math.min(1, (now - (DUEL_FIRE - w)) / w));
    this.clipped(m, target, ground, FIGHT_VARS.tell.width * (0.35 + 0.65 * k), f.fight.kind === 'tank' ? AIM_WARM : AIM_COOL);
    if (was < DUEL_FIRE - w) this.glow(m[0], m[1] - ground, dist - m[2], GLINT, FIGHT_VARS.tell.glint * (f.fight.kind === 'tank' ? 0.8 : 1), FIGHT_VARS.tell.lead, 0, { core: 1.6, grow: FIGHT_VARS.tell.lead });
  }

  /**
   * The fights review's `scar` (`?fightvar=scar`): each machine hit keeps, while it stands in view, a column of smoke and
   * a dim burning glow where it was last struck, renewed every `FIGHT_VARS.scar.every` s, bigger with each hit (up to
   * `most`): what just happened still reads after the flash, and a long fight leaves its marks.
   */
  private scarsNow(t: number, dist: number): void {
    const V = FIGHT_VARS.scar;
    for (const [id, sc] of this.scars) {
      if (!this.byId.has(id) || sc.d - dist < 4) {
        this.scars.delete(id);
        continue;
      }
      if (t < sc.next) continue;
      sc.next = t + V.every;
      const n = Math.min(V.most, sc.n);
      const y = Math.max(sc.y, TRACER_FLOOR) + 1;
      this.glow(sc.x, y, sc.d, SMOKE, V.smoke * (1 + V.grow * (n - 1) / 2), V.life, 1, { core: 0, tall: 2.2 });
      // (a flickering fire where it was struck: orange, dim, kept below white; red only in the dying embers)
      this.glow(sc.x, Math.max(sc.y, TRACER_FLOOR), sc.d, FIRE_DARK, V.glow * (1 + 0.3 * (n - 1)) * (0.85 + 0.3 * pairHash(id, Math.floor(t / V.every), 21)), V.every * 2, 2, { core: 0.25 });
    }
  }

  /** The fights review's `far` (`?fightvar=far`): how much bigger a fight's effect `ahead` m away is drawn (1 near). */
  private farGrow(ahead: number): number {
    if (!this.farOn) return 1;
    const V = FIGHT_VARS.far;
    return 1 + V.more * Math.min(1, Math.max(0, (ahead - V.from) / (V.to - V.from)));
  }

  /**
   * A gunner's turn: a single shell or laser, a burst of shells or bolts, or a salvo of rockets (which, from the pair and
   * the beat), each landing on the target; none if the last would land with either machine out of sight or behind you.
   * A tank fires shells (a burst three times in ten); a mech with rocket launchers a salvo six times in ten, else a laser;
   * any other gunner mech a laser half the time, else a burst of bolts.
   */
  private fire(f: Fighter, o: Fighter, p: Pair, m: [number, number, number], target: [number, number, number], ground: number, t: number, dist: number): void {
    const cycle = Math.floor((t + p.off) / p.per);
    const pick = pairHash(p.a + cycle, p.b, 11 + (f.id === p.a ? 0 : 1));
    const count = (k: number, lo: number, hi: number) => lo + Math.floor(pairHash(p.a, p.b + cycle, k) * (hi - lo + 1));
    let kind: ShotKind;
    let shots = 1;
    if (f.fight.kind === 'tank') {
      kind = 'shell';
      if (pick < 0.3) shots = count(12, 3, 5);
    } else if (f.fight.rockets && pick < 0.6) {
      kind = 'rocket';
      shots = count(13, 3, 4);
    } else if (pick < 0.5 || f.fight.rockets) kind = 'laser';
    else {
      kind = 'bolt';
      shots = count(14, 3, 6);
      // (made big: a salvo of bolts three times as long, Ed, 2026-12-15: "bolts are good (though I think the salvos
      // should be three times longer)": three times as many, a fifth of a second apart as before, so three times the
      // time; at ?fights=0.5 and below as it was)
      shots = Math.round(shots * (1 + (WEAPONS.salvo - 1) * Math.min(1, this.B)));
      // (but over before the shooter's next turn: a beat is 3 to 4 s, and a salvo running into the next overlapped it)
      shots = Math.min(shots, Math.max(count(14, 3, 6), Math.floor((p.per - 0.3) / SHOT.burstGap) + 1));
    }
    const gap = kind === 'rocket' ? SHOT.salvoGap : SHOT.burstGap;
    // (how long it flies: a rocket faster, a shell or bolt a few frames, when pronounced; a laser at once)
    const k = Math.min(1, this.K);
    const flight = kind === 'rocket' ? SHOT.rocket - (SHOT.rocket - PRONOUNCED.rocket) * k : kind === 'laser' ? 0 : PRONOUNCED.fly * k;
    const tail = flight + (kind === 'laser' ? WEAPONS.laserHold * Math.min(1, this.B) : 0);
    // (both still in sight, and ahead of you, when its last shot lands; a long salvo of bolts that would not be is cut
    // to the bolts that are, never below the salvo it was before it was made long)
    const room = Math.min(-f.z, -o.z) - IN_VIEW;
    if (kind === 'bolt' && shots > 6 && room - this.speed * ((shots - 1) * gap + tail) < 0) {
      const fit = this.speed > 0 ? Math.floor((room / this.speed - tail) / gap) + 1 : shots;
      shots = Math.max(Math.min(shots, fit), count(14, 3, 6));
    }
    const last = (shots - 1) * gap + tail;
    if (room - this.speed * last < 0) return;
    // Where it shows on the target: within a tank's own lane, high on a mech.
    let hx = target[0];
    let hy = target[1] - o.y;
    if (o.fight.kind === 'tank') hx = o.x + Math.max(-0.6, Math.min(0.6, hx - o.x));
    else hy = Math.max(hy, TRACER_FLOOR + 0.2);
    const size = fighterPoint(f, f.fight.chest)[1] - f.y;
    const lob = kind === 'rocket' ? Math.max(3.5, 0.15 * Math.hypot(target[0] - m[0], target[2] - m[2])) : 0;
    if (shots > 1) this.event('burst', f, m, dist, { count: shots });
    for (let k = 0; k < shots; k++) {
      const t0 = t + k * gap;
      // (a burst's shots strike a little apart on the target)
      const dx = shots > 1 && o.fight.kind !== 'tank' ? (pairHash(p.a, p.b + k, 15 + cycle) - 0.5) * 1.2 : 0;
      this.shots.push({
        kind, by: f.id, at: o.id, tsize: fighterPoint(o, o.fight.chest)[1] - o.y, hold: kind === 'laser' ? WEAPONS.laserHold * Math.min(1, this.B) : 0, from: [m[0], m[1], dist - m[2]], to: [target[0] + dx, target[1], dist - target[2]], hit: [hx + dx, hy, dist - target[2]], ground, t0,
        t1: t0 + flight, lob, fired: false, landed: false, machine: f.fight.kind, target: o.fight.kind, size, index: k, count: shots,
      });
    }
  }

  /** The part of a streak from a to b (world) that is 3 m or more over the road (`ground`): the rest is never drawn. */
  private clipped(a: [number, number, number], b: [number, number, number], ground: number, width: number, color: THREE.Color): void {
    const ha = a[1] - ground - TRACER_FLOOR;
    const hb = b[1] - ground - TRACER_FLOOR;
    if (ha < 0 && hb < 0) return;
    if (ha < 0 || hb < 0) {
      const k = ha / (ha - hb);
      const c: [number, number, number] = [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
      if (ha < 0) a = c;
      else b = c;
    }
    this.fx.streak(a, b, width * this.offRoad((a[0] + b[0]) / 2) * this.farGrow(-(a[2] + b[2]) / 2), color);
  }

  /**
   * How much bigger a fight's effects are off the road (made big, B above 0): from the road's three lanes either side
   * (`REACH_ACROSS`) out to `BESIDE_GROW.reach` m beyond, up to `BESIDE_GROW.more` bigger (times B, at most 1), so a
   * fight beside the road reads at speed (Ed, 2026-12-15: "I also haven't seen any involving combatants that are beside
   * the road"). 1 on the road.
   */
  private offRoad(x: number): number {
    const B = Math.min(1, this.B);
    if (B <= 0) return 1;
    return 1 + BESIDE_GROW.more * B * Math.min(1, Math.max(0, (Math.abs(x) - REACH_ACROSS) / BESIDE_GROW.reach));
  }

  /** A fight event from a fighter (where, in the world), for `onEvent`. */
  private event(type: FightEvent['type'], g: Fighter, at: readonly number[], dist: number, more: { index?: number; count?: number; impact?: number } = {}): void {
    if (!this.onEvent) return;
    this.onEvent({ type, machine: g.fight.kind, size: fighterPoint(g, g.fight.chest)[1] - g.y, x: at[0], y: at[1] - g.y, d: dist - at[2], ahead: -at[2], thumpIn: thumpIn(-at[2], at[0]), ...more });
  }

  /** A shot's event (where, in road coordinates), for `onEvent`: what fired it, or for a hit or jolt what it hit. */
  private emit(type: FightEvent['type'], s: Shot, at: readonly number[], dist: number, onTarget = false, blast = 0): void {
    if (!this.onEvent) return;
    const y = onTarget ? at[1] : at[1] - s.ground;
    const ahead = at[2] - dist;
    this.onEvent({
      type, machine: onTarget ? s.target : s.machine, size: s.size, x: at[0], y, d: at[2], ahead, index: s.index, count: s.count, impact: IMPACT[s.kind],
      ...(blast > 0 ? { blast } : {}), ...(s.hold > 0 ? { duration: s.hold } : {}), thumpIn: thumpIn(ahead, at[0]),
    });
  }

  /**
   * One of the fights' flashes (`flash`), dimmed when it is over the road near the riders (`PRONOUNCED.near`), and
   * counted against the cap (`FIGHT_FLASHES`): `rank` 1 (smoke, a pool) and 2 (an ember) left out first, as it nears,
   * `rank` 0 (a flash itself) only at the cap. Before 2026-12-14 (strength 0) exactly the flash asked for.
   */
  private glow(x: number, y: number, d: number, color: THREE.Color, size: number, life: number, rank: number, opts?: { core?: number; tall?: number; grow?: number }): void {
    if (!this.flash) return;
    const k = this.strength;
    if (k <= 0) {
      this.flash(x, y, d, color, size, life, opts);
      return;
    }
    const ends = this.flashEnds;
    for (let i = ends.length - 1; i >= 0; i--) if (ends[i] <= this.now) ends.splice(i, 1);
    // (the lesser ones left out first, at 36 and 30; beyond 44 none at all: a long salvo of bolts at ?fights=2 made more)
    if (ends.length >= FIGHT_FLASHES - (rank === 2 ? 14 : rank === 1 ? 8 : 0)) return;
    ends.push(this.now + life);
    const dim = this.fade(x, d);
    size *= this.offRoad(x) * this.farGrow(d - this.lastDist);
    // (made big, a long-lived flash swells as fast as a short one did: within BIG.grow s, or its life if shorter)
    if (this.B > 0 && opts?.grow === undefined && life > BIG.grow) opts = { ...opts, grow: BIG.grow };
    if (dim >= 1) this.flash(x, y, d, color, size, life, opts);
    else this.flash(x, y, d, this.tmp.copy(color).multiplyScalar(dim), size, life, opts && opts.core !== undefined ? { ...opts, core: opts.core * dim } : { ...opts, core: 1.1 * dim });
  }

  /**
   * A shell's or rocket's hit made big (`BIG`, at B above 0): a fireball over a good part of the target (white-hot at
   * its middle, swelling orange, a darker one rising after it), a shockwave on the ground and in the air, chunks of
   * armour tumbling and lingering, embers drifting down, a column of smoke and the wreck's burning glow for two or three
   * seconds. Fire in white, yellow and orange; red only in the dying embers and glow (the hazard is red). Its size
   * across (m), for the event.
   */
  /**
   * A shell's hit made big anywhere, at (x across, y up, d along the road), on a target whose chest is `size` m up: the
   * fights' own explosion (`explode`), at least as big as made big at 1 whatever look.fights is. For a felled mech's
   * fall (obstacles.ts `stepFalls`, `sceneFalls`; Ed, 2026-12-15, question 659), with a ring on the ground at `ground`
   * across. Returns the fireball's size (m).
   */
  blast(x: number, y: number, d: number, size: number, ground = x): number {
    const s = { kind: 'shell', tsize: size, at: NaN } as unknown as Shot;
    const F = this.explode(s, x, y, d, Math.max(1, this.B), true);
    this.groundRing(ground, d, SHOCK, BIG.shock, BIG.shockLife);
    return F;
  }

  private explode(s: Shot, hx: number, hy: number, hd: number, B: number, lead: boolean): number {
    const b = Math.min(1, B);
    const grow = 1 + 0.35 * (B - 1);
    // (a burst's or salvo's lesser shots, all but its last, a smaller fireball)
    const F = Math.max(FLASH.hit, BIG.fireball * s.tsize) * (0.6 + 0.4 * IMPACT[s.kind]) * grow * (lead ? 1 : 0.6);
    this.glow(hx, hy, hd, FIRE_CORE, F * 0.4, BIG.bright * 2.2, 0, { core: 2.6 });
    this.glow(hx, hy, hd, FIREBALL, F, BIG.fireLife * (0.7 + 0.3 * b) + 0.25, 0, { core: 0.4, grow: 0.25 });
    if (lead) this.glow(hx, hy + F * 0.15, hd, FIRE_DARK, F * 1.25, 0.9 + 0.3 * b, 1, { core: 0, tall: 1.3, grow: 0.5 });
    // the shockwave: a ring racing out on the ground under the target, and a flattened glow in the air
    const o = this.byId.get(s.at);
    if (o && lead) this.groundRing(o.x, hd, SHOCK, BIG.shock * grow * (0.7 + 0.3 * b), BIG.shockLife);
    this.glow(hx, hy, hd, SHOCK_AIR, F * 2, 0.28, 1, { core: 0, tall: 0.12 });
    if (lead) {
      // chunks tumbling and lingering, embers drifting down; the smoke column and the burning glow after
      this.shards?.(hx, hy, hd, CHUNK, Math.round(BIG.chunks * b), 0.75, false, 7, BIG.linger);
      this.shards?.(hx, hy, hd, EMBERS, Math.round(BIG.embers * b), 0.18, true, 3, BIG.emberLife / 0.95);
      this.glow(hx, hy + s.tsize * 0.25, hd, SMOKE_COLUMN, F * 0.9, BIG.column * (0.6 + 0.4 * b), 1, { core: 0, tall: 2.2, grow: 0.8 });
      this.glow(hx, hy, hd, BURN, F * 0.5, BIG.burn * (0.6 + 0.4 * b), 2, { core: 0 });
    }
    return F;
  }

  /**
   * How much a fight's light at (x across, d along the road) is dimmed near the riders (1 not at all): over the road,
   * within `PRONOUNCED.near` ahead down to `PRONOUNCED.dim` at the riders (loosened when made big: BIG.near, BIG.dim);
   * and, made big, within BIG.close m ahead anywhere, down by up to BIG.closeDim more, so a blast just ahead never whites
   * out the road.
   */
  private fade(x: number, d: number): number {
    const ahead = d - this.lastDist;
    const b = Math.min(1, this.B);
    const reach = PRONOUNCED.near + (BIG.near - PRONOUNCED.near) * b;
    const floor = PRONOUNCED.dim + (BIG.dim - PRONOUNCED.dim) * b;
    const near = Math.abs(x) < REACH_ACROSS ? Math.max(0, 1 - ahead / reach) : 0;
    let dim = 1 - (1 - floor) * near * Math.min(1, this.K);
    if (b > 0 && ahead < BIG.close) dim *= 1 - BIG.closeDim * b * (1 - Math.max(0, ahead) / BIG.close);
    return dim;
  }

  /** A ring on the ground from a fight, dimmed near the riders more than its flashes are (`fade` squared; made big only). */
  private groundRing(x: number, d: number, color: THREE.Color, size: number, life: number): void {
    if (!this.ring) return;
    // (squared: a ring on the road in front of the riders read as a hoop across their lanes)
    const dim = this.B > 0 ? this.fade(x, d) ** 2 : 1;
    this.ring(x, d, dim < 1 ? this.tmp.copy(color).multiplyScalar(dim) : color, size, life);
  }

  /**
   * A laser's beam held (`WEAPONS`): from its muzzle to its hit, drawn only 3 m or more over the road. Its outer beam
   * as thick as `beamWidth` times the laser's, flickering by `flicker` frame to frame; a searing white core a third as
   * thick; a sheath `sheath` times as wide, faint, its ends wandering `shimmer` m (heat shimmer). At the hit, every
   * `sprayEvery` s, sparks spray and a glow burns there (the scorch), the whole hold. The flicker is a hash of the frame,
   * never Math.random.
   */
  private heldBeam(s: Shot, t: number, dist: number): void {
    const frame = Math.floor(t * 60);
    const flick = pairHash(frame, s.by, 21 + s.index);
    const fade = 1 - Math.max(0, (t - s.t0) / s.hold - 0.85) / 0.15;
    const a = this.along(s, 0, dist);
    const b = this.along(s, 1, dist);
    const w = FLASH.beam * WEAPONS.beamWidth * (1 - WEAPONS.flicker / 2 + WEAPONS.flicker * flick) * fade;
    this.clipped(a, b, s.ground, w, BEAM);
    this.clipped(a, b, s.ground, w / 3, BEAM_CORE);
    const j = (k: number) => (pairHash(frame, s.by + k, 23) - 0.5) * 2 * WEAPONS.shimmer;
    this.clipped([a[0] + j(1), a[1] + j(2), a[2]], [b[0] + j(3), b[1] + j(4), b[2]], s.ground, w * WEAPONS.sheath, SHEATH);
    // the hit: sparks spraying, and the scorch glowing (a glow each spray, so it holds as long as the beam)
    const step = Math.floor((t - s.t0) / WEAPONS.sprayEvery);
    if (step !== s.sprayed) {
      s.sprayed = step;
      const [hx, hy, hd] = s.hit;
      this.shards?.(hx, hy, hd, HOT_SPARKS, WEAPONS.spray, 0.22, true, 6);
      this.glow(hx, hy, hd, LASER_SCORCH, FLASH.hit * 1.1, WEAPONS.sprayEvery * 2.4, 1, { core: 0.9, grow: 0.03 });
      // the beam's own glow in its colour: soft cyan glows along it, muzzle to hit, every other spray step (only 4 m or
      // more over the road: the beam's own floor, and a glow's reach)
      if (step % 2 === 0) for (let i = 0; i <= WEAPONS.glows; i++) {
        const k = i / WEAPONS.glows;
        const p = [s.from[0] + (s.to[0] - s.from[0]) * k, s.from[1] + (s.to[1] - s.from[1]) * k, s.from[2] + (s.to[2] - s.from[2]) * k];
        if (p[1] - s.ground < TRACER_FLOOR + 1) continue;
        this.glow(p[0], p[1] - s.ground, p[2], LASER_GLOW, WEAPONS.glowSize, WEAPONS.sprayEvery * 4.4, 1, { core: 0, grow: 0.03 });
      }
    }
  }

  /**
   * A hand-to-hand blow made big: a heavy metal crash. A white flash and a big spray of sparks where it lands, panels
   * of armour flying off, and the one struck rocked hard (a stagger); a blow blocked, half of it and no panels.
   */
  private crash(f: Fighter, o: Fighter, x: number, y: number, d: number, blocked: boolean): void {
    const k = blocked ? 0.5 : 1;
    const b = Math.min(1, this.B);
    this.glow(x, y, d, WHITE_HOT, 7 * k * (0.6 + 0.4 * b), 0.12 + 0.2 * b, 0, { core: 2.6 * k });
    this.glow(x, y, d, HOT_GLOW, 9 * k, 0.5, 1, { core: 0.3 });
    this.shards?.(x, y, d, HOT_SPARKS, Math.round(WEAPONS.blowSparks * k * b), 0.3, true, 7);
    if (!blocked) this.shards?.(x, y, d, CHUNK, Math.round(WEAPONS.panels * b), 1.0, false, 6, 1.8);
    this.shove(o.id, f.id, blocked ? RECOIL.hit.laser : WEAPONS.blowShove, this.push, !blocked);
  }

  /** A rocket's backblast: dust thrown up on the ground behind the launcher, away from its target. */
  private backblast(s: Shot, k: number): void {
    const dx = s.from[0] - s.to[0];
    const dd = s.from[2] - s.to[2];
    const l = Math.hypot(dx, dd) || 1;
    this.glow(s.from[0] + (dx / l) * 3, 0.6, s.from[2] + (dd / l) * 3, DUST, 6 * Math.min(1.5, k), 0.7, 1, { core: 0, tall: 0.5 });
  }

  /**
   * A shove on fighter `id`, away from fighter `from` (`what`: how far it tips, how far it slides, how fast it comes
   * back), scaled by `k`; a stagger rocks it back and forth; `brace` (a mech's first shot): it shifts a foot back and
   * stays braced a while. The stronger of the shove now and what is left of the last wins.
   */
  private shove(id: number, from: number, what: readonly [number, number, number], k: number, stagger: boolean, brace = false): void {
    const f = this.byId.get(id);
    const g = this.byId.get(from);
    if (!f || !g) return;
    let x = f.x - g.x;
    let z = f.z - g.z;
    const l = Math.hypot(x, z) || 1;
    x /= l;
    z /= l;
    const slide = (brace ? Math.max(what[1], RECOIL.brace) : what[1]) * k;
    const last = this.shoves.get(id);
    if (last && shoveLeft(last, this.now) > slide) return;
    this.shoves.set(id, { t: this.now, x, z, tilt: what[0] * k, slide: Math.min(0.6, slide), back: brace ? Math.max(what[2], 0.6) : what[2], stagger });
  }

  /**
   * How fighter `id` is rocked and slid now (null if not at all): out fast (35 ms), back over its `back`; a stagger
   * rocks back and forth as it comes back. Its tilt tips its top toward (x, z), the way it was shoved.
   */
  pose(id: number, out: Pose): Pose | null {
    const s = this.shoves.get(id);
    if (!s) return null;
    const e = shoveEnvelope(s, this.now);
    if (Math.abs(e) < 0.01) return null;
    out.x = s.x;
    out.z = s.z;
    out.tilt = s.tilt * e;
    out.slide = s.slide * Math.abs(e);
    return out;
  }

  /** A point `k` of the way along a shot's path, in the world now. */
  private along(s: Shot, k: number, dist: number): [number, number, number] {
    return [
      s.from[0] + (s.to[0] - s.from[0]) * k,
      s.from[1] + (s.to[1] - s.from[1]) * k + 4 * s.lob * k * (1 - k),
      -(s.from[2] + (s.to[2] - s.from[2]) * k - dist),
    ];
  }

  private sound(kind: DuelSound, ahead: number): void {
    if (!this.onSound) return;
    const now = performance.now();
    if (now - this.lastSound < 180) return;
    this.lastSound = now;
    this.onSound(kind, 0.3 * (1 - ahead / HEARD));
  }
}
