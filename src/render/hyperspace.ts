/**
 * Hyperspace (Ed's name for the phase past ten billion; a billion until 2026-12-10, then a trillion for a few hours, question 568), drawn (Ed, 2026-12-07, questions 449 to 456; rules in src/sim/sim.ts, `inHyperspace`). Where the
 * rules' strip covers the road the city sinks into the void (the world's materials, `sinkIntoVoid` in bend.ts) and
 * the road is a ribbon of light over it: the critical strip 0 < Re s < 1 itself. Across each road σ runs from 0 (the
 * left rail) to 1 (the right rail), the critical line σ = ½ glows down its middle, and riding on climbs the strip in
 * t, from t = 1,000 at the strip's start, 36 m of road per unit of t (zeros pass at 3 to 5 a second at top speed).
 *
 * - The surface is the heat of ζ: brightness from −log |ζ(σ + it)|, as the zeta range, so every zero of ζ is a hot
 *   spot on the critical line, passing under the bikes; faint lines of constant arg ζ in the palette's prime scale
 *   run across it. ζ comes from the CPU (Euler–Maclaurin, zeta.ts `zetaRowComplex`): one row of 64 values across the
 *   strip per 0.02 of t, streamed into a ring of 2,048 rows (about 1.5 km of road), a few rows a frame.
 * - Each zero is marked on the line, and the Gram points as ticks (found from Hardy's Z, stripMath.ts).
 * - A fork splits the strip in two: each branch is a whole strip of its own.
 * - Obstacles are poles (no number, unsmashable): a funnel of light |1/(s − a)| in the hazard colour, standing in its
 *   lane, a ring of the hazard colour round its foot on the ribbon, and the ribbon's lines winding once round it.
 * - The vortex: a vast field of glowing dots on the horizon, the prime spiral of Dirichlet's theorem (every prime p at polar
 *   coordinates (p, p); PTS_VERT below), turning as t climbs, its centre moved by ζ(s) so it is on the road's axis at each
 *   zero. Stars round it.
 *
 * Cost: the ribbons are one draw call each (the road you are on, and a branch you did not take while in view), the
 * poles one (instanced), the vortex one (points); the world's hundreds are gone while in the void.
 */
import * as THREE from 'three';
import { PUZZLE_HOT } from './puzzleColours';
import type { AuxRoad, RoadSegment, Stretch } from '../sim/sim';
import { keepUntwisted, TWIST_FROM, TWIST_SAMPLES, TWIST_STEP } from './bend';
import { live, livePrime, primeColor } from './colors';
import { MAX_SING, SKIRT_BEHIND, SKIRT_EDGE, SKIRT_GLSL, SKIRT_HEIGHT, SKIRT_REACH, SKIRT_STRETCH, SKIRT_WIDTH } from './skirtShape';
export { MAX_SING, SKIRT_BEHIND, SKIRT_EDGE, SKIRT_GLSL, SKIRT_HEIGHT, SKIRT_REACH, SKIRT_STRETCH, SKIRT_WIDTH };
import { glitchCell } from './glitch';
import { ribbonCool, T0, METRES_PER_T, THIN_IN, THIN_OUT, COLS, ROWS, DT, AHEAD_MIN, AHEAD_MAX, JOIN_SHOW, SIDE_DROP, SWEEP_TIGHT, BRANCH_GONE_MOST, FLOOR_MARGIN, JOIN_FADE, JOIN_SLIDE, JOIN_FAR, JOIN_GAP, ALONG, MAX_MARKS, ROLL_AHEAD, ROLL_MIN, POLE_FADE_IN, TUNNEL_FAR, TUNNEL_NEAR, POLE_R, EDGE_STUD_SPACING, EDGE_STUD_LEN, EDGE_WRAP, MAX_GATES, GATE_BURSTS, POLE_SINK, POLE_SCALE, poleSaturate, poleTopStep, POLE_SEAR, PoleRise, planRises, riseAt, rideOver, skirtUnion, skirtBox, skirtHeight, voidAt } from './hyperspaceParts';
import { RIBBON_VERT, RIBBON_OUTER_FRAG, RIBBON_FRAG, POLE_VERT, POLE_FRAG, GATE_VERT, GATE_FRAG, PTS_VERT, PTS_FRAG, CURTAIN_VERT, CURTAIN_FRAG } from './hyperspaceShaders';
import { Ribbon, RibbonShape, FULL_SHAPE, NO_SHAPE, bowAlong, lerpTable, besideRoad, edgesAt } from './hyperspaceRibbon';
import { VORTEX_P_MAX, primesTo } from './hyperspaceVortex';
import * as fieldParts from './hyperspaceField';
import * as vortexParts from './hyperspaceVortex';
export { STARS, starStage } from './hyperspaceVortex';
export { type RibbonShape, followRoll, BOW_CAP_RATIO, bowAlong, EDGE_TAPER, edgesAt } from './hyperspaceRibbon';
export { ribbonCool, T0, METRES_PER_T, THIN_IN, THIN_OUT, WIPE_FADE, LEAD_SPAN, LEAD_EASE, leadTargets, horizonOf, STRIP_BEHIND, MARGIN_CUT, marginAlpha, ROLL_RATE, ROLL_MIN, GATE_OVER, EDGE_STUD_SPACING, EDGE_STUD_LEN, EDGE_STUD_W, EDGE_STUD_IN, EDGE_STUD_FADE, EDGE_CURTAIN_DEPTH, EDGE_CURTAIN_FLARE, EDGE_WRAP, CURTAIN_COL, GATE_BURST_TIME, GATE_BURST_GROW, GATE_SHOW, gateFlash, SKIRT_TINT, SKIRT_TINT_R, SKIRT_TINT_STRETCH, SKIRT_TINT_BRIGHT, POLE_SINK, POLE_NEAR, POLE_BAND, POLE_BLEND, POLE_SCALE, POLE_CHROMA, poleSaturate, poleTopStep, POLE_SEAR, RISE_DUR, RISE_K, RISE_DELAY, RISE_STAGGER, RISE_DONE_BY, RISE_MIN, type PoleRise, riseSlot, planRise, planRises, riseAt, RIDE_FALL, RIDE_GRID, rideOver, skirtUnion, skirtBox, skirtHeight, voidAt } from './hyperspaceParts';


export interface HyperspaceScene {
  dist: number;
  dt: number;
  hyperspace: readonly Stretch[];
  road: readonly RoadSegment[];
  aux: readonly AuxRoad[];
  /** one field of the strip across the corridor (its lane edges), or each ribbon its own (Ribbon.field_) */
  field?: [number, number] | null;
  /** the strip is one flat floor across `field`, and every road on it (yours, a branch, one merging in) only its lane dots */
  floor?: boolean;
  /** a wipeout's fade back to the city waits (the floor is still sliding under the road: view.ts laneShift) */
  holdWipe?: boolean;
  /** how much of the vortex is drawn (1 all; with arches it comes in with the bikes' speed, the starfield phase: view.ts backdropMix) */
  vortexShare?: number;
  /** with arches: how far the number is from the transition to the ceiling, 0 to 1, on the log scale (the stars wink in and streak: STARS) */
  starStage?: number;
  /** the floor alone: how far it stands off the strip's swing at d (view.ts floorBend: straight on while a split is ahead) */
  floorBendAt?: (d: number) => number;
  /** how far sideways the whole strip is swung at d, a split's halves curving apart equally (view.ts splitBend): added to its turn across */
  bendAt?: (d: number) => number;
  /** where a lane of the floor lies across (the corridor's own place, apart from laneToX while a moved corridor settles) */
  floorToX?: (lane: number) => number;
  laneToX: (lane: number) => number;
  lift: (d: number) => number;
  /** where a branch's road is drawn at d: its sideways shift and height, or null where it is not drawn */
  auxAt: (a: AuxRoad, d: number) => { shift: number; y: number } | null;
  /** the number the bikes are on (the vortex grows with it) */
  score: number;
  /** for the twist: the speed, the formation's lanes (lead, how many, which side), the jump ramps' distances, the fork coming */
  speed: number;
  lanes: readonly number[];
  ramps: readonly number[];
  fork: { d: number; joinD: number } | null;
  /** a phone held upright: the turns up and down are kept smaller */
  upright: boolean;
  /** the poles' lanes and distances (the rules'), for keeping a roll off a pole close ahead */
  poleLanes: readonly { lane: number; d: number }[];
  /** the poles, and where each is drawn */
  poles: readonly { x: number; y: number; d: number; hidden?: boolean; id?: number; threat?: boolean }[];
  /** look.stripTwist, look.stripRoll, look.poleHeight, look.poleGlow (view.ts) */
  twistRate: number;
  rollTime: number;
  /** the puzzle field (tuning.hyperspacePuzzle): no critical line, no edge light, and the shape only as `gentle` allows */
  flat?: boolean;
  /** the puzzle field's shape, each part as a share of the city's hyperspace (look.puzzleShape) */
  gentle?: RibbonShape;
  poleHeight: number;
  poleGlow: number;
  /** look.critLine: 1 the critical line as a pixel trace bursting at each zero (CRIT_GLSL), 0 the thin silvery line */
  critLine?: number;
  /** the picture's height in drawn pixels (the glitch blocks are sized from it: glitchCell) */
  drawHeight?: number;
  /** look.poleRise: poles grow from flat over about this many times RISE_DUR seconds (planRise); 0 the fade in of before */
  poleRise: number;
  /** metres a pixel covers at 1 m from the camera (2 tan(fov / 2) / the drawing's height in pixels), for the poles' least width on screen */
  pixel: number;
  /** look.hyperLead (view.ts): the lead-in's strength on the horizon, 0 to 1 (0: the horizon follows the void alone) */
  lead?: number;
  /** look.ribbonEdge (view.ts): 0 the continuous rails, 1 the studs and the light curtains below the edges (Ed, question 546) */
  ribbonEdge?: number;
  /** look.ribbonDots (view.ts): the critical line's and the edges' language, 1 beads (the default, Ed's choice), 0 the pixel style, 2 cat's eyes, 3 motes (lightDots.ts) */
  ribbonDots?: number;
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
  private readonly outerMat: THREE.ShaderMaterial;
  /** the light curtains below the ribbon's edges (CURTAIN_FRAG) */
  private readonly curtainMat: THREE.ShaderMaterial;
  /** the zeros' gates of light (GATE_VERT), and the bursts as the bikes go through one: the t of each zero burst, when */
  readonly gates: THREE.InstancedMesh;
  readonly gateMat: THREE.ShaderMaterial;
  readonly gateInfo: THREE.InstancedBufferAttribute;
  readonly gateBow: THREE.InstancedBufferAttribute;
  gateBursts: { t: number; at: number; r: number }[] = [];
  /** zeros the bikes have gone through (by t), so each bursts once */
  gatesPassed = new Set<number>();
  /** how many gates the bikes went through this frame (for a flash round them: View) */
  gatesNow = 0;
  /** when each pole (by its id) was ridden into, for its sear */
  private poleHits = new Map<number, number>();
  private readonly poleTop: THREE.InstancedBufferAttribute;
  private readonly poleHit: THREE.InstancedBufferAttribute;
  /** the pole tops' colours this frame: the hazard colour, then the palette's scale (POLE_SCALE), far last */
  private readonly topCols = Array.from({ length: POLE_SCALE.length + 1 }, () => new THREE.Color());
  private readonly topOut = new THREE.Color();
  rowBase = 0;
  rowFrom = 0;
  rowTo = 0;
  texStart = NaN;
  readonly reRow = new Float64Array(COLS);
  readonly imRow = new Float64Array(COLS);
  readonly mat: THREE.ShaderMaterial;
  /** the skirts in the ribbon this frame: the drawn poles' and those just passed */
  private skirtsN = 0;
  /** the puzzle field's near pole colour (the same red as a jump's chevrons in a lane the bikes are not in) */
  /** the puzzle field's hottest surface colour (uHeat) */
  private readonly hotPink = new THREE.Color(PUZZLE_HOT);
  private readonly coolCol = new THREE.Color();
  private readonly coolTmp = new THREE.Color();
  private readonly coolBlue = new THREE.Color();
  readonly nearHsl = { h: 0, s: 0, l: 0 };

  private paletteNear(hue: number, lum: number, out: THREE.Color): THREE.Color { return fieldParts.paletteNear(this, hue, lum, out); }
  /** poles the bikes have passed (the rules forget them 14 m behind), for their skirts to ease away */
  private skirtsBehind: { x: number; d: number; fade: number }[] = [];
  readonly aheads = new Float32Array(ALONG);
  private readonly main: Ribbon;
  private readonly branches: Ribbon[];
  /** the roads merging into yours (Ed, 2026-12-11) */
  private readonly joins: Ribbon[];
  /** by a fork's d: the side its branch not taken left by, and where that branch is out of sight */
  private readonly branchGone = new Map<number, { side: number; d: number }>();
  /**
   * The side ribbons as drawn this frame (the branches and the roads merging in), sample by sample: their edges, height,
   * lanes, alpha and edge lane at each of `aheads` metres ahead of `dist`, or null where there is none. For the lane dots.
   */
  sides: { dist: number; aheads: Float32Array; vals: ([number, number, number, number, number, number] | null)[] }[] = [];
  private setRibbon(b: Ribbon, dist: number, edges: boolean, at: (d: number) => [number, number, number, number, number, number] | null, hide = false): void { return fieldParts.setRibbon(this, b, dist, edges, at, hide); }
  private readonly poles: THREE.InstancedMesh;
  private readonly poleMat: THREE.ShaderMaterial;
  readonly vortex: THREE.Mesh;
  readonly vortexMat: THREE.ShaderMaterial;
  vortexGlow = 0.75;
  /** the stars' wink-in clock, seconds since the starfield was shown (STARS; 1e3 long done) */
  winkT = 1e3;
  starStage: number | undefined = undefined;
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
   * depth), so it alone is left as the ribbon, poles, rings and riders fade out. Off: as usual, before the strip.
   */
  /** the ending: how far the vortex fills in where it is kept thin for the strip (the floor, the middle, the lower half), 0 to 1 */
  set endOpen(k: number) {
    this.vortexMat.uniforms.uOpen.value = k;
    // (and the zeros' gates, kept through the ending, close into full circles as the ribbon goes)
    this.gateMat.uniforms.uOpen.value = k;
  }

  endOnTop(on: boolean): void {
    this.vortex.renderOrder = on ? 1001 : 0.5;
    // The zeros' gates too (Ed, 2026-12-08: the circle arcs stay when the rest of the ribbon fades), over the veil and
    // the vortex, and seen whole (no depth test: the faded ribbon's depth would still hide their lower halves).
    this.gates.renderOrder = on ? 1002 : 2.8;
    this.gateMat.depthTest = !on;
    if (this.vortexMat.depthTest === !on) return;
    this.vortexMat.depthTest = !on;
  }
  readonly pinRoll = new THREE.Quaternion();
  private readonly poleFade: THREE.InstancedBufferAttribute;
  /** how far each pole has grown from flat (1 whole; poleRise) */
  private readonly poleGrow: THREE.InstancedBufferAttribute;
  /** each pole's growth, planned when it is first drawn (planRise) */
  private poleRises = new Map<number, PoleRise>();
  /** each pole's foot colour: the ribbon's heat colour where it stands */
  private readonly poleFoot: THREE.InstancedBufferAttribute;
  private readonly footCol = new THREE.Color();
  readonly footMix = new THREE.Color();
  /** when each pole on the road (by its id) was first drawn, for its fade-in */
  private poleSeen = new Map<number, number>();
  /** where each pole was last drawn, and poles taken away while ahead, fading out where they stood */
  private poleLast = new Map<number, { x: number; y: number; d: number; fade: number }>();
  private poleGhosts: { x: number; y: number; d: number; fade: number; at: number }[] = [];
  readonly zAxis = new THREE.Vector3(0, 0, 1);
  speed = 0;
  /** barrel rolls placed along the road: where each starts, how long it is, and how far it has eased in (0 to 1) */
  private rolls: { d: number; full: number; length: number; dir: 1 | -1; morph: number; cancel?: boolean }[] = [];
  /** the stretches round forks where the twist holds still, and how much twist distance is held behind them */
  private holds: { fork: number; a: number; b: number; morph: number }[] = [];
  private heldBehind = 0;
  /** dives placed along the road (Ed, 2026-12-07: "sometimes curve downwards"): where each starts, how long, how deep, eased in */
  private dives: { d: number; length: number; depth: number; morph: number }[] = [];
  /** whether the twist table is in use this frame */
  twisting = false;
  zeros: number[] = [];
  grams: number[] = [];
  markedTo = -Infinity;
  time = 0;
  wipeAt = -1;
  private wipeKey = '';
  readonly m4 = new THREE.Matrix4();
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
        uSingN: { value: 0 }, uZeroN: { value: 0 }, uGramN: { value: 0 },
        uC0: c(), uC1: c(), uC2: c(), uC3: c(), uRailL: c(), uRailR: c(), uNight: c(), uHot: c(), uHazard: c(), uHeat: c(),
        uSing: { value: Array.from({ length: MAX_SING }, () => new THREE.Vector4()) },
        uSingCol: { value: Array.from({ length: MAX_SING }, () => new THREE.Color()) },
        uZeros: { value: new Array(MAX_MARKS).fill(0) },
        uGram: { value: new Array(MAX_MARKS).fill(0) },
        uCritLine: { value: 1 }, uTime: { value: 0 }, uCell: { value: 4 }, uDist: { value: 0 },
        uDots: { value: 0 },
        uEdgeK: { value: 1 }, uEdgeAlong: { value: 0 }, uStudLen: { value: EDGE_STUD_LEN }, uFlat: { value: 0 }, uFieldMirror: { value: 0 },
      },
    });
    this.outerMat = new THREE.ShaderMaterial({
      vertexShader: RIBBON_VERT,
      fragmentShader: RIBBON_OUTER_FRAG,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      // the very uniforms of the strip's own material (the same ζ ring, rows and palette)
      uniforms: this.mat.uniforms,
    });
    const mu = this.mat.uniforms;
    this.curtainMat = new THREE.ShaderMaterial({
      vertexShader: CURTAIN_VERT,
      fragmentShader: CURTAIN_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      uniforms: {
        uSing: mu.uSing, uSingN: mu.uSingN, uRailL: mu.uRailL, uRailR: mu.uRailR,
        uEdgeK: mu.uEdgeK, uEdgeAlong: mu.uEdgeAlong, uStudLen: mu.uStudLen, uTime: mu.uTime,
        uCell: mu.uCell, uZeros: mu.uZeros, uZeroN: mu.uZeroN, uDots: mu.uDots,
      },
    });
    this.main = new Ribbon(this.mat, this.aheads, this.outerMat, this.curtainMat);
    this.branches = [new Ribbon(this.mat, this.aheads, this.outerMat, this.curtainMat), new Ribbon(this.mat, this.aheads, this.outerMat, this.curtainMat)];
    this.joins = [new Ribbon(this.mat, this.aheads, this.outerMat, this.curtainMat), new Ribbon(this.mat, this.aheads, this.outerMat, this.curtainMat)];
    const sides = [...this.branches, ...this.joins];
    this.group.add(this.main.mesh, ...sides.map((b) => b.mesh), this.main.outer, ...sides.map((b) => b.outer));
    this.group.add(this.main.curtain, ...sides.map((b) => b.curtain));

    this.poleMat = new THREE.ShaderMaterial({
      vertexShader: POLE_VERT,
      fragmentShader: POLE_FRAG,
      transparent: true,
      depthWrite: false,
      uniforms: { uSize: { value: new THREE.Vector2(4.2, 22) }, uTime: { value: 0 }, uGlow: { value: 1 }, uPixel: { value: 0.001 }, uSizeY: { value: 22 } },
    });
    const pgeo = new THREE.PlaneGeometry(1, 1);
    this.poleFade = new THREE.InstancedBufferAttribute(new Float32Array(96), 1);
    pgeo.setAttribute('aFade', this.poleFade);
    this.poleFoot = new THREE.InstancedBufferAttribute(new Float32Array(96 * 3), 3);
    pgeo.setAttribute('aFoot', this.poleFoot);
    this.poleTop = new THREE.InstancedBufferAttribute(new Float32Array(96 * 3), 3);
    pgeo.setAttribute('aTop', this.poleTop);
    this.poleHit = new THREE.InstancedBufferAttribute(new Float32Array(96), 1);
    pgeo.setAttribute('aHit', this.poleHit);
    this.poleGrow = new THREE.InstancedBufferAttribute(new Float32Array(96).fill(1), 1);
    pgeo.setAttribute('aGrow', this.poleGrow);
    this.poles = new THREE.InstancedMesh(pgeo, this.poleMat, 96);
    this.poles.count = 0;
    this.poles.frustumCulled = false;
    this.poles.renderOrder = 3;
    this.poles.name = 'poles';
    this.group.add(this.poles);

    // the zeros' gates: one band of 160 quads round, three rows across (inside edge, line, outside edge)
    const SEG = 160;
    const gpos: number[] = [];
    const gg: number[] = [];
    const gidx: number[] = [];
    for (let i = 0; i <= SEG; i++) {
      for (const side of [-1, 0, 1]) {
        gpos.push(0, 0, 0);
        gg.push((i / SEG) * Math.PI * 2, side);
      }
      if (i > 0) {
        const a = (i - 1) * 3;
        const b = i * 3;
        for (let k = 0; k < 2; k++) gidx.push(a + k, b + k, a + k + 1, a + k + 1, b + k, b + k + 1);
      }
    }
    const ggeo = new THREE.BufferGeometry();
    ggeo.setAttribute('position', new THREE.Float32BufferAttribute(gpos, 3));
    ggeo.setAttribute('aG', new THREE.Float32BufferAttribute(gg, 2));
    ggeo.setIndex(gidx);
    this.gateInfo = new THREE.InstancedBufferAttribute(new Float32Array((MAX_GATES + GATE_BURSTS) * 4), 4);
    ggeo.setAttribute('aGate', this.gateInfo);
    this.gateBow = new THREE.InstancedBufferAttribute(new Float32Array(MAX_GATES + GATE_BURSTS), 1);
    ggeo.setAttribute('aBow', this.gateBow);
    this.gateMat = new THREE.ShaderMaterial({
      vertexShader: GATE_VERT,
      fragmentShader: GATE_FRAG,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      // no stacking (as the ring rows): where gates overlap the brightest is kept, not the sum
      blending: THREE.CustomBlending,
      blendEquation: THREE.MaxEquation,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneFactor,
      uniforms: { uColor: c(), uTime: { value: 0 }, uPixel: { value: 0.001 }, uOpen: { value: 0 } },
    });
    this.gates = new THREE.InstancedMesh(ggeo, this.gateMat, MAX_GATES + GATE_BURSTS);
    this.gates.count = 0;
    this.gates.frustumCulled = false;
    // after the strip and the surface beyond the rails (2.5), with the poles
    this.gates.renderOrder = 2.8;
    this.gates.name = 'zero gates';
    this.group.add(this.gates);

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

  /**
   * How high the poles' skirts lift the ribbon at x (metres across) and `ahead` metres in front of the bikes, as drawn
   * (the highest of any pole near), for the riders to ride over them. 0 out of the void.
   */
  /** A bike rode into a pole (by its id): it sears (POLE_SEAR). */
  poleHitBy(id: number): void {
    this.poleHits.set(id, this.time);
  }

  /** How high a rider rides at x, `ahead` metres in front of the bikes, at `speed`: over the skirts, lifting off them (rideOver). */
  rideAt(x: number, ahead: number, speed: number): number {
    if (!this.group.visible || !(this.mat.uniforms.uSingN.value as number)) return 0;
    return rideOver((a) => this.skirtAt(x, ahead + a), speed, this.distNow + ahead);
  }

  /**
   * How high a rider rides with its footprint `halfW` metres either side of x and `halfL` metres either way along the
   * road from `ahead` (Ed, 2026-12-09: "Light riders go into the ribbon (probably pole skirts again)"): the glide over
   * the skirts (rideOver) of the highest swell anywhere under it, not only under its middle, so neither its side nor its
   * nose nor its tail dips into a skirt it rides across.
   */
  rideFoot(x: number, ahead: number, speed: number, halfW: number, halfL: number): number {
    if (!this.group.visible || !(this.mat.uniforms.uSingN.value as number)) return 0;
    return rideOver((a) => this.skirtBox(x, ahead + a, halfW, halfL), speed, this.distNow + ahead);
  }

  /** The highest a skirt stands anywhere in a box `halfW` across and `halfL` along about (x, ahead) (skirtBox). */
  skirtBox(x: number, ahead: number, halfW: number, halfL: number): number {
    if (!this.group.visible) return 0;
    return skirtBox(this.mat.uniforms.uSing.value as THREE.Vector4[], this.mat.uniforms.uSingN.value as number, x, ahead, halfW, halfL);
  }

  /** the zeros' gates' colour (by reference: the strip's hot colour), for the puzzle field's circles to match (rings.ts) */
  gateColor(): THREE.Color {
    return this.mat.uniforms.uHot.value as THREE.Color;
  }

  /** the poles' skirt uniforms (by reference), for anything lying on the ribbon to ride over them (rowLanes.ts) */
  skirtUniforms(): { uSing: THREE.IUniform; uSingN: THREE.IUniform } {
    return { uSing: this.mat.uniforms.uSing, uSingN: this.mat.uniforms.uSingN };
  }

  skirtAt(x: number, ahead: number): number {
    if (!this.group.visible) return 0;
    const su = this.mat.uniforms.uSing.value as THREE.Vector4[];
    const n = this.mat.uniforms.uSingN.value as number;
    const hs: number[] = [];
    for (let i = 0; i < n; i++) hs.push(skirtHeight(x - su[i].x, ahead - su[i].y, su[i].w));
    return skirtUnion(hs);
  }

  /** t on the strip d metres along (from the current stretch's start) */
  tAt(d: number): number {
    return T0 + (d - (this.current?.from ?? d)) / METRES_PER_T;
  }

  /** Forget everything (a new run). */
  reset(): void {
    this.current = null;
    this.texStart = NaN;
    this.zeros = [];
    this.grams = [];
    this.markedTo = -Infinity;
    this.gatesPassed.clear();
    this.gateBursts = [];
    this.poleHits.clear();
    this.skirtsBehind = [];
    this.wipeAt = -1;
    this.wipeKey = '';
    this.rolls = [];
    this.dives = [];
    this.holds = [];
    this.heldBehind = 0;
    this.twisting = false;
    this.here = 0;
    this.horizon = 0;
    this.leadIn = 0;
    this.leadOut = 0;
    this.fade = 0;
    this.group.visible = false;
    this.vortex.visible = false;
  }

  /** where the bikes are along the road (for the glide's points fixed on the road: rideAt) */
  private distNow = 0;

  private leadOn(p: HyperspaceScene, cur: Stretch | null): void { return vortexParts.leadOn(this, p, cur); }

  private drawVortex(p: HyperspaceScene): void { return vortexParts.drawVortex(this, p); }

  update(p: HyperspaceScene): void {
    const { dist } = p;
    this.distNow = dist;
    this.time += p.dt;
    // The stretch to draw: the first not yet wholly behind (a wipeout's, until the city is back).
    let cur: Stretch | null = null;
    for (const x of p.hyperspace) {
      const keep = x.wipe ? x === this.current && this.wipeLeft() > 0 : x.to + THIN_OUT > dist - 60;
      if (keep) {
        cur = x;
        break;
      }
    }
    if (cur && cur.wipe) {
      const key = `${cur.from}:${cur.to}`;
      if (key !== this.wipeKey) {
        this.wipeKey = key;
        this.wipeAt = this.time;
      }
      // (held while a moved corridor is still settling under the road: the city comes back once the floor has stopped
      // sliding; Ed, 2026-12-11)
      if (p.holdWipe) this.wipeAt = this.time;
    }
    if (cur !== this.current) {
      if (!cur || !this.current || cur.from !== this.current.from) {
        this.texStart = NaN;
        this.zeros = [];
        this.grams = [];
        this.markedTo = -Infinity;
      }
      this.current = cur;
    }
    const wipe = cur?.wipe ? this.wipeLeft() : 1;
    this.fade = cur ? wipe : 0;
    // (An open stretch ends at Infinity, which a shader must never see.)
    // (A wipeout's stretch is drawn as if open: all of it fades back to the city together, by `fade`.)
    if (cur) this.zone.set(cur.from - dist, cur.wipe ? 1e7 : Math.min(1e7, cur.to - dist), THIN_IN, THIN_OUT);
    const only = cur ? [cur] : [];
    this.here = voidAt(only, dist, wipe);
    this.leadOn(p, cur);
    this.drawVortex(p);
    const ahead = voidAt(only, dist + AHEAD_MAX, wipe);
    this.group.visible = !!cur && this.fade > 0 && (this.here > 0 || ahead > 0 || cur.from - dist < AHEAD_MAX + THIN_IN);
    if (!cur) return;
    // ζ is worked out from the strip's start as soon as the stretch is known (720 m ahead: well before it shows).
    this.fillRows(cur, dist);
    if (!this.group.visible) {
      this.twisting = false;
      return;
    }

    const u = this.mat.uniforms;
    const tNow = this.tAt(dist);
    const kNow = (tNow - T0) / DT;
    u.uRowNow.value = (((kNow - this.rowBase) % ROWS) + ROWS) % ROWS;
    // the edges: studs and curtains (look.ribbonEdge), their pattern fixed to the road; a stud drawn a frame's travel
    // longer, so at speed it streams past as a dash rather than strobing
    // (the puzzle field: none of the edges' own light, neither studs, curtains nor rail glow; the surface carried on past
    // them stays. Ed, 2026-12-09: "Ribbon edge: keep the continuation, remove the rest")
    // (its edges' alpha kept as with the studs, uFlat taking the studs' light away: with the rails' alpha instead the dark
    // margin left a dark line down each side; Ed, 2026-12-09)
    const edgeK = Math.max(0, Math.min(1, p.ribbonEdge ?? 1));
    u.uFlat.value = p.flat ? 1 : 0;
    u.uEdgeK.value = edgeK;
    u.uEdgeAlong.value = ((dist % EDGE_WRAP) + EDGE_WRAP) % EDGE_WRAP;
    u.uStudLen.value = Math.min(EDGE_STUD_SPACING * 0.5, EDGE_STUD_LEN + (Math.max(0, p.speed) / 60) * 0.8);
    // the ribbons: the road you are on, and the branches of a fork
    for (const r of [this.main, ...this.branches, ...this.joins]) r.field_ = p.field ?? null;
    u.uFieldMirror.value = p.floor && p.field ? 1 : 0;
    this.sides = [];
    const floor = p.floor ? p.field ?? null : null;
    let anyMain = false;
    for (let i = 0; i < ALONG; i++) {
      const a = this.aheads[i];
      const d = dist + a;
      const alpha = voidAt(only, d, wipe);
      anyMain ||= alpha > 0;
      // (one floor across the corridor, whatever your road's lanes: Ed, 2026-12-11, "one flat floor and roads are just lane dots")
      const e = floor ? { left: floor[0] + 0.5 - FLOOR_MARGIN, right: floor[1] - 0.5 + FLOOR_MARGIN } : edgesAt(p.road, d);
      const fx = floor && p.floorToX ? p.floorToX : p.laneToX;
      const fb = floor ? p.floorBendAt?.(d) ?? 0 : 0;
      // (its points gathered over your road and three lanes either side, where the poles' skirts are)
      let dense: [number, number] | null = null;
      if (floor) {
        const r = edgesAt(p.road, d);
        dense = [p.laneToX(r.left - 3.5), p.laneToX(r.right + 3.5)];
      }
      this.main.set(i, fx(e.left - 0.5) + fb, fx(e.right + 0.5) + fb, p.lift(d) - 0.02, -a, e.right - e.left + 1, alpha, e.left - 0.5, dense);
    }
    this.main.done(anyMain, edgeK > 0 && !p.flat);
    const splits = p.aux.filter((a) => a.kind === 'split' && a.d < dist + AHEAD_MAX && a.d > dist - 400).slice(0, this.branches.length);
    this.branches.forEach((b, j) => {
      const a = splits[j];
      this.setRibbon(b, dist, edgeK > 0 && !p.flat, (d) => {
        const at = a && d >= a.d ? p.auxAt(a, d) : null;
        if (!a || !at) return null;
        const lanes = a.joined && d >= a.joined.d ? a.joined : a;
        // The branch not taken fades as it curves away (from one road's width aside to three), so it never crosses the view.
        const across = p.laneToX(lanes.right + 0.5) - p.laneToX(lanes.left - 0.5);
        const away = Math.abs(at.shift) / Math.max(1, across);
        const alpha = voidAt(only, d, wipe) * (1 - Math.min(1, Math.max(0, (away - 1) / 2)) ** 2);
        // (a little under your road, SIDE_DROP, so where it peels away from beside it the two surfaces never fight)
        return [p.laneToX(lanes.left - 0.5) + at.shift, p.laneToX(lanes.right + 0.5) + at.shift, at.y - (floor ? 0 : SIDE_DROP), lanes.right - lanes.left + 1, alpha, lanes.left - 0.5];
      }, !!floor);
    });
    // The roads that merge in (Ed, 2026-12-11: "We don't see merging lanes"): each slides in from its side over the last
    // JOIN_SLIDE metres before it meets your road, coming out of the void (faded in over JOIN_FADE) from JOIN_SHOW before.
    // (only those merging into your road: the branch you did not take has its own, in its lanes, which once lay right over
    // yours; Ed, 2026-12-11, "There is a bug in the way lanes are being drawn")
    const joins = p.aux.filter((a) => a.kind === 'join' && a.d > dist - 20 && a.d - JOIN_SHOW < dist + AHEAD_MAX && besideRoad(p.road, a)).slice(0, this.joins.length);
    // (one coming in on the side the branch not taken left by shows only from where that branch is out of sight, so the
    // two are never there together: Ed, 2026-12-11. Worked out while the branch is still known, and kept by its fork.)
    for (const sp of p.aux) {
      // (looked at afresh while the fork is still ahead: which branch is the one not taken changes as the bikes change lanes)
      if (sp.kind !== 'split' || (this.branchGone.has(sp.d) && p.fork?.d !== sp.d)) continue;
      let gone = sp.d + BRANCH_GONE_MOST;
      for (let d = sp.d; d < sp.d + BRANCH_GONE_MOST; d += 20) {
        const at = p.auxAt(sp, d);
        const lanes = sp.joined && d >= sp.joined.d ? sp.joined : sp;
        const across = p.laneToX(lanes.right + 0.5) - p.laneToX(lanes.left - 0.5);
        if (!at || Math.abs(at.shift) / Math.max(1, across) >= 3) { gone = d; break; }
      }
      this.branchGone.set(sp.d, { side: sp.side, d: gone });
    }
    for (const k of this.branchGone.keys()) if (k < dist - 3000) this.branchGone.delete(k);
    this.joins.forEach((b, j) => {
      const a = joins[j];
      const left = a?.fork ? this.branchGone.get(a.fork.d) : undefined;
      const from = a ? Math.max(a.d - JOIN_SHOW, left && left.side === a.side ? left.d + 20 : -Infinity) : 0;
      this.setRibbon(b, dist, edgeK > 0 && !p.flat, (d) => {
        if (!a || d > a.d || d < from) return null;
        const across = p.laneToX(a.right + 0.5) - p.laneToX(a.left - 0.5);
        // (in from well out to the side over all the way it is shown, never waiting alongside: Ed, 2026-12-11, "They come
        // in from the side off camera and join to add lanes")
        const u = Math.min(1, (a.d - d) / Math.max(JOIN_SLIDE, a.d - from));
        const shift = a.side * (across + JOIN_GAP + JOIN_FAR) * u * u * (3 - 2 * u);
        const alpha = voidAt(only, d, wipe) * Math.min(1, (d - from) / JOIN_FADE);
        return [p.laneToX(a.left - 0.5) + shift, p.laneToX(a.right + 0.5) + shift, p.lift(d) - (floor ? 0 : SIDE_DROP), a.right - a.left + 1, alpha, a.left - 0.5];
      }, !!floor);
    });

    // colours, live from the palette (its drift carries through)
    u.uC0.value.copy(primeColor(2));
    u.uC1.value.copy(primeColor(7));
    u.uC2.value.copy(primeColor(17));
    u.uC3.value.copy(primeColor(31));
    u.uRailL.value.copy(live.edgeLeft.color);
    u.uRailR.value.copy(live.edgeRight.color);
    if (p.flat) {
      u.uRailL.value.setRGB(0, 0, 0);
      u.uRailR.value.setRGB(0, 0, 0);
    }
    u.uNight.value.copy(live.night.color);
    u.uHot.value.copy(primeColor(59)).lerp(this.white, 0.4);
    // the surface's hottest, where |ζ| is least (at each zero): the hot colour, or in the puzzle field hot pink, so the
    // zeros no longer glow white under the white circles (Ed, 2026-12-09: "can we change the palette instead, so that
    // it's hot pink?")
    if (p.flat) u.uHeat.value.copy(this.hotPink);
    else u.uHeat.value.copy(u.uHot.value);
    u.uHazard.value.copy(live.hazard.color);
    // The ribbon cooled: its heat from black to one purple, not up through the palette's blues, purples and pinks
    // (Ed, 2026-12-13: "we should cool the ribbon; at the moment it goes from black to blue purple pink; it should go
    // from black to purple"; then "there should be shades of blue between black and purple!"): black, the blue, the purple;
    // ζ's direction still tints it, in shades between them. The poles' feet follow (heatAt).
    const cool = ribbonCool.amount;
    if (cool > 0) {
      const pur = this.paletteNear(ribbonCool.hue[1], ribbonCool.lum[1], this.coolCol);
      // (the palette's night, nearly black)
      u.uNight.value.lerp(this.coolTmp.copy(live.night.color).multiplyScalar(0.25), cool);
      const blue = this.paletteNear(ribbonCool.hue[0], ribbonCool.lum[0], this.coolBlue);
      u.uC0.value.lerp(blue, cool);
      u.uC1.value.lerp(this.coolTmp.copy(blue).lerp(pur, 0.5), cool);
      u.uC2.value.lerp(pur, cool);
      u.uC3.value.lerp(this.coolTmp.copy(pur).multiplyScalar(1.15), cool);
      u.uHeat.value.lerp(this.coolTmp.copy(pur).multiplyScalar(ribbonCool.peak), cool);
    }

    // the zeros and Gram points ahead
    this.markZeros(tNow);
    const zs = u.uZeros.value as number[];
    let zn = 0;
    for (const z of this.zeros) {
      if (zn >= MAX_MARKS) break;
      zs[zn++] = (z - tNow) * METRES_PER_T;
    }
    // the critical line's look (look.critLine), its clock, where along the road, and its block size
    u.uCritLine.value = p.flat ? -1 : p.critLine ?? 1;
    u.uDots.value = Math.round(Math.max(0, Math.min(3, p.ribbonDots ?? 1)));
    u.uTime.value = this.time;
    u.uDist.value = dist % 4096;
    u.uCell.value = glitchCell(p.drawHeight ?? 800);
    u.uZeroN.value = zn;
    u.uGramN.value = 0;
    this.placeGates(p, only, wipe, tNow);

    // the poles
    let n = 0;
    const su = u.uSing.value as THREE.Vector4[];
    const sc = u.uSingCol.value as THREE.Color[];
    // (a pole past the bikes is no longer drawn from 15 m behind, but its skirt stays in the ribbon, easing down to
    // nothing by SKIRT_BEHIND: the skirt reaches far along the road, and dropping it at once jerked the ribbon and all on
    // it down; Ed, 2026-12-09: "Things jerk downwards after a skirt")
    const near = p.poles.filter((o) => !o.hidden && o.d - dist > -15 && o.d - dist < 900);
    near.sort((x, y) => x.d - y.d);
    // Each fades in over POLE_FADE_IN seconds from when it is first drawn (wherever that is: the rules place them from
    // spawnAhead out to a row's gap further), so none pops in (Ed, 2026-12-07: "poles ... aren't drawn far enough away").
    const seenNow = new Map<number, number>();
    // the pole tops' colours: the hazard colour, then the palette's scale far out, each as bright as the hazard colour
    const hz = live.hazard.color;
    const peak = Math.max(hz.r, hz.g, hz.b, 1e-3);
    this.topCols[0].copy(hz);
    POLE_SCALE.forEach((q, j) => {
      const l = livePrime(q).color;
      const [r, g, b] = poleSaturate([l.r, l.g, l.b]);
      const c = this.topCols[j + 1].setRGB(r, g, b);
      c.multiplyScalar(peak / Math.max(c.r, c.g, c.b, 1e-3));
    });
    for (const [id, at] of this.poleHits) if (this.time - at > POLE_SEAR) this.poleHits.delete(id);
    const top = (ahead: number, id: number | undefined, i: number, threat = false) => {
      const step = poleTopStep(ahead);
      const k = Math.min(POLE_SCALE.length - 1, Math.floor(step));
      if (p.flat) {
        // the puzzle field: white, near and far, as bright as the hazard colour (Ed, 2026-12-09: "poles stay white
        // instead of going red"; they went from white far off to red near); the hazard colour while it would harm the
        // bike in its lane if you don't steer (Ed, 2026-12-10: "Poles should also go from white to hazard colour")
        if (threat) this.topOut.copy(hz);
        else this.topOut.copy(this.white).multiplyScalar(peak);
      } else this.topOut.copy(this.topCols[k]).lerp(this.topCols[k + 1], step - k);
      this.poleTop.setXYZ(i, this.topOut.r, this.topOut.g, this.topOut.b);
      const hit = id === undefined ? undefined : this.poleHits.get(id);
      this.poleHit.setX(i, hit === undefined ? 0 : Math.exp(-(this.time - hit) / (POLE_SEAR * 0.35)));
    };
    // Growing from flat (look.poleRise > 0): the poles first drawn this frame are planned nearest first, none starting
    // with another (planRise); 0 is the fade in of before.
    const rising = p.poleRise > 0;
    if (rising && near.some((o) => o.id !== undefined && !this.poleRises.has(o.id))) {
      // the new poles and those planned but not yet started, planned again together, clear of those under way
      const started: number[] = [];
      const todo: { id: number; ahead: number }[] = [];
      for (const o of near) {
        if (o.id === undefined) continue;
        const r = this.poleRises.get(o.id);
        if (r && r.start <= this.time) {
          if (r.start > this.time - 1) started.push(r.start);
        } else todo.push({ id: o.id, ahead: o.d - dist });
      }
      for (const [id, r] of planRises(todo, this.time, p.speed, started, p.poleRise)) this.poleRises.set(id, r);
    }
    const risesNow = new Map<number, PoleRise>();
    for (const o of near) {
      if (n >= this.poles.instanceMatrix.count) break;
      const first = o.id === undefined ? this.time - POLE_FADE_IN : this.poleSeen.get(o.id) ?? this.time;
      if (o.id !== undefined) seenNow.set(o.id, first);
      const rise = o.id === undefined ? undefined : this.poleRises.get(o.id);
      if (rise && o.id !== undefined) risesNow.set(o.id, rise);
      const grow = rising ? (rise ? riseAt(rise, this.time) : 1) : 1;
      // (rising: the flat spot shows quickly as it starts to stretch; else the fade in of before)
      const fade = rising ? Math.min(1, grow / 0.12) : Math.min(1, (this.time - first) / POLE_FADE_IN);
      const lift = rising ? grow : fade;
      // (standing on top of its own skirt, its foot sunk into it; growing, both scaled from flat together)
      this.m4.makeTranslation(o.x, o.y + (SKIRT_HEIGHT - POLE_SINK) * lift, -(o.d - dist));
      top(o.d - dist, o.id, n, o.threat);
      this.poles.setMatrixAt(n, this.m4);
      this.poleFade.setX(n, fade * fade * (3 - 2 * fade));
      this.poleGrow.setX(n, grow);
      this.heatAt(p, o.x, o.d, this.footCol);
      this.poleFoot.setXYZ(n, this.footCol.r, this.footCol.g, this.footCol.b);
      if (n < MAX_SING) { su[n].set(o.x, o.d - dist, POLE_R, lift); sc[n].copy(this.topOut); }
      if (o.id !== undefined) this.poleLast.set(o.id, { x: o.x, y: o.y, d: o.d, fade: lift });
      n++;
    }
    // A pole the rules take away while still ahead (those beyond hyperspace's end, once it is placed) fades out where it
    // stood instead of vanishing.
    for (const [id, last] of this.poleLast) {
      if (seenNow.has(id)) continue;
      this.poleLast.delete(id);
      // (one passed: its skirt eases away behind the bikes, below)
      if (last.d - dist <= 3) this.skirtsBehind.push({ x: last.x, d: last.d, fade: last.fade });
      if (last.d - dist > 3) this.poleGhosts.push({ ...last, at: this.time });
    }
    this.poleGhosts = this.poleGhosts.filter((g) => g.d - dist > -15 && this.time - g.at < POLE_FADE_IN);
    for (const g of this.poleGhosts) {
      if (n >= this.poles.instanceMatrix.count) break;
      const left = g.fade * (1 - (this.time - g.at) / POLE_FADE_IN);
      this.m4.makeTranslation(g.x, g.y + (SKIRT_HEIGHT - POLE_SINK) * left, -(g.d - dist));
      top(g.d - dist, undefined, n);
      this.poles.setMatrixAt(n, this.m4);
      this.poleFade.setX(n, left * left * (3 - 2 * left));
      this.poleGrow.setX(n, 1);
      this.heatAt(p, g.x, g.d, this.footCol);
      this.poleFoot.setXYZ(n, this.footCol.r, this.footCol.g, this.footCol.b);
      if (n < MAX_SING) { su[n].set(g.x, g.d - dist, POLE_R, left); sc[n].copy(this.topOut); }
      n++;
    }
    // the skirts of the poles just passed, in the slots left (nearest first), easing away (their poles are not drawn)
    let sk = Math.min(n, MAX_SING);
    this.skirtsBehind = this.skirtsBehind.filter((o) => o.d - dist > -SKIRT_BEHIND).sort((x, y) => y.d - x.d);
    for (const o of this.skirtsBehind) {
      if (sk >= MAX_SING) break;
      const k = Math.max(0, Math.min(1, (o.d - dist + SKIRT_BEHIND) / (SKIRT_BEHIND - 15)));
      su[sk].set(o.x, o.d - dist, POLE_R, o.fade * k * k * (3 - 2 * k));
      if (p.flat) sc[sk].copy(this.white).multiplyScalar(peak);
      else sc[sk].copy(this.topCols[0]);
      sk++;
    }
    this.skirtsN = sk;
    this.poleSeen = seenNow;
    this.poleRises = risesNow;
    this.poleFade.needsUpdate = n > 0;
    this.poleGrow.needsUpdate = n > 0;
    this.poleFoot.needsUpdate = n > 0;
    this.poleTop.needsUpdate = n > 0;
    this.poleHit.needsUpdate = n > 0;
    this.poles.count = n;
    this.poles.instanceMatrix.needsUpdate = n > 0;
    u.uSingN.value = Math.max(Math.min(n, MAX_SING), this.skirtsN);
    const pu = this.poleMat.uniforms;
    pu.uTime.value = this.time;
    pu.uSize.value.set(4.2, p.poleHeight);
    pu.uSizeY.value = p.poleHeight;
    pu.uGlow.value = p.poleGlow;
    pu.uPixel.value = p.pixel;

    this.shape(p, cur, wipe);

  }

  private placeGates(p: HyperspaceScene, only: Stretch[], wipe: number, tNow: number): void { return fieldParts.placeGates(this, p, only, wipe, tNow); }

  private wipeLeft(): number { return fieldParts.wipeLeft(this); }

  private fillRows(cur: Stretch, dist: number): void { return fieldParts.fillRows(this, cur, dist); }

  private heatAt(p: HyperspaceScene, x: number, d: number, out: THREE.Color): THREE.Color { return fieldParts.heatAt(this, p, x, d, out); }

  writeRow(k: number): void { return fieldParts.writeRow(this, k); }

  private markZeros(tNow: number): void { return fieldParts.markZeros(this, tNow); }

  /**
   * The strip's shape (Ed, 2026-12-07: "twist and ripple and barrel-roll, with you staying in your lane and not falling
   * off"; "it should feel like it's twisting and turning freely in space; we lose all sense of up and down; the ribbon
   * still lines up with the bottom of the screen when it gets close"; drawing only, the rules stay in lanes). The strip
   * turns about its centre line all the time, its angle wandering on and on round (never rocking back to level), sweeps
   * in long turns from side to side and up and down through space, is always bowed across into a U or a ^ (bowAlong), now
   * and then curves downwards into a dive, and now
   * and then does a full barrel roll, one turn over 2.2 s of riding. All of it only well inside the strip (none within 150 m of its ends, so never through the
   * transition), eased in over 300 m. A roll is placed 150 m ahead of the bikes only while the road there is clear: no
   * pole in the formation's lanes (or either side) from the bikes to past the roll's end, no jump ramp near it (its run-up
   * and flight), no fork within it, the strip covering it all, and none within 700 m of the last. It eases in over half
   * a second, so it never pops. The table goes to the shaders (bend.ts `twistTable`); the camera rolls with the strip at
   * the bikes (View.twistCamera), so the near strip stays level with the bottom of the screen while the void wheels round.
   */
  private shape(p: HyperspaceScene, cur: Stretch, wipe: number): void {
    const { dist } = p;
    const updown = p.upright ? 0.6 : 1;
    const smooth = (a: number, b: number, v: number) => {
      const k = Math.max(0, Math.min(1, (v - a) / (b - a)));
      return k * k * (3 - 2 * k);
    };
    // Rolls (Ed, 2026-12-07: "barrel rolls need to be drawn further away"; "transitions into barrel rolls aren't
    // smooth"): a roll is placed ROLL_AHEAD (700 m) down the road, eased in, a turn over rollTime seconds of riding
    // (look.stripRoll) and never over less than ROLL_MIN metres, so it is gentle wherever it is seen (Ed, 2026-12-08:
    // "hyperspace twists get too tight": it used to be seen coming as a corkscrew a third of its length, three times as
    // tight, drawn out only from 650 m to 200 m ahead). Only where no ramp or fork is near it and well inside the strip;
    // never within 700 m of the last. A ramp or fork that turns up near one still far off (more than 250 m) eases it away.
    // The puzzle field (Ed, 2026-12-09: "Let's try this with a totally flat ribbon (we can put bow, twist etc back)"; then
    // "We should make these ribbon shape effects much much more gentle than they were before, as there is now a puzzle
    // and it's not just dodging and reaction speed. Let's reintroduce them one by one"): each of the shape's parts
    // scaled by p.gentle (0 none, 1 as in the city's hyperspace); rolls and dives only where it is above 0.
    const g = p.flat ? p.gentle ?? NO_SHAPE : FULL_SHAPE;
    if (!(g.roll > 0)) this.rolls = [];
    if (!(g.dive > 0)) this.dives = [];
    this.rolls = this.rolls.filter((r) => r.d + r.length > dist - 100 && !(r.cancel && r.morph <= 0));
    const scale = p.rollTime / 2.2;
    // (the puzzle field: a roll slower as g.roll is less, a turn over rollTime / g.roll seconds of riding)
    const slow = p.flat ? 1 / Math.max(0.05, g.roll) : 1;
    const full = Math.max(ROLL_MIN, Math.min(520 * scale, p.speed * p.rollTime) * slow);
    for (const r of this.rolls) {
      const ahead = r.d - dist;
      const blocked =
        p.ramps.some((d) => d > r.d - 300 && d < r.d + r.full + 150) || (!!p.fork && p.fork.joinD > r.d - 150 && p.fork.d < r.d + r.full + 400);
      if (blocked && ahead > 250 && !p.flat) r.cancel = true;
      r.morph = r.cancel ? Math.max(0, r.morph - p.dt / 0.5) : Math.min(1, r.morph + p.dt / 0.5);
      r.length = r.full;
    }
    if (!cur.wipe) {
      const last = this.rolls[this.rolls.length - 1];
      const d0 = dist + ROLL_AHEAD;
      const clear =
        (!last || d0 > last.d + last.full + 700) &&
        d0 - 300 >= cur.from && d0 + full + 300 <= cur.to &&
        (p.flat || !p.ramps.some((d) => d > d0 - 300 && d < d0 + full + 150)) &&
        // (clear of the stretch where the twist holds still round a fork, which begins 350 m before it)
        !(p.fork && p.fork.joinD > d0 - 150 && p.fork.d < d0 + full + 400);
      if (clear && g.roll > 0) this.rolls.push({ d: d0, full, length: full, dir: Math.sin(d0 * 0.013) > 0 ? 1 : -1, morph: 0 });
    }
    // dives: now and then the strip curves downwards and plunges, 50 to 90 m over 350 to 550 m, and goes on lower down.
    // Placed 400 m ahead (eased in over 0.8 s), well inside hyperspace, clear of forks and ramps, at least 1,100 m apart.
    this.dives = this.dives.filter((v) => v.d + v.length > dist + TWIST_FROM - 50);
    for (const v of this.dives) v.morph = Math.min(1, v.morph + p.dt / 0.8);
    if (!cur.wipe) {
      const last = this.dives[this.dives.length - 1];
      const d0 = dist + 400;
      const h = Math.abs(Math.sin(d0 * 0.0071));
      const length = 350 + 200 * h;
      const clear =
        (!last || d0 > last.d + last.length + 1100) &&
        d0 - 300 >= cur.from && d0 + length + 300 <= cur.to &&
        // (the puzzle field: anywhere, its jumps every few seconds leaving no room otherwise; gentle there)
        (p.flat || !p.ramps.some((d) => d > d0 - 300 && d < d0 + length + 150)) &&
        !(p.fork && p.fork.joinD > d0 - 150 && p.fork.d < d0 + length + 200);
      // (the puzzle field: rises as well as dives, about half each, the road curving up ahead like a hillside, so more of
      // it shows; Ed, 2026-12-09: "I'd like to see ... rises, and dives where the camera tilts")
      const rise = p.flat && Math.sin(d0 * 0.0137 + 0.6) > 0;
      if (clear && g.dive > 0) this.dives.push({ d: d0, length, depth: (50 + 40 * h) * g.dive * (rise ? -1 : 1), morph: 0 });
    }
    // Forks (Ed, 2026-12-07: "when the ribbon splits, the two sides sometimes collide, or at least don't separate
    // cleanly"): from 250 m before a fork to 450 m past it the twist holds still and the bow eases away, so both branches
    // are turned as one rigid piece while they part. The held stretch is remembered (and its length carried on once it
    // is behind), so the twist beyond it never jumps; one seen late eases in.
    if (p.fork && !this.holds.some((z) => z.fork === p.fork!.d)) this.holds.push({ fork: p.fork.d, a: p.fork.d - 250, b: p.fork.d + 450, morph: 0 });
    for (const z of this.holds) z.morph = Math.min(1, z.morph + p.dt / 1.0);
    const RAMP = 100;
    const F = (u: number) => { const k = Math.max(0, Math.min(1, u)); return k * k * k - (k * k * k * k) / 2; };
    const heldBy = (z: { a: number; b: number }, d: number) =>
      RAMP * F((d - z.a + RAMP) / RAMP) + Math.max(0, Math.min(d, z.b) - z.a) + (d > z.b ? Math.min(d - z.b, RAMP) - RAMP * F((d - z.b) / RAMP) : 0);
    const holdFull = (z: { a: number; b: number }) => RAMP + (z.b - z.a);
    this.holds = this.holds.filter((z) => {
      if (z.b + RAMP >= dist + TWIST_FROM - 10) return true;
      this.heldBehind += z.morph * holdFull(z);
      return false;
    });
    const held = (d: number) => this.heldBehind + this.holds.reduce((sum, z) => sum + z.morph * heldBy(z, d), 0);
    const holding = (d: number) => Math.min(1, this.holds.reduce((w, z) => w + z.morph * smooth(z.a - RAMP, z.a, d) * (1 - smooth(z.b, z.b + RAMP, d)), 0));

    let any = false;
    // On and on round: a sixth of a turn every kilometre or so, wandering faster and slower, and the rolls on top.
    // (look.stripTwist scales how fast it turns along the road: 1 as first built, 0.5 half as fast)
    const turned = (s0: number) => {
      const u = s0 * p.twistRate;
      return u * 0.0021 + 1.1 * Math.sin(u / 640) + 0.35 * Math.sin(u / 190 + 2);
    };
    const twistS = (d: number) => d - cur.from - held(d);
    // Out of hyperspace it eases to the whole turn nearest where it is as it starts to leave, so it never unwinds.
    const level = cur.to === Infinity ? 0 : Math.PI * 2 * Math.round((turned(twistS(cur.to - 450)) * g.twist) / (Math.PI * 2));
    const envAt = (d: number) => {
      const envIn = smooth(cur.from + 150, cur.from + 450, d);
      const envOut = cur.to === Infinity ? 1 : 1 - smooth(cur.to - 450, cur.to - 150, d);
      return { envIn, envOut, env: wipe * envIn * envOut };
    };
    const angleAt = (d: number) => {
      const { envIn, envOut } = envAt(d);
      let roll = 0;
      for (const r of this.rolls) roll += r.dir * r.morph * Math.PI * 2 * smooth(r.d, r.d + r.length, d);
      const inside = envIn * (turned(twistS(d)) * g.twist + roll);
      return wipe * (inside + (level - inside) * (1 - envOut));
    };
    // A dive drops away beneath the bikes whichever way up the strip is: down in the strip's own frame where it falls,
    // added up along the dive, so once it is behind it is the same drop everywhere (the camera-relative table cancels
    // it, and forgetting it changes nothing). (It used to be turned by the strip's angle at every point ahead, so after
    // a dive the road ahead swung round in loops through a roll, and jumped when the dive was forgotten.)
    const SUB = 16;
    const diveAt = (d: number): [number, number] => {
      let fx = 0;
      let fy = 0;
      for (const v of this.dives) {
        const end = v.d + v.length;
        for (let k = 0; k < SUB; k++) {
          const x0 = v.d + (v.length * k) / SUB;
          if (x0 >= d) break;
          const x1 = Math.min(v.d + (v.length * (k + 1)) / SUB, d);
          const drop = v.depth * v.morph * (smooth(v.d, end, x1) - smooth(v.d, end, x0));
          const mid = (x0 + x1) / 2;
          const e = envAt(mid).env * updown;
          const A = angleAt(mid);
          fx += drop * e * Math.sin(A);
          fy -= drop * e * Math.cos(A);
        }
      }
      return [fx, fy];
    };
    for (let i = 0; i < TWIST_SAMPLES; i++) {
      const d = dist + TWIST_FROM + TWIST_STEP * i;
      const { env } = envAt(d);
      const s0 = d - cur.from;
      this.bowTable[i] = env * bowAlong(s0) * (1 - holding(d)) * g.bow;
      const angle = angleAt(d);
      // Long turns through space, side to side and up and down, and a gentle ripple on them; and the dives.
      const [fx, fy] = diveAt(d);
      // (and, with arches, the swing that parts a split's two halves equally: bendAt)
      // (on one floor, with arches, the side-to-side turns come twice as often: at their old length, a swing over three
      // kilometres, the camera following, they could not be seen at all; Ed, 2026-12-12, "Sweeps don't seem to do anything")
      const sw = s0 * (p.floor ? SWEEP_TIGHT : 1);
      const rx = env * g.sweep * (24 * Math.sin(sw / 520 + 1) + 7 * Math.sin(sw / 170) + 0.7 * Math.sin(sw / 95 + 1.3)) + fx + wipe * (p.bendAt?.(d) ?? 0);
      const ry = env * updown * g.sweep * (14 * Math.sin(s0 / 430) + 4 * Math.sin(s0 / 120 + 0.5) + 1.2 * Math.sin(s0 / 48)) + fy;
      any ||= Math.abs(this.bowTable[i]) > 1e-6 || Math.abs(angle) > 1e-4 || Math.abs(rx) > 1e-3 || Math.abs(ry) > 1e-3;
      this.shapeTable[i].set(angle, p.lift(d), rx, ry);
    }
    // The centre line across: the road's middle at each entry, smoothed (a fork or a merge moves it over a few entries).
    const raw = Array.from({ length: TWIST_SAMPLES }, (_, i) => {
      // (on one floor, the floor's middle: a split or a merge of your road does not move its shape)
      if (p.floor && p.field && p.floorToX) return p.floorToX((p.field[0] + p.field[1]) / 2);
      const e = edgesAt(p.road, dist + TWIST_FROM + TWIST_STEP * i);
      return p.laneToX((e.left + e.right) / 2);
    });
    for (let i = 0; i < TWIST_SAMPLES; i++) {
      let sum = 0;
      let n = 0;
      for (let j = Math.max(0, i - 2); j <= Math.min(TWIST_SAMPLES - 1, i + 2); j++, n++) sum += raw[j];
      this.axisTable[i] = sum / n;
    }
    this.twisting = any;
  }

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
  /** where the strip's centre line is across at each entry: the road's own middle there, smoothed over about 50 m either way */
  readonly axisTable = new Array<number>(TWIST_SAMPLES).fill(0);
  /** the far scenery (the vortex), turned against the camera's roll in the twist */
  readonly far = new THREE.Group();
  readonly aimQ = new THREE.Quaternion();
  readonly forward = new THREE.Vector3(0, 0, -1);

  placeVortex(dist: number, score: number, dt: number): void { return vortexParts.placeVortex(this, dist, score, dt); }

  pinVortex(camera: THREE.Camera, roll: number, width: number, height: number, aim: THREE.Vector3 | null = null): void { return vortexParts.pinVortex(this, camera, roll, width, height, aim); }
}

