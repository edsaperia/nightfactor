/**
 * The obstacle catalogue's groundwork (src/render/obstacleCatalogue.ts): a class's box (Box, boxOf), a variant and what it
 * builds (Variant), the ladders and cars' specs, the neutral light, burning, and a big machine as a variant (machine).
 * The catalogue's families build on it; obstacleCatalogue.ts re-exports what the rest of the game imports from it.
 */
import * as THREE from 'three';
import { pick, range, type Rng } from '../sim/rng';
import { CLASS_SHAPE, type MachineClass, type SizeClass } from '../sim/sizeClasses';
import { BUILDERS, Kit } from './obstacleModels';
import {
  CAR_PAINTS, brightFinish, type Body, type CarSpec, type Pose
} from './obstacleKit';
import {
  type MachineBuilt
} from './bigMachines';


/** A class's box: half length, half width, height (model units). */
export interface Box {
  L: number;
  W: number;
  H: number;
}

export interface Built {
  top: number;
  debris: number;
  light?: THREE.Color;
  lightPower?: number;
  /** what the build's dice chose that its name should say (a vehicle on its side: which face is toward you) */
  note?: string;
}

export interface Variant {
  id: string;
  name: string;
  /** the size classes it stands for */
  classes: SizeClass[];
  lanes: 1 | 2 | 3 | 4 | 5;
  /** how often, against the others of its class and lanes */
  weight: number;
  /** how many different builds it has (body, pose, paint, damage) */
  builds: number;
  /** traffic cones: smashed, they go "bomp" */
  bomp?: boolean;
  /** a titan arch (tuning.titanArches): three lanes wide, its middle lane a lit passage, open in the rules */
  arch?: boolean;
  /** a mech (set from `MECH_IDS`): with tuning.mechLanes (rules 22) never worn in one lane, nor three but as an arch */
  mech?: true;
  /** worn only with tuning.mechLanes (rules 22): the war machines' two-lane mechs */
  mechLanesOnly?: true;
  /** a striding mech whose foot moves (tuning.mechStomp, mechLift): worn only by such a piece (`dressFor`), never picked by chance */
  foot?: boolean;
  /**
   * As a colossus (tuning.hugeVehicles, from 211): the height it is built to at the bottom of the huge band, model
   * units, and how much taller each decade of its number makes it (`colossusTier`), as a share of that. Without it,
   * a big machine drawn as a colossus is 1.6 times its own class's height, 8% taller a decade.
   */
  colossus?: { base: number; grow: number };
  /**
   * How tall it is drawn at most against its box's height (1.15 if not given): for clearance.ts, so gantries and
   * footbridges stand aside without building the model (the heavy mechs stand 2.0 and 2.45 times their box, masts and stacks included).
   */
  tallness?: number;
  /**
   * How tall it is drawn, model units, where that is far over its class's other kinds (the old huge ladder's billboard
   * among the tiny things): left out of its class's top (clearance.ts `classTop`), and counted for the obstacles that
   * wear it alone (`ownTopOf`), so not every cone clears the footbridges.
   */
  ownTop?: number;
  /** a long vehicle on a diagonal across its lanes (layDiagonal): worn only where the rules lay one so (an obstacle's `slant`) */
  diagonal?: true;
  /**
   * worn only where a stage names it (`STAGE_VARIANTS`, src/sim/stages.ts: the military and the war zone), never with
   * stages off (Classic) nor in another stage (Ed, 2026-12-10, question 596: the hedgehogs and gapped barricades)
   */
  stageOnly?: true;
  /** one of the tank family (tanks.ts; Ed, 2026-12-08): shown together on the garage's tanks page */
  tank?: boolean;
  /** a build's name, for the garage */
  buildName?: (b: number) => string;
  /**
   * Vehicles stand at many angles (Ed): how many classes of turn each build comes in (straight,
   * skewed, half-turned, well turned), each its own cached build. Their builder gets the turn.
   */
  angles?: number;
  build(k: Kit, box: Box, b: number, rng: Rng, skew: number): Built;
}

export const boxOf = (cls: Exclude<SizeClass, 'huge'>): Box => {
  const s = CLASS_SHAPE[cls];
  return { L: s.halfLength, W: s.halfWidth, H: s.height };
};

/** One of the old ladder's models, kept as a variant of the class its box fits. */
export function ladder(kind: keyof typeof BUILDERS): Variant['build'] {
  return (k, box, _b, rng) => {
    const out = BUILDERS[kind](k, 0, rng);
    return { top: out.top ?? box.H, debris: out.debris, light: out.light, lightPower: out.lightPower };
  };
}

/**
 * One of the old huge ladder's tall pieces (Ed, 2026-12-12, question 609: "we can bring this one back in a lower level"),
 * drawn `scale` times its ladder size, its top the ladder's.
 */
export function ladderPiece(kind: 'crane' | 'rocket', top: number, scale = 1): Variant['build'] {
  return (k, _box, _b, rng) => {
    let out: ReturnType<(typeof BUILDERS)[typeof kind]> | undefined;
    k.frame([0, 0, 0], [0, 0, 0], scale, () => { out = BUILDERS[kind](k, 0, rng); });
    return { top: top * scale, debris: out!.debris, light: out!.light, lightPower: out!.lightPower ?? 45 };
  };
}

// --- Car settings ----------------------------------------------------------------

export const BODIES: Body[] = ['hatch', 'saloon', 'estate', 'kei', 'coupe'];
export const POSES: Pose[] = ['forward', 'backward', 'roof'];

export function carSpec(box: Box, body: Body, rng: Rng, over: Partial<CarSpec> = {}): CarSpec {
  const tall = body === 'suv' || body === 'kei' ? 1 : body === 'sports' ? 0.74 : body === 'future' ? 0.8 : body === 'coupe' ? 0.86 : 0.93;
  const damage = range(rng, 0, 1);
  const s: CarSpec = {
    body, len: box.L * 2 * 0.97, width: box.W * 2 * 0.92, height: box.H * tall * 0.9, wheel: body === 'suv' ? 0.4 : body === 'kei' ? 0.3 : 0.34,
    paint: pick(rng, CAR_PAINTS), hazards: range(rng, 0, 1) < 0.5, lights: range(rng, 0, 1) < 0.3 ? 'on' : 'failing',
    damage: { dents: damage < 0.7, door: damage < 0.25, windows: damage > 0.55 },
    load: range(rng, 0, 1) < 0.2,
    ...over,
  };
  // About half bright and glossy, a third of those in a livery (question 605), from its own dice: not a burnt one, nor a
  // taxi, police car or ambulance (their own liveries), nor one whose paint the caller chose.
  const f = brightFinish([range(rng, 0, 1), range(rng, 0, 1), range(rng, 0, 1)]);
  if (f && !s.damage?.burnt && !s.livery && over.paint === undefined) return { ...s, paint: f.paint, finish: f.finish };
  return s;
}

/** The light a thing without fire gives off: a neutral warm white, so its paint reads true. */
export const NEUTRAL = new THREE.Color(1.0, 0.84, 0.66);
// (A police car's light a cool blue-white, so its white reads as white; Ed, 2026-12-12: "white and blue police colours".)
export const lightOf = (s: CarSpec): THREE.Color => (s.damage?.burnt ? new THREE.Color(1, 0.42, 0.06) : s.livery === 'police' ? new THREE.Color(0.62, 0.72, 1.0) : NEUTRAL.clone());

// --- The big machines (tuning.bigMachines; models in bigMachines.ts) ---------------------

export const BURN = (b: number): string => ['', ', other pose', ', burning'][b] ?? '';
/** A big machine as a variant: its builder, its class, its lanes; three builds (as found, another pose, burning). */
export function machine(id: string, name: string, cls: MachineClass, lanes: 1 | 2 | 3, weight: number, build: (k: Kit, box: Box, b: number, rng: Rng) => MachineBuilt): Variant {
  // (a standing mech's burning build stands as found since 2026-12-15: mechKit.ts `upright`)
  const name3 = (b: number): string => (b === 2 && /mech/.test(name) && !/felled/.test(name) ? 'as found (was on fire)' : BURN(b).replace(/^, /, '') || 'as found');
  return { id, name, classes: [cls], lanes, weight, builds: 3, buildName: name3, build: (k, box, b, rng) => build(k, box, b, rng) };
}
