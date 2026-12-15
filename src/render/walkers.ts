/**
 * The walkers: the mechs that span two to five lanes (Ed, 2026-12-12, question 607: "every mech spans 2 to 5 lanes",
 * about 10 m tall drawn on two lanes, 15 on three, 20 on four, 25 on five; question 608: "giant walkers, either legs or
 * giant tracks. They can be arches; 3 lane mechs can fill the outer lanes, and 5 lane mechs can fill the two outer
 * lanes"). They replace the siege mechs' "city on four spindly legs", the stilt lander and the giant mechs' deck on
 * pillars, of which Ed wrote "doesn't read well or look impressive, instead looks like an oil rig" and "the multi-lane
 * approach across models is weak".
 *
 * One body plan, original, from the traits of Ed's eight reference pictures (other people's art: the traits only, no
 * design, insignia or marking of theirs): a compact, heavy, boxy biped on a wide, low stance in a slight crouch. A broad
 * armoured torso wider than it is tall, a sloped glacis, a visor slit with a row of glowing sensor eyes under it, panel
 * lines, vents, a stencilled number, warning triangles and an antenna mast; big shoulder blocks, box missile launchers
 * on them (a grid of tube mouths, hazard-striped edges); arms ending in guns. Massive legs: a thick armoured thigh, a
 * slab knee guard, a big shin, an ankle boot, and a wide flat foot with toe pads or claws, or a giant track unit for a
 * foot. Three designs, from the obstacle's dice:
 *
 * - **brawler**: a rotary cannon on each arm, a launcher on each shoulder, flat feet with toe pads;
 * - **lancer**: a long cannon on its right arm and twin guns on its left, one launcher, a small gun turret on top that
 *   turns, clawed feet;
 * - **track walker**: no legs; the line mechs' tall triangular track units (Ed, 2026-12-12: "Mechs with tracks should
 *   have large triangle tracks, as we designed before"), one under each lane a foot fills, their apexes up under its
 *   hips; twin cannons on both arms, a launcher on each shoulder. It stands: never a moving foot nor a walk.
 *
 * Its feet fill the lanes it blocks (`WALKER_FEET`: on two lanes a foot in each; on three the outer lanes, the middle a
 * passage under its body; on four each foot two lanes; on five the two outer lanes either side, the middle a passage),
 * the legs and feet doing the blocking, no filler. Below 2.0 units (2.5 m drawn) nothing of it is outside its feet's
 * lanes; over a passage nothing comes below `ARCH_CLEAR`, and the passage is lit (amber strips under the body, hazard
 * chevrons on the body's front over it). It wears the factions as the other mechs do (`livery`, camo.ts), turns its
 * torso toward the riders and fights (`mechTorso`, fight marks); on two lanes a foot can stomp or lift and it can walk,
 * and on three to five a foot can stomp or lift (the same motion codes as the siege mechs and the giants: motion.ts),
 * a warning beacon on the shoulder over a moving foot. Built facing away (its front toward -z), or toward you.
 *
 * Its lanes are `col` apart from x 0 (its leftmost lane), as the giants' are. Drawing only: the rules (rules 22) say
 * which lanes it blocks.
 */
import * as THREE from 'three';
import { makeRng, pick, range, type Rng } from '../sim/rng';
import { C, cylGeo, dim, Kit, L, type Model, type V3 } from './obstacleModels';
import { laneReads, readsBlocked } from './laneReads';
import { chevrons, FADED, fire, lamp, LX, OLIVE } from './obstacleKit';
import { missileLook, ownColours } from './missiles';
import { ARCH_CLEAR, MACHINE, type MachineBuilt } from './bigMachines';
import { arm, bell, block, FACTIONS, gaitOf, head, laneTracks, legKind, livery, outer, part, sole, warningBeacon, type Faction, type Frame } from './mechs';
import { upright } from './mechKit';
import type { MotionKind } from './motion';

export type WalkerLanes = 2 | 3 | 4 | 5;
export type WalkerDesign = 'brawler' | 'lancer' | 'tracker';
export const WALKER_DESIGNS: WalkerDesign[] = ['brawler', 'lancer', 'tracker'];
export const WALKER_NAMES: Record<WalkerDesign, string> = { brawler: 'brawler', lancer: 'lancer', tracker: 'track walker' };
/** Its height in model units (the drawing is 1.25 m to the unit): about 10 m on two lanes, 15 on three, 20 on four, 25 on five. */
export const WALKER_HEIGHT: Record<WalkerLanes, number> = { 2: 8, 3: 12, 4: 16, 5: 20 };
/** The lanes each foot fills (left, right), from its leftmost lane. */
export const WALKER_FEET: Record<WalkerLanes, number[][]> = { 2: [[0], [1]], 3: [[0], [2]], 4: [[0, 1], [2, 3]], 5: [[0, 1], [3, 4]] };
/** What a foot does: 0 stands, 1 stomps down, 2 lifts (as the bikes come; motion.ts `mechFoot`). */
export type WalkerFoot = 0 | 1 | 2;

/** Below this (model units) nothing outside its feet's lanes; a lane's half width. */
const CLEAR = 2.0;
const LANE = 1.1;
const HAZARD_YELLOW = 0xf0c018;
const HAZARD_BLACK = 0x161616;

export interface WalkerSpec {
  lanes: WalkerLanes;
  design: WalkerDesign;
  /** lane spacing (COLUMN) */
  col: number;
  /** its height, model units (default `WALKER_HEIGHT`) */
  H?: number;
  /** 0 as found, 1 another pose, 2 burning */
  b: number;
  toward?: boolean;
  faction?: Faction;
  /** what its left and right feet do (as seen from behind, whichever way it faces) */
  feet?: [WalkerFoot, WalkerFoot];
  /** it walks (two lanes only, on legs) */
  walk?: boolean;
  /** built to be laid down (`fallenWalker`): still, its lights dead, no fight marks, no beacon, no fire of its own */
  fallen?: boolean;
}

const mid3 = (a: V3, b: V3): V3 => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];

/** A box launcher of missiles, in its frame at `at`, `w` across, `h` high, `d` deep: tube mouths in a grid toward -z, hazard edges. */
function launcher(f: Frame, at: V3, w: number, h: number, d: number, live: boolean): void {
  const { k, s, paint } = f;
  block(k, dim(paint, 0.9), at, [w, h, d], 0.12);
  const cols = Math.max(2, Math.round(w / (0.55 * s)));
  const rows = Math.max(2, Math.round(h / (0.55 * s)));
  const t = k.tint;
  k.tint = 0;
  // The missiles' noses in their tubes, two bright colours in a checker (Ed, 2026-12-13: "Can the missiles be more
  // colourful?"; missiles.ts), from the launcher's own dice (its place tells the two launchers apart).
  const look = missileLook(k, at[0] > 0 ? 1 : 2);
  for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
    const x = at[0] - w / 2 + (i + 0.5) * (w / cols);
    const y = at[1] - h / 2 + (j + 0.5) * (h / rows);
    const r = Math.min(w / cols, h / rows) * 0.32;
    k.cyl('metal', C.dark, [x, y, at[2] - d / 2 - 0.02], r, 0.04, 'z', 8);
    ownColours(k, () => k.cyl('paint', (i + j) % 2 ? look.tip : look.band, [x, y, at[2] - d / 2 - 0.07], r * 0.7, r * 0.5, 'z', 8));
    if (live && (i + j) % 2 === 0) lamp(k, L.red, [x, y, at[2] - d / 2 - 0.05], [r * 1.2, r * 1.2, 0.01]);
  }
  // Hazard stripes along its top and bottom front edges.
  const n = Math.max(4, Math.round(w / (0.3 * s)));
  for (const y of [at[1] + h / 2 - 0.06 * s, at[1] - h / 2 + 0.06 * s]) {
    for (let i = 0; i < n; i++) k.box('paint', i % 2 ? HAZARD_BLACK : HAZARD_YELLOW, [at[0] - w / 2 + (i + 0.5) * (w / n), y, at[2] - d / 2 - 0.03], [w / n, 0.12 * s, 0.02]);
  }
  k.tint = t;
}

/** A warning triangle (yellow, a black mark) on a face toward -z at `at`, `r` across. */
function triangle(k: Kit, at: V3, r: number): void {
  const t = k.tint;
  k.tint = 0;
  k.frame(at, [0, 0, 0], 1, () => {
    k.section('paint', HAZARD_YELLOW, [[-r / 2, -r * 0.4], [r / 2, -r * 0.4], [0, r * 0.45]], -0.03, 0);
    k.box('paint', HAZARD_BLACK, [0, -r * 0.02, -0.035], [r * 0.08, r * 0.35, 0.01]);
  });
  k.tint = t;
}

/** A gun arm from the shoulder `sh` (its own side `side`): an upper arm, an armoured forearm, and its gun. */
function gunArm(f: Frame, sh: V3, side: number, gun: 'rotary' | 'cannon' | 'twin'): void {
  const { k, s, paint } = f;
  const el: V3 = [sh[0] + side * 0.2 * s, sh[1] - 1.5 * s, sh[2] - 0.2 * s];
  const wr: V3 = [el[0], el[1] - 0.2 * s, el[2] - 1.9 * s];
  // (a rotary arm holds still while its barrels spin: a part takes one inner motion)
  const lifts = (build: () => void): void => (gun === 'rotary' ? build() : arm(f, 'mechLevel', sh, side, build));
  lifts(() => {
    k.cyl('metal', C.gunmetal, sh, 0.75 * s, 1.0 * s, 'x', 12);
    k.beam('metal', C.gunmetal, sh, el, 0.8 * s, 0.8 * s);
    k.cyl('metal', C.gunmetal, el, 0.55 * s, 0.9 * s, 'x', 10);
    block(k, paint, mid3(el, wr), [1.3 * s, 1.3 * s, 2.4 * s], 0.25);
    block(k, dim(paint, 0.8), [wr[0] + side * 0.66 * s, mid3(el, wr)[1], mid3(el, wr)[2]], [0.1 * s, 0.9 * s, 1.8 * s], 0.2);
    if (gun === 'rotary') {
      k.cyl('metal', C.gunmetal, [wr[0], wr[1], wr[2] - 0.4 * s], 0.6 * s, 0.6 * s, 'z', 12);
      part(f, 'mechSpin', wr, [0, 0, 1], () => {
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2;
          k.cyl('metal', C.dark, [wr[0] + Math.cos(a) * 0.33 * s, wr[1] + Math.sin(a) * 0.33 * s, wr[2] - 1.9 * s], 0.11 * s, 2.6 * s, 'z', 6);
        }
        k.cyl('metal', C.gunmetal, [wr[0], wr[1], wr[2] - 3.1 * s], 0.52 * s, 0.22 * s, 'z', 12);
      }, side > 0 ? 0.5 : 0);
    } else if (gun === 'cannon') {
      // A long cannon: a jacket, the barrel, a muzzle brake.
      k.cyl('metal', C.gunmetal, [wr[0], wr[1], wr[2] - 0.8 * s], 0.45 * s, 1.6 * s, 'z', 12);
      k.cyl('metal', C.dark, [wr[0], wr[1], wr[2] - 3.2 * s], 0.24 * s, 4.0 * s, 'z', 10);
      k.box('metal', C.dark, [wr[0], wr[1], wr[2] - 5.3 * s], [0.7 * s, 0.4 * s, 0.5 * s]);
    } else {
      // Twin barrels, side by side, lifting together.
      for (const dx of [-0.28, 0.28]) k.cyl('metal', C.dark, [wr[0] + dx * s, wr[1], wr[2] - 1.6 * s], 0.18 * s, 2.6 * s, 'z', 8);
      k.box('metal', C.gunmetal, [wr[0], wr[1], wr[2] - 0.5 * s], [1.0 * s, 0.6 * s, 0.6 * s]);
    }
  });
}

/**
 * A walker over 2 to 5 lanes (see the file's note). Returns its top, its debris paint and its light.
 */
export function walkerMech(k: Kit, rng: Rng, spec: WalkerSpec): MachineBuilt & { core: V3 } {
  const n = spec.lanes;
  const H = spec.H ?? WALKER_HEIGHT[n];
  const s = H / 10;
  const { col, design } = spec;
  // (a felled walker may burn; a standing one never does: `upright`)
  const b = spec.fallen ? spec.b : upright(spec.b);
  const toward = !!spec.toward;
  const tracks = design === 'tracker';
  const look = spec.faction ? FACTIONS[spec.faction] : null;
  const paint = pick(rng, look && look.paints.length ? look.paints : [MACHINE.warGrey, OLIVE, MACHINE.sand, FADED.slate, FADED.rustBrown, MACHINE.navy]);
  // Its feet in its own frame: turned to face you, its left foot is on your right.
  const asked: [WalkerFoot, WalkerFoot] = tracks ? [0, 0] : spec.feet ?? [0, 0];
  const feet: [WalkerFoot, WalkerFoot] = toward ? [asked[1], asked[0]] : asked;
  const fallen = !!spec.fallen;
  const walk = !!spec.walk && n === 2 && !tracks && !fallen;
  if (fallen) feet[0] = feet[1] = 0;
  const f: Frame = { k, s, paint, b, live: b !== 2 && !fallen, moves: !fallen, hurt: b === 2, pose: b === 1 ? 0.3 : 0, tint: look ? look.tint : 0.6, toward };
  k.trim = look ? look.trim : 0.5;
  k.tint = f.tint;
  if (look) livery(k, look, s, rng);
  const center = ((n - 1) * col) / 2;
  const groups = WALKER_FEET[n];
  const open = n === 3 || n === 5;
  // (over a passage, nothing within this of its middle below ARCH_CLEAR)
  const openHalf = col - LANE;
  // The stance, in its own frame (x 0 its middle): each foot's middle and half width across (its lanes, a little inside).
  const footX = groups.map((g) => ((g[0] + g[g.length - 1]) / 2) * col - center);
  const reach = groups.map((g) => ((g[g.length - 1] - g[0]) / 2) * col + LANE - 0.12);
  // (over a passage its pelvis and thighs stay well above ARCH_CLEAR)
  const hipY = Math.max(0.44 * H, open ? ARCH_CLEAR + 1.0 + 0.7 * s : 0);
  // (the slight crouch: the knee forward and low)
  const kneeY = Math.max(0.27 * H, CLEAR + 1.4);
  const footL = Math.min(2.8 * s, 4.4);
  const halfW = Math.abs(footX[1]) + Math.max(reach[1] * 0.5, 0.9 * s);
  const tw = 2 * halfW;
  const th = 0.24 * H;
  const td = 0.25 * H;
  const waistY = hipY + 0.5 * s;
  let top = waistY + th;
  const gunsOf: Record<WalkerDesign, ['rotary' | 'cannon' | 'twin', 'rotary' | 'cannon' | 'twin']> = { brawler: ['rotary', 'rotary'], lancer: ['twin', 'cannon'], tracker: ['twin', 'twin'] };

  k.frame([center, 0, 0], [0, toward ? Math.PI : 0, 0], 1, () => {
    // Its gait (Ed, 2026-12-13; `gaitOf`): walking, or a moving foot stepping and the other leg between; else it stands.
    gaitOf(f, hipY, feet, walk);
    // The legs, one each side, from the hip down to the foot that fills its lanes.
    for (const i of [0, 1]) {
      const side = i ? 1 : -1;
      const fx = footX[i];
      const rch = reach[i];
      const lanesOf = groups[i].map((l) => l * col - center);
      const hip: V3 = [side * Math.max(Math.abs(fx) * 0.55, 0.7 * s), hipY, 0.3 * s];
      const knee: V3 = [fx, kneeY, -0.9 * s];
      const shinBot: V3 = [fx, CLEAR + 0.45, -0.1 * s];
      const does = feet[i];
      const moving: MotionKind = legKind(f, does, feet[1 - i], i, walk);
      const thick = Math.min(1.8 * s, 3.2);
      const shinW = Math.min(1.6 * s, 2 * rch - 0.25);
      const bootW = Math.min(1.2 * s, 2 * rch - 0.35);
      if (tracks) {
        // The track walker (Ed, 2026-12-12: "Mechs with tracks should have large triangle tracks, as we designed
        // before"): the line mechs' tall triangular track units (mechs.ts `laneTracks`), one centred under each lane
        // the foot fills, their apexes up under its hips; an armoured hull across their tops, the hip joint on it.
        const apex = hipY - 0.3 * s;
        const half = Math.max(2.6 * s, 0.9 * apex);
        const front = Math.min(half * 1.3, 6.0 - 0.6 * s);
        laneTracks(k, lanesOf, 0, apex, -front, half, half * 0.12, s, !!spec.walk && n === 2 && f.moves);
        const x0 = Math.min(...lanesOf) - 0.7;
        const x1 = Math.max(...lanesOf) + 0.7;
        block(k, dim(paint, 0.85), [(x0 + x1) / 2, apex + 0.1 * s, 0], [x1 - x0, 0.5 * s, 2.4 * s], 0.2);
        k.cyl('metal', C.gunmetal, [hip[0], hipY, hip[2]], 0.8 * s, 1.3 * s, 'x', 12);
        k.beam('paint', dim(paint, 0.9), [hip[0], hipY, hip[2]], [fx, apex + 0.3 * s, 0], thick, thick);
        k.tint = 0;
        k.box('glow', LX.reflect, [(x0 + x1) / 2, apex + 0.1 * s, 1.21 * s], [x1 - x0 - 0.2, 0.07, 0.01]);
        k.tint = f.tint;
        continue;
      }
      part(f, moving, hip, null, () => part(f, 'mechStep', hip, [1, 0, 0], () => {
        // The hip joint, the thigh with its armour plate, the slab knee guard.
        k.cyl('metal', C.gunmetal, hip, 0.8 * s, 1.3 * s, 'x', 12);
        k.beam('paint', dim(paint, 0.9), hip, knee, thick, thick * 1.1);
        block(k, paint, [(hip[0] + knee[0]) / 2 + side * 0.25 * s, (hip[1] + knee[1]) / 2, (hip[2] + knee[2]) / 2 - 0.35 * s], [thick * 0.9, Math.abs(hip[1] - knee[1]) * 0.8 + 0.6 * s, 0.5 * s], 0.25);
        k.cyl('metal', C.gunmetal, knee, 0.65 * s, Math.min(1.5 * s, 2 * rch), 'x', 12);
        block(k, paint, [knee[0], knee[1] + 0.25 * s, knee[2] - 0.65 * s], [Math.min(1.7 * s, 2 * rch + 0.2), 1.7 * s, 0.7 * s], 0.25, [0.2, 0, 0]);
        // The shin, straight down over the foot, pistons behind it, a plate down its front.
        k.beam('paint', paint, knee, shinBot, shinW, Math.min(1.6 * s, 2.6));
        block(k, dim(paint, 0.85), [fx, (knee[1] + shinBot[1]) / 2, -0.95 * s], [shinW * 0.8, Math.max(0.3, knee[1] - shinBot[1]) * 0.8, 0.25 * s], 0.2);
        for (const dx of [-0.3, 0.3]) k.beam('metal', C.chrome, [fx + dx * shinW, knee[1] - 0.2 * s, 0.6 * s], [fx + dx * shinW, CLEAR + 0.1, 0.55 * s], 0.15 * s);
        // (an amber lamp down the back of the shin; none on a walking or stepping leg: Ed, 2026-12-14, "Remove leg lamps")
        if (!k.gait) {
          k.tint = 0;
          k.box('glow', L.amber, [fx, knee[1] - 0.6 * s, 0.81 * s], [shinW * 0.6, 0.08, 0.02]);
          k.tint = f.tint;
        }
        {
          // The ankle boot and joint, and the wide flat foot across its lanes: a sole plate, toe pads (claws on the
          // lancer), a heel block, its sole lit.
          block(k, dim(paint, 0.9), [fx, (0.4 + shinBot[1] + 0.3) / 2, 0], [bootW, shinBot[1] - 0.1, Math.min(1.4 * s, footL * 0.55)], 0.25);
          k.cyl('metal', C.gunmetal, [fx, 1.0, 0], Math.min(0.42 * s, 0.6), Math.min(bootW * 1.1, 2 * rch), 'x', 12);
          k.box('paint', C.dark, [fx, 0.2, 0], [2 * rch, 0.4, footL * 0.78]);
          const toes = groups[i].length === 1 ? 3 : 5;
          const tw2 = (2 * rch) / toes;
          for (let t = 0; t < toes; t++) {
            const tx = fx - rch + (t + 0.5) * tw2;
            block(k, C.gunmetal, [tx, 0.32, -footL * 0.36], [tw2 - 0.08, 0.62, footL * 0.32], 0.3);
            if (design === 'lancer') k.beam('paint', C.dark, [tx, 0.45, -footL * 0.5], [tx, 0.05, -footL * 0.66], Math.min(tw2 * 0.4, 0.35), 0.22);
          }
          block(k, C.gunmetal, [fx, 0.35, footL * 0.38], [Math.min(2 * rch - 0.2, 1.6 * s), 0.7, footL * 0.24], 0.3);
          sole(k, [fx, 0.02, 0], [2 * rch - 0.2, footL * 0.7]);
          k.tint = 0;
          k.box('glow', LX.reflect, [fx, 0.3, footL * 0.5 + 0.01], [Math.min(2 * rch - 0.4, 1.2 * s), 0.07, 0.01]);
          k.tint = f.tint;
        }
      }, i ? 0.5 : 0));
      // A moving foot's lanes: its shadow where it comes down.
      if (does) for (const lx of lanesOf) k.put('paint', 0x060607, cylGeo(16), [lx, 0.012, 0], [1.9, 0.02, Math.min(footL, 2.8)]);
    }

    // The pelvis, between the hips, above the riders (over a passage, above it).
    part(f, outer(f, 'mechPelvis'), [0, hipY, 0], null, () => {
      block(k, C.gunmetal, [0, hipY, 0.2 * s], [Math.max(2 * Math.abs(footX[1]) * 0.62, 1.4 * s), 1.4 * s, 1.8 * s], 0.25);
      if (open) {
        // The passage lit: amber strips under the body over the open middle, hazard chevrons on its front.
        k.tint = 0;
        for (let j = 0; j < 4; j++) k.box('glow', L.amber, [0, hipY - 0.72 * s, -td * 0.45 + (j / 3) * td * 0.9], [Math.min(1.6, openHalf * 1.4), 0.05, 0.25]);
        k.tint = f.tint;
      }
    });

    // The torso, turning about its waist toward the riders (and its foes: fight marks), its guns and launchers on it.
    const waist: V3 = [0, waistY, 0];
    if (b !== 2 && !fallen) k.fightAs('mech', true).mark('pivot', waist);
    part(f, outer(f, 'mechTorso'), waist, null, () => k.frame(waist, [0, f.pose, 0], 1, () => {
      k.markFront([0, 0, -1]).mark('chest', [0, th * 0.5, 0]).mark('muzzle', [halfW + 0.3 * s, th * 0.15, -td / 2 - 4.5 * s]);
      // The hull: wider than tall, chamfered; a sloped glacis under the front; a raised back deck.
      block(k, paint, [0, th * 0.55, 0], [tw, th * 0.9, td], 0.2);
      block(k, dim(paint, 0.9), [0, th * 0.18, -td / 2 + 0.1 * s], [tw * 0.86, th * 0.5, 0.9 * s], 0.3, [-0.45, 0, 0]);
      block(k, dim(paint, 0.85), [0, th * 1.05, td * 0.15], [tw * 0.7, th * 0.22, td * 0.6], 0.25);
      // The visor slit, its glass, the row of sensor eyes under it, in the faction's light (red without one).
      const front = -td / 2 - 0.02;
      k.box('metal', C.glass, [0, th * 0.78, front], [Math.min(tw * 0.42, 6 * s), th * 0.11, 0.06]);
      const eyes = 3 + Math.min(4, n);
      const span = Math.min(tw * 0.5, 7 * s);
      for (let e = 0; e < eyes; e++) {
        lamp(k, look ? look.light : L.red, [-span / 2 + (e + 0.5) * (span / eyes), th * 0.62, front - 0.03], [0.22 * s, 0.11 * s, 0.02], fallen ? k.dying() : e === eyes - 1 && b !== 0 ? k.failing() : 0);
      }
      // Panel lines and vents on the front and the flanks, a stencilled number, warning triangles.
      for (const px of [-0.3, 0.3]) k.box('metal', C.dark, [px * tw, th * 0.5, front - 0.01], [0.05 * s, th * 0.75, 0.02]);
      k.box('metal', C.dark, [0, th * 0.4, front - 0.01], [tw * 0.9, 0.05 * s, 0.02]);
      for (const sx of [-1, 1]) for (let v = 0; v < 4; v++) k.box('metal', C.dark, [sx * (tw / 2 + 0.01), th * (0.3 + v * 0.1), td * 0.15], [0.03, 0.05 * s, td * 0.35]);
      k.tag([tw / 2 + 0.02, th * 0.7, -td * 0.2], Math.min(td * 0.4, 2.6), th * 0.25, 'x', Math.floor(range(k.seeds, 0, 8)));
      for (const sx of [-1, 1]) triangle(k, [sx * tw * 0.4, th * 0.3, front - 0.01], 0.6 * s);
      if (open) chevrons(k, -Math.min(openHalf, tw * 0.3), Math.min(openHalf, tw * 0.3), th * 0.12, front - 0.3 * s, 0.25 * s, 6);
      // An antenna mast and a red lamp at its back.
      k.cyl('metal', C.steel, [-tw * 0.3, th * 1.16 + 1.0 * s, td * 0.35], 0.05 * s, 2.0 * s, 'y', 5);
      lamp(k, L.red, [-tw * 0.3, th * 1.16 + 2.0 * s, td * 0.35], [0.2 * s, 0.2 * s, 0.2 * s], k.failing());
      top = Math.max(top, waistY + th * 1.16 + 2.1 * s);
      // Shoulder blocks, the arms and their guns.
      const guns = gunsOf[design];
      for (const i of [0, 1]) {
        const side = i ? 1 : -1;
        const sh: V3 = [side * (halfW + 0.7 * s), th * 0.75, -0.2 * s];
        block(k, dim(paint, 0.92), [sh[0], sh[1] + 0.35 * s, sh[2]], [1.4 * s, 1.3 * s, 2.0 * s], 0.25);
        gunArm(f, [sh[0] + side * 0.2 * s, sh[1] - 0.4 * s, sh[2]], side, guns[i]);
        // The launchers on the shoulders (the lancer carries one, on its left).
        if (design !== 'lancer' || i === 0) {
          arm(f, 'mechElevate', [sh[0], sh[1] + 0.9 * s, sh[2] + 1.0 * s], side, () => launcher(f, [sh[0] - side * 0.1 * s, sh[1] + 1.45 * s, sh[2] + 0.1 * s], 1.9 * s, 1.1 * s, 2.0 * s, f.live));
          top = Math.max(top, waistY + sh[1] + 2.1 * s);
        }
      }
      // The lancer's small gun turret on top, turning on its own.
      if (design === 'lancer') {
        const tp: V3 = [tw * 0.15, th * 1.16, -td * 0.05];
        head(f, tp, () => {
          block(k, dim(paint, 0.8), [tp[0], tp[1] + 0.4 * s, tp[2]], [1.6 * s, 0.8 * s, 1.6 * s], 0.3);
          for (const dx of [-0.2, 0.2]) k.cyl('metal', C.dark, [tp[0] + dx * s, tp[1] + 0.45 * s, tp[2] - 1.4 * s], 0.1 * s, 1.6 * s, 'z', 6);
          lamp(k, look ? look.light : L.red, [tp[0], tp[1] + 0.55 * s, tp[2] - 0.81 * s], [0.6 * s, 0.1 * s, 0.02]);
        });
        top = Math.max(top, waistY + th * 1.16 + 0.8 * s);
      }
      // Its back (what the riders see as it walks away): an engine deck with a grille, two exhaust stacks, a pair of
      // thruster bells lit while it lives, a hazard band, a stencilled number, reflectors at its corners.
      const back = td / 2 + 0.02;
      k.box('metal', C.dark, [0, th * 0.62, back], [tw * 0.5, th * 0.4, 0.04]);
      for (let g = 0; g < 6; g++) k.box('metal', C.gunmetal, [0, th * (0.46 + g * 0.065), back + 0.03], [tw * 0.46, 0.06 * s, 0.03]);
      for (const sx of [-1, 1]) {
        k.cyl('metal', C.gunmetal, [sx * tw * 0.33, th * 1.0 + 0.6 * s, td * 0.38], 0.32 * s, 1.6 * s, 'y', 10);
        k.cyl('metal', C.dark, [sx * tw * 0.33, th * 1.0 + 1.42 * s, td * 0.38], 0.36 * s, 0.1 * s, 'y', 10);
        bell(k, [sx * tw * 0.2, th * 0.22, back + 0.3 * s], 0.45 * s, f.live);
      }
      top = Math.max(top, waistY + th + 1.5 * s);
      const t0 = k.tint;
      k.tint = 0;
      const nb = Math.max(6, Math.round(tw / (0.5 * s)));
      for (let i = 0; i < nb; i++) k.box('paint', i % 2 ? HAZARD_BLACK : HAZARD_YELLOW, [-tw * 0.45 + (i + 0.5) * (tw * 0.9 / nb), th * 0.06 + 0.12 * s, back + 0.01], [tw * 0.9 / nb, 0.24 * s, 0.02]);
      for (const sx of [-1, 1]) k.box('glow', LX.reflectRed, [sx * (tw / 2 - 0.3 * s), th * 0.5, back + 0.02], [0.35 * s, 0.6 * s, 0.01]);
      k.tint = t0;
      k.tag([-tw * 0.3, th * 0.45, back + 0.03], Math.min(tw * 0.2, 2.4), th * 0.2, 'z', Math.floor(range(k.seeds, 0, 8)));
    }));
    // A warning beacon on the shoulder over each moving foot.
    for (const i of [0, 1]) if (feet[i]) warningBeacon(f, [(i ? 1 : -1) * (halfW + 0.7 * s), waistY + th * 0.75 + 1.1 * s, 0.8 * s], 0.45 * s);
    k.tint = 0;
    if (b === 2 && !fallen) fire(k, [0, waistY + th * 0.9, td * 0.2], 1.6 * s);
  });
  k.trim = 1;
  k.tint = 0;
  k.recolour = null;
  k.camo = 0;
  return { top: top * 1.02, debris: paint, light: b === 2 ? LX.ember.clone() : undefined, lightPower: 50 + 10 * n, core: [center, waistY + th * 0.6, 0] };
}

/** How a fallen walker lies: face down, on its back, or on its side. */
export type Fallen = 'face' | 'back' | 'side';
export const FALLEN: Fallen[] = ['face', 'back', 'side'];

/**
 * A fallen walker (Ed, 2026-12-12, of the felled mechs: "it will change to match the new mech designs. We should have
 * fallen versions of all of them, using the models re-orientated"): the walker itself, built as it stands (its design,
 * parts, livery and faction; still, its lights dead) and laid down as the vehicles on their side are (layVehicle):
 * its real outline measured first, then turned face down or onto its back, its height along the road (its head
 * toward you or away, `head`), or onto its side across its lanes (its head to the left or right), drawn down in size if it must be so that it lies within its `lanes` (lanes
 * `col` apart from x 0) and within its box along the road (`halfLength` either side), sunk a little into the tarmac.
 * Below 2.5 m nothing of it is outside its lanes; its body across them closes them. Burning (`b` 2) more fire; always a
 * reactor fire on it and an ember glow. Returns its top.
 */
export function fallenWalker(k: Kit, rng: Rng, spec: Omit<WalkerSpec, 'fallen'>, how: Fallen, head: 1 | -1, halfLength: number): MachineBuilt {
  const seed = Math.floor(range(rng, 0, 1e9));
  const n = spec.lanes;
  let debris = 0;
  let core: V3 = [0, 0, 0];
  const draw = (kk: Kit): void => {
    const got = walkerMech(kk, makeRng(seed), { ...spec, b: 1, fallen: true });
    debris = got.debris;
    core = got.core;
  };
  // The turn that lays it down: face down (its front to the road, its head away along -z), on its back, or on its side
  // (turned a quarter about its height, then laid along the road); `head` turns it end for end.
  const lay = new THREE.Matrix4();
  // (and the axis and angle of that quarter turn, end for end with it: how it falls, `Kit.fall`)
  let axis: V3 = [1, 0, 0];
  let angle = how === 'face' ? -Math.PI / 2 : Math.PI / 2;
  if (how === 'face') lay.makeRotationX(-Math.PI / 2);
  else if (how === 'back') lay.makeRotationX(Math.PI / 2);
  // (on its side it lies across its lanes, its height from one edge of them to the other, its head to the left or right)
  else {
    lay.makeRotationZ(head * Math.PI / 2);
    axis = [0, 0, 1];
    angle = head * Math.PI / 2;
  }
  if (head < 0 && how !== 'side') {
    lay.premultiply(new THREE.Matrix4().makeRotationY(Math.PI));
    axis = [-1, 0, 0];
  }
  // Its real outline laid down (paint and metal: what it is made of, lights and flames aside).
  const probe = new Kit(1);
  draw(probe);
  const { geos } = probe.build();
  const lo = new THREE.Vector3(Infinity, Infinity, Infinity);
  const hi = new THREE.Vector3(-Infinity, -Infinity, -Infinity);
  const v = new THREE.Vector3();
  const laid: Float32Array[] = [];
  // (and how tall it stood, for its fall: `Kit.fall`)
  let rawLo = Infinity;
  let rawHi = -Infinity;
  for (const g of [geos.paint, geos.metal]) {
    if (!g) continue;
    const src = g.index ? g.toNonIndexed() : g;
    const p = src.attributes.position;
    const out = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      v.set(p.getX(i), p.getY(i), p.getZ(i));
      rawLo = Math.min(rawLo, v.y);
      rawHi = Math.max(rawHi, v.y);
      v.applyMatrix4(lay);
      out[i * 3] = v.x;
      out[i * 3 + 1] = v.y;
      out[i * 3 + 2] = v.z;
      lo.min(v);
      hi.max(v);
    }
    laid.push(out);
    if (src !== g) src.dispose();
  }
  for (const g of Object.values(geos)) g?.dispose();
  const span = (n - 1) * spec.col + 2 * LANE - 0.15;
  const scale = Math.min(1, span / (hi.x - lo.x), (2 * halfLength * 0.96) / (hi.z - lo.z));
  const mid = ((n - 1) * spec.col) / 2;
  const at = new THREE.Vector3(mid - ((lo.x + hi.x) / 2) * scale, -lo.y * scale, -((lo.z + hi.z) / 2) * scale);
  // Sunk into the tarmac as far as it must be for every lane to read as blocked (laneReads: lying, it rests on what
  // sticks out of it, its guns and launchers, with daylight under its body), and at least a little.
  const height = (hi.y - lo.y) * scale;
  const reads = (sink: number): boolean => {
    const g = new THREE.BufferGeometry();
    const all = new Float32Array(laid.reduce((t, a) => t + a.length, 0));
    let o = 0;
    for (const a of laid) for (let i = 0; i < a.length; i += 3) {
      all[o++] = a[i] * scale + at.x;
      all[o++] = a[i + 1] * scale + at.y - sink;
      all[o++] = a[i + 2] * scale + at.z;
    }
    g.setAttribute('position', new THREE.BufferAttribute(all, 3));
    const ok = laneReads({ geos: { paint: g } } as unknown as Model, n, halfLength, spec.col).every((r) => !readsBlocked(r));
    g.dispose();
    return ok;
  };
  let sink = 0.15 * scale;
  while (sink < height * 0.7 && !reads(sink)) sink += 0.15;
  at.y -= sink;
  const m = new THREE.Matrix4().makeTranslation(at.x, at.y, at.z).multiply(new THREE.Matrix4().makeScale(scale, scale, scale)).multiply(lay);
  k.trim = 0.5;
  k.frameMatrix(m, () => draw(k));
  const top = height - sink;
  k.fall = { pivot: [at.x, at.y, at.z], axis, angle, sink, height: (rawHi - rawLo) * scale };
  // Its reactor still burning on its torso (where the torso has come to lie), an ember glow, more fire when it burns.
  const c = new THREE.Vector3(...core).applyMatrix4(m);
  const s = ((spec.H ?? WALKER_HEIGHT[n]) / 10) * scale;
  const y = Math.max(0.3, Math.min(c.y + 0.4 * s, top));
  k.tint = 0;
  lamp(k, LX.ember, [c.x, y, c.z], [1.4 * s, 0.05, 1.2 * s], k.failing());
  fire(k, [c.x, y, c.z], 1.4);
  if (spec.b === 2 || n === 3) fire(k, [c.x + range(k.seeds, -0.5, 0.5) * s, y * 0.8, c.z + range(k.seeds, 0.6, 1.2) * s], 1.0);
  k.trim = 1;
  return { top: top + 0.2, debris, light: LX.ember.clone(), lightPower: 60 };
}
