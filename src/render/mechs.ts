/**
 * Heavy mechs (Ed, 2026-12-08: "The obstacles that look like big people ... still look very skinny as if they are
 * trying to fit one lane; their shoulders, arms, etc would be thicker if they were designed free to overhang other
 * lanes. Show me some proper mechs"). Six original designs of heavy humanoid war machine, in the setting: a city in
 * decline, faded paint tinted by the palette, grime, hazard trim, lamps and fires.
 *
 * Each stands on its own lane: its feet one ahead of the other in the lane, and everything below 2.0 model units
 * (2.5 m drawn) kept within the lane's hit-box (|x| ≤ 1.1 about its centre), so nothing drawn seems to block a lane
 * it does not. Above that the body is as broad as a heavy mech would be: shoulders three or four times its hips,
 * pauldrons, forearms thicker than upper arms, big hands and weapons, a backpack, all reaching over the lanes
 * beside it high over the riders' heads.
 *
 * Not any franchise's robot: no horned or finned heads, no face vents, no tricolour heroes, no film's or game's
 * silhouette. Each starts from a job (siege, artillery, dock labour, escort, demolition, missile battery).
 *
 * Built in the model's own frame, as the kit: front toward the far end of the road (-z); `toward` turns it round
 * to face you. `H` is the height it is built to; `s` (H / 12) is one module of it.
 */
import * as THREE from 'three';
import { pick, range, type Rng } from '../sim/rng';
import { C, cylGeo, dim, Kit, L, PLASMA, SPHERE, type Colour, type V3 } from './obstacleModels';
import type { MachineBuilt } from './bigMachines';
import { chevrons, FADED, fire, lamp, LX, OLIVE } from './obstacleKit';
import { MACHINE } from './bigMachines';
import type { MotionKind } from './motion';
import { CAMO_COLOUR_SETS, CAMO_PATTERNS, CAMO_SETS, camoSet, HAZARD_SET, packCamo, type CamoPattern } from './camo';

const PREVIEW_PARAMS = typeof location !== 'undefined' ? new URLSearchParams(location.search) : null;

export type MechDesign = 'bulwark' | 'longbow' | 'stevedore' | 'warden' | 'brute' | 'hailstorm';
export const MECH_DESIGNS: MechDesign[] = ['bulwark', 'longbow', 'stevedore', 'warden', 'brute', 'hailstorm'];
export const MECH_NAMES: Record<MechDesign, string> = {
  bulwark: 'Bulwark siege mech', longbow: 'Longbow artillery mech', stevedore: 'Stevedore dock titan',
  warden: 'Warden escort mech', brute: 'Brute demolition mech', hailstorm: 'Hailstorm missile mech',
};

/** The highest anything outside the lane may reach down to (model units: 2.5 m drawn), and the lane's half width. */
const CLEAR = 2.0;
const LANE = 1.1;

const PAINTS: Record<MechDesign, number[]> = {
  bulwark: [MACHINE.warGrey, FADED.slate, MACHINE.navy],
  longbow: [MACHINE.navy, FADED.bleachedBlue, MACHINE.warGrey],
  stevedore: [MACHINE.mineYellow, MACHINE.safety, FADED.mustard],
  warden: [MACHINE.bone, FADED.offWhite, FADED.teal],
  brute: [OLIVE, FADED.rustBrown, MACHINE.ox],
  hailstorm: [MACHINE.sand, FADED.sage, MACHINE.warGrey],
};

/**
 * The mech factions (Ed, 2026-12-10, question 567: "I like the classes, and the factions"; "factions are mostly just
 * repaints, so maybe we can have a few?"; question 571: "can they be more colourful? bright multicolour camouflage,
 * blue and gold military trimmings, bright neon lights, fat yellow hazard stripes"): liveries, a data table so adding
 * one is cheap. Each is a paint scheme (solid, camouflage or scrap), how much hazard trim and palette tint it carries,
 * its light colour, and its marks: a badge on the chest (seen from the front) and a little kit on the back (from
 * behind). Original: no real-world or franchise insignia.
 *
 * The painted hazard stripes are paint, a fixed yellow and black that the palette never tints and that never glows;
 * the live hazard colour (a threat's glowing edges and pools) stays a light, so the two do not read alike.
 */
export type Faction = 'spire' | 'scrap' | 'garrison' | 'neon' | 'works' | CamoFaction;
/**
 * The camouflage factions (Ed, 2026-12-12: "I think every colour of camouflage should be its own faction"; question 613:
 * all seventeen alike): one for each of the twelve colour sets of camo.ts (CAMO_SETS 0 to 11), in place of the camo
 * legion that wore them all. Each wears its own set in one of the four patterns, by its dice.
 */
export type CamoFaction = 'jungle' | 'sunset' | 'ice' | 'candy' | 'violet' | 'blood' | 'canary' | 'arctic' | 'flamingo' | 'electric' | 'toxic' | 'tiger';
type Scheme = 'solid' | 'scrap' | CamoPattern;
export interface FactionLook {
  name: string;
  /** body paints: a solid scheme picks one; scrap uses them all; a pattern (camo.ts) takes its colours from a colour set */
  paints: number[];
  scheme: Scheme | Scheme[];
  /** a pattern's colour sets (rows of camo.ts CAMO_SETS), one picked by the build's dice */
  sets?: number[];
  /** hazard trim (Kit.trim) and how far the paint follows the palette (Kit.tint): bold liveries take little */
  trim: number;
  tint: number;
  /** its lights: visor and strips */
  light: THREE.Color;
  /** its chest badge: hazard stripes, a gold-rimmed crest, a neon visor bar, or a stencilled number */
  badge: 'hazard' | 'crest' | 'neon' | 'stencil' | 'scrap';
  /** a stencilled badge's colour (its number and a bar under it): the camouflage factions' own */
  mark?: number;
}
const GOLD = 0xd8a838;
const HAZARD_YELLOW = 0xf0c018;
const HAZARD_BLACK = 0x161616;
/** A camouflage faction: its name, its colour set (camo.ts, by name), its lights' colour and its mark colour. */
function camo(name: string, set: string, light: [number, number, number], mark: number): FactionLook {
  const i = camoSet(set);
  return { name, paints: [CAMO_SETS[i].colours[0]], scheme: ['digital', 'fleck', 'splinter', 'woodland'], sets: [i], trim: 0.3, tint: 0.2, light: new THREE.Color(...light), badge: 'stencil', mark };
}
export const FACTIONS: Record<Faction, FactionLook> = {
  /** Spire security: corporate, a white digital pattern over the whole body (question 576), fat hazard stripes on the chest, electric blue neon. */
  spire: { name: 'Spire security', paints: [0xf0f2f4, 0xe6eaee], scheme: 'digital', sets: [camoSet('spire white')], trim: 1, tint: 0, light: new THREE.Color(0.4, 1.0, 3.6), badge: 'hazard' },
  /** Scrap rebuilds: welded from wrecks, every plate a different bright paint. */
  scrap: { name: 'scrap rebuild', paints: [0xc0392b, 0x2e86c1, 0xf1c40f, 0x27ae60, 0xe67e22, 0x8e44ad, 0xbdc3c7], scheme: 'scrap', trim: 0.15, tint: 0.3, light: new THREE.Color(2.6, 1.0, 0.25), badge: 'scrap' },
  /** Garrison guard: a parade army, a parade-blue splinter with flecks of gold over the whole body (question 576), gold trim and a crest. */
  garrison: { name: 'garrison guard', paints: [0x1f3a8a, 0x23408f], scheme: 'splinter', sets: [camoSet('parade blue')], trim: 0.4, tint: 0.15, light: new THREE.Color(2.8, 2.0, 0.6), badge: 'crest' },
  /** Neon crews: a street gang's, a dark digital in black, violet and magenta over the whole body (question 576; its paint only a placeholder the pattern replaces), tagged, strips and visors of bright neon. */
  neon: { name: 'neon crew', paints: [0x6a5a7a], scheme: 'digital', sets: [camoSet('neon night')], trim: 0.2, tint: 0.2, light: new THREE.Color(3.6, 0.4, 3.0), badge: 'neon' },
  /** City works: the municipal fleet, yellow and black hazard stripes over the whole body, a fleet number, amber beacons. */
  works: { name: 'city works', paints: [0xe8c020], scheme: 'hazard', trim: 0.9, tint: 0, light: new THREE.Color(2.8, 1.4, 0.2), badge: 'stencil' },
  // The camouflage factions, one to a colour set (original names; no real unit's): its set in a pattern from its dice,
  // a stencilled number and bar in its mark colour, its lights in its own colour.
  jungle: camo('Canopy Rangers', 'jungle', [0.7, 2.6, 0.5], 0xd0a84a),
  sunset: camo('Dusk Lancers', 'sunset', [2.8, 1.2, 0.3], 0xf0dc9a),
  ice: camo('Glacier Corps', 'ice', [0.6, 1.8, 3.2], 0xe8f0f8),
  candy: camo('Sugar Riot', 'candy', [3.0, 0.6, 1.6], 0x40c0b0),
  violet: camo('Violet Order', 'violet', [1.8, 0.6, 3.2], 0xe050b0),
  blood: camo('Crimson Pact', 'blood', [3.2, 0.3, 0.2], 0xf0d0c0),
  canary: camo('Canary Squadron', 'canary', [2.8, 2.4, 0.4], 0x303010),
  arctic: camo('Arctic Watch', 'arctic', [1.6, 2.2, 3.0], 0x1e242a),
  flamingo: camo('Flamingo Brigade', 'flamingo', [3.2, 1.0, 2.0], 0xffd6ea),
  electric: camo('Voltage Guard', 'electric', [0.4, 2.0, 3.4], 0xf0f4ff),
  toxic: camo('Acid Cohort', 'toxic', [1.4, 3.2, 0.4], 0xd8f888),
  tiger: camo('Tiger Battalion', 'tiger', [3.2, 1.6, 0.2], 0xfff0d0),
};
export const FACTION_IDS = Object.keys(FACTIONS) as Faction[];
/** How many factions there are (17: the five and the twelve camouflage ones), each as likely as the others. */
export const FACTION_COUNT = FACTION_IDS.length;
/** The camouflage faction that wears a colour set (CAMO_SETS 0 to 11). */
export const CAMO_FACTION: CamoFaction[] = ['jungle', 'sunset', 'ice', 'candy', 'violet', 'blood', 'canary', 'arctic', 'flamingo', 'electric', 'toxic', 'tiger'];

/** A small integer hash of a place, for the scrap plates' paints that sit still on the armour. */
const cell = (x: number, y: number, z: number): number => {
  let h = Math.imul(Math.floor(x) * 73856093 ^ Math.floor(y) * 19349663 ^ Math.floor(z) * 83492791, 0x27d4eb2d);
  h ^= h >>> 15;
  return h >>> 0;
};

/**
 * Dress the kit in a livery: a scrap rebuild repaints each plate by where it is (Kit.recolour); a pattern runs over
 * the whole body (Kit.camo, camo.ts), its colour set picked from the build's dice, the hazard stripes always yellow
 * and black. `s` is the mech's scale (H / 12), which the pattern's size follows.
 */
export function livery(k: Kit, look: FactionLook, s: number, rng: Rng): void {
  const scheme = Array.isArray(look.scheme) ? pick(rng, look.scheme) : look.scheme;
  k.recolour = null;
  k.camo = 0;
  if (scheme === 'solid') return;
  if (scheme === 'scrap') {
    const colours = look.paints.map((c) => new THREE.Color(c));
    const seed = Math.floor(range(rng, 0, 1000));
    k.recolour = (c, at) => (c.r + c.g + c.b < 0.06 ? c : colours[cell(at.x * 7.1, at.y * 5.3, at.z * 3.7 + seed) % colours.length]);
    return;
  }
  const sets = look.sets ?? CAMO_COLOUR_SETS;
  const set = scheme === 'hazard' ? HAZARD_SET : sets.length > 1 ? (MECH_CAMO_SET ?? pick(rng, sets)) : sets[0];
  k.camo = packCamo(MECH_PATTERN && scheme !== 'hazard' ? MECH_PATTERN : scheme, set, s, Math.floor(range(rng, 0, 8)));
}

/** `?camo=fleck` (or digital, splinter, woodland) and `?camoset=4` (a row of CAMO_SETS) dress every camouflaged mech alike, for review. */
const MECH_PATTERN = ((p) => (CAMO_PATTERNS as string[]).includes(p ?? '') ? (p as CamoPattern) : null)(PREVIEW_PARAMS?.get('camo') ?? null);
const MECH_CAMO_SET = ((p) => (p !== null && p !== '' && Number(p) >= 0 && Number(p) < HAZARD_SET ? Math.floor(Number(p)) : null))(PREVIEW_PARAMS?.get('camoset') ?? null);

/** A faction's badge on the chest (front, toward -z) and kit on the back, in the torso's frame (the waist at the origin). */
function factionMarks(f: Frame, faction: Faction, rng: Rng): void {
  const { k, s } = f;
  const look = FACTIONS[faction];
  const tint = k.tint;
  const recolour = k.recolour;
  const camo = k.camo;
  k.tint = 0;
  k.recolour = null;
  k.camo = 0;
  const z = -1.15 * s;
  const y = 2.7 * s;
  const plate = (colour: number, at: V3, size: V3, rot: V3 = [0, 0, 0]): void => void k.box('paint', colour, at, size, rot);
  if (look.badge === 'hazard') {
    // Fat yellow and black stripes across the chest, and down the back.
    plate(HAZARD_BLACK, [0, y, z], [1.9 * s, 0.9 * s, 0.9 * s]);
    for (let i = 0; i < 4; i++) plate(HAZARD_YELLOW, [(-0.7 + i * 0.47) * s, y, z - 0.46 * s], [0.22 * s, 1.2 * s, 0.02], [0, 0, 0.6]);
    plate(HAZARD_BLACK, [0, y, 1.3 * s], [1.9 * s, 0.9 * s, 0.4 * s]);
    for (let i = 0; i < 4; i++) plate(HAZARD_YELLOW, [(-0.7 + i * 0.47) * s, y, 1.51 * s], [0.22 * s, 1.2 * s, 0.02], [0, 0, -0.6]);
  } else if (look.badge === 'crest') {
    // A gold-rimmed blue shield on the chest, a gold crest on it, gold epaulette bars and a gold band on the back.
    k.box('metal', GOLD, [0, y, z], [2.0 * s, 1.5 * s, 0.9 * s]);
    plate(look.paints[0], [0, y, z - 0.46 * s], [1.7 * s, 1.2 * s, 0.02]);
    k.box('metal', GOLD, [0, y + 0.05 * s, z - 0.48 * s], [0.75 * s, 0.75 * s, 0.02], [0, 0, Math.PI / 4]);
    k.box('metal', GOLD, [0, y - 0.45 * s, z - 0.48 * s], [1.4 * s, 0.12 * s, 0.02]);
    for (const x of [-1, 1]) k.box('metal', GOLD, [x * 0.95 * s, y + 0.75 * s, z + 0.1 * s], [0.6 * s, 0.12 * s, 0.9 * s]);
    k.box('metal', GOLD, [0, y, 1.3 * s], [1.8 * s, 0.25 * s, 0.4 * s]);
  } else if (look.badge === 'neon') {
    // A neon visor bar and tags across the chest, strips down the back, a banner.
    plate(0x1c1a22, [0, y, z], [1.8 * s, 1.0 * s, 0.9 * s]);
    lamp(k, look.light, [0, y + 0.25 * s, z - 0.46 * s], [1.6 * s, 0.12 * s, 0.02]);
    lamp(k, LX.blue, [0, y - 0.2 * s, z - 0.46 * s], [1.2 * s, 0.08 * s, 0.02]);
    for (const x of [-0.6, 0.6]) lamp(k, look.light, [x * s, 2.6 * s, 1.35 * s], [0.08 * s, 1.6 * s, 0.02]);
    plate(pick(rng, [0xff3aa8, 0x2ad8e8, 0xf8e830]), [0.9 * s, 3.0 * s, 1.5 * s], [0.7 * s, 1.6 * s, 0.03]);
  } else if (look.badge === 'stencil') {
    // A stencilled number plate on the chest and a whip antenna.
    plate(0x1a1a1a, [0, y, z], [1.4 * s, 0.8 * s, 0.9 * s]);
    for (let i = 0; i < 3; i++) plate(look.mark ?? 0xf0f0e8, [(-0.4 + i * 0.4) * s, y, z - 0.46 * s], [0.24 * s, 0.5 * s, 0.02]);
    if (look.mark !== undefined) plate(look.mark, [0, y - 0.5 * s, z - 0.46 * s], [1.3 * s, 0.1 * s, 0.02]);
    k.cyl('metal', C.gunmetal, [-0.7 * s, 4.6 * s, 1.2 * s], 0.04 * s, 2.6 * s, 'y', 5);
  } else {
    // Welded plates over the chest, each from another wreck, and a crooked exhaust.
    for (let i = 0; i < 3; i++) plate(pick(rng, look.paints), [range(rng, -0.6, 0.6) * s, range(rng, 2.2, 3.2) * s, z], [range(rng, 0.6, 1.0) * s, range(rng, 0.5, 0.8) * s, 0.9 * s], [0, 0, range(rng, -0.3, 0.3)]);
    k.cyl('metal', C.gunmetal, [-0.8 * s, 4.0 * s, 1.2 * s], 0.22 * s, 1.4 * s, 'y', 8);
  }
  // Every faction's lights: a visor strip on the chest top, and its lamps on the back.
  lamp(k, look.light, [0, 3.45 * s, z - 0.05 * s], [1.1 * s, 0.09 * s, 0.6 * s]);
  if (faction === 'works' || faction === 'spire') for (const x of [-0.9, 0.9]) lamp(k, look.light, [x * s, 4.2 * s, 1.2 * s], [0.3 * s, 0.26 * s, 0.3 * s], faction === 'works' ? 1 : 0);
  k.tint = tint;
  k.recolour = recolour;
  k.camo = camo;
}

/** An armour block: a box with its edges chamfered (an octagon across, `c` of its smaller side), turned by `rot`. */
export function block(k: Kit, colour: Colour, at: V3, size: V3, c = 0.18, rot: V3 = [0, 0, 0], slot: 'paint' | 'metal' = 'paint'): void {
  const [w, h, d] = size;
  const e = Math.min(w, h) * c;
  const x = w / 2;
  const y = h / 2;
  k.frame(at, rot, 1, () => k.section(slot, colour, [[-x + e, -y], [x - e, -y], [x, -y + e], [x, y - e], [x - e, y], [-x + e, y], [-x, y - e], [-x, -y + e]], -d / 2, d / 2));
}

/** A tapered slab seen from the front: `wTop` across at the top, `wBot` at the bottom, `h` tall, `d` deep. */
export function slab(k: Kit, colour: Colour, at: V3, wTop: number, wBot: number, h: number, d: number, rot: V3 = [0, 0, 0]): void {
  k.frame(at, rot, 1, () => k.section('paint', colour, [[-wBot / 2, -h / 2], [wBot / 2, -h / 2], [wTop / 2, h * 0.3], [wTop / 2 - h * 0.12, h / 2], [-wTop / 2 + h * 0.12, h / 2], [-wTop / 2, h * 0.3]], -d / 2, d / 2));
}

/** A thruster bell pointing back (+z) at `at`, radius `r`, its throat lit when `lit`. */
export function bell(k: Kit, at: V3, r: number, lit: boolean): void {
  // Narrow at its throat (toward the body), wide at its mouth (+z), a hot ring inside when it is live.
  k.put('metal', C.gunmetal, cylGeo(12, 0.3, 0.5), at, [r * 2, r * 1.6, r * 2], [-Math.PI / 2, 0, 0]);
  k.cyl('metal', C.dark, [at[0], at[1], at[2] + r * 0.7], r * 0.85, 0.02, 'z', 12);
  if (lit) k.cyl('glow', PLASMA, [at[0], at[1], at[2] + r * 0.72], r * 0.55, 0.02, 'z', 12);
}

export interface Frame {
  k: Kit;
  s: number;
  paint: number;
  b: number;
  /** its thrusters are lit: not burning, not felled */
  live: boolean;
  /** it moves (idle motion, motion.ts `mechTurns`): standing, as found, another pose or burning; not felled */
  moves: boolean;
  /** it is burning: it moves less, jerkily, and never steps */
  hurt: boolean;
  /** how far its torso is turned to stand (another pose), radians */
  pose: number;
  /** how much of the palette's light its paint takes (Kit.tint): the parts go back to it after a light or a hazard mark */
  tint: number;
  /** it faces you (its torso's own motion code says so, for turning toward the riders: motion.ts `mechTorsoYaw`) */
  toward?: boolean;
  /**
   * striding over two lanes, one of its feet moves as you approach (tuning.mechStomp, mechLift; motion.ts `mechFoot`):
   * which side (in its own frame, -1 or 1) and whether it stomps down or lifts. Built planted; the shader raises it.
   */
  foot?: MechFoot;
}

/** A striding mech's moving foot (Frame.foot). */
export interface MechFoot {
  side: -1 | 1;
  stomp: boolean;
}

/**
 * What a mech is, as one named spec (the mech drawing refactor, Ed 2026-12-12, question 603) in place of a long list of
 * arguments: its height (model units), its build (0 as found, 1 another pose, 2 burning), where it stands across, which
 * way it faces, its faction, and how its feet move.
 */
export interface MechSpec {
  H: number;
  b: number;
  /** its middle across (a one-lane mech's lane; a multi-lane mech's lanes' middle) */
  cx?: number;
  /** it faces you */
  toward?: boolean;
  faction?: Faction;
  /** a striding mech's moving foot */
  foot?: MechFoot;
  /** it walks (tuning.mechWalk) */
  walk?: boolean;
  /** it stands on tracks */
  tracks?: boolean;
}
/** A heavy (line) mech: its design, striding over two lanes `wide` from its middle to each foot's lane, a pattern put on it outright (`dress`), its parts (`plan`). */
export interface HeavySpec extends MechSpec {
  design: MechDesign;
  wide?: number;
  dress?: { pattern: CamoPattern; set: number };
  plan?: MechPlan;
}
/** A mech over two or three lanes: its lanes' middle (`cx`) and from there to each outer lane (`wide`). */
export interface LanesSpec extends MechSpec {
  cx: number;
  wide: number;
}
/** A giant mech: over `n` lanes `col` apart from x 0, its gait (3 × the left foot's + the right's; 9 on tracks), its box's half length. */
export interface FortressSpec {
  H: number;
  n: 3 | 4 | 5;
  gait: number;
  b: number;
  col: number;
  halfLength: number;
  faction?: Faction;
}
/** A felled mech (the old one, for replays before rules 22): its box, its lanes, their middle and half width, its build and design. */
export interface FelledSpec {
  box: { L: number; W: number; H: number };
  lanes: 2 | 3;
  cx: number;
  hw: number;
  b: number;
  design: MechDesign;
}

/** Build a part of a mech moving (motion.ts) when it moves, still otherwise. `offset` 0.5 is its right side. */
export function part(f: Frame, kind: MotionKind, pivot: V3, axis: V3 | null, build: () => void, offset = 0): void {
  if (f.moves) f.k.moving(kind, pivot, axis, build, offset);
  else build();
}
/** An outer part's kind, a burning mech's own when it burns. */
export const outer = (f: Frame, kind: 'mechTorso' | 'mechPelvis' | 'mechLeg'): MotionKind => {
  const k = kind === 'mechTorso' && f.toward ? 'mechTorsoToward' : kind;
  return f.hurt ? `${k}Hurt` : k;
};
/**
 * An arm (or a shoulder weapon) turning about `axis` at `pivot`, in its style. The axis is square to the road, not to a
 * torso turned to stand in another pose, so a raised arm goes up the road and reaches no further across.
 */
export function arm(f: Frame, style: MotionKind, pivot: V3, side: number, build: () => void, axis: V3 = [1, 0, 0]): void {
  const c = Math.cos(f.pose);
  const n = Math.sin(f.pose);
  part(f, style, pivot, [axis[0] * c - axis[2] * n, axis[1], axis[0] * n + axis[2] * c], build, side > 0 ? 0.5 : 0);
}
/** A head (or a sensor) scanning about the upright at `pivot`, and turning to follow the riders when they are in front of it. */
export function head(f: Frame, pivot: V3, build: () => void): void {
  part(f, 'mechHead', pivot, [0, 0, -1], build);
}

/**
 * A shaped foot on the road at (`x`, `z`), `w` across and `len` long, facing -z (Ed, 2026-12-10: "The standing mechs
 * I have seen look like their feet are blocks", the redesign pass): a sole pad tapering to the toes, three toes splayed
 * forward and a heel spur behind (claws with `claws`), a lit strip along its outer edge. Within `w`/2 of `x` across.
 */
export function shapedFoot(f: Frame, x: number, z: number, w: number, len: number, side: number, claws = false): void {
  const { k, s } = f;
  const h = Math.min(0.32 * s, 0.4);
  k.side('paint', C.dark, [[z - len * 0.3, 0], [z - len * 0.26, h * 0.8], [z + len * 0.18, h], [z + len * 0.32, h * 0.6], [z + len * 0.36, 0]], w * 0.72, x);
  for (const t of [-1, 0, 1]) {
    const tx = x + t * w * 0.32;
    if (claws) k.beam('paint', C.dark, [tx * 0.7 + x * 0.3, h * 0.7, z - len * 0.25], [tx, 0.04, z - len * 0.58], w * 0.18, w * 0.16);
    else block(k, C.gunmetal, [tx, h * 0.45, z - len * 0.42], [w * 0.27, h * 0.9, len * 0.3], 0.3, [0, t * 0.12, 0]);
  }
  if (claws) k.beam('paint', C.dark, [x, h * 0.7, z + len * 0.25], [x, 0.04, z + len * 0.55], w * 0.18, w * 0.16);
  else block(k, C.gunmetal, [x, h * 0.4, z + len * 0.42], [w * 0.45, h * 0.8, len * 0.2], 0.3);
  k.box('glow', LX.reflect, [x + side * (w * 0.36 + 0.005), h * 0.45, z], [0.01, 0.08, len * 0.4]);
}

/**
 * What a standing mech stands among, chosen by its dice (Ed, 2026-12-10, the redesign pass: no apron; where a lane wants
 * more than the legs, scenery): nothing (`none` of the time), a rubble heap, stacked crates, a crushed car under a
 * foot, a stretch of barricade, or a fallen lamppost, in the lane centred on `x`, about `z`, all of it within 1.05 of
 * `x` across and low (under 1.6 units). `force` never picks nothing (a lane with no legs in it).
 */
export function standAmong(f: Frame, x: number, z: number, none = 0.3, force = false): void {
  const { k, s } = f;
  const r = range(k.seeds, 0, 1);
  if (!force && r < none) return;
  // (a lane with no legs in it gets something a bike would not get over: not the lamppost)
  const pickKind = Math.floor(range(k.seeds, 0, force ? 4 : 5));
  const tint = k.tint;
  if (pickKind === 0) {
    // A rubble heap, lopsided, a slab or two in it.
    const w = range(k.seeds, 1.2, 1.9);
    const ox = range(k.seeds, -0.5, 0.5) * (2.1 - w) / 2;
    k.side('paint', C.concrete, [[z - 1.4 * s, 0], [z - 0.7 * s, range(k.seeds, 0.45, 0.75)], [z + 0.3 * s, range(k.seeds, 0.5, 0.85)], [z + 1.2 * s, 0]], w, x + ox);
    k.box('paint', dim(C.concrete, 0.8), [x + ox + range(k.seeds, -0.3, 0.3), 0.55, z], [0.7, 0.18, 0.9], [range(k.seeds, -0.4, 0.4), range(k.seeds, 0, 3), 0.3]);
  } else if (pickKind === 1) {
    // Stacked crates beside a foot, one up top.
    const crate = [0x5a5a3a, 0x6a4a2a, 0x3a4a3a, 0x7a6a4a];
    const side = range(k.seeds, 0, 1) < 0.5 ? -1 : 1;
    for (const dx of [0, -0.95]) k.box('metal', pick(k.seeds, crate), [x + side * (0.5 + dx), 0.5, z + range(k.seeds, -0.3, 0.3)], [0.9, 1.0, 1.1], [0, range(k.seeds, -0.12, 0.12), 0]);
    k.box('metal', pick(k.seeds, crate), [x + side * 0.1, 1.3, z], [0.85, 0.6, 0.9], [0, range(k.seeds, -0.4, 0.4), 0]);
    k.tint = 0;
    k.box('glow', LX.reflect, [x + side * 0.5, 0.75, z + 0.57], [0.7, 0.06, 0.01]);
    k.tint = tint;
  } else if (pickKind === 2) {
    // A crushed car under a foot: flattened, its glass gone dark, a wheel showing.
    const paint = pick(k.seeds, [FADED.dullRed, FADED.bleachedBlue, FADED.cream, FADED.teal, MACHINE.warGrey]);
    const ry = range(k.seeds, -0.25, 0.25);
    k.frame([x, 0, z], [0, Math.PI / 2 + ry, 0], 1, () => {
      block(k, paint, [0, 0.28, 0], [1.6, 0.42, 1.55], 0.25, [range(k.seeds, -0.08, 0.08), 0, range(k.seeds, -0.1, 0.1)]);
      k.box('metal', C.glass, [0.1, 0.5, 0], [0.8, 0.12, 1.3]);
      for (const wz of [-0.55, 0.55]) k.cyl('metal', C.rubber, [0.75, 0.22, wz], 0.24, 0.18, 'x', 10);
    });
  } else if (pickKind === 3) {
    // A stretch of concrete barricade, a hazard band along it.
    k.frame([x, 0, z + range(k.seeds, -0.4, 0.4)], [0, range(k.seeds, -0.15, 0.15), 0], 1, () => {
      k.section('paint', C.concrete, [[-0.95, 0], [0.95, 0], [0.95, 0.15], [0.7, 0.35], [0.6, 0.85], [-0.6, 0.85], [-0.7, 0.35], [-0.95, 0.15]].map(([u, v]) => [u, v] as [number, number]), -0.25, 0.25);
      for (let i = 0; i < 5; i++) k.box('paint', i % 2 ? 0x161616 : 0xd8a818, [(i - 2) * 0.34, 0.62, -0.26], [0.34, 0.12, 0.02]);
    });
  } else {
    // A fallen lamppost across the lane, its head on the road, its stump at the lane's edge.
    const side = range(k.seeds, 0, 1) < 0.5 ? -1 : 1;
    k.beam('metal', C.steel, [x + side * 1.0, 0.12, z], [x - side * 0.9, 0.12, z - 0.4], 0.14, 0.14);
    k.box('metal', C.gunmetal, [x - side * 0.85, 0.15, z - 0.42], [0.35, 0.18, 0.5]);
    k.cyl('metal', C.gunmetal, [x + side * 0.98, 0.35, z + 0.1], 0.12, 0.7, 'y', 8);
    k.side('paint', C.concrete, [[z - 0.6, 0], [z - 0.2, 0.3], [z + 0.4, 0.25], [z + 0.7, 0]], 0.8, x + side * 0.4);
  }
}

/**
 * Legs and pelvis: everything below the waist (Ed, 2026-12-10, the redesign pass: real legs and feet, no apron; then
 * "Biker legs and mech legs both seem too skinny in general": chunkier thighs, knees, shins, ankles and feet).
 * In one lane its feet stand apart and one ahead of the other; below `CLEAR` nothing reaches past the lane's edge, and
 * the legs, the feet and what it stands among (`standAmong`) close the lane as `LANE_READS_BLOCKED` reads it.
 * `sideways` (Ed: "If single lane mechs facing forward can't fit substantial legs, they can stand sideways and be wider
 * that way"): its legs and pelvis turned a quarter round under a torso still facing up the road or toward you, the
 * hips spread along the road and the feet side by side across the lane, so the legs can be properly broad; they shift
 * their weight along the road (never across it).
 */
function lowerBody(f: Frame, hipY: number, legThick: number, skirt: (y: number) => void, wide = 0, sideways = false): void {
  const { k, s, paint } = f;
  const legs = (): void => {
    // In one lane its feet stand apart, one ahead of the other; striding over two (`wide`, from the middle to each foot's
    // lane) one foot in each lane, a little staggered; sideways, the hips spread along the road (its own x) and the feet
    // side by side, each foot no longer than the lane is wide (its own z, across the lane).
    const lx = sideways ? 1.25 * s : wide ? wide : Math.min(0.44 * s, 0.44);
    const footW = sideways ? Math.min(1.5 * s, 1.7) : Math.min(1.1 * s, 0.95);
    const footL = sideways ? 1.75 : Math.min(2.6 * s, 2.8);
    const thick = sideways ? 1.45 : 1.15;
    for (const side of [-1, 1]) {
      const z = sideways ? 0 : side * (wide ? 0.6 : 1.3) * s;
      const x = side * lx;
      const hip: V3 = [side * (sideways ? 1.3 : 0.75) * s, hipY, sideways ? 0 : side * 0.4 * s];
      const knee: V3 = [x, Math.max(hipY * 0.52, CLEAR + 0.9 * s), z - (sideways ? 0.35 : 1.0) * s];
      const ankle: V3 = [x, Math.max(0.65 * s, 0.6), z];
      // Each leg lifts and steps at its hip (motion.ts): straight up and about the hip's line across (sideways, about
      // the line across the lane), so its foot and shin never leave the lane.
      const moving = f.foot && f.foot.side === side ? (f.foot.stomp ? 'mechFootStomp' : 'mechFootLift') : outer(f, 'mechLeg');
      part(f, moving, hip, null, () => part(f, 'mechStep', hip, sideways ? [0, 0, 1] : [1, 0, 0], () => {
        // Thigh, the hip joint, the knee's armour cap; a shin far thicker than the thigh, its lower end narrowed into
        // the lane before it reaches the road.
        k.cyl('metal', C.gunmetal, hip, 0.8 * s, 1.3 * s, 'x', 12);
        k.beam('paint', dim(paint, 0.85), hip, knee, legThick * thick * s, legThick * thick * 1.1 * s);
        block(k, dim(paint, 0.9), [(hip[0] + knee[0]) / 2, (hip[1] + knee[1]) / 2, (hip[2] + knee[2]) / 2 - 0.3 * s], [legThick * thick * 1.1 * s, 1.2 * s, 0.5 * s], 0.25);
        block(k, paint, [knee[0], knee[1] + 0.2 * s, knee[2] - 0.55 * s], [1.5 * legThick * s, 1.6 * s, 0.9 * s], 0.25, [0.25, 0, 0]);
        k.cyl('metal', C.gunmetal, knee, 0.55 * s, 1.2 * legThick * s, 'x', 12);
        const shinTop: V3 = [knee[0], knee[1] - 0.2 * s, knee[2] + 0.1 * s];
        const shinBot: V3 = [x, Math.max(CLEAR + 0.2, ankle[1] + 0.9 * s), z - 0.1 * s];
        k.beam('paint', paint, shinTop, shinBot, sideways ? legThick * 1.5 * s : Math.min(legThick * 1.3 * s, 1.25), sideways ? Math.min(legThick * 1.5 * s, 1.5) : legThick * 1.6 * s);
        // A calf thruster pod on the shin's back, above a bike.
        block(k, dim(paint, 0.7), [(shinTop[0] + shinBot[0]) / 2 + side * Math.min(0.15 * s, 0.1), (shinTop[1] + shinBot[1]) / 2, (shinTop[2] + shinBot[2]) / 2 + (sideways ? Math.min(0.75 * s, 0.6) : 0.75 * s)], [Math.min(1.0 * s, sideways ? 1.6 : 1.0), 1.8 * s, sideways ? Math.min(0.7 * s, 0.5) : 0.7 * s], 0.3);
        // The ankle: a joint, the narrowed lower shin, a piston from the calf to the heel; the shaped foot, in the lane.
        k.beam('metal', C.gunmetal, shinBot, ankle, sideways ? Math.min(1.0 * s, 1.2) : Math.min(0.8 * s, 0.95), Math.min(0.9 * s, sideways ? 1.1 : 1.0));
        k.cyl('metal', C.gunmetal, ankle, Math.min(0.42 * s, 0.45), sideways ? Math.min(1.1 * s, 1.3) : Math.min(0.9 * s, 0.85), 'x', 12);
        for (const dx of sideways ? [-0.35, 0.35] : [0]) k.beam('metal', C.chrome, [x + dx * s, shinBot[1] + 0.3 * s, shinBot[2] + 0.45 * s], [x + dx * s, Math.max(0.35 * s, 0.3), z + Math.min(0.75 * s, 0.6)], 0.16 * s);
        shapedFoot(f, x, z - (sideways ? 0 : 0.3 * s), footW, footL, side);
        // Hydraulic rams down the back of the thigh.
        k.beam('metal', C.chrome, [hip[0] + side * 0.4 * s, hip[1] - 0.5 * s, hip[2] + 0.4 * s], [knee[0] + side * 0.4 * s, knee[1] + 0.5 * s, knee[2] + 0.5 * s], 0.18 * s);
      }, side > 0 ? 0.5 : 0));
    }
    // The pelvis block and the hip skirt (the design's own), above a bike.
    part(f, outer(f, 'mechPelvis'), [0, hipY + 0.6 * s, 0], null, () => {
      block(k, C.gunmetal, [0, hipY + 0.2 * s, 0], [(sideways ? 3.0 : 2.4) * s, 1.3 * s, 1.9 * s], 0.25);
      skirt(hipY);
    });
  };
  if (sideways) k.frame([0, 0, 0], [0, Math.PI / 2, 0], 1, legs);
  else legs();
  // (Nothing stood among any more: Ed, 2026-12-12, in the workshop, "many models still have blocks that I think were
  // originally added to fill space for a test that has been removed; these make a lot of the models indistinct". The
  // legs and feet close the lane on their own.)
}

/**
 * A tracked base instead of legs (Ed, 2026-12-10: "tracks go on mechs that stand still"): two track units either side
 * of a sloped hull, tall open triangles from the road to just under the waist (`triTrack`), a dozer blade across the
 * front down to the road, and a turret ring just above their apexes carrying the design's own pelvis and hip skirt. It never steps; the torso still turns
 * on it at the waist. Everything below `CLEAR` is inside the lane (|x| ≤ LANE), and the blade and hull close the lane at
 * ride height.
 */
function trackedBase(f: Frame, hipY: number, skirt: (y: number) => void): void {
  const { k, s, paint } = f;
  // Two tall triangular track units at the lane's edges, their apexes just under the waist (Ed, 2026-12-10: "Tracks
  // should go up to the waist as a triangle", "going up all the way to the waist which rotates just above").
  const tw = Math.min(0.62, 0.66 * s);
  const tx = LANE - tw / 2 - 0.14; // (its hubs stand a little proud of its outer face, inside the lane)
  const th = hipY - 0.25 * s;
  // (long and low, its run on the road about twice its height: Ed, 2026-12-10, "Longer please")
  const half = Math.max(3.6 * s, 1.0 * th);
  const r = Math.min(1.1, 0.9 * s);
  // Longer at the front (Ed, 2026-12-10: "Longer on the front"): the front end reaches further ahead than the back, the
  // apex a little behind the middle; never past the class's hit-box (6.0 units ahead) with the blade.
  const front = Math.min(half * 1.4, 6.0 - 0.6 * s);
  for (const side of [-1, 1]) triTrack(k, side * tx, -front, half, half * 0.12, th, tw, r);
  // Between them a sloped hull up to the ring, closing the lane, and the dozer blade across the lane at the front, a
  // reflective strip along its lip.
  const hullW = 2 * (tx - tw / 2) - 0.02;
  k.side('paint', dim(paint, 0.4), [[-front * 0.8, 0.3], [half * 0.8, 0.3], [half * 0.25, th], [-half * 0.05, th]], hullW, 0);
  chevrons(k, -hullW * 0.45, hullW * 0.45, CLEAR + 0.3, -front * 0.45, 0.25 * s);
  const bladeH = Math.min(CLEAR - 0.4, 1.3 * s);
  block(k, C.gunmetal, [0, bladeH * 0.5, -front - 0.3 * s], [2 * LANE - 0.06, bladeH, 0.28 * s], 0.12, [0.2, 0, 0]);
  k.box('glow', LX.reflect, [0, bladeH * 0.12, -front - 0.47 * s], [2 * LANE * 0.85, 0.07, 0.01]);
  // An axle through both sprockets, the turret ring on it just above the apexes, a beacon either side; the pelvis and
  // the design's skirt on the ring, which turns with the torso above.
  k.cyl('metal', C.gunmetal, [0, th - r, 0], 0.28 * s, 2 * tx, 'x', 12);
  k.cyl('metal', C.gunmetal, [0, th + 0.1 * s, 0], 1.25 * s, 0.3 * s, 'y', 18);
  k.cyl('glow', LX.reflect, [0, th + 0.1 * s, 0], 1.27 * s, 0.05, 'y', 18);
  for (const side of [-1, 1]) k.lamp([side * 1.3 * s, th + 0.3 * s, 0.6 * s], side > 0 ? 2 : 1, 0.16 * s);
  block(k, C.gunmetal, [0, hipY + 0.2 * s, 0], [2.2 * s, 1.2 * s, 1.8 * s], 0.25);
  skirt(hipY);
}

/**
 * A tall triangular track unit, seen from the side (Ed, 2026-12-10, with a reference photo: "Like this, going up all the
 * way to the waist which rotates just above"): an open triangle, a lugged rubber band running round three big wheels,
 * one low at each end of a long run on the road and the drive sprocket at the apex, `th` high, with road wheels along the
 * bottom, a frame from the sprocket's hub to the end wheels' hubs and a coil-spring strut down the open middle.
 * `x` is its middle across, `w` its width, `r` its big wheels' radius. Everything is within `w`/2 + 0.1 of `x` across.
 */
function triTrack(k: Kit, x: number, zf: number, zb: number, za: number, th: number, w: number, r: number, side?: number): void {
  const half = (zb - zf) / 2;
  const out = side ?? (Math.sign(x) || 1);
  // A band and big chunky tread blocks all round it (Ed's reference: "Like this"; "Treads should be big, chunky"). The
  // band is narrower than the wheels, on their inner side, so the wheels stand out on the outer side ("I should see
  // wheels on the side").
  const band = Math.max(0.16, r * 0.34);
  const lug = Math.max(0.2, r * 0.36);
  const bw = w * 0.72;
  const bx = x - out * (w - bw) / 2;
  // The three big wheels' centres (z, y), going round: the front end, the back end, the apex (raised by the lugs' depth,
  // so the bottom run's lugs stand on the road).
  const P: [number, number][] = [[zf + r, r + lug], [zb - r, r + lug], [za, th - r - lug]];
  const along = (a: [number, number], b: [number, number]): [number, number] => {
    const dz = b[0] - a[0];
    const dy = b[1] - a[1];
    const l = Math.hypot(dz, dy);
    return [dy / l, -dz / l]; // outward normal (the centres go round clockwise as seen with -z to the left)
  };
  const at = (c: [number, number], n: [number, number], d: number): V3 => [bx, c[1] + n[1] * d, c[0] + n[0] * d];
  const mid = r - band / 2;
  const block = Math.max(0.34, r * 0.6);
  const lugBlock = (c: [number, number], n: [number, number]): void => void k.beam('paint', C.graphite, at(c, n, r - 0.04), at(c, n, r + lug), bw * 1.12, block);
  for (let e = 0; e < 3; e++) {
    const a = P[e];
    const b = P[(e + 1) % 3];
    const n = along(a, b);
    k.beam('paint', C.rubber, at(a, n, mid), at(b, n, mid), bw, band);
    // Lug blocks along the side, nearly touching.
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const lugs = Math.max(2, Math.floor(len / (block * 1.55)));
    for (let i = 0; i <= lugs; i++) {
      const t = i / lugs;
      lugBlock([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], n);
    }
    // Round the wheel at b, from this side's normal to the next side's, band and lugs in short pieces.
    const n2 = along(b, P[(e + 2) % 3]);
    const a0 = Math.atan2(n[1], n[0]);
    let a1 = Math.atan2(n2[1], n2[0]);
    while (a1 < a0) a1 += Math.PI * 2;
    const pieces = 4;
    for (let i = 0; i < pieces; i++) {
      const u = a0 + ((a1 - a0) * i) / pieces;
      const v = a0 + ((a1 - a0) * (i + 1)) / pieces;
      k.beam('paint', C.rubber, at(b, [Math.cos(u), Math.sin(u)], mid), at(b, [Math.cos(v), Math.sin(v)], mid), bw, band * 1.15);
      if (i > 0) lugBlock(b, [Math.cos(u), Math.sin(u)]);
    }
  }
  // Big wheels filling the triangle: a dark rim, a pale dished face standing out from it, a hub and its bolt ring.
  const face = x + out * (w / 2 - 0.02);
  const wheel = (z: number, y: number, R: number): void => {
    k.cyl('metal', C.gunmetal, [x, y, z], R, w * 0.92, 'x', 18);
    k.cyl('metal', C.steel, [face + out * 0.02, y, z], R * 0.78, 0.05, 'x', 18);
    k.cyl('metal', C.gunmetal, [face + out * 0.05, y, z], R * 0.42, 0.05, 'x', 12);
    k.cyl('metal', C.chrome, [face + out * 0.08, y, z], R * 0.16, 0.04, 'x', 8);
  };
  for (const c of P) wheel(c[0], c[1], r - band);
  // An idler half way up each sloping side, and road wheels along the bottom run.
  for (const c of [P[0], P[1]]) wheel((c[0] + P[2][0]) / 2, (c[1] + P[2][1]) / 2, (r - band) * 0.82);
  for (const t of [0.3, 0.5, 0.7]) wheel(zf + (zb - zf) * t, r * 0.7 + lug, r * 0.55);
  // The frame from the sprocket's hub to each end wheel's, and a bogie along the bottom.
  const apex: V3 = [x, P[2][1], P[2][0]];
  for (const c of [P[0], P[1]]) k.beam('metal', C.gunmetal, apex, [x, c[1], c[0]], w * 0.3, r * 0.28);
  k.beam('metal', C.gunmetal, [x, r * 0.9 + lug, zf + half * 0.4], [x, r * 0.9 + lug, zb - half * 0.4], w * 0.4, r * 0.25);
  // The coil-spring strut low in the open middle, on a pale bracket over the bogie, up to a cross-member.
  const bot = r * 1.05 + lug;
  const top = Math.min(P[2][1] - r * 1.2, bot + r * 2.2);
  k.box('metal', C.steel, [face - out * w * 0.25, bot, za], [w * 0.55, r * 0.35, r * 0.9]);
  k.box('metal', C.steel, [face - out * w * 0.25, top, za], [w * 0.55, r * 0.25, r * 0.7]);
  k.beam('metal', C.chrome, [face - out * w * 0.25, bot, za], [face - out * w * 0.25, top, za], 0.09, 0.09);
  const coils = Math.max(5, Math.round((top - bot) / 0.14));
  for (let i = 0; i < coils; i++) {
    const y = bot + 0.2 + ((top - bot - 0.4) * i) / Math.max(1, coils - 1);
    k.cyl('metal', C.steel, [face - out * w * 0.25, y, za + (i % 2 ? 0.025 : -0.025)], Math.min(0.26, r * 0.32), 0.06, 'y', 10);
  }
}

/**
 * Tracks for a machine over two or more lanes (Ed, 2026-12-10: "Why one-lane? These look much better with 2 and 3 lane
 * ones"): one tall triangular track unit (`triTrack`) under each lane at `xs`, centred in it, from a long run on the road
 * (`zf` the front end, `zb` the back) up to `th`, its apex at `za`, its wheels standing out on the side away from `mid`.
 * `s` is the machine's module. Each unit keeps within its lane below the clearance, and from behind its back wheel and
 * tread close most of the lane (LANE_READS_BLOCKED).
 */
export function laneTracks(k: Kit, xs: number[], mid: number, th: number, zf: number, zb: number, za: number, s: number): void {
  const w = 1.45;
  const r = Math.min(1.1, 0.8 * s);
  for (const x of xs) triTrack(k, x, zf, zb, za, th, w, r, x < mid ? -1 : 1);
}

/** Hip skirt plates: front, back and side plates hanging from the waist, `long` of a module. */
function skirtPlates(f: Frame, hipY: number, long: number, wide: number, colour: Colour = f.paint): void {
  const { k, s } = f;
  for (const z of [-1, 1]) block(k, colour, [0, hipY - long * 0.35 * s, z * 1.05 * s], [1.8 * s, long * s, 0.3 * s], 0.2, [z * -0.15, 0, 0]);
  for (const x of [-1, 1]) block(k, dim(new THREE.Color(colour).getHex(), 0.85), [x * wide * s, hipY - long * 0.3 * s, 0], [0.3 * s, long * s, 1.9 * s], 0.2, [0, 0, x * 0.25]);
}

/** A big fist: knuckle block, thumb, fingers curled, at the end of a forearm pointing down. */
function fist(k: Kit, at: V3, size: number, colour: Colour): void {
  block(k, colour, at, [size, size * 1.1, size * 1.05], 0.2);
  for (let i = 0; i < 4; i++) k.box('metal', C.gunmetal, [at[0] - size * 0.36 + i * size * 0.24, at[1] - size * 0.55, at[2] - size * 0.3], [size * 0.2, size * 0.3, size * 0.5]);
  k.box('metal', C.gunmetal, [at[0], at[1] - size * 0.2, at[2] - size * 0.6], [size * 0.7, size * 0.25, size * 0.2]);
}

/**
 * The line mechs' parts (Ed, 2026-12-10, question 567: "should we have a modular mech generator?"): each of the six
 * designs taken apart into a body (chest, back and the places its parts go), a head, pauldrons, two arms and what it
 * carries over its shoulders, so a mech can be assembled from one design's body and others' parts. Each part is
 * written in its own design's frame (modules about the waist) and moved to where the body it is put on mounts it, so
 * every design's own parts on its own body build exactly as they did. Built about the waist (0, 0, 0) in the torso's
 * frame, front toward -z.
 */
type Side = -1 | 1;
/** A point given in a part's own design's modules, moved to where it is mounted (torso units). */
type At = (x: number, y: number, z: number) => V3;
const mid = (a: V3, b: V3): V3 => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];

/** A body: what stays when parts swap, and where its parts go (modules): its shoulders (x either side, y) and its neck. */
interface Body {
  sh: [number, number];
  neck: V3;
  /** the chest and waist block and what is on them */
  chest(f: Frame): void;
  /** its backpack: thrusters, fins, a reactor, and a fire when it burns */
  back(f: Frame): void;
}
/** A head, written about its own design's neck (`pivot`, modules); it scans and follows the riders. */
interface Head {
  pivot: V3;
  build(f: Frame, o: At): void;
}
/** A pauldron (or what sits on a shoulder), written about its own design's shoulder `sh` (modules), on one side. */
interface Shoulder {
  sh: [number, number];
  build(f: Frame, side: Side, o: At): void;
}
/** An arm hung from the shoulder at `at` (torso units), written about its own design's shoulder. */
interface Arm {
  sh: [number, number];
  build(f: Frame, side: Side, at: V3, o: At): void;
}

export type ArmKind = 'shield' | 'piledriver' | 'rifle' | 'swing' | 'hauler' | 'claw' | 'blade' | 'buckler' | 'drum' | 'rotary';
export const ARM_KINDS: ArmKind[] = ['shield', 'piledriver', 'rifle', 'swing', 'hauler', 'claw', 'blade', 'buckler', 'drum', 'rotary'];
/** What a mech carries over its shoulders besides its pauldrons: the long cannon (right), the sensor mast (left). */
export type MountKind = 'cannon' | 'mast';

const BODIES: Record<MechDesign, Body> = {
  /** Siege: a slab of a chest with amber vents and hazard chevrons; a backpack with two thruster bells and fins. */
  bulwark: {
    sh: [3.1, 3.9],
    neck: [0, 4.5, -0.4],
    chest(f) {
      const { k, s, paint } = f;
      slab(k, paint, [0, 2.6 * s, 0], 5.2 * s, 2.8 * s, 4.0 * s, 2.8 * s);
      block(k, dim(paint, 0.75), [0, 2.9 * s, -1.45 * s], [3.0 * s, 2.0 * s, 0.3 * s], 0.25);
      k.tint = 0;
      for (let i = 0; i < 3; i++) k.box('glow', L.amber, [0, 2.4 * s + i * 0.45 * s, -1.61 * s], [2.2 * s, 0.1 * s, 0.02]);
      chevrons(k, -1.6 * s, 1.6 * s, 4.25 * s, -1.42 * s, 0.35 * s, 6);
      k.tint = f.tint;
    },
    back(f) {
      const { k, s, paint } = f;
      block(k, dim(paint, 0.7), [0, 3.2 * s, 1.9 * s], [3.4 * s, 2.8 * s, 1.4 * s], 0.25);
      for (const side of [-1, 1]) bell(k, [side * 0.9 * s, 2.6 * s, 2.8 * s], 0.6 * s, f.live);
      for (let i = 0; i < 5; i++) k.box('metal', C.gunmetal, [(i - 2) * 0.6 * s, 4.7 * s, 1.9 * s], [0.12 * s, 0.6 * s, 1.2 * s]);
    },
  },
  /** Artillery: a tapered chest with a band of reflective tape; a backpack with two bells. */
  longbow: {
    sh: [2.7, 3.9],
    neck: [0, 4.6, -0.2],
    chest(f) {
      const { k, s, paint } = f;
      slab(k, paint, [0, 2.8 * s, 0], 4.4 * s, 2.2 * s, 4.0 * s, 2.4 * s);
      block(k, dim(paint, 0.8), [0, 1.0 * s, -0.2 * s], [2.2 * s, 1.2 * s, 2.0 * s], 0.25);
      k.tint = 0;
      k.box('glow', LX.reflect, [0, 3.6 * s, -1.21 * s], [3.4 * s, 0.1 * s, 0.02]);
      k.tint = f.tint;
    },
    back(f) {
      const { k, s, paint } = f;
      block(k, dim(paint, 0.7), [0, 3.0 * s, 1.7 * s], [3.0 * s, 3.0 * s, 1.2 * s], 0.25);
      for (const side of [-1, 1]) bell(k, [side * 0.8 * s, 2.0 * s, 2.5 * s], 0.5 * s, f.live);
    },
  },
  /** Dock labour: a barrel of a chest with a lit cab in its front, a pilot inside; a power pack with a winch drum. */
  stevedore: {
    sh: [2.8, 3.9],
    neck: [0, 4.6, -0.4],
    chest(f) {
      const { k, s, paint } = f;
      k.put('paint', paint, cylGeo(16), [0, 2.8 * s, 0], [3.6 * s, 4.0 * s, 3.0 * s], [0, 0, Math.PI / 2]);
      block(k, paint, [0, 1.0 * s, 0], [2.6 * s, 1.6 * s, 2.4 * s], 0.25);
      k.box('metal', C.glass, [0, 3.0 * s, -1.52 * s], [2.4 * s, 1.5 * s, 0.05]);
      k.tint = 0;
      k.box('glow', L.window, [0, 2.5 * s, -1.4 * s], [2.0 * s, 0.5 * s, 0.02]);
      k.box('paint', C.dark, [0.3 * s, 3.0 * s, -1.2 * s], [0.5 * s, 0.9 * s, 0.4 * s]);
      k.box('metal', C.chrome, [0, 3.0 * s, -1.56 * s], [2.6 * s, 0.1 * s, 0.05]);
      chevrons(k, -1.4 * s, 1.4 * s, 1.5 * s, -1.25 * s, 0.4 * s, 6);
      k.tint = f.tint;
    },
    back(f) {
      const { k, s, paint } = f;
      block(k, dim(paint, 0.65), [0, 3.0 * s, 1.9 * s], [3.2 * s, 3.2 * s, 1.4 * s], 0.2);
      k.cyl('metal', C.gunmetal, [0, 4.9 * s, 1.8 * s], 0.5 * s, 2.6 * s, 'x', 12);
      for (let i = 0; i < 6; i++) k.box('metal', C.dark, [0, 2.0 * s + i * 0.35 * s, 2.61 * s], [2.6 * s, 0.12 * s, 0.02]);
      if (f.b === 2) fire(k, [1.0 * s, 4.6 * s, 1.0 * s], 1.0 * s);
    },
  },
  /** Escort: a tall narrow-waisted chest with a lit plate; a slim backpack with two long thruster vanes. */
  warden: {
    sh: [2.6, 4.0],
    neck: [0, 4.9, -0.1],
    chest(f) {
      const { k, s, paint } = f;
      slab(k, paint, [0, 3.0 * s, 0], 4.6 * s, 1.8 * s, 4.2 * s, 2.4 * s);
      block(k, dim(paint, 0.85), [0, 3.4 * s, -1.25 * s], [2.6 * s, 1.6 * s, 0.25 * s], 0.35);
      k.tint = 0;
      k.box('glow', L.screen, [0, 3.4 * s, -1.39 * s], [1.6 * s, 0.12 * s, 0.02]);
      k.tint = f.tint;
      block(k, C.gunmetal, [0, 1.0 * s, 0], [1.6 * s, 1.4 * s, 1.6 * s], 0.25);
    },
    back(f) {
      const { k, s, paint } = f;
      block(k, dim(paint, 0.7), [0, 3.4 * s, 1.6 * s], [2.4 * s, 2.6 * s, 1.0 * s], 0.3);
      for (const side of [-1, 1]) {
        block(k, dim(paint, 0.8), [side * 1.5 * s, 4.6 * s, 2.3 * s], [0.5 * s, 3.4 * s, 0.9 * s], 0.3, [0.35, 0, side * -0.3]);
        k.box('glow', f.live ? PLASMA : LX.reflect, [side * 1.5 * s, 4.6 * s, 2.76 * s], [0.12 * s, 3.0 * s, 0.02], [0.35, 0, side * -0.3]);
        bell(k, [side * 1.9 * s, 3.1 * s, 2.9 * s], 0.4 * s, f.live);
      }
    },
  },
  /** Demolition: a hunched slab of a chest, tagged; a glowing reactor drum on its back with smoke vents. */
  brute: {
    sh: [3.0, 3.6],
    neck: [0, 3.4, -1.4],
    chest(f) {
      const { k, s, paint } = f;
      slab(k, paint, [0, 2.5 * s, 0], 5.4 * s, 2.6 * s, 3.6 * s, 3.2 * s);
      k.tint = 0;
      k.tag([0, 2.3 * s, -1.61 * s], 2.4 * s, 1.4 * s, '-z', Math.floor(range(k.seeds, 0, 8)));
      k.tint = f.tint;
    },
    back(f) {
      const { k, s, paint } = f;
      k.cyl('paint', dim(paint, 0.65), [0, 3.4 * s, 2.0 * s], 1.4 * s, 3.4 * s, 'x', 14);
      k.tint = 0;
      for (const side of [-1, 1]) k.cyl('glow', f.b === 2 ? LX.ember : PLASMA, [side * 1.72 * s, 3.4 * s, 2.0 * s], 0.9 * s, 0.03, 'x', 14);
      k.tint = f.tint;
      for (const side of [-1, 1]) k.cyl('metal', C.dark, [side * 0.8 * s, 5.2 * s, 1.8 * s], 0.3 * s, 1.2 * s, 'y', 8);
      if (f.b === 2) fire(k, [0, 4.8 * s, 2.0 * s], 1.2 * s);
    },
  },
  /** Missile battery: a broad chest with an armour plate and chevrons; a backpack with two bells. */
  hailstorm: {
    sh: [2.7, 3.5],
    neck: [0, 4.0, -0.3],
    chest(f) {
      const { k, s, paint } = f;
      slab(k, paint, [0, 2.4 * s, 0], 4.8 * s, 3.0 * s, 3.6 * s, 3.0 * s);
      block(k, dim(paint, 0.8), [0, 2.6 * s, -1.5 * s], [3.4 * s, 2.4 * s, 0.3 * s], 0.2);
      k.tint = 0;
      chevrons(k, -1.5 * s, 1.5 * s, 1.6 * s, -1.66 * s, 0.35 * s, 6);
      k.tint = f.tint;
    },
    back(f) {
      const { k, s, paint } = f;
      block(k, dim(paint, 0.7), [0, 2.8 * s, 1.9 * s], [3.0 * s, 2.6 * s, 1.2 * s], 0.25);
      for (const side of [-1, 1]) bell(k, [side * 0.8 * s, 2.0 * s, 2.7 * s], 0.55 * s, f.live);
    },
  },
};

const HEADS: Record<MechDesign, Head> = {
  /** A low armoured head sunk between the shoulders, one red slit across it. */
  bulwark: {
    pivot: [0, 4.5, -0.4],
    build(f, o) {
      const { k, s } = f;
      block(k, C.gunmetal, o(0, 5.0, -0.4), [1.6 * s, 1.0 * s, 1.5 * s], 0.35);
      lamp(k, L.red, o(0, 5.05, -1.16), [1.2 * s, 0.12 * s, 0.02]);
    },
  },
  /** A tall narrow head with three lenses in a triangle. */
  longbow: {
    pivot: [0, 4.6, -0.2],
    build(f, o) {
      const { k, s } = f;
      block(k, C.gunmetal, o(0, 5.25, -0.2), [1.0 * s, 1.4 * s, 1.3 * s], 0.3);
      for (const [dx, dy] of [[-0.22, 0.2], [0.22, 0.2], [0, -0.18]]) k.cyl('glow', L.cool, o(dx, 5.3 + dy, -0.86), 0.17 * s, 0.04, 'z', 10);
      k.box('glow', L.cool, o(0, 5.3, 0.46), [0.6 * s, 0.1 * s, 0.02]);
    },
  },
  /** Floods and a beacon bar where a head would be. */
  stevedore: {
    pivot: [0, 4.6, -0.4],
    build(f, o) {
      const { k, s } = f;
      k.tint = 0;
      for (let i = 0; i < 4; i++) lamp(k, LX.white, o((i - 1.5) * 0.55, 4.95, -1.0), [0.4 * s, 0.3 * s, 0.05], i === 1 && k.roll(0.5) ? k.failing() : 0);
      k.box('paint', C.gunmetal, o(0, 4.85, -0.4), [2.6 * s, 0.5 * s, 1.4 * s]);
      for (const side of [-1, 1]) k.lamp(o(side * 1.0, 5.2, -0.4), side > 0 ? 1 : 2, 0.3 * s);
      k.tint = f.tint;
    },
  },
  /** A helm with a narrow visor, and one blade of a crest swept back. */
  warden: {
    pivot: [0, 4.9, -0.1],
    build(f, o) {
      const { k, s, paint } = f;
      block(k, dim(paint, 0.9), o(0, 5.55, -0.1), [1.1 * s, 1.3 * s, 1.4 * s], 0.35);
      k.tint = 0;
      k.box('glow', L.screen, o(0, 5.55, -0.81), [0.9 * s, 0.18 * s, 0.02]);
      k.box('glow', L.screen, o(0, 5.55, 0.61), [0.6 * s, 0.1 * s, 0.02]);
      k.tint = f.tint;
      const zy = (z: number, y: number): [number, number] => {
        const p = o(0, y, z);
        return [p[2], p[1]];
      };
      k.side('paint', C.gunmetal, [zy(-0.3, 6.1), zy(0.2, 6.5), zy(1.6, 6.3), zy(1.0, 6.0)], 0.12 * s, o(0, 0, 0)[0]);
    },
  },
  /** A head sunk low and forward between the shoulders, behind a cage, two amber eyes. */
  brute: {
    pivot: [0, 3.4, -1.4],
    build(f, o) {
      const { k, s } = f;
      block(k, C.gunmetal, o(0, 3.9, -1.6), [1.6 * s, 1.2 * s, 1.4 * s], 0.3);
      for (let i = 0; i < 5; i++) k.box('metal', C.steel, o((i - 2) * 0.32, 3.9, -2.32), [0.08 * s, 1.1 * s, 0.08 * s]);
      for (const side of [-1, 1]) lamp(k, L.amber, o(side * 0.35, 4.0, -2.26), [0.3 * s, 0.16 * s, 0.02]);
    },
  },
  /** A squat dome of a head with a bar of small lights. */
  hailstorm: {
    pivot: [0, 4.0, -0.3],
    build(f, o) {
      const { k, s } = f;
      k.sphere('paint', C.gunmetal, o(0, 4.6, -0.3), [1.8 * s, 1.3 * s, 1.8 * s]);
      for (let i = 0; i < 5; i++) lamp(k, L.green, o((i - 2) * 0.24, 4.65, -1.18), [0.14 * s, 0.1 * s, 0.02], i === 3 ? k.failing() : 0);
    },
  },
};

const SHOULDERS: Record<MechDesign, Shoulder> = {
  /** Square pauldrons, tipped out, a reflective band round each, on a shoulder joint. */
  bulwark: {
    sh: [3.1, 3.9],
    build(f, side, o) {
      const { k, s, paint } = f;
      k.cyl('metal', C.gunmetal, o(3.1, 3.9, 0), 0.8 * s, 1.0 * s, 'x', 12);
      block(k, paint, o(3.5, 4.4, 0), [2.4 * s, 1.7 * s, 2.8 * s], 0.22, [0, 0, side * -0.22]);
      k.box('glow', LX.reflectRed, o(3.5, 4.4, -1.42), [2.0 * s, 0.25 * s, 0.02], [0, 0, side * -0.22]);
    },
  },
  /** Rounded layered pauldrons. */
  longbow: {
    sh: [2.7, 3.9],
    build(f, side, o) {
      const { k, s, paint } = f;
      k.put('paint', paint, cylGeo(14), o(3.0, 4.3, 0), [1.9 * s, 2.6 * s, 1.6 * s], [Math.PI / 2, 0, side * 0.5]);
      k.put('paint', dim(paint, 0.85), cylGeo(14), o(3.2, 3.6, 0), [1.7 * s, 2.4 * s, 1.3 * s], [Math.PI / 2, 0, side * 0.7]);
    },
  },
  /** Round shoulders with a sooty exhaust stack up from each. */
  stevedore: {
    sh: [2.8, 3.9],
    build(f, _side, o) {
      const { k, s, paint } = f;
      k.sphere('paint', dim(paint, 0.85), o(3.0, 4.1, 0), [2.4 * s, 2.2 * s, 2.6 * s]);
      k.cyl('metal', C.gunmetal, o(3.2, 6.0, 0.8), 0.28 * s, 2.4 * s, 'y', 10);
      k.cyl('metal', C.dark, o(3.2, 7.25, 0.8), 0.32 * s, 0.2 * s, 'y', 10);
    },
  },
  /** Three pauldron plates, stacked and tipped down over the arm, a lit edge along each. */
  warden: {
    sh: [2.6, 4.0],
    build(f, side, o) {
      const { k, s, paint } = f;
      for (let i = 0; i < 3; i++) {
        const at = o(3.0 + i * 0.25, 4.7 - i * 0.55, 0);
        const rot: V3 = [0, 0, side * -(0.35 + i * 0.1)];
        block(k, i === 1 ? dim(paint, 0.8) : paint, at, [(2.6 - i * 0.3) * s, 0.5 * s, (2.6 - i * 0.2) * s], 0.4, rot);
        // (Stronger at a distance: a lit edge along each plate, front and back.)
        k.tint = 0;
        for (const z of [-1, 1]) k.box('glow', i === 0 ? L.screen : LX.reflect, [at[0], at[1] - 0.1 * s, z * (1.31 - i * 0.1) * s], [(2.2 - i * 0.3) * s, 0.09 * s, 0.02], rot);
        k.tint = f.tint;
      }
    },
  },
  /** Great round shoulders with a reflective band. */
  brute: {
    sh: [3.0, 3.6],
    build(f, _side, o) {
      const { k, s, paint } = f;
      k.sphere('paint', paint, o(3.2, 4.0, 0.1), [3.0 * s, 2.6 * s, 3.0 * s]);
      k.tint = 0;
      k.box('glow', LX.reflect, o(3.2, 4.0, -1.45), [2.2 * s, 0.2 * s, 0.02]);
      k.tint = f.tint;
    },
  },
  /**
   * A launcher box on each shoulder, a grid of tubes facing up the road, their caps lit red; each elevates to fire and
   * comes down again, about its back edge, the two in turn.
   */
  hailstorm: {
    sh: [2.7, 3.5],
    build(f, side, o) {
      const { k, s, paint } = f;
      arm(f, 'mechElevate', o(3.0, 4.0, 1.7), side, () => {
        block(k, dim(paint, 0.9), o(3.0, 5.0, 0.2), [2.4 * s, 2.0 * s, 3.0 * s], 0.15);
        k.tint = 0;
        for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
          const c = o(3.0, 5.0 + (j - 1) * 0.55, 0);
          k.cyl('metal', C.dark, [c[0] + (i - 1) * 0.65 * s, c[1], -1.31 * s], 0.22 * s, 0.03, 'z', 8);
          if ((i + j + (side > 0 ? 1 : 0)) % 2 === 0) lamp(k, L.red, [c[0] + (i - 1) * 0.65 * s, c[1], -1.33 * s], [0.18 * s, 0.18 * s, 0.01]);
        }
        k.box('glow', LX.reflect, o(3.0 + 1.21, 5.0, 0.2), [0.01, 0.2 * s, 2.6 * s]);
      });
      k.tint = f.tint;
    },
  },
};

/** An upper arm from the shoulder to the elbow, and a forearm block from the elbow to the wrist. */
function limb(f: Frame, at: V3, el: V3, wr: V3, upper: number, fore: V3, tilt: number, slot: 'paint' | 'metal' = 'paint'): void {
  f.k.beam(slot, C.gunmetal, at, el, upper * f.s, upper * f.s);
  block(f.k, f.paint, mid(el, wr), [fore[0] * f.s, fore[1] * f.s, fore[2] * f.s], 0.25, [tilt, 0, 0]);
}

const ARMS: Record<ArmKind, Arm> = {
  /** A tower shield on the forearm: tall, scarred, its lower edge high over the next lane; it shifts up and down. */
  shield: {
    sh: [3.1, 3.9],
    build(f, side, at, o) {
      const { k, s, paint } = f;
      const el = o(3.7, 1.6, -0.4);
      const wr = o(3.8, -0.8, -1.4);
      arm(f, 'mechGuard', at, side, () => {
        k.beam('paint', C.gunmetal, at, el, 0.9 * s, 0.9 * s);
        k.cyl('metal', C.gunmetal, el, 0.6 * s, 1.0 * s, 'x', 10);
        k.beam('paint', dim(paint, 0.9), el, wr, 1.3 * s, 1.4 * s);
        block(k, dim(paint, 0.8), o(4.6, 0.6, -1.0), [0.35 * s, 4.6 * s, 3.0 * s], 0.12, [0.15, 0, 0]);
        k.tint = 0;
        chevrons(k, -1.2 * s, 1.2 * s, 0, 0, 0.3 * s, 4);
        k.tint = f.tint;
        k.box('glow', LX.reflect, o(4.79, 2.4, -0.75), [0.01, 0.15 * s, 2.6 * s], [0.15, 0, 0]);
        k.tag(o(4.79, 0.6, -1.0), 2.2 * s, 1.6 * s, side < 0 ? '-x' : 'x', Math.floor(range(k.seeds, 0, 8)));
      });
    },
  },
  /** A pile driver: a huge square forearm, a ram and its spike thrust forward; it jabs and draws back. */
  piledriver: {
    sh: [3.1, 3.9],
    build(f, side, at, o) {
      const { k, s, paint } = f;
      const el = o(3.7, 1.6, -0.4);
      const wr = o(3.8, -0.8, -1.4);
      arm(f, 'mechPunch', at, side, () => {
        k.beam('paint', C.gunmetal, at, el, 0.9 * s, 0.9 * s);
        k.cyl('metal', C.gunmetal, el, 0.6 * s, 1.0 * s, 'x', 10);
        block(k, paint, mid(el, wr), [1.7 * s, 2.8 * s, 1.7 * s], 0.2, [0.4, 0, 0]);
        k.cyl('metal', C.chrome, [wr[0], wr[1] - 0.2 * s, wr[2] - 0.6 * s], 0.35 * s, 2.2 * s, 'z', 10);
        k.cyl('metal', C.steel, [wr[0], wr[1] - 0.2 * s, wr[2] - 1.9 * s], 0.35 * s, 0.6 * s, 'z', 10, 0.1);
      });
    },
  },
  /** A long rifle in hand, levelled up the road: raised to aim, held and lowered. */
  rifle: {
    sh: [2.7, 3.9],
    build(f, side, at, o) {
      const { k, s } = f;
      const el = o(3.2, 1.7, -0.6);
      const wr = o(3.2, 0.2, -2.0);
      arm(f, 'mechLevel', at, side, () => {
        limb(f, at, el, wr, 0.8, [1.3, 2.4, 1.3], 0.75);
        block(k, C.gunmetal, [wr[0], wr[1] + 0.1 * s, wr[2] - 1.0 * s], [0.7 * s, 0.9 * s, 4.0 * s], 0.3, [0, 0, 0], 'metal');
        k.cyl('metal', C.dark, [wr[0], wr[1] + 0.2 * s, wr[2] - 4.4 * s], 0.18 * s, 3.4 * s, 'z', 8);
        k.box('metal', C.dark, [wr[0], wr[1] - 0.6 * s, wr[2] - 0.6 * s], [0.4 * s, 1.0 * s, 0.6 * s], [0.3, 0, 0]);
      });
    },
  },
  /** A free arm with a fist, swinging. */
  swing: {
    sh: [2.7, 3.9],
    build(f, side, at, o) {
      const { k, s, paint } = f;
      const el = o(3.2, 1.7, -0.6);
      const wr = o(3.2, 0.2, -2.0);
      arm(f, 'mechSwing', at, side, () => {
        limb(f, at, el, wr, 0.8, [1.3, 2.4, 1.3], 0.75);
        fist(k, [wr[0], wr[1] - 0.6 * s, wr[2]], 1.0 * s, dim(paint, 0.8));
      });
    },
  },
  /** A forearm like a hydraulic press and three heavy claws, the whole arm raised and held and let down. */
  hauler: {
    sh: [2.8, 3.9],
    build: (f, side, at, o) => press(f, side, at, o, true),
  },
  /** The press arm held still, its claws snapping open and closing slowly. */
  claw: {
    sh: [2.8, 3.9],
    build: (f, side, at, o) => press(f, side, at, o, false),
  },
  /** A long blade held point down and forward, lit along its edge, swept up and slowly back. */
  blade: {
    sh: [2.6, 4.0],
    build(f, side, at, o) {
      const { k, s, paint } = f;
      const el = o(3.3, 1.6, -0.2);
      const wr = o(3.4, -0.6, -1.2);
      arm(f, 'mechSlash', at, side, () => {
        k.beam('paint', C.gunmetal, at, el, 0.75 * s, 0.75 * s);
        block(k, paint, mid(el, wr), [1.35 * s, 2.6 * s, 1.35 * s], 0.3, [0.45, 0, 0]);
        fist(k, [wr[0], wr[1] - 0.5 * s, wr[2] - 0.2 * s], 0.95 * s, dim(paint, 0.8));
        k.frame([wr[0], wr[1] - 0.5 * s, wr[2] - 0.6 * s], [-1.05, 0, 0], 1, () => {
          k.box('metal', C.steel, [0, -2.4 * s, 0], [0.15 * s, 4.6 * s, 0.7 * s]);
          k.box('glow', PLASMA, [0, -2.4 * s, -0.36 * s], [0.1 * s, 4.4 * s, 0.05]);
          k.box('glow', PLASMA, [0, -2.4 * s, 0.36 * s], [0.06 * s, 4.4 * s, 0.03]);
          k.box('metal', C.gunmetal, [0, 0, 0], [0.5 * s, 0.3 * s, 1.4 * s]);
        });
        // (The blade arm swings back, which lifts the blade's point; forward would bring it down into the next lane.)
      }, [-1, 0, 0]);
    },
  },
  /** A fist and a buckler, lifted a little. */
  buckler: {
    sh: [2.6, 4.0],
    build(f, side, at, o) {
      const { k, s, paint } = f;
      const el = o(3.3, 1.6, -0.2);
      const wr = o(3.4, -0.6, -1.2);
      arm(f, 'mechGuard', at, side, () => {
        k.beam('paint', C.gunmetal, at, el, 0.75 * s, 0.75 * s);
        block(k, paint, mid(el, wr), [1.35 * s, 2.6 * s, 1.35 * s], 0.3, [0.45, 0, 0]);
        fist(k, [wr[0], wr[1] - 0.5 * s, wr[2] - 0.2 * s], 0.95 * s, dim(paint, 0.8));
        block(k, dim(paint, 0.85), [o(4.2, 0, 0)[0], wr[1] + 0.6 * s, wr[2] + 0.2 * s], [0.3 * s, 2.4 * s, 2.0 * s], 0.35, [0.45, 0, 0]);
      }, [1, 0, 0]);
    },
  },
  /** A great tapering drum of a forearm with rams along it and a fist like a wrecking ball, raised slowly and slammed down. */
  drum: {
    sh: [3.0, 3.6],
    build(f, side, at, o) {
      const { k, s, paint } = f;
      const el = o(3.9, 1.4, -0.6);
      const wr = o(4.0, -0.1, -1.5);
      arm(f, 'mechPound', at, side, () => {
        k.beam('metal', C.gunmetal, at, el, 0.8 * s, 0.8 * s);
        k.frame(mid(el, wr), [0.4, 0, 0], 1, () => {
          k.cyl('paint', dim(paint, 0.85), [0, 0, 0], 1.1 * s, 3.0 * s, 'y', 12, 0.75);
          for (const r of [-1, 1]) k.beam('metal', C.chrome, [r * 0.9 * s, 1.2 * s, 0.6 * s], [r * 0.9 * s, -1.2 * s, 0.6 * s], 0.18 * s);
        });
        fist(k, [wr[0], wr[1] - 0.5 * s, wr[2]], 1.6 * s, C.gunmetal);
      });
    },
  },
  /** A rotary cannon for a forearm: a drum, six barrels that spin up in bursts, on its shoulder joint. */
  rotary: {
    sh: [2.7, 3.5],
    build(f, side, at, o) {
      const { k, s, paint } = f;
      const el = o(3.3, 1.5, -0.3);
      const wr = o(3.4, 0.6, -2.4);
      k.cyl('metal', C.gunmetal, at, 0.8 * s, 1.2 * s, 'x', 12);
      k.beam('paint', C.gunmetal, at, el, 0.85 * s, 0.85 * s);
      block(k, paint, mid(el, wr), [1.6 * s, 1.6 * s, 2.6 * s], 0.25, [0.35, 0, 0]);
      k.cyl('metal', C.gunmetal, [wr[0], wr[1], wr[2] - 0.3 * s], 0.6 * s, 0.6 * s, 'z', 12);
      part(f, 'mechSpin', wr, [0, 0, 1], () => {
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2;
          k.cyl('metal', C.dark, [wr[0] + Math.cos(a) * 0.35 * s, wr[1] + Math.sin(a) * 0.35 * s, wr[2] - 1.6 * s], 0.12 * s, 2.8 * s, 'z', 6);
        }
        k.cyl('metal', C.gunmetal, [wr[0], wr[1], wr[2] - 2.9 * s], 0.55 * s, 0.2 * s, 'z', 12);
      }, side > 0 ? 0.5 : 0);
    },
  },
};

/** The press arm (dock labour): `lifts` raises the whole arm (claws still), otherwise the arm holds and its claws work. */
function press(f: Frame, side: Side, at: V3, o: At, lifts: boolean): void {
  const { k, s, paint } = f;
  const el = o(3.6, 1.8, -0.4);
  const wr = o(3.8, -0.4, -1.6);
  const whole = (build: () => void): void => (lifts ? arm(f, 'mechLevel', at, side, build) : build());
  whole(() => {
    k.beam('metal', C.gunmetal, at, el, 0.8 * s, 0.8 * s);
    k.beam('metal', C.chrome, [at[0] + side * 0.5 * s, at[1] - 0.6 * s, at[2] - 0.4 * s], [el[0] + side * 0.5 * s, el[1] + 0.4 * s, el[2] - 0.2 * s], 0.2 * s);
    const m = mid(el, wr);
    block(k, paint, m, [1.9 * s, 2.8 * s, 1.9 * s], 0.2, [0.45, 0, 0]);
    k.tint = 0;
    k.box('glow', LX.reflect, [m[0] + side * 0.96 * s, m[1], m[2]], [0.01, 0.2 * s, 1.4 * s], [0.45, 0, 0]);
    k.tint = f.tint;
    for (let c = 0; c < 3; c++) {
      const a = (c - 1) * 0.55;
      const root: V3 = [wr[0] + Math.sin(a) * 0.6 * s, wr[1] - 0.4 * s, wr[2] - 0.2 * s];
      const mid2: V3 = [root[0] + Math.sin(a) * 0.4 * s, root[1] - 0.9 * s, root[2] - 0.5 * s];
      const claw = (): void => {
        k.beam('metal', C.gunmetal, root, mid2, 0.35 * s, 0.4 * s);
        k.beam('metal', C.steel, mid2, [mid2[0], mid2[1] - 0.4 * s, mid2[2] + 0.5 * s], 0.28 * s, 0.32 * s);
      };
      // Each claw opens outward from the wrist: the middle one forward, the outer ones to their sides.
      if (!lifts) part(f, 'mechPunch', root, c === 1 ? [1, 0, 0] : [0, 0, c > 1 ? 1 : -1], claw, (c * 0.3) % 1);
      else claw();
    }
  });
}

/** What rides over the shoulders, written about the artillery mech's shoulder height (3.9 modules). */
const MOUNTS: Record<MountKind, (f: Frame, o: At) => void> = {
  /** The long cannon over the right shoulder: it elevates to fire and comes down again, about the back of its housing. */
  cannon(f, o) {
    const { k, s } = f;
    arm(f, 'mechElevate', o(1.6, 4.4, 2.6), 1, () => {
      block(k, C.gunmetal, o(1.6, 5.0, 1.0), [1.3 * s, 1.3 * s, 3.4 * s], 0.25);
      k.cyl('metal', C.gunmetal, o(1.6, 5.0, -2.4), 0.42 * s, 4.0 * s, 'z', 12);
      k.cyl('metal', C.dark, o(1.6, 5.0, -4.5), 0.55 * s, 0.6 * s, 'z', 12);
      // (Stronger at a distance: bands of reflective tape round the barrel, a lamp under its muzzle, lights along its housing.)
      k.tint = 0;
      for (const z of [-1.2, -2.6, -3.9]) k.cyl('glow', z === -2.6 ? LX.reflectRed : LX.reflect, o(1.6, 5.0, z), 0.45 * s, 0.18 * s, 'z', 12);
      lamp(k, L.red, o(1.6, 4.35, -4.5), [0.25 * s, 0.12 * s, 0.25 * s], k.failing());
      for (const z of [-1, 1]) lamp(k, L.amber, o(1.6 + z * 0.66, 5.0, 1.0), [0.02, 0.2 * s, 2.6 * s]);
      k.box('glow', LX.reflectRed, o(1.6, 5.66, 0.4), [1.0 * s, 0.02, 0.25 * s]);
    });
    k.tint = f.tint;
  },
  /** A sensor mast over the left shoulder, its dish hunting about like a second head. */
  mast(f, o) {
    const { k, s } = f;
    k.beam('metal', C.steel, o(-1.4, 4.4, 1.6), o(-1.4, 7.0, 1.6), 0.14 * s);
    head(f, o(-1.4, 6.6, 1.6), () => {
      k.put('metal', C.steel, cylGeo(14, 0.5, 0.5), o(-1.4, 6.6, 1.5), [2.2 * s, 0.12 * s, 2.2 * s], [Math.PI / 2 - 0.4, 0, 0]);
      lamp(k, L.red, o(-1.4, 7.1, 1.6), [0.2 * s, 0.2 * s, 0.2 * s], k.failing());
    });
  },
};

/**
 * A mech as parts: whose body, head and pauldrons, its two arms (left, right as it faces) and what it carries over its
 * shoulders. The six designs are presets (`PRESETS`); the generator (`linePlan`) swaps parts between them.
 */
export interface MechPlan {
  body: MechDesign;
  head: MechDesign;
  shoulder: MechDesign;
  arms: [ArmKind, ArmKind];
  mounts: MountKind[];
  /**
   * what it stands on: legs (its design's own), or a tracked base (Ed, 2026-12-10: "tracks go on mechs that stand
   * still"), only ever on a mech in one lane whose feet never move (`heavyMech`)
   */
  base?: 'legs' | 'tracks';
}
export const PRESETS: Record<MechDesign, MechPlan> = {
  bulwark: { body: 'bulwark', head: 'bulwark', shoulder: 'bulwark', arms: ['shield', 'piledriver'], mounts: [] },
  longbow: { body: 'longbow', head: 'longbow', shoulder: 'longbow', arms: ['swing', 'rifle'], mounts: ['cannon', 'mast'] },
  stevedore: { body: 'stevedore', head: 'stevedore', shoulder: 'stevedore', arms: ['hauler', 'claw'], mounts: [] },
  warden: { body: 'warden', head: 'warden', shoulder: 'warden', arms: ['buckler', 'blade'], mounts: [] },
  brute: { body: 'brute', head: 'brute', shoulder: 'brute', arms: ['drum', 'drum'], mounts: [] },
  hailstorm: { body: 'hailstorm', head: 'hailstorm', shoulder: 'hailstorm', arms: ['rotary', 'rotary'], mounts: [] },
};

/**
 * The least height (model units) at which each body can carry each arm in the line class; every other pair fits from
 * 10 units up (the least tested). Every arm hangs from the shoulder, and below 2.0 units (2.5 m drawn) nothing of a
 * mech may leave its lane at any moment of its motion: the long blade fits only on the escort's high shoulders, the
 * demolition mech's low hunched shoulders take only short arms. Measured by building each pair moving, to 0.1 units,
 * plus 0.1 (test/mechParts.test.ts checks every pair the generator can make, at the line's smallest and a titan's).
 */
const NEVER = Infinity;
const ARM_NEED: Record<MechDesign, Partial<Record<ArmKind, number>>> = {
  bulwark: { blade: NEVER },
  longbow: { blade: NEVER },
  stevedore: { blade: NEVER },
  warden: { blade: 11.8 },
  brute: { shield: 12.8, piledriver: 13.1, rifle: 10.9, drum: 11.9, hauler: NEVER, claw: NEVER, blade: NEVER, buckler: NEVER },
  hailstorm: { hauler: 10.5, claw: 10.7, blade: NEVER },
};
/** The arms a body can carry at height `H`. */
export const armsFor = (body: MechDesign, H: number): ArmKind[] => ARM_KINDS.filter((a) => (ARM_NEED[body][a] ?? 0) <= H);

/**
 * A line mech (Ed, 2026-12-10, question 567: "a modular mech generator"; the line class, 101 to 199): a design's body
 * with, from the build's dice, now and then another design's head (about two in five) or pauldrons (one in three),
 * one arm swapped for another (two in five) or both made a matching pair (one in six), and the artillery mech's
 * cannon or sensor mast over its shoulders (one in four, not over missile launchers), and only arms that fit at its
 * height `H` (`armsFor`). The design keeps its body,
 * stance, skirt and backpack, so it is still known at a glance; the swaps make a group of them each its own.
 */
export function linePlan(design: MechDesign, rng: Rng, H: number): MechPlan {
  const p: MechPlan = { ...PRESETS[design], arms: [...PRESETS[design].arms], mounts: [...PRESETS[design].mounts] };
  const others = MECH_DESIGNS.filter((d) => d !== design);
  const fits = armsFor(design, H);
  if (range(rng, 0, 1) < 0.4) p.head = pick(rng, others);
  if (range(rng, 0, 1) < 0.33) p.shoulder = pick(rng, others);
  const r = range(rng, 0, 1);
  if (r < 0.4) {
    const side = range(rng, 0, 1) < 0.5 ? 0 : 1;
    p.arms[side] = pick(rng, fits.filter((a) => a !== p.arms[side]));
  } else if (r < 0.57) {
    const a = pick(rng, fits);
    p.arms = [a, a];
  }
  // An arm too long for a mech this small (the escort's blade, the demolition mech's fists, below a titan's height)
  // is swapped for one that fits.
  for (const side of [0, 1]) if (!fits.includes(p.arms[side])) p.arms[side] = pick(rng, fits);
  if (range(rng, 0, 1) < 0.25) p.mounts = pick(rng, [['cannon'], ['mast'], ['cannon', 'mast']] as MountKind[][]);
  // (Missile launchers stand where the cannon and mast would.)
  if (p.shoulder === 'hailstorm') p.mounts = [];
  // Now and then a tracked base instead of legs (drawn last, so every other swap is as it was).
  if (range(rng, 0, 1) < MECH_TRACKS) p.base = 'tracks';
  // A plan that came out as its design's own is left so: no swap is the preset.
  return p;
}

/** the share of line mechs on a tracked base (`linePlan`) */
export const MECH_TRACKS = 0.3;

/** A plan's name, for the garage: the design, then what it borrows. */
export function planName(p: MechPlan): string {
  const own = PRESETS[p.body];
  const name = (d: MechDesign) => MECH_NAMES[d].split(' ')[0];
  const bits: string[] = [];
  if (p.head !== own.head) bits.push(`${name(p.head)} head`);
  if (p.shoulder !== own.shoulder) bits.push(`${name(p.shoulder)} pauldrons`);
  if (p.arms[0] !== own.arms[0] || p.arms[1] !== own.arms[1]) bits.push(`${p.arms[0]} + ${p.arms[1]}`);
  if (p.mounts.join() !== own.mounts.join()) bits.push(p.mounts.length ? p.mounts.join(' + ') : 'no mounts');
  if (p.base === 'tracks') bits.push('on tracks');
  return bits.length ? `${name(p.body)}: ${bits.join(', ')}` : name(p.body);
}

/** Build a mech's torso, head, pauldrons, arms, mounts and backpack from its plan, about the waist in the torso's frame. */
function upper(f: Frame, plan: MechPlan): void {
  const { s } = f;
  const body = BODIES[plan.body];
  body.chest(f);
  const h = HEADS[plan.head];
  const n = body.neck;
  const ho: At = (x, y, z) => [(n[0] + x - h.pivot[0]) * s, (n[1] + y - h.pivot[1]) * s, (n[2] + z - h.pivot[2]) * s];
  head(f, [n[0] * s, n[1] * s, n[2] * s], () => h.build(f, ho));
  for (const side of [-1, 1] as Side[]) {
    // A part written about its own design's shoulder `a`, put on this body's shoulder.
    const at = (a: [number, number]): At => (x, y, z) => [side * (body.sh[0] + x - a[0]) * s, (body.sh[1] + y - a[1]) * s, z * s];
    const sh = SHOULDERS[plan.shoulder];
    sh.build(f, side, at(sh.sh));
    const a = ARMS[plan.arms[side < 0 ? 0 : 1]];
    a.build(f, side, [side * body.sh[0] * s, body.sh[1] * s, 0], at(a.sh));
  }
  const mo: At = (x, y, z) => [x * s, (y - 3.9 + body.sh[1]) * s, z * s];
  for (const m of plan.mounts) MOUNTS[m](f, mo);
  body.back(f);
}

/** Each design's hip skirt. */
const SKIRT: Record<MechDesign, (f: Frame, hipY: number) => void> = {
  bulwark: (f, y) => skirtPlates(f, y, 1.6, 1.25),
  longbow: (f, y) => skirtPlates(f, y, 1.3, 1.15, dim(f.paint, 0.85).getHex()),
  stevedore: (f, y) => f.k.box('paint', C.gunmetal, [0, y - 0.2 * f.s, 0], [2.4 * f.s, 0.8 * f.s, 2.0 * f.s]),
  warden: (f, y) => skirtPlates(f, y, 2.2, 1.3),
  brute: (f, y) => skirtPlates(f, y, 1.2, 1.2, C.gunmetal),
  hailstorm: (f, y) => skirtPlates(f, y, 1.4, 1.3),
};

const GUN_ARMS: readonly ArmKind[] = ['rifle', 'rotary'];
/** Whether a mech built to a plan fights with guns (duels.ts): a rifle or rotary arm, the shoulder cannon, or missile launchers. */
export const plansGun = (p: MechPlan): boolean => p.arms.some((a) => GUN_ARMS.includes(a)) || p.mounts.includes('cannon') || p.shoulder === 'hailstorm';

/** How each design stands: hip height (of H), leg thickness (modules), forward lean of the torso (radians). */
/**
 * The share of one-lane mechs of each design standing sideways (`lowerBody`): more of the bulky ones (Ed, 2026-12-10).
 * `?sideways=1` (or 0, or a share) stands every one-lane mech that can so, for review.
 */
export const SIDEWAYS: Record<MechDesign, number> = { bulwark: 0.45, longbow: 0.25, stevedore: 0.45, warden: 0.2, brute: 0.5, hailstorm: 0.35 };
const SIDEWAYS_ALL = ((p) => (p === null || p === '' ? null : Number(p)))(PREVIEW_PARAMS?.get('sideways') ?? null);
/** Whether a one-lane mech stands sideways, by its own dice (the kit's), `share` of them. */
export function sidewaysBy(k: Kit, design: MechDesign | number): boolean {
  const share = SIDEWAYS_ALL ?? (typeof design === 'number' ? design : SIDEWAYS[design]);
  return range(k.seeds, 0, 1) < share;
}
const STANCE: Record<MechDesign, { hip: number; leg: number; lean: number }> = {
  bulwark: { hip: 0.4, leg: 1.2, lean: 0.08 },
  longbow: { hip: 0.42, leg: 1.0, lean: 0.05 },
  stevedore: { hip: 0.38, leg: 1.25, lean: 0.06 },
  warden: { hip: 0.44, leg: 0.95, lean: 0.03 },
  brute: { hip: 0.36, leg: 1.3, lean: 0.3 },
  hailstorm: { hip: 0.38, leg: 1.25, lean: 0.05 },
};

/**
 * A heavy mech of a design, `H` tall, standing in its lane at `cx`. `toward` turns it to face you. `faction` dresses it
 * in a livery; `dress` puts a pattern and colour set (camo.ts) on it outright.
 * Builds: 0 as found, 1 another pose (the torso turned further), 2 burning (still, a fire in it). `foot` (striding only):
 * the foot over the lane on that side of the road (-1 the left, 1 the right, as you look up the road) moves as you approach.
 */
export function heavyMech(k: Kit, rng: Rng, spec: HeavySpec): MachineBuilt {
  const { H, b, design, cx = 0, toward = false, wide = 0, foot, faction, dress, plan } = spec;
  const look = faction ? FACTIONS[faction] : null;
  const paint = pick(rng, look && look.paints.length ? look.paints : PAINTS[design]);
  const s = H / 12;
  const st = STANCE[design];
  const hipY = H * st.hip;
  const f: Frame = { k, s, paint, b, live: b !== 2, moves: true, hurt: b === 2, pose: b === 1 ? 0.35 : 0, tint: look ? look.tint : 0.6, toward, foot: foot && { side: toward ? (-foot.side as -1 | 1) : foot.side, stomp: foot.stomp } };
  k.trim = look ? look.trim : 0.5;
  k.tint = f.tint;
  if (look) livery(k, look, s, rng);
  // A pattern and colour set chosen outright (the garage's sheet of them).
  if (dress) k.camo = packCamo(dress.pattern, dress.set, s, Math.floor(range(rng, 0, 8)));
  // Standing sideways, by its dice (Ed, 2026-12-10: "If single lane mechs facing forward can't fit substantial legs,
  // they can stand sideways and be wider that way"): its legs turned a quarter round under its torso, one lane only.
  const sideways = !wide && !foot && !dress && plan?.base !== 'tracks' && sidewaysBy(k, design);
  k.frame([cx, 0, 0], [0, toward ? Math.PI : 0, 0], 1, () => {
    if (plan?.base === 'tracks' && !wide && !f.foot) trackedBase(f, hipY, (y) => SKIRT[design](f, y));
    else lowerBody(f, hipY, st.leg, (y) => SKIRT[design](f, y), wide, sideways);
    const waist: V3 = [0, hipY + 0.6 * s, 0];
    // The torso twists, rolls with its weight and dips as each foot lands; its head and arms move on it.
    // A live one can fight a neighbour (duels.ts): it turns about its waist, faces up its own front, is hit in the chest,
    // and shoots from its shoulder (the gunners) or lands its blows a long arm's reach before it.
    const gun = plansGun(plan ?? PRESETS[design]);
    if (b !== 2) k.fightAs('mech', gun).mark('pivot', waist);
    part(f, outer(f, 'mechTorso'), waist, null, () => k.frame(waist, [-st.lean, b === 1 ? 0.35 : 0, 0], 1, () => {
      k.markFront([0, 0, -1]).mark('chest', [0, 2.8 * s, -0.6 * s]).mark('muzzle', gun ? [2.9 * s, 4.9 * s, -1.6 * s] : [3.4 * s, 2.0 * s, -2.6 * s]);
      upper(f, plan ?? PRESETS[design]);
      if (faction) factionMarks(f, faction, rng);
    }));
    k.tint = 0;
    if (b === 2) fire(k, [0.4 * s, hipY + 3.4 * s, -0.4 * s], 1.4 * s);
  });
  k.trim = 1;
  k.tint = 0;
  k.recolour = null;
  k.camo = 0;
  // (Its masts and stacks reach a little over H: test/mechs.test.ts checks nothing is drawn above `top`.)
  return { top: H * 1.15, debris: paint, light: b === 2 ? LX.ember.clone() : undefined, lightPower: 50 };
}

/**
 * A scout mech (Ed, 2026-12-10, question 567: the scout class, 37 to 97, "small digitigrade biped, open frame,
 * cockpit pod"; it replaces the delivery mech and the light mechs), `H` tall, in its lane at `cx`: two reverse-jointed
 * legs (hip, a knee forward, a high heel behind, long feet with three toes and a spur), a rounded cockpit pod with lit
 * glazing and a pilot inside, an open frame of tubes round it, a weapon pod either side (a rocket pod, a twin gun), a
 * sensor on top that scans and follows the riders, an engine and thruster behind, a whip antenna. Below 2.0 units its
 * legs and feet keep to the lane, set apart so they close it between them, and now and then it stands among supply
 * crates, rubble, a crushed car, a barricade or a fallen lamppost (`standAmong`). It moves as they do (motion.ts): steps or shifts its weight, its pod twists and turns to
 * the riders, its weapon pods lift. Builds: 0 as found, 1 another pose, 2 burning. `toward` turns it to face you.
 */
export function scoutMech(k: Kit, rng: Rng, spec: MechSpec): MachineBuilt {
  const { H, b, cx = 0, toward = false, faction } = spec;
  const look = faction ? FACTIONS[faction] : null;
  const paint = pick(rng, look && look.paints.length ? look.paints : [MACHINE.mineYellow, FADED.sage, MACHINE.warGrey, FADED.teal, OLIVE]);
  const s = H / 8;
  const hipY = H * 0.5;
  const f: Frame = { k, s, paint, b, live: b !== 2, moves: true, hurt: b === 2, pose: b === 1 ? 0.35 : 0, tint: look ? look.tint : 0.6, toward };
  k.trim = look ? look.trim : 0.5;
  k.tint = f.tint;
  if (look) livery(k, look, s, rng);
  // (its feet set apart across the lane whatever its size: the lane is the same width)
  const lx = 0.48;
  k.frame([cx, 0, 0], [0, toward ? Math.PI : 0, 0], 1, () => {
    for (const side of [-1, 1]) {
      const x = side * lx;
      const z = side * 0.9 * s;
      const hip: V3 = [side * 0.85 * s, hipY, z * 0.4];
      const knee: V3 = [x, Math.max(hipY - 1.5 * s, CLEAR + 0.15), z - 1.2 * s];
      const heel: V3 = [x, Math.max(1.0 * s, 0.7), z + 0.9 * s];
      const ball: V3 = [x, 0.25 * s, z - 0.2 * s];
      part(f, outer(f, 'mechLeg'), hip, null, () => part(f, 'mechStep', hip, [1, 0, 0], () => {
        // The hip joint, a thigh forward to the knee, a long shin back to the heel, the foot down to the toes.
        k.cyl('metal', C.gunmetal, hip, 0.62 * s, 1.0 * s, 'x', 12);
        k.beam('paint', paint, hip, knee, 1.0 * s, 1.15 * s);
        block(k, dim(paint, 0.85), [knee[0], knee[1] + 0.15 * s, knee[2] - 0.35 * s], [Math.min(0.75 * s, 0.75), 0.9 * s, 0.5 * s], 0.25, [0.3, 0, 0]);
        k.beam('paint', dim(paint, 0.9), knee, heel, Math.min(0.75 * s, 0.75), 0.8 * s);
        k.beam('metal', C.chrome, [knee[0], knee[1] - 0.3 * s, knee[2] + 0.35 * s], [heel[0], heel[1] + 0.4 * s, heel[2] - 0.1 * s], 0.14 * s);
        k.cyl('metal', C.gunmetal, heel, 0.4 * s, Math.min(0.75 * s, 0.6), 'x', 10);
        k.beam('metal', C.gunmetal, heel, ball, Math.min(0.55 * s, 0.55), 0.55 * s);
        // Three toes splayed forward and a spur behind, all in the lane.
        for (const t of [-1, 0, 1]) k.beam('paint', C.dark, ball, [x + t * 0.3, 0.05, ball[2] - 1.1 * s], 0.24, 0.2 * s);
        k.beam('paint', C.dark, ball, [x, 0.05, ball[2] + 0.8 * s], Math.min(0.2 * s, 0.22), 0.18 * s);
        k.box('glow', LX.reflect, [x + side * Math.min(0.29 * s, 0.3), heel[1], heel[2]], [0.01, 0.12 * s, 0.5 * s]);
      }, side > 0 ? 0.5 : 0));
    }
    // The hip block. Nothing stood among (Ed, 2026-12-12, in the workshop: "remove the concrete block at the feet"):
    // its feet set apart close the lane.
    part(f, outer(f, 'mechPelvis'), [0, hipY + 0.4 * s, 0], null, () => block(k, C.gunmetal, [0, hipY + 0.1 * s, 0], [2.0 * s, 0.9 * s, 1.6 * s], 0.25));
    const waist: V3 = [0, hipY + 0.5 * s, 0];
    // A live one can fight a neighbour (duels.ts) as the heavy mechs do: it turns about its waist, faces up its own
    // front, is hit in its pod, and shoots from its twin gun.
    if (b !== 2) k.fightAs('mech', true).mark('pivot', waist);
    part(f, outer(f, 'mechTorso'), waist, null, () => k.frame(waist, [-0.04, b === 1 ? 0.35 : 0, 0], 1, () => {
      k.markFront([0, 0, -1]).mark('chest', [0, 1.1 * s, -0.4 * s]).mark('muzzle', [2.2 * s, 0.9 * s, -2.5 * s]);
      // The cockpit pod: a rounded hull, its glazing lit, a pilot's shape inside, an armoured brow.
      k.put('paint', paint, SPHERE, [0, 1.1 * s, -0.2 * s], [2.6 * s, 2.0 * s, 3.0 * s]);
      k.put('metal', C.glass, SPHERE, [0, 1.35 * s, -1.05 * s], [1.7 * s, 1.0 * s, 1.5 * s]);
      k.tint = 0;
      k.box('glow', L.window, [0, 1.2 * s, -1.55 * s], [0.9 * s, 0.25 * s, 0.02]);
      k.box('paint', C.dark, [0.15 * s, 1.45 * s, -1.2 * s], [0.35 * s, 0.6 * s, 0.35 * s]);
      if (look) lamp(k, look.light, [0, 1.95 * s, -1.0 * s], [1.0 * s, 0.07 * s, 0.4 * s]);
      k.tint = f.tint;
      block(k, dim(paint, 0.8), [0, 2.0 * s, -0.4 * s], [1.9 * s, 0.35 * s, 1.8 * s], 0.3, [0.12, 0, 0]);
      // The open frame: a roll cage of tubes round the pod, from the hip block up and over.
      for (const side of [-1, 1]) {
        k.beam('metal', C.gunmetal, [side * 0.8 * s, -0.4 * s, 0.4 * s], [side * 1.45 * s, 1.0 * s, 0.2 * s], 0.16 * s);
        k.beam('metal', C.gunmetal, [side * 1.45 * s, 1.0 * s, 0.2 * s], [side * 0.9 * s, 2.2 * s, 0.3 * s], 0.16 * s);
        k.beam('metal', C.gunmetal, [side * 1.45 * s, 1.0 * s, 0.2 * s], [side * 1.2 * s, 0.9 * s, -1.7 * s], 0.14 * s);
        // Headlamps under the chin.
        lamp(k, LX.white, [side * 0.55 * s, 0.35 * s, -1.6 * s], [0.3 * s, 0.18 * s, 0.05], side > 0 && k.roll(0.4) ? k.failing() : 0);
        // A weapon pod either side on a short arm, lifted to aim and lowered: a rocket pod (left), a twin gun (right).
        const sh: V3 = [side * 1.5 * s, 1.0 * s, 0];
        arm(f, 'mechLevel', sh, side, () => {
          k.beam('metal', C.gunmetal, sh, [side * 2.0 * s, 0.9 * s, -0.2 * s], 0.3 * s);
          if (side < 0) {
            block(k, dim(paint, 0.9), [side * 2.2 * s, 0.9 * s, -0.5 * s], [0.9 * s, 0.9 * s, 1.6 * s], 0.2);
            k.tint = 0;
            for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) lamp(k, L.red, [side * 2.2 * s + (i - 0.5) * 0.4 * s, 0.9 * s + (j - 0.5) * 0.4 * s, -1.31 * s], [0.16 * s, 0.16 * s, 0.01]);
            k.tint = f.tint;
          } else {
            k.box('metal', C.gunmetal, [side * 2.2 * s, 0.9 * s, -0.3 * s], [0.6 * s, 0.6 * s, 1.0 * s]);
            for (const dy of [-0.13, 0.13]) k.cyl('metal', C.dark, [side * 2.2 * s, (0.9 + dy) * s, -1.6 * s], 0.08 * s, 1.8 * s, 'z', 6);
          }
        });
      }
      // A sensor on top that scans, and follows the riders when they are in front.
      head(f, [0, 2.2 * s, -0.2 * s], () => {
        k.cyl('metal', C.gunmetal, [0, 2.4 * s, -0.2 * s], 0.35 * s, 0.4 * s, 'y', 10);
        k.box('paint', C.gunmetal, [0, 2.7 * s, -0.3 * s], [0.9 * s, 0.35 * s, 0.6 * s]);
        lamp(k, L.cool, [0, 2.7 * s, -0.61 * s], [0.6 * s, 0.1 * s, 0.02]);
      });
      // The engine behind: a block with a thruster bell and fins, a whip antenna with a lamp.
      block(k, dim(paint, 0.7), [0, 0.9 * s, 1.5 * s], [1.6 * s, 1.3 * s, 1.0 * s], 0.25);
      bell(k, [0, 0.8 * s, 2.0 * s], 0.45 * s, f.live);
      for (let i = 0; i < 3; i++) k.box('metal', C.gunmetal, [(i - 1) * 0.45 * s, 1.65 * s, 1.5 * s], [0.08 * s, 0.4 * s, 0.9 * s]);
      k.cyl('metal', C.steel, [-0.6 * s, 2.9 * s, 1.3 * s], 0.03 * s, 2.4 * s, 'y', 5);
      lamp(k, L.red, [-0.6 * s, 4.1 * s, 1.3 * s], [0.12 * s, 0.12 * s, 0.12 * s], k.failing());
      k.tint = 0;
      if (b === 2) fire(k, [0.3 * s, 1.6 * s, 0.6 * s], 1.0 * s);
    }));
  });
  k.trim = 1;
  k.tint = 0;
  k.recolour = null;
  k.camo = 0;
  return { top: H * 1.15, debris: paint, light: b === 2 ? LX.ember.clone() : undefined, lightPower: 40 };
}

/**
 * A siege mech (Ed, 2026-12-10, question 567: the siege class, "low, broad, four legs, slung hull"; the two- and
 * three-lane pieces and the ones whose foot stomps down or lifts as you approach), `H` tall, across the lanes either
 * side of `cx`, `wide` from the middle to each outer lane's centre: a long armoured hull slung low between four legs,
 * the knees up and out over it and the feet down into the lanes, each lane's front and back feet set apart across it so
 * they close it between them (the redesign pass, 2026-12-10: no skirts), a turret on the hull with a long siege gun
 * that lifts and a sensor head; a standing one's lanes may hold what it stands among (`standAmong`), and a three-lane
 * one's middle lane always does. With a moving `foot`, both legs on that side stomp down or lift together (read from
 * behind as the near leg rises), and a dark shadow lies on that lane where the feet come down. Below 2.0 units its feet keep to their lanes. Builds: 0 as found, 1 another pose,
 * 2 burning. `toward` turns it to face you.
 */
export function siegeMech(k: Kit, rng: Rng, spec: LanesSpec & { middle?: boolean }): MachineBuilt {
  const { H, b, cx, wide, toward = false, foot, faction, middle = false, walk = false, tracks = false } = spec;
  const look = faction ? FACTIONS[faction] : null;
  const paint = pick(rng, look && look.paints.length ? look.paints : [MACHINE.warGrey, OLIVE, FADED.rustBrown, MACHINE.sand, MACHINE.navy]);
  const s = H / 8;
  const hullY = H * 0.42;
  const f: Frame = { k, s, paint, b, live: b !== 2, moves: true, hurt: b === 2, pose: b === 1 ? 0.35 : 0, tint: look ? look.tint : 0.6, toward, foot: foot && { side: toward ? (-foot.side as -1 | 1) : foot.side, stomp: foot.stomp } };
  k.trim = look ? look.trim : 0.5;
  k.tint = f.tint;
  if (look) livery(k, look, s, rng);
  const fs = f.foot ? f.foot.side : 0;
  const halfHull = wide + 1.0 * s;
  // (the front and back feet set apart across the lane, so from behind the legs and feet close it between them)
  const spread = Math.min(0.42, 0.45 * s);
  // (its front and back feet within its hit-box along the road, however big it is drawn: a colossus's hull outgrows it)
  const footZ = Math.min(2.6 * s, 6.0);
  // On tracks (Ed, 2026-12-10: "These look much better with 2 and 3 lane ones"): only a standing one over two lanes (a
  // three-lane siege's middle lane is blocked in the rules, and three-lane treads leave the middle empty: Ed, "With
  // three lane tread mechs, the centre lane is empty").
  const tracked = tracks && !f.foot && !walk && !middle;
  k.frame([cx, 0, 0], [0, toward ? Math.PI : 0, 0], 1, () => {
    if (tracked) laneTracks(k, [-wide, wide], 0, hullY + 0.1 * s, -Math.min(3.6 * s, 6.0), Math.min(2.8 * s, 5.0), 0.3 * s, s);
    // Four legs: from the hull's flank up to a knee above and outside it, and down into the lane to a shaped foot.
    if (!tracked) for (const side of [-1, 1]) for (const zf of [-1, 1]) {
      const lx = side * wide + zf * side * spread;
      const z = zf * footZ;
      const hip: V3 = [side * (halfHull - 0.3 * s), hullY + 0.6 * s, z];
      const knee: V3 = [side * (halfHull + 1.3 * s), hullY + 1.5 * s, z];
      // The shin's thick end kept above the clearance, the ankle below it no wider than the lane allows.
      const ankle: V3 = [lx, CLEAR + 0.2 + 0.85 * s, z];
      // Walking (tuning.mechWalk): the moving foot's legs step with its beat, the other side's between (motion.ts
      // `mechWalk`); with no moving foot, each side by turns.
      const moving: MotionKind = walk
        ? fs === side ? (f.foot!.stomp ? 'mechWalkStomp' : 'mechWalkLift') : fs ? (f.foot!.stomp ? 'mechWalkOfStomp' : 'mechWalkOfLift') : side < 0 ? 'mechWalkA' : 'mechWalkB'
        : fs === side ? (f.foot!.stomp ? 'mechFootStomp' : 'mechFootLift') : outer(f, 'mechLeg');
      part(f, moving, hip, null, () => part(f, 'mechStep', hip, [1, 0, 0], () => {
        k.cyl('metal', C.gunmetal, hip, 0.7 * s, 1.1 * s, 'x', 12);
        k.beam('paint', paint, hip, knee, 1.05 * s, 1.2 * s);
        block(k, dim(paint, 0.85), knee, [1.2 * s, 1.2 * s, 1.4 * s], 0.3);
        k.beam('paint', dim(paint, 0.9), knee, ankle, 0.95 * s, 1.05 * s);
        // (armour plates down the shin's front, chunky; above the clearance)
        block(k, dim(paint, 0.8), [(knee[0] + ankle[0]) / 2, (knee[1] + ankle[1]) / 2, (knee[2] + ankle[2]) / 2 - 0.45 * s], [0.9 * s, 1.3 * s, 0.3 * s], 0.25);
        k.beam('metal', C.chrome, [knee[0], knee[1] - 0.2 * s, knee[2] + 0.4 * s], [ankle[0], ankle[1] + 0.6 * s, ankle[2] + 0.3 * s], 0.15 * s);
        // Below the clearance only the ankle, its piston and the foot, in the lane.
        k.beam('metal', C.gunmetal, ankle, [lx, 0.45, z], Math.min(0.65 * s, 0.7), Math.min(0.75 * s, 0.85));
        k.cyl('metal', C.gunmetal, [lx, 0.5, z], Math.min(0.36 * s, 0.4), Math.min(0.75 * s, 0.75), 'x', 10);
        k.beam('metal', C.chrome, [lx, ankle[1] - 0.2, z + 0.35 * s], [lx, 0.3, z + 0.7 * s], 0.1 * s);
        shapedFoot(f, lx, z, Math.min(1.2 * s, 1.05), Math.min(2.1 * s, 2.3), side);
        // Its sole lit (the coordinator, 2026-12-10: so a raised foot reads from behind), a hair above the road.
        sole(k, [lx, 0.02, z], [Math.min(0.7 * s, 0.65), Math.min(1.2 * s, 1.3)]);
      }, ((side > 0 ? 0.5 : 0) + (zf > 0 ? 0.25 : 0)) % 1));
    }
    // No skirts (Ed, 2026-12-10, the redesign pass): its legs and feet close the lanes it blocks; a lane of a standing
    // one may hold what it stands among, and the middle lane of a three-lane one always does. A moving foot's lane has
    // the shadow where its feet come down, and nothing else (it is open while the foot is up).
    for (const side of [-1, 1]) {
      const x = side * wide;
      if (fs === side) for (const zf of [-1, 1]) k.put('paint', 0x060607, cylGeo(16), [x + zf * side * spread, 0.012, zf * footZ], [Math.min(1.3, 1.4 * s), 0.02, Math.min(2.2, 2.4 * s)]);
      else if (!fs && !walk && !tracked) standAmong(f, x, 0, 0.6);
    }
    if (middle) standAmong(f, 0, 0, 0, true);
    // The hull, slung low between the legs: a long armoured body with a sloped glacis, vents and hazard chevrons.
    part(f, outer(f, 'mechPelvis'), [0, hullY + 0.6 * s, 0], null, () => {
      block(k, paint, [0, hullY + 0.6 * s, 0], [2 * halfHull, 1.4 * s, 6.4 * s], 0.25);
      block(k, dim(paint, 0.85), [0, hullY + 0.45 * s, -3.4 * s], [2 * halfHull - 0.6 * s, 1.0 * s, 1.4 * s], 0.3, [-0.5, 0, 0]);
      k.tint = 0;
      chevrons(k, -halfHull + 0.4 * s, halfHull - 0.4 * s, hullY + 0.2 * s, 3.22 * s, 0.4 * s, 8);
      for (let i = 0; i < 4; i++) k.box('glow', L.amber, [(i - 1.5) * 0.9 * s, hullY + 1.0 * s, 3.21 * s], [0.5 * s, 0.1 * s, 0.02]);
      k.tint = f.tint;
      for (let i = 0; i < 5; i++) k.box('metal', C.gunmetal, [(i - 2) * 0.7 * s, hullY + 1.35 * s, 1.6 * s], [0.12 * s, 0.25 * s, 2.4 * s]);
      for (const side of [-1, 1]) bell(k, [side * 0.9 * s, hullY + 0.5 * s, 3.3 * s], 0.5 * s, f.live);
    });
    // Its warning beacons, over the moving foot (Ed, 2026-12-10), at the hull's front and back corners on that side.
    if (fs) for (const zf of [-1, 1]) warningBeacon(f, [fs * (halfHull - 1.0 * s), hullY + 1.3 * s, zf * 2.4 * s], 0.5 * s);
    // The turret, turning toward the riders and its foes, its long gun lifting; a sensor head beside it.
    const pivot: V3 = [0, hullY + 1.3 * s, 0.4 * s];
    if (b !== 2) k.fightAs('mech', true).mark('pivot', pivot);
    part(f, outer(f, 'mechTorso'), pivot, null, () => k.frame(pivot, [0, b === 1 ? 0.35 : 0, 0], 1, () => {
      k.markFront([0, 0, -1]).mark('chest', [0, 0.4 * s, 0]).mark('muzzle', [0, 0.6 * s, -6.2 * s]);
      block(k, dim(paint, 0.9), [0, 0.5 * s, 0], [2.6 * s, 1.1 * s, 2.8 * s], 0.3);
      arm(f, 'mechElevate', [0, 0.6 * s, -1.2 * s], 1, () => {
        k.cyl('metal', C.gunmetal, [0, 0.6 * s, -3.4 * s], 0.32 * s, 4.6 * s, 'z', 12);
        k.cyl('metal', C.dark, [0, 0.6 * s, -5.9 * s], 0.45 * s, 0.6 * s, 'z', 12);
        k.tint = 0;
        for (const z of [-2.2, -4.2]) k.cyl('glow', z === -2.2 ? LX.reflectRed : LX.reflect, [0, 0.6 * s, z * s], 0.36 * s, 0.15 * s, 'z', 12);
        k.tint = f.tint;
      });
      head(f, [1.0 * s, 1.1 * s, -0.6 * s], () => {
        k.box('paint', C.gunmetal, [1.0 * s, 1.35 * s, -0.6 * s], [0.8 * s, 0.5 * s, 0.7 * s]);
        lamp(k, look ? look.light : L.red, [1.0 * s, 1.35 * s, -0.96 * s], [0.6 * s, 0.1 * s, 0.02]);
      });
      k.cyl('metal', C.steel, [-0.9 * s, 1.9 * s, 0.8 * s], 0.03 * s, 2.0 * s, 'y', 5);
      lamp(k, L.red, [-0.9 * s, 2.9 * s, 0.8 * s], [0.1 * s, 0.1 * s, 0.1 * s], k.failing());
    }));
    k.tint = 0;
    if (b === 2) fire(k, [0.4 * s, hullY + 1.6 * s, 1.0 * s], 1.4 * s);
  });
  k.trim = 1;
  k.tint = 0;
  k.recolour = null;
  k.camo = 0;
  return { top: H * 1.15, debris: paint, light: b === 2 ? LX.ember.clone() : undefined, lightPower: 50 };
}

/**
 * A rotating warning beacon (Ed, 2026-12-10: "stomping and lifting machines just have in-character warning lights? A
 * spinning yellow hazard light for example"; then, of the first one, "The hazard beacon is a solid yellow rotating bar
 * instead of a light"): on a stomping or lifting mech, over its moving foot, lit all the while (the foot is always on
 * its cycle). Built here: a small dark housing and its yellow glass dome, lit from inside. Its light is not geometry:
 * the dome is marked (Kit.beacon) and the obstacles draw a soft beam turning from it and a flare when the beam sweeps
 * toward you (Obstacles.beaconLights), additive glow sprites that fade to their edges and hide nothing behind them.
 * `r` is the dome's radius.
 */
export function warningBeacon(f: Frame, at: V3, r: number): void {
  const k = f.k;
  const t = k.tint;
  k.cyl('metal', C.gunmetal, [at[0], at[1] + r * 0.2, at[2]], r * 1.25, r * 0.4, 'y', 10);
  k.box('metal', C.dark, [at[0], at[1] + r * 0.5, at[2]], [r * 2.2, r * 0.18, r * 2.2]);
  k.tint = 0;
  k.put('glow', BEACON_GLASS, cylGeo(12, 0.34, 0.5), [at[0], at[1] + r * 1.05, at[2]], [r * 2, r * 1.0, r * 2]);
  k.tint = t;
  k.beacon([at[0], at[1] + r * 1.05, at[2]]);
}
/** A warning beacon's glass, yellow, lit from inside. */
const BEACON_GLASS = new THREE.Color(2.2, 1.6, 0.08);

/** A foot's lit sole: a glowing plate under it, seen when the foot is raised (and as a thin lit rim when planted). */
export function sole(k: Kit, at: V3, size: [number, number]): void {
  const t = k.tint;
  k.tint = 0;
  k.box('glow', L.amber, at, [size[0], 0.03, size[1]]);
  k.tint = t;
}

/**
 * A giant mech, the fortress class (Ed, 2026-12-10, question 567: "fortress colossus, 4/5-lane mechs", and his rulings:
 * five lanes on two-lane feet with the middle open, three lanes on one-lane feet with the middle open, four on two
 * two-lane feet; the coordinator's brief: "the walking platform on pillar legs with city on its back"): a deck across all
 * `n` lanes, `H` tall overall, on a pair of pillar legs over each foot, a broad footing in the foot's lanes; on its back a
 * city (towers with lit windows, a dome, masts with red lamps, a crane) and gun turrets at the front corners, the main
 * one turning toward the riders (fight marks). Its lanes are `col` apart from x 0 (its leftmost lane). `gait` says what
 * each foot does, 3 × the left foot's + the right's (0 stays, 1 stomps, 2 lifts): a moving foot's two pillars rise
 * together, their soles lit, a shadow on those lanes. Below 2.0 units only its footings (a sole plate, toes, a heel) and
 * what a standing foot stands among (the redesign pass, 2026-12-10: no shields), each within its foot's lanes; nothing
 * under the open middle.
 * Builds: 0 as found, 1 another pose, 2 burning.
 */
export function fortressMech(k: Kit, rng: Rng, spec: FortressSpec): MachineBuilt {
  const { H, n, b, col, halfLength, faction } = spec;
  let gait = spec.gait;
  const look = faction ? FACTIONS[faction] : null;
  const paint = pick(rng, look && look.paints.length ? look.paints : [MACHINE.warGrey, OLIVE, FADED.rustBrown, MACHINE.navy, FADED.slate]);
  const s = H / 10;
  const f: Frame = { k, s, paint, b, live: b !== 2, moves: true, hurt: b === 2, pose: b === 1 ? 0.35 : 0, tint: look ? look.tint : 0.6 };
  k.trim = look ? look.trim : 0.5;
  k.tint = f.tint;
  if (look) livery(k, look, s, rng);
  const lanes = Array.from({ length: n }, (_, i) => i * col);
  const feet: number[][] = n === 3 ? [[0], [2]] : n === 4 ? [[0, 1], [2, 3]] : [[0, 1], [3, 4]];
  // Build 9: standing, every foot on tracks (Ed, 2026-12-10: "These look much better with 2 and 3 lane ones", "With
  // three lane tread mechs, the centre lane is empty"): a track unit under each lane a foot stands in, none under the
  // open middle.
  const onTracks = gait === 9;
  if (onTracks) gait = 0;
  const does = [Math.floor(gait / 3) % 3, gait % 3];
  const deckY = 0.46 * H;
  const deckT = 0.12 * H;
  const left = -1.3;
  const right = lanes[n - 1] + 1.3;
  const mid = (left + right) / 2;
  const L2 = Math.max(halfLength * 0.9, 3.2 * s);
  const legZ = L2 * 0.62;
  let top = deckY + deckT;
  // The legs, a pair over each foot (front and back), each a pillar from the deck down to a broad footing in the foot's
  // lanes; a moving foot's pair rise together.
  if (onTracks) laneTracks(k, feet.flat().map((l) => lanes[l]), (lanes[0] + lanes[n - 1]) / 2, deckY - 0.05, -Math.min(L2, halfLength * 0.95), L2 * 0.8, 0.1 * L2, s);
  if (!onTracks) feet.forEach((foot, i) => {
    const x0 = lanes[foot[0]];
    const x1 = lanes[foot[foot.length - 1]];
    const cx = (x0 + x1) / 2;
    const reach = (x1 - x0) / 2 + LANE - 0.12;
    const moving = does[i] === 1 ? 'mechFootStomp' : does[i] === 2 ? 'mechFootLift' : null;
    // Telescoping: the lower leg slides up into the sleeve when the foot rises (straight up, no swing), so nothing of it
    // shows above the deck; the shader lifts it by FOOT_RISE of its pivot's height (motion.ts), clear of 2.5 m drawn.
    const knee = Math.max(3.6, 0.36 * H);
    const lower = Math.min(2 * reach - 0.4, 1.5 * s);
    for (const zf of [-1, 1]) {
      const z = zf * legZ;
      // The sleeve: wide and armoured, from the deck down to just below the knee.
      block(k, dim(paint, 0.85), [cx, deckY - 0.04 * H, z], [Math.min(2 * reach + 0.6, 3.2 * s), 0.1 * H, 2.2 * s], 0.25);
      k.box('paint', paint, [cx, (deckY + knee - 0.6) / 2, z], [Math.min(2 * reach + 0.2, 2.4 * s), deckY - knee + 0.6, 1.8 * s]);
      k.tint = 0;
      k.box('glow', L.amber, [cx, knee - 0.3, z + zf * 0.91 * s], [Math.min(2 * reach - 0.2, 1.8 * s), 0.08, 0.02]);
      k.tint = f.tint;
      const leg = (): void => {
        // The lower leg (inside the sleeve above), the ankle and the footing, within the foot's lanes; its sole lit.
        k.box('metal', C.gunmetal, [cx, (knee - 0.3 + 0.3) / 2, z], [lower, knee - 0.6, Math.min(1.3 * s, 2.0)]);
        for (const side of [-1, 1]) k.box('metal', C.chrome, [cx + side * (lower / 2 - 0.1), (knee + 0.6) / 2, z + zf * Math.min(0.66 * s, 1.0)], [0.12, knee - 1.2, 0.12]);
        k.tint = 0;
        for (let r = 0; r < 2; r++) k.box('glow', r === 0 ? L.amber : LX.reflect, [cx, 0.8 + r * 0.5, z + zf * Math.min(0.66 * s, 1.0) + zf * 0.01], [lower - 0.3, 0.07, 0.02]);
        k.tint = f.tint;
        // The footing (the redesign pass, 2026-12-10): a low sole plate across the foot's lanes, broad toes at its front
        // (two to a lane), a heel block behind; its sole lit.
        const fl = Math.min(2.4 * s, 3.2);
        k.box('paint', C.dark, [cx, 0.14, z], [2 * reach, 0.28, fl * 0.75]);
        const toes = foot.length * 2;
        for (let t = 0; t < toes; t++) block(k, C.gunmetal, [cx - reach + (t + 0.5) * (2 * reach / toes), 0.26, z - fl * 0.42], [2 * reach / toes - 0.08, 0.5, fl * 0.3], 0.3);
        block(k, C.gunmetal, [cx, 0.3, z + fl * 0.42], [lower, 0.6, fl * 0.25], 0.3);
        sole(k, [cx, 0.02, z], [2 * reach - 0.3, Math.min(2.2 * s, 3.0)]);
      };
      if (moving) part(f, moving, [cx, knee, z], null, leg);
      else leg();
    }
    // No shields (Ed, 2026-12-10, the redesign pass): its pillars and footings close the lanes under a foot; a standing
    // foot's lanes now and then hold what it stands among; a moving foot's lanes have their shadow where it comes down.
    for (const l of foot) {
      const x = lanes[l];
      if (moving) for (const zf of [-1, 1]) k.put('paint', 0x060607, cylGeo(16), [x, 0.012, zf * legZ], [1.9, 0.02, Math.min(2.8, 2.6 * s)]);
      else standAmong(f, x, 0, 0.6);
    }
  });
  // The deck across every lane, over the riders' heads: armoured flanks, a lit edge, hazard chevrons over an open middle.
  part(f, outer(f, 'mechPelvis'), [mid, deckY + deckT / 2, 0], null, () => {
    block(k, paint, [mid, deckY + deckT / 2, 0], [right - left, deckT, 2 * L2], 0.15);
    block(k, dim(paint, 0.8), [mid, deckY + deckT * 0.35, -L2 - 0.5 * s], [right - left - 1.0, deckT * 0.7, 1.2 * s], 0.3, [-0.4, 0, 0]);
    k.tint = 0;
    for (const zf of [-1, 1]) k.box('glow', LX.reflect, [mid, deckY + 0.1, zf * (L2 + 0.01)], [right - left - 0.6, 0.08, 0.02]);
    if (n !== 4) {
      const m = lanes[n === 3 ? 1 : 2];
      chevrons(k, m - 1.1, m + 1.1, deckY + 0.25 * deckT, L2 + 0.02, 0.4 * deckT, 6);
      for (let i = 0; i < 5; i++) k.box('glow', L.amber, [m, deckY - 0.02, -L2 + ((i + 0.5) / 5) * 2 * L2], [1.6, 0.04, 0.3]);
    }
    for (let i = 0; i < n * 2; i++) k.box('glow', L.amber, [left + 0.6 + (i / (n * 2 - 1)) * (right - left - 1.2), deckY + deckT * 0.75, L2 + 0.02], [0.35 * s, 0.08 * s, 0.02]);
    k.tint = f.tint;
    // The city on its back: towers with lit windows, a dome, masts, a crane.
    const towers = 4 + n;
    for (let i = 0; i < towers; i++) {
      const tw = range(rng, 1.2, 2.2) * s;
      const td = range(rng, 1.2, 2.6) * s;
      const th = range(rng, 0.12, 0.38) * H;
      const tx = range(rng, left + tw / 2 + 0.3, right - tw / 2 - 0.3);
      const tz = range(rng, -L2 + td / 2 + 1.5 * s, L2 - td / 2 - 0.3);
      const y0 = deckY + deckT;
      k.box('paint', pick(rng, [dim(paint, 0.7), C.concrete, dim(paint, 0.5), C.gunmetal]), [tx, y0 + th / 2, tz], [tw, th, td]);
      k.tint = 0;
      const rows = Math.max(1, Math.floor(th / (0.9 * s)));
      for (let r = 0; r < rows; r++) {
        if (range(rng, 0, 1) < 0.25) continue;
        const wy = y0 + ((r + 0.6) / rows) * th * 0.92;
        for (const zf of [-1, 1]) k.box('glow', range(rng, 0, 1) < 0.15 ? L.cool : L.window, [tx, wy, tz + zf * (td / 2 + 0.01)], [tw * 0.8, 0.14 * s, 0.02], [0, 0, 0], range(rng, 0, 1) < 0.1 ? k.failing() : 0);
      }
      k.tint = f.tint;
      if (range(rng, 0, 1) < 0.45) {
        const mh = range(rng, 0.08, 0.16) * H;
        k.cyl('metal', C.steel, [tx, y0 + th + mh / 2, tz], 0.04 * s, mh, 'y', 5);
        lamp(k, L.red, [tx, y0 + th + mh, tz], [0.18 * s, 0.18 * s, 0.18 * s], k.failing());
        top = Math.max(top, y0 + th + mh + 0.1 * s);
      }
      top = Math.max(top, y0 + th);
    }
    const dx = range(rng, left + 2.5 * s, right - 2.5 * s);
    k.put('paint', dim(paint, 0.9), SPHERE, [dx, deckY + deckT, L2 * 0.45], [3.2 * s, 2.0 * s, 3.2 * s]);
    top = Math.max(top, deckY + deckT + 1.0 * s);
    for (const side of [-1, 1]) bell(k, [mid + side * (right - left) * 0.3, deckY + deckT * 0.45, L2 + 0.3], 0.7 * s, f.live);
  });
  // Its warning beacons (Ed, 2026-12-10): on the deck's edges, front and back, over each moving foot.
  feet.forEach((foot, i) => {
    if (!does[i]) return;
    const cx = (lanes[foot[0]] + lanes[foot[foot.length - 1]]) / 2;
    for (const zf of [-1, 1]) warningBeacon(f, [cx, deckY + deckT, zf * (L2 - 1.0 * s)], 0.55 * s);
  });
  // The gun turrets at its front corners, the main one (on the left) turning toward the riders and its foes.
  const pivot: V3 = [left + 1.6 * s, deckY + deckT, -L2 + 1.8 * s];
  if (b !== 2) k.fightAs('mech', true).mark('pivot', pivot);
  for (const [i, at] of [pivot, [right - 1.6 * s, deckY + deckT, -L2 + 1.8 * s] as V3].entries()) {
    part(f, outer(f, 'mechTorso'), at, null, () => k.frame(at, [0, b === 1 ? 0.35 : 0, 0], 1, () => {
      if (i === 0) k.markFront([0, 0, -1]).mark('chest', [0, 0.5 * s, 0]).mark('muzzle', [0, 0.7 * s, -4.4 * s]);
      block(k, dim(paint, 0.9), [0, 0.55 * s, 0], [2.4 * s, 1.1 * s, 2.4 * s], 0.3);
      arm(f, 'mechElevate', [0, 0.7 * s, -1.0 * s], 1, () => {
        for (const side of [-1, 1]) k.cyl('metal', C.gunmetal, [side * 0.4 * s, 0.7 * s, -2.6 * s], 0.22 * s, 3.4 * s, 'z', 10);
        k.tint = 0;
        for (const side of [-1, 1]) k.cyl('glow', LX.reflectRed, [side * 0.4 * s, 0.7 * s, -2.0 * s], 0.25 * s, 0.12 * s, 'z', 10);
        k.tint = f.tint;
      });
      lamp(k, look ? look.light : L.red, [0, 0.85 * s, -1.21 * s], [1.4 * s, 0.12 * s, 0.02]);
    }));
  }
  top = Math.max(top, deckY + deckT + 1.7 * s);
  k.tint = 0;
  if (b === 2) fire(k, [mid, deckY + deckT + 0.4 * s, 0], 2.0 * s);
  k.trim = 1;
  k.recolour = null;
  k.camo = 0;
  return { top: top * 1.02, debris: paint, light: b === 2 ? LX.ember.clone() : L.window.clone(), lightPower: 60 };
}


/**
 * (Drawn only for replays of runs before rules 22: since then a felled mech is a fallen walker, walkers.ts.)
 * A felled mech of a design, lying face down along the road across `lanes` (2 or 3), long dead: its head up the road,
 * its legs splayed toward you, its back torn open on a reactor that still burns, lying on the road itself (no platform
 * of rubble: Ed, 2026-12-12). All of it inside its lanes. `box` is the titans'.
 */
export function felledMech(k: Kit, rng: Rng, spec: FelledSpec): MachineBuilt {
  const { box, lanes, cx, hw, b, design } = spec;
  const paint = pick(rng, PAINTS[design]);
  const hl = box.L;
  // Its arms drawn in under it (half as wide), so a big one fits its lanes.
  const IN = 0.5;
  const s = Math.min(hw / (6.2 * IN), (hl * 2) / 13);
  const H = 12 * s;
  const st = STANCE[design];
  const hipY = H * st.hip;
  const f: Frame = { k, s, paint, b, live: false, moves: false, hurt: false, pose: 0, tint: 0.6 };
  const X = (x: number): number => cx + x * hw;
  k.trim = 0.5;
  k.tint = 0.6;
  // Lying face down: its up along the road away from you, its front to the tarmac, sunk a little into it.
  const lie = new THREE.Matrix4().compose(new THREE.Vector3(cx, 1.6 * s, 6.2 * s), new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, b === 1 ? 0.06 : -0.04)), new THREE.Vector3(IN, 1, 1));
  k.frameMatrix(lie, () => {
    lowerBody(f, hipY, st.leg, (y) => SKIRT[design](f, y), Math.min(hw * 0.3, 1.0 * s));
    const waist: V3 = [0, hipY + 0.6 * s, 0];
    k.frame(waist, [0, b === 1 ? 0.3 : -0.2, 0], 1, () => upper(f, PRESETS[design]));
  });
  k.tint = 0;
  // (No platform of rubble under it nor heaped along its flanks: Ed, 2026-12-12, in the workshop, "why on a platform?",
  // "remove platform". It lies on the road; its body and splayed legs close its lanes.)
  // Its back torn open on a reactor that still glows and burns; cables spilling to the tarmac.
  const back = 1.6 * s + 2.4 * s;
  lamp(k, LX.ember, [cx, back, -2.4 * s], [hw * 0.4, 0.05, 2.0 * s], k.failing());
  fire(k, [X(-0.1), back, -2.4 * s], 1.4);
  if (lanes === 3 || b === 2) fire(k, [X(0.3), back - 0.5 * s, -0.5 * s], 1.0);
  for (let i = 0; i < 5; i++) k.cable([X(range(k.seeds, -0.3, 0.3)), back, -s * range(k.seeds, 1, 4)], [X(range(k.seeds, -0.9, 0.9)), 0.05, -s * range(k.seeds, 0, 5)], 0.2, 0.06, pick(k.seeds, [0x0e0e10, 0x3a1a10, 0x1a2a3a]));
  k.tag([X(0.75), 0.6, -hl * 0.2], 2.6, 0.9, 'x', Math.floor(range(k.seeds, 0, 8)));
  k.trim = 1;
  return { top: back + 1.0 * s, debris: paint, light: LX.ember.clone(), lightPower: 60 };
}

/** The lowest any part of a mech outside its lane reaches (model units), and the lane's half width it keeps to below that. */
export const MECH_CLEAR = CLEAR;
export const MECH_LANE = LANE;
