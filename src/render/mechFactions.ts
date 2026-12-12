/**
 * The mech factions (split from mechs.ts by the mech drawing refactor, question 603): their liveries (`FACTIONS`,
 * `livery`) and the marks on a mech's chest and back (`factionMarks`). See LOOK.md, *Mech factions*.
 */
import * as THREE from 'three';
import { pick, range, type Rng } from '../sim/rng';
import { C, Kit, type V3 } from './obstacleModels';
import { lamp, LX } from './obstacleKit';
import { CAMO_COLOUR_SETS, CAMO_PATTERNS, CAMO_SETS, camoSet, HAZARD_SET, packCamo, type CamoPattern } from './camo';
import { type Frame, PREVIEW_PARAMS } from './mechKit';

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

export type Scheme = 'solid' | 'scrap' | CamoPattern;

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

export const GOLD = 0xd8a838;

export const HAZARD_YELLOW = 0xf0c018;

export const HAZARD_BLACK = 0x161616;

/** A camouflage faction: its name, its colour set (camo.ts, by name), its lights' colour and its mark colour. */
export function camo(name: string, set: string, light: [number, number, number], mark: number): FactionLook {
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
export const cell = (x: number, y: number, z: number): number => {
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
export const MECH_PATTERN = ((p) => (CAMO_PATTERNS as string[]).includes(p ?? '') ? (p as CamoPattern) : null)(PREVIEW_PARAMS?.get('camo') ?? null);

export const MECH_CAMO_SET = ((p) => (p !== null && p !== '' && Number(p) >= 0 && Number(p) < HAZARD_SET ? Math.floor(Number(p)) : null))(PREVIEW_PARAMS?.get('camoset') ?? null);

/** A faction's badge on the chest (front, toward -z) and kit on the back, in the torso's frame (the waist at the origin). */
export function factionMarks(f: Frame, faction: Faction, rng: Rng): void {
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
