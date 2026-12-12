/**
 * The crystal trees in hyperspace, on trial (Ed, 2026-12-12: "put in the real ribbon and riders and arches and camera so
 * I can choose how they're placed and scaled"). Off unless `?crystals` (look.crystals); its knobs are `groveKnobs`, on a
 * panel of their own in the game (main.ts). The trees are crystalTree.ts's and crystals.ts's.
 *
 * A tree is planted `plantAt` metres ahead while the bikes are in hyperspace, beyond one of the ribbon's rails (from
 * `near` to `far` metres past it), at least `gap` apart, no more than `most` at once; its depth and height come from how
 * long the bikes take to reach it (plantFor), each tree its own shape from Ed's ranges (pickTree), times `scale`. It is
 * placed in road space (across, and ahead of the bikes) and drawn by the one glass material, whose vertex shader the
 * game's bend and hyperspace's twist patch like every other (bend.ts), so it stands beside the ribbon however it turns.
 */
import * as THREE from 'three';
import { pickTree, plantFor, PLANT_DEFAULTS, TREE_RANGES, type PlantKnobs } from './crystalTree';
import { CrystalTree, GLASS_DEFAULTS, makeCrystalMaterial, ringColours, setColours, setGlass, type ColourRing } from './crystals';
import type { Palette } from './palettes';
import { makeRng, rand, range } from '../sim/rng';

export const groveKnobs = {
  ...PLANT_DEFAULTS,
  /** multiplies every tree's height (its own size, from Ed's ranges, is ×1.65 to 1.8 already: his 0.6 here folded in) */
  scale: 1,
  /** metres past the road's edge: the nearest and the furthest a tree stands (Ed's, on this trial, 2026-12-12) */
  near: 73,
  far: 317,
  /** metres between trees, at least (each gap up to twice this) */
  gap: 310,
  most: 2,
  /** 0: from the speed; otherwise every tree this many levels */
  levels: 0,
  roots: true,
  /** metres a tree keeps from a split or a merge along the road */
  clear: 0,
  /** both sides, or only the left or the right */
  side: 'both' as 'both' | 'left' | 'right',
  /** the trees fade out from here to `fogFar` metres from the camera */
  fogNear: 800,
  fogFar: 1400,
} satisfies PlantKnobs & Record<string, unknown>;

/** The glass, set on the trial's panel as the trees are seen in place (Ed: "I'd like to adjust the glass/colours settings
 * seeing them in place as well"): crystals.ts's knobs, the film's most (each tree its own between `film` and it), and the
 * colour ring. */
export const groveGlass = { ...GLASS_DEFAULTS, film: TREE_RANGES.film[0], filmMax: TREE_RANGES.film[1], ring: 'palette' as ColourRing };

interface Planted {
  tree: CrystalTree;
  /** road distance it stands at */
  d: number;
  side: -1 | 1;
  /** metres past the rail */
  off: number;
}

export interface GroveScene {
  dist: number;
  speed: number;
  /** 0 to 1: how far into hyperspace the bikes are */
  here: number;
  /** the bikes are on the strip itself, past its start: the city gone and the quiet start begun (Ed, 2026-12-12: "Crystals
   * shouldn't start growing until the city has disappeared and the quiet period has started") */
  onStrip: boolean;
  /** the outer edges at a road distance, in metres across: the road's and any split's or merge's lanes there (Ed: "The
   * trees can be by the side of a road, just not on top of it") */
  rails(d: number): { left: number; right: number };
  /** whether a road distance is clear of splits and merges by `clear` metres (Ed: "avoid putting trees on merge and split lanes") */
  clearOf(d: number, margin: number): boolean;
}

export class Grove {
  readonly group = new THREE.Group();
  readonly material = makeCrystalMaterial();
  private trees: Planted[] = [];
  private nextD = -Infinity;
  private rng = makeRng(0x6c7e);
  private count = 0;
  private time = 0;
  private palette: Palette;
  /** milliseconds the last tree took to build */
  lastBuildMs = 0;

  constructor(palette: Palette) {
    this.group.name = 'crystal-trees';
    this.palette = palette;
    this.applyGlass();
    // One tree at no growth, so the warm-up compiles the material with the scene (every triangle a point: nothing drawn).
    const sample = new CrystalTree(this.material, { seed: 1, levels: 1, height: 1, crystals: 1 }, { levels: 1, depth: 1, width: 1, spread: 1, mute: 0.5, lead: 0 });
    sample.grow = 0;
    this.group.add(sample.mesh);
  }

  setPalette(p: Palette): void {
    this.palette = p;
    setColours(this.material, ringColours(p, groveGlass.ring), p.sky[3], p.sky[5]);
  }

  /** The glass knobs onto the material (a knob moved on the panel). */
  applyGlass(): void {
    setGlass(this.material, groveGlass);
    this.setPalette(this.palette);
  }

  get planted(): number {
    return this.trees.length;
  }

  /** Every tree taken away (a knob changed: the next are planted with it). */
  clear(): void {
    for (const t of this.trees) {
      this.group.remove(t.tree.mesh);
      t.tree.dispose();
    }
    this.trees = [];
    this.nextD = -Infinity;
  }

  update(p: GroveScene, dt: number): void {
    const k = groveKnobs;
    this.time += dt;
    this.material.uniforms.uTime.value = this.time;
    this.material.uniforms.uFogNear.value = k.fogNear;
    this.material.uniforms.uFogFar.value = k.fogFar;
    // Planted only in hyperspace, the plant point ahead.
    const at = p.dist + k.plantAt;
    if (p.onStrip && p.here > 0.95 && at >= this.nextD) {
      this.nextD = at + k.gap * (1 + rand(this.rng));
      const plan = plantFor(p.speed, k);
      if (this.trees.length < k.most && rand(this.rng) <= plan.chance && p.clearOf(at, k.clear)) this.plant(at, plan.levels, plan.height);
    }
    for (const t of [...this.trees]) {
      const ahead = t.d - p.dist;
      if (ahead < -80 || p.here <= 0) {
        this.group.remove(t.tree.mesh);
        t.tree.dispose();
        this.trees.splice(this.trees.indexOf(t), 1);
        continue;
      }
      const r = p.rails(t.d);
      const x = t.side < 0 ? r.left - t.off : r.right + t.off;
      t.tree.mesh.position.set(x, 0, -ahead);
      t.tree.grow = Math.min(1, Math.max(0, (k.plantAt - ahead) / Math.max(1, k.plantAt - k.grownAt)));
      t.tree.fade = Math.min(1, Math.max(0, (k.plantAt - ahead) / 90)) * Math.min(1, p.here * 1.5);
    }
  }

  private plant(d: number, levels: number, height: number): void {
    const k = groveKnobs;
    const t0 = performance.now();
    const seed = 7919 * ++this.count + 17;
    const pick = pickTree(seed, k.levels || levels, height * k.scale, { ...TREE_RANGES, film: [groveGlass.film, Math.max(groveGlass.film, groveGlass.filmMax)] }, k.roots);
    const tree = new CrystalTree(this.material, pick.tree, pick.roots ? { ...pick.roots, mute: 0.47, lead: 0.15 } : undefined);
    tree.filmShift = pick.film - (this.material.uniforms.uFilm.value as number);
    tree.mesh.rotation.y = rand(this.rng) * Math.PI * 2;
    tree.grow = 0;
    const side: -1 | 1 = k.side === 'left' ? -1 : k.side === 'right' ? 1 : rand(this.rng) < 0.5 ? -1 : 1;
    this.group.add(tree.mesh);
    this.trees.push({ tree, d, side, off: range(this.rng, k.near, Math.max(k.near, k.far)) });
    this.lastBuildMs = performance.now() - t0;
  }
}
