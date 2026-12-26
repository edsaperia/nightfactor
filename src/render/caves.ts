/**
 * The caves drawn (Ed, 2026-12-22): the rock of caveRock.ts, dark, hiding whatever is behind it, in layers ("layers!"): each
 * one flat tone, deep and cool low down, warming towards the openings, in the live palette's colours (caveColours.ts), with a
 * bright edge round every opening. The layers are the rock's own beds (caveRock.ts `strata`), which its walls cut into curves;
 * the first version's lines, and bands that follow each hollow, are kept to compare (CAVE_LOOK.fill).
 *
 * Tiles (caveMesh.ts) are built in a worker ahead of sight, uploaded once, never changed, and dropped behind the camera. All of
 * them lie in one mesh, a draw call; past them a second closes the view with dark ground and dark rock. One program for both.
 */
import * as THREE from 'three';
import CaveWorker from './caves.worker?worker&inline';
import { caveUndo, caveWork, type CaveJob, type CaveOpen } from './caves.worker';
import { TILE, type CaveTile } from './caveMesh';
import { rockIn } from './caveColours';
import { levelLight } from './levelLight';
import { keepUntwisted } from './bend';
import { liveColorVersion, PaletteColours, quietly } from './colors';
import { GROUND_GLSL } from './levelGround';
import type { CaveRoad, CaveSettings } from './caveRock';
import { TileStore, type Wanted } from './tileStore';

/** Rock is built this far ahead, and dark from CAVE_FAR, so none is seen to come. Roads must be laid CAVE_REACH and a tile further than CAVE_BUILT. */
export const CAVE_BUILT = 1040;
export const CAVE_FAR = 900;
const BEHIND = 170;
/** room for this many points and corners at once, to begin with: as many as a phone's picture has been seen to want, and grown by half if ever more are (a wide screen's) */
const POINTS = 135_000;
const CORNERS = 720_000;

/** how the rock is filled: with lines on black (the first version), in bands round each hollow, or in the rock's own layers */
export const CAVE_FILLS = ['lines', 'bands', 'strata'] as const;
export type CaveFill = (typeof CAVE_FILLS)[number];
/** how it looks: `lines` how many lines or bands from floor to roof; `layer` metres a layer of rock is thick; how bright the wall lines, the rims, the arches' crests and the rock are; `lip`: metres either side of an opening's edge over which land and rock go over into each other (Ed, 2026-12-23: "round/smooth/blend them very slightly") */
export const CAVE_LOOK = { fill: 'strata' as CaveFill, lines: 8, layer: 9, line: 0.5, rim: 0, crest: 0.6, rock: 1, lip: 4 };

const VERT = /* glsl */ `
#define TWIST_SURFACE
attribute vec4 aFace;
attribute vec4 aLine;
attribute vec3 aBed;
varying vec4 vLine;
varying vec4 vFace;
varying vec3 vBed;
varying float vDown, vFar;
varying vec3 vAt, vSpot;
void main() {
  vLine = aLine;
  vFace = aFace;
  vBed = aBed;
  vDown = -position.y;
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  vFar = length(mvPosition.xyz);
  vAt = (modelMatrix * vec4(position, 1.0)).xyz;
  gl_Position = projectionMatrix * mvPosition;
  vSpot = gl_Position.xyw;
}
`;
const FRAG = /* glsl */ `
uniform float uFill, uLines, uLayer, uLine, uRim, uCrest, uRock, uPx, uDepth, uLip, uAbove;
uniform vec3 uCool, uMid, uWarm, uEdge;
varying vec4 vLine;
varying vec4 vFace;
varying vec3 vBed;
varying float vDown, vFar;
varying vec3 vAt, vSpot;
uniform float uLand, uLit;
${GROUND_GLSL}
// how much of a line half as wide as w pixels there is, d pixels from its middle
float ink(float d, float w) { return 1.0 - smoothstep(max(0.0, w - 0.7), w + 0.7, d); }
float hash(float n) { return fract(sin(n * 12.9898) * 43758.5453); }
// a band's own tone, a little off its neighbours'
float own(float i) { return hash(i) - 0.5; }
// a step function of x, value by band, its edges a pixel wide, going over to what it averages (0) where bands are finer than that
float bands(float x, float w) {
  float i = floor(x), k = smoothstep(0.0, 1.0, clamp((x - i) / max(1.2 * w, 1e-4), 0.0, 1.0));
  return mix(own(i - 1.0), own(i), k) * (1.0 - smoothstep(0.45, 1.1, w));
}
// the band's middle, stepping as it does; x itself where bands are too fine to see
float level(float x, float w) {
  float i = floor(x), k = smoothstep(0.0, 1.0, clamp((x - i) / max(1.2 * w, 1e-4), 0.0, 1.0));
  return mix(i - 0.5 + k, x, smoothstep(0.45, 1.1, w));
}
void main() {
  if (gone(-vAt.z)) discard;
  bool ground = vLine.x < -0.5;
  float fog = pow(max(0.0, 1.0 - vFar / ${CAVE_FAR.toFixed(1)}), 1.3);
  vec3 n = normalize(vFace.xyz);
  // (every one held to its range: a sample just outside a triangle seen edge on is given values far past it, and one such
  // pixel, 170,000 times white, bloomed into a sun over the whole frame)
  float open = clamp(vFace.w, 0.0, 1.0);
  float round_ = clamp(vLine.x, 0.0, 1.0);
  // (dark for being far off to a side of its own road, so that from inside a hall has no walls; but not the top of one open to the sky, seen
  // from up there: it stood beside a climbing road as a black hole in the land)
  float side = 1.0 - clamp(vBed.y, 0.0, 1.0) * (1.0 - uAbove * open * smoothstep(0.3, 0.7, vBed.z));
  float near = uPx / max(vFar, 1.0);
  vec3 dark = uCool * 0.05 + vec3(0.0006, 0.0006, 0.0012);
  vec3 col;
  if (uFill < 0.5) {
    // black, a little of the sky's violet high on the walls of an open cave
    float up = sin(round_ * 1.5708);
    float v = ground ? 0.16 : (0.06 + mix(0.1, 0.85, open) * up * up) * (0.72 + 0.28 * n.x);
    col = (vec3(0.0021, 0.0018, 0.0050) + vec3(0.0140, 0.0095, 0.0560) * v * 1.25 * fog * side) * uRock * 1.3;
  } else {
    // Layers (Ed: "layers!"): each one flat tone, deep and cool low down, warming towards the light
    float h, tone;
    if (uFill < 1.5) {
      float x = round_ * uLines, w = fwidth(x);
      h = level(x, w) / uLines;
      tone = bands(x, w) * 0.10;
    } else {
      float x = vBed.x / uLayer, w = fwidth(x);
      // (how high the layer's middle is here, in the rock and in its own cave: a cavern is warmer at its roof than its floor)
      float off = (level(x, w) * uLayer - vBed.x);
      h = clamp(mix(1.0 - vDown / uDepth, clamp(vBed.z, 0.0, 1.0), 0.45) + off / uDepth, 0.0, 1.0);
      tone = bands(x, w) * 0.34;
      // the thin sheets in each, only near enough to be seen
      float y = vBed.x / (uLayer * 0.21);
      tone += bands(y + 40.0, fwidth(y)) * 0.13;
    }
    float warm = clamp(smoothstep(0.12, 0.95, h * (0.42 + 0.72 * open)) + tone * (0.35 + 0.65 * open), 0.0, 1.0);
    col = warm < 0.5 ? mix(uCool, uMid, warm * 2.0) : mix(uMid, uWarm, warm * 2.0 - 1.0);
    // (the light comes down from the openings: what turns up to it is lit, what leans over is not)
    float lit = 0.62 + 0.38 * n.y + 0.22 * n.x;
    lit = mix(0.8, lit, 0.4 + 0.6 * open);
    col *= max(0.12, lit) * (0.45 + 0.75 * h) * (0.42 + 0.68 * open) * (1.0 + tone * 1.3) * uRock;
    // (the land: near black, a little of the palette, its slopes just told apart)
    float tilt = clamp(n.x * 2.0 + n.z * 1.2, -0.3, 0.8);
    if (ground) col = uCool * (0.24 + 0.5 * tilt);
    if (!ground && (uNightUp > 0.0 || uAirK > 0.0)) {
      // the night's light in at the openings (levelLight.ts): on what faces a moon, in a few flat steps, or on all that is open where it fills the sky
      float faces = floor(max(0.0, dot(n, uNightDir)) * 4.0 + 0.5) / 4.0;
      col += (uNight * 0.24 + col * 1.2 * uNightUp) * uNightK.x * open * open * mix(faces * 18.0, 5.0 * (0.4 + 0.6 * h), uNightK.z);
      // and the air between, where a cave is open to the sky; a closed one still goes to black
      float air = uAirK * smoothstep(0.25, 0.8, open);
      col = mix(col, uAir, air * 0.8 * (1.0 - exp(-max(0.0, vFar - 180.0) / 520.0)));
      fog = mix(fog, 1.0, air * 0.85);
    }
    col = mix(dark, col, fog * side * uLit * smoothstep(-0.02, 0.10, vBed.z + (ground ? 1.0 : 0.0)));
    // (in the game the same land as runs on to the horizon: levelGround.ts)
    if (ground && uLand > 0.5) col = landColour(vAt.x, -vAt.z, vFar) * (1.0 + 1.6 * tilt * (1.0 - smoothstep(350.0, 850.0, vFar)));
    // the lip: the last of the rock goes over into the land's own colour, and the land by it takes a little of the rock's, so that it
    // turns over and is not cut (vLine.y: metres from the edge, on both)
    if (uLip > 0.0) {
      float by = max(0.0, vLine.y) / uLip;
      if (!ground) { if (by < 1.0) col = mix(uLand > 0.5 ? landColour(vAt.x, -vAt.z, vFar) : uCool * 0.24, col, 0.25 + 0.75 * smoothstep(0.0, 1.0, by)); }
      else col += mix(uMid, uWarm, 0.5) * 0.16 * fog * uLit * (1.0 - smoothstep(0.0, 1.0, by)) * (1.0 - smoothstep(0.0, 1.0, by));
    }
  }
  if (!ground && uFill < 0.5) {
    // (widths in the screen's pixels: a line is never lost far off, and grows as it nears)
    float t = vLine.x * uLines;
    float ft = max(fwidth(t), 1e-6);
    // (one at each whole number but the last, straight overhead, where the two sides meet)
    float d = t > uLines - 0.5 ? 1e3 : abs(fract(t + 0.5) - 0.5) / ft;
    // (none where they would run together, far off or edge on, nor where the rock hardly turns and one would spread)
    float k = ink(d, min(1.5, 0.45 + 0.05 * near)) * (1.0 - smoothstep(0.25, 0.6, ft)) * smoothstep(0.012, 0.05, vLine.x);
    col += vec3(0.254, 0.188, 1.0) * k * uLine * fog * side;
    // an arch's crest (among layers it is the layers that show it)
    float fc = max(fwidth(vLine.z), 1e-6);
    float c = ink(abs(vLine.z) / fc, min(2.4, 0.7 + 0.08 * near)) * clamp(vLine.w, 0.0, 1.0) * step(abs(vLine.z), 12.0) * (1.0 - smoothstep(6.0, 14.0, fc));
    col += vec3(0.305, 0.223, 1.0) * c * uCrest * fog;
  }
  // the edge of every opening, on the wall below it and on the ground round it
  float e = vLine.y;
  // (on the ground, seen all but edge on, a pixel is many metres deep: let it be, so that a near rim is an unbroken line)
  float fe = fwidth(e), most = ground ? 9.0 : 4.0;
  float r = ink(abs(e) / max(fe, 1e-6), min(3.0, 1.1 + 0.14 * near)) * (1.0 - smoothstep(0.5 * most, 1.6 * most, e)) * (1.0 - smoothstep(0.3 * most, most, fe));
  // (towards the picture's edge the game's speed blur draws so thin and bright a line several times over: there it is faint)
  if (uLand > 0.5) r *= 1.0 - 0.9 * smoothstep(0.35, 0.85, length(vSpot.xy / max(vSpot.z, 0.1)));
  col = mix(col, uEdge * uRim, r * sqrt(fog) * uLit * min(1.0, uRim * 4.0));
  // (nor is any of it ever brighter than white: rock does not bloom)
  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
  if (any(isnan(gl_FragColor)) || any(isinf(gl_FragColor))) gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);
  #include <colorspace_fragment>
}
`;

/** Light and thin mist rising from the land's openings, so that they are seen from a road far off (Ed, 2026-12-22: "you should sometimes see some holes / ravines") */
export const CAVE_MIST = { most: 220, bright: 0.1, high: 18 };
const MIST_VERT = /* glsl */ `
#define TWIST_SURFACE
attribute vec4 aSpot;
uniform float uHigh, uFrom, uTo, uFade;
varying vec2 vQ;
varying float vK;
void main() {
  vQ = position.xy;
  float wide = aSpot.z * 1.5 + 8.0, high = uHigh + aSpot.z * 0.22;
  vec4 at = modelMatrix * vec4(aSpot.x, -3.0, aSpot.y, 1.0);
  vec4 mvPosition = viewMatrix * at;
  float far = length(mvPosition.xyz);
  // (standing up and facing the camera; none close by, where the hollow itself is seen)
  mvPosition.x += position.x * wide;
  mvPosition.xyz += (viewMatrix * vec4(0.0, position.y * high, 0.0, 0.0)).xyz;
  vK = smoothstep(45.0, 190.0, far) * (1.0 - smoothstep(620.0, 890.0, far)) * aSpot.w
    * uFade * smoothstep(uFrom, uFrom + 220.0, -at.z) * (1.0 - smoothstep(uTo, uTo + 260.0, -at.z));
  gl_Position = projectionMatrix * mvPosition;
}
`;
const MIST_FRAG = /* glsl */ `
uniform vec3 uWarm, uMid;
uniform float uBright;
varying vec2 vQ;
varying float vK;
void main() {
  float a = clamp(1.0 - abs(vQ.x), 0.0, 1.0), up = clamp(1.0 - vQ.y, 0.0, 1.0);
  // (soft at its foot too, so that it stands on no line)
  float k = a * a * (3.0 - 2.0 * a) * up * up * up * smoothstep(0.0, 0.22, vQ.y) * clamp(vK, 0.0, 1.0) * uBright;
  gl_FragColor = vec4(mix(uMid * 2.0, uWarm, 0.45) * 6.0 * k, 1.0);
}
`;

/** the camera's height, metres (0 the land), over which it comes to see open rock by the light up there, on its way out of the ground */
const ABOVE = [-80, -20] as const;

export class Caves {
  readonly group = new THREE.Group();
  readonly material: THREE.ShaderMaterial;
  private readonly rock: THREE.Mesh;
  private readonly beyond: THREE.Mesh;
  private readonly store: TileStore<CaveJob, CaveTile>;
  /** seconds the rock has been whole since `start`: its light comes up over the first of them */
  private up = 0;
  private readonly mist: THREE.Mesh;
  private readonly spots = new THREE.InstancedBufferAttribute(new Float32Array(CAVE_MIST.most * 4), 4);
  /** each road's openings */
  private readonly open = new Map<number, number[]>();
  private colours = -1;
  /** @param land the game's ground (levelGround.ts), whose colours, fade and place this shares; without it a page's own */
  constructor(land?: THREE.ShaderMaterial) {
    const own = { uFrom: { value: -1e6 }, uTo: { value: 1e7 }, uFade: { value: 1 }, uHead: { value: 0 }, uOver: { value: new THREE.Vector2() }, uColour: { value: new THREE.Color() } };
    const u = land?.uniforms as typeof own | undefined, shared = u ? { uFrom: u.uFrom, uTo: u.uTo, uFade: u.uFade, uHead: u.uHead, uOver: u.uOver, uColour: u.uColour } : own;
    this.game = !!land;
    this.material = quietly(() => new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG,
      uniforms: {
        uFill: { value: 2 }, uLines: { value: 0 }, uLayer: { value: 9 }, uLine: { value: 0 }, uRim: { value: 0 }, uCrest: { value: 0 }, uRock: { value: 0 }, uPx: { value: 900 }, uDepth: { value: 140 }, uLip: { value: 0 }, uAbove: { value: 0 },
        uCool: { value: new THREE.Color() }, uMid: { value: new THREE.Color() }, uWarm: { value: new THREE.Color() }, uEdge: { value: new THREE.Color() },
        uLand: { value: land ? 1 : 0 }, uLit: { value: 1 }, ...levelLight, ...shared,
      },
    }));
    keepUntwisted(this.material);
    this.store = quietly(() => new TileStore<CaveJob, CaveTile>({
      tile: TILE, points: POINTS, corners: CORNERS, hand: 8,
      parts: [
        { of: 'position', make: Float32Array, size: 3, as: [['position', 3, 0]] },
        { of: 'normal', make: Int8Array, size: 4, normalised: true, as: [['aFace', 4, 0]] },
        { of: 'line', make: Float32Array, size: 4, as: [['aLine', 4, 0]] },
        { of: 'bed', make: Float32Array, size: 3, as: [['aBed', 3, 0]] },
      ],
      // (two, where the machine has the cores: at the ceiling's speed a row of tiles comes every third of a second)
      workers: () => Array.from({ length: (navigator.hardwareConcurrency ?? 4) > 2 ? 2 : 1 }, () => new CaveWorker()),
      work: caveWork,
      undo: caveUndo,
      heard: (b) => { const o = b as CaveOpen; if (o.turn === this.store.turn) { this.open.set(o.road, o.open); this.lift(); } },
      moved: (ox, oz) => { for (const m of [this.rock, this.mist]) m.position.set(ox, 0, oz); this.lift(); },
    }));
    this.rock = new THREE.Mesh(this.store.geometry, this.material);
    this.rock.name = 'caves';
    this.beyond = new THREE.Mesh(beyondGeometry(this.game), this.material);
    this.beyond.name = 'caves beyond';
    for (const m of [this.rock, this.beyond]) { m.frustumCulled = false; this.group.add(m); }
    const card = new THREE.InstancedBufferGeometry();
    card.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3));
    card.setIndex([0, 1, 2, 0, 2, 3]);
    card.setAttribute('aSpot', this.spots);
    card.instanceCount = 0;
    const mist = quietly(() => new THREE.ShaderMaterial({
      vertexShader: MIST_VERT, fragmentShader: MIST_FRAG, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uWarm: this.material.uniforms.uWarm, uMid: this.material.uniforms.uMid, uBright: { value: 0 }, uHigh: { value: 0 }, uFrom: shared.uFrom, uTo: shared.uTo, uFade: shared.uFade },
    }));
    keepUntwisted(mist);
    this.mist = new THREE.Mesh(card, mist);
    this.mist.name = 'caves mist';
    this.mist.frustumCulled = false;
    this.mist.renderOrder = 1.1;
    this.group.add(this.mist);
    // (the nearer rock first: it hides the rest)
    this.rock.renderOrder = -2;
    this.beyond.renderOrder = -1;
  }

  /** Begin again: other settings, or another ride. */
  start(settings: CaveSettings, seed: number): void {
    this.material.uniforms.uDepth.value = settings.depth;
    this.store.tell({ do: 'start', settings, seed });
    this.store.start();
    this.up = 0;
    this.open.clear();
    this.lift();
  }
  /** A road, before it is within CAVE_BUILT, CAVE_REACH and a tile of the camera; and one wholly behind it. */
  lay(road: CaveRoad): void { this.store.tell({ do: 'lay', turn: this.store.turn, road }); }
  forget(id: number): void { this.store.tell({ do: 'forget', id }); if (this.open.delete(id)) this.lift(); }

  /** The mist over every opening known: written only as a road is laid or forgotten. */
  private lift(): void {
    const a = this.spots.array as Float32Array;
    const { ox, oz } = this.store;
    let n = 0;
    for (const o of this.open.values()) for (let i = 0; i < o.length && n < CAVE_MIST.most; i += 3, n++) a.set([o[i] - ox, o[i + 1] - oz, o[i + 2], Math.min(1, 26 / o[i + 2])], n * 4);
    (this.mist.geometry as THREE.InstancedBufferGeometry).instanceCount = n;
    this.spots.needsUpdate = true;
  }

  private readonly game: boolean;
  /** Whether it has all been in since `start`: from then on it is only ever built out of sight, and can be shown. */
  get shown(): boolean { return this.up > 0; }
  /** the curtain that closes the view past the rock, for the game to stand round its camera (its place is not the rock's) */
  get curtain(): THREE.Mesh { return this.beyond; }
  /** the tiles up now, by their middles (jumpWatch.ts) */
  drawn(): Iterable<[number, number, number]> { return this.store.drawn(); }
  /** the openings known (jumpWatch.ts): x, z and half the width, in threes, by road */
  get openings(): ReadonlyMap<number, readonly number[]> { return this.open; }

  /** how many tiles the worker still owes */
  get owed(): number { return this.store.owed; }
  /** Whether all the rock wanted here is in. */
  get whole(): boolean { return this.store.whole; }
  get stats(): TileStore<CaveJob, CaveTile>['stats'] { return this.store.stats; }

  /** how far across the world slides past the camera's own frame a metre along (the game carries it so: viewCamera.ts) */
  private shear = 0;
  /** metres across the picture is a metre from the camera, each way */
  private side = 1e3;
  /** Each frame: the camera's place (y 0 the land), the way it looks along the ground (a unit), and the height of the picture in pixels over twice the tangent of half its angle. */
  update(x: number, y: number, z: number, hx: number, hz: number, px: number, dt = 1, shear = 0, side = 1e3): void {
    this.shear = shear;
    this.side = side;
    const u = this.material.uniforms;
    u.uFill.value = CAVE_FILLS.indexOf(CAVE_LOOK.fill);
    u.uLayer.value = CAVE_LOOK.layer;
    u.uLines.value = CAVE_LOOK.lines;
    if (this.colours !== liveColorVersion()) this.recolour();
    u.uLine.value = CAVE_LOOK.line;
    u.uRim.value = CAVE_LOOK.rim;
    u.uLip.value = CAVE_LOOK.lip;
    u.uCrest.value = CAVE_LOOK.crest;
    u.uRock.value = CAVE_LOOK.rock;
    u.uPx.value = px;
    u.uAbove.value = THREE.MathUtils.smoothstep(y, ...ABOVE);
    const mist = (this.mist.material as THREE.ShaderMaterial).uniforms;
    // (from the land or over it only: under it, openings are seen from inside)
    mist.uBright.value = CAVE_MIST.bright * Math.max(0, Math.min(1, (y + 6) / 8));
    mist.uHigh.value = CAVE_MIST.high;
    this.mist.visible = mist.uBright.value > 0;
    if (!this.game) this.beyond.position.set(x, 0, z);
    // (all of it that is seen: past CAVE_FAR it is dark, and the ground beyond stands there)
    const seen = CAVE_FAR + 5 + TILE * Math.SQRT1_2;
    if (this.up > 0 || this.store.has((ix, iz) => { const dz = (iz + 0.5) * TILE - z; return Math.hypot((ix + 0.5) * TILE - x + shear * dz, dz) < seen; })) this.up += dt;
    if (this.game) u.uLit.value = Math.min(1, this.up / 1.2);
    this.store.update(x, z, () => this.wanted(x, z, hx, hz));
    if (!this.game) return;
    // (until it is shown it is there with nothing of it drawn, so that its tiles go to the card as they come and not all of them in the frame it shows)
    this.store.geometry.setDrawRange(0, this.shown ? this.store.corners.used : 0);
    this.beyond.visible = this.shown;
    if (!this.shown) this.mist.visible = false;
  }

  private readonly palette = new PaletteColours(rockIn);
  /** The rock's colours from the live palette, each time it moves on. */
  private recolour(): void {
    this.colours = liveColorVersion();
    const u = this.material.uniforms;
    [u.uCool, u.uMid, u.uWarm, u.uEdge].forEach((c, k) => c.value.setRGB(...this.palette.get()[k]));
  }

  private wanted(x: number, z: number, hx: number, hz: number): Wanted {
    // (how far a tile's middle is ahead of the camera, and from it)
    const along = (ix: number, iz: number) => ((ix + 0.5) * TILE - x) * hx + ((iz + 0.5) * TILE - z) * hz;
    const away = (ix: number, iz: number) => { const dz = (iz + 0.5) * TILE - z; return Math.hypot((ix + 0.5) * TILE - x + this.shear * dz, dz); };
    // (nor what is far to the side of the picture, with room for the road to turn and the camera to lean: the nearer the camera comes to
    // a tile out there, the further out of the picture it is)
    const beside = (ix: number, iz: number) => Math.abs(((ix + 0.5) * TILE - x) * hz - ((iz + 0.5) * TILE - z) * hx + (hx ? 0 : -this.shear * ((iz + 0.5) * TILE - z)));
    // (one that is up is let go only behind the camera, or as far off as it was built: after a crash the camera looks round to the wreck)
    const keep = (ix: number, iz: number, more: number) => along(ix, iz) > -BEHIND - more && away(ix, iz) < CAVE_BUILT + more && (more > 0 || beside(ix, iz) < 260 + (this.side + 0.3) * Math.max(0, along(ix, iz)));
    return { build: (ix, iz) => keep(ix, iz, 0), keep: (ix, iz) => keep(ix, iz, TILE), far: away, reach: Math.ceil((CAVE_BUILT * (1 + Math.abs(this.shear))) / TILE) };
  }
}

/** What is past the rock built, all of it further than CAVE_FAR and so dark: the ground going on to the horizon, and rock below it. */
function beyondGeometry(game: boolean): THREE.BufferGeometry {
  const pos: number[] = [], face: number[] = [], line: number[] = [], bed: number[] = [], idx: number[] = [];
  const N = 40, near = CAVE_FAR + 5, far = 8800;
  for (let i = 0; i <= N; i++) {
    const a = (i / N) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
    pos.push(c * near, 0, s * near, c * far, 0, s * far, c * near, -600, s * near);
    // (in the game the ground beyond is levelGround.ts's: here only the curtain under it, of rock)
    for (let k = 0; k < 3; k++) { face.push(0, 1, 0, 0); line.push(game ? 0 : -1, 40, 1e3, 0); bed.push(0, 0, 1); }
    const v = i * 3;
    if (i < N && !game) idx.push(v, v + 3, v + 1, v + 1, v + 3, v + 4);
    if (i < N) idx.push(v, v + 2, v + 3, v + 3, v + 2, v + 5);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aFace', new THREE.Float32BufferAttribute(face, 4));
  g.setAttribute('aLine', new THREE.Float32BufferAttribute(line, 4));
  g.setAttribute('aBed', new THREE.Float32BufferAttribute(bed, 3));
  g.setIndex(idx);
  return g;
}
