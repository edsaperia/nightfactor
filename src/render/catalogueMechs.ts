/**
 * The obstacle catalogue's mechs (src/render/obstacleCatalogue.ts): which heavy mech design, faction and concept stands
 * for an obstacle, with the preview switches (?mech, ?mechface, ?faction, ?concept, ?mechparts, ?walker, ?walkers), the
 * scouts and sieges, the mechs' heights, the giants, the walkers, the felled mechs, the mech variants, and the line,
 * camo and roadside previews. obstacleCatalogue.ts re-exports what the rest of the game imports from it.
 */
import { makeRng, pick, range, type Rng } from '../sim/rng';
import { tuning } from '../sim/tuning';
import { FOOT_BUILDS, giantBuildOf, WALKER_BUILDS, type Walk } from './mechBuilds';
import { fallenWalker, FALLEN, walkerMech, WALKER_DESIGNS, type WalkerDesign, type WalkerFoot, type WalkerLanes } from './walkers';
import { hunchMech, ovoidMech } from './mechConcepts';
import { CAMO_FACTION, FACTION_COUNT, FACTION_IDS, FACTIONS, felledMech, livery, type Faction, heavyMech, linePlan, scoutMech, siegeMech, fortressMech, MECH_DESIGNS, planName, MECH_NAMES, type MechDesign, type MechFoot, type MechPlan } from './mechs';
import { CAMO_PATTERNS, CAMO_SETS, HAZARD_SET } from './camo';
import { Kit } from './obstacleModels';
import {
  COLUMN
} from './obstacleKit';
import {
  spanOf, type MachineBuilt
} from './bigMachines';
import { Box, Variant, boxOf, machine } from './catalogueBase';

/**
 * Which heavy mech stands for an obstacle (mechs.ts): a design picked by its id (the build's dice), facing away or toward
 * you. `?mech=bulwark` (or any design) draws every mech as that design, `&mechface=toward|away` turns them all, for review.
 */
export const PREVIEW_PARAMS = typeof location !== 'undefined' ? new URLSearchParams(location.search) : null;
export const MECH_ONLY = PREVIEW_PARAMS?.get('mech') ?? null;
export const MECH_FACE = PREVIEW_PARAMS?.get('mechface') ?? null;
export function designOf(rng: Rng, designs: readonly MechDesign[] = MECH_DESIGNS): MechDesign {
  const d = pick(rng, designs);
  return (designs as string[]).includes(MECH_ONLY ?? '') ? (MECH_ONLY as MechDesign) : d;
}
/** `?faction=neon` (or any faction) dresses every mech and tank in that livery; `?faction=none` the old paints, for review. */
export const MECH_FACTION = PREVIEW_PARAMS?.get('faction') ?? null;
/**
 * A war vehicle (the personnel carrier, the missile launcher, the armoured car) in a faction's livery as the tanks wear
 * it (Ed, 2026-12-12), its faction from the build's dice: a pattern over its painted body, sized to its length.
 */
export function inLivery(k: Kit, rng: Rng, len: number, draw: () => void): void {
  const faction = factionOf(rng);
  const dye = Math.floor(range(rng, 0, 1e9));
  if (faction) livery(k, FACTIONS[faction], len / 10, makeRng(dye));
  draw();
  k.camo = 0;
  k.recolour = null;
}
/** A faction from the build's dice (so from the obstacle's id), every faction alike, as `?faction=` overrides it. */
export function factionOf(rng: Rng): Faction | undefined {
  const picked = pick(rng, FACTION_IDS);
  return MECH_FACTION === 'none' ? undefined : (FACTION_IDS as string[]).includes(MECH_FACTION ?? '') ? (MECH_FACTION as Faction) : picked;
}
/** `?concept=bastion` (or hunker, ovoid, hunch, stilt): that one of Ed's concepts (mechConcepts.ts) wherever its class and lanes come, for review. */
export const MECH_CONCEPT = PREVIEW_PARAMS?.get('concept') ?? null;
export function mechOf(k: Kit, H: number, b: number, rng: Rng, cx = 0, wide = 0, designs: readonly MechDesign[] = MECH_DESIGNS, foot?: MechFoot, line = false): MachineBuilt {
  const d = designOf(rng, designs);
  const toward = range(rng, 0, 1) < 0.5;
  // Its faction's livery (Ed, 2026-12-10, questions 567 and 571), from the build's dice (so from the obstacle's id).
  const faction = factionOf(rng);
  // A line mech (101 to 199) is assembled from the designs' parts (mechs.ts `linePlan`), on dice of its own.
  const plan = line && MECH_PARTS ? linePlan(d, makeRng(Math.floor(range(rng, 0, 1e9))), H) : undefined;
  if (plan) based(plan);
  return heavyMech(k, rng, { H, b, design: d, cx, toward: MECH_FACE ? MECH_FACE === 'toward' : toward, wide, foot, faction, plan });
}
/** `?mechparts=0` builds every line mech as its design's preset, no parts swapped, for review. */
export const MECH_PARTS = PREVIEW_PARAMS?.get('mechparts') !== '0';
/** `?mechbase=tracks` (or `legs`) stands every line mech on tracks (or on legs), for review. */
export const MECH_BASE = ((p) => (p === 'tracks' || p === 'legs' ? p : null))(PREVIEW_PARAMS?.get('mechbase') ?? null);
export function based(plan: MechPlan): MechPlan {
  if (MECH_BASE) plan.base = MECH_BASE;
  return plan;
}
/**
 * The line mechs of 101 to 139 (the war class), which replace the two-legged walker: the heavy mechs at 2.4 times the
 * war box (10.8 units, between the light mechs' 8 and the titans' 11.9). Below a titan's height the escort's blade and
 * the demolition mech's fists hang too low for the lane (mechs.ts `armsFor`): those mechs carry other arms there.
 */
export const LINE_WAR = 2.4;
/**
 * A scout mech (mechs.ts `scoutMech`; the scout class, 37 to 97, Ed 2026-12-10, question 567): facing away or toward
 * you and in a faction's livery from the build's dice, as the heavy mechs are.
 */
export function scoutOf(k: Kit, H: number, b: number, rng: Rng): MachineBuilt {
  const toward = range(rng, 0, 1) < 0.5;
  const faction = factionOf(rng);
  return scoutMech(k, rng, { H, b: b % 3, toward: MECH_FACE ? MECH_FACE === 'toward' : toward, faction });
}
/** The scouts' heights against their class's box: 5.3 units at 37 to 46 (the truck box), 6.5 at 47 to 61, 7.2 at 67 to 97. */
export const SCOUT = 2.6;
export const SCOUT_INDUSTRY = 1.8;
export const SCOUT_BUILDS = (b: number) => ['as found', 'another pose', 'as found (was on fire)'][b % 3];

/**
 * A siege mech (mechs.ts `siegeMech`; the siege class, Ed 2026-12-10, question 567): the two- and three-lane mechs and
 * the ones whose foot moves, low and broad on four legs, facing away or toward you in a faction's livery from the dice.
 */
export function siegeOf(k: Kit, H: number, b: number, rng: Rng, lanes: 2 | 3, foot?: MechFoot, walk?: 'toward' | 'away', tracks = false): MachineBuilt {
  if (walkersNow() && lanes === 2) return walkerFor(k, rng, 2, b, foot, walk, tracks, undefined, H / 1.25);
  const dice = range(rng, 0, 1) < 0.5;
  // A walker faces the way it walks (tuning.mechWalk).
  const toward = walk ? walk === 'toward' : MECH_FACE ? MECH_FACE === 'toward' : dice;
  const faction = factionOf(rng);
  const half = ((lanes - 1) * COLUMN) / 2;
  return siegeMech(k, rng, { H, b: b % 3, cx: half, wide: half, toward, foot, faction, middle: lanes === 3, walk: !!walk, tracks });
}
/**
 * Ed's five concepts (mechConcepts.ts; Ed, 2026-12-10: "Some other mech concepts you might like to make while you're at
 * it"): facing away or toward you and in a faction's livery from the build's dice, as the other mechs are. A walker
 * faces the way it walks.
 */
export function conceptDice(rng: Rng, walk?: 'toward' | 'away'): { toward: boolean; faction: Faction | undefined } {
  const dice = range(rng, 0, 1) < 0.5;
  const faction = factionOf(rng);
  return { toward: walk ? walk === 'toward' : MECH_FACE ? MECH_FACE === 'toward' : dice, faction };
}
export function hunchOf(k: Kit, H: number, b: number, rng: Rng, foot?: MechFoot, walk?: 'toward' | 'away', tracks = false): MachineBuilt {
  if (walkersNow()) return walkerFor(k, rng, 2, b, foot, walk, tracks, undefined, H / 1.25);
  const { toward, faction } = conceptDice(rng, walk);
  return hunchMech(k, rng, { H, b: b % 3, cx: COLUMN / 2, wide: COLUMN / 2, toward, foot, faction, walk: !!walk, tracks });
}
export const CONCEPT_BUILDS = SCOUT_BUILDS;
export function ovoidOf(k: Kit, H: number, b: number, rng: Rng): MachineBuilt {
  const { toward, faction } = conceptDice(rng);
  return ovoidMech(k, H, b % 3, rng, toward, faction);
}
/** The stilt lander's height against the titans' box: 12.6 units, its hull carried high over its three lanes. */
export const STILT = 1.8;
/**
 * The two-lane mechs' heights against their class's box: 10 m (MECH_HEIGHT; Ed, 2026-12-12, question 607), whatever the
 * class: 2.5 times the industry box (67 to 97), 2.2 times the war box (101 to 139), 1.43 times the titans'.
 */
export const SIEGE_INDUSTRY = 10 / 4;
export const SIEGE_WAR = 10 / 4.5;
export const SIEGE = 10 / 7;
export const SIEGE_BUILDS = SCOUT_BUILDS;
/** The two-lane mechs that come on tracks: each legged variant's tracked one (`?mechbase`). */
export const TO_TRACKS: Record<string, string> = {
  'light-mech-striding': 'light-mech-tracks', 'war-mech-striding': 'war-mech-tracks', 'hunch-mech-titan': 'hunch-tracks-titan', 'hunch-mech-industry': 'hunch-tracks-industry', 'war-siege-2': 'war-siege-tracks',
};
/** A tracked two-lane mech's weight against its legged one's (1): 0.43 makes three in ten of them tracked. */
export const TRACKED_SHARE = 0.43;

/**
 * How tall a mech is drawn, by how many lanes it spans (Ed, 2026-12-12, question 607: "the more lanes they fill, the
 * taller they are"), in metres: about 10 over two lanes, 15 over three, 20 over four, 25 over five. A giant grows from
 * this a fifth each decade of its number after 1,000 (`colossusTier`), as before.
 */
export const MECH_HEIGHT: Record<2 | 3 | 4 | 5, number> = { 2: 10, 3: 15, 4: 20, 5: 25 };

/**
 * The giant mechs (mechs.ts `fortressMech`; the fortress class, Ed 2026-12-10, question 567): one variant for each shape,
 * nine builds, one for each gait (3 × the left foot's + the right's: 0 stays, 1 stomps, 2 lifts), and a tenth, standing on tracks
 * (`giantBuild`: three in ten of the standing ones; Ed, 2026-12-10); as found, the burning and
 * turned poses from the obstacle's dice. 10 units tall at 211, a fifth taller each decade of its number after 1,000.
 */
export const GIANTS: Variant[] = ([3, 4, 5] as const).map((n) => ({
  id: `giant-mech-${n}`, name: `giant mech over ${['', '', '', 'three', 'four', 'five'][n]} lanes`, classes: ['colossus'], lanes: n, weight: 0, builds: 10, foot: true,
  buildName: (b: number) => giantBuildOf(b).name,
  colossus: { base: MECH_HEIGHT[n], grow: 0.2 }, tallness: 1.4,
  build: (k: Kit, box: Box, b: number, rng: Rng) => {
    const faction = factionOf(rng);
    const pose = range(rng, 0, 1) < 0.15 ? 2 : range(rng, 0, 1) < 0.4 ? 1 : 0;
    // (its height in metres, growing with its number: the model's units are 1.25 m)
    if (walkersNow()) return walkerFor(k, rng, n, pose, undefined, undefined, giantBuildOf(b).tracks, giantBuildOf(b).feet, box.H / 1.25);
    return fortressMech(k, rng, { H: box.H, n, gait: b, b: pose, col: COLUMN, halfLength: box.L, faction });
  },
}));

/**
 * The walkers over two to five lanes (walkers.ts; Ed, 2026-12-12, questions 607 and 608), for review until rules 22
 * puts them on the road: weight 0, worn by nothing yet. Builds: 0 as found, 1 another pose, 2 burning; 3 and 4 a foot
 * stomping (left, right), 5 and 6 lifting; on two lanes 7 walking toward you and 8 walking away. The design, its faction
 * and which way it faces from the dice; `?walker=lancer` (brawler, tracker) draws every walker as that design.
 */
export const WALKER_ONLY = PREVIEW_PARAMS?.get('walker') ?? null;
/**
 * The mechs of two to five lanes are walkers (walkers.ts; Ed, 2026-12-12, questions 607 and 608; on the road with
 * rules 22): the two-lane siege and hunchback pieces (on tracks where they were), the three-lane arch and the giant
 * mechs; a replay of a run before rules 22 keeps the old models. `?walkers=0` draws the old models instead, for comparison. The design, faction and facing from the dice, a
 * walker facing the way it walks.
 */
export const WALKERS_ON = PREVIEW_PARAMS?.get('walkers') !== '0';
/** Walkers in this run: rules 22 and later (tuning.mechLanes); a replay of an older run keeps the old models. */
export const walkersNow = (): boolean => WALKERS_ON && tuning.mechLanes;
export function walkerFor(k: Kit, rng: Rng, lanes: WalkerLanes, b: number, foot?: MechFoot, walk?: 'toward' | 'away', tracks = false, gait?: [WalkerFoot, WalkerFoot], H?: number): MachineBuilt {
  const faction = factionOf(rng);
  const facing = range(rng, 0, 1) < 0.5;
  const d: WalkerFoot = foot ? (foot.stomp ? 1 : 2) : 0;
  const feet: [WalkerFoot, WalkerFoot] = gait ?? (foot ? (foot.side < 0 ? [d, 0] : [0, d]) : [0, 0]);
  const moves = !!(feet[0] || feet[1] || walk);
  const designs: WalkerDesign[] = tracks ? ['tracker'] : moves ? ['brawler', 'lancer'] : WALKER_DESIGNS;
  const picked = pick(rng, designs);
  const design = (designs as string[]).includes(WALKER_ONLY ?? '') ? (WALKER_ONLY as WalkerDesign) : picked;
  return walkerMech(k, rng, { lanes, design, col: COLUMN, H, b: b % 3, toward: walk ? walk === 'toward' : facing, faction, feet, walk: !!walk });
}
export const WALKER_VARIANTS: Variant[] = ([2, 3, 4, 5] as const).map((n) => ({
  id: `walker-${n}`, name: `walker over ${['', '', 'two', 'three', 'four', 'five'][n]} lanes`, classes: [n === 2 ? 'titan' : 'colossus'], lanes: n, weight: 0, builds: n === 2 ? 9 : 7,
  buildName: (b: number) => WALKER_BUILDS[b].name,
  build: (k: Kit, _box: Box, b: number, rng: Rng) => {
    const faction = factionOf(rng);
    const facing = range(rng, 0, 1) < 0.5;
    const row = WALKER_BUILDS[b];
    const feet = row.feet;
    const walk = !!row.walk;
    // (a track walker stands: never a moving foot nor a walk)
    const designs: WalkerDesign[] = feet[0] || feet[1] || walk ? ['brawler', 'lancer'] : WALKER_DESIGNS;
    const picked = pick(rng, designs);
    const design = (designs as string[]).includes(WALKER_ONLY ?? '') ? (WALKER_ONLY as WalkerDesign) : picked;
    return walkerMech(k, rng, { lanes: n, design, col: COLUMN, b: row.state, toward: walk ? row.walk === 'toward' : facing, faction, feet, walk });
  },
}));

/**
 * A striding mech's moving foot from its build (`FOOT_VARIANTS`): 0 stomps on the left, 1 on the right, 2 and 3 lift;
 * 4 to 7 the same walking toward you, 8 to 11 walking away (tuning.mechWalk); 12 walking toward you with no moving foot,
 * 13 away.
 */
export const footOfBuild = (b: number): MechFoot | undefined => FOOT_BUILDS[b].foot;
export const walkOfBuild = (b: number): Walk | undefined => FOOT_BUILDS[b].walk;
/**
 * A felled mech (Ed, 2026-12-12: "it will change to match the new mech designs. We should have fallen versions of all
 * of them, using the models re-orientated"): a walker of its lanes (walkers.ts `fallenWalker`), its design and faction
 * from the dice, laid face down, on its back or on its side, its head toward you or away; burning in build 2.
 */
export function felledOf(k: Kit, box: Box, lanes: 2 | 3, b: number, rng: Rng): MachineBuilt {
  if (!walkersNow()) {
    const { cx, hw } = spanOf(lanes, box.W);
    return felledMech(k, rng, { box, lanes, cx, hw, b, design: designOf(rng) });
  }
  const faction = factionOf(rng);
  const how = pick(rng, FALLEN);
  const head: 1 | -1 = range(rng, 0, 1) < 0.5 ? 1 : -1;
  const picked = pick(rng, WALKER_DESIGNS);
  const design = (WALKER_DESIGNS as string[]).includes(WALKER_ONLY ?? '') ? (WALKER_ONLY as WalkerDesign) : picked;
  return fallenWalker(k, rng, { lanes, design, col: COLUMN, b: b % 3, faction }, how, head, box.L);
}


/** Each heavy mech design as a one-lane titan, for the garage (garage.html?catalogue&page=mechs). */
export const MECH_VARIANTS: Variant[] = MECH_DESIGNS.map((d) => ({
  ...machine(`mech-${d}`, MECH_NAMES[d], 'titan', 1, 0, (k, box, b, rng) => heavyMech(k, rng, { H: box.H * 1.7, b: b % 3, design: d, toward: b >= 3 })),
  builds: 6, buildName: (b: number) => ['as found', 'other pose', 'as found (was on fire)', 'facing you', 'facing you, other pose', 'facing you (was on fire)'][b], tallness: 2.0,
}));

/**
 * The line mechs in every faction's livery, for the garage's preview of the mech family (Ed, 2026-12-10, question
 * 567): build = design + 6 × faction + 6 × FACTION_COUNT if it faces you. Not on the road yet.
 */
export const LINE_PREVIEW: Variant = {
  ...machine('line-preview', 'line mech', 'titan', 1, 0, (k, box, b, rng) =>
    heavyMech(k, rng, { H: box.H * 1.7, b: 0, design: MECH_DESIGNS[b % 6], toward: b >= 6 * FACTION_COUNT, faction: FACTION_IDS[Math.floor(b / 6) % FACTION_COUNT] })),
  builds: 12 * FACTION_COUNT, buildName: (b: number) => `${MECH_NAMES[MECH_DESIGNS[b % 6]].split(' ')[0]}, ${FACTIONS[FACTION_IDS[Math.floor(b / 6) % FACTION_COUNT]].name}${b >= 6 * FACTION_COUNT ? ', facing you' : ''}`, tallness: 2.0,
};

/**
 * The whole-body patterns (camo.ts; Ed, 2026-12-10: "Large pattern camo in various colours ... black/yellow hazard
 * stripes across the whole body"), for the garage's sheet (page=family&camo=0, 1 or 2): build = cell + 20 × page; each
 * page's rows are digital, fleck, splinter, woodland and hazard, its four columns four colour sets (all twelve over
 * the three pages), the designs in turn, every other one facing you.
 */
export const camoCell = (b: number) => {
  const page = Math.floor(b / 20);
  const row = Math.floor((b % 20) / 4);
  const col = b % 4;
  const pattern = CAMO_PATTERNS[row];
  return { pattern, set: pattern === 'hazard' ? HAZARD_SET : (col + 4 * page) % HAZARD_SET, design: MECH_DESIGNS[(row + col + page) % 6], toward: col % 2 === 1 };
};
export const CAMO_PREVIEW: Variant = {
  ...machine('camo-preview', 'patterned mech', 'titan', 1, 0, (k, box, b, rng) => {
    const c = camoCell(b);
    return heavyMech(k, rng, { H: box.H * 1.7, b: 0, design: c.design, toward: c.toward, faction: c.pattern === 'hazard' ? 'works' : CAMO_FACTION[c.set], dress: { pattern: c.pattern, set: c.set } });
  }),
  builds: 60, buildName: (b: number) => {
    const c = camoCell(b);
    return `${c.pattern}${c.pattern === 'hazard' ? '' : `, ${CAMO_SETS[c.set].name}`} (${MECH_NAMES[c.design].split(' ')[0]})`;
  }, tallness: 2.0,
};

/**
 * Line mechs from the generator (mechs.ts `linePlan`), for the garage's sheet (page=family&line): build b is a design
 * (b mod 6) assembled on dice of the build's own, facing you on odd rows; each caption names what it borrows.
 */
export const linePreviewPlan = (b: number) => based(linePlan(MECH_DESIGNS[b % 6], makeRng(7919 * b + 17), boxOf('war').H * LINE_WAR));
export const LINE_GALLERY: Variant = {
  ...machine('line-gallery', 'line mech', 'war', 1, 0, (k, box, b, rng) =>
    heavyMech(k, rng, { H: box.H * LINE_WAR, b: 0, design: MECH_DESIGNS[b % 6], toward: Math.floor(b / 6) % 2 === 1, faction: pick(rng, FACTION_IDS), plan: linePreviewPlan(b) })),
  builds: 48, buildName: (b: number) => planName(linePreviewPlan(b)), tallness: LINE_WAR * 1.15,
};

/**
 * The mechs beside the road (roadside.ts; Ed, 2026-12-10, question 571), drawing only: a line mech of a titan's height
 * from the generator, facing up the road. Build = design + 6 × faction + 36 × its parts' seed (0 to 7): the same build
 * is the same model, and so moves in step (a drill, a battery raising its launchers together).
 */
export const ROADSIDE_MECH: Variant = {
  ...machine('roadside-mech', 'mech beside the road', 'titan', 1, 0, (k, box, b, rng) => {
    const design = MECH_DESIGNS[b % 6];
    const H = box.H * 1.7;
    const plan = MECH_PARTS ? based(linePlan(design, makeRng(1009 * Math.floor(b / (6 * FACTION_COUNT)) + b % 6), H)) : undefined;
    return heavyMech(k, rng, { H, b: 0, design, faction: FACTION_IDS[Math.floor(b / 6) % FACTION_COUNT], plan });
  }),
  builds: 6 * FACTION_COUNT * 8, tallness: 2.0,
};
