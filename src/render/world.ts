/**
 * The scenery: road, barriers, streetlights, skyline and sky. Nothing here
 * affects the rules. The bike stays at z = 0 and the world slides past it.
 */
import * as THREE from 'three';
import { makeRng, pick, range, chance } from '../sim/rng';
import { type AuxRoad, type Fork, type RoadSegment } from '../sim/sim';
import type { Tuning } from '../sim/tuning';
import { applyBend, BEND_START, cutWithRoad, fadeFromFarMist, fadeNearCamera, farMistHaze, layOnRoad, rideSurface, roadCut } from './bend';
import { roadCut as drawbridgeCut, humpY } from './drawbridge';
import { applySurfaceOffset, SHEET_UP, SURFACES } from './surfaces';
import { graffitiAtlas, GRAF_GLSL, grafUniforms, SQUARE_PIECES, WIDE_PIECES } from './graffiti';
import { makeSigns, type SignSet } from './signs';
import { live, paletteBlend, quietly, Tints } from './colors';
import { skyLight } from './skyLight';
import { PALETTES, type Palette } from './palettes';
import { OKLAB_GLSL } from './remap';
import { City, gateIndex } from './city';
import { Batch, meshesUnder } from './batch';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { fillEdgeGaps } from './edgeFill';
import { RAMP_LENGTH, RAMP_START, roadElevation, sideRoadElevation } from './elevation';
import { DROP, farSide, NO_DROPS, type DropPlan, type Drops } from './drops';
import { AWAY_CLEAR, awayBranch, awayDistance, AWAY_END, awayGone, awayShare, AWAY_START, IN_FROM, inShare, JOIN_LEAD, joinKind, joinsRoad, planJoin, type JoinPlan } from './curveAway';
import { farStubGeometry } from './brokenDeck';
import { LEVEL_HEIGHT } from './elevation';
import { Rivers } from './river';
import { buildDeck, DeckLook, structureGeometry, type Deck } from './deck';
import { bridgeSpan, NO_CROSSINGS, openStops, RIVER, type Crossing } from './rivers';
import { paintEdgesGlsl } from './paintEdges';
import { EDGE_BEHIND, ROAD_BEHIND } from './reach';
import { newLampPlace, STAND_SLACK, updateHeight, updateLamp, type HeightPlace, type LampPlace } from './standStill';
import { itemHash, itemSigned, lampGlow, lampLook, MARKING_GLSL, NEON_GLSL, placeRecycled } from './uneven';
import { clearOver, type TallSpan } from './clearance';

/** Things on this layer are left out of the wet-road reflection (the road itself, light patches, labels). */
export const NO_REFLECT = 1;
/** How finely long things are cut up along the road, so they can follow its curve. */
const ALONG = 129;
/**
 * How finely wide flat things are cut up across the road, in metres. The bend is
 * worked out at each corner and stretched straight between them, and when the
 * camera looks across the road (the wipeout shot) one triangle can span very
 * different distances: a 600 m ground cut only at its edges bulged up through the
 * road, 5 cm above it, and hid it. Cut this finely, it stays within millimetres.
 */
const ACROSS = 8;


const ROAD_TILE = 16; // metres of road covered by one texture repeat
const ROAD_AHEAD = 340;
const LAMP_SPACING = 34;
const LAMP_COUNT = 10;
const LAMP_HEIGHT = 7.5;
/** a lamp's pole stands this far out from the edge of the lanes: against the barrier's outer face, and on a flyover's deck (which reaches 0.6 m out) */
const LAMP_OUT = 0.55;
/** how quickly a street lamp's real light dims when its lamp is taken away, seconds */
const LAMP_DIM = 0.2;
/** the lamps fade near the camera over this many times the obstacles' distances (`cinematic.nearFade`, 3 m: so from 9 m, gone within 3.6 m) */
const LAMP_NEAR_REACH = 3;
/** a hidden lamp's instance (worldToInstances), and the one being placed */
const LAMP_HIDDEN = new THREE.Matrix4().makeScale(0, 0, 0);
const lampM = new THREE.Matrix4();
const STREET_LIGHTS = 3;
/** The road's edges are baked into a strip of samples that shaders read. */
export const EDGE_SAMPLES = 293;
/** What a road is doing D metres along (one sample of a ribbon), reused for every sample: `edgeSample` fills it. */
interface EdgeSample { left: number; right: number; rise: number; drift: number; open?: number }
const SAMPLE: EdgeSample = { left: 0, right: 0, rise: 0, drift: 0, open: 0 };
function edgeSample(left: number, right: number, rise: number, drift: number, open: number): EdgeSample {
  SAMPLE.left = left;
  SAMPLE.right = right;
  SAMPLE.rise = rise;
  SAMPLE.drift = drift;
  SAMPLE.open = open;
  return SAMPLE;
}
/** 1 = road with both barriers; 0.9 = none on the left; 0.8 = none on the right; 0.7 = neither. */
const OPEN_CODE = [1, 0.9, 0.8, 0.7];
/** the edges reach 400 m ahead, as ever, and a sample every 1.72 m, as ever */
export const EDGE_SPAN = EDGE_BEHIND + 400;
/** metres between two edge samples (they are blended between, so a sudden change shows over this far) */
const EDGE_STEP = EDGE_SPAN / (EDGE_SAMPLES - 1);
/** The road paint's own read of the edges: a step where the width jumps (paintEdges.ts). */
const PAINT_EDGES_GLSL = paintEdgesGlsl(EDGE_SAMPLES, EDGE_BEHIND, EDGE_SPAN);

const EDGE_GLSL = /* glsl */ `
  uniform sampler2D tEdges;
  uniform float uEdgeDist;
  /**
   * The road D metres along: x of its left and right edge, how high it has
   * climbed, and whether it exists there at all (1 or 0).
   */
  vec4 roadEdges(float D) {
    return texture2D(tEdges, vec2((D - uEdgeDist + ${EDGE_BEHIND.toFixed(1)}) / ${EDGE_SPAN.toFixed(1)}, 0.5));
  }
`;

/** One ribbon of road: its samples, the uniforms that carry them, and its meshes. */
interface Strip {
  data: Uint16Array;
  edges: { tEdges: { value: THREE.DataTexture }; uEdgeDist: { value: number } };
  /**
   * The seam with a road coming in to merge, until the two have joined: which
   * side of this ribbon it is on (-1 left, 1 right, 0 no seam in view) and the
   * distance where the merge opens (x, y).
   */
  seam: { uSeam: { value: THREE.Vector2 } };
  meshes: THREE.Mesh[];
  /** main road only: the end of the barrier along the seam, which slopes down to the road where the merge opens */
  seamEnd?: { barrier: THREE.Mesh; strip: THREE.Mesh };
  /** side roads only: the road surface's grid, so the cells wholly off the road can be left out (see `trimSheet`) */
  sheet?: Sheet;
  /** its deck's slab, underside and piers where it is off the ground (deck.ts) */
  deck: Deck;
}

/**
 * A side road's surface is a sheet much wider than the road on it (the road slides about on it), and its
 * shader throws away every pixel off the road, but only after all the work of lighting it. So each frame
 * the cells of the sheet's grid that lie wholly off the road are left out of what is drawn. The cells kept
 * are the same triangles as before, in the same order, so they draw exactly the same pixels.
 */
interface Sheet {
  geometry: THREE.BufferGeometry;
  /** the grid's own triangles, two per cell, row by row */
  all: Uint16Array | Uint32Array;
  /** the triangles drawn this frame */
  kept: THREE.BufferAttribute;
  cols: number;
  rows: number;
  width: number;
  /** world z of the grid's first row, and the distance between rows */
  z0: number;
  rowStep: number;
}

/** The barrier along a merge's seam ends in a piece this long, which slopes down to the road over its last SEAM_TAPER metres. */
const SEAM_END = 50;
const SEAM_TAPER = 36;
/** A merging road keeps the barrier on its near side until it is this close (metres before the merge), where it is about to touch yours. */
const JOIN_OPEN = 100;
/**
 * Where a broken deck's own drawn edge (brokenDeck.ts) takes over from the deck, metres before its earliest
 * edge: its slab is drawn from 4 m back, its girders and a pier from 24 m back.
 */
const DECK_SLAB_BACK = 3.9;
const DECK_GIRDERS_BACK = 24;

export { LEVEL_HEIGHT, roadElevation, sideRoadElevation } from './elevation';

/** Whether a joining road on a broken deck's level runs over the branch that drops (it then starts beyond the landing). */
function overDrop(a: AuxRoad, p: DropPlan): boolean {
  return p.left !== undefined && p.right !== undefined && a.left <= p.right + 0.5 && a.right >= p.left - 0.5;
}

/** How far out to the side a merging road still is, x metres before it joins yours. */
export function joinDrift(x: number): number {
  return x <= 0 ? 0 : Math.min(4.5, (x / 95) * (x / 95));
}
const GANTRY_SPACING = LAMP_SPACING * 5;
const GANTRY_COUNT = 2;
const GANTRY_HEIGHT = 9.5;
/** How far each lamp, gantry and footbridge may stand from its regular place, as a share of the spacing (at `uneven` 1). */
const LAMP_JITTER = 0.28;
const GANTRY_JITTER = 0.2;
const BRIDGE_HEIGHT = 24;
/**
 * The recycled street furniture: how each kind is laid along the road (spacing, how many meshes, how far behind
 * the bikes one wraps to the far end, and how much nearer than its regular place it may stand, as a share of the
 * spacing). Each comes into being about `spacing * count - behind` metres ahead: beyond the far mist (bend.ts),
 * which the tests check.
 */
export const RECYCLED = {
  lamps: { spacing: LAMP_SPACING, count: LAMP_COUNT, behind: LAMP_SPACING, nearer: LAMP_JITTER },
  gantries: { spacing: GANTRY_SPACING, count: GANTRY_COUNT, behind: 40, nearer: GANTRY_JITTER },
  footbridges: { spacing: GANTRY_SPACING, count: GANTRY_COUNT, behind: 40, nearer: GANTRY_JITTER },
} as const;
/** Side roads drawn at once: at a fork, the other branch and both branches' joining roads. */
const SIDE_ROADS = 3;
/** seconds the street furniture beyond a fork takes to move to the other branch's level when the bikes line up for it */
const FURNITURE_GLIDE = 0.6;

/** Soft round blob used for every fake pool of light and glow. */
export function makeGlowTexture(): THREE.Texture {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.25, 'rgba(255,255,255,0.55)');
  grad.addColorStop(0.6, 'rgba(255,255,255,0.12)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * An additive patch of light lying on the road: on the road as it really is, sloping where it slopes (layOnRoad in
 * bend.ts), unless `onRoad` is false (the barriers' wash, which follows its road's edge by its own shader). `segments`
 * along its length: a long one needs a few to follow the road where it starts or stops climbing.
 */
export function makeGroundGlow(tex: THREE.Texture, color: number, w: number, l: number, strength = 1, segments = 1, onRoad = true) {
  const mat = new THREE.MeshBasicMaterial({
    map: tex,
    color: new THREE.Color(color).multiplyScalar(strength),
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    fog: true,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, l, 1, segments), mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = SURFACES.glowPool.lift;
  applySurfaceOffset(mat, SURFACES.glowPool);
  if (onRoad) layOnRoad(mat);
  mesh.renderOrder = 1;
  mesh.layers.set(NO_REFLECT);
  return mesh;
}

/**
 * Graffiti on the barriers (graffiti.ts): a piece in `share` of the stretches, each `stretch` metres long, a side; `low`
 * above the road, in a band `room` tall under the neon strip (0.75 m up), each `height` tall (larger since Ed, 2026-12-12:
 * "Graffiti should be larger"), turned up to `tilt` radians either way.
 */
export const BARRIER_GRAF = { share: 0.3, stretch: 11, low: 0.06, room: 0.68, height: [0.56, 0.66] as const, tilt: 0.12 };

/**
 * Paint graffiti on a barrier's inner face (the face toward its road) in its own shader: no mesh or draw call of its
 * own. Each stretch of road along the barrier (by the distance along it, so a piece stays where it was sprayed) has a
 * piece now and then, chosen by a hash of the stretch and the side, low on the face, under the neon strip.
 * Runs after followEdge's own hook (it reads `vEdgeD` and `uSide`).
 */
function sprayBarrier(shader: THREE.WebGLProgramParametersWithUniforms): void {
  const g = BARRIER_GRAF;
  Object.assign(shader.uniforms, grafUniforms);
  shader.vertexShader = shader.vertexShader
    .replace('void main() {', 'varying vec3 vBarL;\nvoid main() {')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nvBarL = position;');
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', `#include <common>\nuniform sampler2D tGraf;\nvarying vec3 vBarL;\n${GRAF_GLSL}`)
    .replace('#include <map_fragment>', `#include <map_fragment>
      vec3 grafC = vec3(0.0);
      float grafA = 0.0;
      {
        float cell = floor(vEdgeD / ${g.stretch.toFixed(1)});
        float h1 = grafHash(vec2(cell, uSide * 7.0 + 3.0));
        float h2 = grafHash(vec2(cell + 17.0, uSide));
        float h3 = grafHash(vec2(cell, uSide + 41.0));
        bool square = h3 < 0.3;
        int piece = square ? ${SQUARE_PIECES[0]} + int(h2 * ${SQUARE_PIECES.length.toFixed(1)}) : ${WIDE_PIECES[0]} + int(h2 * ${WIDE_PIECES.length.toFixed(1)});
        float ph = mix(${g.height[0].toFixed(2)}, ${g.height[1].toFixed(2)}, h3);
        float pw = square ? ph : ph * 2.0;
        // turned a little about its middle, and made smaller if need be so it still stands under the strip
        float tilt = (fract(h1 * 4099.0) * 2.0 - 1.0) * ${g.tilt.toFixed(3)};
        float cs = cos(tilt), sn = sin(tilt);
        float k = min(1.0, ${g.room.toFixed(2)} / (pw * abs(sn) + ph * cs));
        pw *= k;
        ph *= k;
        float len = pw * cs + ph * abs(sn);
        float mid = cell * ${g.stretch.toFixed(1)} + 0.5 + len * 0.5 + h2 * (${(g.stretch - 1).toFixed(1)} - len);
        // read from the road: its right is down the road on the right-hand barrier, up it on the left
        float across = uSide > 0.0 ? mid - vEdgeD : vEdgeD - mid;
        float up = vBarL.y + 0.5 - ${g.low.toFixed(2)} - ${(g.room / 2).toFixed(2)};
        vec2 local = vec2((across * cs + up * sn) / pw + 0.5, (-across * sn + up * cs) / ph + 0.5);
        vec4 t = texture2D(tGraf, grafPieceUV(piece, local));
        bool inner = abs(vBarL.x + uSide * 0.25) < 0.02;
        bool inside = local.x > 0.0 && local.x < 1.0 && local.y > 0.0 && local.y < 1.0;
        if (inner && inside && h1 < ${g.share.toFixed(2)} && t.a > 0.5) {
          grafA = 1.0;
          grafC = grafPaint(t.rgb, int(h2 * 977.0) % 16);
        }
      }
      diffuseColor.rgb = mix(diffuseColor.rgb, grafC, grafA);`)
    .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n      totalEmissiveRadiance += grafC * grafA * 0.3;');
}

/** How `edgeParts` makes a long thing follow one edge of its road (World's `followEdge`). */
type FollowEdge = (mat: THREE.Material, side: number, options?: { dashed?: boolean; flat?: boolean; seam?: 'yield' | 'end' }) => THREE.Material;

/**
 * What stands along one edge of a road ribbon (side -1 left, 1 right): the barrier, its neon strip in the edge's
 * colour, and the strip's wash of light on the road beside it. The same for your road (`main`) and a side road, so
 * the barrier between a fork's two branches looks the same whichever branch you are on (Ed, 2026-12-10, seed 6046:
 * "depending on which path you are on the barrier changes look"). Before, only your road's barriers had the wash:
 * swapping branches at the fork moved the glow from one of the two barriers along the divide to the other.
 * The only difference left: a side road's parts come out of the far mist (as the road itself does) and are left out
 * of the wet road's reflection (quality 3), which mirrors your road's plane only.
 */
export function edgeParts(o: {
  side: -1 | 1;
  main: boolean;
  barrierGeo: THREE.BufferGeometry;
  stripGeo: THREE.BufferGeometry;
  glowTex: THREE.Texture;
  roadLength: number;
  along: number;
  roadZ: number;
  color: THREE.Color;
  tint: (target: THREE.Color, src: THREE.Color, k: number) => void;
  follow: FollowEdge;
}): THREE.Mesh[] {
  const { side, main } = o;
  const seam = main ? ('yield' as const) : undefined;
  const label = `${side < 0 ? 'left' : 'right'}${main ? '' : ' (side)'}`;
  const barrier = new THREE.Mesh(o.barrierGeo, o.follow(new THREE.MeshStandardMaterial({ color: 0x2a2833, roughness: 0.8 }), side, { seam }));
  barrier.position.set(side * 0.25, 0.5, o.roadZ);
  barrier.name = `barrier ${label}`;
  const stripMat = new THREE.MeshBasicMaterial();
  o.tint(stripMat.color, o.color, 1.1);
  const strip = new THREE.Mesh(o.stripGeo, o.follow(stripMat, side, { dashed: true, seam }));
  strip.position.set(side * -0.02, 0.8, o.roadZ);
  strip.name = `neon strip ${label}`;
  const wash = makeGroundGlow(o.glowTex, o.color.getHex(), 5, o.roadLength, 0.08, o.along, false);
  const washMat = wash.material as THREE.MeshBasicMaterial;
  o.tint(washMat.color, o.color, 0.08);
  o.follow(washMat, side, { flat: true });
  // On a side road the wash keeps as clear of its road as yours does of yours (surfaces.ts).
  const surface = main ? SURFACES.edgeWash : SURFACES.edgeWashSide;
  applySurfaceOffset(washMat, surface);
  wash.position.set(0, surface.lift, o.roadZ);
  wash.name = `edge wash ${label}`;
  // (The wash is out of the reflection already, as every glow lying on the road is: makeGroundGlow.)
  if (!main) for (const m of [barrier, strip]) m.layers.set(NO_REFLECT);
  return [barrier, strip, wash];
}

/** Asphalt grain. Lane markings are painted by the road shader, since lanes come and go. */
/** Worn asphalt: coarse aggregate, cracks, tar-sealed repairs, patches and stains. Tiles in both directions. */
function makeRoadTexture(): THREE.Texture {
  const w = 1024;
  const h = 1024;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d')!;
  g.fillStyle = '#222027';
  g.fillRect(0, 0, w, h);
  const r = makeRng(7);
  /** Draw something, and again wrapped round each edge, so the tile has no visible border. */
  const wrapped = (draw: (dx: number, dy: number) => void) => {
    for (const dx of [-w, 0, w]) for (const dy of [-h, 0, h]) draw(dx, dy);
  };
  // Broad mottling: stretches laid at different times are slightly different greys.
  for (let i = 0; i < 26; i++) {
    const x = range(r, 0, w);
    const y = range(r, 0, h);
    const rx = range(r, 60, 220);
    const ry = range(r, 90, 320);
    const tone = chance(r, 0.5) ? '255,255,255' : '0,0,0';
    const alpha = range(r, 0.06, 0.16);
    wrapped((dx, dy) => {
      const grad = g.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, Math.max(rx, ry));
      grad.addColorStop(0, `rgba(${tone},${alpha})`);
      grad.addColorStop(1, `rgba(${tone},0)`);
      g.fillStyle = grad;
      g.fillRect(x + dx - rx, y + dy - ry, rx * 2, ry * 2);
    });
  }
  // Aggregate: stones of every size showing through the tar.
  for (let i = 0; i < 60000; i++) {
    const light = chance(r, 0.55);
    // Keep two reusable colours. Parsing a new CSS string for every stone stalls startup.
    g.fillStyle = light ? '#ebe6dc' : '#000';
    g.globalAlpha = range(r, 0.05, light ? 0.3 : 0.4);
    const size = range(r, 1, 4.2);
    g.fillRect(range(r, 0, w), range(r, 0, h), size, size * range(r, 0.7, 1.5));
  }
  g.globalAlpha = 1;
  // Rectangular repairs, darker and smoother than the road round them.
  for (let i = 0; i < 6; i++) {
    const x = range(r, 0, w);
    const y = range(r, 0, h);
    const pw = range(r, 70, 170);
    const ph = range(r, 90, 260);
    wrapped((dx, dy) => {
      g.fillStyle = 'rgba(0,0,0,0.3)';
      g.fillRect(x + dx, y + dy, pw, ph);
      g.strokeStyle = 'rgba(0,0,0,0.6)';
      g.lineWidth = 3;
      g.strokeRect(x + dx, y + dy, pw, ph);
    });
  }
  // Cracks, some of them sealed with a shiny black line of tar.
  for (let i = 0; i < 30; i++) {
    const sealed = chance(r, 0.4);
    const pts: [number, number][] = [[range(r, 0, w), range(r, 0, h)]];
    const heading = range(r, 0, Math.PI * 2);
    for (let k = 0; k < 9; k++) {
      const [px, py] = pts[pts.length - 1];
      const a = heading + range(r, -0.9, 0.9);
      pts.push([px + Math.cos(a) * range(r, 14, 44), py + Math.sin(a) * range(r, 14, 44)]);
    }
    wrapped((dx, dy) => {
      g.strokeStyle = sealed ? 'rgba(0,0,0,0.85)' : 'rgba(0,0,0,0.55)';
      g.lineWidth = sealed ? range(r, 3, 5) : range(r, 1, 2);
      g.beginPath();
      pts.forEach(([px, py], k) => (k ? g.lineTo(px + dx, py + dy) : g.moveTo(px + dx, py + dy)));
      g.stroke();
    });
  }
  // Oil and tyre stains.
  for (let i = 0; i < 9; i++) {
    const x = range(r, 0, w);
    const y = range(r, 0, h);
    const rad = range(r, 14, 46);
    wrapped((dx, dy) => {
      const grad = g.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, rad);
      grad.addColorStop(0, 'rgba(0,0,0,0.4)');
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = grad;
      g.fillRect(x + dx - rad, y + dy - rad, rad * 2, rad * 2);
    });
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  return tex;
}

function makeSkyTexture(palette: Palette): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = 4;
  c.height = 256;
  const g = c.getContext('2d')!;
  const grad = g.createLinearGradient(0, 0, 0, 256);
  const sky = palette.sky;
  [0, 0.45, 0.7, 0.86, 0.95, 1].forEach((at, i) => grad.addColorStop(at, sky[i]));
  g.fillStyle = grad;
  g.fillRect(0, 0, 4, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Every palette's sky, made once (they are tiny): the sky blends from one to the
 * next in its shader. The one on screen first is made as the game always made
 * it; the others quietly, so a seeded run draws exactly as it did.
 */
let skies: Map<string, THREE.Texture> | null = null;
function skyTextures(): Map<string, THREE.Texture> {
  if (!skies) {
    const first = paletteBlend().from;
    const made = new Map([[first.id, makeSkyTexture(first)]]);
    quietly(() => PALETTES.forEach((p) => made.has(p.id) || made.set(p.id, makeSkyTexture(p))));
    skies = made;
  }
  return skies;
}

/** One streetlight of a pair: it stands at its pole's foot, so it can lean, and has its own light so it can fail. */
interface LampPart {
  side: number;
  post: THREE.Group;
  pool: THREE.Mesh;
  head: THREE.MeshBasicMaterial;
  halo: THREE.SpriteMaterial;
  poolMat: THREE.MeshBasicMaterial;
  colors: { head: THREE.Color; halo: THREE.Color; pool: THREE.Color };
}

/** A split's Y in the strip with arches: each half turns this far off the line they came along (metres sideways a metre on) ... */
const Y_SLOPE = 0.15;
/** ... over this many metres from the split, easing in and out, and holds that heading from there on */
const Y_TURN = 120;
/** how fast the two halves part x metres past the split (twice one half's turn) */
function ySlope(x: number): number {
  const u = Math.max(0, Math.min(1, x / Y_TURN));
  return 2 * Y_SLOPE * u * u * (3 - 2 * u);
}
/** how far apart the two halves are x metres past the split (ySlope added up) */
export function yPart(x: number): number {
  const u = Math.max(0, Math.min(1, x / Y_TURN));
  return 2 * Y_SLOPE * (Y_TURN * (u * u * u - (u * u * u * u) / 2) + Math.max(0, x - Y_TURN));
}

export class World {
  readonly group = new THREE.Group();
  private roadTex: THREE.Texture;
  /** the road you are on, then the side roads */
  private strips: Strip[] = [];
  /**
   * The surface things on your road ride, a sample for each of your road's (rideSurface in bend.ts): its height as
   * drawn, plus an open drawbridge's hump. The pools of light lie on it.
   */
  private ride = new Uint16Array(EDGE_SAMPLES);
  private rideTex = (() => {
    const tex = new THREE.DataTexture(this.ride, EDGE_SAMPLES, 1, THREE.RedFormat, THREE.HalfFloatType);
    tex.magFilter = tex.minFilter = THREE.LinearFilter;
    tex.needsUpdate = true;
    rideSurface.tRide.value = tex;
    return tex;
  })();
  /** where the hatched wedge before the next fork is painted: x of the dividing line, and how far along */
  private gore = { uGore: { value: new THREE.Vector2(0, -1e6) } };
  /** how uneven the markings and street furniture are (`look.uneven`, which the view copies in); shared with the shaders */
  readonly uneven = { uUneven: { value: 1 } };
  private lampParts: LampPart[][] = [];
  /** per gantry: its sign boards, and its light tube (each its own, so one can fail) */
  private gantryParts: { boards: THREE.Mesh[]; tube: THREE.MeshBasicMaterial; tubeColor: THREE.Color }[] = [];
  /** uniforms for the wet-road reflection; the view fills these in */
  readonly wet = {
    tMirror: { value: null as THREE.Texture | null },
    uMirrorView: { value: new THREE.Matrix4() },
    uWet: { value: 0 },
    uRoadDist: { value: 0 },
  };
  private city!: City;
  private signs!: SignSet;
  private skybridges: THREE.Group[] = [];
  private gantries: THREE.Group[] = [];
  private ground!: THREE.Mesh;
  /** river crossings (river.ts): the water, quays and bridges; and where the ground gives way to the water (world z of the two quays) */
  private rivers!: Rivers;
  private riverGround = { uRiverZ: { value: new THREE.Vector2(1e6, 1e6) } };
  /** the colour of the road sheet off the road (the ground's), see the road surface's shader */
  private shoulder = { uShoulder: { value: new THREE.Color() } };
  private piers: THREE.Mesh[] = [];
  /**
   * per lamp: which lamp of the road it is now (its item number); whether it has been placed yet; where its two posts
   * stand across the road and how high its foot is (above the ground, not relative to the bikes), fixed once placed;
   * which posts still stand; and how bright its real light is now (dimming when it is taken away)
   */
  private lampPlace: (LampPlace & { glow: number })[] = [];
  private lampTime = -1;
  /** per gantry and per footbridge: its item number and how high it was placed (above the ground), and whether it is taken away */
  private gantryPlace: HeightPlace[] = Array.from({ length: GANTRY_COUNT }, () => ({ item: NaN, y: 0, gone: false }));
  private bridgePlace: HeightPlace[] = Array.from({ length: GANTRY_COUNT }, () => ({ item: NaN, y: 0, gone: false }));
  /** the flyovers' decks (deck.ts): their shared uniforms, and the slab's thickness in metres (`look.deckThickness`, which the view copies in; 0 = none) */
  private deckLook = new DeckLook();
  deckThickness = 0;
  private roadLength = ROAD_AHEAD + ROAD_BEHIND;
  private lamps: THREE.Group[] = [];
  /** every lamp's pole and arm, and its head, one instanced draw a side each (lamp i is instance i; `lampsToInstances`) */
  private lampPoles: THREE.InstancedMesh[] = [];
  private lampHeads: THREE.InstancedMesh[] = [];
  private streetLights: THREE.PointLight[] = [];
  readonly roadHalfWidth: number;
  /** colours that follow the live palette (copied again when it changes) */
  private tints = new Tints();
  private sky!: THREE.MeshBasicMaterial;
  private skyBlend!: THREE.MeshBasicMaterial;
  private skyMesh!: THREE.Mesh;
  private skyMix = { tSkyB: { value: null as THREE.Texture | null }, uSkyW: { value: 0 } };
  /** the sky as the river water reflects it (river.ts WaterSky): the blend's two pictures, and its strength (`look.riverSky`, which the view copies in) */
  readonly waterSky = { tSkyA: { value: null as THREE.Texture | null }, tSkyB: this.skyMix.tSkyB, uSkyW: this.skyMix.uSkyW, uWaterSky: { value: 1 } };

  /**
   * @param laneCount the most lanes the road can ever have: the scenery is
   *   built round a corridor this wide, and the road moves about inside it
   */
  constructor(readonly laneCount: number, private t: Tuning, readonly glowTex: THREE.Texture, asphaltGradient = false) {
    const fullWidth = laneCount * t.laneWidth + 1.4;
    const tints = this.tints;
    this.roadHalfWidth = fullWidth / 2;

    const roadZ = -(this.roadLength / 2 - ROAD_BEHIND);
    this.roadTex = makeRoadTexture();
    this.roadTex.repeat.set(fullWidth / ROAD_TILE, this.roadLength / ROAD_TILE);

    // Ground beyond the barriers.
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(600, this.roadLength, Math.ceil(600 / ACROSS), ALONG),
      new THREE.MeshBasicMaterial({ color: live.ground.color.getHex() }),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(0, SURFACES.ground.lift, roadZ);
    ground.layers.set(NO_REFLECT);
    tints.add((ground.material as THREE.MeshBasicMaterial).color, live.ground.color);
    tints.add(this.shoulder.uShoulder.value, live.ground.color);
    // Over a river the ground gives way to the water between the quays (river.ts); with none in view it is drawn as ever.
    (ground.material as THREE.MeshBasicMaterial).onBeforeCompile = (shader) => {
      applyBend(shader, ground.material as THREE.Material);
      Object.assign(shader.uniforms, this.riverGround);
      shader.vertexShader = shader.vertexShader
        .replace('void main() {', 'varying float vGroundZ;\nvoid main() {')
        .replace('#include <project_vertex>', '#include <project_vertex>\n  vGroundZ = (modelMatrix * vec4(transformed, 1.0)).z;');
      shader.fragmentShader = shader.fragmentShader.replace(
        'void main() {',
        'uniform vec2 uRiverZ;\nvarying float vGroundZ;\nvoid main() {\n  if (vGroundZ < uRiverZ.x && vGroundZ > uRiverZ.y) discard;',
      );
    };
    ground.name = 'ground';
    this.ground = ground;
    this.group.add(ground);

    const barrierGeo = new THREE.BoxGeometry(0.5, 1.0, this.roadLength, 1, 1, ALONG);
    // The decks' structure (deck.ts), one geometry every ribbon shares; their lights follow the palette.
    const deckGeo = structureGeometry(this.roadLength, roadZ, ALONG);
    const deckU = this.deckLook.uniforms;
    tints.add(deckU.uDeckLightL.value, live.edgeLeft.color);
    tints.add(deckU.uDeckLightR.value, live.edgeRight.color);
    tints.add(deckU.uDeckLamp.value, live.sodium.color, 1.3);
    tints.add(deckU.uDeckBounce.value, live.sodium.color, 0.22);
    let mainEdges: Strip['edges'] | undefined;
    const stripGeo = new THREE.BoxGeometry(0.06, 0.1, this.roadLength, 1, 1, ALONG);

    /**
     * Build one ribbon of road with its barriers: the road you are on (main),
     * or a side road that climbs away from it or comes down to meet it.
     * Its shape comes from a strip of samples its shaders read.
     */
    const buildStrip = (main: boolean): Strip => {
      const data = new Uint16Array(EDGE_SAMPLES * 4);
      const tex = new THREE.DataTexture(data, EDGE_SAMPLES, 1, THREE.RGBAFormat, THREE.HalfFloatType);
      tex.magFilter = tex.minFilter = THREE.LinearFilter;
      const edges = { tEdges: { value: tex }, uEdgeDist: { value: 0 } };
      const seam = { uSeam: { value: new THREE.Vector2(0, -1e6) } };
      const meshes: THREE.Mesh[] = [];

      /**
       * Make a long thing follow one edge of this road (side -1 left, 1 right).
       * `seam`: 'yield' leaves the last stretch of a merge's seam to its end
       * piece; 'end' is that piece, on whichever side the seam is, sloping
       * down to the road where the merge opens and never reaching past it.
       */
      const followEdge = (mat: THREE.Material, side: number, options: { dashed?: boolean; flat?: boolean; seam?: 'yield' | 'end' } = {}) => {
        const end = options.seam === 'end';
        // Three.js shares compiled shaders between materials whose onBeforeCompile reads the same: tell the variants apart.
        // A side road comes out of the far mist (bend.ts), as the street furniture does.
        if (!main) mat.userData.farMist = true;
        mat.customProgramCacheKey = () => `edge:${options.dashed ? 'd' : ''}${options.flat ? 'f' : ''}:${options.seam ?? ''}${main ? '' : ':mist'}`;
        // The barriers (neither the dashed strip nor the flat wash) carry graffiti on their inner faces (graffiti.ts).
        const sprayed = !options.dashed && !options.flat;
        if (sprayed) graffitiAtlas();
        mat.onBeforeCompile = (shader) => {
          applyBend(shader, mat);
          Object.assign(shader.uniforms, edges, seam, { uSide: { value: side } });
          if (sprayed) sprayBarrier(shader);
          shader.vertexShader = shader.vertexShader
            .replace('void main() {', `${EDGE_GLSL}\nuniform float uSide;\nuniform vec2 uSeam;\nvarying float vEdgeD;\nvarying float vEdgeOn;\nvoid main() {`)
            .replace('#include <begin_vertex>', `#include <begin_vertex>
              vEdgeD = uEdgeDist - (modelMatrix * vec4(transformed, 1.0)).z;
              ${end ? `
              // Read the edge no further than the merge, where the road widens; slope down to the road over the last metres.
              // (no nearer the merge than a sample's spacing and a little: the samples are blended, and the one at or past the
              // merge already holds the widened road, so reading closer dragged the end piece's last metres diagonally across
              // the lanes the road widens over: Ed's "graphical bug on the road just as the road joined", 2026-12-13)
              vec4 edgeInfo = roadEdges(min(vEdgeD, uSeam.y - ${(EDGE_STEP * 1.05).toFixed(3)}));
              float baseY = modelMatrix[3].y;
              transformed.y = (baseY + transformed.y) * clamp((uSeam.y - vEdgeD) / ${SEAM_TAPER.toFixed(1)}, 0.0, 1.0) - baseY;
              float side = uSeam.x;` : `
              vec4 edgeInfo = roadEdges(vEdgeD);
              float side = uSide;`}
              vEdgeOn = edgeInfo.a;
              transformed.x += side < 0.0 ? edgeInfo.x : edgeInfo.y;
              transformed.${options.flat ? 'z' : 'y'} += edgeInfo.z;`);
          shader.fragmentShader = shader.fragmentShader
            .replace('void main() {', `${EDGE_GLSL}\nuniform float uSide;\nuniform vec2 uSeam;\nvarying float vEdgeD;\nvarying float vEdgeOn;\nvoid main() {${end ? `
              // The end piece: only the last stretch of the seam, up to the point where the merge opens.
              if (uSeam.x == 0.0 || vEdgeOn < 0.5 || vEdgeD < uSeam.y - ${SEAM_END.toFixed(1)} || vEdgeD > uSeam.y) discard;` : `
              // No road here, or no barrier on this side of it (a fork is open on that side).
              if (vEdgeOn < 0.5 || abs(vEdgeOn - (uSide < 0.0 ? 0.9 : 0.8)) < 0.04 || abs(vEdgeOn - 0.7) < 0.04) discard;
              // Where the road suddenly changes width, the edge jumps sideways: never draw a barrier across the lanes.
              // A jump is a sideways move much bigger than in the stretches either side of it; a road bending
              // away (curveAway.ts) moves its edges sideways steadily, and keeps its barriers.
              vec4 eP = roadEdges(vEdgeD - 15.0);
              vec4 eA = roadEdges(vEdgeD - 5.0);
              vec4 eB = roadEdges(vEdgeD + 5.0);
              vec4 eN = roadEdges(vEdgeD + 15.0);
              vec4 moved = vec4(eB.x - eA.x, eB.y - eA.y, eA.x - eP.x, eA.y - eP.y);
              vec2 movedAfter = vec2(eN.x - eB.x, eN.y - eB.y);
              float jump = uSide < 0.0
                ? abs(moved.x) - max(abs(moved.z), abs(movedAfter.x))
                : abs(moved.y) - max(abs(moved.w), abs(movedAfter.y));
              if (jump > 1.2 || min(eA.a, eB.a) < 0.5) discard;`}${options.seam === 'yield' ? `
              // The last stretch of a merge's seam belongs to its end piece.
              if (uSeam.x == uSide && vEdgeD > uSeam.y - ${SEAM_END.toFixed(1)} && vEdgeD < uSeam.y + 6.0) discard;` : ''}`)
            .replace('#include <map_fragment>', options.dashed
              // Break the neon strip into dashes, so it flickers past at speed.
              ? `#include <map_fragment>\n  diffuseColor.rgb *= neonDash(vEdgeD, uSide);${end ? `
  // The end piece's strip goes out as the barrier slopes down to the road: brought down with it, it glowed on as a bright
  // line lying on the road (Ed's "graphical bug on the road just as the road joined", 2026-12-13).
  diffuseColor.rgb *= smoothstep(0.0, 1.0, clamp((uSeam.y - vEdgeD) / ${SEAM_TAPER.toFixed(1)}, 0.0, 1.0));` : ''}`
              : '#include <map_fragment>');
          if (options.dashed) {
            shader.uniforms.uUneven = this.uneven.uUneven;
            shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>\n${MARKING_GLSL}\n${NEON_GLSL}`);
          }
        };
        return mat;
      };

      // The road surface.
      const roadMat = new THREE.MeshStandardMaterial({
        map: this.roadTex, color: live.road.color.getHex(), bumpMap: this.roadTex, bumpScale: 5, roughness: 0.62, metalness: 0.1, side: main ? THREE.FrontSide : THREE.DoubleSide,
      });
      tints.add(roadMat.color, live.road.color);
      if (!main) {
        roadMat.userData.farMist = true;
        roadMat.customProgramCacheKey = () => 'road:aux:mist';
        // Your road's sheet is as wide as the corridor, and off the road it is drawn as the ground, at your road's
        // height. A side road on your level (the branch you did not take, from the fork until your ramp has climbed
        // away; a road coming in to merge) lies in exactly that plane, cut into different triangles, so the two
        // fought over every pixel and the side road flickered in dark stepped bands as the samples slid (Ed,
        // 2026-12-07, the left branch after a fork). Drawn a hair nearer the camera, the side road always wins; it
        // never lies just under your lanes, so nothing else changes.
        // (The offset is in surfaces.ts, where test/zfight.test.ts checks that every flat surface keeps clear.)
        applySurfaceOffset(roadMat, SURFACES.roadSide);
      }
      roadMat.onBeforeCompile = (shader) => {
        applyBend(shader, roadMat);
        Object.assign(shader.uniforms, this.wet, edges, this.gore, seam, skyLight, this.shoulder, {
          uLaneWidth: { value: t.laneWidth },
          uAux: { value: main ? 0 : 1 },
          uDeck: this.deckLook.uniforms.uDeck,
          uGround: this.deckLook.uniforms.uGround,
        });
        if (!main) shader.uniforms.uWet = { value: 0 };
        shader.uniforms.uUneven = this.uneven.uUneven;
        shader.vertexShader = shader.vertexShader
          .replace('void main() {', `${EDGE_GLSL}\nuniform mat4 uMirrorView;\nvarying vec4 vMirror;\nvarying vec3 vRoadWorld;\nvoid main() {`)
          .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
            // Facing up off the road as it slopes (its own y runs back along the road, its z is up), not straight up: the
            // headlights lit a climbing road only as far as it stayed below the lamps (Ed, 2026-12-10).
            {
              float slopeD = uEdgeDist - (modelMatrix * vec4(position, 1.0)).z;
              float slope = (roadEdges(slopeD + 2.0).z - roadEdges(slopeD - 2.0).z) / 4.0;
              objectNormal = normalize(vec3(0.0, -slope, 1.0));
            }`)
          .replace('#include <begin_vertex>', `#include <begin_vertex>
            // The plane lies flat, so its own z is height.
            transformed.z += roadEdges(uEdgeDist - (modelMatrix * vec4(transformed, 1.0)).z).z;`)
          .replace('#include <project_vertex>', `#include <project_vertex>
            vec4 roadWorld = modelMatrix * vec4(transformed, 1.0);
            vRoadWorld = roadWorld.xyz;
            vec4 mirrorMv = uMirrorView * roadWorld;
            float mirrorDepth = max(0.0, -mirrorMv.z - ${BEND_START.toFixed(1)});
            mirrorMv.xy += uBend * mirrorDepth * mirrorDepth;
            vMirror = projectionMatrix * mirrorMv;`);
        shader.fragmentShader = shader.fragmentShader
          .replace('void main() {', `${EDGE_GLSL}${PAINT_EDGES_GLSL}${MARKING_GLSL}
            uniform sampler2D tMirror;
            uniform float uWet;
            uniform vec4 uSkyStreak;
            uniform vec3 uSkyLightView;
            uniform float uRoadDist;
            uniform float uLaneWidth;
            uniform float uAux;
            uniform vec3 uShoulder;
            uniform vec2 uGore;
            uniform vec2 uSeam;
            uniform float uDeck;
            uniform float uGround;
            varying vec4 vMirror;
            varying vec3 vRoadWorld;
            float onRoad = 1.0;
            float wetHash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
            float wetNoise(vec2 p) {
              vec2 i = floor(p), f = fract(p);
              f = f * f * (3.0 - 2.0 * f);
              return mix(mix(wetHash(i), wetHash(i + vec2(1.0, 0.0)), f.x),
                         mix(wetHash(i + vec2(0.0, 1.0)), wetHash(i + vec2(1.0, 1.0)), f.x), f.y);
            }
            void main() {`)
          .replace('#include <map_fragment>', `#include <map_fragment>
            {
              // Paint the road: where it is, its lane lines, and the chevrons leading up to a fork.
              float D = uRoadDist - vRoadWorld.z;
              float x = vRoadWorld.x;
              // (stepping, not sweeping, where the width jumps: paintEdges.ts, Ed's question 643)
              vec4 edge = paintEdges(D);
              float inside = min(x - edge.x, edge.y - x);
              float soft = max(0.03, fwidth(x) * 1.2);
              onRoad = smoothstep(-soft, soft, inside) * step(0.5, edge.a);
              if (uAux > 0.5 && onRoad < 0.5) discard;
              // Up on a deck (deck.ts), your road's dark margin stops at the fascia, so you see over its edge.
              // Not only up on a deck: as soon as your road leaves the ground. Off the road the sheet is drawn at your
              // road's height, so on the first metre of a ramp it floated over the start of a branch staying below and
              // hid it under a dark patch (PR #117's wedge; Ed, 2026-12-07, "a dark patch on the ground on the left").
              // The ground under it is the same colour, so nothing else changes (surfaces.ts, SHEET_UP).
              // It kept a margin out to the fascia, but the fascia's own top covers that strip, 6 cm up; and where your
              // road climbs away beside a branch, the margin lay a few millimetres over the branch for the first metres
              // and the branch's polygon offset, pulling it up to meet the margin, left the two fighting (Ed, question
              // 527, 2026-12-08). Off the ground, only the road itself is drawn.
              if (uDeck > 0.0 && inside < 0.0 && edge.z - uGround > ${SHEET_UP.toFixed(3)}) discard;
              // Lane lines are measured from the road's left edge, so they stay with a side road as it slides away.
              float lanePos = (x - edge.x) / uLaneWidth;
              // Which line this is, counted across the corridor, so each keeps its own wear and wobble as lanes come and go.
              float line = floor(lanePos + 0.5) + floor(edge.x / uLaneWidth + 0.25);
              float toLine = abs((fract(lanePos + 0.5) - 0.5) * uLaneWidth - mkWobble(D, line));
              float dash = mkDash(D, x, line);
              // Approaching a fork, the line you may not cross turns solid and grows a hatched wedge.
              float toGore = abs(x - uGore.x);
              float nearing = clamp((D - (uGore.y - 220.0)) / 220.0, 0.0, 1.0) * step(D, uGore.y) * (1.0 - uAux);
              dash = max(dash, step(toGore, 0.25 * uLaneWidth) * step(0.001, nearing));
              float lane = (1.0 - smoothstep(0.07, 0.07 + soft, toLine)) * dash * smoothstep(0.5, 0.9, inside);
              lane *= mkWear(D, x, line, 1.0);
              // The edge lines wear more gently, and the hatched wedge more gently still, so a fork always reads.
              float edgeLine = x - edge.x < edge.y - x ? -101.0 : -202.0;
              float border = (1.0 - smoothstep(0.07, 0.07 + soft, abs(inside - 0.22 - mkWobble(D, edgeLine)))) * mkWear(D, x, edgeLine, 0.7);
              float wedge = step(toGore, nearing * nearing * 0.3125 * uLaneWidth) * step(0.001, nearing) * step(fract((D + toGore * 2.0) / 3.0), 0.55) * mkWear(D, x, 77.0, 0.45);
              // A road coming in to merge has its nearest lane hatched, and the line beyond it solid, until the
              // merge opens. (Narrower hatching would hide behind the barrier from the rider's low viewpoint.)
              // They wear as gently as the fork's wedge and the edge lines, so a closed seam always reads.
              float nearIn = uSeam.x < 0.0 ? x - edge.x : edge.y - x;
              float closed = uAux * abs(uSeam.x) * step(D, uSeam.y);
              float hatch = closed * step(nearIn, uLaneWidth - 0.3) * step(fract((D + nearIn * 2.0) / 3.0), 0.55) * mkWear(D, x, 78.0, 0.45);
              float frame = closed * (1.0 - smoothstep(0.07, 0.07 + soft, abs(nearIn - uLaneWidth))) * mkWear(D, x, -303.0, 0.7);
              diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.8, 0.77, 0.68), max(max(lane, wedge), max(hatch, frame)));
              diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.95, 0.7, 0.15), border * onRoad);
              diffuseColor.rgb *= mix(0.2, 1.0, onRoad);
            }`)
          .replace('#include <opaque_fragment>', `
            if (uWet > 0.0) {
              vec2 roadXZ = vec2(vRoadWorld.x, vRoadWorld.z - uRoadDist);
              vec2 muv = vMirror.xy / vMirror.w * 0.5 + 0.5;
              // The ripple is broad and gentle: fine ripples strobe as the road rushes past.
              float ripple = wetNoise(roadXZ * 0.45) - 0.5;
              muv.x += ripple * 0.006;
              vec3 refl = vec3(0.0);
              float total = 0.0;
              // A fixed dither (it never changes frame to frame) hides the steps between samples.
              float jitter = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
              for (int i = 0; i < 8; i++) {
                float k = float(i) + jitter;
                float w = 1.0 - k * 0.11;
                refl += texture2D(tMirror, muv + vec2(0.0, k * 0.009)).rgb * w;
                total += w;
              }
              refl /= total;
              float facing = clamp(dot(normalize(vNormal), normalize(vViewPosition)), 0.0, 1.0);
              float fresnel = 0.06 + 0.94 * pow(1.0 - facing, 2.2);
              float puddle = mix(0.35, 1.0, smoothstep(0.38, 0.62, wetNoise(roadXZ * 0.11) * 0.7 + wetNoise(roadXZ * 0.37) * 0.3));
              outgoingLight += refl * fresnel * puddle * uWet * mix(0.25, 1.0, onRoad);
              // The headlights' glare on the wet road, stretched towards you (headlights.ts).
              outgoingLight += hlWet * (0.6 + puddle) * uWet * onRoad * 0.5;
              // The low sun's (or moon's) streak down the wet road, under it on the screen, broadening and
              // breaking up towards you (src/render/sky.ts). Skipped while the sky is off.
              if (uSkyStreak.a > 0.0) {
                vec3 sv = -vViewPosition;
                float fx = sv.x / max(-sv.z, 0.05);
                float sx = uSkyLightView.x / max(-uSkyLightView.z, 0.05);
                float farK = smoothstep(4.0, 170.0, -sv.z);
                float sw = mix(0.075, 0.022, farK);
                float sd = (fx - sx) / sw;
                float shimmer = 0.55 + 0.9 * wetNoise(vec2(roadXZ.x * 0.9, roadXZ.y * 0.08));
                float streak = exp(-sd * sd) * (0.3 + 0.7 * farK) * shimmer;
                outgoingLight += uSkyStreak.rgb * uSkyStreak.a * streak * fresnel * puddle * uWet * onRoad * 0.55;
              }
            }
            // The road you are on is a sheet as wide as the corridor, and the road on it is often narrower. Off
            // the road the sheet is the ground beyond the barriers: its colour, with no light, shine or
            // reflection on it, or it reads as a blank road beside yours once the sky is bright.
            if (uAux < 0.5) outgoingLight = mix(uShoulder, outgoingLight, onRoad);
            #include <opaque_fragment>`);
        if (asphaltGradient) {
          // The colour and bump maps share a texture and UVs. Use neighbouring pixels'
          // unpainted heights instead of three more reads. Take derivatives before the
          // road-edge discards, so adjacent pixels still participate at forks and ramps.
          shader.fragmentShader = shader.fragmentShader
            .replace('#include <map_fragment>', `#include <map_fragment>
              float asphaltHeight = bumpScale * sampledDiffuseColor.r;
              vec2 asphaltSlope = vec2(dFdx(asphaltHeight), dFdy(asphaltHeight));`)
            .replace('#include <normal_fragment_maps>',
              'normal = perturbNormalArb(-vViewPosition, normal, asphaltSlope, faceDirection);');
        }
      };
      // Side roads drift outward, and the branch you did not take bends right out of the corridor
      // (curveAway.ts), so their surface is cut from a sheet wide enough to reach beyond the near towers.
      const roadWidth = main ? fullWidth : fullWidth * 3 + AWAY_CLEAR * 2 + 10;
      const cols = Math.ceil(roadWidth / ACROSS);
      const roadGeo = new THREE.PlaneGeometry(roadWidth, this.roadLength, cols, ALONG);
      const road = new THREE.Mesh(roadGeo, roadMat);
      road.name = main ? 'road (yours)' : 'road (side)';
      road.layers.set(NO_REFLECT);
      road.rotation.x = -Math.PI / 2;
      road.position.z = roadZ;
      meshes.push(road);
      let sheet: Sheet | undefined;
      if (!main) {
        const index = roadGeo.getIndex()!;
        const all = (index.array as Uint16Array | Uint32Array).slice();
        // (Lying flat, the sheet's own y runs along the road: its first row is the furthest back.)
        sheet = {
          geometry: roadGeo, all, kept: index, cols, rows: ALONG, width: roadWidth,
          z0: roadZ - this.roadLength / 2, rowStep: this.roadLength / ALONG,
        };
      }

      // Barriers with a neon strip and its wash of light each side, built on the centre line and pushed out to the
      // edges by their shaders: the same on your road and a side road (edgeParts).
      for (const side of [-1, 1] as const) {
        meshes.push(...edgeParts({
          side, main, barrierGeo, stripGeo, glowTex: this.glowTex, roadLength: this.roadLength, along: ALONG, roadZ,
          color: side < 0 ? live.edgeLeft.color : live.edgeRight.color,
          tint: (target, src, k) => tints.add(target, src, k),
          follow: followEdge,
        }));
      }
      // The end of the barrier along a merge's seam: the same barrier and strip, moved to whichever side the seam is on.
      let seamEnd: Strip['seamEnd'];
      if (main) {
        seamEnd = {
          barrier: new THREE.Mesh(barrierGeo, followEdge(new THREE.MeshStandardMaterial({ color: 0x2a2833, roughness: 0.8 }), 0, { seam: 'end' })),
          strip: new THREE.Mesh(stripGeo, followEdge(new THREE.MeshBasicMaterial({ color: 0xffffff }), 0, { dashed: true, seam: 'end' })),
        };
        seamEnd.barrier.position.set(0, 0.5, roadZ);
        seamEnd.barrier.name = 'seam end barrier';
        seamEnd.strip.name = 'seam end neon strip';
        seamEnd.strip.position.set(0, 0.8, roadZ);
        meshes.push(seamEnd.barrier, seamEnd.strip);
      }
      for (const m of meshes) {
        m.frustumCulled = false;
        // Your road, its barriers and their glow are cut away over an open drawbridge's bascule (roadCut in bend.ts).
        if (main) cutWithRoad(m.material as THREE.Material);
        this.group.add(m);
      }
      // Its deck: hidden until a stretch of it is off the ground. Below the road, so left out of the reflection.
      const deck = buildDeck({
        look: this.deckLook, edges, edgeGlsl: EDGE_GLSL, riverGround: this.riverGround,
        roadGeo, roadZ, structureGeo: deckGeo, mainEdges: main ? undefined : mainEdges, seam, seamEnd: SEAM_END,
      });
      if (main) mainEdges = edges;
      deck.soffit.name = `deck soffit${main ? '' : ' (side)'}`;
      deck.structure.name = `deck structure${main ? '' : ' (side)'}`;
      for (const m of [deck.soffit, deck.structure]) {
        m.layers.set(NO_REFLECT);
        this.group.add(m);
      }
      return { data, edges, seam, meshes, seamEnd, sheet, deck };
    };
    this.strips = [buildStrip(true), ...Array.from({ length: SIDE_ROADS }, () => buildStrip(false))];

    // Streetlights: bright lamp heads and painted pools of light. Only a few
    // real lights exist, and they hop between the nearest lamps.
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x30303a, roughness: 0.6, metalness: 0.6 });
    const poleGeo = new THREE.CylinderGeometry(0.09, 0.13, LAMP_HEIGHT, 6);
    const armGeo = new THREE.BoxGeometry(3.2, 0.12, 0.12);
    const headGeo = new THREE.BoxGeometry(1.1, 0.12, 0.34);
    const sodium = live.sodium.color;
    const headMat = new THREE.MeshBasicMaterial({ color: sodium.clone().multiplyScalar(4) });
    const haloMat = new THREE.SpriteMaterial({
      map: this.glowTex,
      color: sodium.clone().multiplyScalar(0.55),
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      transparent: true,
    });
    const pierGeo = new THREE.BoxGeometry(1, 1, 1);
    pierGeo.translate(0, -0.5, 0);
    const pierMat = new THREE.MeshStandardMaterial({ color: 0x24222b, roughness: 0.9 });
    // The poles (each with its arm) and the heads, every lamp's at once: one instanced draw a side for each (question
    // 676, Ed, 2026-12-15: "Yes, ≤1 shade is fine"; they were a draw each, about 32 a pass). Each lamp's post keeps its
    // place, lean and visibility as before (dressLamp, updateLamp), and `lampsToInstances` copies them each frame; a
    // head's colour (its brightness, a dead lamp's dark glass) is its instance's colour. Lamp i is instance i.
    this.lampPoles = [-1, 1].map((side) => {
      const pole = poleGeo.clone().translate(0, LAMP_HEIGHT / 2, 0);
      const arm = armGeo.clone().translate(-side * 1.5, LAMP_HEIGHT, 0);
      const mesh = new THREE.InstancedMesh(mergeGeometries([pole, arm], false)!, poleMat, LAMP_COUNT);
      pole.dispose();
      arm.dispose();
      return mesh;
    });
    this.lampHeads = [-1, 1].map((side) => {
      const mat = new THREE.MeshBasicMaterial({ color: 0xffffff });
      const mesh = new THREE.InstancedMesh(headGeo.clone().translate(-side * 2.9, LAMP_HEIGHT - 0.1, 0), mat, LAMP_COUNT);
      mesh.setColorAt(0, new THREE.Color(0, 0, 0));
      return mesh;
    });
    for (const mesh of [...this.lampPoles, ...this.lampHeads]) {
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      if (mesh.instanceColor) mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
      for (let i = 0; i < LAMP_COUNT; i++) mesh.setMatrixAt(i, LAMP_HIDDEN);
      // (each instance stands where its lamp does: nothing to cull by the mesh's own place)
      mesh.frustumCulled = false;
      mesh.name = 'street lamps (instanced)';
      fadeNearCamera(mesh, LAMP_NEAR_REACH);
      fadeFromFarMist(mesh);
      this.group.add(mesh);
    }
    for (let i = 0; i < LAMP_COUNT; i++) {
      const pair = new THREE.Group();
      const parts: LampPart[] = [];
      for (const side of [-1, 1]) {
        const x = side * (this.roadHalfWidth + 0.7);
        const post = new THREE.Group();
        post.position.x = x;
        // (the pole, its arm and the head are drawn instanced, above: the head's material is kept for its colour)
        const head = { material: headMat.clone(), position: new THREE.Vector3(-side * 2.9, LAMP_HEIGHT - 0.1, 0) };
        const halo = new THREE.Sprite(haloMat.clone());
        halo.position.copy(head.position);
        halo.scale.setScalar(5);
        post.add(halo);
        // The camera follows the bikes to the edge lanes, beside the lamps: a lamp it comes close to dissolves, as the
        // obstacles do (nearFade in bend.ts), but from three times as far, as a pole is off the edge of the screen before it
        // comes within the obstacles' distance. Its pool of light on the road stays.
        fadeNearCamera(post, LAMP_NEAR_REACH);
        const pool = makeGroundGlow(this.glowTex, sodium.getHex(), 11, 18, 0.26, 6);
        pool.position.set(x - side * 3.4, SURFACES.lampPool.lift, 0);
        post.name = 'street lamp';
        pool.name = 'lamp pool';
        pair.add(post, pool);
        const poolMat = pool.material as THREE.MeshBasicMaterial;
        parts.push({
          side, post, pool, head: head.material, halo: halo.material, poolMat,
          colors: {
            head: tints.add(new THREE.Color(), sodium, 4),
            halo: tints.add(new THREE.Color(), sodium, 0.55),
            pool: tints.add(new THREE.Color(), sodium, 0.26),
          },
        });
      }
      this.lampParts.push(parts);
      // A pier under the road, for when it is up in the air.
      const pier = new THREE.Mesh(pierGeo, pierMat);
      pier.visible = false;
      pair.add(pier);
      this.piers.push(pier);
      {
      }
      // Recycled a little beyond the fog's far edge: it comes out of the mist instead of popping in (bend.ts).
      fadeFromFarMist(pair);
      this.lamps.push(pair);
      this.lampPlace.push({ ...newLampPlace([-(this.roadHalfWidth + 0.7), this.roadHalfWidth + 0.7]), glow: 1 });
      this.group.add(pair);
    }
    for (let i = 0; i < STREET_LIGHTS; i++) {
      const light = new THREE.PointLight(sodium.getHex(), 0, 46, 1.6);
      tints.add(light.color, sodium);
      this.streetLights.push(light);
      this.group.add(light);
    }

    const cableGeo = new THREE.BoxGeometry(1, 1, 1);

    // The city: towers in three layers either side (city.ts), dressed with the shop signs and screens.
    const boxGeo = new THREE.BoxGeometry(1, 1, 1);
    boxGeo.translate(0, 0.5, 0);
    const signGeo = new THREE.PlaneGeometry(1, 1);
    const signs = makeSigns();
    this.signs = signs;
    // The city is a backdrop: its signs are kept well under the brightness of the bikes and the things on the road.
    for (const sign of [...signs.tall, ...signs.wide]) sign.material.color.multiplyScalar(0.5);
    for (const sign of signs.road) sign.material.color.multiplyScalar(0.7);
    const neonMats = live.neon.map((c) => {
      const m = new THREE.MeshBasicMaterial({ color: c.color.clone().multiplyScalar(0.75) });
      tints.add(m.color, c.color, 0.75);
      return m;
    });
    const mastMat = new THREE.MeshBasicMaterial({ color: 0x0c0a12 });
    const r = makeRng(99);
    this.city = new City(this.roadHalfWidth, signs, signGeo);
    this.city.group.name = 'city';
    this.group.add(this.city.group);
    // The crumbled starts of joining roads in the open (curveAway.ts): built when one is planned, out of the far mist as the roads are.
    const stubMat = quietly(() => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88, metalness: 0.15 }));
    for (let i = 0; i < 2; i++) {
      const mesh = new THREE.Mesh(new THREE.BufferGeometry(), stubMat);
      mesh.visible = false;
      mesh.frustumCulled = false;
      mesh.name = 'crumbled start';
      fadeFromFarMist(mesh);
      this.group.add(mesh);
      this.stubs.push({ mesh, key: '' });
    }

    // Overhead sign gantries.
    const steel = new THREE.MeshStandardMaterial({ color: 0x23232b, roughness: 0.5, metalness: 0.7 });
    const tube = new THREE.MeshBasicMaterial({ color: live.edgeLeft.color.clone().multiplyScalar(1.05) });
    tints.add(tube.color, live.edgeLeft.color, 1.05);
    const span = this.roadHalfWidth * 2 + 2.4;
    for (let i = 0; i < GANTRY_COUNT; i++) {
      const g = new THREE.Group();
      for (const side of [-1, 1]) {
        const post = new THREE.Mesh(boxGeo, steel);
        post.scale.set(0.5, GANTRY_HEIGHT, 0.5);
        post.position.x = side * span / 2;
        g.add(post);
      }
      const beam = new THREE.Mesh(new THREE.BoxGeometry(span, 0.9, 0.6), steel);
      beam.position.y = GANTRY_HEIGHT;
      const gantryTube = tube.clone();
      const light = new THREE.Mesh(new THREE.BoxGeometry(span - 1, 0.08, 0.08), gantryTube);
      light.position.set(0, GANTRY_HEIGHT - 0.5, 0.3);
      g.add(beam, light);
      const boards: THREE.Mesh[] = [];
      for (let lane = 0; lane < laneCount; lane++) {
        if (!chance(r, 0.3)) continue;
        const roadSign = pick(r, signs.road);
        const board = new THREE.Mesh(signGeo, roadSign.material);
        board.scale.set(Math.min(t.laneWidth * 0.92, 1.5 * roadSign.aspect), 1.5, 1);
        board.position.set((lane - (laneCount - 1) / 2) * t.laneWidth, GANTRY_HEIGHT + 1.3, 0.32);
        g.add(board);
        boards.push(board);
      }
      // Its steel is one mesh (the boards come and go one by one, so they stay apart).
      new Batch(g, meshesUnder(g, boards)).show(true);
      // Its posts and beam dissolve close to the camera too, should it pass near them (nearFade in bend.ts).
      fadeNearCamera(g);
      fadeFromFarMist(g);
      this.gantryParts.push({ boards, tube: gantryTube, tubeColor: tints.add(new THREE.Color(), live.edgeLeft.color, 1.05) });
      g.name = 'gantry';
      this.gantries.push(g);
      this.group.add(g);
    }

    // Footbridges high over the road, strung with cables, each with a big neon sign.
    for (let i = 0; i < 2; i++) {
      const g = new THREE.Group();
      const reach = span / 2 + 9;
      const deck = new THREE.Mesh(new THREE.BoxGeometry(reach * 2, 1.0, 3.6), steel);
      deck.position.y = BRIDGE_HEIGHT;
      g.add(deck);
      for (const z of [-1.7, 1.7]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(reach * 2, 0.12, 0.12), pick(r, neonMats));
        rail.position.set(0, BRIDGE_HEIGHT + 1.5, z);
        g.add(rail);
      }
      const under = new THREE.Mesh(new THREE.BoxGeometry(reach * 2 - 2, 0.1, 0.3), tube);
      under.position.set(0, BRIDGE_HEIGHT - 0.56, 0);
      g.add(under);
      for (const side of [-1, 1]) {
        const tower = new THREE.Mesh(boxGeo, steel);
        tower.scale.set(2.4, BRIDGE_HEIGHT + 6, 3.8);
        tower.position.x = side * (reach - 1.2);
        g.add(tower);
      }
      const sign = pick(r, signs.wide);
      // Its own copy of the sign's material (the same picture), as it comes out of the far mist and the towers' signs do not.
      const board = new THREE.Mesh(signGeo, sign.material.clone());
      board.scale.set(4.2 * sign.aspect, 4.2, 1);
      board.position.set(range(r, -4, 4), BRIDGE_HEIGHT + 3.3, 1.9);
      g.add(board);
      // Cables sagging underneath.
      for (let c = 0; c < 5; c++) {
        const from = range(r, -reach + 3, -2);
        const to = range(r, 2, reach - 3);
        const sag = range(r, 2, 6);
        const z = range(r, -1.6, 1.6);
        const steps = 8;
        for (let k = 0; k < steps; k++) {
          const u1 = k / steps;
          const u2 = (k + 1) / steps;
          const at = (u: number) => [from + (to - from) * u, BRIDGE_HEIGHT - 0.5 - sag * (1 - (u * 2 - 1) * (u * 2 - 1))];
          const [x1, y1] = at(u1);
          const [x2, y2] = at(u2);
          const cable = new THREE.Mesh(cableGeo, mastMat);
          cable.scale.set(Math.hypot(x2 - x1, y2 - y1), 0.09, 0.09);
          cable.position.set((x1 + x2) / 2, (y1 + y2) / 2, z);
          cable.rotation.z = Math.atan2(y2 - y1, x2 - x1);
          g.add(cable);
        }
      }
      // The deck, towers and forty cable segments: one mesh per material.
      new Batch(g, meshesUnder(g)).show(true);
      fadeFromFarMist(g);
      g.name = 'footbridge';
      this.skybridges.push(g);
      this.group.add(g);
    }

    // Sky glow on the horizon: each palette's sky, blended in OKLab from one to the next as the palette drifts.
    const skies = skyTextures();
    this.sky = new THREE.MeshBasicMaterial({ map: skies.get(paletteBlend().from.id)!, fog: false, depthWrite: false });
    const skyMix = this.skyMix;
    // While nothing is blending the sky draws with the plain material, exactly as before the drift; the
    // blend has a material of its own (made the first time, quietly), swapped in only while it is needed.
    this.skyBlend = quietly(() => this.sky.clone());
    this.skyBlend.onBeforeCompile = (shader) => {
      applyBend(shader);
      Object.assign(shader.uniforms, skyMix);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>\nuniform sampler2D tSkyB;\nuniform float uSkyW;\n${OKLAB_GLSL}`)
        .replace('#include <map_fragment>', `#include <map_fragment>
          if (uSkyW > 0.0) diffuseColor.rgb = mixOklab(diffuseColor.rgb, texture2D(tSkyB, vMapUv).rgb, uSkyW);`);
    };
    const sky = new THREE.Mesh(new THREE.PlaneGeometry(1600, 420), this.sky);
    sky.name = 'sky';
    this.skyMesh = sky;
    sky.position.set(0, 190, -520);
    sky.renderOrder = -10;
    this.group.add(sky);

    // River crossings: made last (and quietly), hidden until one is in view.
    this.waterSky.tSkyA.value = this.sky.map;
    this.rivers = new Rivers(this.roadHalfWidth, tints, this.wet, this.roadTex, this.waterSky);
    for (const o of this.rivers.noReflect) o.layers.set(NO_REFLECT);
    this.rivers.setUnderLayer(NO_REFLECT);
    this.rivers.group.name = 'river';
    this.group.add(this.rivers.group);
  }

  /**
   * What is swapped in only now and then, for compiling and uploading early (View.warmUp): the sky's blend,
   * drawn while the palette drifts from one sky to the next, and every palette's sky picture.
   */
  warmUpSamples(): THREE.Object3D[] {
    const stub = new THREE.BufferGeometry();
    stub.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0], 3));
    stub.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1], 3));
    stub.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1], 2));
    return [new THREE.Mesh(this.skyMesh.geometry, this.skyBlend), ...this.city.warmUpSamples(), ...this.rivers.warmUpSamples(stub)];
  }

  /** Every palette's sky picture (see warmUpSamples). */
  warmUpTextures(): THREE.Texture[] {
    return [...skyTextures().values()];
  }

  /**
   * Set one pair of streetlights up as item `item` along the road: each lamp's
   * lean, height and glow, or gone altogether. Returns how bright the pair is
   * overall (0 to 1), for the real light that visits it.
   */
  private dressLamp(parts: LampPart[], item: number, uneven: number, time: number): number {
    let total = 0;
    for (const p of parts) {
      const lamp = lampLook(item, p.side, uneven);
      const glow = lampGlow(item, p.side, uneven, time);
      total += glow / parts.length;
      p.post.visible = !lamp.missing;
      p.post.position.set(p.post.position.x, -lamp.sink, lamp.stagger);
      p.post.rotation.set(lamp.tilt, lamp.swing, lamp.lean);
      p.pool.position.z = lamp.stagger;
      p.pool.visible = glow > 0;
      // A dead lamp's head is dark glass, not black.
      p.head.color.copy(p.colors.head).multiplyScalar(0.04 + 0.96 * glow);
      p.halo.color.copy(p.colors.halo).multiplyScalar(glow);
      p.poolMat.color.copy(p.colors.pool).multiplyScalar(glow);
    }
    return total;
  }

  /** Lamp i's two posts as instances i of the instanced poles and heads: where each stands (its pair's place and its own), or hidden. */
  private lampToInstances(i: number): void {
    const pair = this.lamps[i];
    pair.updateMatrix();
    for (const part of this.lampParts[i]) {
      const j = part.side < 0 ? 0 : 1;
      const pole = this.lampPoles[j];
      const head = this.lampHeads[j];
      if (!pair.visible || !part.post.visible) {
        pole.setMatrixAt(i, LAMP_HIDDEN);
        head.setMatrixAt(i, LAMP_HIDDEN);
      } else {
        part.post.updateMatrix();
        lampM.multiplyMatrices(pair.matrix, part.post.matrix);
        pole.setMatrixAt(i, lampM);
        head.setMatrixAt(i, lampM);
        head.setColorAt(i, part.head.color);
      }
      pole.instanceMatrix.needsUpdate = true;
      head.instanceMatrix.needsUpdate = true;
      if (head.instanceColor) head.instanceColor.needsUpdate = true;
    }
  }

  /** Set one gantry up as item `item`: which of its signs are up, whether its light works, now and then not there at all. */
  private dressGantry(index: number, item: number, uneven: number, time: number): void {
    const g = this.gantries[index];
    const parts = this.gantryParts[index];
    g.visible = itemHash(item, 20) >= 0.06 * uneven;
    g.rotation.y = itemSigned(item, 21) * 0.012 * uneven;
    parts.boards.forEach((board, k) => (board.visible = itemHash(item * 16 + k, 22) >= 0.3 * uneven));
    parts.tube.color.copy(parts.tubeColor).multiplyScalar(Math.max(0.05, lampGlow(item, 0, uneven, time)));
  }

  /** Free everything this world made (used when the road is rebuilt). */
  dispose(): void {
    this.group.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.geometry) mesh.geometry.dispose();
      const mats = Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : [];
      for (const m of mats) {
        const map = (m as THREE.MeshBasicMaterial).map;
        if (map && map !== this.glowTex && ![...skyTextures().values()].includes(map)) map.dispose();
        m.dispose();
      }
    });
    this.skyBlend.dispose();
    this.group.removeFromParent();
  }

  /** Whether any of a ribbon's road in view is off the ground (`here` is the bikes' height above it). */
  private offGround(strip: Strip, here: number): boolean {
    const fromHalf = THREE.DataUtils.fromHalfFloat;
    const data = strip.data;
    for (let o = 0; o < data.length; o += 4) if (data[o + 3] !== 0 && fromHalf(data[o + 2]) + here > 1) return true;
    return false;
  }

  /** Fill in one ribbon's samples for the stretch in view. `at` says what the road is doing D metres along. */
  private bake(
    strip: Strip,
    dist: number,
    at: (D: number) => EdgeSample | null,
  ): number {
    const centre = (this.laneCount - 1) / 2 + this.laneOrigin;
    const half = THREE.DataUtils.toHalfFloat;
    let drawn = 0;
    for (let i = 0; i < EDGE_SAMPLES; i++) {
      const D = dist - EDGE_BEHIND + (i / (EDGE_SAMPLES - 1)) * EDGE_SPAN;
      const r = at(D);
      const o = i * 4;
      if (r) drawn++;
      strip.data[o] = half(r ? (r.left - 0.5 - centre) * this.t.laneWidth + r.drift : 0);
      strip.data[o + 1] = half(r ? (r.right + 0.5 - centre) * this.t.laneWidth + r.drift : 0);
      strip.data[o + 2] = half(r ? r.rise : 0);
      strip.data[o + 3] = half(r ? OPEN_CODE[r.open ?? 0] : 0);
    }
    // Where there is no road, hold the nearest road's edges and height, so a road starting or ending in mid-air
    // is not dragged down to the bikes' height in the blend between samples (edgeFill.ts).
    fillEdgeGaps(strip.data);
    strip.edges.tEdges.value.needsUpdate = true;
    strip.edges.uEdgeDist.value = dist;
    return drawn;
  }

  /**
   * The surface things on your road ride (rideSurface in bend.ts), from your road's samples as just baked, so the pools
   * of light lie on the road exactly as it is drawn; and over an open drawbridge, its hump (up the near leaf).
   */
  private bakeRide(main: Strip, dist: number, crossings: readonly Crossing[]): void {
    const { fromHalfFloat: fromHalf, toHalfFloat: half } = THREE.DataUtils;
    for (let i = 0; i < EDGE_SAMPLES; i++) {
      const rise = main.data[i * 4 + 2];
      if (!crossings.length) this.ride[i] = rise;
      else {
        const D = dist - EDGE_BEHIND + (i / (EDGE_SAMPLES - 1)) * EDGE_SPAN;
        this.ride[i] = half(fromHalf(rise) + humpY(D, crossings));
      }
    }
    this.rideTex.needsUpdate = true;
    rideSurface.tRide.value = this.rideTex;
    rideSurface.uRide.value.set(dist, EDGE_BEHIND, EDGE_SPAN);
  }

  /**
   * Where the lamps D metres along stand across the road: just outside the barriers of the road you are on, as its
   * samples were last baked (so as it is drawn), widened over any side road running right beside it at its height (a
   * fork's other branch before it parts, a road coming in to merge), and never further out than the corridor's edge.
   * Null where there is no road there (a broken deck's gap, or beyond the samples): the lamps stay where they were.
   */
  private lampSpan(dist: number, D: number): [number, number] | null {
    const read = (strip: Strip) => World.edgesAt(strip, dist, D);
    const main = read(this.strips[0]);
    if (!main) return null;
    let { left, right } = main;
    for (let pass = 0; pass < 2; pass++) {
      for (let s = 1; s < this.strips.length; s++) {
        const strip = this.strips[s];
        if (!strip.meshes[0].visible) continue;
        const r = read(strip);
        if (!r || Math.abs(r.rise - main.rise) > 1 || r.left > right + 0.8 || r.right < left - 0.8) continue;
        left = Math.min(left, r.left);
        right = Math.max(right, r.right);
      }
    }
    const edge = this.roadHalfWidth + 0.7;
    return [Math.max(-edge, left - LAMP_OUT), Math.min(edge, right + LAMP_OUT)];
  }

  /** A strip's edges and height D metres along, read as its shaders do (linear between texel centres); null where there is no road there. */
  private static edgesAt(strip: Strip, dist: number, D: number): { left: number; right: number; rise: number } | null {
    const fromHalf = THREE.DataUtils.fromHalfFloat;
    const t = ((D - dist + EDGE_BEHIND) / EDGE_SPAN) * EDGE_SAMPLES - 0.5;
    if (t < 0 || t > EDGE_SAMPLES - 1) return null;
    const i = Math.min(EDGE_SAMPLES - 2, Math.floor(t));
    const f = t - i;
    const at = (n: number) => fromHalf(strip.data[i * 4 + n]) * (1 - f) + fromHalf(strip.data[i * 4 + 4 + n]) * f;
    if (strip.data[i * 4 + 3] === 0 || strip.data[i * 4 + 7] === 0) return null;
    return { left: at(0), right: at(1), rise: at(2) };
  }

  /**
   * Whether a lamp post standing `x` across, its foot `y` (relative to the bikes), D metres along, still stands beside
   * a road as drawn now: at the lamp line of your road there (`target`, the place a lamp would be given now, its foot at
   * `targetY`), or just outside an edge of any road drawn there at its own height, and never on one.
   */
  private standsBeside(dist: number, D: number, x: number, y: number, target: number | null, targetY: number): boolean {
    if (target !== null && Math.abs(x - target) < STAND_SLACK && Math.abs(y - targetY) < STAND_SLACK) return true;
    let beside = false;
    for (const strip of this.strips) {
      if (!strip.meshes[0].visible) continue;
      const r = World.edgesAt(strip, dist, D);
      if (!r || Math.abs(r.rise - y) > STAND_SLACK) continue;
      if (x > r.left && x < r.right) return false;
      if (Math.abs(x - (r.left - LAMP_OUT)) < STAND_SLACK || Math.abs(x - (r.right + LAMP_OUT)) < STAND_SLACK) beside = true;
    }
    return beside;
  }

  /**
   * Your road's barriers D metres along, as its samples were last baked (so as drawn): where each one's inner face is
   * across (metres; the barrier is BARRIER.width thick beyond it), or null on a side with none (a fork open on that
   * side). Null where there is no road there, or beyond the samples. For the sparks (sparkFloor.ts); changes nothing.
   */
  barriersAt(D: number): { left: number | null; right: number | null } | null {
    const strip = this.strips[0];
    if (!strip) return null;
    const fromHalf = THREE.DataUtils.fromHalfFloat;
    const t = ((D - strip.edges.uEdgeDist.value + EDGE_BEHIND) / EDGE_SPAN) * EDGE_SAMPLES - 0.5;
    if (t < 0 || t > EDGE_SAMPLES - 1) return null;
    const i = Math.min(EDGE_SAMPLES - 2, Math.floor(t));
    const f = t - i;
    const data = strip.data;
    if (data[i * 4 + 3] === 0 || data[i * 4 + 7] === 0) return null;
    const at = (n: number) => fromHalf(data[i * 4 + n]) * (1 - f) + fromHalf(data[i * 4 + 4 + n]) * f;
    // Which barriers stand there, as the shader decides (OPEN_CODE): from the nearer sample.
    const open = fromHalf(data[(f < 0.5 ? i : i + 1) * 4 + 3]);
    const near = (code: number) => Math.abs(open - code) < 0.04;
    return { left: near(0.9) || near(0.7) ? null : at(0), right: near(0.8) || near(0.7) ? null : at(1) };
  }

  /**
   * Leave out of a side road's sheet the cells that lie wholly off the road, where its shader would throw
   * every pixel away (it keeps a pixel only where the road exists and the pixel is between its edges).
   * A cell is kept if, anywhere along the stretch of edge samples its pixels can read (with two samples
   * to spare each side), the road could reach within half a metre of it. The samples where there is no
   * road count too (holding the nearest road's edges, edgeFill.ts), because the shader's reads blend them in. So only cells whose pixels would all
   * be thrown away are left out.
   */
  private trimSheet(strip: Strip, dist: number): void {
    const sheet = strip.sheet;
    if (!sheet) return;
    const { all, kept, cols, rows, width } = sheet;
    const out = kept.array as Uint16Array | Uint32Array;
    const fromHalf = THREE.DataUtils.fromHalfFloat;
    const data = strip.data;
    const PAD = 0.5;
    // Which edge sample a distance D reads, as the shader does: u = (D - dist + EDGE_BEHIND) / EDGE_SPAN, on EDGE_SAMPLES texels.
    const sampleAt = (D: number) => ((D - dist + EDGE_BEHIND) / EDGE_SPAN) * EDGE_SAMPLES - 0.5;
    let n = 0;
    for (let iy = 0; iy < rows; iy++) {
      // The cell's two rows: world z, and so how far along the road they are (D = dist - z).
      const zA = sheet.z0 + iy * sheet.rowStep;
      const zB = zA + sheet.rowStep;
      const lo = Math.max(0, Math.floor(sampleAt(dist - zB)) - 2);
      const hi = Math.min(EDGE_SAMPLES - 1, Math.ceil(sampleAt(dist - zA)) + 2);
      let left = Infinity;
      let right = -Infinity;
      let exists = false;
      for (let i = lo; i <= hi; i++) {
        const o = i * 4;
        if (data[o + 3] !== 0) exists = true;
        const l = fromHalf(data[o]);
        const r = fromHalf(data[o + 1]);
        if (l < left) left = l;
        if (r > right) right = r;
      }
      if (!exists) continue;
      for (let ix = 0; ix < cols; ix++) {
        const x0 = -width / 2 + (ix / cols) * width;
        const x1 = -width / 2 + ((ix + 1) / cols) * width;
        if (x1 < left - PAD || x0 > right + PAD) continue;
        const c = (iy * cols + ix) * 6;
        for (let k = 0; k < 6; k++) out[n++] = all[c + k];
      }
    }
    kept.needsUpdate = true;
    sheet.geometry.setDrawRange(0, n);
  }

  /** The streetlights as drawn last frame: per pair, its item, D along the road, and each post's x and height (null when not shown). */
  lampReport(): { item: number; D: number; posts: ({ x: number; y: number } | null)[] }[] {
    return this.lamps.map((pair, i) => ({
      item: this.lampPlace[i].item,
      D: this.lampDist - pair.position.z,
      posts: this.lampParts[i].map((p) => (pair.visible && p.post.visible ? { x: p.post.position.x, y: this.lampHere + pair.position.y + p.post.position.y } : null)),
    }));
  }
  private lampDist = 0;
  private lampHere = 0;

  /** Lane number of the leftmost lane of the corridor (set by the view for each run). */
  laneOrigin = 0;
  /**
   * The stretches where a split's two halves start curving apart at the split itself (the strip with arches: Ed,
   * 2026-12-11, "at splits each half starts curving apart immediately"), or null: set by the View.
   */
  quickSplits: readonly { from: number; to: number }[] | null = null;
  /** metres the branch in view runs on beside yours before it bends away: AWAY_START, or 0 in quickSplits */
  private awayStart = AWAY_START;

  /**
   * The branch you did not take bends away and ends behind the towers (curveAway.ts). Before the fork, lining up
   * for the other branch swaps which branch that is; the bend glides across, as the furniture does, so nothing
   * jumps. `w` is how far it has gone towards the right-hand branch being yours (0 left, 1 right).
   */
  private awayGlide: { d: number; w: number } | null = null;
  private lastAwayUpdate = -1;
  /**
   * For the fork whose branches are in view: which branch is yours, how much of its bend each branch is
   * making (1 for the one you did not take, once any glide is over) and how far sideways each has to go.
   */
  /** Your road as drawn this frame (planAway), which awayShift judges joining roads against. */
  private roadNow: readonly RoadSegment[] = [];
  private leaving: {
    d: number;
    mine: 'left' | 'right';
    share: Record<'left' | 'right', number>;
    reach: Record<'left' | 'right', number>;
    road: readonly RoadSegment[];
  } | null = null;

  /** Work out, for this frame, how the branches of the fork in view bend away. */
  private planAway(view: { road: readonly RoadSegment[]; aux: readonly AuxRoad[] }, now: number, dist = -Infinity): void {
    const dt = this.lastAwayUpdate < 0 ? 0 : Math.min(0.1, Math.max(0, now - this.lastAwayUpdate));
    this.lastAwayUpdate = now;
    this.roadNow = view.road;
    let split: AuxRoad | undefined;
    for (const a of view.aux) if (a.kind === 'split' && (!split || a.d > split.d)) split = a;
    // (in quickSplits a split just taken stays the one in view until its other half is out of sight, though the next is
    // already planned: the splits come close together there, and the half not taken would vanish at once)
    if (this.quickSplits) {
      for (const a of view.aux) {
        if (a.kind === 'split' && a.d <= dist && dist < a.d + AWAY_END - AWAY_START && this.quickSplits.some((x) => a.d >= x.from && a.d < x.to)) split = a;
      }
    }
    if (!split) {
      this.awayGlide = null;
      this.leaving = null;
      return;
    }
    // The other branch is on this side of yours.
    const mine = split.side > 0 ? 'left' : 'right';
    const theirs = mine === 'left' ? 'right' : 'left';
    const target = mine === 'right' ? 1 : 0;
    let g = this.awayGlide;
    if (!g || g.d !== split.d) g = this.awayGlide = { d: split.d, w: target };
    g.w = target > g.w ? Math.min(target, g.w + dt / FURNITURE_GLIDE) : Math.max(target, g.w - dt / FURNITURE_GLIDE);
    // (a split in the strip with arches is a fixed Y: neither half's place depends on which the bikes are lined up for,
    // so nothing glides across when they change; Ed, 2026-12-12, "the upcoming track switches when I go across the
    // splitting lane")
    const quick = !!this.quickSplits?.some((x) => split!.d >= x.from && split!.d < x.to);
    const w = quick ? target : THREE.MathUtils.smoothstep(g.w, 0, 1);
    // How far each branch must go, from its widest (once its own joining road is in): the same whichever draws it.
    const centre = (this.laneCount - 1) / 2 + this.laneOrigin;
    const reachOf = (lanes: { left: number; right: number }, side: -1 | 1) =>
      awayDistance((lanes.left - 0.5 - centre) * this.t.laneWidth, (lanes.right + 0.5 - centre) * this.t.laneWidth, side, this.roadHalfWidth);
    const joinD = split.joined?.d;
    const yours = view.road.find((r) => r.d === joinD) ?? view.road[view.road.length - 1];
    const reach = { left: 0, right: 0 };
    reach[mine] = reachOf(yours, mine === 'left' ? -1 : 1);
    reach[theirs] = reachOf(split.joined ?? split, split.side);
    this.leaving = { d: split.d, mine, share: { left: w, right: 1 - w }, reach, road: view.road };
    this.awayStart = quick ? 0 : AWAY_START;
  }

  /**
   * Where each joining road comes from, by its identity (see `joinKey`), planned once when it first comes into reach
   * (curveAway.ts): its start out of sight, behind a tower's podium, inside a gate or (now and then, raised) a crumbled
   * end in the open, and its swing in from there. `near`: how far it must swing out to be clear of the corridor.
   */
  private joinPlans = new Map<string, JoinPlan & { near: number }>();
  private joinSeenAt = NaN;
  private joinKeep = new Set<string>();

  /** A joining road's identity, the same before and after its fork is taken and whichever branch is lined up for. */
  private static joinKey(a: AuxRoad): string {
    return `${a.d}|${a.side}|${a.level}|${a.left}`;
  }

  /**
   * Plan the joining roads new this frame. On the first frame (or after a jump along the road) every one starts JOIN_LEAD
   * before its merge, wherever that is; one that comes into reach while riding starts no nearer than IN_FROM ahead,
   * beyond the mist, so nothing of it, and none of the towers making way for it, appears in view (a road on another
   * level appearing whole, overhead: Ed, 2026-12-07, "overpass popped in"; one starting in the air: the same day).
   */
  private noteJoins(aux: readonly AuxRoad[], dist: number): void {
    const fresh = Number.isNaN(this.joinSeenAt) || Math.abs(dist - this.joinSeenAt) > 60;
    this.joinSeenAt = dist;
    const keep = this.joinKeep;
    keep.clear();
    for (const a of aux) {
      if (a.kind !== 'join') continue;
      const key = World.joinKey(a);
      keep.add(key);
      if (!this.joinPlans.has(key)) this.joinPlans.set(key, this.planJoinOf(a, fresh ? -Infinity : dist + IN_FROM));
    }
    for (const key of this.joinPlans.keys()) if (!keep.has(key)) this.joinPlans.delete(key);
  }

  /** A joining road's nearest and furthest edge (with its barriers) in its own line, outward from the corridor's centre. */
  private joinLine(a: AuxRoad): { near: number; far: number } {
    const centre = (this.laneCount - 1) / 2 + this.laneOrigin;
    // Out in its line it runs joinDrift's most beside where it merges.
    const out = joinDrift(1e4) * a.side;
    const left = (a.left - 0.5 - centre) * this.t.laneWidth + out - 1;
    const right = (a.right + 0.5 - centre) * this.t.laneWidth + out + 1;
    return a.side > 0 ? { near: left, far: right } : { near: -right, far: -left };
  }

  private planJoinOf(a: AuxRoad, notBefore: number): JoinPlan & { near: number } {
    const { near, far } = this.joinLine(a);
    // A road on the level its fork's road arrived on is in that road's lanes until the ramp branch has left them.
    const begin = a.fork && a.level === a.fork.level ? a.fork.d + RAMP_START + RAMP_LENGTH / 2 : -Infinity;
    const plan = planJoin({
      kind: joinKind(a.d, a.side, a.level),
      merge: a.d,
      earliest: Math.max(a.d - JOIN_LEAD, notBefore),
      begin,
      near,
      far,
      halfWidth: this.roadHalfWidth,
      towers: this.roadHalfWidth + 10,
      foot: (from, to, wide) => this.city.nearFoot(a.side, from, to, wide),
    });
    return { ...plan, near: this.roadHalfWidth + 1 - near };
  }

  /** Whether a joining road is the far side of a broken deck (it then starts beyond the landing, as ever: drops.ts). */
  private farSideOf(a: AuxRoad, drops: Drops): boolean {
    if (!a.fork || a.level !== a.fork.level) return false;
    const p = drops.get(a.fork.d);
    return !!p && p.morph > 0 && overDrop(a, p);
  }

  /**
   * How far sideways a joining road is drawn D metres along as it swings in from where it starts (its plan), or null
   * before its start (not drawn). 0 once it runs in its own line.
   */
  private inShift(a: AuxRoad, D: number, drops: Drops, plan = this.joinPlans.get(World.joinKey(a))): number | null {
    if (!plan || this.farSideOf(a, drops)) return 0;
    const x = D - plan.start;
    if (x < 0) return null;
    return inShare(x, plan.length) * plan.reach * a.side;
  }

  /** The city making room for the joining roads in view, reused each frame (City.setJoins). */
  private joinGaps = Array.from({ length: 4 }, () => ({ side: 0, from: 0, to: 0 }));
  private joinGates = Array.from({ length: 6 }, () => ({ index: 0, from: 0, wall: 0 }));
  private gapsNow: { side: number; from: number; to: number }[] = [];
  private gatesNow: { index: number; from: number; wall: number }[] = [];
  /** The crumbled starts: one mesh for each joining road that may need one at once, and which road it was built for. */
  private stubs: { mesh: THREE.Mesh; key: string }[] = [];

  /** Tell the city where the joining roads in view need room, and place their crumbled starts. */
  private placeJoins(inView: readonly AuxRoad[], dist: number, here: number, drops: Drops): void {
    this.gapsNow.length = 0;
    this.gatesNow.length = 0;
    let stub = 0;
    const centre = (this.laneCount - 1) / 2 + this.laneOrigin;
    for (const a of inView) {
      if (a.kind !== 'join') continue;
      const key = World.joinKey(a);
      const plan = this.joinPlans.get(key);
      if (!plan || this.farSideOf(a, drops)) continue;
      // Its start bent away with the branch you did not take: long out of sight.
      const away = this.awayShift(a, plan.start);
      if (away === null) continue;
      if (this.gapsNow.length < this.joinGaps.length) {
        const g = this.joinGaps[this.gapsNow.length];
        g.side = a.side;
        g.from = plan.clear[0];
        g.to = plan.clear[1];
        this.gapsNow.push(g);
      }
      if (plan.gate) {
        const index = gateIndex(a.side, a.level);
        if (!this.gatesNow.some((g) => g.index === index)) {
          const g = this.joinGates[this.gatesNow.length];
          g.index = index;
          g.from = plan.gate.from;
          g.wall = plan.gate.wall;
          this.gatesNow.push(g);
        }
      }
      if (plan.kind === 'crumbled' && stub < this.stubs.length) {
        const s = this.stubs[stub++];
        if (s.key !== key) {
          const width = (a.right - a.left + 1) * this.t.laneWidth + 1.4;
          const height = a.level * LEVEL_HEIGHT;
          const g = quietly(() => farStubGeometry(this.t.laneWidth, width, a.d, -width / 2, width / 2, height));
          if (s.mesh.geometry.getAttribute('position')) s.mesh.geometry.dispose();
          s.mesh.geometry = g ?? new THREE.BufferGeometry();
          s.key = key;
        }
        const x = ((a.left + a.right) / 2 - centre) * this.t.laneWidth + joinDrift(a.d - plan.start) * a.side + plan.reach * a.side + away;
        s.mesh.position.set(x, sideRoadElevation(a, plan.start, drops) - here, -(plan.start - dist));
        // Turned to the way the road heads as it leaves its start.
        s.mesh.rotation.y = Math.atan((2 * plan.reach * a.side) / plan.length);
        s.mesh.visible = true;
      }
    }
    for (let i = stub; i < this.stubs.length; i++) this.stubs[i].mesh.visible = false;
    this.city.setJoins(this.gapsNow, this.gatesNow);
  }

  /** How far one branch of the fork in view is drawn sideways D metres along, or null where it has gone out of sight. */
  private branchShift(branch: 'left' | 'right', D: number): number | null {
    const L = this.leaving!;
    const sign = branch === 'left' ? -1 : 1;
    const share = L.share[branch];
    // (a split in the strip with arches is a true Y: the two halves turn apart from the split itself and keep going)
    if (this.awayStart === 0) {
      const x = D - L.d;
      if (x <= 0) return 0;
      if (share > 0.5 && x >= AWAY_END - AWAY_START) return null;
      return share * yPart(x) * sign;
    }
    const x = D - L.d;
    if (x <= AWAY_START) return 0;
    if (share > 0.5 && awayGone(x)) return null;
    return share * L.reach[branch] * awayShare(x) * sign;
  }

  /**
   * In quickSplits (the strip with arches), how far apart sideways the two halves of the split in view are D metres
   * along (signed: the way the half not taken goes), going on growing as they head apart; 0 elsewhere. `splitSlope` is
   * how fast it grows there (metres a metre). The drawing shares it equally: each half turns away from the line they
   * came along and keeps its new heading, a true Y (view.ts splitBend; Ed, 2026-12-11).
   */
  /** where the split in view is (its d), or null */
  get splitD(): number | null {
    return this.leaving ? this.leaving.d : null;
  }
  splitApart(D: number): number {
    const L = this.leaving;
    if (!L || this.awayStart !== 0 || D <= L.d) return 0;
    const theirs = L.mine === 'left' ? 'right' : 'left';
    return L.share[theirs] * yPart(D - L.d) * (theirs === 'left' ? -1 : 1);
  }
  splitSlope(D: number): number {
    const L = this.leaving;
    if (!L || this.awayStart !== 0 || D <= L.d) return 0;
    const theirs = L.mine === 'left' ? 'right' : 'left';
    return L.share[theirs] * ySlope(D - L.d) * (theirs === 'left' ? -1 : 1);
  }

  /**
   * How far sideways side road `a` is drawn D metres along as it bends away, or null where it has gone
   * out of sight behind the towers. Things on the branch you did not take follow it (view.ts).
   */
  awayShift(a: AuxRoad, D: number): number | null {
    const b = awayBranch(a, D, this.roadNow, this.leaving, this.awayStart);
    return b === 'stay' ? 0 : b === 'gone' ? null : this.branchShift(b, D);
  }

  /**
   * Everything is drawn relative to the bikes, which stay at height zero: when
   * your road climbs, the ground and the other roads sink away beneath it.
   */
  /**
   * The stretches of road where something taller than a gantry stands (clearance.ts), set by the View from the rules'
   * obstacles each frame: no gantry or footbridge is drawn over one taller than it (Ed, 2026-12-08, question 525).
   */
  tall: readonly TallSpan[] = [];

  /**
   * Where a scenery mech may stand beside the road D metres along (roadside.ts), on `side` (-1 left, 1 right), its
   * centre `out` metres past the lamp line of the road as drawn there (within the next 400 m or so): its place relative to the bikes, or null where the roadside is taken
   * or not on the ground: a river crossing and its banks, a broken deck's edge, an open drawbridge, a fork's branches
   * bending away, a road joining or splitting on that side, a gantry or footbridge over the road, or a road up on a
   * level (scenery stands on the ground). Set each frame by `update`.
   */
  roadsideSpot: (D: number, side: -1 | 1, out: number, half: number) => { x: number; y: number } | null = () => null;
  /** The ground beside the road, relative to the bikes (scenery stands on it). */
  roadsideGround = 0;

  update(
    dist: number,
    view: { road: readonly RoadSegment[]; aux: readonly AuxRoad[]; fork: Fork | null },
    drops: Drops = NO_DROPS,
    ride?: number,
    crossings: readonly Crossing[] = NO_CROSSINGS,
  ): void {
    // The palette: colours that follow it, and the sky blending from one palette's into the next.
    this.tints.update();
    farMistHaze.value.copy(live.haze.color);
    const blend = paletteBlend();
    const skies = skyTextures();
    const blending = blend.from !== blend.to && blend.w > 0;
    const mat = blending ? this.skyBlend : this.sky;
    mat.map = skies.get(blend.from.id)!;
    this.skyMesh.material = mat;
    this.skyMix.tSkyB.value = skies.get(blend.to.id)!;
    this.waterSky.tSkyA.value = mat.map;
    this.skyMix.uSkyW.value = blending ? blend.w : 0;
    // Everything is drawn relative to the bikes: on the road, or falling off a broken deck (`ride`).
    const here = ride ?? roadElevation(view.road, dist, view.aux, drops);
    const lift = (D: number) => roadElevation(view.road, D, view.aux, drops) - here;
    const now = performance.now() / 1000;
    // Street furniture is placed on the road as drawn (beyond a fork, the branch the bikes are lined up for), then stands still.
    const standLift = lift;
    // A broken deck's edge leaves a gap in the street lights and the gantries (see drops.ts).
    const edges: number[] = [];
    for (const [key, p] of drops) {
      // Only where your road is the one that drops (lined up for the other branch, your lamps stand).
      const k = view.road.findIndex((r) => r.d === key);
      if (p.morph > 0 && k >= 0 && (k === 0 || view.road[k].level < view.road[k - 1].level)) edges.push(p.edge);
    }
    const inGap = (D: number, before: number, after: number) => edges.some((e) => D > e - before && D < e + DROP.skew + after);
    // The river crossing in view, if any: lamps keep standing on its deck but need no piers over the water; gantries and
    // footbridges stand back from it (the bridge has its own overhead steel, and the footbridges have no towers to join).
    const river = Rivers.inView(dist, crossings);
    const onRiver = (D: number, before: number, after: number) => !!river && D > river.start - before && D < river.end + after;
    // An open drawbridge: the road is cut away over its bascule, and no lamp stands there (the leaves carry their own lights).
    const cut = river ? drawbridgeCut(river) : null;
    const onCut = (D: number, margin: number) => !!cut && D > cut.from - margin && D < cut.to + margin;
    this.planAway(view, now, dist);
    const leaving = this.leaving;
    // The road you are on, changing width where it forks and merges, and climbing or dropping on ramps.
    // Just after a fork there is no barrier between your branch and the other. A road coming in to merge
    // stays behind your barrier until the merge opens, where the barrier slopes down to the road.
    const OPEN_AFTER_FORK = 150;
    this.bake(this.strips[0], dist, (D) => {
      let seg = view.road[0];
      for (let k = 1; k < view.road.length && view.road[k].d <= D; k++) seg = view.road[k];
      let open = 0;
      for (const a of view.aux) {
        if (a.kind === 'split' && D >= a.d - 6 && D < a.d + OPEN_AFTER_FORK) open |= a.side < 0 ? 1 : 2;
      }
      // Your own branch bends only for a moment: while the bend glides across after lining up for the other one.
      const drift = leaving && D > leaving.d ? this.branchShift(leaving.mine, D) ?? 0 : 0;
      return edgeSample(seg.left, seg.right, lift(D), drift, open);
    });
    const main = this.strips[0];
    this.bakeRide(main, dist, crossings);
    // The road that merges into yours (at a fork both branches' joining roads are drawn): it ends where your road widens over it.
    const joining = view.aux.find((a) => a.kind === 'join' && a.d > dist - EDGE_BEHIND && joinsRoad(a, view.road));
    main.seam.uSeam.value.set(joining ? joining.side : 0, joining ? joining.d : -1e6);
    if (main.seamEnd && joining) {
      main.seamEnd.barrier.position.x = joining.side * 0.25;
      main.seamEnd.strip.position.x = joining.side * -0.02;
      const color = (main.seamEnd.strip.material as THREE.MeshBasicMaterial).color;
      color.copy(joining.side < 0 ? live.edgeLeft.color : live.edgeRight.color).multiplyScalar(1.1);
    }
    // The side roads in view: at a fork, the other branch climbing or dropping away, and each branch's road coming in to merge.
    const from = dist - EDGE_BEHIND;
    const to = dist + EDGE_SPAN;
    const inView = view.aux.filter((a) => (a.kind === 'split' ? a.d < to && a.d + EDGE_SPAN > from : a.d > from && a.d - EDGE_SPAN < to));
    this.noteJoins(inView, dist);
    this.placeJoins(inView, dist, here, drops);
    for (let i = 0; i < SIDE_ROADS; i++) {
      const a = inView[i];
      const strip = this.strips[i + 1];
      // An unused strip is not drawn at all.
      for (const m of strip.meshes) m.visible = !!a;
      if (!a) continue;
      strip.seam.uSeam.value.set(a.kind === 'join' ? -a.side : 0, a.kind === 'join' ? a.d : -1e6);
      // (its join plan looked up once, not at every sample: the key is a new string each time, question 706)
      const plan = a.kind === 'join' ? this.joinPlans.get(World.joinKey(a)) : undefined;
      const drawn = this.bake(strip, dist, (D) => {
        const x = a.kind === 'split' ? D - a.d : a.d - D;
        if (x < 0) return null;
        // A joining road swings in from where it starts (curveAway.ts); before its start it is not drawn.
        const swing = a.kind === 'join' ? this.inShift(a, D, drops, plan) : 0;
        if (swing === null) return null;
        // A joining road on the level the road arrived at its fork begins only where the ramp branch has left
        // that level: before then that level is taken by your road, and its barrier would stand in your lanes
        // (unless it is still swung out clear of them).
        if (a.kind === 'join' && a.fork && a.level === a.fork.level && D < a.fork.d + RAMP_START + RAMP_LENGTH / 2) {
          if (!plan || Math.abs(swing) < plan.near) return null;
        }
        // Over a broken deck it begins only beyond the landing, as the far side of the collapsed span.
        if (a.kind === 'join' && a.fork && a.level === a.fork.level) {
          const p = drops.get(a.fork.d);
          if (p && p.morph > 0 && overDrop(a, p) && D < farSide(p)) return null;
        }
        // A branch widens where its own joining road has merged into it.
        const wide = a.kind === 'split' && a.joined && D >= a.joined.d ? a.joined : a;
        // A branch parts from yours by height, then bends away and ends out of sight behind the towers; its
        // joining road goes with it. A road merging into yours slides in from the side on your level.
        const away = this.awayShift(a, D);
        if (away === null) return null;
        const drift = (a.kind === 'join' ? joinDrift(x) * a.side : 0) + away + swing;
        // Its barrier on the side nearest your road is left off while the two run together.
        const beside = a.kind === 'split' ? x < OPEN_AFTER_FORK : x < JOIN_OPEN;
        const open = beside ? (a.side < 0 ? 2 : 1) : 0;
        return edgeSample(wide.left, wide.right, sideRoadElevation(a, D, drops) - here, drift, open);
      });
      // Nothing of it left in view (it has bent away behind the towers): not drawn at all.
      if (!drawn) for (const m of strip.meshes) m.visible = false;
      else this.trimSheet(strip, dist);
    }
    // The decks: where each ribbon is off the ground, cut short where a broken deck's own drawn edge takes over.
    this.deckLook.update(this.deckThickness, dist, -here);
    for (let i = 0; i < this.strips.length; i++) {
      const strip = this.strips[i];
      const on = this.deckThickness > 0 && strip.meshes[0].visible && this.offGround(strip, here);
      strip.deck.show(on);
      if (!on) continue;
      let edge: number | undefined;
      if (i === 0) edge = edges.find((e) => e > dist - EDGE_BEHIND - DROP.skew);
      else {
        const a = inView[i - 1];
        const p = a.kind === 'split' && a.level < a.fromLevel ? drops.get(a.d) : undefined;
        if (p && p.morph > 0) edge = p.edge;
      }
      if (edge === undefined) strip.deck.cut.uDeckCut.value.set(1e9, 1e9, 1e9);
      else strip.deck.cut.uDeckCut.value.set(edge - DECK_SLAB_BACK, edge - DECK_GIRDERS_BACK, edge + DROP.skew + 4);
    }
    const centre = (this.laneCount - 1) / 2 + this.laneOrigin;
    if (view.fork) this.gore.uGore.value.set((view.fork.boundary + 0.5 - centre) * this.t.laneWidth, view.fork.d);
    else this.gore.uGore.value.set(0, -1e6);
    // Scroll the asphalt.
    this.roadTex.offset.y = (dist / ROAD_TILE) % 1;

    const uneven = this.uneven.uUneven.value;
    // How bright each lamp in view is, by its item number, for the real lights below.
    const lampBright = new Map<number, number>();
    const dim = this.lampTime < 0 ? 1 : 1 - Math.exp(-Math.max(0, now - this.lampTime) / LAMP_DIM);
    this.lampTime = now;
    this.lampDist = dist;
    this.lampHere = here;
    /** each lamp's foot, by its item number, for the real lights below */
    const lampFoot = new Map<number, number>();
    for (let i = 0; i < this.lamps.length; i++) {
      // Each lamp keeps its own spacing, lean and state as the meshes are recycled: they come from its item number.
      const { z, item } = placeRecycled(i, LAMP_SPACING, LAMP_COUNT, dist, LAMP_SPACING, uneven, -LAMP_JITTER, LAMP_JITTER, 1);
      const D = dist - z;
      const bright = this.dressLamp(this.lampParts[i], item, uneven, now);
      // Placed once, beside the barriers of the road as it is drawn there (lamps stand back from the corridor's edge
      // where the road is narrower), and then standing still: a lamp brought forward along the road is placed afresh,
      // and one still out in the far mist takes a new place if the road there changes. Nearer, a lamp whose road has
      // gone from beside it (the bikes lined up for the other branch of a fork, which bends away) or which now stands
      // in a road is taken away, never moved (Ed, 2026-12-10).
      const place = this.lampPlace[i];
      if (place.item !== item) place.glow = 1;
      const target = this.lampSpan(dist, D);
      const foot = standLift(D);
      updateLamp(place, item, D - dist, target, foot, here, (j, x, y) => this.standsBeside(dist, D, x, y, target ? target[j] : null, foot));
      for (const part of this.lampParts[i]) {
        const j = part.side < 0 ? 0 : 1;
        part.post.position.x = place.x[j];
        part.pool.position.x = place.x[j] - part.side * 3.4;
        // (dressLamp leaves out a missing lamp; a lamp taken away is left out as well)
        if (!place.shown[j]) part.post.visible = part.pool.visible = false;
      }
      const standing = place.placed && (place.shown[0] || place.shown[1]);
      place.glow += ((standing ? 1 : 0) - place.glow) * dim;
      // Lamps stand on the road, wherever it goes; a pier holds it up when it is off the ground.
      const y = place.placed ? place.y - here : foot;
      this.lamps[i].position.set(0, y, z);
      lampFoot.set(item, y);
      const height = y + here;
      const pier = this.piers[i];
      // None near a broken deck's edge: they went down with it.
      const gone = (edges.length > 0 && inGap(D, 26, 10)) || onCut(D, 3);
      lampBright.set(item, gone ? 0 : bright * place.glow);
      this.lamps[i].visible = !gone && standing;
      this.lampToInstances(i);
      // (The decks bring their own piers.)
      pier.visible = height > 1 && !gone && standing && !onRiver(D, 0, 0) && this.deckThickness <= 0;
      pier.position.y = -0.4;
      pier.scale.set(2.2, Math.max(0.1, height), 2.2);
    }

    // Give the real lights to the lamps nearest the bike, fading in and out so
    // nothing pops when a light moves on. Each sits at its lamp, wherever that
    // stands; the fade follows the regular spacing, so it is as smooth as ever.
    const lampSpan = LAMP_SPACING * STREET_LIGHTS;
    for (let i = 0; i < STREET_LIGHTS; i++) {
      const light = this.streetLights[i];
      const { z, base, item } = placeRecycled(i, LAMP_SPACING, STREET_LIGHTS, dist, LAMP_SPACING, uneven, -LAMP_JITTER, LAMP_JITTER, 1);
      light.position.set(0, LAMP_HEIGHT - 1 + (lampFoot.get(item) ?? standLift(dist - z)), z);
      const fadeIn = THREE.MathUtils.smoothstep(base, LAMP_SPACING - lampSpan, LAMP_SPACING - lampSpan + 26);
      const fadeOut = 1 - THREE.MathUtils.smoothstep(base, LAMP_SPACING - 16, LAMP_SPACING);
      light.intensity = 85 * fadeIn * fadeOut * (lampBright.get(item) ?? 1);
    }

    this.city.update(dist, here, river ? (openStops(river).map((d) => d - dist) as [number, number, number, number]) : null);
    for (let i = 0; i < this.gantries.length; i++) {
      // Nudged only nearer, never further: one nudged past the wrap point would vanish while still in view.
      const { z: gz, item } = placeRecycled(i, GANTRY_SPACING, GANTRY_COUNT, dist, 40, uneven, -GANTRY_JITTER, 0, 2);
      const gy = updateHeight(this.gantryPlace[i], item, -gz, standLift(dist - gz), here);
      this.gantries[i].position.set(0, gy, gz);
      this.dressGantry(i, item, uneven, now);
      if (this.gantryPlace[i].gone) this.gantries[i].visible = false;
      if (edges.length > 0 && inGap(dist - gz, 16, 12)) this.gantries[i].visible = false;
      if (onRiver(dist - gz, 25, 25)) this.gantries[i].visible = false;
      // Never over something taller passing under it (Ed, 2026-12-08, question 525; clearance.ts).
      if (!clearOver(this.tall, dist - gz, 2, GANTRY_HEIGHT - 0.5)) this.gantries[i].visible = false;
    }
    for (let i = 0; i < this.skybridges.length; i++) {
      const { z: bz, item } = placeRecycled(i, GANTRY_SPACING, GANTRY_COUNT, dist + GANTRY_SPACING / 2, 40, uneven, -GANTRY_JITTER, 0, 3);
      // Not every footbridge was built at the same height, or quite square to the road.
      const bridge = this.skybridges[i];
      const drop = itemHash(item, 31) * 2.5 * uneven;
      const by = updateHeight(this.bridgePlace[i], item, -bz, standLift(dist - bz), here);
      bridge.position.set(0, by - drop, bz);
      bridge.rotation.y = itemSigned(item, 32) * 0.05 * uneven;
      bridge.visible = !this.bridgePlace[i].gone && !(edges.length > 0 && inGap(dist - bz, 12, 12)) && !onRiver(dist - bz, RIVER.bank + 70, RIVER.bank + 70)
        // Never over something taller passing under it (question 525), its deck 3.6 m deep and a little skewed.
        && clearOver(this.tall, dist - bz, 3, BRIDGE_HEIGHT - drop - 0.8);
    }
    // Where the roadside is free for scenery (roadside.ts): every check is a stretch of road either side of D.
    const overhead: number[] = [];
    for (const g of this.gantries) if (g.visible) overhead.push(dist - g.position.z);
    for (const b of this.skybridges) if (b.visible) overhead.push(dist - b.position.z);
    const ground = (D: number) => Math.abs(roadElevation(view.road, D, view.aux, drops)) < 0.5;
    this.roadsideGround = -here;
    this.roadsideSpot = (D, side, out, half) => {
      const span = half + 10;
      if (Math.abs(here) > 0.5 || !ground(D - span) || !ground(D) || !ground(D + span)) return null;
      if (inGap(D, span + 20, span + 20) || onRiver(D, RIVER.bank + 80 + span, RIVER.bank + 80 + span) || onCut(D, span + 40)) return null;
      if (overhead.some((o) => Math.abs(o - D) < half + 3)) return null;
      // At a fork, the side the branch not taken bends away on (your own branch only glides across for a moment).
      if (leaving && side === (leaving.mine === 'left' ? 1 : -1) && D > leaving.d - span - 40 && D < leaving.d + AWAY_END + span) return null;
      for (const a of view.aux) {
        if (a.side !== side) continue;
        if (a.kind === 'split' && D > a.d - span - 60 && D < a.d + AWAY_END + span) return null;
        if (a.kind === 'join' && D > a.d - IN_FROM - span && D < a.d + span + 60) return null;
      }
      for (const g of this.gapsNow) if (g.side === side && D > g.from - span && D < g.to + span) return null;
      // From the road as drawn there (its lamp line), not the widest it can be.
      const lamps = this.lampSpan(dist, D);
      if (!lamps) return null;
      return { x: (side < 0 ? lamps[0] : lamps[1]) + side * out, y: -here };
    };
    this.signs.time.value = performance.now() / 1000;
    this.ground.position.y = -0.05 - here;
    this.wet.uRoadDist.value = dist;
    const corridor = { lanes: this.laneCount, origin: this.laneOrigin, laneWidth: this.t.laneWidth };
    const shown = this.rivers.update(dist, crossings, lift, -here, (c) => bridgeSpan(view.road, c, corridor));
    if (shown) this.riverGround.uRiverZ.value.set(-(shown.start - dist), -(shown.end - dist));
    else this.riverGround.uRiverZ.value.set(1e6, 1e6);
    if (cut) roadCut.value.set(-(cut.from - dist), -(cut.to - dist));
    else roadCut.value.set(1e6, 1e6);
  }
}
