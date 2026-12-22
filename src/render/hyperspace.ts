/**
 * Hyperspace (Ed's name for the phase past ten billion; a billion until 2026-12-10, then a trillion for a few hours, question 568), drawn (Ed, 2026-12-07, questions 449 to 456; rules in src/sim/hyperspace.ts, `inHyperspace`). Where the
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
import { MAX_SING, SKIRT_BEHIND, SKIRT_EDGE, SKIRT_GLSL, SKIRT_HEIGHT, SKIRT_REACH, SKIRT_STRETCH, SKIRT_WIDTH } from './skirtShape';
export { MAX_SING, SKIRT_BEHIND, SKIRT_EDGE, SKIRT_GLSL, SKIRT_HEIGHT, SKIRT_REACH, SKIRT_STRETCH, SKIRT_WIDTH };
import { T0, METRES_PER_T, THIN_IN, THIN_OUT, COLS, ROWS, DT, AHEAD_MIN, AHEAD_MAX, ALONG, MAX_MARKS, TUNNEL_FAR, TUNNEL_NEAR, EDGE_STUD_LEN, MAX_GATES, GATE_BURSTS, POLE_SCALE, PoleRise, rideOver, skirtUnion, skirtBox, skirtHeight } from './hyperspaceParts';
import { RIBBON_VERT, RIBBON_OUTER_FRAG, RIBBON_FRAG, POLE_VERT, POLE_FRAG, GATE_VERT, GATE_FRAG, PTS_VERT, PTS_FRAG, CURTAIN_VERT, CURTAIN_FRAG } from './hyperspaceShaders';
import { Ribbon, RibbonShape, lerpTable } from './hyperspaceRibbon';
import { VORTEX_P_MAX, primesTo } from './hyperspaceVortex';
import * as fieldParts from './hyperspaceField';
import * as vortexParts from './hyperspaceVortex';
import * as updateParts from './hyperspaceUpdate';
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
  poleHits = new Map<number, number>();
  readonly poleTop: THREE.InstancedBufferAttribute;
  readonly poleHit: THREE.InstancedBufferAttribute;
  /** the pole tops' colours this frame: the hazard colour, then the palette's scale (POLE_SCALE), far last */
  readonly topCols = Array.from({ length: POLE_SCALE.length + 1 }, () => new THREE.Color());
  readonly topOut = new THREE.Color();
  rowBase = 0;
  rowFrom = 0;
  rowTo = 0;
  texStart = NaN;
  readonly reRow = new Float64Array(COLS);
  readonly imRow = new Float64Array(COLS);
  readonly mat: THREE.ShaderMaterial;
  /** the skirts in the ribbon this frame: the drawn poles' and those just passed */
  skirtsN = 0;
  /** the puzzle field's near pole colour (the same red as a jump's chevrons in a lane the bikes are not in) */
  /** the puzzle field's hottest surface colour (uHeat) */
  readonly hotPink = new THREE.Color(PUZZLE_HOT);
  readonly coolCol = new THREE.Color();
  readonly coolTmp = new THREE.Color();
  readonly coolBlue = new THREE.Color();
  readonly nearHsl = { h: 0, s: 0, l: 0 };

  paletteNear(hue: number, lum: number, out: THREE.Color): THREE.Color { return fieldParts.paletteNear(this, hue, lum, out); }
  /** poles the bikes have passed (the rules forget them 14 m behind), for their skirts to ease away */
  skirtsBehind: { x: number; d: number; fade: number }[] = [];
  readonly aheads = new Float32Array(ALONG);
  readonly main: Ribbon;
  readonly branches: Ribbon[];
  /** the roads merging into yours (Ed, 2026-12-11) */
  readonly joins: Ribbon[];
  /** by a fork's d: the side its branch not taken left by, and where that branch is out of sight */
  readonly branchGone = new Map<number, { side: number; d: number }>();
  /**
   * The side ribbons as drawn this frame (the branches and the roads merging in), sample by sample: their edges, height,
   * lanes, alpha and edge lane at each of `aheads` metres ahead of `dist`, or null where there is none. For the lane dots.
   */
  sides: { dist: number; aheads: Float32Array; vals: ([number, number, number, number, number, number] | null)[] }[] = [];
  setRibbon(b: Ribbon, dist: number, edges: boolean, at: (d: number) => [number, number, number, number, number, number] | null, hide = false): void { return fieldParts.setRibbon(this, b, dist, edges, at, hide); }
  readonly poles: THREE.InstancedMesh;
  readonly poleMat: THREE.ShaderMaterial;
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
  readonly poleFade: THREE.InstancedBufferAttribute;
  /** how far each pole has grown from flat (1 whole; poleRise) */
  readonly poleGrow: THREE.InstancedBufferAttribute;
  /** each pole's growth, planned when it is first drawn (planRise) */
  poleRises = new Map<number, PoleRise>();
  /** each pole's foot colour: the ribbon's heat colour where it stands */
  readonly poleFoot: THREE.InstancedBufferAttribute;
  readonly footCol = new THREE.Color();
  readonly footMix = new THREE.Color();
  /** when each pole on the road (by its id) was first drawn, for its fade-in */
  poleSeen = new Map<number, number>();
  /** where each pole was last drawn, and poles taken away while ahead, fading out where they stood */
  poleLast = new Map<number, { x: number; y: number; d: number; fade: number }>();
  poleGhosts: { x: number; y: number; d: number; fade: number; at: number }[] = [];
  readonly zAxis = new THREE.Vector3(0, 0, 1);
  speed = 0;
  /** barrel rolls placed along the road: where each starts, how long it is, and how far it has eased in (0 to 1) */
  rolls: { d: number; full: number; length: number; dir: 1 | -1; morph: number; cancel?: boolean }[] = [];
  /** the stretches round forks where the twist holds still, and how much twist distance is held behind them */
  holds: { fork: number; a: number; b: number; morph: number }[] = [];
  heldBehind = 0;
  /** dives placed along the road (Ed, 2026-12-07: "sometimes curve downwards"): where each starts, how long, how deep, eased in */
  dives: { d: number; length: number; depth: number; morph: number }[] = [];
  /** whether the twist table is in use this frame */
  twisting = false;
  zeros: number[] = [];
  grams: number[] = [];
  markedTo = -Infinity;
  time = 0;
  wipeAt = -1;
  wipeKey = '';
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
  distNow = 0;

  leadOn(p: HyperspaceScene, cur: Stretch | null): void { return vortexParts.leadOn(this, p, cur); }

  drawVortex(p: HyperspaceScene): void { return vortexParts.drawVortex(this, p); }

  update(p: HyperspaceScene): void { return updateParts.update(this, p); }

  placeGates(p: HyperspaceScene, only: Stretch[], wipe: number, tNow: number): void { return fieldParts.placeGates(this, p, only, wipe, tNow); }

  wipeLeft(): number { return fieldParts.wipeLeft(this); }

  fillRows(cur: Stretch, dist: number): void { return fieldParts.fillRows(this, cur, dist); }

  heatAt(p: HyperspaceScene, x: number, d: number, out: THREE.Color): THREE.Color { return fieldParts.heatAt(this, p, x, d, out); }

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
  /** where the strip's centre line is across at each entry: the road's own middle there, smoothed over about 50 m either way */
  readonly axisTable = new Array<number>(TWIST_SAMPLES).fill(0);
  /** the far scenery (the vortex), turned against the camera's roll in the twist */
  readonly far = new THREE.Group();
  readonly aimQ = new THREE.Quaternion();
  readonly forward = new THREE.Vector3(0, 0, -1);

  placeVortex(dist: number, score: number, dt: number): void { return vortexParts.placeVortex(this, dist, score, dt); }

  pinVortex(camera: THREE.Camera, roll: number, width: number, height: number, aim: THREE.Vector3 | null = null): void { return vortexParts.pinVortex(this, camera, roll, width, height, aim); }
}

