/**
 * The crystal trees in hyperspace, with arches (Ed, 2026-12-12; src/render/crystalTree.ts and crystals.ts draw a tree).
 *
 * The rules plant them (sim.ts snakePoles): below the transition (tuning.starfieldAt) the arches' snaking wave plants a
 * crystal tree at each of its points, across the whole strip, swinging well beyond the road at hyperspace's entry and
 * tightening as the number climbs, so more and more land in the lanes, where each is a pole to the rules (Ed: "They're
 * scattered in a sine wave pattern across the whole strip (including outside the lanes). At the start, hardly any of
 * them fall within the lanes. As you go faster, the pattern tightens and more fall in the lanes"). From the transition
 * on, it plants poles. This draws every planting the rules list (SimState.plantings): each tree's look is set when it
 * is planted, from how far the number had come towards the transition (`p`): taller, its branches pointing more and more
 * upwards, nearly a pole by the transition (Ed: "As you go faster, the parameters of the trees change and they get taller
 * and the branches point more and more upwards, until the transition where they become poles").
 *
 * A tree grows as the bikes come towards it, from where it is planted (the poles' look-ahead, 650 m) to `grownAt`. It is
 * placed in road space and drawn by the one glass material, whose vertex shader the game's bend and hyperspace's twist
 * patch like every other (bend.ts), so it stands on the strip however it turns. At most one tree is built a frame.
 * Its knobs are `groveKnobs` and `groveGlass`, on the ?crystals panel (main.ts).
 */
import * as THREE from 'three';
import { pickTree, TREE_RANGES } from './crystalTree';
import { CrystalTree, GLASS_DEFAULTS, makeCrystalMaterial, ringColours, setColours, setGlass, type ColourRing } from './crystals';
import type { Palette } from './palettes';
import type { Planting } from '../sim/sim';

export const groveKnobs = {
  /** metres ahead a tree is planted (the rules': POLE_AHEAD) and fully grown */
  plantAt: 650,
  grownAt: 145,
  /** a tree's height before its own size (×1.65 to 1.8), at hyperspace's entry and at the transition */
  heightFrom: 40,
  heightTo: 130,
  /** levels of branching at hyperspace's entry and at the transition */
  levelsFrom: 5,
  levelsTo: 4,
  /** by the transition: how much the branches turn up (1 straight up), the angle at a fork as a share of the tree's own, and the width */
  liftTo: 0.95,
  spreadTo: 0.3,
  widthTo: 0.6,
  /** a tree in a lane: its trunk at most this share of a lane across (its branches above head height may reach over others) */
  trunkInLane: 0.7,
  roots: true,
  /** the trees fade out from here to `fogFar` metres from the camera */
  fogNear: 800,
  fogFar: 1400,
};

/** The glass, set on the panel as the trees are seen in place (Ed: "I'd like to adjust the glass/colours settings seeing
 * them in place as well"): crystals.ts's knobs, the film's most (each tree its own between `film` and it), the colour ring. */
export const groveGlass = { ...GLASS_DEFAULTS, film: TREE_RANGES.film[0], filmMax: TREE_RANGES.film[1], ring: 'palette' as ColourRing };

interface Shown {
  tree: CrystalTree;
  planting: Planting;
}

export interface GroveScene {
  dist: number;
  /** 0 to 1: how far into hyperspace the bikes are (0: every tree let go) */
  here: number;
  plantings: readonly Planting[];
  /** where a planting stands across, in metres, at its distance along (null: not drawn there, on a side road) */
  toX(x: number, d: number): number | null;
  /** metres across a lane */
  lane: number;
}

const lerp = (a: number, b: number, u: number) => a + (b - a) * u;

export class Grove {
  readonly group = new THREE.Group();
  readonly material = makeCrystalMaterial();
  private shown = new Map<number, Shown>();
  private time = 0;
  private lastDist = -Infinity;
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
    return this.shown.size;
  }

  /** Every tree let go (a knob changed: each is built again with it). */
  clear(): void {
    for (const s of this.shown.values()) {
      this.group.remove(s.tree.mesh);
      s.tree.dispose();
    }
    this.shown.clear();
  }

  update(p: GroveScene, dt: number): void {
    const k = groveKnobs;
    this.time += dt;
    this.material.uniforms.uTime.value = this.time;
    this.material.uniforms.uFogNear.value = k.fogNear;
    this.material.uniforms.uFogFar.value = k.fogFar;
    const wanted = new Set<number>();
    let built = 0;
    // (one tree built a frame; all at once after the ride has jumped on undrawn, as the frame scripts step it)
    const budget = Math.abs(p.dist - this.lastDist) > 60 ? Infinity : 1;
    this.lastDist = p.dist;
    if (p.here > 0) {
      for (const pl of p.plantings) {
        const ahead = pl.d - p.dist;
        if (ahead > k.plantAt + 5 || ahead < -80) continue;
        wanted.add(pl.id);
        let s = this.shown.get(pl.id);
        if (!s) {
          if (built++ >= budget) continue;
          s = { tree: this.build(pl, p.lane), planting: pl };
          this.shown.set(pl.id, s);
          this.group.add(s.tree.mesh);
        }
        const x = p.toX(pl.x, pl.d);
        s.tree.mesh.visible = x !== null;
        if (x === null) continue;
        s.tree.mesh.position.set(x, 0, -ahead);
        s.tree.grow = Math.min(1, Math.max(0, (k.plantAt - ahead) / Math.max(1, k.plantAt - k.grownAt)));
        s.tree.fade = Math.min(1, Math.max(0, (k.plantAt - ahead) / 90)) * Math.min(1, p.here * 1.5);
      }
    }
    for (const [id, s] of this.shown) {
      if (wanted.has(id)) continue;
      this.group.remove(s.tree.mesh);
      s.tree.dispose();
      this.shown.delete(id);
    }
  }

  /** A planting's tree: its own shape from Ed's ranges, from its id, changed towards a pole as `p` nears the transition. */
  private build(pl: Planting, lane: number): CrystalTree {
    const k = groveKnobs;
    const t0 = performance.now();
    const u = pl.p;
    const levels = Math.round(lerp(k.levelsFrom, k.levelsTo, u));
    const pick = pickTree(pl.id * 7919 + 17, levels, lerp(k.heightFrom, k.heightTo, u), { ...TREE_RANGES, film: [groveGlass.film, Math.max(groveGlass.film, groveGlass.filmMax)] }, k.roots);
    const o = pick.tree;
    o.lift = lerp(o.lift ?? 0.6, k.liftTo, u);
    o.spread = (o.spread ?? 0.7) * lerp(1, k.spreadTo, u);
    o.width = lerp(o.width ?? 2, k.widthTo, u);
    // (in a lane, its trunk fits the lane: the trunk is what hits)
    if (pl.pole !== undefined) o.girth = Math.min(o.girth ?? 0.075, (k.trunkInLane * lane * 0.5) / Math.max(1, o.height));
    const tree = new CrystalTree(this.material, o, pick.roots ? { ...pick.roots, mute: 0.47, lead: 0.15 } : undefined);
    tree.filmShift = pick.film - (this.material.uniforms.uFilm.value as number);
    tree.mesh.rotation.y = ((pl.id * 2654435761) % 6283) / 1000;
    tree.grow = 0;
    this.lastBuildMs = performance.now() - t0;
    return tree;
  }
}
