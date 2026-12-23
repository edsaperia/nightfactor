/**
 * Five more mechs (Ed, 2026-12-10: "Some other mech concepts you might like to make while you're at it"), original
 * designs from the traits the coordinator took from his pictures (none of their artwork, names or silhouettes):
 *
 * - `bastionMech`, the armoured brick (a line mech): boxy, slab-armoured, square shoulder plates, column legs of
 *   stacked overlapping armour slabs down to small tracked pads, one long cannon held out on an arm, a crew figure
 *   beside its foot for scale.
 * - `ovoidMech`, the egg walker (a scout): one bulbous pear-shaped hull straight on short heavy legs with clawed feet,
 *   exhaust stacks and an antenna on its back, stencilled hull numbers and its crew's emblem (a cracked egg over two
 *   bars, its own), a long rifle held low, the paint chipped.
 * - `hunkerMech`, the crouched gunner (a line mech): low on heavily armoured legs with hazard-striped knee guards, a
 *   box launcher of round tube caps (yellow and black trim) on each shoulder, a twin-barrel rotary cannon for each
 *   forearm.
 * - `hunchMech`, the hunchback (a siege mech over two lanes): a huge rounded rear hull overhanging forward over two
 *   reverse-jointed legs, a long rail gun slung under it, a turret gun on top, a ball cockpit at the front, missile
 *   tubes jutting from its sides; it stomps, lifts and walks as the siege mechs do.
 * - `stiltMech`, the stilt lander (a siege mech over three lanes): a wide angular white hull carried high on two long
 *   legs, huge block feet split into toe blocks, side pods with round lamps, thin crane arms, orange panels, a
 *   loading ramp down to the road at its stern in its middle lane.
 *
 * Built as the other mechs (mechs.ts): the kit's merged meshes and slots, the mechs' motion codes (motion.ts), the
 * factions' liveries, builds 0 as found, 1 another pose, 2 burning; front toward -z, `toward` turns it to face you.
 * Below 2.0 model units (2.5 m drawn) nothing leaves the lanes its hit-boxes block, and each closes those lanes at ride
 * height (test/mechConcepts.test.ts).
 */
import { pick, range, type Rng } from '../sim/rng';
import { C, cylGeo, dim, Kit, L, SPHERE, type Colour, type V3 } from './obstacleModels';
import type { MachineBuilt } from './bigMachines';
import { MACHINE } from './bigMachines';
import { FADED, fire, lamp, LX, OLIVE } from './obstacleKit';
import { missileLook, ownColours } from './missiles';
import { arm, bell, block, FACTIONS, gaitOf, head, laneTracks, legKind, livery, MECH_CLEAR, outer, part, sidewaysBy, sole, standAmong, warningBeacon, type Faction, type Frame, type LanesSpec, type MechFoot } from './mechs';
import type { MotionKind } from './motion';
import { upright } from './mechKit';

const CLEAR = MECH_CLEAR;
const HAZARD_YELLOW = 0xd8a818;
const HAZARD_BLACK = 0x161616;
const ORANGE = 0xb4561c;

/** The frame every design starts from: its paint (a faction's, or the design's own), its scale, its livery. */
function frameFor(k: Kit, b: number, rng: Rng, s: number, paints: number[], toward: boolean, faction?: Faction, foot?: MechFoot): Frame {
  const look = faction ? FACTIONS[faction] : null;
  const paint = pick(rng, look && look.paints.length ? look.paints : paints);
  const f: Frame = { k, s, paint, b, live: b !== 2, moves: true, hurt: b === 2, pose: b === 1 ? 0.35 : 0, tint: look ? look.tint : 0.6, toward, foot: foot && { side: toward ? (-foot.side as -1 | 1) : foot.side, stomp: foot.stomp } };
  k.trim = look ? look.trim : 0.5;
  k.tint = f.tint;
  if (look) livery(k, look, s, rng);
  return f;
}
/** Put the kit back as the other builders leave it. */
function done(k: Kit): void {
  k.trim = 1;
  k.tint = 0;
  k.recolour = null;
  k.camo = 0;
}
/** Hazard stripes down a face: `n` bands alternating yellow and black, `w` across, from `y0` to `y1`, at `z`. */
function stripes(k: Kit, x: number, y0: number, y1: number, z: number, w: number, n: number): void {
  const h = (y1 - y0) / n;
  for (let i = 0; i < n; i++) k.box('paint', i % 2 ? HAZARD_BLACK : HAZARD_YELLOW, [x, y0 + (i + 0.5) * h, z], [w, h * 1.02, 0.04]);
}
/** A person (1.75 m, 1.4 units) standing at `at`, facing -z: overalls, a hi-vis band, a helmet. */
function crew(k: Kit, at: V3, colour: Colour): void {
  const [x, , z] = at;
  for (const side of [-1, 1]) k.box('paint', colour, [x + side * 0.08, 0.38, z], [0.12, 0.76, 0.14]);
  k.box('paint', colour, [x, 1.0, z], [0.36, 0.5, 0.2]);
  k.box('glow', LX.reflect, [x, 1.05, z - 0.11], [0.36, 0.05, 0.01]);
  for (const side of [-1, 1]) k.box('paint', colour, [x + side * 0.22, 0.95, z], [0.09, 0.45, 0.1]);
  k.put('paint', 0xb08a6a, SPHERE, [x, 1.33, z], [0.2, 0.22, 0.2]);
  k.put('paint', HAZARD_YELLOW, SPHERE, [x, 1.4, z], [0.23, 0.14, 0.24]);
}

// --- The armoured brick -------------------------------------------------------------------------------------------

/**
 * The armoured brick (a line mech; Ed, 2026-12-10, his concepts): `H` tall in its lane at `cx`, boxy and slab-armoured
 * in sand. Two thick column legs, each a stack of overlapping armour slabs down to a small tracked pad (one pad ahead
 * of the other in the lane); a squat box hull with a sloped glacis, square shoulder plates as wide as a lane each, a
 * low sensor block between them; on its right arm one long single-barrel cannon held out level, on its left a heavy
 * box fist; a crew figure beside its back foot for scale. Builds 0 as found, 1 another pose, 2 burning.
 */
export function bastionMech(k: Kit, H: number, asked: number, rng: Rng, toward = false, faction?: Faction): MachineBuilt {
  const b = upright(asked);
  const s = H / 12;
  const f = frameFor(k, b, rng, s, [MACHINE.sand, FADED.cream, MACHINE.sand, OLIVE], toward, faction);
  const { paint } = f;
  const hipY = H * 0.4;
  // Half of them stand sideways (Ed, 2026-12-10: "they can stand sideways and be wider that way"; mechs.ts `lowerBody`):
  // the legs turned a quarter round under the hull, spread along the road, the pads side by side across the lane.
  const sw = sidewaysBy(k, 0.5);
  k.frame([0, 0, 0], [0, toward ? Math.PI : 0, 0], 1, () => {
    const legs = (): void => { for (const side of [-1, 1]) {
      const x = side * (sw ? 1.3 * s : 0.5);
      const z = sw ? 0 : side * 0.7 * s;
      const hip: V3 = [side * 1.5 * s, hipY, z * 0.5];
      part(f, outer(f, 'mechLeg'), hip, null, () => part(f, 'mechStep', hip, sw ? [0, 0, 1] : [1, 0, 0], () => {
        k.cyl('metal', C.gunmetal, hip, 0.8 * s, 1.2 * s, 'x', 12);
        // The thigh (Ed, 2026-12-10, question 588: "chunkier thighs"): a great block of armour, slab over slab, wider and
        // deeper than the column below it, all of it above the clearance.
        block(k, paint, [hip[0] + side * 0.2 * s, hip[1] - 0.6 * s, z], [2.3 * s, 1.6 * s, 2.3 * s], 0.15);
        block(k, dim(paint, 0.88), [hip[0] + side * 0.35 * s, hip[1] - 0.2 * s, z - 0.15 * s], [1.9 * s, 0.7 * s, 2.5 * s], 0.15);
        block(k, dim(paint, 0.94), [hip[0] + side * 0.1 * s, Math.max(hip[1] - 1.5 * s, CLEAR + 0.6 + 0.45 * s), z + 0.1 * s], [2.0 * s, 0.9 * s, 2.1 * s], 0.15);
        k.box('paint', HAZARD_BLACK, [hip[0] + side * 1.36 * s, hip[1] - 0.6 * s, z], [0.03, 0.9 * s, 0.3 * s]);
        // The column: overlapping slabs, each a little narrower than the one above, stepping in to the lane by the
        // time it is below the clearance.
        const n = 6;
        for (let i = 0; i < n; i++) {
          const t = i / (n - 1);
          const y = hip[1] - 0.3 * s - t * (hip[1] - 0.3 * s - 0.75);
          const cxl = hip[0] + (x - hip[0]) * Math.min(1, t * 1.6);
          const low = y - 0.4 * s < CLEAR + 0.2;
          const w = low ? (sw ? 1.5 * s : Math.min(1.0, 1.2 * s)) : 1.5 * s;
          block(k, i % 2 ? dim(paint, 0.88) : paint, [cxl, y, z + (i % 2 ? 0.06 : -0.06) * s], [w, 0.85 * s, 1.5 * s], 0.15, [0.04 * (i % 2 ? 1 : -1), 0, 0]);
        }
        // The tracked pad: a short track either side of the ankle, rollers showing.
        k.box('metal', C.rubber, [x, 0.22, z], [sw ? 1.6 * s : 0.95, 0.44, Math.min(1.9 * s, 2.0)]);
        for (const dz of [-0.6, 0, 0.6]) k.cyl('metal', C.gunmetal, [x, 0.22, z + dz * s], 0.17, sw ? 1.65 * s : 1.0, 'x', 10);
        k.box('glow', LX.reflect, [x + side * 0.48, 0.3, z], [0.01, 0.08, 0.9 * s]);
      }, side > 0 ? 0.5 : 0));
    }
    part(f, outer(f, 'mechPelvis'), [0, hipY + 0.3 * s, 0], null, () => block(k, dim(paint, 0.8), [0, hipY + 0.1 * s, 0], [(sw ? 3.4 : 2.8) * s, 1.1 * s, 2.0 * s], 0.2));
    };
    if (sw) k.frame([0, 0, 0], [0, Math.PI / 2, 0], 1, legs);
    else legs();
    // The crew figure beside its back foot (the left, as you look up the road), in the lane.
    crew(k, [-0.75, 0, 1.6 * s], OLIVE);
    const waist: V3 = [0, hipY + 0.6 * s, 0];
    if (b !== 2) k.fightAs('mech', true).mark('pivot', waist);
    part(f, outer(f, 'mechTorso'), waist, null, () => k.frame(waist, [0, b === 1 ? 0.35 : 0, 0], 1, () => {
      k.markFront([0, 0, -1]).mark('chest', [0, 2.0 * s, -1.6 * s]).mark('muzzle', [3.0 * s, 2.6 * s, -8.4 * s]);
      // The hull: a squat box, a sloped glacis, armour plates bolted over it.
      block(k, paint, [0, 2.0 * s, 0.1 * s], [4.4 * s, 3.2 * s, 3.2 * s], 0.12);
      block(k, dim(paint, 0.9), [0, 1.2 * s, -1.75 * s], [4.0 * s, 1.6 * s, 0.9 * s], 0.12, [0.45, 0, 0]);
      for (const y of [1.3, 2.3, 3.2]) block(k, dim(paint, 0.94), [0, y * s, -1.62 * s], [4.6 * s, 0.7 * s, 0.25 * s], 0.2);
      for (const side of [-1, 1]) block(k, dim(paint, 0.85), [side * 2.3 * s, 1.8 * s, 0.1 * s], [0.4 * s, 2.6 * s, 2.8 * s], 0.2);
      // A box pack on its back, with a vent grille.
      block(k, dim(paint, 0.75), [0, 2.4 * s, 2.0 * s], [3.0 * s, 2.2 * s, 1.2 * s], 0.15);
      for (let i = 0; i < 5; i++) k.box('metal', C.gunmetal, [(i - 2) * 0.5 * s, 2.4 * s, 2.62 * s], [0.12 * s, 1.6 * s, 0.04]);
      // The sensor block, low between the shoulders, a slit of light across it.
      head(f, [0, 3.7 * s, -0.6 * s], () => {
        block(k, dim(paint, 0.8), [0, 3.85 * s, -0.7 * s], [1.6 * s, 0.7 * s, 1.3 * s], 0.15);
        k.tint = 0;
        lamp(k, L.amber, [0, 3.9 * s, -1.36 * s], [1.2 * s, 0.12 * s, 0.02]);
        k.tint = f.tint;
      });
      // The shoulder plates: square, a lane wide each, overlapping the hull.
      for (const side of [-1, 1]) {
        const sh: V3 = [side * 2.9 * s, 3.0 * s, 0];
        block(k, paint, [side * 3.1 * s, 3.5 * s, 0], [2.0 * s, 1.0 * s, 2.6 * s], 0.12);
        block(k, dim(paint, 0.9), [side * 3.3 * s, 2.7 * s, 0], [1.6 * s, 0.9 * s, 2.4 * s], 0.12);
        k.box('paint', HAZARD_BLACK, [side * 3.9 * s, 3.5 * s, -1.31 * s], [0.25 * s, 0.6 * s, 0.02]);
        if (side > 0) {
          // The cannon: the upper arm down to the elbow, the forearm out level, one long barrel with a muzzle brake.
          arm(f, 'mechLevel', sh, side, () => {
            block(k, dim(paint, 0.85), [sh[0], 2.0 * s, 0], [1.2 * s, 2.0 * s, 1.2 * s], 0.2);
            block(k, paint, [sh[0], 1.2 * s, -1.4 * s], [1.3 * s, 1.1 * s, 2.8 * s], 0.15);
            k.cyl('metal', C.gunmetal, [sh[0], 1.25 * s, -4.9 * s], 0.28 * s, 4.6 * s, 'z', 12);
            k.cyl('metal', C.dark, [sh[0], 1.25 * s, -7.5 * s], 0.4 * s, 0.9 * s, 'z', 10);
            k.box('metal', C.dark, [sh[0], 1.25 * s, -7.5 * s], [1.0 * s, 0.25 * s, 0.5 * s]);
          });
        } else {
          // The fist: a heavy box on a short arm.
          arm(f, 'mechSwing', sh, side, () => {
            block(k, dim(paint, 0.85), [sh[0], 2.0 * s, 0], [1.2 * s, 2.0 * s, 1.2 * s], 0.2);
            block(k, dim(paint, 0.9), [sh[0], 0.9 * s, -0.3 * s], [1.3 * s, 1.3 * s, 1.5 * s], 0.2);
            block(k, C.gunmetal, [sh[0], 0.1 * s, -0.4 * s], [1.4 * s, 0.9 * s, 1.4 * s], 0.25);
          });
        }
      }
      k.tint = 0;
      if (b === 2) fire(k, [0.4 * s, 2.6 * s, 0.4 * s], 1.4 * s);
      k.tint = f.tint;
    }));
  });
  done(k);
  return { top: H * 1.15, debris: paint, light: b === 2 ? LX.ember.clone() : undefined, lightPower: 50 };
}

// --- The crouched gunner ------------------------------------------------------------------------------------------

/**
 * The crouched gunner (a line mech; Ed, 2026-12-10, his concepts): `H` tall standing, built crouched low and wide in its
 * lane: heavily armoured legs bent hard, the knees splayed out and forward under hazard-striped guards, the shins bent
 * back in to its feet; a compact hunched torso; on each
 * shoulder a box launcher of round tube caps trimmed in yellow and black, raised to fire; for forearms, twin-barrel
 * rotary cannons that spin up in bursts. Builds 0 as found, 1 another pose, 2 burning.
 */
export function hunkerMech(k: Kit, H: number, asked: number, rng: Rng, toward = false, faction?: Faction): MachineBuilt {
  const b = upright(asked);
  const s = H / 12;
  const f = frameFor(k, b, rng, s, [MACHINE.warGrey, FADED.slate, OLIVE, FADED.primer], toward, faction);
  const { paint } = f;
  // Wider and lower (Ed, 2026-12-10, question 588): the hips low and wide, the knees splayed out over the lanes beside
  // it, well above the clearance, each shin bent back in to the lane before it comes down below it.
  const hipY = H * 0.3;
  // Two in five stand sideways (mechs.ts `lowerBody`): the legs turned a quarter round, the crouch spread along the road.
  const sw = sidewaysBy(k, 0.4);
  k.frame([0, 0, 0], [0, toward ? Math.PI : 0, 0], 1, () => {
    const legs = (): void => { for (const side of [-1, 1]) {
      const x = side * (sw ? 1.1 * s : 0.52);
      const z = sw ? 0 : side * 0.5 * s;
      const hip: V3 = [side * 1.8 * s, hipY, z + (sw ? 0 : 0.5 * s)];
      const knee: V3 = [side * Math.max(1.45, 1.6 * s), CLEAR + 0.6 + 0.6 * s, z - 1.4 * s];
      const shin: V3 = [side * 0.6, CLEAR + 0.25 + 0.4 * s, z - 0.6 * s];
      const ankle: V3 = [x, 0.55, z + 0.5 * s];
      part(f, outer(f, 'mechLeg'), hip, null, () => part(f, 'mechStep', hip, sw ? [0, 0, 1] : [1, 0, 0], () => {
        k.cyl('metal', C.gunmetal, hip, 0.75 * s, 1.1 * s, 'x', 12);
        k.beam('paint', paint, hip, knee, 1.2 * s, 1.3 * s);
        // The knee guard, hazard-striped down its front, out over the next lane, high.
        block(k, dim(paint, 0.85), [knee[0], knee[1] + 0.15 * s, knee[2] - 0.35 * s], [1.2 * s, 1.1 * s, 0.6 * s], 0.2, [0.25, 0, 0]);
        stripes(k, knee[0], knee[1] - 0.3 * s, knee[1] + 0.6 * s, knee[2] - 0.68 * s, 1.0 * s, 5);
        // The shin, back in toward the lane, a joint, and down to the ankle, armoured; a broad pad of a foot.
        k.beam('paint', dim(paint, 0.9), knee, shin, 0.9 * s, 0.9 * s);
        k.cyl('metal', C.gunmetal, shin, Math.min(0.4 * s, 0.4), Math.min(0.8 * s, 0.8), 'x', 10);
        k.beam('paint', dim(paint, 0.88), shin, ankle, Math.min(0.85, 0.9 * s), 0.9 * s);
        k.beam('metal', C.chrome, [knee[0], knee[1] - 0.2 * s, knee[2] + 0.4 * s], [ankle[0], ankle[1] + 0.5 * s, ankle[2] - 0.1 * s], 0.16 * s);
        k.box('paint', C.dark, [x, 0.2, z], [Math.min(0.95, 1.0 * s), 0.4, Math.min(2.2 * s, 2.2)]);
        k.box('glow', LX.reflect, [x + side * 0.45, 0.25, z], [0.01, 0.08, 0.8 * s]);
      }, side > 0 ? 0.5 : 0));
    } };
    if (sw) k.frame([0, 0, 0], [0, Math.PI / 2, 0], 1, legs);
    else legs();
    part(f, outer(f, 'mechPelvis'), [0, hipY + 0.3 * s, 0], null, () => block(k, C.gunmetal, [0, hipY + 0.1 * s, 0.3 * s], [2.6 * s, 1.0 * s, 1.8 * s], 0.25));
    const waist: V3 = [0, hipY + 0.5 * s, 0.3 * s];
    if (b !== 2) k.fightAs('mech', true).mark('pivot', waist);
    part(f, outer(f, 'mechTorso'), waist, null, () => k.frame(waist, [-0.18, b === 1 ? 0.35 : 0, 0], 1, () => {
      k.markFront([0, 0, -1]).mark('chest', [0, 1.4 * s, -1.2 * s]).mark('muzzle', [2.3 * s, 0.6 * s, -4.4 * s]);
      // The torso: compact and hunched, an armoured cowl over a slit of a viewport.
      block(k, paint, [0, 1.5 * s, 0], [3.2 * s, 2.4 * s, 2.8 * s], 0.2);
      block(k, dim(paint, 0.85), [0, 2.4 * s, -0.6 * s], [2.6 * s, 0.9 * s, 2.0 * s], 0.25, [0.2, 0, 0]);
      head(f, [0, 1.8 * s, -1.4 * s], () => {
        k.box('metal', C.glass, [0, 1.8 * s, -1.45 * s], [1.4 * s, 0.4 * s, 0.1]);
        k.tint = 0;
        lamp(k, L.red, [0, 1.8 * s, -1.52 * s], [1.0 * s, 0.1 * s, 0.02]);
        k.tint = f.tint;
      });
      block(k, dim(paint, 0.75), [0, 1.3 * s, 1.7 * s], [2.4 * s, 1.8 * s, 0.8 * s], 0.2);
      bell(k, [0, 1.0 * s, 2.2 * s], 0.4 * s, f.live);
      for (const side of [-1, 1]) {
        // The box launcher on its shoulder: tube caps in rows, a hazard band round its face; raised to fire.
        const sh: V3 = [side * 2.0 * s, 2.6 * s, 0.2 * s];
        arm(f, 'mechElevate', sh, side, () => {
          block(k, dim(paint, 0.9), [side * 2.3 * s, 3.0 * s, 0.2 * s], [1.8 * s, 1.5 * s, 2.2 * s], 0.15);
          for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) {
            const at: V3 = [side * 2.3 * s + (i - 1) * 0.52 * s, 3.0 * s + (j - 0.5) * 0.6 * s, -0.92 * s];
            k.cyl('paint', HAZARD_YELLOW, at, 0.23 * s, 0.06, 'z', 10);
            k.cyl('metal', C.dark, [at[0], at[1], at[2] - 0.03], 0.16 * s, 0.04, 'z', 10);
          }
          for (const y of [2.3, 3.7]) stripes(k, side * 2.3 * s, (y - 0.06) * s, (y + 0.06) * s, -0.9 * s, 1.8 * s, 1);
          for (let i = 0; i < 6; i++) k.box('paint', i % 2 ? HAZARD_BLACK : HAZARD_YELLOW, [side * 2.3 * s + (i - 2.5) * 0.3 * s, 2.3 * s, -0.91 * s], [0.3 * s, 0.14 * s, 0.03]);
        });
        // The forearm: a twin-barrel rotary cannon, hanging forward from the shoulder, the barrels spinning up in bursts.
        const elbow: V3 = [side * 2.0 * s, 0.5 * s, -0.5 * s];
        arm(f, 'mechLevel', [side * 1.8 * s, 1.9 * s, 0], side, () => {
          k.beam('paint', dim(paint, 0.85), [side * 1.8 * s, 1.9 * s, 0], elbow, 0.8 * s);
          k.cyl('metal', C.gunmetal, [elbow[0], elbow[1], elbow[2] - 1.0 * s], 0.55 * s, 2.2 * s, 'z', 12);
          part(f, 'mechSpin', [elbow[0], elbow[1], 0], [0, 0, 1], () => {
            for (const dx of [-0.2, 0.2]) k.cyl('metal', C.dark, [elbow[0] + dx * s, elbow[1], elbow[2] - 3.0 * s], 0.11 * s, 2.2 * s, 'z', 8);
            k.box('metal', C.gunmetal, [elbow[0], elbow[1], elbow[2] - 3.6 * s], [0.75 * s, 0.25 * s, 0.15 * s]);
          });
        });
      }
      k.tint = 0;
      if (b === 2) fire(k, [0.3 * s, 2.0 * s, 0.3 * s], 1.3 * s);
      k.tint = f.tint;
    }));
  });
  done(k);
  return { top: H * 1.15, debris: paint, light: b === 2 ? LX.ember.clone() : undefined, lightPower: 50 };
}

// --- The egg walker -----------------------------------------------------------------------------------------------

/** The crew's emblem on the egg walker's hull: a cracked egg over two bars, cream on a dark disc (its own). */
function emblem(k: Kit, at: V3, r: number, ry: number): void {
  k.frame(at, [0, ry, 0], 1, () => {
    k.cyl('paint', HAZARD_BLACK, [0, 0, 0], r, 0.03, 'z', 14);
    k.put('paint', FADED.cream, SPHERE, [0, 0.12 * r, -0.03], [0.9 * r, 1.15 * r, 0.04]);
    for (let i = 0; i < 3; i++) k.box('paint', HAZARD_BLACK, [(i - 1) * 0.22 * r, 0.25 * r + (i % 2) * 0.1 * r, -0.06], [0.08 * r, 0.3 * r, 0.02], [0, 0, (i % 2 ? 1 : -1) * 0.6]);
    for (const y of [-0.62, -0.82]) k.box('paint', FADED.cream, [0, y * r, -0.04], [1.2 * r, 0.12 * r, 0.02]);
  });
}

/**
 * The egg walker (a scout; Ed, 2026-12-10, his concepts): `H` tall in its lane, one big bulbous pear-shaped hull sitting
 * straight on two short heavy legs with clawed feet (three claws and a spur, one foot ahead of the other); a viewport
 * slit across its front, exhaust stacks and a whip antenna on its back, stencilled hull numbers and its crew's emblem,
 * two long arms hanging at its sides (since question 588), the right hand holding a long rifle; the paint chipped to the primer in flecks. Builds 0 as found, 1 another pose,
 * 2 burning.
 */
export function ovoidMech(k: Kit, H: number, asked: number, rng: Rng, toward = false, faction?: Faction): MachineBuilt {
  const b = upright(asked);
  const s = H / 8;
  const f = frameFor(k, b, rng, s, [FADED.sage, OLIVE, FADED.rustBrown, FADED.mustard, MACHINE.warGrey], toward, faction);
  const { paint } = f;
  const hipY = Math.max(H * 0.33, CLEAR + 0.7 * s + 0.1);
  k.frame([0, 0, 0], [0, toward ? Math.PI : 0, 0], 1, () => {
    for (const side of [-1, 1]) {
      const x = side * 0.5;
      const z = side * 0.6 * s;
      const hip: V3 = [side * 0.9 * s, hipY, z * 0.5];
      const knee: V3 = [x, Math.max(hipY * 0.62, CLEAR - 0.4), z - 0.6 * s];
      const ankle: V3 = [x, 0.45, z + 0.25 * s];
      part(f, outer(f, 'mechLeg'), hip, null, () => part(f, 'mechStep', hip, [1, 0, 0], () => {
        k.cyl('metal', C.gunmetal, hip, 0.55 * s, 0.8 * s, 'x', 12);
        k.beam('paint', dim(paint, 0.9), hip, knee, Math.min(0.75, 1.0 * s), 1.0 * s);
        k.cyl('metal', C.gunmetal, knee, Math.min(0.4, 0.45 * s), Math.min(0.8, 0.9 * s), 'x', 10);
        k.beam('paint', dim(paint, 0.85), knee, ankle, Math.min(0.8, 0.85 * s), 0.85 * s);
        // Three claws forward and a spur behind, all in the lane.
        for (const t of [-1, 0, 1]) k.beam('paint', C.dark, [x, 0.35, z], [x + t * 0.3, 0.04, z - 1.1 * s], 0.22, 0.2);
        k.beam('paint', C.dark, [x, 0.35, z], [x, 0.04, z + 0.8 * s], 0.2, 0.18);
        k.box('glow', LX.reflect, [x + side * 0.42, 0.55, z], [0.01, 0.1, 0.4 * s]);
      }, side > 0 ? 0.5 : 0));
    }
    // What it stands among, by its dice (the redesign pass: crates, rubble, a car, a barricade, a lamppost, or nothing).
    const waist: V3 = [0, hipY + 0.3 * s, 0];
    if (b !== 2) k.fightAs('mech', true).mark('pivot', waist);
    part(f, outer(f, 'mechTorso'), waist, null, () => k.frame(waist, [0, b === 1 ? 0.35 : 0, 0], 1, () => {
      k.markFront([0, 0, -1]).mark('chest', [0, 1.5 * s, -1.5 * s]).mark('muzzle', [2.05 * s, CLEAR + 0.7 - waist[1], -4.8 * s]);
      // The hull: a pear, its broad belly low, rounding up to a narrower crown; a seam belt round its waist.
      k.put('paint', paint, SPHERE, [0, 1.0 * s, 0], [3.9 * s, 2.5 * s, 3.8 * s]);
      k.put('paint', paint, SPHERE, [0, 1.75 * s, 0.1 * s], [3.0 * s, 2.3 * s, 3.1 * s]);
      k.cyl('metal', dim(paint, 0.7), [0, 1.2 * s, 0], 1.9 * s, 0.18 * s, 'y', 18);
      // Its paint chipped to the primer in flecks over the hull.
      for (let i = 0; i < 14; i++) {
        const a = range(k.seeds, -2.4, 2.4);
        const y = range(k.seeds, 0.6, 2.6);
        const rr = y < 1.4 ? 1.92 : 1.5 * (1 - (y - 1.4) / 1.6) + 0.3;
        k.box('paint', FADED.primer, [Math.sin(a) * rr * s, y * s, -Math.cos(a) * rr * s], [0.18 * s, 0.08 * s, 0.12 * s], [0, -a, 0]);
      }
      // The viewport slit across its front, a brow over it.
      k.box('metal', C.glass, [0, 1.9 * s, -1.5 * s], [1.6 * s, 0.3 * s, 0.1]);
      k.tint = 0;
      lamp(k, L.window, [0, 1.9 * s, -1.56 * s], [1.2 * s, 0.1 * s, 0.02]);
      k.tint = f.tint;
      block(k, dim(paint, 0.8), [0, 2.15 * s, -1.35 * s], [1.9 * s, 0.25 * s, 0.6 * s], 0.3, [0.3, 0, 0]);
      // Stencilled hull numbers on each flank, and the crew's emblem on its left front.
      for (const side of [-1, 1]) for (let i = 0; i < 3; i++) {
        const z0 = (-0.3 + i * 0.32) * s;
        k.box('paint', FADED.cream, [side * 1.94 * s, 1.15 * s, z0], [0.02, 0.42 * s, 0.07 * s]);
        if (i !== 1) k.box('paint', FADED.cream, [side * 1.94 * s, 1.36 * s, z0 + 0.1 * s], [0.02, 0.06 * s, 0.22 * s]);
      }
      emblem(k, [-1.15 * s, 1.25 * s, -1.55 * s], 0.32 * s, -0.55);
      // On its back: two exhaust stacks, a whip antenna, a stowage rack.
      for (const side of [-1, 1]) {
        k.cyl('metal', C.gunmetal, [side * 0.55 * s, 2.9 * s, 1.0 * s], 0.18 * s, 1.6 * s, 'y', 10);
        k.cyl('metal', C.dark, [side * 0.55 * s, 3.72 * s, 1.0 * s], 0.2 * s, 0.1 * s, 'y', 10);
      }
      k.cyl('metal', C.steel, [0.8 * s, 3.4 * s, 0.7 * s], 0.025 * s, 2.6 * s, 'y', 5);
      lamp(k, L.red, [0.8 * s, 4.7 * s, 0.7 * s], [0.1 * s, 0.1 * s, 0.1 * s], k.failing());
      // A sensor on its crown that scans, and follows the riders when they are in front.
      head(f, [-0.3 * s, 3.3 * s, -0.3 * s], () => {
        k.cyl('metal', C.gunmetal, [-0.3 * s, 3.4 * s, -0.3 * s], 0.25 * s, 0.3 * s, 'y', 10);
        k.box('paint', C.gunmetal, [-0.3 * s, 3.65 * s, -0.4 * s], [0.6 * s, 0.3 * s, 0.5 * s]);
        lamp(k, L.cool, [-0.3 * s, 3.65 * s, -0.66 * s], [0.4 * s, 0.08 * s, 0.02]);
      });
      k.box('metal', C.gunmetal, [0, 1.4 * s, 1.75 * s], [1.6 * s, 0.9 * s, 0.4 * s]);
      // Two long arms hanging from its shoulders (Ed, 2026-12-10, question 588: "give the egg walker arms"), their
      // hands low at its sides but over a bike's head (above the clearance, so they may swing out over the next lanes
      // as it turns); the right hand holds the long rifle, raised to aim; the left swings.
      const handLow = CLEAR + 0.3 - waist[1];
      for (const side of [-1, 1]) {
        const sh: V3 = [side * 1.75 * s, 1.85 * s, 0];
        const elbow: V3 = [side * 2.15 * s, Math.max(0.9 * s, handLow + 1.2 * s), 0.15 * s];
        const hand: V3 = [side * 2.05 * s, handLow + 0.35 * s, -0.35 * s];
        arm(f, side > 0 ? 'mechLevel' : 'mechSwing', sh, side, () => {
          k.put('paint', dim(paint, 0.9), SPHERE, sh, [0.95 * s, 0.95 * s, 0.95 * s]);
          k.beam('paint', dim(paint, 0.85), sh, elbow, 0.5 * s, 0.55 * s);
          k.cyl('metal', C.gunmetal, elbow, 0.3 * s, 0.55 * s, 'x', 10);
          k.beam('paint', paint, elbow, hand, 0.6 * s, 0.65 * s);
          k.beam('metal', C.chrome, [elbow[0], elbow[1] - 0.1 * s, elbow[2] + 0.3 * s], [hand[0], hand[1] + 0.3 * s, hand[2] + 0.25 * s], 0.1 * s);
          // The hand: a heavy mitt of three fingers and a thumb.
          block(k, C.gunmetal, [hand[0], hand[1] - 0.05 * s, hand[2]], [0.55 * s, 0.5 * s, 0.6 * s], 0.3);
          for (const t of [-1, 0, 1]) k.box('metal', C.dark, [hand[0] + t * 0.17 * s, hand[1] - 0.32 * s, hand[2] - 0.2 * s], [0.12 * s, 0.25 * s, 0.14 * s]);
          if (side > 0) {
            // The long rifle in its hand, along its line of sight.
            k.box('metal', C.gunmetal, [hand[0], hand[1], hand[2] - 0.8 * s], [0.35 * s, 0.45 * s, 1.4 * s]);
            k.cyl('metal', C.dark, [hand[0], hand[1] + 0.05 * s, hand[2] - 3.0 * s], 0.09 * s, 3.4 * s, 'z', 8);
            k.box('metal', C.gunmetal, [hand[0], hand[1] + 0.32 * s, hand[2] - 1.2 * s], [0.12 * s, 0.22 * s, 0.6 * s]);
          }
        });
      }
      k.tint = 0;
      if (b === 2) fire(k, [0.2 * s, 2.4 * s, 0.4 * s], 1.0 * s);
      k.tint = f.tint;
    }));
  });
  done(k);
  return { top: H * 1.15, debris: paint, light: b === 2 ? LX.ember.clone() : undefined, lightPower: 40 };
}

// --- The hunchback ------------------------------------------------------------------------------------------------

/**
 * The hunchback (a siege mech over two lanes; Ed, 2026-12-10, his concepts): `H` tall across the lanes either side of
 * `cx`, `wide` from the middle to each lane's centre. A huge rounded rear hull overhanging forward over two powerful
 * reverse-jointed legs (one into each lane: a thigh forward to the knee, a shin back to a high heel, a long clawed foot),
 * a ball cockpit at its front, a long rail gun slung under it, a turret gun on top that turns and lifts, missile tubes
 * jutting from its sides; its legs and long splayed feet close its lanes (the redesign pass: no curtains), a standing
 * one's lanes now and then holding what it stands among. With a moving `foot` that leg stomps down or lifts (its
 * shadow as the siege mech's), and with `walk` it walks
 * (motion.ts `mechWalk`). Builds 0 as found, 1 another pose, 2 burning.
 */
export function hunchMech(k: Kit, rng: Rng, spec: LanesSpec): MachineBuilt {
  const { H, cx, wide, toward = false, foot, faction, walk = false, tracks = false } = spec;
  const b = upright(spec.b);
  const s = H / 8;
  const f = frameFor(k, b, rng, s, [MACHINE.warGrey, OLIVE, FADED.slate, FADED.rustBrown], toward, faction, foot);
  const { paint } = f;
  const fs = f.foot ? f.foot.side : 0;
  const hipY = H * 0.48;
  const halfHull = wide + 0.6 * s;
  // On tracks (Ed, 2026-12-10: "These look much better with 2 and 3 lane ones"): a standing one only, a track unit under
  // each lane up to its hull.
  const tracked = tracks && !f.foot && !walk;
  // Its gait (Ed, 2026-12-13; `gaitOf`): walking, or a moving foot stepping and the other leg between; else it stands.
  const feetOf = (side: number): number => (fs === side ? (f.foot!.stomp ? 1 : 2) : 0);
  k.frame([cx, 0, 0], [0, toward ? Math.PI : 0, 0], 1, () => {
    if (!tracked) gaitOf(f, hipY + 0.3 * s, [feetOf(-1), feetOf(1)], walk);
    if (tracked) laneTracks(k, [-wide, wide], 0, hipY + 0.6 * s, -Math.min(3.8 * s, 6.0), Math.min(2.8 * s, 5.0), 0.4 * s, s);
    if (!tracked) for (const side of [-1, 1]) {
      const lx = side * wide;
      const hip: V3 = [side * (halfHull - 0.4 * s), hipY + 0.3 * s, 0.8 * s];
      const knee: V3 = [side * (halfHull + 0.4 * s), Math.max(hipY - 0.6 * s, CLEAR + 1.0), -1.0 * s];
      const heel: V3 = [lx, CLEAR + 0.3 + 0.4 * s, 1.3 * s];
      const ball: V3 = [lx, 0.3, 0.1 * s];
      const moving: MotionKind = legKind(f, feetOf(side), feetOf(-side), side < 0 ? 0 : 1, walk);
      part(f, moving, hip, null, () => part(f, 'mechStep', hip, [1, 0, 0], () => {
        // (Ed, 2026-12-12, in the workshop: "make legs thicker", and on the titans' "make legs and feet chunkier".)
        k.cyl('metal', C.gunmetal, hip, 1.1 * s, 1.5 * s, 'x', 12);
        k.beam('paint', paint, hip, knee, 1.7 * s, 1.9 * s);
        block(k, dim(paint, 0.9), [(hip[0] + knee[0]) / 2, (hip[1] + knee[1]) / 2, (hip[2] + knee[2]) / 2 - 0.5 * s], [1.6 * s, 1.4 * s, 0.6 * s], 0.25);
        block(k, dim(paint, 0.85), knee, [1.7 * s, 1.6 * s, 1.8 * s], 0.3);
        k.beam('paint', dim(paint, 0.9), knee, heel, 1.4 * s, 1.5 * s);
        block(k, dim(paint, 0.8), [(knee[0] + heel[0]) / 2, (knee[1] + heel[1]) / 2, (knee[2] + heel[2]) / 2 + 0.6 * s], [1.2 * s, 1.6 * s, 0.5 * s], 0.25);
        for (const dx of [-0.4, 0.4]) k.beam('metal', C.chrome, [knee[0] + dx * s, knee[1] - 0.2 * s, knee[2] + 0.6 * s], [heel[0] + dx * s, heel[1] + 0.4 * s, heel[2] + 0.1 * s], 0.18 * s);
        // Below the clearance only the heel, the foot and its claws, in the lane.
        k.cyl('metal', C.gunmetal, heel, Math.min(0.6 * s, 0.6), Math.min(1.2 * s, 1.3), 'x', 10);
        k.beam('metal', C.gunmetal, heel, ball, Math.min(0.85 * s, 1.0), 0.8 * s);
        block(k, C.gunmetal, [lx, 0.35, ball[2]], [Math.min(1.3 * s, 1.5), 0.6, Math.min(1.1 * s, 1.2)], 0.3);
        for (const t of [-1, 0, 1]) k.beam('paint', C.dark, ball, [lx + t * 0.55, 0.05, ball[2] - 1.4 * s], 0.42, 0.34);
        k.beam('paint', C.dark, ball, [lx, 0.05, ball[2] + 1.0 * s], 0.38, 0.32);
        sole(k, [lx, 0.02, ball[2] - 0.5 * s], [Math.min(1.3 * s, 1.6), Math.min(2.0 * s, 2.2)]);
        k.box('glow', LX.reflect, [lx + side * 0.5, 0.35, ball[2]], [0.01, 0.08, 0.5 * s]);
      }, side > 0 ? 0.5 : 0));
    }
    // No curtains (Ed, 2026-12-10, the redesign pass): its legs and long feet close its lanes; a standing one's lane may
    // hold what it stands among; a moving foot's lane has its shadow where the foot comes down, and nothing else.
    for (const side of [-1, 1]) {
      const x = side * wide;
      if (fs === side) k.put('paint', 0x060607, cylGeo(16), [x, 0.012, -0.4 * s], [Math.min(1.9, 2.0 * s), 0.02, Math.min(2.4, 2.6 * s)]);
    }
    // The hull: the great rounded hump behind, overhanging forward to a lower brow; the ball cockpit under its front;
    // the rail gun slung beneath.
    part(f, outer(f, 'mechPelvis'), [0, hipY + 1.0 * s, 0], null, () => {
      k.put('paint', paint, SPHERE, [0, hipY + 1.9 * s, 0.9 * s], [2 * halfHull, 3.4 * s, 6.0 * s]);
      k.put('paint', dim(paint, 0.9), SPHERE, [0, hipY + 1.2 * s, -1.7 * s], [1.4 * halfHull, 2.0 * s, 3.4 * s]);
      k.cyl('metal', dim(paint, 0.7), [0, hipY + 1.5 * s, 0.9 * s], halfHull * 1.0, 0.16 * s, 'y', 20);
      k.put('paint', dim(paint, 0.8), SPHERE, [0, hipY + 0.6 * s, -2.9 * s], [2.0 * s, 2.0 * s, 2.0 * s]);
      k.put('metal', C.glass, SPHERE, [0, hipY + 0.65 * s, -3.55 * s], [1.3 * s, 1.0 * s, 0.9 * s]);
      k.tint = 0;
      lamp(k, L.window, [0, hipY + 0.65 * s, -3.98 * s], [0.6 * s, 0.14 * s, 0.02]);
      k.tint = f.tint;
      const railY = Math.max(hipY - 0.2 * s, CLEAR + 0.4);
      k.box('metal', C.gunmetal, [0, railY, -1.0 * s], [0.6 * s, 0.5 * s, 5.0 * s]);
      for (const dx of [-0.18, 0.18]) k.box('metal', C.dark, [dx * s, railY, -5.4 * s], [0.14 * s, 0.24 * s, 4.0 * s]);
      k.tint = 0;
      for (let i = 0; i < 4; i++) k.box('glow', PLASMA_BLUE, [0, railY - 0.26 * s, (-1.5 - i * 1.0) * s], [0.35 * s, 0.03, 0.3 * s]);
      k.tint = f.tint;
      // Missile tubes jutting from each side, red-capped.
      // (each side's tubes in a bright colour of their own: Ed, 2026-12-13, "Can the missiles be more colourful?")
      for (const side of [-1, 1]) for (let i = 0; i < 3; i++) {
        const at: V3 = [side * (halfHull + 0.1 * s), hipY + (2.2 + 0.5 * (i % 2)) * s, (0.4 + i * 0.7) * s];
        const look = missileLook(k, side > 0 ? 1 : 2);
        k.tint = 0;
        ownColours(k, () => k.cyl('paint', i % 2 ? look.tip : look.band, at, 0.25 * s, 1.2 * s, 'x', 10));
        k.tint = f.tint;
        k.tint = 0;
        k.cyl('glow', L.red, [at[0] + side * 0.61 * s, at[1], at[2]], 0.17 * s, 0.03, 'x', 10);
        k.tint = f.tint;
      }
      bell(k, [0, hipY + 1.4 * s, 3.9 * s], 0.6 * s, f.live);
    });
    // Its warning beacons over a moving foot, on the hump's flank, front and back.
    if (fs) for (const zf of [-1, 1]) warningBeacon(f, [fs * (halfHull - 1.2 * s), hipY + 3.1 * s, (0.9 + zf * 1.8) * s], 1.0 * s);
    // The turret gun on top, turning toward the riders and its foes, the gun lifting; a sensor mast beside it.
    const pivot: V3 = [0, hipY + 3.5 * s, 0.2 * s];
    if (b !== 2) k.fightAs('mech', true).mark('pivot', pivot);
    part(f, outer(f, 'mechTorso'), pivot, null, () => k.frame(pivot, [0, b === 1 ? 0.35 : 0, 0], 1, () => {
      k.markFront([0, 0, -1]).mark('chest', [0, 0.4 * s, 0]).mark('muzzle', [0, 0.5 * s, -4.6 * s]);
      block(k, dim(paint, 0.85), [0, 0.35 * s, 0], [2.0 * s, 0.8 * s, 2.2 * s], 0.3);
      arm(f, 'mechElevate', [0, 0.5 * s, -0.8 * s], 1, () => {
        k.cyl('metal', C.gunmetal, [0, 0.5 * s, -2.6 * s], 0.24 * s, 3.6 * s, 'z', 10);
        k.cyl('metal', C.dark, [0, 0.5 * s, -4.5 * s], 0.34 * s, 0.4 * s, 'z', 10);
      });
      head(f, [0.8 * s, 0.8 * s, 0.5 * s], () => {
        k.box('paint', C.gunmetal, [0.8 * s, 1.05 * s, 0.5 * s], [0.6 * s, 0.4 * s, 0.5 * s]);
        lamp(k, L.cool, [0.8 * s, 1.05 * s, 0.24 * s], [0.4 * s, 0.08 * s, 0.02]);
      });
      k.tint = 0;
      if (b === 2) fire(k, [0.2 * s, 0.9 * s, 0.6 * s], 1.3 * s);
      k.tint = f.tint;
    }));
  });
  done(k);
  return { top: H * 1.15, debris: paint, light: b === 2 ? LX.ember.clone() : undefined, lightPower: 60 };
}

// --- The stilt lander ---------------------------------------------------------------------------------------------

/**
 * The stilt lander (a siege mech over three lanes; Ed, 2026-12-10, his concepts): `H` tall across three lanes centred
 * on `cx`, `wide` between lanes. A wide angular white hull carried high on two long legs (since question 588), one into
 * each outer lane, a great armoured knee out over the lane beside it, each down to a huge block foot split into three
 * toe blocks broad across its lane, a heel behind; in the middle lane its cargo stacked under its belly and a loading ramp let down from
 * its stern to the road, crates at its foot; side pods with round lamps, thin crane arms folded under them,
 * orange accent panels; a sensor turret on top that turns. Builds 0 as found, 1 another pose, 2 burning.
 */
export function stiltMech(k: Kit, rng: Rng, spec: LanesSpec): MachineBuilt {
  const { H, cx, wide, toward = false, faction } = spec;
  const b = upright(spec.b);
  const s = H / 10;
  const f = frameFor(k, b, rng, s, [WHITE, WHITE, FADED.offWhite, FADED.cream], toward, faction);
  const { paint } = f;
  const hullY = H * 0.62;
  const halfHull = wide + 1.6 * s;
  k.frame([cx, 0, 0], [0, toward ? Math.PI : 0, 0], 1, () => {
    // Two legs (Ed, 2026-12-10, question 588: "two legs instead of four"), one into each outer lane: from the hull's
    // flank out to a great armoured knee over the lane beside it, down to an ankle in the lane and a huge block foot
    // split into three toe blocks, broad across the lane, with a heel behind.
    for (const side of [-1, 1]) {
      {
        const lx = side * wide;
        const z = 0;
        const hip: V3 = [side * (halfHull - 0.6 * s), hullY, z];
        const knee: V3 = [side * (halfHull + 1.0 * s), hullY * 0.55, z - 0.6 * s];
        const ankle: V3 = [lx, CLEAR + 0.6, z];
        part(f, outer(f, 'mechLeg'), hip, null, () => part(f, 'mechStep', hip, [1, 0, 0], () => {
          k.cyl('metal', C.gunmetal, hip, 0.7 * s, 1.0 * s, 'x', 12);
          k.beam('paint', paint, hip, knee, 0.95 * s, 1.1 * s);
          block(k, ORANGE, knee, [1.1 * s, 1.1 * s, 1.3 * s], 0.3);
          block(k, dim(paint, 0.9), [knee[0], knee[1] + 0.3 * s, knee[2] - 0.5 * s], [1.0 * s, 1.4 * s, 0.4 * s], 0.25, [0.2, 0, 0]);
          k.beam('paint', dim(paint, 0.9), knee, ankle, 0.8 * s, 0.9 * s);
          k.beam('metal', C.chrome, [knee[0], knee[1] - 0.3 * s, knee[2] + 0.5 * s], [ankle[0], ankle[1] + 0.6 * s, ankle[2] + 0.4 * s], 0.15 * s);
          // Below the clearance the lower leg and the block foot, split into toe blocks, in the lane.
          k.beam('metal', C.gunmetal, ankle, [lx, 0.9, z], Math.min(0.5 * s, 0.55), Math.min(0.5 * s, 0.6));
          k.cyl('metal', C.gunmetal, [lx, 0.95, z], Math.min(0.32 * s, 0.35), Math.min(0.7 * s, 0.7), 'x', 10);
          for (const t of [-1, 0, 1]) block(k, dim(paint, 0.8), [lx + t * 0.6, 0.42, z - 0.55 * s], [0.52, 0.84, Math.min(2.2 * s, 2.4)], 0.25);
          block(k, dim(paint, 0.75), [lx, 0.4, z + 0.9 * s], [0.9, 0.8, Math.min(1.0 * s, 1.1)], 0.25);
          k.box('paint', C.dark, [lx, 0.1, z - 0.3 * s], [1.75, 0.2, Math.min(2.6 * s, 2.8)]);
          k.box('glow', LX.reflect, [lx, 0.6, z - 0.55 * s - Math.min(1.1 * s, 1.2) - 0.01], [1.5, 0.07, 0.01]);
        }, side > 0 ? 0.5 : 0));
      }
      // No shield (the redesign pass): its feet set apart close the lane; now and then what it stands among.
      standAmong(f, side * wide, 0, 0.6);
    }
    // The loading ramp, let down from its stern to the road in the middle lane, crates at its foot; and its cargo stacked
    // under its belly, closing the middle lane whichever way it faces.
    block(k, 0x4a4a36, [0, 0.8, 0], [1.8, 1.6, 2.6], 0.1);
    k.box('metal', 0x5a4a2a, [0.2, 1.85, 0.3], [1.2, 0.5, 1.4]);
    k.tint = 0;
    for (const zf of [-1, 1]) k.box('glow', LX.reflect, [0, 1.1, zf * 1.31], [1.4, 0.07, 0.01]);
    k.tint = f.tint;
    // (at its stern: a loading ramp, the riders meet it whichever way the lander faces)
    const rampTop: V3 = [0, hullY - 0.6 * s, 1.0 * s];
    const rampFoot: V3 = [0, 0.1, 1.0 * s + (hullY - 0.6 * s) * 0.75];
    k.beam('paint', dim(paint, 0.75), rampTop, rampFoot, Math.min(1.8, 1.9 * s), 0.2 * s);
    for (const side of [-1, 1]) k.beam('metal', C.gunmetal, [side * 0.88, rampTop[1], rampTop[2]], [side * 0.88, rampFoot[1] + 0.3, rampFoot[2]], 0.08);
    // Crates under the ramp and down it: no way along the middle lane under the hull.
    for (const dx of [-0.45, 0.45]) k.box('metal', pick(k.seeds, [0x5a5a3a, 0x6a4a2a, 0x3a4a3a]), [dx, 0.55, rampFoot[2] - 1.6], [0.85, 1.1, 1.2], [0, range(k.seeds, -0.08, 0.08), 0]);
    k.box('metal', pick(k.seeds, [0x5a5a3a, 0x6a4a2a]), [0, 1.4, rampFoot[2] - 1.6], [0.9, 0.6, 1.0]);
    k.tint = 0;
    k.box('glow', LX.reflect, [0, 0.9, rampFoot[2] - 1.0], [1.4, 0.07, 0.01]);
    k.tint = f.tint;
    // The hull: wide and angular, chamfered, carried high; orange accent panels; side pods with round lamps and thin
    // crane arms folded under them.
    part(f, outer(f, 'mechPelvis'), [0, hullY + 1.0 * s, 0], null, () => {
      block(k, paint, [0, hullY + 0.9 * s, 0], [2 * halfHull, 1.8 * s, 6.4 * s], 0.35);
      block(k, dim(paint, 0.92), [0, hullY + 2.1 * s, 0.4 * s], [2 * halfHull - 1.6 * s, 0.9 * s, 5.0 * s], 0.4);
      block(k, dim(paint, 0.88), [0, hullY + 0.7 * s, -3.6 * s], [2 * halfHull - 2.0 * s, 1.2 * s, 1.4 * s], 0.4, [-0.4, 0, 0]);
      for (const side of [-1, 1]) k.box('paint', ORANGE, [side * (halfHull - 1.2 * s), hullY + 1.25 * s, -3.21 * s], [1.4 * s, 0.4 * s, 0.03]);
      k.tint = 0;
      for (let i = 0; i < 5; i++) k.box('glow', L.window, [(i - 2) * 0.9 * s, hullY + 1.1 * s, -3.22 * s], [0.5 * s, 0.14 * s, 0.02]);
      k.tint = f.tint;
      for (const side of [-1, 1]) {
        const px = side * (halfHull + 0.6 * s);
        block(k, dim(paint, 0.85), [px, hullY + 1.0 * s, -1.2 * s], [1.2 * s, 1.4 * s, 2.6 * s], 0.35);
        k.box('paint', ORANGE, [px + side * 0.61 * s, hullY + 1.0 * s, -1.2 * s], [0.03, 0.9 * s, 1.6 * s]);
        k.tint = 0;
        for (const dy of [-0.3, 0.3]) k.cyl('glow', L.white, [px, hullY + (1.0 + dy) * s, -2.52 * s], 0.22 * s, 0.04, 'z', 12);
        k.tint = f.tint;
        // A thin crane arm, folded under the pod, swinging a little.
        arm(f, 'mechSwing', [px, hullY + 0.3 * s, -1.6 * s], side, () => {
          k.beam('metal', C.steel, [px, hullY + 0.3 * s, -1.6 * s], [px, hullY - 1.4 * s, -2.6 * s], 0.14 * s);
          k.beam('metal', C.steel, [px, hullY - 1.4 * s, -2.6 * s], [px - side * 0.6 * s, hullY - 0.8 * s, -3.6 * s], 0.12 * s);
          k.box('metal', C.gunmetal, [px - side * 0.6 * s, hullY - 0.95 * s, -3.7 * s], [0.4 * s, 0.3 * s, 0.3 * s]);
        });
      }
    });
    // The sensor turret on top, turning toward the riders; a mast with a red lamp.
    const pivot: V3 = [0, hullY + 2.6 * s, 0.6 * s];
    if (b !== 2) k.fightAs('mech', false).mark('pivot', pivot);
    part(f, outer(f, 'mechTorso'), pivot, null, () => k.frame(pivot, [0, b === 1 ? 0.35 : 0, 0], 1, () => {
      k.markFront([0, 0, -1]).mark('chest', [0, 0.3 * s, 0]).mark('muzzle', [0, 0.4 * s, -1.6 * s]);
      k.put('paint', dim(paint, 0.9), SPHERE, [0, 0.3 * s, 0], [2.0 * s, 1.0 * s, 2.0 * s]);
      k.box('paint', ORANGE, [0, 0.35 * s, -0.95 * s], [1.0 * s, 0.25 * s, 0.1 * s]);
      // Its sensor eye, scanning and following the riders when they are in front.
      head(f, [0, 0.7 * s, -0.5 * s], () => {
        k.box('paint', C.gunmetal, [0, 0.85 * s, -0.6 * s], [0.8 * s, 0.35 * s, 0.6 * s]);
        k.tint = 0;
        lamp(k, L.cool, [0, 0.85 * s, -0.92 * s], [0.6 * s, 0.1 * s, 0.02]);
        k.tint = f.tint;
      });
      k.cyl('metal', C.steel, [0.6 * s, 1.2 * s, 0.4 * s], 0.03 * s, 1.6 * s, 'y', 5);
      lamp(k, L.red, [0.6 * s, 2.0 * s, 0.4 * s], [0.12 * s, 0.12 * s, 0.12 * s], k.failing());
      k.tint = 0;
      if (b === 2) fire(k, [0.3 * s, 0.4 * s, 0.4 * s], 1.4 * s);
      k.tint = f.tint;
    }));
  });
  done(k);
  return { top: H * 1.15, debris: paint, light: b === 2 ? LX.ember.clone() : undefined, lightPower: 60 };
}

const WHITE = 0xb8b8b2;
const PLASMA_BLUE = LX.blue;
