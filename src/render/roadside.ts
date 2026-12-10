/**
 * Mechs beside the road (Ed, 2026-12-10, question 571: "mechs can also be placed off to the side of the road, towering
 * over it; they don't HAVE to be in lanes", and "a few from the same faction lined up / doing a drill / preparing /
 * launching missiles"): scenery, drawing only, no hit-box. Scenes of same-faction mechs stand on the ground beside the
 * road, towering over it: a lone sentinel watching the road, a line of mechs of one faction marching up the road, a
 * drill (a line moving in step), a missile battery raising its launchers together, a pair.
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
import * as THREE from 'three';
import { inHyperspace, OBSTACLE_SCALE, type SimState } from '../sim/sim';
import { itemHash } from './uneven';
import { MECH_CLEAR } from './mechs';
import { ROADSIDE_MECH, variantModel } from './obstacleCatalogue';
import type { Model } from './obstacleModels';
import type { Obstacles, SceneryHolder } from './obstacles';
import type { World } from './world';

export const ROADSIDE = {
  /** a scene's place every this many metres along the road, moved up to half a spacing by its hash */
  spacing: 170,
  /** the share of places that have a scene (times `look.roadside`) */
  share: 0.4,
  /** scenes are considered from this far behind the bikes to this far ahead */
  behind: 60,
  ahead: 390,
  /** from this number up: the numbers where mechs stand in the road (37, the scouts) */
  from: 37,
  /** drawn this many times the obstacles' scale: a titan's mech about 24 m tall, towering over the road */
  scale: 1.6,
  /** metres between the corridor's edge and the nearest part of a mech below 2.5 m drawn (outside lamps and gantry posts) */
  gap: 1.8,
  /** the most mechs drawn at once */
  most: 8,
  /** a scene is decided (its models built, its place checked) while this far ahead and more, in the haze */
  spawn: 300,
  /** no scene this close to hyperspace (before it, after it) */
  voidBefore: 700, voidAfter: 300,
};

export type SceneKind = 'sentinel' | 'lineup' | 'drill' | 'battery' | 'pair';
/** Which way a mech faces: the road, up the road (away from the riders), or down it (toward them). */
export type Facing = 'road' | 'up' | 'down';
export interface Member {
  /** ROADSIDE_MECH's build: design + 6 × faction + 36 × parts seed (7: the design's own parts) */
  build: number;
  /** a different variation is the same mech moving to its own phase; the same is in step */
  variation: number;
  facing: Facing;
}
export interface Scene {
  item: number;
  /** where along the road it starts (its first mech), metres */
  d: number;
  side: -1 | 1;
  kind: SceneKind;
  members: Member[];
}

const KINDS: [SceneKind, number][] = [['sentinel', 0.3], ['lineup', 0.25], ['drill', 0.2], ['battery', 0.15], ['pair', 0.1]];
const HAILSTORM = 5;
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
  const faction = Math.floor(h(404) * 6);
  const design = Math.floor(h(405) * 6);
  const seed = Math.floor(h(406) * 7);
  const build = (d: number, s = seed) => d + 6 * faction + 36 * s;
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
  } else if (kind === 'battery') {
    // Missile mechs in a row facing up the road, their launchers raised and lowered together.
    const n = 2 + Math.floor(h(409) * 2);
    members = Array.from({ length: n }, () => ({ build: build(HAILSTORM, PRESET_SEED), variation: v, facing: 'up' as Facing }));
  } else {
    members = [0, 1].map((i) => ({ build: build((design + i * 3) % 6, (seed + i) % 7), variation: v + i, facing: 'road' as Facing }));
  }
  return { item, d: item * ROADSIDE.spacing + h(410) * ROADSIDE.spacing * 0.5, side, kind, members };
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

export class Roadside {
  private holders: SceneryHolder[] = [];
  /** which member each holder shows ("item:index") */
  private showing: (string | null)[] = [];
  /** places whose scene was turned down (the roadside taken, hyperspace near): not tried again until passed */
  private missed = new Set<number>();
  private models = new Map<string, Model>();

  constructor(private obstacles: Obstacles) {
    for (let i = 0; i < ROADSIDE.most; i++) {
      this.holders.push(obstacles.makeSceneryHolder());
      this.showing.push(null);
    }
  }

  /** The model of a member, built now if there is room in the build budget, or null. */
  private model(m: Member): Model | null {
    const key = `${m.build}:${m.variation}`;
    const have = this.models.get(key);
    if (have) return have;
    if (this.obstacles.buildRoom() <= 0) return null;
    const t0 = performance.now();
    const model = variantModel(ROADSIDE_MECH, m.build, 'titan', m.variation);
    this.obstacles.spendBuild(t0);
    this.models.set(key, model);
    return model;
  }

  /** Place a scene's mechs from `d` on: their places, 'wait' while a model waits for the build budget, or null. */
  private place(scene: Scene, d: number, world: World, scale: number): { key: string; model: Model; x: number; d: number; yaw: number }[] | 'wait' | null {
    const placed: { key: string; model: Model; x: number; d: number; yaw: number }[] = [];
    for (const [i, m] of scene.members.entries()) {
      const model = this.model(m);
      if (!model) return 'wait';
      const yaw = yawOf(m.facing, scene.side);
      const r = reachOf(footprint(model), yaw);
      if (i > 0) d += r.along * scale;
      const spot = world.roadsideSpot(d, scene.side, ROADSIDE.gap + r.across * scale, r.along * scale);
      if (!spot) return null;
      placed.push({ key: `${scene.item}:${i}`, model, x: spot.x, d, yaw });
      d += r.along * scale;
    }
    return placed;
  }

  /** the scenes decided on, each mech's place along the road and across it: kept until the scene has passed */
  private accepted = new Map<number, { key: string; model: Model; x: number; d: number; yaw: number }[]>();

  update(dist: number, world: World, state: SimState, share: number): void {
    const want: { key: string; model: Model; at: THREE.Vector3; yaw: number }[] = [];
    const on = share > 0 && state.score >= ROADSIDE.from;
    const scale = OBSTACLE_SCALE * ROADSIDE.scale;
    const ground = world.roadsideGround;
    // A scene is decided once, far off in the haze (between `spawn` and `ahead`), and kept until it has passed behind:
    // it never appears or vanishes in view.
    for (const [item, placed] of this.accepted) if (placed[placed.length - 1].d < dist - ROADSIDE.behind) this.accepted.delete(item);
    if (!on) this.accepted.clear();
    if (on) {
      const first = Math.floor((dist + ROADSIDE.spawn) / ROADSIDE.spacing) - 1;
      const last = Math.ceil((dist + ROADSIDE.ahead) / ROADSIDE.spacing);
      for (let item = first; item <= last; item++) {
        if (this.accepted.has(item) || this.missed.has(item)) continue;
        const scene = roadsideScene(item, Math.min(1, ROADSIDE.share * share));
        if (!scene || scene.d > dist + ROADSIDE.ahead || scene.d < dist + ROADSIDE.spawn) continue;
        if (state.hyperspace.some((x) => scene.d > x.from - ROADSIDE.voidBefore && scene.d < x.to + ROADSIDE.voidAfter) || inHyperspace(state, scene.d)) {
          this.missed.add(item);
          continue;
        }
        // Its mechs one after another along the road, each its own length apart; all or none. Where the roadside is
        // taken it tries a little further along or back.
        let placed: { key: string; model: Model; x: number; d: number; yaw: number }[] | null = null;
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
        if (placed) this.accepted.set(item, placed);
        else if (!waiting) this.missed.add(item);
      }
      for (const placed of this.accepted.values()) {
        for (const p of placed) {
          if (want.length >= ROADSIDE.most) break;
          want.push({ key: p.key, model: p.model, at: new THREE.Vector3(p.x, ground, -(p.d - dist)), yaw: p.yaw });
        }
      }
    }
    // Forget the scenes left behind.
    for (const item of this.missed) if (item * ROADSIDE.spacing < dist - ROADSIDE.behind - 2 * ROADSIDE.spacing) this.missed.delete(item);
    // Keep each mech on the holder it had; hand the rest out.
    const keys = new Set(want.map((w) => w.key));
    for (let i = 0; i < this.holders.length; i++) {
      if (this.showing[i] && !keys.has(this.showing[i]!)) {
        this.showing[i] = null;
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
      h.group.position.copy(w.at);
      h.group.rotation.set(0, w.yaw, 0);
      h.group.scale.setScalar(scale);
      h.group.visible = true;
    }
    // The model cache: keep only what is shown or about to be.
    if (this.models.size > 24) {
      const live = new Set([...this.accepted.values()].flat().map((p) => p.model));
      for (const [k, m] of this.models) if (!live.has(m)) this.models.delete(k);
    }
  }

  /** How many scenery mechs are drawn now (for tests and the perf report). */
  get shown(): number {
    return this.showing.filter((s) => s !== null).length;
  }
}
