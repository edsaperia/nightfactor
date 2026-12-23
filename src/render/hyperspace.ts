/**
 * Hyperspace (Ed's name for the phase past ten billion; a billion until 2026-12-10, then a trillion for a few hours,
 * question 568), drawn (Ed, 2026-12-07, questions 449 to 456; rules in src/sim/hyperspace.ts, `inHyperspace`). Where the
 * rules' strip covers the road the city sinks into the void (the world's materials, `sinkIntoVoid` in bend.ts) and under
 * the bikes is a wide floor of light over it: the critical strip of the zeta function, σ running across the corridor and
 * t climbing as you ride, from t = 1,000 at the strip's start, METRES_PER_T metres of road to a unit of t.
 *
 * - The surface is the heat of ζ: brightness from −log |ζ(σ + it)|, as the zeta range. ζ comes from the CPU
 *   (Euler–Maclaurin, zeta.ts `zetaRowComplex`): one row of values across the strip per 0.02 of t, streamed into a ring of
 *   2,048 rows, a few rows a frame.
 * - The roads on it are their lane dots only (rowLanes.ts), yours and the side roads' (`sides`); the crystal trees are
 *   grove.ts's and the arches rings.ts's.
 * - The vortex: a vast field of glowing dots on the horizon, the prime spiral of Dirichlet's theorem (hyperspaceVortex.ts).
 *
 * Cost: the floor is two draw calls, the vortex one; the world's hundreds are gone while in the void.
 *
 * What the first hyperspaces drew here (the critical line, the edges' studs and curtains, the zeros' gates, the glowing
 * poles and their skirts) is in docs/HYPERSPACE-IDEAS.md.
 */
import * as THREE from 'three';
import type { AuxRoad, RoadSegment, Stretch } from '../sim/sim';
import { keepUntwisted, TWIST_FROM, TWIST_SAMPLES, TWIST_STEP } from './bend';
import { voidAt, T0, METRES_PER_T, THIN_IN, THIN_OUT, COLS, ROWS, DT, AHEAD_MIN, AHEAD_MAX, ALONG, TUNNEL_FAR, TUNNEL_NEAR, RIBBON_HOT } from './hyperspaceParts';
import { RIBBON_VERT, RIBBON_OUTER_FRAG, RIBBON_FRAG, PTS_VERT, PTS_FRAG } from './hyperspaceShaders';
import { LevelDeck } from './levelDeck';
import { LevelCaves } from './levelCaves';
import { LevelGround } from './levelGround';
import type { LevelRoads, Strand } from './levelRoads';
import { Ribbon, type RibbonShape, lerpTable } from './hyperspaceRibbon';
import { VORTEX_P_MAX, primesTo } from './hyperspaceVortex';
import * as fieldParts from './hyperspaceField';
import * as vortexParts from './hyperspaceVortex';
import * as updateParts from './hyperspaceUpdate';
export { STARS, starStage } from './hyperspaceVortex';
export { type RibbonShape, FULL_SHAPE, followRoll, BOW_CAP_RATIO, bowAlong, EDGE_TAPER, edgesAt } from './hyperspaceRibbon';
export { ribbonCool, T0, METRES_PER_T, THIN_IN, THIN_OUT, WIPE_FADE, LEAD_SPAN, LEAD_EASE, leadTargets, horizonOf, STRIP_BEHIND, ROLL_RATE, ROLL_MIN, voidAt } from './hyperspaceParts';

/** a side road at one place along it: its left and right edges (metres across), height, lanes, alpha and edge lane */
export type SideRoad = [number, number, number, number, number, number];

export interface HyperspaceScene {
  dist: number;
  dt: number;
  hyperspace: readonly Stretch[];
  road: readonly RoadSegment[];
  aux: readonly AuxRoad[];
  /** the corridor's lane edges: one field of the strip lies across it all, one flat floor (view.ts stripField) */
  field: readonly [number, number];
  /** a wipeout's fade back to the city waits (the floor is still sliding under the road: view.ts laneShift) */
  holdWipe?: boolean;
  /** how much of the vortex is drawn (it comes in with the bikes' speed, the starfield phase: view.ts backdropMix) */
  vortexShare: number;
  /** how far the number is from the transition to the ceiling, 0 to 1, on the log scale (the stars wink in and streak: STARS) */
  starStage: number;
  /** how far the floor stands off the strip's swing at d (view.ts floorBend: straight on while a split is ahead) */
  floorBendAt?: (d: number) => number;
  /** how far sideways the whole strip is swung at d, a split's halves curving apart equally (view.ts splitBend): added to its turn across */
  bendAt?: (d: number) => number;
  /** where a lane of the floor lies across (the corridor's own place, apart from laneToX while a moved corridor settles) */
  floorToX: (lane: number) => number;
  laneToX: (lane: number) => number;
  lift: (d: number) => number;
  /** where a branch's road is drawn at d: its sideways shift and height, or null where it is not drawn */
  auxAt: (a: AuxRoad, d: number) => { shift: number; y: number } | null;
  /** the number the bikes are on (the vortex grows with it) */
  score: number;
  speed: number;
  /** the fork coming: the twist holds still round it */
  fork: { d: number; joinD: number } | null;
  /** a phone held upright: the turns up and down are kept smaller */
  upright: boolean;
  /** look.stripTwist, look.stripRoll, look.ribbonShape */
  twistRate: number;
  rollTime: number;
  shape: RibbonShape;
  /** on the levels: every road as drawn (levelRoads.ts; undefined without them: one floor, no decks) */
  strands?: readonly Strand[];
  /** on the levels: the roads as laid (levelRoads.ts), from which the strip's shape under the bikes is read */
  levels?: LevelRoads;
  /** false: the floor is not drawn */
  floor?: boolean;
  /** look.hyperLead (view.ts): the lead-in's strength on the horizon, 0 to 1 (0: the horizon follows the void alone) */
  lead?: number;
}

export class Hyperspace {
  readonly group = new THREE.Group();
  /** the vortex's own group (drawVortex): drawn as far as the horizon has gone over, whether the strip is drawn or not */
  readonly skyGroup = new THREE.Group();
  /** how far into the void the bikes are now: 0 in the city, 1 in the void */
  here = 0;
  /**
   * How far the horizon has gone over to the void (horizonOf): `here`, with the lead-in (Ed, 2026-12-09), which starts
   * the moment a strip's start or end is placed. The sky, the zeta range and the fog's and background's colour follow it.
   */
  horizon = 0;
  /** the lead-in and lead-out now, eased towards leadTargets */
  leadIn = 0;
  leadOut = 0;
  /** the stretch of the strip being drawn (the nearest not yet left behind), or null */
  current: Stretch | null = null;
  /** the voidZone and voidFade the world sinks by (bend.ts), relative to the bikes */
  readonly zone = new THREE.Vector4(1e9, 1e9, THIN_IN, THIN_OUT);
  fade = 0;

  readonly tex: THREE.DataTexture;
  fullUploadPending = true;
  readonly texData = new Uint8Array(COLS * ROWS * 4);
  rowBase = 0;
  rowFrom = 0;
  rowTo = 0;
  texStart = NaN;
  readonly reRow = new Float64Array(COLS);
  readonly imRow = new Float64Array(COLS);
  readonly mat: THREE.ShaderMaterial;
  /** the surface's hottest colour (uHeat), before it is cooled */
  readonly hotPink = new THREE.Color(RIBBON_HOT);
  /** the zeros' near-white, live from the palette: the arches' colour (rings.ts) */
  readonly hot = new THREE.Color();
  readonly coolCol = new THREE.Color();
  readonly coolTmp = new THREE.Color();
  readonly coolBlue = new THREE.Color();
  readonly nearHsl = { h: 0, s: 0, l: 0 };

  paletteNear(hue: number, lum: number, out: THREE.Color): THREE.Color { return fieldParts.paletteNear(this, hue, lum, out); }
  readonly aheads = new Float32Array(ALONG);
  readonly main: Ribbon;
  /** the levels' roads (rules 31) */
  readonly deck: LevelDeck;
  /** the levels' ground */
  readonly ground = new LevelGround();
  /** the rock near the camera, with the ground level's caves and the land's hollows cut into it */
  readonly caves = new LevelCaves(this.ground.mat);
  /** by a fork's d: the side its branch not taken left by, and where that branch is out of sight */
  readonly branchGone = new Map<number, { side: number; d: number }>();
  /**
   * The side roads this frame (the branches not taken and the roads merging in), sample by sample at each of `aheads`
   * metres ahead of `dist`, or null where there is none: for their lane dots.
   */
  sides: { dist: number; aheads: Float32Array; vals: (SideRoad | null)[] }[] = [];
  readonly vortex: THREE.Mesh;
  readonly vortexMat: THREE.ShaderMaterial;
  vortexGlow = 0.75;
  /** the stars' wink-in clock, seconds since the starfield was shown (STARS; 1e3 long done) */
  winkT = 1e3;
  starStage = 0;
  starDim = 1;
  /** The stars wink in again (the debug panel's button; `battlebike.view.hyperspace.winkAgain()`). */
  winkAgain(): void {
    this.winkT = 0;
  }
  /** the ending (src/ending.ts): the vortex's glow, times its usual, as it brightens to white, and its streaks' width, times their usual */
  endGlow = 1;
  endWiden = 1;
  /**
   * The ending: the vortex drawn over everything (after the view's veil over the rest of the scene, which writes no
   * depth), so it alone is left as the floor, trees, arches and riders fade out. Off: as usual, before the strip.
   */
  /** the ending: how far the vortex fills in where it is kept thin for the strip (the floor, the middle, the lower half), 0 to 1 */
  set endOpen(k: number) {
    this.vortexMat.uniforms.uOpen.value = k;
  }

  endOnTop(on: boolean): void {
    this.vortex.renderOrder = on ? 1001 : 0.5;
    if (this.vortexMat.depthTest === !on) return;
    this.vortexMat.depthTest = !on;
  }
  readonly pinRoll = new THREE.Quaternion();
  readonly zAxis = new THREE.Vector3(0, 0, 1);
  speed = 0;
  /** barrel rolls placed along the road: where each starts, how long it is, and how far it has eased in (0 to 1) */
  rolls: { d: number; full: number; length: number; dir: 1 | -1; morph: number }[] = [];
  /** the stretches round forks where the twist holds still, and how much twist distance is held behind them */
  holds: { fork: number; a: number; b: number; morph: number }[] = [];
  heldBehind = 0;
  /** how far the strip's end, once placed, has come over the shape ahead, 0 to 1 (on the levels) */
  endK = 1;
  /** dives placed along the road (Ed, 2026-12-07: "sometimes curve downwards"): where each starts, how long, how deep, eased in */
  dives: { d: number; length: number; depth: number; morph: number }[] = [];
  /** how much of the strip's roll the camera follows (1 all of it; levelLook.ts LEVELS.follow on the levels) */
  rollShare = 1;
  /** whether the twist table is in use this frame */
  twisting = false;
  zeros: number[] = [];
  markedTo = -Infinity;
  time = 0;
  wipeAt = -1;
  wipeKey = '';
  readonly white = new THREE.Color(1, 1, 1);

  constructor() {
    this.group.name = 'hyperspace';
    this.tex = new THREE.DataTexture(this.texData, COLS, ROWS, THREE.RGBAFormat, THREE.UnsignedByteType);
    this.tex.magFilter = THREE.LinearFilter;
    this.tex.minFilter = THREE.LinearFilter;
    this.tex.wrapT = THREE.RepeatWrapping;
    this.tex.generateMipmaps = false;
    this.tex.onUpdate = () => { this.fullUploadPending = false; };
    for (let i = 0; i < ALONG; i++) this.aheads[i] = AHEAD_MIN + (AHEAD_MAX - AHEAD_MIN) * Math.pow(i / (ALONG - 1), 1.7);
    const c = () => ({ value: new THREE.Color() });
    this.mat = new THREE.ShaderMaterial({
      vertexShader: RIBBON_VERT,
      fragmentShader: RIBBON_FRAG,
      transparent: true,
      depthWrite: true,
      side: THREE.DoubleSide,
      uniforms: {
        uZeta: { value: this.tex }, uRowNow: { value: 0 }, uRowsPerM: { value: 1 / (METRES_PER_T * DT) },
        uC0: c(), uC1: c(), uC2: c(), uC3: c(), uNight: c(), uHeat: c(),
      },
    });
    const outerMat = new THREE.ShaderMaterial({
      vertexShader: RIBBON_VERT,
      fragmentShader: RIBBON_OUTER_FRAG,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      // the very uniforms of the strip's own material (the same ζ ring, rows and palette)
      uniforms: this.mat.uniforms,
    });
    this.main = new Ribbon(this.mat, this.aheads, outerMat);
    this.deck = new LevelDeck(this.aheads);
    this.group.add(this.main.mesh, this.main.outer, this.deck.mesh, this.deck.glass, this.ground.mesh, this.caves.group);

    const primes = primesTo(VORTEX_P_MAX);
    // one quad, x along the streak (0 tail, 1 head), y across; one instance a prime
    const vgeo = new THREE.InstancedBufferGeometry();
    vgeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, -0.5, 0, 1, -0.5, 0, 1, 0.5, 0, 0, 0.5, 0]), 3));
    vgeo.setIndex([0, 1, 2, 0, 2, 3]);
    vgeo.setAttribute('aP', new THREE.InstancedBufferAttribute(Float32Array.from(primes), 1));
    const directions = new Float32Array(primes.length * 2);
    for (let i = 0; i < primes.length; i++) {
      directions[2 * i] = Math.cos(primes[i]);
      directions[2 * i + 1] = Math.sin(primes[i]);
    }
    vgeo.setAttribute('aDir', new THREE.InstancedBufferAttribute(directions, 2));
    vgeo.instanceCount = primes.length;
    this.vortexMat = new THREE.ShaderMaterial({
      vertexShader: PTS_VERT,
      fragmentShader: PTS_FRAG,
      side: THREE.DoubleSide,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTurn: { value: 0 }, uCount: { value: 1500 }, uFlow: { value: 0 }, uLen: { value: 0.02 }, uNear: { value: TUNNEL_NEAR },
        uFar: { value: TUNNEL_FAR }, uR0: { value: 30 }, uR1: { value: 70 }, uWidthPx: { value: 2.5 }, uViewport: { value: new THREE.Vector2(1280, 720) },
        uOpacity: { value: 0 }, uA: c(), uHot: c(), uOpen: { value: 0 },
        uWinkT: { value: 1e3 }, uWinkDur: { value: 1 }, uDotScale: { value: 1.4 },
      },
    });
    keepUntwisted(this.vortexMat);
    this.vortex = new THREE.Mesh(vgeo, this.vortexMat);
    this.vortex.frustumCulled = false;
    // Drawn before the strip (Ed, 2026-12-08: "sometimes I see the front edge of the ribbon"): the strip fades out far
    // ahead but writes depth, so drawn after it the vortex was cut away wherever the faded strip lay, even where it was
    // nearly transparent, leaving the strip's far end as a dark edge against the streaks. Drawn first, the strip blends
    // over it as it fades (and still covers it wholly where it is solid).
    this.vortex.renderOrder = 0.5;
    this.vortex.name = 'vortex';
    // (pinned to the middle of the screen each frame by pinVortex, not turned with the far group)
    this.skyGroup.add(this.vortex);
    this.vortex.visible = false;
    this.group.add(this.far);

    // (No separate stars: Ed, 2026-12-08, "there seem to be stars that aren't part of the spiral; remove these". The
    // vortex is the only field of points in the void.)
    this.group.visible = false;
  }

  /**
   * Whether the music should be in hyperspace now: from the moment the city starts to sink ahead (THIN_IN before the
   * start) until the bikes have ridden back out past the end, or, after a wipeout, the moment of the crash.
   */
  musicOn(dist: number): boolean {
    const cur = this.current;
    if (!cur || cur.wipe) return false;
    return dist >= cur.from - THIN_IN && dist < cur.to;
  }

  /** t on the strip d metres along (from the current stretch's start) */
  tAt(d: number): number {
    return T0 + (d - (this.current?.from ?? d)) / METRES_PER_T;
  }

  /** Forget everything (a new run). */
  reset(): void {
    this.current = null;
    this.caves.reset();
    this.texStart = NaN;
    this.zeros = [];
    this.markedTo = -Infinity;
    this.wipeAt = -1;
    this.wipeKey = '';
    this.rolls = [];
    this.dives = [];
    this.holds = [];
    this.heldBehind = 0;
    this.ends.clear();
    this.twisting = false;
    this.here = 0;
    this.horizon = 0;
    this.leadIn = 0;
    this.leadOut = 0;
    this.fade = 0;
    this.group.visible = false;
    this.vortex.visible = false;
  }

  leadOn(p: HyperspaceScene, cur: Stretch | null): void { return vortexParts.leadOn(this, p, cur); }

  drawVortex(p: HyperspaceScene): void { return vortexParts.drawVortex(this, p); }

  update(p: HyperspaceScene): void { return updateParts.update(this, p); }

  /** where a strip's end was placed, by its start, kept through a crash (which opens it again for its fade) */
  readonly ends = new Map<number, number>();
  /** On the levels: how much of the void there is at d for the roads: as voidAt, but an end just placed comes in with endK. */
  roadVoid(d: number): number {
    let most = 0;
    for (const x of this.strips) {
      const now = x === this.current;
      if (x.wipe && !now) continue;
      const to = x.wipe ? this.ends.get(x.from) ?? Infinity : x.to;
      const e = now ? this.endK : 1;
      const u = Math.max(0, Math.min(1, (d - to) / THIN_OUT));
      most = Math.max(most, voidAt([{ from: x.from, to: Infinity }], d, 1) * (x.wipe ? this.fade : 1) * (to === Infinity ? 1 : 1 - e * e * (3 - 2 * e) * u * u * (3 - 2 * u)));
    }
    return most;
  }
  /** every stretch the rules have now */
  strips: readonly Stretch[] = [];

  /** what is left of a wipeout's fade back to the city, 1 to 0 (`of`: that stretch's, all of it before its first frame) */
  wipeLeft(of?: Stretch): number { return of && `${of.from}:${of.to}` !== this.wipeKey ? 1 : fieldParts.wipeLeft(this); }

  fillRows(cur: Stretch, dist: number): void { return fieldParts.fillRows(this, cur, dist); }

  writeRow(k: number): void { return fieldParts.writeRow(this, k); }

  markZeros(tNow: number): void { return fieldParts.markZeros(this, tNow); }

  shape(p: HyperspaceScene, cur: Stretch, wipe: number): void { return updateParts.shape(this, p, cur, wipe); }

  /** The strip's angle, its centre line's height and its ripple at a distance ahead (the shaders' sum), for the camera. */
  twistAt(ahead: number): THREE.Vector4 {
    const f = Math.max(0, Math.min(TWIST_SAMPLES - 1.001, (ahead - TWIST_FROM) / TWIST_STEP));
    const i = Math.floor(f);
    return this.twistOut.copy(this.shapeTable[i]).lerp(this.shapeTable[i + 1], f - i);
  }
  private readonly twistOut = new THREE.Vector4();
  /** The strip's bow across at a distance ahead (as twistAt). */
  bowAt(ahead: number): number {
    return lerpTable(this.bowTable, ahead);
  }

  /** Where the strip's centre line is across at a distance ahead (as twistAt). */
  axisAt(ahead: number): number {
    return lerpTable(this.axisTable, ahead);
  }
  /** the strip's shape, every TWIST_STEP metres from TWIST_FROM ahead: (angle, its centre line's height, across, up) */
  readonly shapeTable = Array.from({ length: TWIST_SAMPLES }, () => new THREE.Vector4());
  /** the strip's bow across its width at each entry (a U above 0, a ^ below) */
  readonly bowTable = new Array<number>(TWIST_SAMPLES).fill(0);
  /** where the strip's centre line is across at each entry: the floor's middle */
  readonly axisTable = new Array<number>(TWIST_SAMPLES).fill(0);
  /** the far scenery (the vortex), turned against the camera's roll in the twist */
  readonly far = new THREE.Group();
  readonly aimQ = new THREE.Quaternion();
  readonly forward = new THREE.Vector3(0, 0, -1);

  placeVortex(dist: number, score: number, dt: number): void { return vortexParts.placeVortex(this, dist, score, dt); }

  pinVortex(camera: THREE.Camera, roll: number, width: number, height: number, aim: THREE.Vector3 | null = null): void { return vortexParts.pinVortex(this, camera, roll, width, height, aim); }
}

