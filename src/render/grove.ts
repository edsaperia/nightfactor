/**
 * The crystal trees in hyperspace, with arches (Ed, 2026-12-12; src/render/crystalTree.ts and crystals.ts draw a tree).
 *
 * The rules plant them (sim/hyperspaceTrees.ts plantTrees): below the transition (tuning.starfieldAt) their snaking wave plants a
 * crystal tree at each of its points, across the whole strip, swinging well beyond the road at hyperspace's entry and
 * tightening as the number climbs, so more and more land in the lanes, where each is a pole to the rules (Ed: "They're
 * scattered in a sine wave pattern across the whole strip (including outside the lanes). At the start, hardly any of
 * them fall within the lanes. As you go faster, the pattern tightens and more fall in the lanes"). Beyond the transition
 * the trees stay. This draws every planting the rules list (SimState.plantings): each tree's look is set when it
 * is planted, from how far the number had come towards the transition (`p`): taller, its branches pointing more and more
 * upwards, nearly a pole by the transition (Ed: "As you go faster, the parameters of the trees change and they get taller
 * and the branches point more and more upwards, until the transition where they become poles").
 *
 * A tree grows as the bikes come towards it, from where it is planted (the poles' look-ahead, 650 m) to `grownAt`. It is
 * placed in road space and drawn by the one glass material, whose vertex shader the game's bend and hyperspace's twist
 * patch like every other (bend.ts), so it stands on the strip however it turns. A worker builds their shapes ahead of the bikes.
 * Its knobs are `groveKnobs` and `groveGlass`, on the ?crystals panel (main.ts).
 */
import { kit } from './levelsKit';
import { standOn } from './bend';
import * as THREE from 'three';
import TreeWorker from './grove.worker?worker&inline';
import type { BuiltTree, RequestTree } from './grove.worker';
import { GroveMesh } from './groveMesh';
import { aside, liveColorVersion, PaletteColours, paletteRgb } from './colors';
import { buildGroveShape, pickTree, TREE_RANGES } from './crystalTree';
import { CrystalTree, GLASS_DEFAULTS, makeCrystalMaterial, ringColours, setColours, setGlass, setLiveColours, type ColourRing } from './crystals';
import { FOREST } from './levelLook';
import { luminance, tame, type RGB } from './offRed';
import { primeHex, type Palette } from './palettes';
import type { Planting } from '../sim/sim';

/** which way round a tree stands, radians */
const turnOf = (id: number): number => ((id * 2654435761) % 6283) / 1000;

export const groveKnobs = {
  /** metres ahead a tree is planted (the rules': POLE_AHEAD) and fully grown */
  plantAt: 650,
  grownAt: 90,
  // (Ed's settings from the trial: grownAt, heightFrom, thinFrom, widthFrom, 2026-12-12)
  // Each from hyperspace's entry to the transition (Ed, 2026-12-12: "start with trees with thick trunks, not very tall,
  // many thick branches that spread wide ... As you go faster, the trunks get thinner and thinner").
  /** height before its own size (×1.65 to 1.8) */
  heightFrom: 30,
  heightTo: 130,
  heightEnd: 130,
  /** on hyperspace's levels (rules 31), a tree's instead, from entry to the transition: at most about 105 m tall in all, so the top road runs clear above every one (levelLook.ts FOREST, elevation.ts TOP_RISE) */
  levelTo: 30,
  /** levels of branching */
  levelsFrom: 5,
  levelsTo: 4,
  levelsEnd: 4,
  /** three-way forks (many branches), and each level's thickness as a share of its parent's (thick branches) */
  bushyFrom: 0.75,
  bushyTo: 0.2,
  bushyEnd: 0.2,
  thinFrom: 0.6,
  thinTo: 0.6,
  thinEnd: 0.6,
  /** how much the branches turn up (1 straight up), the angle at a fork (radians), and how wide the branches grow */
  liftFrom: 0.15,
  liftTo: 0.95,
  liftEnd: 1,
  spreadFrom: 0.95,
  spreadTo: 0.2,
  spreadEnd: 0.12,
  widthFrom: 3,
  widthTo: 0.6,
  widthEnd: 0.6,
  /** a trunk on the ribbon: the share of its lanes it fills across (its branches, above head height, may reach over others) */
  trunkFill: 0.85,
  /** a cluster of crystals (the ground level): how high, metres, three times a bike with its rider (about 2.5 m), at every number; and how much of its lanes it fills across */
  clusterHigh: 7.5,
  clusterFill: 0.96,
  /** on hyperspace's levels, how they join the ground (Ed, 2026-12-23, question 731: "Set in, dim at the foot. Also roots for trees."): how far under it a crystal's feet and a trunk's go on, metres, and how far up they are dimmed towards its colour */
  setIn: [1.4, 2.5],
  footDim: [3.4, 5],
  /** and how far under their own feet they are drawn: all of it, for the ground, a cave's floor or the road hides what is under it (levelCaves.ts) */
  sunk: [100, 100],
  /** the trees fade out from here to `fogFar` metres from the camera */
  fogNear: 800,
  fogFar: 1400,
};

/** The glass, set on the panel as the trees are seen in place (Ed: "I'd like to adjust the glass/colours settings seeing
 * them in place as well"): crystals.ts's knobs, the film's most (each tree its own between `film` and it), the colour ring. */
export const groveGlass = {
  ...GLASS_DEFAULTS, film: TREE_RANGES.film[0], filmMax: TREE_RANGES.film[1], ring: 'palette' as ColourRing,
  // Ed's, set seeing them in hyperspace on the transition's trial (2026-12-12)
  ior: 1.61, facetShift: 1, reflect: 0.5, through: 0.15, edge: 0, body: 0.59, tipGlow: 1.25, growGlow: 3.65, drift: 0.235, bright: 0.43,
  /** the colour let through, face on, in the starfield (Ed, 2026-12-13: "In starfield, change {"through":1.6}"); `through` the mountains' */
  throughStarfield: 1.6,
  /** a lit tree's hazard colour added past the glass's dimming, so it blooms (Ed: "make obstacle trees bloom when they light up") */
  hazardBloom: 1.2,
  /** the transition's flash: its peak (× white, past the dimming), how long it lasts (s), how fast it runs out from the road (m/s) */
  flash: 1.6,
  flashTime: 0.6,
  flashRipple: 300,
};
groveGlass.ring = 'spectral';
/** Ed's choice 748: the glass in the live palette's colours, drifting with it, none near the hazard's red; false: groveGlass.ring's, the same in every palette */
export const GLASS_COLOUR = { live: false };
/** the primes its four colours are taken from, and how far each goes towards white, as glass does */
const GLASS_PRIMES = [3, 11, 23, 37], PALE = 0.12;
/** the glass's own four and the sky it reflects, in one palette: kept off red, no brighter than 0.3, for brighter ones go to white in the bloom */
export function glassIn(p: Palette): RGB[] {
  const off = (hex: string): RGB => { const c = paletteRgb(hex); return tame(c, Math.min(0.3, luminance(c))); };
  return [
    // (each at full strength, its brightest channel 1, then a little towards white)
    ...GLASS_PRIMES.map((q) => { const c = off(primeHex(p, q)), top = Math.max(1e-3, ...c); return c.map((v) => v / top + (1 - v / top) * PALE) as RGB; }),
    off(p.sky[3]), off(p.sky[5]),
  ];
}
const glass = new PaletteColours(glassIn);
/** the trees' one material, for the levels' roads, which are of the same crystal (levelDeck.ts) */
export const treeGlass: { material: THREE.ShaderMaterial | null } = { material: null };

export interface GroveScene {
  dist: number;
  /** 0 to 1: how far into hyperspace the bikes are (0: every tree let go) */
  here: number;
  plantings: readonly Planting[];
  /** where a planting stands across, in metres (null: not drawn, on a side road or gone up a branch out of sight) */
  toX(pl: Planting): number | null;
  /** metres across a lane */
  lane: number;
  /** the poles (by id) planted as trees that a bike would ride into if you don't steer: lit in the hazard colour */
  threats: ReadonlySet<number>;
  /** the hazard colour now */
  hazard: THREE.Color;
  /** the number is at or past the transition (tuning.starfieldAt): the starfield's glass, and crossing to it, the flash */
  starfield: boolean;
  /** on the levels: which road it stands on (its row of the shaders' table) */
  rowOf?(pl: Planting): number;
  /** on the levels: how far above its road's own surface it stands, on the land's rise or a cave's floor */
  upOf?(pl: Planting): number;
  /** hyperspace's levels: how much of the trees (the middle level's) is there, 0 on the ground; without them undefined, and the trees as tall as ever */
  trees?: number;
  /** on the levels: whether it stands under another road, well below it */
  under?(pl: Planting): boolean;
  /** on the levels: how much of a planting is to be seen where it stands, 0 to 1 (never on another road, nor below a road not yet in) */
  seen?(pl: Planting): number;
}

/** seconds a tree or a crystal takes to come into view, or go, where the rules add it, take it away or put a road under it */
const VIS = 0.6;

const lerp = (a: number, b: number, u: number) => a + (b - a) * u;
/** a knob's value at a planting's p: entry (0) to transition (1), then on to the ceiling (2) (Ed, 2026-12-13, end knobs) */
const at3 = (a: number, b: number, c: number, u: number) => (u <= 1 ? lerp(a, b, u) : lerp(b, c, Math.min(1, u - 1)));

/**
 * Trees off the road as backdrop (`?treedim=0.35`; the clutter pass's item 4, for Ed to ride with and without, 2026-12-13):
 * the light of a tree that is no pole to the rules, times `offRoad` (1: as it is), and below 1 its points unlit. Trees in
 * the lanes keep their full light and their lit points. Drawing only.
 */
export const groveDim = { offRoad: 1 };

export class Grove {
  readonly group = new THREE.Group();
  readonly material = (treeGlass.material = makeCrystalMaterial());
  private shown = new Map<number, GroveMesh>();
  private time = 0;
  private worker?: Worker;
  private fallback = false;
  private serial = 0;
  private pending = new Map<number, RequestTree & { film: number }>();
  private spare: GroveMesh[] = [];
  /** on the levels: each one up, its planting, and how far it has come into view or gone out of it (VIS seconds each way), so none is there or gone at once */
  private readonly vis = new Map<number, { pl: Planting; k: number }>();
  lastUploadMs = 0;
  /** For fixed-step frame capture, where the browser otherwise gets no turns between frames. */
  get building(): number { return this.pending.size + this.also(); }
  /** what else is being built beside the page and must be waited for there: the caves' rock */
  also: () => number = () => 0;
  private palette: Palette;
  /** milliseconds the last tree took to build */
  lastBuildMs = 0;
  /** seconds since the transition's flash began (Infinity: none running) */
  private flashT = Infinity;
  /** whether the number was past the transition last frame (null: not yet in hyperspace) */
  private wasStar: boolean | null = null;
  /** 0 the mountains' glass, 1 the starfield's (switched in the flash) */
  private starGlass = 0;

  /** The transition's flash now, without crossing it (the panel's preview). */
  flashNow(): void {
    this.flashT = 0;
  }

  constructor(palette: Palette, private gl: WebGLRenderingContext) {
    this.group.name = 'crystal-trees';
    this.palette = palette;
    this.applyGlass();
    // One tree at no growth, so the warm-up compiles the material with the scene (every triangle a point: nothing drawn).
    const sample = new CrystalTree(this.material, { seed: 1, levels: 1, height: 1, crystals: 1 });
    sample.mesh.visible = false; // compile and drawOnce traverse hidden meshes too
    this.group.add(sample.mesh);
  }

  setPalette(p: Palette): void {
    this.palette = p;
    setColours(this.material, ringColours(p, groveGlass.ring), p.sky[3], p.sky[5]);
  }

  /** The glass knobs onto the material (a knob moved on the panel). */
  applyGlass(): void {
    this.coloured = -2;
    setGlass(this.material, groveGlass);
    this.setPalette(this.palette);
  }

  /** the trees and crystals up now, by their plantings' ids (jumpWatch.ts) */
  drawn(): Iterable<[number, GroveMesh]> { return this.shown; }

  get planted(): number {
    return this.shown.size;
  }

  /** Every tree let go (a knob changed: each is built again with it). */
  clear(): void {
    this.worker?.terminate();
    this.worker = undefined;
    this.pending.clear();
    for (const s of this.shown.values()) {
      this.group.remove(s.mesh);
      s.dispose();
    }
    this.shown.clear();
    this.vis.clear();
    for (const tree of this.spare) tree.dispose();
    this.spare.length = 0;
  }

  /** the live colours the glass was last given (-1: its own, the same in every palette) */
  private coloured = -1;
  /** The glass's colours, where they follow the live palette. */
  private recolour(): void {
    const now = GLASS_COLOUR.live ? liveColorVersion() : -1;
    if (now === this.coloured) return;
    this.coloured = now;
    if (now < 0) { this.setPalette(this.palette); return; }
    setLiveColours(this.material, glass.get());
  }

  update(p: GroveScene, dt: number): void {
    this.time += dt;
    this.recolour();
    if (p.here <= 0) {
      this.wasStar = null;
      if (this.worker || this.shown.size || this.pending.size || this.spare.length) this.clear();
      return;
    }
    const k = groveKnobs;
    this.material.uniforms.uTime.value = this.time;
    this.material.uniforms.uFogNear.value = k.fogNear;
    this.material.uniforms.uFogFar.value = k.fogFar;
    (this.material.uniforms.uHazardCol.value as THREE.Color).copy(p.hazard);
    const g = groveGlass;
    this.material.uniforms.uHazardBloom.value = g.hazardBloom;
    // (what the levels' feet are dimmed towards)
    kit.now?.groundColour(this.material.uniforms.uGround.value as THREE.Color);
    // The transition (Ed, 2026-12-13: "Make this a transition moment when you go from mountains to starfield where the
    // trees flash"): crossing into the starfield, every tree in view flashes, the flash running out from the road, and its
    // glass turns to the starfield's in it; already past it on entering hyperspace, the starfield's glass and no flash.
    if (this.wasStar === false && p.starfield) this.flashT = 0;
    this.wasStar = p.starfield;
    if (this.flashT < 1e6) this.flashT += dt;
    if (!p.starfield) this.starGlass += (0 - this.starGlass) * Math.min(1, dt * 3);
    else if (this.flashT < g.flashTime) this.starGlass = Math.max(this.starGlass, Math.min(1, this.flashT / 0.15));
    else this.starGlass = 1;
    this.material.uniforms.uThrough.value = lerp(g.through, g.throughStarfield, this.starGlass);
    const wanted = new Set<number>();
    // Start during the quiet entry. No worker for ordinary city runs.
    if (!this.worker && !this.fallback) this.startWorker();
    const levels = p.trees !== undefined;
    const listed = levels ? new Set(p.plantings.map((pl) => pl.id)) : null;
    // (on the levels one the rules have taken away stays until it has faded)
    const gone = levels ? [...this.vis].filter(([id, v]) => !listed!.has(id) && v.k > 0 && v.pl.d > p.dist).map(([, v]) => v.pl) : [];
    for (const pl of gone.length ? [...p.plantings, ...gone] : p.plantings) {
      // (lightning is levelSky.ts's)
      if (pl.form === 'bolt') continue;
      const ahead = pl.d - p.dist;
      if (ahead > k.plantAt + 5 || ahead < -80) continue;
      wanted.add(pl.id);
      const s = this.shown.get(pl.id);
      if (!s) {
        if (!this.pending.has(pl.id)) this.request(pl, p.lane);
        continue;
      }
      let vis = 1;
      if (levels) {
        const v = this.vis.get(pl.id) ?? { pl, k: 0 };
        this.vis.set(pl.id, v);
        v.pl = pl;
        const to = listed!.has(pl.id) ? p.seen?.(pl) ?? 1 : 0;
        v.k = to > v.k ? Math.min(to, v.k + dt / VIS) : Math.max(to, v.k - dt / VIS);
        vis = v.k * v.k * (3 - 2 * v.k);
      }
      const x = p.toX(pl);
      s.mesh.visible = x !== null;
      if (x === null) continue;
      s.mesh.position.set(x, p.upOf?.(pl) ?? 0, -ahead);
      if (p.rowOf) standOn(s.mesh, p.rowOf(pl));
      // (one under a road is seen through it, never over it: before the levels' decks, 1.5)
      s.mesh.renderOrder = (p.under ? p.under(pl) : false) ? 1.2 : 2;
      // (crystals too: Ed, 2026-12-22, "in the same way that the trees do"; how wide they are shows from the start)
      const grown = k.grownAt;
      s.setGrowth(Math.min(1, Math.max(0, (k.plantAt - ahead) / Math.max(1, k.plantAt - grown))));
      s.fade = Math.min(1, Math.max(0, (k.plantAt - ahead) / 90)) * Math.min(1, p.here * 1.5) * (pl.form === 'tree' ? p.trees ?? 1 : 1) * vis;
      if (s.fade <= 0.004) { s.mesh.visible = false; continue; }
      // (a tree off the road as backdrop: its light cut to groveDim.offRoad and its points unlit; one in the lanes, a pole
      // to the rules, as bright as ever)
      const off = !pl.poles?.length && groveDim.offRoad < 1;
      s.dim = pl.id < 0 ? FOREST.light : off ? Math.max(0, groveDim.offRoad) : 1;
      s.tips = off ? 0 : 1;
      const kind = pl.form === 'tree' ? 1 : 0;
      s.foot = levels ? k.footDim[kind] : 0;
      s.sunk = levels ? k.sunk[kind] : 100;
      const lit = pl.poles?.some((id) => p.threats.has(id)) ? 1 : 0;
      s.hazard += (lit - s.hazard) * Math.min(1, dt * 10);
      // (the flash reaches a tree as it runs out from the road: up in 0.06 s, then dying away over the rest)
      const at = this.flashT - Math.abs(x) / Math.max(1, g.flashRipple);
      s.flash = at < 0 || at > g.flashTime ? 0 : g.flash * (at < 0.06 ? at / 0.06 : Math.pow(1 - (at - 0.06) / Math.max(0.01, g.flashTime - 0.06), 2));
    }
    for (const id of this.pending.keys()) if (!wanted.has(id)) this.pending.delete(id);
    for (const [id, s] of this.shown) {
      if (wanted.has(id)) continue;
      this.group.remove(s.mesh);
      if (this.spare.length < 4) this.spare.push(s);
      else s.dispose();
      this.shown.delete(id);
      this.vis.delete(id);
    }
  }

  /** A planting's tree: its own shape from Ed's ranges, from its id, changed towards a pole as `p` nears the transition. */
  private request(pl: Planting, lane: number): void {
    const k = groveKnobs;
    const u = pl.p;
    const levels = Math.round(at3(k.levelsFrom, k.levelsTo, k.levelsEnd, u));
    const [tall, end] = pl.form === 'tree' ? [k.levelTo, k.levelTo] : [k.heightTo, k.heightEnd];
    const pick = pickTree(pl.id * 7919 + 17, levels, at3(k.heightFrom, tall, end, u), { ...TREE_RANGES, film: [groveGlass.film, Math.max(groveGlass.film, groveGlass.filmMax)] }, false);
    const o = pick.tree;
    // (each tree a little its own: its picked spread and width against the middle of their ranges)
    const mid = (r: [number, number]) => (r[0] + r[1]) / 2;
    o.spread = at3(k.spreadFrom, k.spreadTo, k.spreadEnd, u) * ((o.spread ?? 1) / mid(TREE_RANGES.spread));
    o.width = at3(k.widthFrom, k.widthTo, k.widthEnd, u) * ((o.width ?? 1) / mid(TREE_RANGES.width));
    o.lift = at3(k.liftFrom, k.liftTo, k.liftEnd, u);
    o.bushy = at3(k.bushyFrom, k.bushyTo, k.bushyEnd, u);
    o.thin = at3(k.thinFrom, k.thinTo, k.thinEnd, u);
    // (every trunk as wide as the rules made it, in lanes: on the ribbon what hits, off it what the rules keep clear of the
    // ribbon's lanes, so its trunk never stands in the riders' way: Ed, 2026-12-13, "Trunks not destined to be obstacles
    // shouldn't need to be in the path of the ribbon"; from the transition a lane wide)
    o.girth = (k.trunkFill * (pl.lanes ?? 1) * lane * 0.5) / Math.max(1, o.height);
    // (the ground's crystals: a cluster as many lanes wide as the rules made it, of the trees' own glass)
    const lanes = pl.lanes ?? 1;
    const own = 0.92 + 0.16 * (((pl.id * 2654435761) >>> 0) / 4294967296);
    const options = pl.form === 'crystals' ? { ...o, height: k.clusterHigh * own, cluster: (k.clusterFill * lanes * lane) / 2, lanes, set: k.setIn[0] } : pl.form === 'tree' ? { ...o, set: k.setIn[1], flare: { half: (lanes * lane) / 2 - 0.05, turn: turnOf(pl.id) } } : o;
    const job = { ticket: ++this.serial, options };
    this.pending.set(pl.id, { ...job, film: pick.film });
    if (this.worker) this.worker.postMessage(job);
    else this.defer(job);
  }

  private startWorker(): void {
    try {
      this.worker = new TreeWorker();
      this.worker.onmessage = ({ data }: MessageEvent<BuiltTree>) => this.receive(data);
      this.worker.onerror = () => this.useFallback();
    } catch {
      this.useFallback();
    }
  }

  // A browser blocking blob workers must still show hazards. Yield between builds.
  private useFallback(): void {
    this.worker?.terminate();
    this.worker = undefined;
    this.fallback = true;
    for (const job of this.pending.values()) this.defer(job);
  }

  private defer({ ticket, options }: RequestTree): void {
    setTimeout(() => {
      const start = performance.now();
      const shape = buildGroveShape(options);
      this.receive({ ticket, shape, ms: performance.now() - start });
    }, 0);
  }

  private receive({ ticket, shape, ms }: BuiltTree): void {
    // IDs can repeat after a restart or a panel edit. Only accept the exact outstanding request.
    for (const [id, job] of this.pending) {
      if (job.ticket !== ticket) continue;
      this.pending.delete(id);
      const start = performance.now();
      const tree = this.spare.pop() ?? aside(() => new GroveMesh(this.material, this.gl));
      tree.upload(shape);
      tree.filmShift = job.film - this.material.uniforms.uFilm.value;
      // (a cluster stands square to its lane: turned, its far crystals would reach over the lines)
      tree.mesh.rotation.y = job.options.cluster ? 0 : turnOf(id);
      this.shown.set(id, tree);
      this.group.add(tree.mesh);
      this.lastBuildMs = ms;
      this.lastUploadMs = performance.now() - start;
      return;
    }
  }
}
