/**
 * The mechs drawn only for replays of runs before rules 22 (split from mechs.ts by the mech drawing refactor, question
 * 603; since rules 22 the mechs of two to five lanes are walkers, walkers.ts): the siege mech over two or three lanes,
 * the giant mech (a walking platform on pillar legs) and the felled mech.
 */
import * as THREE from 'three';
import { pick, range, type Rng } from '../sim/rng';
import { C, cylGeo, dim, Kit, L, SPHERE, type V3 } from './obstacleModels';
import type { MachineBuilt } from './bigMachines';
import { chevrons, FADED, fire, lamp, LX, OLIVE } from './obstacleKit';
import { MACHINE } from './bigMachines';
import type { MotionKind } from './motion';
import { FACTIONS, type Faction, livery } from './mechFactions';
import { CLEAR, upright, type Frame, gaitOf, LANE, type LanesSpec, legKind, type MechDesign, arm, bell, block, head, outer, part, sole, warningBeacon } from './mechKit';
import { laneTracks, lowerBody, shapedFoot, standAmong } from './mechLegs';
import { PAINTS, PRESETS, SKIRT, STANCE, upper } from './mechParts';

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
  const { H, cx, wide, toward = false, foot, faction, middle = false, walk = false, tracks = false } = spec;
  const b = upright(spec.b);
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
  // Its gait (`gaitOf`): walking, or a moving foot's side stepping (both its legs together) and the other between.
  const feetOf = (side: number): number => (fs === side ? (f.foot!.stomp ? 1 : 2) : 0);
  k.frame([cx, 0, 0], [0, toward ? Math.PI : 0, 0], 1, () => {
    if (!tracked) gaitOf(f, hullY + 0.6 * s, [feetOf(-1), feetOf(1)], walk);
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
      const moving: MotionKind = legKind(f, feetOf(side), feetOf(-side), side < 0 ? 0 : 1, walk);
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
  const { H, n, col, halfLength, faction } = spec;
  const b = upright(spec.b);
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
        for (let r = moving ? 1 : 0; r < 2; r++) k.box('glow', r === 0 ? L.amber : LX.reflect, [cx, 0.8 + r * 0.5, z + zf * Math.min(0.66 * s, 1.0) + zf * 0.01], [lower - 0.3, 0.07, 0.02]);
        k.tint = f.tint;
        // The footing (the redesign pass, 2026-12-10): a low sole plate across the foot's lanes, broad toes at its front
        // (two to a lane), a heel block behind; its sole lit.
        const fl = Math.min(2.4 * s, 3.2);
        k.box('paint', C.dark, [cx, 0.14, z], [2 * reach, 0.28, fl * 0.75]);
        const toes = foot.length * 2;
        for (let t = 0; t < toes; t++) block(k, C.gunmetal, [cx - reach + (t + 0.5) * (2 * reach / toes), 0.26, z - fl * 0.42], [2 * reach / toes - 0.08, 0.5, fl * 0.3], 0.3);
        block(k, C.gunmetal, [cx, 0.3, z + fl * 0.42], [lower, 0.6, fl * 0.25], 0.3);
        // (a moving foot's pillars step: no lit sole on them, Ed, 2026-12-14, "Remove leg lamps")
        if (!moving) sole(k, [cx, 0.02, z], [2 * reach - 0.3, Math.min(2.2 * s, 3.0)]);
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
