/**
 * The huge band's own vehicles (Ed, 2026-12-08, question 491: "vehicles and machines share the huge band"): from
 * 211 up a third of the big things are the decaying mega-spires and the rest are colossi, the heavy vehicles and
 * machines of a cyberpunk city in decline. Alongside the big machines drawn larger (bigMachines.ts), two tall ones
 * of the huge band's own, each on the titans' box (their drawn length is the hit-box's) and growing taller decade by
 * decade of its number (`colossusTier`), so bigger numbers still look bigger. (The siege tower crawler and the military
 * hardware on a modular transporter went: Ed, 2026-12-12, "remove".)
 *
 * Original designs, each from a real kind of machine (launch pads, early-warning radar; the
 * drill rig crawler went with the industrial machines, Ed, 2026-12-09), not from any film's or game's. Built like the rest of the catalogue: front toward the far end (-z), the
 * end you see first toward you (+z), centred on its first lane; its lanes read as blocked from the rider's seat
 * (`LANE_READS_BLOCKED`: plating under a rider's head, the running gear open to see beneath), and every one carries
 * lights, fire or reflective strips.
 */
import { pick, range, type Rng } from '../sim/rng';
import { beacons, flood, MACHINE, track, warnPanel, windows, type MachineBox, type MachineBuilt } from './bigMachines';
import { AMBER, C, cylGeo, dim, Kit, L, lattice } from './obstacleModels';
import { FADED, fire, lamp, LX, SQ, underShadow } from './obstacleKit';

const PAINTS = [MACHINE.warGrey, MACHINE.navy, MACHINE.bone, FADED.slate, MACHINE.rustRed, MACHINE.mineYellow, FADED.sage];

/**
 * A crawler base filling one lane: its tracks' running gear open to see, a carbody between them hanging to 1.0 off the
 * road (under a rider's head: the lane reads as blocked, the redesign pass of 2026-12-10) with daylight and its shadow
 * beneath, jacking columns up from the tracks, a deck `h` high.
 */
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

