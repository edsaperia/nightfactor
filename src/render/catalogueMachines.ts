/**
 * The obstacle catalogue's big machines and tanks (src/render/obstacleCatalogue.ts): the machines table (MACHINES), the
 * colossi's boxes, and the tanks (TANKS) with their specs and names. obstacleCatalogue.ts re-exports what the rest of
 * the game imports from it.
 */
import * as THREE from 'three';
import { pick, range, type Rng } from '../sim/rng';
import { CLASS_SHAPE, type SizeClass } from '../sim/sizeClasses';
import { launchCrawler, radarCrawler } from './hugeVehicles';
import { FOOT_BUILDS } from './mechBuilds';
import { aim, tankBody, tankLook, TANK_PAINTS, type TankSpec, type TankState, type TankStyle } from './tanks';
import { bastionMech, hunkerMech, stiltMech } from './mechConcepts';
import { fortressMech, MECH_DESIGNS } from './mechs';
import { C, Kit } from './obstacleModels';
import {
  CHAR, OLIVE, COLUMN, turned, hedgehog
} from './obstacleKit';
import {
  artillery, crawlerCrane, crawlerTransporter, hoverTank, landship, missileCarrier, mobileFactory, MACHINE, spanOf,
  straddleCrane, superTank
} from './bigMachines';
import { Box, Variant, boxOf, ladderPiece, NEUTRAL, machine } from './catalogueBase';
import { factionOf, mechOf, LINE_WAR, scoutOf, SCOUT_INDUSTRY, SCOUT_BUILDS, siegeOf, conceptDice, hunchOf, CONCEPT_BUILDS, ovoidOf, STILT, SIEGE_INDUSTRY, SIEGE_WAR, SIEGE, SIEGE_BUILDS, TRACKED_SHARE, MECH_HEIGHT, GIANTS, walkersNow, walkerFor, footOfBuild, walkOfBuild, felledOf } from './catalogueMechs';

export const MACHINES: Variant[] = [
  // 67 to 97, alongside the huge ladder (Ed, 2026-12-09: "remove the industrial machinery, replace with smaller mechs /
  // bigger tanks"): light mechs, the heavy mechs' six designs at two thirds of a titan's height (no smaller: below 2.0
  // units a mech keeps to its lane, so its knees need room above that), one lane or striding over two; and the heavy
  // tanks and land fortresses (tanks.ts, `TANKS`). The two-lane pieces share the class with the scaffolding and the gantry.
  // The crawler crane, boom down, brought back (Ed, 2026-12-09, question 557: "bring back the crawler crane"): a fifth of
  // the one-lane pieces by weight (2 of 10), the light mechs and the heavy tanks two fifths each.
  machine('crawler-crane', 'crawler crane, boom down', 'industry', 1, 2, crawlerCrane),
  // Two of the old huge ladder's pieces brought back among the industry machines (Ed, 2026-12-12, question 609: "the
  // rest at industry machines"): the abandoned crane, boom raised, and the rocket on its erector truck.
  { id: 'ladder-crane', name: 'abandoned crane, boom raised', classes: ['industry'], lanes: 1, weight: 1, builds: 1, tallness: 2.5, build: ladderPiece('crane', 8.5, 1.1) },
  { id: 'ladder-rocket', name: 'rocket on its erector truck', classes: ['industry'], lanes: 1, weight: 1, builds: 1, tallness: 4.1, build: ladderPiece('rocket', 16, 1.0) },
  // The scouts (Ed, 2026-12-10, question 567), in the light mechs' place: one lane; over two lanes, the siege mechs.
  { ...machine('light-mech', 'scout mech', 'industry', 1, 4, (k, box, b, rng) => scoutOf(k, box.H * SCOUT_INDUSTRY, b, rng)), builds: 3, buildName: SCOUT_BUILDS, tallness: SCOUT_INDUSTRY * 1.15 },
  // The egg walker (mechConcepts.ts; Ed, 2026-12-10, his concepts), a scout: here and among the scouts of 37 to 61.
  { ...machine('ovoid-scout', 'egg walker scout', 'industry', 1, 2, (k, box, b, rng) => ovoidOf(k, box.H * SCOUT_INDUSTRY, b, rng)), buildName: CONCEPT_BUILDS, tallness: SCOUT_INDUSTRY * 1.15 },
  {
    ...machine('light-mech-striding', 'siege mech over two lanes', 'industry', 2, 1, (k, box, b, rng) => siegeOf(k, box.H * SIEGE_INDUSTRY, b, rng, 2)),
    builds: 3, buildName: SIEGE_BUILDS, tallness: SIEGE_INDUSTRY * 1.15,
  },
  { ...machine('light-mech-tracks', 'siege mech over two lanes, on tracks', 'industry', 2, TRACKED_SHARE, (k, box, b, rng) => siegeOf(k, box.H * SIEGE_INDUSTRY, b, rng, 2, undefined, undefined, true)), builds: 3, buildName: SIEGE_BUILDS, tallness: SIEGE_INDUSTRY * 1.15 },
  // War machines, 101 to 139.
  machine('hover-tank', 'hover tank', 'war', 1, 1, hoverTank),
  // The line mechs (Ed, 2026-12-10, question 567): the walker's place, so 101 to 139 has mechs.
  { ...machine('line-mech', 'line mech', 'war', 1, 1, (k, box, b, rng) => mechOf(k, box.H * LINE_WAR, b, rng, 0, 0, MECH_DESIGNS, undefined, true)), tallness: LINE_WAR * 1.15 },
  { ...machine('missile-carrier', 'missile carrier', 'war', 1, 1, missileCarrier), tallness: 1.35 },
  machine('super-tank', 'super-heavy tank', 'war', 2, 1, superTank),
  // Two-lane mechs among the war machines (tuning.mechLanes; Ed, 2026-12-12, question 607: no mech in one lane, so the
  // line mechs' place goes to the siege mechs and hunchbacks over two lanes), worn only with mechLanes.
  { ...machine('war-siege-2', 'siege mech over two lanes', 'war', 2, 1, (k, box, b, rng) => siegeOf(k, box.H * SIEGE_WAR, b, rng, 2)), builds: 3, buildName: SIEGE_BUILDS, tallness: SIEGE_WAR * 1.15, mechLanesOnly: true },
  { ...machine('war-siege-tracks', 'siege mech over two lanes, on tracks', 'war', 2, TRACKED_SHARE, (k, box, b, rng) => siegeOf(k, box.H * SIEGE_WAR, b, rng, 2, undefined, undefined, true)), builds: 3, buildName: SIEGE_BUILDS, tallness: SIEGE_WAR * 1.15, mechLanesOnly: true },
  { ...machine('hunch-mech-war', 'hunchback mech over two lanes', 'war', 2, 1, (k, box, b, rng) => hunchOf(k, box.H * SIEGE_WAR, b, rng)), buildName: CONCEPT_BUILDS, tallness: SIEGE_WAR * 1.15, mechLanesOnly: true },
  { ...machine('artillery', 'self-propelled artillery', 'war', 2, 1, artillery), tallness: 2.1 },
  // Titans, 149 to 199: one lane, two, or three.
  // In one lane (Ed, 2026-12-08: "above the ground, mechs etc don't have to be constrained to their lane"): full size,
  // its feet one ahead of the other in its lane, its torso and arms reaching out over the lanes beside it.
  // The heavy mechs (mechs.ts; Ed, 2026-12-08, question 537: "All of them!"): six designs, one picked by the obstacle's
  // id, facing away (thrusters lit) or toward you. In one lane full size, its feet one ahead of the other in its lane,
  // its shoulders and arms reaching out over the lanes beside it above a bike. Over two and three lanes, the siege mechs.
  { ...machine('war-mech', 'heavy mech', 'titan', 1, 1, (k, box, b, rng) => mechOf(k, box.H * 1.7, b, rng, 0, 0, MECH_DESIGNS, undefined, true)), tallness: 2.0 },
  { ...machine('war-mech-striding', 'siege mech over two lanes', 'titan', 2, 1, (k, box, b, rng) => siegeOf(k, box.H * SIEGE, b, rng, 2)), builds: 3, buildName: SIEGE_BUILDS, tallness: SIEGE * 1.15 },
  // On tracks (Ed, 2026-12-10: "Why one-lane? These look much better with 2 and 3 lane ones"): about three in ten of
  // the standing ones (TRACKED_SHARE of the legged ones' weight), a track unit under each lane.
  { ...machine('war-mech-tracks', 'siege mech over two lanes, on tracks', 'titan', 2, TRACKED_SHARE, (k, box, b, rng) => siegeOf(k, box.H * SIEGE, b, rng, 2, undefined, undefined, true)), builds: 3, buildName: SIEGE_BUILDS, tallness: SIEGE * 1.15 },
  // Striding mechs whose foot stomps down or lifts as you approach (tuning.mechStomp, mechLift; Ed, 2026-12-10,
  // question 564): worn only by such a piece, the build saying which foot and how.
  {
    ...machine('war-mech-foot', 'siege mech, a foot moving or walking', 'titan', 2, 0, (k, box, b, rng) => siegeOf(k, box.H * SIEGE, 0, rng, 2, footOfBuild(b), walkOfBuild(b))),
    builds: 14, buildName: (b: number) => FOOT_BUILDS[b].name, tallness: SIEGE * 1.15, foot: true,
  },
  {
    ...machine('light-mech-foot', 'siege mech, a foot moving or walking', 'industry', 2, 0, (k, box, b, rng) => siegeOf(k, box.H * SIEGE_INDUSTRY, 0, rng, 2, footOfBuild(b), walkOfBuild(b))),
    builds: 14, buildName: (b: number) => FOOT_BUILDS[b].name, tallness: SIEGE_INDUSTRY * 1.15, foot: true,
  },
  // Ed's concepts (mechConcepts.ts; Ed, 2026-12-10): the armoured brick and the crouched gunner among the line mechs
  // in one lane; the hunchback over two lanes, and wearing a third of the stomping and walking two-lane pieces
  // (`footVariant`); the stilt lander over three.
  ...(['war', 'titan'] as const).flatMap((cls) => {
    const tall = cls === 'war' ? LINE_WAR : 1.7;
    return [
      { ...machine(`bastion-mech-${cls}`, 'armoured brick mech', cls, 1, 1, (k, box, b, rng) => { const d = conceptDice(rng); return bastionMech(k, box.H * tall, b % 3, rng, d.toward, d.faction); }), buildName: CONCEPT_BUILDS, tallness: tall * 1.15 },
      { ...machine(`hunker-mech-${cls}`, 'crouched gunner mech', cls, 1, 1, (k, box, b, rng) => { const d = conceptDice(rng); return hunkerMech(k, box.H * tall, b % 3, rng, d.toward, d.faction); }), buildName: CONCEPT_BUILDS, tallness: tall * 1.15 },
    ];
  }),
  { ...machine('hunch-mech-titan', 'hunchback mech over two lanes', 'titan', 2, 1, (k, box, b, rng) => hunchOf(k, box.H * SIEGE, b, rng)), buildName: CONCEPT_BUILDS, tallness: SIEGE * 1.15 },
  { ...machine('hunch-mech-industry', 'hunchback mech over two lanes', 'industry', 2, 1, (k, box, b, rng) => hunchOf(k, box.H * SIEGE_INDUSTRY, b, rng)), buildName: CONCEPT_BUILDS, tallness: SIEGE_INDUSTRY * 1.15 },
  { ...machine('hunch-tracks-titan', 'hunchback mech over two lanes, on tracks', 'titan', 2, TRACKED_SHARE, (k, box, b, rng) => hunchOf(k, box.H * SIEGE, b, rng, undefined, undefined, true)), buildName: CONCEPT_BUILDS, tallness: SIEGE * 1.15 },
  { ...machine('hunch-tracks-industry', 'hunchback mech over two lanes, on tracks', 'industry', 2, TRACKED_SHARE, (k, box, b, rng) => hunchOf(k, box.H * SIEGE_INDUSTRY, b, rng, undefined, undefined, true)), buildName: CONCEPT_BUILDS, tallness: SIEGE_INDUSTRY * 1.15 },
  {
    ...machine('hunch-foot-titan', 'hunchback mech, a foot moving or walking', 'titan', 2, 0, (k, box, b, rng) => hunchOf(k, box.H * SIEGE, 0, rng, footOfBuild(b), walkOfBuild(b))),
    builds: 14, buildName: (b: number) => FOOT_BUILDS[b].name, tallness: SIEGE * 1.15, foot: true,
  },
  {
    ...machine('hunch-foot-industry', 'hunchback mech, a foot moving or walking', 'industry', 2, 0, (k, box, b, rng) => hunchOf(k, box.H * SIEGE_INDUSTRY, 0, rng, footOfBuild(b), walkOfBuild(b))),
    builds: 14, buildName: (b: number) => FOOT_BUILDS[b].name, tallness: SIEGE_INDUSTRY * 1.15, foot: true,
  },
  {
    ...machine('stilt-lander', 'stilt lander over three lanes', 'titan', 3, 1, (k, box, b, rng) => { const d = conceptDice(rng); return stiltMech(k, rng, { H: box.H * STILT, b: b % 3, cx: COLUMN, wide: COLUMN, toward: d.toward, faction: d.faction }); }),
    buildName: CONCEPT_BUILDS, tallness: STILT * 1.15,
  },
  machine('felled-titan-2', 'felled mech', 'titan', 2, 1, (k, box, b, rng) => felledOf(k, box, 2, b, rng)),
  machine('landship', 'landship', 'titan', 3, 1, landship),
  // A three-lane mech (tuning.mechLanes, mechArches; Ed, 2026-12-12, question 608: "3 lane mechs can fill the outer
  // lanes"): an arch, a foot in each outer lane, the middle open; the three-lane giant for now, 15 m tall. Worn only where
  // the rules make one (an obstacle's `mech`); build 1 on tracks.
  {
    ...machine('mech-arch-3', 'mech over three lanes (arch)', 'titan', 3, 0, (k, box, b, rng) => walkersNow() ? walkerFor(k, rng, 3, range(rng, 0, 1) < 0.15 ? 2 : range(rng, 0, 1) < 0.4 ? 1 : 0, undefined, undefined, b === 1) : fortressMech(k, rng, { H: MECH_HEIGHT[3], n: 3, gait: b === 1 ? 9 : 0, b: range(rng, 0, 1) < 0.15 ? 2 : range(rng, 0, 1) < 0.4 ? 1 : 0, col: COLUMN, halfLength: box.L, faction: factionOf(rng) })),
    builds: 2, buildName: (b: number) => (b === 1 ? 'on tracks' : 'on legs'), arch: true, tallness: (MECH_HEIGHT[3] / 7) * 1.15, mechLanesOnly: true,
  },
  // The giant mechs, the fortress class (Ed, 2026-12-10, question 567 and his rulings): walking platforms across three,
  // four and five lanes, worn only where the rules make one (an obstacle's `giant`), the build its gait.
  ...GIANTS,
  { ...machine('siege-mech-3', 'siege mech over three lanes', 'titan', 3, 1, (k, box, b, rng) => siegeOf(k, box.H * SIEGE, b, rng, 3)), builds: 3, buildName: SIEGE_BUILDS, tallness: SIEGE * 1.15 },
  { ...machine('crawler-transporter', 'crawler transporter', 'titan', 3, 1, crawlerTransporter), tallness: 1.2 },
  machine('mobile-factory', 'mobile factory', 'titan', 3, 1, mobileFactory),
  machine('felled-titan-3', 'felled mech across three lanes', 'titan', 3, 1, (k, box, b, rng) => felledOf(k, box, 3, b, rng)),
  // Titan arches (tuning.titanArches): three lanes, the middle a lit passage, open in the rules.
  { ...machine('straddle-crane', 'straddle crane (arch)', 'titan', 3, 1, straddleCrane), arch: true, tallness: 1.35 },
  // The huge band's own colossi (tuning.hugeVehicles; Ed, 2026-12-08, question 491), taller decade by decade.
  { ...machine('launch-crawler', 'launch crawler', 'colossus', 1, 2.5, launchCrawler), colossus: { base: 9, grow: 0.22 } },
  { ...machine('radar-crawler', 'radar crawler', 'colossus', 1, 2.5, radarCrawler), colossus: { base: 9, grow: 0.22 } },
];

/**
 * The big machines also drawn as colossi in the huge band (Ed, 2026-12-08, question 491: trucks, tanks, war machines
 * and titans share it with the spires), larger there: on the titans' box, 1.6 times their own height and growing.
 */
// (Not the artillery, the missile carrier nor the felled titan: their size is set by their barrel, canister or body
// lying down, so they would not grow with the number. The heavy tanks and land fortresses are colossi too: `TANKS`.)
export const COLOSSAL = ['light-mech', 'hover-tank', 'line-mech', 'war-mech', 'light-mech-striding', 'super-tank', 'war-mech-striding'];
for (const v of MACHINES) if (COLOSSAL.includes(v.id)) v.classes.push('colossus');

/** A variant's box as a colossus at a tier (see `Variant.colossus`): the titans' length and width, its own height, growing. */
export function colossusBox(v: Variant, tier: number): Box {
  const own = v.classes[0] === 'colossus' ? 7 : CLASS_SHAPE[v.classes[0] as Exclude<SizeClass, 'huge'>].height * 1.6;
  const { base, grow } = v.colossus ?? { base: own, grow: 0.08 };
  return { ...boxOf('colossus'), H: base * (1 + grow * tier) };
}

// --- Tanks (tanks.ts; Ed, 2026-12-08: "more kinds of tank ... 1, 2, and 3 lane") --------------------

/** How far a one-lane tank's turret may swing (its gun stays near its lane): the drone's short gun may turn right round. */
export const REACH: Record<TankStyle, number> = { drone: Math.PI, scout: 0.75, battle: 0.75, heavy: 1.4, fortress: Math.PI };

/** A tank's spec for a box: its style and state, its paint and its aim from the build's dice. */
export function tankSpec(k: Kit, rng: Rng, style: TankStyle, state: TankState, len: number, width: number, height: number, reach = Math.PI, over: Partial<TankSpec> = {}): TankSpec {
  const paint = pick(rng, TANK_PAINTS);
  const spec: TankSpec = { style, state, len, width, height, paint, ...aim(k, reach), ...over };
  // Its faction (Ed, 2026-12-12: "tanks can have the same faction paints as the mechs do"), from the build's dice after
  // its paint and aim, so those fall as before; worn only while it is sound or burning (tanks.ts `tankLook`).
  const faction = factionOf(rng);
  const dye = Math.floor(range(rng, 0, 1e9));
  if (!('faction' in over)) spec.faction = faction;
  spec.dye = dye;
  const look = tankLook(spec);
  // (its debris, and the paint under its pattern: one of its faction's paints)
  if (look) spec.paint = look.paints[dye % look.paints.length];
  return spec;
}

/**
 * A one-lane tank: in its lane, facing away (`toward` false) or toward you, turned by the variant's angle class as a
 * turned car is (`turned`: full size across, so it may reach into the next lane in the drawing only; inside its box
 * along the road). The guns are shorter than on the bigger pieces, so they stay near the box.
 */
export function laneTank(k: Kit, rng: Rng, box: Box, style: TankStyle, state: TankState, toward: boolean, skew: number, over: Partial<TankSpec> = {}): number {
  // In the long boxes (the large class, the war machines) a tank filling the length would be a stretched box: it
  // takes about two thirds of it, and stands lower than the lorries (a tank is low), its gun reaching on.
  const long = box.L / box.W > 3;
  const len = box.L * 2 * (style === 'drone' ? 0.86 : long ? 0.62 : 0.76);
  const height = box.H * (over.height ?? (long ? 0.72 : 1));
  const s = tankSpec(k, rng, style, state, len, box.W * 2 * 0.92, height, REACH[style], { gunScale: long ? 0.95 : 0.8, ...over, height });
  let top = 0;
  const f = turned(k, s.len, s.width, (toward ? Math.PI : 0) + skew, box, () => {
    top = tankBody(k, s);
  });
  return top * f;
}

export const TANK_NAMES = (names: string[]) => (b: number): string => names[b] ?? '';

export const TANKS: Variant[] = [
  // One lane, among the cars (17, 19): a low autonomous drone tank.
  {
    id: 'drone-tank', name: 'autonomous drone tank', classes: ['car'], lanes: 1, angles: 3, weight: 1.5, builds: 4, tank: true,
    buildName: TANK_NAMES(['away', 'toward', 'burnt out, away', 'abandoned, toward']),
    build(k, box, b, rng, skew) {
      const top = laneTank(k, rng, box, 'drone', (['sound', 'sound', 'burnt', 'abandoned'] as TankState[])[b], b % 2 === 1, skew, { height: 0.9 });
      return { top, debris: OLIVE, light: new THREE.Color(1, 0.3, 0.25), lightPower: 20 };
    },
  },
  // One lane, among the vans (23 to 31): a light scout tank.
  {
    id: 'scout-tank', name: 'light scout tank', classes: ['van'], lanes: 1, angles: 2, tallness: 1.65, weight: 1.5, builds: 4, tank: true,
    buildName: TANK_NAMES(['away', 'toward', 'abandoned, away', 'burning, toward']),
    build(k, box, b, rng, skew) {
      const top = laneTank(k, rng, box, 'scout', (['sound', 'sound', 'abandoned', 'burning'] as TankState[])[b], b % 2 === 1, skew);
      return { top, debris: OLIVE, light: b === 3 ? new THREE.Color(1, 0.42, 0.06) : NEUTRAL.clone(), lightPower: 22 };
    },
  },
  // One lane, among the large (37 to 61): a main battle tank, and a wreck of one.
  {
    id: 'battle-tank', name: 'main battle tank', classes: ['truck', 'heavy'], lanes: 1, angles: 2, weight: 1, builds: 4, tank: true,
    buildName: TANK_NAMES(['away', 'toward', 'abandoned, away', 'burning, toward']),
    build(k, box, b, rng, skew) {
      const top = laneTank(k, rng, box, 'battle', (['sound', 'sound', 'abandoned', 'burning'] as TankState[])[b], b % 2 === 1, skew);
      return { top, debris: OLIVE, light: b === 3 ? new THREE.Color(1, 0.42, 0.06) : NEUTRAL.clone(), lightPower: 26 };
    },
  },
  {
    id: 'tank-wreck', name: 'wrecked tank', classes: ['truck', 'heavy'], lanes: 1, angles: 2, weight: 0.5, builds: 2, tank: true,
    buildName: TANK_NAMES(['turret blown off, away', 'burnt out, toward']),
    build(k, box, b, rng, skew) {
      const top = laneTank(k, rng, box, 'battle', b ? 'burnt' : 'blown', b === 1, skew);
      return { top, debris: CHAR, light: new THREE.Color(1, 0.42, 0.06), lightPower: 30 };
    },
  },
  // One lane, among the war machines (101 to 139): a heavy siege tank.
  {
    id: 'siege-tank', name: 'heavy siege tank', classes: ['war'], lanes: 1, angles: 2, weight: 1, builds: 3, tank: true,
    buildName: TANK_NAMES(['away', 'toward', 'burning, away']),
    build(k, box, b, rng, skew) {
      const top = laneTank(k, rng, box, 'heavy', b === 2 ? 'burning' : 'sound', b === 1, skew, { height: 0.55 });
      return { top, debris: MACHINE.warGrey, lightPower: 32 };
    },
  },
  // One lane, 67 to 97 in place of the industrial machines (Ed, 2026-12-09: "bigger tanks"), and drawn larger as colossi:
  // a heavy tank longer and taller than the war machines' siege tank, and a land fortress, the three-lane fortress tank
  // brought down to one lane (its guns kept near its lane). A colossus's height grows slowly with its number (a tank is
  // low; it would be a block at the ceiling).
  {
    id: 'heavy-tank', name: 'heavy tank', classes: ['industry', 'colossus'], lanes: 1, angles: 2, weight: 2, builds: 4, tank: true,
    colossus: { base: 5, grow: 0.05 },
    buildName: TANK_NAMES(['away', 'toward', 'burning, away', 'abandoned, toward']),
    build(k, box, b, rng, skew) {
      const top = laneTank(k, rng, box, 'heavy', (['sound', 'sound', 'burning', 'abandoned'] as TankState[])[b], b % 2 === 1, skew, { len: box.L * 2 * 0.78, height: 0.8, gunScale: 1 });
      return { top, debris: MACHINE.warGrey, light: b === 2 ? new THREE.Color(1, 0.42, 0.06) : NEUTRAL.clone(), lightPower: 34 };
    },
  },
  {
    id: 'land-fortress', name: 'land fortress', classes: ['industry', 'colossus'], lanes: 1, angles: 2, weight: 2, builds: 3, tank: true,
    colossus: { base: 5, grow: 0.05 },
    buildName: TANK_NAMES(['away', 'toward', 'burning, away']),
    build(k, box, b, rng, skew) {
      const top = laneTank(k, rng, box, 'fortress', b === 2 ? 'burning' : 'sound', b === 1, skew, { len: box.L * 2 * 0.86, height: 0.85, gunScale: 0.9, ...aim(k, 0.3) });
      return { top, debris: MACHINE.warGrey, light: b === 2 ? new THREE.Color(1, 0.42, 0.06) : NEUTRAL.clone(), lightPower: 38 };
    },
  },
  // Two lanes, among the large: a battle tank across both, broadside or half-turned.
  {
    id: 'tank-across', name: 'battle tank across two lanes', classes: ['truck', 'heavy'], lanes: 2, weight: 1, builds: 4, tank: true,
    buildName: TANK_NAMES(['across, nose left', 'across, nose right', 'half-turned', 'across, turret blown off']),
    build(k, box, b, rng) {
      const across = b !== 2;
      const len = across ? COLUMN + box.W * 2 * 1.45 : box.L * 2 * 0.85;
      const s = tankSpec(k, rng, 'battle', b === 3 ? 'blown' : 'sound', len, across ? Math.min(box.L * 2 * 0.85, len * 0.5) : COLUMN * 1.05, box.H * 0.95);
      const heading = b === 0 ? Math.PI / 2 : b === 1 ? -Math.PI / 2 : b === 3 ? Math.PI / 2 + 0.15 : 0.6 * (k.roll(0.5) ? 1 : -1);
      let top = 0;
      // Half-turned, it sits a little nearer you, so both lanes are closed within the hit-box's nearer half.
      k.frame([COLUMN / 2, 0, across ? 0 : 0.8], [0, heading, 0], 1, () => {
        top = tankBody(k, s);
      });
      return { top, debris: s.paint, light: b === 3 ? new THREE.Color(1, 0.42, 0.06) : NEUTRAL.clone(), lightPower: 30 };
    },
  },
  // Two lanes, among the vans: two scout tanks, one each way, tank traps and wire between.
  {
    id: 'scout-pair', name: 'two scout tanks', classes: ['van'], lanes: 2, tallness: 1.65, weight: 1, builds: 2, tank: true,
    buildName: TANK_NAMES(['one away, one toward', 'one toward, one burning']),
    build(k, box, b, rng) {
      const len = box.L * 2 * 0.78;
      const w = box.W * 2 * 0.95;
      const a = tankSpec(k, rng, 'scout', 'sound', len, w, box.H, Math.PI);
      const c = tankSpec(k, rng, 'scout', b ? 'burning' : 'abandoned', len, w, box.H, Math.PI);
      k.frame([0, 0, -0.2], [0, b ? Math.PI - 0.25 : 0.22, 0], 1, () => tankBody(k, a));
      k.frame([COLUMN, 0, 0.3], [0, b ? 0.3 : Math.PI + 0.28, 0], 1, () => tankBody(k, c));
      // Tank traps (three crossed girders) and coils of wire in the gap (nothing to slip between).
      for (const z of [-box.L * 0.5, box.L * 0.15]) hedgehog(k, [COLUMN / 2, 0, z], 0.9, range(k.seeds, 0, 2.1));
      k.cable([0.2, 0.5, box.L * 0.75], [COLUMN - 0.2, 0.5, box.L * 0.7], 0.15, 0.03, C.steel);
      return { top: box.H * 1.05, debris: OLIVE, light: b ? new THREE.Color(1, 0.42, 0.06) : NEUTRAL.clone(), lightPower: 30 };
    },
  },
  // Two lanes, among the war machines: a twin-gun heavy tank.
  {
    id: 'twin-heavy', name: 'twin-gun heavy tank', classes: ['war'], lanes: 2, weight: 1, builds: 3, tank: true,
    buildName: TANK_NAMES(['away', 'toward', 'across, burning']),
    build(k, box, b, rng) {
      const { cx, hw } = spanOf(2, box.W);
      const across = b === 2;
      const len = across ? hw * 2 + 0.6 : box.L * 2 * 0.86;
      const s = tankSpec(k, rng, 'heavy', across ? 'burning' : 'sound', len, across ? Math.min(box.L * 1.4, 4.6) : hw * 2 * 0.96, box.H * 0.8);
      let top = 0;
      k.frame([cx, 0, 0], [0, b === 0 ? 0 : b === 1 ? Math.PI : Math.PI / 2, 0], 1, () => {
        top = tankBody(k, s);
      });
      return { top, debris: s.paint, lightPower: 36 };
    },
  },
  // Two lanes, 67 to 97 (and as a colossus): a fortress tank across both, bigger than the twin-gun heavy.
  {
    id: 'fortress-two', name: 'fortress tank across two lanes', classes: ['industry', 'colossus'], lanes: 2, weight: 1, builds: 3, tank: true,
    colossus: { base: 5, grow: 0.05 },
    buildName: TANK_NAMES(['away', 'toward', 'across, burning']),
    build(k, box, b, rng) {
      const { cx, hw } = spanOf(2, box.W);
      const across = b === 2;
      const len = across ? hw * 2 + 0.8 : box.L * 2 * 0.9;
      const s = tankSpec(k, rng, 'fortress', across ? 'burning' : 'sound', len, across ? Math.min(box.L * 1.4, 5.2) : hw * 2 * 0.97, box.H * 0.9);
      let top = 0;
      k.frame([cx, 0, 0], [0, b === 0 ? 0 : b === 1 ? Math.PI : Math.PI / 2, 0], 1, () => {
        top = tankBody(k, s);
      });
      return { top, debris: s.paint, light: across ? new THREE.Color(1, 0.42, 0.06) : NEUTRAL.clone(), lightPower: 40 };
    },
  },
  // Three lanes, among the titans (149 to 199): a fortress tank, and a graveyard of wrecks.
  {
    id: 'fortress-tank', name: 'fortress tank', classes: ['titan'], lanes: 3, weight: 1, builds: 4, tank: true,
    buildName: TANK_NAMES(['away', 'toward', 'across', 'half-turned, burning']),
    build(k, box, b, rng) {
      const { cx, hw } = spanOf(3, box.W);
      const len = b === 2 ? hw * 2 + 1.0 : b === 3 ? box.L * 2 * 0.75 : box.L * 2 * 0.9;
      const s = tankSpec(k, rng, 'fortress', b === 3 ? 'burning' : 'sound', len, b === 2 ? Math.min(box.L * 1.4, 6) : b === 3 ? hw * 2 * 0.86 : hw * 2 * 0.98, box.H * 0.72);
      let top = 0;
      k.frame([cx, 0, 0], [0, [0, Math.PI, Math.PI / 2, 0.25 * (k.roll(0.5) ? 1 : -1)][b], 0], 1, () => {
        top = tankBody(k, s);
      });
      return { top, debris: s.paint, light: b === 3 ? new THREE.Color(1, 0.42, 0.06) : NEUTRAL.clone(), lightPower: 44 };
    },
  },
  {
    id: 'tank-graveyard', name: 'tank graveyard', classes: ['titan'], lanes: 3, weight: 0.5, builds: 2, tank: true,
    buildName: TANK_NAMES(['three wrecks', 'three wrecks, burning']),
    build(k, box, b, rng) {
      const len = box.L * 0.8;
      const w = 2.2;
      const h = box.H * 0.36;
      // Two wrecks in the outer lanes, further off; one across the middle nearer you, turret blown off.
      k.frame([0, 0, -2.6], [0, 0.2, 0], 1, () => tankBody(k, tankSpec(k, rng, 'battle', 'burnt', len, w, h)));
      k.frame([2 * COLUMN, 0, -2.4], [0, Math.PI - 0.25, 0], 1, () => tankBody(k, tankSpec(k, rng, 'battle', b ? 'burning' : 'abandoned', len, w, h, Math.PI, { faction: undefined })));
      k.frame([COLUMN, 0, 2.3], [0, Math.PI / 2 + 0.12, 0], 1, () => tankBody(k, tankSpec(k, rng, 'battle', 'blown', COLUMN * 1.7, 2.4, h)));
      for (const [x, z] of [[COLUMN * 0.5, 4.5], [COLUMN * 1.5, 4.8], [-0.4, 3.0], [2 * COLUMN + 0.4, 3.2]]) hedgehog(k, [x, 0, z], 1.0, range(k.seeds, 0, 2.1));
      return { top: h * 1.1, debris: CHAR, light: new THREE.Color(1, 0.42, 0.06), lightPower: 44 };
    },
  },
];

// --- The catalogue -------------------------------------------------------------------
