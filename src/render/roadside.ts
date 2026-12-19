/**
 * Mechs beside the road (Ed, 2026-12-10, question 571: "mechs can also be placed off to the side of the road, towering
 * over it; they don't HAVE to be in lanes", and "a few from the same faction lined up / doing a drill / preparing /
 * launching missiles"): scenery, drawing only, no hit-box. Scenes of same-faction mechs stand on the ground beside the
 * road, towering over it: a lone sentinel watching the road, a line of mechs of one faction marching up the road, a
 * drill (a line moving in step), a missile battery raising its launchers together, a pair. River crossings have set
 * pieces of their own in the open space beside the bridge (`riverScene`): larger, wading the river or on the quays,
 * a column walking across. About one scene every 3.2 km ridden, the two together (Ed, question 577).
 *
 * Where: a scene's place every `spacing` metres along the road, each place's scene (or none) from a hash of which place
 * it is, never from the dice (the same stretch of road always has the same scenes, and the rules' seeded runs are
 * untouched). A scene stands only where the roadside is free (World.roadsideSpot: no river, broken deck, drawbridge,
 * fork, joining or splitting road on that side, gantry or footbridge, and only with the road on the ground), and never
 * over the road at ride height: every part of a mech below 2.5 m drawn keeps to a narrow footprint (mechs.ts), and the
 * footprint stands `gap` metres clear of the corridor's edge, outside the lamps and gantry posts.
 *
 * Cost: each mech is the obstacles' own merged meshes and materials (Obstacles.makeSceneryHolder): no shader program;
 * its draw calls (paint, metal, lights, graffiti) only while it is in view, at most `most` mechs at once. Models are built
 * within the obstacles' build budget while still far off in the haze (beyond `spawn`), or the scene is not shown.
 */
import { budgetNow } from '../perf';
import * as THREE from 'three';
import { inHyperspace, OBSTACLE_SCALE, type SimState } from '../sim/sim';
import { itemHash, itemSigned } from './uneven';
import { RIVER, type Crossing } from './rivers';
import { FACTION_COUNT, MECH_CLEAR } from './mechs';
import { ROADSIDE_MECH, TANKS, variantModel } from './obstacleCatalogue';
import { canDuel, type Fighter } from './duels';
import type { Fight, Model } from './obstacleModels';
import type { Obstacles, SceneryHolder } from './obstacles';
import type { World } from './world';
import { switches } from '../urlParams';

export const ROADSIDE = {
  /** a scene's place every this many metres along the road, moved up to half a spacing by its hash */
  spacing: 170,
  /**
   * About one roadside scene every this many metres of road before the roadside's exclusions (times `look.roadside`):
   * with those and a river crossing's set piece (`river`) about one scene every 3.2 km ridden (Ed, question 577:
   * "about twice as often as we see bridges currently"). Measured with scripts/roadside-rate.cjs: 22 scenes over 72 km
   * on six seeds, one every 3.3 km (16 roadside, 6 at crossings).
   */
  every: 450,
  /** scenes are considered from this far behind the bikes to this far ahead */
  behind: 60,
  ahead: 320,
  /** from this number up: the numbers where mechs stand in the road (37, the scouts) */
  from: 37,
  /** drawn this many times the obstacles' scale: a titan's mech about 24 m tall, towering over the road */
  scale: 1.6,
  /** metres between the corridor's edge and the nearest part of a mech below 2.5 m drawn (outside lamps and gantry posts) */
  gap: 1.8,
  /** the most mechs drawn at once beside the road, and in all (a river's field of mechs takes up to twelve more) */
  most: 8,
  pool: 16,
  /**
   * a scene is decided (its models built, its place checked) while its start is between `spawn` and `ahead` metres
   * off, in the haze: its mechs stretch on behind it, all within the 400 m the road's drawn edges are known for
   */
  spawn: 250,
  /** no scene this close to hyperspace (before it, after it) */
  voidBefore: 700, voidAfter: 300,
  /**
   * River crossings' set pieces (Ed, 2026-12-10: "rivers are a good time to show bot scenes - there's big open space
   * where you can have larger set pieces and movement"): every crossing has one, its mechs drawn this many times the
   * obstacles' scale (about 39 m tall, 25 m over the road from the water), at least `clear` metres outside the road's edge (clear of the bridge's towers
   * and cables), wading the river `wade` metres deep in it or on the quays; a column wading across walks at `walk` m/s.
   */
  river: { scale: 2.6, clear: 12, wade: 3, walk: 2.6, decide: 900, fieldRows: 4, fieldCols: 3 },
};

/**
 * Opponents beside the road (Ed, 2026-12-10, through the coordinator: live mechs and tanks on the road are too few and
 * too far apart to fight each other often, so "a lone live mech or tank on the road fighting a scenery opponent beside
 * the road"): a share of the road's live mechs and tanks (`pick` times `look.duels` over its default, from the
 * obstacle's id) are each given a mech beside the road, a gunner of one faction, standing on the roadside nearer it
 * `ahead` metres up the road from it (or behind, for a tank that can only turn its gun toward you), placed like the
 * scenes' mechs (World.roadsideSpot: never by a river, broken deck, drawbridge, fork, joining or splitting road,
 * gantry or footbridge, nor with the road up on a level; outside the lamps, nothing of it over the road below 2.5 m),
 * and never within `apart` metres of a scene's mech on that side. Decided once, in the haze (`decide` metres off at
 * most, `least` at least), and kept until it has passed behind; the pair fight (duels.ts), drawing only.
 */
export const FOES = {
  pick: 0.8,
  ahead: [40, 65, 25, -35, -55],
  decide: 330,
  least: 110,
  apart: 40,
  /** the most opponents drawn at once */
  most: 4,
  /** gunners: Longbow and Hailstorm (MECH_DESIGNS' order) */
  gunners: [1, 5],
};

/**
 * The fighter id (duels.ts, negative, never an obstacle's nor an opponent's, `-1 - id`) of a scene's mech: a roadside
 * scene's member `i` at place `item`, or a river set piece's member at the crossing starting at `start` (river).
 */
export function sceneFid(item: number, i: number, river = false): number {
  return -((river ? 2e9 : 1e9) + Math.floor(item) * 8 + i);
}

/** A road machine that cannot fight, as a fighter for placing its roadside opponent only (never handed to the duels). */
const UNARMED: Fight = { kind: 'tank', gun: false, pivot: [0, 0, 0], front: -Math.PI / 2, muzzle: [0, 1, 0], chest: [0, 1, 0] };

/** The default share of the fights (look.duels), against which `FOES.pick` is scaled. */
const DUELS_DEFAULT = 0.35;

/** A road fighter's opponent beside the road, from its id alone: which side, which gunner, which faction, its variation. */
export function foeFor(id: number, x: number, beside?: -1 | 1): { side: -1 | 1; builds: number[]; variation: number } {
  const h = (salt: number) => itemHash(id, salt);
  const side: -1 | 1 = beside ?? (x < 0 ? -1 : 1);
  const faction = Math.floor(h(602) * FACTION_COUNT);
  const first = FOES.gunners[Math.floor(h(603) * 2)];
  const builds = [first, ...FOES.gunners.filter((d) => d !== first)].map((d) => d + 6 * faction + 6 * FACTION_COUNT * Math.floor(h(604) * 7));
  return { side, builds, variation: Math.floor(h(605) * 1000) };
}

export type SceneKind = 'sentinel' | 'lineup' | 'drill' | 'battery' | 'pair' | 'tanks';
/** Which way a mech faces: the road, up the road (away from the riders), or down it (toward them). */
export type Facing = 'road' | 'up' | 'down';
export interface Member {
  /** ROADSIDE_MECH's build: design + 6 × faction + 6 × FACTION_COUNT × parts seed (7: the design's own parts) */
  build: number;
  /** a different variation is the same mech moving to its own phase; the same is in step */
  variation: number;
  facing: Facing;
  /** the other side of the road from its scene's (a pair across the road: Ed, 2026-12-13), standing level with the first */
  across?: true;
  /** a tank of the catalogue's (`TANKS`), not a mech: `build` its build (Ed, 2026-12-13, question 630: more armed machines) */
  tank?: 'heavy-tank' | 'land-fortress';
}
export interface Scene {
  item: number;
  /** which of its members fight each other (their indices), as staged pairs (duels.ts) */
  foes?: [number, number][];
  /** where along the road it starts (its first mech), metres */
  d: number;
  side: -1 | 1;
  kind: SceneKind;
  members: Member[];
}

// (Each scene is an event, rare enough: the more spectacular kinds the commoner, Ed's question 577.)
// (Tanks parked beside the road too, armed machines for the fights: Ed, 2026-12-13, question 630, "Both of those".)
const KINDS: [SceneKind, number][] = [['sentinel', 0.08], ['lineup', 0.24], ['drill', 0.18], ['battery', 0.22], ['pair', 0.1], ['tanks', 0.18]];
const HAILSTORM = 5;
/** the gunners among the designs (MECH_DESIGNS' order): Longbow and Hailstorm */
const GUNNERS = [1, 5];
/** Where a scene's place is taken, it tries these shifts along the road (metres), in turn. */
const SHIFTS = [0, 25, 50, -25, 75];
const PRESET_SEED = 7;

/** The scene at place `item` along the road, or null: pure, from the place's hash alone. */
export function roadsideScene(item: number, share: number): Scene | null {
  if (itemHash(item, 401) >= share) return null;
  const h = (salt: number) => itemHash(item, salt);
  const side: -1 | 1 = h(402) < 0.5 ? -1 : 1;
  let r = h(403);
  let kind: SceneKind = 'sentinel';
  for (const [k, w] of KINDS) {
    if (r < w) {
      kind = k;
      break;
    }
    r -= w;
  }
  if (ROAD_FORCE && KINDS.some(([k]) => k === ROAD_FORCE)) kind = ROAD_FORCE as SceneKind;
  const faction = Math.floor(h(404) * FACTION_COUNT);
  const design = Math.floor(h(405) * 6);
  const seed = Math.floor(h(406) * 7);
  const build = (d: number, s = seed) => d + 6 * faction + 6 * FACTION_COUNT * s;
  const v = Math.floor(h(407) * 1000);
  let members: Member[];
  if (kind === 'sentinel') members = [{ build: build(design), variation: v, facing: h(408) < 0.6 ? 'road' : 'down' }];
  else if (kind === 'lineup') {
    // One faction marching up the road, or turned to it: each its own design and parts, each in its own time.
    const n = 3 + Math.floor(h(409) * 2);
    const facing: Facing = h(408) < 0.5 ? 'up' : 'road';
    members = Array.from({ length: n }, (_, i) => ({ build: build((design + i) % 6, (seed + i) % 7), variation: v + i, facing }));
  } else if (kind === 'drill') {
    // A drill: one mech's model in a row, so every one moves in step.
    const n = 3 + Math.floor(h(409) * 2);
    members = Array.from({ length: n }, () => ({ build: build(design), variation: v, facing: 'road' as Facing }));
  } else if (kind === 'tanks') {
    // Two or three tanks parked along the roadside (heavy tanks and land fortresses, sound, facing the road or up it):
    // armed machines for the fights to find (duels.ts crossfire).
    const n = 2 + Math.floor(h(414) * 2);
    const facing: Facing = h(415) < 0.5 ? 'road' : 'up';
    members = Array.from({ length: n }, (_, i) => ({ build: Math.floor(itemHash(item, 420 + i) * 2), variation: v + i, facing, tank: itemHash(item, 430 + i) < 0.5 ? 'heavy-tank' as const : 'land-fortress' as const }));
  } else if (kind === 'battery') {
    // Missile mechs in a row facing up the road, their launchers raised and lowered together.
    const n = 2 + Math.floor(h(409) * 2);
    members = Array.from({ length: n }, () => ({ build: build(HAILSTORM, PRESET_SEED), variation: v, facing: 'up' as Facing }));
  } else {
    // A pair of two factions fighting (the coordinator, 2026-12-10, after Ed's fights): face to face along the roadside,
    // the nearer a gunner (Longbow or Hailstorm) so they fight with guns, its opponent any design of another faction.
    const other = (faction + 1 + Math.floor(h(411) * (FACTION_COUNT - 1))) % FACTION_COUNT;
    const gunner = GUNNERS[Math.floor(h(412) * 2)];
    // Half of them across the road from each other (Ed, 2026-12-13: "They can also be on opposite sides of the road"):
    // two gunners facing each other over the road, a little apart along it, shooting across it high (duels.ts).
    if (h(413) < 0.5) {
      members = [
        { build: gunner + 6 * faction + 6 * FACTION_COUNT * seed, variation: v, facing: 'road' },
        { build: GUNNERS[(GUNNERS.indexOf(gunner) + 1) % 2] + 6 * other + 6 * FACTION_COUNT * ((seed + 1) % 7), variation: v + 1, facing: 'road', across: true },
      ];
      return { item, d: item * ROADSIDE.spacing + h(410) * ROADSIDE.spacing * 0.5, side, kind, members, foes: [[0, 1]] };
    }
    members = [
      { build: gunner + 6 * faction + 6 * FACTION_COUNT * seed, variation: v, facing: 'up' },
      { build: ((design + 3) % 6) + 6 * other + 6 * FACTION_COUNT * ((seed + 1) % 7), variation: v + 1, facing: 'down' },
    ];
    return { item, d: item * ROADSIDE.spacing + h(410) * ROADSIDE.spacing * 0.5, side, kind, members, foes: [[0, 1]] };
  }
  return { item, d: item * ROADSIDE.spacing + h(410) * ROADSIDE.spacing * 0.5, side, kind, members };
}

/** A mech of a river crossing's set piece: where it stands or walks, and how. */
export interface RiverMember extends Member {
  side: -1 | 1;
  /** metres outside the road's edge */
  out: number;
  /** where along the road it starts, and (walking) the stretch it keeps to, metres */
  d: number;
  lo: number;
  hi: number;
  /** metres a second along the road it walks (0 stands) */
  walk: number;
  /** wading the river, or on a quay */
  wading: boolean;
}
export type RiverKind = 'none' | 'lone' | 'ford' | 'crossing' | 'battery' | 'standoff' | 'field';
export interface RiverScene {
  kind: RiverKind;
  members: RiverMember[];
  /** which of its members fight each other (their indices), as staged pairs (duels.ts) */
  foes?: [number, number][];
}
// (Not every crossing has a set piece, and not every one is big: Ed, 2026-12-10, "variety, some have nothing, some just
// have one just moving".)
/** `?roadscene=pair` (or any kind) makes every roadside scene that kind, for review. */
const ROAD_FORCE = typeof location !== 'undefined' ? switches(location.search).get('roadscene') : null;
/** `?riverscene=ford` (or any kind) gives every crossing that set piece, for review. */
const RIVER_FORCE = typeof location !== 'undefined' ? switches(location.search).get('riverscene') : null;
const RIVER_KINDS: [RiverKind, number][] = [['none', 0.25], ['lone', 0.2], ['ford', 0.15], ['crossing', 0.1], ['battery', 0.1], ['standoff', 0.1], ['field', 0.1]];

/**
 * A river crossing's set piece (Ed, 2026-12-10: "rivers are a good time to show bot scenes - there's big open space
 * where you can have larger set pieces and movement"; and "not necessarily every crossing - variety, some have nothing,
 * some just have one just moving"), from the crossing alone (its start): **none** (a quarter of crossings); a **lone**
 * mech wading across beside the bridge, on its own (a quarter); a **ford**, a column of one
 * faction wading across the river beside the bridge, walking up or down it and halting in file at the far side; a
 * **crossing**, a column either side of the bridge; a **field** of one mech repeated in a grid in the water, standing
 * and moving exactly alike, facing the riders; a missile **battery** on the far quay facing the riders, raising
 * its launchers together; or a **standoff**, a line of one faction on the near quay facing a line of another on the
 * far quay across the water. The water runs from the crossing's `start` to its `end`, the quays 40 m either side.
 */
export function riverScene(start: number, end: number): RiverScene {
  const item = Math.floor(start);
  const h = (salt: number) => itemHash(item, salt);
  let r = h(501);
  let kind: RiverKind = 'ford';
  for (const [k, w] of RIVER_KINDS) {
    if (r < w) {
      kind = k;
      break;
    }
    r -= w;
  }
  if (RIVER_FORCE && RIVER_KINDS.some(([k]) => k === RIVER_FORCE)) kind = RIVER_FORCE as RiverKind;
  const C = ROADSIDE.river;
  const faction = Math.floor(h(502) * FACTION_COUNT);
  const design = Math.floor(h(503) * 6);
  const seed = Math.floor(h(504) * 7);
  const side: -1 | 1 = h(505) < 0.5 ? -1 : 1;
  const v = Math.floor(h(506) * 1000);
  const build = (d: number, f = faction, sd = seed) => d + 6 * f + 6 * FACTION_COUNT * sd;
  const members: RiverMember[] = [];
  // A column wading across on `s`: in file 22 m apart, walking up the river (away from the riders) or down it.
  const column = (s: -1 | 1, n: number, up: boolean, salt: number) => {
    const gap = 22;
    const out = C.clear + 3 + itemHash(item, salt) * 12;
    for (let i = 0; i < n; i++) {
      // The leader furthest along the way it walks; each halts in file short of the far side.
      const k = up ? n - 1 - i : i;
      const lo = start + 15 + k * gap;
      const hi = end - 15 - (n - 1 - k) * gap;
      members.push({
        build: build((design + i) % 6, faction, (seed + i) % 7), variation: v + i + salt, facing: up ? 'up' : 'down',
        side: s, out: out + itemSigned(item, salt + i) * 2.5, d: up ? lo : hi, lo, hi, walk: up ? C.walk : -C.walk, wading: true,
      });
    }
  };
  // A line on a quay at `d`, side by side going out from the road, all facing one way.
  const line = (s: -1 | 1, d: number, n: number, facing: Facing, b: (i: number) => number, sync: boolean) => {
    for (let i = 0; i < n; i++) members.push({ build: b(i), variation: sync ? v : v + i, facing, side: s, out: C.clear + 2 + i * 16, d, lo: d, hi: d, walk: 0, wading: false });
  };
  const up = h(507) < 0.5;
  if (kind === 'lone') column(side, 1, up, 540);
  else if (kind === 'ford') column(side, 3 + Math.floor(h(508) * 3), up, 510);
  else if (kind === 'crossing') {
    column(-1, 3, up, 520);
    column(1, 3, up, 530);
  } else if (kind === 'battery') line(side, end + 22, 3 + Math.floor(h(508) * 2), 'down', () => build(HAILSTORM, faction, PRESET_SEED), true);
  else if (kind === 'field') {
    // A field of mechs standing identically in the water (Ed, 2026-12-10: "a field of mechs all standing identically"):
    // one model in a grid, so every one stands and moves exactly alike, facing the riders.
    const b = build(design);
    for (let r = 0; r < C.fieldRows; r++) for (let c = 0; c < C.fieldCols; c++) {
      const d = start + 45 + r * 30;
      members.push({ build: b, variation: v, facing: 'down', side, out: C.clear + 4 + c * 21, d, lo: d, hi: d, walk: 0, wading: true });
    }
  } else if (kind === 'standoff') {
    // Two factions' lines either side of the water, exchanging fire across it (the coordinator, 2026-12-10): each mech on
    // the near quay with the one facing it on the far quay, the far line gunners so every pair fights with guns.
    const other = (faction + 1 + Math.floor(h(509) * (FACTION_COUNT - 1))) % FACTION_COUNT;
    line(side, start - 22, 3, 'up', (i) => build((design + i) % 6, faction, (seed + i) % 7), false);
    line(side, end + 22, 3, 'down', (i) => build(GUNNERS[(i + Math.floor(h(511) * 2)) % 2], other, (seed + i + 3) % 7), false);
    return { kind, members, foes: [[0, 3], [1, 4], [2, 5]] };
  }
  return { kind, members };
}

/** A model's footprint (model units): how far its parts below the clearance reach across (x) and along (z), and its whole span along x. */
interface Footprint { lowX: number; lowZ: number; spanX: number; spanZ: number }
const feet = new WeakMap<Model, Footprint>();
export function footprint(m: Model): Footprint {
  let f = feet.get(m);
  if (f) return f;
  f = { lowX: 0, lowZ: 0, spanX: 0, spanZ: 0 };
  for (const g of Object.values(m.geos)) {
    if (!g) continue;
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = Math.abs(p.getX(i));
      const z = Math.abs(p.getZ(i));
      f.spanX = Math.max(f.spanX, x);
      f.spanZ = Math.max(f.spanZ, z);
      if (p.getY(i) < MECH_CLEAR) {
        f.lowX = Math.max(f.lowX, x);
        f.lowZ = Math.max(f.lowZ, z);
      }
    }
  }
  feet.set(m, f);
  return f;
}

/**
 * The turn of a mech facing `facing` on `side` (radians about the upright; its front is -z). A mech's feet stand one
 * ahead of the other, so one turned square to the road would stand its stride across it: one watching the road is
 * turned a little toward it (its torso turns further toward the riders as they come, motion.ts).
 */
export const TOWARD_ROAD = 0.3;
export function yawOf(facing: Facing, side: -1 | 1): number {
  return facing === 'up' ? 0 : facing === 'down' ? Math.PI : side * (Math.PI - TOWARD_ROAD);
}

/** How far a mech turned by `yaw` reaches across the road (its low parts) and along it (all of it), in model units. */
export function reachOf(f: Footprint, yaw: number): { across: number; along: number } {
  const c = Math.abs(Math.cos(yaw));
  const n = Math.abs(Math.sin(yaw));
  return { across: f.lowX * c + f.lowZ * n, along: f.spanZ * c + f.spanX * n };
}

/** A scene's mech placed beside the road: its model, where it stands, and (a fighting pair's) its fighter id and partner. */
interface Placed { key: string; model: Model; x: number; d: number; yaw: number; fid?: number; partner?: number }

export class Roadside {
  private holders: SceneryHolder[] = [];
  /** which member each holder shows ("item:index") */
  private showing: (string | null)[] = [];
  /** places whose scene was turned down (the roadside taken, hyperspace near): not tried again until passed */
  private missed = new Set<number>();
  private models = new Map<string, Model>();

  constructor(private obstacles: Obstacles) {
    for (let i = 0; i < ROADSIDE.pool; i++) {
      this.holders.push(obstacles.makeSceneryHolder());
      this.showing.push(null);
    }
  }

  /** The model of a member, built now if there is room in the build budget, or null. */
  private model(m: Member): Model | null {
    const key = `${m.tank ?? ''}${m.build}:${m.variation}`;
    const have = this.models.get(key);
    if (have) return have;
    if (this.obstacles.buildRoom() <= 0) return null;
    const t0 = budgetNow();
    // (a parked tank: the catalogue's own, sound, as the road draws it: its build 0 or 1, facing away or toward)
    const model = m.tank ? variantModel(TANKS.find((v) => v.id === m.tank)!, m.build, 'industry', m.variation) : variantModel(ROADSIDE_MECH, m.build, 'titan', m.variation);
    this.obstacles.spendBuild(t0);
    this.models.set(key, model);
    return model;
  }

  /** Place a scene's mechs from `d` on: their places, 'wait' while a model waits for the build budget, or null. */
  private place(scene: Scene, d: number, world: World, scale: number): Placed[] | 'wait' | null {
    const placed: Placed[] = [];
    const d0 = d;
    for (const [i, m] of scene.members.entries()) {
      const model = this.model(m);
      if (!model) return 'wait';
      // (one across the road from its scene stands on the other side, 20 m on from the first)
      const side = m.across ? (-scene.side as -1 | 1) : scene.side;
      const yaw = yawOf(m.facing, side);
      const r = reachOf(footprint(model), yaw);
      if (m.across) d = d0 + 20;
      else if (i > 0) d += r.along * scale;
      const spot = world.roadsideSpot(d, side, ROADSIDE.gap + r.across * scale, r.along * scale);
      if (!spot) return null;
      placed.push({ key: `${scene.item}:${i}`, model, x: spot.x, d, yaw });
      d += r.along * scale;
    }
    return placed;
  }

  /** the scenes decided on, each mech's place along the road and across it: kept until the scene has passed */
  private accepted = new Map<number, Placed[]>();

  /** the river crossings' set pieces decided on, by the crossing's start, and when (this clock) */
  private rivers = new Map<number, { scene: RiverScene; models: (Model | null)[]; since: number }>();
  private clock = 0;

  update(dist: number, dt: number, world: World, state: SimState, share: number, crossings: readonly Crossing[]): void {
    const want: { key: string; model: Model; at: THREE.Vector3; yaw: number; scale: number; fid?: number; partner?: number }[] = [];
    // (A long first frame, or a frame after a pause, does not make the walkers jump.)
    this.clock += Math.min(Math.max(dt, 0), 0.1);
    const on = share > 0 && state.score >= ROADSIDE.from;
    const scale = OBSTACLE_SCALE * ROADSIDE.scale;
    const ground = world.roadsideGround;
    // A scene is decided once, far off in the haze (between `spawn` and `ahead`), and kept until it has passed behind:
    // it never appears or vanishes in view.
    for (const [item, placed] of this.accepted) if (placed[placed.length - 1].d < dist - ROADSIDE.behind) this.accepted.delete(item);
    if (!on) this.accepted.clear();
    // The river crossings' set pieces first: each decided once, as the crossing comes within `decide` metres, its models
    // built within the build budget over the next frames; kept until the crossing has passed behind.
    for (const [start, r] of this.rivers) if (!crossings.some((c) => c.start === start) || r.scene.members.every((m) => m.hi < dist - ROADSIDE.behind)) this.rivers.delete(start);
    if (!on) this.rivers.clear();
    if (on) {
      const C = ROADSIDE.river;
      const rscale = OBSTACLE_SCALE * C.scale;
      for (const c of crossings) {
        if (c.start - dist > C.decide || c.end + 60 < dist - ROADSIDE.behind) continue;
        let r = this.rivers.get(c.start);
        if (!r) this.rivers.set(c.start, (r = { scene: riverScene(c.start, c.end), models: [], since: this.clock }));
        for (const [i, m] of r.scene.members.entries()) {
          r.models[i] ??= this.model(m);
          const model = r.models[i];
          if (!model) continue;
          // A column wading walks on from where it began to where it halts; the rest stand.
          const t = this.clock - r.since;
          const d = Math.max(m.lo, Math.min(m.hi, m.d + m.walk * t));
          const y = world.roadsideGround - (m.wading ? RIVER.depth + C.wade : 0);
          // (a standoff's pairs fight across the water: their fighter ids and partners, duels.ts)
          const foe = r.scene.foes?.find((f) => f.includes(i));
          // (every member a fighter id: one not staged in a pair can still trade shots, duels.ts crossfire)
          const fid = sceneFid(c.start, i, true);
          const partner = foe ? sceneFid(c.start, foe[0] === i ? foe[1] : foe[0], true) : undefined;
          want.push({ key: `river:${c.start}:${i}`, model, at: new THREE.Vector3(m.side * (world.roadHalfWidth + m.out), y, -(d - dist)), yaw: yawOf(m.facing, m.side), scale: rscale, fid, partner });
        }
      }
    }
    if (on) {
      const first = Math.floor((dist + ROADSIDE.spawn) / ROADSIDE.spacing) - 1;
      const last = Math.ceil((dist + ROADSIDE.ahead) / ROADSIDE.spacing);
      for (let item = first; item <= last; item++) {
        if (this.accepted.has(item) || this.missed.has(item)) continue;
        const scene = roadsideScene(item, Math.min(1, (ROADSIDE.spacing / ROADSIDE.every) * share));
        if (!scene || scene.d > dist + ROADSIDE.ahead || scene.d < dist + ROADSIDE.spawn) continue;
        if (state.hyperspace.some((x) => scene.d > x.from - ROADSIDE.voidBefore && scene.d < x.to + ROADSIDE.voidAfter) || inHyperspace(state, scene.d)) {
          this.missed.add(item);
          continue;
        }
        // Its mechs one after another along the road, each its own length apart; all or none. Where the roadside is
        // taken it tries a little further along or back.
        let placed: Placed[] | null = null;
        let waiting = false;
        for (const shift of SHIFTS) {
          const tried = this.place(scene, scene.d + shift, world, scale);
          if (tried === 'wait') {
            waiting = true;
            break;
          }
          if (tried) {
            placed = tried;
            break;
          }
        }
        if (placed) {
          // (a scene's fighting pairs: their fighter ids and partners, duels.ts)
          // (every mech of it a fighter id, so one not staged in a pair can still trade shots: duels.ts crossfire)
          placed.forEach((p, i) => (p.fid = sceneFid(item, i)));
          for (const [a, b] of scene.foes ?? []) {
            if (!placed[a] || !placed[b]) continue;
            placed[a].fid = sceneFid(item, a);
            placed[a].partner = sceneFid(item, b);
            placed[b].fid = sceneFid(item, b);
            placed[b].partner = sceneFid(item, a);
          }
          this.accepted.set(item, placed);
        }
        else if (!waiting) this.missed.add(item);
      }
      const besideFrom = want.length;
      for (const placed of this.accepted.values()) {
        for (const p of placed) {
          if (want.length - besideFrom >= ROADSIDE.most || want.length >= ROADSIDE.pool) break;
          want.push({ key: p.key, model: p.model, at: new THREE.Vector3(p.x, ground, -(p.d - dist)), yaw: p.yaw, scale, fid: p.fid, partner: p.partner });
        }
      }
    }
    // Opponents beside the road for the road's live mechs and tanks (FOES), drawn with what the pool has left.
    this.obstacles.roadFighters(this.road);
    // (a pair the rules stood with one at the roadside, rules 28, whose road half is drawn as a machine that cannot fight:
    // given its opponent all the same, which shoots at it, crossfire in duels.ts)
    for (const o of state.obstacles) {
      if (o.duelBeside === undefined || this.road.some((r) => r.id === o.id)) continue;
      const at = this.obstacles.standing(o.id);
      if (at) this.road.push({ id: o.id, x: at.x, y: at.y, z: at.z, sx: at.sx, sy: at.sx, sz: at.sx, fight: UNARMED });
    }
    this.partners.clear();
    const fids = new Map<string, { fid: number; partner: number }>();
    for (const f of this.opponents(dist, world, state, this.obstacles.duels.share, scale)) {
      if (want.length >= ROADSIDE.pool) break;
      want.push({ key: f.key, model: f.model, at: new THREE.Vector3(f.x, ground, -(f.d - dist)), yaw: f.yaw, scale });
      const roadId = -1 - f.fid;
      fids.set(f.key, { fid: f.fid, partner: roadId });
    }
    // Forget the scenes left behind.
    for (const item of this.missed) if (item * ROADSIDE.spacing < dist - ROADSIDE.behind - 2 * ROADSIDE.spacing) this.missed.delete(item);
    // Keep each mech on the holder it had; hand the rest out.
    const keys = new Set(want.map((w) => w.key));
    for (let i = 0; i < this.holders.length; i++) {
      if (this.showing[i] && !keys.has(this.showing[i]!)) {
        this.showing[i] = null;
        this.holders[i].fid = this.holders[i].partner = undefined;
        this.holders[i].key = undefined;
        this.obstacles.dressScenery(this.holders[i], null);
      }
    }
    for (const w of want) {
      let i = this.showing.indexOf(w.key);
      if (i < 0) {
        i = this.showing.indexOf(null);
        if (i < 0) break;
        this.showing[i] = w.key;
      }
      const h = this.holders[i];
      this.obstacles.dressScenery(h, w.model);
      // An opponent for a road fighter fights it (Obstacles.fight); the scenes' mechs stand as they are.
      const foe = fids.get(w.key);
      // (a scene's own fighting pairs stage their fights the same way: Obstacles.fight)
      h.fid = foe?.fid ?? w.fid;
      h.key = w.key;
      h.partner = foe?.partner ?? w.partner;
      if (foe && this.road.some((r) => r.id === foe.partner)) this.partners.set(foe.partner, foe.fid);
      h.group.position.copy(w.at);
      h.group.rotation.set(0, w.yaw, 0);
      h.group.scale.setScalar(w.scale);
      h.group.visible = true;
    }
    // The model cache: keep only what is shown or about to be.
    if (this.models.size > 24) {
      const live = new Set([...[...this.accepted.values()].flat().map((p) => p.model), ...[...this.rivers.values()].flatMap((r) => r.models), ...[...this.foes.values()].map((f) => f.model)]);
      for (const [k, m] of this.models) if (!live.has(m)) this.models.delete(k);
    }
  }

  /** road fighters given an opponent beside the road (by the road obstacle's id), and those turned down (none fits) */
  private foes = new Map<number, { key: string; model: Model; x: number; d: number; yaw: number; fid: number }>();
  private noFoe = new Set<number>();
  private road: Fighter[] = [];
  /** this frame's staged pairs: a road fighter's id, its opponent's fighter id (Obstacles.fight) */
  readonly partners = new Map<number, number>();

  /**
   * Give the road's live mechs and tanks their opponents beside the road (`FOES`): decided in the haze, kept until
   * passed. Returns the opponents to draw.
   */
  private opponents(dist: number, world: World, state: SimState, share: number, scale: number): { key: string; model: Model; x: number; d: number; yaw: number; fid: number }[] {
    const pick = Math.min(1, (FOES.pick * share) / DUELS_DEFAULT);
    for (const [id, f] of this.foes) if (f.d < dist - ROADSIDE.behind && !this.road.some((r) => r.id === id)) this.foes.delete(id);
    if (pick <= 0 || state.score < ROADSIDE.from) {
      this.foes.clear();
      return [];
    }
    for (const r of this.road) {
      // (A machine of a pair placed on purpose has its opponent already.)
      if (this.foes.has(r.id) || this.noFoe.has(r.id) || r.partner !== undefined) continue;
      const d = dist - r.z;
      // (a fighting pair's road half whose opponent the rules stood at the roadside, rules 28: always given one, there,
      // trying until 70 m off: the roadside's places come into being only so far ahead)
      const beside = state.obstacles.find((o) => o.id === r.id)?.duelBeside;
      if (d - dist > FOES.decide || d - dist < (beside ? 70 : FOES.least)) continue;
      if ((itemHash(r.id, 601) >= pick && !beside) || inHyperspace(state, d) || state.hyperspace.some((x) => d > x.from - ROADSIDE.voidBefore && d < x.to + ROADSIDE.voidAfter)) {
        this.noFoe.add(r.id);
        continue;
      }
      let placed: { key: string; model: Model; x: number; d: number; yaw: number; fid: number } | null = null;
      let waiting = false;
      // (a pair the rules stood at the roadside: on the other side if its own has no place for it)
      for (const side of beside ? [beside, -beside as -1 | 1] : [undefined]) {
        if (placed || waiting) break;
        const foe = foeFor(r.id, r.x, side);
        const yaw = yawOf('road', foe.side);
        for (const build of foe.builds) {
          const model = this.model({ build, variation: foe.variation, facing: 'road' });
          if (!model) {
            waiting = true;
            break;
          }
          if (!model.fight?.gun) continue;
          const reach = reachOf(footprint(model), yaw);
          // (a pair the rules stood at the roadside: nearer it too, as it comes within the roadside's places)
          for (const off of beside ? [...FOES.ahead, 20, 35, 10, -20] : FOES.ahead) {
            const at = d + off;
            if (at < dist + (beside ? 50 : FOES.least * 0.7)) continue;
            // Clear of the scenes' mechs on that side.
            if ([...this.accepted.values()].some((ps) => ps.some((p) => Math.sign(p.x) === foe.side && Math.abs(p.d - at) < FOES.apart))) continue;
            const spot = world.roadsideSpot(at, foe.side, ROADSIDE.gap + reach.across * scale, reach.along * scale);
            if (!spot) continue;
            const fid = -1 - r.id;
            const them: Fighter = { id: fid, x: spot.x, y: world.roadsideGround, z: -(at - dist), sx: scale, sy: scale, sz: scale, fight: model.fight, turn: yaw, beside: true };
            // (a pair the rules stood with one at the roadside, rules 28: wherever it fits; its gunner turns to the machine on the
            // road, which answers if its turret can turn to it: crossfire, duels.ts)
            if (!beside && !canDuel(r, them)) continue;
            placed = { key: `foe:${r.id}`, model, x: spot.x, d: at, yaw, fid };
            break;
          }
          if (placed) break;
        }
      }
      if (placed) this.foes.set(r.id, placed);
      // (one the rules stood at the roadside tries again each frame as it comes, until it is decided or too near)
      else if (!waiting && !beside) this.noFoe.add(r.id);
    }
    // Forget the turned down once passed (an id is never reused in a run; a new run starts from 0 again).
    if (this.noFoe.size > 256) this.noFoe.clear();
    return [...this.foes.values()].sort((a, b) => a.d - b.d).slice(0, FOES.most);
  }

  /** How many scenery mechs are drawn now (for tests and the perf report). */
  get shown(): number {
    return this.showing.filter((s) => s !== null).length;
  }
}
