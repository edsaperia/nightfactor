/**
 * The big machines (Ed, 2026-12-06: "bigger vehicles, huge tanks, walkers, mechs, industrial vehicles,
 * war machines"), three tiers above the large class, built from the obstacle kit like the rest of the
 * catalogue, in the setting: a cyberpunk city in decline, faded paint tinted by the palette, nearly all
 * carrying a light, a fire or reflective strips.
 *
 * - Heavy industry, 67 to 97 (alongside the huge ladder): haul truck, crawler crane, road-train,
 *   recycling harvester; bucket-wheel excavator and tunnel borer as two-lane pieces.
 * - War machines, 101 to 139: hover tank, spider tank, two-legged walker, missile carrier; super-heavy
 *   tank and self-propelled artillery as two-lane pieces.
 * - Titans, 149 to 199: war mech (one lane, or striding over two), felled titan (two or three lanes);
 *   landship, crawler transporter and mobile factory across three lanes.
 *
 * Original designs: each starts from a real kind of machine (mining, freight, military engineering)
 * rather than from any film's or game's; the note on each says what it deliberately is not.
 *
 * Built in the model's own frame, as the kit: front toward the far end of the road (-z), its back (what
 * you see first) toward you (+z), centred on its first lane, on the ground; a two-lane piece spans to
 * `COLUMN` (its second lane's centre), a three-lane one to `2 * COLUMN`. Units are the model's, before
 * the drawing's scale (1.25, and 1.3 taller with the hazard look).
 */
import * as THREE from 'three';
import { pick, range, type Rng } from '../sim/rng';
import { AMBER, C, cylGeo, dim, Kit, L, PLASMA, type V3 } from './obstacleModels';
import type { MotionKind } from './motion';
import { axles, belly, chevrons, COLUMN, FADED, fire, lamp, LX, OLIVE, post, rearEnd, SQ, truckCab, wheel } from './obstacleKit';

/** A tier's box: half length, half width, height (model units), as the catalogue's `Box`. */
export interface MachineBox {
  L: number;
  W: number;
  H: number;
}

export interface MachineBuilt {
  top: number;
  debris: number;
  light?: THREE.Color;
  lightPower?: number;
}

/** Industrial yellow and safety orange, both sun-bleached and grimy; war greys and a dead olive. */
export const MACHINE = {
  mineYellow: 0x9a7a26, safety: 0x9a4a1e, grime: 0x3a3630, rustRed: 0x6a2e1e, warGrey: 0x4a5058, sand: 0x7a6a4a,
  navy: 0x2e3a48, bone: 0x8a8578, ox: 0x5a2420,
} as const;
const IND_PAINTS = [MACHINE.mineYellow, MACHINE.safety, FADED.mustard, FADED.offWhite, FADED.sage];
const WAR_PAINTS = [OLIVE, MACHINE.warGrey, MACHINE.sand, FADED.slate];
const TITAN_PAINTS = [MACHINE.warGrey, MACHINE.navy, MACHINE.bone, MACHINE.ox, OLIVE];

/** The centre and the half span across of a piece `lanes` wide, from its first lane's centre. */
export function spanOf(lanes: 1 | 2 | 3, W: number): { cx: number; hw: number } {
  return { cx: ((lanes - 1) * COLUMN) / 2, hw: ((lanes - 1) * COLUMN) / 2 + W };
}

/** Build some parts moving (idle motion, motion.ts) when `on`, or still. */
export function idle(k: Kit, on: boolean, kind: MotionKind, pivot: V3, axis: V3 | null, build: () => void, offset?: number): void {
  if (on) k.moving(kind, pivot, axis, build, offset);
  else build();
}

/** A wheel rim of radius 1, reused. */
const RIM = new THREE.TorusGeometry(1, 0.1, 6, 20);

// --- Parts --------------------------------------------------------------------------

/** A crawler track along the road at `x`, from z0 to z1 (z0 < z1), `h` high and `w` wide, road wheels showing outside. */
export function track(k: Kit, x: number, z0: number, z1: number, h: number, w: number, wheels = 5): void {
  const r = h * 0.32;
  k.side('paint', C.rubber, [[z0, h * 0.5], [z0 + h * 0.35, 0], [z1 - h * 0.35, 0], [z1, h * 0.5], [z1 - h * 0.3, h], [z0 + h * 0.3, h]], w, x);
  const out = Math.sign(x) || 1;
  for (let i = 0; i < wheels; i++) {
    const z = z0 + h * 0.45 + (i / Math.max(1, wheels - 1)) * (z1 - z0 - h * 0.9);
    k.cyl('metal', C.gunmetal, [x + out * (w / 2 + 0.01), h * 0.42, z], r, 0.04, 'x', 10);
  }
  // A skirt over the top run, with a reflective strip along it.
  k.box('paint', C.graphite, [x, h * 1.02, (z0 + z1) / 2], [w * 1.04, h * 0.12, z1 - z0 - h * 0.4]);
  k.box('glow', LX.reflect, [x + out * (w * 0.52 + 0.01), h * 0.9, (z0 + z1) / 2], [0.01, 0.07, (z1 - z0) * 0.6]);
}

/** Two hazard lamps flashing in turn either side of a point, `gap` apart. */
export function beacons(k: Kit, at: V3, gap: number, size = 0.2): void {
  k.lamp([at[0] - gap / 2, at[1], at[2]], 1, size);
  k.lamp([at[0] + gap / 2, at[1], at[2]], 2, size);
}

/** A floodlight on a stalk, aimed back toward you, lit or failing. */
export function flood(k: Kit, at: V3, failing: boolean): void {
  k.box('metal', C.dark, at, [0.5, 0.32, 0.18]);
  lamp(k, LX.flood, [at[0], at[1], at[2] + 0.1], [0.42, 0.24, 0.02], failing ? k.failing() : 0);
}

/** A row of lit or dark windows on a face pointing toward you (+z) or along x. */
export function windows(k: Kit, x0: number, x1: number, y: number, z: number, n: number, h = 0.3): void {
  const w = (x1 - x0) / n;
  for (let i = 0; i < n; i++) {
    const lit = k.roll(0.45);
    k.box(lit ? 'glow' : 'metal', lit ? L.window : C.glass, [x0 + w * (i + 0.5), y, z], [w * 0.7, h, 0.02], [0, 0, 0], lit && k.roll(0.3) ? k.failing() : 0);
  }
}

/** A smoke stack, scorched at the lip, with a fire inside now and then. */
export function stack(k: Kit, at: V3, r: number, h: number, burning: boolean): void {
  post(k, 'paint', MACHINE.grime, [at[0], at[1] + h / 2, at[2]], r, h, 12);
  post(k, 'metal', C.dark, [at[0], at[1] + h + 0.05, at[2]], r * 1.12, 0.12, 12);
  k.box('glow', LX.reflectRed, [at[0], at[1] + h * 0.8, at[2] + r + 0.01], [r * 1.4, 0.1, 0.01]);
  if (burning) fire(k, [at[0], at[1] + h + 0.05, at[2]], r * 1.4);
}

/** A big warning panel facing you: chevrons over a dark plate, lamps at its corners. */
export function warnPanel(k: Kit, x0: number, x1: number, y: number, z: number, h = 0.5): void {
  k.box('paint', C.dark, [(x0 + x1) / 2, y, z], [x1 - x0, h + 0.1, 0.06]);
  chevrons(k, x0 + 0.05, x1 - 0.05, y, z + 0.035, h * 0.8, Math.max(4, Math.round((x1 - x0) / 0.3)));
}

// --- Heavy industry, 67 to 97 -----------------------------------------------------------

/**
 * A mining haul truck: a cab perched on the left of a deck over huge tyres, the dump body raked back
 * and full of scrap, ladders up its front. A real kind of machine, drawn plain; no film's war truck.
 */
export function haulTruck(k: Kit, box: MachineBox, b: number, rng: Rng): MachineBuilt {
  const { L: hl, W: hw, H } = box;
  const paint = pick(rng, IND_PAINTS);
  const r = H * 0.27;
  k.trim = 0.5;
  k.tint = 0.6;
  // Chassis and deck.
  k.box('paint', MACHINE.grime, [0, r * 1.05, 0], [hw * 1.2, r * 0.7, hl * 1.7]);
  k.box('paint', paint, [0, r * 1.75, -hl * 0.72], [hw * 2.0, 0.22, hl * 0.42]);
  // The dump body: a raked tub over the back two thirds, its canopy over the cab.
  const y0 = r * 1.5;
  const lift = b === 1 ? 0.35 : 0.06;
  k.frame([0, y0, hl * 0.25], [lift, 0, 0], 1, () => {
    k.side('paint', paint, [[-hl * 0.9, H * 0.62], [-hl * 0.75, 0.15], [hl * 0.7, 0.15], [hl * 0.78, H * 0.38], [hl * 0.2, H * 0.48], [-hl * 0.6, H * 0.64]], hw * 2.05);
    // Ribs down its sides; scrap heaped in it.
    for (let i = 0; i < 6; i++) for (const s of [-1, 1]) k.box('paint', dim(paint, 0.75), [s * (hw * 1.03), H * 0.25, -hl * 0.6 + i * hl * 0.26], [0.08, H * 0.42, 0.14]);
    for (let i = 0; i < 9; i++) k.box('metal', pick(k.seeds, [C.rust, C.gunmetal, FADED.rustBrown, C.steel]), [range(k.seeds, -hw * 0.8, hw * 0.8), H * 0.42 + range(k.seeds, 0, 0.35), range(k.seeds, -hl * 0.5, hl * 0.4)], [range(k.seeds, 0.3, 0.9), range(k.seeds, 0.2, 0.5), range(k.seeds, 0.4, 1.2)], [range(k.seeds, 0, 1), range(k.seeds, 0, 3), 0]);
  });
  k.tint = 0;
  // Cab up on the deck's left, a ladder zig-zagging up the front.
  k.box('paint', paint, [-hw * 0.5, r * 1.75 + 0.5, -hl * 0.78], [hw * 0.8, 0.9, 1.0]);
  k.box('metal', C.glass, [-hw * 0.5, r * 1.75 + 0.6, -hl * 0.78 - 0.51], [hw * 0.7, 0.4, 0.02]);
  k.beam('metal', C.steel, [hw * 0.6, 0.3, -hl * 0.95], [hw * 0.2, r * 1.75, -hl * 0.92], 0.06);
  // Tyres: two at the front, four (in pairs) at the back.
  for (const s of [-1, 1]) {
    wheel(k, s * (hw - 0.22), -hl * 0.6, r, 0.5, C.gunmetal);
    wheel(k, s * (hw - 0.22), hl * 0.5, r, 0.5, C.gunmetal);
    wheel(k, s * (hw - 0.75), hl * 0.5, r, 0.45, C.gunmetal);
  }
  // Its axle casings and a scrap-packed under-guard between the tyres, down to the road.
  belly(k, -hw + 0.98, hw - 0.98, -hl * 0.78, hl * 0.82, r * 1.45, MACHINE.grime);
  // Seen from behind: tail lamps, a lit number board, chevrons on the tub's lip, floods on the canopy.
  rearEnd(k, hl * 0.95, hw * 0.9, r * 1.1);
  warnPanel(k, -hw * 0.95, hw * 0.95, y0 + H * 0.3, hl * 0.25 + hl * 0.82, 0.32);
  flood(k, [hw * 0.7, r * 1.75 + 0.4, -hl * 0.5], k.roll(0.5));
  beacons(k, [-hw * 0.5, r * 1.75 + 1.02, -hl * 0.78], 0.5);
  k.tag([hw * 1.04, y0 + H * 0.3, hl * 0.1], 2.2, 0.8, 'x', Math.floor(range(k.seeds, 0, 8)));
  if (b === 2) fire(k, [0, y0 + H * 0.5, hl * 0.1], 1.2);
  k.trim = 1;
  return { top: y0 + H * 0.68, debris: paint, lightPower: 40 };
}

/**
 * A crawler crane, abandoned mid-lift: tracks, a turntable house, its lattice boom folded down along
 * the road onto a rest, the hook block hanging over the back. A real kind of machine.
 */
export function crawlerCrane(k: Kit, box: MachineBox, b: number, rng: Rng): MachineBuilt {
  const { L: hl, W: hw, H } = box;
  const paint = pick(rng, [MACHINE.safety, MACHINE.mineYellow, FADED.offWhite]);
  k.trim = 0.5;
  for (const s of [-1, 1]) track(k, s * (hw - 0.3), -hl * 0.35, hl * 0.35, 0.9, 0.6, 6);
  k.box('paint', MACHINE.grime, [0, 1.05, 0], [hw * 1.2, 0.3, hl * 0.6]);
  // Ballast slabs packed between the tracks under the carbody, and the boom dolly it was being moved on:
  // a low trailer under the boom with counterweights stacked on it up to the lattice.
  belly(k, -hw + 0.62, hw - 0.62, -hl * 0.35, hl * 0.35, 1.0, MACHINE.grime);
  belly(k, -hw * 0.8, hw * 0.8, -hl * 0.92, -hl * 0.35, 0.7, C.graphite);
  for (let i = 0; i < 3; i++) k.box('paint', dim(C.concrete, 0.85 - i * 0.06), [0, 0.95 + i * 0.4, -hl * 0.62 + (i - 1) * 0.2], [hw * 1.4, 0.36, hl * 0.32 - i * 0.3]);
  k.tint = 0.6;
  // The house, turned a little, its counterweight slabs at the back.
  k.frame([0, 1.2, 0], [0, b === 1 ? 0.25 : -0.08, 0], 1, () => {
    k.box('paint', paint, [0, 0.7, 0.4], [hw * 1.8, 1.4, 3.2]);
    for (let i = 0; i < 4; i++) k.box('paint', dim(C.concrete, 0.9 - i * 0.05), [0, 0.3 + i * 0.32, 2.3], [hw * 1.9, 0.28, 0.8]);
    k.box('paint', paint, [-hw * 0.6, 0.8, -1.4], [0.8, 1.2, 1.0]);
    k.box('metal', C.glass, [-hw * 0.6, 0.95, -1.91], [0.7, 0.6, 0.02]);
    k.tint = 0;
    warnPanel(k, -hw * 0.9, hw * 0.9, 1.0, 2.71, 0.42);
    beacons(k, [0, 1.5, 0.4], 1.4);
    // The A-frame and its pendants.
    k.beam('metal', C.steel, [-0.5, 1.4, 1.0], [0, 3.2, 0.6], 0.12);
    k.beam('metal', C.steel, [0.5, 1.4, 1.0], [0, 3.2, 0.6], 0.12);
  });
  // The boom, lying forward and down onto a timber rest beyond the cab.
  const foot: V3 = [0, 1.9, -0.6];
  const tip: V3 = [0, H * 0.55, -hl * 0.98];
  for (const s of [-1, 1]) for (const y of [0, 0.7]) k.beam('paint', paint, [foot[0] + s * 0.4, foot[1] + y, foot[2]], [tip[0] + s * 0.25, tip[1] + y * 0.6, tip[2]], 0.09);
  for (let i = 0; i <= 8; i++) {
    const t = i / 8;
    const p: V3 = [0, foot[1] + (tip[1] - foot[1]) * t + 0.35 * (1 - t * 0.4), foot[2] + (tip[2] - foot[2]) * t];
    k.beam('paint', dim(paint, 0.8), [p[0] - 0.38 + t * 0.13, p[1] - 0.35, p[2]], [p[0] + 0.38 - t * 0.13, p[1] + 0.3, p[2] + 0.2], 0.05);
  }
  k.box('paint', 0x5a3a20, [0, tip[1] * 0.5, tip[2] + 0.3], [hw * 1.6, tip[1], 0.5]);
  k.lamp([0, tip[1] + 0.5, tip[2]], 1, 0.22);
  // The hook block hangs at the back on slack ropes.
  k.cable([0, 3.4, 0.6], [0.3, 1.6, hl * 0.8], 0.6, 0.03);
  // (Idle motion: the hook block swings a little on its ropes.)
  idle(k, true, 'sway', [0.3, 1.6, hl * 0.8], [0, 0, 1], () => {
    k.box('paint', MACHINE.safety, [0.3, 1.3, hl * 0.8], [0.5, 0.6, 0.35]);
    chevrons(k, 0.08, 0.52, 1.3, hl * 0.8 + 0.18, 0.3, 3);
  });
  k.trim = 1;
  return { top: H * 0.95, debris: paint, lightPower: 36 };
}

/**
 * A road-train: a bonneted prime mover hauling three tanker trailers nose to tail along the lane, the
 * last one scorched and leaking fire. Freight, not war: no spikes, no armour, no guns.
 */
export function roadTrain(k: Kit, box: MachineBox, b: number, rng: Rng): MachineBuilt {
  const { L: hl, W: hw, H } = box;
  const paint = pick(rng, [FADED.bleachedBlue, FADED.dullRed, FADED.offWhite, FADED.cream]);
  const len = hl * 2;
  const cabLen = len * 0.2;
  const trailers = 3;
  const tlen = (len - cabLen) / trailers - 0.25;
  k.trim = 0.5;
  k.tint = 0.6;
  truckCab(k, -hl, cabLen * 0.6, hw * 1.8, H * 0.72, paint, { hazards: true });
  k.box('paint', paint, [0, H * 0.3, -hl + cabLen * 0.15], [hw * 1.4, H * 0.3, cabLen * 0.3]);
  // Bull bar and roo lights.
  k.box('metal', C.chrome, [0, H * 0.25, -hl - 0.05], [hw * 1.9, H * 0.25, 0.1]);
  for (const s of [-1, 1]) lamp(k, LX.white, [s * hw * 0.6, H * 0.42, -hl - 0.1], [0.22, 0.14, 0.04], k.failing());
  axles(k, hw * 0.95, [-hl + cabLen * 0.25, -hl + cabLen * 0.8], 0.45, 0.32);
  for (let i = 0; i < trailers; i++) {
    const z0 = -hl + cabLen + 0.25 + i * (tlen + 0.25);
    const zc = z0 + tlen / 2;
    const burnt = i === trailers - 1 && b !== 1;
    k.tint = burnt ? 0 : 0.6;
    k.put('paint', burnt ? 0x2a2420 : i % 2 ? dim(paint, 0.85) : FADED.offWhite, cylGeo(14), [0, H * 0.55, zc], [hw * 1.85 * SQ * 1.25, tlen - 0.3, H * 0.55], [Math.PI / 2, 0, 0]);
    k.tint = 0;
    k.box('paint', C.graphite, [0, H * 0.24, zc], [hw * 0.9, 0.14, tlen]);
    axles(k, hw * 0.95, [z0 + tlen * 0.62, z0 + tlen * 0.82], 0.4, 0.3);
    // A walkway and rail on top, a hazard diamond on the end.
    k.box('metal', C.steel, [0, H * 0.83, zc], [0.4, 0.04, tlen * 0.8]);
    k.box('glow', LX.reflect, [hw * 0.93, H * 0.55, zc], [0.01, 0.07, tlen * 0.85]);
    k.box('glow', LX.hazardSign, [0, H * 0.55, z0 + tlen - 0.12], [0.4, 0.4, 0.02], [0, 0, Math.PI / 4]);
    if (burnt) fire(k, [hw * 0.3, H * 0.75, zc + tlen * 0.2], 1.3);
  }
  // Under-run guards and spill skirts along the whole train, down to the road between the wheels.
  belly(k, -hw * 0.72, hw * 0.72, -hl * 0.92, hl * 0.97, H * 0.34, C.graphite);
  rearEnd(k, hl, hw * 0.9, 0.9);
  k.trim = 1;
  return { top: H * 0.86, debris: paint, lightPower: 40 };
}

/**
 * A recycling harvester (invented): a tracked hopper that chews scrap, a toothed drum at its front, a
 * conveyor climbing over its back to a bale chute, sorting lights still blinking. A city machine.
 */
export function harvester(k: Kit, box: MachineBox, b: number, rng: Rng): MachineBuilt {
  const { L: hl, W: hw, H } = box;
  const paint = pick(rng, [FADED.sage, FADED.teal, MACHINE.mineYellow, FADED.mustard]);
  k.trim = 0.5;
  for (const s of [-1, 1]) track(k, s * (hw - 0.3), -hl * 0.7, hl * 0.6, 1.0, 0.6, 7);
  // Between the tracks, down to the road: the scrap hopper's belly and its chain curtain (Ed crashed into a 97
  // that looked as if a bike could ride between its tracks).
  belly(k, -hw + 0.58, hw - 0.58, -hl * 0.7, hl * 0.62, 1.04, MACHINE.grime);
  for (let i = 0; i < 7; i++) k.box('metal', C.gunmetal, [-hw + 0.7 + i * ((hw * 2 - 1.4) / 6), 0.55, hl * 0.62 + 0.03], [0.05, 0.9, 0.05]);
  k.tint = 0.6;
  // The body: a stepped hull, high at the front, a hopper mouth over the drum.
  k.side('paint', paint, [[-hl * 0.75, 1.0], [-hl * 0.75, H * 0.85], [-hl * 0.3, H], [hl * 0.2, H], [hl * 0.35, H * 0.62], [hl * 0.65, H * 0.55], [hl * 0.65, 1.0]], hw * 1.75);
  k.tint = 0;
  // The toothed drum, low at the front, with its guard.
  k.cyl('metal', C.gunmetal, [0, 0.75, -hl * 0.88], 0.65, hw * 1.9, 'x', 14);
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    k.box('metal', C.steel, [0, 0.75 + Math.sin(a) * 0.68 * SQ, -hl * 0.88 + Math.cos(a) * 0.68], [hw * 1.8, 0.1, 0.12], [a, 0, 0]);
  }
  // The conveyor over its back to the chute, a bale of crushed cans on it.
  k.beam('metal', C.graphite, [0, H * 0.7, -hl * 0.1], [0, H * 1.1, hl * 0.9], 0.7, 0.12);
  k.box('paint', pick(k.seeds, [C.rust, FADED.bleachedBlue, FADED.dullRed]), [0, H * 0.98, hl * 0.55], [0.6, 0.5, 0.6], [0.3, 0.2, 0]);
  k.box('paint', MACHINE.grime, [0, H * 0.75, hl * 0.95], [0.9, 1.0, 0.5]);
  // Sorting lamps along its flank (green, amber, red), floods and beacons, a lit screen on the back.
  for (let i = 0; i < 6; i++) lamp(k, [L.green, L.amber, L.red][i % 3], [hw * 0.88, H * 0.7, -hl * 0.5 + i * 0.5], [0.02, 0.14, 0.2], i % 2 ? k.failing() : 0);
  flood(k, [-hw * 0.5, H + 0.2, -hl * 0.2], k.roll(0.5));
  beacons(k, [0, H + 0.12, hl * 0.1], 1.0);
  k.box('glow', L.screen, [0, H * 0.4, hl * 0.66], [hw * 1.0, 0.4, 0.02], [0, 0, 0], k.failing());
  rearEnd(k, hl * 0.65, hw * 0.88, 1.3);
  if (b === 1) fire(k, [0, H * 0.95, -hl * 0.35], 1.1);
  k.trim = 1;
  return { top: H * 1.15, debris: paint, lightPower: 34 };
}

/**
 * A bucket-wheel excavator across two lanes (the mines' giant, cut down to road size): a tracked
 * house, a long boom with its toothed wheel reaching forward, a counterweight arm out back.
 */
export function bucketWheel(k: Kit, box: MachineBox, b: number, rng: Rng): MachineBuilt {
  const { L: hl, W, H } = box;
  const { cx, hw } = spanOf(2, W);
  const paint = pick(rng, [MACHINE.mineYellow, MACHINE.safety, FADED.offWhite]);
  k.trim = 0.5;
  for (const s of [-1, 1]) track(k, cx + s * (hw - 0.5), -hl * 0.25, hl * 0.55, 1.2, 0.9, 6);
  // The lower carbody down to the road between the tracks, ballast blocks under the boom's foot.
  belly(k, cx - hw + 0.92, cx + hw - 0.92, -hl * 0.25, hl * 0.6, 1.65, MACHINE.grime);
  belly(k, cx - hw * 0.7, cx + hw * 0.7, -hl * 0.55, -hl * 0.25, 1.2, C.concrete);
  k.tint = 0.6;
  k.box('paint', MACHINE.grime, [cx, 1.4, hl * 0.15], [hw * 1.6, 0.5, hl * 0.7]);
  k.box('paint', paint, [cx, 2.6, hl * 0.2], [hw * 1.3, 1.9, hl * 0.6]);
  windows(k, cx - hw * 0.5, cx + hw * 0.5, 3.0, hl * 0.5 + 0.01, 5, 0.35);
  // The boom forward and up to the wheel.
  const foot: V3 = [cx - 0.4, 3.0, -hl * 0.1];
  const hub: V3 = [cx - 0.5, H * 0.75, -hl * 0.95];
  for (const s of [-1, 1]) k.beam('paint', paint, [foot[0] + s * 0.45, foot[1], foot[2]], [hub[0] + s * 0.3, hub[1], hub[2] + 1.0], 0.16);
  k.beam('paint', dim(paint, 0.8), [foot[0], foot[1] + 0.9, foot[2]], [hub[0], hub[1] + 0.3, hub[2] + 1.0], 0.14);
  k.tint = 0;
  // The wheel: a rim and its buckets, turned across the road, slightly tilted.
  const R = H * 0.42;
  k.frame(hub, [0, 0.25, 0], 1, () => idle(k, b !== 2, 'wheel', [0, 0, 0], [1, 0, 0], () => {
    k.put('metal', C.gunmetal, RIM, [0, 0, 0], [R, R, R], [0, Math.PI / 2, 0]);
    k.cyl('metal', C.dark, [0, 0, 0], 0.4, 0.6, 'x', 10);
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      k.box('paint', paint, [0, Math.sin(a) * R, Math.cos(a) * R], [0.7, 0.5, 0.6], [a, 0, 0]);
      for (let j = 0; j < 3; j++) k.box('metal', C.steel, [(j - 1) * 0.22, Math.sin(a) * (R + 0.32), Math.cos(a) * (R + 0.32)], [0.08, 0.2, 0.08], [a, 0, 0]);
      k.beam('metal', C.graphite, [0, 0, 0], [0, Math.sin(a) * R, Math.cos(a) * R], 0.06);
    }
  }));
  // Counterweight arm out over the back, cables to a mast.
  k.beam('paint', paint, [cx + 0.3, 3.4, hl * 0.4], [cx + 0.5, 4.2, hl * 0.95], 0.3, 0.4);
  k.box('paint', C.concrete, [cx + 0.5, 3.7, hl * 0.95], [1.4, 1.0, 0.8]);
  k.beam('metal', C.steel, [cx, 3.6, hl * 0.1], [cx, H, hl * 0.2], 0.14);
  k.cable([cx, H, hl * 0.2], hub, 0.3, 0.04);
  k.cable([cx, H, hl * 0.2], [cx + 0.5, 4.2, hl * 0.95], 0.2, 0.04);
  k.lamp([cx, H + 0.2, hl * 0.2], 1, 0.24);
  warnPanel(k, cx - 0.8 + 0.5, cx + 0.8 + 0.5, 3.7, hl * 0.95 + 0.41, 0.6);
  flood(k, [cx + hw * 0.6, 3.7, hl * 0.5 + 0.1], k.roll(0.4));
  if (b === 1) fire(k, [cx - hw * 0.4, 1.9, hl * 0.3], 1.2);
  k.tag([cx + hw * 0.66, 2.4, hl * 0.2], 2.4, 0.9, 'x', Math.floor(range(k.seeds, 0, 8)));
  k.trim = 1;
  return { top: H, debris: paint, lightPower: 44 };
}

/**
 * A tunnel borer on its transporter across two lanes: the round cutter head (discs and spokes) facing
 * away, the long shield behind it, segment cars and a site cabin at the back. A real kind of machine.
 */
export function tunnelBorer(k: Kit, box: MachineBox, b: number, rng: Rng): MachineBuilt {
  const { L: hl, W, H } = box;
  const { cx, hw } = spanOf(2, W);
  const paint = pick(rng, [MACHINE.safety, FADED.bleachedBlue, MACHINE.mineYellow]);
  const R = Math.min(H * 0.48, hw * 0.95);
  k.trim = 0.5;
  // The transporter: a low bed on many small wheels.
  k.box('paint', C.graphite, [cx, 0.5, 0], [hw * 1.9, 0.4, hl * 1.9]);
  for (let i = 0; i < 7; i++) axles(k, hw * 0.98, [-hl * 0.85 + i * hl * 0.28], 0.3, 0.3);
  k.tint = 0.6;
  // The shield: a long cylinder lying along the road on the bed.
  k.put('paint', paint, cylGeo(18), [cx, 0.7 + R, -hl * 0.15], [R * 2 * 1.0, hl * 1.3, R * 2 * SQ], [Math.PI / 2, 0, 0]);
  for (let i = 0; i < 4; i++) k.put('paint', dim(paint, 0.7), cylGeo(18), [cx, 0.7 + R, -hl * 0.7 + i * hl * 0.4], [R * 2.04, 0.12, R * 2.04 * SQ], [Math.PI / 2, 0, 0]);
  k.tint = 0;
  // The cutter head at the far end, its discs and spokes.
  k.put('metal', C.gunmetal, cylGeo(20), [cx, 0.7 + R, -hl * 0.82], [R * 2.1, 0.4, R * 2.1 * SQ], [Math.PI / 2, 0, 0]);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + (b ? 0.3 : 0);
    k.beam('metal', C.steel, [cx, 0.7 + R, -hl * 0.86], [cx + Math.cos(a) * R, 0.7 + R + Math.sin(a) * R * SQ, -hl * 0.86], 0.18, 0.1);
  }
  // The back: segment cars with stacked rings, a cabin with lit windows, beacons and chevrons.
  for (let i = 0; i < 2; i++) for (let j = 0; j < 3; j++) k.box('paint', C.concrete, [cx + (i - 0.5) * hw * 0.9, 0.95 + j * 0.32, hl * 0.6], [hw * 0.8, 0.28, 1.6]);
  k.box('paint', FADED.offWhite, [cx, 1.5, hl * 0.88], [hw * 1.6, 1.6, 0.4]);
  windows(k, cx - hw * 0.7, cx + hw * 0.7, 1.7, hl * 0.88 + 0.21, 4, 0.4);
  warnPanel(k, cx - hw * 0.9, cx + hw * 0.9, 0.55, hl * 0.95 + 0.04, 0.3);
  beacons(k, [cx, 2.42, hl * 0.88], hw * 1.2);
  k.box('glow', LX.reflect, [cx + R + 0.02, 0.7 + R, -hl * 0.15], [0.01, 0.1, hl * 1.1]);
  flood(k, [cx - hw * 0.6, 0.7 + R * 2 + 0.3, hl * 0.2], k.roll(0.5));
  k.tag([cx - R - 0.02, 0.7 + R, 0], 2.6, 1.0, '-x', Math.floor(range(k.seeds, 0, 8)));
  k.trim = 1;
  return { top: 0.7 + R * 2 * SQ + 0.4, debris: paint, lightPower: 40 };
}

// --- War machines, 101 to 139 -------------------------------------------------------------

/**
 * A hover tank (invented): a flat six-sided hull on a skirt, lift fans open in its deck, a low
 * wedge turret and a short thick gun; a cold glow leaks from under the skirt. Not a sleek
 * fin-tailed skimmer: a heavy slab that floats, scuffed and patched.
 */
export function hoverTank(k: Kit, box: MachineBox, b: number, rng: Rng): MachineBuilt {
  const { L: hl, W: hw, H } = box;
  const paint = pick(rng, WAR_PAINTS);
  const lift = 0.35;
  k.trim = 0.5;
  // The glow under the skirt, on the road, and the skirt itself.
  lamp(k, PLASMA.clone().multiplyScalar(1.6), [0, 0.03, 0], [hw * 1.6, 0.04, hl * 1.4], b === 1 ? k.failing() : 0);
  k.section('paint', C.rubber, [[-hw, lift], [-hw * 0.9, lift + 0.4], [hw * 0.9, lift + 0.4], [hw, lift]], -hl * 0.85, hl * 0.85);
  k.tint = 0.6;
  // The hull: a hexagon in plan, wedged at both ends.
  k.side('paint', paint, [[-hl, lift + 0.5], [-hl * 0.7, lift + 1.3], [hl * 0.75, lift + 1.3], [hl, lift + 0.7], [hl * 0.85, lift + 0.4], [-hl * 0.85, lift + 0.4]], hw * 1.9);
  // Lift fans: two open rings in the deck either side.
  for (const z of [-hl * 0.45, hl * 0.45]) for (const s of [-1, 1]) {
    k.put('metal', C.dark, cylGeo(14), [s * hw * 0.5, lift + 1.31, z], [0.9 * SQ * 1.3, 0.04, 0.9]);
    k.put('glow', PLASMA, cylGeo(14), [s * hw * 0.5, lift + 1.3, z], [0.7 * SQ * 1.3, 0.04, 0.7], [0, 0, 0], k.failing());
  }
  // The turret, a low wedge set back, the gun short and thick.
  // (Idle motion: the turret traverses unless it burns.)
  idle(k, b !== 2, 'traverse', [0, lift + 1.3, 0], null, () => {
    k.side('paint', dim(paint, 0.85), [[-1.2, lift + 1.3], [-0.6, lift + 1.95], [1.0, lift + 1.95], [1.3, lift + 1.3]], hw * 1.2);
    k.tint = 0;
    k.put('metal', C.gunmetal, cylGeo(10), [0, lift + 1.65, -2.6], [0.32 * SQ, 2.8, 0.32], [Math.PI / 2, 0, 0]);
    k.put('metal', C.dark, cylGeo(10), [0, lift + 1.65, -4.0], [0.4 * SQ, 0.5, 0.4], [Math.PI / 2, 0, 0]);
  });
  // Patches, a reflective band all round, beacons, a sensor mast.
  k.box('glow', LX.reflect, [hw * 0.96, lift + 0.85, 0], [0.01, 0.07, hl * 1.4]);
  k.box('glow', LX.reflect, [-hw * 0.96, lift + 0.85, 0], [0.01, 0.07, hl * 1.4]);
  chevrons(k, -hw * 0.8, hw * 0.8, lift + 0.6, hl * 0.86, 0.22, 6);
  beacons(k, [0, lift + 2.05, 0.3], 0.8);
  k.beam('metal', C.steel, [0.6, lift + 1.95, 0.9], [0.7, H, 1.0], 0.05);
  lamp(k, L.red, [0.7, H + 0.05, 1.0], [0.1, 0.1, 0.1], k.failing());
  k.tag([hw * 0.97, lift + 1.0, -hl * 0.3], 1.8, 0.4, 'x', Math.floor(range(k.seeds, 0, 8)));
  if (b === 2) fire(k, [-hw * 0.5, lift + 1.3, hl * 0.45], 0.9);
  k.trim = 1;
  return { top: H, debris: paint, light: PLASMA.clone(), lightPower: 34 };
}

/** One jointed leg from a hip to a foot, through a knee raised above and outside both, with a pad at the foot. */
function leg(k: Kit, colour: number, hip: V3, knee: V3, foot: V3, thick: number): void {
  k.beam('paint', colour, hip, knee, thick, thick * 1.2);
  k.beam('paint', dim(colour, 0.8), knee, foot, thick * 0.8, thick);
  k.cyl('metal', C.gunmetal, knee, thick * 0.7, thick * 1.3, 'z', 10);
  k.box('paint', C.dark, [foot[0], 0.08, foot[2]], [thick * 2.2, 0.16, thick * 2.2]);
  k.beam('metal', C.chrome, [(hip[0] + knee[0]) / 2, (hip[1] + knee[1]) / 2 - thick, hip[2]], [knee[0], knee[1] - thick * 1.5, knee[2]], thick * 0.25);
}

/**
 * A spider tank, from the walking excavators that climb ditches: a square chassis on six jointed
 * legs, knees high, a boxy gun house on top. Not a round pod with big eyes, nor a sleek robot: a
 * construction machine taken to war, hydraulic rams showing.
 */
export function spiderTank(k: Kit, box: MachineBox, b: number, rng: Rng): MachineBuilt {
  const { L: hl, W: hw, H } = box;
  const paint = pick(rng, WAR_PAINTS);
  const body = H * 0.48;
  k.trim = 0.5;
  k.tint = 0.6;
  // Six legs splayed along the road (a lane leaves little room across): front pair reaching forward, back pair
  // back, knees high above the body.
  for (let i = 0; i < 3; i++) for (const s of [-1, 1]) {
    const z = (i - 1) * hl * 0.42;
    const out = (i - 1) * hl * 0.32;
    const broken = b === 1 && i === 2 && s > 0;
    // Knees high and wide over the lanes beside it (Ed, 2026-12-08: above the ground it need not keep to its lane),
    // feet back in its own lane.
    const knee: V3 = [s * hw * 1.9, body + 1.7, z + out * 0.6];
    const foot: V3 = broken ? [s * hw * 0.8, 0.25, z + out + 0.8] : [s * hw * 0.82, 0, z + out * 1.5];
    // (Idle motion: each leg shifts its weight in turn, unless it is the broken one or the machine burns.)
    idle(k, !broken && b !== 2, 'stride', [s * hw * 0.5, body + 0.1, z], [1, 0, 0], () => leg(k, paint, [s * hw * 0.5, body + 0.1, z], knee, foot, 0.24), ((i + (s > 0 ? 1 : 0)) % 2) * 0.5 + i * 0.08);
  }
  // The chassis and the gun house on a ring; slung under the chassis to the road, its armoured ammunition
  // pod and the dozer blade it digs in with, so the lane reads blocked between the legs.
  k.box('paint', dim(paint, 0.85), [0, body, 0], [hw * 1.2, 0.7, hl * 1.4]);
  belly(k, -hw * 0.62, hw * 0.62, -hl * 0.52, hl * 0.58, body - 0.2, dim(paint, 0.6).getHex());
  k.box('metal', C.gunmetal, [0, 0.45, -hl * 0.56], [hw * 1.5, 0.8, 0.18], [0.2, 0, 0]);
  k.cyl('metal', C.gunmetal, [0, body + 0.4, 0.2], 1.0, 0.2, 'y', 14);
  // (Idle motion: the gun house traverses on its ring.)
  idle(k, b !== 2, 'traverse', [0, body + 0.4, 0.2], null, () => {
    k.box('paint', paint, [0, body + 0.9, 0.2], [hw * 1.8, 0.9, 2.8]);
    k.tint = 0;
    for (const s of [-1, 1]) k.put('metal', C.gunmetal, cylGeo(10), [s * 0.3, body + 1.0, -2.4], [0.18 * SQ, 2.6, 0.18], [Math.PI / 2, 0, 0]);
    k.box('metal', C.glass, [0, body + 1.05, -1.21], [hw * 0.9, 0.25, 0.02]);
  });
  // Floods on the house, beacons, chevrons on its back, reflective tape round the legs' knees.
  flood(k, [-hw * 0.4, body + 1.5, -1.0], k.roll(0.4));
  beacons(k, [0, body + 1.45, 1.2], 0.9);
  warnPanel(k, -hw * 0.6, hw * 0.6, body + 0.9, 1.61, 0.4);
  rearEnd(k, hl * 0.7, hw * 0.6, body - 0.1);
  k.tag([hw * 0.66, body + 0.95, 0.3], 1.6, 0.5, 'x', Math.floor(range(k.seeds, 0, 8)));
  if (b === 2) fire(k, [0, body + 1.35, 1.0], 0.8);
  k.trim = 1;
  return { top: body + 1.6, debris: paint, lightPower: 30 };
}

/**
 * A two-legged walker, a militarised load carrier: a wide flat cargo deck on two forward-kneed legs
 * (knees bend like ours, not backwards like a bird's), no head, a mast of sensors and a crate of
 * rockets on the deck. Squat and broad rather than a cockpit on stilts.
 */
export function walker(k: Kit, box: MachineBox, b: number, rng: Rng): MachineBuilt {
  const { L: hl, W: hw, H } = box;
  const paint = pick(rng, WAR_PAINTS);
  const deck = H * 0.62;
  k.trim = 0.5;
  k.tint = 0.6;
  // Mid-stride: one foot forward, one back.
  const stride = b === 1 ? 0.4 : 1.2;
  for (const s of [-1, 1]) {
    const z = s * stride;
    // Its feet one ahead of the other in its lane (Ed, 2026-12-08: "two feet standing parallel to the lane"), its
    // deck reaching out over the lanes beside it.
    const hip: V3 = [s * hw * 0.4, deck - 0.3, 0];
    const knee: V3 = [s * hw * 0.5, deck * 0.5, z - 0.9];
    const foot: V3 = [s * hw * 0.35, 0.15, z];
    // (Idle motion: the legs shift its weight from one to the other.)
    idle(k, b !== 2, 'stride', hip, [1, 0, 0], () => {
      k.beam('paint', paint, hip, knee, 0.5, 0.6);
      k.beam('paint', dim(paint, 0.8), knee, foot, 0.42, 0.5);
      k.cyl('metal', C.gunmetal, knee, 0.36, 0.62, 'x', 12);
      k.cyl('metal', C.gunmetal, hip, 0.4, 0.62, 'x', 12);
      k.side('paint', C.dark, [[z - 1.0, 0], [z - 0.8, 0.3], [z + 0.6, 0.3], [z + 0.8, 0]], 0.7, foot[0]);
      k.beam('metal', C.chrome, [hip[0] + s * 0.32, hip[1] - 0.4, 0.2], [knee[0] + s * 0.32, knee[1] + 0.3, knee[2] + 0.3], 0.12);
      k.box('glow', LX.reflect, [knee[0] + s * 0.32, knee[1], knee[2]], [0.01, 0.4, 0.4]);
    }, s > 0 ? 0.5 : 0);
  }
  // Hung under the deck between the legs, down to the road: its armoured cargo pod (Ed: nothing to ride between).
  belly(k, -hw * 0.46, hw * 0.46, -hl * 0.42, hl * 0.42, deck - 0.15, dim(paint, 0.65).getHex());
  k.box('paint', C.olive, [0, deck * 0.5, hl * 0.43], [hw * 0.7, deck * 0.5, 0.05]);
  // The deck: a wide shallow slab with skirts, lamps under it.
  k.side('paint', paint, [[-hl * 0.55, deck], [-hl * 0.45, deck + 0.7], [hl * 0.55, deck + 0.7], [hl * 0.6, deck + 0.2], [hl * 0.5, deck - 0.2], [-hl * 0.5, deck - 0.2]], hw * 3.4);
  k.tint = 0;
  // A rocket crate, a sensor mast, a gun under the nose.
  k.box('paint', C.olive, [-hw * 0.9, deck + 1.2, 0.4], [hw * 1.2, 1.0, 2.0]);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) k.cyl('metal', C.dark, [-hw * 0.9 + (i - 1) * 0.35, deck + 1.0 + j * 0.4, -0.61], 0.11, 0.02, 'z', 8);
  k.beam('metal', C.steel, [hw * 1.2, deck + 0.7, 1.0], [hw * 1.2, H, 1.0], 0.08);
  idle(k, b !== 2, 'spin', [hw * 1.2, H, 1.0], null, () => {
    k.box('metal', C.dark, [hw * 1.2, H, 1.0], [0.4, 0.2, 0.3]);
    lamp(k, L.red, [hw * 1.2, H + 0.12, 1.0], [0.1, 0.1, 0.1], k.failing());
  });
  k.put('metal', C.gunmetal, cylGeo(10), [0, deck - 0.4, -hl * 0.6], [0.2 * SQ, 1.8, 0.2], [Math.PI / 2, 0, 0]);
  for (const s of [-1, 1]) lamp(k, LX.white, [s * hw * 1.2, deck - 0.22, -hl * 0.5], [0.3, 0.06, 0.3], k.failing());
  warnPanel(k, -hw * 1.5, hw * 1.5, deck + 0.25, hl * 0.56, 0.36);
  beacons(k, [0, deck + 0.8, hl * 0.4], hw * 2.6);
  k.tag([hw * 0.96, deck + 0.3, -0.5], 1.8, 0.5, 'x', Math.floor(range(k.seeds, 0, 8)));
  if (b === 2) fire(k, [-hw * 0.3, deck + 1.7, 0.6], 0.9);
  k.trim = 1;
  return { top: H, debris: paint, lightPower: 30 };
}

/**
 * A missile carrier: an eight-wheeled cab-forward truck, its canister raised at an angle on the
 * erector, stabiliser legs down, a sealed crew box. A real kind of machine; the canister's warning
 * bands catch the light.
 */
export function missileCarrier(k: Kit, box: MachineBox, b: number, rng: Rng): MachineBuilt {
  const { L: hl, W: hw, H } = box;
  const paint = pick(rng, WAR_PAINTS);
  k.trim = 0.5;
  k.tint = 0.6;
  truckCab(k, -hl, 2.0, hw * 1.9, H * 0.42, paint, { hazards: true });
  k.box('paint', C.graphite, [0, 0.6, 0.6], [hw * 1.5, 0.35, hl * 1.7]);
  axles(k, hw, [-hl + 0.9, -hl + 2.1, hl - 2.4, hl - 1.2], 0.48, 0.34);
  belly(k, -hw + 0.38, hw - 0.38, -hl * 0.95, hl * 0.97, 0.6);
  // The erector: a canister raised at an angle over the back, pivoting near the tail.
  const raise = b === 1 ? 0.12 : 0.42;
  k.frame([0, 1.0, hl * 0.85], [raise, 0, 0], 1, () => {
    k.put('paint', paint, cylGeo(16), [0, 0.75, -hl * 0.8], [1.3 * SQ * 1.3, hl * 1.6, 1.3], [Math.PI / 2, 0, 0]);
    k.tint = 0;
    for (let i = 0; i < 3; i++) k.put('glow', i === 1 ? LX.reflectRed : LX.reflect, cylGeo(16), [0, 0.75, -hl * 1.4 + i * hl * 0.5], [1.34 * SQ * 1.3, 0.1, 1.34], [Math.PI / 2, 0, 0]);
    k.put('metal', C.dark, cylGeo(16), [0, 0.75, -hl * 1.6], [1.25 * SQ * 1.3, 0.05, 1.25], [Math.PI / 2, 0, 0]);
    k.tint = 0.6;
  });
  k.tint = 0;
  // Rams under it, stabiliser legs, a crew box, beacons, a scorch where it misfired (or a fire).
  k.beam('metal', C.chrome, [0, 0.8, -hl * 0.1], [0, 1.0 + Math.sin(raise) * hl * 0.9, hl * 0.85 - Math.cos(raise) * hl * 0.9], 0.14);
  for (const s of [-1, 1]) for (const z of [-hl * 0.25, hl * 0.8]) k.beam('metal', C.gunmetal, [s * hw * 0.8, 0.7, z], [s * hw * 1.0, 0.05, z], 0.14);
  k.box('paint', C.olive, [0, 1.0, -hl * 0.35], [hw * 1.4, 0.8, 1.2]);
  rearEnd(k, hl, hw * 0.9, 0.9);
  beacons(k, [0, H * 0.44, -hl + 0.6], hw * 1.4);
  if (b === 2) fire(k, [0, 1.0, hl * 0.4], 1.0);
  k.trim = 1;
  return { top: 1.0 + Math.sin(raise) * hl * 1.6 + 1.0, debris: paint, lightPower: 30 };
}

/**
 * A super-heavy tank across two lanes: a low wedge hull on four separate track units (two each side,
 * like a bridge-layer's running gear), one long turret set to the rear with a very long gun, side
 * skirts hung with spare track. One gun, no side turrets bristling with guns.
 */
export function superTank(k: Kit, box: MachineBox, b: number, rng: Rng): MachineBuilt {
  const { L: hl, W, H } = box;
  const { cx, hw } = spanOf(2, W);
  const paint = pick(rng, WAR_PAINTS);
  k.trim = 0.5;
  for (const s of [-1, 1]) for (const zz of [[-hl * 0.95, -hl * 0.05], [hl * 0.05, hl * 0.95]]) track(k, cx + s * (hw - 0.45), zz[0], zz[1], 1.1, 0.8, 5);
  // Belly armour down to the road between the track units, across both lanes.
  belly(k, cx - hw + 0.84, cx + hw - 0.84, -hl * 0.95, hl * 0.97, 1.1);
  k.tint = 0.6;
  k.side('paint', paint, [[-hl, 1.2], [-hl * 0.8, H * 0.52], [hl * 0.9, H * 0.55], [hl, H * 0.4], [hl, 1.0], [-hl * 0.9, 1.0]], hw * 1.5, cx);
  for (const s of [-1, 1]) k.box('paint', dim(paint, 0.8), [cx + s * hw * 0.8, H * 0.38, 0], [0.12, 0.7, hl * 1.7]);
  // The turret, set back, its gun reaching beyond the bow.
  // (Idle motion: the turret traverses and the gun lifts, unless it burns.)
  idle(k, b !== 2, 'traverse', [cx, H * 0.55, hl * 0.3], null, () => k.frame([cx, H * 0.55, hl * 0.3], [0, b === 1 ? 0.3 : 0, 0], 1, () => {
    k.side('paint', dim(paint, 0.9), [[-2.2, 0], [-1.6, 1.1], [2.0, 1.1], [2.4, 0]], hw * 1.0);
    k.tint = 0;
    idle(k, b !== 2, 'lift', [0, 0.6, -2.2], [1, 0, 0], () => {
      k.put('metal', C.gunmetal, cylGeo(12), [0, 0.6, -2.2 - hl * 0.55], [0.36 * SQ, hl * 1.1, 0.36], [Math.PI / 2 - 0.04, 0, 0]);
      k.put('metal', C.dark, cylGeo(12), [0, 0.6 + 0.04 * hl * 0.55, -2.2 - hl * 1.1], [0.5 * SQ, 0.8, 0.5], [Math.PI / 2 - 0.04, 0, 0]);
    });
    k.box('metal', C.gunmetal, [hw * 0.3, 1.25, 0.8], [0.6, 0.3, 0.6]);
    beacons(k, [0, 1.25, 1.6], hw * 0.8);
    flood(k, [-hw * 0.35, 1.3, -1.0], k.roll(0.4));
    k.tint = 0.6;
  }));
  k.tint = 0;
  // Spare track links on the skirts, chevrons and lamps across the back, stencils.
  for (const s of [-1, 1]) for (let i = 0; i < 5; i++) k.box('paint', C.graphite, [cx + s * (hw * 0.8 + 0.08), H * 0.36, -hl * 0.6 + i * 0.6], [0.06, 0.5, 0.5]);
  for (const s of [-1, 1]) k.box('glow', LX.reflect, [cx + s * (hw * 0.8 + 0.07), H * 0.18, 0], [0.01, 0.07, hl * 1.6]);
  rearEnd(k, hl + 0.01, hw * 0.7, H * 0.32);
  k.tag([cx + hw * 0.87, H * 0.4, hl * 0.4], 2.0, 0.5, 'x', Math.floor(range(k.seeds, 0, 8)));
  if (b === 2) fire(k, [cx - hw * 0.4, H * 0.55, hl * 0.8], 1.2);
  k.trim = 1;
  return { top: H * 0.55 + 1.4, debris: paint, lightPower: 36 };
}

/**
 * Self-propelled artillery across two lanes: a tracked hull with a tall boxy gun house at the back,
 * the barrel elevated high, the spade dug in, shell crates stacked by it. A real kind of machine.
 */
export function artillery(k: Kit, box: MachineBox, b: number, rng: Rng): MachineBuilt {
  const { L: hl, W } = box;
  const { cx, hw } = spanOf(2, W);
  const paint = pick(rng, WAR_PAINTS);
  k.trim = 0.5;
  for (const s of [-1, 1]) track(k, cx + s * (hw - 0.6), -hl * 0.9, hl * 0.8, 1.1, 0.9, 7);
  belly(k, cx - hw + 1.04, cx + hw - 1.04, -hl * 0.9, hl * 0.82, 1.1);
  k.tint = 0.6;
  k.side('paint', paint, [[-hl * 0.95, 1.1], [-hl * 0.75, 2.0], [hl * 0.8, 2.0], [hl * 0.8, 1.0], [-hl * 0.85, 1.0]], hw * 1.5, cx);
  k.box('paint', dim(paint, 0.9), [cx, 3.1, hl * 0.35], [hw * 1.3, 2.2, hl * 0.8]);
  k.tint = 0;
  // The barrel, raised high over the front, a muzzle brake at its end.
  const elev = b === 1 ? 0.35 : 0.7;
  const blen = hl * 1.5;
  const base: V3 = [cx, 3.2, hl * 0.0];
  const mid: V3 = [cx, base[1] + Math.sin(elev) * blen * 0.5, base[2] - Math.cos(elev) * blen * 0.5];
  // A cylinder stands along y: turned back by (90 degrees - elevation) about x it points forward (-z) and up.
  // (Idle motion: the barrel works up and down a little.)
  idle(k, b !== 2, 'lift', base, [1, 0, 0], () => {
    k.put('metal', C.gunmetal, cylGeo(12), mid, [0.34 * SQ, blen, 0.34], [-(Math.PI / 2 - elev), 0, 0]);
    k.box('metal', C.dark, [cx, base[1] + Math.sin(elev) * blen, base[2] - Math.cos(elev) * blen], [0.6, 0.4, 0.5], [-elev, 0, 0]);
  });
  // The spade at the back, dug in; shell crates; lamps, chevrons, beacons.
  k.beam('metal', C.gunmetal, [cx, 1.2, hl * 0.8], [cx, 0.05, hl * 1.0], 0.12, hw * 1.6);
  for (let i = 0; i < 4; i++) k.box('paint', C.olive, [cx + hw * 0.55 - (i % 2) * 0.6, 2.25 + Math.floor(i / 2) * 0.3, -hl * 0.4], [0.5, 0.28, 0.8]);
  warnPanel(k, cx - hw * 0.6, cx + hw * 0.6, 3.2, hl * 0.76, 0.5);
  beacons(k, [cx, 4.3, hl * 0.6], hw * 1.0);
  for (const s of [-1, 1]) k.box('glow', LX.reflect, [cx + s * hw * 0.66, 3.0, hl * 0.35], [0.01, 0.08, hl * 0.6]);
  flood(k, [cx + hw * 0.4, 4.3, -hl * 0.05], k.roll(0.4));
  k.tag([cx - hw * 0.66, 3.0, hl * 0.3], 2.0, 0.8, '-x', Math.floor(range(k.seeds, 0, 8)));
  if (b === 2) fire(k, [cx + hw * 0.3, 2.1, -hl * 0.6], 1.0);
  k.trim = 1;
  return { top: Math.max(4.4, base[1] + Math.sin(elev) * blen + 0.3), debris: paint, lightPower: 34 };
}

// --- Titans, 149 to 199 ----------------------------------------------------------------------

/**
 * A war mech (invented): hunched, headless, a slab of a torso with a bank of floodlights where a head
 * would be, mismatched arms (a cannon pod on one, a demolition claw on the other), thick legs with
 * pistons, plates missing. Not a bright heroic robot, nor a skull-faced one: a rusting demolition
 * machine that was armed. `scale` grows it (two lanes: striding over both).
 */
export function warMech(k: Kit, H: number, b: number, rng: Rng, stride = 0.5, cx = 0, inline = false): MachineBuilt {
  const paint = pick(rng, TITAN_PAINTS);
  const s0 = H / 12;
  const hip = H * 0.5;
  k.trim = 0.5;
  k.tint = 0.6;
  for (const s of [-1, 1]) {
    // In one lane (`inline`; Ed, 2026-12-08: "two feet standing parallel to the lane") its feet stand one ahead of the
    // other within the lane, its body and arms reaching out over the lanes beside it, high above the road.
    const x = inline ? cx + s * 0.3 * s0 : cx + s * (1.0 * s0 + stride);
    const z = inline ? s * 1.7 * s0 : s * 0.8 * s0;
    const foot: V3 = [x, 0.3 * s0, z - 0.4 * s0];
    const knee: V3 = [x + s * (inline ? 0.1 : 0.2) * s0, hip * 0.5, z - 1.4 * s0];
    const hp: V3 = [cx + s * (inline ? 0.55 : 1.0) * s0, hip, inline ? s * 0.7 * s0 : 0];
    // (Idle motion: its legs shift its weight, one then the other.)
    idle(k, b !== 2, 'stride', hp, [1, 0, 0], () => {
      k.beam('paint', paint, hp, knee, 0.9 * s0, 1.1 * s0);
      k.beam('paint', dim(paint, 0.8), knee, foot, 0.8 * s0, 1.0 * s0);
      k.cyl('metal', C.gunmetal, knee, 0.6 * s0, 1.1 * s0, 'x', 12);
      k.side('paint', C.dark, [[z - 1.8 * s0, 0], [z - 1.4 * s0, 0.6 * s0], [z + 0.8 * s0, 0.6 * s0], [z + 1.2 * s0, 0]], (inline ? 0.9 : 1.3) * s0, x);
      k.beam('metal', C.chrome, [hp[0] + s * 0.5 * s0, hip - 0.6 * s0, 0.3 * s0], [knee[0] + s * 0.5 * s0, knee[1] + 0.4 * s0, knee[2] + 0.4 * s0], 0.18 * s0);
      k.box('glow', LX.reflect, [knee[0] + s * 0.56 * s0, knee[1], knee[2]], [0.01, 0.6 * s0, 0.6 * s0]);
    }, s > 0 ? 0.5 : 0);
  }
  // The pelvis and a hunched torso, leaning forward. From the pelvis to the road between the legs hangs its
  // armoured apron, over a heap of the rubble it stands in, so there is no way between its legs.
  k.box('paint', C.gunmetal, [cx, hip + 0.3 * s0, 0], [2.6 * s0, 1.0 * s0, 1.6 * s0]);
  k.box('paint', dim(paint, 0.7), [cx, hip * 0.5, 0.75 * s0], [(2.0 * s0 + stride * 2) * 1.05, hip, 0.35 * s0]);
  k.box('glow', LX.reflect, [cx, hip * 0.25, 0.93 * s0 + 0.01], [(2.0 * s0 + stride * 2) * 0.8, 0.07, 0.01]);
  k.side('paint', C.concrete, [[-1.6 * s0, 0], [-0.9 * s0, 0.9 * s0], [0.4 * s0, 1.1 * s0], [1.4 * s0, 0]], (2.0 * s0 + stride * 2) * 1.1, cx);
  // (Idle motion: the torso twists on its pelvis, unless it burns.)
  idle(k, b !== 2, 'twist', [cx, hip + 0.6 * s0, 0], null, () => k.frame([cx, hip + 0.6 * s0, 0], [-0.25, 0, 0], 1, () => {
    k.side('paint', paint, [[1.3 * s0, 0], [1.6 * s0, 2.2 * s0], [1.1 * s0, 4.2 * s0], [-1.4 * s0, 4.4 * s0], [-1.8 * s0, 2.4 * s0], [-1.2 * s0, 0]], 3.4 * s0, 0);
    k.side('paint', dim(paint, 0.7), [[1.0 * s0, 3.6 * s0], [0.8 * s0, 4.5 * s0], [-1.2 * s0, 4.6 * s0], [-1.3 * s0, 3.6 * s0]], 2.4 * s0, 0);
    k.tint = 0;
    // The flood bank where a head would be, an exhaust stack, a hatch, scrawl.
    for (let i = 0; i < 4; i++) flood(k, [(-0.9 + i * 0.6) * s0, 4.75 * s0, -0.6 * s0], i === 2 || k.roll(0.25));
    stack(k, [-1.0 * s0, 4.4 * s0, 1.0 * s0], 0.25 * s0, 1.6 * s0, b === 2);
    k.box('metal', C.dark, [0, 2.6 * s0, 1.62 * s0], [1.2 * s0, 1.0 * s0, 0.05]);
    chevrons(k, -1.2 * s0, 1.2 * s0, 1.1 * s0, 1.25 * s0, 0.4 * s0, 6);
    k.tag([1.71 * s0, 2.4 * s0, 0], 2.4 * s0, 1.2 * s0, 'x', Math.floor(range(k.seeds, 0, 8)));
    k.tint = 0.6;
    // Arms: a cannon pod (right), a demolition claw (left), both hanging heavy.
    for (const s of [-1, 1]) {
      // In one lane its arms spread wide over the lanes beside it, held well above a bike.
      const sh: V3 = [s * (inline ? 2.3 : 2.1) * s0, 3.6 * s0, 0];
      const el: V3 = [s * (inline ? 3.4 : 2.4) * s0, (inline ? 2.4 : 1.6) * s0, -0.8 * s0];
      k.box('paint', paint, sh, [1.0 * s0, 1.2 * s0, 1.6 * s0]);
      k.beam('paint', C.gunmetal, sh, el, 0.55 * s0, 0.6 * s0);
      if (s > 0) {
        k.box('paint', dim(paint, 0.85), [el[0], el[1] - 0.2 * s0, el[2] - 0.6 * s0], [1.1 * s0, 1.0 * s0, 2.2 * s0]);
        k.tint = 0;
        for (const dx of [-0.25, 0.25]) for (const dy of [-0.25, 0.25]) k.cyl('metal', C.dark, [el[0] + dx * s0, el[1] - 0.2 * s0 + dy * s0, el[2] - 2.1 * s0], 0.16 * s0, 0.8 * s0, 'z', 8);
        lamp(k, L.red, [el[0], el[1] + 0.35 * s0, el[2] - 1.72 * s0], [0.6 * s0, 0.08 * s0, 0.02], k.failing());
        k.tint = 0.6;
      } else {
        k.beam('paint', C.gunmetal, el, [el[0], el[1] - 1.0 * s0, el[2] - 0.6 * s0], 0.4 * s0, 0.5 * s0);
        for (const dz of [-1, 1]) k.beam('metal', C.steel, [el[0], el[1] - 1.0 * s0, el[2] - 0.6 * s0], [el[0] + 0.2 * s0, el[1] - 1.9 * s0, el[2] - 0.6 * s0 + dz * 0.5 * s0], 0.18 * s0, 0.25 * s0);
      }
    }
  }));
  k.tint = 0;
  beacons(k, [cx, hip + 0.85 * s0, 0.82 * s0], 2.0 * s0, 0.24);
  k.trim = 1;
  return { top: H, debris: paint, lightPower: 50 };
}

/**
 * A felled titan lying across the road (invented): the war mech's kind, long dead, face down, its
 * back plates torn open on a lit, burning reactor, an arm flung forward, cables spilling. `lanes`
 * wide; lies along the road, its shoulders across the lanes.
 */
export function felledTitan(k: Kit, box: MachineBox, lanes: 2 | 3, b: number, rng: Rng): MachineBuilt {
  const { L: hl, W, H } = box;
  const { cx, hw } = spanOf(lanes, W);
  const paint = pick(rng, TITAN_PAINTS);
  const t = Math.min(H * 0.42, hw * 0.55);
  const X = (x: number): number => cx + x * hw;
  k.trim = 0.5;
  k.tint = 0.6;
  // Shoulders broad across the road at the far end, the chest narrowing to the waist: lying face down, back up.
  const torso: [number, number][] = [[-0.55, 0], [-0.62, t * 0.6], [-0.42, t], [0.42, t], [0.62, t * 0.6], [0.55, 0]];
  k.section('paint', paint, torso.map(([x, y]) => [X(x), y] as [number, number]), -hl * 0.72, -hl * 0.38);
  k.section('paint', dim(paint, 0.85), torso.map(([x, y]) => [X(x * 0.72), y * 0.9] as [number, number]), -hl * 0.38, -hl * 0.05);
  // Pauldrons, round and dented, one torn half off.
  for (const s of [-1, 1]) {
    k.put('paint', dim(paint, 0.75), cylGeo(12), [X(s * 0.62), t * 0.75, -hl * 0.58], [hw * 0.42, hl * 0.3, t * 1.2 * SQ], [Math.PI / 2, 0, s * 0.2]);
    k.box('glow', LX.reflect, [X(s * 0.62), t * 1.36, -hl * 0.45], [hw * 0.3, 0.06, 0.02]);
  }
  // The head, smashed into the road beyond the shoulders, its flood bank still half lit.
  k.frame([X(0.08), t * 0.35, -hl * 0.86], [0.35, 0.3, 0], 1, () => {
    k.box('paint', C.gunmetal, [0, 0, 0], [hw * 0.36, t * 0.6, hl * 0.18]);
    for (let i = 0; i < 4; i++) flood(k, [(i - 1.5) * hw * 0.08, t * 0.32, -hl * 0.02], i === 1 || i === 3);
  });
  // Arms: one flung out sideways across the lanes, the other reaching on up the road past the head.
  const sh = (s: number): V3 => [X(s * 0.6), t * 0.5, -hl * 0.6];
  k.beam('paint', paint, sh(-1), [X(-0.95), t * 0.35, -hl * 0.4], t * 0.5, t * 0.55);
  k.beam('paint', dim(paint, 0.8), [X(-0.95), t * 0.35, -hl * 0.4], [X(-0.9), t * 0.25, -hl * 0.05], t * 0.42, t * 0.45);
  k.box('paint', C.gunmetal, [X(-0.9), t * 0.25, hl * 0.04], [hw * 0.16, t * 0.45, hl * 0.12]);
  k.beam('paint', paint, sh(1), [X(0.75), t * 0.3, -hl * 0.92], t * 0.5, t * 0.55);
  k.beam('paint', dim(paint, 0.8), [X(0.75), t * 0.3, -hl * 0.92], [X(0.55), t * 0.2, -hl * 1.0], t * 0.4, t * 0.45);
  for (const s of [-1, 1]) k.cyl('metal', C.gunmetal, [X(s * 0.6), t * 0.5, -hl * 0.6], t * 0.35, hw * 0.2, 'x', 12);
  // Hips and legs trailing toward you, one knee drawn up (across three lanes, splayed into the outer lanes,
  // its spine between them), and the rubble it ploughed up heaped along both flanks, so every lane it blocks
  // shows something solid at ride height all along its length.
  k.box('paint', C.gunmetal, [cx, t * 0.45, hl * 0.05], [hw * (lanes === 3 ? 1.5 : 0.75), t * 0.8, hl * 0.2]);
  if (lanes === 3) k.box('paint', dim(paint, 0.6), [cx, t * 0.35, hl * 0.5], [hw * 0.45, t * 0.7, hl * 0.9]);
  for (const s of [-1, 1]) {
    k.side('paint', C.concrete, [[-hl * 0.9, 0], [-hl * 0.7, t * 0.5], [hl * 0.2, t * 0.45], [hl * 0.95, 0]], hw * 0.4, X(s * 0.8));
    for (let i = 0; i < 3; i++) k.box('metal', pick(k.seeds, [C.rust, C.gunmetal, FADED.rustBrown]), [X(s * range(k.seeds, 0.78, 0.95)), t * 0.35, -hl * 0.6 + i * hl * 0.55], [hw * 0.12, t * 0.3, hl * 0.25], [range(k.seeds, -0.5, 0.5), range(k.seeds, 0, 3), 0]);
  }
  for (const s of [-1, 1]) {
    const x = X(s * (lanes === 3 ? 0.62 : 0.32));
    const up = s > 0;
    const knee: V3 = [x + s * hw * 0.1, up ? t * 1.15 : t * 0.35, up ? hl * 0.4 : hl * 0.5];
    const foot: V3 = [x + s * hw * 0.16, t * 0.3, hl * 0.88];
    k.beam('paint', paint, [x, t * 0.45, hl * 0.12], knee, hw * 0.28, t * 0.6);
    k.beam('paint', dim(paint, 0.8), knee, foot, hw * 0.24, t * 0.5);
    k.cyl('metal', C.gunmetal, knee, t * 0.36, hw * 0.3, 'x', 12);
    k.box('paint', C.dark, [foot[0], t * 0.35, hl * 0.95], [hw * 0.34, t * 0.7, hl * 0.12]);
    k.box('glow', LX.reflect, [foot[0], t * 0.35, hl * 0.95 + hl * 0.06 + 0.01], [hw * 0.28, 0.08, 0.01]);
  }
  k.tint = 0;
  // Its back torn open: ribs over a reactor that still glows and burns.
  lamp(k, LX.ember, [cx, t + 0.02, -hl * 0.5], [hw * 0.55, 0.05, hl * 0.22], k.failing());
  for (let i = 0; i < 5; i++) k.beam('metal', C.gunmetal, [X(-0.4), t, -hl * 0.66 + i * hl * 0.07], [X(0.4), t + 0.25, -hl * 0.64 + i * hl * 0.07], 0.14);
  fire(k, [X(-0.1), t, -hl * 0.52], 1.6);
  if (lanes === 3 || b === 1) fire(k, [X(0.25), t, -hl * 0.42], 1.1);
  // Cables spilling from it to the tarmac.
  for (let i = 0; i < 6; i++) k.cable([X(range(k.seeds, -0.4, 0.4)), t, -hl * range(k.seeds, 0.3, 0.7)], [X(range(k.seeds, -0.9, 0.9)), 0.05, -hl * range(k.seeds, 0.1, 0.7)], 0.2, 0.06, pick(k.seeds, [0x0e0e10, 0x3a1a10, 0x1a2a3a]));
  // Beacons on its back, a warning panel on its hips facing you, scrawl along its flank.
  beacons(k, [cx, t + 0.12, -hl * 0.3], hw * 0.8, 0.26);
  warnPanel(k, X(-0.3), X(0.3), t * 0.55, hl * 0.15 + 0.02, 0.36);
  k.tag([X(0.63), t * 0.5, -hl * 0.22], 2.6, t * 0.6, 'x', Math.floor(range(k.seeds, 0, 8)));
  k.trim = 1;
  return { top: t * 1.4, debris: paint, light: LX.ember.clone(), lightPower: 60 };
}

/**
 * A landship across three lanes (invented): a riveted ship's hull on three track bogies, a bow, a
 * bridge tower with lit windows, two smoke stacks, containers on the deck. A grounded freighter, not a
 * sloped box: the hull curves to a bow and the stacks lean back.
 */
export function landship(k: Kit, box: MachineBox, b: number, rng: Rng): MachineBuilt {
  const { L: hl, W, H } = box;
  const { cx, hw } = spanOf(3, W);
  const paint = pick(rng, [MACHINE.rustRed, MACHINE.navy, FADED.slate, MACHINE.warGrey]);
  const deck = H * 0.42;
  k.trim = 0.5;
  for (const s of [-1, 0, 1]) track(k, cx + s * (hw - 0.6), -hl * 0.7, hl * 0.8, 1.3, 1.1, 6);
  // The hull's keel plating, down to the road between the bogies across all three lanes.
  belly(k, cx - hw * 0.9, cx + hw * 0.9, -hl * 0.55, hl * 0.9, 1.3, dim(paint, 0.55).getHex());
  k.tint = 0.6;
  // The hull: a bow at the far end, a flat stern toward you.
  const prof: [number, number][] = [[-hw * 0.88, 1.2], [-hw, deck * 0.6], [-hw * 0.96, deck], [hw * 0.96, deck], [hw, deck * 0.6], [hw * 0.88, 1.2]];
  k.section('paint', paint, prof.map(([x, y]) => [x + cx, y] as [number, number]), -hl * 0.55, hl * 0.95);
  k.side('paint', paint, [[-hl, deck * 1.05], [-hl * 0.55, deck], [-hl * 0.55, 1.2], [-hl * 0.8, 1.6]], hw * 1.6, cx);
  // A rust line and rivets, a reflective band along each side.
  for (const s of [-1, 1]) {
    k.box('paint', dim(paint, 0.6), [cx + s * (hw * 0.99), deck * 0.55, hl * 0.2], [0.04, 0.3, hl * 1.4]);
    k.box('glow', LX.reflect, [cx + s * (hw + 0.01), deck * 0.8, hl * 0.2], [0.01, 0.08, hl * 1.4]);
  }
  // The bridge tower toward the stern, windows lit, a wing either side.
  k.box('paint', FADED.offWhite, [cx, deck + 1.6, hl * 0.55], [hw * 1.0, 3.2, 2.4]);
  k.box('paint', FADED.offWhite, [cx, deck + 3.4, hl * 0.5], [hw * 1.5, 0.5, 1.6]);
  k.tint = 0;
  windows(k, cx - hw * 0.45, cx + hw * 0.45, deck + 2.6, hl * 0.55 + 1.21, 6, 0.4);
  windows(k, cx - hw * 0.45, cx + hw * 0.45, deck + 1.6, hl * 0.55 + 1.21, 6, 0.3);
  windows(k, cx - hw * 0.7, cx + hw * 0.7, deck + 3.45, hl * 0.5 + 0.81, 8, 0.25);
  // Two stacks leaning back, burning.
  k.frame([cx - hw * 0.25, deck, hl * 0.1], [0.18, 0, 0], 1, () => stack(k, [0, 0, 0], 0.55, H * 0.55, true));
  k.frame([cx + hw * 0.25, deck, hl * 0.1], [0.18, 0, 0], 1, () => stack(k, [0, 0, 0], 0.55, H * 0.5, b !== 1));
  // Containers on the fore deck, a mast with lamps at the bow.
  for (let i = 0; i < 4; i++) for (let j = 0; j < (i % 2 ? 2 : 1); j++) k.box('paint', pick(k.seeds, [0x7a2a1c, 0x1f5a5a, 0x244a7a, 0x8a5a16]), [cx + (i % 2 ? -1 : 1) * hw * 0.42, deck + 0.6 + j * 1.15, -hl * 0.45 + Math.floor(i / 2) * 3.2], [hw * 0.75, 1.1, 2.9]);
  k.beam('metal', C.steel, [cx, deck, -hl * 0.85], [cx, H, -hl * 0.85], 0.12);
  lamp(k, L.red, [cx, H + 0.1, -hl * 0.85], [0.18, 0.18, 0.18], k.failing());
  k.lamp([cx, H * 0.8, -hl * 0.85], 1, 0.22);
  // The stern facing you: lamps, chevrons, a name gone to rust.
  warnPanel(k, cx - hw * 0.9, cx + hw * 0.9, deck * 0.75, hl * 0.95 + 0.04, 0.6);
  beacons(k, [cx, deck + 3.8, hl * 0.5], hw * 1.4, 0.28);
  for (const s of [-1, 1]) flood(k, [cx + s * hw * 0.7, deck + 3.5, hl * 0.5 + 0.81], k.roll(0.4));
  k.tag([cx + hw + 0.02, deck * 0.6, -hl * 0.2], 3.0, 1.0, 'x', Math.floor(range(k.seeds, 0, 8)));
  k.trim = 1;
  return { top: H * 1.0, debris: paint, lightPower: 60 };
}

/**
 * A crawler transporter across three lanes (the launch pads' slow platform, a real kind of machine):
 * a flat deck on four double track units, a control cab at each corner, and on its deck a load it
 * never delivered: a broken tower section on its side, lashed down, a lamp on top.
 */
export function crawlerTransporter(k: Kit, box: MachineBox, b: number, rng: Rng): MachineBuilt {
  const { L: hl, W, H } = box;
  const { cx, hw } = spanOf(3, W);
  const paint = pick(rng, [FADED.offWhite, FADED.cream, MACHINE.warGrey]);
  const deck = 2.6;
  k.trim = 0.5;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) for (const dx of [-0.55, 0.55]) track(k, cx + sx * (hw - 1.2) + dx, sz * hl * 0.65 - 1.7, sz * hl * 0.65 + 1.7, 1.3, 0.9, 4);
  k.tint = 0.6;
  // The deck, with its girder skirt; jacking columns over each truck. Corrugated ballast skirts hang from the
  // deck's edges to the road on every side, so no lane under it looks open (an open one is an arch's alone).
  k.box('paint', paint, [cx, deck, 0], [hw * 2, 0.9, hl * 2]);
  belly(k, cx - hw * 0.98, cx + hw * 0.98, hl * 0.86, hl * 0.95, deck - 0.4, dim(paint, 0.6).getHex());
  belly(k, cx - hw * 0.98, cx + hw * 0.98, -hl * 0.95, -hl * 0.86, deck - 0.4, dim(paint, 0.6).getHex());
  for (const sx of [-1, 1]) k.box('paint', dim(paint, 0.6), [cx + sx * hw * 0.97, deck / 2, 0], [0.1, deck, hl * 1.8]);
  for (let i = 0; i < 9; i++) k.box('paint', dim(paint, 0.5), [cx - hw * 0.9 + i * hw * 0.225, (deck - 0.4) / 2, hl * 0.95 + 0.03], [0.06, deck - 0.5, 0.04]);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.box('paint', dim(paint, 0.8), [cx + sx * (hw - 1.2), 1.7, sz * hl * 0.65], [1.6, 1.0, 1.6]);
  // Control cabs at the corners toward you.
  for (const sx of [-1, 1]) {
    k.box('paint', paint, [cx + sx * (hw - 0.6), deck + 1.0, hl * 0.85], [1.1, 1.1, 1.1]);
    k.tint = 0;
    windows(k, cx + sx * (hw - 0.6) - 0.45, cx + sx * (hw - 0.6) + 0.45, deck + 1.1, hl * 0.85 + 0.56, 2, 0.45);
    k.tint = 0.6;
  }
  // The load: a tower section lying along the deck, its lattice, lashed down.
  const load = H - deck - 0.5;
  k.box('paint', C.tower, [cx, deck + 0.45 + load / 2, -hl * 0.1], [hw * 1.3, load, hl * 1.4]);
  k.tint = 0;
  for (let i = 0; i < 7; i++) for (let j = 0; j < 3; j++) {
    const lit = k.roll(0.35);
    k.box(lit ? 'glow' : 'metal', lit ? L.window : C.glass, [cx + hw * 0.66, deck + 1.2 + j * load * 0.3, -hl * 0.7 + i * hl * 0.2], [0.02, load * 0.18, hl * 0.12]);
  }
  for (let i = 0; i < 4; i++) k.cable([cx - hw * 0.9, deck + 0.5, -hl * 0.6 + i * hl * 0.35], [cx + hw * 0.9, deck + 0.5, -hl * 0.6 + i * hl * 0.35], -load * 1.1, 0.05, MACHINE.safety);
  k.beam('metal', C.steel, [cx - hw * 0.3, deck + 0.45 + load, -hl * 0.3], [cx - hw * 0.3, H + 1.2, -hl * 0.3], 0.1);
  lamp(k, L.red, [cx - hw * 0.3, H + 1.25, -hl * 0.3], [0.2, 0.2, 0.2], k.failing());
  // Lamps, chevrons and reflectors along the deck edge facing you; beacons on the cabs.
  warnPanel(k, cx - hw * 0.55, cx + hw * 0.55, deck, hl + 0.04, 0.6);
  for (const sx of [-1, 1]) k.lamp([cx + sx * (hw - 0.6), deck + 1.7, hl * 0.85], sx < 0 ? 1 : 2, 0.26);
  for (const sx of [-1, 1]) k.box('glow', LX.reflect, [cx + sx * (hw + 0.01), deck, 0], [0.01, 0.1, hl * 1.8]);
  if (b === 1) fire(k, [cx + hw * 0.2, deck + 0.45 + load, hl * 0.3], 1.4);
  k.tag([cx - hw - 0.02, deck, 0], 3.0, 0.7, '-x', Math.floor(range(k.seeds, 0, 8)));
  k.trim = 1;
  return { top: H + 1.2, debris: paint, lightPower: 50 };
}

/**
 * A mobile factory across three lanes (invented): one plant hall on a long chassis of track blocks, a
 * sawtooth roof, two chimneys burning off gas, a conveyor and a gantry crane over its back, windows lit.
 * One working plant, not a city on wheels: no tiers, no streets.
 */
export function mobileFactory(k: Kit, box: MachineBox, b: number, rng: Rng): MachineBuilt {
  const { L: hl, W, H } = box;
  const { cx, hw } = spanOf(3, W);
  const paint = pick(rng, [FADED.sage, FADED.slate, MACHINE.bone, FADED.rustBrown]);
  const base = 1.6;
  k.trim = 0.5;
  for (const s of [-1, 0, 1]) for (const zz of [[-hl * 0.9, -hl * 0.1], [hl * 0.1, hl * 0.9]]) track(k, cx + s * (hw - 0.7), zz[0], zz[1], 1.2, 1.0, 4);
  k.tint = 0.6;
  k.box('paint', C.graphite, [cx, base - 0.1, 0], [hw * 2, 0.5, hl * 2]);
  // The chassis' skirt down to the road between the track blocks, all along.
  belly(k, cx - hw * 0.95, cx + hw * 0.95, -hl * 0.92, hl * 0.95, base - 0.2, MACHINE.grime);
  // The hall, its sawtooth roof.
  const hallH = H * 0.42;
  k.box('paint', paint, [cx, base + hallH / 2, 0], [hw * 1.9, hallH, hl * 1.8]);
  for (let i = 0; i < 5; i++) {
    const z = -hl * 0.9 + (i + 0.5) * hl * 0.36;
    k.side('paint', dim(paint, 0.85), [[z - hl * 0.18, base + hallH], [z + hl * 0.12, base + hallH + 1.0], [z + hl * 0.18, base + hallH]], hw * 1.9, cx);
    k.tint = 0;
    k.box(k.roll(0.6) ? 'glow' : 'metal', k.roll(0.6) ? L.window : C.glass, [cx, base + hallH + 0.5, z + hl * 0.15], [hw * 1.7, 0.8, 0.02], [0.3, 0, 0]);
    k.tint = 0.6;
  }
  k.tint = 0;
  // Windows along its side and its end; chimneys flaring; a gantry crane and a conveyor.
  for (const s of [-1, 1]) for (let i = 0; i < 8; i++) {
    const lit = k.roll(0.5);
    k.box(lit ? 'glow' : 'metal', lit ? L.window : C.glass, [cx + s * (hw * 0.95 + 0.01), base + hallH * 0.6, -hl * 0.8 + i * hl * 0.23], [0.02, hallH * 0.25, hl * 0.12], [0, 0, 0], lit && k.roll(0.25) ? k.failing() : 0);
  }
  windows(k, cx - hw * 0.8, cx + hw * 0.8, base + hallH * 0.6, hl * 0.9 + 0.01, 7, hallH * 0.25);
  stack(k, [cx - hw * 0.5, base + hallH, -hl * 0.5], 0.6, H - base - hallH, true);
  stack(k, [cx + hw * 0.35, base + hallH, -hl * 0.2], 0.5, (H - base - hallH) * 0.8, b !== 1);
  for (const s of [-1, 1]) k.beam('paint', MACHINE.safety, [cx + s * hw * 0.95, base + hallH, hl * 0.5], [cx + s * hw * 0.95, base + hallH + 2.4, hl * 0.5], 0.25);
  k.beam('paint', MACHINE.safety, [cx - hw * 0.95, base + hallH + 2.4, hl * 0.5], [cx + hw * 0.95, base + hallH + 2.4, hl * 0.5], 0.3, 0.4);
  k.box('paint', MACHINE.grime, [cx + hw * 0.2, base + hallH + 1.6, hl * 0.5], [0.6, 0.5, 0.6]);
  k.cable([cx + hw * 0.2, base + hallH + 1.35, hl * 0.5], [cx + hw * 0.2, base + hallH + 0.3, hl * 0.5], 0.0, 0.04);
  k.beam('metal', C.graphite, [cx - hw * 0.9, base + hallH * 0.3, hl * 0.6], [cx - hw * 1.0, base + hallH + 1.2, -hl * 0.2], 0.6, 0.1);
  warnPanel(k, cx - hw * 0.95, cx + hw * 0.95, base + 0.1, hl + 0.04, 0.4);
  beacons(k, [cx, base + hallH + 2.65, hl * 0.5], hw * 1.6, 0.26);
  for (const s of [-1, 1]) flood(k, [cx + s * hw * 0.8, base + hallH + 0.2, hl * 0.9 + 0.1], k.roll(0.35));
  k.tag([cx + hw * 0.96, base + hallH * 0.25, 0], 3.0, 1.0, 'x', Math.floor(range(k.seeds, 0, 8)));
  k.trim = 1;
  return { top: H, debris: paint, light: AMBER.clone(), lightPower: 60 };
}

// --- Titan arches (tuning.titanArches; Ed, 2026-12-08, question 490) -----------------------------

/**
 * The light lining a titan arch's passage: a road tunnel's warm white, which no palette's hazard colour
 * ever is, so the way through reads as a way through and never as something to dodge.
 */
export const TUNNEL = new THREE.Color(1.9, 1.75, 1.35);
/** How high a titan arch's passage is, model units (6.3 m drawn: a bike, the camera behind it, and room over both). */
export const ARCH_CLEAR = 3.9;

/**
 * The passage through a titan arch's middle lane, from `x0` to `x1` (its inner walls, at the lane's edges) and
 * `z0` to `z1` along the road, `top` high: walls faced in dark panels, a soffit over it, rows of tunnel lamps
 * across the ceiling, lines of light along both walls, a lit portal at each end with green lamps at its
 * feet, and a pale pool of light on the road all the way through. Nothing of it reaches into the lane.
 */
export function passage(k: Kit, x0: number, x1: number, top: number, z0: number, z1: number): void {
  const cx = (x0 + x1) / 2;
  const w = x1 - x0;
  const zm = (z0 + z1) / 2;
  const len = z1 - z0;
  const t = k.trim;
  k.trim = 0;
  // The walls (the outer hulls' inner faces) and the soffit.
  for (const x of [x0 - 0.06, x1 + 0.06]) k.box('paint', C.graphite, [x, top / 2, zm], [0.12, top, len]);
  k.box('metal', C.dark, [cx, top + 0.12, zm], [w + 0.24, 0.24, len]);
  // Tunnel lamps across the ceiling, every 1.5 units; lines of light low and high along each wall.
  const n = Math.max(3, Math.round(len / 1.5));
  for (let i = 0; i < n; i++) lamp(k, TUNNEL, [cx, top - 0.03, z0 + ((i + 0.5) / n) * len], [w * 0.62, 0.06, 0.34], i % 7 === 3 ? k.failing() : 0);
  for (const x of [x0 + 0.015, x1 - 0.015]) for (const y of [0.32, top * 0.66]) lamp(k, TUNNEL, [x, y, zm], [0.02, 0.07, len * 0.98]);
  // The portals: a lit frame round each mouth, green lamps at its feet (the way is open).
  for (const z of [z1 + 0.02, z0 - 0.02]) {
    for (const x of [x0 + 0.04, x1 - 0.04]) lamp(k, TUNNEL, [x, top / 2, z], [0.12, top, 0.04]);
    lamp(k, TUNNEL, [cx, top - 0.06, z], [w, 0.12, 0.04]);
    for (const x of [x0 + 0.18, x1 - 0.18]) lamp(k, L.green, [x, 0.22, z], [0.18, 0.18, 0.05]);
  }
  // A pale pool on the road through it.
  lamp(k, TUNNEL.clone().multiplyScalar(0.28), [cx, 0.025, zm], [w * 0.9, 0.02, len + 1.2]);
  k.trim = t;
}

/** A solid tracked hull filling one outer lane of an arch, from the road up to `h`: tracks, a full skirt, a hull. */
function archHull(k: Kit, x: number, hw: number, hl: number, h: number, paint: number, shade = 1): void {
  track(k, x, -hl * 0.92, hl * 0.92, 1.3, hw * 1.7, 7);
  // An armoured skirt down to the road over the whole length, so nothing shows beneath.
  k.box('paint', dim(paint, 0.7 * shade), [x, 0.75, 0], [hw * 1.95, 1.3, hl * 1.7]);
  k.box('paint', dim(paint, shade), [x, 1.3 + (h - 1.3) / 2, 0], [hw * 2, h - 1.3, hl * 1.8]);
  for (const s of [-1, 1]) k.box('glow', LX.reflect, [x + s * (hw + 0.01), 1.0, 0], [0.01, 0.08, hl * 1.5]);
}

/**
 * A gatehouse crawler across three lanes (invented): two armoured towers on tracks, one in each outer lane,
 * joined over the middle lane by a gatehouse block with a raised portcullis and crenellations: a siege gate
 * gone mobile, its gate left open. The middle lane is a lit tunnel (`passage`), high enough for any bike.
 */
export function gatehouseCrawler(k: Kit, box: MachineBox, b: number, rng: Rng): MachineBuilt {
  const { L: hl, W, H } = box;
  const { cx, hw } = spanOf(3, W);
  const paint = pick(rng, TITAN_PAINTS);
  const xl = cx - COLUMN;
  const xr = cx + COLUMN;
  const x0 = cx - COLUMN / 2;
  const x1 = cx + COLUMN / 2;
  const top = ARCH_CLEAR;
  const tower = H * 1.05;
  k.trim = 0.5;
  k.tint = 0.6;
  for (const x of [xl, xr]) archHull(k, x, W, hl, tower, paint);
  // The gatehouse over the passage, the full width, with battlements.
  const gh = tower - top + 0.8;
  k.box('paint', dim(paint, 0.9), [cx, top + gh / 2 + 0.24, 0], [hw * 2, gh, hl * 1.3]);
  for (let i = 0; i < 9; i++) k.box('paint', dim(paint, 0.8), [cx - hw + (i + 0.5) * (hw * 2) / 9, top + gh + 0.6, hl * 0.6], [hw * 0.12, 0.7, 0.6]);
  k.tint = 0;
  // The portcullis, raised: its teeth hang just inside the mouth, well above the passage.
  for (let i = 0; i < 6; i++) k.box('metal', C.gunmetal, [x0 + (i + 0.5) * ((x1 - x0) / 6), top + 0.55, hl * 0.62], [0.08, 0.7, 0.08]);
  k.box('metal', C.gunmetal, [cx, top + 0.85, hl * 0.62], [x1 - x0, 0.1, 0.1]);
  passage(k, x0, x1, top, -hl * 0.9, hl * 0.9);
  // Arrow slits lit on the towers, floods, a warning panel low on each tower's end, stacks burning on top.
  for (const x of [xl, xr]) {
    windows(k, x - W * 0.6, x + W * 0.6, tower * 0.72, hl * 0.9 + 0.01, 3, 0.5);
    warnPanel(k, x - W * 0.85, x + W * 0.85, 0.75, hl * 0.86 + 0.04, 0.6);
    flood(k, [x, tower + 0.25, hl * 0.6], k.roll(0.35));
  }
  stack(k, [xl, tower, -hl * 0.4], 0.5, 2.4, true);
  stack(k, [xr, tower, -hl * 0.3], 0.45, 2.0, b !== 1);
  beacons(k, [cx, top + gh + 1.1, hl * 0.6], hw * 1.4, 0.28);
  k.tag([xr + W + 0.02, tower * 0.45, -hl * 0.2], 3.0, 1.2, 'x', Math.floor(range(k.seeds, 0, 8)));
  if (b === 2) fire(k, [xl, tower, hl * 0.2], 1.3);
  k.trim = 1;
  return { top: top + gh + 1.4, debris: paint, lightPower: 64, light: TUNNEL.clone() };
}

/**
 * A bridge-layer across three lanes (a real kind of military engineering machine, scaled to a titan):
 * two tracked hulls, one in each outer lane, carrying the folded steel span they were built to lay, now
 * across both their backs over the middle lane: its deck is the roof of a lit tunnel (`passage`).
 */
export function bridgeLayer(k: Kit, box: MachineBox, b: number, rng: Rng): MachineBuilt {
  const { L: hl, W, H } = box;
  const { cx, hw } = spanOf(3, W);
  const paint = pick(rng, [OLIVE, MACHINE.sand, MACHINE.warGrey, FADED.slate]);
  const xl = cx - COLUMN;
  const xr = cx + COLUMN;
  const x0 = cx - COLUMN / 2;
  const x1 = cx + COLUMN / 2;
  const top = ARCH_CLEAR;
  k.trim = 0.5;
  k.tint = 0.6;
  for (const x of [xl, xr]) archHull(k, x, W, hl, top + 0.24, paint);
  // The span: a deck the full width, its two trusses along the road over the hulls, cross girders between.
  k.box('paint', C.graphite, [cx, top + 0.45, 0], [hw * 2, 0.42, hl * 1.9]);
  for (const x of [xl, xr]) {
    k.box('paint', dim(paint, 0.85), [x, top + 0.8 + 0.6, 0], [0.18, 0.12, hl * 1.9]);
    k.box('paint', dim(paint, 0.85), [x, top + 0.7, 0], [0.18, 0.12, hl * 1.9]);
    for (let i = 0; i < 8; i++) {
      const z = -hl * 0.95 + (i / 8) * hl * 1.9;
      k.beam('paint', dim(paint, 0.85), [x, top + 0.7, z], [x, top + 1.4, z + (hl * 1.9) / 8], 0.1);
    }
  }
  k.tint = 0;
  passage(k, x0, x1, top, -hl * 0.95, hl * 0.95);
  // Its hydraulic launch arm, folded on the right hull; cabs at the back of each hull, lit.
  k.beam('metal', C.steel, [xr, top + 0.4, hl * 0.6], [xr, top + 2.6, -hl * 0.2], 0.3, 0.35);
  for (const x of [xl, xr]) {
    k.box('paint', paint, [x, top + 1.0, hl * 0.82], [W * 1.4, 1.2, 1.4]);
    windows(k, x - W * 0.55, x + W * 0.55, top + 1.1, hl * 0.82 + 0.71, 3, 0.4);
    warnPanel(k, x - W * 0.85, x + W * 0.85, 0.75, hl * 0.86 + 0.04, 0.6);
    k.lamp([x, top + 1.8, hl * 0.82], x < cx ? 1 : 2, 0.26);
  }
  for (const x of [xl, xr]) flood(k, [x, top + 1.9, hl * 0.5], k.roll(0.4));
  k.tag([xl - W - 0.02, top * 0.5, 0], 3.0, 1.2, '-x', Math.floor(range(k.seeds, 0, 8)));
  if (b === 2) fire(k, [xl, top + 0.7, -hl * 0.3], 1.2);
  k.trim = 1;
  return { top: Math.max(H, top + 2.8), debris: paint, lightPower: 60, light: TUNNEL.clone() };
}

/**
 * A straddle crane across three lanes (the container port's carrier, grown to a titan): in each outer lane
 * a crawler stacked solid with containers, joined high over the middle lane by a gantry beam whose trolley
 * still holds one container up under it, well over the lit tunnel (`passage`) through the middle.
 */
export function straddleCrane(k: Kit, box: MachineBox, b: number, rng: Rng): MachineBuilt {
  const { L: hl, W, H } = box;
  const { cx, hw } = spanOf(3, W);
  const paint = pick(rng, [MACHINE.mineYellow, MACHINE.safety, FADED.bleachedBlue]);
  const xl = cx - COLUMN;
  const xr = cx + COLUMN;
  const x0 = cx - COLUMN / 2;
  const x1 = cx + COLUMN / 2;
  const top = ARCH_CLEAR;
  const legTop = H * 1.15;
  const box3 = [0x7a2a1c, 0x1f5a5a, 0x244a7a, 0x8a5a16, 0x4a4a52];
  k.trim = 0.5;
  k.tint = 0.6;
  for (const x of [xl, xr]) {
    archHull(k, x, W, hl, 1.6, paint, 0.8);
    // Containers stacked solid on each crawler, up to the gantry.
    for (let j = 0; j < 3; j++) for (let i = 0; i < 2; i++) k.box('paint', pick(k.seeds, box3), [x, 1.6 + 0.62 + j * 1.24, -hl * 0.45 + i * hl * 0.9], [W * 1.95, 1.2, hl * 0.86]);
    // The legs either end, up to the beam.
    for (const z of [-hl * 0.92, hl * 0.92]) k.box('paint', paint, [x, legTop / 2, z], [W * 1.6, legTop, 0.5]);
  }
  // The gantry beams across the top at each end, and a trolley holding a container high over the passage.
  for (const z of [-hl * 0.92, hl * 0.92]) k.box('paint', paint, [cx, legTop + 0.35, z], [hw * 2, 0.7, 0.7]);
  for (const x of [xl, xr]) k.box('paint', dim(paint, 0.85), [x, legTop + 0.35, 0], [0.6, 0.6, hl * 1.84]);
  k.box('paint', C.graphite, [cx, legTop - 0.1, 0], [COLUMN * 1.2, 0.5, 1.6]);
  const cTop = legTop - 0.35;
  const cBot = Math.max(top + 0.5, cTop - 1.2);
  for (const dz of [-0.5, 0.5]) k.cable([cx - 0.4, cTop, dz], [cx - 0.4, cBot + 1.1, dz], 0, 0.05);
  k.box('paint', pick(k.seeds, box3), [cx, (cTop + cBot) / 2, 0], [COLUMN * 0.95, cTop - cBot, hl * 0.7]);
  k.tint = 0;
  passage(k, x0, x1, top, -hl * 0.9, hl * 0.9);
  // The operator's cab under the beam at the back, lit; beacons on the beam; warning panels low on the crawlers.
  k.box('paint', paint, [xr - W * 0.2, legTop - 0.7, hl * 0.92 + 0.6], [1.2, 1.0, 0.9]);
  windows(k, xr - W * 0.2 - 0.5, xr - W * 0.2 + 0.5, legTop - 0.7, hl * 0.92 + 1.06, 2, 0.5);
  beacons(k, [cx, legTop + 0.85, hl * 0.92], hw * 1.6, 0.28);
  for (const x of [xl, xr]) warnPanel(k, x - W * 0.85, x + W * 0.85, 0.75, hl * 0.86 + 0.04, 0.6);
  for (const x of [xl, xr]) flood(k, [x, legTop + 0.9, hl * 0.6], k.roll(0.4));
  k.tag([xl - W - 0.02, 3.0, 0], 3.0, 1.2, '-x', Math.floor(range(k.seeds, 0, 8)));
  if (b === 2) fire(k, [xr, 1.6 + 3.7, -hl * 0.3], 1.2);
  k.trim = 1;
  return { top: legTop + 1.2, debris: paint, lightPower: 60, light: TUNNEL.clone() };
}
