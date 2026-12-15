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
 *
 * Here the heavy (line) mech and the scout; the rest of the mech kit is split by job (the mech drawing refactor, Ed
 * 2026-12-12, question 603) and re-exported below: mechKit.ts (the frame, specs and moving parts), mechFactions.ts,
 * mechLegs.ts (legs, feet, tracks), mechParts.ts (the designs' parts and the line generator) and mechsOld.ts (the
 * models drawn only for replays before rules 22). The walkers are walkers.ts, their builds mechBuilds.ts.
 */
import { pick, range, type Rng } from '../sim/rng';
import { C, dim, Kit, L, SPHERE, type V3 } from './obstacleModels';
import type { MachineBuilt } from './bigMachines';
import { FADED, fire, lamp, LX, OLIVE } from './obstacleKit';
import { MACHINE } from './bigMachines';
import { packCamo } from './camo';
import { FACTIONS, factionMarks, livery } from './mechFactions';
import { CLEAR, upright, type Frame, type HeavySpec, type MechSpec, arm, bell, block, head, outer, part } from './mechKit';
import { lowerBody, sidewaysBy, trackedBase } from './mechLegs';
import { PAINTS, PRESETS, SKIRT, STANCE, plansGun, upper } from './mechParts';

/**
 * A heavy mech of a design, `H` tall, standing in its lane at `cx`. `toward` turns it to face you. `faction` dresses it
 * in a livery; `dress` puts a pattern and colour set (camo.ts) on it outright.
 * Builds: 0 as found, 1 another pose (the torso turned further), 2 burning (still, a fire in it). `foot` (striding only):
 * the foot over the lane on that side of the road (-1 the left, 1 the right, as you look up the road) moves as you approach.
 */
export function heavyMech(k: Kit, rng: Rng, spec: HeavySpec): MachineBuilt {
  const { H, design, cx = 0, toward = false, wide = 0, foot, faction, dress, plan } = spec;
  const b = upright(spec.b);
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
    // (and the missile mechs, Hailstorm's launchers on their shoulders, fire salvoes of rockets)
    if (b !== 2) k.fightAs('mech', gun, (plan ?? PRESETS[design]).shoulder === 'hailstorm').mark('pivot', waist);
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
  const { H, cx = 0, toward = false, faction } = spec;
  const b = upright(spec.b);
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

// The rest of the mech kit, from the files it was split into (question 603), so imports from './mechs' still work.
export * from './mechKit';
export * from './mechFactions';
export * from './mechLegs';
export * from './mechParts';
export * from './mechsOld';
