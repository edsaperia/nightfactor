/**
 * The huge band's own vehicles (Ed, 2026-12-08, question 491: "vehicles and machines share the huge band"): from
 * 211 up a third of the big things are the decaying mega-spires and the rest are colossi, the heavy vehicles and
 * machines of a cyberpunk city in decline. Alongside the big machines drawn larger (bigMachines.ts), four tall ones
 * of the huge band's own, each on the titans' box (their drawn length is the hit-box's) and growing taller decade by
 * decade of its number (`colossusTier`), so bigger numbers still look bigger; and the military hardware, two lanes
 * only as ever, riding a modular transporter as long as the box.
 *
 * Original designs, each from a real kind of machine (launch pads, oil fields, sieges, early-warning radar, heavy
 * haulage), not from any film's or game's. Built like the rest of the catalogue: front toward the far end (-z), the
 * end you see first toward you (+z), centred on its first lane; solid from the road up wherever its lane is blocked
 * (an armoured skirt round every running gear), and every one carries lights, fire or reflective strips.
 */
import { pick, range, type Rng } from '../sim/rng';
import { beacons, flood, MACHINE, spanOf, stack, track, warnPanel, windows, type MachineBox, type MachineBuilt } from './bigMachines';
import { AMBER, C, cylGeo, dim, Kit, L, lattice } from './obstacleModels';
import { apc, armouredCar, belly, COLUMN, FADED, fire, lamp, launcher, LX, OLIVE, SQ, tank, wheel } from './obstacleKit';

const PAINTS = [MACHINE.warGrey, MACHINE.navy, MACHINE.bone, FADED.slate, MACHINE.rustRed, MACHINE.mineYellow, FADED.sage];

/** A crawler base filling one lane: tracks, an armoured skirt down to the road all round, a deck `h` high. */
function crawlerBase(k: Kit, hl: number, hw: number, h: number, paint: number): void {
  for (const s of [-1, 1]) track(k, s * (hw - 0.35), -hl * 0.95, hl * 0.95, Math.min(1.3, h * 0.8), 0.7, 7);
  belly(k, -hw * 0.98, hw * 0.98, -hl * 0.92, hl * 0.95, h, dim(paint, 0.6).getHex());
  k.box('paint', paint, [0, h + 0.15, 0], [hw * 2, 0.3, hl * 1.95]);
  for (const s of [-1, 1]) k.box('glow', LX.reflect, [s * (hw * 0.98 + 0.01), h * 0.55, 0], [0.01, 0.08, hl * 1.7]);
}

/** Red aviation lamps up a tall thing, every `gap`, the top one steady. */
function aviation(k: Kit, x: number, z: number, y0: number, y1: number, gap: number): void {
  for (let y = y1; y > y0 + gap * 0.5; y -= gap) lamp(k, L.red, [x, y, z], [0.18, 0.18, 0.18], y === y1 ? 0 : k.failing());
}

/**
 * A launch crawler (invented, after the pads' crawler-transporters): a tracked base carrying an old launch vehicle
 * upright in its service tower, the vehicle's skin peeling in bands, umbilical arms still reaching across. It never
 * reached the pad. Taller with its number: the rocket fills the height.
 */
export function launchCrawler(k: Kit, box: MachineBox, b: number, rng: Rng): MachineBuilt {
  const { L: hl, W: hw, H } = box;
  const paint = pick(rng, PAINTS);
  const base = 1.6;
  k.trim = 0.5;
  k.tint = 0.6;
  crawlerBase(k, hl, hw, base, paint);
  // The rocket: a long cylinder in stages, a nose cone, its fins at the foot.
  const r = 0.72;
  const rx = 0.25;
  const rz = -hl * 0.15;
  const body = H - base - 1.6;
  const white = pick(k.seeds, [0xa4a6ac, 0x9a927a, 0x8a8f96]);
  k.put('paint', white, cylGeo(16), [rx, base + 0.3 + body / 2, rz], [r * 2 * SQ, body, r * 2]);
  k.put('paint', C.graphite, cylGeo(16, 0.03, 0.5), [rx, base + 0.3 + body + 0.8, rz], [r * 2 * SQ, 1.6, r * 2]);
  k.tint = 0;
  for (let i = 1; i < 5; i++) k.put('paint', C.dark, cylGeo(16), [rx, base + 0.3 + (body * i) / 5, rz], [r * 2.04 * SQ, 0.14, r * 2.04]);
  for (let i = 0; i < 3; i++) k.box('paint', 0x0a0a0c, [rx + Math.sin(i * 2.1) * r, base + body * (0.3 + i * 0.22), rz + Math.cos(i * 2.1) * r], [0.5, 0.9, 0.02], [0, i * 2.1, 0]);
  for (const a of [0, 2.1, 4.2]) k.box('paint', C.graphite, [rx + Math.sin(a) * (r + 0.3), base + 0.9, rz + Math.cos(a) * (r + 0.3)], [0.06, 1.2, 0.6], [0, a, 0]);
  k.box('accent', 0xffffff, [rx, base + body * 0.5, rz + r + 0.02], [0.08, body * 0.85, 0.02], [0, 0, 0], k.failing());
  // The service tower beside it, and umbilical arms across to it.
  lattice(k, -hw + 0.12, -hw + 0.62, rz - 0.5, rz + 0.5, base + 0.3, H - 0.6, 1.4, C.gunmetal, 0.1);
  for (let y = base + 3; y < H - 1.5; y += Math.max(3, body / 4)) k.box('metal', C.steel, [(-hw + 0.62 + rx - r) / 2, y, rz], [rx - r + hw - 0.62, 0.18, 0.3]);
  aviation(k, -hw + 0.37, rz, base, H - 0.4, 3.2);
  // At the deck: the hold-down posts, a cabin with lit windows facing you, warning panel, beacons, floods.
  k.box('paint', paint, [0, base + 0.95, hl * 0.72], [hw * 1.8, 1.3, 1.6]);
  windows(k, -hw * 0.7, hw * 0.7, base + 1.05, hl * 0.72 + 0.81, 4, 0.4);
  warnPanel(k, -hw * 0.9, hw * 0.9, base * 0.5, hl * 0.95 + 0.04, 0.5);
  beacons(k, [0, base + 1.75, hl * 0.72], hw * 1.4, 0.24);
  flood(k, [hw * 0.6, base + 1.9, hl * 0.4], k.roll(0.4));
  k.tag([hw + 0.02, base * 0.55, -hl * 0.3], 2.6, 0.9, 'x', Math.floor(range(k.seeds, 0, 8)));
  if (b === 2) fire(k, [rx, base + 0.3, rz], 1.6);
  k.trim = 1;
  return { top: H + 0.4, debris: white, light: AMBER.clone(), lightPower: 60 };
}

/**
 * A drill rig crawler (a real kind of oil-field machine, on tracks): a skirted crawler with mud tanks and pipe racks,
 * a lattice derrick tapering to its crown block, a doghouse lit at its foot, the flare boom burning off gas.
 * Taller with its number: the derrick fills the height.
 */
export function drillRig(k: Kit, box: MachineBox, b: number, rng: Rng): MachineBuilt {
  const { L: hl, W: hw, H } = box;
  const paint = pick(rng, [MACHINE.safety, MACHINE.mineYellow, FADED.offWhite, FADED.rustBrown]);
  const base = 1.5;
  k.trim = 0.5;
  k.tint = 0.6;
  crawlerBase(k, hl, hw, base, paint);
  // Mud tanks at the far end, pipe racks along the deck.
  for (let i = 0; i < 2; i++) k.box('paint', dim(paint, 0.85), [0, base + 0.9, -hl * 0.75 + i * 2.2], [hw * 1.9, 1.5, 2.0]);
  k.tint = 0;
  for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) k.cyl('metal', pick(k.seeds, [C.rust, C.gunmetal, C.steel]), [-hw * 0.5 + j * 0.3, base + 0.45 + i * 0.22, hl * 0.25], 0.1, hl * 0.9, 'z', 8);
  // The derrick: four legs from the drill floor, narrowing to the crown, braced as it goes.
  const z = -hl * 0.1;
  const floor = base + 1.4;
  k.box('paint', C.graphite, [0, floor, z], [hw * 2, 0.3, 3.2]);
  const steps = Math.max(3, Math.round((H - floor) / 1.8));
  for (let i = 0; i < steps; i++) {
    const y0 = floor + (i / steps) * (H - floor);
    const y1 = floor + ((i + 1) / steps) * (H - floor);
    const w0 = hw * 0.9 * (1 - (i / steps) * 0.6);
    const w1 = hw * 0.9 * (1 - ((i + 1) / steps) * 0.6);
    const d0 = 1.3 * (1 - (i / steps) * 0.6);
    const d1 = 1.3 * (1 - ((i + 1) / steps) * 0.6);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.beam('metal', paint, [sx * w0, y0, z + sz * d0], [sx * w1, y1, z + sz * d1], 0.12);
    for (const sz of [-1, 1]) k.beam('metal', dim(paint, 0.8), [-w0, y0, z + sz * d0], [w1, y1, z + sz * d1], 0.06);
    for (const sx of [-1, 1]) k.beam('metal', dim(paint, 0.8), [sx * w0, y0, z - d0], [sx * w1, y1, z + d1], 0.06);
    k.box('metal', dim(paint, 0.8), [0, y1, z + d1], [w1 * 2, 0.08, 0.08]);
  }
  k.box('metal', C.gunmetal, [0, H + 0.2, z], [hw * 0.8, 0.5, 0.9]);
  aviation(k, 0, z + 0.5, floor, H + 0.55, 3.0);
  // (Idle motion: the drill string turning in the derrick, a square kelly bar over the rotary table.)
  k.moving('rotor', [0, floor, z], null, () => {
    k.box('metal', C.steel, [0, floor + (H - floor) * 0.3, z], [0.32, (H - floor) * 0.6, 0.32]);
    k.box('paint', MACHINE.safety, [0, floor + 0.35, z], [1.0, 0.25, 0.5]);
  });
  // The doghouse at the drill floor's foot, toward you, lit; the flare boom out to one side, burning (or not).
  k.box('paint', FADED.offWhite, [0, base + 1.0, hl * 0.72], [hw * 1.8, 1.4, 1.8]);
  windows(k, -hw * 0.7, hw * 0.7, base + 1.1, hl * 0.72 + 0.91, 3, 0.45);
  k.beam('metal', C.steel, [hw * 0.8, floor, z - 1.6], [hw * 1.0, floor + 2.5, -hl * 0.9], 0.12);
  if (b !== 1) fire(k, [hw * 1.0, floor + 2.5, -hl * 0.9], 1.2);
  warnPanel(k, -hw * 0.9, hw * 0.9, base * 0.5, hl * 0.95 + 0.04, 0.5);
  beacons(k, [0, base + 1.8, hl * 0.72], hw * 1.4, 0.24);
  flood(k, [-hw * 0.5, floor + 2.0, z + 1.4], k.roll(0.4));
  k.tag([hw + 0.02, base * 0.55, 0], 2.6, 0.9, 'x', Math.floor(range(k.seeds, 0, 8)));
  if (b === 2) fire(k, [0, base + 1.7, -hl * 0.4], 1.4);
  k.trim = 1;
  return { top: H + 0.5, debris: paint, light: AMBER.clone(), lightPower: 60 };
}

/**
 * A siege tower crawler (invented, after the siege engines of old, grown in a city at war with itself): an armoured
 * crawler hull with decks of armour stacked on it, each set a little in, slits lit along every deck, aerials and a
 * searchlight on top. Taller with its number: more decks.
 */
export function siegeTower(k: Kit, box: MachineBox, b: number, rng: Rng): MachineBuilt {
  const { L: hl, W: hw, H } = box;
  const paint = pick(rng, [OLIVE, MACHINE.warGrey, MACHINE.sand, MACHINE.ox, FADED.slate]);
  const base = 1.7;
  k.trim = 0.5;
  k.tint = 0.6;
  crawlerBase(k, hl, hw, base, paint);
  const deckH = 1.7;
  const decks = Math.max(2, Math.floor((H - base - 1) / deckH));
  for (let i = 0; i < decks; i++) {
    const y = base + 0.3 + i * deckH;
    const inset = 1 - i * (0.35 / decks);
    const len = hl * 1.7 * (1 - i * (0.4 / decks));
    k.tint = 0.6;
    k.box('paint', i % 2 ? dim(paint, 0.85) : paint, [0, y + deckH / 2, -hl * 0.05], [hw * 2 * inset, deckH - 0.12, len]);
    k.tint = 0;
    // Firing slits, some lit, on the end facing you and along the sides; a band of armour between decks.
    windows(k, -hw * inset * 0.75, hw * inset * 0.75, y + deckH * 0.55, -hl * 0.05 + len / 2 + 0.01, 3, 0.2);
    for (const s of [-1, 1]) for (let j = 0; j < 4; j++) {
      const lit = k.roll(0.4);
      k.box(lit ? 'glow' : 'metal', lit ? L.window : C.glass, [s * (hw * inset + 0.01), y + deckH * 0.55, -hl * 0.05 - len * 0.35 + j * len * 0.23], [0.02, 0.18, 0.5]);
    }
    k.box('metal', C.gunmetal, [0, y + deckH - 0.06, -hl * 0.05], [hw * 2 * inset + 0.06, 0.12, len + 0.06]);
  }
  const top = base + 0.3 + decks * deckH;
  // Aerials and a searchlight on top; a drawbridge ramp raised against the front; beacons and a warning panel.
  for (const s of [-1, 1]) k.beam('metal', C.steel, [s * hw * 0.4, top, -hl * 0.2], [s * hw * 0.45, top + 2.4, -hl * 0.25], 0.05);
  lamp(k, L.red, [hw * 0.45, top + 2.45, -hl * 0.25], [0.12, 0.12, 0.12], k.failing());
  flood(k, [0, top + 0.3, hl * 0.2], k.roll(0.3));
  k.box('paint', dim(paint, 0.7), [0, base + deckH * 1.3, -hl * 0.92], [hw * 1.6, deckH * 2.2, 0.25], [-0.15, 0, 0]);
  warnPanel(k, -hw * 0.9, hw * 0.9, base * 0.5, hl * 0.95 + 0.04, 0.5);
  beacons(k, [0, base + 0.75, hl * 0.95], hw * 1.4, 0.24);
  k.tag([hw * 0.98 + 0.02, base + 1.0, 0], 2.6, 1.0, 'x', Math.floor(range(k.seeds, 0, 8)));
  if (b === 2) fire(k, [0, top, -hl * 0.3], 1.3);
  else if (b === 1) stack(k, [-hw * 0.5, top, hl * 0.3], 0.3, 1.2, true);
  k.trim = 1;
  return { top: top + 2.6, debris: paint, lightPower: 56 };
}

/**
 * A radar crawler (after the early-warning radars on their tracked carriers, grown huge): a skirted crawler with an
 * equipment house, a lattice mast whose arrays still turn now and then, aviation lamps up it, guy cables to the hull.
 * Taller with its number: the mast fills the height.
 */
export function radarCrawler(k: Kit, box: MachineBox, b: number, rng: Rng): MachineBuilt {
  const { L: hl, W: hw, H } = box;
  const paint = pick(rng, [MACHINE.bone, FADED.offWhite, MACHINE.warGrey, FADED.sage]);
  const base = 1.6;
  k.trim = 0.5;
  k.tint = 0.6;
  crawlerBase(k, hl, hw, base, paint);
  // The equipment house over the back half, its louvres and lit windows.
  k.box('paint', paint, [0, base + 1.2, hl * 0.4], [hw * 1.9, 2.1, hl * 1.0]);
  k.tint = 0;
  windows(k, -hw * 0.75, hw * 0.75, base + 1.4, hl * 0.9 + 0.01, 4, 0.45);
  for (let i = 0; i < 6; i++) k.box('metal', C.dark, [hw * 0.96, base + 0.7 + i * 0.25, hl * 0.4], [0.02, 0.1, hl * 0.8]);
  // The mast, forward of the house, and its arrays: flat panels on arms, at two or three heights.
  const z = -hl * 0.45;
  lattice(k, -0.45, 0.45, z - 0.45, z + 0.45, base + 0.3, H, 1.3, C.gunmetal, 0.1);
  const arrays = H > 14 ? 3 : 2;
  for (let i = 0; i < arrays; i++) {
    const y = H - 0.8 - i * Math.min(3.5, (H - base) / (arrays + 1));
    // (Idle motion: each array goes round on the mast, each at its own phase.)
    k.moving('spin', [0, y, z], null, () => k.frame([0, y, z], [0, (b + i) * 0.9, 0], 1, () => {
      k.box('metal', C.steel, [0, 0, 0], [0.12, 0.12, 2.2]);
      k.box('paint', pick(k.seeds, [FADED.offWhite, MACHINE.bone, C.graphite]), [0, 0.1, -1.1], [hw * 1.7, 1.0, 0.14], [0.3, 0, 0]);
      lamp(k, L.screen, [0, 0.1, -1.03], [hw * 1.4, 0.06, 0.02], k.failing());
    }), i * 0.29);
  }
  aviation(k, 0.5, z, base, H + 0.2, 2.8);
  // Guy cables from high on the mast to the hull's corners.
  for (const sx of [-1, 1]) for (const zz of [-hl * 0.9, hl * 0.05]) k.cable([sx * 0.45, H * 0.7, z], [sx * hw * 0.9, base + 0.3, zz], 0.2, 0.03);
  warnPanel(k, -hw * 0.9, hw * 0.9, base * 0.5, hl * 0.95 + 0.04, 0.5);
  beacons(k, [0, base + 2.4, hl * 0.85], hw * 1.4, 0.24);
  flood(k, [hw * 0.6, base + 2.5, hl * 0.6], k.roll(0.4));
  k.tag([hw + 0.02, base * 0.55, 0.3], 2.6, 0.9, 'x', Math.floor(range(k.seeds, 0, 8)));
  if (b === 2) fire(k, [0, base + 2.3, hl * 0.5], 1.2);
  k.trim = 1;
  return { top: H + 0.4, debris: paint, lightPower: 54 };
}

/**
 * The military hardware on a modular transporter across two lanes (heavy haulage, a real kind of machine): a low deck
 * on rows of small wheels with a skirt down to the road, a power pack at its far end, and on it what was being moved
 * when the city gave up: a tank, a personnel carrier, an armoured car or a missile launcher, larger with the number.
 * Military hardware stays two-lane only, as ever.
 */
export function militaryTransporter(k: Kit, box: MachineBox, b: number, rng: Rng): MachineBuilt {
  const { L: hl, W, H } = box;
  const { cx, hw } = spanOf(2, W);
  const deck = 1.1;
  k.trim = 0.5;
  k.tint = 0.6;
  const paint = pick(rng, [MACHINE.safety, MACHINE.mineYellow, FADED.offWhite]);
  // The skirt and the deck; rows of wheels showing beneath the skirt's edge on both sides.
  belly(k, cx - hw * 0.97, cx + hw * 0.97, -hl * 0.95, hl * 0.97, deck - 0.1, dim(paint, 0.6).getHex());
  k.box('paint', paint, [cx, deck, 0], [hw * 2, 0.24, hl * 1.95]);
  k.tint = 0;
  for (const s of [-1, 1]) for (let i = 0; i < 9; i++) wheel(k, cx + s * (hw - 0.2), -hl * 0.88 + i * hl * 0.22, 0.32, 0.36, C.gunmetal);
  for (const s of [-1, 1]) k.box('glow', LX.reflect, [cx + s * (hw * 0.97 + 0.02), deck - 0.4, 0], [0.01, 0.08, hl * 1.8]);
  // The power pack at the far end, its stack.
  k.box('paint', paint, [cx, deck + 0.9, -hl * 0.85], [hw * 1.4, 1.6, 1.6]);
  stack(k, [cx + hw * 0.4, deck + 1.7, -hl * 0.85], 0.25, 1.0, b === 0);
  // The load, grown with the number, lashed down.
  const g = Math.max(1, H / 7);
  const at: [number, number, number] = [cx, deck + 0.12, hl * 0.05];
  const len = hl * 1.45;
  const w = Math.min(hw * 1.9, (COLUMN + W * 1.4) * Math.min(g, 1.25));
  const h = 2.3 * g;
  if (b === 0) tank(k, at, len, w, h, 0.04, false);
  else if (b === 1) apc(k, at, len, w, h * 0.95, -0.04);
  else if (b === 2) armouredCar(k, at, len * 0.9, w * 0.9, h * 0.95, 0.05);
  else launcher(k, at, len, w * 0.85, h, -0.03);
  for (let i = 0; i < 4; i++) k.cable([cx - hw * 0.95, deck + 0.15, -hl * 0.5 + i * hl * 0.4], [cx + hw * 0.95, deck + 0.15, -hl * 0.5 + i * hl * 0.4], -h * 0.8, 0.04, MACHINE.safety);
  warnPanel(k, cx - hw * 0.95, cx + hw * 0.95, deck * 0.5, hl * 0.97 + 0.04, 0.5);
  beacons(k, [cx, deck + 1.9, -hl * 0.85], hw * 1.2, 0.26);
  for (const s of [-1, 1]) lamp(k, LX.red, [cx + s * hw * 0.85, deck * 0.55, hl * 0.97 + 0.06], [0.3, 0.2, 0.03], s > 0 ? k.failing() : 0);
  k.trim = 1;
  return { top: deck + h + 0.6, debris: OLIVE, lightPower: 44 };
}
