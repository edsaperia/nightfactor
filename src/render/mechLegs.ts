/**
 * Mech legs and locomotion (split from mechs.ts by the mech drawing refactor, question 603): legs and pelvis
 * (`lowerBody`), shaped feet, standing sideways (`sidewaysBy`), what a standing mech stands among, and the tall
 * triangular track units (`trackedBase`, `triTrack`, `laneTracks`).
 */
import { pick, range } from '../sim/rng';
import { C, dim, Kit, type V3 } from './obstacleModels';
import { chevrons, FADED, LX } from './obstacleKit';
import { MACHINE } from './bigMachines';
import { CLEAR, type Frame, gaitOf, LANE, legKind, type MechDesign, PREVIEW_PARAMS, block, outer, part } from './mechKit';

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
export function lowerBody(f: Frame, hipY: number, legThick: number, skirt: (y: number) => void, wide = 0, sideways = false): void {
  const { k, s, paint } = f;
  // A moving foot puts it in its gait (`gaitOf`): the other leg steps between that foot's steps, on the spot.
  const does = (side: number): number => (f.foot && f.foot.side === side ? (f.foot.stomp ? 1 : 2) : 0);
  gaitOf(f, hipY, [does(-1), does(1)], false);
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
      const moving = legKind(f, does(side), does(-side), side < 0 ? 0 : 1, false);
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
export function trackedBase(f: Frame, hipY: number, skirt: (y: number) => void): void {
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
export function triTrack(k: Kit, x: number, zf: number, zb: number, za: number, th: number, w: number, r: number, side?: number, roll = false): void {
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
  // (on a walking tracked mech they roll with the ground it covers, still once it stands: motion.ts `trackRoll`)
  const wheel = (z: number, y: number, R: number): void => {
    const build = (): void => {
      k.cyl('metal', C.gunmetal, [x, y, z], R, w * 0.92, 'x', 18);
      k.cyl('metal', C.steel, [face + out * 0.02, y, z], R * 0.78, 0.05, 'x', 18);
      k.cyl('metal', C.gunmetal, [face + out * 0.05, y, z], R * 0.42, 0.05, 'x', 12);
      k.cyl('metal', C.chrome, [face + out * 0.08, y, z], R * 0.16, 0.04, 'x', 8);
      // (a bolt off the hub's middle, so the turn shows)
      if (roll) k.box('metal', C.steel, [face + out * 0.1, y + R * 0.3, z], [0.04, R * 0.22, R * 0.12]);
    };
    if (roll) k.moving('track', [x, y, z], [1, 0, 0], build);
    else build();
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
export function laneTracks(k: Kit, xs: number[], mid: number, th: number, zf: number, zb: number, za: number, s: number, roll = false): void {
  const w = 1.45;
  const r = Math.min(1.1, 0.8 * s);
  for (const x of xs) triTrack(k, x, zf, zb, za, th, w, r, x < mid ? -1 : 1, roll);
}

/** How each design stands: hip height (of H), leg thickness (modules), forward lean of the torso (radians). */
/**
 * The share of one-lane mechs of each design standing sideways (`lowerBody`): more of the bulky ones (Ed, 2026-12-10).
 * `?sideways=1` (or 0, or a share) stands every one-lane mech that can so, for review.
 */
export const SIDEWAYS: Record<MechDesign, number> = { bulwark: 0.45, longbow: 0.25, stevedore: 0.45, warden: 0.2, brute: 0.5, hailstorm: 0.35 };

export const SIDEWAYS_ALL = ((p) => (p === null || p === '' ? null : Number(p)))(PREVIEW_PARAMS?.get('sideways') ?? null);

/** Whether a one-lane mech stands sideways, by its own dice (the kit's), `share` of them. */
export function sidewaysBy(k: Kit, design: MechDesign | number): boolean {
  const share = SIDEWAYS_ALL ?? (typeof design === 'number' ? design : SIDEWAYS[design]);
  return range(k.seeds, 0, 1) < share;
}
