/**
 * The showroom's new variations (Ed, 2026-12-20, question 706: "new variations of the models, for Ed to pick"): new
 * models for the families a long run meets most often (`node scripts/repeat-census.cjs`), built with the catalogue's
 * own kit (`obstacleKit.ts`, `bigMachines.ts`, `tanks.ts`, `walkers.ts`) and drawn by the obstacles' own materials, so
 * no shader program is added. Every one fills its size class's box as its family does, so size still reads as danger,
 * and keeps its family's look (a cone is still a cone, a smash wall still a line of small things with a gate).
 *
 * None is registered in play: they are `Variant`s and barricades of their own, shown only on `/showroom.html`
 * (`src/showroom.ts`). Joining the game is Ed's choice, family by family: a variant joins by being added to the
 * catalogue (`CATALOGUE` in obstacleCatalogue.ts) with its weight; a barricade by joining `BARRICADES`.
 */
import * as THREE from 'three';
import { quietly } from './colors';
import { pick, range, type Rng } from '../sim/rng';
import { AMBER, C, cylGeo, dim, Kit, L, lattice, PLASMA, type Colour, type Model, type V3 } from './obstacleModels';

const colourHex = (c: Colour): number => (typeof c === 'number' ? c : c.getHex());
import {
  axles, BRIGHT_PAINTS, brightFinish, CAR_PAINTS, chevrons, COLUMN, CONE_ORANGE, cone, drum, FADED, fire, lamp, LX, OLIVE, POLICE, post, posed, rearEnd,
  SQ, truckCab, turned, tyreStack, underShadow, type CarSpec, type Gate, type Pose,
} from './obstacleKit';
import { beacons, flood, MACHINE, track, warnPanel, windows, type MachineBuilt } from './bigMachines';
import { tankBody, TANK_PAINTS, type TankSpec, type TankState } from './tanks';
import { FACTIONS, FACTION_IDS, outer, type Faction, type Frame } from './mechs';
import { walkerMech, WALKER_HEIGHT, type WalkerDesign } from './walkers';
import { missileLook, ownColours } from './missiles';
import { hashId } from './obstacleCatalogue';
import { packLivery } from './camo';
import type { Box, Variant } from './obstacleCatalogue';

const NEUTRAL = new THREE.Color(1.0, 0.84, 0.66);
const FIRELIGHT = new THREE.Color(1, 0.42, 0.06);
/** Hard plastic in the road-works' colours: red and white, as the cones' own sleeves are. */
const PLASTIC_RED = 0xc0281c;
const PLASTIC_WHITE = 0xd8d6d0;
const SAND = [0x9a8a62, 0x8a7a56, 0xa89670];
const TIMBER = 0x7a5a36;

/** A vehicle's paint and finish from its own dice, as the catalogue's cars take theirs (four in five bright). */
function paintOf(rng: Rng, faded: readonly number[] = CAR_PAINTS): Pick<CarSpec, 'paint' | 'finish'> {
  const f = brightFinish([range(rng, 0, 1), range(rng, 0, 1), range(rng, 0, 1)]);
  return f ? { paint: f.paint, finish: f.finish } : { paint: pick(rng, faded), finish: null };
}

// --- Tiny: 2, 3 and 5 ---------------------------------------------------------------------------------------------

/** A delineator post: a tall orange post on a heavy rubber foot, two reflective collars, a grab ring at its top. */
function delineator(k: Kit, at: V3, h: number, opts: { lamp?: boolean; down?: number; turn?: number } = {}): void {
  const trim = k.trim;
  k.trim = 0;
  k.frame(at, [0, opts.turn ?? 0, opts.down ?? 0], 1, () => {
    post(k, 'paint', 0x111113, [0, 0.04, 0], 0.22, 0.08, 10);
    post(k, 'paint', 0x111113, [0, 0.11, 0], 0.12, 0.06, 10);
    post(k, 'paint', CONE_ORANGE, [0, h * 0.5 + 0.06, 0], 0.07, h - 0.1, 10, 0.85);
    for (const y of [0.62, 0.8]) post(k, 'glow', LX.reflect, [0, h * y, 0], 0.075, h * 0.08, 10);
    k.put('paint', CONE_ORANGE, new THREE.TorusGeometry(0.07, 0.022, 5, 10), [0, h + 0.02, 0], [SQ, 1, 1], [0, Math.PI / 2, 0]);
    if (opts.lamp) k.sphere('glow', AMBER, [0, h + 0.12, 0], [0.11 * SQ, 0.11, 0.11], 1);
  });
  k.trim = trim;
}

/** A wheelie bin: its body, its lid (ajar by `lid`), its two wheels at the back; standing or knocked over (`down`). */
function wheelieBin(k: Kit, at: V3, h: number, paint: number, lid: number, down = 0, turn = 0): void {
  const w = h * 0.62;
  const d = h * 0.72;
  k.frame(at, [0, turn, 0], 1, () => k.frame([0, down ? w / 2 : 0, 0], [down, 0, 0], 1, () => {
    k.side('paint', paint, [[-d / 2, 0.06], [-d / 2 - 0.03, h], [d / 2 + 0.02, h], [d / 2, 0.06]], w);
    k.box('paint', dim(paint, 0.7), [0, h * 0.95, d / 2 + 0.03], [w * 0.9, 0.06, 0.06]);
    k.frame([0, h, d / 2], [-lid, 0, 0], 1, () => k.box('paint', dim(paint, 0.85), [0, 0.02, -d / 2 - 0.02], [w + 0.04, 0.04, d + 0.06]));
    for (const x of [-1, 1]) k.cyl('paint', C.rubber, [x * w * 0.42, 0.09, d / 2 + 0.02], 0.09, 0.07, 'x', 10);
    k.box('glow', LX.reflect, [0, h * 0.8, -d / 2 - 0.035], [w * 0.7, 0.05, 0.01]);
    k.tag([w / 2 + 0.01, h * 0.5, 0], d * 0.8, h * 0.5, 'x', Math.floor(range(k.seeds, 0, 8)));
  }));
}

/** A plastic water-filled barrier `len` long across x: a hollow block, its fill caps, its lugs, a reflective band. */
function waterBarrier(k: Kit, at: V3, len: number, h: number, colour: number, turn = 0): void {
  k.frame(at, [0, turn, 0], 1, () => {
    const t = k.trim;
    k.trim = 0.5;
    k.side('paint', colour, [[-0.26, 0], [-0.22, h * 0.25], [-0.1, h * 0.42], [-0.12, h], [0.12, h], [0.1, h * 0.42], [0.22, h * 0.25], [0.26, 0]], len);
    k.trim = t;
    for (const x of [-len * 0.3, len * 0.3]) post(k, 'paint', dim(colour, 0.75), [x, h + 0.02, 0], 0.07, 0.04, 8);
    for (const x of [-len / 2 - 0.05, len / 2 + 0.05]) k.box('paint', dim(colour, 0.8), [x, h * 0.6, 0], [0.12, h * 0.3, 0.12]);
    k.box('glow', LX.reflect, [0, h * 0.7, 0.115], [len * 0.7, 0.06, 0.01]);
    k.box('glow', LX.reflect, [0, h * 0.7, -0.115], [len * 0.7, 0.06, 0.01]);
  });
}

/** A pallet: top slats, three bearers, bottom boards. */
function pallet(k: Kit, at: V3, w: number, d: number, turn = 0, colour: Colour = TIMBER): void {
  k.frame(at, [0, turn, 0], 1, () => {
    for (let i = 0; i < 5; i++) k.box('paint', colour, [-w / 2 + (i + 0.5) * (w / 5), 0.13, 0], [w / 5 - 0.03, 0.025, d]);
    for (const z of [-d * 0.42, 0, d * 0.42]) k.box('paint', dim(colourHex(colour), 0.75), [0, 0.07, z], [w, 0.09, 0.09]);
    for (const x of [-w * 0.4, w * 0.4]) k.box('paint', dim(colourHex(colour), 0.85), [x, 0.012, 0], [0.12, 0.025, d]);
  });
}

/** A sandbag: a squashed sack, slightly turned, its seam ridge on top (two boxes: cheap enough to build a wall of). */
function sandbag(k: Kit, at: V3, len: number, turn: number, colour: number): void {
  const tilt = range(k.seeds, -0.06, 0.06);
  k.box('paint', colour, [at[0], at[1] + 0.08, at[2]], [len, 0.15, len * 0.58], [0, turn, tilt]);
  k.box('paint', dim(colour, 0.9), [at[0], at[1] + 0.17, at[2]], [len * 0.84, 0.05, len * 0.44], [0, turn, tilt]);
}

/** A gas bottle: a tall cylinder with a domed shoulder, a collar and a valve. */
function gasBottle(k: Kit, at: V3, r: number, h: number, paint: number, tilt: V3 = [0, 0, 0]): void {
  k.frame(at, tilt, 1, () => {
    post(k, 'paint', paint, [0, h * 0.45, 0], r, h * 0.9, 12);
    post(k, 'paint', paint, [0, h * 0.9 + r * 0.3, 0], r, r * 0.6, 12, 0.45);
    post(k, 'metal', C.steel, [0, h + 0.05, 0], r * 0.35, 0.12, 8);
    post(k, 'paint', dim(paint, 0.6), [0, h * 0.06, 0], r * 1.02, 0.08, 12);
    k.put('glow', LX.reflect, cylGeo(12), [0, h * 0.62, 0], [r * 2.05 * SQ, 0.05, r * 2.05]);
  });
}

// --- Wrecks and small: 7, 11 and 13 -------------------------------------------------------------------------------

/** A phone kiosk `h` tall, built standing (its door toward +z), knocked over by the caller's frame. */
function phoneKiosk(k: Kit, h: number, paint: number): void {
  const w = 0.82;
  k.box('paint', dim(paint, 0.8), [0, 0.05, 0], [w + 0.06, 0.1, w + 0.06]);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.box('paint', paint, [sx * (w / 2 - 0.04), h / 2, sz * (w / 2 - 0.04)], [0.08, h, 0.08]);
  k.box('paint', paint, [0, h - 0.12, 0], [w, 0.24, w]);
  k.box('paint', dim(paint, 0.85), [0, h + 0.02, 0], [w * 0.8, 0.08, w * 0.8]);
  for (const [x, z, rx] of [[0, w / 2 - 0.02, 0], [0, -w / 2 + 0.02, 0], [w / 2 - 0.02, 0, 1], [-w / 2 + 0.02, 0, 1]] as const) {
    k.box('metal', C.glass, [x, h * 0.5, z], rx ? [0.02, h * 0.66, w - 0.12] : [w - 0.12, h * 0.66, 0.02]);
    for (let i = 1; i < 4; i++) k.box('paint', paint, [x, 0.15 + i * (h * 0.7) / 4, z], rx ? [0.035, 0.04, w - 0.1] : [w - 0.1, 0.04, 0.035]);
  }
  // Its lit sign under the roof on every face, failing; the handset inside on its cable.
  for (const [x, z, rx] of [[0, w / 2 + 0.01, 0], [0, -w / 2 - 0.01, 0], [w / 2 + 0.01, 0, 1], [-w / 2 - 0.01, 0, 1]] as const) {
    lamp(k, L.screen, [x, h - 0.12, z], rx ? [0.01, 0.12, w * 0.7] : [w * 0.7, 0.12, 0.01], k.failing());
  }
  k.box('paint', C.dark, [0, h * 0.55, -w / 2 + 0.12], [0.3, 0.4, 0.14]);
  k.cable([0.1, h * 0.5, -w / 2 + 0.2], [0.05, h * 0.25, -0.05], 0.1, 0.012);
}

/** A concrete drainage pipe lying across the lane at `at`, `len` long, radius `r`, its bore dark. */
function concretePipe(k: Kit, at: V3, r: number, len: number, turn = 0, roll = 0): void {
  k.frame([at[0], at[1] + r, at[2]], [roll, turn, 0], 1, () => {
    const t = k.trim;
    k.trim = 2;
    k.cyl('paint', C.concrete, [0, 0, 0], r, len, 'x', 16);
    k.trim = t;
    k.cyl('paint', dim(C.concrete, 0.8), [len / 2 - 0.08, 0, 0], r * 1.08, 0.18, 'x', 16);
    for (const x of [-len / 2 - 0.005, len / 2 + 0.005]) k.cyl('paint', 0x070708, [x, 0, 0], r * 0.8, 0.01, 'x', 16);
    k.box('glow', LX.reflectRed, [0, r * 0.2, r + 0.005], [len * 0.6, 0.08, 0.01]);
    k.tag([0, 0, r + 0.01], len * 0.6, r * 1.1, 'z', Math.floor(range(k.seeds, 0, 8)));
  });
}

/** A portable toilet `h` tall, standing (its door toward +z). */
function portaloo(k: Kit, h: number, paint: number): void {
  const w = 0.95;
  k.box('paint', C.graphite, [0, 0.06, 0], [w + 0.08, 0.12, w + 0.08]);
  k.box('paint', paint, [0, h / 2, 0], [w, h - 0.1, w]);
  for (const x of [-w / 2, w / 2]) for (let i = 0; i < 4; i++) k.box('paint', dim(paint, 0.82), [x, 0.3 + i * (h - 0.5) / 3, 0], [0.03, 0.05, w * 0.9]);
  k.side('paint', PLASTIC_WHITE, [[-w / 2 - 0.05, h - 0.05], [-w / 2 - 0.05, h + 0.05], [0, h + 0.18], [w / 2 + 0.05, h + 0.05], [w / 2 + 0.05, h - 0.05]], w + 0.06);
  // The door, its latch showing VACANT in green (or failing), a vent pipe at the back.
  k.box('paint', dim(paint, 0.9), [0, h * 0.48, w / 2 + 0.02], [w * 0.75, h * 0.84, 0.03]);
  lamp(k, L.green, [w * 0.25, h * 0.55, w / 2 + 0.04], [0.12, 0.05, 0.01], k.roll(0.4) ? k.failing() : 0);
  post(k, 'metal', C.dark, [w * 0.3, h + 0.2, -w * 0.3], 0.05, 0.45, 8);
  k.box('glow', LX.reflect, [0, h * 0.18, w / 2 + 0.04], [w * 0.7, 0.05, 0.01]);
}

/** A crate stack on a pallet, a tarp over the top layer, ratchet straps round it. */
function crateStack(k: Kit, len: number, w: number, h: number, paint: number, burning: boolean): void {
  pallet(k, [0, 0, 0], w, len);
  const ch = (h - 0.16) / 2;
  for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) {
    const z = (i - 0.5) * len * 0.5;
    const c = j === 0 ? dim(TIMBER, range(k.seeds, 0.8, 1.05)) : paint;
    k.box('paint', c, [range(k.seeds, -0.04, 0.04), 0.16 + ch * (j + 0.5), z + range(k.seeds, -0.04, 0.04)], [w * 0.92, ch - 0.02, len * 0.48 - 0.02], [0, range(k.seeds, -0.05, 0.05), 0]);
    if (j === 0) for (const y of [0.25, 0.75]) k.box('paint', dim(TIMBER, 0.6), [w * 0.465, 0.16 + ch * y, z], [0.02, 0.05, len * 0.46]);
  }
  for (const z of [-len * 0.25, len * 0.25]) k.box('paint', 0xa8601a, [0, 0.16 + ch, z], [w * 0.95, ch * 2 + 0.02, 0.05]);
  k.box('glow', LX.reflect, [0, 0.4, len / 2 + 0.01], [w * 0.8, 0.06, 0.01]);
  k.lamp([w * 0.3, h + 0.1, len * 0.3], 1, 0.14);
  if (burning) fire(k, [0, h, 0], 0.55);
}

// --- Cars and vans -------------------------------------------------------------------------------------------------

/** An auto-rickshaw `len` long, `w` wide, `h` tall, its nose toward -z: one wheel at the front, two at the back, a canopy. */
function tukTuk(k: Kit, len: number, w: number, h: number, paint: number, second: number, lit: boolean): void {
  const hl = len / 2;
  const hw = w / 2;
  const r = 0.26;
  // The tub and the nose cowl over the front wheel, in the body colour; the lower half the second colour.
  k.roundSide('paint', paint, [[-hl, 0.32], [-hl + 0.15, 0.62], [hl * 0.2, 0.66], [hl, 0.6], [hl, 0.3], [-hl * 0.2, 0.26]], w * 0.98, 0.08);
  k.roundSide('paint', second, [[-hl - 0.05, 0.55], [-hl + 0.1, h * 0.62], [-hl * 0.45, h * 0.7], [-hl * 0.45, 0.6]], w * 0.42, 0.06);
  // The canopy: posts up from the tub, a curved roof, open sides; the windscreen.
  for (const sx of [-1, 1]) for (const z of [-hl * 0.42, hl * 0.95]) k.box('metal', C.dark, [sx * (hw - 0.05), (0.62 + h * 0.92) / 2, z], [0.04, h * 0.92 - 0.62, 0.04]);
  k.section('paint', second, [[-hw - 0.04, h * 0.9], [-hw * 0.6, h * 0.99], [0, h * 1.02], [hw * 0.6, h * 0.99], [hw + 0.04, h * 0.9], [hw + 0.04, h * 0.86], [-hw - 0.04, h * 0.86]], -hl * 0.5, hl * 1.02);
  k.beam('metal', C.glass, [0, 0.72, -hl * 0.45], [0, h * 0.88, -hl * 0.42], w * 0.9, 0.02);
  k.box('glow', LX.reflect, [0, h * 0.86, hl * 1.03], [w * 0.9, 0.05, 0.01]);
  // A bench seat, the driver's handlebar.
  k.box('paint', C.graphite, [0, 0.72, hl * 0.4], [w * 0.85, 0.12, 0.5]);
  k.box('metal', C.steel, [0, h * 0.62, -hl * 0.35], [0.45, 0.03, 0.03]);
  // Wheels: one under the nose, two at the back.
  k.cyl('paint', C.rubber, [0, r * SQ, -hl * 0.78], r, 0.14, 'x', 12);
  for (const sx of [-1, 1]) {
    k.cyl('paint', C.rubber, [sx * (hw - 0.06), r * SQ, hl * 0.6], r, 0.16, 'x', 12);
    k.cyl('metal', C.steel, [sx * (hw + 0.02), r * SQ, hl * 0.6], r * 0.5, 0.02, 'x', 8);
  }
  underShadow(k, 0, 0, w * 0.9, len * 0.9);
  // Its headlamp, tail lamps and a string of fairy lights round the canopy's edge.
  lamp(k, lit ? L.white : dim(0x2a2a2a, 1), [0, h * 0.55, -hl - 0.06], [0.16, 0.12, 0.02], lit ? 0 : 0);
  for (const sx of [-1, 1]) lamp(k, L.red, [sx * hw * 0.8, 0.5, hl + 0.01], [0.1, 0.08, 0.02], lit ? 0 : k.failing());
  for (let i = 0; i < 6; i++) k.box('glow', LX.festoon, [-hw + (i + 0.5) * (w / 6), h * 0.85, -hl * 0.5], [0.06, 0.06, 0.06], [0, 0, 0], k.roll(0.3) ? k.failing() : 0);
}

/** A van's spec, as the catalogue's vans are built (`carSpec`), its paint and finish from its dice unless given. */
function vanSpec(box: Box, rng: Rng, over: Partial<CarSpec> = {}): CarSpec {
  const base: CarSpec = {
    body: 'van', len: box.L * 2 * 0.97, width: box.W * 2 * 0.92, height: box.H * 0.95, wheel: 0.4, lights: 'failing',
    damage: { dents: range(rng, 0, 1) < 0.6 }, hazards: range(rng, 0, 1) < 0.4, ...paintOf(rng),
  };
  return { ...base, ...over };
}

/** A van posed and turned as the catalogue's are, its extras built in its own frame (front toward -z). */
function vanWith(k: Kit, s: CarSpec, pose: Pose, skew: number, box: Box, extras: () => void): number {
  let top = 0;
  const f = turned(k, s.len, s.width, skew, box, () => {
    top = posed(k, s, pose);
    k.frame([0, 0, 0], [0, pose === 'backward' ? Math.PI : 0, 0], 1, extras);
  });
  return top * f;
}

// --- Large: 37 to 61 ---------------------------------------------------------------------------------------------

/** A cement mixer: cab, chassis, the tilted drum on its cradle (turning slowly), the chute at the back, a ladder. */
function cementMixer(k: Kit, box: Box, paint: number, drumPaint: number, burnt: boolean): number {
  const len = box.L * 2 * 0.92;
  const w = box.W * 2 * 0.95;
  const H = box.H;
  const hl = len / 2;
  const hw = w / 2;
  k.trim = 0.5;
  truckCab(k, -hl, 1.9, w, Math.min(H, 1.8), burnt ? 0x2a2420 : paint, { lights: burnt ? 'dead' : 'failing', hazards: !burnt && k.roll(0.5) });
  const z0 = -hl + 2.0;
  k.box('paint', C.graphite, [0, 0.42, (z0 + hl) / 2], [w * 0.7, 0.22, hl - z0]);
  const dr = Math.min(hw * 0.72, (H - 0.8) / 2);
  const dz = (z0 + hl) / 2 + 0.2;
  // (level: idle motion turns a part about a level axis only, motion.ts, so the drum lies along the one it turns about;
  // Ed, 2026-12-20: "the drum axis must line up with the axis it turns about")
  const tilt = 0;
  const drumLen = (hl - z0) * 0.74;
  const body = burnt ? 0x2a2420 : drumPaint;
  k.box('metal', C.gunmetal, [0, 0.65, dz - drumLen * 0.4], [w * 0.5, 0.5, 0.25]);
  k.box('metal', C.gunmetal, [0, 0.8, dz + drumLen * 0.42], [w * 0.5, 0.8, 0.25]);
  const turning = () => {
    k.put('paint', body, cylGeo(14, 0.45, 1), [0, 0, 0], [dr * 2, drumLen, dr * 2], [Math.PI / 2, 0, 0]);
    for (let i = 0; i < 4; i++) k.put('paint', dim(body, 0.65), cylGeo(14), [0, 0, -drumLen * 0.3 + i * drumLen * 0.2], [dr * 2 * (1 - i * 0.05) + 0.04, 0.1, dr * 2 * (1 - i * 0.05) + 0.04], [Math.PI / 2, 0, 0]);
    // A stripe spiralling round it (so its turning shows), in a second colour.
    for (let i = 0; i < 6; i++) {
      const a = i * 1.05;
      k.box('paint', burnt ? 0x1a1614 : PLASTIC_WHITE, [Math.cos(a) * dr * 0.98, Math.sin(a) * dr * 0.98, -drumLen * 0.4 + i * drumLen * 0.14], [0.1, 0.1, drumLen * 0.2], [0, 0, a]);
    }
  };
  k.frame([0, 0.65 + dr, dz], [tilt, 0, 0], 1, () => {
    if (burnt) turning();
    else k.moving('wheel', [0, 0, 0], [0, 0, 1], turning);
  });
  // The chute and the hopper at the back, a ladder up to it.
  k.box('metal', C.steel, [0, 0.65 + dr * 2 - 0.1, hl - 0.15], [0.5, 0.4, 0.4], [0.3, 0, 0]);
  k.beam('metal', C.steel, [0, 0.9, hl], [0.4, 0.5, hl + 0.6], 0.25, 0.08);
  for (let i = 0; i < 5; i++) k.box('metal', C.steel, [hw * 0.7, 0.4 + i * 0.3, hl - 0.05], [0.3, 0.03, 0.03]);
  axles(k, hw, [-hl + 0.9, hl - 1.9, hl - 1.0], 0.42);
  rearEnd(k, hl, hw, 0.85);
  for (const sx of [-1, 1]) k.box('glow', LX.reflect, [sx * (hw * 0.7 + 0.02), 0.5, (z0 + hl) / 2], [0.01, 0.05, (hl - z0) * 0.9]);
  if (burnt) {
    fire(k, [0, 1.3, -hl + 1.0], 0.8);
    fire(k, [0.2, 0.65 + dr * 2, dz], 0.7);
  }
  k.trim = 1;
  return 0.65 + dr * 2 + 0.1;
}

/** What a long lorry carries on its bed (Ed, 2026-12-20: "make the logs something more colourful; show three versions"). */
export type Load = 'birch' | 'pipes' | 'girders';
const LOAD_PAINTS = { birch: 0xd8d4c8, pipes: [0xff8f1f, 0x3a9ad8, 0x1e9a3a, 0xffd21a, 0xe0368a], girders: 0xc8161c };

/** A long lorry: cab, a long bed with stakes, its load chained down (birch logs, plastic pipes or red girders), a red flag on the longest. */
function logTruck(k: Kit, box: Box, paint: number, spilled: boolean, load: Load): number {
  const len = box.L * 2 * 0.95;
  const w = box.W * 2 * 0.95;
  const hl = len / 2;
  const hw = w / 2;
  k.trim = 0.5;
  truckCab(k, -hl, 2.0, w, Math.min(box.H, 1.95), paint, { lights: 'failing', hazards: k.roll(0.5) });
  const z0 = -hl + 2.1;
  k.box('metal', C.gunmetal, [0, 0.6, (z0 + hl) / 2], [w * 0.9, 0.12, hl - z0]);
  for (let i = 0; i < 5; i++) for (const sx of [-1, 1]) k.box('metal', C.dark, [sx * (hw - 0.06), 0.6 + box.H * 0.33, z0 + 0.3 + i * (hl - z0 - 0.6) / 4], [0.1, box.H * 0.62, 0.1], [0, 0, sx * 0.06]);
  const longest = hl - z0 + 1.0;
  let top = 0;
  const flag = (x: number, y: number, z: number) => k.box('glow', LX.reflectRed, [x, y, z], [0.3, 0.25, 0.01]);
  if (load === 'birch') {
    // Birch logs: white bark with dark marks, pale cut ends.
    const rows = [[-0.6, -0.2, 0.2, 0.6], [-0.4, 0, 0.4], [-0.2, 0.2]];
    rows.forEach((row, j) => row.forEach((x, i) => {
      const r = range(k.seeds, 0.18, 0.24);
      const y = 0.72 + r + j * 0.38;
      const z = (z0 + hl) / 2 + 0.5 + range(k.seeds, -0.3, 0.3) + (spilled && j === 2 ? 0.8 : 0);
      const l = longest * range(k.seeds, 0.85, 1.05);
      k.cyl('paint', dim(LOAD_PAINTS.birch, range(k.seeds, 0.92, 1.05)), [x * w * 0.8, y, z], r, l, 'z', 9);
      k.cyl('paint', 0xc8a878, [x * w * 0.8, y, z + l * 0.5], r * 0.9, 0.02, 'z', 9);
      for (let m = 0; m < 5; m++) {
        const a = range(k.seeds, 0, Math.PI * 2);
        k.box('paint', 0x1a1816, [x * w * 0.8 + Math.cos(a) * r, y + Math.sin(a) * r, z + range(k.seeds, -l * 0.45, l * 0.45)], [0.05, 0.05, range(k.seeds, 0.12, 0.3)], [0, 0, a]);
      }
      top = Math.max(top, y + r);
      if (j === 2 && i === 0) flag(x * w * 0.8, y, z + l * 0.55);
    }));
  } else if (load === 'pipes') {
    // Plastic pipes in bright colours, their bores dark at the ends, a bundle of them.
    const rows = [[-0.66, -0.33, 0, 0.33, 0.66], [-0.5, -0.17, 0.17, 0.5], [-0.33, 0, 0.33]];
    rows.forEach((row, j) => row.forEach((x, i) => {
      const r = 0.15;
      const y = 0.72 + r + j * 0.27;
      const z = (z0 + hl) / 2 + 0.5 + range(k.seeds, -0.25, 0.25) + (spilled && j === 2 ? 0.8 : 0);
      const l = longest * range(k.seeds, 0.9, 1.05);
      const c = LOAD_PAINTS.pipes[(i + j * 2) % LOAD_PAINTS.pipes.length];
      k.cyl('paint', c, [x * w * 0.8, y, z], r, l, 'z', 10);
      for (const e of [-1, 1]) k.cyl('paint', 0x111114, [x * w * 0.8, y, z + e * (l * 0.5 + 0.005)], r * 0.72, 0.01, 'z', 10);
      top = Math.max(top, y + r);
      if (j === 2 && i === 0) flag(x * w * 0.8, y, z + l * 0.55);
    }));
  } else {
    // Red steel girders: I-beams, a web between two flanges, in two layers on timber bearers.
    for (const z of [z0 + 0.6, (z0 + hl) / 2, hl - 0.6]) k.box('paint', TIMBER, [0, 0.72, z], [w * 0.9, 0.1, 0.18]);
    const rows = [[-0.6, 0, 0.6], [-0.3, 0.3]];
    rows.forEach((row, j) => row.forEach((x, i) => {
      const h = 0.36;
      const y = 0.77 + h / 2 + j * (h + 0.1);
      const z = (z0 + hl) / 2 + 0.5 + range(k.seeds, -0.25, 0.25) + (spilled && j === 1 ? 0.8 : 0);
      const l = longest * range(k.seeds, 0.92, 1.04);
      const c = dim(LOAD_PAINTS.girders, range(k.seeds, 0.85, 1));
      k.box('paint', c, [x * w * 0.8, y, z], [0.06, h - 0.08, l]);
      for (const e of [-1, 1]) k.box('paint', c, [x * w * 0.8, y + e * (h / 2 - 0.03), z], [0.3, 0.06, l]);
      if (j === 1) for (const zz of [z0 + 0.8, hl - 0.8]) k.box('paint', TIMBER, [x * w * 0.8, y - h / 2 - 0.05, zz], [0.4, 0.1, 0.18]);
      top = Math.max(top, y + h / 2);
      if (j === 1 && i === 0) flag(x * w * 0.8, y, z + l * 0.51);
    }));
  }
  for (const z of [z0 + 0.8, hl - 0.8]) k.cable([-hw, 0.7, z], [hw, 0.7, z], -1.0, 0.025, C.steel);
  if (spilled) {
    const c = load === 'birch' ? LOAD_PAINTS.birch : load === 'pipes' ? LOAD_PAINTS.pipes[0] : LOAD_PAINTS.girders;
    for (let i = 0; i < 3; i++) k.cyl('paint', c, [range(k.seeds, -1.2, 1.2), 0.2, hl + 0.8 + i * 0.5], load === 'pipes' ? 0.15 : 0.2, 3.2, 'x', 8);
  }
  axles(k, hw, [-hl + 0.9, hl - 2.6, hl - 1.8, hl - 1.0], 0.42);
  rearEnd(k, hl, hw, 0.65);
  k.trim = 1;
  return top;
}

/** A mobile crane truck: a long carrier on many axles, the cab, the crane's own cab and its boom laid forward over it. */
function craneTruck(k: Kit, box: Box, paint: number): number {
  const len = box.L * 2 * 0.95;
  const w = box.W * 2 * 0.95;
  const hl = len / 2;
  const hw = w / 2;
  k.trim = 0.5;
  // Bright gloss, as the bright vehicles' (question 605; Ed, 2026-12-20: "brighter colours"): its paint a gloss, a
  // white crane house, black and white chevrons on its boom's tip.
  const idx = BRIGHT_PAINTS.indexOf(paint);
  if (idx >= 0) k.liveryFrame(paint, packLivery('gloss', 0, 1, idx), hw, 2.3);
  truckCab(k, -hl, 1.6, w, 1.5, paint, { lights: 'failing', hazards: true });
  k.box('paint', paint, [0, 0.85, 0.8], [w, 0.7, len - 1.8]);
  k.box('paint', dim(paint, 0.75), [0, 0.5, 0.8], [w * 0.92, 0.15, len - 1.9]);
  chevrons(k, -hw + 0.1, hw - 0.1, 0.85, hl + 0.03, 0.5, 8);
  // Outriggers, stowed; the turntable, the crane cab beside the boom, the boom over the cab to the front, its hook.
  for (const z of [-hl + 2.0, hl - 0.8]) for (const sx of [-1, 1]) k.box('metal', C.steel, [sx * (hw + 0.05), 0.7, z], [0.12, 0.3, 0.5]);
  k.cyl('metal', C.gunmetal, [0, 1.3, hl * 0.45], 0.9, 0.2, 'y', 14);
  k.box('paint', paint, [-hw * 0.55, 1.85, hl * 0.45], [0.8, 0.9, 1.3]);
  k.box('metal', C.glass, [-hw * 0.55, 1.95, hl * 0.45 - 0.66], [0.7, 0.5, 0.02]);
  const boomY = 1.85;
  const boomTipY = boomY;
  k.box('paint', PLASTIC_WHITE, [0.2, 1.7, hl * 0.45 + 1.0], [1.4, 0.9, 1.0]);
  for (let i = 0; i < 4; i++) k.box('paint', i % 2 ? 0x111114 : PLASTIC_WHITE, [0.35, boomTipY, -hl - 0.65 + i * 0.14], [0.72, 0.32, 0.14]);
  k.side('paint', paint, [[hl * 0.6, boomY - 0.3], [hl * 0.6, boomY + 0.4], [-hl - 0.8, boomY + 0.15], [-hl - 0.8, boomY - 0.15]], 0.7, 0.35);
  for (let i = 0; i < 4; i++) k.box('paint', dim(paint, 0.7), [0.35, boomY + 0.05, hl * 0.4 - i * (hl * 0.45)], [0.72, 0.5 - i * 0.06, 0.06]);
  k.box('glow', LX.reflect, [0.71, boomY, -hl * 0.2], [0.01, 0.06, len * 0.7]);
  k.cable([0.35, boomY + 0.1, -hl - 0.8], [0.35, 0.9, -hl - 0.9], 0.02, 0.02, C.steel);
  k.box('paint', CONE_ORANGE, [0.35, 0.8, -hl - 0.9], [0.3, 0.3, 0.2]);
  beacons(k, [0, 1.62, -hl + 1.0], w * 0.6, 0.16);
  axles(k, hw, [-hl + 0.9, -hl + 2.4, hl - 2.6, hl - 1.6, hl - 0.6], 0.46);
  rearEnd(k, hl, hw, 0.85);
  k.livery = null;
  k.trim = 1;
  return boomY + 0.45;
}

// --- Heavy tanks (67 to 97, and the colossi) -----------------------------------------------------------------------

/** A heavy tank's spec as the catalogue's one-lane heavy tank is laid out (`laneTank`), its faction from the dice. */
function heavySpec(k: Kit, rng: Rng, box: Box, state: TankState): TankSpec {
  const faction = pick(rng, FACTION_IDS) as Faction;
  const dye = Math.floor(range(rng, 0, 1e9));
  const s: TankSpec = {
    style: 'heavy', state, len: box.L * 2 * 0.72, width: box.W * 2 * 0.92, height: box.H * 0.8, paint: pick(rng, TANK_PAINTS),
    turret: range(k.seeds, -0.4, 0.4), elevation: range(k.seeds, 0, 0.12), gunScale: 1, faction, dye,
  };
  const look = state === 'sound' || state === 'burning' ? FACTIONS[faction] : null;
  if (look) s.paint = look.paints[dye % look.paints.length];
  return s;
}

/** A heavy tank, facing away or toward you, with its own kit built on its hull (`extras`, in the hull's frame: nose -z). */
function heavyTankWith(k: Kit, box: Box, b: number, rng: Rng, extras: (s: TankSpec, hull: { hl: number; hw: number; top: number; track: number }) => number): number {
  const state: TankState = b === 2 ? 'burning' : 'sound';
  const s = heavySpec(k, rng, box, state);
  let top = 0;
  k.frame([0, 0, 0], [0, b === 1 ? Math.PI : 0, 0], 1, () => {
    top = tankBody(k, s);
    const t = k.tint;
    const trim = k.trim;
    k.tint = 0.6;
    k.trim = 0.5;
    top = Math.max(top, extras(s, { hl: s.len / 2, hw: s.width / 2, top: s.height * 0.48, track: s.height * 0.3 }));
    k.tint = t;
    k.trim = trim;
  });
  return top;
}

// --- Crawlers (the colossi) ----------------------------------------------------------------------------------------

/** The crawlers' base (as hugeVehicles.ts `crawlerBase`): tracks open to see, a carbody, jacking columns, a deck. */
function crawlerBase(k: Kit, hl: number, hw: number, h: number, paint: number): void {
  const th = Math.min(1.3, h * 0.8);
  for (const s of [-1, 1]) track(k, s * (hw - 0.35), -hl * 0.95, hl * 0.95, th, 0.7, 7);
  underShadow(k, 0, 0, hw * 2 - 1.4, hl * 1.8);
  const under = Math.min(1.0, h * 0.6);
  k.box('paint', dim(paint, 0.6), [0, (under + h) / 2, 0], [hw * 2 - 1.5, h - under, hl * 1.8]);
  for (const s of [-1, 1]) for (const z of [-hl * 0.6, 0, hl * 0.6]) k.box('paint', dim(paint, 0.75), [s * (hw - 0.35), (th * 1.1 + h) / 2, z], [0.5, h - th * 1.1, 0.7]);
  k.box('paint', paint, [0, h + 0.15, 0], [hw * 2, 0.3, hl * 1.95]);
  for (const s of [-1, 1]) k.box('glow', LX.reflect, [s * (hw * 0.98 + 0.01), h * 0.55, 0], [0.01, 0.08, hl * 1.7]);
}

/** A dish: a shallow bowl of radius `r` facing +y in its own frame, its feed on struts at the focus. */
function dish(k: Kit, r: number, paint: Colour): void {
  const bowl = new THREE.SphereGeometry(0.5, 18, 5, 0, Math.PI * 2, Math.PI * 0.62, Math.PI * 0.38);
  k.put('paint', paint, bowl, [0, r * 1.62, 0], [r * 2.6, r * 2.6, r * 2.6]);
  bowl.dispose();
  k.put('paint', dim(colourHex(paint), 0.7), cylGeo(18), [0, 0.06, 0], [r * 2.02, 0.08, r * 2.02]);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    k.beam('metal', C.steel, [Math.cos(a) * r * 0.9, 0.1, Math.sin(a) * r * 0.9], [0, r * 0.75, 0], 0.06 * r);
  }
  k.box('metal', C.dark, [0, r * 0.8, 0], [0.25 * r, 0.25 * r, 0.25 * r]);
  lamp(k, L.red, [0, r * 0.95, 0], [0.1 * r, 0.1 * r, 0.1 * r], k.failing());
}

/** Red aviation lamps up a tall thing, every `gap`, the top one steady (as hugeVehicles.ts). */
function aviation(k: Kit, x: number, z: number, y0: number, y1: number, gap: number): void {
  for (let y = y1; y > y0 + gap * 0.5; y -= gap) lamp(k, L.red, [x, y, z], [0.18, 0.18, 0.18], y === y1 ? 0 : k.failing());
}

/** A bucket-wheel excavator on a crawler: its wheel on a boom reaching forward and up, turning slowly; a counterweight boom behind. */
function bucketCrawler(k: Kit, box: Box, b: number, rng: Rng): MachineBuilt {
  const { L: hl, W: hw, H } = box;
  const paint = pick(rng, [MACHINE.mineYellow, MACHINE.safety, MACHINE.bone, FADED.offWhite]);
  const base = 1.6;
  k.trim = 0.5;
  k.tint = 0.6;
  crawlerBase(k, hl, hw, base, paint);
  // The superstructure: a turntable, the machine house, the boom's lattice up and forward to the wheel.
  k.cyl('metal', C.gunmetal, [0, base + 0.5, hl * 0.2], hw * 0.9, 0.5, 'y', 16);
  k.box('paint', paint, [0, base + 1.6, hl * 0.35], [hw * 1.8, 2.0, hl * 0.6]);
  k.tint = 0;
  windows(k, -hw * 0.7, hw * 0.7, base + 1.9, hl * 0.65 + 0.01, 4, 0.4);
  k.tint = 0.6;
  const wheelR = Math.min(H * 0.22, 3.2);
  const wy = Math.max(H - wheelR - 0.2, base + 3 + wheelR);
  const wz = -hl * 0.85;
  lattice(k, -0.5, 0.5, wz + wheelR * 0.4, hl * 0.1, base + 2.2, base + 3.0, 1.2, dim(paint, 0.85).getHex(), 0.1);
  k.beam('paint', paint, [0, base + 2.6, hl * 0.1], [0, wy, wz + wheelR * 0.5], 0.9, 0.9);
  k.beam('paint', dim(paint, 0.8), [0, base + 2.0, hl * 0.6], [0, wy + 1.4, hl * 0.2], 0.25);
  k.cable([0, wy + 1.4, hl * 0.2], [0, wy + 0.2, wz + wheelR * 0.4], 0.1, 0.04, C.steel);
  // The wheel: a rim of buckets, turning slowly about its axle (across the road).
  const wheel = () => {
    k.put('paint', dim(paint, 0.7), new THREE.TorusGeometry(1, 0.08, 5, 18), [0, 0, 0], [wheelR * 0.92, wheelR * 0.92, wheelR * 3], [0, Math.PI / 2, 0]);
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      k.frame([0, Math.sin(a) * wheelR, Math.cos(a) * wheelR], [-a, 0, 0], 1, () => {
        k.box('metal', C.gunmetal, [0, 0, 0], [0.9, 0.5, 0.7]);
        k.box('metal', C.steel, [0, 0.3, -0.2], [0.85, 0.08, 0.4]);
      });
      k.beam('paint', dim(paint, 0.85), [0, 0, 0], [0, Math.sin(a) * wheelR * 0.9, Math.cos(a) * wheelR * 0.9], 0.12);
    }
    k.cyl('metal', C.gunmetal, [0, 0, 0], 0.5, 1.2, 'x', 10);
  };
  k.frame([0, wy, wz], [0, 0, 0], 1, () => {
    if (b === 2) wheel();
    else k.moving('wheel', [0, 0, 0], [1, 0, 0], wheel);
  });
  // The counterweight boom behind, low over the deck toward you, its block and a lamp.
  k.beam('paint', paint, [0, base + 2.2, hl * 0.6], [0, base + 2.8, hl * 0.98], 0.6, 0.6);
  k.box('paint', dim(paint, 0.6), [0, base + 2.6, hl * 0.95], [hw * 1.4, 1.2, 0.8]);
  warnPanel(k, -hw * 0.9, hw * 0.9, base * 0.5, hl * 0.95 + 0.04, 0.5);
  beacons(k, [0, base + 3.3, hl * 0.95], hw * 1.2, 0.22);
  flood(k, [hw * 0.6, base + 2.7, hl * 0.62], k.roll(0.4));
  aviation(k, 0.5, wz, wy + wheelR, wy + wheelR + 0.3, 1);
  k.tag([hw + 0.02, base * 0.55, -hl * 0.3], 2.6, 0.9, 'x', Math.floor(range(k.seeds, 0, 8)));
  if (b === 2) fire(k, [0, base + 2.6, hl * 0.35], 1.4);
  k.trim = 1;
  return { top: Math.max(H, wy + wheelR) + 0.4, debris: paint, light: AMBER.clone(), lightPower: 58 };
}

/** A dish crawler: a big tracking dish on a pedestal over the crawler, turning slowly, an equipment house under it. */
function dishCrawler(k: Kit, box: Box, b: number, rng: Rng): MachineBuilt {
  const { L: hl, W: hw, H } = box;
  const paint = pick(rng, [MACHINE.bone, FADED.offWhite, MACHINE.warGrey, FADED.slate]);
  const base = 1.6;
  k.trim = 0.5;
  k.tint = 0.6;
  crawlerBase(k, hl, hw, base, paint);
  k.box('paint', paint, [0, base + 1.1, hl * 0.5], [hw * 1.9, 1.9, hl * 0.9]);
  k.tint = 0;
  windows(k, -hw * 0.75, hw * 0.75, base + 1.3, hl * 0.95 + 0.01, 4, 0.45);
  k.tint = 0.6;
  // The pedestal, and the dish on its yoke, tipped back toward the sky, going round now and then.
  const z = -hl * 0.3;
  const ped = Math.max(3, H * 0.45);
  post(k, 'paint', dim(paint, 0.85), [0, base + ped / 2, z], 0.9, ped, 12, 0.7);
  const r = Math.min(H * 0.32, 4.5);
  const head = () => {
    k.box('metal', C.gunmetal, [0, 0.4, 0], [1.6, 0.8, 1.2]);
    for (const sx of [-1, 1]) k.box('paint', paint, [sx * 0.7, 1.1, 0], [0.25, 1.6, 0.6]);
    k.frame([0, 1.4, 0], [0.75 + (b === 1 ? 0.35 : 0), 0, 0], 1, () => dish(k, r, pick(k.seeds, [FADED.offWhite, MACHINE.bone, 0xa8aab0])));
  };
  k.frame([0, base + ped, z], [0, (b + 1) * 0.7, 0], 1, () => {
    if (b === 2) head();
    else k.moving('spin', [0, 0, 0], null, head);
  });
  aviation(k, hw * 0.8, hl * 0.5, base + 2, base + 2.3, 1);
  warnPanel(k, -hw * 0.9, hw * 0.9, base * 0.5, hl * 0.95 + 0.04, 0.5);
  beacons(k, [0, base + 2.3, hl * 0.9], hw * 1.4, 0.24);
  flood(k, [hw * 0.6, base + 2.4, hl * 0.6], k.roll(0.4));
  k.tag([hw + 0.02, base * 0.55, 0.3], 2.6, 0.9, 'x', Math.floor(range(k.seeds, 0, 8)));
  if (b === 2) fire(k, [0, base + 2.0, hl * 0.5], 1.2);
  k.trim = 1;
  return { top: base + ped + 1.4 + r * 1.6, debris: paint, lightPower: 54 };
}

/** A reactor crawler: a cooling tower on the crawler, its core glowing through vents at its foot, steam lit from below. */
function reactorCrawler(k: Kit, box: Box, b: number, rng: Rng): MachineBuilt {
  const { L: hl, W: hw, H } = box;
  const paint = pick(rng, [MACHINE.warGrey, FADED.slate, MACHINE.bone, MACHINE.navy]);
  const base = 1.6;
  k.trim = 0.5;
  k.tint = 0.6;
  crawlerBase(k, hl, hw, base, paint);
  // The tower: a hyperbolic shell, wide at the foot, waisted, flaring at the lip.
  const th = Math.max(4, H - base - 0.4);
  const r0 = hw * 0.95;
  // (within its lane below a rider's head, flaring out over the lanes beside it high up, as the walkers' shoulders do)
  const prof: [number, number][] = [[0, 1.0], [0.2, 0.92], [0.45, 0.8], [0.65, 0.86], [0.85, 1.2], [1, 1.55]];
  const pts = prof.map(([t, f]) => new THREE.Vector2(r0 * f, t));
  const shell = new THREE.LatheGeometry(pts, 16);
  k.put('paint', 0xa8a6a0, shell, [0, base + 0.3, -hl * 0.25], [SQ, th, 1]);
  shell.dispose();
  k.tint = 0;
  // The glowing core through the vents at its foot, and the plasma's light up inside the lip.
  const core = b === 2 ? FIRELIGHT : PLASMA.clone().multiplyScalar(1.6);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    k.box('glow', core, [Math.cos(a) * r0 * 0.99 * SQ, base + 0.7, -hl * 0.25 + Math.sin(a) * r0 * 0.99], [0.35, 0.5, 0.35], [0, -a, 0], i % 3 === 0 ? k.failing() : 0);
  }
  k.put('glow', core, cylGeo(16), [0, base + 0.3 + th - 0.1, -hl * 0.25], [r0 * 1.4 * 2 * SQ, 0.05, r0 * 1.4 * 2]);
  for (const [t, f] of prof.slice(1, 5)) k.put('paint', dim(C.concrete, 0.7), cylGeo(16), [0, base + 0.3 + th * t, -hl * 0.25], [r0 * 2 * f * SQ + 0.05, 0.12, r0 * 2 * f + 0.05]);
  k.box('glow', LX.reflectRed, [0, base + 0.3 + th * 0.85, -hl * 0.25 + r0 * 0.75], [1.2, 0.18, 0.01]);
  k.tint = 0.6;
  // The control house behind it toward you, pipes across to the tower, hazard trefoil board.
  k.box('paint', paint, [0, base + 1.1, hl * 0.6], [hw * 1.9, 1.9, hl * 0.7]);
  k.tint = 0;
  windows(k, -hw * 0.75, hw * 0.75, base + 1.3, hl * 0.95 + 0.01, 4, 0.45);
  for (const x of [-0.5, 0.5]) k.beam('metal', C.steel, [x, base + 1.6, hl * 0.25], [x, base + 1.0, -hl * 0.05], 0.25);
  k.box('paint', 0xf0c018, [0, base + 2.5, hl * 0.95 + 0.02], [0.9, 0.9, 0.04]);
  for (let i = 0; i < 3; i++) k.box('paint', 0x161616, [Math.cos(i * 2.1 + 1.57) * 0.2, base + 2.5 + Math.sin(i * 2.1 + 1.57) * 0.2, hl * 0.95 + 0.05], [0.22, 0.14, 0.02], [0, 0, i * 2.1]);
  warnPanel(k, -hw * 0.9, hw * 0.9, base * 0.5, hl * 0.95 + 0.04, 0.5);
  beacons(k, [0, base + 2.2, hl * 0.6], hw * 1.4, 0.24);
  aviation(k, r0 * 0.6, -hl * 0.25, base + th * 0.5, base + th + 0.3, 2.5);
  k.tag([hw + 0.02, base * 0.55, 0.3], 2.6, 0.9, 'x', Math.floor(range(k.seeds, 0, 8)));
  if (b === 2) fire(k, [0, base + 0.5, -hl * 0.25], 1.6);
  k.trim = 1;
  return { top: base + 0.3 + th + 0.2, debris: C.concrete, light: b === 2 ? FIRELIGHT.clone() : PLASMA.clone(), lightPower: 60 };
}

// --- Mechs over two lanes: kits on the walkers ---------------------------------------------------------------------

// (the sensor dish went: Ed, 2026-12-20, "no sensor dish")
export type MechKit = 'shield' | 'reactor' | 'banner';
const MECH_KIT_NAMES: Record<MechKit, string> = {
  shield: 'walker with flank shields', reactor: 'walker with a reactor pack', banner: 'walker with war banners',
};

/**
 * A walker over two lanes (walkers.ts `walkerMech`, as the catalogue's war-mech-striding stands) carrying one more kit on
 * its torso, built in the torso's own frame and turning with it (the same motion and phase: `outer(f, 'mechTorso')`,
 * offset 0, as walkers.ts builds the torso), so it never comes loose as the torso turns to the riders.
 */
function kitWalker(k: Kit, rng: Rng, b: number, kit: MechKit): MachineBuilt {
  const faction = pick(rng, FACTION_IDS) as Faction;
  const toward = range(rng, 0, 1) < 0.5;
  const design = pick(rng, ['brawler', 'lancer'] as WalkerDesign[]);
  const H = WALKER_HEIGHT[2];
  const built = walkerMech(k, rng, { lanes: 2, design, col: COLUMN, H, b, toward, faction });
  // The walker's torso as walkers.ts lays it out on two lanes.
  const s = H / 10;
  const center = COLUMN / 2;
  const halfW = COLUMN / 2 + Math.max((1.1 - 0.12) * 0.5, 0.9 * s);
  const tw = 2 * halfW;
  const th = 0.24 * H;
  const td = 0.25 * H;
  const waistY = 0.44 * H + 0.5 * s;
  const pose = b === 1 ? 0.3 : 0;
  const look = FACTIONS[faction];
  const paint = dim(look.paints.length ? look.paints[0] : MACHINE.warGrey, 0.9);
  const f: Frame = { k, s, paint: paint.getHex(), b, live: true, moves: true, hurt: false, pose, tint: look.tint, toward };
  let top = built.top;
  k.tint = look.tint;
  k.trim = look.trim;
  k.frame([center, 0, 0], [0, toward ? Math.PI : 0, 0], 1, () => {
    const waist: V3 = [0, waistY, 0];
    k.moving(outer(f, 'mechTorso'), waist, null, () => k.frame(waist, [0, pose, 0], 1, () => {
      const back = td / 2;
      const roof = th * 1.16;
      if (kit === 'shield') {
        // A tall slab shield hung on each shoulder's outer face, banded, its edges lit, the faction's light at its brow.
        for (const side of [-1, 1]) {
          const x = side * (halfW + 1.75 * s);
          k.box('paint', paint, [x, th * 0.25, -0.6 * s], [0.3 * s, 3.6 * s, 3.0 * s], [0, 0, side * 0.08]);
          k.box('paint', dim(paint.getHex(), 0.75), [x + side * 0.16 * s, th * 0.25, -0.6 * s], [0.06 * s, 3.2 * s, 2.6 * s], [0, 0, side * 0.08]);
          k.tint = 0;
          k.box('glow', LX.reflect, [x + side * 0.18 * s, th * 0.25 - 1.2 * s, -0.6 * s], [0.02, 0.12 * s, 2.6 * s], [0, 0, side * 0.08]);
          lamp(k, look.light, [x + side * 0.18 * s, th * 0.25 + 1.4 * s, -0.6 * s], [0.02, 0.2 * s, 1.6 * s]);
          chevrons(k, -0.6 * s - 1.2 * s, -0.6 * s + 1.2 * s, th * 0.25 - 0.4 * s, 0, 0.3 * s, 4);
          k.tint = look.tint;
        }
      } else if (kit === 'reactor') {
        // A reactor pack across the back: its core glowing through a window, cooling fins, two exhaust stacks.
        k.box('paint', paint, [0, th * 0.75, back + 0.8 * s], [tw * 0.6, th * 0.9, 1.6 * s]);
        k.tint = 0;
        k.put('glow', PLASMA.clone().multiplyScalar(1.4), cylGeo(12), [0, th * 0.75, back + 1.62 * s], [1.2 * s, 0.04, 1.2 * s], [Math.PI / 2, 0, 0], b === 2 ? k.failing() : 0);
        k.tint = look.tint;
        for (let i = 0; i < 5; i++) k.box('metal', C.gunmetal, [-tw * 0.26 + i * tw * 0.13, th * 0.75, back + 1.65 * s], [0.06 * s, th * 0.8, 0.3 * s]);
        for (const sx of [-1, 1]) {
          post(k, 'paint', C.graphite, [sx * tw * 0.22, roof + 1.0 * s, back + 0.9 * s], 0.3 * s, 2.4 * s, 10);
          post(k, 'metal', C.dark, [sx * tw * 0.22, roof + 2.25 * s, back + 0.9 * s], 0.34 * s, 0.15 * s, 10);
          k.tint = 0;
          k.box('glow', LX.ember, [sx * tw * 0.22, roof + 2.3 * s, back + 0.9 * s], [0.4 * s, 0.02, 0.4 * s], [0, 0, 0], k.failing());
          k.tint = look.tint;
        }
        top = Math.max(top, waistY + roof + 2.35 * s);
      } else {
        // Two tall poles from the back deck, each flying a long banner in the faction's paint, its light along the edge.
        for (const sx of [-1, 1]) {
          const x = sx * tw * 0.32;
          k.cyl('metal', C.dark, [x, roof + 2.4 * s, back * 0.6], 0.1 * s, 4.8 * s, 'y', 6);
          k.moving('flutter', [x, roof + 4.6 * s, back * 0.6], [0, 1, 0], () => {
            k.box('paint', sx > 0 ? paint : dim(paint.getHex(), 0.7), [x, roof + 3.2 * s, back * 0.6 + 0.9 * s], [0.04, 2.8 * s, 1.7 * s]);
            k.tint = 0;
            k.box('glow', look.light, [x, roof + 3.2 * s, back * 0.6 + 1.76 * s], [0.05, 2.8 * s, 0.06 * s]);
            k.box('glow', LX.reflect, [x, roof + 4.4 * s, back * 0.6 + 0.9 * s], [0.05, 0.12 * s, 1.6 * s]);
            k.tint = look.tint;
          });
          k.sphere('metal', C.chrome, [x, roof + 4.85 * s, back * 0.6], [0.2 * s, 0.2 * s, 0.2 * s]);
        }
        top = Math.max(top, waistY + roof + 4.95 * s);
      }
    }), 0);
  });
  k.tint = 0;
  k.trim = 1;
  return { ...built, top };
}

// --- The variants -----------------------------------------------------------------------------------------------

/** A variant of the showroom's own, `fam` the family it joins (the showroom's tab). */
export interface ShowroomVariant extends Variant {
  fam: Family;
  /** what it is, in a line, for the page */
  note: string;
}

export type Family = 'tiny' | 'small' | 'cars' | 'large' | 'tanks' | 'crawlers' | 'mechs';

const TURN_NAMES = (names: string[]) => (b: number): string => names[b] ?? '';

export const SHOWROOM: ShowroomVariant[] = [
  // Tiny: 2.
  {
    fam: 'tiny', id: 'sr-delineator', name: 'delineator post', classes: ['cone'], lanes: 1, weight: 2, builds: 3, bomp: true,
    note: 'a tall orange post on a rubber foot, two reflective collars; road works\' other cone',
    buildName: TURN_NAMES(['upright', 'with a lamp', 'knocked over']),
    build(k, box, b, rng) {
      const h = box.H * range(rng, 0.92, 1.0);
      if (b === 2) delineator(k, [0, 0.12, 0], h, { down: Math.PI / 2 - 0.1, turn: range(rng, 0, Math.PI * 2) });
      else delineator(k, [0, 0, 0], h, { lamp: b === 1, down: range(rng, 0, 0.08), turn: range(rng, 0, 6) });
      return { top: b === 2 ? 0.35 : box.H, debris: CONE_ORANGE, lightPower: 10 };
    },
  },
  {
    fam: 'tiny', id: 'sr-wheelie-bin', name: 'wheelie bin', classes: ['cone', 'tyres'], lanes: 1, weight: 1, builds: 3,
    note: 'a council bin, lid up, knocked over with its bags out, or burning',
    buildName: TURN_NAMES(['lid up', 'knocked over', 'burning']),
    build(k, box, b, rng) {
      const paint = pick(rng, [FADED.sage, FADED.slate, FADED.bleachedBlue, FADED.mustard, FADED.maroon]);
      const h = box.H * 0.95;
      k.tint = 0.7;
      if (b === 1) {
        wheelieBin(k, [0, 0, 0.1], h, paint, 0.9, -Math.PI / 2, range(rng, -0.6, 0.6));
        k.bag([0.15, 0, -0.35], 0.32);
        k.bag([-0.2, 0, -0.5], 0.26);
      } else wheelieBin(k, [0, 0, 0], h, paint, b === 0 ? 1.1 : 1.7, 0, range(rng, -0.4, 0.4));
      k.tint = 0;
      if (b === 2) fire(k, [0, h * 0.9, 0], 0.35);
      return { top: b === 1 ? h * 0.65 : h, debris: paint, lightPower: 12 };
    },
  },
  // Tiny: 3.
  {
    fam: 'tiny', id: 'sr-water-barrier', name: 'water-filled barrier', classes: ['tyres'], lanes: 1, weight: 2, builds: 3,
    note: 'a plastic road-works block in red or white, its caps and lugs; one pushed askew, one with a lamp',
    buildName: TURN_NAMES(['red', 'white, lamp', 'red, pushed askew']),
    build(k, box, b, rng) {
      const len = box.W * 2.3;
      waterBarrier(k, [0, 0, 0], len, box.H * 0.95, b === 1 ? PLASTIC_WHITE : PLASTIC_RED, b === 2 ? range(rng, 0.4, 0.7) : range(rng, -0.08, 0.08));
      if (b === 1) k.lamp([len * 0.3, box.H + 0.1, 0], 1, 0.15);
      return { top: box.H, debris: b === 1 ? PLASTIC_WHITE : PLASTIC_RED, lightPower: 12 };
    },
  },
  {
    fam: 'tiny', id: 'sr-pallets', name: 'stack of pallets', classes: ['tyres'], lanes: 1, weight: 1, builds: 2,
    note: 'timber pallets stacked askew, a sack on top; or tipped and spilled',
    buildName: TURN_NAMES(['stacked', 'spilled']),
    build(k, box, b) {
      const w = box.W * 2.1;
      if (b === 0) {
        for (let i = 0; i < 5; i++) pallet(k, [range(k.seeds, -0.05, 0.05), i * 0.15, range(k.seeds, -0.05, 0.05)], w, w * 0.8, range(k.seeds, -0.12, 0.12), dim(TIMBER, range(k.seeds, 0.8, 1.1)));
        k.bag([0.05, 0.75, 0], 0.4, 0x6a6048);
      } else {
        pallet(k, [0, 0, 0.1], w, w * 0.8, 0.3);
        pallet(k, [0.1, 0.15, 0], w, w * 0.8, -0.2);
        k.frame([-0.1, 0.35, -0.2], [0.9, 0.4, 0], 1, () => pallet(k, [0, 0, 0], w, w * 0.8));
      }
      k.box('glow', LX.reflect, [0, 0.3, w * 0.42], [w * 0.5, 0.05, 0.01]);
      return { top: box.H, debris: TIMBER, lightPower: 12 };
    },
  },
  // Tiny: 5.
  {
    fam: 'tiny', id: 'sr-traffic-drum', name: 'traffic drum', classes: ['barrel'], lanes: 1, weight: 2, builds: 3, bomp: true,
    note: 'the orange-and-white channelising drum of motorway works, on its ballast ring',
    buildName: TURN_NAMES(['standing', 'with a lamp', 'rolled over']),
    build(k, box, b, rng) {
      const r = box.W * 0.82;
      const h = box.H * 0.9;
      const body = () => {
        post(k, 'paint', 0x111113, [0, 0.04, 0], r * 1.25, 0.08, 14);
        post(k, 'paint', CONE_ORANGE, [0, h * 0.5 + 0.06, 0], r, h - 0.1, 14, 0.9);
        for (const y of [0.3, 0.55, 0.8]) post(k, 'glow', LX.reflect, [0, h * y, 0], r * (1.01 - y * 0.08), h * 0.09, 14);
        post(k, 'paint', dim(CONE_ORANGE, 0.7), [0, h + 0.02, 0], r * 0.5, 0.06, 10);
      };
      const t = k.trim;
      k.trim = 0;
      if (b === 2) k.frame([0, r * SQ, 0], [0, range(rng, 0, 3), Math.PI / 2], 1, () => k.frame([0, -h / 2, 0], [0, 0, 0], 1, body));
      else body();
      k.trim = t;
      if (b === 1) k.sphere('glow', AMBER, [0, h + 0.14, 0], [0.13 * SQ, 0.13, 0.13], 1);
      return { top: b === 2 ? r * 2 * SQ : box.H, debris: CONE_ORANGE, lightPower: 12 };
    },
  },
  {
    fam: 'tiny', id: 'sr-sandbags', name: 'sandbag pile', classes: ['barrel'], lanes: 1, weight: 1, builds: 2,
    note: 'sandbags stacked three, two, one; or a ring of them round a warning sign',
    buildName: TURN_NAMES(['stacked', 'round a sign']),
    build(k, box, b) {
      const n = [3, 2, 1];
      const len = box.W * 1.05;
      n.forEach((count, j) => {
        for (let i = 0; i < count; i++) sandbag(k, [(i - (count - 1) / 2) * len * 0.92, j * 0.17, range(k.seeds, -0.04, 0.04)], len, range(k.seeds, -0.08, 0.08), pick(k.seeds, SAND));
      });
      if (b === 1) {
        for (let i = 0; i < 3; i++) sandbag(k, [(i - 1) * len * 0.6, 0, len * 0.6], len * 0.8, (i - 1) * 0.5, pick(k.seeds, SAND));
        k.box('metal', C.steel, [0, 0.7, 0.05], [0.04, 0.9, 0.04]);
        k.box('paint', PLASTIC_WHITE, [0, 1.0, 0.08], [0.5, 0.5, 0.02], [0, 0, Math.PI / 4]);
        k.box('glow', LX.reflectRed, [0, 1.0, 0.095], [0.38, 0.38, 0.01], [0, 0, Math.PI / 4]);
      }
      k.lamp([len * 0.3, 0.55, 0.05], 2, 0.13);
      return { top: b === 1 ? 1.3 : box.H * 0.7, debris: SAND[0], lightPower: 12 };
    },
  },
  {
    fam: 'tiny', id: 'sr-gas-bottles', name: 'gas bottles', classes: ['barrel'], lanes: 1, tallness: 1.2, weight: 1, builds: 2,
    note: 'three gas bottles chained in a cage, a hazard diamond; one leaking and alight',
    buildName: TURN_NAMES(['chained', 'one leaking, alight']),
    build(k, box, b, rng) {
      const h = box.H;
      const r = box.W * 0.36;
      const paints = [0x1e9a3a, 0xe8a010, 0x3a9ad8, 0x6e1424, PLASTIC_WHITE];
      for (let i = 0; i < 3; i++) gasBottle(k, [(i - 1) * r * 2.3, 0, (i % 2) * 0.12], r, h * range(rng, 0.88, 1.0), pick(rng, paints), b === 1 && i === 2 ? [0, 0, 0.35] : [0, 0, 0]);
      // The cage: a frame round them, a chain across.
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.box('metal', C.gunmetal, [sx * r * 3.6, h * 0.45, sz * r * 1.3], [0.04, h * 0.9, 0.04]);
      for (const y of [0.1, h * 0.85]) for (const sz of [-1, 1]) k.box('metal', C.gunmetal, [0, y, sz * r * 1.3], [r * 7.2, 0.04, 0.04]);
      k.cable([-r * 3.6, h * 0.6, r * 1.35], [r * 3.6, h * 0.6, r * 1.35], 0.06, 0.02, C.steel);
      k.box('paint', 0xe8a010, [0, h * 0.4, r * 1.36], [0.24, 0.24, 0.02], [0, 0, Math.PI / 4]);
      k.box('paint', 0x111114, [0, h * 0.4, r * 1.38], [0.16, 0.16, 0.01], [0, 0, Math.PI / 4]);
      if (b === 1) fire(k, [r * 2.6, h * 0.95, 0.1], 0.3);
      return { top: h, debris: 0x1e9a3a, lightPower: 14 };
    },
  },
  // Wrecks: 7.
  {
    fam: 'small', id: 'sr-phone-box', name: 'toppled phone kiosk', classes: ['wreck'], lanes: 1, weight: 1, builds: 2,
    note: 'a glass phone kiosk on its back across the lane, its sign still flickering; or leaning on its corner',
    buildName: TURN_NAMES(['lying across', 'leaning']),
    build(k, box, b, rng) {
      const paint = pick(rng, [0x1d4cc4, 0x1e9a3a, 0x6e1424, FADED.slate]);
      const h = box.W * 2.1;
      k.tint = 0.5;
      if (b === 0) k.frame([0, 0.46, 0], [0, range(rng, -0.15, 0.15), Math.PI / 2], 1, () => k.frame([0, -h / 2, 0], [0, 0, 0], 1, () => phoneKiosk(k, h, paint)));
      else k.frame([0.2, 0, 0], [0.15, 0.6, 0.55], 1, () => phoneKiosk(k, h * 0.78, paint));
      k.tint = 0;
      for (let i = 0; i < 6; i++) k.box('metal', 0x8a9aa4, [range(k.seeds, -0.8, 0.8), 0.01, range(k.seeds, -0.6, 0.6)], [0.06, 0.01, 0.06], [0, range(k.seeds, 0, 3), 0]);
      return { top: b === 0 ? 0.95 : box.H * 1.3, debris: paint, light: new THREE.Color(0.6, 0.85, 1), lightPower: 16 };
    },
  },
  {
    fam: 'small', id: 'sr-pipe', name: 'concrete pipe', classes: ['wreck'], lanes: 1, weight: 1, builds: 2,
    note: 'a big drainage pipe rolled off a lorry across the lane; or broken in two',
    buildName: TURN_NAMES(['whole', 'broken in two']),
    build(k, box, b, rng) {
      const r = box.H * 0.45;
      if (b === 0) concretePipe(k, [0, 0, 0], r, box.W * 2.1, range(rng, -0.12, 0.12));
      else {
        concretePipe(k, [-box.W * 0.55, 0, 0.1], r, box.W * 1.0, 0.25);
        concretePipe(k, [box.W * 0.6, 0, -0.1], r, box.W * 0.9, -0.35);
        for (let i = 0; i < 5; i++) k.box('paint', C.concrete, [range(k.seeds, -0.3, 0.3), 0.06, range(k.seeds, -0.3, 0.3)], [0.2, 0.12, 0.16], [0, range(k.seeds, 0, 3), 0]);
      }
      k.lamp([0, r * 2 + 0.1, 0], 1, 0.14);
      return { top: box.H, debris: C.concrete, lightPower: 16 };
    },
  },
  // Small: 11 and 13.
  {
    fam: 'small', id: 'sr-portaloo', name: 'portable toilet', classes: ['skip'], lanes: 1, tallness: 2.05, weight: 1, builds: 2,
    note: 'a site toilet standing in the road, VACANT lit; or knocked flat on its back',
    buildName: TURN_NAMES(['standing', 'knocked flat']),
    build(k, _box, b, rng) {
      const paint = pick(rng, [0x1d4cc4, 0x1e9a3a, 0xe8a010, FADED.teal, FADED.bleachedBlue]);
      const h = 2.0;
      k.tint = 0.5;
      if (b === 0) k.frame([0, 0, 0], [0, range(rng, -0.2, 0.2) + Math.PI, 0], 1, () => portaloo(k, h, paint));
      else k.frame([0, 0.5, 0.0], [-Math.PI / 2, range(rng, -0.2, 0.2), 0], 1, () => k.frame([0, -h / 2, 0], [0, 0, 0], 1, () => portaloo(k, h, paint)));
      k.tint = 0;
      return { top: b === 0 ? h + 0.2 : 1.05, debris: paint, light: new THREE.Color(0.5, 1.2, 0.6), lightPower: 18 };
    },
  },
  {
    fam: 'small', id: 'sr-crates', name: 'crates on a pallet', classes: ['skip'], lanes: 1, weight: 1, builds: 2,
    note: 'a pallet of crates, strapped, a lamp on top; one load burning',
    buildName: TURN_NAMES(['strapped', 'burning']),
    build(k, box, b, rng) {
      k.tint = 0.6;
      crateStack(k, box.L * 1.6, box.W * 1.9, box.H * 0.95, pick(rng, [FADED.sage, OLIVE, FADED.slate, FADED.mustard]), b === 1);
      k.tint = 0;
      return { top: box.H, debris: TIMBER, light: b ? FIRELIGHT.clone() : NEUTRAL.clone(), lightPower: 18 };
    },
  },
  // Cars: 17 and 19.
  {
    fam: 'cars', id: 'sr-tuktuk', name: 'auto-rickshaw', classes: ['car'], lanes: 1, angles: 3, weight: 1, builds: 3,
    note: 'a three-wheeled taxi with a canopy and fairy lights, in two bright colours',
    buildName: TURN_NAMES(['away', 'toward', 'on its side']),
    build(k, box, b, rng, skew) {
      const len = box.L * 2 * 0.78;
      const w = box.W * 2 * 0.92;
      const h = box.H * 1.05;
      const paint = pick(rng, [0xffd21a, 0x9ac81c, 0x10a8a0, 0x3a9ad8, 0xe0368a]);
      const second = pick(rng, [0x111114, 0x1e9a3a, 0x1a2a6c]);
      let top = h;
      k.tint = 0.3;
      const f = turned(k, len, b === 2 ? h : w, skew, box, () => {
        if (b === 2) k.frame([h / 2, w / 2, 0], [0, 0, Math.PI / 2], 1, () => tukTuk(k, len, w, h, paint, second, false));
        else k.frame([0, 0, 0], [0, b === 1 ? Math.PI : 0, 0], 1, () => tukTuk(k, len, w, h, paint, second, true));
      });
      k.tint = 0;
      top = (b === 2 ? w : h) * f;
      return { top, debris: paint, light: NEUTRAL.clone(), lightPower: 20 };
    },
  },
  // Vans: 23 to 31.
  {
    fam: 'cars', id: 'sr-ice-cream', name: 'ice-cream van', classes: ['van'], lanes: 1, angles: 2, weight: 1, builds: 2,
    note: 'a van with a giant cone on its roof, a serving hatch lit, candy stripes',
    buildName: TURN_NAMES(['away', 'toward']),
    build(k, box, b, rng, skew) {
      const s = vanSpec(box, rng, { paint: pick(rng, [0xecebe6, 0xe0368a, 0x10a8a0, 0xffd21a]), finish: null, lights: 'on' });
      k.tint = 0.4;
      const top = vanWith(k, s, b ? 'backward' : 'forward', skew, box, () => {
        const hw = s.width / 2;
        // The cone and its scoops on the roof, over the cab end.
        post(k, 'paint', 0xc89a1a, [0, s.height + 0.32, -s.len * 0.12], 0.22, 0.6, 10, 2.2);
        k.sphere('paint', 0xe0368a, [0, s.height + 0.72, -s.len * 0.12], [0.5 * SQ, 0.38, 0.5]);
        k.sphere('paint', PLASTIC_WHITE, [0, s.height + 0.98, -s.len * 0.12], [0.36 * SQ, 0.28, 0.36]);
        // The serving hatch on its side, lit inside; the candy stripes along it; a menu board.
        k.tint = 0;
        lamp(k, L.window, [hw + 0.01, s.height * 0.66, s.len * 0.08], [0.01, s.height * 0.3, s.len * 0.32]);
        k.box('paint', dim(s.paint, 0.8), [hw + 0.25, s.height * 0.86, s.len * 0.08], [0.5, 0.04, s.len * 0.34], [0, 0, -0.35]);
        for (let i = 0; i < 6; i++) k.box('paint', i % 2 ? 0xe0368a : PLASTIC_WHITE, [hw + 0.012, s.height * 0.38, -s.len * 0.3 + i * s.len * 0.11], [0.01, 0.14, s.len * 0.11]);
        lamp(k, LX.festoon, [hw + 0.015, s.height * 0.5, -s.len * 0.32], [0.01, 0.3, 0.4], k.failing());
        k.tint = 0.4;
      });
      k.tint = 0;
      return { top: top + 0.9, debris: s.paint, light: NEUTRAL.clone(), lightPower: 24 };
    },
  },
  {
    fam: 'cars', id: 'sr-food-truck', name: 'food truck', classes: ['van'], lanes: 1, angles: 2, weight: 1, builds: 2,
    note: 'a van with its side flap propped up as an awning, a lit menu, festoon lights, gas bottles behind',
    buildName: TURN_NAMES(['away', 'toward']),
    build(k, box, b, rng, skew) {
      const s = vanSpec(box, rng, { lights: 'on', hazards: false });
      k.tint = 0.6;
      const top = vanWith(k, s, b ? 'backward' : 'forward', skew, box, () => {
        const hw = s.width / 2;
        k.tint = 0;
        lamp(k, L.window, [hw + 0.01, s.height * 0.62, s.len * 0.05], [0.01, s.height * 0.32, s.len * 0.45]);
        k.box('paint', C.steel, [hw + 0.1, s.height * 0.42, s.len * 0.05], [0.2, 0.04, s.len * 0.45]);
        // The awning: the flap propped out on two struts, festoon lights along its edge.
        k.box('paint', dim(s.paint, 0.85), [hw + 0.42, s.height * 0.88, s.len * 0.05], [0.85, 0.04, s.len * 0.5], [0, 0, -0.22]);
        for (const z of [-s.len * 0.18, s.len * 0.28]) k.beam('metal', C.steel, [hw, s.height * 0.5, z], [hw + 0.8, s.height * 0.8, z], 0.03);
        for (let i = 0; i < 7; i++) k.box('glow', LX.festoon, [hw + 0.82, s.height * 0.76 - 0.05 * Math.sin((i / 6) * Math.PI), -s.len * 0.2 + i * s.len * 0.08], [0.06, 0.06, 0.06], [0, 0, 0], k.roll(0.25) ? k.failing() : 0);
        lamp(k, L.screen, [hw * 0.4, s.height + 0.32, -s.len * 0.25], [hw * 1.2, 0.4, 0.03], k.failing());
        k.box('paint', C.dark, [hw * 0.4, s.height + 0.32, -s.len * 0.25 + 0.03], [hw * 1.3, 0.5, 0.03]);
        k.tint = 0.6;
        for (let i = 0; i < 2; i++) gasBottle(k, [-hw * 0.5 + i * 0.35, 0, s.len / 2 + 0.25], 0.13, 0.8, i ? 0xe8a010 : 0x3a9ad8);
      });
      k.tint = 0;
      return { top: top + 0.6, debris: s.paint, light: new THREE.Color(1, 0.75, 0.45), lightPower: 26 };
    },
  },
  {
    fam: 'cars', id: 'sr-camper', name: 'camper van', classes: ['van'], lanes: 1, angles: 2, weight: 1, builds: 2,
    note: 'a van with its pop-top roof up, a roof box, bicycles on the back, a spare wheel',
    buildName: TURN_NAMES(['away, roof up', 'toward, roof down']),
    build(k, box, b, rng, skew) {
      const s = vanSpec(box, rng, { height: box.H * 0.86 });
      k.tint = 0.7;
      const top = vanWith(k, s, b ? 'backward' : 'forward', skew, box, () => {
        const hw = s.width / 2;
        const up = b === 0;
        // The pop-top: a roof panel hinged at the front, raised at the back over a canvas wedge.
        k.frame([0, s.height + 0.02, -s.len * 0.3], [up ? -0.25 : 0, 0, 0], 1, () => k.box('paint', PLASTIC_WHITE, [0, 0.04, s.len * 0.32], [s.width * 0.9, 0.08, s.len * 0.62]));
        if (up) k.side('paint', 0x8a6a3e, [[-s.len * 0.3, s.height], [s.len * 0.32, s.height], [s.len * 0.32, s.height + s.len * 0.62 * 0.25]], s.width * 0.86);
        if (!up) k.box('paint', C.graphite, [0, s.height + 0.22, s.len * 0.05], [s.width * 0.6, 0.25, s.len * 0.35]);
        // Bicycles on a rack at the back, and a spare wheel.
        for (let i = 0; i < 2; i++) {
          const z = s.len / 2 + 0.12 + i * 0.1;
          for (const x of [-hw * 0.5, hw * 0.5]) k.put('paint', C.rubber, new THREE.TorusGeometry(0.3, 0.03, 4, 14), [x, s.height * 0.55, z], [1, 1, 1]);
          k.beam('paint', pick(k.seeds, BRIGHT_PAINTS), [-hw * 0.5, s.height * 0.55, z], [hw * 0.5, s.height * 0.55, z], 0.04);
        }
        k.cyl('paint', C.rubber, [0, s.height * 0.3, s.len / 2 + 0.08], 0.3, 0.18, 'z', 12);
        k.tint = 0;
        lamp(k, L.window, [hw + 0.01, s.height * 0.7, s.len * 0.1], [0.01, s.height * 0.18, s.len * 0.2], k.failing());
        k.tint = 0.7;
      });
      k.tint = 0;
      return { top: top + (b === 0 ? 0.7 : 0.3), debris: s.paint, light: NEUTRAL.clone(), lightPower: 22 };
    },
  },
  // Large: 37 to 61.
  {
    fam: 'large', id: 'sr-mixer', name: 'cement mixer', classes: ['truck'], lanes: 1, weight: 1, builds: 2,
    note: 'a mixer lorry, its striped drum still turning slowly; or burnt out',
    buildName: TURN_NAMES(['drum turning', 'burnt out']),
    build(k, box, b, rng) {
      const f = brightFinish([range(rng, 0, 1), 0, 0]);
      const top = cementMixer(k, box, f ? f.paint : FADED.mustard, pick(rng, [0xe8a010, PLASTIC_WHITE, 0x3a9ad8, 0xc8161c]), b === 1);
      return { top, debris: FADED.mustard, light: b ? FIRELIGHT.clone() : NEUTRAL.clone(), lightPower: 26 };
    },
  },
  // The long lorry's load, three ways for Ed to pick from (2026-12-20: "make the logs something more colourful").
  ...(['birch', 'pipes', 'girders'] as Load[]).map((load): ShowroomVariant => ({
    fam: 'large', id: `sr-logger-${load}`, name: { birch: 'lorry of birch logs', pipes: 'lorry of plastic pipes', girders: 'lorry of red girders' }[load], classes: ['heavy'], lanes: 1, weight: 1, builds: 2,
    note: { birch: 'the long lorry carrying birch logs, white with dark marks', pipes: 'the long lorry carrying a bundle of plastic pipes in bright colours', girders: 'the long lorry carrying red steel girders on timber bearers' }[load] + '; one load slipping off the back',
    buildName: TURN_NAMES(['loaded', 'load slipping']),
    build(k, box, b, rng) {
      const f = brightFinish([range(rng, 0, 1), 0, 0]);
      const top = logTruck(k, box, f ? f.paint : FADED.sage, b === 1, load);
      return { top, debris: load === 'birch' ? LOAD_PAINTS.birch : load === 'pipes' ? LOAD_PAINTS.pipes[0] : LOAD_PAINTS.girders, lightPower: 26 };
    },
  })),
  {
    fam: 'large', id: 'sr-crane-truck', name: 'mobile crane', classes: ['heavy'], lanes: 1, weight: 1, builds: 1,
    note: 'a five-axle crane lorry, its boom laid forward over the cab, hook swinging under the nose',
    build(k, box, _b, rng) {
      const top = craneTruck(k, box, pick(rng, [0xe8a010, 0xffd21a, 0xf2c414, 0xff8f1f]));
      return { top, debris: MACHINE.mineYellow, lightPower: 26 };
    },
  },
  // Heavy tanks: 67 to 97, and the colossi.
  {
    fam: 'tanks', id: 'sr-dozer-tank', name: 'dozer tank', classes: ['industry', 'colossus'], lanes: 1, weight: 1, builds: 3, tank: true,
    colossus: { base: 5, grow: 0.05 },
    note: 'the heavy tank with a dozer blade at its nose and reactive armour bricks down its flanks',
    buildName: TURN_NAMES(['away', 'toward', 'burning, away']),
    build(k, box, b, rng) {
      const top = heavyTankWith(k, box, b, rng, (s, h) => {
        // The blade, on two push arms from under the nose, a reflective strip along its edge.
        k.side('paint', dim(s.paint, 0.85), [[-h.hl - 0.6, 0.05], [-h.hl - 0.9, h.track * 1.4], [-h.hl - 0.7, h.track * 1.6], [-h.hl - 0.4, h.track * 1.4], [-h.hl - 0.35, 0.05]], s.width * 1.04);
        for (const sx of [-1, 1]) k.beam('metal', C.gunmetal, [sx * h.hw * 0.7, h.track * 0.6, -h.hl * 0.6], [sx * h.hw * 0.7, h.track * 0.8, -h.hl - 0.5], 0.18);
        k.tint = 0;
        k.box('glow', LX.reflect, [0, h.track * 1.45, -h.hl - 0.82], [s.width * 0.9, 0.06, 0.02]);
        chevrons(k, -h.hw * 0.9, h.hw * 0.9, h.track * 0.6, -h.hl - 0.9, h.track * 0.6, 8);
        k.tint = 0.6;
        // Reactive armour bricks in rows along the hull's sides.
        for (const sx of [-1, 1]) for (let i = 0; i < 8; i++) for (let j = 0; j < 2; j++) {
          k.box('paint', (i + j) % 2 ? s.paint : dim(s.paint, 0.8), [sx * (h.hw + 0.08), h.track * 1.2 + j * 0.32, -h.hl * 0.8 + i * (h.hl * 1.6) / 7], [0.14, 0.28, h.hl * 0.2], [0, 0, sx * 0.15]);
        }
        return h.top + 0.5;
      });
      return { top, debris: MACHINE.warGrey, light: b === 2 ? FIRELIGHT.clone() : NEUTRAL.clone(), lightPower: 34 };
    },
  },
  {
    fam: 'tanks', id: 'sr-rocket-tank', name: 'rocket tank', classes: ['industry', 'colossus'], lanes: 1, weight: 1, builds: 3, tank: true,
    colossus: { base: 5, grow: 0.05 },
    note: 'the heavy tank carrying a raised box of bright rockets on its engine deck',
    buildName: TURN_NAMES(['away', 'toward', 'burning, away']),
    build(k, box, b, rng) {
      const top = heavyTankWith(k, box, b, rng, (s, h) => {
        // The launcher box on a raised frame over the back deck, tipped up, its tube mouths toward the front.
        const z = h.hl * 0.6;
        const y = h.top + 0.9;
        k.beam('metal', C.gunmetal, [0, h.top, z + 0.4], [0, y, z], 0.3);
        k.frame([0, y, z], [0.4, 0, 0], 1, () => {
          const bw = s.width * 0.72;
          const bh = 0.9;
          k.box('paint', s.paint, [0, 0, 0], [bw, bh, 1.8]);
          const look = missileLook(k, 3);
          const cols = 4;
          for (let i = 0; i < cols; i++) for (let j = 0; j < 2; j++) {
            const x = -bw / 2 + (i + 0.5) * (bw / cols);
            const yy = -bh / 2 + (j + 0.5) * (bh / 2);
            k.cyl('metal', C.dark, [x, yy, -0.91], 0.13, 0.04, 'z', 8);
            ownColours(k, () => k.cyl('paint', (i + j) % 2 ? look.tip : look.band, [x, yy, -0.95], 0.09, 0.1, 'z', 8));
          }
          k.tint = 0;
          chevrons(k, -bw / 2 + 0.05, bw / 2 - 0.05, bh / 2 - 0.1, -0.93, 0.15, 6);
          k.tint = 0.6;
        });
        return y + 1.0;
      });
      return { top, debris: MACHINE.warGrey, light: b === 2 ? FIRELIGHT.clone() : NEUTRAL.clone(), lightPower: 34 };
    },
  },
  {
    fam: 'tanks', id: 'sr-command-tank', name: 'command tank', classes: ['industry', 'colossus'], lanes: 1, weight: 1, builds: 3, tank: true,
    colossus: { base: 5, grow: 0.05 },
    note: 'the heavy tank as a command post: tall whip aerials, a folding dish, camouflage netting over its back',
    buildName: TURN_NAMES(['away', 'toward', 'burning, away']),
    build(k, box, b, rng) {
      const top = heavyTankWith(k, box, b, rng, (s, h) => {
        for (const [x, z, len] of [[-h.hw * 0.7, h.hl * 0.7, 3.2], [h.hw * 0.7, h.hl * 0.75, 2.6], [h.hw * 0.6, -h.hl * 0.2, 1.8]] as const) {
          k.cyl('metal', C.dark, [x, h.top + len / 2, z], 0.03, len, 'y', 4);
          k.tint = 0;
          lamp(k, L.red, [x, h.top + len, z], [0.1, 0.1, 0.1], k.failing());
          k.tint = 0.6;
        }
        k.frame([-h.hw * 0.35, h.top + 0.2, h.hl * 0.45], [0.7, 0.5, 0], 1, () => dish(k, 0.6, dim(s.paint, 1.1)));
        // Netting draped over the engine deck: low slabs at odd angles, in two greens.
        for (let i = 0; i < 7; i++) {
          k.box('paint', pick(k.seeds, [0x3a4a2a, 0x4e5636, 0x2e3a22]), [range(k.seeds, -h.hw * 0.8, h.hw * 0.8), h.top + range(k.seeds, 0.05, 0.25), h.hl * range(k.seeds, 0.3, 0.95)], [range(k.seeds, 0.5, 1.0), 0.06, range(k.seeds, 0.5, 1.0)], [range(k.seeds, -0.3, 0.3), range(k.seeds, 0, 3), range(k.seeds, -0.3, 0.3)]);
        }
        return h.top + 3.3;
      });
      return { top: Math.min(top, box.H * 1.3), debris: MACHINE.warGrey, light: b === 2 ? FIRELIGHT.clone() : NEUTRAL.clone(), lightPower: 34 };
    },
  },
  // Crawlers: the colossi.
  {
    fam: 'crawlers', id: 'sr-bucket-crawler', name: 'bucket-wheel crawler', classes: ['colossus'], lanes: 1, weight: 1, builds: 3,
    colossus: { base: 9, grow: 0.22 }, tallness: 1.2,
    note: 'a mining excavator: its wheel of buckets reaching forward over the road, turning slowly',
    buildName: TURN_NAMES(['as found', 'another pose', 'burning']),
    build: (k, box, b, rng) => bucketCrawler(k, box, b, rng),
  },
  {
    fam: 'crawlers', id: 'sr-dish-crawler', name: 'dish crawler', classes: ['colossus'], lanes: 1, weight: 1, builds: 3,
    colossus: { base: 9, grow: 0.22 }, tallness: 1.2,
    note: 'a deep-space tracking dish on a pedestal over the crawler, going round now and then',
    buildName: TURN_NAMES(['as found', 'tipped further', 'burning']),
    build: (k, box, b, rng) => dishCrawler(k, box, b, rng),
  },
  {
    fam: 'crawlers', id: 'sr-reactor-crawler', name: 'reactor crawler', classes: ['colossus'], lanes: 1, weight: 1, builds: 3,
    colossus: { base: 9, grow: 0.22 },
    note: 'a cooling tower on tracks, its core glowing blue through the vents at its foot',
    buildName: TURN_NAMES(['as found', 'another', 'burning']),
    build: (k, box, b, rng) => reactorCrawler(k, box, b, rng),
  },
  // Mechs over two lanes: kits on the walkers.
  ...(['shield', 'reactor', 'banner'] as MechKit[]).map((kit): ShowroomVariant => ({
    fam: 'mechs', id: `sr-walker-${kit}`, name: MECH_KIT_NAMES[kit], classes: ['titan'], lanes: 2, weight: 1, builds: 2, tallness: (10 / 7) * 1.4,
    note: {
      shield: 'the two-lane walker with a tall slab shield hung on each shoulder',
      reactor: 'the two-lane walker with a glowing reactor pack and two exhaust stacks on its back',
      banner: 'the two-lane walker flying two long war banners in its faction\'s colours',
    }[kit],
    buildName: TURN_NAMES(['as found', 'another pose']),
    build: (k, _box, b, rng) => kitWalker(k, rng, b, kit),
  })),
];

// --- Smash walls: five new barricades ------------------------------------------------------------------------------

// (the sandbag emplacement went: Ed, 2026-12-20, "no sandbag emplacement"; the pipes end-on came to sit beside the pipes
// lying across: "try the pipes end-on (pointing down the road, so you see their round ends)")
export type NewBarricade = 'water' | 'cars' | 'pallets' | 'pipes' | 'pipes-end';
export const NEW_BARRICADES: NewBarricade[] = ['water', 'cars', 'pallets', 'pipes', 'pipes-end'];
export const NEW_BARRICADE_NAMES: Record<NewBarricade, string> = {
  water: 'water-barrier line', cars: 'wall of crushed cars', pallets: 'pallet and crate barricade', pipes: 'concrete pipe barricade, lying across', 'pipes-end': 'concrete pipe barricade, end-on',
};
export const NEW_BARRICADE_NOTES: Record<NewBarricade, string> = {
  water: 'gate: red and white plastic water barriers; blocks: the barriers two high with anti-climb fence panels on top',
  cars: 'gate: concrete planters and a chain; blocks: two scrapped cars a lane, one broadside on its wheels, one crushed flat on its roof on top, a lamp on the pile',
  pallets: 'gate: pallet stacks; blocks: crates three high, tarped and strapped, festoon lights along the top',
  pipes: 'gate: a single pipe across the lane; blocks: pipes stacked two-and-one, hazard tape, a lamp on each',
  'pipes-end': 'gate: two short pipes side by side, their round ends toward you; blocks: pipes stacked two-and-one pointing down the road, their bores dark, hazard bands round their mouths, a lamp on top',
};
/** What the big lanes of a mixed wall of each carry (as the garage's walls page). */
export const NEW_BLOCK_PRIME: Record<NewBarricade, number[]> = { water: [7], cars: [17, 19], pallets: [11, 13], pipes: [7, 11], 'pipes-end': [7, 11] };

/** One lane of a new barricade's gate (the small-prime stretch). */
function newSegment(k: Kit, design: NewBarricade, w: number, lane: number, gate: Gate): number {
  const odd = lane % 2 === 1;
  switch (design) {
    case 'water': {
      for (let i = 0; i < 2; i++) waterBarrier(k, [-w / 4 + i * (w / 2), 0, range(k.seeds, -0.05, 0.05)], w / 2 - 0.04, 0.85, (i + lane) % 2 ? PLASTIC_WHITE : PLASTIC_RED, range(k.seeds, -0.05, 0.05));
      if (gate !== 'right') k.lamp([0, 0.95, 0], odd ? 1 : 2, 0.14);
      return 0.95;
    }
    case 'cars': {
      // Concrete planters with dead shrubs, a chain slung between them.
      for (const x of [-w * 0.3, w * 0.3]) {
        k.box('paint', C.concrete, [x, 0.3, 0], [0.75, 0.6, 0.75]);
        k.box('paint', 0x2a2218, [x, 0.61, 0], [0.65, 0.04, 0.65]);
        for (let i = 0; i < 3; i++) k.beam('paint', 0x3a3020, [x, 0.6, 0], [x + range(k.seeds, -0.3, 0.3), 0.95, range(k.seeds, -0.3, 0.3)], 0.03);
        k.box('glow', LX.reflect, [x, 0.4, 0.38], [0.6, 0.06, 0.01]);
      }
      k.cable([-w * 0.3, 0.55, 0.3], [w * 0.3, 0.55, 0.3], 0.15, 0.02, C.steel);
      k.cable([w * 0.3, 0.55, 0.3], [w * 0.7, 0.55, 0.3], 0.1, 0.02, C.steel);
      k.lamp([odd ? w * 0.3 : -w * 0.3, 0.75, 0], odd ? 1 : 2, 0.13);
      return 0.95;
    }
    case 'pallets': {
      for (let i = 0; i < 2; i++) for (let j = 0; j < 3 + ((i + lane) % 2); j++) pallet(k, [-w / 4 + i * (w / 2), j * 0.15, range(k.seeds, -0.05, 0.05)], w / 2 - 0.08, 0.8, range(k.seeds, -0.12, 0.12), dim(TIMBER, range(k.seeds, 0.8, 1.1)));
      k.lamp([odd ? w * 0.25 : -w * 0.25, 0.7, 0], odd ? 1 : 2, 0.13);
      return 0.75;
    }
    case 'pipes': {
      concretePipe(k, [0, 0, 0], 0.38, w - 0.1, range(k.seeds, -0.06, 0.06));
      k.lamp([odd ? w * 0.25 : -w * 0.25, 0.86, 0], odd ? 1 : 2, 0.13);
      return 0.85;
    }
    case 'pipes-end': {
      for (const x of [-w * 0.24, w * 0.24]) pipeEndOn(k, [x, 0, range(k.seeds, -0.08, 0.08)], 0.44, 1.1);
      k.lamp([odd ? w * 0.24 : -w * 0.24, 0.98, 0], odd ? 1 : 2, 0.13);
      return 0.95;
    }
  }
}

/** A car crushed flat on its roof: its body's outline at half height, rounded, the windows a dark slit, its wheels up. */
function crushedCar(k: Kit, at: V3, turn: number, len: number, width: number, paint: number): void {
  const h = 0.4;
  const hl = len / 2;
  k.frame(at, [0, turn, 0], 1, () => {
    k.roundSide('paint', paint, [[-hl, 0.02], [-hl + 0.1, h * 0.75], [-hl * 0.45, h], [hl * 0.55, h * 0.95], [hl, h * 0.6], [hl, 0.02]], width, 0.06);
    k.side('metal', C.glass, [[-hl * 0.5, 0.06], [-hl * 0.45, 0.14], [hl * 0.4, 0.14], [hl * 0.45, 0.06]], width + 0.02);
    k.box('paint', dim(paint, 0.7), [hl * 0.1, h * 0.5, width / 2 + 0.005], [len * 0.5, 0.05, 0.01], [0, 0, 0.1]);
    for (const x of [-width / 2 + 0.1, width / 2 - 0.1]) for (const z of [-hl * 0.65, hl * 0.6]) k.cyl('paint', C.rubber, [x, h + 0.12, z], 0.26, 0.2, 'x', 10);
  });
}

/** One lane of a new barricade's big part, either side of its gate. */
function newBlock(k: Kit, design: NewBarricade, w: number, lane: number): number {
  const odd = lane % 2 === 1;
  switch (design) {
    case 'water': {
      for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) waterBarrier(k, [-w / 4 + i * (w / 2) + (j ? 0.15 : 0), j * 0.85, 0], w / 2 - 0.04, 0.85, (i + j + lane) % 2 ? PLASTIC_WHITE : PLASTIC_RED);
      // Anti-climb fence panels on top: a frame, a mesh of thin bars.
      const y0 = 1.7;
      const fh = 1.2;
      for (const x of [-w / 2 + 0.06, 0, w / 2 - 0.06]) k.box('metal', C.steel, [x, y0 + fh / 2, 0], [0.05, fh, 0.05]);
      for (const y of [y0 + 0.03, y0 + fh]) k.box('metal', C.steel, [0, y, 0], [w, 0.04, 0.04]);
      for (let i = 0; i < 14; i++) k.box('metal', C.chrome, [-w / 2 + (i + 0.5) * (w / 14), y0 + fh / 2, 0], [0.015, fh, 0.015]);
      for (let i = 0; i < 4; i++) k.box('metal', C.chrome, [0, y0 + (i + 0.5) * (fh / 4), 0], [w, 0.015, 0.015]);
      k.lamp([odd ? w * 0.3 : -w * 0.3, y0 + fh + 0.1, 0], odd ? 1 : 2, 0.15);
      return y0 + fh + 0.2;
    }
    case 'cars': {
      // Two scrapped cars a lane: one broadside on its wheels, nose into the next lane's; one on its roof on top of it.
      const car = (paint: number, body: 'saloon' | 'hatch' | 'estate'): CarSpec => ({ body, len: w * 1.02, width: 1.05, height: 0.82, wheel: 0.28, paint, lights: 'dead', damage: { dents: true, windows: k.roll(0.6) } });
      k.tint = 0.8;
      posed(k, car(pick(k.seeds, CAR_PAINTS), pick(k.seeds, ['saloon', 'hatch', 'estate'] as const)), 'forward', [0, 0, odd ? -0.15 : 0.15], Math.PI / 2 + (odd ? 0.08 : -0.08));
      // (crushed flat: a car body's outline at half height, its windows a slit, its wheels up; a fifth the triangles of a
      // whole one, so the wall keeps within the walls' cost: Ed, 2026-12-20)
      crushedCar(k, [range(k.seeds, -0.2, 0.2), 0.8, 0], Math.PI / 2 + range(k.seeds, -0.2, 0.2), w * 1.0, 1.05, pick(k.seeds, CAR_PAINTS));
      k.tint = 0;
      k.tag([0, 0.45, 0.56], w * 0.6, 0.5, 'z', (lane * 3) % 8);
      k.lamp([odd ? w * 0.3 : -w * 0.3, 1.75, 0], odd ? 1 : 2, 0.16);
      return 1.75;
    }
    case 'pallets': {
      for (let j = 0; j < 3; j++) for (let i = 0; i < 2; i++) {
        k.tint = 0.6;
        k.box('paint', j === 2 ? pick(k.seeds, [FADED.sage, OLIVE, FADED.slate, 0x3a6aa8]) : dim(TIMBER, range(k.seeds, 0.8, 1.05)), [-w / 4 + i * (w / 2) + range(k.seeds, -0.05, 0.05), 0.15 + j * 0.62 + 0.31, range(k.seeds, -0.06, 0.06)], [w / 2 - 0.06, 0.6, 1.0], [0, range(k.seeds, -0.06, 0.06), 0]);
        k.tint = 0;
      }
      pallet(k, [0, 0, 0], w - 0.04, 1.1);
      for (const x of [-w / 4, w / 4]) k.box('paint', 0xa8601a, [x, 1.1, 0], [0.06, 1.92, 1.04]);
      k.cable([-w / 2, 2.15, 0.52], [w / 2, 2.15, 0.52], 0.12, 0.012);
      for (let i = 0; i < 5; i++) k.sphere('glow', LX.festoon, [-w / 2 + (i + 0.5) * (w / 5), 2.12 - 0.12 * 4 * ((i + 0.5) / 5) * (1 - (i + 0.5) / 5), 0.52], [0.07 * SQ, 0.07, 0.07], k.roll(0.3) ? k.failing() : 0);
      chevrons(k, -w / 2 + 0.1, w / 2 - 0.1, 0.4, 0.52, 0.15, 6);
      return 2.15;
    }
    case 'pipes': {
      const r = 0.62;
      concretePipe(k, [0, 0, -0.35], r, w + 0.2, 0);
      concretePipe(k, [0, 0, 0.35 + 0.02], r, w + 0.2, 0);
      concretePipe(k, [0, r * 1.7, 0], r, w + 0.1, odd ? 0.05 : -0.05);
      k.lamp([odd ? w * 0.3 : -w * 0.3, r * 3.75, 0], odd ? 1 : 2, 0.16);
      k.cable([-w / 2, r * 1.2, 1.0], [w / 2, r * 1.2, 1.0], 0.05, 0.015, 0x8a2a1a);
      return r * 3.8;
    }
    case 'pipes-end': {
      // Two pipes side by side, a third in the groove on top, all pointing down the road: their mouths toward you.
      const r = 0.56;
      for (const x of [-r * 1.02, r * 1.02]) pipeEndOn(k, [x, 0, range(k.seeds, -0.1, 0.1)], r, 2.0);
      pipeEndOn(k, [odd ? 0.06 : -0.06, r * 1.72, range(k.seeds, -0.15, 0.15)], r, 1.9);
      k.lamp([0, r * 3.72, 0], odd ? 1 : 2, 0.16);
      return r * 3.75;
    }
  }
}

/** A concrete drainage pipe pointing down the road (its mouths toward you and away), lying on the road at `at`. */
function pipeEndOn(k: Kit, at: V3, r: number, len: number): void {
  k.frame([at[0], at[1] + r, at[2]], [0, 0, 0], 1, () => {
    const t = k.trim;
    k.trim = 2;
    k.cyl('paint', C.concrete, [0, 0, 0], r, len, 'z', 16);
    k.trim = t;
    // The collar at the near mouth, the dark bore at both ends, a hazard band round the near mouth.
    k.cyl('paint', dim(C.concrete, 0.8), [0, 0, len / 2 - 0.09], r * 1.08, 0.18, 'z', 16);
    for (const z of [-len / 2 - 0.005, len / 2 + 0.005]) k.cyl('paint', 0x070708, [0, 0, z], r * 0.8, 0.01, 'z', 16);
    k.put('glow', LX.reflectRed, new THREE.TorusGeometry(r * 0.9, 0.025, 4, 16), [0, 0, len / 2 + 0.012], [1, 1, 1]);
    k.tag([r + 0.01, 0, 0], len * 0.5, r * 0.9, 'x', Math.floor(range(k.seeds, 0, 8)));
  });
}

const newSegments = new Map<string, Model>();
/** One lane of a new barricade (its gate's lane or a big lane), built once and kept, as `barricadeModel` keeps the game's. */
export function newBarricadeModel(design: NewBarricade, lane: number, part: Gate | 'block' = 'one'): Model {
  const key = `${design}:${lane % 6}:${part}`;
  let m = newSegments.get(key);
  if (m) return m;
  const { k, top, geo } = quietly(() => {
    const k = new Kit(hashId(lane, 9) ^ (design.length * 7919));
    const top = part === 'block' ? newBlock(k, design, COLUMN, lane % 6) : newSegment(k, design, COLUMN, lane % 6, part);
    k.trim = 1;
    k.tint = 0;
    return { k, top, geo: k.build() };
  });
  m = { ...geo, top, light: k.flameColor ?? AMBER.clone(), lightPower: k.flameColor ? 50 : 24, flickers: !!k.flameColor, debris: new THREE.Color(C.concrete), name: NEW_BARRICADE_NAMES[design], fixedWidth: true };
  newSegments.set(key, m);
  return m;
}

/** Each family's models already in the game, by catalogue id, shown beside the new ones. */
export const FAMILY_NOW: Record<Family, string[]> = {
  tiny: ['cone', 'bollard', 'tyres', 'cones3', 'trolley', 'drum', 'road-closed'],
  small: ['bike-wreck', 'vending', 'jersey', 'skip', 'kiosk', 'generator', 'arrow-board'],
  cars: ['car', 'taxi', 'sports', 'van', 'pickup', 'minibus'],
  large: ['bus', 'box-truck', 'refuse', 'artic', 'tanker', 'transporter'],
  tanks: ['heavy-tank', 'land-fortress'],
  crawlers: ['launch-crawler', 'radar-crawler'],
  mechs: ['war-mech-striding'],
};

export const FAMILY_TITLES: Record<Family | 'walls', string> = {
  walls: 'Smash walls (every 8 to 9 s at any number)',
  tiny: 'Tiny: 2, 3 and 5 (a cone every 13 s below 100)',
  small: 'Wrecks and small: 7, 11 and 13',
  cars: 'Cars and vans: 17 to 31',
  large: 'Large: 37 to 61',
  tanks: 'Heavy tanks: 67 to 97, and as colossi (every 16 s at a million)',
  crawlers: 'Crawlers: the colossi (every 14 to 18 s at a million)',
  mechs: 'Mechs over two lanes (every 6 to 8 s at a million)',
};

export { POLICE, cone, drum, tyreStack, lattice, OLIVE, MACHINE };
