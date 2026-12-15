/**
 * The mechs' builds as named tables (the mech drawing refactor, Ed 2026-12-12, question 603): what each build number of
 * a mech variant means, written out, instead of worked out from the number's bits. The build numbers are unchanged,
 * so every model, replay and cached key stays as it was.
 */
import type { MechFoot } from './mechs';
import type { WalkerFoot } from './walkers';

export type Walk = 'toward' | 'away';

/** A striding two-lane mech whose foot moves or which walks: its moving foot (or none) and its walk (or none). */
export interface FootBuild {
  foot?: MechFoot;
  walk?: Walk;
  name: string;
}
const DOES: { foot: MechFoot; name: string }[] = [
  { foot: { side: -1, stomp: true }, name: 'stomps on the left' },
  { foot: { side: 1, stomp: true }, name: 'stomps on the right' },
  { foot: { side: -1, stomp: false }, name: 'lifts on the left' },
  { foot: { side: 1, stomp: false }, name: 'lifts on the right' },
];
/**
 * The fourteen builds of a moving-foot variant (`FOOT_VARIANTS`): 0 to 3 a foot stomping or lifting, standing; 4 to 7
 * the same walking toward you, 8 to 11 walking away (tuning.mechWalk); 12 walking toward you with no moving foot, 13 away.
 */
export const FOOT_BUILDS: FootBuild[] = [
  ...DOES.map((d) => ({ foot: d.foot, name: d.name })),
  ...DOES.map((d) => ({ foot: d.foot, walk: 'toward' as Walk, name: `walking toward you, ${d.name}` })),
  ...DOES.map((d) => ({ foot: d.foot, walk: 'away' as Walk, name: `walking away, ${d.name}` })),
  { walk: 'toward', name: 'walking toward you' },
  { walk: 'away', name: 'walking away' },
];
/** The build of a moving foot (or none) and a walk (or none): its row in `FOOT_BUILDS`. */
export function footBuild(foot: { stomp: boolean; right: boolean } | undefined, walk: Walk | undefined): number {
  return FOOT_BUILDS.findIndex((r) => (foot ? !!r.foot && r.foot.stomp === foot.stomp && (r.foot.side > 0) === foot.right : !r.foot) && r.walk === (foot ? walk : walk ?? 'toward'));
}

/** A giant mech's build: what each foot does (0 stands, 1 stomps, 2 lifts) and whether it stands on tracks. */
export interface GiantBuild {
  feet: [WalkerFoot, WalkerFoot];
  tracks: boolean;
  name: string;
}
const GIANT_DOES = ['stands', 'stomps', 'lifts'];
/** Builds 0 to 8 its gait (3 × the left foot's + the right's), 9 standing on tracks. */
export const GIANT_BUILDS: GiantBuild[] = [
  ...[0, 1, 2].flatMap((l) => [0, 1, 2].map((r) => ({ feet: [l, r] as [WalkerFoot, WalkerFoot], tracks: false, name: `left foot ${GIANT_DOES[l]}, right foot ${GIANT_DOES[r]}` }))),
  { feet: [0, 0], tracks: true, name: 'standing on tracks' },
];

/**
 * A giant's build from its number: its row of `GIANT_BUILDS`, or, for a number outside the table, what the old
 * arithmetic made of it (3 × left + right). Since the drawing reads a giant's feet as the rules play them
 * (obstacleCatalogue.ts `giantFeetDrawn`, 2026-12-12) its build is always one of the ten; the old reading stays only
 * for a number asked for outright (the garage, a test).
 */
export function giantBuildOf(b: number): GiantBuild {
  return GIANT_BUILDS[b] ?? { feet: [Math.floor(b / 3) % 3 as WalkerFoot, (b % 3) as WalkerFoot], tracks: false, name: `left foot ${Math.floor(b / 3) % 3}, right foot ${b % 3}` };
}

/** A walker's garage build: its state (0 as found, 1 another pose, 2 burning), what its feet do, and whether it walks. */
export interface WalkerBuild {
  state: 0 | 1 | 2;
  feet: [WalkerFoot, WalkerFoot];
  walk?: Walk;
  name: string;
}
/** The walkers' garage builds (`WALKER_VARIANTS`): the last two on two lanes only. */
export const WALKER_BUILDS: WalkerBuild[] = [
  { state: 0, feet: [0, 0], name: 'as found' },
  { state: 1, feet: [0, 0], name: 'other pose' },
  { state: 2, feet: [0, 0], name: 'once burning, now as found' },
  { state: 0, feet: [1, 0], name: 'left foot stomps' },
  { state: 0, feet: [0, 1], name: 'right foot stomps' },
  { state: 0, feet: [2, 0], name: 'left foot lifts' },
  { state: 0, feet: [0, 2], name: 'right foot lifts' },
  { state: 0, feet: [0, 0], walk: 'toward', name: 'walking toward you' },
  { state: 0, feet: [0, 0], walk: 'away', name: 'walking away' },
];
