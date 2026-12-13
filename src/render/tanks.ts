/**
 * Tanks (Ed, 2026-12-08: "more kinds of tank ... 1, 2, and 3 lane. Facing in different directions, barrel
 * pointing in different directions"). A family of original tank designs of the city in decline, built from the
 * obstacle kit like the rest of the catalogue: faded paint tinted by the palette, the vehicles' lighter hazard
 * trim, hazard lamps, reflective strips along the tracks, now and then a fire.
 *
 * - **drone tank**: a low autonomous tracked unit, no crew hatches, a sensor mast with a red eye and a gun pod;
 * - **scout tank**: a light, narrow tank with a small turret and a long thin gun, a whip aerial;
 * - **battle tank**: a main battle tank, a wedge turret with a bustle at the back, side skirts, smoke dischargers;
 * - **heavy tank**: a tall gun house, a short thick barrel or two, a dozer blade;
 * - **fortress tank**: a super-heavy land fortress across three lanes, two turrets and a radar mount;
 * - and wrecks of any of them: burnt black, the hatches open, the turret blown off and lying beside the hull.
 *
 * Each is built in its own frame, nose toward the far end of the road (-z) and its back toward you (+z), centred,
 * on the ground; the caller turns it (away, toward, skewed, across) and the turret turns on the hull and the gun
 * lifts on the turret on their own (`turret`, `elevation`). Real kinds of vehicle drawn plainly, no film's or
 * game's tank, nor any real one by name or look.
 */
import { makeRng, range } from '../sim/rng';
import { C, cylGeo, dim, Kit, PLASMA, type Colour, type V3 } from './obstacleModels';
import { CHAR, FADED, fire, lamp, LX, OLIVE, rearEnd, runningGear, SQ, underShadow } from './obstacleKit';
import { beacons, flood, MACHINE } from './bigMachines';
import { FACTIONS, livery, type Faction, type FactionLook } from './mechs';

export type TankStyle = 'drone' | 'scout' | 'battle' | 'heavy' | 'fortress';
export type TankState = 'sound' | 'abandoned' | 'burning' | 'burnt' | 'blown';

export interface TankSpec {
  style: TankStyle;
  /** hull length along its own z, width across, and the height it is built to (turret roof), model units */
  len: number;
  width: number;
  height: number;
  paint: number;
  /** the turret's turn on the hull, radians (0: the gun over the nose; positive turns it to its left, seen from above) */
  turret: number;
  /** the gun's lift, radians (0: level; positive raises the muzzle) */
  elevation: number;
  state: TankState;
  /** the guns' length against the style's own (one-lane tanks carry shorter guns, so they stay near their box) */
  gunScale?: number;
  /**
   * Its faction's paint (mechs.ts FACTIONS; Ed, 2026-12-12: "tanks can have the same faction paints as the mechs do"),
   * from the build's dice, and the dice its livery is laid with (`dye`). Only a sound or burning tank wears it: a
   * wreck stays burnt black, an abandoned one its old faded war paint.
   */
  faction?: Faction;
  dye?: number;
}

/** The faction a tank wears, or none: none on a wreck, nor on one abandoned long ago. */
export function tankLook(s: TankSpec): FactionLook | null {
  return s.faction && (s.state === 'sound' || s.state === 'burning') ? FACTIONS[s.faction] : null;
}

/** Hazard stripes' paint, as on the mechs' chests: a fixed yellow and black the palette never tints. */
const HAZARD_YELLOW = 0xf0c018;
const HAZARD_BLACK = 0x161616;
const GOLD = 0xd8a838;

/**
 * A faction's marks on a turret (its own frame, the gun toward -z, its roof at `th`), as the mechs wear theirs on the
 * chest: Spire's hazard stripes across the turret's back, the garrison's gold-rimmed crest on both cheeks and a gold
 * band, the neon crews' strips down the cheeks and a tag, a stencilled number board, the scrap rebuilds' welded patches;
 * and every faction's accent light, a strip across the turret's brow over the gun, in its colour.
 */
function turretMarks(k: Kit, look: FactionLook, tl: number, tw: number, th: number, seed: number): void {
  const tint = k.tint;
  const recolour = k.recolour;
  const camo = k.camo;
  k.tint = 0;
  k.recolour = null;
  k.camo = 0;
  const rng = makeRng(seed);
  const plate = (colour: number, at: V3, size: V3, rot: V3 = [0, 0, 0]): void => void k.box('paint', colour, at, size, rot);
  const back = tl * 0.5;
  if (look.badge === 'hazard') {
    // Fat yellow and black stripes across the turret's back (the face toward you when it points away).
    plate(HAZARD_BLACK, [0, th * 0.5, back], [tw * 0.8, th * 0.5, 0.06]);
    const n = Math.max(3, Math.round(tw / 0.35));
    for (let i = 0; i < n; i++) plate(HAZARD_YELLOW, [(-0.5 + (i + 0.5) / n) * tw * 0.72, th * 0.5, back + 0.035], [tw * 0.72 / n * 0.45, th * 0.62, 0.01], [0, 0, 0.6]);
  } else if (look.badge === 'crest') {
    // A gold-rimmed parade-blue crest on each cheek, and a gold band round the turret's back.
    for (const sx of [-1, 1]) {
      k.box('metal', GOLD, [sx * (tw / 2 + 0.03), th * 0.5, 0], [0.04, th * 0.5, th * 0.5]);
      plate(look.paints[0], [sx * (tw / 2 + 0.055), th * 0.5, 0], [0.01, th * 0.4, th * 0.4]);
      k.box('metal', GOLD, [sx * (tw / 2 + 0.065), th * 0.5, 0], [0.01, th * 0.2, th * 0.2], [Math.PI / 4, 0, 0]);
    }
    k.box('metal', GOLD, [0, th * 0.72, back], [tw * 0.8, th * 0.1, 0.06]);
  } else if (look.badge === 'neon') {
    // Neon strips along both cheeks, and a tag on the turret's back.
    for (const sx of [-1, 1]) lamp(k, look.light, [sx * (tw / 2 + 0.02), th * 0.62, 0], [0.02, 0.06, tl * 0.6]);
    plate([0xff3aa8, 0x2ad8e8, 0xf8e830][Math.floor(range(rng, 0, 3))], [0, th * 0.5, back], [tw * 0.5, th * 0.45, 0.04]);
  } else if (look.badge === 'stencil') {
    // A stencilled number board on the turret's back.
    plate(0x1a1a1a, [0, th * 0.5, back], [tw * 0.45, th * 0.4, 0.05]);
    for (let i = 0; i < 3; i++) plate(look.mark ?? 0xf0f0e8, [(-0.13 + i * 0.13) * tw, th * 0.5, back + 0.03], [tw * 0.07, th * 0.25, 0.01]);
    if (look.mark !== undefined) plate(look.mark, [0, th * 0.27, back + 0.03], [tw * 0.4, th * 0.05, 0.01]);
  } else {
    // Patches welded over the turret, each from another wreck.
    for (let i = 0; i < 3; i++) {
      const sx = range(rng, 0, 1) < 0.5 ? -1 : 1;
      plate(look.paints[Math.floor(range(rng, 0, look.paints.length))], [sx * (tw / 2 + 0.03), th * range(rng, 0.3, 0.7), range(rng, -0.3, 0.3) * tl], [0.05, th * range(rng, 0.25, 0.4), tl * range(rng, 0.15, 0.3)]);
    }
  }
  // The faction's light: a strip across the brow, over the gun; Spire and the city works carry lamps on the roof too.
  lamp(k, look.light, [0, th * 0.9, -tl * 0.5], [tw * 0.6, 0.06, 0.03]);
  if (look.badge === 'hazard' || look.name === FACTIONS.works.name) for (const sx of [-1, 1]) lamp(k, look.light, [sx * tw * 0.35, th + 0.06, tl * 0.35], [0.14, 0.1, 0.14], look.name === FACTIONS.works.name ? 1 : 0);
  k.tint = tint;
  k.recolour = recolour;
  k.camo = camo;
}

/** War paints for the tanks: dead olive, war grey, faded sand, slate, a dark urban scheme. */
export const TANK_PAINTS = [OLIVE, MACHINE.warGrey, MACHINE.sand, FADED.slate, 0x3a3c40, FADED.sage];

/** How much fatter the guns are than a true-to-life barrel (Ed, 2026-12-08: "I want fatter barrels"): bold, read from afar. */
export const BARREL_FAT = 1.8;

/** A gun barrel from `at` along the frame's -z, `len` long, `r` thick, lifted by `elevation`; a muzzle brake or not. */
/** Whether the tank being built is alive (its turret traverses, its guns lift: idle motion, motion.ts). */
let alive = false;

function gun(k: Kit, at: V3, len: number, thin: number, elevation: number, brake: boolean, colour: number = C.gunmetal, coils = 0): void {
  const r = thin * BARREL_FAT;
  // A live tank's gun lifts and dips about its trunnion (positive about x raises a gun along -z).
  // Where its shots leave (duels.ts): the first gun's muzzle.
  k.mark('muzzle', [at[0], at[1] + Math.sin(elevation) * len, at[2] - Math.cos(elevation) * len]);
  if (alive) k.moving('lift', at, [1, 0, 0], () => barrel(k, at, len, r, elevation, brake, colour, coils));
  else barrel(k, at, len, r, elevation, brake, colour, coils);
}

function barrel(k: Kit, at: V3, len: number, r: number, elevation: number, brake: boolean, colour: number, coils: number): void {
  k.frame(at, [elevation, 0, 0], 1, () => {
    // A cylinder stands along y: turned a quarter about x it lies along z; its across size squashed in y so it is
    // round once the hazard look draws it 1.3 taller.
    k.put('metal', colour, cylGeo(10), [0, 0, -len / 2], [r * 2, len, r * 2 * SQ], [Math.PI / 2, 0, 0]);
    k.put('metal', dim(colour, 0.8), cylGeo(10), [0, 0, -len * 0.18], [r * 2.8, len * 0.16, r * 2.8 * SQ], [Math.PI / 2, 0, 0]);
    if (brake) k.box('metal', C.dark, [0, 0, -len - r * 1.2], [r * 3.2, r * 2.0, r * 2.6]);
    // A railgun's coils: glowing rings along the barrel, one or two failing.
    for (let i = 0; i < coils; i++) {
      const z = coils === 1 ? -len * 0.6 : -len * (0.35 + (0.55 * i) / (coils - 1));
      k.put('glow', PLASMA, cylGeo(10), [0, 0, z], [r * 2.5, coils === 1 ? r * 3 : r * 0.8, r * 2.5 * SQ], [Math.PI / 2, 0, 0], i === 1 ? k.failing() : 0);
    }
  });
}

/** A box launcher of rockets, its tube ends glowing in a grid on the face toward the frame's -z, raised a little. */
function rack(k: Kit, at: V3, w: number, h: number, d: number, paint: Colour, live: boolean): void {
  k.frame(at, [0.25, 0, 0], 1, () => {
    k.box('paint', paint, [0, 0, 0], [w, h, d]);
    const cols = Math.max(2, Math.round(w / 0.2));
    const rows = Math.max(2, Math.round(h / 0.2));
    for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
      const x = -w / 2 + (i + 0.5) * (w / cols);
      const y = -h / 2 + (j + 0.5) * (h / rows);
      k.box(live && k.roll(0.7) ? 'glow' : 'metal', live ? LX.red : C.dark, [x, y, -d / 2 - 0.01], [(w / cols) * 0.6, (h / rows) * 0.6, 0.02]);
    }
    // A hazard stripe across its back (the face toward you when the gun points away).
    k.box('glow', LX.reflectRed, [0, h * 0.3, d / 2 + 0.01], [w * 0.9, 0.06, 0.01]);
  });
}

/** A row of sensor eyes, red, across a face toward the frame's -z. */
function eyes(k: Kit, at: V3, span: number, n: number, live: boolean): void {
  for (let i = 0; i < n; i++) {
    const x = at[0] - span / 2 + (i + 0.5) * (span / n);
    lamp(k, LX.red, [x, at[1], at[2]], [Math.min(0.14, (span / n) * 0.6), 0.07, 0.02], live ? (i === n - 1 ? k.failing() : 0) : k.dying());
  }
}

/** The parts of a turret, in its own frame (its ring at the origin, gun toward -z): a profile, the gun, hatches, lamps. */
function turretBody(k: Kit, s: TankSpec, tl: number, tw: number, th: number, open: boolean): void {
  const paint = s.state === 'burnt' || s.state === 'blown' ? CHAR : s.paint;
  const dark = dim(paint, 0.82);
  switch (s.style) {
    case 'drone': {
      // A low armoured box with a gun pod on its left and a sensor mast on its right.
      k.box('paint', paint, [0, th * 0.25, 0], [tw, th * 0.5, tl]);
      k.box('paint', dark, [-tw * 0.32, th * 0.62, -tl * 0.1], [tw * 0.3, th * 0.3, tl * 0.8]);
      gun(k, [-tw * 0.32, th * 0.62, -tl * 0.5], s.len * 0.32 * (s.gunScale ?? 1), 0.05 + s.width * 0.012, s.elevation, false);
      k.put('metal', C.gunmetal, cylGeo(6), [tw * 0.3, th * 0.9, tl * 0.2], [0.05, th * 0.8, 0.05]);
      // The sensor head on its mast, looking about (idle motion) while the drone is alive.
      const head = (): void => {
        k.box('metal', C.dark, [tw * 0.3, th * 1.3, tl * 0.2], [0.28, 0.16, 0.2]);
        // The red eye, and a second, failing.
        lamp(k, LX.red, [tw * 0.3 - 0.06, th * 1.3, tl * 0.2 - 0.105], [0.08, 0.06, 0.02], s.state === 'sound' ? 0 : k.failing());
        lamp(k, LX.red, [tw * 0.3 + 0.06, th * 1.3, tl * 0.2 - 0.105], [0.08, 0.06, 0.02], k.failing());
      };
      if (alive) k.moving('sweep', [tw * 0.3, th * 1.3, tl * 0.2], null, head);
      else head();
      break;
    }
    case 'scout': {
      // A low faceted turret with swept fins, a long railgun ringed with coils.
      k.side('paint', paint, [[-tl * 0.55, th * 0.1], [-tl * 0.35, th * 0.7], [tl * 0.35, th * 0.8], [tl * 0.55, th * 0.3], [tl * 0.45, 0], [-tl * 0.4, 0]], tw);
      for (const sx of [-1, 1]) k.box('paint', dark, [sx * tw * 0.52, th * 0.5, tl * 0.2], [0.05, th * 0.5, tl * 0.6], [0, -sx * 0.3, 0]);
      gun(k, [0, th * 0.42, -tl * 0.55], s.len * 0.62 * (s.gunScale ?? 1), 0.04 + s.width * 0.012, s.elevation, false, C.gunmetal, 3);
      eyes(k, [0, th * 0.7, -tl * 0.4], tw * 0.5, 2, s.state === 'sound');
      // A whip aerial, bent back.
      k.beam('metal', C.dark, [tw * 0.35, th * 0.8, tl * 0.35], [tw * 0.4, th * 0.8 + s.height * 0.7, tl * 0.75], 0.02);
      break;
    }
    case 'battle': {
      // A low slab turret, chamfered all round, its bustle overhanging the engine deck; one fat gun in a shroud,
      // a rocket box on one cheek and a sensor strip across its brow.
      k.side('paint', paint, [[-tl * 0.6, th * 0.2], [-tl * 0.45, th * 0.85], [tl * 0.55, th * 0.9], [tl * 0.65, th * 0.35], [tl * 0.5, 0], [-tl * 0.4, 0]], tw);
      k.side('paint', dark, [[-tl * 0.45, th * 0.85], [-tl * 0.3, th * 1.0], [tl * 0.4, th * 1.0], [tl * 0.55, th * 0.9]], tw * 0.7);
      k.box('paint', dark, [0, th * 0.45, -tl * 0.62], [tw * 0.34, th * 0.6, 0.3]);
      gun(k, [0, th * 0.45, -tl * 0.7], s.len * 0.6 * (s.gunScale ?? 1), 0.06 + s.width * 0.014, s.elevation, true, C.gunmetal, 1);
      const side = k.roll(0.5) ? 1 : -1;
      rack(k, [side * (tw / 2 + tw * 0.14), th * 0.75, -tl * 0.05], tw * 0.28, th * 0.45, tl * 0.4, dark, s.state === 'sound');
      eyes(k, [0, th * 0.78, -tl * 0.47], tw * 0.6, 3, s.state === 'sound');
      break;
    }
    case 'heavy': {
      // A tall slab gun house, two fat barrels side by side, exhaust stacks rising behind it.
      k.side('paint', paint, [[-tl * 0.55, th * 0.1], [-tl * 0.45, th * 0.85], [-tl * 0.25, th], [tl * 0.5, th], [tl * 0.55, th * 0.2], [tl * 0.45, 0], [-tl * 0.45, 0]], tw);
      k.box('paint', dark, [0, th * 0.45, -tl * 0.55], [tw * 0.75, th * 0.55, 0.3]);
      // The two barrels lift together, parallel, on one trunnion (Ed, 2026-12-12, in the workshop: "the two barrels
      // should stay parallel rather than moving independently").
      const twin = (): void => {
        const live = alive;
        alive = false;
        for (const sx of [-1, 1]) gun(k, [sx * tw * 0.22, th * 0.45, -tl * 0.65], s.len * 0.45 * (s.gunScale ?? 1), 0.1 + s.width * 0.016, s.elevation, true);
        alive = live;
      };
      if (alive) k.moving('lift', [0, th * 0.45, -tl * 0.65], [1, 0, 0], twin);
      else twin();
      for (const sx of [-1, 1]) k.put('metal', C.gunmetal, cylGeo(10), [sx * tw * 0.3, th + th * 0.35, tl * 0.38], [0.22 * SQ, th * 0.7, 0.22]);
      for (const sx of [-1, 1]) k.put('metal', C.dark, cylGeo(10), [sx * tw * 0.3, th + th * 0.72, tl * 0.38], [0.3 * SQ, 0.1, 0.3]);
      eyes(k, [0, th * 0.82, -tl * 0.52], tw * 0.5, 4, s.state === 'sound');
      for (const sx of [-1, 1]) k.box('glow', LX.reflectRed, [sx * (tw / 2 + 0.01), th * 0.75, 0], [0.01, 0.08, tl * 0.7]);
      break;
    }
    case 'fortress': {
      // A great slab turret with a heavy railgun, rocket boxes on both cheeks, sensor eyes across its brow.
      k.side('paint', paint, [[-tl * 0.5, th * 0.1], [-tl * 0.4, th * 0.8], [-tl * 0.15, th], [tl * 0.5, th], [tl * 0.55, th * 0.3], [tl * 0.4, 0], [-tl * 0.4, 0]], tw);
      k.box('paint', dark, [0, th * 0.42, -tl * 0.5], [tw * 0.5, th * 0.6, 0.3]);
      gun(k, [0, th * 0.45, -tl * 0.55], s.len * 0.42 * (s.gunScale ?? 1), 0.18 + s.width * 0.01, s.elevation, true, C.gunmetal, 4);
      for (const sx of [-1, 1]) rack(k, [sx * (tw / 2 + tw * 0.1), th * 0.7, -tl * 0.1], tw * 0.2, th * 0.4, tl * 0.4, dark, s.state === 'sound');
      eyes(k, [0, th * 0.8, -tl * 0.42], tw * 0.4, 5, s.state === 'sound');
      for (const sx of [-1, 1]) k.box('glow', LX.reflect, [sx * (tw / 2 + 0.01), th * 0.6, 0], [0.01, 0.1, tl * 0.7]);
      break;
    }
  }
  if (s.style !== 'drone') {
    // A commander's cupola, its hatch shut or flung open.
    k.put('paint', dark, cylGeo(10), [tw * 0.22, th + 0.06, tl * 0.15], [tw * 0.3 * SQ, 0.14, tw * 0.3]);
    if (open) k.box('paint', dark, [tw * 0.22, th + 0.28, tl * 0.15 + tw * 0.16], [tw * 0.26, tw * 0.26, 0.04], [-0.3, 0, 0]);
    else k.put('paint', dim(paint, 0.7), cylGeo(10), [tw * 0.22, th + 0.15, tl * 0.15], [tw * 0.26 * SQ, 0.04, tw * 0.26]);
    // Hazard lamps on the roof (a dead tank still blinks), and a stencilled number.
    if (s.state !== 'burnt' && s.state !== 'blown') beacons(k, [-tw * 0.15, th + 0.06, tl * 0.3], tw * 0.4, 0.12 + s.width * 0.02);
    k.tag([tw / 2 + 0.01, th * 0.55, tl * 0.1], Math.min(1.4, tl * 0.6), th * 0.4, 'x', Math.floor(range(k.seeds, 0, 8)));
  }
  const look = tankLook(s);
  if (look) turretMarks(k, look, tl, tw, th, (s.dye ?? 0) + Math.round(tl * 100));
}

/**
 * A tank in its own frame (see the file's note). Returns its top. It stands on its running gear, open to see (Ed,
 * 2026-12-10: "I think all obstacles can relax on this rule"): road wheels, return rollers, the track links, the
 * sprocket and the idler, daylight under the hull and its shadow on the road. The hull hangs low enough between the
 * tracks that its lane still reads as blocked (`LANE_READS_BLOCKED`, test/solidLanes.test.ts).
 */
export function tankBody(k: Kit, s: TankSpec): number {
  const hl = s.len / 2;
  const hw = s.width / 2;
  const H = s.height;
  const wreck = s.state === 'burnt' || s.state === 'blown';
  const look = tankLook(s);
  const paint = wreck ? CHAR : s.paint;
  const dark = dim(paint, 0.8);
  // Only a crewed (or driverless) tank still running moves: not wrecks, nor the abandoned, nor the burning.
  alive = s.state === 'sound';
  // A live one can fight a neighbour (duels.ts): its turret's ring, which way its gun points, where it is hit, its muzzle.
  if (alive) k.fightAs('tank', true);
  // Proportions by style: track height, hull top, the turret's place and size.
  const P = {
    drone: { tr: 0.5, hull: 0.62, tz: 0.12, tl: 0.5, tw: 0.62, wheels: 4 },
    scout: { tr: 0.38, hull: 0.55, tz: 0.05, tl: 0.38, tw: 0.55, wheels: 5 },
    battle: { tr: 0.34, hull: 0.5, tz: 0.08, tl: 0.42, tw: 0.66, wheels: 6 },
    heavy: { tr: 0.3, hull: 0.48, tz: 0.12, tl: 0.42, tw: 0.72, wheels: 7 },
    fortress: { tr: 0.26, hull: 0.42, tz: -0.2, tl: 0.3, tw: 0.55, wheels: 8 },
  }[s.style];
  const trackH = H * P.tr;
  const trackW = Math.min(s.width * 0.24, 1.2);
  const hullTop = H * P.hull;
  // The hull's underside between the tracks: at most 1.0 (1.3 m drawn) off the road however big the tank, so the
  // rider meets its plating below head height and the lane reads as blocked; daylight and shadow under it.
  const under = Math.min(trackH * 0.62, 1.0);
  k.trim = look ? look.trim : 0.5;
  k.tint = wreck ? 0 : look ? look.tint : 0.6;
  // In its faction's livery (mechs.ts `livery`): a pattern over the whole body, sized to the tank as a mech's is to the
  // mech (a repeat about one and a half hull lengths), or the scrap rebuilds' plates each another paint.
  if (look) livery(k, look, s.len / 10, makeRng(s.dye ?? 0));
  underShadow(k, 0, 0, s.width - trackW * 2, s.len * 0.9);
  // The battle and fortress tanks ride on four track pods, front and back, each under an armoured cowl with a
  // slanted nose; the others on a track the whole length. Running gear open to see either way.
  const pods = s.style === 'battle' || s.style === 'fortress';
  for (const sx of [-1, 1]) {
    const x = sx * (hw - trackW / 2);
    if (!pods) runningGear(k, x, -hl * 0.97, hl * 0.97, trackH, trackW, P.wheels, wreck);
    else for (const [z0, z1] of [[-hl * 0.99, -hl * 0.06], [hl * 0.06, hl * 0.99]]) {
      runningGear(k, x, z0, z1, trackH * 1.12, trackW * 1.08, Math.ceil(P.wheels / 2) + 1, wreck);
      // The cowl over the pod's top run only: the wheels show below it.
      k.side('paint', dark, [[z1, trackH * 1.16], [z1 - 0.1, trackH * 1.35], [z0 + trackH * 0.5, trackH * 1.35], [z0, trackH * 1.05], [z0 + 0.1, trackH * 0.98], [z1, trackH * 0.98]], trackW * 1.2, x);
      k.box('glow', LX.reflectRed, [x, trackH * 1.22, z1 + 0.01], [trackW * 0.9, 0.07, 0.01]);
    }
  }
  // A frame across between the tracks under the hull's back and nose: the axles' housings, the sprockets' drive.
  for (const z of [-hl * 0.8, hl * 0.82]) k.box('metal', C.dark, [0, Math.min(trackH * 0.62, under), z], [s.width - trackW * 1.4, 0.12, 0.22]);
  // The hull: a sloped glacis at the nose, the engine deck flat at the back, its belly plate low between the tracks.
  const glacis = s.style === 'drone' ? 0.8 : 0.62;
  k.side('paint', paint, [[hl, trackH * 0.85], [hl * 0.98, hullTop], [-hl * glacis, hullTop], [-hl * 1.02, trackH * 1.15], [-hl * 0.98, trackH * 0.8]], s.width * 0.97);
  if (under < trackH * 0.8) k.side('paint', dim(paint, 0.6), [[hl * 0.96, trackH * 0.86], [hl * 0.9, under], [-hl * 0.86, under], [-hl * 0.96, trackH * 0.84]], s.width - trackW * 2.1);
  // Fenders over the tracks, a reflective strip along their edges; on the heavier tanks a short skirt along the top
  // run only, its plates in two shades, so the wheels and rollers show under it.
  for (const sx of [-1, 1]) {
    k.box('paint', dark, [sx * (hw - trackW / 2), trackH * (pods ? 1.36 : 1.08), 0], [trackW * 1.1, 0.07, s.len * 0.94]);
    k.box('glow', LX.reflect, [sx * (hw + 0.03), trackH * (pods ? 1.36 : 1.08), 0], [0.01, 0.05, s.len * 0.6]);
    if (s.style === 'heavy') {
      const n = 5;
      for (let i = 0; i < n; i++) {
        const z = -hl * 0.85 + (i + 0.5) * (hl * 1.75) / n;
        k.box('paint', i % 2 ? dark : paint, [sx * (hw + 0.03), trackH * 0.94, z], [0.06, trackH * 0.24, (hl * 1.75) / n - 0.04]);
      }
    }
  }
  // The engine deck: grilles, exhausts, stowage; jerry cans.
  k.box('metal', C.dark, [0, hullTop + 0.01, hl * 0.62], [s.width * 0.5, 0.02, hl * 0.45]);
  for (const sx of [-1, 1]) k.put('metal', C.gunmetal, cylGeo(8), [sx * hw * 0.55, hullTop + 0.06, hl * 0.98], [0.12 * SQ, 0.25, 0.12], [Math.PI / 2, 0, 0]);
  if (s.style !== 'drone') for (let i = 0; i < 3; i++) k.box('paint', FADED.sage, [-hw * 0.82 + i * 0.22, hullTop + 0.18, hl * 0.85], [0.18, 0.34, 0.1]);
  // Glowing panels on the fender corners and the deck (power cells), the odd one dead.
  if (s.style !== 'drone') for (const sx of [-1, 1]) for (const z of [hl * 0.8, -hl * 0.75]) {
    k.box('glow', PLASMA, [sx * (hw - trackW / 2), trackH * (pods ? 1.36 : 1.12) + 0.03, z], [trackW * 0.7, 0.04, Math.min(0.6, hl * 0.18)], [0, 0, 0], wreck ? k.dying() : k.roll(0.2) ? k.failing() : 0);
  }
  // Headlights at the nose (failing), tail lamps and amber hazards at the back facing you.
  for (const sx of [-1, 1]) lamp(k, LX.white, [sx * hw * 0.6, hullTop * 0.92, -hl * 0.9], [0.18, 0.1, 0.03], k.failing());
  if (!wreck) rearEnd(k, hl * 0.99 + 0.02, hw * 0.7, hullTop * 0.82);
  k.box('glow', LX.reflectRed, [0, trackH * 0.95, hl + 0.01], [s.width * 0.55, 0.07, 0.01]);
  // A dozer blade on the heavy tank's nose.
  if (s.style === 'heavy') k.box('metal', C.gunmetal, [0, trackH * 0.5, -hl * 1.03], [s.width * 1.02, trackH * 0.75, 0.12], [-0.25, 0, 0]);
  // A stencilled number on the hull's flank, above the fender.
  const flank = hullTop - trackH * (pods ? 1.4 : 1.12);
  if (flank > 0.12) k.tag([s.width * 0.485 + 0.01, hullTop - flank / 2, hl * 0.2], Math.min(1.8, hl * 0.7), flank * 0.7, 'x', Math.floor(range(k.seeds, 0, 8)));

  // The turret, turned on its own; the gun lifted on its own.
  const tl = s.len * P.tl;
  const tw = s.width * P.tw;
  const th = H - hullTop;
  const ring: V3 = [0, hullTop, s.len * P.tz];
  if (s.state === 'blown') {
    // Blown off its ring: the ring a black hole, the turret upside down on the road beside the hull.
    k.put('metal', C.dark, cylGeo(12), [ring[0], hullTop + 0.02, ring[2]], [tw * 0.8 * SQ, 0.05, tw * 0.8]);
    const side = s.turret >= 0 ? 1 : -1;
    k.frame([side * (hw + tw * 0.35), th * 0.95, ring[2] - tl * 0.3], [0.15, s.turret + 0.9, Math.PI - side * 0.35], 1, () => turretBody(k, s, tl, tw, th, true));
    fire(k, [ring[0], hullTop + 0.05, ring[2]], Math.min(1.2, s.width * 0.45));
  } else {
    const turret = (): void => {
      k.frame(ring, [0, s.turret, 0], 1, () => {
        k.mark('pivot', [0, 0, 0]).markFront([0, 0, -1]).mark('chest', [0, th * 0.75, 0]);
        turretBody(k, s, tl, tw, th, s.state === 'abandoned' || s.state === 'burnt');
      });
    };
    // A live tank's turret traverses slowly, with pauses, about its ring (idle motion; drawing only).
    if (alive) k.moving('traverse', ring, null, turret);
    else turret();
  }
  if (s.style === 'fortress') {
    // A second turret over the engine deck, aimed its own way, and a radar mount on a mast at the back.
    const second = (): void => {
      k.frame([0, hullTop, hl * 0.42], [0, -s.turret * 0.6 + 0.5, 0], 1, () =>
        turretBody(k, { ...s, style: 'battle', len: s.len * 0.45, width: s.width * 0.8, height: th * 0.6 }, tl * 0.55, tw * 0.6, th * 0.55, false));
    };
    if (alive) k.moving('traverse', [0, hullTop, hl * 0.42], null, second, 0.5);
    else second();
    k.put('metal', C.gunmetal, cylGeo(8), [-hw * 0.6, hullTop + th * 0.5, hl * 0.82], [0.14 * SQ, th, 0.14]);
    // The radar on its mast goes round.
    const radar = (): void => {
      k.box('metal', C.steel, [-hw * 0.6, hullTop + th, hl * 0.82], [hw * 0.5, th * 0.25, 0.08], [0.2, 0, 0]);
    };
    if (alive) k.moving('spin', [-hw * 0.6, hullTop + th, hl * 0.82], null, radar);
    else radar();
    flood(k, [hw * 0.6, hullTop + 0.3, hl * 0.99], k.roll(0.5));
  }
  if (s.state === 'burning' || s.state === 'burnt') fire(k, [-hw * 0.2, hullTop + 0.05, hl * 0.6], Math.min(1.4, s.width * 0.5));
  if (s.state === 'abandoned') {
    // Weeds and rubbish heaped against it: it has stood here a long time.
    for (let i = 0; i < 4; i++) k.bag([range(k.seeds, -hw, hw), 0, hl + range(k.seeds, 0.05, 0.4)], 0.45, 0x2a3024);
  }
  k.tint = 0;
  k.trim = 1;
  k.camo = 0;
  k.recolour = null;
  return Math.max(H, hullTop + th) * (s.state === 'blown' ? 0.75 : 1);
}

/**
 * The dice for a tank's turret and gun: from the build's own seeded dice (so each variation aims its own way):
 * dead ahead, a little off, swung well round, across the hull, or reversed over the engine deck; the gun level,
 * raised, high, or dipped. `reach` caps how far the turret swings (a one-lane tank's gun stays near its lane).
 */
export function aim(k: Kit, reach = Math.PI): { turret: number; elevation: number } {
  // (most along the road, over the nose or the tail, so more can turn onto another machine up or down the road and fight
  // it: Ed, 2026-12-13, question 630, "Both of those"; three in four of a full traverse's turns, from one in two)
  const turns = [0, 0, 0, 0, 0.3, -0.3, Math.PI, Math.PI, Math.PI, 0.75, -0.75, 1.4].filter((t) => Math.abs(t) <= reach + 1e-6);
  const turret = turns[Math.floor(range(k.seeds, 0, turns.length)) % turns.length];
  const elevation = [0, 0.08, 0.2, 0.35, -0.04][Math.floor(range(k.seeds, 0, 5)) % 5];
  return { turret, elevation };
}
